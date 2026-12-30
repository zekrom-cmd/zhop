// node --test modules/weapons/test/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, newWeapons, refill, tick, hudInfo, spreadOf, falloff } from '../logic.js';
import { World, makeBrush } from '../../../js/world.js';
import { newState, step, push, M } from '../../../js/move.js';

const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const box = (x0, y0, z0, x1, y1, z1, foot = 'stone') => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], BOX, { foot });
const floor = () => box(-200, -1, -200, 200, 0, 200);

function rngOf(seed = 1) { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
const fighter = (id, x, y, z, kind = 'bot') => ({ id, kind, s: newState(x, y, z), yaw: 0, pitch: 0, alive: true, hp: 100, slot: 0, ads: 0, w: newWeapons() });
const still = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };

function sim(solids, fighters, inputs, secs, { physics = false, each } = {}) {
  const world = new World(solids), log = [], rng = rngOf(7);
  let time = 10;
  const n = Math.round(secs / M.tick);
  for (let i = 0; i < n; i++) {
    time += M.tick;
    for (const f of fighters) {
      const inp = { ...still, yaw: f.yaw, pitch: f.pitch, ...(inputs[f.id]?.(i * M.tick, i, f) ?? {}) };
      if (physics) step(f.s, inp, M.tick, world);
      tick(f, inp, M.tick, { world, fighters, rng, time, emit: (type, d) => {
        JSON.stringify(d); log.push({ type, t: i * M.tick, ...d });
        if (type === 'push') { const o = fighters.find((q) => q.id === d.to); push(o.s, d.x, d.y, d.z); }
      } });
    }
    each?.(i * M.tick, log);
  }
  return Object.assign(log, { time });
}
const of = (log, type) => log.filter((e) => e.type === type);

test('Sturmgewehr: Feuerrate stimmt, Magazin leert sich, lädt von selbst nach', () => {
  const a = fighter('a', 0, 0, 0);
  const log = sim([floor()], [a], { a: () => ({ fire: true }) }, 6);
  const shots = of(log, 'shot'), W = WEAPONS[0];
  const first = shots.slice(0, W.mag);
  assert.equal(first.length, W.mag);
  const span = first.at(-1).t - first[0].t;
  assert.ok(Math.abs(span - (W.mag - 1) * W.rate) < 0.02, `Dauer ${span}`);
  assert.equal(of(log, 'reload')[0].part, 'mag');
  assert.ok(shots.length > W.mag, 'schießt nach dem Laden weiter');
});

test('Sturmgewehr: 5 Körpertreffer reichen, Kopf macht mehr', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -10);
  const log = sim([floor()], [a, b], { a: (t, i) => ({ fire: i < 3, pitch: -0.05 }) }, 0.1);
  const h = of(log, 'hit');
  assert.equal(h.length, 1);
  assert.equal(h[0].dmg, 21);
  assert.equal(h[0].head, false);
  assert.equal(h[0].to, 'b');
  const c = fighter('a', 0, 0, 0), d = fighter('b', 0, 0, -6);
  const k = of(sim([floor()], [c, d], { a: (t, i) => ({ fire: i < 3, ads: true }) }, 0.05), 'hit');
  assert.equal(k[0].head, true);
  assert.equal(k[0].dmg, 35);
});

test('Wände schützen', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -10);
  const log = sim([floor(), box(-3, 0, -6, 3, 4, -5, 'metal')], [a, b], { a: () => ({ fire: true }) }, 1);
  assert.equal(of(log, 'hit').length, 0);
  assert.equal(of(log, 'shot')[0].rays[0].foot, 'metal');
  assert.equal(of(log, 'shot')[0].rays[0].nz, 1);
});

test('Schrotflinte: nah tödlich, fern schwach, schiebt nach hinten', () => {
  const near = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -2.5);
  near.slot = 1;
  const h = of(sim([floor()], [near, b], { a: (t, i) => ({ fire: i < 3 && i > 0, pitch: -0.15 }) }, 0.1), 'hit');
  assert.equal(h.length, 1, 'ein Treffer pro Gegner und Schuss');
  assert.ok(h[0].dmg >= 100, `nah ${h[0].dmg}`);
  assert.ok(near.s.vz > 5.5, `Rückstoß ${near.s.vz}`);
  const far = fighter('a', 0, 0, 0), c = fighter('b', 0, 0, -28);
  far.slot = 1;
  const g = of(sim([floor()], [far, c], { a: (t, i) => ({ fire: i < 3 }) }, 0.1), 'hit');
  assert.ok((g[0]?.dmg ?? 0) < 25, `fern ${g[0]?.dmg}`);
});

test('Schrotflinte: lädt Patrone für Patrone, Klick bricht ab', () => {
  const a = fighter('a', 0, 0, 0);
  a.slot = 1; a.w.ammo[1] = 1;
  const log = sim([floor()], [a], { a: (t, i) => ({ reload: i === 1, fire: t > 1.15 && t < 1.2 }) }, 3);
  const parts = of(log, 'reload').map((e) => e.part);
  assert.deepEqual(parts.slice(0, 3), ['open', 'shell', 'shell']);
  assert.ok(parts.includes('close'));
  assert.equal(of(log, 'shot').length, 0, 'kurzer Klick bricht nur ab');
  assert.ok(a.w.ammo[1] >= 3 && a.w.ammo[1] < 6, `Munition ${a.w.ammo[1]}`);
});

test('Schrotflinte: nach unten im Sprung geht es höher', () => {
  const peak = (shoot) => {
    const a = fighter('a', 0, 0, 0);
    a.slot = 1;
    let top = 0;
    sim([floor()], [a], { a: (t, i) => ({ jump: i > 20, jumpTap: i === 21, pitch: -1.5, fire: shoot && t > 0.3 && t < 0.34 }) }, 1.2, { physics: true, each: () => { top = Math.max(top, a.s.y); } });
    return top;
  };
  assert.ok(peak(true) > peak(false) + 1, `${peak(true)} gegen ${peak(false)}`);
});

test('Sniper: nur im Zielfernrohr genau, ein Treffer tötet, kein Dauerfeuer', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -90);
  a.slot = 2;
  const log = sim([floor()], [a, b], { a: (t) => ({ ads: true, fire: t > 0.5, fireTap: Math.abs(t - 0.5) < 0.004, pitch: -0.005 }) }, 4);
  assert.equal(of(log, 'shot').length, 1, 'gehaltene Taste schießt nur einmal');
  assert.equal(of(log, 'hit')[0].dmg, 100);
  assert.deepEqual(of(log, 'hit')[0].tags, ['longshot']);
  a.ads = 0;
  assert.ok(spreadOf(a) > 0.04);
  a.ads = 1;
  assert.equal(spreadOf(a), 0);
});

test('Zu früher Klick wird gemerkt', () => {
  const a = fighter('a', 0, 0, 0);
  a.slot = 2;
  const W = WEAPONS[2];
  const log = sim([floor()], [a], { a: (t, i) => ({ fireTap: i === 1 || i === Math.round((W.rate - 0.1) / M.tick) }) }, 2);
  assert.equal(of(log, 'shot').length, 2);
});

test('Rakete: fliegt, explodiert an der Wand, trifft in der Nähe, nicht durch Wände', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 1.5, 0, -18), c = fighter('c', 0, 0, -26);
  a.slot = 3;
  const log = sim([floor(), box(-6, 0, -21, 6, 6, -20)], [a, b, c], { a: (t, i) => ({ fire: i < 3 }) }, 1.5);
  const shot = of(log, 'shot');
  assert.equal(shot.length, 1);
  assert.ok(shot[0].v === 46 && shot[0].dz === -1 && shot[0].n > 0, 'aus shot lässt sich die Rakete zeichnen');
  const boom = of(log, 'boom');
  assert.equal(boom.length, 1);
  assert.equal(boom[0].n, shot[0].n);
  assert.ok(Math.abs(boom[0].z + 20) < 0.3);
  assert.ok(Math.abs(boom[0].t - 20 / 46) < 0.05, `Flugzeit ${boom[0].t}`);
  const hits = of(log, 'hit');
  assert.deepEqual(hits.map((h) => h.to), ['b']);
  assert.ok(hits[0].dmg > 20 && hits[0].dmg < 82);
  assert.ok(b.s.vz > 0, 'Druckwelle schiebt weg');
});

test('Raketensprung: hoch hinaus, wenig Schaden', () => {
  const a = fighter('a', 0, 0, 0, 'me');
  a.slot = 3;
  let top = 0;
  const log = sim([floor()], [a], { a: (t, i) => ({ jump: i > 10, jumpTap: i === 11, pitch: -1.5, fire: i > 12 && i < 16 }) }, 2.5, { physics: true, each: () => { top = Math.max(top, a.s.y); } });
  const self = of(log, 'hit');
  assert.equal(self.length, 1);
  assert.deepEqual(self[0].tags, ['self']);
  assert.ok(self[0].dmg <= 25, `Schaden ${self[0].dmg}`);
  assert.ok(top > 5, `Höhe ${top}`);
});

test('Rakete fliegt weiter, wenn der Schütze stirbt oder neu startet', () => {
  const a = fighter('a', 0, 0, 0);
  a.slot = 3;
  const log = sim([floor(), box(-6, 0, -41, 6, 6, -40)], [a], { a: (t, i) => { if (i === 20) a.alive = false; if (i === 40) { a.alive = true; refill(a); } return { fire: i < 3 }; } }, 1.5);
  assert.equal(of(log, 'boom').length, 1);
});

test('Nahkampf: zwei Schläge, von hinten einer, Wand macht Funken', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -2);
  a.slot = 4; b.yaw = Math.PI; // schaut a an
  let h = of(sim([floor()], [a, b], { a: (t, i) => ({ fire: i < 3 }) }, 0.4), 'hit');
  assert.equal(h.length, 1); assert.equal(h[0].dmg, 55);
  const c = fighter('a', 0, 0, 0), d = fighter('b', 0, 0, -2);
  c.slot = 4; d.yaw = 0;
  h = of(sim([floor()], [c, d], { a: (t, i) => ({ fire: i < 3 }) }, 0.4), 'hit');
  assert.equal(h[0].dmg, 110); assert.deepEqual(h[0].tags, ['backstab']);
  const e = fighter('a', 0, 0, 0);
  e.slot = 4;
  const log = sim([floor(), box(-3, 0, -3, 3, 4, -2, 'metal')], [e], { a: (t, i) => ({ fire: i < 3 }) }, 0.4);
  assert.equal(of(log, 'shot')[0].rays[0].foot, 'metal');
});

test('Wechsel: bricht Nachladen ab, Abklingzeit läuft im Hintergrund weiter', () => {
  const a = fighter('a', 0, 0, 0);
  a.slot = 2;
  const log = sim([floor()], [a], { a: (t, i) => ({ fireTap: i === 1, slot: i === 5 ? 1 : i === 90 ? 2 : -1, fire: i > 5 && i < 80 }) }, 2);
  assert.deepEqual(of(log, 'switch').map((e) => e.slot), [1, 2]);
  const shots = of(log, 'shot');
  assert.equal(shots[1].slot, 1);
  assert.ok(shots[1].t < 0.45, 'Kombo Sniper -> Schrotflinte geht schnell');
});

test('Rückstoß kommt vollständig zurück', () => {
  const a = fighter('a', 0, 0, 0);
  let top = 0;
  sim([floor()], [a], { a: (t) => ({ fire: t < 1.5 }) }, 3.2, { each: () => { top = Math.max(top, a.w.kp); } });
  assert.ok(top > 0.02 && top < 0.09, `Spitze ${top}`);
  assert.ok(Math.abs(a.w.kp) < 0.001 && Math.abs(a.w.ky) < 0.001);
});

test('Läuft ohne three und ohne DOM, kein geteilter Zustand', async () => {
  const src = (await import('node:fs')).readFileSync(new URL('../logic.js', import.meta.url), 'utf8');
  assert.ok(!/lib\.js|document|window/.test(src));
  assert.ok(!/^(let|var) /m.test(src));
});

test('hudInfo und falloff', () => {
  const a = fighter('a', 0, 0, 0);
  const h = hudInfo(a, 0);
  assert.equal(h.ammo, 32); assert.equal(h.slots.length, 5); assert.equal(h.slots[4].ammo, null);
  assert.equal(falloff(WEAPONS[0], 10), 1);
  assert.ok(falloff(WEAPONS[0], 55) < 0.9);
  assert.equal(falloff(WEAPONS[0], 200), 0.55);
});
