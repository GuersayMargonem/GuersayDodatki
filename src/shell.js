(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Shell) return;
    const { VERSION, cfg, save, el, esc, clampN, shield, CSS, ICONS, UI, Alarm, E2, Fight, Remind, Expiry, Update } = MGA;

    // =====================================================================
    //  PANEL DODATKÓW: tytuł, rząd ikon, rozwijana treść, zwijanie, kłódka (przypięcie)
    // =====================================================================
    const MODULES = [
        { id: 'fight', name: 'Podsumowanie walk', desc: 'Statystyki i weryfikacja logu po każdej walce.', api: Fight },
        { id: 'alarm', name: 'Alarm obecności', desc: 'Dźwięk i miganie karty, gdy na mapę wejdzie inny gracz.', api: Alarm },
        { id: 'e2', name: 'Powiadomienia Discord', desc: 'Elity II, herosi i wrogowie na kanał Discorda.', api: E2 },
        { id: 'remind', name: 'Przypomnienia', desc: 'Własne budziki w grze, np. „sprawdź aukcję za 30 minut”.', api: Remind },
        { id: 'expiry', name: 'Ważność przedmiotów', desc: 'Pokazuje przedmioty, które straciły ważność albo niedługo ją stracą.', api: Expiry },
    ];
    const OLD_SCRIPTS = ['#mn-alarm-ui', '#margo-notifier-ui', '#mn-e2-ui', '#mfs-btn'];
    const ICON_TITLES = {
        fight: 'Walki – ustawienia podsumowania i historii',
        alarm: 'Alarm obecności – inni gracze na mapie',
        e2: 'Powiadomienia Discord – elity II, herosi i wrogowie',
        remind: 'Przypomnienia – własne budziki',
        expiry: 'Ważność przedmiotów – nieważne i niedługo wygasające',
        set: 'Dodatki – włączanie i wyłączanie',
    };

    const Shell = (() => {
        const P = cfg.ui.panel;
        const SIDE_W = 36;
        let layer, panel, body, lockBtn, colBtn, toastEl, toastTimer, oldWarn, alarmCnt;
        const icons = {}, panes = {}, inners = {}, offNotes = {}, homeStatus = {}, switches = { fight: [], alarm: [], e2: [], remind: [], expiry: [] };
        let isOpen = false;
        // Ikonki w rogu mapy; każda otwiera swoje okno. icon, win, cnt i położenie x, y dochodzą przy budowie.
        const GAP = 6;
        const CORNER = [
            { id: 'fight', title: 'Podsumowanie walk', api: Fight },
            { id: 'remind', title: 'Przypomnienia', api: Remind },
            { id: 'expiry', title: 'Ważność przedmiotów', api: Expiry },
        ];

        // ---- włącznik dodatku (ten sam w zakładce dodatku i w zakładce "Dodatki") ----
        function setModule(id, on) {
            cfg.modules[id] = !!on;
            save();
            const m = MODULES.find((x) => x.id === id);
            if (!on && m.api.disable) m.api.disable();
            switches[id].forEach((s) => { s.checked = !!on; });
            syncModule(id);
            refresh();
        }
        function moduleSwitch(m, withDesc) {
            const sw = el('input', { type: 'checkbox', class: 'sw' });
            sw.checked = !!cfg.modules[m.id];
            sw.addEventListener('change', () => setModule(m.id, sw.checked));
            switches[m.id].push(sw);
            return el('label', { class: 'row modsw' },
                el('span', { class: 'lbl' }, el('b', { text: m.name }), withDesc && el('span', { class: 'hint', text: m.desc })), sw);
        }
        function syncModule(id) {
            const on = !!cfg.modules[id];
            if (inners[id]) inners[id].hidden = !on;
            if (offNotes[id]) offNotes[id].hidden = on;
        }

        // ---- położenie: względem obszaru gry, żeby po zmianie rozmiaru okna przeglądarki panel został w tym samym miejscu ----
        // Obszar gry to .interface-layer (np. 1920×1080 na środku strony). .game-window-positioner w trybie okna
        // zajmuje całą stronę razem z tapetą, więc służy tylko jako zapas.
        const gameRect = () => {
            for (const sel of ['.interface-layer', '#GAME_CANVAS', '.game-window-positioner']) {
                const g = document.querySelector(sel);
                const r = g && g.getBoundingClientRect();
                if (r && r.width > 100 && r.height > 100) return r;
            }
            return { left: 0, top: 0, right: window.innerWidth, bottom: window.innerHeight };
        };
        // Sama mapa (bez pasków u góry i u dołu oraz bocznych kolumn); zmienia rozmiar, gdy gracz chowa kolumny.
        const mapRect = () => {
            const m = document.querySelector('.game-layer');
            const r = m && m.getBoundingClientRect();
            return r && r.width > 100 && r.height > 100 ? r : gameRect();
        };
        const COMPACT_W = 236;
        // Domyślnie (przypięty): na marginesie strony obok obszaru gry, przy jego górnej krawędzi – niczego nie zasłania.
        // Gdy marginesu brak: zaraz za lewym górnym paskiem przycisków gry (Wyjście, Ranking, Konfiguracja…).
        function defaultPos() {
            const g = gameRect();
            if (g.left >= COMPACT_W + 16) return { x: g.left - COMPACT_W - 8, y: g.top + 8 };
            const bar = document.querySelector('.top-left.main-buttons-container');
            const r = bar && bar.getBoundingClientRect();
            if (r && r.width && r.right + 8 + COMPACT_W <= window.innerWidth) return { x: r.right + 8, y: r.top };
            return { x: g.left + 8, y: g.top + 60 };
        }
        // Po odświeżeniu gra ustawia .interface-layer dopiero po chwili. Do tego czasu panel jest niewidoczny,
        // żeby nie pojawił się najpierw w złym miejscu i nie przeskakiwał.
        const T0 = Date.now();
        let revealed = false, lastKey = '';
        let iconLeft = null; // położenie pierwszej ikony w zwiniętym panelu
        const layerReady = () => {
            const g = document.querySelector('.interface-layer');
            const r = g && g.getBoundingClientRect();
            // gra wpisuje rozmiar obszaru (np. width: 1920px) w styl elementu, gdy skończy go układać
            return !!(r && r.width > 100 && r.height > 100 && (/px$/.test(g.style.width) || Date.now() - T0 > 3000));
        };
        function watchGame() {
            const g = gameRect(), m = mapRect();
            const key = [g.left, g.top, g.right, g.bottom, m.left, m.top, m.right, m.bottom, barTop(m), window.innerWidth, window.innerHeight].map(Math.round).join(',');
            if (!revealed) {
                // pokaż, gdy obszar gry stoi w tym samym miejscu przez 2 kolejne sprawdzenia (albo po 8 s jako zapas)
                if ((layerReady() && key === lastKey) || Date.now() - T0 > 8000) {
                    revealed = true;
                    place();
                    panel.style.visibility = '';
                    CORNER.forEach((c) => { c.icon.style.visibility = ''; });
                }
            } else if (key !== lastKey) place();
            lastKey = key;
        }
        // Ikonki w rogu: zawsze w lewym dolnym rogu mapy (bez przesuwania). Liczone z położenia mapy, więc działają przy każdej rozdzielczości.
        const sideX = (m) => clampN(Math.round(Math.max(m.left, 0) + 8), 0, window.innerWidth - SIDE_W);
        // Dół wolnego miejsca w rogu: krawędź mapy albo góra dodatkowego paska przycisków gry, jeśli zachodzi na ikonkę.
        function barTop(m) {
            const x = sideX(m), n = CORNER.filter((c) => !c.icon.hidden).length || 1, w = n * (SIDE_W + GAP) - GAP;
            let y = Math.min(m.bottom, window.innerHeight);
            document.querySelectorAll('.bottom-left-additional .widget-button').forEach((b) => {
                const r = b.getBoundingClientRect();
                if (r.width && r.right > x && r.left < x + w && r.top < y) y = r.top;
            });
            return y;
        }
        function placeSide() {
            if (!CORNER[0].icon) return;
            const m = mapRect();
            const top = clampN(Math.round(barTop(m) - SIDE_W - 6), 0, window.innerHeight - SIDE_W);
            let x = sideX(m);
            CORNER.forEach((c) => {
                Object.assign(c, { x, y: top });
                c.icon.style.left = x + 'px';
                c.icon.style.top = top + 'px';
                if (!c.icon.hidden) x += SIDE_W + GAP;
            });
            CORNER.forEach(placeWin);
        }
        // Okno nad swoją ikonką, nie wyższe niż miejsce nad nią.
        function placeWin(c) {
            if (!c.win || c.win.hidden) return;
            c.win.style.maxHeight = Math.max(120, c.y - 14) + 'px';
            c.win.style.left = clampN(c.x, 8, window.innerWidth - c.win.offsetWidth - 8) + 'px';
            c.win.style.top = Math.max(8, Math.round(c.y - 6 - c.win.offsetHeight)) + 'px';
        }
        // Otwarte jest najwyżej jedno okno naraz, bo zajmują to samo miejsce.
        function openWin(id) {
            CORNER.forEach((c) => { c.win.hidden = c.id !== id; });
            const c = CORNER.find((k) => k.id === id);
            c.api.render();
            placeWin(c);
            refresh();
        }
        function closeWin(c) {
            c.win.hidden = true;
            refresh();
        }
        function buildCorner() {
            CORNER.forEach((c) => {
                const box = el('div', { class: 'body' });
                const x = el('div', { class: 'hb', role: 'button', title: 'Zamknij', text: '✕' });
                x.addEventListener('click', () => closeWin(c));
                c.win = el('div', { class: 'win', hidden: true }, el('div', { class: 'ph' }, el('div', { class: 't', text: c.title }), x), box);
                c.icon = el('div', { class: 'side', role: 'button', 'data-tip': c.title + ' – kliknij, aby otworzyć lub zamknąć', html: ICONS[c.id] });
                c.cnt = el('span', { class: 'cnt' });
                c.icon.append(c.cnt);
                c.icon.style.visibility = 'hidden';
                c.icon.addEventListener('click', () => (c.win.hidden ? openWin(c.id) : closeWin(c)));
                layer.append(c.icon, c.win);
                c.api.buildView(box);
                new ResizeObserver(() => placeWin(c)).observe(c.win);
            });
        }
        function place() {
            if (!panel) return;
            placeSide();
            const g = gameRect();
            const p = P.placed ? { x: g.left + P.dx, y: g.top + P.dy } : defaultPos();
            // Panel stoi na marginesie z lewej strony gry: rozwinięty rośnie w lewo i mieści się w marginesie,
            // zamiast wchodzić na grę.
            const right = p.x + COMPACT_W;
            panel.style.width = '';
            if (panel.classList.contains('wide') && right <= g.left + 2) {
                const l = Math.max(8, right - 410);
                if (right - l >= 280) { p.x = l; panel.style.width = (right - l) + 'px'; }
            }
            const L = clampN(Math.round(p.x), 0, window.innerWidth - panel.offsetWidth);
            panel.style.left = L + 'px';
            panel.style.top = clampN(Math.round(p.y), 0, window.innerHeight - panel.offsetHeight) + 'px';
            // Rząd ikon zostaje dokładnie tam, gdzie był w zwiniętym panelu – rozwinięcie go nie przesuwa.
            const row = panel.querySelector('.icons');
            if (row && row.firstElementChild) {
                if (!panel.classList.contains('wide')) {
                    row.style.justifyContent = row.style.paddingLeft = '';
                    if (row.offsetParent) iconLeft = row.firstElementChild.offsetLeft; // tylko gdy rząd jest widoczny
                } else if (iconLeft != null) {
                    const compactL = clampN(Math.round(right - COMPACT_W), 0, window.innerWidth - COMPACT_W);
                    row.style.justifyContent = 'flex-start';
                    row.style.paddingLeft = Math.max(0, compactL + iconLeft - L) + 'px';
                }
            }
        }

        // ---- budowa panelu ----
        function build() {
            colBtn = el('div', { class: 'hb', role: 'button' });
            lockBtn = el('div', { class: 'hb lock', role: 'button' });
            const head = el('div', { class: 'ph' }, colBtn,
                el('div', { class: 't' }, 'Panel dodatków', el('small', { text: `by GuerSay · v${VERSION}` })), lockBtn);

            const row = el('div', { class: 'icons' });
            body = el('div', { class: 'body', hidden: true });
            ['fight', 'alarm', 'e2', 'remind', 'expiry', 'set'].forEach((id) => {
                icons[id] = el('div', { class: 'ic', role: 'button', 'data-tip': ICON_TITLES[id], html: ICONS[id] });
                icons[id].addEventListener('click', () => (isOpen && cfg.ui.tab === id ? close() : open(id)));
                row.append(icons[id]);
                panes[id] = el('div', { class: 'pane', hidden: true });
                body.append(panes[id]);
            });
            alarmCnt = el('span', { class: 'cnt' });
            icons.alarm.append(alarmCnt);
            CORNER.filter((c) => c.api.waiting).forEach((c) => { c.rowCnt = el('span', { class: 'cnt' }); icons[c.id].append(c.rowCnt); });
            const updateCnt = el('span', { class: 'cnt' });
            icons.set.append(updateCnt);
            Update.onChange((v) => { updateCnt.textContent = v ? '!' : ''; });

            panel = el('div', { class: 'panel' }, head, row, body);
            layer.append(panel);

            // treść zakładek: na górze włącznik dodatku, pod nim jego ustawienia
            MODULES.forEach((m) => {
                inners[m.id] = el('div');
                offNotes[m.id] = el('div', { class: 'offnote', text: 'Dodatek jest wyłączony – włącz go przełącznikiem powyżej.' });
                panes[m.id].append(moduleSwitch(m, false), offNotes[m.id], inners[m.id]);
                m.api.buildTab(inners[m.id]);
                syncModule(m.id);
            });
            buildSettings(panes.set);
            buildCorner();

            colBtn.addEventListener('click', () => setCollapsed(!P.collapsed));
            lockBtn.addEventListener('click', () => setLocked(!P.locked));
            setCollapsed(P.collapsed, true);
            setLocked(P.locked, true);

            // przeciąganie za nagłówek (gdy kłódka otwarta)
            let drag = null;
            head.addEventListener('pointerdown', (e) => {
                if (e.button !== 0 || P.locked || e.target.closest('.hb')) return;
                const r = panel.getBoundingClientRect();
                drag = { x: e.clientX, y: e.clientY, l: r.left, t: r.top };
                head.setPointerCapture(e.pointerId);
                e.preventDefault();
            });
            head.addEventListener('pointermove', (e) => {
                if (!drag) return;
                const g = gameRect();
                const x = clampN(drag.l + e.clientX - drag.x, 0, window.innerWidth - panel.offsetWidth);
                const y = clampN(drag.t + e.clientY - drag.y, 0, window.innerHeight - panel.offsetHeight);
                const ax = x + (panel.style.width ? panel.offsetWidth - COMPACT_W : 0); // punkt zaczepienia = prawa krawędź
                Object.assign(P, { dx: Math.round(ax - g.left), dy: Math.round(y - g.top), placed: true });
                place();
            });
            const end = () => { if (drag) { drag = null; save(); } };
            head.addEventListener('pointerup', end);
            head.addEventListener('pointercancel', end);

            // panel zawsze mieści się na ekranie (także gdy treść urośnie)
            new ResizeObserver(place).observe(panel);
            window.addEventListener('resize', place);
            panel.style.visibility = 'hidden';
            setInterval(watchGame, 100); // tanie: jedno odczytanie położenia; przestawia panel od razu, gdy gra się przesunie
            place();
            watchGame();
        }

        function buildSettings(pane) {
            oldWarn = el('div', { class: 'box', hidden: true },
                el('b', { text: 'Działają stare skrypty. ' }),
                'Wyłącz w Tampermonkey: „Alarm Obecności”, „Powiadomienia E2 na Discord” i „podsumowanie i weryfikacja walk”, inaczej wszystko działa podwójnie.');
            pane.append(oldWarn, UI.section('Dodatki'));
            MODULES.forEach((m) => {
                homeStatus[m.id] = el('div', { class: 'st' });
                pane.append(el('div', { class: 'mod' }, moduleSwitch(m, true), homeStatus[m.id]));
            });
            Update.buildTab(pane);
            pane.append(
                UI.section('Panel'),
                UI.muted('Kłódka w prawym górnym rogu przypina panel; otwarta pozwala przesunąć go za nagłówek. Strzałki po lewej zwijają panel do samego paska tytułu.'),
                UI.buttons(UI.button('Domyślne miejsce panelu', () => { P.placed = false; setLocked(true); place(); }, { kind: 'grey' })),
            );
        }

        function setCollapsed(v, quiet) {
            P.collapsed = !!v;
            if (!quiet) save();
            panel.classList.toggle('collapsed', P.collapsed);
            colBtn.innerHTML = P.collapsed ? ICONS.expand : ICONS.collapse;
            colBtn.title = P.collapsed ? 'Rozwiń panel' : 'Zwiń panel';
            panel.classList.toggle('wide', isOpen && !P.collapsed);
            place();
        }
        function setLocked(v, quiet) {
            P.locked = !!v;
            if (!quiet) save();
            panel.classList.toggle('locked', P.locked);
            lockBtn.innerHTML = P.locked ? ICONS.lock : ICONS.unlock;
            lockBtn.classList.toggle('on', P.locked);
            lockBtn.title = P.locked ? 'Panel przypięty – kliknij, aby móc go przesunąć' : 'Przeciągnij za nagłówek; kliknij, aby przypiąć';
        }

        function setTab(id) {
            cfg.ui.tab = id;
            save();
            Object.entries(panes).forEach(([k, p]) => { p.hidden = k !== id; });
        }
        function open(id) {
            if (id) setTab(id);
            isOpen = true;
            if (P.collapsed) setCollapsed(false);
            body.hidden = false;
            panel.classList.add('wide');
            place();
            refresh();
        }
        function close() {
            isOpen = false;
            body.hidden = true;
            panel.classList.remove('wide');
            place();
            refresh();
        }

        // ---- dymek ----
        function toast(content, onClick, ms = 8000) {
            if (toastEl) toastEl.remove();
            clearTimeout(toastTimer);
            toastEl = el('div', { class: 'toast', title: 'Kliknij, aby otworzyć' }, ...[].concat(content));
            toastEl.addEventListener('click', () => { toastEl.remove(); onClick && onClick(); });
            layer.append(toastEl);
            const t = toastEl;
            toastTimer = setTimeout(() => { t.style.opacity = '0'; setTimeout(() => t.remove(), 400); }, ms);
        }

        // ---- odświeżanie (licznik, stany ikon, statusy) ----
        function refresh() {
            if (!panel) return;
            let moved = false;
            CORNER.forEach((c) => {
                const hide = !(cfg.modules[c.id] && cfg[c.id].sideIcon);
                if (c.icon.hidden !== hide) { c.icon.hidden = hide; moved = true; }
                if (!cfg.modules[c.id]) c.win.hidden = true;
                c.icon.classList.toggle('on', !c.win.hidden);
            });
            if (moved) placeSide();
            const n = Alarm.getCount();
            const txt = cfg.modules.alarm && n > 0 ? (n > 99 ? '99+' : String(n)) : '';
            if (alarmCnt.textContent !== txt) alarmCnt.textContent = txt;
            CORNER.filter((c) => c.api.waiting).forEach((c) => {
                const k = cfg.modules[c.id] && c.api.waiting() ? String(c.api.waiting()) : '';
                [c.rowCnt, c.cnt].forEach((e) => { if (e.textContent !== k) e.textContent = k; });
            });
            Object.entries(icons).forEach(([id, ic]) => {
                ic.classList.toggle('on', isOpen && cfg.ui.tab === id);
                ic.classList.toggle('off', id !== 'set' && !cfg.modules[id]);
                ic.dataset.tip = ICON_TITLES[id] + (id !== 'set' && !cfg.modules[id] ? '|wyłączony – kliknij, aby włączyć' : '');
            });
            if (!isOpen) return;
            if (cfg.ui.tab === 'set') {
                oldWarn.hidden = !OLD_SCRIPTS.some((s) => document.querySelector(s));
                MODULES.forEach((m) => { homeStatus[m.id].textContent = cfg.modules[m.id] ? m.api.status() : 'Wyłączony'; });
            }
            if (cfg.ui.tab === 'e2' && cfg.modules.e2) E2.render();
        }

        function start() {
            const host = document.createElement('div');
            host.id = 'mga-root';
            host.style.cssText = 'all:initial; position:fixed; inset:0; z-index:1000; pointer-events:none; display:block;';
            const shadow = host.attachShadow({ mode: 'open' });
            shadow.append(el('style', { text: CSS }));
            layer = el('div', { class: 'layer' });
            shadow.append(layer);
            shield(host);
            (document.body || document.documentElement).appendChild(host);

            // Dymek z opisem po najechaniu (zamiast systemowego title, który pojawia się z opóźnieniem)
            const tip = el('div', { class: 'tip' });
            layer.append(tip);
            let tipFor = null, tipTimer = null;
            const hideTip = () => { clearTimeout(tipTimer); tipFor = null; tip.classList.remove('show'); };
            const showTip = (t) => {
                const raw = t.dataset.tip || '';
                const [main, extra] = raw.split('|');
                const i = main.indexOf(' – ');
                tip.innerHTML = (i > 0 ? `<b>${esc(main.slice(0, i))}</b>${esc(main.slice(i + 3))}` : esc(main))
                    + (extra ? `<div class="off">${esc(extra)}</div>` : '');
                const r = t.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
                let y = r.bottom + 6;
                if (y + h > window.innerHeight - 4) y = r.top - h - 6;
                tip.style.left = clampN(Math.round(r.left + r.width / 2 - w / 2), 4, window.innerWidth - w - 4) + 'px';
                tip.style.top = Math.max(4, Math.round(y)) + 'px';
                tip.classList.add('show');
            };
            layer.addEventListener('pointerover', (e) => {
                let t = e.target.closest && e.target.closest('[title], [data-tip]');
                if (!t || t === tipFor) return;
                if (t.hasAttribute('title')) { t.dataset.tip = t.getAttribute('title'); t.removeAttribute('title'); }
                if (!t.dataset.tip) return;
                hideTip(); tipFor = t;
                tipTimer = setTimeout(() => { if (tipFor === t) showTip(t); }, 250);
            });
            layer.addEventListener('pointerout', (e) => {
                if (tipFor && !(e.relatedTarget && tipFor.contains(e.relatedTarget))) hideTip();
            });
            layer.addEventListener('pointerdown', hideTip);

            if (!['fight', 'alarm', 'e2', 'remind', 'expiry', 'set'].includes(cfg.ui.tab)) cfg.ui.tab = 'fight';
            build();
            setTab(cfg.ui.tab);
            refresh();
            setInterval(refresh, 1000);

            // Jednorazowa podpowiedź, gdy obok działają stare skrypty
            setTimeout(() => {
                if (OLD_SCRIPTS.some((s) => document.querySelector(s))) {
                    toast([el('b', { text: 'Panel dodatków: ' }), 'działają też stare skrypty – wyłącz je w Tampermonkey.'], () => open('set'));
                }
            }, 6000);
        }

        return { start, open, close, openFight: () => openWin('fight'), openRemind: () => openWin('remind'), openExpiry: () => openWin('expiry'), toast, refresh };
    })();

    Object.assign(MGA, { Shell });
})();
