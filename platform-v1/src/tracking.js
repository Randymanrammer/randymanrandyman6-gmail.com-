// Sites, website tracker (real load checks) and client retention (real use).
const config = require('./config');
const { store } = require('./store');

const DAY = 24 * 3600e3;
const SCORE_FORMULA = 'Engagement score = 5 x logins + 10 x builds + 3 x edits in the last 30 days (max 100)';
const now = () => new Date().toISOString();
const slug = (s) => String(s || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40);
const RESERVED = new Set(['www', 'api', 'admin', 'owner', 'login', 'dashboard', 'health', 'seo', 'bots', 'auth']);

function baseUrl(req) {
  if (config.appUrl) return config.appUrl;
  if (!req) return '';
  const proto = (req.headers['x-forwarded-proto'] || req.protocol || 'https').split(',')[0];
  return `${proto}://${req.headers.host}`;
}
const siteUrl = (name, req) => `${baseUrl(req)}/s/${name}`;

async function sitesOf(email) { return (await store.where('ios_sites', 'ownerEmail', email)).sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1)); }
async function publishedSites() { return (await store.all('ios_sites')).filter((s) => s.published && !s.paused); }

// --- retention -------------------------------------------------------------
async function recordUse(email, kind) {
  if (!email) return;
  const rec = (await store.get('ios_client_retention', email)) || { email, logins: [], builds: [], edits: [] };
  const cut = Date.now() - 30 * DAY;
  for (const k of ['logins', 'builds', 'edits']) rec[k] = (rec[k] || []).filter((t) => t > cut);
  if (kind === 'login') { rec.logins.push(Date.now()); rec.lastLogin = now(); }
  if (kind === 'build') rec.builds.push(Date.now());
  if (kind === 'edit') rec.edits.push(Date.now());
  rec.score = score(rec);
  rec.updatedAt = now();
  await store.set('ios_client_retention', email, rec);
  return rec;
}
function score(rec) {
  const cut = Date.now() - 30 * DAY;
  const n = (k) => (rec[k] || []).filter((t) => t > cut).length;
  return Math.min(100, 5 * n('logins') + 10 * n('builds') + 3 * n('edits'));
}
async function buildsLastHour(email) {
  const rec = await store.get('ios_client_retention', email);
  return [...(rec?.builds || []), ...(rec?.edits || [])].filter((t) => t > Date.now() - 3600e3).length;
}

// --- website tracker: really load the page --------------------------------
async function check(url) {
  const t0 = Date.now();
  try {
    const r = await fetch(url, { redirect: 'follow', signal: AbortSignal.timeout(10000) });
    return { up: r.status < 500 && r.status !== 404, httpStatus: r.status, responseMs: Date.now() - t0 };
  } catch (e) {
    return { up: false, httpStatus: 0, responseMs: Date.now() - t0, error: e.name === 'TimeoutError' ? 'timeout' : 'unreachable' };
  }
}
async function trackSite(site, url) {
  const r = await check(url);
  const prev = (await store.get('ios_website_tracker', site.id)) || {};
  const rec = {
    site: site.id, ownerEmail: site.ownerEmail, url, status: r.up ? 'up' : 'down', httpStatus: r.httpStatus,
    responseMs: r.responseMs, lastChecked: now(), downStreak: r.up ? 0 : (prev.downStreak || 0) + 1,
    alerted: r.up ? false : !!prev.alerted, readiness: prev.readiness ?? site.readiness ?? null,
  };
  await store.set('ios_website_tracker', site.id, rec);
  return { prev, rec };
}

module.exports = { SCORE_FORMULA, slug, RESERVED, baseUrl, siteUrl, sitesOf, publishedSites, recordUse, score, buildsLastHour, check, trackSite, now, DAY };
