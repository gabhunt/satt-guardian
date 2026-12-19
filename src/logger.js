const { EmbedBuilder } = require('discord.js');
const config = require('./config');

const COLORS = {
  ban: 0xe74c3c,
  unban: 0x2ecc71,
  kick: 0xe67e22,
  timeout: 0xf1c40f,
  untimeout: 0x2ecc71,
  warn: 0xf39c12,
  automod: 0x9b59b6,
  raid: 0xff0000,
  info: 0x3498db,
};

function modEmbed({ action, target, moderator, reason, fields = [], color }) {
  const embed = new EmbedBuilder()
    .setColor(color ?? COLORS[action] ?? COLORS.info)
    .setTitle(`🛡️ ${action.toUpperCase()}`)
    .setTimestamp();

  if (target) embed.addFields({ name: 'User', value: `${target.tag ?? target.username} (${target.id})`, inline: true });
  if (moderator) embed.addFields({ name: 'Moderator', value: String(moderator), inline: true });
  if (reason) embed.addFields({ name: 'Reason', value: String(reason).slice(0, 1024) });
  for (const f of fields) embed.addFields({ name: f.name, value: String(f.value).slice(0, 1024) || '—', inline: !!f.inline });
  if (target?.displayAvatarURL) embed.setThumbnail(target.displayAvatarURL());
  return embed;
}

async function sendLog(guild, embed) {
  if (!config.logChannelId) return;
  const channel =
    guild.channels.cache.get(config.logChannelId) ??
    (await guild.channels.fetch(config.logChannelId).catch(() => null));
  if (channel?.isTextBased()) await channel.send({ embeds: [embed] }).catch(() => {});
}

module.exports = { modEmbed, sendLog, COLORS };
