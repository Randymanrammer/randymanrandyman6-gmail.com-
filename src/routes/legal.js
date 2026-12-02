// Items 84-86: privacy, terms, refund/cancel policy links (footer + checkout),
// cookie note (in the footer: one essential cookie, no tracking), and
// one-tap unsubscribe honored right away.
const config = require('../config');
const { store } = require('../store');
const { oracle } = require('../oracle');
const auth = require('../auth');
const { page, esc } = require('../views');

// This app's own privacy, terms and refund pages were removed (2026-12-02). Old
// addresses forward to the business's published policy pages.
const MOVED = { privacy: 'privacy', terms: 'terms', refunds: 'refund', refund: 'refund', cancel: 'refund' };

function mount(app) {
  app.get('/legal/:doc', (req, res) => {
    const to = MOVED[req.params.doc];
    if (!to) return res.status(404).send(page('Not found', '<h1>Not found</h1>', { user: req.user }));
    res.redirect(301, config.links[to]);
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
