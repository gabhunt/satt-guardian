require('dotenv').config();

module.exports = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.CLIENT_ID,
  guildId: process.env.GUILD_ID,
  logChannelId: process.env.LOG_CHANNEL_ID || null,
  welcomeChannelId: process.env.WELCOME_CHANNEL_ID || null,

  // Sanctions progressives : à chaque infraction le message est supprimé et le membre prévenu.
  warnThresholds: {
    1: { action: 'timeout', durationMs: 15 * 60 * 1000 }, // 1re infraction : muet 15 min
    2: { action: 'timeout', durationMs: 30 * 60 * 1000 }, // 2e : muet 30 min
    3: { action: 'ban' }, // 3e : banni définitivement
  },
  warnWindowDays: 30, // une infraction plus ancienne ne compte plus

  automod: {
    ignoredChannelIds: [], // salons où l'automod ne s'applique pas
    antiInvite: true,
    ownInvites: ['ezGa3r2T7C'], // invitations de notre propre serveur, autorisées // bloque les invitations vers d'autres serveurs Discord
    antiLinks: true, // tout lien hors de la liste ci-dessous est supprimé (promotion d'autre chose que SaTT)
    allowedDomains: [
      'satt.com',
      'satt-prod.web.app',
      't.me/satttoken',
      'x.com',
      'twitter.com',
      'youtube.com',
      'youtu.be',
      'twitch.tv',
      'instagram.com',
      'tiktok.com',
      'tenor.com',
      'threads.com',
      'threads.net',
      'facebook.com',
      'linkedin.com',
      'github.com/satt-wallet',
      'bscscan.com',
      'coinmarketcap.com',
      'coingecko.com',
      'discord.com/channels',
      'tenor.com',
      'giphy.com',
    ],
    // Bannissement immédiat, sans avertissement. Les arnaques seulement : prévenir un escroc
    // lui laisse le temps de piéger des membres. Mettre scam à false pour le prévenir lui aussi.
    banOn: { scam: true, invite: false, spam: false },

    // AutoMod intégré de Discord (règles créées par `npm run setup-automod`).
    // Quand une de ces règles bloque un message, le bot applique en plus la sanction indiquée :
    // 'ladder' = paliers 15 min / 30 min / ban, 'ban' = ban immédiat, 'none' = blocage seul.
    nativeRules: {
      'SaTT: bad words': { sanction: 'ladder', reason: 'Inappropriate language' },
      'SaTT: mass mentions': { sanction: 'ladder', reason: 'Mass mention' },
      'SaTT: ads and solicitation': { sanction: 'ladder', reason: 'Selling, advertising or asking for DMs is not allowed here' },
      'SaTT: scams': { sanction: 'ban', reason: 'Scam / phishing' },
      'SaTT: spam': { sanction: 'none', reason: 'Spam' }, // détection propre à Discord : on bloque sans sanctionner
    },

    // Vente et publicité : tout ce qui cherche à vendre autre chose que SaTT
    sellingPatterns: [
      'for sale',
      'selling my',
      'selling cheap',
      'sell followers',
      'selling followers',
      'selling accounts',
      'buy my ',
      'buy from me',
      'dm to buy',
      'wts ',
      'cheap followers',
      'buy followers',
      'buy likes',
      'promo code',
      'discount code',
      'my services',
      'hire me',
      'paid promotion',
      'limited offer',
      // Français
      'je vends ',
      'à vendre',
      'acheter des followers',
      'acheter des abonnés',
      'vends des followers',
      'code promo',
      'mes services',
      'offre limitée',
    ],

    // Démarchage privé : méthode classique des escrocs (« DM me », « add me on Telegram »)
    solicitationPatterns: [
      'dm me',
      'pm me',
      'inbox me',
      'send me a dm',
      'send me a message',
      'message me privately',
      'text me on',
      'add me on telegram',
      'add me on whatsapp',
      'contact me on telegram',
      'contact me on whatsapp',
      'hit me up on',
      'check my bio',
      'link in my bio',
      'link in bio',
      // Français et espagnol
      'viens en privé',
      'viens en mp',
      'contacte moi en privé',
      'contacte-moi en privé',
      'écris moi en privé',
      'écris-moi en privé',
      'envoie moi un mp',
      'envoie-moi un mp',
      'ajoute moi sur telegram',
      'ajoute-moi sur telegram',
      'ajoute moi sur whatsapp',
      'ajoute-moi sur whatsapp',
      'contacte moi sur telegram',
      'contacte-moi sur telegram',
      'contacte moi sur whatsapp',
      'contacte-moi sur whatsapp',
      'lien dans ma bio',
      'escríbeme al privado',
      'escribeme al privado',
      'háblame al privado',
      'hablame al privado',
    ],

    // Arnaques crypto classiques : suppression + exclusion 24 h
    scamPatterns: [
      'free nitro',
      'discord.gift/',
      'steamcommunity.com/gift',
      'claim your airdrop',
      'claim airdrop',
      'connect your wallet',
      'validate your wallet',
      'wallet validation',
      'sync your wallet',
      'share your seed phrase',
      'enter your seed phrase',
      'send your private key',
      'dm me for support',
      'dm for support',
      'contact support via dm',
      'double your crypto',
      'guaranteed profit',
      // Français et espagnol
      'nitro gratuit',
      'réclame ton airdrop',
      'réclamez votre airdrop',
      'connecte ton wallet',
      'connectez votre wallet',
      'valide ton wallet',
      'validez votre wallet',
      'synchronise ton wallet',
      'envoie ta phrase secrète',
      'envoie moi ta phrase',
      'envoie-moi ta phrase',
      'envoyez votre phrase secrète',
      'envoie ta clé privée',
      'envoyez votre clé privée',
      'mp pour le support',
      'support en mp',
      'double ta crypto',
      'doublez votre crypto',
      'profit garanti',
      'gains garantis',
      'conecta tu wallet',
      'valida tu wallet',
      'reclama tu airdrop',
      'ganancias garantizadas',
    ],
    scamTimeoutMs: 24 * 60 * 60 * 1000,

    // Mots interdits : la liste de base couvre 28 langues (src/badwords-data.json).
    // badWords = mots à ajouter ; badWordsAllow = mots de la liste à tolérer.
    badWords: [
      'merde',
      'scheisse',
      'scheiße',
      'blyat',
      'cyka',
      'fdp',
      'connard',
      'connasse',
      'enculé',
      'nique ta mère',
      'ta gueule',
      'va te faire foutre',
      'puto',
      'pendejo',
      'cabron',
      'gilipollas',
      'hijo de puta',
      'vaffanculo',
      'stronzo',
      'arschloch',
      'motherfucker',
      'fuck you',
      'stfu',
      'kys',
      'kill yourself',
    ],
    // Mots courants et innocents dans une langue, grossiers dans une autre : on les tolère.
    badWordsAllow: [
      'folle', 'bourre', 'baiser', 'jouir', 'gueule', 'tanche', 'cum', 'lund', 'monta', 'brinca', 'gozar', 'orina', 'aborto', 'anale',
      'tirare', 'pesce', 'brutta', 'palle', 'cesso', 'tatte', 'casci', 'mutta', 'tavara', 'viiksi', 'jatka', 'pistaa', 'reika', 'naida',
      'beurt', 'bekken', 'balen', 'palen', 'griet', 'naaien', 'naakt', 'nackt', 'zuigen', 'rukken', 'toeter', 'kamine', 'gerber', 'kanen',
      'fing', 'fik', 'dommes', 'moona', 'loda', 'suar', 'saala', 'randi', 'kunda', 'subba', 'sulin', 'zinne', 'taxna', 'marha', 'pinak',
    ],

    maxMentions: 5,
    capsMinLength: 25, // en dessous, des majuscules ne sont pas sanctionnées (« SATT TO THE MOON », sigles)
    capsRatio: 0.75,

    spam: {
      intervalMs: 6000,
      maxMessages: 6, // plus de 6 messages en 6 s
      maxDuplicates: 3, // ou 3 fois le même message
      timeoutMs: 10 * 60 * 1000,
    },
  },

  // Accueil : acceptation du règlement (voir onboarding.js)
  onboarding: {
    rulesChannelName: 'welcome-and-rules',
    memberRole: 'SaTT User', // donné automatiquement après acceptation, ouvre l'accès au serveur
    moderatorRole: 'Moderator', // attribué à la main par le propriétaire, jamais proposé
    adminRole: 'Admin', // tous les droits, attribué à la main par le propriétaire
    ownerRole: 'Owner', // donné automatiquement au propriétaire du serveur
    staffCategory: 'STAFF',
  },

  siteUrl: 'https://satt.com',

  // Réseaux officiels (ceux affichés sur satt.com), repris dans le panneau d'accueil
  links: [
    { label: 'X', emoji: '✖️', url: 'https://x.com/SaTT_Token' },
    { label: 'Telegram', emoji: '✈️', url: 'https://t.me/satttoken' },
    { label: 'YouTube', emoji: '▶️', url: 'https://www.youtube.com/@SaTT_com' },
    { label: 'Twitch', emoji: '🟣', url: 'https://www.twitch.tv/SaTT_Token' },
    { label: 'Instagram', emoji: '📸', url: 'https://www.instagram.com/satt.token/' },
    { label: 'TikTok', emoji: '🎵', url: 'https://www.tiktok.com/@satt_token' },
    { label: 'Threads', emoji: '🧵', url: 'https://www.threads.com/@satt.token' },
    { label: 'Facebook', emoji: '📘', url: 'https://www.facebook.com/SaTT.Token/' },
    { label: 'GitHub', emoji: '💻', url: 'https://github.com/SaTT-Wallet' },
  ],

  // FAQ automatique : réponses tirées du site (voir faq.js, mise à jour avec npm run sync-faq)
  faq: {
    pages: ['/', '/how-it-works', '/no-crypto', '/clipping', '/clipping/pricing', '/advertisers', '/creators', '/earn', '/oracles', '/tokens'],
    channels: ['faq', 'support'], // salons où le bot répond tout seul aux questions
    minScore: 0.45, // en dessous, le bot ne répond pas (évite les réponses hors sujet)
    everywhere: true, // répond aussi dans les autres salons publics, mais seulement s'il est très sûr
    minScoreElsewhere: 0.7,
    minScoreMention: 0.3, // quand on le mentionne (@SaTT Guardian), il répond presque toujours
    supportEmails: ['support@satt.com', 'contact@satt.com'], // dernier recours, quand ni la FAQ ni l'IA n'ont la réponse
  },

  // Assistant IA (voir ai.js) : répond quand la FAQ ne suffit pas, dans #faq, #support ou quand on mentionne le bot.
  // Actif seulement si ANTHROPIC_API_KEY est dans .env. Contenu du site : npm run sync-knowledge.
  ai: {
    model: 'claude-haiku-5-5',
    effort: 'low', // réponses courtes et rapides ; 'medium' pour des réponses plus réfléchies (un peu plus cher)
    passages: 8, // nombre d'extraits du site envoyés avec chaque question
    chunkChars: 1500,
    maxChars: 1200, // longueur maximale d'une réponse
    userCooldownMs: 15000, // une question à l'IA toutes les 15 s par membre
    dailyLimit: 400, // questions à l'IA par jour pour tout le serveur (maîtrise du coût)
  },

  // Vie de la communauté et protection avancée (voir community.js)
  community: {
    alertsRole: 'Campaign Alerts', // rôle que les membres prennent eux-mêmes pour être prévenus des nouvelles pools
    levels: {
      cooldownMs: 60000, // un gain d'XP par minute au maximum
      rewards: { 5: 'Active', 15: 'Veteran', 30: 'Legend' }, // niveau atteint → rôle offert
    },
    showcase: { channel: 'creator-showcase' },
    // Compte d'équipe piraté : au-delà de ces seuils en une minute, ses rôles sont retirés.
    antiNuke: { windowMs: 60000, destructive: 3, removals: 10 },
    reportChannel: 'staff-chat', // bilan hebdomadaire, chaque lundi
    backupsKept: 14, // nombre de sauvegardes quotidiennes conservées
  },

  // Annonce des nouvelles campagnes créées sur la plateforme (voir pools.js)
  pools: {
    enabled: true, // propre à SaTT (API satt.com/api/adpools) : mettre false sur un autre serveur
    channels: ['campaigns', 'advertisers', 'creators'],
    pollMinutes: 3,
    ignore: /automated test pool/i, // pools techniques des tests automatiques
  },

  // Annonce automatique des publications SaTT (voir socials.js)
  socials: {
    channelName: 'social-feed',
    brand: 'SaTT',
    pollMinutes: 5,
    // Live Twitch : nom de la chaîne + TWITCH_CLIENT_ID / TWITCH_CLIENT_SECRET dans .env
    twitchLogin: 'SaTT_Token',
    // YouTube : identifiant de la chaîne (commence par UC…), aucune clé nécessaire
    youtubeChannelId: 'UCNSq8P6ZmrhF0Ft3fouqOTw', // youtube.com/@SaTT_com
    announceSite: true, // nouvelles pages de satt.com (guides, roadmap…)
    // Facebook + Instagram : automatiques dès que META_PAGE_TOKEN (jeton de la Page SaTT) est dans .env
    // X, TikTok… : un flux RSS par compte (service comme rss.app)
    feeds: [
      // { platform: 'x', url: 'https://…/feed.xml' },
      // { platform: 'instagram', url: 'https://…/feed.xml' },
    ],
  },

  // Bot du chat Twitch (voir src/twitch/). Service séparé : satt-twitch. Connexion : sudo satt-twitch-login
  // Reprend les filtres de l'automod Discord (mots interdits, arnaques, liens autorisés, vente, majuscules).
  twitch: {
    channel: null, // nom de la chaîne ; null = socials.twitchLogin
    // Sanctions progressives (mots grossiers, liens, spam…) : un palier de plus à chaque écart.
    // Au-delà du dernier palier, le dernier est répété. Les arnaques sont bannies tout de suite (banScams).
    ladder: [
      { action: 'warn' },
      { action: 'timeout', seconds: 5 * 60 },
      { action: 'timeout', seconds: 15 * 60 },
      { action: 'timeout', seconds: 60 * 60 },
    ],
    warnWindowDays: 7, // un écart plus ancien ne compte plus
    banScams: true,
    vipCanPostLinks: true,
    permitSeconds: 60, // !permit pseudo : un lien autorisé pendant 60 s
    capsMinLength: 15,
    capsRatio: 0.7,
    maxEmotes: 12,
    maxMentions: 4,
    maxRepeatedChars: 12, // « aaaaaaaaaaaaa »
    maxSymbolsRatio: 0.5, // messages faits surtout de symboles (ASCII art, zalgo)
    spam: { intervalMs: 8000, maxMessages: 5, duplicateWindowMs: 60000, maxDuplicates: 2 },
    // Bots de spam fréquents sur Twitch (vente de viewers, faux « promoteurs »)
    scamPatterns: [
      'best viewers', 'cheap viewers', 'buy viewers', 'viewbot', 'view bot', 'wanna become famous', 'want to become famous',
      'primes and viewers', 'followers, primes', 'followers and viewers', 'streamboo', 'dogehype', 'bigfollows', 'streamrise',
      'remove the space', 'promote your stream', 'promote your channel', 'boost your stream', 'free followers', 'cheap followers',
      'onlyfans', 'add me on telegram', 'add me on whatsapp', 'crypto signal', 'guaranteed profit', 'double your crypto', 'claim your prize',
    ],
    // Réponses automatiques : questions dans le chat (avec « ? ») et quand on mentionne le bot
    answerQuestions: true,
    autoAnswerMinScore: 0.6, // FAQ : seuil pour répondre sans qu'on l'ait demandé
    // Promotion pendant les lives : un message toutes les N minutes s'il y a eu assez de messages dans le chat
    // Environ toutes les 2 min 30 (± 20 s pour faire naturel), seulement si des humains ont parlé entre-temps,
    // jamais pendant un sondage, un quiz ou un concours, et le bot ne dépasse jamais la moitié des messages humains.
    promo: { everySeconds: 150, jitterSeconds: 20, minChatMessages: 3, quietAfterBotSeconds: 45, maxBotShare: 0.5, announceNews: true },
    welcomeFollowers: true,
    thankRaids: true,
    // Liens courts des commandes !x, !youtube…
    discordInvite: 'https://discord.gg/ezGa3r2T7C',
    pages: {
      creators: 'https://satt.com/creators',
      brands: 'https://satt.com/advertisers',
      how: 'https://satt.com/how-it-works',
      earn: 'https://satt.com/earn',
      clipping: 'https://satt.com/clipping',
      nocrypto: 'https://satt.com/no-crypto',
      create: 'https://satt.com/create',
    },
    // Le bot règle le chat tout seul selon l'ambiance, puis remet tout comme avant
    autoModes: {
      slowAtMessages: 25, // plus de 25 messages en 10 s → mode lent
      slowDelaySeconds: 3,
      slowMinutes: 2,
      spamWaveSanctions: 4, // 4 sanctions en 20 s → émotes seulement
      spamWaveSeconds: 20,
      emoteOnlySeconds: 60,
      raidNewAccounts: 5, // 5 comptes récents qui parlent pour la 1re fois en 60 s → raid haineux probable
      raidWindowSeconds: 60,
      raidFollowersOnlyMinutes: 10, // pendant le raid : réservé aux followers depuis 10 min
      raidLockMinutes: 10,
    },
    // Personnes mal intentionnées
    newAccountDays: 3, // compte créé il y a moins de 3 jours : plus de deuxième chance
    newAccountTimeoutSeconds: 10 * 60,
    impersonation: /satt.*(support|admin|team|official|officiel|help|staff|mod|airdrop|giveaway|wallet)|(support|admin|team|official|help|staff|airdrop|giveaway|wallet).*satt/i,
    pollSeconds: 90,
    // Points de fidélité (virtuels, sans valeur) : gagnés en regardant et en participant, pour les jeux et le classement
    points: { name: 'SaTT points', perTick: 10, activeBonus: 5, tickMinutes: 5, perMessage: 1, follow: 50, sub: 300, perBit: 1, triviaWin: 100, startBalance: 0 },
    games: { cooldownMs: 20000, minBet: 10, duelTimeoutMs: 60000, triviaSeconds: 45 },
    // Quiz : réponses tirées de la FAQ officielle de satt.com. Une seule tentative par personne et par question.
    trivia: [
      { q: 'Do you need a minimum number of followers to earn on SaTT? (yes/no)', a: ['no', 'non', 'nope'] },
      { q: 'Name one social network where SaTT creators can get paid for their posts.', a: ['x', 'twitter', 'youtube', 'tiktok', 'instagram'] },
      { q: 'Do you need crypto or a wallet to use SaTT? (yes/no)', a: ['no', 'non', 'nope'] },
      { q: 'What % of a post\'s earnings is ready 48 hours after the creator submits it?', a: ['80', '80%'] },
      { q: 'When a campaign ends, what happens to the brand\'s unspent budget: lost or refunded?', a: ['refunded', 'refund', 'returned', 'back', 'rembourse'] },
      { q: 'Brands fund "Ad_____" on SaTT. Complete the word!', a: ['adpool', 'adpools', 'ad pool', 'ad pools', 'pool', 'pools'] },
      { q: 'Clipping campaigns pay clippers per 1,000 ____?', a: ['views', 'view', 'vues'] },
      { q: 'Which payment provider handles dollar payouts on SaTT?', a: ['stripe'] },
      { q: 'Can SaTT itself move a campaign\'s locked budget? (yes/no)', a: ['no', 'non', 'nope'] },
      { q: 'What is the brand fee in % when paying in dollars on SaTT?', a: ['15', '15%'] },
      { q: 'What checks each post\'s real metrics and scores it for fraud on SaTT? (one word)', a: ['oracle', 'the oracle', 'oracles'] },
      { q: 'What is SaTT\'s official website?', a: ['satt.com', 'www.satt.com', 'https://satt.com'] },
    ],
  },

  antiRaid: {
    minAccountAgeDays: 3, // comptes plus récents = suspects
    newAccountAction: 'log', // 'log' ou 'kick'
    impersonationAction: 'kick', // pseudo qui imite l'équipe : 'kick' ou 'log'
    burstCount: 10, // 10 arrivées...
    burstIntervalMs: 15000, // ...en 15 s = raid
    raidCooldownMs: 10 * 60 * 1000,
    // Pseudos qui imitent l'équipe (arnaque fréquente sur les serveurs crypto)
    suspiciousNames: ['support', 'admin', 'moderator', 'satt team', 'helpdesk', 'official'],
  },
};

// Réglages propres à ton serveur : mets-les dans config.local.js à la racine du projet (voir config.local.example.js).
// Ce fichier n'est pas dans Git et les mises à jour ne le touchent jamais. Les tableaux remplacent ceux d'ici.
const merge = (base, extra) => {
  for (const [k, v] of Object.entries(extra)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && !(v instanceof RegExp) && base[k] && typeof base[k] === 'object' && !Array.isArray(base[k])) merge(base[k], v);
    else base[k] = v;
  }
  return base;
};
try {
  merge(module.exports, require('../config.local.js'));
} catch (err) {
  if (err.code !== 'MODULE_NOT_FOUND' || !String(err.message).includes('config.local')) throw err;
}
