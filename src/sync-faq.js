// Récupère les questions/réponses publiées sur le site SaTT (données FAQPage des pages)
// et les enregistre dans src/faq-data.json. À relancer quand la FAQ du site change : `npm run sync-faq`.
const fs = require('fs');
const path = require('path');
const config = require('./config');

(async () => {
  const seen = new Set();
  const entries = [];
  for (const page of config.faq.pages) {
    const url = config.siteUrl + page;
    const html = await (await fetch(url)).text();
    const blocks = html.match(/<script type="application\/ld\+json"[^>]*>([\s\S]*?)<\/script>/g) || [];
    let count = 0;
    for (const b of blocks) {
      let json;
      try {
        json = JSON.parse(b.replace(/^<script[^>]*>/, '').replace(/<\/script>$/, ''));
      } catch {
        continue;
      }
      for (const node of [].concat(json['@graph'] || json)) {
        if (node['@type'] !== 'FAQPage') continue;
        for (const q of node.mainEntity || []) {
          const question = q.name?.trim();
          const answer = q.acceptedAnswer?.text?.trim();
          if (!question || !answer || seen.has(question.toLowerCase())) continue;
          seen.add(question.toLowerCase());
          entries.push({ q: question, a: answer, url });
          count++;
        }
      }
    }
    console.log(`${page} : ${count} question(s)`);
  }
  if (!entries.length) throw new Error('aucune question trouvée, fichier inchangé');
  fs.writeFileSync(path.join(__dirname, 'faq-data.json'), JSON.stringify(entries, null, 2));
  console.log(`✅ ${entries.length} questions enregistrées`);
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
