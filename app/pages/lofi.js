// Página "Lofi": tocando agora, categorias, mixes, lives, favoritos.
import Adw from 'gi://Adw?version=1';
import Gio from 'gi://Gio';
import GLib from 'gi://GLib';
import Gtk from 'gi://Gtk?version=4.0';

import { CATEGORIES, Lofi, realLofiBackends, hasLiveDecoder, runCommand, parseYouTubeId, lofiEnabled, removeLofi, installLofi } from '../lofi/catalog.js';

const BUS_NAME = 'org.mpris.MediaPlayer2.UbuntuUtilsLofi';
const OBJ = '/org/mpris/MediaPlayer2';
const IFACE = 'org.mpris.MediaPlayer2.Player';

const fmtDuration = s => {
    if (!s) return '';
    const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
    return h ? `${h} h ${String(m).padStart(2, '0')} min` : `${m} min`;
};

export function lofiPage({ core, appDir, toast, refreshVisual }) {
    const lofi = new Lofi(realLofiBackends());
    const playerPath = GLib.build_filenamev([appDir, 'lofi-player.js']);
    const start = args => {
        try {
            Gio.Subprocess.new(['gjs', '-m', playerPath, ...args], Gio.SubprocessFlags.NONE);
        } catch (e) {
            toast(`Não consegui iniciar o player: ${e.message}`);
        }
    };

    const prefsPage = new Adw.PreferencesPage();

    // ---- Tocando agora ----
    const nowGroup = new Adw.PreferencesGroup();
    const card = new Gtk.Box({ spacing: 16, css_classes: ['card'], margin_top: 4, margin_bottom: 4 });
    const art = new Gtk.Picture({ width_request: 96, height_request: 96, content_fit: Gtk.ContentFit.COVER,
        margin_start: 12, margin_top: 12, margin_bottom: 12, css_classes: ['lofi-art'] });
    const artFallback = new Gtk.Image({ icon_name: 'audio-x-generic-symbolic', pixel_size: 48,
        width_request: 96, height_request: 96, margin_start: 12, margin_top: 12, margin_bottom: 12, css_classes: ['dim-label'] });
    const artStack = new Gtk.Stack();
    artStack.add_named(artFallback, 'none');
    artStack.add_named(art, 'art');
    const info = new Gtk.Box({ orientation: Gtk.Orientation.VERTICAL, spacing: 4, valign: Gtk.Align.CENTER, hexpand: true });
    const title = new Gtk.Label({ label: 'Nada tocando', xalign: 0, ellipsize: 3, css_classes: ['title-3'] });
    const channel = new Gtk.Label({ label: 'Escolha uma categoria e dê play', xalign: 0, ellipsize: 3, css_classes: ['dim-label'] });
    const controls = new Gtk.Box({ spacing: 6, margin_top: 6 });
    const btn = (icon, tip, cb) => {
        const b = new Gtk.Button({ icon_name: icon, tooltip_text: tip, css_classes: ['circular', 'flat'] });
        b.connect('clicked', cb);
        return b;
    };
    const proxyCall = m => proxy?.g_name_owner && proxy.call(m, null, Gio.DBusCallFlags.NONE, -1, null, null);
    const prevBtn = btn('media-skip-backward-symbolic', 'Anterior', () => proxyCall('Previous'));
    const playBtn = btn('media-playback-start-symbolic', 'Tocar', () => {
        if (proxy?.g_name_owner) proxyCall('PlayPause');
        else start(['--category', currentCategory()]);
    });
    playBtn.set_css_classes(['circular', 'suggested-action']);
    const nextBtn = btn('media-skip-forward-symbolic', 'Próxima', () => proxyCall('Next'));
    const stopBtn = btn('media-playback-stop-symbolic', 'Parar', () => proxyCall('Stop'));
    const volume = Gtk.Scale.new_with_range(Gtk.Orientation.HORIZONTAL, 0, 1, 0.01);
    volume.set({ hexpand: true, draw_value: false, tooltip_text: 'Volume só da música' });
    volume.set_value(lofi.loadPrefs().volume);
    let syncingVol = false;
    volume.connect('value-changed', () => {
        if (syncingVol) return;
        const v = volume.get_value();
        if (proxy?.g_name_owner) {
            proxy.call('org.freedesktop.DBus.Properties.Set',
                new GLib.Variant('(ssv)', [IFACE, 'Volume', new GLib.Variant('d', v)]), 0, -1, null, null);
        } else {
            const p = lofi.loadPrefs();
            p.volume = v;
            lofi.savePrefs(p);
        }
    });
    controls.append(prevBtn);
    controls.append(playBtn);
    controls.append(nextBtn);
    controls.append(stopBtn);
    const nowStar = new Gtk.Button({ icon_name: 'non-starred-symbolic', tooltip_text: 'Favoritar', css_classes: ['flat', 'circular'], sensitive: false });
    let nowTrack = null;
    nowStar.connect('clicked', () => {
        if (!nowTrack) return;
        const on = lofi.toggleFavorite(nowTrack);
        toast(on ? 'Adicionada aos favoritos' : 'Removida dos favoritos');
        refreshStars();
    });
    controls.append(nowStar);
    controls.append(new Gtk.Image({ icon_name: 'audio-volume-medium-symbolic', margin_start: 8 }));
    controls.append(volume);
    info.append(title);
    info.append(channel);
    info.append(controls);
    card.append(artStack);
    const infoWrap = new Gtk.Box({ margin_end: 16, hexpand: true });
    infoWrap.append(info);
    card.append(infoWrap);
    nowGroup.add(card);
    prefsPage.add(nowGroup);

    // ---- Categorias ----
    const catGroup = new Adw.PreferencesGroup({ title: 'Categorias' });
    const toggles = new Adw.ToggleGroup({ halign: Gtk.Align.START, css_classes: ['round'] });
    for (const c of CATEGORIES)
        toggles.add(new Adw.Toggle({ name: c.id, label: c.name }));
    toggles.active_name = lofi.loadPrefs().category ?? 'lofi';
    const currentCategory = () => toggles.active_name ?? 'lofi';
    catGroup.add(toggles);
    prefsPage.add(catGroup);

    // ---- Mixes ----
    const mixGroup = new Adw.PreferencesGroup({ title: 'Mixes', description: 'Mixes com mais de 1 hora, atualizados uma vez por dia' });
    const playAll = new Gtk.Button({ label: 'Tocar categoria', css_classes: ['flat'], valign: Gtk.Align.CENTER });
    playAll.connect('clicked', () => start(['--category', currentCategory()]));
    mixGroup.header_suffix = playAll;
    prefsPage.add(mixGroup);

    // ---- Ao vivo ----
    const liveGroup = new Adw.PreferencesGroup({ title: 'Ao vivo' });
    prefsPage.add(liveGroup);

    // ---- Favoritos ----
    const favGroup = new Adw.PreferencesGroup({ title: 'Favoritos' });
    const addFav = new Gtk.Button({ icon_name: 'list-add-symbolic', tooltip_text: 'Colar link do YouTube',
        css_classes: ['flat'], valign: Gtk.Align.CENTER });
    favGroup.header_suffix = addFav;
    prefsPage.add(favGroup);

    // ---- Menu rápido ----
    const qsGroup = new Adw.PreferencesGroup();
    const qsRow = new Adw.SwitchRow({ title: 'Bloco na barra de cima', subtitle: 'Player, categorias, favoritos e visual num clique' });
    qsRow.active = !!core.state().lofi;
    qsRow.connect('notify::active', () => {
        if (qsRow.active === !!core.state().lofi) return;
        core.setPart('lofi', qsRow.active);
        Gio.Settings.sync();
        refreshVisual();
    });
    qsGroup.add(qsRow);
    prefsPage.add(qsGroup);

    const removeGroup = new Adw.PreferencesGroup();
    const removeRow = new Adw.ButtonRow({ title: 'Remover o Lofi', start_icon_name: 'user-trash-symbolic' });
    removeRow.add_css_class('destructive-action');
    removeRow.connect('activated', () => {
        const dialog = new Adw.AlertDialog({ heading: 'Remover o Lofi?',
            body: 'A música para e o yt-dlp e o cache são apagados. Seus favoritos ficam guardados e dá para baixar de novo depois.',
            close_response: 'cancel', default_response: 'cancel' });
        dialog.add_response('cancel', 'Cancelar');
        dialog.add_response('remove', 'Remover');
        dialog.set_response_appearance('remove', Adw.ResponseAppearance.DESTRUCTIVE);
        dialog.connect('response', async (_d, r) => {
            if (r !== 'remove') return;
            await removeLofi(lofi);
            loaded = false;
            showState();
            toast('Lofi removido');
        });
        dialog.present(prefsPage.get_root());
    });
    removeGroup.add(removeRow);
    prefsPage.add(removeGroup);

    // Estado "removido"
    const offButton = new Gtk.Button({ label: 'Baixar e ativar', halign: Gtk.Align.CENTER, css_classes: ['pill', 'suggested-action'] });
    const offPage = new Adw.StatusPage({ icon_name: 'audio-x-generic-symbolic', title: 'Lofi removido',
        description: 'Baixa o yt-dlp (cerca de 3 MB) e volta a tocar lofi direto do YouTube.', child: offButton });
    offButton.connect('clicked', async () => {
        offButton.sensitive = false;
        offButton.label = 'Baixando…';
        try {
            await installLofi(lofi);
            toast('Lofi pronto');
        } catch {
            toast('Não consegui baixar: verifique a internet');
        }
        offButton.set({ sensitive: true, label: 'Baixar e ativar' });
        showState();
    });
    const stack = new Gtk.Stack({ transition_type: Gtk.StackTransitionType.CROSSFADE });
    stack.add_named(prefsPage, 'on');
    stack.add_named(offPage, 'off');

    // ---- listas ----
    const groupRows = new Map();
    const clear = group => {
        for (const r of groupRows.get(group) ?? []) group.remove(r);
        groupRows.set(group, []);
    };
    const addRow = (group, row) => {
        group.add(row);
        groupRows.get(group).push(row);
    };
    const trackRow = (t, args, extra) => {
        const row = new Adw.ActionRow({ title: GLib.markup_escape_text(t.title, -1),
            subtitle: GLib.markup_escape_text([t.channel, t.live ? 'ao vivo' : fmtDuration(t.duration)].filter(Boolean).join(' · '), -1),
            activatable: true });
        row.add_prefix(new Gtk.Image({ icon_name: t.live ? 'media-record-symbolic' : 'media-playback-start-symbolic' }));
        if (extra) row.add_suffix(extra);
        row.connect('activated', async () => {
            if (t.live && !(await hasLiveDecoder()))
                return toast('Esta é uma rádio ao vivo: ative "Rádios ao vivo" na seção Ao vivo');
            start(args);
        });
        return row;
    };
    // Estrela de favorito nas faixas da lista; todas se atualizam juntas.
    const stars = new Map();
    const setStar = (b, on) => {
        b.icon_name = on ? 'starred-symbolic' : 'non-starred-symbolic';
        b.tooltip_text = on ? 'Remover dos favoritos' : 'Favoritar';
    };
    const refreshStars = () => {
        const favs = new Set(lofi.loadPrefs().favorites.map(f => f.id));
        for (const [b, id] of stars) setStar(b, favs.has(id));
        if (nowTrack) setStar(nowStar, favs.has(nowTrack.id));
        fillFavorites();
    };
    const starButton = t => {
        const b = new Gtk.Button({ css_classes: ['flat'], valign: Gtk.Align.CENTER });
        setStar(b, lofi.isFavorite(t.id));
        stars.set(b, t.id);
        b.connect('destroy', () => stars.delete(b));
        b.connect('clicked', () => {
            const on = lofi.toggleFavorite(t);
            toast(on ? 'Adicionada aos favoritos' : 'Removida dos favoritos');
            refreshStars();
        });
        return b;
    };
    const loadingRow = text => {
        const row = new Adw.ActionRow({ title: text });
        row.add_prefix(new Adw.Spinner());
        return row;
    };

    const fillFavorites = () => {
        clear(favGroup);
        const favs = lofi.loadPrefs().favorites;
        if (!favs.length)
            addRow(favGroup, new Adw.ActionRow({ title: 'Nenhum favorito', subtitle: 'Use o + para colar um link do YouTube' }));
        for (const t of favs) {
            const del = new Gtk.Button({ icon_name: 'user-trash-symbolic', tooltip_text: 'Remover', css_classes: ['flat'], valign: Gtk.Align.CENTER });
            del.connect('clicked', () => { lofi.removeFavorite(t.id); refreshStars(); });
            addRow(favGroup, trackRow(t, [t.live ? '--live' : '--play', t.id], del));
        }
    };

    let loadToken = 0;
    const fillCatalog = async () => {
        const token = ++loadToken;
        const cat = currentCategory();
        clear(mixGroup);
        addRow(mixGroup, loadingRow(lofi._files.hasYtDlp() ? 'Buscando mixes…' : 'Preparando (baixando o yt-dlp)…'));
        try {
            await lofi.ensureYtDlp();
        } catch (e) {
            if (token !== loadToken) return;
            clear(mixGroup);
            addRow(mixGroup, new Adw.ActionRow({ title: 'Não consegui baixar o yt-dlp', subtitle: 'Verifique a internet e abra a página de novo' }));
            return;
        }
        const items = await lofi.catalog(cat, { live: false });
        if (token !== loadToken) return;
        clear(mixGroup);
        if (!items.length)
            addRow(mixGroup, new Adw.ActionRow({ title: 'Nada encontrado', subtitle: 'Sem internet? Tente de novo mais tarde' }));
        for (const t of items)
            addRow(mixGroup, trackRow(t, ['--play', t.id], starButton(t)));
        fillLive(token, cat);
    };

    const fillLive = async (token, cat) => {
        clear(liveGroup);
        if (!(await hasLiveDecoder())) {
            const row = new Adw.ActionRow({ title: 'Rádios ao vivo', subtitle: 'Precisa instalar um componente de áudio (cerca de 20 MB)' });
            const enable = new Gtk.Button({ label: 'Ativar', css_classes: ['suggested-action'], valign: Gtk.Align.CENTER });
            enable.connect('clicked', async () => {
                enable.sensitive = false;
                enable.label = 'Instalando…';
                const r = await runCommand(['pkexec', 'apt-get', 'install', '-y', 'gstreamer1.0-libav']);
                toast(r.ok ? 'Rádios ao vivo ativadas' : 'Instalação cancelada ou falhou');
                fillLive(loadToken, currentCategory());
            });
            row.add_suffix(enable);
            addRow(liveGroup, row);
            return;
        }
        addRow(liveGroup, loadingRow('Buscando rádios ao vivo…'));
        const lives = await lofi.catalog(cat, { live: true });
        if (token !== loadToken) return;
        clear(liveGroup);
        if (!lives.length)
            addRow(liveGroup, new Adw.ActionRow({ title: 'Nenhuma rádio ao vivo agora' }));
        for (const t of lives.slice(0, 8))
            addRow(liveGroup, trackRow(t, ['--live', t.id], starButton(t)));
    };

    toggles.connect('notify::active-name', () => {
        const p = lofi.loadPrefs();
        p.category = currentCategory();
        lofi.savePrefs(p);
        fillCatalog();
    });

    addFav.connect('clicked', () => {
        const entry = new Gtk.Entry({ placeholder_text: 'https://www.youtube.com/watch?v=…', activates_default: true });
        const clip = entry.get_clipboard();
        clip.read_text_async(null, (_c, res) => {
            try {
                const text = clip.read_text_finish(res);
                if (text?.includes('youtu')) entry.text = text.trim();
            } catch {}
        });
        const dialog = new Adw.AlertDialog({ heading: 'Adicionar favorito', body: 'Cole o link de um vídeo ou live do YouTube.',
            extra_child: entry, default_response: 'add', close_response: 'cancel' });
        dialog.add_response('cancel', 'Cancelar');
        dialog.add_response('add', 'Adicionar');
        dialog.set_response_appearance('add', Adw.ResponseAppearance.SUGGESTED);
        dialog.connect('response', async (_d, r) => {
            if (r !== 'add') return;
            try {
                await lofi.ensureYtDlp();
                const t = await lofi.addFavorite(entry.text);
                toast(`Adicionado: ${t.title}`);
                fillFavorites();
            } catch (e) {
                toast(e.message);
            }
        });
        dialog.present(prefsPage.get_root());
    });

    // ---- estado do player (MPRIS) ----
    let proxy = null;
    const sync = () => {
        const running = !!proxy?.g_name_owner;
        const get = n => proxy?.get_cached_property(n)?.recursiveUnpack();
        const status = running ? get('PlaybackStatus') : 'Stopped';
        const md = running ? (get('Metadata') ?? {}) : {};
        title.label = md['xesam:title'] ?? 'Nada tocando';
        channel.label = md['xesam:artist']?.[0] ?? (running ? 'Carregando…' : 'Escolha uma categoria e dê play');
        const id = parseYouTubeId(md['xesam:url'] ?? '');
        nowTrack = id ? { id, title: md['xesam:title'], channel: md['xesam:artist']?.[0], live: !!md['ubuntuutils:live'] } : null;
        nowStar.sensitive = !!nowTrack;
        setStar(nowStar, !!nowTrack && lofi.isFavorite(id));
        playBtn.icon_name = status === 'Playing' ? 'media-playback-pause-symbolic' : 'media-playback-start-symbolic';
        playBtn.tooltip_text = status === 'Playing' ? 'Pausar' : 'Tocar';
        for (const b of [prevBtn, nextBtn, stopBtn]) b.sensitive = running;
        const artUrl = md['mpris:artUrl'];
        if (artUrl) {
            art.file = Gio.File.new_for_uri(artUrl);
            artStack.visible_child_name = 'art';
        } else {
            artStack.visible_child_name = 'none';
        }
        const v = get('Volume');
        if (running && typeof v === 'number') {
            syncingVol = true;
            volume.set_value(v);
            syncingVol = false;
        }
    };
    Gio.DBusProxy.new_for_bus(Gio.BusType.SESSION, Gio.DBusProxyFlags.DO_NOT_AUTO_START, null,
        BUS_NAME, OBJ, IFACE, null, (_o, res) => {
            try {
                proxy = Gio.DBusProxy.new_for_bus_finish(res);
            } catch {
                return;
            }
            proxy.connect('g-properties-changed', sync);
            proxy.connect('notify::g-name-owner', sync);
            sync();
        });

    const view = new Adw.ToolbarView({ content: stack });
    view.add_top_bar(new Adw.HeaderBar());
    const page = new Adw.NavigationPage({ title: 'Lofi', tag: 'lofi', child: view });
    let loaded = false;
    const showState = () => {
        const on = lofiEnabled(lofi);
        stack.visible_child_name = on ? 'on' : 'off';
        if (!on || loaded) return;
        loaded = true;
        fillFavorites();
        fillCatalog();
    };
    page.connect('showing', () => {
        qsRow.active = !!core.state().lofi;
        showState();
    });
    page.sync = sync;
    return page;
}
