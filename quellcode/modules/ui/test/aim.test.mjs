// node --test modules/ui/test/aim.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAim } from '../aim.js';
import { DEFAULTS } from '../settings.js';

// Leinwand, die sich nur merkt, wohin gemalt wurde: x und y ab der Mitte
function fake() {
  let tx = 0, ty = 0, dots = [];
  const at = (x, y) => dots.push([tx + x, ty + y]);
  const c = new Proxy({ translate(x, y) { tx += x; ty += y; }, restore() { tx = ty = 0; }, clearRect() { dots = []; }, moveTo: at, lineTo: at, arc: (x, y, r) => { at(x - r, y); at(x + r, y); } }, { get: (o, k) => o[k] ?? (() => {}), set: () => true });
  const canvas = { width: 0, height: 0, style: {}, getContext: () => c };
  return { canvas, get size() { return parseFloat(canvas.style.width); }, get reach() { return dots.map(([x, y]) => Math.max(Math.abs(x - this.size / 2), Math.abs(y - this.size / 2))); } };
}
const CROSS = { ...DEFAULTS.crosshair, style: 'kreuz', dynamic: true, dot: false, gap: 5, size: 9, width: 2 };
const state = (spread, more) => ({ show: true, spread, cross: CROSS, version: 0, reload: -1, hook: -1, hooked: false, scale: 1, ...more });

test('Normale Waffen bleiben auf der kleinen Leinwand, und die sitzt in der Mitte', () => {
  const f = fake(), aim = createAim(f.canvas);
  aim.draw(0.016, state(24));
  assert.equal(f.size, 260); assert.equal(f.canvas.style.height, '260px'); assert.equal(f.canvas.style.margin, '-130px 0px 0px -130px');
  assert.equal(f.canvas.width, 260);
  assert.equal(Math.min(...f.reach), 24 + CROSS.gap - 1); // der Umriss steht einen Punkt über
});

test('Der Lotse aus der Hüfte: die Striche stehen, wo die Kugeln hingehen, bei jeder Fensterhöhe', () => {
  for (const [H, fov] of [[900, 100], [1080, 100], [1440, 100], [2160, 100], [2160, 80]]) {
    const f = fake(), aim = createAim(f.canvas), spread = Math.tan(10.5 * Math.PI / 180) / (Math.tan(fov * Math.PI / 360) * 9 / 16) * H / 2;
    aim.draw(0.016, state(spread));
    assert.ok(Math.abs(Math.min(...f.reach) - spread - CROSS.gap) <= 1.5, `${H}: ${Math.min(...f.reach)} statt ${spread + CROSS.gap}`);
    assert.ok(Math.max(...f.reach) <= f.size / 2, `${H}: ragt aus der Leinwand`);
    assert.equal(f.canvas.width, f.size); assert.equal(f.canvas.style.margin, `${-f.size / 2}px 0px 0px ${-f.size / 2}px`);
  }
});

test('Einmal gewachsen bleibt sie groß, sonst springt sie bei jedem Waffenwechsel', () => {
  const f = fake(), aim = createAim(f.canvas);
  aim.draw(0.016, state(10)); aim.draw(0.016, state(150)); const big = f.size;
  aim.draw(0.016, state(10));
  assert.ok(big > 260); assert.equal(f.size, big); assert.ok(Math.abs(Math.min(...f.reach) - 15) <= 1);
});

test('Es gibt eine Obergrenze, und darüber bleiben die Striche am Rand stehen', () => {
  const f = fake(), aim = createAim(f.canvas);
  aim.draw(0.016, state(9999));
  assert.ok(f.size <= 1000, String(f.size)); assert.ok(Math.max(...f.reach) <= f.size / 2);
});

test('Ein starres Fadenkreuz und die Fadenkreuz-lose Zeit brauchen keinen Platz, der große Nachladering schon', () => {
  let f = fake(), aim = createAim(f.canvas);
  aim.draw(0.016, state(150, { cross: { ...CROSS, dynamic: false } })); assert.equal(f.size, 260);
  aim.draw(0.016, state(150, { show: false })); assert.equal(f.size, 260);
  f = fake(); aim = createAim(f.canvas);
  aim.draw(0.016, state(0, { reload: 0.5, scale: 3.36 })); assert.ok(Math.max(...f.reach) + 4 <= f.size / 2, `${Math.max(...f.reach)} in ${f.size}`);
});
