// Goldjunge: lebendig gewordener Pokal. Henkel als Ohren, Krone mit Edelsteinen, Samtumhang über einer Schulter, Medaille und Siegerlächeln.
import { vest, fist, foot } from './worker.js';

const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, dark: 0x2a1610, gold: 0xf0a824,
  g0: 0x8a500a, g1: 0xba7c10, g2: 0xd69e16, g3: 0xeec638, g4: 0xffec98, bronze: 0x9a5209,
  marble: 0x2b2530, velvet: 0x84102f, velvet2: 0x5e0a22, fur: 0xf8f3e8, spot: 0x2a2228,
  ruby: 0xff1f45, saph: 0x1f78ff, emer: 0x12cc62, pearl: 0xffffff, white: 0xffffff, mouth: 0x5a1418, band: 0x2a5ce0,
};
const G = { col: 'gold', gloss: 1 }, D = { col: 'bronze', gloss: 1 }; // Bronze = dunkleres Gold für Haare und Brauen
const GLOW = { g0: 0.08, g1: 0.19, g2: 0.3, g3: 0.37, g4: 0.45 }; // eher dunkler Grundton plus Leuchten: sonst bleicht die Sonne das Gold zu Pfirsich aus

// Poliertes Metall ohne Spiegelung: jede Fläche schräg teilen und nach ihrer Lage tönen. Oben hell, unten tief,
// senkrechte Flächen springen zwischen hell und dunkel, genau das liest sich als Gold.
function polish(k) {
  const tone = (n, p, calm, deep) => {
    const h = Math.abs(Math.sin(p[0] * 127.1 + p[1] * 311.7 + p[2] * 74.7) * 43758.5453) % 1, az = Math.atan2(n[0], -n[2]);
    const t = 0.52 + n[1] * 0.75 + (0.24 * Math.cos(az * 3 + 0.9) + (h - 0.5) * 0.5) * calm - deep;
    return t < 0.16 ? 'g0' : t < 0.4 ? 'g1' : t < 0.72 ? 'g2' : t < 1.0 ? 'g3' : 'g4';
  };
  for (const f of k.faces.splice(0)) {
    if (f.col !== pal.gold && f.col !== pal.bronze) { k.faces.push(f); continue; }
    const parts = f.p.length === 4 ? ((Math.round((f.p[0][0] + f.p[0][1] * 3 + f.p[2][2]) * 40) & 1) ? [[0, 1, 2], [0, 2, 3]] : [[1, 2, 3], [1, 3, 0]]) : [f.p.map((_, i) => i)];
    for (const t of parts) {
      const p = t.map((i) => f.p[i]), c = [0, 1, 2].map((q) => p.reduce((a, v) => a + v[q], 0) / p.length);
      const g = tone(f.n, c, f.calm ?? 1, f.col === pal.bronze ? 0.36 : 0);
      k.faces.push({ ...f, p, m: t.map((i) => f.m[i]), col: pal[g], glow: GLOW[g] });
    }
  }
}

function gem(k, r, col, o) { // geschliffener Stein, zeigt nach +y
  k.loft([{ y: 0, r }, { y: r * 0.5, r: r * 0.55 }], { n: 6, col, gloss: 1, glow: 0.4, open: 'bottom', ...o });
}

function head(k) {
  k.on('head').loft([{ y: -0.03, w: 0.15, d: 0.15, c: 0.045 }, { y: 0.07, w: 0.15, d: 0.15, c: 0.045 }], { ...G, open: true });
  const from = k.faces.length;
  k.loft([
    { y: 0.045, w: 0.2, d: 0.21, c: 0.06, z: -0.012 }, { y: 0.085, w: 0.29, d: 0.3, c: 0.085, z: -0.01 }, { y: 0.17, w: 0.342, d: 0.35, c: 0.1 },
    { y: 0.306, w: 0.35, d: 0.355, c: 0.105 },
  ], { ...G, open: 'top' });
  for (const f of k.faces.slice(from)) f.calm = 0.45; // das Gesicht bleibt ruhig
  // Gegossenes Haar
  k.loft([{ y: 0.09, w: 0.3, d: 0.16, c: 0.075, z: 0.09 }, { y: 0.16, w: 0.366, d: 0.19, c: 0.09, z: 0.092 }, { y: 0.24, w: 0.378, d: 0.2, c: 0.095, z: 0.094 }, { y: 0.306, w: 0.374, d: 0.195, c: 0.095, z: 0.092 }], { ...D, open: 'top' });
  k.plate(Array.from({ length: 10 }, (_, i) => { const a = Math.PI / 2 + i * Math.PI / 5, r = i % 2 ? 0.034 : 0.076; return [Math.cos(a) * r, Math.sin(a) * r]; }), 0.026, { at: [0, 0.232, 0.197], bev: 0.008, col: 'g3', gloss: 1, glow: GLOW.g3 }); // Stern auf dem Hinterkopf
  // Pokalrand. Unter der Krone ist er hohl, das sieht man erst, wenn sie wegfliegt
  k.loft([{ y: 0.3, w: 0.374, d: 0.374, c: 0.11 }, { y: 0.35, w: 0.36, d: 0.364, c: 0.112 }, { y: 0.358, w: 0.344, d: 0.348, c: 0.107 }, { y: 0.356, w: 0.31, d: 0.314, c: 0.097, col: 'dark' }, { y: 0.315, w: 0.27, d: 0.274, c: 0.085 }], D);
  k.both((s) => {
    // Pokalhenkel
    k.tube([[s * 0.16, 0.32, 0.01], [s * 0.215, 0.342, 0.01], [s * 0.272, 0.312, 0.01], [s * 0.282, 0.245, 0.01], [s * 0.245, 0.18, 0.01], [s * 0.14, 0.13, 0.01]], [0.018, 0.021, 0.024, 0.024, 0.021, 0.017], { n: 6, ...G });
    // Weiße Augen mit Lid, das eine halb zu, die Braue darüber hoch
    const lid = s > 0 ? 0.012 : 0;
    k.loft([{ y: 0, w: 0.074, d: 0.086, c: 0.024 }, { y: 0.012, w: 0.068, d: 0.08, c: 0.023 }], { at: [s * 0.076, 0.226, -0.17], rot: [-90, 0, 0], col: 'white', gloss: 1, glow: 0.2, ink: 0.4, open: 'bottom' });
    k.loft([{ y: 0, w: 0.038, d: 0.056, c: 0.013 }, { y: 0.004, w: 0.036, d: 0.054, c: 0.013 }], { at: [s * 0.068, 0.22, -0.182], rot: [-90, 0, 0], col: 'dark', gloss: 1, ink: 0, open: 'bottom' });
    k.raw([[-0.006, -0.008, 0], [0.007, -0.008, 0], [0.007, 0.008, 0], [-0.006, 0.008, 0]], [[[3, 2, 1, 0]]], { at: [s * 0.068 + 0.008, 0.231, -0.19], col: 'white', glow: 0.7, ink: 0 });
    k.loft([{ y: 0, w: 0.084, d: 0.036, c: 0.012 }, { y: 0.02, w: 0.076, d: 0.026, c: 0.01 }], { at: [s * 0.076, 0.258 + lid, -0.17], rot: [-90, 0, 0], ...G, open: 'bottom' });
    k.group({ at: [s * 0.08, 0.292 + lid * 1.6, -0.17], rot: [0, 0, s > 0 ? 10 : -8] }, () => k.loft([{ y: 0, w: 0.09, d: 0.026, c: 0.008 }, { y: 0.024, w: 0.08, d: 0.02, c: 0.007 }], { rot: [-90, 0, 0], ...D, open: 'bottom' }));
  });
  k.loft([{ y: 0, w: 0.056, d: 0.07, c: 0.018 }, { y: 0.036, w: 0.038, d: 0.042, c: 0.013 }], { at: [0, 0.19, -0.17], rot: [-90, 0, 0], ...G, open: 'bottom' });
  // Siegerlächeln, ein Mundwinkel höher
  const face = (x, y, off) => (y < 0.085 ? -0.117 - (y - 0.045) * 1.07 : -0.16 - (y - 0.085) * 0.176) + Math.max(0, Math.abs(x) - 0.064) - off; // Gesichtsfläche unter dem Mund
  const strip = (T, B, off, o) => k.raw([...T, ...B].map(([x, y]) => [x, y, face(x, y, off)]), T.slice(1).map((_, i) => [[i, i + 1, i + 1 + T.length, i + T.length]]), { ink: 0, ...o });
  strip([[-0.08, 0.146], [-0.06, 0.137], [-0.03, 0.127], [0, 0.124], [0.032, 0.128], [0.062, 0.141], [0.088, 0.158]], [[-0.075, 0.138], [-0.058, 0.108], [-0.032, 0.085], [0, 0.077], [0.034, 0.083], [0.062, 0.108], [0.082, 0.146]], 0.006, { col: 'mouth' });
  strip([[-0.068, 0.137], [-0.056, 0.131], [-0.029, 0.121], [0, 0.118], [0.031, 0.122], [0.059, 0.135], [0.075, 0.147]], [[-0.064, 0.128], [-0.053, 0.114], [-0.028, 0.102], [0, 0.098], [0.031, 0.102], [0.057, 0.117], [0.071, 0.136]], 0.0105, { col: 'white', glow: 0.35, gloss: 1 });
}

function crown(k) {
  k.on('hat').group({ at: [0, 0.346, 0], rot: [3, 0, -5] }, () => {
    k.loft([{ y: -0.022, r: 0.192 }, { y: -0.004, r: 0.212 }, { y: 0.022, r: 0.208 }, { y: 0.034, r: 0.19 }], { n: 12, col: 'fur', gloss: 0.1, glow: 0.06 });
    k.loft([{ y: 0.02, r: 0.186 }, { y: 0.084, r: 0.196 }], { n: 12, ...G });
    k.loft([{ y: 0.07, r: 0.17 }, { y: 0.112, r: 0.16 }, { y: 0.146, r: 0.104 }, { y: 0.156, r: 0.04 }], { n: 8, col: 'velvet', gloss: 0.2, open: 'bottom' });
    // Zacken: je drei Flächen, damit sie auch von innen zu sind
    const ring = (a, r, y) => [Math.cos(a) * r, y, -Math.sin(a) * r];
    for (let i = 0; i < 6; i++) {
      const a = (i * 60 + 30) * Math.PI / 180, w = 27 * Math.PI / 180;
      k.raw([ring(a - w, 0.194, 0.08), ring(a, 0.208, 0.074), ring(a + w, 0.194, 0.08), ring(a, 0.15, 0.08), ring(a, 0.218, 0.172)],
        [[[0, 1, 4], 'g3', { glow: GLOW.g3 }], [[1, 2, 4], 'g1'], [[2, 3, 4], 'g2'], [[3, 0, 4], 'g1']], { gloss: 1, glow: GLOW.g1 });
      k.raw([[0, -0.026, 0], [0.026, 0, 0], [0, 0, -0.026], [-0.026, 0, 0], [0, 0, 0.026], [0, 0.03, 0]], [[0, 2, 1], [0, 3, 2], [0, 4, 3], [0, 1, 4], [5, 1, 2], [5, 2, 3], [5, 3, 4], [5, 4, 1]].map((f) => [f]), { at: ring(a, 0.22, 0.183), col: 'pearl', gloss: 1, glow: 0.25 });
      gem(k, 0.034, ['ruby', 'saph', 'emer'][i % 3], { at: ring(a, 0.184, 0.051), rot: [-90, i * 60 - 60, 0] });
    }
  });
}

// Umhang: hängt über der linken Schulter, rechts bleibt die Weste frei. Die Ruherichtung zeigt schräg nach hinten und die
// Grenze liegt genau an der Senkrechten, so schwingt er nach außen, aber nie in den Rücken.
function cape(k) {
  k.on('back').tube([[-0.1, 0.4, -0.155], [-0.205, 0.43, -0.06], [-0.18, 0.462, 0.09], [0, 0.468, 0.145], [0.18, 0.462, 0.09], [0.205, 0.43, -0.06], [0.1, 0.4, -0.155]], [0.026, 0.044, 0.05, 0.05, 0.05, 0.044, 0.026], { n: 6, col: 'fur', gloss: 0.1, glow: 0.06 });
  for (const [x, y, z, ry] of [[-0.12, 0.49, 0.152, 200], [0.0, 0.47, 0.192, 180], [0.12, 0.49, 0.152, 160], [0.06, 0.506, 0.152, 170], [-0.06, 0.506, 0.152, 190], [0.215, 0.462, 0.02, 90], [-0.215, 0.462, 0.02, 270], [0.155, 0.446, -0.135, 30], [-0.155, 0.446, -0.135, -30]])
    k.loft([{ y: 0, rx: 0.011, rz: 0.02 }, { y: 0.008, rx: 0.004, rz: 0.008 }], { turn: 90, at: [x, y, z], rot: [-90 + (Math.abs(x) < 0.08 && y > 0.5 ? 50 : 24), ry, 0].map((v, i) => (i === 1 ? -v : v)), n: 4, col: 'spot', ink: 0, open: 'bottom' });
  const H = 0.132, out = [34, 14, 14];
  let p = 'back', at = [-0.1, 0.43, 0.186], a = 0;
  out.forEach((o, s) => {
    a += o; const r = a * Math.PI / 180, dir = [0, -Math.cos(r), Math.sin(r)];
    p = k.swing(p, { at, dir, len: H, stiff: 0.03, damp: 0.16, grav: 6, max: o + 2 });
    k.on(p); cloth(k, [0.205 + s * 0.032, 0.24 + s * 0.032], H, s, -a);
    at = dir.map((v) => v * H);
  });
}
function cloth(k, [w0, w1], H, s, tilt) {
  const last = s === 2, U = [-0.5, -0.4, -0.2, 0, 0.2, 0.4, 0.5], fold = [0, 0.008, -0.016, 0.016, -0.016, 0.008, 0], V = [], F = [], n = U.length;
  const rows = last ? [[0.02, 0], [-H, 1], [-H - 0.035, 1.06]] : [[0.02, 0], [-H - 0.014, 1]], th = 0.01 - s * 0.0012;
  for (const t of [th, -th]) for (const [y, v] of rows) U.forEach((u, i) => V.push([u * (w0 + (w1 - w0) * v), y, fold[i] * (0.5 + 0.4 * s + 0.4 * v) + t]));
  const m = rows.length, o = m * n;
  for (let r = 0; r + 1 < m; r++) for (let i = 0; i + 1 < n; i++) {
    const a = r * n + i, b = a + n, rim = i === 0 || i === n - 2 || r === 1;
    F.push([[b, b + 1, a + 1, a], rim ? 'fur' : 'velvet'], [[o + a, o + a + 1, o + b + 1, o + b], rim ? 'fur' : 'velvet2']);
  }
  for (let r = 0; r + 1 < m; r++) { const a = r * n, b = a + n; F.push([[b, a, o + a, o + b], 'fur'], [[a + n - 1, b + n - 1, o + b + n - 1, o + a + n - 1], 'fur']); }
  const e = (m - 1) * n;
  for (let i = 0; i + 1 < n; i++) F.push([[e + i + 1, e + i, o + e + i, o + e + i + 1], last ? 'fur' : 'velvet2', last ? {} : { ink: 0 }]);
  const from = k.faces.length, t = tilt * Math.PI / 180, d = [0, -Math.cos(t), -Math.sin(t)];
  k.raw(V, F, { gloss: 0.2, rot: [tilt, 0, 0] });
  // Umrisslinie nur an den Seiten, sonst zeichnet sie an jeder Naht einen Strich
  for (const f of k.faces.slice(from)) f.m = f.m.map((m, i) => { const q = f.p[i], along = q[1] * d[1] + q[2] * d[2]; if (last && along > H) return m; const c = m[1] * d[1] + m[2] * d[2]; return [m[0], m[1] - d[1] * c, m[2] - d[2] * c]; });
}

function body(k) {
  k.on('chest').loft([{ y: -0.07, w: 0.24, d: 0.18, c: 0.06 }, { y: 0.004, w: 0.31, d: 0.23, c: 0.075 }], G);
  k.loft([{ y: 0.43, w: 0.28, d: 0.23, c: 0.074 }, { y: 0.475, w: 0.24, d: 0.2, c: 0.066 }], G);
  vest(k);
  // Siegermedaille am blauen Band, hoch genug, dass die Waffe sie nicht verdeckt
  k.both((s) => k.raw([[s * 0.138, 0.414, -0.136], [s * 0.112, 0.438, -0.128], [s * 0.004, 0.33, -0.177], [s * 0.036, 0.325, -0.175]], [[s > 0 ? [0, 3, 2, 1] : [1, 2, 3, 0]]], { col: 'band', ink: 0, glow: 0.1 }));
  k.group({ at: [0, 0.3, -0.172], rot: [-2, 0, 0] }, () => {
    k.cyl(0.052, 0.048, 0.022, { rot: [-90, 0, 0], n: 10, col: 'g3', gloss: 1, glow: GLOW.g3 });
    k.box(0.015, 0.054, 0.012, { at: [0.003, 0, -0.012], b: 0.003, col: 'g0', ink: 0 });
  });
  k.on('hips').loft([{ y: -0.115, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.06, w: 0.335, d: 0.245, c: 0.062 }, { y: 0.06, w: 0.36, d: 0.262, c: 0.066 }, { y: 0.115, w: 0.32, d: 0.235, c: 0.06 }], G);
  k.loft([{ y: 0.046, w: 0.376, d: 0.28, c: 0.07 }, { y: 0.096, w: 0.368, d: 0.272, c: 0.07 }, { y: 0.119, w: 0.33, d: 0.242, c: 0.062 }], { col: 'marble', gloss: 1 });
  // Meistergürtel mit großer Platte und einer Eins
  k.cyl(0.074, 0.066, 0.03, { at: [0, 0.066, -0.147], rot: [-90, 0, 0], n: 12, b: 0.007, col: 'g2', gloss: 1, glow: GLOW.g2 });
  k.cyl(0.052, 0.05, 0.01, { at: [0, 0.066, -0.166], rot: [-90, 0, 0], n: 12, col: 'g4', gloss: 1, glow: GLOW.g4, ink: 0, open: 'bottom' });
  k.raw([[0.012, 0.032, 0], [0.012, 0.1, 0], [-0.004, 0.1, 0], [-0.024, 0.084, 0], [-0.018, 0.074, 0], [-0.004, 0.082, 0], [-0.004, 0.032, 0]].map(([x, y, z]) => [-x, y, z]), [[[0, 1, 2, 6]], [[2, 3, 4, 5]]], { at: [0, 0, -0.1745], col: 'velvet', ink: 0 });
  k.both((s) => k.box(0.046, 0.066, 0.03, { at: [s * 0.128, 0.07, -0.126], rot: [0, -s * 24, 0], b: 0.008, col: 'g3', gloss: 1, glow: GLOW.g3 }));
}

function limbs(k) {
  k.both((s, S) => {
    k.on('arm' + S).loft([
      { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.128, d: 0.14, c: 0.045 }, { y: -0.05, w: 0.142, d: 0.15, c: 0.046 }, { y: -0.2, w: 0.122, d: 0.128, c: 0.04 }, { y: -0.268, w: 0.066, d: 0.07, c: 0.022 },
    ], G);
    k.on('fore' + S).loft([{ y: 0.04, w: 0.066, d: 0.07, c: 0.022 }, { y: 0.0, w: 0.106, d: 0.112, c: 0.034 }, { y: -0.13, w: 0.104, d: 0.108, c: 0.034 }], G);
    k.loft([{ y: -0.19, w: 0.108, d: 0.112, c: 0.034 }, { y: -0.12, w: 0.128, d: 0.132, c: 0.042 }], { col: 'fur', gloss: 0.2 });
    fist(k, S, 'gold', s);
    k.on('thigh' + S).loft([
      { y: 0.055, w: 0.11, d: 0.13, c: 0.035, x: -s * 0.006 }, { y: 0.01, w: 0.15, d: 0.18, c: 0.045, x: -s * 0.006 }, { y: -0.15, w: 0.15, d: 0.17, c: 0.044 }, { y: -0.33, w: 0.13, d: 0.142, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
    ], G);
    k.on('shin' + S).loft([
      { y: 0.052, w: 0.085, d: 0.095, c: 0.03 }, { y: 0.005, w: 0.126, d: 0.138, c: 0.038 }, { y: -0.12, w: 0.126, d: 0.142, c: 0.04 }, { y: -0.225, w: 0.13, d: 0.142, c: 0.04 }, { y: -0.25, w: 0.11, d: 0.12, c: 0.035 },
    ], G);
    foot(k, S, 'gold', 'marble');
  });
}

export default {
  id: 'gold', name: 'Goldjunge', text: 'Erster Platz. Auch in Bescheidenheit.', color: 0xb8862a, pal,
  arm: { sleeve: 0xf0b820, glove: 0xffdc50, accent: pal.velvet },
  build(k) { body(k); limbs(k); head(k); crown(k); cape(k); polish(k); },
};
