// Legacy gate tests (no network): fake "old site" upstream that has a buy.stripe.com link.
const http = require('http');
const { createGate } = require('./server');
const BUY = 'https://buy.stripe.com/fZu9AU6Jd1wS3tJgOseEo01';
const MAIN = 'https://instant-online-success-328550544428.us-central1.run.app';
const results = [];
const check = (name, ok) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
(async () => {
  const old = http.createServer((req, res) => {
    const p = req.url.split('?')[0];
    if (p === '/privacy') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(`<h1>Privacy Policy</h1><a href="${BUY}">Get started</a><a href="/">Home</a>`); }
    if (p === '/terms') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end('<h1>Terms of Service</h1><p>Your business online, built and hosted for you. Hosting included.</p>'); }
    if (p === '/refund') { res.writeHead(301, { location: BUY }); return res.end(); }
    if (p === '/assets/app.js') { res.writeHead(200, { 'content-type': 'application/javascript' }); return res.end(`const u="${BUY}?prefilled_email=a";`); }
    if (p === '/logo.png') { res.writeHead(200, { 'content-type': 'image/png' }); return res.end(Buffer.from([137, 80, 78, 71])); }
    res.writeHead(200, { 'content-type': 'text/html' }); res.end(`<a href="${BUY}">Get started</a>`);
  }).listen(0);
  const gate = createGate({ MAIN_URL: MAIN + '/', LEGACY_URL: `http://127.0.0.1:${old.address().port}` }).listen(0);
  const base = `http://127.0.0.1:${gate.address().port}`;
  const get = (p) => fetch(base + p, { redirect: 'manual' });

  for (const p of ['/', '/checkout', '/get-started', '/signup?plan=x', '/api/checkout', '/pricing']) {
    const r = await get(p);
    check(`${p} -> 302 to main site, never Stripe`, r.status === 302 && r.headers.get('location') === MAIN + '/');
  }
  const post = await fetch(base + '/api/checkout', { method: 'POST', redirect: 'manual' });
  check('POST /api/checkout -> sent to main site, no checkout here', post.status === 302 && post.headers.get('location') === MAIN + '/');
  const priv = await get('/privacy'); const pt = await priv.text();
  check('/privacy still served (main site links to it)', priv.status === 200 && pt.includes('Privacy Policy'));
  check('/privacy has no Stripe link left; points to main', !/stripe\.com/i.test(pt) && pt.includes(MAIN + '/'));
  const tt = await (await get('/terms')).text();
  check('/terms still served', tt.includes('Terms of Service'));
  check('/terms: no hosting wording ("hosted for you" / "Hosting included") passes through', !/hosted for you|hosting included/i.test(tt) && tt.includes('built for you'));
  const ref = await get('/refund');
  check('old site redirect to Stripe is not followed -> main', ref.status === 302 && ref.headers.get('location') === MAIN + '/');
  const js = await (await get('/assets/app.js')).text();
  check('Stripe link inside page scripts is rewritten', !/stripe\.com/i.test(js) && js.includes(MAIN));
  const png = Buffer.from(await (await get('/logo.png')).arrayBuffer());
  check('images pass through untouched', png.length === 4 && png[0] === 137);
  const h = await (await get('/api/health')).json();
  check('/api/health: name, up, ok, checkoutHere false, no missing settings', h.name && h.up === true && h.ok === true && h.checkoutHere === false && h.missingKeys.length === 0);

  const bare = createGate({}).listen(0);
  const b2 = `http://127.0.0.1:${bare.address().port}`;
  const hb = await (await fetch(b2 + '/api/health')).json();
  check('missing settings: health lists names, no crash', hb.up === true && hb.ok === false && hb.missingKeys.join() === 'MAIN_URL,LEGACY_URL');
  const r0 = await fetch(b2 + '/', { redirect: 'manual' });
  check('missing settings: home says moved, no Stripe', r0.status === 503 && !/stripe/i.test(await r0.text()));
  bare.close(); gate.close(); old.close();
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
