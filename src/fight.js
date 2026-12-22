(function () {
    'use strict';

    const MGA = window.MGA;
    if (!MGA || MGA.Fight) return;
    const { PAGE, exportFn, cfg, save, el, esc, norm, isOurs, UI } = MGA;

    // =====================================================================
    //  DODATEK 3: PODSUMOWANIE I WERYFIKACJA WALK
    // =====================================================================
    const Fight = (() => {
        const START_TXT = 'Rozpoczęła się walka';
        const END_RE = /Zwycięży|remis|Walka nie wyłoniła|Walka przerwana/i;
        const fmt = (n) => (n == null || isNaN(n)) ? '–' : Math.round(n).toLocaleString('pl-PL');
        const pct = (a, b) => b ? (100 * a / b).toFixed(1) + '%' : '–';

        function newActor(name) {
            return {
                name, side: null, info: '', casts: {},
                attacks: 0, landed: 0, missed: 0, power: 0, maxHit: 0,
                dmgDirect: 0, dmgSkill: 0, dmgDot: 0,
                crit: 0, supercrit: 0, pierce: 0, pierceBlocked: 0,
                dodges: 0, blocks: 0, blockedAmt: 0, neutralized: 0,
                armor: 0, energy: 0, comboMax: 0, wounds: 0, heavy: 0,
                heal: 0, healCount: 0, steal: 0, rescue: 0, rescueAmt: 0, taken: 0,
                critTaken: 0, legend: {}, otherMods: {},
                firstPct: null, lastPct: null, pending: 0, pendingKinds: [], pendingSteps: [], maxHP: null,
            };
        }
        const MODS = [
            [/^\+?Cios bardzo krytyczny/i, 'supercrit'],
            [/^\+?Cios krytyczny(?! broni pomocniczej)/i, 'crit'],
            [/^-Blok przebicia/i, 'pierceBlocked'],
            [/^\+?Przebicie/i, 'pierce'],
            [/^-Unik/i, 'dodge'],
            [/^-Zablokowanie (\d+)/i, 'block'],
            [/^-Strzała zneutralizowana/i, 'neutralized'],
            [/^\+Niszczenie pancerza o (\d+)/i, 'armor'],
            [/^\+Krytyczne spowolnienie o (\d+)/i, 'info'],
            [/^\+(\d+) energii/i, 'energy'],
            [/^\+Zranienie \((\d+)\)/i, 'wound'],
            [/^\+(?:Ciężka|Głęboka) rana/i, 'heavy'],
            [/^\+Kombinacja x(\d+)/i, 'combo'],
            [/^-Aktywna redukcja niszczenia/i, 'info'],
            [/^\+Uleczono za (\d+)/i, 'steal'],
            [/^[+-]?\d+ minut\S* do wyczerpania/i, 'info'],
            [/^Odporność na .+? [+-]\d+%/i, 'info'],
        ];
        const LEGEND = [
            { key: 'verycrit', label: 'Cios bardzo krytyczny', side: 'att', re: /bardzo krytyczn/i },
            { key: 'puncture', label: 'Przeszywająca skuteczność', side: 'att', re: /przeszywając\S* skuteczno/i },
            { key: 'anguish', label: 'Krwawa udręka', side: 'att', re: /krwaw\S* udręk/i },
            { key: 'curse', label: 'Klątwa', side: 'att', re: /klątw|przeklęt/i },
            { key: 'holytouch', label: 'Dotyk anioła', side: 'att', re: /dotyk\S* anioł/i },
            { key: 'critred', label: 'Krytyczna osłona', side: 'def', re: /krytyczn\S* osłon/i },
            { key: 'glare', label: 'Oślepienie', side: 'def', re: /oślepi/i },
            { key: 'facade', label: 'Fasada opieki', side: 'def', re: /fasad\S* opieki/i },
            { key: 'cleanse', label: 'Płomienne oczyszczenie', side: 'def', re: /płomienn\S* oczyszcz/i },
            { key: 'retaliation', label: 'Aura odwetu', side: 'def', re: /aura odwetu/i },
            { key: 'dmgred', label: 'Ochrona fizyczna', side: 'def', re: /aktywna ochrona fizyczna/i },
            { key: 'frenzy', label: 'Eskalacja szału', side: 'att', re: /eskalacja szału/i },
            { key: 'pushback', label: 'Odepchnięcie', side: 'att', re: /odepchnięcie/i },
            { key: 'lastheal', label: 'Ostatni ratunek', side: 'def', re: /ostatni\S* ratun/i },
        ];
        // Opisy umiejętności i efektów, które niczego nie zmieniają w liczeniu (teksty ze słownika gry).
        const KNOWN = [
            /wpada w amok|wewnętrzny spokój|został\S* spaczon|spaczenie|zwiększone obrażenia|obniżoną szansę|przygotowuje się do|spowija się|promieniuje|emanuje aurą|wzmacnia|rozszarpuje rany/i,
            /rzuci?ł\S* (?:tarczę|czar|odporność)|rzuca (?:magiczną|czar)|Czar został rzucony|wezwał\S* (?:grom|burzę)|przyzywa z nieba|podwójny strzał|strzelił\S* w stopę|zdradziecki cios|kulą światłości/i,
            /obraził\S* .+ na \d+ tur|uzdrowił\S* swoją|uzdrawia |duchowo wspiera|przekazał\S* \d+ many|\d+ (?:punktów )?many|została? skupion/i,
            /^(?:Aura |Moc ciosu|Odporność na |Niewrażliwość|Wzmocnienie obrażeń|Zwiększenie |Zmniejszenie |Osłabienie |Spowolnienie |Usunięcie |Otwarcie ran|Odnowienie |Zapobiegnięto|Przerwanie ciosu|Bolesny cios)/i,
            /^(?:Przeszywający krzyk|Deszcz strzał|Lodowa zamieć|Osłona kompana|Rozprasz|Rozproszenie|Zamroczenie|Zatruci przeciwnicy|Brak przeciwników|Uleczono sojuszników|Odzyskano )/i,
            /^.+ zdobył\S* .+\.?$|użycie przedmiotu specjalnego|^\d+ energii|(?:stracił\S*|Stracono|Przywrócono) -?\d+ energii/i,
        ];
        const LEG = Object.fromEntries(LEGEND.map((l) => [l.key, l]));
        const matchLegend = (line) => LEGEND.find((l) => l.re.test(line)) || null;

        function parseMod(line) {
            for (const [re, key] of MODS) {
                const m = line.match(re);
                if (m) return { key, val: m[1] ? parseInt(m[1], 10) : 0 };
            }
            if (/^[+-]/.test(line)) return { key: 'other', label: line.replace(/\d+/g, '#') };
            return null;
        }

        function parseFight(text) {
            const lines = String(text).replace(/\r/g, '')
                .replace(/\[\/?[a-z]+\]/gi, '\n')
                .split('\n')
                .map((l) => l.replace(/[\s ]+/g, ' ').trim())
                .filter(Boolean);
            const F = {
                lines, sides: [[], []], count: {}, actors: {}, attacks: [], samples: [],
                anomalies: [], unparsed: [], winners: [], fallen: [], legendHits: [],
                ended: false, draw: false, fled: null, started: false,
            };
            const A = (n) => { n = n.trim(); return F.actors[n] || (F.actors[n] = newActor(n)); };
            const P = (s) => parseFloat(s);
            const N = (s) => parseInt(String(s).replace(/\D/g, ''), 10) || 0;
            // Kilka rodzajów obrażeń gra skleja w jeden ciąg, np. „+1200+829” albo „-900-611”.
            const sum = (s) => (String(s).match(/\d+/g) || []).reduce((x, n) => x + Number(n), 0);
            const opp = (n) => {
                const a = F.actors[n];
                if (!a || a.side == null) return null;
                const o = F.sides[1 - a.side];
                return o.length ? o[0] : null;
            };
            const anomaly = (idx, msg, level = 'warn') => F.anomalies.push({ idx, msg, level });

            let cur = null, lastCaster = null;
            const woundOn = {}, heavyOn = {}, anguishOn = {};

            const recordLegend = (lg, L, i) => {
                const e = { key: lg.key, idx: i, holder: null };
                F.legendHits.push(e);
                const named = (L.match(/^(.+?)\([\d.]+%\)/) || [])[1];
                if (named && F.actors[named.trim()]) e.holder = named.trim();
                else if (cur) cur.legends.push(e);
                else if (lg.side === 'att') e.holder = lastCaster;
                else e.holder = lastCaster ? opp(lastCaster) : null;
            };
            const resolveLegends = (atk, att, tgt) => {
                for (const e of atk.legends) {
                    e.holder = LEG[e.key].side === 'att' ? att : (tgt || opp(att));
                    if (e.key === 'anguish' && tgt) anguishOn[tgt] = att;
                }
            };
            const hp = (name, p, amount, idx, kind) => {
                const a = A(name);
                a.pending += amount;
                if (amount) { a.pendingKinds.push(kind); a.pendingSteps.push(amount); }
                if (p == null || isNaN(p)) return; // linia bez % HP: zmiana rozliczy się przy następnej
                if (a.lastPct == null) {
                    a.firstPct = p; a.lastPct = p; a.firstAfterChange = amount !== 0;
                    a.pending = 0; a.pendingKinds = []; a.pendingSteps = [];
                    return;
                }
                if (a.pending !== 0 || Math.abs(p - a.lastPct) > 0.005) {
                    F.samples.push({ name: a.name, from: a.lastPct, to: p, amount: a.pending, idx, kinds: a.pendingKinds.slice(), steps: a.pendingSteps.slice() });
                }
                a.lastPct = p; a.pending = 0; a.pendingKinds = []; a.pendingSteps = [];
            };
            const healed = (name, p, amount, idx, kind) => {
                hp(name, p, amount, idx, kind);
                const T = A(name); T.heal += amount; T.healCount++;
            };
            const applyMod = (att, tgt, m, atk) => {
                const a = att ? A(att) : null, t = tgt ? A(tgt) : null;
                switch (m.key) {
                    case 'crit': if (a) a.crit++; if (t) t.critTaken++; break;
                    case 'supercrit': if (a) a.supercrit++; break;
                    case 'pierce': if (a) a.pierce++; break;
                    case 'pierceBlocked': if (a) a.pierceBlocked++; break;
                    case 'dodge': if (t) t.dodges++; if (atk) atk.miss = true; break;
                    case 'block': if (t) { t.blocks++; t.blockedAmt += m.val; } break;
                    case 'neutralized': if (t) t.neutralized++; if (atk) atk.miss = true; break;
                    case 'armor': if (a) a.armor += m.val; break;
                    case 'energy': if (a) a.energy += m.val; break;
                    case 'wound': if (a) a.wounds++; if (tgt) woundOn[tgt] = { src: att, val: m.val }; break;
                    case 'heavy': if (a) a.heavy++; if (tgt) heavyOn[tgt] = att; break;
                    case 'combo': if (a) a.comboMax = Math.max(a.comboMax, m.val); break;
                    // leczenie ciosem dostaje atakujący; gra nie pokazuje przy nim % HP, więc rozlicza się przy jego następnej linii
                    case 'steal': if (att) { healed(att, null, m.val, atk ? atk.idx : 0, 'leczenie ciosem'); a.steal += m.val; } break;
                    case 'info': break;
                    default: if (a) a.otherMods[m.label] = (a.otherMods[m.label] || 0) + 1;
                }
            };
            const closeOpen = () => {
                if (!cur) return;
                anomaly(cur.idx, `Atak ${cur.attacker} (siła ${fmt(cur.power)}) nie ma linii z otrzymanymi obrażeniami.`);
                cur.mods.forEach((md) => applyMod(cur.attacker, null, md, cur));
                resolveLegends(cur, cur.attacker, null);
                cur = null;
            };
            const parseStart = (L) => {
                F.started = true;
                const at = L.indexOf('pomiędzy');
                const rest = at >= 0 ? L.slice(at + 8).trim() : '';
                let left, right;
                const k = rest.search(/\)\s+a\s+/);
                if (k >= 0) { left = rest.slice(0, k + 1); right = rest.slice(k + 1).replace(/^\s+a\s+/, ''); }
                else { const j = rest.indexOf(' a '); left = j >= 0 ? rest.slice(0, j) : rest; right = j >= 0 ? rest.slice(j + 3) : ''; }
                [left, right].forEach((s, side) => {
                    const re = /([^,()]+?)\s*\(([^()]*)\)/g;
                    let mm, found = false;
                    const add = (n, info) => {
                        n = n.replace(/^[,\s]+/, '').trim();
                        if (!n) return;
                        const a = A(n); a.side = side; a.info = info;
                        F.count[a.name] = (F.count[a.name] || 0) + 1;
                        if (!F.sides[side].includes(a.name)) F.sides[side].push(a.name);
                    };
                    while ((mm = re.exec(s))) { found = true; add(mm[1], mm[2]); }
                    if (!found) s.split(/,\s*/).forEach((n) => add(n, ''));
                });
            };

            lines.forEach((L, i) => {
                let m;
                if (L.startsWith(START_TXT)) { parseStart(L); return; }
                // przed bonusami, żeby „Dotyk anioła” nie policzył się drugi raz przy samym leczeniu
                if ((m = L.match(/^Dotyk anioła: (?:zregenerowano|uleczono) (\d+) punktów życia (.+?)(?:\(([\d.]+)%\))?\.?$/i))) {
                    healed(m[2].trim(), P(m[3]), N(m[1]), i, 'dotyk anioła');
                    return;
                }
                const lg = matchLegend(L);
                if (lg) recordLegend(lg, L, i);
                if ((m = L.match(/^Zwycięży\S*\s+(.+)$/i))) {
                    closeOpen(); F.ended = true;
                    m[1].replace(/^drużyna\s+/i, '').split(/,\s*|\s+i\s+/).forEach((n) => n.trim() && F.winners.push(n.trim()));
                    return;
                }
                if ((m = L.match(/^Poleg\S*\s+(.+)$/i))) {
                    m[1].replace(/^drużyna\s+/i, '').split(/,\s*|\s+i\s+/).forEach((n) => n.trim() && F.fallen.push(n.trim()));
                    return;
                }
                if ((m = L.match(/^Walka przerwana!\s*(.+?)(?:\([\d.]+%\))? użył/i))) { closeOpen(); F.ended = true; F.fled = m[1].trim(); return; }
                if (/remis|^Walka nie wyłoniła/i.test(L)) { closeOpen(); F.ended = true; F.draw = true; return; }
                if ((m = L.match(/^(.+?)(?:\([\d.]+%\))? wykonuje (.+?)\.?$/))) {
                    closeOpen();
                    lastCaster = m[1].trim();
                    const a = A(lastCaster);
                    a.casts[m[2]] = (a.casts[m[2]] || 0) + 1;
                    return;
                }
                if ((m = L.match(/^(.+?)\(([\d.]+)%\) uderzył\S* z siłą ((?:\s*\+?\d+)+)/))) {
                    closeOpen();
                    const n = m[1].trim();
                    hp(n, P(m[2]), 0, i, '');
                    cur = { attacker: n, power: sum(m[3]), mods: [], legends: [], idx: i };
                    const a = A(n); a.attacks++; a.power += cur.power;
                    return;
                }
                if ((m = L.match(/^(.+?)(?:\(([\d.]+)%\))? otrzymał\S* (\d+)(?: \(osłabione o \d+%\))? obrażeń (od ognia|od zimna|od błyskawic|fizycznych|nieuchronnych)/))) {
                    const t = m[1].trim(), d = N(m[3]);
                    hp(t, P(m[2]), -d, i, m[4]);
                    A(t).taken += d;
                    const src = cur ? cur.attacker : lastCaster && lastCaster !== t ? lastCaster : opp(t);
                    if (src && src !== t) A(src)[/^od /.test(m[4]) ? 'dmgDot' : 'dmgSkill'] += d;
                    return;
                }
                // bez liczby = cios nie zadał obrażeń (np. unik)
                if ((m = L.match(/^(.+?)\(([\d.]+)%\) otrzymał\S*((?:\s*[+-]?\d+)*)\s*obrażeń/))) {
                    const t = m[1].trim(), d = sum(m[3]);
                    hp(t, P(m[2]), -d, i, 'cios');
                    A(t).taken += d;
                    if (!cur) { anomaly(i, `„${t} otrzymał ${d}” bez poprzedzającego „uderzył z siłą”.`); return; }
                    const att = cur.attacker, a = A(att);
                    a.dmgDirect += d; a.maxHit = Math.max(a.maxHit, d);
                    cur.target = t; cur.dmg = d;
                    cur.mods.forEach((md) => applyMod(att, t, md, cur));
                    resolveLegends(cur, att, t);
                    if (cur.mods.some((md) => md.key === 'supercrit') && !cur.mods.some((md) => md.key === 'crit'))
                        anomaly(cur.idx, `${att}: Cios bardzo krytyczny bez ciosu krytycznego (wg dokumentacji bonus zawsze wywołuje kryt).`);
                    if (cur.miss || d === 0) a.missed++; else a.landed++;
                    F.attacks.push(cur);
                    cur = null;
                    return;
                }
                if ((m = L.match(/^-(\d+)(?: \(osłabione o \d+%\))? obrażeń otrzymał\S* (.+?)(?:\(([\d.]+)%\)|\.?$)/))) {
                    const t = m[2].trim(), d = N(m[1]);
                    hp(t, P(m[3]), -d, i, 'umiejętność');
                    A(t).taken += d;
                    const src = lastCaster && lastCaster !== t ? lastCaster : opp(t);
                    if (src) { const a = A(src); a.dmgSkill += d; a.maxHit = Math.max(a.maxHit, d); }
                    return;
                }
                if ((m = L.match(/^(Przywrócono|Stracono) -?(\d+)(?: \((?:osłabione|wzmocnione) o -?\d+%\))? punktów życia (.+?)(?:\(([\d.]+)%\))?\.?$/))) {
                    if (F.ended) return; // leczenie po walce
                    const t = m[3].trim(), h = N(m[2]);
                    if (m[1] === 'Przywrócono') healed(t, P(m[4]), h, i, 'leczenie');
                    else { hp(t, P(m[4]), -h, i, 'utrata życia'); A(t).taken += h; }
                    return;
                }
                if ((m = L.match(/^Uleczono (.+?)(?:\(([\d.]+)%\))? o (\d+)(?: \(osłabion[eo] o \d+%\))? punktów życia/))) {
                    healed(m[1].trim(), P(m[2]), N(m[3]), i, 'leczenie');
                    return;
                }
                // ta linia nie podaje imienia: leczy się ten, kto użył umiejętności
                if ((m = L.match(/^Przywrócenie (\d+) \(osłabion[eo] o \d+%\) punktów życia/)) && lastCaster) {
                    healed(lastCaster, null, N(m[1]), i, 'leczenie');
                    return;
                }
                if ((m = L.match(/^(.+?)(?:\(([\d.]+)%\))? przejął\S* (\d+) obrażeń/))) {
                    const t = m[1].trim(), d = N(m[3]);
                    hp(t, P(m[2]), -d, i, 'przejęte obrażenia');
                    A(t).taken += d;
                    if (cur && cur.attacker !== t) A(cur.attacker).dmgSkill += d;
                    return;
                }
                if ((m = L.match(/^(.+?)(?:\(([\d.]+)%\))? otrzymuje (\d+) obrażeń/))) {
                    const t = m[1].trim(), d = N(m[3]);
                    hp(t, P(m[2]), -d, i, 'umiejętność');
                    A(t).taken += d;
                    const src = lastCaster && lastCaster !== t ? lastCaster : opp(t);
                    if (src) A(src).dmgSkill += d;
                    return;
                }
                if ((m = L.match(/^(.+?)\(([\d.]+)%\): Ostatni ratunek, zregenerowano (\d+)/))) {
                    const t = m[1].trim(), h = N(m[3]);
                    hp(t, P(m[2]), h, i, 'ostatni ratunek');
                    const T = A(t); T.rescue++; T.rescueAmt += h;
                    return;
                }
                if ((m = L.match(/^(.+?)(?:\(([\d.]+)%\))?: (\d+)(?: \(osłabione o (\d+)%\))? obrażeń (.+?)\.?$/))) {
                    const t = m[1].trim(), d = N(m[3]), weak = m[4] ? N(m[4]) : 0, kind = m[5];
                    hp(t, P(m[2]), -d, i, kind);
                    A(t).taken += d;
                    let src = null;
                    if (/zranieni/i.test(kind)) {
                        const w = woundOn[t];
                        if (w) {
                            src = w.src;
                            const exp = Math.ceil(w.val * (100 - weak) / 100);
                            if (Math.abs(exp - d) > 1) anomaly(i, `${t}: obrażenia po zranieniu ${d}, oczekiwano ${exp} (zranienie ${w.val} osłabione o ${weak}%).`);
                        } else anomaly(i, `${t}: obrażenia po zranieniu, ale w logu nie widać nałożenia zranienia.`, 'info');
                    } else if (/ciężk|głębok/i.test(kind)) src = heavyOn[t] || null;
                    else if (/krwaw|udręk/i.test(kind)) src = anguishOn[t] || null;
                    if (!src) src = opp(t);
                    if (src) A(src).dmgDot += d;
                    return;
                }
                if ((m = L.match(/^(.+?)(?:\(([\d.]+)%\))? zrobił\S* krok/))) { hp(m[1].trim(), P(m[2]), 0, i, ''); return; }
                if ((m = L.match(/^(.+?)(?:\([\d.]+%\))? otrzymuje (\d+) energii/))) { A(m[1]).energy += N(m[2]); return; }

                const mod = parseMod(L);
                if (mod && lg && mod.key === 'other') return;
                if (mod) {
                    if (cur) cur.mods.push(mod);
                    else applyMod(lastCaster, null, mod, null);
                    return;
                }
                if (!lg && !KNOWN.some((re) => re.test(L))) F.unparsed.push({ idx: i, line: L });
            });
            closeOpen();
            for (const e of F.legendHits) if (e.holder) { const a = A(e.holder); a.legend[e.key] = (a.legend[e.key] || 0) + 1; }
            verifyFight(F);
            return F;
        }

        const median = (arr) => { const s = arr.slice().sort((a, b) => a - b); const k = s.length >> 1; return s.length % 2 ? s[k] : (s[k - 1] + s[k]) / 2; };

        function verifyFight(F) {
            F.checked = 0; F.ok = 0;
            for (const a of Object.values(F.actors)) {
                if (F.count[a.name] > 1) continue; // log nie mówi, który z imienników oberwał
                const ss = F.samples.filter((s) => s.name === a.name);
                const ratios = ss.filter((s) => s.amount !== 0 && Math.abs(s.to - s.from) >= 1 && Math.sign(s.amount) === Math.sign(s.to - s.from))
                    .map((s) => Math.abs(s.amount) * 100 / Math.abs(s.to - s.from));
                if (!ratios.length) continue;
                const med = median(ratios);
                const good = ss.filter((s) => s.amount !== 0 && Math.abs(s.to - s.from) >= 1 &&
                    Math.abs(Math.abs(s.amount) * 100 / Math.abs(s.to - s.from) - med) / med < 0.03);
                const sumAmt = good.reduce((x, s) => x + Math.abs(s.amount), 0);
                const sumPct = good.reduce((x, s) => x + Math.abs(s.to - s.from), 0);
                a.maxHP = sumPct ? sumAmt * 100 / sumPct : med;
                const tol = (exp) => 0.03 + Math.abs(exp) * 0.004;
                // zmiana % HP po kolei; leczenie nie podnosi życia ponad 100%
                const change = (from, steps) => steps.reduce((p, x) => Math.min(100, p + x * 100 / a.maxHP), from) - from;
                for (let i = 0; i < ss.length; i++) {
                    const s = ss[i];
                    F.checked++;
                    const exp = change(s.from, s.steps), diff = (s.to - s.from) - exp;
                    if (Math.abs(diff) <= tol(exp)) { s.ok = true; F.ok++; continue; }
                    if (s.to === 0 && s.amount < 0 && -exp >= s.from - tol(exp)) {
                        s.ok = true; F.ok++;
                        a.overkill = (a.overkill || 0) + Math.round(-s.amount - s.from * a.maxHP / 100);
                        continue;
                    }
                    const nx = ss[i + 1];
                    if (nx) {
                        const exp2 = change(s.from, [...s.steps, ...nx.steps]), diff2 = (nx.to - s.from) - exp2;
                        if (Math.abs(diff2) <= tol(exp2)) { s.ok = nx.ok = true; s.merged = true; F.checked++; F.ok += 2; i++; continue; }
                    }
                    s.ok = false;
                    const what = s.amount ? `log podaje ${s.amount > 0 ? '+' : ''}${fmt(s.amount)} (${s.kinds.join(', ')})` : 'log nie podaje żadnej zmiany';
                    F.anomalies.push({
                        idx: s.idx, level: 'warn',
                        msg: `${a.name}: HP ${s.from}% → ${s.to}% (≈ ${fmt((s.to - s.from) * a.maxHP / 100)} pkt), a ${what}. Różnica ≈ ${fmt(diff * a.maxHP / 100)} pkt.`,
                    });
                }
            }
            if (F.ended) {
                F.fallen.forEach((n) => { const a = F.actors[n]; if (a && !(F.count[n] > 1) && a.lastPct > 0.005) F.anomalies.push({ idx: F.lines.length - 1, level: 'warn', msg: `${n} poległ, ale ostatnie HP w logu to ${a.lastPct}%.` }); });
                F.winners.forEach((n) => { const a = F.actors[n]; if (a && a.lastPct === 0) F.anomalies.push({ idx: F.lines.length - 1, level: 'warn', msg: `${n} wygrał, ale ma 0% HP.` }); });
            }
            F.anomalies.sort((x, y) => x.idx - y.idx);
        }

        function actorOrder(F) {
            const seen = new Set(), out = [];
            [...F.sides[0], ...F.sides[1], ...Object.keys(F.actors)].forEach((n) => { if (!seen.has(n)) { seen.add(n); out.push(F.actors[n]); } });
            return out;
        }
        const nameX = (F, n) => n + (F.count[n] > 1 ? ` ×${F.count[n]}` : '');
        function fightTitle(F) {
            const s = F.sides.map((x) => x.map((n) => nameX(F, n)).join(', ')).filter(Boolean);
            return s.length === 2 ? `${s[0]} vs ${s[1]}` : (s[0] || Object.keys(F.actors).join(', ') || 'walka');
        }
        const outcome = (F) => (F.draw ? 'remis' : F.fled ? `walka przerwana, ucieczka: ${F.fled}` : `wygrał: ${F.winners.join(', ') || '?'}`);
        function statRows(F) {
            const total = (a) => a.dmgDirect + a.dmgSkill + a.dmgDot;
            return [
                ['Poziom / prof.', (a) => a.info || '–'],
                ['Wynik', (a) => F.winners.includes(a.name) ? 'Zwycięstwo' : F.fallen.includes(a.name) ? 'Poległ' : (F.draw ? 'Remis' : F.fled ? (F.fled === a.name ? 'Ucieczka' : 'Walka przerwana') : '–')],
                ['HP start → koniec', (a) => a.firstPct == null || F.count[a.name] > 1 ? '–' : `${a.firstAfterChange ? '≤' : ''}${a.firstPct}% → ${a.lastPct}%`],
                ['Szac. max HP', (a) => fmt(a.maxHP)],
                ['Ataki (trafione / chybione)', (a) => `${a.attacks} (${a.landed} / ${a.missed})`],
                ['Siła ataków (suma / śr.)', (a) => `${fmt(a.power)} / ${fmt(a.attacks ? a.power / a.attacks : null)}`],
                ['Obrażenia: ciosy', (a) => fmt(a.dmgDirect)],
                ['Obrażenia: umiejętności', (a) => fmt(a.dmgSkill)],
                ['Obrażenia: zranienia / rany', (a) => fmt(a.dmgDot)],
                ['Obrażenia razem', (a) => fmt(total(a))],
                ['Skuteczność ciosów (obr./siła)', (a) => pct(a.dmgDirect, a.power)],
                ['Największe trafienie', (a) => fmt(a.maxHit)],
                ['Kryty (bardzo kryt.)', (a) => `${a.crit} (${a.supercrit}) · ${pct(a.crit, a.attacks)}`],
                ['Przebicia (zablokowane)', (a) => `${a.pierce} (${a.pierceBlocked})`],
                ['Zranienia / ciężkie rany nałożone', (a) => `${a.wounds} / ${a.heavy}`],
                ['Zniszczony pancerz', (a) => fmt(a.armor)],
                ['Energia zdobyta', (a) => fmt(a.energy)],
                ['Max kombinacja', (a) => a.comboMax ? 'x' + a.comboMax : '–'],
                ['Uniki', (a) => String(a.dodges)],
                ['Zneutralizowane strzały', (a) => String(a.neutralized)],
                ['Bloki (zablokowano)', (a) => `${a.blocks} (${fmt(a.blockedAmt)})`],
                ['Obrażenia otrzymane', (a) => fmt(a.taken) + (a.overkill ? ` (w tym ~${fmt(a.overkill)} ponad 0 HP)` : '')],
                ['Leczenie (ile razy)', (a) => `${fmt(a.heal)} (${a.healCount})` + (a.steal ? ` · w tym ciosami ${fmt(a.steal)}` : '')],
                ['Ostatni ratunek', (a) => a.rescue ? `${a.rescue}× (${fmt(a.rescueAmt)})` : '–'],
                ['Umiejętności', (a) => Object.entries(a.casts).map(([k, v]) => `${k} ×${v}`).join(', ') || '–'],
                ['Inne efekty', (a) => Object.entries(a.otherMods).map(([k, v]) => `${k} ×${v}`).join(', ') || '–'],
            ];
        }
        function legendRows(F) {
            const actors = Object.values(F.actors);
            return LEGEND.filter((l) => actors.some((a) => a.legend[l.key])).map((l) => [l.label, (a) => {
                const n = a.legend[l.key] || 0;
                if (!n) return '–';
                if (l.key === 'verycrit') return `${n}× · ${pct(n, a.crit)} krytów`;
                if (l.key === 'critred') return `${n}× · ${pct(n, a.critTaken)} otrzymanych krytów`;
                if (l.key === 'puncture' || l.key === 'facade' || l.key === 'dmgred') return 'aktywna (log pokazuje tylko 1. aktywację)';
                if (l.key === 'lastheal') return `${n}× (${fmt(a.rescueAmt)} HP)`;
                return `${n}×`;
            }]);
        }
        function textSummary(F) {
            const actors = actorOrder(F);
            const out = [`=== ${fightTitle(F)} ===`];
            if (F.winners.length) out.push(`Zwycięzca: ${F.winners.join(', ')}`);
            else if (F.ended) out.push(`Wynik: ${outcome(F)}`);
            for (const [lbl, fn] of statRows(F)) out.push(`${lbl}: ` + actors.map((a) => `${a.name}: ${fn(a)}`).join(' | '));
            const lr = legendRows(F);
            out.push('-- Bonusy legendarne --' + (lr.length ? '' : ' brak w tej walce'));
            for (const [lbl, fn] of lr) out.push(`${lbl}: ` + actors.map((a) => `${a.name}: ${fn(a)}`).join(' | '));
            out.push(`Weryfikacja HP: ${F.ok}/${F.checked} zgodnych zmian, uwag: ${F.anomalies.length}, nierozpoznanych linii: ${F.unparsed.length}`);
            F.anomalies.forEach((x) => out.push(` ! ${x.msg}`));
            F.unparsed.forEach((u) => out.push(` ? ${u.line}`));
            return out.join('\n');
        }

        // Historia – ten sam zapis co w starym skrypcie, więc stare walki zostają.
        const LS_HIST = 'mfs_history_v1', LS_SEEN = 'mfs_seen_v1', MAX_HIST = 60;
        const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch (e) { return d; } };
        const store = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('[Dodatki] zapis nieudany', e); } };
        const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
        // ---- Z kim była walka: gracz albo ranga potwora (pole wt w silniku gry, te same progi co w dymkach gry) ----
        const KINDS = [
            { id: 'player', name: 'Gracz', plural: 'Gracze' },
            { id: 'common', name: 'Zwykły potwór', plural: 'Zwykłe potwory', wt: -Infinity },
            { id: 'elite', name: 'Elita', plural: 'Elity', wt: 10 },
            { id: 'elite2', name: 'Elita II', plural: 'Elity II', wt: 20 },
            { id: 'elite3', name: 'Elita III', plural: 'Elity III', wt: 30 },
            { id: 'hero', name: 'Heros', plural: 'Herosi', wt: 80 },
            { id: 'colossus', name: 'Kolos', plural: 'Kolosi', wt: 90 },
            { id: 'titan', name: 'Tytan', plural: 'Tytani', wt: 100 },
            { id: 'unknown', name: 'Nierozpoznany', plural: 'Nierozpoznane' },
        ];
        const KIND_NAME = Object.fromEntries(KINDS.map((k) => [k.id, k.name]));
        const kindOfWt = (wt) => KINDS.filter((k) => k.wt !== undefined && wt >= k.wt).pop().id;
        const cleanName = (s) => norm(String(s || '').replace(/\[\/?[a-z]+[^\]]*\]/gi, ''));

        // W danych walki nie ma rangi, a pokonany potwór znika z mapy, więc rangi zapamiętujemy, gdy jeszcze na niej stoi.
        const wtById = new Map(), wtByName = new Map();
        let battle = null; // ostatnio widziani przeciwnicy
        const watchBattle = () => {
            const E = PAGE.Engine;
            if (!E) return;
            try {
                const npcs = E.npcs && typeof E.npcs.check === 'function' ? E.npcs.check() : null;
                if (wtById.size > 3000) { wtById.clear(); wtByName.clear(); }
                for (const id of Object.keys(npcs || {})) {
                    const d = npcs[id] && npcs[id].d;
                    if (!d || d.wt == null || !Number.isFinite(+d.wt)) continue;
                    wtById.set(String(id), +d.wt);
                    wtByName.set(cleanName(d.nick), +d.wt);
                }
            } catch (e) { /* silnik jeszcze niegotowy */ }
            try {
                const list = Object.values((E.battle && E.battle.warriorsList) || {});
                if (!list.length || E.battle.myteam == null) return;
                const foes = list.filter((w) => w.team !== undefined && String(w.team) !== String(E.battle.myteam)).map((w) => {
                    const id = typeof w.getOriginalId === 'function' ? w.getOriginalId() : w.originalId;
                    return { name: cleanName(w.name), npc: !!Number(w.npc), wt: wtById.get(String(id)) };
                });
                if (foes.length) battle = { foes };
            } catch (e) { /* walka właśnie się zamyka */ }
        };
        const heroName = () => { try { return cleanName(PAGE.Engine.hero.d.nick); } catch (e) { return ''; } };
        const isPlayerNearby = (name) => {
            try { return Object.values(PAGE.Engine.others.check()).some((o) => o && o.d && cleanName(o.d.nick) === name); } catch (e) { return false; }
        };
        const classify = (F) => {
            let foes = battle && battle.foes.some((f) => F.actors[f.name]) ? battle.foes : null;
            if (!foes) { // np. wklejony log: zostają same nazwy
                const mine = F.sides[1].includes(heroName()) ? 1 : 0;
                foes = F.sides[1 - mine].map((name) => ({ name, npc: !isPlayerNearby(name) }));
            }
            if (foes.some((f) => !f.npc)) return 'player';
            const wts = foes.map((f) => (f.wt !== undefined ? f.wt : wtByName.get(f.name))).filter((wt) => wt !== undefined);
            return wts.length ? kindOfWt(Math.max(...wts)) : 'unknown'; // w grupie liczy się najwyższa ranga
        };

        const storeFight = (text, F, kind) => {
            const id = hash(text);
            const hist = load(LS_HIST, []);
            if (hist.some((h) => h.id === id)) return;
            hist.unshift({ id, time: Date.now(), kind, title: fightTitle(F), winner: F.winners.join(', ') || (F.ended ? outcome(F) : ''),
                issues: F.anomalies.filter((a) => a.level === 'warn').length, unparsed: F.unparsed.length, text });
            store(LS_HIST, hist.slice(0, MAX_HIST));
        };

        let current = null, currentText = '', note = '';
        let viewEl = null, segBtns = {};

        const table = (F, rows) => {
            const actors = actorOrder(F);
            let h = `<div class="tbl-wrap"><table><tr><th></th>${actors.map((a) => `<th>${esc(nameX(F, a.name))}</th>`).join('')}</tr>`;
            for (const [lbl, fn] of rows) h += `<tr><td>${esc(lbl)}</td>${actors.map((a) => `<td>${esc(fn(a))}</td>`).join('')}</tr>`;
            return h + '</table></div>';
        };
        const btn = (act, text, kind = '') => `<button type="button" class="btn ${kind}" data-act="${act}">${esc(text)}</button>`;

        function renderFight(F) {
            const warns = F.anomalies.filter((a) => a.level === 'warn');
            let h = `<div><span class="ttl">${esc(fightTitle(F))}</span> <span class="tag">${esc(KIND_NAME[F.kind] || KIND_NAME.unknown)}</span><br>${F.ended
                ? (F.draw ? 'Remis' : F.fled ? 'Walka przerwana, ucieczka: <b>' + esc(F.fled) + '</b>' : 'Zwycięzca: <b>' + esc(F.winners.join(', ') || '?') + '</b>')
                : '<span class="warn">Walka niezakończona</span>'}</div>`;
            if (F.skipped) h += '<div class="muted">Nie zapisano w historii – ten typ walk jest odznaczony w panelu dodatków, w „Zapisuj w historii walki z”.</div>';
            h += table(F, statRows(F));
            const lr = legendRows(F);
            h += '<div class="sec">Bonusy legendarne</div>';
            if (lr.length) {
                h += table(F, lr);
                h += `<details><summary>Wpisy w logu (${F.legendHits.length})</summary><ul>${F.legendHits.map((e) =>
                    `<li>${esc(LEG[e.key].label)} → <b>${esc(e.holder || '?')}</b>: <code>${esc(F.lines[e.idx])}</code></li>`).join('')}</ul></details>`;
            } else h += '<div class="muted">Nie wystąpiły w tej walce.</div>';
            h += `<div class="sec">Weryfikacja</div><div>Zmiany HP zgodne z logiem: <span class="${F.ok === F.checked ? 'ok' : 'warn'}">${F.ok}/${F.checked}</span> · `;
            h += warns.length ? `<span class="warn">uwagi: ${warns.length}</span>` : '<span class="ok">brak niezgodności ✔</span>';
            h += F.unparsed.length ? ` · <span class="info">nierozpoznane linie: ${F.unparsed.length}</span>` : '';
            h += '</div>';
            const twins = Object.keys(F.count).filter((n) => F.count[n] > 1);
            if (twins.length) h += `<div class="muted">HP nie sprawdzam dla: ${esc(twins.map((n) => nameX(F, n)).join(', '))} – log nie rozróżnia przeciwników o tej samej nazwie.</div>`;
            if (F.anomalies.length) h += '<ul>' + F.anomalies.map((x) => `<li class="${x.level}">${esc(x.msg)}<br><code>${esc(F.lines[x.idx] || '')}</code></li>`).join('') + '</ul>';
            if (F.unparsed.length) h += `<details><summary>Nierozpoznane linie (${F.unparsed.length})</summary><ul>${F.unparsed.map((u) => `<li><code>${esc(u.line)}</code></li>`).join('')}</ul></details>`;
            h += `<div class="btns">${btn('copy', 'Kopiuj podsumowanie')}${btn('copylog', 'Kopiuj log', 'grey')}</div>`;
            return h;
        }

        // liczone z zapisanego logu, żeby po poprawkach w odczycie stare walki nie miały nieaktualnych uwag
        const issueCache = new Map();
        const issuesOf = (x) => {
            if (!issueCache.has(x.id)) issueCache.set(x.id, x.text ? parseFight(x.text).anomalies.filter((a) => a.level === 'warn').length : x.issues);
            return issueCache.get(x.id);
        };

        function render() {
            if (!viewEl) return;
            const v = cfg.ui.fightView;
            Object.entries(segBtns).forEach(([k, b]) => b.classList.toggle('on', k === v));
            if (v === 'last') {
                viewEl.innerHTML = note ? `<div class="muted">${esc(note)}</div>`
                    : current ? renderFight(current)
                        : '<div class="muted">Brak walki. Stocz walkę, kliknij „Czytaj z gry” albo wklej log.</div>';
            } else if (v === 'hist') {
                const hist = load(LS_HIST, []);
                viewEl.innerHTML = hist.length
                    ? hist.map((x, i) => `<div class="hist" data-i="${i}">${new Date(x.time).toLocaleString('pl-PL')}${KIND_NAME[x.kind] ? ` <span class="tag">${esc(KIND_NAME[x.kind])}</span>` : ''}<br><b>${esc(x.title)}</b> — wygrał: ${esc(x.winner || '?')}
                        ${issuesOf(x) ? `<span class="warn">(${issuesOf(x)} uwag)</span>` : '<span class="ok">✔</span>'}</div>`).join('')
                      + `<div class="btns">${btn('clear', 'Wyczyść historię', 'red')}</div>`
                    : '<div class="muted">Historia jest pusta.</div>';
            } else if (v === 'paste') {
                viewEl.innerHTML = `<textarea placeholder="Wklej tutaj log walki"></textarea>
                    <div class="btns">${btn('analyze', 'Analizuj')}<label class="row" style="padding:0"><input type="checkbox" checked><span>zapisz w historii</span></label></div>`;
            }
        }
        const setView = (v) => { cfg.ui.fightView = v; save(); render(); };

        // storeIt: 'auto' – według ustawienia „Zapisuj w historii”, 'always' – zawsze (wklejony log), brak – nie zapisuj
        function show(F, text, storeIt, kind) {
            current = F; currentText = text; note = '';
            F.kind = kind || classify(F);
            F.skipped = storeIt === 'auto' && !cfg.fight.save[F.kind];
            if (storeIt && !F.skipped) storeFight(text, F, F.kind);
            cfg.ui.fightView = 'last';
            render();
        }

        // Gra rozdziela linie wpisu znacznikiem <br>, który ginie w textContent (a w ukrytym oknie także w innerText).
        function nodeText(node) {
            const c = node.cloneNode(true);
            c.querySelectorAll('br').forEach((b) => b.replaceWith('\n'));
            c.querySelectorAll('div, p, li').forEach((b) => b.append('\n'));
            return c.textContent || '';
        }
        const hasOwnText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());
        function extractText(container) {
            let e = container;
            while (e.children.length === 1 && !hasOwnText(e)) e = e.children[0];
            let text;
            const parts = hasOwnText(e) ? [] : [...e.children].map(nodeText);
            if (parts.length > 1) {
                const si = parts.findIndex((p) => p.includes(START_TXT));
                let ei = -1; parts.forEach((p, i) => { if (END_RE.test(p)) ei = i; });
                if (si >= 0 && ei >= 0 && si > ei) parts.reverse();
                text = parts.join('\n');
            } else text = nodeText(container);
            const k = text.lastIndexOf(START_TXT);
            return k >= 0 ? text.slice(k) : null;
        }
        function containerFor(node) {
            let c = node && (node.nodeType === 3 ? node.parentElement : node);
            while (c && c !== document.body) {
                if ((c.textContent || '').includes(START_TXT)) return c;
                c = c.parentElement;
            }
            return null;
        }
        function grabFromPage() {
            const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, {
                acceptNode: (n) => n.nodeValue.includes(START_TXT) && !isOurs(n) ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP,
            });
            let last = null, n;
            while ((n = w.nextNode())) last = n;
            if (!last) return null;
            let c = last.parentElement, best = c;
            for (let d = 0; c && c !== document.body && d < 8; d++, c = c.parentElement) {
                best = c;
                if (END_RE.test(c.textContent || '')) break;
            }
            return extractText(best);
        }
        const grab = () => {
            const text = grabFromPage();
            if (text) { show(parseFight(text), text, END_RE.test(text) && 'auto'); return; }
            current = null;
            note = 'Nie znalazłem logu walki na stronie (szukam tekstu „Rozpoczęła się walka”). Otwórz log walki w grze albo wklej go ręcznie.';
            cfg.ui.fightView = 'last';
            render();
        };

        // Okno podsumowania (otwierane ikonką w rogu mapy)
        const buildView = (box) => {
            const seg = el('div', { class: 'seg' });
            [['last', 'Ostatnia'], ['hist', 'Historia'], ['paste', 'Wklej log']].forEach(([id, text]) => {
                segBtns[id] = el('button', { type: 'button', class: 'tab', text, onclick: () => setView(id) });
                seg.append(segBtns[id]);
            });
            seg.append(el('span', { class: 'sp' }), UI.button('Czytaj z gry', grab, { title: 'Przeczytaj log walki widoczny w grze' }));
            viewEl = el('div');
            viewEl.addEventListener('click', (e) => {
                const t = e.target.closest('[data-act], .hist');
                if (!t) return;
                if (t.classList.contains('hist')) {
                    const x = load(LS_HIST, [])[+t.dataset.i];
                    if (x) show(parseFight(x.text), x.text, false, x.kind);
                    return;
                }
                switch (t.dataset.act) {
                    case 'clear': if (confirm('Usunąć całą historię walk?')) { store(LS_HIST, []); render(); } break;
                    case 'copy': if (current) navigator.clipboard.writeText(textSummary(current)); break;
                    case 'copylog': if (currentText) navigator.clipboard.writeText(currentText); break;
                    case 'analyze': {
                        const ta = viewEl.querySelector('textarea'), cb = viewEl.querySelector('input[type=checkbox]');
                        if (ta.value.trim()) show(parseFight(ta.value), ta.value, cb.checked && 'always');
                        break;
                    }
                }
            });
            box.append(seg, viewEl);
            render();
        };

        // Zakładka w panelu: same ustawienia
        const buildTab = (pane) => {
            const saveBoxes = el('div', { class: 'grid2' }, KINDS.map((k) => {
                const input = el('input', { type: 'checkbox' });
                input.checked = !!cfg.fight.save[k.id];
                input.addEventListener('change', () => { cfg.fight.save[k.id] = input.checked; save(); });
                return el('label', { class: 'row' }, input, el('span', { class: 'lbl', text: k.plural }));
            }));
            const saveInfo = el('summary');
            const syncSave = () => {
                const n = KINDS.filter((k) => cfg.fight.save[k.id]).length;
                saveInfo.textContent = 'Zapisuj w historii walki z: ' + (n === KINDS.length ? 'wszystkie' : n ? `${n} z ${KINDS.length} typów` : 'żadne');
            };
            saveBoxes.addEventListener('change', syncSave);
            syncSave();
            pane.append(
                UI.buttons(UI.button('Otwórz podsumowanie walk', () => MGA.Shell.openFight())),
                UI.section('Historia'),
                el('details', { class: 'savebox' }, saveInfo, saveBoxes,
                    UI.muted('Dotyczy nowych walk. W walce z grupą liczy się najwyższa ranga.')),
                UI.section('Ustawienia'),
                UI.check('Pokaż ikonkę w rogu mapy', 'fight.sideIcon', { hint: 'Otwiera i zamyka okno z podsumowaniem i historią walk', onChange: () => MGA.Shell.refresh() }),
                UI.check('Pokaż dymek z wynikiem', 'fight.toast', { hint: 'Kliknięcie w dymek otwiera podsumowanie' }),
                UI.check('Po walce od razu otwórz podsumowanie', 'fight.autoOpen'));
        };

        // ---- Automatyczny odczyt po końcu walki ----
        let timer = null, pendingNode = null;
        function onFightEnd() {
            const c = containerFor(pendingNode);
            pendingNode = null;
            if (!c || isOurs(c)) return;
            const text = extractText(c);
            if (!text || !END_RE.test(text)) return;
            const id = hash(text), seen = load(LS_SEEN, []);
            if (seen.includes(id)) return;
            store(LS_SEEN, [id, ...seen].slice(0, 200));
            const F = parseFight(text);
            show(F, text, 'auto');
            const warns = F.anomalies.filter((a) => a.level === 'warn').length;
            if (cfg.fight.autoOpen) MGA.Shell.openFight();
            if (cfg.fight.toast) {
                MGA.Shell.toast([
                    '⚔ ', el('b', { text: fightTitle(F) }), ` — ${outcome(F)} · `,
                    el('span', { class: warns ? 'warn' : 'ok', text: warns ? `${warns} uwag` : 'log spójny ✔' }),
                ], () => MGA.Shell.openFight());
            }
            console.log('[Dodatki]\n' + textSummary(F));
        }
        const start = () => {
            new MutationObserver((muts) => {
                if (!cfg.modules.fight) return;
                for (const m of muts) {
                    for (const n of m.addedNodes) {
                        const t = n.nodeType === 3 ? n.nodeValue : (n.nodeType === 1 ? n.textContent : '');
                        if (t && END_RE.test(t) && !isOurs(n)) {
                            pendingNode = n;
                            watchBattle(); // zanim gra zamknie okno walki
                            clearTimeout(timer);
                            timer = setTimeout(onFightEnd, 800);
                            return;
                        }
                    }
                }
            }).observe(document.body, { childList: true, subtree: true });
            setInterval(() => { if (cfg.modules.fight) watchBattle(); }, 500);
            try { PAGE.MFS = { parse: exportFn(parseFight), summary: exportFn((t) => textSummary(parseFight(t))) }; } catch (e) { /* ignoruj */ }
        };

        return {
            start, buildTab, buildView, render,
            status: () => {
                const n = load(LS_HIST, []).length;
                return `Historia: ${n} walk` + (current ? ` · ostatnia: ${fightTitle(current)}` : '');
            },
        };
    })();

    Object.assign(MGA, { Fight });
})();
