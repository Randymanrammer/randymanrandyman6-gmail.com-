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
// Business name + password: required enrollment fields, added to every signup form below.
const E = { businessName: 'Acme Bakery', password: 'correct-horse-9' };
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
  for (const form of [{ ...E, email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes' }, { ...E, email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'no' }]) {
    const r = await post('/checkout', form);
    check(`Server refuses checkout without "18 or older" (${JSON.stringify(form.adult)})`, r.status === 400);
  }
  for (const email of ['', '   ', 'not-an-email']) {
    const r = await post('/checkout', { ...E, email, dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' });
    check(`Server refuses checkout without a valid email (${JSON.stringify(email)})`, r.status === 400);
  }

  // Server refuses without agree
  for (const form of [{ ...E, email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', adult: 'yes' }, { ...E, email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', adult: 'yes', agree: 'no' }, { ...E, email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', adult: 'yes', agree: '' }]) {
    const r = await post('/checkout', form);
    check(`Server refuses checkout without "I agree" (${JSON.stringify(form.agree)})`, r.status === 400);
  }
  // Enrollment: date of birth (18+) and phone are required, on the server too
  const under18 = new Date(); under18.setUTCFullYear(under18.getUTCFullYear() - 17);
  for (const [why, form] of [
    ['no date of birth', { ...E, email: 'a@example.com', phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
    ['not a real date', { ...E, email: 'a@example.com', dob: '1990-02-31', phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
    ['under 18 even with the box checked', { ...E, email: 'a@example.com', dob: under18.toISOString().slice(0, 10), phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
    ['no phone', { ...E, email: 'a@example.com', dob: '1990-05-01', agree: 'yes', adult: 'yes' }],
    ['too-short phone', { ...E, email: 'a@example.com', dob: '1990-05-01', phone: '555-01', agree: 'yes', adult: 'yes' }],
    ['too-long phone (16 digits)', { ...E, email: 'a@example.com', dob: '1990-05-01', phone: '1234567890123456', agree: 'yes', adult: 'yes' }],
    ['no business name', { ...E, businessName: '', email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
    ['no password', { ...E, password: '', email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
    ['password under 8 characters', { ...E, password: 'short7!', email: 'a@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' }],
  ]) {
    const r = await post('/checkout', form);
    check(`Server refuses checkout: ${why}`, r.status === 400);
  }
  for (const id of ['email', 'businessName', 'password', 'dob', 'phone']) {
    const f = (home.match(new RegExp(`<input id="${id}"[^>]*>`)) || [''])[0];
    check(`Enrollment field "${id}" is on the form and required`, /\brequired\b/.test(f), f);
  }
  const join = (home.match(/<button id="start"[^>]*>/) || [''])[0];
  check('"Continue to payment" button starts OFF (disabled)', /\bdisabled\b/.test(join) && /<button id="start"[^>]*>Continue to payment</.test(home), join);
  check('Date of birth uses a date picker', /<input id="dob"[^>]*type="date"/.test(home));
  const need = (home.match(/<p[^>]*id="need"[^>]*>([^<]*)</) || ['', ''])[1];
  check('Line under the button lists what is still needed', /Still needed:/.test(need) && ['email', 'business name', 'password', 'date of birth', 'phone', '18+ box', '"I agree" box'].every((w) => need.includes(w)), need);
  check('No Stripe session or enrollment record from refused forms', !calls.some((c) => c[0] === 'checkout.sessions.create') && (await store.all('enrollments')).length === 0);
  check('No link on the home page goes straight to a Stripe payment page', !/href="https:\/\/(buy|checkout)\.stripe\.com/.test(home));
  check('No Stripe session created without "I agree", 18+ or email', !calls.some((c) => c[0] === 'checkout.sessions.create'));

  // With agree -> exact Checkout params
  const r = await post('/checkout', { ...E, email: 'new-buyer@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' });
  check('With "I agree" -> redirect to Stripe Checkout', r.status === 303 && /^https:\/\/checkout\.stripe\.com\//.test(r.location || ''), String(r.status));
  const params = calls.find((c) => c[0] === 'checkout.sessions.create')[1];
  const li = params.line_items.map((l) => ({ ...priceDb[l.price], quantity: l.quantity }));
  check('Wrong $125 price on the lookup key is NOT used', !params.line_items.some((l) => l.price === 'price_wrong'));
  check('mode = subscription', params.mode === 'subscription');
  check('Stripe gets the member email (their sign-in)', params.customer_email === 'new-buyer@example.com');
  check('Date of birth + phone saved on the Stripe subscription', params.subscription_data?.metadata?.dob === '1990-05-01' && params.subscription_data?.metadata?.phone === '7025550100');
  const enrId = params.metadata?.enrollmentId;
  const enr = enrId ? await store.get('enrollments', enrId) : null;
  check('Enrollment record saved BEFORE payment, tied to Checkout by ID', enr && enr.status === 'pending_payment' && params.subscription_data?.metadata?.enrollmentId === enrId && params.client_reference_id === enrId);
  check('Enrollment record has business name, DOB, phone, 18+, agree', enr && enr.businessName === 'Acme Bakery' && enr.dateOfBirth === '1990-05-01' && enr.phone === '7025550100' && enr.confirmed18 && enr.agreedToPrice);
  check('Password stored only as a hash (never plain, never sent to Stripe)', enr && /^scrypt\$/.test(enr.passwordHash) && !JSON.stringify(enr).includes('correct-horse-9') && !JSON.stringify(params).includes('correct-horse-9'));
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

  // The webhook sees the same subscription metadata Checkout was given.
  sub.metadata = { ...params.subscription_data.metadata };

  // /welcome before the webhook: no member created
  const csId = Object.keys(csDb)[0];
  Object.assign(csDb[csId], { status: 'complete', subscription: sub.id, customer: sub.customer });
  const w = await fetch(base + '/welcome?session_id=' + csId, { redirect: 'manual' });
  check('Success redirect does NOT turn membership on', w.status === 200 && !(await billing.memberByCustomer(sub.customer)) && !(w.headers.get('set-cookie') || '').includes('ios_session='));

  // Webhook
  const event = { id: 'evt_mock_1', object: 'event', type: 'checkout.session.completed', created: NOW, data: { object: { id: csId, object: 'checkout.session', subscription: sub.id, customer: sub.customer } } };
  const payload = JSON.stringify(event);
  check('Webhook: missing signature rejected', (await hook(payload, '')) === 400);
  check('Webhook: forged signature rejected', (await hook(payload, `t=${NOW},v1=${'0'.repeat(64)}`)) === 400);
  const wrongSecret = Stripe.webhooks.generateTestHeaderString({ payload, secret: 'whsec_wrong' });
  check('Webhook: signed with the wrong secret rejected', (await hook(payload, wrongSecret)) === 400);
  const good = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
  check('Webhook: tampered body rejected', (await hook(payload.replace('evt_mock_1', 'evt_mock_2'), good)) === 400);
  check('No member after rejected webhooks', !(await billing.memberByCustomer(sub.customer)));
  check('Webhook: good signature accepted', (await hook(payload, good)) === 200);
  const m = await billing.memberByCustomer(sub.customer);
  check('Good webhook turns membership on', m && m.status === 'active' && m.subscriptionStatus === 'trialing' && m.subscriptionId === sub.id);
  check('Member record shows the 18+ confirmation', !!m?.confirmed18At);
  check('Webhook marks that exact enrollment paid', (await store.get('enrollments', enrId))?.status === 'paid' && m?.enrollmentId === enrId);
  check('Member gets business name, DOB, phone and password hash', m?.businessName === 'Acme Bakery' && m?.dateOfBirth === '1990-05-01' && m?.phone === '7025550100' && /^scrypt\$/.test(m?.passwordHash || ''));
  const badPw = await post('/login/password', { email: 'new-buyer@example.com', password: 'wrong-password' });
  check('Password sign-in: wrong password refused', badPw.status === 401);
  const goodPw = await fetch(base + '/login/password', { method: 'POST', redirect: 'manual', body: new URLSearchParams({ email: 'new-buyer@example.com', password: 'correct-horse-9' }).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
  check('Password sign-in: right password signs in', goodPw.status === 303 && (goodPw.headers.get('set-cookie') || '').includes('ios_session='));
  check('Duplicate webhook is ignored', (await hook(payload, good)) === 200 && (await store.where('members', 'stripeCustomerId', sub.customer)).length === 1);
  const w2 = await fetch(base + '/welcome?session_id=' + csId, { redirect: 'manual' });
  check('After the webhook, /welcome signs the new member in', w2.status === 303 && (w2.headers.get('set-cookie') || '').includes('ios_session='));

  // Former member can't be routed into a no-trial charge from the public form
  calls.length = 0;
  await store.update('members', m.id, { status: 'ended' });
  const again = await post('/checkout', { ...E, email: 'new-buyer@example.com', dob: '1990-05-01', phone: '702-555-0100', agree: 'yes', adult: 'yes' });
  check('Public form never starts a rejoin charge for a former member', again.status === 200 && !calls.some((c) => c[0] === 'checkout.sessions.create'));

  console.log(`\nAMOUNT DUE TODAY at signup: ${billing.money(dueToday)} (then $100.00/month starting 30 days later)`);
  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  server.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
