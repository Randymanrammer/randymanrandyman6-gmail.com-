// Connected apps (no network): list parsing, https only, owner console card, health shows host names.
process.env.STORE = 'memory';
delete process.env.CONNECTED_APP_URLS;
const apps = require('../src/apps');
const results = [];
const check = (name, ok) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
check('Default list is Success Platform + the AI Studio builder project (Oracle is built in)', apps.list().map((a) => a.host).join() === 'success-platform.ai.studio,instant-online-success-builder.ai.studio');
process.env.CONNECTED_APP_URLS = 'Builder=https://a.ai.studio, http://plain.example.com, https://b.run.app/x, https://a.ai.studio, junk';
const l = apps.list();
check('Named + plain https entries kept, http/junk/duplicates dropped', l.length === 2 && l[0].name === 'Builder' && l[1].url === 'https://b.run.app/x');
(async () => {
  global.fetch = async () => { throw Object.assign(new Error('x'), { name: 'TypeError' }); };
  const r = await apps.check(l[0]);
  check('Unreachable app shows Down, no crash', r.up === false && r.error === 'not reachable');
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
