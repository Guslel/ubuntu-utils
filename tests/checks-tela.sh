# Checagens da Tela flutuante na extensão (fonte: tests/smoke-shell.sh)
shell_call EnableExtension "$UUID"
pausa 1
S="$EXT.stateObj.getSettings()"
PARTS="$EXT.stateObj._impl._parts"
TELA="global.get_window_actors().map(a => a.meta_window).find(w => w.get_gtk_application_id() === 'io.github.ubuntu_utils.Tela')"

ev "!$PARTS.has('tela-enabled')" "desligada por padrão"
ev "$S.set_boolean('tela-enabled', true), true" "liga tela-enabled"
pausa 0.5
ev "$PARTS.has('tela-enabled')" "parte ligada"

# Janela GTK com o app id do player (sem WebKit: só a janela).
WIN='import Gtk from "gi://Gtk?version=4.0"; const app = new Gtk.Application({ application_id: "io.github.ubuntu_utils.Tela" });
app.connect("activate", () => new Gtk.Window({ application: app, default_width: 400, default_height: 225 }).present()); app.run([]);'
echo "$WIN" > "$TMP/tela-win.js"
WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland gjs -m "$TMP/tela-win.js" >"$TMP/tela-win.log" 2>&1 &
TELA_PID=$!
pausa 2.5
ev "!!$TELA" "janela da tela apareceu" || true
[[ -s $TMP/tela-win.log ]] && sed "s/^/# /" "$TMP/tela-win.log" | head -5
ev "$TELA.is_above()" "fica por cima"
ev "(() => { const w = $TELA, r = w.get_frame_rect(), a = w.get_work_area_for_monitor(Main.layoutManager.primaryIndex); return r.x + r.width > a.x + a.width - 100 && r.y + r.height > a.y + a.height - 100; })()" "abre no canto inferior direito"
ev "$S.set_boolean('tela-pinned', false), true" "desliga sempre por cima"
pausa 0.3
ev "!$TELA.is_above()" "deixa de ficar por cima"
ev "$S.set_boolean('tela-pinned', true), $S.set_boolean('tela-sticky', true), true" "religa e pede todos os espaços"
pausa 0.3
ev "$TELA.is_above() && $TELA.is_on_all_workspaces()" "por cima e em todos os espaços"
ev "$TELA.move_frame(true, 300, 200), true" "move a janela"
pausa 1.2
ev "(() => { const [x, y] = $S.get_value('tela-geometry').deepUnpack(); const r = $TELA.get_frame_rect(); return x === r.x && y === r.y && x > 0; })()" "lembra a posição"
kill $TELA_PID 2>/dev/null; pausa 1
WAYLAND_DISPLAY=wayland-0 GDK_BACKEND=wayland gjs -m "$TMP/tela-win.js" >/dev/null 2>&1 &
TELA_PID=$!
pausa 2.5
ev "(() => { const r = $TELA.get_frame_rect(); return r.x === 300 && r.y === 200; })()" "reabre onde estava"
ev "$S.set_boolean('tela-enabled', false), true" "desliga tela-enabled"
pausa 0.5
ev "!$PARTS.has('tela-enabled') && !$TELA.is_above()" "desligar solta a janela"
kill $TELA_PID 2>/dev/null || true
