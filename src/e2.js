(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.E2) return;
    const { PAGE, WORLD, cfg, save, el, norm, clock, UI } = MGA;

    // =====================================================================
    //  DODATEK 2: POWIADOMIENIA E2 NA DISCORD
    // =====================================================================
    const E2 = (() => {
        const WEBHOOK_RE = /^https:\/\/(?:ptb\.|canary\.)?discord(?:app)?\.com\/api\/webhooks\/\d+\/[\w-]+$/;
        const NEW_CYCLE_MS = 5 * 60 * 1000;
        const SIGHTING_REPEAT_MS = 30 * 60 * 1000;
        const CLAN_MAX_AGE_MIN = 10;
        const C = cfg.e2;
        const statusEl = UI.status();
        const setStatus = statusEl.set;

        const isWanted = (type) => (C.e2 && type === 'E2') || (C.heroes && type === 'H');

        const parseTime = (text) => {
            const m = String(text).match(/(\d{1,2}):(\d{2})(?::(\d{2}))?\s*$/);
            if (!m) return null;
            return m[3] !== undefined ? (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) : (+m[1]) * 60 + (+m[2]);
        };
        const parseName = (text) => {
            const m = norm(text).match(/^\[([A-Z0-9]+)\]\s*(.+?)\s*(?:\(([^)]*)\))?$/i);
            return m ? { type: m[1].toUpperCase(), name: m[2], level: m[3] || '' } : null;
        };
        const parseRgb = (css) => {
            const m = String(css).match(/rgba?\(\s*(\d+)[,\s]+(\d+)[,\s]+(\d+)/);
            return m ? [+m[1], +m[2], +m[3]] : null;
        };
        const isYellow = (e) => { const c = parseRgb(getComputedStyle(e).color); return !!c && c[0] >= 200 && c[1] >= 180 && c[2] <= 120; };
        const anyYellow = (root) => [root, ...root.querySelectorAll('*')].some(isYellow);
        const colorName = (rgb) => {
            if (!rgb) return '?';
            const [r, g, b] = rgb.map((v) => v / 255);
            const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
            if (d < 0.16) return max > 0.78 ? 'biały' : max < 0.2 ? 'czarny' : 'szary';
            let h;
            if (max === r) h = ((g - b) / d) % 6;
            else if (max === g) h = (b - r) / d + 2;
            else h = (r - g) / d + 4;
            h = (h * 60 + 360) % 360;
            if (h < 15 || h >= 345) return 'czerwony';
            if (h < 40) return 'pomarańczowy';
            if (h < 70) return 'żółty';
            if (h < 170) return 'zielony';
            if (h < 260) return 'niebieski';
            return 'fioletowy';
        };
        const cssColorName = (e) => colorName(parseRgb(getComputedStyle(e).color));
        const hexColorName = (hex) => {
            const m = String(hex).trim().match(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i);
            return m ? colorName([parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)]) : null;
        };
        const label = (s) => `[${s.type}] ${s.name}${s.level ? ` (${s.level})` : ''}`;
        const currentMapName = () => {
            const e = document.querySelector('.hud-container .location') || document.querySelector('.location-name');
            return e ? norm(e.textContent) : '';
        };

        // ---- Discord ----
        const send = (content) => new Promise((resolve) => {
            if (!WEBHOOK_RE.test(C.webhook)) { setStatus('Wklej poprawny adres webhooka', true); return resolve(false); }
            GM_xmlhttpRequest({
                method: 'POST',
                url: C.webhook,
                headers: { 'Content-Type': 'application/json' },
                data: JSON.stringify({ content, allowed_mentions: { parse: [] } }),
                onload: (r) => {
                    const ok = r.status >= 200 && r.status < 300;
                    setStatus(ok ? `Wysłano (${clock(Date.now())})` : `Discord odrzucił: ${r.status}`, !ok);
                    resolve(ok);
                },
                onerror: () => { setStatus('Błąd sieci przy wysyłaniu', true); resolve(false); },
                ontimeout: () => { setStatus('Discord nie odpowiada', true); resolve(false); },
                timeout: 15000,
            });
        });
        // Wspólne dla wszystkich kart: ta sama wiadomość idzie tylko raz.
        const alreadySent = (id, windowMs) => {
            const sent = GM_getValue('sent', {});
            const now = Date.now();
            for (const k of Object.keys(sent)) if (now - sent[k] > 6 * 3600 * 1000) delete sent[k];
            const dup = sent[id] && now - sent[id] < windowMs;
            if (!dup) sent[id] = now;
            GM_setValue('sent', sent);
            return !!dup;
        };
        const notify = (id, windowMs, text) => {
            if (alreadySent(id, windowMs)) return;
            console.log('[E2→Discord]', text);
            send(text);
        };

        // ---- Źródło 1: timery (Lootlog + Minutnik) ----
        const readTimers = () => {
            const found = new Map();
            const add = (nameText, timeText, respawning, source, color) => {
                const n = parseName(nameText);
                const secs = parseTime(timeText);
                if (!n || secs === null) return;
                const key = `${n.type}:${n.name.toLowerCase()}`;
                const prev = found.get(key);
                if (prev) {
                    prev.respawning = prev.respawning || respawning;
                    prev.secs = Math.min(prev.secs, secs);
                    prev.source += ' + ' + source;
                    prev.colors[source] = color;
                    if (!prev.level) prev.level = n.level;
                } else found.set(key, { ...n, key, secs, respawning, source, colors: { [source]: color } });
            };
            document.querySelectorAll('#ll-timers span[id]').forEach((tile) => {
                const parts = tile.children;
                if (parts.length < 2) return;
                const wrap = tile.parentElement || tile;
                const standing = !!(wrap.querySelector('.ll-timer-standing') || tile.closest('.ll-timer-standing'));
                const accent = hexColorName(tile.style.getPropertyValue('--ll-timer-accent'));
                const color = [cssColorName(parts[parts.length - 1]), accent && `ramka ${accent}`, standing && 'pulsuje'].filter(Boolean).join(', ');
                add(parts[0].textContent, parts[parts.length - 1].textContent, standing || anyYellow(tile), 'Lootlog', color);
            });
            document.querySelectorAll('.elite-timer-wnd .npc-list .row').forEach((row) => {
                const n = row.querySelector('.name-val');
                const t = row.querySelector('.time-val');
                if (n && t) add(n.textContent, t.textContent, anyYellow(row), 'Minutnik', cssColorName(t));
            });
            return [...found.values()];
        };

        const state = new Map();
        const checkColorChange = (s, t) => {
            Object.entries(t.colors).forEach(([src, name]) => {
                const c = s.colors[src];
                if (!c) { s.colors[src] = { name, cand: null, n: 0 }; return; }
                if (name === c.name) { c.cand = null; c.n = 0; return; }
                if (c.cand === name) c.n++; else { c.cand = name; c.n = 1; }
                if (c.n < 2) return;
                const from = c.name;
                c.name = name; c.cand = null; c.n = 0;
                if (!C.onColor || !isWanted(s.type)) return;
                const hint = /żółty|pulsuje/.test(name) ? ' — trwa okno respu' : '';
                notify(`${s.key}|color|${src}|${name}|${Math.floor(Date.now() / 600000)}`, 10 * 60000,
                    `🎨 **${label(s)}** — timer zmienił kolor: ${from} → **${name}**${hint} (${src}). Świat ${WORLD}`);
            });
        };
        const checkTimers = () => {
            const now = Date.now();
            readTimers().forEach((t) => {
                const target = now + t.secs * 1000;
                const s = state.get(t.key);
                if (!s) {
                    const done = t.secs <= 0 || t.respawning;
                    const colors = {};
                    Object.entries(t.colors).forEach(([src, name]) => { colors[src] = { name, cand: null, n: 0 }; });
                    state.set(t.key, { ...t, target, warned: done, spawned: done, colors });
                    return;
                }
                checkColorChange(s, t);
                s.respawning = t.respawning;
                s.source = t.source;
                s.level = t.level || s.level;
                if (t.respawning) { s.spawned = s.warned = true; return; }
                if (target - s.target > NEW_CYCLE_MS) Object.assign(s, { target, warned: false, spawned: false });
                else s.target = Math.min(s.target, target);
            });
            state.forEach((s, key) => {
                const left = s.target - now;
                if (left < -6 * 3600 * 1000) { state.delete(key); return; }
                if (!C.onTimers || !isWanted(s.type)) return;
                if (!s.spawned && left <= 0) {
                    s.spawned = s.warned = true;
                    notify(`${s.key}|window|${Math.round(s.target / 600000)}`, NEW_CYCLE_MS,
                        `🔔 **${label(s)}** — minął czas respu, może już stać! Świat ${WORLD}`);
                }
            });
        };

        // ---- Źródło 2: E2 na Twojej mapie (silnik gry) ----
        const typeFromWt = (wt) => (wt >= 20 && wt < 30 ? 'E2' : wt >= 80 && wt < 90 ? 'H' : null);
        const timerTypeByName = (name) => {
            const low = String(name).toLowerCase();
            for (const s of state.values()) if (s.name.toLowerCase() === low) return s.type;
            return null;
        };
        let mapSeen = new Set();
        let npcApiOk = null;
        const checkMap = () => {
            let list;
            try {
                const npcs = PAGE.Engine && PAGE.Engine.npcs;
                list = npcs && typeof npcs.check === 'function' ? npcs.check() : null;
            } catch (e) { list = null; }
            if (!list || typeof list !== 'object') { if (npcApiOk === null) npcApiOk = false; return; }
            npcApiOk = true;
            const mapName = currentMapName();
            const nowSeen = new Set();
            Object.keys(list).forEach((id) => {
                const npc = list[id] || {};
                const d = npc.d || npc.data || npc;
                const name = norm(d.nick || d.name);
                if (!name) return;
                const type = typeFromWt(Number(d.wt)) || timerTypeByName(name);
                if (!type || !isWanted(type)) return;
                const key = `${type}:${name.toLowerCase()}|${mapName}`;
                nowSeen.add(key);
                if (mapSeen.has(key) || !C.onMap) return;
                const lvl = d.lvl ? ` (${d.lvl}${d.prof || ''})` : '';
                const coords = Number.isFinite(+d.x) && Number.isFinite(+d.y) ? ` (${d.x}, ${d.y})` : '';
                notify(`map|${key}`, SIGHTING_REPEAT_MS,
                    `🚨 **[${type}] ${name}${lvl}** stoi na Twojej mapie: ${mapName || '?'}${coords}. Świat ${WORLD}`);
            });
            mapSeen = nowSeen;
        };

        // ---- Źródło 3: zgłoszenia klanu (czat Lootloga) ----
        const bubbleType = (bubble) => {
            const bg = bubble.getAttribute('style') || '';
            if (/219,\s*90,\s*186/.test(bg)) return 'E2';
            if (/249,\s*137,\s*72/.test(bg)) return 'H';
            return null;
        };
        const isFresh = (hhmm) => {
            const m = String(hhmm).match(/(\d{1,2}):(\d{2})/);
            if (!m) return false;
            const now = new Date();
            let diff = now.getHours() * 60 + now.getMinutes() - ((+m[1]) * 60 + (+m[2]));
            if (diff < 0) diff += 24 * 60;
            return diff <= CLAN_MAX_AGE_MIN;
        };
        const seenMessages = new Set();
        let chatWasPresent = false;
        const checkClanChat = () => {
            const chat = document.getElementById('ll-chat');
            const items = chat ? chat.querySelectorAll('[data-message-id]') : [];
            const justAppeared = !!chat && !chatWasPresent;
            chatWasPresent = !!chat;
            items.forEach((item) => {
                const id = item.getAttribute('data-message-id');
                if (seenMessages.has(id)) return;
                seenMessages.add(id);
                if (justAppeared || !C.onClan) return;
                const bubble = item.querySelector('[data-slot="bubble"]');
                const img = bubble && bubble.querySelector('img[alt]');
                if (!img) return;
                const type = bubbleType(bubble);
                if (!type || !isWanted(type)) return;
                const spans = [...bubble.querySelectorAll('span')];
                const name = norm(img.getAttribute('alt'));
                const levelEl = spans.find((s) => /^\(\d+\s*[a-z]?\)$/i.test(norm(s.textContent)));
                const coordsEl = spans.find((s) => /^\(\d+,\s*\d+\)$/.test(norm(s.textContent)));
                const place = coordsEl && coordsEl.previousElementSibling ? norm(coordsEl.previousElementSibling.textContent) : '?';
                const coords = coordsEl ? ' ' + norm(coordsEl.textContent) : '';
                const head = item.querySelector('[data-slot="message"] > div') || item;
                const timeText = norm((head.querySelector('span') || {}).textContent);
                const author = norm((head.querySelector('[data-slot="tooltip-trigger"]') || {}).textContent).replace(/:$/, '');
                if (!isFresh(timeText)) return;
                notify(`clan|${type}:${name.toLowerCase()}|${place}`, SIGHTING_REPEAT_MS,
                    `🚨 **[${type}] ${name}${levelEl ? ' ' + norm(levelEl.textContent) : ''}** zauważony: ${place}${coords}` +
                    `${author ? ` — zgłosił ${author}` : ''} (Lootlog). Świat ${WORLD}`);
            });
        };

        // ---- Źródło 4: wrogowie na Twojej mapie (pole relation w silniku gry: 3 = wróg, 6 = wróg klanu) ----
        const ENEMY_REPEAT_MS = 10 * 60 * 1000;
        const ENEMY_KINDS = { 3: { opt: 'onEnemy', name: 'Wróg' }, 6: { opt: 'onClanEnemy', name: 'Wróg klanu' } };
        const mdEsc = (s) => String(s).replace(/[\\*_~`|>[\]]/g, '\\$&');
        let enemiesSeen = new Set();
        const checkEnemies = () => {
            let list;
            try { list = PAGE.Engine.others.check(); } catch (e) { return; }
            if (!list || typeof list !== 'object') return;
            const nowSeen = new Set();
            const lines = [];
            Object.keys(list).forEach((id) => {
                const d = (list[id] && list[id].d) || {};
                const kind = ENEMY_KINDS[Number(d.relation)];
                if (!kind) return;
                nowSeen.add(id);
                if (enemiesSeen.has(id) || !C[kind.opt] || alreadySent(`enemy|${WORLD}|${id}`, ENEMY_REPEAT_MS)) return;
                const lvl = d.lvl ? ` (${d.lvl}${d.prof || ''})` : '';
                const coords = Number.isFinite(+d.x) && Number.isFinite(+d.y) ? ` (${d.x}, ${d.y})` : '';
                lines.push(`⚔️ **${kind.name}: ${mdEsc(norm(d.nick) || '?')}${lvl}** — ${currentMapName() || '?'}${coords}. Świat ${WORLD}`);
            });
            enemiesSeen = nowSeen;
            if (!lines.length) return;
            // kilku naraz = jedna wiadomość, żeby nie trafić na limit Discorda
            const text = lines.slice(0, 15).join('\n') + (lines.length > 15 ? `\n…i jeszcze ${lines.length - 15}` : '');
            console.log('[E2→Discord]', text);
            send(text);
        };

        const reset = () => { state.clear(); mapSeen = new Set(); enemiesSeen = new Set(); chatWasPresent = false; };
        const tick = () => {
            if (!cfg.modules.e2) { if (state.size || chatWasPresent || enemiesSeen.size) reset(); return; }
            for (const step of [checkTimers, checkMap, checkClanChat, checkEnemies]) {
                try { step(); } catch (e) { console.warn('[E2→Discord]', step.name, e); }
            }
        };

        const sourcesEl = UI.muted();
        const listEl = el('div', { class: 'list' });
        const fmtLeft = (ms) => {
            if (ms <= 0) return 'teraz';
            const s = Math.round(ms / 1000);
            const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
            return (h ? h + ':' : '') + String(m).padStart(h ? 2 : 1, '0') + ':' + String(sec).padStart(2, '0');
        };
        const yes = (b) => (b ? '✔' : '✖');
        const sourcesText = () =>
            `Lootlog ${yes(!!document.getElementById('ll-timers'))} · Minutnik ${yes(!!document.querySelector('.elite-timer-wnd'))} · ` +
            `Mapa ${npcApiOk === null ? '…' : yes(npcApiOk)} · Czat LL ${yes(chatWasPresent)}`;

        const render = () => {
            sourcesEl.textContent = 'Źródła: ' + sourcesText();
            const now = Date.now();
            const rows = [...state.values()].filter((s) => isWanted(s.type))
                .sort((a, b) => (b.respawning - a.respawning) || (a.target - b.target)).slice(0, 10);
            listEl.textContent = '';
            if (!rows.length) {
                listEl.append(UI.muted(cfg.modules.e2 ? 'Brak timerów – otwórz okno Timery (Lootlog) lub Minutnik.' : 'Dodatek wyłączony.'));
                return;
            }
            rows.forEach((s) => {
                const colorNow = Object.values(s.colors || {}).map((c) => c.name).join(' / ');
                listEl.append(el('div', { class: 'li' + (s.respawning ? ' yellow' : '') },
                    el('span', { text: label(s) }),
                    el('span', { text: (s.respawning ? 'okno respu' : fmtLeft(s.target - now)) + (colorNow ? ` · ${colorNow}` : '') })));
            });
        };

        const buildTab = (pane) => {
            const hook = el('input', { type: 'password', class: 'input', placeholder: 'https://discord.com/api/webhooks/…', autocomplete: 'off', spellcheck: 'false' });
            hook.value = C.webhook;
            hook.addEventListener('change', () => {
                C.webhook = hook.value.trim();
                save();
                const ok = WEBHOOK_RE.test(C.webhook);
                setStatus(ok ? 'Webhook zapisany' : 'To nie wygląda na webhook Discorda', !ok);
            });
            const showBtn = UI.button('Pokaż', () => {
                hook.type = hook.type === 'password' ? 'text' : 'password';
                showBtn.textContent = hook.type === 'password' ? 'Pokaż' : 'Ukryj';
            }, { kind: 'grey' });
            pane.append(
                UI.section('Webhook Discorda'),
                el('div', { class: 'row static' }, hook, showBtn),
                UI.buttons(UI.button('Wyślij test', () => {
                    C.webhook = hook.value.trim();
                    save();
                    send(`✅ Test powiadomień E2 z Margonem (świat ${WORLD}) – działa!`);
                })),
                statusEl,
                UI.section('Elity i herosi'),
                el('div', { style: 'display:flex; gap:12px' },
                    el('div', { style: 'flex:1' }, UI.check('Elity II', 'e2.e2')),
                    el('div', { style: 'flex:1' }, UI.check('Herosi', 'e2.heroes'))),
                UI.section('Kiedy wysłać'),
                UI.check('Zmiana koloru timera', 'e2.onColor', { hint: 'Lootlog lub Minutnik' }),
                UI.check('Timer doszedł do zera', 'e2.onTimers'),
                UI.check('Stoi na mojej mapie', 'e2.onMap'),
                UI.check('Zgłoszenia klanu', 'e2.onClan', { hint: 'Czat Lootloga, nie starsze niż 10 min' }),
                UI.section('Wrogowie na mojej mapie'),
                el('div', { style: 'display:flex; gap:12px' },
                    el('div', { style: 'flex:1' }, UI.check('Wrogowie', 'e2.onEnemy')),
                    el('div', { style: 'flex:1' }, UI.check('Wrogowie klanu', 'e2.onClanEnemy'))),
                UI.muted('Wysyła nick, poziom, mapę i współrzędne. O tej samej osobie najwyżej raz na 10 minut.'),
                UI.section('Timery'),
                sourcesEl,
                listEl,
            );
        };

        return {
            buildTab, render,
            start: () => { tick(); setInterval(tick, 1000); },
            status: () => (WEBHOOK_RE.test(C.webhook) ? 'Webhook ✔ · ' : 'Brak webhooka · ') + sourcesText(),
        };
    })();

    Object.assign(MGA, { E2 });
})();
