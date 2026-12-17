// gjs -m tests/test-core.js
import GLib from 'gi://GLib';
import System from 'system';

import { Core, DOCK_VALUES, THIRD_PARTY, UUID, EXT_SCHEMA, DOCK_SCHEMA } from '../app/core.js';

const V = (t, v) => new GLib.Variant(t, v);

function fakes({ dock = true, shellKnows = true, backup = {}, enabled = [] } = {}) {
    const store = {
        [DOCK_SCHEMA]: dock ? {
            'dock-position': V('s', 'LEFT'), 'extend-height': V('b', true), 'dock-fixed': V('b', true),
            'autohide': V('b', false), 'intellihide': V('b', true), 'transparency-mode': V('s', 'DEFAULT'),
            'background-opacity': V('d', 0.8), 'customize-alphas': V('b', false), 'min-alpha': V('d', 0.2),
            'max-alpha': V('d', 0.8), 'dash-max-icon-size': V('i', 48), 'show-delay': V('d', 0.25),
            'hide-delay': V('d', 0.2),
        } : null,
        [EXT_SCHEMA]: null, // aparece só depois de install
    };
    const defaults = store[DOCK_SCHEMA] ? { ...store[DOCK_SCHEMA] } : {};
    const log = { resets: [], added: [], installs: 0, writes: 0 };
    const settings = {
        hasSchema: id => !!store[id],
        get: (id, k) => store[id][k],
        set: (id, k, v) => { log.writes++; store[id][k] = v; },
        reset: (id, k) => { log.resets.push(k); store[id][k] = defaults[k]; },
    };
    const on = new Set(enabled);
    const extensions = {
        isEnabled: u => on.has(u),
        shellKnows: u => u !== UUID || shellKnows,
        enable: u => on.add(u),
        disable: u => on.delete(u),
        addToEnabledList: u => { log.added.push(u); on.add(u); },
        install: () => {
            log.installs++;
            store[EXT_SCHEMA] ??= { 'panel-transparent': V('b', true), 'overview-blur': V('b', true), 'lofi-quick-toggle': V('b', false), 'tela-enabled': V('b', false) };
        },
    };
    let saved = JSON.parse(JSON.stringify(backup));
    const backupStore = { load: () => JSON.parse(JSON.stringify(saved)), save: o => { saved = JSON.parse(JSON.stringify(o)); } };
    const core = new Core({ settings, extensions, backupStore, extensionSource: '/x' });
    return { core, store, on, log, saved: () => saved };
}

const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const eq = (a, b, msg) => { if (a !== b) throw new Error(`${msg}: esperado ${b}, veio ${a}`); };
const dockMatches = store => Object.entries(DOCK_VALUES).every(([k, v]) => store[DOCK_SCHEMA][k].equal(v));

test('ligar dock salva backup e aplica DOCK_VALUES', () => {
    const f = fakes();
    f.core.setPart('dock', true);
    eq(dockMatches(f.store), true, 'chaves do visual');
    eq(f.saved().dock['dock-position'], "'LEFT'", 'backup do valor anterior');
    eq(f.saved().dock['dash-max-icon-size'], '48', 'backup do tamanho');
});

test('desligar dock restaura backup e apaga backup.dock', () => {
    const f = fakes();
    f.core.setPart('dock', true);
    f.core.setPart('dock', false);
    eq(f.store[DOCK_SCHEMA]['dock-position'].unpack(), 'LEFT', 'posição restaurada');
    eq(f.store[DOCK_SCHEMA]['background-opacity'].unpack(), 0.8, 'opacidade restaurada');
    eq(f.saved().dock, undefined, 'backup apagado');
    eq(f.log.resets.length, 0, 'sem reset');
});

test('desligar dock sem backup faz reset', () => {
    const f = fakes();
    f.core.setPart('dock', false);
    eq(f.log.resets.length, Object.keys(DOCK_VALUES).length, 'reset de cada chave');
});

test('ligar duas vezes preserva backup', () => {
    const f = fakes();
    f.core.setPart('dock', true);
    f.core.setPart('dock', true);
    eq(f.saved().dock['dock-position'], "'LEFT'", 'backup original mantido');
});

test('ligar panel desativa só transparent-top-bar', () => {
    const f = fakes({ enabled: [THIRD_PARTY.panel, THIRD_PARTY.blur] });
    f.core.setPart('panel', true);
    eq(f.on.has(THIRD_PARTY.panel), false, 'ttb desativada');
    eq(f.on.has(THIRD_PARTY.blur), true, 'blur-my-shell intocada');
    eq(f.store[EXT_SCHEMA]['panel-transparent'].unpack(), true, 'chave panel');
    eq(f.store[EXT_SCHEMA]['overview-blur'].unpack(), false, 'blur não liga junto');
    eq(f.on.has(UUID), true, 'extensão ativa');
    eq(f.log.installs, 1, 'instalou');
    eq(f.saved().panel.thirdPartyWasEnabled, true, 'backup panel');
});

test('desligar panel reativa transparent-top-bar se estava ativa', () => {
    const f = fakes({ enabled: [THIRD_PARTY.panel] });
    f.core.setPart('panel', true);
    f.core.setPart('blur', true);
    f.core.setPart('panel', false);
    eq(f.on.has(THIRD_PARTY.panel), true, 'ttb reativada');
    eq(f.on.has(UUID), true, 'extensão segue ativa com blur ligado');
    f.core.setPart('blur', false);
    eq(f.on.has(UUID), false, 'extensão desativada sem partes');
    eq(f.on.has(THIRD_PARTY.blur), false, 'blur-my-shell não estava ativa, segue desativada');
});

test('enableExtension sem shell conhecer', () => {
    const f = fakes({ shellKnows: false });
    const r = f.core.setPart('panel', true);
    eq(r.needsRelogin, true, 'pede relogin');
    eq(f.log.added[0], UUID, 'adicionou à lista');
});

test('backup corrompido', () => {
    const f = fakes({ enabled: [UUID] });
    f.log.installs = 0;
    f.core.setPart('panel', false); // load() devolve {} → sem backup
    eq(f.on.has(THIRD_PARTY.panel), false, 'não reativa terceiros');
});

test('dock sem schema', () => {
    const f = fakes({ dock: false });
    eq(f.core.state().dock, null, 'dock indisponível');
    f.core.setPart('dock', true);
    eq(f.log.writes, 0, 'nada escrito');
});

test('state reflete real', () => {
    const f = fakes();
    f.core.setPart('blur', true);
    const s = f.core.state();
    eq(s.panel, false, 'panel');
    eq(s.blur, true, 'blur');
    eq(s.dock, false, 'dock ainda não');
    f.core.setPart('dock', true);
    eq(f.core.state().dock, true, 'dock com valores do visual');
    f.store[DOCK_SCHEMA]['autohide'] = V('b', false);
    eq(f.core.state().dock, false, 'um valor diferente');
});

test('setAll(false) desliga as três partes', () => {
    const f = fakes();
    f.core.setAll(true);
    eq(JSON.stringify(f.core.state()), '{"panel":true,"blur":true,"dock":true,"lofi":false,"tela":false}', 'tudo ligado');
    f.core.setAll(false);
    eq(JSON.stringify(f.core.state()), '{"panel":false,"blur":false,"dock":false,"lofi":false,"tela":false}', 'tudo desligado');
    eq(f.on.has(UUID), false, 'extensão desativada');
});

test('setAll(false) não mexe no dock que o app nunca tocou', () => {
    const f = fakes();
    f.core.setPart('panel', true);
    f.core.setAll(false);
    eq(f.log.resets.length, 0, 'sem reset');
    eq(f.store[DOCK_SCHEMA]['dock-position'].unpack(), 'LEFT', 'dock do usuário intacto');
});

test('lofi liga só o botão do menu rápido', () => {
    const f = fakes({ enabled: [THIRD_PARTY.panel] });
    f.core.setPart('lofi', true);
    eq(f.on.has(UUID), true, 'extensão ativa');
    eq(f.store[EXT_SCHEMA]['lofi-quick-toggle'].unpack(), true, 'chave lofi');
    eq(f.store[EXT_SCHEMA]['panel-transparent'].unpack(), false, 'barra não liga junto');
    eq(f.on.has(THIRD_PARTY.panel), true, 'terceiros intocados');
    eq(f.core.state().lofi, true, 'state.lofi');
    f.core.setPart('lofi', false);
    eq(f.on.has(UUID), false, 'extensão desativada sem partes');
});

test('ligar o visual com a extensão desativada não desliga o bloco da barra', () => {
    const f = fakes();
    f.store[EXT_SCHEMA] = { 'panel-transparent': V('b', false), 'overview-blur': V('b', false), 'lofi-quick-toggle': V('b', true), 'tela-enabled': V('b', false) };
    f.core.setPart('panel', true);
    eq(f.store[EXT_SCHEMA]['lofi-quick-toggle'].unpack(), true, 'bloco continua ligado');
});

test('setAll não mexe no lofi', () => {
    const f = fakes();
    f.core.setPart('lofi', true);
    f.core.setAll(false);
    eq(f.core.state().lofi, true, 'lofi continua');
    eq(f.on.has(UUID), true, 'extensão segue ativa pelo lofi');
});

test('tela liga só a chave dela e mantém o resto', () => {
    const f = fakes();
    f.core.setPart('tela', true);
    eq(f.on.has(UUID), true, 'extensão ativa');
    eq(f.core.state().tela, true, 'state.tela');
    eq(f.store[EXT_SCHEMA]['panel-transparent'].unpack(), false, 'barra não liga junto');
    f.core.setAll(false);
    eq(f.core.state().tela, true, 'setAll não mexe na tela');
    f.core.setPart('tela', false);
    eq(f.on.has(UUID), false, 'extensão desativada sem partes');
});

let fail = 0;
tests.forEach(([name, fn], i) => {
    try { fn(); print(`ok ${i + 1} - ${name}`); } catch (e) { fail++; print(`not ok ${i + 1} - ${name} :: ${e.message}`); }
});
System.exit(fail ? 1 : 0);
