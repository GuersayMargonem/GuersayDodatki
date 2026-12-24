// ==UserScript==
// @name         Margonem NI – Panel dodatków by GuerSay (Alarm · E2→Discord · Walki)
// @name:pl      Margonem NI – Panel dodatków by GuerSay
// @name:en      Margonem NI – Panel dodatków by GuerSay
// @namespace    margonem-pakiet-dodatkow
// @version      4.1.21
// @description  Alarm obecności, powiadomienia Discord, podsumowanie walk, przypomnienia i ważność przedmiotów w jednym oknie. Wszystko w jednym panelu z ikonami.
// @author       GuerSay
// @match        https://*.margonem.pl/*
// @match        https://*.margonem.com/*
// @exclude      https://margonem.pl/*
// @exclude      https://www.margonem.pl/*
// @exclude      https://forum.margonem.pl/*
// @exclude      https://margonem.com/*
// @exclude      https://www.margonem.com/*
// @grant        GM_xmlhttpRequest
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        unsafeWindow
// @connect      discord.com
// @connect      discordapp.com
// @sandbox      JavaScript
// @run-at       document-idle
// @noframes
// @updateURL    https://raw.githubusercontent.com/GuersayMargonem/GuersayDodatki/main/panel.user.js
// @downloadURL  https://raw.githubusercontent.com/GuersayMargonem/GuersayDodatki/main/panel.user.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/core.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/ui.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/alarm.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/e2.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/fight.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/remind.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/expiry.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/update.js
// @require      https://cdn.jsdelivr.net/gh/GuersayMargonem/GuersayDodatki@4.1.21/src/shell.js
// ==/UserScript==

/*
 * Budowa:
 *  - Cały interfejs żyje w Shadow DOM: style gry nie sięgają do środka, a nasze nie wychodzą na zewnątrz.
 *  - Panel dodatków: tytuł, rząd ikon (Walki · Alarm · E2 · Przypomnienia · Ważność przedmiotów · Dodatki). Kliknięcie ikony rozwija panel w dół
 *    z ustawieniami tego dodatku; ponowne kliknięcie zwija. Każdy dodatek ma włącznik.
 *  - Strzałki zwijają panel do paska tytułu, kłódka przypina go w miejscu (domyślnie przypięty obok obszaru gry).
 */
(function () {
    'use strict';

    if (window.__mgaLoaded) return;
    window.__mgaLoaded = true;

    const MGA = window.MGA || {};
    const missing = ['UI', 'Alarm', 'E2', 'Fight', 'Remind', 'Expiry', 'Update', 'Shell'].filter((k) => !MGA[k]);
    if (missing.length) {
        console.error('[Panel dodatków by GuerSay] nie wczytały się pliki z src/, brakuje: ' + missing.join(', '));
        return;
    }
    const { VERSION, Alarm, E2, Fight, Remind, Expiry, Update, Shell } = MGA;

    // =====================================================================
    //  START – czekamy, aż gra zbuduje interfejs
    // =====================================================================
    const isGamePage = () => !!document.querySelector('.game-window-positioner, #GAME_CANVAS, .interface-layer');
    const t0 = Date.now();
    const boot = setInterval(() => {
        if (!isGamePage()) {
            if (Date.now() - t0 > 60000) clearInterval(boot);
            return;
        }
        clearInterval(boot);
        const step = (name, fn) => { try { fn(); } catch (e) { console.error(`[Dodatki] błąd przy starcie (${name}):`, e); } };
        step('okno', Shell.start);
        step('alarm', () => { Alarm.start(); Alarm.onCount(Shell.refresh); });
        step('E2', E2.start);
        step('walki', Fight.start);
        step('przypomnienia', Remind.start);
        step('ważność przedmiotów', Expiry.start);
        step('aktualizacje', Update.start);
        console.log(`%c[Panel dodatków by GuerSay] v${VERSION} uruchomiony`, 'color:#7fcf68');
    }, 300);
})();
