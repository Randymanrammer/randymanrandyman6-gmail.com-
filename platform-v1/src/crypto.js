// AES-256-GCM with AES_256_KEY_SECRET (32 bytes, base64 or hex), 96-bit random nonce.
// Missing or wrong-size key = "Not connected". Never derives a key from an empty value.
const crypto = require('crypto');
const { env } = require('./config');

function key() {
  const raw = env('AES_256_KEY_SECRET');
  if (!raw) return null;
  let buf = null;
  if (/^[0-9a-fA-F]{64}$/.test(raw)) buf = Buffer.from(raw, 'hex');
  else { try { buf = Buffer.from(raw, 'base64'); } catch { buf = null; } }
  return buf && buf.length === 32 ? buf : null;
}
const ready = () => !!key();

function encrypt(text) {
  const k = key();
  if (!k) return null;
  const nonce = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', k, nonce);
  const ct = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', nonce.toString('base64'), ct.toString('base64'), c.getAuthTag().toString('base64')].join('.');
}
function decrypt(blob) {
  const k = key();
  if (!k || !blob) return null;
  const [v, n, ct, tag] = String(blob).split('.');
  if (v !== 'v1') return null;
  const d = crypto.createDecipheriv('aes-256-gcm', k, Buffer.from(n, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
}
module.exports = { ready, encrypt, decrypt };
