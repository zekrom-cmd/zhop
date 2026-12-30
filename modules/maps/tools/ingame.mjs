// Bilder aus dem echten Spiel: Menü, ein Bot spielt in deiner Haut, Siegerehrung (bei Parcours: Start und Laufbild).
//   node modules/maps/tools/ingame.mjs <map-id> <ausgabe.jpg> [sekunden]
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { start } from '../../../tools/play.mjs';
import { autoplay } from '../../../tools/autoplay.mjs';

const [id, out, sec = '20'] = process.argv.slice(2), t0 = Date.now();
const g = await start({ width: 960, height: 540, query: `&map=${id}` });
const files = [], shot = async (n) => { const f = `/tmp/ingame-${id}-${files.length}.png`; await g.shot(f); files.push([f, n]); };
await g.ev((id) => { HOPS.settings && (HOPS.settings.map = id); }, id);
await autoplay(g, { bots: 7, opts: { map: id } });
if (await g.ev(() => HOPS.map.id) !== id) { console.error('Map nicht geladen:', await g.ev(() => HOPS.map.id)); process.exit(1); }
const parkour = await g.ev(() => HOPS.map.mode === 'parkour');
await g.run(0.3); await shot('Start');
for (let i = 0; i < 6; i++) { await g.run(Number(sec) / 6); await shot(`nach ${((i + 1) * sec / 6).toFixed(0)} s`); }
if (!parkour) {
  await g.ev(() => { HOPS.G.match.left = 0.3; }); await g.run(1.5);
  await g.ev(() => { for (let i = 0; i < 700 && HOPS.mode === 'replay'; i++) HOPS.advance(0.04); }); await g.run(1.6); await shot('Siegerehrung');
}
const st = await g.ev(() => ({ calls: HOPS.stage.renderer.info.render.calls, tris: HOPS.stage.renderer.info.render.triangles }));
const errs = [...new Set(g.errors.filter((e) => !/404|nicht geladen|ReadPixels|GPU stall/.test(e)).map((e) => e.slice(0, 300)))];
await g.end();
writeFileSync('/tmp/ingame-list.json', JSON.stringify(files));
execFileSync('python3', ['-c', `import json,sys
from PIL import Image, ImageDraw
L=json.load(open('/tmp/ingame-list.json')); n=len(L)
o=Image.new('RGB',(1920,540*((n+1)//2)))
for i,(f,t) in enumerate(L):
  im=Image.open(f).convert('RGB'); d=ImageDraw.Draw(im); d.rectangle((0,518,170,540),fill=(0,0,0)); d.text((6,522),t,fill=(255,255,255)); o.paste(im,((i%2)*960,(i//2)*540))
o.save(sys.argv[1],quality=85)`, out]);
console.log(`${out}: ${files.length} Bilder, ${st.calls} Aufrufe, ${Math.round(st.tris / 1000)}k Dreiecke, Fehler: ${errs.join(' | ') || 'keine'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(0);
