// Fil des nouveautés partagé entre le bot Discord (qui les détecte : publications, pages de satt.com,
// nouvelles AdPools) et le bot Twitch (qui les annonce dans le chat pendant les lives).
// Fichier data/promo-feed.json : les 40 dernières nouveautés, la plus récente en dernier.
const fs = require('fs');
const path = require('path');

const file = path.join(__dirname, '..', 'data', 'promo-feed.json');
const KEEP = 40;

function read() {
  try {
    const items = JSON.parse(fs.readFileSync(file, 'utf8'));
    return Array.isArray(items) ? items : [];
  } catch {
    return [];
  }
}

// kind : 'post' (réseaux, satt.com) ou 'pool' (nouvelle campagne)
function add({ kind = 'post', platform, title, url }) {
  if (!url) return;
  const items = read().filter((i) => i.url !== url);
  items.push({ id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, kind, platform, title: (title || '').slice(0, 200), url, t: Date.now() });
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(items.slice(-KEEP)));
  fs.renameSync(tmp, file); // écriture atomique : l'autre bot ne lit jamais un fichier à moitié écrit
}

module.exports = { add, read, file };
