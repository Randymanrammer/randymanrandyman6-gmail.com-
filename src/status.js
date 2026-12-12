// Live status for the public /status page: Gemini, Payments (Stripe), Email.
// "Connected" ONLY when a real call to that service succeeds right now.
// Otherwise "Not connected". Key VALUES are never shown, logged or returned,
// and error text from the services is not shown either (it can echo part of a key).
const config = require('./config');

const TIMEOUT = 6000;
const CACHE_MS = 30e3; // one real check per service every 30 seconds at most
let cache = null;
let inflight = null;

const fail = (reason) => ({ connected: false, reason });

async function checkGemini() {
  if (!config.has('GEMINI_API_KEY')) return fail('GEMINI_API_KEY is not set');
  const base = (process.env.GEMINI_BASE_URL || 'https://generativelanguage.googleapis.com').replace(/\/$/, '');
  try {
    const r = await fetch(`${base}/v1beta/models?pageSize=1`, {
      headers: { 'x-goog-api-key': config.secret('GEMINI_API_KEY') }, signal: AbortSignal.timeout(TIMEOUT),
    });
    return r.ok ? { connected: true } : fail(`Gemini answered with error ${r.status}`);
  } catch { return fail('Gemini did not answer'); }
}

async function checkStripe() {
  const billing = require('./billing');
  if (!billing.connected()) return fail('STRIPE_SECRET_KEY is not set');
  if (!config.has('STRIPE_WEBHOOK_SECRET')) return fail('STRIPE_WEBHOOK_SECRET is not set, so payments cannot turn memberships on');
  try {
    await billing.stripe().prices.list({ limit: 1 }, { timeout: TIMEOUT });
    return { connected: true, note: billing.isTestMode() ? 'test mode' : 'live mode' };
  } catch (e) {
    return fail(e && e.statusCode ? `Stripe answered with error ${e.statusCode}` : 'Stripe did not answer');
  }
}

async function checkEmail() {
  if (!config.has('RESEND_API_KEY')) return fail('RESEND_API_KEY is not set');
  const base = (process.env.RESEND_BASE_URL || 'https://api.resend.com').replace(/\/$/, '');
  try {
    const r = await fetch(`${base}/domains`, {
      headers: { authorization: `Bearer ${config.secret('RESEND_API_KEY')}` }, signal: AbortSignal.timeout(TIMEOUT),
    });
    if (r.ok) return { connected: true };
    // A sending-only key can't list domains, but Resend still confirms the key is real.
    if (r.status === 401) {
      const j = await r.json().catch(() => ({}));
      if (j && j.name === 'restricted_api_key') return { connected: true, note: 'sending-only key' };
    }
    return fail(`Email service answered with error ${r.status}`);
  } catch { return fail('Email service did not answer'); }
}

async function run() {
  const [gemini, payments, email] = await Promise.all([checkGemini(), checkStripe(), checkEmail()]);
  return {
    checkedAt: new Date().toISOString(),
    services: [
      { id: 'gemini', name: 'Gemini (AI)', ...gemini },
      { id: 'payments', name: 'Payments (Stripe)', ...payments },
      { id: 'email', name: 'Email', ...email },
    ],
  };
}

async function current() {
  if (cache && Date.now() - cache.at < CACHE_MS) return cache.data;
  if (!inflight) {
    inflight = run().then((data) => { cache = { at: Date.now(), data }; return data; }).finally(() => { inflight = null; });
  }
  return inflight;
}

module.exports = { current, run, _resetForTests: () => { cache = null; } };
