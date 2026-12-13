// Legacy gate for the OLDER main site (Cloud Run service instant-online-success-site, us-west1).
// Step 1 (Dec 12, 2026): the old home page's "Get started" went straight to a Stripe payment link,
// skipping enrollment (18+, email, date of birth, phone, price consent). This gate replaces that
// public front door:
//   - every page except the policy pages -> 302 to the MAIN site (enrollment + checkout live there)
//   - /privacy, /terms, /refund (+ the files they need) are passed through from the old site,
//     which now runs privately as instant-online-success-site-legacy, because the main site
//     links to these policy pages; any buy.stripe.com link inside them is rewritten to MAIN_URL
//   - nothing on this gate can ever open Stripe.
// No dependencies, no keys. Settings (plain env vars): MAIN_URL, LEGACY_URL, LEGACY_AUTH=1.
const http = require('http');

const NAME = 'Instant Online Success (older address - gate)';
const POLICY = new Set(['/privacy', '/terms', '/refund', '/refunds', '/cancel']);
const ASSET = /^\/(assets|static|_next|build|images?|img|fonts?)\/|\.(js|mjs|css|map|png|jpe?g|gif|svg|ico|webp|avif|woff2?|ttf|otf|json|txt)$/i;
const STRIPE = /https?:\/\/(buy|checkout)\.stripe\.com\/[^\s"'<>)`\\]*/gi;
// "We build, we do not host": hosting wording from the old site is reworded on the way through.
const HOSTED = [[/\b(built|designed|made)\s+(and|&(amp;)?)\s+hosted\s+for\s+you\b/gi, '$1 for you'], [/\bhosted\s+for\s+you\b/gi, 'built for you'],
  [/\bhosting\s+included\b/gi, 'publishing included'], [/\bwe\s+host\b/gi, 'we build']];
const noHosting = (t) => HOSTED.reduce((x, [re, to]) => x.replace(re, to), t);
const TEXT = /^(text\/|application\/(javascript|json|xml|xhtml|manifest))/i;

function settings(env = process.env) {
  const clean = (u) => (u || '').trim().replace(/\/+$/, '');
  return { main: clean(env.MAIN_URL), legacy: clean(env.LEGACY_URL), auth: env.LEGACY_AUTH === '1' };
}

let tokenCache = { value: '', until: 0 };
async function idToken(audience) {
  if (tokenCache.value && Date.now() < tokenCache.until) return tokenCache.value;
  const r = await fetch(`http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/identity?audience=${encodeURIComponent(audience)}`,
    { headers: { 'Metadata-Flavor': 'Google' } });
  if (!r.ok) throw new Error(`metadata token ${r.status}`);
  tokenCache = { value: await r.text(), until: Date.now() + 45 * 60 * 1000 };
  return tokenCache.value;
}

function createGate(env = process.env) {
  const s = settings(env);
  return http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const send = (code, type, body, extra = {}) => { res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store', ...extra }); res.end(body); };

    if (path === '/api/health') {
      const missing = [!s.main && 'MAIN_URL', !s.legacy && 'LEGACY_URL'].filter(Boolean);
      return send(200, 'application/json', JSON.stringify({ name: NAME, ok: missing.length === 0, up: true, checkoutHere: false, missingKeys: missing }));
    }
    const isPolicy = POLICY.has(path.toLowerCase());
    if (!isPolicy && !ASSET.test(path)) {
      if (!s.main) return send(503, 'text/html; charset=utf-8', '<!doctype html><title>Moved</title><p>This address has moved. Sign-up is not available here.</p>');
      return send(302, 'text/html; charset=utf-8', `<a href="${s.main}/">Moved</a>`, { location: `${s.main}/` });
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method not allowed');
    if (!s.legacy) return send(503, 'text/html; charset=utf-8', `<!doctype html><title>Unavailable</title><p>This page is not available right now.${s.main ? ` <a href="${s.main}/">Go to the main site</a>.` : ''}</p>`);
    try {
      const headers = { 'accept-encoding': 'identity', accept: req.headers.accept || '*/*', 'user-agent': req.headers['user-agent'] || 'legacy-gate' };
      if (s.auth) headers.authorization = `Bearer ${await idToken(s.legacy)}`;
      const up = await fetch(s.legacy + url.pathname + url.search, { headers, redirect: 'manual' });
      if (up.status >= 300 && up.status < 400) {
        // Never follow the old site anywhere else (it could point at Stripe); send people to main instead.
        return send(302, 'text/html; charset=utf-8', 'Moved', { location: `${s.main || ''}/` });
      }
      const type = up.headers.get('content-type') || 'application/octet-stream';
      let body = Buffer.from(await up.arrayBuffer());
      if (TEXT.test(type)) body = Buffer.from(noHosting(body.toString('utf8').replace(STRIPE, `${s.main}/`)), 'utf8');
      const extra = { 'x-legacy-gate': '1' };
      if (ASSET.test(path) && up.ok) extra['cache-control'] = 'public, max-age=300';
      res.writeHead(up.status, { 'content-type': type, 'cache-control': 'no-store', ...extra });
      return res.end(req.method === 'HEAD' ? undefined : body);
    } catch (e) {
      console.error('legacy fetch failed:', e.message);
      return send(502, 'text/html; charset=utf-8', `<!doctype html><title>Unavailable</title><p>This page is not available right now.${s.main ? ` <a href="${s.main}/">Go to the main site</a>.` : ''}</p>`);
    }
  });
}

module.exports = { createGate, STRIPE, noHosting };
if (require.main === module) {
  const port = Number(process.env.PORT) || 8080;
  createGate().listen(port, () => console.log(`${NAME} on ${port}; missing settings: ${['MAIN_URL', 'LEGACY_URL'].filter((k) => !process.env[k]).join(', ') || 'none'}`));
}
