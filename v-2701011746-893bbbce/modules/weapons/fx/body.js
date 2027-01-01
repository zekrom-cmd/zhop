// Treffer an Figuren und Kills. Kein Blut: Es fliegen Lacksplitter. Beim Kill zerfällt die Figur selbst in ihre Teile (modules/characters),
// von hier kommt nur, was knallt: Blitz, Ring, Funken und ein paar Splitter in ihren Farben. Besondere Kills erkennt man an der Form.
import { THREE, lin, clamp } from '../../../js/lib.js';
import { common } from './guns.js';

const TAU = Math.PI * 2;
const WHITE = [1, 1, 1], HOT = lin(0xfffbe6), GOLD = lin(0xffc62e), FIRE = lin(0xff8a1e), RED = lin(0xe01c0a), ICE = lin(0x5fb0ff);

// Farben einer Figur, Hauptfarbe zuerst. glow: dieselben, so hell es geht. Ein Ring in Dunkelblau wäre keiner
function palette(list) {
  const flat = list.map(lin);
  return { flat, glow: flat.map((c) => { const m = Math.max(...c, 1e-3); return c.map((v) => v / m); }) };
}
const PLAIN = palette([0xf0742a, 0xffc62e, 0x1e3f66]); // wenn niemand sie verrät

export function createBodyFx({ scene, P, world, rand }) {
  const { lights: L, shots } = common(scene);
  const eye = new THREE.Vector3(), W = new THREE.Vector3(), U = new THREE.Vector3(), V = new THREE.Vector3(), N = new THREE.Vector3(), D = new THREE.Vector3(), back = new THREE.Vector3();
  const chip = { grav: 15, drag: 1.2, size: 0, end: 0, life: 0, spin: 0, rot: 0, floor: -1e9, sy: 0.75, sz: 0.28, r: 0, g: 0, b: 0 };
  const paints = new WeakMap(), last = new Map(); // letzter Treffer je Figur: Ort, Zeit und wann sie starb
  let lens = 1;                                   // Zielfernrohr holt heran, dann muss alles kleiner sein

  const colorsOf = (id) => { const list = fx.colors?.(id); if (!list) return PLAIN; let c = paints.get(list); if (!c) paints.set(list, c = palette(list)); return c; };
  const note = (id) => { let h = last.get(id); if (!h) last.set(id, h = { x: 0, y: 0, z: 0, t: -9, dead: -9 }); return h; };

  // Schussrichtung: vom letzten Schuss des Angreifers zum Treffer, bei Explosionen von unten
  function aim(from, slot, x, y, z) {
    const o = slot === 3 ? null : shots.get(from);
    if (o) W.set(x - o.x, y - o.y, z - o.z).normalize(); else W.set(0, 1, 0);
    basis();
  }
  function basis() {
    U.set(W.z, 0, -W.x); if (U.lengthSq() < 1e-4) U.set(1, 0, 0); U.normalize(); V.crossVectors(W, U);
  }
  // Splitter: dir 1 = mit der Kugel hinten raus, -1 = zurück zum Schützen
  function confetti(x, y, z, n, dir, v0, v1, wide, size, colors) {
    for (let i = 0; i < n; i++) {
      const a = rand(TAU), q = Math.sqrt(Math.random()) * wide, c = Math.cos(a) * q, s = Math.sin(a) * q, v = rand(v0, v1), k = colors[i % colors.length];
      chip.vx = (W.x * dir + U.x * c + V.x * s) * v; chip.vy = (W.y * dir + U.y * c + V.y * s) * v + 1.6; chip.vz = (W.z * dir + U.z * c + V.z * s) * v;
      chip.x = x + chip.vx * 0.025; chip.y = y + chip.vy * 0.025; chip.z = z + chip.vz * 0.025; // startet schon aufgefächert und nicht vor dem Stern
      chip.size = rand(0.7, 1.3) * size; chip.life = rand(0.35, 0.65); chip.spin = rand(9, 22); chip.rot = rand(TAU); chip.r = k[0]; chip.g = k[1]; chip.b = k[2];
      P.chip(chip);
    }
  }
  // Funken rundum, push zieht sie in Schussrichtung, up nach oben. Die Luft bremst sie: Sie schießen heraus und bleiben fast stehen
  function sparks(n, x, y, z, v0, v1, push, up, life, colors) {
    for (let i = 0; i < n; i++) {
      const u = rand(-1, 1), a = rand(TAU), q = Math.sqrt(1 - u * u);
      D.set(Math.cos(a) * q + W.x * push, u + W.y * push + up, Math.sin(a) * q + W.z * push).normalize();
      L.star(x, y, z, D.x, D.y, D.z, rand(v0, v1), 7, 9, 0.05, 0.022, life * rand(0.7, 1.2), colors[i % colors.length]);
    }
  }
  // Volltreffer mit der Rakete: Das Opfer steigt als kleines Feuerwerk auf. n Kometen platzen über der Explosion, high Meter hoch
  function firework(x, y, z, n, high, f, colors) {
    const drag = 3.2, grav = 9, turn = rand(TAU);
    for (let i = 0; i < n; i++) {
      const a = turn + (i + rand(-0.3, 0.3)) / n * TAU, lean = rand(0.15, 0.6), t = rand(0.26, 0.44), e = (1 - Math.exp(-drag * t)) / drag, v = high * rand(0.8, 1.15) / e, c = colors[i % colors.length];
      const dx = Math.cos(a) * Math.sin(lean), dy = Math.cos(lean), dz = Math.sin(a) * Math.sin(lean), px = x + dx * v * e, py = y + dy * v * e - grav / drag * (t - e), pz = z + dz * v * e;
      L.star(x, y, z, dx, dy, dz, v, drag, grav, 0.1, 0.07 * f, t, c);
      L.burst(px, py, pz, 1.1 * f, 9, 0.3, 0.1, c, WHITE, 0.35, Math.random(), 0, t);
      for (let k = 0; k < 9; k++) {
        const u = 1 - (k + 0.5) / 4.5, b = k * 2.4 + a, q = Math.sqrt(1 - u * u); // gleichmäßig auf der Kugel verteilt
        L.star(px, py, pz, Math.cos(b) * q, u, Math.sin(b) * q, rand(11, 15) * f, 6, 6, 0.08, 0.05 * f, rand(0.42, 0.66), k % 3 ? c : HOT, t);
      }
    }
  }

  const fx = {
    colors: null, // (id) => [0xRRGGBB, …]: Farben der Figur, Hauptfarbe zuerst. Pro Skin immer dieselbe Liste
    // own = mein Treffer, me = ich bin getroffen: dann nichts vor die Kamera spritzen
    hit(ev, own, me) {
      const h = note(ev.to); h.x = ev.x; h.y = ev.y; h.z = ev.z; h.t = L.now;
      if (me || h.dead === L.now) return; // im Nachspiel kommt der Kill vor seinem Treffer
      N.set(eye.x - ev.x, eye.y - ev.y, eye.z - ev.z);
      const dist = N.length() || 1, far = dist * lens, k = far > 60 ? 0.4 : own ? 1 : 0.6, C = colorsOf(ev.to).flat;
      const g = Math.min(3, 1 + far / 18) * clamp(0.4 + far / 7, 0.5, 1); // weit weg größer, auf Armlänge kleiner
      const pace = clamp(far / 5, 0.4, 1), wide = 2.2 - 1.2 * pace;       // aus der Nähe fliegt alles langsamer und breiter zurück, sonst klebt es einem im Gesicht
      aim(ev.from, ev.slot, ev.x, ev.y, ev.z);
      // Der Stern sitzt vor der Figur, vom Zuschauer aus gesehen. Der Treffer liegt auf ihrer Kapsel, von der Seite (Kill der Runde) hinge er sonst neben ihr in der Luft
      N.multiplyScalar(Math.min(0.25, dist * 0.3) / dist); if (!own) N.addScaledVector(W, 0.18);
      const x = ev.x + N.x, y = ev.y + N.y, z = ev.z + N.z, c = 0.09 * Math.min(g, 2);
      // Ein Bild lang ein voller Stern, dann öffnet er sich: Im Dauerfeuer soll man sehen, worauf man schießt
      if (ev.head) {
        L.burst(x, y, z, 0.42 * g, 8, 0.24, 0.07, GOLD, WHITE, 0.35); L.ring(x, y, z, 0.12 * g, 0.36 * g, 0.25, 0.1, GOLD, WHITE);
        if (far < 20) confetti(x, y, z, Math.round(3 * k), -1, 2 * pace, 5.5 * pace, 1.3 * wide, c, C);
        confetti(ev.x, ev.y, ev.z, Math.round(4 * k), 1, 3, 8, 0.8, c, C);
      } else {
        const n = Math.min(12, 4 + ev.dmg / 10) * k;
        L.burst(x, y, z, 0.27 * g, 7, 0.32, 0.055, FIRE, HOT, 0.45);
        if (far < 20) confetti(x, y, z, Math.round(n * 0.6), -1, 2 * pace, 5.5 * pace, 1.5 * wide, c, C); // weit weg stünden sie nur vor dem Stern
        confetti(ev.x + W.x * 0.4, ev.y + W.y * 0.4, ev.z + W.z * 0.4, Math.round(n * 0.6), 1, 3, 8, 0.8, c, C);
      }
    },
    // fighter = der Getroffene. Zerfallen lässt ihn das Figuren-Modul
    kill(ev, fighter, own) {
      if (ev.slot < 0) return; // ertrunken, da knallt nichts
      const h = note(ev.to), at = L.now - h.t < 0.05 ? h : null, low = (fighter?.view?.h ?? 1.8) < 1.4, big = own || ev.replay, { flat, glow } = colorsOf(ev.to);
      let x = ev.x, y = ev.y + (low ? 0.55 : 1.05), z = ev.z;
      h.dead = L.now;
      aim(ev.from, ev.slot, x, y, z); N.set(eye.x - x, eye.y - y, eye.z - z);
      const far = N.length(), see = far * lens, H = far < 45 ? world()?.ray(x, y, z, 0, -1, 0, 30) : null;
      chip.floor = H?.brush ? y - H.t : -1e9; N.normalize();
      if (!own && Math.hypot(ev.x - eye.x, ev.y + 1.4 - eye.y, ev.z - eye.z) < 1.1) {
        // Ich selbst: Die Kamera fährt gleich vom Täter weg nach hinten. Kein Blitz ins Auge, nur Splitter, und die fliegen zu ihm hin statt mit ihr mit
        const o = shots.get(ev.from);
        if (o) W.set(x - o.x, 0, z - o.z).normalize(); else W.copy(back);
        basis(); x -= W.x * 0.7; z -= W.z * 0.7;
        confetti(x, y, z, 14, -1, 3, 9, 0.9, 0.08, flat);
        return;
      }
      // f: Größe im Bild. Fremde Kills kleiner, direkt vor der Nase kleiner, weit weg größer
      const f = (big ? 1 : 0.7) * clamp(see / 3.4, 0.55, 1) * clamp(see / 26, 1, 3.2), tag = (t) => ev.tags?.includes(t);
      if (far < 45) { confetti(x, y, z, big ? 5 : 3, 1, 3, 8, 0.9, 0.12, flat); if (big) confetti(x, y, z, 4, -1, 2, 5, 1.6, 0.1, flat); }

      if (tag('direct')) { firework(x, y, z, big ? 5 : 3, clamp(see * 0.42, 2.4, 5.5), clamp(see / 14, 0.8, 2.2), glow); L.ring(x, y, z, 0.6 * f, 2.2 * f, 0.2, 0.26, glow[0], WHITE); return; }
      const near = Math.min(0.6, far * 0.2);                        // vor die Figur, sonst steckt der Stern in ihr
      if (ev.head) { if (at) { x = at.x; y = at.y; z = at.z; } else y = ev.y + (low ? 0.84 : 1.62); } else if (ev.slot === 4 && at) { x = at.x; y = at.y; z = at.z; }
      x += N.x * near; y += N.y * near; z += N.z * near;
      if (ev.slot === 4) {                                          // Rohrzange: dicker Stern wie im Comic
        const R = (tag('back') ? 1.15 : 0.95) * f;
        L.burst(x, y, z, R, 11, 0.6, 0.18, RED, WHITE, 0.3, Math.random(), 0.075);
        sparks(big ? 9 : 4, x, y, z, 9, 18, 0.6, 0.3, 0.35, [GOLD, glow[0]]);
        return;
      }
      if (ev.head) {                                                // Kopftreffer: heller und spitzer, alles spritzt nach oben
        L.burst(x, y, z, 1.3 * f, 12, 0.2, 0.1, GOLD, WHITE, 0.5); L.burst(x, y, z, 1.7 * f, 4, 0.06, 0.09, HOT, WHITE, 0, 0);
        L.ring(x, y, z, 0.6 * f, 1.25 * f, 0.16, 0.18, GOLD, WHITE, 1, 0.02); sparks(big ? 14 : 6, x, y, z, 10, 24, 0.4, 1.1, 0.4, [HOT, GOLD, glow[0]]);
      } else {
        L.burst(x, y, z, 1.1 * f, 9, 0.3, 0.075, FIRE, HOT, 0.35);
        L.ring(x, y, z, 0.7 * f, 1.45 * f, 0.2, 0.2, glow[0], WHITE, 1, 0.02); sparks(big ? 14 : 6, x, y, z, 9, 22, 0.6, 0.2, 0.34, [GOLD, glow[0], HOT, glow[1 % glow.length]]);
      }
      if (tag('far') && ev.slot === 2) {                            // Fernschuss: Glanzlicht und zweiter Ring, damit man ihn drüben auch sieht
        L.burst(x, y, z, 2.4 * f, 4, 0.07, 0.16, ICE, WHITE, 0, 0); L.ring(x, y, z, 0.8 * f, 2.2 * f, 0.14, 0.3, ICE, WHITE, 1, 0.07);
        sparks(big ? 10 : 4, x, y, z, 12, 22, 4, 0, 0.4, [WHITE, ICE]);
      }
    },
    update(dt, camera) {
      if (!camera) return;
      const e = camera.matrixWorld.elements;
      eye.copy(camera.position); back.set(e[8], 0, e[10]).normalize(); lens = Math.tan(camera.fov * Math.PI / 360) / 0.733;
    },
  };
  return fx;
}
