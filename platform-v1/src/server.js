// Instant Online Success Platform v1 + Bots v1.
const express = require('express');
const config = require('./config');
const { store } = require('./store');
const auth = require('./auth');
const billing = require('./billing');
const bots = require('./bots');
const crypto = require('./crypto');
const T = require('./tracking');
const pages = require('./pages');
const { audit } = require('./audit');
const { buildSite, TEMPLATES } = require('./gemini');

const app = express();
app.set('trust proxy', true);
app.disable('x-powered-by');
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const ctx = (req) => ({ user: req.user, owner: req.isOwner });

app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin' });
  if (!req.path.startsWith('/s/')) res.set('X-Frame-Options', 'DENY');
  next();
});

// Stripe webhook: raw body, signature checked FIRST.
app.post('/webhooks/stripe', express.raw({ type: '*/*', limit: '1mb' }), wrap(async (req, res) => {
  let event;
  try { event = billing.verify(req.body, req.headers['stripe-signature']); }
  catch (e) {
    if (e.status !== 503) await store.add('ios_security_events', { type: 'webhook_signature_failed', at: T.now() }).catch(() => {});
    return res.status(e.status || 400).json({ ok: false, error: e.status === 503 ? 'Not connected' : 'Invalid Stripe signature' });
  }
  const r = await billing.applyEvent(event);
  res.json({ ok: true, received: event.type, duplicate: !!r.duplicate });
}));

app.use(express.json({ limit: '300kb' }));
app.use(auth.attach);

// State-changing requests must be JSON (blocks cross-site form posts).
app.use((req, res, next) => {
  if (req.method === 'POST' && req.path !== '/bots/run' && !req.is('application/json')) {
    return res.status(415).json({ ok: false, error: 'Send JSON (Content-Type: application/json).' });
  }
  next();
});

// ---------------- health ----------------
async function health(_req, res) {
  const oracleConfigured = config.oracleConfigured();
  res.json({
    ok: true, up: true, site: 'Instant Online Success Platform', entity: config.entity,
    pricing: { text: config.PRICE_TEXT, initial_usd: config.settings().PRICING_INITIAL_USD, initial_days: config.settings().PRICING_INITIAL_DAYS, recurring_usd: config.settings().PRICING_RECURRING_USD, extra_site_usd: 25 },
    encryption: 'AES-256-GCM', encryption_ready: crypto.ready(), login: 'email_required',
    storage: oracleConfigured ? 'oracle+firestore' : store.kind,
    oracle_configured: oracleConfigured, oracle_reachable: oracleConfigured ? await store.oracleReachable() : false,
    missing_secrets: config.missingSecrets(),
    optional_missing: config.ORACLE_NAMES.filter((k) => !config.has(k)),
  });
}
app.get('/health', wrap(health));
app.get('/api/health', wrap(health));

// ---------------- login ----------------
const cookie = (res, token, maxAge) => res.cookie('ios_session', token, { httpOnly: true, secure: true, sameSite: 'lax', maxAge, path: '/' });
app.post('/auth/email/request-code', wrap(async (req, res) => { const r = await auth.requestCode(req.body?.email); res.status(r.status).json(r.body); }));
app.post('/auth/email/verify', wrap(async (req, res) => {
  const r = await auth.verifyCode(req.body?.email, req.body?.code);
  if (r.body.ok) { cookie(res, r.body.token, 30 * T.DAY); await T.recordUse(r.body.email, 'login'); }
  res.status(r.status).json(r.body);
}));
app.post('/auth/logout', (req, res) => { res.clearCookie('ios_session', { path: '/' }); res.json({ ok: true }); });

// ---------------- signup (before the $4.99 Stripe link) ----------------
app.post('/api/signup', wrap(async (req, res) => {
  const email = auth.normEmail(req.body?.email);
  if (!auth.validEmail(email)) return res.status(400).json({ ok: false, error: 'Enter a valid email.' });
  if (req.body?.agree !== true) return res.status(400).json({ ok: false, error: 'Please agree to the price and Terms.' });
  if (req.body?.age18 !== true) return res.status(400).json({ ok: false, error: 'You must be 18 or older.' });
  await store.merge('ios_signups', email, { email, agreedAt: T.now(), confirmed18At: T.now(), priceText: config.PRICE_TEXT });
  const u = new URL(config.paymentLink);
  u.searchParams.set('prefilled_email', email);
  res.json({ ok: true, url: u.toString() });
}));

// ---------------- website tracking ----------------
async function siteFor(req, name) {
  const site = await store.get('ios_sites', T.slug(name));
  if (!site || (site.ownerEmail !== req.user && !req.isOwner)) return null;
  return site;
}
app.post('/websites/track', auth.requireLogin, wrap(async (req, res) => {
  const site = await siteFor(req, req.body?.site);
  if (!site) return res.status(404).json({ ok: false, error: 'Site not found' });
  const { rec } = await T.trackSite(site, T.siteUrl(site.id, req));
  const retention = await T.recordUse(site.ownerEmail, 'track');
  res.json({ ok: true, tracker: rec, retention: { email: retention.email, score: retention.score } });
}));
app.get('/websites/status', auth.requireLogin, wrap(async (req, res) => {
  const sites = req.isOwner && req.query.mine !== '1' ? await store.all('ios_sites') : await T.sitesOf(req.user);
  const tracker = Object.fromEntries((await store.all('ios_website_tracker')).map((t) => [t.site, t]));
  const member = await store.get('ios_members', req.user);
  res.json({
    ok: true, priceText: config.PRICE_TEXT,
    membership: { active: !!member?.active || req.isOwner, cancelAtPeriodEnd: !!member?.cancelAtPeriodEnd, periodEnd: member?.periodEnd || null },
    sites: sites.map((s) => ({ id: s.id, ownerEmail: s.ownerEmail, url: T.siteUrl(s.id, req), published: !!s.published, paused: !!s.paused,
      status: tracker[s.id]?.status || null, responseMs: tracker[s.id]?.responseMs ?? null, lastChecked: tracker[s.id]?.lastChecked || null,
      readiness: s.readiness ?? null, problems: s.governorProblems || [], updatedAt: s.updatedAt })),
  });
}));

// ---------------- quality audit ----------------
app.post('/quality/audit', wrap(async (req, res) => {
  let html = req.body?.html;
  if (!html && req.body?.site) {
    const s = await store.get('ios_sites', T.slug(req.body.site));
    if (!s?.published) return res.status(404).json({ ok: false, error: 'Site not found' });
    html = s.html;
  }
  if (!html || typeof html !== 'string') return res.status(400).json({ ok: false, error: 'Send {"site":"name"} or {"html":"..."}' });
  res.json({ ok: true, ...audit(html) });
}));

// ---------------- SEO (real member sites only) ----------------
const robots = (req, res) => res.type('text/plain').send(`User-agent: *\nAllow: /s/\nDisallow: /owner\nDisallow: /dashboard\nDisallow: /api/\nSitemap: ${T.baseUrl(req)}/seo/sitemap.xml\n`);
app.get('/seo/robots.txt', robots);
app.get('/robots.txt', robots);
app.get('/seo/sitemap.xml', wrap(async (req, res) => {
  const urls = (await T.publishedSites()).map((s) => `<url><loc>${pages.esc(T.siteUrl(s.id, req))}</loc><lastmod>${(s.updatedAt || '').slice(0, 10)}</lastmod></url>`);
  res.type('application/xml').send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
}));

// ---------------- owner summary ----------------
app.get('/platform/summary', auth.requireOwner, (req, res) => {
  const soon = 'Coming soon';
  res.json({
    ok: true, product: 'Instant Online Success - AI website builder and hosting for small businesses',
    entity: config.entity, offer: { text: config.PRICE_TEXT, payment_link: config.paymentLink },
    holodeck: soon, interceptor_suite: soon, neonleads: soon, stayowl: soon, settlement_layer: soon,
    ...(({ AIRGAP_MODE, SECURITY_GRID, HARMONIC_CONSTANT }) => ({ AIRGAP_MODE, SECURITY_GRID, HARMONIC_CONSTANT }))(config.settings()),
    missing_secrets: config.missingSecrets(),
  });
});

// ---------------- builder + published sites ----------------
app.post('/api/sites/build', auth.requireLogin, wrap(async (req, res) => {
  const member = await store.get('ios_members', req.user);
  if (!member?.active && !req.isOwner) return res.status(402).json({ ok: false, error: 'Membership is not active yet. Go to Get started.' });
  const name = T.slug(req.body?.name);
  const business = String(req.body?.business || '').trim();
  if (name.length < 3 || T.RESERVED.has(name)) return res.status(400).json({ ok: false, error: 'Site name must be 3-40 letters, numbers or dashes.' });
  if (business.length < 20) return res.status(400).json({ ok: false, error: 'Describe your business in at least 20 characters.' });
  const existing = await store.get('ios_sites', name);
  if (existing && existing.ownerEmail !== req.user) return res.status(409).json({ ok: false, error: 'That site name is taken. Try another.' });
  if (!existing && (await T.sitesOf(req.user)).length >= config.SITE_LIMIT && !req.isOwner) {
    return res.status(400).json({ ok: false, error: `You have ${config.SITE_LIMIT} sites. Edit one, or email ${config.OWNER_EMAIL} to add more ($25/month each).` });
  }
  if ((await T.buildsLastHour(req.user)) >= config.BUILDS_PER_HOUR) return res.status(429).json({ ok: false, error: '10 builds per hour. Try again later.' });
  const template = TEMPLATES[req.body?.template] ? req.body.template : 'classic';
  const r = await buildSite({ business, template, name, canonical: T.siteUrl(name, req) });
  if (!r.ok) return res.status(r.missing ? 503 : 502).json(r);
  const a = audit(r.html);
  await store.set('ios_sites', name, {
    ...(existing || { createdAt: T.now() }), ownerEmail: req.user, business, template, html: r.html, published: true,
    readiness: a.score, governorProblems: a.problems, updatedAt: T.now(),
  });
  await T.recordUse(req.user, existing ? 'edit' : 'build');
  res.json({ ok: true, site: name, url: T.siteUrl(name, req), readiness: a.readiness, problems: a.problems });
}));

app.get('/s/:name', wrap(async (req, res) => {
  const s = await store.get('ios_sites', T.slug(req.params.name));
  if (!s || !s.published) return res.status(404).type('html').send(pages.layout('Not found', '<h1>Site not found</h1>'));
  if (s.paused) return res.status(503).type('html').send(pages.layout('Paused', '<h1>This site is paused</h1><p>The site owner has been told how to fix it.</p>'));
  // Sandboxed: member HTML can't touch the platform's login cookie.
  res.set('Content-Security-Policy', "sandbox allow-forms allow-popups allow-popups-to-escape-sandbox; script-src 'none'").type('html').send(s.html);
}));

// ---------------- notes, membership, support ----------------
app.get('/api/notes', auth.requireLogin, wrap(async (req, res) => {
  if (!crypto.ready()) return res.json({ ok: false, error: 'Not connected', missing: 'AES_256_KEY_SECRET' });
  const n = await store.get('ios_notes', req.user);
  res.json({ ok: true, notes: n?.enc ? crypto.decrypt(n.enc) : '' });
}));
app.post('/api/notes', auth.requireLogin, wrap(async (req, res) => {
  if (!crypto.ready()) return res.status(503).json({ ok: false, error: 'Not connected', missing: 'AES_256_KEY_SECRET' });
  await store.set('ios_notes', req.user, { email: req.user, enc: crypto.encrypt(String(req.body?.notes || '').slice(0, 20000)), updatedAt: T.now() });
  res.json({ ok: true });
}));
app.post('/api/membership/portal', auth.requireLogin, wrap(async (req, res) => {
  let url = null;
  try { url = await billing.portalUrl(req.user, `${T.baseUrl(req)}/dashboard`); } catch { url = null; }
  if (!url) {
    const subject = encodeURIComponent('Cancel or update my membership');
    const body = encodeURIComponent(`Please cancel (or update the card on) my Instant Online Success membership.\nAccount email: ${req.user}`);
    url = `mailto:${config.OWNER_EMAIL}?subject=${subject}&body=${body}`;
  }
  res.json({ ok: true, url });
}));
app.post('/api/support/chat', auth.requireLogin, wrap(async (req, res) => res.json({ ok: true, ...(await bots.support(req.body?.question)) })));

app.get('/unsubscribe', wrap(async (req, res) => {
  const e = auth.normEmail(req.query.e);
  const ok = e && req.query.t && req.query.t === auth.unsubToken(e);
  if (ok) await store.merge('ios_members', e, { email: e, unsubscribed: true, unsubscribedAt: T.now() });
  res.type('html').send(pages.layout('Unsubscribe', ok ? '<h1>You are unsubscribed</h1><p>You will not get any more marketing emails.</p>' : '<h1>That link is not valid</h1>'));
}));

// ---------------- owner APIs ----------------
const owner = express.Router();
owner.use(auth.requireOwner);
owner.get('/overview', wrap(async (_req, res) => {
  const tracker = Object.fromEntries((await store.all('ios_website_tracker')).map((t) => [t.site, t]));
  res.json({
    ok: true, missingSecrets: config.missingSecrets(), formula: T.SCORE_FORMULA,
    members: await store.all('ios_members'),
    sites: (await store.all('ios_sites')).map(({ html, ...s }) => ({ ...s, status: tracker[s.id]?.status, responseMs: tracker[s.id]?.responseMs })),
    retention: (await store.all('ios_client_retention')).map((r) => ({ email: r.email, score: T.score(r), lastLogin: r.lastLogin })),
    queue: (await store.all('ios_approval_queue')).filter((q) => q.status === 'waiting'),
  });
}));
owner.post('/mark-active', wrap(async (req, res) => {
  const e = auth.normEmail(req.body?.email);
  if (!auth.validEmail(e)) return res.status(400).json({ ok: false, error: 'Enter a valid email.' });
  await billing.upsertMember(e, { active: true, activeSource: 'owner-mark', markedActiveAt: T.now() });
  await bots.log('owner', 'ok', `marked a member active by hand`);
  res.json({ ok: true });
}));
owner.post('/queue/:id', wrap(async (req, res) => {
  const q = await store.get('ios_approval_queue', req.params.id);
  if (!q || q.status !== 'waiting') return res.status(404).json({ ok: false, error: 'Not waiting' });
  const approve = req.body?.decision === 'approve';
  if (approve && q.type === 'pause_site') await store.merge('ios_sites', q.site, { paused: true, pausedAt: T.now() });
  await store.merge('ios_approval_queue', q.id, { status: approve ? 'approved' : 'dismissed', decidedAt: T.now() });
  await bots.log('owner', 'ok', `${approve ? 'approved' : 'dismissed'}: ${q.title}`);
  res.json({ ok: true });
}));
owner.get('/bots', wrap(async (_req, res) => {
  const log = (await store.all('ios_bot_log')).sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, 50);
  res.json({ ok: true, bots: await bots.status(), log });
}));
owner.post('/bots/:bot', wrap(async (req, res) => {
  if (!bots.BOTS[req.params.bot]) return res.status(404).json({ ok: false, error: 'No such bot' });
  await store.merge('ios_bot_settings', req.params.bot, { enabled: req.body?.enabled !== false });
  res.json({ ok: true });
}));
owner.post('/bots/:bot/run', wrap(async (req, res) => {
  if (!bots.BOTS[req.params.bot]) return res.status(404).json({ ok: false, error: 'No such bot' });
  res.json({ ok: true, ...(await bots.runOne(req.params.bot, { base: T.baseUrl(req) })) });
}));
app.use('/api/owner', owner);

// ---------------- bots (Cloud Scheduler only) ----------------
app.post('/bots/run', wrap(async (req, res) => {
  if (!(await bots.verifyScheduler(req))) return res.status(401).json({ ok: false, error: 'Unauthorized' });
  const set = req.query.set;
  if (!['hourly', 'daily'].includes(set)) return res.status(400).json({ ok: false, error: 'set must be hourly or daily' });
  res.json({ ok: true, set, results: await bots.runSet(set, T.baseUrl(req)) });
}));

// ---------------- pages ----------------
const page = (fn) => (req, res) => res.type('html').send(fn(ctx(req)));
app.get('/', page(pages.home));
app.get('/get-started', page(pages.getStarted));
app.get('/login', page(pages.login));
app.get('/dashboard', auth.requireLogin, page(pages.dashboard));
app.get('/owner', auth.requireOwner, page(pages.owner));
app.get('/owner/bots', auth.requireOwner, page(pages.ownerBots));
app.get('/privacy', page(pages.legal.privacy));
app.get('/terms', page(pages.legal.terms));
app.get('/refunds', page(pages.legal.refunds));

// Unknown route = JSON 404. Errors = JSON, never a stack trace or secret.
app.use((req, res) => res.status(404).json({ ok: false, error: 'Not found', path: req.path }));
app.use((err, req, res, _next) => {
  console.error(`[error] ${req.method} ${req.path}: ${err.message}`);
  res.status(err.status || 500).json({ ok: false, error: err.status === 400 ? 'Bad request' : 'Something went wrong' });
});

if (require.main === module) {
  const port = Number(process.env.PORT || 8080);
  app.listen(port, () => console.log(`Instant Online Success Platform on :${port}. Missing secrets: ${config.missingSecrets().join(', ') || 'none'}`));
}
module.exports = app;
