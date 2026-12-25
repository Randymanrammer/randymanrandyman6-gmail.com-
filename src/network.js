// Network sites: the owner's own niche sites, each with a store of digital products.
// They run inside this one site (no new Cloud project, no new database).
//   - 10 starter sites are created switched OFF. Only the owner turns one on.
//   - A product can be bought only when it has a real price AND a delivery link.
//     Anything not ready shows "Coming soon" (no fake products for sale).
//   - Every site and product passes the content check before it goes live.
//   - Orders are paid ONLY from the signature-checked Stripe webhook.
//     Money in only: no refunds or payouts run from here.
const crypto = require('crypto');
const config = require('./config');
const { store } = require('./store');
const { oracle } = require('./oracle');
const { BANNED } = require('./governor');

// Niches come from the "100 legitimate ways to make money with digital products" doc.
const STARTERS = [
  { slug: 'budget-builder', name: 'Budget Builder', niche: 'Money planners', tagline: 'Printable planners for bills, budgets and savings goals.',
    products: [['Monthly budget planner', 'Printable PDF and spreadsheet for tracking bills and spending.', 900], ['Start-an-LLC checklist', 'Step-by-step checklist for setting up a small business.', 700], ['Savings goal tracker', 'Spreadsheet that tracks progress toward a savings goal.', 500]] },
  { slug: 'business-forms-hub', name: 'Business Forms Hub', niche: 'Small business paperwork', tagline: 'Ready-to-use forms for small businesses.',
    products: [['Invoice and estimate pack', 'Editable invoice, estimate and receipt templates.', 1200], ['Business toolkit', 'Checklists and forms for running a small business.', 1900], ['Business card templates', 'Print-ready business card designs.', 800]] },
  { slug: 'beat-vault', name: 'Beat Vault', niche: 'Beats and loops', tagline: 'Original beats and loops, licensed for your projects.',
    products: [['Beat pack, volume 1', 'Original beats with a lease license.', 2500], ['Loop and sample pack', 'Loops and samples for music producers.', 1500], ['Producer membership kit', 'Starter pack for the monthly producer club.', 1000]] },
  { slug: 'clip-studio', name: 'Clip Studio', niche: 'Stock video and editing templates', tagline: 'Video clips and editing templates for creators.',
    products: [['Local stock video pack', 'Original city and nature clips for your videos.', 2000], ['Reel and short templates', 'Editing templates for reels and shorts.', 1500], ['YouTube channel kit', 'Banner, thumbnail and intro templates.', 1800]] },
  { slug: 'local-leads-pro', name: 'Local Leads Pro', niche: 'Lead generation for trades', tagline: 'Marketing kits for local service businesses.',
    products: [['Ad copy pack for trades', 'Ready-to-edit ad text for roofing, HVAC and lawn care.', 1900], ['30-day social media plan', 'A month of post ideas for a local business.', 1200], ['Quote request form kit', 'Website form templates for collecting quote requests.', 900]] },
  { slug: 'classroom-kits', name: 'Classroom Kits', niche: 'Teacher worksheets', tagline: 'Printable worksheets sorted by grade and subject.',
    products: [['Grade 3 math worksheets', 'Printable math practice pages.', 600], ['Licensing test study guide', 'Study guide outline for a state licensing test.', 1500], ['Monthly learning pack', 'A month of kids\' learning activities.', 800]] },
  { slug: 'kitchen-plans', name: 'Kitchen Plans', niche: 'Meal planners and recipes', tagline: 'Meal planners, grocery lists and recipe cards.',
    products: [['Weekly meal planner', 'Printable meal plan with grocery list.', 500], ['Recipe card set', 'Printable recipe cards for one cuisine.', 700], ['Meal plan bundle', 'Four weeks of meal planning pages.', 1200]] },
  { slug: 'prompt-shop', name: 'Prompt Shop', niche: 'AI prompt packs', tagline: 'AI prompt packs for everyday business tasks.',
    products: [['Realtor prompt pack', 'AI prompts for listings and client emails.', 900], ['AI image background pack', 'AI-made backgrounds, labeled as AI.', 700], ['Content calendar template', 'A 30-day content calendar to fill in.', 800]] },
  { slug: 'party-printables', name: 'Party Printables', niche: 'Events and weddings', tagline: 'Printable invitations, signs and activity pages.',
    products: [['Wedding printables set', 'Invitations, seating chart and signs.', 1500], ['Kids\' activity book', 'Printable coloring and activity pages.', 600], ['Birthday party pack', 'Invitations, banner and thank-you cards.', 900]] },
  { slug: 'site-starter', name: 'Site Starter', niche: 'Website templates and brand kits', tagline: 'Website templates and brand kits for small businesses.',
    products: [['One-page website template', 'A landing page template to edit and publish.', 2500], ['Brand kit', 'Logo layout, colors and fonts guide.', 1900], ['Google Business Profile checklist', 'Steps to set up a Google Business Profile.', 700]] },
];

// Words a network store must never use: income promises and hype (FTC), plus the Governor's banned lists.
const PROMISES = /(^|[^a-z0-9])(make money fast|earn \$|guaranteed (income|results|profit|sales)|passive income guaranteed|get rich|quit your job|six figures|financial freedom guaranteed|risk[- ]free)(?=$|[^a-z0-9])/i;
const FAKE = /(^|[^a-z0-9])(as seen on|best seller|bestselling|#1|number one|only \d+ left|limited time only|act now)(?=$|[^a-z0-9])/i;

function textCheck(text) {
  const issues = [];
  const t = String(text || '');
  for (const [cat, re] of Object.entries(BANNED)) { const m = t.match(re); if (m) issues.push(`Not allowed (${cat}): "${m[2]}"`); }
  const p = t.match(PROMISES); if (p) issues.push(`Income or results promise: "${p[2]}"`);
  const f = t.match(FAKE); if (f) issues.push(`Unproven claim or pressure wording: "${f[2]}"`);
  return issues;
}

const productReady = (p) => Number.isInteger(p.priceCents) && p.priceCents >= 100 && p.priceCents <= 100000 && /^https:\/\//.test(p.deliveryUrl || '');
const money = (c) => '$' + (c / 100).toFixed(2);

function siteIssues(site) {
  const all = [site.name, site.tagline, site.niche, site.refundPolicy, ...site.products.flatMap((p) => [p.title, p.description])].join('\n');
  const issues = textCheck(all);
  if (!site.products.some(productReady)) issues.push('At least one product needs a price and a delivery link before the site can go live.');
  if (!String(site.refundPolicy || '').trim()) issues.push('Write the refund policy for this store (shown before checkout).');
  if (site.gaId && !/^G-[A-Z0-9]{4,12}$/.test(site.gaId)) issues.push('Google Analytics ID must look like G-XXXXXXX.');
  return issues;
}

// Creates any of the 10 starter sites that don't exist yet. Never overwrites or deletes.
async function seed() {
  const now = new Date().toISOString();
  let made = 0;
  for (const s of STARTERS) {
    const products = s.products.map(([title, description, priceCents], i) => ({ id: `${s.slug}-${i + 1}`, title, description, priceCents, deliveryUrl: '' }));
    if (await store.claim('network_sites', s.slug, { slug: s.slug, name: s.name, niche: s.niche, tagline: s.tagline, products, live: false, gaId: '', refundPolicy: '', createdAt: now })) made++;
  }
  if (made) await oracle('system', 'network.seeded', { made });
  return made;
}

async function list() {
  await seed();
  const rows = await store.all('network_sites');
  const order = STARTERS.map((s) => s.slug);
  return rows.sort((a, b) => (order.indexOf(a.slug) + 1 || 99) - (order.indexOf(b.slug) + 1 || 99));
}
const get = (slug) => (/^[a-z0-9-]{2,40}$/.test(String(slug)) ? store.get('network_sites', String(slug)) : null);

// Owner only (checked by the route). Turning ON requires a clean content check.
async function setLive(slug, live, actor) {
  const site = await get(slug);
  if (!site) return { ok: false, issues: ['Site not found.'] };
  if (live) {
    const issues = siteIssues(site);
    if (issues.length) { await oracle(actor, 'network.live.refused', { site: slug, issues }); return { ok: false, issues }; }
  }
  await store.update('network_sites', slug, { live: !!live, liveChangedAt: new Date().toISOString() });
  await oracle(actor, live ? 'network.live.on' : 'network.live.off', { site: slug });
  return { ok: true, issues: [] };
}

// Owner edits. Text is checked; a site that fails is switched off rather than left live.
async function saveSite(slug, form, actor) {
  const site = await get(slug);
  if (!site) return { ok: false, issues: ['Site not found.'] };
  const clip = (v, n) => String(v ?? '').trim().slice(0, n);
  const patch = {
    name: clip(form.name, 60) || site.name,
    tagline: clip(form.tagline, 160),
    gaId: clip(form.gaId, 20).toUpperCase(),
    refundPolicy: clip(form.refundPolicy, 400),
    products: site.products.map((p) => {
      const price = form[`price_${p.id}`];
      const url = clip(form[`url_${p.id}`], 500);
      return {
        ...p,
        title: clip(form[`title_${p.id}`], 80) || p.title,
        description: clip(form[`desc_${p.id}`], 400),
        priceCents: price === undefined || price === '' ? p.priceCents : Math.round(Number(price) * 100),
        deliveryUrl: url && !/^https:\/\//.test(url) ? p.deliveryUrl : url,
      };
    }),
  };
  const next = { ...site, ...patch };
  const issues = siteIssues(next).filter((i) => !i.startsWith('At least one product') && !i.startsWith('Write the refund'));
  if (issues.length) patch.live = false;
  await store.update('network_sites', slug, patch);
  await oracle(actor, 'network.site.saved', { site: slug, issues: issues.length, switchedOff: issues.length > 0 && site.live });
  return { ok: !issues.length, issues };
}

// AI writes product descriptions as a DRAFT. A person reviews it before saving.
async function aiDraft(slug) {
  const site = await get(slug);
  if (!site) return { ok: false, reason: 'Site not found.' };
  const r = await require('./ai').text({
    task: 'network.descriptions', json: true,
    system: 'You write short, honest product descriptions for digital downloads. No income, earnings or results promises. No hype, no urgency, no awards.',
    prompt: `Store: ${site.name} (${site.niche}). For each product, write one plain description under 30 words that says what the buyer gets. Return JSON {"<id>":"<description>"}.\n` + site.products.map((p) => `${p.id}: ${p.title}`).join('\n'),
  });
  if (!r.ok) return r;
  const out = {};
  for (const p of site.products) { const d = String(r.data?.[p.id] || '').slice(0, 400); if (d && !textCheck(d).length) out[p.id] = d; }
  return { ok: true, drafts: out };
}

// ---------- Orders ----------
async function startOrder(slug, productId, email) {
  const site = await get(slug);
  const p = site?.products.find((x) => x.id === productId);
  if (!site || !site.live || !p || !productReady(p)) return { ok: false, reason: 'This product is not available.' };
  const billing = require('./billing');
  if (!billing.connected()) return { ok: false, reason: 'Payments: Not connected' };
  const orderId = 'ord_' + crypto.randomBytes(12).toString('base64url');
  const now = new Date().toISOString();
  await store.set('network_orders', orderId, { site: slug, productId: p.id, title: p.title, priceCents: p.priceCents, email: email || '', status: 'open', createdAt: now });
  const session = await billing.stripe().checkout.sessions.create({
    mode: 'payment',
    line_items: [{ quantity: 1, price_data: { currency: 'usd', unit_amount: p.priceCents, product_data: { name: `${site.name}: ${p.title}` } } }],
    ...(email ? { customer_email: email } : {}),
    client_reference_id: orderId,
    metadata: { kind: 'network_order', order: orderId, site: slug, product: p.id },
    success_url: `${config.baseUrl}/n/order/${orderId}?t=${orderToken(orderId)}`,
    cancel_url: `${config.baseUrl}/n/${slug}`,
    custom_text: { submit: { message: `${money(p.priceCents)} one time. Digital download. ${config.noGuarantee}` } },
  });
  await store.update('network_orders', orderId, { sessionId: session.id });
  await oracle('visitor', 'network.order.started', { site: slug, product: p.id, order: orderId });
  return { ok: true, url: session.url };
}

// Called ONLY from the signature-checked webhook (billing.handleEvent).
async function markPaid(session) {
  const id = session.metadata?.order;
  const o = id && await store.get('network_orders', id);
  if (!o || o.status === 'paid') return o ? 'duplicate' : 'unknown';
  if (session.payment_status !== 'paid' || session.amount_total !== o.priceCents || session.currency !== 'usd') {
    await oracle('stripe:checkout', 'network.order.mismatch', { order: id, paid: session.payment_status, amount: session.amount_total });
    return 'mismatch';
  }
  const email = String(session.customer_details?.email || o.email || '').toLowerCase();
  await store.update('network_orders', id, { status: 'paid', paidAt: new Date().toISOString(), email });
  await oracle('stripe:checkout', 'network.order.paid', { order: id, site: o.site, product: o.productId, cents: o.priceCents });
  if (email) {
    const { sendEmail, esc } = require('./email');
    await sendEmail({ to: email, kind: 'receipt', subject: `Your download: ${o.title}`,
      html: `<h2>Thank you for your order.</h2><p>${esc(o.title)}: ${money(o.priceCents)}</p><p><a href="${config.baseUrl}/n/order/${id}?t=${orderToken(id)}">Get your download</a></p><p>Questions: ${esc(config.contactEmail)}</p>` });
  }
  return 'paid';
}

const orderToken = (id) => crypto.createHmac('sha256', config.secret('TOKEN_ENCRYPTION_KEY') || 'not-connected').update('network-order:' + id).digest('base64url').slice(0, 32);
function tokenOk(id, t) {
  if (!config.has('TOKEN_ENCRYPTION_KEY')) return false;
  const a = Buffer.from(String(t || '')), b = Buffer.from(orderToken(id));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// ---------- Analytics ----------
async function countView(slug) {
  const day = new Date().toISOString().slice(0, 10);
  const id = `${slug}_${day}`;
  const cur = (await store.get('network_stats', id)) || { site: slug, day, views: 0 };
  cur.views++;
  await store.set('network_stats', id, cur);
}
async function numbers() {
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
  const out = {};
  for (const s of await store.all('network_stats')) if (s.day >= since) (out[s.site] ||= { views: 0, sales: 0, cents: 0 }).views += s.views;
  for (const o of await store.all('network_orders')) if (o.status === 'paid' && (o.paidAt || '') >= since) { const r = (out[o.site] ||= { views: 0, sales: 0, cents: 0 }); r.sales++; r.cents += o.priceCents; }
  return out;
}

module.exports = { STARTERS, seed, list, get, setLive, saveSite, aiDraft, startOrder, markPaid, orderToken, tokenOk, countView, numbers, textCheck, productReady, siteIssues, money };
