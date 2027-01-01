// Packt echte Aufnahmen für die Rezepte: tools/tape/<liste>.mjs -> sound/data/<liste>.js, dazu die Herkunft in sound/AUFNAHMEN.md
//   node modules/weapons/tools/tape.mjs <liste>            packen (die Aufnahmen liegen in QUELLEN, sonst quellen/wav im aktuellen Ordner)
//   node modules/weapons/tools/tape.mjs <liste> --hoeren   dazu Original und Gepacktes als WAV nach /tmp/tape/<liste>/
//   node modules/weapons/tools/tape.mjs --herkunft         nur sound/AUFNAHMEN.md neu schreiben
// Eintrag: name: ['pack/datei', von s, bis s, { hz = 32000, hp, lp, fade = 0.01, ch: 'mono' | 'l' | 'r' | 'stereo', gain }]
//   hz = Abtastrate im Paket: 22050 dumpf, 32000 normal, 44100 für helle Klicks. 1 s kostet hz * 0,667 Byte (32000 Hz: 21 kB, stereo doppelt).
import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { STEP, MOVE, SCALE, unpack } from '../sound/tape.js';
import { wav } from './wav.mjs';

const here = (f) => fileURLToPath(new URL(f, import.meta.url)), ROOT = process.env.QUELLEN ?? 'quellen/wav';

// Kodieren mit Vorausschau: Statt je Wert den nächsten Schritt zu nehmen, laufen die besten Wege nebeneinander her
export function encode(x, width = 12) {
  const W = width * 4, n = x.length, S = () => ({ k: new Int32Array(W), h: new Float64Array(W * 4), w: new Float64Array(W * 4), e: new Float64Array(W) });
  let A = S(), B = S(), ways = 1; A.k[0] = 20; A.w[0] = 1;
  const from = new Uint8Array(n * width), code = new Uint8Array(n * width), sel = new Int32Array(width), key = new Float64Array(W);
  for (let i = 0; i < n; i++) {
    const t = x[i] * SCALE; let m = 0;
    const src = [], cod = [];
    for (let a = 0; a < ways; a++) {
      const h = a * 4, g = A.w[h] * A.h[h] + A.w[h + 1] * A.h[h + 1] + A.w[h + 2] * A.h[h + 2] + A.w[h + 3] * A.h[h + 3], d = t - g, sign = d < 0 ? 8 : 0, st = STEP[A.k[a]];
      const c = Math.min(7, Math.max(0, Math.round(Math.abs(d) / st * 4 - 0.5)));
      for (const q of [c | sign, c < 7 ? c + 1 | sign : -1, c > 0 ? c - 1 | sign : sign ^ 8]) {
        if (q < 0) continue;
        const dd = st * ((q & 7) + 0.5) / 4 * (q & 8 ? -1 : 1), y = Math.max(-32768, Math.min(32767, g + dd)), mu = 0.02 * Math.max(-1, Math.min(1, dd / 200)), o = m * 4, e = t - y;
        for (let j = 0; j < 4; j++) B.w[o + j] = A.w[h + j] + mu * Math.sign(A.h[h + j]);
        B.h[o + 3] = A.h[h + 2]; B.h[o + 2] = A.h[h + 1]; B.h[o + 1] = A.h[h]; B.h[o] = y;
        B.k[m] = Math.max(0, Math.min(88, A.k[a] + MOVE[q & 7])); B.e[m] = A.e[a] + e * e; key[m] = B.k[m] * 1e6 + Math.round(y); src[m] = a; cod[m] = q; m++;
      }
    }
    // die besten Wege behalten, gleiche Zustände nur einmal
    let kept = 0;
    const used = new Uint8Array(m);
    while (kept < width) {
      let best = -1; for (let j = 0; j < m; j++) if (!used[j] && (best < 0 || B.e[j] < B.e[best])) best = j;
      if (best < 0) break;
      used[best] = 1; let twin = false; for (let j = 0; j < kept; j++) if (key[sel[j]] === key[best]) { twin = true; break; }
      if (twin) continue;
      sel[kept] = best; from[i * width + kept] = src[best]; code[i * width + kept] = cod[best]; kept++;
    }
    for (let j = 0; j < kept; j++) { const s = sel[j]; A.k[j] = B.k[s]; A.e[j] = B.e[s] - B.e[sel[0]]; for (let q = 0; q < 4; q++) { A.h[j * 4 + q] = B.h[s * 4 + q]; A.w[j * 4 + q] = B.w[s * 4 + q]; } }
    ways = kept;
  }
  const out = new Uint8Array(Math.ceil(n / 2));
  for (let i = n - 1, b = 0; i >= 0; i--) { out[i >> 1] |= code[i * width + b] << (i & 1 ? 4 : 0); b = from[i * width + b]; }
  return out;
}

function load(file, from, to, { hz = 32000, hp = 0, lp = 0, ch = 'mono' }) {
  const f = `${ROOT}/${file}.wav`;
  if (!existsSync(f)) throw new Error(`Aufnahme fehlt: ${f}`);
  const pan = { mono: [], l: ['pan=mono|c0=c0'], r: ['pan=mono|c0=c1'], stereo: [] }[ch], n = ch === 'stereo' ? 2 : 1;
  const af = [`atrim=${from}:${to}`, 'asetpts=PTS-STARTPTS', ...pan, ...(hp ? [`highpass=f=${hp}`] : []), ...(lp ? [`lowpass=f=${lp}`] : [])].join(',');
  const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-af', af, '-ac', String(n), '-ar', String(hz), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 });
  const x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), m = x.length / n;
  return Array.from({ length: n }, (_, c) => Float32Array.from({ length: m }, (_, i) => x[i * n + c]));
}
// Welche Aufnahme in welchem Paket steckt und woher sie kommt. Was HERKUNFT.json nicht kennt, behält seine alte Zeile.
function credits() {
  const dir = here('../sound/data/'), md = here('../sound/AUFNAHMEN.md'), src = `${ROOT}/../HERKUNFT.json`, from = existsSync(src) ? JSON.parse(readFileSync(src, 'utf8')) : {}, old = {}, use = {};
  for (const [, f, w] of (existsSync(md) ? readFileSync(md, 'utf8') : '').matchAll(/^- `(.+?)` \(.*?\): (.+)$/gm)) old[f] = w;
  for (const f of readdirSync(dir).filter((n) => n.endsWith('.js')).sort()) for (const [, file] of readFileSync(dir + f, 'utf8').matchAll(/\], \/\/ (.+)$/gm)) (use[file] ??= new Set()).add(f.slice(0, -3));
  writeFileSync(md, `# Echte Aufnahmen im Spiel\n\nAlle Geräusche sind CC0 (gemeinfrei), eine Nennung ist nicht nötig, steht hier aber trotzdem: Danke. Geschnitten und gepackt mit \`tools/tape.mjs\` nach den Listen in \`tools/tape/\`.\n\nZwei Besonderheiten: Was mit \`stimme/\` anfängt, spricht SVOX Pico (Apache-2.0), genau wie der Hafen-Ansager. Was mit \`esc50/\` anfängt, sind Aufnahmen von freesound.org, geholt über den Datensatz ESC-50. Der steht als Sammlung unter CC BY-NC, seine Datei LICENSE nennt aber die Lizenz jeder einzelnen Aufnahme, und benutzt sind nur solche mit CC0.\n\n${Object.keys(use).sort().map((f) => `- \`${f}\` (${[...use[f]].join(', ')}): ${from[f] ?? old[f] ?? 'unbekannt'}`).join('\n')}\n`);
  return Object.keys(use).length;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  if (process.argv[2] === '--herkunft') { console.log(credits(), 'Aufnahmen in sound/AUFNAHMEN.md'); process.exit(0); }
  const [list, ...flags] = process.argv.slice(2), hear = flags.includes('--hoeren'), dir = `/tmp/tape/${list}`;
  if (!list) { console.log('node modules/weapons/tools/tape.mjs <liste> [--hoeren]'); process.exit(1); }
  const items = (await import(pathToFileURL(here(`./tape/${list}.mjs`)))).default, rows = [];
  if (hear) mkdirSync(dir, { recursive: true });
  let bytes = 0, sec = 0;
  for (const [name, [file, from, to, o = {}]] of Object.entries(items)) {
    const hz = o.hz ?? 32000, ch = load(file, from, to, o);
    let top = 0; for (const c of ch) for (const v of c) top = Math.max(top, Math.abs(v));
    const n = ch[0].length, f = Math.min(n, Math.round((o.fade ?? 0.01) * hz)); // alle Kanäle gleich laut machen, sonst kippt das Stereobild
    for (const c of ch) { for (let i = 0; i < n; i++) c[i] *= 0.98 / (top || 1); for (let i = 0; i < f; i++) c[n - 1 - i] *= i / f; }
    const code = ch.map((c) => Buffer.from(encode(c)).toString('base64')), back = code.map((c) => unpack(c, n));
    let s = 0, e = 0; ch.forEach((c, k) => c.forEach((v, i) => { s += v * v; e += (v - back[k][i]) ** 2; }));
    const size = code.reduce((a, c) => a + c.length, 0); bytes += size; sec += n / hz;
    rows.push(`  ${/^[\w$]+$/.test(name) ? name : JSON.stringify(name)}: [${hz}, ${n}, ${code.map((c) => JSON.stringify(c)).join(', ')}], // ${file}`);
    console.log(name.padEnd(14), file.padEnd(44), `${(n / hz).toFixed(2)} s`, `${hz} Hz${ch.length > 1 ? ' stereo' : ''}`.padEnd(16), `${(size / 1000).toFixed(1)} kB`.padStart(9), ` Rauschabstand ${(10 * Math.log10(s / (e || 1e-12))).toFixed(0)} dB`);
    if (hear) { writeFileSync(`${dir}/${name}-original.wav`, wav(ch, hz)); writeFileSync(`${dir}/${name}-gepackt.wav`, wav(back, hz)); }
  }
  writeFileSync(here(`../sound/data/${list}.js`), `// Erzeugt von tools/tape.mjs aus tools/tape/${list}.mjs, nicht von Hand ändern. Alle Aufnahmen sind CC0, Herkunft in ../AUFNAHMEN.md\n// Name: [Hz, Anzahl Werte, 4-Bit-ADPCM als base64 (bei Stereo zwei)]\nexport const TAPES = {\n${rows.join('\n')}\n};\n`);
  credits();
  console.log(`${rows.length} Aufnahmen, ${sec.toFixed(1)} s, ${(bytes / 1000).toFixed(0)} kB -> sound/data/${list}.js`);
}
