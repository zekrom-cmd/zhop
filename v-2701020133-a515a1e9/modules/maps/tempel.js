// „Tempelschlucht“: Eine Wüstenschlucht mit Sonnentempel, Fluss und einem Ausgrabungslager, das etwas zu optimistisch geplant wurde.
// Der Fluss kommt aus einem riesigen Wasserhahn. Den hat vor 3000 Jahren jemand nicht zugedreht.
//
// x nach Osten, z nach Süden, Schluchtboden y = 0, Wasser y = -1, Felsbänder y = 9, Tempelspitze y = 12.
// Runde (Speed-Linie): Tempelspitze -> Osthang hinunter -> um die Kurve übers Wasser -> Wandlauf an der Südwand -> Felsnase und Rampe ->
// Aquädukt nach Norden -> Surfen auf dem Obelisken -> Haken an der Sonnenscheibe -> Tempelspitze.
// Außenrunde oben: Nordband -> Wandlauf über den Krater -> Ostband -> Steinkopf -> Hängebrücke -> Südband -> Aquädukt.
import { createMapKit, MOVE, ringsAt } from './kit.js';

export function buildMap() {
  const k = createMapKit(5);
  const { B, R, X, O, beam, hull, ramp, put, text, clip, skywall, spawn, blob, rock, pad, arrows, ring, rnd } = k;

  const P = {
    sand: 0xcf9d5c, camp: 0xbd8748, bank: 0xc08f52, bed: 0x2b8fa3, grass: 0x5a963b, pave: 0xcdb585, hall: 0xb79a66, tomb: 0xb09464, cave: 0x6b4350, violet: 0x8d5f93, path: 0xb98a4e,
    rock: 0xb9572f, rock2: 0xc2692f, rock3: 0xd08c4a, rock4: 0xa3472a,
    stone: 0xd8c08e, stone2: 0xcbb07b, stone3: 0xe2cda0, dark: 0x2c2a2e, black: 0x17171b, turq: 0x24a598, turq2: 0x1b7d80, red: 0xb83a2a, gold: 0xf0ae1c, navy: 0x1f3d63, bone: 0xe6dcc2,
    wood: 0xa9713d, wood2: 0x7d5231, rope: 0xcdb27a, leaf: 0x3f8f3a, leaf2: 0x5aa83f, white: 0xe6dfcb, steel: 0x8b98a1, yellow: MOVE.slide, orange: MOVE.hop, pink: 0xdf5f8f, blue: 0x2f74b5, digger: 0xe39a1a, water: 0x8fd6e4,
  };
  const paint = (col, o) => ({ mat: 'plain', col, cell: 2.2, ...o }), deco = (col, o) => ({ decor: true, mat: 'plain', col, cell: 3, ...o });
  const ruin = (col = P.stone, o) => ({ mat: 'ruin', col, cell: 2.2, ...o }), rocky = (col = P.rock, o) => ({ mat: 'strata', col, cell: 2.5, ...o });
  const TAU = Math.PI * 2, rad = Math.PI / 180;

  /* ================================================================ Helfer */
  // Flächen eines Körpers nicht zeichnen, wenn unseen(Normale, Ecken) zutrifft. Die Kollision bleibt
  const bare = (b, unseen) => { const keep = b.faces.map((f, i) => !unseen(b.normals[i], f.map((j) => b.verts[j]))), only = (l) => l.filter((_, i) => keep[i]); if (keep.every(Boolean)) return b; if (b.mats) b.mats = only(b.mats); b.faces = only(b.faces); b.normals = only(b.normals); return b; };
  // Prisma über einem konvexen Grundriss [[x, z], ...], oben auf Wunsch ein anderer Grundriss mit gleich vielen Ecken
  const prism = (poly, y0, y1, o, top = poly) => hull([...poly.map(([x, z]) => [x, y0, z]), ...top.map(([x, z]) => [x, y1, z])], o);
  // Dünne Haut auf einer Fläche y = f(x, z), nur Optik
  const skin = (poly, f, o, h = 0.02, whole = false) => { const n = poly.length, F = [poly.map((_, i) => i), poly.map((_, i) => n + i)]; for (let i = 0; i < n; i++) F.push([i, (i + 1) % n, n + (i + 1) % n, n + i]); return bare(put([...poly.map(([x, z]) => [x, f(x, z) - 0.05, z]), ...poly.map(([x, z]) => [x, f(x, z) + h, z])], F, { decor: true, thin: true, mat: 'plain', cell: 3, ...o }), (m) => !whole && m[1] < (h > 0.1 ? -0.1 : 0.3)); };
  // Deckflächen eines Körpers in eigener Farbe: Sie werden durch einen Belag auf genau gleicher Höhe ersetzt
  const topped = (b, o) => { const tops = b.faces.filter((_, i) => b.normals[i][1] > 0.99).map((f) => f.map((j) => b.verts[j])); bare(b, (n) => n[1] > 0.99); for (const q of tops) skin(q.map(([x, , z]) => [x, z]), () => q[0][1], { mat: 'sand', cell: 3, ...o }, 0); };
  // Bunte Decke unter einem Felsdach mit Unterkante y. Darüber eine Platte aus einer Zelle, die nur Schatten wirft: Ohne sie blitzt oben an der Wand die Sonne durch. lip: Kante zum Lichtschacht, z-Richtung. ew, ee: so weit greift die Schattenplatte im Westen und Osten über, an freien Kanten 0
  let nth = 0; const ceiling = (x0, z0, x1, z1, y, o, lip = 0, ew = 0.03, ee = 0.03) => { const h = y - 0.03 - nth++ % 3 * 0.012; o = { ...o, thin: true }; bare(B(x0, y - 0.14, z0, x1, y, z1, o), (n) => n[1] > 0.9 || n[2] * lip > 0.9); bare(B(x0 - ew, h, z0, x1 + ee, h + 0.01, z1, { ...o, cell: 400 }), (n) => n[1] > -0.9); if (lip) bare(B(x0 + 0.06, y - 0.14, lip < 0 ? z0 : z1 - 0.1, x1 - 0.06, y, lip < 0 ? z0 + 0.1 : z1, o), (n) => n[2] * lip < 0.9); };
  const roofed = (b) => bare(b, (n) => n[1] < -0.9); // Dach ohne Unterseite, weil eine Decke davor hängt
  const disc = (x, y, z, r, n, o, h = 0.02) => skin(Array.from({ length: n }, (_, i) => [x + Math.cos((i + 0.5) / n * TAU) * r, z + Math.sin((i + 0.5) / n * TAU) * r]), () => y, o, h);
  // Goldene Sterne an einer Decke, von unten zu sehen
  const stars = (x0, z0, x1, z1, y, n) => { for (let i = 0; i < n; i++) { const x = rnd(x0, x1), z = rnd(z0, z1), r = rnd(0.12, 0.3), a = rnd(TAU); for (const e of [0, Math.PI / 2]) bare(skin([[1, 0], [0, 0.28], [-1, 0], [0, -0.28]].map(([u, v]) => [x + (u * Math.cos(a + e) - v * Math.sin(a + e)) * r, z + (u * Math.sin(a + e) + v * Math.cos(a + e)) * r]), () => y, { col: 0xffcf4a }, 0.2, true), (m) => m[1] > -0.5); } };
  // Unregelmäßiger Fleck auf einer Fläche: Sandverwehung, dunklere Erde
  const patch = (x, y, z, r, col, sx = 1) => { const a = rnd(TAU); return skin(Array.from({ length: 8 }, (_, i) => { const e = r * rnd(0.72, 1.05); return [x + Math.cos(a + i / 8 * TAU) * e * sx, z + Math.sin(a + i / 8 * TAU) * e]; }), () => y, { mat: 'sand', col, foot: 'sand', cell: 9 }, 0.014); };
  // Spitze Pyramide mit drei Seiten: Grasbüschel, Zähne, Strahlen. Die Grundfläche steckt meist in etwas drin, sonst base = true
  const spike = (a, r, tip, o, n = 3, base = false) => { const d = tip.map((v, i) => v - a[i]), l = Math.hypot(...d), w = Math.abs(d[1]) > l * 0.9 ? [1, 0, 0] : [0, 1, 0], c = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]], u0 = c(d, w), ul = Math.hypot(...u0), u = u0.map((v) => v / ul), v0 = c(d, u).map((v) => v / l); return bare(hull([...Array.from({ length: n }, (_, i) => { const e = (i + 0.25) / n * TAU; return a.map((v, j) => v + (u[j] * Math.cos(e) + v0[j] * Math.sin(e)) * r); }), tip], o), base ? () => false : (m) => m[0] * d[0] + m[1] * d[1] + m[2] * d[2] < -0.9 * l); };
  // Linienzug um d nach links versetzen (in Laufrichtung gesehen), Ecken auf Gehrung
  const shift = (pts, d) => pts.map((p, i) => {
    const nor = (u, v) => { const l = Math.hypot(v[0] - u[0], v[1] - u[1]); return [(v[1] - u[1]) / l, -(v[0] - u[0]) / l]; };
    const a = i ? nor(pts[i - 1], p) : nor(p, pts[1]), b = i < pts.length - 1 ? nor(p, pts[i + 1]) : a, m = [a[0] + b[0], a[1] + b[1]], q = 2 * d / (m[0] ** 2 + m[1] ** 2);
    return [p[0] + m[0] * q, p[1] + m[1] * q];
  });
  // Vielecke schneiden: P ohne Q, beide konvex, Ergebnis wieder lauter konvexe Stücke
  const half = (Q, a, b, s) => { const side = (p) => s * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0])), out = []; Q.forEach((p, i) => { const q = Q[(i + 1) % Q.length], u = side(p), v = side(q); if (u >= -1e-9) out.push(p); if ((u > 1e-9 && v < -1e-9) || (u < -1e-9 && v > 1e-9)) { const t = u / (u - v); out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]); } }); return out; };
  const area = (Q) => Q.reduce((s, p, i) => { const q = Q[(i + 1) % Q.length]; return s + (p[0] * q[1] - q[0] * p[1]) / 2; }, 0);
  const minus = (A, Q) => { // probiert alle Reihenfolgen der Schnitte und nimmt die mit den wenigsten Stücken
    const q = area(Q) > 0 ? Q : [...Q].reverse(); let best = null;
    for (let r = 0; r < q.length; r++) { const out = []; let rest = A; for (let i = 0; i < q.length && rest.length > 2; i++) { const a = q[(i + r) % q.length], b = q[(i + r + 1) % q.length], o = half(rest, a, b, -1); if (o.length > 2 && Math.abs(area(o)) > 0.01) out.push(o); rest = half(rest, a, b, 1); } if (rest.length < 3 || Math.abs(area(rest)) <= 0.01) return [A]; if (!best || out.length < best.length) best = out; }
    return best;
  };
  // Zwei Vielecke mit gemeinsamer Kante zu einem konvexen vereinen, sonst null
  const join = (A, Q) => {
    const P = area(A) > 0 ? A : [...A].reverse(), U = area(Q) > 0 ? Q : [...Q].reverse(), eq = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-4;
    for (let i = 0; i < P.length; i++) for (let j = 0; j < U.length; j++) if (eq(P[i], U[(j + 1) % U.length]) && eq(P[(i + 1) % P.length], U[j])) {
      const all = [...P.slice(i + 1), ...P.slice(0, i + 1), ...Array.from({ length: U.length - 2 }, (_, n) => U[(j + 2 + n) % U.length])], turn = (n) => { const a = all[(n + all.length - 1) % all.length], b = all[n], c = all[(n + 1) % all.length]; return ((b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1])); };
      return all.every((_, n) => turn(n) > -1e-5) ? all.filter((_, n) => turn(n) > 1e-5) : null;
    }
    return null;
  };
  const box2 = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
  // Boden: spätere Flächen schneiden frühere aus, am Ende schneidet der Fluss alle aus
  let floors = [];
  const FLOOR = {
    sand: { mat: 'sand', col: P.sand, foot: 'sand', cell: 2.8 }, camp: { mat: 'sand', col: P.camp, foot: 'sand', cell: 2.8 }, grass: { mat: 'grass', col: P.grass, foot: 'sand', cell: 2.4 },
    pave: ruin(P.pave, { cell: 2.2 }), hall: ruin(P.hall), tomb: ruin(P.tomb), cave: { mat: 'rock', col: P.cave, cell: 1.9 }, crater: { mat: 'sand', col: 0xc47a48, foot: 'sand', cell: 2 }, rubble: { mat: 'sand', col: 0xc7a56c, foot: 'sand', cell: 1.2 },
    dig: { mat: 'sand', col: 0xa8743c, foot: 'sand', cell: 2.4, y: -0.4 }, pit: { mat: 'sand', col: 0x92602f, foot: 'sand', cell: 2.2, y: -0.8 },
  };
  const lay = (poly, key) => { floors = floors.flatMap(([p, m]) => minus(p, poly).map((q) => [q, m])); if (key) floors.push([poly, key]); };
  // Eigenes Koordinatensystem für ein Ding: p(u, h, v, Breite, Höhe, Tiefe, Optik), h ist die Unterkante
  const thing = (x, y, z, deg = 0) => {
    const a = deg * rad, c = Math.cos(a), s = Math.sin(a), at = (u, v) => [x + u * c + v * s, z - u * s + v * c];
    const p = (u, h, v, su, sh, sv, o) => { const [X1, Z1] = at(u, v); return o.decor && sh > 1.2 && su < 0.2 && sv < 0.2 ? O(X1, y + h, Z1, 0.058, 0.058, sh, 5, o) : R(X1, y + h, Z1, su, sh, sv, deg, o); }; // hohe Deko-Pfosten sind dünne Stangen
    p.pt = (u, h, v) => { const [X1, Z1] = at(u, v); return [X1, y + h, Z1]; };
    p.beam = (a1, b1, w, h, o) => beam(p.pt(...a1), p.pt(...b1), w, h, o); p.hull = (pts, o) => hull(pts.map((q) => p.pt(...q)), o); p.deg = deg; return p;
  };
  // Wand mit Öffnungen. axis 'x': läuft entlang x, steht auf z = p..p+t. holes: [[von, bis, unten, oben], ...]
  const wall = (axis, p, t, a, b, y0, y1, holes, o) => {
    const box = (u0, u1, v0, v1) => u1 - u0 > 0.01 && v1 - v0 > 0.01 && (axis === 'x' ? B(u0, v0, p, u1, v1, p + t, o) : B(p, v0, u0, p + t, v1, u1, o));
    let at = a;
    for (const [h0, h1, lo, hi] of [...holes].sort((m, n) => m[0] - n[0])) { box(at, h0, y0, y1); box(h0, h1, y0, lo); box(h0, h1, hi, y1); at = h1; }
    box(at, b, y0, y1);
  };
  // Felswand entlang eines Linienzugs, der Fels liegt links davon (im Uhrzeigersinn um die Schlucht). back = ['z' | 'x', Rückseite]
  // lean = so weit weicht sie auf 18,5 m Höhe zurück. Alle Stücke haben dieselbe Neigung, sonst klaffen zwischen ihnen feine Ritzen
  // bands: Gesteinsschichten [von, bis, Vorsprung, Farbe], nur Optik
  const cliff = (line, y0, tops, back, { col = P.rock, lean = 0.5, bands = () => [], cell = 3 } = {}) => {
    const far = (p) => (back[0] === 'z' ? [p[0], back[1]] : [back[1], p[1]]), up = (y) => lean * (y - y0) / 18.5, q = (a, i) => [a[i], a[i + 1], far(line[i + 1]), far(line[i])];
    for (let i = 0; i + 1 < line.length; i++) {
      const y1 = Array.isArray(tops) ? tops[i] : tops;
      prism(q(line, i), y0, y1, rocky(col, { cell }), q(shift(line, up(y1)), i)); if (y1 > 12) { const w = shift(line, lean + 1.6); skin([w[i], w[i + 1], far(line[i + 1]), far(line[i])], () => y1, { mat: 'sand', col: 0xc89658, cell: 6 }); }
      for (const [a, b, d, c] of bands(i)) { if (a > y1 - 0.4) continue; const e = Math.min(b, y1 - 0.12), S = (v) => shift(line, v), n = (o) => [S(0.6 + lean)[i], S(0.6 + lean)[i + 1], o[i + 1], o[i]]; prism(n(S(up(a) - d)), a, e, deco(c, { mat: 'strata', cell: 5 }), n(S(up(e) - d * 0.55))); }
    }
  };
  const bands9 = [[1.6, 2.9, 0.22, P.rock2], [4.6, 5.3, 0.3, P.rock3], [6.9, 8.6, 0.18, P.rock4]], upper = [[10.2, 11, 0.32, P.rock3], [12.4, 13.6, 0.24, P.rock2]], bands15 = [...bands9, ...upper];

  /* --- Kleinkram, der oft vorkommt */
  // Bodenhöhe bei (x, z): 0, an der Böschung und im Flussbett tiefer. Der Fluss trägt seine Körper unten ein
  const river = [], ground = (x, z) => river.reduce((h, b) => {
    let top = 0, low = -9; const Q = b.planes; if (x < b.min[0] || x > b.max[0] || z < b.min[2] || z > b.max[2]) return h;
    for (let i = 0; i < Q.length; i += 4) { const e = Q[i + 3] - Q[i] * x - Q[i + 2] * z, n = Q[i + 1]; if (n > 1e-6) top = Math.min(top, e / n); else if (n < -1e-6) low = Math.max(low, e / n); else if (e < -1e-6) return h; }
    return top > low ? Math.max(h === 0 ? -9 : h, top) : h;
  }, 0);
  // Seil: dreikantig und ohne Endflächen, mehr sieht man davon nicht
  const rope = (a, b, w = 0.07, col = P.rope) => {
    const d = b.map((v, i) => v - a[i]), l = Math.hypot(...d), h = Math.hypot(d[0], d[2]), s = h > 1e-3 ? [-d[2] / h, 0, d[0] / h] : [1, 0, 0], u = [(d[1] * s[2] - d[2] * s[1]) / l, (d[2] * s[0] - d[0] * s[2]) / l, (d[0] * s[1] - d[1] * s[0]) / l];
    const q = (p, i) => { const e = (i / 3 + 0.25) * TAU; return p.map((v, j) => v + (s[j] * Math.cos(e) + u[j] * Math.sin(e)) * w * 0.62); };
    return bare(put([q(a, 0), q(a, 1), q(a, 2), q(b, 0), q(b, 1), q(b, 2)], [[0, 1, 2], [3, 4, 5], [0, 1, 4, 3], [1, 2, 5, 4], [2, 0, 3, 5]], { decor: true, thin: true, mat: 'plain', col, cell: 40 }), (m) => Math.abs(m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) > 0.7 * l);
  };
  // Wandbild: flache Vielecke [u, y] auf einer Wand von a nach b [x, z], gezeichnet wird nur die Vorderseite. Der Betrachter steht rechts der Laufrichtung a -> b, u läuft für ihn von links nach rechts
  const mural = (a, b, off = 0) => {
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l], n = [-d[1], d[0]], at = (u, y, h) => [a[0] + d[0] * u + n[0] * h, y, a[1] + d[1] * u + n[1] * h]; let lift = 0;
    const f = (poly, col, h = 0.03, o) => { const t = off + h + lift++ % 4 * 0.005; return bare(hull([...poly.map(([u, y]) => at(u, y, t)), ...poly.map(([u, y]) => at(u, y, t - 0.06))], deco(col, { thin: true, cell: 4, ...o })), (m) => m[0] * n[0] + m[2] * n[1] < 0.9); };
    f.line = (w, col, h, ...pts) => { for (let i = 0; i + 1 < pts.length; i++) { const [p, q] = [pts[i], pts[i + 1]], k = w / 2 / Math.hypot(q[0] - p[0], q[1] - p[1]), e = [-(q[1] - p[1]) * k, (q[0] - p[0]) * k]; f([[p[0] + e[0], p[1] + e[1]], [q[0] + e[0], q[1] + e[1]], [q[0] - e[0], q[1] - e[1]], [p[0] - e[0], p[1] - e[1]]], col, h); } };
    f.dot = (u, y, r, col, h, k = 10, ry = r) => f(Array.from({ length: k }, (_, i) => [u + Math.cos(i / k * TAU) * r, y + Math.sin(i / k * TAU) * ry]), col, h);
    f.text = (t, u, y, w, h, ink) => { const p = at(u, y, off + 0.07); text(t, p[0], p[1], p[2], Math.atan2(n[0], n[1]) / rad, w, h, ink); };
    f.core = (u0, y0, u1, y1, h, back = -0.1) => bare(hull([[u0, y0], [u1, y0], [u1, y1], [u0, y1]].flatMap(([u, y]) => [at(u, y, h), at(u, y, back)]), paint(P.gold, { cell: 9 })), (m) => m[0] * n[0] + m[2] * n[1] > -0.9);
    f.plate = (u0, y0, u1, y1, col, o) => { hull([[u0, y0], [u1, y0], [u1, y1], [u0, y1]].flatMap(([u, y]) => [at(u, y, off), at(u, y, -0.1)]), deco(col, { cell: 2.4, thin: true, ...o })); for (const [p, q] of [[[u0, y0], [u1, y0]], [[u0, y1], [u1, y1]], [[u0, y0], [u0, y1]], [[u1, y0], [u1, y1]]]) f.line(0.16, P.gold, 0.02, p, q); };
    return f;
  };
  const rabbit = (f, u, v, s = 1, m = 1, deg = 0) => {
    const c = Math.cos(deg * rad), e = Math.sin(deg * rad), W = P.white, at = ([a, b]) => [u + m * s * (a * c - b * e), v + s * (a * e + b * c)], g = (pts, col, h) => f(pts.map(at), col, h), oval = (a, b, ra, rb, n, col, h) => g(Array.from({ length: n }, (_, i) => [a + Math.cos(i / n * TAU) * ra, b + Math.sin(i / n * TAU) * rb]), col, h), leg = (w, ...pts) => f.line(w * s, W, 0.03, ...pts.map(at));
    oval(-0.2, 0, 0.68, 0.44, 10, W, 0.03); oval(0.58, 0.42, 0.33, 0.33, 9, W, 0.06); g([[0.42, 0.62], [0.62, 0.68], [0.2, 1.62], [0.02, 1.5]], W); g([[0.6, 0.68], [0.78, 0.62], [0.6, 1.66], [0.42, 1.64]], W); oval(-0.92, 0.14, 0.17, 0.17, 7, P.gold, 0.05); oval(0.68, 0.48, 0.07, 0.07, 6, P.black, 0.09); leg(0.17, [0.2, -0.25], [0.78, -0.5]); leg(0.2, [-0.55, -0.25], [-1, -0.62], [-1.35, -0.56]);
  };
  // Drei Winkel an der Rückwand eines Kamins: hier geht es nach oben. zs = Tiefe der Wand links und rechts, tilt = wie weit sie je Meter zurückweicht
  const upward = (x0, x1, z0, z1, tilt) => { for (const y of [2.2, 3.7, 5.2]) { const f = mural([x0, z0 + tilt * y], [x1, z1 + tilt * y]), u = Math.abs(x1 - x0) / 2; f.line(0.3, P.white, 0.03, [u - 0.75, y], [u, y + 0.65], [u + 0.75, y]); } };
  const light = (x, y, z, col = 0xffa64a, power = 6, reach = 10) => k.lamps.push({ x, y, z, col, power, reach });
  const flame = (x, y, z, s = 1) => { spike([x, y + 0.1 * s, z], 0.17 * s, [x + 0.04 * s, y + 0.85 * s, z], deco(0xb05a00, { thin: true, mat: 'neon' }), 5); bare(O(x, y, z, 0.2 * s, 0.1 * s, 0.34 * s, 5, deco(0xd0a000, { thin: true, mat: 'neon' })), (m) => m[1] > 0.9); };
  // Fackel an der Wand, (nx, nz) zeigt in den Raum
  const torch = (x, y, z, nx, nz, power = 6, reach = 10) => { beam([x, y - 0.5, z], [x + nx * 0.32, y, z + nz * 0.32], 0.12, 0.12, deco(P.wood2)); flame(x + nx * 0.32, y, z + nz * 0.32, 0.9); light(x + nx * 0.6, y + 0.4, z + nz * 0.6, 0xffd8a4, power, reach); };
  const bowl = (x, y, z, s = 1, o = {}) => { O(x, y, z, 0.3 * s, 0.2 * s, 0.6 * s, 6, deco(P.stone2)); O(x, y + 0.6 * s, z, 0.25 * s, 0.6 * s, 0.35 * s, 8, deco(P.gold)); flame(x, y + 0.9 * s, z, 1.7 * s); if (o.light) light(x, y + 1.6 * s, z, 0xffa64a, o.light, 11); };
  // Schild auf Pfosten. yaw wie bei text(): 0 = lesbar von Süden
  const sign = (x, z, yaw, w, h, lines, { y = 0, up = 1.15, col = P.wood, ink = '#fff3d6', post = true, both = post } = {}) => {
    const p = thing(x, y, z, yaw), n = lines.length; p(0, up, 0, w, h, 0.09, paint(col, { foot: 'wood', ...(col === P.wood && { mat: 'wood' }) })); // Brett fest: Was den Gegner verdeckt, hält auch Schüsse auf
    if (post) for (const u of [-w / 2 - 0.08, w / 2 + 0.08]) { const [a, , b] = p.pt(u, 0, 0); rope([a, (y < 1 ? Math.min(y, ground(a, b)) : y) - 0.3, b], p.pt(u, up + h + 0.12, 0), 0.105, P.wood2); } // neben dem Brett, sonst stecken die Ecken fest und werden schwarz
    lines.forEach((t, i) => { for (const s of both ? [1, -1] : [1]) { const [X1, Y1, Z1] = p.pt(0, up + h - (i + 0.5) * h / n, 0.05 * s); text(t, X1, Y1, Z1, yaw + (s > 0 ? 0 : 180), w * 0.92, h / n * 0.84, ink); } });
  };
  const crate = (x, y, z, s, deg = 0, col = P.wood, o = {}) => { R(x, y, z, s, s, s, deg, { mat: 'wood', col, foot: 'wood', cell: 2, ...o }); const p = thing(x, y, z, deg); for (const h of [0.08, 0.78]) p(0, h * s, 0, s + 0.06, 0.14 * s, s + 0.06, deco(P.wood2)); };
  const pot = (x, y, z, s, col = P.rock2) => { O(x, y, z, 0.24 * s, 0.42 * s, 0.5 * s, 6, deco(col)); O(x, y + 0.5 * s, z, 0.42 * s, 0.2 * s, 0.32 * s, 6, deco(col)); O(x, y + 0.82 * s, z, 0.28 * s, 0.3 * s, 0.1 * s, 6, deco(P.turq)); };
  const barrel = (x, y, z, col = P.blue, o = {}) => O(x, y, z, 0.42, 0.42, 1.1, 8, paint(col, { foot: 'metal', cell: 3, ...o }));
  const tuft = (x, y, z, s = 1, col = P.leaf2) => { if (y < 1) y += ground(x, z); for (const [a, b] of [[-0.22, 0.05], [0.16, -0.18], [0.1, 0.24]]) spike([x + a * s * 0.5, y, z + b * s * 0.5], 0.1 * s, [x + a * s * 1.6, y + rnd(0.45, 0.8) * s, z + b * s * 1.6], deco(col, { thin: true })); };
  const cactus = (x, y, z, s = 1) => { const o = { mat: 'plain', col: 0x3f8a4a, cell: 3, foot: 'wood' }; O(x, y - 0.1, z, 0.34 * s, 0.3 * s, 2.6 * s, 6, o); const a = rnd(TAU), c = Math.cos(a), e = Math.sin(a), d = { ...o, decor: true }; for (const [m, h, t] of [[1, 1.1, 0.9], [-1, 0.8, 0.7]]) { beam([x + c * 0.2 * m * s, y + h * s, z + e * 0.2 * m * s], [x + c * 0.85 * m * s, y + h * s, z + e * 0.85 * m * s], 0.32 * s, 0.32 * s, { ...d, cell: 0.33 * s }); beam([x + c * 0.8 * m * s, y + (h - 0.12) * s, z + e * 0.8 * m * s], [x + c * 0.8 * m * s, y + (h + t) * s, z + e * 0.8 * m * s], 0.32 * s, 0.32 * s, y < 5 ? o : d); } for (const [u, v] of [[0.12, 0], [-0.06, 0.1], [-0.06, -0.1]]) spike([x, y + 2.46 * s, z], 0.1 * s, [x + u * 2.2 * s, y + 2.8 * s, z + v * 2.2 * s], deco(P.pink)); };
  // Palme: Stamm fest, acht spitze, geknickte Wedel, zwei Kokosnüsse
  const palm = (x, y, z, h) => {
    const a0 = rnd(TAU), at = (t) => [x + Math.cos(a0) * 0.13 * h * t * t, y + h * t, z + Math.sin(a0) * 0.13 * h * t * t], c = at(1); beam(at(0), at(0.55), 0.46, 0.46, { mat: 'bark', col: 0xa07a4c, foot: 'wood', cell: 2.4 }); beam(at(0.53), at(0.94), 0.36, 0.36, { mat: 'bark', col: 0xa07a4c, foot: 'wood', cell: 2.4 });
    for (let i = 0; i < 8; i++) { const a = a0 + (i + rnd(-0.2, 0.2)) / 8 * TAU, l = h * rnd(0.36, 0.46), u = Math.cos(a), v = Math.sin(a), q = (d, dy, s) => [c[0] + u * d * l - v * s, c[1] + dy * h, c[2] + v * d * l + u * s]; hull([q(0, 0.01, 0), q(0.5, 0.045, 0.42), q(0.5, 0.045, -0.42), q(0.48, 0.085, 0), q(1, -0.13 - rnd(0.05), 0)], deco(i % 2 ? 0x4f9d46 : 0x63b152, { thin: true })); }
    hull([...Array.from({ length: 8 }, (_, i) => { const a = a0 + (i + 0.5) / 8 * TAU, r = h * 0.27; return [c[0] + Math.cos(a) * r, c[1] - 0.012 * h, c[2] + Math.sin(a) * r]; }), [c[0], c[1] + 0.06 * h, c[2]], [c[0], c[1] - 0.05 * h, c[2]]], { mat: 'grass', col: 0x4f9d46, foot: 'grass', cell: 2.4 }); // feste Mitte der Krone
    for (const s of [0.5, 2.8]) pebble(c[0] + Math.cos(a0 + s) * 0.3, c[1] - 0.25, c[2] + Math.sin(a0 + s) * 0.3, 0.2, 0.24, 0.2, P.wood2);
  };
  const bush = (x, y, z, r, h, col = P.leaf, o = {}) => blob(x, y + h * 0.4, z, r, h * 0.6, r, deco(col, { mat: 'grass', ...o }));
  // Kiesel: vier Flächen reichen
  const pebble = (x, y, z, rx, ry, rz, col) => { const a = rnd(TAU), c = Math.cos(a), e = Math.sin(a), q = (u, h, v) => [x + (u * c - v * e) * rx, y + h * ry, z + (u * e + v * c) * rz]; return bare(hull([q(-1, -0.3, 0.4), q(0.9, -0.3, 0.7), q(1, -0.3, -0.6), q(-0.7, -0.3, -1), q(0.35, 1.3, 0.1), q(-0.4, 1, -0.2)], deco(col, { thin: true })), (m) => m[1] < -0.9); };
  const stones = (x, z, r, n, y = 0, col = 0xa85a30) => { for (let i = 0; i < n; i++) { const a = rnd(TAU), d = r * Math.sqrt(rnd(1)), s = rnd(0.18, 0.5), g = y ? 0 : ground(x + Math.cos(a) * d, z + Math.sin(a) * d); pebble(x + Math.cos(a) * d, y + s * 0.1 + (g < -0.02 ? g - 0.1 : 0), z + Math.sin(a) * d, s, s * 0.8, s * rnd(0.7, 1.2), i % 3 ? col : 0xb58a58); } };
  // Ranken, die über eine Kante hängen. axis = Richtung der Wand, out = Richtung in die Luft
  const vines = (axis, from, to, at, y, out, n, len = 2.6) => { for (let i = 0; i < n; i++) { const u = from + (to - from) * (i + rnd(0.2, 0.8)) / n, l = len * rnd(0.45, 1), w = rnd(0.3, 0.6), q = at.call ? at(u) : at, d = q + out * rnd(0.07, 0.16); axis === 'x' ? B(u - w / 2, y - l, Math.min(q, d), u + w / 2, y + 0.06, Math.max(q, d), deco(i % 2 ? P.leaf : P.leaf2, { mat: 'grass', thin: true })) : B(Math.min(q, d), y - l, u - w / 2, Math.max(q, d), y + 0.06, u + w / 2, deco(i % 2 ? P.leaf : P.leaf2, { mat: 'grass', thin: true })); } };
  // Wimpelkette zwischen zwei Punkten
  const bunting = (a, b, n, sag = 1.2, cols = [P.red, P.gold, P.turq, P.white, P.pink]) => {
    const at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t], l = Math.hypot(b[0] - a[0], b[2] - a[2]), d = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
    for (let i = 0; i < 6; i++) rope(at(i / 6), at((i + 1) / 6), 0.05);
    for (let i = 0; i < n; i++) { const p = at((i + 0.5) / n), w = 0.34; put([[p[0] - d[0] * w, p[1], p[2] - d[1] * w], [p[0] + d[0] * w, p[1], p[2] + d[1] * w], [p[0], p[1] - 0.8, p[2]], [p[0] - d[1] * 0.03, p[1] - 0.1, p[2] + d[0] * 0.03]], [[0, 1, 2], [0, 1, 3], [1, 2, 3], [0, 2, 3]], deco(cols[i % cols.length], { thin: true })); }
  };
  // Kristallgruppe: leuchtet
  const crystals = (x, y, z, s, col, n = 4, solid = false) => { for (let i = 0; i < n; i++) { const a = i / n * TAU + rnd(-0.4, 0.4), t = i ? rnd(0.35, 0.7) : 0.12, h = (i ? rnd(0.55, 0.9) : 1.5) * s, r = (i ? 0.16 : 0.26) * s, b = [x + Math.cos(a) * t * s * 0.5, y - 0.1, z + Math.sin(a) * t * s * 0.5], e = [b[0] + Math.cos(a) * t * h * 0.5, y + h, b[2] + Math.sin(a) * t * h * 0.5], m = b.map((v, j) => v + (e[j] - v) * 0.72); hull([...Array.from({ length: 4 }, (_, j) => a + j / 4 * TAU).flatMap((q) => [[b[0] + Math.cos(q) * r * 0.8, b[1], b[2] + Math.sin(q) * r * 0.8], [m[0] + Math.cos(q) * r, m[1], m[2] + Math.sin(q) * r]]), e], { mat: 'neon', col, cell: 4, foot: 'glass', ...(solid && !i ? {} : { decor: true, thin: true }) }); } };
  // Offenes Zeltdach oder geschlossenes Zelt: First entlang u, Neigung unter 45 Grad, man kann drüberlaufen
  const tent = (x, z, deg, l, w, h, col, y = 0) => {
    const p = thing(x, y, z, deg); p.hull([[-l / 2, 0, -w / 2], [l / 2, 0, -w / 2], [-l / 2, 0, w / 2], [l / 2, 0, w / 2], [-l / 2, h, 0], [l / 2, h, 0]], { mat: 'stripes', col, foot: 'wood', cell: 2.4, dir: deg });
    for (const s of [-1, 1]) { p.hull([[s * (l / 2 + 0.03), 0, -w * 0.16], [s * (l / 2 + 0.03), 0, w * 0.16], [s * (l / 2 + 0.03), h * 0.72, 0], [s * l / 2, 0, 0]], deco(P.black, { thin: true })); rope(p.pt(s * (l / 2 + 0.06), 0, 0), p.pt(s * (l / 2 + 0.06), h + 0.3, 0), 0.08, P.wood2); rope(p.pt(s * (l / 2 + 0.06), h + 0.1, 0), p.pt(s * (l / 2 + 1.3), 0, 0), 0.05); }
  };
  // Biertisch mit Bänken
  const table = (x, z, deg, y = 0) => { const p = thing(x, y, z, deg), o = { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }; p(0, 0.74, 0, 2.6, 0.08, 0.95, o); for (const u of [-1, 1]) { p(u, 0, 0, 0.08, 0.74, 0.7, deco(P.wood2)); } for (const s of [-1, 1]) { p(0, 0.42, s * 0.9, 2.6, 0.07, 0.3, deco(P.wood, { mat: 'wood' })); for (const u of [-1, 1]) p(u, 0, s * 0.9, 0.07, 0.42, 0.24, deco(P.wood2)); } };
  // Liegestuhl aus Stoff
  const lounger = (x, y, z, deg, col) => { const p = thing(x, y, z, deg); p.beam([0, 0.42, 0.6], [0, 0.3, -0.35], 0.72, 0.06, deco(col, { mat: 'stripes', cell: 4 })); p.beam([0, 0.28, -0.3], [0, 0.92, -0.95], 0.72, 0.06, deco(col, { mat: 'stripes', cell: 4 })); for (const u of [-0.4, 0.4]) { rope(p.pt(u, 0, 0.5), p.pt(u, 0.97, -1), 0.06, P.wood2); rope(p.pt(u, 0, -0.75), p.pt(u, 0.45, 0.65), 0.06, P.wood2); } };
  const parasol = (x, y, z, r, h, col) => k.parasol(x, y, z, r, h, col, { decor: true, cell: 4 });

  /* ================================================================ Boden */
  lay(box2(-54, -40, 54, 40), 'sand');
  lay(box2(-54, -30, -35, 14), 'camp');
  lay([[13.5, -13], [18, -8.4], [31, -8.4], [31, -29.6], [13.5, -29.6]], 'grass'); lay(box2(41, -30, 54, -9.4), 'grass');
  lay([[-15, 9], [15, 9], [15, 15], [9, 18.4], [-9, 18.4], [-15, 15]], 'pave');
  lay([[-28.4, -17.8], [-17.6, -17.8], [-16.4, -8.4], [-28, -8.2]], 'dig'); lay([[-27.1, -16.5], [-18.9, -16.5], [-17.9, -9.7], [-26.8, -9.5]], 'pit');
  lay(box2(-34.4, -39, 42, -29.6), 'cave'); lay(box2(18.5, -39, 29.5, -29.6), 'crater'); lay(box2(-17, 28.4, 12, 39), 'tomb'); lay(box2(-12.7, -15.5, 12.7, 9.5), 'hall'); lay([[-12.7, -15.5], [-7.6, -15.5], [-12.7, -10.7]], 'rubble');

  /* ================================================================ Fluss */
  const bed = -2.05, run = 3.25, mid = [[36, -31.5], [36, -20], [36.5, -6], [36.5, 5], [33, 13.5], [25.5, 19.5], [15, 22.4], [4, 23.4], [-10, 23.4], [-21, 21.6], [-32, 20], [-43, 20.4], [-52, 21.98]];
  const bl = shift(mid, 2.5), br = shift(mid, -2.5); br[0] = [29.4, -31.5]; br[1] = [30, -20]; // links = Osten und Süden, rechts = Westen und Norden, oben am Wasserhahn ein Teich
  const tl = shift(bl, run), tr = shift(br, -run);
  // Stirnseiten zwischen zwei Flussstücken sieht nie jemand, fast von der Kante blitzen sie aber als Haarlinie durch: weglassen
  const inner = (i, p, q) => (n, f) => Math.abs(n[1]) < 0.01 && [i, i + 1].some((j) => j > 0 && j + 1 < mid.length && f.every((v) => [p[j], q[j]].some((c) => Math.hypot(v[0] - c[0], v[2] - c[1]) < 0.002)));
  for (let i = 0; i + 1 < mid.length; i++) {
    lay([tl[i], tl[i + 1], tr[i + 1], tr[i]]);
    river.push(bare(prism([bl[i], bl[i + 1], br[i + 1], br[i]], -4, bed, { mat: 'sand', col: P.bed, foot: 'sand', cell: 3 }), inner(i, bl, br)));
    for (const [t, b] of [[tl, bl], [tr, br]]) river.push(bare(hull([[t[i], 0], [t[i + 1], 0], [b[i], bed], [b[i + 1], bed], [t[i], -4], [t[i + 1], -4], [b[i], -4], [b[i + 1], -4]].map(([p, y]) => [p[0], y, p[1]]), { mat: 'sand', col: P.bank, foot: 'sand', cell: 2.2 }), inner(i, t, b)));
  }
  // Die Wasserhaut aus env.waters ist fast klar, sonst blitzt der Sonnenreflex in ganzen Feldern auf. Die Farbe kommt vom Grund: am Ufer hell, in der Mitte tief, dazu ein Schaumsaum an der Wasserlinie
  { let q = 37; const w = (a, b) => { q = (q * 16807) % 2147483647; return a + (b - a) * q / 2147483647; };
    const film = (l, o) => bare(hull([...l, ...l.map(([x, y, z]) => [x, y - 0.06, z])], deco(0, { thin: true, ...o })), (n) => n[1] < 0.3);
    // Schmale Streifen über den Stößen der Flussstücke, sonst schimmern die Stirnseiten als Haarlinie durch
    const near = (l, i, s) => { const j = i + s, d = Math.hypot(l[j][0] - l[i][0], l[j][1] - l[i][1]); return [0, 1].map((n) => l[i][n] + (l[j][n] - l[i][n]) * 0.06 / d); };
    for (let i = 1; i + 1 < mid.length; i++) for (const [e, f, y0, y1, col] of [[bl, br, bed, bed, P.bed], [tl, bl, 0, bed, P.bank], [tr, br, 0, bed, P.bank]]) {
      const v = y0 === y1 ? 1 : 0.47, m = (s) => { const a = near(e, i, s), b = near(f, i, s); return [[a[0], y0 + 0.012, a[1]], [a[0] + (b[0] - a[0]) * v, y0 + (y1 - y0) * v + 0.012, a[1] + (b[1] - a[1]) * v]]; }, [a, b] = m(-1), [c, d] = m(1);
      film([a, b, d, c], { mat: 'sand', col, cell: y0 === y1 ? 3 : 2.2 });
    }
    for (const [t, b] of [[tl, bl], [tr, br]]) {
      const at = (i, u, d) => { const [x, z] = [0, 1].map((n) => { const a = t[i][n] + (t[i + 1][n] - t[i][n]) * u, c = b[i][n] + (b[i + 1][n] - b[i][n]) * u; return a + (c - a) * d; }); return [x, bed * d + 0.015, z]; }, foam = () => [0.488 - w(0.012, 0.05), 0.488 + w(0.012, 0.05)];
      for (let i = 0, last = foam(); i + 1 < mid.length; i++) {
        for (const [d0, d1, col] of [[0.5, 0.74, 0x7fcabb], [0.74, 1.012, 0x47abb4]]) film([at(i, 0, d0), at(i, 1, d0), at(i, 1, d1), at(i, 0, d1)], { mat: 'sand', col, cell: 3 });
        const n = Math.max(1, Math.round(Math.hypot(t[i + 1][0] - t[i][0], t[i + 1][1] - t[i][1]) / 2.2));
        for (let j = 0; j < n; j++) { const next = foam(), lift = ([x, y, z]) => [x, y + 0.012, z]; film([at(i, j / n, last[0]), at(i, (j + 1) / n, next[0]), at(i, (j + 1) / n, next[1]), at(i, j / n, last[1])].map(lift), { col: 0xeaf7f0, cell: 9 }); last = next; }
      }
    } }

  /* ================================================================ Tempel */
  const TZ = -3, HX = [12.8, 10.9, 9, 7.1, 5.2], HZ = [12.6, 10.7, 8.8, 6.9, 5], T = 2.4, tier = [P.stone2, P.stone, P.stone2, P.stone, P.stone3];
  const cut = [[-7.9, -11], [-7.8, -10.9]]; // eingestürzte Nordwestecke: Schnittpunkte mit Nord- und Westseite
  // Sockel: Kammer 16 x 14 m mit vier Toren
  for (const i of [0, 1]) {
    const x = HX[i], n = TZ - HZ[i], s = TZ + HZ[i], y0 = i * T, y1 = y0 + T, o = ruin(tier[i]);
    B(-x, y0, 4, -2.6, y1, s, o); B(2.6, y0, 4, x, y1, s, o); B(-3.4, y0, n, x, y1, -10, o);
    prism([[-x, -10], [-7.2, -10], [-7.2, n], [cut[i][0], n], [-x, cut[i][1]]], y0, y1, o);
    for (const [a, b] of [[-x, -8], [8, x]]) { B(a, y0, -10, b, y1, -5, o); B(a, y0, -1, b, y1, 4, o); }
  }
  { const o = ruin(P.stone3); B(-2.6, 3.6, 4, 2.6, 4.8, 9.7, o); B(-7.2, 3.5, -13.7, -3.4, 4.8, -10, o); B(-10.9, 3.5, -5, -8, 4.8, -1, o); B(8, 3.5, -5, 10.9, 4.8, -1, o); }
  // Obere drei Stufen mit dem Lichtschacht. Auf 4,8 m führt ein Fenster nach Norden hinaus
  for (const i of [2, 3, 4]) { const x = HX[i], n = TZ - HZ[i], s = TZ + HZ[i], y0 = i * T, y1 = y0 + T, o = ruin(tier[i]);
    // Ganz oben laufen Nord- und Südwand ohne senkrechte Fuge durch, da schwebt man am Haken dicht vorbei
    if (i === 4) { B(-x, y0, n, x, y1, -4.9, o); B(-x, y0, -1.1, x, y1, s, o); for (const m of [-1, 1]) B(m > 0 ? 1.9 : -x, y0, -4.9, m > 0 ? x : -1.9, y1, -1.1, o); }
    else { B(-x, y0, n, -1.9, y1, s, o); B(1.9, y0, n, x, y1, s, o); if (i === 3) B(-1.9, 8.4, n, 1.9, y1, -4.9, o); B(-1.9, y0, -1.1, 1.9, y1, s, o); } }
  for (const m of [-1, 1]) B(m > 0 ? 1.9 : -2.7, 0, -4.9, m > 0 ? 2.7 : -1.9, 4.8, -1.1, ruin(P.stone2));
  // Schutthang an der eingestürzten Ecke
  hull([[-7.8, 4.8, -13.7], [-10.9, 4.8, -10.9], [-12.9, 0, -19.3], [-16, 0, -16.5], [-7.8, -0.4, -13.7], [-10.9, -0.4, -10.9], [-12.9, -0.4, -19.3], [-16, -0.4, -16.5]], { mat: 'sand', col: 0xc7a56c, cell: 1.6 });
  // Zwei goldene Hänge, 26,5 Grad und 27 m lang
  const slope = 12 / (29.27 - 5.2), under = (x) => 11.3 - (x - 5.2) * slope, onSlide = (x) => 12 - (Math.abs(x) - 5.2) * slope;
  for (const m of [-1, 1]) {
    const a = m * 5.2, b = m * 29.27, lo = Math.min(a, b), hi = Math.max(a, b), px = (q) => q.map(([x, y]) => [m * x, y]), o = ruin(P.stone2);
    ramp(lo, -6.3, hi, 0.3, 0, 12, m > 0 ? 'w' : 'e', { thick: 0.7, mat: 'plain', col: P.yellow, foot: 'stone', cell: 1.8 });
    X('z', -6.25, 0.25, px([[5.2, 7.2], [9, 7.2], [9, under(9)], [5.2, 11.3]]), o); X('z', -6.25, 0.25, px([[21.8, -0.2], [28, -0.2], [27.86, 0], [21.8, under(21.8)]]), o);
    for (const [z0, z1] of [[-6.25, -4.6], [-1.4, 0.25]]) X('z', z0, z1, px([[18, 0], [19.2, 0], [19.2, under(19.2)], [18, under(18)]]), o);
    for (const [z0, z1] of [[-6.3, -5.75], [-0.25, 0.3]]) skin([[m * 5.3, z0], [m * 29.1, z0], [m * 29.1, z1], [m * 5.3, z1]], onSlide, { col: P.turq });
    for (const x of [8.5, 12.5, 16.5, 20.5, 24.5]) for (const s of [-1, 1]) skin([[m * x, -3 + s * 1.9], [m * (x + 0.55), -3 + s * 1.9], [m * (x + 1.75), -3], [m * (x + 1.2), -3]], onSlide, { col: P.white });
  }
  // Doppeltreppe im Süden: laufen tust du auf einer glatten Schräge, die Stufen sind nur Optik
  for (const m of [-1, 1]) {
    const x0 = m > 0 ? 2.6 : -5.2, x1 = x0 + 2.6; ramp(x0 + 0.03, 2, x1 - 0.03, 15.3, 0, 12, 'n', { base: -0.3, ...ruin(P.stone) }).treppe = true;
    for (let i = 0; i < 30; i++) { const z = 15.3 - 13.3 * (i + 1) / 30, y = 12 * (i + 1) / 30; B(x0, y - 0.62, z, x1, y - 0.17, z + 0.5, deco(i % 2 ? P.stone3 : P.stone)); }
    for (const x of [x0 - 0.1, x1 - 0.1]) skin([[x, 2.1], [x + 0.2, 2.1], [x + 0.2, 15.2], [x, 15.2]], (_, z) => (15.3 - z) * 12 / 13.3, { col: P.turq }, 0.16);
  }
  // Sonnentor mit Scheibe, steht schräg über dem Lichtschacht
  const gate = thing(0, 12, -3, 45);
  { for (const u of [-3.1, 3.1]) { gate(u, 0, 0, 0.9, 3.4, 0.9, ruin(P.stone3)); for (const h of [0.5, 2.5]) gate(u, h, 0, 1, 0.35, 1, deco(h > 1 ? P.turq : P.red)); }
    gate(0, 3.4, 0, 8, 0.8, 1.2, ruin(P.stone3)); gate(0, 4.12, 0, 1.5, 0.36, 0.84, deco(P.stone2, { mat: 'ruin', cell: 2 })); gate(0, 3.62, 0, 8.1, 0.34, 1.3, deco(P.turq, { mat: 'glyph' }));
    const c = Array.from({ length: 14 }, (_, i) => [Math.cos(i / 14 * TAU) * 2.1, 6.3 + Math.sin(i / 14 * TAU) * 2.1]); hull([...c.map(([u, h]) => gate.pt(u, h, -0.25)), ...c.map(([u, h]) => gate.pt(u, h, 0.25))], paint(P.gold, { foot: 'metal' }));
    for (let i = 0; i < 14; i++) { const a = (i + 0.5) / 14 * TAU; if (Math.sin(a) > -0.9) spike(gate.pt(Math.cos(a) * 2, 6.3 + Math.sin(a) * 2, 0), 0.3, gate.pt(Math.cos(a) * 3.05, 6.3 + Math.sin(a) * 3.05, 0), deco(i % 2 ? MOVE.hook : P.gold)); }
    // Die Sonne grinst, auf beiden Seiten
    for (const v of [-0.29, 0.29]) { for (const u of [-0.7, 0.7]) gate(u, 6.55, v, 0.3, 0.62, 0.1, deco(0x5a2a12, { thin: true })); for (let i = 0; i < 5; i++) { const f = (j) => [Math.sin((j / 5 - 0.5) * 2.1) * 1.25, 6.75 - Math.cos((j / 5 - 0.5) * 2.1) * 1.35, v]; gate.beam(f(i), f(i + 1), 0.1, 0.22, deco(0x5a2a12, { thin: true })); } for (const u of [-1.25, 1.25]) gate(u, 5.95, v, 0.42, 0.3, 0.08, deco(0xe2742c, { thin: true })); } }

  // Türkise und rote Gesimse
  HX.forEach((x, i) => {
    const n = TZ - HZ[i], s = TZ + HZ[i], y = (i + 1) * T - 0.62, q = 0.06, col = i % 2 ? P.red : P.turq, g = (x0, z0, x1, z1) => B(x0, y, z0, x1, y + 0.3, z1, deco(col));
    for (const m of [-1, 1]) {
      const a = m > 0 ? x - 0.1 : -x - q, b = m > 0 ? x + q : -x + 0.1, nz = m < 0 && i < 2 ? cut[i][1] : n - q;
      if (i === 0) { g(a, nz, b, -5); g(a, -1, b, s + q); } else if (i < 3) g(a, nz, b, s + q); else { g(a, n - q, b, -6.3); g(a, 0.3, b, s + q); }
      if (i < 4) g(m > 0 ? 5.25 : -x + 0.1, s - 0.1, m > 0 ? x - 0.1 : -5.25, s + q);
    }
    const w = i < 2 ? cut[i][0] : -x + 0.1; if (i === 0) { g(w, n - q, -7.2, n + 0.1); g(-3.4, n - q, x - 0.1, n + 0.1); } else if (i === 2) { g(w, n - q, -1.95, n + 0.1); g(1.95, n - q, x - 0.1, n + 0.1); } else g(w, n - q, x - 0.1, n + 0.1);
  });
  // Bemalte Friese an der zweiten Stufe, Rahmen um die Tore
  for (const [x0, x1] of [[-10.6, -5.6], [5.6, 10.6]]) B(x0, 2.75, 7.6, x1, 3.85, 7.78, deco(P.turq2, { mat: 'glyph', cell: 2 }));
  for (const [z0, z1] of [[-9.6, -5.5], [-0.5, 7.2]]) { B(10.8, 2.75, z0 - (z0 < -5 ? 3.6 : 0), 10.98, 3.85, z1, deco(P.turq2, { mat: 'glyph', cell: 2 })); B(-10.98, 2.75, z0, -10.8, 3.85, z1, deco(P.turq2, { mat: 'glyph', cell: 2 })); }
  B(-2.9, 2.75, -13.75, 10.5, 3.85, -13.6, deco(P.turq2, { mat: 'glyph', cell: 2 }));
  for (const [x, z, w, d] of [[-12.9, -5.35, 0.24, 0.45], [-12.9, -1.1, 0.24, 0.45], [12.66, -5.35, 0.24, 0.45], [12.66, -1.1, 0.24, 0.45], [-7.6, -15.7, 0.45, 0.24], [-3.45, -15.7, 0.45, 0.24]]) B(x, 0, z, x + w, 2.42, z + d, paint(P.gold));
  B(-2.62, 3.75, 9.62, 2.62, 4.55, 9.78, deco(P.turq2)); text('EINTRITT 3 ZIEGEN', 0, 4.15, 9.8, 0, 4.7, 0.62, '#ffe9a8');

  // Kammer: Pfeiler, Teppich, Fackeln, drei Mumienkisten
  for (const x of [-5.3, 5.3]) for (const z of [-7.7, 1.2]) { B(x - 0.6, 0, z - 0.6, x + 0.6, 4.8, z + 0.6, ruin(P.stone3)); for (const [h, c] of [[0.3, P.turq], [3.6, P.red], [4.1, P.gold]]) B(x - 0.66, h, z - 0.66, x + 0.66, h + 0.34, z + 0.66, deco(c)); }
  for (const m of [-1, 1]) { for (const z of [-7.4, 1.4]) torch(m * 7.95, 2.7, z, -m, 0, 7, 11); torch(m * 3.6, 2.7, 3.95, 0, -1, 5, 9); }
  torch(-1.6, 2.7, -9.95, 0, 1, 7, 11); for (const m of [-1, 1]) torch(m * 2.58, 2.4, 6.9, -m, 0, 6, 9);
  for (const [x0, z0, x1, z1] of [[-7.98, -9.98, -2.7, 3.98], [2.7, -9.98, 7.98, 3.98], [-2.7, -9.98, 2.7, -4.95], [-2.7, -1.05, 2.7, 3.98]]) bare(B(x0, 4.62, z0, x1, 4.72, z1, deco(P.navy)), (n, q) => n[1] > 0.5 || (Math.abs(n[1]) < 0.5 && q.every(([x, , z]) => Math.abs(x) > 7.9 || z < -9.9 || z > 3.9))); for (const m of [-1, 1]) stars(m > 0 ? 3 : -7.6, -9.6, m > 0 ? 7.6 : -3, 3.6, 4.65, 16); // Sternenhimmel an der Decke
  for (const m of [-1, 1]) for (const [z0, z1] of [[-9.9, -8.4], [-6.4, -5.2], [-0.8, 0.4], [2.4, 3.9]]) bare(B(Math.min(m * 7.9, m * 8.02), 0.9, z0, Math.max(m * 7.9, m * 8.02), 3.2, z1, deco(P.turq2, { mat: 'glyph' })), (n) => n[1] < -0.5); for (const m of [-1, 1]) B(Math.min(m * 4.2, m * 7.9), 0.9, 3.9, Math.max(m * 4.2, m * 7.9), 3.2, 4.02, deco(P.red, { mat: 'glyph' }));
  B(-1.1, 0, -0.9, 1.1, 0.018, 14.8, deco(P.red, { thin: true, mat: 'carpet' })); disc(0, 0, -3, 1.75, 14, { col: P.gold }); disc(0, 0.012, -3, 1.2, 14, { col: P.turq }); disc(0, 0.024, -3, 0.65, 10, { col: P.gold });
  // Schacht: grüne Wände mit hellen Sprossen
  for (const m of [-1, 1]) { const g = (y0, y1, z0, z1, d, c) => B(Math.min(m * (1.9 - d), m * 1.96), y0, z0, Math.max(m * (1.9 - d), m * 1.96), y1, z1, deco(c, { cell: 2.4, thin: true })); g(0.3, 11.3, -4.5, -1.5, 0.05, MOVE.shaft); for (let y = 1.4; y < 11; y += 1.9) g(y, y + 0.22, -4.2, -1.8, 0.08, P.white); }
  { const c = [P.turq, P.gold, P.red]; [[1.1, 0], [2.9, 1], [4.7, 0]].forEach(([x, open], i) => { const p = thing(x, 0, -9.55, 0); p.hull([[-0.5, 0, -0.35], [0.5, 0, -0.35], [-0.72, 1.7, -0.35], [0.72, 1.7, -0.35], [-0.4, 2.5, -0.35], [0.4, 2.5, -0.35], [-0.5, 0, 0.1], [0.5, 0, 0.1], [-0.72, 1.7, 0.1], [0.72, 1.7, 0.1], [-0.4, 2.5, 0.1], [0.4, 2.5, 0.1]], paint(open ? P.black : c[i])); // fest, sonst steht man unsichtbar darin und schießt hinaus
      const lid = open ? thing(x + 1.05, 0, -9.3, -52) : p; lid.hull([[-0.42, 0.1, 0.1], [0.42, 0.1, 0.1], [-0.62, 1.7, 0.1], [0.62, 1.7, 0.1], [-0.34, 2.4, 0.1], [0.34, 2.4, 0.1], [-0.3, 0.3, 0.3], [0.3, 0.3, 0.3], [-0.42, 1.65, 0.3], [0.42, 1.65, 0.3], [-0.24, 2.2, 0.3], [0.24, 2.2, 0.3]], paint(open ? c[i] : P.gold));
      if (open) { p(0, 0.1, -0.05, 0.6, 1.3, 0.4, deco(P.bone)); p(0, 1.5, -0.02, 0.5, 0.55, 0.45, deco(P.bone)); p(0, 1.72, 0.2, 0.44, 0.13, 0.06, deco(P.black)); p.beam([0.3, 1.2, 0.1], [0.62, 1.75, 0.35], 0.16, 0.16, deco(P.bone)); } else { p(0, 1.66, 0.32, 0.5, 0.5, 0.1, deco(P.stone3)); for (const u of [-0.12, 0.12]) p(u, 1.88, 0.38, 0.1, 0.1, 0.03, deco(P.black)); } });
    text('BIN GLEICH DA', 2.9, 3.1, -9.99, 0, 3, 0.42, '#ffe9a8'); }

  // Tempelspitze: Reste einer Brüstung als Deckung, Feuerschalen
  B(-4.9, 12, -7.95, -2.4, 13.15, -7.25, ruin(P.stone2)); B(2.8, 12, -7.95, 4.3, 12.9, -7.25, ruin(P.stone2)); R(3.7, 12, 0.6, 1, 0.85, 1, 24, ruin(P.stone)); R(-3.6, 12, 0.7, 1.3, 1.15, 0.8, -15, ruin(P.stone2));
  bowl(-2.1, 12, 1.5, 0.7); bowl(2.1, 12, 1.5, 0.7); for (const [x, z] of [[-10.1, 7], [10.1, 7], [10.1, -13]]) bowl(x, 4.8, z, 1);
  // Wächterkatzen am Treppenfuß, eine mit Sonnenbrille
  for (const m of [-1, 1]) {
    const p = thing(m * 8.1, 0, 12.4, 0), o = ruin(P.stone3); p(0, 0, 0, 1.9, 0.75, 3.2, ruin(P.stone2)); p(0, 0.38, 0, 1.96, 0.2, 3.26, deco(P.turq));
    p.hull([[-0.7, 0.75, -1.4], [0.7, 0.75, -1.4], [-0.62, 0.75, 1], [0.62, 0.75, 1], [-0.5, 1.75, -1.25], [0.5, 1.75, -1.25], [-0.45, 2.35, 0.75], [0.45, 2.35, 0.75]], o);
    for (const u of [-0.4, 0.4]) { p(u, 0.75, 1.1, 0.36, 0.3, 0.9, deco(P.stone3)); spike(p.pt(u * 0.8, 3.1, 0.6), 0.24, p.pt(u, 3.75, 0.55), deco(P.stone3), 4); p(u * 0.62, 2.68, 1.1, 0.2, 0.2, 0.06, deco(P.black)); }
    p(0, 2.2, 0.65, 1.05, 0.95, 0.9, o); p(0, 2.1, 0.62, 1.12, 0.2, 0.98, deco(P.gold)); p(0, 2.42, 1.14, 0.36, 0.22, 0.14, deco(P.pink)); p.beam([0.55, 0.9, -1.4], [0.95, 1.9, -1.75], 0.18, 0.18, deco(P.stone3));
    if (m < 0) { p(0, 2.86, 1.13, 1.1, 0.07, 0.08, deco(P.black)); for (const u of [-0.27, 0.27]) p(u, 2.62, 1.14, 0.42, 0.28, 0.1, deco(P.black)); }
  }
  // Grünzeug und Schutt auf den Stufen
  for (const [x, y, z, r, h, c] of [[9.9, 4.8, -9.6, 0.9, 1.1, P.pink], [-9.9, 4.8, 3.6, 0.8, 0.9, P.pink], [11.9, 2.4, 6.8, 0.7, 0.9, P.leaf2], [-8.1, 7.2, 4.4, 0.7, 0.8, P.leaf], [6.4, 9.6, -9, 0.6, 0.7, P.pink], [-11.9, 2.4, 1.4, 0.7, 0.8, P.leaf]]) { bush(x, y, z, r, h, c); bush(x + 0.7, y, z + 0.5, r * 0.6, h * 0.6, P.leaf); }
  vines('x', -2.4, 9.5, -13.7, 4.75, -1, 7, 2.4); vines('x', 2.4, 8.5, -11.8, 7.15, -1, 5, 2.6); vines('z', -9.8, 2, -9, 7.15, -1, 6, 2.6); vines('z', 1.5, 7, 12.8, 2.35, 1, 4, 1.7);
  for (const [x, y, z, s, d] of [[-13.3, 0, -13.2, 1.5, 20], [-10.6, 0, -18.4, 1.1, 40], [-17.3, 0, -15, 0.9, 65]]) R(x, y - 0.1, z, s * 1.3, s, s, d, ruin(P.stone2));
  for (const [x, y, z, s] of [[-12.2, 1.6, -15.6, 0.7], [-13.6, 0.9, -16.3, 0.5], [-11.2, 2.7, -14.9, 0.55], [-14.8, 0, -18.2, 0.5], [-9.9, 3.4, -14, 0.6], [-14.3, 0, -19.4, 0.45], [-16.6, 0, -17.8, 0.5]]) R(x, y, z, s * 1.4, s, s, rnd(90), deco(rnd(1) < 0.5 ? P.stone2 : P.stone, { mat: 'ruin' }));
  sign(-17.5, -19.6, 25, 2.5, 1, ['TAGE OHNE EINSTURZ:', '0'], { col: P.white, ink: '#b2301f' }); sign(-12.9, 10.5, -20, 3, 1, ['BITTE NICHT BUNNYHOPPEN,', 'STATIK!'], { col: P.gold, ink: '#3a1d10' });
  // Vorplatz: Sonnenmosaik und Slipanlage: Die Planken liegen auf der Böschung, so läuft man auch hier einfach aus dem Fluss
  disc(0, 0, 16.2, 1.25, 14, { col: P.turq }); disc(0, 0.012, 16.2, 0.85, 12, { col: P.gold }); hull([-1.3, 1.3].flatMap((x) => [[x, 0.06, 17.3], [x, 0.06, 17.62], [x, -2.06, 20.98], [x, -0.4, 17.3], [x, -2.4, 20.6]]), { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 }); for (let i = 0; i < 6; i++) { const z = 17.95 + i * 0.52, y = 0.06 - (z - 17.62) * 0.631; beam([-1.15, y, z], [1.15, y, z], 0.1, 0.09, deco(P.wood2, { thin: true })); }
  for (const x of [-1.42, 1.42]) { for (const [z, y] of [[17.5, -0.3], [19.4, -1.3], [21.2, -2.2]]) O(x, y, z, 0.058, 0.058, 1.25, 5, deco(P.wood2, { thin: true })); rope([x, 0.9, 17.5], [x, -0.1, 19.4], 0.05); rope([x, -0.1, 19.4], [x, -1, 21.2], 0.05); } sign(6.55, 18.3, -90, 1.9, 0.75, ['FLITSCHEN', 'ERLAUBT'], { up: 0.6, col: P.blue });
  B(-1.25, 0.7, 21.44, -0.5, 0.9, 21.56, deco(P.red)); rope([-1.25, 0.75, 21.5], [-1.25, 0.75, 19.6]); rope([1.25, 0.75, 21.5], [1.25, 0.75, 19.6]);

  /* ================================================================ Nordwand: Felsband, Kristallhöhle und Krater */
  const front = [[-34.4, -29.4], [-24, -29], [-12, -29.2], [2, -29.2], [11.5, -29], [16.5, -29], [23, -28.4], [31, -29.4], [41, -29.4], [47, -29], [54, -29]], roof = rocky(P.rock3);
  const seg = (i, z) => [front[i], front[i + 1], [front[i + 1][0], z], [front[i][0], z]], on = (x) => { const i = front.findIndex((p, j) => j < front.length - 1 && x <= front[j + 1][0]), [a, b] = [front[i], front[i + 1]]; return a[1] + (b[1] - a[1]) * (x - a[0]) / (b[0] - a[0]); };
  const part = (x0, x1, z) => [[x0, on(x0)], [x1, on(x1)], [x1, z], [x0, z]];
  for (const i of [0, 4]) prism(seg(i, -39), 6, 9, roof); for (const q of [seg(1, -39), seg(3, -39), seg(7, -39), part(16.5, 18.5, -39), part(29.5, 31, -39)]) roofed(prism(q, 6, 9, roof));
  const rock3 = deco(P.rock3, { mat: 'strata' }); ceiling(29.5, -39, 31, -30.65, 6, rock3, 0, 0); ceiling(31, -39, 41, -29.4, 6, rock3);
  for (const q of [[-12, 6, -39, -3.8, 9, -29.2], [0, 6, -39, 2, 9, -29.2], [-3.8, 6, -34.6, 0, 9, -29.2]]) roofed(B(...q, roof));
  prism(part(-28.6, -24, -30.7), -0.5, 6, rocky()); for (const i of [1, 2, 3]) prism(seg(i, -30.7), -0.5, 6, rocky());
  B(-34.4, -0.5, -39, -33.2, 6, -30.7, rocky()); prism([front[0], [-33.2, -29.35], [-33.2, -30.7], [-34.4, -30.7]], -0.5, 6, rocky());
  prism(part(16.5, 20.2, -30.7), -0.5, 6, rocky()); prism(part(20.2, 23, -30.7), -0.5, 2.4, rocky(P.rock2), [[20.3, -29.1], [22.4, -28.9], [22.2, -30.3], [20.3, -30.6]]); prism(part(28, 31, -30.7), -2.6, 6, rocky());
  for (const i of [8, 9]) prism(seg(i, -39), -2.5, 9, rocky(P.rock2));
  // Walljump-Kamin in der Höhle, hinten schließt die Felswand
  for (const m of [-1, 1]) B(m > 0 ? 0 : -4.7, -0.3, -39, m > 0 ? 0.9 : -3.8, 6, -34.6, rocky(P.violet, { cell: 2.4 }));
  for (const m of [-1, 1]) { const x = m > 0 ? 0 : -3.8; B(Math.min(x, x - m * 0.06), 0.4, -37.3, Math.max(x, x - m * 0.06), 8.6, -35, deco(MOVE.shaft, { thin: true })); }
  upward(-3.8, 0, -38.3, -38.48, -0.0257); light(-1.9, 3.6, -36, 0xe6fff4, 9, 12); light(-1.9, 3.8, -32.2, 0xc9b6ff, 6, 9);
  // Felsnasen in der Höhle, damit niemand 60 m weit schießen kann
  for (const [x, z, r, sz] of [[-23.5, -36.35, 2.5, 0.92], [-13, -31.8, 2.6, 1.15], [9, -36.8, 2.4, 1.35]]) rock(x, -0.3, z, r, 6.22, { n: 7, top: 0.8, sz, ...rocky(P.violet, { cell: 1.8 }) });
  // Krater: Felsblöcke als Riesentreppe zurück aufs Band
  rock(20.9, -0.4, -36.4, 1.9, 2.7, { n: 6, top: 0.86, mat: 'strata', col: P.rock3 }); rock(24, -0.4, -36.6, 1.95, 4.9, { n: 6, top: 0.86, mat: 'strata', col: P.rock2 }); rock(27.3, -0.4, -36.5, 2, 7.2, { n: 6, top: 0.86, mat: 'strata', col: P.rock3 }); B(18.6, -0.3, -39, 29.4, 2.2, -37.1, rocky(P.rock2, { cell: 1.5 }));

  /* ================================================================ Südwand: Felsband, Grabkammer, Felsnase mit Rampe */
  B(-17, -2.5, 27.5, 12, 9, 28.7, rocky(P.rock2)); // glatte Wand für den Wandlauf
  for (const q of [[-2.4, 4.6, 28.7, 12, 9, 39], [-11, 4.6, 28.7, -6, 9, 39], [-6, 4.6, 28.7, -2.4, 9, 34.4]]) roofed(B(...q, roof));
  B(11, -0.5, 31.3, 12, 4.6, 39, rocky(P.rock2)); B(11, 3.5, 28.7, 12, 4.6, 31.3, rocky(P.rock2));
  B(-17, -0.5, 31.9, -11, 9, 39, rocky(P.rock3)); roofed(B(-17, 6, 28.7, -11, 9, 31.9, roof)); ceiling(-17, 28.7, -11, 31.9, 6, rock3, 0, 0); ramp(-17, 28.7, -11.4, 31.9, 0, 2.2, 'w', { base: -0.4, ...ruin(P.tomb) });
  for (const m of [-1, 1]) { B(m > 0 ? -2.4 : -6.8, 0, 34.4, m > 0 ? -1.6 : -6, 4.6, 39, ruin(P.tomb)); const x = m > 0 ? -2.4 : -6; B(Math.min(x, x - m * 0.06), 0.4, 34.9, Math.max(x, x - m * 0.06), 8.6, 37.4, deco(MOVE.shaft, { thin: true })); }
  upward(-2.4, -6, 38.35, 38.505, 0.0257); light(-4.2, 3.2, 36.2, 0xfff6e0, 9, 12);
  B(-24.5, -2.5, 25.4, -17, 2.2, 32, rocky(P.rock3)); B(-36, -0.5, 32, -17, 9, 39, rocky(P.rock3)); { const f = (x) => 2.2 + (-24.5 - x) * 6.8 / 11.5, slope = (m) => m[1] > 0.5 && m[1] < 0.99; bare(ramp(-36, 27, -24.5, 32, 2.2, 9, 'w', { base: -2.5, ...rocky(P.rock3) }), slope); skin(box2(-36, 27, -24.5, 32), f, { mat: 'sand', col: 0xd8a35c, cell: 2.4 }, 0);
    for (let i = 0; i < 6; i++) { const x = -25 - i * 1.85, w = i % 2 ? 0.25 : -0.2; skin([[x, 28.2 + w], [x - 1.3, 28.3 + w], [x - 1.25, 30.6 + w], [x + 0.05, 30.7 + w]], f, { mat: 'ruin', col: i % 2 ? P.stone2 : P.stone, cell: 3 }, 0.03); } }
  B(-54, -2.5, 26.5, -36, 9, 39, rocky(P.rock3));
  cliff([[44, 31], [34, 31.4], [24, 30.8], [12, 31]], -0.5, 9, ['z', 39], { col: P.rock3, lean: 0, bands: () => bands9 });
  prism([[44, 31], [45.6, 27], [53.6, 26.4], [53.6, 39], [44, 39]], -0.5, 9, rocky(P.rock3));

  /* ================================================================ Ostwand: Felsband und Steinkopf */
  cliff([[47, -29], [46.3, -22], [47, -14.4]], -2.5, 9, ['x', 54], { col: P.rock3, lean: 0, bands: () => bands9 });
  { const o = { mat: 'plain', col: 0xc9b083, cell: 1.8 }, d = 0xb59a6c;
    B(44, -2.5, -8.4, 46, 9, -5.8, o); B(44, -2.5, -0.2, 46, 9, 2.4, o); B(44, 4.5, -5.8, 46, 6.1, -0.2, o); B(44, 7.6, -5.8, 46, 9, -0.2, o); B(44, 6.1, -3.7, 46, 7.6, -2.3, o);
    B(46, -0.5, -8.4, 47.2, 9, -7.2, o); B(46, -0.5, 1.2, 47.2, 9, 2.4, o); B(47.2, 3.6, -8.4, 53.2, 9, -7.2, o); B(47.2, 3.6, 1.2, 53.2, 9, 2.4, o);
    B(46, 4.6, -7.2, 47.8, 5.2, 1.2, o); B(43.6, 9, -9, 47.8, 9.6, 3, o); B(47.8, 9, -9, 53.2, 9.6, -6.4, o); B(47.8, 9, 0.4, 53.2, 9.6, 3, o);
    // Gesicht: Nase, Lippen, Zähne, Zunge, müde Lider, Stirnband, Ohrringe
    hull([[44.1, 7.4, -3.5], [44.1, 7.4, -2.5], [44.1, 4.9, -4.1], [44.1, 4.9, -1.9], [42.5, 5, -3.6], [42.5, 5, -2.4], [43.5, 7.1, -3.2], [43.5, 7.1, -2.8]], deco(o.col));
    hull([[44.1, 4.35, -6.3], [44.1, 4.35, 0.3], [43.4, 4.55, -5.6], [43.4, 4.55, -0.4], [44.1, 5.05, -5.6], [44.1, 5.05, -0.4], [43.6, 4.95, -4.4], [43.6, 4.95, -1.6]], deco(0xb8523a)); for (const [a, b] of [[-6.45, -5.75], [-0.25, 0.45]]) B(43.62, -0.3, a, 44.1, 4.6, b, paint(0xb8523a));
    for (const [z, h] of [[-4.9, 0.75], [-3.75, 0.95], [-2.7, 0.6], [-1.5, 0.95]]) B(43.75, 4.45 - h, z - 0.42, 44.2, 4.5, z + 0.42, deco(P.white, { thin: true }));
    // Die Zunge liegt flach im Mund, knickt an der Uferkante und hängt bis ins Wasser
    const zu = (x) => 0.12 - Math.max(0, 42.25 - x) * 0.631, zo = { mat: 'plain', col: 0xd0524a, foot: 'sand', cell: 1.8 };
    hull([[42.25, 0.12, -5.5], [42.25, 0.12, -0.5], [47.4, 0.12, -5.4], [47.4, 0.12, -0.6], [42.25, -0.6, -5.5], [42.25, -0.6, -0.5], [47.4, -0.5, -5.4], [47.4, -0.5, -0.6]], zo);
    hull([42.25, 40.5, 39.9, 39.5].flatMap((x, i) => [0, -0.6].flatMap((t) => [[x, zu(x) + t, -3 - [2.5, 2.1, 1.5, 0.7][i]], [x, zu(x) + t, -3 + [2.5, 2.1, 1.5, 0.7][i]]])), zo);
    for (const [u, v] of [[40, 42.25], [42.25, 47.2]]) skin([[u, -3.12], [v, -3.12], [v, -2.88], [u, -2.88]], zu, { col: 0xa83a38 }, 0.03);
    for (const [z0, z1] of [[-5.76, -3.74], [-2.26, -0.24]]) { hull([[43.66, 7.05, z0], [43.66, 7.05, z1], [43.96, 7.57, z0], [43.96, 7.57, z1], [44.3, 7.05, z0], [44.3, 7.05, z1], [44.2, 7.57, z0], [44.2, 7.57, z1]], deco(P.turq)); B(43.8, 5.95, z0, 44.05, 6.14, z1, deco(d)); }
    for (const [a, b] of [[[44, 8.05, -6.2], [44, 8.35, -3.5]], [[44, 8.35, -2.5], [44, 8.05, 0.2]]]) beam([43.85, a[1], a[2]], [43.85, b[1], b[2]], 0.34, 0.26, deco(0x6b4a2a));
    for (const [x0, z0, x1, z1] of [[43.4, -9.22, 43.62, 3.22], [43.62, -9.22, 52, -9], [43.62, 3, 52, 3.22]]) { B(x0, 9.02, z0, x1, 9.5, z1, deco(P.gold)); } for (let i = 0; i < 6; i++) B(43.32, 9.08, -8.4 + i * 2, 43.5, 9.44, -7.4 + i * 2, deco(i % 2 ? P.red : P.turq));
    for (const [x0, y0, z0, x1, y1, z1] of [[46.02, 0, -7.26, 47.25, 4.6, -7.14], [46.02, 0, 1.14, 47.25, 4.6, 1.26], [45.96, 0, -7.2, 46.06, 4.6, -5.79], [45.96, 0, -0.21, 46.06, 4.6, 1.2], [47.26, 3.64, -7.26, 52.6, 9, -7.14], [47.26, 3.64, 1.14, 52.6, 9, 1.26], [46, 4.52, -7.12, 47.78, 4.62, 1.12]]) B(x0, y0, z0, x1, y1, z1, deco(0xc2605c)); blob(47.2, 3.55, -3, 0.42, 0.62, 0.42, deco(0xd0524a)); blob(47.2, 4.25, -3, 0.24, 0.5, 0.24, deco(0xd0524a));
    // Hinter den Augen: Steuerpult und ein sehr kleines Hirn
    B(46, 5.5, -3.62, 46.14, 7.5, -2.38, deco(0x31424d)); text('HIRN: PAUSE', 46.16, 7.05, -3, 90, 1.12, 0.4, '#ffe9a8'); [P.red, P.gold, P.turq].forEach((c, i) => { const z = -3.36 + i * 0.36; rope([46.1, 6.15, z], [46.42, 6.35 - i * 0.2, z], 0.06, P.steel); B(46.36, 6.28 - i * 0.2, z - 0.09, 46.54, 6.46 - i * 0.2, z + 0.09, deco(c)); B(46.1, 5.68, z - 0.1, 46.2, 5.88, z + 0.1, deco([0xd02010, 0x20b040, 0xe0a000][i], { mat: 'neon', thin: true })); });
    O(46.7, 5.2, 0.6, 0.34, 0.26, 0.75, 6, deco(P.stone2)); for (const v of [-0.17, 0.17]) blob(46.7, 6.16, 0.6 + v, 0.33, 0.28, 0.24, deco(0xe58a9c));
    for (const z of [-8.75, 2.75]) { ring(45, 2.5, z, 0.85, 'z', { n: 8, w: 0.24, col: P.gold }); B(44.8, 3.2, z - 0.4, 45.2, 3.9, z + 0.4, deco(P.gold)); }
    for (const z of [-7.1, 1.1]) X('x', 43.92, 44.05, Array.from({ length: 9 }, (_, i) => [z + Math.cos(i / 9 * TAU) * 0.72, 5.1 + Math.sin(i / 9 * TAU) * 0.72]), deco(0xd98a72));
    for (const [x, z, r, h] of [[44.6, -7.6, 0.9, 1], [44.5, -4.6, 0.8, 0.9], [44.7, 0.9, 0.9, 1], [50.6, -8, 1.1, 1], [51.2, 1.8, 0.9, 0.9]]) bush(x, 9.55, z, r, h, P.leaf2); for (let i = 0; i < 9; i++) tuft(44.2, 9.6, -8.2 + i * 1.3, 1.3, i % 2 ? P.leaf : P.leaf2);
  }

  /* ================================================================ Rand der Schlucht */
  cliff([[-54, -38], [-44, -38.5], [-34, -38], [-22, -38.7], [-9, -38], [4, -38.6], [17, -38], [30, -38.7], [41, -38], [54, -38.6]], -2.5, [15, 16.5, 14.6, 16, 17, 15, 16.4, 15.4, 17], ['z', -47], { bands: (i) => (i < 2 ? bands15 : upper) });
  cliff([[52, -38.7], [52.7, -27], [52, -15], [52.6, -9], [52, 2], [52.8, 14], [52, 27], [52.5, 38]], -2.5, [16.5, 15, 16, 17, 15.4, 14.6, 16.6], ['x', 61], { bands: (i) => (i < 2 || i > 5 ? upper : bands15) });
  cliff([[54, 38], [44, 38.6], [30, 38], [17, 38.7], [4, 38], [-10, 38.6], [-24, 38], [-38, 38.7], [-54, 38]], -2.5, [16, 15, 16.6, 15.2, 14.6, 16, 17, 15.4], ['z', 47], { bands: () => upper });
  cliff([[-52.4, 38.7], [-52, 26], [-52, 12], [-52, -29], [-52.6, -38.7]], -2.5, [16.4, 15, 16, 15.4], ['x', -61], { bands: (i) => (i ? bands15 : upper) });
  skywall(-55, 13, -41, 55, 46, -38); skywall(-55, 13, 38, 55, 46, 41); skywall(-55, 13, -38, -52, 46, 38); skywall(52, 13, -38, 55, 46, 38);

  /* ================================================================ Aquädukt */
  const aq = thing(-42, 0, 26.5, -15.42);
  for (const [a, b] of [[0, 16.6], [23, 29.6], [36, 45.2]]) {
    const m = -(a + b) / 2, l = b - a; aq(0, 8.2, m, 4.2, 0.79, l, ruin(P.stone2)); aq(0, 8.52, m, 4.34, 0.26, l - 0.1, deco(P.turq)); for (const u of [-1.85, 1.85]) aq(u, 8.99, m, 0.5, 0.66, l, ruin(P.stone));
    aq(0, 9, m, 1.5, 0.02, l - 0.3, deco(0x3fa9bd, { thin: true }));
    for (const e of [a ? -a - 0.1 : 0, -b + 0.1]) if (e) { for (const [u, w, h] of [[-1.5, 0.9, 0.5], [0.3, 1.2, 0.8], [1.6, 0.8, 0.4]]) aq(u, 8.3 - h, e + (e === -b + 0.1 ? -0.25 : 0.25), w, h + 0.4, 0.7, deco(P.stone, { mat: 'ruin' })); const north = e === -b + 0.1, low = b === 16.6 ? 3.15 : 0, v = e + (north ? -0.2 : 0.2), q = aq.pt(-0.68, 0, v); for (const [u, r] of [[-0.05, 0.1], [0.07, 0.05]]) aq(-0.68 + u, low, v, r, 9.03 - low, 0.06, deco(P.water, { thin: true, mat: 'ice', cell: 9 })); if (!low) disc(q[0], 0.03, q[2], 0.85, 9, { col: 0x3fa9bd }); }
  }
  for (const s of [6.6, 14.8, 25.6, 36.9, 44]) { const lo = s < 13 ? -2.4 : -0.2; aq(0, lo, -s, 2.8, 8.2 - lo, 1.8, ruin(P.stone2)); aq(0, s < 13 ? -0.6 : 0, -s, 3.2, 0.7, 2.2, s < 13 ? ruin(P.stone, { mat: 'plain' }) : deco(P.stone)); for (const e of [-1, 1]) aq.hull([[-1.3, 6.7, -s + e * 0.9], [1.3, 6.7, -s + e * 0.9], [-1.3, 8.2, -s + e * 0.9], [1.3, 8.2, -s + e * 0.9], [-1.3, 8.2, -s + e * 2], [1.3, 8.2, -s + e * 2]], deco(P.stone)); }

  /* ================================================================ Obelisk mit Surf-Seite */
  { const A = [-27.5, 9.3, -25.8], E = [6, 8.2, -24.4], l = Math.hypot(E[0] - A[0], E[2] - A[2]), d = [(E[0] - A[0]) / l, (E[2] - A[2]) / l], tan = Math.tan(52 * rad), sn = Math.sin(52 * rad), cs = Math.cos(52 * rad);
    const q = (p, u, h) => [p[0] - d[1] * u, p[1] + h, p[2] + d[0] * u], four = (p, h, w) => [q(p, 0, 0), q(p, h / tan, -h), q(p, -w, -w / tan), q(p, h / tan - w, -h - w / tan)];
    const a = four(A, 7.2, 3.6), b = four(E, 5.5, 3); hull([...a, ...b], { mat: 'glyph', col: 0xc9a184, cell: 2 });
    const n = [-d[1] * sn, cs, d[0] * sn], f = [a[0], a[1], b[0], b[1]], off = (t) => (p) => p.map((v, i) => v + n[i] * t); hull([...f, ...f.map(off(0.14))], paint(MOVE.surf, { foot: 'metal' }));
    const c = b.reduce((s, p) => s.map((v, i) => v + p[i] / 4), [0, 0, 0]); hull([...b, [c[0] + d[0] * 4.4, c[1], c[2] + d[1] * 4.4]], paint(P.gold, { foot: 'metal' }));
    // Hieroglyphen auf der polierten Seite: helle Linien, die den Weg zeigen
    const face = (t, e) => { const lo = a[0].map((v, i) => v + (b[0][i] - v) * t), hi = a[1].map((v, i) => v + (b[1][i] - v) * t); return lo.map((v, i) => v + (hi[i] - v) * e + n[i] * 0.15); };
    const seen = (m) => m[0] * n[0] + m[1] * n[1] + m[2] * n[2] < 0.9; for (const e of [0.05, 0.93]) bare(hull([face(0.01, e), face(0.99, e), face(0.01, e + 0.03), face(0.99, e + 0.03), ...[face(0.01, e), face(0.99, e), face(0.01, e + 0.03), face(0.99, e + 0.03)].map(off(-0.05))], deco(0xcbb4ff, { thin: true, cell: 6 })), seen);
    for (let i = 0; i < 7; i++) { const t = 0.1 + i * 0.125, w = 0.011, L = (s, e) => face(t + s, e); for (const [s0, e0, s1, e1] of [[0, 0.36, 0.03, 0.5], [0.03, 0.5, 0, 0.64]]) bare(hull([L(s0, e0), L(s0 + w, e0), L(s1, e1), L(s1 + w, e1)].flatMap((p) => [p, off(-0.05)(p)]), deco(0xcbb4ff, { thin: true })), seen); } }
  hull([[-35.2, -0.4, -26.4], [-30.8, -0.4, -26.6], [-31, -0.4, -22.2], [-35, -0.4, -22], [-34.8, 2.3, -26], [-31.2, 3, -26.2], [-31.3, 2.2, -22.6], [-34.7, 1.7, -22.4]], { mat: 'glyph', col: 0xc9a184, cell: 2 }); // Sockel, von dem er gefallen ist

  /* ================================================================ Hängebrücken */
  const swing = (a, b, w, sag, n = 4) => {
    const at = (t, u = 0, h = 0) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]); return [a[0] + (b[0] - a[0]) * t - (b[2] - a[2]) / l * u, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t) - 0.08 + h, a[2] + (b[2] - a[2]) * t + (b[0] - a[0]) / l * u]; }, z = Math.abs(b[2] - a[2]) > Math.abs(b[0] - a[0]);
    for (let i = 0; i < n; i++) beam(at(i / n), at((i + 1) / n), w, 0.16, { mat: 'wood', col: P.wood, foot: 'wood', dir: z ? 0 : 90, cell: 1.8 });
    for (const s of [-1, 1]) { const g = (t) => at(t, s * (w / 2 - 0.05), 1 + sag * 0.9 * 4 * t * (1 - t) * 0.25); for (let i = 0; i < n; i++) rope(g(i / n), g((i + 1) / n), 0.08); for (let i = 1; i < n * 2; i += 2) rope(at(i / n / 2, s * (w / 2 - 0.05)), g(i / n / 2), 0.05); for (const t of [0.004, 0.996]) O(...at(t, s * (w / 2 - 0.05), -0.3), 0.058, 0.058, 1.55, 5, deco(P.wood2)); }
  };
  swing([7.4, 7.2, 5.8], [7.4, 9, 27.5], 2.2, 0.9); swing([7.6, 7.2, -11.8], [9.4, 9, -29], 2.2, 0.7); swing([48.4, 9.6, 3], [48.8, 9, 26.8], 2.2, 1.1, 5);

  /* ================================================================ Säulen, Trittsteine, Boot */
  [[17.4, 28.6, 1], [22.4, 28, 1.9], [27.4, 28.2, 2.9], [32.4, 28.6, 4], [37.2, 28.2, 5.2], [41.6, 28, 6.5]].forEach(([x, z, h], i) => { O(x, -0.4, z, 1.15, 1.05, h + 0.4, 10, ruin(P.stone3)); O(x, h - 0.36, z, 1.13, 1.12, 0.3, 10, deco(i % 2 ? P.turq : P.orange)); O(x, 0, z, 1.45, 1.35, 0.28, 10, deco(P.stone2)); });
  for (const [x, z, r] of [[31.2, -12.4, 1], [33.6, -11.2, 0.95], [36.1, -12.3, 1.05], [38.6, -11, 0.95], [-13.4, 20.2, 1], [-16, 22.2, 1.05], [-18.6, 23.7, 0.95]]) rock(x, -2.2, z, r, 1.65, { n: 7, top: 0.88, rough: 0.12, mat: 'ruin', col: P.stone, cell: 2 });

  /* ================================================================ Nordwesten: Grabung mit Dino und Kran */
  // Langhals-Skelett: Schwanz, Rücken und Hals sind eine Rampe aufs Aquädukt
  { const S = [[-13.4, 0, -7.7], [-18.3, 2.6, -10.4], [-21.6, 3, -12], [-26.5, 6.9, -13.9]], bone = paint(P.bone, { cell: 2 }), dn = (p, h) => [p[0], p[1] - h, p[2]];
    for (let i = 0; i < 3; i++) beam(dn(S[i], 0.22), dn(S[i + 1], 0.22), 1.05, 0.44, bone);
    const w = [0.436, -0.9], fw = [-0.9, -0.436], at = (p, s, h, f = 0) => [p[0] + w[0] * s + fw[0] * f, p[1] + h, p[2] + w[1] * s + fw[1] * f], D = deco(P.bone);
    for (let i = 0; i < 6; i++) { const t = i / 5, p = [S[1][0] + (S[2][0] - S[1][0]) * (t * 1.15 - 0.05), S[1][1] + 0.4 * t, S[1][2] + (S[2][2] - S[1][2]) * (t * 1.15 - 0.05)], r = 1.25 + Math.sin(t * Math.PI) * 0.45; for (const s of [-1, 1]) { beam(at(p, s * 0.35, -0.3), at(p, s * r, -1.05), 0.2, 0.2, D); beam(at(p, s * r, -0.95), at(p, s * r * 0.72, -2.55), 0.19, 0.19, bone); } beam(at(p, 0, -0.45), at(p, 0, -0.75), 0.4, 0.4, D); }
    for (const [p, f] of [[S[1], 0.1], [S[2], 0.3]]) for (const s of [-1, 1]) { const g = f + s * 0.35; beam(at(p, s * 0.5, -0.4, f), at(p, s * 1.05, -1.7, g + 0.4), 0.36, 0.36, bone); beam(at(p, s * 1.05, -1.6, g + 0.4), at(p, s * 1, -p[1] - 0.65, g), 0.28, 0.28, { ...bone, cell: 0.9 }); const e = at(p, s * 1, -p[1] - 0.8, g - 0.1); R(e[0], e[1], e[2], 0.55, 0.22, 0.8, 64, { ...D, thin: true }); }
    for (let i = 1; i < 6; i++) { const t = i / 6; for (const [a, b] of [[S[0], S[1]], [S[2], S[3]]]) { const p = a.map((v, j) => v + (b[j] - v) * t); beam(at(p, -0.75, -0.3), at(p, 0.75, -0.3), 0.26, 0.24, D); } }
    const h = thing(-26.9, 6.55, -14.05, -110.8); h.hull([[-0.62, 0, -0.5], [0.62, 0, -0.5], [-0.42, 0.1, 1.5], [0.42, 0.1, 1.5], [-0.62, 0.85, -0.5], [0.62, 0.85, -0.5], [-0.34, 0.6, 1.5], [0.34, 0.6, 1.5], [-0.6, 0.95, 0.4], [0.6, 0.95, 0.4]], bone);
    h.hull([[-0.5, -0.12, -0.4], [0.5, -0.12, -0.4], [-0.36, -0.5, 1.4], [0.36, -0.5, 1.4], [-0.5, -0.4, -0.4], [0.5, -0.4, -0.4], [-0.32, -0.72, 1.35], [0.32, -0.72, 1.35]], D); for (const s of [-1, 1]) { h(s * 0.56, 0.42, 0.35, 0.16, 0.34, 0.4, deco(P.black)); for (const v of [0.7, 1.05, 1.4]) spike(h.pt(s * 0.33, 0.12, v), 0.08, h.pt(s * 0.33, -0.2, v), D); }
    h.hull([[-0.5, 0.86, -0.42], [0.5, 0.86, -0.42], [-0.5, 0.86, 0.35], [0.5, 0.86, 0.35], [-0.3, 1.3, -0.3], [0.3, 1.3, -0.3], [-0.3, 1.3, 0.2], [0.3, 1.3, 0.2]], deco(P.yellow)); h(0, 0.84, 0.1, 1.1, 0.07, 1.2, deco(P.yellow)); }
  // Messschnüre, Werkzeug, Fundstücke
  for (const [a, b] of [[[-28.2, -14.4], [-17.2, -14.4]], [[-28.1, -11.3], [-16.8, -11.3]], [[-24.2, -17.7], [-24, -8.4]], [[-20.4, -17.7], [-20, -8.5]]]) { rope([a[0], 0.32, a[1]], [b[0], 0.32, b[1]], 0.04, P.white); for (const [x, z] of [a, b]) B(x - 0.05, -0.5, z - 0.05, x + 0.05, 0.45, z + 0.05, deco(P.red, { thin: true })); }
  const shovel = (x, y, z, deg) => { const p = thing(x, y, z, deg); rope(p.pt(0, 0.2, 0), p.pt(0.25, 1.35, 0.1), 0.07, P.wood); p(0, -0.15, 0, 0.3, 0.42, 0.06, deco(P.steel)); }, bucket = (x, y, z, col = P.turq) => O(x, y, z, 0.18, 0.26, 0.36, 7, deco(col));
  shovel(-25.6, -0.8, -10.6, 20); shovel(-19.4, -0.8, -15.6, 200); bucket(-25, -0.8, -10.2); bucket(-20, -0.8, -15.8, P.red); bucket(-27.6, -0.4, -13); for (const [x, z, r] of [[-25.6, -15.6, 0.9], [-19.3, -14.9, 0.7], [-22.6, -9.9, 0.7]]) blob(x, -0.75, z, r, 0.4, r * 0.8, deco(0xa8743c, { mat: 'sand' }));
  for (const [x, z, r] of [[-26.2, -13.2, 0.34], [-21.4, -16, 0.42]]) { disc(x, -0.8, z, r, 9, { col: P.bone }, 0.05); disc(x, -0.75, z, r * 0.6, 8, { col: P.stone2 }, 0.05); disc(x, -0.7, z, r * 0.28, 6, { col: P.bone }, 0.05); }
  sign(-21.4, -7.4, 0, 2.7, 0.95, ['DINO BEISST', 'NICHT MEHR'], { col: P.turq2 });
  // Turmdrehkran mit schwebendem Quader als Zwischenstopp
  { const p = thing(-40.5, 0, -19.8, -21.04), Y = P.digger; p(0, -0.3, 0, 3.4, 0.8, 3.4, { mat: 'concrete', col: 0xa9a294, cell: 2 }); p(0, 0.5, 0, 1.42, 17.4, 1.42, { mat: 'grate', col: Y, foot: 'metal', cell: 3 }); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) p(u * 0.62, 0.5, v * 0.62, 0.2, 17.6, 0.2, deco(Y, { thin: true }));
    p(11.5, 17, 0, 35, 0.9, 0.9, { mat: 'grate', col: Y, foot: 'metal', cell: 4 }); for (const v of [-0.5, 0.5]) for (const h of [16.96, 17.8]) p(11.5, h, v, 35, 0.14, 0.14, deco(Y, { cell: 20, thin: true })); p(0, 17.9, 0, 0.5, 3, 0.5, deco(Y)); rope(p.pt(0, 20.8, 0), p.pt(24, 17.9, 0), 0.09, P.dark); rope(p.pt(0, 20.8, 0), p.pt(-5.4, 17.9, 0), 0.09, P.dark);
    p(-4.6, 15.4, 0, 2, 1.6, 1.5, paint(0x9a9384, { foot: 'stone' })); p(1.3, 15, 0.95, 1.5, 1.9, 1.3, paint(P.white, { foot: 'metal' })); p(1.72, 15.8, 1.04, 0.74, 0.8, 1.2, deco(0x274a5c));
    p(27.3, 16.4, 0, 1, 0.6, 1, deco(P.dark)); rope(p.pt(27.3, 16.36, 0), p.pt(27.3, 10.64, 0), 0.1, P.steel); p(27.3, 9.7, 0, 0.9, 0.9, 0.9, paint(MOVE.hook, { foot: 'metal' })); for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) rope(p.pt(27.3 + u * 0.3, 9.66, v * 0.3), p.pt(27.3 + u * 1.03, 7.35, v * 1.2), 0.07);
    p(27.3, 6.7, 0, 2.8, 0.6, 2.8, ruin(P.stone3)); for (const u of [-1.2, 1.2]) p(27.3 + u, 6.66, 0, 0.16, 0.68, 2.86, deco(P.red)); { const [x, y, z] = p.pt(27.3, 7, 1.42); text('CA. 3 TONNEN', x, y, z, p.deg, 2.1, 0.4, '#7a2a1a'); } }

  /* ================================================================ Westen: Ausgrabungslager */
  // Küchenzelt: gestreiftes Dach zum Drüberrutschen
  { const x0 = -47, x1 = -38, z0 = 4.2, z1 = 10.8, zm = 7.5, y0 = 2.95, y1 = 4.6, o = { mat: 'stripes', col: P.red, foot: 'wood', cell: 2.2 }; for (const [a, b] of [[z0, zm], [z1, zm]]) hull([[x0, y0, a], [x1, y0, a], [x0, y1, b], [x1, y1, b], [x0, y0 - 0.16, a], [x1, y0 - 0.16, a], [x0, y1 - 0.2, b], [x1, y1 - 0.2, b]], o);
    for (const x of [x0 + 0.15, (x0 + x1) / 2, x1 - 0.15]) { for (const z of [z0 + 0.12, z1 - 0.12]) O(x, 0, z, 0.058, 0.058, 2.9, 5, deco(P.wood2)); } for (const x of [x0 + 0.15, x1 - 0.15]) O(x, 0, zm, 0.058, 0.058, 4.45, 5, deco(P.wood2));
    for (const [z, s] of [[z0, -1], [z1, 1]]) { for (let i = 0; i < 9; i++) B(x0 + i, y0 - 0.55, z - 0.03 + s * 0.02, x0 + i + 0.96, y0 - 0.08, z + 0.03 + s * 0.02, deco(i % 2 ? P.white : P.red, { thin: true })); for (const x of [x0, x1]) rope([x, 2.9, z], [x + (x < -42 ? -0.9 : 0.9), 0, z + s * 1.1], 0.05); }
    table(-44.6, 7.4, 90); table(-41, 7.6, 90); B(-46.9, 0, 5, -46.1, 1.05, 9.9, { mat: 'wood', col: P.wood2, foot: 'wood', cell: 2 }); O(-46.5, 1.05, 6, 0.38, 0.42, 0.26, 8, deco(P.dark)); O(-46.5, 1.27, 6, 0.36, 0.36, 0.05, 8, deco(0xb5522a)); for (const [z, c] of [[7, P.red], [7.4, P.turq], [7.7, P.gold]]) O(-46.5, 1.05, z, 0.13, 0.13, 0.26, 6, deco(c));
    sign(-37, 5.4, 90, 2.1, 1, ['HEUTE: BOHNEN', 'MORGEN: BOHNEN'], { col: 0x26332c, ink: '#f2efe2' }); O(-42.5, 3.1, 7.5, 0.22, 0.22, 0.4, 6, deco(0xffd98a, { mat: 'neon', thin: true })); rope([-42.5, 3.5, 7.5], [-42.5, 4.39, 7.5], 0.05, P.dark); light(-42.5, 2.8, 7.5, 0xffc27a, 4, 9);
    for (const [x, z, c] of [[-44.6, 6.9, P.white], [-44.4, 8.1, P.turq], [-41.1, 7, P.white], [-40.8, 8.2, P.gold]]) O(x, 0.82, z, 0.14, 0.17, 0.12, 6, deco(c)); }
  crate(-37.2, 0, 11.4, 1.25, 12); crate(-36.4, 0, 10.1, 0.95, -20);
  // Bauwagen der Grabungsleitung
  { B(-51.7, 0.5, 7.2, -49.3, 3, 13.4, paint(P.white, { foot: 'metal' })); B(-51.72, 1, 7.17, -49.27, 1.35, 13.43, deco(P.blue)); B(-51.8, 3, 7, -49.1, 3.14, 13.6, deco(P.red)); for (const z of [8.4, 12.2]) X('x', -49.5, -49.2, Array.from({ length: 9 }, (_, i) => [z + Math.cos(i / 9 * TAU) * 0.48, 0.48 + Math.sin(i / 9 * TAU) * 0.48]), deco(P.black));
    B(-49.32, 1.5, 11, -49.24, 2.5, 12.9, deco(0x274a5c)); B(-49.32, 0.6, 9, -49.23, 2.6, 10, deco(P.turq)); B(-49.4, 0, 8.9, -48.6, 0.42, 10.1, { mat: 'wood', col: P.wood, foot: 'wood' }); text('BAULEITUNG', -49.24, 2.76, 11.4, 90, 3.6, 0.4, '#1f3d63'); text('BIN BUDDELN', -49.22, 2, 9.5, 90, 0.9, 0.3, '#fff3d6'); B(-51, 3.14, 8, -50, 3.5, 9.2, deco(P.steel)); }
  // Klo
  B(-51.5, 0, 3.6, -50.1, 2.4, 5, { mat: 'doors', col: P.blue, foot: 'metal', cell: 2 }); B(-51.6, 2.4, 3.5, -50, 2.52, 5.1, deco(P.white)); text('BESETZT', -50.08, 1.85, 4.3, 90, 1.1, 0.34); text('SEIT 1922', -50.08, 1.45, 4.3, 90, 1.1, 0.34);
  // Bagger
  { const p = thing(-43.6, 0, -11.4, -16), Y = P.digger; for (const v of [-1.15, 1.15]) { p(0, 0, v, 3.6, 0.95, 0.7, paint(P.dark, { foot: 'metal' })); for (const u of [-1.2, -0.4, 0.4, 1.2]) p(u, 0.25, v, 0.44, 0.44, 0.76, deco(P.steel)); }
    bare(p(-0.2, 0.75, 0, 3, 1.25, 2.3, paint(Y, { foot: 'metal' })), (m) => m[1] < -0.9); p(-1.15, 2, 0.1, 1.1, 0.5, 2, paint(Y, { foot: 'metal' })); p(0.45, 2, -0.55, 1.4, 1.5, 1.15, paint(Y, { foot: 'metal' })); p(0.52, 2.35, -0.56, 1.34, 0.85, 1.2, deco(0x274a5c)); p(-1.4, 2.5, 0.8, 0.16, 0.7, 0.16, deco(P.dark));
    p.beam([1.1, 1.7, 0.5], [3.7, 4.9, 0.5], 0.5, 0.55, paint(Y, { foot: 'metal' })); p.beam([3.6, 5, 0.5], [5.7, 3.3, 0.5], 0.4, 0.42, paint(Y, { foot: 'metal', cell: 0.9 })); p.beam([1.7, 2, 0.5], [3.2, 4.7, 0.5], 0.16, 0.16, deco(P.steel));
    p.hull([[5.3, 3.3, -0.15], [5.3, 3.3, 1.15], [6.2, 3.1, -0.15], [6.2, 3.1, 1.15], [5.4, 2.3, -0.15], [5.4, 2.3, 1.15], [6.4, 2.2, -0.15], [6.4, 2.2, 1.15]], paint(P.dark, { foot: 'metal' })); for (const v of [0, 0.5, 1]) spike(p.pt(6.35, 2.3, v), 0.1, p.pt(6.75, 2, v), deco(P.steel), 3, true);
    const [x, y, z] = p.pt(-0.2, 1.45, 1.17); text('PRAKTIKANT LENKT', x, y, z, p.deg, 2.8, 0.5, '#2c2a2e'); }
  // Zelte, Lagerfeuer
  tent(-45.8, -26.4, 70, 3.6, 3.2, 1.45, P.blue); tent(-41, -27.6, 105, 3.6, 3.2, 1.45, P.red); tent(-46.2, -19.4, 60, 3.6, 3.2, 1.45, 0x3f9a5a);
  { const x = -43, z = -23.4; for (let i = 0; i < 7; i++) pebble(x + Math.cos(i / 7 * TAU) * 0.65, 0.05, z + Math.sin(i / 7 * TAU) * 0.65, 0.22, 0.2, 0.22, 0x8d8478); for (const a of [0.3, 1.4, 2.5]) beam([x - Math.cos(a) * 0.5, 0.12, z - Math.sin(a) * 0.5], [x + Math.cos(a) * 0.5, 0.2, z + Math.sin(a) * 0.5], 0.14, 0.14, deco(P.wood2)); flame(x, 0.15, z, 1.5); light(x, 0.9, z, 0xffa64a, 5, 8); for (const [dx, dz, d] of [[1.7, 0.4, 80], [-1.3, 1.2, 40], [0.2, -1.8, 5]]) { const q = thing(x + dx, 0, z + dz, d); q(0, 0, 0, 1.3, 0.38, 0.4, deco(P.wood, { mat: 'bark' })); } }
  // Kisten und Fässer als Deckung
  for (const [x, y, z, s, d] of [[-37.3, 0, -14, 1.3, 14], [-36.2, 0, -12.6, 1.05, -25], [-37.1, 1.3, -13.8, 0.9, 40], [-48.7, 0, 1.6, 1.2, 8], [-47.5, 0, 0.9, 0.9, 35], [-42.6, 0, -31.4, 1.3, 5], [-41.4, 0, -30.8, 1, 22], [-31.6, 0, 3.8, 1.2, 25], [-39, 0, -8.6, 1.2, -12]]) crate(x, y, z, s, d);
  barrel(-48.3, 0, -8.6, P.red); barrel(-47.5, 0, -8, P.blue); barrel(-39.6, 0, 2.6, P.turq); barrel(-39, 0, 3.4, P.red);
  { const p = thing(-38.3, 0, -24.6, 0); p(0, 0, 0, 0.9, 1.1, 0.9, ruin(P.stone3)); p(0, 1.1, 0, 1.05, 0.12, 1.05, deco(P.turq)); blob(-38.3, 1.42, -24.6, 0.3, 0.24, 0.26, deco(0x8d8478)); sign(-38.3, -23.6, 0, 2.5, 0.85, ['FUND NR. 1:', 'EIN STEIN'], { up: 0, col: P.white, ink: '#1f3d63', post: false }); }
  for (const [x, z, d] of [[-35.4, -10.4, 40], [-46.8, -14.6, -20]]) { const p = thing(x, 0, z, d); p(0, 0.35, 0, 0.9, 0.5, 1.3, deco(P.turq)); p(0, 0.75, 0, 0.8, 0.2, 1.15, deco(P.camp, { mat: 'sand' })); O(...p.pt(0, 0, 0.9), 0.24, 0.24, 0.12, 8, deco(P.black)); for (const u of [-0.35, 0.35]) { rope(p.pt(u, 0.5, -0.4), p.pt(u, 0.72, -1.5), 0.07, P.wood2); p(u, 0, -0.45, 0.07, 0.4, 0.07, deco(P.steel)); } }

  /* ================================================================ Nordwestecke: Gerüst und Abraumhügel */
  { const Pz = [[-37.7, -33.3, -34.5, -30, 2.2], [-41, -36.4, -37.7, -33.1, 4.45], [-37.7, -37.8, -34.5, -34.6, 6.7]]; for (const [x0, z0, x1, z1, y] of Pz) { B(x0, y - 0.16, z0, x1, y, z1, { mat: 'wood', col: P.wood, foot: 'wood', cell: 1.8 }); for (const x of [x0 + 0.08, x1 - 0.08]) for (const z of [z0 + 0.08, z1 - 0.08]) B(x - 0.05, 0, z - 0.05, x + 0.05, y + 1.15, z + 0.05, deco(P.steel)); B(x0, y + 0.95, z0 + 0.04, x1, y + 1.05, z0 + 0.12, deco(P.red)); rope([x0 + 0.17, 0.08, z1 - 0.08], [x1 - 0.17, y - 0.21, z1 - 0.08], 0.08, P.steel); }
    B(-41.08, 0.4, -36.24, -41, 4.2, -33.26, { mat: 'stripes', col: 0x3f9a5a, foot: 'wood', cell: 3 }); sign(-39.4, -29.6, 15, 2.8, 0.95, ['SICHER.', 'GLAUBEN WIR.'], { col: P.gold, ink: '#3a1d10' });
    const f = mural([-34.4, -38], [-34.4, -29.4]); for (const [u, y] of [[7.1, 3.9], [5.8, 5.6], [4.4, 7.3]]) rabbit(f, u, y, 0.62, -1, 24); }
  const dune = (x, z, r, h, o = {}) => { const a = rnd(TAU), c = (q, n = 10) => Array.from({ length: n }, (_, i) => [Math.cos(a + i / n * TAU) * q * (o.sx ?? 1), Math.sin(a + i / n * TAU) * q]); return hull([...c(r).map(([u, v]) => [x + u, -0.12, z + v]), ...c(r * 0.5).map(([u, v]) => [x + u, h * 0.66, z + v]), ...c(r * 0.18, 6).map(([u, v]) => [x + u, h, z + v])], { mat: 'sand', col: o.col ?? 0xd6a765, foot: 'sand', cell: 2, thin: true }); };
  dune(-45.6, -35, 3.4, 1.7, { col: 0xa8743c }); shovel(-45.4, 1.6, -34.8, 30); dune(9.6, -18.3, 3, 0.85, { sx: 1.4 }); dune(46.8, 22.6, 3.6, 1.25); 
  // Pilzfelsen: brechen die langen Blicklinien, taugen als Hakenpunkte und als Wendemarke im Flussbogen
  const hoodoo = (x, z, r, h, y = -0.4) => { const o = { mat: 'strata', n: 8, rough: 0.14, cell: 2.6 }; rock(x, y, z, r, h * 0.42 - y, { ...o, top: 0.74, col: P.rock2 }); rock(x, h * 0.4, z, r * 0.76, h * 0.34, { ...o, top: 0.84, col: P.rock3 }); rock(x + 0.2, h * 0.72, z - 0.1, r * 1.12, h * 0.26, { ...o, top: 0.62, col: P.rock }); };
  hoodoo(27.3, 11, 2.2, 12.5, -2.2); hoodoo(-30.4, 13.8, 2.2, 13.4, -2.2); hoodoo(20.6, -21.6, 2.1, 12.2); dune(38.6, 24.2, 3.4, 0.8, { sx: 1.3 });

  /* ================================================================ Südwesten: altes Priesterhaus */
  { const o = ruin(0xe0cfa8), z0 = 4.2;
    wall('x', z0, 0.5, -27.5, -17.5, 0, 3, [[-24.2, -21.4, 0, 2.65], [-19.9, -18.6, 1.1, 2.2]], o); wall('z', -27.5, 0.5, z0 + 0.5, 12.8, 0, 3, [[6.6, 9.4, 0, 2.65]], o); wall('z', -18, 0.5, z0 + 0.5, 12.8, 0, 3, [[5.6, 6.8, 1.1, 2.2]], o);
    B(-27, 0, 12.3, -24.6, 2.4, 12.8, o); B(-21.4, 0, 12.3, -19.6, 1.35, 12.8, o); B(-19.6, 0, 12.3, -18, 2.1, 12.8, o);
    B(-27.75, 3, 3.95, -17.25, 3.4, 9.4, paint(0xcfae7c, { foot: 'stone' })); B(-27.8, 3.06, 3.9, -17.2, 3.24, 9.45, deco(P.turq)); for (const [x, w] of [[-26.6, 0.9], [-25, 0.6], [-22.8, 1.1], [-20.6, 0.7], [-19, 0.8]]) B(x, 3.02, 9.3, x + w, 3.36, 9.4 + w * 0.5, deco(0xcfae7c));
    bare(B(-27.1, 2.9, 4.6, -17.9, 3, 9.4, deco(0xcfae7c, { thin: true })), (n) => n[1] > 0.9 || n[2] < -0.9); // Zimmerdecke etwas tiefer, sonst blitzt oben an der Wand die Sonne durch
    B(-17.25, 3, 3.95, -15.2, 3.4, 6.4, paint(0xcfae7c, { foot: 'stone' })); for (const z of [4.1, 6]) B(-15.6, 0, z, -15.3, 3, z + 0.3, paint(0xd9c6a0)); ramp(-17.44, 6.4, -15.26, 12.4, 0, 3.4, 'n', { base: -0.3, ...paint(0xd9c6a0) }).treppe = true; hull([[-17.22, 0, 9.42], [-17.75, 0, 9.42], [-17.75, 0, 11], [-17.22, 2.95, 9.42], [-17.75, 2.95, 9.42], [-17.75, 1.2, 11]], { col: 0, foot: 'stone' }).clip = true; for (let i = 0; i < 9; i++) B(-17.48, 3.4 * (i + 1) / 9 - 0.42, 12.4 - 6 * (i + 1) / 9, -15.2, 3.4 * (i + 1) / 9 - 0.2, 12.4 - 6 * i / 9 - 0.1, deco(i % 2 ? P.stone2 : P.stone3));
    for (const [x0, y0, z, x1, y1] of [[-24.45, 0, 4.12, -24.16, 2.7], [-21.44, 0, 4.12, -21.15, 2.7], [-24.45, 2.61, 4.12, -21.15, 2.9]]) B(x0, y0, z, x1, y1, 4.3, deco(P.turq2)); for (const [z0b, y0, z1b, y1] of [[6.35, 0, 6.64, 2.7], [9.36, 0, 9.65, 2.7], [6.35, 2.61, 9.65, 2.9]]) B(-27.58, y0, z0b, -27.4, y1, z1b, deco(P.turq2));
    // Dachterrasse
    B(-26.6, 3.4, 4.8, -23.4, 3.418, 7.6, deco(P.red, { thin: true, mat: 'carpet' })); for (const [x, z] of [[-26.9, 4.5], [-23.1, 4.5], [-26.9, 8], [-23.1, 8]]) B(x - 0.05, 3.4, z - 0.05, x + 0.05, 5.9, z + 0.05, deco(P.wood2)); hull([[-27.2, 5.7, 4.2], [-22.8, 5.7, 4.2], [-27.2, 6.1, 8.3], [-22.8, 6.1, 8.3], [-27.2, 5.78, 4.2], [-22.8, 5.78, 4.2], [-27.2, 6.18, 8.3], [-22.8, 6.18, 8.3]], { mat: 'stripes', col: P.turq, foot: 'wood', cell: 2.4 });
    for (const [x, z, c] of [[-25.9, 5.5, P.pink], [-24.2, 5.3, P.gold], [-25.2, 7.1, P.turq]]) R(x, 3.42, z, 0.75, 0.24, 0.75, rnd(90), deco(c)); pot(-18.3, 3.4, 8.6, 0.9); pot(-20, 3.4, 4.6, 0.7, P.turq2); sign(-20.2, 8.9, 0, 2, 0.7, ['WLAN NUR', 'FÜR GÖTTER'], { y: 3.4, up: 0.7, col: P.navy });
    B(-26.3, 0, 5.4, -23.6, 0.018, 8.4, deco(P.blue, { thin: true, mat: 'carpet' })); for (const [x, z, s, c] of [[-26.4, 11.6, 1.2, P.rock2], [-25.5, 11.8, 0.9, P.turq2], [-18.7, 5.2, 1, P.rock2], [-18.8, 11.5, 1.1, P.rock], [-19.6, 11.7, 0.7, P.gold]]) pot(x, 0, z, s, c); B(-22.2, 0, 7.6, -20.4, 0.95, 8.6, { mat: 'wood', col: P.wood2, foot: 'wood' }); light(-22.6, 2.4, 6.6, 0xffc27a, 4, 9);
    bush(-27.8, 0, 11.4, 0.8, 0.95, P.pink); bush(-28, 0, 10.4, 0.6, 0.9, P.leaf); bush(-17.9, 3.3, 4.3, 0.7, 0.8, P.pink); bush(-27.6, 3.2, 4.2, 0.6, 0.7, P.pink); vines('x', -27.4, -24.8, 4.2, 3.4, -1, 3, 2); vines('z', 10, 12.6, -27.5, 2.95, -1, 3, 1.8); text('NUR FÜR GEISTER', -22.8, 2.78, 4.12, 180, 3.1, 0.2, '#e8f4ee'); }
  // Souvenirstand
  { const q = thing(12.8, 0, 13.4, -35); q(0, 0, 0, 3, 1.05, 0.8, { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }); q(0, 0.2, 0.42, 2.9, 0.62, 0.04, deco(P.red)); for (const u of [-1.4, 1.4]) for (const v of [-1.1, 0.5]) q(u, 0, v, 0.1, 2.6, 0.1, deco(P.wood2)); q.hull([[-1.8, 2.45, 0.95], [1.8, 2.45, 0.95], [-1.8, 3, -1.4], [1.8, 3, -1.4], [-1.8, 2.57, 0.95], [1.8, 2.57, 0.95], [-1.8, 3.12, -1.4], [1.8, 3.12, -1.4]], { mat: 'stripes', col: P.turq, foot: 'wood', cell: 2.4 });
    for (const [u, c] of [[-1.1, P.gold], [-0.65, P.turq], [-0.2, P.gold]]) spike(q.pt(u, 1.05, 0.1), 0.2, q.pt(u, 1.42, 0.1), deco(c), 4); pot(...q.pt(0.5, 1.05, 0), 0.45, P.red); pot(...q.pt(1.05, 1.05, 0.05), 0.5, P.blue); const [x, y, z] = q.pt(0, 0.52, 0.45); text('ECHTE FÄLSCHUNGEN', x, y, z, q.deg, 2.7, 0.5); }

  /* ================================================================ Nordosten: Oase */
  for (const [x, z, h] of [[18.2, -25.2, 7.4], [21.2, -26.6, 8.4], [28.9, -25.6, 6.6], [29.2, -18.4, 7.6], [16.2, -17.2, 6.4], [28.4, -10.6, 6.8], [43.4, -27, 7.2], [44.9, -13, 6.6], [42.4, -18.2, 7.8]]) palm(x, ground(x, z) - 0.1, z, h - ground(x, z));
  { const q = thing(22.4, 0, -14.4, 62), w = { mat: 'wood', col: P.wood, foot: 'wood', cell: 2 }; q(0, 0, 0.9, 4, 1.05, 0.7, w); q(0, 1.05, 0.9, 4.2, 0.08, 0.95, deco(P.wood2)); q(0, 0, -1.2, 3.6, 1.7, 0.45, w); for (const u of [-1.95, 1.95]) for (const v of [-1.4, 1.2]) q(u, 0, v, 0.16, 2.75, 0.16, deco(P.wood2));
    q.hull([[-2.7, 2.65, -2.1], [2.7, 2.65, -2.1], [-2.7, 2.65, 1.9], [2.7, 2.65, 1.9], [-1.3, 3.85, -0.1], [1.3, 3.85, -0.1]], { mat: 'sand', col: 0xd2a94e, foot: 'sand', cell: 1.8 }); for (let i = 0; i < 9; i++) q(-2.45 + i * 0.61, 2.38, 1.86, 0.5, 0.36, 0.08, deco(i % 2 ? 0xc0953f : 0xdcb75c, { thin: true })); for (let i = 0; i < 7; i++) q(2.66, 2.38, -1.85 + i * 0.61, 0.08, 0.36, 0.5, deco(i % 2 ? 0xc0953f : 0xdcb75c, { thin: true }));
    [P.red, P.leaf2, P.gold, P.blue, P.pink, P.turq].forEach((c, i) => q(-1.3 + i * 0.5, 1.7, -1.2, 0.14, 0.42, 0.14, deco(c))); for (const [u, c] of [[-1.2, P.orange], [-0.3, P.pink], [1.1, P.leaf2]]) { O(...q.pt(u, 1.13, 0.9), 0.09, 0.15, 0.24, 6, deco(c)); spike(q.pt(u, 1.36, 0.9), 0.02, q.pt(u + 0.1, 1.62, 0.9), deco(P.red)); } for (const u of [-1.2, 0, 1.2]) O(...q.pt(u, 0, 1.75), 0.24, 0.26, 0.62, 7, deco(P.wood2));
    const [x, y, z] = q.pt(0, 0.79, 1.27); text('COCKTAILS, GLAUB ICH', x, y, z, q.deg, 3.4, 0.46); q(0, 2.76, 1.62, 3.4, 0.75, 0.1, deco(P.turq2)); const s = q.pt(0, 3.13, 1.69); text('FATA MORGANA', ...s, q.deg, 3.1, 0.62, '#ffe9a8'); }
  for (const [x, z, d, c] of [[25.7, -22.5, 80, P.red], [25.8, -20.6, 95, P.turq], [27.6, -14.4, 60, P.gold]]) lounger(x, 0, z, d, c);
  for (const [x, z, c] of [[25.2, -21.5, P.red], [26.2, -13.4, P.turq]]) parasol(x, 0, z, 1.6, 2.9, c);
  // Kamel auf dem Parkplatz
  const camel = (x, z, deg, col = 0xc58f4e) => {
    const p = thing(x, 0, z, deg), D = deco(col), E = (u, h, v, ru, rh, rv, o = D) => { const [a, b, c] = p.pt(u, h, v); return blob(a, b, c, ru, rh, rv, o); };
    p.hull([[-0.45, 1.3, -0.9], [0.45, 1.3, -0.9], [-0.45, 1.3, 0.9], [0.45, 1.3, 0.9], [-0.4, 2, -0.8], [0.4, 2, -0.8], [-0.4, 2, 0.8], [0.4, 2, 0.8], [-0.55, 1.65, 0], [0.55, 1.65, 0]], paint(col, { foot: 'sand', cell: 3 })); for (const v of [-0.45, 0.42]) E(0, 2.1, v, 0.36, 0.5, 0.36);
    for (const [u, v] of [[-0.3, -0.7], [0.3, -0.7], [-0.3, 0.7], [0.3, 0.7]]) { p(u, 0, v, 0.17, 1.4, 0.17, D); p(u, 0, v + 0.04, 0.24, 0.12, 0.3, deco(P.wood2)); } p.beam([0, 1.7, 0.8], [0, 1.6, 1.4], 0.32, 0.34, D); p.beam([0, 1.55, 1.32], [0, 2.5, 1.62], 0.26, 0.3, paint(col, { cell: 3 })); p.hull([[-0.18, 2.4, 1.5], [0.18, 2.4, 1.5], [-0.18, 2.78, 1.5], [0.18, 2.78, 1.5], [-0.13, 2.35, 2.2], [0.13, 2.35, 2.2], [-0.13, 2.58, 2.2], [0.13, 2.58, 2.2]], paint(col, { cell: 3 }));
    for (const u of [-1, 1]) { p(u * 0.17, 2.6, 1.72, 0.06, 0.1, 0.12, deco(P.black)); spike(p.pt(u * 0.14, 2.75, 1.52), 0.06, p.pt(u * 0.26, 3, 1.5), D, 3, true); } p(0, 1.98, 0, 0.96, 0.06, 0.5, deco(P.red)); for (const u of [-0.5, 0.5]) p(u, 1.45, 0, 0.05, 0.58, 0.5, deco(P.red)); p.beam([0, 1.86, -0.78], [0, 1.2, -1.15], 0.08, 0.08, D); return p;
  };
  camel(25.4, -26.2, -60); camel(23.2, -23.4, -75, 0xd9aa6a); sign(24, -19.5, -30, 2.6, 0.95, ['KAMEL-PARKPLATZ', 'MAX. 2 HÖCKER'], { col: P.blue }); for (const [x, z] of [[24.3, -24.9], [21.6, -21.8]]) { const p = thing(x, 0, z, -65); p(0, 0, 0, 0.12, 0.02, 3.4, deco(P.white, { thin: true, mat: 'paint' })); }
  // Hängematte, Seerosen, Schilf, Quietscheente
  { const h = [[29, 1.5, -18.6], [28.5, 1.5, -10.9]], at = (t) => h[0].map((v, i) => v + (h[1][i] - v) * t - (i === 1 ? 3.6 * t * (1 - t) : 0)); rope(at(0), at(0.3), 0.06); rope(at(0.7), at(1), 0.06); for (let i = 0; i < 4; i++) beam(at(0.3 + i * 0.1), at(0.4 + i * 0.1), 1, 0.06, deco(i % 2 ? P.white : P.pink, { thin: true })); }
  for (const [x, z, r] of [[32.4, -22.6, 0.6], [33.6, -24, 0.45], [31.7, -20.8, 0.4], [40.2, -21.4, 0.55], [39.6, -23.2, 0.4], [32.6, -17.4, 0.5]]) { disc(x, -0.99, z, r, 8, { col: P.leaf }, 0.03); if (r > 0.44) for (let i = 0; i < 3; i++) spike([x, -0.96, z], 0.1, [x + Math.cos(i * 2.1) * 0.25, -0.7, z + Math.sin(i * 2.1) * 0.25], deco(P.pink)); }
  for (const [x, z] of [[30.6, -23.6], [30.9, -16], [41.2, -24.6], [41.3, -15.6], [31.2, -8.2], [31, 7.6], [-9.4, 18.8], [-26.4, 15.4], [-38, 15.2], [21, 17.4], [41.6, 6.6]]) for (let i = 0; i < 4; i++) { const a = rnd(TAU), d = rnd(0.1, 0.6); spike([x + Math.cos(a) * d, ground(x + Math.cos(a) * d, z + Math.sin(a) * d) - 0.05, z + Math.sin(a) * d], 0.11, [x + Math.cos(a) * d * 1.5, rnd(0.7, 1.6), z + Math.sin(a) * d * 1.5], deco(i % 2 ? P.leaf2 : 0x86a03c, { thin: true })); }
  { const p = thing(33.2, -1.12, -19.6, 40); p.hull([[-0.3, 0, -0.45], [0.3, 0, -0.45], [-0.3, 0, 0.4], [0.3, 0, 0.4], [-0.38, 0.35, -0.55], [0.38, 0.35, -0.55], [-0.36, 0.4, 0.45], [0.36, 0.4, 0.45], [0, 0.55, -0.7]], paint(0xf2b61c)); p(0, 0.38, 0.22, 0.42, 0.42, 0.42, paint(0xf2b61c)); p(0, 0.5, 0.48, 0.24, 0.1, 0.2, deco(0xe8641c)); }
  // Der Wasserhahn: Rohr zum Drauflaufen, Griff als Hakenpunkt
  { const px = 35, brass = 0xd39a2c, oct = (r, y) => Array.from({ length: 8 }, (_, i) => [px + Math.cos((i + 0.5) / 8 * TAU) * r, y + Math.sin((i + 0.5) / 8 * TAU) * r]); X('z', -38.6, -27.4, oct(1, 13.2), paint(brass, { foot: 'metal' })); X('z', -38.4, -37.4, oct(1.6, 13.2), deco(0xb87f1f, { thin: true })); X('z', -38.37, -37.43, oct(1.57, 13.2), { col: 0, foot: 'metal' }).clip = true; X('z', -31.9, -31.1, oct(1.25, 13.2), deco(0xb87f1f, { thin: true }));
    O(px, 10.4, -27.5, 1.02, 1.02, 3.3, 8, paint(brass, { foot: 'metal' })); O(px, 10.1, -27.5, 1.25, 1.25, 0.6, 8, deco(0xb87f1f, { thin: true })); O(px, 14, -33.4, 0.4, 0.34, 1.4, 8, paint(brass, { foot: 'metal' }));
    for (const d of [20, 110]) { const p = thing(px, 15.4, -33.4, d); p(0, d > 90 ? 0.012 : 0, 0, 4, d > 90 ? 0.476 : 0.5, 0.6, paint(MOVE.hook, { foot: 'metal' })); for (const u of [-2, 2]) blob(...p.pt(u, 0.25, 0), 0.5, 0.45, 0.5, deco(MOVE.hook, { thin: true })); } O(px, 15.9, -33.4, 0.5, 0.36, 0.3, 8, deco(brass));
    O(px, -1.3, -27.5, 0.26, 0.66, 11.5, 9, deco(P.water, { mat: 'ice', thin: true, cell: 2.4 })); disc(px, -0.99, -27.5, 0.85, 11, { col: 0xe8f6f8 }, 0.03); // nach unten dünner wie aus jedem Hahn, so verdeckt er niemanden
    for (let i = 0; i < 9; i++) { const a = i / 9 * TAU, r = 0.7 + rnd(0.4); pebble(px + Math.cos(a) * r, -1, -27.5 + Math.sin(a) * r, rnd(0.45, 0.7), rnd(0.18, 0.32), rnd(0.45, 0.7), 0xe8f6f8); }
    sign(31.6, -30.6, 20, 2.7, 1, ['BITTE HAHN', 'ZUDREHEN!'], { y: 9, col: P.white, ink: '#1f5f9a' }); }
  for (const [x, z, s] of [[14.3, -12.4, 1.1], [18.6, -27.6, 1.2], [24, -10.2, 1], [19, -19.4, 1], [26.4, -17.8, 1.2], [42.4, -21.7, 1.2], [44.8, -20.4, 1], [43.6, -10.6, 1.1], [17.6, -23.6, 0.9], [24.6, -20.6, 0.9]]) tuft(x, 0, z, s);
  for (const [x, z, r, h, c] of [[11.9, -27.9, 0.8, 0.95, P.leaf], [17.9, -28.1, 0.8, 0.95, P.pink], [45.6, -25.4, 1, 1, P.leaf], [45.4, -16.4, 0.8, 0.95, P.pink], [24.9, -27.9, 0.6, 0.8, P.pink]]) bush(x, 0, z, r, h, c);

  /* ================================================================ Südosten: Sonnenuhr, Steinfaust, Grabräuber */
  { const x = 20.5, z = 7.4; O(x, -0.2, z, 5.2, 5, 0.52, 18, ruin(P.stone3)); disc(x, 0.32, z, 4.7, 18, { col: P.turq2 }); disc(x, 0.334, z, 4.3, 18, { col: P.stone }); disc(x, 0.348, z, 2.2, 14, { col: P.gold });
    ['XII', '', 'III', '', 'VI', '', 'IX', ''].forEach((t, i) => { const a = i / 8 * TAU, sx = Math.sin(a), sz = -Math.cos(a); if (t) k.labels.push({ text: t, x: x + sx * 3.55, y: 0.37, z: z + sz * 3.55, yaw: 0, tilt: 90, w: 1.6, h: 0.95, ink: '#8a2f1f' }); else disc(x + sx * 3.6, 0.34, z + sz * 3.6, 0.28, 8, { col: P.red }); });
    hull([[x - 0.95, 0.3, z - 3], [x + 0.95, 0.3, z - 3], [x - 0.95, 0.3, z + 2.6], [x + 0.95, 0.3, z + 2.6], [x - 0.95, 2.45, z + 2.6], [x + 0.95, 2.45, z + 2.6]], paint(P.gold, { foot: 'metal' })); for (const s of [-1, 1]) skin([[x + s * 0.95 - 0.1, z - 2.95], [x + s * 0.95 + 0.1, z - 2.95], [x + s * 0.95 + 0.1, z + 2.62], [x + s * 0.95 - 0.1, z + 2.62]], (_, w) => 0.3 + (w - z + 3) * 2.15 / 5.6, { col: P.red }, 0.03);
    sign(14.6, 4.4, -60, 2.9, 0.95, ['GEHT NACH.', 'SEIT 3000 JAHREN'], { col: P.turq2 }); }
  // Steinfaust, Daumen hoch
  { const p = thing(46.6, 0, 9.4, -118), o = ruin(P.stone2), m = deco(P.stone3, { cell: 2 }); O(46.6, -0.4, 9.4, 1.75, 1.55, 1.35, 9, o); O(46.6, 0.35, 9.4, 1.82, 1.8, 0.35, 9, deco(P.turq)); O(46.6, 0.75, 9.4, 1.74, 1.72, 0.16, 9, deco(P.gold));
    p.hull([[-1.2, 0.88, -0.95], [0.95, 0.88, -0.95], [-1.2, 0.88, 0.8], [0.95, 0.88, 0.8], [-1.45, 1.8, -1.1], [1.2, 1.8, -1.1], [-1.45, 1.8, 0.85], [1.2, 1.8, 0.85], [-1.4, 3, -1], [1.05, 3.1, -1], [-1.4, 3, 0.7], [1.05, 3.1, 0.7]], o); for (let i = 0; i < 4; i++) p(0.32, 1.06 + i * 0.52, 0.95, [1.7, 1.95, 1.95, 1.75][i], 0.45, 0.75, m); p(0.32, 1.08, 0.94, 1.62, 1.96, 0.7, ruin(P.stone2));
    p.hull([[-1.45, 2.8, -0.6], [-0.3, 2.8, -0.6], [-1.45, 2.8, 0.7], [-0.3, 2.8, 0.7], [-1.6, 4.5, -0.55], [-0.6, 4.5, -0.55], [-1.6, 4.5, 0.45], [-0.6, 4.5, 0.45], [-1.5, 5.1, -0.35], [-0.9, 5.1, -0.35], [-1.5, 5.1, 0.25], [-0.9, 5.1, 0.25]], o); p(-1.12, 4.12, 0.5, 0.62, 0.66, 0.1, deco(P.pink)); sign(44.4, 12.3, -65, 2.2, 0.8, ['STATIK:', 'PASST SCHON'], { col: P.white, ink: '#2c2a2e' }); }
  // Pick-up der Grabräuber
  { const p = thing(45.2, 0, 17, 28), c = 0xb5482e, wheel = (u, v) => { const n = 9, q = Array.from({ length: n }, (_, i) => [u + Math.cos(i / n * TAU) * 0.46, 0.46 + Math.sin(i / n * TAU) * 0.46]); hull([...q.map(([a, b]) => p.pt(a, b, v - 0.16)), ...q.map(([a, b]) => p.pt(a, b, v + 0.16))], deco(P.black)); }; for (const u of [-1.5, 1.45]) for (const v of [-0.95, 0.95]) wheel(u, v);
    p(0, 0.45, 0, 4.8, 0.72, 1.9, paint(c, { foot: 'metal' })); p(0.75, 1.17, 0, 1.6, 0.95, 1.75, paint(c, { foot: 'metal' })); p(0.77, 1.3, 0, 1.66, 0.6, 1.8, deco(0x274a5c)); p(0.75, 2.1, 0, 1.4, 0.06, 1.5, deco(P.white)); p(2.42, 0.6, 0, 0.1, 0.3, 1.5, deco(P.steel)); for (const v of [-0.7, 0.7]) p(2.44, 0.85, v, 0.1, 0.24, 0.3, deco(0xffe9a8)); for (const v of [-0.9, 0.9]) p(-1.25, 1.15, v, 2.2, 0.35, 0.08, paint(c, { foot: 'metal' })); p(-2.4, 1.15, 0, 0.08, 0.33, 1.7, paint(c, { foot: 'metal' }));
    pot(...p.pt(-0.6, 1.17, 0.4), 0.9, P.gold); pot(...p.pt(-1.9, 1.17, -0.4), 0.8, P.turq2); p.beam([-0.4, 1.35, -0.5], [-2.6, 1.8, -0.1], 0.34, 0.34, { mat: 'carpet', col: P.red, foot: 'sand' }); p(-1.4, 1.17, 0.45, 0.5, 0.75, 0.45, deco(P.gold)); p(-1.4, 1.9, 0.5, 0.4, 0.36, 0.36, deco(P.gold)); for (const u of [-1.52, -1.28]) spike(p.pt(u, 2.24, 0.5), 0.07, p.pt(u, 2.45, 0.5), deco(P.gold));
    sign(41.6, 19.4, 40, 2.4, 0.9, ['NIX ZU SEHEN'], { col: 0xb48a52, ink: '#2c2a2e' }); disc(48.6, 0.01, 14.6, 0.95, 10, { col: P.black }, 0.02); for (let i = 0; i < 8; i++) pebble(48.6 + Math.cos(i / 8 * TAU) * 1.2, 0, 14.6 + Math.sin(i / 8 * TAU) * 1.2, 0.5, 0.34, 0.5, P.camp); shovel(49.8, 0.1, 15.8, 40); for (const v of [-0.22, 0.22]) rope([48.6 + v, -0.1, 14.3], [48.6 + v, 1.1, 13.7], 0.06, P.wood); for (const h of [0.2, 0.55, 0.9]) B(48.36, h, 14.15 - h * 0.45, 48.84, h + 0.06, 14.2 - h * 0.45, deco(P.wood)); }
  crate(41.2, 0, 14.2, 1.2, 20); crate(42.2, 0, 13.4, 0.9, -10); barrel(40.2, 0, 13.2, P.turq);
  for (const [x, z, s] of [[45.2, 25.6, 1.1], [36.4, 25.6, 1], [14.6, 1.8, 0.9], [27.8, 2.4, 0.8], [-33.2, 10.4, 1], [-49.6, 14.8, 1.1]]) cactus(x, 0, z, s);

  /* ================================================================ Boot kieloben am Ufer, das Heck noch im Wasser */
  { const c = Math.cos(19 * rad), e = Math.sin(19 * rad), q = (u, h, v) => [7.8 + v, -0.6 + u * e + h * c, 19.14 - u * c + h * e];
    hull([[-2.6, 0, -0.9], [2.2, 0, -0.9], [-2.6, 0, 0.9], [2.2, 0, 0.9], [3.4, 0.15, 0], [-2.3, 1.15, -0.45], [1.9, 1.15, -0.45], [-2.3, 1.15, 0.45], [1.9, 1.15, 0.45], [2.6, 1.05, 0]].map((a) => q(...a)), { mat: 'wood', col: P.red, foot: 'wood', cell: 1.8 });
    beam(q(-2.3, 1.17, 0), q(1.95, 1.17, 0), 0.16, 0.08, deco(P.white)); for (const v of [-0.8, 0.8]) beam(q(-2.5, 0.36, v), q(2.2, 0.36, v), 0.24, 0.14, deco(P.white)); }

  /* ================================================================ In der Höhle */
  const cy = 0x0a9cc4, mg = 0xb3189f, vi = 0x5227d6, glow = { [cy]: 0x9fe6ff, [mg]: 0xffa6f4, [vi]: 0xc4b0ff };
  for (const [x, z, s, c, n] of [[-32.4, -37.2, 1.7, cy, 4], [-27.2, -37.6, 1.3, mg, 4], [-25.4, -31.3, 1.1, cy, 3], [-18.9, -37.5, 1.8, vi, 4], [-16.8, -31.3, 1.2, mg, 3], [-9.4, -37.5, 1.9, cy, 5], [-7.2, -31.4, 1, vi, 3], [3.6, -37.4, 1.7, mg, 4], [5.4, -31.3, 1.1, cy, 3], [13.6, -37.5, 1.9, cy, 5], [17.6, -31.4, 1.1, vi, 3], [30.6, -37.4, 1.6, mg, 4], [39.6, -37.3, 1.8, cy, 4], [36.4, -37.7, 1.1, vi, 3], [-20.4, -28.7, 1, mg, 3], [-0.2, -28.8, 1.2, cy, 4], [8.6, -28.7, 0.9, vi, 3]]) crystals(x, 0, z, s, c, n, x > 39 || x < -32 || x === 30.6);
  for (const [x, z, c] of [[-30.4, -35.4, cy], [-19.6, -35.6, vi], [-10, -35.6, cy], [3, -35.4, mg], [13.4, -35.6, cy], [37.8, -35.4, cy], [-16.4, -32.6, mg], [-20.4, -28, mg], [-0.2, -28, cy]]) light(x, 2.2, z, glow[c], z > -29 ? 7 : 15, z > -29 ? 8 : 13);
  for (const [x, z, s, c] of [[-28.6, -35, 1.2, cy], [-6.2, -35.8, 1.1, mg], [7, -33.2, 1.2, vi], [-14.6, -36.4, 1, cy], [17.2, -36.6, 1.1, mg], [33.4, -36, 1.2, vi]]) { const p = [x, 6.05, z]; for (let i = 0; i < 3; i++) { const a = i * 2.1; spike([p[0] + Math.cos(a) * 0.3, p[1], p[2] + Math.sin(a) * 0.3], 0.18 * s, [p[0] + Math.cos(a) * 0.5, p[1] - (i ? 0.8 : 1.5) * s, p[2] + Math.sin(a) * 0.5], deco(c, { mat: 'neon', thin: true }), 4); } }
  for (const [x0, x1] of [[-33.2, -4.7], [0.9, 18.4]]) B(x0, -0.1, -38.4, x1, 6, -37.85, rocky(P.violet, { cell: 2.6 })); for (const [x0, x1] of [[-28.5, -20], [-20, -12], [-12, -3], [-3, 4], [4, 11.4], [16.6, 18.4]]) bare(B(x0, 0, -30.95, x1, 6, -30.72, deco(P.violet, { mat: 'strata' })), (n) => n[2] > 0.9);
  for (const [x0, z0, x1, z1, lip, ee] of [[-33.2, -37.9, -20, -30.7], [-20, -37.9, -3.86, -30.7], [0.06, -39, 18.5, -30.7, 0, 0], [-3.86, -34.6, 0.06, -30.7, -1]]) ceiling(x0, z0, x1, z1, 6, deco(P.violet, { mat: 'strata' }), lip, 0.03, ee);
  // Stollen: Holzrahmen vor den Wänden, an den Mundlöchern und Grubenlampen. Nur Optik, der Gang bleibt frei
  const timber = deco(P.wood, { mat: 'bark', thin: true }), lantern = (x, y, z) => { rope([x, y, z], [x, y - 0.55, z], 0.05, P.dark); bare(O(x, y - 1, z, 0.2, 0.1, 0.46, 5, deco(0xd08a00, { mat: 'neon', thin: true })), (n) => n[1] > 0.9); light(x, y - 1.2, z, 0xffc27a, 7, 9); };
  for (const x of [-15.9, -8.1, 1.9, 11.15, 18.15]) {
    for (const [z, m] of [[-37.87, 1], [-30.93, -1]]) { bare(B(x - 0.2, -0.05, Math.min(z, z + m * 0.28), x + 0.2, 5.5, Math.max(z, z + m * 0.28), timber), (n) => Math.abs(n[1]) > 0.9 || n[2] * m < -0.9); bare(beam([x, 4.2, z + m * 0.15], [x, 5.6, z + m * 1.55], 0.24, 0.24, timber), (n) => Math.abs(n[0]) < 0.1 && n[1] * n[2] * m > 0); }
    bare(B(x - 0.22, 5.5, -37.9, x + 0.22, 5.96, -30.9, timber), (n) => n[1] > 0.9 || Math.abs(n[2]) > 0.9);
  }
  for (const [x0, x1, z] of [[-33.2, -28.6, -29.3], [11.5, 16.5, -29]]) {
    for (const [x, m] of [[x0, 1], [x1, -1]]) { bare(B(Math.min(x, x + m * 0.3), -0.05, z - 0.3, Math.max(x, x + m * 0.3), 5.4, z + 0.2, timber), (n) => Math.abs(n[1]) > 0.9 || n[0] * m < -0.9); bare(beam([x + m * 0.15, 4, z], [x + m * 1.6, 5.45, z], 0.24, 0.24, timber), (n) => Math.abs(n[2]) < 0.1 && n[1] * n[0] * m > 0); }
    bare(B(x0 - 0.3, 5.35, z - 0.35, x1 + 0.3, 5.9, z + 0.28, timber), (n) => n[1] > 0.9 && z > 0);
  }
  for (const [x, y, z] of [[-15.9, 5.5, -34.6], [1.9, 5.5, -33.4], [18.15, 5.5, -34.4], [-30.9, 5.35, -29.3], [14, 5.35, -29]]) lantern(x, y, z);
  // Höhlenmalerei: ein Hase als Daumenkino, bunte Hände und warum man hier nichts anleckt
  { const f = mural([-16.4, -30.95], [-28.4, -30.95]), g = mural([-33, -37.85], [18, -37.85]), v = mural([11, -30.95], [4, -30.95]);
    [[2, 0], [2.95, 24], [3.4, 0], [2.95, -24], [2, 0]].forEach(([y, deg], i) => rabbit(f, 10.2 - i * 2.15, y, 0.8, -1, deg)); for (let i = 0; i < 9; i++) { const t = i / 8; f.dot(10.2 - t * 8.6, 0.95 + 5.6 * t * (1 - t), 0.08, P.gold, 0.03, 5); }
    g.dot(3, 3.6, 1.35, P.red, 0.02, 14); g.dot(3, 3.6, 1.1, P.white, 0.04, 14); g([[3.2, 2.95], [3.6, 2.95], [3.75, 3.75], [3.42, 4.25], [3.08, 3.8]], 0x2aa7cf, 0.06); g.dot(2.45, 3.6, 0.46, 0xd9a27a, 0.06, 9); g.dot(2.58, 3.76, 0.07, P.black, 0.08, 6); g.line(0.17, P.pink, 0.08, [2.7, 3.42], [3.2, 3.5]); g.line(0.2, P.red, 0.1, [2.1, 4.5], [3.9, 2.7]);
    const hand = (q, u, y, s, col, deg, m = 1) => { const c = Math.cos(deg * rad) * s, e = Math.sin(deg * rad) * s, at = ([a, b]) => [u + m * a * c - b * e, y + m * a * e + b * c]; q([[-0.2, -0.28], [0.18, -0.28], [0.26, 0.12], [-0.24, 0.16]].map(at), col); for (const [a, b, h, i] of [[-0.19, 0.12, -0.3, 0.5], [-0.05, 0.14, -0.07, 0.64], [0.07, 0.14, 0.12, 0.62], [0.2, 0.1, 0.31, 0.46], [0.2, -0.16, 0.5, 0.04]]) q.line(0.1 * s, col, 0.03, at([a, b]), at([h, i])); };
    hand(v, 1.6, 2.6, 1.3, P.turq, 12); hand(v, 2.9, 3.3, 1.2, P.gold, -14, -1); hand(v, 4.3, 2.5, 1.4, P.pink, 6); hand(g, 39.4, 2.9, 1.3, P.gold, 10); hand(g, 40.8, 3.5, 1.1, P.turq, -12, -1); }
  // Lorenbahn
  { const L = [[-31, -31.4], [-28.6, -33.4], [-24, -34], [-18.6, -35.4], [-13.6, -36.2], [-9.4, -34.4], [-6, -32.9], [2.6, -32.6], [8, -32.6], [12.6, -33.8]]; for (let i = 0; i + 1 < L.length; i++) { const [a, b] = [L[i], L[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (const s of [-0.42, 0.42]) beam([a[0] - d[1] * s, 0.09, a[1] + d[0] * s], [b[0] - d[1] * s, 0.09, b[1] + d[0] * s], 0.09, 0.1, deco(P.steel, { thin: true, cell: 9 })); for (let t = 0.7; t < l; t += 1.7) bare(R(a[0] + d[0] * t, 0, a[1] + d[1] * t, 0.26, 0.03, 1.3, Math.atan2(-d[1], d[0]) / rad, deco(P.wood2, { thin: true })), (n) => n[1] < 0.9); }
    const c = thing(-16.4, 0, -35.8, 9); c(0, 0.35, 0, 1.7, 0.85, 1.15, paint(P.steel, { foot: 'metal', cell: 3 })); for (const [u, v] of [[-0.5, -0.45], [0.5, -0.45], [-0.5, 0.45], [0.5, 0.45]]) c(u, 0.08, v, 0.4, 0.4, 0.12, deco(P.black)); crystals(-16.4, 1.15, -35.8, 0.7, mg, 4);
    const e = thing(12.8, 0, -33.8, -14); e(0, 0, 0, 0.3, 0.9, 1.5, paint(P.red, { foot: 'metal' })); e(-0.17, 0.35, 0, 0.06, 0.3, 1.4, deco(P.white)); }
  sign(-34.2, -28.2, 40, 2.6, 0.95, ['KRISTALLE', 'NICHT LECKEN'], { col: 0x5a3a78 }); sign(10.4, -28, -20, 2.4, 0.8, ['KOPF', 'EINZIEHEN'], { col: 0x5a3a78 });
  for (const [x, z, s] of [[19.4, -33.2, 1.1], [28.6, -32, 1.2], [23.8, -31, 1], [25.8, -34.2, 0.8], [21.6, -31.6, 0.8]]) tuft(x, 0, z, s, P.leaf); bush(28.8, 0, -34, 0.7, 1.1, P.leaf2); bush(19, 0, -31.4, 0.6, 0.9, P.pink); vines('z', -37, -30, 18.5, 9, 1, 6, 3); vines('z', -37, -30, 29.5, 9, -1, 6, 3);

  /* ================================================================ In der Grabkammer */
  for (const [x, z, nx, nz] of [[10.95, 34, -1, 0], [3.4, 28.75, 0, 1], [-8.6, 28.75, 0, 1], [-10.95, 34.6, 1, 0], [5.6, 38.2, 0, -1]]) torch(x, 2.6, z, nx, nz, 11, 13);
  for (const [x0, z0, x1, z1, lip] of [[-11, 28.7, -6.06, 39], [-2.34, 28.7, 11, 39], [-6.06, 28.7, -2.34, 34.4, 1]]) ceiling(x0, z0, x1, z1, 4.6, deco(P.navy), lip); stars(-10.6, 29.2, 10.6, 34, 4.49, 26); stars(-1.6, 34, 10.6, 37.6, 4.49, 10);
  for (const [x0, x1] of [[-6.8, 2.2], [4.6, 10.2]]) B(x0, 0.9, 28.66, x1, 3.3, 28.78, deco(P.turq2, { mat: 'glyph', cell: 2, thin: true })); B(-0.8, 0.9, 37.84, 4.4, 3.3, 37.98, deco(P.red, { mat: 'glyph', cell: 2, thin: true }));
  for (const x of [-9.2, 2.2, 8]) for (const z of [31.6]) { O(x, 0, z, 0.62, 0.52, 4.6, 8, ruin(P.stone)); O(x, 0, z, 0.78, 0.72, 0.35, 8, deco(P.gold)); O(x, 4.05, z, 0.56, 0.86, 0.5, 8, deco(P.turq)); }
  for (const [x, z, d, c] of [[4.9, 35.2, 90, P.turq], [0.7, 34.8, 90, P.gold]]) { const p = thing(x, 0, z, d); p(0, 0, 0, 2.8, 1, 1.3, ruin(P.stone3)); p(0, 0.25, 0, 2.86, 0.3, 1.36, deco(c)); p(c === P.gold ? 0.9 : 0, 1, c === P.gold ? 0.5 : 0, 2.6, 0.2, 1.1, deco(P.stone)); }
  { const p = thing(9.4, 0, 36.4, -150); lounger(9.4, 0, 36.2, 215, P.pink); p.beam([0, 0.55, 0.35], [0, 0.45, -0.35], 0.42, 0.3, deco(P.bone)); p.beam([0, 0.5, 0.35], [0, 1.05, 0.8], 0.46, 0.3, deco(P.bone)); p(0, 1.05, 0.86, 0.36, 0.4, 0.36, deco(P.bone)); p(0, 1.22, 0.66, 0.4, 0.12, 0.08, deco(P.black)); O(8.4, 0, 35.6, 0.3, 0.3, 0.55, 7, deco(P.wood2)); O(8.4, 0.55, 35.6, 0.08, 0.14, 0.24, 6, deco(P.orange)); parasol(9.9, 0, 37, 1.2, 2.3, P.turq); }
  { const p = thing(-8.9, 0, 36.6, 160); p(0, 0, 0, 1.6, 0.75, 1, { mat: 'wood', col: P.wood2, foot: 'wood', cell: 2 }); for (const u of [-0.6, 0.6]) p(u, 0, 0, 0.14, 0.8, 1.06, deco(P.gold)); p.beam([0, 0.8, -0.5], [0, 1.6, -0.85], 1.6, 0.14, deco(P.wood2, { mat: 'wood' })); p(0, 0.72, 0, 1.4, 0.06, 0.8, deco(P.black)); sign(-9.7, 35, 35, 2.1, 0.85, ['SCHATZ WEG.', 'SORRY.'], { col: 0xb48a52, ink: '#fff3d6' }); for (let i = 0; i < 6; i++) disc(-8.2 + rnd(-1, 1), 0.01, 35.4 + rnd(-0.8, 0.4), 0.13, 7, { col: P.gold }); }
  text('FEIERABEND', 9.6, 2.5, 38.27, 177, 2.6, 0.4, '#e9d9a8'); B(-5.6, 3.62, 34.3, -2.8, 4.18, 34.38, deco(0x1f9a5a)); for (const x of [-5.3, -3.1]) rope([x, 4.18, 34.34], [x, 4.6, 34.34], 0.05, P.dark); text('NOTAUSGANG', -4.2, 3.9, 34.29, 180, 2.6, 0.4);

  /* ================================================================ Bemalte Wände: Wandläufe, Gebrauchsanweisung, Reliefs */
  { const trim = (x0, y0, z0, x1, y1, z1) => B(x0, y0, z0, x1, y1, z1, deco(P.gold, { cell: 7 })), glyph = (x0, y0, z0, x1, y1, z1, c = P.turq2) => B(x0, y0, z0, x1, y1, z1, deco(c, { mat: 'glyph', cell: 2.4, thin: true })), run = { decor: true, cell: 2.4 };
    arrows(-16.9, 0.5, 27.42, 11.9, 5, 27.6, 'w', run); trim(-17, 5, 27.36, 12, 5.25, 27.6); trim(-17, 0.25, 27.36, 12, 0.5, 27.6); glyph(-16.9, 5.9, 27.4, 11.9, 7.2, 27.6);
    B(-52.8, -0.5, -28.5, -51.45, 6.8, -4.2, ruin(P.stone2, { cell: 2.2 })); arrows(-51.6, 0.5, -28.3, -51.42, 5, -4.4, 'n', run); trim(-51.6, 5, -28.47, -51.36, 5.25, -4.23); trim(-51.6, -0.05, -28.47, -51.36, 0.5, -4.23); glyph(-51.6, 5.5, -28.4, -51.4, 6.6, -4.3);
    B(16.9, 6.6, -39, 31.1, 14.4, -37.4, ruin(P.stone2, { cell: 2.2 })); arrows(17, 9.2, -37.5, 31, 13.5, -37.32, 'e', run); trim(16.9, 13.5, -37.5, 31.1, 13.75, -37.26); trim(16.9, 8.95, -37.5, 31.1, 9.2, -37.26);
    B(51.4, -0.5, 2.35, 53.2, 6.8, 26.75, ruin(P.stone2, { cell: 2.2 })); arrows(51.32, 0.5, 4.4, 51.5, 5, 25.6, 's', run); trim(51.26, 5, 4.2, 51.5, 5.25, 25.8); trim(51.26, -0.05, 4.2, 51.5, 0.5, 25.8); glyph(51.3, 5.5, 4.3, 51.5, 6.6, 25.7);
    for (const [x0, y0, z0, x1, y1, z1, c] of [[2, 10.6, -38.4, 14.4, 12.8, -37.75, P.turq2], [14, 10.4, 37.75, 27, 12.6, 38.5, P.turq2], [-34, 10.4, 37.75, -25, 12.6, 38.6, P.red], [-52.4, 8.4, -24, -51.3, 10.6, -9, P.red], [51.75, 10.4, 8, 53, 12.6, 20, P.turq2]]) { B(x0, y0, z0, x1, y1, z1, { mat: 'glyph', col: c, cell: 2.4 }); trim(x0 - 0.05, y0 - 0.25, z0 - 0.05, x1 + 0.05, y0, z1 + 0.05); trim(x0 - 0.05, y1, z0 - 0.05, x1 + 0.05, y1 + 0.25, z1 + 0.05); }
    // Comic der Ahnen: so bewegt man sich hier
    B(-31.2, 8.9, -38.8, -9.8, 14.1, -37.5, ruin(P.stone3, { cell: 2.2 })); trim(-31.3, 13.7, -37.6, -9.7, 13.95, -37.44); trim(-31.3, 9.7, -37.6, -9.7, 9.95, -37.44);
    const comic = mural([0, -37.5], [1, -37.5]), ln = (c, w, ...pts) => comic.line(w, c, c === P.turq2 ? 0.02 : c === P.gold ? 0.045 : 0.07, ...pts), dot = (x, y, r, c, n = 8) => comic.dot(x, y, r, c, c === P.gold ? 0.045 : 0.07, n);
    const man = (x, y, deg, s, legs, arms) => { const c = Math.cos(deg * rad) * s, e = Math.sin(deg * rad) * s, q = ([u, v]) => [x + u * c - v * e, y + u * e + v * c], col = 0x7a2418; ln(col, 0.26, q([0, 0]), q([0, 0.85])); dot(...q([0, 1.16]), 0.26 * s, col); for (const l of legs) ln(col, 0.17, q([0, 0.02]), ...l.map(q)); for (const a of arms) ln(col, 0.14, q([0, 0.72]), ...a.map(q)); };
    ln(P.turq2, 0.14, [-30.6, 10.2], [-28.4, 10.2], [-28.4, 10.6], [-27.2, 10.6]); man(-28.7, 11.5, -8, 1, [[[0.45, -0.25], [0.2, -0.65]], [[-0.4, -0.3], [-0.75, -0.55]]], [[[0.55, 1]], [[-0.55, 1.05]]]); for (const x of [-30.2, -29.7]) ln(P.gold, 0.1, [x, 10.9], [x + 0.25, 11.3], [x + 0.5, 11.3], [x + 0.75, 10.9]);
    ln(P.turq2, 0.16, [-26.4, 12.9], [-22.8, 10.4], [-22, 10.4]); man(-24.6, 11.95, 32, 1, [[[0.55, -0.05], [1.05, -0.3]], [[0.5, 0.15], [1, 0.05]]], [[[-0.45, 0.45]], [[0.4, 1]]]); for (const h of [0, 0.35, 0.7]) ln(P.gold, 0.09, [-26.3, 13.2 + h * 0.4 - 0.1], [-25.5, 12.7 + h * 0.4]);
    ln(P.turq2, 0.3, [-18.4, 10.2], [-18.4, 13.4]); man(-19.1, 11.3, 62, 1, [[[0.4, -0.35], [0.35, -0.7]], [[-0.35, -0.3], [-0.1, -0.72]]], [[[0.5, 0.45]], [[-0.45, 0.95]]]); for (const h of [10.4, 10.9]) ln(P.gold, 0.09, [-19.6, h], [-19.1, h + 0.3], [-18.7, h + 0.1]);
    dot(-14.7, 13, 0.42, P.gold, 10); ln(0x7a2418, 0.07, [-14.9, 12.8], [-16.2, 11.95]); man(-16.6, 10.9, -28, 1, [[[-0.2, -0.5], [-0.6, -0.75]], [[0.15, -0.5], [-0.15, -0.9]]], [[[0.15, 1.15]], [[-0.5, 0.5]]]);
    ln(P.turq2, 0.16, [-13.9, 10.35], [-13.3, 10.6], [-12.7, 10.35], [-12.1, 10.6], [-11.5, 10.35], [-10.9, 10.6], [-10.3, 10.35]); man(-12.1, 12.7, 168, 1, [[[0.4, -0.35], [0.8, -0.2]], [[-0.4, -0.3], [-0.55, -0.75]]], [[[0.6, 0.95]], [[-0.6, 0.9]]]); text('ANLEITUNG DER AHNEN', -24.4, 9.35, -37.46, 0, 9.6, 0.62, '#7a2418'); text('NICHT SO.', -11.9, 9.35, -37.46, 0, 2.4, 0.5, '#b2301f'); }

  // Schleichweg hinter dem Obelisken: Baustellen-Lichterkette, ein paar Kristalle wachsen schon durch den Fels
  { const z = -28.75, P0 = [[-23.4, 3.7], [-16.8, 3.4], [-10.4, 3.7], [-3.6, 3.3], [3.2, 3.7], [10.4, 3.5]]; for (const [x, y] of P0) rope([x, y, z - 0.6], [x, y, z + 0.03], 0.1, P.steel); for (let i = 0; i < 5; i++) { const [a, b] = [P0[i], P0[i + 1]], at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - 2.6 * t * (1 - t), z]; for (const t of [0, 0.25, 0.5, 0.75]) rope(at(t), at(t + 0.25), 0.05, P.dark); for (const t of [0.125, 0.375, 0.625, 0.875]) { const e = at(t); spike([e[0], e[1] - 0.02, z], 0.12, [e[0], e[1] - 0.3, z], deco(i % 2 ? 0xd0a000 : 0xc87800, { mat: 'neon', thin: true }), 3, true); } const c = at(0.5); light(c[0], c[1] - 0.5, z + 0.7, 0xffc27a, 6, 9); }
    mural([-24, -29], [-12, -29.2]).text('PSST!', 6.2, 1.75, 3, 0.8, '#ffe9a8'); }
  // Fünf Gottheiten hinter der Säulenreihe
  { const L = [[44, 31], [34, 31.4], [24, 30.8], [12, 31]], wz = (x) => { const i = x > 34 ? 0 : x > 24 ? 1 : 2; return L[i][1] + (L[i + 1][1] - L[i][1]) * (x - L[i][0]) / (L[i + 1][0] - L[i][0]); }, W = P.white, K = P.black, G = P.gold, y = 3.45, u = 1.75;
    [
      [39.4, P.navy, 'CHEFIN', (f) => { for (let i = 0; i < 8; i++) { const a = i / 8 * TAU, c = Math.cos(a), e = Math.sin(a); f([[u + c * 0.85 - e * 0.24, y + e * 0.85 + c * 0.24], [u + c * 0.85 + e * 0.24, y + e * 0.85 - c * 0.24], [u + c * 1.5, y + e * 1.5]], i % 2 ? P.orange : G); } f.dot(u, y, 0.85, G, 0.06, 12); for (const m of [-1, 1]) f.dot(u + m * 0.28, y + 0.16, 0.09, K, 0.09, 6, 0.17); f.line(0.1, K, 0.09, [u - 0.4, y - 0.2], [u - 0.16, y - 0.42], [u + 0.16, y - 0.42], [u + 0.4, y - 0.2]); }],
      [34.8, P.turq2, 'GOTT DES HÜPFENS', (f) => { const v = y - 0.1; rabbit(f, u, v); for (let i = 0; i < 5; i++) { const t = i / 4 * 2 - 1; f.dot(u + t * 1.3 - 0.05, v - 1.25 + (1 - t * t) * 0.42, 0.1, G, 0.03, 6); } }],
      [29.9, P.red, 'SIEHT CAMPER', (f) => { f([[u - 1.2, y], [u - 0.65, y + 0.42], [u, y + 0.55], [u + 0.65, y + 0.42], [u + 1.2, y], [u + 0.65, y - 0.36], [u, y - 0.47], [u - 0.65, y - 0.36]], W); f.dot(u, y + 0.04, 0.42, P.turq, 0.06, 10); f.dot(u, y + 0.04, 0.19, K, 0.09, 8); f.line(0.2, G, 0.03, [u - 1.35, y + 0.5], [u - 0.7, y + 0.95], [u + 0.2, y + 1.08], [u + 1.35, y + 0.75]); f.line(0.17, G, 0.03, [u + 0.12, y - 0.55], [u + 0.28, y - 1.3]); f.line(0.17, G, 0.03, [u - 0.4, y - 0.5], [u - 0.95, y - 1.05], [u - 1.4, y - 0.95], [u - 1.3, y - 0.7]); }],
      [24.9, P.turq2, 'GOTT DER PAUSEN', (f) => { f([[u - 1.05, y - 0.1], [u + 0.5, y - 0.1], [u + 0.6, y + 0.4], [u - 1.05, y + 0.36]], G); for (const e of [-0.65, 0.1]) f.dot(u + e, y + 0.44, 0.36, G, 0.06, 9, 0.44); f.line(0.26, G, 0.03, [u + 0.45, y + 0.12], [u + 0.98, y + 0.25], [u + 1.1, y + 0.95]); f([[u + 0.95, y + 0.85], [u + 1.5, y + 0.78], [u + 1.52, y + 1], [u + 1, y + 1.2]], G); f.dot(u + 1.15, y + 1.03, 0.06, K, 0.09, 6); for (const [a, b] of [[-0.95, -1.02], [-0.72, -0.62], [0.25, 0.15], [0.45, 0.55]]) f.line(0.14, G, 0.03, [u + a, y], [u + b, y - 1.2]); f([[u - 0.5, y + 0.2], [u - 0.05, y + 0.2], [u + 0.02, y - 0.35], [u - 0.57, y - 0.35]], P.red, 0.09); f.line(0.09, G, 0.03, [u - 1.02, y + 0.25], [u - 1.35, y - 0.35]); }],
      [19.9, P.navy, 'ECHTE CHEFIN', (f) => { f([[u - 0.6, y - 1.2], [u + 0.45, y - 1.2], [u + 0.5, y - 0.5], [u + 0.36, y + 0.4], [u - 0.02, y + 0.42], [u - 0.52, y - 0.35]], W); f([[u - 0.02, y + 0.4], [u + 0.56, y + 0.4], [u + 0.72, y + 0.74], [u + 0.56, y + 1.06], [u, y + 1.06], [u - 0.14, y + 0.74]], W, 0.06); for (const [a, b] of [[-0.06, -0.1], [0.38, 0.68]]) f([[u + a, y + 1], [u + a + 0.26, y + 1], [u + b, y + 1.42]], W); f.line(0.17, W, 0.03, [u - 0.5, y - 1.1], [u - 1.05, y - 0.95], [u - 1.15, y - 0.2], [u - 0.9, y + 0.1]); f.line(0.13, G, 0.09, [u - 0.03, y + 0.36], [u + 0.46, y + 0.34]); f.line(0.08, K, 0.09, [u - 0.12, y + 0.84], [u + 0.7, y + 0.84]); for (const e of [0.12, 0.5]) f([[u + e - 0.16, y + 0.84], [u + e + 0.16, y + 0.84], [u + e + 0.1, y + 0.62], [u + e - 0.1, y + 0.62]], K, 0.09); f.dot(u - 0.95, y + 0.95, 0.28, G, 0.03, 9); }],
    ].forEach(([x, col, name, draw]) => { const f = mural([x + 1.75, wz(x + 1.75)], [x - 1.75, wz(x - 1.75)], 0.42); f.plate(0, 0.9, 3.5, 5.5, col); f.core(0.03, 0.93, 3.47, 5.47, 0.19); draw(f); f.text(name, 1.75, 1.42, 3.1, 0.42, '#ffe9a8'); }); }
  // Über der Rampe zum Südwestband: Käfer rollt Sonne
  { const f = mural([-17.7, 32], [-23.7, 32], 0.12), W = P.white; f.plate(0, 3.4, 6, 7.4, P.turq2); f.line(0.2, P.gold, 0.02, [0.5, 4.3], [5.6, 6]); f.dot(4.1, 6.28, 0.72, P.gold, 0.04, 12); f.dot(4.1, 6.28, 0.42, P.orange, 0.07, 10); f([[1.9, 4.95], [2.3, 4.85], [3.1, 5.2], [3.35, 5.65], [3.05, 5.95], [2.5, 5.85], [1.95, 5.4]], P.navy, 0.04); f.dot(3.35, 5.85, 0.24, P.black, 0.07, 8); f.line(0.06, W, 0.09, [2.1, 5.15], [3.2, 5.75]); for (const [a, b, c, d] of [[2.2, 4.95, 2.5, 4.6], [2.8, 5.1, 3.1, 4.85], [3.3, 5.8, 3.6, 6.3], [2.1, 5.3, 1.6, 5.1]]) f.line(0.1, P.black, 0.03, [a, b], [c, d]); f.text('IMMER BERGAUF', 3, 3.86, 4.6, 0.42, '#ffe9a8'); }
  // Über dem Lager im Südosten: der Stammbaum der Hasen, die Enkel passen kaum noch aufs Blatt
  { const f = mural([44.6, 38.6], [32, 38.06]), head = (u, y, s, eyes) => { f.dot(u, y, s, P.white, 0.06, eyes ? 8 : 7); for (const m of [-1, 1]) { f([[u + m * s * 0.12, y + s * 0.7], [u + m * s * 0.78, y + s * 0.5], [u + m * s * (eyes ? 1 : 0.8), y + s * 2.3], ...(eyes ? [[u + m * s * 0.42, y + s * 2.4]] : [])], P.white); if (eyes) f.dot(u + m * s * 0.38, y + s * 0.1, s * 0.16, P.black, 0.09, 5); } };
    f.plate(1, 9.7, 9.6, 14.2, P.turq2); f.core(1.03, 9.73, 9.57, 14.17, -0.02, -0.08).clip = true; for (const u of [4.5, 6.1]) head(u, 12.85, 0.36, true); for (const m of [-0.13, 0.13]) f.dot(5.3 + m, 12.98, 0.18, P.pink, 0.03, 7); f([[5.02, 12.9], [5.58, 12.9], [5.3, 12.58]], P.pink, 0.03);
    f.line(0.08, P.gold, 0.03, [2.3, 12.08], [2.3, 12.25], [8.3, 12.25], [8.3, 12.08]); f.line(0.08, P.gold, 0.03, [5.3, 12.48], [5.3, 12.25]); for (const u of [4.3, 6.3]) f.line(0.08, P.gold, 0.03, [u, 12.25], [u, 12.08]);
    for (const u of [2.3, 4.3, 6.3, 8.3]) { head(u, 11.3, 0.3, true); f.line(0.08, P.gold, 0.03, [u, 10.94], [u, 10.78]); f.line(0.08, P.gold, 0.03, [u - 0.5, 10.78], [u + 0.5, 10.78]); for (const m of [-0.5, 0.5]) head(u + m, 10.25, 0.21); }
    for (let i = 0; i < 16; i++) for (const m of [-1, 1]) { const u = 1.42 + i * 0.517; f([[u + m * 0.02, 9.74], [u + m * 0.13, 9.74], [u + m * 0.15, 10.02 - i % 3 * 0.03]], P.white); }
    f.text('STAMMBAUM', 2.7, 13.6, 2.6, 0.46, '#ffe9a8'); f.text('BLATT 1 VON 9000', 7.98, 13.6, 2.8, 0.4, '#ffe9a8'); }

  // Abfluss: hier verschwindet der Fluss im Fels
  B(-52.8, -2.4, 17.2, -51.5, 1.7, 26, paint(P.black, { cell: 1.1, foot: 'metal' })); for (let i = 0; i < 9; i++) { const a = i / 8 * Math.PI, z = 21.6 - Math.cos(a) * 4.7, y = -0.6 + Math.sin(a) * 2.7; R(-51.6, y - 0.52, z, i % 2 ? 0.9 : 0.78, 1.15, 1.35, 0, deco(i % 2 ? P.stone : P.stone2, { mat: 'ruin', thin: true })); } for (let i = 0; i < 7; i++) B(-51.52, -2.2, 18.4 + i * 1.05, -51.38, 1.5 - Math.abs(i - 3) * 0.24, 18.52 + i * 1.05, deco(P.steel)); text('ABFLUSS', -51.07, 2.62, 21.6, 90, 2.4, 0.6, '#fff3d6'); B(-51.35, 2.25, 20.2, -51.08, 3, 23, deco(P.blue));

  /* ================================================================ Oben auf den Felsbändern */
  // Siegerpodest vor der Tempelkulisse
  B(-0.75, 9, 28.75, 0.75, 9.9, 29.95, ruin(P.stone3)); B(-0.8, 9.55, 28.7, 0.8, 9.78, 30, deco(P.gold)); for (const x of [-1.62, 1.62]) { B(x - 0.75, 9, 28.8, x + 0.75, 9.14, 29.9, ruin(P.stone3)); B(x - 0.79, 9.03, 28.76, x + 0.79, 9.09, 29.94, deco(P.turq)); } text('1', 0, 9.3, 29.96, 0, 0.5, 0.46, '#8a2f1f'); for (const [x, c] of [[-3.2, P.red], [3.2, P.turq]]) { beam([x, 9, 28.95], [x, 12.6, 28.95], 0.12, 0.12, deco(P.wood2)); B(x - 0.5, 10.6, 28.92, x + 0.5, 12.4, 28.98, deco(c, { thin: true })); B(x - 0.5, 11.2, 28.9, x + 0.5, 11.5, 29, deco(P.gold, { thin: true })); }
  const scope = (x, y, z, deg) => { const p = thing(x, y, z, deg); for (const [u, v] of [[0.35, 0.3], [-0.35, 0.3], [0, -0.4]]) rope(p.pt(0, 1.1, 0), p.pt(u, 0, v), 0.06, P.wood2); p.beam([0, 1.15, 0.4], [0, 1.4, -0.6], 0.2, 0.2, deco(P.gold)); };
  scope(-9.4, 9, 28.9, 10); sign(-12.6, 29.4, 20, 2.6, 0.95, ['SCHÖN HIER.', 'SPRING!'], { y: 9 }); lounger(-14.6, 9, 30.6, 170, P.turq); lounger(-13, 9, 31.2, 190, P.red); parasol(-13.8, 9, 32.2, 1.5, 2.7, P.gold); rock(11.8, 8.8, 32, 1.7, 3.6, { mat: 'strata', col: P.rock2 }); B(3.2, 9, 32, 5.6, 10.25, 32.6, ruin(P.stone2)); rock(-8.6, 8.8, 31, 1.6, 3.4, { mat: 'strata', col: P.rock2 });
  for (const [x, z, h] of [[15.6, 33, 2.6], [18.6, 32.6, 1.2], [21.6, 33.2, 3.1], [24.6, 32.8, 1.9]]) { O(x, 8.9, z, 0.62, 0.55, h + 0.1, 8, ruin(P.stone)); O(x, 9, z, 0.82, 0.78, 0.25, 8, deco(P.stone2)); } beam([17, 9.5, 35.8], [21, 9.5, 36.4], 1, 1, ruin(P.stone)); tent(30.6, 34.6, 95, 3.6, 3.2, 1.45, P.gold, 9); crate(33.8, 9, 36.4, 1.2, 20); crate(34.4, 9, 33.4, 1, -15); sign(38.4, 32.4, 10, 2.4, 0.9, ['BRÜCKE:', 'MAX. 1 KAMEL'], { y: 9, col: P.gold, ink: '#3a1d10' });
  // Waschtag bei den Mumien
  { const z = 36.5, X0 = [-27.6, -22.2, -16.8], sag = (x) => { const t = (x + 27.6) % 5.4 / 5.4; return 11.55 - 1.7 * t * (1 - t); }, hang = (x, w, l, col, o, d = 0.02) => bare(B(x - w / 2, sag(x) - l, z - d, x + w / 2, sag(x) + 0.03, z + d, deco(col, { thin: true, ...o })), (n) => Math.abs(n[2]) < 0.9);
    for (const x of X0) rope([x, 8.9, z], [x, 11.75, z], 0.13, P.wood2); for (let i = 0; i < 2; i++) for (let j = 0; j < 4; j++) { const a = X0[i] + 5.4 * j / 4, b = a + 1.35; rope([a, j ? sag(a) : 11.55, z], [b, j < 3 ? sag(b) : 11.55, z], 0.05, P.dark); }
    for (const [x, l] of [[-27, 1.7], [-26.5, 1.3], [-23.4, 1.6], [-21.5, 1.8], [-19.1, 1.4], [-17.4, 1.65]]) hang(x, 0.24, l, P.bone); hang(-25.4, 1, 0.42, P.pink); for (const u of [-0.29, 0.29]) hang(-25.4 + u, 0.42, 0.72, P.pink, {}, 0.012); for (const x of [-24.4, -24.05]) hang(x, 0.2, 0.75, P.turq); hang(-20.3, 1.2, 1.35, P.red, { mat: 'stripes', dir: 90 });
    for (const x of [-18.5, -18.15]) hang(x, 0.2, 0.75, P.gold); O(-21, 9, 35.7, 0.42, 0.55, 0.5, 8, deco(P.wood)); blob(-21, 9.5, 35.7, 0.46, 0.22, 0.46, deco(P.bone)); sign(-15, 35.9, 14, 2.6, 0.95, ['MUMIENWÄSCHE,', 'BITTE 30 GRAD'], { y: 9, col: P.blue }); }
  // Südostecke: kleiner Schrein mit Goldkatze
  { B(47.2, 9, 34, 50.4, 9.45, 37.2, ruin(P.stone3)); for (const x of [47.7, 49.9]) for (const z of [34.5, 36.7]) B(x - 0.25, 9.45, z - 0.25, x + 0.25, 12.2, z + 0.25, paint(P.turq)); B(46.9, 12.2, 33.7, 50.7, 12.6, 37.5, ruin(P.stone2)); B(47.6, 12.6, 34.4, 50, 13, 36.8, deco(P.gold)); O(48.8, 9.45, 35.6, 0.55, 0.5, 0.7, 8, deco(P.stone)); blob(48.8, 10.6, 35.6, 0.34, 0.5, 0.34, deco(P.gold)); blob(48.8, 11.2, 35.5, 0.28, 0.26, 0.28, deco(P.gold)); for (const u of [-0.16, 0.16]) spike([48.8 + u, 11.35, 35.5], 0.1, [48.8 + u * 1.4, 11.65, 35.5], deco(P.gold), 3, true); }
  // Südwestecke: Quelle des Aquädukts. Das Becken läuft über, die Rinne im Sand zeigt den Weg nach Norden
  { const w = { col: 0x3fa9bd }, strip = (u0, v0, u1, v1, o, h = 0.02) => skin([[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([u, v]) => { const [x, , z] = aq.pt(u, 0, v); return [x, z]; }), () => 9, o, h); strip(-0.75, -0.14, 0.75, 5.4, w); for (const m of [-1, 1]) for (let i = 0; i < 4; i++) strip(m * 0.8, 0.2 + i * 1.3, m * (1.2 + i % 2 * 0.14), 1.4 + i * 1.3, { mat: 'ruin', col: i % 2 ? P.stone2 : P.stone }, 0.05);
    skin(box2(-44.1, 31.58, -42.7, 32.1), () => 9.5, w); B(-44.1, 9, 31.5, -42.7, 9.51, 31.64, deco(P.water, { mat: 'ice', thin: true }));
    for (const [x, z, a] of [[-37.2, 29.5, 0.1], [-38.8, 29, 0.5], [-40.1, 27.8, 0.8]]) skin([[-0.6, -0.45], [0.55, -0.5], [0.6, 0.45], [-0.5, 0.5]].map(([u, v]) => [x + u * Math.cos(a) + v * Math.sin(a), z - u * Math.sin(a) + v * Math.cos(a)]), () => 9, { mat: 'ruin', col: a > 0.3 && a < 0.7 ? P.stone2 : P.stone }, 0.03); }
  { B(-46.4, 9, 31.6, -40.6, 9.5, 36.5, ruin(P.stone)); skin(box2(-45.9, 32.1, -41.1, 36), () => 9.5, { mat: 'ice', col: 0x3fa9bd }); B(-44.4, 9, 37, -42.6, 11.6, 38.4, ruin(P.stone3)); for (const u of [-0.45, 0.45]) B(-43.6 + u, 10.7, 36.94, -43.4 + u, 11, 37.02, deco(P.black)); B(-43.75, 10, 36.7, -43.25, 10.35, 37.05, deco(P.gold)); B(-43.65, 9.2, 36.4, -43.35, 10.1, 36.72, deco(P.water, { thin: true, mat: 'ice' })); tent(-49.6, 31.2, 80, 3.6, 3.2, 1.45, P.turq, 9); sign(-47, 30.4, 150, 2.4, 0.9, ['QUELLE,', 'KEIN POOL'], { y: 9, col: P.blue }); lounger(-48.4, 9, 35, 75, P.pink); rock(-38.4, 8.8, 34.6, 1.7, 3.6, { mat: 'strata', col: P.rock2 }); crate(-51, 9, 28.2, 1.2, 10); }
  // Nordband
  rock(-7.6, 8.8, -33, 1.8, 3.5, { mat: 'strata', col: P.rock2 }); B(-17.6, 9, -32.4, -14.8, 10.25, -31.8, ruin(P.stone2)); scope(-20.6, 9, -30.6, 180); rock(4.6, 8.8, -32.4, 1.8, 3.7, { mat: 'strata', col: P.rock2 }); for (const [x, z, h] of [[11.4, -35.4, 2.4], [14.4, -35, 1.2]]) O(x, 8.9, z, 0.62, 0.55, h + 0.1, 8, ruin(P.stone)); sign(17.2, -30.6, 55, 2.5, 0.8, ['HIER WAR MAL', 'BODEN'], { y: 9, col: P.gold, ink: '#3a1d10' }); rock(40.4, 8.8, -31.6, 1.7, 3.4, { mat: 'strata', col: P.rock2 }); crate(44.6, 9, -31, 1.2, 15); crate(45.4, 9, -32.4, 0.95, 50);
  // Rest einer Riesenstatue: ein Fuß, stilsicher in Socke und Sandale. Der Spann ist eine kleine Rampe
  { const p = thing(6.4, 9, -36, -4), shoe = deco(P.wood2, { thin: true }), top = (u) => 1.52 - 0.31 * (u + 0.35), low = (n) => n[1] < -0.9;
    bare(p.hull([[-1.95, 0, -0.62], [-1.95, 0, 0.62], [1.35, 0, -0.95], [1.35, 0, 0.95], [2.15, 0, -0.45], [2.15, 0, 0.5], [-1.95, 0.24, -0.62], [-1.95, 0.24, 0.62], [1.35, 0.24, -0.95], [1.35, 0.24, 0.95], [2.15, 0.24, -0.45], [2.15, 0.24, 0.5]], shoe), low);
    p.hull([[-1.8, 0.1, -0.52], [-1.8, 0.1, 0.52], [1.3, 0.1, -0.82], [1.3, 0.1, 0.82], [2, 0.1, -0.36], [2, 0.1, 0.4], [-1.75, 1.3, -0.4], [-1.75, 1.3, 0.4], [-0.35, 1.52, -0.45], [-0.35, 1.52, 0.45], [1.5, 0.95, -0.55], [1.5, 0.95, 0.58], [1.95, 0.6, -0.3], [1.95, 0.6, 0.34]], paint(P.white, { cell: 1.6 }));
    for (const u of [0.05, 0.95]) bare(p.hull([u, u + 0.36].flatMap((a) => [[a, 0.2, -0.98], [a, 0.2, 0.98], [a, top(a) + 0.06, -0.62], [a, top(a) + 0.06, 0.62]]), shoe), low); p(0.23, 1.06, 0.7, 0.3, 0.3, 0.14, deco(P.gold)); p(1.13, 0.84, 0.7, 0.3, 0.3, 0.16, deco(P.gold));
    const [x, , z] = p.pt(-1.1, 0, 0); O(x, 9.9, z, 0.62, 0.74, 1.5, 8, paint(P.white, { cell: 1.6 })); for (const [y, c] of [[10.75, P.red], [11.05, P.turq]]) O(x, y, z, 0.73, 0.76, 0.16, 8, deco(c)); O(x, 11.35, z, 0.66, 0.72, 0.7, 8, ruin(P.stone)); }
  sign(9.9, -36.7, 8, 2.7, 0.55, ['SCHUHGRÖSSE 412'], { y: 9, col: P.turq2, both: false });
  // Ostband mit Geiernest
  { for (let i = 0; i < 9; i++) { const a = i / 9 * TAU; beam([50.4 + Math.cos(a) * 1.05, 9.09 + (i % 3) * 0.08, -19.6 + Math.sin(a) * 1.05], [50.4 + Math.cos(a + 1.1) * 1.1, 9.15 + (i % 2) * 0.1, -19.6 + Math.sin(a + 1.1) * 1.1], 0.18, 0.18, deco(i % 2 ? P.wood2 : P.wood)); } for (const [a, b] of [[-0.3, 0.1], [0.3, 0.25], [0.05, -0.35]]) blob(50.4 + a, 9.28, -19.6 + b, 0.24, 0.32, 0.24, deco(P.white)); rock(48.9, 8.8, -26.6, 1.5, 3.2, { mat: 'strata', col: P.rock2 }); }
  for (const [x, y, z, s] of [[-2.2, 9, -30.4, 0.8], [33, 9, -37, 1.1], [51.2, 9, -27.4, 1], [13.6, 9, 36.6, 1.1], [-31.6, 9, 36.4, 1], [45.6, 9, 37, 1]]) cactus(x, y, z, s);
  // Wimpelketten
  bunting([2.4, 15.5, -0.6], [10.8, 12, 29], 24, 2.6); beam([10.8, 9, 29], [10.8, 12.3, 29], 0.14, 0.14, deco(P.wood2)); bunting([-2.4, 15.5, -5.4], [-4.9, 12.2, -30.2], 20, 2.2); beam([-4.9, 9, -30.2], [-4.9, 12.4, -30.2], 0.14, 0.14, deco(P.wood2)); bunting([-47, 4.9, 7.5], [-49.4, 3.5, 13], 6, 0.5); bunting([24, 3.6, -13], [28.6, 5.4, -11], 6, 0.4);

  /* ================================================================ Wege, Steine, Kakteen, Ranken */
  let layer = 0; const slabs = (pts, gap = 1.7) => { for (let i = 0; i + 1 < pts.length; i++) { const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]); for (let t = 0; t < l; t += gap * rnd(0.85, 1.2)) bare(R(a[0] + (b[0] - a[0]) * t / l + rnd(-0.5, 0.5), 0, a[1] + (b[1] - a[1]) * t / l + rnd(-0.5, 0.5), rnd(0.8, 1.4), 0.02 + layer++ % 6 * 0.005, rnd(0.7, 1.1), rnd(90), deco(rnd(1) < 0.5 ? P.stone2 : P.stone, { thin: true, mat: 'ruin' })), (m) => m[1] < 0.5); } };
  slabs([[-36, 2.6], [-30.5, 1.8], [-18, 1.6], [-14.2, -1.4]]); slabs([[14, -2.6], [15.4, 2.4]]); slabs([[-13.6, -5], [-15.2, -7]]); slabs([[13.4, -16.4], [12, -23], [13.6, -28]]); slabs([[-5.4, -16.4], [-7, -19.4]]); slabs([[13.7, 28.5], [14.1, 31.7]]); slabs([[42, 5], [48, 5.4]]);
  for (const [x, z, r, n] of [[-50.6, -36.4, 1.6, 5], [-35, 15.4, 2, 5], [-29.6, 2.8, 1.4, 4], [-13.8, -0.6, 1, 3], [11, 17, 1.6, 4], [16, 13.6, 2, 4], [29.4, 4, 1.6, 4], [24.6, 1.6, 1.4, 4], [40.8, 11.6, 1.6, 4], [48.6, 25.4, 1.8, 6], [20, 25.6, 1.6, 4], [30, 24.8, 1.6, 5], [13, -18.6, 1.4, 4], [-13.4, -21, 1.6, 4], [-2.6, -18.6, 1.8, 4], [-29, -20.2, 1.4, 4], [-36, -28.6, 1.6, 5], [47.4, -11.4, 1.4, 4], [-40, 14.6, 1.6, 4], [-21, 14.6, 1.6, 4]]) stones(x, z, r, n);
  for (const [x, z, s] of [[-34.4, 14, 1], [-27.4, 15.8, 0.9], [-16.4, 16.8, 1], [12.4, 17.4, 1], [17.6, 18.8, 0.9], [27.4, 15.6, 1], [31.6, 3.4, 1], [40.6, 17.4, 1], [35.8, 21, 0.9], [26.8, 25.2, 1], [-44.4, 15.2, 1], [10.6, 11.8, 0.7], [-31, -20.8, 0.9]]) tuft(x, -0.05, z, s, 0x9aa644);
  vines('x', -33, -25, on, 9, 1, 8, 3.4); vines('x', 3, 11, on, 9, 1, 8, 3.2); vines('x', 41, 46, on, 9, 1, 4, 3.6); vines('x', 13, 30, (x) => 30.8 + (x < 24 ? 0.2 * (24 - x) / 12 : 0.6 * (x - 24) / 10), 9, -1, 12, 3); vines('z', -28, -15, (z) => 46.3 + 0.7 * (z < -22 ? (-22 - z) / 7 : (z + 22) / 7.6), 9, -1, 10, 3.2); vines('x', -30, -25, 27, 6, -1, 0, 3); vines('x', 3.6, 11.4, 27.5, 9, -1, 5, 1.7);
  for (const [x, z, r, sx] of [[-43, -2, 2.2, 1.7], [-38.6, -16.4, 1.6, 1], [-33.4, -12, 1.4, 0.8], [-45, 13.6, 1.7, 1.3], [-9, -19, 1.6, 1.6], [2.6, -18.6, 1.5, 1.8], [33.8, 28, 1.6, 1.6], [44, 11.2, 1.8, 1.2], [47.6, 20.6, 1.5, 1.2], [23.6, 27, 1.5, 1.6], [-24, 2.2, 1.3, 1.9], [16.4, 9.8, 1.4, 0.8], [25, -1.4, 1.5, 1.4]]) patch(x, 0, z, r, 0xb98549, sx);
  for (const [x, y, z, s] of [[-28.9, 9, -36.7, 1], [-7, 9, -30, 0.9], [12.6, 9, -30.2, 1], [30.6, 9, -36.4, 1], [47.6, 9, -20.6, 1], [48.4, 9, -15.4, 0.9], [-15.8, 9, 28.6, 0.9], [6, 9, 37, 1], [13.4, 9, 31.8, 0.9], [35.6, 9, 32.2, 1], [44.8, 9, 34, 1], [-34.8, 9, 33.2, 1], [-48.6, 9, 36.6, 1.1], [-24.8, 9, 32.6, 0.9]]) tuft(x, y, z, s, 0x9aa644);
  // Spuren im Sand: Der Pick-up kam durch den Fluss, der Bagger rückwärts, der Dino vor sehr langer Zeit
  const mark = (poly, col = 0xa67440, h = 0.03) => skin(poly, () => 0, { mat: 'sand', col, cell: 9 }, h);
  for (const m of [-0.85, 0.85]) { const T = shift([[43.2, 18.1], [41.4, 19.4], [39.6, 21.2], [37.4, 22.2], [34.4, 22.4]], m), a = shift(T, 0.16), b = shift(T, -0.16); for (let i = 0; i < 4; i++) mark([a[i], a[i + 1], b[i + 1], b[i]]); }
  { const q = thing(-43.6, 0, -11.4, -16); for (const v of [-1.15, 1.15]) for (let i = 0; i < 8; i++) mark([[-2.1, -0.3], [-1.85, -0.3], [-1.85, 0.3], [-2.1, 0.3]].map(([u, w]) => { const e = q.pt(u - i * 0.62, 0, v + w); return [e[0], e[2]]; })); }
  { const L = [[-47.6, -5.4], [-40.4, -4.4], [-34.6, -7.4], [-29.4, -12]]; let side = 1; for (let i = 0; i + 1 < L.length; i++) { const [a, b] = [L[i], L[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), d = [(b[0] - a[0]) / l, (b[1] - a[1]) / l]; for (let t = 0.8; t < l; t += 2.2) { side = -side; const c = [a[0] + d[0] * t - d[1] * side * 0.7, a[1] + d[1] * t + d[0] * side * 0.7], q = ([u, v]) => [c[0] + d[0] * u - d[1] * v, c[1] + d[1] * u + d[0] * v]; mark([[-0.5, -0.24], [-0.05, -0.36], [0.2, 0], [-0.05, 0.36], [-0.5, 0.24]].map(q)); for (const [v, w] of [[-0.3, -0.62], [0, 0], [0.3, 0.62]]) mark([[0.12, v - 0.13], [0.12, v + 0.13], [v ? 0.6 : 0.85, w]].map(q), 0xa67440, 0.036); } } }
  // Felsbrocken am Fuß der Wände
  for (const [x, z, r, top, c] of [[-50.8, -37, 1.8, 1.9, P.rock2], [-34.6, 14.6, 1.2, 1, P.rock3], [14.6, 24.6, 1.1, 0.1, P.rock2], [46.9, -28.7, 1.6, 2.1, P.rock2], [41.8, 25.8, 1, 0.9, P.rock2], [36.8, 9.4, 1.1, -0.3, P.rock3]]) { const y = Math.min(...[[0, 0], [r, 0], [-r, 0], [0, r], [0, -r]].map(([a, b]) => ground(x + a, z + b))) - 0.3; rock(x, y, z, r, top - y, { mat: 'strata', col: c, thin: true }); }

  /* ================================================================ Sandfontänen (Sprungplatten) */
  const geyser = (x, z, h, to, y = 0, r = 1.25) => { pad(x, y, z, h, to, r); for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + rnd(-0.15, 0.15); pebble(x + Math.cos(a) * (r + 0.42), y + 0.03 + (y ? 0 : ground(x + Math.cos(a) * (r + 0.42), z + Math.sin(a) * (r + 0.42))), z + Math.sin(a) * (r + 0.42), rnd(0.28, 0.44), rnd(0.24, 0.42), rnd(0.28, 0.44), i % 3 ? 0xa85a30 : 0xb58a58); } };
  geyser(-49, -30.4, 12.6, [-30.8, 9, -33.4]); geyser(-46.6, 15, 12.4, [-47.2, 9, 29.4]); geyser(43.4, -23.8, 12.8, [48.6, 9, -23.2], 0, 1.2); geyser(50.7, -3, 13.4, [46.2, 9.6, -6.4], 0, 1.2); geyser(43.4, 22.6, 12, [48.6, 9, 31.6]); geyser(-12.6, 15.8, 12.4, [-9.6, 9, 31.6]);
  B(51.55, 2, -4.6, 52.5, 3.1, -1.4, deco(P.gold)); text('SCHLUCKAUF!', 51.53, 2.55, -3, -90, 3, 0.6, '#7a2418'); sign(42.6, 5.4, -70, 2.4, 0.8, ['BITTE NICHT', 'FÜTTERN'], { col: P.turq2 }); light(47.6, 7.6, -3, 0xffc27a, 4, 9);
  sign(-33, -21.5, -4, 2.9, 0.9, ['OBELISK:', 'LIEGT NUR RUM'], { col: P.turq2, both: false }); sign(-33.4, 16.2, 10, 2.8, 0.9, ['FISCHE SIND', 'IM URLAUB'], { col: P.blue });

  for (let i = 0; i < floors.length; i++) for (let j = i + 1; j < floors.length; j++) if (floors[i][1] === floors[j][1]) { const q = join(floors[i][0], floors[j][0]); if (q) { floors[i] = [q, floors[i][1]]; floors.splice(j, 1); i = -1; break; } }
  floors.forEach(([p, m]) => { const { y = 0, ...o } = FLOOR[m]; prism(p, -4, y, o); });

  /* ================================================================ Startpunkte */
  for (const [x, y, z, a, b] of [[-47.6, 0, 12.2, -36, 4], [-49.4, 0, -17.6, -40, -2], [-31, 0, -34.6, -24, -33], [6.2, 0, -33.6, 14, -31], [24, 0, -32.6, 25.6, -26], [43.4, 0, -20.6, 34, -14], [49.6, 0, -11.4, 42, -12], [48.8, 0, 6.6, 40, 8], [40, 0, 20.2, 30, 24], [13.9, 0, 29.3, 26, 22], [7, 0, 34.6, -2, 31], [-9.6, 0, 33, 0, 32], [-39.4, 9, 30, -30, 30], [47, 9, 32, 38, 34], [-28, 9, -35.4, -18, -32], [37.6, 9, -35.2, 28, -33], [-19.6, 0, 10.6, -25, 9], [-33.6, 0, 8, -31, 0]]) spawn(x, y, z, a, b);
  // Hier dreht das Spiel den Blick sonst vor eine Wand: fester Blick dahin, wo man vier Sekunden rennen kann
  for (const [i, deg] of [[11, -80], [13, 98], [16, 70]]) Object.assign(k.spawns[i], { yaw: deg * rad, fixed: true });

  /* ================================================================ Drumherum: Kakteen, Reisebus, Doppeldecker, Geier */
  const lin = (c) => [16, 8, 0].map((s) => ((c >> s & 255) / 255) ** 2.2), props = { box: [], cyl: [], ico: [], rock: [], cone: [] };
  const boulders = [[-57, 0, 6, 5], [57, -30, 7, 6], [20, 44.5, 6, 4], [-30, -44, 8, 5], [30, -44, 6, 4], [57, 24, 6, 6], [-57, -32, 7, 6], [-40, 44, 7, 4]];
  { let q = 91; const r = (a, b) => { q = (q * 16807) % 2147483647; return a + (b - a) * q / 2147483647; };
    for (let i = 0; i < 46; i++) { const a = r(0, TAU), x = Math.cos(a) * r(66, 120), z = Math.sin(a) * r(54, 100), h = r(2.5, 5); if (i % 3) { props.cyl.push({ p: [x, 14.4 + h / 2, z], s: [0.9, h, 0.9], c: [0.05, 0.24, 0.07], haze: 0.05 }); for (const m of [-1, 1]) { props.box.push({ p: [x + m * 0.8, 14.4 + h * 0.5, z], s: [1.3, 0.55, 0.55], c: [0.05, 0.24, 0.07], haze: 0.05 }); props.cyl.push({ p: [x + m * 1.3, 14.4 + h * 0.62, z], s: [0.6, h * 0.35, 0.6], c: [0.06, 0.27, 0.08], haze: 0.05 }); } } else props.ico.push({ p: [x, 14.6, z], s: [r(4, 9), r(3, 7), r(4, 9)], ry: r(0, 6), c: lin(P.rock2), haze: 0.06 }); }
    for (const [x, z, s, h] of boulders) props.ico.push({ p: [x, 16.4, z], s: [s, h, s], ry: s, c: lin(P.rock3), haze: 0.03 });
    // Reisebus mit Fotopause
    const bx = -3.4, by = 14.6, bz = 42; props.box.push({ p: [bx, by + 1.9, bz], s: [8.4, 2.4, 2.5], c: lin(0xe0632c) }, { p: [bx, by + 2.45, bz - 0.02], s: [8, 0.85, 2.6], c: lin(0x1f3a4a) }, { p: [bx, by + 3.2, bz], s: [8.2, 0.24, 2.4], c: lin(P.white) }, { p: [bx, by + 1.2, bz], s: [8.5, 0.3, 2.58], c: lin(P.white) }); for (const u of [-2.7, 2.6]) for (const v of [-1.1, 1.1]) props.ico.push({ p: [bx + u, by + 0.6, bz + v], s: [1.2, 1.2, 0.5], c: [0.02, 0.02, 0.03] });
    [[2.6, 39.2, P.pink], [3.6, 39.6, P.gold], [-9.4, 39.4, P.turq], [-8.4, 39.1, P.white]].forEach(([x, z, c]) => { props.box.push({ p: [x, by + 0.95, z], s: [0.55, 0.9, 0.35], c: lin(c) }, { p: [x, by + 0.25, z], s: [0.45, 0.5, 0.3], c: lin(P.navy) }, { p: [x, by + 1.45, z - 0.3], s: [0.3, 0.2, 0.2], c: [0.02, 0.02, 0.03] }); props.ico.push({ p: [x, by + 1.7, z], s: [0.5, 0.55, 0.5], c: lin(0xd9a27a) }); });
    text('FOTOPAUSE', bx, by + 1.62, bz - 1.33, 180, 6.4, 0.6);
    // Ohne eigenen Wert liegen 40 % Dunst auf jedem Teil, dann wirkt der Bus wie ein Geist
    for (const l of Object.values(props)) for (const p of l) p.haze ??= 0.02; }
  const plane = { parts: { box: [{ p: [0, 0, 0.4], s: [0.9, 0.95, 5.2], c: lin(0xc93a2b) }, { p: [0, -0.35, -0.8], s: [7.4, 0.14, 1.3], c: lin(P.white) }, { p: [0, 1, -0.9], s: [7.8, 0.14, 1.3], c: lin(0xc93a2b) }, { p: [0, 0.2, 2.8], s: [2.8, 0.12, 0.8], c: lin(P.white) }, { p: [0, 0.7, 2.9], s: [0.12, 1.1, 0.8], c: lin(P.gold) }, { p: [0, 0, -2.35], s: [0.18, 2.3, 0.1], c: [0.05, 0.04, 0.04] }, ...[-2.6, 2.6].map((x) => ({ p: [x, 0.3, -0.85], s: [0.1, 1.3, 0.1], c: lin(P.wood2) })), ...Array.from({ length: 9 }, (_, i) => ({ p: [0, 0.1 + Math.sin(i * 0.9) * 0.18, 5.4 + i * 1.3], s: [0.08, 1.5, 1.28], c: lin(i % 2 ? P.gold : P.turq) }))], ico: [{ p: [0, 0.62, 0.5], s: [0.5, 0.55, 0.5], c: lin(0xd9a27a) }] }, path: [[-78, 36, -30], [0, 41, -62], [80, 35, -20], [66, 38, 46], [0, 34, 66], [-70, 40, 40]], closed: true, speed: 17, bob: 0.8 };
  const bird = { parts: { box: [{ p: [0, 0, 0], s: [0.4, 0.34, 1.2], c: [0.05, 0.035, 0.03] }, ...[-1, 1].flatMap((m) => [{ p: [m * 0.75, 0.12, -0.05], s: [1.2, 0.07, 0.62], c: [0.06, 0.04, 0.035] }, { p: [m * 1.75, 0.28, 0.1], s: [0.95, 0.06, 0.46], c: [0.10, 0.07, 0.05] }]), { p: [0, 0.05, -0.75], s: [0.2, 0.2, 0.42], c: lin(0xe0a08a) }] }, path: Array.from({ length: 8 }, (_, i) => [8 + Math.cos(i / 8 * TAU) * 19, 25 + (i % 2) * 1.5, -8 + Math.sin(i / 8 * TAU) * 15]), closed: true, speed: 6.5, count: 3, bob: 1.2 };

  for (const [o, haze] of [[plane, 0.08], [bird, 0.04]]) for (const l of Object.values(o.parts)) for (const p of l) p.haze = haze;

  // Oben auf den Felsbändern liegt Sand, nur die Wände sind roter Fels
  for (const b of [...k.solids]) if (b.mat === 'strata' && b.faces.some((f, i) => b.normals[i][1] > 0.99 && [2.2, 9].some((y) => Math.abs(b.verts[f[0]][1] - y) < 1e-6))) topped(b, { col: 0xd8a35c });

  skin([[14.5, 28.2], [15.1, 28], [15.6, 28.3], [15.2, 28.8], [14.6, 28.7]], () => 0, { mat: 'sand', col: 0xd2a262, foot: 'sand', cell: 9 }, 0.012); // deckt ein fingerbreites Loch zwischen drei Bodenplatten zu
  // Im Fels hinter der Randwand stehen vier große Tafeln, damit an ihren senkrechten Fugen nie der Himmel durchblitzt
  const back = deco(P.rock, { thin: true, cell: 400 });
  for (const m of [-1, 1]) { bare(B(-57.6, -2.4, m * 40 - 0.05, 57.6, 14.2, m * 40 + 0.05, back), (n) => n[2] * m > -0.9); bare(B(m * 54.2 - 0.05, -2.4, -41.4, m * 54.2 + 0.05, 14.2, 41.4, back), (n) => n[0] * m > -0.9); }

  // Körper nach ihrer Mitte finden. Zwei Steinchen stecken in Pfosten und Busch und wären nur schwarze Flecken
  const near = (x, y, z, mat) => [...k.solids, ...k.decor].filter((b) => (!mat || b.mat === mat) && [x, y, z].every((v, i) => Math.abs((b.min[i] + b.max[i]) / 2 - v) < 0.02));
  for (const p of [[14.19, 0.2, 13.83], [45.54, 0.2, -25]]) for (const b of near(...p)) k.decor.splice(k.decor.indexOf(b), 1);

  // Der Netzbauer lässt Zellen weg, die bis auf einen schmalen Rand verdeckt sind, dort schaut man durch die Fuge. Und eine Fläche, deren Ecken alle in Nachbarn stecken, bleibt im Licht schwarz.
  // Mit diesen Zellgrößen passiert beides nicht: Mitte des Körpers, Größe, Material
  for (const [x, y, z, cell, mat] of [
    [35.62, -2, -35.18, 2.73], [-44.5, -2, -8, 2.99], [4.7, 1.2, -12.8, 2.24], [-7.7, 1.2, 6.8, 2.93], [24, 0.95, -38.05, 0.77], [7.7, 1.2, 6.8, 2.93], [-39.79, 8.65, 18.5, 2.57], [-45, 8.97, 32.75, 3.28],
    [-31.2, 8.65, -12.64, 2.63], [-35.01, 8.65, 1.15, 2.63], [-10, 1.2, -12.8, 2.29], [3.55, 10.8, -3, 4.04], [23.5, 6.95, -42.5, 2.9], [-6.75, 3.6, 5.85, 2.47], [3.75, 3.6, -11.85, 2.47], [23.07, 1.74, -23.88, 1.35],
    [6.75, 3.6, 5.85, 2.47], [35.51, 13, -38.98, 7.36], [-5.3, 4.15, -11.85, 2.47], [-23.85, -2, 0.3, 3.22], [-2.5, 3.25, 28.1, 2.54], [45, 5.3, -3, 2.29], [-2.19, 13.7, -0.81, 2.29], [-3.55, 10.8, -3, 4.04], [45, 3.25, 1.1, 1.54],
    [45, 3.25, -7.1, 1.54], [50.2, 6.3, -7.8, 1.23], [50.2, 6.3, 1.8, 1.36], [-9.05, 3.6, -11.85, 2.47], [21.73, -2, 0.3, 2.42], [43.3, 6.15, -3, 1.77], [-32.18, 8.1, -7.98, 1.35], [20.88, 0.95, -36.5, 1.24],
    [-18.33, 0.93, -11.86, 1.1], [47.34, 0.75, 15.86, 0.75], [46.26, 6.24, -3.36, 0.11], [46.26, 6.14, -3, 0.11], [46.26, 6.04, -2.64, 0.11], [0, 10.8, 0.45, 3.3],
  ]) for (const b of near(x, y, z, mat)) b.cell = cell;

  // Flächen, die nie jemand sieht, nicht zeichnen: Rückseiten der Felswände und die Unterseiten von allem, was am Boden steht
  for (const b of k.solids) if (!b.clip) bare(b, (n, q) => q.every(([x, , z]) => Math.abs(x) > 53.9 || Math.abs(z) > 46.9) && (Math.abs(n[0]) > 0.99 || Math.abs(n[2]) > 0.99));
  for (const b of [...k.solids, ...k.decor]) if (!b.clip) bare(b, (n, q) => q.every(([x, y, z]) => y < 15.1 && ((Math.abs(x) > 52.9 && n[0] * x > 0.6 * Math.abs(x)) || (Math.abs(z) > (y > 9.01 ? 38.5 : 38.1) && n[2] * z > 0.6 * Math.abs(z)))));
  for (const b of k.decor) bare(b, (n, q) => n[1] < -0.5 && q.every(([, y]) => y < 0.9));
  // Einzelne große Flächen, die hinter Nachbarn liegen: Achse, Seite, Mitten der Körper
  for (const [a, m, l] of [[2, 1, [[-56.5, 6.95, 32.35], [56.5, 7.05, 32.5], [20.5, 11.5, 38.13]]], [1, 1, [[-23.32, 2.81, -36.31], [-12.97, 2.81, -31.74], [8.96, 2.81, -36.88], [34.97, 4.45, -27.5], [-9.2, 4.3, 31.6], [2.2, 4.3, 31.6], [8, 4.3, 31.6], [-46.5, 1.52, 6], [46.64, 2.3, -7.2], [46.64, 2.3, 1.2]]],
    [0, -1, [[-50.5, 1.75, 10.3], [0, 4.2, 6.85], [46.64, 2.3, -7.2], [46.64, 2.3, 1.2], [-11.93, 5.94, -34.3]]]]) for (const p of l) for (const b of near(...p)) bare(b, (n) => n[a] * m > 0.97);

  // Hinter der Himmelswand hält sonst nichts Haken und Schüsse auf: unsichtbare Körper im Bus, in den Fotografen, Felsen und Vorsprüngen
  { const o = { col: 0, foot: 'stone' }, hard = (b) => { b.clip = true; }; clip(-7.6, 14.7, 40.75, 0.8, 17.9, 43.25);
    for (const [x, z] of [[2.6, 39.2], [3.6, 39.6], [-9.4, 39.4], [-8.4, 39.1]]) clip(x - 0.27, 14.6, z - 0.2, x + 0.27, 16.8, z + 0.2);
    for (const [x, z, s, h] of boulders) hard(O(x, 14.4, z, s * 0.46, s * 0.3, 2 + h * 0.45, 8, o));
    for (const b of k.decor.filter((b) => b.mat === 'strata' && Math.abs(b.min[1] - 12.4) < 0.05)) hard(hull(b.verts.map(([x, y, z]) => [x, Math.max(y, 13.02), z]), o)); }

  return {
    id: 'tempel', name: 'Tempelschlucht', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, lamps: k.lamps, spawns: k.spawns, rings: ringsAt(k.spawns, [[-5.6, 0, -18.1], [7.75, 9, 35], [45.5, 0.12, -3], [-48, 0, -3.25], [-21, 2.2, 28.6], [35, 0, -34.75], [19, 0, -10], [-35.25, 0, -18], [12, 0, -24], [0, 0, 1], [-15.25, 0, -3], [-5, 0, 32.4]]),
    life: { birds: { n: 14, size: 0.95, body: 0xdd3a2c, wing: 0x2467c4, tip: 0xf0b02e, beak: 0x2b2b30 } }, // Papageien
    echo: [{ min: [-33, -1, -38.7], max: [17, 6, -30.7], t60: 2.6, wet: 0.5 }, { min: [-11, -1, 28.7], max: [11, 4.6, 38.7], t60: 1.6, wet: 0.4 }, { min: [-8, -1, -10], max: [8, 4.8, 4], t60: 1.8, wet: 0.4 }], // Kristallhöhle, Grabkammer, Tempelkammer
    sounds: [{ name: 'amb.loo', at: [-50.6, 1.2, 4.3], every: [30, 80] }, { name: 'amb.diesel', at: [-44.1, 1.2, -10.3] }, { name: 'amb.flies', at: [24, 0.9, -20.6] }, { name: 'amb.snore', at: [24.9, 1.4, 31.2] }, { name: 'amb.fall', at: [35, 0, -27.5] }, { name: 'amb.brook', at: [36.5, -1, 3] }, { name: 'amb.brook', at: [-21, -1, 21.6] }, { name: 'amb.fire', at: [7.6, 2.9, -7.4] }, { name: 'amb.fire', at: [-8.6, 2.8, 29.1] }, { name: 'amb.drip', at: [1, 4.4, 34.5] }, { name: 'amb.drip', at: [-14.6, 5.4, -36.4] }, { name: 'amb.flag', at: [6.6, 11.3, 14.2] }],
    killY: -12, min: [-52.6, -4, -38.7], max: [52.8, 21, 38.7], sun: [-0.42, 0.80, 0.46],
    light: { sun: [2.25, 2.02, 1.66], zenith: [0.28, 0.52, 0.92], horizon: [0.74, 0.82, 0.84], sea: [0.38, 0.25, 0.14], deep: [0.03, 0.24, 0.68] },
    water: { y: -1 }, far: 'none', menu: { at: [0, 8, -2], r: 46, up: 13 },
    podium: { yaw: Math.PI, at: [[0, 9.9, 29.3], [-1.62, 9.14, 29.3], [1.62, 9.14, 29.3]], far: 5.6, low: 0.5, look: 1.2 },
    env: { far: 'mesas', haze: [0.93, 0.82, 0.66], sky: { top: [0.03, 0.23, 0.70], horizon: [0.80, 0.86, 0.88], ground: [0.70, 0.46, 0.26] }, clouds: { count: 11 }, ground: { y: 14.4, color: [0.62, 0.36, 0.16], hole: [-60, -46, 60, 46] }, props, movers: [plane, bird],
      particles: { count: 260, size: 0.05, color: [1, 0.86, 0.62], fall: 0.15, wind: [0.9, -0.4], sway: 0.6, box: 34, alpha: 0.5, dry: [[-33, -1, -38, 17, 6, -30.7], [-11, -1, 28.7, 11, 4.6, 38], [-8, -1, -10, 8, 4.8, 4]] },
      waters: [{ x0: 27, z0: -31.4, x1: 43.5, z1: 12, y: -1, color: [0.02, 0.42, 0.50], alpha: 0.32 }, { x0: -53, z0: 12, x1: 42, z1: 30, y: -1, color: [0.02, 0.42, 0.50], alpha: 0.32 }], fog: { near: 90, far: 900 } },
  };
}

export const routes = [
  // Speed-Linie, eine geschlossene Runde
  { name: 'Speed 1: Osthang bis übers Wasser', skill: 'normal', speed: 13, slide: true, from: [3.4, 12, -4.6], via: [[14, 7.6, -4], [28, 0.6, -3], [36.5, -1, 6, 5]], to: [28, -1, 18], r: 4, dy: 2.4, land: false, tmax: 7 },
  { name: 'Speed 2: Flitschen und Wandlauf', skill: 'normal', speed: 13, from: [27, -0.2, 18.6], via: [[15, -0.5, 23], [6, 0, 26.6], [-8, 0.6, 26.6]], to: [-20, 2.2, 29], r: 3, tmax: 7 },
  { name: 'Speed 3: Rampe und Aquädukt', skill: 'normal', speed: 13, from: [-19, 2.2, 29.4], via: [[-34, 8.4, 29.6], [-41, 9, 24], [-36.4, 9, 6]], to: [-31.5, 9, -11.6], r: 3, tmax: 9 },
  { name: 'Speed 4: Surfen auf dem Obelisken', skill: 'normal', speed: 13, from: [-32, 9, -10], via: [[-27, 8.5, -22, 4], [-14, 5.6, -22.4, 4]], to: [5, 4, -21], r: 4, dy: 3.5, land: false, tmax: 6 },
  { name: 'Speed 5: Haken an der Sonnenscheibe', skill: 'normal', speed: 13, from: [0, 3.6, -19.6], hooks: [[0, 18.2, -3.25], [-0.5, 17.4, -3.6]], via: [], to: [0, 12, -6], r: 4, tmax: 6 },
  // Hänge
  { name: 'Westhang bis an die Campwand', skill: 'normal', speed: 9, slide: true, from: [-3.4, 12, -1.6], via: [[-14, 7.6, -3], [-28, 0.6, -3], [-44, 0, -3, 4]], to: [-50, 1, -14], r: 3.5, dy: 4, land: false, tmax: 7 },
  { name: 'Osthang, durch den Mund, oben raus', skill: 'normal', speed: 9, slide: true, from: [3.4, 12, -1.6], via: [[14, 7.6, -3], [28, 0.6, -3], [46, 0, -3, 2.5]], to: [45.7, 9.6, -6.4], r: 2.5, tmax: 9 },
  // Hops
  { name: 'Hops: Säulenreihe', skill: 'normal', speed: 9, from: [12.6, 0, 29.6], via: [[17.4, 1, 28.6, 1.2], [22.4, 1.9, 28, 1.2], [27.4, 2.9, 28.2, 1.2], [32.4, 4, 28.6, 1.2], [37.2, 5.2, 28.2, 1.2], [41.6, 6.5, 28, 1.2]], to: [47, 9, 30], r: 2, tmax: 10 },
  { name: 'Hops: Trittsteine zur Felsnase', skill: 'easy', from: [-10.4, 0, 17.2], via: [[-13.4, -0.55, 20.2, 1.2], [-16, -0.55, 22.2, 1.2], [-18.6, -0.55, 23.7, 1.2]], to: [-20.5, 2.2, 28], r: 2, tmax: 6 },
  { name: 'Hops: Trittsteine in der Oase', skill: 'easy', from: [27.6, 0, -12], via: [[31.2, -0.55, -12.4, 1.3], [33.6, -0.55, -11.2, 1.3], [36.1, -0.55, -12.3, 1.3], [38.6, -0.55, -11, 1.3]], to: [43.4, 0, -10.8], r: 2, tmax: 6 },
  { name: 'Dinorücken aufs Aquädukt', skill: 'easy', from: [-13.6, 0, -6.6], via: [[-18.3, 2.6, -10.4, 1.2], [-21.6, 3, -12, 1.2], [-26.4, 6.9, -13.9, 1.4]], to: [-30.8, 9, -14.6], r: 2, tmax: 7 },
  { name: 'Gerüst hoch aufs Nordband', skill: 'easy', from: [-35, 0, -28.2], via: [[-36, 2.2, -31.6, 1.5], [-39.2, 4.45, -34.6, 1.5], [-36, 6.7, -36, 1.5]], to: [-32.4, 9, -35.4], r: 2, tmax: 9 },
  // Wandläufe
  { name: 'Wandlauf am Camp, dann Sandfontäne', skill: 'easy', speed: 11, from: [-46.6, 0, -0.6], via: [[-50.6, 1.6, -8], [-50.6, 1.6, -20], [-49, 0, -30.4, 2]], to: [-30.8, 9, -33.4], r: 3, tmax: 8 },
  { name: 'Wandlauf über den Krater', skill: 'normal', speed: 11, from: [11, 9, -36], via: [[18, 9.6, -36.8], [27, 9.6, -36.8]], to: [32.4, 9, -35.4], r: 2.5, tmax: 5 },
  { name: 'Wandlauf an der Ostwand', skill: 'easy', speed: 11, from: [48.4, 0, 3.4], via: [[50.6, 1.6, 9], [50.6, 1.6, 18]], to: [48.6, 0, 26], r: 3, tmax: 5 },
  // Walljump-Kamine
  { name: 'Walljumps im Lichtschacht', skill: 'easy', from: [0, 0, 3], via: [[0, 0, -2.6], [0, 6, -3], [0, 11.6, -3]], to: [0, 12, 0.6], r: 2.4, tmax: 9 },
  { name: 'Walljumps in der Kristallhöhle', skill: 'easy', from: [-1.9, 0, -31.8], via: [[-1.9, 0, -36], [-1.9, 5, -36], [-1.9, 8.8, -35.6]], to: [-1.9, 9, -32.6], r: 2.2, tmax: 9 },
  { name: 'Walljumps in der Grabkammer', skill: 'easy', from: [-4.2, 0, 31.4], via: [[-4.2, 0, 35.8], [-4.2, 5, 35.8], [-4.2, 8.8, 35.4]], to: [-4.2, 9, 32.4], r: 2.2, tmax: 9 },
  // Haken
  { name: 'Haken: Kran zum schwebenden Quader', skill: 'easy', from: [-29.6, 0, -3.6], hooks: [[-15.5, 10.1, -9.9]], via: [], to: [-15, 7.3, -10], r: 2, tmax: 6 },
  { name: 'Haken: Wasserhahn', skill: 'easy', from: [30, 0, -13.4], hooks: [[35, 15.6, -32.9]], via: [], to: [35, 9, -32], r: 6, dy: 6, tmax: 6 },
  { name: 'Haken: Pilzfelsen im Flussbogen', skill: 'normal', speed: 9, from: [41, 0, 18], hooks: [[28.6, 11.6, 12]], via: [], to: [20.5, 0.4, 7.4], r: 6, tmax: 6 },
  // Sonnenuhr
  { name: 'Sonnenuhr als Schanze', skill: 'normal', speed: 13, from: [20.5, 0, 1.4], via: [[20.5, 2.3, 9.4, 1.4]], to: [20, -1, 22], r: 4, dy: 2.4, land: false, tmax: 4 },
];
