// Wie oft surfen die Bots im Match, und wo? Für jeden langen Ritt eine Zeile (wer, wann, von wo nach wo, wie schnell), damit findet man auch Szenen für tools/film.mjs.
// node modules/bots/test/ritte.mjs [karte=kranplatz] [stufe=schwitzer] [bots=8] [sekunden=60] [seeds=1,2] [ab so vielen Sekunden=0.8]
import { M } from '../../../js/move.js';
import { createMatch, levelsFor, openMap } from '../demo/match.js';
import { RIDE } from '../tricks.js';

const [id = 'kranplatz', stufe = 'schwitzer', n = '8', sek = '60', seeds = '1,2', min = '0.8'] = process.argv.slice(2);
const { map, world, nav } = await openMap(id), f0 = (v) => v.toFixed(0);
let live = 0, on = 0, long = 0, kills = 0;
for (const seed of seeds.split(',')) {
  const m = createMatch({ map, world, nav, rules: 'ffa', seed: +seed, levels: levelsFor(stufe, +n) }), run = new Map();
  m.bus?.on?.('kill', () => kills++);
  while (m.time < +sek) {
    m.tick();
    for (const f of m.fighters) {
      const s = f.s, v = Math.hypot(s.vx, s.vz), T = m.bots.bots.get(f.id).motor.tricks, o = run.get(f.id), surft = f.alive && s.surf > M.surfMin;
      if (f.alive) live += M.tick;
      if (surft) on += M.tick;
      if (surft && !o) run.set(f.id, { t: m.time, end: m.time, x: s.x, y: s.y, z: s.z, v, top: v, how: T.busy && T.e?.style === RIDE ? (T.e.lift ? 'von der Platte' : 'geplant') : 'zufällig' });
      else if (surft) { o.top = Math.max(o.top, v); o.end = m.time; }
      else if (o && m.time - o.end > 0.25) { // kurz abgehoben zählt noch dazu
        run.delete(f.id);
        if (o.end - o.t < +min) continue;
        long++;
        console.log(`${id} Seed ${seed} ${f.id} bei ${o.t.toFixed(1)} s: ${(o.end - o.t).toFixed(1)} s ${o.how}, von ${f0(o.x)}/${f0(o.y)}/${f0(o.z)} bis ${f0(s.x)}/${f0(s.y)}/${f0(s.z)}, ${f0(o.v)} auf ${f0(o.top)} m/s${f.alive ? '' : ', dabei gestorben'}`);
      }
    }
  }
  m.dispose();
}
console.log(`${id} ${stufe}: ${(long / (live / 60)).toFixed(2)} lange Ritte je Bot und Minute, ${(on / live * 100).toFixed(1)} % der Zeit auf einer Schräge, ${(kills / (+sek / 60 * seeds.split(',').length)).toFixed(0)} Kills pro Minute`);
