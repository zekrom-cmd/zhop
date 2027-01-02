// Lotse: Repetiergewehr vom Lotsenboot. Der Vorderschaft ist ein kleiner Bootsrumpf mit Bug und blauer Scheuerleiste,
// darüber ein Fernrohr mit Messingringen, an der Bordwand hängt ein Rettungsring.
import { THREE } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';
import { LEFT_UNDER } from './arms.js';

const BORE = 0.074, EYE = 0.143;               // Höhe der Laufachse und der Achse des Zielfernrohrs
const LACK = SURF.lack, SATIN = SURF.satin, METALL = SURF.metall, STAHL = SURF.stahl, RUBBER = [0.92, 0, 0], BRASS = [0.27, 0.6, 0], GOLD = 0xe8aa40;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const ease = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ------------------------------------------------------------ Helfer */
// Haut über Querschnitte [{ f, pts }], jede Längsbahn mit eigener Farbe: cols[i] = [Farbe, Oberfläche, Helligkeit]
function skin(p, secs, cols, front = false) {
  const S = secs.map((s) => s.pts.map(([x, y]) => V(x, y, -s.f))), mid = S.map((s) => s.reduce((a, q) => a.addScaledVector(q, 1 / s.length), V(0, 0, 0)));
  for (let k = 0; k + 1 < S.length; k++) {
    const A = S[k], B = S[k + 1], c = mid[k].clone().add(mid[k + 1]).multiplyScalar(0.5);
    A.forEach((a, i) => { const j = (i + 1) % A.length, [col, surf, e] = cols[i % cols.length]; p.face([a, A[j], B[j]], c, col, surf, e); p.face([a, B[j], B[i]], c, col, surf, e); });
  }
  if (front) p.face(S.at(-1), { n: V(0, 0, -1) }, cols[0][0], cols[0][1]);
}
const ring = (f, r, n, y = 0, turn = 0.5) => ({ f, pts: Array.from({ length: n }, (_, i) => { const a = (i + turn) / n * Math.PI * 2; return [Math.cos(a) * r, y + Math.sin(a) * r]; }) });

// Wirft Dreiecke ab Nummer from weg, die ganz in einem anderen Körper stecken. where(x, y, f) nennt den Körper, 0 = keiner
function trim(p, from, where) {
  const L = [p.pos, p.nor, p.col, p.surf];
  let w = from * 9;
  for (let r = w; r < p.pos.length; r += 9) {
    const [a, b, c] = [0, 3, 6].map((i) => where(p.pos[r + i], p.pos[r + i + 1], -p.pos[r + i + 2]));
    if (a && a === b && b === c) continue;
    for (const a of L) for (let i = 0; i < 9; i++) a[w + i] = a[r + i];
    w += 9;
  }
  for (const a of L) a.length = w;
}

// Kontaktschatten: Wie viel Himmel nimmt ein Rohr der Fläche weg? (r / Abstand mal Winkel, gilt genau für lange Zylinder)
const SHADE = [[EYE, 0.021, -0.066, 0.335], [BORE, 0.0205, -0.030, 0.270], [0.040, 0.024, -0.050, 0.440], [BORE, 0.011, 0.27, 0.75]];
function shade(p, y0 = 0, f0 = 0) {
  for (let i = 0; i < p.pos.length; i += 3) {
    const x = p.pos[i], y = p.pos[i + 1] + y0, f = f0 - p.pos[i + 2];
    let k = 1;
    for (const [cy, r, a, b] of SHADE) {
      const d = Math.hypot(x, cy - y), c = (-x * p.nor[i] + (cy - y) * p.nor[i + 1]) / (d || 1);
      if (c > 0) k *= 1 - c * Math.min(0.72, r / d) * ease(a - 0.03, a + 0.01, f) * ease(b + 0.03, b - 0.01, f);
    }
    for (let j = 0; j < 3; j++) p.col[i + j] *= k;
  }
  return p;
}

/* ------------------------------------------------------------ Bauteile */
// Querschnitt des Rumpfs: Deck, Bordwand, erhabene Leiste von s0 bis s1, Kiel. w = halbe Breite
function hull(f, w, top, s1, s0, keel, kw) {
  const e = 0.0016, half = [[w * 0.74, top], [w, top - 0.006], [w, s1 + e], [w + e, s1], [w + e, s0], [w, s0 - e], [kw, keel]];
  return { f, pts: [...half, ...half.map(([x, y]) => [-x, y]).reverse()] };
}
const W1 = [PAL.white, LACK, 1], W2 = [PAL.white, LACK, 1.12], W3 = [PAL.white, LACK, 0.92], B1 = [PAL.blue, LACK, 1], B2 = [PAL.blue, LACK, 1.45];
const HULL = [W2, W1, B2, B1, B2, W1, W3, W1, B2, B1, B2, W1, W2, W1];

// Rettungsring, flach an der linken Bordwand: vier rote Bänder, dazwischen je zwei weiße Stücke
function buoy(p, f, y, x, R, r, m = 5) {
  const turn = (i) => Math.floor(i / 3) * 90 + [-21, 21, 45][i % 3], cs = (i) => { const a = turn(i) * Math.PI / 180; return [Math.cos(a), Math.sin(a)]; };
  const at = (i, j) => { const [c, s] = cs(i), b = (j + 0.5) / m * Math.PI * 2, q = R + Math.cos(b) * r; return V(x - Math.sin(b) * r, y + s * q, -f + c * q); };
  for (let i = 0; i < 12; i++) for (let j = 0; j < m - 1; j++) {
    const [c, s] = cs(i), [c1, s1] = cs(i + 1);
    p.face([at(i, j), at(i + 1, j), at(i + 1, j + 1), at(i, j + 1)], V(x, y + (s + s1) / 2 * R, -f + (c + c1) / 2 * R), i % 3 ? PAL.white : PAL.red);
  }
}

// Blockbuchstaben aus Balken [x, y, b, h] im Raster 5 × 7, flach auf der linken Seite (liest sich vom Bug zum Heck)
const FONT = { L: [[0, 0, 5, 1.5], [0, 1.5, 1.6, 5.5]], O: [[0, 0, 5, 1.5], [0, 5.5, 5, 1.5], [0, 1.5, 1.6, 4], [3.4, 1.5, 1.6, 4]], T: [[0, 5.5, 5, 1.5], [1.7, 0, 1.6, 5.5]],
  S: [[0, 0, 5, 1.4], [0, 2.8, 5, 1.4], [0, 5.6, 5, 1.4], [0, 4.2, 1.6, 1.4], [3.4, 1.4, 1.6, 1.4]], E: [[0, 0, 5, 1.4], [0, 2.8, 4.2, 1.4], [0, 5.6, 5, 1.4], [0, 1.4, 1.6, 1.4], [0, 4.2, 1.6, 1.4]] };
function text(p, s, f, y, x, h, col) {
  const u = h / 7;
  [...s].forEach((c, k) => FONT[c].forEach(([a, b, w, t]) => {
    const f0 = f - (k * 6.6 + a) * u, f1 = f0 - w * u;
    p.face([V(x, y + b * u, -f0), V(x, y + b * u, -f1), V(x, y + (b + t) * u, -f1), V(x, y + (b + t) * u, -f0)], { n: V(-1, 0, 0) }, col);
  }));
}

// Gerändelter Messingknopf auf dunklem Sockel mit weißen Strichen, Achse nach vorn
const N1 = [PAL.navy, SATIN, 1], T1 = [PAL.white, LACK, 1], M1 = [GOLD, BRASS, 1.15], M2 = [GOLD, BRASS, 0.6];
function knob(p, f, r, h) {
  skin(p, [ring(f, r * 0.92, 12), ring(f + 0.007, r * 0.92, 12)], [N1, N1, T1]);
  skin(p, [ring(f + 0.007, r, 12), ring(f + h - 0.0025, r, 12)], [M1, M2]);
  p.lathe([[f + h - 0.0025, r], [f + h, r * 0.8], [f + h + 0.0003, 0]], { n: 12, col: GOLD, surf: BRASS, caps: false });
}

/* ------------------------------------------------------------ Glas */
// Linsen: schräg gesehen blau spiegelnd, in der Achse klar wie echtes Glas. Sie werden zuerst gezeichnet und schreiben Tiefe,
// damit man beim Heranziehen durch das Rohr in die Welt sieht und nicht in das Innere des Modells.
let glassMat = null;
function glass(discs) {
  glassMat ??= new THREE.ShaderMaterial({
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false,
    vertexShader: `varying vec3 n, e, a; varying vec2 q;
      void main(){ vec4 v = modelViewMatrix * vec4(position, 1.); n = normalMatrix * normal; a = normalMatrix * vec3(0., 0., sign(normal.z)); e = -v.xyz; q = uv; gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 n, e, a; varying vec2 q;
      void main(){
        vec3 E = normalize(e), R = reflect(-E, normalize(n));
        float d = length(q), px = fwidth(q.x + q.y), open = smoothstep(.90, .99, dot(normalize(a), E));
        vec3 c = mix(vec3(.015, .06, .20), vec3(.10, .40, .80), smoothstep(-.75, .75, R.y));
        c = mix(c, vec3(.30, .20, .62), smoothstep(.2, .95, R.x) * .35);
        float s = (q.x + q.y) * .7071 + R.x * .35 - .10;
        float w = smoothstep(-px, px, s + .10) * smoothstep(px, -px, s - .20) + smoothstep(-px, px, s - .29) * smoothstep(px, -px, s - .36);
        c += vec3(.35, .62, .85) * w * .55;
        c *= 1. - .75 * smoothstep(.55, 1.02, length(q + vec2(-.10, .16)));
        gl_FragColor = vec4(c, .97) * (1. - open) + vec4(vec3(.25, .5, .8) * w * .10, 0.) * open;
      }`,
  });
  const pos = [], nor = [], uv = [], n = 16;
  for (const { f, y, r, dir, dome } of discs) for (let i = 0; i < n; i++) for (const k of dir > 0 ? [-1, i, i + 1] : [-1, i + 1, i]) {
    const a = k / n * Math.PI * 2, x = k < 0 ? 0 : Math.cos(a), z = k < 0 ? 0 : Math.sin(a), l = Math.hypot(x * dome, z * dome, 1);
    pos.push(x * r, y + z * r, -f); nor.push(x * dome / l, z * dome / l, dir / l); uv.push(x, z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  const m = new THREE.Mesh(g, glassMat);
  m.name = 'glass'; m.renderOrder = -1; m.frustumCulled = false;
  return m;
}

/* ------------------------------------------------------------ Ego-Modell */
export function build() {
  const root = new THREE.Group(), p = new Part('body'), M = GOLD, T = PAL.blue;

  // Rumpf vom Schafthals bis zum Bug, hinten abgesenkt, damit der Verschluss frei zurückläuft
  skin(p, [
    hull(-0.052, 0.0150, 0.049, 0.0430, 0.0295, 0.019, 0.012), hull(-0.010, 0.0255, 0.054, 0.0475, 0.0265, 0.012, 0.014), hull(-0.006, 0.0260, 0.066, 0.0475, 0.0265, 0.011, 0.014),
    hull(0.260, 0.0258, 0.065, 0.0490, 0.0300, 0.011, 0.013), hull(0.400, 0.0215, 0.064, 0.0535, 0.0400, 0.020, 0.009), hull(0.452, 0.0145, 0.063, 0.0570, 0.0470, 0.034, 0.005), hull(0.484, 0.0040, 0.062, 0.0595, 0.0535, 0.047, 0.002),
  ], HULL, true);
  const own = p.triangles;
  text(p, 'LOTSE', 0.178, 0.0300, -0.0281, 0.0150, PAL.white);
  buoy(p, 0.046, 0.0385, -0.0318, 0.0172, 0.0052);

  // Skelettschaft: Rücken, Kolben und untere Strebe als ein C, beide Enden stecken im Griff
  p.prof([[-0.02, 0.051], [-0.150, 0.048], [-0.176, 0.059], [-0.291, 0.057], [-0.298, -0.074], [-0.276, -0.086], [-0.03, -0.075], [-0.03, -0.054], [-0.228, -0.060], [-0.247, -0.042], [-0.244, 0.006], [-0.224, 0.021], [-0.02, 0.016]], 0.031, { col: PAL.white, b: 0.004, edge: 1.12 });
  p.prof([[-0.03, 0.0438], [-0.150, 0.0385], [-0.178, 0.048], [-0.290, 0.047], [-0.291, 0.029], [-0.172, 0.031], [-0.150, 0.0262], [-0.03, 0.0300]], 0.0338, { col: PAL.blue, b: 0 });
  // Wangenauflage auf zwei Messingstiften, Kolbenplatte
  for (const f of [-0.190, -0.258]) p.tubeY(0.02, 0.0048, { f, y: 0.066, n: 6, col: M, b: 0, caps: false });
  p.prof([[-0.158, 0.074], [-0.164, 0.087], [-0.182, 0.097], [-0.272, 0.096], [-0.284, 0.089], [-0.284, 0.072]], 0.040, { col: PAL.dark, surf: SATIN, b: 0.007, edge: 1.5 });
  p.prof([[-0.288, 0.066], [-0.296, -0.084], [-0.310, -0.090], [-0.308, -0.010], [-0.312, 0.060], [-0.304, 0.070]], 0.037, { col: PAL.dark, surf: RUBBER, b: 0.004, edge: 1.4 });

  // Griff und Abzugsbügel
  p.prof([[0.026, 0.030], [0.010, -0.030], [-0.004, -0.078], [-0.010, -0.086], [-0.048, -0.086], [-0.052, -0.076], [-0.031, 0.000], [-0.034, 0.026]], 0.036, { col: PAL.dark, surf: SATIN, b: 0.006, edge: 1.5 });
  p.prof([[0.010, -0.004], [0.017, -0.020], [0.030, -0.0275], [0.068, -0.0275], [0.080, -0.016], [0.086, 0.014], [0.077, 0.014], [0.072, -0.012], [0.064, -0.0205], [0.032, -0.0205], [0.022, -0.012]], 0.012, { col: PAL.white, b: 0 });

  // Hülse: hinten Brücke, vorn Ring, dazwischen offen, dort sieht man den Verschluss laufen
  const box = { y: BORE, n: 12, col: PAL.white, surf: LACK, caps: false };
  p.lathe([[-0.006, 0.0125], [-0.006, 0.0190], [-0.003, 0.0210], [0.061, 0.0210]], box).lathe([[0.146, 0.0125], [0.146, 0.0190], [0.149, 0.0210], [0.256, 0.0210], [0.268, 0.0150]], box);
  const wall = (n, col, surf, ...q) => p.face(q.map(([x, y, f]) => V(x, BORE + y, -f)), { n }, col, surf);
  wall(V(-1, 0, 0), PAL.iron, STAHL, [-0.0195, -0.012, 0.054], [-0.0195, -0.012, 0.154], [-0.0195, 0.008, 0.154], [-0.0195, 0.008, 0.054]);
  wall(V(0, 1, 0), PAL.iron, STAHL, [-0.0195, 0.008, 0.054], [-0.0195, 0.008, 0.154], [-0.0130, 0.008, 0.154], [-0.0130, 0.008, 0.054]);
  wall(V(0, 1, 0), PAL.black, SURF.matt, [-0.0170, -0.010, 0.054], [-0.0170, -0.010, 0.154], [0.0190, -0.010, 0.154], [0.0190, -0.010, 0.054]);
  p.box(0.236, 0.006, 0.0215, { f: 0.121, y: BORE + 0.0215, col: PAL.dark, surf: SATIN, b: 0 });
  for (let i = 0; i < 8; i++) p.box(0.0165, 0.006, 0.021, { f: 0.0125 + i * 0.0310, y: BORE + 0.0270, col: PAL.dark, surf: SATIN, b: 0 });

  // Lauf mit Kannelierungen
  const flute = (f, r, d) => ({ f, pts: Array.from({ length: 18 }, (_, i) => { const a = (Math.floor(i / 3) + [0.16, 0.5, 0.84][i % 3]) / 6 * Math.PI * 2, q = i % 3 === 1 ? r - d : r; return [Math.cos(a) * q, BORE + Math.sin(a) * q]; }) });
  const G = [PAL.steel, METALL, 0.6], S = [PAL.steel, METALL, 1];
  p.lathe([[0.262, 0.0145], [0.330, 0.0127]], { y: BORE, n: 12, col: PAL.steel, caps: false });
  skin(p, [flute(0.329, 0.0127, 0), flute(0.350, 0.0124, 0.0045), flute(0.742, 0.0102, 0.0036)], [G, G, S]);
  p.lathe([[0.730, 0.0106], [0.732, 0.0142], [0.744, 0.0142], [0.752, 0.0125]], { y: BORE, n: 10, col: GOLD, surf: BRASS, caps: false });
  // Mündungsbremse mit durchgehenden Schlitzen, oben drei Schächte
  const slot = (f) => [[f, BORE - 0.009], [f + 0.0095, BORE - 0.009], [f + 0.0145, BORE + 0.010], [f + 0.005, BORE + 0.010]];
  p.prof([[0.751, BORE - 0.021], [0.843, BORE - 0.021], [0.843, BORE + 0.021], [0.751, BORE + 0.021]], 0.043, { col: PAL.iron, surf: STAHL, b: 0.0045, edge: 1.5, holes: [slot(0.766), slot(0.789), slot(0.812)] });
  for (const f of [0.7715, 0.7945, 0.8175]) p.face([[-1, 0], [1, 0], [1, 1], [-1, 1]].map(([x, k]) => V(x * 0.0115, BORE + 0.0213, -f - k * 0.0085)), { n: V(0, 1, 0) }, PAL.black, SURF.matt);
  p.lathe([[0.752, 0.0095], [0.8445, 0.0095], [0.8445, 0.0068, PAL.black, SURF.matt], [0.82, 0.0060, PAL.black, SURF.matt]], { y: BORE, n: 7, col: PAL.dark, surf: STAHL, caps: false });

  // Zielfernrohr: Augenmuschel, Okular, Rohr, vorn das Objektiv
  const D = PAL.black;
  p.lathe([
    [-0.054, 0.0212, D, RUBBER], [-0.067, 0.0230, D, RUBBER], [-0.063, 0.0265, D, RUBBER], [-0.048, 0.0265, M, BRASS], [-0.046, 0.0285, M, BRASS], [-0.037, 0.0285, T, LACK],
    [-0.010, 0.0260, T, LACK], [0.012, 0.0172, T, LACK], [0.230, 0.0172, T, LACK],
  ], { y: EYE, n: 16, caps: false });
  p.lathe([[0.226, 0.0172, T, LACK], [0.262, 0.0315, T, LACK], [0.303, 0.0325, M, BRASS], [0.306, 0.0348, M, BRASS], [0.315, 0.0348, M, BRASS], [0.318, 0.0325, T, LACK], [0.340, 0.0322, D, RUBBER], [0.336, 0.0292, D, RUBBER]], { y: EYE, n: 12, caps: false });
  for (const f of [0.046, 0.186]) {
    p.lathe([[f - 0.009, 0.0174], [f - 0.007, 0.0212], [f + 0.007, 0.0212], [f + 0.009, 0.0174]], { y: EYE, n: 12, col: M, surf: BRASS, caps: false });
    p.box(0.018, 0.037, 0.020, { f, y: BORE + 0.0385, col: PAL.dark, surf: SATIN, b: 0 });
  }
  // Verstelltürme oben und links, rechts nur eine Kappe
  p.box(0.040, 0.040, 0.040, { f: 0.116, y: EYE, col: T, b: 0.009, edge: 1.2 });
  p.at({ f: 0.116, y: EYE, pitch: 90 }, () => knob(p, 0.018, 0.0145, 0.022)).at({ f: 0.116, y: EYE, yaw: 90 }, () => knob(p, 0.018, 0.0145, 0.019)).at({ f: 0.116, y: EYE, yaw: -90 }, () => p.lathe([[0.018, 0.0130], [0.034, 0.0125], [0.0345, 0]], { n: 8, col: M, surf: BRASS, caps: false }));

  // Zweibein, angeklappt links und rechts vom Kiel
  p.box(0.030, 0.014, 0.036, { f: 0.418, y: 0.016, col: PAL.dark, surf: SATIN, b: 0 });
  p.mirror(() => {
    p.tubeX(0.006, 0.0075, { f: 0.418, y: 0.014, x: 0.020, n: 6, col: M, surf: BRASS, b: 0 });
    p.lathe([[0.262, 0.0055], [0.412, 0.0055]], { y: 0.010, x: 0.0185, n: 6, caps: false }).lathe([[0.2335, 0], [0.234, 0.0072], [0.266, 0.0072]], { y: 0.010, x: 0.0185, n: 6, col: PAL.black, surf: RUBBER, caps: false });
  });
  trim(p, own, (x, y, f) => (Math.abs(x) < 0.0185 && y < 0.0640 && y > 0.013 && f > -0.0065 && f < 0.40 ? 1 : Math.hypot(x, y - EYE) < 0.0170 && f > 0.01 && f < 0.23 ? 2 : Math.abs(x) < 0.0106 && y > 0.09 && y < 0.0986 && f > 0 && f < 0.24 ? 3
    : Math.abs(x) < 0.0172 && f > -0.0338 && f < -0.012 ? (y > 0.014 && y < 0.052 ? 4 : y > -0.078 && y < -0.05 ? 5 : 0) : 0));
  root.add(shade(p).mesh());
  root.add(glass([{ f: -0.056, y: EYE, r: 0.0220, dir: 1, dome: 0.35 }, { f: 0.3355, y: EYE, r: 0.0296, dir: -1, dome: 0.45 }]));

  // Magazin: Ursprung oben in der Mitte
  const m = new Part('mag'), mag = new THREE.Group();
  m.prof([[-0.040, 0.004], [0.040, 0.004], [0.042, -0.050], [-0.036, -0.050]], 0.030, { col: PAL.dark, surf: SATIN, b: 0.003, edge: 1.5 });
  m.prof([[-0.040, -0.048], [0.046, -0.048], [0.046, -0.059], [-0.040, -0.059]], 0.036, { col: PAL.blue, b: 0 });
  mag.position.set(0, 0.018, -0.128); mag.add(shade(m, 0.018, 0.128).mesh());

  // Verschluss: Ursprung auf der Achse, dreht um z und gleitet nach hinten
  const b = new Part('bolt'), bolt = new THREE.Group(), ball = Array.from({ length: 6 }, (_, i) => { const a = (-0.76 + i * 0.352) * Math.PI / 2; return [0.064 + Math.sin(a) * 0.0130, Math.max(0, Math.cos(a)) * 0.0130]; });
  b.lathe([[-0.025, 0.0165], [-0.024, 0.0185], [-0.009, 0.0185], [-0.007, 0.0118], [0.149, 0.0118]], { n: 10, col: PAL.steel, caps: false });
  b.lathe([[-0.0645, 0, M, BRASS], [-0.0630, 0.0060, M, BRASS], [-0.055, 0.0060, PAL.dark, SATIN], [-0.055, 0.0115, PAL.dark, SATIN], [-0.049, 0.0155, PAL.dark, SATIN], [-0.024, 0.0165, PAL.dark, SATIN]], { n: 10, caps: false });
  b.at({ f: -0.017, roll: -28 }, () => b.at({ yaw: -90 }, () => {
    b.lathe([[0.012, 0.0085], [0.030, 0.0058], [0.056, 0.0050]], { n: 6, col: PAL.steel, caps: false });
    b.lathe(ball, { n: 10, col: PAL.steel, caps: false });
  }));
  bolt.position.set(0, BORE, 0); bolt.add(shade(b, BORE).mesh());

  // Abzug: Ursprung am Drehpunkt
  const t = new Part('trigger'), trigger = new THREE.Group();
  t.prof([[-0.004, 0.004], [0.005, 0.004], [0.004, -0.010], [0.008, -0.026], [0.003, -0.027], [-0.003, -0.012]], 0.007, { col: M, surf: BRASS, b: 0 });
  trigger.position.set(0, 0.012, -0.048); trigger.add(t.mesh());
  root.add(mag, bolt, trigger);

  const a = -28 * Math.PI / 180, points = {
    gripR: node(0, -0.018, 0, -15), gripL: node(0.315, 0.034, 0, LEFT_UNDER.pitch, LEFT_UNDER.yaw, LEFT_UNDER.roll), muzzle: node(0.848, BORE), eject: node(0.10, BORE + 0.012, 0.02, 0, 0, 28),
    sight: node(-0.068, EYE), magHand: node(0, -0.060, 0, 15, -90, 90), boltHand: node(-0.017, Math.sin(a) * 0.064, Math.cos(a) * 0.064, 0, 0, 62),
  };
  points.gripL.userData.grip = { r: 0.031 }; points.boltHand.userData.grip = { r: 0.013, trigger: false };
  points.magHand.userData.grip = { r: 0.026, along: false }; // hält nur den blauen Fuß von unten, damit man das Magazin sieht
  for (const k of ['gripR', 'gripL', 'muzzle', 'eject', 'sight']) root.add(points[k]);
  mag.add(points.magHand); bolt.add(points.boltHand);
  return { root, parts: { bolt, mag, trigger }, points, travel: { bolt: 0.074, lift: 62 }, hold: { x: 0.17, y: -0.215, z: -0.38, ads: 0.045 } };
}

/* ------------------------------------------------------------ Für Gegner: gleiche Silhouette, ein Bruchteil der Dreiecke */
export function buildWorld() {
  const p = new Part('world'), flat = { b: 0 }, T = PAL.blue, D = PAL.dark;
  const sec = (f, w, top, s1, s0, keel, kw) => ({ f, pts: [[w * 0.8, top], [w, s1], [w, s0], [kw, keel], [-kw, keel], [-w, s0], [-w, s1], [-w * 0.8, top]] });
  skin(p, [sec(-0.045, 0.016, 0.050, 0.044, 0.029, 0.018, 0.012), sec(-0.006, 0.027, 0.066, 0.048, 0.026, 0.011, 0.014), sec(0.30, 0.026, 0.065, 0.050, 0.031, 0.012, 0.012), sec(0.484, 0.004, 0.062, 0.060, 0.053, 0.046, 0.002)], [W2, B1, W3, W3, W3, B1, W2, W1]);
  p.prof([[-0.02, 0.050], [-0.176, 0.058], [-0.294, 0.057], [-0.300, -0.084], [-0.03, -0.075], [-0.03, -0.052], [-0.244, -0.058], [-0.240, 0.018], [-0.02, 0.016]], 0.033, { col: PAL.white, ...flat });
  p.mirror(() => { for (const [a, b] of [[[-0.03, 0.044, 0.029], [-0.176, 0.048, 0.029]], [[-0.176, 0.048, 0.029], [-0.293, 0.047, 0.028]]]) p.face([[a, 1], [b, 1], [b, 2], [a, 2]].map(([q, i]) => V(0.0178, q[i], -q[0])), { n: V(1, 0, 0) }, T); });
  p.box(0.120, 0.040, 0.040, { f: -0.222, y: 0.077, col: D, ...flat }).box(0.018, 0.160, 0.038, { f: -0.304, y: -0.010, col: D, ...flat });
  p.prof([[0.026, 0.026], [-0.006, -0.086], [-0.052, -0.086], [-0.034, 0.026]], 0.036, { col: D, ...flat });
  p.box(0.078, 0.054, 0.030, { f: 0.129, y: -0.010, col: D, ...flat }).box(0.086, 0.011, 0.037, { f: 0.131, y: -0.036, col: T, ...flat });
  // Hülse, Verschluss mit Kugel, Lauf, Bremse
  p.lathe([[-0.006, 0.021], [0.264, 0.021]], { y: BORE, n: 6, col: PAL.white, caps: false }).lathe([[-0.066, 0, GOLD], [-0.054, 0.014, D], [-0.004, 0.018, D]], { y: BORE, n: 6, caps: false });
  p.at({ f: -0.017, y: BORE, roll: -28 }, () => p.at({ yaw: -90 }, () => p.lathe([[0.010, 0.0085], [0.054, 0.0060], [0.065, 0.0155], [0.079, 0]], { n: 4, caps: false })));
  p.lathe([[0.26, 0.013], [0.736, 0.0105, GOLD], [0.754, 0.0165, GOLD]], { y: BORE, n: 6, caps: false });
  p.box(0.092, 0.042, 0.043, { f: 0.797, y: BORE, col: PAL.iron, ...flat }).face(ring(0, 0.0125, 6, BORE).pts.map(([x, y]) => V(x, y, -0.8438)), { n: V(0, 0, -1) }, PAL.black);
  p.mirror(() => { for (const f of [0.772, 0.797, 0.822]) p.face([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([a, b]) => V(0.0219, BORE + b * 0.012, -f - a * 0.006 - b * 0.002)), { n: V(1, 0, 0) }, PAL.black); });
  // Zielfernrohr
  p.lathe([[-0.067, 0.0255, PAL.black], [-0.048, 0.0275, GOLD], [-0.038, 0.0268, T], [-0.010, 0.0260, T], [0.012, 0.0172, T], [0.226, 0.0172, T], [0.262, 0.0320, T], [0.304, 0.0340, GOLD], [0.317, 0.0328, T], [0.340, 0.0328, T]], { y: EYE, n: 7, caps: false });
  for (const [f, r, n] of [[-0.067, 0.0255, 1], [0.340, 0.0328, -1]]) {
    const q = ring(0, r, 7, EYE).pts.map(([x, y]) => V(x, y, -f));
    p.face(q.slice(0, 5), { n: V(0, 0, n) }, 0x8fd0ff, LACK, 2.2); p.face([q[4], q[5], q[6], q[0]], { n: V(0, 0, n) }, PAL.navy);
  }
  for (const f of [0.046, 0.186]) p.tubeY(0.040, 0.0150, { f, y: BORE + 0.036, n: 4, col: D, b: 0, caps: false }).box(0.018, 0.040, 0.040, { f, y: EYE, col: GOLD, ...flat });
  p.box(0.030, 0.044, 0.030, { f: 0.116, y: EYE + 0.018, col: GOLD, ...flat }).box(0.030, 0.028, 0.076, { f: 0.116, y: EYE, col: GOLD, ...flat });
  // Zweibein und Rettungsring
  p.mirror(() => p.lathe([[0.236, 0.0085], [0.424, 0.0075]], { y: 0.008, x: 0.019, n: 4, col: PAL.iron, turn: 0 }));
  for (let i = 0; i < 8; i++) { const a = (k, r) => V(-0.0305, 0.0385 + Math.sin(k * Math.PI / 4) * r, -0.046 + Math.cos(k * Math.PI / 4) * r); p.face([a(i, 0.022), a(i + 1, 0.022), a(i + 1, 0.011), a(i, 0.011)], { n: V(-1, 0, 0) }, i % 2 ? PAL.white : PAL.red); }
  return { part: shade(p), gripRight: [0, -0.018, 0], gripLeft: [0, 0.018, -0.315], muzzle: [0, BORE, -0.848], back: 0.08, rise: 0.13, melee: false };
}
