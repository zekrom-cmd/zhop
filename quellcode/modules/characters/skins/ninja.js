// Schattenparker: Ninja in Indigo mit Neonweste, Katana und breitem Schal. Sein Clan-Zeichen auf dem Stirnband
// ist ein Parkplatzschild. Der Schal ist eine Kette aus drei schwingenden Gliedern: Er weht im Stehen über die linke
// Schulter und beim Hüpfen hinterher, bleibt aber kurz genug für die Trefferzone.
const pal = {
  cloth: 0x5850b5, deep: 0x352f7b, wrap: 0xada7e8, wrapD: 0x746cc6, tabi: 0x352f7b, sole: 0xe6e3f0,
  vest: 0xd9f20b, strip: 0xeef2ec, scarf: 0xf02a62, scarfD: 0xb3154a, skin: 0xe9ab7c, dark: 0x171a3a, white: 0xfbfaf4,
  steel: 0xcbd5e0, brass: 0xf0b13a, saya: 0x2b2768, sign: 0x2f7be0,
};

/* ------------------------------------------------------------ Formen */

// Haut über beliebige Querschnitte: S = Ringe mit gleich vielen Punkten [x,y,z], rechts beginnend, dann vorn, links, hinten
function haut(k, S, o = {}) {
  if (S[0][0][1] > S.at(-1)[0][1]) S = [...S].reverse();
  const m = S[0].length, P = [], c = (j, i) => (typeof o.col === 'function' ? o.col(j, i) : o.col);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j < m; j++) { const q = (j + 1) % m, a = i * m, b = a + m; P.push([[a + j, a + q, b + q, b + j], c(j, i)]); }
  P.push([Array.from({ length: m }, (_, j) => m - 1 - j), c(-1, 0)], [Array.from({ length: m }, (_, j) => (S.length - 1) * m + j), c(-2, S.length - 2)]);
  return k.raw(S.flat(), P, o);
}
// Schlichter Klotz mit schrägen Ecken, unten und oben verschieden groß möglich
const klotz = (k, w, h, d, c, o = {}) => k.loft([{ y: -h / 2, w, d, c }, { y: h / 2, w: w * (o.tx ?? 1), d: d * (o.tz ?? 1), c }], o);

// Kopfquerschnitt mit Grat in der Mitte vorn: Seite xs von zb bis zf, Ecke vorn xf/zv, Grat gz, hinten xh/zh.
// h = Höhen [Seite, Ecke vorn, Grat], falls die Kante nicht waagerecht läuft
const ring = (y, xs, zb, zf, xf, zv, gz, xh, zh, h = [y, y, y]) => [[xs, y, zb], [xs, h[0], zf], [xf, h[1], zv], [0, h[2], gz], [-xf, h[1], zv], [-xs, h[0], zf], [-xs, y, zb], [-xh, y, zh], [xh, y, zh]];

// Stoffband entlang -y, vorn und hinten verschieden gefärbt.
// s = Schnitte [Abstand, Breite, Dicke, Drehung in Grad, seitlich entlang der Breite, quer dazu, Schräge]
function band(k, s, vorn, hinten) {
  haut(k, s.map(([d, w, t, r = 0, u0 = 0, v0 = 0, sl = 0]) => {
    const a = r * Math.PI / 180, c = Math.cos(a), n = Math.sin(a), e = Math.min(w * 0.18, 0.02);
    return [[w / 2, 0], [w / 2 - e, -t / 2], [e - w / 2, -t / 2], [-w / 2, 0], [e - w / 2, t / 2], [w / 2 - e, t / 2]].map(([u, v]) => { const U = u + u0, W = v + v0; return [U * c + W * n, -d - u * sl, W * c - U * n]; });
  }), { gloss: 0.35, col: (j) => (j >= 0 && j < 3 ? hinten : vorn) });
}

// Tiefe der Weste je Höhe, damit Streifen genau darauf liegen
const TIEFE = [[0, 0.131], [0.14, 0.142], [0.3, 0.155], [0.392, 0.147], [0.452, 0.113]];
const tiefe = (y) => { let i = 0; while (i < 3 && y > TIEFE[i + 1][0]) i++; const [a, b] = TIEFE[i], [c, d] = TIEFE[i + 1]; return b + (d - b) * (y - a) / (c - a); };
// Streifen auf der Weste, seite -1 = vorn, 1 = hinten
function streif(k, seite, x0, y0, x1, y1, w, off = 0.008) {
  const Y = [y0, ...TIEFE.map((t) => t[0]).filter((y) => y > y0 + 0.004 && y < y1 - 0.004), y1], V = [], P = [];
  for (const y of Y) { const x = x0 + (x1 - x0) * (y - y0) / (y1 - y0), z = seite * (tiefe(y) + off); V.push([x - w / 2, y, z], [x + w / 2, y, z]); }
  for (let i = 0; i + 1 < Y.length; i++) { const q = [2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2]; P.push([seite > 0 ? q : q.reverse()]); }
  k.raw(V, P, { col: 'strip', gloss: 1, glow: 0.12, ink: 0 });
}

// Flache Bildchen auf einer Fläche, die nach vorn zeigt. V = Vierecke [x,y] gegen den Uhrzeigersinn, von vorn gelesen (rechts = +x im Bild)
const bild = (k, V, z, o) => V.forEach((q) => k.raw(q.map(([x, y]) => [-x, y, z]), [[[0, 1, 2, 3]]], { ink: 0, ...o }));
const eck = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// Wurfstern mit Grat, zeigt nach vorn
function stern(k, r, o) {
  const V = [[0, 0, -r * 0.34]], n = 8, P = [];
  for (const z of [0, 0.014]) for (let i = 0; i < n; i++) { const a = i / n * Math.PI * 2, q = i % 2 ? r * 0.4 : r; V.push([-Math.cos(a) * q, Math.sin(a) * q, z]); }
  for (let i = 0; i < n; i++) { const j = (i + 1) % n; P.push([[0, 1 + i, 1 + j]], [[1 + j, 1 + i, 9 + i, 9 + j]]); }
  k.raw(V, P, o);
}

// Bandage: Lagen überlappen wie Schuppen, abwechselnd schräg. oben = Ringe darüber (Gelenk oder Stoff)
function wickel(k, oben, y0, y1, n, w0, d0, w1, d1) {
  const R = [...oben], h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const t = i / n, w = w0 + (w1 - w0) * t, d = d0 + (d1 - d0) * t, sz = i % 2 ? 0.24 : -0.24;
    R.push({ y: y0 + h * i, w: w * 0.89, d: d * 0.89, c: 0.034, sz, col: 'wrapD' }, { y: y0 + h * (i + 0.16), w, d, c: 0.038, sz, col: 'wrap' });
  }
  R.push({ y: y1, w: w1 * 0.94, d: d1 * 0.94, c: 0.034 });
  k.loft(R, { gloss: 0.25 });
}

/* ------------------------------------------------------------ Körper */

function rumpf(k) {
  k.on('chest').loft([{ y: -0.05, w: 0.27, d: 0.19, c: 0.05 }, { y: 0.0, w: 0.34, d: 0.25, c: 0.062 }, { y: 0.03, w: 0.345, d: 0.25, c: 0.06 }], { col: 'scarf', gloss: 0.35, ink: 0 });
  k.loft([
    { y: 0.014, w: 0.36, d: 0.264, c: 0.062 }, { y: 0.14, w: 0.407, d: 0.284, c: 0.072 }, { y: 0.30, w: 0.467, d: 0.31, c: 0.088 }, { y: 0.392, w: 0.422, d: 0.294, c: 0.09 }, { y: 0.452, w: 0.265, d: 0.226, c: 0.07 },
  ], { col: 'vest', gloss: 0.35 });
  k.loft([{ y: 0.07, w: 0.394, d: 0.284, c: 0.068 }, { y: 0.122, w: 0.414, d: 0.294, c: 0.071 }], { col: 'strip', gloss: 1, glow: 0.12 });
  // vorn über Kreuz gewickelt wie ein Kimono, hinten zwei Träger
  streif(k, -1, 0.03, 0.21, 0.126, 0.4, 0.046);
  streif(k, -1, 0.1, 0.123, -0.126, 0.4, 0.05, 0.013);
  for (const s of [-1, 1]) streif(k, 1, s * 0.128, 0.123, s * 0.126, 0.398, 0.046);
}

function arme(k) {
  k.both((s, S) => {
    k.on('arm' + S).loft([ // weiter Ärmel
      { y: 0.062, w: 0.06, d: 0.07, c: 0.025, x: -s * 0.008 }, { y: 0.034, w: 0.126, d: 0.138, c: 0.045 }, { y: -0.06, w: 0.14, d: 0.15, c: 0.046 }, { y: -0.17, w: 0.158, d: 0.168, c: 0.05 }, { y: -0.182, w: 0.11, d: 0.12, c: 0.036 },
    ], { col: 'cloth' });
    k.loft([{ y: -0.17, w: 0.094, d: 0.1, c: 0.03 }, { y: -0.236, w: 0.094, d: 0.1, c: 0.03 }, { y: -0.268, w: 0.062, d: 0.066, c: 0.022 }], { col: 'deep' });
    k.on('fore' + S);
    wickel(k, [{ y: 0.036, w: 0.062, d: 0.066, c: 0.022, col: 'deep' }, { y: 0.008, w: 0.098, d: 0.104, c: 0.032, col: 'deep' }], -0.004, -0.185, 4, 0.114, 0.12, 0.096, 0.1);
    k.on('hand' + S).loft([{ y: 0.052, w: 0.1, d: 0.104, c: 0.03 }, { y: -0.012, w: 0.114, d: 0.116, c: 0.032 }], { col: 'deep' });
    k.loft([{ y: -0.111, w: 0.066, d: 0.078, c: 0.02 }, { y: -0.092, w: 0.1, d: 0.112, c: 0.028 }, { y: -0.008, w: 0.1, d: 0.112, c: 0.028 }], { col: 'deep' });
    klotz(k, 0.044, 0.07, 0.044, 0.014, { at: [-s * 0.056, -0.046, 0.026], rot: [18, 0, s * 12], col: 'deep', tx: 0.86 });
  });
}

function beine(k) {
  k.on('hips').loft([{ y: -0.115, w: 0.22, d: 0.17, c: 0.05 }, { y: -0.05, w: 0.33, d: 0.245, c: 0.06 }, { y: 0.05, w: 0.345, d: 0.25, c: 0.065 }], { col: 'cloth' });
  k.loft([{ y: 0.03, w: 0.366, d: 0.272, c: 0.068 }, { y: 0.108, w: 0.36, d: 0.266, c: 0.068 }], { col: 'scarf', gloss: 0.35 });
  k.loft([{ y: -0.04, w: 0.436, d: 0.33, c: 0.08 }, { y: 0.045, w: 0.352, d: 0.258, c: 0.066 }], { col: 'vest', gloss: 0.35, bottom: 'cloth' }); // Schoß der Jacke
  stern(k, 0.05, { at: [0, 0.046, -0.142], col: 'steel', gloss: 1 }); // Wurfstern als Gürtelschnalle
  k.both((s, S) => {
    k.on('thigh' + S).loft([
      { y: 0.055, w: 0.1, d: 0.12, c: 0.035 }, { y: -0.02, w: 0.16, d: 0.188, c: 0.05 }, { y: -0.13, w: 0.176, d: 0.2, c: 0.05 },
      { y: -0.27, w: 0.172, d: 0.188, c: 0.05 }, { y: -0.34, w: 0.13, d: 0.14, c: 0.038 }, { y: -0.392, w: 0.085, d: 0.095, c: 0.03 },
    ], { col: 'cloth' });
    k.on('shin' + S);
    wickel(k, [{ y: 0.052, w: 0.085, d: 0.095, c: 0.03, col: 'cloth' }, { y: 0.008, w: 0.15, d: 0.16, c: 0.045, col: 'cloth' }, { y: -0.052, w: 0.142, d: 0.154, c: 0.042, col: 'cloth' }], -0.066, -0.245, 4, 0.13, 0.142, 0.122, 0.132);
    fuss(k, s, S);
  });
  // Messertasche am rechten Oberschenkel
  k.on('thighR').loft([{ y: -0.17, w: 0.188, d: 0.212, c: 0.054 }, { y: -0.135, w: 0.19, d: 0.214, c: 0.054 }], { col: 'dark' });
  klotz(k, 0.034, 0.12, 0.09, 0.01, { at: [0.104, -0.15, -0.005], col: 'dark', tz: 1.1 });
  for (const z of [-0.026, 0.018]) { klotz(k, 0.018, 0.05, 0.02, 0.005, { at: [0.106, -0.07, z], col: 'scarf' }); k.cyl(0.018, 0.018, 0.012, { at: [0.106, -0.036, z], rot: [0, 0, 90], n: 6, col: 'steel', gloss: 1 }); }
}

// Tabi: der große Zeh ist abgeteilt
function fuss(k, s, S) {
  k.on('foot' + S).loft([{ y: -0.03, w: 0.12, d: 0.14, c: 0.034 }, { y: 0.05, w: 0.116, d: 0.128, c: 0.036 }, { y: 0.095, w: 0.106, d: 0.116, c: 0.034 }], { col: 'tabi' });
  k.loft([{ y: -0.078, w: 0.134, d: 0.21, c: 0.042, z: -0.014 }, { y: -0.03, w: 0.132, d: 0.2, c: 0.042, z: -0.014, sz: 0.08 }, { y: 0.022, w: 0.104, d: 0.14, c: 0.036, z: -0.014, sz: 0.4 }], { col: 'tabi' });
  k.loft([{ y: -0.078, w: 0.08, d: 0.13, c: 0.026, z: -0.128 }, { y: -0.046, w: 0.078, d: 0.124, c: 0.026, z: -0.126, sz: 0.1 }, { y: -0.016, w: 0.05, d: 0.09, c: 0.016, z: -0.112, sz: 0.2 }].map((r) => ({ ...r, x: s * 0.027 })), { col: 'tabi' });
  k.loft([{ y: -0.078, w: 0.046, d: 0.134, c: 0.018, z: -0.134 }, { y: -0.042, w: 0.044, d: 0.126, c: 0.018, z: -0.132, sz: 0.1 }, { y: -0.012, w: 0.026, d: 0.09, c: 0.01, z: -0.116, sz: 0.2 }].map((r) => ({ ...r, x: -s * 0.045 })), { col: 'tabi' });
  k.loft([{ y: -0.1, w: 0.136, d: 0.27, c: 0.045, z: -0.05 }, { y: -0.074, w: 0.146, d: 0.284, c: 0.048, z: -0.05 }], { col: 'sole', gloss: 0.2 });
}

function kopf(k) {
  k.on('head');
  k.loft([{ y: 0.16, w: 0.31, d: 0.32, c: 0.07 }, { y: 0.31, w: 0.33, d: 0.334, c: 0.07 }], { col: 'skin', glow: 0.22 });
  // Kapuze: außen herum, vorn offen
  k.loft([{ y: -0.03, w: 0.17, d: 0.17, c: 0.05, z: 0.02 }, { y: 0.03, w: 0.27, d: 0.24, c: 0.075, z: 0.035 }, { y: 0.1, w: 0.36, d: 0.3, c: 0.09, z: 0.045 }, { y: 0.19, w: 0.386, d: 0.32, c: 0.09, z: 0.045 }, { y: 0.31, w: 0.386, d: 0.325, c: 0.09, z: 0.045 }], { col: 'cloth' });
  // Mundtuch mit Grat, zur Nase hochgezogen
  haut(k, [
    ring(0.03, 0.08, 0.0, -0.06, 0.05, -0.12, -0.135, 0.06, 0.05), ring(0.08, 0.14, 0.0, -0.07, 0.085, -0.156, -0.184, 0.09, 0.06),
    ring(0.135, 0.174, 0.0, -0.075, 0.106, -0.184, -0.222, 0.1, 0.06, [0.135, 0.135, 0.144]), ring(0.184, 0.176, 0.0, -0.075, 0.108, -0.182, -0.204, 0.1, 0.06, [0.19, 0.178, 0.202]),
  ], { col: 'deep' });
  // Kapuzenrand über den Augen, fällt zur Nase hin ab: böser Blick
  haut(k, [ring(0.29, 0.19, 0.0, -0.08, 0.11, -0.182, -0.204, 0.1, 0.05, [0.288, 0.276, 0.25]), ring(0.312, 0.192, 0.0, -0.08, 0.112, -0.186, -0.206, 0.1, 0.05)], { col: 'cloth' });
  // Oberkopf, nach hinten gezogen
  haut(k, [
    ring(0.3, 0.19, 0.11, -0.085, 0.11, -0.18, -0.196, 0.114, 0.206), ring(0.375, 0.181, 0.1, -0.078, 0.1, -0.16, -0.18, 0.1, 0.194, [0.375, 0.375, 0.384]),
    ring(0.432, 0.128, 0.076, -0.05, 0.07, -0.094, -0.108, 0.07, 0.146, [0.434, 0.438, 0.452]), ring(0.46, 0.058, 0.06, 0.0, 0.034, -0.02, -0.026, 0.03, 0.084, [0.464, 0.468, 0.476]),
  ], { col: 'cloth' });
  // Augen liegen tief im Schlitz
  for (const s of [-1, 1]) {
    const m = (q) => (s > 0 ? q : q.map(([x, y]) => [-x, y]).reverse());
    bild(k, [m([[0.026, 0.204], [0.094, 0.2], [0.106, 0.224], [0.026, 0.236]]), m([[0.026, 0.236], [0.106, 0.224], [0.104, 0.254], [0.03, 0.24]])], -0.171, { col: 'white', gloss: 1, glow: 0.1 });
    bild(k, [m([[0.042, 0.203], [0.076, 0.201], [0.076, 0.246], [0.042, 0.238]])], -0.175, { col: 'dark', gloss: 1 });
    bild(k, [m([[0.018, 0.23], [0.11, 0.248], [0.114, 0.264], [0.018, 0.246]])], -0.179, { col: 'dark' }); // Lid
  }
  // Stirnband mit Blech, das Clan-Zeichen ist ein Parkplatzschild
  k.on('hat');
  const b = (y, g) => ring(y, 0.196 + g, 0.115, -0.092, 0.116 + g, -0.19 - g, -0.208 - g, 0.118 + g, 0.212 + g).map(([x, h, z]) => [x, h + z * 0.1, z]);
  haut(k, [b(0.292, 0), b(0.356, -0.002)], { col: 'scarf', gloss: 0.35 });
  const V = [[-0.112, 0.302, -0.202], [-0.1, 0.27, -0.206], [-0.04, 0.258, -0.222], [0.04, 0.258, -0.222], [0.1, 0.27, -0.206], [0.112, 0.302, -0.202], [0.1, 0.334, -0.202], [0.04, 0.344, -0.218], [-0.04, 0.344, -0.218], [-0.1, 0.334, -0.202]], n = V.length;
  k.raw([...V, ...V.map(([x, y, z]) => [x, y, z + 0.03])], [[[1, 0, 9]], [[2, 1, 9, 8]], [[3, 2, 8, 7]], [[4, 3, 7, 6]], [[5, 4, 6]], ...V.map((_, i) => [[i, (i + 1) % n, n + (i + 1) % n, n + i]])], { col: 'steel', gloss: 1 });
  bild(k, [eck(-0.031, 0.27, 0.031, 0.332)], -0.2265, { col: 'sign', gloss: 1 });
  bild(k, [eck(-0.016, 0.277, -0.005, 0.325), eck(-0.005, 0.316, 0.012, 0.325), eck(-0.005, 0.294, 0.012, 0.303), [[0.008, 0.297], [0.019, 0.3], [0.019, 0.319], [0.008, 0.322]]], -0.231, { col: 'white' });
  klotz(k, 0.066, 0.056, 0.036, 0.016, { at: [0, 0.326, 0.22], col: 'scarfD', gloss: 0.35 });
}

function katana(k) {
  k.on('back').group({ at: [-0.02, 0.24, 0.188], rot: [0, 0, 40] }, () => {
    const q = (y, x, w, t) => [[x + w / 2, y, 0], [x + w * 0.3, y, -t], [x - w * 0.3, y, -t], [x - w / 2, y, 0], [x - w * 0.3, y, t], [x + w * 0.3, y, t]];
    haut(k, [q(-0.36, 0.046, 0.05, 0.019), q(-0.32, 0.034, 0.05, 0.019), q(-0.1, 0.0, 0.052, 0.02), q(0.17, 0.012, 0.054, 0.021)], { col: (j, i) => (i === 0 || j === -1 ? 'brass' : 'saya'), gloss: 1 });
    haut(k, [q(0.05, 0.005, 0.064, 0.026), q(0.09, 0.008, 0.064, 0.026)], { col: 'scarf' }); // Band um die Scheide
    k.cyl(0.05, 0.05, 0.018, { at: [0.013, 0.182, 0], n: 8, col: 'brass', gloss: 1 });
    const g = [];
    for (let i = 0; i < 4; i++) g.push({ y: 0.19 + i * 0.05, w: 0.042, d: 0.036, x: 0.014 + i * 0.003, col: 'wrap' }, { y: 0.224 + i * 0.05, w: 0.036, d: 0.03, x: 0.016 + i * 0.003, col: 'dark' });
    k.loft([...g, { y: 0.39, w: 0.036, d: 0.03, x: 0.026 }], { col: 'wrap' });
    klotz(k, 0.05, 0.028, 0.044, 0.012, { at: [0.027, 0.4, 0], col: 'brass', gloss: 1 });
  });
}

function schal(k) {
  k.on('chest');
  k.loft([{ y: 0.405, w: 0.26, d: 0.25, c: 0.08 }, { y: 0.432, w: 0.335, d: 0.315, c: 0.1, sz: 0.1 }, { y: 0.482, w: 0.34, d: 0.32, c: 0.1, sz: 0.16 }, { y: 0.505, w: 0.28, d: 0.26, c: 0.085, sz: 0.16 }], { col: 'scarf', gloss: 0.35 });
  k.loft([{ y: 0.478, w: 0.27, d: 0.26, c: 0.085 }, { y: 0.5, w: 0.304, d: 0.29, c: 0.092, sx: 0.1 }, { y: 0.532, w: 0.3, d: 0.286, c: 0.092, sx: 0.12 }, { y: 0.545, w: 0.25, d: 0.24, c: 0.08, sx: 0.12 }], { col: 'scarf', gloss: 0.35 });
  // Ruhelage: fällt hinten links über die Schulter. So sieht man ihn auch von vorn, und die Warnweste bleibt hinten frei.
  // A = Neigung je Glied (rot dreht -y nach dir), L = Längen
  const A = [-92, -84, -70], L = [0.155, 0.155, 0.155], B = -62, R = Math.PI / 180;
  const dir = A.map((a) => [-Math.sin(a * R) * Math.sin(B * R), -Math.cos(a * R), -Math.sin(a * R) * Math.cos(B * R)]);
  const G = [
    [[[-0.03, 0.084, 0.034, 20], [0, 0.106, 0.044, 30], [0.08, 0.128, 0.044, 48, 0, 0.012], [0.156, 0.136, 0.038, 60]]],
    [[[-0.02, 0.12, 0.03, 58], [0, 0.138, 0.042, 62], [0.076, 0.148, 0.042, 72, 0, -0.014], [0.156, 0.146, 0.036, 78]]],
    // letztes Glied läuft in zwei Zipfel aus
    [[[-0.02, 0.128, 0.028, 78], [0, 0.15, 0.038, 76], [0.075, 0.16, 0.036, 66]],
      [[0.06, 0.07, 0.026, 66, 0.039], [0.08, 0.082, 0.03, 65, 0.04], [0.215, 0.014, 0.012, 46, 0.074, -0.02]],
      [[0.06, 0.07, 0.026, 66, -0.039], [0.08, 0.082, 0.03, 65, -0.04], [0.17, 0.014, 0.012, 74, -0.066, 0.02]]],
  ];
  let p = 'chest';
  for (let i = 0; i < 3; i++) {
    p = k.swing(p, i ? { at: dir[i - 1].map((v) => v * L[i - 1]), dir: dir[i], len: L[i], stiff: 0.12, damp: 0.45, grav: 0.35, max: 30 } // enge Grenzen: weht weich, schlägt nicht durch den Körper
      : { at: [-0.09, 0.47, 0.135], dir: dir[0], len: L[0], stiff: 0.35, damp: 0.4, grav: 0.6, max: 58 });
    k.on(p).group({ rot: [A[i], B, 0] }, () => G[i].forEach((q) => band(k, q, 'scarfD', 'scarf')));
  }
  // Enden des Stirnbands
  for (const s of [-1, 1]) {
    k.on(k.swing('hat', { at: [s * 0.016, 0.32, 0.234], dir: [s * 0.3, -0.62, 0.7], len: 0.16, stiff: 0.14, damp: 0.35, max: 52 }));
    k.group({ rot: [-51, s * 23, 0] }, () => band(k, [[-0.012, 0.032, 0.014, s * 30], [0.08, 0.054, 0.016, s * 45, 0, 0.01], [0.16, 0.06, 0.014, s * 30, 0, 0, s * 0.35]], 'scarf', 'scarfD'));
  }
}

export default {
  id: 'ninja', name: 'Schattenparker', text: 'Völlig unsichtbar. Bis auf die Warnweste.', color: pal.cloth, pal,
  arm: { sleeve: pal.cloth, glove: pal.deep, accent: pal.scarf },
  build(k) { rumpf(k); beine(k); arme(k); kopf(k); katana(k); schal(k); },
};
