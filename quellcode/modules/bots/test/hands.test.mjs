// Regeln für Hände, Augen und Stufen, die nie wieder kaputtgehen sollen: node --test modules/bots/test/hands.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { M } from '../../../js/move.js';
import { Aim } from '../aim.js';
import { createRng, wrap, yawTo } from '../core.js';
import { STYLES } from '../names.js';
import { Senses } from '../senses.js';
import { DIFFICULTIES, rollForm, rollSkill, setLevel, skillFrom } from '../skill.js';
import { createArena, loadMap, navOf } from './arena.mjs';

const map = await loadMap(), nav = await navOf(map), DEG = 180 / Math.PI;

test('Stufe im laufenden Match ändern: dieselben Objekte, nichts springt', () => {
  // Zwei gleiche Läufe, in einem springen alle Bots mitten im Match von ganz schwach auf ganz stark und zurück
  const run = (jump) => {
    const A = createArena({ map, nav, seed: 5, levels: Array(6).fill('normal') }), log = [];
    while (A.time < 24) {
      const k = Math.round(A.time / M.tick);
      if (jump && k > 128 * 4 && k % 256 === 0) for (const b of A.bots.bots.values()) {
        const { aim, move, sense, traits } = b.skill;
        setLevel(b.skill, k % 512 ? 0.02 : 1);
        assert.ok(aim === b.skill.aim && move === b.skill.move && sense === b.skill.sense && traits === b.skill.traits, 'neue Objekte');
      }
      const was = A.fighters.map((f) => [f.yaw, f.pitch, f.alive]);
      A.step();
      A.fighters.forEach((f, i) => { if (f.alive && was[i][2]) log.push(Math.abs(wrap(f.yaw - was[i][0])) * DEG / M.tick, Math.abs(f.pitch - was[i][1]) * DEG / M.tick); });
    }
    assert.equal(A.bots.errors.length, 0);
    return Math.max(...log);
  };
  const still = run(false), jumpy = run(true);
  assert.ok(jumpy < Math.max(still, 1150 * 1.3) * 1.15, `Blick dreht mit ${jumpy.toFixed(0)} °/s, ohne Wechsel ${still.toFixed(0)}`);
});

test('Form schwankt nur beim Zielen und bleibt zwischen 0 und 1', () => {
  const r = createRng(3);
  for (const { s } of DIFFICULTIES) for (let i = 0; i < 200; i++) {
    const k = rollSkill(s, r), base = { ...k.base }, move = { ...k.move };
    rollForm(k, r);
    assert.deepEqual(k.base, base); assert.deepEqual(k.move, move);
    assert.ok(k.traits.aim >= 0 && k.traits.aim <= 1);
    for (const v of Object.values(k.aim)) assert.ok(Number.isFinite(v));
  }
});

test('Neues Ziel auf der anderen Seite: kurzer Weg, kein Dreher', () => {
  for (let seed = 1; seed <= 60; seed++) {
    const r = createRng(seed), A = new Aim(skillFrom({ aim: r.range(0, 1), move: 0.5, sense: 0.5 }), r), g = { yaw: 0, pitch: 0, ry: 0, rp: 0, rate: 0, width: 0.05, fine: 1, dist: 15 };
    let yaw = 0, pitch = 0, sum = 0, time = 0;
    const out = { yaw: 0, pitch: 0 }, tick = () => { out.yaw = yaw; out.pitch = pitch; A.track(M.tick, time += M.tick, yaw, pitch, g, out); sum += wrap(out.yaw - yaw); yaw = wrap(out.yaw); pitch = out.pitch; };
    g.yaw = 2.9; for (let i = 0; i < 8; i++) tick();      // dreht sich gerade nach links hinten
    const from = sum; g.yaw = wrap(yaw - 0.95); A.fresh(0.3); // da taucht rechts jemand auf
    for (let i = 0; i < 160; i++) tick();
    assert.ok(Math.abs(sum - from) < 2.6, `Seed ${seed}: dreht ${((sum - from) * DEG).toFixed(0)}° statt -54°`);
  }
});

test('Wer fliegend verschwindet, fällt in der Erinnerung zu Boden', () => {
  let shut = false;
  const W = { sees: () => !shut, ray: (x, y, z, dx, dy, dz, max) => ({ t: dy < 0 ? Math.min(max, y) : max }) };
  const S = new Senses(W, skillFrom({ aim: 0.7, move: 0.7, sense: 0.7 }), createRng(1)), me = { id: 'a', s: { x: 0, y: 0, z: 0, h: M.tall } };
  const foe = { id: 'b', alive: true, s: { x: 0, y: 9, z: -15, vx: 0, vy: 2, vz: 0, h: M.tall, ground: false } }, T = { vis: false };
  let time = 0; const go = (secs) => { for (const end = time + secs; time < end;) S.update(time += M.tick, me, 0, 0.4, [me, foe], T); };
  go(1); const c = S.list.get('b');
  assert.ok(c.vis && Math.abs(c.y - 9) < 0.01);
  shut = true; go(0.3); assert.ok(c.y < 9 && c.y > 0.5, `nach 0,3 s auf ${c.y}`);
  go(1); assert.equal(c.y, 0);
});

test('Nur erlaubte Waffen', () => {
  let want = 0; // zusammen gezählt: Mit Sniper und Rohrzange allein will manchmal minutenlang niemand wechseln
  for (const [seed, allow] of [[1, [0, 2]], [2, [1, 3, 4]], [3, [2, 4]]]) {
    const A = createArena({ map, nav, seed, levels: ['chillig', 'normal', 'schwitzer', 'gottlos'] });
    for (const f of A.fighters) { f.allow = allow; f.slot = allow[0]; }
    while (A.time < 30) { A.step(); for (const b of A.bots.bots.values()) if (b.inp.slot >= 0) { want++; assert.ok(allow.includes(b.inp.slot), `will Waffe ${b.inp.slot}, erlaubt ${allow}`); } }
  }
  assert.ok(want > 0);
});

// Ein Bot mit festem Charakter, dazu ein Gegner, der einfach dasteht und herschaut
const duel = (style, level = 'normal') => {
  const A = createArena({ map, nav, seed: 4, levels: [level, level] }), b = A.bots.bots.get(A.fighters[0].id), f = A.fighters[1];
  b.style = STYLES.find((s) => s.id === style);
  A.step();
  return { b, at: (d, look = true) => ({ id: f.id, f: { ...f, hp: 100, yaw: yawTo(0, look ? -1 : 1), s: { ...f.s, x: b.me.s.x, y: b.me.s.y, z: b.me.s.z + d } }, x: b.me.s.x, y: b.me.s.y, z: b.me.s.z + d, vx: b.me.s.vx, vy: 0, vz: b.me.s.vz, dist: d, vis: true, spotted: true, lastT: b.time, hurtT: -9 }) };
};

test('Charaktere erkennt man an der Waffe, auf jeder Stufe', () => {
  for (const { id } of DIFFICULTIES) for (const [style, slot] of [['rusher', 1], ['jaeger', 2], ['feuerwerker', 3]]) {
    const { b } = duel(style, id), r = createRng(9), n = [0, 0, 0, 0, 0];
    for (let i = 0; i < 400; i++) n[b.hands.favorite(r)]++;
    assert.ok(n[slot] > 220, `${id} ${style}: ${n}`);
    assert.equal(n[4], 0);
    b.me.allow = [0, 4]; assert.equal(b.hands.favorite(r), 0);
    b.me.allow = [4]; assert.equal(b.hands.favorite(r), 4);
  }
});

test('Lieblingswaffe: weit weg eine andere, nah dran zurück, aber nie, während er trifft', () => {
  const { b, at } = duel('rusher'), H = b.hands, W = b.env.weapons, ask = (slot, T, since = 9) => { b.me.slot = slot; H.swapT = b.time - since; return H.choose(T, false, W[slot], 5, b.time); };
  H.main = 1; H.taste.fill(1); H.combo = -1; H.cheeky = false; H.hitT = -9;
  assert.equal(ask(0, at(7)), 1);         // nah genug: Schrotflinte raus
  assert.equal(ask(1, at(7)), 1);
  assert.equal(ask(1, at(45)), 0);        // zu weit, und er schaut her
  assert.equal(ask(1, at(36, false)), 1); // ahnt nichts: anlaufen
  assert.equal(ask(0, at(7), 0.5), 0);    // eben erst gewechselt
  H.hitT = b.time - 0.1; assert.equal(ask(0, at(7)), 0); // es läuft gerade
  H.hitT = -9; H.cheeky = true; assert.equal(ask(0, at(7, false)), 4); // von hinten: Rohrzange
  b.me.allow = [0, 1]; assert.equal(ask(0, at(7, false)), 1);
});

test('Das Sturmgewehr macht nicht alle Kills', () => {
  const n = [0, 0, 0, 0, 0];
  for (let seed = 1; seed <= 6; seed++) {
    const A = createArena({ map, nav, seed, levels: Array(8).fill('schwitzer') });
    A.fighters.forEach((f, i) => { A.bots.bots.get(f.id).style = STYLES[i % STYLES.length]; });
    A.bus.on('kill', (e) => { if (e.from !== e.to && e.slot >= 0) n[e.slot]++; });
    while (A.time < 30) A.step();
  }
  const all = n.reduce((a, b) => a + b, 0);
  assert.ok(n[0] < all * 0.75 && n[1] > all * 0.05 && n[2] > all * 0.05 && n[3] > all * 0.02, `Kills Sturm/Schrot/Sniper/Rakete/Zange ${n}`);
});

test('Nur Sniper: normal trifft nicht jeden Schuss, und wer quer läuft, wird seltener getroffen', () => {
  const n = { quer: [0, 0], sonst: [0, 0] }, near = []; // Treffer, Schüsse; dazu, wie weit die Fehlschüsse am Ziel vorbeigehen
  for (let seed = 1; seed <= 6; seed++) {
    const A = createArena({ map, nav, seed, levels: Array(8).fill('normal'), rules: 'lotse' }); let last = null, miss = null;
    const done = () => { if (miss !== null) near.push(miss); miss = null; };
    A.bus.on('shot', (e) => {
      done(); last = null;
      const T = A.bots.bots.get(e.id).target, f = T && A.game.byId.get(T.id), q = e.rays?.[0];
      if (e.slot !== 2 || !f || !q) return;
      const x = q.x - e.ox, z = q.z - e.oz, l = Math.hypot(x, z) || 1;
      last = n[Math.abs(f.s.vx * z - f.s.vz * x) / l > 4 ? 'quer' : 'sonst']; last[1]++; last.id = e.id;
      miss = Math.abs((f.s.x - e.ox) * z - (f.s.z - e.oz) * x) / l;
    });
    A.bus.on('hit', (e) => { if (last && e.from === last.id) { last[0]++; last = null; miss = null; } });
    while (A.time < 45) A.step();
    done();
  }
  const [a, b] = n.quer, [c, d] = n.sonst, all = (a + c) / (b + d);
  near.sort((x, y) => x - y);
  assert.ok(all > 0.28 && all < 0.49, `trifft ${(100 * all).toFixed(0)} % von ${b + d}`);
  assert.ok(a / b < c / d - 0.05, `quer ${a}/${b}, sonst ${c}/${d}`);
  assert.ok(near[near.length >> 1] < 1.5, `Fehlschüsse gehen im Mittel ${near[near.length >> 1]} m vorbei`);
});

test('Sonderschicht: Die Hände spielen nach der Regel der Runde', () => {
  const run = (ids, level, seeds = 3) => {
    const R = { heads: 0, hits: 0, shots: 0, burst: 0, swap: 0, close: 0, kills: 0 };
    for (let seed = 1; seed <= seeds; seed++) {
      const A = createArena({ map, nav, seed, levels: Array(8).fill(level), rules: 'sonder' }), at = new Map(); A.step(); if (ids) A.game.mode.apply(ids);
      A.bus.on('shot', (e) => {
        R.shots++; const b = A.bots.bots.get(e.id), f = A.game.byId.get(e.id); at.set(e.id, A.time);
        if (e.slot === 3 && f.hp < 70 && b.target?.dist < 3.6) R.close++;
      });
      A.bus.on('switch', (e) => { if (A.time - (at.get(e.id) ?? -9) < 0.8) R.swap++; });
      A.bus.on('hit', (e) => { if (e.from === e.to || e.slot === 3) return; R.hits++; if (e.head) R.heads++; });
      A.bus.on('kill', (e) => { if (e.from !== e.to) R.kills++; });
      while (A.time < 30) { A.step(); for (const f of A.fighters) if (f.alive && f.slot === 0 && f.w.ammo[0] <= 0 && A.bots.bots.get(f.id).hands.on) R.burst++; }
      assert.equal(A.bots.errors.length, 0);
    }
    return R;
  };
  const glas = run(['glas'], 'schwitzer'), dick = run(['dick'], 'normal'), zwerge = run(['zwerge'], 'normal'), both = run(['raketen', 'zwerge'], 'schwitzer', 1);
  assert.equal(glas.burst, 0, 'Dauerfeuer mit leerem Magazin');
  assert.ok(glas.swap > glas.shots * 0.3, `nach ${glas.shots} Schüssen nur ${glas.swap} schnelle Wechsel`);
  assert.ok(dick.heads > dick.hits * 0.6, `Kopftreffer ${dick.heads} von ${dick.hits}`);
  assert.ok(zwerge.hits > zwerge.shots * 0.12, `Zwerge getroffen ${zwerge.hits} von ${zwerge.shots}`);
  assert.ok(both.kills > 0);
});

test('Gottlos zielt klar besser als Schwitzer, auch wenn der einen guten Tag hat, reagiert aber nicht schneller', () => {
  const r = createRng(9), top = rollSkill(DIFFICULTIES[3].s, r), mid = rollSkill(DIFFICULTIES[2].s, r); let low = 9;
  for (let i = 0; i < 400; i++) { rollForm(top, r); low = Math.min(low, top.traits.aim); }
  assert.ok(low > 0.78, `schlechter Tag: ${low.toFixed(2)}`); // schlechte Tage gibt es fast nicht mehr
  mid.form = 0.26; setLevel(mid, DIFFICULTIES[2].s);
  assert.ok(top.aim.blur < mid.aim.blur * 0.8 && top.aim.drift < mid.aim.drift * 0.8);
  for (const s of [0.8, 0.9, 0.96, 1]) assert.ok(skillFrom({ aim: s, move: s, sense: s }).aim.reaction > 0.09, 'schneller als ein Mensch');
});

test('Der erste Schuss fällt nie schneller, als ein sehr guter Mensch reagieren kann', () => {
  let n = 0, low = 9;
  for (let seed = 1; seed <= 2; seed++) {
    const A = createArena({ map, nav, seed, levels: Array(8).fill('gottlos') }), vis = new Map(), keys = new Map();
    // Es zählt, wann der Finger zudrückt und auf wen. Einen Klick beim Ziehen oder Nachladen merkt sich die Waffe (BUFFER), der Schuss kommt dann später von allein.
    const press = (f) => { const k = keys.get(f.id) ?? { down: false, t: -9, id: '' }, down = !!(f.inp?.fire || f.inp?.fireTap); if (down && !k.down) { k.t = A.time; k.id = A.bots.bots.get(f.id).target?.id; } k.down = down; keys.set(f.id, k); return k; };
    A.bus.on('shot', (e) => { // Raketen und Zange zählen nicht: Damit springt und jubelt er auch ohne Gegner
      const b = A.bots.bots.get(e.id), T = b.target, v = T && e.slot < 3 && vis.get(e.id + T.id), k = press(b.me);
      if (v && !v.shot && k.id === T.id && k.t >= v.t0) { v.shot = true; n++; low = Math.min(low, k.t - v.t0); }
    });
    while (A.time < 40) {
      A.step();
      for (const f of A.fighters) for (const c of A.bots.bots.get(f.id).senses.list.values()) {
        const k = f.id + c.id, v = vis.get(k);
        if (!c.vis || !f.alive || !c.f.alive) continue;
        if (!v || A.time - v.t1 > 1) vis.set(k, { t0: A.time, t1: A.time, shot: false }); else v.t1 = A.time;
      }
      A.fighters.forEach(press);
    }
  }
  assert.ok(n > 40 && low > 0.17, `${n} erste Schüsse, der schnellste nach ${low.toFixed(3)} s`);
});
