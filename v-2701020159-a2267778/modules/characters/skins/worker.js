// Kalle Kran: Hafenarbeiter mit Schutzhelm, Gehörschutz und Warnweste. Das ist die Grundfigur,
// aus ihren Teilen (body, legs, arms ...) setzen sich auch andere Skins zusammen.
export const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec, shirt: 0xe8662a, pants: 0x2b3f5c, boot: 0x8a5a30, sole: 0x26221f,
  glove: 0x2f3a44, skin: 0xf2b88f, helmet: 0xf6f4ec, belt: 0x5a3a22, dark: 0x23292f, ear: 0xe04a2f, hair: 0x5b3a24,
};

// Rumpf. grow = etwas dicker, vest = Warnweste mit Reflektorstreifen
export function torso(k, o = {}) {
  const g = o.grow ?? 0, base = o.col ?? 'shirt';
  k.on('chest').loft([
    { y: -0.05, w: 0.27 + g, d: 0.19 + g, c: 0.05 }, { y: 0.01, w: 0.33 + g, d: 0.235 + g, c: 0.06 },
    { y: 0.14, w: 0.385 + g, d: 0.26 + g, c: 0.07 }, { y: 0.30, w: 0.45 + g, d: 0.285 + g, c: 0.085 },
    { y: 0.385, w: 0.43 + g, d: 0.27 + g, c: 0.09 }, { y: 0.45, w: 0.27, d: 0.215, c: 0.07 }, { y: 0.475, w: 0.17, d: 0.165, c: 0.05 },
  ], { col: base });
}

export function vest(k, o = {}) {
  const v = o.col ?? 'vest', st = o.strip ?? 'strip', g = 0.022 + (o.grow ?? 0);
  const R = [
    { y: 0.0, w: 0.335 + g, d: 0.24 + g, c: 0.062 }, { y: 0.14, w: 0.385 + g, d: 0.262 + g, c: 0.072 },
    { y: 0.30, w: 0.445 + g, d: 0.288 + g, c: 0.088 }, { y: 0.392, w: 0.425 + g, d: 0.276 + g, c: 0.09 }, { y: 0.452, w: 0.263 + g, d: 0.214 + g, c: 0.07 },
  ];
  k.on('chest').loft(R, { col: v, gloss: 0.35 });
  // Reflektorstreifen quer und als Hosenträger, immer 6 mm vor der Weste
  const h = g + 0.012;
  k.loft([{ y: 0.075, w: 0.361 + h, d: 0.252 + h, c: 0.068 }, { y: 0.125, w: 0.381 + h, d: 0.261 + h, c: 0.071 }], { col: st, gloss: 1, glow: 0.12 });
  const front = (y) => { const i = R.findIndex((r) => r.y >= y), a = R[i - 1], b = R[i], t = (y - a.y) / (b.y - a.y); return (a.d + (b.d - a.d) * t) / 2 + 0.006; };
  k.both((s) => {
    for (const z of [-1, 1]) {
      const a = z * front(0.127), b = z * front(0.3), c = z * front(0.392);
      k.raw([
        [s * 0.105, 0.127, a], [s * 0.15, 0.127, a], [s * 0.155, 0.302, b], [s * 0.11, 0.302, b], [s * 0.148, 0.398, c], [s * 0.103, 0.398, c],
      ], (z * s > 0 ? [[[0, 1, 2, 3]], [[3, 2, 4, 5]]] : [[[3, 2, 1, 0]], [[5, 4, 2, 3]]]), { col: st, gloss: 1, glow: 0.12, ink: 0 });
    }
  });
  if (o.zip !== false) k.box(0.014, 0.36, 0.012, { at: [0, 0.2, -front(0.2) + 0.001], rot: [3.2, 0, 0], b: 0.004, col: 'dark', ink: 0 });
}

export function hips(k, o = {}) {
  k.on('hips').loft([
    { y: -0.115, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.06, w: 0.32, d: 0.235, c: 0.06 }, { y: 0.06, w: 0.345, d: 0.25, c: 0.065 }, { y: 0.115, w: 0.31, d: 0.225, c: 0.06 },
  ], { col: o.col ?? 'pants' });
  if (o.belt !== null) {
    k.loft([{ y: 0.05, w: 0.362, d: 0.268, c: 0.068 }, { y: 0.098, w: 0.355, d: 0.262, c: 0.068 }], { col: o.belt ?? 'belt', gloss: 0.7 });
    k.box(0.07, 0.056, 0.02, { at: [0, 0.074, -0.137], b: 0.008, col: o.buckle ?? 'strip', gloss: 1 });
  }
}

export function legs(k, o = {}) {
  const p = o.col ?? 'pants', shin = o.shin ?? p, boot = o.boot ?? 'boot', w = o.wide ?? 0;
  k.both((s, S) => {
    k.on('thigh' + S).loft([
      { y: 0.055, w: 0.11, d: 0.13, c: 0.035 }, { y: 0.01, w: 0.158 + w, d: 0.182 + w, c: 0.045 }, { y: -0.15, w: 0.148 + w, d: 0.168 + w, c: 0.042 },
      { y: -0.33, w: 0.128 + w, d: 0.14 + w, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
    ], { col: p });
    k.on('shin' + S).loft([
      { y: 0.052, w: 0.085, d: 0.095, c: 0.03 }, { y: 0.005, w: 0.124 + w, d: 0.136 + w, c: 0.038 }, { y: -0.12, w: 0.124 + w, d: 0.14 + w, c: 0.04 }, { y: -0.225, w: 0.128 + w, d: 0.14 + w, c: 0.04 }, { y: -0.25, w: 0.11, d: 0.12, c: 0.035 },
    ], { col: shin });
    if (o.stripe !== null) k.loft([{ y: -0.165, w: 0.136 + w, d: 0.152 + w, c: 0.043 }, { y: -0.12, w: 0.134 + w, d: 0.15 + w, c: 0.043 }], { col: o.stripe ?? 'strip', gloss: 1, glow: 0.12 });
    if (o.pad !== null) k.box(0.1, 0.105, 0.04, { at: [0, -0.005, -0.072], b: 0.016, col: o.pad ?? 'dark', tx: 0.86 });
    foot(k, S, boot, o.sole ?? 'sole');
  });
}

export function foot(k, S, col, sole = 'sole') {
  k.on('foot' + S).loft([
    { y: -0.045, w: 0.125, d: 0.15, c: 0.035 }, { y: 0.045, w: 0.122, d: 0.132, c: 0.036 }, { y: 0.10, w: 0.142, d: 0.152, c: 0.042 }, { y: 0.118, w: 0.125, d: 0.135, c: 0.038 },
  ], { col });
  k.loft([
    { y: -0.074, w: 0.136, d: 0.272, c: 0.045, z: -0.05 }, { y: -0.03, w: 0.134, d: 0.262, c: 0.045, z: -0.052, sz: 0.06 }, { y: 0.018, w: 0.105, d: 0.17, c: 0.04, z: -0.035, sz: 0.32 },
  ], { col });
  k.loft([{ y: -0.1, w: 0.138, d: 0.276, c: 0.045, z: -0.05 }, { y: -0.07, w: 0.148, d: 0.29, c: 0.048, z: -0.05 }], { col: sole, gloss: 0.2 });
}

// Arme. sleeve = Ärmelfarbe, fore = Unterarm, long = Ärmel bis zum Handgelenk
export function arms(k, o = {}) {
  const sl = o.sleeve ?? 'shirt', fo = o.fore ?? (o.long ? sl : 'skin'), gl = o.glove ?? 'glove', w = o.wide ?? 0;
  k.both((s, S) => {
    k.on('arm' + S).loft([
      { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.124 + w, d: 0.136 + w, c: 0.045 }, { y: -0.05, w: 0.136 + w, d: 0.146 + w, c: 0.045 },
      { y: -0.15, w: 0.13 + w, d: 0.138 + w, c: 0.042 }, { y: -0.165, w: 0.105, d: 0.11, c: 0.035 },
    ], { col: sl });
    k.loft([{ y: -0.155, w: 0.096, d: 0.102, c: 0.03 }, { y: -0.235, w: 0.092, d: 0.098, c: 0.03 }, { y: -0.268, w: 0.062, d: 0.066, c: 0.022 }], { col: o.upper ?? fo });
    k.on('fore' + S).loft([
      { y: 0.036, w: 0.062, d: 0.066, c: 0.022 }, { y: 0.004, w: 0.098 + w, d: 0.104 + w, c: 0.032 }, { y: -0.09, w: 0.098 + w, d: 0.102 + w, c: 0.032 }, { y: -0.19, w: 0.08 + w, d: 0.084 + w, c: 0.028 },
    ], { col: fo });
    fist(k, S, gl, s);
  });
}

export function fist(k, S, col, s = 1) {
  k.on('hand' + S).loft([{ y: 0.052, w: 0.104, d: 0.108, c: 0.03 }, { y: 0.0, w: 0.112, d: 0.114, c: 0.032 }, { y: -0.012, w: 0.09, d: 0.092, c: 0.026 }], { col, gloss: 0.6 });
  k.box(0.1, 0.105, 0.112, { at: [0, -0.058, 0], b: 0.026, col });
  k.box(0.045, 0.07, 0.044, { at: [-s * 0.056, -0.046, 0.026], rot: [18, 0, s * 12], b: 0.014, col });
}

// Kopf mit Hals und Spielzeuggesicht
export function head(k, o = {}) {
  const c = o.col ?? 'skin';
  k.on('head').loft([{ y: -0.02, w: 0.14, d: 0.14, c: 0.04 }, { y: 0.07, w: 0.14, d: 0.14, c: 0.04 }], { col: c });
  k.loft([
    { y: 0.045, w: 0.2, d: 0.21, c: 0.06, z: -0.012 }, { y: 0.085, w: 0.29, d: 0.3, c: 0.085, z: -0.01 }, { y: 0.17, w: 0.342, d: 0.35, c: 0.1 },
    { y: 0.31, w: 0.35, d: 0.355, c: 0.105 }, { y: 0.4, w: 0.29, d: 0.3, c: 0.095 }, { y: 0.435, w: 0.17, d: 0.18, c: 0.06 },
  ], { col: c });
  if (o.eyes !== null) k.both((s) => {
    k.box(0.046, 0.07, 0.02, { at: [s * 0.072, 0.225, -0.174], b: 0.009, col: o.eyes ?? 'dark', gloss: 1, ink: 0 });
    if (o.brow !== null) k.box(0.078, 0.022, 0.024, { at: [s * 0.076, 0.283, -0.176], rot: [0, 0, s * (o.mood ?? 14)], b: 0.007, col: o.brow ?? 'hair', ink: 0 });
  });
  if (o.nose !== null) k.box(0.05, 0.052, 0.045, { at: [0, 0.185, -0.185], b: 0.016, col: o.nose ?? c });
}

export function helmet(k, o = {}) {
  const c = o.col ?? 'helmet';
  k.on('hat').loft([
    { y: 0.285, w: 0.42, d: 0.46, c: 0.14, z: -0.02 }, { y: 0.303, w: 0.436, d: 0.476, c: 0.145, z: -0.02 }, { y: 0.318, w: 0.4, d: 0.42, c: 0.135 },
    { y: 0.4, w: 0.375, d: 0.395, c: 0.13 }, { y: 0.46, w: 0.29, d: 0.31, c: 0.11 }, { y: 0.488, w: 0.16, d: 0.18, c: 0.06 },
  ], { col: c, gloss: 0.9 });
  k.loft([{ y: 0.318, w: 0.07, d: 0.41, c: 0.02 }, { y: 0.41, w: 0.07, d: 0.39, c: 0.03 }, { y: 0.478, w: 0.07, d: 0.3, c: 0.02 }, { y: 0.502, w: 0.05, d: 0.2, c: 0.015 }], { col: o.rib ?? c, gloss: 0.9 });
}

export function earmuffs(k, o = {}) {
  k.on('head').both((s) => {
    k.cyl(0.075, 0.066, 0.05, { at: [s * 0.198, 0.215, 0.012], rot: [0, 0, -s * 90], n: 8, b: 0.012, col: o.col ?? 'ear', gloss: 0.8 });
    k.box(0.02, 0.1, 0.03, { at: [s * 0.2, 0.295, 0.012], b: 0.006, col: 'dark' });
  });
}

export default {
  id: 'worker', name: 'Kalle Kran', text: 'Macht seit 20 Jahren Pause. Außer jetzt.', color: 0xe8662a, pal,
  arm: { sleeve: pal.shirt, glove: pal.glove, accent: pal.vest },
  build(k) {
    torso(k); vest(k); hips(k); legs(k); arms(k);
    head(k); helmet(k); earmuffs(k);
    // Schnauzbart
    k.on('head').both((s) => k.box(0.085, 0.036, 0.034, { at: [s * 0.036, 0.142, -0.176], rot: [0, 0, s * -16], b: 0.012, col: 'hair' }));
    // Werkzeug am Gürtel
    k.on('hips');
    k.box(0.05, 0.12, 0.1, { at: [0.196, 0.01, 0.03], b: 0.014, col: 'belt' });
    k.box(0.022, 0.13, 0.026, { at: [0.2, 0.085, 0.045], b: 0.006, col: 'ear' });
    k.box(0.05, 0.09, 0.09, { at: [-0.194, 0.02, -0.02], b: 0.014, col: 'belt' });
    k.on('chest').box(0.075, 0.062, 0.03, { at: [-0.128, 0.225, -0.166], rot: [-5, 0, 0], b: 0.01, col: 'dark' }); // Funkgerät
    k.cyl(0.008, 0.006, 0.09, { at: [-0.152, 0.29, -0.17], n: 5, col: 'dark' });
  },
};
