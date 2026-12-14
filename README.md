# Ubuntu Aesthetic

Deixa o Ubuntu (GNOME 48–51) com:

- **Barra de cima transparente**, que volta ao escuro quando uma janela encosta nela (maximizada ou em tela cheia).
- **Blur no overview** (Super / Win+A) e fundo translúcido nas pastas de apps. O blur é estático: só existe com o overview aberto.
- **Dock central**, escondido (aparece ao passar o mouse embaixo) e 100% transparente.

Tudo por um app com janela, sem sudo e sem instalar pacotes.

## Instalar

```bash
./install.sh
```

Depois abra **Ubuntu Aesthetic** no menu de apps e ligue as chaves.

**Primeira vez numa máquina:** o GNOME só carrega uma extensão nova depois de sair e entrar na sessão. O app avisa quando for preciso. O dock muda na hora.

## Levar para outro Ubuntu

Copie esta pasta (pendrive, zip, git) e rode `./install.sh` lá.

## Como as chaves funcionam

Cada chave liga ou desliga uma parte e guarda como ela estava antes, em `~/.config/ubuntu-aesthetic/backup.json`. Desligar volta exatamente ao estado anterior:

- **Barra:** se o Transparent Top Bar estava ativo, ele é desativado ao ligar e reativado ao desligar.
- **Blur:** a mesma coisa com o Blur my Shell.
- **Dock:** volta cada configuração ao valor que tinha. Se o dock já estava assim antes de usar o app, a chave abre ligada, e desligá-la volta o dock ao padrão do Ubuntu.

A tela de bloqueio e o login ficam com o visual padrão do GNOME.

## Desinstalar

```bash
./uninstall.sh
```

Desfaz o visual e remove o app, a extensão e o backup.

## Desenvolvimento

```bash
gjs -m tests/test-core.js                                        # lógica do app
bash tests/test-install.sh                                       # instalar/desinstalar
bash tests/smoke-shell.sh tests/checks-panel.sh tests/checks-blur.sh   # extensão num GNOME Shell headless
```
