// Tipps fürs Movement: Klappt jeder Text, wenn man ihn wörtlich nimmt? Wird nur abgehakt, was wirklich etwas gebracht hat? Stimmt der Rhythmus? Aufruf: node test/tips.test.mjs
import { createBus } from '../js/bus.js';
import { createGame } from '../js/game.js';
import { World } from '../js/world.js';
import { createKit } from '../js/mapkit.js';
import { M, speedOf } from '../js/move.js';
import { KEYS } from '../js/input.js';
import { LESSONS } from '../js/school.js';
import { createTips, useLabels } from '../js/tips.js';
import * as logic from '../modules/weapons/logic.js';

let bad = 0;
const ok = (n, c, t = '') => { console.log(c ? 'ok  ' : 'FAIL', n, t); if (!c) bad++; };

// Gerade so viel DOM, wie die Leiste braucht
class El {
  constructor(tag) { Object.assign(this, { tag, className: '', kids: [], text: '' }); }
  appendChild(k) { this.kids.push(k); return k; }
  replaceChildren(...k) { this.kids = k; }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(''); }
  set textContent(s) { this.text = String(s); this.kids = []; }
}
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => { m.set(k, v); }, removeItem: (k) => { m.delete(k); } }; };

// Große Ebene, eine Wand quer (z = -60) und eine längs (x = 6), im Westen Wasser
const kit = createKit(), P = { mat: 'concrete', col: 0xffffff };
kit.B(-20, -6, -900, 900, 0, 900, P); kit.B(-20, 0, -61, 5, 14, -60, P); kit.B(6, 0, -58, 7, 14, 200, P);
const world = new World(kit.solids, -2.2), MAP = { spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }], killY: -2.6, water: { y: -2.2 } }, D = Math.PI / 180;
const IDLE = { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };

// Spiel und Tipps zusammen, Bild für Bild wie in js/main.js
function rig({ settings = {}, mem = store(), map = MAP } = {}) {
  globalThis.document = { body: new El('body'), createElement: (t) => new El(t) };
  globalThis.localStorage = mem; globalThis.HOPS = { map };
  const bus = createBus(), T = createTips({ bus, settings }), el = document.body.kids[0], R = { bus, T, el, mem, sounds: 0, play: true };
  bus.on('ui', () => R.sounds++);
  R.G = createGame({ map, world, bus, weapons: logic, rng: () => 0.5 }); R.me = R.G.add({ id: 'me', name: 'Probe', kind: 'me' }); R.G.restart(0);
  R.put = (x, z, yaw = 0, v = 0, y = 0.02) => { Object.assign(R.me.s, { x, y, z, vx: -Math.sin(yaw) * v, vy: 0, vz: -Math.cos(yaw) * v }); R.me.yaw = yaw; };
  R.frame = (inp = {}) => { for (let k = 0; k < 2; k++) R.G.tick(M.tick, new Map([['me', { ...IDLE, yaw: R.me.yaw, pitch: R.me.pitch, ...(typeof inp === 'function' ? inp(R.me.s, R.me, k) : inp) }]])); T.update(1 / 64, R.me, R.play && R.me.alive); };
  // Läuft sec Sekunden oder bis stop() wahr ist, gibt die Dauer zurück
  R.run = (sec, inp, stop) => { let i = 0; for (; i < sec * 64 && !stop?.(); i++) R.frame(inp); return i / 64; };
  R.now = () => (el.className ? el.textContent : ''); R.good = () => el.className === 'an ok';
  R.done = () => JSON.parse(mem.getItem('hops-tips') ?? '[]').filter((x) => x !== 'v2');
  // Alles bis zu diesem Tipp schon gelernt, dann warten, bis er da steht
  R.until = (id) => { for (const k of ORDER) { if (k === id) break; T.learn(k); } R.run(4, {}, () => R.now()); return R; };
  return R;
}
const ORDER = ['hop', 'hook', 'slide', 'strafe', 'walljump', 'wallrun', 'perfect'], emit = (R, what, more = {}) => R.bus.emit('move', { id: 'me', what, v: 0, x: 0, y: 0, z: 0, speed: 10, ...more });

/* ----------------------------- Jeder Text wörtlich genommen, mit echter Physik */
// Zieht die Maus, solange er in der Luft ist, und wechselt mit jedem Sprung die Seite
function strafer(rate, more = () => ({})) {
  let side = -1, air = false, t = 0;
  return (s, me) => {
    const now = !s.ground; if (now && !air) { side = -side; t = 0; } air = now; t += M.tick;
    const a = more(t, s), pull = now && a.pull !== false; delete a.pull;
    return { r: now ? side : 0, yaw: me.yaw - (pull ? side * rate * D * M.tick : 0), jump: true, ...a };
  };
}
const DO = {
  hop: { start: (R) => R.put(-5, 0, 0, 9.6), inp: () => ({ f: 1, jump: true }), text: 'Leertaste halten, dann hüpfst du weiter, ohne zu bremsen', faster: 0 },
  slide: { start: (R) => R.put(-5, 0, 0, 9.6), inp: () => ({ f: 1, jump: true, slide: true }), text: 'Leertaste und Shift zusammen halten: Beim Landen kriegst du Schub', faster: 4 },
  hook: { start: (R) => { R.put(-5, -30); R.me.pitch = 0.3; }, inp: (s) => ({ hook: true, hookTap: !s.hook && s.z > -31 }), text: 'E halten: Der Greifhaken zieht dich dahin, wo du hinguckst', faster: 8 },
  strafe: { start: (R) => R.put(200, 0, 0, 9.6), inp: strafer(90), text: 'W loslassen, im Sprung D halten und die Maus den ganzen Sprung lang ruhig nach rechts ziehen. Nächster Sprung: A und links.', faster: 1 },
  walljump: { start: (R) => R.put(-5, -54, 0, 9.6), inp: (s) => ({ f: 1, jumpTap: s.ground ? s.z < -56 : s.time - s.bumpT < 0.05 }), text: 'Gegen eine Wand springen und dort noch mal Leertaste drücken: Walljump', faster: -0.3 },
  wallrun: { start: (R) => R.put(5.2, 60, -0.05, 9.6), inp: (s) => ({ f: 1, yaw: -0.05, jumpTap: s.ground && s.z < 58 }), text: 'Schräg an eine Wand springen und W halten: Wallrun', faster: 1 },
  perfect: { start: (R) => R.put(-5, 0, 0, 9.6), inp: (s, me) => ({ f: 1, jumpTap: s.ground ? s.time - s.landT > 0.5 : s.vy < 0 && s.y < 0.25 && s.time - s.tapT > 0.3 }), text: 'Leertaste genau bei der Landung antippen statt halten: perfekter Hop, noch mehr Tempo', faster: 0.8 },
};
for (const id of ORDER) {
  const R = rig().until(id), A = DO[id], shown = R.now(); A.start(R);
  const v0 = speedOf(R.me.s), sec = R.run(8, A.inp, R.good), v = speedOf(R.me.s);
  ok(`„${shown.slice(0, 34)}…“ wörtlich genommen klappt und wird grün`, shown === A.text && R.good() && v >= v0 + A.faster && R.done().includes(id), `nach ${sec.toFixed(1)} s, ${(v0 * 3.6).toFixed(0)} auf ${(v * 3.6).toFixed(0)} km/h`);
}
for (const [name, rate, more] of [['langsam', 60, () => ({})], ['schnell', 150, () => ({})], ['Leertaste getippt statt gehalten', 90, (t, s) => ({ jump: false, jumpTap: s.ground && s.time - s.landT > 0.08 })]]) {
  const R = rig().until('strafe'); R.put(200, 0, 0, 9.6); const sec = R.run(6, strafer(rate, more), R.good); R.run(5 - Math.min(5, sec), strafer(rate, more)); // wer übt, bleibt dran
  ok(`Strafen geht auch ${name}`, R.done().includes('strafe') && speedOf(R.me.s) > 11.5, `grün nach ${sec.toFixed(1)} s, nach 5 s ${(speedOf(R.me.s) * 3.6).toFixed(0)} km/h`);
}
{
  const names = ORDER.map((id) => rig().until(id).el).flatMap((e) => e.kids.filter((k) => k.tag === 'kbd').map((k) => k.textContent));
  ok('Reihenfolge: Hüpfen, Haken, Slide, Strafen, Wände, perfekte Hops', names.join() === 'Leertaste,E,Leertaste,Shift,W,D,A,Leertaste,W,Leertaste', names.join());
}

{
  // Neonwelle ist ein Surf-Kurs, dort hilft der Haken kaum. Nach dem Hüpfen kommt gleich der nächste Tipp, auf anderen Karten bleibt er
  const next = (id) => { const R = rig({ map: { ...MAP, id } }); R.T.learn('hop'); R.run(4, {}, () => R.now()); return R.now(); };
  const neon = rig({ map: { ...MAP, id: 'neonwelle' } }), seen = new Set(); for (let i = 0; i < 300 * 4; i++) { neon.run(0.25); if (neon.now()) seen.add(neon.now()); }
  ok('Neonwelle: kein Tipp zum Greifhaken, alle anderen schon', seen.size === ORDER.length - 1 && ![...seen].some((x) => /Greifhaken/.test(x)) && /^Leertaste und Shift/.test(next('neonwelle')) && /Greifhaken/.test(next('wolkenlauf')), `${seen.size} Tipps`);
}

/* ------------------------------------------ Abgehakt wird nur, was etwas bringt */
{
  const R = rig().until('strafe'); R.put(200, 0, 0, 9.6); R.run(6, { f: 1, jump: true, slide: true });
  ok('Strafen: Tasten halten zählt nicht, auch mit 60 km/h', speedOf(R.me.s) > 16 && !R.done().includes('strafe') && !R.good(), `${(speedOf(R.me.s) * 3.6).toFixed(0)} km/h`);
  const J = rig().until('strafe'); J.put(200, 0, 0, 9.6); J.run(6, strafer(230, (t) => ({ f: 1, pull: t < 0.2 }))); ok('Strafen: kurzer Ruck mit der Maus zählt nicht', !J.done().includes('strafe'));
  const H = rig().until('strafe'); for (let i = 0; i < 4; i++) { emit(H, 'hook'); H.bus.emit('hop', { id: 'me', gain: 4, sync: 1, speed: 15, chain: 0 }); emit(H, 'jump'); } ok('Strafen: Tempo vom Haken zählt nicht', !H.done().includes('strafe'));
}
{
  const R = rig(); R.put(200, 0, 0, 9.6); R.run(0.6, { f: 1, slide: true }); R.run(1, { f: 1 });
  ok('Einmal Shift beim Laufen: Der Slide-Tipp kommt trotzdem', !R.done().includes('slide') && /Shift/.test(R.until('slide').now()), R.now().slice(0, 30));
  const W = rig(); W.put(5.2, 60, -0.05, 9.6); W.run(2, DO.wallrun.inp); W.put(-5, -30); W.me.pitch = 0.3; W.run(0.1, { hook: true, hookTap: true }); W.run(0.5);
  ok('Ein zufälliger Wallrun und ein Haken ohne Zug haken nichts ab', !W.done().length, W.done().join());
}
{
  const R = rig(); R.run(4, {}, () => R.now()); // Tipp 1 steht, der Spieler macht etwas anderes
  for (let i = 0; i < 2; i++) { R.put(5.2, 60, -0.05, 9.6); R.run(2.2, DO.wallrun.inp); }
  ok('Solange ein Tipp steht, zählt auch jede andere Technik', /^Leertaste halten/.test(R.now()) && R.done().includes('wallrun'), R.done().join());
}
{
  const R = rig(); R.put(200, 0, 0, 9.6); R.run(3, strafer(100));
  ok('Wer strafen kann, ist damit fertig, bevor der Tipp kommt', R.done().includes('strafe'));
  const mem = store(); mem.setItem('hops-tips', '["hop","strafe","slide","hook"]');
  ok('Alter Stand: Strafen und Slide zählen neu, der Rest bleibt', /Shift/.test((() => { const S = rig({ mem }); S.run(4, {}, () => S.now()); return S.now(); })()));
}

/* ------------------------------------------------------------------- Rhythmus */
{
  const R = rig(), first = R.run(5, {}, () => R.now()); ok('Der erste Tipp kommt nach 2 bis 3 s', first > 2 && first < 3, `${first.toFixed(1)} s`);
  R.run(5); const text = R.now(); R.G.die(R.me, null, 0, false); R.run(2.4); const dead = R.now(); R.G.spawn(R.me); const rest = R.run(20, {}, () => !R.now());
  ok('Im Tod bleibt er stehen, und danach läuft nur die Restzeit', dead === text && rest > 4 && rest < 6, `noch ${rest.toFixed(1)} s`);
  const gap = R.run(9, {}, () => R.now()); ok('Danach Pause, dann der Haken, und das in der ersten halben Minute', gap > 4 && /^E halten/.test(R.now()), `${gap.toFixed(1)} s`);
}
{
  const R = rig().until('hop'); R.put(200, 0, 0, 9.6); R.run(6, DO.hop.inp, R.good); const word = R.now(), sound = R.sounds, stay = R.run(5, DO.hop.inp, () => !R.now()), gap = R.run(9, DO.hop.inp, () => R.now());
  ok('Geschafft: kurzes Lob mit Ton, dann Ruhe', word === 'Hüpfen sitzt' && sound === 1 && stay > 1 && stay < 2.5 && gap > 2.5 && gap < 5, `${stay.toFixed(1)} s Lob, ${gap.toFixed(1)} s Pause`);
}
for (const [name, type, d] of [['Kill', 'kill', { from: 'me', to: 'b', slot: 0 }], ['Ansage', 'call', { to: 'me', big: 'Du hast das Paket' }]]) {
  const R = rig(); R.run(3); const text = R.now(); R.bus.emit(type, d); R.run(1.6); const during = R.now(), back = R.run(4, {}, () => R.now());
  ok(`${name}: Der Tipp macht der großen Meldung Platz und kommt zurück`, text && !during && R.now() === text && back < 1.5);
  const S = rig(); S.run(2.3); S.bus.emit(type, d); S.run(2); ok(`${name}: Währenddessen fängt keiner an`, !S.now() && S.run(4, {}, () => S.now()) < 2);
}
{
  const R = rig(); R.run(3); const text = R.now(), calm = [];
  for (let i = 0; i < 20; i++) { R.bus.emit(i % 2 ? 'hit' : 'hurt', { from: i % 2 ? 'me' : 'b', to: i % 2 ? 'b' : 'me', dmg: 5 }); R.run(1); calm.push(!R.now()); }
  const back = R.run(4, {}, () => R.now()), same = R.now() === text, left = R.run(20, {}, () => !R.now());
  ok('Im Kampf ist die Leiste leer, danach steht derselbe Tipp mit seiner Restzeit wieder da', calm.every(Boolean) && back > 2 && back < 2.7 && same && left > 8, `nach ${back.toFixed(1)} s zurück, dann noch ${left.toFixed(1)} s`);
  const S = rig(); for (let i = 0; i < 6; i++) { S.bus.emit('hurt', { from: 'b', to: 'me', dmg: 5 }); S.run(1); } ok('Im Kampf fängt auch keiner an, danach schon', !S.now() && S.run(4, {}, () => S.now()) < 2.7);
  const L = rig(); L.run(10); const old = L.now(); L.bus.emit('hurt', { from: 'b', to: 'me', dmg: 5 }); L.run(0.1); L.run(9.5, {}, () => L.now()); ok('Wer ihn schon 7 s lesen konnte, bekommt nach dem Kampf den nächsten', /^Leertaste halten/.test(old) && /^E halten/.test(L.now()), L.now().slice(0, 30));
}
{
  const R = rig(), seen = []; let last = '';
  const round = () => { for (let i = 0; i < 300 * 4; i++) { R.run(0.25); if (R.now() !== last) { last = R.now(); if (last) seen.push(last.slice(0, 22)); } } };
  round(); const one = seen.length, twice = new Set(seen).size; R.G.restart(0); seen.length = 0; round();
  ok('Wer nichts davon benutzt, sieht jeden Tipp genau einmal pro Runde', one === 7 && twice === 7 && seen.length === 7, `${one} und ${seen.length}`);
  for (const id of ORDER) R.T.learn(id); R.G.restart(0); seen.length = 0; round(); const later = rig({ mem: R.mem }); later.run(120);
  ok('Wer alles kann, sieht keine mehr', !seen.length && !later.now());
}

/* ------------------------------------------------ Sätze für einen bestimmten Moment */
const drown = (R) => { R.put(-24, 0); R.run(3, {}, () => !R.me.alive); R.frame(); };
{
  const R = rig(); drown(R); const text = R.now(), high = R.el.className === 'an tot'; R.run(2.4); R.G.spawn(R.me); const more = R.run(9, {}, () => !R.now());
  ok('Nach dem ersten Bad: So kommt man übers Wasser', high && text === 'Mit Anlauf aufs Wasser springen und Leertaste halten, dann flitschst du drüber.' && more > 3, `im Tod und noch ${more.toFixed(1)} s danach`);
  drown(R); ok('Beim zweiten Bad nicht noch mal', !/Anlauf/.test(R.now())); const S = rig({ mem: R.mem }); drown(S); ok('Auch nicht nach dem Neuladen', !/Anlauf/.test(S.now()));
  const F = rig({ map: { ...MAP, water: null } }); drown(F); ok('Karte ohne Wasser: kein Wort davon', !F.now());
  const W = rig(), skims = []; W.bus.on('move', (d) => { if (d.what === 'skim') skims.push(d.x); }); W.put(-12, 0, Math.PI / 2); W.run(4, (s) => ({ f: 1, jump: s.x < -19 }), () => !W.me.alive);
  ok('Wörtlich genommen flitscht man wirklich', skims.length >= 2 && W.me.s.x < -30, `${skims.length} Aufsetzer, ${(-20 - W.me.s.x).toFixed(0)} m weit`);
}
{
  const R = rig(); R.run(3); const empty = () => { R.me.w.ammo[0] = 0; R.me.w.next[0] = 0; R.run(2.2); };
  empty(); const one = R.now(); empty(); const two = R.now(); ok('Zweimal leergeschossen und nie selbst nachgeladen: R erklären', !/^R lädt/.test(one) && /^R lädt nach/.test(two), two.slice(0, 40));
  const S = rig(); S.run(0.1); S.me.w.ammo[0] = 20; S.run(2, { reload: true }); for (let i = 0; i < 3; i++) { S.me.w.ammo[0] = 0; S.run(2.2); } ok('Wer selbst nachlädt, braucht das nicht', !/lädt nach/.test(S.now()) && S.done().includes('reload'));
}
{
  const R = rig(); R.put(200, 0, 0, 9.6); R.run(2.4, { f: 1, slide: true }); ok('Shift gehalten wie Sprint: ein Satz dazu', R.now() === 'Shift ist der Slide, kein Sprint. Lass los, du rennst schon.', `${(speedOf(R.me.s) * 3.6).toFixed(0)} km/h`);
  R.run(2, { f: 1 }); ok('Und Loslassen macht wirklich schneller', speedOf(R.me.s) > 9.4);
  const S = rig(); S.run(2.4, { slide: true }); ok('Ducken im Stand ist kein Sprint', !/Sprint/.test(S.now()));
}
{
  const R = rig(); R.run(3); const tip = R.now(); R.bus.emit('kill', { from: 'me', to: 'b', slot: 0 }); R.bus.emit('flow', { id: 'me', level: 1, up: true }); R.run(1.5); const during = R.now(); R.run(1.5);
  ok('Schwung wird nach der Kill-Meldung erklärt', !during && /^Läuft!/.test(R.now()));
  R.run(9, {}, () => !/^Läuft!/.test(R.now())); R.run(3, {}, () => R.now()); ok('Danach steht der alte Tipp wieder da', R.now() === tip);
  const S = rig(); S.bus.emit('hurt', { from: 'b', to: 'me', dmg: 5 }); emit(S, 'surf'); S.run(1); const busy = S.now(); S.run(1.2); const late = S.now(); emit(S, 'surf'); S.frame();
  ok('Surfen im Kampf: lieber beim nächsten Mal als zu spät', !/surfst/.test(busy + late) && /^Du surfst!/.test(S.now()));
  S.run(1); drown(S); const wet = S.now(); S.run(2.4); S.G.spawn(S.me); S.run(12); emit(S, 'surf'); S.frame(); const again = S.now(); // von der Schräge ins Hafenbecken gerutscht
  ok('Ins Wasser gerutscht: kein „Du surfst!“ auf dem Todesbild, beim nächsten Mal steht es wieder da', !/surfst/.test(wet) && /^Du surfst!/.test(again), wet.slice(0, 24));
  S.run(6); S.G.die(S.me, null, 0, false); S.run(0.5); const dead = S.now(); S.run(2); S.G.spawn(S.me); S.run(1); emit(S, 'surf'); S.frame(); ok('Schon gelesen: weg ist es trotzdem, kommt aber nicht noch mal', !/surfst/.test(dead + S.now()));
}

{
  const R = rig(); R.run(3); R.T.want('sticker', 6); R.frame(); const text = R.now(), stay = R.run(9, {}, () => !R.now()); R.run(3); R.T.want('sticker', 6); R.frame();
  ok('T ohne Wand in der Nähe: ein Satz dazu, einmal', text === 'Aufkleber brauchen eine Wand: Geh dicht ran und drück T.' && stay > 5.5 && !/Aufkleber/.test(R.now()), text);
}

/* ------------------------------------------------ Tagestour: der Satz zum Abschnitt */
{
  const zone = (z) => ({ x: 0, y: 0, z, r: 3, h: 9, yaw: 0 }), lesson = (id, hook) => ({ id, title: '', text: '', allow: [4], ...(hook ? { hook: true } : {}) });
  const tour = { ...MAP, tour: true, course: { start: zone(0), checkpoints: [zone(-12), zone(-24), zone(-36)], finish: zone(-48), lessons: [lesson('flitschen'), lesson('haken', true), lesson('luecken'), lesson('slide')] } };
  const mem = store(), R = rig({ map: tour, mem }), go = (z) => { R.put(0, z); R.frame(); };
  R.run(2); ok('Tagestour: Im Startfeld steht schon der Satz zum ersten Abschnitt', /^Anlauf nehmen, erst an der Kante/.test(R.now()), R.now());
  R.run(40); ok('Er bleibt, bis du drüben bist', /^Anlauf nehmen/.test(R.now()));
  go(-7); R.run(1); R.G.backToCheckpoint(R.me); R.frame(); ok('Auch nach einem Sturz', /^Anlauf nehmen/.test(R.now()));
  go(-7); go(-12); const quiet = R.now(), wait = R.run(9, {}, () => R.now()); ok('Danach kommt der nächste, erst nach der Zwischenzeit', !quiet && wait > 2 && wait < 3 && R.now() === 'Erst auf die rote Boje gucken, dann abspringen und sofort E halten. Loslassen, sobald du drunter durch bist', `${wait.toFixed(1)} s ${R.now()}`);
  go(-24); R.run(2.6); const free = R.now(); R.run(3.2); ok('Ohne eigenen Satz geht es normal weiter', !/Boje|Anlauf/.test(free + R.now()) && /hüpfst du weiter/.test(R.now()), R.now());
  go(-36); R.run(3); const last = R.now(); go(-48); R.run(20); ok('Im Ziel ist Schluss damit', /^Vor den Containern Shift halten/.test(last) && !/Containern/.test(R.now()), last);
  ok('Gemerkt', ['tour-flitschen', 'tour-haken', 'tour-slide'].every((x) => R.done().includes(x)), R.done().join(' '));
  const S = rig({ map: tour, mem }); S.run(4); ok('Am nächsten Tag kommt er nicht wieder', !/Anlauf/.test(S.now()), S.now());
  const Q = rig({ map: { ...tour, tour: false } }); Q.run(4); ok('Auf anderen Strecken auch nicht', !/Anlauf/.test(Q.now()), Q.now());
}

/* ------------------------------------------------ Fahrschule, Optionen, Nachrichten */
{
  const R = rig(); R.T.quiet = true; const seen = new Set(), watch = (sec, inp) => R.run(sec, inp, () => { seen.add(R.now()); return false; });
  R.put(200, 0, 0, 9.6); watch(4, DO.hop.inp); watch(3, strafer(100)); emit(R, 'surf'); R.bus.emit('flow', { id: 'me', level: 1, up: true }); watch(1); R.T.learn('slide'); drown(R); watch(1);
  ok('Fahrschule: alles still, aber es zählt mit', [...seen].join('') === '' && ['hop', 'strafe', 'slide'].every((x) => R.done().includes(x)) && !['surf', 'flow', 'skim'].some((x) => R.done().includes(x)), R.done().join());
  R.T.say('Nachricht', 1); R.G.spawn(R.me); R.frame(); ok('Eine Nachricht vom Spiel kommt trotzdem', R.now() === 'Nachricht');
  ok('Jede Station der Fahrschule hakt einen Tipp ab, den es gibt', LESSONS.every((l) => !l.tip || [...ORDER, 'surf', 'flow'].includes(l.tip)));
}
{
  const R = rig({ settings: { tips: false } }); R.run(4); drown(R); R.run(1); ok('Tipps abgeschaltet: nichts zu sehen', !R.now());
  const settings = { keys: { jump: ['KeyZ'], slide: ['Mouse1'] } }; useLabels((c) => (c === 'KeyZ' ? 'Y' : c.replace('Key', ''))); const K = rig({ settings }).until('slide');
  ok('Es stehen deine Tasten da', K.now().startsWith('Y und Mausrad'), K.now().slice(0, 30));
  settings.keys.jump = ['KeyB']; K.play = false; K.run(0.1); const paused = K.now(); K.play = true; K.run(0.1); ok('Pause blendet ihn aus, danach mit neuer Taste zurück', !paused && K.now().startsWith('B und'));
  K.T.say('Kurz was anderes', 2); K.run(1); const note = K.now(); K.run(2.5); ok('Nachricht geht vor, danach steht der Tipp wieder da', note === 'Kurz was anderes' && K.now().startsWith('B und'));
  K.T.reset(); ok('Von vorn: alles wieder offen', !K.done().length && K.run(4, {}, () => /ohne zu bremsen/.test(K.now())) < 2);
  K.bus.emit('match', { phase: 'end', left: 0 }); K.play = false; K.me.alive = false; K.run(0.1); ok('Nach dem Abpfiff ist die Leiste leer', !K.now());
  const B = rig({ mem: { getItem() { throw new Error('gesperrt'); }, setItem() { throw new Error('gesperrt'); }, removeItem() { throw new Error('gesperrt'); } } }); B.T.learn('hop'); B.T.reset(); ok('Geht auch ohne Speicher', B.run(4, {}, () => B.now()) < 3);
}
console.log(`${bad ? `${bad} Fehler` : 'alles grün'}`);
process.exit(bad ? 1 : 0);
