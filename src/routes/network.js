// Network sites: owner console screen (/owner/network) and the public stores (/n/[site]).
const config = require('../config');
const auth = require('../auth');
const net = require('../network');
const { page, esc } = require('../views');

const money = net.money;

function storePage(site, body) {
  const ga = site.gaId && /^G-[A-Z0-9]{4,12}$/.test(site.gaId)
    ? `<script async src="https://www.googletagmanager.com/gtag/js?id=${esc(site.gaId)}"></script><script>window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments)}gtag('js',new Date());gtag('config','${esc(site.gaId)}')</script>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(site.name)}</title><meta name="description" content="${esc(site.tagline)}">${ga}
<style>body{margin:0;font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#f7f8fb;color:#12151c}@media(prefers-color-scheme:dark){body{background:#0e1015;color:#eceef3}.card{background:#171a21!important;border-color:#2a2f3a!important}}
.wrap{max-width:860px;margin:auto;padding:16px}h1{font-size:clamp(26px,6vw,40px);margin:.3em 0}.card{background:#fff;border:1px solid #e3e6ee;border-radius:14px;padding:18px;margin:14px 0}
button{background:#0a66c2;color:#fff;border:0;border-radius:10px;padding:12px 18px;font:inherit;font-weight:600;min-height:44px;cursor:pointer}input{width:100%;padding:11px;border:1px solid #ccc;border-radius:9px;font:inherit;margin:4px 0 10px;box-sizing:border-box}
.mut{color:#6b7280}footer{font-size:14px;text-align:center;padding:20px}footer a{margin:0 6px}</style></head><body><main class="wrap">${body}</main>
<footer class="mut">${esc(site.name)} is run by ${esc(config.businessName)}. <a href="${esc(config.links.terms)}">Terms</a><a href="${esc(config.links.privacy)}">Privacy</a> Questions: ${esc(config.contactEmail)}</footer></body></html>`;
}

function mount(app, { wrap }) {
  // ---------- Public stores ----------
  app.get('/n/:slug', wrap(async (req, res) => {
    const site = await net.get(req.params.slug);
    if (!site || !site.live) return res.status(404).send(page('Not found', '<h1>Page not found</h1>', { user: req.user }));
    if (!/bot|crawl|spider|preview|monitor/i.test(req.headers['user-agent'] || '')) await net.countView(site.slug);
    const items = site.products.map((p) => net.productReady(p)
      ? `<div class="card"><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><p><b>${money(p.priceCents)}</b> one time. Digital download.</p>
<form method="post" action="/n/${esc(site.slug)}/buy/${esc(p.id)}"><label>Email for your download link<input type="email" name="email" required autocomplete="email"></label>
<p class="mut">Refunds: ${esc(site.refundPolicy)}</p><button>Buy for ${money(p.priceCents)}</button></form></div>`
      : `<div class="card"><h2>${esc(p.title)}</h2><p>${esc(p.description)}</p><p class="mut">Coming soon</p></div>`).join('');
    res.send(storePage(site, `<h1>${esc(site.name)}</h1><p>${esc(site.tagline)}</p>${items}<p class="mut">${esc(config.noGuarantee)}</p>`));
  }));

  app.post('/n/:slug/buy/:pid', require('../security').rateLimit('network-buy', 10, 10 * 60e3), wrap(async (req, res) => {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).send(page('Check your email', '<h1>Please enter a valid email</h1><p><a href="javascript:history.back()">Go back</a></p>'));
    const r = await net.startOrder(req.params.slug, req.params.pid, email);
    if (!r.ok) return res.status(409).send(page('Not available', `<h1>${esc(r.reason)}</h1>`));
    res.redirect(303, r.url);
  }));

  // Download page: only after the signed webhook marked the order paid.
  app.get('/n/order/:id', wrap(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const id = String(req.params.id);
    if (!net.tokenOk(id, req.query.t)) return res.status(404).send(page('Not found', '<h1>Page not found</h1>'));
    const o = await require('../store').store.get('network_orders', id);
    const site = o && await net.get(o.site);
    if (!o || !site) return res.status(404).send(page('Not found', '<h1>Page not found</h1>'));
    if (o.status !== 'paid') return res.send(storePage(site, `<h1>Payment processing</h1><p>We're waiting for the payment to confirm. This page updates in a moment.</p><meta http-equiv="refresh" content="5">`));
    const p = site.products.find((x) => x.id === o.productId);
    res.send(storePage(site, `<h1>Thank you!</h1><div class="card"><h2>${esc(o.title)}</h2><p>Paid ${money(o.priceCents)}.</p>${p?.deliveryUrl ? `<p><a href="${esc(p.deliveryUrl)}" rel="noopener">Download your file</a></p>` : '<p>Your file link is on its way by email.</p>'}<p class="mut">This link was also emailed to you.</p></div>`));
  }));

  // ---------- Owner console (owner-only, checked on the server) ----------
  app.get('/owner/network', auth.requireOwner, wrap(async (req, res) => {
    const rows = await net.list();
    const nums = await net.numbers();
    const flash = req.query.msg ? `<p class="flash">${esc(String(req.query.msg).slice(0, 300))}</p>` : '';
    const body = rows.map((s) => {
      const n = nums[s.slug] || { views: 0, sales: 0, cents: 0 };
      const ready = s.products.filter(net.productReady).length;
      return `<div class="card"><div class="row"><h2 style="margin:0">${esc(s.name)}</h2><span class="pill ${s.live ? 'ok' : 'mut'}">${s.live ? 'ON' : 'OFF'}</span></div>
<p class="mut">${esc(s.niche)} · ${ready} of ${s.products.length} products ready · last 30 days: ${n.views} views, ${n.sales} sales, ${money(n.cents)}</p>
${s.live ? `<p><a href="/n/${esc(s.slug)}">${esc(config.baseUrl)}/n/${esc(s.slug)}</a></p>` : ''}
<div class="row"><form method="post" action="/owner/network/${esc(s.slug)}/${s.live ? 'off' : 'on'}"><button class="${s.live ? 'sec' : ''}">${s.live ? 'Turn off' : 'Turn on'}</button></form><a class="btn sec" href="/owner/network/${esc(s.slug)}">Edit store</a></div></div>`;
    }).join('');
    res.send(page('Network sites', `<h1>Network sites</h1>${flash}<p>Your 10 niche stores. Each starts OFF. A store turns on only when it passes the content check, has a refund policy, and has at least one product with a price and a delivery link.</p>${body}<p><a href="/owner">Back to owner console</a></p>`, { user: req.user }));
  }));

  app.get('/owner/network/:slug', auth.requireOwner, wrap(async (req, res) => {
    const s = await net.get(req.params.slug);
    if (!s) return res.status(404).send('Not found');
    const drafts = req.query.ai === '1' ? await net.aiDraft(s.slug) : null;
    const d = drafts?.ok ? drafts.drafts : {};
    const prods = s.products.map((p) => `<fieldset class="card"><legend><b>${esc(p.id)}</b></legend>
<label>Title<input name="title_${esc(p.id)}" value="${esc(p.title)}" maxlength="80"></label>
<label>Description${d[p.id] ? ' <span class="warn">(AI draft: read it before saving)</span>' : ''}<textarea name="desc_${esc(p.id)}" maxlength="400" rows="3">${esc(d[p.id] || p.description)}</textarea></label>
<label>Price in dollars<input name="price_${esc(p.id)}" inputmode="decimal" value="${(p.priceCents / 100).toFixed(2)}"></label>
<label>Delivery link (https, the file buyers get after paying)<input name="url_${esc(p.id)}" value="${esc(p.deliveryUrl)}" placeholder="https://"></label></fieldset>`).join('');
    const issues = net.siteIssues(s);
    res.send(page('Edit ' + s.name, `<h1>${esc(s.name)}</h1>
${issues.length ? `<div class="card"><b>Before it can turn on:</b><ul>${issues.map((i) => `<li>${esc(i)}</li>`).join('')}</ul></div>` : '<p class="ok">Ready to turn on.</p>'}
${drafts && !drafts.ok ? `<p class="warn">${esc(drafts.reason)}</p>` : ''}
<p><a class="btn sec" href="/owner/network/${esc(s.slug)}?ai=1">Write descriptions with AI</a></p>
<form method="post" action="/owner/network/${esc(s.slug)}"><label>Store name<input name="name" value="${esc(s.name)}" maxlength="60"></label>
<label>Tagline<input name="tagline" value="${esc(s.tagline)}" maxlength="160"></label>
<label>Refund policy (shown before checkout)<textarea name="refundPolicy" maxlength="400" rows="2">${esc(s.refundPolicy || '')}</textarea></label>
<label>Google Analytics ID (optional, G-XXXXXXX)<input name="gaId" value="${esc(s.gaId || '')}" maxlength="20"></label>
${prods}<button>Save</button></form><p><a href="/owner/network">Back to network sites</a></p>`, { user: req.user }));
  }));

  app.post('/owner/network/:slug', auth.requireOwner, wrap(async (req, res) => {
    const r = await net.saveSite(req.params.slug, req.body, req.user.email);
    res.redirect(303, '/owner/network?msg=' + encodeURIComponent(r.ok ? 'Saved.' : 'Saved, but fix these (store kept off): ' + r.issues.join(' ')));
  }));
  for (const act of ['on', 'off']) {
    app.post(`/owner/network/:slug/${act}`, auth.requireOwner, wrap(async (req, res) => {
      const r = await net.setLive(req.params.slug, act === 'on', req.user.email);
      res.redirect(303, '/owner/network?msg=' + encodeURIComponent(r.ok ? `Turned ${act}.` : 'Not turned on: ' + r.issues.join(' ')));
    }));
  }
}

module.exports = { mount };
