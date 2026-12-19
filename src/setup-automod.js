// Configure l'AutoMod intégré de Discord (Paramètres du serveur → AutoMod).
// Ces règles bloquent les messages AVANT leur publication et fonctionnent même si le bot est éteint.
// Quand le bot est en ligne, il ajoute la sanction progressive (voir handleNative dans automod.js).
// Relançable sans risque : `npm run setup-automod` met à jour les règles existantes.
const { REST, Routes } = require('discord.js');
const config = require('./config');

const am = config.automod;
const G = config.guildId;
const rest = new REST().setToken(config.token);

const BLOCK = (text) => ({ type: 1, metadata: { custom_message: text } });
const ALERT = { type: 2, metadata: { channel_id: config.logChannelId } };
const TIMEOUT = (seconds) => ({ type: 3, metadata: { duration_seconds: seconds } });
const clean = (list) => [...new Set(list.map((p) => p.trim().toLowerCase()).filter((p) => p && p.length <= 60))];

const RULES = [
  {
    name: 'SaTT: bad words',
    trigger_type: 4, // listes de Discord : grossièretés, contenu sexuel, insultes discriminatoires
    trigger_metadata: { presets: [1, 2, 3], allow_list: clean(am.badWordsAllow) },
    actions: [BLOCK('Blocked: inappropriate language. Please read the rules.'), ALERT],
  },
  {
    name: 'SaTT: spam',
    trigger_type: 3, // spam détecté par Discord
    trigger_metadata: {},
    actions: [BLOCK('Blocked: this message looks like spam.'), ALERT],
  },
  {
    name: 'SaTT: mass mentions',
    trigger_type: 5,
    trigger_metadata: { mention_total_limit: am.maxMentions, mention_raid_protection_enabled: true },
    actions: [BLOCK('Blocked: too many mentions in one message.'), ALERT],
  },
  {
    name: 'SaTT: scams',
    trigger_type: 1,
    trigger_metadata: {
      keyword_filter: clean(am.scamPatterns),
      // Faux sites SaTT : « satt-airdrop.io », « sattt.com », « claim-satt.com »…
      regex_patterns: ['https?://(www\\.)?satt[a-z0-9-]+\\.', 'https?://[a-z0-9.-]*[a-z0-9-]satt'],
      allow_list: ['satt-prod.web.app'],
    },
    actions: [BLOCK('Blocked: this looks like a scam or a phishing link.'), ALERT, TIMEOUT(86400)],
  },
  {
    name: 'SaTT: ads and solicitation',
    trigger_type: 1,
    trigger_metadata: {
      keyword_filter: clean([...am.solicitationPatterns, ...am.sellingPatterns]),
      regex_patterns: ['(discord\\.gg|discord(app)?\\.com/invite|dsc\\.gg)/[a-z0-9-]+'],
      allow_list: am.ownInvites.map((code) => `discord.gg/${code.toLowerCase()}`),
    },
    actions: [BLOCK('Blocked: selling, advertising and asking for DMs are not allowed here.'), ALERT],
  },
  {
    name: 'SaTT: fake team names',
    trigger_type: 6, // pseudo ou profil du membre
    trigger_metadata: {
      keyword_filter: ['satt support', 'satt admin', 'satt team', 'satt official', 'satt help', 'satt staff', 'helpdesk', 'help desk', 'customer service', 'customer support', 'support team', 'support agent', 'tech support', 'technical support'],
    },
    actions: [{ type: 4 }, ALERT], // empêche le membre d'écrire tant qu'il garde ce nom
  },
];

(async () => {
  if (!config.logChannelId) throw new Error('LOG_CHANNEL_ID manquant dans .env (salon des alertes)');
  const roles = await rest.get(Routes.guildRoles(G));
  const staff = [config.onboarding.moderatorRole, config.onboarding.adminRole, config.onboarding.ownerRole];
  const exempt_roles = roles.filter((r) => staff.includes(r.name)).map((r) => r.id);

  const existing = await rest.get(Routes.guildAutoModerationRules(G));
  for (const rule of RULES) {
    const body = { ...rule, event_type: rule.trigger_type === 6 ? 2 : 1, enabled: true, exempt_roles };
    const found = existing.find((r) => r.name === rule.name);
    try {
      if (found) {
        const { trigger_type, ...update } = body; // le type d'une règle existante ne se modifie pas
        await rest.patch(Routes.guildAutoModerationRule(G, found.id), { body: update });
      } else await rest.post(Routes.guildAutoModerationRules(G), { body });
      console.log(`✅ ${rule.name}${found ? ' (mise à jour)' : ''}`);
    } catch (err) {
      console.error(`❌ ${rule.name} : ${err.rawError ? JSON.stringify(err.rawError).slice(0, 300) : err.message}`);
    }
  }
  const others = existing.filter((r) => !RULES.some((x) => x.name === r.name));
  if (others.length) console.log(`ℹ️ Autres règles AutoMod déjà présentes, non modifiées : ${others.map((r) => r.name).join(', ')}`);
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
