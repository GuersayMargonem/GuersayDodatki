(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.News) return;
    const { PAGE, cfg, el, norm, UI } = MGA;

    // =====================================================================
    //  DARMOWE PRZEDMIOTY z okna „Aktualności”.
    //  Gra kupuje od razu po kliknięciu „Kup”, bez pytania – dlatego ruszamy wyłącznie
    //  kafelki „Dla Ciebie” z ceną równą dokładnie 0 SŁ. Pakiety czasowe są zawsze pomijane.
    // =====================================================================
    const News = (() => {
        const FREE_RE = /^0\s*S[ŁL]$/i;
        const CONFIRM_MS = 5000;  // ile czekamy, aż gra oznaczy przedmiot jako odebrany
        const PAUSE_MS = 700;     // odstęp między kolejnymi przedmiotami
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const statusEl = UI.status();
        const listEl = el('div', { class: 'list' });
        const tried = new Set();  // bez ponawiania w kółko, gdy gra odmówi
        let busy = false, lastPanel = null, lastState = '';

        const newsPanel = () => document.querySelector('.news-panel');
        const idOf = (tile) => (tile.className.match(/(?:^|\s)promo-tile-id-(\d+)(?:\s|$)/) || [])[1] || null;
        const isFree = (tile) => {
            const prices = tile.querySelectorAll('.buy-info');
            return tile.matches('.news-classic-tile') && prices.length === 1 && FREE_RE.test(norm(prices[0].textContent));
        };
        const tilesOf = (id) => {
            const p = newsPanel();
            return p ? [...p.querySelectorAll('.promo-tile-id-' + id)] : [];
        };
        const heroLvl = () => { try { return Number(PAGE.Engine.hero.d.lvl) || 0; } catch (e) { return 0; } };
        const itemName = (tpl) => { try { return norm(PAGE.Engine.tpls.getTplByIdAndLoc(tpl, 'o').name); } catch (e) { return ''; } };
        const describe = (tile) => [...tile.querySelectorAll('.item-slot')].map((s) => {
            const tpl = (s.className.match(/(?:^|\s)offer-(\d+)/) || [])[1];
            const n = Number(s.dataset.amount) || 1;
            return (itemName(tpl) || 'przedmiot') + (n > 1 ? ` ×${n}` : '');
        }).join(', ') || 'przedmiot';

        // Darmowe pozycje w otwartym oknie; null = okno zamknięte
        function read() {
            const p = newsPanel();
            if (!p) return null;
            const out = new Map();
            p.querySelectorAll('.news-classic-tile').forEach((tile) => {
                const id = idOf(tile);
                if (!id || out.has(id) || !tilesOf(id).every(isFree)) return;
                const max = Number((norm((tile.querySelector('.requires-level') || {}).textContent).match(/Max Lvl:\s*(\d+)/i) || [])[1]) || 0;
                out.set(id, { id, name: describe(tile), used: tile.classList.contains('is-used'), tooHigh: !!max && heroLvl() > max, max });
            });
            return [...out.values()];
        }
        const available = (list) => (list || []).filter((x) => !x.used && !x.tooHigh);

        function render() {
            const list = read();
            const state = JSON.stringify(list);
            if (state === lastState) return;
            lastState = state;
            listEl.replaceChildren(...(list
                ? (list.length ? list.map((x) => el('div', { class: 'li' }, el('span', { text: x.name }),
                    el('span', { class: x.used ? 'info' : x.tooHigh ? 'warn' : 'ok', text: x.used ? 'odebrane' : x.tooHigh ? `do ${x.max} poziomu` : 'do odebrania' })))
                    : [UI.muted('W oknie nie ma darmowych przedmiotów.')])
                : [UI.muted('Lista pojawi się po otwarciu okna Aktualności.')]));
        }

        // Odbiera jeden przedmiot. Cena jest sprawdzana jeszcze raz tuż przed kliknięciem.
        async function claimOne(id) {
            const tiles = tilesOf(id);
            const tile = tiles.find((t) => !/swiper-slide--clone/.test(t.className));
            if (!tile || !tiles.every(isFree) || tile.classList.contains('is-used')) return false;
            const btns = tile.querySelectorAll('.buy-button-wrapper .button');
            if (btns.length !== 1) return false;
            tried.add(id);
            btns[0].click();
            for (let t = 0; t < CONFIRM_MS; t += 200) {
                await wait(200);
                if (tilesOf(id).some((x) => x.classList.contains('is-used'))) { tried.delete(id); return true; }
            }
            return false;
        }

        // notify: kliknięto poza panelem, więc wynik zawsze pokazuje też dymek
        async function claimAll({ auto = false, notify = false } = {}) {
            if (busy || !cfg.modules.news) return;
            busy = true;
            MGA.Shell.refresh();
            const say = (text, isErr) => {
                statusEl.set(text, isErr);
                if (notify) MGA.Shell.toast([el('b', { text: 'Darmowe przedmioty: ' }), text], () => MGA.Shell.open('news'));
            };
            try {
                if (!newsPanel()) {
                    const btn = document.querySelector('.main-buttons-container .widget-button .news-icon') || document.querySelector('.widget-news-icon');
                    if (!btn) { say('Nie widzę ikonki Aktualności na pasku gry. Otwórz to okno ręcznie i kliknij jeszcze raz.', true); return; }
                    statusEl.set('Otwieram Aktualności…');
                    btn.click();
                    for (let t = 0; t < CONFIRM_MS && !newsPanel(); t += 200) await wait(200);
                    if (!newsPanel()) { say('Okno Aktualności się nie otworzyło. Spróbuj jeszcze raz.', true); return; }
                    await wait(500); // nazwy przedmiotów dochodzą chwilę po oknie
                }
                const todo = available(read()).filter((x) => !auto || !tried.has(x.id));
                if (!todo.length) { say('Nie ma nic darmowego do odebrania.'); return; }
                const done = [], failed = [];
                for (const x of todo) {
                    if (!cfg.modules.news) break;
                    statusEl.set(`Odbieram: ${x.name}…`);
                    (await claimOne(x.id) ? done : failed).push(x.name);
                    render();
                    await wait(PAUSE_MS);
                }
                const parts = [];
                if (done.length) parts.push(`Odebrano: ${done.join(', ')}.`);
                if (failed.length) parts.push(`Gra nie potwierdziła odbioru: ${failed.join(', ')}. Sprawdź komunikat w grze i miejsce w torbie.`);
                statusEl.set(parts.join(' '), !!failed.length);
                if (parts.length) MGA.Shell.toast([el('b', { text: 'Darmowe przedmioty: ' }), parts.join(' ')], () => MGA.Shell.open('news'));
            } finally {
                busy = false;
                MGA.Shell.refresh();
                render();
            }
        }

        // Po otwarciu okna: odbierz (gdy włączone) albo tylko przypomnij
        function watch() {
            if (!cfg.modules.news) { lastPanel = null; return; }
            render();
            const p = newsPanel();
            if (p === lastPanel || busy) return;
            lastPanel = p;
            if (!p) return;
            setTimeout(() => {
                if (busy || !cfg.modules.news || newsPanel() !== p) return;
                const n = available(read()).filter((x) => !tried.has(x.id)).length;
                if (!n) return;
                if (cfg.news.auto) claimAll({ auto: true });
                else MGA.Shell.toast([el('b', { text: `Darmowe przedmioty do odebrania: ${n}. ` }), 'Kliknij, aby odebrać.'], () => claimAll({ notify: true }));
            }, 700);
        }

        const buildTab = (pane) => {
            pane.append(
                UI.buttons(UI.button('Odbierz darmowe przedmioty', () => claimAll())),
                statusEl,
                UI.section('W oknie Aktualności'),
                listEl,
                UI.section('Ustawienia'),
                UI.check('Pokaż ikonkę w rogu mapy', 'news.sideIcon', { hint: 'Kliknięcie od razu odbiera darmowe przedmioty', onChange: () => MGA.Shell.refresh() }),
                UI.check('Odbieraj same po otwarciu Aktualności', 'news.auto', { hint: 'Bez tego dodatek tylko przypomina dymkiem' }),
                UI.muted('Dodatek klika tylko pozycje z ceną 0 SŁ. Płatnych ofert nie rusza.'),
            );
            render();
        };

        return {
            buildTab, read, claimAll,
            isBusy: () => busy,
            start: () => { setInterval(watch, 500); },
            status: () => {
                const list = read();
                return list ? `Do odebrania: ${available(list).length}` : 'Okno Aktualności jest zamknięte';
            },
        };
    })();

    Object.assign(MGA, { News });
})();
