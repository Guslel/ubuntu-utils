# Checagens do bloco "Ubuntu Style" na barra de cima (fonte: tests/smoke-shell.sh)
SET="(k, v) => $EXT.stateObj.getSettings().set_boolean(k, v)"
BLOCK="Main.panel.statusArea['ubuntu-style']"

ev "!$BLOCK" "sem bloco com a chave desligada (padrão)"
ev "($SET)('lofi-quick-toggle', true), true" "liga o bloco"
pausa 0.5
ev "!!$BLOCK && $BLOCK.get_parent().get_parent() === Main.panel._rightBox" "bloco na direita da barra"
ev "$BLOCK._title.visible === false && $BLOCK._playBtn.icon_name === 'media-playback-start-symbolic'" "parado sem player"
ev "$BLOCK.menu.open(), true" "abre o menu"
pausa 1.5
ev "$BLOCK._switches.dock !== undefined && $BLOCK._switches.panel !== undefined" "chaves do visual no menu"
ev "$BLOCK.menu.close(), true" "fecha o menu"

gst-launch-1.0 -q audiotestsrc num-buffers=3000 ! audioconvert ! opusenc ! webmmux ! filesink location="$TMP/tone.webm"
LOFI_AUDIO_SINK=fakesink gjs -m "$XDG_DATA_HOME/ubuntu-aesthetic/app/lofi-player.js" --uri "file://$TMP/tone.webm" >/dev/null 2>&1 &
pausa 2
ev "$BLOCK._title.visible === true && $BLOCK._title.text === 'tone.webm' && $BLOCK._playBtn.icon_name === 'media-playback-pause-symbolic'" "bloco acompanha o player tocando"
gdbus call --session -d org.mpris.MediaPlayer2.UbuntuStyleLofi -o /org/mpris/MediaPlayer2 -m org.mpris.MediaPlayer2.Player.Stop >/dev/null
pausa 1
ev "$BLOCK._title.visible === false" "player fechado: bloco volta a parado"
ev "($SET)('lofi-quick-toggle', false), true" "desliga"
pausa 0.5
ev "!$BLOCK" "bloco removido"
ev "($SET)('lofi-quick-toggle', true), true" "religa"
pausa 0.5
shell_call DisableExtension "$UUID"
pausa 0.5
ev "!$BLOCK" "disable remove o bloco"
