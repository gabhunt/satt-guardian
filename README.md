# SaTT Guardian

An open-source Discord and Twitch bot that keeps a community server safe and alive: it stops crypto scams before anyone sees them, makes new members accept the rules, answers questions from your website (with optional AI), and announces your new posts from YouTube, Facebook, Instagram, Twitch and your site.

It was built for the [SaTT](https://satt.com) community and is free to reuse on any server (MIT license). 🇫🇷 [Lire en français](README.fr.md)

![Banner](assets/banner.png)

## What it does

| Area | Features |
| --- | --- |
| **Anti-scam automod** | Deletes "connect your wallet" scams, fake airdrops, fake support, invites to other servers, links outside your allow list, spam, mass mentions and insults (any language). Scammers are banned at once. Also sets up Discord's built-in AutoMod rules. |
| **Sanctions** | Progressive: warning + 15 min mute, then 30 min, then ban (configurable). Every action is logged in a private staff channel. |
| **Protection** | Anti-raid (burst of joins, brand-new accounts), names that impersonate the team, anti-nuke (a staff account that deletes channels or bans people in bulk loses its roles), daily backup of channels and roles. |
| **Onboarding** | New members only see the rules until they click "I accept". Then they get the member role, a welcome card, and the rules channel disappears from their list. |
| **Answers** | Members ask in `#faq` or `#support`, or mention the bot. It answers from your website's FAQ, and with an Anthropic API key, from your whole website with Claude. If it does not know, it gives your support e-mails. English and French. |
| **Social feed** | New YouTube videos, Twitch lives, Facebook and Instagram posts, any RSS feed (X, TikTok… through an RSS service) and new pages on your website, as cards in `#social-feed`. |
| **Community** | Levels and XP with role rewards, giveaways, creator showcase with votes, invite tracking, suggestions with votes, support tickets, a weekly report for the staff. |
| **Twitch chat bot** | Same filters in your Twitch chat (plus hidden links like `site . com`, emote/caps/symbol spam, flood, Twitch spam bots), sanctions warning → 5 min → 15 min → 60 min with an automatic message, scammers banned, every action reported in your Discord staff channel. Answers questions (FAQ + AI), promotes your site, socials, new posts and open campaigns during lives, loyalty points, trivia, duels, custom commands (`!addcom`), quotes, follow/raid/sub thanks. Type `!commands` in chat. |
| **Commands** | `/ban` `/kick` `/timeout` `/untimeout` `/warn` `/warnings` `/clearwarnings` `/purge` `/lock` `/unlock` `/slowmode` `/userinfo` `/report` `/announce` `/social` `/faq` `/rank` `/leaderboard` `/giveaway` `/invites` `/invite-create` `/backup` `/help` `/ping` |

## Install it on your server (about 20 minutes)

You need a computer with [Node.js 20 or newer](https://nodejs.org) and [Git](https://git-scm.com).

> In a hurry? To install it straight on a server that runs 24/7, go to the [server tutorial](docs/server-tutorial.md): one command does everything.

### 1. Create the bot on Discord

1. Open the [Discord Developer Portal](https://discord.com/developers/applications) and click **New Application**. Give it a name.
2. Copy the **Application ID** (General Information page). This is your `CLIENT_ID`.
3. Go to **Bot**:
   - click **Reset Token**, then **Copy**. This is your `DISCORD_TOKEN`. Keep it secret: whoever has it controls the bot;
   - turn on **Server Members Intent** and **Message Content Intent**, then **Save**.
4. Invite the bot to your server with this link, after putting your Application ID in place of `YOUR_CLIENT_ID`:

   ```
   https://discord.com/oauth2/authorize?client_id=YOUR_CLIENT_ID&scope=bot+applications.commands&permissions=1391838227703
   ```

   These are only the permissions the bot needs. **Do not give it Administrator**: if its token ever leaks, the damage stays limited.
5. In Discord, **Server Settings → Roles**: drag the bot's role **above** the roles it must manage (Moderator, member role).
6. Turn on **Developer Mode** (User Settings → Advanced), then right-click your server icon → **Copy Server ID**. This is your `GUILD_ID`.

### 2. Get the code and set it up

```bash
git clone https://github.com/gabhunt/satt-guardian.git
cd satt-guardian
npm install
cp .env.example .env        # on Windows: copy .env.example .env
```

Open `.env` in a text editor and fill in `DISCORD_TOKEN`, `CLIENT_ID` and `GUILD_ID`. The other lines are optional (see [Options](#options)).

### 3. Adapt it to your community

Copy `config.local.example.js` to `config.local.js` and put your own values there. It overrides `src/config.js`, which holds every setting with a comment (in French). Keep your changes in `config.local.js`: updates never touch it, so you can pull new versions without losing anything. The settings to change first:

| Setting | What to put |
| --- | --- |
| `siteUrl` | Your website. Used for the FAQ, the AI answers and the "new page" announcements. |
| `links` | Your official links (shown in the rules and in `#official-links`). |
| `automod.allowedDomains` | Sites members may link to. Everything else is deleted. |
| `automod.ownInvites` | The code of your own Discord invite (`discord.gg/THIS_CODE`), so it is not deleted. |
| `onboarding` | Names of your member, moderator, admin and owner roles. |
| `faq.pages`, `faq.supportEmails` | Pages of your site that hold an FAQ, and your support e-mails. |
| `antiRaid.suspiciousNames` | Words in a username that mean "pretending to be staff". |
| `socials` | Your YouTube channel ID, Twitch name, RSS feeds. `brand` is the name shown on the cards. |
| `pools.enabled` | Set to `false`: this one only works with the SaTT platform. |
| `warnThresholds` | Your sanction ladder. |

The texts the members read (rules, welcome, help) are in English in `src/onboarding.js`, `src/setup-*.js` and `src/extras.js`: change them like any text. Replace the pictures in `assets/` with yours (same file names). The AutoMod word lists are in `src/setup-automod.js` and `src/badwords-data.json`.

### 4. Publish the commands and the panels

Run these once (and again after you change the matching part of the config):

```bash
npm run deploy            # slash commands
npm run setup-onboarding  # roles + rules panel with the "I accept" button
npm run setup-automod     # Discord's built-in AutoMod rules
npm run setup-community   # level roles, showcase channel, alerts button
npm run setup-safety      # scam warning guide in #scam-alerts
npm run setup-support     # "open a ticket" button in #support
npm run sync-faq          # read the FAQ from your website
npm run setup-faq         # question menu in #faq
npm run sync-knowledge    # read your whole website for the AI answers (optional)
npm run setup-discover    # #discover-satt presentation channel (SaTT texts: edit src/setup-discover.js first)
```

The scripts expect channels named like the SaTT server (`welcome-and-rules`, `faq`, `support`, `social-feed`, `mod-logs`, `staff-chat`, `scam-alerts`…). Create them, or rename them in `src/config.js` and in the scripts.

### 5. Start it

```bash
npm start
```

You should see `✅ Connecté en tant que YourBot#1234` and a few more ✅ lines. The bot runs as long as this window stays open. To keep it online 24/7, put it on a server (next section).

## Keep it online 24/7 on a cheap server

👉 **Step-by-step tutorial, from renting the server to the first message: [docs/server-tutorial.md](docs/server-tutorial.md)** (🇫🇷 [docs/tutoriel-serveur.md](docs/tutoriel-serveur.md)).

The smallest Ubuntu 22.04 or 24.04 server is enough (1 vCPU, 1 GB of memory): free on Oracle Cloud or Google Cloud, or about 4 €/month at Hetzner or OVH. On the server, one command installs everything and asks for your token and IDs:

```bash
curl -fsSL https://raw.githubusercontent.com/gabhunt/satt-guardian/main/deploy/bootstrap.sh | sudo bash
```

It downloads the bot, installs Node.js, copies the bot to `/opt/satt-bot`, publishes the commands, then runs `deploy/harden-and-maintain.sh`, which:

- runs the bot as a service that restarts by itself, in a locked-down sandbox: it can only write to its `data/` folder;
- closes the firewall except SSH, allows SSH keys only, bans an address after 5 failed logins (fail2ban);
- installs Ubuntu and Node.js security updates every day, with a reboot at 4 a.m. if needed;
- every night re-reads your website (FAQ and AI knowledge); every Sunday updates the libraries, and goes back to the old ones if the bot does not reconnect;
- every Sunday installs the new version of the bot from GitHub, if you said yes during the install. Your `.env`, `config.local.js` and `data/` are kept.

Useful commands on the server:

| To | Run |
| --- | --- |
| See if the bot runs | `systemctl status satt-bot` |
| See what it does live | `journalctl -u satt-bot -f` |
| Restart it | `sudo systemctl restart satt-bot` |
| Change a secret safely | `read -rs V && echo "$V" \| sudo satt-set-secret DISCORD_TOKEN; unset V` (or `ANTHROPIC_API_KEY`, `META_PAGE_TOKEN`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`). It checks the value, restarts the bot and puts the old value back if it fails. |
| Change your settings | `sudo nano /opt/satt-bot/config.local.js`, then restart |
| Update to the latest code now | `sudo git -C /opt/satt-guardian-src pull && sudo bash /opt/satt-guardian-src/deploy/install.sh` |
| See the maintenance log | `journalctl -u satt-bot-daily -u satt-bot-weekly -n 30` |

Run the bot in **one place only**, otherwise it answers twice.

## Twitch chat bot (optional)

A second service, `satt-twitch`, runs on the same server and uses the same settings (`config.twitch` in `src/config.js`).

1. Create a Twitch application at https://dev.twitch.tv/console/apps → *Register Your Application*: any name, OAuth Redirect URL `http://localhost`, category *Chat Bot*, client type *Confidential*. Copy the Client ID and create a Client Secret.
2. On the server: `echo "CLIENT_ID" | sudo satt-set-secret TWITCH_CLIENT_ID` and `echo "SECRET" | sudo satt-set-secret TWITCH_CLIENT_SECRET`.
3. `sudo satt-twitch-login`: it shows a code. Open https://www.twitch.tv/activate with the account that will speak in chat (your channel account, or a separate bot account), type the code and allow. No password ever goes through the server.
4. If you used a separate bot account, make it a moderator: type `/mod botname` in your chat.

Chat commands: `!commands` lists everything. Viewers: `!satt !discord !socials !pools !news !creators !brands !ask <question> !points !top !give !trivia !duel !flip !roll !8ball !uptime !followage !watchtime !quote !rules`. Moderators: `!permit !pardon !warnings !addpoints !so !promo !addquote !delquote !addcom !editcom !delcom`.

## Options

| In `.env` | What it adds | Cost |
| --- | --- | --- |
| `ANTHROPIC_API_KEY` | AI answers from your whole website ([get a key](https://console.anthropic.com/settings/keys)). Model and limits in `config.ai`. | About $0.001 per question with Claude Haiku 5.5, capped at 400 questions a day by default |
| `META_PAGE_TOKEN` | Your Facebook Page and linked Instagram business account posts. You need a non-expiring **Page** token: create an app on developers.facebook.com, generate a user token with `pages_show_list`, `pages_read_engagement`, `instagram_basic`, extend it in the Access Token Debugger, then read your Page's `access_token` from `me/accounts`. | Free |
| `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET` | "We are live" alerts ([create an app](https://dev.twitch.tv/console)) | Free |
| `LOG_CHANNEL_ID`, `WELCOME_CHANNEL_ID` | Channel for the staff log, channel for the welcome cards | Free |

## Security checklist

- Never put `.env` online and never paste the token in a chat. If it leaks: Developer Portal → Bot → **Reset Token**.
- Do not give the bot **Administrator**; the invite link above gives exactly what it needs.
- In **Server Settings → Safety Setup**, require 2FA for moderation and set the verification level to at least Medium.
- Give the Moderator and Admin roles to people you trust only, and use 2FA on your own account.

## Project layout

```
src/index.js          starts the bot and connects the modules
src/config.js         every setting (config.local.js overrides it)
src/automod.js        scam, link, invite, spam and insult filters
src/sanctions.js      sanction ladder          src/commands.js   moderation commands
src/onboarding.js     rules panel              src/tickets.js    support tickets
src/faq.js, ai.js     answers (FAQ + AI)       src/socials.js    social feed
src/community.js      levels, giveaways, anti-nuke, backups, weekly report
src/setup-*.js        one-time setup scripts   deploy/           server install and hardening
data/                 created at run time: warnings, levels, backups (not in Git)
```

Code comments are in French; the bot's messages to members are in English.

## Contributing

Pull requests are welcome.

1. Fork the repository on GitHub, then clone your fork.
2. Create a branch: `git checkout -b my-feature`.
3. Test your change on a test server with `npm start`.
4. Commit, push, and open a pull request explaining what changes for the members.

Found a bug or have an idea? [Open an issue](https://github.com/gabhunt/satt-guardian/issues).

## License

[MIT](LICENSE): free to use, modify and share, including for commercial servers. "SaTT" and its logo belong to SaTT; replace them with your own branding on your server.
