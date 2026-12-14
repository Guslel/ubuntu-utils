#!/usr/bin/env bash
# Instala o app Ubuntu Utils para o usuário atual (sem sudo).
# Não aplica o visual: abra o app pelo menu e ligue as chaves.
set -euo pipefail
SRC=$(cd "$(dirname "$0")" && pwd)
DATA=${XDG_DATA_HOME:-$HOME/.local/share}
DEST=$DATA/ubuntu-utils
APP_ID=io.github.ubuntu_utils.App

# Atualizar troca app/ e extension/, mas mantém o yt-dlp já baixado (bin/).
rm -rf "$DEST/app" "$DEST/extension" "$DEST/uninstall.sh"
mkdir -p "$DEST" "$DATA/applications" "$DATA/icons/hicolor/scalable/apps"
cp -r "$SRC/app" "$SRC/extension" "$SRC/uninstall.sh" "$DEST/"
# Extensão: instala/atualiza sempre. Na primeira instalação ativa só o bloco na barra
# (o visual fica desligado até a pessoa ligar no app). Primeira vez: o Shell carrega no próximo login;
# atualizações entram na hora (deploy.sh --reload).
UUID=ubuntu-utils@ubuntu-utils
EXT=$DATA/gnome-shell/extensions/$UUID
[[ -d $EXT ]] && FIRST=0 || FIRST=1
mkdir -p "$EXT"
bash "$SRC/extension/deploy.sh" "$SRC/extension/$UUID" "$EXT" --reload
ENABLED=$(gsettings get org.gnome.shell enabled-extensions 2>/dev/null || echo "@as []")
if [[ $FIRST == 1 ]]; then
    K="gsettings --schemadir $EXT/schemas set org.gnome.shell.extensions.ubuntu-utils"
    $K panel-transparent false && $K overview-blur false && $K lofi-quick-toggle true
fi
if [[ $ENABLED != *"'$UUID'"* ]]; then
    case "$ENABLED" in
        "@as []"|"[]") ENABLED="['$UUID']" ;;
        *) ENABLED="${ENABLED%]}, '$UUID']" ;;
    esac
    gsettings set org.gnome.shell enabled-extensions "$ENABLED"
fi
chmod +x "$DEST/app/ubuntu-utils.js"
sed "s|@EXEC@|$DEST/app/ubuntu-utils.js|" "$SRC/app/ubuntu-utils.desktop" \
    > "$DATA/applications/$APP_ID.desktop"
cp "$SRC/app/icon.svg" "$DATA/icons/hicolor/scalable/apps/$APP_ID.svg"
update-desktop-database -q "$DATA/applications" 2>/dev/null || true
gtk-update-icon-cache -q -t "$DATA/icons/hicolor" 2>/dev/null || true
echo "Ubuntu Utils instalado. Abra pelo menu de apps."
[[ ${FIRST:-0} == 1 ]] && echo "Saia e entre na sessão uma vez para o bloco aparecer na barra de cima."
true
