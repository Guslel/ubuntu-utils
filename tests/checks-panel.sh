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
