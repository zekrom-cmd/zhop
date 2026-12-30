// Kupferkopf: Helmtaucher von früher. Die runde Kupferkugel ist das Erkennungszeichen, alles andere ordnet sich unter.
const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  copper: 0xc9713c, copperHi: 0xd98450, copperLo: 0xb05c2e, brass: 0xe3b34c, brassLo: 0xb98a34,
  glass: 0x0e5c63, glassHi: 0x3fa6a6, glassLo: 0x0a4047,
  suit: 0xc0a56b, glove: 0x9a3a2a, cuff: 0x6e2a20,
  belt: 0x4e3524, lead: 0x6d7880, leather: 0x6a4429, dark: 0x23292f,
  hose: 0xb23a2c, hoseLo: 0x7e261d, skin: 0xf2b88f, hair: 0x5b3a24, star: 0xf2788a,
};

// Niete: kleiner Knopf mit 5 Ecken, zeigt in Richtung der lokalen y-Achse
const bolt = (k, at, r = 0.013, h = 0.014, rot) => k.loft([{ y: -0.008, r }, { y: h, r: r * 0.7 }], { at, rot, n: 5, open: 'bottom', col: 'brass', gloss: 1, ink: 0.4 });

// Bullauge: Ring mit versenktem, gewölbtem Glas. Schaut in Richtung der lokalen y-Achse
function porthole(k, r, h, n, o) {
  const w = r * 0.26, sky = (a) => (a > 60 && a < 130 ? 'glassHi' : a > 200 && a < 340 ? 'glassLo' : 'glass');
  k.loft([
    { y: 0, r, col: 'brassLo' }, { y: h, r, col: 'brass' }, { y: h + 0.009, r: r - 0.01, col: 'brass' }, { y: h + 0.009, r: r - w, col: 'brassLo' },
    { y: h - 0.012, r: r - w - 0.006, col: sky, glow: 0.22 }, { y: h + 0.002, r: (r - w) * 0.55, glow: 0.3 },
  ], { n, open: 'bottom', top: 'glass', gloss: 1, ...o });
}

export default {
  id: 'diver', name: 'Kupferkopf', text: 'Taucht immer auf, wenn du gerade nachlädst.', color: 0x17808a, pal,
  arm: { sleeve: pal.suit, glove: pal.glove, accent: pal.copper },
  build(k) {
    /* Rumpf und Warnweste, etwas dicker als die Grundfigur. Die Weste läuft über beide Schultern */
    k.on('chest').loft([{ y: -0.055, w: 0.29, d: 0.21, c: 0.05 }, { y: -0.01, w: 0.35, d: 0.25, c: 0.06 }], { col: 'suit', gloss: 0.15 });
    k.loft([
      { y: -0.028, w: 0.374, d: 0.274, c: 0.066 }, { y: 0.14, w: 0.424, d: 0.298, c: 0.075 }, { y: 0.30, w: 0.48, d: 0.322, c: 0.09 }, { y: 0.392, w: 0.448, d: 0.306, c: 0.095 }, { y: 0.458, w: 0.33, d: 0.262, c: 0.085 },
    ], { col: 'vest', gloss: 0.35 });
    k.loft([{ y: 0.05, w: 0.412, d: 0.297, c: 0.072 }, { y: 0.10, w: 0.427, d: 0.305, c: 0.075 }], { col: 'strip', gloss: 1, glow: 0.12 });
    for (const s of [-1, 1]) for (const z of [-1, 1]) {
      const p = [[0.098, 0.152], [0.30, 0.167], [0.38, 0.163]].slice(0, z < 0 ? 2 : 3); // vorn endet der Streifen an der Halsplatte
      k.raw(p.flatMap(([y, d]) => [[s * 0.088, y, z * d], [s * 0.136, y, z * d]]), p.slice(1).map((_, j) => { const i = j * 2, f = [i, i + 1, i + 3, i + 2]; return [s * z > 0 ? f : f.reverse()]; }), { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
    }

    /* Halsplatte aus Kupfer mit Nieten: schaut vorn und hinten zwischen den Trägern heraus */
    k.loft([
      { y: 0.342, w: 0.38, d: 0.388, c: 0.05, sz: 0.24, col: 'brassLo' }, { y: 0.364, w: 0.38, d: 0.388, c: 0.05, sz: 0.24, col: 'brass' }, { y: 0.366, w: 0.344, d: 0.348, c: 0.026, sz: 0.24, col: 'copper' },
      { y: 0.43, w: 0.286, d: 0.322, c: 0.03, sz: 0.04, col: 'copperHi' }, { y: 0.462, w: 0.24, d: 0.30, c: 0.04 },
    ], { col: 'copper', gloss: 1, open: 'top' });
    k.loft([{ y: 0.445, r: 0.174 }, { y: 0.488, r: 0.174 }, { y: 0.498, r: 0.156 }], { n: 12, col: 'brass', gloss: 1 });
    for (const x of [0.046, 0.137]) for (const s of [-1, 1]) for (const v of [-1, 1]) bolt(k, [s * x, 0.364 + v * 0.181 * 0.24, v * 0.181], 0.014, 0.013);

    /* Helm */
    k.on('hat').ball(0.24, 0.24, 0.24, { at: [0, 0.24, 0], n: 12, m: 7, gloss: 1, col: (a, b) => (b < 0 ? 'copper' : ['copper', 'copperHi', 'copper', 'copperLo'][(Math.round(a / 30) * 3 + b * 5) % 4]) });
    k.group({ at: [0, 0.235, -0.18], rot: [-90, 0, 0] }, () => {
      porthole(k, 0.146, 0.055, 12, {});
      for (let i = 0; i < 8; i++) { const a = (i + 0.5) * Math.PI / 4; bolt(k, [Math.cos(a) * 0.125, 0.064, Math.sin(a) * 0.125], 0.016, 0.014); }
      for (const q of [-0.037, 0.037]) { // Gitter
        k.loft([{ y: -0.112, w: 0.012, d: 0.012 }, { y: 0.112, w: 0.012, d: 0.012 }], { at: [q, 0.066, 0], rot: [90, 0, 0], open: true, col: 'brass', gloss: 1, ink: 0.4 });
        k.loft([{ y: -0.112, w: 0.012, d: 0.012 }, { y: 0.112, w: 0.012, d: 0.012 }], { at: [0, 0.061, q], rot: [0, 0, 90], open: true, col: 'brass', gloss: 1, ink: 0.4 });
      }
    });
    k.both((s) => k.group({ at: [s * 0.198, 0.262, -0.052], rot: [0, s * 16, -s * 90] }, () => porthole(k, 0.078, 0.042, 8, {})));
    // Blinder Passagier: ein Seestern
    k.group({ at: [0.118, 0.401, -0.118], rot: [-44, 135, 20] }, () => {
      const ring = (q, z) => Array.from({ length: 10 }, (_, i) => { const a = (i * 36 + 90) * Math.PI / 180, r = (i % 2 ? 0.036 : 0.072) * q; return [Math.cos(a) * r, Math.sin(a) * r, z - (i % 2 ? 0 : 0.006)]; });
      k.raw([...ring(1.04, -0.022), ...ring(1, 0.004), [0, 0, 0.026]], Array.from({ length: 10 }, (_, i) => i).flatMap((i) => { const j = (i + 1) % 10; return [[[i, j, 10 + j, 10 + i]], [[10 + i, 10 + j, 20]]]; }), { col: 'star', gloss: 0.3 });
    });
    k.loft([{ y: 0.468, r: 0.05 }, { y: 0.492, r: 0.05 }, { y: 0.503, r: 0.036 }], { n: 6, col: 'brass', gloss: 1, open: 'bottom' });
    // Luftanschluss hinten, daran baumelt der abgeschnittene Schlauch
    k.loft([{ y: 0, r: 0.05, col: 'brassLo' }, { y: 0.05, r: 0.045 }, { y: 0.075, r: 0.036 }], { at: [0, 0.30, 0.205], rot: [105, 0, 0], n: 8, col: 'brass', gloss: 1, open: 'bottom' });
    const hose = (a, b) => (b % 2 ? 'hose' : 'hoseLo');
    const h1 = k.swing('hat', { at: [0, 0.286, 0.262], dir: [0, -1, 0.42], len: 0.17, stiff: 0.22, damp: 0.2, max: 50 });
    k.on(h1).tube([[0, 0.02, -0.02], [0, -0.05, 0.022], [0, -0.10, 0.042], [0, -0.155, 0.055], [0, -0.17, 0.058]], 0.03, { n: 6, col: hose, gloss: 0.6 });
    const h2 = k.swing(h1, { at: [0, -0.16, 0.057], dir: [0, -1, 0.1], len: 0.17, stiff: 0.12, damp: 0.16, max: 45 });
    k.on(h2).tube([[0, 0.012, 0], [0, -0.05, 0.004], [0, -0.10, 0.008], [0, -0.15, 0.012]], 0.029, { n: 6, col: hose, gloss: 0.6 });
    k.loft([{ y: -0.185, r: 0.036 }, { y: -0.145, r: 0.036 }], { at: [0, 0, 0.013], n: 6, col: 'brass', gloss: 1 });

    /* Unter dem Helm steckt ein kleiner Kopf mit Wollmütze, den sieht man erst, wenn der Helm wegfliegt */
    k.on('head').loft([{ y: 0.05, w: 0.15, d: 0.16, c: 0.05 }, { y: 0.10, w: 0.27, d: 0.28, c: 0.08 }, { y: 0.29, w: 0.28, d: 0.29, c: 0.085 }], { col: 'skin', glow: 0.3 });
    k.loft([{ y: 0.275, w: 0.30, d: 0.31, c: 0.09 }, { y: 0.32, w: 0.30, d: 0.31, c: 0.09 }, { y: 0.40, w: 0.17, d: 0.18, c: 0.06 }], { col: 'hose', glow: 0.3 });
    k.both((s) => k.loft([{ y: 0.19, w: 0.04, d: 0.016 }, { y: 0.25, w: 0.04, d: 0.016 }], { at: [s * 0.06, 0, -0.147], col: 'dark' }));
    k.loft([{ y: 0.12, w: 0.15, d: 0.03, c: 0.01 }, { y: 0.16, w: 0.07, d: 0.03, c: 0.01 }], { at: [0, 0, -0.15], col: 'hair', glow: 0.3 });

    /* Becken mit Bleigurt */
    k.on('hips').loft([{ y: -0.12, w: 0.24, d: 0.19, c: 0.05 }, { y: -0.06, w: 0.35, d: 0.258, c: 0.065 }, { y: 0.06, w: 0.365, d: 0.27, c: 0.068 }, { y: 0.115, w: 0.33, d: 0.245, c: 0.06 }], { col: 'suit', gloss: 0.15 });
    k.loft([{ y: -0.004, w: 0.383, d: 0.288, c: 0.07 }, { y: 0.054, w: 0.383, d: 0.288, c: 0.07 }], { col: 'belt', gloss: 0.6 });
    k.loft([{ y: -0.01, w: 0.08, d: 0.03, c: 0.01 }, { y: 0.06, w: 0.08, d: 0.03, c: 0.01 }], { at: [0, 0, -0.147], col: 'brass', gloss: 1 });
    for (const [x, z, r] of [[-0.118, -0.137, -14], [0.118, -0.137, 14], [-0.085, 0.152, 0], [0.085, 0.152, 0]]) k.loft([{ y: -0.034, w: 0.082, d: 0.044, c: 0.012 }, { y: 0.064, w: 0.074, d: 0.04, c: 0.012 }], { at: [x, 0, z], rot: [0, r, 0], col: 'lead', gloss: 0.6 });

    /* Beine: weiter Anzug, staucht sich über den Bleischuhen */
    k.both((s, S) => {
      k.on('thigh' + S).loft([
        { y: 0.055, w: 0.12, d: 0.14, c: 0.035, glow: 0.18 }, { y: 0.005, w: 0.178, d: 0.202, c: 0.05 }, { y: -0.05, w: 0.18, d: 0.203, c: 0.05 }, { y: -0.16, w: 0.176, d: 0.193, c: 0.05 }, { y: -0.28, w: 0.158, d: 0.171, c: 0.045 }, { y: -0.33, w: 0.148, d: 0.16, c: 0.042, glow: 0.2 }, { y: -0.392, w: 0.09, d: 0.10, c: 0.03 },
      ], { col: 'suit', gloss: 0.15 }); // verdeckte Enden leuchten etwas, sonst sind die Gelenke beim Beugen schmutzig
      k.on('shin' + S).loft([
        { y: 0.052, w: 0.09, d: 0.10, c: 0.03, glow: 0.2 }, { y: 0.0, w: 0.142, d: 0.155, c: 0.042 }, { y: -0.09, w: 0.15, d: 0.165, c: 0.046 }, { y: -0.18, w: 0.18, d: 0.194, c: 0.052 }, { y: -0.235, w: 0.155, d: 0.17, c: 0.045 },
      ], { col: 'suit', gloss: 0.15 });
      k.box(0.118, 0.124, 0.032, { at: [0, -0.012, -0.078], b: 0.013, col: 'glove', tx: 0.86 });
      // Schuh: Leder, dicke Bleisohle, Kappe aus Messing
      k.on('foot' + S).loft([{ y: -0.05, w: 0.14, d: 0.165, c: 0.04 }, { y: 0.05, w: 0.14, d: 0.155, c: 0.04 }, { y: 0.095, w: 0.156, d: 0.17, c: 0.045 }], { col: 'leather' });
      k.loft([{ y: -0.06, w: 0.156, d: 0.28, c: 0.045, z: -0.055 }, { y: -0.018, w: 0.15, d: 0.27, c: 0.045, z: -0.055 }, { y: 0.03, w: 0.112, d: 0.175, c: 0.04, z: -0.033, sz: 0.3 }], { col: 'leather' });
      k.loft([{ y: -0.1, w: 0.168, d: 0.305, c: 0.052, z: -0.056 }, { y: -0.05, w: 0.18, d: 0.322, c: 0.057, z: -0.056 }], { col: 'lead', gloss: 0.6 });
      k.loft([{ y: -0.054, w: 0.172, d: 0.115, c: 0.048, z: -0.155 }, { y: -0.012, w: 0.166, d: 0.11, c: 0.048, z: -0.15 }, { y: 0.016, w: 0.125, d: 0.075, c: 0.03, z: -0.138 }], { col: 'brass', gloss: 1, open: 'bottom' });
      k.loft([{ y: 0.036, w: 0.156, d: 0.174, c: 0.047 }, { y: 0.064, w: 0.158, d: 0.175, c: 0.048 }], { col: 'belt', gloss: 0.6 }); // Riemen um den Knöchel, Schnalle außen
      k.loft([{ y: 0.03, w: 0.014, d: 0.04, c: 0.004 }, { y: 0.07, w: 0.014, d: 0.04, c: 0.004 }], { at: [s * 0.08, 0, 0], col: 'brass', gloss: 1 });
    });

    // Tauchermesser am rechten Oberschenkel
    k.on('thighR').loft([{ y: -0.23, w: 0.026, d: 0.036, c: 0.008 }, { y: -0.21, w: 0.03, d: 0.05, c: 0.01 }, { y: -0.10, w: 0.03, d: 0.05, c: 0.01 }], { at: [0.098, 0, 0.005], rot: [0, 0, -2], col: 'belt', gloss: 0.7 });
    k.loft([{ y: -0.10, w: 0.034, d: 0.066, c: 0.008 }, { y: -0.086, w: 0.034, d: 0.066, c: 0.008 }], { at: [0.1, 0, 0.005], col: 'brass', gloss: 1 });
    k.loft([{ y: -0.09, w: 0.026, d: 0.034, c: 0.008 }, { y: -0.03, w: 0.03, d: 0.04, c: 0.01 }], { at: [0.1, 0, 0.005], col: 'hose' });

    /* Arme: weite Ärmel, dicke Handschuhe mit Stulpe */
    k.both((s, S) => {
      k.on('arm' + S).loft([
        { y: 0.062, w: 0.07, d: 0.08, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.138, d: 0.15, c: 0.045 }, { y: -0.06, w: 0.156, d: 0.166, c: 0.05 }, { y: -0.17, w: 0.14, d: 0.149, c: 0.045 }, { y: -0.21, w: 0.13, d: 0.138, c: 0.042, glow: 0.18 }, { y: -0.27, w: 0.075, d: 0.08, c: 0.025 },
      ], { col: 'suit', gloss: 0.15 });
      k.on('fore' + S).loft([
        { y: 0.04, w: 0.075, d: 0.08, c: 0.025, glow: 0.18 }, { y: 0.0, w: 0.122, d: 0.128, c: 0.038 }, { y: -0.10, w: 0.122, d: 0.126, c: 0.038 }, { y: -0.15, w: 0.10, d: 0.104, c: 0.03 },
      ], { col: 'suit', gloss: 0.15 });
      k.loft([{ y: -0.13, w: 0.134, d: 0.138, c: 0.042, col: 'cuff' }, { y: -0.155, w: 0.132, d: 0.136, c: 0.042, col: 'glove' }, { y: -0.21, w: 0.108, d: 0.112, c: 0.034 }], { col: 'glove' });
      k.on('hand' + S).box(0.112, 0.118, 0.124, { at: [0, -0.056, 0], b: 0.03, col: 'glove' });
      k.box(0.05, 0.078, 0.05, { at: [-s * 0.062, -0.044, 0.026], rot: [18, 0, s * 12], b: 0.016, col: 'glove' });
    });
  },
};
