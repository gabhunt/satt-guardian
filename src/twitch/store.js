// Petites bases JSON du bot Twitch dans data/ (points, commandes perso, citations, avertissements…).
// Écriture groupée toutes les 5 s au plus, atomique, et à l'arrêt du bot.
const fs = require('fs');
const path = require('path');

const dir = path.join(__dirname, '..', '..', 'data');
const dbs = new Map();

function open(name, fallback = {}) {
  if (dbs.has(name)) return dbs.get(name).data;
  const file = path.join(dir, `twitch-${name}.json`);
  let data = fallback;
  try {
    data = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch {}
  dbs.set(name, { file, data, dirty: false });
  return data;
}

function touch(name) {
  const db = dbs.get(name);
  if (db) db.dirty = true;
}

function flush() {
  for (const db of dbs.values()) {
    if (!db.dirty) continue;
    fs.mkdirSync(dir, { recursive: true });
    const tmp = `${db.file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(db.data));
    fs.renameSync(tmp, db.file);
    db.dirty = false;
  }
}
setInterval(flush, 5000).unref();
for (const sig of ['SIGTERM', 'SIGINT']) {
  process.on(sig, () => {
    flush();
    process.exit(0);
  });
}

module.exports = { open, touch, flush };
