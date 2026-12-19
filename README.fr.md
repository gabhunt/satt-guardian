# SaTT Guardian

Un bot Discord et Twitch open source qui protège et anime un serveur communautaire. Il bloque les arnaques crypto avant que quelqu'un les voie, fait accepter le règlement aux nouveaux, répond aux questions à partir de ton site (avec une IA en option) et annonce tes nouvelles publications YouTube, Facebook, Instagram, Twitch et de ton site.

Il a été créé pour la communauté [SaTT](https://satt.com). Tout le monde peut le réutiliser sur son serveur (licence MIT). 🇬🇧 [English](README.md)

![Bannière](assets/banner.png)

## Ce qu'il fait

| Domaine | Fonctions |
| --- | --- |
| **Automod anti-arnaque** | Supprime les arnaques « connect your wallet », faux airdrops, faux support, invitations vers d'autres serveurs, liens hors de ta liste autorisée, spam, mentions de masse et insultes (toutes langues). Les escrocs sont bannis tout de suite. Met aussi en place les règles AutoMod intégrées de Discord. |
| **Sanctions** | Progressives : avertissement et muet 15 min, puis 30 min, puis ban (réglable). Chaque action est notée dans un salon privé du staff. |
| **Protection** | Anti-raid (vagues d'arrivées, comptes tout neufs), pseudos qui imitent l'équipe, anti-nuke (un compte du staff qui supprime des salons ou bannit en masse perd ses rôles), sauvegarde quotidienne des salons et des rôles. |
| **Accueil** | Les nouveaux ne voient que le règlement jusqu'à ce qu'ils cliquent sur « I accept ». Ils reçoivent alors le rôle membre et une carte de bienvenue, et le salon du règlement disparaît de leur liste. |
| **Réponses** | Les membres posent leur question dans `#faq` ou `#support`, ou mentionnent le bot. Il répond avec la FAQ de ton site ; avec une clé API Anthropic, Claude répond à partir de tout ton site. S'il ne sait pas, il donne tes e-mails de support. Anglais et français. |
| **Fil des réseaux** | Nouvelles vidéos YouTube, lives Twitch, publications Facebook et Instagram, n'importe quel flux RSS (X, TikTok… via un service RSS) et nouvelles pages de ton site, en cartes dans `#social-feed`. |
| **Communauté** | Niveaux et XP avec rôles en récompense, concours, vitrine des créateurs avec votes, suivi des invitations, suggestions avec votes, tickets de support, bilan hebdomadaire pour le staff. |
| **Bot du chat Twitch** | Les mêmes filtres dans ton chat Twitch (plus les liens déguisés `site . com`, le spam d'émotes, de majuscules ou de symboles, le flood, les bots de spam Twitch), sanctions avertissement → 5 min → 15 min → 60 min avec message automatique, escrocs bannis, chaque action notée dans le salon du staff Discord. Répond aux questions (FAQ + IA), fait la promo du site, des réseaux, des nouvelles publications et des campagnes ouvertes pendant les lives, points de fidélité, quiz, duels, commandes perso (`!addcom`), citations, remerciements follows/raids/abonnements. Tape `!commands` dans le chat. |
| **Commandes** | `/ban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/clearwarnings` `/purge` `/lock` `/unlock` `/slowmode` `/userinfo` `/report` `/announce` `/social` `/faq` `/rank` `/leaderboard` `/giveaway` `/invites` `/invite-create` `/backup` `/help` `/ping` |

## L'installer sur ton serveur (environ 20 minutes)

Il te faut un ordinateur avec [Node.js 20 ou plus](https://nodejs.org) et [Git](https://git-scm.com).

> Pressé ? Pour l'installer directement sur un serveur qui tourne 24 h/24, va au [tutoriel serveur](docs/tutoriel-serveur.md) : une seule commande fait tout.

### 1. Créer le bot sur Discord

1. Ouvre le [portail développeur Discord](https://discord.com/developers/applications) et clique sur **New Application**. Donne-lui un nom.
2. Copie l'**Application ID** (page General Information). C'est ton `CLIENT_ID`.
3. Va dans **Bot** :
   - clique sur **Reset Token**, puis **Copy**. C'est ton `DISCORD_TOKEN`. Garde-le secret : qui l'a contrôle le bot ;
   - active **Server Members Intent** et **Message Content Intent**, puis **Save**.
4. Invite le bot sur ton serveur avec ce lien, en mettant ton Application ID à la place de `TON_CLIENT_ID` :

   ```
   https://discord.com/oauth2/authorize?client_id=TON_CLIENT_ID&scope=bot+applications.commands&permissions=1391838227703
   ```

   Ce sont seulement les permissions dont le bot a besoin. **Ne lui donne pas Administrateur** : si son token fuit un jour, les dégâts restent limités.
5. Dans Discord, **Paramètres du serveur → Rôles** : glisse le rôle du bot **au-dessus** des rôles qu'il doit gérer (Moderator, rôle membre).
6. Active le **mode développeur** (Paramètres utilisateur → Avancés), puis clic droit sur l'icône de ton serveur → **Copier l'identifiant du serveur**. C'est ton `GUILD_ID`.

### 2. Récupérer le code et le configurer

```bash
git clone https://github.com/gabhunt/satt-guardian.git
cd satt-guardian
npm install
cp .env.example .env        # sous Windows : copy .env.example .env
```

Ouvre `.env` avec un éditeur de texte et remplis `DISCORD_TOKEN`, `CLIENT_ID` et `GUILD_ID`. Les autres lignes sont facultatives (voir [Options](#options)).

### 3. L'adapter à ta communauté

Copie `config.local.example.js` en `config.local.js` et mets-y tes propres valeurs. Il remplace les réglages de `src/config.js`, où chaque réglage est expliqué en commentaire. Garde tes changements dans `config.local.js` : les mises à jour n'y touchent jamais, tu peux donc installer les nouvelles versions sans rien perdre. Les réglages à changer en premier :

| Réglage | Quoi mettre |
| --- | --- |
| `siteUrl` | Ton site. Sert à la FAQ, aux réponses IA et aux annonces de nouvelles pages. |
| `links` | Tes liens officiels (affichés dans le règlement et dans `#official-links`). |
| `automod.allowedDomains` | Les sites vers lesquels les membres peuvent faire des liens. Tout le reste est supprimé. |
| `automod.ownInvites` | Le code de ta propre invitation Discord (`discord.gg/CE_CODE`), pour qu'elle ne soit pas supprimée. |
| `onboarding` | Les noms de tes rôles membre, modérateur, admin et propriétaire. |
| `faq.pages`, `faq.supportEmails` | Les pages de ton site qui ont une FAQ, et tes e-mails de support. |
| `antiRaid.suspiciousNames` | Les mots qui, dans un pseudo, veulent dire « se fait passer pour le staff ». |
| `socials` | L'ID de ta chaîne YouTube, ton nom Twitch, tes flux RSS. `brand` est le nom affiché sur les cartes. |
| `pools.enabled` | Mets `false` : cette fonction ne marche qu'avec la plateforme SaTT. |
| `warnThresholds` | Ton barème de sanctions. |

Les textes que lisent les membres (règlement, bienvenue, aide) sont en anglais dans `src/onboarding.js`, `src/setup-*.js` et `src/extras.js` : change-les comme n'importe quel texte. Remplace les images de `assets/` par les tiennes (mêmes noms de fichiers). Les listes de mots de l'AutoMod sont dans `src/setup-automod.js` et `src/badwords-data.json`.

### 4. Publier les commandes et les panneaux

Lance-les une fois (et de nouveau après avoir changé la partie correspondante de la configuration) :

```bash
npm run deploy            # commandes slash
npm run setup-onboarding  # rôles + panneau du règlement avec le bouton « I accept »
npm run setup-automod     # règles AutoMod intégrées de Discord
npm run setup-community   # rôles de niveau, salon vitrine, bouton d'alertes
npm run setup-safety      # guide anti-arnaque dans #scam-alerts
npm run setup-support     # bouton « ouvrir un ticket » dans #support
npm run sync-faq          # lit la FAQ de ton site
npm run setup-faq         # menu des questions dans #faq
npm run sync-knowledge    # lit tout ton site pour les réponses IA (facultatif)
npm run setup-discover    # salon de présentation #discover-satt (textes SaTT : modifie d'abord src/setup-discover.js)
```

Les scripts attendent des salons nommés comme sur le serveur SaTT (`welcome-and-rules`, `faq`, `support`, `social-feed`, `mod-logs`, `staff-chat`, `scam-alerts`…). Crée-les, ou change leurs noms dans la configuration et dans les scripts.

### 5. Le démarrer

```bash
npm start
```

Tu dois voir `✅ Connecté en tant que TonBot#1234` puis quelques autres lignes ✅. Le bot tourne tant que cette fenêtre reste ouverte. Pour qu'il reste en ligne 24 h/24, mets-le sur un serveur (section suivante).

## Le garder en ligne 24 h/24 sur un serveur pas cher

👉 **Tutoriel pas à pas, de la location du serveur au premier message : [docs/tutoriel-serveur.md](docs/tutoriel-serveur.md)**.

Le plus petit serveur Ubuntu 22.04 ou 24.04 suffit (1 vCPU, 1 Go de mémoire) : gratuit chez Oracle Cloud ou Google Cloud, ou environ 4 €/mois chez Hetzner ou OVH. Sur le serveur, une seule commande installe tout et te demande ton token et tes identifiants :

```bash
curl -fsSL https://raw.githubusercontent.com/gabhunt/satt-guardian/main/deploy/bootstrap.sh | sudo bash
```

Elle télécharge le bot, installe Node.js, copie le bot dans `/opt/satt-bot`, publie les commandes, puis lance `deploy/harden-and-maintain.sh`, qui :

- fait tourner le bot comme un service qui redémarre tout seul, dans un espace cloisonné : il ne peut écrire que dans son dossier `data/` ;
- ferme le pare-feu sauf SSH, n'accepte que les clés SSH, bannit une adresse après 5 connexions ratées (fail2ban) ;
- installe chaque jour les mises à jour de sécurité d'Ubuntu et de Node.js, avec un redémarrage à 4 h si besoin ;
- relit ton site chaque nuit (FAQ et connaissances de l'IA) ; chaque dimanche, met à jour les bibliothèques et revient aux anciennes si le bot ne se reconnecte pas ;
- chaque dimanche, installe la nouvelle version du bot depuis GitHub, si tu as dit oui pendant l'installation. Ton `.env`, ton `config.local.js` et `data/` sont gardés.

Commandes utiles sur le serveur :

| Pour | Tape |
| --- | --- |
| Savoir si le bot tourne | `systemctl status satt-bot` |
| Voir ce qu'il fait en direct | `journalctl -u satt-bot -f` |
| Le redémarrer | `sudo systemctl restart satt-bot` |
| Changer un secret en sécurité | `read -rs V && echo "$V" \| sudo satt-set-secret DISCORD_TOKEN; unset V` (ou `ANTHROPIC_API_KEY`, `META_PAGE_TOKEN`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`). La commande vérifie la valeur, redémarre le bot et remet l'ancienne valeur en cas d'échec. |
| Changer tes réglages | `sudo nano /opt/satt-bot/config.local.js`, puis redémarre |
| Mettre à jour tout de suite | `sudo git -C /opt/satt-guardian-src pull && sudo bash /opt/satt-guardian-src/deploy/install.sh` |
| Voir le journal de la maintenance | `journalctl -u satt-bot-daily -u satt-bot-weekly -n 30` |

Fais tourner le bot à **un seul endroit**, sinon il répond en double.

## Bot du chat Twitch (facultatif)

Un second service, `satt-twitch`, tourne sur le même serveur avec les mêmes réglages (`config.twitch` dans `src/config.js`).

1. Crée une application Twitch sur https://dev.twitch.tv/console/apps → *Register Your Application* : un nom, OAuth Redirect URL `http://localhost`, catégorie *Chat Bot*, type de client *Confidential*. Copie le Client ID et crée un Client Secret.
2. Sur le serveur : `echo "CLIENT_ID" | sudo satt-set-secret TWITCH_CLIENT_ID` et `echo "SECRET" | sudo satt-set-secret TWITCH_CLIENT_SECRET`.
3. `sudo satt-twitch-login` : un code s'affiche. Ouvre https://www.twitch.tv/activate avec le compte qui parlera dans le chat (celui de ta chaîne, ou un compte bot à part), saisis le code et autorise. Aucun mot de passe ne passe par le serveur.
4. Si tu as pris un compte bot à part, nomme-le modérateur : tape `/mod nomdubot` dans ton chat.

Commandes du chat : `!commands` les liste toutes. Spectateurs : `!satt !discord !socials !pools !news !creators !brands !ask <question> !points !top !give !trivia !duel !flip !roll !8ball !uptime !followage !watchtime !quote !rules`. Modérateurs : `!permit !pardon !warnings !addpoints !so !promo !addquote !delquote !addcom !editcom !delcom`.

## Options

| Dans `.env` | Ce que ça ajoute | Coût |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | Réponses IA à partir de tout ton site ([créer une clé](https://console.anthropic.com/settings/keys)). Modèle et limites dans `config.ai`. | Environ 0,001 $ par question avec Claude Haiku 5.5, 400 questions par jour au maximum par défaut |
| `META_PAGE_TOKEN` | Les publications de ta Page Facebook et du compte Instagram professionnel qui lui est relié. Il faut un jeton de **Page** qui n'expire pas : crée une application sur developers.facebook.com, génère un jeton utilisateur avec `pages_show_list`, `pages_read_engagement` et `instagram_basic`, prolonge-le dans l'outil de débogage des jetons, puis lis le `access_token` de ta Page dans `me/accounts`. | Gratuit |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | Alertes « on est en live » ([créer une application](https://dev.twitch.tv/console)) | Gratuit |
| `LOG_CHANNEL_ID`, `WELCOME_CHANNEL_ID` | Salon du journal du staff, salon des cartes de bienvenue | Gratuit |

## Sécurité

- Ne mets jamais `.env` en ligne et ne colle jamais le token dans une discussion. S'il fuit : portail développeur → Bot → **Reset Token**.
- Ne donne pas **Administrateur** au bot ; le lien d'invitation ci-dessus donne exactement ce dont il a besoin.
- Dans **Paramètres du serveur → Sécurité**, exige la double authentification pour la modération et mets le niveau de vérification au moins sur Moyen.
- Ne donne les rôles Moderator et Admin qu'à des personnes de confiance, et active la double authentification sur ton propre compte.

## Organisation du code

```
src/index.js          démarre le bot et branche les modules
src/config.js         tous les réglages (config.local.js les remplace)
src/automod.js        filtres arnaques, liens, invitations, spam, insultes
src/sanctions.js      barème des sanctions     src/commands.js   commandes de modération
src/onboarding.js     panneau du règlement     src/tickets.js    tickets de support
src/faq.js, ai.js     réponses (FAQ + IA)      src/socials.js    fil des réseaux sociaux
src/community.js      niveaux, concours, anti-nuke, sauvegardes, bilan hebdomadaire
src/setup-*.js        scripts de mise en place deploy/           installation et sécurisation du serveur
data/                 créé au démarrage : avertissements, niveaux, sauvegardes (pas dans Git)
```

Les commentaires du code sont en français ; les messages du bot aux membres sont en anglais.

## Contribuer

Les pull requests sont les bienvenues.

1. Fais un fork du dépôt sur GitHub, puis clone ton fork.
2. Crée une branche : `git checkout -b ma-fonction`.
3. Teste ton changement sur un serveur de test avec `npm start`.
4. Commit, push, puis ouvre une pull request qui explique ce qui change pour les membres.

Un bug, une idée ? [Ouvre une issue](https://github.com/gabhunt/satt-guardian/issues).

## Licence

[MIT](LICENSE) : libre d'utiliser, de modifier et de partager, y compris pour des serveurs commerciaux. « SaTT » et son logo appartiennent à SaTT : remplace-les par ta propre marque sur ton serveur.
