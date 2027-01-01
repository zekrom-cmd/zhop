// Shader-Test: node tools/shaders.mjs
// Spielt alles einmal durch (Waffen, Treffer, Haken, Wasser, Tod, Rundenende, Spielarten, Bildqualität, jede Karte) und schlägt an, sobald ein Shader
// gezeichnet wird, auf den niemand gewartet hat: Unter Windows steht das Spiel dann 20 bis einige 100 ms. Wie man das vermeidet: README, „Shader vorab“.
import { start } from './play.mjs';

const t0 = Date.now(), g = await start({ width: 320, height: 180, query: '&map=kranplatz&jetzt=2026-12-31T23:58:00' }); // mitten in der Silvesternacht, damit auch das Feuerwerk drankommt
await g.ev(() => {
  const R = HOPS.stage.renderer, gl = R.getContext(), draw = R.renderBufferDirect;
  for (const n of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced']) gl[n] = () => {}; // es zählt nur, was übersetzt wird, nicht das Bild
  const path = (o) => { const p = []; for (let q = o; q && !q.isScene; q = q.parent) p.unshift(q.name || q.type); return p.join(' > '); };
  const T = globalThis.T = { at: '', late: [], done: [] };
  // Abgewartet ist ein Shader, wenn jemand nachgefragt hat (isReady) und die Antwort ja war. Fragt keiner, wartet der erste Zeichenbefehl, und mit ihm das Spiel.
  // Dieser Browser sagt immer sofort ja. Ein echter Treiber braucht Zeit, deshalb kommt das Ja erst beim dritten Fragen, sonst fiele nicht auf, wer trotz Nein zeichnet.
  const list = R.info.programs, ready = new WeakSet(list), push = list.push;
  list.push = (p) => { const f = p.isReady; let n = 0; p.isReady = () => { const yes = ++n > 2 && f(); if (yes) ready.add(p); return yes; }; return push.call(list, p); };
  R.renderBufferDirect = function (cam, scene, geo, mat, o, part) {
    const n = list.length;
    draw.call(this, cam, scene, geo, mat, o, part);
    const p = R.properties.get(mat).currentProgram;
    if (ready.has(p)) return;
    ready.add(p);
    T.late.push(`${T.at}: ${mat.type}${mat.name ? ` ${mat.name}` : ''} an ${path(o)}${list.length > n ? '' : ' (bestellt, aber nicht abgewartet)'}`);
  };
  // Eigener Platz mit freier Sicht, ein Gegner davor
  T.stand = () => {
    const H = HOPS, m = H.me, p = H.map.spawns.map((p) => ({ ...p, look: H.G.facing(p) })).map((p) => ({ ...p, free: H.world.ray(p.x, p.y + 1.2, p.z, -Math.sin(p.look), 0, -Math.cos(p.look), 30).t })).sort((a, b) => b.free - a.free)[0];
    if (!m.alive) H.G.spawn(m);
    Object.assign(m.s, { x: p.x, y: p.y, z: p.z, vx: 0, vy: 0, vz: 0, hook: null }); m.hp = 100; m.protect = H.G.time + 60;
    H.input.yaw = p.look; H.input.pitch = -0.04;
    return p;
  };
  T.foe = (hp, far) => {
    const H = HOPS, p = T.stand(), b = H.G.fighters.find((f) => f !== H.me && f.alive) ?? H.G.fighters.find((f) => f !== H.me);
    if (!b.alive) H.G.spawn(b);
    Object.assign(b.s, { x: p.x - Math.sin(p.look) * far, y: p.y, z: p.z - Math.cos(p.look) * far, vx: 0, vy: 0, vz: 0, hook: null }); Object.assign(b.prev, { x: b.s.x, y: b.s.y, z: b.s.z }); b.hp = hp; b.protect = 0;
    return b;
  };
  T.kill = (a, b) => HOPS.bus.emit('hit', { from: a.id, to: b.id, dmg: 300, head: true, slot: 2, x: b.s.x, y: b.s.y + 1.6, z: b.s.z, dist: 6, dx: 1, dy: 0, dz: 0 });
  T.move = (what, v) => HOPS.bus.emit('move', { id: 'me', what, v, x: HOPS.me.s.x, y: HOPS.me.s.y, z: HOPS.me.s.z, foot: 'stone', speed: 10 });
});
// sec Sekunden mit Zeichnen. fn(H, i, T) läuft vor jedem Bild in der Seite, keys bleiben so lange gedrückt.
const run = (at, sec, fn = '', keys = [], fps = 30) => g.ev(([at, sec, fn, keys, fps]) => {
  const H = HOPS, f = new Function('H', 'i', 'T', fn);
  T.at = at; if (T.done.at(-1) !== at) T.done.push(at);
  if (H.mode === 'pause' && at !== 'Pause') H.resume(); // verliert der Browser den Mausfang, hält das Spiel an, und die Station prüfte nichts
  H.input.soft = H.input.active = true;
  H.scene.traverse((o) => { o.frustumCulled = false; }); // auch zeichnen, was gerade hinter dir liegt
  for (let i = 0; i < sec * fps; i++) { f(H, i, T); for (const k of keys) H.input.down.add(k); H.advance(1 / fps); }
  H.input.clear();
}, [at, sec, fn, keys, fps]);
const bots = (on) => g.ev((on) => { const B = HOPS.bots; B.old ??= B.update; B.update = on ? B.old : () => new Map(); }, on);
const play = async (opts = {}) => { await g.play(opts); await bots(false); };

await run('Menü', 1);
await play({ bots: 7, rules: 'ffa' }); await run('erstes Bild', 1);
for (let i = 0; i < 5; i++) {
  const far = i === 4 ? 1.6 : 6;
  await g.ev((i) => { T.stand(); HOPS.G.fighters.forEach((f) => { if (f !== HOPS.me) f.s.x += 200; }); dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit' + (i + 1) })); }, i);
  await run(`Waffe ${i + 1}`, 0.7);
  await run(`Waffe ${i + 1}, Schuss`, 0.15, '', ['Mouse0']); await run(`Waffe ${i + 1}, Schuss`, 0.7);
  await run(`Waffe ${i + 1}, Treffer`, 0.15, `if (!i) T.foe(1e4, ${far})`, ['Mouse0']); await run(`Waffe ${i + 1}, Treffer`, 0.8);
  await run(`Waffe ${i + 1}, Kill`, 0.15, `if (!i) T.foe(1, ${far})`, ['Mouse0']); await run(`Waffe ${i + 1}, Kill`, 0.8);
  await run(`Waffe ${i + 1}, Zielen`, 0.5, '', ['Mouse2']); await run(`Waffe ${i + 1}, Nachladen`, 0.2, '', ['KeyR']);
}
await run('Haken', 0.6, "if (!i) { T.stand(); H.input.pitch = 0.5; } H.me.s.hook ??= { x: H.me.s.x + 3, y: H.me.s.y + 9, z: H.me.s.z + 3, t: H.me.s.time, len: 12 };", ['KeyE']);
await run('Haken eines anderen', 0.4, 'if (!i) globalThis.F = T.foe(100, 8); F.s.hook ??= { x: F.s.x + 3, y: F.s.y + 9, z: F.s.z, t: F.s.time, len: 12 };');
await run('Tempolinien', 0.6, 'if (!i) T.stand(); const s = H.me.s; s.hook = null; s.y = Math.max(s.y, 14); s.vx = 30; s.vy = s.vz = 0;');
await run('Bewegung', 1, "if (!i) { T.stand(); T.move('perfect', 3); T.move('walljump', { x: 1, y: 0, z: 0 }); T.move('land', 12); H.me.s.vx = 14; }", ['KeyC']);
await run('Sprungplatte', 0.6, 'const p = H.map.pads?.[0]; if (!i && p) Object.assign(H.me.s, { x: p.x, y: p.y + 0.1, z: p.z, vx: 0, vy: 0, vz: 0 });');
await run('Wasser', 1.5, 'if (!i && H.map.water) Object.assign(H.me.s, { x: H.map.max[0] + 12, y: H.map.water.y + 0.6, z: 0, vx: 16, vy: -4, vz: 0 });', ['Space']);
await run('Möwe', 0.6, "const b = H.life?.birds[0], m = H.me.s; if (!i && b) { H.bus.emit('shot', { id: 'me', slot: 0, n: 1, ox: m.x, oy: m.y + 1.5, oz: m.z, rays: [{ x: b.x, y: b.y, z: b.z, nx: 0, ny: 1, nz: 0 }] }); H.life.splat(); }");
await run('Blitzer', 0.5, 'const r = H.map.radars?.[0]; if (!i && r) { T.stand(); Object.assign(H.me.s, { x: (r.box[0] + r.box[2]) / 2, y: (r.y0 + r.y1) / 2, z: (r.box[1] + r.box[3]) / 2, vx: r.limit + 6 }); }');
await run('Aufkleber', 0.5, 'if (!i) { T.stand(); H.me.pitch = -1.3; H.sticker?.place(H.me); }');
await run('Tod', 1, 'if (!i) { const b = T.foe(100, 8); H.me.protect = 0; T.kill(b, H.me); }');
await bots(true); await run('Kampf', 10, 'H.input.yaw += 0.03;'); await bots(false);
await run('Kill der Runde', 2, 'if (!i) T.kill(H.me, T.foe(100, 6));');
await run('Abpfiff und Kill der Runde', 3.5, 'if (!i) H.G.match.left = 0.03;'); const replay = await g.ev(() => HOPS.mode === 'replay');
await g.ev(() => { for (let i = 0; i < 900 && HOPS.mode === 'replay'; i++) HOPS.advance(1 / 60); });
await run('Siegerehrung', 3); const end = await g.ev(() => HOPS.mode === 'end');
await play(); await run('neue Runde', 0.5);
await g.ev(() => HOPS.pause()); await run('Pause', 0.3); await g.ev(() => HOPS.leave()); await run('zurück im Menü', 0.5);
for (const rules of ['leiter', 'lotse']) { await play({ rules }); await run(`Spielart ${rules}`, 0.5, '', ['Mouse0']); }
await play({ rules: 'paket' }); await run('Paket fällt', 4.5);
await run('Paket in der Hand', 0.4, 'const P = H.G.mode.parcel; if (!i && P) { T.stand(); Object.assign(H.me.s, { x: P.x, y: P.y - 0.4, z: P.z }); }');
await run('Paket am Ziel', 0.6, 'const Z = H.G.mode.goal; if (!i && Z) Object.assign(H.me.s, { x: Z.x, y: Z.y + 0.1, z: Z.z, vx: 0, vy: 0, vz: 0 });');
await run('Paket platzt', 4.5); await run('Paket platzt', 1, 'const P = H.G.mode.parcel; if (!i && P) { const b = T.foe(100, 8); Object.assign(b.s, { x: P.x, y: P.y - 0.4, z: P.z }); P.left = 0.5; P.hot = true; }');
await play({ rules: 'kartoffel' }); await run('Kartoffel kommt', 1, 'const P = H.G.mode.potatoes[0]; if (P && !P.by) P.t = 0;');
await run('Kartoffel in der Hand', 1, "const P = H.G.mode.potatoes[0]; if (!i) T.stand(); if (P) { H.G.byId.get(P.by)?.id !== 'me' && (P.by = 'me'); P.left = Math.max(P.left, 9); }");
await run('Kartoffel beim Gegner', 1, 'const P = H.G.mode.potatoes[0]; if (!i) globalThis.F = T.foe(100, 6); if (P) { P.by = F.id; P.left = Math.max(P.left, 9); }');
await run('Kartoffel platzt', 1.5, 'const P = H.G.mode.potatoes[0]; if (!i && P) P.left = 0.05;');
await play({ rules: 'sonder' }); await run('Spielart sonder', 0.7, "if (!i) T.foe(100, 5); H.G.twist = { ...H.G.twist, head: 2.2 };", ['Mouse0']);
await play({ rules: 'scheiben' }); await run('Scheibenjagd', 1);
await run('Scheibe getroffen', 1.3, "const D = H.G.mode.discs?.up[0]; if (!i && D) H.bus.emit('target', { what: 'hit', n: 1, of: 9, x: D.x, y: D.y, z: D.z, bull: true, air: true });");
const settle = () => g.page.waitForFunction(() => !HOPS.stage.warm?.busy, null, { timeout: 20000 });
for (const q of ['niedrig', 'hoch', 'mittel']) { await g.ev((q) => { HOPS.settings.quality = q; HOPS.ui.onSettings(HOPS.settings, 'quality'); }, q); await settle(); await run(`Qualität ${q}`, 0.3); }
for (const m of [...await g.ev(() => HOPS.MAPS.filter((m) => m.id !== HOPS.map.id).map((m) => m.id)), 'kranplatz']) { await play({ map: m, rules: 'ffa' }); await settle(); await run(`Karte ${m}`, m === 'nacht' ? 3 : 0.5); }

const { late, done, n } = await g.ev(() => ({ late: T.late, done: T.done, n: HOPS.stage.renderer.info.programs.length }));
const errs = [...new Set(g.errors.filter((e) => !/404|nicht geladen|Licht passt nicht/.test(e)).map((e) => e.slice(0, 300)))];
await g.end();
for (const l of late) console.log('FAIL', l);
if (!replay || !end) console.log('FAIL Rundenende kam nicht dran');
if (errs.length) console.log('FAIL Fehlermeldungen:\n     ' + errs.join('\n     '));
const bad = late.length + errs.length + (replay && end ? 0 : 1);
console.log(bad ? `\n${late.length} Shader zu spät übersetzt` : `ok   ${n} Shader, alle vor dem ersten Bild fertig, ${done.length} Stationen gespielt`, `(${((Date.now() - t0) / 1000).toFixed(0)} s)`);
process.exit(bad ? 1 : 0);
