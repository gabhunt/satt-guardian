// FAQ automatique : le bot répond aux questions avec les réponses officielles du site SaTT
// (src/faq-data.json, généré par `npm run sync-faq`). Recherche par mots-clés, sans service externe.
const { EmbedBuilder, ActionRowBuilder, ButtonBuilder, ButtonStyle, StringSelectMenuBuilder } = require('discord.js');
const config = require('./config');
const ai = require('./ai');

const PICK_ID = 'faq:pick';
const cfg = config.faq;

let entries = [];
try {
  entries = require('./faq-data.json');
} catch {
  console.warn('⚠️ FAQ : src/faq-data.json absent, lance `npm run sync-faq`.');
}

const STOP = new Set(
  'a an the is are am do does did i you we they it my your our to of in on for with and or can could how what when which who where why be me if there this that at as by from have has will would should not no so get got about into than then them its im any some need want use using satt'.split(
    ' ',
  ),
);
const SYNONYMS = {
  paid: 'pay',
  payment: 'pay',
  payout: 'pay',
  payouts: 'pay',
  withdraw: 'pay',
  withdrawal: 'pay',
  earnings: 'pay',
  price: 'cost',
  fee: 'cost',
  fees: 'cost',
  secure: 'safe',
  security: 'safe',
  platform: 'network',
  platforms: 'network',
  socials: 'network',
  money: 'budget',
  funds: 'budget',
  influencer: 'creator',
  influencers: 'creator',
  brand: 'advertiser',
  brands: 'advertiser',
};
const stem = (w) => SYNONYMS[w] ?? (w.length > 4 ? w.replace(/(ing|ed|es|s)$/, '') : w);
const tokens = (s) =>
  s
    .toLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOP.has(w))
    .map(stem);

const index = entries.map((e) => ({ ...e, qt: new Set(tokens(e.q)), at: new Set(tokens(e.a)) }));
const df = new Map();
for (const e of index) for (const t of new Set([...e.qt, ...e.at])) df.set(t, (df.get(t) || 0) + 1);
// Un mot rare pèse plus qu'un mot présent partout ; un mot inconnu pèse le plus (question hors sujet).
const idf = (t) => Math.log(1 + index.length / (df.get(t) || 0.5));

// --- Français : mêmes réponses, traduites dans src/faq-fr.json (clé = question anglaise) ---
let frData = {};
try {
  frData = require('./faq-fr.json');
} catch {}
const STOP_FR = new Set(
  'le la les un une des du de au aux et ou est sont suis es etes ai as avons avez ont je tu il elle on nous vous ils elles me te se ce cet cette ces ca cela mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs que qui quoi quel quelle quels quelles comment quand pourquoi combien dans sur sous avec sans pour par en ne pas plus si mais donc car etre avoir faire fait faut peut peux puis dois doit satt bonjour salut merci svp stp moi toi lui tout tous aussi tres bien besoin veux voudrais utiliser utilise utilises'.split(
    ' ',
  ),
);
const SYN_FR = {
  paye: 'paie', payee: 'paie', payes: 'paie', payer: 'paie', paiement: 'paie', paiements: 'paie', remunere: 'paie', remuneration: 'paie',
  retirer: 'paie', retrait: 'paie', retraits: 'paie', versement: 'paie', virement: 'paie',
  frais: 'cout', cout: 'cout', coute: 'cout', coutent: 'cout', prix: 'cout', tarif: 'cout', tarifs: 'cout', commission: 'cout',
  reseau: 'reseau', reseaux: 'reseau', plateforme: 'reseau', plateformes: 'reseau',
  fonds: 'argent', sous: 'argent',
  securite: 'securise', securisee: 'securise', fiable: 'securise', danger: 'securise', risque: 'securise',
  followers: 'abonne', follower: 'abonne', abonnes: 'abonne',
  influenceur: 'createur', influenceurs: 'createur', createurs: 'createur',
  annonceur: 'marque', annonceurs: 'marque', marques: 'marque',
  portefeuille: 'wallet',
  marque: 'marque', createur: 'createur', abonne: 'abonne', gain: 'gain',
  marche: 'fonctionn', marchent: 'fonctionn', compatible: 'fonctionn',
  gagner: 'gain', gagne: 'gain', gagnes: 'gain', gains: 'gain', revenus: 'gain',
  rembourse: 'rembours', rembourses: 'rembours', rembourser: 'rembours', remboursement: 'rembours',
  faux: 'fauss', fausse: 'fauss', fausses: 'fauss', triche: 'fauss', fraude: 'fauss',
};
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const stemFr = (w) => SYN_FR[w] ?? (w.length > 4 ? w.replace(/(ees|ee|ent|es|er|ez|e|s|x)$/, '') : w);
const tokensFr = (s) =>
  plain(s.toLowerCase().replace(/\bsûr(e|s|es)?\b/g, 'securise'))
    .replace(/[^a-z0-9]+/g, ' ')
    .split(' ')
    .filter((w) => w.length > 1 && !STOP_FR.has(w))
    .map(stemFr);

const indexFr = entries
  .filter((e) => frData[e.q])
  .map((e) => {
    const fr = frData[e.q];
    return { q: fr.q, a: fr.a, url: e.url, lang: 'fr', qt: new Set(tokensFr(fr.q)), at: new Set(tokensFr(fr.a)) };
  });
const dfFr = new Map();
for (const e of indexFr) for (const t of new Set([...e.qt, ...e.at])) dfFr.set(t, (dfFr.get(t) || 0) + 1);
const idfFr = (t) => Math.log(1 + indexFr.length / (dfFr.get(t) || 0.5));

// Le message est-il écrit en français ? (au moins deux indices : mots courants, accents)
const FR_MARKERS = new Set(
  'je tu nous vous est suis sont les des une du au aux que qui quoi quand pourquoi combien ou avec sans mon ma mes votre vos notre dans sur pas faut peut peux puis dois fait faire avoir etre bonjour salut merci svp stp il elle ils et de le la ce ca quel quelle quels quelles frais argent paye payer paiement abonnes reseaux reseau campagne createur createurs portefeuille vues compte aide probleme marche fonctionne retirer gains gagner acheter utiliser connecter arrive'.split(
    ' ',
  ),
);
function isFrench(text) {
  const words = plain(text).replace(/[^a-z0-9]+/g, ' ').split(' ');
  const hits = words.filter((w) => FR_MARKERS.has(w)).length;
  if (hits >= 1 && /^s*comment/i.test(text)) return true; // « comment » est aussi un mot anglais
  return hits + (/[àâçéèêëîïôùûœ]/i.test(text) ? 1 : 0) >= 2;
}

function rank(list, q, weight, limit) {
  const total = q.reduce((s, t) => s + weight(t), 0);
  if (!total) return [];
  return list
    .map((e) => ({ entry: e, score: q.reduce((s, t) => s + weight(t) * (e.qt.has(t) ? 1 : e.at.has(t) ? 0.5 : 0), 0) / total }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);
}

// Cherche dans la FAQ française si la question est en français, sinon dans la FAQ anglaise.
function search(text, limit = 3) {
  if (indexFr.length && isFrench(text)) return rank(indexFr, [...new Set(tokensFr(text))], idfFr, limit);
  return rank(index, [...new Set(tokens(text))], idf, limit);
}

function answer(entry, related = []) {
  const fr = entry.lang === 'fr';
  const embed = new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle(`❓ ${entry.q}`.slice(0, 256))
    .setDescription(entry.a)
    .setFooter({ text: fr ? 'Extrait de la FAQ officielle SaTT' : 'From the official SaTT FAQ' });
  if (related.length) embed.addFields({ name: fr ? 'Questions liées' : 'Related questions', value: related.map((r) => `• ${r.q}`).join('\n').slice(0, 1024) });
  const button = new ButtonBuilder()
    .setStyle(ButtonStyle.Link)
    .setURL(entry.url)
    .setLabel(fr ? 'En savoir plus sur le site SaTT' : 'Read more on the SaTT website');
  return { embeds: [embed], components: [new ActionRowBuilder().addComponents(button)] };
}

function listAll() {
  return new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle('❓ SaTT FAQ')
    .setDescription(entries.map((e, n) => `**${n + 1}.** ${e.q}`).join('\n').slice(0, 4000) || 'The FAQ is empty.');
}

// Message d'accueil du salon FAQ : menu de toutes les questions.
function buildPanel() {
  const embed = new EmbedBuilder()
    .setColor(0x4048ff)
    .setTitle('❓ SaTT FAQ')
    .setDescription(
      '**Ask anything about SaTT in this channel**: I answer from the official FAQ and the whole satt.com website.\n' +
        'You can also pick a question in the menu below, or use `/faq` anywhere.\n' +
        '🇫🇷 Tu peux aussi poser ta question en français, je te répondrai en français.\n\n' +
        `Still stuck? Ask in the support channel or e-mail ${cfg.supportEmails.join(' or ')}. We will **never** DM you first.`,
    );
  const menu = new StringSelectMenuBuilder()
    .setCustomId(PICK_ID)
    .setPlaceholder('Browse the questions')
    .addOptions(entries.slice(0, 25).map((e, n) => ({ label: e.q.slice(0, 100), value: String(n) })));
  return { embeds: [embed.toJSON()], components: [new ActionRowBuilder().addComponents(menu).toJSON()] };
}

const QUESTION_START = /^(how|what|when|where|which|who|why|can|could|do|does|did|is|are|will|should)\b/i;
const QUESTION_START_FR = /^(comment|quand|où|ou|pourquoi|quel|quelle|quels|quelles|qui|que|qu|combien|est-ce|puis-je|peut-on|faut-il|dois-je|y a-t-il|c'est quoi|a-t-on|ai-je|suis-je)\b/i;

// Le bot répond : toujours quand on le mentionne, aux questions dans les salons d'aide,
// et ailleurs seulement quand il est très sûr de sa réponse.
async function handleMessage(message) {
  if (!message.guild || message.author?.bot || !entries.length) return;
  const channel = message.channel;
  if (channel.parent?.name.includes(config.onboarding.staffCategory)) return;

  const mentioned = message.mentions.users.has(message.client.user.id);
  const helpChannel = cfg.channels.includes(channel.name);
  if (!mentioned && !helpChannel && !cfg.everywhere) return;

  const text = (message.content || '').replace(/<@!?\d+>/g, '').trim();
  const reply = (payload) => message.reply({ ...payload, allowedMentions: { repliedUser: false } }).catch(() => {});
  const support = message.guild.channels.cache.find((c) => c.name === 'support');

  if (mentioned && text.length < 6) {
    return reply({ content: '👋 Hi! Ask me a question about SaTT (campaigns, payments, creators, brands…) and I will answer with the official FAQ. You can also use `/faq`.' });
  }
  if (text.length < 6 || text.length > 400) return;
  const french = isFrench(text);
  if (!mentioned && !text.includes('?') && !(french ? QUESTION_START_FR : QUESTION_START).test(text)) return;

  // Avec l'assistant IA, la FAQ ne répond que lorsqu'elle est très sûre : sinon l'IA lit le site et répond.
  const useAi = (mentioned || helpChannel) && ai.enabled();
  const threshold = useAi ? Math.max(cfg.minScoreElsewhere, mentioned ? cfg.minScoreMention : cfg.minScore) : mentioned ? cfg.minScoreMention : helpChannel ? cfg.minScore : cfg.minScoreElsewhere;
  const results = search(text);
  const best = results[0];
  if (best && best.score >= threshold) {
    const related = results
      .slice(1)
      .filter((r) => r.score >= cfg.minScore * 0.6)
      .map((r) => r.entry);
    await reply(answer(best.entry, related));
  } else if (mentioned || helpChannel) {
    if (useAi) {
      await channel.sendTyping().catch(() => {});
      const res = await ai.ask(text, message.author.id).catch((err) => (console.error('IA :', err.message), null));
      if (res?.text) {
        const embed = new EmbedBuilder()
          .setColor(0x8b5cf6)
          .setAuthor({ name: 'SaTT Guardian', iconURL: message.client.user.displayAvatarURL() })
          .setDescription(res.text)
          .setFooter({ text: french ? 'Réponse IA basée sur satt.com · vérifie les détails importants sur le site' : 'AI answer based on satt.com · check important details on the site' });
        return reply({ embeds: [embed] });
      }
      if (res?.limited === 'cooldown') {
        return reply({ content: french ? '⏳ Une seconde, laisse-moi finir la réponse précédente puis repose ta question.' : '⏳ One moment, ask again in a few seconds.' });
      }
    }
    require('./community').recordFaqMiss(text); // remonte dans le bilan hebdomadaire
    const socials = config.links.map((l) => `[${l.label}](${l.url})`).join(' · ');
    const mails = cfg.supportEmails.map((m) => `**${m}**`).join(french ? ' ou ' : ' or ');
    const embed = new EmbedBuilder().setColor(0x4048ff);
    if (french) {
      embed
        .setTitle('🤝 Nous allons t\'aider directement')
        .setDescription(
          'Je n\'ai pas trouvé la réponse sur le site SaTT.\n\n' +
            `📧 **Problème technique ou autre question ?** Écris à ${mails} et l\'équipe t\'aidera.\n\n` +
            `🌐 **Tu peux aussi nous joindre sur nos réseaux sociaux :**\n${socials}\n\n` +
            '⚠️ Nous ne t\'écrirons **jamais** en privé en premier et ne te demanderons jamais ton mot de passe ni ta phrase secrète.',
        );
    } else {
      embed
        .setTitle('🤝 Let us help you directly')
        .setDescription(
          'I could not find this on the SaTT website.\n\n' +
            `📧 **Technical problem or any other question?** Email ${mails} and the team will help you.\n\n` +
            `🌐 **You can also reach us on our social networks:**\n${socials}\n\n` +
            '⚠️ We will **never** DM you first or ask for your password or seed phrase.',
        );
    }
    await reply({ embeds: [embed] });
  }
}

// Renvoie true si l'interaction concernait la FAQ.
async function handleInteraction(i) {
  if (!i.isStringSelectMenu() || i.customId !== PICK_ID) return false;
  const entry = entries[Number(i.values[0])];
  if (!entry) await i.reply({ content: '❌ This question is no longer available.', ephemeral: true });
  else await i.reply({ ...answer(entry), ephemeral: true });
  return true;
}

module.exports = { isFrench, search, answer, listAll, buildPanel, handleMessage, handleInteraction };
