// Improvement batch tests (see the architecture repo's ROADMAP-300.md).
const crypto = require('crypto');
Object.assign(process.env, { STORE: 'memory', TOKEN_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex'), CRON_SECRET: crypto.randomBytes(16).toString('hex') });
const http = require('http');
let pass = 0, fail = 0;
const check = (id, name, ok, info = '') => { ok ? pass++ : fail++; console.log(`${ok ? 'PASS' : 'FAIL'}  ${id} ${name}${info ? '  - ' + info : ''}`); };
(async () => {
  const config = require('../src/config');
  const app = require('../src/server');
  const { store } = require('../src/store');
  const bots = require('../src/bots');
  const docs = require('../src/doc');
  const templates = require('../src/templates');
  const { plain } = require('../src/email');
  const server = app.listen(0, '127.0.0.1'); await new Promise((r) => server.once('listening', r));
  const port = server.address().port; config.baseUrl = `http://127.0.0.1:${port}`;
  const get = (path, headers = {}) => new Promise((res) => http.get({ host: '127.0.0.1', port, path, headers }, (r) => { let b = ''; r.on('data', (c) => (b += c)); r.on('end', () => res({ status: r.statusCode, headers: r.headers, text: b })); }));

  const m = await store.get('members', await store.add('members', { email: 'a@example.com', status: 'active', settings: {} }));
  const d = docs.parseDetails({ businessName: 'Visit Test' });
  const doc = docs.buildDoc(d, templates.BUILT_IN[0]);
  const sid = await store.add('sites', { memberId: m.id, slug: 'visit-test', details: d, doc, publishedDoc: doc, published: true, archived: false });

  // O: atomic visit counter - 25 visitors at the same moment all counted
  await Promise.all(Array.from({ length: 25 }, () => get('/s/visit-test/', { 'user-agent': 'Mozilla/5.0' })));
  await new Promise((r) => setTimeout(r, 200));
  const st = await store.get('stats', `${sid}_${new Date().toISOString().slice(0, 10)}`);
  check('O-01', 'Visits counted atomically (25 at once)', st?.visits === 25 && st.pages.home === 25, JSON.stringify(st && { v: st.visits, p: st.pages }));

  // O: bots keep one last-run record; supervisor uses it
  await bots.run('security');
  const last = await bots.lastRun('security');
  check('O-02', 'Per-bot last-run record kept', last?.ok === true && last.finishedAt);
  await store.set('botrunning', 'links', { bot: 'links', runId: await store.add('botruns', { bot: 'links', startedAt: new Date(Date.now() - 3600e3).toISOString() }), startedAt: new Date(Date.now() - 3600e3).toISOString() });
  const sup = await bots.BOTS.supervisor();
  check('O-03', 'Supervisor spots a stuck bot from the running record and re-runs it', sup.tookOver.includes('links') && (await bots.lastRun('links'))?.by === 'twin');

  // O: owner digest reads only the last day of the Oracle
  await store.add('oracle', { who: 'stripe', what: 'member.joined', details: { email: 'old@example.com' }, when: '2020-01-01T00:00:00.000Z' });
  await store.add('oracle', { who: 'stripe', what: 'member.joined', details: { email: 'new@example.com' }, when: new Date().toISOString() });
  const dg = await bots.BOTS.owner_digest();
  check('O-04', 'Daily owner report counts only the last 24 hours', dg.newMembers === 1);

  // P: security headers + noindex on private pages
  const home = await get('/');
  const dash = await get('/dashboard');
  check('P-01', 'Security headers (CSP frame-ancestors, Permissions-Policy, nosniff)', /frame-ancestors 'self'/.test(home.headers['content-security-policy']) && home.headers['permissions-policy'] && home.headers['x-content-type-options'] === 'nosniff');
  check('P-02', 'HSTS on HTTPS', /max-age=31536000/.test((await get('/', { 'x-forwarded-proto': 'https' })).headers['strict-transport-security'] || ''));
  check('P-03', 'Private pages kept out of search engines', /noindex/.test(dash.headers['x-robots-tag'] || '') && !home.headers['x-robots-tag']);

  // P: plain-text email copy
  const t = plain('<p>Hi <a href="https://x.example/billing">Billing</a></p><ul><li>One</li></ul>');
  check('P-04', 'Every email has a readable plain-text copy', t.includes('Billing (https://x.example/billing)') && t.includes('- One') && !/[<>]/.test(t));

  // B: health shows version
  const h = JSON.parse((await get('/healthz')).text);
  check('B-01', 'Health check reports the app version', h.ok && h.version);

  console.log(`\n${pass}/${pass + fail} passed`);
  server.close(); process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('CRASH', e.stack); process.exit(1); });
