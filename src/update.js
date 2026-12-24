(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Update) return;
    const { VERSION, cfg, el, clock, UI } = MGA;

    // =====================================================================
    //  AKTUALIZACJE: porównuje wersję panelu z wersją na GitHubie.
    //  Samą instalację wykonuje Tampermonkey (otwieramy mu link do skryptu).
    // =====================================================================
    const Update = (() => {
        const URL_MAIN = 'https://raw.githubusercontent.com/GuersayMargonem/GuersayDodatki/main/panel.user.js';
        const FIRST_CHECK_MS = 3 * 1000;
        const REPEAT_MS = 3 * 3600 * 1000;
        const listeners = [];
        const statusEl = UI.status();
        const remoteEl = UI.muted('Wersja na GitHubie: jeszcze nie sprawdzono');
        let latest = null; // nowsza wersja, jeśli jest
        let mainBtn = null, againBtn = null;
        // Dla której wersji otwarto już stronę Tampermonkey. Drugie otwarcie po instalacji pokazałoby „Przeinstaluj”
        // (z kasowaniem ustawień), więc zamiast niego proponujemy odświeżenie gry.
        const TRIED_KEY = 'mga.updateTried';
        const triedBefore = GM_getValue(TRIED_KEY, ''); // stan sprzed wczytania tej strony
        let opened = null;
        const stuck = () => !!latest && !opened && triedBefore === latest; // gra odświeżona, a nadal działa stara wersja
        const STUCK_TEXT = () => `Nadal działa ${VERSION}, choć aktualizacja do ${latest} była już otwierana. Jeśli jej nie zatwierdzono, otwórz ją ponownie. `
            + 'Jeśli Tampermonkey pokazuje „Przeinstaluj”, kliknij „Anuluj”: masz na liście dwa panele. Zostaw ten ze swoimi ustawieniami, a drugi usuń.';

        const isNewer = (a, b) => {
            const x = a.split('.').map(Number), y = b.split('.').map(Number);
            for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
            return false;
        };

        const install = () => {
            window.open(URL_MAIN, '_blank', 'noopener');
            opened = latest;
            GM_setValue(TRIED_KEY, latest);
            showButton();
            statusEl.set('Zatwierdź aktualizację w nowej karcie, potem kliknij „Odśwież grę”.');
        };

        const waiting = () => !!latest && opened === latest; // strona otwarta, czekamy na odświeżenie gry
        const showButton = () => {
            if (!mainBtn) return;
            mainBtn.textContent = waiting() ? 'Odśwież grę' : latest ? `Zaktualizuj do ${latest}` : 'Sprawdź aktualizacje';
            againBtn.hidden = !waiting();
        };

        // manual: kliknięcie przycisku. Dymek pokazuje się tylko, gdy automatyczne sprawdzenie znajdzie nowszą wersję.
        async function check({ manual = false } = {}) {
            if (manual) statusEl.set('Sprawdzam…');
            try {
                const r = await fetch(URL_MAIN, { cache: 'no-cache', credentials: 'omit' });
                if (!r.ok) throw new Error('HTTP ' + r.status);
                const m = (await r.text()).match(/^\/\/ @version\s+(\d+\.\d+\.\d+)\s*$/m);
                if (!m) throw new Error('brak numeru wersji');
                const before = latest;
                latest = isNewer(m[1], VERSION) ? m[1] : null;
                showButton();
                remoteEl.textContent = `Wersja na GitHubie: ${m[1]} (sprawdzono ${clock(Date.now())})`;
                console.log(`%c[Panel dodatków by GuerSay] wersja na GitHubie: ${m[1]}, Twoja: ${VERSION}${latest ? ' – dostępna aktualizacja' : ''}`, `color:${latest ? '#f1c40f' : '#7fcf68'}`);
                statusEl.set(stuck() ? STUCK_TEXT() : latest ? `Dostępna jest nowa wersja ${latest}.` : 'Masz najnowszą wersję.', stuck());
                listeners.forEach((fn) => fn(latest));
                if (manual) return;
                if (latest && latest !== before) {
                    MGA.Shell.toast([el('b', { text: `Panel dodatków: na GitHubie jest ${latest}` }), ` (masz ${VERSION}). ${stuck() ? 'Poprzednia próba się nie udała – kliknij, aby zobaczyć, co zrobić.' : 'Kliknij, aby zaktualizować.'}`], () => { MGA.Shell.open('set'); if (!stuck() && !waiting()) install(); });
                }
            } catch (e) {
                console.warn('[Panel dodatków by GuerSay] nie udało się sprawdzić aktualizacji:', e);
                statusEl.set('Nie udało się sprawdzić wersji na GitHubie. Spróbuj później.', true);
            }
        }

        const buildTab = (pane) => {
            mainBtn = UI.button('Sprawdź aktualizacje', () => (waiting() ? location.reload() : latest ? install() : check({ manual: true })));
            againBtn = UI.button('Otwórz aktualizację ponownie', install, { kind: 'grey', title: 'Tylko gdy karta Tampermonkey została zamknięta bez zatwierdzenia' });
            againBtn.hidden = true;
            pane.append(
                UI.section('Aktualizacje'),
                UI.muted(`Twoja wersja: ${VERSION}`),
                remoteEl,
                UI.check('Sprawdzaj automatycznie', 'update.auto', { hint: 'Przy każdym wejściu do gry i co 3 godziny' }),
                UI.buttons(mainBtn, againBtn),
                statusEl,
            );
        };

        const auto = () => { if (cfg.update.auto && !latest) check(); };
        return {
            buildTab, check,
            start: () => { setTimeout(auto, FIRST_CHECK_MS); setInterval(auto, REPEAT_MS); },
            onChange: (fn) => listeners.push(fn),
        };
    })();

    Object.assign(MGA, { Update });
})();
