// node --test modules/ui/test/goal.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { ICONS } from '../icons.js';
import { createGoal } from '../goal.js';

/* Gerade so viel Browser, wie die Zielmarke braucht */
class El {
  kids = []; set = new Set(); style = { setProperty(k, v) { this[k] = v; } }; classList = { toggle: (c, v) => this.set[v ? 'add' : 'delete'](c) };
  append(...kids) { this.kids.push(...kids); }
}
globalThis.document = { createElement: (tag) => (tag === 'template' ? { set innerHTML(v) { this.content = { firstElementChild: Object.assign(new El(), { markup: v }) }; } } : new El()) };

// Bild von 1600 mal 900, Auge auf 1,6 m, Blick nach -z
const camera = { matrixWorldInverse: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, -1.6, 0, 1] }, projectionMatrix: { elements: [0.75, 0, 0, 0, 0, 0.75 * 16 / 9, 0, 0, 0, 0, -1, -1, 0, 0, -0.1, 0] } };
const NAMES = ['parcel', 'ring', 'potato', 'prey', 'target'];
function look(rules, at, more, hangs = [], sec = 0) {
  const goal = createGoal({ rules, root: new El() }), { mark } = goal; goal.size(1600, 900, 1); goal.under?.(...hangs);
  for (let t = 0; t <= sec; t += 1 / 60) goal.update(1 / 60, { me: { alive: true, s: { x: 0, y: 0, z: 0 } }, camera, goal: { title: 'Titel', text: 'Text', at, ...more } });
  const signs = NAMES.filter((n) => mark.kids.some((k) => k.markup === ICONS[n]().markup && k.style.display === 'block')), [x, y] = mark.style.transform?.match(/-?[\d.]+/g).map(Number) ?? [];
  return { signs, x, y, seen: mark.style.visibility === 'inherit', arrow: mark.kids[0].style.visibility === 'inherit', turn: mark.kids[0].style.transform, dist: mark.kids.at(-1).textContent, set: [...mark.set] };
}

test('Blutdurst: Über dem nächsten Gegner steht das Zeichen für ihn, nicht das Paket', () => {
  const m = look('sonder', { x: 0, y: 0, z: -20 });
  assert.deepEqual([m.signs, m.seen, m.arrow, m.dist, m.x], [['prey'], true, false, '20 m', 800]);
  const head = 450 - 450 * 0.75 * 16 / 9 * (1.9 - 1.6) / 20; assert.ok(m.y + 24 + 25 < head && m.y > head - 80, `die Meter stehen über seinem Kopf, nicht davor: ${m.y}, Kopf bei ${head}`);
  assert.deepEqual(m.set, ['kartoffel'], 'der Pfeil hat die Farbe des Zeichens');
});

test('Blutdurst: Ist er hinter dir, zeigt der Pfeil am Rand, wohin du dich drehen musst', () => {
  const right = look('sonder', { x: 5, y: 0, z: 12 }), left = look('sonder', { x: -5, y: 0, z: 12 });
  assert.deepEqual([right.signs, right.arrow, right.x, right.dist], [['prey'], true, 1540, '13 m']); assert.match(right.turn, /rotate\(0deg\)/);
  assert.deepEqual([left.signs, left.arrow, left.x], [['prey'], true, 60]); assert.match(left.turn, /rotate\(180deg\)/);
});

test('Ohne Ziel keine Marke, und die anderen Spielarten behalten ihre Zeichen', () => {
  const far = { x: 0, y: 0, z: -20 }, sign = (rules, hot) => look(rules, far, { hot }).signs.join();
  assert.equal(look('sonder', undefined).seen, false); assert.equal(look('sonder', { x: 0, y: 0, z: -3 }).seen, false, 'direkt davor auch nicht');
  assert.deepEqual([sign('paket'), sign('paket', true), sign('kartoffel'), sign('kartoffel', true), sign('scheiben')], ['parcel', 'ring', 'potato', 'prey', 'target']);
});

/* Was oben am Bildrand hängt: Uhr mit ihren Zeilen, Rangliste, Killfeed */
const hang = (left, right, bottom) => ({ left, right, bottom, getBoundingClientRect() { return { left: this.left, right: this.right, bottom: this.bottom, height: this.bottom - 18 }; } });
const up = (px, hangs, rules = 'paket', sec) => look(rules, { x: (px - 800) / 60, y: 30, z: -10 }, {}, hangs, sec).y; // Ziel hoch über dem Bild, px = wo es waagerecht steht

test('Ist das Ziel über dem Bild, bleibt die Marke samt Pfeil unter den Zeilen an der Uhr', () => {
  const clock = hang(690, 910, 136);
  for (const rules of ['paket', 'kartoffel', 'sonder', 'scheiben']) for (const px of [800, 690, 670, 930]) assert.ok(up(px, [clock], rules) - 56 >= 136, `${rules} bei ${px}: ${up(px, [clock], rules)}`);
  const long = hang(570, 1030, 119); for (const px of [800, 560, 1050]) assert.ok(up(px, [long]) - 56 >= 119, `lange Zeilen, bei ${px}: ${up(px, [long])}`);
});

test('Daneben ist Platz, da steht sie höher, und dazwischen gleitet sie, statt zu springen', () => {
  const clock = hang(690, 910, 136); assert.deepEqual([up(400, [clock]), up(1200, [clock]), up(800, [])], [150, 150, 150]);
  let last = up(600, [clock]); for (let px = 602; px < 1000; px += 2) { const y = up(px, [clock]); assert.ok(Math.abs(y - last) <= 2, `bei ${px} von ${last} auf ${y}`); last = y; }
});

test('Auf Rangliste und Killfeed liegt sie auch nicht, eine leere Liste hält sie nicht auf', () => {
  const ranks = hang(24, 260, 158), feed = hang(1200, 1576, 200), none = hang(0, 0, 18);
  assert.ok(up(200, [ranks, feed]) - 56 >= 158); assert.ok(up(1300, [ranks, feed]) - 56 >= 200); assert.equal(up(200, [none]), 150);
  const side = look('paket', { x: -30, y: 30, z: -10 }, {}, [hang(24, 260, 330)]); assert.equal(side.x, 60); assert.ok(side.y - 24 >= 330, `am linken Rand unter einer hohen Liste: ${side.y}`);
});

test('Wird der Text länger, während sie dort steht, weicht sie gleich aus, aber nie bis aufs Fadenkreuz', () => {
  const clock = hang(700, 900, 60), goal = createGoal({ rules: 'paket', root: new El() }); goal.size(1600, 900, 1); goal.under(clock);
  const run = (sec, line = 'Text') => { for (let t = 0; t < sec; t += 1 / 60) goal.update(1 / 60, { me: { alive: true, s: { x: 0, y: 0, z: 0 } }, camera, goal: { title: 'Titel', text: line, at: { x: 0, y: 30, z: -10 } } }); return +goal.mark.style.transform.match(/-?[\d.]+/g)[1]; };
  assert.equal(run(0.1), 150); clock.bottom = 136; assert.ok(run(0.01, 'Längerer Text') - 56 >= 136, 'im selben Bild');
  clock.bottom = 160; assert.ok(run(0.4, 'Längerer Text') - 56 >= 160, 'auch wenn nur die Uhr wächst'); clock.bottom = 700; assert.ok(run(0.4, 'Längerer Text') < 400);
});
