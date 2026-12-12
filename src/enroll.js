// Enrollment checks for the public signup form (business name, password,
// date of birth, phone).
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

// Returns { ok, businessName, error }. 2-80 characters after trimming.
function checkBusinessName(name) {
  const v = String(name || '').replace(/\s+/g, ' ').trim();
  if (!v) return { ok: false, error: 'Please enter your business name.' };
  if (v.length < 2 || v.length > 80) return { ok: false, error: 'Business name must be 2 to 80 characters.' };
  return { ok: true, businessName: v };
}

// Returns { ok, error }. 8-128 characters. The password itself is never
// stored, logged or sent to Stripe - only its scrypt hash is kept.
function checkPassword(pw) {
  const v = String(pw || '');
  if (!v) return { ok: false, error: 'Please choose a password.' };
  if (v.length < 8) return { ok: false, error: 'Password must be at least 8 characters.' };
  if (v.length > 128) return { ok: false, error: 'Password must be 128 characters or fewer.' };
  return { ok: true };
}

const crypto = require('crypto');
// scrypt$<salt>$<hash>, both base64url.
function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw), salt, 32);
  return `scrypt$${salt.toString('base64url')}$${h.toString('base64url')}`;
}
function verifyPassword(pw, stored) {
  const [kind, salt, hash] = String(stored || '').split('$');
  if (kind !== 'scrypt' || !salt || !hash) return false;
  const want = Buffer.from(hash, 'base64url');
  const got = crypto.scryptSync(String(pw || ''), Buffer.from(salt, 'base64url'), want.length);
  return want.length === got.length && crypto.timingSafeEqual(want, got);
}

module.exports = { ageOn, checkDob, checkPhone, checkBusinessName, checkPassword, hashPassword, verifyPassword };
