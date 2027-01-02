// node --test modules/weapons/test/logic.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { WEAPONS, newWeapons, refill, tick, hudInfo, spreadOf, falloff, selfPush } from '../logic.js';
import { LOOK, TIMING } from '../timing.js';
import { World, makeBrush } from '../../../js/world.js';
import { newState, step, push, speedOf, M } from '../../../js/move.js';

const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
const box = (x0, y0, z0, x1, y1, z1, foot = 'stone') => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], BOX, { foot });
const floor = () => box(-200, -1, -200, 200, 0, 200);

function rngOf(seed = 1) { let a = seed; return () => { a = (a * 16807) % 2147483647; return a / 2147483647; }; }
const fighter = (id, x, y, z, kind = 'bot') => ({ id, kind, s: newState(x, y, z), yaw: 0, pitch: 0, alive: true, hp: 100, slot: 0, ads: 0, w: newWeapons() });
const still = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };

function sim(solids, fighters, inputs, secs, { physics = false, each, start = 10, water } = {}) {
  const world = new World(solids, water), log = [], rng = rngOf(7);
  let time = start;
  const n = Math.round(secs / M.tick);
  for (let i = 0; i < n; i++) {
    time += M.tick;
    for (const f of fighters) {
      const inp = { ...still, yaw: f.yaw, pitch: f.pitch, ...(inputs[f.id]?.(i * M.tick, i, f) ?? {}) };
      if (physics) step(f.s, inp, M.tick, world);
      tick(f, inp, M.tick, { world, fighters, rng, time, emit: (type, d) => {
        JSON.stringify(d); log.push({ type, t: i * M.tick, ...d, when: i * M.tick }); // t ist bei manchen Ereignissen eine Dauer
        if (type === 'push') { const o = fighters.find((q) => q.id === d.to); push(o.s, d.x, d.y, d.z); }
      } });
    }
    each?.(i * M.tick, log);
  }
  return Object.assign(log, { time });
}
const of = (log, type) => log.filter((e) => e.type === type);
const at = (t) => Math.round(t / M.tick); // Tick zu einer Zeit in s
const near = (x, y, tol, what = '') => assert.ok(Math.abs(x - y) <= tol, `${what} ${x} statt ${y}`);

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
  assert.ok(WEAPONS[1].dmg * 8 >= 100, 'acht von zehn Kugeln reichen');
  const far = fighter('a', 0, 0, 0), c = fighter('b', 0, 0, -28);
  far.slot = 1;
  const g = of(sim([floor()], [far, c], { a: (t, i) => ({ fire: i < 3 }) }, 0.1), 'hit');
  assert.ok((g[0]?.dmg ?? 0) < 25, `fern ${g[0]?.dmg}`);
});

test('Schrotflinte: lädt Patrone für Patrone, ein kurzer Klick bricht ab und schießt', () => {
  const a = fighter('a', 0, 0, 0), W = WEAPONS[1];
  a.slot = 1; a.w.ammo[1] = 1;
  const log = sim([floor()], [a], { a: (t, i) => ({ reload: i === 1, fire: t > 1.15 && t < 1.2 }) }, 3);
  const parts = of(log, 'reload').map((e) => e.part);
  assert.deepEqual(parts, ['open', 'shell', 'shell', 'shell', 'close']);
  const shots = of(log, 'shot');
  assert.equal(shots.length, 1, 'der Klick wird nicht verschluckt');
  near(shots[0].t, of(log, 'reload').at(-1).when + W.close, 0.01, 'Schuss sofort nach dem Zuklappen');
  assert.equal(a.w.ammo[1], 2, 'zwei Patronen geladen, eine verschossen');
});

test('Schrotflinte leer: Klick beim Laden schießt, sobald die erste Patrone steckt, sonst lädt sie voll', () => {
  const load = (click) => {
    const a = fighter('a', 0, 0, 0);
    a.slot = 1; a.w.ammo[1] = 1;
    // Der erste Schuss leert das Magazin, die Taste bleibt bis ins Laden gedrückt
    return [sim([floor()], [a], { a: (t, i) => ({ fire: t < 0.9 || i === click }) }, 4), a];
  };
  const [log, a] = load(at(0.95));
  assert.equal(of(log, 'shot').length, 2);
  assert.ok(of(log, 'shot')[1].t < 1.8, `Schuss nach ${of(log, 'shot')[1].t} s`);
  assert.equal(of(load(-1)[0], 'shot').length, 1, 'losgelassen heißt: kein Schuss');
  assert.equal(load(-1)[1].w.ammo[1], 6);
  assert.equal(of(log, 'dry').length, 0, 'kein Leerklick beim Laden');
  assert.ok(a.w.ammo[1] >= 0);
});

test('Was schon steckt, bleibt beim Wechsel', () => {
  for (const [slot, part] of [[0, 'mag'], [2, 'mag'], [3, 'mag'], [1, 'shell']]) {
    const W = WEAPONS[slot], T = TIMING[W.id][part], start = part === 'shell' ? W.reload : 0, dur = part === 'shell' ? W.shell : W.reload;
    for (const [off, want] of [[-0.03, 1], [0.03, part === 'shell' ? 2 : W.mag]]) {
      const a = fighter('a', 0, 0, 0);
      a.slot = slot; a.w.ammo[slot] = 1;
      sim([floor()], [a], { a: (t, i) => ({ reload: i === 1, slot: i === 1 + at(start + dur * T.in + off) ? 4 : -1 }) }, 3);
      assert.equal(a.slot, 4);
      assert.equal(a.w.ammo[slot], want, `${W.id} ${off > 0 ? 'nach' : 'vor'} dem Einrasten`);
    }
  }
  // Schnell weg und zurück spart nichts: Durchgeladen ist erst, wenn das Laden ohnehin fertig wäre
  const a = fighter('a', 0, 0, 0), W = WEAPONS[2], out = 1 + at(W.reload * TIMING.sniper.mag.in + 0.03);
  a.slot = 2; a.w.ammo[2] = 1;
  const log = sim([floor()], [a], { a: (t, i) => ({ reload: i === 1, slot: i === out ? 4 : i === out + 1 ? 2 : -1, fire: i > 2 && i % 8 === 0 }) }, 3);
  near(of(log, 'shot')[0].when, W.reload, 0.08, 'erster Schuss');
});

test('Nachladen: Die Anzeige läuft ohne Sprung von leer bis voll', () => {
  for (const slot of [0, 1, 2, 3]) {
    const a = fighter('a', 0, 0, 0), W = WEAPONS[slot];
    a.slot = slot; a.w.ammo[slot] = 0;
    let time = 10, last = 0, jump = 0;
    sim([floor()], [a], {}, 4, { each: () => { time += M.tick; const h = hudInfo(a, time); if (h.reloading) { assert.ok(h.load >= last - 1e-9, `${W.id} fällt`); jump = Math.max(jump, h.load - last); last = h.load; } } });
    assert.ok(last > 0.98 && jump < 0.02, `${W.id}: bis ${last}, größter Schritt ${jump}`);
    assert.equal(a.w.ammo[slot], W.mag, 'leer lädt von selbst');
  }
});

test('Zu früher Klick beim Magazinwechsel zählt nur kurz vor dem Ende, gehalten immer', () => {
  for (const slot of [0, 2, 3]) {
    const W = WEAPONS[slot], load = (early, hold = 0) => {
      const a = fighter('a', 0, 0, 0), from = 1 + at(W.reload - early);
      a.slot = slot; a.w.ammo[slot] = 1;
      return of(sim([floor()], [a], { a: (t, i) => ({ reload: i === 1, fireTap: i === from, fire: i >= from && i <= from + at(hold) }) }, 3), 'shot');
    };
    near(load(0.15)[0]?.t, W.reload, 0.02, W.id);
    assert.equal(load(0.3).length, 0, `${W.id}: 0,3 s zu früh wäre ein Geisterschuss`);
    near(load(1, 1.02)[0]?.t, W.reload, 0.02, `${W.id}: Taste bleibt unten`);
  }
});

test('R beim Ziehen zählt, sobald die Waffe oben ist', () => {
  const a = fighter('a', 0, 0, 0), W = WEAPONS[0];
  a.slot = 4; a.w.ammo[0] = 5;
  const log = sim([floor()], [a], { a: (t, i) => ({ slot: i === 1 ? 0 : -1, reload: i === 5 }) }, 3);
  assert.equal(of(log, 'reload').length, 1);
  near(of(log, 'reload')[0].when, W.draw, 0.02);
  assert.equal(a.w.ammo[0], W.mag);
});

test('Waffe anschauen: R mit vollem Magazin, höchstens alle LOOK.t Sekunden', () => {
  const look = (slot, inputs, secs = 1, more = {}) => {
    const a = fighter('a', 0, 0, 0);
    Object.assign(a, { slot }, more);
    return of(sim([floor()], [a], { a: inputs }, secs), 'inspect');
  };
  for (const slot of [0, 1, 2, 3, 4]) {
    const e = look(slot, (t) => ({ reload: t > 0.1 }), 6);
    assert.equal(e.length, 1, 'gehalten zählt einmal');
    assert.equal(e[0].id, 'a'); assert.equal(e[0].slot, slot);
  }
  const all = look(0, (t, i) => ({ reload: i % 32 === 5 }), LOOK.t * 2 + 0.5); // viermal pro Sekunde getippt
  assert.equal(all.length, 3);
  for (let i = 1; i < all.length; i++) assert.ok(all[i].t - all[i - 1].t >= LOOK.t - 0.01);
  const own = (t, i) => ({ inspect: i === 20, loadOnly: true });
  assert.equal(look(0, own).length, 1, 'eigene Taste'); assert.equal(look(0, (t, i) => ({ ...own(t, i), ads: true })).length, 0);
  assert.equal(look(0, (t, i) => ({ reload: i === 20, loadOnly: true })).length, 0, 'dann lädt R nur noch nach');
  assert.equal(look(0, (t, i) => ({ fire: i === 2, inspect: i === 40, loadOnly: true })).length, 1, 'auch mit angebrochenem Magazin');
  const R = (t, i) => ({ reload: i === 20 });
  assert.equal(look(0, R).length, 1);
  assert.equal(look(0, R, 1, { alive: false }).length, 0, 'tot');
  assert.equal(look(0, (t, i) => ({ ...R(t, i), ads: true })).length, 0, 'beim Zielen');
  assert.equal(look(4, (t, i) => ({ ...R(t, i), slot: i === 10 ? 0 : -1 })).length, 0, 'beim Ziehen');
  assert.equal(look(4, (t, i) => ({ ...R(t, i), fire: i === 5 })).length, 0, 'beim Schlagen');
  assert.equal(look(3, (t, i) => ({ ...R(t, i), fire: i === 20 })).length, 0, 'beim Schießen');
  assert.equal(look(0, (t, i) => ({ reload: i === 20 || i === 60, fire: i === 10 }), 4).length, 0, 'Magazin nicht voll, dann beim Laden');
  assert.equal(look(0, (t) => ({ reload: t < 0.2 })).length, 0, 'R war beim Start schon gedrückt (Neustart im Parcours)');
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

test('Sniper: Klick kurz vor dem vollen Zoom oder vor dem Ende des Ladens wartet, bis er genau ist', () => {
  const W = WEAPONS[2], zoom = 0.88 * W.adsTime;
  const shoot = (click, ads, load = false) => {
    const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -60);
    a.slot = 2; if (load) a.w.ammo[2] = 1;
    const log = sim([floor()], [a, b], { a: (t, i) => ({ ads, reload: load && i === 0, fire: i === at(click), fireTap: i === at(click), pitch: -0.006 }) }, 2.6);
    assert.equal(of(log, 'shot').length, 1);
    return [of(log, 'shot')[0].when, of(log, 'hit').length];
  };
  for (const [when, end, load] of [[0.1, zoom, false], [W.reload - 0.15, W.reload + zoom, true]]) {
    const [t, hits] = shoot(when, true, load);
    near(t, end, 0.02, 'Schuss');
    assert.equal(hits, 1);
  }
  near(shoot(0.1, false)[0], 0.1, 0.005, 'aus der Hüfte sofort');
  for (const click of [0, 0.03, 0.06]) { const [t, hits] = shoot(click, true); near(t, zoom, 0.02, `Quickscope, Klick nach ${click} s`); assert.equal(hits, 1); }
});

test('Streuung: Tempo macht nie ungenauer, im Flug und im Slide wird es enger', () => {
  const spread = (set, secs = 0.4) => {
    const a = fighter('a', 0, 0, 0);
    Object.assign(a.s, { ground: true }, set);
    let step = 0, last = null;
    sim([floor()], [a], {}, secs, { each: () => { const s = spreadOf(a); step = Math.max(step, Math.abs(s - (last ?? s))); last = s; } });
    assert.ok(step < WEAPONS[0].spread * 0.02, 'weich, sonst flackert das Fadenkreuz');
    return last;
  };
  const still = spread({});
  assert.equal(spread({ vx: 9.6 }), still);
  near(spread({ ground: false, vz: -25 }) / still, 0.8, 1e-9, 'fliegt');
  near(spread({ sliding: true, vz: -14 }) / still, 0.8, 1e-9, 'rutscht');
  assert.ok(spread({ ground: false }, 0.05) > still * 0.8);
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

// Kurz nach dem Schuss (Tick 40) gemessen. set stellt den Zustand in Tick 36 her, look dreht den Blick nur für den Schuss
function kick(slot, { solids = [], set, look = {}, inp = {}, after = 0.02 }) {
  const a = fighter('a', 0, 0, 0, 'me');
  a.slot = slot;
  let v = null, was = null;
  sim([floor(), ...solids], [a], { a: (t, i) => { if (i === 36) set?.(a.s); return { ...inp, ...(i > 37 && i < 44 ? look : {}), fire: i === 40 }; } }, 40 * M.tick + 0.06 + after, {
    physics: true, each: (t) => { if (at(t) === 39) was = { ...a.s }; if (at(t) === 40 + at((slot === 3 ? 0.04 : 0) + after)) v = { ...a.s }; },
  });
  return { ...v, v: speedOf(v), was };
}
const fly = (v, y = 6, vy = 2) => (s) => Object.assign(s, { x: 0, y, z: 0, vx: 0, vz: -v, vy, ground: false, leftT: s.time - 0.2 });
const WALL = box(0.6, 0, -300, 2, 40, 300);

test('Rückstoß: Schuss nach vorn bremst im Flug kaum, mit S voll, im Stand schiebt er voll', () => {
  for (const v of [9.6, 15, 22]) assert.ok(kick(1, { set: fly(v), inp: { f: 1 } }).v > v - 1.6, `Tempo ${v}`);
  assert.ok(kick(1, { set: fly(15), inp: { f: -1 } }).v < 9);
  near(kick(1, { set: fly(0) }).vz, 6, 0.3, 'Stand');
  near(kick(1, { set: fly(15), look: { yaw: Math.PI } }).v, 21, 0.3, 'nach hinten');
  const up = kick(1, { set: fly(10), look: { pitch: 0.8 }, inp: { f: 1 } });
  assert.ok(up.vy > up.was.vy - 2, `nach oben geschossen kostet kaum Höhe: ${up.was.vy} -> ${up.vy}`);
});

test('Stoß auf dich selbst: lenkt immer voll, stärker heißt nie langsamer, über 35 gibt es nichts dazu', () => {
  const after = (v, x, z) => { const f = { s: newState() }; f.s.vz = -v; selfPush(f, x, 0, z); return f.s; };
  for (const v of [0, 10, 20, 26, 32, 36]) {
    let last = v;
    for (let p = 0; p <= 16; p += 0.5) { const n = speedOf(after(v, 0, -p)); assert.ok(n >= last - 1e-9 && n <= Math.max(35, v) + 1e-9, `${v} + ${p} = ${n}`); last = n; }
  }
  assert.equal(speedOf(after(10, 0, -6)), 16, 'unter 22 zählt alles');
  const side = after(30, 13, 0);
  near(Math.atan2(side.vx, -side.vz), Math.atan2(13, 30), 1e-9, 'Richtung bei 30 m/s');
  assert.ok(speedOf(after(30, 0, 13)) < 17.1, 'bremsen geht immer');
});

test('Rakete an die Wand: schiebt zur Seite, nicht in den Boden', () => {
  const air = kick(3, { solids: [WALL], set: fly(10), look: { yaw: -Math.PI / 2 } });
  assert.ok(air.vx < -12, `weg von der Wand ${air.vx}`);
  assert.ok(air.vy > air.was.vy - 3, `Höhe ${air.was.vy} -> ${air.vy}`);
  const ground = kick(3, { solids: [box(-50, 0, -2, 50, 40, -0.6)], after: 0.25 });
  assert.ok(ground.v > 12, `am Boden nach 0,25 s noch ${ground.v} m/s`);
});

test('Wallrun: Ein Stoß von der Wand weg löst dich', () => {
  const start = (s) => Object.assign(s, { x: 0.15, y: 6, z: 0, vx: 0, vy: 0, vz: -13, ground: false, leftT: s.time - 0.5 });
  for (const slot of [1, 3]) {
    const a = kick(slot, { solids: [WALL], set: start, inp: { f: 1, yaw: -0.05 }, look: { yaw: -Math.PI / 2 }, after: 0.03 });
    assert.ok(a.was.run, 'war im Wallrun');
    assert.equal(a.run, null);
    assert.ok(a.vx < -4, `${WEAPONS[slot].id}: ${a.vx} m/s von der Wand weg`);
  }
});

test('Schub nach hinten am Boden: Du hebst kurz ab, der Schwung bleibt und der Sprung danach auch', () => {
  const b = kick(1, { set: (s) => { s.vz = -9.6; }, look: { yaw: Math.PI }, after: 0.25 });
  assert.ok(b.v > speedOf(b.was) + 5, `${speedOf(b.was)} -> ${b.v}`);
  const a = fighter('a', 0, 0, 0);
  a.slot = 1;
  let top = 0;
  sim([floor()], [a], { a: (t, i) => { if (i === 38) a.s.vz = -9.6; return { yaw: i > 37 && i < 44 ? Math.PI : 0, fire: i === 40, jump: i > 44 && i < 48, jumpTap: i === 45 }; } }, 1, { physics: true, each: () => { top = Math.max(top, a.s.y); } });
  assert.ok(top > 1.4, `Sprung ${top}`);
  assert.ok(speedOf(a.s) > 14, `Tempo ${speedOf(a.s)}`);
  assert.equal(kick(1, { set: (s) => { s.vz = -9.6; }, inp: { f: 1 } }).ground, true, 'nach vorn geschossen bleibst du unten');
});

test('Im Fallen nach unten schießen fängt dich ab', () => {
  assert.ok(kick(1, { set: fly(0, 30, -12), look: { pitch: -1.5 } }).vy > 0);
});

test('Druckwelle hebt auch Gegner vom Boden, wenn die Rakete neben ihnen in die Wand geht', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 1.2, 0, -9);
  a.slot = 3;
  let top = 0;
  sim([floor(), box(-6, 0, -11, 6, 6, -10)], [a, b], { a: (t, i) => ({ fire: i < 3 }) }, 1, { physics: true, each: () => { top = Math.max(top, b.s.y); } });
  assert.ok(top > 0.3, `abgehoben ${top}`);
  assert.ok(Math.hypot(b.s.x - 1.2, b.s.z + 9) > 3, 'fliegt weg');
});

test('Rakete fliegt weiter, wenn der Schütze stirbt oder neu startet', () => {
  const a = fighter('a', 0, 0, 0);
  a.slot = 3;
  const log = sim([floor(), box(-6, 0, -41, 6, 6, -40)], [a], { a: (t, i) => { if (i === 20) a.alive = false; if (i === 40) { a.alive = true; refill(a); } return { fire: i < 3 }; } }, 1.5);
  assert.equal(of(log, 'boom').length, 1);
});

test('Raketen von vor einer Pause (Rundenende) verschwinden still', () => {
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -3);
  a.slot = 3;
  sim([floor()], [a], { a: (t, i) => ({ fire: i < 3, pitch: 1 }) }, 0.1);
  assert.equal(a.w.rockets.length, 1);
  refill(a);
  const log = sim([floor()], [a, b], {}, 0.5, { start: 30 });
  assert.equal(log.length, 0);
  assert.equal(a.w.rockets.length, 0);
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

/* ---------------------------------------------------- Klicks gehen nie verloren */
const fired = (log) => log.filter((e) => (e.type === 'shot' && e.slot !== 4) || e.type === 'swing');
// Tasten je Tick, jede genau einen Tick lang: { fire: Tick, reload: Tick, slot: [Tick, Waffe] }
const keys = ({ fire = [], reload = -1, slot = [-1, -1], ...more }) => (t, i) => ({ ...more, fire: [fire].flat().includes(i), fireTap: [fire].flat().includes(i), reload: i === reload, slot: i === slot[0] ? slot[1] : -1 });
const play = (slot, ammo, k, secs = 4) => {
  const a = fighter('a', 0, 0, 0);
  a.slot = slot; if (ammo !== null) a.w.ammo[slot] = ammo;
  return Object.assign(sim([floor()], [a], { a: keys(k) }, secs), { me: a });
};

test('Schrotflinte: Ein Klick zu jeder Zeit im Nachladen gibt genau einen Schuss', () => {
  const W = WEAPONS[1];
  for (const ammo of [0, 1, 3, 5]) {
    const end = at(W.reload + W.shell * (6 - ammo) + W.close) + 2, lost = [];
    for (let c = 1; c < end; c += c < 4 ? 1 : 5) { const n = fired(play(1, ammo, { reload: 1, fire: c })).length; if (n !== 1) lost.push(`${(c * M.tick).toFixed(2)} s: ${n}`); }
    assert.deepEqual(lost, [], `${ammo} Patronen`);
  }
  // Der letzte Schuss ist raus, der nächste Klick kommt, kurz bevor sie von selbst zu laden beginnt
  assert.equal(fired(play(1, 1, { fire: [1, 1 + at(W.rate - 0.1)] })).length, 2);
});

test('Ziehen: Ein Klick zu jeder Zeit nach dem Wechsel schießt, sobald die Waffe darf', () => {
  for (const W of WEAPONS) {
    const lost = [];
    for (let c = 2; c < at(W.draw) + 2; c += 3) { const e = fired(play(W.slot ? 0 : 4, null, { slot: [1, W.slot], fire: c }, 1)); if (e.length !== 1 || e[0].slot !== W.slot || Math.abs(e[0].when - M.tick - W.draw) > 0.012) lost.push(`${(c * M.tick).toFixed(2)} s: ${e.map((q) => q.when)}`); }
    assert.deepEqual(lost, [], W.id);
  }
  // Schuss, weg und gleich zurück: Der Klick wartet auch auf den Rest der Abklingzeit
  const W = WEAPONS[2], log = fired(sim([floor()], [Object.assign(fighter('a', 0, 0, 0), { slot: 2 })], { a: (t, i) => ({ fire: i === 1 || i === 12, slot: i === 5 ? 0 : i === 10 ? 2 : -1 }) }, 2));
  assert.deepEqual(log.map((e) => e.slot), [2, 2]);
  near(log[1].when - log[0].when, W.rate, 0.01);
});

test('Klick und R: Erst kommt der Schuss, dann lädt sie', () => {
  for (const slot of [0, 1, 2, 3]) {
    const W = WEAPONS[slot], order = (k) => play(slot, 3, k).filter((e) => e.type === 'shot' || (e.type === 'reload' && e.part !== 'shell' && e.part !== 'close')).map((e) => e.type);
    assert.deepEqual(order({ fire: 30, reload: 30 }), ['shot', 'reload'], `${W.id}: im selben Tick`);
    if (slot) { const e = 1 + at(W.rate); assert.deepEqual(order({ fire: [1, e - 13], reload: e - 6 }), ['shot', 'shot', 'reload'], `${W.id}: der zweite Klick wartet noch auf die Abklingzeit`); }
    if (slot) assert.deepEqual(order({ fire: [1, 20], reload: 24 }), ['shot', 'reload'], `${W.id}: viel zu früher Klick hält das Laden nicht auf`);
  }
});

test('Klick und Zifferntaste im selben Bild: Erst schießt die alte Waffe, dann wird gewechselt', () => {
  for (const A of WEAPONS) for (const B of WEAPONS) {
    if (A === B) continue;
    const log = play(A.slot, null, { fire: 9, slot: [9, B.slot] }, 1.5), e = log.filter((q) => ['shot', 'swing', 'switch'].includes(q.type));
    assert.deepEqual(e.map((q) => [q.type, q.slot, at(q.when)]), [[A.melee ? 'swing' : 'shot', A.slot, 9], ['switch', B.slot, 9]], `${A.id} -> ${B.id}`);
    assert.equal(log.me.slot, B.slot);
    if (A.mag) assert.equal(log.me.w.ammo[A.slot], A.mag - 1);
  }
  // Die alte kann gerade nicht (Abklingzeit, leer, lädt): Dann gilt der Klick für die neue
  for (const [what, slot, ammo, k] of [['Abklingzeit', 1, null, { fire: [1, 30], slot: [30, 0] }], ['leer', 2, 0, { fire: 1, slot: [1, 0] }], ['lädt', 0, 3, { reload: 1, fire: 30, slot: [30, 1] }], ['ein Bild vorher', 0, 3, { reload: 1, fire: 28, slot: [30, 1] }]]) {
    const e = fired(play(slot, ammo, k, 1.5)).at(-1);
    assert.equal(e?.slot, k.slot[1], what);
    near(e.when, k.slot[0] * M.tick + WEAPONS[e.slot].draw, 0.012, what);
  }
  // Ein alter Klick zählt nicht mehr: Sonst schösse die neue Waffe aus dem Nichts
  assert.equal(fired(play(1, 0, { reload: 1, fire: 3, slot: [80, 3] }, 1.5)).length, 0);
});

test('Rohrzange: Wer mitten im Schlag wechselt, trifft trotzdem', () => {
  for (const d of [0, 1, 5, 11, 12]) {
    const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -1.5);
    a.slot = 4; b.yaw = Math.PI;
    const h = of(sim([floor()], [a, b], { a: keys({ fire: 1, slot: [1 + d, 0] }) }, 1), 'hit');
    assert.deepEqual(h.map((e) => [e.slot, e.dmg]), [[4, 55]], `Wechsel ${d} Ticks nach dem Klick`);
  }
});

test('Gehaltene Taste: Auch der Sniper schießt, sobald er darf, aber nur einmal', () => {
  const a = fighter('a', 0, 0, 0), W = WEAPONS[2];
  a.slot = 2;
  const e = of(sim([floor()], [a], { a: (t, i) => ({ fire: i === 1 || i > 30 }) }, 4), 'shot');
  assert.equal(e.length, 2);
  near(e[1].when - e[0].when, W.rate, 0.01);
});

/* ---------------------------------------------------------------- Trefferzonen */
const SEA = -2.2, pier = () => box(-50, -9, 0.6, 50, 0, 50); // Wasser vor der Kante

test('Raketen platzen auf dem Wasser und treffen, wer darüber flitscht', () => {
  const run = (water, pitch, others = []) => { const a = fighter('a', 0, 0, 1); a.slot = 3; return sim([pier()], [a, ...others], { a: (t, i) => ({ fire: i === 1, pitch }) }, 3.6, { water }); };
  const b = fighter('b', 2, SEA, -6), log = run(SEA, -0.5, [b]), e = of(log, 'boom');
  assert.equal(e.length, 1);
  assert.deepEqual([e[0].foot, e[0].nx, e[0].ny, e[0].nz], ['water', 0, 1, 0]);
  near(e[0].y, SEA, 0.1, 'Höhe');
  assert.ok(e[0].when < 0.4, `nach ${e[0].when} s`);
  const h = of(log, 'hit').filter((q) => q.to === 'b');
  assert.equal(h.length, 1);
  assert.ok(h[0].dmg > 20 && b.s.vy > 0, `Splash ${h[0].dmg}, hebt mit ${b.s.vy}`);
  const c = fighter('c', 0, SEA, -6);
  assert.deepEqual(of(run(SEA, -Math.atan2(1.62 - SEA - 0.9, 7), [c]), 'hit').map((q) => q.tags.includes('direct')), [true], 'direkt getroffen, bevor das Wasser kommt');
  for (const none of [undefined, null]) assert.ok(of(run(none, -0.5), 'boom')[0].y < -20, 'ohne Wasser fliegt sie weiter');
  assert.equal(of(run(SEA, 0.1), 'boom')[0].foot, null, 'über dem Wasser verglüht sie in der Luft');
});

test('Kugeln enden im Wasser, die Rohrzange schlägt nicht dagegen', () => {
  for (const slot of [0, 1, 2]) {
    const a = fighter('a', 0, 0, 1), b = fighter('b', 0, SEA - 3, -7);
    a.slot = slot;
    const log = sim([pier()], [a, b], { a: (t, i) => ({ fire: i === 90, ads: true, pitch: -0.6 }) }, 1, { water: SEA }), rays = of(log, 'shot')[0].rays;
    for (const r of rays) { assert.equal(r.foot, 'water', WEAPONS[slot].id); near(r.y, SEA, 0.002); assert.deepEqual([r.nx, r.ny, r.nz], [0, 1, 0]); }
    assert.equal(of(log, 'hit').length, 0, 'unter Wasser trifft nichts');
  }
  const a = fighter('a', 0, SEA, -3);
  a.slot = 4;
  assert.equal(of(sim([pier()], [a], { a: (t, i) => ({ fire: i === 1, pitch: -1.2 }) }, 0.5, { water: SEA }), 'shot').length, 0);
});

// Ein Schuss aus dem Stand: Wird b getroffen?
const strike = (slot, b, { solids = [], from = [0, 0, 0], pitch = 0, yaw = 0 } = {}) => {
  const a = fighter('a', ...from), o = fighter('b', ...b);
  a.slot = slot;
  return of(sim([floor(), ...solids], [a, o], { a: (t, i) => ({ fire: i === 60, ads: true, pitch, yaw }) }, 1), 'hit').some((e) => e.to === 'b');
};

test('Ganz nah trifft jede Waffe, hinter dem Schützen keine', () => {
  for (const W of WEAPONS) {
    for (const d of [0.02, 0.1, 0.2, 0.3, 0.4, 0.5, 0.7, 1, 2]) for (const pitch of [0, -0.3]) for (const yaw of [0, 0.8]) assert.ok(strike(W.slot, [-Math.sin(yaw) * d, 0, -Math.cos(yaw) * d], { pitch, yaw }), `${W.id} auf ${d} m`);
    if (W.rocket) continue; // Splash trifft auch nach hinten
    for (const d of [0.1, 0.2, 0.35, 0.5, 0.65]) for (const y of [-0.3, 0, 0.3, 0.8]) assert.ok(!strike(W.slot, [0, y, d], { from: [0, 0.3, 0] }), `${W.id}: Gegner ${d} m hinter mir`);
  }
  // Rakete: Wer hinter mir steht, löst sie nicht aus
  const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0.3, 0.2);
  a.slot = 3;
  assert.ok(of(sim([floor(), box(-5, 0, -31, 5, 6, -30)], [a, b], { a: (t, i) => ({ fire: i === 1 }) }, 1), 'boom')[0].z < -29);
});

test('Nichts trifft durch dünne Wände und Decken, um die Kante herum aber schon', () => {
  const wall = box(-8, 0, -0.12, 8, 4, 0), roof = box(-8, 2, -8, 8, 2.12, 8);
  for (const W of WEAPONS) {
    for (const d of [0.42, 0.8, 1.5]) for (const yaw of [0, 0.15, 0.3]) for (const pitch of [0, -0.35]) assert.ok(!strike(W.slot, [0, 0, -0.52], { solids: [wall], from: [0, 0, d], yaw, pitch }), `${W.id}: ${d} m vor der Wand`);
    for (const x of [0, 0.3]) assert.ok(!strike(W.slot, [x, 2.121, -0.1], { solids: [roof], pitch: 1.5 }), `${W.id}: durch die Decke`);
    // Halb hinter der Ecke: Was herausschaut, ist zu treffen
    assert.ok(strike(W.slot, [0.05, 0, -0.55], { solids: [box(-8, 0, -0.12, 0, 4, 0)], from: [0.2, 0, 1.5], pitch: -0.2 }), `${W.id}: um die Ecke`);
    assert.ok(strike(W.slot, [0, 0, -0.55], { solids: [box(-8, 0, -0.12, 8, 1.1, 0)], from: [0, 0, 1.5] }), `${W.id}: über die Deckung`);
  }
});

test('Rakete: Wer seitlich in ihre Bahn läuft, wird getroffen', () => {
  let hits = 0;
  for (let k = 0; k < 40; k++) {
    const a = fighter('a', 0, 0, 0), b = fighter('b', 0, 0, -12 - k * 0.05), t0 = 12 / 46;
    a.slot = 3; b.s.x = -t0 * 20 - 0.45; // läuft mit 20 m/s quer und kommt gerade noch rechtzeitig an
    hits += of(sim([floor()], [a, b], { a: (t, i) => ({ fire: i === 0 }) }, 0.6, { each: () => { b.s.x += 20 * M.tick; } }), 'hit').some((e) => e.tags.includes('direct')) ? 1 : 0;
  }
  assert.ok(hits > 30, `${hits} von 40`);
});

/* ------------------------------------------------------------------ Lotse */
// Trefferquote gegen ein stehendes Ziel, gezielt auf die Körpermitte, über alle Richtungen gemittelt
function rate(slot, dist, { ads = 0, set = {}, n = 1500, exact = false } = {}) {
  const world = new World([floor()]), rng = rngOf(5), a = Object.assign(fighter('a', 0, 0, 0), { exact }), b = fighter('b', 0, 0, 0);
  let hits = 0;
  Object.assign(a.s, { ground: true }, set);
  for (let k = 0; k < n; k++) {
    const yaw = (k * 2.39996) % (Math.PI * 2);
    Object.assign(a, { slot, ads, w: newWeapons() }); a.w.held.fire = false; a.w.fly = set.ground === false ? 1 : 0;
    b.s.x = -Math.sin(yaw) * dist; b.s.z = -Math.cos(yaw) * dist;
    let hit = false;
    tick(a, { fire: true, ads: ads > 0, yaw, pitch: Math.atan2(0.9 - M.eye, dist) }, M.tick, { world, fighters: [a, b], rng, time: 10, emit: (type) => { if (type === 'hit') hit = true; } });
    if (hit) hits++;
  }
  return hits / n;
}

test('Sniper aus der Hüfte ist ein Glücksschuss, im Zielfernrohr punktgenau', () => {
  assert.ok(rate(2, 8) <= 0.25, `8 m: ${rate(2, 8)}`);
  assert.ok(rate(2, 8, { set: { ground: false } }) <= 0.25, 'auch im Flug');
  assert.ok(rate(2, 3) >= 0.75, `3 m: ${rate(2, 3)}`);
  assert.equal(rate(2, 120, { ads: 1, n: 200 }), 1);
  const a = fighter('a', 0, 0, 0);
  a.slot = 2;
  const s = spreadOf(a);
  a.w.fly = 1;
  assert.equal(spreadOf(a), s, 'fliegen hilft ihm nicht');
});

test('„Nur Sniper“ (f.exact): aus der Hüfte so genau wie im Zielfernrohr, auch im Flug und mitten im Hochnehmen', () => {
  for (const dist of [3, 30, 120]) for (const ads of [0, 0.4, 1]) for (const ground of [true, false]) assert.equal(rate(2, dist, { exact: true, ads, set: { ground }, n: 100 }), 1, `${dist} m, ads ${ads}, ${ground ? 'am Boden' : 'im Flug'}`);
  const a = Object.assign(fighter('a', 0, 0, 0), { slot: 2, exact: true });
  for (const v of [0, 0.3, 0.88, 1]) { a.ads = v; assert.equal(spreadOf(a), 0); assert.equal(hudInfo(a, 1).spread, 0, 'das Fadenkreuz steht eng'); }
  for (const slot of [0, 1]) { const s = spreadOf(Object.assign(a, { slot, ads: 0, exact: false })); assert.ok(s > 0); assert.equal(spreadOf(Object.assign(a, { exact: true })), s, 'die anderen Waffen streuen weiter'); }
});

test('„Nur Sniper“: Der Klick wartet nicht aufs Zielfernrohr, und ein Noscope ist nichts Besonderes', () => {
  for (const [exact, ads, when, tags] of [[true, true, 0.1, ['longshot']], [true, false, 0.1, ['longshot']], [false, true, 0.88 * WEAPONS[2].adsTime, ['longshot']]]) {
    const a = Object.assign(fighter('a', 0, 0, 0), { slot: 2, exact }), b = fighter('b', 0, 0, -60);
    const log = sim([floor()], [a, b], { a: (t, i) => ({ ads, fire: i === at(0.1), fireTap: i === at(0.1), pitch: -0.006 }) }, 1);
    assert.equal(of(log, 'shot').length, 1); near(of(log, 'shot')[0].when, when, 0.02, `Schuss, exact ${exact}, ads ${ads}`);
    assert.deepEqual(of(log, 'hit').map((e) => e.tags), [tags]);
  }
  const a = Object.assign(fighter('a', 0, 0, 0), { slot: 2 }), b = fighter('b', 0, 0, -2);
  assert.deepEqual(of(sim([floor()], [a, b], { a: (t, i) => ({ fire: i === 0, fireTap: i === 0, pitch: -0.3 }) }, 0.5), 'hit').map((e) => e.tags), [['noscope']], 'sonst zählt er weiter');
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

test('Unvollständige Eingabe: Bots dürfen weglassen, was sie nicht drücken', () => {
  const run = (inp, set = {}, secs = 0.5) => {
    const world = new World([floor()]), log = [], a = Object.assign(fighter('a', 0, 0, 0), set);
    for (let i = 0; i < at(secs); i++) tick(a, inp(i), M.tick, { world, fighters: [a], rng: rngOf(3), time: 5 + i * M.tick, emit: (type, d) => log.push({ type, ...d }) });
    assert.ok(!/null|NaN/.test(JSON.stringify(log.map(({ rays, ...e }) => e))), JSON.stringify(log[0]));
    return [log, a];
  };
  for (const inp of [undefined, null, {}]) assert.equal(run(() => inp)[0].length, 0);
  assert.equal(of(run((i) => ({ fire: i > 9 }), { slot: 2 })[0], 'shot').length, 1, 'Sniper: fire allein reicht, gehalten schießt er einmal');
  const [log] = run((i) => ({ fire: i === 9 }), { slot: 3, yaw: Math.PI / 2, pitch: 0.5 });
  near(of(log, 'shot')[0].dx, -Math.cos(0.5), 1e-3, 'ohne yaw gilt der Blick der Figur');
  assert.equal(of(run((i) => ({ fire: i === 9 }), { slot: 3, yaw: undefined, pitch: undefined })[0], 'shot')[0].dz, -1);
  assert.equal(run(() => ({ slot: 9 }), { slot: 7, ads: undefined })[1].slot, 0);
  assert.equal(run(() => ({ slot: 1.5 }))[1].slot, 0);
  assert.strictEqual(run(() => ({ slot: '2' }))[1].slot, 2);
});

test('Wilde Eingaben: nie zu schnell, nie beim Laden oder Ziehen, Munition stimmt immer', () => {
  const rnd = rngOf(99), all = ['a', 'b', 'c'].map((id, i) => fighter(id, i * 4, 0, i * 3));
  const wild = (keys) => () => {
    const tap = rnd() < 0.05;
    if (tap) keys.fire = !keys.fire;
    for (const [name, p] of [['ads', 0.02], ['jump', 0.04], ['slide', 0.02]]) if (rnd() < p) keys[name] = !keys[name];
    if (rnd() < 0.05) keys.f = Math.floor(rnd() * 3) - 1;
    return { ...keys, fireTap: tap && keys.fire, reload: rnd() < 0.005, slot: rnd() < 0.005 ? Math.floor(rnd() * 5) : -1, yaw: rnd() * 6, pitch: rnd() - 0.5 };
  };
  const log = sim([floor(), box(-20, 0, -9, 20, 8, -8)], all, Object.fromEntries(all.map((f) => [f.id, wild({ f: 0 })])), 60, {
    physics: true, each: () => { for (const f of all) WEAPONS.forEach((W, i) => assert.ok(f.w.ammo[i] >= 0 && f.w.ammo[i] <= W.mag, W.id)); },
  });
  const busy = {}, next = {};
  for (const e of log) {
    if (e.type === 'switch' || e.type === 'reload') busy[e.id] = e.when + e.t;
    if (e.type !== 'swing' && (e.type !== 'shot' || e.slot === 4)) continue; // Schuss oder Schlag
    assert.ok(e.when > Math.max(busy[e.id] ?? 0, next[e.id + e.slot] ?? 0) - M.tick * 1.01, `${WEAPONS[e.slot].id} zu früh bei ${e.when}`);
    next[e.id + e.slot] = e.when + WEAPONS[e.slot].rate;
  }
  assert.ok(of(log, 'shot').length > 120 && of(log, 'reload').length > 50, `${of(log, 'shot').length} Schüsse, ${of(log, 'reload').length} Mal geladen`);
});

test('Auch mit großer Uhr (Sekunden seit 1970) stimmt der Takt', () => {
  const shots = (start) => { const a = fighter('a', 0, 0, 0); return of(sim([floor()], [a], { a: () => ({ fire: true }) }, 10, { start }), 'shot').map((e) => e.t); };
  assert.deepEqual(shots(1767052800.123), shots(10));
});

test('hudInfo und falloff', () => {
  const a = fighter('a', 0, 0, 0);
  const h = hudInfo(a, 0);
  assert.equal(h.ammo, 32); assert.equal(h.slots.length, 5); assert.equal(h.slots[4].ammo, null);
  assert.equal(falloff(WEAPONS[0], 10), 1);
  assert.ok(falloff(WEAPONS[0], 55) < 0.9);
  assert.equal(falloff(WEAPONS[0], 200), 0.55);
});
