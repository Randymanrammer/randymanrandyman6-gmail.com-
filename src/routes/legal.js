// Items 84-86: privacy, terms, refund/cancel policy links (footer + checkout),
// cookie note (in the footer: one essential cookie, no tracking), and
// one-tap unsubscribe honored right away.
const config = require('../config');
const { store } = require('../store');
const { oracle } = require('../oracle');
const auth = require('../auth');
const { page, esc } = require('../views');

// Policy pages served by this site (2026-12-16). The 2026-12-02 copies on the older
// address said "cancel by email or phone" and "the $4.99 is not refunded", which no
// longer match the 2026-12-13 rules (cancel online, refund Option B, hosting included).
// Those old pages are left in place untouched; this site now links to its own pages.
const MOVED = { privacy: 'privacy', terms: 'terms', refunds: 'refund', refund: 'refund', cancel: 'refund' };
const UPDATED = 'December 16, 2026';

function docs() {
  const B = esc(config.businessName);
  const contact = `<p>Questions: <a href="tel:+17025261042">${esc(config.businessPhone)}</a> or <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a>${config.businessAddress ? ', ' + esc(config.businessAddress) : ''}.</p>`;
  const how = '<a href="/cancel">Cancel my plan</a> (sign in, then Dashboard &rarr; Membership &rarr; Cancel membership)';
  return {
    terms: ['Terms of Service', `<h1>Terms of Service</h1><p class="mut">Last updated ${UPDATED}</p>
<p>These terms are between you and ${B}, a Nevada limited liability company ("we" or "us"). By using our website builder and hosting service, you agree to them.</p>
<h2>1. The service</h2><p>We provide an AI-assisted website builder and host the websites you publish with it. ${esc(config.hostingNote)}</p>
<h2>2. Who can sign up</h2><p>You must be 18 or older. We confirm this at signup.</p>
<h2>3. Price</h2><p><b>${esc(config.disclosure)}</b></p><p>The monthly plan renews automatically each month until you cancel. Payments are processed by Stripe. Extra sites are only charged when you add them.</p>
<h2>4. Cancelling</h2><p>Cancel anytime online: ${how}. If you cancel before you start building (before you create your first site), your plan ends right away and the $100.00/month never starts. After you start building, your plan runs to the end of the period you've paid for and then stops; no further charges.</p>
<h2>5. Refunds</h2><p>${esc(config.refundNote)} See the <a href="/refund">Refund and cancellation policy</a>.</p>
<h2>6. Your content</h2><p>You own your sites and content and can download them (Dashboard &rarr; Download ZIP). Don't publish anything illegal, misleading or that you don't have the right to use. We may hold a site for review before it goes live.</p>
<h2>7. AI</h2><p>The builder and site chat helpers are AI and say so. Check what they write before you publish it.</p>
<h2>8. No promises of results</h2><p>${esc(config.noGuarantee)}</p>
<h2>9. Service limits</h2><p>We work to keep sites online but can't promise the service will never be interrupted. To the extent the law allows, our total responsibility is limited to what you paid us in the last 3 months.</p>
<h2>10. Changes</h2><p>If we change these terms we'll update the date above. Price changes are emailed to members before they apply.</p>${contact}`],
    privacy: ['Privacy Policy', `<h1>Privacy Policy</h1><p class="mut">Last updated ${UPDATED}</p>
<h2>What we collect</h2><p>Your email, date of birth (to confirm you're 18 or older), phone number, the sites and content you build, and messages your site visitors send you through your site's forms. Stripe handles card details; we never see or store your card number. We never ask for your SSN, EIN or bank login.</p>
<h2>Why</h2><p>To build and host your websites, sign you in, bill you, answer your questions and keep the service secure.</p>
<h2>Who we share it with</h2><p>Only companies that help us run the service: Stripe (payments), Google Cloud (hosting, storage and Gemini AI), and our email sender (sign-in links and receipts). We don't sell your information. We may share information when the law requires it.</p>
<h2>Cookies</h2><p>One essential sign-in cookie. No tracking or advertising cookies.</p>
<h2>Emails</h2><p>Every marketing email has a one-tap unsubscribe link. You'll still get receipts and account emails.</p>
<h2>Your choices</h2><p>Download your data any time (Dashboard &rarr; Your data &rarr; Download my data) or request account deletion there.</p>${contact}`],
    refund: ['Refund and cancellation policy', `<h1>Refund and cancellation policy</h1><p class="mut">Last updated ${UPDATED}</p>
<p><b>${esc(config.disclosure)}</b></p>
<h2>Cancelling</h2><p>Cancel anytime online in 2 taps: ${how}, then <b>Yes, cancel now</b>.</p><ul><li><b>Before you start building</b> (before you create your first site): your plan ends right away and the $100.00/month never starts.</li><li><b>After you start building</b>: your plan runs to the end of the period you've paid for, your sites stay online until then, and there are no further charges.</li></ul>
<h2>Refunds</h2><ul><li>The $4.99 is refundable only before you start building. Cancelling before you build sends your $4.99 refund for approval.</li><li>After you start building, the $4.99 is not refundable.</li><li>Monthly charges already paid aren't refunded, except where the law requires it.</li><li>If we charge you by mistake (a double charge, or a charge after you cancelled), contact us within 30 days and we'll make it right.</li></ul>${contact}`],
  };
}

function mount(app) {
  for (const doc of ['privacy', 'terms', 'refund']) {
    app.get('/' + doc, (req, res) => { const [t, body] = docs()[doc]; res.send(page(t, `<div class="card">${body}</div>`, { user: req.user })); });
  }
  app.get('/legal/:doc', (req, res) => {
    const to = MOVED[req.params.doc];
    if (!to) return res.status(404).send(page('Not found', '<h1>Not found</h1>', { user: req.user }));
    res.redirect(301, '/' + to);
  });
  // Item 86: opt-out honored right away (GET shows a one-tap button; POST is RFC 8058 one-click).
  const unsub = async (req, res) => {
    const p = auth.verify(String(req.query.t || req.body?.t || ''), 'unsub');
    if (!p) return res.status(400).send(page('Unsubscribe', '<p>That link is not valid.</p>'));
    if (req.method === 'GET') return res.send(page('Unsubscribe', `<h1>Unsubscribe</h1><form method="post" action="/unsubscribe"><input type="hidden" name="t" value="${esc(req.query.t)}"><p>Stop newsletters to ${esc(p.email)}?</p><button>Unsubscribe</button></form>`));
    for (const m of await store.where('members', 'email', p.email)) await store.update('members', m.id, { marketingOptOut: new Date().toISOString() });
    await store.set('optouts', Buffer.from(p.email).toString('base64url'), { email: p.email, at: new Date().toISOString() });
    await oracle(p.email, 'email.unsubscribed', {});
    res.send(page('Unsubscribed', '<h1>You are unsubscribed.</h1><p>You will still get receipts and account emails.</p>'));
  };
  app.get('/unsubscribe', unsub);
  app.post('/unsubscribe', unsub);
}

module.exports = { mount };
