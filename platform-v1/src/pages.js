// Server-rendered pages. No reviews, testimonials or customer counts anywhere.
const config = require('./config');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const CSS = `*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,sans-serif;color:#1b2333;background:#f6f7fb}
header,footer{background:#132042;color:#fff;padding:14px 20px}header a,footer a{color:#cfe0ff;margin-right:14px}
main{max-width:960px;margin:0 auto;padding:24px 18px}h1{line-height:1.2}.card{background:#fff;border-radius:10px;padding:18px;margin:14px 0;box-shadow:0 1px 3px #0002}
.price{font-weight:700;background:#fff8dc;border-left:4px solid #e0a800;padding:12px}button,.btn{background:#1f5eff;color:#fff;border:0;border-radius:8px;padding:10px 16px;font-size:16px;cursor:pointer;text-decoration:none;display:inline-block}
button:disabled{background:#9aa5bd;cursor:not-allowed}input,textarea,select{width:100%;padding:9px;border:1px solid #c5cbd8;border-radius:8px;font-size:16px;margin:4px 0 10px}
label.chk{display:flex;gap:8px;align-items:flex-start}label.chk input{width:auto;margin-top:5px}table{width:100%;border-collapse:collapse}td,th{padding:6px;border-bottom:1px solid #e3e6ee;text-align:left;font-size:14px;vertical-align:top}
.muted{color:#667}.bad{color:#b00020}.good{color:#0a7a2f}small{color:#667}`;

function layout(title, body, { user, owner } = {}) {
  return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><style>${CSS}</style>
<script>async function api(u,b,m){const r=await fetch(u,{method:m||(b?'POST':'GET'),headers:{'Content-Type':'application/json'},body:b?JSON.stringify(b):undefined});let j={};try{j=await r.json()}catch{}j._status=r.status;return j}</script></head><body>
<header><strong>Instant Online Success</strong> &nbsp; <a href="/">Home</a>${user ? '<a href="/dashboard">Dashboard</a>' : '<a href="/get-started">Get started</a><a href="/login">Log in</a>'}${owner ? '<a href="/owner">Owner</a><a href="/owner/bots">Bots</a>' : ''}${user ? '<a href="#" onclick="fetch(\'/auth/logout\',{method:\'POST\',headers:{\'Content-Type\':\'application/json\'}}).then(()=>location=\'/\')">Log out</a>' : ''}</header>
<main>${body}</main>
<footer>${esc(config.entity)} &middot; <a href="mailto:${config.OWNER_EMAIL}">${config.OWNER_EMAIL}</a> &middot; <a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/refunds">Refunds &amp; cancellation</a></footer>
</body></html>`;
}

const home = (ctx) => layout('Instant Online Success - AI website builder and hosting', `
<h1>Instant Online Success - AI website builder and hosting for small businesses.</h1>
<div class="card"><p>Describe your business, pick a template, and get a mobile-ready website you can edit and publish. Up to 3 sites per membership.</p>
<p class="price">${esc(config.PRICE_TEXT)}</p><a class="btn" href="/get-started">Get started</a></div>`, ctx);

const getStarted = (ctx) => layout('Get started - Instant Online Success', `
<h1>Get started</h1><div class="card">
<label>Email<input id="em" type="email" autocomplete="email" required></label>
<p class="price">${esc(config.PRICE_TEXT)}</p>
<label class="chk"><input type="checkbox" id="agree"> I agree to the price and <a href="/terms" target="_blank">Terms</a></label>
<label class="chk"><input type="checkbox" id="age"> I am 18 or older</label>
<button id="go" disabled>Continue to payment</button> <span id="msg" class="bad"></span>
<p><small>You'll pay on Stripe's secure page. Cancel anytime online: Dashboard &gt; Membership &gt; Cancel membership.</small></p></div>
<script>
const em=document.getElementById('em'),a=document.getElementById('agree'),g=document.getElementById('age'),b=document.getElementById('go');
const ok=()=>{b.disabled=!(a.checked&&g.checked&&/^[^\\s@]+@[^\\s@]+\\.[a-z]{2,}$/i.test(em.value.trim()))};[em,a,g].forEach(x=>x.addEventListener('input',ok));[a,g].forEach(x=>x.addEventListener('change',ok));
b.onclick=async()=>{const r=await api('/api/signup',{email:em.value.trim(),agree:a.checked,age18:g.checked});if(!r.ok){document.getElementById('msg').textContent=r.error||'Something went wrong';return}location=r.url};
</script>`, ctx);

const login = (ctx) => layout('Log in - Instant Online Success', `
<h1>Log in</h1><div class="card">
<label>Email<input id="em" type="email" autocomplete="email"></label><button id="send">Email me a code</button>
<div id="step2" style="display:none;margin-top:14px"><label>6-digit code<input id="code" inputmode="numeric" maxlength="6"></label><button id="ver">Log in</button></div>
<p id="msg"></p></div>
<script>
const m=document.getElementById('msg');
document.getElementById('send').onclick=async()=>{m.textContent='Sending...';const r=await api('/auth/email/request-code',{email:em.value.trim()});
m.textContent=r.ok?'Check your email for the code (10 minutes).':(r.error+(r.missing?' ('+[].concat(r.missing).join(', ')+')':''));if(r.ok)step2.style.display='block'};
document.getElementById('ver').onclick=async()=>{const r=await api('/auth/email/verify',{email:em.value.trim(),code:code.value.trim()});
if(r.ok)location=r.owner?'/owner':'/dashboard';else m.textContent=r.error};
</script>`, ctx);

const dashboard = (ctx) => layout('Dashboard - Instant Online Success', `
<h1>Your dashboard</h1><p class="muted">Logged in as ${esc(ctx.user)}</p>
<div class="card"><h2>Membership</h2><div id="mem">Loading...</div></div>
<div class="card"><h2>My sites (up to 3)</h2><div id="sites">Loading...</div></div>
<div class="card"><h2>Builder</h2>
<label>Site name (letters, numbers, dashes)<input id="sn" maxlength="40"></label>
<label>Describe your business<textarea id="biz" rows="5" maxlength="4000"></textarea></label>
<label>Template<select id="tpl"><option value="classic">Classic</option><option value="bold">Bold</option><option value="warm">Warm</option><option value="modern">Modern</option></select></label>
<button id="build">Build</button> <span id="bmsg"></span>
<p><small>The AI never makes up reviews, licenses, addresses, phone numbers or staff. Fill in every "[Add your real ...]" yourself. 10 builds per hour.</small></p></div>
<div class="card"><h2>Private notes</h2><p><small>Encrypted with AES-256-GCM.</small></p><textarea id="notes" rows="4"></textarea><button id="sv">Save notes</button> <span id="nmsg"></span></div>
<div class="card"><h2>Help</h2><p id="intro" class="muted">I'm an AI assistant for Instant Online Success.</p><div id="chat"></div>
<input id="q" placeholder="Ask how to build, publish, pay or cancel"><button id="ask">Ask</button></div>
<script>
const $=(i)=>document.getElementById(i),E=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function load(){const r=await api('/websites/status');
$('sites').innerHTML=(r.sites||[]).length?'<table><tr><th>Site</th><th>Status</th><th>Readiness</th><th></th></tr>'+r.sites.map(s=>'<tr><td><a href="/s/'+E(s.id)+'" target="_blank">/s/'+E(s.id)+'</a>'+(s.paused?' <b class=bad>(paused by owner)</b>':'')+'</td><td>'+E(s.status||'not checked yet')+(s.responseMs!=null?' ('+s.responseMs+'ms)':'')+'<br><small>'+E(s.lastChecked||'')+'</small></td><td>'+(s.readiness!=null?'Readiness score '+s.readiness+'/10':'-')+((s.problems||[]).length?'<ul>'+s.problems.map(p=>'<li>'+E(p.label)+': '+E(p.fix)+'</li>').join('')+'</ul>':'')+'</td><td><button onclick="edit(\\''+E(s.id)+'\\')">Edit</button> <button onclick="check(\\''+E(s.id)+'\\')">Check now</button></td></tr>').join('')+'</table>':'No sites yet. Use the Builder below.';
const m=r.membership||{};$('mem').innerHTML=(m.active?'<p class=good>Membership is on.</p>':'<p class=bad>Membership is not active yet. <a href="/get-started">Get started</a></p>')+'<p class="price">'+E(r.priceText)+'</p><button id="cx">Cancel membership</button> <button id="card">Update card</button>';
$('cx').onclick=$('card').onclick=async()=>{const p=await api('/api/membership/portal',{});location=p.url};
const n=await api('/api/notes');$('notes').value=n.ok?n.notes:'';if(!n.ok){$('notes').disabled=true;$('notes').placeholder=n.error;$('sv').disabled=true}}
async function edit(id){$('sn').value=id;$('biz').focus()}
async function check(id){await api('/websites/track',{site:id});load()}
$('build').onclick=async()=>{$('bmsg').textContent='Building... (up to a minute)';$('build').disabled=true;const r=await api('/api/sites/build',{name:$('sn').value,business:$('biz').value,template:$('tpl').value});$('build').disabled=false;
$('bmsg').innerHTML=r.ok?'Built! <a target=_blank href="/s/'+E(r.site)+'">Open /s/'+E(r.site)+'</a> - '+E(r.readiness):'<span class=bad>'+E(r.error)+(r.missing?' ('+E(r.missing)+')':'')+'</span>';load()};
$('sv').onclick=async()=>{const r=await api('/api/notes',{notes:$('notes').value});$('nmsg').textContent=r.ok?'Saved':r.error};
$('ask').onclick=async()=>{const q=$('q').value;$('q').value='';const r=await api('/api/support/chat',{question:q});$('chat').innerHTML+='<p><b>You:</b> '+E(q)+'</p><p><b>AI assistant:</b> '+E(r.answer||r.error)+'</p>'};
load();
</script>`, ctx);

const owner = (ctx) => layout('Owner - Instant Online Success', `
<h1>Owner</h1><div id="o">Loading...</div>
<script>
const E=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function load(){const r=await api('/api/owner/overview');if(!r.ok){o.textContent=r.error;return}
o.innerHTML='<div class=card><h2>Approval queue</h2>'+(r.queue.length?r.queue.map(q=>'<p><b>'+E(q.title)+'</b><br><small>'+E(q.reason)+'</small><br><button onclick="dec(\\''+q.id+'\\',\\'approve\\')">Approve</button> <button onclick="dec(\\''+q.id+'\\',\\'dismiss\\')">Dismiss</button></p>').join(''):'Nothing waiting.')+'</div>'
+'<div class=card><h2>Missing secrets</h2>'+(r.missingSecrets.length?'<p class=bad>'+r.missingSecrets.map(E).join(', ')+'</p>':'<p class=good>None</p>')+'<p><a href="/platform/summary" target=_blank>/platform/summary</a> &middot; <a href="/owner/bots">Bots</a></p></div>'
+'<div class=card><h2>Members</h2><table><tr><th>Email</th><th>Active</th><th>Source</th><th></th></tr>'+r.members.map(m=>'<tr><td>'+E(m.email)+'</td><td>'+(m.active?'yes':'no')+'</td><td>'+E(m.activeSource||'')+'</td><td>'+(m.active?'':'<button onclick="mark(\\''+E(m.email)+'\\')">Mark active</button>')+'</td></tr>').join('')+'</table>'
+'<p><small>Paid by link before the webhook was connected? Enter their email:</small><input id=me><button onclick="mark(me.value)">Mark active</button></p></div>'
+'<div class=card><h2>Sites</h2><table><tr><th>Site</th><th>Owner</th><th>Status</th><th>Readiness</th></tr>'+r.sites.map(s=>'<tr><td><a target=_blank href="/s/'+E(s.id)+'">'+E(s.id)+'</a>'+(s.paused?' (paused)':'')+'</td><td>'+E(s.ownerEmail)+'</td><td>'+E(s.status||'-')+' '+(s.responseMs??'')+'</td><td>'+(s.readiness??'-')+'/10</td></tr>').join('')+'</table></div>'
+'<div class=card><h2>Retention</h2><p><small>'+E(r.formula)+'</small></p><table><tr><th>Email</th><th>Score</th><th>Last login</th></tr>'+r.retention.map(x=>'<tr><td>'+E(x.email)+'</td><td>'+x.score+'</td><td>'+E(x.lastLogin||'-')+'</td></tr>').join('')+'</table></div>'}
async function mark(e){const r=await api('/api/owner/mark-active',{email:e});alert(r.ok?'Marked active':r.error);load()}
async function dec(id,d){const r=await api('/api/owner/queue/'+id,{decision:d});alert(r.ok?'Done':r.error);load()}
load();
</script>`, ctx);

const ownerBots = (ctx) => layout('Bots - Instant Online Success', `
<h1>Bots</h1><div class=card id=b>Loading...</div><div class=card><h2>Oracle log (latest 50)</h2><div id=lg></div></div>
<script>
const E=(s)=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
async function load(){const r=await api('/api/owner/bots');
b.innerHTML='<table><tr><th>Bot</th><th>Runs</th><th>On</th><th>Last run</th><th>Last result</th><th></th></tr>'+r.bots.map(x=>'<tr><td>'+E(x.name)+'</td><td>'+x.set+'</td><td><input type=checkbox '+(x.enabled?'checked':'')+' onchange="tog(\\''+x.bot+'\\',this.checked)"></td><td>'+E(x.lastRun||'never')+'</td><td class="'+(x.lastResult==='failed'?'bad':'')+'">'+E(x.lastResult||'-')+'<br><small>'+E(x.lastDetails)+'</small></td><td><button onclick="run(\\''+x.bot+'\\',this)">Run now</button></td></tr>').join('')+'</table>';
lg.innerHTML='<table>'+r.log.map(l=>'<tr><td>'+E(l.time)+'</td><td>'+E(l.bot)+'</td><td>'+E(l.result)+'</td><td><small>'+E(l.details)+'</small></td></tr>').join('')+'</table>'}
async function tog(bot,on){await api('/api/owner/bots/'+bot,{enabled:on})}
async function run(bot,btn){btn.disabled=true;btn.textContent='Running...';await api('/api/owner/bots/'+bot+'/run',{});load()}
load();
</script>`, ctx);

const legal = {
  privacy: (ctx) => layout('Privacy - Instant Online Success', `<h1>Privacy policy</h1><div class=card>
<p>${esc(config.entity)} collects your email address, the website content you create, login and usage records (to show your dashboard and keep your account safe), and payment status from Stripe. We never see or store your full card number; Stripe handles payment.</p>
<p>We use Google Cloud to host the service and store records, Stripe for payments, Resend to send email, and Google Gemini to generate website drafts from the text you enter.</p>
<p>We don't sell your information. Marketing emails include an unsubscribe link. To see, correct or delete your information, email <a href="mailto:${config.OWNER_EMAIL}">${config.OWNER_EMAIL}</a>.</p></div>`, ctx),
  terms: (ctx) => layout('Terms - Instant Online Success', `<h1>Terms of service</h1><div class=card>
<p class="price">${esc(config.PRICE_TEXT)}</p>
<p>You must be 18 or older. You're responsible for the content of your sites: it must be truthful and legal, with no fake reviews, made-up licenses or earnings promises. We may pause a site that breaks these rules after the owner reviews it.</p>
<p>AI-written drafts may contain mistakes; check everything before you publish. We don't promise any business results.</p>
<p>Cancel anytime online: Dashboard &gt; Membership &gt; Cancel membership. Questions: <a href="mailto:${config.OWNER_EMAIL}">${config.OWNER_EMAIL}</a>. Provided by ${esc(config.entity)}.</p></div>`, ctx),
  refunds: (ctx) => layout('Refunds and cancellation - Instant Online Success', `<h1>Refunds and cancellation</h1><div class=card>
<p class="price">${esc(config.PRICE_TEXT)}</p>
<p>Cancel anytime online: Dashboard &gt; Membership &gt; Cancel membership. If you cancel during the first 30 days, you won't be charged the $100.00 monthly price. After cancelling, membership stays on until the end of the period you paid for. Your sites stay saved.</p>
<p>Refund requests are reviewed by a person: email <a href="mailto:${config.OWNER_EMAIL}">${config.OWNER_EMAIL}</a>.</p></div>`, ctx),
};

module.exports = { layout, home, getStarted, login, dashboard, owner, ownerBots, legal, esc };
