#!/usr/bin/env bash
# Desfaz o visual (se aplicado) e remove o app e a extensão.
set -uo pipefail
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
CONF=${XDG_CONFIG_HOME:-$HOME/.config}
CACHE=${XDG_CACHE_HOME:-$HOME/.cache}
DEST=$DATA/ubuntu-aesthetic
APP_ID=io.github.ubuntu_aesthetic.App
UUID=aesthetic@ubuntu-aesthetic

# Para a música, se estiver tocando.
gdbus call --session -d org.mpris.MediaPlayer2.UbuntuStyleLofi -o /org/mpris/MediaPlayer2 \
    -m org.mpris.MediaPlayer2.Player.Stop >/dev/null 2>&1 || true
if [[ -x $DEST/app/ubuntu-aesthetic.js ]]; then
    gjs -m "$DEST/app/ubuntu-aesthetic.js" --off || echo "Aviso: não consegui desfazer o visual automaticamente."
fi
rm -rf "$DATA/gnome-shell/extensions/$UUID" "$DEST" "$CONF/ubuntu-aesthetic" "$CACHE/ubuntu-aesthetic" \
    "$DATA/applications/$APP_ID.desktop" "$DATA/icons/hicolor/scalable/apps/$APP_ID.svg"
update-desktop-database -q "$DATA/applications" 2>/dev/null || true
echo "Ubuntu Style removido."
