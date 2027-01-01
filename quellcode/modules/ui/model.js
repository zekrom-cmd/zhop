// Kleiner Software-Renderer für Vorschaubilder im Menü: ganze Karten, Waffen, Figuren. Ohne WebGL, ohne three.
//
// Leitidee: Die Kamera ist eine Parallelprojektion, also ist auf dem Bildschirm alles linear: Tiefe, Muster, Schatten.
// Erst schreibt jedes Dreieck nur seine Nummer in ein feines Raster. Danach wird jeder Pixel einmal je sichtbarem
// Dreieck beleuchtet und nach Deckung gemischt. So sind die Kanten glatt, und das Licht bleibt billig.
import { lightOf } from '../../js/light.js';
import { lin } from '../../js/math.js';
import { frame } from '../../js/meshgen.js';

const { min, max, abs, ceil, floor, round, sqrt, sin, cos, atan2, PI } = Math;
const clamp = (x, a, b) => (x < a ? a : x > b ? b : x);
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (x, y, z = 0) => sqrt(x * x + y * y + z * z); // viel schneller als Math.hypot
const norm = (a) => { const l = len(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mixed = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

/* ------------------------------------------------------------- Dreiecke */

// Merker je Dreieck: beidseitig, wirft keinen Schatten, Farbe verläuft, leuchtet selbst, Schrift, Normale verläuft
const BOTH = 1, GHOST = 2, MIX = 4, GLOW = 8, TEXT = 16, ROUND = 32;

// Alles liegt in flachen Feldern: pos, nor, col je Ecke (Meter, Normale, lineare Farbe), edge = Kantenlicht für die
// Kanten 01, 12, 20, flag = Merker, face = Nummer in faces (Muster der Fläche, 0 = keins), lead = erstes Dreieck derselben Ebene.
const FIELDS = {
  pos: [Float32Array, 9], nor: [Float32Array, 9], col: [Float32Array, 9], edge: [Float32Array, 3],
  flag: [Uint8Array, 1], face: [Uint32Array, 1], lead: [Uint32Array, 1],
};

function soup(cap = 256) {
  const t = { n: 0, cap, faces: [null] };
  for (const k in FIELDS) t[k] = new FIELDS[k][0](cap * FIELDS[k][1]);
  return t;
}

function room(t, more) {
  if (t.n + more <= t.cap) return;
  t.cap = max(t.cap * 2, t.n + more);
  for (const k in FIELDS) { const a = new FIELDS[k][0](t.cap * FIELDS[k][1]); a.set(t[k]); t[k] = a; }
}

// Ebenes, konvexes Vieleck als Fächer. edge[i] ist das Kantenlicht von Ecke i nach i + 1.
function fan(t, p, n, col, edge = null, flag = 0, face = 0) {
  const m = p.length, first = t.n, h = dot(p[0], n), even = p.every((q) => abs(dot(q, n) - h) < 0.002);
  room(t, m);
  for (let k = 1; k + 1 < m; k++) {
    const i = t.n++, o = i * 9;
    for (let c = 0; c < 3; c++) {
      const v = p[c ? k + c - 1 : 0];
      for (let j = 0; j < 3; j++) { t.pos[o + c * 3 + j] = v[j]; t.nor[o + c * 3 + j] = n[j]; t.col[o + c * 3 + j] = col[j]; }
    }
    if (edge) { t.edge[i * 3] = k === 1 ? edge[0] : 0; t.edge[i * 3 + 1] = edge[k]; t.edge[i * 3 + 2] = k + 2 === m ? edge[m - 1] : 0; }
    t.flag[i] = flag; t.face[i] = face; t.lead[i] = even ? first : i;
  }
}

// Maße einer Fläche für das Muster: U und V sind ihre Achsen in der Welt
function addFace(t, kind, p, U, V, more) {
  const u = p.map((q) => dot(q, U)), v = p.map((q) => dot(q, V)), u0 = min(...u), v0 = min(...v);
  return t.faces.push({ kind, U, V, u0, v0, du: max(...u) - u0, dv: max(...v) - v0, ...more }) - 1;
}

/* ---------------------------------------------------------------- Karte */

// Muster, die das Modell zeichnen kann. Alles andere ist einfach lackiert.
const RIBS = 1, TOP = 2, SHEET = 3, DOORS = 4, HAZARD = 5, WOOD = 6, BRICK = 7, CONCRETE = 8, GLASS = 9, LAMP = 10;
const KIND = {
  ribs: RIBS, top: TOP, sheet: SHEET, doors: DOORS, hazard: HAZARD, wood: WOOD, brick: BRICK, concrete: CONCRETE, glass: GLASS, lamp: LAMP,
};
// Lackkanten je Material, Vorgabe 1
const RIM = { concrete: 0.6, asphalt: 0.4, sand: 0.3, paint: 0, glass: 0.3, lamp: 0, grass: 0, snow: 0.3, rock: 0.5, tiles: 0.6 };
const WHITE = [1, 1, 1];

// Kantenlicht zwischen zwei Nachbarflächen: nur wo es knickt, oben am hellsten, an Unterkanten keins
function rim(n, m) {
  if (!m) return 0;
  const l = len(n[0] + m[0], n[1] + m[1], n[2] + m[2]) || 1;
  return clamp((0.94 - dot(n, m)) * 1.6, 0, 1) * clamp(0.42 + 0.8 * (n[1] + m[1]) / l, 0, 1);
}

// Körper an einer Ebene abschneiden, behält s * p[k] >= s * c. Die Schnittfläche bekommt einen Deckel.
function slice(list, k, c, s) {
  const out = [], cap = [];
  for (const f of list) {
    const p = [], e = [];
    f.p.forEach((a, i) => {
      const b = f.p[(i + 1) % f.p.length], da = s * (a[k] - c), db = s * (b[k] - c);
      if (da >= 0) { p.push(a); e.push(f.e[i]); }
      if ((da >= 0) === (db >= 0)) return;
      const q = mixed(a, b, da / (da - db));
      p.push(q); cap.push(q);
      e.push(da >= 0 ? 0 : f.e[i]);
    });
    if (p.length > 2) out.push({ ...f, p, e });
  }
  if (cap.length < 3) return out;
  const u = (k + 1) % 3, v = (k + 2) % 3, m = [0, 1, 2].map((j) => cap.reduce((a, q) => a + q[j], 0) / cap.length);
  const turn = (q) => atan2(q[v] - m[v], q[u] - m[u]) * -s, n = [0, 0, 0];
  n[k] = -s;
  out.push({ p: cap.sort((a, b) => turn(a) - turn(b)), n, e: cap.map(() => 0), mat: 'plain' });
  return out;
}

function addBody(t, b, lo, hi) {
  for (let k = 0; k < 3; k++) if (b.max[k] <= lo[k] || b.min[k] >= hi[k]) return;
  const near = new Map();
  b.faces.forEach((f, i) => { for (let k = 0; k < f.length; k++) near.set(f[k] * 4096 + f[(k + 1) % f.length], i); });
  let list = b.faces.map((f, i) => ({
    p: f.map((v) => b.verts[v]), n: b.normals[i], mat: (b.mats && b.mats[i]) || b.mat,
    e: f.map((v, k) => (b.thin ? 0 : rim(b.normals[i], b.normals[near.get(f[(k + 1) % f.length] * 4096 + v)]))),
  }));
  for (let k = 0; k < 3; k++) {
    if (b.min[k] < lo[k]) list = slice(list, k, lo[k], 1);
    if (b.max[k] > hi[k]) list = slice(list, k, hi[k], -1);
  }
  const col = lin(b.col ?? 0xffffff);
  for (const f of list) {
    const kind = KIND[f.mat] ?? 0, k = RIM[f.mat] ?? 1, flag = (b.thin ? GHOST : 0) | (kind === LAMP ? GLOW : 0);
    fan(t, f.p, f.n, col, f.e.map((e) => e * k), flag, kind ? addFace(t, kind, f.p, ...frame(f.n, b.dir)) : 0);
  }
}

// Vieleck [[x, z], ...] mit runden Ecken um r größer machen
function grow(p, r) {
  let a = 0;
  p.forEach((q, i) => { const w = p[(i + 1) % p.length]; a += q[0] * w[1] - w[0] * q[1]; });
  if (a < 0) p = p.slice().reverse();
  const out = [], turn = (i) => { const q = p[i], w = p[(i + 1) % p.length]; return atan2(q[0] - w[0], w[1] - q[1]); };
  p.forEach((q, i) => {
    const a0 = turn((i + p.length - 1) % p.length);
    let d = turn(i) - a0;
    while (d < 0) d += 2 * PI;
    const m = max(1, ceil(d / 0.4));
    for (let j = 0; j <= m; j++) out.push([q[0] + cos(a0 + d * j / m) * r, q[1] + sin(a0 + d * j / m) * r]);
  });
  return out;
}

// Schnitt eines Körpers mit der Wasserfläche als Vieleck [[x, z], ...]
function waterline(b, y) {
  const p = [];
  for (const f of b.faces) f.forEach((v, i) => {
    const a = b.verts[v], c = b.verts[f[(i + 1) % f.length]];
    if ((a[1] < y) === (c[1] < y)) return;
    const k = (y - a[1]) / (c[1] - a[1]), q = [a[0] + (c[0] - a[0]) * k, a[2] + (c[2] - a[2]) * k];
    if (!p.some((o) => abs(o[0] - q[0]) + abs(o[1] - q[1]) < 1e-3)) p.push(q);
  });
  const mx = p.reduce((s, q) => s + q[0], 0) / p.length, mz = p.reduce((s, q) => s + q[1], 0) / p.length;
  return p.sort((a, c) => atan2(a[1] - mz, a[0] - mx) - atan2(c[1] - mz, c[0] - mx));
}

// Vieleck [[x, z], ...] auf die Grenzen der Karte beschneiden
function trim(p, lo, hi) {
  for (const [k, c, s] of [[0, lo[0], 1], [0, hi[0], -1], [1, lo[2], 1], [1, hi[2], -1]]) {
    p = p.flatMap((a, i) => {
      const b = p[(i + 1) % p.length], da = s * (a[k] - c), db = s * (b[k] - c), t = da / (da - db);
      return [...(da >= 0 ? [a] : []), ...((da >= 0) !== (db >= 0) ? [[a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]] : [])];
    });
  }
  return p;
}

const flat = (p, y) => p.map(([x, z]) => [x, y, z]).reverse();

// Grundriss von allem, was schon gezeichnet ist
function footprint(t) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < t.n * 9; i += 3) { x0 = min(x0, t.pos[i]); x1 = max(x1, t.pos[i]); z0 = min(z0, t.pos[i + 2]); z1 = max(z1, t.pos[i + 2]); }
  return [x0, x1, z0, z1, max(x1 - x0, z1 - z0)];
}
// Rechteck mit runden Ecken, m Meter größer als der Grundriss
const plate = ([x0, x1, z0, z1], m, r) => grow([[x0 - m + r, z0 - m + r], [x1 + m - r, z0 - m + r], [x1 + m - r, z1 + m - r], [x0 - m + r, z1 + m - r]], r);
// Kante der Platte nach unten
function skirt(t, p, y, y0, col) {
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length];
    fan(t, [[a[0], y, a[1]], [b[0], y, b[1]], [b[0], y0, b[1]], [a[0], y0, a[1]]], norm([b[1] - a[1], 0, a[0] - b[0]]), col, [1, 0, 0, 0]);
  });
}

// Maps an Land (map.env.ground) stehen auf einer Platte in der Farbe ihrer Umgebung, mit einem Loch, wo die Map selbst liegt.
// Liegt der Boden weit darunter, wie der Garten unter dem Kinderzimmer, rückt die Platte heran, sonst schwebt das Modell.
function addGround(t, { env }) {
  let low = Infinity;
  for (let i = 1; i < t.n * 9; i += 3) low = min(low, t.pos[i]);
  const ext = footprint(t), [x0, x1, z0, z1, size] = ext, y = max(env.ground.y, low), top = max(...env.ground.color, 0.01);
  if (x1 < x0) return;
  const col = env.ground.color.map((v) => v * min(1.6, 0.3 / top)), p = plate(ext, size * 0.04, size * 0.035), inner = ([x, z]) => [clamp(x, x0, x1), clamp(z, z0, z1)];
  p.forEach((a, i) => {
    const b = p[(i + 1) % p.length], c = inner(b), d = inner(a), q = [a, b, c, ...(c[0] === d[0] && c[1] === d[1] ? [] : [d])];
    fan(t, flat(q, y), [0, 1, 0], col);
  });
  skirt(t, p, y, y - size * 0.022, col.map((v) => v * 0.7));
  for (const w of env.waters ?? []) {
    const c = mixed((w.color ?? [0.08, 0.55, 0.65]).map((v) => v * 0.9), WHITE, 0.08);
    fan(t, flat([[w.x0, w.z0], [w.x1, w.z0], [w.x1, w.z1], [w.x0, w.z1]], w.y), [0, 1, 0], c, null, GHOST);
  }
}

// Das Wasser ist eine lackierte Platte mit hellem Ufer um alles, was darin steht
function addWater(t, map, bodies, lo, hi) {
  const ext = footprint(t), [x0, x1, , , size] = ext;
  if (x1 < x0) return;
  const y = map.water.y, m = size * 0.032, r = size * 0.035, sea = lightOf(map).sea, top = max(...sea);
  // sattes, helles Wasserblau aus der Meeresfarbe der Karte
  const water = sea.map((v) => 0.5 * (v / top) ** 1.5), side = water.map((v) => v * 0.72);
  const p = plate(ext, m, r);
  fan(t, flat(p, y), [0, 1, 0], water, p.map(() => 1));
  skirt(t, p, y, y - size * 0.022, side);
  for (const b of bodies) {
    if (b.thin || b.min[1] >= y || b.max[1] <= y) continue;
    const q = trim(waterline(b, y), lo, hi);
    if (q.length < 3) continue;
    fan(t, flat(grow(q, size * 0.018), y + 0.02), [0, 1, 0], mixed(water, WHITE, 0.22), null, GHOST);
    fan(t, flat(grow(q, size * 0.0065), y + 0.04), [0, 1, 0], mixed(water, WHITE, 0.86), null, GHOST);
  }
}

// Sprungplatten baut im Spiel erst js/fx.js. Hier reichen zwei flache Scheiben, Rand dunkel, Mitte türkis.
function addPad(t, p) {
  for (const [r, h, col] of [[1.12, 0.12, 0x2c343b], [0.86, 0.17, 0x2bd2c4]]) {
    const ring = Array.from({ length: 12 }, (_, i) => { const a = -i / 6 * PI; return [p.x + cos(a) * r * p.r, p.y + h, p.z + sin(a) * r * p.r]; });
    fan(t, ring, [0, 1, 0], lin(col), null, GHOST);
  }
}

// Alle Körper einer Karte (Format: SCHNITTSTELLEN.md, „Kartenformat“), dazu Sprungplatten und die Wasserplatte.
// area = { x, z, r } nimmt nur einen Ausschnitt von r Metern in jede Richtung.
export function trisOfMap(map, area) {
  const t = soup(4096), bodies = [...(map.solids ?? []), ...(map.decor ?? [])].filter((b) => !b.clip); // clip = unsichtbare Begrenzung
  // Was über die Grenzen hinausragt, wird wie bei einem Modell sauber abgeschnitten
  const lo = [0, 1, 2].map((k) => (map.min?.[k] ?? -Infinity) - 0.5), hi = [0, 1, 2].map((k) => (map.max?.[k] ?? Infinity) + 0.5);
  if (area) for (const [k, v] of [[0, area.x], [2, area.z]]) { lo[k] = max(lo[k], v - area.r); hi[k] = min(hi[k], v + area.r); }
  if (map.water) lo[1] = max(lo[1], map.water.y - 0.3);
  for (const b of bodies) addBody(t, b, lo, hi);
  for (const p of map.pads ?? []) if (p.x > lo[0] && p.x < hi[0] && p.z > lo[2] && p.z < hi[2]) addPad(t, p);
  if (map.water) addWater(t, map, bodies, lo, hi);
  else if (map.env?.ground) addGround(t, map);
  return t;
}

// Schilder: Texte als Schablone zeichnen und als dünne Fläche vor die Wand stellen. Was im Bild zu klein wäre, fällt weg.
const LEAST = 6.5; // kleinste Schriftgröße in Pixeln
function addLabels(t, labels, view, font) {
  // k = Meter je Schriftpixel bei 100 px, so eingepasst wie im Spiel (js/scenery.js), size = Schriftgröße im Bild
  const size = (k) => 100 * k * view.k * view.up[1], face = (l) => [sin(l.yaw * PI / 180), 0, cos(l.yaw * PI / 180)];
  labels = labels.filter((l) => l.text && dot(face(l), view.fwd) < -0.2 && size(l.h / 124) >= LEAST);
  if (!labels.length) return;
  const list = [], W = 1024, cv = document.createElement('canvas'), c = cv.getContext('2d', { willReadFrequently: true });
  let x = 0, y = 0, row = 0;
  c.font = `100px ${font}`;
  for (const l of labels) {
    const wide = c.measureText(l.text).width, k = min(l.w / wide, l.h / 124), px = clamp(size(k) * 3, 20, 200);
    const w = ceil(wide * px / 100) + 4, h = ceil(px * 1.24);
    if (size(k) < LEAST || w > W) continue;
    if (x + w > W) { x = 0; y += row; row = 0; }
    list.push({ l, k, px, x, y, w, h });
    x += w; row = max(row, h);
  }
  if (!list.length) return;
  cv.width = W; cv.height = y + row;
  c.textBaseline = 'middle'; c.fillStyle = '#fff';
  for (const { l, k, px, x, y, w, h } of list) {
    c.font = `${px}px ${font}`;
    c.fillText(l.text, x + 2, y + h / 2 + px * 0.09);
    const n = face(l), r = [n[2], 0, -n[0]], hw = w / px * 50 * k, hh = h / px * 50 * k;
    const p = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([i, j]) => [
      l.x + r[0] * hw * i + n[0] * 0.03, l.y + hh * j, l.z + r[2] * hw * i + n[2] * 0.03,
    ]);
    fan(t, p, n, lin(parseInt(l.ink?.slice(1), 16) || 0), null, TEXT | GHOST, addFace(t, 0, p, r, [0, 1, 0], { x, y, w, h }));
  }
  const d = c.getImageData(0, 0, W, cv.height).data, data = new Uint8Array(d.length / 4);
  for (let i = 0; i < data.length; i++) data[i] = d[i * 4 + 3];
  t.stencil = { data, width: W };
}

/* -------------------------------------------------------------- Objekte */

// Werte eines BufferAttribute, auch verschachtelt oder ganzzahlig: (Ecke, Komponente) -> Zahl
function reader(a) {
  if (!a) return null;
  const A = (a.data ?? a).array, s = a.data ? a.data.stride : a.itemSize, o = a.offset ?? 0;
  const k = a.normalized && !(A instanceof Float32Array) ? 1 / (2 ** (A.BYTES_PER_ELEMENT * 8 - (A.constructor.name[0] === 'I' ? 1 : 0)) - 1) : 1;
  return (i, c) => A[i * s + o + c] * k;
}

// Lage eines Objekts als zwölf Zahlen: Achsen x, y, z und Ort
function pose(o) {
  if (o.matrixAutoUpdate === false && o.matrix) {
    const e = o.matrix.elements;
    return [e[0], e[1], e[2], e[4], e[5], e[6], e[8], e[9], e[10], e[12], e[13], e[14]];
  }
  const { x = 0, y = 0, z = 0, w = 1 } = o.quaternion ?? {}, s = o.scale ?? { x: 1, y: 1, z: 1 }, p = o.position ?? { x: 0, y: 0, z: 0 };
  return [
    (1 - 2 * (y * y + z * z)) * s.x, 2 * (x * y + w * z) * s.x, 2 * (x * z - w * y) * s.x,
    2 * (x * y - w * z) * s.y, (1 - 2 * (x * x + z * z)) * s.y, 2 * (y * z + w * x) * s.y,
    2 * (x * z + w * y) * s.z, 2 * (y * z - w * x) * s.z, (1 - 2 * (x * x + y * y)) * s.z, p.x, p.y, p.z,
  ];
}
const turned = (m, x, y, z) => [m[0] * x + m[3] * y + m[6] * z, m[1] * x + m[4] * y + m[7] * z, m[2] * x + m[5] * y + m[8] * z];
const moved = (m, x, y, z) => { const v = turned(m, x, y, z); return [v[0] + m[9], v[1] + m[10], v[2] + m[11]]; };
const chain = (a, b) => [
  ...turned(a, b[0], b[1], b[2]), ...turned(a, b[3], b[4], b[5]), ...turned(a, b[6], b[7], b[8]), ...moved(a, b[9], b[10], b[11]),
];

function addMesh(t, g, material, m) {
  const pos = reader(g.attributes?.position), nor = reader(g.attributes?.normal), tint = reader(g.attributes?.color), ix = g.index?.array;
  if (!pos) return;
  const count = ix ? ix.length : g.attributes.position.count ?? g.attributes.position.array.length / 3;
  const from = g.drawRange?.start ?? 0, all = min(count, from + (g.drawRange?.count ?? Infinity));
  // Abschnitte [von, bis, Material]
  const parts = Array.isArray(material)
    ? (g.groups ?? []).map((q) => [max(from, q.start), min(all, q.start + q.count), material[q.materialIndex ?? 0]])
    : [[from, all, material]];
  // Normalen drehen sich mit der Kofaktor-Matrix, gespiegelte Teile laufen andersherum
  const ax = m.slice(0, 3), ay = m.slice(3, 6), az = m.slice(6, 9);
  const N = [...cross(ay, az), ...cross(az, ax), ...cross(ax, ay)], flip = dot(ax, cross(ay, az)) < 0 ? -1 : 1;
  const start = t.n;
  for (const [a, b, q] of parts) {
    if (q && (q.visible === false || (q.transparent && q.opacity < 0.2))) continue;
    const c = q?.color, glow = q?.emissive, gk = q?.emissiveIntensity ?? 1, own = tint && (!q || q.vertexColors), back = q?.side === 1 ? -flip : flip;
    const base = c ? [c.r, c.g, c.b] : own ? WHITE : [0.7, 0.7, 0.7];
    room(t, (b - a) / 3);
    for (let i = a; i + 2 < b; i += 3) {
      const v = [0, back < 0 ? 2 : 1, back < 0 ? 1 : 2].map((k) => (ix ? ix[i + k] : i + k));
      const p = v.map((k) => moved(m, pos(k, 0), pos(k, 1), pos(k, 2)));
      const n = cross([p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]]);
      if (len(n[0], n[1], n[2]) < 1e-14) continue;
      const e = norm(n), j = t.n++, o = j * 9;
      let kind = 0;
      v.forEach((k, r) => {
        const s = nor && !q?.flatShading ? norm(turned(N, nor(k, 0), nor(k, 1), nor(k, 2)).map((w) => w * back)) : e;
        for (let h = 0; h < 3; h++) {
          t.pos[o + r * 3 + h] = p[r][h]; t.nor[o + r * 3 + h] = s[h];
          t.col[o + r * 3 + h] = min(1, base[h] * (own ? tint(k, h) : 1) + (glow ? [glow.r, glow.g, glow.b][h] * gk : 0));
          if (r && abs(t.col[o + r * 3 + h] - t.col[o + h]) > 0.004) kind |= MIX;
          if (r && abs(s[h] - t.nor[o + h]) > 0.02) kind |= ROUND;
        }
      });
      t.flag[j] = kind | (q?.side === 2 ? BOTH : 0) | (q?.isMeshBasicMaterial ? GLOW : 0);
      t.face[j] = 0; t.lead[j] = j;
    }
  }
  creases(t, start);
}

// Kantenlicht für freie Netze: Kanten suchen, an denen zwei Dreiecke nach außen zusammenstoßen
function creases(t, start) {
  const P = t.pos, ids = new Map(), edges = new Map(), corner = new Int32Array((t.n - start) * 3);
  let far = 1e-9;
  for (let i = start * 9; i < t.n * 9; i++) far = max(far, abs(P[i]));
  const q = 2e4 / far, N = [];
  const diff = (a, b) => [P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]], face = (a) => norm(cross(diff(a + 3, a), diff(a + 6, a)));
  // Liegt Dreieck i in derselben Ebene wie das davor, und hat es dieselbe Farbe?
  const joins = (i) => {
    const a = i * 9, b = a - 9, n = N[i - start], col = t.col;
    return !((t.flag[i] | t.flag[i - 1]) & (MIX | ROUND)) && col[a] === col[b] && col[a + 1] === col[b + 1] && col[a + 2] === col[b + 2]
      && dot(n, N[i - start - 1]) > 0.99999 && abs(dot(n, diff(a, b))) < far * 1e-5;
  };
  for (let i = start; i < t.n; i++) {
    N.push(face(i * 9));
    for (let c = 0; c < 3; c++) {
      // Ort der Ecke, auf 1/20000 gerundet, als eine Zahl
      const o = i * 9 + c * 3, k = ((round(P[o] * q) + 2e4) * 40001 + round(P[o + 1] * q) + 2e4) * 40001 + round(P[o + 2] * q) + 2e4;
      if (!ids.has(k)) ids.set(k, ids.size);
      corner[(i - start) * 3 + c] = ids.get(k);
    }
    const o = (i - start) * 3;
    for (let c = 0; c < 3; c++) edges.set(corner[o + c] * 1e6 + corner[o + (c + 1) % 3], i);
    if (i > start && joins(i)) t.lead[i] = t.lead[i - 1];
  }
  for (let i = start; i < t.n; i++) for (let c = 0; c < 3; c++) {
    const o = (i - start) * 3, j = edges.get(corner[o + (c + 1) % 3] * 1e6 + corner[o + c]);
    if (j === undefined) continue;
    // Der Nachbar muss hinter der eigenen Ebene liegen, sonst ist es eine Kehle
    const n = N[i - start], a = i * 9, b = j * 9;
    if (dot(n, diff(b, a)) + dot(n, diff(b + 3, a)) + dot(n, diff(b + 6, a)) < 0) t.edge[i * 3 + c] = rim(n, N[j - start]);
  }
}

// Alles Sichtbare in einem Object3D, einer BufferGeometry oder { geometry }. Liest nur Felder, three wird nicht gebraucht.
export function trisOfObject(source) {
  const t = soup();
  const visit = (o, m) => {
    if (o.visible === false) return;
    const w = chain(m, pose(o));
    if (o.geometry && !o.isInstancedMesh && !o.isLine && !o.isPoints && !o.isSprite) addMesh(t, o.geometry, o.material, w);
    for (const c of o.children ?? []) visit(c, w);
  };
  const still = [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0];
  if (source?.attributes) addMesh(t, source, null, still); else if (source) visit(source, still);
  return t;
}

/* --------------------------------------------------------------- Kamera */

// Größe in x, y und z
function extent(t) {
  const a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
  for (let i = 0; i < t.n * 9; i++) { const v = t.pos[i], k = i % 3; if (v < a[k]) a[k] = v; if (v > b[k]) b[k] = v; }
  return b.map((v, k) => max(0, v - a[k]));
}

// Passt das Modell ins Bild. yaw wie im Spiel (0 = Blick nach -z), pitch = wie steil die Kamera von oben schaut.
export function fitView(tris, { width, height, yaw = PI / 4, pitch = 0.6, pad = 0 }) {
  const sy = sin(yaw), cy = cos(yaw), sp = sin(pitch), cp = cos(pitch);
  const right = [cy, 0, -sy], fwd = [-sy * cp, -sp, -cy * cp], up = cross(right, fwd);
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0, P = tris.pos; i < tris.n * 9; i += 3) {
    const x = P[i] * right[0] + P[i + 2] * right[2], y = P[i] * up[0] + P[i + 1] * up[1] + P[i + 2] * up[2];
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const k = min((width - pad * 2) / max(x1 - x0, 1e-6), (height - pad * 2) / max(y1 - y0, 1e-6));
  return { right, up, fwd, k, ox: width / 2 - (x0 + x1) / 2 * k, oy: height / 2 + (y0 + y1) / 2 * k };
}

/* -------------------------------------------------------- Zeilenfüller */

const L = new Int32Array(4096), R = new Int32Array(4096), STILL = new Float64Array(1);
let rowA = 0, rowB = 0;

// Zeilen eines Dreiecks: L[y - r0] bis vor R[y - r0] für rowA <= y < rowB. Kanten laufen immer von oben nach unten,
// deshalb rechnen zwei Nachbarn an der gemeinsamen Kante genau dieselben Zahlen, und es bleibt keine Lücke.
// shift versetzt jede Zeile um einen Bruchteil, das glättet steile Kanten feiner.
function scan(ax, ay, bx, by, cx, cy, w, r0, r1, shift) {
  let q;
  if (by < ay) { q = ax; ax = bx; bx = q; q = ay; ay = by; by = q; }
  if (cy < ay) { q = ax; ax = cx; cx = q; q = ay; ay = cy; cy = q; }
  if (cy < by) { q = bx; bx = cx; cx = q; q = by; by = cy; cy = q; }
  rowA = max(r0, ceil(ay - 0.5)); rowB = min(r1, ceil(cy - 0.5));
  if (rowA >= rowB) return false;
  const k = (cx - ax) / (cy - ay), k1 = (bx - ax) / (by - ay), k2 = (cx - bx) / (cy - by), left = ax + (by - ay) * k > bx, S = shift.length;
  for (let y = rowA; y < rowB; y++) {
    const v = y + 0.5, h = 0.5 + shift[y % S], m = ax + (v - ay) * k - h, s = (v < by ? ax + (v - ay) * k1 : bx + (v - by) * k2) - h;
    const l = ceil(left ? s : m), r = ceil(left ? m : s);
    L[y - r0] = l > 0 ? l : 0; R[y - r0] = r < w ? r : w;
  }
  return true;
}

// Alles, was Schatten wirft, als dichte Liste von Ecken. least = kleinste Fläche, die noch zählt.
// below = false lässt Unterseiten weg, denn Sonne und Himmel sehen sie nie.
function casters(tris, least, below) {
  const { n, pos: P, flag: F } = tris, pos = new Float32Array(n * 9), both = new Uint8Array(n);
  let m = 0;
  for (let t = 0; t < n; t++) {
    const o = t * 9, two = F ? F[t] & BOTH : 0;
    if (F && F[t] & GHOST) continue;
    const ax = P[o + 3] - P[o], ay = P[o + 4] - P[o + 1], az = P[o + 5] - P[o + 2];
    const bx = P[o + 6] - P[o], by = P[o + 7] - P[o + 1], bz = P[o + 8] - P[o + 2];
    const y = az * bx - ax * bz, l = len(ay * bz - az * by, y, ax * by - ay * bx);
    if (l < least * 2 || (!below && !two && y < l * -0.99)) continue;
    for (let i = 0; i < 9; i++) pos[m * 9 + i] = P[o + i];
    both[m++] = two;
  }
  return { n: m, pos, both, u: new Float32Array(m * 3), v: new Float32Array(m * 3), w: new Float32Array(m * 3) };
}

const BOX = new Float64Array(4);
// Ecken in die Achsen A, B und die Tiefe entlang d drehen, BOX = Grenzen
function turn(cast, A, B, d) {
  const { n, pos: P, u, v, w } = cast, a0 = A[0], a1 = A[1], a2 = A[2], b0 = B[0], b1 = B[1], b2 = B[2], d0 = d[0], d1 = d[1], d2 = d[2];
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (let i = 0, j = 0; i < n * 3; i++, j += 3) {
    const x = P[j], y = P[j + 1], z = P[j + 2], a = x * a0 + y * a1 + z * a2, b = x * b0 + y * b1 + z * b2;
    u[i] = a; v[i] = b; w[i] = -(x * d0 + y * d1 + z * d2);
    if (a < u0) u0 = a; if (a > u1) u1 = a; if (b < v0) v0 = b; if (b > v1) v1 = b;
  }
  BOX[0] = u0; BOX[1] = u1; BOX[2] = v0; BOX[3] = v1;
}
function fit(list, n, k, c) { for (let i = 0; i < n; i++) list[i] = list[i] * k + c; }

// Ein Dreieck in ein Tiefenbild der Breite W schreiben, Zeilen r0 bis r1
function drop(cast, t, out, W, r0, r1) {
  const { u, v, w } = cast, i = t * 3, ax = u[i], ay = v[i], bx = u[i + 1], by = v[i + 1], cx = u[i + 2], cy = v[i + 2];
  const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
  if (det < 1e-5 && (det > -1e-5 || cast.both[t] === 0)) return;
  if (!scan(ax, ay, bx, by, cx, cy, W, r0, r1, STILL)) return;
  const p = w[i + 1] - w[i], q = w[i + 2] - w[i];
  const gx = (p * (cy - ay) - q * (by - ay)) / det, gy = (q * (bx - ax) - p * (cx - ax)) / det, g0 = w[i] + gx * (0.5 - ax) + gy * (0.5 - ay);
  for (let y = rowA; y < rowB; y++) {
    const l = L[y - r0], e = y * W + R[y - r0];
    let h = gx * l + gy * y + g0;
    for (let j = y * W + l; j < e; j++, h += gx) if (h < out[j]) out[j] = h;
  }
}

// Tiefenbild aus Sicht des Lichts (d zeigt zum Licht) in out ab Zeile row. size = [Breite, Höhe] oder eine Zahl für die
// lange Seite. Gibt zurück, wie man aus der Welt in dieses Bild kommt.
function depthMap(cast, d, size, out = null, row = 0) {
  const A = norm(abs(d[1]) > 0.99 ? [1, 0, 0] : [d[2], 0, -d[0]]), B = cross(d, A);
  turn(cast, A, B, d);
  const u0 = BOX[0], v0 = BOX[2], du = max(BOX[1] - u0, 1e-6), dv = max(BOX[3] - v0, 1e-6);
  const k = typeof size === 'number' ? (size - 2) / max(du, dv) : 0; // 0 = jede Achse für sich eingepasst
  const w = k ? ceil(du * k) + 2 : size[0], h = k ? ceil(dv * k) + 2 : size[1], su = k || (w - 2) / du, sv = k || (h - 2) / dv;
  const cu = 1 - u0 * su, cv = row + 1 - v0 * sv;
  fit(cast.u, cast.n * 3, su, cu);
  fit(cast.v, cast.n * 3, sv, cv);
  if (!out) out = new Float32Array(w * h).fill(1e9);
  for (let t = 0; t < cast.n; t++) drop(cast, t, out, w, row, row + h);
  return { d, A, B, su, sv, cu, cv, w, h, z: out };
}

// Drei Durchgänge Kastenmittel in jede Richtung, das ist fast eine Glocke
function blur(a, w, h, r) {
  const b = new Float32Array(max(w, h));
  const run = (at, step, n) => {
    for (let i = 0; i < n; i++) b[i] = a[at + i * step];
    let s = 0;
    for (let i = 0; i < r; i++) s += b[i];
    for (let i = 0; i < n; i++) { if (i + r < n) s += b[i + r]; if (i > r) s -= b[i - r - 1]; a[at + i * step] = s / (r * 2 + 1); }
  };
  for (let k = 0; k < 3; k++) { for (let y = 0; y < h; y++) run(y * w, 1, w); for (let x = 0; x < w; x++) run(x, w, h); }
}

// Schatten auf der Tischplatte als verwischtes Bild. d = Blickrichtung zum Licht, n = Bildpunkte der langen Seite,
// r = Weichheit, value(Tiefe) = Deckkraft. Eine Stelle p der Welt liegt bei [dot(p, A) * k + cu, dot(p, B) * k + cv].
function stain(cast, d, n, r, value) {
  const m = depthMap(cast, d, n), R = r * 3 + 1, w = m.w + R * 2, h = m.h + R * 2, z = new Float32Array(w * h);
  for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) z[(j + R) * w + i + R] = value(m.z[j * m.w + i]);
  blur(z, w, h, r);
  return { z, w, h, A: m.A, B: m.B, k: m.su, cu: m.cu + R - 0.5, cv: m.cv + R - 0.5 };
}

/* ---------------------------------------------------------------- Licht */

// Lichtfarben der Karte wie im Spiel (js/stage.js), aber etwas neutraler und heller: Im Bild soll der Lack so
// leuchten, wie er heißt. power = Helligkeit von Weiß oben in der Sonne vor dem Tonwert, nachts gerade so hell, dass man die Karte erkennt.
export function lightFor(map = {}, power = map.light?.night ? 0.62 : 1.34) {
  const c = lightOf(map), mean = (c.sun[0] + c.sun[1] + c.sun[2]) / 3, sun = c.sun.map((v) => v + (mean - v) * 0.35);
  const sky = c.zenith.map((v, i) => v * 0.5 + c.horizon[i] * 0.42), ground = sun.map((v, i) => v * 0.16 + c.horizon[i] * 0.1);
  const k = power / max(...sky.map((v, i) => v + sun[i] * 0.6));
  return { sun: sun.map((v) => v * k), sky: sky.map((v) => v * k), ground: ground.map((v) => v * k) };
}

// Himmel hinter dem Modell, oben und unten, als CSS-Farben. Nacht und Abendrot erkennt man so, bevor man den Namen liest.
export function skyFor(map = {}) {
  const c = lightOf(map), own = map.env?.sky ?? {}, low = own.horizon ?? c.haze;
  return [mixed(low, own.top ?? c.high, c.night ? 1 : 0.5), low].map((v) => '#' + v.map((x) => SRGB[round(clamp(x, 0, 1) * 4096)].toString(16).padStart(2, '0')).join(''));
}

// Wie THREE.NeutralToneMapping, damit das Modell zum Spiel passt
function tone(C) {
  const x = min(C[0], C[1], C[2]), off = x < 0.08 ? x - 6.25 * x * x : 0.04;
  C[0] -= off; C[1] -= off; C[2] -= off;
  const peak = max(C[0], C[1], C[2]);
  if (peak < 0.76) return;
  const top = 1 - 0.0576 / (peak - 0.52), k = top / peak, g = 1 - 1 / (0.15 * (peak - top) + 1);
  for (let i = 0; i < 3; i++) { const v = C[i] * k; C[i] = v + (top - v) * g; }
}

// Gleichmäßig verteilte Punkte in einer Scheibe
const TAPS = 16, DX = new Float64Array(TAPS), DY = new Float64Array(TAPS);
for (let i = 0; i < TAPS; i++) { const r = sqrt((i + 0.5) / TAPS), a = i * 2.39996323; DX[i] = cos(a) * r; DY[i] = sin(a) * r; }

// linear -> sRGB
const SRGB = new Uint8Array(4097);
for (let i = 0; i < 4097; i++) { const c = i / 4096; SRGB[i] = round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055)); }

/* --------------------------------------------------------------- Raster */

// raster(tris, opts) -> { data (RGBA), width, height }. Rein, ohne DOM.
// opts: width, height, yaw, pitch, pad (oder fertige view aus fitView), sun = Richtung zur Sonne, light = { sun, sky, ground },
//       table = Höhe der Tischplatte, die nur Schatten zeigt, mask = nur Umriss in Weiß,
//       ss = Raster je Pixel, soft = Weichheit der Schatten, sky = Anzahl Himmelsrichtungen, rim = Kantenlicht
export const raster = (() => {
  // Der Zustand des laufenden Bilds liegt hier draußen, damit es jede Funktion darunter nur einmal gibt. Sonst müsste der Browser
  // sie bei jedem Bild neu übersetzen, und das dauert länger als das Rechnen selbst.
  let W, H, S, SW, SH, K, ox, oy, right, up, fwd, mask, data; // Bild und Kamera, S = Raster je Pixel
  let P, N, col, edge, flag, face, faces, lead, stencil; // Dreiecke, siehe soup
  let X, Y, Z, za, zb, zc, y0, y1, list, count, slot, slots, box; // dieselben im Bild
  let sun, light, dirs, Q, skyZ, sm, LM; // Lampen und ihre Tiefenbilder
  let E, sky, gridAt, gridW, gridH, grid, used, step, bias, crisp, soft, wide, reach; // Licht je Ebene
  let D, ready, eye, half, rimK, rimW, T; // Farbe je Dreieck, Tisch
  const V = new Float64Array(4), C = new Float64Array(3); // V: Sonne, Himmel, Glanz, wie viel davon Himmel ist. C: Farbe, linear

  /* Ecken ins feine Raster, Rückseiten weg. Die Tiefe ist auf jedem Dreieck eine Ebene a x + b y + c. */
  function corner(i) {
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    X[i] = ox + K * (x * right[0] + y * right[1] + z * right[2]);
    Y[i] = oy - K * (x * up[0] + y * up[1] + z * up[2]);
    Z[i] = x * fwd[0] + y * fwd[1] + z * fwd[2];
  }
  // Alles Licht hängt an der Ebene, darum bekommt jede sichtbare Ebene einen Platz (slot) mit dem Rechteck, das sie im Bild einnimmt
  function project(t) {
    const i = t * 3;
    corner(i); corner(i + 1); corner(i + 2);
    const bx = X[i + 1] - X[i], by = Y[i + 1] - Y[i], cx = X[i + 2] - X[i], cy = Y[i + 2] - Y[i], det = bx * cy - cx * by;
    if (det > -1e-7 && (det < 1e-7 || !(flag && flag[t] & BOTH))) return; // y zeigt nach unten: Vorderseiten sind negativ
    const p = Z[i + 1] - Z[i], q = Z[i + 2] - Z[i];
    za[t] = (p * cy - q * by) / det; zb[t] = (q * bx - p * cx) / det; zc[t] = Z[i] - za[t] * X[i] - zb[t] * Y[i];
    y0[t] = min(Y[i], Y[i + 1], Y[i + 2]); y1[t] = max(Y[i], Y[i + 1], Y[i + 2]);
    list[count++] = t;
    const l = lead ? lead[t] : t;
    let s = slot[l];
    if (s < 0) { s = slot[l] = slots++; box[s * 4] = box[s * 4 + 1] = 1e9; box[s * 4 + 2] = box[s * 4 + 3] = -1e9; }
    slot[t] = s; s *= 4;
    box[s] = min(box[s], X[i], X[i + 1], X[i + 2]); box[s + 1] = min(box[s + 1], y0[t]);
    box[s + 2] = max(box[s + 2], X[i], X[i + 1], X[i + 2]); box[s + 3] = max(box[s + 3], y1[t]);
  }

  // Aus dem feinen Raster in ein Tiefenbild oder auf eine Fläche: Wert = a X + b Y + c Tiefe + d
  function affine(q, s, off) {
    const a = s * dot(q, right) / K, b = -s * dot(q, up) / K;
    return [a, b, s * dot(q, fwd), off - a * ox - b * oy];
  }

  /* Licht je Ebene. Himmel und Schattensuche ändern sich langsam. Sie liegen auf einem groben Gitter über dem Rechteck jeder Ebene
     und werden erst gerechnet, wenn ein Pixel sie braucht. Drei Zahlen je Gitterpunkt: Himmel, Anteil verdeckt, Abstand des Schattenwerfers. */
  const MN = 21, EN = 14, LN = 10; // Zahlen je Lampe in LM, je Ebene in E, je Ebene und Himmelsrichtung in sky

  // Neun Zahlen je Ebene und Licht: Stelle im Tiefenbild (u, v) und die Ebene darin. Weil sie genau in der Mitte jedes
  // Bildpunkts ausgewertet wird, wirft keine Fläche Schatten auf sich selbst.
  function record(out, e, k, a, b, c, x, y, z, g0, g1, g2, gd, off) {
    const m = k * MN, su = LM[m + 17], sv = LM[m + 18];
    out[e] = LM[m] + LM[m + 2] * a; out[e + 1] = LM[m + 1] + LM[m + 2] * b; out[e + 2] = LM[m + 3] + LM[m + 2] * c;
    out[e + 3] = LM[m + 4] + LM[m + 6] * a; out[e + 4] = LM[m + 5] + LM[m + 6] * b; out[e + 5] = LM[m + 7] + LM[m + 6] * c;
    const gu = (g0 * LM[m + 8] + g1 * LM[m + 9] + g2 * LM[m + 10]) / gd / su, gv = (g0 * LM[m + 11] + g1 * LM[m + 12] + g2 * LM[m + 13]) / gd / sv;
    const u = (x * LM[m + 8] + y * LM[m + 9] + z * LM[m + 10]) * su + LM[m + 19] - 0.5;
    const v = (x * LM[m + 11] + y * LM[m + 12] + z * LM[m + 13]) * sv + LM[m + 20] - 0.5;
    out[e + 6] = gu; out[e + 7] = gv; out[e + 8] = -(x * LM[m + 14] + y * LM[m + 15] + z * LM[m + 16]) - off - gu * u - gv * v;
  }
  // Ebene s: Tiefe a, b, c im Bild, Punkt x, y, z und Normale g in der Welt
  function plane(s, a, b, c, x, y, z, g0, g1, g2) {
    const o = s * EN, gs = g0 * sun[0] + g1 * sun[1] + g2 * sun[2], first = s * dirs * LN;
    if (gs > 0.02) { E[o] = 1; record(E, o + 1, dirs, a, b, c, x, y, z, g0, g1, g2, gs, bias); }
    let sum = 0;
    for (let k = 0, m = 14, e = first; k < dirs; k++, m += MN, e += LN) {
      const q = g0 * LM[m] + g1 * LM[m + 1] + g2 * LM[m + 2];
      if (q < 0.06) continue;
      record(sky, e, k, a, b, c, x, y, z, g0, g1, g2, q, bias * 2);
      sky[e + 9] = q; sum += q;
    }
    for (let k = 0; k < dirs; k++) sky[first + k * LN + 9] /= sum || 1;
    const xa = clamp(box[s * 4], 0, SW), ya = clamp(box[s * 4 + 1], 0, SH);
    const w = clamp(box[s * 4 + 2], 0, SW) - xa, h = clamp(box[s * 4 + 3], 0, SH) - ya;
    // Schmale Flächen bekommen quer nur eine Reihe Gitterpunkte, und zwar in der Mitte
    const nx = w < step ? 0 : ceil(w / step), ny = h < step ? 0 : ceil(h / step);
    E[o + 10] = nx ? xa : xa + w / 2; E[o + 11] = ny ? ya : ya + h / 2; E[o + 12] = nx ? w / nx : 1; E[o + 13] = ny ? h / ny : 1;
    gridAt[s] = used; gridW[s] = nx; gridH[s] = ny;
    used += (nx + 1) * (ny + 1) * 3;
    if (used > grid.length) { const g = new Float32Array(max(used, grid.length * 2)).fill(-1); g.set(grid); grid = g; }
  }
  function probe(s, at, cx, cy) {
    const o = s * EN, x = E[o + 10] + cx * E[o + 12], y = E[o + 11] + cy * E[o + 13];
    let sum = 0, hit = 0, far = 0;
    for (let k = 0, e = s * dirs * LN, r = 0; k < dirs; k++, e += LN, r += Q) {
      if (sky[e + 9] === 0) continue;
      const a = (sky[e] * x + sky[e + 1] * y + sky[e + 2]) | 0, b = (sky[e + 3] * x + sky[e + 4] * y + sky[e + 5]) | 0;
      if (a < 0 || a >= Q || b < r || b >= r + Q || sky[e + 6] * a + sky[e + 7] * b + sky[e + 8] <= skyZ[b * Q + a]) sum += sky[e + 9];
    }
    if (E[o] > 0) {
      const M = sm.z, w = sm.w, h = sm.h, gu = E[o + 7], gv = E[o + 8], g0 = E[o + 9];
      const u = E[o + 1] * x + E[o + 2] * y + E[o + 3], v = E[o + 4] * x + E[o + 5] * y + E[o + 6];
      for (let i = 0; i < TAPS; i++) {
        const a = (u + DX[i] * reach) | 0, b = (v + DY[i] * reach) | 0;
        if (a < 0 || b < 0 || a >= w || b >= h) continue;
        const z = gu * a + gv * b + g0 - M[b * w + a];
        if (z > 0) { hit++; far += z; }
      }
    }
    grid[at] = sum; grid[at + 1] = hit / TAPS; grid[at + 2] = far / (hit || 1);
  }
  // Setzt V[0] (Sonne 0..1) und V[1] (Himmel 0..1) für eine Stelle auf der Ebene s
  function sample(s, x, y) {
    const o = s * EN, nx = gridW[s], ny = gridH[s], fx = (x - E[o + 10]) / E[o + 12], fy = (y - E[o + 11]) / E[o + 13];
    const cx = nx ? clamp(fx | 0, 0, nx - 1) : 0, cy = ny ? clamp(fy | 0, 0, ny - 1) : 0;
    const p = nx ? clamp(fx - cx, 0, 1) : 0, q = ny ? clamp(fy - cy, 0, 1) : 0;
    const a = gridAt[s] + (cy * (nx + 1) + cx) * 3, b = nx ? a + 3 : a, c = ny ? a + nx * 3 + 3 : a, d = c + b - a;
    if (grid[a] < 0) probe(s, a, cx, cy);
    if (grid[b] < 0) probe(s, b, cx + 1, cy);
    if (grid[c] < 0) probe(s, c, cx, cy + 1);
    if (grid[d] < 0) probe(s, d, cx + 1, cy + 1);
    V[1] = (grid[a] * (1 - p) + grid[b] * p) * (1 - q) + (grid[c] * (1 - p) + grid[d] * p) * q;
    V[0] = 0;
    if (E[o] === 0) return;
    const ha = grid[a + 1], hb = grid[b + 1], hc = grid[c + 1], hd = grid[d + 1], hit = ha + hb + hc + hd;
    if (hit === 0) { V[0] = 1; return; }
    if (hit === 4) return;
    const far = (grid[a + 2] * ha + grid[b + 2] * hb + grid[c + 2] * hc + grid[d + 2] * hd) / hit;
    V[0] = penumbra(o, x, y, clamp(far * soft, crisp, wide));
  }
  // Rand eines Schattens: je weiter weg der Schattenwerfer, desto weicher (r)
  function penumbra(o, x, y, r) {
    const M = sm.z, w = sm.w, h = sm.h, gu = E[o + 7], gv = E[o + 8], g0 = E[o + 9];
    const u = E[o + 1] * x + E[o + 2] * y + E[o + 3], v = E[o + 4] * x + E[o + 5] * y + E[o + 6];
    const few = r < 3 ? 2 : 1; // schmale Ränder brauchen nur jeden zweiten Punkt
    let sum = 0;
    for (let i = 0; i < TAPS; i += few) {
      const a = (u + DX[i] * r) | 0, b = (v + DY[i] * r) | 0;
      if (a < 0 || b < 0 || a >= w || b >= h || gu * a + gv * b + g0 <= M[b * w + a]) sum += few;
    }
    return sum / TAPS;
  }

  /* Farbe je Dreieck */
  // Lack spiegelt etwas Himmel und Boden, am Rand mehr. Genau diesen Anteil zieht der Tonwert wieder ab, ohne ihn würde Schwarz absaufen.
  function gloss(x, y, z) {
    const nv = max(0, x * eye[0] + y * eye[1] + z * eye[2]), q = 1 - nv, q2 = q * q;
    V[2] = 0.04 + 0.4 * q2 * q2 * q;
    V[3] = clamp((2 * nv * y - eye[1]) * 1.4 + 0.5, 0, 1);
  }
  const DN = 25;
  function prepare(t) {
    ready[t] = 1;
    const o = t * DN, i = t * 3, p = t * 9;
    // Baryzentrische Koordinaten der Ecken 1 und 2, daraus die Abstände zu den drei Kanten in Pixeln
    const bx = X[i + 1] - X[i], by = Y[i + 1] - Y[i], cx = X[i + 2] - X[i], cy = Y[i + 2] - Y[i], det = bx * cy - cx * by;
    D[o] = cy / det; D[o + 1] = -cx / det; D[o + 2] = (cx * Y[i] - cy * X[i]) / det;
    D[o + 3] = -by / det; D[o + 4] = bx / det; D[o + 5] = (by * X[i] - bx * Y[i]) / det;
    const area = abs(det) / S, h2 = area / (len(bx, by) || 1), h0 = area / (len(cx - bx, cy - by) || 1), h1 = area / (len(cx, cy) || 1);
    const thin = clamp((min(h0, h1, h2) - 1.5) / 3, 0, 1) * rimK;
    D[o + 6] = h2; D[o + 7] = h0; D[o + 8] = h1;
    if (edge) { D[o + 9] = edge[i] * thin; D[o + 10] = edge[i + 1] * thin; D[o + 11] = edge[i + 2] * thin; }
    // Schatten brauchen die echte Ebene (g), die Helligkeit die gegebene Normale (s)
    const a = [P[p + 3] - P[p], P[p + 4] - P[p + 1], P[p + 5] - P[p + 2]], b = [P[p + 6] - P[p], P[p + 7] - P[p + 1], P[p + 8] - P[p + 2]];
    const back = det > 0 ? -1 : 1, g = norm(cross(a, b)).map((v) => v * back);
    const s = N ? [N[p] * back, N[p + 1] * back, N[p + 2] * back] : g;
    D[o + 12] = max(0, dot(s, sun)); D[o + 13] = s[1];
    gloss(s[0], s[1], s[2]);
    D[o + 23] = V[2]; D[o + 24] = V[3];
    if (gridAt[slot[t]] < 0) plane(slot[t], za[t], zb[t], zc[t], P[p], P[p + 1], P[p + 2], g[0], g[1], g[2]);
    const f = face && faces[face[t]];
    if (!f) return;
    const u = affine(f.U, 1, -f.u0), v = affine(f.V, 1, -f.v0);
    D[o + 14] = u[0] + u[2] * za[t]; D[o + 15] = u[1] + u[2] * zb[t]; D[o + 16] = u[3] + u[2] * zc[t];
    D[o + 17] = v[0] + v[2] * za[t]; D[o + 18] = v[1] + v[2] * zb[t]; D[o + 19] = v[3] + v[2] * zc[t];
    D[o + 20] = len(D[o + 14], D[o + 15]) * S; D[o + 21] = len(D[o + 17], D[o + 18]) * S; // Meter je Pixel
    D[o + 22] = len(D[o + 14] + D[o + 17], D[o + 15] + D[o + 18]) * S;
  }
  // Farbe eines Dreiecks an einer Stelle im feinen Raster, Ergebnis in C
  function shade(t, x, y) {
    if (ready[t] === 0) prepare(t);
    const o = t * DN, p = t * 9, f = flag ? flag[t] : 0, m = face ? faces[face[t]] : null;
    const b1 = D[o] * x + D[o + 1] * y + D[o + 2], b2 = D[o + 3] * x + D[o + 4] * y + D[o + 5], b0 = 1 - b1 - b2;
    C[0] = col[p]; C[1] = col[p + 1]; C[2] = col[p + 2];
    if (f & MIX) for (let i = 0; i < 3; i++) C[i] = C[i] * b0 + col[p + 3 + i] * b1 + col[p + 6 + i] * b2;
    if (m && m.kind) {
      const u = D[o + 14] * x + D[o + 15] * y + D[o + 16], v = D[o + 17] * x + D[o + 18] * y + D[o + 19];
      paint(m, u, v, D[o + 20], D[o + 21], D[o + 22], C);
    }
    // helle Lackkanten
    const e = max(D[o + 9] * (rimW + 0.5 - b2 * D[o + 6]), D[o + 10] * (rimW + 0.5 - b0 * D[o + 7]), D[o + 11] * (rimW + 0.5 - b1 * D[o + 8]));
    if (e > 0) {
      const k = min(1, e / rimW) * 0.55;
      for (let i = 0; i < 3; i++) C[i] += (min(1, C[i] * 1.55 + 0.05) - C[i]) * k;
    }
    if (!(f & GLOW)) {
      let nl = D[o + 12], ny = D[o + 13], shine = 0;
      V[2] = D[o + 23]; V[3] = D[o + 24];
      if (f & ROUND) {
        const u = N[p] * b0 + N[p + 3] * b1 + N[p + 6] * b2, v = N[p + 1] * b0 + N[p + 4] * b1 + N[p + 7] * b2;
        const w = N[p + 2] * b0 + N[p + 5] * b1 + N[p + 8] * b2, l = 1 / (sqrt(u * u + v * v + w * w) || 1);
        ny = v * l;
        // etwas früher dunkel als die echte Rundung, sonst sieht man an der Schattengrenze die einzelnen Dreiecke
        nl = max(0, (u * sun[0] + v * sun[1] + w * sun[2]) * l * 1.2 - 0.2);
        shine = max(0, u * half[0] + v * half[1] + w * half[2]) * l;
        shine *= shine; shine *= shine; shine *= shine; shine *= shine; shine *= shine; shine *= shine;
        gloss(u * l, v * l, w * l);
      }
      sample(slot[t], x, y);
      const A = light.sun, B = light.sky, G = light.ground, l = nl * V[0], a = 0.12 + 0.88 * V[1], h = 0.5 + 0.5 * ny;
      const q = V[2] * a, r = V[3], z = shine * 0.5 * V[0];
      C[0] = C[0] * (A[0] * l + (G[0] + (B[0] - G[0]) * h) * a) + (G[0] + (B[0] - G[0]) * r) * q + A[0] * z;
      C[1] = C[1] * (A[1] * l + (G[1] + (B[1] - G[1]) * h) * a) + (G[1] + (B[1] - G[1]) * r) * q + A[1] * z;
      C[2] = C[2] * (A[2] * l + (G[2] + (B[2] - G[2]) * h) * a) + (G[2] + (B[2] - G[2]) * r) * q + A[2] * z;
    }
    tone(C);
  }

  /* Tisch: eine unsichtbare Ebene unter dem Modell. Auf ihr liegen nur der Sonnenschatten und ein dunkler Saum am Fuß des Modells. */
  function lay(m, k, a, b, c) {
    const p = affine(m.A, m.k, m.cu), q = affine(m.B, m.k, m.cv);
    T.push({
      z: m.z, w: m.w, h: m.h, k,
      u0: p[0] + p[2] * a, u1: p[1] + p[2] * b, u2: p[3] + p[2] * c,
      v0: q[0] + q[2] * a, v1: q[1] + q[2] * b, v2: q[3] + q[2] * c,
    });
  }
  // Deckkraft des Schattens auf dem Tisch, zum Bildrand hin ausgeblendet, damit nichts abgeschnitten wirkt
  function shadow(x, y) {
    let sum = 0;
    for (let n = 0; n < T.length; n++) {
      const m = T[n], a = (x + 0.5) * S, b = (y + 0.5) * S, u = m.u0 * a + m.u1 * b + m.u2, v = m.v0 * a + m.v1 * b + m.v2;
      const z = m.z, w = m.w, i = u | 0, j = v | 0, r = u - i, s = v - j, o = j * w + i;
      if (u < 0 || v < 0 || i >= w - 1 || j >= m.h - 1) continue;
      sum += m.k * ((z[o] * (1 - r) + z[o + 1] * r) * (1 - s) + (z[o + w] * (1 - r) + z[o + w + 1] * r) * s);
    }
    return sum * clamp(min(x, y, W - 1 - x, H - 1 - y) / (H * 0.05), 0, 1);
  }

  /* Streifen für Streifen füllen und mischen, damit das feine Raster klein bleibt */
  const BAND = 16;
  let zbuf, id, shift, gid, gs, gn, gx, gy;
  function fill(r0, r1) {
    zbuf.fill(1e9); id.fill(-1);
    for (let j = 0; j < count; j++) {
      const t = list[j], i = t * 3;
      if (y0[t] >= r1 || y1[t] <= r0 || !scan(X[i], Y[i], X[i + 1], Y[i + 1], X[i + 2], Y[i + 2], SW, r0, r1, shift)) continue;
      if (flag && flag[t] & TEXT) letters(t, r0); else span(t, r0);
    }
  }
  function span(t, r0) {
    const a = za[t], b = zb[t], c = zc[t] + 0.5 * (a + b);
    for (let y = rowA; y < rowB; y++) {
      const q = y - r0, l = L[q], e = q * SW + R[q];
      let z = a * (l + shift[y % S]) + b * y + c;
      for (let s = q * SW + l; s < e; s++, z += a) if (z < zbuf[s]) { zbuf[s] = z; id[s] = t; }
    }
  }
  // Schrift ist eine Schablone: Nur wo Farbe durchkommt, zählt das Dreieck
  function letters(t, r0) {
    if (!ready[t]) prepare(t);
    const f = faces[face[t]], M = stencil.data, w = stencil.width, o = t * DN, a = za[t], b = zb[t], c = zc[t] + 0.5 * (a + b);
    for (let y = rowA; y < rowB; y++) for (let x = L[y - r0], s = (y - r0) * SW + x; x < R[y - r0]; x++, s++) {
      const z = a * x + b * y + c, u = D[o + 14] * x + D[o + 15] * y + D[o + 16], v = D[o + 17] * x + D[o + 18] * y + D[o + 19];
      if (z < zbuf[s] && M[floor(f.y + (1 - v / f.dv) * f.h) * w + floor(f.x + u / f.du * f.w)] > 127) { zbuf[s] = z; id[s] = t; }
    }
  }
  // Eine Bildzeile y ab Stelle at im feinen Raster
  function blend(y, at) {
    for (let x = 0; x < W; x++, at += S) {
      const first = id[at], w = (y * W + x) * 4;
      let same = true, a = 1;
      for (let j = 0; j < S && same; j++) for (let i = 0, s = at + j * SW; i < S; i++) if (id[s + i] !== first) { same = false; break; }
      if (!same) a = edges(x, y, at, w);
      else if (first < 0) a = 0;
      else if (!mask) { shade(first, (x + 0.5) * S, (y + 0.5) * S); put(w, 4096); }
      if (mask) data[w] = data[w + 1] = data[w + 2] = 255;
      const s = T.length && a < 1 ? shadow(x, y) * (1 - a) : 0;
      if (s > 0.002) {
        const q = a / (a + s);
        data[w] = 16 + (data[w] - 16) * q; data[w + 1] = 24 + (data[w + 1] - 24) * q; data[w + 2] = 38 + (data[w + 2] - 38) * q;
        a += s;
      }
      data[w + 3] = a * 255;
    }
  }
  function put(w, k) { data[w] = SRGB[(C[0] * k) | 0]; data[w + 1] = SRGB[(C[1] * k) | 0]; data[w + 2] = SRGB[(C[2] * k) | 0]; }
  // Pixel mit mehreren Flächen: jede in der Mitte ihres Anteils beleuchten, nach Größe mischen. Gibt die Deckung zurück.
  // Dreiecke einer Ebene (gleicher slot) sehen gleich aus und zählen als eine Fläche.
  function edges(x, y, at, w) {
    let groups = 0, cover = 0, r = 0, g = 0, b = 0;
    for (let j = 0; j < S; j++) for (let i = 0, s = at + j * SW; i < S; i++) {
      const t = id[s + i];
      if (t < 0) continue;
      let k = 0;
      while (k < groups && gs[k] !== slot[t]) k++;
      if (k === groups) { groups++; gid[k] = t; gs[k] = slot[t]; gn[k] = gx[k] = gy[k] = 0; }
      gn[k]++; gx[k] += i; gy[k] += j;
      cover++;
    }
    if (!mask && cover) {
      for (let k = 0; k < groups; k++) {
        const m = gn[k];
        shade(gid[k], x * S + gx[k] / m + 0.5, y * S + gy[k] / m + 0.5);
        r += C[0] * m; g += C[1] * m; b += C[2] * m;
      }
      C[0] = r; C[1] = g; C[2] = b;
      put(w, 4096 / cover);
    }
    return cover / (S * S);
  }

  return (tris, opts = {}) => {
    const n = tris.n;
    W = max(1, round(opts.width ?? 480)); H = max(1, round(opts.height ?? 300)); S = opts.ss ?? 3; mask = !!opts.mask;
    const view = opts.view ?? fitView(tris, { ...opts, width: W, height: H });
    ({ right, up, fwd } = view); K = view.k * S; ox = view.ox * S; oy = view.oy * S; SW = W * S; SH = H * S;
    ({ pos: P, nor: N, col, edge, flag, face, faces, lead, stencil } = tris);
    data = new Uint8ClampedArray(W * H * 4);

    X = new Float64Array(n * 3); Y = new Float64Array(n * 3); Z = new Float64Array(n * 3);
    za = new Float64Array(n); zb = new Float64Array(n); zc = new Float64Array(n);
    y0 = new Float32Array(n); y1 = new Float32Array(n); list = new Int32Array(n); slot = new Int32Array(n).fill(-1); box = new Float64Array(n * 4);
    count = slots = 0;
    for (let t = 0; t < n; t++) project(t);

    // Tiefenbilder: ein scharfes für die Sonne, viele kleine rundum für das weiche Himmelslicht
    light = opts.light ?? lightFor(); sun = norm(opts.sun ?? [-0.5, 0.65, 0.6]);
    dirs = mask ? 0 : opts.sky ?? (H < 400 ? 16 : 20); Q = opts.skySize ?? clamp(round(max(W, H) * 0.27), 96, 160);
    eye = fwd.map((v) => -v); half = norm([eye[0] + sun[0], eye[1] + sun[1], eye[2] + sun[2]]);
    skyZ = new Float32Array(dirs * Q * Q).fill(1e9);
    const maps = [], size = max(...extent(tris)), big = (max(W, H) / view.k / Q * 0.5) ** 2; // kleinere Dreiecke merkt der Himmel nicht
    const cast = mask ? null : casters(tris, 0, false), rough = mask ? null : casters(tris, big, false);
    for (let i = 0; i < dirs; i++) {
      const y = 0.12 + 0.88 * (i + 0.5) / dirs, r = sqrt(1 - y * y), a = i * 2.39996323 + 0.4;
      maps.push(depthMap(rough, [cos(a) * r, y, sin(a) * r], [Q, Q], skyZ, i * Q));
    }
    sm = mask ? { su: 1 } : depthMap(cast, sun, opts.shadow ?? clamp(max(W, H) * 2, 256, 2048));
    if (!mask) maps.push(sm);
    LM = new Float64Array(maps.length * MN);
    maps.forEach((m, i) => LM.set([...affine(m.A, m.su, m.cu), ...affine(m.B, m.sv, m.cv), ...m.A, ...m.B, ...m.d, m.su, m.sv, m.cu, m.cv], i * MN));

    // Gitter und Schattenränder. crisp = schmalster Rand, etwa ein Bildpunkt, sonst wird die Schattenkante stufig. reach = Suchradius:
    // so breit wie der weichste Schatten, aber mindestens eine Gitterweite, sonst fallen dünne Schatten durch. bias = Abstand gegen Rundungsfehler.
    E = new Float64Array(slots * EN); sky = new Float32Array(slots * dirs * LN);
    gridAt = new Int32Array(slots).fill(-1); gridW = new Int32Array(slots); gridH = new Int32Array(slots);
    grid = new Float32Array(1 << 16).fill(-1); used = 0; step = max(2.5, H / 85) * S; bias = 0.1 / view.k;
    crisp = max(0.8, 0.6 * sm.su / view.k); soft = (opts.soft ?? 0.05) * sm.su;
    wide = max(crisp, soft * size * 0.17); reach = max(wide, step / K * sm.su * 1.1);
    D = new Float64Array(n * DN); ready = new Uint8Array(n); rimK = opts.rim ?? 1; rimW = max(1, H / 340);

    T = [];
    if (!mask && Number.isFinite(opts.table) && fwd[1] < -0.05) {
      const u = affine([0, 1, 0], 1, 0), y = opts.table, a = -u[0] / u[2], b = -u[1] / u[2], c = (y - u[3]) / u[2];
      const direct = light.sun[1] * sun[1], open = direct + light.sky[1];
      if (sun[1] > 0.05) lay(stain(rough, sun, 160, 1, (z) => (z < 1e8 ? 1 : 0)), direct / open * 0.8, a, b, c);
      lay(stain(casters(tris, big, true), [0, -1, 0], 96, 3, (z) => clamp(1.05 - (z - y) / (size * 0.16), 0, 1)), light.sky[1] / open * 0.8, a, b, c);
    }

    zbuf = new Float32Array(SW * S * BAND); id = new Int32Array(SW * S * BAND);
    shift = Float64Array.from({ length: S }, (_, i) => (i * 2 % S + 0.5) / S - 0.5);
    gid = new Int32Array(S * S); gs = new Int32Array(S * S); gn = new Int32Array(S * S); gx = new Int32Array(S * S); gy = new Int32Array(S * S);
    // Leere Zeilen über und unter dem Modell auslassen, außer der Tisch hat dort Schatten
    let a = SH, b = 0;
    for (let i = 0; i < count; i++) { a = min(a, y0[list[i]]); b = max(b, y1[list[i]]); }
    const from = T.length ? 0 : clamp(floor(a / S), 0, H), to = T.length ? H : clamp(ceil(b / S), 0, H);
    // Von der Mitte aus: Dort kommt alles vor, so ist der Code schon warm und richtig übersetzt, wenn die Ränder dran sind
    const bands = ceil((to - from) / BAND), img = { data, width: W, height: H };
    for (let i = 0; i < bands; i++) {
      const py = from + ((bands >> 1) + i) % bands * BAND, end = min(to, py + BAND);
      fill(py * S, end * S);
      for (let y = py; y < end; y++) blend(y, (y - py) * S * SW);
    }
    // Speicher freigeben
    P = N = col = edge = flag = face = faces = lead = stencil = X = Y = Z = za = zb = zc = y0 = y1 = list = slot = box = null;
    data = skyZ = sm = LM = E = sky = grid = D = ready = T = zbuf = id = null;
    return img;
  };
})();

/* --------------------------------------------------------------- Muster */

// Streifenabstand p (Meter) auf ein Vielfaches vergröbern, das man bei px Metern je Pixel noch sieht. 0 = nicht lesbar.
function coarse(p, px, most) {
  const k = ceil(3.2 * px / p);
  return k > most ? 0 : p * k;
}
const wave = (x) => 0.5 + 0.5 * cos(x * 2 * PI);
const line = (d, w, px) => clamp((max(w, 0.35 * px) - abs(d)) / px + 0.5, 0, 1); // Strich der halben Breite w, nie dünner als ein Pixel
const rep = (x, p) => (x / p - round(x / p)) * p;
const hash = (a, b) => { const s = sin(a * 127.1 + b * 311.7) * 43758.5453; return s - floor(s); };

// Färbt C um. u, v in Metern auf der Fläche, fu und fv = Meter je Pixel, fd = dasselbe schräg
function paint(f, u, v, fu, fv, fd, C) {
  const kind = f.kind;
  let k = 1;
  if (kind <= SHEET) { // Wellblech
    let p = coarse(kind === RIBS ? 0.3 : kind === TOP ? 0.62 : 0.42, fu, 5);
    if (!p) return;
    p = f.du / max(1, round(f.du / p));
    k = 1 + (clamp((wave(u / p) - 0.5) * clamp(p / fu / 5, 1, 2.5) + 0.5, 0, 1) - 0.6) * (kind === TOP ? 0.12 : 0.24);
  } else if (kind === DOORS) { // Türspalt, dazu Stangen, sobald Platz ist
    const c = u - f.du / 2;
    k = 1 - 0.5 * line(c, 0.05, fu);
    if (fu < 0.25) k *= 1 + 0.4 * line(abs(c) - f.du * 0.24, 0.04, fu);
  } else if (kind === HAZARD) {
    const p = coarse(0.8, fd, 4);
    if (!p) return;
    const q = (u + v) / p, a = clamp((abs(q - floor(q) - 0.5) - 0.25) * p / fd + 0.5, 0, 1);
    C[0] += (0.03 - C[0]) * a; C[1] += (0.034 - C[1]) * a; C[2] += (0.04 - C[2]) * a;
  } else if (kind === WOOD) { // Bohlen
    let p = coarse(0.26, fv, 6);
    if (!p || p * 1.8 > f.dv) return;
    p = f.dv / round(f.dv / p);
    k = (0.88 + 0.24 * hash(floor(v / p), f.u0 + f.v0)) * (1 - 0.3 * line(rep(v, p), 0.015, fv));
  } else if (kind === BRICK) {
    const p = coarse(0.19, fv, 4);
    if (!p) return;
    const r = floor(v / p), w = p * 2.6, q = u + (r & 1) * w / 2, j = max(line(rep(v, p), 0.012, fv), line(rep(q, w), 0.012, fu)) * 0.3;
    k = 0.88 + 0.24 * hash(floor(q / w), r);
    C[0] = C[0] * k + (0.6 - C[0]) * j; C[1] = C[1] * k + (0.52 - C[1]) * j; C[2] = C[2] * k + (0.45 - C[2]) * j;
    return;
  } else if (kind === CONCRETE && f.U[1] === 0 && f.V[1] === 0) { // Platten von 4 m, nur auf dem Boden
    const a = u + f.u0, b = v + f.v0;
    if (fu > 1 || fv > 1) return;
    k = (0.96 + 0.08 * hash(floor(a / 4 + 0.5), floor(b / 4 + 0.5))) * (1 - 0.16 * max(line(rep(a, 4), 0.02, fu), line(rep(b, 4), 0.02, fv)));
  } else if (kind === GLASS) {
    const t = clamp(v / f.dv * 0.9 + 0.12 * sin(u * 1.1), 0, 1), p = coarse(1.2, fu, 1.01); // p = Abstand der Sprossen
    const m = p && f.du > p * 1.5 ? 0.6 * line(rep(u, f.du / round(f.du / p)), 0.05, fu) : 0;
    C[0] = (0.03 + 0.30 * t) * (1 - m); C[1] = (0.11 + 0.42 * t) * (1 - m); C[2] = (0.16 + 0.44 * t) * (1 - m);
  }
  C[0] *= k; C[1] *= k; C[2] *= k;
}

/* --------------------------------------------------------------- Bilder */

function toCanvas(img, color) {
  const cv = document.createElement('canvas'), c = cv.getContext('2d');
  cv.width = img.width; cv.height = img.height;
  c.putImageData(new ImageData(img.data, img.width, img.height), 0, 0);
  if (color) { c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, cv.width, cv.height); }
  return cv;
}

// Tiefster Punkt eines Modells, dort steht der Tisch
function lowest(t) {
  let y = Infinity;
  for (let i = 1; i < t.n * 9; i += 3) y = min(y, t.pos[i]);
  return y;
}

// Nachts leuchten die Lampen der Karte (map.glows), je ein warmer Punkt mit Hof
function shine(cv, lights, { right, up, k, ox, oy }) {
  const c = cv.getContext('2d'); c.globalCompositeOperation = 'source-atop';
  for (const l of lights) {
    const p = [l.x, l.y, l.z], x = ox + dot(p, right) * k, y = oy - dot(p, up) * k, r = max(1.6, (0.8 + l.size * 1.5) * k), g = c.createRadialGradient(x, y, 0, x, y, r);
    const [R, G, B] = [16, 8, 0].map((s) => (l.col >> s) & 255);
    g.addColorStop(0, `rgba(${R},${G},${B},.95)`); g.addColorStop(0.28, `rgba(${R},${G},${B},.42)`); g.addColorStop(1, `rgba(${R},${G},${B},0)`);
    c.fillStyle = g; c.fillRect(x - r, y - r, 2 * r, 2 * r);
  }
}

// Die ganze Karte als Spielzeugmodell auf einem Tisch, mit durchsichtigem Hintergrund. Ein langer Parcours wäre im Ganzen winzig,
// dann ist nur die Gegend um den Start zu sehen. area = { x, z, r } wählt den Ausschnitt selbst, area = null zeigt immer alles.
export function mapModel(map, opts = {}) {
  const o = {
    width: 480, height: 300, yaw: PI / 4, pitch: 0.6, sun: map.sun, light: lightFor(map),
    font: '"Saira Stencil One", Impact, sans-serif', ...opts,
  };
  o.pad ??= o.height * 0.045;
  let t = trisOfMap(map, o.area), view = fitView(t, o);
  const at = map.course?.start;
  if (o.area === undefined && at && view.k < o.height * 0.0065) { t = trisOfMap(map, { x: at.x, z: at.z, r: 45 }); view = fitView(t, o); }
  o.view = view;
  o.table = o.table === false ? null : lowest(t);
  if (map.labels && o.font) addLabels(t, map.labels, view, o.font);
  const cv = toCanvas(raster(t, o));
  if (map.light?.night && map.glows) shine(cv, map.glows, view);
  return cv;
}

// Ein einzelnes Modell, eingepasst. mask = CSS-Farbe: nur die Silhouette. table = true: Schatten auf dem Boden.
export function objectImage(source, opts = {}) {
  const o = { width: 320, height: 160, yaw: PI / 2, pitch: 0.2, sky: 14, skySize: 96, ...opts }, t = trisOfObject(source);
  o.pad ??= min(o.width, o.height) * (o.table ? 0.1 : 0.05); // mit Schatten etwas mehr Luft
  o.view = fitView(t, o);
  // Die Lampe steht immer links oben vor dem Modell, egal von wo man schaut
  o.sun ??= o.view.right.map((v, i) => -0.55 * v + 0.62 * o.view.up[i] - 0.72 * o.view.fwd[i]);
  o.table = o.table === true ? lowest(t) : o.table;
  return toCanvas(raster(t, o), o.mask);
}
