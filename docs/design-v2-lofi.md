# Ubuntu Style v2 — Lofi e visual profissional

Data: 2026-12-14. Complementa `docs/design.md` (v1 continua valendo).

## Intenção

O Gustavo ouve lofi no YouTube o dia todo. Ele quer tocar direto do Ubuntu, sem navegador, com um botão no menu rápido do GNOME, sem pesar, e que funcione num Ubuntu novo. Junto, o app Ubuntu Style deve parecer um app profissional e completo.

## Objetivos

- Tocar lofi do YouTube **só em áudio**, num processo próprio que só existe enquanto há música (tocando ou pausada).
- A música **continua com o app fechado**; aparece nos **controles de mídia do Ubuntu** (painel do relógio, tela de bloqueio) com tocar/pausar/próxima.
- **Volume só da música**, independente do volume do sistema (também aparece em Configurações → Som → Níveis de volume como "Ubuntu Style Lofi").
- **Mixes longos funcionam sem instalar nada e sem senha** (GStreamer do Ubuntu toca Opus).
- **Rádios ao vivo opcionais**: botão "Ativar rádios ao vivo" instala `gstreamer1.0-libav` uma vez (`pkexec`, pede senha).
- Botão **Lofi** no menu rápido (liga/desliga pelo app).
- App redesenhado com barra lateral (Visual, Lofi, Sobre).

## Não-objetivos

Vídeo, anúncios, login no YouTube, playlists da conta, download/offline, equalizador.

## Anti-objetivos

- Rodar qualquer coisa em segundo plano sem música tocando.
- Tocar áudio dentro do processo do GNOME Shell (um travamento derrubaria a sessão).
- Exigir sudo para o uso básico.

## Abordagens consideradas (player)

1. **GStreamer num processo GJS separado + MPRIS (escolhida).** Já vem no Ubuntu; controle padrão pelo D-Bus, que o GNOME já entende.
2. **mpv.** Mais simples de tocar, mas exige `apt install` (sudo) em todo PC.
3. **Tocar dentro da extensão.** Sem processo extra, mas arrisca a sessão inteira; descartado.

Fonte das músicas: o Gustavo escolheu **mixes longos sem instalar nada + rádios ao vivo opcionais** (opção 3).

## Como funciona

### Player `app/lofi-player.js`

- Processo GJS iniciado sob demanda pelo app ou pela extensão: `gjs -m lofi-player.js [--play <id> | --category <nome>]`. Se já está rodando (nome no D-Bus), quem chamou só manda o comando pelo D-Bus.
- Publica `org.mpris.MediaPlayer2.UbuntuStyleLofi` com as interfaces MPRIS `org.mpris.MediaPlayer2` e `.Player`: `PlayPause`, `Play`, `Pause`, `Next`, `Previous`, `Stop`, `OpenUri`, propriedades `PlaybackStatus`, `Metadata` (`xesam:title`, `xesam:artist` = canal, `mpris:artUrl` = miniatura), `Volume`, `CanGoNext` etc. Isso dá os controles de mídia do GNOME de graça.
- Toca com `playbin3`; volume só dele pela propriedade `volume` do playbin, salvo nas preferências. Nome da aplicação no áudio: "Ubuntu Style Lofi".
- Fila: categoria escolhida embaralhada; no fim de um mix (`EOS`), toca o próximo. Lives não terminam.
- Resolve o áudio com `yt-dlp -f "bestaudio[acodec=opus]" -g <id>` (mixes) ou `yt-dlp -f "bestaudio/best" -g <id>` (lives). Se falhar, roda `yt-dlp -U` uma vez e tenta de novo; se falhar de novo, pula para o próximo e avisa.
- `Stop` encerra o processo. Pausado por mais de 30 minutos também encerra.

### yt-dlp

- Baixado pelo app para `~/.local/share/ubuntu-aesthetic/bin/yt-dlp`, o binário oficial (zipapp em Python) do GitHub releases. Roda com o `python3` do Ubuntu.
- Primeiro uso da página Lofi: baixa (com progresso). Atualização: automática quando falha; botão "Atualizar" na página Sobre.

### Catálogo

- Categorias fixas: **Lofi hip hop, Jazz lofi, Chillhop, Synthwave, Para dormir**. Cada uma tem uma busca (ex.: `lofi hip hop mix`).
- Mixes: `yt-dlp --flat-playlist -J "ytsearch25:<busca>"`, filtrando duração ≥ 1 h. Guarda id, título, canal, duração, miniatura.
- Lives (só com o decodificador ativado): busca com filtro de "ao vivo" do YouTube (`/results?search_query=<busca>&sp=EgJAAQ%3D%3D`), entradas com `live_status == is_live`.
- Cache em `~/.cache/ubuntu-aesthetic/lofi-catalog.json`, atualizado uma vez por dia, ao abrir a página Lofi ou ao dar play (o que vier primeiro). Sem internet: usa o cache e avisa.
- **Favoritos**: colar qualquer link do YouTube (vídeo ou live). Guardados em `~/.config/ubuntu-aesthetic/lofi.json` junto com a última categoria/faixa e o volume.

### Rádios ao vivo

- Detecta o decodificador com `Gst.ElementFactory.find('avdec_aac')`.
- Sem ele: linha "Rádios ao vivo — precisa instalar um componente (20 MB)" com botão **Ativar**, que roda `pkexec apt-get install -y gstreamer1.0-libav`. Com ele: aparece a seção de lives na página.

### Botão no menu rápido (extensão)

- Nova chave do schema: `lofi-quick-toggle` (bool, padrão false). Nova parte da extensão: `QuickMenuToggle` "Lofi" com o título da faixa como subtítulo.
- Clique: tocar/pausar (se o player não está rodando, inicia com a última categoria). Seta: menu com a faixa atual, controle de volume da música, favoritos, as 5 primeiras da categoria e "Abrir Ubuntu Style".
- Lê o estado pelo D-Bus (`PropertiesChanged` do MPRIS), sem polling.

### App redesenhado

```
┌──────────────┬──────────────────────────────────────────┐
│ Ubuntu Style │  Lofi                                    │
├──────────────┤  ┌────────────────────────────────────┐  │
│ 🎨 Visual    │  │ [capa]  lofi hip hop mix – 3 hours │  │
│ ♫ Lofi       │  │         Lofi Girl                  │  │
│ ℹ Sobre      │  │         ⏮  ⏯  ⏭    🔊 ━━━●━━       │  │
│              │  └────────────────────────────────────┘  │
│              │  [Lofi hip hop] [Jazz] [Chillhop] [...]  │
│              │  ── Mixes ─────────────────────────────  │
│              │  ▶ lofi hip hop mix – beats to…  3:01:12 │
│              │  ▶ chill lofi for studying       1:58:40 │
│              │  ── Ao vivo ───────────────── [Ativar]   │
│              │  ── Favoritos ─────────── [+ Colar link] │
│              │  Botão no menu rápido            [ ● ]   │
└──────────────┴──────────────────────────────────────────┘
```

- `Adw.NavigationSplitView` com barra lateral; vira navegação em pilha em janela estreita (`Adw.Breakpoint`). Tamanho padrão 820×580.
- **Visual:** ilustração em SVG de uma área de trabalho mostrando barra transparente, overview com blur e dock central; chave principal e as três partes (como na v1); aviso de relogar.
- **Lofi:** cartão "Tocando agora" (miniatura, título, canal, anterior/tocar/próxima, volume); categorias; lista de mixes com duração; seção ao vivo; favoritos; chave do menu rápido.
- **Sobre:** versão, versão do yt-dlp + "Atualizar", link para a pasta do projeto e "Desinstalar" (com confirmação).
- Erros como toasts (`Adw.ToastOverlay`): sem internet, falha do YouTube, instalação cancelada.
- Ícones simbólicos do tema; segue claro/escuro do sistema.

## Decisões do construtor (feitas por mim, revisáveis)

- Categorias e buscas acima; duração mínima de 1 h; 25 resultados por busca.
- Encerrar o player após 30 min pausado.
- Catálogo diário; miniaturas baixadas para o cache só quando exibidas; o `mpris:artUrl` aponta para o arquivo em cache (`file://`).
- A extensão inicia o player pelo caminho instalado `~/.local/share/ubuntu-aesthetic/app/lofi-player.js`; sem o app instalado, o botão Lofi fica escondido.
- `pkexec apt-get` para o decodificador (padrão do Ubuntu para pedir senha numa janela).

## Deixado para quem constrói

Organização interna dos arquivos, estilo da ilustração, textos secundários.
