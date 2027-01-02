// Zielhilfe, nur für den Controller: Liegt ein Gegner am Fadenkreuz, dreht der Stick langsamer, und der Blick geht ein Stück mit ihm mit.
// Sie springt nie auf ein Ziel, schießt nie selbst und tut nichts, solange beide Sticks ruhig sind.
import { clamp, wrap } from './math.js';

const FAR = 70, NEAR = 1, SLOW = 0.5, PULL = 0.5, MOST = 3.5; // m, m, Anteile bei voller Stärke, rad/s: schneller zieht sie nie

// step(dt, { x, y, z, yaw, pitch, list, sees, look, move, k }) -> { slow, yaw, pitch }. x, y, z = Auge, list = [{ id, x, y, z (Mitte), r, h (halbe Breite und Höhe) }], look und move = Ausschlag 0 bis 1
export function createAssist() {
  let last = null;
  const none = { slow: 1, yaw: 0, pitch: 0 };
  return { get target() { return last?.id ?? null; }, step(dt, o) {
    if (!(o.k > 0) || !(dt > 0)) { last = null; return none; }
    const near = [];
    for (const t of o.list) {
      const dx = t.x - o.x, dy = t.y - o.y, dz = t.z - o.z, flat = Math.hypot(dx, dz), d = Math.hypot(flat, dy);
      if (d < NEAR || d > FAR) continue;
      const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(dy, flat);
      const q = Math.hypot(wrap(yaw - o.yaw) * Math.cos(o.pitch) / (Math.atan(t.r / d) + 0.03), (pitch - o.pitch) / (Math.atan(t.h / d) + 0.03));
      if (q < 1) near.push({ t, yaw, pitch, q: q - (t.id === last?.id ? 0.15 : 0) }); // beim alten Ziel bleiben, wenn zwei fast gleich gut liegen
    }
    near.sort((a, b) => a.q - b.q);
    const hit = near.find(({ t }) => o.sees(o.x, o.y, o.z, t.x, t.y, t.z) || o.sees(o.x, o.y, o.z, t.x, t.y + t.h * 0.75, t.z)), was = last;
    last = hit ? { id: hit.t.id, yaw: hit.yaw, pitch: hit.pitch } : null;
    if (!hit) return none;
    const w = clamp((1 - hit.q) / 0.4, 0, 1) * clamp(o.k, 0, 1), slow = 1 - SLOW * w * (1 - 0.5 * o.look); // voll ausgeschlagen willst du weg, da klebt sie weniger
    if (was?.id !== hit.t.id || (o.look < 0.02 && o.move < 0.2)) return { slow, yaw: 0, pitch: 0 };
    const top = MOST * dt, go = (d, k) => clamp(d * PULL * w * k, -top, top);
    return { slow, yaw: go(wrap(hit.yaw - was.yaw), 1), pitch: go(hit.pitch - was.pitch, 0.7) };
  } };
}
