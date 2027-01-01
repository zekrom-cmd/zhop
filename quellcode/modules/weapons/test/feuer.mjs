// Prüft im echten Spiel, dass Feuer, Leuchtspur und Rakete anderer an ihrer Mündung sitzen und das Feuer danach mit ihr mitläuft:
//   node modules/weapons/test/feuer.mjs              unter 10 s
//   node modules/weapons/test/feuer.mjs bild <Ordner>  nur zwei Bilder: Ein Gegner rennt in 6 m Abstand quer vorbei und schießt
// Eine Zeile je Prüfung, ok oder FAIL. Endet mit 1, sobald etwas FAIL ist.
import { writeFileSync } from 'node:fs';
import { start } from '../../../tools/play.mjs';

let bad = 0;
const ok = (name, good, info = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${info === '' ? '' : ': ' + info}`); if (!good) bad++; };

/* ----------------------------------------------------------------- Seite */
const LIB = async () => {
  const H = HOPS, V = H.weaponView, GUN = V.fx.guns, BOOM = V.fx.boom, net = H.scene.getObjectByName('fx-lights'), A = net.geometry.attributes.aPos.data.array, U = net.material.uniforms, N = 20;
  const rockets = H.scene.children.filter((o) => o.name === 'fx-rakete'), NAMES = H.logic.WEAPONS.map((w) => w.name ?? w.id);
  const T = globalThis.T = { calls: [], order: [], drive: {}, t: 0, cam: null, NAMES };
  /* Mitschreiben, was gezeichnet wird */
  const shot = GUN.shot, boom = BOOM.boom, launch = BOOM.launch;
  GUN.shot = function (e, from, dir, own) { if (!own) { T.calls.push({ e, x: from.x, y: from.y, z: from.z }); T.order.push('shot'); } return shot.apply(this, arguments); };
  BOOM.launch = function (e) { if (e.id !== 'me') T.order.push('launch'); return launch.apply(this, arguments); };
  BOOM.boom = function (e) { if (e.id !== 'me') T.order.push('boom'); return boom.apply(this, arguments); };
  H.input.lock = async () => true; // sonst wirft der Browser ohne Maus gleich wieder in die Pause
  /* Puppen mit fester Eingabe, Kamera frei */
  const idle = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 }, think = H.bots.update.bind(H.bots);
  H.bots.update = (dt, fs, t) => { const m = think(dt, fs, t) ?? new Map(); for (const id in T.drive) { const f = H.G.byId.get(id); if (f) m.set(id, { ...idle, yaw: f.yaw, pitch: f.pitch, ...T.drive[id](T.t, f) }); } return m; };
  T.puppe = (id, x, z, yaw, slot, drive = () => ({})) => {
    const f = H.G.byId.get(id) ?? H.G.add({ id, name: id, kind: 'puppe', skin: 'worker' });
    f.s.time = H.me.s.time; H.G.spawn(f, { x, y: 0, z, yaw, fixed: true }); f.yaw = yaw; f.pitch = 0; f.protect = 1e9; f.slot = slot; f.w = H.logic.newWeapons(); T.drive[id] = drive;
    return f;
  };
  T.weg = () => { for (const id in T.drive) { delete T.drive[id]; if (H.G.byId.get(id)) H.G.remove(id); } T.calls.length = T.order.length = 0; };
  const look = H.view.update.bind(H.view);
  H.view.update = (...a) => { look(...a); if (!T.cam) return; const [x, y, z, tx, ty, tz, fov] = T.cam; H.camera.position.set(x, y, z); H.camera.lookAt(tx, ty, tz); H.camera.fov = fov ?? 75; H.camera.updateProjectionMatrix(); };
  T.step = (dt) => { T.calls.length = 0; H.blind = true; H.advance(dt); H.blind = false; T.t += dt; };
  /* Wo steht das Leuchten im Bild? Gerechnet wie im Shader: ab 2 hängt es an einer Mündung (post) */
  const at = (p, out) => { const k = A[p + 17], q = k > 1.5 ? (k - 2) * 3 : -1, P = U.post?.value; out.x = A[p] + (q < 0 ? 0 : P[q]); out.y = A[p + 1] + (q < 0 ? 0 : P[q + 1]); out.z = A[p + 2] + (q < 0 ? 0 : P[q + 2]); return out; };
  const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), seen = new Map(), v = { x: 0, y: 0, z: 0 };
  // Nach einem Bild: first = Abstand zur Mündung bei der Geburt, late = um so viel wandert es danach von ihr weg, stay = um so viel wandern Spuren in der Welt
  T.look = (fighters, R) => {
    const now = U.now.value;
    for (const c of T.calls) {
      const f = fighters.find((q) => q.id === c.e.id); if (!f?.muzzle) continue;
      const r = R[c.e.slot] ??= { n: 0, first: 0, late: 0, stay: 0, lit: 0, speed: 0 }; r.n++; r.first = Math.max(r.first, away(c, f.muzzle)); r.speed = Math.max(r.speed, Math.hypot(f.view.vx, f.view.vz));
      if (c.e.v) { // Rakete: das gezeichnete Netz
        let d = 9; for (const m of rockets) for (let i = 0; i < m.count; i++) { const M = m.instanceMatrix.array, o = i * 16 + 12; d = Math.min(d, Math.hypot(M[o] - f.muzzle.x, M[o + 1] - f.muzzle.y, M[o + 2] - f.muzzle.z)); }
        r.first = Math.max(r.first, d);
      }
    }
    for (let p = 0; p < A.length; p += N) {
      const age = now - A[p + 3], kind = A[p + 16];
      if (!(age > -1e-5 && age < A[p + 7]) || (kind > 3 && kind !== 7) || A[p + 17] === 1) { seen.delete(p); continue; }
      const o = seen.get(p); at(p, v);
      if (!o || o.born !== A[p + 3]) { // neu: Aus welchem Schuss kommt das? Einschläge an der Wand gehören niemandem
        let c = null, d = 0.21; for (const q of T.calls) { const w = away(v, q); if (w < d) { d = w; c = q; } }
        const f = c && fighters.find((q) => q.id === c.e.id); if (!f?.muzzle) { seen.delete(p); continue; }
        const m = f.muzzle, r = R[c.e.slot];
        seen.set(p, { born: A[p + 3], f, slot: c.e.slot, x: v.x - m.x, y: v.y - m.y, z: v.z - m.z, wx: v.x, wy: v.y, wz: v.z });
        r.first = Math.max(r.first, away(v, m) - (kind === 7 ? 0.2 : 0)); r.lit++; // die Sternform steht mit Absicht 10 bis 20 cm vor dem Lauf
        continue;
      }
      const m = o.f.muzzle, r = R[o.slot]; if (!m || !r || !o.f.alive) continue;
      if (kind === 1 || kind === 2) r.stay = Math.max(r.stay, Math.hypot(v.x - o.wx, v.y - o.wy, v.z - o.wz));
      else r.late = Math.max(r.late, Math.hypot(v.x - m.x - o.x, v.y - m.y - o.y, v.z - m.z - o.z));
    }
    return R;
  };
  /* Von Hand gebaute Ereignisse */
  T.shot = (id, f, slot = 0, more = {}) => ({ id, slot, ox: f.s.x, oy: f.s.y + 1.62, oz: f.s.z, rays: slot === 3 ? [] : [{ x: f.s.x, y: 1.5, z: f.s.z - 6, nx: 0, ny: 0, nz: 1, foot: 'stone' }], ...(slot === 3 ? { n: 5, v: 40, life: 3, dx: 0, dy: 0, dz: -1 } : {}), ...more });
  T.boom = (id, f, n = 5) => ({ id, slot: 3, n, x: f.s.x, y: 1.5, z: f.s.z - 1.2, r: 5, nx: 0, ny: 0, nz: 1, foot: 'stone' });
  T.flying = () => rockets.reduce((a, m) => a + m.count, 0);
  T.copy = () => A.slice();
  T.fresh = (old) => { let n = 0; for (let p = 0; p < A.length; p += N) if (A[p + 16] === 3) for (let i = 0; i < N; i++) if (A[p + i] !== old[p + i]) { n++; break; } return n; }; // so viele Scheine kamen dazu, jedes nahe Feuer hat genau einen
};

const RUN = -Math.PI / 2, WAYS = {
  'läuft quer': [0, '{ r: 1, fire: t > .4 }'], 'läuft vor': [RUN, '{ f: 1, fire: t > .4 }'], slidet: [RUN, '{ f: 1, slide: t > .3, fire: t > .4 }', 16],
  springt: [RUN, '{ f: 1, jump: t > .3, jumpTap: t > .3 && t < .33, fire: t > .4 }'], 'dreht sich': [0, '{ yaw: t * 6.28, fire: t > .4 }'],
};

/* ---------------------------------------------------------------- Bilder */
async function bilder(g, dir) {
  const files = [];
  for (const [name, slot, yaw, inp] of [['quer-zu-mir', 0, Math.PI, '{ r: -1, yaw: Math.PI, fire: t > .8 }'], ['quer-kutter', 1, RUN, '{ f: 1, yaw: -Math.PI / 2, fire: t > .8 }']]) {
    const url = await g.ev(([slot, yaw, inp]) => {
      const H = HOPS, w = 480, h = 360, c = document.createElement('canvas'), x = c.getContext('2d'), src = document.querySelector('#c');
      T.weg(); T.t = 0; T.cam = [-9.6, 1.6, -11.3, -9.6, 1.1, -17.3, 34]; H.weaponView.render = () => {}; c.width = w * 4; c.height = h;
      T.puppe('p', -16.4, -17.3, yaw, slot, new Function('t', `return (${inp})`));
      for (let i = 0; i < 90 && !T.calls.length; i++) { T.calls.length = 0; H.stage.frame = 0; H.blind = i < 47; H.advance(1 / 60); T.t += 1 / 60; }
      for (let k = 0; k < 4; k++) { if (k) { H.stage.frame = 0; H.advance(1 / 60); T.t += 1 / 60; } x.drawImage(src, k * w, 0, w, h); x.font = '16px sans-serif'; x.fillStyle = '#000b'; x.fillRect(k * w, 0, 96, 24); x.fillStyle = '#fff'; x.fillText(`Bild ${k + 1}`, k * w + 8, 17); }
      return c.toDataURL('image/jpeg', 0.9);
    }, [slot, yaw, inp]);
    writeFileSync(`${dir}/${name}.jpg`, Buffer.from(url.split(',')[1], 'base64')); files.push(`${dir}/${name}.jpg`);
  }
  console.log(files.join('\n'));
}

let last = Date.now();
const lap = (name) => { if (process.env.ZEIT) console.log(`     ${name} ${((Date.now() - last) / 1000).toFixed(1)} s`); last = Date.now(); }; // ZEIT=1 zeigt, wie lange was dauert
const t0 = Date.now(), want = process.argv[2] === 'bild', g = await start({ ...(want ? { width: 960, height: 720 } : { width: 320, height: 180 }), query: '&map=kranplatz' }); // fest, denn an Silvester ist die Nacht voreingestellt
lap('Seite'); await g.play({ map: 'kranplatz', bots: 0 }); await g.run(0.2); await g.ev(LIB); lap('Karte');
if (want) { await bilder(g, process.argv[3] ?? '.'); await g.end(); process.exit(0); }

/* ---------------------------------------- Laufen, sliden, springen, drehen */
// Fünf Gegner nebeneinander, jeder mit einer anderen Waffe. Nah brennt das volle Feuer, ab 10 m die Sternform
for (const fps of [30, 60, 144]) {
  const rows = await g.ev(([fps, WAYS]) => Object.entries(WAYS).map(([name, [yaw, inp, speed]], w) => {
    T.weg(); T.t = 0; T.cam = w % 2 ? [-14, 2, 2, -12, 1, -17.3] : [-13, 2, -11, -13, 1, -17.3];
    const R = {}, fs = T.NAMES.map((_, s) => T.puppe('p' + s, yaw ? -19 : -19 + s * 1.5, yaw ? -19.7 + s * 1.2 : -17.3, yaw, s, new Function('t', `return (${inp})`)));
    if (speed) for (const f of fs) f.s.vx = speed;
    for (let i = 0; i < 0.75 * fps; i++) { T.step(1 / fps); T.look(HOPS.G.fighters, R); }
    return [name, R];
  }), [fps, WAYS]);
  const cm = (v) => (v * 100).toFixed(1), all = rows.flatMap(([, R]) => Object.values(R)), top = (k) => Math.max(...all.map((r) => r[k]));
  const armed = rows.every(([, R]) => [0, 1, 2, 3].every((s) => R[s]?.n)), lit = rows.every(([, R]) => [0, 1, 2, 3].every((s) => R[s]?.lit > 0));
  const worst = rows.map(([name, R]) => `${name} ${Math.max(...Object.values(R).map((r) => r.speed)).toFixed(0)} m/s ${cm(Math.max(...Object.values(R).map((r) => r.first)))}/${cm(Math.max(...Object.values(R).map((r) => r.late)))}`).join(', ');
  ok(`${fps} Bilder/s: Feuer, Spur und Rakete beginnen an der Mündung, das Feuer läuft mit`, armed && lit && top('first') < 0.02 && top('late') < 0.02 && top('stay') < 0.001, `Versatz im ersten Bild/danach in cm: ${worst}${armed && lit ? '' : '. Nicht jede Waffe hat geschossen und geleuchtet'}${top('stay') < 0.001 ? '' : `. Spuren wandern ${cm(top('stay'))} cm`}`);
  lap(`${fps} Bilder/s`);
}

/* ------------------------------------------------------------ Grenzfälle */
const edge = await g.ev(async () => {
  const H = HOPS, V = H.weaponView, out = [], G = H.G, dt = 1 / 60, { airOf } = await import('/modules/weapons/kit.js');
  const test = (name, good, info = '') => out.push([name, !!good, String(info)]), put = (slot = 0, x = -14, drive) => { T.weg(); T.cam = [-13, 2, -11, -13, 1, -17.3]; const f = T.puppe('p', x, -17.3, 0, slot, drive); for (let i = 0; i < 4; i++) T.step(dt); return f; };
  const drawn = (fn, more) => { const old = T.copy(); T.order.length = 0; fn(); const n = T.order.filter((q) => q === 'shot').length; let rest = 0; T.order.length = 0; (more ?? (() => { for (let i = 0; i < 6; i++) T.step(dt); }))(); rest = T.order.length; return { n, rest, glow: T.fresh(old) }; };
  const once = (name, d, info = '') => test(name, d.n === 1 && !d.rest && d.glow === 1, `${d.n} mal gezeichnet, ${d.glow} Schein, danach ${d.rest}${info}`), never = (name, d) => test(name, !d.n && !d.rest && !d.glow, `${d.n + d.rest} mal gezeichnet, ${d.glow} Schein`);
  let f = put(), m;
  once('Schütze stirbt im selben Bild', drawn(() => { f.protect = 0; H.bus.emit('shot', T.shot('p', f)); G.damage({ from: 'me', to: 'p', dmg: 999, slot: 0, head: false, x: f.s.x, y: 1, z: f.s.z, dist: 5, tags: [] }); T.step(dt); }), f.alive ? ', lebt noch' : '');
  f = put(); m = { ...f.muzzle }; once('Schütze verschwindet im selben Bild', drawn(() => { H.bus.emit('shot', T.shot('p', f)); G.remove('p'); T.step(dt); if (T.calls[0]) m.d = Math.hypot(T.calls[0].x - m.x, T.calls[0].y - m.y, T.calls[0].z - m.z); }), `, ${(m.d * 100).toFixed(1)} cm neben seiner Mündung`);
  f = put(); once('Schütze ohne Figur', drawn(() => { H.bus.emit('shot', T.shot('niemand', f)); T.step(dt); }));
  Object.defineProperty(f, 'muzzle', { get: () => null, set() {}, configurable: true }); once('Figur ohne Mündung', drawn(() => { H.bus.emit('shot', T.shot('p', f)); T.step(dt); })); delete f.muzzle;
  f = put(); once('Bild ohne Figurenliste', drawn(() => { H.bus.emit('shot', T.shot('p', f)); V.update(dt); }));
  once('Bild ohne Zeit', drawn(() => { H.bus.emit('shot', T.shot('p', f)); V.update(0, H.me, G.fighters); }));
  f = put(0, -19, (t) => ({ r: 1, fire: true })); for (let i = 0; i < 60 && !T.calls.length; i++) T.step(dt);
  { const d = drawn(() => { H.pause(); }, () => { for (let i = 0; i < 9; i++) T.step(dt); }), R = {}; H.resume(); let n = 0; for (let i = 0; i < 30; i++) { T.step(dt); T.look(G.fighters, R); n += T.calls.length; } test('Pause: nichts Neues, danach geht es weiter', H.mode === 'game' && !d.rest && !d.glow && n > 1 && R[0].first < 0.02 && R[0].late < 0.02, `${d.rest} in der Pause, ${n} danach, höchstens ${(Math.max(R[0]?.first, R[0]?.late) * 100).toFixed(1)} cm daneben`); }
  f = put(); never('Neue Karte', drawn(() => { H.bus.emit('shot', T.shot('p', f)); V.setWorld({ world: H.world }); T.step(dt); }));
  f = put(); never('Neue Runde', drawn(() => { H.bus.emit('shot', T.shot('p', f)); V.update(20, null, []); T.step(dt); }));
  f = put(3); { T.order.length = 0; H.bus.emit('shot', T.shot('p', f, 3)); H.bus.emit('boom', T.boom('p', f)); T.step(dt); const a = T.order.join(' '), n = T.flying(); let later = 0; for (let i = 0; i < 20; i++) { T.step(dt); later += T.flying(); } test('Rakete platzt im selben Bild: erst los, dann Knall', a === 'launch shot boom' && !n && !later, `${a}, ${n + later} fliegen weiter`); }
  f = put(3); { T.order.length = 0; H.bus.emit('shot', T.shot('p', f, 3)); T.step(dt); const n = T.flying(); for (let i = 0; i < 5; i++) T.step(dt); H.bus.emit('boom', T.boom('p', f)); T.step(dt); test('Rakete fliegt und platzt später', n === 1 && !T.flying() && T.order.join(' ') === 'launch shot boom', `${T.order.join(' ')}, danach ${T.flying()} in der Luft`); }
  // Mehr Ereignisse, als warten dürfen (Tab im Hintergrund): Die Reihenfolge bleibt, keines fehlt
  f = put(3); { T.order.length = 0; for (let i = 0; i < 150; i++) { H.bus.emit('shot', T.shot('p', f, 3, { n: i })); H.bus.emit('boom', T.boom('p', f, i)); } T.step(dt); const s = T.order.join(' '); test('300 Ereignisse in einem Bild', s === Array(150).fill('launch shot boom').join(' ') && !T.flying(), `${T.order.length} gezeichnet, ${T.flying()} Raketen übrig`); }
  // Nachts wandert auch das Licht mit
  { const air = airOf(H.scene), night = air.night; f = put(1, -19, (t) => ({ r: 1, fire: true })); air.night = 1; let n = 0, far = 0, d0 = null; const L = air.light.position;
    for (let i = 0; i < 90; i++) { T.step(dt); if (T.calls.length) d0 = [L.x - f.muzzle.x, L.y - f.muzzle.y, L.z - f.muzzle.z]; else if (d0 && air.light.intensity > 0.2) { n++; far = Math.max(far, Math.hypot(L.x - f.muzzle.x - d0[0], L.y - f.muzzle.y - d0[1], L.z - f.muzzle.z - d0[2])); } else d0 = null; }
    air.night = night; test('Nachts läuft das Mündungslicht mit', n > 3 && far < 0.02, `${n} Bilder, höchstens ${(far * 100).toFixed(1)} cm Abweichung`); }
  T.weg(); return out;
});
for (const [name, good, info] of edge) ok(name, good, info);
lap('Grenzfälle');

/* ------------------------------------------------------------------- Müll */
{
  await g.ev(() => { if (HOPS.mode === 'pause') HOPS.resume(); T.weg(); T.t = 0; T.cam = [-13, 9, 2, -13, 1, -17.3]; for (let i = 0; i < 15; i++) T.puppe('p' + i, -19 + (i % 5) * 1.6, -20 + Math.floor(i / 5) * 2.4, 0, 0, (t) => ({ r: Math.sin(t * 3 + i) > 0 ? 1 : -1, fire: true, reload: false })); globalThis.S15 = (n) => { let c = 0; for (let i = 0; i < n; i++) { for (const f of HOPS.G.fighters) if (f.w && f.id !== 'me') f.w.ammo[0] = 30; T.step(1 / 60); c += T.calls.length; } return c; }; S15(120); });
  const c = await g.page.context().newCDPSession(g.page); await c.send('HeapProfiler.enable');
  await c.send('HeapProfiler.startSampling', { samplingInterval: 512, includeObjectsCollectedByMajorGC: true, includeObjectsCollectedByMinorGC: true });
  const n = 240, shots = await g.ev((n) => S15(n), n), { profile } = await c.send('HeapProfiler.stopSampling'), NEW = /^(later|flush|drop|fire|blast|start|byId|tie|follow|carry|note)$/;
  let sum = 0; // nur Warteliste und Anker. Splitter und Zacken machen selbst etwas, das war schon immer so
  (function walk(q) { if (/weapons\/(index|fx\/guns)\.js/.test(q.callFrame.url) && NEW.test(q.callFrame.functionName)) sum += q.selfSize; q.children.forEach(walk); })(profile.head);
  ok('15 Gegner im Dauerfeuer: Warteliste und Anker machen keinen Müll', sum / n < 800 && shots > 60, // kalt gemessen, warmgelaufen sind es rund 30
     `${(sum / n).toFixed(0)} Byte je Bild bei ${shots} Schüssen in ${n} Bildern`);
  await g.ev(() => T.weg()); lap('Müll');
}

/* ----------------------------------------------------------- Wiederholung */
{
  const r = await g.ev(() => {
    const H = HOPS, R = {}, dt = 1 / 60; T.weg(); T.t = 0; T.cam = null; H.rec.start(); // nur diese Szene kommt in den Film
    T.puppe('held', -19, -17.3, -Math.PI / 2, 0, (t) => ({ f: Math.sin(t * 2) > -0.5 ? 1 : 0, r: Math.sin(t * 2) > -0.5 ? 0 : 1, yaw: -Math.PI / 2, fire: t > 0.6 })); const o = T.puppe('opfer', -4, -19, 0, 0);
    for (let i = 0; i < 110; i++) T.step(dt);
    o.protect = 0; H.G.damage({ from: 'held', to: 'opfer', dmg: 999, slot: 0, head: true, x: o.s.x, y: 1.5, z: o.s.z, dist: 9, tags: ['longshot'] });
    for (let i = 0; i < 12; i++) T.step(dt);
    let events = 0; const off = H.bus.on('shot', (e) => { if (e.replay) events++; }); H.G.match.left = 0.001; for (let i = 0; i < 200 && H.mode === 'game'; i++) T.step(dt); // nach dem Abpfiff läuft das Bild noch 2 s weiter
    const mode = H.mode; let n = 0, slow = 1, frames = 0;
    for (; frames < 900 && H.mode === 'replay' && !H.show.done; frames++) { T.step(dt); slow = Math.min(slow, H.show?.pace ?? 1); n += T.calls.filter((c) => c.e.replay).length; T.look(H.show?.fighters ?? [], R); }
    off?.(); return { mode, events, n, slow, R: R[0], frames };
  });
  ok('Kill der Runde: jeder Schuss einmal, auch in der Zeitlupe an der Mündung', r.mode === 'replay' && r.events > 3 && r.n === r.events && r.slow < 1 && r.R?.first < 0.02 && r.R.late < 0.02, `${r.mode}, ${r.n} von ${r.events} Schüssen gezeichnet, langsamstes Tempo ${r.slow.toFixed(2)}, höchstens ${(Math.max(r.R?.first ?? 9, r.R?.late ?? 9) * 100).toFixed(1)} cm daneben`); lap('Wiederholung');
}

const err = g.errors.filter((e) => !/404|nicht geladen|ReadPixels|GPU stall/.test(e));
ok('Keine Fehler in der Seite', !err.length, err[0]?.slice(0, 200) ?? '');
await g.end();
console.log(`${bad ? bad + ' FAIL' : 'alles ok'} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
process.exit(bad ? 1 : 0);
