// BOTS v1. POST /bots/run?set=hourly|daily, called only by Cloud Scheduler with a Google-signed ID token.
// Bots never delete anything, never move money out, and email each person at most once a day (down alerts excepted).
const { OAuth2Client } = require('google-auth-library');
const config = require('./config');
const { store } = require('./store');
const email = require('./email');
const billing = require('./billing');
const { audit } = require('./audit');
const T = require('./tracking');
const auth = require('./auth');

const OWNER = config.OWNER_EMAIL;
const BOTS = {
  uptime: { set: 'hourly', name: 'Uptime bot' },
  billing: { set: 'hourly', name: 'Billing bot' },
  governor: { set: 'daily', name: 'Governor bot' },
  security: { set: 'daily', name: 'Security bot' },
  backup: { set: 'daily', name: 'Backup bot' },
  retention: { set: 'daily', name: 'Retention bot' },
  money: { set: 'daily', name: 'Money summary bot' },
  report: { set: 'daily', name: 'Owner report' },
};

// ---- caller check: Google-signed ID token from the project's default compute service account ----
const oauth = new OAuth2Client();
let expectedEmailCache = null;
async function expectedCaller() {
  if (config.env('SCHEDULER_SA_EMAIL')) return config.env('SCHEDULER_SA_EMAIL').toLowerCase();
  if (expectedEmailCache) return expectedEmailCache;
  try {
    const r = await fetch('http://metadata.google.internal/computeMetadata/v1/project/numeric-project-id', { headers: { 'Metadata-Flavor': 'Google' }, signal: AbortSignal.timeout(2000) });
    if (r.ok) expectedEmailCache = `${(await r.text()).trim()}-compute@developer.gserviceaccount.com`;
  } catch { /* not on Google Cloud */ }
  return expectedEmailCache;
}
async function verifyScheduler(req) {
  const h = req.headers.authorization || '';
  if (!h.startsWith('Bearer ')) return false;
  const audiences = [...new Set([config.appUrl, `https://${req.headers.host}`].filter(Boolean))];
  try {
    const ticket = await oauth.verifyIdToken({ idToken: h.slice(7), audience: audiences });
    const p = ticket.getPayload();
    const want = await expectedCaller();
    return !!(want && p.email_verified && String(p.email).toLowerCase() === want);
  } catch { return false; }
}

// ---- log + settings ----
async function log(bot, result, details) {
  const entry = { bot, time: T.now(), result, details: String(details || '').slice(0, 1500) };
  await store.add('ios_bot_log', entry);
  await store.merge('ios_bot_settings', bot, { lastRun: entry.time, lastResult: result, lastDetails: entry.details });
  return entry;
}
async function enabled(bot) { const s = await store.get('ios_bot_settings', bot); return s?.enabled !== false; }
async function queue(type, key, data) {
  // One waiting item per key; nothing in the queue happens until the owner taps Approve.
  const existing = (await store.where('ios_approval_queue', 'key', key)).find((q) => q.status === 'waiting');
  if (existing) return existing.id;
  return store.add('ios_approval_queue', { type, key, ...data, status: 'waiting', createdAt: T.now() });
}

// ---- 1. uptime ----
async function uptime(ctx) {
  const base = ctx.base;
  const out = [];
  if (base) {
    const r = await T.check(`${base}/health`);
    out.push(`platform ${r.up ? 'up' : 'down'} ${r.responseMs}ms`);
    const prev = (await store.get('ios_website_tracker', '_platform')) || {};
    const streak = r.up ? 0 : (prev.downStreak || 0) + 1;
    await store.set('ios_website_tracker', '_platform', { site: '_platform', url: base, status: r.up ? 'up' : 'down', responseMs: r.responseMs, lastChecked: T.now(), downStreak: streak, alerted: r.up ? false : prev.alerted });
    if (streak >= 2 && !prev.alerted) { await email.botSend({ to: OWNER, kind: 'down', subject: 'DOWN: the platform', text: `${base} failed 2 checks in a row.` }); await store.merge('ios_website_tracker', '_platform', { alerted: true }); }
    if (r.up && prev.alerted) await email.botSend({ to: OWNER, kind: 'up', subject: 'BACK UP: the platform', text: `${base} is up again.` });
  } else out.push('platform: APP_URL not set and no request address');
  for (const site of await T.publishedSites()) {
    const { prev, rec } = await T.trackSite(site, `${base}/s/${site.id}`);
    if (rec.downStreak >= 2 && !prev.alerted) {
      for (const to of new Set([OWNER, site.ownerEmail])) await email.botSend({ to, kind: 'down', subject: `DOWN: ${site.id}`, text: `${rec.url} failed 2 checks in a row. We'll email again when it's back.` });
      await store.merge('ios_website_tracker', site.id, { alerted: true });
    }
    if (rec.status === 'up' && prev.alerted) {
      for (const to of new Set([OWNER, site.ownerEmail])) await email.botSend({ to, kind: 'up', subject: `BACK UP: ${site.id}`, text: `${rec.url} is up again.` });
    }
    out.push(`${site.id} ${rec.status} ${rec.responseMs}ms`);
  }
  return out.join('; ') || 'nothing to check';
}

// ---- 2. billing ----
async function billingBot(ctx) {
  const done = [];
  const pending = (await store.all('ios_stripe_events')).filter((e) => !e.emailed && e.notify && e.email);
  for (const e of pending) {
    const login = `${ctx.base}/login`;
    const msg = {
      welcome: ['Welcome to Instant Online Success', `Your membership is on. Log in with your email here: ${login}\n\nPrice: ${config.PRICE_TEXT}\nCancel anytime: Dashboard > Membership > Cancel membership.`],
      payment_failed: ['Please update your card', `Your last payment didn't go through. Update your card here: ${ctx.base}/dashboard (Membership > Update card).`],
      canceled: ['Your membership has ended', `Your membership is off. Your sites stay saved and are never deleted. You can come back anytime: ${ctx.base}/get-started`],
      canceling: ['Your membership will end at the end of this period', `You canceled. Membership stays on until the end of the period you paid for. Your sites stay saved.`],
    }[e.notify];
    if (!msg) { await store.merge('ios_stripe_events', e.id, { emailed: true }); continue; }
    const r = await email.botSend({ to: e.email, subject: msg[0], text: msg[1] });
    if (r.ok) { await store.merge('ios_stripe_events', e.id, { emailed: true, emailedAt: T.now() }); done.push(`${e.notify}:sent`); }
    else done.push(`${e.notify}:${r.error}`);
  }
  // 3 days before the first $100 charge
  for (const m of await store.all('ios_members')) {
    if (!m.active || m.firstChargeReminderAt || m.unsubscribedBilling) continue;
    const first = m.trialEnd || (m.paidAt ? new Date(Date.parse(m.paidAt) + 30 * T.DAY).toISOString() : null);
    if (!first) continue;
    const left = Date.parse(first) - Date.now();
    if (left > 0 && left <= 3 * T.DAY) {
      const r = await email.botSend({ to: m.email, subject: 'Reminder: your $100.00/month plan starts soon', text: `Your first $100.00 charge is on ${first.slice(0, 10)}.\n\nPrice: ${config.PRICE_TEXT}\n\nTo cancel before then: ${ctx.base}/dashboard (Membership > Cancel membership).` });
      if (r.ok) { await store.merge('ios_members', m.email, { firstChargeReminderAt: T.now() }); done.push('reminder:sent'); }
    }
  }
  return done.length ? done.join(', ') : 'no billing events waiting';
}

// ---- 3. governor ----
async function governor() {
  const out = [];
  for (const site of await T.publishedSites()) {
    const a = audit(site.html || '');
    await store.merge('ios_sites', site.id, { readiness: a.score, governorProblems: a.problems, auditedAt: T.now() });
    await store.merge('ios_website_tracker', site.id, { readiness: a.score });
    if (a.serious.length) await queue('pause_site', `pause:${site.id}`, { site: site.id, ownerEmail: site.ownerEmail, title: `Pause this site? ${site.id}`, reason: a.serious.join(', ') });
    out.push(`${site.id} ${a.score}/10${a.serious.length ? ' SERIOUS' : ''}`);
  }
  return out.join('; ') || 'no published sites';
}

// ---- 4. security ----
async function security(ctx) {
  const since = new Date(Date.now() - T.DAY).toISOString();
  const ev = (await store.all('ios_security_events')).filter((e) => e.at >= since);
  const count = (t) => ev.filter((e) => e.type === t).length;
  const r = {
    missingSecrets: config.missingSecrets(), failedLogins24h: count('failed_login'),
    webhookSignatureFailures24h: count('webhook_signature_failed'), ownerPageAttempts24h: count('owner_page_attempt'),
  };
  const wrong = [];
  if (r.missingSecrets.length) wrong.push(`missing secrets: ${r.missingSecrets.join(', ')}`);
  if (r.failedLogins24h >= 20) wrong.push(`${r.failedLogins24h} failed logins`);
  if (r.webhookSignatureFailures24h) wrong.push(`${r.webhookSignatureFailures24h} webhook signature failures`);
  if (r.ownerPageAttempts24h) wrong.push(`${r.ownerPageAttempts24h} owner-page attempts by others`);
  ctx.security = { ...r, wrong };
  return wrong.length ? `PROBLEM: ${wrong.join('; ')} (in owner report)` : 'all clear';
}

// ---- 5. backup ----
async function backup() {
  const day = email.dayKey();
  let n = 0;
  for (const col of ['ios_sites', 'ios_members', 'ios_website_tracker', 'ios_client_retention']) {
    for (const d of await store.all(col)) {
      await store.set('ios_backups', `${day}_${col}_${d.id}`.replace(/\//g, '_'), { day, collection: col, recordId: d.id, data: d, savedAt: T.now() });
      n++;
    }
  }
  return `saved ${n} records for ${day} (old backups kept)`;
}

// ---- 6. retention ----
async function retention(ctx) {
  const out = []; let nudged = 0;
  const members = await store.all('ios_members');
  for (const m of members) {
    const rec = (await store.get('ios_client_retention', m.email)) || { email: m.email };
    const s = T.score(rec);
    await store.merge('ios_client_retention', m.email, { email: m.email, score: s, scoredAt: T.now() });
    const last = Date.parse(rec.lastLogin || m.paidAt || m.createdAt || 0);
    const lastNudge = Date.parse(m.lastNudgeAt || 0);
    if (m.active && !m.unsubscribed && Date.now() - last > 7 * T.DAY && Date.now() - lastNudge > 7 * T.DAY) {
      const footer = email.marketingFooter(`${ctx.base}/unsubscribe?e=${encodeURIComponent(m.email)}&t=${auth.unsubToken(m.email)}`);
      if (!footer) { out.push('nudges skipped: BUSINESS_MAILING_ADDRESS Not connected'); break; }
      const r = await email.botSend({ to: m.email, subject: 'Need help with your website?', text: `Hi! We noticed you haven't logged in for a while. Need help building or publishing your site? Just reply, or log in: ${ctx.base}/login${footer}` });
      if (r.ok) { nudged++; await store.merge('ios_members', m.email, { lastNudgeAt: T.now() }); }
    }
  }
  out.unshift(`scored ${members.length} members, sent ${nudged} "need help?" emails`);
  return out.join('; ');
}

// ---- 7. money ----
async function money(ctx) {
  const r = await billing.moneySummary();
  ctx.money = r;
  if (!r.ok) return `Not connected (${r.missing})`;
  return `today $${r.today.income} (fees $${r.today.fees}); month $${r.month.income} (fees $${r.month.fees}); set aside ~$${r.suggestedTaxSetAside} - Estimate - not tax advice`;
}

// ---- 8. owner report ----
async function report(ctx) {
  const since = new Date(Date.now() - T.DAY).toISOString();
  const weekAgo = new Date(Date.now() - 7 * T.DAY).toISOString();
  const members = await store.all('ios_members');
  const events = await store.all('ios_stripe_events');
  const tracker = await store.all('ios_website_tracker');
  const q = (await store.all('ios_approval_queue')).filter((x) => x.status === 'waiting');
  const sites = await store.all('ios_sites');
  const lines = [
    `Owner report - ${email.dayKey()}`,
    ctx.security?.wrong?.length ? `\n!! SECURITY: ${ctx.security.wrong.join('; ')}` : '\nSecurity: all clear',
    `\nNew members (24h): ${members.filter((m) => m.paidAt >= since).map((m) => m.email).join(', ') || 'none'}`,
    `Cancellations (24h): ${events.filter((e) => e.type === 'customer.subscription.deleted' && e.at >= since).length}`,
    `Failed payments (24h): ${events.filter((e) => e.type === 'invoice.payment_failed' && e.at >= since).map((e) => e.email || '?').join(', ') || 'none'}`,
    `Sites down: ${tracker.filter((t) => t.status === 'down').map((t) => t.site).join(', ') || 'none'}`,
    `Governor flags: ${sites.filter((s) => (s.governorProblems || []).some((p) => p.serious)).map((s) => s.id).join(', ') || 'none'}`,
    `Money: ${ctx.money?.ok ? `today $${ctx.money.today.income}, month $${ctx.money.month.income}, fees $${ctx.money.month.fees}, set aside ~$${ctx.money.suggestedTaxSetAside} (Estimate - not tax advice)` : 'Not connected'}`,
    `AI usage (24h): ${(await store.all('ios_client_retention')).reduce((n, r) => n + (r.builds || []).filter((t) => t > Date.now() - T.DAY).length, 0)} site builds`,
    `Approval queue: ${q.length ? q.map((x) => x.title).join('; ') : 'empty'}`,
  ];
  if (new Date().getDay() === 1) {
    lines.push('\nWEEKLY SUMMARY (7 days)',
      `New members: ${members.filter((m) => m.paidAt >= weekAgo).length}`,
      `Cancellations: ${events.filter((e) => e.type === 'customer.subscription.deleted' && e.at >= weekAgo).length}`,
      `Failed payments: ${events.filter((e) => e.type === 'invoice.payment_failed' && e.at >= weekAgo).length}`,
      `Sites published: ${sites.filter((s) => s.published).length}`);
  }
  lines.push(`\nOpen the owner page: ${ctx.base}/owner`);
  const r = await email.botSend({ to: OWNER, subject: `Instant Online Success - daily report ${email.dayKey()}`, text: lines.join('\n') });
  return r.ok ? 'report emailed' : `report not sent: ${r.error}`;
}

const RUN = { uptime, billing: billingBot, governor, security, backup, retention, money, report };

async function runOne(bot, ctx) {
  try { const details = await RUN[bot](ctx); return log(bot, 'ok', details); }
  catch (e) { return log(bot, 'failed', e.message); } // a failure never stops the other bots
}
async function runSet(set, base) {
  const ctx = { base };
  const results = [];
  for (const [bot, b] of Object.entries(BOTS)) {
    if (b.set !== set) continue;
    if (!(await enabled(bot))) { results.push({ bot, result: 'off' }); continue; }
    results.push(await runOne(bot, ctx));
  }
  return results;
}
async function status() {
  const out = [];
  for (const [bot, b] of Object.entries(BOTS)) {
    const s = (await store.get('ios_bot_settings', bot)) || {};
    out.push({ bot, name: b.name, set: b.set, enabled: s.enabled !== false, lastRun: s.lastRun || null, lastResult: s.lastResult || null, lastDetails: s.lastDetails || '' });
  }
  return out;
}

// ---- 9. support helper (dashboard chat). Can't change anything itself. ----
const INTRO = "I'm an AI assistant for Instant Online Success.";
const FAQ = [
  [/cancel/i, 'To cancel: Dashboard > Membership > Cancel membership. I can\'t cancel for you, but that button does it right away online.'],
  [/refund|money back/i, `I can't handle refunds. Please email ${OWNER} and the owner will reply.`],
  [/publish|live|address|url/i, 'Build or edit a site in the Builder, then it is published at /s/your-site-name. You can see its status and readiness score on your dashboard.'],
  [/build|edit|template|site/i, 'Open the Builder from your dashboard, describe your business, pick a template and press Build. You can have up to 3 sites. Add your real phone, address and licenses where you see "[Add your real ...]".'],
  [/bill|price|charge|card|pay/i, `Price: ${config.PRICE_TEXT} To update your card, use Dashboard > Membership.`],
];
async function support(question) {
  const q = String(question || '').slice(0, 1000);
  const hit = FAQ.find(([re]) => re.test(q));
  if (config.has('GEMINI_API_KEY') && !/cancel|refund/i.test(q)) {
    const { generate } = require('./gemini');
    const r = await generate(q, { system: `${INTRO} Answer short how-to questions about building, publishing, billing and cancelling on Instant Online Success. Price: ${config.PRICE_TEXT} Cancel: Dashboard > Membership > Cancel membership. You cannot cancel, refund or change anything. For anything else say to email ${OWNER}. Never promise earnings or results.` });
    if (r.ok) return { intro: INTRO, answer: r.text.trim(), ai: true };
  }
  return { intro: INTRO, answer: hit ? hit[1] : `I'm not sure about that one. Please email ${OWNER}.`, ai: true };
}

module.exports = { BOTS, verifyScheduler, runSet, runOne, status, log, queue, support, INTRO };
