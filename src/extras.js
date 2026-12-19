// Compléments : journal des départs et des actions du staff, votes sur les suggestions,
// signalement des coupures du bot, commande /help.
const fs = require('fs');
const path = require('path');
const { Events, EmbedBuilder, SlashCommandBuilder, AuditLogEvent } = require('discord.js');
const config = require('./config');
const { modEmbed, sendLog, COLORS } = require('./logger');

// ---------- Coupures : le bot signale au staff quand il a été hors ligne ----------
const beatFile = path.join(__dirname, '..', 'data', 'heartbeat.json');
function beat() {
  fs.mkdirSync(path.dirname(beatFile), { recursive: true });
  fs.writeFileSync(beatFile, JSON.stringify({ t: Date.now() }));
}
function duration(ms) {
  const min = Math.round(ms / 60000);
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60);
  return h < 48 ? `${h} h ${min % 60} min` : `${Math.floor(h / 24)} days`;
}
async function reportDowntime(guild) {
  let last = null;
  try {
    last = JSON.parse(fs.readFileSync(beatFile, 'utf8')).t;
  } catch {}
  beat();
  setInterval(beat, 60000).unref();
  const gap = last ? Date.now() - last : 0;
  if (gap < 5 * 60000) return;
  await sendLog(
    guild,
    new EmbedBuilder()
      .setColor(COLORS.info)
      .setTitle('🟢 SaTT Guardian is back online')
      .setDescription(
        `I was offline for about **${duration(gap)}** (since <t:${Math.floor(last / 1000)}:f>).\n` +
          'During that time there was no automatic moderation, no FAQ answers, and new members could not accept the rules. ' +
          'Please check the channels for anything I missed.',
      )
      .setTimestamp(),
  );
}

// ---------- Actions faites à la main par le staff (clic droit dans Discord) ----------
const STAFF_ROLES = [config.onboarding.adminRole, config.onboarding.moderatorRole, config.onboarding.ownerRole];
async function logStaffAction(entry, guild, client) {
  const { executorId, targetId, action } = entry;
  if (!executorId || executorId === client.user.id) return; // les actions du bot sont déjà journalisées
  const target = targetId ? await client.users.fetch(targetId).catch(() => null) : null;
  const by = `<@${executorId}>`;
  const reason = entry.reason || 'No reason given';
  const log = (kind, text, fields = []) => sendLog(guild, modEmbed({ action: kind, target, moderator: by, reason: text, fields }));

  if (action === AuditLogEvent.MemberBanAdd) return log('ban', `Banned by hand: ${reason}`);
  if (action === AuditLogEvent.MemberBanRemove) return log('unban', `Unbanned by hand: ${reason}`);
  if (action === AuditLogEvent.MemberKick) return log('kick', `Kicked by hand: ${reason}`);
  if (action === AuditLogEvent.MemberUpdate) {
    const change = entry.changes?.find((c) => c.key === 'communication_disabled_until');
    if (!change) return;
    if (change.new) return log('timeout', `Muted by hand until <t:${Math.floor(new Date(change.new).getTime() / 1000)}:f>: ${reason}`);
    return log('untimeout', 'Mute removed by hand');
  }
  if (action === AuditLogEvent.MemberRoleUpdate) {
    // Seuls les rôles d'équipe sont journalisés : un rôle Admin donné sans que tu le saches doit se voir.
    for (const change of entry.changes || []) {
      const roles = (change.new || []).filter((r) => STAFF_ROLES.includes(r.name));
      if (!roles.length) continue;
      const given = change.key === '$add';
      await log('raid', `${given ? '🔑 Staff role GIVEN' : 'Staff role removed'}: ${roles.map((r) => r.name).join(', ')}`);
    }
  }
}

// ---------- /help ----------
const HELP = {
  en: {
    title: '🛡️ What SaTT Guardian can do for you',
    lines: [
      '**❓ Questions**: ask in the support or FAQ channel, or mention me anywhere. I answer from the official SaTT FAQ, in English or in French. `/faq` shows every question.',
      '**🎫 Private help**: open a ticket with the button in the support channel, or email **support@satt.com**.',
      '**🔔 New campaigns**: use the button in the campaigns channel to be pinged for each new campaign.',
      '**🏆 Activity**: `/rank` shows your level, `/leaderboard` the most active members.',
      '**🚨 Scammers**: `/report` sends a private report to the moderators.',
      '**📜 Rules**: 1st offence = muted 15 min, 2nd = 30 min, 3rd = permanent ban. Scams are banned immediately.',
      '🔐 The team will **never** DM you first or ask for your password or seed phrase.',
    ],
  },
  fr: {
    title: '🛡️ Ce que SaTT Guardian peut faire pour toi',
    lines: [
      "**❓ Questions** : pose ta question dans le salon support ou FAQ, ou mentionne-moi n'importe où. Je réponds avec la FAQ officielle SaTT, en français ou en anglais. `/faq` affiche toutes les questions.",
      '**🎫 Aide privée** : ouvre un ticket avec le bouton du salon support, ou écris à **support@satt.com**.',
      '**🔔 Nouvelles campagnes** : le bouton du salon campaigns te prévient à chaque nouvelle campagne.',
      '**🏆 Activité** : `/rank` affiche ton niveau, `/leaderboard` les membres les plus actifs.',
      '**🚨 Arnaqueurs** : `/report` envoie un signalement privé aux modérateurs.',
      '**📜 Règles** : 1re infraction = muet 15 min, 2e = 30 min, 3e = ban définitif. Les arnaques sont bannies immédiatement.',
      "🔐 L'équipe ne t'écrira **jamais** en privé en premier et ne te demandera jamais ton mot de passe ni ta phrase secrète.",
    ],
  },
};
const commands = [
  {
    data: new SlashCommandBuilder().setName('help').setDescription('What SaTT Guardian can do for you'),
    async execute(i) {
      const t = HELP[i.locale?.startsWith('fr') ? 'fr' : 'en'];
      const embed = new EmbedBuilder().setColor(0x4048ff).setTitle(t.title).setDescription(t.lines.join('\n\n'));
      await i.reply({ embeds: [embed], ephemeral: true });
    },
  },
];

function start(client) {
  const guild = client.guilds.cache.get(config.guildId);
  if (guild) reportDowntime(guild).catch(console.error);

  // Votes sur les suggestions, salut sur les présentations.
  client.on(Events.MessageCreate, async (m) => {
    if (!m.guild || m.author.bot) return;
    if (m.channel.name === 'suggestions' && (m.content || '').length >= 10) {
      await m.react('👍').catch(() => {});
      await m.react('👎').catch(() => {});
    } else if (m.channel.name === 'introductions') {
      await m.react('👋').catch(() => {});
    }
  });

  client.on(Events.GuildMemberRemove, (member) => {
    const roles = member.roles?.cache.filter((r) => r.id !== member.guild.id).map((r) => r.name).join(', ');
    const since = member.joinedTimestamp ? ` (joined <t:${Math.floor(member.joinedTimestamp / 1000)}:R>)` : '';
    sendLog(
      member.guild,
      modEmbed({ action: 'info', target: member.user, reason: `📤 Left the server${since}`, fields: roles ? [{ name: 'Roles', value: roles }] : [] }),
    ).catch(console.error);
  });

  client.on(Events.GuildAuditLogEntryCreate, (entry, g) => logStaffAction(entry, g, client).catch(console.error));
  console.log('✅ Compléments : journal du staff et des départs, votes des suggestions, suivi des coupures, /help');
}

module.exports = { start, commands };
