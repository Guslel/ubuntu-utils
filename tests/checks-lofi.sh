# Checagens do botão Lofi no menu rápido (fonte: tests/smoke-shell.sh)
SET="(k, v) => $EXT.stateObj.getSettings().set_boolean(k, v)"
FIND="(() => { const qs = Main.panel.statusArea.quickSettings; \
const walk = a => a.name === 'aesthetic-lofi' || a.get_children().some(walk); return walk(qs.menu.box); })()"
FINDIND="Main.panel.statusArea.quickSettings._indicators.get_children().some(a => a.name === 'aesthetic-lofi-indicator')"

ev "$FIND === false" "sem botão com a chave desligada (padrão)"
ev "($SET)('lofi-quick-toggle', true), true" "liga lofi-quick-toggle"
pausa 0.5
ev "$FIND === true" "botão Lofi no menu rápido"
ev "$FINDIND === true" "indicador registrado"
ev "(() => { const t = Main.panel.statusArea.quickSettings.menu.box; \
const walk = a => a.name === 'aesthetic-lofi' ? a : a.get_children().map(walk).find(Boolean); \
const b = walk(t); return b.checked === false && b.title === 'Lofi'; })()" "botão parado sem player"
ev "($SET)('lofi-quick-toggle', false), true" "desliga"
pausa 0.5
ev "$FIND === false && $FINDIND === false" "botão removido"
ev "($SET)('lofi-quick-toggle', true), true" "religa"
pausa 0.5
BTN="(() => { const walk = a => a.name === 'aesthetic-lofi' ? a : a.get_children().map(walk).find(Boolean); \
return walk(Main.panel.statusArea.quickSettings.menu.box); })()"
gst-launch-1.0 -q audiotestsrc num-buffers=3000 ! audioconvert ! opusenc ! webmmux ! filesink location="$TMP/tone.webm"
LOFI_AUDIO_SINK=fakesink gjs -m "$XDG_DATA_HOME/ubuntu-aesthetic/app/lofi-player.js" --uri "file://$TMP/tone.webm" >/dev/null 2>&1 &
pausa 2
ev "$BTN.checked === true && $BTN.subtitle === 'tone.webm'" "botão acompanha o player tocando"
gdbus call --session -d org.mpris.MediaPlayer2.UbuntuStyleLofi -o /org/mpris/MediaPlayer2 -m org.mpris.MediaPlayer2.Player.Stop >/dev/null
pausa 1
ev "$BTN.checked === false && $BTN.subtitle === null" "player fechado: botão volta a parado"
shell_call DisableExtension "$UUID"
pausa 0.5
ev "$FIND === false" "disable remove o botão"
