// Email-code login. Codes: 6 digits, 10 minutes, 5 tries, stored only as an HMAC, never logged.
// Sessions are signed with AUTH_SIGNING_SECRET.
const crypto = require('crypto');
const config = require('./config');
const { store } = require('./store');
const email = require('./email');

const CODE_MS = 10 * 60 * 1000;
const SESSION_MS = 30 * 24 * 3600 * 1000;
const secret = () => config.env('AUTH_SIGNING_SECRET');
const hmac = (s) => crypto.createHmac('sha256', secret()).update(s).digest('base64url');
const normEmail = (e) => String(e || '').trim().toLowerCase();
const validEmail = (e) => /^[^\s@]{1,64}@[^\s@]{1,190}\.[a-z]{2,}$/i.test(e);
const codeId = (e) => crypto.createHash('sha256').update(e).digest('hex');

async function requestCode(rawEmail) {
  const e = normEmail(rawEmail);
  if (!validEmail(e)) return { status: 400, body: { ok: false, error: 'Enter a valid email.' } };
  const missing = ['AUTH_SIGNING_SECRET', 'RESEND_API_KEY'].filter((k) => !config.has(k));
  if (missing.length) return { status: 503, body: { ok: false, error: 'Not connected', missing } };
  const id = codeId(e);
  const prev = await store.get('ios_login_codes', id);
  const now = Date.now();
  const recent = (prev?.sent || []).filter((t) => now - t < 3600e3);
  if (recent.length >= 5) return { status: 429, body: { ok: false, error: 'Too many codes. Try again in an hour.' } };
  const code = String(crypto.randomInt(0, 1e6)).padStart(6, '0');
  await store.set('ios_login_codes', id, { hash: hmac(`${e}:${code}`), expires: now + CODE_MS, tries: 0, sent: [...recent, now] });
  const r = await email.send({
    to: e,
    subject: 'Your Instant Online Success login code',
    text: `Your login code is ${code}. It works for 10 minutes.\n\nIf you didn't ask for it, ignore this email.\n\n${config.entity}`,
  });
  if (!r.ok) return { status: 502, body: { ok: false, error: 'Could not send the email right now.' } };
  return { status: 200, body: { ok: true, sent: true } };
}

async function verifyCode(rawEmail, rawCode) {
  const e = normEmail(rawEmail);
  const code = String(rawCode || '').trim();
  if (!secret()) return { status: 503, body: { ok: false, error: 'Not connected', missing: ['AUTH_SIGNING_SECRET'] } };
  const id = codeId(e);
  const rec = await store.get('ios_login_codes', id);
  const bad = { status: 401, body: { ok: false, error: 'That code is wrong or expired.' } };
  if (!rec || !rec.hash || rec.expires < Date.now() || rec.tries >= 5 || !/^\d{6}$/.test(code)) return bad;
  const a = Buffer.from(hmac(`${e}:${code}`)); const b = Buffer.from(rec.hash);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    await store.merge('ios_login_codes', id, { tries: rec.tries + 1 });
    await store.add('ios_security_events', { type: 'failed_login', at: new Date().toISOString() });
    return bad;
  }
  await store.merge('ios_login_codes', id, { hash: null, expires: 0 });
  return { status: 200, body: { ok: true, token: makeSession(e), email: e, owner: config.isOwner(e) } };
}

function makeSession(e) {
  const p = Buffer.from(JSON.stringify({ e, x: Date.now() + SESSION_MS })).toString('base64url');
  return `${p}.${hmac(p)}`;
}
function readSession(token) {
  if (!token || !secret()) return null;
  const [p, sig] = String(token).split('.');
  if (!p || !sig) return null;
  const a = Buffer.from(hmac(p)); const b = Buffer.from(sig);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try { const { e, x } = JSON.parse(Buffer.from(p, 'base64url').toString()); return x > Date.now() ? e : null; } catch { return null; }
}

function tokenFrom(req) {
  const h = req.headers.authorization || '';
  if (h.startsWith('Bearer ')) return h.slice(7);
  const m = /(?:^|;\s*)ios_session=([^;]+)/.exec(req.headers.cookie || '');
  return m ? decodeURIComponent(m[1]) : null;
}

// Middleware
function attach(req, _res, next) { req.user = readSession(tokenFrom(req)); req.isOwner = config.isOwner(req.user); next(); }
const wantsHtml = (req) => req.method === 'GET' && (req.headers.accept || '').includes('text/html');
function requireLogin(req, res, next) {
  if (req.user) return next();
  if (wantsHtml(req)) return res.redirect('/login');
  res.status(401).json({ ok: false, error: 'Login required' });
}
function requireOwner(req, res, next) {
  if (req.isOwner) return next();
  store.add('ios_security_events', { type: 'owner_page_attempt', path: req.path, by: req.user || null, at: new Date().toISOString() }).catch(() => {});
  if (!req.user && wantsHtml(req)) return res.redirect('/login');
  res.status(req.user ? 403 : 401).json({ ok: false, error: 'Owner only' });
}

function unsubToken(e) { return secret() ? hmac(`unsub:${normEmail(e)}`) : null; }

module.exports = { requestCode, verifyCode, makeSession, readSession, attach, requireLogin, requireOwner, normEmail, validEmail, unsubToken };
