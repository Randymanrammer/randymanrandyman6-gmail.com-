#!/usr/bin/env node
// INSTANT ONLINE SUCCESS - live site check (Node.js, the site's own language).
// Read-only: it only opens pages. It never changes anything and needs no keys.
// Run:  node tools/check-site.js                 (checks success-domain.com)
//       node tools/check-site.js https://instant-online-success-328550544428.us-central1.run.app
const BASE = (process.argv[2] || 'https://success-domain.com').replace(/\/$/, '');
const PRICE = '$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online.';
const PAGES = ['/', '/status', '/help', '/login', '/templates', '/standards', '/privacy', '/terms', '/refund'];
let bad = 0;
const line = (ok, what) => { if (!ok) bad++; console.log(`${ok ? 'OK ' : '-- '} ${what}`); };

(async () => {
  console.log(`Site: ${BASE}`);
  try {
    const h = await (await fetch(BASE + '/api/health', { signal: AbortSignal.timeout(20000) })).json();
    line(h.ok === true, `health: ${h.ok ? 'up' : 'NOT ok'} (database: ${h.store || '?'})`);
    for (const k of h.missingKeys || []) line(false, `${k} missing (put it in Secret Manager)`);
    for (const k of h.missingOptionalSettings || []) console.log(`..  ${k} not set (optional)`);
  } catch (e) { line(false, `health check failed: ${e.message}`); }
  for (const p of PAGES) {
    try {
      const r = await fetch(BASE + p, { signal: AbortSignal.timeout(20000) });
      const t = await r.text();
      line(r.status === 200, `${p} (${r.status})`);
      if (p === '/') {
        line(t.includes(PRICE), 'home shows the exact price');
        line(/Hosting included/.test(t), 'home says "Hosting included"');
        line(!/(buy|checkout)\.stripe\.com/.test(t), 'no bare Stripe payment link');
      }
      if (p === '/refund') line(t.includes('refundable only before you start building'), 'refund page: $4.99 refundable before building');
    } catch (e) { line(false, `${p} failed: ${e.message}`); }
  }
  console.log(bad ? `\n${bad} thing(s) need attention.` : '\nAll good.');
  process.exit(bad ? 1 : 0);
})();
