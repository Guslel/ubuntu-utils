#!/usr/bin/env bash
# Desfaz o visual (se aplicado) e remove o app e a extensão.
set -uo pipefail
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
CONF=${XDG_CONFIG_HOME:-$HOME/.config}
DEST=$DATA/ubuntu-aesthetic
APP_ID=io.github.ubuntu_aesthetic.App
UUID=aesthetic@ubuntu-aesthetic

if [[ -x $DEST/app/ubuntu-aesthetic.js ]]; then
    gjs -m "$DEST/app/ubuntu-aesthetic.js" --off || echo "Aviso: não consegui desfazer o visual automaticamente."
fi
rm -rf "$DATA/gnome-shell/extensions/$UUID" "$DEST" "$CONF/ubuntu-aesthetic" \
    "$DATA/applications/$APP_ID.desktop" "$DATA/icons/hicolor/scalable/apps/$APP_ID.svg"
update-desktop-database -q "$DATA/applications" 2>/dev/null || true
echo "Ubuntu Aesthetic removido."
