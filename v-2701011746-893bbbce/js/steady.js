// Jeder Browser rechnet sin, cos, tan, atan, atan2 und hypot in der letzten Stelle ein bisschen anders, auch Chrome anders als Node, wo Licht und Wegenetze der Karten
// gebacken werden. Beim Kartenbau kippt das Gleichstände: Eine Fläche fängt dann an einer anderen Ecke an, und das gebackene Licht (Firefox: ganz weg), das Wegenetz
// der Bots und die Prüfsumme der Strecke im Duell passen nicht mehr. Hier stehen die sechs so, wie Node sie rechnet (fdlibm), nur aus Grundrechenarten, und die sind
// überall gleich. Als Erstes einbinden, auch in Arbeitern, die Karten bauen. In Node ändert sich nichts.
const S = [-1.66666666666666324348e-01, 8.33333333332248946124e-03, -1.98412698298579493134e-04, 2.75573137070700676789e-06, -2.50507602534068634195e-08, 1.58969099521155010221e-10];
const C = [4.16666666666666019037e-02, -1.38888888888741095749e-03, 2.48015872894767294178e-05, -2.75573143513906633035e-07, 2.08757232129817482790e-09, -1.13596475577881948265e-11];
const P1 = 1.57079632673412561417, P1T = 6.07710050650619224932e-11, P2 = 6.07710050630396597660e-11, P2T = 2.02226624879595063154e-21, P3 = 2.02226624871116645580e-21, P3T = 8.47842766036889956997e-32;
const HI = [4.63647609000806093515e-01, 7.85398163397448278999e-01, 9.82793723247329054082e-01, 1.57079632679489655800e+00], LO = [2.26987774529616870924e-17, 3.06161699786838301793e-17, 1.39033110312309984516e-17, 6.12323399573676603587e-17];
const T = [3.33333333333329318027e-01, -1.99999999998764832476e-01, 1.42857142725034663711e-01, -1.11111104054623557880e-01, 9.09088713343650656196e-02, -7.69187620504482999495e-02, 6.66107313738753120669e-02, -5.83357013379057348645e-02, 4.97687799461593236017e-02, -3.65315727442169155270e-02, 1.62858201153657823623e-02];
const N = [3.33333333333334091986e-01, 1.33333333333201242699e-01, 5.39682539762260521377e-02, 2.18694882948595424599e-02, 8.86323982359930005737e-03, 3.59207910759131235356e-03, 1.45620945432529025516e-03, 5.88041240820264096874e-04, 2.46463134818469906812e-04, 7.81794442939557092300e-05, 7.14072491382608190305e-05, -1.85586374855275456654e-05, 2.59073051863633712884e-05];
const F64 = new Float64Array(1), U32 = new Uint32Array(F64.buffer), top = (x) => { F64[0] = x; return U32[1] & 0x7fffffff; }; // Vorzeichen weg, obere Hälfte der Zahl
const sinK = (x, y) => { const z = x * x, v = z * x, r = S[1] + z * (S[2] + z * (S[3] + z * (S[4] + z * S[5]))); return y === 0 ? x + v * (S[0] + z * r) : x - ((z * (0.5 * y - v * r) - y) - v * S[0]); };
const cosK = (x, y) => {
  const ix = top(x), z = x * x, r = z * (C[0] + z * (C[1] + z * (C[2] + z * (C[3] + z * (C[4] + z * C[5])))));
  if (ix < 0x3fd33333) return 1 - (0.5 * z - (z * r - x * y));
  U32[1] = ix - 0x00200000; U32[0] = 0;
  const q = ix > 0x3fe90000 ? 0.28125 : F64[0];
  return (1 - q) - ((0.5 * z - q) - (z * r - x * y));
};
const short = (x) => { F64[0] = x; U32[0] = 0; return F64[0]; };
function tanK(x, y, odd) {
  const big = top(x) >= 0x3fe59428, sign = x < 0 ? -1 : 1;
  if (big) { x = (HI[1] - x * sign) + (LO[1] - y * sign); y = 0; }
  const z = x * x, w = z * z, s = z * x, p = N[1] + w * (N[3] + w * (N[5] + w * (N[7] + w * (N[9] + w * N[11])))), v = z * (N[2] + w * (N[4] + w * (N[6] + w * (N[8] + w * (N[10] + w * N[12])))));
  const r = y + z * (s * (p + v) + y) + N[0] * s, u = x + r, one = odd ? -1 : 1;
  if (big) return sign * (one - 2 * (x - (u * u / (u + one) - r)));
  if (!odd) return u;
  const c = short(u), q = -1 / u, t = short(q);
  return t + q * ((1 + t * c) + t * (r - (c - x)));
}
let a = 0, b = 0; // Rest nach dem Abziehen der Viertelkreise, in zwei Teilen
function quarter(x) {
  const ix = top(x);
  if (ix <= 0x3fe921fb) { a = x; b = 0; return 0; }
  const t = Math.abs(x), n = Math.floor(t * 0.636619772367581382433 + 0.5), e = ix >> 20;
  let r = t - n * P1, w = n * P1T, q;
  a = r - w;
  if (e - (top(a) >> 20) > 16) {
    q = r; w = n * P2; r = q - w; w = n * P2T - ((q - r) - w); a = r - w;
    if (e - (top(a) >> 20) > 49) { q = r; w = n * P3; r = q - w; w = n * P3T - ((q - r) - w); a = r - w; }
  }
  b = (r - a) - w;
  if (x < 0) { a = -a; b = -b; return -n; }
  return n;
}
const FAR = 8e5, native = { sin: Math.sin, cos: Math.cos, tan: Math.tan, atan2: Math.atan2, hypot: Math.hypot }; // so weit reicht das Abziehen, dahinter zählt die letzte Stelle nicht mehr
export function sin(x) { x = +x; if (!(Math.abs(x) < FAR)) return native.sin(x); if (top(x) < 0x3e400000) return x; const n = quarter(x) & 3; return n === 0 ? sinK(a, b) : n === 1 ? cosK(a, b) : n === 2 ? -sinK(a, b) : -cosK(a, b); }
export function cos(x) { x = +x; if (!(Math.abs(x) < FAR)) return native.cos(x); if (top(x) < 0x3e400000) return 1; const n = quarter(x) & 3; return n === 0 ? cosK(a, b) : n === 1 ? -sinK(a, b) : n === 2 ? -cosK(a, b) : sinK(a, b); }
export function tan(x) { x = +x; if (!(Math.abs(x) < FAR) || top(x) < 0x3e300000) return native.tan(x); const n = quarter(x) & 1; return tanK(a, b, n === 1); }
export function atan(x) {
  x = +x;
  if (!(x >= 0)) return x < 0 ? -atan(-x) : x;
  const ix = top(x);
  if (ix >= 0x44100000) return HI[3] + LO[3];
  let k = -1;
  if (ix < 0x3fdc0000) { if (ix < 0x3e400000) return x; } else if (ix < 0x3fe60000) { k = 0; x = (2 * x - 1) / (2 + x); } else if (ix < 0x3ff30000) { k = 1; x = (x - 1) / (x + 1); } else if (ix < 0x40038000) { k = 2; x = (x - 1.5) / (1 + 1.5 * x); } else { k = 3; x = -1 / x; }
  const z = x * x, w = z * z, s = z * (T[0] + w * (T[2] + w * (T[4] + w * (T[6] + w * (T[8] + w * T[10]))))) + w * (T[1] + w * (T[3] + w * (T[5] + w * (T[7] + w * T[9]))));
  return k < 0 ? x - x * s : HI[k] - ((x * s - LO[k]) - x);
}
export function atan2(y, x) {
  if (!(Number.isFinite(x) && Number.isFinite(y)) || x === 0 || y === 0) return native.atan2(y, x); // Achsen und Unendlich sind überall gleich
  const k = (top(y) >> 20) - (top(x) >> 20), LOW = 1.2246467991473531772e-16;
  if (k > 60) return y < 0 ? -(HI[3] + 0.5 * LOW) : HI[3] + 0.5 * LOW;
  const z = x < 0 && k < -60 ? 0 : atan(Math.abs(y / x));
  return x > 0 ? (y < 0 ? -z : z) : y < 0 ? (z - LOW) - Math.PI : Math.PI - (z - LOW);
}
export function hypot(x, y, z) {
  const n = arguments.length;
  if (n !== 2 && n !== 3) return native.hypot(...arguments);
  x = Math.abs(x); y = Math.abs(y); z = n === 3 ? Math.abs(z) : 0;
  const m = Math.max(x, y, z);
  if (!(m > 0 && m < Infinity)) return native.hypot(x, y, z);
  x /= m; y /= m; x *= x; y *= y;
  const s = x + y;
  if (n === 2) return Math.sqrt(s) * m;
  z /= m;
  return Math.sqrt(s + (z * z - ((s - x) - y))) * m; // was beim Addieren verloren ging, kommt beim dritten Wert wieder dazu
}
export const off = () => { for (let i = 1; i < 400; i++) { const u = i * 0.0373, v = 7.1 - i * 0.031; if (Math.sin(u) !== sin(u) || Math.cos(u) !== cos(u) || Math.tan(u) !== tan(u) || Math.atan(v) !== atan(v) || Math.atan2(u, v) !== atan2(u, v) || Math.hypot(u, v) !== hypot(u, v) || Math.hypot(u, v, i) !== hypot(u, v, i)) return true; } return false; };
if (off()) Object.assign(Math, { sin, cos, tan, atan, atan2, hypot });
