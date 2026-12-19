// Détection des messages à retirer du chat Twitch. Reprend les listes de l'automod Discord
// (mots interdits en 28 langues, arnaques, vente, demandes de messages privés, liens autorisés)
// et ajoute ce qui est propre à Twitch : liens sans « http », liens déguisés (« site dot com »),
// spam d'émotes, de majuscules, de caractères répétés ou de symboles, flood.
const config = require('../config');
const { findBadWord, isAllowedLink } = require('../automod');

const am = config.automod;
const tw = config.twitch;

const TLDS =
  'com net org io co gg tv me ly xyz ru su cn tk ml ga cf gq pw top site online live store shop club fun link click app dev cc to info biz pro vip win bet cash money ' +
  'icu buzz rest cam lol mom bond sbs cfd one art fr de uk us eu es it nl be ch ca au in br pl tr ua kz ws gd so am fm ai id ph vn th my sg hk tw jp kr';
const TLD_RE = TLDS.split(' ').join('|');
// Domaine avec ou sans http(s)://, éventuellement suivi d'un chemin.
const LINK_RE = new RegExp(`(?:https?:\\/\\/[^\\s]+|\\b(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\\.)+(?:${TLD_RE})\\b(?:\\/[^\\s]*)?)`, 'gi');
const INVITE_RE = /(?:discord\.gg|discord(?:app)?\.com\/invite|dsc\.gg)\/([\w-]+)/gi;

// « streamboo . com », « site(dot)com », « site [.] com » → « streamboo.com »
function unmask(text) {
  return text
    .replace(/\s*(?:\(\s*(?:dot|\.)\s*\)|\[\s*(?:dot|\.)\s*\]|\{\s*(?:dot|\.)\s*\})\s*/gi, '.')
    .replace(new RegExp(`([a-z0-9-]{2,})\\s+(?:dot|point)\\s+(${TLD_RE})\\b`, 'gi'), '$1.$2')
    .replace(new RegExp(`([a-z0-9-]{2,})\\s*\\.\\s+(${TLD_RE})\\b`, 'gi'), '$1.$2')
    .replace(new RegExp(`([a-z0-9-]{2,})\\s+\\.\\s*(${TLD_RE})\\b`, 'gi'), '$1.$2');
}

function findLinks(text) {
  return [...new Set((unmask(text).match(LINK_RE) || []).map((l) => l.replace(/[).,!?:;'"]+$/, '')))];
}
const asUrl = (l) => (/^https?:\/\//i.test(l) ? l : `https://${l}`);
const hostOf = (l) => {
  try {
    return new URL(asUrl(l)).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
};

// Renvoie null si le message est correct, sinon { reason, scam?, detail? }.
// who : { vip, permitted } (le staff n'est jamais filtré, voir index.js).
function detect(text, parts = [], who = {}) {
  const lower = text.toLowerCase();
  const squashed = lower.replace(/\s+/g, ' ');

  const scam = [...am.scamPatterns, ...tw.scamPatterns].find((p) => squashed.includes(p));
  if (scam) return { reason: 'scam / spam bot', scam: true, detail: scam };

  const links = findLinks(text);
  // Faux site SaTT : un domaine qui contient « satt » sans être officiel
  const fake = links.find((l) => hostOf(l).includes('satt') && !isAllowedLink(asUrl(l)));
  if (fake) return { reason: 'fake SaTT website (phishing)', scam: true, detail: fake };

  if (am.solicitationPatterns.some((p) => squashed.includes(p))) return { reason: 'asking people to contact you privately (common scam)' };
  const sell = am.sellingPatterns.find((p) => ` ${squashed} `.includes(p));
  if (sell) return { reason: 'selling, advertising or insults are not allowed', detail: sell };

  // Les invitations Discord ne sont tolérées que vers notre serveur
  const invites = (l) => [...l.matchAll(new RegExp(INVITE_RE.source, 'gi'))].map((m) => m[1]);
  const badLink = links.find((l) => {
    if (isAllowedLink(asUrl(l))) return false;
    const inv = invites(l);
    return !(inv.length && inv.every((c) => am.ownInvites.includes(c)));
  });
  if (badLink && !who.permitted && !(who.vip && tw.vipCanPostLinks)) return { reason: 'links are not allowed (ask a mod for !permit)', detail: badLink };

  const word = findBadWord(text);
  if (word) return { reason: 'inappropriate language', detail: word };

  const mentions = parts.filter((p) => p.type === 'mention').length || (text.match(/@\w+/g) || []).length;
  if (mentions > tw.maxMentions) return { reason: 'too many mentions' };

  const emotes = parts.filter((p) => p.type === 'emote').length;
  if (emotes > tw.maxEmotes) return { reason: 'emote spam' };

  // Majuscules : on ignore les émotes et les mentions (souvent en majuscules : KEKW, LUL…)
  const plainText = parts.length ? parts.filter((p) => p.type === 'text').map((p) => p.text).join(' ') : text;
  const letters = plainText.replace(/@\w+/g, '').replace(/[^a-zA-Z]/g, '');
  if (letters.length >= tw.capsMinLength && letters.replace(/[^A-Z]/g, '').length / letters.length >= tw.capsRatio) return { reason: 'too many caps' };

  if (new RegExp(`(.)\\1{${tw.maxRepeatedChars - 1},}`, 'u').test(plainText.replace(/\s/g, ''))) return { reason: 'character spam' };

  const visible = plainText.replace(/\s/g, '');
  const symbols = visible.replace(/[\p{L}\p{N}]/gu, '').length;
  const combining = (plainText.match(/\p{M}/gu) || []).length;
  if (combining > 8 || (visible.length >= 20 && symbols / visible.length > tw.maxSymbolsRatio)) return { reason: 'symbol / ASCII spam' };

  return null;
}

// Anti-flood : trop de messages en peu de temps, ou le même message répété.
const history = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, msgs] of history) if (!msgs.some((m) => now - m.t < tw.spam.duplicateWindowMs)) history.delete(k);
}, 60000).unref();

function isFlood(userId, text) {
  const now = Date.now();
  const norm = text.toLowerCase().replace(/\s+/g, ' ').trim();
  const msgs = (history.get(userId) || []).filter((m) => now - m.t < tw.spam.duplicateWindowMs);
  msgs.push({ t: now, c: norm });
  history.set(userId, msgs);
  const fast = msgs.filter((m) => now - m.t < tw.spam.intervalMs).length;
  const dupes = msgs.filter((m) => m.c === norm).length;
  if (fast > tw.spam.maxMessages || (norm.length > 3 && dupes > tw.spam.maxDuplicates)) {
    history.delete(userId);
    return true;
  }
  return false;
}

module.exports = { detect, isFlood, findLinks, unmask };
