// In welchem Raum stecke ich, und wie hallt es dort? node --test modules/weapons/test/raum.test.mjs
// Die Räume sind aus denselben Körpern gebaut wie die Karten, die Strahlen sind die echten aus js/world.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../../js/world.js';
import { createKit } from '../../../js/mapkit.js';
import { createRoom, readEcho, boxAt, fixed, SIZES, KEYS } from '../sound/raum.js';
import { render } from '../sound/worker.js';
import { SR, filter } from '../sound/dsp.js';

const near = (a, b, eps, text) => assert.ok(Math.abs(a - b) <= eps, `${text ?? ''} ${a} statt ${b}`);
const world = (fn) => { const K = createKit(); K.B(-100, -1, -100, 100, 0, 100); fn?.(K.B, K); return new World(K.solids); };
const at = (W, x, y, z, map = {}) => { const R = createRoom(); R.set({ world: W, map }); return { ...R.step(1 / 60, x, y, z) }; };
// Schachtel aus sechs Platten. open = welche Seiten fehlen, z. B. ['z1']
const box = (B, [x0, y0, z0], [x1, y1, z1], { o = {}, w = 0.2, open = [] } = {}) => {
  const P = { x0: [x0 - w, y0, z0 - w, x0, y1, z1 + w], x1: [x1, y0, z0 - w, x1 + w, y1, z1 + w], z0: [x0, y0, z0 - w, x1, y1, z0], z1: [x0, y0, z1, x1, y1, z1 + w], y1: [x0 - w, y1, z0 - w, x1 + w, y1 + w, z1 + w] };
  for (const k in P) if (!open.includes(k)) B(...P[k], o);
};
const METAL = { o: { foot: 'metal' }, w: 0.1 };
const container = world((B) => box(B, [-1.2, 0.1, -6], [1.2, 2.6, 6], { ...METAL, open: ['z1'] }));
const tunnel = world((B) => box(B, [-2.5, 0, -15], [2.5, 3.2, 15], { open: ['z0', 'z1'] }));
const hall = world((B) => { box(B, [-14, 0, -11], [14, 9, 11], { open: ['z1'] }); B(-14, 0, 11, -2, 9, 11.2); B(2, 0, 11, 14, 9, 11.2); B(-2, 4, 11, 2, 9, 11.2); }); // Tor 4 x 4 m

test('Container, Unterführung und Halle klingen verschieden groß', () => {
  const a = at(container, 0, 1.7, 0), b = at(tunnel, 0.8, 1.6, 0), c = at(hall, 3, 1.6, -2);
  for (const r of [a, b, c]) assert.ok(r.k > 0.9 && r.wet >= 0.3 && r.wet <= 0.45, JSON.stringify(r));
  assert.deepEqual([a.t60, b.t60, c.t60], SIZES); assert.deepEqual([a.key, b.key, c.key], KEYS); assert.ok(a.wet > c.wet, 'kleine Räume antworten lauter');
});
test('Überall in der Halle, nicht nur in der Mitte', () => {
  let low = 1; for (let x = -13; x <= 13; x += 2) for (let z = -10; z <= 9; z += 1.9) { const r = at(hall, x, 1.6, z); low = Math.min(low, r.k); assert.equal(r.t60, 2.2, `${x}, ${z}`); }
  assert.ok(low > 0.6, `schwächste Stelle ${low}`);
});
test('Ein kurzer Durchgang hat in seiner Mitte kein Loch', () => {
  const W = world((B) => box(B, [-3, 0, -5], [3, 3, 5], { open: ['z0', 'z1'] })), R = createRoom(); R.set({ world: W }); let z = 12, low = 1; R.step(1 / 60, 0.4, 1.6, z);
  while (z > -12) { z -= 9.6 / 60; const k = R.step(1 / 60, 0.4, 1.6, z).k; if (Math.abs(z) < 2.5) low = Math.min(low, k); } assert.ok(low > 0.5, `nur ${low}`); assert.equal(R.now.k, 0);
});
test('Draußen hallt es nicht: Platz, Balken, Vordach, Gasse, Kistenstapel, unsichtbare Decke', () => {
  const quiet = (W, x, y, z, text) => assert.equal(at(W, x, y, z).k, 0, text);
  quiet(world(), 0, 1.6, 0, 'Platz');
  quiet(world((B) => { B(-40, 8, -0.8, 40, 9.5, 0.8, METAL.o); B(-6, 0, -9, 6, 2.6, -6, METAL.o); B(-6, 0, 6, 6, 5.2, 9, METAL.o); }), 0, 1.6, 0, 'unter dem Kranbalken, Container links und rechts');
  for (const deep of [2, 4, 8]) for (const d of [0.4, 1, 2, 4]) quiet(world((B) => { B(-30, 0, -10, 30, 8, -2); B(-30, 4, -2, 30, 4.2, -2 + deep); }), 0, 1.6, -2 + d, `unter einem Vordach an der Hauswand, ${deep} m tief`);
  quiet(world((B) => { B(-30, 0, -10, 30, 12, -2); B(-30, 0, 2, 30, 12, 10); }), 0, 1.6, 0, 'Gasse');
  quiet(world((B) => { B(-30, 0, -10, 30, 12, -2); B(-30, 0, 2, 30, 12, 10); B(-1.5, 5, -2, 1.5, 5.3, 2); }), 0, 1.6, 0, 'Brücke über der Gasse');
  quiet(world((B) => { B(-3, 0, -3, -0.6, 2.4, 3); B(0.6, 0, -3, 3, 2.4, 3); B(-3, 0, 3, 3, 2.4, 5); }), 0, 1.6, 0, 'zwischen Kisten');
  const clip = world((B) => box(B, [-14, 0, -11], [14, 9, 11])); for (const b of clip.brushes.slice(1)) b.clip = true; quiet(clip, 0, 1.6, 0, 'Grenze der Karte');
  for (const b of clip.brushes) { b.clip = false; b.air = true; } quiet(clip, 0, 1.6, 0, 'Hakenziele');
});
test('Tür: einmal an, einmal aus, sofort beim Hineinlaufen, auch wer auf der Schwelle wackelt, hört kein Flattern', () => {
  const R = createRoom(), dt = 1 / 60; let z = 16, flips = 0, was = 0, deep = 0, t = 0;
  R.set({ world: hall }); R.step(dt, 0, 1.6, z);
  const go = (to, v) => { while (Math.abs(to - z) > 0.01) { z += Math.sign(to - z) * Math.min(v * dt, Math.abs(to - z)); const k = R.step(dt, 0.3, 1.6, z).k; if (k > 0 !== was > 0) flips++; if (!deep && z < 11) { t += dt; if (k > 0.9) deep = t; } was = k; } };
  go(2, 9.6); assert.equal(flips, 1); assert.ok(was > 0.9 && deep < 0.45, `voll nach ${deep} s`); go(18, 9.6); assert.equal(flips, 2); assert.equal(was, 0);
  for (let s = 13; s > 8; s -= 0.25) { go(s, 5); flips = 0; for (let i = 0; i < 240; i++) { const k = R.step(dt, 0.3, 1.6, s + 0.06 * Math.sin(i * 0.4)).k; if (k > 0 !== was > 0) flips++; was = k; } assert.ok(flips <= 1, `bei ${s}: ${flips} Wechsel`); }
});
test('Kein Müll: step gibt immer dasselbe Objekt zurück, und je Bild sind es wenige Strahlen', () => {
  const R = createRoom(); let n = 0, most = 0; R.set({ world: { nodes: 1, ray: (...a) => { n++; return hall.ray(...a); }, get hit() { return hall.hit; } } });
  const r = R.step(1 / 60, 0, 1.6, 0); for (let i = 0; i < 600; i++) { n = 0; assert.equal(R.step(1 / 60, 0.001 * i, 1.6, 0), r); most = Math.max(most, n); } assert.ok(most <= 15, `${most} Strahlen`);
});
test('Ein Einstieg oder die Kamera der Wiederholung gilt vom ersten Bild an', () => {
  const R = createRoom(); R.set({ world: hall }); assert.equal(R.step(1 / 60, 0, 1.6, 40).k, 0); assert.ok(R.step(1 / 60, 0, 1.6, 0).k > 0.9); assert.equal(R.step(1 / 60, 0, 1.6, 40).k, 0);
});

const E = (min, max, t60, wet) => ({ min, max, t60, wet });
test('map.echo geht vor, der kleinste Kasten gilt, wet 0 heißt ausdrücklich kein Hall', () => {
  const map = { echo: [E([-14, 0, -11], [14, 9, 11], 3, 0.5), E([-14, 0, -11], [-8, 4, -5], 0.5, 0.35), E([8, 0, -11], [14, 4, -5], 1, 0)] };
  const g = (x, y, z) => { const { t60, wet, k } = at(hall, x, y, z, map); return [t60, wet, k]; };
  assert.deepEqual(g(0, 1.6, 0), [3, 0.5, 1]); assert.deepEqual(g(-10, 1.6, -8), [0.5, 0.35, 1]); assert.equal(g(10, 1.6, -8)[2], 0); assert.equal(g(0, 1.6, 40)[2], 0);
  assert.deepEqual(g(0, 8.9, 0), [3, 0.5, 1]); const bare = createRoom(); bare.set({ map }); assert.equal(bare.step(0.016, 0, 1.6, 0).k, 1, 'auch ohne Welt'); assert.equal(bare.step(0.016, 0, 1.6, 40).k, 0);
  // Auf der Kante klebt der Kasten ein Stück, damit es nicht flattert. Danach sagen die Strahlen sofort, was ist
  const R = createRoom(); R.set({ world: world(), map: { echo: [E([-2, 0, -15], [2, 3, 15], 2.4, 0.5)] } }); assert.equal(R.step(0.016, 0, 1.6, 0).k, 1); assert.equal(R.step(0.016, 2.3, 1.6, 0).k, 1); assert.equal(R.step(0.016, 2.5, 1.6, 0).k, 0); assert.equal(R.step(0.016, 2.3, 1.6, 0).k, 0);
  const D = createRoom(); D.set({ world: hall, map: { echo: [E([-14, 0, -11], [0, 9, 11], 1.3, 0.4)] } }); D.step(0.016, -1, 1.6, 0); assert.equal(D.step(0.016, 1, 1.6, 0).t60, 2.2, 'aus dem Kasten in den Rest der Halle: ohne Loch dazwischen');
});
test('Ein Gang aus mehreren Kästen teilt sich einen Klang, verdrehte Ecken gehen, Kaputtes fällt weg', () => {
  const l = readEcho({ echo: [E([0, 0, 0], [5, 3, 30], 2.4, 0.5), E([5, 0, 25], [15, 3, 30], 2.4, 0.4), E([9, 4, 9], [1, 0, 1], 1, 0.3)] });
  assert.equal(new Set(l.map((r) => r.key)).size, 2); assert.deepEqual(l.map((r) => r.vol), [256, 256 + 0 === 256 ? 150 : 0, 450].sort((a, b) => a - b)); assert.ok(boxAt(l, 2, 1, 2)?.t60 === 1); assert.equal(boxAt(l, 40, 1, 2), null);
  const junk = [null, 7, 'x', {}, { min: [0, 0, 0] }, { min: [0, 0], max: [1, 1] }, { min: [0, NaN, 0], max: [1, 1, 1] }, { min: 'abc', max: 'def' }, { min: [0, 0, 0], max: [1, Infinity, 1] }];
  assert.deepEqual(readEcho({ echo: junk }), []); for (const m of [null, undefined, {}, { echo: null }, { echo: 5 }, { echo: {} }]) assert.deepEqual(readEcho(m), []);
  const odd = readEcho({ echo: [{ min: [0, 0, 0], max: [0, 0, 0] }, E([0, 0, 0], [1, 1, 1], NaN, NaN), E([0, 0, 0], [2, 2, 2], -4, 9), E([0, 0, 0], [3, 3, 3], 99, -1)] });
  assert.deepEqual(odd.map((r) => [r.t60, r.wet]), [[1.2, 0.4], [1.2, 0.4], [1.2, 0.8], [6, 0]]); for (const r of odd) assert.ok(!/NaN|undefined/.test(r.key), r.key);
  for (const f of [fixed(NaN), fixed(0, 0), fixed(2, 0.5)]) assert.ok(f.t60 > 0 && f.wet >= 0 && (f.k === 1) === (f.wet > 0));
});
test('Kaputte Welten und Orte werfen nichts', () => {
  const R = createRoom(); for (const a of [undefined, {}, { world: null, map: null }, { world: {} }, { world: { nodes: 0 } }, { world: new World([]) }, { map: { spawns: [null, {}, { x: NaN }] } }]) { R.set(a); assert.equal(R.step(0.016, 1, 2, 3).k, 0); }
  R.set({ world: hall }); for (const v of [NaN, Infinity, 1e9]) { R.step(0.016, v, 1.6, 0); } assert.ok(R.step(0.016, 0, 1.6, 0).k > 0.9, 'danach geht es weiter');
});
test('Karten, die ganz drinnen spielen, haben keine Außenwelt', () => {
  const R = createRoom(), S = (...l) => ({ spawns: l.map(([x, z]) => ({ x, y: 0, z })) }); R.set({ world: hall, map: S([0, 0], [5, 5], [-5, -5], [9, 0]) }); assert.equal(R.indoor, true); assert.equal(R.now.k, 0, 'geprüft, aber noch niemand drin');
  R.set({ world: hall, map: S([0, 0], [0, 40], [30, 0], [9, 0]) }); assert.equal(R.indoor, false); R.set({ world: hall, map: {} }); assert.equal(R.indoor, false);
});

/* --------------------------------------------------------- Impulsantworten */
// Nachhallzeit in einem Band nach Schroeder: rückwärts aufsummiert, von -5 bis -25 dB, mal drei
function t60(x, lo, hi) {
  let y = x.slice(), s = 0; for (let i = 0; i < 2; i++) { y = filter(y, 'hp', lo); y = filter(y, 'lp', hi); }
  const e = new Float64Array(y.length); for (let i = y.length - 1; i >= 0; i--) e[i] = s += y[i] ** 2;
  const when = (d) => e.findIndex((v) => 10 * Math.log10(v / e[0]) < d) / SR; return (when(-25) - when(-5)) * 3;
}
const power = (x) => { let e = 0; for (const v of x) e += v * v; return e; };
test('Impulsantworten: Nachhallzeit auf 10 % genau, Höhen sterben zuerst, nichts dröhnt, Lautstärke 1, links und rechts verschieden', () => {
  for (const key of [...KEYS, '#raum:0.4', '#raum:2.4:5x3.2x30', '#raum:3:12.5x7x18.5', '#raum:1.6:22x5.9x11.4', '#raum:4.5:30x12x60']) {
    const want = +key.split(':')[1], [l, r] = render(key, 0), band = (a, b) => (t60(l, a, b) + t60(r, a, b)) / 2, mid = (band(500, 1000) + band(1000, 2000)) / 2;
    near(mid / want, 1, 0.1, key); assert.ok(band(4000, 8000) < mid * 0.75, `${key}: Höhen`); assert.ok(l.length === r.length && l.length < SR * want * 1.05);
    const e = power(l) + power(r), low = [l, r].reduce((s, c) => s + power(filter(filter(c.slice(), 'lp', 90), 'lp', 90)), 0); assert.ok(low / e < 0.02, `${key}: unter 90 Hz ${low / e}`);
    const voice = (x) => power(filter(filter(x.slice(), 'hp', 250), 'lp', 4000, 0.6)), unit = new Float32Array(4000); unit[0] = 1; near((voice(l) + voice(r)) / 2 / voice(unit), 1, 0.02, `${key}: Lautstärke`);
    let both = 0; for (let i = 0; i < l.length; i++) both += l[i] * r[i]; assert.ok(Math.abs(both) / Math.sqrt(power(l) * power(r)) < 0.4, `${key}: beide Ohren gleich`); assert.ok(l.every(Number.isFinite) && r.every(Number.isFinite));
  }
});
test('Impulsantworten: kaputte Namen ergeben trotzdem einen Raum', () => { for (const key of ['#raum:', '#raum:NaN', '#raum:-3:0x0x0', '#raum:99:1e9xax']) { const c = render(key, 0); assert.ok(c.length === 2 && c[0].length > 1000 && c[0].every(Number.isFinite), key); } });
