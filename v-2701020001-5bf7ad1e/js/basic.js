// Einfache Ersatzteile. Sie springen ein, wenn ein Modul fehlt oder nicht lädt, damit das Spiel immer läuft.
import { LEVELS } from './flow.js';
import { THREE, clamp, rand, wrap, pick } from './lib.js';
import { M, speedOf } from './move.js';
import { headOf } from './hit.js';

/* ------------------------------------------------------------------- Bots */
const NAMES = ['Kranführer Kalle', 'Digga Dirk', 'Hopfen Holger', 'Schotter Sven', 'Anker Anke', 'Stapler Steffi', 'Poller Paul', 'Ebbe Eddy', 'Taue Tanja', 'Möwe Mo'];
export function createBots({ map, world, rng = Math.random }) {
  const list = new Map();
  let n = 0;
  const B = {
    names: NAMES,
    add: ({ id = 'bot' + ++n, difficulty = 'normal' } = {}) => { list.set(id, { id, difficulty, goal: null, yaw: 0, pitch: 0, think: 0, turn: 0, hold: 0, side: 1, aimT: 0 }); return { id, name: NAMES[(list.size - 1) % NAMES.length], kind: 'bot' }; },
    remove: (id) => list.delete(id),
    update: (dt, fighters) => {
      const out = new Map();
      for (const f of fighters) {
        if (f.kind !== 'bot') continue;
        if (!list.has(f.id)) B.add({ id: f.id });
        const b = list.get(f.id), s = f.s;
        const inp = { f: 0, r: 0, yaw: b.yaw, pitch: b.pitch, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1 };
        out.set(f.id, inp);
        if (!f.alive) { b.goal = null; continue; }
        b.think -= dt;
        if (b.think <= 0) {
          b.think = 0.18 + rng() * 0.1;
          b.foe = null;
          let best = 55;
          for (const o of fighters) {
            if (o === f || !o.alive) continue;
            const d = Math.hypot(o.s.x - s.x, o.s.y - s.y, o.s.z - s.z);
            if (d < best && world.sees(s.x, s.y + 1.6, s.z, o.s.x, o.s.y + 1.4, o.s.z)) { best = d; b.foe = o; }
          }
          if (!b.goal || Math.hypot(b.goal.x - s.x, b.goal.z - s.z) < 3 || rng() < 0.02) b.goal = pick(map.spawns);
          // Tastet nach vorn und dreht dahin, wo Platz ist
          const want = Math.atan2(s.x - b.goal.x, s.z - b.goal.z);
          let top = -1e9;
          for (let i = -4; i <= 4; i++) {
            const a = want + i * 0.45, dx = -Math.sin(a) * 5, dz = -Math.cos(a) * 5, t = world.box(s.x, s.y + 0.6, s.z, dx, 0, dz, M.r, 1.1).t;
            const v = t * 5 - Math.abs(i) * 0.55 - Math.abs(wrap(a - (b.go ?? a))) * 0.3;
            if (v > top) { top = v; b.go = a; }
          }
          b.slot = b.foe ? (best < 9 ? 1 : best > 40 ? 2 : 0) : f.slot;
          if (rng() < 0.15) b.side = -b.side;
        }
        let look = b.go ?? 0, up = 0;
        if (b.foe?.alive) {
          const h = headOf(b.foe), dx = h.x - s.x, dy = h.y - 0.35 - (s.y + 1.62), dz = h.z - s.z;
          look = Math.atan2(-dx, -dz); up = Math.atan2(dy, Math.hypot(dx, dz));
          b.aimT += dt;
          const off = 0.03 + 0.05 / (1 + b.aimT * 2);
          look += Math.sin(s.time * 2.1 + b.side) * off; up += Math.cos(s.time * 1.7) * off * 0.5;
          inp.fire = b.aimT > 0.35 && Math.abs(wrap(look - b.yaw)) < 0.07 && Math.sin(s.time * 3 + b.side * 2) > -0.4;
          inp.fireTap = inp.fire && rng() < 0.05;
        } else b.aimT = 0;
        const max = 5.5 * dt;
        b.yaw += clamp(wrap(look - b.yaw) * 9 * dt, -max, max); b.pitch += clamp((up - b.pitch) * 9 * dt, -max, max);
        inp.yaw = b.yaw; inp.pitch = b.pitch;
        const a = (b.go ?? 0) - b.yaw;
        inp.f = Math.cos(a) > 0.3 ? 1 : Math.cos(a) < -0.3 ? -1 : 0; inp.r = Math.sin(a) < -0.4 ? 1 : Math.sin(a) > 0.4 ? -1 : b.foe ? b.side : 0;
        inp.jump = speedOf(s) > 6; inp.jumpTap = s.ground && rng() < 0.2;
        inp.slot = b.slot !== f.slot ? b.slot ?? -1 : -1;
      }
      return out;
    },
  };
  return B;
}

/* ---------------------------------------------------------------- Figuren */
export function createCharacters({ scene }) {
  const N = 24, parts = [
    [new THREE.BoxGeometry(0.62, 0.62, 0.4), 0xd9f20b, 1.12], [new THREE.BoxGeometry(0.34, 0.34, 0.34), 0xf2c49b, 1.62],
    [new THREE.BoxGeometry(0.42, 0.16, 0.44), 0xf4a81d, 1.8], [new THREE.BoxGeometry(0.46, 0.8, 0.3), 0x26425e, 0.42],
    [new THREE.BoxGeometry(0.1, 0.12, 0.8), 0x2c343b, 1.25],
  ].map(([g, c, y], i) => {
    const m = new THREE.InstancedMesh(g, new THREE.MeshLambertMaterial({ color: c }), N);
    m.castShadow = true; m.frustumCulled = false; m.userData = { y, gun: i === 4 };
    scene.add(m);
    return m;
  });
  const O = new THREE.Object3D();
  return {
    SKINS: [],
    update(dt, fighters, myId) {
      let n = 0;
      for (const f of fighters) {
        if (!f.alive || f.id === myId || n >= N) continue;
        const k = f.view.h / M.tall;
        for (const m of parts) {
          const g = m.userData.gun, sy = Math.sin(f.yaw), cy = Math.cos(f.yaw);
          O.position.set(f.view.x + (g ? cy * 0.25 - sy * 0.5 : 0), f.view.y + m.userData.y * k, f.view.z + (g ? -sy * 0.25 - cy * 0.5 : 0));
          O.rotation.set(g ? f.pitch : 0, f.yaw, 0, 'YXZ'); O.scale.set(1, g ? 1 : k, 1);
          O.updateMatrix(); m.setMatrixAt(n, O.matrix);
        }
        n++;
      }
      for (const m of parts) { m.count = n; m.instanceMatrix.needsUpdate = true; }
    },
    die() {},
  };
}

/* ----------------------------------------------------------------- Waffen */
export function createWeaponView({ scene, camera, bus }) {
  const gun = new THREE.Group(), over = new THREE.Scene(), cam = new THREE.PerspectiveCamera(60, 1, 0.01, 10);
  gun.add(new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.09, 0.6), new THREE.MeshLambertMaterial({ color: 0x2c343b })));
  over.add(gun, new THREE.HemisphereLight(0xffffff, 0x8899aa, 3));
  const geo = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(64 * 6), 3));
  const lines = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0xfff2c4, transparent: true, opacity: 0.8 })), age = new Float32Array(64).fill(1);
  lines.frustumCulled = false; scene.add(lines);
  let at = 0, back = 0;
  const V = { viewKick: { pitch: 0, yaw: 0 }, scope: 0, fov: 0 };
  bus.on('shot', (d) => {
    for (const r of d.rays) { geo.attributes.position.setXYZ(at * 2, d.ox, d.oy - 0.15, d.oz); geo.attributes.position.setXYZ(at * 2 + 1, r.x, r.y, r.z); age[at] = 0; at = (at + 1) % 64; }
    if (d.id === 'me') back = 0.08;
  });
  V.update = (dt, me) => {
    for (let i = 0; i < 64; i++) { age[i] += dt; if (age[i] > 0.06) geo.attributes.position.setXYZ(i * 2 + 1, geo.attributes.position.getX(i * 2), geo.attributes.position.getY(i * 2), geo.attributes.position.getZ(i * 2)); }
    geo.attributes.position.needsUpdate = true;
    V.viewKick.pitch = me?.w?.kp ?? 0; V.viewKick.yaw = me?.w?.ky ?? 0;
    back *= Math.exp(-14 * dt);
    gun.position.set(0.22 * (1 - (me?.ads ?? 0)), -0.2, -0.5 + back);
    gun.visible = !!me?.alive;
  };
  V.render = (renderer) => { cam.aspect = camera.aspect; cam.updateProjectionMatrix(); renderer.clearDepth(); renderer.render(over, cam); };
  return V;
}
// Kleiner Ersatz-Sound: alles beim Start aus Rauschen und Tönen berechnet
export function createSound({ bus }) {
  let A = null, out = null, vol = 0.7, L = { x: 0, y: 0, z: 0, yaw: 0 }, loop = null, last = {};
  const bufs = {};
  const make = (name, sec, fn) => {
    const b = A.createBuffer(1, Math.ceil(sec * A.sampleRate), A.sampleRate), d = b.getChannelData(0);
    let lp = 0, m = 0;
    for (let i = 0; i < d.length; i++) { const t = i / A.sampleRate; const r = fn(t, Math.random() * 2 - 1); const k = r[1] ?? 1; lp += (r[0] - lp) * k; d[i] = lp; m = Math.max(m, Math.abs(lp)); }
    const f = A.sampleRate * 0.004;
    for (let i = 0; i < d.length; i++) d[i] = d[i] / m * Math.min(1, (d.length - i) / f);
    bufs[name] = b;
  };
  const e = (t, k) => Math.exp(-t / k), sin = (f, t) => Math.sin(t * f * 6.2832);
  function build() {
    const gun = (n, sec, body, f0, tail, bright) => make(n, sec, (t, r) => [r * e(t, body) + 0.9 * Math.sin(6.2832 * (f0 * t + f0 * 0.6 * 0.02 * (1 - e(t, 0.02)))) * e(t, body * 1.7) + r * 0.22 * e(t, tail), bright * e(t, body * 3) + 0.06]);
    gun('g0', 0.4, 0.028, 150, 0.12, 0.7); gun('g1', 0.7, 0.05, 95, 0.2, 0.55); gun('g2', 0.9, 0.045, 80, 0.3, 0.85);
    make('g3', 0.6, (t, r) => [r * Math.min(1, t / 0.03) * e(t, 0.16) + sin(120, t) * e(t, 0.08), 0.12 + 0.3 * e(t, 0.1)]);
    make('g4', 0.22, (t, r) => [r * Math.sin(Math.min(1, t / 0.16) * 3.14), 0.05 + 0.15 * Math.min(1, t / 0.1)]);
    make('boom', 1.3, (t, r) => [r * e(t, 0.2) + 1.2 * Math.sin(6.2832 * (52 * t + 3 * (1 - e(t, 0.05)))) * e(t, 0.3), 0.05 + 0.5 * e(t, 0.06)]);
    make('hit', 0.07, (t, r) => [sin(1900, t) * e(t, 0.012) + r * 0.5 * e(t, 0.004)]);
    make('head', 0.35, (t, r) => [(sin(1480, t) + 0.6 * sin(2220, t) + 0.3 * sin(3700, t)) * e(t, 0.07) + r * 0.4 * e(t, 0.004)]);
    make('kill', 0.5, (t) => [(sin(660, t) + 0.4 * sin(1320, t)) * e(t, 0.09) + (t > 0.09 ? (sin(990, t) + 0.4 * sin(1980, t)) * e(t - 0.09, 0.14) : 0)]);
    make('hurt', 0.25, (t, r) => [r * e(t, 0.03) + sin(110, t) * e(t, 0.07), 0.2]);
    make('jump', 0.16, (t, r) => [r * e(t, 0.03) * Math.min(1, t / 0.006), 0.13]);
    make('land', 0.2, (t, r) => [r * e(t, 0.022) + sin(85, t) * e(t, 0.04), 0.16]);
    make('perfect', 0.4, (t) => [(sin(784, t) + 0.35 * sin(1568, t) + 0.15 * sin(2352, t)) * e(t, 0.09) * Math.min(1, t / 0.003)]);
    make('wall', 0.22, (t, r) => [r * e(t, 0.035) + sin(130 + 260 * t, t) * e(t, 0.05), 0.35]);
    make('hook', 0.3, (t, r) => [sin(2400 - 3000 * t, t) * 0.4 * e(t, 0.05) + r * e(t, 0.07), 0.5]);
    make('click', 0.05, (t, r) => [r * e(t, 0.005) + sin(1100, t) * e(t, 0.008), 0.6]);
    make('pad', 0.6, (t, r) => [sin(140 + 520 * t, t) * e(t, 0.2) + r * 0.4 * e(t, 0.15), 0.3]);
    make('splash', 0.6, (t, r) => [r * Math.min(1, t / 0.01) * e(t, 0.14), 0.12 + 0.35 * e(t, 0.08)]);
    make('wind', 2, (t, r) => [r, 0.1]);
  }
  function play(name, gain = 1, pos = null, rate = 1) {
    if (!A || A.state !== 'running' || !bufs[name]) return;
    let g = gain, pan = 0, cut = 20000;
    if (pos) {
      const dx = pos.x - L.x, dy = pos.y - L.y, dz = pos.z - L.z, d = Math.hypot(dx, dy, dz);
      if (d > 90) return;
      g *= 1 / (1 + (d / 9) ** 1.5); cut = 16000 / (1 + d / 14);
      pan = d > 0.5 ? (dx * Math.cos(L.yaw) - dz * Math.sin(L.yaw)) / d * 0.8 : 0;
    }
    if (g < 0.004 || A.currentTime - (last[name] ?? -9) < 0.012) return;
    last[name] = A.currentTime;
    const s = A.createBufferSource(), G = A.createGain(), P = A.createStereoPanner(), F = A.createBiquadFilter();
    s.buffer = bufs[name]; s.playbackRate.value = rate * (0.96 + Math.random() * 0.08); G.gain.value = g; P.pan.value = pan; F.frequency.value = cut;
    s.connect(F).connect(G).connect(P).connect(out); s.start();
  }
  const mine = (id) => id === 'me', at = (d, id, k = 1) => [mine(id) ? k : k * 0.9, mine(id) ? null : d];
  bus.on('shot', (d) => play('g' + d.slot, ...at({ x: d.ox, y: d.oy, z: d.oz }, d.id, [0.42, 0.6, 0.62, 0.55, 0.3][d.slot])));
  bus.on('swing', (d) => mine(d.id) && play('g4', 0.3));
  bus.on('boom', (d) => play('boom', 1, d));
  bus.on('hit', (d) => { if (mine(d.from) && !mine(d.to)) play(d.head ? 'head' : 'hit', d.head ? 0.34 : 0.4); });
  bus.on('hurt', (d) => { if (mine(d.to)) play('hurt', 0.5); });
  bus.on('kill', (d) => { if (mine(d.from) && !mine(d.to)) play('kill', 0.4); });
  bus.on('reload', (d) => { if (mine(d.id)) play('click', 0.35); });
  bus.on('switch', (d) => { if (mine(d.id)) play('click', 0.25, null, 1.3); });
  bus.on('dry', (d) => { if (mine(d.id)) play('click', 0.3, null, 1.7); });
  bus.on('splash', (d) => play('splash', 0.9, d, 0.8));
  bus.on('flow', (d) => { if (mine(d.id) && d.up) play('perfect', 0.24, null, 2 ** (d.level * 4 / 12)); });
  bus.on('move', (d) => {
    const p = at(d, d.id);
    if (d.what === 'jump') play('jump', p[0] * 0.3, p[1]);
    if (d.what === 'perfect') { play('jump', p[0] * 0.3, p[1]); if (mine(d.id)) play('perfect', 0.16, null, 2 ** (Math.min(12, d.v - 1) / 12)); }
    if (d.what === 'land' && d.v > 3) play('land', p[0] * Math.min(0.6, d.v * 0.04), p[1]);
    if (d.what === 'walljump') play('wall', p[0] * 0.5, p[1]);
    if (d.what === 'hook') play('hook', p[0] * 0.4, p[1]);
    if (d.what === 'pad') play('pad', p[0] * 0.5, p[1]);
    if (d.what === 'skim') play('splash', p[0] * 0.5, p[1], 1.3);
    if (d.what === 'mantle') play('wall', p[0] * 0.3, p[1], 0.8);
  });
  return {
    unlock() {
      if (!A) {
        A = new (globalThis.AudioContext ?? globalThis.webkitAudioContext)({ latencyHint: 'interactive' });
        const C = A.createDynamicsCompressor();
        C.threshold.value = -14; C.ratio.value = 5; C.release.value = 0.12;
        out = A.createGain(); out.gain.value = vol; out.connect(C).connect(A.destination);
        build();
        const s = A.createBufferSource(), F = A.createBiquadFilter(), G = A.createGain();
        s.buffer = bufs.wind; s.loop = true; F.type = 'bandpass'; F.frequency.value = 400; F.Q.value = 0.8; G.gain.value = 0;
        s.connect(F).connect(G).connect(out); s.start();
        loop = { F, G };
      }
      if (A.state !== 'running') A.resume();
    },
    setVolume(v, name = 'alles') { if (name !== 'alles') return; vol = v; if (out) out.gain.value = v; }, // einen Ansager gibt es hier nicht
    listener(x, y, z, yaw) { L = { x, y, z, yaw }; },
    loops({ speed, sliding, wallrun }) {
      if (!loop) return;
      const w = Math.min(1, Math.max(0, (speed - 9) / 16)), k = sliding || wallrun ? 0.22 : 0;
      loop.G.gain.setTargetAtTime(Math.max(w * w * 0.4, k), A.currentTime, 0.06);
      loop.F.frequency.setTargetAtTime(k > w * w * 0.4 ? 900 + speed * 60 : 320 + speed * 45, A.currentTime, 0.08);
    },
    play,
  };
}

/* ------------------------------------------------------------ Menü und HUD */
const DEFAULTS = { name: 'Hopser', sens: 1.6, fov: 105, volume: 0.7, quality: 'mittel', bots: 7, difficulty: 'normal', map: 'kranplatz', slot: 0, skin: 0, keys: {} };
export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem('hops') ?? '{}') }; } catch { return { ...DEFAULTS }; }
}
export function createUI({ root, bus, settings }) {
  root.innerHTML = `<style>
    .bx{position:absolute;inset:0;font:600 18px "Saira Condensed",system-ui,sans-serif;color:#fff;pointer-events:none;text-shadow:0 1px 3px #0008}
    .bx b{font-size:44px;line-height:1}.bx .l{position:absolute;left:28px;bottom:22px}.bx .r{position:absolute;right:28px;bottom:22px;text-align:right}
    .bx .m{position:absolute;left:50%;bottom:22px;transform:translateX(-50%);text-align:center}.bx .x{position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px;border-radius:50%;background:#fff;box-shadow:0 0 0 1px #0009}
    .bx .k{position:absolute;right:20px;top:18px;text-align:right}.bx .t{position:absolute;left:50%;top:16px;transform:translateX(-50%);font-size:28px}
    .bx i{display:block;width:150px;height:5px;margin:3px auto 0;background:linear-gradient(90deg,#ffc83d var(--w),#0006 var(--w))}.bx u{text-decoration:none;color:#ffd35c}
    .bm{position:absolute;inset:0;display:grid;place-content:center;justify-items:start;gap:14px;background:#12304a66;color:#fff;font:600 20px "Saira Condensed",system-ui,sans-serif}
    .bm h1{font:400 110px/0.9 "Saira Stencil One",Impact,sans-serif;margin:0}.bm button{font:inherit;font-size:30px;padding:10px 34px;border:0;background:#e04a2f;color:#fff;cursor:pointer}
    .bm ol,.bs{margin:0;padding:12px 18px;list-style:none;background:#10283ad9;min-width:min(440px,80vw)}.bm ol:empty{display:none}.bm p{margin:0;max-width:min(720px,88vw)}
    .bm{padding:0 24px}.bm.ende{justify-content:start;padding-left:5vw;background:#12304a26}.bm.ende .bo,.bm.ende p{display:none}.bo{display:grid;gap:4px;padding:10px 16px;background:#10283ad9}.bo label{display:grid;grid-template-columns:6em 220px 3.4em;gap:12px;align-items:center}.bo input{accent-color:#e04a2f;margin:0}
    .bm li,.bs li{display:grid;grid-template-columns:1.6em 1fr 5em 4.4em;gap:.6em;padding:2px 0;font:600 20px "Saira Condensed",system-ui,sans-serif;text-align:right}.bm li *:nth-child(2),.bs li *:nth-child(2){text-align:left}
    .bm li.ich,.bs li.ich{color:#ffc76b}.bs{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);display:none}
  </style><div class="bx"><div class="x"></div><div class="t"></div><div class="l"></div><div class="m"></div><div class="r"></div><div class="k"></div></div>
  <ol class="bs"></ol><div class="bm"><h1>HOPS</h1><ol></ol><button>Losspielen</button><div class="bo"><label>Maustempo <input type="range" min="0.3" max="6" step="0.05" name="sens"><output></output></label><label>Lautstärke <input type="range" min="0" max="1" step="0.05" name="volume"><output></output></label></div><p></p></div>`;
  for (const i of root.querySelectorAll('.bo input')) {
    const show = () => { i.nextElementSibling.textContent = i.name === 'sens' ? (+i.value).toFixed(2).replace('.', ',') : Math.round(i.value * 100) + ' %'; };
    i.value = settings[i.name]; show();
    i.oninput = () => { settings[i.name] = +i.value; show(); try { localStorage.setItem('hops', JSON.stringify(settings)); } catch { /* egal */ } U.onSettings?.(settings, i.name); };
  }
  const q = (s) => root.querySelector(s), hud = q('.bx'), menu = q('.bm'), feed = [];
  const U = { onPlay: null, onResume: null, mode: 'menu' };
  q('button').onclick = () => (U.mode === 'pause' ? U.onResume?.() : U.onPlay?.({ ...settings }));
  let all = [];
  const rank = (el) => el.replaceChildren(...[...all].sort((a, b) => b.score - a.score).map((f, i) => {
    const li = document.createElement('li');
    li.className = f.id === 'me' ? 'ich' : '';
    for (const t of [i + 1, f.name, `${f.kills} : ${f.deaths}`, f.score]) li.append(Object.assign(document.createElement('span'), { textContent: t }));
    return li;
  }));
  U.show = (mode) => {
    U.mode = mode; menu.classList.toggle('ende', mode === 'end'); if (mode === 'end') rank(q('.bm ol')); else q('.bm ol').replaceChildren(); menu.style.display = mode === 'game' || mode === 'replay' ? 'none' : ''; hud.style.display = mode === 'menu' || mode === 'replay' || mode === 'end' ? 'none' : '';
    q('button').textContent = { pause: 'Weiterspielen', end: 'Nochmal' }[mode] ?? 'Losspielen';
    q('.bm p').innerHTML = 'WASD laufen, Leertaste halten zum Hüpfen, Shift sliden, E Greifhaken, Maus schießen, F Vollbild.<br>In der Luft A oder D halten und die Maus mitziehen: So wirst du immer schneller.';
  };
  let names = () => '';
  bus.on('kill', (d) => { if (d.replay) return; feed.unshift(`${names(d.from) || 'Das Meer'} hat ${names(d.to)} erwischt`); feed.length = Math.min(5, feed.length); q('.k').innerHTML = ''; for (const t of feed) { const e = document.createElement('div'); e.textContent = t; q('.k').append(e); } });
  bus.on('match', (d) => { if (d.phase === 'play') { feed.length = 0; q('.k').innerHTML = ''; } });
  let gain = 0, gainT = 0;
  bus.on('hop', (d) => { if (d.id === 'me') { gain = Math.round(d.gain * 3.6); gainT = 0.9; } });
  U.update = (dt, { me, fighters, match, speed, input }) => {
    gainT -= dt;
    all = fighters;
    const tab = U.mode === 'game' && input?.held('scores');
    q('.bs').style.display = tab ? 'block' : 'none'; if (tab) rank(q('.bs'));
    names = (id) => fighters.find((f) => f.id === id)?.name ?? '';
    if (!me) return;
    q('.l').innerHTML = `Leben<br><b>${Math.ceil(me.hp)}</b>`; q('.m').innerHTML = `${gainT > 0 && gain ? (gain > 0 ? '+' : '') + gain : ''}<br><b>${Math.round(speed * 3.6)}</b> km/h${me.flow?.v > 0.02 ? `<i style="--w:${Math.round(me.flow.v * 100)}%"></i><u>${me.flow.level ? `${LEVELS[me.flow.level].name} ×${String(LEVELS[me.flow.level].mult).replace('.', ',')}` : '&nbsp;'}</u>` : ''}`;
    q('.r').innerHTML = `Munition<br><b>${me.w?.ammo?.[me.slot] ?? ''}</b>`; q('.t').textContent = `${Math.floor(match.left / 60)}:${String(Math.floor(match.left % 60)).padStart(2, '0')}   ${me.score} Punkte`;
  };
  U.show('menu');
  return U;
}
