# Checagens da barra transparente (fonte: tests/smoke-shell.sh)
HAS="Main.panel.has_style_class_name('aesthetic-transparent')"
SET="(k, v) => $EXT.stateObj.getSettings().set_boolean(k, v)"

ev "$HAS === true" "barra transparente sem janelas"
ev "($SET)('panel-transparent', false), true" "desliga panel-transparent"
pausa 0.5
ev "$HAS === false" "barra volta ao normal com a chave desligada"
ev "($SET)('panel-transparent', true), true" "religa panel-transparent"
pausa 0.5
ev "$HAS === true" "barra transparente de novo"
shell_call DisableExtension "$UUID"
pausa 0.5
ev "$HAS === false" "disable remove a classe"
shell_call EnableExtension "$UUID"
pausa 0.5

# Janela falsa encostando na barra; fechar o overview precisa reavaliar.
FAKEWIN="{ is_on_primary_monitor: () => true, showing_on_its_workspace: () => true, is_hidden: () => false, \
get_window_type: () => 0, get_frame_rect: () => ({ y: 0 }) }"
ev "(() => { const ws = global.workspace_manager.get_active_workspace(); ws.list_windows = () => [$FAKEWIN]; \
Main.sessionMode.hasWindows = true; return true; })()" "stub de janela maximizada"
ev "Main.overview.show(), true" "abre overview"
pausa 1.5
ev "Main.overview.hide(), true" "fecha overview"
pausa 1.5
ev "$HAS === false" "barra escura depois de fechar o overview com janela"
