// Rohrzange: rot lackierter I-Träger als Griff, stählernes Hakenmaul mit Zähnen, Rändelmutter aus Messing, Gewebeband, Aufhängeloch.
//
// Gezeichnet wird im Seitenprofil [f, y]: y = Griffachse nach oben, f = Richtung, in die das Maul offen ist. Ursprung in der Faust.
// Das Netz steckt dann gedreht im Waffenraum: Schaft nach links oben und leicht nach vorn, Maul nach links, damit man die Seite sieht.
import { THREE } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';

const BARE = 0xc6cdd0, GRIP = [-30, 0, 10], TURN = 62; // Handlage (pitch, yaw, roll) und Drehung der Zange in der Faust
const RED = 0xca381f, DEEP = 0x962815, STEEL = 0x77838c, SHINE = 0xb4bec4, TAPE = 0x262b30, CREAM = 0xeae4d2;
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const LACK = [0.56, 0, 0], STAHL = [0.62, 0.6, 0]; // große ebene Flächen etwas rauer, sonst brennt die ganze Seite im Sonnenreflex aus

// Abgewetzter Lack: ein Teil der Fasen zeigt blankes Metall
function worn(p, share, fn) {
  let seed = 11;
  p.face = (pts, ref, col, surf, k = 1) => {
    const bare = k > 1 && (seed = (seed * 16807) % 2147483647) / 2147483647 < share;
    return Part.prototype.face.call(p, pts, ref, bare ? BARE : col, bare ? SURF.stahl : k > 1 ? SURF.lack : surf, bare ? 1 : k);
  };
  fn(); delete p.face;
}
// Fleck auf einer Seitenfläche bei x (Vorzeichen = Seite), pts = [[f, y], ...]
const decal = (p, x, pts, col, surf = SURF.matt, k = 1) => p.face(pts.map(([f, y]) => V(x, y, -f)), { n: V(Math.sign(x), 0, 0) }, col, surf, k);
// Zahnreihe von f0 nach f1: Grund bei y0, Spitzen bei y1
const teeth = (f0, f1, y0, y1, n) => Array.from({ length: n }, (_, i) => { const s = (f1 - f0) / n, f = f0 + s * i; return [[f, y0], [f + s * 0.35, y1]]; }).flat();

// Schablonenschrift, läuft am Griff nach oben. Buchstaben als Linienzüge im Einheitsfeld: [Breite, Punkte]
const FONT = {
  W: [1.3, [[0, 1], [0.24, 0.1], [0.5, 0.75], [0.76, 0.1], [1, 1]]], U: [0.85, [[0, 1], [0, 0.2], [0.25, 0], [0.75, 0], [1, 0.2], [1, 1]]],
  M: [1.15, [[0, 0], [0, 0.9], [0.5, 0.3], [1, 0.9], [1, 0]]], S: [0.8, [[1, 1], [0, 1], [0, 0.52], [1, 0.48], [1, 0], [0, 0]]],
};
function write(p, text, x, y, size, w) {
  for (const c of text) {
    const [wide, line] = FONT[c], P = line.map(([u, v]) => [(v - 0.5) * size, y + u * wide * size]);
    const dir = P.slice(1).map((q, i) => { const l = Math.hypot(q[0] - P[i][0], q[1] - P[i][1]); return [(q[0] - P[i][0]) / l, (q[1] - P[i][1]) / l]; });
    // Versatz an jeder Ecke auf der Winkelhalbierenden, so stoßen die Striche sauber aneinander
    const off = P.map((_, i) => { const a = dir[i - 1] ?? dir[i], b = dir[i] ?? a, k = w / 2 / Math.max(0.26, (1 + a[0] * b[0] + a[1] * b[1]) / 2) / 2; return [-(a[1] + b[1]) * k, (a[0] + b[0]) * k]; });
    dir.forEach((_, i) => decal(p, x, [[P[i][0] + off[i][0], P[i][1] + off[i][1]], [P[i + 1][0] + off[i + 1][0], P[i + 1][1] + off[i + 1][1]], [P[i + 1][0] - off[i + 1][0], P[i + 1][1] - off[i + 1][1]], [P[i][0] - off[i][0], P[i][1] - off[i][1]]], CREAM));
    y += (wide + 0.45) * size;
  }
}

// Festes Teil: Griff, Gehäuse, untere Backe
function bodyPart() {
  const p = new Part('body');
  worn(p, 0.5, () => {
    // Griffende mit Aufhängeloch
    const hole = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4) * 0.0085, -0.094 + Math.sin(i * Math.PI / 4) * 0.0085]);
    p.prof([[0.0165, -0.060], [0.0190, -0.078], [0.0215, -0.093], [0.0160, -0.109], [0, -0.1155], [-0.0160, -0.109], [-0.0215, -0.093], [-0.0190, -0.078], [-0.0165, -0.060]], 0.021, { col: RED, surf: LACK, b: 0.004, holes: [hole] });
    // I-Träger: zwei Gurte, dazwischen vertiefter Steg. Zusätzliche Ecken in den Kanten, damit der Abrieb fleckig wird
    p.prof([[0.0100, 0.066], [0.0200, 0.066], [0.0206, 0.094], [0.0212, 0.106], [0.0222, 0.150], [0.0232, 0.170], [0.0268, 0.222], [0.0145, 0.222], [0.0112, 0.140]], 0.024, { col: RED, surf: LACK, b: 0.0035 });
    p.prof([[-0.0100, 0.066], [-0.0200, 0.066], [-0.0204, 0.082], [-0.0212, 0.118], [-0.0216, 0.132], [-0.0230, 0.180], [-0.0250, 0.222], [-0.0135, 0.222], [-0.0112, 0.140]], 0.024, { col: RED, surf: LACK, b: 0.0035 });
    p.box(0.040, 0.018, 0.0236, { f: 0, y: 0.075, col: RED, surf: LACK, b: 0.003 });
    // Gehäuse: trägt vorn die Backe und umgreift hinten den Schaft des Hakenmauls
    p.prof([[0.0255, 0.206], [0.0400, 0.236], [0.0480, 0.262], [0.0492, 0.284], [0.0500, 0.303], [0.0050, 0.303], [-0.0640, 0.303], [-0.0690, 0.298], [-0.0690, 0.287], [-0.0120, 0.287], [-0.0120, 0.243], [-0.0690, 0.243], [-0.0690, 0.234], [-0.0620, 0.226], [-0.0300, 0.206]], 0.034, { col: RED, surf: LACK, b: 0.004 });
  });
  p.prof([[-0.012, 0.07], [0.012, 0.07], [0.017, 0.222], [-0.016, 0.222]], 0.011, { col: DEEP, surf: LACK, b: 0 });
  write(p, 'WUMMS', -0.0059, 0.0925, 0.0145, 0.0030);
  // Abgeplatzter Lack an Ecken, die oft anstoßen
  for (const s of [-1, 1]) for (const c of [
    [[0.0462, 0.2992], [0.0462, 0.2890], [0.0410, 0.2925], [0.0385, 0.2992]], [[0.0395, 0.2440], [0.0445, 0.2620], [0.0400, 0.2585], [0.0372, 0.2480]],
    [[-0.0610, 0.2992], [-0.0480, 0.2992], [-0.0520, 0.2955], [-0.0600, 0.2935]], [[-0.0270, 0.2100], [-0.0400, 0.2155], [-0.0330, 0.2175], [-0.0230, 0.2130]], [[0.0060, 0.2992], [0.0140, 0.2992], [0.0115, 0.2962]],
  ]) decal(p, s * 0.0172, c, BARE, STAHL, 0.95);
  // Untere Backe mit Zähnen
  p.prof([[-0.0120, 0.301], [0.0470, 0.301], [0.0535, 0.307], [0.0530, 0.316], ...teeth(0.0505, -0.0085, 0.3150, 0.3250, 7), [-0.0120, 0.314]], 0.026, { col: STEEL, rim: SHINE, surf: STAHL, b: 0.0018, edge: 1.6 });
  // Rändelmutter mit Bund, zwei Nieten
  const gear = (r, d) => Array.from({ length: 24 }, (_, i) => { const a = i / 12 * Math.PI, q = i % 2 ? r - d : r; return [-0.039 + Math.cos(a) * q, Math.sin(a) * q]; });
  p.at({ y: 0.265, roll: 90 }, () => p.prof(gear(0.0252, 0.0026), 0.030, { col: PAL.brass, surf: SURF.metall, b: 0.0035, edge: 1.25 }));
  p.at({ f: -0.039, y: 0.265, pitch: 90 }, () => p.tube(0.043, 0.0185, { f: -0.0215, n: 12, col: PAL.brass, b: 0.001 }));
  for (const y of [0.232, 0.282]) p.tubeX(0.0385, 0.0062, { f: 0.018, y, n: 8, col: SHINE, surf: SURF.stahl });
  // Gewebeband: schräge, überlappende Lagen, oben steht das Ende ab
  p.prof([[-0.018, -0.064], [0.018, -0.064], [0.018, 0.072], [-0.018, 0.072]], 0.030, { col: TAPE, surf: SURF.matt, b: 0.006 });
  const oct = (a, b, c) => [[a, -b + c], [a, b - c], [a - c, b], [-a + c, b], [-a, b - c], [-a, -b + c], [-a + c, -b], [a - c, -b]];
  for (let i = 0; i < 8; i++) p.at({ y: -0.060 + i * 0.0162, pitch: 83 }, () => p.loft([{ f: 0, pts: oct(0.0172, 0.0204, 0.007) }, { f: 0.0158, pts: oct(0.0158, 0.0190, 0.007) }], { col: i % 2 ? TAPE : 0x323940, surf: SURF.matt }));
  p.at({ f: 0.004, y: 0.063, x: -0.0178, yaw: -16, pitch: -7 }, () => p.box(0.026, 0.013, 0.0012, { col: 0x3b434a, surf: SURF.matt, b: 0 }));
  return p;
}

// Bewegliches Teil: Hakenmaul mit Gewindeschaft, gleitet entlang y
function jawPart() {
  const p = new Part('jaw'), thread = [];
  for (let y = 0.226; y > 0.158; y -= 0.009) thread.push([-0.0520, y], [-0.0480, y - 0.0045]);
  const side = [[-0.0490, 0.148], [-0.0300, 0.148], [-0.0270, 0.153], [-0.0270, 0.374], [-0.0200, 0.386], ...teeth(-0.0180, 0.0460, 0.3920, 0.3820, 7), [0.0490, 0.3840],
    [0.0590, 0.3800], [0.0640, 0.3950], [0.0620, 0.4150], [0.0480, 0.4330], [0.0180, 0.4450], [-0.0200, 0.4460], [-0.0440, 0.4370], [-0.0570, 0.4160], [-0.0560, 0.3850], [-0.0510, 0.3650], [-0.0510, 0.2350], ...thread];
  p.prof(side, 0.024, { col: STEEL, rim: SHINE, surf: STAHL, b: 0.0028, edge: 1.7 });
  for (const s of [-1, 1]) {
    // Schmiedehaut im Haken, Maßstriche am Schaft (wie weit ist das Maul offen?)
    decal(p, s * 0.0123, [[-0.0360, 0.3920], [0.0440, 0.4010], [0.0530, 0.4080], [0.0420, 0.4240], [0.0160, 0.4345], [-0.0190, 0.4350], [-0.0380, 0.4270], [-0.0470, 0.4110]], STEEL, STAHL, 0.62);
    for (let i = 0; i < 6; i++) { const y = 0.312 + i * 0.0095, f = i % 2 ? -0.0385 : -0.0435; decal(p, s * 0.0123, [[-0.0300, y], [-0.0300, y + 0.0022], [f, y + 0.0022], [f, y]], PAL.black); }
  }
  return p;
}

export function build() {
  const root = new THREE.Group(), tool = new THREE.Group(), body = bodyPart().mesh(), jaw = jawPart().mesh();
  const points = { gripR: node(0, 0, 0, ...GRIP), gripL: null, muzzle: node(0.05, 0.40), sight: node(0, 0.47) };
  points.gripR.userData.grip = { r: 0.019, trigger: false };
  tool.rotation.copy(points.gripR.rotation);
  tool.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), TURN * Math.PI / 180));
  tool.add(body, jaw, points.muzzle, points.sight);
  root.add(tool, points.gripR);
  return { root, parts: { jaw }, points, travel: { jaw: 0.012 }, hold: { x: 0.21, y: -0.22, z: -0.48 } };
}

// Für Gegner: gleiche Silhouette, Schaft nach oben und leicht nach vorn, Maul nach vorn
export function buildWorld() {
  const p = new Part('world'), LEAN = -30, a = LEAN * Math.PI / 180, o = { b: 0 };
  p.at({ pitch: LEAN }, () => {
    p.prof([[-0.016, -0.115], [0.016, -0.115], [0.022, -0.094], [0.018, -0.06], [0.021, 0.09], [0.027, 0.215], [0.046, 0.255], [0.051, 0.303], [-0.069, 0.303], [-0.069, 0.287], [-0.012, 0.287], [-0.012, 0.243], [-0.069, 0.243], [-0.069, 0.232], [-0.026, 0.215], [-0.021, 0.09], [-0.018, -0.06], [-0.022, -0.094]], 0.030, { ...o, col: RED });
    for (const s of [-1, 1]) {
      decal(p, s * 0.0155, [[0.010, 0.082], [0.016, 0.212], [-0.015, 0.212], [-0.010, 0.082]], DEEP);
      decal(p, s * 0.0160, [[0.006, 0.095], [0.006, 0.198], [-0.005, 0.198], [-0.005, 0.095]], CREAM);
    }
    p.prof([[-0.0215, -0.064], [0.0215, -0.064], [0.0225, 0.070], [-0.0225, 0.070]], 0.036, { ...o, col: TAPE, surf: SURF.matt });
    p.prof([[-0.051, 0.148], [-0.028, 0.148], [-0.027, 0.374], ...teeth(-0.020, 0.048, 0.393, 0.380, 3), [0.060, 0.380], [0.064, 0.400], [0.048, 0.433], [0.018, 0.446], [-0.022, 0.446], [-0.056, 0.417], [-0.051, 0.365]], 0.026, { ...o, col: STEEL, rim: SHINE });
    p.prof([[-0.012, 0.302], [0.052, 0.302], ...teeth(0.053, -0.010, 0.312, 0.326, 3), [-0.012, 0.312]], 0.026, { ...o, col: STEEL, rim: SHINE });
    p.at({ f: -0.039, y: 0.265, pitch: 90 }, () => p.tube(0.042, 0.0245, { f: -0.021, n: 8, col: PAL.brass, b: 0 }));
  });
  const at = (f, y) => [0, y * Math.cos(a) + f * Math.sin(a), y * Math.sin(a) - f * Math.cos(a)];
  return { part: p, gripRight: [0, 0, 0], gripLeft: null, muzzle: at(0.05, 0.40), back: 0.02, rise: 0.05, melee: true };
}
