// Enrollment checks for the public signup form (date of birth + phone).
// The browser turns Join on only when these pass, and the server checks
// them again before any Stripe Checkout is created.

// Age in whole years on `now` for a YYYY-MM-DD date of birth, or null if the
// date is not a real calendar date.
function ageOn(dob, now = new Date()) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dob || '').trim());
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  let age = now.getUTCFullYear() - y;
  if (now.getUTCMonth() + 1 < mo || (now.getUTCMonth() + 1 === mo && now.getUTCDate() < d)) age -= 1;
  return age;
}

// Returns { ok, dob, age, error }.
function checkDob(dob, now) {
  const age = ageOn(dob, now);
  if (age === null) return { ok: false, error: 'Please enter your date of birth.' };
  if (age < 0 || age > 120) return { ok: false, error: 'Please check your date of birth.' };
  if (age < 18) return { ok: false, error: 'Members must be 18 or older.' };
  return { ok: true, dob: String(dob).trim(), age };
}

// Returns { ok, phone, error }. Keeps digits and a leading +; 10-15 digits.
function checkPhone(phone) {
  const raw = String(phone || '').trim();
  const digits = raw.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 15 || /[^\d\s()+.\-]/.test(raw)) {
    return { ok: false, error: raw ? 'That phone number looks wrong.' : 'Please enter your phone number.' };
  }
  return { ok: true, phone: (raw.startsWith('+') ? '+' : '') + digits };
}

module.exports = { ageOn, checkDob, checkPhone };

// ---------- Enrollment record (saved before any payment) ----------
// Every signup payment is tied to one of these records (Firestore collection
// `enrollments`, in-memory only for local tests). The Stripe Checkout session
// carries its id; the signature-checked webhook marks it paid. Holds only what
// the form asks for: never SSN, EIN or bank login details.
const OPEN_MS = 23 * 3600e3; // Stripe Checkout sessions expire after 24 hours

async function startEnrollment({ email, dob, phone, ref }) {
  const { store } = require('./store');
  const now = new Date().toISOString();
  return store.add('enrollments', { email, dob, phone, ref: ref || '', status: 'started', createdAt: now, updatedAt: now, checkoutSessionId: null, memberId: null });
}

// Is there already a signup in progress for this email? Returns
// { state: 'paid' } | { state: 'open', url } | null. Stops a second charge.
async function inProgress(email, stripe) {
  const { store } = require('./store');
  const rows = await store.where('enrollments', 'email', email);
  if (rows.some((r) => r.status === 'paid')) return { state: 'paid' };
  for (const r of rows.filter((x) => x.status === 'started' && x.checkoutSessionId && Date.now() - new Date(x.createdAt).getTime() < OPEN_MS)) {
    const cs = await stripe.checkout.sessions.retrieve(r.checkoutSessionId).catch(() => null);
    if (cs?.status === 'complete') return { state: 'paid' };
    if (cs?.status === 'open' && cs.url) return { state: 'open', url: cs.url };
  }
  return null;
}

async function markPaid(enrollmentId, memberId) {
  if (!enrollmentId) return;
  const { store } = require('./store');
  const e = await store.get('enrollments', String(enrollmentId));
  if (!e || (e.status === 'paid' && e.memberId === memberId)) return;
  await store.update('enrollments', e.id, { status: 'paid', memberId: memberId || null, paidAt: e.paidAt || new Date().toISOString(), updatedAt: new Date().toISOString() });
}

module.exports.startEnrollment = startEnrollment;
module.exports.inProgress = inProgress;
module.exports.markPaid = markPaid;
