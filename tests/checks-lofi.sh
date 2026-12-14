# Checagens do bloco "Ubuntu Utils" na barra de cima (fonte: tests/smoke-shell.sh)
SET="(k, v) => $EXT.stateObj.getSettings().set_boolean(k, v)"
SET0="(k, v) => $EXT.stateObj.getSettings().set_string(k, v)"
BLOCK="Main.panel.statusArea['ubuntu-utils']"

ev "!!$BLOCK" "bloco ligado por padrão"
ev "$BLOCK.tile.get_parent() === Main.panel.statusArea.quickSettings.menu._grid" "bloco do player no menu rápido"
ev "!!$BLOCK && $BLOCK.get_parent().get_parent() === Main.panel._rightBox" "bloco na direita da barra"
ev "$BLOCK._title.visible === false && $BLOCK._playBtn.icon_name === 'media-playback-start-symbolic'" "parado sem player"
ev "$BLOCK.menu.open(), true" "abre o menu"
pausa 1.5
ev "$BLOCK._switches.dock !== undefined && $BLOCK._switches.panel !== undefined" "chaves do visual no menu"
ev "$BLOCK._iconItems.length === 13 && $BLOCK._iconItems.every(i => !!i._icon?.gicon) && $BLOCK._iconItems.find(i => i.mode === 'ghost')._icon.gicon.get_file().get_basename() === 'ghost-0.svg'" "cada opção de ícone mostra o desenho antes do nome"
ev "$BLOCK.menu.close(), true" "fecha o menu"

gst-launch-1.0 -q audiotestsrc num-buffers=3000 ! audioconvert ! opusenc ! webmmux ! filesink location="$TMP/tone.webm"
LOFI_AUDIO_SINK=fakesink gjs -m "$XDG_DATA_HOME/ubuntu-utils/app/lofi-player.js" --uri "file://$TMP/tone.webm" >/dev/null 2>&1 &
pausa 2
ev "$BLOCK._title.visible === true && $BLOCK._title.text === 'tone.webm' && $BLOCK._playBtn.icon_name === 'media-playback-pause-symbolic'" "bloco acompanha o player tocando"
ev "$BLOCK._tileTitle.text === 'tone.webm'" "tile do menu rápido acompanha o player"
ev "$BLOCK._animKey === 'cat' && $BLOCK._frameId > 0 && $BLOCK._icon.gicon.get_file().get_basename().startsWith('cat-')" "tocando: gatinho dançando (padrão)"
ev "($SET0)('panel-icon', 'disc'), true" "troca para o disco"
pausa 0.3
ev "$BLOCK._animKey === 'disc' && !$BLOCK._frameId && !!$BLOCK._icon.get_transition('rotation-angle-z')" "disco girando, sem timer"
ev "($SET0)('panel-icon', 'ghost'), true" "troca para o fantasminha"
pausa 0.3
ev "$BLOCK._animKey === 'ghost' && $BLOCK._frameId > 0 && $BLOCK._icon.gicon.get_file().get_basename().startsWith('ghost-')" "fantasminha animando"
ev "($SET0)('panel-icon', 'random'), true" "modo aleatório"
pausa 0.3
ev "(() => { const b = $BLOCK; b._setAnimation(true, 'Música A'); const a = b._animKey; b._setAnimation(true, 'Música A'); const same = b._animKey === a; b._setAnimation(true, 'Música B'); return same && b._animKey !== a && b._animKey !== 'icon' && b._animKey !== 'stopped'; })()" "aleatório: mesma música mantém, música nova troca o ícone"
ev "($SET0)('panel-icon', 'cat'), true" "volta ao gatinho"
ev "$BLOCK._starBtn.visible === false" "sem estrela para arquivo local (não é do YouTube)"
ev "$BLOCK._track = { id: 'abcdefghijk', title: 'Mix X', channel: 'C', live: false }, $BLOCK._toggleStar(), true" "clica na estrela"
ev "JSON.parse(new TextDecoder().decode(GLib.file_get_contents(GLib.get_user_config_dir() + '/ubuntu-utils/lofi.json')[1])).favorites.some(f => f.id === 'abcdefghijk' && f.title === 'Mix X')" "estrela do bloco salva nos favoritos"
gdbus call --session -d org.mpris.MediaPlayer2.UbuntuUtilsLofi -o /org/mpris/MediaPlayer2 -m org.mpris.MediaPlayer2.Player.Stop >/dev/null
pausa 1
ev "$BLOCK._title.visible === false && !$BLOCK._frameId && $BLOCK._animKey === 'stopped'" "player fechado: bloco parado e animação desligada"
ev "($SET)('lofi-quick-toggle', false), true" "desliga"
pausa 0.5
ev "!$BLOCK && !Main.panel.statusArea.quickSettings.menu._grid.get_children().some(c => c.has_style_class_name?.('aesthetic-qs-tile'))" "bloco e tile removidos"
ev "($SET)('lofi-quick-toggle', true), true" "religa"
pausa 0.5
shell_call DisableExtension "$UUID"
pausa 0.5
ev "!$BLOCK" "disable remove o bloco"
