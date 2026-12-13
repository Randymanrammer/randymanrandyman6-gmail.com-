// PIECE 1 TEST (Randy, 2026-12-13) - no network, no real Stripe key.
//   - enrollment record saved BEFORE checkout and tied to the Stripe session
//   - same email can't open a second checkout (no double charge)
//   - webhook marks the enrollment paid (membership only from the signed webhook)
//   - Refund Option B: 2-tap cancel before building ends the plan now and only
//     QUEUES the $4.99 refund for Randy; after building, the $4.99 is never refundable
//   - /status never errors, even when the database read fails
const crypto = require('crypto');
process.env.STORE = 'memory';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock_not_a_real_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_' + crypto.randomBytes(24).toString('hex');
process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
delete process.env.RESEND_API_KEY;
delete process.env.STRIPE_PRICE_SIGNUP; delete process.env.STRIPE_PRICE_MONTHLY; delete process.env.STRIPE_PRICE_EXTRA_SITE;

const http = require('http');
const Stripe = require('stripe');
const billing = require('../src/billing');
const auth = require('../src/auth');
const app = require('../src/server');
const { store } = require('../src/store');

const results = [];
function check(name, ok, info = '') {
  results.push(!!ok);
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  - ' + info : ''}`);
}

// ---------- Mock Stripe ----------
const calls = [];
let n = 0;
const id = (p) => `${p}_${++n}`;
const priceDb = {};
const NOW = Math.floor(Date.now() / 1000);
const subs = {};
const newSub = (sid, cid, enrollment) => (subs[sid] = { id: sid, customer: cid, status: 'trialing', trial_end: NOW + 30 * 86400, metadata: { flow: 'signup', age18: 'yes', enrollment }, items: { data: [] } });
const csDb = {};
const customers = {};
const invoices = {};
const mock = {
  prices: {
    list: async () => ({ data: [] }),
    retrieve: async (pid) => priceDb[pid],
    create: async (p) => { const pr = { id: id('price'), active: true, type: p.recurring ? 'recurring' : 'one_time', recurring: p.recurring ? { interval_count: 1, ...p.recurring } : null, ...p }; priceDb[pr.id] = pr; return pr; },
  },
  products: { create: async (p) => ({ id: id('prod'), ...p }) },
  checkout: { sessions: {
    create: async (params) => { calls.push(['checkout.sessions.create', params]); const cs = { id: 'cs_test_' + crypto.randomBytes(8).toString('hex'), url: 'https://checkout.stripe.com/c/pay/' + n++, status: 'open', created: NOW, params }; csDb[cs.id] = cs; return cs; },
    retrieve: async (cid) => csDb[cid],
  } },
  subscriptions: {
    retrieve: async (sid) => subs[sid],
    cancel: async (sid) => { calls.push(['subscriptions.cancel', sid]); subs[sid] = { ...subs[sid], status: 'canceled' }; return subs[sid]; },
    update: async (sid, p) => { calls.push(['subscriptions.update', sid, p]); subs[sid] = { ...subs[sid], cancel_at_period_end: !!p.cancel_at_period_end }; return subs[sid]; },
  },
  customers: { retrieve: async (cid) => customers[cid] },
  invoices: {
    list: async ({ subscription }) => ({ data: Object.values(invoices).filter((i) => i.subscription === subscription) }),
    retrieve: async (iid) => invoices[iid],
  },
  refunds: { create: async () => { calls.push(['refunds.create']); throw new Error('refunds must never run in this test'); } },
};
billing._setClientForTests(mock);

let base;
async function post(path, form, cookie) {
  const r = await fetch(base + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded', ...(cookie ? { cookie } : {}) } });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
}
async function signedHook(event) {
  const payload = JSON.stringify(event);
  const header = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  const r = await fetch(base + '/webhooks/stripe', { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'stripe-signature': header } });
  return r.status;
}
function cookieFor(email) {
  let c = '';
  auth.startSession({ setHeader: (_k, v) => { c = v.split(';')[0]; } }, email, 'link');
  return c;
}
const FORM = (email) => ({ email, dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' });

// Sign up `email` end to end (enroll -> checkout -> signed webhook). Returns the member.
async function join(email, k) {
  const r = await post('/checkout', FORM(email));
  const cs = Object.values(csDb).find((c) => c.params.customer_email === email);
  const cid = 'cus_' + k, sid = 'sub_' + k;
  customers[cid] = { id: cid, email };
  newSub(sid, cid, cs.params.subscription_data.metadata.enrollment);
  invoices['in_' + k] = { id: 'in_' + k, customer: cid, subscription: sid, billing_reason: 'subscription_create', amount_paid: 499 };
  Object.assign(cs, { status: 'complete', subscription: sid, customer: cid });
  await signedHook({ id: 'evt_' + k, object: 'event', type: 'checkout.session.completed', created: NOW, data: { object: { id: cs.id, object: 'checkout.session', subscription: sid, customer: cid } } });
  return { r, cs, member: await billing.memberByEmail(email) };
}

(async () => {
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;

  // ---- Enrollment record + duplicate block ----
  const home = await (await fetch(base + '/')).text();
  const form = home.slice(home.indexOf('<form method="post" action="/checkout"'));
  check('18+ box is the FIRST field of the enrollment form', form.indexOf('name="adult"') > 0 && form.indexOf('name="adult"') < form.indexOf('name="email"'));
  check('Form says we never ask for SSN, EIN or bank login', home.includes('never ask for your Social Security number, EIN or bank login'));
  check('Form has no SSN/EIN/bank fields', !/name="(ssn|ein|bank|routing|account)/i.test(form.slice(0, form.indexOf('</form>'))));

  const r1 = await post('/checkout', FORM('alice@example.com'));
  const enr = await store.where('enrollments', 'email', 'alice@example.com');
  const cs1 = Object.values(csDb)[0];
  check('Enrollment record saved before checkout (email, date of birth, phone)', enr.length === 1 && enr[0].status === 'started' && enr[0].dob === '1990-05-01' && enr[0].phone === '7025550100');
  check('Stripe session is tied to the enrollment record', cs1.params.client_reference_id === enr[0].id && cs1.params.subscription_data.metadata.enrollment === enr[0].id && enr[0].checkoutSessionId === cs1.id);
  check('Signup redirects to Stripe Checkout', r1.status === 303 && r1.location === cs1.url);
  const before = calls.filter((c) => c[0] === 'checkout.sessions.create').length;
  const r2 = await post('/checkout', FORM('alice@example.com'));
  check('Same email again while checkout is open: no 2nd Stripe session, sent back to the same one', r2.status === 303 && r2.location === cs1.url && calls.filter((c) => c[0] === 'checkout.sessions.create').length === before);

  // Paid but webhook not here yet -> still blocked
  Object.assign(cs1, { status: 'complete' });
  const r3 = await post('/checkout', FORM('alice@example.com'));
  check('Same email after paying (before webhook): blocked, no 2nd charge', r3.status === 200 && r3.text.includes('Already enrolled') && calls.filter((c) => c[0] === 'checkout.sessions.create').length === before);
  check('Enrollment alone does NOT turn membership on', !(await billing.memberByEmail('alice@example.com')));

  // ---- Webhook marks the enrollment paid ----
  const { member: bob } = await join('bob@example.com', 'bob');
  const be = (await store.where('enrollments', 'email', 'bob@example.com'))[0];
  check('Signed webhook turns membership on (saved in the store)', bob && bob.status === 'active');
  check('Webhook marks the enrollment paid and links it to the member', be.status === 'paid' && be.memberId === bob.id && bob.enrollmentId === be.id);
  const r4 = await post('/checkout', FORM('bob@example.com'));
  check('Duplicate email (already a member) blocked before charging', r4.status === 200 && r4.text.includes('Already a member'));

  // ---- Refund Option B: cancel before building ----
  const ck = cookieFor('bob@example.com');
  const dash = await (await fetch(base + '/dashboard', { headers: { cookie: ck } })).text();
  check('Dashboard (no site yet): cancel says it ends right away and the $100 never starts', dash.includes('cancels <b>right away</b>') && dash.includes('$4.99 refund is sent for approval'));
  const c1 = await post('/cancel', {}, ck);
  const apprB = (await store.where('approvals', 'memberId', bob.id)).filter((a) => a.type === 'refund');
  check('2-tap cancel before building: subscription cancelled now ($100 never starts)', calls.some((c) => c[0] === 'subscriptions.cancel' && c[1] === 'sub_bob') && c1.text.includes('will never start'));
  check('$4.99 refund QUEUED for Randy (pending), never sent automatically', apprB.length === 1 && apprB[0].status === 'pending' && apprB[0].amountCents === 499 && apprB[0].optionB === true && !calls.some((c) => c[0] === 'refunds.create'));
  check('Member is ended after cancel-before-building', (await billing.memberByEmail('bob@example.com')).status === 'ended');
  const oracleLog = await store.all('oracle');
  check('Oracle logs the cancel and the refund request', oracleLog.some((o) => o.what === 'member.cancel.before_building') && oracleLog.some((o) => o.what === 'refund.requested'));

  // ---- After building starts: no $4.99 refund ----
  const { member: cat } = await join('cat@example.com', 'cat');
  const ck2 = cookieFor('cat@example.com');
  const mk = await post('/sites', { businessName: 'Cat Cafe', siteName: 'cat-cafe-test' }, ck2);
  const catNow = await billing.memberByEmail('cat@example.com');
  check('Creating the first site marks building started', mk.status === 303 && !!catNow.buildingStartedAt && await billing.buildingStarted(catNow));
  const rr = await post('/billing/refund-request', { invoiceId: 'in_cat', reason: 'changed mind' }, ck2);
  check('After building: $4.99 refund request refused on the server', rr.status === 409 && !(await store.where('approvals', 'memberId', cat.id)).some((a) => a.type === 'refund'));
  const dash2 = await (await fetch(base + '/dashboard', { headers: { cookie: ck2 } })).text();
  check('Dashboard (building started): normal cancel, says $4.99 is not refundable', dash2.includes('not refundable') && !dash2.includes('cancels <b>right away</b>'));
  const nCancel = calls.filter((c) => c[0] === 'subscriptions.cancel').length;
  await post('/cancel', {}, ck2);
  check('Cancel after building: ends at period end (no immediate cancel, no refund queued)', calls.some((c) => c[0] === 'subscriptions.update' && c[1] === 'sub_cat' && c[2].cancel_at_period_end === true) && calls.filter((c) => c[0] === 'subscriptions.cancel').length === nCancel && !(await store.where('approvals', 'memberId', cat.id)).some((a) => a.type === 'refund'));

  // ---- /cancel link + /status ----
  const gc = await fetch(base + '/cancel', { redirect: 'manual', headers: { cookie: ck2 } });
  check('Signed in: Cancel my plan link opens Dashboard -> Membership', gc.status === 303 && gc.headers.get('location') === '/dashboard#cancel');
  await store.set('uptime', 'odd', { siteId: 'x', up: true, lastCheck: new Date() });
  await store.set('botruns', 'odd', { bot: 'uptime', startedAt: new Date(), finishedAt: 'x', ok: true });
  let st = await fetch(base + '/status');
  check('/status works with non-text times in the database', st.status === 200 && (await st.text()).includes('Platform status'));
  const realAll = store.all.bind(store);
  store.all = async () => { throw new Error('database not ready'); };
  const origErr = console.error; console.error = () => {};
  st = await fetch(base + '/status');
  console.error = origErr; store.all = realAll;
  check('/status never errors even when the database read fails', st.status === 200 && (await st.text()).includes('Platform status'));

  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  server.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
