// Gemini calls happen on the server only. Backup model if the first is busy.
const config = require('./config');

async function generate(prompt, { system } = {}) {
  const key = config.env('GEMINI_API_KEY');
  if (!key) return { ok: false, error: 'Not connected', missing: 'GEMINI_API_KEY' };
  const body = { contents: [{ role: 'user', parts: [{ text: prompt }] }], generationConfig: { temperature: 0.6 } };
  if (system) body.systemInstruction = { parts: [{ text: system }] };
  let last = '';
  for (const model of [config.geminiModel, config.geminiBackupModel]) {
    try {
      const r = await fetch(`${config.geminiBase}/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
        method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify(body), signal: AbortSignal.timeout(90000),
      });
      if (r.ok) {
        const j = await r.json();
        const text = (j.candidates?.[0]?.content?.parts || []).map((p) => p.text || '').join('');
        if (text) return { ok: true, text, model };
        last = 'empty answer';
      } else last = `status ${r.status}`;
      if (![429, 500, 503, 504].includes(r.status) && last.startsWith('status')) break;
    } catch (e) { last = e.name; }
  }
  return { ok: false, error: `AI is busy right now (${last}). Try again in a minute.` };
}

const TEMPLATES = {
  classic: 'Classic: white background, dark navy headings, one accent color, centered hero.',
  bold: 'Bold: large hero with a strong color band, big headings, high contrast buttons.',
  warm: 'Warm: cream background, earthy accent colors, friendly rounded cards.',
  modern: 'Modern: minimal, lots of white space, thin sans-serif type, subtle gray sections.',
};

const BUILD_RULES = `You write one complete, mobile-ready HTML5 page (inline <style>, no <script>, no external JS).
Include: <title> of 30-65 characters, <meta name="description"> of 110-160 characters, <meta name="viewport">,
a hero, services, about, and contact sections, and at least 150 characters of real text from the business description.
NEVER invent reviews, testimonials, ratings, customer counts, licenses, license numbers, addresses, phone numbers,
staff names, prices or awards. Where those would go, write a placeholder like "[Add your real phone number]",
"[Add your real address]", "[Add your real license number]". No earnings or results promises. No lorem ipsum.
Answer with the HTML only, starting with <!DOCTYPE html>.`;

function cleanHtml(raw, canonical) {
  let html = String(raw || '').replace(/^```(?:html)?\s*/i, '').replace(/```\s*$/i, '').trim();
  const start = html.search(/<!doctype html|<html/i);
  if (start > 0) html = html.slice(start);
  html = html.replace(/<script[\s\S]*?<\/script>/gi, '').replace(/<script[^>]*>/gi, '')
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '').replace(/javascript:/gi, '');
  html = html.replace(/<link[^>]+rel=["']canonical["'][^>]*>/gi, '');
  const tag = `<link rel="canonical" href="${canonical}">`;
  html = /<\/head>/i.test(html) ? html.replace(/<\/head>/i, `${tag}\n</head>`) : `${tag}\n${html}`;
  return html;
}

async function buildSite({ business, template, name, canonical }) {
  const style = TEMPLATES[template] || TEMPLATES.classic;
  const r = await generate(`Business description:\n${String(business).slice(0, 4000)}\n\nSite name: ${name}\nStyle: ${style}`, { system: BUILD_RULES });
  if (!r.ok) return r;
  return { ok: true, html: cleanHtml(r.text, canonical), model: r.model };
}

module.exports = { generate, buildSite, cleanHtml, TEMPLATES };
