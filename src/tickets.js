// Tickets de support : un bouton dans #support ouvre un salon privé entre le membre et le staff.
// Les arnaqueurs ne peuvent pas s'y glisser, contrairement aux messages privés.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, ChannelType, EmbedBuilder, PermissionFlagsBits: P } = require('discord.js');
const config = require('./config');
const { modEmbed, sendLog } = require('./logger');

const OPEN_ID = 'ticket:open';
const CLOSE_ID = 'ticket:close';
const CATEGORY = '🎫 TICKETS';
const topicFor = (userId) => `ticket:${userId}`;

function buildPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle('🎫 Need private help? Open a ticket')
    .setDescription(
      'Click the button below to open a **private channel** that only you and the SaTT team can see.\n\n' +
        'Use it for anything personal: your account, a payment, a campaign problem.\n' +
        'For the fastest answer you can also email **contact@satt.com** or **support@satt.com**.\n\n' +
        '🔐 Real support happens here or by email, **never** in DMs. Never share your seed phrase or private key, not even with us.',
    );
  const button = new ButtonBuilder().setCustomId(OPEN_ID).setLabel('Open a ticket').setEmoji('🎫').setStyle(ButtonStyle.Primary);
  return { embeds: [embed.toJSON()], components: [new ActionRowBuilder().addComponents(button).toJSON()] };
}

async function open(i) {
  await i.deferReply({ ephemeral: true });
  const { guild, user } = i;
  const existing = guild.channels.cache.find((c) => c.topic === topicFor(user.id));
  if (existing) return i.editReply(`You already have an open ticket: ${existing}`);

  const staffRoles = [config.onboarding.moderatorRole, config.onboarding.adminRole]
    .map((name) => guild.roles.cache.find((r) => r.name === name))
    .filter(Boolean);
  const category =
    guild.channels.cache.find((c) => c.type === ChannelType.GuildCategory && c.name === CATEGORY) ??
    (await guild.channels.create({
      name: CATEGORY,
      type: ChannelType.GuildCategory,
      permissionOverwrites: [
        { id: guild.id, deny: [P.ViewChannel] },
        { id: guild.members.me.id, allow: [P.ViewChannel, P.ManageChannels, P.SendMessages, P.ReadMessageHistory] },
      ],
    }));

  const access = [P.ViewChannel, P.SendMessages, P.ReadMessageHistory, P.AttachFiles, P.EmbedLinks];
  const channel = await guild.channels.create({
    name: `ticket-${user.username}`.slice(0, 90),
    type: ChannelType.GuildText,
    parent: category.id,
    topic: topicFor(user.id),
    permissionOverwrites: [
      { id: guild.id, deny: [P.ViewChannel] },
      { id: user.id, allow: access },
      ...staffRoles.map((r) => ({ id: r.id, allow: access })),
      { id: guild.members.me.id, allow: [...access, P.ManageChannels] }, // le bot garde l'accès sans être Administrateur
    ],
  });

  const close = new ButtonBuilder().setCustomId(CLOSE_ID).setLabel('Close the ticket').setEmoji('🔒').setStyle(ButtonStyle.Secondary);
  await channel.send({
    content: `${user} ${staffRoles.join(' ')}`,
    embeds: [
      new EmbedBuilder()
        .setColor(0x4048ff)
        .setTitle('🎫 Support ticket')
        .setDescription(
          `Hello ${user}, describe your problem here and the SaTT team will answer as soon as possible.\n\n` +
            'Helpful details: what you were doing, what you expected, what happened, and a screenshot.\n' +
            '🔐 Never share your seed phrase, private key or password.',
        ),
    ],
    components: [new ActionRowBuilder().addComponents(close)],
    allowedMentions: { users: [user.id], roles: staffRoles.map((r) => r.id) },
  });
  await i.editReply(`✅ Your ticket is open: ${channel}`);
  await sendLog(guild, modEmbed({ action: 'info', target: user, reason: `🎫 Ticket opened: ${channel}` }));
}

async function close(i) {
  const { channel, guild, user, member } = i;
  const ownerId = channel.topic?.startsWith('ticket:') ? channel.topic.slice(7) : null;
  if (!ownerId) return i.reply({ content: '❌ This is not a ticket channel.', ephemeral: true });
  if (user.id !== ownerId && !member.permissions.has(P.ManageMessages)) {
    return i.reply({ content: '❌ Only the ticket owner or the team can close it.', ephemeral: true });
  }
  await i.reply('🔒 Ticket closed. This channel will be deleted in a few seconds.');
  // La conversation est gardée dans le journal du staff avant la suppression du salon.
  const embed = modEmbed({ action: 'info', target: user, reason: `🔒 Ticket closed: #${channel.name} (opened by <@${ownerId}>)` });
  const messages = await channel.messages.fetch({ limit: 100 }).catch(() => null);
  const lines = messages
    ? [...messages.values()]
        .reverse()
        .filter((m) => m.content || m.attachments.size)
        .map((m) => `[${m.createdAt.toISOString().slice(0, 16).replace('T', ' ')}] ${m.author.tag}: ${m.content}${m.attachments.size ? ` ${m.attachments.map((a) => a.url).join(' ')}` : ''}`)
    : [];
  const logChannel = guild.channels.cache.get(config.logChannelId);
  const files = lines.length ? [{ attachment: Buffer.from(lines.join('\n'), 'utf8'), name: `${channel.name}.txt` }] : [];
  if (logChannel?.isTextBased()) await logChannel.send({ embeds: [embed], files }).catch(() => {});
  setTimeout(() => channel.delete('Ticket closed').catch(() => {}), 6000);
}

// Renvoie true si l'interaction concernait un ticket.
async function handleInteraction(i) {
  if (!i.isButton()) return false;
  if (i.customId === OPEN_ID) return open(i).then(() => true);
  if (i.customId === CLOSE_ID) return close(i).then(() => true);
  return false;
}

module.exports = { buildPanel, handleInteraction };
