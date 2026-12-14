# Atualizar a extensão com o Shell rodando: o código novo entra sem sair da sessão (fonte: tests/smoke-shell.sh)
shell_call EnableExtension "$UUID" >/dev/null; pausa 1
ev "globalThis.__uuVersion === undefined" "antes: sem marcador de versão"
NEW=$TMP/ext-new; rm -rf "$NEW"; cp -r "$ROOT/extension/$UUID" "$NEW"
sed -i '1i globalThis.__uuVersion = "nova";' "$NEW/impl/main.js"
bash "$ROOT/extension/deploy.sh" "$NEW" "$EXT_DIR" --reload
pausa 1.5
ev "globalThis.__uuVersion === 'nova'" "código novo carregado sem reiniciar o Shell"
ev "!!Main.panel.statusArea['ubuntu-utils'] && !$EXT.error" "bloco continua na barra depois de recarregar"
ev "Main.extensionManager.lookup('$UUID').state === 1" "extensão ativa depois de recarregar"
ev "(Main.panel._rightBox.get_children().filter(c => c.get_child_at_index(0)?.has_style_class_name?.('aesthetic-block'))).length === 1" "sem bloco duplicado"
