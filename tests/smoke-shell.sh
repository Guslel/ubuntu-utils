#!/usr/bin/env bash
# Sobe um GNOME Shell headless isolado (dconf em memória, XDG_* temporários),
# instala a extensão, ativa e roda as checagens de um arquivo bash.
# Uso: tests/smoke-shell.sh tests/checks-panel.sh [mais checks...]
# Nas checagens: ev "<js que retorna bool>" "descrição"; pausa <segundos>;
#               shell_call <Método> <args gdbus...>
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
UUID=aesthetic@ubuntu-aesthetic

if [[ "${1:-}" != "--inner" ]]; then
    TMP=$(mktemp -d)
    trap 'rm -rf "$TMP"' EXIT
    mkdir -p "$TMP/run" && chmod 700 "$TMP/run"
    exec env -i HOME="$TMP/home" PATH="$PATH" TMP="$TMP" \
        XDG_RUNTIME_DIR="$TMP/run" XDG_DATA_HOME="$TMP/data" \
        XDG_CONFIG_HOME="$TMP/config" XDG_CACHE_HOME="$TMP/cache" \
        GSETTINGS_BACKEND=memory \
        dbus-run-session -- bash "$0" --inner "$@"
fi
shift

EXT_DIR="$XDG_DATA_HOME/gnome-shell/extensions/$UUID"
mkdir -p "$EXT_DIR" "$HOME"
cp -r "$ROOT/extension/$UUID/." "$EXT_DIR/"
glib-compile-schemas "$EXT_DIR/schemas"
mkdir -p "$XDG_DATA_HOME/ubuntu-aesthetic" && cp -r "$ROOT/app" "$XDG_DATA_HOME/ubuntu-aesthetic/"

LOG="$TMP/shell.log"
gnome-shell --headless --wayland --virtual-monitor 1920x1080 --unsafe-mode >"$LOG" 2>&1 &
SHELL_PID=$!
cleanup() { kill "$SHELL_PID" 2>/dev/null || true; wait "$SHELL_PID" 2>/dev/null || true; }
trap cleanup EXIT

for _ in $(seq 1 100); do
    if gdbus call --session -d org.gnome.Shell -o /org/gnome/Shell \
        -m org.gnome.Shell.Eval 'true' >/dev/null 2>&1; then break; fi
    sleep 0.2
done

FAIL=0; N=0
ev() {
    N=$((N + 1))
    local out
    out=$(gdbus call --session -d org.gnome.Shell -o /org/gnome/Shell \
        -m org.gnome.Shell.Eval "$1" 2>&1 || true)
    if [[ "$out" == "(true, 'true')" ]]; then echo "ok $N - $2"
    else echo "not ok $N - $2 :: $out"; FAIL=1; fi
}
pausa() { sleep "$1"; }
shell_call() {
    local m=$1; shift
    gdbus call --session -d org.gnome.Shell -o /org/gnome/Shell \
        -m "org.gnome.Shell.Extensions.$m" "$@" >/dev/null
}
EXT="Main.extensionManager.lookup('$UUID')"
export -f ev pausa shell_call

shell_call EnableExtension "$UUID"
pausa 1
ev "!!$EXT && !$EXT.error" "extensão carregou sem erro"

for f in "$@"; do source "$f"; done

if grep -q "JS ERROR" "$LOG"; then
    echo "not ok - JS ERROR no log do shell:"; grep -A5 "JS ERROR" "$LOG" | head -30; FAIL=1
fi
[[ $FAIL == 0 ]] && echo "# todas as checagens passaram"
exit $FAIL
