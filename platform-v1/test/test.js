// End-to-end tests with no network: memory store, local stubs for Resend + Gemini, Stripe-signed test webhooks.
const assert = require('assert');
const http = require('http');
const crypto = require('crypto');

const sent = [];
const stub = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => (b += c)); req.on('end', () => {
    if (req.url === '/emails') { sent.push(JSON.parse(b)); res.end('{"id":"e1"}'); return; }
    if (req.url.includes(':generateContent')) {
      const html = `<!DOCTYPE html><html><head><title>Sunny Paws Dog Grooming in Your Neighborhood</title>
<meta name="description" content="Sunny Paws offers gentle dog grooming, bathing and nail trims for every breed. Book a friendly, calm grooming visit for your dog today.">
<meta name="viewport" content="width=device-width"></head><body><h1>Sunny Paws Dog Grooming</h1>
<p>We give dogs of every size a calm, gentle grooming visit: baths, haircuts, nail trims and ear cleaning, done by hand with care and patience.</p>
<p>Call [Add your real phone number] or visit [Add your real address].</p><script>alert(1)</script></body></html>`;
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ candidates: [{ content: { parts: [{ text: html }] } }] }));
      return;
    }
    res.statusCode = 404; res.end();
  });
});

let passed = 0;
const t = async (name, fn) => { await fn(); passed++; console.log(`  ok  ${name}`); };

(async () => {
  await new Promise((r) => stub.listen(0, r));
  const sp = stub.address().port;
  Object.assign(process.env, {
    STORE: 'memory', RESEND_API_KEY: 're_test', RESEND_BASE_URL: `http://127.0.0.1:${sp}`, GEMINI_API_KEY: 'g_test',
    GEMINI_BASE_URL: `http://127.0.0.1:${sp}`, AUTH_SIGNING_SECRET: crypto.randomBytes(32).toString('hex'),
    AES_256_KEY_SECRET: crypto.randomBytes(32).toString('base64'), STRIPE_WEBHOOK_SECRET: 'whsec_test_123',
  });
  delete process.env.STRIPE_LIVE_API_KEY; delete process.env.BUSINESS_MAILING_ADDRESS;
  const app = require('../src/server');
  const auth = require('../src/auth');
  const Stripe = require('stripe');
  const srv = app.listen(0); await new Promise((r) => srv.on('listening', r));
  const base = `http://127.0.0.1:${srv.address().port}`;
  process.env.APP_URL = base;
  const call = async (path, { body, token, method, headers = {} } = {}) => {
    const h = { ...headers };
    if (body !== undefined && !h['Content-Type']) h['Content-Type'] = 'application/json';
    if (token) h.Authorization = `Bearer ${token}`;
    const r = await fetch(base + path, { method: method || (body !== undefined ? 'POST' : 'GET'), headers: h, body: typeof body === 'string' ? body : body !== undefined ? JSON.stringify(body) : undefined });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {}
    return { status: r.status, json, text, headers: r.headers };
  };
  const member = 'member@test.dev';
  const ownerTok = auth.makeSession('randymanrandyman6@gmail.com');
  const otherTok = auth.makeSession('someone@test.dev');

  await t('1. /health is JSON and lists missing secret NAMES only', async () => {
    const r = await call('/health');
    assert.equal(r.status, 200); assert.equal(r.json.encryption, 'AES-256-GCM'); assert.equal(r.json.login, 'email_required');
    assert.deepEqual(r.json.missing_secrets.sort(), ['BUSINESS_MAILING_ADDRESS', 'STRIPE_LIVE_API_KEY']);
    assert.equal(r.json.oracle_configured, false); assert.equal(r.json.oracle_reachable, false);
    assert.ok(!r.text.includes(process.env.AUTH_SIGNING_SECRET) && !r.text.includes('g_test'));
  });

  let token;
  await t('2. Login code arrives by email; wrong code refused; right code logs in', async () => {
    const r = await call('/auth/email/request-code', { body: { email: member } });
    assert.equal(r.status, 200);
    const code = /(\d{6})/.exec(sent.at(-1).text)[1];
    assert.equal((await call('/auth/email/verify', { body: { email: member, code: code === '000000' ? '111111' : '000000' } })).status, 401);
    const v = await call('/auth/email/verify', { body: { email: member, code } });
    assert.equal(v.status, 200); token = v.json.token;
    assert.equal((await call('/auth/email/verify', { body: { email: member, code } })).status, 401, 'code is single-use');
  });
  await t('2b. Without RESEND_API_KEY login says Not connected', async () => {
    const k = process.env.RESEND_API_KEY; delete process.env.RESEND_API_KEY;
    const r = await call('/auth/email/request-code', { body: { email: member } });
    process.env.RESEND_API_KEY = k;
    assert.equal(r.status, 503); assert.equal(r.json.error, 'Not connected');
  });

  await t('3. /websites/track and /websites/status without login are refused', async () => {
    assert.equal((await call('/websites/track', { body: { site: 'x' } })).status, 401);
    assert.equal((await call('/websites/status')).status, 401);
  });

  await t('4. /platform/summary refused for anyone but the owner', async () => {
    assert.equal((await call('/platform/summary')).status, 401);
    assert.equal((await call('/platform/summary', { token: otherTok })).status, 403);
    assert.equal((await call('/api/owner/overview', { token: token })).status, 403);
    const r = await call('/platform/summary', { token: ownerTok });
    assert.equal(r.status, 200); assert.equal(r.json.AIRGAP_MODE, '707-UX'); assert.equal(r.json.holodeck, 'Coming soon');
  });

  await t('5. Fake Stripe webhook without a valid signature is refused; signed one turns membership on', async () => {
    const payload = JSON.stringify({ id: 'evt_1', type: 'checkout.session.completed', data: { object: { customer: 'cus_1', subscription: 'sub_1', customer_details: { email: member } } } });
    assert.equal((await call('/webhooks/stripe', { body: payload, headers: { 'Content-Type': 'application/json' } })).status, 400);
    assert.equal((await call('/webhooks/stripe', { body: payload, headers: { 'Content-Type': 'application/json', 'stripe-signature': 't=1,v1=bad' } })).status, 400);
    const sig = Stripe.webhooks.generateTestHeaderString({ payload, secret: process.env.STRIPE_WEBHOOK_SECRET });
    const ok = await call('/webhooks/stripe', { body: payload, headers: { 'Content-Type': 'application/json', 'stripe-signature': sig } });
    assert.equal(ok.status, 200);
    const s = await call('/websites/status', { token });
    assert.equal(s.json.membership.active, true);
  });

  await t('Signup needs email + both boxes, then gives the $4.99 Stripe link', async () => {
    assert.equal((await call('/api/signup', { body: { email: 'a@b.co', agree: true, age18: false } })).status, 400);
    const r = await call('/api/signup', { body: { email: 'a@b.co', agree: true, age18: true } });
    assert.ok(r.json.url.startsWith('https://buy.stripe.com/fZu9AU6Jd1wS3tJgOseEo01?prefilled_email='));
    const page = await call('/get-started');
    assert.ok(page.text.includes('$4.99 today, then $100.00/month starting 30 days later for up to 3 sites, plus $25/month for each site after 3. Cancel anytime online.'));
    assert.ok(!/<input type="checkbox"[^>]*checked/.test(page.text));
  });

  await t('Cross-site form posts (non-JSON) are refused', async () => {
    assert.equal((await call('/api/notes', { body: 'notes=x', token, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } })).status, 415);
  });

  await t('6. Build a site, open /s/<name>, run /quality/audit on it', async () => {
    const b = await call('/api/sites/build', { token, body: { name: 'Sunny Paws', business: 'Dog grooming for every breed, gentle and calm.', template: 'warm' } });
    assert.equal(b.status, 200, JSON.stringify(b.json)); assert.equal(b.json.site, 'sunny-paws');
    const page = await call('/s/sunny-paws');
    assert.equal(page.status, 200); assert.ok(page.text.includes('Sunny Paws')); assert.ok(!page.text.includes('<script'));
    assert.ok(page.headers.get('content-security-policy').includes('sandbox'));
    const a = await call('/quality/audit', { body: { site: 'sunny-paws' } });
    assert.equal(a.status, 200); assert.match(a.json.readiness, /^Readiness score \d+\/10$/);
    assert.deepEqual(a.json.problems.map((x) => x.id), ['canonical'], 'only the local http:// canonical fails (https on Cloud Run)');
    const tr = await call('/websites/track', { token, body: { site: 'sunny-paws' } });
    assert.equal(tr.json.tracker.status, 'up');
    assert.equal((await call('/websites/track', { token: otherTok, body: { site: 'sunny-paws' } })).status, 404, 'members only see their own sites');
    const sm = await call('/seo/sitemap.xml'); assert.ok(sm.text.includes('/s/sunny-paws'));
  });

  await t('Audit flags fake reviews, earnings promises, 555 numbers, lorem ipsum, made-up licenses', async () => {
    const a = await call('/quality/audit', { body: { html: '<title>x</title><p>Testimonials: "Best service ever, highly recommend!" - John D. Earn $5,000 a week. Call 312-555-0199. Lorem ipsum. License #AB12345. Rated #1 by 10,000+ happy customers served.</p>' } });
    const bad = a.json.problems.map((p) => p.id);
    for (const id of ['reviews', 'earnings', 'phone555', 'lorem', 'licenses', 'ratings']) assert.ok(bad.includes(id), id);
  });

  await t('Encrypted notes round-trip (AES-256-GCM)', async () => {
    assert.equal((await call('/api/notes', { token, body: { notes: 'secret plan' } })).status, 200);
    assert.equal((await call('/api/notes', { token })).json.notes, 'secret plan');
    const { store } = require('../src/store');
    assert.ok(!JSON.stringify(await store.get('ios_notes', member)).includes('secret plan'));
  });

  await t('Cancel membership gives a prefilled email when Stripe is not connected', async () => {
    const r = await call('/api/membership/portal', { token, body: {} });
    assert.ok(r.json.url.startsWith('mailto:randymanrandyman6@gmail.com?subject='));
  });

  await t('BOTS: POST /bots/run without (or with a fake) Google token returns 401', async () => {
    assert.equal((await call('/bots/run?set=hourly', { method: 'POST' })).status, 401);
    assert.equal((await call('/bots/run?set=daily', { method: 'POST', headers: { Authorization: 'Bearer abc.def.ghi' } })).status, 401);
  });

  await t('BOTS: owner pages are owner-only', async () => {
    assert.equal((await call('/api/owner/bots', { token })).status, 403);
    assert.equal((await call('/api/owner/bots/uptime/run', { token, body: {} })).status, 403);
  });

  await t('BOTS: "Run now" works on each bot and writes to the Oracle log', async () => {
    for (const bot of ['uptime', 'billing', 'governor', 'security', 'backup', 'retention', 'money', 'report']) {
      const r = await call(`/api/owner/bots/${bot}/run`, { token: ownerTok, body: {} });
      assert.equal(r.status, 200); assert.equal(r.json.bot, bot); assert.ok(['ok', 'failed'].includes(r.json.result));
      assert.equal(r.json.result, 'ok', `${bot}: ${r.json.details}`);
    }
    const log = await call('/api/owner/bots', { token: ownerTok });
    assert.ok(log.json.log.length >= 8);
    assert.ok(sent.some((m) => m.subject.startsWith('Welcome')), 'billing bot sent the welcome email');
    assert.ok(sent.some((m) => m.subject.startsWith('Instant Online Success - daily report')), 'owner report sent');
    assert.ok(!JSON.stringify(log.json).includes(process.env.AUTH_SIGNING_SECRET));
  });

  await t('BOTS: Governor queues a serious problem; nothing happens until Approve', async () => {
    const { store } = require('../src/store');
    await store.set('ios_sites', 'bad-site', { ownerEmail: member, published: true, html: '<p>Earn $5,000 a week guaranteed!</p>', createdAt: 'z' });
    await call('/api/owner/bots/governor/run', { token: ownerTok, body: {} });
    const o = await call('/api/owner/overview', { token: ownerTok });
    const q = o.json.queue.find((x) => x.site === 'bad-site');
    assert.ok(q && q.title.startsWith('Pause this site?'));
    assert.equal((await call('/s/bad-site')).status, 200, 'not paused automatically');
    await call(`/api/owner/queue/${q.id}`, { token: ownerTok, body: { decision: 'approve' } });
    assert.equal((await call('/s/bad-site')).status, 503);
    assert.ok(await store.get('ios_sites', 'bad-site'), 'never deleted');
  });

  await t('BOTS: On/Off switch stops a bot; one email per person per day', async () => {
    await call('/api/owner/bots/backup', { token: ownerTok, body: { enabled: false } });
    const st = (await call('/api/owner/bots', { token: ownerTok })).json.bots.find((b) => b.bot === 'backup');
    assert.equal(st.enabled, false);
    const before = sent.length;
    await call('/api/owner/bots/report/run', { token: ownerTok, body: {} });
    assert.equal(sent.length, before, 'second owner report same day is not sent');
  });

  await t('Support helper says it is AI and cannot cancel', async () => {
    const r = await call('/api/support/chat', { token, body: { question: 'How do I cancel?' } });
    assert.equal(r.json.intro, "I'm an AI assistant for Instant Online Success.");
    assert.match(r.json.answer, /Membership > Cancel membership/);
  });

  await t('Unknown routes return JSON 404; pages have no reviews/testimonials', async () => {
    const r = await call('/api/nope'); assert.equal(r.status, 404); assert.equal(r.json.ok, false);
    assert.equal((await call('/whatever')).json.error, 'Not found');
    for (const p of ['/', '/get-started', '/privacy', '/terms', '/refunds']) {
      const h = await call(p); assert.equal(h.status, 200); assert.ok(!/testimonial|★/i.test(h.text), p);
    }
    assert.ok((await call('/')).text.includes('Instant Online Success - AI website builder and hosting for small businesses.'));
  });

  console.log(`\n${passed} tests passed`);
  srv.close(); stub.close(); process.exit(0);
})().catch((e) => { console.error('FAIL:', e.message); process.exit(1); });
