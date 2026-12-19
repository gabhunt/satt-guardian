#!/bin/bash
# Installs the bot on a fresh Ubuntu 22.04/24.04 server as a hardened, self-updating service.
# Run from the repository folder, after creating .env:   sudo bash deploy/install.sh
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)"
BOT=/opt/satt-bot
[ -f "$SRC/.env" ] || [ -f "$BOT/.env" ] || { echo "Create .env first (cp .env.example .env, then edit it)."; exit 1; }

if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 20 ]; then
  apt-get update -qq && apt-get install -y -qq curl ca-certificates >/dev/null
  curl -fsSL https://deb.nodesource.com/setup_22.x | bash - >/dev/null
  apt-get install -y -qq nodejs >/dev/null
fi
id sattbot >/dev/null 2>&1 || useradd --system --home "$BOT" --shell /usr/sbin/nologin sattbot
mkdir -p "$BOT"
if [ "$SRC" != "$BOT" ]; then
  # The server's own settings are never overwritten: .env, data/ and config.local.js.
  tar -C "$SRC" --exclude=node_modules --exclude=.git --exclude=data --exclude=.env --exclude=config.local.js -cf - . | tar -C "$BOT" -xf -
  [ -f "$BOT/config.local.js" ] || { [ -f "$SRC/config.local.js" ] && cp "$SRC/config.local.js" "$BOT/"; } || true
  [ -f "$BOT/.env" ] || install -m 640 "$SRC/.env" "$BOT/.env"
  [ -d "$SRC/data" ] && [ ! -d "$BOT/data" ] && cp -a "$SRC/data" "$BOT/data"
fi
cd "$BOT"
npm ci --omit=dev --no-audit --no-fund
install -m 700 deploy/set-secret.sh /usr/local/sbin/satt-set-secret
node src/deploy-commands.js || true
node src/sync-faq.js || true
node src/sync-knowledge.js || true
bash deploy/harden-and-maintain.sh
systemctl enable satt-bot >/dev/null 2>&1
sleep 10
systemctl --no-pager status satt-bot | head -5
journalctl -u satt-bot -n 8 --no-pager -o cat
