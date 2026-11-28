const express = require('express');
const config = require('./config');
const { store } = require('./store');
const { oracle, recent } = require('./oracle');
const { sendEmail } = require('./email');
const auth = require('./auth');
const billing = require('./billing');
const sites = require('./sites');
const { page, home, esc } = require('./views');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', true);

app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Content-Security-Policy', "frame-ancestors 'self'; object-src 'none'; base-uri 'self'");
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(self "https://checkout.stripe.com")');
  if (req.secure || req.headers['x-forwarded-proto'] === 'https') res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  // Private app pages never show up in search engines.
  if (/^\/(dashboard|owner|sites|leads|billing|login|account|profile|welcome|cron|link)(\/|$)/.test(req.path)) res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  next();
});

app.use(require('./security').blockAttacks);
// ---------- Member sites: [site].DOMAIN, custom domains, DOMAIN/s/[site] ----------
require('./publicSite').mount(app);

// ---------- Stripe webhook: raw body + signature check ----------
app.post('/webhooks/stripe', express.raw({ type: 'application/json', limit: '1mb' }), async (req, res) => {
  if (!billing.connected()) return res.status(503).send('Payments not connected');
  let event;
  try {
    event = billing.constructEvent(req.body, req.headers['stripe-signature']);
  } catch (e) {
    return res.status(e.code === 'not_connected' ? 503 : 400).send(e.code === 'not_connected' ? 'Webhook not connected' : 'Bad signature');
  }
  try {
    await billing.handleEvent(event);
    res.json({ received: true });
  } catch (e) {
    console.error('webhook handler error', event.type, e.message);
    res.status(500).send('handler error'); // Stripe will retry
  }
});

app.use(express.urlencoded({ extended: false, limit: '200kb' }));
app.use(auth.loadUser);
app.use(auth.sameOrigin);

const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const actor = (req) => req.user?.email || 'visitor';

app.get('/healthz', (_req, res) => res.json({ ok: true, version: require('../package.json').version, commit: process.env.K_REVISION || 'local' }));
// Health check: site name, up, and the NAMES (never values) of keys that are missing.
app.get('/api/health', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const missing = config.SECRET_NAMES.filter((n) => !config.has(n));
  const optional = config.OPTIONAL_SETTINGS.filter((n) => !process.env[n]);
  res.json({
    name: config.brand, site: config.domain, ok: true, up: true, store: config.store,
    stripeMode: billing.connected() ? (billing.isTestMode() ? 'test' : 'live') : 'not connected',
    missingKeys: missing, missingOptionalSettings: optional,
    connectedApps: require('./apps').list().map((a) => a.host), time: new Date().toISOString(),
  });
});
app.get('/', (req, res) => res.send(home({ stripeConnected: billing.connected(), user: req.user, ref: require('./referrals').validCode(req.query.ref) ? String(req.query.ref) : '' })));

// ---------- Signup ----------
app.post('/checkout', wrap(async (req, res) => {
  if (!billing.connected()) return res.status(503).send(page('Not connected', '<p>Payments: Not connected.</p>'));
  if (req.body.adult !== 'yes') return res.status(400).send(page('18 or older', `<p>Members must be 18 or older. Please check the "I am 18 or older" box.</p><p><a href="/">Back</a></p>`));
  if (req.body.agree !== 'yes') return res.status(400).send(page('Please agree', `<p>Please check the "I agree" box first.</p><p><a href="/">Back</a></p>`));
  const email = String(req.body.email || '').trim().toLowerCase();
  // Every member signs in with their email, so it is required up front.
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).send(page('Check email', `<p>${email ? 'That email looks wrong.' : 'Please enter your email. It is how you sign in.'}</p><p><a href="/">Back</a></p>`));
  // Enrollment: date of birth (18 or older, checked here, not only in the browser) and phone.
  const dob = require('./enroll').checkDob(req.body.dob);
  if (!dob.ok) return res.status(400).send(page(dob.error === 'Members must be 18 or older.' ? '18 or older' : 'Check date of birth', `<p>${esc(dob.error)}</p><p><a href="/#enroll">Back</a></p>`));
  const phone = require('./enroll').checkPhone(req.body.phone);
  if (!phone.ok) return res.status(400).send(page('Check phone', `<p>${esc(phone.error)}</p><p><a href="/#enroll">Back</a></p>`));
  const existing = await billing.memberByEmail(email);
  // The public form only ever starts a NEW signup ($4.99 today, 30-day start).
  // Former members rejoin from their dashboard, where the rejoin price is shown.
  if (existing) return res.send(page('Already a member', `<p>That email already has a membership${existing.status === 'ended' ? ' that ended. <a href="/login">Sign in</a> to rejoin from your dashboard.' : '. <a href="/login">Sign in</a>.'}</p>`));
  // Duplicate check before any charge: a paid or still-open signup for this email
  // never gets a second Stripe Checkout.
  const enroll = require('./enroll');
  const busy = await enroll.inProgress(email, billing.stripe());
  if (busy?.state === 'paid') return res.send(page('Already enrolled', '<p>That email already paid to enroll. Your membership is being set up. <a href="/login">Sign in</a> in a minute.</p>'));
  if (busy?.state === 'open') return res.redirect(303, busy.url);
  // Save the enrollment record first; the payment is tied to it.
  const enrollmentId = await enroll.startEnrollment({ email, dob: dob.dob, phone: phone.phone, ref: require('./referrals').validCode(req.body.ref) ? String(req.body.ref).toLowerCase() : '' });
  const session = await billing.createCheckout({ email, ref: req.body.ref, adult: true, dob: dob.dob, phone: phone.phone, enrollmentId });
  await store.update('enrollments', enrollmentId, { checkoutSessionId: session.id, updatedAt: new Date().toISOString() });
  res.redirect(303, session.url);
}));

// Stripe sends people here after paying. This page NEVER turns a membership
// on: only the signature-checked Stripe webhook does. It only signs in a
// member the webhook already created for this exact checkout.
app.get('/welcome', wrap(async (req, res) => {
  if (!billing.connected()) return res.redirect('/');
  const id = String(req.query.session_id || '');
  if (!/^cs_(test|live)_[A-Za-z0-9]+$/.test(id)) return res.redirect('/');
  const cs = await billing.stripe().checkout.sessions.retrieve(id); // verified server-side with Stripe
  if (cs.status !== 'complete' || !cs.subscription) return res.send(page('Not finished', '<p>Checkout is not complete yet.</p><p><a href="/">Back</a></p>'));
  const custId = typeof cs.customer === 'string' ? cs.customer : cs.customer?.id;
  const m = custId ? await billing.memberByCustomer(custId) : null;
  const fresh = Date.now() / 1000 - cs.created < 3600; // old /welcome links can't be reused to sign in
  if (!m && fresh) {
    res.setHeader('Refresh', '3');
    return res.send(page('Setting up', '<p>Payment received. Setting up your membership (this takes a few seconds)...</p><p class="mut small">This page refreshes by itself.</p>'));
  }
  const subId = typeof cs.subscription === 'string' ? cs.subscription : cs.subscription?.id;
  if (!m || !fresh || m.stripeCustomerId !== custId || m.subscriptionId !== subId || m.email === config.ownerEmail) {
    return res.send(page('Payment received', `<p>${m ? 'Your payment went through.' : 'Your payment went through, but that email already belongs to another account. We will contact you.'}</p><p><a href="/login">Sign in with an emailed link</a> to reach your dashboard.</p>`));
  }
  auth.startSession(res, m.email, 'checkout');
  res.redirect(303, '/dashboard?welcome=1');
}));

// ---------- Sign in by emailed link ----------
app.get('/login', (req, res) => res.send(page('Sign in', `
<h1>Sign in</h1><div class="card"><form method="post" action="/login">
<label for="e">Email</label><input id="e" name="email" type="email" required autocomplete="email">
<input type="hidden" name="next" value="${esc(req.query.next || '/dashboard')}">
<button>Email me a sign-in link</button></form>
${require('./firebase').configured() ? `<hr><button class="sec" id="gbtn" type="button">Sign in with Google</button><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-app-compat.js"></script><script src="https://www.gstatic.com/firebasejs/10.12.2/firebase-auth-compat.js"></script><script src="/login/google.js"></script>` : '<p class="mut small">Sign in with Google: Not connected</p>'}</div>`, { user: req.user })));

app.post('/login', require('./security').rateLimit('login', 5, 10 * 60e3), wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const m = await billing.memberByEmail(email);
  if (m && config.has('TOKEN_ENCRYPTION_KEY')) { // owner signs in with Google only
    const link = `${config.baseUrl}/login/verify?token=${encodeURIComponent(auth.loginLinkToken(email))}`;
    await sendEmail({ to: email, kind: 'login', subject: 'Your sign-in link', html: `<p><a href="${esc(link)}">Tap here to sign in</a>. This link works for 20 minutes.</p><p>If you didn't ask for this, ignore this email.</p>` });
  }
  const emailOn = config.has('RESEND_API_KEY');
  res.send(page('Check your email', `<p>${emailOn ? 'If that email has an account, a sign-in link is on its way.' : 'Email sign-in: Not connected.'}</p>`));
}));

app.get('/login/verify', wrap(async (req, res) => {
  const p = auth.verify(String(req.query.token || ''), 'login');
  // Each link works once: its random code is recorded the first time it's used.
  const firstUse = p && p.n && await store.claim('used_login_links', p.n, { email: p.email, at: new Date().toISOString() });
  if (!firstUse) return res.status(400).send(page('Link expired', '<p>That link expired or was already used. <a href="/login">Get a new one</a>.</p>'));
  auth.startSession(res, p.email, 'link');
  res.redirect(303, '/dashboard'); // owner console needs Google sign-in (see auth.isOwnerSession)
}));
app.post('/logout', (req, res) => { auth.endSession(res); res.redirect(303, '/'); });

// ---------- Dashboard ----------
function needMember(req, res, next) {
  if (!req.member) return res.send(page('No membership', `<p>No membership found for ${esc(req.user.email)}.</p><p><a class="btn" href="/">Get Started</a></p>`, { user: req.user }));
  next();
}

app.get('/dashboard', auth.requireLogin, needMember, wrap(async (req, res) => {
  const m = req.member;
  const list = (await store.where('sites', 'memberId', m.id)).sort((a, b) => (a.createdAt > b.createdAt ? 1 : -1));
  const active = list.filter((s) => !s.archived);
  const inc = config.plan.includedSites;
  const pct = Math.min(100, Math.round((Math.min(active.length, inc) / inc) * 100));
  const hosting = billing.hostingAllowed(m);
  const accessUntil = m.subscriptionStatus === 'trialing' ? m.trialEnd : m.currentPeriodEnd;
  let statusLine;
  if (m.status === 'ended') statusLine = '<b class="bad">Membership ended.</b> Your sites are offline but saved.';
  else if (m.status === 'past_due') statusLine = hosting ? `<b class="warn">Payment failed.</b> Sites stay online until ${new Date(new Date(m.pastDueSince).getTime() + config.plan.graceDays * 864e5).toLocaleDateString('en-US')}. <a href="/billing">Update card</a>` : '<b class="bad">Payment failed - sites paused.</b> <a href="/billing">Update card</a> to bring them back. Nothing was deleted.';
  else if (m.cancelAtPeriodEnd) statusLine = `<b class="warn">Cancelled.</b> Full access until ${billing.fmtDate(accessUntil)}. No more charges.`;
  else if (m.subscriptionStatus === 'trialing') statusLine = `<b class="ok">Member.</b> First $100.00 bill on ${billing.fmtDate(m.trialEnd)}.`;
  else statusLine = `<b class="ok">Member.</b> Next bill ${billing.fmtDate(m.currentPeriodEnd)}.`;

  const siteRows = active.map((s) => {
    const url = `/s/${s.slug}`;
    const state = !hosting ? '<span class="pill bad">Offline</span>' : s.ownerPaused ? '<span class="pill warn">Paused</span>' : s.published ? '<span class="pill ok">Live</span>' : '<span class="pill mut">Draft</span>';
    const held = s.governorHold ? '<br><span class="warn">Waiting for review</span>' : '';
    return `<tr><td><b>${esc(s.details.businessName)}</b><br><a href="${url}/">${esc(url)}</a><br><span class="mut">${esc(s.slug)}.${esc(config.domain)}${process.env.SUBDOMAINS_LIVE === 'yes' ? '' : ' - coming soon'}</span><br>${require('./routes/member').siteLinks(s)}${held}</td><td>${state}</td>
<td><div class="row">${m.status !== 'ended' ? `<form method="post" action="/sites/${s.id}/${s.published ? 'unpublish' : 'publish'}"><button class="sec">${s.published ? 'Unpublish' : 'Publish'}</button></form>
<details><summary>Remove</summary><form method="post" action="/sites/${s.id}/remove"><p class="mut">Takes it off your plan. It's kept, not deleted.</p><button class="danger">Yes, remove</button></form></details>` : ''}</div></td></tr>`;
  }).join('');

  const canBuild = m.status === 'active';
  const started = await billing.buildingStarted(m);
  res.send(page('Dashboard', `
${req.query.welcome ? '<p class="flash">Welcome! Your membership is active.</p>' : ''}
<h1>Your dashboard</h1>
<div class="card"><p>${statusLine}</p>
<p><b>${active.length} of ${inc} sites used</b>${active.length > inc ? ` + ${active.length - inc} extra at $25/month each` : ''}</p>
<div class="meter" role="img" aria-label="${active.length} of ${inc} sites used"><i style="width:${pct}%"></i></div></div>

${await require('./routes/member').dashboardExtras(req)}
<div class="card"><h2 style="margin-top:0">Your sites</h2>
${active.length ? `<div class="scroll"><table>${siteRows}</table></div>` : '<p class="mut">No sites yet.</p>'}
</div>

${canBuild ? `<div class="card" id="new"><h2 style="margin-top:0">Build a site</h2>
<p class="mut">Use only real details about your business.</p>
<form method="post" action="/sites">
<fieldset style="border:0;padding:0;margin:0 0 8px"><legend><b>What are you building?</b></legend>
<label class="check"><input type="radio" name="buildType" value="multi" checked> <span>Multi-page website (Home, About, Services, Contact...)</span></label>
<label class="check"><input type="radio" name="buildType" value="landing"> <span>Landing page (everything on one page)</span></label></fieldset>
<label>Business name *</label><input name="businessName" required maxlength="80">
<label>Site name (your address)</label><input name="siteName" maxlength="40" placeholder="my-bakery">
<label>Short tagline</label><input name="tagline" maxlength="140">
<label>About your business</label><textarea name="description" rows="4" maxlength="2000"></textarea>
<label>Services (one per line)</label><textarea name="services" rows="4" maxlength="2000"></textarea>
<label>Phone</label><input name="phone" maxlength="40">
<label>Email</label><input name="email" type="email" maxlength="120">
<label>Address</label><input name="address" maxlength="200">
<label>Hours</label><textarea name="hours" rows="2" maxlength="400"></textarea>
<label>Menu items (optional, one per line: Name - $price)</label><textarea name="menu" rows="3" maxlength="4000" placeholder="Croissant - $3.50"></textarea>
<label>Common questions (optional, one per line: Question? Answer)</label><textarea name="faqs" rows="3" maxlength="4000" placeholder="Do you deliver? Yes, within 10 miles."></textarea>
<label class="check"><input type="checkbox" name="takesBookings" value="yes"> <span>I take bookings or appointments (adds a booking form)</span></label>
<label>WhatsApp number (optional, with country code)</label><input name="whatsapp" maxlength="25" placeholder="+1 555 123 4567" inputmode="tel">
<label>Facebook Messenger page name (optional)</label><input name="messenger" maxlength="60" placeholder="yourpage">
<label>X handle (optional)</label><input name="xHandle" maxlength="20" placeholder="@yourhandle">
<label for="tpl">Template</label><select id="tpl" name="template" style="width:100%;padding:11px;border-radius:9px;margin:4px 0 12px">${(await require('./templates').allTemplates()).map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join('')}</select>
<p class="small"><a href="/templates" target="_blank">See template samples</a></p>
${active.length >= inc ? '<p class="price"><b>$25/month for this site.</b> You will confirm on the next screen.</p>' : ''}
<button>Create site</button></form></div>` : ''}

<div class="card" id="cancel"><h2 style="margin-top:0">Membership</h2>
${m.status === 'ended'
    ? `<form method="post" action="/rejoin"><p>Rejoin to bring back your sites and settings: $100.00/month starting today${active.length > inc ? `, plus $25/month for each of your ${active.length - inc} extra sites` : ''}. Cancel anytime online.</p><label class="check"><input type="checkbox" name="agree" value="yes" required> <span>I agree to these charges.</span></label><p><button>Rejoin</button></p></form>`
    : m.cancelAtPeriodEnd
      ? `<form method="post" action="/resume"><button class="sec">Keep my membership</button></form>`
      : !started
        ? `<details><summary><b>Cancel membership</b></summary><form method="post" action="/cancel"><p>You have not started building yet, so this cancels <b>right away</b>: your $100.00/month never starts, and your $4.99 refund is sent for approval (it usually reaches your card 5-10 business days after it is approved).</p><button class="danger">Yes, cancel now</button></form></details>
<p class="mut small">${esc(config.refundNote)}</p>`
        : `<details><summary><b>Cancel membership</b></summary><form method="post" action="/cancel"><p>You keep full access until ${billing.fmtDate(accessUntil)}. No more charges after that. Sites are kept, not deleted. You started building, so the $4.99 is not refundable.</p><button class="danger">Yes, cancel</button></form></details>`}
</div>`, { user: req.user }));
}));

app.post('/sites', auth.requireLogin, needMember, wrap(async (req, res) => {
  try {
    const r = await sites.createSite(req.member, req.body, actor(req));
    if (r.needsConfirm) {
      const hidden = Object.entries(req.body).filter(([k]) => k !== 'confirmExtra').map(([k, v]) => `<input type="hidden" name="${esc(k)}" value="${esc(v)}">`).join('');
      return res.send(page('Confirm extra site', `<h1>Add a 4th+ site?</h1><div class="card"><p class="price"><b>${esc(r.message)}</b></p>
<form method="post" action="/sites">${hidden}<input type="hidden" name="confirmExtra" value="yes"><div class="row"><button>Confirm: add for $25/month</button><a class="btn sec" href="/dashboard">Not now</a></div></form></div>`, { user: req.user }));
    }
    res.redirect(303, `/sites/${r.site.id}/builder`);
  } catch (e) {
    res.status(e.status || 500).send(page('Could not create site', `<p class="bad">${esc(e.status ? e.message : 'Something went wrong. Nothing was charged.')}</p><p><a href="/dashboard">Back</a></p>`, { user: req.user }));
    if (!e.status) console.error('createSite', e.message);
  }
}));

for (const [path, pub] of [['publish', true], ['unpublish', false]]) {
  app.post(`/sites/:id/${path}`, auth.requireLogin, needMember, wrap(async (req, res) => {
    const r = await sites.setPublished(req.member, req.params.id, pub, actor(req));
    if (pub && r && !r.published) return res.redirect(303, `/sites/${req.params.id}/builder`);
    res.redirect(303, '/dashboard');
  }));
}
app.post('/sites/:id/remove', auth.requireLogin, needMember, wrap(async (req, res) => {
  await sites.removeSite(req.member, req.params.id, actor(req));
  res.redirect(303, '/dashboard');
}));

// "Cancel my plan" link (footer, emails): signs in, then Dashboard -> Membership -> Cancel.
app.get('/cancel', (req, res) => {
  if (req.user) return res.redirect(303, '/dashboard#cancel');
  res.send(page('Cancel my plan', `<h1>Cancel my plan</h1><div class="card"><p>Cancel online in 2 taps: sign in, then on your dashboard tap <b>Cancel membership</b> and <b>Yes, cancel</b>.</p>
<p><a class="btn" href="/login?next=${encodeURIComponent('/dashboard#cancel')}">Sign in to cancel</a></p>
<p class="small">${esc(config.refundNote)}</p>
<p class="mut small">Can't sign in? Email <a href="mailto:${esc(config.contactEmail)}?subject=Cancel%20my%20plan">${esc(config.contactEmail)}</a>.</p></div>`));
});

app.post('/cancel', auth.requireLogin, needMember, wrap(async (req, res) => {
  // Refund Option B: before building starts, cancel right away and queue the $4.99 refund.
  if (!req.member.cancelAtPeriodEnd && req.member.status !== 'ended' && !(await billing.buildingStarted(req.member))) {
    const r = await billing.cancelBeforeBuilding(req.member, actor(req));
    const amt = billing.money(r.refundCents || config.plan.signupCents);
    await sendEmail({ to: req.member.email, kind: 'cancel_confirm', subject: 'Your membership is cancelled', html: `<p>Your membership is cancelled. Your $100.00/month plan will never start and you won't be charged again.</p><p>${r.approval ? `Your ${amt} refund was sent for approval. You'll get an email when it is approved.` : 'We could not find the $4.99 payment automatically; reply to this email and we will look into it.'}</p>` });
    return res.send(page('Cancelled', `<h1>Your membership is cancelled.</h1><div class="card"><p>Your $100.00/month plan will never start. You won't be charged again.</p><p>${r.approval ? `Your ${amt} refund was sent for approval. You'll get an email when it is approved.` : 'We could not find the $4.99 payment automatically. Email us and we will look into it.'}</p></div>`, { user: req.user }));
  }
  const m = await billing.cancel(req.member, actor(req));
  const until = m.subscriptionStatus === 'trialing' ? m.trialEnd : m.currentPeriodEnd;
  await sendEmail({ to: m.email, kind: 'cancel_confirm', subject: 'Your membership is cancelled', html: `<p>Your membership is cancelled. You keep full access until <b>${billing.fmtDate(until)}</b> and won't be charged again.</p><p>Changed your mind? <a href="${config.baseUrl}/dashboard">Keep my membership</a></p>` });
  res.redirect(303, '/dashboard');
}));
app.post('/resume', auth.requireLogin, needMember, wrap(async (req, res) => {
  await billing.resume(req.member, actor(req));
  res.redirect(303, '/dashboard');
}));
app.post('/rejoin', auth.requireLogin, needMember, wrap(async (req, res) => {
  if (req.member.status !== 'ended') return res.redirect(303, '/dashboard');
  if (req.body.agree !== 'yes') return res.redirect(303, '/dashboard#cancel');
  const s = await billing.createCheckout({ member: req.member });
  res.redirect(303, s.url);
}));

// ---------- Billing page ----------
app.get('/billing', auth.requireLogin, needMember, wrap(async (req, res) => {
  if (!billing.connected()) return res.send(page('Billing', '<p>Billing: Not connected.</p>', { user: req.user }));
  const b = await billing.billingSummary(req.member);
  const pending = (await store.where('approvals', 'memberId', req.member.id)).filter((a) => a.type === 'refund');
  const started = await billing.buildingStarted(req.member);
  const invRows = b.invoices.map((i) => `<tr><td>${billing.fmtDate(i.date)}</td><td>${esc(i.number || '')}</td><td>${billing.money(i.amountPaid || i.amountDue)}</td><td>${esc(i.status)}</td>
<td>${i.url ? `<a href="${esc(i.url)}">View</a>` : ''}${i.amountPaid > 0 && !pending.find((p) => p.invoiceId === i.id) && !(i.signupFee && started) ? ` <details><summary>Request refund</summary><form method="post" action="/billing/refund-request"><input type="hidden" name="invoiceId" value="${esc(i.id)}"><label>Reason</label><textarea name="reason" rows="2" maxlength="1000" required></textarea><button class="sec">Send request</button></form></details>` : ''}</td></tr>`).join('');
  res.send(page('Billing', `<h1>Billing</h1>
<div class="card"><h2 style="margin-top:0">Plan</h2><ul>${b.items.map((i) => `<li>${esc(i.name)}${i.quantity > 1 ? ` x ${i.quantity}` : ''} - ${billing.money(i.unitCents * i.quantity)}/month</li>`).join('')}</ul>
<p>${b.cancelAtPeriodEnd ? `Cancelled. Access until ${billing.fmtDate(b.status === 'trialing' ? b.trialEnd : b.periodEnd)}. No further charges.` : b.next ? `Next charge: <b>${billing.money(b.next.amountCents)}</b> on <b>${billing.fmtDate(b.next.date)}</b>` : 'No upcoming charge.'}</p>
<p>Card on file: ${b.card ? `${esc(b.card.brand)} ending ${esc(b.card.last4)} (exp ${esc(b.card.exp)})` : 'none'}</p>
<form method="post" action="/billing/portal"><button>Update card / download invoices</button></form></div>
<div class="card"><h2 style="margin-top:0">Past invoices</h2>${b.invoices.length ? `<div class="scroll"><table><tr><th>Date</th><th>Invoice</th><th>Amount</th><th>Status</th><th></th></tr>${invRows}</table></div>` : '<p class="mut">None yet.</p>'}
${pending.length ? `<h3>Refund requests</h3><ul>${pending.map((p) => `<li>${billing.money(p.amountCents)} - ${esc(p.status)}</li>`).join('')}</ul>` : ''}</div>`, { user: req.user }));
}));
app.post('/billing/portal', auth.requireLogin, needMember, wrap(async (req, res) => res.redirect(303, await billing.portalUrl(req.member))));
app.post('/billing/refund-request', auth.requireLogin, needMember, wrap(async (req, res) => {
  try { await billing.requestRefund(req.member, String(req.body.invoiceId || ''), req.body.reason); } catch (e) {
    if (e.status) return res.status(e.status).send(page('Refund', `<p>${esc(e.message)}</p><p><a href="/billing">Back to billing</a></p>`, { user: req.user }));
    throw e;
  }
  res.send(page('Refund requested', '<p>Your refund request was sent for review. You will get an email with the answer.</p><p><a href="/billing">Back to billing</a></p>', { user: req.user }));
}));

// ---------- Daily job (Cloud Scheduler, CRON_SECRET header) ----------
function cronOk(req) {
  const want = config.secret('CRON_SECRET');
  const got = String(req.headers['x-cron-secret'] || '');
  const crypto = require('crypto');
  return !!want && got.length === want.length && crypto.timingSafeEqual(Buffer.from(got), Buffer.from(want));
}
app.post('/cron/daily', wrap(async (req, res) => {
  if (!cronOk(req)) return res.status(401).send('no');
  res.json((await require('./bots').run('daily')).summary);
}));
app.post('/cron/bot/:name', wrap(async (req, res) => {
  if (!cronOk(req)) return res.status(401).send('no');
  res.json(await require('./bots').run(String(req.params.name)));
}));
// IndexNow key file for the platform host (item 77)
app.get('/:key.txt', wrap(async (req, res, next) => {
  const k = await require('./bots').indexNowKey();
  if (!k || req.params.key !== k) return next();
  res.type('text/plain').send(k);
}));

require('./routes/builder').mount(app, { needMember });
require('./link').mount(app, { wrap });
for (const r of ['member', 'owner', 'bots', 'legal', 'network']) { try { require('./routes/' + r).mount(app, { needMember, wrap }); } catch (e) { if (e.code !== 'MODULE_NOT_FOUND' || !String(e.message).includes('routes/' + r)) throw e; } }

app.use((req, res) => res.status(404).send(page('Not found', '<h1>Page not found</h1><p><a href="/">Home</a></p>', { user: req.user })));
app.use((err, req, res, _next) => {
  if (err.status && err.status < 500) return res.status(err.status).send(page(err.status === 404 ? 'Not found' : 'Error', `<p>${esc(err.expose !== false ? err.message : 'Request error')}</p><p><a href="/dashboard">Back</a></p>`, { user: req.user }));
  console.error('error', req.method, req.path, err.type || '', err.message);
  res.status(500).send(page('Error', '<p>Something went wrong. Nothing was charged twice. Please try again.</p>', { user: req.user }));
});

if (require.main === module) {
  app.listen(config.port, () => {
    const status = config.SECRET_NAMES.map((n) => `${n}=${config.has(n) ? 'connected' : 'NOT CONNECTED'}`).join(' ');
    console.log(`listening on ${config.port} store=${config.store} ${status}`); // names + yes/no only, never values
  });
}
module.exports = app;
