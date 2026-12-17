#!/usr/bin/env bash
# Desfaz o visual (se aplicado) e remove o app e a extensão.
# Pacotes do sistema (componente da Tela flutuante, codecs) ficam: remova pela página do app antes, se quiser.
set -uo pipefail
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
CONF=${XDG_CONFIG_HOME:-$HOME/.config}
CACHE=${XDG_CACHE_HOME:-$HOME/.cache}
DEST=$DATA/ubuntu-utils
APP_ID=io.github.ubuntu_utils.App
UUID=ubuntu-utils@ubuntu-utils

# Para a música, se estiver tocando.
gdbus call --session -d org.mpris.MediaPlayer2.UbuntuUtilsLofi -o /org/mpris/MediaPlayer2 \
    -m org.mpris.MediaPlayer2.Player.Stop >/dev/null 2>&1 || true
# Fecha a Tela flutuante, se estiver aberta.
gdbus call --session -d io.github.ubuntu_utils.Tela -o /io/github/ubuntu_utils/Tela \
    -m org.gtk.Actions.Activate quit '[]' '{}' >/dev/null 2>&1 || true
if [[ -x $DEST/app/ubuntu-utils.js ]]; then
    gjs -m "$DEST/app/ubuntu-utils.js" --off || echo "Aviso: não consegui desfazer o visual automaticamente."
fi
rm -rf "$DATA/gnome-shell/extensions/$UUID" "$DEST" "$CONF/ubuntu-utils" "$CACHE/ubuntu-utils" \
    "$DATA/org.gnome.Ptyxis/palettes/lofi-noite.palette" \
    "$DATA/applications/$APP_ID.desktop" "$DATA/icons/hicolor/scalable/apps/$APP_ID.svg" \
    "$DATA/applications/io.github.ubuntu_utils.Tela.desktop" "$DATA/icons/hicolor/scalable/apps/io.github.ubuntu_utils.Tela.svg"
update-desktop-database -q "$DATA/applications" 2>/dev/null || true
echo "Ubuntu Utils removido."
