// Connected apps (no network): list parsing, https only, owner console card, health shows host names.
process.env.STORE = 'memory';
delete process.env.CONNECTED_APP_URLS;
const apps = require('../src/apps');
const results = [];
const check = (name, ok) => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}`); };
check('Default list has all 26 apps', ['instant-online-success-ai-website-builder-1.ai.studio', 'the-oracle-success-platform.ai.studio', 'instant-online-success-one-engine-website-bu-zjns-328550544428.us-west1.run.app', 'quantum-vr-theater.ai.studio', 'cloud-master-script-328550544428.us-west1.run.app', 'one-file-ai-web-builder.ai.studio', 'untitled-7298.ai.studio', 'untitled-6531.ai.studio', 'untitled-6648.ai.studio', 'success-platform.ai.studio', 'doom-content-engin.com', 'untitled-328550544428.us-west1.run.app', 'masterbotcosld.ai.studio', 'quantum-search-ai.ai.studio', 'untitled-5305.ai.studio', 'datastream-bridge.ai.studio', 'untitled-8991.ai.studio', 'master-system-orchestrator-328550544428.us-west1.run.app', 'instant-online-success-ai-website-builder-2-779254500181.us-west1.run.app', 'instant-online-success-advertising-company.ai.studio', 'ai-consulting-firm-hub-193720732377.us-west1.run.app', 'instant-success-holodeck.ai.studio', 'untitled-9385.ai.studio', 'instant-online-success-2-328550544428.us-west1.run.app', 'instant-site-ai.ai.studio', 'nexus-realm-328550544428.us-west1.run.app'].every((h) => apps.list().some((a) => a.host === h)));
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
