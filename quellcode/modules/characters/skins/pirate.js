// Enterhaken-Enno: Pirat mit Dreispitz, Augenklappe, Holzbein und Papagei. Der namensgebende Haken baumelt am Gürtel.
const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  hat: 0x2f2c3a, hatLo: 0x211f2a, gold: 0xf0b93a, bone: 0xf6efdc, dark: 0x1f2228,
  scarf: 0xc4303c, scarfLo: 0x93222e, red: 0xc4303c, cream: 0xf3e8d0, skin: 0xe2976a, hair: 0x35251e, hairHi: 0x44312a, mous: 0x5c4232, tooth: 0xfbf6e6,
  pants: 0x55507f, belt: 0x6e4424, boot: 0x4a3022, cuff: 0xa06a3c, sole: 0x241c1a, glove: 0x6a4128,
  wood: 0xc68f55, woodLo: 0x8e5d32, steel: 0xb9c4cb, steelLo: 0x87939b,
  parrot: 0x2f86d8, parrotLo: 0x1f5fa8, belly: 0xffc83d, face: 0xf7f4ea, beak: 0x2a2d33,
};
const stripes = (a, b) => (b % 2 ? 'cream' : 'red');

export default {
  id: 'pirate', name: 'Enterhaken-Enno', text: 'Hat ein Auge auf dich. Mehr hat er nicht.', color: 0xc4303c, pal,
  arm: { sleeve: pal.red, glove: pal.glove, accent: pal.gold },
  build(k) {
    /* Ringelshirt, darüber die Weste mit ausgefranstem Saum */
    k.on('chest').loft([
      { y: -0.075, w: 0.26, d: 0.18, c: 0.05 }, { y: -0.044, w: 0.318, d: 0.228, c: 0.06 }, { y: -0.012, w: 0.336, d: 0.24, c: 0.062 }, { y: 0.02, w: 0.35, d: 0.247, c: 0.064 }, { y: 0.08, w: 0.356, d: 0.25, c: 0.066 },
    ], { col: stripes, open: 'top' });
    k.loft([{ y: 0.436, w: 0.262, d: 0.224, c: 0.075, col: 'cream' }, { y: 0.464, w: 0.232, d: 0.204, c: 0.066, col: 'red' }, { y: 0.486, w: 0.18, d: 0.175, c: 0.055 }], { col: 'red', open: 'bottom' });
    k.loft([
      { y: 0.062, w: 0.382, d: 0.272, c: 0.07 }, { y: 0.15, w: 0.412, d: 0.286, c: 0.076 }, { y: 0.30, w: 0.467, d: 0.31, c: 0.09 }, { y: 0.392, w: 0.422, d: 0.294, c: 0.094 }, { y: 0.45, w: 0.275, d: 0.232, c: 0.074 },
    ], { col: 'vest', gloss: 0.35 });
    k.loft([{ y: 0.054, w: 0.398, d: 0.287, c: 0.073 }, { y: 0.10, w: 0.413, d: 0.294, c: 0.076 }], { col: 'strip', gloss: 1, glow: 0.12 });
    for (const s of [-1, 1]) for (const z of [-1, 1]) {
      const v = [[0.097, 0.145], [0.30, 0.16], [0.392, 0.152]].flatMap(([y, d]) => [[s * 0.09, y, z * d], [s * 0.136, y, z * d]]);
      k.raw(v, [0, 2].map((i) => [s * z > 0 ? [i, i + 1, i + 3, i + 2] : [i + 2, i + 3, i + 1, i]]), { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
    }
    { // Ausgefranster Saum: Zacken rundum, oben vom Streifen verdeckt
      const P = [], F = [], w = 0.193, d = 0.138, c = 0.07, o = [[0, -d], [w - c, -d], [w, c - d], [w, d - c], [w - c, d], [0, d], [c - w, d], [-w, d - c], [-w, c - d], [c - w, -d]], n = 20;
      for (let i = 0; i < n; i++) {
        const a = o[i >> 1], b = o[((i >> 1) + 1) % 10], x = i % 2 ? (a[0] + b[0]) / 2 : a[0], z = i % 2 ? (a[1] + b[1]) / 2 : a[1], y = i % 2 ? -0.008 + (i % 3) * 0.007 : 0.047;
        P.push([x, 0.068, z], [x, y, z], [x * 0.95, y, z * 0.93], [x * 0.95, 0.068, z * 0.93]);
        const p = i * 4, q = ((i + 1) % n) * 4;
        for (let j = 0; j < 3; j++) F.push([[p + j, q + j, q + j + 1, p + j + 1]]);
      }
      k.raw(P, F, { col: 'vest', gloss: 0.35 });
    }

    /* Becken, breiter Gürtel, dicke Schnalle */
    k.on('hips').loft([{ y: -0.12, w: 0.23, d: 0.18, c: 0.05 }, { y: -0.06, w: 0.34, d: 0.25, c: 0.062 }, { y: 0.03, w: 0.35, d: 0.258, c: 0.065, col: 'red' }, { y: 0.075, w: 0.342, d: 0.25, c: 0.063, col: 'cream' }, { y: 0.105, w: 0.31, d: 0.225, c: 0.06 }], { col: 'pants', top: 'cream' });
    k.loft([{ y: -0.02, w: 0.372, d: 0.278, c: 0.07 }, { y: 0.058, w: 0.366, d: 0.272, c: 0.07 }], { col: 'belt', gloss: 0.6 });
    k.loft([{ y: -0.038, w: 0.132, d: 0.03, c: 0.01 }, { y: 0.076, w: 0.132, d: 0.03, c: 0.01 }], { at: [0, 0, -0.146], col: 'gold', gloss: 1 });
    k.loft([{ y: -0.01, w: 0.074, d: 0.02 }, { y: 0.048, w: 0.074, d: 0.02 }], { at: [0, 0, -0.156], col: 'belt', ink: 0 });
    k.loft([{ y: 0.008, w: 0.10, d: 0.016 }, { y: 0.03, w: 0.10, d: 0.016 }], { at: [0, 0, -0.163], col: 'gold', gloss: 1, ink: 0.4 });
    // Kleiner Enterhaken an der linken Hüfte
    k.group({ at: [-0.222, -0.012, 0.03], rot: [0, 0, -8], scale: 1.3 }, () => {
      k.loft([{ y: -0.085, r: 0.012 }, { y: 0.06, r: 0.012 }], { n: 5, col: 'steel', gloss: 1 });
      k.loft([{ y: 0.05, r: 0.026 }, { y: 0.074, r: 0.026 }], { n: 6, col: 'cuff' });
      for (const a of [0, 120, 240]) k.group({ rot: [0, a + 90, 0] }, () => k.tube([[0, -0.075, 0], [0, -0.105, 0.032], [0, -0.09, 0.068], [0, -0.045, 0.076]], [0.012, 0.013, 0.011, 0.002], { n: 4, col: 'steel', gloss: 1 }));
    });

    /* Pluderhose */
    k.both((s, S) => k.on('thigh' + S).loft([
      { y: 0.055, w: 0.115, d: 0.135, c: 0.035, glow: 0.12 }, { y: 0.01, w: 0.166, d: 0.19, c: 0.048 }, { y: -0.14, w: 0.18, d: 0.198, c: 0.052 }, { y: -0.30, w: 0.18, d: 0.194, c: 0.052, glow: 0.12 }, { y: -0.385, w: 0.11, d: 0.12, c: 0.035 },
    ], { col: 'pants' }));
    // Links: Stulpenstiefel
    k.on('shinL').loft([{ y: 0.05, w: 0.11, d: 0.12, c: 0.035 }, { y: 0.0, w: 0.146, d: 0.158, c: 0.044 }, { y: -0.075, w: 0.13, d: 0.14, c: 0.04 }], { col: 'pants', open: 'bottom' });
    k.loft([{ y: -0.052, w: 0.166, d: 0.184, c: 0.05 }, { y: -0.07, w: 0.171, d: 0.19, c: 0.052 }, { y: -0.135, w: 0.148, d: 0.163, c: 0.045 }], { col: 'cuff' }); // schmaler als der Oberschenkel, sonst sticht sie beim Rutschen durch
    k.loft([{ y: -0.125, w: 0.142, d: 0.156, c: 0.044 }, { y: -0.262, w: 0.13, d: 0.145, c: 0.038 }], { col: 'boot', gloss: 0.7 });
    k.on('footL').loft([{ y: -0.05, w: 0.122, d: 0.15, c: 0.036 }, { y: 0.06, w: 0.112, d: 0.126, c: 0.034 }], { col: 'boot', gloss: 0.7 });
    k.loft([{ y: -0.074, w: 0.138, d: 0.274, c: 0.046, z: -0.052 }, { y: -0.028, w: 0.136, d: 0.264, c: 0.046, z: -0.053, sz: 0.06 }, { y: 0.024, w: 0.104, d: 0.165, c: 0.04, z: -0.03, sz: 0.34 }], { col: 'boot', gloss: 0.7 });
    k.loft([{ y: -0.1, w: 0.144, d: 0.282, c: 0.047, z: -0.052 }, { y: -0.07, w: 0.152, d: 0.292, c: 0.05, z: -0.052 }], { col: 'sole', gloss: 0.2 });
    // Rechts: Holzbein, komplett am Schienbein, damit es am Knöchel nie knickt
    k.on('shinR').loft([{ y: 0.05, w: 0.11, d: 0.12, c: 0.035 }, { y: 0.0, w: 0.15, d: 0.162, c: 0.044 }, { y: -0.042, w: 0.13, d: 0.138, c: 0.04 }, { y: -0.07, w: 0.12, d: 0.128, c: 0.036 }], { col: 'pants', open: 'bottom' });
    k.loft([{ y: -0.046, r: 0.081 }, { y: -0.082, r: 0.081, col: 'wood' }, { y: -0.135, r: 0.062, col: 'wood' }, { y: -0.16, r: 0.04 }], { n: 8, col: 'woodLo' });
    k.loft([{ y: -0.15, r: 0.04 }, { y: -0.29, r: 0.032 }, { y: -0.375, r: 0.034 }], { n: 8, col: 'wood', open: true });
    k.loft([{ y: -0.365, r: 0.042 }, { y: -0.405, r: 0.044 }, { y: -0.415, r: 0.038 }], { n: 8, col: 'steelLo', gloss: 1 });

    /* Arme: geringelt, Lederhandschuhe mit Stulpen */
    k.both((s, S) => {
      const up = [[0.062, 0.06, 0.07, 0.025], [0.036, 0.124, 0.136, 0.044], [0.0, 0.134, 0.144, 0.046], [-0.04, 0.138, 0.148, 0.046], [-0.08, 0.136, 0.144, 0.045], [-0.12, 0.13, 0.138, 0.043], [-0.16, 0.124, 0.13, 0.041], [-0.20, 0.116, 0.122, 0.038], [-0.268, 0.07, 0.075, 0.024]];
      k.on('arm' + S).loft(up.map(([y, w, d, c], i) => ({ y, w, d, c, x: i ? 0 : -s * 0.008 })), { col: stripes });
      k.on('fore' + S).loft([{ y: 0.038, w: 0.07, d: 0.075, c: 0.024 }, { y: 0.004, w: 0.108, d: 0.114, c: 0.035 }, { y: -0.034, w: 0.112, d: 0.117, c: 0.036 }, { y: -0.072, w: 0.108, d: 0.112, c: 0.034 }, { y: -0.115, w: 0.10, d: 0.104, c: 0.032 }], { col: (a, b) => (b % 2 ? 'red' : 'cream') });
      k.loft([{ y: -0.098, w: 0.128, d: 0.134, c: 0.04 }, { y: -0.205, w: 0.10, d: 0.104, c: 0.032 }], { col: 'glove', gloss: 0.6 });
      k.on('hand' + S).box(0.106, 0.112, 0.118, { at: [0, -0.056, 0], b: 0.028, col: 'glove', gloss: 0.6 });
      k.box(0.047, 0.072, 0.046, { at: [-s * 0.059, -0.046, 0.026], rot: [18, 0, s * 12], b: 0.014, col: 'glove', gloss: 0.6 });
    });

    /* Kopf */
    k.on('head').loft([{ y: -0.02, w: 0.14, d: 0.14, c: 0.04 }, { y: 0.07, w: 0.14, d: 0.14, c: 0.04 }], { col: 'skin', open: 'top' });
    k.loft([{ y: 0.045, w: 0.2, d: 0.21, c: 0.06, z: -0.012 }, { y: 0.085, w: 0.29, d: 0.3, c: 0.085, z: -0.01 }, { y: 0.17, w: 0.342, d: 0.35, c: 0.1 }, { y: 0.31, w: 0.35, d: 0.355, c: 0.105 }], { col: 'skin', glow: 0.12, open: 'top' });
    k.loft([{ y: 0.05, w: 0.27, d: 0.15, c: 0.07, z: 0.075 }, { y: 0.15, w: 0.362, d: 0.21, c: 0.1, z: 0.082 }, { y: 0.288, w: 0.364, d: 0.21, c: 0.104, z: 0.082 }], { col: 'hair', open: 'top' });
    k.loft([{ y: 0.188, w: 0.05, d: 0.02, c: 0.008 }, { y: 0.254, w: 0.05, d: 0.02, c: 0.008 }], { at: [-0.074, 0, -0.174], col: 'dark', gloss: 1, ink: 0 });
    k.box(0.092, 0.026, 0.034, { at: [-0.08, 0.27, -0.184], rot: [0, 0, -12], b: 0.008, col: 'mous', ink: 0 });
    // Augenklappe mit Band
    k.loft([{ y: -0.01, w: 0.386, d: 0.365, c: 0.11 }, { y: 0.01, w: 0.386, d: 0.365, c: 0.11 }], { at: [0, 0.246, -0.001], rot: [0, 0, -20], col: 'dark', ink: 0 });
    k.plate([[-0.046, 0.034], [0.044, 0.038], [0.05, -0.004], [0.026, -0.044], [-0.018, -0.046], [-0.046, -0.012]], 0.02, { at: [0.08, 0.226, -0.183], rot: [0, -14, 0], bev: 0.006, col: 'dark', gloss: 0.9 });
    k.loft([{ y: 0.158, w: 0.056, d: 0.05, c: 0.016 }, { y: 0.182, w: 0.062, d: 0.062, c: 0.02 }, { y: 0.235, w: 0.034, d: 0.03, c: 0.01, z: 0.012 }], { at: [0, 0, -0.194], col: 'skin', glow: 0.12 });
    k.both((s) => k.loft([{ y: 0.19, w: 0.03, d: 0.05, c: 0.012 }, { y: 0.262, w: 0.036, d: 0.062, c: 0.014 }], { at: [s * 0.183, 0, -0.005], col: 'skin' }));
    k.tube(Array.from({ length: 8 }, (_, i) => { const a = i / 7 * Math.PI * 2; return [0, Math.cos(a) * 0.034, Math.sin(a) * 0.034]; }), 0.0085, { at: [0.196, 0.158, -0.005], n: 4, col: 'gold', gloss: 1, ink: 0.5 }); // Ohrring

    /* Bart: Kinn, Schnauzer, freches Grinsen, zwei Zöpfe */
    const fur = (a, b) => ((Math.round(a / 45) + b) % 3 ? 'hair' : 'hairHi');
    k.loft([{ y: -0.005, w: 0.17, d: 0.10, c: 0.045, z: -0.165 }, { y: 0.045, w: 0.30, d: 0.215, c: 0.085, z: -0.115 }, { y: 0.11, w: 0.37, d: 0.272, c: 0.10, z: -0.085 }, { y: 0.158, w: 0.364, d: 0.25, c: 0.10, z: -0.075 }], { col: fur, gloss: 0.3 });
    k.both((s) => k.loft([{ y: 0.14, w: 0.03, d: 0.10, c: 0.012 }, { y: 0.279, w: 0.026, d: 0.06, c: 0.01 }], { at: [s * 0.172, 0, -0.05], col: 'hair' }));
    k.loft([{ y: 0.088, w: 0.082, d: 0.02 }, { y: 0.12, w: 0.10, d: 0.02 }], { at: [0, 0, -0.218], col: 'tooth', gloss: 1, ink: 0.4 });
    k.loft([{ y: 0.083, w: 0.022, d: 0.02 }, { y: 0.126, w: 0.024, d: 0.02 }], { at: [0.024, 0, -0.223], col: 'gold', gloss: 1, ink: 0 });
    k.both((s) => k.tube([[0, 0.152, -0.218], [s * 0.05, 0.148, -0.232], [s * 0.105, 0.128, -0.215], [s * 0.158, 0.162, -0.19]], [0.016, 0.027, 0.021, 0.004], { n: 5, col: 'mous', gloss: 0.4 }));
    k.both((s) => {
      const n = k.swing('head', { at: [s * 0.052, 0.012, -0.185], dir: [s * 0.22, -1, -0.12], len: 0.13, stiff: 0.4, damp: 0.25, max: 28 });
      k.on(n).loft([{ y: 0.03, r: 0.034 }, { y: -0.012, r: 0.036 }, { y: -0.034, r: 0.022 }, { y: -0.058, r: 0.03 }, { y: -0.08, r: 0.02 }], { n: 5, col: 'hair', at: [s * 0.004, 0, 0] });
      k.loft([{ y: -0.098, r: 0.025 }, { y: -0.078, r: 0.025 }], { n: 6, col: 'gold', gloss: 1, at: [s * 0.014, 0, -0.008] });
      k.loft([{ y: -0.14, r: 0.006 }, { y: -0.112, r: 0.02 }, { y: -0.096, r: 0.016 }], { n: 5, col: 'hair', at: [s * 0.02, 0, -0.012] });
    });

    /* Kopftuch, Enden wehen */
    k.on('head').loft([{ y: 0.282, w: 0.376, d: 0.386, c: 0.109 }, { y: 0.318, w: 0.378, d: 0.388, c: 0.11 }, { y: 0.324, w: 0.306, d: 0.316, c: 0.10 }, { y: 0.41, w: 0.24, d: 0.25, c: 0.085 }], { col: 'scarf' });
    k.loft([{ y: 0.274, w: 0.06, d: 0.045, c: 0.014 }, { y: 0.328, w: 0.05, d: 0.04, c: 0.014 }], { at: [-0.05, 0, 0.198], col: 'scarfLo' });
    const t1 = k.swing('head', { at: [-0.06, 0.295, 0.205], dir: [-0.25, -1, 0.55], len: 0.12, stiff: 0.12, damp: 0.2, max: 50 });
    k.on(t1).group({ rot: [-27, 0, 0] }, () => k.loft([{ y: -0.12, w: 0.08, d: 0.016 }, { y: 0.01, w: 0.045, d: 0.02 }], { col: 'scarf', at: [-0.02, 0, 0] }));
    const t2 = k.swing(t1, { at: [-0.031, -0.104, 0.057], dir: [-0.2, -1, 0.3], len: 0.11, stiff: 0.08, damp: 0.16, max: 42 });
    k.on(t2).group({ rot: [-16, 0, 0] }, () => k.loft([{ y: -0.12, w: 0.02, d: 0.012, x: -0.03 }, { y: -0.092, w: 0.08, d: 0.015 }, { y: 0.01, w: 0.08, d: 0.015 }], { col: 'scarfLo' }));

    /* Dreispitz: vorn flach mit Totenkopf, Ecken links, rechts und hinten, etwas schief */
    k.on('hat').group({ at: [0.028, 0.002, 0], rot: [0, 0, 5] }, () => {
      const P = [], F = [], N = 12, G = [];
      for (let i = 0; i < N; i++) {
        const a = i * Math.PI / 6, u = (1 + Math.cos(3 * a - Math.PI)) / 2, x = Math.sin(a), z = -Math.cos(a);
        const at = (r, y) => [x * r, y, z * r * 1.03];
        const m = at(0.204 + 0.07 * u, 0.326 + 0.014 * u), o = at(0.232 + 0.102 * u ** 1.3, 0.49 - 0.075 * u ** 0.8 + 0.014 * Math.cos(a));
        P.push(at(0.18, 0.318), m, m.map((v, j) => v + (o[j] - v) * 0.84), o, at(0.218 + 0.102 * u ** 1.3, o[1]), at(0.17, 0.34));
        const p = i * 6, q = ((i + 1) % N) * 6;
        for (let j = 0; j < 5; j++) F.push([[p + j, p + j + 1, q + j + 1, q + j], j === 2 || j === 3 ? 'gold' : j === 4 ? 'hatLo' : 'hat', j === 2 || j === 3 ? { gloss: 1 } : undefined]);
      }
      k.raw(P, F, { gloss: 0.35 });
      k.loft([{ y: 0.32, rx: 0.178, rz: 0.184 }, { y: 0.42, rx: 0.168, rz: 0.174 }, { y: 0.468, rx: 0.115, rz: 0.122 }], { n: 10, col: 'hat', bottom: 'hatLo', gloss: 0.35 });
      // Totenkopf mit gekreuzten Knochen
      k.group({ at: [0, 0.41, -0.2455], rot: [-5, 0, 0], scale: 0.93 }, () => {
        for (const r of [-32, 32]) k.loft([{ y: -0.098, w: 0.024, d: 0.014 }, { y: 0.098, w: 0.024, d: 0.014 }], { at: [0, -0.012, 0.0], rot: [0, 0, 90 + r], col: 'bone', ink: 0.6 });
        k.plate([[-0.036, 0.062], [0.036, 0.062], [0.057, 0.036], [0.055, -0.002], [0.034, -0.02], [0.03, -0.048], [-0.03, -0.048], [-0.034, -0.02], [-0.055, -0.002], [-0.057, 0.036]], 0.026, { at: [0, 0, -0.012], col: 'bone', ink: 0.8 });
        for (const s of [-1, 1]) k.loft([{ y: -0.004, w: 0.028, d: 0.012 }, { y: 0.028, w: 0.032, d: 0.012 }], { at: [s * 0.025, 0, -0.024], col: 'dark', ink: 0 });
        for (const x of [-0.011, 0.011]) k.loft([{ y: -0.043, w: 0.006, d: 0.008 }, { y: -0.027, w: 0.006, d: 0.008 }], { at: [x, 0, -0.0258], col: 'dark', ink: 0 });
      });
    });

    /* Papagei auf der linken Schulter, wippt mit */
    const bird = k.swing('back', { at: [-0.246, 0.446, 0.05], dir: [0, 1, 0], len: 0.17, stiff: 0.5, damp: 0.2, grav: 0, max: 24 });
    k.on(bird).group({ scale: 1.14 }, () => {
      k.loft([{ y: 0.0, rx: 0.026, rz: 0.03, z: 0.012 }, { y: 0.05, rx: 0.05, rz: 0.054, z: 0.004 }, { y: 0.105, rx: 0.042, rz: 0.044, z: -0.004 }, { y: 0.135, rx: 0.03, rz: 0.032, z: -0.008 }], { n: 6, col: (a) => (a > 40 && a < 140 ? 'belly' : 'parrot') });
      k.ball(0.042, 0.042, 0.044, { at: [0, 0.158, -0.016], n: 6, m: 3, col: (a, b) => (b === 1 && a > 0 && a < 180 ? 'face' : 'parrot') });
      k.tube([[0, 0.166, -0.05], [0, 0.158, -0.078], [0, 0.136, -0.084]], [0.02, 0.016, 0.003], { n: 4, col: 'beak', gloss: 0.9 });
      k.both((s) => {
        k.loft([{ y: 0.156, w: 0.006, d: 0.016 }, { y: 0.172, w: 0.006, d: 0.016 }], { at: [s * 0.036, 0, -0.03], col: 'beak', ink: 0 });
        k.plate([[0.03, 0.11], [-0.03, 0.115], [-0.05, 0.05], [-0.075, -0.03], [-0.02, 0.0], [0.03, 0.05]], 0.014, { at: [s * 0.05, 0, 0.0], rot: [0, 90, 0], col: 'parrotLo' });
      });
      k.loft([{ y: -0.13, w: 0.03, d: 0.012 }, { y: 0.03, w: 0.045, d: 0.016 }], { at: [0, 0, 0.055], rot: [-24, 0, 0], col: 'parrotLo' });
    });
  },
};
