// /status page + "no hosting wording" checks. No network: Gemini and the email
// service are replaced by a local fake server, Stripe by a mock client.
process.env.STORE = 'memory';
for (const k of ['STRIPE_SECRET_KEY', 'STRIPE_WEBHOOK_SECRET', 'GEMINI_API_KEY', 'RESEND_API_KEY', 'BUSINESS_MAILING_ADDRESS']) delete process.env[k];
const fs = require('fs');
const path = require('path');
const http = require('http');

const results = [];
const check = (name, ok, info = '') => { results.push(!!ok); console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${info ? '  - ' + info : ''}`); };
const HOST_WORDS = /\bhost(s|ed|ing)?\b/i;

// Fake Gemini + Resend: answer 200 only for the "good" keys.
const GOOD_GEMINI = 'gemini-good-key-value-xyz', GOOD_RESEND = 're_good_key_value_xyz', SENDONLY_RESEND = 're_sendonly_value_xyz';
const fake = http.createServer((req, res) => {
  const key = req.headers['x-goog-api-key'] || String(req.headers.authorization || '').replace(/^Bearer /, '');
  res.setHeader('content-type', 'application/json');
  if (req.url.startsWith('/v1beta/models')) { res.statusCode = key === GOOD_GEMINI ? 200 : 400; return res.end('{"models":[]}'); }
  if (req.url.startsWith('/domains')) {
    if (key === GOOD_RESEND) return res.end('{"data":[]}');
    res.statusCode = 401;
    return res.end(JSON.stringify(key === SENDONLY_RESEND ? { name: 'restricted_api_key' } : { name: 'validation_error' }));
  }
  res.statusCode = 404; res.end('{}');
});

(async () => {
  fake.listen(0);
  const fakeBase = `http://127.0.0.1:${fake.address().port}`;
  process.env.GEMINI_BASE_URL = fakeBase;
  process.env.RESEND_BASE_URL = fakeBase;
  const app = require('../src/server');
  const billing = require('../src/billing');
  const status = require('../src/status');
  const server = http.createServer(app).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  const get = async (p) => (await fetch(base + p)).text();
  const cell = (html, name) => (html.split(name)[1] || '').split('</tr>')[0];

  // ---- 3. Status page ----
  const home = await get('/');
  check('Footer has a "Status" link to /status', /<footer[\s\S]*<a href="\/status">Status<\/a>/.test(home));

  let s = await get('/status');
  check('/status works with no keys (uptime page kept)', s.includes('<h1>Platform status</h1>') && s.includes('Connections'));
  for (const n of ['Gemini (AI)', 'Payments (Stripe)', 'Email']) check(`No key: ${n} shows "Not connected"`, /Not connected/.test(cell(s, n)) && !/>Connected</.test(cell(s, n)));

  // Keys set but WRONG: the live check fails -> still "Not connected".
  process.env.GEMINI_API_KEY = 'gemini-wrong-key-value';
  process.env.RESEND_API_KEY = 're_wrong_key_value';
  process.env.STRIPE_SECRET_KEY = 'sk_test_status_mock_value';
  process.env.STRIPE_WEBHOOK_SECRET = 'whsec_status_mock_value';
  let stripeOk = false;
  billing._setClientForTests({ prices: { list: async () => { if (!stripeOk) throw Object.assign(new Error('Invalid API Key provided: sk_test_****alue'), { statusCode: 401 }); return { data: [] }; } } });
  status._resetForTests();
  s = await get('/status');
  for (const n of ['Gemini (AI)', 'Payments (Stripe)', 'Email']) check(`Key set but live check fails: ${n} shows "Not connected"`, /Not connected/.test(cell(s, n)) && !/>Connected</.test(cell(s, n)));
  check('Service error text (can echo part of a key) is not shown', !s.includes('Invalid API Key') && !s.includes('****'));

  // Keys right: the live check passes -> "Connected".
  process.env.GEMINI_API_KEY = GOOD_GEMINI;
  process.env.RESEND_API_KEY = GOOD_RESEND;
  stripeOk = true;
  status._resetForTests();
  s = await get('/status');
  for (const n of ['Gemini (AI)', 'Payments (Stripe)', 'Email']) check(`Live check passes: ${n} shows "Connected"`, />Connected</.test(cell(s, n)) && !/Not connected/.test(cell(s, n)));
  check('Stripe test mode is labeled', /test mode/.test(cell(s, 'Payments (Stripe)')));

  // Stripe answers but the webhook secret is missing -> not really connected.
  delete process.env.STRIPE_WEBHOOK_SECRET;
  process.env.RESEND_API_KEY = SENDONLY_RESEND;
  status._resetForTests();
  s = await get('/status');
  check('Payments without STRIPE_WEBHOOK_SECRET shows "Not connected"', /Not connected/.test(cell(s, 'Payments (Stripe)')));
  check('Sending-only email key that Resend confirms shows "Connected"', />Connected</.test(cell(s, 'Email')));

  const secrets = [GOOD_GEMINI, GOOD_RESEND, SENDONLY_RESEND, 'sk_test_status_mock_value', 'whsec_status_mock_value', 'gemini-wrong-key-value', 're_wrong_key_value'];
  check('/status never shows a key value', !secrets.some((v) => s.includes(v)));

  // /api/health unchanged: ok + NAMES of missing keys only.
  const ht = await get('/api/health'); const h = JSON.parse(ht);
  check('/api/health still returns ok + up', h.ok === true && h.up === true);
  check('/api/health lists missing key NAMES', Array.isArray(h.missingKeys) && h.missingKeys.includes('STRIPE_WEBHOOK_SECRET') && !h.missingKeys.includes('GEMINI_API_KEY'));
  check('/api/health never shows a key value', !secrets.some((v) => ht.includes(v)));

  // ---- 2. No hosting wording ----
  billing._setClientForTests(null);
  for (const p of ['/', '/status', '/login', '/templates', '/help']) {
    const html = (await get(p)).replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    const title = (html.match(/<title>([^<]*)<\/title>/) || ['', ''])[1];
    const meta = (html.match(/<meta name="description" content="([^"]*)"/) || ['', ''])[1];
    const heads = (html.match(/<h[1-6][^>]*>[\s\S]*?<\/h[1-6]>/g) || []).join(' ');
    const text = html.replace(/<[^>]+>/g, ' ');
    check(`${p}: no "host/hosted/hosting" in title, headings, meta description or text`, !HOST_WORDS.test(title) && !HOST_WORDS.test(meta) && !HOST_WORDS.test(heads) && !HOST_WORDS.test(text),
      [title, meta, heads, text].map((t) => (t.match(HOST_WORDS) || [])[0]).filter(Boolean).join(','));
  }
  check('Home headline: "Your business website, built for you."', home.includes('Your business website, built for you.'));
  // Member-site footers, error pages and labels are built in code: scan the source for visible phrases.
  const src = fs.readdirSync(path.join(__dirname, '../src'), { recursive: true }).filter((f) => f.endsWith('.js'))
    .map((f) => fs.readFileSync(path.join(__dirname, '../src', f), 'utf8')).join('\n');
  check('No "Hosted by" / "hosted" / "Hosting included" wording left in page text built by code',
    !/hosted by|built and hosted|and hosts websites|hosting included|alojado/i.test(src));

  console.log(`${results.filter(Boolean).length}/${results.length} passed`);
  server.close(); fake.close();
  process.exit(results.every(Boolean) ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
