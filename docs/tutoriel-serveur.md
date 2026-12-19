# Tutoriel : faire tourner SaTT Guardian 24 h/24 sur un petit serveur pas cher

De zéro à un bot qui tourne seul, se met à jour seul et redémarre seul. Environ 30 minutes, sans connaître Linux : tu copies et tu colles.

🇬🇧 [English version](server-tutorial.md)

## Vue d'ensemble

1. Créer le bot sur Discord (10 min)
2. Créer ta clé SSH, la clé qui ouvre ton serveur (2 min)
3. Louer un petit serveur, gratuit ou environ 4 €/mois (5 min)
4. Installer le bot en une commande (5 min)
5. L'adapter à ta communauté (10 min)

---

## 1. Créer le bot sur Discord

Suis [l'étape 1 du README](../README.fr.md#1-créer-le-bot-sur-discord). À la fin tu as trois valeurs, garde-les quelques minutes dans une note :

- le **token** (secret) ;
- l'**ID d'application** ;
- l'**ID de ton serveur**.

## 2. Créer ta clé SSH

La clé SSH remplace le mot de passe : le serveur ne laisse entrer que l'ordinateur qui la possède. Ouvre un terminal (Windows : **PowerShell**, Mac : **Terminal**) et tape :

```bash
ssh-keygen -t ed25519
```

Appuie trois fois sur Entrée (emplacement par défaut, pas de phrase secrète, ou une si tu préfères). Affiche ensuite la partie **publique**, celle que tu donnes au serveur :

```bash
# Windows (PowerShell)
Get-Content $HOME\.ssh\id_ed25519.pub
# Mac / Linux
cat ~/.ssh/id_ed25519.pub
```

Copie la ligne qui commence par `ssh-ed25519`. Ne donne jamais l'autre fichier (`id_ed25519` sans `.pub`).

## 3. Louer un petit serveur

Le bot demande très peu : 1 vCPU, 1 Go de mémoire, 10 Go de disque. Choisis **Ubuntu 24.04** (ou 22.04) et colle ta clé publique quand on te la demande.

| Hébergeur | Offre | Prix | À savoir |
| --- | --- | --- | --- |
| **Oracle Cloud** | Always Free, forme `VM.Standard.E2.1.Micro` ou `VM.Standard.A1.Flex` | Gratuit | Carte demandée pour vérifier l'identité. La forme ARM (A1) est la plus généreuse. |
| **Google Cloud** | `e2-micro` en `us-west1`, `us-central1` ou `us-east1`, disque standard 30 Go | Offre gratuite | Carte demandée. Reste dans ces régions et sur ce type de machine pour rester gratuit. |
| **Hetzner Cloud** | Le plus petit serveur vCPU partagé | Environ 4 €/mois | Très simple, centres en Europe et aux États-Unis. |
| **OVHcloud** | Le plus petit VPS | Environ 4 à 6 €/mois | Hébergeur français. |

Les prix changent : vérifie sur le site de l'hébergeur. Une fois le serveur créé, note son **adresse IP** et le **nom d'utilisateur** (souvent `ubuntu`, ou `root` chez Hetzner).

Pare-feu : seul le port **22 (SSH)** doit être ouvert. Le bot n'ouvre aucun port, il se connecte seulement à Discord.

## 4. Installer le bot en une commande

Connecte-toi au serveur depuis ton terminal (remplace l'utilisateur et l'IP) :

```bash
ssh ubuntu@203.0.113.10
```

La première fois, réponds `yes`. Tu es maintenant sur le serveur. Colle :

```bash
curl -fsSL https://raw.githubusercontent.com/gabhunt/satt-guardian/main/deploy/bootstrap.sh | sudo bash
```

Il te demande le token (rien ne s'affiche quand tu le colles, c'est normal), l'ID d'application, l'ID du serveur, une clé Anthropic facultative pour les réponses IA, et s'il doit installer les mises à jour tout seul (réponds **Y**). Puis il installe tout. À la fin tu dois voir :

```
Active: active (running)
✅ Connecté en tant que TonBot#1234
```

Ton bot est en ligne sur Discord. Tu peux fermer le terminal et éteindre ton ordinateur.

Ce qui a été mis en place pour toi :

| Quoi | Quand |
| --- | --- |
| Le bot redémarre s'il plante ou si le serveur redémarre | Toujours |
| Mises à jour de sécurité d'Ubuntu et de Node.js | Chaque jour, redémarrage à 4 h si besoin |
| FAQ et connaissances de l'IA relues sur ton site | Chaque nuit |
| Bibliothèques mises à jour, retour arrière si le bot ne repart pas | Chaque dimanche |
| Nouvelle version du bot depuis GitHub (tes réglages gardés) | Chaque dimanche, si tu as dit oui |
| Pare-feu, connexion par clé uniquement, fail2ban, service cloisonné | En permanence |

## 5. L'adapter à ta communauté

Toujours connecté au serveur :

```bash
sudo cp /opt/satt-bot/config.local.example.js /opt/satt-bot/config.local.js
sudo nano /opt/satt-bot/config.local.js
```

Change le site, les liens, le code d'invitation, les e-mails du support, les comptes de réseaux sociaux (voir le tableau du [README](../README.fr.md#3-ladapter-à-ta-communauté)). Enregistre avec **Ctrl + O**, Entrée, quitte avec **Ctrl + X**. Crée ensuite les salons dont le bot a besoin (`welcome-and-rules`, `faq`, `support`, `social-feed`, `mod-logs`, `staff-chat`, `scam-alerts`…) et publie les panneaux :

```bash
cd /opt/satt-bot
sudo npm run setup-onboarding   # panneau du règlement et rôles
sudo npm run setup-automod      # règles AutoMod de Discord
sudo npm run setup-community    # niveaux, vitrine, alertes
sudo npm run setup-safety       # guide anti-arnaque
sudo npm run setup-support      # bouton de ticket
sudo npm run sync-faq && sudo npm run setup-faq
sudo systemctl restart satt-bot
```

## Ajouter une clé facultative en sécurité

Pour ajouter ou changer un secret sans qu'il s'affiche ni reste dans l'historique :

```bash
read -rs V && echo "$V" | sudo satt-set-secret ANTHROPIC_API_KEY; unset V
```

Colle la valeur, appuie sur Entrée. La commande la vérifie, redémarre le bot et remet l'ancienne valeur s'il ne se reconnecte pas. Noms possibles : `DISCORD_TOKEN`, `ANTHROPIC_API_KEY`, `META_PAGE_TOKEN`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.

## Au quotidien

| Pour | Tape |
| --- | --- |
| Savoir s'il tourne | `systemctl status satt-bot --no-pager` |
| Le voir en direct (Ctrl + C pour sortir) | `journalctl -u satt-bot -f` |
| Les 50 dernières lignes | `journalctl -u satt-bot -n 50 --no-pager` |
| Le redémarrer | `sudo systemctl restart satt-bot` |
| Journal de la maintenance | `journalctl -u satt-bot-daily -u satt-bot-weekly -n 30 --no-pager` |
| Mettre à jour tout de suite | `sudo git -C /opt/satt-guardian-src pull && sudo bash /opt/satt-guardian-src/deploy/install.sh` |
| Sauvegarder avertissements, niveaux et sauvegardes | copier le dossier `/opt/satt-bot/data/` |

## En cas de problème

| Tu lis | Pourquoi | Solution |
| --- | --- | --- |
| `TokenInvalid` | Token faux ou réinitialisé | `read -rs V && echo "$V" \| sudo satt-set-secret DISCORD_TOKEN; unset V` |
| `Used disallowed intents` | Intents désactivés sur le portail | Portail développeur → Bot → active **Server Members Intent** et **Message Content Intent**, puis redémarre |
| `Missing Permissions` | Rôle du bot trop bas, ou permission manquante | Paramètres du serveur → Rôles : place le rôle du bot au-dessus de Moderator et du rôle membre |
| Le bot répond en double | Il tourne aussi ailleurs (ton PC) | Arrête l'autre copie |
| `Permission denied (publickey)` avec `ssh` | Le serveur n'a pas ta clé publique | Ajoute-la dans la console de l'hébergeur, ou connecte-toi avec la clé donnée : `ssh -i chemin/vers/cle utilisateur@ip` |
| Rien ne se passe après `curl … \| sudo bash` | Pas Ubuntu, ou pas d'Internet | Prends Ubuntu 22.04/24.04, vérifie `ping -c1 github.com` |
