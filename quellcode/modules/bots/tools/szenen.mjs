// Sucht passende Szenen aus vielen Matches und gibt eine Liste für film.mjs aus.
//   node modules/bots/tools/szenen.mjs stufen=chillig,gottlos arten=laufen,nah,fern je=2 seed=1 matches=4 > /tmp/liste.json
//   node modules/bots/tools/film.mjs szenen=/tmp/liste.json aus=/tmp/film
// Andere Karte oder Spielart: bei beiden karte=freibad spielart=paket dazu
import { BOUNCE, SLIDE, SURF, SWING } from '../tricks.js';
import { BIT, LEVELS, openMap, createMatch, createTrace, levelsFor, M } from '../demo/match.js';

// Bedingung je Tick und Mindestdauer in Sekunden. Der Film beginnt kurz vor der Stelle.
const has = (c, i, b) => (c.bits[i] & b) !== 0, v = (c, i) => Math.hypot(c.vx[i], c.vz[i]);
export const ARTEN = {
  laufen: { test: (c, i) => has(c, i, BIT.alive) && !has(c, i, BIT.target) && !has(c, i, BIT.link), min: 1.6, vor: 0 },
  hoppen: { test: (c, i) => has(c, i, BIT.alive) && !has(c, i, BIT.target) && v(c, i) > 11, min: 1.4, vor: 0 },
  klettern: { test: (c, i) => has(c, i, BIT.mantle), min: 0.05, vor: 0.8 },
  // Tricks erst ab dem Absprung, sonst sind lauter abgebrochene Anläufe dabei
  slidesprung: { test: (c, i) => has(c, i, BIT.trick) && c.trick[i] === SLIDE && !has(c, i, BIT.ground), min: 0.25, vor: 0.5 },
  walljump: { test: (c, i) => has(c, i, BIT.trick) && c.trick[i] === BOUNCE && !has(c, i, BIT.ground), min: 0.35, vor: 0.5 },
  wallrun: { test: (c, i) => has(c, i, BIT.trick) && has(c, i, BIT.run), min: 0.15, vor: 0.7 },
  haken: { test: (c, i) => has(c, i, BIT.hook), min: 0.15, vor: 0.8 },
  nah: { test: (c, i) => has(c, i, BIT.see) && c.dist[i] < 9, min: 1, vor: 0.4 },
  mittel: { test: (c, i) => has(c, i, BIT.see) && c.dist[i] > 12 && c.dist[i] < 26, min: 1.4, vor: 0.3 },
  fern: { test: (c, i) => has(c, i, BIT.see) && c.dist[i] > 32, min: 1.2, vor: 0.3 },
  jagen: { test: (c, i, m) => has(c, i, BIT.alive) && (m === 'hunt' || m === 'push') && !has(c, i, BIT.see), min: 1.5, vor: 0.2 },
  nachladen: { test: (c, i) => has(c, i, BIT.reload) && has(c, i, BIT.target), min: 0.8, vor: 0.4 },
  deckung: { test: (c, i, m, mind) => has(c, i, BIT.alive) && (mind === 'lauert an der Ecke' || mind === 'wartet in Deckung'), min: 0.8, vor: 0.6 },
  schwach: { test: (c, i) => has(c, i, BIT.alive) && c.hp[i] < 35, min: 1.2, vor: 0.3 },
  respawn: { test: (c, i) => i > 0 && has(c, i, BIT.alive) && !has(c, i - 1, BIT.alive), min: 0, vor: 0.05 },
  jubeln: { test: (c, i, m, mind) => mind === 'jubelt' && has(c, i, BIT.alive), min: 0.5, vor: 0.7 },
  paket: { test: (c, i, m, mind) => has(c, i, BIT.alive) && mind === 'bringt das Paket weg', min: 1, vor: 1 }, // nur mit spielart=paket
  tod: { test: (c, i) => i > 0 && !has(c, i, BIT.alive) && has(c, i - 1, BIT.alive), min: 0, vor: 1.5 },
};

export async function findScenes({ stufen = LEVELS, arten = Object.keys(ARTEN), je = 1, seed = 1, matches = 4, sek = 45, bilder = 12, abstand = 0.15, karte, spielart } = {}) {
  const { map, world, nav } = await openMap(karte), out = [];
  for (const stufe of stufen) {
    const got = Object.fromEntries(arten.map((a) => [a, []]));
    for (let k = 0; k < matches; k++) {
      const m = createMatch({ map, world, nav, rules: spielart, seed: seed + k, levels: levelsFor(stufe, 8) }), T = createTrace(m, sek); T.run(sek);
      for (const c of T.tracks.values()) for (const a of arten) {
        const A = ARTEN[a]; let from = -1;
        for (let i = 0; i < T.n; i++) {
          if (A.test(c, i, T.modes[c.mode[i]], T.minds[c.mind[i]])) { if (from < 0) from = i; if ((i - from) * M.tick >= A.min) { const t = c.t[from] - A.vor; if (t > 1.5) got[a].push({ seed: seed + k, stufe, bot: c.id, zeit: Math.round(t * 100) / 100, bilder, abstand, titel: a }); while (i < T.n && A.test(c, i, T.modes[c.mode[i]])) i++; from = -1; } } else from = -1;
        }
      }
      m.dispose();
    }
    // gleichmäßig verteilt auswählen, damit nicht alles aus demselben Match kommt
    for (const a of arten) { const l = got[a]; for (let j = 0; j < Math.min(je, l.length); j++) { const s = l[Math.floor((j + 0.5) * l.length / je)]; out.push({ ...s, datei: `${a}-${stufe}-s${s.seed}-${s.bot}-${String(s.zeit).replace('.', '_')}` }); } }
  }
  return out;
}

if (process.argv[1]?.endsWith('szenen.mjs')) {
  const q = Object.fromEntries(process.argv.slice(2).map((a) => a.split('='))), l = (k) => q[k]?.split(',');
  const o = { karte: q.karte, spielart: q.spielart }; for (const k of ['je', 'seed', 'matches', 'sek', 'bilder', 'abstand']) if (q[k]) o[k] = Number(q[k]);
  console.log(JSON.stringify(await findScenes({ ...o, ...(q.stufen && { stufen: l('stufen') }), ...(q.arten && { arten: l('arten') }) }), null, 1));
}
