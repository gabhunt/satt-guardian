// Vie de la communauté et protection avancée :
//   1. alertes de campagnes à la carte      5. protection contre un compte d'équipe piraté
//   2. niveaux et classement                6. sauvegarde quotidienne de la structure du serveur
//   3. concours (giveaways)                 7. suivi des invitations
//   4. vitrine des créateurs                8. bilan hebdomadaire pour l'équipe
const fs = require('fs');
const path = require('path');
const { Events, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, SlashCommandBuilder, PermissionFlagsBits: P, AuditLogEvent } = require('discord.js');
const config = require('./config');
const { modEmbed, sendLog, COLORS } = require('./logger');

const cfg = config.community;
const dataDir = path.join(__dirname, '..', 'data');
function load(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8'));
  } catch {
    return fallback;
  }
}
function save(name, data) {
  fs.mkdirSync(path.dirname(path.join(dataDir, name)), { recursive: true });
  fs.writeFileSync(path.join(dataDir, name), JSON.stringify(data));
}
const textChannel = (guild, name) => guild.channels.cache.find((c) => c.name === name && c.isTextBased());
const roleNamed = (guild, name) => guild.roles.cache.find((r) => r.name === name);
const isPrivateArea = (channel) => /STAFF|TICKETS/.test(channel.parent?.name || '');
const ephemeral = (i, content) => i.reply({ content, ephemeral: true });

// ---------- 1. Alertes de campagnes ----------
const ALERTS_ID = 'alerts:toggle';
function alertsPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x00cc9e)
    .setTitle('🔔 Get notified of new campaigns')
    .setDescription('Click the button to be pinged each time a new campaign (AdPool) is created on SaTT.\nClick again to stop the notifications.');
  const button = new ButtonBuilder().setCustomId(ALERTS_ID).setLabel('Notify me of new campaigns').setEmoji('🔔').setStyle(ButtonStyle.Success);
  return { embeds: [embed.toJSON()], components: [new ActionRowBuilder().addComponents(button).toJSON()] };
}
async function toggleAlerts(i) {
  const role = roleNamed(i.guild, cfg.alertsRole);
  if (!role) return ephemeral(i, '❌ Setup is incomplete, please contact a moderator.');
  if (i.member.roles.cache.has(role.id)) {
    await i.member.roles.remove(role, 'Campaign alerts: opted out');
    return ephemeral(i, '🔕 You will no longer be pinged for new campaigns.');
  }
  await i.member.roles.add(role, 'Campaign alerts: opted in');
  return ephemeral(i, '🔔 Done! You will be pinged for each new campaign.');
}

// ---------- 2. Niveaux ----------
const levels = load('levels.json', {});
let levelsDirty = false;
const lastGain = new Map();
const xpToNext = (level) => 5 * level * level + 50 * level + 100;
function levelOf(xp) {
  let level = 0;
  while (xp >= xpToNext(level)) xp -= xpToNext(level++);
  return { level, into: xp, need: xpToNext(level) };
}
async function gainXp(message) {
  if (!message.guild || message.author.bot || !message.member || isPrivateArea(message.channel)) return;
  if ((message.content || '').length < 5 && !message.attachments.size) return;
  const id = message.author.id;
  const now = Date.now();
  if (now - (lastGain.get(id) || 0) < cfg.levels.cooldownMs) return; // un gain par minute : spammer ne rapporte rien
  lastGain.set(id, now);

  const entry = (levels[id] ||= { xp: 0, messages: 0 });
  const before = levelOf(entry.xp).level;
  entry.xp += 15 + Math.floor(Math.random() * 11);
  entry.messages += 1;
  levelsDirty = true;
  const after = levelOf(entry.xp).level;
  if (after <= before) return;

  const reward = roleNamed(message.guild, cfg.levels.rewards[after]);
  if (reward) await message.member.roles.add(reward, `Reached level ${after}`).catch(() => {});
  const notice = await message.channel
    .send({ content: `🎉 ${message.author} reached **level ${after}**!${reward ? ` New role: **${reward.name}**.` : ''}`, allowedMentions: { users: [id] } })
    .catch(() => null);
  if (notice && !reward) setTimeout(() => notice.delete().catch(() => {}), 60000);
}
function ranking() {
  return Object.entries(levels).sort((a, b) => b[1].xp - a[1].xp);
}

// ---------- 3. Concours ----------
const ENTER_ID = 'gw:enter';
const giveaways = load('giveaways.json', {});
function giveawayEmbed(g) {
  return new EmbedBuilder()
    .setColor(g.ended ? 0x95a5a6 : 0xf9cd0b)
    .setTitle(`🎁 Giveaway: ${g.prize}`)
    .setDescription(
      g.ended
        ? `**Ended.** ${g.winnerIds?.length ? `Winner${g.winnerIds.length > 1 ? 's' : ''}: ${g.winnerIds.map((w) => `<@${w}>`).join(', ')}` : 'No valid entries.'}`
        : `Click **Enter** to participate.\n\n**Winners:** ${g.winners}\n**Ends:** <t:${Math.floor(g.endsAt / 1000)}:R>`,
    )
    .setFooter({ text: `${g.entrants.length} entr${g.entrants.length === 1 ? 'y' : 'ies'} · SaTT will never ask you to pay or share a seed phrase to claim a prize` });
}
const enterRow = (disabled) =>
  new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId(ENTER_ID).setLabel('Enter').setEmoji('🎉').setStyle(ButtonStyle.Primary).setDisabled(disabled));
async function enterGiveaway(i) {
  const g = giveaways[i.message.id];
  if (!g || g.ended) return ephemeral(i, 'This giveaway is over.');
  const at = g.entrants.indexOf(i.user.id);
  if (at >= 0) g.entrants.splice(at, 1);
  else g.entrants.push(i.user.id);
  save('giveaways.json', giveaways);
  await i.update({ embeds: [giveawayEmbed(g)] });
  await i.followUp({ content: at >= 0 ? 'You left the giveaway.' : '🎉 You are in! Good luck.', ephemeral: true });
}
async function endGiveaways(client) {
  const guild = client.guilds.cache.get(config.guildId);
  for (const [messageId, g] of Object.entries(giveaways)) {
    if (g.ended || Date.now() < g.endsAt) continue;
    const pool = [...g.entrants];
    g.winnerIds = [];
    while (pool.length && g.winnerIds.length < g.winners) g.winnerIds.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
    g.ended = true;
    save('giveaways.json', giveaways);
    const channel = guild?.channels.cache.get(g.channelId);
    const message = await channel?.messages.fetch(messageId).catch(() => null);
    if (!message) continue;
    await message.edit({ embeds: [giveawayEmbed(g)], components: [enterRow(true)] }).catch(() => {});
    await channel
      .send(
        g.winnerIds.length
          ? { content: `🎉 Congratulations ${g.winnerIds.map((w) => `<@${w}>`).join(', ')}! You won **${g.prize}**. The team will contact you in a ticket, never by DM.`, allowedMentions: { users: g.winnerIds } }
          : { content: `The giveaway for **${g.prize}** ended without any entry.` },
      )
      .catch(() => {});
  }
}

// ---------- 4. Vitrine des créateurs ----------
async function showcaseReact(message) {
  if (message.author.bot || message.channel.name !== cfg.showcase.channel) return;
  if (!/https?:\/\//.test(message.content || '') && !message.attachments.size) return;
  await message.react('👍').catch(() => {});
  await message.react('🔥').catch(() => {});
}
async function postOfTheWeek(guild) {
  const channel = textChannel(guild, cfg.showcase.channel);
  if (!channel) return false;
  const since = Date.now() - 7 * 86400000;
  const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
  if (!messages) return false;
  const score = (m) => ['👍', '🔥'].reduce((n, e) => n + Math.max(0, (m.reactions.cache.get(e)?.count || 0) - 1), 0);
  const best = [...messages.values()].filter((m) => !m.author.bot && m.createdTimestamp >= since).sort((a, b) => score(b) - score(a))[0];
  if (!best || score(best) === 0) return false;
  const embed = new EmbedBuilder()
    .setColor(0xf9cd0b)
    .setTitle('🏆 Post of the week')
    .setDescription(`Congratulations ${best.author}! Your post got the most votes this week (${score(best)}).\n\n[See the post](${best.url})`)
    .setThumbnail(best.author.displayAvatarURL());
  await channel.send({ embeds: [embed], allowedMentions: { users: [best.author.id] }, content: `${best.author}` }).catch(() => {});
  return true;
}

// ---------- 5. Protection contre un compte d'équipe piraté ----------
const KIND = {
  [AuditLogEvent.ChannelDelete]: 'destructive',
  [AuditLogEvent.RoleDelete]: 'destructive',
  [AuditLogEvent.WebhookCreate]: 'destructive',
  [AuditLogEvent.MemberBanAdd]: 'removals',
  [AuditLogEvent.MemberKick]: 'removals',
};
const recentActions = new Map();
async function watchAudit(entry, guild, client) {
  const executorId = entry.executorId;
  if (!executorId || executorId === client.user.id || executorId === guild.ownerId) return;
  const owner = roleNamed(guild, config.onboarding.ownerRole);
  const alert = (embed) => {
    const channel = guild.channels.cache.get(config.logChannelId);
    return channel?.send({ content: owner ? `${owner}` : undefined, embeds: [embed], allowedMentions: { roles: owner ? [owner.id] : [] } }).catch(() => {});
  };

  if (entry.action === AuditLogEvent.BotAdd) {
    return alert(new EmbedBuilder().setColor(COLORS.raid).setTitle('🤖 A bot was added to the server').setDescription(`<@${executorId}> added <@${entry.targetId}>. Remove it if you did not expect this.`).setTimestamp());
  }
  const kind = KIND[entry.action];
  if (!kind) return;
  const now = Date.now();
  const list = (recentActions.get(executorId) || []).filter((a) => now - a.t < cfg.antiNuke.windowMs);
  list.push({ t: now, kind });
  recentActions.set(executorId, list);
  if (list.filter((a) => a.kind === kind).length < cfg.antiNuke[kind]) return;
  recentActions.delete(executorId);

  // Trop d'actions destructrices en peu de temps : on retire ses pouvoirs et on prévient le propriétaire.
  const member = await guild.members.fetch(executorId).catch(() => null);
  let result = 'Could not act on this account, check it immediately.';
  if (member?.user.bot) result = (await member.kick('Anti-nuke').then(() => true, () => false)) ? 'The bot was removed from the server.' : result;
  else if (member) {
    const kept = member.roles.cache.filter((r) => r.managed || r.id === guild.id);
    result = (await member.roles.set(kept, 'Anti-nuke').then(() => true, () => false)) ? 'All their roles were removed.' : result;
  }
  const what = kind === 'destructive' ? 'deleted several channels or roles' : 'banned or kicked many members';
  const embed = new EmbedBuilder()
    .setColor(COLORS.raid)
    .setTitle('🚨 POSSIBLE COMPROMISED ACCOUNT')
    .setDescription(`<@${executorId}> ${what} in less than ${Math.round(cfg.antiNuke.windowMs / 1000)} seconds.\n\n**${result}**\nIf this was intended, give the roles back. If not, change that account's password and check the audit log.`)
    .setTimestamp();
  await alert(embed);
  const ownerMember = await guild.fetchOwner().catch(() => null);
  await ownerMember?.send({ embeds: [embed] }).catch(() => {});
}

// ---------- 6. Sauvegarde ----------
async function runBackup(guild) {
  const roles = await guild.roles.fetch();
  const channels = await guild.channels.fetch();
  const snapshot = {
    date: new Date().toISOString(),
    guild: { name: guild.name, description: guild.description, verificationLevel: guild.verificationLevel, explicitContentFilter: guild.explicitContentFilter, features: guild.features },
    roles: [...roles.values()].map((r) => ({ id: r.id, name: r.name, permissions: r.permissions.bitfield.toString(), color: r.color, hoist: r.hoist, mentionable: r.mentionable, position: r.position, managed: r.managed })),
    channels: [...channels.values()]
      .filter(Boolean)
      .map((c) => ({
        id: c.id,
        name: c.name,
        type: c.type,
        parentId: c.parentId,
        position: c.rawPosition,
        topic: c.topic ?? null,
        slowmode: c.rateLimitPerUser ?? 0,
        overwrites: [...(c.permissionOverwrites?.cache.values() || [])].map((o) => ({ id: o.id, type: o.type, allow: o.allow.bitfield.toString(), deny: o.deny.bitfield.toString() })),
      })),
  };
  const day = snapshot.date.slice(0, 10);
  save(path.join('backups', `server-${day}.json`), snapshot);
  const files = fs.readdirSync(path.join(dataDir, 'backups')).sort();
  for (const old of files.slice(0, Math.max(0, files.length - cfg.backupsKept))) fs.unlinkSync(path.join(dataDir, 'backups', old));
  return { day, roles: snapshot.roles.length, channels: snapshot.channels.length };
}

// ---------- 7. Suivi des invitations ----------
const inviteUses = new Map();
const inviteLabels = load('invites.json', {});
async function syncInvites(guild) {
  const invites = await guild.invites.fetch().catch(() => null);
  if (!invites) return null;
  inviteUses.clear();
  invites.forEach((inv) => inviteUses.set(inv.code, inv.uses || 0));
  return invites;
}
async function trackJoin(member) {
  const before = new Map(inviteUses);
  const invites = await syncInvites(member.guild);
  const used = invites?.find((inv) => (inv.uses || 0) > (before.get(inv.code) || 0));
  stats.joins += 1;
  const source = used ? inviteLabels[used.code] || used.code : 'unknown';
  stats.byInvite[source] = (stats.byInvite[source] || 0) + 1;
  save('stats.json', stats);
  await sendLog(
    member.guild,
    modEmbed({
      action: 'info',
      target: member.user,
      reason: used ? `📥 Joined with invite \`${used.code}\`${inviteLabels[used.code] ? ` (${inviteLabels[used.code]})` : ''}, used ${used.uses} time(s)` : '📥 Joined (invite not identified)',
    }),
  );
}

// ---------- 8. Bilan hebdomadaire ----------
const weekKey = (d = new Date()) => {
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - ((d.getUTCDay() + 6) % 7)));
  return monday.toISOString().slice(0, 10);
};
const emptyStats = () => ({ week: weekKey(), joins: 0, leaves: 0, messages: 0, byInvite: {}, faqMisses: [] });
let stats = { ...emptyStats(), ...load('stats.json', {}) };
let statsDirty = false;
function recordFaqMiss(question) {
  if (stats.faqMisses.length < 50) stats.faqMisses.push(question.slice(0, 150));
  statsDirty = true;
}
async function weeklyReport(guild, data = stats) {
  const channel = textChannel(guild, cfg.reportChannel);
  if (!channel) return false;
  const since = Date.now() - 7 * 86400000;
  const sanctions = Object.values(load('warnings.json', {})).flat().filter((w) => w.date >= since).length;
  const sources = Object.entries(data.byInvite).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const top = ranking().slice(0, 3);
  const embed = new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle(`📊 Weekly report (week of ${data.week})`)
    .addFields(
      { name: 'Members', value: String(guild.memberCount), inline: true },
      { name: 'Joined', value: String(data.joins), inline: true },
      { name: 'Left', value: String(data.leaves), inline: true },
      { name: 'Messages', value: String(data.messages), inline: true },
      { name: 'Sanctions (7 days)', value: String(sanctions), inline: true },
      { name: 'Where new members came from', value: sources.map(([s, n]) => `${s}: ${n}`).join('\n') || '—' },
      { name: 'Most active members', value: top.map(([id, e], n) => `${n + 1}. <@${id}> (level ${levelOf(e.xp).level})`).join('\n') || '—' },
      { name: 'Questions the FAQ could not answer', value: data.faqMisses.slice(0, 10).map((q) => `• ${q}`).join('\n').slice(0, 1024) || '—' },
    )
    .setTimestamp();
  await channel.send({ embeds: [embed], allowedMentions: { parse: [] } }).catch(() => {});
  return true;
}

// ---------- Tâches planifiées ----------
const schedule = load('schedule.json', {});
async function tick(client) {
  const guild = client.guilds.cache.get(config.guildId);
  if (!guild) return;
  await endGiveaways(client);
  if (levelsDirty) {
    save('levels.json', levels);
    levelsDirty = false;
  }
  if (statsDirty) {
    save('stats.json', stats);
    statsDirty = false;
  }
  const today = new Date().toISOString().slice(0, 10);
  if (schedule.backupDay !== today) {
    schedule.backupDay = today;
    save('schedule.json', schedule);
    await runBackup(guild).catch((e) => console.error(`Sauvegarde: ${e.message}`));
  }
  if (stats.week !== weekKey()) {
    const finished = stats;
    stats = emptyStats();
    save('stats.json', stats);
    await weeklyReport(guild, finished);
    await postOfTheWeek(guild);
  }
}

function start(client) {
  const guild = client.guilds.cache.get(config.guildId);
  if (guild) syncInvites(guild);
  const run = () => tick(client).catch((e) => console.error(`Tâches: ${e.message}`));
  run();
  setInterval(run, 60000);

  client.on(Events.MessageCreate, (m) => {
    if (m.guild && !m.author.bot) {
      stats.messages += 1;
      statsDirty = true;
    }
    gainXp(m).catch(console.error);
    showcaseReact(m).catch(console.error);
  });
  client.on(Events.GuildMemberAdd, (member) => trackJoin(member).catch(console.error));
  client.on(Events.GuildMemberRemove, () => {
    stats.leaves += 1;
    statsDirty = true;
  });
  client.on(Events.InviteCreate, (inv) => inviteUses.set(inv.code, inv.uses || 0));
  client.on(Events.InviteDelete, (inv) => inviteUses.delete(inv.code));
  client.on(Events.GuildAuditLogEntryCreate, (entry, g) => watchAudit(entry, g, client).catch(console.error));
  client.on(Events.InteractionCreate, (i) => {
    if (!i.isButton() || !i.inGuild()) return;
    const handler = i.customId === ALERTS_ID ? toggleAlerts : i.customId === ENTER_ID ? enterGiveaway : null;
    if (handler) handler(i).catch((e) => console.error(`Bouton ${i.customId}: ${e.message}`));
  });
  console.log('✅ Communauté : niveaux, concours, vitrine, anti-piratage, sauvegarde, invitations, bilan hebdomadaire');
}

// ---------- Commandes ----------
const commands = [
  {
    data: new SlashCommandBuilder().setName('rank').setDescription('Show your level and XP').addUserOption((o) => o.setName('user').setDescription('Another member')),
    async execute(i) {
      const user = i.options.getUser('user') || i.user;
      const entry = levels[user.id];
      if (!entry) return ephemeral(i, `${user.id === i.user.id ? 'You have' : `${user.username} has`} no XP yet. Chat in the server to earn some!`);
      const { level, into, need } = levelOf(entry.xp);
      const position = ranking().findIndex(([id]) => id === user.id) + 1;
      const filled = Math.round((into / need) * 12);
      const embed = new EmbedBuilder()
        .setColor(0x4048ff)
        .setAuthor({ name: user.username, iconURL: user.displayAvatarURL() })
        .setDescription(`**Level ${level}** · rank #${position}\n${'🟦'.repeat(filled)}${'⬜'.repeat(12 - filled)}\n${into} / ${need} XP to level ${level + 1} · ${entry.messages} messages`);
      await i.reply({ embeds: [embed], ephemeral: true });
    },
  },
  {
    data: new SlashCommandBuilder().setName('leaderboard').setDescription('Top 10 most active members'),
    async execute(i) {
      const top = ranking().slice(0, 10);
      if (!top.length) return ephemeral(i, 'Nobody has XP yet. Be the first!');
      const medals = ['🥇', '🥈', '🥉'];
      const embed = new EmbedBuilder()
        .setColor(0xf9cd0b)
        .setTitle('🏆 SaTT community leaderboard')
        .setDescription(top.map(([id, e], n) => `${medals[n] || `**${n + 1}.**`} <@${id}> · level ${levelOf(e.xp).level} · ${e.xp} XP`).join('\n'));
      await i.reply({ embeds: [embed], allowedMentions: { parse: [] } });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('giveaway')
      .setDescription('Start a giveaway in this channel')
      .addStringOption((o) => o.setName('prize').setDescription('What can be won').setRequired(true).setMaxLength(200))
      .addIntegerOption((o) => o.setName('minutes').setDescription('Duration in minutes (max 43200 = 30 days)').setRequired(true).setMinValue(1).setMaxValue(43200))
      .addIntegerOption((o) => o.setName('winners').setDescription('Number of winners (default 1)').setMinValue(1).setMaxValue(20))
      .setDefaultMemberPermissions(P.ManageGuild),
    async execute(i) {
      const g = {
        channelId: i.channel.id,
        prize: i.options.getString('prize', true),
        winners: i.options.getInteger('winners') ?? 1,
        endsAt: Date.now() + i.options.getInteger('minutes', true) * 60000,
        entrants: [],
        ended: false,
      };
      const message = await i.channel.send({ embeds: [giveawayEmbed(g)], components: [enterRow(false)] });
      giveaways[message.id] = g;
      save('giveaways.json', giveaways);
      await ephemeral(i, `✅ Giveaway started: ${message.url}`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('backup').setDescription('Save the server structure now (channels, roles, permissions)').setDefaultMemberPermissions(P.Administrator),
    async execute(i) {
      await i.deferReply({ ephemeral: true });
      const r = await runBackup(i.guild);
      await i.editReply(`✅ Backup saved (${r.day}): ${r.channels} channels, ${r.roles} roles. A backup is also made automatically every day.`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('invites').setDescription('Show how many members each invite link brought').setDefaultMemberPermissions(P.ManageGuild),
    async execute(i) {
      const invites = await syncInvites(i.guild);
      if (!invites?.size) return ephemeral(i, 'No invite links found.');
      const lines = [...invites.values()].sort((a, b) => (b.uses || 0) - (a.uses || 0)).map((inv) => `\`${inv.code}\` · **${inv.uses || 0}** member(s)${inviteLabels[inv.code] ? ` · ${inviteLabels[inv.code]}` : ''}`);
      await i.reply({ embeds: [new EmbedBuilder().setColor(0x4048ff).setTitle('📥 Invite links').setDescription(lines.join('\n').slice(0, 4000))], ephemeral: true });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('invite-create')
      .setDescription('Create a permanent invite link with a label, to measure where members come from')
      .addStringOption((o) => o.setName('label').setDescription('Where you will share it: website, X, Telegram…').setRequired(true).setMaxLength(40))
      .setDefaultMemberPermissions(P.ManageGuild),
    async execute(i) {
      const channel = textChannel(i.guild, config.onboarding.rulesChannelName);
      const invite = await channel.createInvite({ maxAge: 0, maxUses: 0, unique: true, reason: `Tracking link: ${i.options.getString('label', true)}` });
      inviteLabels[invite.code] = i.options.getString('label', true);
      save('invites.json', inviteLabels);
      inviteUses.set(invite.code, 0);
      await ephemeral(i, `✅ Link for **${inviteLabels[invite.code]}**: https://discord.gg/${invite.code}`);
    },
  },
  {
    data: new SlashCommandBuilder().setName('weekly-report').setDescription('Post the activity report of the current week in the staff channel').setDefaultMemberPermissions(P.ManageGuild),
    async execute(i) {
      const done = await weeklyReport(i.guild);
      await ephemeral(i, done ? '✅ Report posted in the staff channel.' : '❌ Staff channel not found.');
    },
  },
];

const knowsInvite = (code) => inviteUses.has(code);

module.exports = { start, commands, alertsPanel, recordFaqMiss, knowsInvite };
