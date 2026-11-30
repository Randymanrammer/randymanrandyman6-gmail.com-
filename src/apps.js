// Connected apps: Randy's other apps (AI Studio builds, Cloud Run services) that this site links to.
// Plain setting CONNECTED_APP_URLS = comma-separated https URLs (optional "Name=https://..." form).
// Not secret. Shown on the owner console with a live up/down check (owner-only, server-side).
const DEFAULT_APPS = [
  { name: 'AI Website Builder (AI Studio)', url: 'https://instant-online-success-ai-website-builder-1.ai.studio' },
  { name: 'The Oracle Success Platform (AI Studio)', url: 'https://the-oracle-success-platform.ai.studio' },
  { name: 'One Engine Website Builder (Cloud Run)', url: 'https://instant-online-success-one-engine-website-bu-zjns-328550544428.us-west1.run.app' },
  { name: 'Quantum VR Theater (AI Studio)', url: 'https://quantum-vr-theater.ai.studio' },
  { name: 'Cloud Master Script (Cloud Run)', url: 'https://cloud-master-script-328550544428.us-west1.run.app' },
  { name: 'One File AI Web Builder (AI Studio)', url: 'https://one-file-ai-web-builder.ai.studio' },
  { name: 'Untitled 7298 (AI Studio)', url: 'https://untitled-7298.ai.studio' },
  { name: 'Untitled 6531 (AI Studio)', url: 'https://untitled-6531.ai.studio' },
  { name: 'Untitled 6648 (AI Studio)', url: 'https://untitled-6648.ai.studio' },
  { name: 'Success Platform (AI Studio)', url: 'https://success-platform.ai.studio' },
  { name: 'Doom Content Engine', url: 'https://doom-content-engin.com' },
  { name: 'Untitled (Cloud Run)', url: 'https://untitled-328550544428.us-west1.run.app' },
  { name: 'Master Bot Console (AI Studio)', url: 'https://masterbotcosld.ai.studio' },
  { name: 'Quantum Search AI (AI Studio)', url: 'https://quantum-search-ai.ai.studio' },
  { name: 'Untitled 5305 (AI Studio)', url: 'https://untitled-5305.ai.studio' },
  { name: 'DataStream Bridge (AI Studio)', url: 'https://datastream-bridge.ai.studio' },
  { name: 'Untitled 8991 (AI Studio)', url: 'https://untitled-8991.ai.studio' },
  { name: 'Master System Orchestrator (Cloud Run)', url: 'https://master-system-orchestrator-328550544428.us-west1.run.app' },
  { name: 'AI Website Builder 2 (Cloud Run)', url: 'https://instant-online-success-ai-website-builder-2-779254500181.us-west1.run.app' },
  { name: 'Advertising Company (AI Studio)', url: 'https://instant-online-success-advertising-company.ai.studio' },
  { name: 'AI Consulting Firm Hub (Cloud Run)', url: 'https://ai-consulting-firm-hub-193720732377.us-west1.run.app' },
  { name: 'Instant Success Holodeck (AI Studio)', url: 'https://instant-success-holodeck.ai.studio' },
  { name: 'Untitled 9385 (AI Studio)', url: 'https://untitled-9385.ai.studio' },
  { name: 'Instant Online Success 2 (Cloud Run)', url: 'https://instant-online-success-2-328550544428.us-west1.run.app' },
  { name: 'Instant Site AI (AI Studio)', url: 'https://instant-site-ai.ai.studio' },
  { name: 'Nexus Realm (Cloud Run)', url: 'https://nexus-realm-328550544428.us-west1.run.app' },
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
