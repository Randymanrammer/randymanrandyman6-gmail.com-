// Main address www.success-domains.com; the older address forwards to it.
process.env.STORE = 'memory';
delete process.env.DOMAIN; delete process.env.OLD_DOMAINS; delete process.env.SUBDOMAINS_LIVE;
const http = require('http');
const express = require('express');
const config = require('../src/config');
let failed = 0;
const check = (n, ok, d = '') => { console.log(`${ok ? 'PASS' : 'FAIL'}  ${n}${ok ? '' : ' ' + d}`); if (!ok) failed++; };

(async () => {
  const app = express();
  require('../src/publicSite').mount(app);
  app.use((_req, res) => res.send('main'));
  const srv = app.listen(0, '127.0.0.1'); await new Promise((r) => srv.once('listening', r));
  const ask = (host, path, method = 'GET') => new Promise((res) => { const r = http.request({ host: '127.0.0.1', port: srv.address().port, path, method, headers: { host } }, (x) => { x.resume(); x.on('end', () => res({ s: x.statusCode, to: x.headers.location })); }); r.end(); });
  const goes = async (n, host, path, to) => { const r = await ask(host, path); check(n, r.s === 301 && r.to === to, JSON.stringify(r)); };

  check('Main domain is success-domains.com', config.domain === 'success-domains.com');
  let r = await ask('success-domain.com', '/');
  check('No forwarding until BASE_URL is the new address', r.s === 200, JSON.stringify(r));

  config.baseUrl = 'https://www.success-domains.com';
  await goes('Old address forwards, keeping page and query', 'success-domain.com', '/login?ref=a', 'https://www.success-domains.com/login?ref=a');
  await goes('Old www address forwards', 'www.success-domain.com', '/', 'https://www.success-domains.com/');
  await goes('New address without www goes to www', 'success-domains.com', '/terms', 'https://www.success-domains.com/terms');
  await goes('Old member address uses the backup address', 'joes.success-domain.com', '/menu', 'https://www.success-domains.com/s/joes/menu');
  process.env.SUBDOMAINS_LIVE = 'yes';
  await goes('Old member address uses the new subdomain once live', 'joes.success-domain.com', '/menu', 'https://joes.success-domains.com/menu');
  r = await ask('www.success-domains.com', '/'); check('Main address does not loop', r.s === 200, JSON.stringify(r));
  r = await ask('success-domain.com', '/webhooks/stripe', 'POST'); check('Stripe webhook is not redirected', r.s === 200, JSON.stringify(r));
  r = await ask('success-domain.com', '/api/health'); check('Health check is not redirected', r.s === 200, JSON.stringify(r));
  srv.close();
  process.exit(failed ? 1 : 0);
})();
