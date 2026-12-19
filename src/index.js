const { Client, GatewayIntentBits, Partials, Events, Collection, ActivityType, GuildVerificationLevel, EmbedBuilder } = require('discord.js');
const config = require('./config');
const commands = require('./commands');
const automod = require('./automod');
const onboarding = require('./onboarding');
const socials = require('./socials');
const faq = require('./faq');
const pools = require('./pools');
const impersonation = require('./impersonation');
const tickets = require('./tickets');
const community = require('./community');
const extras = require('./extras');
const { modEmbed, sendLog, COLORS } = require('./logger');

if (!config.token) {
  console.error('❌ DISCORD_TOKEN manquant dans .env');
  process.exit(1);
}

const client = new Client({
  intents: [
    GatewayIntentBits.Guilds,
    GatewayIntentBits.GuildMembers,
    GatewayIntentBits.GuildMessages,
    GatewayIntentBits.MessageContent,
    GatewayIntentBits.GuildModeration,
    GatewayIntentBits.AutoModerationExecution,
    GatewayIntentBits.GuildInvites,
  ],
  partials: [Partials.Message, Partials.Channel],
});

const commandMap = new Collection(commands.map((c) => [c.data.name, c]));

client.once(Events.ClientReady, (c) => {
  console.log(`✅ Connecté en tant que ${c.user.tag}`);
  c.user.setPresence({ activities: [{ name: 'over the SaTT community', type: ActivityType.Watching }], status: 'online' });
  socials.start(c);
  pools.start(c);
  community.start(c);
  extras.start(c);
});

// Commandes slash
client.on(Events.InteractionCreate, async (i) => {
  if (!i.inGuild()) return;
  if (i.isButton() || i.isStringSelectMenu()) {
    await (async () => (await onboarding.handleInteraction(i)) || (await faq.handleInteraction(i)) || tickets.handleInteraction(i))().catch(async (err) => {
      console.error('Erreur accueil:', err);
      const msg = { content: '❌ Something went wrong, please contact a moderator.', ephemeral: true };
      if (i.replied || i.deferred) await i.editReply(msg).catch(() => {});
      else await i.reply(msg).catch(() => {});
    });
    return;
  }
  if (!i.isChatInputCommand()) return;
  const cmd = commandMap.get(i.commandName);
  if (!cmd) return;
  try {
    await cmd.execute(i);
  } catch (err) {
    console.error(`Erreur /${i.commandName}:`, err);
    const msg = { content: '❌ Something went wrong. Check my permissions and role position.', ephemeral: true };
    if (i.replied || i.deferred) await i.followUp(msg).catch(() => {});
    else await i.reply(msg).catch(() => {});
  }
});

// AutoMod (y compris sur les messages modifiés, pour éviter le contournement)
client.on(Events.MessageCreate, (m) =>
  automod
    .handleMessage(m)
    .then((removed) => removed || faq.handleMessage(m))
    .catch(console.error),
);
client.on(Events.MessageUpdate, async (oldMsg, newMsg) => {
  if (newMsg.partial) newMsg = await newMsg.fetch().catch(() => null);
  if (!newMsg || newMsg.author?.bot || !newMsg.guild) return;
  if (!oldMsg.partial && oldMsg.content === newMsg.content) return;

  if (!oldMsg.partial) {
    await sendLog(
      newMsg.guild,
      modEmbed({
        action: 'info',
        target: newMsg.author,
        reason: `✏️ Message edited in ${newMsg.channel}`,
        fields: [
          { name: 'Before', value: oldMsg.content || '—' },
          { name: 'After', value: newMsg.content || '—' },
        ],
      }),
    );
  }
  automod.handleMessage(newMsg, { edit: true }).catch(console.error);
});

client.on(Events.MessageDelete, async (m) => {
  if (m.partial || !m.guild || m.author?.bot) return;
  await sendLog(
    m.guild,
    modEmbed({ action: 'info', target: m.author, reason: `🗑️ Message deleted in ${m.channel}`, fields: [{ name: 'Content', value: m.content || '(no text)' }] }),
  );
});

// Anti-raid, comptes suspects et message de bienvenue
const joins = [];
let raidMode = false;

client.on(Events.GuildMemberAdd, async (member) => {
  const { antiRaid } = config;
  const now = Date.now();

  joins.push(now);
  while (joins.length && now - joins[0] > antiRaid.burstIntervalMs) joins.shift();

  if (joins.length >= antiRaid.burstCount && !raidMode) {
    raidMode = true;
    setTimeout(() => (raidMode = false), antiRaid.raidCooldownMs);
    const raised = await member.guild.setVerificationLevel(GuildVerificationLevel.High, 'Anti-raid').then(() => true).catch(() => false);
    await sendLog(
      member.guild,
      new EmbedBuilder()
        .setColor(COLORS.raid)
        .setTitle('🚨 RAID DETECTED')
        .setDescription(
          `${joins.length} joins in ${antiRaid.burstIntervalMs / 1000}s.\n` +
            (raised ? 'Verification level raised to **High**. Lower it back once the raid is over.' : 'Could not raise the verification level (missing Manage Server permission).'),
        )
        .setTimestamp(),
    );
  }

  const ageDays = (now - member.user.createdTimestamp) / 86400000;
  if (await impersonation.check(member)) return;

  if (ageDays < antiRaid.minAccountAgeDays) {
    await sendLog(
      member.guild,
      modEmbed({ action: 'raid', target: member.user, reason: `🆕 New account (${ageDays.toFixed(1)} days old)${antiRaid.newAccountAction === 'kick' ? ', kicked' : ''}` }),
    );
    if (antiRaid.newAccountAction === 'kick') {
      await member.send(`Your account is too new to join **${member.guild.name}**. Please come back in a few days.`).catch(() => {});
      await member.kick('Anti-raid: account too new').catch(() => {});
    }
  }
  // Le message de bienvenue est envoyé quand le membre accepte le règlement (onboarding.js).
});

// Messages bloqués par l'AutoMod intégré de Discord : le bot ajoute la sanction progressive.
client.on(Events.AutoModerationActionExecution, (execution) => automod.handleNative(execution).catch(console.error));

// Un membre qui se renomme « SaTT Support » après son arrivée est traité comme à l'entrée.
client.on(Events.GuildMemberUpdate, (oldMember, member) => {
  if (oldMember.displayName !== member.displayName) impersonation.check(member).catch(console.error);
});

process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));
// Erreur fatale : on sort proprement, le lanceur (systemd ou le .bat) relance le bot.
process.on('uncaughtException', (err) => {
  console.error('Erreur fatale:', err);
  process.exit(1);
});

client.login(config.token);
