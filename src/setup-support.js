// Publie dans #support le bouton d'ouverture de ticket. Relançable : `npm run setup-support`.
const { REST, Routes } = require('discord.js');
const config = require('./config');
const { buildPanel } = require('./tickets');

const rest = new REST().setToken(config.token);

(async () => {
  const channels = await rest.get(Routes.guildChannels(config.guildId));
  const support = channels.find((c) => c.name === 'support');
  if (!support) throw new Error('Salon #support introuvable');
  const messages = await rest.get(Routes.channelMessages(support.id), { query: new URLSearchParams({ limit: '50' }) });
  for (const m of messages) {
    if (m.author.id === config.clientId && m.components?.length) await rest.delete(Routes.channelMessage(support.id, m.id));
  }
  const panel = await rest.post(Routes.channelMessages(support.id), { body: buildPanel() });
  await rest.put(Routes.channelPin(support.id, panel.id)).catch(() => {});
  // Discord ajoute un message « a épinglé un message » : on le retire pour garder le salon propre.
  const recent = await rest.get(Routes.channelMessages(support.id), { query: new URLSearchParams({ limit: '10' }) });
  for (const m of recent) if (m.type === 6) await rest.delete(Routes.channelMessage(support.id, m.id)).catch(() => {});
  console.log('✅ Bouton de ticket publié dans #support');
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
