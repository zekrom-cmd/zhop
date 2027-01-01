// Surfen: Kommen die Ritte aus dem Wegenetz im Spiel wirklich an, und überstehen sie das Speichern?
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../../../js/world.js';
import { M } from '../../../js/move.js';
import { loadNav } from '../nav.js';
import { RAMP, RIDE } from '../tricks.js';
import { levelOf } from '../skill.js';
import { NAVS } from '../baked/index.js';
import { loadMap } from './arena.mjs';
import { tricksOf, tryTrick } from './tricks.mjs';

const map = await loadMap(), world = new World(map.solids, map.water?.y), nav = loadNav(map, world, await NAVS[map.id]()), rides = tricksOf(nav).filter((e) => e.style === RIDE);

test('Netz: Der Kranplatz hat Ritte über die Schute, lange und auch von den Sprungplatten aus', () => {
  assert.ok(rides.length > 40, `${rides.length} Ritte`);
  assert.ok(rides.filter((e) => e.acts[0].len > 20).length > 10, 'zu wenig lange Ritte');
  assert.ok(rides.some((e) => e.lift), 'keiner beginnt auf einer Platte');
});

test('Speichern und Laden ändert an einem Ritt nichts', () => {
  const back = tricksOf(loadNav(map, world, nav.save())).filter((e) => e.style === RIDE);
  assert.equal(back.length, rides.length);
  back.forEach((e, i) => assert.deepEqual(e, rides[i]));
});

test('Ein guter Bot surft wirklich: lange auf der Schräge, schnell, und er kommt an', () => {
  const list = rides.filter((e) => e.acts[0].len > 15), pick = list.filter((_, i) => i % Math.ceil(list.length / 16) === 0), ends = {}, long = [];
  let top = 0;
  pick.forEach((e, i) => {
    let on = 0;
    const r = tryTrick({ map, world, nav, e, level: levelOf('schwitzer'), seed: 11 + i * 7919, onTick: (f) => { if (f.s.surf > M.surfMin) { on += M.tick; top = Math.max(top, Math.hypot(f.s.vx, f.s.vz)); } } });
    ends[r.end] = (ends[r.end] ?? 0) + 1;
    if (r.end === 'klappt') long.push(on);
  });
  const up = (ends.klappt ?? 0) + (ends.daneben ?? 0) + (ends.wasser ?? 0);
  assert.ok(up >= pick.length * 0.5, `nur ${up} von ${pick.length} sind losgefahren: ${JSON.stringify(ends)}`);
  assert.ok(ends.klappt >= up * 0.75, `zu viele gehen daneben: ${JSON.stringify(ends)}`);
  long.sort((a, b) => a - b);
  assert.ok(long[long.length >> 1] > 0.8, `die Hälfte bleibt keine 0,8 s auf der Schräge: ${long.map((t) => t.toFixed(1)).join(' ')}`);
  assert.ok(top > 15, `höchstens ${top.toFixed(1)} m/s`);
  assert.equal(rides[0].acts[0].kind, RAMP);
});
