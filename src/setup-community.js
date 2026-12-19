// Prépare les fonctions de communauté : rôles (alertes, niveaux), salon vitrine, bouton d'alertes.
// Relançable sans risque : `npm run setup-community`.
const { REST, Routes } = require('discord.js');
const config = require('./config');
const { alertsPanel } = require('./community');

const cfg = config.community;
const G = config.guildId;
const rest = new REST().setToken(config.token);

async function pinClean(channelId, messageId) {
  await rest.put(Routes.channelPin(channelId, messageId)).catch(() => {});
  const recent = await rest.get(Routes.channelMessages(channelId), { query: new URLSearchParams({ limit: '10' }) });
  for (const m of recent) if (m.type === 6) await rest.delete(Routes.channelMessage(channelId, m.id)).catch(() => {});
}

(async () => {
  // Rôles sans aucun droit : ils servent seulement d'étiquette (et de cible pour les mentions).
  const roles = await rest.get(Routes.guildRoles(G));
  for (const name of [cfg.alertsRole, ...Object.values(cfg.levels.rewards)]) {
    if (roles.some((r) => r.name === name)) continue;
    await rest.post(Routes.guildRoles(G), { body: { name, permissions: '0', hoist: false, mentionable: false } });
    console.log(`rôle créé : ${name}`);
  }

  const channels = await rest.get(Routes.guildChannels(G));
  let showcase = channels.find((c) => c.name === cfg.showcase.channel);
  if (!showcase) {
    const creators = channels.find((c) => c.name === 'creators');
    showcase = await rest.post(Routes.guildChannels(G), {
      body: {
        name: cfg.showcase.channel,
        type: 0,
        parent_id: creators?.parent_id,
        rate_limit_per_user: 30,
        topic: 'Creators: share your best SaTT campaign post. The community votes with 👍 and 🔥, and the top post of the week is celebrated.',
      },
    });
    if (creators) await rest.patch(Routes.guildChannels(G), { body: [{ id: showcase.id, position: creators.position + 1 }] }).catch(() => {});
    const intro = await rest.post(Routes.channelMessages(showcase.id), {
      body: {
        embeds: [
          {
            color: 0xf9cd0b,
            title: '🏆 Creator showcase',
            description:
              'Share the link to your best post made for a SaTT campaign (X, Instagram, TikTok, YouTube…).\n\n' +
              '• one post per message, with its link\n' +
              '• vote for the posts you like with 👍 and 🔥\n' +
              '• every Monday, the most voted post becomes **Post of the week**\n\n' +
              'Only posts about SaTT campaigns. Anything else is treated as advertising.',
          },
        ],
      },
    });
    await pinClean(showcase.id, intro.id);
    console.log(`salon créé : #${showcase.name}`);
  }

  const campaigns = channels.find((c) => c.name === 'campaigns');
  if (!campaigns) throw new Error('Salon #campaigns introuvable');
  const title = alertsPanel().embeds[0].title;
  const old = await rest.get(Routes.channelMessages(campaigns.id), { query: new URLSearchParams({ limit: '50' }) });
  for (const m of old) if (m.author.id === config.clientId && m.embeds[0]?.title === title) await rest.delete(Routes.channelMessage(campaigns.id, m.id));
  const panel = await rest.post(Routes.channelMessages(campaigns.id), { body: alertsPanel() });
  await pinClean(campaigns.id, panel.id);
  console.log('✅ Communauté prête : rôles, #creator-showcase, bouton d’alertes dans #campaigns');
})().catch((err) => {
  console.error('❌ Échec :', err.rawError ? JSON.stringify(err.rawError).slice(0, 300) : err.message);
  process.exit(1);
});
