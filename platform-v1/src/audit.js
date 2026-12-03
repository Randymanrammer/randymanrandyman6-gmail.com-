// Quality audit: Randy's SEO + clean-content checks. Score = "Readiness score n/10".
// "[Add your real ...]" placeholders are never flagged.
const decode = (s) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
const pick = (re, html) => { const m = re.exec(html); return m ? decode(m[1]).trim() : ''; };

function visibleText(html) {
  return decode(html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')).replace(/\[Add your real[^\]]*\]/gi, ' ').replace(/\s+/g, ' ').trim();
}

const RULES = [
  { id: 'financial', serious: true, label: 'No financial returns or crypto promises',
    re: /\b(guaranteed (returns?|profits?|income)|(\d+%|double|triple) (returns?|your money)|passive income|crypto(currency)? (profits?|gains|returns)|bitcoin (profits?|gains)|risk[- ]free invest)/i,
    fix: 'Remove promises of investment returns, profits or crypto gains.' },
  { id: 'earnings', serious: true, label: 'No earnings or results promises',
    re: /\b(make|earn) \$?\d[\d,]*(k)?\b|\b(earn|make) (money|cash) (fast|guaranteed|from home)|\bguaranteed (results|success|sales|clients|rankings?)\b|\bget rich\b/i,
    fix: 'Remove earnings or guaranteed-results claims.' },
  { id: 'reviews', serious: true, label: 'No fake reviews or testimonials',
    re: /\b(testimonials?|what (our|my) (customers|clients) say|customer reviews?)\b|[★⭐]{3,}|["“][^"”]{10,200}["”]\s*[—–-]\s*[A-Z][a-z]+ [A-Z]\.?/,
    fix: 'Only show real reviews you can prove. Remove made-up testimonials.' },
  { id: 'ratings', serious: false, label: 'No made-up ratings or customer counts',
    re: /\b[1-5](\.\d)? ?(\/ ?5 )?(stars?|star rating)\b|\b(rated|ranked) #?1\b|\b\d[\d,]*\+? (happy |satisfied )?(customers|clients|businesses) (served|trust|love)/i,
    fix: 'Remove star ratings and customer counts unless they come from a real, linked source.' },
  { id: 'licenses', serious: true, label: 'No made-up licenses',
    re: /\b(licen[cs]e|lic\.?) ?(#|no\.?|number) ?[:]? ?[A-Z0-9-]{3,}/i,
    fix: 'Use "[Add your real license number]" until you add your real license.' },
  { id: 'lorem', serious: false, label: 'No lorem ipsum', re: /lorem ipsum|dolor sit amet/i, fix: 'Replace filler text with real words.' },
  { id: 'phone555', serious: false, label: 'No 555 phone numbers', re: /\(?\b\d{3}\)?[\s.-]?555[\s.-]?\d{4}\b|\b555[\s.-]\d{4}\b/, fix: 'Use your real phone number or "[Add your real phone]".' },
  { id: 'address', serious: false, label: 'No made-up addresses',
    re: /\b(123|1234|12345) (main|elm|oak|maple|fake|any) (st|street|ave|avenue|rd|road)\b|\banytown\b/i,
    fix: 'Use your real address or "[Add your real address]".' },
];

function audit(html) {
  html = String(html || '');
  const title = pick(/<title[^>]*>([\s\S]*?)<\/title>/i, html);
  const desc = pick(/<meta[^>]+name=["']description["'][^>]*content=["']([^"']*)["']/i, html)
    || pick(/<meta[^>]+content=["']([^"']*)["'][^>]*name=["']description["']/i, html);
  const canon = pick(/<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']*)["']/i, html)
    || pick(/<link[^>]+href=["']([^"']*)["'][^>]*rel=["']canonical["']/i, html);
  const text = visibleText(html);
  const checks = [
    { id: 'title', label: 'Title 30-65 characters', pass: title.length >= 30 && title.length <= 65, detail: `${title.length} characters`, fix: 'Write a page title of 30-65 characters.' },
    { id: 'meta', label: 'Meta description 110-160 characters', pass: desc.length >= 110 && desc.length <= 160, detail: `${desc.length} characters`, fix: 'Write a meta description of 110-160 characters.' },
    { id: 'canonical', label: 'HTTPS canonical link', pass: /^https:\/\//i.test(canon), detail: canon || 'missing', fix: 'Add <link rel="canonical" href="https://..."> with the page address.' },
    { id: 'text', label: 'At least 150 characters of real text', pass: text.length >= 150, detail: `${text.length} characters`, fix: 'Add more real text about your business.' },
  ];
  for (const r of RULES) {
    const m = r.re.exec(text) || (r.id === 'reviews' ? r.re.exec(html.replace(/<[^>]+>/g, ' ')) : null);
    checks.push({ id: r.id, label: r.label, pass: !m, serious: r.serious, detail: m ? `found "${m[0].slice(0, 60)}"` : 'ok', fix: r.fix });
  }
  const passed = checks.filter((c) => c.pass).length;
  const score = Math.round((passed / checks.length) * 10);
  const problems = checks.filter((c) => !c.pass);
  return {
    readiness: `Readiness score ${score}/10`, score, checks,
    problems: problems.map(({ id, label, detail, fix, serious }) => ({ id, label, detail, fix, serious: !!serious })),
    serious: problems.filter((c) => c.serious).map((c) => c.label),
  };
}

module.exports = { audit, visibleText };
