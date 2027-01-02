// Scheibenjagd zum Ansehen: Jahrmarktscheiben an der Wand, auf dem Dach oder am Ballon. Die Regeln stehen in js/scheiben.js, hier wird nur gezeichnet.
// Zwei Zeichenaufrufe: Der eine malt die aktuelle Scheibe und alles, was gerade zerspringt, der andere die nächste, blass und auch durch Wände, damit man seinen Weg planen kann.
import { THREE, clamp, lin, rand } from './lib.js';
import { DISC } from './scheiben.js';
import { keyName } from './tips.js';
import { h, lap } from '../modules/ui/dom.js';

const RED = 0xe04a2f, WHITE = 0xfdf9f2, GOLD = 0xffc02e, STEEL = 0x3f4a53, INK = '#1a2229', MAX = 7, LIFE = 1.1;
const FACE = 0, RIM = 1, REST = 2; // Art der Ecke: Scheibe, Rand, Halterung (2 Wandarm, 3 Pfosten, 4 Ballon)

// Alle Scheiben sind dasselbe Netz. Die Scheibe besteht aus lauter Ringstücken, die beim Treffer einzeln davonfliegen. aPart = Mitte des Stücks (x, y), Zufall, Art
function build() {
  const pos = [], col = [], part = [];
  const tri = (P, c, q) => { for (const p of P) { pos.push(...p); col.push(...lin(c)); part.push(...q); } };
  const quad = (a, b, c, d, k, q) => { tri([a, b, c], k, q); tri([a, c, d], k, q); };
  const chunk = (r0, r1, a0, a1, z, k, kind) => { // Ringstück mit Dicke, r0 = 0 ist die ganze Mitte
    const n = Math.max(2, Math.round((a1 - a0) / 0.32)), am = (a0 + a1) / 2, rm = r0 ? (r0 + r1) / 2 : 0, q = [Math.cos(am) * rm, Math.sin(am) * rm, Math.random(), kind], at = (r, a, h) => [Math.cos(a) * r, Math.sin(a) * r, h];
    for (let i = 0; i < n; i++) {
      const a = a0 + (a1 - a0) * i / n, b = a0 + (a1 - a0) * (i + 1) / n;
      quad(at(r0, a, z), at(r1, a, z), at(r1, b, z), at(r0, b, z), k, q); quad(at(r0, b, -z), at(r1, b, -z), at(r1, a, -z), at(r0, a, -z), k, q);
      quad(at(r1, a, -z), at(r1, b, -z), at(r1, b, z), at(r1, a, z), k, q); if (r0) quad(at(r0, b, -z), at(r0, a, -z), at(r0, a, z), at(r0, b, z), k, q);
    }
    if (r0) { quad(at(r0, a0, -z), at(r1, a0, -z), at(r1, a0, z), at(r0, a0, z), k, q); quad(at(r1, a1, -z), at(r0, a1, -z), at(r0, a1, z), at(r1, a1, z), k, q); }
  };
  const ring = (r0, r1, n, z, k, kind = FACE) => { for (let i = 0; i < n; i++) chunk(r0, r1, (i + r1 * 3) / n * Math.PI * 2, (i + 1 + r1 * 3) / n * Math.PI * 2, z, k, kind); };
  ring(0, DISC.bull, 1, 0.045, RED); ring(DISC.bull, 0.27, 4, 0.03, WHITE); ring(0.27, 0.38, 6, 0.03, RED); ring(0.38, 0.49, 7, 0.03, WHITE); ring(0.49, DISC.r, 9, 0.055, GOLD, RIM);
  const box = (x0, y0, z0, x1, y1, z1, k, kind) => { const v = (i) => [i & 1 ? x1 : x0, i & 2 ? y1 : y0, i & 4 ? z1 : z0]; for (const [a, b, c, d] of [[0, 2, 3, 1], [4, 5, 7, 6], [0, 1, 5, 4], [2, 6, 7, 3], [0, 4, 6, 2], [1, 3, 7, 5]]) quad(v(a), v(b), v(c), v(d), k, [0, 0, 0, kind]); };
  box(-0.035, -0.035, -0.8, 0.035, 0.035, -0.05, STEEL, 2); box(-0.13, -0.13, -0.8, 0.13, 0.13, -0.75, STEEL, 2);
  box(-0.04, -1.15, -0.05, 0.04, -0.5, 0.03, STEEL, 3); box(-0.24, -1.15, -0.28, 0.24, -1.08, 0.16, STEEL, 3);
  box(-0.012, 0.5, -0.012, 0.012, 1.1, 0.012, STEEL, 4);
  const B = new THREE.IcosahedronGeometry(0.48, 1).attributes.position;
  for (let i = 0; i < B.count; i += 3) { const P = [0, 1, 2].map((j) => { const y = B.getY(i + j), k = y < 0 ? 1 + y * 0.35 : 1; return [B.getX(i + j) * k, 1.62 + y * 1.18, B.getZ(i + j) * k]; }); tri(P, (P[0][0] + P[1][0] + P[2][0]) * (P[0][2] + P[1][2] + P[2][2]) > 0 ? RED : WHITE, [0, 0, 0, 4]); }
  const g = new THREE.BufferGeometry();
  for (const [n, a, k] of [['position', pos, 3], ['color', col, 3], ['aPart', part, 4]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k));
  g.computeVertexNormals();
  return g;
}

// aHow = Drehung zum Spieler (seitlich, hoch), Sekunden seit dem Treffer (unter 0 = heil), Art der Halterung. aMore = Drehung des Wandarms, Goldrand (0 bis 1), Größe
const HEAD = '#include <common>\nattribute vec4 aPart, aHow; attribute vec3 aMore;\nvoid hopsTurn(inout vec2 v, float a) { float c = cos(a), s = sin(a); v = vec2(v.x * c + v.y * s, v.y * c - v.x * s); }';
const BODY = `vec3 transformed = position;
  float t = max(0., aHow.z), gone = 1. - smoothstep(.55, 1.05, t);
  if (aPart.w < 1.5) {
    float fly = max(0., t - .06); vec3 mid = vec3(aPart.xy, 0.), q = position - mid;           // erst klappt sie nach hinten um, dann springt sie auseinander
    hopsTurn(q.yz, fly * (5. + aPart.z * 13.)); hopsTurn(q.xy, fly * (aPart.z - .5) * 16.);
    transformed = mid + q * gone; hopsTurn(transformed.yz, min(1., t / .11) * 1.15);
    transformed += vec3(aPart.xy * (5. + aPart.z * 7.), -2.5 - 5. * fract(aPart.z * 7.)) * (fly - fly * fly * .45);
    transformed *= aMore.z; hopsTurn(transformed.yz, aHow.y); hopsTurn(transformed.xz, aHow.x);
    transformed.y += (3.2 + aPart.z * 2.5) * fly - 9.5 * fly * fly;
  } else {
    transformed *= abs(aPart.w - aHow.w) < .5 ? aMore.z * gone : 0.;
    if (aPart.w < 2.5) hopsTurn(transformed.xz, aMore.x); else if (aPart.w < 3.5) hopsTurn(transformed.xz, aHow.x); else transformed.y += t * t * 9. + t * 2.; // der Ballon ist frei
  }`;
function paint(pale) {
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0xffffff, emissiveIntensity: 0.42, fog: false, ...(pale ? { transparent: true, depthTest: false, depthWrite: false } : {}) });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', HEAD).replace('#include <begin_vertex>', BODY)
      .replace('#include <color_vertex>', '#include <color_vertex>\nif (aPart.w > .5 && aPart.w < 1.5) vColor.rgb = mix(vec3(.87, .85, .8), vColor.rgb, aMore.y);');
    s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= vColor.rgb;')
      .replace('#include <color_fragment>', `#include <color_fragment>${pale ? '\ndiffuseColor.rgb = mix(diffuseColor.rgb, vec3(.93, .95, .96), .35);' : ''}`);
  };
  return m;
}

/* --------------------------------------------------------- Karte nach der letzten Scheibe */
const CSS = `
#jagd { position: fixed; right: 3vmin; top: 15vmin; width: 18.5em; box-sizing: border-box; padding: 0 1.1em .9em; background: #fdf9f2; color: #20262c; pointer-events: none; font: 600 clamp(15px, 2.35vmin, 27px)/1.2 "Saira Condensed", "Arial Narrow", system-ui, sans-serif; font-variant-numeric: tabular-nums; opacity: 0; transform: translateX(112%) rotate(4deg); }
@media (max-aspect-ratio: 23/20), (max-width: 759px) and (max-aspect-ratio: 3/2) { #jagd { font-size: clamp(13px, 1.8vh, 2.35vmin); } }
body:not(.spielt) #jagd { visibility: hidden; }
#jagd.an { opacity: 1; transform: rotate(1.2deg); transition: transform .42s .5s cubic-bezier(.2, 1.1, .4, 1), opacity .1s .5s; }
#jagd header { padding: .42em .75em .34em; background: #e04a2f; color: #fdf9f2; font: 400 1.5em/1 "Saira Stencil One", Impact, sans-serif; margin: 0 -.735em; }
#jagd .zeit { display: flex; align-items: center; justify-content: space-between; margin: .36em 0 .2em; font: 400 2.45em/1 "Saira Stencil One", Impact, sans-serif; }
#jagd em { padding: .16em .36em .08em; border: .13em solid; font: 400 .54em/1.1 "Saira Stencil One", Impact, sans-serif; transform: rotate(7deg); }
#jagd.an em { animation: jagdstempel .26s 1s cubic-bezier(.3, 0, .6, 1) backwards; }
@keyframes jagdstempel { from { transform: rotate(-4deg) scale(3.2); opacity: 0; } 70% { transform: rotate(7deg) scale(.93); opacity: 1; } }
#jagd .gold { color: #b98300; } #jagd .silber { color: #71808a; } #jagd .bronze { color: #a55a2a; }
#jagd dl { display: grid; grid-template-columns: auto 1fr 3.1em; gap: .16em .5em; margin: .4em 0 .6em; padding: .5em 0; border: solid #20262c; border-width: .08em 0; }
#jagd dt { opacity: .72; } #jagd dd { margin: 0; text-align: right; font-weight: 800; } #jagd .vor { color: #0f7a70; } #jagd .nach { color: #c22f1e; }
#jagd p { margin: .25em 0 0; } #jagd kbd { display: inline-block; font: inherit; font-weight: 800; line-height: 1.1; padding: .02em .42em .06em; background: #20262c; color: #fdf9f2; border-radius: .18em; }
@media (prefers-reduced-motion: reduce) { #jagd.an { transition: none; } #jagd.an em { animation: none; } }`;
const comma = (v, d) => v.toFixed(d).replace('.', ',');
function createResult(keyR) {
  const el = h('section'); el.id = 'jagd'; document.head.append(h('style', '', CSS)); document.body.append(el);
  let shown = null;
  // Im schmalen Fenster steht die Uhr samt „R bringt dich zurück zum Start“ rechts. Dann fängt die Karte erst darunter an und ist kleiner, sonst liegt sie auf der Meldung in der Mitte.
  const under = new ResizeObserver(() => { el.style.top = ''; const u = document.querySelector('.hu-zeit').getBoundingClientRect(); if (u.right > el.offsetLeft && u.bottom + 12 > el.offsetTop) el.style.top = `${u.bottom + 12}px`; });
  const row = (n, v, d) => [h('dt', '', n), h('dd', '', v), h('dd', d > 0 ? 'nach' : 'vor', Number.isFinite(d) ? `${d > 0 ? '+' : '−'}${comma(Math.abs(d), 2)}` : '')];
  return (L, name) => {
    if (L === shown) return;
    shown = L; el.classList.toggle('an', !!L); under.disconnect(); if (!L) return;
    for (const e of document.querySelectorAll('.hu, .hu-zeit')) under.observe(e);
    const n = L.marks.length, of = (i) => (i < n - 1 ? `${(i + 1) * DISC.split} Scheiben` : 'Alle');
    el.replaceChildren(h('header', '', 'Scheibenjagd'), h('div', '', name), h('div', 'zeit', lap(L.time), h('em', L.medal.id, L.medal.name)), h('dl', '', L.marks.flatMap((t, i) => row(of(i), lap(t), t - L.was[i])), row('Im Flug oder schnell', `${L.air} × ${comma(DISC.air, 1)} s`), row('In die Mitte', `${L.mid} × ${comma(DISC.mid, 1)} s`)),
      h('p', '', L.record ? (L.old === null ? 'Das ist jetzt deine Bestzeit.' : 'Neue Bestzeit!') : `Deine Bestzeit: ${lap(L.old)}`),
      ...(L.next ? [h('p', '', `Bis ${L.next.name} fehlen ${comma(L.need, 1)} Sekunden.`)] : []), h('p', '', h('kbd', '', keyR()), ' Gleich noch mal'));
  };
}

export function createScheiben({ scene, camera, bus, fx, G, settings = {} }) {
  const result = createResult(() => keyName(settings, 'reload')), V = {}, O = new THREE.Object3D(), shape = build();
  const layer = (n, pale) => {
    const g = shape.clone(), m = new THREE.InstancedMesh(g, paint(pale), n), how = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4), more = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3);
    g.setAttribute('aHow', how); g.setAttribute('aMore', more);
    m.frustumCulled = false; m.visible = false; m.count = 0; if (pale) m.renderOrder = 4;
    scene.add(m);
    // Eine Scheibe dazu: D = { x,y,z, yaw, pitch, t, rest, arm, gold, size }
    m.put = (D) => { const i = m.count++; O.position.set(D.x, D.y, D.z); O.updateMatrix(); m.setMatrixAt(i, O.matrix); how.setXYZW(i, D.yaw, D.pitch, D.t, D.rest); more.setXYZ(i, D.arm, D.gold, D.size); m.instanceMatrix.needsUpdate = how.needsUpdate = more.needsUpdate = true; m.visible = true; };
    return m;
  };
  const full = layer(MAX, false), pale = layer(1, true), seen = new Map(), bits = []; let see = 0;

  // Gutschriften stehen kurz an der Scheibe, als Schrift über dem Bild und unter dem HUD
  const notes = Array.from({ length: 4 }, () => {
    const e = document.createElement('div');
    e.style.cssText = `position:fixed;left:0;top:0;visibility:hidden;pointer-events:none;text-align:center;white-space:nowrap;color:#fff;font:400 clamp(20px,2.1vw,38px)/1 "Saira Stencil One",Impact,sans-serif;-webkit-text-stroke:.22em ${INK};paint-order:stroke fill`;
    document.querySelector('#c')?.after(e);
    return Object.assign(e, { t: 9 });
  });
  const line = (v, text, col) => `<div style="color:${col}">−${v.toFixed(1).replace('.', ',')} s <span style="font:700 .62em/1 'Saira Condensed','Arial Narrow',sans-serif">${text}</span></div>`;

  const face = (T) => { const e = camera.position, dx = e.x - T.x, dz = e.z - T.z, p = Math.atan2(e.y - T.y, Math.sqrt(dx * dx + dz * dz)); return { yaw: Math.atan2(dx, dz), pitch: T.kind === 'dach' ? clamp(p, -0.35, 0.35) : p }; }; // auf dem Pfosten nur ein wenig, sonst steckt er drin
  const look = (T) => ({ x: T.x, y: T.y, z: T.z, ...face(T), t: -1, rest: { wand: 2, dach: 3, ballon: 4 }[T.kind], arm: Math.atan2(T.nx, T.nz), gold: 0, size: 1 });
  const off = [
    bus.on('target', (d) => {
      if (d.what !== 'hit') return;
      const S = G()?.mode?.discs, T = S?.list.find((q) => q.x === d.x && q.y === d.y && q.z === d.z); if (!T) return;
      bits.push({ ...look(T), t: 0, gold: seen.get(T)?.gold ?? 1 }); if (bits.length > MAX - 1) bits.shift();
      for (let i = 0; i < 9; i++) fx.puff?.(T.x, T.y, T.z, rand(-3, 3), rand(0, 4), rand(-3, 3), rand(0.05, 0.12), rand(0.35, 0.7), i % 2 ? WHITE : RED, 9, 2);
      if (!d.air && !d.bull) return;
      const n = notes.reduce((a, b) => (b.t > a.t ? b : a)), f = G().byId.get('me');
      n.innerHTML = (d.air ? line(DISC.air, f?.s.ground ? 'Tempo' : 'im Flug', '#ffc02e') : '') + (d.bull ? line(DISC.mid, 'Mitte', '#fdf9f2') : ''); // Gold steht für Schwung
      n.t = 0; n.at = T;
    }),
    bus.on('match', () => { bits.length = 0; seen.clear(); for (const n of notes) n.t = 9; }),
  ];

  const p = new THREE.Vector3();
  // game = null: Gerade läuft etwas anderes, zum Beispiel eine Aufnahme
  V.update = (dt, game) => {
    const S = game?.mode?.discs; result(S?.last ?? null, game?.map.name); full.count = pale.count = 0; full.visible = pale.visible = false;
    for (const n of notes) {
      if (n.t > 1.2) { if (n.style.visibility !== 'hidden') n.style.visibility = 'hidden'; continue; }
      n.t += dt; p.set(n.at.x, n.at.y + 0.75, n.at.z).project(camera);
      const on = S && p.z < 1 && Math.abs(p.x) < 1.1; n.style.visibility = on ? 'visible' : 'hidden'; if (!on) continue;
      n.style.transform = `translate(${((p.x + 1) / 2 * innerWidth).toFixed(1)}px,${((1 - p.y) / 2 * innerHeight - n.t * 34).toFixed(1)}px) translate(-50%,-100%) scale(${(1 + 0.5 * Math.max(0, 1 - n.t / 0.1)).toFixed(2)})`; n.style.opacity = clamp((1.2 - n.t) / 0.35, 0, 1).toFixed(2);
    }
    if (!S) return;
    for (let i = bits.length - 1; i >= 0; i--) if ((bits[i].t += dt) > LIFE) bits.splice(i, 1);
    for (const T of [...seen.keys()]) if (!S.up.includes(T)) seen.delete(T);
    S.up.forEach((T, i) => {
      const m = seen.get(T) ?? { size: 0, gold: 0, pop: 0 }, D = look(T); seen.set(T, m);
      m.size += (1 - m.size) * Math.min(1, dt * 12);
      if (!i && !m.now) { m.now = true; m.pop = 1; } // ist dran: ein kurzer Ruck
      m.gold += ((i ? 0 : 1) - m.gold) * Math.min(1, dt * 14); m.pop = Math.max(0, m.pop - dt * 3.5);
      D.gold = m.gold; D.size = m.size * (1 + Math.sin(m.pop * Math.PI) * 0.35);
      if (!i) return full.put(D);
      // Frei zu sehen: kräftig und so groß, wie sie ist, denn dann lohnt sich schon der Schuss. Hinter einer Wand nur ein Hauch, dafür von weitem größer
      const e = camera.position, away = Math.sqrt((e.x - T.x) ** 2 + (e.y - T.y) ** 2 + (e.z - T.z) ** 2);
      see += ((game.world.sees(e.x, e.y, e.z, T.x, T.y, T.z) ? 1 : 0) - see) * Math.min(1, dt * 10);
      pale.material.opacity = 0.36 + 0.42 * see; D.size *= 1 + (1 - see) * clamp(away / 16 - 1, 0, 2.2); pale.put(D);
    });
    for (const b of bits) full.put(b);
  };
  V.dispose = () => { off.forEach((fn) => fn()); for (const m of [full, pale]) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); m.dispose(); } for (const n of notes) n.remove(); };
  return V;
}
