# Ubuntu Aesthetic Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Extensão GNOME própria (barra de cima transparente dinâmica + blur estático do overview/pastas) e um app GTK4 em GJS que liga/desliga cada parte do visual (incluindo o dock), instalável em outros Ubuntus com `./install.sh`.

**Architecture:** A extensão `aesthetic@ubuntu-aesthetic` tem dois módulos internos (painel e blur), cada um ligado/desligado ao vivo por uma chave GSettings do próprio schema. O app separa lógica (`app/core.js`: backup por parte, aplicar/restaurar, ler estado, tudo com backends injetáveis) da janela (`app/ubuntu-aesthetic.js`). Testes de lógica rodam com `gjs -m` usando backends falsos; a extensão é testada num GNOME Shell headless isolado.

**Tech Stack:** GJS 1.88 (módulos ES), GNOME Shell 50, GTK 4 + libadwaita 1 (`gi://Gtk?version=4.0`, `gi://Adw?version=1`), Gio.Settings, bash.

**Spec:** `docs/design.md`

## Global Constraints

- UUID da extensão: `aesthetic@ubuntu-aesthetic`; `shell-version`: `["48", "49", "50", "51"]`; `session-modes`: `["user"]`.
- Schema da extensão: id `org.gnome.shell.extensions.aesthetic`, path `/org/gnome/shell/extensions/aesthetic/`, chaves booleanas `panel-transparent` (default true) e `overview-blur` (default true).
- Blur: `Shell.BlurEffect` em modo `ACTOR` (nunca `BACKGROUND`), radius 30, brightness 0.6. Zero efeitos por quadro fora do overview.
- Barra: classe CSS `aesthetic-transparent` em `Main.panel`; janela a ≤ 5 px lógicos (× scale factor) da borda inferior da barra → barra escura; recálculo agrupado com `GLib.idle_add` (no máximo um pendente).
- Dock (schema `org.gnome.shell.extensions.dash-to-dock`), valores do visual: `dock-position 'BOTTOM'`, `extend-height false`, `dock-fixed false`, `autohide true`, `intellihide false`, `transparency-mode 'FIXED'`, `background-opacity 0.0`, `customize-alphas true`, `min-alpha 0.0`, `max-alpha 0.0`, `dash-max-icon-size 40`, `show-delay 0.1`, `hide-delay 0.2`.
- Extensões de terceiros: barra ↔ `transparent-top-bar@zhanghai.me`; blur ↔ `blur-my-shell@aunetx`. Só desativar/reativar, nunca desinstalar.
- Backup: `~/.config/ubuntu-aesthetic/backup.json`, um objeto por parte (`panel`, `blur`, `dock`).
- Sem sudo, sem pacotes extras, sem executar via shell no app (usar `Gio.Subprocess` com argv).
- Textos da interface em português, exatamente: título "Ubuntu Aesthetic"; chaves "Visual aesthetic", "Barra de cima transparente", "Blur no overview e pastas", "Dock central, oculto e transparente"; aviso "Saia e entre na sessão para terminar de aplicar."; dock ausente "Ubuntu Dock não encontrado".

## Review Focus

- Extensão instalada pela primeira vez ainda não carregada pelo Shell (Wayland): o app deve adicionar o UUID a `enabled-extensions` e mostrar o aviso de relogar, sem erro. → teste `enableExtension sem shell conhecer` (Task 3).
- `backup.json` ausente, vazio ou corrompido: desligar uma parte não pode quebrar; trata como "sem backup". → teste `backup corrompido` (Task 3).
- Ubuntu Dock ausente (schema inexistente): ler/aplicar dock não pode lançar exceção; parte fica indisponível. → teste `dock sem schema` (Task 3).
- Ligar e desligar a mesma parte duas vezes seguidas: o segundo "ligar" não pode sobrescrever o backup original com os valores do visual. → teste `ligar duas vezes preserva backup` (Task 3).
- Monitores mudando (conectar/desconectar HDMI) com o overview: blur recriado sem atores órfãos; `disable()` com overview aberto não deixa nada para trás. → verificação no smoke headless (Task 2).

---

### Task 1: Repositório + extensão com barra transparente dinâmica

**Files:**
- Create: `extension/aesthetic@ubuntu-aesthetic/metadata.json`
- Create: `extension/aesthetic@ubuntu-aesthetic/extension.js`
- Create: `extension/aesthetic@ubuntu-aesthetic/panel.js`
- Create: `extension/aesthetic@ubuntu-aesthetic/stylesheet.css`
- Create: `extension/aesthetic@ubuntu-aesthetic/schemas/org.gnome.shell.extensions.aesthetic.gschema.xml`
- Create: `tests/smoke-shell.sh`
- Create: `.gitignore` (ignora `schemas/gschemas.compiled`)

**Interfaces:**
- Produces: `class PanelTransparency { constructor(); enable(); disable() }` em `panel.js`; `extension.js` exporta a classe default `AestheticExtension` que liga/desliga `PanelTransparency` conforme `panel-transparent` (escuta `changed::panel-transparent`).
- Produces: `tests/smoke-shell.sh <comando-gdbus...>`: sobe `dbus-run-session -- env GSETTINGS_BACKEND=memory XDG_DATA_HOME=<tmp> gnome-shell --headless --wayland --virtual-monitor 1920x1080 --unsafe-mode`, instala a extensão em `<tmp>/gnome-shell/extensions/`, compila o schema, chama `org.gnome.Shell.Extensions.EnableExtension`, executa as checagens passadas via `org.gnome.Shell.Eval` e falha se o stderr do shell tiver `JS ERROR` ou a extensão terminar em estado de erro. Nunca toca no dconf real.

- [ ] **Step 1:** `git init` em `~/ubuntu-aesthetic`, commit do `docs/`.
- [ ] **Step 2: Escrever o smoke test da barra** em `tests/smoke-shell.sh`, com checagens via `Eval`:
  - sem janelas: `Main.panel.has_style_class_name('aesthetic-transparent') === true`
  - após `gsettings set ... panel-transparent false` (no backend em memória, via Eval com `Gio.Settings`): `=== false`
  - após voltar para true: `=== true`
  - após `DisableExtension`: classe ausente
- [ ] **Step 3:** Rodar `bash tests/smoke-shell.sh` → FALHA (extensão não existe).
- [ ] **Step 4: Implementar** metadata, schema, `stylesheet.css` (fundo `transparent`, `box-shadow: none`, sombra em `.panel-button` e ícones como no Transparent Top Bar), `panel.js` (lógica do design: sinais de overview, sessionMode, window_group, allocation/visible de cada janela, `active-workspace-changed`; recálculo via `GLib.idle_add` com fonte única) e `extension.js`.
- [ ] **Step 5:** Rodar o smoke → PASSA, sem `JS ERROR`.
- [ ] **Step 6:** Commit `feat: extensão com barra de cima transparente dinâmica`.

### Task 2: Blur estático do overview e das pastas

**Files:**
- Create: `extension/aesthetic@ubuntu-aesthetic/blur.js`
- Modify: `extension/aesthetic@ubuntu-aesthetic/extension.js` (liga/desliga `OverviewBlur` por `overview-blur`)
- Modify: `tests/smoke-shell.sh` (novas checagens)

**Interfaces:**
- Produces: `class OverviewBlur { constructor(); enable(); disable() }` em `blur.js`.
- Comportamento: um `Meta.BackgroundActor` por monitor (via `imports`/`resource:///org/gnome/shell/ui/background.js` `BackgroundManager`) inserido no fundo de `Main.layoutManager.overviewGroup`, com `Shell.BlurEffect({ mode: Shell.BlurMode.ACTOR, radius: 30, brightness: 0.6 })`; recriado em `Main.layoutManager` `monitors-changed`. Pastas: ao abrir `AppFolderDialog`, mesmo tipo de ator borrado atrás do diálogo; se depender de internals frágeis, trocar por fundo translúcido escuro e anotar no commit e no README.

- [ ] **Step 1: Escrever checagens** no smoke:
  - `overview-blur` true → `Main.layoutManager.overviewGroup` tem filho com nome `aesthetic-blur-0` contendo um efeito `Shell.BlurEffect` em modo ACTOR
  - nenhum `Shell.BlurEffect` em `Main.layoutManager.uiGroup` fora do `overviewGroup` (zero custo fora do overview)
  - `overview-blur` false → nenhum filho `aesthetic-blur-*`
  - `Main.overview.show()`, espera, `DisableExtension` com overview aberto → nenhum `aesthetic-blur-*` restante
  - simular troca de monitor via `Main.layoutManager.emit('monitors-changed')` → exatamente um `aesthetic-blur-N` por monitor
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3: Implementar** `blur.js` e a ligação em `extension.js`.
- [ ] **Step 4:** Rodar → PASSA, sem `JS ERROR`.
- [ ] **Step 5:** Commit `feat: blur estático no overview e pastas`.

### Task 3: Lógica do app (`core.js`) com backup por parte

**Files:**
- Create: `app/core.js`
- Create: `tests/test-core.js`

**Interfaces:**
- Produces (exportados de `app/core.js`):
  - `const DOCK_VALUES` — objeto `{chave: GLib.Variant}` com os valores das Global Constraints.
  - `const THIRD_PARTY = { panel: 'transparent-top-bar@zhanghai.me', blur: 'blur-my-shell@aunetx' }`
  - `const UUID = 'aesthetic@ubuntu-aesthetic'`
  - `class Core { constructor({ settings, extensions, backupStore, extensionSource }) }` onde:
    - `settings`: `{ hasSchema(id): bool, get(id, key): GLib.Variant, set(id, key, variant), reset(id, key) }` (schema da extensão é acessado pelo mesmo objeto, id `org.gnome.shell.extensions.aesthetic`)
    - `extensions`: `{ isEnabled(uuid): bool, shellKnows(uuid): bool, enable(uuid), disable(uuid), addToEnabledList(uuid), install(sourceDir): void }`
    - `backupStore`: `{ load(): object, save(obj) }` (`load` retorna `{}` se ausente/corrompido)
  - Métodos de `Core`: `state(): { panel: bool, blur: bool, dock: bool|null }` (`null` = dock indisponível); `setPart(part: 'panel'|'blur'|'dock', on: bool): { needsRelogin: bool }`; `setAll(on: bool): { needsRelogin: bool }`.
  - `function realBackends(appDir): { settings, extensions, backupStore, extensionSource }` — implementações reais (Gio.Settings com `SettingsSchemaSource` incluindo `~/.local/share/gnome-shell/extensions/<UUID>/schemas`, `Gio.Subprocess` para `gnome-extensions`, `org.gnome.shell enabled-extensions` para `addToEnabledList`, JSON em `~/.config/ubuntu-aesthetic/backup.json`). `install` copia a extensão e roda `glib-compile-schemas`.

- [ ] **Step 1: Escrever testes** em `tests/test-core.js` (asserções simples com `throw`, saída `ok N - nome`), com backends falsos em memória:
  - `ligar dock salva backup e aplica DOCK_VALUES`: backup.dock contém os valores anteriores; todas as chaves = DOCK_VALUES.
  - `desligar dock restaura backup e apaga backup.dock`.
  - `desligar dock sem backup faz reset` de cada chave de DOCK_VALUES.
  - `ligar duas vezes preserva backup`: backup.dock continua com os valores originais.
  - `ligar panel desativa só transparent-top-bar`; blur-my-shell intocado; `panel-transparent` = true; extensão habilitada.
  - `desligar panel reativa transparent-top-bar se estava ativa`; com blur ainda ligado a extensão continua ativa; desligando blur também, a extensão é desativada.
  - `enableExtension sem shell conhecer`: `shellKnows` false → chama `addToEnabledList`, retorna `needsRelogin: true`.
  - `backup corrompido`: `load` retornando `{}` → desligar panel não lança e não reativa terceiros.
  - `dock sem schema`: `hasSchema` false → `state().dock === null`; `setPart('dock', true)` não lança e não escreve nada.
  - `state reflete real`: extensão ativa com só `overview-blur` true → `{panel:false, blur:true}`; dock com DOCK_VALUES → `dock:true`, um valor diferente → `dock:false`.
  - `setAll(false)` desliga as três partes.
- [ ] **Step 2:** `gjs -m tests/test-core.js` → FALHA (módulo ausente).
- [ ] **Step 3: Implementar** `app/core.js`.
- [ ] **Step 4:** `gjs -m tests/test-core.js` → todos `ok`, código de saída 0.
- [ ] **Step 5:** Commit `feat: lógica do app com backup por parte`.

### Task 4: Janela do app

**Files:**
- Create: `app/ubuntu-aesthetic.js` (executável, `#!/usr/bin/env -S gjs -m`)
- Create: `app/ubuntu-aesthetic.desktop`
- Create: `app/icon.svg`

**Interfaces:**
- Consumes: `Core`, `realBackends(appDir)` de `app/core.js`.
- Produces: app com id `io.github.ubuntu_aesthetic.App`; `Adw.ApplicationWindow` 420×360, `Adw.PreferencesGroup` com 4 `Adw.SwitchRow` (textos das Global Constraints), `Adw.Banner` com o aviso de relogar (revelado quando algum `setPart` retorna `needsRelogin`, ou quando a extensão está em `enabled-extensions` mas `shellKnows` é false). Ao abrir, as chaves refletem `core.state()`; se `dock === null`, a linha do dock fica insensível com subtítulo "Ubuntu Dock não encontrado". A chave principal fica ligada quando as três partes disponíveis estão ligadas, e chama `setAll`. Atualizar chaves sem disparar handlers em loop (bloquear sinal ou flag).

- [ ] **Step 1:** Implementar os três arquivos.
- [ ] **Step 2:** Verificar sintaxe/carga: `gjs -m app/ubuntu-aesthetic.js --version` não deve lançar (tratar `--version` imprimindo `ubuntu-aesthetic 1.0` e saindo antes de abrir a janela).
- [ ] **Step 3:** `desktop-file-validate app/ubuntu-aesthetic.desktop` → sem erros.
- [ ] **Step 4:** Commit `feat: janela do app`.

### Task 5: Instalação, desinstalação e README

**Files:**
- Create: `install.sh`, `uninstall.sh`, `README.md`

**Interfaces:**
- `install.sh`: copia `app/` e `extension/` para `~/.local/share/ubuntu-aesthetic/`, o `.desktop` (com `Exec` apontando para o caminho instalado) para `~/.local/share/applications/`, o ícone para `~/.local/share/icons/hicolor/scalable/apps/io.github.ubuntu_aesthetic.App.svg`. Não aplica o visual. Idempotente.
- `uninstall.sh`: roda o app em modo `--off` (adicionar à Task 4 o argumento `--off` → `core.setAll(false)` sem janela), remove extensão instalada, arquivos do app e `~/.config/ubuntu-aesthetic/`.
- README em português: instalar, levar para outro PC, relogar na primeira vez, comportamento das chaves nesta máquina (design, seção Migração), como desinstalar.

- [ ] **Step 1:** Escrever teste `tests/test-install.sh`: roda `install.sh` e `uninstall.sh` com `HOME=<tmp>` e `GSETTINGS_BACKEND=memory`; confere que os arquivos aparecem e somem e que nada fica em `<tmp>/.local/share/ubuntu-aesthetic`.
- [ ] **Step 2:** Rodar → FALHA.
- [ ] **Step 3:** Implementar scripts, `--off` e README.
- [ ] **Step 4:** Rodar `tests/test-install.sh` e `gjs -m tests/test-core.js` → PASSAM.
- [ ] **Step 5:** Commit `feat: instalação, desinstalação e README`.

### Task 6: Aplicar nesta máquina

- [ ] **Step 1:** `./install.sh` de verdade.
- [ ] **Step 2:** Abrir o app e ligar barra e blur (o dock já aparece ligado). Confirmar: `gnome-extensions info blur-my-shell@aunetx` e `transparent-top-bar@zhanghai.me` → desativadas; `aesthetic@ubuntu-aesthetic` em `enabled-extensions`; backup com `panel` e `blur` registrando que as de terceiros estavam ativas.
- [ ] **Step 3:** Pedir ao Gustavo para sair e entrar na sessão e mandar screenshot: barra transparente sem janelas, escura com janela maximizada, Win+A com blur, dock como antes. Conferir `journalctl --user -b | grep -i aesthetic` sem `JS ERROR`.
