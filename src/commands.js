const { SlashCommandBuilder, PermissionFlagsBits, EmbedBuilder, ChannelType } = require('discord.js');
const storage = require('./storage');
const { modEmbed, sendLog, COLORS } = require('./logger');
const { applyThresholds } = require('./sanctions');
const socials = require('./socials');
const faq = require('./faq');

const fail = (i, msg) => i.reply({ content: `❌ ${msg}`, ephemeral: true });
const ok = (i, msg) => i.reply({ content: `✅ ${msg}`, ephemeral: true });

// Vérifie qu'on a le droit de sanctionner ce membre (hiérarchie des rôles)
function checkTarget(i, member) {
  if (!member) return 'This user is not on the server.';
  if (member.id === i.user.id) return 'You cannot moderate yourself.';
  if (member.id === i.guild.ownerId) return 'You cannot moderate the server owner.';
  if (member.roles.highest.position >= i.guild.members.me.roles.highest.position)
    return 'My role is not high enough to moderate this user. Move my role higher.';
  if (i.user.id !== i.guild.ownerId && member.roles.highest.position >= i.member.roles.highest.position)
    return 'This user has a role equal to or higher than yours.';
  return null;
}

const dm = (user, text) => user.send(text).catch(() => {});

const commands = [
  {
    data: new SlashCommandBuilder()
      .setName('ban')
      .setDescription('Ban a member')
      .addUserOption((o) => o.setName('user').setDescription('Member to ban').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason'))
      .addIntegerOption((o) => o.setName('delete_days').setDescription('Delete their messages from the last X days (0-7)').setMinValue(0).setMaxValue(7))
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
    async execute(i) {
      const user = i.options.getUser('user', true);
      const reason = i.options.getString('reason') || 'No reason provided';
      const days = i.options.getInteger('delete_days') ?? 0;
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      if (member) {
        const err = checkTarget(i, member);
        if (err) return fail(i, err);
        await dm(user, `🔨 You have been banned from **${i.guild.name}**. Reason: ${reason}`);
      }
      await i.guild.members.ban(user.id, { reason: `${i.user.tag}: ${reason}`, deleteMessageSeconds: days * 86400 });
      await ok(i, `**${user.tag}** has been banned.`);
      await sendLog(i.guild, modEmbed({ action: 'ban', target: user, moderator: i.user, reason }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unban')
      .setDescription('Unban a user')
      .addStringOption((o) => o.setName('user_id').setDescription('ID of the user').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason'))
      .setDefaultMemberPermissions(PermissionFlagsBits.BanMembers),
    async execute(i) {
      const id = i.options.getString('user_id', true).trim();
      const reason = i.options.getString('reason') || 'No reason provided';
      const user = await i.guild.members.unban(id, `${i.user.tag}: ${reason}`).catch(() => null);
      if (!user) return fail(i, 'This user is not banned or the ID is invalid.');
      await ok(i, `**${user.tag}** has been unbanned.`);
      await sendLog(i.guild, modEmbed({ action: 'unban', target: user, moderator: i.user, reason }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('kick')
      .setDescription('Kick a member')
      .addUserOption((o) => o.setName('user').setDescription('Member to kick').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason'))
      .setDefaultMemberPermissions(PermissionFlagsBits.KickMembers),
    async execute(i) {
      const member = i.options.getMember('user');
      const reason = i.options.getString('reason') || 'No reason provided';
      const err = checkTarget(i, member);
      if (err) return fail(i, err);
      await dm(member.user, `👢 You have been kicked from **${i.guild.name}**. Reason: ${reason}`);
      await member.kick(`${i.user.tag}: ${reason}`);
      await ok(i, `**${member.user.tag}** has been kicked.`);
      await sendLog(i.guild, modEmbed({ action: 'kick', target: member.user, moderator: i.user, reason }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('timeout')
      .setDescription('Temporarily mute a member')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addIntegerOption((o) => o.setName('minutes').setDescription('Duration in minutes (max 40320 = 28 days)').setRequired(true).setMinValue(1).setMaxValue(40320))
      .addStringOption((o) => o.setName('reason').setDescription('Reason'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
    async execute(i) {
      const member = i.options.getMember('user');
      const minutes = i.options.getInteger('minutes', true);
      const reason = i.options.getString('reason') || 'No reason provided';
      const err = checkTarget(i, member);
      if (err) return fail(i, err);
      await member.timeout(minutes * 60000, `${i.user.tag}: ${reason}`);
      await dm(member.user, `🔇 You have been timed out on **${i.guild.name}** for ${minutes} min. Reason: ${reason}`);
      await ok(i, `**${member.user.tag}** is timed out for ${minutes} min.`);
      await sendLog(i.guild, modEmbed({ action: 'timeout', target: member.user, moderator: i.user, reason, fields: [{ name: 'Duration', value: `${minutes} min`, inline: true }] }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('untimeout')
      .setDescription('Remove a timeout')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
    async execute(i) {
      const member = i.options.getMember('user');
      const err = checkTarget(i, member);
      if (err) return fail(i, err);
      await member.timeout(null, `Removed by ${i.user.tag}`);
      await ok(i, `Timeout removed for **${member.user.tag}**.`);
      await sendLog(i.guild, modEmbed({ action: 'untimeout', target: member.user, moderator: i.user }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('warn')
      .setDescription('Warn a member (1st = muted 15 min, 2nd = 30 min, 3rd = ban)')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
    async execute(i) {
      const member = i.options.getMember('user');
      const reason = i.options.getString('reason', true);
      const err = checkTarget(i, member);
      if (err) return fail(i, err);
      const count = storage.addWarning(i.guild.id, member.id, { reason, moderator: i.user.tag });
      await dm(member.user, `⚠️ You received a warning on **${i.guild.name}** (${count} total). Reason: ${reason}`);
      const sanction = await applyThresholds(member, count);
      await ok(i, `**${member.user.tag}** warned (${count} total).${sanction ? ` Automatic sanction: **${sanction}**.` : ''}`);
      await sendLog(i.guild, modEmbed({ action: 'warn', target: member.user, moderator: i.user, reason, fields: [{ name: 'Total', value: count, inline: true }] }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('warnings')
      .setDescription("Show a member's warnings")
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
    async execute(i) {
      const user = i.options.getUser('user', true);
      const list = storage.getWarnings(i.guild.id, user.id);
      if (!list.length) return ok(i, `**${user.tag}** has no warnings.`);
      const lines = list.slice(-15).map((w, n) => `**${n + 1}.** <t:${Math.floor(w.date / 1000)}:d> — ${w.reason} *(by ${w.moderator})*`);
      const embed = new EmbedBuilder()
        .setColor(COLORS.warn)
        .setTitle(`Warnings for ${user.tag} (${list.length})`)
        .setDescription(lines.join('\n').slice(0, 4000));
      await i.reply({ embeds: [embed], ephemeral: true });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('clearwarnings')
      .setDescription("Clear all of a member's warnings")
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.Administrator),
    async execute(i) {
      const user = i.options.getUser('user', true);
      storage.clearWarnings(i.guild.id, user.id);
      await ok(i, `Warnings cleared for **${user.tag}**.`);
      await sendLog(i.guild, modEmbed({ action: 'info', target: user, moderator: i.user, reason: 'Warnings cleared' }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('purge')
      .setDescription('Delete messages in this channel')
      .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages (1-100)').setRequired(true).setMinValue(1).setMaxValue(100))
      .addUserOption((o) => o.setName('user').setDescription('Only delete messages from this user'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(i) {
      const amount = i.options.getInteger('amount', true);
      const user = i.options.getUser('user');
      await i.deferReply({ ephemeral: true });
      let toDelete;
      if (user) {
        const fetched = await i.channel.messages.fetch({ limit: 100 });
        toDelete = [...fetched.filter((m) => m.author.id === user.id).values()].slice(0, amount);
      } else {
        toDelete = amount;
      }
      const deleted = await i.channel.bulkDelete(toDelete, true);
      await i.editReply(`✅ ${deleted.size} message(s) deleted (messages older than 14 days cannot be bulk-deleted).`);
      await sendLog(i.guild, modEmbed({ action: 'info', moderator: i.user, reason: `Purge of ${deleted.size} message(s) in ${i.channel}${user ? ` from ${user.tag}` : ''}` }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('lock')
      .setDescription('Lock a channel (members can no longer write)')
      .addChannelOption((o) => o.setName('channel').setDescription('Channel (default: this one)').addChannelTypes(ChannelType.GuildText))
      .addStringOption((o) => o.setName('reason').setDescription('Reason'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(i) {
      const channel = i.options.getChannel('channel') || i.channel;
      const reason = i.options.getString('reason') || 'No reason provided';
      await channel.permissionOverwrites.edit(i.guild.roles.everyone, { SendMessages: false }, { reason });
      await channel.send(`🔒 This channel has been locked by the moderation team. Reason: ${reason}`).catch(() => {});
      await ok(i, `${channel} is locked.`);
      await sendLog(i.guild, modEmbed({ action: 'info', moderator: i.user, reason: `🔒 ${channel} locked: ${reason}` }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('unlock')
      .setDescription('Unlock a channel')
      .addChannelOption((o) => o.setName('channel').setDescription('Channel (default: this one)').addChannelTypes(ChannelType.GuildText))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(i) {
      const channel = i.options.getChannel('channel') || i.channel;
      await channel.permissionOverwrites.edit(i.guild.roles.everyone, { SendMessages: null });
      await channel.send('🔓 This channel is unlocked.').catch(() => {});
      await ok(i, `${channel} is unlocked.`);
      await sendLog(i.guild, modEmbed({ action: 'info', moderator: i.user, reason: `🔓 ${channel} unlocked` }));
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('slowmode')
      .setDescription('Set slowmode on this channel')
      .addIntegerOption((o) => o.setName('seconds').setDescription('0 to disable, max 21600').setRequired(true).setMinValue(0).setMaxValue(21600))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageMessages),
    async execute(i) {
      const seconds = i.options.getInteger('seconds', true);
      await i.channel.setRateLimitPerUser(seconds);
      await ok(i, seconds ? `Slowmode set to ${seconds}s.` : 'Slowmode disabled.');
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('userinfo')
      .setDescription('Information about a member')
      .addUserOption((o) => o.setName('user').setDescription('Member').setRequired(true))
      .setDefaultMemberPermissions(PermissionFlagsBits.ModerateMembers),
    async execute(i) {
      const user = i.options.getUser('user', true);
      const member = await i.guild.members.fetch(user.id).catch(() => null);
      const warnings = storage.getWarnings(i.guild.id, user.id).length;
      const embed = new EmbedBuilder()
        .setColor(COLORS.info)
        .setTitle(user.tag)
        .setThumbnail(user.displayAvatarURL())
        .addFields(
          { name: 'ID', value: user.id, inline: true },
          { name: 'Account created', value: `<t:${Math.floor(user.createdTimestamp / 1000)}:R>`, inline: true },
          { name: 'Joined', value: member ? `<t:${Math.floor(member.joinedTimestamp / 1000)}:R>` : 'Not on server', inline: true },
          { name: 'Warnings', value: String(warnings), inline: true },
          { name: 'Timed out', value: member?.isCommunicationDisabled() ? 'Yes' : 'No', inline: true },
          { name: 'Roles', value: member ? member.roles.cache.filter((r) => r.id !== i.guild.id).map((r) => `${r}`).join(' ').slice(0, 1024) || 'None' : '—' },
        );
      await i.reply({ embeds: [embed], ephemeral: true });
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('social')
      .setDescription('Announce a SaTT post or live stream in the social feed')
      .addStringOption((o) =>
        o
          .setName('platform')
          .setDescription('Platform')
          .setRequired(true)
          .addChoices(...Object.entries(socials.PLATFORMS).map(([value, p]) => ({ name: p.label, value }))),
      )
      .addStringOption((o) => o.setName('url').setDescription('Link to the post or the live').setRequired(true))
      .addStringOption((o) => o.setName('text').setDescription('Text shown in the announcement (default: taken from the link)'))
      .addBooleanOption((o) => o.setName('ping').setDescription('Mention @everyone'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    async execute(i) {
      const platform = i.options.getString('platform', true);
      const url = i.options.getString('url', true).trim();
      const text = i.options.getString('text');
      if (!/^https:\/\/\S+$/i.test(url)) return fail(i, 'The link must start with https://');
      await i.deferReply({ ephemeral: true });
      const preview = await socials.fetchPreview(url);
      const payload = socials.buildPost({
        platform,
        url,
        title: text || preview.title,
        description: text ? '' : preview.description,
        image: preview.image,
      });
      if (i.options.getBoolean('ping')) {
        payload.content = '@everyone';
        payload.allowedMentions = { parse: ['everyone'] };
      }
      const message = await socials.post(i.client, payload);
      await i.editReply(`✅ Published: ${message.url}`);
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('faq')
      .setDescription('Get an answer from the official SaTT FAQ')
      .addStringOption((o) => o.setName('question').setDescription('Your question (leave empty to see all questions)')),
    async execute(i) {
      const question = i.options.getString('question');
      if (!question) return i.reply({ embeds: [faq.listAll()], ephemeral: true });
      const results = faq.search(question);
      if (!results.length)
        return fail(
          i,
          faq.isFrench(question)
            ? "Je n'ai pas trouvé la réponse dans la FAQ SaTT. Écris à support@satt.com ou demande dans le salon support."
            : 'I could not find this in the SaTT FAQ. Email support@satt.com or ask in the support channel.',
        );
      await i.reply(
        faq.answer(
          results[0].entry,
          results.slice(1).map((r) => r.entry),
        ),
      );
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('report')
      .setDescription('Report a scammer or a rule breaker to the moderators (only they see it)')
      .addUserOption((o) => o.setName('user').setDescription('Member to report').setRequired(true))
      .addStringOption((o) => o.setName('reason').setDescription('What happened?').setRequired(true)),
    async execute(i) {
      const user = i.options.getUser('user', true);
      const reason = i.options.getString('reason', true);
      await sendLog(
        i.guild,
        modEmbed({ action: 'raid', target: user, moderator: `Reported by ${i.user.tag}`, reason, fields: [{ name: 'Channel', value: `${i.channel}`, inline: true }] }),
      );
      await ok(i, 'Thank you, the moderators have been notified. Never send money or your seed phrase to anyone.');
    },
  },
  {
    data: new SlashCommandBuilder()
      .setName('announce')
      .setDescription('Publish an official announcement in the announcements channel')
      .addStringOption((o) => o.setName('title').setDescription('Title').setRequired(true).setMaxLength(200))
      .addStringOption((o) => o.setName('message').setDescription('Text of the announcement (use \\n for a new line)').setRequired(true).setMaxLength(3500))
      .addStringOption((o) => o.setName('link').setDescription('Optional link (adds a button)'))
      .addStringOption((o) => o.setName('image').setDescription('Optional image link (https)'))
      .addBooleanOption((o) => o.setName('ping').setDescription('Mention @everyone'))
      .setDefaultMemberPermissions(PermissionFlagsBits.ManageGuild),
    async execute(i) {
      const channel = i.guild.channels.cache.find((c) => c.name === 'announcements' && c.isTextBased());
      if (!channel) return fail(i, 'The announcements channel was not found.');
      const link = i.options.getString('link');
      const image = i.options.getString('image');
      const isHttps = (u) => /^https:\/\/\S+$/i.test(u);
      if ((link && !isHttps(link)) || (image && !isHttps(image))) return fail(i, 'Links must start with https://');

      const embed = new EmbedBuilder()
        .setColor(0xf62054)
        .setAuthor({ name: 'SaTT official announcement', iconURL: i.guild.iconURL() ?? undefined })
        .setTitle(`📢 ${i.options.getString('title', true)}`)
        .setDescription(i.options.getString('message', true).replace(/\\n/g, '\n'))
        .setTimestamp();
      if (image) embed.setImage(image);
      const payload = { embeds: [embed] };
      if (link) payload.components = [{ type: 1, components: [{ type: 2, style: 5, label: 'Learn more', url: link }] }];
      if (i.options.getBoolean('ping')) {
        payload.content = '@everyone';
        payload.allowedMentions = { parse: ['everyone'] };
      }
      const message = await channel.send(payload);
      await ok(i, `Published: ${message.url}`);
    },
  },
];

commands.push(...require('./community').commands);
commands.push(...require('./extras').commands);

module.exports = commands;
