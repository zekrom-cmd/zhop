// Spielt den ganzen Lauf eines Parcours im echten Spiel nach: Der Löser rechnet die Eingaben aus, das Spiel bekommt sie Tick für Tick.
// So ist bewiesen, dass Uhr, Checkpoints und Ziel im Spiel funktionieren, und es gibt echte Spielbilder von unterwegs.
// Laufen Spiel und Löser auseinander (über 2 cm), wird der Spieler nachgeführt und gezählt. 0 Mal ist das Ziel: Dann rechnet das Spiel genau wie der Löser.
//   node modules/maps/tools/ingame-lauf.mjs <map-id> <ausgabe.jpg> [normal|pro] [--bilder=11] [--gross] [--zeiten=3.2,8.5]
// easy geht hier nicht: dort bremst der Löser Air-Strafes künstlich ab, das lässt sich nicht nachspielen.
// --gross: Bilder in 1920x1080 und zusätzlich einzeln neben der Übersicht (<ausgabe>-1.jpg ...)
import { writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadMap, play, solve } from './sim.mjs';
import { start } from '../../../tools/play.mjs';

const argv = process.argv.slice(2), val = (n) => argv.find((a) => a.startsWith(`--${n}=`))?.split('=')[1], [id, out, skill = 'normal'] = argv.filter((a) => !a.startsWith('--')), t0 = Date.now();
const file = fileURLToPath(new URL(`../${id}.js`, import.meta.url)), { map, W } = await loadMap(file), { run } = await import(pathToFileURL(file).href);
const C = map.course, zones = [C.start, ...C.checkpoints, C.finish], big = argv.includes('--gross');
const inside = (s, z) => Math.hypot(s.x - z.x, s.z - z.z) < z.r && s.y > z.y - 0.7 && s.y < z.y + (z.h ?? 3);

// Eingaben ausrechnen, wie in course.mjs
const ticks = []; let from = null, first = null;
for (let i = 0; i + 1 < zones.length; i++) {
  const a = zones[i], b = zones[i + 1], q = skill === 'pro' && run[i].pro ? { ...run[i], ...run[i].pro } : run[i];
  const r = solve(W, { ...map, killY: a.low ?? map.killY }, { tmax: 24, drop: 60, ...q, from: [a.x, a.y + 0.02, a.z], yaw: a.yaw, to: [b.x, b.y + 0.4, b.z], r: b.r, land: false, skill, hit: (s) => inside(s, b) }, from ? { skill, state: from.s, yaw: from.yaw } : { skill });
  if (!r.ok) { console.error(`Löser scheitert in Abschnitt ${i + 1}`); process.exit(1); }
  first ??= { ...r.start.s }; let st = r.start;
  for (const act of r.acts) st = play(st, act, r.block, W, map, (s, inp, yaw) => ticks.push({ f: inp.f, r: inp.r, yaw: inp.yaw, look: yaw, pitch: inp.pitch, jump: inp.jump, jumpTap: inp.jumpTap, slide: inp.slide, hook: inp.hook, hookTap: inp.hookTap, s: JSON.parse(JSON.stringify({ ...s, brush: null })) }));
  from = r.final;
}
const total = ticks.length / 128, n = Number(val('bilder') ?? 11), times = val('zeiten')?.split(',').map(Number) ?? Array.from({ length: n }, (_, i) => (i + 0.4) * total / n);

const g = await start({ width: big ? 1920 : 960, height: big ? 1080 : 540, query: `&map=${id}` });
await g.ev((id) => { HOPS.settings && (HOPS.settings.map = id); }, id);
await g.play({ bots: 0, map: id });
await g.ev(([ticks, first]) => {
  const H = HOPS, take = H.input.take, D = globalThis.LAUF = { i: 0, log: [], off: 0, sync: 0 };
  Object.assign(H.me.s, first); let blick = null;
  H.bus.on('course', (d) => D.log.push([d.what, d.time]));
  H.input.take = (slot) => {
    const t = ticks[D.i], inp = take(slot); if (!t) return Object.assign(inp, { f: 0, r: 0, jump: false, jumpTap: false, slide: false, hook: false });
    if (D.i) { const p = ticks[D.i - 1].s, e = Math.hypot(H.me.s.x - p.x, H.me.s.y - p.y, H.me.s.z - p.z); D.off = Math.max(D.off, e); if (e > 0.02) { D.sync++; D.bei ??= [D.i / 128, p.x, p.y, p.z]; Object.assign(H.me.s, p, { brush: H.me.s.brush }); } }
    D.i++; blick = t.yaw; H.input.yaw = t.yaw; H.input.pitch = t.pitch;
    return Object.assign(inp, { f: t.f, r: t.r, yaw: t.yaw, pitch: t.pitch, jump: t.jump, jumpTap: t.jumpTap, slide: t.slide, hook: t.hook, hookTap: t.hookTap, reload: false, fire: false, fireTap: false });
  };
}, [ticks, first]);
const files = []; let done = 0;
for (const t of [...times, total + 1.2]) {
  const k = Math.round(t * 128) - done; done += k;
  await g.ev((k) => { HOPS.blind = true; for (let i = 0; i < k; i++) HOPS.advance(1 / 128); HOPS.blind = false; }, k);
  const f = `/tmp/lauf-${id}-${files.length}.png`; await g.ev(() => { HOPS.stage.frame = 0; HOPS.advance(0); }); await g.page.screenshot({ path: f }); files.push([f, `${t.toFixed(1)} s`]);
}
const res = await g.ev(() => ({ log: LAUF.log, i: LAUF.i, off: LAUF.off, bei: LAUF.bei, sync: LAUF.sync, best: HOPS.G.courseBest, calls: HOPS.stage.renderer.info.render.calls, tris: HOPS.stage.renderer.info.render.triangles }));
const errs = [...new Set(g.errors.filter((e) => !/404|nicht geladen|ReadPixels|GPU stall/.test(e)).map((e) => e.slice(0, 300)))];
await g.end();
writeFileSync('/tmp/lauf-list.json', JSON.stringify(files));
execFileSync('python3', ['-c', `import json,sys
from PIL import Image, ImageDraw
L=json.load(open('/tmp/lauf-list.json')); n=len(L); c=3
o=Image.new('RGB',(960*c,540*((n+c-1)//c)))
for i,(f,t) in enumerate(L):
  im=Image.open(f).convert('RGB')
  if ${big ? 'True' : 'False'}: im.save(sys.argv[1].replace('.jpg','-%d.jpg'%(i+1)),quality=90)
  im=im.resize((960,540),Image.LANCZOS); d=ImageDraw.Draw(im); d.rectangle((0,520,90,540),fill=(0,0,0)); d.text((6,524),t,fill=(255,255,255)); o.paste(im,((i%c)*960,(i//c)*540))
o.save(sys.argv[1],quality=85)`, out]);
const end = res.log.find((e) => e[0] === 'finish'), falls = res.log.filter((e) => e[0] === 'fall').length;
console.log(`${out}: ${files.length} Bilder, ${res.calls} Aufrufe, ${Math.round(res.tris / 1000)}k Dreiecke, Fehler: ${errs.join(' | ') || 'keine'} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
console.log(end ? `ok   im Spiel vom Start ins Ziel in ${end[1].toFixed(2)} s, Checkpoints bei ${res.log.filter((e) => e[0] === 'checkpoint').map((e) => e[1].toFixed(1)).join(', ')} s, Stürze ${falls}, größte Abweichung vom Löser ${res.off.toFixed(3)} m, ${res.sync} Mal nachgeführt${res.bei ? `, zuerst bei ${res.bei.map((v) => v.toFixed(1)).join(', ')}` : ''}` : `FEHL im Spiel nicht im Ziel angekommen: ${res.log.map((e) => `${e[0]} ${e[1].toFixed(1)}`).join(', ')}, Abweichung ${res.off.toFixed(2)} m, zuerst bei ${res.bei?.map((v) => v.toFixed(2))}`);
process.exit(end ? 0 : 1);
