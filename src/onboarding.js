// Panneau d'accueil : le nouveau membre accepte le règlement et reçoit le rôle utilisateur.
// Tant qu'il n'a pas accepté, il ne voit que le salon du règlement.
const { ActionRowBuilder, ButtonBuilder, ButtonStyle, EmbedBuilder } = require('discord.js');
const config = require('./config');
const { modEmbed, sendLog } = require('./logger');

const ACCEPT_ID = 'onboarding:accept';
const cfg = config.onboarding;

function buildPanel() {
  const welcome = new EmbedBuilder()
    .setColor(0xf62054)
    .setTitle('Welcome to the official SaTT community 👋')
    .setDescription(
      'SaTT connects **advertisers** and **creators** through on-chain ad campaigns: brands fund a campaign, ' +
        'creators promote it, and rewards are paid automatically based on verified performance.\n\n' +
        'Read the rules below, then accept them to unlock the server.',
    )
    .setImage('attachment://banner.png');

  // Le site en grand, puis tous les réseaux officiels en boutons.
  const site = new EmbedBuilder()
    .setColor(0xf9cd0b)
    .setDescription(
      `# 🌐 [satt.com](${config.siteUrl})\n` +
        '**Our official website.** Create a campaign, join one and get paid, all in one place.\n\n' +
        'Follow SaTT: ' +
        config.links.map((l) => `[${l.label}](${l.url})`).join(' · '),
    );
  const link = (l) => new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(l.label).setEmoji(l.emoji).setURL(l.url);
  const siteRow = new ActionRowBuilder().addComponents(link({ label: 'Open satt.com', emoji: '🌐', url: config.siteUrl }));
  const linkRows = [];
  for (let n = 0; n < config.links.length && linkRows.length < 3; n += 5) {
    linkRows.push(new ActionRowBuilder().addComponents(config.links.slice(n, n + 5).map(link)));
  }

  const rules = new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle('📜 Community rules')
    .setDescription(
      [
        '**1. Be respectful.** No harassment, hate speech, discrimination or personal attacks.',
        '**2. No scams or impersonation.** Never pretend to be the team. The SaTT team will **never** DM you first and will **never** ask for your seed phrase, private key or a payment.',
        '**3. No spam, no advertising.** This server is about SaTT only. No spam, and no promotion of any other project, token, service, server or referral link, here or by DM to members.',
        '**4. No financial advice.** No price pumping, FUD or investment recommendations. Nothing said here is financial advice.',
        '**5. English only** in public channels, and keep each topic in the right channel.',
        '**6. No NSFW or illegal content.**',
        '**7. Protect yourself.** Only trust the links in the official links channel. Report suspicious messages to the moderators.',
        "**8. Follow Discord's rules.** The [Terms of Service](https://discord.com/terms) and [Community Guidelines](https://discord.com/guidelines) apply here.",
        '**9. Sanctions.** When you break a rule, your message is removed and you are warned. First offence: muted for 15 minutes. Second: muted for 30 minutes. Third: permanent ban. Scams and phishing: immediate permanent ban.',
      ].join('\n\n'),
    );

  const accept = new EmbedBuilder()
    .setColor(0x00cc9e)
    .setTitle('✅ Accept the rules to get access')
    .setDescription(
      'By clicking **I accept the rules**, you confirm that you have read the rules above and that you accept the sanctions:\n\n' +
        '⚠️ **1st offence:** message removed, warning, muted for 15 minutes\n' +
        '⏳ **2nd offence:** muted for 30 minutes\n' +
        '🔨 **3rd offence:** permanent ban\n' +
        '🚫 **Scams and phishing:** immediate permanent ban, no warning\n\n' +
        'This applies to insults in any language, spam, selling or advertising anything unrelated to SaTT, and asking members to contact you in private.',
    );

  const button = new ButtonBuilder().setCustomId(ACCEPT_ID).setLabel('I accept the rules').setEmoji('✅').setStyle(ButtonStyle.Success);

  return {
    embeds: [welcome, site, rules, accept].map((e) => e.toJSON()),
    components: [siteRow, ...linkRows, new ActionRowBuilder().addComponents(button)].map((r) => r.toJSON()),
  };
}

async function handleAccept(i) {
  const role = i.guild.roles.cache.find((r) => r.name === cfg.memberRole);
  if (!role) return i.reply({ content: '❌ Setup is incomplete, please contact a moderator.', ephemeral: true });
  if (i.member.roles.cache.has(role.id)) {
    const discover = i.guild.channels.cache.find((c) => c.name === 'discover-satt');
    return i.reply({ content: `✅ You have already accepted the rules, you have access to the whole server.${discover ? ` Start with ${discover}!` : ''}`, ephemeral: true });
  }

  await i.member.roles.add(role, 'Onboarding: accepted the rules');
  await i.reply({ content: '🎉 Welcome! You now have access to the whole server.', ephemeral: true });

  if (config.welcomeChannelId) {
    const ch = i.guild.channels.cache.get(config.welcomeChannelId);
    if (ch?.isTextBased()) {
      const find = (name) => i.guild.channels.cache.find((c) => c.name === name) ?? `#${name}`;
      const card = new EmbedBuilder()
        .setColor(0x00cc9e)
        .setAuthor({ name: `${i.member.displayName} just joined SaTT`, iconURL: i.user.displayAvatarURL() })
        .setThumbnail(i.user.displayAvatarURL({ size: 256 }))
        .setDescription(
          `Welcome ${i.member}! Here is where to start:\n\n` +
            `👋 Introduce yourself in ${find('introductions')}\n` +
            `🚀 Discover the live campaigns in ${find('campaigns')}\n` +
            `❓ Ask anything in ${find('faq')}\n\n` +
            '🔐 Our team will **never** DM you first or ask for your seed phrase or private key.',
        )
        .setFooter({ text: `Member #${i.guild.memberCount}` });
      await ch
        .send({
          content: `🎉 Everyone, please welcome ${i.member} to the SaTT community! Say hello 👋`,
          embeds: [card],
          allowedMentions: { users: [i.user.id] },
        })
        .then((m) => m.react('👋'))
        .catch(() => {});
    }
  }
  await sendLog(i.guild, modEmbed({ action: 'info', target: i.user, reason: '✅ Accepted the rules' }));
}

// Renvoie true si l'interaction concernait le panneau d'accueil.
async function handleInteraction(i) {
  if (i.isButton() && i.customId === ACCEPT_ID) return handleAccept(i).then(() => true);
  return false;
}

module.exports = { buildPanel, handleInteraction };
