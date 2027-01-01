// Käpt'n Kutter: alter Seebär mit Schirmmütze, weißem Rauschebart und Pfeife. Die Weste geht über dem Bauch nicht mehr ganz zu.
const pal = {
  vest: 0xd9f20b, strip: 0xeef2ec,
  navy: 0x2a3f6b, navyLo: 0x1d2c4c, gold: 0xecb53c, goldLo: 0xb8862a,
  cap: 0xf6f2e6, visor: 0x171c24,
  beard: 0xf0ede3, beardHi: 0xfffdf6, beardLo: 0xd8d6cf, skin: 0xf0ab84, nose: 0xe0705a, dark: 0x23292f,
  pants: 0xe2d3ae, boot: 0x26303d, sole: 0xe9e4d6,
  pipe: 0x7a4322, pipeLo: 0x43261a, ember: 0xff7a2c, smoke: 0xe4e8ea, smokeLo: 0xc3cbd1,
};

const knob = (k, at, r, h, rot, col = 'gold', n = 6) => k.loft([{ y: -0.006, r }, { y: h, r: r * 0.72 }], { at, rot, n, open: 'bottom', col, gloss: 1, ink: 0.4 });
const wool = (a, b) => (b < 0 ? 'beardLo' : ['beard', 'beardHi', 'beard', 'beardLo'][(Math.round(a / 45) * 3 + b * 5 + 4) % 4]); // b < 0: Deckel oben und unten

export default {
  id: 'captain', name: 'Käpt\'n Kutter', text: 'Dreht bei. Und manchmal durch.', color: 0x35548c, pal,
  arm: { sleeve: pal.navy, glove: pal.skin, accent: pal.gold },
  build(k) {
    /* Rumpf mit Bauch, darüber die Weste */
    k.on('chest').loft([{ y: -0.05, w: 0.30, d: 0.22, c: 0.055 }, { y: 0.01, w: 0.365, d: 0.275, c: 0.068, z: -0.008 }], { col: 'navy' });
    k.loft([
      { y: -0.008, w: 0.378, d: 0.288, c: 0.07, z: -0.01 }, { y: 0.09, w: 0.436, d: 0.352, c: 0.092, z: -0.028 }, { y: 0.19, w: 0.454, d: 0.336, c: 0.092, z: -0.017 },
      { y: 0.30, w: 0.466, d: 0.308, c: 0.092 }, { y: 0.39, w: 0.424, d: 0.288, c: 0.095 }, { y: 0.45, w: 0.28, d: 0.235, c: 0.075 },
    ], { col: 'vest', gloss: 0.35 });
    k.loft([{ y: 0.066, w: 0.44, d: 0.350, c: 0.090, z: -0.024 }, { y: 0.09, w: 0.45, d: 0.366, c: 0.093, z: -0.028 }, { y: 0.116, w: 0.455, d: 0.362, c: 0.094, z: -0.026 }], { col: 'strip', gloss: 1, glow: 0.12 }); // Mittelring, sonst drückt der Bauch durch
    for (const s of [-1, 1]) for (const z of [-1, 1]) {
      const p = z < 0 ? [[0.114, 0.206], [0.19, 0.19], [0.30, 0.159], [0.39, 0.149]] : [[0.114, 0.154], [0.19, 0.156], [0.30, 0.159], [0.39, 0.149]];
      const v = p.flatMap(([y, d]) => [[s * 0.088, y, z * d], [s * 0.134, y, z * d]]);
      k.raw(v, [0, 2, 4].map((i) => [s * z > 0 ? [i, i + 1, i + 3, i + 2] : [i + 2, i + 3, i + 1, i]]), { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
    }
    // Hier spannt es: Jacke mit Goldknöpfen
    k.raw([[-0.076, -0.012, -0.17], [0.076, -0.012, -0.17], [0.05, 0.09, -0.216], [-0.05, 0.09, -0.216], [0, 0.205, -0.194], [-0.076, -0.012, -0.12], [0.076, -0.012, -0.12], [0.05, 0.09, -0.15], [-0.05, 0.09, -0.15], [0, 0.205, -0.15]],
      [[[1, 0, 3, 2]], [[2, 3, 4]], [[0, 5, 8, 3]], [[6, 1, 2, 7]], [[3, 8, 9, 4]], [[7, 2, 4, 9]], [[0, 1, 6, 5]]], { col: 'navy' });
    for (const s of [-1, 1]) { knob(k, [s * 0.036, 0.022, -0.184], 0.016, 0.012, [-66, 0, 0]); knob(k, [s * 0.024, 0.093, -0.214], 0.016, 0.012, [-88, 0, 0]); }
    // Hochgestellter Kragen
    k.loft([{ y: 0.425, w: 0.31, d: 0.268, c: 0.09, col: 'navy' }, { y: 0.505, w: 0.268, d: 0.262, c: 0.085 }], { col: 'navy' });

    /* Becken und Jackenschoß */
    k.on('hips').loft([{ y: -0.118, w: 0.23, d: 0.18, c: 0.05 }, { y: -0.05, w: 0.335, d: 0.25, c: 0.062 }, { y: 0.02, w: 0.34, d: 0.255, c: 0.062 }], { col: 'pants', open: 'top' });
    k.loft([{ y: -0.026, w: 0.43, d: 0.336, c: 0.085, z: -0.006, col: 'navy' }, { y: 0.04, w: 0.39, d: 0.305, c: 0.076, z: -0.006, col: 'navy' }, { y: 0.115, w: 0.352, d: 0.27, c: 0.066, z: -0.004 }], { col: 'navy' });
    for (const s of [-1, 1]) knob(k, [s * 0.055, 0.03, -0.162], 0.016, 0.012, [-76, 0, 0]);

    /* Beine: helle Hose, dunkle Seemannsstiefel */
    k.both((s, S) => {
      k.on('thigh' + S).loft([
        { y: 0.05, w: 0.10, d: 0.12, c: 0.035, glow: 0.2 }, { y: 0.0, w: 0.154, d: 0.176, c: 0.046 }, { y: -0.045, w: 0.158, d: 0.176, c: 0.046 }, { y: -0.16, w: 0.16, d: 0.174, c: 0.045 }, { y: -0.285, w: 0.157, d: 0.17, c: 0.044 }, { y: -0.33, w: 0.146, d: 0.158, c: 0.042, glow: 0.22 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
      ], { col: 'pants' }); // verdeckte Enden leuchten etwas, sonst sind helle Knie beim Beugen schmutzig
      k.on('shin' + S).loft([{ y: 0.052, w: 0.085, d: 0.095, c: 0.03, glow: 0.22 }, { y: 0.005, w: 0.128, d: 0.14, c: 0.038 }, { y: -0.045, w: 0.13, d: 0.143, c: 0.04 }, { y: -0.10, w: 0.13, d: 0.145, c: 0.04 }], { col: 'pants', open: 'bottom' });
      for (const [n, p] of [['thigh', [[-0.02, 0.084], [-0.16, 0.085], [-0.285, 0.083], [-0.328, 0.0785]]], ['shin', [[0.0, 0.069], [-0.075, 0.069]]]]) // dunkler Streifen an der Naht
        k.on(n + S).raw(p.flatMap(([y, x]) => [[s * x, y, 0.018], [s * x, y, -0.018]]), p.slice(1).map((_, j) => { const i = j * 2, f = [i, i + 2, i + 3, i + 1]; return [s > 0 ? f : f.reverse()]; }), { col: 'navy', ink: 0 });
      k.on('shin' + S).loft([{ y: -0.08, w: 0.146, d: 0.161, c: 0.045 }, { y: -0.112, w: 0.146, d: 0.161, c: 0.045 }], { col: 'sole' }); // schmaler als der Oberschenkel, sonst sticht der Rand beim Rutschen durch
      k.loft([{ y: -0.10, w: 0.136, d: 0.151, c: 0.042 }, { y: -0.17, w: 0.136, d: 0.15, c: 0.041 }, { y: -0.262, w: 0.13, d: 0.144, c: 0.038 }], { col: 'boot', gloss: 0.8, open: 'top' });
      k.on('foot' + S).loft([{ y: -0.05, w: 0.122, d: 0.15, c: 0.036 }, { y: 0.06, w: 0.112, d: 0.126, c: 0.034 }], { col: 'boot', gloss: 0.8 });
      k.loft([{ y: -0.074, w: 0.138, d: 0.274, c: 0.046, z: -0.052 }, { y: -0.028, w: 0.136, d: 0.264, c: 0.046, z: -0.053, sz: 0.06 }, { y: 0.024, w: 0.104, d: 0.165, c: 0.04, z: -0.03, sz: 0.34 }], { col: 'boot', gloss: 0.8 });
      k.loft([{ y: -0.1, w: 0.144, d: 0.282, c: 0.047, z: -0.052 }, { y: -0.07, w: 0.152, d: 0.292, c: 0.05, z: -0.052 }], { col: 'sole', gloss: 0.2, ink: 0.7 });
    });

    /* Arme: Jacke mit Goldstreifen, bloße Hände */
    k.both((s, S) => {
      k.on('arm' + S).loft([
        { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.13, d: 0.142, c: 0.045 }, { y: -0.05, w: 0.142, d: 0.152, c: 0.047 }, { y: -0.20, w: 0.12, d: 0.128, c: 0.04 }, { y: -0.27, w: 0.07, d: 0.075, c: 0.024 },
      ], { col: 'navy' });
      k.loft([{ y: 0.016, w: 0.15, d: 0.162, c: 0.052, col: 'goldLo' }, { y: 0.027, w: 0.15, d: 0.162, c: 0.052 }, { y: 0.044, w: 0.138, d: 0.15, c: 0.048 }, { y: 0.073, w: 0.07, d: 0.08, c: 0.026 }], { at: [-s * 0.002, 0, 0], col: 'gold', gloss: 1 }); // Schulterklappe: sitzt rundum über dem Ärmel
      k.on('fore' + S).loft([
        { y: 0.038, w: 0.07, d: 0.074, c: 0.024 }, { y: 0.0, w: 0.112, d: 0.118, c: 0.036 }, { y: -0.10, w: 0.114, d: 0.118, c: 0.036 }, { y: -0.18, w: 0.122, d: 0.126, c: 0.038 },
      ], { col: 'navy' });
      for (const y of [-0.118, -0.146]) k.loft([{ y, w: 0.128, d: 0.132, c: 0.04 }, { y: y - 0.014, w: 0.129, d: 0.133, c: 0.04 }], { col: 'gold', gloss: 1 });
      k.on('hand' + S).loft([{ y: 0.045, w: 0.10, d: 0.104, c: 0.03 }, { y: 0.0, w: 0.098, d: 0.102, c: 0.03 }], { col: 'cap' });
      k.box(0.1, 0.108, 0.114, { at: [0, -0.056, 0], b: 0.026, col: 'skin' });
      k.box(0.045, 0.07, 0.044, { at: [-s * 0.056, -0.046, 0.026], rot: [18, 0, s * 12], b: 0.014, col: 'skin' });
    });

    /* Kopf */
    k.on('head').loft([{ y: -0.02, w: 0.14, d: 0.14, c: 0.04 }, { y: 0.07, w: 0.14, d: 0.14, c: 0.04 }], { col: 'skin', open: 'top' });
    k.loft([{ y: 0.045, w: 0.2, d: 0.21, c: 0.06, z: -0.012 }, { y: 0.085, w: 0.29, d: 0.3, c: 0.085, z: -0.01 }, { y: 0.17, w: 0.342, d: 0.35, c: 0.1 }, { y: 0.31, w: 0.35, d: 0.355, c: 0.105 }, { y: 0.4, w: 0.29, d: 0.3, c: 0.095 }, { y: 0.435, w: 0.17, d: 0.18, c: 0.06 }], { col: 'skin', glow: 0.16 });
    k.loft([{ y: 0.10, w: 0.29, d: 0.18, c: 0.08, z: 0.07 }, { y: 0.17, w: 0.362, d: 0.21, c: 0.1, z: 0.085 }, { y: 0.235, w: 0.37, d: 0.216, c: 0.102, z: 0.085 }, { y: 0.298, w: 0.366, d: 0.212, c: 0.1, z: 0.085 }], { col: wool, gloss: 0.2 }); // Haarkranz
    k.both((s) => {
      k.loft([{ y: 0.198, w: 0.044, d: 0.02, c: 0.008 }, { y: 0.262, w: 0.044, d: 0.02, c: 0.008 }], { at: [s * 0.074, 0, -0.174], col: 'dark', gloss: 1, ink: 0 });
      k.box(0.10, 0.036, 0.045, { at: [s * 0.078, 0.278, -0.182], rot: [0, 0, s * 16], b: 0.012, col: 'beardHi' });
      k.loft([{ y: 0.20, w: 0.03, d: 0.05, c: 0.012 }, { y: 0.27, w: 0.036, d: 0.062, c: 0.014 }], { at: [s * 0.183, 0, -0.005], col: 'skin' });
    });
    k.ball(0.04, 0.037, 0.042, { at: [0, 0.196, -0.198], n: 6, m: 3, col: 'nose', glow: 0.12 });

    /* Rauschebart: ein großer Block, unten in Zotteln auslaufend */
    k.loft([
      { y: -0.045, w: 0.17, d: 0.11, c: 0.05, z: -0.185 }, { y: 0.01, w: 0.28, d: 0.185, c: 0.075, z: -0.155 }, { y: 0.075, w: 0.368, d: 0.262, c: 0.10, z: -0.115 },
      { y: 0.13, w: 0.392, d: 0.285, c: 0.11, z: -0.10 }, { y: 0.166, w: 0.37, d: 0.25, c: 0.10, z: -0.09 },
    ], { col: wool, gloss: 0.2 });
    for (const [x, y, z, r, l] of [[0, -0.005, -0.205, 0.07, 0.112], [-0.096, 0.034, -0.188, 0.062, 0.10], [0.096, 0.034, -0.188, 0.062, 0.10], [-0.158, 0.082, -0.125, 0.05, 0.09], [0.158, 0.082, -0.125, 0.05, 0.09]])
      k.loft([{ y: -l, rx: 0.018, rz: 0.015 }, { y: -l * 0.5, rx: r * 0.86, rz: r * 0.66 }, { y: 0, rx: r, rz: r * 0.75 }], { at: [x, y, z], n: 5, col: wool, gloss: 0.2, open: 'top' });
    k.both((s) => k.loft([{ y: 0.15, w: 0.04, d: 0.12, c: 0.016 }, { y: 0.31, w: 0.032, d: 0.08, c: 0.014 }], { at: [s * 0.172, 0, -0.055], col: 'beard', gloss: 0.2 }));
    k.both((s) => k.tube([[0, 0.166, -0.222], [s * 0.05, 0.158, -0.238], [s * 0.105, 0.132, -0.212], [s * 0.15, 0.15, -0.165]], [0.024, 0.038, 0.03, 0.007], { n: 5, col: 'beardHi', gloss: 0.2 }));

    /* Pfeife mit Glut, die Rauchfahne wippt seitlich neben dem Gesicht mit */
    k.tube([[-0.055, 0.118, -0.235], [-0.107, 0.104, -0.279], [-0.142, 0.084, -0.311]], [0.011, 0.012, 0.014], { n: 5, col: 'pipeLo', gloss: 0.9 });
    k.loft([{ y: 0.054, r: 0.022 }, { y: 0.08, r: 0.036 }, { y: 0.135, r: 0.036, col: 'pipeLo' }, { y: 0.136, r: 0.026, glow: 1 }, { y: 0.126, r: 0.024 }], { at: [-0.152, 0, -0.322], n: 6, col: 'pipe', top: 'ember', gloss: 0.9 });
    const puff = (r, x, y, z, turn) => k.ball(r, r * 0.84, r * 0.95, { at: [x, y, z], n: 6, m: 3, turn, col: (a, b) => (b === 0 || b === -1 ? 'smokeLo' : 'smoke'), gloss: 0, glow: 0.12, ink: 0.5 });
    const r1 = k.swing('head', { at: [-0.152, 0.128, -0.322], dir: [-0.26, 1, -0.06], len: 0.12, stiff: 0.45, damp: 0.35, grav: -0.3, max: 11 });
    k.on(r1); puff(0.019, -0.004, 0.022, 0, 10); puff(0.023, -0.016, 0.049, 0, 40);
    const r2 = k.swing(r1, { at: [-0.02, 0.068, 0], dir: [-0.2, 1, 0], len: 0.12, stiff: 0.3, damp: 0.3, grav: -0.3, max: 18 });
    k.on(r2); puff(0.03, 0, 0.025, 0.002, 0); puff(0.041, -0.025, 0.072, 0.007, 25);

    /* Mütze */
    k.on('hat').loft([{ y: 0.302, w: 0.386, d: 0.398, c: 0.12 }, { y: 0.366, w: 0.392, d: 0.404, c: 0.123 }], { col: 'navyLo', open: 'top' });
    k.loft([{ y: 0.309, w: 0.40, d: 0.412, c: 0.126 }, { y: 0.325, w: 0.402, d: 0.414, c: 0.126 }], { col: 'gold', gloss: 1 });
    k.loft([
      { y: 0.36, w: 0.405, d: 0.418, c: 0.13, sz: -0.045 }, { y: 0.412, w: 0.462, d: 0.476, c: 0.157, sz: -0.11 }, { y: 0.444, w: 0.45, d: 0.463, c: 0.152, sz: -0.13 }, { y: 0.471, w: 0.305, d: 0.323, c: 0.111, sz: -0.145 },
    ], { col: 'cap', gloss: 0.4 });
    // Schirm
    const V = [], F = [], N = 6;
    for (let i = 0; i <= N; i++) {
      const a = (i / N * 2 - 1) * 1.12, x = Math.sin(a), z = Math.cos(a), out = 0.083 * Math.cos(a * 1.35);
      V.push([x * 0.19, 0.318, -z * 0.196], [x * 0.206, 0.31 - 0.32 * out, -z * 0.2 - out], [x * 0.206, 0.298 - 0.32 * out, -z * 0.2 - out], [x * 0.19, 0.302, -z * 0.196]);
      if (i) { const q = i * 4, p = q - 4; for (let j = 0; j < 3; j++) F.push([[q + j, q + j + 1, p + j + 1, p + j]]); }
    }
    k.raw(V, F, { col: 'visor', gloss: 1 });
    // Goldener Anker
    const half = [[0.012, 0.058], [0.012, 0.038], [0.036, 0.038], [0.036, 0.02], [0.012, 0.02], [0.012, -0.03], [0.034, -0.012], [0.056, -0.012], [0.032, -0.052]];
    k.plate([...half, [0, -0.064], ...half.map(([x, y]) => [-x, y]).reverse()], 0.022, { at: [0, 0.403, -0.223], rot: [-29, 0, 0], col: 'gold', side: 'goldLo', gloss: 1, ink: 0.6 });
  },
};
