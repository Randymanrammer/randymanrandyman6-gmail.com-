// Email through Resend (RESEND_API_KEY). Bot emails: at most one per person per day (down alerts excepted).
const config = require('./config');
const { store } = require('./store');

const dayKey = (d = new Date()) => d.toISOString().slice(0, 10);

async function send({ to, subject, text }) {
  const key = config.env('RESEND_API_KEY');
  if (!key) return { ok: false, error: 'Not connected', missing: 'RESEND_API_KEY' };
  const r = await fetch(config.env('RESEND_BASE_URL', 'https://api.resend.com') + '/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: config.emailFrom, to: [to], subject, text }),
  });
  if (!r.ok) return { ok: false, error: `Email service answered ${r.status}` };
  return { ok: true };
}

// For bots. kind 'down' / 'up' alerts are not limited.
async function botSend({ to, subject, text, kind }) {
  if (!config.has('RESEND_API_KEY')) return { ok: false, error: 'Not connected', missing: 'RESEND_API_KEY' };
  const limited = !['down', 'up'].includes(kind);
  const slot = `${dayKey()}:${String(to).toLowerCase()}`;
  if (limited && !(await store.claim('ios_email_log', slot, { to, subject, kind, at: new Date().toISOString() }))) {
    return { ok: false, error: 'Already emailed today', skipped: true };
  }
  const r = await send({ to, subject, text });
  if (!r.ok && limited) await store.del('ios_email_log', slot); // free the slot so it can retry
  return r;
}

// Marketing footer: unsubscribe link + BUSINESS_MAILING_ADDRESS (never invented).
function marketingFooter(unsubscribeUrl) {
  const addr = config.env('BUSINESS_MAILING_ADDRESS');
  if (!addr) return null;
  return `\n\n--\n${config.entity}\n${addr}\nUnsubscribe: ${unsubscribeUrl}`;
}

module.exports = { send, botSend, marketingFooter, dayKey };
