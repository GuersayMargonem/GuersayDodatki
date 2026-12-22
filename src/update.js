(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Update) return;
    const { VERSION, cfg, el, UI } = MGA;

    // =====================================================================
    //  AKTUALIZACJE: porównuje wersję panelu z wersją na GitHubie.
    //  Samą instalację wykonuje Tampermonkey (otwieramy mu link do skryptu).
    // =====================================================================
    const Update = (() => {
        const URL_MAIN = 'https://raw.githubusercontent.com/GuersayMargonem/GuersayDodatki/main/panel.user.js';
        const FIRST_CHECK_MS = 10 * 1000;
        const REPEAT_MS = 3 * 3600 * 1000;
        const listeners = [];
        const statusEl = UI.status();
        let latest = null; // nowsza wersja, jeśli jest
        let mainBtn = null;

        const isNewer = (a, b) => {
            const x = a.split('.').map(Number), y = b.split('.').map(Number);
            for (let i = 0; i < 3; i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) > (y[i] || 0);
            return false;
        };

        const install = () => {
            window.open(URL_MAIN, '_blank', 'noopener');
            statusEl.set('Zatwierdź aktualizację w nowej karcie, potem odśwież grę (F5).');
        };

        const showButton = () => { if (mainBtn) mainBtn.textContent = latest ? `Zaktualizuj do ${latest}` : 'Sprawdź aktualizacje'; };

        async function check(manual) {
            if (manual) statusEl.set('Sprawdzam…');
            try {
                const r = await fetch(URL_MAIN, { cache: 'no-cache', credentials: 'omit' });
                if (!r.ok) throw new Error('HTTP ' + r.status);
                const m = (await r.text()).match(/^\/\/ @version\s+(\d+\.\d+\.\d+)\s*$/m);
                if (!m) throw new Error('brak numeru wersji');
                const before = latest;
                latest = isNewer(m[1], VERSION) ? m[1] : null;
                showButton();
                statusEl.set(latest ? `Dostępna jest nowa wersja ${latest}.` : 'Masz najnowszą wersję.');
                listeners.forEach((fn) => fn(latest));
                if (latest && latest !== before) {
                    console.log(`%c[Panel dodatków] dostępna nowa wersja: ${latest} (masz ${VERSION})`, 'color:#f1c40f');
                    if (!manual) MGA.Shell.toast([el('b', { text: `Panel dodatków ${latest}` }), ' – jest nowa wersja. Kliknij, aby zaktualizować.'], () => { MGA.Shell.open('set'); install(); });
                }
            } catch (e) {
                console.warn('[Panel dodatków] nie udało się sprawdzić aktualizacji:', e);
                if (manual) statusEl.set('Nie udało się sprawdzić. Spróbuj później.', true);
            }
        }

        const buildTab = (pane) => {
            mainBtn = UI.button('Sprawdź aktualizacje', () => (latest ? install() : check(true)));
            pane.append(
                UI.section('Aktualizacje'),
                UI.muted(`Twoja wersja: ${VERSION}`),
                UI.check('Sprawdzaj automatycznie', 'update.auto', { hint: 'Po wejściu do gry i co 3 godziny' }),
                UI.buttons(mainBtn),
                statusEl,
            );
        };

        const auto = () => { if (cfg.update.auto && !latest) check(false); };
        return {
            buildTab, check,
            start: () => { setTimeout(auto, FIRST_CHECK_MS); setInterval(auto, REPEAT_MS); },
            onChange: (fn) => listeners.push(fn),
        };
    })();

    Object.assign(MGA, { Update });
})();
