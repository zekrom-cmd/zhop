// Schnelle Abnahme des ganzen Spiels, nach jedem Einbau laufen lassen: node tools/check.mjs [karte]
// Startet das Spiel in Chrome, spielt mit allen Waffen, bis zum Rundenende und noch mal, misst Zeit und Draw Calls.
// Bilder landen als /tmp/check-*.png, eine Übersicht als /tmp/check.png (braucht python3 mit Pillow).
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { start } from './play.mjs';
import { autoplay } from './autoplay.mjs';

const map = process.argv[2], t0 = Date.now(), OUT = process.env.OUT ?? '/tmp/check'; // OUT = anderer Ablageort, wenn mehrere gleichzeitig prüfen
const g = await start({ width: 640, height: 360, query: map ? `&map=${map}` : '' });
let bad = 0, n = 0;
const ok = (name, cond, info = '') => { console.log(`${cond ? 'ok  ' : 'FAIL'} ${name}  ${info}`); if (!cond) bad++; };
const shot = () => g.shot(`${OUT}-${n++}.png`);
const key = (code, type = 'keydown') => g.ev(([c, t]) => dispatchEvent(new KeyboardEvent(t, { code: c })), [code, type]);

const missing = g.errors.filter((e) => /nicht geladen/.test(e)).map((e) => e.match(/modules\/([\w-]+)/)?.[1]).filter(Boolean);
console.log('     fehlende Module:', [...new Set(missing)].join(', ') || 'keine');
// Jedes Skript, das nicht in der Vorab-Liste steht, kostet beim Laden eine Runde zum Server. Ausgenommen ist, was nur die Worker holen oder was mit Absicht spät kommt (wie in tools/preload.mjs)
if (!map) {
  const listed = new Set([...readFileSync(new URL('../index.html', import.meta.url), 'utf8').matchAll(/<link rel="modulepreload" href="([^"]+)"/g)].map((m) => m[1]));
  const loaded = await g.ev(() => performance.getEntriesByType('resource').filter((r) => /\.js$/.test(r.name)).map((r) => [r.name.replace(location.origin + '/', ''), r.responseStatus < 400]));
  const stale = loaded.filter(([u, there]) => (there ? !listed.has(u) && !/music\/worker|map-pictures|vendor|weapons\/sound\/(?!index|dsp|places|raum)/.test(u) : listed.has(u))).map(([u]) => u);
  console.log('     Vorab-Liste in index.html:', stale.length ? `passt nicht mehr (${stale.slice(0, 4).join(', ')}${stale.length > 4 ? ' ...' : ''}), bitte node tools/preload.mjs` : 'vollständig');
}
await g.run(3); await shot();
ok('Menü steht', await g.ev(() => HOPS.mode) === 'menu');
await g.play({ bots: 7, ...(map ? { map } : {}) });
ok('Spiel startet', await g.ev(() => HOPS.mode) === 'game' && await g.ev(() => !!HOPS.me?.alive));
await g.run(0.5);
const duel = await g.ev(() => HOPS.map.mode !== 'parkour'); // im Parcours gibt es keine Gegner und oft nur die Rohrzange
for (let i = 1; i <= 5; i++) {
  await g.ev(() => { HOPS.me.hp = 100; HOPS.me.protect = HOPS.G.time + 5; });
  await key('Digit' + i); await key('Digit' + i, 'keyup'); await g.run(0.75);
  if (duel || i === 5) ok(`Waffe ${i} in der Hand`, await g.ev(() => HOPS.me.slot) === i - 1 || !await g.ev(() => HOPS.me.alive));
  await g.run(0.05, "H.input.locked = true; H.input.down.add('Mouse0');"); await g.run(0.05); await shot();
  await g.ev(() => HOPS.input.down.clear());
}
const ms = [];
for (const s of [1, 2, 3]) { const t = Date.now(); await g.run(4); ms.push((Date.now() - t) / 4); }
ok('Rechenzeit ohne Zeichnen', Math.min(...ms) < 160, `${Math.round(Math.min(...ms))} ms je Spielsekunde`);
await g.ev(() => HOPS.leave()); ok('Zurück ins Menü', await g.ev(() => HOPS.mode) === 'menu');

await autoplay(g, { bots: 7, opts: { ...(map && { map }), difficulty: 'normal' } }); // auf Chillig fallen in 28 s oft nur drei Kills
for (let i = 0; i < 4; i++) { await g.run(7); await shot(); }
const st = await g.ev(() => ({ f: HOPS.G.fighters.map((f) => ({ n: f.name, k: f.kills, d: f.deaths, top: f.top, nan: !Number.isFinite(f.s.x + f.s.y + f.s.z + f.hp) })), calls: HOPS.stage.renderer.info.render.calls, tris: HOPS.stage.renderer.info.render.triangles, geo: HOPS.stage.renderer.info.memory.geometries, tex: HOPS.stage.renderer.info.memory.textures }));
if (duel) ok('Es wird gekämpft', st.f.reduce((a, f) => a + f.k, 0) > 3, `${st.f.reduce((a, f) => a + f.k, 0)} Kills in 28 s, ${st.f.reduce((a, f) => a + f.d - f.k, 0)} ins Wasser oder selbst`);
ok('Keine kaputten Zahlen', !st.f.some((f) => f.nan));
ok('Bild ist günstig', st.calls < 220 && st.tris < 700000, `${st.calls} Aufrufe, ${Math.round(st.tris / 1000)}k Dreiecke, ${st.geo} Geometrien, ${st.tex} Texturen`);
if (duel) {
  await g.ev(() => { HOPS.G.match.left = 0.3; }); await g.run(1.2); await shot(); await g.run(2.2); await shot();
  const clip = await g.ev(() => HOPS.show?.clip && { by: HOPS.show.hero?.name, value: HOPS.show.clip.value, sec: HOPS.show.clip.T.at(-1) - HOPS.show.clip.T[0] });
  ok('Kill der Runde läuft', await g.ev(() => HOPS.mode) === 'replay' && clip?.sec > 2, clip ? `${clip.by}, ${clip.sec.toFixed(1)} s` : 'keine Szene');
  await g.ev(() => { for (let i = 0; i < 500 && HOPS.mode === 'replay'; i++) HOPS.advance(0.04); }); await g.run(1.2); await shot();
  ok('Siegerehrung', await g.ev(() => HOPS.mode === 'end' && HOPS.show?.fighters.length === 3));
}
await g.play({}); await g.run(1); ok('Nochmal spielen', await g.ev(() => HOPS.mode) === 'game'); await shot();
await g.ev(() => HOPS.pause()); await g.run(0.2); await shot(); ok('Pause', await g.ev(() => HOPS.mode) === 'pause');
const errs = [...new Set(g.errors.filter((e) => !/404|nicht geladen|ReadPixels|GPU stall/.test(e)).map((e) => e.slice(0, 400)))];
ok('Keine Fehlermeldungen', errs.length === 0, errs.join('\n     '));
await g.end();
try { execFileSync('python3', ['-c', `from PIL import Image
n=${n}; o=Image.new('RGB',(1920,360*((n+2)//3)))
for i in range(n): o.paste(Image.open(f'${OUT}-{i}.png'),((i%3)*640,(i//3)*360))
o.save('${OUT}.png')`]); } catch { /* nur Übersicht */ }
console.log(bad ? `\n${bad} Fehler` : '\nalles gut', `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);
