// Gemeinsame Lichtfarben (linear) für das vorberechnete und das Echtzeit-Licht.
// Eine Karte kann mit map.light = { sun, zenith, horizon, sea } eigene Farben mitbringen.
export const LIGHT = {
  sun: [2.18, 1.80, 1.28],
  zenith: [0.27, 0.52, 0.86],
  horizon: [0.86, 0.82, 0.76],
  sea: [0.10, 0.30, 0.34],
  max: 1.9,
  // Der sichtbare Himmel von unten nach oben: Dunst, helles Blau, Blau, tiefes Blau
  haze: [0.95, 0.93, 0.89],
  mid: [0.47, 0.74, 0.95],
  high: [0.14, 0.47, 0.84],
  deep: [0.035, 0.27, 0.66],
};

// Eigene Farben einer Karte. Was sie beim sichtbaren Himmel weglässt, leiten wir aus horizon und zenith ab.
export function lightOf(map) {
  const own = map.light ?? {}, L = { ...LIGHT, ...own, max: LIGHT.max };
  if (own.horizon || own.zenith) {
    const mix = (t) => L.horizon.map((v, i) => v + (L.zenith[i] - v) * t);
    L.haze = own.haze ?? L.horizon;
    L.mid = own.mid ?? mix(0.55);
    L.high = own.high ?? L.zenith.map((v, i) => v * [0.62, 0.82, 0.92][i]);
    L.deep = own.deep ?? L.zenith.map((v, i) => v * [0.33, 0.64, 0.77][i]);
  }
  return L;
}

export function sky(L, x, y, z, out) {
  if (y < 0) { out[0] = L.sea[0]; out[1] = L.sea[1]; out[2] = L.sea[2]; return out; }
  const t = Math.sqrt(y);
  for (let k = 0; k < 3; k++) out[k] = L.horizon[k] + (L.zenith[k] - L.horizon[k]) * t;
  return out;
}
