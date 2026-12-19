// Récupère le texte de toutes les pages publiques de satt.com (d'après le sitemap) et l'enregistre
// dans src/knowledge.txt : c'est ce que lit l'assistant IA (voir ai.js) pour répondre aux questions.
// À relancer quand le site change : `npm run sync-knowledge`, puis redémarrer le bot.
const fs = require('fs');
const path = require('path');
const config = require('./config');

const SKIP = /^\/(privacy|terms|data-deletion|legal|recover|account|admin|email|pools\/|campaigns\/|creators\/|gigs\/(?!how-it-works))/;

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', ldquo: '“', rdquo: '”', mdash: '—', ndash: '–', hellip: '…' };
const decode = (s) =>
  s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&([a-z]+);/gi, (m, n) => ENTITIES[n.toLowerCase()] ?? m);

function pageText(html) {
  const body = (html.match(/<main[\s\S]*<\/main>/i) || html.match(/<body[\s\S]*<\/body>/i) || [html])[0];
  return decode(
    body
      .replace(/<(script|style|svg|noscript|template)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<!--[\s\S]*?-->/g, ' ')
      .replace(/<\/?(h[1-6]|p|li|div|section|article|br|tr|td|th|dt|dd|summary|details|header|footer|nav|ul|ol|table)\b[^>]*>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter((l) => l.length > 1);
}

function faqFrom(html) {
  const out = [];
  for (const b of html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g) || []) {
    try {
      const json = JSON.parse(b.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
      for (const node of [].concat(json['@graph'] || json))
        if (node['@type'] === 'FAQPage') for (const q of node.mainEntity || []) out.push(`Q: ${q.name}\nA: ${q.acceptedAnswer?.text}`);
    } catch {}
  }
  return out;
}

(async () => {
  const sitemap = await (await fetch(`${config.siteUrl}/sitemap.xml`)).text();
  const urls = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => !SKIP.test(new URL(u).pathname + '/'));
  const pages = [];
  for (const url of urls) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'SaTT-Guardian' }, signal: AbortSignal.timeout(20000) });
      if (!res.ok) continue;
      const html = await res.text();
      pages.push({ url, lines: pageText(html), faq: faqFrom(html) });
    } catch (err) {
      console.warn(`⚠️ ${url} : ${err.message}`);
    }
  }
  // Menu, pied de page, boutons : les lignes présentes sur beaucoup de pages ne sont gardées qu'une fois.
  const count = new Map();
  for (const p of pages) for (const l of new Set(p.lines)) count.set(l, (count.get(l) || 0) + 1);
  const common = (l) => count.get(l) >= Math.max(4, pages.length * 0.2);
  const seenFaq = new Set();
  const parts = pages.map((p) => {
    const faq = p.faq.filter((f) => !seenFaq.has(f) && seenFaq.add(f));
    const lines = p.lines.filter((l) => !common(l));
    return `=== PAGE ${p.url} ===\n${lines.join('\n')}${faq.length ? `\n--- FAQ ---\n${faq.join('\n')}` : ''}`;
  });
  const text = parts.join('\n\n');
  if (pages.length < 5 || text.length < 5000) throw new Error('trop peu de contenu récupéré, fichier inchangé');
  fs.writeFileSync(path.join(__dirname, 'knowledge.txt'), text);
  console.log(`✅ ${pages.length} pages, ${Math.round(text.length / 1000)} k caractères enregistrés dans src/knowledge.txt`);
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
