#!/usr/bin/env bash
# Instala o app Ubuntu Style para o usuário atual (sem sudo).
# Não aplica o visual: abra o app pelo menu e ligue as chaves.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
DEST=$DATA/ubuntu-aesthetic
APP_ID=io.github.ubuntu_aesthetic.App

rm -rf "$DEST"
mkdir -p "$DEST" "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp -r "$SRC/app" "$SRC/extension" "$SRC/uninstall.sh" "$DEST/"
# Extensão já instalada: atualiza no lugar (o Shell carrega a nova versão no próximo login).
EXT=$DATA/gnome-shell/extensions/aesthetic@ubuntu-aesthetic
if [[ -d $EXT ]]; then
    cp -rT "$SRC/extension/aesthetic@ubuntu-aesthetic" "$EXT"
    glib-compile-schemas "$EXT/schemas"
fi
chmod +x "$DEST/app/ubuntu-aesthetic.js"
sed "s|@EXEC@|$DEST/app/ubuntu-aesthetic.js|" "$SRC/app/ubuntu-aesthetic.desktop" \
    > "$DATA/applications/$APP_ID.desktop"
cp "$SRC/app/icon.svg" "$DATA/icons/hicolor/scalable/apps/$APP_ID.svg"
update-desktop-database -q "$DATA/applications" 2>/dev/null || true
gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true
echo "Ubuntu Style instalado. Abra pelo menu de apps."
