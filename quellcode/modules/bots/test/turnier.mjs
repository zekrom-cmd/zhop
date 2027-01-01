// Turnier: Bots verschiedener Stufen auf der echten Karte, mit allem Drum und Dran.
// node modules/bots/test/turnier.mjs [duelle je paarung=80] [seed=1] [--ffa] [--stil]
// Duell: Zwei Bots starten an zufälligen Stellen, wer zuerst stirbt, hat verloren. Danach beginnt es an neuen Stellen von vorn.
// --ffa: Matches mit acht Bots, zwei je Stufe. --stil: Stile gegeneinander auf Stufe normal.
import { DIFFICULTIES } from '../skill.js';
import { STYLES } from '../names.js';
import { createArena, loadMap, navOf } from './arena.mjs';

const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), has = (k) => process.argv.includes('--' + k);
const N = Number(args[0] ?? 80), seed = Number(args[1] ?? 1), map = await loadMap(), nav = await navOf(map);
const LV = DIFFICULTIES.map((d) => d.id);

// Gibt [Siege A, Siege B, Dauer der Kämpfe, Kills je Waffe] zurück. Stürze ins Wasser zählen nicht.
export function duels(a, b, n, sd, styles) {
  let wa = 0, wb = 0, water = 0;
  const times = [], guns = [[0, 0, 0, 0, 0], [0, 0, 0, 0, 0]], per = 8;
  for (let k = 0; wa + wb < n && k < 400; k++) {
    // Alle paar Kämpfe neue Bots, damit Persönlichkeit und Stil gemischt sind
    const A = createArena({ map, seed: sd * 1000 + k, nav, levels: [a, b], styles }), [fa, fb] = A.fighters;
    let first = 0, done = 0;
    A.bus.on('hurt', (e) => { if (!first && e.from !== e.to) first = A.time; });
    A.bus.on('kill', (e) => {
      const lost = e.to === fa.id ? 0 : 1, by = e.from === (lost ? fa.id : fb.id);
      if (!by) { water++; } else { if (lost) wa++; else wb++; if (e.slot >= 0) guns[lost ? 0 : 1][e.slot]++; times.push(A.time - first); }
      done++; first = 0;
      A.again = A.time + 0.3;
    });
    while (done < per && A.time < 150 && wa + wb < n) {
      A.step();
      if (A.again && A.time > A.again) { A.again = 0; A.game.spawn(fa); A.game.spawn(fb); }
    }
  }
  times.sort((x, y) => x - y);
  return { wa, wb, water, fight: times[times.length >> 1] ?? NaN, guns };
}

if (process.argv[1]?.endsWith('turnier.mjs')) {
  const t0 = performance.now();
  if (has('stil')) {
    const rows = STYLES.map((s) => { const r = duels('normal', 'normal', N, seed, [s.id, 'allrounder']); return { stil: s.id, 'gegen allrounder': `${Math.round(100 * r.wa / (r.wa + r.wb))}%`, waffen: r.guns[0].join('/') }; });
    console.table(rows);
  } else if (has('ffa')) {
    const sum = Object.fromEntries(LV.map((l) => [l, { kills: 0, tode: 0, schuss: 0, treffer: 0, waffen: [0, 0, 0, 0, 0] }])), secs = Number(args[0] ?? 60);
    for (let k = 0; k < 6; k++) {
      const A = createArena({ map, seed: seed * 100 + k, nav, levels: [...LV, ...LV] });
      while (A.time < secs) A.step();
      for (const f of A.fighters) { const r = sum[f.level]; r.kills += f.kills; r.tode += f.deaths; r.schuss += f.stat.shots; r.treffer += f.stat.hits; f.stat.kills.forEach((v, i) => { r.waffen[i] += v; }); }
    }
    console.table(Object.fromEntries(Object.entries(sum).map(([l, r]) => [l, { kills: r.kills, tode: r.tode, 'K/T': (r.kills / r.tode).toFixed(2), treffer: `${Math.round(100 * r.treffer / r.schuss)}%`, 'Kills je Waffe': r.waffen.join('/') }])));
  } else {
    const rows = [];
    for (let i = 0; i < LV.length; i++) for (let j = i + 1; j < LV.length; j++) {
      const r = duels(LV[i], LV[j], N, seed);
      rows.push({ schwächer: LV[i], stärker: LV[j], 'schwächerer gewinnt': `${Math.round(100 * r.wa / (r.wa + r.wb))}%`, duelle: r.wa + r.wb, wasser: r.water, 'erster Treffer bis Kill': r.fight.toFixed(2), 'Waffen schwächer': r.guns[0].join('/'), 'Waffen stärker': r.guns[1].join('/') });
    }
    console.table(rows);
  }
  console.log(`${((performance.now() - t0) / 1000).toFixed(1)} s`);
}
