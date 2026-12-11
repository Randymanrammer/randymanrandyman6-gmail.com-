const config = require('./config');
const { esc } = require('./email');
const features = require('./features');

const CSS = `
:root{--bg:#f7f8fb;--fg:#12151c;--mut:#5d6472;--card:#fff;--line:#e3e6ee;--acc:#0a66c2;--accfg:#fff;--ok:#127a3e;--warn:#9a5b00;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#0e1015;--fg:#eceef3;--mut:#a2a8b5;--card:#171a21;--line:#2a2f3a;--acc:#4ea1ff;--accfg:#06121f;--ok:#4cc38a;--warn:#f0b45b;--bad:#ff7b72}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.55 system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:860px;margin:auto;padding:16px}
nav{display:flex;gap:14px;align-items:center;flex-wrap:wrap;padding:12px 16px;border-bottom:1px solid var(--line);background:var(--card)}
nav .brand{font-weight:700;margin-right:auto;color:var(--fg);text-decoration:none}
a{color:var(--acc)}h1{font-size:clamp(26px,6vw,40px);line-height:1.15;margin:.3em 0}
.card{background:var(--card);border:1px solid var(--line);border-radius:14px;padding:18px;margin:14px 0}
.btn,button{display:inline-block;background:var(--acc);color:var(--accfg);border:0;border-radius:10px;padding:12px 18px;font:inherit;font-weight:600;cursor:pointer;text-decoration:none;min-height:44px}
.btn.sec,button.sec{background:transparent;color:var(--acc);border:1px solid var(--acc)}
button.danger{background:var(--bad);color:#fff}button:disabled{opacity:.45;cursor:not-allowed}
input,textarea{width:100%;padding:11px;border:1px solid var(--line);border-radius:9px;background:var(--bg);color:var(--fg);font:inherit;margin:4px 0 12px}
label{font-weight:600;font-size:14px}.check{display:flex;gap:10px;align-items:flex-start;font-weight:500}.check input{width:22px;height:22px;margin:2px 0}
.mut{color:var(--mut)}.ok{color:var(--ok)}.warn{color:var(--warn)}.bad{color:var(--bad)}
.price{font-size:15px;border-left:4px solid var(--acc);padding:10px 12px;background:var(--bg);border-radius:6px}
.meter{height:10px;background:var(--line);border-radius:99px;overflow:hidden}.meter>i{display:block;height:100%;background:var(--acc)}
table{width:100%;border-collapse:collapse;font-size:14px}td,th{padding:8px 6px;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}
.row{display:flex;gap:10px;flex-wrap:wrap;align-items:center}.pill{font-size:12px;padding:2px 9px;border-radius:99px;border:1px solid currentColor}
.flash{padding:12px;border-radius:10px;background:var(--card);border:1px solid var(--acc)}
.scroll{overflow-x:auto}
`;

function skinCss(skin) {
  const k = require('./templates').SKINS[skin];
  if (!k || skin === 'classic') return '';
  const fg = k.acc, dark = require('./render').contrast(k.bg, '#000000') < 7;
  return `:root,:root:not(#x){--bg:${k.bg};--fg:${k.fg};--card:${k.card};--line:${k.line};--acc:${k.acc};--accfg:${require('./render').contrast(fg, '#ffffff') >= 4.5 ? '#ffffff' : '#000000'};--mut:${dark ? '#b9bfcb' : '#4a5160'}}`;
}

// Each builder's own accent color (BRAND_COLOR), used only if it stays readable on white.
function brandCss() {
  const c = config.brandColor;
  if (!c || require('./render').contrast(c, '#ffffff') < 4.5) return '';
  return `@media not (prefers-color-scheme:dark){:root{--acc:${c}}}`;
}
function page(title, body, { user, flash } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - ${esc(config.brand)}</title><meta name="description" content="${esc(config.description)}"><style>${CSS}${brandCss()}${skinCss(user?.skin)}
footer.site{border-top:1px solid var(--line);margin-top:30px;padding:16px;font-size:14px;color:var(--mut);text-align:center}footer.site a{margin:0 6px}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:var(--card);padding:8px}:focus-visible{outline:3px solid var(--acc);outline-offset:2px}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<nav aria-label="Main"><a class="brand" href="/">${esc(config.brand)}</a>${user ? `<a href="/dashboard">Dashboard</a><a href="/leads">Leads</a><a href="/billing">Billing</a><a href="/help">Help</a>${user.isOwner ? '<a href="/owner">Owner</a>' : ''}<form method="post" action="/logout" style="margin:0"><button class="sec" style="padding:6px 12px;min-height:0">Sign out</button></form>` : '<a href="/templates">Templates</a><a href="/help">Help</a><a href="/login">Sign in</a>'}</nav>
<main class="wrap" id="main">${flash ? `<p class="flash" role="status">${esc(flash)}</p>` : ''}${body}</main>
<footer class="site"><a href="${config.links.terms}">Terms</a><a href="${config.links.privacy}">Privacy</a><a href="${config.links.refund}">Refund and cancellation</a><a href="${config.links.cancel}">Cancel my plan</a><a href="/status">Status</a><br>&copy; ${new Date().getUTCFullYear()} ${esc(config.businessName)} · ${esc(config.businessAddress)} · <a href="tel:+17025261042">${esc(config.businessPhone)}</a> · <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a><br>We use one essential sign-in cookie and no tracking cookies.</footer></body></html>`;
}

function featureList() {
  const live = features.filter((f) => features.state(f) === 'live');
  const nc = features.filter((f) => features.state(f) === 'not_connected');
  const soon = features.filter((f) => features.state(f) === 'soon');
  return `${live.length ? `<h3>Included</h3><ul>${live.map((f) => `<li>${esc(f.label)}</li>`).join('')}</ul>` : ''}
${nc.length || soon.length ? `<h3>Coming soon</h3><ul class="mut">${nc.map((f) => `<li>${esc(f.label)} - Coming soon (being connected)</li>`).join('')}${soon.map((f) => `<li>${esc(f.label)} - Coming soon</li>`).join('')}</ul>` : ''}`;
}

// Every "Get started" button goes to the sign-up form, which saves the
// enrollment (email, 18+, price consent) BEFORE Stripe. A bare Stripe payment
// link would skip enrollment, so none is used (Randy, 2026-12-11).
const buyButton = () => `<p><a class="btn" href="#pricing">Get started for $4.99</a></p>
<p class="mut">${esc(config.disclosure)}</p>`;

function home({ stripeConnected, user, ref }) {
  return page('Websites for your business', `
<h1>Your business online, built and hosted for you.</h1>
<p class="mut">${esc(config.businessName)}</p>
${buyButton()}
<div class="card" id="pricing">
  <h2 style="margin-top:0">Membership</h2>
  <p class="price"><b>${esc(config.disclosure)}</b></p>
  ${buyButton()}
  ${stripeConnected ? `
  <h3>Sign up</h3>
  <form method="post" action="/checkout" id="go">
    <label for="email">Email (this is how you sign in)</label>
    <input id="email" name="email" type="email" autocomplete="email" required>${ref ? `<input type="hidden" name="ref" value="${esc(ref)}"><p class="mut small">A member referred you.</p>` : ''}
    <label class="check"><input type="checkbox" name="adult" value="yes" id="adult" required> <span>I am 18 or older.</span></label>
    <label class="check"><input type="checkbox" name="agree" value="yes" id="agree" required> <span>I agree: ${esc(config.disclosure)} See the <a href="${config.links.terms}">Terms</a>, <a href="${config.links.refund}">Refund and cancellation policy</a> and <a href="${config.links.privacy}">Privacy policy</a>.</span></label>
    <p><button id="start" type="submit" disabled>Get Started</button></p>
  </form>
  <script>(()=>{const a=document.getElementById('agree'),o=document.getElementById('adult'),b=document.getElementById('start');const u=()=>{b.disabled=!(a.checked&&o.checked)};a.addEventListener('change',u);o.addEventListener('change',u)})()</script>`
    : '<p class="mut">Email sign-up: <span class="warn">Not connected</span></p>'}
</div>
<div class="card">${featureList()}</div>`, { user });
}

module.exports = { page, home, esc };
