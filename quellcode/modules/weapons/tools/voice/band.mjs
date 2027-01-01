// Nimmt eine echte Runde aus dem Spiel auf (Chrome, ein Bot in deiner Haut): node modules/weapons/tools/voice/band.mjs <datei.json> [Können] [Sekunden] [Gegner] [Spielart] [Karte]
// Mitgeschrieben wird nur, was der Ansager sieht. regie.mjs <datei.json> spielt es ihm ohne Browser beliebig oft wieder vor.
import { writeFileSync } from 'node:fs';
import { start } from '../../../../tools/play.mjs';
import { autoplay } from '../../../../tools/autoplay.mjs';

const [file, level = 'schwitzer', secs = 300, bots = 7, rules = 'ffa', map = 'kranplatz'] = process.argv.slice(2), g = await start();
try {
  await g.ev(() => {
    const H = HOPS, log = globalThis.band = [], short = (x) => (typeof x === 'number' ? Math.round(x * 100) / 100 : x);
    const snap = () => ({ left: H.G.match.left, scene: H.show ? (H.mode === 'end' ? 'ende' : 'wiederholung') : H.me ? 'spiel' : 'menu', all: H.G.fighters.map((f) => [f.id, f.score, f.kills, f.deaths, f.yaw, f.s.x, f.s.z, f.s.vx, f.s.vz].map(short)) });
    let t = 0, n = 0;
    H.bus.on('*', (e, type) => { if (/^(match|kill|splash|course|parcel|ladder|radar|flow|bird|ui)$/.test(type) && e.what !== 'tick') log.push([t, type, JSON.parse(JSON.stringify(e)), snap()]); });
    globalThis.tick = (dt) => { H.advance(dt); t += dt; if (++n % 6 === 0) log.push([t, '', null, snap()]); };
  });
  await autoplay(g, { bots: +bots, level, opts: { rules, map } });
  await g.ev((s) => { HOPS.G.match.left = Math.min(s, HOPS.G.match.left); }, +secs);
  for (let s = 0; s < +secs + 12; s += 5) await g.ev(() => { HOPS.blind = true; for (let i = 0; i < 300; i++) tick(1 / 60); HOPS.blind = false; });
  const band = await g.ev(() => band);
  writeFileSync(file, JSON.stringify(band));
  console.log(`${file}: ${band.at(-1)[0].toFixed(0)} s, ${band.filter((l) => l[1] === 'kill').length} Kills, am Ende ${band.at(-1)[3].scene}, Fehler ${g.errors.length}`, g.errors.slice(0, 3));
} finally { await g.end(); }
