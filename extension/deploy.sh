#!/usr/bin/env bash
# Copia a extensão para DEST pondo o código numa pasta v-<carimbo> nova e aponta "current" para ela.
# Com --reload, desliga e religa a extensão no Shell: a versão nova entra sem sair da sessão.
set -euo pipefail
SRC=$1 DEST=$2 RELOAD=${3:-}
UUID=$(basename "$DEST")
mkdir -p "$DEST"
cp -rT "$SRC" "$DEST"
glib-compile-schemas "$DEST/schemas"
V=v-$(date +%s%N)
rm -rf "$DEST/$V" && mv "$DEST/impl" "$DEST/$V"
OLD=$(cat "$DEST/current" 2>/dev/null || true)
echo "$V" > "$DEST/current"
for d in "$DEST"/v-*; do
    n=$(basename "$d")
    [[ $n == "$V" || $n == "$OLD" ]] || rm -rf "$d"
done
if [[ $RELOAD == --reload ]] && gnome-extensions info "$UUID" 2>/dev/null | grep -q 'State: ACTIVE'; then
    gnome-extensions disable "$UUID" && gnome-extensions enable "$UUID"
fi
