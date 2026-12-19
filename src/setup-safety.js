// Publie (ou met à jour) et épingle le guide de sécurité dans #scam-alerts. Lancer : npm run setup-safety
const config = require('./config');

const api = async (method, route, body) => {
  const res = await fetch(`https://discord.com/api/v10${route}`, {
    method,
    headers: { Authorization: `Bot ${config.token}`, 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`${method} ${route}: ${res.status} ${await res.text()}`);
  return res.status === 204 ? null : res.json();
};

const TITLE = '🛡️ How to stay safe on the SaTT Discord';
const embed = {
  color: 0xe74c3c,
  title: TITLE,
  description: [
    '**The SaTT team will NEVER:**',
    '• send you a private message first',
    '• ask for your password, seed phrase or private key',
    '• ask you to "connect", "validate" or "sync" your wallet on a website',
    '• ask you to pay to receive a prize, an airdrop or support',
    '',
    '**Real help only happens here:**',
    '• a private ticket opened with the button in the support channel',
    '• by email: **support@satt.com** or **contact@satt.com**',
    `• on the official website: **${config.siteUrl}**`,
    '',
    '**How scammers work:**',
    '• a member named "Support", "Admin" or "SaTT Team" writes to you in private',
    '• a link that looks like satt.com but is not (always check the address)',
    '• a promise of free tokens, doubled crypto or guaranteed profit',
    '',
    '**If someone contacts you:** do not answer, do not click, and use `/report` to warn the moderators (only they see it).',
  ].join('\n'),
  footer: { text: 'Scammers are banned immediately. Staff members appear at the top of the member list.' },
};

(async () => {
  const channels = await api('GET', `/guilds/${config.guildId}/channels`);
  const channel = channels.find((c) => c.name === 'scam-alerts');
  if (!channel) throw new Error('Salon #scam-alerts introuvable');
  const messages = await api('GET', `/channels/${channel.id}/messages?limit=50`);
  const existing = messages.find((m) => m.author.id === config.clientId && m.embeds[0]?.title === TITLE);
  const message = existing
    ? await api('PATCH', `/channels/${channel.id}/messages/${existing.id}`, { embeds: [embed] })
    : await api('POST', `/channels/${channel.id}/messages`, { embeds: [embed] });
  if (!message.pinned) await api('PUT', `/channels/${channel.id}/pins/${message.id}`);
  // Retire la notification « a épinglé un message ».
  for (const m of await api('GET', `/channels/${channel.id}/messages?limit=10`)) {
    if (m.type === 6) await api('DELETE', `/channels/${channel.id}/messages/${m.id}`).catch(() => {});
  }
  console.log(`✅ Guide de sécurité ${existing ? 'mis à jour' : 'publié'} et épinglé dans #scam-alerts`);
})().catch((e) => {
  console.error(`❌ ${e.message}`);
  process.exit(1);
});
