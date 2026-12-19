#!/bin/bash
# Durcit le serveur du bot et installe sa maintenance automatique. Relançable sans risque.
# Usage (sur le serveur) : sudo bash harden-and-maintain.sh
set -euo pipefail
BOT=/opt/satt-bot

echo "== 1. SSH : clé uniquement, pas de root, peu d'essais"
cat > /etc/ssh/sshd_config.d/60-satt-hardening.conf <<'EOF'
PermitRootLogin no
PasswordAuthentication no
KbdInteractiveAuthentication no
MaxAuthTries 3
LoginGraceTime 30
X11Forwarding no
AllowAgentForwarding no
AllowTcpForwarding no
EOF
sshd -t && systemctl reload ssh

echo "== 2. Pare-feu : tout fermé en entrée sauf SSH"
DEBIAN_FRONTEND=noninteractive apt-get install -y -qq ufw fail2ban >/dev/null
ufw allow 22/tcp >/dev/null
ufw default deny incoming >/dev/null
ufw default allow outgoing >/dev/null
ufw --force enable >/dev/null

echo "== 3. fail2ban : bannit 1 h une adresse après 5 échecs SSH"
cat > /etc/fail2ban/jail.d/sshd.local <<'EOF'
[sshd]
enabled = true
backend = systemd
maxretry = 5
findtime = 10m
bantime = 1h
EOF
systemctl enable --now fail2ban >/dev/null 2>&1; systemctl restart fail2ban

echo "== 4. Mises à jour automatiques d'Ubuntu et de Node.js, redémarrage la nuit si besoin"
cat > /etc/apt/apt.conf.d/52satt-unattended <<'EOF'
Unattended-Upgrade::Origins-Pattern {
        "origin=Ubuntu,archive=${distro_codename}-security";
        "origin=Ubuntu,archive=${distro_codename}-updates";
        "origin=Node Source";
        "origin=nodesource";
};
Unattended-Upgrade::Remove-Unused-Dependencies "true";
Unattended-Upgrade::Automatic-Reboot "true";
Unattended-Upgrade::Automatic-Reboot-Time "04:00";
EOF
cat > /etc/apt/apt.conf.d/20auto-upgrades <<'EOF'
APT::Periodic::Update-Package-Lists "1";
APT::Periodic::Unattended-Upgrade "1";
APT::Periodic::AutocleanInterval "7";
EOF

echo "== 5. Noyau : protections réseau"
cat > /etc/sysctl.d/60-satt.conf <<'EOF'
net.ipv4.tcp_syncookies = 1
net.ipv4.conf.all.rp_filter = 1
net.ipv4.conf.all.accept_redirects = 0
net.ipv6.conf.all.accept_redirects = 0
net.ipv4.conf.all.send_redirects = 0
net.ipv4.conf.all.accept_source_route = 0
net.ipv4.icmp_echo_ignore_broadcasts = 1
kernel.kptr_restrict = 2
kernel.dmesg_restrict = 1
EOF
sysctl --system >/dev/null

echo "== 6. Fichiers du bot : le code appartient à root, le bot ne peut écrire que dans data/"
chown -R root:sattbot "$BOT"
find "$BOT" -path "$BOT/data" -prune -o -type d -exec chmod 750 {} +
find "$BOT" -path "$BOT/data" -prune -o -type f -exec chmod 640 {} +
mkdir -p "$BOT/data" && chown -R sattbot:sattbot "$BOT/data" && chmod 750 "$BOT/data"
chmod 640 "$BOT/.env"

echo "== 7. Service du bot cloisonné"
cat > /etc/systemd/system/satt-bot.service <<'EOF'
[Unit]
Description=SaTT Guardian (bot Discord)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=0

[Service]
Type=simple
User=sattbot
Group=sattbot
WorkingDirectory=/opt/satt-bot
ExecStart=/usr/bin/node src/index.js
Restart=always
RestartSec=5
Environment=NODE_ENV=production
UMask=0027
NoNewPrivileges=true
PrivateTmp=true
PrivateDevices=true
ProtectSystem=strict
ReadWritePaths=/opt/satt-bot/data
ProtectHome=true
ProtectKernelTunables=true
ProtectKernelModules=true
ProtectKernelLogs=true
ProtectControlGroups=true
ProtectClock=true
ProtectHostname=true
ProtectProc=invisible
ProcSubset=pid
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=true
RestrictRealtime=true
RestrictSUIDSGID=true
LockPersonality=true
SystemCallArchitectures=native
SystemCallFilter=@system-service
SystemCallFilter=~@privileged @mount @debug @cpu-emulation @obsolete @raw-io @reboot @swap
CapabilityBoundingSet=
AmbientCapabilities=
MemoryMax=600M
TasksMax=64

[Install]
WantedBy=multi-user.target
EOF

# Bot Twitch : même cage, démarre seulement une fois le compte connecté (sudo satt-twitch-login)
sed -e 's/SaTT Guardian (bot Discord)/SaTT Guardian (bot Twitch)/' \
    -e 's#src/index.js#src/twitch/index.js#' \
    -e 's/^RestartSec=5/RestartSec=30/' \
    -e 's/^MemoryMax=600M/MemoryMax=300M/' \
    -e '/^StartLimitIntervalSec=0/a ConditionPathExists=/opt/satt-bot/data/twitch-tokens.json' \
    /etc/systemd/system/satt-bot.service > /etc/systemd/system/satt-twitch.service

cat > /usr/local/sbin/satt-twitch-login <<'LOGIN'
#!/bin/bash
# Connecte le bot Twitch : affiche un code à saisir sur twitch.tv/activate, puis démarre le bot.
set -euo pipefail
cd /opt/satt-bot
sudo -u sattbot node src/twitch/login.js
systemctl daemon-reload
systemctl enable satt-twitch >/dev/null 2>&1
systemctl restart satt-twitch
sleep 12
journalctl -u satt-twitch --since "-20s" --no-pager -o cat | tail -8
LOGIN
chmod 700 /usr/local/sbin/satt-twitch-login

echo "== 8. Maintenance automatique du bot"
cat > /usr/local/sbin/satt-bot-maintenance <<'EOF'
#!/bin/bash
# daily  : reprend le contenu de satt.com (FAQ + base de connaissances de l'IA)
# weekly : met aussi à jour les bibliothèques (versions compatibles), avec retour arrière si le bot ne redémarre pas
set -uo pipefail
BOT=/opt/satt-bot
MODE="${1:-daily}"
cd "$BOT"
log() { echo "[maintenance $MODE] $*"; }
connected() {
  for _ in $(seq 1 12); do
    sleep 5
    journalctl -u satt-bot --since "@$1" -o cat | grep -q "Connecté en tant que" && return 0
  done
  return 1
}

node src/sync-faq.js && log "FAQ à jour" || log "FAQ : échec, ancienne version gardée"
node src/sync-knowledge.js && log "base de connaissances à jour" || log "connaissances : échec, ancienne version gardée"
chown root:sattbot src/faq-data.json src/knowledge.txt 2>/dev/null; chmod 640 src/faq-data.json src/knowledge.txt 2>/dev/null

# Mise à jour du code depuis GitHub (si activée par bootstrap.sh : /etc/satt-bot-autoupdate contient le dossier source)
if [ "$MODE" = weekly ] && [ -f /etc/satt-bot-autoupdate ]; then
  SRCDIR=$(cat /etc/satt-bot-autoupdate)
  OLD=$(git -C "$SRCDIR" rev-parse HEAD 2>/dev/null || echo none)
  if git -C "$SRCDIR" pull --ff-only -q 2>/dev/null && [ "$(git -C "$SRCDIR" rev-parse HEAD)" != "$OLD" ]; then
    log "nouveau code sur GitHub : installation"
    bash "$SRCDIR/deploy/install.sh" >/dev/null 2>&1 && log "code mis à jour" || log "ALERTE : échec de la mise à jour du code"
  fi
fi

if [ "$MODE" = weekly ]; then
  rm -rf /var/backups/satt-bot && mkdir -p /var/backups/satt-bot
  cp -a package-lock.json node_modules /var/backups/satt-bot/
  npm update --omit=dev --no-audit --no-fund >/dev/null 2>&1 && log "bibliothèques mises à jour" || log "npm update : échec"
  chown -R root:sattbot node_modules package-lock.json
fi

T=$(date +%s)
systemctl restart satt-bot
systemctl try-restart satt-twitch 2>/dev/null || true
if connected "$T"; then
  log "bot redémarré et connecté"
elif [ "$MODE" = weekly ] && [ -d /var/backups/satt-bot/node_modules ]; then
  log "le bot ne se connecte plus : retour aux anciennes bibliothèques"
  rm -rf node_modules && cp -a /var/backups/satt-bot/node_modules /var/backups/satt-bot/package-lock.json .
  T=$(date +%s); systemctl restart satt-bot; systemctl try-restart satt-twitch 2>/dev/null || true
  connected "$T" && log "retour arrière réussi" || log "ALERTE : le bot ne se connecte pas"
else
  log "ALERTE : le bot ne se connecte pas"
fi
EOF
chmod 700 /usr/local/sbin/satt-bot-maintenance

for mode in daily weekly; do
cat > /etc/systemd/system/satt-bot-$mode.service <<EOF
[Unit]
Description=Maintenance $mode de SaTT Guardian
After=network-online.target
[Service]
Type=oneshot
ExecStart=/usr/local/sbin/satt-bot-maintenance $mode
EOF
done
cat > /etc/systemd/system/satt-bot-daily.timer <<'EOF'
[Unit]
Description=Contenu de satt.com repris chaque nuit
[Timer]
OnCalendar=Mon,Tue,Wed,Thu,Fri,Sat *-*-* 03:30
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
EOF
cat > /etc/systemd/system/satt-bot-weekly.timer <<'EOF'
[Unit]
Description=Mise à jour hebdomadaire de SaTT Guardian
[Timer]
OnCalendar=Sun *-*-* 03:30
RandomizedDelaySec=15m
Persistent=true
[Install]
WantedBy=timers.target
EOF
systemctl daemon-reload
systemctl enable --now satt-bot-daily.timer satt-bot-weekly.timer >/dev/null 2>&1
systemctl enable satt-twitch >/dev/null 2>&1
systemctl restart satt-bot
systemctl restart satt-twitch 2>/dev/null || true
echo "== Terminé"
