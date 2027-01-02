// Prüft das Waffenmodul im echten Spiel. Vor jeder Abgabe laufen lassen:
//   node modules/weapons/test/spiel.mjs              alle Teile, drei Browser zugleich
//   node modules/weapons/test/spiel.mjs tod klang    nur diese Teile. Jeder läuft für sich unter 60 s, also gern nebeneinander starten
// Eine Zeile je Prüfung, ok oder FAIL. Endet mit 1, sobald etwas FAIL ist. (js) heißt: Der Fehler steckt im Hauptcode, nicht in diesem Modul.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

let bad = 0;
const ok = (name, good, info = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${name}${info === '' ? '' : ': ' + info}`); if (!good) bad++; };
const KNOWN = /404|nicht geladen|ReadPixels|GPU stall/;

/* ----------------------------------------------------------------- Seite */
// Helfer in der Seite. T.run rechnet Bilder, ohne zu zeichnen, und zählt mit, ob je keine oder zwei Waffen da sind.
const LIB = () => {
  const H = HOPS, K = H.weaponView.hand, T = globalThis.T = { out: [], ref: [], W: H.logic.WEAPONS, blank: 0, home: null, far: 0 };
  T.ok = (name, good, info = '') => T.out.push([name, !!good, String(info)]);
  // list: [was, wo]. Gleiches kommt zusammen in eine Zeile
  T.none = (name, list, of, what = 'Fälle') => {
    const by = {};
    for (const [what, where] of list) (by[what] ??= []).push(where);
    T.ok(name, !list.length, (list.length ? `${list.length} von ${of}. ` : `${of} ${what}`) + Object.entries(by).sort((a, b) => b[1].length - a[1].length).slice(0, 5).map(([k, v]) => `${k} (${v.length}x, z. B. ${v[0]})`).join('; '));
  };
  /* Eingabe */
  T.hold = (code, on = true) => dispatchEvent(new KeyboardEvent(on ? 'keydown' : 'keyup', { code }));
  T.key = (code) => { T.hold(code); T.hold(code, false); };
  T.mouse = (button, on = true) => dispatchEvent(new MouseEvent(on ? 'mousedown' : 'mouseup', { button }));
  T.click = () => { T.mouse(0); T.mouse(0, false); };
  T.wheel = (d) => dispatchEvent(new WheelEvent('wheel', { deltaY: d, cancelable: true }));
  T.slot = (i) => T.key('Digit' + (i + 1));
  // Haken setzen: schaut dorthin, wo auf dieser Karte wirklich etwas zum Einhaken hängt
  T.hook = () => {
    const s = H.me.s, y = s.y + 1.62;
    for (let i = 0; i < 160; i++) {
      const yaw = i * 0.4, pitch = 0.25 + (i % 5) * 0.15, c = Math.cos(pitch), R = H.world.ray(s.x, y, s.z, -Math.sin(yaw) * c, Math.sin(pitch), -Math.cos(yaw) * c, 32);
      if (R.brush && R.t > 14) { H.input.yaw = yaw; H.input.pitch = pitch; T.run(1 / 60); break; } // erst hinsehen, dann werfen: Eine Drehung verteilt sich auf die Takte ihres Bildes
    }
    T.hold('KeyE');
  };
  T.low = () => { const w = H.me.w, i = H.me.slot; w.ammo[i] = Math.min(w.ammo[i], 1); T.key('KeyR'); };
  /* Zeit */
  T.step = (dt) => { H.blind = true; H.advance(dt); H.blind = false; if (H.me && K.models.filter((m) => m.root.visible).length !== 1) T.blank++; };
  T.wait = (sec) => T.run(sec, null, 24); // nur Zeit vergehen lassen, das geht mit wenigen Bildern schneller
  T.run = (sec, each, fps = 60) => { for (let i = 0, n = Math.max(1, Math.round(sec * fps)); i < n; i++) { each?.(i); T.step(1 / fps); } };
  // Abpfiff: Lebe ich, läuft das Bild noch 2 s weiter, die ersten 0,6 s in Zeitlupe. Danach kommt die Wiederholung oder gleich die Siegerehrung. each(Bild) vor jedem Bild, zurück kommen die Sekunden
  T.whistle = (each) => { let i = 0; for (H.G.match.left = 0.01; i < 180 && H.mode === 'game'; i++) { each?.(i); T.step(1 / 60); } return i / 60; };
  // Frisch an einem ruhigen Platz mit weiter Sicht, Waffe oben, nichts gedrückt
  T.fresh = (slot = 0, pitch = 0) => {
    H.G.match.left = 300; H.input.clear(); H.G.spawn(H.me, T.home); H.me.protect = 0; H.input.pitch = pitch; H.me.slot = slot; H.view.reset();
    T.wait(1.1);
  };
  T.enemy = (dist, id = 'ziel') => { // steht still vor mir
    const f = H.G.byId.get(id) ?? H.G.add({ id, name: 'Ziel', kind: 'net', skin: 0 });
    H.G.spawn(f, { ...T.home, x: T.home.x - Math.sin(T.home.yaw) * dist, z: T.home.z - Math.cos(T.home.yaw) * dist });
    f.protect = 0;
    return f;
  };
  T.die = () => { H.me.protect = 0; H.G.damage({ from: 'ziel', to: 'me', dmg: 999, slot: 0, head: false, x: H.me.s.x, y: H.me.s.y + 1, z: H.me.s.z, dist: 5, tags: [] }); };
  /* Hand */
  const quat = (o) => [o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w], away = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) * 1000;
  const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3]))) * 180 / Math.PI;
  const lie = (m) => [m.root.position.toArray(), quat(m.root)];
  // Was liegt falsch, obwohl längst Ruhe ist?
  T.calm = () => {
    const l = [], me = H.me, i = me.slot, m = K.models[i], seen = K.models.flatMap((q, n) => (q.root.visible ? n : []));
    if (seen.length !== 1 || seen[0] !== i) l.push(`sichtbar ist [${seen}] statt ${i}`);
    for (const k in m.parts) {
      if (k === 'needle' || k === 'shell' || k === 'pack') continue;
      const o = m.parts[k], mm = away(o.position.toArray(), m.rest[k].p.toArray()), deg = angle(quat(o), m.rest[k].q.toArray());
      if (!(mm < 1 && deg < 1)) l.push(`${T.W[i].id}: ${k} ${mm.toFixed(0)} mm, ${deg.toFixed(0)}° daneben`);
    }
    if (m.tool && !(away(m.tool.o.position.toArray(), m.tool.p.toArray()) < 1 && angle(quat(m.tool.o), m.tool.q.toArray()) < 1)) l.push('Rohrzange nicht in der Hand');
    if (m.parts.shell.visible || m.parts.pack.visible) l.push('Munition hängt in der Luft');
    const loaded = m.rounds.filter((r) => r.o.visible).length;
    if (i === 3 && loaded !== me.w.ammo[3]) l.push(`${loaded} Raketen zu sehen, ${me.w.ammo[3]} geladen`);
    for (const [side, grip] of [['right', 'gripR'], ['left', 'gripL']]) {
      const r = K.arms[side].root;
      if ((side === 'right' || m.two) && (r.parent !== m.points[grip] || r.position.length() > 0.006)) l.push(`Hand ${side} nicht am Griff`);
    }
    if (K.scope > 0 || Math.abs(K.zoom - 1) > 0.002) l.push(`Zielfernrohr noch an (Zoom ${K.zoom.toFixed(2)})`);
    if (T.ref[i]) { const [p, q] = lie(m), d = away(p, T.ref[i][0]), a = angle(q, T.ref[i][1]); if (!(d < 12 && a < 3)) l.push(`Waffe ${d.toFixed(0)} mm, ${a.toFixed(0)}° neben der Ruhelage`); }
    return l;
  };
  T.moved = () => { const i = H.me.slot, [p, q] = lie(K.models[i]); return away(p, T.ref[i][0]) + 4 * angle(q, T.ref[i][1]); }; // mm, 1 Grad zählt wie 4
  // Alles loslassen, Nachladen und Anschauen (2,4 s) abwarten, dann muss Ruhe sein
  T.settle = () => { T.run(1 / 60); H.input.clear(); T.run(0.4); T.wait(0.8); for (let i = 0; i < 90 && (H.me.w.rel || H.G.time - H.me.w.lookT < 2.6); i++) T.wait(0.1); T.wait(1.2); return T.calm(); };
  for (const p of H.map.spawns) for (let k = 0; k < 24; k++) {
    const yaw = k / 24 * Math.PI * 2, t = H.world.ray(p.x, p.y + 1.62, p.z, -Math.sin(yaw), 0, -Math.cos(yaw), 80).t;
    if (t > T.far && t < 60) { T.far = t; T.home = { x: p.x, y: p.y, z: p.z, yaw, fixed: true }; }
  }
  // Ruhelage je Waffe. Erwischt mich dabei ein Bot, wäre das Ziehen nach dem Tod die Ruhelage, dann also noch einmal
  for (let s = 0; s < 5; s++) do { T.fresh(s); H.me.protect = H.G.time + 9; T.run(2); T.ref[s] = lie(K.models[s]); T.run(0.3); } while (!H.me.alive || H.G.time - H.me.spawnT < 3 || T.moved() > 12);
};

// play.mjs würfelt den Port. Ist er belegt, meldet sich start() nie, also noch einmal
async function open({ bots = 0, before, ...o } = {}) {
  const { start } = await import('../../../tools/play.mjs');
  let g = null;
  while (!g) {
    let taken;
    const busy = new Promise((r) => { taken = (e) => { if (e.code !== 'EADDRINUSE') throw e; r(null); }; process.on('uncaughtException', taken); });
    g = await Promise.race([start({ width: 320, height: 180, query: '&map=kranplatz', ...o }), busy]);
    process.off('uncaughtException', taken);
  }
  if (before) await g.ev(before);
  await g.play({ bots, map: 'kranplatz', rules: 'ffa' }); // Karte immer nennen: An Silvester wählt das Spiel sonst selbst die Nacht
  await g.ev(LIB);
  // Läuft in der Seite und meldet über T.ok und T.none
  g.test = async (fn, arg) => { const r = await g.ev(fn, arg); for (const q of await g.ev(() => T.out.splice(0))) ok(...q); return r; };
  return g;
}
async function close(g) {
  const l = [...new Set(g.errors.filter((e) => !KNOWN.test(e)))];
  ok('Konsole ohne Fehler und Warnungen', !l.length, l.slice(0, 3).map((e) => e.slice(0, 240)).join(' | '));
  await g.end();
}

// Seite mit fertigen Klängen. T.live lässt echte Zeit vergehen, T.loops nennt laufende Schleifen (ohne Hafen und Musik)
async function ears() {
  const g = await open({ before: () => {
    const P = AudioBufferSourceNode.prototype, { start, stop } = P, live = globalThis.LIVE = new Set();
    P.start = function (...a) { if (this.loop) { live.add(this); this.addEventListener('ended', () => live.delete(this)); } return start.apply(this, a); };
    P.stop = function (t = 0) { this.endsAt = Math.max(t, this.context.currentTime); return stop.call(this, t); };
    const { connect } = AudioNode.prototype; AudioNode.prototype.connect = function (to, ...a) { this.to ??= to; return connect.call(this, to, ...a); }; // so findet man von der Quelle zu ihrem Ort
  } });
  const LOOPS = ['amb.harbour', 'wind.loop', 'slide.stone', 'slide.metal', 'wallrun.loop', 'hook.loop', 'rocket.fly', 'surf.loop'];
  const need = [...LOOPS.slice(1, 7), 'ar.shot', 'shotgun.shot', 'sniper.shot', 'rocket.shot', 'melee.swing', 'step.stone', 'jump'];
  // Wer einen Klang spielen will, den es noch nicht gibt, lässt ihn als Nächstes rechnen
  await g.page.waitForFunction((l) => { const S = HOPS.sound, miss = l.filter((n) => !S.has(n)); S.unlock(); for (const n of miss) S.play(n, { gain: 0.05 }); return !miss.length; }, need, { timeout: 35000, polling: 200 }).catch(async () => ok('Klänge sind nach 35 s gerechnet', false, 'fehlt: ' + await g.ev((l) => l.filter((n) => !HOPS.sound.has(n)).join(', '), need)));
  await g.test((LOOPS) => {
    const H = HOPS, S = H.sound, names = new Map(); // welche Schleife ist welche? Einmal kurz als Stimme anspielen, dann ist ihr Puffer bekannt
    S.unlock();
    for (const n of LOOPS) { if (!S.has(n)) continue; S.play(n, { gain: 0.05 }); const v = S.voices.at(-1); T.audio = v.src.context; names.set(v.src.buffer, n); v.src.stop(); }
    T.loops = (old) => [...LIVE].filter((s) => !old?.has(s) && !(s.endsAt <= T.audio.currentTime + 0.05)).map((s) => names.get(s.buffer) ?? 'musik').filter((n) => n !== 'musik' && n !== 'amb.harbour').sort();
    T.live = async (sec, each) => { for (let t0 = performance.now(), last = t0, n = t0; n - t0 < sec * 1000;) { await new Promise((r) => setTimeout(r, 12)); n = performance.now(); each?.(); T.step(Math.min(0.1, (n - last) / 1000)); last = n; } };
    T.slide = () => { const m = H.me.s, y = H.input.yaw; m.vx = -Math.sin(y) * 16; m.vz = -Math.cos(y) * 16; T.hold('KeyC'); T.hold('KeyW'); };
    // Bekommt der Klang jedes Bild gesagt, wer wo ist? Sonst springt der Test ein
    const update = S.update; let n = 0;
    S.update = (...a) => { n++; return update(...a); }; T.step(1 / 60); S.update = update;
    T.ok('(js) main.js ruft sound.update mit allen Kämpfern', n, n ? '' : 'nur loops(): keine Schritte und kein Rutschen von Gegnern, Wiederholung und Siegerehrung ohne eigene Musik');
    if (!n) S.loops = () => S.update(1 / 60, H.show ? null : H.me, H.show?.fighters ?? H.G.fighters, H.G.match);
  }, LOOPS);
  return g;
}

const PARTS = {
  /* --------------------------------------------------------------- Wechsel */
  async wechsel() {
    const g = await open();
    await g.test(() => {
      const from = {
        ruhe: () => {}, schuss: () => { T.click(); T.run(0.1); }, repetieren: () => { T.click(); T.run(0.5); }, feuer: () => { T.mouse(0); T.run(0.4); },
        'laden 0,15 s': () => { T.low(); T.run(0.15); }, 'laden 0,45 s': () => { T.low(); T.run(0.45); }, 'laden 1,1 s': () => { T.low(); T.run(1.1); }, anschauen: () => { T.key('KeyR'); T.run(0.7); },
        gezielt: () => { T.mouse(2); T.run(0.5); }, zielschuss: () => { T.mouse(2); T.run(0.5); T.click(); T.run(0.05); },
      };
      const back = (s, n) => { T.slot((s + 1) % 5); T.run(n / 60); T.slot(s); };
      const to = {
        'andere Waffe': (s) => T.slot((s + 1) % 5), 'hin und her, 1 Bild': (s) => back(s, 1), 'hin und her, 4 Bilder': (s) => back(s, 4), 'hin und her, 9 Bilder': (s) => back(s, 9),
        'dreimal, 2 Bilder': (s) => { for (let k = 1; k < 4; k++) { T.slot((s + k) % 5); T.run(2 / 60); } }, 'dreimal im selben Bild': (s) => { for (let k = 1; k < 4; k++) T.slot((s + k) % 5); },
        'Rad einmal herum': () => { for (let k = 0; k < 5; k++) { T.wheel(100); T.run(1 / 60); } }, 'Q Q': () => { T.key('KeyQ'); T.run(2 / 60); T.key('KeyQ'); },
        schießen: () => T.click(), nachladen: () => T.key('KeyR'), zielen: () => { T.mouse(2); T.run(0.2); },
      };
      const wrong = [];
      let n = 0;
      T.blank = 0;
      for (let s = 0; s < 5; s++) for (const a in from) for (const b in to) {
        if (s === 4 && /laden|ziel/.test(a)) continue;
        T.fresh(s); from[a](s); to[b](s); n++;
        for (const w of T.settle()) wrong.push([w, `${T.W[s].id} ${a} > ${b}`]);
      }
      T.none('Wechseln aus jedem Zustand: danach sitzt alles', wrong, n);
      T.ok('In jedem Bild genau eine Waffe', !T.blank, `${T.blank} Bilder falsch`);
    });
    await g.test(async () => {
      // Anteil der Waffe, der im Bild ist (Stichprobe der Eckpunkte)
      const { THREE } = await import('/js/lib.js'), K = HOPS.weaponView.hand, rig = K.models[0].root.parent, P = new THREE.Vector3(), th = Math.tan(K.cam.fov * Math.PI / 360), full = [], late = [];
      const share = () => {
        let n = 0, on = 0;
        rig.quaternion.identity(); rig.updateMatrixWorld(true);
        K.models.find((q) => q.root.visible).root.traverseVisible((o) => {
          const A = o.isMesh && o.geometry.attributes.position;
          if (A) for (let i = 0; i < A.count; i += 9) { P.fromBufferAttribute(A, i).applyMatrix4(o.matrixWorld); n++; if (P.z < -0.01 && Math.abs(P.x) < -P.z * th * 16 / 9 && Math.abs(P.y) < -P.z * th) on++; }
        });
        return on / n;
      };
      for (let s = 0; s < 5; s++) { T.fresh(s); full[s] = share(); }
      for (let a = 0; a < 5; a++) for (let b = 0; b < 5; b++) {
        if (a === b) continue;
        T.fresh(a); T.slot(b);
        let gone = 0, ready = null;
        for (let i = 0; i < 45; i++) { T.step(1 / 60); const s = share() / full[K.models.findIndex((m) => m.root.visible)]; if (s < 0.05) gone++; if (HOPS.G.time >= HOPS.me.w.ready) ready ??= s; }
        if (gone > 8) late.push([`${(gone / 60).toFixed(2)} s keine Waffe im Bild`, `${a}>${b}`]);
        if (ready < 0.5) late.push([`schussbereit, aber nur ${(ready * 100).toFixed(0)} % im Bild`, `${a}>${b}`]);
      }
      T.none('Die neue Waffe ist im Bild, sobald sie schießen darf', late, 20);
    });
    await g.test(() => {
      // Pumpen und Repetieren muss bei jedem Schuss zu sehen sein, auch beim ersten nach dem Nachladen
      const H = HOPS, K = H.weaponView.hand, shots = [];
      H.bus.on('shot', (e) => { if (e.id === 'me') shots.push({ t: H.G.time, slot: e.slot, way: 0 }); });
      const watch = (part) => () => { const m = K.models[H.me.slot], d = m.parts[part].position.distanceTo(m.rest[part].p) * 1000; for (const s of shots) if (H.G.time - s.t < 0.75 && H.G.time - s.t > 0.05) s.way = Math.max(s.way, d); };
      T.fresh(1); T.mouse(0); T.run(12, watch('pump')); H.input.clear(); T.run(1);
      T.fresh(2); T.click(); T.run(1.3, watch('bolt')); T.key('KeyR'); T.run(1.85, watch('bolt')); T.click(); T.run(1.5, watch('bolt'));
      const dull = [];
      for (let s = 0; s < 4; s++) { T.fresh(s); T.key('KeyR'); let far = 0; T.run(1.5, () => { far = Math.max(far, T.moved()); }); if (far < 60) dull.push([`bewegt sich ${far.toFixed(0)} mm`, T.W[s].id]); }
      T.none('R mit vollem Magazin zeigt die Waffe vor', dull, 4);
      const still = shots.filter((s) => s.way < 20);
      T.ok('Pumpen und Repetieren bei jedem Schuss', !still.length, `${still.length} von ${shots.length} Schüssen ohne Bewegung${still.length ? ` (Weg in mm: ${shots.map((s) => `${T.W[s.slot].id} ${s.way.toFixed(0)}`).join(', ')})` : ''}`);
    });
    await g.test(() => {
      // Wer „Waffe inspizieren“ selbst belegt hat, kann mit angebrochenem Magazin anschauen und mittendrin nachladen. Der offene Lauf und der Vorderschaft dürfen dann nicht in einem Bild zuschnappen
      const H = HOPS, K = H.weaponView.hand, keys = H.settings.keys, jump = [], seen = [], off = H.bus.on('*', (e, type) => { if (e.id === 'me' && (type === 'inspect' || type === 'reload')) seen.push(type); });
      H.settings.keys = { ...keys, inspect: ['KeyI'] }; H.input.bind();
      let n = 0, open = 0;
      for (const [s, part, most, unit] of [[1, 'pump', 50, 'mm'], [3, 'frame', 16, 'Grad']]) for (const at of [0.5, 0.6, 0.7, 0.77, 0.8, 0.83, 0.86]) {
        T.fresh(s); H.me.w.ammo[s]--; seen.length = 0; T.key('KeyI'); T.run(at * 2.4);
        const m = K.models[s], o = m.parts[part], r = m.rest[part], way = () => (unit === 'mm' ? o.position.distanceTo(r.p) * 1000 : o.quaternion.angleTo(r.q) * 180 / Math.PI);
        let last = way(), far = 0;
        if (last > most) open++;
        T.key('KeyR'); for (let i = 0; i < 40; i++) { T.step(1 / 60); const w = way(); far = Math.max(far, Math.abs(w - last)); last = w; }
        n++; if (seen[0] !== 'inspect' || seen[1] !== 'reload') jump.push([`nicht ausgelöst (${seen})`, T.W[s].id]); else if (far > most) jump.push([`${part} springt ${far.toFixed(0)} ${unit} in einem Bild`, `${T.W[s].id} bei ${at}`]);
      }
      H.settings.keys = keys; H.input.bind(); off?.();
      T.none('Nachladen mitten im Anschauen: Nichts schnappt in einem Bild zu', open < 4 ? [...jump, ['zu selten offen erwischt', open]] : jump, n);
    });
    await close(g);
  },

  /* ------------------------------------------------------------------- Tod */
  async tod() {
    const g = await open();
    await g.test(() => {
      const H = HOPS, wrong = [], early = [], n0 = { shot: 0, boom: 0, all: 0 };
      T.enemy(12);
      H.bus.on('shot', (e) => { if (e.id === 'me') { n0.all++; if (e.slot === 3) n0.shot++; } }); H.bus.on('boom', (e) => { if (e.id === 'me') n0.boom++; });
      const at = {
        ruhe: () => {}, schuss: () => { T.click(); T.run(0.05); }, feuer: () => { T.mouse(0); T.run(0.3); }, 'laden 0,3 s': () => { T.low(); T.run(0.3); }, 'laden 1,2 s': () => { T.low(); T.run(1.2); },
        gezielt: () => { T.mouse(2); T.run(0.5); }, zielschuss: () => { T.mouse(2); T.run(0.5); T.click(); T.run(0.05); }, wechsel: (s) => { T.slot((s + 1) % 5); T.run(0.05); },
        haken: () => { T.hook(); T.run(0.2); }, rutschen: () => { T.hold('KeyW'); T.run(0.4); T.hold('KeyC'); T.run(0.2); },
      };
      const back = {
        warten: () => { H.input.clear(); for (let i = 0; i < 300 && !H.me.alive; i++) T.step(1 / 60); },
        'im nächsten Bild': () => { T.step(1 / 60); H.G.spawn(H.me, T.home); H.input.clear(); },
        Klick: () => { H.input.clear(); T.run(0.8); n0.all = 0; T.click(); T.run(0.05); },
        'Klick, Maus bleibt unten': () => { H.input.clear(); T.run(0.8); n0.all = 0; T.mouse(0); T.run(0.12); },
      };
      let n = 0, clicks = 0;
      for (let s = 0; s < 5; s++) for (const a in at) for (const b in back) {
        T.fresh(s); n0.shot = n0.boom = 0;
        at[a](s); T.die(); back[b]();
        const where = `${T.W[s].id} ${a} > ${b}`, w = H.me.w;
        n++;
        if (!H.me.alive) { wrong.push(['steht nicht wieder auf', where]); continue; }
        if (b.startsWith('Klick')) { clicks++; if (n0.all) early.push([`schießt beim Aufstehen${H.me.protect > H.G.time ? '' : ', Spawnschutz weg'}`, where]); }
        else if (w.ammo.some((q, i) => q !== T.W[i].mag)) wrong.push([`Munition nach dem Aufstehen ${w.ammo}`, where]);
        if (H.camera.fov < 60) wrong.push(['Zoom nach dem Aufstehen noch an', where]);
        H.input.pitch = 0;
        const l = T.settle();
        if (H.me.alive) for (const q of l) wrong.push([q, where]); // der Schuss beim Aufstehen kann einen ins Wasser werfen
        T.run(1.5);
        if (n0.shot !== n0.boom || H.me.w.rockets.length) wrong.push([`${n0.shot} Raketen, ${n0.boom} Explosionen`, where]);
      }
      T.none('Sterben in jedem Zustand und Wiederkommen: danach sitzt alles', wrong, n);
      T.none('(js) Der Klick zum Aufstehen schießt nicht und lässt den Spawnschutz', early, clicks);
    });
    await close(g);
  },

  /* ---------------------------------------------------- Runde, Menü, Karte */
  async runde() {
    const g = await open();
    await g.ev(() => {
      T.fov = HOPS.camera.fov; T.handlers = 0;
      const on = HOPS.bus.on;
      HOPS.bus.on = (type, fn) => { const off = on(type, fn); T.handlers++; return () => { T.handlers--; off(); }; };
    });
    const wrong = [], first = [], shows = [];
    for (const [i, how] of ['ruhe', 'feuer', 'laden', 'gezielt', 'wechsel', 'rakete', 'tot'].entries()) {
      const show = await g.ev(([how, slot]) => {
        const H = HOPS;
        T.fresh(slot); const f = T.enemy(6); T.run(2); // ein Kill, damit es eine Wiederholung gibt
        H.bus.emit('hit', { from: 'me', to: 'ziel', dmg: 999, slot, head: false, x: f.s.x, y: f.s.y + 1, z: f.s.z, dist: 5, tags: [] }); T.run(1);
        if (how === 'feuer') { T.mouse(0); T.run(0.3); }
        if (how === 'laden') { T.low(); T.run(0.8); }
        if (how === 'gezielt' || how === 'tot') { T.mouse(2); T.run(0.6); }
        if (how === 'wechsel') { T.slot(1); T.run(0.03); }
        if (how === 'rakete') { H.input.pitch = 0.6; T.click(); T.run(0.05); }
        if (how === 'tot') { T.die(); T.run(0.1); }
        T.whistle(); const l = [H.mode];
        for (let k = 0; k < 1200 && H.mode === 'replay'; k++) T.step(1 / 60);
        l.push(H.mode); T.run(2);
        return l.join();
      }, [how, [0, 1, 1, 2, 3, 3, 2][i]]);
      if (show !== 'replay,end') shows.push(`${how}: ${show}`);
      await g.play({});
      const r = await g.ev(() => { const H = HOPS; H.input.clear(); T.step(1 / 60); const fov = H.camera.fov, ammo = H.me.w.ammo.join(); T.fresh(H.me.slot); T.run(0.8); return { fov, ammo, zoomed: fov < T.fov - 3, calm: T.calm() }; });
      if (r.zoomed) first.push(`nach ${how}: Sichtfeld ${r.fov.toFixed(0)}° statt normal`);
      if (r.ammo !== '32,6,5,4,0') wrong.push(`${how}: Munition ${r.ammo}`);
      for (const q of r.calm) wrong.push(`${how}: ${q}`);
    }
    ok('Rundenende in 7 Zuständen: Wiederholung, dann Siegerehrung', !shows.length, shows.join('; '));
    ok('Neue Runde: Waffe und Hände sitzen, Magazine voll', !wrong.length, wrong.join('; '));
    ok('Neue Runde: im ersten Bild kein Zoom', !first.length, first.join('; '));

    // Nach dem Abpfiff bleibt alles gedrückt: Nichts davon darf noch wirken, und bis zur Wiederholung ist die Waffe wieder in Ruhe
    const act = [], pose = [], clock = [], blank = [], HOW = { ruhe: 0, feuer: 0, laden: 0, 'Schrot laden': 1, 'gezielt, Taste unten': 2, 'gezielt, Taste los': 2, rutschen: 0, haken: 0, wechsel: 0, rakete: 3, schlag: 4 };
    for (const [how, slot] of Object.entries(HOW)) {
      const r = await g.ev(([how, slot]) => {
        const H = HOPS, G = H.G, late = []; let ammo = 0, end = null, slow = 0;
        T.fresh(slot); T.blank = 0;
        const off = H.bus.on('*', (e, t) => { if (e?.id === 'me' && G.match.phase === 'end' && !e.replay && (t === 'shot' || t === 'swing' || t === 'switch')) late.push(t); });
        ({ feuer: () => { T.mouse(0); T.run(0.3); }, laden: () => { T.low(); T.run(0.5); }, 'Schrot laden': () => { T.low(); T.run(0.5); }, rutschen: () => { const m = H.me.s, y = H.input.yaw; m.vx = -Math.sin(y) * 14; m.vz = -Math.cos(y) * 14; T.hold('KeyC'); T.run(0.1); }, haken: () => { T.hook(); T.run(0.2); }, wechsel: () => { T.slot(1); T.run(0.05); }, rakete: () => { H.input.pitch = 0.5; T.click(); T.run(0.05); }, schlag: () => { T.mouse(0); T.run(0.2); } })[how]?.();
        if (how.startsWith('gezielt')) { T.mouse(2); T.run(0.6); if (how.endsWith('los')) T.mouse(2, false); }
        const t0 = G.time, me = H.me, R = me.w.rockets[0], from = R && [R.x, R.y, R.z]; ammo = me.w.ammo[me.slot];
        const sec = T.whistle((i) => { if (i === 36) slow = G.time - t0; if (H.mode === 'game' && G.match.phase === 'end') end = { alive: me.alive, scope: H.weaponView.hand.scope, rel: !!me.w.rel, slide: me.s.sliding, hook: !!me.s.hook, more: me.w.ammo[me.slot] - ammo, still: !!R && me.w.rockets.includes(R) && Math.hypot(R.x - from[0], R.y - from[1], R.z - from[2]) < 20, calm: T.calm() }; });
        off?.(); H.input.clear();
        return { ...end, late, sec, slow, dead: !me.alive, blank: T.blank };
      }, [how, slot]);
      if (r.late.length) act.push(`${how}: ${[...new Set(r.late)].join(' und ')}`);
      if (r.slide || r.hook) act.push(`${how}: ${r.slide ? 'rutscht' : 'hängt am Haken'} weiter`);
      if (r.blank) blank.push(`${how}: ${r.blank} Bilder`);
      if (!((r.dead || r.sec > 1.9) && r.sec < 2.2 && (r.slow == null ? r.dead : r.slow > 0.1 && r.slow < 0.3))) clock.push(`${how}: ${r.sec.toFixed(2)} s, nach 0,6 s sind ${r.slow?.toFixed(2)} s gespielt`); // wer in der Pause stirbt, sieht die Wiederholung sofort
      if (r.alive && !r.dead) { // vom Haken fällt man auch mal ins Wasser
        if (r.scope) pose.push(`${how}: Fernrohr noch oben`);
        if (how === 'Schrot laden' ? r.more < 2 : r.rel) pose.push(`${how}: Nachladen steht still`); else if (how !== 'Schrot laden') for (const q of r.calm) if (!/Zielfernrohr/.test(q)) pose.push(`${how}: ${q}`);
        if (r.still) pose.push(`${how}: Rakete steht in der Luft`);
      }
      await g.play({});
    }
    ok('(js) Abpfiff: Das Bild läuft 2 s weiter, zuerst in Zeitlupe', !clock.length, clock.join('; ') || `${Object.keys(HOW).length} Zustände`);
    ok('Abpfiff: Danach kein Schuss, Schlag oder Wechsel mehr, Rutschen und Haken lösen sich', !act.length, act.join('; '));
    ok('Abpfiff: In jedem Bild genau eine Waffe', !blank.length, blank.join('; '));
    ok('(js) Abpfiff: Fernrohr ab, Magazin drin, die Rakete fliegt weiter, Waffe in Ruhe', !pose.length, pose.join('; '));

    // Fünfmal Menü und zurück, jedes Mal mitten aus etwas heraus
    const cdp = await g.page.context().newCDPSession(g.page), size = [], menu = [];
    const heap = async () => { await cdp.send('HeapProfiler.collectGarbage'); return (await cdp.send('Runtime.getHeapUsage')).usedSize / 1e6; };
    for (let i = 0; i < 5; i++) {
      await g.ev((i) => {
        T.fresh([0, 1, 2, 3, 4][i]);
        if (i === 1) T.low(); else if (i === 2) T.mouse(2); else T.mouse(0);
        T.run(0.3); HOPS.leave(); T.run(1); HOPS.advance(1 / 60);
      }, i);
      const m = await g.ev(() => ({ scope: HOPS.weaponView.scope, zoom: HOPS.weaponView.zoom }));
      if (m.scope || m.zoom < 0.99) menu.push(`Zielfernrohr ${m.scope}, Zoom ${m.zoom.toFixed(2)}`);
      await g.play({});
      const r = await g.ev(() => { T.fresh(HOPS.me.slot); T.run(0.8); HOPS.advance(1 / 60); const q = HOPS.stage.renderer.info; return { calm: T.calm(), size: [q.memory.geometries, q.memory.textures, q.programs.length, T.handlers, HOPS.scene.children.length] }; });
      for (const q of r.calm) menu.push(`Runde ${i + 1}: ${q}`);
      size.push([...r.size, await heap()]);
    }
    const a = size[1], b = size[4];
    ok('Fünfmal Menü und zurück: Hand in Ordnung, im Menü kein Zoom übrig', !menu.length, menu.join('; '));
    ok('Fünfmal Menü und zurück: nichts wächst', a.slice(0, 5).every((v, i) => b[i] <= v) && b[5] - a[5] < 3, `Netze, Texturen, Programme, Hörer, Kinder, MB: ${a.map((v) => +v.toFixed(1))} -> ${b.map((v) => +v.toFixed(1))}`);

    await g.test(async () => {
      const H = HOPS, V = H.weaponView, { World } = await import('/js/world.js'), wrong = [], after = (name) => { for (const q of T.settle()) wrong.push([q, name]); };
      const mid = [[0, () => { T.mouse(0); T.run(0.3); }], [3, () => { H.input.pitch = 0.5; T.click(); T.run(0.1); }], [2, () => { T.mouse(2); T.run(0.4); }], [1, () => { T.low(); T.run(0.4); }]];
      for (const [s, act] of mid) { T.fresh(s); act(); V.setWorld({ world: new World(H.map.solids, H.map.water?.y), map: H.map }); T.run(0.1); after('Kartenwechsel, ' + T.W[s].id); }
      V.setWorld({ world: H.world, map: H.map });
      const acts = {
        rakete: (f) => H.bus.emit('shot', { id: 'ziel', slot: 3, ox: f.s.x, oy: f.s.y + 1.6, oz: f.s.z, rays: [], n: 7, dx: 0, dy: 1, dz: 0, v: 46, life: 3.2 }), laden: (f) => { f.slot = 1; H.bus.emit('reload', { id: 'ziel', slot: 1, t: 0.3, part: 'open' }); },
        getroffen: () => { T.mouse(0); T.run(0.2); }, tot: () => H.G.damage({ from: 'me', to: 'ziel', dmg: 999, slot: 0, x: 0, y: 0, z: 0 }), schlag: () => H.bus.emit('swing', { id: 'ziel', slot: 4, t: 0.5 }),
      };
      for (const a in acts) {
        T.fresh(0); acts[a](T.enemy(6)); T.run(0.1); H.G.remove('ziel'); H.advance(1 / 60);
        if (a === 'rakete') H.bus.emit('boom', { id: 'ziel', slot: 3, n: 7, x: 0, y: 9, z: 0, r: 5, nx: 0, ny: 1, nz: 0, foot: null });
        H.bus.emit('hit', { from: 'me', to: 'ziel', dmg: 10, slot: 0, head: false, x: 0, y: 1, z: 0, dist: 5, tags: [] });
        after('Gegner verschwindet: ' + a);
      }
      T.fresh(0); T.mouse(0); T.run(0.2); for (let i = 0; i < 20; i++) V.update(1 / 60, H.me, []); V.update(1 / 60, null, []); after('leere Kämpferliste');
      T.none('Kartenwechsel, verschwundene Gegner, leere Liste', wrong, 10);
    });
    await g.test(() => {
      // Wiederholung in Zeitlupe: Wo ist die gezeichnete Rakete, wenn der Knall kommt?
      const H = HOPS, G = H.G, rockets = [], D = Math.min(25, T.far - 4);
      H.scene.traverse((o) => { if (o.name === 'fx-rakete') rockets.push(o); });
      T.fresh(3); T.enemy(D).hp = 50; T.run(1.5); H.input.pitch = -0.02; T.click(); T.run(3); T.whistle();
      let shot = null, boom = null, way = 0;
      const off = [H.bus.on('shot', (e) => { if (e.replay && e.slot === 3) shot = e; }), H.bus.on('boom', (e) => { if (e.replay) boom ??= e; })];
      for (let i = 0; i < 900 && H.mode === 'replay' && !boom; i++) {
        T.step(1 / 60);
        const m = rockets.find((q) => q.count)?.instanceMatrix.array;
        if (shot && m && !boom) way = Math.hypot(m[12] - shot.ox, m[13] - shot.oy, m[14] - shot.oz);
      }
      for (const f of off) f();
      const real = boom && Math.hypot(boom.x - shot.ox, boom.y - shot.oy, boom.z - shot.oz);
      T.ok('(js) Wiederholung in Zeitlupe: Die Rakete ist beim Knall am Ziel', boom && Math.abs(way - real) < 3, boom ? `gezeichnet ${way.toFixed(1)} m weit, Knall in ${real.toFixed(1)} m` : 'kein Knall in der Wiederholung');
    });
    await close(g);
  },

  /* ------------------------------------------------------------- Bildtakte */
  async zeit() {
    const g = await open();
    await g.test(() => {
      const H = HOPS, shots = [], wrong = [], stuck = [];
      H.bus.on('*', (e, t) => { if (e?.id === 'me' && ((t === 'shot' && e.slot !== 4) || t === 'swing')) shots.push(H.G.time); });
      let r = 1; // immer derselbe Zufall
      const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, MIX = [0.005, 0.016, 0.1];
      const takt = { 10: () => 0.1, 30: () => 1 / 30, 60: () => 1 / 60, 144: () => 1 / 144, 240: () => 1 / 240, 'gemischt 5, 16, 100 ms': () => MIX[Math.floor(rnd() * 3)] };
      let n = 0;
      for (const [name, dt] of Object.entries(takt)) for (let s = 0; s < 5; s++) {
        const W = T.W[s], where = `${W.id} bei ${name}`;
        T.fresh(s, 0.3); shots.length = 0; T.mouse(0); n++;
        const end = H.G.time + 3.2;
        for (let w = 0; H.G.time < end;) { const d = dt(); T.step(d); if (s === 2 && (w += d) > 0.05) { w = 0; T.mouse(0, false); T.mouse(0); } }
        const gaps = shots.slice(1, W.mag || 99).map((t, i) => t - shots[i]), mean = gaps.reduce((a, b) => a + b, 0) / gaps.length;
        if (!(Math.abs(mean - W.rate) < 0.0045 && Math.min(...gaps) > W.rate - 0.009 && Math.max(...gaps) < W.rate + 0.009)) wrong.push([`Abstand ${(mean * 1000).toFixed(1)} ms (${(Math.min(...gaps) * 1000).toFixed(0)} bis ${(Math.max(...gaps) * 1000).toFixed(0)}) statt ${W.rate * 1000}`, where]);
        for (const q of T.settle()) stuck.push([q, where]);
      }
      T.none('Schussabstand bei jedem Bildtakt gleich', wrong, n);
      const at = { ruhe: () => {}, feuer: () => { T.mouse(0); T.step(0.016); }, laden: () => { T.low(); T.run(0.3); }, wechsel: (s) => { T.slot((s + 1) % 5); T.step(0.016); }, gezielt: () => { T.mouse(2); T.run(0.4); } };
      for (let s = 0; s < 5; s++) for (const a in at) { T.fresh(s); at[a](s); for (const d of [3, 0.1, 0, 0.0001]) T.step(d); n++; for (const q of T.settle()) stuck.push([q, `${T.W[s].id} ${a}, 3 s Hänger`]); }
      T.none('Nach jedem Bildtakt und nach 3 s Hänger sitzt alles', stuck, n);
      // In der Pause steht die Welt. Fliegt die gezeichnete Rakete weiter, ist die echte danach unsichtbar
      const drawn = []; H.scene.traverse((o) => { if (o.name === 'fx-rakete') drawn.push(o); });
      T.fresh(3, 1.1); T.click(); T.run(0.25); H.pause(); T.run(3); H.resume(); T.run(0.05);
      const r3 = H.me.w.rockets[0], m = drawn.find((q) => q.count)?.instanceMatrix.array, gap = r3 && m ? Math.hypot(m[12] - r3.x, m[13] - r3.y, m[14] - r3.z) : NaN;
      T.ok('(js) Pause mit Rakete in der Luft: danach fliegt sie sichtbar weiter', gap < 2, !r3 ? 'keine Rakete in der Luft' : m ? `gezeichnet ${gap.toFixed(1)} m daneben` : 'nicht mehr zu sehen');
    });
    await close(g);
  },

  /* ------------------------------------------------------------- Bildmitte */
  async mitte() {
    const g = await open({ width: 640, height: 360 });
    await g.test(async () => {
      const { THREE } = await import('/js/lib.js'), H = HOPS, cam = H.camera, K = H.weaponView.hand, rig = K.models[0].root.parent, v = new THREE.Vector3(), f = new THREE.Vector3(), rng = H.G.ctx.rng, deg = 180 / Math.PI;
      const shots = [], L = H.scene.getObjectByName('fx-lights'), holes = H.scene.getObjectByName('fx-holes'), light = L.geometry.attributes.aPos.data.array, mouth = L.material.uniforms.muzzle.value;
      H.bus.on('shot', (e) => { if (e.id === 'me') shots.push(e); });
      const look = () => { cam.updateMatrixWorld(); return f.set(0, 0, -1).transformDirection(cam.matrixWorld).clone(); };
      const tan = (c) => Math.tan(c.fov * Math.PI / 360), px = (x, y, z, k) => Math.hypot(x, y) / -z / k * 360; // Bildpunkte bei 720p von der Mitte
      const point = (name) => { rig.quaternion.identity(); rig.updateMatrixWorld(true); return v.setFromMatrixPosition(K.models[H.me.slot].points[name].matrixWorld); };
      // Tempo in der Luft, vorwärts und seitwärts
      const fly = (vx, vz) => { const m = H.me.s, y = H.input.yaw; m.y += 1.5; m.vy = 3; m.ground = false; m.hopped = true; m.vx = -Math.sin(y) * vz + Math.cos(y) * vx; m.vz = -Math.cos(y) * vz - Math.sin(y) * vx; T.run(2 / 60); };
      const how = { steht: () => {}, geduckt: () => { T.hold('KeyC'); T.run(0.4); }, 'springt mit 20 m/s vorwärts': () => fly(0, 20), 'springt mit 20 m/s seitwärts': () => fly(20, 0) };

      // 1. Der Schuss geht dahin, wo eben noch die Bildmitte war. Ohne Zufall, damit die Streuung nicht stört
      const off = [], sight = [];
      let n = 0;
      H.G.ctx.rng = () => 0;
      for (const aim of [0, 1]) for (let s = 0; s < 4; s++) for (const h in how) {
        T.fresh(s); if (aim) { T.mouse(2); T.run(0.5); } how[h]();
        if (aim && s !== 2) { point('sight'); const d = px(v.x, v.y, v.z, tan(K.cam)); if (d > 1.5) sight.push([`${d.toFixed(1)} px daneben`, `${T.W[s].id} ${h}`]); }
        const mid = look(); shots.length = 0; T.click(); T.step(1 / 60); n++;
        const e = shots[0], where = `${T.W[s].id} ${aim ? 'gezielt' : 'aus der Hüfte'}, ${h}`;
        if (!e) { off.push(['schießt nicht', where]); continue; }
        if (e.v) v.set(e.dx, e.dy, e.dz); else v.set(e.rays[0].x - e.ox, e.rays[0].y - e.oy, e.rays[0].z - e.oz).normalize();
        const a = v.angleTo(mid) * deg;
        if (a > 0.06) off.push([`${a.toFixed(2)}° neben der Mitte`, where]);
      }
      H.G.ctx.rng = rng;
      T.none('Der Schuss geht genau in die Bildmitte', off, n);
      T.none('Beim Zielen steht das Visier in der Bildmitte', sight, 12);

      // 2. Durchs Zielfernrohr darf nichts das Bild vom Schuss wegschieben: Kamera gegen Auge, yaw und pitch der Logik
      const bump = {
        'Sprung und Landung': () => T.key('Space'), 'Fall aus 4 m': () => { H.me.s.y += 4; H.me.s.ground = false; }, 'Explosion 5 m daneben': () => { const m = H.me.s; H.bus.emit('boom', { id: 'x', slot: 3, n: 1, x: m.x + 5, y: m.y + 0.1, z: m.z, r: 5, nx: 0, ny: 1, nz: 0, foot: 'stone' }); },
        'Treffer mit 40 Schaden': () => H.bus.emit('hurt', { from: 'x', to: 'me', dmg: 40, hp: 60, x: 0, y: 0, z: 0 }), 'Stufe hinauf': () => { H.me.s.stepOff += 0.4; }, // so macht es move.js
      }, pushed = [];
      for (const b in bump) {
        T.fresh(2); T.mouse(2); T.run(0.5); bump[b]();
        let top = 0, high = 0;
        T.run(1.2, () => { const w = H.me.w, y = H.input.yaw + w.ky, p = H.input.pitch + w.kp; top = Math.max(top, look().angleTo(v.set(-Math.sin(y) * Math.cos(p), Math.sin(p), -Math.cos(y) * Math.cos(p)))); high = Math.max(high, Math.abs(H.me.view.y + H.me.view.eye - cam.position.y)); });
        const d = Math.tan(top) / tan(cam) * 360;
        if (d > 2 || high > 0.03) pushed.push([`${d.toFixed(0)} px verdreht (${(Math.tan(top) * 4000).toFixed(0)} cm auf 40 m), Schuss startet ${(high * 100).toFixed(0)} cm neben der Kamera`, b]);
      }
      T.none('(js) Im Zielfernrohr bleibt die Bildmitte der Schuss, höchstens 2 px und 3 cm daneben', pushed, 5);

      // 3. Feuer an der Mündung, Spur und Loch am Einschlag
      const fire = [], end = [], kind = (i) => light[i + 16], none = [];
      n = 0;
      for (const fov of [70, 105, 120]) for (let s = 0; s < 4; s++) for (const aim of [0, 1]) for (const fast of [0, 1]) {
        H.settings.fov = fov; T.fresh(s, 0.1); if (aim) { T.mouse(2); T.run(0.5); } if (fast) fly(6, 20);
        shots.length = 0; T.click(); T.step(1 / 60); n++;
        const e = shots[0], where = `${T.W[s].id} ${aim ? 'gezielt' : 'Hüfte'}, Sichtfeld ${fov}${fast ? ', 20 m/s' : ''}`, now = L.material.uniforms.now.value;
        if (!e) { none.push(['schießt nicht', where]); continue; }
        let flash = 0;
        for (let i = 0; i < light.length; i += 20) if (light[i + 17] === 1 && kind(i) !== 1 && Math.abs(light[i + 3] - now) < 1e-3) flash++;
        if (!flash && !(aim && s === 2)) none.push(['kein Feuer', where]); // im Zielfernrohr sieht man die Mündung nicht
        for (let i = 0; i < 3; i++) {
          point('muzzle'); const a = [v.x / -v.z / tan(K.cam), v.y / -v.z / tan(K.cam)], b = [mouth.x / -mouth.z / tan(cam), mouth.y / -mouth.z / tan(cam)], d = Math.hypot(a[0] - b[0], a[1] - b[1]) * 360;
          if (d > 2) { fire.push([`${d.toFixed(0)} px daneben`, where]); break; }
          T.step(1 / 60);
        }
        for (const r of e.rays) {
          const l = Math.hypot(r.x - e.ox, r.y - e.oy, r.z - e.oz), near = (x, y, z) => Math.hypot(x - r.x, y - r.y, z - r.z);
          let hole = 9, trace = 9;
          for (let i = 0; i < holes.count; i++) { const A = holes.instanceMatrix.array, o = i * 16 + 12; hole = Math.min(hole, near(A[o], A[o + 1], A[o + 2])); }
          for (let i = 0; i < light.length; i += 20) if (kind(i) === 1) { const o = light[i + 17] ? 0 : light[i + 18]; trace = Math.min(trace, near(light[i] + light[i + 4] * o, light[i + 1] + light[i + 5] * o, light[i + 2] + light[i + 6] * o)); }
          if (r.foot && r.foot !== 'body' && hole > 0.02) end.push([`Loch ${(hole * 100).toFixed(0)} cm neben dem Einschlag`, where]);
          if (l > 3 && trace > 0.02) end.push([`Spur endet ${(trace * 100).toFixed(0)} cm neben dem Einschlag`, where]);
        }
      }
      H.settings.fov = 105;
      T.none('Jeder Schuss hat Mündungsfeuer', none, n);
      T.none('Mündungsfeuer sitzt an der Mündung', fire, n);
      T.none('Leuchtspur und Loch enden am Einschlag', end, n);

      // 4. Entfernungsleiter: Fadenkreuz auf dem Kopf (1,62 m), dann stehen die Füße in 25 m am 25er Strich, bei jedem Sichtfeld
      const rung = [], mark = K.scene.children.find((o) => o.material?.uniforms?.mark).material.uniforms.mark;
      for (const fov of [70, 90, 105, 125]) {
        H.settings.fov = fov; T.fresh(2); T.mouse(2); T.run(0.5); H.advance(1 / 60);
        const feet = 1.62 / 25 / tan(cam) / 2, line = 0.18416 * mark.value;
        if (Math.abs(line / feet - 1) > 0.02) rung.push([`Strich bei ${line.toFixed(3)} statt ${feet.toFixed(3)} Bildhöhen`, `Sichtfeld ${fov}`]);
      }
      H.settings.fov = 105;
      T.none('Die Entfernungsleiter stimmt bei jedem Sichtfeld', rung, 4);

      // 5. Schmale Fenster: Die Waffe bleibt im Bild, ihr Mündungspunkt in der Welt liegt an derselben Stelle, und ab 4:3 ist alles wie immer
      const slim = [], shape = cam.aspect, wide = (w) => { cam.aspect = w; cam.updateProjectionMatrix(); };
      for (const w of [9 / 16, 4 / 5, 1, 4 / 3, 32 / 9]) for (let s = 0; s < 4; s++) {
        wide(w); T.fresh(s); H.advance(1 / 60);
        const p = point('muzzle'), x = p.x / -p.z / tan(K.cam) / w, y = p.y / -p.z / tan(K.cam), where = `${T.W[s].id} bei ${w.toFixed(2)}`;
        K.muzzle(f).project(cam);
        if (Math.abs(x) > 0.9 || Math.abs(y) > 0.9) slim.push(['Mündung nicht im Bild', where]);
        if (Math.hypot(f.x - x, f.y - y) > 0.01) slim.push(['Feuer nicht an der Mündung', where]);
        if (w > 1.3 && Math.abs(K.cam.fov - 56) > 1e-6) slim.push([`Handkamera ${K.cam.fov.toFixed(1)}°`, where]);
      }
      wide(shape);
      T.none('Auch im schmalen Fenster bleibt die Waffe im Bild', slim, 20);

      // 6. Haken mitten im Nachladen: Nach zwei Bildern ist die linke Hand am Seil, und nichts schwebt allein im Bild
      const alone = [], CARGO = ['mag', 'shell', 'mag', 'pack'], hand = K.arms.left.root, at = (o, out) => out.setFromMatrixPosition(o.matrixWorld);
      for (let s = 0; s < 4; s++) for (const t of [0.25, 0.6, 0.85]) {
        T.fresh(s); T.low(); T.run(t); T.hook();
        const m = K.models[s], part = m.parts[CARGO[s]], where = `${T.W[s].id} nach ${t} s`;
        T.run(0.6, (i) => {
          if (i === 20) T.hold('KeyE', false);
          if (i < 2) return;
          rig.quaternion.identity(); rig.updateMatrixWorld(true); at(hand, f);
          if (i === 2 && (!H.me.s.hook || f.x / -f.z / tan(K.cam) > -0.5)) alone.push([H.me.s.hook ? 'Hand nicht am Seil' : 'Haken hat nicht gefasst', where]);
          at(part, v); // die ersten 0,1 s fällt es aus dem Bild
          if (i > 6 && part.visible && Math.abs(v.y) < -v.z * tan(K.cam) && !(CARGO[s] === 'mag' && part.position.distanceTo(m.rest.mag.p) < 0.012) && at(m.grips[CARGO[s]], v).distanceTo(f) > 0.05) alone.push([`${CARGO[s]} schwebt`, where]);
        });
      }
      T.none('Haken beim Nachladen: Hand sofort am Seil, nichts schwebt', alone, 12);
    });
    await close(g);
  },

  /* ------------------------------------------------------------------ Bild */
  async bild() {
    const g = await open({ width: 840, height: 360 }); // 21:9 zeigt am meisten vom Rand
    await g.test(async () => {
      const { THREE } = await import('/js/lib.js'), H = HOPS, K = H.weaponView.hand, rig = K.models[0].root.parent, near = K.cam.near, th = Math.tan(K.cam.fov * Math.PI / 360), P = new THREE.Vector3(), nets = new Map();
      // Netzpunkte im Kameraraum, Arme mit ihren Knochen
      const points = (o) => {
        const A = o.geometry.attributes.position, I = o.geometry.index;
        let c = nets.get(o);
        if (!c) nets.set(o, c = { v: new Float32Array(A.count * 3), idx: I ? I.array : Uint32Array.from({ length: A.count }, (_, i) => i) });
        for (let i = 0; i < A.count; i++) { if (o.isSkinnedMesh) o.getVertexPosition(i, P); else P.fromBufferAttribute(A, i); P.applyMatrix4(o.matrixWorld).toArray(c.v, i * 3); }
        return c;
      };
      // Schneidet die Nahebene etwas an? Liegt etwas über dem Fadenkreuz? Sieht man das Ende eines Ärmels?
      const cross = (v, a, b) => v[a] * v[b + 1] - v[a + 1] * v[b], ball = new THREE.Sphere();
      const harmless = (o) => { // liegt ganz vor der Nahebene und neben der Blickachse
        if (o.isSkinnedMesh) return false;
        if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
        const { center: c, radius } = ball.copy(o.geometry.boundingSphere).applyMatrix4(o.matrixWorld);
        return c.z + radius < -near && Math.hypot(c.x, c.y) > radius;
      };
      const look = (aspect) => {
        const r = { cut: false, mid: false, end: false }, w = near * th * aspect, h = near * th;
        rig.quaternion.identity(); rig.updateMatrixWorld(true);
        rig.traverseVisible((o) => {
          if (!o.isMesh || o.material.depthWrite === false || harmless(o)) return;
          const { v, idx } = points(o);
          for (let t = 0; t < idx.length; t += 3) {
            const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3, za = v[a + 2] + near, zb = v[b + 2] + near, zc = v[c + 2] + near;
            if (za > 0 && zb > 0 && zc > 0) continue;
            if (za < 0 && zb < 0 && zc < 0) { if (!r.mid) { const x = cross(v, a, b), y = cross(v, b, c), z = cross(v, c, a); r.mid = (x > 0 && y > 0 && z > 0) || (x < 0 && y < 0 && z < 0); } }
            else for (const [p, q, y, z] of [[a, b, za, zb], [b, c, zb, zc], [c, a, zc, za]]) { const k = y / (y - z); if ((y < 0) !== (z < 0) && Math.abs(v[p] + (v[q] - v[p]) * k) < w && Math.abs(v[p + 1] + (v[q + 1] - v[p + 1]) * k) < h) r.cut = true; }
          }
        });
        for (const a of [K.arms.right, K.arms.left]) { if (!a.root.visible) continue; P.set(0, 0, 0.3).applyMatrix4(a.bones[2].matrixWorld); r.end ||= P.z < -near && Math.abs(P.x) < -P.z * th * aspect && Math.abs(P.y) < -P.z * th; }
        return r;
      };
      const acts = { // Dauer in s, was passiert, darf die Waffe über das Fadenkreuz?
        Ruhe: [0.2, () => {}], Dauerfeuer: [1, () => T.mouse(0), true], Nachladen: [2.6, () => T.low(), true], Ziehen: [0.6, (s) => { T.slot((s + 1) % 5); T.run(0.6); T.slot(s); }, true], Laufen: [0.6, () => T.hold('KeyW')], Sprung: [0.9, () => T.key('Space')],
        Sturz: [1.2, () => { H.me.s.y += 6; }], Rutschen: [0.8, () => { T.hold('KeyW'); T.run(0.5); T.hold('KeyC'); }], Haken: [0.5, () => { H.input.pitch = 0.4; T.hold('KeyE'); }], Mausruck: [0.4, () => { H.input.yaw += 2.5; H.input.pitch = 0.5; }], 'Mausruck zurück': [0.4, () => { H.input.yaw -= 2.5; H.input.pitch = -0.5; }],
        Raketenstoß: [0.7, () => { H.me.s.vx += 20; H.me.s.vy += 15; H.bus.emit('boom', { id: 'x', slot: 3, n: 1, x: H.me.s.x, y: H.me.s.y, z: H.me.s.z + 1, r: 5, nx: 0, ny: 1, nz: 0, foot: 'stone' }); }], Treffer: [0.3, () => H.bus.emit('hurt', { from: 'x', to: 'me', dmg: 60, hp: 40, x: 0, y: 0, z: 0 })],
        Zielen: [0.4, () => T.mouse(2), true], 'Zielen, Dauerfeuer': [1, () => { T.mouse(2); T.run(0.4); T.mouse(0); }, true],
      };
      const cut = [], mid = [], end = [];
      let n = 0;
      for (let s = 0; s < 5; s++) for (const a in acts) {
        const [sec, act, over] = acts[a], where = `${T.W[s].id} ${a}`, seen = { cut: 0, mid: 0, end: 0 };
        T.fresh(s); act(s);
        T.run(sec, (i) => { if (i % 2) return; H.me.hp = 100; const r = look(21 / 9); n++; if (r.cut) seen.cut++; if (r.mid && !over) seen.mid++; if (r.end) seen.end++; });
        if (seen.cut) cut.push([`${seen.cut} Bilder`, where]); if (seen.mid) mid.push([`${seen.mid} Bilder`, where]); if (seen.end) end.push([`${seen.end} Bilder`, where]);
      }
      T.none('Keine Waffe ragt in die Kamera', cut, n); T.none('Fadenkreuz frei beim Bewegen', mid, n); T.none('Ende des Ärmels ist nie zu sehen', end, n);
    });
    await g.test(() => {
      // Flackern: Bildpunkte, die in Ruhe mehrmals hin und her springen, als zusammenhängende Flecken
      const H = HOPS, gl = H.stage.renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, N = 6, F = Array.from({ length: N }, () => new Uint8Array(w * h * 4)), found = [];
      for (let s = 0; s < 5; s++) for (const aim of [0, 1]) {
        if (s === 4 && aim) continue;
        T.fresh(s); if (aim) T.mouse(2); T.run(1);
        H.stage.frame = 0; for (let i = 0; i < 2; i++) H.advance(1 / 60);
        for (const f of F) { H.advance(1 / 60); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, f); }
        const mark = new Uint8Array(w * h);
        for (let i = 0; i < w * h; i++) { let turns = 0, last = 0; for (let k = 1; k < N; k++) { const o = i * 4, d = (F[k][o] + F[k][o + 1] + F[k][o + 2] - F[k - 1][o] - F[k - 1][o + 1] - F[k - 1][o + 2]) / 3; if (Math.abs(d) > 14) { if (last && Math.sign(d) !== last) turns++; last = Math.sign(d); } } mark[i] = turns > 1 ? 1 : 0; }
        let big = 0, at = 0;
        for (let i = 0; i < w * h; i++) { if (!mark[i]) continue; const q = [i]; mark[i] = 0; let n = 0; while (q.length) { const j = q.pop(); n++; for (const d of [-1, 1, -w, w, -w - 1, -w + 1, w - 1, w + 1]) if (mark[j + d]) { mark[j + d] = 0; q.push(j + d); } } if (n > big) { big = n; at = i; } }
        if (big > 14) found.push([`Fleck mit ${big} Bildpunkten bei ${at % w},${h - 1 - Math.floor(at / w)}`, `${T.W[s].id}${aim ? ' gezielt' : ''}`]);
      }
      T.none('Nichts flackert, wenn man still steht', found, 9);
    });
    await close(g);
  },

  /* ------------------------------------------- Regeln, ohne Browser gerechnet */
  async logik() {
    const L = await import('../logic.js'), { World, makeBrush } = await import('../../../js/world.js'), { M, speedOf } = await import('../../../js/move.js'), { createGame } = await import('../../../js/game.js'), { createBus } = await import('../../../js/bus.js');
    const W = L.WEAPONS, SIDES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
    const body = (v) => makeBrush(v, SIDES, { foot: 'stone' }), box = (x0, y0, z0, x1, y1, z1) => body([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]]);
    const floor = box(-9e3, -1, -9e3, 9e3, 0, 9e3), ramp = (deg) => { const h = 40 * Math.tan(deg * Math.PI / 180); return body([[-60, -200, -40], [60, -200, -40], [60, -200, 40], [-60, -200, 40], [-60, h, -40], [60, h, -40], [60, -h, 40], [-60, -h, 40]]); };
    // Ein echtes Spiel mit mir bei at, Blick nach -z. foe steht still. run(Sekunden, (Tick, ich) => Eingabe)
    const arena = (solids, slot, at = [0, 0, 0], water) => {
      const bus = createBus(), log = [], world = new World(solids, water), G = createGame({ map: { solids, spawns: [{ x: 0, y: 0, z: 0, yaw: 0 }], pads: [], boosts: [], killY: water === undefined ? -300 : water - 0.4 }, world, bus, weapons: L });
      let seed = 5;
      G.ctx.rng = () => (seed = (seed * 16807) % 2147483647) / 2147483647; G.match.timed = false;
      const me = G.add({ id: 'me', name: 'Ich', kind: 'me' });
      G.spawn(me, { x: at[0], y: at[1], z: at[2], yaw: 0, fixed: true }); me.slot = slot; me.protect = 0;
      bus.on('*', (d, type) => log.push({ type, at: G.time, ...d }));
      const A = {
        G, me, log, of: (type) => log.filter((e) => e.type === type),
        foe(x, y, z) { const f = G.add({ id: 'ziel', name: 'Ziel', kind: 'net' }); G.spawn(f, { x, y, z, yaw: Math.PI, fixed: true }); f.protect = 0; return f; },
        run(sec, fn = () => null) { for (let i = 0; i < Math.round(sec / M.tick); i++) G.tick(M.tick, new Map([['me', { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1, ...fn(i, me) }]])); },
      };
      A.run(0.6);
      return A;
    };
    const none = (name, list, of, what = 'Fälle') => { const by = {}; for (const [k, v] of list) (by[k] ??= new Set()).add(v); ok(name, !list.length, (list.length ? `${list.length} von ${of}. ` : `${of} ${what}`) + Object.entries(by).map(([k, v]) => `${k}: ${[...v].slice(0, 4).join(', ')}${v.size > 4 ? ' …' : ''}`).join('; ')); };
    const press = (at, o) => (i) => ({ ...o, fireTap: i === at, fire: i === at });

    // Ganz nah, hinter mir, dünne Wand, Spawnschutz
    const miss = [], behind = [], wall = [], spared = [];
    let n1 = 0, n2 = 0, n3 = 0;
    for (const w of W) {
      for (const d of [0.05, 0.15, 0.3, 0.45, 0.6, 0.9, 1.5, 2.4]) for (const pitch of [0, -0.3]) {
        const A = arena([floor], w.slot); A.foe(0, 0, -d); A.run(1.2, press(70, { pitch, ads: true })); n1++;
        if (!A.of('hit').some((e) => e.to === 'ziel')) miss.push([w.id, `${d} m`]);
      }
      for (const d of [0.2, 0.35, 0.5, 0.65]) for (const dy of [0, 0.3]) {
        const A = arena([floor, box(-5, 0, -31, 5, 6, -30)], w.slot); A.foe(0, dy, d); A.run(1.6, press(70, { ads: true })); n2++;
        const h = A.of('hit').find((e) => e.to === 'ziel'); if (h) behind.push([w.id, `${d} m (${h.dmg} Schaden)`]);
      }
      // Containerwand, 12 cm: Ich stehe davor, der Gegner lehnt dahinter
      for (const d of [0.42, 0.8, 1.5]) for (const yaw of [0, 0.15, 0.3]) for (const pitch of [0, -0.35]) {
        const A = arena([floor, box(-8, 0, -0.12, 8, 4, 0)], w.slot, [0, 0, d]); A.foe(0, 0, -0.121 - M.r); A.run(1.2, press(70, { yaw, pitch, ads: true })); n3++;
        const h = A.of('hit').find((e) => e.to === 'ziel'); if (h) wall.push([w.id, `${d} m vor der Wand (${h.dmg} Schaden)`]);
      }
      const A = arena([floor], w.slot), f = A.foe(0, 0, -2); f.protect = 1e9; A.run(1.2, press(70, { pitch: -0.2, ads: true }));
      const e = A.of('hit').filter((q) => q.to === 'ziel').length; if (e) spared.push([w.id, `${e} Treffer gemeldet, Leben ${f.hp}`]);
    }
    none('Jede Waffe trifft auch ganz nah', miss, n1); none('Nichts trifft hinter mir', behind, n2); none('Nichts trifft durch eine 12-cm-Wand', wall, n3);
    none('Spawnschutz: kein Trefferzeichen ohne Schaden', spared, 5);

    // Raketensprung auf Schrägen und auf dem Wasser
    const low = [];
    for (const deg of [0, 15, 30, 40, 50, 60, 70]) {
      const A = arena([ramp(deg)], 3, [0, 0.05, 0]), y0 = A.me.s.y; let top = y0;
      A.run(1.6, (i, me) => { top = Math.max(top, me.s.y); return { pitch: -1.55, jumpTap: i === 2, jump: i >= 2 && i < 10, fire: i >= 3 && i < 6, fireTap: i === 3 }; });
      if (top - y0 < 6) low.push([`${deg}°`, `${(top - y0).toFixed(1)} m hoch`]);
    }
    none('Raketensprung trägt auf jeder Schräge über 6 m', low, 7);
    {
      const A = arena([box(-9e3, -9, 5, 9e3, 0, 9e3)], 3, [0, 0, 6], -2.2); let hit = null;
      A.run(1.5, (i, me) => { me.s.x = 0; me.s.y = 1; me.s.z = 0; me.s.vx = me.s.vy = me.s.vz = 0; hit ??= A.of('boom')[0]; return { pitch: -1.2, fire: i < 3, fireTap: i === 0 }; });
      ok('Raketen platzen auf dem Wasser', hit && hit.y > -3, hit ? `Knall bei y = ${hit.y}` : `nach 1,5 s noch unterwegs, y = ${A.me.w.rockets[0]?.y.toFixed(0)}`);
    }
    // Echte Karte: Kugeln enden auf dem, was man sieht. Raketen dicht an Wänden und Kanten fliegen so weit, wie das Fadenkreuz zeigt
    {
      const map = (await import('../../../js/map.js')).buildMap(), world = new World(map.solids, map.water?.y), skew = [], stray = [], N = 6000;
      for (const b of map.solids) b.faces.forEach((f, i) => { const v = b.verts[f[0]], P = b.planes.subarray(i * 4), d = P[3] - P[0] * v[0] - P[1] * v[1] - P[2] * v[2]; if (d > 0.02) skew.push([`Kugeln enden ${d.toFixed(2)} m vor der gezeichneten Fläche`, `Körper ab ${b.min.map(Math.round).join('/')}`]); });
      none('(js) Karte: Kugeln enden an der gezeichneten Fläche', skew, map.solids.length, 'Körper');
      let r = 7;
      const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647;
      for (let n = 0; n < N;) {
        const p = map.spawns[Math.floor(rnd() * map.spawns.length)], a = rnd() * 6.283, y = p.y + M.eye, t = world.ray(p.x, y, p.z, Math.cos(a), 0, Math.sin(a), 60).t - M.r - rnd() * 0.1;
        if (!(t > 0.5 && t < 60)) continue;
        const b = a + (rnd() < 0.5 ? 1 : -1) * (Math.PI / 2 - (rnd() - 0.3) * 0.7), up = (rnd() - 0.5) * 0.6, x = p.x + Math.cos(a) * t, z = p.z + Math.sin(a) * t, dx = Math.cos(b) * Math.cos(up), dy = Math.sin(up), dz = Math.sin(b) * Math.cos(up);
        const sea = map.water && dy < 0 ? (map.water.y - y) / dy : 147, far = Math.min(world.ray(x, y, z, dx, dy, dz, 147).t, sea, 147), w = L.newWeapons(), me = { id: 'me', slot: 3, alive: true, s: { x, y: p.y, z, vx: 0, vy: 0, vz: 0, h: M.tall }, w };
        let way = 147;
        w.rockets.push({ n: 1, slot: 3, x, y, z, dx, dy, dz, t0: 0 }); n++;
        for (let i = 0; i < 450 && w.rockets.length; i++) L.tick(me, {}, M.tick, { world, fighters: [me], rng: rnd, time: i * M.tick, emit: (type, e) => { if (type === 'boom') way = Math.min(147, Math.hypot(e.x - x, e.y - y, e.z - z)); } }); // nach 147 m verglüht sie von selbst
        if (Math.abs(way - far) > 0.6) stray.push([way > far ? 'fliegt durch eine Wand' : 'platzt zu früh', `${x.toFixed(0)}/${y.toFixed(0)}/${z.toFixed(0)} nach ${dx.toFixed(2)}/${dy.toFixed(2)}/${dz.toFixed(2)}`]);
      }
      none('Raketen dicht an Kanten: fliegen so weit, wie das Fadenkreuz zeigt', stray, N, 'Raketen');
    }
    // Wildes Drücken: Munition nie geschenkt, Abstand nie zu kurz, Rakete genau ein Knall
    {
      const cheat = [], last = [], empty = [], A = arena([floor], 0); let r = 3, t = 0, held = {};
      const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, shot = (e) => {
        const w = W[e.slot], me = A.me;
        if (last[e.slot] !== undefined && A.G.time - last[e.slot] < w.rate - 0.009) cheat.push([`${w.id} schießt nach ${(A.G.time - last[e.slot]).toFixed(3)} s`, `statt ${w.rate}`]);
        if (empty[e.slot] !== undefined) { const need = w.shell ? w.reload + w.shell * 0.6 : w.reload; if (w.mag && A.G.time - empty[e.slot] < need - 0.02) cheat.push([`${w.id} lädt in ${(A.G.time - empty[e.slot]).toFixed(2)} s`, `statt ${need.toFixed(2)}`]); empty[e.slot] = undefined; }
        last[e.slot] = A.G.time; if (w.mag && me.w.ammo[e.slot] === 0) empty[e.slot] = A.G.time;
      };
      const seen = () => { while (t < A.log.length) { const e = A.log[t++]; if (e.type === 'shot' && e.slot !== 4) shot(e); } };
      A.run(600, (i, me) => { seen(); me.hp = 100; me.s.x = me.s.z = 0; if (i % 9 === 0) held = { fire: rnd() < 0.8, ads: rnd() < 0.3, reload: rnd() < 0.03, slot: rnd() < 0.04 ? Math.floor(rnd() * 5) : -1, pitch: rnd() * 1.4 }; return { ...held, slot: i % 9 ? -1 : held.slot, fireTap: i % 9 === 0 && held.fire }; });
      A.run(4); seen();
      const ro = A.log.filter((e) => e.type === 'shot' && e.slot === 3).length, bo = A.of('boom').length;
      if (ro !== bo) cheat.push(['Raketen und Explosionen', `${ro} gegen ${bo}`]);
      if (A.me.w.ammo.some((a, i) => a < 0 || a > W[i].mag)) cheat.push(['Munition', A.me.w.ammo.join()]);
      none('10 Minuten wildes Drücken: keine geschenkte Munition, kein Schuss zu früh', cheat, A.of('shot').length, 'Schüsse');
    }
    // Rückstoß als Dauerantrieb: rückwärts hüpfen und nur schießen
    const fast = [];
    for (const [slot, pitch] of [[1, 0], [1, -0.5], [2, 0], [3, -0.9]]) {
      const A = arena([floor], slot); let sum = 0, n = 0;
      A.run(40, (i, me) => { me.hp = 100; sum += speedOf(me.s); n++; return { f: -1, jump: true, jumpTap: me.s.ground, fire: true, fireTap: i % 10 === 0, pitch }; });
      fast.push(`${W[slot].id} ${(sum / n).toFixed(1)}`);
    }
    console.log(`     nur zur Info: Schnitt in m/s, wer 40 s rückwärts hüpft und dabei schießt: ${fast.join(', ')} (Laufen ${M.run})`);
    // Kommt die Härte der Landung an? Davon leben Waffe, Kamera, Staub und Klang
    const soft = [];
    for (const h of [1, 2, 4, 8]) for (let k = 0; k < 10; k++) { const A = arena([floor], 0); A.me.s.y = h + k * 0.013; A.me.s.ground = false; A.log.length = 0; A.run(1.6); const v = A.log.find((e) => e.type === 'move' && e.what === 'land')?.v ?? 0, real = Math.sqrt(2 * M.gravity * h); if (v < real / 2) soft.push([`${h} m`, `${v.toFixed(1)} statt ${real.toFixed(0)} m/s`]); }
    none('(js) Die Landung meldet ihre Härte', soft, 40);
  },

  /* ----------------------------------------------------------------- Klang */
  // Läuft in Echtzeit, denn Web Audio kennt keine andere
  async klang() {
    const g = await ears();
    await g.test(async () => {
      const H = HOPS, S = H.sound, late = () => S.voices.filter((v) => T.audio.currentTime > v.t0 + v.dur + 0.4).map((v) => v.name);
      let most = 0;
      const heard = new Set(), count = () => { most = Math.max(most, S.voices.length); for (const v of S.voices) heard.add(v.name + (v.own ? '' : ' fremd')); };
      T.fresh(); const foe = T.enemy(5);
      // Der Gegner läuft auf der Stelle hin und her, dabei schieße ich mit allem
      const stroll = () => { count(); foe.s.ground = true; foe.s.vx = 8; foe.s.x += 0.12 * Math.sign(Math.sin(performance.now() / 300)); foe.view.x = foe.s.x; };
      for (let s = 0; s < 5; s++) { T.slot(s); await T.live(0.45, stroll); T.mouse(0); await T.live(0.3, stroll); T.mouse(0, false); T.key('KeyR'); await T.live(0.35, stroll); }
      H.input.clear(); T.hold('KeyW'); await T.live(0.8, stroll); T.key('Space'); await T.live(0.4, stroll); H.input.clear();
      const need = ['ar.shot', 'shotgun.shot', 'sniper.shot', 'rocket.shot', 'melee.swing', 'jump'].filter((n) => !heard.has(n));
      T.ok('Alle Waffen und der Sprung sind zu hören', !need.length, need.length ? 'fehlt: ' + need.join(', ') : `${heard.size} Klänge, höchstens ${most} Stimmen`);
      const steps = [...heard].filter((n) => n.startsWith('step.'));
      T.ok('Schritte: meine und die vom Gegner', steps.some((n) => n.endsWith('fremd')) && steps.some((n) => !n.endsWith('fremd')), steps.join(', ') || 'keine');
      await T.live(4.5);
      T.ok('Nach 5 s Ruhe hängt keine Stimme und keine Schleife', !late().length && !T.loops().length, [...late(), ...T.loops()].join(', '));
      // Tab im Hintergrund, mitten im Rutschen und Schießen
      T.fresh(0); T.slide(); T.mouse(0); await T.live(0.4);
      const show = (hidden) => { if (hidden) Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); else delete document.hidden; document.dispatchEvent(new Event('visibilitychange')); };
      show(true); await new Promise((r) => setTimeout(r, 500));
      const state = T.audio.state, keys = [...H.input.down];
      T.ok('Tab weg: Ton steht, keine Taste klemmt', state !== 'running' && !keys.length, `Ton ${state}, Tasten [${keys}]`);
      for (let i = 0; i < 3; i++) T.step(0.1);
      show(false); await T.live(3.5);
      T.ok('Tab wieder da: Ton läuft, nichts hängt', T.audio.state === 'running' && !late().length && !T.loops().length, `Ton ${T.audio.state} ${[...late(), ...T.loops()].join(', ')}`);
    });
    await close(g);
  },
  async schleifen() {
    const g = await ears();
    await g.test(async () => {
      const H = HOPS, hang = [], dumb = [], heard = new Set();
      let foe = null, n = 0, old = null, quiet = [];
      const live = (sec) => T.live(sec, () => { if (!foe) return; const m = foe.s; m.sliding = m.ground = true; m.h = 1; m.vx = 9; if (H.mode === 'game' && H.G.match.phase === 'play') m.x += 0.02; foe.view.x = m.x; }); // rutscht neben mir, bis zum Abpfiff
      const gone = () => { if (foe) H.G.remove(foe.id); foe = null; };
      T.fresh(); foe = T.enemy(5, 'weg'); await live(0.5);
      const on = T.loops(); gone(); await live(1.5);
      T.ok('Gegner verschwindet beim Rutschen: seine Schleife geht aus', on.length && !T.loops().length, `vorher [${on}], 1,5 s danach [${T.loops()}]`);
      const ride = {
        rutschen: async () => { T.fresh(3); foe = T.enemy(5, 'g' + n++); H.input.pitch = 0.9; T.click(); T.run(1 / 60); T.slide(); await live(0.4); }, // dazu eine Rakete in der Luft und ein Gegner, der neben mir rutscht
        haken: async () => { T.fresh(4); T.hook(); await live(0.3); },
      };
      const stop = { Tod: () => { gone(); T.die(); }, Pause: () => H.pause(), Menü: () => H.leave(), Rundenende: async () => { H.G.match.left = 0.001; for (let i = 0; i < 30 && (!i || H.mode === 'game'); i++) { quiet = T.loops(old).filter((l) => l !== 'wind.loop' || H.speedOf(H.me.s) < 9); await live(0.1); } } }; // alle Tasten bleiben unten, quiet = was kurz vor der Siegerehrung noch läuft. Wer dann noch fliegt, hört zu Recht Wind
      for (const r in ride) for (const end in stop) {
        if (H.mode !== 'game') { await H.play({ bots: 0 }); await live(0.1); }
        old = new Set(LIVE); quiet = []; // was vorher schon hing, zählt nicht noch einmal
        let on = [];
        for (let k = 0; k < 3 && !on.length; k++) { gone(); await ride[r](); on = T.loops(old); } // hängt der Rechner, ist der Haken schon wieder los
        if (!on.length) dumb.push(r);
        for (const l of on) heard.add(l);
        await stop[end](); await live(1.1);
        const left = [...new Set([...quiet, ...T.loops(old)])].filter((l) => !(end === 'Tod' && l === 'rocket.fly')); // meine Rakete fliegt noch
        if (left.length) hang.push([left.join(' und '), `${r} > ${end}`]);
        gone();
      }
      T.none('Schleifen sind 1,1 s nach Tod, Pause, Menü und Rundenende aus', hang, 8);
      T.ok('Vorher liefen sie auch', !dumb.length, dumb.length ? 'stumm: ' + dumb.join(', ') : [...heard].join(', '));
    });
    await close(g);
  },

  /* ------------------------------------------------------------ Spielarten */
  // Heiße Kartoffel und Scheibenjagd nach ihren echten Regeln: Zu jedem Ereignis gehört ein Klang, und der Knall ist auch zu sehen
  async spielarten() {
    const g = await ears();
    const ready = (what, names) => g.page.waitForFunction((l) => { T.step(1 / 60); return l.every((n) => HOPS.sound.has(n)); }, names, { timeout: 35000, polling: 100 }).catch(async () => ok(`${what}: Klänge sind nach 35 s gerechnet`, false, 'fehlt: ' + await g.ev((l) => l.filter((n) => !HOPS.sound.has(n)).join(', '), names)));
    await g.ev(() => { // T.hear(typ, ereignis => Namen): Fängt mit jedem Ereignis etwas davon neu an?
      T.hear = (type, names) => {
        const mute = [], n = {}, old = new WeakSet(HOPS.sound.voices);
        const off = HOPS.bus.on(type, (e) => { n[e.what] = (n[e.what] ?? 0) + 1; for (const l of names(e)) if (!HOPS.sound.voices.some((v) => l.split('|').includes(v.name) && !old.has(v))) mute.push([l, `${e.what} ${n[e.what]}`]); for (const v of HOPS.sound.voices) old.add(v); });
        return { mute, n, off, get sum() { return Object.values(n).reduce((x, y) => x + y, 0); } };
      };
    });
    await g.play({ map: 'kranplatz', rules: 'kartoffel', bots: 4 });
    await ready('Heiße Kartoffel', ['light', 'pass', 'mine', 'free', 'tick', 'hot', 'fuse', 'boom'].map((n) => 'potato.' + n));
    await g.test(async () => {
      const H = HOPS, G = H.G, S = H.sound, B = H.weaponView.fx.boom, P = G.mode.potatoes[0], boom = B.boom, me = H.me; let seen = 0, bangs = 0, fuse = 0, wrong = 0;
      S.play('potato.fuse', { gain: 0.05 }); const wick = S.voices.at(-1).src.buffer; S.voices.at(-1).src.stop();
      const hiss = () => [...LIVE].some((q) => q.buffer === wick && !(q.endsAt <= T.audio.currentTime + 0.05));
      B.boom = function (e) { if (e.n < 0) seen++; return boom.apply(this, arguments); };
      const off = H.bus.on('boom', (e) => { if (e.n < 0 && !e.replay) bangs++; }), h = T.hear('potato', (e) => [{ get: 'potato.light', pass: 'potato.pass', tick: 'potato.tick|potato.hot', boom: 'potato.boom' }[e.what],
        ...(e.what !== 'tick' && e.what !== 'boom' && e.to === 'me' ? ['potato.mine'] : []), ...(e.what === 'pass' && e.from === 'me' ? ['potato.free'] : [])]);
      // Alle bleiben in Hörweite, hoch über der Karte, damit nichts dazwischensteht. next bekommt sie als Nächster in die Hand gedrückt
      let next = null; const spot = { x: me.s.x, y: H.map.max[1] + 12, z: me.s.z }, step = () => {
        const c = G.byId.get(P.by); fuse += hiss();
        for (const [i, f] of G.fighters.entries()) { f.protect = 0; f.s.vx = f.s.vy = f.s.vz = 0; f.s.x = spot.x + i * 4; f.s.y = spot.y; f.s.z = spot.z; if (c && f.id === next && f !== c) f.s.x = spot.x + G.fighters.indexOf(c) * 4 + 0.8; }
      };
      const until = async (sec, fn) => { for (let t = 0; t < sec && !fn(); t += 0.1) await T.live(0.1, step); return fn(); };
      P.t = 0.05; await until(2, () => P.by);
      const first = P.by, bot = G.fighters.find((f) => f.id !== 'me' && f.id !== first).id;
      if (first !== 'me') { next = 'me'; if (!await until(4, () => P.by === 'me')) wrong++; }
      next = bot; if (!await until(4, () => P.by === bot)) wrong++;
      next = null; await T.live(1.2, step); const lit = hiss(); P.left = 2; await until(5, () => bangs); await T.live(1.2, () => { P.t = 9; step(); });
      T.ok('Heiße Kartoffel: anzünden, weitergeben, ticken, platzen', !wrong && h.n.get && h.n.pass && h.n.tick > 3 && h.n.boom, JSON.stringify(h.n));
      T.none('Heiße Kartoffel: jedes Ereignis klingt', h.mute, h.sum);
      T.ok('Der Docht zischt beim Träger und ist nach dem Knall aus', lit && fuse > 20 && !hiss(), `${fuse} Bilder lang, danach ${hiss() ? 'an' : 'aus'}`);
      T.ok('Der Knall der Kartoffel ist zu sehen', bangs === 1 && seen === bangs, `${seen} von ${bangs} gezeichnet`);
      h.off?.(); off?.(); B.boom = boom;
    });
    await g.play({ map: 'kranplatz', rules: 'scheiben', bots: 0 });
    await ready('Scheibenjagd', ['hit', 'bull', 'air', 'split', 'next', 'gold', 'silber', 'bronze', 'record'].map((n) => 'target.' + n));
    await g.test(async () => {
      const H = HOPS, D = H.G.mode.discs, of = D.list.length;
      const h = T.hear('target', (e) => (e.what === 'hit' ? ['target.hit', ...(e.bull ? ['target.bull'] : []), ...(e.air ? ['target.air'] : []), ...(e.n % 5 === 0 && e.n < e.of ? ['target.split'] : [])] : e.what === 'next' ? ['target.next'] : ['target.' + e.medal, ...(e.record ? ['target.record'] : [])]));
      for (let i = 0; i < of; i++) { // jede zweite genau in die Mitte
        const q = D.up[0], o = { x: q.x, y: q.y + (i % 2 ? 0.25 : 0), z: q.z };
        H.me.hp = 100; H.bus.emit('shot', { id: 'me', slot: 0, ox: H.me.s.x, oy: H.me.s.y + 1.62, oz: H.me.s.z, rays: [{ ...o, nx: 0, ny: 1, nz: 0, foot: 'metal' }] }); await T.live(0.25);
      }
      T.ok('Scheibenjagd: alle Scheiben und das Ziel melden sich', h.n.hit === of && h.n.next === of - 1 && h.n.done === 1, JSON.stringify(h.n));
      T.none('Scheibenjagd: jedes Ereignis klingt', h.mute, h.sum); h.off?.();
    });
    await close(g);
  },

  /* --------------------------------------------------------- Klänge an Orten */
  // Kneipe, Kapitän, Katze und Co.: Neben jedem Eintrag aus PLACES[karte].spots stehen und horchen, ob genau der klingt. Seltenes (every) meldet sich, sobald ich in Hörweite bin, nach dem Laden der Karte frühestens nach 2 bis 4 s
  async orte() {
    const { PLACES } = await import('../sound/places.js'), g = await ears();
    for (const map of ['kranplatz', 'nacht']) {
      const spots = PLACES[map].spots, names = [...new Set(spots.map((s) => s.name))];
      await g.play({ map, rules: 'ffa', bots: 0 });
      await g.page.waitForFunction((l) => { T.step(1 / 60); return l.every((n) => HOPS.sound.has(n)); }, names, { timeout: 35000, polling: 100 }).catch(async () => ok(`${map}: Klänge sind nach 35 s gerechnet`, false, 'fehlt: ' + await g.ev((l) => l.filter((n) => !HOPS.sound.has(n)).join(', '), names)));
      await g.test(async ({ map, spots, names }) => {
        const H = HOPS, S = H.sound, W = H.world, me = H.me, { M } = await import('/js/move.js'), buf = new Map(), kind = new Map(), called = new Set(), mute = [], alien = [], far = [], hang = [], low = { v: 9 };
        const away = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z), ear = () => H.camera.position, where = (s) => `${s.name} bei ${s.at.map((v) => Math.round(v)).join('/')}`, is = (s, q) => s.name === q.name && Math.hypot(q.x - s.at[0], q.y - s.at[1], q.z - s.at[2]) < 0.3;
        for (const n of names) { S.play(n, { gain: 0.2 }); const v = S.voices.findLast((q) => q.name === n); if (!v) { mute.push(['lässt sich nicht anspielen', n]); continue; } buf.set(v.src.buffer, n); kind.set(n, v.kind); v.src.stop(); }
        // Welche Schleifen laufen gerade an einem Ort, wo und wie laut? Von der Quelle weiter bis zu ihrem Platz im Raum. Was schon ausgeblendet wird, zählt nicht mehr
        const placed = () => [...LIVE].flatMap((q) => { let n = q, v = 1; for (let i = 0; i < 4 && n && !n.positionX; i++) { if (n instanceof GainNode) v *= n.gain.value; n = n.to; } return n?.positionX && q.endsAt === undefined ? [{ name: buf.get(q.buffer) ?? 'fremde Schleife', x: n.positionX.value, y: n.positionY.value, z: n.positionZ.value, v }] : []; });
        const listen = () => { for (const v of S.voices) if (v.pos) for (const s of spots) if (s.every && is(s, { name: v.name, x: v.pos.x, y: v.pos.y, z: v.pos.z })) called.add(s); };
        const check = (on, at) => { // Nichts klingt an einem fremden Ort, doppelt oder über seine Reichweite hinaus
          on.forEach((q, i) => { const s = spots.find((e) => is(e, q)), d = away(q, ear()); if (!s || on.findIndex((e) => is(s, e)) !== i) alien.push([`${q.name} ${s ? 'doppelt' : 'gehört da nicht hin'}`, at]); if (d > kind.get(q.name)?.max) far.push([`${q.name} noch aus ${d.toFixed(0)} m`, at]); });
        };
        // Der niedrigste freie Boden 1,5 bis 5 m daneben, wenn es geht mit Sicht auf den Klang
        const stand = ([x, y, z]) => {
          const sea = (H.map.water?.y ?? -99) + 0.4; let best = null;
          for (let d = 1.5; d <= 5; d += 0.5) for (let k = 0; k < 24; k++) {
            const px = x + Math.cos(k * Math.PI / 12) * d, pz = z + Math.sin(k * Math.PI / 12) * d;
            for (let top = y + 2.5, i = 0; i < 8; i++) {
              const R = W.ray(px, top, pz, 0, -1, 0, 40), py = top - R.t, flat = R.ny > 0.8; if (!R.brush || py < sea) break;
              top = py - 0.05; if (!flat || W.solid(px, py + 0.02, pz, M.r, M.tall)) continue;
              const ey = py + M.eye, l = Math.hypot(px - x, ey - y, pz - z), q = Math.min(0.6, l / 2) / l, sees = W.sees(px, ey, pz, x + (px - x) * q, y + (ey - y) * q, z + (pz - z) * q);
              if (!best || sees > best.sees || (sees === best.sees && py < best.y - 0.01)) best = { x: px, y: py, z: pz, sees, l };
            }
          }
          return best;
        };
        for (const s of [...spots].sort((a, b) => !!b.every - !!a.every)) {
          const p = stand(s.at); if (!p) { mute.push(['kein Platz zum Stehen', where(s)]); continue; }
          H.G.match.left = 300; H.G.spawn(me, { x: p.x, y: p.y + 0.02, z: p.z, yaw: Math.atan2(p.x - s.at[0], p.z - s.at[2]), fixed: true });
          if (s.every) { for (let i = 0; i < 25 && !called.has(s); i++) await T.live(0.2, listen); if (!called.has(s)) mute.push(['meldet sich 5 s lang nicht', where(s)]); continue; }
          let v = 0, on = []; for (let i = 0; i < 6 && v < 0.01; i++) { await T.live(0.3, listen); on = placed(); v = on.find((q) => is(s, q))?.v ?? 0; } // blendet weich ein
          if (v < 0.01) mute.push([`still, ${p.l.toFixed(1)} m daneben`, where(s)]); else if (v < low.v) Object.assign(low, { v, s: where(s) });
          check(on, 'neben ' + where(s));
        }
        // Pause mitten in der Kneipe, Menü, und weit weg von allem
        const home = spots.find((s) => s.name === 'amb.party'), late = () => S.voices.filter((v) => T.audio.currentTime > v.t0 + v.dur + 0.4).map((v) => v.name), p = stand(home.at);
        H.G.spawn(me, { ...p, yaw: 0, fixed: true }); await T.live(0.6); H.pause(); await T.live(1); check(placed(), 'Pause'); if (H.mode !== 'pause') hang.push(['keine Pause', H.mode]);
        H.resume(); const s = me.s, up = H.map.max[1] + 150; await T.live(1.4, () => { s.x = s.z = 0; s.y = up; s.vx = s.vy = s.vz = 0; }); for (const q of placed()) hang.push([`${q.name} klingt weiter`, `${(up - q.y).toFixed(0)} m darüber`]);
        H.leave(); await T.live(1.4); check(placed(), 'Menü'); for (const n of late()) hang.push([`${n} hängt`, 'Menü']);
        T.none(`${map}: An jedem Ort klingt, was dort wohnt`, mute, spots.length, `Orte, am leisesten ${low.s} (${(20 * Math.log10(low.v)).toFixed(0)} dB)`);
        T.none(`${map}: Nichts klingt am falschen Ort, doppelt oder über seine Reichweite hinaus`, [...alien, ...far], spots.length + 2, 'Standplätze');
        T.none(`${map}: Weit weg, nach der Pause und im Menü hängt nichts`, hang, 3);
      }, { map, spots, names });
    }
    await close(g);
  },

  /* ------------------------------------------------------------------ Affe */
  // Drückt 20 s lang wild alles, gegen sieben Bots, mit gemischten Bildzeiten. Jeder Schuss, Treffer und Knall wird nachgerechnet
  async affe(seconds = 20) {
    const g = await open({ bots: 7 });
    const seed = Math.floor(Math.random() * 1e6) + 1;
    const sum = await g.test(([sec, seed]) => {
      const H = HOPS, G = H.G, W = T.W, V = H.weaponView, wrong = {}, note = (k, v) => (wrong[k] ??= []).push(v), who = (id) => G.byId.get(id);
      const last = new Map(), drawn = new Map(), open = new Map(), max = W.map((w) => Math.ceil(Math.max(w.dmg * w.head * Math.max(1, w.rays), w.rocket ? w.dmg : 0, w.melee ? w.dmg * w.melee.backstab : 0)));
      let shots = 0, hits = 0, up = 0, down = 0, bang = -9;
      H.bus.on('*', (e, type) => {
        const now = G.time, w = W[e.slot], f = who(e.id);
        if (type === 'switch') drawn.set(e.id, now);
        if (type === 'boom') { down++; open.set(e.id, { at: now, to: new Set(), slot: 3 }); if (Math.hypot(e.x - H.me.s.x, e.z - H.me.s.z) < 14) bang = now; }
        if (type === 'shot' && e.slot === 4) open.set(e.id, { at: now, to: new Set(), slot: 4, o: e }); // der Schlag selbst zählt bei swing
        else if (type === 'shot' || type === 'swing') {
          const k = `${e.id}/${e.slot}`, l = last.get(k), d = drawn.get(e.id);
          shots++; last.set(k, now);
          if (l !== undefined && f.spawnT < l && now - l < w.rate - 0.009) note('Schuss zu früh', `${w.id} nach ${(now - l).toFixed(3)} s`);
          if (d !== undefined && f.spawnT < d && now - d < w.draw - 0.01) note('Schuss, bevor sie gezogen ist', w.id);
          if (f.w.rel) note('Schuss beim Nachladen', w.id);
          if (e.slot === 3) up++; else open.set(e.id, { at: now, to: new Set(), slot: e.slot, o: e });
        }
        if (type === 'hit') {
          const s = open.get(e.from), a = who(e.from), b = who(e.to);
          hits++;
          if (s?.at !== now || s.slot !== e.slot) { if (e.slot !== 4 || a.slot === 4) note('Treffer ohne Schuss', w.id); return; } // ein begonnener Schlag trifft noch, wenn die Zange schon weg ist, dann ohne shot
          if (s.to.has(e.to)) note('zwei Treffer pro Schuss', w.id);
          s.to.add(e.to);
          if (!(e.dmg >= 1 && e.dmg <= max[e.slot])) note('Schaden unmöglich', `${w.id} ${e.dmg}`);
          if (!s.o) return;
          const d = [e.x - s.o.ox, e.y - s.o.oy, e.z - s.o.oz], n = Math.hypot(...d);
          const blocked = (x, y, z) => H.world.ray(s.o.ox + x, s.o.oy + y, s.o.oz + z, d[0] / n, d[1] / n, d[2] / n, n - 0.05).brush, mm = 0.002; // Ereignisse sind auf Millimeter gerundet: Wer eine Kante streift, hat 2 mm daneben freie Bahn
          if (n > 0.3 && [[0, 0, 0], [mm, 0, 0], [-mm, 0, 0], [0, mm, 0], [0, -mm, 0], [0, 0, mm], [0, 0, -mm]].every((q) => blocked(...q))) note('Treffer durch eine Wand', `${w.id} auf ${n.toFixed(1)} m`);
          // n = 0: Der Strahl beginnt schon in ihm. Dann muss er davor stehen, und zwar in Richtung des Strahls (steil nach unten ist das nicht immer die Blickrichtung).
          // Kommt der Strahl von außen, zählt der Treffer immer: Rutscht einer unter mir durch, liegen seine Beine noch vor mir und seine Mitte schon dahinter
          const ahead = (e.dx * (b.s.x - a.s.x) + e.dz * (b.s.z - a.s.z)) / (Math.hypot(e.dx, e.dz) || 1);
          if (!n && ahead < -0.1) note('Treffer hinter dem Schützen', `${w.id}, Gegner ${(-ahead * 100).toFixed(0)} cm hinter mir`);
        }
      });
      let r = seed;
      const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, KEYS = ['KeyW', 'KeyW', 'KeyW', 'KeyA', 'KeyD', 'KeyS', 'Space', 'KeyC', 'KeyE', 'Mouse0', 'Mouse0', 'Mouse0', 'Mouse2'], DT = [1 / 60, 1 / 60, 1 / 60, 1 / 144, 1 / 30, 0.1, 0.005];
      const held = new Map(), let_go = () => { for (const k of held.keys()) down1(k, false); held.clear(); }, down1 = (k, on) => (k.startsWith('Mouse') ? T.mouse(+k[5], on) : T.hold(k, on));
      let t = 0, next = 12, turn = 0, calm = 0;
      T.blank = 0;
      for (const t0 = performance.now(); performance.now() - t0 < sec * 1000;) {
        const dt = DT[Math.floor(rnd() * DT.length)]; t += dt;
        for (const [k, end] of held) if (t > end) { held.delete(k); down1(k, false); }
        if (rnd() < dt * 9) { const k = KEYS[Math.floor(rnd() * KEYS.length)]; if (!held.has(k)) { held.set(k, t + rnd() * 1.3); down1(k, true); } }
        if (rnd() < dt * 1.2) { const q = rnd(); if (q < 0.5) T.slot(Math.floor(rnd() * 5)); else if (q < 0.7) T.key('KeyQ'); else for (let i = 0, n = 1 + rnd() * 4; i < n; i++) T.wheel(q < 0.85 ? 100 : -100); }
        if (rnd() < dt * 0.7) T.key('KeyR');
        turn = (turn + (rnd() - 0.5) * dt * 40) * Math.exp(-3 * dt); H.input.yaw += turn * dt; H.input.pitch = Math.max(-1.5, Math.min(1.5, H.input.pitch * (1 - dt / 2) + (rnd() - 0.5) * dt * 3));
        if (G.match.left < 60) G.match.left = 300;
        T.step(dt);
        for (const f of G.fighters) { if (f.w.ammo.some((a, i) => a < 0 || a > W[i].mag)) note('Munition', `${f.id} ${f.w.ammo}`); if (!Number.isFinite(f.s.x + f.s.y + f.s.z + f.hp)) note('NaN im Spiel', f.id); }
        const p = V.hand.models[H.me.slot].root.position; if (!Number.isFinite(p.x + p.y + p.z)) note('NaN in der Hand', 1);
        if (t < next) continue;
        // Zwischendurch alles loslassen: Sitzt die Waffe wieder? Nur wenn mich gerade nichts umwirft
        next = t + 12; let_go(); T.step(1 / 60); H.input.clear(); H.input.pitch = 0; turn = 0;
        const safe = () => { H.me.hp = 100; H.me.protect = G.time + 1; };
        T.run(2, safe); for (let i = 0; i < 60 && H.me.w.rel; i++) T.run(0.1, safe); T.run(1.2, safe);
        const s = H.me.s;
        if (H.me.alive && s.ground && Math.hypot(s.vx, s.vz) < 0.2 && G.time - H.me.spawnT > 2 && G.time - bang > 1.5) { calm++; for (const q of T.calm()) note('Hand nicht in Ruhe', q); }
      }
      G.match.left = 300; H.input.clear(); T.run(4);
      if (Math.abs(up - down) > 3) note('Raketen und Explosionen', `${up} gegen ${down}`);
      if (T.blank) note('Bilder ohne genau eine Waffe', T.blank);
      const all = Object.entries(wrong);
      T.ok('Wildes Spiel: jeder Schuss, Treffer und Knall stimmt', !all.length, all.map(([k, v]) => `${k} (${v.length}x, z. B. ${v[0]})`).join('; '));
      return `${t.toFixed(0)} s gespielt, ${shots} Schüsse, ${hits} Treffer, ${down} Explosionen, ${calm}x Ruhe geprüft`;
    }, [seconds, seed]);
    console.log(`     ${sum}, Zufall ${seed}`);
    await close(g);
  },

  /* ------------------------------------------------- Ereignisse vom Netz */
  async netz() {
    const g = await open({ bots: 2 });
    const r = await g.ev(async () => {
      const H = HOPS, { createWeaponView, createSound } = await import('/modules/weapons/index.js'), { createBus } = await import('/js/bus.js'), { THREE } = await import('/js/lib.js'), kit = await import('/modules/weapons/sound/worker.js');
      const found = {}, err = console.error, warn = console.warn;
      let caught = [], n = 0;
      console.error = console.warn = (...a) => caught.push(a.map((x) => x?.stack ?? String(x)).join(' '));
      const where = (s) => { const f = s.match(/\/((?:js|modules)\/[\w/.-]+\.js)[^:]*:(\d+)/); return f ? `${f[1]}:${f[2]}` : '?'; };
      const note = (stack, label, forever) => { const w = where(stack), q = found[w] ??= { what: stack.split('\n')[0].replace(/^Fehler bei \w+: /, '').slice(0, 90), n: 0, forever: false, like: label }; q.n++; if (forever && !q.forever) { q.forever = true; q.like = label; } };
      const BASE = {
        shot: { id: 'x', slot: 0, ox: 1, oy: 2, oz: 3, rays: [{ x: 4, y: 0, z: 9, nx: 0, ny: 1, nz: 0, foot: 'stone' }] },
        rakete: { id: 'x', slot: 3, ox: 1, oy: 2, oz: 3, rays: [], n: 5, dx: 0, dy: 0, dz: -1, v: 46, life: 3.2 },
        boom: { id: 'x', slot: 3, n: 5, x: 1, y: 0.1, z: 3, r: 5, nx: 0, ny: 1, nz: 0, foot: 'stone' },
        hit: { from: 'x', to: 'y', dmg: 20, head: false, slot: 0, x: 1, y: 1, z: 1, dist: 5, tags: [] },
        kill: { from: 'x', to: 'y', slot: 0, head: false, tags: [], points: 100, streak: 1, x: 1, y: 0, z: 1, vx: 0, vy: 0, vz: 0, dx: 0, dy: 0, dz: 0 },
        hurt: { from: 'x', to: 'me', dmg: 20, hp: 50, x: 1, y: 1, z: 1 }, reload: { id: 'x', slot: 0, t: 1, part: 'mag' }, switch: { id: 'x', slot: 1, t: 0.3 }, dry: { id: 'x', slot: 0, t: 0 }, swing: { id: 'x', slot: 4, t: 0.5 },
        spawn: { id: 'x', x: 0, y: 0, z: 0 }, inspect: { id: 'x', slot: 0 }, splash: { id: 'x', x: 0, y: -2, z: 0 }, match: { phase: 'play', left: 300 }, push: { from: 'x', to: 'y', x: 1, y: 1, z: 1 },
        move: { id: 'x', what: 'land', v: 5, x: 1, y: 0, z: 1, foot: 'metal', speed: 10 },
        ...Object.fromEntries(['walljump', 'wallrun', 'surf', 'surfEnd', 'skim', 'hook', 'mantle', 'pad'].map((what) => ['move ' + what, { id: 'x', what, v: what === 'walljump' || what === 'surf' ? { x: 1, y: 0, z: 0 } : 1, x: 1, y: 0, z: 1, foot: 'metal', speed: 10 }])),
      };
      // Alles, was ein kaputter oder älterer Mitspieler schicken könnte: ohne Feld, null, zu groß, negativ, Text
      function* junk(own) {
        yield ['', own]; yield ['{}', {}];
        for (const k in own) {
          const a = { ...own }; delete a[k];
          yield [`ohne ${k}`, a]; yield [`${k}=null`, { ...own, [k]: null }]; yield [`${k}='x'`, { ...own, [k]: 'x' }];
          if (typeof own[k] === 'number') { yield [`${k}=99`, { ...own, [k]: 99 }]; yield [`${k}=-1`, { ...own, [k]: -1 }]; yield [`${k}=0.5`, { ...own, [k]: 0.5 }]; }
        }
        if (own.rays?.length) for (const [t, q] of [['Strahl {}', {}], ['Boden unbekannt', { ...own.rays[0], foot: 'lava' }], ['Normale 0', { ...own.rays[0], ny: 0 }]]) yield [t, { ...own, rays: [q] }];
      }
      // make baut ein frisches Teil und gibt seinen Bildschritt zurück. Kaputtes wird gleich ersetzt, sonst verdeckt ein Fehler den nächsten
      const fuzz = async (make, frames, ids) => {
        let bus, part;
        const fresh = async () => { part?.stop(); bus = createBus(); part = await make(bus); for (let i = 0; i < 3; i++) part.step(); };
        await fresh();
        for (const k in BASE) for (const id of ids) for (const [what, ev] of junk({ ...BASE[k], ...('id' in BASE[k] ? { id } : 'from' in BASE[k] ? { from: id } : {}), ...(id === 'me' && k === 'kill' ? { from: 'x', to: 'me' } : {}) })) {
          const label = `${k} ${what}${id === 'me' ? ' von mir' : ''}`, type = k === 'rakete' ? 'shot' : k.split(' ')[0];
          n++; caught = [];
          bus.emit(type, structuredClone(ev));
          for (const c of caught) note(c, label);
          let broken = 0, first = null;
          for (let i = 0; i < frames; i++) { try { part.step(); } catch (e) { first ??= e.stack; broken++; } }
          if (broken) { note(first, label, broken === frames); await fresh(); }
          if (part.sick?.()) { note('Waffe in der Hand liegt bei NaN\n/modules/weapons/hand.js:0', label, true); await fresh(); }
        }
        part.stop();
      };
      for (let i = 0; i < 40; i++) T.step(1 / 60);
      const view = (me) => (bus) => { const v = createWeaponView({ scene: new THREE.Scene(), camera: H.camera, bus, me: () => me, world: H.world, map: H.map, moves: true }), all = H.G.fighters; return { step: (cast = all) => v.update(1 / 60, me, cast), stop: () => v.dispose(), sick: () => { const p = me && v.hand.models[me.slot].root; return p && !Number.isFinite(p.position.x + p.position.y + p.position.z + p.quaternion.x); } }; };
      await fuzz(view(null), 40, ['x', undefined]); await fuzz(view(H.me), 40, ['x', 'me']);
      // Klang mit kurzem Rauschen statt der echten Rezepte, damit niemand warten muss
      const ctx = new AudioContext(), noise = [Float32Array.from({ length: 900 }, () => Math.random() - 0.5)], recipes = { list: kit.list, render: () => noise };
      let heard = 0;
      await ctx.resume().catch(() => {});
      await fuzz(async (bus) => {
        const s = createSound({ bus, me: () => H.me, context: ctx, recipes, staff: {} });
        s.unlock();
        for (let i = 0; i < 100 && s.ready < 1; i++) await new Promise((r) => setTimeout(r, 15));
        return { step: () => { s.update(1 / 60, H.me, H.G.fighters, H.G.match); heard = Math.max(heard, s.voices.length); }, stop: () => s.dispose() };
      }, 3, ['x', 'me']);
      // Kämpfer, wie sie vom Netz kommen: ohne w, dazu jedes Feld einmal weg
      const bot = H.G.fighters.find((f) => f.kind === 'bot'), copy = (o) => ({ ...o, s: { ...o.s }, view: { ...o.view } }), bus = createBus(), scene = view(H.me)(bus), noisy = createSound({ bus, me: () => H.me, context: ctx, recipes, staff: {} });
      noisy.unlock(); for (let i = 0; i < 100 && noisy.ready < 1; i++) await new Promise((r) => setTimeout(r, 15));
      const base = { ...copy(bot), id: 'x', kind: 'net', w: null, alive: true };
      const guest = (label, f) => {
        n++; caught = []; const cast = [H.me, f];
        for (let i = 0; i < 4; i++) {
          if (f.s?.x) f.s.x += 0.1;
          try { scene.step(cast); noisy.update(1 / 60, H.me, cast, H.G.match); } catch (e) { note(e.stack, label, true); break; }
          if (i === 1) for (const k in BASE) if (k !== 'match') bus.emit(k === 'rakete' ? 'shot' : k.split(' ')[0], structuredClone(BASE[k]));
        }
        for (const c of caught) note(c, label);
      };
      for (const [name, state] of Object.entries({ steht: {}, rutscht: { sliding: true, ground: true, vx: 9 }, 'läuft an der Wand': { run: { x: 1, z: 0, t: 0, side: 1 }, vx: 9 }, surft: { surf: 1, surfX: 1, surfY: 0.6, vx: 9 }, 'am Haken': { hook: { x: 9, y: 9, z: 9, t: 0 } } })) {
        const at = () => { const f = copy(base); Object.assign(f.s, state); return f; };
        guest(name, at());
        for (const k in base) if (k !== 'id') { const f = at(); delete f[k]; guest(`${name}, ohne ${k}`, f); }
        for (const k in base.s) { const f = at(); delete f.s[k]; guest(`${name}, ohne s.${k}`, f); }
      }
      scene.stop(); noisy.dispose();
      console.error = err; console.warn = warn;
      // Und das ganze Spiel: Was tun die anderen Module damit?
      const mine = { ...found };
      for (const k in found) delete found[k];
      console.error = (...a) => caught.push(a.map((x) => x?.stack ?? String(x)).join(' '));
      for (const who of [bot.id, 'me']) for (const k in BASE) for (const [what, ev] of junk(BASE[k])) {
        if (k === 'match') continue;
        for (const f of ['id', 'from', 'to']) if (ev[f] === 'x') ev[f] = who; else if (ev[f] === 'y') ev[f] = bot.id;
        if (!bot.alive || !(bot.hp > 50)) H.G.spawn(bot, T.home);
        n++; caught = []; H.bus.emit(k === 'rakete' ? 'shot' : k.split(' ')[0], structuredClone(ev));
        for (const c of caught) note(c, `${k} ${what}`);
      }
      console.error = err;
      return { n, mine, all: found, heard, ran: ctx.state === 'running' && heard > 20 };
    });
    const say = ([where, q]) => `${where} ${q.what}${q.forever ? ' FÜR IMMER' : ''} (${q.n}x, z. B. ${q.like})`;
    ok('Klang lief beim Durchprobieren mit', r.ran, `${r.heard} Stimmen zugleich`);
    const mine = Object.entries(r.mine), others = Object.entries(r.all).filter(([w]) => !w.startsWith('modules/weapons/'));
    ok(`Halbe Ereignisse und Kämpfer vom Netz: Bild und Klang werfen nichts (${r.n} Fälle)`, !mine.length, mine.map(say).join('; '));
    ok('(js) Halbe Ereignisse: die anderen Module werfen nichts', !others.length, others.map(say).join('; '));
    g.errors.length = 0; // die Fehler oben sind schon gezählt
    await close(g);
  },
};

/* ------------------------------------------------------------------ Ablauf */
const want = process.argv.slice(2), names = want.length ? want : Object.keys(PARTS), T0 = Date.now(), secs = () => `${((Date.now() - T0) / 1000).toFixed(0)} s`;
const wrongName = names.find((n) => !PARTS[n]);
if (wrongName) { console.log(`Teil ${wrongName} gibt es nicht. Teile: ${Object.keys(PARTS).join(' ')}`); process.exit(2); }
if (names.length === 1) {
  try { await PARTS[names[0]](); } catch (e) { ok(`Teil ${names[0]} läuft durch`, false, e.stack); }
  console.log(`${names[0]}: ${bad ? bad + ' FAIL' : 'alles ok'} (${secs()})`);
} else {
  const todo = [...names];
  await Promise.all([1, 2, 3].map(async () => {
    for (let n = todo.shift(); n; n = todo.shift()) {
      const p = spawn(process.execPath, [fileURLToPath(import.meta.url), n]);
      let out = '';
      p.stdout.on('data', (d) => { out += d; }); p.stderr.on('data', (d) => { out += d; });
      if (await new Promise((r) => p.on('close', r))) bad++;
      console.log(`\n== ${n}\n${out.trimEnd()}`);
    }
  }));
  console.log(`\n${bad ? `FAIL in ${bad} von ${names.length} Teilen` : 'Alle Teile ok'} (${secs()})`);
}
process.exit(bad ? 1 : 0);
