// Faux comptes d'équipe : un pseudo du type « SaTT Support » ou « Helpdesk » est la méthode
// d'arnaque la plus courante sur les serveurs crypto. Le compte est expulsé et peut revenir avec un autre nom.
const { PermissionFlagsBits } = require('discord.js');
const config = require('./config');
const { modEmbed, sendLog } = require('./logger');

const cfg = config.antiRaid;
const ROLE_WORDS = '(support|admin|team|official|help|mod|staff|guardian|bot|service)';
// Imitation certaine : « satt » + un mot de fonction, ou un nom de service d'assistance.
const CLEAR = new RegExp(`satt.*${ROLE_WORDS}|${ROLE_WORDS}.*satt|help ?desk|customer (service|care|support)|support (team|agent|desk)|tech(nical)? support`, 'i');

// Renvoie true si le membre a été expulsé.
async function check(member) {
  if (member.user.bot || member.id === member.guild.ownerId) return false;
  if (member.permissions.has(PermissionFlagsBits.ManageMessages)) return false; // le vrai staff

  const name = [member.user.username, member.user.globalName, member.nickname].filter(Boolean).join(' ');
  const clear = CLEAR.test(name);
  const suspicious = cfg.suspiciousNames.find((n) => name.toLowerCase().includes(n));
  if (!clear && !suspicious) return false;

  const kick = clear && cfg.impersonationAction === 'kick';
  if (kick) {
    await member
      .send(
        `You were removed from **${member.guild.name}** because your name looks like a SaTT team or support account. ` +
          'Change your name and you are welcome to join again. If this is a mistake, email support@satt.com.',
      )
      .catch(() => {});
  }
  const kicked = kick && (await member.kick('Impersonation of the team').then(() => true, () => false));
  await sendLog(
    member.guild,
    modEmbed({
      action: kicked ? 'kick' : 'raid',
      target: member.user,
      moderator: 'AutoMod',
      reason: `Name looks like a team account: "${name}"${kicked ? '' : '. Not removed, please check this member.'}`,
    }),
  );
  return kicked;
}

module.exports = { check };
