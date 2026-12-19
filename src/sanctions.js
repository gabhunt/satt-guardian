const config = require('./config');
const { modEmbed, sendLog } = require('./logger');

// Applique la sanction prévue quand un membre atteint un palier d'avertissements.
async function applyThresholds(member, count) {
  // Au-delà du dernier palier (un ban qui aurait échoué, par exemple), on réapplique le dernier.
  const last = Math.max(...Object.keys(config.warnThresholds).map(Number));
  const rule = config.warnThresholds[Math.min(count, last)];
  if (!rule) return null;

  const reason = `Offence #${count}`;
  try {
    if (rule.action === 'timeout') await member.timeout(rule.durationMs, reason);
    else if (rule.action === 'kick') await member.kick(reason);
    else if (rule.action === 'ban') await member.ban({ reason });
  } catch (err) {
    console.error(`Sanction automatique impossible pour ${member.user.tag}:`, err.message);
    return null;
  }

  const fields = rule.durationMs ? [{ name: 'Duration', value: `${Math.round(rule.durationMs / 60000)} min`, inline: true }] : [];
  await sendLog(member.guild, modEmbed({ action: rule.action, target: member.user, moderator: 'Auto-sanction', reason, fields }));
  return rule.action;
}

module.exports = { applyThresholds };
