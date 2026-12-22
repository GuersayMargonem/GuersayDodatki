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
        // Grupy graczy według pola relation w silniku gry, od najważniejszej: gdy wejdzie kilku naraz, gra dźwięk pierwszej.
        // Relacje spoza listy (brak, frakcje) to „pozostali”.
        const GROUPS = [
            { id: 'enemy', relation: 3, name: 'Wróg', plural: 'wrogowie', icon: '⚔' },
            { id: 'clanEnemy', relation: 6, name: 'Wróg klanu', plural: 'wrogowie klanu', icon: '⚔' },
            { id: 'other', relation: null, name: 'Pozostali gracze', plural: 'pozostali', icon: '👤' },
            { id: 'ally', relation: 5, name: 'Sojuszniczy klan', plural: 'sojusznicy', icon: '🤝' },
            { id: 'clan', relation: 4, name: 'Klanowicz', plural: 'klan', icon: '🛡' },
            { id: 'friend', relation: 2, name: 'Przyjaciel', plural: 'przyjaciele', icon: '🙂' },
        ];
        const GROUP = Object.fromEntries(GROUPS.map((g) => [g.id, g]));
        const groupOf = (relation) => (GROUPS.find((g) => g.relation !== null && g.relation === Number(relation)) || GROUP.other).id;
        const isHostile = (group) => group === 'enemy' || group === 'clanEnemy';

        // Dźwięki bez plików z sieci. Zasada: wrogowie = ostry, wyjący alarm; swoi = łagodny dzwonek w górę.
        // Im ważniejsza grupa, tym więcej powtórzeń. Nuta: [początek w s, częstotliwość, długość w s, częstotliwość końcowa]
        const SYNTH = {
            beep: { type: 'sine', gain: 1, notes: [[0, 880, 0.15], [0.18, 1175, 0.15]] },
            siren: { type: 'sawtooth', gain: 0.8, notes: [0, 1, 2].map((i) => [i * 0.32, 600, 0.28, 1200]) },
            horn: { type: 'sawtooth', gain: 0.8, notes: [0, 1].map((i) => [i * 0.42, 520, 0.36, 260]) },
            chime: { type: 'sine', bell: true, gain: 1, notes: [[0, 784, 0.45], [0.16, 988, 0.45], [0.32, 1175, 0.7]] },
            duo: { type: 'sine', bell: true, gain: 1, notes: [[0, 784, 0.45], [0.18, 1175, 0.7]] },
            // przypomnienie: budzik „pi-pi-pi”, inny niż dźwięki o graczach
            remind: { type: 'square', gain: 0.35, notes: [0, 0.13, 0.26, 0.7, 0.83, 0.96].map((t) => [t, 1568, 0.09]) },
            blip: { type: 'sine', bell: true, gain: 1, notes: [[0, 784, 0.7]] },
        };
        const SOUND_NAMES = {
            default: 'Zwykły', siren: 'Alarm ×3 (w górę)', horn: 'Alarm ×2 (w dół)', chime: 'Dzwonek ×3', duo: 'Dzwonek ×2', blip: 'Dzwonek ×1', none: 'Bez alarmu',
        };
        const soundOf = (group) => {
            if (!cfg.alarm.groupSounds) return 'default';
            const s = cfg.alarm.groups[group];
            return SOUND_NAMES[s] ? s : 'default';
        };
        const sound = new Audio(AUDIO_URL);
        sound.preload = 'auto';
        let audioFileOk = true;
        sound.addEventListener('error', () => { audioFileOk = false; });

        let audioCtx = null;
        const getAudioCtx = () => {
            if (!audioCtx) { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) audioCtx = new Ctx(); }
            return audioCtx;
        };
        // Zwraca false, gdy przeglądarka nie pozwala jeszcze grać. Nut nie planujemy wtedy wcale, inaczej zagrałyby po odblokowaniu drugi raz.
        const synth = async (id) => {
            const ctx = getAudioCtx();
            if (!ctx) return true;
            if (ctx.state !== 'running') {
                await Promise.race([ctx.resume().catch(() => {}), new Promise((ok) => setTimeout(ok, 400))]); // przy blokadzie resume() czeka bez końca
                if (ctx.state !== 'running') return false;
            }
            const { type, bell, gain: level, notes } = SYNTH[id];
            const tone = (kind, t, freq, len, peak, endFreq) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = kind;
                osc.frequency.setValueAtTime(freq, t);
                if (endFreq) osc.frequency.exponentialRampToValueAtTime(endFreq, t + len * 0.85);
                gain.gain.setValueAtTime(0.0001, t);
                gain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t + 0.015);
                if (endFreq) gain.gain.setValueAtTime(Math.max(0.0001, peak), t + len * 0.8); // alarm trzyma głośność, dzwonek wybrzmiewa
                gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
                osc.connect(gain).connect(ctx.destination);
                osc.start(t);
                osc.stop(t + len + 0.01);
            };
            const peak = cfg.alarm.volume * level * (bell ? 0.6 : 1);
            notes.forEach(([off, freq, len, endFreq]) => {
                const t = ctx.currentTime + 0.02 + off;
                tone(type, t, freq, len, peak, endFreq);
                if (bell) tone('sine', t, freq * 2.76, len * 0.4, peak * 0.3); // metaliczny poblask dzwonka
            });
            return true;
        };
        const playSound = async (id = 'default') => {
            if (cfg.alarm.volume <= 0 || id === 'none') return true;
            if (id !== 'default') return synth(id);
            if (audioFileOk) {
                sound.volume = cfg.alarm.volume;
                sound.currentTime = 0;
                try { await sound.play(); return true; } catch (e) { if (e && e.name === 'NotAllowedError') return false; }
            }
            return synth('beep');
        };

        // Po wejściu na stronę przeglądarka może blokować dźwięk do pierwszego kliknięcia. Po zmianie postaci zwykle nie blokuje
        // (gracz klikał już na tej stronie), więc zawsze próbujemy zagrać, a dopiero po odmowie czekamy na kliknięcie lub klawisz.
        let userInteracted = false;
        let pendingAlert = null; // grupa, której dźwięk czeka na pierwsze kliknięcie
        const playAlert = async (group) => {
            if (await playSound(soundOf(group))) return;
            if (!cfg.modules.alarm || !cfg.alarm.sound || !count) return;
            if (userInteracted) playSound(soundOf(group)); // kliknięcie przyszło w trakcie próby
            else if (!pendingAlert || GROUPS.indexOf(GROUP[group]) < GROUPS.indexOf(GROUP[pendingAlert])) pendingAlert = group;
        };
        const UNLOCK = ['pointerdown', 'keydown'];
        const unlockAudio = () => {
            if (userInteracted) return;
            userInteracted = true;
            if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
            UNLOCK.forEach((ev) => document.removeEventListener(ev, unlockAudio, true));
            if (pendingAlert && cfg.modules.alarm && cfg.alarm.sound) playSound(soundOf(pendingAlert));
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
        let known = new Map(); // id → grupa
        let count = null;
        let summary = '';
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

        const getPlayer = (id) => {
            try { return PAGE.Engine.others.check()[id].d || {}; } catch (e) { return {}; } // okno "Gracze na mapie" nie zna relacji
        };

        const alarm = (group, nicks, n) => {
            const g = GROUP[group];
            const text = group === 'other' ? `Gracz na mapie (${n})` : `${g.name} na mapie: ${nicks.join(', ')}`;
            console.log(`%c[Dodatki] ${text}`, `color:${isHostile(group) ? '#ff6b5b' : '#f1c40f'};font-weight:bold`);
            if (cfg.alarm.flashTitle) startTitleFlash(`${g.icon} ${text}!`);
            if (cfg.alarm.sound) playAlert(group);
        };

        // Kogo zgłosić: nowi gracze, a wrogowie zawsze (także gdy gra dosłała relację chwilę po wejściu gracza).
        const pickAlert = (now) => {
            const byGroup = cfg.alarm.groupSounds;
            const usual = cfg.alarm.everyNewPlayer || known.size === 0;
            const fresh = [...now].filter(([id, group]) => {
                const isNew = !known.has(id);
                return byGroup && isHostile(group) ? isNew || !isHostile(known.get(id)) : isNew && usual;
            });
            if (!byGroup) return fresh.length ? { group: 'other', ids: fresh.map(([id]) => id) } : null;
            for (const g of GROUPS) {
                const ids = fresh.filter(([, group]) => group === g.id).map(([id]) => id);
                if (ids.length && soundOf(g.id) !== 'none') return { group: g.id, ids };
            }
            return null;
        };

        const check = () => {
            const ids = getEngineIds() || getDomIds();
            if (ids === null) return;
            const now = new Map([...ids].map((id) => [id, groupOf(getPlayer(id).relation)]));
            count = now.size;
            // Wyłączony dodatek dalej śledzi graczy (bez alarmu), żeby po włączeniu nie wył o tych, którzy już stoją.
            if (cfg.modules.alarm) {
                const a = pickAlert(now);
                if (a) alarm(a.group, a.ids.map((id) => String(getPlayer(id).nick || '?')), count);
            }
            if (count === 0) { pendingAlert = null; stopTitleFlash(); }
            known = now;
            const parts = GROUPS.map((g) => [g.plural, [...now.values()].filter((x) => x === g.id).length]).filter(([, n]) => n);
            const text = parts.map(([name, n]) => `${name}: ${n}`).join(' · ');
            const key = `${count}|${text}`;
            if (key !== summary) { summary = key; listeners.forEach((fn) => fn(count, text)); }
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
            const whoEl = UI.muted();
            const setCount = (n, text = '') => { whoEl.textContent = text; countEl.textContent = n === null ? '–' : String(n); countEl.classList.toggle('on', n > 0); };
            listeners.push(setCount);
            setCount(count);

            const groupsEl = el('div', {}, GROUPS.map((g) => {
                const select = el('select', { class: 'input', 'aria-label': `Dźwięk: ${g.name}` },
                    Object.entries(SOUND_NAMES).map(([id, name]) => el('option', { value: id, text: name })));
                select.value = SOUND_NAMES[cfg.alarm.groups[g.id]] ? cfg.alarm.groups[g.id] : 'default';
                select.addEventListener('change', () => { cfg.alarm.groups[g.id] = select.value; save(); playSound(select.value); });
                return el('div', { class: 'row static' }, el('span', { class: 'lbl', text: g.name }), select,
                    UI.button('▶', () => playSound(select.value), { kind: 'grey', title: `Posłuchaj: ${g.name}` }));
            }));
            const syncGroups = () => { groupsEl.hidden = !cfg.alarm.groupSounds; };
            syncGroups();

            pane.append(
                el('div', { class: 'row static' }, el('span', { class: 'lbl', text: 'Inni gracze na Twojej mapie' }), countEl),
                whoEl,
                UI.section('Powiadomienie'),
                UI.check('Dźwięk', 'alarm.sound'),
                UI.check('Przy każdym nowym graczu', 'alarm.everyNewPlayer', { hint: 'Wyłączone: tylko gdy mapa była pusta' }),
                UI.check('Migaj tytułem karty', 'alarm.flashTitle', { hint: 'Gdy grasz w innej karcie lub oknie', onChange: (v) => { if (!v) stopTitleFlash(); } }),
                UI.section('Głośność'),
                el('div', { class: 'row static' }, slider, volVal, UI.button('Test', () => playSound())),
                UI.section('Dźwięki dla grup'),
                UI.check('Inny dźwięk dla każdej grupy', 'alarm.groupSounds', { hint: 'O wrogach i wrogach klanu alarm daje znać zawsze, nawet gdy mapa nie była pusta', onChange: syncGroups }),
                UI.muted('Gra ma też własny dźwięk przy wejściu wroga i przyjaciela. Jeśli słyszysz dwa naraz, wyłącz go w ustawieniach dźwięku gry.'),
                groupsEl,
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
