# Ubuntu Utils

Deixa o Ubuntu (GNOME 48–51) com:

- **Barra de cima transparente**, que volta ao escuro quando uma janela encosta nela (maximizada ou em tela cheia).
- **Blur no overview** (Super / Win+A) e fundo translúcido nas pastas de apps. O blur é estático: só existe com o overview aberto.
- **Dock central**, escondido (aparece ao passar o mouse embaixo) e 100% transparente.
- **Lofi do YouTube só em áudio**, sem navegador: mixes por categoria, rádios ao vivo (opcional), favoritos, bloco na barra de cima, controles de mídia do Ubuntu e volume só da música.
- **Tema Lofi Noite para o terminal** (Ptyxis), com as cores do lofi e 15% de transparência. Só vira o tema ativo se o terminal ainda estiver no padrão do Ubuntu; senão, escolha em ☰ → Preferências → Perfil → Paleta.

Tudo por um app com janela, sem sudo e sem instalar pacotes.

## Instalar

Num Ubuntu com GNOME 48 ou mais novo (Ubuntu 25.04+, incluindo o 26.04), abra o Terminal e cole:

```bash
cd /tmp && wget -qO- https://github.com/Guslel/ubuntu-utils/releases/latest/download/ubuntu-utils.tar.gz | tar xz && ./ubuntu-utils/install.sh
```

Depois abra **Ubuntu Utils** no menu de apps e ligue as chaves. Não precisa de sudo.

**Primeira vez numa máquina:** saia e entre na sessão uma vez. Atualizações depois disso entram na hora, sem sair. Depois disso o bloco **Ubuntu Utils** (play, categorias, favoritos e visual) já aparece na barra de cima, mesmo sem abrir o app. O visual fica desligado até você ligar no app.

Para atualizar, rode o mesmo comando de novo. Pelo código-fonte: `git clone https://github.com/Guslel/ubuntu-utils && ./ubuntu-utils/install.sh`.

## Como as chaves funcionam

Cada chave liga ou desliga uma parte e guarda como ela estava antes, em `~/.config/ubuntu-utils/backup.json`. Desligar volta exatamente ao estado anterior:

- **Barra:** se o Transparent Top Bar estava ativo, ele é desativado ao ligar e reativado ao desligar.
- **Blur:** a mesma coisa com o Blur my Shell.
- **Dock:** volta cada configuração ao valor que tinha. Se o dock já estava assim antes de usar o app, a chave abre ligada, e desligá-la volta o dock ao padrão do Ubuntu.

A tela de bloqueio e o login ficam com o visual padrão do GNOME.

## Lofi

- Abra a página **Lofi** no app. Na primeira vez ele baixa o `yt-dlp` (cerca de 3 MB) para `~/.local/share/ubuntu-utils/bin/`.
- **Mixes** (mais de 1 hora) funcionam sem instalar nada: o áudio toca pelo GStreamer do Ubuntu.
- **Rádios ao vivo** precisam do pacote `gstreamer1.0-libav`. O botão **Ativar** instala, pedindo sua senha uma vez.
- A música continua com o app fechado e aparece nos controles de mídia (painel do relógio e tela de bloqueio). O processo do player só existe enquanto há música: ao parar, ou depois de 30 minutos pausado, ele se encerra.
- **Bloco na barra de cima** (liga na página Lofi): player, categorias, favoritos e as chaves do visual num clique.
- **Remover o Lofi** no fim da página Lofi apaga o yt-dlp e o cache (favoritos ficam). Para voltar, use **Baixar e ativar**.
- **Volume só da música** no app, no menu rápido e em Configurações → Som → Níveis de volume.
- Se o YouTube mudar e algo parar de tocar, o player atualiza o `yt-dlp` sozinho. Também dá para atualizar na página **Sobre**.

## Desinstalar

```bash
./uninstall.sh
```

Desfaz o visual e remove o app, a extensão e o backup.

## Desenvolvimento

```bash
gjs -m tests/test-core.js                                        # lógica do app
gjs -m tests/test-lofi.js                                        # catálogo do lofi
bash tests/test-player.sh                                        # player (MPRIS)
bash tests/test-player-failures.sh                               # player: falhas e corridas
bash tests/test-install.sh                                       # instalar/desinstalar
bash tests/smoke-shell.sh tests/checks-panel.sh tests/checks-blur.sh tests/checks-lofi.sh   # extensão num GNOME Shell headless
```
