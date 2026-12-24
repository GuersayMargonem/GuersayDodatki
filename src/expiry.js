(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Expiry) return;
    const { PAGE, WORLD, cfg, save, el, clock, UI } = MGA;

    // =====================================================================
    //  WAŻNOŚĆ PRZEDMIOTÓW: które przedmioty postaci straciły ważność albo niedługo ją stracą.
    //  Tylko odczyt: termin leży w danych przedmiotu jako „expires=<sekundy>”. Dodatek niczego nie usuwa ani nie używa.
    // =====================================================================
    const Expiry = (() => {
        const KEY = 'mga.expirySeen';
        const MIN = 60 * 1000, HOUR = 60 * MIN, DAY = 24 * HOUR;
        const TICK_MS = 5000, TOAST_MS = 20 * 1000, KEEP_SEEN = 90 * DAY, DAYS = [1, 3, 7, 14, 30];

        // null = gra jeszcze nie wczytała przedmiotów albo nie da się ich odczytać
        let total = 0;
        function read() {
            let items;
            try { items = Array.from(PAGE.Engine.items.fetchLocationItems('g') || []); } catch (e) { total = 0; return null; }
            total = items.length;
            if (!total) return null;
            const now = Date.now(), out = [];
            items.forEach((i) => {
                const m = i && typeof i.stat === 'string' && /(?:^|;)expires=(\d+)/.exec(i.stat);
                if (!m || !+m[1]) return;
                const t = +m[1] * 1000;
                out.push({ id: String(i.id), name: String(i.name || 'Przedmiot'), t, state: t <= now ? 'expired' : t - now <= cfg.expiry.days * DAY ? 'soon' : 'ok' });
            });
            return out.sort((a, b) => a.t - b.t);
        }

        const date = (t) => new Date(t).toLocaleDateString('pl-PL', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + clock(t);
        const left = (ms) => {
            if (ms >= 2 * DAY) return `${Math.floor(ms / DAY)} dni`;
            if (ms >= HOUR) return `${Math.floor(ms / HOUR)} godz.`;
            return `${Math.max(1, Math.ceil(ms / MIN))} min`;
        };
        const names = (l) => l.slice(0, 3).map((x) => x.name).join(', ') + (l.length > 3 ? ` i jeszcze ${l.length - 3}` : '');

        // ---- dymek: raz na przedmiot, gdy zbliża się termin, i raz, gdy minie (także po odświeżeniu gry) ----
        const seenKey = (x) => `${WORLD}:${x.id}:${x.state}`;
        function notify(list) {
            const now = Date.now(), old = GM_getValue(KEY, {}) || {};
            const fresh = list.filter((x) => x.state !== 'ok' && old[seenKey(x)] !== x.t);
            if (!fresh.length) return;
            const seen = Object.fromEntries(Object.entries(old).filter(([, t]) => now - t < KEEP_SEEN));
            list.filter((x) => x.state !== 'ok').forEach((x) => { seen[seenKey(x)] = x.t; });
            GM_setValue(KEY, seen);
            const gone = fresh.filter((x) => x.state === 'expired'), soon = fresh.filter((x) => x.state === 'soon');
            MGA.Shell.toast([
                gone.length && el('div', {}, '⌛ Straciło ważność: ', el('b', { text: names(gone) })),
                soon.length && el('div', {}, '⏳ Niedługo straci ważność: ', el('b', { text: names(soon) })),
            ].filter(Boolean), () => MGA.Shell.openExpiry(), TOAST_MS);
        }

        // ---- podświetlenie nieważnych w torbie: sam styl dla klas „item-id-…” gry, bez zmieniania jej elementów ----
        let styleEl = null;
        function mark() {
            const ids = cfg.modules.expiry && cfg.expiry.mark ? (last || []).filter((x) => x.state === 'expired' && /^\d+$/.test(x.id)).map((x) => x.id) : [];
            const css = ids.length ? ids.map((id) => `.item.item-id-${id}::after`).join(',')
                + '{content:"" !important;display:block !important;position:absolute !important;inset:0 !important;width:auto !important;height:auto !important;'
                + 'box-sizing:border-box !important;border:2px solid #ff3b30 !important;background:rgba(255,40,30,.28) !important;'
                + 'box-shadow:0 0 6px 1px rgba(255,59,48,.9) !important;pointer-events:none !important;z-index:5 !important;}' : '';
            if (!styleEl) {
                if (!css) return;
                styleEl = el('style', { id: 'mga-expiry-mark' });
                document.head.append(styleEl);
            }
            if (styleEl.textContent !== css) styleEl.textContent = css;
        }

        let last = null, lastTotal = -1;
        function tick() {
            if (!cfg.modules.expiry) return;
            last = read();
            // zaraz po wejściu gra dokłada przedmioty partiami – powiadamiamy, gdy ich liczba przestanie się zmieniać
            if (last && total === lastTotal && cfg.expiry.toast) notify(last);
            lastTotal = total;
            render();
            mark();
            MGA.Shell.refresh();
        }

        // ---- okienko (otwierane ikonką w rogu mapy) ----
        const listEl = el('div');
        let shape = null;
        function render() {
            const now = Date.now();
            const rows = last && last.map((x) => [x, x.state === 'expired' ? 'nieważny' : left(x.t - now)]);
            const key = JSON.stringify(rows);
            if (key === shape) return;
            shape = key;
            if (!rows) { listEl.replaceChildren(UI.muted('Nie widzę jeszcze przedmiotów postaci. Lista pojawi się, gdy gra je wczyta.')); return; }
            const group = (title, state, cls, empty) => {
                const l = rows.filter(([x]) => x.state === state);
                if (!l.length && !empty) return [];
                return [UI.section(`${title} (${l.length})`), l.length ? el('div', { class: 'list' }, l.map(([x, txt]) => el('div', { class: 'li rem' },
                    el('span', { class: 'lbl' }, x.name, el('span', { class: 'hint', text: (state === 'expired' ? 'stracił ważność ' : 'ważny do ') + date(x.t) })),
                    el('span', { class: cls, text: txt })))) : UI.muted(empty)];
            };
            listEl.replaceChildren(
                ...group('Nieważne', 'expired', 'warn', 'Nie masz nieważnych przedmiotów.'),
                ...group('Niedługo stracą ważność', 'soon', 'soon'),
                ...group('Ważne', 'ok', 'info'));
        }
        const buildView = (pane) => {
            pane.append(listEl, UI.muted('Lista obejmuje przedmioty postaci (torby i ekwipunek), które mają termin ważności. Bez depozytu.'));
            render();
        };

        // Zakładka w panelu: same ustawienia
        const buildTab = (pane) => {
            if (!DAYS.includes(cfg.expiry.days)) cfg.expiry.days = 7;
            const days = el('select', { class: 'input', 'aria-label': 'Ile wcześniej ostrzegać' },
                DAYS.map((n) => el('option', { value: n, text: n === 1 ? '1 dzień wcześniej' : `${n} dni wcześniej` })));
            days.value = String(cfg.expiry.days);
            days.addEventListener('change', () => { cfg.expiry.days = Number(days.value); save(); tick(); });
            pane.append(
                UI.buttons(UI.button('Otwórz listę przedmiotów', () => MGA.Shell.openExpiry())),
                UI.section('Ustawienia'),
                el('div', { class: 'row static' }, el('span', { class: 'lbl', text: 'Ostrzegaj' }), days),
                UI.check('Pokaż dymek', 'expiry.toast', { hint: 'Raz, gdy zbliża się termin, i raz, gdy przedmiot straci ważność' }),
                UI.check('Podświetl nieważne przedmioty w torbie', 'expiry.mark', { hint: 'Czerwona ramka na przedmiocie, który stracił ważność', onChange: mark }),
                UI.check('Pokaż ikonkę w rogu mapy', 'expiry.sideIcon', { hint: 'Otwiera i zamyka okienko z listą', onChange: () => MGA.Shell.refresh() }),
                UI.muted('Czerwona liczba przy ikonce to przedmioty nieważne i te, które niedługo stracą ważność. Dodatek niczego nie usuwa.'));
        };

        const count = (state) => (last || []).filter((x) => x.state === state).length;
        return {
            buildTab, buildView,
            disable: mark, // zdejmuje podświetlenie
            render: () => { last = read(); render(); mark(); },
            start: () => { tick(); setInterval(tick, TICK_MS); },
            waiting: () => count('expired') + count('soon'),
            status: () => (last ? `Nieważne: ${count('expired')} · niedługo: ${count('soon')}` : 'Czekam na przedmioty z gry'),
        };
    })();

    Object.assign(MGA, { Expiry });
})();
