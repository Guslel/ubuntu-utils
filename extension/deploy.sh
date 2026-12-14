#!/usr/bin/env bash
# Copia a extensão para DEST pondo o código numa pasta v-<carimbo> nova e aponta "current" para ela.
# Com --reload, desliga e religa a extensão no Shell: a versão nova entra sem sair da sessão.
set -euo pipefail
SRC=$1 DEST=$2 RELOAD=${3:-}
UUID=$(basename "$DEST")
mkdir -p "$DEST"
cp -rT "$SRC" "$DEST"
glib-compile-schemas "$DEST/schemas"
rm -f "$DEST"/{panel,blur,lofi}.js   # restos do formato antigo (antes do carregador)
V=v-$(date +%s%N)
rm -rf "$DEST/$V" && mv "$DEST/impl" "$DEST/$V"
OLD=$(cat "$DEST/current" 2>/dev/null || true)
echo "$V" > "$DEST/current"
for d in "$DEST"/v-*; do
    n=$(basename "$d")
    [[ $n == "$V" || $n == "$OLD" ]] || rm -rf "$d"
done
if [[ $RELOAD == --reload ]] && gnome-extensions info "$UUID" 2>/dev/null | grep -q 'State: ACTIVE'; then
    # Desligar e religar em seguida perde o "religar" (as listas do GSettings ainda não gravaram):
    # espera cada passo terminar.
    state() { gnome-extensions info "$UUID" 2>/dev/null | sed -n 's/.*State: //p'; }
    gnome-extensions disable "$UUID"
    for _ in $(seq 1 30); do [[ $(state) != ACTIVE ]] && break; sleep 0.1; done
    for _ in 1 2 3; do
        gnome-extensions enable "$UUID"
        for _ in $(seq 1 20); do [[ $(state) == ACTIVE ]] && break 2; sleep 0.1; done
    done
fi
