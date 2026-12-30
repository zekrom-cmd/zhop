// Eine einzelne Route ablaufen und anschauen:
//   node modules/maps/tools/route.mjs <map.js> "<Name der Route>" [easy|normal|pro] [bild.jpg]
// Gibt den Weg in Stichpunkten aus. Mit Bild: Blick des Spielers alle paar Meter plus Plan mit eingezeichnetem Weg.
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { loadMap, solve, trace } from './sim.mjs';
import { film } from './film.mjs';

const [file, name, skill, out] = process.argv.slice(2);
const { map, W } = await loadMap(file), routes = (await import(pathToFileURL(resolve(file)).href)).routes ?? [];
const r = routes.find((x) => x.name === name) ?? routes.find((x) => x.name.includes(name));
if (!r) { console.error('Route nicht gefunden. Es gibt: ' + routes.map((x) => x.name).join(' | ')); process.exit(1); }
const t0 = performance.now(), sol = solve(W, map, r, skill ? { skill } : {}), path = trace(W, map, sol, 4);
console.log(`${r.name} [${skill ?? r.skill ?? 'normal'}]: ${sol.ok ? `geschafft in ${sol.time.toFixed(2)} s, Ankunft mit ${sol.speed.toFixed(1)} m/s` : `NICHT geschafft, kommt bis (${sol.end}), noch ${sol.closest.toFixed(1)} m, nächster Wegpunkt ${sol.wp}`}  (${Math.round(performance.now() - t0)} ms)`);
let last = -1;
for (const p of path) if (p[0] - last >= 0.2) { last = p[0]; console.log(`  ${p[0].toFixed(1)} s  (${p[1].toFixed(1)}, ${p[2].toFixed(1)}, ${p[3].toFixed(1)})  ${p[5].toFixed(1)} m/s  ${p[6]}`); }
if (out) console.log(film(file, path, out));
