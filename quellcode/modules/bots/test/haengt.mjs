// Wo hängen die Beine? Dieselben Strecken wie travel.mjs, dazu zu jeder schlechten Strecke Start, Ziel und die Stellen, an denen es hakte.
// node modules/bots/test/haengt.mjs [strecken=60] [seeds=5] [karte] [stufen=chillig,normal,schwitzer,gottlos]
import { Motor } from '../motor.js';
import { DIFFICULTIES } from '../skill.js';
import { loadMap, navOf } from './arena.mjs';
import { travelTest } from './travel.mjs';

const [runs = 60, seeds = '5', karte, stufen = 'chillig,normal,schwitzer,gottlos'] = process.argv.slice(2);
const map = await loadMap(karte), nav = await navOf(map), f1 = (v) => (v === undefined || v !== v ? '?' : v.toFixed(1)), ort = (c) => `${f1(nav.X(c))}/${f1(nav.y[c])}/${f1(nav.Z(c))}`;
const go = Motor.prototype.go; let spots = new Map(), last = 0;
// Nach jedem Tick nachsehen, ob gerade ein Hänger dazukam
Motor.prototype.go = function (s, ...rest) {
  const r = go.call(this, s, ...rest), n = this.stats.stuck, L = this.link, p = this.route.pts?.[this.route.i];
  if (n > last) { const k = `${f1(s.x)}/${f1(s.y)}/${f1(s.z)} ${L ? `an Kante ${L.kind} ab ${ort(L.from)}` : p ? `zu Fuß nach ${ort(p.c)}` : ''}`; spots.set(k, (spots.get(k) ?? 0) + 1); }
  last = n;
  return r;
};
for (const id of stufen.split(',')) for (const seed of seeds.split(',')) {
  const L = [], level = DIFFICULTIES.find((d) => d.id === id).s;
  const R = travelTest({ map, nav, level, runs: +runs, seed: +seed, onRun: ({ a, b, t, done, bot }) => {
    const n = bot.motor.stats.stuck;
    if (n > 2 || !done) L.push(`   ${n} Hänger, ${t.toFixed(0)} s, ${done ? 'angekommen' : 'NICHT angekommen'}: von ${ort(a)} nach ${ort(b)}`, ...[...spots].sort((p, q) => q[1] - p[1]).slice(0, 4).map(([k, c]) => `      ${c}x bei ${k}`));
    spots = new Map(); last = 0;
  } });
  console.log(`${map.id} ${id} Seed ${seed}: ${R.ok}/${runs} angekommen, ${R.stuck} Hänger, ${R.water} im Wasser`);
  for (const l of L) console.log(l);
}
