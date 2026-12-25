const config = require('./config');
const { esc } = require('./email');
const features = require('./features');

const CSS = `
:root{--bg:#f7f8fb;--fg:#12151c;--mut:#5d6472;--card:#fff;--line:#e3e6ee;--acc:#0a66c2;--accfg:#fff;--ok:#127a3e;--warn:#9a5b00;--bad:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#0e1015;--fg:#eceef3;--mut:#a2a8b5;--card:#171a21;--line:#2a2f3a;--acc:#4ea1ff;--accfg:#06121f;--ok:#4cc38a;--warn:#f0b45b;--bad:#ff7b72}}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--fg);font:16px/1.6 Inter,system-ui,-apple-system,Segoe UI,Roboto,sans-serif}
.wrap{max-width:860px;margin:auto;padding:16px}
nav{display:flex;gap:6px 18px;align-items:center;flex-wrap:wrap;padding:12px 20px;border-bottom:1px solid var(--line);background:var(--card);position:sticky;top:0;z-index:5}
nav a{text-decoration:none;font-weight:600;font-size:15px}nav a:hover{text-decoration:underline}
nav .brand{font-weight:800;letter-spacing:.02em;margin-right:auto;color:var(--fg);display:flex;align-items:center;gap:9px}nav .brand:before{content:'';width:26px;height:26px;border-radius:8px;background:linear-gradient(135deg,#2f7df6,#7c3aed);flex:none}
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

function page(title, body, { user, flash, wide } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} - ${esc(config.brand)}</title><meta name="description" content="${esc(config.description)}"><style>${CSS}${skinCss(user?.skin)}
footer.site{border-top:1px solid var(--line);margin-top:${wide ? 0 : 30}px;padding:16px;font-size:14px;color:var(--mut);text-align:center}footer.site a{margin:0 6px}
.skip{position:absolute;left:-999px}.skip:focus{left:8px;top:8px;background:var(--card);padding:8px}:focus-visible{outline:3px solid var(--acc);outline-offset:2px}</style></head><body>
<a class="skip" href="#main">Skip to content</a>
<nav aria-label="Main"><a class="brand" href="/">${esc(config.brand)}</a>${user ? `<a href="/dashboard">Dashboard</a><a href="/leads">Leads</a><a href="/billing">Billing</a><a href="/help">Help</a>${user.isOwner ? '<a href="/owner">Owner</a>' : ''}<form method="post" action="/logout" style="margin:0"><button class="sec" style="padding:6px 12px;min-height:0">Sign out</button></form>` : '<a href="/templates">Templates</a><a href="/help">Help</a><a href="/login">Sign in</a>'}</nav>
<main class="wrap${wide ? ' home' : ''}" id="main">${flash ? `<p class="flash" role="status">${esc(flash)}</p>` : ''}${body}</main>
<footer class="site"><a href="${config.links.terms}">Terms</a><a href="${config.links.privacy}">Privacy</a><a href="${config.links.refund}">Refund and cancellation</a><a href="${config.links.cancel}">Cancel my plan</a><a href="/status">Status</a><br>&copy; ${new Date().getUTCFullYear()} ${esc(config.businessName)} · ${config.businessAddress ? esc(config.businessAddress) + ' · ' : ''}<a href="tel:+17025261042">${esc(config.businessPhone)}</a> · <a href="mailto:${esc(config.contactEmail)}">${esc(config.contactEmail)}</a><br>We use one essential sign-in cookie and no tracking cookies.</footer></body></html>`;
}

function featureList() {
  const live = features.filter((f) => features.state(f) === 'live');
  const nc = features.filter((f) => features.state(f) === 'not_connected');
  const soon = features.filter((f) => features.state(f) === 'soon');
  return `${live.length ? `<h2 class="sec-h">Everything included</h2><p class="mut sec-p">One membership. No add-ons to buy for any of these.</p>
<ul class="feat">${live.map((f) => `<li>${esc(f.label)}</li>`).join('')}</ul>` : ''}
${nc.length || soon.length ? `<details class="soon"><summary>Coming soon (${nc.length + soon.length})</summary><ul class="mut">${nc.map((f) => `<li>${esc(f.label)} - Coming soon (being connected)</li>`).join('')}${soon.map((f) => `<li>${esc(f.label)} - Coming soon</li>`).join('')}</ul></details>` : ''}`;
}

// Every "Get started" goes to the enrollment form below - never straight to a
// payment page - so nobody pays without email, date of birth, phone, 18+ and "I agree".
const buyButton = (cls = '') => `<p><a class="btn ${cls}" href="#enroll">Get started for $4.99</a></p>
<p class="mut buynote">${esc(config.buyNote)}</p>`;

const HOME_CSS = `
.wrap.home{max-width:none;padding:0}
.home section{padding:56px 20px}.home .in{max-width:1040px;margin:auto}
.hero{background:radial-gradient(1200px 500px at 80% -10%,#7c3aed55,transparent),linear-gradient(160deg,#0b1730,#12224a 55%,#1b2f6b);color:#fff;padding:72px 20px 80px!important}
.hero .in{display:grid;grid-template-columns:1.15fr .85fr;gap:40px;align-items:center}
.hero h1{font-size:clamp(32px,6vw,54px);font-weight:800;letter-spacing:-.02em;margin:.1em 0 .35em}
.hero .lead{font-size:clamp(17px,2.3vw,20px);color:#d5ddf0;max-width:34em}
.hero .kick{display:inline-block;font-size:13px;font-weight:700;letter-spacing:.08em;color:#b9c8ff;background:#ffffff14;border:1px solid #ffffff2a;padding:5px 12px;border-radius:99px}
.hero .btn{background:#fff;color:#0b1730;font-size:18px;padding:15px 26px;border-radius:12px;box-shadow:0 8px 30px #0006}
.hero .buynote{color:#c4cde3;font-size:15px}
.hero .checks{list-style:none;padding:0;margin:18px 0 0;display:flex;flex-wrap:wrap;gap:8px 20px;color:#e6ebf7;font-weight:600;font-size:15px}
.hero .checks li:before,.feat li:before{content:'\\2713';display:inline-grid;place-items:center;width:20px;height:20px;border-radius:50%;background:#22c55e;color:#fff;font-size:12px;margin-right:8px;font-weight:800}
.mock{background:#fff;border-radius:16px;box-shadow:0 30px 80px #0008;overflow:hidden;color:#12151c}
.mock .bar{display:flex;gap:6px;padding:10px 12px;background:#eef1f7}.mock .bar i{width:10px;height:10px;border-radius:50%;background:#cfd5e2}
.mock .bar span{margin-left:10px;font-size:12px;color:#5d6472;background:#fff;border-radius:6px;padding:1px 10px}
.mock .pg{padding:18px}.mock .pg b{display:block;font-size:20px;margin:6px 0}.mock .ln{height:9px;border-radius:5px;background:#e3e6ee;margin:8px 0}
.mock .row3{display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-top:14px}.mock .row3 i{height:54px;border-radius:9px;background:linear-gradient(135deg,#dbe6ff,#efe5ff)}
.mock .cta{display:inline-block;margin-top:12px;background:#2f7df6;color:#fff;border-radius:8px;padding:6px 12px;font-size:13px;font-weight:700}
.sec-h{font-size:clamp(24px,4vw,34px);letter-spacing:-.01em;margin:0 0 6px;text-align:center}.sec-p{text-align:center;margin:0 auto 28px;max-width:40em}
.steps{display:grid;grid-template-columns:repeat(3,1fr);gap:18px;counter-reset:s}
.steps div{background:var(--card);border:1px solid var(--line);border-radius:16px;padding:22px;counter-increment:s}
.steps div:before{content:counter(s);display:grid;place-items:center;width:38px;height:38px;border-radius:11px;background:linear-gradient(135deg,#2f7df6,#7c3aed);color:#fff;font-weight:800;margin-bottom:10px}
.steps h3{margin:0 0 4px}.steps p{margin:0;color:var(--mut)}
.alt{background:var(--card);border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.feat{list-style:none;padding:0;margin:0;display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:10px}
.feat li{display:flex;align-items:flex-start;background:var(--bg);border:1px solid var(--line);border-radius:12px;padding:12px 14px;font-size:15px}
.feat li:before{flex:none;margin-top:2px}
.soon{margin-top:22px;border:1px solid var(--line);border-radius:12px;padding:12px 16px}.soon summary{cursor:pointer;font-weight:700}
.plan{max-width:680px;margin:auto;background:var(--card);border:2px solid var(--acc);border-radius:20px;padding:28px;box-shadow:0 20px 50px #0a66c21f}
.plan .big{font-size:46px;font-weight:800;letter-spacing:-.02em;line-height:1}.plan .big small{font-size:18px;color:var(--mut);font-weight:600}
.plan .then{font-size:18px;margin:6px 0 16px}
.plan .btn{width:100%;text-align:center;font-size:18px}
.plan h3{margin-top:26px;padding-top:20px;border-top:1px solid var(--line)}
@media (max-width:820px){.hero .in{grid-template-columns:1fr}.mock{display:none}.steps{grid-template-columns:1fr}.home section{padding:40px 16px}.hero{padding:48px 16px 56px!important}.plan{padding:20px}}
`;

function home({ stripeConnected, user, ref }) {
  return page('Websites for your business', `<style>${HOME_CSS}</style>
<section class="hero"><div class="in"><div>
  <span class="kick">${esc(config.businessName)}</span>
  <h1>Your business online, built and hosted for you.</h1>
  <p class="lead">Tell our builder about your business in plain words. Watch your site appear in a live preview, change anything with a tap, and publish it. Hosting included.</p>
  ${buyButton()}
  <ul class="checks"><li>Up to 3 sites</li><li>Hosting included</li><li>Cancel anytime online</li></ul>
</div>
<div class="mock" aria-hidden="true"><div class="bar"><i></i><i></i><i></i><span>your-site.success-domains.com</span></div>
  <div class="pg"><div class="ln" style="width:30%"></div><b>Your Business Name</b><div class="ln" style="width:90%"></div><div class="ln" style="width:70%"></div><span class="cta">Book now</span>
  <div class="row3"><i></i><i></i><i></i></div></div></div>
</div></section>

<section><div class="in">
  <h2 class="sec-h">How it works</h2><p class="mut sec-p">Three steps. No code, no tech skills.</p>
  <div class="steps">
    <div><h3>Join</h3><p>Sign up online with your email. You pay $4.99 today; the monthly plan starts 30 days later.</p></div>
    <div><h3>Build</h3><p>Chat with the builder and see your site in a live preview. Pick a multi-page website or a one-page landing page.</p></div>
    <div><h3>Publish</h3><p>Go live at your-site.success-domains.com or your own domain. We host it for you.</p></div>
  </div>
</div></section>

<section class="alt"><div class="in">${featureList()}</div></section>

<section id="pricing"><div class="in">
  <h2 class="sec-h">Membership</h2><p class="mut sec-p">One simple plan.</p>
  <div class="plan">
  <div class="big">$4.99 <small>today</small></div>
  <p class="then">then $100.00/month starting 30 days later</p>
  <p class="price"><b>${esc(config.disclosure)}</b></p>
  <p><b>${esc(config.hostingNote)}</b></p>
  <p class="small">Refunds: ${esc(config.refundNote)}</p>
  <p class="mut small">${esc(config.noGuarantee)}</p>
  ${buyButton()}
  <h3 id="enroll">Enroll</h3>
  ${stripeConnected ? `
  <form method="post" action="/checkout" id="go">
    <label class="check"><input type="checkbox" name="adult" value="yes" id="adult" required> <span>I am 18 or older. (Members must be 18 or older; we check your date of birth too.)</span></label>
    <label for="email">Email (this is how you sign in)</label>
    <input id="email" name="email" type="email" autocomplete="email" required>
    <label for="dob">Date of birth</label>
    <input id="dob" name="dob" type="date" autocomplete="bday" max="${(() => { const t = new Date(); t.setUTCFullYear(t.getUTCFullYear() - 18); return t.toISOString().slice(0, 10); })()}" required>
    <label for="phone">Phone</label>
    <input id="phone" name="phone" type="tel" autocomplete="tel" inputmode="tel" maxlength="25" required>${ref ? `<input type="hidden" name="ref" value="${esc(ref)}"><p class="mut small">A member referred you.</p>` : ''}
    <p class="mut small">We never ask for your Social Security number, EIN or bank login.</p>
    <label class="check"><input type="checkbox" name="agree" value="yes" id="agree" required> <span>I agree: ${esc(config.disclosure)} ${esc(config.refundNote)} See the <a href="${config.links.terms}">Terms</a>, <a href="${config.links.refund}">Refund and cancellation policy</a> and <a href="${config.links.privacy}">Privacy policy</a>.</span></label>
    <p><button id="start" type="submit" disabled style="width:100%;font-size:18px">Join for $4.99 today</button></p>
    <p class="mut small" id="need">Join turns on after you fill in every field and check both boxes.</p>
  </form>
  <script>(()=>{const $=(i)=>document.getElementById(i),b=$('start'),n=$('need');
const age=(v)=>{const m=/^(\\d{4})-(\\d{2})-(\\d{2})$/.exec(v);if(!m)return -1;const t=new Date(),y=+m[1],mo=+m[2],d=+m[3];let a=t.getFullYear()-y;if(t.getMonth()+1<mo||(t.getMonth()+1===mo&&t.getDate()<d))a--;return a};
const u=()=>{const miss=[];if(!$('email').checkValidity()||!$('email').value)miss.push('email');const a=age($('dob').value);if(a<18||a>120)miss.push(a>=0&&a<18?'18 or older (date of birth)':'date of birth');const p=$('phone').value.replace(/\\D/g,'');if(p.length<10||p.length>15)miss.push('phone');if(!$('adult').checked)miss.push('18+ box');if(!$('agree').checked)miss.push('"I agree" box');b.disabled=miss.length>0;n.textContent=miss.length?'Still needed: '+miss.join(', ')+'.':'Ready. You pay $4.99 today on the next page.'};
['email','dob','phone','adult','agree'].forEach((i)=>{$(i).addEventListener('input',u);$(i).addEventListener('change',u)});u()})()</script>`
    : '<p class="mut">Enrollment and payments: <span class="warn">Not connected</span> (Coming soon). Nothing can be charged until payments are connected.</p><p class="small">When enrollment opens you will need: to be 18 or older (an unchecked "I am 18 or older" box, and we check your date of birth), an email, and a phone number. We never ask for an SSN, EIN or bank login.</p>'}
  </div>
</div></section>`, { user, wide: true });
}

module.exports = { page, home, esc };
