(function () {
    'use strict';

    // Wspólny obiekt, przez który pliki z src/ widzą się nawzajem.
    if (window.MGA) return;
    const MGA = window.MGA = {};

    const PAGE = typeof unsafeWindow !== 'undefined' ? unsafeWindow : window;
    const exportFn = (fn) => (typeof exportFunction === 'function' ? exportFunction(fn, PAGE) : fn);
    const VERSION = '4.1.21'; // ustawia release.js
    const WORLD = location.hostname.split('.')[0];

    // =====================================================================
    //  USTAWIENIA
    // =====================================================================
    const STORE_KEY = 'mga.config';
    const DEFAULTS = {
        modules: { alarm: true, e2: true, fight: true, remind: true, expiry: true },
        alarm: { sound: true, volume: 0.2, everyNewPlayer: true, flashTitle: true, groupSounds: false,
            groups: { enemy: 'siren', clanEnemy: 'horn', friend: 'chime', clan: 'duo', ally: 'blip', other: 'default' } },
        e2: { webhook: '', e2: true, heroes: false, onColor: true, onTimers: true, onMap: true, onClan: true, onEnemy: false, onClanEnemy: false },
        fight: { toast: true, autoOpen: false, sideIcon: true,
            save: { player: true, common: true, elite: true, elite2: true, elite3: true, hero: true, colossus: true, titan: true, unknown: true } },
        remind: { sideIcon: true },
        expiry: { sideIcon: true, toast: true, mark: true, days: 7 },
        update: { auto: true },
        ui: {
            tab: 'fight',
            fightView: 'last',
            panel: { dx: 0, dy: 0, placed: false, locked: true, collapsed: false, rev: 4 },
        },
        migrated: false,
    };
    const isObj = (v) => v && typeof v === 'object' && !Array.isArray(v);
    const merge = (def, src) => {
        const out = {};
        for (const k of Object.keys(def)) {
            const s = isObj(src) ? src[k] : undefined;
            out[k] = isObj(def[k]) ? merge(def[k], s) : (s === undefined || typeof s !== typeof def[k] ? def[k] : s);
        }
        return out;
    };
    const stored = GM_getValue(STORE_KEY, {});
    const cfg = merge(DEFAULTS, stored);
    // 4.0.1: położenie liczone od obszaru gry (.interface-layer) – stare zapisane położenie byłoby przesunięte
    if ((stored.ui && stored.ui.panel && stored.ui.panel.rev || 0) < 4) Object.assign(cfg.ui.panel, { placed: false, dx: 0, dy: 0, rev: 4 });
    // 4.1.6: „Inny dźwięk przy wrogu” zastąpiły osobne dźwięki dla grup graczy
    if (stored.alarm && stored.alarm.enemySound && stored.alarm.groupSounds === undefined) cfg.alarm.groupSounds = true;
    let saveTimer = null;
    const save = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => GM_setValue(STORE_KEY, cfg), 150); };

    if (!cfg.migrated) {
        try {
            const old = JSON.parse(localStorage.getItem('margoNotifierConfig'));
            if (isObj(old)) {
                if (old.isEnabled !== undefined) cfg.alarm.sound = !!old.isEnabled;
                if (old.volume !== undefined) cfg.alarm.volume = Math.min(1, Math.max(0, Number(old.volume) || 0));
                if (old.everyNewPlayer !== undefined) cfg.alarm.everyNewPlayer = !!old.everyNewPlayer;
                if (old.flashTitle !== undefined) cfg.alarm.flashTitle = !!old.flashTitle;
            }
        } catch (e) { /* brak starego zapisu */ }
        cfg.migrated = true;
        save();
    }

    // =====================================================================
    //  POMOCNICZE
    // =====================================================================
    function el(tag, props = {}, ...kids) {
        const e = document.createElement(tag);
        for (const [k, v] of Object.entries(props)) {
            if (v == null || v === false) continue;
            if (k === 'class') e.className = v;
            else if (k === 'style') e.style.cssText = v;
            else if (k === 'text') e.textContent = v;
            else if (k === 'html') e.innerHTML = v;
            else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
            else e.setAttribute(k, v === true ? '' : v);
        }
        for (const c of kids.flat()) if (c != null && c !== false) e.append(c.nodeType ? c : String(c));
        return e;
    }
    const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const norm = (s) => String(s || '').replace(/\s+/g, ' ').trim();
    const clock = (ms) => new Date(ms).toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
    const clampN = (v, lo, hi) => Math.min(Math.max(v, lo), Math.max(lo, hi));

    // Nasze elementy na stronie: warstwa okien i przycisk na pasku.
    const isOurs = (n) => {
        const e = n && (n.nodeType === 1 ? n : n.parentElement);
        return !!(e && e.closest && e.closest('#mga-root'));
    };
    // Kliknięcia i klawisze w naszym interfejsie nie mogą trafiać do gry (skróty klawiszowe, ruch postaci).
    const SHIELD = ['keydown', 'keyup', 'keypress', 'mousedown', 'mouseup', 'click', 'dblclick', 'wheel',
        'contextmenu', 'pointerdown', 'pointerup', 'touchstart', 'touchend'];
    const shield = (host) => SHIELD.forEach((t) => host.addEventListener(t, (e) => e.stopPropagation()));

    Object.assign(MGA, { PAGE, exportFn, VERSION, WORLD, cfg, save, el, esc, norm, clock, clampN, isOurs, shield });
})();
