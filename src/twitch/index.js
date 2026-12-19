// SaTT Guardian pour Twitch : modération du chat, réponses aux questions (FAQ + IA), promotion de SaTT
// (site, réseaux, publications, AdPools), points de fidélité, mini-jeux, commandes perso, citations, stats.
// Service : satt-twitch. Connexion du compte : sudo satt-twitch-login
const fs = require('fs');
const path = require('path');
const { RefreshingAuthProvider } = require('@twurple/auth');
const { ApiClient } = require('@twurple/api');
const { EventSubWsListener } = require('@twurple/eventsub-ws');
const config = require('../config');
const store = require('./store');
const { detect, isFlood } = require('./moderation');
const faq = require('../faq');
const ai = require('../ai');
const promoFeed = require('../promo-feed');
const { fetchPools } = require('../pools');

const tw = config.twitch;
const P = tw.points;
const tokenFile = path.join(__dirname, '..', '..', 'data', 'twitch-tokens.json');
const link = (u) => u.replace(/^https?:\/\/(www\.)?/, '');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pick = (a) => a[Math.floor(Math.random() * a.length)];

// ---------- Données ----------
const viewers = store.open('viewers', {}); // id → { name, points, minutes, messages }
const warns = store.open('warnings', {}); // id → [{ t, reason }]
const customs = store.open('commands', {}); // nom → { text, count }
const quotes = store.open('quotes', []);
const state = store.open('state', { feedSeen: 0, promoIndex: 0 });

function viewer(id, name) {
  const v = (viewers[id] ||= { name, points: P.startBalance, minutes: 0, messages: 0 });
  if (name) v.name = name;
  store.touch('viewers');
  return v;
}
const addPoints = (id, name, n) => {
  const v = viewer(id, name);
  v.points = Math.max(0, Math.round(v.points + n));
  return v.points;
};
const findByName = (name) => {
  const n = String(name || '').replace(/^@/, '').toLowerCase();
  const id = Object.keys(viewers).find((k) => viewers[k].name?.toLowerCase() === n);
  return id ? { id, ...viewers[id] } : null;
};

// ---------- Connexion ----------
let api, botId, botLogin, channelId, channelLogin;
let live = null; // flux en cours (HelixStream) ou null

async function connect() {
  const clientId = process.env.TWITCH_CLIENT_ID;
  const clientSecret = process.env.TWITCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) throw new Error('TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET manquants dans .env');
  const saved = JSON.parse(fs.readFileSync(tokenFile, 'utf8'));
  const auth = new RefreshingAuthProvider({ clientId, clientSecret });
  auth.onRefresh((userId, token) => {
    fs.writeFileSync(tokenFile, JSON.stringify({ ...saved, token }), { mode: 0o600 });
  });
  auth.onRefreshFailure((userId, err) => console.error(`Twitch : renouvellement du jeton refusé (${err.message}). Relance sudo satt-twitch-login`));
  auth.addUser(saved.userId, saved.token, ['chat']);
  botId = saved.userId;
  botLogin = saved.login;
  api = new ApiClient({ authProvider: auth });

  channelLogin = (tw.channel || config.socials.twitchLogin).toLowerCase();
  const channel = await api.users.getUserByName(channelLogin);
  if (!channel) throw new Error(`Chaîne Twitch « ${channelLogin} » introuvable`);
  channelId = channel.id;
  return new EventSubWsListener({ apiClient: api });
}
const asBot = (fn) => api.asUser(botId, fn);

// ---------- Envoi de messages (file d'attente : 1 message par seconde au plus) ----------
const queue = [];
// Messages envoyés par le bot : reconnus à leur texte (utile si le bot parle avec le compte de la chaîne)
const sent = new Map();
setInterval(() => {
  for (const [t, at] of sent) if (Date.now() - at > 60000) sent.delete(t);
}, 30000).unref();
let sending = false;
function say(text, replyTo) {
  const clean = String(text).replace(/\s+/g, ' ').trim().slice(0, 495);
  if (!clean) return;
  queue.push({ clean, replyTo });
  if (!sending) drain();
}
async function drain() {
  sending = true;
  while (queue.length) {
    const { clean, replyTo } = queue.shift();
    sent.set(clean, Date.now());
    await asBot((ctx) => ctx.chat.sendChatMessage(channelId, clean, replyTo ? { replyParentMessageId: replyTo } : undefined)).catch((e) => console.error(`Twitch say: ${e.message}`));
    await sleep(1100);
  }
  sending = false;
}
async function announce(text, color = 'purple') {
  await asBot((ctx) => ctx.chat.sendAnnouncement(channelId, { message: text.slice(0, 495), color })).catch(() => say(text));
}

// ---------- Rapport dans #mod-logs sur Discord ----------
let rest;
async function discordLog(title, fields, color = 0x9146ff) {
  if (!config.logChannelId || !config.token) return;
  try {
    if (!rest) {
      const { REST } = require('discord.js');
      rest = new REST({ version: '10' }).setToken(config.token);
    }
    const { Routes } = require('discord.js');
    await rest.post(Routes.channelMessages(config.logChannelId), {
      body: { embeds: [{ title: `🟣 Twitch · ${title}`, color, fields: fields.map((f) => ({ ...f, value: String(f.value).slice(0, 1024) || '—' })), timestamp: new Date().toISOString() }] },
    });
  } catch (e) {
    console.error(`Log Discord : ${e.message}`);
  }
}

// ---------- Sanctions ----------
const describe = (step) => (!step ? 'a longer timeout' : step.action === 'warn' ? 'a warning' : `a ${Math.round(step.seconds / 60)} min timeout`);
let notModWarned = false;

async function punish(e, hit) {
  const name = e.chatterDisplayName;
  await asBot((ctx) => ctx.moderation.deleteChatMessages(channelId, e.messageId)).catch((err) => {
    if (!notModWarned) console.error(`⚠️ Twitch : impossible de supprimer un message (${err.message}). Le compte ${botLogin} doit être modérateur : tape /mod ${botLogin} dans ton chat.`);
    notModWarned = true;
  });

  if (hit.scam && tw.banScams) {
    await asBot((ctx) => ctx.moderation.banUser(channelId, { userId: e.chatterId, reason: `SaTT Guardian: ${hit.reason}` })).catch(() => {});
    say(`🔨 ${name} was banned: ${hit.reason}. Never click links from strangers. The SaTT team never DMs you first.`);
    return discordLog('ban', [{ name: 'User', value: `${e.chatterName} (${e.chatterId})`, inline: true }, { name: 'Reason', value: hit.reason, inline: true }, { name: 'Message', value: e.messageText }], 0xe74c3c);
  }

  const since = Date.now() - tw.warnWindowDays * 86400000;
  const list = (warns[e.chatterId] = (warns[e.chatterId] || []).filter((w) => w.t >= since));
  list.push({ t: Date.now(), reason: hit.reason });
  store.touch('warnings');
  const n = list.length;
  const step = tw.ladder[Math.min(n, tw.ladder.length) - 1];
  const next = tw.ladder[Math.min(n + 1, tw.ladder.length) - 1];

  if (step.action === 'timeout') {
    await asBot((ctx) => ctx.moderation.banUser(channelId, { userId: e.chatterId, duration: step.seconds, reason: `SaTT Guardian: ${hit.reason} (offence #${n})` })).catch(() => {});
    say(`@${name} ⏳ ${Math.round(step.seconds / 60)} min timeout: ${hit.reason}. Next time: ${describe(next)}. Rules: !rules`);
  } else {
    say(`@${name} ⚠️ Warning: ${hit.reason}. Next time: ${describe(next)}. Rules: !rules`);
  }
  discordLog(step.action === 'warn' ? `warning #${n}` : `timeout ${Math.round(step.seconds / 60)} min (#${n})`, [
    { name: 'User', value: `${e.chatterName} (${e.chatterId})`, inline: true },
    { name: 'Reason', value: hit.reason + (hit.detail ? ` (${hit.detail})` : ''), inline: true },
    { name: 'Message', value: e.messageText },
  ], step.action === 'warn' ? 0xf39c12 : 0xf1c40f);
}

// ---------- Réponses aux questions ----------
const SATT_TOPIC = /\b(satt|pools?|adpools?|campaigns?|creators?|cr[ée]ateurs?|brands?|marques?|earn|gagner|paid|pay|payment|paiement|withdraw|retrait|wallet|token|clip(s|ping|pers?)?|views?|vues|sponsor|stripe|oracle|fees?|frais|followers?|abonn[ée]s)\b/i;
const toPlain = (t) => t.replace(/\*\*|__|`/g, '').replace(/\[([^\]]+)\]\((https?:[^)]+)\)/g, '$1 $2').replace(/\s+/g, ' ').trim();

async function answer(e, question, { force = false } = {}) {
  const fallback = () => say(`Good question! The team answers on Discord ${link(tw.discordInvite)} or by email: ${config.faq.supportEmails[0]}`, e.messageId);
  const best = faq.search(question, 1)[0];
  if (best && best.score >= (force ? 0.45 : tw.autoAnswerMinScore)) return say(`${toPlain(best.entry.a)} ${link(best.entry.url)}`, e.messageId);
  if (!force && !SATT_TOPIC.test(question)) return; // question qui ne concerne pas SaTT : on laisse le chat discuter
  if (ai.enabled()) {
    const res = await ai.ask(question, `tw:${e.chatterId}`, { platform: 'twitch' }).catch(() => null);
    if (res?.text) return say(toPlain(res.text), e.messageId);
    if (res?.limited === 'cooldown') return force ? say(`@${e.chatterDisplayName} one question every 15 seconds please 🙂`) : null;
    if (res?.none) return fallback();
  }
  if (force) return best && best.score >= 0.3 ? say(`${toPlain(best.entry.a)} ${link(best.entry.url)}`, e.messageId) : fallback();
}

// ---------- Promotion : AdPools ouvertes ----------
let poolsCache = { t: 0, list: [] };
async function openPools() {
  if (Date.now() - poolsCache.t < 10 * 60000) return poolsCache.list;
  const { total } = await fetchPools(0, 1);
  const { campaigns } = await fetchPools(Math.max(0, total - 100), 100);
  const now = Date.now() / 1000;
  const list = campaigns
    .filter((c) => !c.info?.finalized && Number(c.info?.endDate) > now && !config.pools.ignore.test(`${c.record.name} ${c.meta?.tagline || ''} ${c.meta?.description || ''}`))
    .reverse()
    .map((c) => ({ name: c.record.name, url: `${config.siteUrl}/campaigns/${c.record.adpool}`, bounty: c.info.isBounty }));
  poolsCache = { t: Date.now(), list };
  return list;
}

function socialsLine() {
  const want = ['X', 'YouTube', 'Instagram', 'TikTok', 'Facebook', 'Telegram'];
  return config.links.filter((l) => want.includes(l.label)).map((l) => `${l.label} ${link(l.url).replace(/\/$/, '')}`).join(' · ');
}

const PROMOS = [
  async () => `🌐 SaTT: brands pay only for verified results, creators get paid for what they post (per post, per view, prizes or clips). Start → ${link(config.siteUrl)}`,
  async () => `💬 Join the SaTT community on Discord: new campaigns, help and giveaways → ${link(tw.discordInvite)}`,
  async () => {
    const pools = await openPools().catch(() => []);
    if (!pools.length) return null;
    const p = pick(pools.slice(0, 5));
    return `💰 Open campaign right now: "${p.name}" ${p.bounty ? '(paid per post)' : '(paid per performance)'}. Join → ${link(p.url)}  ·  All campaigns: !pools`;
  },
  async () => `📲 Follow SaTT everywhere: ${socialsLine()}`,
  async () => `🎥 Creator? Get paid for your posts, per view or per clip, even with a small audience. → ${link(tw.pages.creators)}`,
  async () => {
    const news = promoFeed.read().filter((i) => i.kind === 'post' && i.title).slice(-3);
    if (!news.length) return null;
    const n = pick(news);
    return `🆕 Latest from SaTT: ${n.title} → ${link(n.url)}`;
  },
  async () => `🤖 I'm SaTT Guardian! Ask me anything about SaTT (!ask), earn ${P.name} just by watching (!points) and play !trivia. All commands: !commands`,
  async () => `📣 Brand? Fund an AdPool and only pay for verified results. Unspent budget comes back to you. → ${link(tw.pages.brands)}`,
  async () => (startTrivia(), null),
  async () => `✂️ Streamers: get clipped! Pay clippers per 1,000 views, they post your best moments for you → ${link(tw.pages.clipping)}`,
];
let chatSincePromo = 0;
async function promoTick(force = false) {
  if (!force && (!live || chatSincePromo < tw.promo.minChatMessages)) return;
  for (let tries = 0; tries < PROMOS.length; tries++) {
    const i = state.promoIndex++ % PROMOS.length;
    store.touch('state');
    const text = await PROMOS[i]().catch(() => null);
    if (text) {
      say(text);
      break;
    }
    if (PROMOS[i] === PROMOS[8]) break; // le quiz a démarré
  }
  chatSincePromo = 0;
}

// Nouveautés détectées par le bot Discord (publications, pages, AdPools) : annoncées pendant les lives
function feedTick() {
  const items = promoFeed.read().filter((i) => i.t > state.feedSeen);
  if (!items.length) return;
  state.feedSeen = items[items.length - 1].t;
  store.touch('state');
  if (!live || !tw.promo.announceNews) return;
  for (const i of items.slice(-2)) {
    if (i.kind === 'pool') announce(`💰 NEW CAMPAIGN on SaTT: "${i.title}". Creators, get paid for posting → ${link(i.url)}`, 'green');
    else announce(`🆕 New from SaTT: ${i.title || 'new post'} → ${link(i.url)}`, 'purple');
  }
}

// ---------- Points de fidélité ----------
const activeSinceTick = new Set();
async function pointsTick() {
  if (!live) return;
  try {
    const chatters = await asBot((ctx) => ctx.chat.getChattersPaginated(channelId).getAll());
    for (const c of chatters) {
      if (c.userId === botId) continue;
      const v = viewer(c.userId, c.userName);
      v.minutes += P.tickMinutes;
      v.points += P.perTick + (activeSinceTick.has(c.userId) ? P.activeBonus : 0);
    }
  } catch (e) {
    console.error(`Points : ${e.message}`);
  }
  activeSinceTick.clear();
}

// ---------- Mini-jeux ----------
let trivia = null; // { q, a, tried:Set, timer }
function startTrivia() {
  if (trivia || !tw.trivia.length) return;
  const item = tw.trivia[Math.floor(Math.random() * tw.trivia.length)];
  trivia = { ...item, tried: new Set() };
  say(`🧠 SaTT TRIVIA (${tw.games.triviaSeconds}s, ${P.triviaWin} ${P.name}, one try each): ${item.q}`);
  trivia.timer = setTimeout(() => {
    if (!trivia) return;
    say(`⏰ Time's up! The answer was: ${trivia.a[0]}. Learn more → ${link(config.siteUrl)}`);
    trivia = null;
  }, tw.games.triviaSeconds * 1000);
}
const norm = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9.% ]/g, ' ').replace(/\s+/g, ' ').trim();
function checkTrivia(e) {
  if (!trivia || trivia.tried.has(e.chatterId) || e.messageText.startsWith('!')) return;
  trivia.tried.add(e.chatterId);
  const guess = ` ${norm(e.messageText)} `;
  if (!trivia.a.some((a) => guess.includes(` ${norm(a)} `))) return;
  clearTimeout(trivia.timer);
  const total = addPoints(e.chatterId, e.chatterName, P.triviaWin);
  say(`🎉 @${e.chatterDisplayName} got it: ${trivia.a[0]}! +${P.triviaWin} ${P.name} (now ${total}).`);
  trivia = null;
}

const duels = new Map(); // id du défié → { from, fromName, amount, t }
const lastGame = new Map();
function gameCooldown(e) {
  const last = lastGame.get(e.chatterId) || 0;
  if (Date.now() - last < tw.games.cooldownMs) return true;
  lastGame.set(e.chatterId, Date.now());
  return false;
}
function parseBet(arg, balance) {
  if (/^all$/i.test(arg)) return balance;
  if (/^half$/i.test(arg)) return Math.floor(balance / 2);
  const n = parseInt(arg, 10);
  return Number.isFinite(n) ? n : NaN;
}

// ---------- Commandes ----------
const fmtDuration = (ms) => {
  const m = Math.floor(ms / 60000);
  const d = Math.floor(m / 1440);
  const h = Math.floor((m % 1440) / 60);
  return [d && `${d}d`, h && `${h}h`, `${m % 60}min`].filter(Boolean).join(' ');
};

const BUILTIN = {
  commands: { help: 'list of commands', run: () => say(`🤖 SaTT: !satt !discord !socials !pools !news !creators !brands !clipping !ask <question> · ${P.name}: !points !top !give · Games: !trivia !duel !flip !roll !8ball · Stats: !uptime !followage !watchtime · !quote !rules${Object.keys(customs).length ? ' · More: ' + Object.keys(customs).map((c) => '!' + c).join(' ') : ''}`) },
  satt: { run: () => say(`SaTT connects brands and creators: brands fund AdPools and only pay for verified results; creators get paid per post, per view, prizes or clips. No crypto needed. → ${link(config.siteUrl)}`) },
  site: { alias: 'satt' },
  web: { alias: 'satt' },
  discord: { run: () => say(`💬 SaTT Discord: help, campaign alerts, community → ${link(tw.discordInvite)}`) },
  socials: { run: () => say(`📲 ${socialsLine()}`) },
  reseaux: { alias: 'socials' },
  x: { run: () => say('✖️ https://x.com/SaTT_Token') },
  twitter: { alias: 'x' },
  youtube: { run: () => say('▶️ https://www.youtube.com/@SaTT_com') },
  yt: { alias: 'youtube' },
  instagram: { run: () => say('📸 https://www.instagram.com/satt.token/') },
  insta: { alias: 'instagram' },
  ig: { alias: 'instagram' },
  tiktok: { run: () => say('🎵 https://www.tiktok.com/@satt_token') },
  facebook: { run: () => say('📘 https://www.facebook.com/SaTT.Token/') },
  fb: { alias: 'facebook' },
  telegram: { run: () => say('✈️ https://t.me/satttoken') },
  creators: { run: () => say(`🎥 Creators: join an open campaign, post, get paid for verified results (80% after 48h). → ${link(tw.pages.creators)}`) },
  createurs: { alias: 'creators' },
  earn: { alias: 'creators' },
  brands: { run: () => say(`📣 Brands: fund an AdPool, pay only for verified results, unspent budget is refunded. → ${link(tw.pages.brands)}`) },
  marques: { alias: 'brands' },
  clipping: { run: () => say(`✂️ Clipping: pay clippers per 1,000 views to turn your streams into shorts. → ${link(tw.pages.clipping)}`) },
  how: { run: () => say(`How SaTT works → ${link(tw.pages.how)}`) },
  nocrypto: { run: () => say(`No crypto needed: your account is your e-mail and your balance is in dollars. → ${link(tw.pages.nocrypto)}`) },
  pools: {
    run: async () => {
      const pools = await openPools().catch(() => []);
      if (!pools.length) return say(`No open campaign right now. See them all → ${link(config.siteUrl)}`);
      say(`💰 Open campaigns: ${pools.slice(0, 3).map((p) => `${p.name} → ${link(p.url)}`).join(' | ')}${pools.length > 3 ? ` (+${pools.length - 3} more on ${link(config.siteUrl)})` : ''}`);
    },
  },
  adpools: { alias: 'pools' },
  campaigns: { alias: 'pools' },
  news: {
    run: () => {
      const n = promoFeed.read().slice(-3).reverse();
      if (!n.length) return say(`Latest news on ${link(config.siteUrl)} and Discord ${link(tw.discordInvite)}`);
      say(`🆕 Latest: ${n.map((i) => `${i.title || i.platform} → ${link(i.url)}`).join(' | ')}`);
    },
  },
  latest: { alias: 'news' },
  rules: { run: () => say('📜 Chat rules: be respectful, no insults, no spam or caps, no links (ask a mod), no selling or DMs requests. The team never DMs you first. Warnings → 5 min → 15 min → 60 min timeouts; scams = ban.') },
  regles: { alias: 'rules' },
  ask: { run: (e, args) => (args.length ? answer(e, args.join(' '), { force: true }) : say(`Usage: !ask how do creators get paid?`)) },
  question: { alias: 'ask' },
  points: {
    run: (e, args) => {
      const t = args[0] ? findByName(args[0]) : { ...viewer(e.chatterId, e.chatterName) };
      if (!t) return say(`I don't know ${args[0]} yet.`);
      say(`💜 ${t.name} has ${t.points} ${P.name} (${fmtDuration(t.minutes * 60000)} watched).`);
    },
  },
  top: {
    run: () => {
      const top = Object.values(viewers).filter((v) => v.name !== botLogin && v.name !== channelLogin).sort((a, b) => b.points - a.points).slice(0, 5);
      say(top.length ? `🏆 Top ${P.name}: ${top.map((v, i) => `${i + 1}. ${v.name} (${v.points})`).join(' · ')}` : 'Nobody has points yet. Stay and chat!');
    },
  },
  leaderboard: { alias: 'top' },
  give: {
    run: (e, args) => {
      const t = findByName(args[0]);
      const n = parseInt(args[1], 10);
      const me = viewer(e.chatterId, e.chatterName);
      if (!t || !(n > 0)) return say('Usage: !give @name 100');
      if (t.id === e.chatterId) return;
      if (me.points < n) return say(`@${e.chatterDisplayName} you only have ${me.points} ${P.name}.`);
      addPoints(e.chatterId, e.chatterName, -n);
      addPoints(t.id, t.name, n);
      say(`🎁 ${e.chatterDisplayName} gave ${n} ${P.name} to ${t.name}!`);
    },
  },
  watchtime: {
    run: (e, args) => {
      const t = args[0] ? findByName(args[0]) : viewer(e.chatterId, e.chatterName);
      if (!t) return say(`I don't know ${args[0]} yet.`);
      say(`⏱️ ${t.name} watched ${fmtDuration(t.minutes * 60000)} of SaTT lives and sent ${t.messages} messages.`);
    },
  },
  uptime: { run: () => say(live ? `🔴 Live for ${fmtDuration(Date.now() - live.startDate.getTime())}.` : `Offline right now. Follow to get notified! Meanwhile: ${link(config.siteUrl)}`) },
  followage: {
    run: async (e, args) => {
      const t = args[0] ? findByName(args[0]) || (await api.users.getUserByName(args[0].replace('@', '')).then((u) => u && { id: u.id, name: u.name })) : { id: e.chatterId, name: e.chatterDisplayName };
      if (!t) return say(`I can't find ${args[0]}.`);
      const res = await asBot((ctx) => ctx.channels.getChannelFollowers(channelId, t.id)).catch(() => null);
      const f = res?.data?.[0];
      say(f ? `💜 ${t.name} has been following for ${fmtDuration(Date.now() - f.followDate.getTime())}.` : `${t.name} doesn't follow yet. Hit the 💜 Follow button!`);
    },
  },
  trivia: { mod: false, run: () => (trivia ? say(`Current question: ${trivia.q}`) : startTrivia()) },
  quiz: { alias: 'trivia' },
  roll: {
    run: (e, args) => {
      const max = Math.min(Math.max(parseInt(args[0], 10) || 100, 2), 1000000);
      say(`🎲 ${e.chatterDisplayName} rolls ${1 + Math.floor(Math.random() * max)} (1-${max})`);
    },
  },
  '8ball': {
    run: (e, args) => {
      if (!args.length) return say('Ask me a yes/no question: !8ball will SaTT be on my feed today?');
      say(`🎱 ${pick(['Yes!', 'Definitely.', 'Without a doubt.', 'Ask again later.', 'Better not tell you now.', 'Very doubtful.', 'My sources say no.', 'Signs point to yes.', 'Only if it\'s verified 😉', 'Absolutely, post it on SaTT!'])}`);
    },
  },
  flip: {
    run: (e, args) => {
      if (gameCooldown(e)) return;
      const me = viewer(e.chatterId, e.chatterName);
      const bet = parseBet(args[0] ?? '', me.points);
      if (!(bet >= tw.games.minBet)) return say(`@${e.chatterDisplayName} usage: !flip <amount|half|all> (min ${tw.games.minBet}). You have ${me.points} ${P.name}.`);
      if (bet > me.points) return say(`@${e.chatterDisplayName} you only have ${me.points} ${P.name}.`);
      const win = Math.random() < 0.5;
      const total = addPoints(e.chatterId, e.chatterName, win ? bet : -bet);
      say(win ? `🪙 Heads! @${e.chatterDisplayName} wins ${bet} ${P.name} (now ${total}).` : `🪙 Tails… @${e.chatterDisplayName} loses ${bet} ${P.name} (now ${total}).`);
    },
  },
  duel: {
    run: (e, args) => {
      const t = findByName(args[0]);
      const me = viewer(e.chatterId, e.chatterName);
      const amount = parseBet(args[1] ?? '', me.points);
      if (!t || !(amount >= tw.games.minBet)) return say(`Usage: !duel @name ${tw.games.minBet * 10}`);
      if (t.id === e.chatterId) return;
      if (me.points < amount || viewers[t.id].points < amount) return say(`Both players need ${amount} ${P.name}.`);
      duels.set(t.id, { from: e.chatterId, fromName: e.chatterDisplayName, amount, t: Date.now() });
      say(`⚔️ ${e.chatterDisplayName} challenges ${t.name} for ${amount} ${P.name}! @${t.name} type !accept or !decline (60s).`);
    },
  },
  accept: {
    run: (e) => {
      const d = duels.get(e.chatterId);
      if (!d || Date.now() - d.t > tw.games.duelTimeoutMs) return duels.delete(e.chatterId);
      duels.delete(e.chatterId);
      const a = viewer(d.from);
      const b = viewer(e.chatterId, e.chatterName);
      if (a.points < d.amount || b.points < d.amount) return say('Duel cancelled: not enough points.');
      const aWins = Math.random() < 0.5;
      addPoints(d.from, null, aWins ? d.amount : -d.amount);
      addPoints(e.chatterId, e.chatterName, aWins ? -d.amount : d.amount);
      say(`⚔️ ${aWins ? d.fromName : e.chatterDisplayName} wins the duel and takes ${d.amount} ${P.name}!`);
    },
  },
  decline: { run: (e) => duels.delete(e.chatterId) && say(`${e.chatterDisplayName} declined the duel.`) },
  quote: {
    run: (e, args) => {
      if (!quotes.length) return say('No quotes yet. Mods can add one: !addquote text');
      const n = parseInt(args[0], 10);
      const i = n >= 1 && n <= quotes.length ? n - 1 : Math.floor(Math.random() * quotes.length);
      say(`💬 #${i + 1}: "${quotes[i].text}" (${quotes[i].date})`);
    },
  },
  lurk: { run: (e) => say(`👀 ${e.chatterDisplayName} is lurking. Enjoy the stream, you still earn ${P.name}!`) },

  // --- Modérateurs ---
  permit: {
    mod: true,
    run: (e, args) => {
      const n = String(args[0] || '').replace('@', '').toLowerCase();
      if (!n) return;
      permits.set(n, Date.now() + tw.permitSeconds * 1000);
      say(`✅ @${n} can post one link in the next ${tw.permitSeconds} seconds.`);
    },
  },
  pardon: {
    mod: true,
    run: (e, args) => {
      const t = findByName(args[0]);
      if (!t) return say(`I don't know ${args[0]}.`);
      delete warns[t.id];
      store.touch('warnings');
      say(`🕊️ ${t.name}'s warnings were cleared.`);
    },
  },
  warnings: {
    mod: true,
    run: (e, args) => {
      const t = findByName(args[0]);
      const list = t ? warns[t.id] || [] : [];
      say(t ? `${t.name}: ${list.length} recent offence(s)${list.length ? ': ' + list.slice(-3).map((w) => w.reason).join(', ') : ''}` : 'Usage: !warnings @name');
    },
  },
  addpoints: {
    mod: true,
    run: (e, args) => {
      const t = findByName(args[0]);
      const n = parseInt(args[1], 10);
      if (!t || !Number.isFinite(n)) return say('Usage: !addpoints @name 100 (negative to remove)');
      say(`💜 ${t.name} now has ${addPoints(t.id, t.name, n)} ${P.name}.`);
    },
  },
  so: {
    mod: true,
    run: async (e, args) => {
      const u = await api.users.getUserByName(String(args[0] || '').replace('@', '')).catch(() => null);
      if (!u) return say('Usage: !so @streamer');
      const ch = await api.channels.getChannelInfoById(u.id).catch(() => null);
      say(`📣 Go follow ${u.displayName}${ch?.gameName ? `, last seen playing ${ch.gameName}` : ''} → twitch.tv/${u.name}`);
      asBot((ctx) => ctx.chat.shoutoutUser(channelId, u.id)).catch(() => {});
    },
  },
  shoutout: { alias: 'so' },
  promo: { mod: true, run: () => promoTick(true) },
  addquote: {
    mod: true,
    run: (e, args) => {
      if (!args.length) return say('Usage: !addquote text');
      quotes.push({ text: args.join(' ').slice(0, 300), date: new Date().toISOString().slice(0, 10) });
      store.touch('quotes');
      say(`💬 Quote #${quotes.length} added.`);
    },
  },
  delquote: {
    mod: true,
    run: (e, args) => {
      const n = parseInt(args[0], 10);
      if (!(n >= 1 && n <= quotes.length)) return say('Usage: !delquote 3');
      quotes.splice(n - 1, 1);
      store.touch('quotes');
      say(`Quote #${n} deleted.`);
    },
  },
  // Commandes personnalisées façon Nightbot : {user} = auteur, {touser} = 1er argument, {count} = compteur
  addcom: { mod: true, run: (e, args) => setCustom(args, false) },
  editcom: { mod: true, run: (e, args) => setCustom(args, true) },
  delcom: {
    mod: true,
    run: (e, args) => {
      const name = String(args[0] || '').replace(/^!/, '').toLowerCase();
      if (!customs[name]) return say(`!${name} doesn't exist.`);
      delete customs[name];
      store.touch('commands');
      say(`🗑️ !${name} deleted.`);
    },
  },
};
function setCustom(args, edit) {
  const name = String(args[0] || '').replace(/^!/, '').toLowerCase();
  const text = args.slice(1).join(' ');
  if (!/^[a-z0-9_]{1,25}$/.test(name) || !text) return say(`Usage: !${edit ? 'editcom' : 'addcom'} !name text ({user}, {touser}, {count})`);
  if (BUILTIN[name]) return say(`!${name} is a built-in command.`);
  if (!edit && customs[name]) return say(`!${name} already exists: use !editcom.`);
  if (edit && !customs[name]) return say(`!${name} doesn't exist: use !addcom.`);
  customs[name] = { text: text.slice(0, 450), count: customs[name]?.count || 0 };
  store.touch('commands');
  say(`✅ !${name} ${edit ? 'updated' : 'added'}.`);
}

const permits = new Map();
const lastCmd = new Map();
async function runCommand(e, isMod) {
  const [raw, ...args] = e.messageText.trim().split(/\s+/);
  let name = raw.slice(1).toLowerCase();
  let cmd = BUILTIN[name];
  if (cmd?.alias) cmd = BUILTIN[(name = cmd.alias)];
  if (!cmd && customs[name]) {
    const c = customs[name];
    c.count++;
    store.touch('commands');
    return say(c.text.replace(/\{user\}/g, e.chatterDisplayName).replace(/\{touser\}/g, (args[0] || e.chatterDisplayName).replace('@', '')).replace(/\{count\}/g, c.count));
  }
  if (!cmd || (cmd.mod && !isMod)) return;
  // Même commande au plus toutes les 5 s (sauf pour les modérateurs), pour éviter le spam du bot
  const k = `${name}`;
  if (!isMod && Date.now() - (lastCmd.get(k) || 0) < 5000 && !['accept', 'decline', 'flip', 'give', 'duel'].includes(name)) return;
  lastCmd.set(k, Date.now());
  await cmd.run(e, args);
}

// ---------- Messages du chat ----------
let lastPointMsg = new Map();
async function onMessage(e) {
  if (e.chatterId === botId && sent.has((e.messageText || '').replace(/\s+/g, ' ').trim())) return; // son propre message
  if (e.sourceBroadcasterId && e.sourceBroadcasterId !== channelId) return; // chat partagé : messages d'une autre chaîne
  const badges = e.badges || {};
  const isMod = 'broadcaster' in badges || 'moderator' in badges;
  const text = e.messageText || '';

  if (!isMod) {
    const login = e.chatterName.toLowerCase();
    const permitted = (permits.get(login) || 0) > Date.now();
    let hit = isFlood(e.chatterId, text) ? { reason: 'spam / flood' } : null;
    hit ||= detect(text, e.messageParts || [], { vip: 'vip' in badges, permitted });
    if (hit) return punish(e, hit);
    if (permitted && /\.[a-z]{2,}/i.test(text)) permits.delete(login);
  }
  chatSincePromo++;
  activeSinceTick.add(e.chatterId);
  const v = viewer(e.chatterId, e.chatterName);
  v.messages++;
  if (Date.now() - (lastPointMsg.get(e.chatterId) || 0) > 30000) {
    v.points += P.perMessage;
    lastPointMsg.set(e.chatterId, Date.now());
  }
  if (e.isCheer && e.bits) {
    addPoints(e.chatterId, e.chatterName, e.bits * P.perBit);
    say(`💎 Thank you @${e.chatterDisplayName} for the ${e.bits} bits! +${e.bits * P.perBit} ${P.name}`);
  }

  if (text.startsWith('!')) return runCommand(e, isMod).catch((err) => console.error(`Commande : ${err.message}`));
  checkTrivia(e);

  if (!tw.answerQuestions) return;
  const mentionsBot = botLogin !== channelLogin && new RegExp(`@${botLogin}\\b`, 'i').test(text);
  if (mentionsBot) return answer(e, text.replace(new RegExp(`@${botLogin}`, 'ig'), '').trim(), { force: true });
  if (text.includes('?') && text.length >= 12) answer(e, text).catch(() => {});
}

// ---------- Follows, raids, abonnements ----------
let followBatch = [];
let followTimer = null;
function onFollow(f) {
  if (!tw.welcomeFollowers) return;
  addPoints(f.userId, f.userName, P.follow);
  if (!live) return;
  followBatch.push(f.userDisplayName);
  if (followTimer) return;
  followTimer = setTimeout(() => {
    const names = followBatch.slice(0, 5);
    const more = followBatch.length - names.length;
    say(`💜 Thanks for the follow ${names.join(', ')}${more > 0 ? ` and ${more} more` : ''}! +${P.follow} ${P.name}. Type !commands to see what I can do.`);
    followBatch = [];
    followTimer = null;
  }, 20000);
}

function onNotification(n) {
  const name = n.chatterDisplayName;
  if (n.type === 'raid' && tw.thankRaids) {
    say(`🚨 RAID! Thank you @${n.raiderDisplayName} for raiding with ${n.viewerCount} viewers! Welcome everyone 💜 Go follow them → twitch.tv/${n.raiderName}`);
    asBot((ctx) => ctx.chat.shoutoutUser(channelId, n.raiderId)).catch(() => {});
    discordLog('raid', [{ name: 'From', value: `${n.raiderDisplayName} (${n.viewerCount} viewers)` }], 0x2ecc71);
  } else if (n.type === 'sub' || n.type === 'resub') {
    if (n.chatterId) addPoints(n.chatterId, n.chatterName, P.sub);
    say(`🎉 Thank you @${name} for ${n.type === 'resub' ? `resubscribing (${n.cumulativeMonths} months)` : 'subscribing'}! +${P.sub} ${P.name}`);
  } else if (n.type === 'community_sub_gift') {
    say(`🎁 WOW! @${n.chatterIsAnonymous ? 'An anonymous hero' : name} gifted ${n.amount} subs! Thank you 💜`);
  } else if (n.type === 'sub_gift' && !n.communityGiftId) {
    say(`🎁 Thank you @${name} for gifting a sub to ${n.recipientDisplayName}!`);
  }
}

// ---------- Protections propres à Twitch (AutoMod + termes bloqués), appliquées au démarrage ----------
async function applyChannelSafety() {
  await asBot((ctx) => ctx.moderation.updateAutoModSettings(channelId, { overallLevel: 3 }))
    .then(() => console.log('✅ Twitch : AutoMod de la chaîne au niveau 3'))
    .catch((e) => console.error(`Twitch AutoMod : ${e.message}`));
  try {
    const existing = new Set((await asBot((ctx) => ctx.moderation.getBlockedTerms(channelId, { limit: 100 })).then((r) => r.data)).map((t) => t.text.toLowerCase()));
    let added = 0;
    for (const term of tw.scamPatterns) {
      if (existing.has(term) || term.length < 2) continue;
      await asBot((ctx) => ctx.moderation.addBlockedTerm(channelId, term));
      added++;
      await sleep(300);
    }
    console.log(`✅ Twitch : ${existing.size + added} termes bloqués par Twitch (${added} ajoutés)`);
  } catch (e) {
    console.error(`Twitch termes bloqués : ${e.message}`);
  }
}

async function liveTick() {
  const s = await api.streams.getStreamByUserId(channelId).catch(() => undefined);
  if (s === undefined) return;
  if (s && !live) console.log(`🔴 Live : ${s.title}`);
  if (!s && live) console.log('⚫ Fin du live');
  live = s;
}

async function main() {
  if (!fs.existsSync(tokenFile)) {
    console.log('Twitch : pas encore connecté. Lance : sudo satt-twitch-login');
    process.exit(0);
  }
  const listener = await connect();
  listener.onChannelChatMessage(channelId, botId, (e) => onMessage(e).catch((err) => console.error(`Message : ${err.message}`)));
  listener.onChannelChatNotification(channelId, botId, (n) => {
    try {
      onNotification(n);
    } catch (err) {
      console.error(`Notification : ${err.message}`);
    }
  });
  listener.onChannelFollow(channelId, botId, onFollow);
  listener.start();

  if (!state.feedSeen) state.feedSeen = Date.now();
  await liveTick();
  setInterval(liveTick, 60000);
  setInterval(feedTick, 60000);
  setInterval(pointsTick, P.tickMinutes * 60000);
  setInterval(() => promoTick().catch(() => {}), tw.promo.everyMinutes * 60000);
  applyChannelSafety();
  console.log(`Connecté en tant que ${botLogin} sur le chat Twitch de ${channelLogin}${live ? ' (en live)' : ''}`);
  console.log(`✅ Twitch : modération, FAQ${ai.enabled() ? ' + IA' : ''}, promo, ${P.name}, jeux, ${Object.keys(customs).length} commandes perso`);
}

process.on('unhandledRejection', (e) => console.error(`Erreur : ${e?.message || e}`));
main().catch((e) => {
  console.error(`Twitch : ${e.message}`);
  process.exit(1);
});
