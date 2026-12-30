// Vorschaubilder einer Map, mit schnellem Licht:
//   node modules/maps/tools/look.mjs <map.js> <ausgabe.jpg> [ansichten] [breite] [hoehe] [spalten]
// ansichten: over | plan | plan:hoehe (Schnitt) | spawns | alle Kameras als JSON-Datei | eye:x,y,z,yawGrad,pitchGrad[,fov]  (mehrere mit + verbinden)
// Umgebung: RAYS=24 (Lichtqualität), BAKE=datei.js (fertiges Licht nehmen), MARKS=1 (Startpunkte, Platten, Checkpoints einblenden), SIZE= (Planausschnitt in m), CX/CZ = Planmitte
import { spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { serve } from '../../../tools/serve.mjs';
import { open } from '../../../tools/chrome.mjs';

const root = fileURLToPath(new URL('../../..', import.meta.url));
const [file, out, what = 'over+plan', w = '960', h = '540', cols = '2'] = process.argv.slice(2);
const src = resolve(file), id = basename(src, '.js');
mkdirSync(root + '.tmp', { recursive: true });
let bake = process.env.BAKE && resolve(process.env.BAKE);
if (!bake) {
  bake = `${root}.tmp/${id}-${process.pid}.bake.js`;
  const r = spawnSync(process.execPath, [fileURLToPath(new URL('./bake.mjs', import.meta.url)), src, bake], { env: { ...process.env, RAYS: process.env.RAYS ?? '24' }, encoding: 'utf8' });
  if (r.status) { console.error(r.stdout, r.stderr); process.exit(1); }
  console.log(r.stdout.trim());
}
const map = (await import(pathToFileURL(src).href)).buildMap();
const port = 20000 + (process.pid % 20000), srv = await serve(port, root);
const url = `http://localhost:${port}/modules/maps/tools/viewer.html?map=/${relative(root, src)}&bake=/${relative(root, bake)}&w=${w}&h=${h}`;
const { browser, page } = await open(url, { width: Number(w), height: Number(h), quiet: !process.env.LOUD });
await page.waitForFunction('window.ready', null, { timeout: 120000 });
const cx = Number(process.env.CX ?? (map.min[0] + map.max[0]) / 2), cz = Number(process.env.CZ ?? (map.min[2] + map.max[2]) / 2), cy = (map.min[1] + map.max[1]) / 2;
const R = Math.max(map.max[0] - map.min[0], map.max[2] - map.min[2]), marks = !!process.env.MARKS;
const views = [];
for (const k of what.split('+')) {
  if (k === 'over') for (const [a, n] of [[0.7, 'von Südost'], [2.3, 'von Nordost'], [3.9, 'von Nordwest'], [5.5, 'von Südwest']]) views.push({ name: `${map.name} ${n}`, eye: [cx + Math.sin(a) * R * 0.62, map.max[1] + R * 0.36, cz + Math.cos(a) * R * 0.62], look: [cx, cy * 0.5, cz], fov: 50, marks, far: true });
  else if (k.startsWith('plan')) { const cut = k.split(':')[1]; views.push({ name: `Plan${cut ? ' Schnitt y=' + cut : ''} (Norden oben, -z)`, plan: true, x: cx, z: cz, size: Number(process.env.SIZE ?? Math.max(map.max[2] - map.min[2], (map.max[0] - map.min[0]) * h / w) * 1.08), grid: R > 220 ? 20 : 10, cut: cut ? Number(cut) : undefined, marks: true }); }
  else if (k === 'spawns') map.spawns.forEach((s, i) => views.push({ name: `Start ${i} (${s.x}, ${s.y.toFixed(1)}, ${s.z})`, eye: [s.x, s.y + 1.62, s.z], yaw: s.yaw, pitch: 0, marks }));
  else if (k.startsWith('eye:')) { const [x, y, z, yaw = 0, pitch = 0, fov = 59] = k.slice(4).split(',').map(Number); views.push({ name: k, eye: [x, y, z], yaw: yaw * Math.PI / 180, pitch: pitch * Math.PI / 180, fov, marks }); }
  else if (k.startsWith('look:')) { const [x, y, z, a, b, c, fov = 65] = k.slice(5).split(',').map(Number); views.push({ name: k, eye: [x, y, z], look: [a, b, c], fov, marks }); }
  else if (existsSync(k)) views.push(...JSON.parse(readFileSync(k, 'utf8')));
}
const data = await page.evaluate(([v, c]) => window.sheet(v, c), [views, Math.min(Number(cols), views.length)]);
mkdirSync(dirname(resolve(out)), { recursive: true });
writeFileSync(resolve(out), Buffer.from(data.split(',')[1], 'base64'));
console.log(`${out}: ${views.length} Ansichten`, JSON.stringify(await page.evaluate('({count: info.count, tris: info.tris})')));
await browser.close(); srv.close(); process.exit(0);
