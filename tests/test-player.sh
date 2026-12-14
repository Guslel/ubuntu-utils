#!/usr/bin/env bash
# Testa o player num D-Bus isolado, com áudio falso (fakesink) e um arquivo opus local.
set -uo pipefail
ROOT=$(cd "$(dirname "$0")/.." && pwd)
if [[ "${1:-}" != "--inner" ]]; then
    T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
    exec env HOME="$T" XDG_CONFIG_HOME="$T/config" XDG_CACHE_HOME="$T/cache" XDG_DATA_HOME="$T/data" \
        LOFI_AUDIO_SINK=fakesink T="$T" dbus-run-session -- bash "$0" --inner
fi
BUS=org.mpris.MediaPlayer2.UbuntuStyleLofi
OBJ=/org/mpris/MediaPlayer2
P=org.mpris.MediaPlayer2.Player
FAIL=0; N=0
check() { N=$((N+1)); if [[ "$1" == "$2" ]]; then echo "ok $N - $3"; else echo "not ok $N - $3 :: '$1' != '$2'"; FAIL=1; fi; }
prop() { gdbus call --session -d $BUS -o $OBJ -m org.freedesktop.DBus.Properties.Get $P "$1" 2>&1; }
owners() { gdbus call --session -d org.freedesktop.DBus -o /org/freedesktop/DBus -m org.freedesktop.DBus.ListNames | grep -o "$BUS" | wc -l; }

gst-launch-1.0 -q audiotestsrc num-buffers=2000 ! audioconvert ! opusenc ! webmmux ! filesink location="$T/tone.webm"

gjs -m "$ROOT/app/lofi-player.js" --uri "file://$T/tone.webm" & PID=$!
for _ in $(seq 1 50); do [[ $(owners) == 1 ]] && break; sleep 0.1; done
sleep 0.5
check "$(prop PlaybackStatus)" "(<'Playing'>,)" "tocando"
gdbus call --session -d $BUS -o $OBJ -m org.freedesktop.DBus.Properties.Set $P Volume "<0.3>" >/dev/null
check "$(prop Volume)" "(<0.29999999999999999>,)" "volume próprio aceito"
gdbus call --session -d $BUS -o $OBJ -m $P.PlayPause >/dev/null; sleep 0.3
check "$(prop PlaybackStatus)" "(<'Paused'>,)" "pausado"

START=$(date +%s%N)
timeout 5 gjs -m "$ROOT/app/lofi-player.js" --uri "file://$T/tone.webm"
ELAPSED=$(( ($(date +%s%N) - START) / 1000000 ))
check "$(owners)" "1" "segundo start reaproveita player"
check "$([[ $ELAPSED -lt 3000 ]] && echo rapido)" "rapido" "segundo start sai rápido (${ELAPSED}ms)"
sleep 0.3
check "$(prop PlaybackStatus)" "(<'Playing'>,)" "segundo start voltou a tocar"
check "$(grep -o '"volume":0.3' "$T/config/ubuntu-aesthetic/lofi.json" 2>/dev/null)" '"volume":0.3' "volume salvo"

gdbus call --session -d $BUS -o $OBJ -m $P.Stop >/dev/null
for _ in $(seq 1 30); do kill -0 $PID 2>/dev/null || break; sleep 0.1; done
check "$(kill -0 $PID 2>/dev/null && echo vivo || echo encerrado)" "encerrado" "Stop encerra o processo"
exit $FAIL
