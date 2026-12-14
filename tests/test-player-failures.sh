#!/usr/bin/env bash
# Cenários de falha do player com um yt-dlp falso (D-Bus isolado, áudio fakesink).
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
PLAYER="$ROOT/app/lofi-player.js"
PREFS="$T/config/ubuntu-aesthetic/lofi.json"
FAIL=0; N=0
check() { N=$((N+1)); if [[ "$1" == "$2" ]]; then echo "ok $N - $3"; else echo "not ok $N - $3 :: '$1' != '$2'"; FAIL=1; fi; }
owners() { gdbus call --session -d org.freedesktop.DBus -o /org/freedesktop/DBus -m org.freedesktop.DBus.ListNames | grep -o "$BUS" | wc -l; }
waitexit() { for _ in $(seq 1 "$2"); do kill -0 "$1" 2>/dev/null || { echo encerrado; return; }; sleep 0.2; done; echo vivo; }
cleanup_player() { kill "$1" 2>/dev/null; wait "$1" 2>/dev/null; rm -rf "$T/cache"; }

# yt-dlp falso: MODE=ok|offline, RESOLVE=ok|fail, SLOW=segundos na busca
mkdir -p "$T/data/ubuntu-aesthetic/bin"
cat > "$T/data/ubuntu-aesthetic/bin/yt-dlp" <<EOF
#!/usr/bin/env bash
source "$T/fake.env"
for a in "\$@"; do
  case "\$a" in
    -U) exit 0 ;;
    -g) [[ \$RESOLVE == ok ]] && { echo "file://$T/tone.webm"; exit 0; } || exit 1 ;;
    --flat-playlist)
      sleep "\${SLOW:-0}"
      [[ \$MODE == offline ]] && exit 1
      echo '{"entries":[{"id":"aaaaaaaaaaa","title":"mix A","duration":7200},{"id":"bbbbbbbbbbb","title":"mix B","duration":7200}]}'
      exit 0 ;;
  esac
done
exit 1
EOF
chmod +x "$T/data/ubuntu-aesthetic/bin/yt-dlp"
gst-launch-1.0 -q audiotestsrc num-buffers=3000 ! audioconvert ! opusenc ! webmmux ! filesink location="$T/tone.webm"

# 1. Todas as faixas falham: o player desiste e encerra (sem loop infinito).
echo 'MODE=ok RESOLVE=fail SLOW=0' > "$T/fake.env"
gjs -m "$PLAYER" --category lofi 2>/dev/null & PID=$!
check "$(waitexit $PID 50)" "encerrado" "todas as faixas falham: encerra"
cleanup_player $PID

# 2. Sem internet e sem cache: encerra em vez de ficar com o nome no bus.
echo 'MODE=offline RESOLVE=ok SLOW=0' > "$T/fake.env"
gjs -m "$PLAYER" --category lofi 2>/dev/null & PID=$!
check "$(waitexit $PID 50)" "encerrado" "primeiro play offline: encerra"
cleanup_player $PID

# 3. Pedido lento antigo não sobrescreve o pedido novo.
echo 'MODE=ok RESOLVE=ok SLOW=2' > "$T/fake.env"
gjs -m "$PLAYER" --category lofi 2>/dev/null & PID=$!
for _ in $(seq 1 50); do [[ $(owners) == 1 ]] && break; sleep 0.1; done
gdbus call --session -d $BUS -o $OBJ -m $P.OpenUri "file://$T/tone.webm" >/dev/null
sleep 3.5
TITLE=$(gdbus call --session -d $BUS -o $OBJ -m org.freedesktop.DBus.Properties.Get $P Metadata | grep -o "'xesam:title': <'[^']*'>")
check "$TITLE" "'xesam:title': <'tone.webm'>" "pedido novo vence o antigo lento"

# 4. Favorito adicionado pelo app durante a música não é apagado pelo player.
python3 -I -c "
import json,sys; p=sys.argv[1]; d=json.load(open(p)); d['favorites']=[{'id':'ccccccccccc','title':'fav'}]; json.dump(d,open(p,'w'))" "$PREFS"
gdbus call --session -d $BUS -o $OBJ -m org.freedesktop.DBus.Properties.Set $P Volume "<0.4>" >/dev/null
sleep 0.3
check "$(grep -o '"ccccccccccc"' "$PREFS")" '"ccccccccccc"' "favorito sobrevive à mudança de volume"
gdbus call --session -d $BUS -o $OBJ -m $P.Stop >/dev/null
cleanup_player $PID
exit $FAIL
