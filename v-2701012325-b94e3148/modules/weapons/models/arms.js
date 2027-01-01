// Arme in der Ego-Ansicht: Warnjacke mit Reflexstreifen, umgeschlagener Bund, dunkle Arbeitshandschuhe mit Gummikuppen.
// Jeder Arm ist ein einziges Netz mit Knochen (ein Draw Call): alle Glieder rollen einzeln, am Handgelenk reißt nichts auf.
//
// Handraum (= Griffpunkt, an dem root hängt): Ursprung in der Mitte des Gegenstands, Faust um y (Daumen oben),
// Finger nach -z, Unterarm nach +z. Rechte Handfläche schaut nach -x, die linke ist gespiegelt.
//
// Linke Hand von unten am Vorderschaft (Daumen liegt links längs, Finger kommen rechts hoch, Unterarm nach links unten):
//   points.gripL = node(f, y, x, LEFT_UNDER.pitch, LEFT_UNDER.yaw, LEFT_UNDER.roll)     (f, y, x) = Mitte des Vorderschafts
//   pitch dreht um den Lauf: 0 = Unterarm waagerecht nach links, 90 = senkrecht nach unten.
// Gegenstände sind 4 cm dick. Andere Maße am Griffpunkt merken (hand.js reicht sie an fit() weiter):
//   points.gripL.userData.grip = { r: 0.027 }          halbe Dicke in m, Handfläche und Finger rücken nach außen
//   points.gripR.userData.grip = { trigger: false }    rechter Zeigefinger umschließt den Griff, statt am Abzug zu liegen
// Linker Daumen: zeigt der Gegenstand vom Auge weg (Schaft), liegt er längs daran. Steht er aufrecht (Magazin, Ladehebel),
// schließt er die Faust. Mit grip = { along: true | false } lässt sich das festlegen.
import { THREE, lin, clamp } from '../../../js/lib.js';
import { Part, PAL, SURF, toyMaterial } from '../kit.js';

export const LEFT_UNDER = { pitch: 46, yaw: -90, roll: 90 };

const V = (x, y, z) => new THREE.Vector3(x, y, z), Q = () => new THREE.Quaternion(), RAD = Math.PI / 180;
const UP = V(0, 1, 0), BACK = V(0, 0, 1), R0 = 0.02;
const WRIST = V(0.015, -0.006, 0.08); // Drehpunkt des Unterarms
const HAND = 0, CUFF = 1, FORE = 2, BALL = 15; // ab 3 je drei Knochen für Zeige-, Mittel-, Ringfinger, kleinen Finger und Daumen (BALL = Daumenballen)

// Grundgelenk, Gliedlängen, halbe Breite und Dicke, Spreizung der offenen Hand
const FINGERS = [
  { p: V(0.036, 0.0325, -0.018), L: [0.043, 0.027, 0.025], w: 0.0103, t: 0.0100, fan: 5 },
  { p: V(0.038, 0.0110, -0.022), L: [0.046, 0.030, 0.026], w: 0.0104, t: 0.0102, fan: 1 },
  { p: V(0.0365, -0.0105, -0.017), L: [0.043, 0.028, 0.025], w: 0.0102, t: 0.0100, fan: -3 },
  { p: V(0.0335, -0.0310, -0.008), L: [0.035, 0.022, 0.022], w: 0.0095, t: 0.0092, fan: -8 },
];
const THUMB = { p: V(0.010, 0.002, 0.071), L: [0.046, 0.033, 0.028], w: 0.0116, t: 0.0106 };

// ---------- Posen (immer für die rechte Hand, links wird gespiegelt) ----------
// Ausrichtung eines Glieds: -z zeigt zur Spitze, +x ist der Fingerrücken
const frame = (d, n) => { const z = d.clone().negate().normalize(), x = n.clone().addScaledVector(z, -n.dot(z)).normalize(); return Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z)); };
const bend = (a, fan = 0) => Q().setFromAxisAngle(V(1, 0, 0), fan * RAD).multiply(Q().setFromAxisAngle(UP, a));

// Glieder als Tangenten um einen Kreis mit Radius R legen, so liegt jeder Finger wirklich an
function wrap(F, R) {
  let { x, z } = F.p;
  return F.L.map((l) => {
    const a = Math.atan2(-z, x) + Math.acos(Math.min(1, R / Math.hypot(x, z)));
    x -= Math.sin(a) * l; z -= Math.cos(a) * l;
    return bend(a);
  });
}
// Daumen: schließt hinten herum die Faust, oder liegt längs am Schaft (Ziele je Gelenk: Winkel um den Schaft, Abstand, Höhe)
function wrapThumb(R, along) {
  const P = THUMB.p.clone();
  return THUMB.L.map((l, i) => {
    const d = V(0, 0, 0), n = V(0, 0, 0);
    if (along) {
      const [w, gap, y] = [[-88, 0.008, 0.035], [-104, 0.0015, 0.066], [-116, 0, 0.094]][i], a = w * RAD;
      n.set(Math.cos(a), 0, -Math.sin(a)); d.copy(n).multiplyScalar(R + gap).setY(y).sub(P).normalize();
    } else {
      const up = [34, 12, -4][i] * RAD, a = Math.atan2(-P.z, P.x) - Math.acos(Math.min(1, R / Math.hypot(P.x, P.z)));
      n.set(Math.cos(a), 0, -Math.sin(a)); d.set(Math.sin(a) * Math.cos(up), Math.sin(up), Math.cos(a) * Math.cos(up));
    }
    P.addScaledVector(d, l);
    return frame(d, n);
  });
}
const closed = (i, r, trigger) => (i > 3 ? wrapThumb(r + THUMB.t, i === 5) : i === 0 && trigger ? [27, 74, 112].map((a) => bend(a * RAD)) : wrap(FINGERS[i], r + FINGERS[i].t));
const OPEN = [...FINGERS.map((F) => [10, 24, 38].map((a) => bend(a * RAD, F.fan))),
  [frame(V(-0.35, 0.62, -0.45), V(0.2, 0.3, 0.9)), frame(V(-0.22, 0.6, -0.8), V(0.1, 0.6, 0.6)), frame(V(-0.12, 0.42, -0.95), V(0.1, 0.8, 0.4))]];
const local = (abs) => abs.map((q, i) => (i ? abs[i - 1].clone().invert().multiply(q) : q.clone()));

// ---------- Netz ----------
// Wie Part, merkt sich aber je Ecke Farbgruppe, Helligkeit und Knochen
class Skin extends Part {
  constructor(seed) { super('arm'); this.seed = seed; this.idx = []; this.tone = []; this.k = []; this.bi = []; this.bw = []; this.bone = on(HAND); }
  rand() { return (this.seed = (this.seed * 16807) % 2147483647) / 1073741823.5 - 1; }
  face(pts, ref, tone, surf = SURF.matt, k = 1) {
    const w = pts.map((p) => Object.assign(p.clone().applyMatrix4(this.M), { b: p.b ?? this.bone })), n = V(0, 0, 0), c = V(0, 0, 0), i0 = this.tone.length;
    w.forEach((a, i) => {
      const b = w[(i + 1) % w.length];
      n.x += (a.y - b.y) * (a.z + b.z); n.y += (a.z - b.z) * (a.x + b.x); n.z += (a.x - b.x) * (a.y + b.y);
      c.addScaledVector(a, 1 / w.length);
    });
    if (n.lengthSq() < 1e-18) return;
    n.normalize();
    if (n.dot(ref.n ? ref.n.clone().transformDirection(this.M) : c.sub(ref.clone().applyMatrix4(this.M))) < 0) { n.negate(); w.reverse(); }
    for (const p of w) {
      this.pos.push(p.x, p.y, p.z); this.nor.push(n.x, n.y, n.z); this.surf.push(surf[0], surf[1], surf[2]);
      this.tone.push(tone); this.k.push(k); this.bi.push(p.b[0], p.b[1], 0, 0); this.bw.push(p.b[2], 1 - p.b[2], 0, 0);
    }
    for (let i = 1; i + 1 < w.length; i++) this.idx.push(i0, i0 + i, i0 + i + 1);
  }
  // Ringe mit gleich vielen Ecken verbinden. style(Abschnitt, Seite) -> [Farbgruppe, Helligkeit, Oberfläche]
  tube(rings, style, { caps = [0, 0], tri = false, inside = false } = {}) {
    const mid = rings.map((r) => r.reduce((a, p) => a.addScaledVector(p, 1 / r.length), V(0, 0, 0))), e = rings.length - 1;
    const put = (pts, ref, [tone, k = 1, surf]) => this.face(pts, ref, tone, surf, k);
    for (let s = 0; s < e; s++) {
      const A = rings[s], B = rings[s + 1], m = mid[s].clone().add(mid[s + 1]).multiplyScalar(0.5);
      A.forEach((a, i) => {
        const j = (i + 1) % A.length, c = inside ? { n: m.clone().multiplyScalar(2).sub(a).sub(B[j]) } : m;
        // Stoff in Dreiecke zerlegen, Richtung wechselt, das gibt Knitterfalten
        if (!tri) put([a, A[j], B[j], B[i]], c, style(s, i));
        else if ((s + i) % 2) { put([a, A[j], B[j]], c, style(s, i)); put([a, B[j], B[i]], c, style(s, i)); }
        else { put([a, A[j], B[i]], c, style(s, i)); put([A[j], B[j], B[i]], c, style(s, i)); }
      });
    }
    if (caps[0]) put(rings[0], { n: mid[0].clone().sub(mid[1]) }, style(0, 0));
    if (caps[1]) put(rings[e], { n: mid[e].clone().sub(mid[e - 1]) }, style(e - 1, 0));
    return this;
  }
}
const on = (a, b = a, w = 1) => [a, b, w]; // Knochen einer Ecke: Anteil w an a, Rest an b
const EDGE = 1.75; // helle Kanten am dunklen Handschuh

// Gefastes Rechteck als Ring um p: x = Rücken, y = Breite. Seiten: 0 Rücken, 2 oben, 4 innen, 6 unten, ungerade = Fasen
const rect = (p, q, t, w, c, b, inner = t) => [[t, -w + c], [t, w - c], [t - c, w], [-inner + c, w], [-inner, w - c], [-inner, -w + c], [-inner + c, -w], [t - c, -w]]
  .map(([x, y]) => Object.assign(V(x, y, 0).applyQuaternion(q).add(p), { b }));

// Finger als durchgehender Schlauch: [Glied, Anteil, Breite, Dicke], Anteil 1 = Gelenk mit Gehrung zum nächsten Glied
const TIP = [[2, 0.14, 0.93, 0.92], [2, 0.16, 1.05, 1.05], [2, 0.6, 1, 0.98], [2, 0.92, 0.72, 0.68], [2, 1, 0.42, 0.4]];
const ROWS = [[0, -0.1, 0.9, 0.9], [0, 0.22, 1, 1.02], [0, 0.78, 0.98, 1], [0, 1, 0.92, 0.94], [1, 0.22, 0.99, 1], [1, 0.76, 0.96, 0.96], [1, 1, 0.9, 0.9], ...TIP];
const THUMB_ROWS = [[0, -0.05, 1.5, 1.3], [0, 0.45, 1.6, 1.4], [0, 0.84, 1.16, 1.12], [0, 1, 1, 1], [1, 0.25, 1.04, 1.03], [1, 0.72, 0.98, 1], [1, 1, 0.92, 0.95], ...TIP];
function finger(S, F, abs, b0) {
  const P = [F.p.clone()];
  abs.forEach((q, i) => P.push(V(0, 0, -F.L[i]).applyQuaternion(q).add(P[i])));
  S.tube((F === THUMB ? THUMB_ROWS : ROWS).map(([i, s, w, t]) => {
    const p = P[i].clone().lerp(P[i + 1], s), next = abs[i + 1], c = 0.0036 * Math.min(1, w);
    if (s < 1 || !next) return rect(p, abs[i], F.t * t, F.w * w, c, on(b0 + i));
    // innen kürzer, sonst überholt die Gehrung den nächsten Ring
    return rect(p, abs[i].clone().slerp(next, 0.5), F.t * t / Math.cos(abs[i].angleTo(next) / 2), F.w * w, c, on(b0 + i, b0 + i + 1, 0.5), F.t * t * 0.8);
  }), (s, i) => (s > 6 ? ['accent', i % 2 ? 1.3 : 0.95, SURF.satin] : ['glove', i % 2 ? EDGE : 1, SURF.satin]), { caps: [0, 1] });
}

function buildArm(poses, seed) {
  const S = new Skin(seed), Z = Q(), b = on(HAND), f = on(FORE), W = WRIST;

  // Hand und Stulpe sind ein Schlauch von den Knöcheln bis in den Ärmel, damit am Handgelenk keine Naht aufgeht.
  // Vorn ist er gekippt: Knöchelbogen, der kleine Finger sitzt tiefer.
  const palm = frame(V(0.022, 0, -0.098), V(1, 0, 0)), half = Z.clone().slerp(palm, 0.5), roll = (a) => palm.clone().multiply(Q().setFromAxisAngle(BACK, a * RAD));
  const front = roll(-7), mid = roll(-4);
  S.tube([
    rect(V(0.0350, 0.0008, -0.0265), front, 0.0070, 0.0400, 0.005, b, 0.0080),
    rect(V(0.0345, 0.0008, -0.0140), front, 0.0128, 0.0430, 0.007, b, 0.0110),
    rect(V(0.0315, 0.0006, 0.0140), mid, 0.0170, 0.0430, 0.008, b, 0.0135),
    rect(V(0.0225, -0.0020, 0.0500), palm, 0.0205, 0.0385, 0.010, b, 0.0225),
    rect(V(0.0165, -0.0055, 0.0720), half, 0.0215, 0.0315, 0.011, b, 0.0235),
    rect(V(W.x, W.y, W.z + 0.006), Z, 0.0235, 0.0310, 0.011, on(CUFF)),
    rect(V(W.x, W.y, W.z + 0.022), Z, 0.0245, 0.0325, 0.011, on(CUFF, FORE, 0.4)),
    rect(V(W.x, W.y, W.z + 0.070), Z, 0.0265, 0.0340, 0.011, f),
  ], (s, i) => ['glove', i % 2 || !s ? EDGE : i ? 1 : 1.15, SURF.satin], { caps: [1, 0] });
  // Polster auf dem Handrücken
  S.tube([[0.0445, 0.0565, palm, 0.001, 0.015], [0.0425, 0.050, palm, 0.0048, 0.020], [0.0474, 0.014, mid, 0.0048, 0.030], [0.0480, 0.007, mid, 0.001, 0.029]]
    .map(([x, z, q, t, w]) => rect(V(x, 0.001, z), q, t, w, Math.min(t, 0.004), b)), (s, i) => ['glove', i % 2 || s !== 1 ? 2.3 : 1.5, SURF.satin], { caps: [1, 1] });
  // Schwimmhaut zwischen Daumen und Zeigefinger: drei Ringe vom Daumen zur Hand, Außenkante E dünn, Innenkante I dick
  const T0 = THUMB.p, T1 = V(0, 0, -THUMB.L[0]).applyQuaternion(poses[4][0]).add(T0), bones = [on(BALL), on(BALL, HAND, 0.5), b];
  const E = [T1.clone().lerp(T0, 0.02), null, V(0.0300, 0.0395, -0.0010)], I = [T1.clone().lerp(T0, 0.8), null, V(0.0240, 0.0100, 0.0450)];
  for (const l of [E, I]) l[1] = l[0].clone().lerp(l[2], 0.5);
  E[1].lerp(I[1], 0.22);
  const flat = E[2].clone().sub(E[0]).cross(I[0].clone().sub(E[0])).normalize();
  S.tube(E.map((e, j) => [[e, 0.0045], [I[j], 0.010], [I[j], -0.010], [e, -0.0045]].map(([p, t]) => Object.assign(p.clone().addScaledVector(flat, t), { b: bones[j] }))),
    (s, i) => ['glove', i === 3 ? EDGE : 1, SURF.satin]);
  // Knöchelschutz sitzt auf dem Gelenk und dreht halb mit
  FINGERS.forEach((F, i) => {
    const q = front.clone().slerp(poses[i][0], 0.5), o = V(F.t * 1.04, 0, -0.001).applyQuaternion(q).add(F.p), J = on(HAND, 3 + i * 3, 0.5);
    S.tube([[0.0125, 0.0012, 0.76], [0.0075, 0.0052, 0.93], [-0.0075, 0.0052, 0.93], [-0.0125, 0.0012, 0.76]].map(([z, t, w]) => rect(V(0, 0, z).applyQuaternion(q).add(o), q, t, F.w * w, Math.min(t, 0.0028), J)),
      (s, k) => ['accent', k % 2 || s !== 1 ? 1.3 : 0.95, SURF.satin], { caps: [1, 1] });
  });
  // Klettriegel mit farbiger Lasche
  S.tube([[0.003, 0.0002, 0.95], [0.0045, 0.0022, 0.9], [0.0185, 0.0034, 0.5], [0.02, 0.001, 0.4]].map(([s, g, w]) => rect(V(W.x, W.y, W.z + s), Z, 0.0237 + g, 0.0315 + g, 0.011, on(CUFF, FORE, w))),
    (s, i) => ['glove', i % 2 || s !== 1 ? 2.6 : 1.7, SURF.matt]);
  S.bone = on(CUFF, FORE, 0.7);
  S.box(0.0125, 0.020, 0.004, { f: -W.z - 0.0115, y: W.y + 0.008, x: W.x + 0.0268, col: 'accent', surf: SURF.satin, b: 0.0015 });

  [...FINGERS, THUMB].forEach((F, i) => finger(S, F, poses[i], 3 + i * 3));

  // Ärmel: umgeschlagener Bund mit Futter, knittriger Stoff, Reflexstreifen mit farbigem Rand
  const oval = (s, hx, hy, j = 0, r = 0) => Array.from({ length: 10 }, (_, i) => {
    const a = (i + 0.5) / 5 * Math.PI, k = 1 + j * ((i + r) % 2 ? 1 : -1) * (0.7 + 0.3 * S.rand());
    return Object.assign(V(W.x + Math.cos(a) * hx * k, W.y + Math.sin(a) * hy * k, W.z + s), { b: f });
  });
  const cloth = () => ['sleeve', 0.94 + 0.1 * S.rand(), SURF.matt];
  S.tube([oval(0.056, 0.027, 0.034), oval(0.034, 0.0375, 0.0435)], () => ['sleeve', 0.38, SURF.matt], { inside: true });
  S.tube([oval(0.034, 0.0375, 0.0435), oval(0.036, 0.0425, 0.0480), oval(0.041, 0.0455, 0.0505), oval(0.064, 0.0465, 0.0515), oval(0.068, 0.0445, 0.0495), oval(0.0685, 0.0405, 0.0455)], (s) => ['sleeve', [0.9, 1.1, 0.75, 1, 0.5][s], SURF.matt]);
  const band = (s0, s1, x0, x1) => { // silberner Streifen zwischen zwei farbigen Kanten
    const w = s1 - s0, row = (a, b, tone, g) => S.tube([[a, -0.001], [a + 0.0004, g], [b - 0.0004, g], [b, -0.001]].map(([s, h]) => { const x = x0 + (x1 - x0) * (s - s0) / w + h; return oval(s, x, x + 0.0025); }), () => [tone, 0.9, SURF.lack]);
    row(s0, s0 + 0.006, 'accent', 0.0014); row(s0 + 0.005, s1 - 0.005, 'stripe', 0.0026); row(s1 - 0.006, s1, 'accent', 0.0014);
  };
  S.tube([oval(0.066, 0.0405, 0.0455), oval(0.078, 0.0455, 0.0485, 0.045), oval(0.092, 0.0435, 0.0465, 0.045, 1), oval(0.105, 0.0450, 0.0475)], cloth, { tri: true });
  band(0.104, 0.138, 0.0450, 0.0465);
  S.tube([oval(0.137, 0.0465, 0.0490), oval(0.151, 0.0500, 0.0515, 0.045), oval(0.168, 0.0480, 0.0495, 0.045, 1), oval(0.184, 0.0495, 0.0515)], cloth, { tri: true });
  band(0.183, 0.215, 0.0495, 0.0510);
  S.tube([oval(0.214, 0.0510, 0.0525), oval(0.234, 0.0545, 0.0550, 0.04), oval(0.262, 0.0530, 0.0530, 0.03, 1), oval(0.286, 0.0480, 0.0480, 0.02), oval(0.303, 0.0360, 0.0360), oval(0.309, 0.0180, 0.0180)], cloth, { caps: [0, 1], tri: true });
  return S;
}

// ---------- Farben ----------
// Wie das Auge: Abstand zweier Farben (linear) in Lab. Heller und dunkler heißt dort nur, den ganzen Vektor länger oder kürzer zu machen.
const lab = ([r, g, b]) => { const x = Math.cbrt((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.9505), y = Math.cbrt(0.2126 * r + 0.7152 * g + 0.0722 * b), z = Math.cbrt((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.089); return V(116 * y, 500 * (x - y), 200 * (y - z)); };
const lighter = (a, b) => lab(a).x > lab(b).x;
// Farbe c so weit aufhellen (up) oder abdunkeln, bis sie sich um min von q abhebt
function apart(c, q, min, up) {
  const A = lab(c), B = lab(q), ab = A.dot(B), d = ab * ab - A.lengthSq() * (B.lengthSq() - min * min);
  if (A.distanceTo(B) >= min || d < 0) return c;
  const k = ((ab + (up ? 1 : -1) * Math.sqrt(d)) / A.lengthSq()) ** 3;
  return c.map((v) => v * k);
}
const RUBBER = lin(0x23292f), TIMBER = lin(PAL.wood); // woran die Hände greifen: schwarze Griffe und Holz
// Figuren bringen eigene Farben mit. Helle brennen in der Sonne aus: Grundton und Kanten zurücknehmen, dunkle behalten beides.
// Danach müssen sich Handschuh, Ärmel und Waffe voneinander abheben, sonst wird aus Hand, Arm und Griff ein einziger Klumpen.
function tones(c) {
  const look = {};
  for (const [t, hex, dim] of [['sleeve', c.sleeve, 0.5], ['glove', c.glove, 0.3], ['accent', c.accent, 0.1], ['stripe', 0xe9eeea, 0]]) { const rgb = lin(hex), top = Math.max(...rgb); look[t] = { rgb: rgb.map((v) => v * (1 - dim * top)), edge: 1 - 0.6 * top }; }
  const { sleeve: S, glove: G } = look;
  G.rgb = apart(apart(G.rgb, RUBBER, 16, true), TIMBER, 20, lighter(G.rgb, TIMBER));
  const up = lighter(S.rgb, G.rgb); // der Ärmel weicht immer vom Handschuh weg
  S.rgb = apart(apart(S.rgb, TIMBER, 20, up), G.rgb, 32, up);
  return look;
}

let skinMat = null; // eigene Kopie, damit three nicht bei jedem Netz zwischen zwei Shadern des geteilten Materials umrechnet
const material = () => (skinMat ??= Object.assign(toyMaterial().clone(), { onBeforeCompile: toyMaterial().onBeforeCompile }));

function createArm(side, look) {
  const right = side > 0, shapes = [0, 1, 2, 3, 4, 5].map((i) => closed(i, R0, right)), S = buildArm([...shapes.slice(0, 4), shapes[right ? 4 : 5]], right ? 7 : 1234);
  const root = new THREE.Group(), bones = Array.from({ length: 18 }, () => new THREE.Bone()), [hand, cuff, fore] = bones;
  const flip = (q) => { if (!right) { q.y = -q.y; q.z = -q.z; } return q; }; // spiegeln an x
  root.name = right ? 'armRight' : 'armLeft';
  hand.add(cuff, fore);
  for (const o of [cuff, fore]) o.position.copy(WRIST).setX(WRIST.x * side);
  const open = OPEN.map((a) => local(a).map(flip)), shut = shapes.map((a) => local(a).map(flip)); // shut[5] = Daumen längs am Schaft
  [...FINGERS, THUMB].forEach((F, i) => F.L.forEach((_, j) => {
    const o = bones[3 + i * 3 + j];
    (j ? bones[2 + i * 3 + j] : hand).add(o);
    if (j) o.position.z = -F.L[j - 1]; else o.position.copy(F.p).setX(F.p.x * side);
    o.quaternion.copy(shut[i === 4 && !right ? 5 : i][j]);
  }));

  const g = new THREE.BufferGeometry(), n = S.tone.length, col = new THREE.Float32BufferAttribute(new Float32Array(n * 3), 3);
  if (!right) { for (const a of [S.pos, S.nor]) for (let i = 0; i < a.length; i += 3) a[i] = -a[i]; S.idx.reverse(); } // Reihenfolge umdrehen, damit die Vorderseite vorn bleibt
  for (const [k, a, s] of [['position', S.pos, 3], ['normal', S.nor, 3], ['aSurf', S.surf, 3], ['skinWeight', S.bw, 4]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
  g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(S.bi, 4));
  g.setAttribute('color', col); g.setIndex(S.idx);

  const mesh = new THREE.SkinnedMesh(g, material());
  mesh.name = 'arm'; mesh.frustumCulled = false;
  mesh.add(hand); root.add(mesh);
  mesh.bind(new THREE.Skeleton(bones));

  let k1 = 1, lay = right ? 0 : 1, auto = !right;
  const v = V(0, 0, 0), t = Q();
  // Wie weit zeigt die Griffachse vom Auge weg? Steht der Arm nicht frei im Raum, zählt der Griffpunkt, an dem er hängt.
  const lean = () => { const q = (root.position.lengthSq() ? root : root.parent ?? root).quaternion; if (auto) lay = clamp((-2 * (q.y * q.z + q.w * q.x) - 0.35) / 0.4, 0, 1); };
  const arm = {
    root, mesh, bones,
    // Richtung Handgelenk -> Ellenbogen im Handraum, jedes Bild
    reach(d) { fore.quaternion.setFromUnitVectors(BACK, v.copy(d).normalize()); cuff.quaternion.identity().slerp(fore.quaternion, 0.5); lean(); },
    // 0 offene Hand, 1 Faust um den Griff
    curl(k) {
      k1 = k;
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) {
        t.copy(shut[i][j]); if (i === 4) t.slerp(shut[5][j], lay);
        bones[3 + i * 3 + j].quaternion.slerpQuaternions(open[i][j], t, k);
      }
    },
    // Finger auf den Gegenstand einstellen, passiert beim Anhängen von selbst
    fit({ r = R0, trigger = right, along } = {}) {
      hand.position.x = (r - R0) * side;
      shut.forEach((s, i) => local(closed(i, r, trigger)).forEach((q, j) => s[j].copy(flip(q))));
      auto = !right && along === undefined; lay = along ? 1 : 0; lean();
      arm.curl(k1);
    },
    paint(look) {
      for (let i = 0; i < n; i++) {
        const { rgb, edge } = look[S.tone[i]], k = S.k[i] > 1 ? 1 + (S.k[i] - 1) * edge : S.k[i];
        col.setXYZ(i, Math.min(1.6, rgb[0] * k), Math.min(1.6, rgb[1] * k), Math.min(1.6, rgb[2] * k));
      }
      col.needsUpdate = true;
    },
  };
  root.addEventListener('added', () => arm.fit(root.parent.userData.grip));
  arm.paint(look);
  arm.reach(right ? V(0.35, -0.5, 1) : V(0.1, -0.35, 1));
  return arm;
}

export function createArms({ sleeve = PAL.orange, glove = PAL.dark, accent = PAL.yellow } = {}) {
  const colors = { sleeve, glove, accent }, look = tones(colors), right = createArm(1, look), left = createArm(-1, look);
  return { right, left, setColors(c) { const look = tones(Object.assign(colors, c)); right.paint(look); left.paint(look); } };
}
