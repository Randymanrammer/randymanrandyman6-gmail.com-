// Stripe. Membership turns on/off ONLY from signature-checked webhook events (or the owner's "Mark active").
// Read-only money summary. NEVER refunds, payouts, transfers, price changes or subscription edits.
const Stripe = require('stripe');
const config = require('./config');
const { store } = require('./store');
const { now } = require('./tracking');

let client = null;
function stripe() {
  const key = config.env('STRIPE_LIVE_API_KEY');
  if (!key) return null;
  if (!client || client._k !== key) { client = new Stripe(key); client._k = key; }
  return client;
}

function verify(rawBody, signature) {
  const secret = config.env('STRIPE_WEBHOOK_SECRET');
  if (!secret) { const e = new Error('Not connected'); e.status = 503; throw e; }
  if (!signature) { const e = new Error('Missing Stripe signature'); e.status = 400; throw e; }
  return Stripe.webhooks.constructEvent(rawBody, signature, secret); // throws if the signature is wrong
}

async function memberByCustomer(customerId) {
  if (!customerId) return null;
  return (await store.where('ios_members', 'stripeCustomerId', customerId))[0] || null;
}
async function upsertMember(email, patch) {
  email = String(email || '').toLowerCase();
  if (!email) return null;
  const cur = await store.get('ios_members', email);
  await store.set('ios_members', email, { email, createdAt: cur?.createdAt || now(), ...cur, ...patch, updatedAt: now() });
  return email;
}
const ts = (s) => (s ? new Date(s * 1000).toISOString() : null);

// Applies one verified event. Returns the member email it touched (if any).
async function applyEvent(event) {
  const o = event.data?.object || {};
  const fresh = await store.claim('ios_stripe_events', event.id, { type: event.type, at: now(), emailed: false });
  if (!fresh) return { duplicate: true };
  let email = null; let notify = null;
  switch (event.type) {
    case 'checkout.session.completed': {
      email = o.customer_details?.email || o.customer_email;
      const signup = email ? await store.get('ios_signups', String(email).toLowerCase()) : null;
      await upsertMember(email, {
        active: true, activeSource: 'stripe', stripeCustomerId: o.customer || null, subscriptionId: o.subscription || null,
        paidAt: now(), confirmed18At: signup?.confirmed18At || null, agreedAt: signup?.agreedAt || null,
      });
      notify = 'welcome';
      break;
    }
    case 'customer.subscription.created':
    case 'customer.subscription.updated': {
      const m = await memberByCustomer(o.customer);
      if (m) {
        email = m.email;
        const live = ['active', 'trialing', 'past_due'].includes(o.status);
        await upsertMember(email, {
          subscriptionId: o.id, subscriptionStatus: o.status, trialEnd: ts(o.trial_end),
          cancelAtPeriodEnd: !!o.cancel_at_period_end, periodEnd: ts(o.current_period_end || o.items?.data?.[0]?.current_period_end),
          ...(live ? {} : { active: false, endedAt: now() }),
        });
        if (o.cancel_at_period_end) notify = 'canceling';
      }
      break;
    }
    case 'customer.subscription.deleted': {
      const m = await memberByCustomer(o.customer);
      if (m) { email = m.email; await upsertMember(email, { active: false, subscriptionStatus: 'canceled', endedAt: now() }); notify = 'canceled'; }
      break;
    }
    case 'invoice.payment_failed': {
      const m = await memberByCustomer(o.customer);
      email = m?.email || o.customer_email;
      if (email) await upsertMember(email, { lastPaymentFailedAt: now() });
      notify = 'payment_failed';
      break;
    }
    default: break;
  }
  await store.merge('ios_stripe_events', event.id, { email: email ? String(email).toLowerCase() : null, notify, amount: o.amount_due ?? o.amount_total ?? null });
  return { email, notify };
}

async function portalUrl(email, returnUrl) {
  const s = stripe();
  const m = await store.get('ios_members', email);
  if (!s || !m?.stripeCustomerId) return null;
  const session = await s.billingPortal.sessions.create({ customer: m.stripeCustomerId, return_url: returnUrl });
  return session.url;
}

// Read-only: today's and this month's income and fees.
async function moneySummary() {
  const s = stripe();
  if (!s) return { ok: false, error: 'Not connected', missing: 'STRIPE_LIVE_API_KEY' };
  const d = new Date();
  const monthStart = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000);
  const dayStart = Math.floor(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()) / 1000);
  const sum = { today: { gross: 0, fees: 0 }, month: { gross: 0, fees: 0 } };
  for await (const t of s.balanceTransactions.list({ created: { gte: monthStart }, limit: 100 })) {
    if (!['charge', 'payment'].includes(t.type)) continue;
    sum.month.gross += t.amount; sum.month.fees += t.fee;
    if (t.created >= dayStart) { sum.today.gross += t.amount; sum.today.fees += t.fee; }
  }
  const failed = (await store.all('ios_stripe_events')).filter((e) => e.type === 'invoice.payment_failed' && e.at >= new Date(monthStart * 1000).toISOString()).length;
  const usd = (c) => Math.round(c) / 100;
  const net = sum.month.gross - sum.month.fees;
  return {
    ok: true, label: 'Estimate - not tax advice',
    today: { income: usd(sum.today.gross), fees: usd(sum.today.fees) },
    month: { income: usd(sum.month.gross), fees: usd(sum.month.fees), net: usd(net) },
    failedPaymentsThisMonth: failed,
    suggestedTaxSetAside: usd(net * 0.25), taxNote: 'Suggested set-aside is 25% of this month\'s net. Estimate - not tax advice.',
  };
}

module.exports = { stripe, verify, applyEvent, upsertMember, portalUrl, moneySummary };
