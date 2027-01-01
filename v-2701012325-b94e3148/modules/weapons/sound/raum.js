// In welchem Raum steckt das Ohr, und wie hallt es dort? Nur Zahlen, kein Web Audio, damit es sich in Node prüfen lässt.
// Kästen aus map.echo gehen vor, mit genau ihren Werten. Sonst tasten Strahlen die Umgebung ab: in acht Richtungen auf Ohrhöhe und knapp unter dem Dach
// bis zur Wand, und von unterwegs senkrecht hoch. So zählt nur ein Dach, das auch ringsum da ist, und nur eine Wand, die bis zu ihm reicht.
// Unter einem Steg, einem Kranbalken, einem Vordach oder neben ein paar Kisten hallt es also nicht.
import { clamp } from '../../../js/math.js';

export const SIZES = [0.6, 1.2, 2.2]; // Nachhallzeit in s: Container, Gang, Halle. Diese drei liegen auf jeder Karte bereit
export const KEYS = SIZES.map((t) => `#raum:${t}`); // so heißt die Impulsantwort dazu in worker.js. Kästen hängen ihre Maße an
const N = 8, DX = Float64Array.from({ length: N }, (_, i) => Math.cos((i + 0.5) * 2 * Math.PI / N)), DZ = DX.map((_, i) => Math.sin((i + 0.5) * 2 * Math.PI / N)); // schräg zu den Achsen, sonst zielt einer genau in den Ausgang
const ROUND = 0.12, REACH = 28, HIGH = 18, NEAR = 3.5, FAR = 14, EDGE = 0.4; // Sekunden je Runde, Wand bis (m), Dach bis (m), so weit weg wird das Dach geprüft, offene Seite zählt als (m), so weit reicht ein Kasten, wenn man schon drin ist
const SOFT = { metal: 0.12, stone: 0.09, wood: 0.2, sand: 0.45 }; // was ein Stoff bei jedem Aufprall schluckt. Schnee ist sand
const smooth = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const solid = (H) => !!H.brush && !H.brush.clip && !H.brush.air; // unsichtbare Grenzen und Hakenziele sind keine Wände

// map.echo -> Räume, der kleinste zuerst. Was kaputt ist, fällt weg
export function readEcho(map) {
  const l = [];
  for (const e of Array.isArray(map?.echo) ? map.echo : []) {
    const a = e?.min, b = e?.max;
    if (!Array.isArray(a) || !Array.isArray(b) || ![0, 1, 2].every((k) => Number.isFinite(a[k]) && Number.isFinite(b[k]))) continue;
    const min = [0, 1, 2].map((k) => Math.min(a[k], b[k])), max = [0, 1, 2].map((k) => Math.max(a[k], b[k])), size = max.map((v, k) => Math.max(0.5, v - min[k]));
    l.push({ min, max, size, vol: size[0] * size[1] * size[2], ...values(e.t60, e.wet) });
  }
  l.sort((p, q) => p.vol - q.vol);
  for (const r of l) r.key = `#raum:${r.t60}:${l.findLast((q) => q.t60 === r.t60).size.map((v) => +v.toFixed(1)).join('x')}`; // gleiche Nachhallzeit, gleicher Klang: Ein Gang um die Ecke besteht aus mehreren Kästen
  return l;
}
// Ein Raum mit festen Werten, für sound.echo()
export const fixed = (t60, wet) => { const v = values(t60, wet); return { ...v, k: v.wet > 0 ? 1 : 0, key: `#raum:${v.t60}`, box: null }; };
const values = (t60, wet) => ({ t60: Number.isFinite(t60) && t60 > 0 ? Math.round(clamp(t60, 0.2, 6) * 100) / 100 : 1.2, wet: Number.isFinite(wet) ? clamp(wet, 0, 0.8) : 0.4 });
const within = (r, x, y, z, m) => x >= r.min[0] - m && x <= r.max[0] + m && y >= r.min[1] - m && y <= r.max[1] + m && z >= r.min[2] - m && z <= r.max[2] + m;
export function boxAt(list, x, y, z) { for (const r of list) if (within(r, x, y, z, 0)) return r; return null; }

// step(dt, x, y, z) jedes Bild mit dem Ort des Ohrs. now: { t60, wet, k, key, box }, k = wie geschlossen (0 draußen, 1 drin), key = Name der Impulsantwort, box = der Kasten aus map.echo oder null
export function createRoom() {
  const now = { t60: 0, wet: 0, k: 0, key: '', box: null }, field = () => new Float64Array(N);
  const wall = field().fill(Infinity), rim = field().fill(Infinity), roof = field().fill(Infinity), cover = field(), near = field(), eats = field(); // je Richtung: Wand auf Ohrhöhe und unter dem Dach (m), Dach über dem Ohr (m), wie viel davon da ist (0..1), so weit weg geprüft (m), was die Stoffe schlucken
  let W = null, list = [], X = 0, Y = 0, Z = 0, up = Infinity, down = 1.6, top = 0, turn = 0, due = 0, on = false, size = 1, since = 0, held = 0, FX = 1e9, FY = 0, FZ = 0; // FX, FY, FZ: Hier hat es zuletzt umgeschaltet

  const eat = (b) => SOFT[b?.foot] ?? SOFT.stone, high = (x, z) => { const H = W.ray(x, Y, z, 0, 1, 0, HIGH); return solid(H) ? H.t : Infinity; };
  const flat = (y, i) => { const H = W.ray(X, y, Z, DX[i], 0, DZ[i], REACH); return solid(H) ? H.t : Infinity; }, roofed = (d, i) => high(X + DX[i] * d * 0.9, Z + DZ[i] * d * 0.9);
  function probe(i) {
    if (i === N) { up = high(X, Z); const H = W.ray(X, Y, Z, 0, -1, 0, HIGH); down = solid(H) ? H.t : 4; return; }
    const d = flat(Y, i), e = eat(W.hit.brush), n = near[i] = Math.min(d * 0.9, NEAR), a = high(X + DX[i] * n, Z + DZ[i] * n), q = eat(W.hit.brush), b = d < Infinity && d * 0.9 > NEAR ? roofed(d, i) : a;
    cover[i] = (a < Infinity ? 0.5 : 0) + (b < Infinity ? 0.5 : 0); roof[i] = Math.min(a, b); eats[i] = (e + q) / 2;
    wall[i] = b < Infinity ? d : Infinity; // Ist direkt davor Himmel, gehört die Wand nicht zum Raum
    rim[i] = Infinity;
    if (top > 0) { const g = flat(Y + top, i); if (g < Infinity && roofed(g, i) < Infinity) rim[i] = g; }
  }
  // Aus den Strahlen: wie geschlossen, und welche Nachhallzeit hätte ein Quader dieser Größe (Sabine)? Eine Kiste direkt neben dem Ohr zählt beim Dach wenig.
  // pairs = Wände, die sich gegenüberstehen. Die hat auch ein kurzer Durchgang, ein Vordach vor einer Hauswand hat sie nicht
  function judge() {
    let c = up < Infinity ? 3 : 0, all = 3, low = 0, tall = 0, pairs = 0, h = c ? up : 0, roofs = c ? 1 : 0, a = 0, w = 1e9, l = 0;
    for (let i = 0; i < N; i++) { const q = Math.min(near[i], 2.2); all += q; c += q * cover[i]; if (roof[i] < Infinity) { h += roof[i]; roofs++; } if (wall[i] < Infinity) { low++; a += eats[i]; } if (rim[i] < Infinity) tall++; }
    for (let i = 0; i < N / 2; i++) if (rim[i] < Infinity && rim[i + N / 2] < Infinity) pairs++;
    top = roofs ? Math.min(up * 0.9, 0.8 * h / roofs) : 0;
    const k = smooth(0.45, 0.78, c / all) * smooth(0.3, 0.6, (Math.min(tall, (low + tall) / 2) / N + pairs / (N / 2)) / 2);
    if (k > 0 && low) {
      for (let i = 0; i < N / 2; i++) { const s = Math.min(wall[i], FAR) + Math.min(wall[i + N / 2], FAR); if (s < w) { w = s; l = Math.min(wall[(i + 2) % N], FAR) + Math.min(wall[(i + 2 + N / 2) % N], FAR); } }
      h = h / roofs + down;
      R.free = 2 * w * l * h / (w * l + w * h + l * h); // mittlere freie Weglänge 4 V / S
      R.guess = clamp(0.04 * R.free * low / a, 0.35, 2.6);
    }
    return k;
  }
  const R = {
    now, free: 0, guess: 0, indoor: false,
    get list() { return list; },
    get able() { return !!W; }, // eine Attrappe ohne Körper hat auch keine Räume
    // Neue Karte. indoor: Wo man einsteigt, ist fast überall schon drinnen. Dann ist die Schleife der Karte der Klang dieses Raums und keine Außenwelt
    set({ world = null, map = null } = {}) {
      const S = Array.isArray(map?.spawns) ? map.spawns : [], reset = () => { now.box = null; now.k = 0; on = false; X = 1e9; };
      W = world?.nodes ? world : null; list = readEcho(map);
      let n = 0, all = 0;
      for (const s of S) if (Number.isFinite(s?.x + s?.y + s?.z)) { reset(); all++; if (R.step(0, s.x, s.y + 1.62, s.z).k > 0.5) n++; }
      R.indoor = all > 0 && n / all > 0.7; reset();
    },
    step(dt, x, y, z) {
      let far = Math.hypot(x - X, y - Y, z - Z) > 5, box = boxAt(list, x, y, z); // Einstieg oder Kamerawechsel: gleich rundum schauen
      X = x; Y = y; Z = z;
      if (now.box && !(box && box.vol < now.box.vol) && within(now.box, x, y, z, EDGE)) box = now.box;
      if (now.box && !box) far = true; // im Kasten hat niemand geschaut
      now.box = box;
      if (box) { now.t60 = box.t60; now.wet = box.wet; now.key = box.key; now.k = box.wet > 0 ? 1 : 0; on = now.k > 0; return now; }
      if (!W) { now.k = 0; return now; }
      if (far) { probe(N); top = 0; for (let i = 0; i < N; i++) probe(i); judge(); for (let i = 0; i < N; i++) probe(i); due = 0; } else { due = Math.min(3, due + dt * (N + 1) / ROUND); while (due >= 1) { due--; probe(turn); turn = (turn + 1) % (N + 1); } }
      // Umschalten geht erst wieder einen halben Meter weiter oder nach 0,3 s, sonst flattert es bei jedem, der auf einer Schwelle steht
      const k = judge(), other = on ? k < 0.1 : k >= 0.25;
      held = other ? held + dt : 0;
      if (other && (far || held > 0.3 || Math.hypot(x - FX, y - FY, z - FZ) > 0.5)) { on = !on; FX = x; FY = y; FZ = z; held = 0; far = true; }
      if (!on) { now.k = 0; return now; }
      // Der Klang wechselt nur, wenn ein anderer eine Weile lang deutlich besser passt
      const off = (i) => Math.abs(Math.log(R.guess / SIZES[i]));
      let best = 0; for (let i = 1; i < SIZES.length; i++) if (off(i) < off(best)) best = i;
      if (far) { size = best; since = 0; } else if (best !== size && off(best) < off(size) - 0.2) { since += dt; if (since > 0.25) { size = best; since = 0; } } else since = 0;
      now.k = Math.max(k, 0.1); now.t60 = SIZES[size]; now.key = KEYS[size]; now.wet = 0.45 - 0.13 * clamp((R.free - 2) / 7, 0, 1); // kleine Räume antworten lauter
      return now;
    },
  };
  return R;
}
