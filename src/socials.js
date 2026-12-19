// Fil des réseaux sociaux : chaque publication SaTT est annoncée dans un salon dédié,
// avec une grande carte cliquable. Sources : Twitch (live), YouTube et flux RSS (X, Instagram, TikTok, Facebook…).
const fs = require('fs');
const path = require('path');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('./config');
const promoFeed = require('./promo-feed');

const cfg = config.socials;

const PLATFORMS = {
  twitch: { label: 'Twitch', color: 0x9146ff, emoji: '🔴', headline: 'is LIVE on Twitch!', button: 'Watch the live' },
  youtube: { label: 'YouTube', color: 0xff0000, emoji: '▶️', headline: 'posted a new video on YouTube', button: 'Watch the video' },
  x: { label: 'X', color: 0x14171a, emoji: '✖️', headline: 'posted on X', button: 'View the post' },
  instagram: { label: 'Instagram', color: 0xe1306c, emoji: '📸', headline: 'posted on Instagram', button: 'View on Instagram' },
  tiktok: { label: 'TikTok', color: 0xfe2c55, emoji: '🎵', headline: 'posted a new TikTok', button: 'Watch on TikTok' },
  facebook: { label: 'Facebook', color: 0x1877f2, emoji: '📘', headline: 'posted on Facebook', button: 'View on Facebook' },
  linkedin: { label: 'LinkedIn', color: 0x0a66c2, emoji: '💼', headline: 'posted on LinkedIn', button: 'View on LinkedIn' },
  telegram: { label: 'Telegram', color: 0x26a5e4, emoji: '✈️', headline: 'posted on Telegram', button: 'Open Telegram' },
  satt: { label: 'satt.com', color: 0xec4899, emoji: '🌐', headline: 'published something new on satt.com', button: 'Read on satt.com' },
  other: { label: 'the web', color: 0x4048ff, emoji: '🔗', headline: 'shared something new', button: 'Open the link' },
};

function buildPost({ platform, url, title, description, image }) {
  const p = PLATFORMS[platform] ?? PLATFORMS.other;
  const lines = [];
  if (title) lines.push(`**${title.slice(0, 300)}**`);
  if (description) lines.push(description.slice(0, 600));
  lines.push(`[${p.button} →](${url})`);

  const embed = new EmbedBuilder()
    .setColor(p.color)
    .setAuthor({ name: `${cfg.brand} on ${p.label}`, url })
    .setTitle(`${p.emoji} ${cfg.brand} ${p.headline}`)
    .setURL(url)
    .setDescription(lines.join('\n\n'))
    .setTimestamp();
  if (image) embed.setImage(image);

  const button = new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(url).setLabel(p.button).setEmoji(p.emoji);
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] };
}

async function post(client, payload) {
  const guild = client.guilds.cache.get(config.guildId);
  const channel = guild?.channels.cache.find((c) => c.name === cfg.channelName && c.isTextBased());
  if (!channel) throw new Error(`Salon #${cfg.channelName} introuvable`);
  return channel.send(payload);
}

const decode = (s) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .trim();
const stripHtml = (s) => decode(s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

// Titre, description et image d'aperçu d'une page (balises Open Graph), si le site les fournit.
async function fetchPreview(url) {
  try {
    const res = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)' },
      signal: AbortSignal.timeout(8000),
    });
    const html = (await res.text()).slice(0, 400000);
    const meta = (prop) => {
      const m =
        html.match(new RegExp(`<meta[^>]+(?:property|name)=["']${prop}["'][^>]+content=["']([^"']+)["']`, 'i')) ||
        html.match(new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name)=["']${prop}["']`, 'i'));
      return m ? decode(m[1]) : undefined;
    };
    return { title: meta('og:title'), description: meta('og:description'), image: meta('og:image') };
  } catch {
    return {};
  }
}

function parseFeed(xml) {
  const blocks = xml.match(/<(item|entry)[\s>][\s\S]*?<\/\1>/g) || [];
  return blocks
    .map((b) => {
      const tag = (t) => {
        const m = b.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`, 'i'));
        return m ? decode(m[1]) : undefined;
      };
      const link = tag('link') || (b.match(/<link[^>]+href=["']([^"']+)["']/i) || [])[1];
      const image =
        (b.match(/<(?:media:thumbnail|media:content|enclosure)[^>]+url=["']([^"']+)["']/i) || [])[1] ||
        (decode(b).match(/<img[^>]+src=["']([^"']+)["']/i) || [])[1];
      return {
        id: tag('guid') || tag('id') || link,
        title: stripHtml(tag('title') || ''),
        link,
        image: image && decode(image),
        description: stripHtml(tag('media:description') || tag('description') || tag('summary') || ''),
      };
    })
    .filter((i) => i.id && i.link);
}

// Mémoire de ce qui a déjà été annoncé
const stateFile = path.join(__dirname, '..', 'data', 'socials.json');
let state = { seen: {}, twitchLive: null };
try {
  state = { ...state, ...JSON.parse(fs.readFileSync(stateFile, 'utf8')) };
} catch {}
function saveState() {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state));
}

function allFeeds() {
  const feeds = [...cfg.feeds];
  if (cfg.youtubeChannelId) feeds.push({ platform: 'youtube', url: `https://www.youtube.com/feeds/videos.xml?channel_id=${cfg.youtubeChannelId}` });
  return feeds;
}

async function pollFeed(client, feed) {
  const res = await fetch(feed.url, { headers: { 'User-Agent': 'SaTT-Guardian' }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const items = parseFeed(await res.text());
  const known = state.seen[feed.url];
  // Premier passage : on mémorise l'existant sans rien publier (pas d'avalanche de vieux posts).
  if (!known) {
    state.seen[feed.url] = items.map((i) => i.id);
    return saveState();
  }
  const fresh = items.filter((i) => !known.includes(i.id)).reverse();
  for (const item of fresh) {
    const samePlace = item.title && item.description.startsWith(item.title);
    await post(client, buildPost({ platform: feed.platform, url: item.link, title: item.title, description: samePlace ? '' : item.description, image: item.image }));
    known.push(item.id);
  }
  if (fresh.length) {
    state.seen[feed.url] = known.slice(-300);
    saveState();
  }
}

// Annonce les éléments jamais vus d'une source (premier passage : on mémorise sans rien publier).
async function announceNew(client, key, platform, items) {
  const known = state.seen[key];
  if (!known) {
    state.seen[key] = items.map((i) => i.id);
    return saveState();
  }
  const fresh = items.filter((i) => !known.includes(i.id)).reverse();
  for (const item of fresh) {
    await post(client, buildPost({ platform, url: item.link, title: item.title, description: item.description, image: item.image }));
    known.push(item.id);
    promoFeed.add({ kind: 'post', platform, title: item.title, url: item.link });
  }
  if (fresh.length) {
    state.seen[key] = known.slice(-500);
    saveState();
  }
}

// Nouvelles pages de satt.com (guides, roadmap…), d'après le sitemap du site. Les pools ont déjà leur annonce (pools.js).
const SITE_SKIP = /^\/(pools|campaigns|creators|gigs|tokens|explore|account|admin|email|privacy|terms|legal|data-deletion|recover)\//;
async function pollSite(client) {
  const xml = await (await fetch(`${config.siteUrl}/sitemap.xml`, { signal: AbortSignal.timeout(20000) })).text();
  const urls = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim()).filter((u) => !SITE_SKIP.test(new URL(u).pathname + '/'));
  const known = state.seen.site;
  const items = [];
  for (const url of urls) {
    if (known && !known.includes(url)) {
      const pv = await fetchPreview(url);
      items.push({ id: url, link: url, title: pv.title, description: pv.description, image: pv.image });
    } else items.push({ id: url, link: url });
  }
  await announceNew(client, 'site', 'satt', items.reverse());
}

// Facebook et Instagram : API officielle de Meta, avec le jeton de la Page SaTT (META_PAGE_TOKEN dans .env).
const GRAPH = 'https://graph.facebook.com';
async function graph(pathAndQuery) {
  const sep = pathAndQuery.includes('?') ? '&' : '?';
  const r = await fetch(`${GRAPH}/${pathAndQuery}${sep}access_token=${encodeURIComponent(process.env.META_PAGE_TOKEN)}`, { signal: AbortSignal.timeout(15000) });
  const j = await r.json();
  if (j.error) throw new Error(j.error.message);
  return j;
}
const firstLine = (t = '') => t.split('\n')[0].slice(0, 200);
async function pollFacebook(client) {
  const j = await graph('me/posts?fields=id,message,permalink_url,full_picture&limit=10');
  const items = (j.data || []).filter((p) => p.permalink_url).map((p) => ({ id: p.id, link: p.permalink_url, title: firstLine(p.message), description: (p.message || '').split('\n').slice(1).join('\n').trim(), image: p.full_picture }));
  await announceNew(client, 'facebook', 'facebook', items);
}
let igId;
async function pollInstagram(client) {
  if (igId === undefined) igId = (await graph('me?fields=instagram_business_account')).instagram_business_account?.id || null;
  if (!igId) return;
  const j = await graph(`${igId}/media?fields=id,caption,permalink,media_url,thumbnail_url,media_type&limit=10`);
  const items = (j.data || []).map((m) => ({ id: m.id, link: m.permalink, title: firstLine(m.caption), description: (m.caption || '').split('\n').slice(1).join('\n').trim(), image: m.media_type === 'VIDEO' ? m.thumbnail_url : m.media_url }));
  await announceNew(client, 'instagram', 'instagram', items);
}

let twitchToken;
let twitchTokenExpiry = 0;
async function pollTwitch(client) {
  const id = process.env.TWITCH_CLIENT_ID;
  const secret = process.env.TWITCH_CLIENT_SECRET;
  if (Date.now() > twitchTokenExpiry) {
    const r = await fetch(`https://id.twitch.tv/oauth2/token?client_id=${id}&client_secret=${secret}&grant_type=client_credentials`, { method: 'POST' });
    const j = await r.json();
    if (!j.access_token) throw new Error(`authentification refusée (${j.message || r.status})`);
    twitchToken = j.access_token;
    twitchTokenExpiry = Date.now() + (j.expires_in - 300) * 1000;
  }
  const r = await fetch(`https://api.twitch.tv/helix/streams?user_login=${encodeURIComponent(cfg.twitchLogin)}`, {
    headers: { 'Client-Id': id, Authorization: `Bearer ${twitchToken}` },
  });
  const stream = (await r.json()).data?.[0];
  if (!stream || state.twitchLive === stream.id) return;
  state.twitchLive = stream.id;
  saveState();
  await post(
    client,
    buildPost({
      platform: 'twitch',
      url: `https://www.twitch.tv/${cfg.twitchLogin}`,
      title: stream.title,
      description: stream.game_name ? `Category: ${stream.game_name}` : '',
      image: `${stream.thumbnail_url.replace('{width}', '1280').replace('{height}', '720')}?t=${Date.now()}`,
    }),
  );
}

function start(client) {
  const feeds = allFeeds();
  const twitch = cfg.twitchLogin && process.env.TWITCH_CLIENT_ID && process.env.TWITCH_CLIENT_SECRET;
  const meta = !!process.env.META_PAGE_TOKEN;
  const sources = [];
  if (cfg.announceSite) sources.push(['satt.com', pollSite]);
  if (meta) sources.push(['Facebook', pollFacebook], ['Instagram', pollInstagram]);
  const runFeeds = () => {
    feeds.forEach((f) => pollFeed(client, f).catch((e) => console.error(`Flux ${f.platform}: ${e.message}`)));
    sources.forEach(([name, fn]) => fn(client).catch((e) => console.error(`${name}: ${e.message}`)));
  };
  runFeeds();
  setInterval(runFeeds, cfg.pollMinutes * 60000);
  if (twitch) {
    const runTwitch = () => pollTwitch(client).catch((e) => console.error(`Twitch: ${e.message}`));
    runTwitch();
    setInterval(runTwitch, 60000);
  }
  console.log(`✅ Réseaux sociaux : ${feeds.length} flux${cfg.announceSite ? ' + satt.com' : ''}${meta ? ' + Facebook + Instagram' : ''}${twitch ? ' + Twitch live' : ''}`);
}

module.exports = { PLATFORMS, buildPost, post, fetchPreview, start };
