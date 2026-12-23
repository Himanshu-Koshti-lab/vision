#!/usr/bin/env bash
# Installs Vision as a desktop app for the current user (no root):
#   - a systemd user service that runs the server from this checkout on 127.0.0.1:8100
#   - a launcher in the app menu (~/.local/share/applications/vision.desktop) with the Vision icon
# Uninstall: desktop/install.sh --uninstall   (or make uninstall-app)
set -euo pipefail

REPO=$(cd "$(dirname "$0")/.." && pwd)
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
UNIT_DIR=${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user
BIN_DIR=$HOME/.local/bin
ICON_DIR=$DATA/icons/hicolor/256x256/apps

if [[ ${1:-} == --uninstall ]]; then
  systemctl --user disable --now vision.service 2>/dev/null || true
  rm -f "$UNIT_DIR/vision.service" "$BIN_DIR/vision-launch" "$DATA/applications/vision.desktop" "$ICON_DIR/vision.png"
  systemctl --user daemon-reload
  update-desktop-database "$DATA/applications" 2>/dev/null || true
  echo "Vision desktop app removed."
  exit 0
fi

NODE=$(command -v node) || { echo "node not found on PATH" >&2; exit 1; }

# Built UI, served by the server itself.
(cd "$REPO/server" && npm ci --omit=dev --silent)
(cd "$REPO/frontend" && npm ci --silent && npm run build --silent)

mkdir -p "$UNIT_DIR" "$BIN_DIR" "$ICON_DIR" "$DATA/applications"

cat > "$UNIT_DIR/vision.service" <<UNIT
[Unit]
Description=Vision (Docker console) on http://localhost:8100

[Service]
WorkingDirectory=$REPO/server
ExecStart=$NODE src/index.js
Environment=NODE_ENV=production
Restart=on-failure

[Install]
WantedBy=default.target
UNIT

install -m 0755 "$REPO/desktop/vision-launch" "$BIN_DIR/vision-launch"

if command -v rsvg-convert >/dev/null; then
  rsvg-convert -w 256 -h 256 "$REPO/desktop/vision.svg" -o "$ICON_DIR/vision.png"
  ICON=vision
else
  ICON=$REPO/desktop/vision.svg
fi
gtk-update-icon-cache "$DATA/icons/hicolor" &>/dev/null || true

cat > "$DATA/applications/vision.desktop" <<DESKTOP
[Desktop Entry]
Version=1.0
Type=Application
Name=Vision
Comment=Docker console: containers, images, volumes and logs
Exec=$BIN_DIR/vision-launch
Icon=$ICON
Terminal=false
Categories=Development;System;
StartupNotify=true
DESKTOP
update-desktop-database "$DATA/applications" 2>/dev/null || true

systemctl --user daemon-reload
systemctl --user restart vision.service
echo "Vision installed: open it from the app launcher (or run vision-launch)."
