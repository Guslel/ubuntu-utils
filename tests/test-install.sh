#!/usr/bin/env bash
# Instala e desinstala num HOME temporário, sem tocar no dconf real.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
export HOME=$T XDG_DATA_HOME=$T/.local/share XDG_CONFIG_HOME=$T/.config XDG_CACHE_HOME=$T/.cache GSETTINGS_BACKEND=memory
FAIL=0; N=0
check() { N=$((N+1)); if eval "$1"; then echo "ok $N - $2"; else echo "not ok $N - $2"; FAIL=1; fi; }

bash "$ROOT/install.sh" >/dev/null
check '[[ -x $T/.local/share/ubuntu-aesthetic/app/ubuntu-aesthetic.js ]]' "app instalado"
check '[[ -f $T/.local/share/ubuntu-aesthetic/extension/aesthetic@ubuntu-aesthetic/extension.js ]]' "extensão copiada"
check 'grep -q "^Exec=$T/.local/share/ubuntu-aesthetic/app/ubuntu-aesthetic.js$" $T/.local/share/applications/io.github.ubuntu_aesthetic.App.desktop' ".desktop com Exec certo"
check '[[ -f $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_aesthetic.App.svg ]]' "ícone"
check '[[ ! -e $T/.local/share/gnome-shell/extensions/aesthetic@ubuntu-aesthetic ]]' "install não aplica o visual"
bash "$ROOT/install.sh" >/dev/null && check 'true' "install idempotente"
check '[[ -f $T/.local/share/ubuntu-aesthetic/uninstall.sh ]]' "uninstall.sh copiado (botão Desinstalar)"
mkdir -p $T/.local/share/gnome-shell/extensions/aesthetic@ubuntu-aesthetic && echo velho > $T/.local/share/gnome-shell/extensions/aesthetic@ubuntu-aesthetic/lofi.js
bash "$ROOT/install.sh" >/dev/null
check 'grep -q LofiToggle $T/.local/share/gnome-shell/extensions/aesthetic@ubuntu-aesthetic/lofi.js' "reinstalar atualiza a extensão já instalada"
mkdir -p $T/.cache/ubuntu-aesthetic && touch $T/.cache/ubuntu-aesthetic/lofi-catalog.json

bash "$ROOT/uninstall.sh" >/dev/null
check '[[ ! -e $T/.local/share/ubuntu-aesthetic ]]' "app removido"
check '[[ ! -e $T/.local/share/applications/io.github.ubuntu_aesthetic.App.desktop ]]' ".desktop removido"
check '[[ ! -e $T/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_aesthetic.App.svg ]]' "ícone removido"
check '[[ ! -e $T/.config/ubuntu-aesthetic ]]' "backup removido"
check '[[ ! -e $T/.cache/ubuntu-aesthetic ]]' "cache removido"
exit $FAIL
