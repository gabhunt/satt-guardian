const fs = require('fs');
const path = require('path');
const config = require('./config');

const file = path.join(__dirname, '..', 'data', 'warnings.json');

let db = {};
try {
  db = JSON.parse(fs.readFileSync(file, 'utf8'));
} catch {
  db = {};
}

function save() {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(db, null, 2));
}

const key = (guildId, userId) => `${guildId}:${userId}`;

// Enregistre l'avertissement et renvoie le nombre d'avertissements récents
// (les anciens, au-delà de warnWindowDays, ne comptent plus pour les sanctions).
function addWarning(guildId, userId, { reason, moderator }) {
  const k = key(guildId, userId);
  (db[k] ||= []).push({ reason, moderator, date: Date.now() });
  save();
  const since = Date.now() - config.warnWindowDays * 86400000;
  return db[k].filter((w) => w.date >= since).length;
}

function getWarnings(guildId, userId) {
  return db[key(guildId, userId)] || [];
}

function clearWarnings(guildId, userId) {
  delete db[key(guildId, userId)];
  save();
}

module.exports = { addWarning, getWarnings, clearWarnings };
