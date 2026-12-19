# Tutorial: run SaTT Guardian 24/7 on a cheap server

From zero to a bot that runs by itself, updates by itself and survives reboots. About 30 minutes, no Linux knowledge needed: you copy and paste.

🇫🇷 [Version française](tutoriel-serveur.md)

## Overview

1. Create the bot on Discord (10 min)
2. Create your SSH key, the key that opens your server (2 min)
3. Rent a small server, free or about 4 €/month (5 min)
4. Install the bot with one command (5 min)
5. Make it yours (10 min)

---

## 1. Create the bot on Discord

Follow [step 1 of the README](../README.md#1-create-the-bot-on-discord). At the end you have three values, keep them in a note for a few minutes:

- the **token** (secret);
- the **Application ID**;
- your **Server ID**.

## 2. Create your SSH key

The SSH key replaces a password: the server only lets in the computer that has it. Open a terminal (Windows: **PowerShell**, Mac: **Terminal**) and type:

```bash
ssh-keygen -t ed25519
```

Press Enter three times (default location, no passphrase, or one if you prefer). Then show the **public** part, the one you give to the server:

```bash
# Windows (PowerShell)
Get-Content $HOME\.ssh\id_ed25519.pub
# Mac / Linux
cat ~/.ssh/id_ed25519.pub
```

Copy the line that starts with `ssh-ed25519`. Never share the other file (`id_ed25519` without `.pub`).

## 3. Rent a small server

The bot needs very little: 1 vCPU, 1 GB of memory, 10 GB of disk. Pick **Ubuntu 24.04** (or 22.04) and paste your public key when asked.

| Provider | Offer | Price | Notes |
| --- | --- | --- | --- |
| **Oracle Cloud** | Always Free, shape `VM.Standard.E2.1.Micro` or `VM.Standard.A1.Flex` | Free | Card asked for identity only. The ARM shape (A1) is the most generous. |
| **Google Cloud** | `e2-micro` in `us-west1`, `us-central1` or `us-east1`, 30 GB standard disk | Free tier | Card asked. Stay in those regions and on that machine type to stay free. |
| **Hetzner Cloud** | Smallest shared vCPU server | About 4 €/month | Very simple, data centres in Europe and the US. |
| **OVHcloud** | Smallest VPS | About 4-6 €/month | French provider. |

Prices change: check on the provider's site. Once the server is created, write down its **IP address** and the **user name** (often `ubuntu`, or `root` at Hetzner).

Firewall: only port **22 (SSH)** needs to be open. The bot opens no port, it only connects out to Discord.

## 4. Install the bot with one command

Connect to the server from your terminal (replace the user and the IP):

```bash
ssh ubuntu@203.0.113.10
```

The first time, answer `yes`. You are now on the server. Paste:

```bash
curl -fsSL https://raw.githubusercontent.com/gabhunt/satt-guardian/main/deploy/bootstrap.sh | sudo bash
```

It asks for the token (nothing shows while you paste it, that's normal), the Application ID, the Server ID, an optional Anthropic key for AI answers, and whether to install updates automatically (answer **Y**). Then it installs everything by itself. At the end you should see:

```
Active: active (running)
✅ Connecté en tant que YourBot#1234
```

Your bot is online in Discord. You can close the terminal and turn off your computer.

What was set up for you:

| What | When |
| --- | --- |
| Bot restarts if it crashes or if the server reboots | Always |
| Ubuntu and Node.js security updates | Every day, reboot at 4 a.m. if needed |
| FAQ and AI knowledge re-read from your website | Every night |
| Libraries updated, rolled back if the bot fails | Every Sunday |
| New version of the bot from GitHub (your settings kept) | Every Sunday, if you said yes |
| Firewall, SSH keys only, fail2ban, sandboxed service | Permanently |

## 5. Make it yours

Still connected to the server:

```bash
sudo cp /opt/satt-bot/config.local.example.js /opt/satt-bot/config.local.js
sudo nano /opt/satt-bot/config.local.js
```

Change the website, links, invite code, support e-mails, social accounts (see the table in [the README](../README.md#3-adapt-it-to-your-community)). Save with **Ctrl + O**, Enter, quit with **Ctrl + X**. Then create the channels your server needs (`welcome-and-rules`, `faq`, `support`, `social-feed`, `mod-logs`, `staff-chat`, `scam-alerts`…) and publish the panels:

```bash
cd /opt/satt-bot
sudo npm run setup-onboarding   # rules panel and roles
sudo npm run setup-automod      # Discord AutoMod rules
sudo npm run setup-community    # levels, showcase, alerts
sudo npm run setup-safety       # scam warning guide
sudo npm run setup-support      # ticket button
sudo npm run sync-faq && sudo npm run setup-faq
sudo systemctl restart satt-bot
```

## Optional keys, added safely

To add or change a secret without it showing on screen or in the history:

```bash
read -rs V && echo "$V" | sudo satt-set-secret ANTHROPIC_API_KEY; unset V
```

Paste the value, press Enter. The command checks it, restarts the bot, and puts the old value back if the bot does not reconnect. Names: `DISCORD_TOKEN`, `ANTHROPIC_API_KEY`, `META_PAGE_TOKEN`, `TWITCH_CLIENT_ID`, `TWITCH_CLIENT_SECRET`.

## Everyday commands

| To | Run |
| --- | --- |
| Is it running? | `systemctl status satt-bot --no-pager` |
| Watch it live (Ctrl + C to quit) | `journalctl -u satt-bot -f` |
| Last 50 lines | `journalctl -u satt-bot -n 50 --no-pager` |
| Restart | `sudo systemctl restart satt-bot` |
| Maintenance log | `journalctl -u satt-bot-daily -u satt-bot-weekly -n 30 --no-pager` |
| Update now | `sudo git -C /opt/satt-guardian-src pull && sudo bash /opt/satt-guardian-src/deploy/install.sh` |
| Back up warnings, levels and backups | copy the folder `/opt/satt-bot/data/` |

## Troubleshooting

| You see | Why | Fix |
| --- | --- | --- |
| `TokenInvalid` | Wrong or reset token | `read -rs V && echo "$V" \| sudo satt-set-secret DISCORD_TOKEN; unset V` |
| `Used disallowed intents` | Intents off in the portal | Developer Portal → Bot → turn on **Server Members Intent** and **Message Content Intent**, then restart |
| `Missing Permissions` | Bot role too low, or a permission missing | Server Settings → Roles: drag the bot role above Moderator and the member role |
| The bot answers twice | It also runs somewhere else (your PC) | Stop the other copy |
| `Permission denied (publickey)` on `ssh` | The server does not have your public key | Add it in the provider's console, or connect with the key you gave it: `ssh -i path/to/key user@ip` |
| Nothing after `curl … \| sudo bash` | Not Ubuntu, or no Internet | Use Ubuntu 22.04/24.04, check `ping -c1 github.com` |
