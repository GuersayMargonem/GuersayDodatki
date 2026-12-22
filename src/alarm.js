(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Alarm) return;
    const { PAGE, exportFn, cfg, save, el, UI } = MGA;

    // =====================================================================
    //  DODATEK 1: ALARM OBECNOŚCI
    // =====================================================================
    const Alarm = (() => {
        const AUDIO_URL = 'https://notificationsounds.com/storage/sounds/file-sounds-1150-pristine.mp3';
        const CHECK_INTERVAL_MS = 250;
        // Pole relation gracza w silniku gry: 3 = wróg, 6 = wróg klanowy
        const ENEMY_RELATIONS = [3, 6];
        const sound = new Audio(AUDIO_URL);
        sound.preload = 'auto';
        let audioFileOk = true;
        sound.addEventListener('error', () => { audioFileOk = false; });

        let audioCtx = null;
        const getAudioCtx = () => {
            if (!audioCtx) { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audioCtx = new Ctx(); }
            return audioCtx;
        };
        const beep = () => {
            const ctx = getAudioCtx();
            if (!ctx) return;
            const t = ctx.currentTime;
            [[0, 880], [0.18, 1175]].forEach(([off, freq]) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sine';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, t + off);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, cfg.alarm.volume), t + off + 0.02);
                gain.gain.exponentialRampToValueAtTime(0.0001, t + off + 0.15);
                osc.connect(gain).connect(ctx.destination);
                osc.start(t + off);
                osc.stop(t + off + 0.16);
            });
        };
        const playSound = () => {
            if (cfg.alarm.volume <= 0) return;
            if (audioFileOk) {
                sound.volume = cfg.alarm.volume;
                sound.currentTime = 0;
                sound.play().catch(() => beep());
            } else beep();
        };

        // Dźwięk wroga: szybka syrena, wyraźnie inna niż zwykły alarm (bez pliku z sieci)
        const playEnemySound = () => {
            if (cfg.alarm.volume <= 0) return;
            const ctx = getAudioCtx();
            if (!ctx) return;
            if (ctx.state === 'suspended') ctx.resume().catch(() => {});
            const t = ctx.currentTime;
            [988, 659, 988, 659, 988, 659].forEach((freq, i) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                const off = t + i * 0.15;
                osc.type = 'square';
                osc.frequency.value = freq;
                gain.gain.setValueAtTime(0.0001, off);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, cfg.alarm.volume * 0.6), off + 0.01);
                gain.gain.setValueAtTime(Math.max(0.0001, cfg.alarm.volume * 0.6), off + 0.11);
                gain.gain.exponentialRampToValueAtTime(0.0001, off + 0.14);
                osc.connect(gain).connect(ctx.destination);
                osc.start(off);
                osc.stop(off + 0.15);
            });
        };
        const playFor = (kind) => (kind === 'enemy' ? playEnemySound() : playSound());

        // Przeglądarka gra dźwięk dopiero po interakcji użytkownika
        let userInteracted = false;
        let pendingAlert = null; // null | 'player' | 'enemy'
        const UNLOCK = ['pointerdown', 'keydown'];
        const unlockAudio = () => {
            if (userInteracted) return;
            userInteracted = true;
            const ctx = getAudioCtx();
            if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
            UNLOCK.forEach((ev) => document.removeEventListener(ev, unlockAudio, true));
            if (pendingAlert && cfg.modules.alarm && cfg.alarm.sound) playFor(pendingAlert);
            pendingAlert = null;
        };
        UNLOCK.forEach((ev) => document.addEventListener(ev, unlockAudio, true));

        // Miganie tytułu karty
        let flashTimer = null;
        let savedTitle = '';
        let flashText = '';
        const startTitleFlash = (text) => {
            flashText = text;
            if (flashTimer || (!document.hidden && document.hasFocus())) return;
            savedTitle = document.title;
            let on = false;
            flashTimer = setInterval(() => { on = !on; document.title = on ? flashText : savedTitle; }, 1000);
        };
        const stopTitleFlash = () => {
            if (!flashTimer) return;
            clearInterval(flashTimer);
            flashTimer = null;
            document.title = savedTitle;
        };
        window.addEventListener('focus', stopTitleFlash);
        document.addEventListener('visibilitychange', () => { if (!document.hidden) stopTitleFlash(); });

        // Śledzenie graczy po ID (silnik gry, zapasowo okno "Gracze na mapie")
        let knownIds = new Set();
        let knownEnemies = new Set();
        let count = null;
        const listeners = [];
        const getDomIds = () => {
            const list = document.querySelector('.who-is-here .player-list');
            if (!list) return null;
            const ids = new Set();
            list.querySelectorAll('.one-other').forEach((e, i) => ids.add(e.getAttribute('data-id') || ('idx-' + i)));
            return ids;
        };
        const getEngineIds = () => {
            try {
                const others = PAGE.Engine && PAGE.Engine.others;
                if (!others || typeof others.check !== 'function') return null;
                const list = others.check();
                return list && typeof list === 'object' ? new Set(Object.keys(list)) : null;
            } catch (e) { return null; }
        };

        // Mapa id → nick wrogów na mapie (tylko z silnika gry; okno "Gracze na mapie" jest zapasem bez relacji)
        const getEnemies = () => {
            const enemies = new Map();
            try {
                const list = PAGE.Engine.others.check();
                for (const id of Object.keys(list)) {
                    const d = (list[id] && list[id].d) || {};
                    if (ENEMY_RELATIONS.includes(Number(d.relation))) enemies.set(id, String(d.nick || 'wróg'));
                }
            } catch (e) { /* silnik jeszcze niegotowy */ }
            return enemies;
        };

        const enemyAlarm = (nicks) => {
            console.log(`%c[Dodatki] Wróg na mapie: ${nicks.join(', ')}`, 'color:#ff6b5b;font-weight:bold');
            if (cfg.alarm.flashTitle) startTitleFlash(`⚔ Wróg na mapie: ${nicks.join(', ')}!`);
            if (!cfg.alarm.sound) return;
            if (userInteracted) playEnemySound(); else pendingAlert = 'enemy';
        };
        const alarm = (n) => {
            console.log(`%c[Dodatki] Gracze na mapie: ${n}`, 'color:#f1c40f;font-weight:bold');
            if (cfg.alarm.flashTitle) startTitleFlash(`👤 Gracz na mapie (${n})!`);
            if (!cfg.alarm.sound) return;
            if (userInteracted) playSound(); else pendingAlert = pendingAlert || 'player';
        };

        const check = () => {
            const ids = getEngineIds() || getDomIds();
            if (ids === null) return;
            const prevCount = count;
            count = ids.size;
            const enemies = getEnemies();
            // Wyłączony dodatek dalej śledzi graczy (bez alarmu), żeby po włączeniu nie wył o tych, którzy już stoją.
            if (cfg.modules.alarm) {
                const shouldAlert = cfg.alarm.everyNewPlayer
                    ? [...ids].some((id) => !knownIds.has(id))
                    : knownIds.size === 0 && count > 0;
                const newEnemies = cfg.alarm.enemySound ? [...enemies.keys()].filter((id) => !knownEnemies.has(id)) : [];
                if (newEnemies.length) enemyAlarm(newEnemies.map((id) => enemies.get(id)));
                else if (shouldAlert) alarm(count);
            }
            if (count === 0) { pendingAlert = null; stopTitleFlash(); }
            knownIds = ids;
            knownEnemies = new Set(enemies.keys());
            if (count !== prevCount) listeners.forEach((fn) => fn(count));
        };

        // Natychmiastowy wyzwalacz: zmiana okna "Gracze na mapie"
        const observer = new MutationObserver(check);
        let observedNode = null;
        const attachObserver = () => {
            const node = document.querySelector('.who-is-here');
            if (node === observedNode && (!node || document.contains(node))) return;
            observer.disconnect();
            observedNode = node;
            if (node) observer.observe(node, { childList: true, subtree: true });
        };

        // Główny wyzwalacz: funkcje silnika wywoływane, gdy serwer przyśle dane o graczach (działa też w tle)
        let engineHooked = false;
        const hookEngine = () => {
            if (engineHooked) return;
            const others = PAGE.Engine && PAGE.Engine.others;
            if (!others) return;
            let any = false;
            ['updateData', 'removeOne', 'onClear'].forEach((name) => {
                const original = others[name];
                if (typeof original !== 'function' || original.__mgaHooked) return;
                const wrapped = exportFn(function (...args) {
                    const result = original.apply(this, args);
                    try { check(); } catch (e) { console.warn('[Dodatki]', e); }
                    return result;
                });
                try { wrapped.__mgaHooked = true; } catch (e) { /* ignoruj */ }
                others[name] = wrapped;
                any = true;
            });
            if (any) engineHooked = true;
        };

        const start = () => {
            hookEngine();
            attachObserver();
            check();
            setInterval(() => { hookEngine(); check(); }, CHECK_INTERVAL_MS);
            setInterval(attachObserver, 1000);
        };

        const buildTab = (pane) => {
            const countEl = el('span', { class: 'big', text: '–' });
            const volVal = el('span', { class: 'muted', style: 'width:34px;text-align:right', text: `${Math.round(cfg.alarm.volume * 100)}%` });
            const slider = el('input', { type: 'range', min: 0, max: 1, step: 0.01 });
            slider.value = cfg.alarm.volume;
            slider.addEventListener('input', () => {
                cfg.alarm.volume = parseFloat(slider.value);
                sound.volume = cfg.alarm.volume;
                volVal.textContent = `${Math.round(cfg.alarm.volume * 100)}%`;
            });
            slider.addEventListener('change', () => { save(); playSound(); });
            const setCount = (n) => { countEl.textContent = n === null ? '–' : String(n); countEl.classList.toggle('on', n > 0); };
            listeners.push(setCount);
            setCount(count);

            pane.append(
                el('div', { class: 'row static' }, el('span', { class: 'lbl', text: 'Inni gracze na Twojej mapie' }), countEl),
                UI.section('Powiadomienie'),
                UI.check('Dźwięk', 'alarm.sound'),
                UI.check('Przy każdym nowym graczu', 'alarm.everyNewPlayer', { hint: 'Wyłączone: tylko gdy mapa była pusta' }),
                UI.check('Inny dźwięk przy wrogu', 'alarm.enemySound', { hint: 'Wróg lub wróg klanowy. Gra zawsze, gdy wejdzie, nawet jeśli mapa nie była pusta' }),
                UI.check('Migaj tytułem karty', 'alarm.flashTitle', { hint: 'Gdy grasz w innej karcie lub oknie', onChange: (v) => { if (!v) stopTitleFlash(); } }),
                UI.section('Głośność'),
                el('div', { class: 'row static' }, slider, volVal),
                UI.buttons(UI.button('Test: gracz', playSound), UI.button('Test: wróg', playEnemySound, { kind: 'red' })),
            );
        };

        return {
            start, buildTab, playSound,
            getCount: () => count,
            onCount: (fn) => listeners.push(fn),
            disable: () => { pendingAlert = null; stopTitleFlash(); },
            status: () => `Gracze na mapie: ${count === null ? '–' : count}`,
        };
    })();

    Object.assign(MGA, { Alarm });
})();
