// NETWORK SITES TEST - no network, no real Stripe key (mock client).
//   10 stores seeded OFF; owner-only console; content check; refund policy required;
//   "Coming soon" for unready products; one-time checkout; paid only from the signed webhook;
//   a store order never creates a membership; analytics counts views and sales.
const crypto = require('crypto');
process.env.STORE = 'memory';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock_not_a_real_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_' + crypto.randomBytes(24).toString('hex');
process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
delete process.env.RESEND_API_KEY; delete process.env.GEMINI_API_KEY;

const http = require('http');
const Stripe = require('stripe');
const config = require('../src/config');
const auth = require('../src/auth');
const billing = require('../src/billing');
const net = require('../src/network');
const app = require('../src/server');
const { store } = require('../src/store');

const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  - ' + info : ''}`); };

const sessions = [];
billing._setClientForTests({
  checkout: { sessions: { create: async (p) => { sessions.push(p); return { id: 'cs_test_' + sessions.length, url: 'https://checkout.stripe.com/c/pay/mock' }; } } },
  subscriptions: { retrieve: async () => { throw new Error('must not be called for a store order'); } },
});

config.ownerEmail = 'owner@example.test';
config.ownerEmailSha256 = crypto.createHash('sha256').update(config.ownerEmail).digest('hex');
const cookieFor = (email, m = 'google') => 'ios_session=' + encodeURIComponent(auth.sign({ email, m, exp: Date.now() + 864e5 }, 'session'));
const OWNER = cookieFor(config.ownerEmail), STRANGER = cookieFor('someone@example.test'), OWNER_BY_LINK = cookieFor(config.ownerEmail, 'link');

let base;
async function req(method, path, { form, cookie, ua } = {}) {
  const r = await fetch(base + path, { method, redirect: 'manual', headers: { ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}), ...(cookie ? { cookie } : {}), ...(ua ? { 'user-agent': ua } : {}) }, body: form ? new URLSearchParams(form).toString() : undefined });
  return { status: r.status, location: r.headers.get('location') || '', text: await r.text() };
}
async function hook(obj, { sign = true, id = 'evt_' + crypto.randomBytes(6).toString('hex') } = {}) {
  const payload = JSON.stringify({ id, type: 'checkout.session.completed', created: Math.floor(Date.now() / 1000), data: { object: obj } });
  const header = sign ? Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET }) : 't=1,v1=bad';
  const r = await fetch(base + '/webhooks/stripe', { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'stripe-signature': header } });
  return r.status;
}

(async () => {
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  const list = await net.list();
  check('10 starter stores, all OFF', list.length === 10 && list.every((s) => s.live === false));
  check('Seeding again never duplicates or overwrites', (await net.seed()) === 0 && (await net.list()).length === 10);
  check('Every starter store passes the content check (no promises)', list.every((s) => net.textCheck([s.name, s.tagline, ...s.products.flatMap((p) => [p.title, p.description])].join('\n')).length === 0));
  check('Store is hidden while OFF', (await req('GET', '/n/budget-builder')).status === 404);

  check('Console: visitor gets 404', (await req('GET', '/owner/network')).status === 404);
  check('Console: signed-in non-owner gets 404', (await req('GET', '/owner/network', { cookie: STRANGER })).status === 404);
  check('Console: owner email without Google sign-in gets 404', (await req('GET', '/owner/network', { cookie: OWNER_BY_LINK })).status === 404);
  check('Console: non-owner cannot turn a store on', (await req('POST', '/owner/network/budget-builder/on', { cookie: STRANGER })).status === 404 && !(await net.get('budget-builder')).live);
  const con = await req('GET', '/owner/network', { cookie: OWNER });
  check('Console: owner sees all 10 stores', con.status === 200 && (con.text.match(/Turn on/g) || []).length === 10);

  let r = await req('POST', '/owner/network/budget-builder/on', { cookie: OWNER });
  check('Turn on refused with no delivery link and no refund policy', !(await net.get('budget-builder')).live && decodeURIComponent(r.location).includes('refund policy') && decodeURIComponent(r.location).includes('delivery link'));

  const id1 = 'budget-builder-1';
  await req('POST', '/owner/network/budget-builder', { cookie: OWNER, form: { name: 'Budget Builder', tagline: 'Get rich with our planner', refundPolicy: 'Email us within 7 days if a file does not open.', [`url_${id1}`]: 'https://files.example.test/budget.pdf', [`price_${id1}`]: '9.00' } });
  r = await req('POST', '/owner/network/budget-builder/on', { cookie: OWNER });
  check('Income promise ("get rich") blocks turning on', !(await net.get('budget-builder')).live && /get rich/i.test(decodeURIComponent(r.location)));

  await req('POST', '/owner/network/budget-builder', { cookie: OWNER, form: { name: 'Budget Builder', tagline: 'Printable planners for bills and budgets.', refundPolicy: 'Email us within 7 days if a file does not open.', gaId: 'G-TEST1234', [`url_${id1}`]: 'https://files.example.test/budget.pdf', [`price_${id1}`]: '9.00', 'url_budget-builder-2': 'http://not-https.example.test/x' } });
  r = await req('POST', '/owner/network/budget-builder/on', { cookie: OWNER });
  check('Clean store with a ready product turns on', (await net.get('budget-builder')).live === true);
  check('Non-https delivery link is not accepted', (await net.get('budget-builder')).products[1].deliveryUrl === '');

  const pg = await req('GET', '/n/budget-builder');
  check('Store page: price, refund policy and no-promise note shown', pg.status === 200 && pg.text.includes('$9.00') && pg.text.includes('Email us within 7 days') && pg.text.includes(config.noGuarantee));
  check('Store page: unready products say Coming soon, no Buy button', (pg.text.match(/Coming soon/g) || []).length === 2 && (pg.text.match(/<button>Buy/g) || []).length === 1);
  check('Store page: Google Analytics tag added for its ID', pg.text.includes('gtag/js?id=G-TEST1234'));
  check('Store page: delivery link is never shown before payment', !pg.text.includes('files.example.test'));

  r = await req('POST', `/n/budget-builder/buy/budget-builder-2`, { form: { email: 'buyer@example.test' } });
  check('Unready product cannot be bought', r.status === 409 && sessions.length === 0);
  r = await req('POST', `/n/budget-builder/buy/${id1}`, { form: { email: 'buyer@example.test' } });
  const cs = sessions[0];
  check('Buy sends to Stripe Checkout, one-time payment, exact price', r.status === 303 && r.location.startsWith('https://checkout.stripe.com') && cs.mode === 'payment' && cs.line_items[0].price_data.unit_amount === 900 && cs.metadata.kind === 'network_order');
  const orderId = cs.metadata.order;
  const tok = net.orderToken(orderId);

  check('Order page: wrong token gets 404', (await req('GET', `/n/order/${orderId}?t=wrong`)).status === 404);
  let op = await req('GET', `/n/order/${orderId}?t=${tok}`);
  check('Order page before payment: processing, no download link', op.text.includes('Payment processing') && !op.text.includes('files.example.test'));

  const paidObj = { id: 'cs_test_1', mode: 'payment', payment_status: 'paid', amount_total: 900, currency: 'usd', customer_details: { email: 'buyer@example.test' }, metadata: cs.metadata };
  check('Webhook: bad signature rejected', (await hook(paidObj, { sign: false })) === 400 && (await store.get('network_orders', orderId)).status === 'open');
  await hook({ ...paidObj, amount_total: 1 });
  check('Webhook: wrong amount does not mark paid', (await store.get('network_orders', orderId)).status === 'open');
  check('Webhook: signed, correct payment accepted', (await hook(paidObj)) === 200 && (await store.get('network_orders', orderId)).status === 'paid');
  check('Webhook: repeat is harmless', (await hook(paidObj)) === 200);
  op = await req('GET', `/n/order/${orderId}?t=${tok}`);
  check('Order page after payment: download link shown', op.text.includes('https://files.example.test/budget.pdf'));
  check('Store order never creates a membership', (await store.all('members')).length === 0);
  check('Receipt email recorded for the buyer', (await store.all('emails')).some((e) => e.to === 'buyer@example.test' && e.kind === 'receipt'));

  await req('GET', '/n/budget-builder', { ua: 'Googlebot' });
  const nums = await net.numbers();
  check('Analytics: views (bots not counted) and the sale', nums['budget-builder'].views === 1 && nums['budget-builder'].sales === 1 && nums['budget-builder'].cents === 900);
  check('Oracle logs turning on and the paid order', (await store.all('oracle')).some((o) => o.what === 'network.live.on') && (await store.all('oracle')).some((o) => o.what === 'network.order.paid'));

  await req('POST', '/owner/network/budget-builder', { cookie: OWNER, form: { tagline: 'Double your money with planners' } });
  check('Editing in a promise switches a live store OFF', (await net.get('budget-builder')).live === false);

  server.close();
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
