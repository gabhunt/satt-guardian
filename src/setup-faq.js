// Ouvre le salon FAQ aux questions et y publie le menu des questions. Relançable : `npm run setup-faq`.
const { REST, Routes } = require('discord.js');
const config = require('./config');
const { buildPanel } = require('./faq');

const G = config.guildId;
const rest = new REST().setToken(config.token);

(async () => {
  const channels = await rest.get(Routes.guildChannels(G));
  const faq = channels.find((c) => c.name === 'faq');
  if (!faq) throw new Error('Salon #faq introuvable');
  await rest.patch(Routes.channel(faq.id), {
    body: { topic: 'Ask anything about SaTT: SaTT Guardian answers from the official website, in English or French.', rate_limit_per_user: 10, permission_overwrites: [] },
  });
  const messages = await rest.get(Routes.channelMessages(faq.id), { query: new URLSearchParams({ limit: '50' }) });
  for (const m of messages) {
    if (m.author.id === config.clientId && m.components?.length) await rest.delete(Routes.channelMessage(faq.id, m.id));
  }
  const panel = await rest.post(Routes.channelMessages(faq.id), { body: buildPanel() });
  await rest.put(Routes.channelPin(faq.id, panel.id)).catch(() => {});
  // Discord ajoute un message « a épinglé un message » : on le retire pour garder le salon propre.
  const recent = await rest.get(Routes.channelMessages(faq.id), { query: new URLSearchParams({ limit: '10' }) });
  for (const m of recent) if (m.type === 6) await rest.delete(Routes.channelMessage(faq.id, m.id)).catch(() => {});
  console.log('✅ Salon #faq prêt');
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
