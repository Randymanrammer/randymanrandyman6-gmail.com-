// Randy's 100 best business practices (2026-12-16): exactly 100, shown on /standards, linked in the footer,
// and no income/results promise slips into the list.
process.env.STORE = 'memory';
const http = require('http');
const app = require('../src/server');
const { PRACTICES } = require('../src/practices');
const results = [];
const check = (name, ok) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
const all = PRACTICES.flatMap(([, items]) => items);
check('Exactly 100 practices in 10 groups of 10', all.length === 100 && PRACTICES.length === 10 && PRACTICES.every(([, i]) => i.length === 10));
check('No income or results promise in the list', !all.some((t) => /(you will|you'll) (earn|make)|guaranteed (income|results)|get rich quick/i.test(t)));
(async () => {
  const server = http.createServer(app).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const r = await fetch(base + '/standards'); const html = await r.text();
  check('/standards loads with all 100 practices', r.status === 200 && (html.match(/<li>/g) || []).length === 100 && html.includes('<ol start="91">'));
  check('Footer links to Our standards', (await (await fetch(base + '/')).text()).includes('href="/standards"'));
  server.close();
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})();
