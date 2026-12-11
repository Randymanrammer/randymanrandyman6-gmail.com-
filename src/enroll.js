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
