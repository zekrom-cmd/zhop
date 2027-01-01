// Rechnet das Wegenetz einer Karte vor, damit es im Spiel und auf dem Server sofort da ist: Netz bauen, normale Kanten mit echter Physik
// und echten Bots prüfen, Tricks suchen (tools/search.mjs), alles klein verpacken. Verteilt sich auf alle Kerne.
// node modules/bots/tools/bake.mjs [karte.js] [ausgabe.nav.js] [--alle] [--schnell] [--kerne 4]
// Ohne Angaben: js/map.js -> modules/bots/baked/<id>.nav.js. --alle: dazu jede FFA-Karte aus modules/maps/index.js.
// Nach Kartenänderungen neu laufen lassen. Bis dahin baut das Spiel das Netz selbst (langsamer) und übernimmt die Tricks, die noch passen.
// --schnell: ohne Tricksuche und ohne echte Bots, ein paar Sekunden.
import { existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { loadNav, KIND, TRICK } from '../nav.js';
import { BLAST, BOUNCE, RIDE, SLIDE, STYLE, SURF, SWING } from '../tricks.js';
import { Crew, Harvest, allTimes } from './search.mjs';

const load = async (src) => (await import(pathToFileURL(src).href)).buildMap();
const log = (t) => console.log(`  ${t}`);

// Helfer, einer je Kern. Wer fertig ist, holt sich das nächste Stück, dadurch bleibt am Ende keiner lange allein übrig.
class Pool {
  constructor(n, src) {
    this.jobs = []; this.cpu = {}; // Rechenzeit je Auftrag in Sekunden
    this.crew = Array.from({ length: n }, () => {
      const w = new Worker(new URL(import.meta.url), { workerData: { src } });
      w.mine = []; // Aufträge nur für diesen Helfer
      w.on('message', ([r, ms]) => { const j = w.job; w.job = null; this.cpu[j.msg.job] = (this.cpu[j.msg.job] ?? 0) + ms / 1000; j.ok(r); this.feed(w); });
      w.on('error', (e) => { this.broken = e; for (const j of [w.job, ...w.mine, ...this.jobs]) j?.no(e); });
      return w;
    });
  }
  feed(w) { if (!w.job && (w.job = w.mine.shift() ?? this.jobs.shift() ?? null)) w.postMessage(w.job.msg); }
  put(msg, to = null) {
    return new Promise((ok, no) => {
      if (this.broken) return no(this.broken);
      (to ? to.mine : this.jobs).push({ msg, ok, no });
      for (const w of to ? [to] : this.crew) this.feed(w);
    });
  }
  async map(job, list, size, arg) {
    const parts = [];
    for (let i = 0; i < list.length; i += size) parts.push(this.put({ job, list: list.slice(i, i + size), arg }));
    return (await Promise.all(parts)).flatMap((r) => r ?? []);
  }
  all(job, arg) { return Promise.all(this.crew.map((w) => this.put({ job, arg }, w))); }
  close() { return Promise.all(this.crew.map((w) => w.terminate())); }
}

if (!isMainThread) {
  const crew = new Crew(await load(workerData.src)), cpu = () => { const u = process.threadCpuUsage?.(); return u ? (u.user + u.system) / 1000 : performance.now(); };
  parentPort.on('message', ({ job, list, arg }) => { const t = cpu(), r = list ? crew[job](list, arg) : crew[job](arg); parentPort.postMessage([r, cpu() - t]); });
} else {
  const root = fileURLToPath(new URL('../../../', import.meta.url)), at = process.argv.indexOf('--kerne'), cores = at > 0 ? Number(process.argv.splice(at, 2)[1]) : availableParallelism();
  const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), quick = process.argv.includes('--schnell');
  const list = [resolve(args[0] ?? `${root}js/map.js`)], more = `${root}modules/maps/index.js`;
  if (process.argv.includes('--alle') && existsSync(more)) for (const m of (await import(pathToFileURL(more).href)).MAPS) if ((m.mode ?? 'ffa') === 'ffa') list.push(`${root}modules/maps/${m.id}.js`);
  for (const src of list) await bake(root, src, args[1], quick, cores);
}

async function bake(root, src, dest, quick, cores) {
  const map = await load(src), out = resolve(dest ?? `${root}modules/bots/baked/${map.id}.nav.js`), t0 = performance.now(), pool = new Pool(cores, src);
  const crew = new Crew(map), { nav, world } = crew, H = new Harvest(crew, pool, log), N = nav.nodes.length, weeded = await H.weed(!quick);
  console.log(`${map.name}: ${nav.n} Zellen, ${N} Knoten. Mit echter Physik geprüft und verworfen: Sprünge ${weeded.jump[1]}/${weeded.jump[0]}, Hochziehen ${weeded.climb[1]}/${weeded.climb[0]}`);
  const found = [], pair = new Set();
  const add = async (list) => {
    const l = [];
    for (const { gain, use, ok, gate, ...e } of list) { const k = `${e.a},${e.b},${e.style}`; if (!pair.has(k)) { pair.add(k); l.push(e); } }
    crew.tricks(l); found.push(...l); await pool.all('tricks', l);
  };
  let base = null;
  if (!quick) {
    base = await H.times();
    const hang = await H.explore('hooks'), walls = await H.explore('walls'), lone = { lone: true, rounds: 3 };
    const surf = walls.filter((e) => e.style === RIDE); // Surfen: die schnellsten Wege, dazu lange Ritte, die sonst gegen kurze Abkürzungen verlieren
    // Alles auf einmal anstoßen: Während eine Auslese auf ihr Ergebnis wartet, rechnen die Helfer für die anderen
    const [ropes, ...tricks] = await Promise.all([H.ropes(),
      H.pick(walls, BOUNCE, 240), H.pick(walls, SURF, 200), H.pick(walls, SLIDE, 100), H.rides(surf), H.pick(surf, RIDE, 50), ...[BOUNCE, SURF, SLIDE].map((s) => H.pick(walls, s, 12, { ...lone, batch: 60 })),
      H.pick(hang, SWING, 240), H.up(hang), H.pick(hang, SWING, 30, { ...lone, batch: 100 })]);
    nav.ropes = ropes;
    await add(tricks.flat());
    // Raketensprünge kosten Leben. Gesucht wird deshalb zuletzt, nur was auch mit allen anderen Tricks noch Zeit spart.
    await H.times();
    const rockets = await H.explore('rockets');
    await add([...await H.up(rockets), ...await H.pick(rockets, BLAST, 60)]);
  }
  await pool.close();
  log(`Rechenzeit in Sekunden, alle Kerne zusammen: ${Object.entries(pool.cpu).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`);

  const file = nav.save();
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, `// Vorberechnetes Wegenetz für „${map.name}“. Nicht von Hand ändern, sondern neu erzeugen:
// node modules/bots/tools/bake.mjs ${relative(root, src)} ${relative(root, out)}
export default { v: ${file.v}, id: ${JSON.stringify(file.id)}, hash: ${file.hash}, size: ${file.size}, data: '${file.data}' };
`);
  // Verzeichnis aller Netze, Schlüssel ist map.id. Wer eine Karte lädt, kann das passende Netz gleich mitladen.
  const dir = `${root}modules/bots/baked/`;
  if (dirname(out) + '/' === dir) {
    const ids = readdirSync(dir).filter((n) => n.endsWith('.nav.js')).map((n) => n.slice(0, -7)).sort();
    writeFileSync(`${dir}index.js`, `// Vorberechnete Wegenetze, Schlüssel ist map.id. Schreibt tools/bake.mjs.\nexport const NAVS = {\n${ids.map((id) => `  ${JSON.stringify(id)}: () => import('./${id}.nav.js'),\n`).join('')}};\n`);
  }

  const t2 = performance.now(), back = loadNav(map, world, file), t3 = performance.now(), n = {}, by = STYLE.map(() => []);
  for (const l of back.edges) for (const e of l) { n[KIND[e.kind]] = (n[KIND[e.kind]] ?? 0) + 1; if (e.kind === TRICK) by[e.style].push(e); }
  console.log(`Kanten ${JSON.stringify(n)}`);
  by.forEach((l, i) => l.length && console.log(`  ${STYLE[i]}: ${l.length}, Erfolg im Schnitt ${(l.reduce((a, e) => a + e.odds, 0) / l.length * 100).toFixed(0)} %`));
  if (found.length) {
    const D = allTimes(back), lone = back.nodes.length - back.home.length;
    let a = 0, b = 0, m = 0;
    for (let i = 0; i < N * N; i++) if (base[i] < Infinity) { a += base[i]; b += D[i]; m++; }
    console.log(`Schnellster Weg im Schnitt ${(a / m).toFixed(2)} s, mit Tricks ${(b / m).toFixed(2)} s. Plätze nur mit Tricks: ${back.peaks.length} von ${lone}`);
  }
  console.log(`fertig in ${((t2 - t0) / 1000).toFixed(0)} s, Datei ${(file.data.length / 1024).toFixed(0)} KB, geladen in ${(t3 - t2).toFixed(1)} ms -> ${relative(process.cwd(), out)}`);
}
