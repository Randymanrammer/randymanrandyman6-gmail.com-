// Connected apps: Randy's other apps (AI Studio builds, Cloud Run services) that this site links to.
// Plain setting CONNECTED_APP_URLS = comma-separated https URLs (optional "Name=https://..." form).
// Not secret. Shown on the owner console with a live up/down check (owner-only, server-side).
// Only apps Randy still has (2026-12-13: the others were removed from AI Studio / Cloud Run on purpose;
// the Oracle is built into this site, src/oracle.js, so no separate Oracle app).
const DEFAULT_APPS = [
  { name: 'Success Platform (AI Studio)', url: 'https://success-platform.ai.studio' },
  // Randy, 2026-12-15: the builder project in AI Studio. Watched here only; its features now live in this site.
  { name: 'Builder project (AI Studio)', url: 'https://instant-online-success-builder.ai.studio' },
];

function parse(raw) {
  return String(raw || '').split(',').map((s) => s.trim()).filter(Boolean).map((s) => {
    const i = s.indexOf('=');
    const [name, url] = i > 0 && !/^https?:/i.test(s) ? [s.slice(0, i).trim(), s.slice(i + 1).trim()] : ['', s];
    return { name, url };
  });
}

function list() {
  const raw = process.env.CONNECTED_APP_URLS;
  const items = raw && raw.trim() ? parse(raw) : DEFAULT_APPS;
  const seen = new Set();
  return items.filter(({ url }) => {
    let u;
    try { u = new URL(url); } catch { return false; }
    if (u.protocol !== 'https:' || seen.has(u.origin)) return false;
    seen.add(u.origin);
    return true;
  }).map(({ name, url }) => {
    const u = new URL(url);
    return { name: name || u.hostname, url: u.origin + (u.pathname === '/' ? '' : u.pathname), host: u.hostname };
  });
}

// Up = answers within 8s with any non-5xx status (sign-in walls count as up).
async function check(app) {
  const started = Date.now();
  try {
    const r = await fetch(app.url, { method: 'GET', redirect: 'manual', signal: AbortSignal.timeout(8000) });
    return { ...app, up: r.status < 500, status: r.status, ms: Date.now() - started };
  } catch (e) {
    return { ...app, up: false, status: 0, ms: Date.now() - started, error: e.name === 'TimeoutError' ? 'timed out' : 'not reachable' };
  }
}

const checkAll = () => Promise.all(list().map(check));

module.exports = { list, check, checkAll, parse, DEFAULT_APPS };
