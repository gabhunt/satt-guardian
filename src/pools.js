// Annonce chaque nouvelle campagne (ad pool) créée sur la plateforme SaTT dans les salons configurés.
const fs = require('fs');
const path = require('path');
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('./config');
const promoFeed = require('./promo-feed');

const cfg = config.pools;
const stateFile = path.join(__dirname, '..', 'data', 'pools.json');
let state = { total: null };
try {
  state = JSON.parse(fs.readFileSync(stateFile, 'utf8'));
} catch {}
function saveState() {
  fs.mkdirSync(path.dirname(stateFile), { recursive: true });
  fs.writeFileSync(stateFile, JSON.stringify(state));
}

const httpsUrl = (u) => (typeof u === 'string' && /^https:\/\/\S+$/.test(u) ? u : null);
const NETWORKS = { twitter: 'X', x: 'X', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', facebook: 'Facebook', twitch: 'Twitch', linkedin: 'LinkedIn' };

function buildCard(c, audience) {
  const { record, info = {}, meta } = c;
  const url = `${config.siteUrl}/campaigns/${record.adpool}`;
  const color = /^#[0-9a-f]{6}$/i.test(meta?.brandColor || '') ? parseInt(meta.brandColor.slice(1), 16) : 0x4048ff;
  const platforms = (info.dataUrl || '').match(/platforms=([\w,]+)/);
  const networks = (platforms ? platforms[1].split(',') : []).filter(Boolean).map((n) => NETWORKS[n] || n);

  const text = [meta?.tagline, meta?.description].filter(Boolean).join('\n\n').slice(0, 900);
  const embed = new EmbedBuilder()
    .setColor(color)
    .setAuthor({ name: audience === 'creators' ? '🚀 New campaign: earn by posting' : '📣 A new campaign just launched on SaTT' })
    .setTitle(record.name.slice(0, 256))
    .setURL(url)
    .setTimestamp();
  if (text) embed.setDescription(text);
  embed.addFields({ name: 'Reward model', value: info.isBounty ? 'Pay per post' : 'Pay per performance', inline: true });
  if (networks.length) embed.addFields({ name: 'Networks', value: networks.join(', '), inline: true });
  if (Number(info.endDate)) embed.addFields({ name: 'Ends', value: `<t:${Number(info.endDate)}:R>`, inline: true });
  if (httpsUrl(meta?.imageUrl)) embed.setImage(meta.imageUrl);
  if (httpsUrl(meta?.logoUrl)) embed.setThumbnail(meta.logoUrl);

  const buttons = [
    new ButtonBuilder()
      .setStyle(ButtonStyle.Link)
      .setURL(url)
      .setLabel(audience === 'creators' ? 'Join the campaign' : 'View the campaign'),
  ];
  if (audience !== 'creators') {
    buttons.push(new ButtonBuilder().setStyle(ButtonStyle.Link).setURL(`${config.siteUrl}/create`).setLabel('Create your own campaign'));
  }
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(buttons)] };
}

async function fetchPools(offset, limit) {
  const res = await fetch(`${config.siteUrl}/api/adpools?offset=${offset}&limit=${limit}`, { signal: AbortSignal.timeout(20000) });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

async function poll(client) {
  const { total } = await fetchPools(0, 1);
  // Premier passage : on retient le nombre actuel sans annoncer les campagnes existantes.
  if (state.total === null || total < state.total) {
    state.total = total;
    return saveState();
  }
  if (total === state.total) return;

  const { campaigns } = await fetchPools(state.total, Math.min(total - state.total, 100));
  const guild = client.guilds.cache.get(config.guildId);
  for (const c of campaigns) {
    const blob = `${c.record.name} ${c.meta?.tagline || ''} ${c.meta?.description || ''}`;
    if (!cfg.ignore.test(blob)) {
      promoFeed.add({ kind: 'pool', platform: 'satt', title: c.record.name, url: `${config.siteUrl}/campaigns/${c.record.adpool}` });
      for (const name of cfg.channels) {
        const channel = guild?.channels.cache.find((ch) => ch.name === name && ch.isTextBased());
        if (!channel) continue;
        const card = buildCard(c, name);
        // Dans #campaigns, on prévient les membres qui ont demandé les alertes.
        const alerts = name === 'campaigns' && guild.roles.cache.find((r) => r.name === config.community.alertsRole);
        if (alerts) Object.assign(card, { content: `${alerts} A new campaign is live!`, allowedMentions: { roles: [alerts.id] } });
        await channel.send(card).catch((e) => console.error(`Pools #${name}: ${e.message}`));
      }
    }
    state.total += 1;
    saveState();
  }
}

function start(client) {
  if (cfg.enabled === false) return console.log('ℹ️ Campagnes : désactivé (config.pools.enabled)');
  const run = () => poll(client).catch((e) => console.error(`Pools: ${e.message}`));
  run();
  setInterval(run, cfg.pollMinutes * 60000);
  console.log(`✅ Campagnes : nouvelles pools annoncées dans ${cfg.channels.map((c) => '#' + c).join(', ')}`);
}

module.exports = { start, buildCard, fetchPools };
