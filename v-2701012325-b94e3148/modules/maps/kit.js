// Erweiterter Baukasten für die neuen Maps: alles aus js/mapkit.js plus Rampen, Treppen, Felsen, Bäume, Rutschen, Pfeilwände, Platten mit Ziel.
// const k = createMapKit();  k.B(...), k.ramp(...), k.tree(...)
import { createKit, COL } from '../../js/mapkit.js';
import './patterns.js';

// Gemeinsame Farbsprache fürs Movement in allen Maps
export const MOVE = { wallrun: 0x2ec4d6, shaft: 0x23c4a5, slide: 0xffc52e, surf: 0x8b5cf6, hook: 0xff5a36, hop: 0xff9f1c, goal: 0x59d66b };
export { COL };

const G = 25; // Schwerkraft aus js/move.js (M.gravity)
const BOX = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]]; // unten, oben, Nord(-z), Ost(+x), Süd(+z), West(-x)
const DIR = { n: [0, -1], s: [0, 1], e: [1, 0], w: [-1, 0] };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], unit = (a) => { const l = Math.hypot(...a) || 1; return a.map((v) => v / l); };

// Konvexe Hülle weniger Punkte (bis etwa 24), ebene Flächen werden zusammengefasst
export function hullOf(points) {
  const P = []; for (const p of points) if (!P.some((q) => Math.hypot(...sub(p, q)) < 1e-4)) P.push(p);
  const planes = [], n = P.length;
  for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) for (let k = j + 1; k < n; k++) {
    let m = cross(sub(P[j], P[i]), sub(P[k], P[i])); if (Math.hypot(...m) < 1e-7) continue; m = unit(m);
    let d = dot(m, P[i]), lo = 0, hi = 0; for (const p of P) { const e = dot(m, p) - d; lo = Math.min(lo, e); hi = Math.max(hi, e); }
    const eps = 2e-3; if (hi > eps && lo < -eps) continue; if (hi > eps) { m = m.map((v) => -v); d = -d; }
    if (!planes.some((q) => dot(q.m, m) > 0.99995 && Math.abs(q.d - d) < 4e-3)) planes.push({ m, d });
  }
  const used = new Map(), verts = [], faces = [];
  for (const { m, d } of planes) {
    const on = P.map((p, i) => i).filter((i) => Math.abs(dot(m, P[i]) - d) < 4e-3); if (on.length < 3) continue;
    const c = [0, 1, 2].map((k) => on.reduce((s, i) => s + P[i][k], 0) / on.length), u = unit(sub(P[on[0]], c)), v = cross(m, u);
    const ring = on.map((i) => [Math.atan2(dot(sub(P[i], c), v), dot(sub(P[i], c), u)), i]).sort((a, b) => a[0] - b[0]).map((e) => e[1]);
    for (let q = 0; q < ring.length && ring.length > 3; q++) { // Punkte, die minimal nach innen liegen, gäben eine Kerbe
      const a = P[ring[(q + ring.length - 1) % ring.length]], b = P[ring[q]], e = P[ring[(q + 1) % ring.length]];
      if (dot(cross(sub(b, a), sub(e, b)), m) < -1e-6) { ring.splice(q, 1); q = -1; }
    }
    faces.push(ring.map((i) => { if (!used.has(i)) { used.set(i, verts.length); verts.push(P[i]); } return used.get(i); }));
  }
  return [verts, faces];
}

const ICO = (() => { const t = (1 + Math.sqrt(5)) / 2; return [[-1, t, 0], [1, t, 0], [-1, -t, 0], [1, -t, 0], [0, -1, t], [0, 1, t], [0, -1, -t], [0, 1, -t], [t, 0, -1], [t, 0, 1], [-t, 0, -1], [-t, 0, 1]].map(unit); })();

// Zielorte fürs Eilpaket (js/modes.js): je [x, y, z], ebener freier Boden im Umkreis von 3,2 m, zu Fuß erreichbar, gut verteilt.
// Ohne Angabe sucht das Spiel selbst, aber nur nah an den Startpunkten. from = nächster Startpunkt, dort fällt das Paket für diesen Ring nie herunter
export const ringsAt = (spawns, list) => list.map(([x, y, z]) => ({ x, y, z, from: spawns.reduce((a, p) => (Math.hypot(p.x - x, p.z - z) < Math.hypot(a.x - x, a.z - z) ? p : a)) }));

export function createMapKit(seed = 7) {
  const kit = createKit(), { put: put0, B, R, X, O, beam, labels, pads, spawns } = kit, boosts = [];
  // Wie put aus js/mapkit.js, aber verzogene Flächen (über 8 mm) werden in Dreiecke geteilt. Sonst passen Bild und Kollision nicht zusammen.
  const put = (verts, faces, o = {}) => {
    const F = [], M2 = []; let split = false;
    faces.forEach((f, i) => {
      const c = [0, 1, 2].map((q) => f.reduce((s, j) => s + verts[j][q], 0) / f.length), m = [0, 0, 0];
      f.forEach((j, q) => { const n = cross(sub(verts[j], c), sub(verts[f[(q + 1) % f.length]], c)); for (let w = 0; w < 3; w++) m[w] += n[w]; });
      const n = unit(m), h = f.map((j) => dot(sub(verts[j], c), n)); let parts = [f];
      if (f.length > 3 && Math.max(...h) - Math.min(...h) > 0.008) {
        split = true;
        const mid = [0, 1, 2].map((q) => verts.reduce((s, v) => s + v[q], 0) / verts.length), out = dot(sub(c, mid), n) < 0 ? -1 : 1; // Körper bleibt nach außen gewölbt
        if (f.length === 4 && (h[0] + h[2] - h[1] - h[3]) * out < 0) parts = [[f[1], f[2], f[3]], [f[1], f[3], f[0]]];
        else parts = f.slice(2).map((_, q) => [f[0], f[q + 1], f[q + 2]]);
      }
      for (const t of parts) { F.push(t); M2.push(o.mats?.[i] ?? null); }
    });
    return put0(verts, split ? F : faces, split && o.mats ? { ...o, mats: M2 } : o);
  };
  let q = seed * 7919 + 13; const rnd = (a = 1, b) => { q = (q * 16807) % 2147483647; const r = q / 2147483647; return b === undefined ? r * a : a + r * (b - a); };

  const hull = (points, o) => put(...hullOf(points), o);
  // Rampe: Grundfläche, steigt von y0 auf y1 in Richtung to ('n','s','e','w'). thick = Dicke der Platte, ohne thick massiv bis base
  const ramp = (x0, z0, x1, z1, y0, y1, to, { thick, base = Math.min(y0, y1), ...o } = {}) => {
    const h = (x, z) => { const t = to === 'n' ? (z1 - z) / (z1 - z0) : to === 's' ? (z - z0) / (z1 - z0) : to === 'e' ? (x - x0) / (x1 - x0) : (x1 - x) / (x1 - x0); return y0 + (y1 - y0) * t; };
    const c = [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
    return hull([...c.map(([x, z]) => [x, h(x, z), z]), ...c.map(([x, z]) => [x, thick ? h(x, z) - thick : base, z])], { cell: 1, ...o });
  };
  // Treppe aus vollen Stufen, Stufenhöhe höchstens 0,5 m
  const stairs = (x0, z0, x1, z1, y0, y1, to, o = {}) => {
    const n = o.n ?? Math.max(1, Math.ceil(Math.abs(y1 - y0) / 0.4)), base = o.base ?? Math.min(y0, y1);
    for (let i = 0; i < n; i++) {
      const a = i / n, b = 1, y = y0 + (y1 - y0) * (i + 1) / n, L = (u) => (to === 'n' ? [x0, z0, x1, z1 - (z1 - z0) * u] : to === 's' ? [x0, z0 + (z1 - z0) * u, x1, z1] : to === 'e' ? [x0 + (x1 - x0) * u, z0, x1, z1] : [x0, z0, x1 - (x1 - x0) * u, z1]);
      const [ax, az, bx, bz] = L(a); B(ax, i ? y0 + (y1 - y0) * i / n : base, az, bx, y, bz, { cell: 1.2, ...o });
      void b;
    }
  };
  // Wand oder Boden mit Pfeilen in Laufrichtung to. glow: leuchtende Pfeile (für dunkle Maps)
  const arrows = (x0, y0, z0, x1, y1, z1, to, { glow = false, top = false, ...o } = {}) => {
    const [dx, dz] = DIR[to], a = glow ? 'glowArrow' : 'arrow', U = [null, null, [-1, 0], [0, -1], [1, 0], [0, 1]], side = o.mat ?? 'plain';
    const mats = U.map((u) => { if (!u) return side; const s = u[0] * dx + u[1] * dz; return s > 0.5 ? a : s < -0.5 ? a + 'Back' : side; });
    const deg = { e: 0, n: 90, w: 180, s: 270 }[to]; if (top) { mats[1] = a; for (let i = 2; i < 6; i++) mats[i] = side; }
    return B(x0, y0, z0, x1, y1, z1, { col: MOVE.wallrun, foot: 'metal', cell: 1.2, ...o, mat: side, mats, dir: deg });
  };
  // Schubfläche: gibt einmal add m/s dazu, wenn du sie betrittst (höchstens alle 0,5 s), up = Schub nach oben
  const boost = (x0, z0, x1, z1, y, to, add = 9, { up = 0, ...o } = {}) => {
    const [dx, dz] = DIR[to]; boosts.push({ x0, z0, x1, z1, y, vx: dx * add, vy: up, vz: dz * add });
    arrows(x0, y, z0, x1, y + 0.03, z1, to, { top: true, glow: true, decor: true, thin: true, col: MOVE.goal, ...o });
  };
  // Sprungplatte. h = Scheitelhöhe über der Platte, to = [x,y,z] Landepunkt (ohne to: senkrecht)
  const pad = (x, y, z, h, to, r = 1.15) => {
    const vy = Math.sqrt(2 * G * h); let vx = 0, vz = 0, t = 0;
    if (to) { const drop = to[1] - y; t = (vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * drop))) / G; vx = (to[0] - x) / t; vz = (to[2] - z) / t; }
    // t = Flugzeit bis zum Ziel: So lange zählen W und S nicht, und wer am Rand der Platte draufkommt, landet trotzdem am selben Fleck
    pads.push({ x, y, z, r, vx: +vx.toFixed(2), vy: +vy.toFixed(2), vz: +vz.toFixed(2), ...(to ? { t: +t.toFixed(2) } : {}) });
  };
  // Unregelmäßiger Fels: Mitte unten, Radius, Höhe. top < 1 macht ihn oben schmaler, flat: ebene Oberseite
  const rock = (x, y, z, r, h, { n = 7, top = 0.7, flat = true, rough = 0.22, sx = 1, sz = 1, ...o } = {}) => {
    const p = [], a0 = rnd(6.28);
    for (const [k, w] of [[0, 1], [0.55, (1 + top) / 2 * 1.08], [1, top]]) for (let i = 0; i < n; i++) { const a = a0 + i / n * 6.2832 + rnd(-0.18, 0.18), e = r * w * (1 - rnd(rough)); p.push([x + Math.cos(a) * e * sx, y + h * (k === 1 && !flat ? 1 - rnd(rough) : k), z + Math.sin(a) * e * sz]); }
    return hull(p, { mat: 'rock', col: 0x8d8478, cell: 1.6, ...o });
  };
  const blob = (x, y, z, rx, ry, rz, o) => { const c = Math.cos(rnd(6.28)), s = Math.sin(rnd(6.28)), l = Math.hypot(c, s) || 1; return hull(ICO.map(([a, b, e]) => [x + (a * c - e * s) / l * rx, y + b * ry, z + (a * s + e * c) / l * rz]), { cell: 3, ...o }); };
  // Bäume: Stamm fest, Krone nur Optik. solid: true macht auch die Krone fest, nötig überall, wo gekämpft wird (sonst versteckt sich darin jemand, den man nicht sieht)
  const tree = (x, y, z, h = 7, { solid = false, ...o } = {}) => {
    const t = h * 0.045 + 0.08; O(x, y, z, t * 1.25, t, h * 0.55, 6, { mat: 'bark', col: 0x7a5a3c, foot: 'wood', cell: 2 });
    for (const [a, b, c, s] of [[0, 0.68, 0, 0.30], [0.16, 0.56, 0.08, 0.21], [-0.13, 0.60, -0.12, 0.22]]) blob(x + a * h, y + b * h, z + c * h, s * h, s * h * 0.85, s * h, { decor: !solid, mat: 'grass', foot: 'wood', col: o.col ?? 0x5fae45, cell: 4, ...o });
  };
  const pine = (x, y, z, h = 8, o = {}) => {
    const t = h * 0.035 + 0.07; O(x, y, z, t * 1.3, t, h * 0.3, 6, { mat: 'bark', col: 0x6b4d36, foot: 'wood', cell: 2 });
    for (const [a, r, c] of [[0.16, 0.25, 0.42], [0.42, 0.19, 0.34], [0.66, 0.13, 0.34]]) O(x, y + a * h, z, r * h, 0.02, c * h, 7, { decor: true, mat: 'plain', col: o.col ?? 0x2f7d5b, cell: 4, ...o });
    if (o.snow) for (const [a, r, c] of [[0.36, 0.125, 0.225], [0.575, 0.095, 0.19], [0.81, 0.07, 0.195]]) O(x, y + a * h, z, r * h, 0.015, c * h, 7, { decor: true, mat: 'snow', col: 0xf2f7fc, cell: 4 });
  };
  const palm = (x, y, z, h = 7, o = {}) => {
    const lean = o.lean ?? 0.12, a0 = rnd(6.28), at = (t) => [x + Math.cos(a0) * lean * h * t * t, y + h * t, z + Math.sin(a0) * lean * h * t * t];
    for (let i = 0; i < 3; i++) beam(at(i / 3), at((i + 1) / 3), 0.42 - i * 0.06, 0.42 - i * 0.06, { mat: 'bark', col: 0xa07a4c, foot: 'wood', cell: 2 });
    const c = at(1); for (let i = 0; i < 7; i++) { const a = a0 + i / 7 * 6.2832, l = h * rnd(0.36, 0.46), m = [c[0] + Math.cos(a) * l * 0.55, c[1] + h * 0.07, c[2] + Math.sin(a) * l * 0.55], e = [c[0] + Math.cos(a) * l, c[1] - h * 0.12, c[2] + Math.sin(a) * l]; beam(c, m, 0.7, 0.07, { decor: true, mat: 'plain', col: 0x4f9d46, cell: 3 }); beam(m, e, 0.5, 0.06, { decor: true, mat: 'plain', col: 0x5fb050, cell: 3 }); }
  };
  // Rinne oder Rutsche entlang von Punkten (tiefste Linie). r = Radius, arc = halber Öffnungswinkel in Grad, n = Bretter im Querschnitt
  const chute = (pts, r, { n = 5, arc = 75, thick = 0.22, bank = 0, ...o } = {}) => {
    const S = pts.map((p, i) => {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], t = unit(sub(b, a)); let s = unit(cross(t, [0, 1, 0])), u = cross(s, t);
      const w = (typeof bank === 'function' ? bank(i) : bank) * Math.PI / 180; if (w) { const c = Math.cos(w), e = Math.sin(w), s2 = s.map((v, k) => v * c + u[k] * e); u = u.map((v, k) => v * c - s[k] * e); s = s2; }
      const at = (f, R2) => [0, 1, 2].map((k) => p[k] + u[k] * (r - R2 * Math.cos(f)) + s[k] * R2 * Math.sin(f));
      return Array.from({ length: n + 1 }, (_, k) => { const f = (-arc + 2 * arc * k / n) * Math.PI / 180; return [at(f, r), at(f, r + thick)]; });
    });
    for (let i = 0; i + 1 < S.length; i++) for (let k = 0; k < n; k++) hull([...S[i][k], ...S[i][k + 1], ...S[i + 1][k], ...S[i + 1][k + 1]], { mat: 'plain', col: MOVE.slide, foot: 'metal', cell: 1.4, ...o });
  };
  // Viertelrohr: wird von flach zu senkrecht. axis 'x'|'z' = Längsrichtung, (a, y) = Beginn der Rundung, side = +1/-1 Richtung der Wand
  const quarter = (axis, from, to, a, y, r, side, { n = 5, thick = 0.4, end = 90, ...o } = {}) => {
    const at = (f, R2) => [a + side * R2 * Math.sin(f), y + r - R2 * Math.cos(f)];
    for (let i = 0; i < n; i++) { const f0 = end * i / n * Math.PI / 180, f1 = end * (i + 1) / n * Math.PI / 180; X(axis, from, to, side > 0 ? [at(f0, r), at(f1, r), at(f1, r + thick), at(f0, r + thick)] : [at(f1, r), at(f0, r), at(f0, r + thick), at(f1, r + thick)], { mat: 'plain', col: MOVE.slide, cell: 1.4, ...o }); }
  };
  // Ring zum Durchfliegen, nur Optik. axis = Flugrichtung 'x'|'z'
  const ring = (x, y, z, r, axis = 'z', o = {}) => { const n = o.n ?? 12, w = o.w ?? 0.35; for (let i = 0; i < n; i++) { const p = (k) => { const a = k / n * 6.2832; return axis === 'z' ? [x + Math.cos(a) * r, y + Math.sin(a) * r, z] : [x, y + Math.sin(a) * r, z + Math.cos(a) * r]; }; beam(p(i), p(i + 1), w, w, { decor: true, mat: 'plain', col: MOVE.goal, cell: 3, ...o }); } };
  // Surf-Rampe aus einem Stück entlang der Gratlinie A -> B (beliebige Richtung, darf fallen). deg = Neigung (48 bis 56 surft am besten), h = Höhe der Schräge,
  // side: 0 = beide Seiten (Satteldach), 1 = Schräge rechts von der Fahrtrichtung, -1 = links. Mit side fährt man rechts bzw. links VOM Grat, die Rampe selbst liegt also auf der anderen Seite.
  const surf = (A, B2, { deg = 52, h = 9, side = 0, back = 0.4, ...o } = {}) => {
    const dx = B2[0] - A[0], dz = B2[2] - A[2], l = Math.hypot(dx, dz), rx = -dz / l, rz = dx / l, w = h / Math.tan(deg * Math.PI / 180);
    const at = (p, u, v) => [p[0] + rx * u, p[1] + v, p[2] + rz * u], R2 = side >= 0 ? w : back, L2 = side <= 0 ? w : back;
    return hull([A, B2].flatMap((p) => [at(p, 0, 0), at(p, R2, -h), at(p, -L2, -h), ...(side ? [at(p, -side * back, 0)] : [])]), { mat: 'plain', col: MOVE.surf, foot: 'metal', cell: 1.6, ...o });
  };
  // Zone für Parcours samt Leuchtring und Torbogen. kind: 'start' | 'check' | 'finish'. deg = Blickrichtung in Grad (0 = Norden, 90 = Westen). Gibt die Zone fürs course-Objekt zurück.
  const zone = (kind, x, y, z, r, deg, { h = 4, label = { start: 'START', check: 'CHECKPOINT', finish: 'ZIEL' }[kind], gate = true, wide = r, tall = 4.2, low } = {}) => {
    const col = { start: 0x59d66b, check: 0xffb52e, finish: 0xffd84a }[kind], yaw = deg * Math.PI / 180, n = 20, P = (i, q) => [x + Math.cos(i / n * 6.2832) * q, y + 0.035, z + Math.sin(i / n * 6.2832) * q];
    for (let i = 0; i < n; i++) beam(P(i, r), P(i + 1, r), 0.2, 0.05, { decor: true, thin: true, mat: 'neon', col, cell: 9 });
    if (gate) {
      const s = [Math.cos(yaw), -Math.sin(yaw)], f = [-Math.sin(yaw), -Math.cos(yaw)], g = (u, v) => [x + s[0] * u, y + v, z + s[1] * u], w = wide + 0.35, D = { decor: true, col, cell: 3 };
      for (const q of [-1, 1]) { beam(g(q * w, 0), g(q * w, tall), 0.36, 0.36, D); beam(g(q * w, tall), g(q * w * 0.6, tall + 1.1), 0.36, 0.36, D); }
      beam(g(-w * 0.62, tall + 1.1), g(w * 0.62, tall + 1.1), 0.3, 1.0, D); // 0,3 tief, 1 hoch: Platz für die Schrift
      if (label) for (const q of [-1, 1]) text(label, x + f[0] * q * 0.17, y + tall + 1.1, z + f[1] * q * 0.17, q > 0 ? deg + 180 : deg, w * 1.16, 0.8, '#1c2733', false);
    }
    return { x, y, z, r, h, yaw, ...(low !== undefined ? { low } : {}) };
  };
  // Schild auf eine Fläche: yaw in Grad, 0 = Schrift schaut nach Süden (+z), 90 = nach Osten (+x), 180 = Norden, -90 = Westen
  const text = (t, x, y, z, yaw, w, h, ink = '#f6f4ec', big = false) => labels.push({ text: t, x, y, z, yaw, w, h, ink, big });
  // Unsichtbare Begrenzung (nur Kollision)
  const clip = (x0, y0, z0, x1, y1, z1) => { const b = B(x0, y0, z0, x1, y1, z1, { col: 0, foot: 'stone' }); b.clip = true; return b; };
  // Unsichtbare Wand am Kartenrand: hält Spieler auf, Schüsse und Haken fliegen durch
  const skywall = (...a) => { const b = clip(...a); b.sky = true; return b; };
  // Glatte Fläche: Der Haken findet hier keinen Halt. slick(B(...)) oder slick(liste)
  const slick = (b) => { for (const x of [b].flat()) x.slick = true; return b; };
  const parasol = (x, y, z, r, h, col, o = {}) => { O(x, y, z, 0.06, 0.05, h, 6, { mat: 'steel', col: 0xe8e8e0, cell: 3, thin: true, decor: true }); O(x, y + h - r * 0.32, z, r, 0.05, r * 0.36, 8, { mat: 'stripes', col, foot: 'wood', cell: 2, ...o }); };
  return { ...kit, put, boosts, rnd, hull, ramp, stairs, arrows, boost, pad, rock, blob, tree, pine, palm, chute, quarter, ring, text, clip, skywall, slick, parasol, surf, zone, BOX, MOVE, COL };
}
