// Base checks (no network): /api/health shows key NAMES only, privacy/terms
// pages exist, marketing email needs an unsubscribe link + mailing address,
// owner console is closed to everyone else.
process.env.STORE = 'memory';
for (const k of ['STRIPE_SECRET_KEY', 'GITHUB_TOKEN', 'RESEND_API_KEY', 'BUSINESS_MAILING_ADDRESS']) delete process.env[k];
process.env.GEMINI_API_KEY = 'test-value-should-never-show';
const http = require('http');
const app = require('../src/server');
const { sendEmail } = require('../src/email');
const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  - ' + info : ''}`); };
(async () => {
  const server = http.createServer(app).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(base + '/api/health'); const txt = await r.text(); const h = JSON.parse(txt);
  check('/api/health: name + up', r.status === 200 && h.name && h.up === true && h.ok === true);
  check('/api/health lists missing key names', h.missingKeys.includes('STRIPE_SECRET_KEY') && !h.missingKeys.includes('GEMINI_API_KEY'));
  check('/api/health never shows key values', !txt.includes('test-value-should-never-show'));
  for (const p of ['/legal/privacy', '/legal/terms', '/legal/refunds']) {
    const r = await fetch(base + p, { redirect: 'manual' });
    check(`${p} forwards to this site's policy page`, r.status === 301 && /^\/(privacy|terms|refund)$/.test(r.headers.get('location')));
  }
  const pol = {};
  for (const p of ['privacy', 'terms', 'refund']) { const r = await fetch(base + '/' + p); pol[p] = r.status === 200 ? await r.text() : ''; }
  check('/privacy, /terms, /refund are served here (200)', Object.values(pol).every(Boolean));
  const PRICE = '$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online.';
  check('Terms + Refund show the exact price, online cancel, refund Option B, hosting', pol.terms.includes(PRICE) && pol.refund.includes(PRICE) && pol.terms.includes('Hosting included') && pol.refund.includes('/cancel') && pol.refund.includes('refundable only before you start building') && !/by email or phone/i.test(pol.terms + pol.refund));
  check('Privacy: no SSN/EIN/bank login asked; one cookie; no selling', pol.privacy.includes('never ask for your SSN') && pol.privacy.includes('One essential sign-in cookie') && pol.privacy.includes("don't sell"));
  const homeHtml = await (await fetch(base + '/')).text();
  check('Home works with no Stripe key ("Not connected")', homeHtml.includes('Not connected'));
  // Randy hosts every member site (2026-12-13): the main site says so.
  check('Home says hosting is included ("built and hosted for you", "Hosting included") and has no bare Stripe link', /built and hosted for you/i.test(homeHtml) && /Hosting included/.test(homeHtml) && !/(buy|checkout)\.stripe\.com/i.test(homeHtml));
  check('Home shows refund Option B and a no-guarantee line', homeHtml.includes('refundable only before you start building') && homeHtml.includes('We do not promise any income'));
  const st = await fetch(base + '/status');
  check('/status page loads (200)', st.status === 200 && (await st.text()).includes('Platform status'));
  const cx = await fetch(base + '/cancel', { redirect: 'manual' });
  check('/cancel (footer link) is an online cancel page, not email-only', cx.status === 200 && (await cx.text()).includes('Sign in to cancel'));
  check('Owner console closed without owner Google sign-in', (await fetch(base + '/owner', { redirect: 'manual' })).status === 404);
  const a = await sendEmail({ to: 'x@example.com', subject: 'News', html: '<p>hi</p>', kind: 'newsletter', marketing: true });
  check('Marketing email without unsubscribe link is blocked', /blocked/.test(a.status), a.status);
  const b = await sendEmail({ to: 'x@example.com', subject: 'News', html: '<p>hi</p>', kind: 'newsletter', marketing: true, unsubscribeUrl: 'https://success-domain.com/unsubscribe?t=x' });
  check('Marketing email without BUSINESS_MAILING_ADDRESS is blocked', /mailing address/.test(b.status), b.status);
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  server.close(); process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
