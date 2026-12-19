#!/bin/bash
# One-command install on a fresh Ubuntu 22.04/24.04 server:
#   curl -fsSL https://raw.githubusercontent.com/gabhunt/satt-guardian/main/deploy/bootstrap.sh | sudo bash
# Downloads the bot, asks for your Discord settings, then installs it as a hardened, self-updating service.
set -euo pipefail
REPO="${SATT_REPO:-https://github.com/gabhunt/satt-guardian.git}"
SRC=/opt/satt-guardian-src

[ "$(id -u)" = 0 ] || { echo "Run it with sudo."; exit 1; }
. /etc/os-release
[ "${ID:-}" = ubuntu ] || echo "⚠️ Tested on Ubuntu only (this is ${PRETTY_NAME:-unknown}). Continuing."

apt-get update -qq
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq git curl ca-certificates >/dev/null
if [ -d "$SRC/.git" ]; then git -C "$SRC" pull --ff-only -q; else git clone -q "$REPO" "$SRC"; fi
cd "$SRC"

if [ ! -f .env ] && [ ! -f /opt/satt-bot/.env ]; then
  echo
  echo "=== Your Discord bot (https://discord.com/developers/applications) ==="
  ask() { local v; if [ "$2" = secret ]; then read -rsp "$1: " v </dev/tty; echo >&2; else read -rp "$1: " v </dev/tty; fi; printf '%s' "$v"; }
  TOKEN=$(ask "Bot token (Bot page > Reset Token; hidden)" secret)
  CLIENT=$(ask "Application ID (General Information page)")
  GUILD=$(ask "Server ID (Developer Mode on, right-click your server > Copy Server ID)")
  AI=$(ask "Anthropic API key for AI answers (optional, Enter to skip; hidden)" secret)
  umask 077
  cp .env.example .env
  sed -i "s|^DISCORD_TOKEN=.*|DISCORD_TOKEN=$TOKEN|; s|^CLIENT_ID=.*|CLIENT_ID=$CLIENT|; s|^GUILD_ID=.*|GUILD_ID=$GUILD|; s|^ANTHROPIC_API_KEY=.*|ANTHROPIC_API_KEY=$AI|" .env
fi
[ -f .env ] || cp /opt/satt-bot/.env .env

read -rp "Install code updates from GitHub automatically every Sunday? [Y/n] " AUTO </dev/tty || AUTO=y
case "${AUTO:-y}" in [nN]*) rm -f /etc/satt-bot-autoupdate ;; *) echo "$SRC" > /etc/satt-bot-autoupdate ;; esac

bash deploy/install.sh
rm -f .env   # the live copy is /opt/satt-bot/.env (readable by the bot only)
echo
echo "✅ Done. Next: make it yours:"
echo "   sudo cp /opt/satt-bot/config.local.example.js /opt/satt-bot/config.local.js && sudo nano /opt/satt-bot/config.local.js"
echo "   then: sudo systemctl restart satt-bot"
