// CHECKOUT + WEBHOOK TEST - no network, no real Stripe key.
// The Stripe client is replaced by a mock that records every call, so we can
// check exactly what the site would send to Stripe Checkout:
//   - $4.99 due today, $100/month on a 30-day trial, no $25 items at signup
//   - the server refuses a checkout without the "I agree" box
//   - the webhook rejects bad signatures and turns membership on for a good one
//   - the success redirect (/welcome) never turns membership on by itself
const crypto = require('crypto');
process.env.STORE = 'memory';
process.env.STRIPE_SECRET_KEY = 'sk_test_mock_not_a_real_key';
process.env.STRIPE_WEBHOOK_SECRET = 'whsec_' + crypto.randomBytes(24).toString('hex');
process.env.TOKEN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('hex');
delete process.env.RESEND_API_KEY;
delete process.env.STRIPE_PRICE_SIGNUP; delete process.env.STRIPE_PRICE_MONTHLY; delete process.env.STRIPE_PRICE_EXTRA_SITE;

const http = require('http');
const Stripe = require('stripe');
const config = require('../src/config');
const billing = require('../src/billing');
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
const sub = { id: 'sub_mock1', customer: 'cus_mock1', status: 'trialing', trial_end: NOW + 30 * 86400, metadata: { flow: 'signup', age18: 'yes' }, items: { data: [] } };
let enrollmentId = null;
const csDb = {};
const mock = {
  prices: {
    list: async () => ({ data: [
      // A WRONG price sitting on the plan lookup key (e.g. $125 set up by mistake) must be ignored.
      { id: 'price_wrong', lookup_key: 'ios_plan_monthly_100', active: true, currency: 'usd', unit_amount: 12500, recurring: { interval: 'month', interval_count: 1 } },
    ] }),
    retrieve: async (pid) => priceDb[pid],
    create: async (p) => { const pr = { id: id('price'), active: true, type: p.recurring ? 'recurring' : 'one_time', recurring: p.recurring ? { interval_count: 1, ...p.recurring } : null, ...p }; priceDb[pr.id] = pr; calls.push(['prices.create', p]); return pr; },
  },
  products: { create: async (p) => ({ id: id('prod'), ...p }) },
  checkout: { sessions: {
    create: async (params) => { calls.push(['checkout.sessions.create', params]); const cs = { id: 'cs_test_' + crypto.randomBytes(8).toString('hex'), url: 'https://checkout.stripe.com/c/pay/mock', status: 'open', created: NOW }; csDb[cs.id] = cs; return cs; },
    retrieve: async (cid) => csDb[cid],
  } },
  subscriptions: { retrieve: async () => sub },
  customers: { retrieve: async (cid) => ({ id: cid, email: 'new-buyer@example.com' }) },
};
billing._setClientForTests(mock);

let base;
async function post(path, form) {
  const r = await fetch(base + path, { method: 'POST', redirect: 'manual', body: new URLSearchParams(form).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  return { status: r.status, location: r.headers.get('location'), text: await r.text() };
}
async function hook(payload, header) {
  const r = await fetch(base + '/webhooks/stripe', { method: 'POST', body: payload, headers: { 'content-type': 'application/json', 'stripe-signature': header } });
  return r.status;
}

(async () => {
  const server = http.createServer(app).listen(0);
  base = `http://127.0.0.1:${server.address().port}`;
  const TERMS = '$4.99 to start, then $100 per month starting 30 days after sign-up, for up to 3 websites, plus $25 per month for each extra website. Cancel anytime.';

  // Page shows exact terms + unchecked, required agree box
  const home = await (await fetch(base + '/')).text();
  check('Home shows the exact price terms', home.includes(TERMS));
  const box = (home.match(/<input type="checkbox" name="agree"[^>]*>/) || [''])[0];
  check('"I agree" box is unchecked and required in the browser', box && /\brequired\b/.test(box) && !/\bchecked\b/.test(box), box);

  const adultBox = (home.match(/<input type="checkbox" name="adult"[^>]*>/) || [''])[0];
  check('"I am 18 or older" box is unchecked and required in the browser', adultBox && /\brequired\b/.test(adultBox) && !/\bchecked\b/.test(adultBox), adultBox);
  const emailBox = (home.match(/<input id="email"[^>]*>/) || [''])[0];
  check('Signup email is required (members sign in with it)', /\brequired\b/.test(emailBox), emailBox);

  // Server refuses without 18+ or without an email
  for (const form of [{ email: 'a@example.com', agree: 'yes' }, { email: 'a@example.com', agree: 'yes', adult: 'no' }]) {
    const r = await post('/checkout', form);
    check(`Server refuses checkout without "18 or older" (${JSON.stringify(form.adult)})`, r.status === 400);
  }
  for (const email of ['', '   ', 'not-an-email']) {
    const r = await post('/checkout', { email, agree: 'yes', adult: 'yes' });
    check(`Server refuses checkout without a valid email (${JSON.stringify(email)})`, r.status === 400);
  }

  // Server refuses without agree
  for (const form of [{ email: 'a@example.com', adult: 'yes' }, { email: 'a@example.com', adult: 'yes', agree: 'no' }, { email: 'a@example.com', adult: 'yes', agree: '' }]) {
    const r = await post('/checkout', form);
    check(`Server refuses checkout without "I agree" (${JSON.stringify(form.agree)})`, r.status === 400);
  }
  check('No Stripe session created without "I agree", 18+ or email', !calls.some((c) => c[0] === 'checkout.sessions.create'));
  check('No enrollment saved for refused forms', (await store.all('enrollments')).length === 0);

  // With agree -> exact Checkout params
  const r = await post('/checkout', { email: 'new-buyer@example.com', agree: 'yes', adult: 'yes' });
  check('With "I agree" -> redirect to Stripe Checkout', r.status === 303 && /^https:\/\/checkout\.stripe\.com\//.test(r.location || ''), String(r.status));
  const params = calls.find((c) => c[0] === 'checkout.sessions.create')[1];
  const li = params.line_items.map((l) => ({ ...priceDb[l.price], quantity: l.quantity }));
  check('Wrong $125 price on the lookup key is NOT used', !params.line_items.some((l) => l.price === 'price_wrong'));
  check('mode = subscription', params.mode === 'subscription');
  check('Stripe gets the member email (their sign-in)', params.customer_email === 'new-buyer@example.com');
  const enr = params.client_reference_id && await store.get('enrollments', params.client_reference_id);
  check('Enrollment saved BEFORE payment, ID sent to Stripe', !!enr && enr.email === 'new-buyer@example.com' && enr.status === 'checkout_started' && !!enr.confirmed18At && !!enr.agreedToPriceAt
    && params.metadata?.enrollment === enr.id && params.subscription_data?.metadata?.enrollment === enr.id);
  check('18+ confirmation recorded on the Stripe subscription', params.subscription_data?.metadata?.age18 === 'yes' && params.metadata?.age18 === 'yes');
  check('Line items: $100.00/month x1 + $4.99 one-time x1 only', li.length === 2
    && li.some((p) => p.unit_amount === 10000 && p.recurring?.interval === 'month' && p.quantity === 1)
    && li.some((p) => p.unit_amount === 499 && !p.recurring && p.quantity === 1), li.map((p) => `${p.unit_amount}${p.recurring ? '/mo' : ''}x${p.quantity}`).join(' + '));
  check('No $25 extra-site items at signup', !li.some((p) => p.unit_amount === 2500));
  check('30-day trial on the $100/month plan', params.subscription_data?.trial_period_days === 30);
  const byId = Object.fromEntries(Object.values(priceDb).map((p) => [p.id, p]));
  const dueToday = billing.amountDueToday(params, byId);
  check('Amount due today = $4.99', dueToday === 499, billing.money(dueToday));
  check('First $100 bill 30 days later', li.filter((p) => p.recurring).reduce((a, p) => a + p.unit_amount * p.quantity, 0) === 10000);
  check('Checkout is tagged with this builder (builder-1 by default)', params.metadata?.builder === 'builder-1' && params.subscription_data?.metadata?.builder === 'builder-1');
  check('Exact terms on the Stripe pay button', params.custom_text?.submit?.message === TERMS);
  check('Card is collected now (for the 30-day bill)', params.payment_method_collection === 'always');
  check('Prices come from code constants', config.plan.signupCents === 499 && config.plan.monthlyCents === 10000 && config.plan.extraSiteCents === 2500);

  // Env price IDs are validated too
  process.env.STRIPE_PRICE_MONTHLY = 'price_wrong'; priceDb.price_wrong = { id: 'price_wrong', active: true, currency: 'usd', unit_amount: 12500, recurring: { interval: 'month', interval_count: 1 } };
  billing._setClientForTests(mock);
  let refused = false; try { await billing.prices(); } catch (e) { refused = /does not match/.test(e.message); }
  check('An env price ID with the wrong amount is refused', refused);
  delete process.env.STRIPE_PRICE_MONTHLY;
  billing._setClientForTests(mock);
  await billing.prices();

  // /welcome before the webhook: no member created
  const csId = Object.keys(csDb)[0];
  enrollmentId = params.client_reference_id; sub.metadata.enrollment = enrollmentId;
  Object.assign(csDb[csId], { status: 'complete', subscription: sub.id, customer: sub.customer });
  const w = await fetch(base + '/welcome?session_id=' + csId, { redirect: 'manual' });
  check('Success redirect does NOT turn membership on', w.status === 200 && !(await billing.memberByCustomer(sub.customer)) && !(w.headers.get('set-cookie') || '').includes('ios_session='));

  // Webhook
  const event = { id: 'evt_mock_1', object: 'event', type: 'checkout.session.completed', created: NOW, data: { object: { id: csId, object: 'checkout.session', client_reference_id: enrollmentId, metadata: { enrollment: enrollmentId }, subscription: sub.id, customer: sub.customer } } };
  const payload = JSON.stringify(event);
  check('Webhook: missing signature rejected', (await hook(payload, '')) === 400);
  check('Webhook: forged signature rejected', (await hook(payload, `t=${NOW},v1=${'0'.repeat(64)}`)) === 400);
  const wrongSecret = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_wrong' });
  check('Webhook: signed with the wrong secret rejected', (await hook(payload, wrongSecret)) === 400);
  const good = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  check('Webhook: tampered body rejected', (await hook(payload.replace('evt_mock_1', 'evt_mock_2'), good)) === 400);
  check('No member after rejected webhooks', !(await billing.memberByCustomer(sub.customer)));
  check('Enrollment still unpaid after rejected webhooks and /welcome', (await store.get('enrollments', enrollmentId)).status === 'checkout_started');
  check('Webhook: good signature accepted', (await hook(payload, good)) === 200);
  const m = await billing.memberByCustomer(sub.customer);
  check('Good webhook turns membership on', m && m.status === 'active' && m.subscriptionStatus === 'trialing' && m.subscriptionId === sub.id);
  check('Member record shows the 18+ confirmation', !!m?.confirmed18At);
  const paidEnr = await store.get('enrollments', enrollmentId);
  check('Webhook marks that exact enrollment paid', paidEnr.status === 'paid' && paidEnr.memberId === m.id && m.enrollmentId === enrollmentId);
  check('Duplicate webhook is ignored', (await hook(payload, good)) === 200 && (await store.where('members', 'stripeCustomerId', sub.customer)).length === 1);
  const w2 = await fetch(base + '/welcome?session_id=' + csId, { redirect: 'manual' });
  check('After the webhook, /welcome signs the new member in', w2.status === 303 && (w2.headers.get('set-cookie') || '').includes('ios_session='));

  // Shared Stripe account: an event for another builder's subscription is ignored here.
  const otherSub = { id: 'sub_other', customer: 'cus_other', status: 'trialing', metadata: { flow: 'signup', builder: 'builder-2' }, items: { data: [] } };
  const savedRetrieve = mock.subscriptions.retrieve;
  mock.subscriptions.retrieve = async (sid) => (sid === otherSub.id ? otherSub : sub);
  const otherEvt = JSON.stringify({ id: 'evt_other_1', object: 'event', type: 'customer.subscription.created', created: NOW, data: { object: otherSub } });
  const otherOk = (await hook(otherEvt, Stripe.webhooks.generateTestHeaderString({ payload: otherEvt, secret: process.env.STRIPE_WEBHOOK_SECRET }))) === 200;
  check("Another builder's Stripe event is ignored (no member created here)", otherOk && !(await billing.memberByCustomer('cus_other')));
  mock.subscriptions.retrieve = savedRetrieve;

  // Former member can't be routed into a no-trial charge from the public form
  calls.length = 0;
  await store.update('members', m.id, { status: 'ended' });
  const again = await post('/checkout', { email: 'new-buyer@example.com', agree: 'yes', adult: 'yes' });
  check('Public form never starts a rejoin charge for a former member', again.status === 200 && !calls.some((c) => c[0] === 'checkout.sessions.create'));

  console.log(`\nAMOUNT DUE TODAY at signup: ${billing.money(dueToday)} (then $100.00/month starting 30 days later)`);
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  server.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
