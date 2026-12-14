# Checagens do blur do overview (fonte: tests/smoke-shell.sh)
OG="Main.layoutManager.overviewGroup"
SET="(k, v) => $EXT.stateObj.getSettings().set_boolean(k, v)"
NBLUR="$OG.get_children().filter(a => a.name?.startsWith('aesthetic-blur-')).length"
NMON="Main.layoutManager.monitors.length"
ACTOR_MODE="(() => { const a = $OG.get_children().find(a => a.name === 'aesthetic-blur-0'); \
const e = a?.get_effects().find(e => e instanceof imports.gi.Shell.BlurEffect); \
return !!e && e.mode === imports.gi.Shell.BlurMode.ACTOR; })()"
STRAY="(() => { const walk = a => a === $OG ? 0 : \
(a.get_effects().some(e => e instanceof imports.gi.Shell.BlurEffect) ? 1 : 0) + \
a.get_children().reduce((s, c) => s + walk(c), 0); return walk(global.stage); })()"

ev "$NBLUR === $NMON" "um ator de blur por monitor"
ev "$ACTOR_MODE" "blur em modo ACTOR (estático)"
ev "$STRAY === 0" "nenhum blur fora do overview"
ev "$OG.has_style_class_name('aesthetic-blur')" "classe das pastas aplicada"
ev "($SET)('overview-blur', false), true" "desliga overview-blur"
pausa 0.5
ev "$NBLUR === 0 && !$OG.has_style_class_name('aesthetic-blur')" "sem blur com a chave desligada"
ev "($SET)('overview-blur', true), true" "religa overview-blur"
pausa 0.5
ev "$NBLUR === $NMON" "blur de volta"
ev "Main.layoutManager.emit('monitors-changed'), true" "simula troca de monitores"
pausa 0.5
ev "$NBLUR === $NMON" "um blur por monitor após troca"
ev "Main.overview.show(), true" "abre overview"
pausa 1.5
shell_call DisableExtension "$UUID"
pausa 0.5
ev "$NBLUR === 0" "disable com overview aberto não deixa blur"
ev "Main.overview.hide(), true" "fecha overview"
pausa 1
shell_call EnableExtension "$UUID"
pausa 0.5
