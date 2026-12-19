#!/bin/bash
# Usage on the server:  echo "SECRET" | sudo satt-set-secret NAME   (the value never appears in a command line)
# Usage : echo SECRET | sudo satt-set-secret DISCORD_TOKEN|ANTHROPIC_API_KEY
# Met le secret dans /opt/satt-bot/.env, redemarre le bot et verifie qu il marche.
set -euo pipefail
NAME="${1:-DISCORD_TOKEN}"
case "$NAME" in
  DISCORD_TOKEN) RE="^[A-Za-z0-9._-]{50,120}$"; LABEL="token Discord" ;;
  ANTHROPIC_API_KEY) RE="^sk-ant-[A-Za-z0-9_-]{20,250}$"; LABEL="cle API Anthropic" ;;
  META_PAGE_TOKEN) RE="^EA[A-Za-z0-9]{50,600}$"; LABEL="jeton de Page Facebook" ;;
  TWITCH_CLIENT_ID|TWITCH_CLIENT_SECRET) RE="^[a-z0-9]{20,40}$"; LABEL="identifiant Twitch" ;;
  *) echo "Nom inconnu : $NAME"; exit 1 ;;
esac
IFS= read -r T || true
T="${T//$'\r'/}"; T="${T// /}"
if [[ ! "$T" =~ $RE ]]; then echo "ERREUR : ce texte n est pas valide ($LABEL). Rien n a ete change."; exit 1; fi
ENV=/opt/satt-bot/.env
if [ "$NAME" = ANTHROPIC_API_KEY ]; then
  if ! sudo -u sattbot env K="$T" node -e "
    const A=require(\"/opt/satt-bot/node_modules/@anthropic-ai/sdk\");
    new A({apiKey:process.env.K}).messages.create({model:\"claude-haiku-5-5\",max_tokens:200,output_config:{effort:\"low\"},messages:[{role:\"user\",content:\"Say OK\"}]})
      .then(()=>process.exit(0),e=>{console.error(\"Anthropic refuse la cle : \"+e.message);process.exit(1)})"; then
    echo "PROBLEME : la cle ne fonctionne pas. Rien n a ete change."; exit 1
  fi
fi
if [ "$NAME" = META_PAGE_TOKEN ]; then
  R=$(printf "url = \"https://graph.facebook.com/me?fields=name,instagram_business_account{username}&access_token=%s\"\n" "$T" | curl -s -K -)
  if echo "$R" | grep -q "\"error\""; then echo "Facebook refuse ce jeton : $R"; echo "PROBLEME : rien n a ete change."; exit 1; fi
  echo "Jeton valide pour : $R"
fi
cp -p "$ENV" "$ENV.bak"
NEWVAL="$T" python3 - "$ENV" "$NAME" <<'PY'
import os, sys
p, name = sys.argv[1], sys.argv[2]; v = os.environ["NEWVAL"]
lines = open(p).read().splitlines(); out = []; done = False
for l in lines:
    if l.startswith(name + "="): out.append(name + "=" + v); done = True
    else: out.append(l)
if not done: out.append(name + "=" + v)
open(p, "w").write("\n".join(out) + "\n")
PY
chown sattbot:sattbot "$ENV" "$ENV.bak"; chmod 600 "$ENV" "$ENV.bak"
systemctl restart satt-bot
systemctl try-restart satt-twitch 2>/dev/null || true
sleep 10
journalctl -u satt-bot --since "-15s" --no-pager -o cat | tail -6
if systemctl is-active --quiet satt-bot && journalctl -u satt-bot --since "-15s" -o cat | grep -q "Connecté en tant que"; then
  rm -f "$ENV.bak"; echo; echo "OK : $LABEL en place, le bot est connecte."
else
  cp -p "$ENV.bak" "$ENV"; systemctl restart satt-bot
  echo; echo "PROBLEME : le bot ne s est pas connecte. L ancienne valeur a ete remise. Verifie ce que tu as copie, puis relance."
fi
