// Neonwelle: Surf-Strecke in den Sonnenuntergang. Acht Abschnitte, rund 1,6 km, 60 m bergab.
// Farbsprache: pinke Wand = rechts von dir, D halten. Blaue Wand = links von dir, A halten. Grün = Schub, Gold = Checkpoint.
import { createMapKit, hullOf } from './kit.js';

const PINK = 0xff2bd6, BLAU = 0x21e6ff, LILA = 0x8a4dff, GOLD = 0xffb52e, GRUEN = 0x4dff9a;
const RAD = Math.PI / 180;
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a), unit = (a) => { const l = len(a) || 1; return a.map((v) => v / l); };
const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));

// Bahn mit eigener Blickrichtung: L(u, s, h) = u Meter nach vorn, s nach rechts, h nach oben. deg wie bei zone(): 0 = Norden, 90 = Westen
const lane = (x, y, z, deg) => { const c = Math.round(Math.cos(deg * RAD) * 1e6) / 1e6, n = Math.round(Math.sin(deg * RAD) * 1e6) / 1e6; return (u, s = 0, h = 0) => [x - n * u + c * s, y + h, z - c * u - n * s]; };
// Weiche Kurve durch Stützpunkte [[x, y], ...], für Höhenprofile
const smooth = (K) => (x) => {
  let i = 0; while (i < K.length - 2 && x > K[i + 1][0]) i++;
  const m = (j) => { const a = K[Math.max(0, j - 1)], b = K[Math.min(K.length - 1, j + 1)]; return (b[1] - a[1]) / (b[0] - a[0] || 1); };
  const [x0, y0] = K[i], [x1, y1] = K[i + 1], h = x1 - x0, t = Math.min(1, Math.max(0, (x - x0) / h)), t2 = t * t, t3 = t2 * t;
  return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * h * m(i) + (3 * t2 - 2 * t3) * y1 + (t3 - t2) * h * m(i + 1);
};
// Bogen um (cx, cz) von Winkel a bis b (0 = Süden, 90 = Osten, 180 = Norden, 270 = Westen). r und y dürfen vom Winkel abhängen
const arc = (cx, cz, r, a, b, n, y) => range(n + 1, (i) => { const w = a + (b - a) * i / n, q = typeof r === 'function' ? r(w) : r; return [cx + Math.sin(w * RAD) * q, typeof y === 'function' ? y(w) : y, cz + Math.cos(w * RAD) * q]; });

// Linie aus Geraden und Kurven ab (x, z) mit Blick deg: parts = [['g', Länge] | ['l' | 'r', Radius, Grad], ...]. Punkte { x, z, u, k }: u = Weg, k = 1 Rechtskurve, -1 Linkskurve
const track = (x, z, deg, parts, { step = 6, turn = 9 } = {}) => {
  let w = deg * RAD, u = 0; const out = [{ x, z, u, k: 0 }];
  for (const [kind, a, b] of parts) {
    const s = kind === 'l' ? 1 : kind === 'r' ? -1 : 0, n = Math.ceil(s ? b / turn : a / step), q = s * (b ?? 0) / n * RAD, c = s ? 2 * a * Math.sin(Math.abs(q) / 2) : a / n;
    for (let i = 0; i < n; i++) { x -= Math.sin(w + q / 2) * c; z -= Math.cos(w + q / 2) * c; w += q; u += s ? a * Math.abs(q) : c; out.push({ x, z, u, k: -s }); }
  }
  return out;
};
// Wandhöhen einer Rinne: außen in der Kurve hoch, innen niedrig, dazwischen fließend
const walls = (T, base, more, less = 1.5) => { const K = T.map((_, i) => range(5, (j) => T[Math.min(T.length - 1, Math.max(0, i + j - 2))].k).reduce((a, b) => a + b, 0) / 5), H = (q) => K.map((k) => base + (k * q > 0 ? more * k * q : less * k * q)); return { left: H(1), right: H(-1) }; };

// Wo die Schrägen an jedem Punkt der Linie aneinanderstoßen. Alle Flächen bleiben eben, dadurch bremst keine Naht.
// line = Grat (oben) oder mit foot = tiefste Linie. side 1 = Fahrer rechts vom Grat, -1 = links davon
function seams(line, side, deg) {
  const seg = range(line.length - 1, (i) => {
    const t = sub(line[i + 1], line[i]), l = Math.hypot(t[0], t[2]), a = deg * RAD, d = [side * -t[2] / l * Math.cos(a), -Math.sin(a), side * t[0] / l * Math.cos(a)], m = unit(cross(t, d));
    return { d, m: m[1] < 0 ? m.map((v) => -v) : m };
  });
  return line.map((_, i) => {
    const a = seg[Math.max(0, i - 1)], b = seg[Math.min(seg.length - 1, i)], c = cross(a.m, b.m), l = len(c), m = unit(add(a.m, b.m));
    const e = l < 2e-3 ? unit(add(a.d, b.d)) : c.map((v) => v / l * (c[1] > 0 ? -1 : 1));
    return { e: e.map((v) => v / -e[1]), m }; // e: ein Meter tiefer
  });
}

// Neonschrift: jeder Buchstabe besteht aus Linienzügen auf einem Raster von 4 x 6, je Punkt zwei Ziffern (x, y)
const FONT = {
  A: '00 26 40/12 32', D: '00 06 26 44 42 20 00', E: '40 00 06 46/03 33', I: '20 26', K: '00 06/46 03 40', L: '06 00 40', N: '00 06 40 46', O: '01 05 16 36 45 41 30 10 01',
  P: '00 06 36 45 44 33 03', R: '00 06 36 45 44 33 03/23 40', S: '45 36 16 05 04 13 33 42 41 30 10 01', T: '06 46/26 20', U: '06 01 10 30 41 46', W: '06 10 23 30 46', Z: '06 46 00 40',
};

// Ferne: Berge ringsum, im Norden niedrig, damit die Sonne frei bleibt, dazu eine Stadt mit Leuchtkanten und ein Planet im Osten
const far = (r, c) => {
  const o = { box: [], cone: [], ico: [], cyl: [] };
  for (let i = 0; i < 54; i++) {
    const a = i / 54 * 6.2832 + r(-0.04, 0.04), north = Math.max(0, -Math.cos(a)), d = r(480, 720), h = r(60, 150) * (1 - 0.72 * north ** 6), w = h * r(1.7, 2.6);
    o.cone.push({ p: [c[0] + Math.sin(a) * d, h / 2 - 4, c[1] + Math.cos(a) * d], s: [w, h, w], ry: r(6), c: [0.20, 0.07, 0.42], haze: 0.10 + (d - 480) / 240 * 0.28 });
  }
  for (let i = 0; i < 90; i++) {
    const a = r(6.2832); if (Math.cos(a) < -0.93) continue;
    const d = r(250, 460), w = r(16, 34), h = r(24, 78) * (r(1) < 0.15 ? 1.8 : 1), x = c[0] + Math.sin(a) * d, z = c[1] + Math.cos(a) * d, hz = 0.06 + (d - 250) / 210 * 0.22, ry = Math.floor(r(4)) * 0.4, t = r(1) < 0.5 ? [2.2, 0.25, 1.7] : [0.2, 1.7, 2.1];
    o.box.push({ p: [x, h / 2, z], s: [w, h, w], ry, c: [0.09, 0.04, 0.22], haze: hz }, { p: [x, h, z], s: [w + 0.8, 1.1, w + 0.8], ry, c: t, haze: hz * 0.5 }, { p: [x, h * 0.62, z], s: [w + 0.5, 0.7, w + 0.5], ry, c: t, haze: hz * 0.5 });
  }
  // Fenster: kurze Leuchtstreifen im Raster, jeder auf zwei gegenüberliegenden Seiten zu sehen
  for (const { p: [x, , z], s: [w, h], ry, haze } of o.box.filter((b) => b.s[1] > 20)) for (let i = 0; i < h / 3.5; i++) {
    const q = 2.4 * Math.ceil(r(0, 3)), n = (Math.floor(r(0, (w - q) / 3)) + 0.5) * 3 - (w - q) / 2, a = i % 2, u = a ? Math.sin(ry) : Math.cos(ry), e = a ? Math.cos(ry) : -Math.sin(ry);
    o.box.push({ p: [x + u * n, (Math.floor(r(1, h / 5 - 1)) + 0.5) * 5, z + e * n], s: a ? [w + 0.6, 2.2, q] : [q, 2.2, w + 0.6], ry, c: r(1) < 0.7 ? [1.5, 2.3, 0.55] : [0.5, 2.3, 2.0], haze: haze + 0.1 });
  }
  const P = [c[0] + 620, 190, c[1] + 180]; o.ico.push({ p: P, s: [150, 150, 150], ry: 0.4, c: [1.0, 0.35, 0.75], haze: 0.25 }); o.cyl.push({ p: P, s: [290, 2, 290], rx: 0.32, rz: 0.22, ry: 0.3, c: [0.35, 1.9, 2.4], haze: 0 });
  for (let i = 0; i < 309; i++) r(); // Zufall weiterdrehen: So stehen die Wolken neben der Sonne und keine davor
  return o;
};
// Schwebeautos: eine Runde um die Pyramiden, zwei Spuren neben dem Finale, eine hoch über allem
const car = (c) => ({ box: [{ p: [0, 0, 0], s: [2.3, 0.7, 5], c }, { p: [0, 0.6, 0.3], s: [1.7, 0.6, 2.4], c: [0.05, 0.04, 0.12] }, { p: [0, -0.45, 0], s: [2.5, 0.12, 5.2], c: [0.3, 2.2, 2.6] }, { p: [0, 0.05, 2.52], s: [2.1, 0.22, 0.1], c: [3, 0.1, 0.4] }, { p: [0, 0, -2.52], s: [2.0, 0.22, 0.1], c: [3, 3, 2.6] }] });
const traffic = [
  { parts: car([0.9, 0.12, 0.6]), path: [[-30, 9, 20], [10, 11, -18], [70, 9, -36], [130, 11, -8], [140, 9, 40], [92, 10, 58], [30, 11, 50]], closed: true, speed: 24, count: 9, sound: 'amb.car' },
  { parts: car([0.25, 0.2, 0.9]), path: [[-58.5, 5, 230], [-58.5, 5, -420]], speed: 52, count: 7, sound: 'amb.car' }, { parts: car([0.9, 0.4, 0.1]), path: [[-109.5, 7, -420], [-109.5, 7, 230]], speed: 40, count: 6, sound: 'amb.car' },
  { parts: car([0.5, 0.1, 0.8]), path: [[-340, 74, 20], [-60, 70, 10], [90, 78, 40], [380, 72, -10]], speed: 34, count: 8, sound: 'amb.car' },
];

export function buildMap() {
  const k = createMapKit(11), { B, O, R, X, beam, put, text, spawn, zone, boosts } = k;
  const D = { decor: true }, N = { decor: true, mat: 'neon' };
  const hull = (p, o) => put(...hullOf(p), o);
  const pipe = (pts, col, w = 0.22, { power = 0, ...o } = {}) => { for (let i = 0; i + 1 < pts.length; i++) beam(pts[i], pts[i + 1], w, w, { ...N, col, cell: 90, ...o }).power = power; }; // power = 1: wirft im vorberechneten Licht Schein auf die Umgebung

  // Farbe abdunkeln, für Leuchtflächen, die nicht blenden sollen
  const dim = (c, q) => [16, 8, 0].reduce((s, b) => s + (Math.round(((c >> b) & 255) * q ** (1 / 2.2)) << b), 0);
  // Schräge entlang einer Linie. foot: line ist die tiefste Linie. lip: senkrechte Bande über dem Grat, strip: begehbarer Streifen am Fuß
  // band(i): Leuchtpfeile auf Stück i? Ohne Angabe überall dort, wo keine Bande mit Pfeilen darüber steht
  const bank = (line, side, { deg = 52, h = 10, foot = false, thick = 0.5, lip = 0, arrows = true, strip = 0, cell = 3.2, col = side > 0 ? BLAU : PINK, tube = true, band = () => !lip, glow = true, gas = () => false } = {}) => {
    const S = seams(line, side, deg), H = (i) => h[i] ?? h, top = line.map((p, i) => (foot ? add(p, S[i].e, -H(i)) : p)), low = line.map((p, i) => (foot ? p : add(p, S[i].e, H(i)))), o = { mat: 'tron', col, foot: 'metal', cell };
    const back = (p, i) => add(p, S[i].m, -thick), out = (i, w) => { const e = S[i].e, l = Math.hypot(e[0], e[2]); return [e[0] / l * w, 0, e[2] / l * w]; };
    // Kommt die Wand an einer Naht auf einen zu, fängt der Körper des nächsten Stücks 40 cm früher an, versteckt unter dem vorigen. Sonst bleibt man an seiner Stirnseite schlagartig stehen
    const early = (P, i) => { if (!i) return [0, 0, 0]; const d = sub(P[i + 1], P[i]), n = cross(sub(low[i], low[i - 1]), sub(top[i], low[i - 1])); return dot(d, n) * dot(S[i].m, n) > 0 ? add([0, 0, 0], unit(d), -0.4) : [0, 0, 0]; };
    // Gezeichnet wird trotzdem erst ab der Naht: An fast geraden Nähten lägen beide Stücke sonst 40 cm lang in einer Ebene und flimmerten
    const piece = (i, et, el, q) => hull([add(top[i], et), top[i + 1], add(low[i], el), low[i + 1], add(back(top[i], i), et), back(top[i + 1], i + 1), add(back(low[i], i), el), back(low[i + 1], i + 1)], q);
    for (let i = 0; i + 1 < line.length; i++) {
      const et = early(top, i), el = early(low, i), no = [0, 0, 0];
      if (dot(et, et) + dot(el, el)) { piece(i, et, el, o).clip = true; piece(i, no, no, { ...o, decor: true }); } else piece(i, no, no, o);
      if (lip) hull([i, i + 1].flatMap((j) => [top[j], add(top[j], out(j, -0.4)), add(top[j], [0, lip, 0]), add(add(top[j], out(j, -0.4)), [0, lip, 0])]), arrows ? { ...o, mat: side > 0 ? 'glowArrow' : 'glowArrowBack', cell: 6 } : o);
      if (strip) hull([i, i + 1].flatMap((j) => [low[j], add(low[j], out(j, strip)), add(low[j], [0, -0.4, 0]), add(add(low[j], out(j, strip)), [0, -0.4, 0])]), { ...o, col: LILA });
    }
    if (tube) { pipe(top.map((p, i) => add(add(p, out(i, -0.2)), [0, lip + 0.12, 0])), col, 0.3); if (!foot && !strip) pipe(low.map((p, i) => add(p, S[i].m, -0.25)), col, 0.24); }
    // Leuchtstreifen auf der Schräge, nach unten dünner und dunkler wie in der Sonne. Nur Bild, 8 cm davor, ein Viereck je Stück
    const at = (j, v, d) => add(add(low[j], sub(top[j], low[j]), v), S[j].m, d);
    const stripe = (i, v0, v1, { power = 0, ...o }) => { put([at(i, v0, 0.08), at(i + 1, v0, 0.08), at(i + 1, v1, 0.08), at(i, v1, 0.08), at(i, v0, -1)], [[0, 1, 2, 3]], { ...N, thin: true, col, cell: 90, ...o }).power = power; }; // der fünfte Punkt liegt dahinter und zeigt nur, wo vorn ist
    if (glow) for (let i = 0; i + 1 < line.length; i++) {
      if (gas(i)) stripe(i, 0.015, 0.14, { col: GRUEN, mat: side > 0 ? 'glowArrow' : 'glowArrowBack' });
      if (band(i)) stripe(i, 0.66, 0.86, { mat: side > 0 ? 'glowArrow' : 'glowArrowBack' });
      for (const [a, b, q, power] of band(i) ? [[0.565, 0.605, 0.5, 1], [0.46, 0.49, 0.34], [0.36, 0.38, 0.23], [0.265, 0.278, 0.15]] : [[0.86, 0.93, 0.62, 1], [0.725, 0.775, 0.44], [0.60, 0.635, 0.31], [0.485, 0.51, 0.23], [0.38, 0.398, 0.17], [0.285, 0.298, 0.12]]) stripe(i, a, b, { col: dim(col, q), power });
      // Schein der Röhre auf der Schräge: Lampen ohne Körper, sie zählen nur beim Vorberechnen des Lichts
      const l = len(sub(line[i + 1], line[i])), n = Math.max(1, Math.round(l / 6)); for (let j = 0; j < n; j++) { const t = (j + 0.5) / n, [x, y, z] = add(at(i, 0.92, 2.4), sub(at(i + 1, 0.92, 2.4), at(i, 0.92, 2.4)), t); k.lamps.push({ x, y, z, col, power: 16, reach: 11 }); }
    }
    return { top, low, S, h };
  };
  // Rinne: zwei Schrägen, unten spitz. line = tiefste Linie. guide(i) sagt, welche Wand man auf Stück i braucht: 1 linke, -1 rechte. Nur dort laufen Leuchtpfeile
  const trough = (line, guide, { h = 7, deg = 50, left = h, right = h, ...o } = {}) => { bank(line, 1, { deg, h: left, foot: true, band: (i) => guide(i) > 0, ...o }); bank(line, -1, { deg, h: right, foot: true, band: (i) => guide(i) < 0, ...o }); pipe(line.map((p) => add(p, [0, -0.35, 0])), 0xffffff, 0.2); };
  // Außenwand der nächsten Kurve, auf der Geraden schon drei Stücke vorher, damit man rechtzeitig rüberzieht
  const outer = (T) => (i) => { for (let j = i + 1; j < Math.min(T.length, i + 4); j++) if (T[j].k) return T[j].k; for (let j = i; j >= 0; j--) if (T[j].k) return T[j].k; return T.find((q) => q.k).k; };
  // Plattform aus dunklem Glas mit Leuchtkante, L = Bahn, u0..u1 lang, halbe Breite w
  const deck = (L, u0, u1, w, o = {}) => { const a = L(u0, -w, o.dy), b = L(u1, w, o.dy); return B(Math.min(a[0], b[0]), a[1] - (o.t ?? 0.8), Math.min(a[2], b[2]), Math.max(a[0], b[0]), a[1], Math.max(a[2], b[2]), { mat: 'tron', col: LILA, foot: 'metal', cell: 3, ...o }); };
  // Fahrbahn aus ebenen Platten, pts = [u, h] entlang der Bahn L, halbe Breite w
  const road = (L, pts, w, { t = 0.5, ...o } = {}) => { for (let i = 0; i + 1 < pts.length; i++) hull([0, 1].flatMap((j) => { const [u, h] = pts[i + j]; return [L(u, -w, h), L(u, w, h), L(u, -w, h - t), L(u, w, h - t)]; }), { mat: 'tron', col: LILA, foot: 'metal', cell: 3.5, ...o }); };
  // Schub in Bahnrichtung. y über mehrere Ebenen, damit auch Fliegende ihn bekommen
  const push = (L, u0, u1, w, v, ys = [0], up = 0) => { const a = L(u0, -w), b = L(u1, w), f = sub(L(1), L(0)); for (const y of ys) boosts.push({ x0: Math.min(a[0], b[0]), z0: Math.min(a[2], b[2]), x1: Math.max(a[0], b[0]), z1: Math.max(a[2], b[2]), y: a[1] + y, vx: f[0] * v, vy: up, vz: f[2] * v }); return [Math.min(a[0], b[0]), Math.min(a[2], b[2]), Math.max(a[0], b[0]), Math.max(a[2], b[2]), a[1]]; };
  // Reifen quer zur Flugrichtung deg. n = Ecken: 3 Dreieck, 4 Raute (turn 1/8 = Quadrat), ab 10 rund
  const hoop = (c, deg, r, col, { n = 12, w = 0.4, turn = 0, ...o } = {}) => { const L = lane(...c, deg); const p = range(n + 1, (i) => { const a = (i / n + turn) * 2 * Math.PI; return L(0, Math.sin(a) * r, Math.cos(a) * r); }), e = w / 2 * Math.tan(Math.PI / n); for (let i = 0; i < n; i++) { const d = unit(sub(p[i + 1], p[i])); pipe([add(p[i], d, -e), add(p[i + 1], d, e)], col, w, o); } };
  // Grüner Reifen: schiebt jeden an, der durchfliegt. c = Mitte
  const turbo = (c, deg, r, v, up = 0) => { hoop(c, deg, r, GRUEN, { n: 12, w: 0.34 }); hoop(c, deg, r - 0.7, GRUEN, { n: 12, w: 0.12 }); const n = Math.ceil(2 * r / 1.1); push(lane(...c, deg), -0.8, 0.8, r, v, range(n + 1, (i) => -r - 0.7 + i * 2 * r / n), up); };
  // Schrift aus Röhren, Mitte unten bei c, lesbar für alle, die in Richtung deg fliegen. back = dunkler Rand dahinter, damit sie auch vor der Sonne lesbar ist, rear = Leuchtfarbe der Rückseite
  const sign = (t, c, deg, h, col, { w = 0.35, back = true, rear } = {}) => {
    const L = lane(...c, deg), q = h / 6, adv = [...t].map((b) => (b === ' ' ? 3 : b === 'I' ? 2.4 : 5.6)); let x = -(adv.reduce((a, b) => a + b, 0) - 1.6) / 2;
    [...t].forEach((b, i) => { const x0 = b === 'I' ? x - 1.6 : x; if (b !== ' ') for (const l of FONT[b].split('/')) { const at = (u) => l.split(' ').map((p) => L(u, (x0 + +p[0]) * q, p[1] * q)); pipe(at(0), col, w); if (back) pipe(at(w * 1.6), 0x16082f, w * 2.1, { mat: 'plain' }); if (rear) at(w * 2.3).forEach((e, j, p) => { if (!j) return; const d = unit(sub(e, p[j - 1])); pipe([add(p[j - 1], d, 0.1), add(e, d, -0.1)], rear, w * 1.5); }); } x += adv[i]; });
  };
  // Leuchttafel mit dunkler Schrift, Mitte bei c
  const board = (t, c, deg, w, h, col = BLAU, ink = '#1a0b3a') => {
    const L = lane(...c, deg), slab = (u0, u1, g, o) => hull([u0, u1].flatMap((u) => [L(u, -w / 2 - g, -h / 2 - g), L(u, w / 2 + g, -h / 2 - g), L(u, w / 2 + g, h / 2 + g), L(u, -w / 2 - g, h / 2 + g)]), { ...D, cell: 90, ...o });
    slab(0, 0.1, 0, { mat: 'neon', col }).power = 0; slab(0.1, 0.3, 0.16, { mat: 'tron', col: LILA });
    [t].flat().forEach((q, i, all) => text(q, ...L(-0.03, 0, h * ((all.length - 1) / 2 - i) / all.length), deg, w * 0.92, h / all.length * 0.86, ink));
  };
  // Taste als Leuchtzeichen: diese Taste zur Wand halten
  const key = (t, c, deg, h = 3) => { const col = t === 'D' ? PINK : BLAU; hoop(c, deg, h * 0.7071, col, { n: 4, turn: 1 / 8, w: h * 0.07 }); sign(t, add(c, [0, -h * 0.29, 0]), deg, h * 0.58, 0xffffff, { w: h * 0.09, back: false }); };
  const DEG = { 0: 90, 90: 180, 180: 270, '-90': 0 };
  // Der Schub hebt einen kurz vom Boden ab, sonst frisst die Reibung ihn sofort wieder auf. Er liegt dicht vor der Kante, damit man nicht mehr aufsetzt
  const schub = (L, deg, u0, u1, w, v, ys = [0]) => { const [x0, z0, x1, z1, y] = push(L, u0, u1, w, v, ys, 3); B(x0, y, z0, x1, y + 0.03, z1, { decor: true, thin: true, col: GRUEN, cell: 3, mats: ['tron', 'glowArrow', 'tron', 'tron', 'tron', 'tron'], dir: DEG[deg] }); };

  // Die Strecke läuft in Wellen: hinter jeder Plattform geht es runter, vor der nächsten wieder rauf.
  // Surfen bremst nicht: Tempo² = 350 + 50 × Meter unter dem Start. Darum bleiben alle Plattformen in einem Band, erst das Finale stürzt ab.
  // H = Höhen, auf die sich die Bahnen beziehen. Die Plattformen liegen etwas tiefer, damit man mit Tempo drüber wegfliegt.
  const X0 = -28, X1 = -116, H0 = 60, H1 = 49, H2 = 45, D1 = H1 - 1.5, D2 = H2 - 3, D4 = 36.5, D5 = 29, D6 = 24.5, D7 = 25.5;
  // rampe: kleine Auffahrt davor, damit niemand gegen die Kante fliegt, der etwas zu niedrig ankommt
  const stop = (L, deg, v = 9, { u1 = 5.5, w = 6, rampe, ...o } = {}) => { deck(L, -5.5, u1, w, o); schub(L, deg, u1 - 3.9, u1 - 0.2, 2.2, v, u1 > 6 ? [0, 1.1] : [0]); if (rampe) road(L, [rampe, [-5.5, 0]], w, { cell: 3, t: 0.4 }); };
  // ------------------------------------------------------------------ 1. Rinne
  const L0 = lane(X0, H0, 150, 0);
  deck(L0, -7, 6, 7);
  schub(L0, 0, 2.6, 6, 2.4, 9);
  const T1 = track(X0, 143.4, 0, [['g', 8], ['l', 32, 90], ['g', 24], ['r', 32, 90], ['g', 12]]), h1 = smooth([[0, -2.6], [25, -7], [60, -11.2], [95, -12.6], [122, -11.8], [143, -9.4]]);
  const line1 = T1.map((q) => [q.x, H0 + h1(q.u), q.z]);
  trough(line1, outer(T1), walls(T1, 8.6, 2.6, 2.2));

  // ------------------------------------------------------------------ 2. Zickzack
  const L1 = lane(X1, D1, 46, 0), Q1 = lane(X1, H1, 46, 0);
  stop(L1, 0, 13);
  // vorn weit offen, damit niemand gegen die Stirnseite fliegt, dann nah heran: Man fällt nur 3 m tief hinein und hat darunter 10 m Platz
  const P1 = bank([Q1(11, 10, 5), Q1(21, 7.4, 5), Q1(64, 7, 0.4)], -1, { h: [20, 17, 13.5], deg: 49 });
  // Kleine Gegenwand am Fuß: Wer zu tief landet, rutscht in die Kehle statt ins Leere und fährt darin weiter
  const kehle = (low, h, t) => { const n = low.length - 1, a = low[n - 1], b = low[n], line = [...low.slice(0, n), add(a, sub(b, a), t)]; bank(line, 1, { deg: 50, h, foot: true, glow: false }); pipe(line.map((p) => add(p, [0, -0.35, 0])), 0xffffff, 0.2); };
  kehle(P1.low, 3, 0.8);
  const CX = X1 + 36, ZC = L1(76)[2], ZE = ZC - 36;
  const h22 = (w) => H1 - 6.8 - 1.2 * Math.sin((270 - w) * 2 * RAD) + (270 - w) / 90 * 5.6;
  // Die blaue Wand beginnt weit außen neben dem Fuß der pinken, sonst rutscht man unter ihr durch
  bank([Q1(57, -10, -6.8), Q1(65, -7.2, -6.8), Q1(71, -5.4, -6.8), ...arc(CX, ZC, 40.6, 270, 180, 9, h22), [CX + 5, h22(180) + 0.4, ZC - 40.6]], 1, { h: 10.5, lip: 2.5, strip: 2.6 });
  // Die letzte pinke beginnt schon in der Kurve als Gegenwand der blauen: Unten treffen sich beide wie in einer Rinne, da fällt niemand durch und niemand gegen eine Stirnseite
  const y3 = smooth([[-80, h22(180) - 12], [-68, h22(180) - 12.4], [-50, 34], [-32, 34.8], [-15, 36.6]]), z3 = smooth([[-80, -61], [-70, -62.6], [-58, -65], [-40, -67], [-15, -68.6]]);
  const line3 = [...arc(CX, ZC, 31, 208, 181, 3, (w) => h22(w) - 12), ...range(9, (i) => -72 + i * 57 / 8).map((x) => [x, y3(x), z3(x)])];
  bank(line3, -1, { h: 14, foot: true, deg: 49 });
  kehle(line3.slice(4, 12), 3, 0.2);

  // ------------------------------------------------------------------ 3. und 4. Spirale um den Turm: Sie geht nach außen auf und taucht unter dem eigenen Anfang durch
  const L2 = lane(-2, D2, ZE - 1.5, -90), T = [27, ZE - 34], RI = (w) => 34 + 12 * w / 360, HS = smooth([[0, 2], [90, -2], [180, 0], [285, -4], [325, -3.4], [360, 2]].map(([w, y]) => [w, H2 + y]));
  const spiralAt = (a, r = 0, h = 0) => [T[0] + Math.sin(a * RAD) * (RI(a) + r), HS(a) + h, T[1] + Math.cos(a * RAD) * (RI(a) + r)]; // r nach außen, h über dem Grat
  stop(L2, -90, 9, { t: 0.4, w: 7.5, rampe: [-28.5, -8.4] }); // Auffahrt reicht unter das Ende der pinken Wand: Wer langsam ankommt, landet darauf
  const spiral = arc(T[0], T[1], (w) => RI(w) + 4.3, 0, 360, 36, HS), so = { deg: 54, h: 9.5, strip: 2.8 };
  bank([[T[0] - 24, H2 + 2.2, spiral[0][2] + 2.5], [T[0] - 16, H2 + 2.2, spiral[0][2]], ...spiral.slice(0, 30)], -1, { ...so, lip: 3 }); // beginnt offen neben der Plattform, sonst fliegt man aus dem Stand gegen die Stirnseite
  bank(arc(T[0], T[1], (w) => RI(w) + 3.206, 290, 330, 4, (w) => HS(w) - 1.5), -1, { ...so, h: 8 }); // oben 1,5 m kürzer, damit der Grat nicht durch die Auffahrt sticht
  bank([...spiral.slice(33), [T[0] + 6, H2 + 2.4, spiral[36][2]]], -1, { ...so, lip: 3, glow: false }); // ohne Streifen: Von Checkpoint 2 aus soll die Einfahrt daneben auffallen
  // Glatt wie Glas, der Haken greift hier nicht: Sonst schwingt man sich um den Turm herum und spart die halbe Spirale
  k.slick(O(T[0], 0, T[1], 9, 7, 86, 8, { mat: 'windows', col: 0x241246, cell: 8 }));
  const D3 = H2 - 9.54, L3 = lane(T[0], D3, T[1] - 30, 90);
  deck(L3, -8, 8, 5.4, { t: 0.5 });
  schub(L3, 90, 3, 7.5, 2.4, 9);

  // ------------------------------------------------------------------ 5. Riesensprung
  const Z4 = ZE + 12, L4 = lane(T[0] + 18, D4, Z4, -90), SX = 138, ZL = Z4 + 34;
  stop(L4, -90, 12);
  // Startbahn: steil runter, unten flach mit Schub, dann fliegen. Ohne den kommt niemand hinüber, der auf der Bahn nur läuft
  road(L4, [[5.5, -0.1], [9, -0.8], [24, -6.6], [28.5, -7.2], [32.7, -7.2], [35, -6.9]], 8, { col: GRUEN });
  schub(lane(T[0] + 18, D4 - 7.2, Z4, -90), -90, 28.7, 32.5, 5, 8);
  const h5 = smooth([[0, 16], [20, 13], [44, 14], [70, 21.5], [92, 29.6], [102, 30.6]]);
  trough([...range(4, (i) => [SX - 44 + i * 11, h5(i * 11), Z4 + 3]), ...arc(SX, ZL, 31, 180, 90, 10, (w) => h5(44 + (180 - w) / 90 * 50)), [SX + 31, h5(102), ZL + 11]], () => 1, { left: 12, right: 5 });

  // ------------------------------------------------------------------ 6. Wände: rechts, links, rechts. Unten Platten für alle, die abrutschen
  const XE = SX + 34, L5 = lane(XE, D5, ZL + 20, 180), ZW = L5(114)[2];
  stop(L5, 180, 9, { u1: 8 });
  const wall = (L, deg, u0, u1, s, y0, y1) => { const a = L(u0, s, y0), b = L(u1, s + Math.sign(s) * 0.8, y1), to = { 0: 'n', 180: 's', 90: 'w', '-90': 'e' }[deg]; k.arrows(Math.min(a[0], b[0]), a[1], Math.min(a[2], b[2]), Math.max(a[0], b[0]), b[1], Math.max(a[2], b[2]), to, { glow: true, mat: 'tron', col: s > 0 ? PINK : BLAU, cell: 3 }); };
  wall(L5, 180, -7, 20, -5.4, -1.1, 8);
  wall(L5, 180, 12, 46, 3.6, -3, 9);
  wall(L5, 180, 44, 80, -3.6, -3, 9);
  wall(L5, 180, 78, 110, 3.6, -3, 9);
  for (let i = 0; i < 4; i++) deck(L5, 11.9 + i * 19, 29.8 + i * 19, 4.3, { t: 0.5, dy: -2.4 });
  // Am Ende hinauf auf 2,2 m und mit Schub oben auf die Surfwand. Eben weiter liefe man unter ihr durch ins Leere
  road(L5, [[88, -2.4], [97, 2.2], [103.3, 2.2]], 3.5, { t: 0.4 });
  schub(lane(XE, D5 + 2.2, ZL + 20, 180), 180, 98.7, 102.4, 3.2, 9);
  // Der Bogen geht nach außen auf, damit man mittig über der Rinne dahinter herauskommt und nicht gegen ihre Stirnseite fliegt
  bank([L5(103, -5, 9), L5(114, -5, 9), ...arc(XE - 30, ZW, (w) => 38 - w / 30, 90, 0, 9, D5 + 9).slice(1), [XE - 36, D5 + 9, ZW + 38]], 1, { h: 14, lip: 3 });

  // ------------------------------------------------------------------ 7. Slalom
  const ZS = ZW + 30, L6 = lane(XE - 50, D6, ZS, 90), x7 = -84;
  stop(L6, 90, 9, { rampe: [-12, -2.2] });
  const T7 = track(XE - 56, ZS, 90, [['g', 12], ['r', 34, 90], ['g', 22], ['l', 34, 180], ['g', 22], ['r', 34, 90], ['g', 20], ['r', 32, 90]]), h7 = smooth([[0, -8.2], [40, -7.4], [90, -7], [140, -3.8], [190, -7], [240, -8], [290, -6], [340, D7 + 1.5 - D6]]);
  const line7 = T7.map((q) => [q.x, D6 + h7(q.u), q.z]);
  line7.at(-1)[2] -= 3; // letztes Stück bis dicht vor die Plattform, damit auch Langsame ankommen
  // Die Einfahrt liegt tief unter der Plattform und ist breit: Wer schräg oder zu niedrig ankommt, fällt hinein, statt gegen die Stirnseite zu fliegen
  const W7 = walls(T7, 8, 4, 3.2); for (const side of [W7.left, W7.right]) [11, 11, 10.5, 9, 7.5, 6].forEach((h, i) => { side[i] = Math.max(side[i], h); });
  // Schub ganz unten in der Rinne, für alle, die gegen eine Säule geknallt sind: viele kleine Stöße, davon bekommt ein Langsamer alle, ein Schneller nur einen
  const gas = (i) => { const u = (T7[i].u + T7[i + 1].u) / 2; return (u > 84 && u < 110) || (u > 260 && u < 308); };
  line7.slice(1).forEach((b, i) => { if (!gas(i)) return; const a = line7[i], d = unit([b[0] - a[0], 0, b[2] - a[2]]), m = [0, 1, 2].map((j) => (a[j] + b[j]) / 2); for (const y of [0.5, 1.6]) boosts.push({ x0: m[0] - 3, z0: m[2] - 3, x1: m[0] + 3, z1: m[2] + 3, y: m[1] + y, vx: d[0] * 5, vy: 0, vz: d[2] * 5 }); });
  trough(line7, outer(T7), { ...W7, gas });
  // Rote Säulen auf der bequemen Linie, je eine zwischen zwei Kurven
  const at7 = (u, s = 0, h = 0) => { let i = 0; while (i < T7.length - 2 && T7[i + 1].u < u) i++; const a = T7[i], b = T7[i + 1], t = (u - a.u) / (b.u - a.u), l = Math.hypot(b.x - a.x, b.z - a.z); return [a.x + (b.x - a.x) * t - (b.z - a.z) / l * s, D6 + h7(u) + h, a.z + (b.z - a.z) * t + (b.x - a.x) / l * s, Math.atan2(a.x - b.x, a.z - b.z) / RAD]; };
  for (const [u, s] of [[76, -1.2], [205, 1.2], [280, -1.2]]) { const [x, y, z] = at7(u, s); O(x, y - 1, z, 0.6, 0.6, 15, 6, { mat: 'neon', col: 0xff4326, foot: 'metal', cell: 20 }); }

  // ------------------------------------------------------------------ 8. Finale
  const L7 = lane(x7, D7, ZS - 43, 0), F = lane(x7, 0.4, -118, 0), h8 = smooth([[72, -7.5], [98, -12.2], [120, -14.7], [136, -14.9], [152, -12.6]]);
  stop(L7, 0, 9, { u1: 8.5 });
  bank([L7(11, 10, 5.5), L7(65, 7, 0.8)], -1, { h: 13 });
  bank([L7(56, -10, -7.6), L7(64, -7.4, -7.6), ...range(10, (i) => 72 + i * 80 / 9).map((u) => L7(u, -5, h8(u)))], 1, { h: 10 });
  B(x7 - 22, -0.6, F(44)[2], x7 + 22, 0.4, F(-130)[2], { mat: 'tron', col: LILA, cell: 6 });

  // ------------------------------------------------------------------ Schub-Reifen: grün, immer etwas abseits der bequemen Linie
  turbo([X0 - 32 - 10, H0 + h1(72) + 5.6, 103.4], 90, 2.6, 4);
  turbo(Q1(68, 3.4, -3), 0, 2.6, 5);
  for (const a of [70, 262]) turbo(spiralAt(a, -5.5, -1), a - 90, 2.6, 4);
  turbo(L4(37, 0, -3.8), -90, 3.4, 6);
  turbo(L5(79, 0, 5.5), 180, 2.6, 4);
  turbo(L7(161, 0.4, -17), 0, 6.6, 9);
  for (const [u, s, h] of [[118, 7.6, 11.5], [312, -7.6, 11.5]]) { const q = at7(u, s, h); turbo(q.slice(0, 3), q[3], 2.6, 4); }

  // ------------------------------------------------------------------ Tore ohne Wirkung, nur fürs Tempogefühl
  [[64, 38.5, PINK], [84, 35.5, LILA], [104, 30, BLAU]].forEach(([x, y, c]) => hoop([x, y, Z4 + 1], -90, 11.5, c, { n: 4, turn: 1 / 8, w: 0.6 }));
  range(6, (i) => hoop(L7(82 + i * 14, -1, h8(82 + i * 14) - 2), 0, 17, i % 2 ? BLAU : PINK, { n: 3, w: 0.5 }));
  // Mutprobe im Slalom: Wer mit über 180 km/h in die erste Kurve kommt, kann über die Bande springen und spart sich die ganze Schleife
  hoop([42, 36.5, 130.7], 90, 8, GOLD, { n: 3, w: 0.5 }); board('TRAU DICH', [42, 46.6, 130.7], 90, 9, 2, GOLD);
  for (const u of [24, 64, 172, 212, 296]) { const [x, y, z, a] = at7(u, 0, 4.6); hoop([x, y, z], a, 13.4, LILA, { w: 0.4 }); }
  for (const i of [12, 20]) hoop(add(line1[i], [0, 4, 0]), i === 12 ? 90 : 20, 12, LILA, { w: 0.4 });
  // Ziel: Doppeldreieck und Schachbrettstreifen
  for (const [r, c, w] of [[24, GOLD, 1], [20.5, PINK, 0.4]]) hoop(F(0, 0, 11.6), 0, r, c, { n: 3, w });
  B(x7 - 22, 0.4, F(1.6)[2], x7 + 22, 0.43, F(-1.6)[2], { ...D, thin: true, mat: 'checker', col: 0x0d0b18, cell: 9 });
  sign('ZIEL', F(-0.6, 0, 13), 0, 6.4, 0xfff2b0, { w: 0.7 });
  // Absprung in die Sonne für alle, die nicht bremsen können
  road(F, [[31, 0], [36, 0.9], [41, 3.2], [44, 5.4]], 9, { col: GOLD, t: 0.4 });

  // ------------------------------------------------------------------ Schilder
  sign('NEONWELLE', [X0, H0 + 23, 96], 0, 6.4, 0xa9f6ff, { w: 0.6, rear: PINK });
  pipe([[X0 - 24, H0 + 21.4, 96], [X0 + 24, H0 + 21.4, 96]], PINK, 0.45); pipe([[X0 - 16, H0 + 20.3, 96], [X0 + 16, H0 + 20.3, 96]], PINK, 0.45);
  // Die Ansage steht genau dort, wo man sie zum ersten Mal braucht. Danach reicht die Taste als Zeichen, überall wo die Wand die Seite wechselt
  const lp = (line, i, s, h) => { const a = line[i], b = line[i + 1], l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [a[0] - (b[2] - a[2]) / l * s, a[1] + h, a[2] + (b[0] - a[0]) / l * s]; };
  // So geht Surfen, vom Start aus zu lesen, in den Farben der Wände. Geprüft: Wer nur W hält, rutscht von jeder einzelnen Wand ab
  const [bx, by, bz] = lp(line1, 6, 4, 16.4); [['SURFEN: W LOSLASSEN', 0xfff2b0], ['PINKE WAND: D HALTEN', 0xff7be4], ['BLAUE WAND: A HALTEN', 0x6fefff]].forEach(([t, c], i) => board(t, [bx, by + (1 - i) * 2.65, bz], 14, 20.4, 2.33, c));
  board(['BLAUE WAND: A HALTEN', 'DER KURVE NACH GUCKEN'], lp(line1, 17, -4, 13.6), 62, 16, 4.6, 0xb4f7ff);
  board('W LOSLASSEN, D HALTEN', Q1(34, 3.4, 9.6), 0, 15, 2, 0xffd0f4);
  // Tasten stehen dort, wo man sie vom Checkpoint davor im Bild hat
  key('D', Q1(24, 9.2, 10.2), 0, 3.6); key('A', Q1(76, -5, -3.2), 0); key('D', [-65, y3(-65) + 16.4, -52.5], -90); key('D', [T[0] - 1, H2 + 8, spiral[0][2]], -90, 3.6); key('D', spiralAt(222, 1.5, 5.8), 222 - 107, 3.6);
  key('A', [SX + 10, h5(56) + 13.6, Z4 - 6], -75, 4.4); key('A', at7(24, -8, 13).slice(0, 3), 84, 4); key('D', L7(26, 9.3, 7.6), 0, 3.6); key('A', L7(74, -5, -5), 0);
  sign('LINKS', spiralAt(50, 2, 4.4), 50 - 107, 4.2, 0xffd9f5, { w: 0.4, rear: BLAU });
  board('IMMER NOCH LINKS', spiralAt(128, 2, 6), 128 - 107, 17, 2.4, PINK); board('SCHWINDELIG?', spiralAt(246, 2, 6), 246 - 107, 14, 2.6, 0xffd9f5); board(['GLEICH VORBEI.', 'KOPF EINZIEHEN!'], spiralAt(296, 2, 7), 296 - 107, 12, 3.8, PINK);
  // Fahrbahnschrift auf dem Streifen am Fuß der Spirale, lang gezogen und der Kurve nach
  for (const [t, a] of [['SPUR', 98], ['NOT', 106], ['SPUR', 252], ['NOT', 260]]) { const q = 2.3 / (t.length * 5.6 - 1.6); [...t].forEach((b, i) => { for (const l of FONT[b].split('/')) pipe(l.split(' ').map((p) => spiralAt(a + p[1] * 1.05, -5.15 + (i * 5.6 + +p[0]) * q, -9.41)), 0xffd9f5, 0.13); }); }
  board(['WANDLAUF: W HALTEN', 'LEERTASTE: ABSPRINGEN'], L5(17, -0.9, 8.4), 180, 8.2, 2.7, 0xffd9f5);
  board('NICHT BLINZELN', L7(34, 0, 13), 0, 16, 2.6, 0xffd9f5);

  // ------------------------------------------------------------------ Der Turm in der Spirale
  const [tx, tz] = T;
  for (const [y, r] of [[24, 9.6], [48, 9], [58, 8.8], [80, 8]]) { const p = range(9, (i) => [tx + Math.cos((i + 0.5) / 4 * Math.PI) * r, y, tz + Math.sin((i + 0.5) / 4 * Math.PI) * r]); pipe(p, y % 48 ? BLAU : PINK, 0.5); }
  O(tx, 86, tz, 5, 0.3, 16, 8, { ...D, mat: 'tron', col: PINK, cell: 20 });
  pipe([[tx, 101, tz], [tx, 118, tz]], PINK, 0.4);

  // ------------------------------------------------------------------ Stützen unter der Strecke
  const pylon = (x, y, z, c = LILA) => O(x, 0, z, 1.5, 0.45, y, 4, { ...D, mat: 'tron', col: c, cell: 26 });
  pylon(X0, H0 - 0.8, 156.6); // hinter dem Slalom, der unter dem Start durchführt
  for (const i of [7, 13, 19, 23]) pylon(line1[i][0], line1[i][1] - 0.8, line1[i][2]);
  for (const i of [2, 9, 17, 25, 33, 41, 49, 55]) if (line7[i]) pylon(line7[i][0], line7[i][1] - 0.8, line7[i][2]);
  for (const q of [L1, L4, L5, L6, L7]) { const [x, y, z] = q(0); pylon(x, y - 0.8, z, GOLD); }

  // ------------------------------------------------------------------ Häuser, Pyramiden, Gitterkugel, Palmen
  const tower = (x, z, w, d, h, c) => { B(x - w / 2, 0, z - d / 2, x + w / 2, h, z + d / 2, { ...D, mat: 'windows', col: 0x1d0f3a, cell: 18 }); pipe([[x - w / 2, h, z - d / 2], [x + w / 2, h, z - d / 2], [x + w / 2, h, z + d / 2], [x - w / 2, h, z + d / 2], [x - w / 2, h, z - d / 2]], c, 0.45); };
  // Häuserschlucht am Ziel
  [[-34, -18, 16, 20], [-36, -46, 14, 18], [-33, -100, 17, 30], [-35, -128, 15, 36], [-34, -154, 16, 44], [34, 6, 15, 18], [35, -26, 16, 22], [33, -98, 15, 27], [35, -126, 17, 34], [34, -153, 16, 46]].forEach(([q, z, w, h], i) => tower(x7 + q, z, w, w - 2 + i % 3 * 2, h, i % 2 ? PINK : BLAU));
  const pyramid = (x, z, r, h, c) => { const p = [[x - r, 0, z - r], [x + r, 0, z - r], [x + r, 0, z + r], [x - r, 0, z + r]], t = [x, h, z]; hull([...p, t], { ...D, mat: 'tron', col: LILA, cell: 24 }); for (const q of p) pipe([q, t], c, 0.6); };
  pyramid(62, 4, 27, 40, PINK); pyramid(108, 26, 17, 25, BLAU); pyramid(20, 24, 15, 22, BLAU);
  k.blob(62, 51, 4, 4.6, 4.6, 4.6, { ...N, col: GOLD, cell: 90 }).power = 0; hoop([62, 51, 4], 60, 8, PINK, { w: 0.35 });
  // Zwanzigflächner aus Neonröhren in der langen Kurve
  const g = (1 + Math.sqrt(5)) / 2, ico = [[-1, g, 0], [1, g, 0], [-1, -g, 0], [1, -g, 0], [0, -1, g], [0, 1, g], [0, -1, -g], [0, 1, -g], [g, 0, -1], [g, 0, 1], [-g, 0, -1], [-g, 0, 1]].map((q) => [36 + q[0] * 8, 38 + q[1] * 8, 88 + q[2] * 8]);
  ico.forEach((a, i) => ico.forEach((b, j) => { if (j > i && len(sub(a, b)) < 16.5) pipe([a, b], (i + j) % 3 ? BLAU : PINK, (i + j) % 3 ? 0.4 : 0.34); }));
  const palm = (x, z, h, c) => {
    const a0 = k.rnd(6.28), at = (t) => [x + Math.cos(a0) * h * 0.12 * t * t, 0.4 + h * t, z + Math.sin(a0) * h * 0.12 * t * t], c1 = at(1);
    pipe([at(0), at(0.4), at(0.75), at(1)], LILA, 0.4);
    range(8, (i) => { const a = a0 + i / 8 * 6.2832, l = h * k.rnd(0.36, 0.46), e = [Math.cos(a), Math.sin(a)], P = (q, y, w) => [c1[0] + e[0] * l * q - e[1] * w, c1[1] + y * h, c1[2] + e[1] * l * q + e[0] * w]; hull([P(0, 0, 0), P(0.5, 0.07, l * 0.13), P(0.5, 0.07, -l * 0.13), P(0.45, 0.11, 0), P(1, -0.12, 0)], { ...N, col: c, cell: 90 }).power = 0; });
  };
  for (let i = 0; i < 8; i++) for (const q of [-1, 1]) palm(x7 + q * 17.5, -2 - i * 21, k.rnd(9, 12), i % 2 ? BLAU : 0x2dffb0);

  // ------------------------------------------------------------------ Zonen. Jeder Checkpoint ist ein goldener Reifen, durch den man im Stehen und im Flug passt
  const check = (i, L, deg, r, low, o = {}) => {
    const at = lane(...L(0, o.s ?? 0, 5), deg), R2 = o.ring ?? 8.6;
    hoop(at(0), deg, R2, GOLD, { n: 14, w: 0.5 }); pipe([at(0, 0, R2), at(0, 0, R2 + 34)], GOLD, 0.24);
    board(`CHECKPOINT ${i}`, at(-0.4, 0, R2 - 0.2), deg, 8.4, 1.3, GOLD);
    return zone('check', ...L(0), r, deg, { h: 12, gate: false, low, ...o.zone });
  };
  const course = {
    start: zone('start', ...L0(0), 4.5, 0, { low: H0 - 15.5, gate: false }),
    checkpoints: [
      check(1, L1, 0, 7, D1 - 18.5), check(2, L2, -90, 7, D3 - 6), check(3, L3, 90, 14, D3 - 6.4, { s: -2, ring: 10, zone: { h: 15 } }), check(4, L4, -90, 7, 11),
      check(5, L5, 180, 7, D5 - 8), check(6, L6, 90, 7, D6 - 10), check(7, L7, 0, 7, 0),
    ],
    finish: zone('finish', ...F(0), 13, 0, { h: 14, gate: false }),
  };
  spawn(...L0(-2), X0, 0);
  // Gitterplatten leuchten nur schwach und beleuchten deshalb nichts. Das spart zwei Drittel der Rechenzeit fürs Licht, den Schein auf den Rampen machen die Lampen aus bank()
  for (const b of [...k.solids, ...k.decor]) if (b.mat !== 'neon' && !b.mats) b.power ??= 0;
  return {
    id: 'neonwelle', name: 'Neonwelle', mode: 'parkour', course, solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns,
    killY: -8, min: [-126, -1, -164], max: [181, 90, 159], sun: [0, 0.261, -1],
    light: { sun: [2.4, 1.2, 0.9], zenith: [0.25, 0.12, 0.5], horizon: [0.9, 0.35, 0.55] }, far: 'none', water: null, low: -2, menu: { at: [T[0], 44, T[1]], r: 78, up: 22 },
    // Neon brummt dort, wo man steht oder dicht vorbeikommt, der Turm lüftet
    sounds: [{ name: 'amb.neon', at: [bx, by, bz] }, { name: 'amb.neon', at: Q1(24, 9.3, 7) }, { name: 'amb.neon', at: spiralAt(50, 2, 6) }, { name: 'amb.fan', at: [T[0], 52, T[1]] }, { name: 'amb.neon', at: L5(17, -0.9, 8.4) }, { name: 'amb.motor', at: [36, 38, 88] }, { name: 'amb.neon', at: F(-0.6, 0, 16) }],
    env: {
      far, movers: traffic, sky: { top: [0.035, 0.012, 0.17], horizon: [1.0, 0.24, 0.42], curve: 0.34, stars: 0.8, glowAmount: 0, moon: [1.59, 0.96, 0.21], disc: { dir: [0, 0.16, -1], size: 13, top: [1.6, 1.1, 0.15], bottom: [1.5, 0.15, 0.55], stripes: true } },
      ground: { y: 0, color: [0.03, 0.008, 0.10], grid: { size: 10, color: [0.55, 0.12, 1.15], width: 0.11 } }, clouds: { count: 6, color: [0.8, 0.4, 0.7] }, fog: { near: 160, far: 900 }, particles: { count: 700, color: [1, 0.7, 0.9], fall: 0.5, box: 26 },
    },
    probe: { L0, L1, L2, L3, L4, L5, L6, L7, F, T, RI, HS, ZE, Z4, ZC, ZL, ZW, SX, XE, CX, H1, D5, h22, y3, z3, h5, h7, h8, line1, line7 },
  };
}

const P = buildMap().probe, on = (cx, cz, a, r, y, q = 5) => [cx + Math.sin(a * RAD) * r, y, cz + Math.cos(a * RAD) * r, q];
const v = (L, u, s, h, r = 4) => [...L(u, s, h), r], pt = (line, i, up, r) => [line[i][0], line[i][1] + up, line[i][2], r];
const slalom = range(Math.floor((P.line7.length - 2) / 4), (i) => (i ? pt(P.line7, 3 + i * 4, 3, 7) : pt(P.line7, 3, 6, 10)));
export const run = [
  { name: 'Rinne', via: [4, 8, 12, 16, 20].map((i) => pt(P.line1, i, 1.5, 6)) },
  { name: 'Zickzack', via: [v(P.L1, 24, 0, 0, 10), v(P.L1, 58, 0, -4, 7), ...[260, 245, 230, 215, 200, 187].map((w) => on(P.CX, P.ZC, w, 37.2, P.h22(w) - 4.4, 4)), [-60, P.y3(-60) + 4.5, P.z3(-60) + 3.5, 5], [-26, P.y3(-26) + 5, P.z3(-26) + 3.5, 5]] },
  { name: 'Spirale rein', via: [15, 40, 65, 90, 115, 140].map((a) => on(...P.T, a, P.RI(a) + 0.5, P.HS(a) - 5, 4.5)) },
  { name: 'Spirale raus', via: [205, 230, 255, 280, 305, 330, 350].map((a) => on(...P.T, a, P.RI(a) + 0.5, P.HS(a) - 5, 4.5)) },
  { name: 'Riesensprung', via: [v(P.L4, 32, 0, 0, 14), [126, P.h5(32) + 3, P.Z4, 9], on(P.SX, P.ZL, 140, 33, P.h5(66) + 3, 6), on(P.SX, P.ZL, 100, 33, P.h5(90) + 3, 6)] },
  { name: 'Wände', via: [v(P.L5, 30, 2.4, 2, 5), v(P.L5, 62, -2.4, 2, 5), v(P.L5, 99, 0.6, 3.2, 2.6), ...[60, 20].map((w) => on(P.XE - 30, P.ZW, w, 30, P.D5 + 2.6, 6))],
    pro: { via: [v(P.L5, 28, 3, 4, 3.2), v(P.L5, 60, -3, 4, 3.2), v(P.L5, 94, 3, 4, 3.2), ...[60, 20].map((w) => on(P.XE - 30, P.ZW, w, 30, P.D5 + 2.6, 6))] } },
  { name: 'Slalom', via: [...slalom, pt(P.line7, P.line7.length - 1, 1, 3)], pro: { via: slalom } },
  { name: 'Finale', via: [v(P.L7, 24, 0, 0, 10), v(P.L7, 58, 0, -6, 7), v(P.L7, 82, 0, -15, 5), v(P.L7, 120, 0, -21, 5), v(P.L7, 149, 0, -19, 5)] },
];
export const routes = [];
export const ghostName = 'Neon-Nico';
