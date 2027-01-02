// Lampen der Karte strahlen nachts die Figuren an. Das Licht der Karte ist vorberechnet und kennt keine Figuren,
// also rechnet jede Figur die Lampen in ihrer Nähe selbst aus: gleiche Formel wie in tools/bake.mjs. Ohne three und ohne DOM.
const lin = (c) => { c /= 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; };
const MOST = 1.6, EVERY = 0.11; // hellstes Licht, Abstand zwischen zwei Prüfungen in Sekunden

export function createLamps() {
  let list = [], world = null;
  return {
    get on() { return list.length > 0; },
    // k = wie dunkel die Karte ist, 0 bis 1. Am Tag bleibt die Liste leer und kostet nichts.
    set(w, map, k) {
      world = w;
      list = k > 0.05 && w?.ray ? (map?.lamps ?? []).map((l) => {
        const col = l.col ?? 0xffd49a, p = (l.power ?? 5) * k, reach = l.reach ?? 13;
        return { x: l.x, y: l.y, z: l.z, reach, spot: l.spot, r: lin((col >> 16) & 255) * p, g: lin((col >> 8) & 255) * p, b: lin(col & 255) * p };
      }) : [];
    },
    // Licht an einer Stelle: out = [r, g, b, Richtung x, y, z]
    at(x, y, z, out = [0, 0, 0, 0, 1, 0]) {
      let r = 0, g = 0, b = 0, ux = 0, uy = 0, uz = 0;
      for (const l of list) {
        const dx = l.x - x, dy = l.y - y, dz = l.z - z, q = dx * dx + dy * dy + dz * dz;
        if (q > l.reach * l.reach || q < 1e-4) continue;
        const d = Math.sqrt(q);
        if (d > 0.4 && world.ray(x, y, z, dx / d, dy / d, dz / d, d - 0.2).brush) continue;
        // spot = Strahler nach unten: Kosinus der Winkel, bis zu denen er voll und fast nicht mehr scheint
        const e = l.spot ? Math.min(1, Math.max(0, (dy / d - l.spot[1]) / (l.spot[0] - l.spot[1]))) : 1, cone = l.spot ? 0.08 + 0.92 * e * e * (3 - 2 * e) : 1;
        const k = cone * (1 - q / (l.reach * l.reach)) / (q + 1.2), w = k * (l.r + l.g + l.b) / d;
        r += l.r * k; g += l.g * k; b += l.b * k; ux += dx * w; uy += dy * w; uz += dz * w;
      }
      const top = Math.max(r, g, b), m = top > MOST ? MOST / top : 1, n = Math.hypot(ux, uy, uz);
      out[0] = r * m; out[1] = g * m; out[2] = b * m;
      out[3] = n > 0 ? ux / n : 0; out[4] = n > 0 ? uy / n : 1; out[5] = n > 0 ? uz / n : 0;
      return out;
    },
    // Wie at, aber für eine Figur (c = ihr Merkzettel): nur ab und zu neu geprüft und weich nachgezogen, damit nichts springt
    follow(c, x, y, z, dt) {
      let L = c.lamp;
      if (!L) { L = c.lamp = { now: this.at(x, y, z), want: [0, 0, 0, 0, 1, 0], wait: Math.random() * EVERY, x, y, z }; for (let i = 0; i < 6; i++) L.want[i] = L.now[i]; return L.now; }
      const jump = Math.abs(x - L.x) + Math.abs(y - L.y) + Math.abs(z - L.z) > 3; // neu eingestiegen
      L.x = x; L.y = y; L.z = z;
      if ((L.wait -= dt) <= 0 || jump) { L.wait = EVERY; this.at(x, y, z, L.want); }
      const k = jump ? 1 : 1 - Math.exp(-dt * 14);
      for (let i = 0; i < 6; i++) L.now[i] += (L.want[i] - L.now[i]) * k;
      return L.now;
    },
  };
}
