// Met en place l'accueil : rôles User et Moderator, accès réservé aux membres qui ont accepté
// le règlement, panneau dans le salon du règlement.
// Relançable sans risque : `npm run setup-onboarding` remplace l'ancien panneau.
const fs = require('fs');
const path = require('path');
const { REST, Routes, PermissionFlagsBits: P } = require('discord.js');
const config = require('./config');
const { buildPanel } = require('./onboarding');

const cfg = config.onboarding;
const G = config.guildId;
const rest = new REST().setToken(config.token);

// Ce qu'un membre peut faire. @everyone n'a aucun droit : tout passe par le rôle donné après acceptation.
const MEMBER_PERMS =
  P.ViewChannel | P.SendMessages | P.ReadMessageHistory | P.AddReactions | P.EmbedLinks | P.AttachFiles | P.UseExternalEmojis | P.UseApplicationCommands |
  P.Connect | P.Speak | P.Stream | P.UseVAD | P.ChangeNickname | P.CreateInstantInvite | P.CreatePublicThreads | P.SendMessagesInThreads;

// Ce qu'un modérateur peut faire. Pas de gestion des salons, des rôles ni du serveur.
const MOD_PERMS = P.ViewChannel | P.KickMembers | P.BanMembers | P.ModerateMembers | P.ManageMessages | P.ManageNicknames | P.ViewAuditLog | P.MuteMembers | P.MoveMembers;

(async () => {
  const roles = await rest.get(Routes.guildRoles(G));
  // hoist : le rôle forme un groupe séparé dans la liste des membres, à droite.
  const ensureRole = async (name, permissions, color) => {
    const body = { name, permissions: String(permissions), hoist: true, mentionable: false, color };
    const found = roles.find((r) => r.name === name);
    if (found) return rest.patch(Routes.guildRole(G, found.id), { body });
    console.log(`rôle créé : ${name}`);
    return rest.post(Routes.guildRoles(G), { body });
  };

  // Hiérarchie affichée dans la liste des membres : Owner, Admin, Moderator, SaTT User.
  // SaTT User est donné automatiquement après acceptation et n'ajoute que le droit de voir les salons.
  // Admin et Moderator ne sont jamais proposés : le propriétaire les attribue à la main.
  const user = await ensureRole(cfg.memberRole, MEMBER_PERMS, 0x00cc9e);
  const moderator = await ensureRole(cfg.moderatorRole, MOD_PERMS, 0x4048ff);
  const admin = await ensureRole(cfg.adminRole, P.Administrator, 0xf62054);
  const owner = await ensureRole(cfg.ownerRole, P.Administrator, 0xf9cd0b);
  const guild = await rest.get(Routes.guild(G));
  await rest
    .put(Routes.guildMemberRole(G, guild.owner_id, owner.id))
    .then(() => console.log('rôle Owner donné au propriétaire'))
    .catch(() => console.warn('⚠️ Rôle Owner non attribué : donne-le-toi à la main une fois le rôle du bot placé en haut.'));
  // Ordre voulu : bot > Moderator > User. Impossible tant que le rôle du bot n'est pas au-dessus.
  await rest
    .patch(Routes.guildRoles(G), {
      body: [
        { id: user.id, position: 1 },
        { id: moderator.id, position: 2 },
        { id: admin.id, position: 3 },
        { id: owner.id, position: 4 },
      ],
    })
    .catch(() => console.warn('⚠️ Ordre des rôles non modifié : place le rôle du bot tout en haut, puis relance cette commande (ordre voulu : Owner, Admin, Moderator, SaTT User).'));

  // @everyone ne voit plus les salons : il faut le rôle User.
  const everyone = roles.find((r) => r.id === G);
  await rest.patch(Routes.guildRole(G, G), { body: { permissions: String(BigInt(everyone.permissions) & ~P.ViewChannel) } });

  const channels = await rest.get(Routes.guildChannels(G));

  // Les modérateurs voient la catégorie privée du staff.
  const staff = channels.find((c) => c.type === 4 && c.name.includes(cfg.staffCategory));
  for (const c of channels.filter((x) => staff && (x.id === staff.id || x.parent_id === staff.id))) {
    await rest.put(Routes.channelPermission(c.id, moderator.id), { body: { type: 0, allow: String(P.ViewChannel), deny: '0' } });
    // Le bot aussi, pour écrire le journal sans avoir besoin du droit Administrateur.
    const botAccess = P.ViewChannel | P.SendMessages | P.EmbedLinks | P.AttachFiles | P.ReadMessageHistory;
    await rest.put(Routes.channelPermission(c.id, config.clientId), { body: { type: 1, allow: String(botAccess), deny: '0' } });
  }

  // Le salon du règlement reste visible par tous, en lecture seule.
  const rules = channels.find((c) => c.name === cfg.rulesChannelName);
  if (!rules) throw new Error(`Salon #${cfg.rulesChannelName} introuvable`);
  const current = rules.permission_overwrites.find((o) => o.id === G);
  await rest.put(Routes.channelPermission(rules.id, G), {
    body: { type: 0, allow: String(P.ViewChannel | P.ReadMessageHistory), deny: String(BigInt(current?.deny ?? 0) | P.SendMessages) },
  });

  const messages = await rest.get(Routes.channelMessages(rules.id), { query: new URLSearchParams({ limit: '50' }) });
  for (const m of messages) {
    if (m.author.id === config.clientId && m.components?.length) await rest.delete(Routes.channelMessage(rules.id, m.id));
  }
  const panel = await rest.post(Routes.channelMessages(rules.id), {
    body: buildPanel(),
    files: [{ name: 'banner.png', data: fs.readFileSync(path.join(__dirname, '..', 'assets', 'banner.png')) }],
  });
  await rest.put(Routes.channelPin(rules.id, panel.id)).catch(() => {});
  // Discord ajoute un message « a épinglé un message » : on le retire pour garder le salon propre.
  const recent = await rest.get(Routes.channelMessages(rules.id), { query: new URLSearchParams({ limit: '10' }) });
  for (const m of recent) if (m.type === 6) await rest.delete(Routes.channelMessage(rules.id, m.id)).catch(() => {});
  console.log(`✅ Rôles ${cfg.adminRole}, ${cfg.moderatorRole} et ${cfg.memberRole} prêts, panneau publié dans #${rules.name}`);
})().catch((err) => {
  console.error('❌ Échec :', err);
  process.exit(1);
});
