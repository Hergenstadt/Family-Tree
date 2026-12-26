#!/bin/sh
# SPDX-FileCopyrightText: 2026 Hergenstadt
# SPDX-License-Identifier: PolyForm-Noncommercial-1.0.0
# Installation als Dienst ohne Docker (Debian, Ubuntu, Raspberry Pi OS, Proxmox-LXC).
# Install as a service without Docker. Erneut ausführen = aktualisieren / run again = update.
#   sudo ./install.sh
set -eu
[ "$(id -u)" = 0 ] || { echo "Bitte mit sudo starten / please run with sudo"; exit 1; }
command -v python3 >/dev/null || { echo "python3 fehlt / is missing: apt install python3"; exit 1; }
command -v systemctl >/dev/null || { echo "systemd fehlt / is missing"; exit 1; }
cd "$(dirname "$0")"
APP=/opt/family-tree
DATA=/var/lib/family-tree
CONF=/etc/family-tree.env

id familytree >/dev/null 2>&1 || useradd --system --home-dir "$DATA" --shell /usr/sbin/nologin familytree
mkdir -p "$APP" "$DATA"
rm -rf "$APP/app"
cp -r app server.py LICENSE NOTICE "$APP/"
chmod -R u=rwX,go=rX "$APP"
chown -R familytree: "$DATA"
chmod 750 "$DATA"

if [ ! -f "$CONF" ]; then
  PW="${STAMMBAUM_PASSWORT:-}"
  while [ -z "$PW" ]; do
    printf 'Neues Passwort / new password: '
    stty -echo 2>/dev/null || true
    read -r PW
    stty echo 2>/dev/null || true
    echo
  done
  ( umask 077; cat > "$CONF" <<CONF_END
STAMMBAUM_PASSWORT=$PW
PORT=5200
APP_LANG=
BACKUP_STUNDE=3
# Zweites Sicherungsziel / second backup folder (NAS):
# BACKUP_DIR=/mnt/nas/stammbaum
# BACKUP_ZIEL=/mnt/nas/stammbaum
CONF_END
  )
fi

cat > /etc/systemd/system/family-tree.service <<UNIT
[Unit]
Description=Family tree / Stammbaum
After=network-online.target
Wants=network-online.target

[Service]
User=familytree
EnvironmentFile=$CONF
Environment=DATA_DIR=$DATA PYTHONDONTWRITEBYTECODE=1
ExecStart=$(command -v python3) -u $APP/server.py
Restart=on-failure
NoNewPrivileges=true
PrivateTmp=true

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable family-tree >/dev/null
systemctl restart family-tree
PORT=$(sed -n 's/^PORT=//p' "$CONF")
echo "Fertig / done: http://$(hostname -I 2>/dev/null | cut -d' ' -f1):${PORT:-8080}"
echo "Einstellungen / settings: $CONF  (systemctl restart family-tree)"
