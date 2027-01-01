// Das Mischpult: spielt Klänge durch die echte Klang-Maschine (Chrome, OfflineAudioContext) und misst, wie laut sie im Spiel ankommen.
//   node modules/weapons/tools/mix.mjs 'ar.*' 'step.*' [--weg 12] [--wav /tmp/mix]     --weg = als Gegner in so vielen Metern, --wav = Aufnahmen ablegen
//   node modules/weapons/tools/mix.mjs --alle                                          alles, was von ZIEL abweicht
//   node modules/weapons/tools/mix.mjs --szene [kartoffel|scheiben] [--wav /tmp/mix]   zehn Sekunden Gefecht oder Spielart: Was machen Kompressor und Begrenzung, was hört man noch?
//   node modules/weapons/tools/mix.mjs --karte kranplatz [--sek 4]                     Rundgang: Wie laut ist es neben jedem Ortsklang und an den Einstiegen, hört man dort noch Schritte?
// laut = lauteste 125 ms nach Gehör gewichtet (K-Filter), in dB gegen eine feste Marke. Dort lag der eigene Schuss des Niethammers (ar.shot), als die
// Tabelle entstand. Fest ist sie, damit niemand sein Ziel verliert, während ein anderer am Schuss baut. spitze = dB unter Vollausschlag.
import { mkdirSync, writeFileSync } from 'node:fs';
import { wav } from './wav.mjs';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { PLACES } from '../sound/places.js';

const MARKE = -12.1; // LUFS über 125 ms
const LEAD = 1.1; // s: Chromes Kompressor fängt gedrückt an und braucht eine Sekunde, bis er Leises normal durchlässt
// So laut soll es bei mir ankommen: [Name, dB gegen die Marke, Entfernung in m]. Ohne Entfernung gehört der Klang mir (kein Ort, am Ohr), mit kommt er von dort.
// Manches gibt es in beiden Rollen, dann stehen zwei Zeilen da. Was hier fehlt, wird nur gemessen. Schleifen sind bei voller Stärke gemeint.
export const ZIEL = [
  [/^ar\.shot/, 0], [/^shotgun\.shot/, 2], [/^sniper\.shot/, 2.5], [/^rocket\.shot/, 0], [/^boom$/, 4], [/^ar\.shot/, -8, 15], [/^shotgun\.shot/, -4, 15], [/^sniper\.shot/, -3, 15], [/^rocket\.shot/, -7, 15], [/^boom$/, 1, 15],
  [/^ar\.far/, -17, 60], [/^shotgun\.far/, -14, 60], [/^sniper\.far/, -11, 60], [/^rocket\.far/, -16, 60], [/^boom\.far/, -11, 60], [/^rocket\.fly/, -9, 12],
  [/^hit\.body/, -3], [/^hit\.head/, -0.5], [/^hit\.kill3/, 2.5], [/^hit\.kill2/, 1.5], [/^hit\.kill/, 0.5], [/^hurt/, -5], [/^die/, -2],
  [/^melee\.swing/, -14], [/^melee\.body/, -5], [/^melee\.(metal|stone|wood)/, -6], [/^gun\.dry/, -14], [/^gun\.ads/, -23], [/^scope\.in/, -19], [/^casing/, -24], [/\.draw/, -15], [/^look/, -13],
  [/^shotgun\.pump|^sniper\.bolt/, -9], [/^shotgun\.shell/, -11], [/^(ar|sniper|shotgun|rocket)\.(?!far|fly)/, -12], [/^whizz/, -8, 1], [/^ricochet/, -14, 12], [/^impact/, -12, 12],
  [/^step/, -20], [/^step/, -15, 8], [/^land\.hard/, -9], [/^land/, -12], [/^jump/, -17], [/^perfect/, -12], [/^slide\.start/, -14], [/^slide\./, -20], [/^surf\.start/, -14], [/^surf/, -17], [/^wind/, -17], [/^wallrun\.start/, -15], [/^wallrun/, -20], [/^walljump/, -12],
  [/^mantle/, -16], [/^hook\.(fire|hit)/, -10], [/^hook\.loop/, -20], [/^hook/, -14], [/^pad/, -8], [/^skim/, -10], [/^splash/, -7], [/^spawn/, -10],
  [/^ui\.hover/, -22], [/^ui\.(click|back)/, -14], [/^ui\.start/, -6], [/^ui\.count/, -9], [/^ui\.stamp/, -7], [/^ui\.license/, -4], [/^match/, -5],
  [/^parcel\.(tick|hot)/, -12], [/^parcel\.(tick|hot)/, -15, 15], [/^parcel\.mine/, -4], [/^parcel\.(deliver|grab)/, -8], [/^parcel\.deliver/, -12, 20], [/^parcel\.lose/, -11], [/^parcel\.lose/, -14, 12], [/^parcel\.(grab|land|wet)/, -12, 12],
  [/^parcel\.burst/, -2], [/^parcel\.burst/, -6, 12], [/^parcel\.drop/, -10, 40], [/^sticker/, -12], [/^sticker/, -18, 8],
  [/^ladder\.last/, -3], [/^ladder\.up/, -6], [/^ladder\.down/, -11], [/^deed/, -6], [/^flow\.4/, -4], [/^flow\.3/, -7], [/^flow\.2/, -8.5], [/^flow\.1/, -10], [/^flow\.down/, -17], [/^radar/, -8], [/^radar/, -14, 12],
  [/^course\.(finish|record)/, -4], [/^course\.(fall|restart)/, -16], [/^course/, -8], [/^bird\.splat/, -10], [/^bird\.hit/, -12, 12], [/^bird\.(flee|drop|miss)/, -15, 12], 
  // Heiße Kartoffel: der Takt wie beim Paketwecker, die Lunte deutlich darunter. Scheibenjagd: Der Treffer knapp unter hit.head, bull und air legen sich darüber
  [/^potato\.(tick|hot)/, -12], [/^potato\.(tick|hot)/, -15, 15], [/^potato\.fuse/, -20], [/^potato\.fuse/, -23, 12], [/^potato\.(mine|free)/, -4], [/^potato\.boom/, -4], [/^potato\.boom/, -7, 12], [/^potato\.(light|pass)/, -8], [/^potato\.(light|pass)/, -12, 12],
  [/^target\.hit/, -2], [/^target\.(bull|air)/, -7], [/^target\.split/, -8], [/^target\.next/, -9, 20], [/^target\.record/, -8], [/^target\.(bronze|silber|gold)/, -4],
  // Silvester über dem Hafen: hinter allem, was im Gefecht zählt. Nur der Countdown darf nach vorn
  [/^eve\.tick/, -9], [/^eve\.bang/, -19, 350], [/^eve\.crackle/, -25, 350], [/^year\.horn/, -17, 200], [/^year\.bells/, -23], [/^year\.cheer/, -18, 110],
  // Ortsfeste Klänge (map.sounds) aus der Nähe, fahrende (movers[].sound) im Vorbeifahren
  [/^amb\.(fall|sizzle|fire|motor)$/, -23, 4], [/^amb\.(neon|fan|fridge|brook|drip|box|clock|flag|organ)$/, -27, 4], [/^amb\.(party|snore|diesel|loo|cat|seal)$/, -25, 4], [/^amb\.lap$/, -27, 4], [/^amb\.flies$/, -30, 2.5], [/^amb\.train$/, -15, 10], [/^amb\.(car|burner)$/, -20, 10], [/^amb\.gondola$/, -24, 8],
  [/^amb\.(harbour|pool|open|station|night|nursery|beach|peak|gorge|clouds|dock)$/, -29], [/^amb\.(gull|horn|crane)/, -26],
  [/^amb\.(?!fall|sizzle|fire|motor|neon|fan|fridge|brook|drip|box|clock|flag|organ|party|snore|diesel|loo|cat|seal|lap|flies|train|car|burner|gondola)/, -29], // die Ortsfesten und Fahrenden von oben gibt es nie ohne Ort
];
// Alle Ziele für einen Klang: höchstens eins aus der Nähe und eins aus der Ferne
export const goals = (name) => [ZIEL.find(([re, , m]) => !m && re.test(name)), ZIEL.find(([re, , m]) => m && re.test(name))].filter(Boolean).map(([, db, m = 0]) => ({ db, m }));

// Das Gefecht: [Sekunde, Ereignis, Daten]. Meine Schritte sind auf Beton, die des Gegners auf Blech, so lassen sie sich trennen.
// b läuft 8 m neben mir her, c schießt aus 15 m, d trägt 12 m weiter das Paket.
const foes = { b: [6.4, 4.8], c: [-9, -12], d: [7.2, -9.6] }, way = (id) => ({ x: foes[id][0], y: 0, z: foes[id][1] });
const ray = (x, y, z, foot) => ({ x, y, z, nx: 0, ny: 0, nz: 1, foot });
export function script() {
  const L = [], put = (t, type, d) => L.push([t, type, d]), mine = (t, slot, rays) => put(t, 'shot', { id: 'me', slot, ox: 0, oy: 1.6, oz: 0, rays }), his = (t, slot, id = 'c') => put(t, 'shot', { id, slot, ox: foes[id][0], oy: 1.5, oz: foes[id][1], rays: [ray(2, 1, 9, 'metal')] });
  for (let i = 0; i < 9; i++) his(0.8 + i * 0.091, 0); // erst schießt der Gegner
  for (let i = 0; i < 32; i++) { // dann ein ganzes Magazin von mir, jeder dritte Schuss trifft, der letzte erledigt ihn
    const t = 2 + i * 0.091, hit = i % 3 === 2;
    mine(t, 0, [ray(-9, 1.2, -12, hit ? 'body' : i % 2 ? 'metal' : 'stone')]);
    if (hit) put(t + 0.001, 'hit', { from: 'me', to: 'c', dmg: 21, head: i === 14, slot: 0 });
    if (i === 29) put(t + 0.002, 'kill', { from: 'me', to: 'x', slot: 0, mult: 1 });
  }
  his(3.1, 1); his(4.1, 1); // er schießt dagegen
  put(5.05, 'reload', { id: 'me', slot: 0, t: 1.55, part: 'mag' });
  put(6, 'boom', { id: 'c', slot: 3, n: 1, x: 5, y: 0, z: -4, r: 5, foot: 'stone' }); put(6.001, 'hurt', { from: 'c', to: 'me', dmg: 30 }); put(6.8, 'boom', { id: 'c', slot: 3, n: 2, x: -30, y: 0, z: -40, r: 5, foot: 'stone' });
  for (const t of [7.2, 8]) { mine(t, 1, Array.from({ length: 8 }, (_, i) => ray(-9 + i * 0.2, 1, -12, i < 4 ? 'body' : 'metal'))); put(t + 0.001, 'hit', { from: 'me', to: 'c', dmg: 60, slot: 1 }); }
  put(8.002, 'kill', { from: 'me', to: 'x', slot: 1, mult: 2 }); his(9, 2);
  for (let t = 1.5; t < 10; t += 0.7) put(t, 'parcel', { what: 'tick', id: 'd', ...way('d'), left: 12 });
  return L.sort((a, b) => a[0] - b[0]);
}
// Was soll auch im Lärm durchkommen? Jede Gruppe wird einmal stumm gerechnet, der Unterschied zum Ganzen ist genau ihr Anteil am Gehörten
const LISTEN = { Treffer: '^hit\\.(body|head)', Kill: '^hit\\.kill', 'Gegner-Schritte': '^step\\.metal', 'Gegner schießt': '^shotgun\\.shot', Paketwecker: '^parcel\\.(tick|hot)', 'eigene Schritte': '^step\\.stone' };
// Mithören in zwei Spielarten. Kartoffel: d trägt sie 12 m weiter, ab 4 s habe ich sie, ab 7 s läuft b mit ihr davon, dann knallt es. Scheiben: neun Treffer mitten im eigenen Feuer, jeder dritte genau in der Mitte, jeder dritte in der Luft
function kartoffel() {
  const L = [], who = (t) => (t < 4 ? 'd' : t < 7 ? 'me' : 'b'), put = (t, what, from = null) => L.push([t, 'potato', { what, from, to: who(t), left: Math.max(0, 1 - (t - 0.5) / 8.9), ...(who(t) === 'me' ? { x: 0, y: 0, z: 0 } : way(who(t))) }]);
  put(0.5, 'get'); put(4, 'pass', 'd'); put(7, 'pass', 'me'); for (let t = 1.2; t < 9.35; t += Math.max(0.12, Math.min(1, 1.1 * (1 - (t - 0.5) / 8.9)))) put(t, 'tick');
  put(9.4, 'boom'); L.push([9.4, 'boom', { id: 'b', slot: 3, n: -1, ...way('b'), r: 5, foot: 'metal' }]);
  return L.sort((a, b) => a[0] - b[0]);
}
function scheiben() {
  const L = [], disc = (n) => ({ x: 14 * Math.sin(n * 2.4), y: 3 + n % 3 * 2, z: -10 - 5 * (n % 4) });
  for (let n = 1; n < 10; n++) {
    const t = 0.4 + n * 0.9, d = disc(n);
    for (const q of [0.182, 0.091, 0]) L.push([t - q, 'shot', { id: 'me', slot: 0, ox: 0, oy: 1.6, oz: 0, rays: [ray(d.x, d.y, d.z, 'metal')] }]);
    L.push([t + 0.001, 'target', { what: 'hit', n, of: 20, ...d, bull: n % 3 === 1, air: n % 3 === 2 }]);
    L.push([t + 0.002, 'target', n < 9 ? { what: 'next', n: n + 1, of: 20, ...disc(n + 1) } : { what: 'done', n: 20, of: 20, medal: 'gold', record: true, time: 41 }]);
  }
  return L;
}
const SZENEN = {
  gefecht: [script, LISTEN, 'match'],
  kartoffel: [kartoffel, { Takt: '^potato\\.(tick|hot)', Lunte: '^potato\\.fuse', 'jetzt ich': '^potato\\.mine', 'ich bin sie los': '^potato\\.free', Weitergabe: '^potato\\.(light|pass)', Matsch: '^potato\\.boom', 'eigene Schritte': '^step\\.stone' }, 'potato'],
  scheiben: [scheiben, { Scheibe: '^target\\.hit', Mitte: '^target\\.bull', Luft: '^target\\.air', 'die nächste': '^target\\.next', Zwischenzeit: '^target\\.split', Medaille: '^target\\.(gold|record)' }, 'target'],
};

async function scene(page, keep, [script, LISTEN, more]) {
  return page.evaluate(async ({ L, foes, LISTEN, keep, more }) => {
    const { list, render, later } = await import('/modules/weapons/sound/worker.js'), { createSound } = await import('/modules/weapons/sound/index.js'), { createBus } = await import('/js/bus.js'), { newState } = await import('/js/move.js');
    const cards = (await later().catch(list)).filter((c) => c.name.startsWith(more) || /^(ar|shotgun|sniper|boom|hit|hurt|casing|impact|ricochet|whizz|wind|match|parcel)|^step\.(stone|metal)|^amb\.harbour/.test(c.name)), SR = 44100, SEC = 10.5, made = new Map(), get = (n, v) => { if (!made.has(n + v)) made.set(n + v, render(n, v)); return made.get(n + v); };
    get('#hall', 0); for (const c of cards) for (let v = 0; v < c.n; v++) get(c.name, v); // vorab, die Maschine selbst lässt sich Zeit damit
    const links = [], connect = AudioNode.prototype.connect; AudioNode.prototype.connect = function (...a) { links.push([this, a[0]]); return connect.apply(this, a); };
    const fighter = (id, [x, z], foot) => ({ id, kind: id === 'me' ? 'me' : 'bot', alive: true, hp: 100, kills: 0, slot: 0, ads: 0, yaw: 0, pitch: 0, s: Object.assign(newState(x, 0, z), { ground: true, brush: { foot } }), w: { ammo: [9, 5, 9, 9, 9], rockets: [] } });
    async function play(mute) {
      const ctx = new OfflineAudioContext(4, SR * SEC, SR), bus = createBus(), me = fighter('me', [0, 0], 'stone'), all = [me, ...Object.entries(foes).map(([id, p]) => fighter(id, p, 'metal'))], voices = [], red = [];
      const S = createSound({ bus, me: () => me, context: ctx, staff: {}, rnd: () => 0.5, eager: true, recipes: { list: () => cards, render: (n, v) => { const x = get(n, v); return mute?.test(n) ? x.map((c) => new Float32Array(c.length)) : x; } } });
      S.unlock(); while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
      S.setVolume(1); bus.emit('match', { phase: 'play', left: 300 });
      const lim = links.find(([, n]) => n instanceof WaveShaperNode && n.context === ctx), comp = links.find(([, n]) => n instanceof DynamicsCompressorNode && n.context === ctx)[1]; // Abgriff vor der Begrenzung: Kanäle 3 und 4
      const cut = ctx.createChannelSplitter(2), join = ctx.createChannelMerger(4); connect.call(lim[0], cut); connect.call(cut, join, 0, 2); connect.call(cut, join, 1, 3); connect.call(join, ctx.destination);
      let k = 0, n = 0; const seen = new Set();
      const frame = () => { // 60 Bilder pro Sekunde. Die Kamera läuft mit, deshalb stehen die Gegner relativ zu mir still
        const t = n / 60, fast = t > 8.6; n++;
        for (const f of all) { const v = f === me && fast ? 24 : f.id === 'c' || f.id === 'd' ? 0 : 9.6; f.s.vx = v; f.s.x += v / 60; f.s.time = t; if (f === me) f.s.ground = !fast; }
        const dx = me.s.x; for (const f of all) if (f.id === 'c' || f.id === 'd') f.s.x = foes[f.id][0] + dx;
        const shift = (d) => (d && typeof d === 'object' ? Object.fromEntries(Object.entries(d).map(([q, v]) => [q, q === 'x' || q === 'ox' ? v + dx : q === 'rays' ? v.map(shift) : v])) : d);
        for (; k < L.length && L[k][0] <= t; k++) bus.emit(L[k][1], shift(L[k][2]));
        S.listener(dx, 1.62, 0, 0); S.update(1 / 60, me, all, { left: 200 });
        for (const v of S.voices) if (!seen.has(v)) { seen.add(v); voices.push([v.name, v.t0, v.dur, !!v.pos]); }
        red.push([ctx.currentTime, comp.reduction]);
      };
      const step = () => { frame(); if (n / 60 < SEC - 0.1) ctx.suspend(n / 60).then(step); ctx.resume(); };
      ctx.suspend(0).then(step);
      const b = await ctx.startRendering(); S.dispose();
      return { ch: [0, 1, 2, 3].map((i) => b.getChannelData(i)), voices, red };
    }
    const solo = {}, todo = [[null, null], ...Object.entries(LISTEN).filter(([, re]) => cards.some((c) => new RegExp(re).test(c.name)))]; let full = null;
    await Promise.all([0, 1, 2].map(async () => { for (let j; (j = todo.shift());) { const m = await play(j[1] && new RegExp(j[1])); if (j[1]) solo[j[0]] = { rest: [m.ch[0], m.ch[1]] }; else full = m; } }));
    for (const n in solo) solo[n].part = solo[n].rest.map((c, i) => full.ch[i].map((v, q) => v - c[q]));
    AudioNode.prototype.connect = connect;

    /* ---------------------------------------------------------- Auswerten */
    const { EDGE, bands } = gruppen(SR);
    const heard = {};
    for (const [n, re] of Object.entries(LISTEN)) if (solo[n]) {
      const found = full.voices.filter(([name, t0]) => new RegExp(re).test(name) && t0 < SEC - 0.3), loops = Array.from({ length: 18 }, (_, i) => [n, 0.7 + i * 0.5]); // Schleifen stehen nicht unter den Stimmen, die werden jede halbe Sekunde befragt
      heard[n] = (found.length ? found : loops).map(([name, t0]) => {
        let best = -99, hz = 0;
        for (const d of [0, 0.012, 0.03]) { const at = Math.round((t0 + d) * SR) - 200, A = bands(solo[n].part, at), B = bands(solo[n].rest, at); for (let i = 0; i < A.length; i++) { const q = 10 * Math.log10((A[i] + 1e-9) / (B[i] + 1e-7)); if (q > best) { best = q; hz = (EDGE[i] + EDGE[i + 1]) / 2; } } }
        return { name, t: t0, best, hz };
      });
    }
    const rows = [];
    for (let t = 0; t < 10; t += 0.5) {
      const a = Math.round(t * SR), e = a + SR / 2; let sum = 0, peak = 0, over = 0, most = 0;
      for (let i = a; i < e; i++) { sum += full.ch[0][i] ** 2 + full.ch[1][i] ** 2; for (const c of [0, 1]) { const o = Math.abs(full.ch[c][i]), q = Math.abs(full.ch[c + 2][i]) * 4; peak = Math.max(peak, o); if (q > 0.75) { over++; most = Math.max(most, 20 * Math.log10(q / Math.max(o, 1e-6))); } } }
      const r = full.red.filter(([x]) => x >= t && x < t + 0.5).map(([, v]) => v);
      rows.push({ t, rms: 10 * Math.log10(sum / SR + 1e-12), peak: 20 * Math.log10(peak + 1e-9), comp: r.reduce((x, v) => x + v, 0) / (r.length || 1), deep: Math.min(0, ...r), over: over / 2 / SR * 1000, most });
    }
    return { rows, heard, wav: keep ? { ganz: full.ch.slice(0, 2).map((c) => Array.from(c)), ...Object.fromEntries(Object.entries(solo).map(([n, q]) => [n.replace(/ /g, '-'), q.part.map((c) => Array.from(c))])) } : null, names: cards.length };
  }, { L: script(), foes, LISTEN, keep, more });
}

function kFilter(x) { // ITU-R BS.1770: Höhen +4 dB, Tiefen weg. Läuft in der Seite (lend)
  for (const [b0, b1, b2, a1, a2] of [[1.5308412300503478, -2.6509799951547297, 1.169079079921587, -1.6636551132560204, 0.7125954280732254], [1, -2, 1, -1.9891696736297957, 0.9891990357870394]]) {
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0; for (let i = 0; i < x.length; i++) { const v = x[i], y = b0 * v + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2; x2 = x1; x1 = v; y2 = y1; y1 = y; x[i] = y; }
  } return x;
}
function gruppen(SR) { // Leistung je Frequenzgruppe des Ohrs, läuft auch in der Seite
  const N = 2048, win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N)), COS = win.map((_, i) => Math.cos(2 * Math.PI * i / N)), SIN = win.map((_, i) => -Math.sin(2 * Math.PI * i / N)), EDGE = [100, 200, 300, 400, 510, 630, 770, 920, 1080, 1270, 1480, 1720, 2000, 2320, 2700, 3150, 3700, 4400, 5300, 6400, 7700, 9500, 12000, 15500]; // Frequenzgruppen des Ohrs
  function bands(ch, at) { // Leistung je Frequenzgruppe in den 46 ms ab at
    const out = new Float64Array(EDGE.length - 1);
    for (const x of ch) {
      const re = new Float64Array(N), im = new Float64Array(N);
      for (let i = 0; i < N; i++) { let j = 0; for (let b = 0, q = i; b < 11; b++, q >>= 1) j = j << 1 | q & 1; re[j] = (x[at + i] ?? 0) * win[i]; }
      for (let l = 2; l <= N; l *= 2) for (let i = 0; i < N; i += l) for (let q = 0; q < l / 2; q++) { const c = COS[q * N / l], s = SIN[q * N / l], u = i + q, v = u + l / 2, tr = re[v] * c - im[v] * s, ti = re[v] * s + im[v] * c; re[v] = re[u] - tr; im[v] = im[u] - ti; re[u] += tr; im[u] += ti; }
      for (let q = 1; q < N / 2; q++) { const f = q * SR / N, b = EDGE.findIndex((e, i) => f >= e && f < EDGE[i + 1]); if (b >= 0) out[b] += re[q] ** 2 + im[q] ** 2; }
    }
    return out;
  }
  return { EDGE, bands };
}
const lend = (page) => page.evaluate(`globalThis.kFilter = ${kFilter}; globalThis.gruppen = ${gruppen}`);

/* ---------------------------------------------------------------- Rundgang */
// Karten wie in js/main.js, die übrigen liegen unter ihrem Namen in modules/maps
const KARTEN = { kranplatz: 'js/map.js', nacht: 'js/night.js', fahrschule: 'js/school.js', tour: 'js/tour.js' }, EAR = 1.62, SCHRITT = -20, GEGNER = -15, DURCH = 3; // Die beiden stehen auch in ZIEL. DURCH: So viele dB soll ein Schritt in seiner besten Frequenzgruppe über der Umgebung liegen, ab -5 ahnt man ihn
// Ein freier Fleck, an dem man neben dem Klang stehen kann: am liebsten 2,5 m weg und mit Blick darauf. Hängt er hoch oben, ist es der Boden darunter
function beside(world, low, { x, y, z }) {
  let best = null;
  for (const r of [2.5, 2, 3, 3.5, 4.5, 6]) for (let i = 0; i < 16; i++) {
    const px = x + r * Math.cos(i * Math.PI / 8), pz = z + r * Math.sin(i * Math.PI / 8);
    for (let top = y + 1.5, n = 0; n < 5; n++) { // alle Böden von oben nach unten
      const h = world.ray(px, top, pz, 0, -1, 0, 60); if (!h.brush) break;
      const floor = top - h.t, flat = h.ny > 0.7 && !h.brush.air, { foot } = h.brush; top = floor - 0.05; // h ist geliehen, der nächste Strahl überschreibt es
      if (floor < low) break;
      if (!flat || world.solid(px, floor + 0.03, pz, M.r ?? 0.4, M.tall)) continue;
      const ey = floor + EAR, d = Math.hypot(r, ey - y), free = sight(world, px, ey, pz, { x, y, z }), w = Math.abs(d - 2.5) + (free ? 0 : 2.5);
      if (!best || w < best.w - 1e-6) best = { x: px, y: floor, z: pz, w, foot };
    }
  }
  for (let i = 0; !best && i < 16; i++) { const px = x + 2.5 * Math.cos(i * Math.PI / 8), pz = z + 2.5 * Math.sin(i * Math.PI / 8); if (sight(world, px, y, pz, { x, y, z })) best = { x: px, y: y - EAR, z: pz, luft: true }; } // hier kommt man nur im Flug vorbei
  return best;
}
// Wie behind() in sound/index.js: Der Klang sitzt in Wand oder Schild, gefragt wird ein Stück davor
function sight(world, x, y, z, o) { const dx = x - o.x, dy = y - o.y, dz = z - o.z, d = Math.hypot(dx, dy, dz), k = Math.min(0.6, d * 0.5) / (d || 1); return d <= 1.5 || world.sees(x, y, z, o.x + dx * k, o.y + dy * k, o.z + dz * k); }
export async function platz(id) {
  const file = KARTEN[id] ?? `modules/maps/${id}.js`, map = (await import(new URL('../../../' + file, import.meta.url).href)).buildMap(), world = new World(map.solids, map.water?.y), low = Math.max(map.killY ?? -1e3, map.water?.y ?? -1e3) + 0.1;
  const spots = (map.sounds ?? PLACES[id]?.spots ?? []).filter((e) => Array.isArray(e?.at) && !(e.gain <= 0)).map((e) => ({ name: e.name, x: e.at[0], y: e.at[1], z: e.at[2], gain: e.gain ?? 1, rare: !!e.every })), l = [], lost = [], starts = map.spawns.map((s, i) => ({ what: `Einstieg ${i + 1}`, x: s.x, y: s.y, z: s.z, yaw: s.yaw ?? 0 }));
  for (const o of spots) {
    const p = beside(world, low, o); if (!p) { lost.push(o.name); continue; }
    l.push({ what: `${p.luft ? 'Flug an' : 'neben'} ${o.name.slice(4)}`, foot: p.foot, x: p.x, y: p.y, z: p.z, yaw: Math.atan2(-(o.x - p.x), -(o.z - p.z)) + 0.64 }); // 37 Grad neben der Nase, wie bei der Messung einzelner Klänge
  }
  for (const most = Math.max(20, l.length + 6); starts.length && l.length < most;) { // Einstiege, die am weitesten weg von allem sind, was schon auf der Liste steht
    const far = (s) => Math.min(1e9, ...l.map((p) => Math.hypot(p.x - s.x, p.y - s.y, p.z - s.z))); starts.sort((a, b) => far(b) - far(a)); l.push(starts.shift());
  }
  for (const p of l) if (!p.foot) p.foot = world.ray(p.x, p.y + 0.5, p.z, 0, -1, 0, 4).brush?.foot;
  for (const p of l) p.foot = ['metal', 'wood', 'sand'].includes(p.foot) ? p.foot : 'stone';
  for (const p of l) p.near = spots.map((o) => ({ name: o.name, d: Math.hypot(o.x - p.x, o.y - p.y - EAR, o.z - p.z), dumpf: !sight(world, p.x, p.y + EAR, p.z, o) })).sort((a, b) => a.d - b.d);
  return { id, file, list: l, lost, spots };
}
// Zwei Rundgänge durch die echte Maschine, mit und ohne Ortsklänge. Zwischen zwei Plätzen bin ich kurz 5 km hoch in der Luft, damit nichts vom letzten nachklingt.
// Fernes (Möwen, Schiffshörner) bleibt aus, Seltenes wie die Katze meldet sich an jedem Platz in Hörweite genau einmal
async function rundgang(page, { id, file, list: l }, sec) {
  return page.evaluate(async ({ id, file, l, sec, EAR, LEAD }) => {
    const [{ list, render, later }, { createSound }, { createBus }, { newState }, { World }, { PLACES }, { buildMap }, THREE] = await Promise.all(['modules/weapons/sound/worker.js', 'modules/weapons/sound/index.js', 'js/bus.js', 'js/move.js', 'js/world.js', 'modules/weapons/sound/places.js', file, 'js/vendor/three.module.min.js'].map((f) => import('/' + f)));
    const map = buildMap(), world = new World(map.solids, map.water?.y), P = PLACES[id] ?? PLACES['*'], SR = 44100, GAP = 0.9, SOFT = 0.6, ONE = GAP + SOFT + sec, start = (i) => LEAD + i * ONE + GAP, FPS = 30; map.id = id;
    const once = (a) => a?.map((e) => (e?.every ? { ...e, every: [ONE - 0.3, ONE - 0.3] } : e)), movers = (map.env?.movers ?? []).filter((m) => m.sound); map.sounds = once(map.sounds);
    const names = new Set([P.loop, ...(map.sounds ?? P.spots ?? []).map((e) => e?.name), ...movers.map((m) => m.sound)]), all = await later().catch(list), cards = all.filter((c) => names.has(c.name)), made = new Map(), who = new Map(), mark = (n, x) => `${n} ${x[n >> 1]} ${x[n >> 2]}`;
    const get = (n, v) => { if (!made.has(n + v)) { const x = render(n, v); made.set(n + v, x); who.set(mark(x[0].length, x[0]), n); } return made.get(n + v); };
    for (const c of cards) for (let v = 0; v < c.n; v++) get(c.name, v);
    // Fahrende ziehen ihre Bahn wie in modules/maps/env.js
    const roads = movers.map((m) => { const pts = m.path.map((p) => new THREE.Vector3(...p)), c = pts.length < 3 && !m.closed ? new THREE.LineCurve3(...pts) : new THREE.CatmullRomCurve3(pts, !!m.closed, 'catmullrom', m.straight ? 0 : 0.5); c.arcLengthDivisions = 400; const len = c.getLength(); m.at = []; return { m, c, len, all: len + (m.closed ? 0 : (m.pause ?? 0) * m.speed), p: new THREE.Vector3() }; });
    const drive = (t) => { for (const { m, c, len, all, p } of roads) for (let j = 0, n = m.count ?? 1; j < n; j++) { const d = (((t * m.speed + (m.phase ?? 0) * all + j / n * all) % all) + all) % all; c.getPointAt(Math.min(1, d / len), p); const w = m.at[j] ??= {}; w.x = p.x; w.y = p.y; w.z = p.z; w.on = d <= len; } };
    const log = [], go = AudioBufferSourceNode.prototype.start, halt = AudioBufferSourceNode.prototype.stop; // welche Quellen laufen wann?
    AudioBufferSourceNode.prototype.start = function (t = 0, ...a) { const b = this.buffer; log.push({ ctx: this.context, src: this, name: who.get(mark(b.length, b.getChannelData(0))), t0: Math.max(t, this.context.currentTime), t1: this.loop ? 1e9 : Math.max(t, this.context.currentTime) + b.duration }); return go.call(this, t, ...a); };
    AudioBufferSourceNode.prototype.stop = function (t = 0) { const e = log.find((q) => q.src === this); if (e) e.t1 = Math.min(e.t1, Math.max(t, this.context.currentTime)); return halt.call(this, t); };
    async function walk(full) {
      const ctx = new OfflineAudioContext(2, Math.ceil(SR * start(l.length)), SR), s = Object.assign(newState(0, 0, 0), { ground: true, vx: 1e-9 }), me = { id: 'me', kind: 'me', alive: true, hp: 100, kills: 0, slot: 0, ads: 0, yaw: 0, pitch: 0, s, w: { ammo: [9, 9, 9, 9, 9], rockets: [] } }; // vx: Ein Sprung an den nächsten Platz ist kein Fahrtwind
      const S = createSound({ bus: createBus(), me: () => me, context: ctx, staff: {}, rnd: () => 0.5, eager: true, places: { [id]: { ...P, far: [], spots: full ? once(P.spots) : [] } }, recipes: { list: () => cards, render: get } });
      S.unlock(); S.setVolume(1, 'alles'); S.setWorld({ world, map: full ? map : { ...map, sounds: [], env: { ...map.env, movers: [] } } }); while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
      let n = 0;
      const frame = () => {
        const t = n++ / FPS, i = Math.floor((t - LEAD) / ONE), p = t >= LEAD && t >= start(i) - 1e-6 ? l[i] : null; if (full) drive(t);
        s.time = t; s.x = p?.x ?? 0; s.y = p?.y ?? 5e3; s.z = p?.z ?? 0; S.listener(s.x, s.y + EAR, s.z, p?.yaw ?? 0, 0); S.update(1 / FPS, me, [me], { left: 100 });
      };
      const step = () => { frame(); if ((n + 1) / FPS < ctx.length / SR) ctx.suspend(n / FPS).then(step); ctx.resume(); };
      ctx.suspend(0).then(step);
      const b = await ctx.startRendering(); S.dispose();
      return l.map((_, i) => { // Mittel über die ruhigen sec Sekunden, lauteste 125 ms schon ab kurz nach der Ankunft
        const from = Math.round((start(i) - 0.1) * SR), x = [0, 1].map((c) => kFilter(b.getChannelData(c).slice(from, from + Math.round((0.1 + SOFT + sec) * SR)))), w = Math.round(SR * 0.125), a = Math.round(0.3 * SR), m = Math.round((0.1 + SOFT) * SR); let sum = 0, best = 0, mid = 0;
        for (let q = a; q < x[0].length; q++) { const v = x[0][q] ** 2 + x[1][q] ** 2; sum += v; if (q >= a + w) sum -= x[0][q - w] ** 2 + x[1][q - w] ** 2; best = Math.max(best, sum); if (q >= m) mid += v; }
        const noise = new Float64Array(EDGE.length - 1), raw = [0, 1].map((c) => b.getChannelData(c)); let n = 0; for (let t = start(i) + SOFT; t < start(i) + SOFT + sec - 0.05; t += 0.1, n++) bands(raw, Math.round(t * SR)).forEach((v, k) => { noise[k] += v; });
        const over = (k) => Math.max(...feet[l[i].foot][k].map((A) => { const loud = Math.max(...A) / 10; return Math.max(...A.map((v, q) => (v < loud ? -99 : 10 * Math.log10(v / (noise[q] / n + 1e-7))))); })); // beste Frequenzgruppe wie bei --szene, aber nur dort gefragt, wo der Schritt selbst kräftig ist (bis 10 dB unter seiner stärksten)
        return { mid: 10 * Math.log10(mid / (x[0].length - m) + 1e-12), top: 10 * Math.log10(best / w + 1e-12), own: over(0), foe: over(1), names: log.filter((e) => e.ctx === ctx && e.name !== P.loop && e.name && e.t0 < start(i) + SOFT + sec && e.t1 > start(i) + 0.3).map((e) => e.name) };
      });
    }
    // Ein Schritt von mir und einer von einem Gegner in 8 m Entfernung, je Boden, ohne alles andere: Den Vergleich mit der Umgebung macht walk
    const { EDGE, bands } = gruppen(SR), feet = {};
    for (const foot of new Set(l.map((p) => p.foot))) {
      const c = all.find((q) => q.name === `step.${foot}`), ctx = new OfflineAudioContext(2, SR * (LEAD + 2), SR), me = { id: 'me', kind: 'me', alive: true, s: newState(0, 0, 0), w: { rockets: [] } }, x = render(c.name, 0);
      const S = createSound({ bus: createBus(), me, context: ctx, staff: {}, rnd: () => 0.5, eager: true, places: { '*': { loop: '', far: [] } }, recipes: { list: () => [{ ...c, n: 1 }], render: (n) => (n === c.name ? x : render(n, 0)) } });
      S.unlock(); while (S.ready < 1) await new Promise((r) => setTimeout(r, 2));
      S.setVolume(1, 'alles'); S.setWorld({ map: { id: 'leer' } }); S.update(0.016, me, [me], { left: 100 }); S.play(c.name, { delay: LEAD }); S.play(c.name, { delay: LEAD + 1, pos: { x: 4.8, y: 0.4, z: -6.4 } });
      const b = await ctx.startRendering(), ch = [0, 1].map((k) => b.getChannelData(k)); S.dispose(); feet[foot] = [0, 1].map((k) => [0, 0.012, 0.03].map((d) => bands(ch, Math.round((LEAD + k + d) * SR) - 200)));
    }
    const [full, bare] = await Promise.all([walk(true), walk(false)]);
    AudioBufferSourceNode.prototype.start = go; AudioBufferSourceNode.prototype.stop = halt;
    return { full, bare, loop: P.loop };
  }, { id, file, l, sec, EAR, LEAD });
}

if (process.argv[1]?.endsWith('mix.mjs')) {
  const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i < 0 ? d : args.splice(i, 2)[1]; }, away = Number(opt('--weg', 0)), out = opt('--wav', ''), all = args.includes('--alle');
  if (args.includes('--szene')) {
    const server = await serve(0), { browser, page, errors } = await open(`http://localhost:${server.address().port}/leer`, { quiet: true });
    try {
      await lend(page);
      const { rows, heard, wav: W } = await scene(page, !!out, SZENEN[args[args.indexOf('--szene') + 1]] ?? SZENEN.gefecht), bar = (x) => '#'.repeat(Math.max(0, Math.round(-x)));
      console.log('  s    Pegel  spitze   Kompressor im Mittel und höchstens   Begrenzung');
      for (const r of rows) console.log(`${r.t.toFixed(1).padStart(4)} ${r.rms.toFixed(1).padStart(7)} ${r.peak.toFixed(1).padStart(7)}   ${r.comp.toFixed(1).padStart(6)} ${r.deep.toFixed(1).padStart(6)} dB ${bar(r.comp).padEnd(18)} ${r.most > 0.05 ? `${r.most.toFixed(1)} dB, ${r.over.toFixed(0)} ms` : ''}`);
      console.log('\nKommt es durch? Abstand zum Rest in der besten Frequenzgruppe (0 dB = genauso laut wie alles andere dort, ab etwa -5 dB hört man es heraus)');
      for (const [n, l] of Object.entries(heard)) { const q = l.map((v) => v.best).sort((a, b) => a - b), mid = q[q.length >> 1], hz = l.map((v) => v.hz).sort((a, b) => a - b)[l.length >> 1]; console.log(`  ${n.padEnd(16)} ${String(l.filter((v) => v.best > -5).length).padStart(3)} von ${String(l.length).padEnd(3)} zu hören, Mitte ${mid?.toFixed(1).padStart(5)} dB bei ${Math.round(hz)} Hz, schwächster ${q[0]?.toFixed(1)} dB (bei ${l.find((v) => v.best === q[0])?.t.toFixed(2)} s)`); }
      if (out) { mkdirSync(out, { recursive: true }); for (const n in W) writeFileSync(`${out}/szene-${n}.wav`, wav(W[n], 44100)); console.log('WAVs:', out); }
    } catch (e) { console.log('FEHLER', String(e).slice(0, 1500)); }
    await browser.close(); server.close();
    const news = errors.filter((e) => !/404/.test(e)); if (news.length) console.log('Meldungen:', [...new Set(news)].slice(0, 4).join('\n').slice(0, 900));
    process.exit(0);
  }
  if (args.includes('--karte')) {
    const sec = Number(opt('--sek', 4)) || 4, id = args[args.indexOf('--karte') + 1], { MAPS } = await import('../../maps/index.js'), ids = [...Object.keys(KARTEN), ...MAPS.map((m) => m.id)];
    if (!ids.includes(id)) { console.log('Welche Karte? Es gibt:', ids.join(' ')); process.exit(1); }
    const T = await platz(id), server = await serve(0), { browser, page, errors } = await open(`http://localhost:${server.address().port}/leer`, { quiet: true }), db = (x) => (x - MARKE).toFixed(1).padStart(6), up = (v) => (v > 40 ? '>40' : v.toFixed(0)); // über 40 dB ist dort einfach nichts anderes
    try {
      await lend(page);
      const { full, bare, loop } = await rundgang(page, T, sec), mean = (l) => l.reduce((a, r) => a + r.mid, 0) / l.length, rows = T.list.map((p, i) => ({ ...p, ...full[i], bare: bare[i] }));
      console.log(`${id}: ${rows.length} Plätze, je ${sec} s, Hintergrund ${loop}. dB gegen die Marke, eigene Schritte liegen bei ${SCHRITT}, die eines Gegners aus 8 m bei ${GEGNER}`);
      console.log('                                           Umgebung      ohne Ortsklänge       Schritte darüber');
      console.log('   Platz                                Mittel lauteste   Mittel lauteste       eigene Gegner     was dort klingt (m, ~ = hinter einer Wand)');
      for (const r of rows) {
        const near = r.near.slice(), said = r.names.map((n) => { const k = near.findIndex((o) => o.name === n), o = near.splice(k, k < 0 ? 0 : 1)[0]; return { d: o?.d ?? 1e3, text: n.slice(4) + (o ? ` ${o.dumpf ? '~' : ''}${o.d.toFixed(1)}` : ' fährt') }; }).filter((q, i, a) => a.findIndex((x) => x.text === q.text) === i).sort((a, b) => a.d - b.d);
        r.flag = r.mid - MARKE > SCHRITT || Math.min(r.own, r.foe) < DURCH ? '!!' : r.top - MARKE > SCHRITT ? '! ' : '  ';
        console.log(`${r.flag} ${r.what.padEnd(14)} ${`(${[r.x, r.y, r.z].map((v) => v.toFixed(1)).join(' ')})`.padEnd(20)} ${db(r.mid)}  ${db(r.top)}   ${db(r.bare.mid)}  ${db(r.bare.top)}  ${`+${Math.max(0, r.mid - r.bare.mid).toFixed(1)}`.padStart(5)}  ${up(r.own).padStart(4)} ${up(r.foe).padStart(6)} dB   ${said.map((q) => q.text).join(', ') || 'nur der Hintergrund'}`);
      }
      const top = rows.reduce((a, r) => (r.mid > a.mid ? r : a)), peak = rows.reduce((a, r) => (r.top > a.top ? r : a)), loud = rows.filter((r) => r.flag === '!!'), short = rows.filter((r) => r.flag === '! '), say = (l) => l.map((r) => `${r.what} (${db(r.flag === '!!' ? r.mid : r.top).trim()})`).join(', ');
      console.log(`\nMittel über alle Plätze ${db(mean(rows)).trim()} dB, ohne Ortsklänge ${db(mean(bare)).trim()} dB. Am lautesten ist es ${top.what}: ${db(top.mid).trim()} dB im Mittel. Lauteste 125 ms: ${peak.what}, ${db(peak.top).trim()} dB.`);
      if (loud.length) console.log(`!! WARNUNG: Hier ist die Umgebung dauernd lauter als eigene Schritte (${SCHRITT} dB), oder Schritte liegen keine ${DURCH} dB mehr darüber: ${say(loud)}`);
      if (short.length) console.log(`!  Kurz lauter als eigene Schritte, im Mittel leiser: ${say(short)}`);
      const weak = rows.reduce((a, r) => (Math.min(r.own, r.foe) < Math.min(a.own, a.foe) ? r : a)); console.log(`Schritte kommen am schlechtesten durch ${weak.what}: eigene ${weak.own.toFixed(1)} dB über der Umgebung, die eines Gegners aus 8 m ${weak.foe.toFixed(1)} dB (beste Frequenzgruppe).`);
      if (!loud.length && !short.length) console.log(`Nirgends lauter als eigene Schritte (${SCHRITT} dB).`);
      if (T.lost.length) console.log('Kein Standplatz gefunden neben:', T.lost.join(' '));
    } catch (e) { console.log('FEHLER', String(e.stack ?? e).slice(0, 1500)); }
    await browser.close(); server.close();
    const news = errors.filter((e) => !/404/.test(e)); if (news.length) console.log('Meldungen:', [...new Set(news)].slice(0, 4).join('\n').slice(0, 900));
    process.exit(0);
  }
  const pats = all ? ['*'] : args;
  if (!pats.length) { console.log("node modules/weapons/tools/mix.mjs 'ar.*' 'step.*' [--weg 12] [--wav ordner] | --alle | --szene [kartoffel|scheiben] | --karte kranplatz"); process.exit(1); }
  const { list, later } = await import('../sound/worker.js'), cards = await later().catch(list), re = pats.map((p) => new RegExp('^' + p.replace(/\./g, '\\.').replace(/\*/g, '.*') + '$'));
  // Jeder Klang wird für jedes seiner Ziele gemessen, ohne Ziel einmal als eigener. Mit --weg nur aus dieser Entfernung
  const jobs = cards.filter((c) => re.some((r) => r.test(c.name))).flatMap((c) => (away ? [{ m: away }] : goals(c.name).length ? goals(c.name) : [{ m: 0 }]).map((g) => ({ ...g, c })));
  if (!jobs.length) { console.log('Nichts gefunden. Es gibt:', cards.map((c) => c.name).join(' ')); process.exit(1); }
  const server = await serve(0), { browser, page, errors } = await open(`http://localhost:${server.address().port}/leer`, { quiet: true });
  let rows = [];
  try {
    await lend(page);
    rows = await page.evaluate(async ({ jobs, keep, LEAD }) => {
      const { render } = await import('/modules/weapons/sound/worker.js'), { createSound } = await import('/modules/weapons/sound/index.js'), { createBus } = await import('/js/bus.js');
      const s = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, h: 1.8, ground: true, time: 1 }, me = { id: 'me', kind: 'me', alive: true, hp: 100, kills: 0, slot: 0, yaw: 0, pitch: 0, s, w: { ammo: [9, 9, 9, 9, 9], rockets: [] } }, SR = 44100, rows = [];
      async function measure(c, m, v, x) {
        const sec = x[0].length / SR, ctx = new OfflineAudioContext(2, Math.ceil(SR * (Math.min(sec, 6) + LEAD + 0.4)), SR);
        const S = createSound({ bus: createBus(), me, context: ctx, staff: {}, rnd: () => 0.5, eager: true, recipes: { list: () => [{ ...c, n: 1 }], render: (name) => (name === c.name ? x : [new Float32Array(64)]) } });
        S.unlock(); for (let i = 0; i < 200 && !S.has(c.name); i++) await new Promise((r) => setTimeout(r, 1));
        S.setVolume(1, 'alles'); S.update(0.016, me, [me], { left: 100 });
        S.play(c.name, { delay: LEAD, pos: m ? { x: m * 0.6, y: 1.2, z: -m * 0.8 } : null }); // Schleifen laufen einmal durch
        const b = await ctx.startRendering(), l = b.getChannelData(0), r = b.getChannelData(1); let peak = 0; for (let i = 0; i < l.length; i++) peak = Math.max(peak, Math.abs(l[i]), Math.abs(r[i]));
        const wav = keep ? [Array.from(l), Array.from(r)] : null, L = kFilter(l.slice()), R = kFilter(r.slice()), w = Math.round(SR * 0.125); let sum = 0, best = 0;
        for (let i = 0; i < L.length; i++) { sum += L[i] ** 2 + R[i] ** 2; if (i >= w) sum -= L[i - w] ** 2 + R[i - w] ** 2; best = Math.max(best, sum); }
        S.dispose?.(); rows.push({ name: c.name, m, v, sec, laut: 10 * Math.log10(best / w + 1e-12), peak: 20 * Math.log10(peak + 1e-9), wav });
      }
      const made = new Map(), get = (c, v) => { const k = c.name + v; if (!made.has(k)) made.set(k, render(c.name, v)); return made.get(k); }, todo = jobs.flatMap((j) => Array.from({ length: Math.min(j.c.n, 6) }, (_, v) => [j.c, j.m, v]));
      await Promise.all([0, 1].map(async () => { for (let j; (j = todo.shift());) try { await measure(...j, get(j[0], j[2])); } catch (e) { console.warn(`${j[0].name}#${j[2]}:`, e?.message ?? e); } }));
      return rows;
    }, { jobs, keep: !!out, LEAD });
  } catch (e) { console.log('FEHLER', String(e).slice(0, 1200)); }
  await browser.close(); server.close();
  const news = errors.filter((e) => !/404/.test(e)); // die leere Seite selbst fehlt mit Absicht
  if (news.length) console.log('Meldungen:', [...new Set(news)].slice(0, 4).join('\n').slice(0, 900));
  let off = 0, own = null;
  for (const { c: { name }, m, db: goal } of jobs) {
    const l = rows.filter((r) => r.name === name && r.m === m); if (!l.length) continue;
    const db = 10 * Math.log10(l.reduce((a, r) => a + 10 ** (r.laut / 10), 0) / l.length) - MARKE, d = goal === undefined ? 0 : db - goal, bad = Math.abs(d) > 2.5, spread = Math.max(...l.map((r) => r.laut)) - Math.min(...l.map((r) => r.laut));
    if (name === 'ar.shot' && !m) own = db;
    if (bad) off++;
    if (!all || bad) console.log(`${bad ? '!!' : '  '} ${(name + (m ? ` aus ${m} m` : '')).padEnd(26)} laut ${db.toFixed(1).padStart(6)} dB${goal === undefined ? '              ' : `  Ziel ${String(goal).padStart(5)}  ${d > 0 ? '+' : ''}${d.toFixed(1)}`}   spitze ${Math.max(...l.map((r) => r.peak)).toFixed(1)}${l.length > 1 ? `   Varianten streuen ${spread.toFixed(1)}` : ''}   ${l[0].sec.toFixed(2)} s`);
  }
  console.log(`${jobs.length} Messungen, ${off} mehr als 2,5 dB neben dem Ziel.${own === null ? '' : ` Der eigene Schuss liegt ${own.toFixed(1)} dB neben der Marke.`}`);
  if (out) { mkdirSync(out, { recursive: true }); for (const r of rows) if (r.wav) writeFileSync(`${out}/${r.name}#${r.v}${r.m ? `-${r.m}m` : ''}.wav`, wav(r.wav, 44100)); console.log('WAVs:', out); }
}
