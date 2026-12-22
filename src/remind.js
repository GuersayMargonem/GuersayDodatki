(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Remind) return;
    const { el, norm, clock, UI, Alarm } = MGA;

    // =====================================================================
    //  PRZYPOMNIENIA: „za 30 minut” albo „o 20:00”, jednorazowe lub powtarzane.
    //  Lista leży w osobnym zapisie i jest czytana na nowo przed każdą zmianą,
    //  żeby dwie otwarte karty z grą nie kasowały sobie przypomnień.
    // =====================================================================
    const Remind = (() => {
        const KEY = 'mga.reminders';
        const MIN = 60 * 1000, MAX_MIN = 7 * 24 * 60, MAX_ITEMS = 50, TOAST_MS = 60 * 1000;
        const valid = (x) => x && typeof x === 'object' && typeof x.id === 'string' && Number.isFinite(x.due);
        // { id, text, due, every: minuty | 'day' | 0, done, last: kiedy ostatnio przypomniano }
        const read = () => { const a = GM_getValue(KEY, []); return Array.isArray(a) ? a.filter(valid) : []; };
        const write = (list) => GM_setValue(KEY, list);
        const change = (fn) => { const list = read(); write(fn(list) || list); render(); MGA.Shell.refresh(); };

        const nextDay = (t) => { const d = new Date(t); d.setDate(d.getDate() + 1); return d.getTime(); }; // także przy zmianie czasu
        const nextDue = (x, now) => {
            let t = x.due;
            if (x.every === 'day') while (t <= now) t = nextDay(t);
            else t += Math.ceil((now + 1 - t) / (x.every * MIN)) * x.every * MIN;
            return t;
        };
        const atTime = (hhmm) => {
            const m = /^(\d{1,2}):(\d{2})/.exec(hhmm);
            if (!m || +m[1] > 23 || +m[2] > 59) return null;
            const d = new Date();
            d.setHours(+m[1], +m[2], 0, 0);
            return d.getTime() > Date.now() ? d.getTime() : nextDay(d.getTime());
        };
        const left = (ms) => {
            const s = Math.max(0, Math.ceil(ms / 1000)), h = Math.floor(s / 3600), m = Math.floor(s % 3600 / 60);
            const pad = (n) => String(n).padStart(2, '0');
            return h ? `${h}:${pad(m)}:${pad(s % 60)}` : `${m}:${pad(s % 60)}`;
        };
        const when = (t) => (new Date(t).toDateString() === new Date().toDateString() ? '' : new Date(t).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit' }) + ' ') + clock(t);
        const everyText = (e) => (e === 'day' ? 'codziennie' : e ? `co ${e} min` : '');

        // ---- przypominanie ----
        async function ring() {
            if (await Alarm.playSound('remind')) return;
            const later = () => { ['pointerdown', 'keydown'].forEach((e) => document.removeEventListener(e, later, true)); Alarm.playSound('remind'); };
            ['pointerdown', 'keydown'].forEach((e) => document.addEventListener(e, later, true)); // dźwięk zablokowany do pierwszego kliknięcia
        }
        const seen = new Map(read().map((x) => [x.id, x.last || 0])); // co ta karta już pokazała
        function tick() {
            if (!MGA.cfg.modules.remind) return;
            const now = Date.now(), list = read();
            const due = list.filter((x) => !x.done && x.due <= now);
            if (due.length) {
                due.forEach((x) => { x.last = x.due; if (x.every) x.due = nextDue(x, now); else x.done = true; });
                write(list);
                ring();
            }
            const news = list.filter((x) => x.last && x.last !== seen.get(x.id)); // także te, które odpaliła inna karta
            list.forEach((x) => seen.set(x.id, x.last || 0));
            if (news.length) {
                MGA.Shell.toast(['⏰ ', el('b', { text: news.map((x) => x.text + (now - x.last > MIN ? ` (${when(x.last)})` : '')).join(' · ') })],
                    () => MGA.Shell.openRemind(), TOAST_MS);
                MGA.Shell.refresh();
            }
            render(list);
        }

        // ---- okienko (otwierane ikonką w rogu mapy) ----
        const listEl = el('div', { class: 'list' });
        let shape = null, timers = [];
        function render(list = read()) {
            const now = Date.now();
            const key = JSON.stringify(list);
            if (key !== shape) {
                shape = key;
                timers = [];
                const sorted = list.slice().sort((a, b) => (b.done ? 1 : 0) - (a.done ? 1 : 0) || a.due - b.due);
                listEl.replaceChildren(...(sorted.length ? sorted.map((x) => {
                    const t = el('span', { class: x.done ? 'warn' : 'info' });
                    timers.push([t, x]);
                    const small = (text, title, fn) => UI.button(text, fn, { kind: 'grey', title });
                    return el('div', { class: 'li rem' },
                        el('span', { class: 'lbl' }, x.text, el('span', { class: 'hint' }, [when(x.due), everyText(x.every)].filter(Boolean).join(' · '))),
                        t,
                        x.done && small('+5 min', 'Przypomnij jeszcze raz za 5 minut', () => change((l) => l.forEach((y) => { if (y.id === x.id) Object.assign(y, { due: Date.now() + 5 * MIN, done: false }); }))),
                        small(x.done ? 'OK' : '✕', x.done ? 'Usuń z listy' : 'Usuń przypomnienie', () => change((l) => l.filter((y) => y.id !== x.id))));
                }) : [UI.muted('Nie masz żadnych przypomnień.')]));
            }
            timers.forEach(([t, x]) => { t.textContent = x.done ? 'minęło' : left(x.due - now); });
        }

        const buildView = (pane) => {
            const status = UI.status();
            const text = el('input', { class: 'input', type: 'text', maxlength: 120, placeholder: 'O czym przypomnieć? Np. sprawdź aukcję', 'aria-label': 'Treść przypomnienia' });
            const mode = el('select', { class: 'input', 'aria-label': 'Kiedy' },
                el('option', { value: 'in', text: 'Za ile minut' }), el('option', { value: 'at', text: 'O godzinie' }));
            const mins = el('input', { class: 'input', type: 'number', min: 1, max: MAX_MIN, value: 30, 'aria-label': 'Liczba minut' });
            const hour = el('input', { class: 'input', type: 'time', 'aria-label': 'Godzina', style: 'color-scheme:dark' });
            const again = el('input', { type: 'checkbox' });
            const againTxt = el('span', { class: 'lbl' });
            const quick = UI.buttons(...[5, 15, 30, 60].map((n) => UI.button(`${n} min`, () => { mins.value = n; sync(); }, { kind: 'grey' })));
            const sync = () => {
                const at = mode.value === 'at';
                mins.hidden = quick.hidden = at;
                hour.hidden = !at;
                againTxt.textContent = at ? 'Powtarzaj codziennie' : `Powtarzaj co ${Number(mins.value) || '…'} min`;
            };
            mode.addEventListener('change', sync);
            mins.addEventListener('input', sync);
            const add = () => {
                const at = mode.value === 'at', n = Number(mins.value);
                if (!at && !(Number.isInteger(n) && n >= 1 && n <= MAX_MIN)) { status.set(`Podaj liczbę minut od 1 do ${MAX_MIN}.`, true); return; }
                const due = at ? atTime(hour.value) : Date.now() + n * MIN;
                if (!due) { status.set('Podaj godzinę, np. 20:00.', true); return; }
                if (read().length >= MAX_ITEMS) { status.set(`Lista jest pełna (${MAX_ITEMS}). Usuń coś, żeby dodać nowe.`, true); return; }
                const item = { id: Date.now().toString(36) + Math.random().toString(36).slice(2, 7), text: norm(text.value) || 'Przypomnienie', due, every: again.checked ? (at ? 'day' : n) : 0, done: false, last: 0 };
                change((l) => { l.push(item); });
                text.value = '';
                status.set(`Dodano. Przypomnę: ${when(due)}.`);
            };
            [text, mins, hour].forEach((i) => i.addEventListener('keydown', (e) => { if (e.key === 'Enter') add(); }));
            sync();
            pane.append(
                UI.section('Nowe przypomnienie'),
                text,
                el('div', { class: 'row static' }, mode, mins, hour),
                quick,
                el('label', { class: 'row' }, again, againTxt),
                UI.buttons(UI.button('Dodaj', add), UI.button('▶ Dźwięk', () => Alarm.playSound('remind'), { kind: 'grey', title: 'Posłuchaj dźwięku przypomnienia' })),
                status,
                UI.section('Twoje przypomnienia'),
                listEl,
                UI.muted('Działają, gdy gra jest otwarta (może być w innej karcie). Spóźnione pokażą się po wejściu do gry. Głośność jest taka jak w alarmie obecności.'),
            );
            render();
        };

        // Zakładka w panelu: same ustawienia
        const buildTab = (pane) => {
            pane.append(
                UI.buttons(UI.button('Otwórz przypomnienia', () => MGA.Shell.openRemind())),
                UI.section('Ustawienia'),
                UI.check('Pokaż ikonkę w rogu mapy', 'remind.sideIcon', { hint: 'Otwiera i zamyka okienko z przypomnieniami', onChange: () => MGA.Shell.refresh() }),
                UI.muted('Czerwona liczba przy ikonce mówi, ile przypomnień minęło i czeka na „OK”.'));
        };

        return {
            buildTab, buildView, render: () => render(),
            start: () => { tick(); setInterval(tick, 1000); },
            waiting: () => read().filter((x) => x.done).length, // minęły, a gracz ich jeszcze nie odhaczył
            status: () => { const l = read().filter((x) => !x.done).sort((a, b) => a.due - b.due); return l.length ? `Najbliższe: ${l[0].text} (${when(l[0].due)})` : 'Brak przypomnień'; },
        };
    })();

    Object.assign(MGA, { Remind });
})();
