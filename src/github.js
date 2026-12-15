// GitHub: item 30 (members export their site's code to their own GitHub) and
// item 98 (every published site saved to the owner's build-records repo).
const config = require('./config');
const { store } = require('./store');
const { oracle } = require('./oracle');
const render = require('./render');
const templates = require('./templates');

const API = () => (process.env.GITHUB_API_URL || 'https://api.github.com').replace(/\/$/, '');
const RECORDS_REPO = () => process.env.BUILD_RECORDS_REPO || ''; // e.g. Randymanrammer/ios-build-records

async function gh(token, method, path, body) {
  const r = await fetch(API() + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'instant-online-success', ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30000),
  });
  const j = r.status === 204 ? {} : await r.json().catch(() => ({}));
  if (!r.ok && !(method === 'GET' && r.status === 404)) throw Object.assign(new Error(`GitHub ${r.status}: ${j.message || ''}`.trim()), { status: r.status });
  return { status: r.status, body: j };
}

// Static copy of a published site: one index.html per page + assets.
async function exportFiles(site, doc) {
  const template = await templates.getTemplate(doc.template);
  const files = [];
  const ids = new Set();
  JSON.stringify(doc).replace(/\/a\/([A-Za-z0-9_-]{4,40})/g, (_, id) => ids.add(id));
  for (const p of doc.pages) {
    const html = render.renderPage(site, doc, p, { base: '/', template, canonicalBase: '' });
    files.push({ path: p.slug ? `${p.slug}/index.html` : 'index.html', content: Buffer.from(html) });
  }
  for (const id of ids) {
    const a = await store.get('assets', id);
    if (a) files.push({ path: `a/${id}`, content: Buffer.from(a.data, 'base64') });
  }
  files.push({ path: 'README.md', content: Buffer.from(`# ${site.details?.businessName || site.slug}\n\nExported from ${config.brand}. Static HTML: open index.html or host on any static host.\n`) });
  return files;
}

// "Download my site": the same static copy as a ZIP, ready for any host, plus
// PWA files (manifest, offline service worker, icon), sitemap.xml, robots.txt and 404.html.
// Forms keep sending to the member's hosted address so leads still reach their dashboard.
async function exportZip(site, doc) {
  const template = await templates.getTemplate(doc.template);
  const live = site.published ? (process.env.SUBDOMAINS_LIVE === 'yes' ? `https://${site.slug}.${config.domain}/` : `${config.baseUrl}/s/${site.slug}/`) : '';
  const name = site.details?.businessName || site.slug;
  const colors = render.themeColors(template, doc.theme).light;
  const pages = doc.pages.map((p) => p.slug);
  const head = `<link rel="manifest" href="/manifest.webmanifest"><meta name="theme-color" content="${colors.acc}"><link rel="icon" href="/icon.svg" type="image/svg+xml">`;
  const tail = `<script>document.querySelectorAll('input[name=ts]').forEach(function(i){i.value=Date.now()});if('serviceWorker'in navigator)navigator.serviceWorker.register('/sw.js').catch(function(){});</script>`;
  const fix = (html) => html.replace('</head>', head + '</head>').replace('</body>', tail + '</body>')
    .replace(/action="\/f"/g, `action="${live ? live + 'f' : '/f'}"`);
  const files = (await exportFiles(site, doc)).map((f) => (f.path.endsWith('.html') ? { ...f, content: Buffer.from(fix(f.content.toString())) } : f));
  const opts = { base: '/', template, canonicalBase: '' };
  files.push({ path: '404.html', content: Buffer.from(fix(render.notFoundPage(site, doc, opts))) });
  if (doc.pages.some((p) => p.sections.some((x) => x.type === 'form'))) files.push({ path: 'privacy/index.html', content: Buffer.from(fix(render.privacyPage(site, doc, opts))) });
  const letter = String(name).trim().charAt(0).toUpperCase().replace(/[^A-Z0-9]/, '') || 'S';
  files.push({ path: 'icon.svg', content: Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="${colors.acc}"/><text x="256" y="340" font-family="system-ui,sans-serif" font-size="260" font-weight="700" text-anchor="middle" fill="${colors.accfg}">${letter}</text></svg>`) });
  files.push({ path: 'manifest.webmanifest', content: Buffer.from(JSON.stringify({
    name, short_name: String(name).slice(0, 12), start_url: '/', scope: '/', display: 'standalone',
    background_color: colors.bg, theme_color: colors.acc,
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any maskable' }],
  }, null, 1)) });
  const cacheList = ['/', ...pages.filter(Boolean).map((x) => `/${x}/`), '/404.html', '/icon.svg', '/manifest.webmanifest'];
  files.push({ path: 'sw.js', content: Buffer.from(`// Offline copy of this site (keeps working with no signal).
const C='site-v${Date.now()}';const PAGES=${JSON.stringify(cacheList)};
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(PAGES)).then(()=>self.skipWaiting()))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;
e.respondWith(fetch(e.request).then(r=>{const k=r.clone();caches.open(C).then(c=>c.put(e.request,k));return r}).catch(()=>caches.match(e.request).then(r=>r||caches.match('/404.html'))))});
`) });
  const siteUrl = live || 'https://YOUR-DOMAIN/';
  files.push({ path: 'robots.txt', content: Buffer.from(`User-agent: *\nAllow: /\nSitemap: ${siteUrl}sitemap.xml\n`) });
  files.push({ path: 'sitemap.xml', content: Buffer.from(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${doc.pages.filter((p) => (p.meta?.robots || 'index').startsWith('index')).map((p) => `<url><loc>${siteUrl}${p.slug ? p.slug + '/' : ''}</loc></url>`).join('\n')}\n</urlset>\n`) });
  const readme = files.find((f) => f.path === 'README.md');
  readme.content = Buffer.from(`# ${name}

Downloaded from ${config.brand}. This is your site as plain HTML: you own these files.

- Open index.html to look at it, or upload this whole folder to any web host.
- It installs like an app on phones (manifest.webmanifest + sw.js) and keeps working offline.
- ${live ? `Contact forms still send to ${live}f, so new leads keep showing up in your dashboard while your membership is active.` : 'Publish your site first if you want the contact forms to send leads to your dashboard.'}
- If you host it on your own domain, change YOUR-DOMAIN in sitemap.xml and robots.txt${live ? ' (they point to your current address now)' : ''}.
`);
  return require('./zip').zip(files);
}

async function putFiles(token, repo, files, message) {
  for (const f of files) {
    const path = `/repos/${repo}/contents/${f.path.split('/').map(encodeURIComponent).join('/')}`;
    const cur = await gh(token, 'GET', path);
    await gh(token, 'PUT', path, { message, content: f.content.toString('base64'), ...(cur.status === 200 && cur.body.sha ? { sha: cur.body.sha } : {}) });
  }
}

// Item 30 - member export to their own GitHub (their token, sealed at rest).
async function exportToMember(member, site, repoName) {
  if (!member.githubTokenBox) throw Object.assign(new Error('Connect your GitHub first.'), { status: 400 });
  const token = require('./secretbox').open(member.githubTokenBox);
  const me = await gh(token, 'GET', '/user');
  if (me.status !== 200) throw Object.assign(new Error('Your GitHub token did not work. Connect it again.'), { status: 400 });
  const name = String(repoName || site.slug).replace(/[^A-Za-z0-9._-]/g, '-').slice(0, 90);
  const repo = `${me.body.login}/${name}`;
  const exists = await gh(token, 'GET', `/repos/${repo}`);
  if (exists.status === 404) await gh(token, 'POST', '/user/repos', { name, private: true, description: `Website: ${site.details?.businessName || site.slug}` });
  const doc = site.publishedDoc || site.doc;
  await putFiles(token, repo, await exportFiles(site, doc), `Export from ${config.brand}`);
  await oracle(member.email, 'site.exported.github', { site: site.id, repo });
  return repo;
}

// Item 98 - owner's build-records repo (GITHUB_TOKEN + BUILD_RECORDS_REPO).
async function recordBuild(site, doc) {
  const token = config.secret('GITHUB_TOKEN');
  if (!token || !RECORDS_REPO()) return { skipped: 'not connected' };
  const day = new Date().toISOString().slice(0, 10);
  const files = (await exportFiles(site, doc)).filter((f) => !f.path.startsWith('a/')).map((f) => ({ ...f, path: `sites/${site.slug}/${f.path}` }));
  files.push({ path: `sites/${site.slug}/site.json`, content: Buffer.from(JSON.stringify({ site: site.id, slug: site.slug, publishedAt: new Date().toISOString(), doc }, null, 1)) });
  await putFiles(token, RECORDS_REPO(), files, `Publish ${site.slug} ${day}`);
  await oracle('system', 'buildrecord.saved', { site: site.id, repo: RECORDS_REPO() });
  return { saved: true };
}

module.exports = { exportZip, exportFiles, exportToMember, recordBuild, RECORDS_REPO };
