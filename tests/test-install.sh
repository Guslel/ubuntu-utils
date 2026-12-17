#!/usr/bin/env bash
# Instala e desinstala num HOME temporário, sem tocar no dconf real.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
# D-Bus só do teste: o install.sh não pode recarregar a extensão do GNOME de verdade.
[[ "${1:-}" == "--inner" ]] || exec dbus-run-session -- bash "$0" --inner 2>/dev/null
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export HOME=$T XDG_DATA_HOME=$T/.local/share XDG_CONFIG_HOME=$T/.config XDG_CACHE_HOME=$T/.cache GSETTINGS_BACKEND=keyfile
FAIL=0; N=0
check() { N=$((N+1)); if eval "$1"; then echo "ok $N - $2"; else echo "not ok $N - $2"; FAIL=1; fi; }

PT=org.gnome.Ptyxis.Profile:/org/gnome/Ptyxis/Profiles/teste/
gsettings set org.gnome.Ptyxis default-profile-uuid teste
bash "$ROOT/install.sh" >/dev/null
check '[[ -x $T/.local/share/ubuntu-utils/app/ubuntu-utils.js ]]' "app instalado"
check '[[ -f $T/.local/share/ubuntu-utils/extension/ubuntu-utils@ubuntu-utils/extension.js ]]' "extensão copiada"
check 'grep -q "^Exec=$T/.local/share/ubuntu-utils/app/ubuntu-utils.js$" $T/.local/share/applications/io.github.ubuntu_utils.App.desktop' ".desktop com Exec certo"
check '[[ -f $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_utils.App.svg ]]' "ícone"
EXT=$T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils
GS="gsettings --schemadir $EXT/schemas get org.gnome.shell.extensions.ubuntu-utils"
check '[[ -f $EXT/$(cat $EXT/current)/lofi.js ]]' "extensão instalada já na instalação"
check 'gsettings get org.gnome.shell enabled-extensions | grep -q ubuntu-utils@ubuntu-utils' "extensão ativada para o próximo login"
check '[[ $($GS lofi-quick-toggle) == true ]]' "bloco na barra ligado sem abrir o app"
check '[[ $($GS panel-transparent) == false && $($GS overview-blur) == false ]]' "install não aplica o visual"
K="gsettings --schemadir $EXT/schemas set org.gnome.shell.extensions.ubuntu-utils"
check '[[ -f $T/.local/share/org.gnome.Ptyxis/palettes/lofi-noite.palette ]]' "tema Lofi Noite do terminal instalado"
check '[[ $(gsettings get $PT palette) == *lofi-noite* && $(gsettings get $PT opacity) == 0.8[45]* ]]' "terminal no tema padrão passa a usar Lofi Noite"
$K panel-transparent true
gsettings set $PT palette dracula; gsettings set $PT opacity 1.0
gsettings set org.gnome.shell enabled-extensions "[]"
mkdir -p $T/.local/share/ubuntu-utils/bin && echo fake > $T/.local/share/ubuntu-utils/bin/yt-dlp
bash "$ROOT/install.sh" >/dev/null && check 'true' "install idempotente"
check '[[ -f $T/.local/share/ubuntu-utils/bin/yt-dlp ]]' "atualizar mantém o yt-dlp baixado"
check '[[ $($GS panel-transparent) == true ]]' "reinstalar não desliga o visual já ligado"
check '[[ $(gsettings get $PT palette) == *dracula* && $(gsettings get $PT opacity) == 1.0 ]]' "não troca tema do terminal escolhido pela pessoa"
check '[[ -f $T/.local/share/ubuntu-utils/uninstall.sh ]]' "uninstall.sh copiado (botão Desinstalar)"
mkdir -p $T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils && echo velho > $T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils/extension.js
bash "$ROOT/install.sh" >/dev/null
check 'grep -q UbuntuUtils $T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils/extension.js && [[ -f $T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils/$(cat $T/.local/share/gnome-shell/extensions/ubuntu-utils@ubuntu-utils/current)/lofi.js ]]' "reinstalar atualiza a extensão já instalada"
check '[[ ! -e $T/.local/share/applications/io.github.ubuntu_utils.Tela.desktop && $($GS tela-enabled) == false ]]' "tela flutuante começa desligada e sem atalho"
gjs -m $T/.local/share/ubuntu-utils/app/ubuntu-utils.js --set tela on
check 'grep -q "^Exec=$T/.local/share/ubuntu-utils/app/tela/tela.js %U$" $T/.local/share/applications/io.github.ubuntu_utils.Tela.desktop && [[ $($GS tela-enabled) == true ]]' "--set tela on cria o atalho e liga a chave"
bash "$ROOT/install.sh" >/dev/null
check '[[ -f $T/.local/share/applications/io.github.ubuntu_utils.Tela.desktop && -x $T/.local/share/ubuntu-utils/app/tela/tela.js ]]' "reinstalar mantém a tela ligada"
gjs -m $T/.local/share/ubuntu-utils/app/ubuntu-utils.js --set tela off
check '[[ ! -e $T/.local/share/applications/io.github.ubuntu_utils.Tela.desktop && ! -e $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_utils.Tela.svg && $($GS tela-enabled) == false ]]' "--set tela off tira o atalho e o ícone"
gjs -m $T/.local/share/ubuntu-utils/app/ubuntu-utils.js --set tela on
mkdir -p $T/.cache/ubuntu-utils && touch $T/.cache/ubuntu-utils/lofi-catalog.json

bash "$ROOT/uninstall.sh" >/dev/null
check '[[ ! -e $T/.local/share/ubuntu-utils ]]' "app removido"
check '[[ ! -e $T/.local/share/applications/io.github.ubuntu_utils.App.desktop ]]' ".desktop removido"
check '[[ ! -e $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_utils.App.svg ]]' "ícone removido"
check '[[ ! -e $T/.config/ubuntu-utils ]]' "backup removido"
check '[[ ! -e $T/.cache/ubuntu-utils ]]' "cache removido"
check '[[ ! -e $T/.local/share/org.gnome.Ptyxis/palettes/lofi-noite.palette ]]' "tema do terminal removido"
check '[[ ! -e $T/.local/share/applications/io.github.ubuntu_utils.Tela.desktop && ! -e $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_utils.Tela.svg ]]' "atalho da tela flutuante removido"
exit $FAIL
