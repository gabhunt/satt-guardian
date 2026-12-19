const { PermissionFlagsBits, AutoModerationActionType } = require('discord.js');
const config = require('./config');
const storage = require('./storage');
const { modEmbed, sendLog } = require('./logger');
const { applyThresholds } = require('./sanctions');

const am = config.automod;
const INVITE_RE = /(?:discord\.gg|discord(?:app)?\.com\/invite|dsc\.gg)\/([\w-]+)/gi;
const URL_RE = /https?:\/\/[^\s<>]+/gi;

// ---------- Mots interdits (28 langues, voir build-badwords.js) ----------
let data = { words: [], phrases: [], substrings: [] };
try {
  data = require('./badwords-data.json');
} catch {
  console.warn('⚠️ Mots interdits : src/badwords-data.json absent, lance `npm run build-badwords`.');
}
const strip = (s) =>
  s
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '');
const plain = (s) => strip(s).replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

const banned = new Set(data.words);
const phrases = data.phrases.map(plain);
for (const w of am.badWords.map(plain)) (w.includes(' ') ? phrases.push(w) : banned.add(w));
for (const w of am.badWordsAllow.map(plain)) banned.delete(w);

// Contournements courants : chiffres à la place des lettres (sh1t), lettres répétées (fuuuck).
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's' };
function variants(token) {
  const out = new Set([token]);
  if (/\p{L}/u.test(token)) out.add(token.replace(/[013457@$]/g, (c) => LEET[c]));
  for (const v of [...out]) {
    out.add(v.replace(/(.)\1{2,}/g, '$1$1'));
    out.add(v.replace(/(.)\1+/g, '$1'));
  }
  return out;
}

function findBadWord(content) {
  const text = strip(content);
  const tokens = text.match(/[\p{L}\p{M}\p{N}@$]+/gu) || [];
  for (const t of tokens) {
    if (t.length < 3) continue;
    for (const v of variants(t)) if (banned.has(v)) return t;
  }
  const joined = ` ${plain(content)} `;
  for (const p of phrases) if (joined.includes(` ${p} `)) return p;
  for (const s of data.substrings) if (text.includes(s)) return s;
  return null;
}

// ---------- Liens ----------
function parseLink(raw) {
  try {
    const url = new URL(raw);
    const host = url.hostname.toLowerCase().replace(/^www\./, '');
    return { host, target: (host + url.pathname).toLowerCase() };
  } catch {
    return null;
  }
}
// Un lien est autorisé si son domaine (ou domaine + début de chemin) figure dans allowedDomains.
function isAllowedLink(raw) {
  const link = parseLink(raw);
  if (!link) return false;
  return am.allowedDomains.some((d) => (d.includes('/') ? link.target.startsWith(d) : link.host === d || link.host.endsWith(`.${d}`)));
}

// ---------- Détection ----------
// ban: true = bannissement immédiat ; sinon suppression + sanction progressive.
function detect(message) {
  const content = message.content || '';
  const lower = content.toLowerCase();
  const links = content.match(URL_RE) || [];

  if (am.scamPatterns.some((p) => lower.includes(p))) return { reason: 'Scam / phishing', ban: am.banOn.scam };
  // Faux site SaTT : un domaine qui contient « satt » sans être un domaine officiel.
  if (links.some((l) => parseLink(l)?.host.includes('satt') && !isAllowedLink(l))) return { reason: 'Phishing: fake SaTT website', ban: am.banOn.scam };
  if (am.solicitationPatterns.some((p) => lower.includes(p))) return { reason: 'Asking members to contact you privately (common scam method)' };
  if (am.sellingPatterns.some((p) => ` ${lower} `.includes(p))) return { reason: 'Selling or advertising is not allowed here' };
  const ours = (code) => am.ownInvites.includes(code) || require('./community').knowsInvite(code);
  const foreignInvite = [...content.matchAll(INVITE_RE)].some((m) => !ours(m[1]));
  if (am.antiInvite && foreignInvite) return { reason: 'Advertising another Discord server', ban: am.banOn.invite };
  const isOwnInvite = (l) => [...l.matchAll(INVITE_RE)].some((m) => ours(m[1]));
  if (am.antiLinks && links.some((l) => !isAllowedLink(l) && !isOwnInvite(l))) return { reason: 'Link unrelated to SaTT (promotion is not allowed)' };

  const word = findBadWord(content);
  if (word) return { reason: 'Inappropriate language', detail: word };

  const mentions = message.mentions.users.size + message.mentions.roles.size;
  if (mentions >= am.maxMentions) return { reason: `Mass mention (${mentions})` };

  const letters = content.replace(/[^a-zA-Z]/g, '');
  if (letters.length >= am.capsMinLength) {
    const upper = letters.replace(/[^A-Z]/g, '').length;
    if (upper / letters.length >= am.capsRatio) return { reason: 'Excessive caps' };
  }
  return null;
}

// ---------- Sanctions ----------
function describe(rule) {
  if (!rule) return null;
  if (rule.action === 'timeout') return `muted for ${Math.round(rule.durationMs / 60000)} minutes`;
  if (rule.action === 'ban') return 'permanently banned';
  if (rule.action === 'kick') return 'kicked from the server';
  return null;
}

// Supprime, prévient le membre (salon + message privé), puis applique le palier : muet 15 min, 30 min, ban.
async function warnAndNotify(message, reason, logFields = []) {
  const { member, guild, author, channel } = message;
  const count = storage.addWarning(guild.id, author.id, { reason: `AutoMod: ${reason}`, moderator: 'AutoMod' });
  const now = describe(config.warnThresholds[count]);
  const next = describe(config.warnThresholds[count + 1]);
  const consequence = (now ? ` You are ${now}.` : '') + (next ? ` Next offence: ${next}.` : '');

  const notice = await channel.send(`⚠️ ${author}, your message was removed: **${reason}**.${consequence}`).catch(() => null);
  if (notice) setTimeout(() => notice.delete().catch(() => {}), 15000);
  // Le message privé part avant la sanction : après un ban, le bot ne peut plus écrire au membre.
  await author
    .send(
      `⚠️ **${guild.name}**: your message was removed for breaking the rules.\n**Reason:** ${reason}.${consequence}\n` +
        'Please read the rules again. To contest this decision, email support@satt.com.',
    )
    .catch(() => {});

  await sendLog(
    guild,
    modEmbed({
      action: 'automod',
      target: author,
      moderator: 'AutoMod',
      reason,
      fields: [{ name: 'Channel', value: `${channel}`, inline: true }, { name: 'Offence', value: `#${count}${now ? ` → ${now}` : ''}`, inline: true }, ...logFields],
    }),
  );
  await applyThresholds(member, count);
}

async function banAndNotify(message, reason, logFields = []) {
  const { member, guild, author, channel } = message;
  storage.addWarning(guild.id, author.id, { reason: `AutoMod ban: ${reason}`, moderator: 'AutoMod' });
  await author.send(`🔨 You have been banned from **${guild.name}**. Reason: ${reason}. To appeal, email support@satt.com.`).catch(() => {});

  // Le bannissement efface aussi ses messages des dernières 24 h.
  const done = await member
    .ban({ reason: `AutoMod: ${reason}`, deleteMessageSeconds: 86400 })
    .then(() => true)
    .catch(() => false);
  if (!done) await member.timeout(28 * 24 * 60 * 60 * 1000, `AutoMod: ${reason}`).catch(() => {});

  await sendLog(
    guild,
    modEmbed({
      action: 'ban',
      target: author,
      moderator: 'AutoMod',
      reason,
      fields: [
        { name: 'Channel', value: `${channel}`, inline: true },
        { name: 'Result', value: done ? 'Banned' : '⚠️ Ban failed (role too high?), muted 28 days instead', inline: true },
        ...logFields,
      ],
    }),
  );
}

// Historique récent par membre et par salon, pour l'anti-spam
const recent = new Map();
setInterval(() => {
  const now = Date.now();
  for (const [k, msgs] of recent) if (!msgs.some((m) => now - m.t < am.spam.intervalMs)) recent.delete(k);
}, 60000).unref();

async function checkSpam(message) {
  const k = `${message.guild.id}:${message.channel.id}:${message.author.id}`;
  const now = Date.now();
  const msgs = (recent.get(k) || []).filter((m) => now - m.t < am.spam.intervalMs);
  msgs.push({ t: now, c: message.content, id: message.id });
  recent.set(k, msgs);

  const dupes = message.content ? msgs.filter((m) => m.c === message.content).length : 0;
  if (msgs.length <= am.spam.maxMessages && dupes < am.spam.maxDuplicates) return false;

  recent.delete(k);
  await message.channel.bulkDelete(msgs.map((m) => m.id), true).catch(() => {});
  const fields = [{ name: 'Last message', value: (message.content || '(no text)').slice(0, 1000) }];
  if (am.banOn.spam) await banAndNotify(message, 'Spam / flood', fields);
  else await warnAndNotify(message, 'Spam / flood', fields);
  return true;
}

async function handleMessage(message, { edit = false } = {}) {
  if (!message.guild || message.author?.bot || !message.member) return false;
  if (message.member.permissions.has(PermissionFlagsBits.ManageMessages)) return false; // le staff n'est pas filtré
  if (am.ignoredChannelIds.includes(message.channel.id)) return false;

  if (!edit && (await checkSpam(message))) return true;

  const hit = detect(message);
  if (!hit) return false;

  await message.delete().catch(() => {});
  const fields = [{ name: 'Content', value: message.content.slice(0, 1000) }];
  if (hit.detail) fields.push({ name: 'Detected', value: hit.detail, inline: true });
  if (hit.ban) await banAndNotify(message, hit.reason, fields);
  else await warnAndNotify(message, hit.reason, fields);
  return true;
}

// Un message bloqué par l'AutoMod intégré de Discord n'arrive jamais jusqu'à handleMessage :
// on reçoit cet événement à la place, et on applique la même sanction progressive.
async function handleNative(execution) {
  if (execution.action.type !== AutoModerationActionType.BlockMessage) return;
  const { guild } = execution;
  const rule = execution.autoModerationRule ?? (await guild.autoModerationRules.fetch(execution.ruleId).catch(() => null));
  const policy = am.nativeRules[rule?.name];
  if (!policy || policy.sanction === 'none') return;

  const member = execution.member ?? (await guild.members.fetch(execution.userId).catch(() => null));
  const channel = execution.channel ?? guild.channels.cache.get(execution.channelId);
  if (!member || member.user.bot || !channel) return;

  const context = { member, guild, author: member.user, channel };
  const fields = [{ name: 'Content', value: (execution.content || '(not available)').slice(0, 1000) }];
  if (execution.matchedKeyword) fields.push({ name: 'Detected', value: execution.matchedKeyword, inline: true });
  if (policy.sanction === 'ban' && am.banOn.scam) await banAndNotify(context, policy.reason, fields);
  else await warnAndNotify(context, policy.reason, fields);
}

module.exports = { handleMessage, handleNative, detect, isAllowedLink, findBadWord };
