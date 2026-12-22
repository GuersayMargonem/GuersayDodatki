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

        // manual: kliknięcie przycisku; atStart: wejście do gry (wtedy dymek pokazuje się zawsze)
        async function check({ manual = false, atStart = false } = {}) {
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
                statusEl.set(latest ? `Dostępna jest nowa wersja ${latest}.` : 'Masz najnowszą wersję.');
                listeners.forEach((fn) => fn(latest));
                if (manual) return;
                if (latest && latest !== before) {
                    MGA.Shell.toast([el('b', { text: `Panel dodatków: na GitHubie jest ${latest}` }), ` (masz ${VERSION}). Kliknij, aby zaktualizować.`], () => { MGA.Shell.open('set'); install(); });
                } else if (atStart) {
                    MGA.Shell.toast([el('b', { text: `Panel dodatków ${VERSION}` }), ' – ', el('span', { class: 'ok', text: 'masz najnowszą wersję' }), ` (GitHub: ${m[1]})`], () => MGA.Shell.open('set'));
                }
            } catch (e) {
                console.warn('[Panel dodatków by GuerSay] nie udało się sprawdzić aktualizacji:', e);
                statusEl.set('Nie udało się sprawdzić wersji na GitHubie. Spróbuj później.', true);
            }
        }

        const buildTab = (pane) => {
            mainBtn = UI.button('Sprawdź aktualizacje', () => (latest ? install() : check({ manual: true })));
            pane.append(
                UI.section('Aktualizacje'),
                UI.muted(`Twoja wersja: ${VERSION}`),
                remoteEl,
                UI.check('Sprawdzaj automatycznie', 'update.auto', { hint: 'Przy każdym wejściu do gry i co 3 godziny' }),
                UI.buttons(mainBtn),
                statusEl,
            );
        };

        const auto = (atStart) => { if (cfg.update.auto && !latest) check({ atStart }); };
        return {
            buildTab, check,
            start: () => { setTimeout(() => auto(true), FIRST_CHECK_MS); setInterval(() => auto(false), REPEAT_MS); },
            onChange: (fn) => listeners.push(fn),
        };
    })();

    Object.assign(MGA, { Update });
})();
