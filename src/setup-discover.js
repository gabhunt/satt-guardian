// Crée le salon #discover-satt (lecture seule) et y publie la présentation de satt.com.
// Relançable : `npm run setup-discover` remplace l'ancienne présentation par la nouvelle.
const fs = require('fs');
const path = require('path');
const { REST, Routes, ChannelType, PermissionFlagsBits: P, EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle } = require('discord.js');
const config = require('./config');
const onboarding = require('./onboarding');

const G = config.guildId;
const rest = new REST().setToken(config.token);
const NAME = 'discover-satt';
const SITE = config.siteUrl;
const PINK = 0xec4899;
const VIOLET = 0x8b5cf6;
const BLUE = 0x4048ff;

const link = (label, url, emoji) => {
  const b = new ButtonBuilder().setStyle(ButtonStyle.Link).setLabel(label).setURL(url);
  if (emoji) b.setEmoji(emoji);
  return b;
};

function messages(ch) {
  const intro = new EmbedBuilder()
    .setColor(PINK)
    .setTitle('🌐 What is SaTT?')
    .setURL(SITE)
    .setDescription(
      '**SaTT** connects brands with real creators.\n\n' +
        'A brand pastes **one link**, the AI drafts the whole campaign, and creators with **verified accounts** post about the product on **YouTube, X, TikTok and Instagram**.\n\n' +
        'We measure the **real results** of every post, and the brand pays **only for those**, from a budget that is locked in the campaign from day one.',
    )
    .setImage('attachment://discover-satt.png');

  const creators = new EmbedBuilder()
    .setColor(VIOLET)
    .setTitle('🎬 For creators: get paid to post')
    .setURL(`${SITE}/earn`)
    .setDescription(
      '• **No follower minimum**: any real, verified account can join an open campaign\n' +
        '• Paid **per post**, **per 1,000 views**, with **prizes** or for **clips**\n' +
        '• The AI can write your post **for free**\n' +
        '• **80%** paid 48 hours after you submit, the rest after the final check\n' +
        '• Get paid in dollars **straight to your bank**, or in crypto',
    );

  const brands = new EmbedBuilder()
    .setColor(BLUE)
    .setTitle('📣 For brands: pay only for results')
    .setURL(`${SITE}/advertisers`)
    .setDescription(
      '• Paste a link: the AI drafts brief, networks, prices and budget **in about a minute**\n' +
        '• Every post comes from a **verified account**, every number is **checked** before anyone is paid\n' +
        '• Your budget is **locked in the campaign**, and what is not spent **comes back to you**\n' +
        '• Pay **by card in dollars** or **in SaTT**: one clear fee shown before you launch (15% in dollars, 5% in SaTT)',
    );

  const more = new EmbedBuilder()
    .setColor(PINK)
    .setTitle('✨ Also on SaTT')
    .addFields(
      { name: '✂️ Clipping', value: `Streamers and podcasters pay clippers **per 1,000 real views**. Re-uploads and fake views are refused.\n[Learn more](${SITE}/clipping)`, inline: true },
      { name: '🤝 Gigs', value: `Hire a creator at a **fixed price**: the money is held until you approve the work.\n[Open the marketplace](${SITE}/gigs)`, inline: true },
      { name: '💵 No crypto needed', value: `Sign in with an e-mail code, top up by card, withdraw to your bank.\n[SaTT in dollars](${SITE}/no-crypto)`, inline: true },
      { name: '🔮 Open oracle network', value: `Independent oracles measure the posts and sign their reports. Every payout leaves a public receipt.\n[How it works](${SITE}/oracles)`, inline: true },
      { name: '📚 Guides', value: `Step-by-step how-tos, use cases and tips, in English and French.\n[Read the guides](${SITE}/guides)`, inline: true },
      { name: '🛡️ Why it is safe', value: `Nobody, not even SaTT, can move a campaign budget. It only leaves as a creator payment or a refund.\n[Details](${SITE}/how-it-works)`, inline: true },
    );

  const help = new EmbedBuilder()
    .setColor(VIOLET)
    .setTitle('💬 Questions?')
    .setDescription(
      `Ask anything about SaTT in ${ch.faq ? `<#${ch.faq}>` : '#faq'}: **SaTT Guardian** answers instantly from the official website, in English or French.\n` +
        `For your own account or a payment, ask in ${ch.support ? `<#${ch.support}>` : '#support'} or e-mail ${config.faq.supportEmails.map((m) => `**${m}**`).join(' or ')}.\n\n` +
        '⚠️ The team will **never** DM you first or ask for your password, seed phrase or a payment.',
    );

  const row1 = new ActionRowBuilder().addComponents(
    link('Open satt.com', SITE, '🌐'),
    link('Get paid to post', `${SITE}/earn`, '🎬'),
    link('Launch a campaign', `${SITE}/advertisers`, '📣'),
    link('Explore AdPools', `${SITE}/explore`, '🚀'),
  );
  const row2 = new ActionRowBuilder().addComponents(link('How it works', `${SITE}/how-it-works`, '⚙️'), link('Guides', `${SITE}/guides`, '📚'), link('Roadmap', `${SITE}/roadmap`, '🗺️'));

  return [
    { embeds: [intro.toJSON(), creators.toJSON(), brands.toJSON()], attach: true },
    { embeds: [more.toJSON(), help.toJSON()], components: [row1.toJSON(), row2.toJSON()] },
    // Les règles restent lisibles ici : #welcome-and-rules est caché aux membres qui les ont acceptées.
    { embeds: [onboarding.buildPanel().embeds.find((e) => /rules/i.test(e.title || '') && !/accept/i.test(e.title || ''))].filter(Boolean) },
  ];
}

(async () => {
  const channels = await rest.get(Routes.guildChannels(G));
  const byName = (n) => channels.find((c) => c.name === n);
  const welcome = byName('welcome-and-rules');
  const THREADS = P.CreatePublicThreads | P.CreatePrivateThreads | P.SendMessagesInThreads;
  let channel = byName(NAME);
  if (!channel) {
    channel = await rest.post(Routes.guildChannels(G), {
      body: {
        name: NAME,
        type: ChannelType.GuildText,
        parent_id: welcome?.parent_id,
        topic: 'What SaTT is, for creators and for brands, with the official links. Start here after the rules.',
        permission_overwrites: [{ id: G, type: 0, allow: '0', deny: String(P.SendMessages | THREADS) }],
      },
      reason: 'Présentation de satt.com',
    });
    console.log('✅ Salon #discover-satt créé');
  }
  // Placé juste après #welcome-and-rules.
  if (welcome) {
    const siblings = channels.filter((c) => c.parent_id === welcome.parent_id && c.id !== channel.id && c.type !== ChannelType.GuildCategory).sort((a, b) => a.position - b.position);
    const order = [];
    for (const c of siblings) {
      order.push(c.id);
      if (c.id === welcome.id) order.push(channel.id);
    }
    await rest.patch(Routes.guildChannels(G), { body: order.map((id, position) => ({ id, position })) });
  }

  // Une fois les règles acceptées (rôle membre), le salon d'accueil disparaît de la liste.
  const member = (await rest.get(Routes.guildRoles(G))).find((r) => r.name === config.onboarding.memberRole);
  if (welcome && member) {
    await rest.put(Routes.channelPermission(welcome.id, member.id), { body: { type: 0, allow: '0', deny: String(P.ViewChannel) }, reason: 'Règles déjà acceptées' });
    console.log('✅ #welcome-and-rules caché aux membres qui ont accepté les règles');
  }

  const old = await rest.get(Routes.channelMessages(channel.id), { query: new URLSearchParams({ limit: '50' }) });
  for (const m of old) if (m.author.id === config.clientId) await rest.delete(Routes.channelMessage(channel.id, m.id)).catch(() => {});

  const ids = { faq: byName('faq')?.id, support: byName('support')?.id };
  for (const msg of messages(ids)) {
    const { attach, ...body } = msg;
    const files = attach ? [{ name: 'discover-satt.png', data: fs.readFileSync(path.join(__dirname, '..', 'assets', 'discover-satt.png')) }] : undefined;
    await rest.post(Routes.channelMessages(channel.id), { body, files });
  }
  console.log('✅ Présentation de satt.com publiée dans #discover-satt');
})().catch((err) => {
  console.error('❌ Échec :', err.message);
  process.exit(1);
});
