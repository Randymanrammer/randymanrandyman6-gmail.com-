// Runs every test. The real-Stripe test (item20) runs only when a TEST-mode
// STRIPE_SECRET_KEY (sk_test_...) is set; otherwise it is skipped.
const { spawnSync } = require('child_process');
const path = require('path');
const key = process.env.STRIPE_SECRET_KEY || '';
const tests = ['checkout-mock-test.js', 'piece1-test.js', 'base-test.js', 'link-test.js', 'apps-test.js', 'network-test.js', 'improve-test.js', 'domain-test.js', 'items21-100-test.js', '../legacy-gate/test.js'];
if (/^(sk|rk)_test_/.test(key)) tests.push('item20-stripe-test.js');
else console.log(key ? 'SKIP  item20-stripe-test.js (refusing a non-test Stripe key)' : 'SKIP  item20-stripe-test.js (set STRIPE_SECRET_KEY=sk_test_... to run it against Stripe test mode)');
let failed = 0;
for (const t of tests) {
  console.log(`\n===== ${t}`);
  const env = { ...process.env, STORE: 'memory' };
  if (t !== 'item20-stripe-test.js') delete env.STRIPE_SECRET_KEY;
  const r = spawnSync(process.execPath, [path.join(__dirname, t)], { stdio: 'inherit', env });
  if (r.status !== 0) { failed++; console.log(`FAILED: ${t}`); }
}
console.log(failed ? `\n${failed} test file(s) failed` : '\nAll test files passed');
process.exit(failed ? 1 : 0);
