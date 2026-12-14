# Ubuntu Aesthetic — design

Data: 2026-12-14

## Intenção

O Gustavo deixou o Ubuntu dele com um visual "aesthetic" usando duas extensões de terceiros (Blur my Shell e Transparent Top Bar) mais ajustes no Ubuntu Dock. Ele quer:

1. Uma extensão própria, a mais leve possível, que faça só o que ele usa, substituindo as duas de terceiros.
2. Um app com janela que aplique e desfaça tudo de uma vez, para levar o mesmo visual a outros Ubuntus.

## O visual (comportamento exato a reproduzir)

- **Barra de cima:** 100% transparente quando nenhuma janela encosta nela. Quando uma janela (maximizada, em tela cheia ou só arrastada até o topo) chega a ≤ 5 px lógicos da borda inferior da barra, ela volta ao fundo escuro padrão do tema. No overview fica transparente. Na tela de bloqueio e no login a extensão não roda (é só da sessão do usuário, `session-modes: ["user"]`); essas telas ficam com o visual padrão do GNOME. *(decisão do construtor: transparência no login exigiria sudo)* O texto e os ícones ganham uma sombra leve para continuarem legíveis sobre papéis de parede claros.
- **Overview (Win+A / Super):** o fundo atrás do overview mostra o papel de parede borrado (efeito de vidro), como o Blur my Shell fazia. O blur é aplicado uma vez quando o overview abre e não é recalculado a cada quadro.
- **Pastas de apps** (quando abre uma pasta na grade de apps): fundo do diálogo borrado do mesmo jeito.
- **Dock (Ubuntu Dock):** flutuante e centralizado embaixo, só do tamanho dos ícones; escondido, aparece ao passar o mouse na borda de baixo; fundo sempre 100% transparente, inclusive com app em tela cheia; ícones de até 40 px.

## Objetivos

- Extensão única, um `extension.js` + `stylesheet.css` + `metadata.json`, sem preferências próprias e sem dependências.
- Custo zero fora do overview: nenhum efeito rodando por quadro na área de trabalho normal.
- App GTK4 + libadwaita em GJS (já presente no Ubuntu, sem instalar nada), aberto pelo menu de apps.
- Uma pasta que se copia para outro Ubuntu e se instala com `./install.sh`, sem sudo.
- Desfazer volta exatamente ao estado de antes de aplicar.

## Não-objetivos

- Não ter tela de ajuste fino (opacidade, intensidade do blur etc.): os valores são fixos no código.
- Não suportar outras distros, Dash to Panel ou o Dash to Dock da loja de extensões além das chaves que ele compartilha com o Ubuntu Dock.
- Não empacotar como .deb, Flatpak ou Snap.
- Não desinstalar Blur my Shell nem Transparent Top Bar; só desativar.

## Anti-objetivos (falha mesmo funcionando)

- Pesar no desempenho (blur dinâmico por quadro, polling em loop).
- Deixar a máquina num estado que não dá pra desfazer pelo app.
- Precisar de sudo ou de pacote extra.

## Restrições

- GNOME Shell 50 (Ubuntu 26.04), Wayland. `shell-version` da extensão: ["48", "49", "50", "51"].
- No Wayland, uma extensão instalada pela primeira vez só é carregada depois de sair e entrar na sessão. O app precisa detectar isso e avisar na janela.
- Extensões de GNOME 45+ usam módulos ES (`import ... from 'gi://...'`).

## Abordagens consideradas

1. **GJS + GTK4/libadwaita (escolhida).** GJS vem em todo Ubuntu porque o GNOME Shell depende dele; mesma linguagem da extensão; app de ~150 linhas; ~40 MB só com a janela aberta.
2. **Python + GTK4.** Peso equivalente; Python-GI não é garantido em instalação mínima.
3. **Compilado (C/Rust).** Binário menor, mas exige toolchain e build por arquitetura; ganho irrelevante para um app que fica fechado quase sempre.

O Gustavo escolheu a 1.

## Como funciona

### Extensão `aesthetic@ubuntu-aesthetic`

- **Barra de cima:** mesma lógica do Transparent Top Bar (zhanghai): escuta `child-added`/`child-removed` do `global.window_group`, `notify::allocation` e `notify::visible` de cada janela, `showing`/`hiding` do overview e `updated` do `sessionMode`, além da troca de workspace. Ao receber o evento, decide se alguma janela do workspace ativo no monitor primário está a ≤ 5 px da barra e liga/desliga a classe `aesthetic-transparent` em `Main.panel`. O CSS da classe deixa o fundo `transparent`, tira o `box-shadow` e adiciona sombra no texto/ícones. Para não recalcular dezenas de vezes por segundo enquanto se arrasta uma janela, o recálculo é agrupado com um `GLib.idle_add` (no máximo um por ciclo).
- **Blur do overview:** dentro de `Main.layoutManager.overviewGroup`, abaixo do conteúdo do overview, um `Meta.BackgroundActor` do monitor (via `Background.BackgroundManager`, como o próprio GNOME faz) recebe um `Shell.BlurEffect` com `mode: ACTOR` (blur do próprio papel de parede, não do que está atrás → é estático e barato). Um por monitor; recriado quando os monitores mudam (`monitors-changed`). Valores: radius (sigma) 30, brightness 0.6.
- **Pastas de apps:** quando um `AppFolderDialog` é aberto, o fundo dele recebe o mesmo tipo de blur de papel de parede. Se isso exigir mexer em código interno frágil do GNOME, essa parte pode ser simplificada para um fundo escurecido translúcido; a decisão fica com quem constrói, mas tem que avisar.
- `disable()` remove todos os sinais, atores, efeitos e a classe CSS, deixando o Shell como estava.

### App "Ubuntu Aesthetic"

Janela pequena libadwaita (uns 420×360) com:

```
┌───────────────────────────────────┐
│ Ubuntu Aesthetic                  │
├───────────────────────────────────┤
│ Visual aesthetic           [ ●  ] │ ← chave principal
│ ───────────────────────────────── │
│ Barra de cima transparente [ ●  ] │
│ Blur no overview e pastas  [ ●  ] │
│ Dock central, oculto e transp. [●]│
│                                   │
│ ⚠ Saia e entre na sessão para     │ ← só aparece quando preciso
│   terminar de aplicar.            │
└───────────────────────────────────┘
```

- A chave principal liga/desliga as três de uma vez. As três de baixo permitem escolher partes.
- "Barra de cima" e "Blur" são a mesma extensão: com qualquer uma ligada a extensão fica ativa. Para ligar só uma das duas, a extensão lê duas chaves de GSettings próprias (`panel-transparent`, `overview-blur`) num schema incluído na extensão (`schemas/org.gnome.shell.extensions.aesthetic.gschema.xml`, compilado com `glib-compile-schemas` no install). Mudanças nessas chaves valem na hora, sem relogar.
- **Modelo de estado (por parte)** *(decisão do construtor)*: cada uma das três partes (barra, blur, dock) liga e desliga sozinha e tem seu próprio backup em `~/.config/ubuntu-aesthetic/backup.json` (um objeto por parte). A chave principal só liga/desliga as três partes juntas; não há botões "Aplicar"/"Desfazer" separados.
- **Ligar uma parte:**
  1. Se essa parte ainda não tem backup, salva o estado atual dela antes de mudar qualquer coisa: barra → se `transparent-top-bar@zhanghai.me` estava ativa; blur → se `blur-my-shell@aunetx` estava ativa; dock → o valor atual de cada chave do dock listada abaixo.
  2. Barra ou blur: copia a extensão para `~/.local/share/gnome-shell/extensions/aesthetic@ubuntu-aesthetic/` (se não estiver lá ou a versão for diferente), compila o schema, liga a chave `panel-transparent` ou `overview-blur` e ativa a extensão (`gnome-extensions enable`; se o Shell ainda não a conhece, adiciona o UUID em `org.gnome.shell enabled-extensions` e mostra o aviso de relogar).
  3. Barra desativa só o Transparent Top Bar; blur desativa só o Blur my Shell. Cada um só desliga a extensão de terceiros que faz a mesma coisa.
  4. Dock, pelo schema `org.gnome.shell.extensions.dash-to-dock`: `dock-position 'BOTTOM'`, `extend-height false`, `dock-fixed false`, `autohide true`, `intellihide false`, `transparency-mode 'FIXED'`, `background-opacity 0.0`, `customize-alphas true`, `min-alpha 0.0`, `max-alpha 0.0`, `dash-max-icon-size 40`, `show-delay 0.1`, `hide-delay 0.2`.
- **Desligar uma parte:** restaura o backup dessa parte (reativa a extensão de terceiros correspondente se estava ativa; dock → volta cada chave ao valor salvo) e apaga o backup dela. Barra/blur desligam a chave correspondente; quando as duas ficam desligadas, a extensão é desativada. Sem backup daquela parte: dock → `gsettings reset` das chaves; barra/blur → só desliga a chave/extensão, sem tocar em extensões de terceiros.
- **Estado ao abrir:** as chaves da janela refletem o estado real (extensão ativa e qual chave dela ligada; chaves do dock com os valores do visual), não o arquivo de backup. Por isso nesta máquina, que já tem o dock assim, a chave do dock abre ligada sem backup; desligá-la faz `reset` para o padrão do Ubuntu.
- As mudanças são feitas pela API `Gio.Settings` e `Gio.Subprocess` (`gnome-extensions`), sem shell.
- Se o schema do Ubuntu Dock não existir (outra distro, dock removido), a chave do dock aparece desabilitada com o texto "Ubuntu Dock não encontrado".

### Instalação

Pasta do projeto:

```
ubuntu-aesthetic/
  install.sh          # instala app + extensão para o usuário atual
  uninstall.sh        # desfaz o visual (se aplicado) e remove tudo
  app/ubuntu-aesthetic.js
  app/ubuntu-aesthetic.desktop
  app/icon.svg
  extension/aesthetic@ubuntu-aesthetic/{extension.js,stylesheet.css,metadata.json,schemas/...}
  docs/design.md
```

`install.sh` copia o app para `~/.local/share/ubuntu-aesthetic/`, o `.desktop` para `~/.local/share/applications/` e o ícone para `~/.local/share/icons/hicolor/scalable/apps/`. Não aplica o visual: isso é feito pelo app. Para levar a outro PC: copiar a pasta (pendrive, git, zip) e rodar `./install.sh`.

### Migração nesta máquina

Hoje esta máquina usa Blur my Shell (só overview + pastas) e Transparent Top Bar. Ao ligar barra e blur pelo app, as duas são desativadas e substituídas pela extensão própria; desligar barra/blur as reativa (o backup lembra que estavam ativas). O dock já está no visual, então a chave do dock abre ligada e desligá-la volta o dock ao padrão do Ubuntu. O README explica isso.

## Deixado para quem constrói

- Nome exato das classes CSS, organização interna do código, ícone do app.
- Como detectar "o Shell ainda não carregou a extensão" (ex.: `gnome-extensions info` retornando erro) para decidir quando mostrar o aviso de relogar.
- Simplificar o blur das pastas, se for frágil (ver acima), avisando.
