(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.UI) return;
    const { cfg, save, el } = MGA;

    // =====================================================================
    //  WYGLĄD (wewnątrz Shadow DOM – nie zależy od CSS gry)
    //  Panel: ciemnoszare, lekko przezroczyste tło, zaokrąglone rogi, tytuł na środku,
    //  rząd ikon dodatków; po kliknięciu ikony panel rozwija się w dół z jej ustawieniami.
    // =====================================================================
    const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.layer { position: fixed; inset: 0; pointer-events: none; font: 12px/1.4 Arial, Helvetica, sans-serif; color: #d6d9de; }

/* --- panel --- */
.panel { position: absolute; pointer-events: auto; width: 236px; display: flex; flex-direction: column;
  background: rgba(32, 34, 38, .96); border: 1px solid #4b4f57; border-radius: 10px;
  box-shadow: 0 0 0 1px rgba(0,0,0,.55), 0 6px 18px rgba(0,0,0,.55); }
.panel.wide { width: 410px; }
.ph { display: flex; align-items: center; gap: 2px; height: 38px; padding: 0 6px; flex: none; user-select: none; }
.panel:not(.locked) .ph { cursor: move; }
.ph .t { flex: 1; min-width: 0; text-align: center; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  color: #fff; font-weight: bold; font-size: 13px; line-height: 15px; }
.ph .t small { display: block; line-height: 12px; color: #8d939c; font-weight: normal; font-size: 10px; }
.hb { width: 24px; height: 24px; flex: none; display: flex; align-items: center; justify-content: center; border-radius: 6px;
  color: #aeb4bd; cursor: pointer; }
.hb:hover { background: #3a3d44; color: #fff; }
.hb svg { width: 15px; height: 15px; }
.hb.lock.on { color: #5b9bff; }

.icons { display: flex; justify-content: center; gap: 2px; padding: 0 8px 8px; flex: none; }
.panel.collapsed .icons, .panel.collapsed .body { display: none; }
.ic { position: relative; width: 34px; height: 32px; flex: none; display: flex; align-items: center; justify-content: center;
  border: 1px solid transparent; border-radius: 8px; color: #cdd2d9; cursor: pointer; }
.ic:hover { background: #363940; color: #fff; }
.ic.on { background: #3d414a; border-color: #5f6672; color: #fff; }
.ic svg { width: 19px; height: 19px; }
.ic.off svg { opacity: .32; }
.ic.off::after { content: ''; position: absolute; left: 8px; right: 8px; top: 50%; height: 2px; background: #e5483c;
  transform: rotate(-35deg); border-radius: 1px; opacity: 1; }
/* ikonki w rogu mapy */
.side { position: absolute; pointer-events: auto; width: 36px; height: 36px; display: flex; align-items: center; justify-content: center;
  background: rgba(32, 34, 38, .92); border: 1px solid #4b4f57; border-radius: 9px; box-shadow: 0 2px 8px rgba(0,0,0,.55);
  color: #cdd2d9; cursor: pointer; user-select: none; }
.side:hover { background: #363940; color: #fff; }
.side.on { background: #3d414a; border-color: #5b9bff; color: #fff; }
.side svg { width: 20px; height: 20px; pointer-events: none; }
.side .cnt { position: absolute; right: -5px; top: -6px; pointer-events: none; }
.ic .cnt { position: absolute; right: -3px; top: -4px; }
.cnt { min-width: 16px; height: 16px; padding: 0 4px; border-radius: 8px; background: #d93b30; box-shadow: 0 0 0 2px rgba(32,34,38,.96);
  color: #fff; font: bold 10px/16px Arial, sans-serif; text-align: center; }
.cnt:empty { display: none; }

.body { border-top: 1px solid #3d4047; padding: 8px 10px 10px; overflow: auto; overflow-wrap: anywhere;
  max-height: min(520px, calc(100vh - 110px)); }
/* okno podsumowania walk (pod ikonką w rogu mapy) */
.win { position: absolute; pointer-events: auto; width: 430px; max-width: calc(100vw - 16px); display: flex; flex-direction: column;
  background: rgba(32, 34, 38, .97); border: 1px solid #4b4f57; border-radius: 10px; box-shadow: 0 0 0 1px rgba(0,0,0,.55), 0 6px 18px rgba(0,0,0,.55); }
.win .ph { height: 32px; padding-left: 30px; }
.win .body { flex: 0 1 auto; min-height: 0; max-height: 560px; }
.win[hidden], .body[hidden] { display: none; }
.pane[hidden] { display: none; }

/* --- kontrolki --- */
.sec { margin: 10px 0 5px; padding-bottom: 3px; border-bottom: 1px solid #3d4047; color: #9fc0ff; font-weight: bold; font-size: 11px;
  text-transform: uppercase; letter-spacing: .4px; }
.sec:first-child { margin-top: 2px; }
.row { display: flex; align-items: flex-start; gap: 8px; padding: 3px 0; cursor: pointer; }
.row.static { cursor: default; align-items: center; }
.row .lbl { flex: 1; min-width: 0; }
.hint { display: block; color: #8d939c; font-size: 11px; }
.muted { color: #8d939c; font-size: 11px; }
input[type=checkbox] { appearance: none; -webkit-appearance: none; flex: none; width: 14px; height: 14px; margin: 1px 0 0;
  border: 1px solid #7d838c; border-radius: 3px; background: #1b1d20; cursor: pointer; position: relative; }
input[type=checkbox]:checked { background: #3f7be0; border-color: #6d9cf0; }
input[type=checkbox]:checked::after { content: ''; position: absolute; left: 4px; top: 1px; width: 4px; height: 8px;
  border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg); }
/* przełącznik wł./wył. dodatku */
input.sw { width: 32px; height: 18px; margin: 0; border: 0; border-radius: 9px; background: #4d525a; transition: background .15s; }
input.sw::after { content: ''; position: absolute; left: 2px; top: 2px; width: 14px; height: 14px; border-radius: 50%;
  background: #e8eaed; border: 0; transform: none; transition: left .15s; }
input.sw:checked { background: #3f9b4f; }
input.sw:checked::after { left: 16px; width: 14px; height: 14px; border: 0; transform: none; }
.modsw { align-items: center; padding: 6px 8px; margin-bottom: 6px; border-radius: 7px; background: #2a2d32; border: 1px solid #3d4047; }
.modsw b { color: #fff; }
.offnote { margin: 6px 0; color: #e0a45a; font-size: 11px; }
input[type=range] { flex: 1; accent-color: #3f7be0; }
.input, textarea { width: 100%; min-width: 0; padding: 4px 7px; border: 1px solid #4b4f57; border-radius: 6px; background: #1b1d20; color: #eee;
  font: 12px Arial, sans-serif; user-select: text; }
.input:focus, textarea:focus { outline: none; border-color: #5b9bff; }
.savebox { margin: 0 0 8px; padding: 5px 8px; border: 1px solid #3d4047; border-radius: 7px; background: #2a2d32; }
.grid2 { display: grid; grid-template-columns: 1fr 1fr; column-gap: 12px; }
.tag { display: inline-block; padding: 0 5px; border: 1px solid #555a63; border-radius: 4px; color: #bfc4cb; font-size: 10px; font-weight: normal; }
select.input { flex: none; width: 150px; cursor: pointer; }
[hidden] { display: none; }
textarea { height: 150px; resize: vertical; font: 11px Consolas, monospace; }
.btns { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; align-items: center; }
.btn { flex: none; height: 24px; padding: 0 10px; border: 1px solid #2f63c4; border-radius: 6px; cursor: pointer;
  background: #3f7be0; color: #fff; font: bold 11px Arial, sans-serif; white-space: nowrap; }
.btn:hover { background: #4d89ee; }
.btn.grey { background: #3a3d44; border-color: #555a63; color: #e4e6ea; }
.btn.grey:hover { background: #454952; }
.btn.red { background: #a8352c; border-color: #c4483e; }
.status { min-height: 16px; margin-top: 4px; font-size: 11px; color: #7fd48c; }
.status.err { color: #ff7a6b; }
.big { font-size: 20px; font-weight: bold; color: #fff; }
.big.on { color: #ff6b5b; }
.box { margin: 4px 0 8px; padding: 6px 8px; border: 1px solid #8a3a30; border-radius: 7px; background: rgba(140,40,30,.25); color: #ffb4a8; }
.box b { color: #fff; }
.mod { padding: 4px 0; }
.mod .st { margin: -2px 0 4px 8px; color: #8d939c; font-size: 11px; }
.list .li { display: flex; justify-content: space-between; gap: 8px; padding: 2px 0; border-bottom: 1px solid #2c2f34; }
.list .li.yellow { color: #ffd84a; }

.list .li.rem { align-items: center; }
.rem .lbl { flex: 1; min-width: 0; overflow-wrap: anywhere; }
.btns[hidden] { display: none; }
.rem .btn { height: 20px; padding: 0 7px; }

/* --- walka --- */
.seg { display: flex; gap: 3px; align-items: center; margin-bottom: 8px; }
.tab { flex: none; height: 24px; padding: 0 9px; border: 1px solid #44484f; border-radius: 6px; background: #2a2d32; color: #aeb4bd;
  font: bold 11px Arial, sans-serif; cursor: pointer; white-space: nowrap; }
.tab:hover { color: #fff; }
.tab.on { background: #3d414a; border-color: #6b727e; color: #fff; }
.seg .sp { flex: 1; }
.ttl { color: #fff; font-weight: bold; }
.ok { color: #7fd48c; } .warn { color: #ff8a7a; } .info { color: #9cc3ff; } .soon { color: #e0a45a; }
.tbl-wrap { overflow-x: auto; margin-top: 6px; }
table { border-collapse: collapse; width: 100%; font-size: 11px; }
th { color: #fff; text-align: left; padding: 3px 4px; border-bottom: 1px solid #555a63; }
td { padding: 2px 4px; border-bottom: 1px solid #2c2f34; vertical-align: top; }
td:first-child { color: #9aa0a8; }
ul { margin: 4px 0; padding-left: 16px; } li { margin: 2px 0; }
code { font: 10px Consolas, monospace; color: #b5bac2; }
details { margin-top: 6px; } summary { cursor: pointer; color: #bfc4cb; }
.hist { padding: 4px 4px; border-bottom: 1px solid #2c2f34; border-radius: 4px; cursor: pointer; }
.hist:hover { background: #2c2f35; }

/* --- dymek po walce --- */
.tip { position: absolute; z-index: 5; max-width: 220px; padding: 5px 8px; pointer-events: none;
  background: rgba(14,15,17,.97); border: 1px solid #4b4f57; border-radius: 7px; box-shadow: 0 4px 12px rgba(0,0,0,.6);
  color: #c9ced5; font: 11px/1.35 Arial, sans-serif; opacity: 0; transition: opacity .12s; }
.tip.show { opacity: 1; }
.tip b { display: block; color: #fff; font-size: 12px; }
.tip .off { color: #e0a45a; }
.toast { position: absolute; left: 50%; bottom: 110px; transform: translateX(-50%); max-width: 480px; pointer-events: auto;
  padding: 8px 14px; background: rgba(32,34,38,.97); border: 1px solid #4b4f57; border-radius: 10px; box-shadow: 0 6px 18px rgba(0,0,0,.6);
  color: #d6d9de; cursor: pointer; transition: opacity .3s; }
.toast b { color: #fff; }
`;

    // Ikony (obrys, kolor bierze się z tekstu)
    const svg = (d, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${extra}<path d="${d}"/></svg>`;
    const ICONS = {
        // skrzyżowane miecze
        fight: svg('M4 4l10 10M12.5 16.5l4-4M15.5 15.5l4 4M20 4L10 14M7.5 12.5l4 4M8.5 15.5l-4 4'),
        // gracze
        alarm: svg('M3.5 19c0-3.2 2.5-5 5.5-5s5.5 1.8 5.5 5M16 5.6a3 3 0 0 1 0 5.8M17.5 14.2c1.9.6 3 2.2 3 4.8', '<circle cx="9" cy="8" r="3.2"/>'),
        // wysyłka na Discord (papierowy samolot)
        e2: svg('M21 3L3 10.4l7.2 2.6L12.6 20zM21 3L10.2 13'),
        // budzik
        remind: svg('M12 9v4.5l3 1.8M5 3.5L2.5 6M19 3.5L21.5 6', '<circle cx="12" cy="13" r="7.5"/>'),
        // klepsydra
        expiry: svg('M6 3h12M6 21h12M7.5 3v3.5L12 12l4.5-5.5V3M7.5 21v-3.5L12 12l4.5 5.5V21'),
        // suwaki – włączanie dodatków i ustawienia
        set: svg('M4 7h9M17 7h3M4 17h3M11 17h9', '<circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'),
        collapse: svg('M14 10l6-6M14 10V5.5M14 10h4.5M10 14l-6 6M10 14v4.5M10 14H5.5'),
        expand: svg('M20 4l-6 6M20 4v4.5M20 4h-4.5M4 20l6-6M4 20v-4.5M4 20h4.5'),
        lock: svg('M7 11V8a5 5 0 0 1 10 0v3', '<rect x="5" y="11" width="14" height="10" rx="2"/>'),
        unlock: svg('M7 11V8a5 5 0 0 1 9.6-1.9', '<rect x="5" y="11" width="14" height="10" rx="2"/>'),
    };

    // =====================================================================
    //  WSPÓLNE KONTROLKI (te same we wszystkich zakładkach)
    // =====================================================================
    const UI = {
        button(label, onClick, { kind = '', title } = {}) {
            const b = el('button', { class: 'btn ' + kind, type: 'button', title, text: label });
            if (onClick) b.addEventListener('click', onClick);
            return b;
        },
        check(label, path, { hint, onChange } = {}) {
            const [grp, key] = path.split('.');
            const input = el('input', { type: 'checkbox' });
            input.checked = !!cfg[grp][key];
            input.addEventListener('change', () => { cfg[grp][key] = input.checked; save(); onChange && onChange(input.checked); });
            return el('label', { class: 'row' }, input,
                el('span', { class: 'lbl' }, label, hint && el('span', { class: 'hint', text: hint })));
        },
        section: (title) => el('div', { class: 'sec', text: title }),
        buttons: (...b) => el('div', { class: 'btns' }, ...b),
        muted: (text = '') => el('div', { class: 'muted', text }),
        status() {
            const s = el('div', { class: 'status' });
            s.set = (text, isErr) => { s.textContent = text; s.classList.toggle('err', !!isErr); };
            return s;
        },
    };

    Object.assign(MGA, { CSS, ICONS, UI });
})();
