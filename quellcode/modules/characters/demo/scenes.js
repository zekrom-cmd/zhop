// Kurze Abläufe für Bilder und Tests: echte Physik aus js/move.js mit vorgegebenen Tasten.
import { World, makeBrush } from '../../../js/world.js';
import { M, newState, step } from '../../../js/move.js';
import * as Hit from '../../../js/hit.js';

export function box(x0, y0, z0, x1, y1, z1, p) {
  const v = [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]];
  return makeBrush(v, [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]], { col: 0xc3bfb4, ...p });
}
const floor = box(-400, -1, -400, 400, 0, 400);
const wallL = box(-2.4, 0, -300, -2, 9, 300, { col: 0x2467a8 }), wallR = box(2, 0, -300, 2.4, 9, 300, { col: 0xe04a2f });
const block = box(-3, 0, -40, 3, 2.3, -7.4, { col: 0x23a19a });
const beam = box(-3, 12, -40, 3, 13, -30, { col: 0xf4a81d });
const thin = box(-1.4, 0, -2.12, 1.4, 2.2, -2, { col: 0xf4a81d }), half = box(0, 0, -1.02, 2, 2.2, -0.9, { col: 0xf4a81d }); // 12 cm wie die offenen Container

// Surf-Rampe, 52 Grad, First bei x: links davon liegt die Schräge rechts von dir
const ramp = (x) => makeBrush([[x - 11, -0.08, -300], [x + 11, -0.08, -300], [x, 14, -300], [x - 11, -0.08, 300], [x + 11, -0.08, 300], [x, 14, 300]], [[0, 2, 1], [3, 4, 5], [0, 3, 5, 2], [2, 5, 4, 1], [0, 1, 4, 3]], { col: 0xe04a2f });
const rampR = ramp(4.31), rampL = ramp(-4.31);

// Bahn von x = -w bis w mit dem Umriss side von der Seite gesehen: vier Ecken [z, y]
export const track = (w, ...side) => makeBrush([-w, w].flatMap((x) => side.map(([z, y]) => [x, y, z])), [[3, 2, 1, 0], [4, 5, 6, 7], ...[0, 1, 2, 3].map((i) => [i, (i + 1) % 4, (i + 1) % 4 + 4, i + 4])], { col: 0xe0bd7c });
// Hang durch den Ursprung, steigt nach vorn (Grad)
export const slope = (deg, w) => { const y = 90 * Math.tan(deg * Math.PI / 180); return track(w, [90, -y], [-90, y], [-90, -y - 9], [90, -y - 9]); };
const hill = slope(30, 0.8), dam = track(0.8, [-3, 0], [-5.08, 1.2], [-7.6, 1.2], [-9.68, 0]); // 30 Grad rauf, oben eben, wieder runter

const none = { f: 0, r: 0, yaw: 0, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false };
// keys(t, s) -> Tasten. from = ab dann wird gefilmt, len = Dauer eines Durchlaufs
export const SCENES = {
  idle: { solids: [floor], from: 1, len: 3, keys: () => ({}) },
  look: { solids: [floor], from: 0.2, len: 3.4, keys: (t) => ({ yaw: Math.sin(t * 1.9) * 2.4, pitch: Math.sin(t * 1.3) * 0.9 }) },
  up: { solids: [floor], from: 1, len: 1, keys: () => ({ pitch: 1.2 }) },
  down: { solids: [floor], from: 1, len: 1, keys: () => ({ pitch: -1.2 }) },
  run: { solids: [floor], from: 1, len: 0.36, keys: () => ({ f: 1 }) },
  runR: { solids: [floor], from: 1, len: 0.36, keys: () => ({ r: 1 }) },
  runL: { solids: [floor], from: 1, len: 0.36, keys: () => ({ r: -1 }) },
  runFR: { solids: [floor], from: 1, len: 0.36, keys: () => ({ f: 1, r: 1 }) },
  runB: { solids: [floor], from: 1, len: 0.36, keys: () => ({ f: -1 }) },
  sieger: { solids: [floor], from: 1.2, len: 1.5, cheer: 1, keys: (t) => ({ jump: t < 2.0, slide: t > 2.05 && (t * 5.5) % 1 < 0.5 }) },
  zweiter: { solids: [floor], from: 1.6, len: 1.2, cheer: 2, keys: () => ({}) },
  dritter: { solids: [floor], from: 1.6, len: 2.4, cheer: 3, keys: () => ({}) },
  climb: { solids: [floor, block], from: 0.62, len: 0.7, keys: (t) => ({ f: 1, jump: t > 0.62 }) },
  walk: { solids: [floor], from: 1, len: 0.8, keys: () => ({ f: 0.3 }) },
  hop: { solids: [floor], from: 1.2, len: 1.5, keys: (t) => ({ f: 1, jump: true, yaw: Math.sin(t * 1.5) * 0.5 }) },
  jump: { solids: [floor], from: 0.5, len: 0.8, keys: (t) => ({ jumpTap: Math.abs(t - 0.5) < 0.004 }) },
  fall: { solids: [floor], from: 0.2, len: 1.1, start: [0, 16, 0], keys: () => ({ f: 1 }) },
  slide: { solids: [floor], from: 0.75, len: 1.1, keys: (t) => ({ f: 1, slide: t > 0.8 && t < 1.65 }) },
  slideR: { solids: [floor], from: 0.75, len: 1.1, keys: (t) => ({ r: 1, slide: t > 0.8 && t < 1.65 }) },
  slideB: { solids: [floor], from: 0.75, len: 1.1, keys: (t) => ({ f: -1, slide: t > 0.8 && t < 1.65 }) },
  crouch: { solids: [floor], from: 1, len: 1, keys: () => ({ f: 1, slide: true }) },
  duck: { solids: [floor], from: 1, len: 1, keys: () => ({ slide: true }) },
  tuck: { solids: [floor], from: 1.0, len: 0.8, keys: (t) => ({ f: 1, jumpTap: Math.abs(t - 1) < 0.004, slide: t > 1.05 }) },
  wallL: { solids: [floor, wallL], from: 0.45, len: 1.5, start: [-1.1, 0, 0], keys: (t) => ({ f: 1, r: -0.35, yaw: 0.1, jumpTap: Math.abs(t - 0.45) < 0.004 }) },
  wallR: { solids: [floor, wallR], from: 0.45, len: 1.5, start: [1.1, 0, 0], keys: (t) => ({ f: 1, r: 0.35, yaw: -0.1, jumpTap: Math.abs(t - 0.45) < 0.004 }) },
  wallBack: { solids: [floor, wallL], from: 0.45, len: 1.5, start: [-1.1, 0, 0], keys: (t) => { const w = 0.1 + Math.max(0, Math.min(Math.PI - 0.3, (t - 0.65) * 7)); return { f: Math.cos(w), r: -0.35 * Math.cos(w) + Math.sin(w), yaw: w, jumpTap: Math.abs(t - 0.45) < 0.004 }; } }, // schaut beim Wallrun nach hinten
  walljump: { solids: [floor, wallL, wallR], from: 0.45, len: 1.6, start: [-1.1, 0, 0], keys: (t, s) => ({ f: 1, r: -0.35, yaw: 0.1, jumpTap: Math.abs(t - 0.45) < 0.004 || Math.abs(t - 0.95) < 0.004 }) },
  surfR: { solids: [rampR], from: 0.45, len: 1.2, start: [-0.03, 9.03, 0], vel: [0, 0, -15], keys: () => ({ r: 1, yaw: 0.17 }) },
  surfL: { solids: [rampL], from: 0.45, len: 1.2, start: [0.03, 9.03, 0], vel: [0, 0, -15], keys: () => ({ r: -1, yaw: -0.17 }) },
  surfLow: { solids: [rampR], from: 0.45, len: 1.2, start: [-0.03, 9.03, 0], vel: [0, 0, -15], keys: () => ({ r: 1, yaw: 0.17, slide: true }) },
  surfAim: { solids: [rampR], from: 0.45, len: 1.2, start: [-0.03, 9.03, 0], vel: [0, 0, -15], keys: (t) => { const w = 0.17 + Math.max(0, t - 0.4) * 5.2; return { f: -Math.sin(w), r: Math.cos(w), yaw: w }; } }, // dreht sich beim Surfen einmal um
  wand: { solids: [floor, thin], from: 0.1, len: 2.4, keys: (t) => ({ f: t < 1 ? 1 : 0, yaw: t < 0.9 ? 0 : Math.sin((t - 0.9) * 4.2) * 1.2 }) }, // rennt gegen eine dünne Wand und schaut sich dort um
  kante: { solids: [floor, half], from: 0.3, len: 2, start: [-0.9, 0, -0.35], keys: (t) => ({ r: Math.cos(t * 4) * 0.5 }) }, // geht an einer Türkante hin und her
  hook: { solids: [floor, beam], from: 0.3, len: 1.5, keys: (t) => ({ f: 1, yaw: 0, pitch: 0.36, hook: t > 0.35 && t < 1.5, hookTap: Math.abs(t - 0.4) < 0.004 }) },
  hookSide: { solids: [floor, beam], from: 0.3, len: 1.5, start: [0, 0, 0], keys: (t) => ({ f: 1, yaw: t < 0.42 ? 0 : -Math.min(1.1, (t - 0.42) * 4), pitch: t < 0.42 ? 0.36 : 0, hook: t > 0.35 && t < 1.5, hookTap: Math.abs(t - 0.4) < 0.004 }) },
  hill: { solids: [hill], from: 1, len: 2.4, start: [0, 0.3, 0], keys: (t) => ({ yaw: Math.min(Math.PI, Math.max(0, t - 2) * 6) }) }, // steht am Hang, schaut bergauf und dann bergab
  hillRun: { solids: [hill], from: 1, len: 1.6, start: [0, 0.3, 0], keys: (t) => ({ f: 1, yaw: t < 1.6 ? 0 : Math.PI }) }, // bergauf, kehrt um, bergab
  hillSlide: { solids: [hill], from: 0.75, len: 1.1, start: [0, 0.3, 0], keys: (t) => ({ f: 1, yaw: Math.PI, slide: t > 0.8 && t < 1.65 }) },
  damRun: { solids: [floor, dam], from: 0.25, len: 1, keys: () => ({ f: 1 }) }, // läuft über einen Damm
  damSlide: { solids: [floor, dam], from: 0.25, len: 1, keys: (t) => ({ f: 1, slide: t > 0.2 }) }, // rutscht darüber
  damFoot: { solids: [floor, dam], from: 0.5, len: 3, start: [0, 0.18, -2.9], keys: (t) => ({ yaw: Math.max(0, t - 0.5) * 2.1 }) }, // steht am Fuß und schaut sich um
  damTop: { solids: [floor, dam], from: 0.5, len: 3, start: [0, 1.21, -5], keys: (t) => ({ yaw: Math.max(0, t - 0.5) * 2.1 }) }, // steht auf der Kante oben
};

let nr = 0;
export class Actor {
  constructor(name, { skin = 0, slot = 0, ads = 0, pitch, yaw = 0, id } = {}) {
    const S = this.S = SCENES[name], p = S.start ?? [0, 0, 0];
    this.world = S.world ??= new World(S.solids);
    this.t = 0; this.acc = 0; this.o = { pitch, yaw };
    const s = newState(...p); s.ground = p[1] === 0; if (S.vel) [s.vx, s.vy, s.vz] = S.vel;
    this.f = { id: id ?? 'a' + nr++, name: 'Test', kind: 'bot', skin, slot, ads, s, cheer: S.cheer, yaw: 0, pitch: 0, hp: 100, alive: true, protect: 0, view: { x: p[0], y: p[1], z: p[2], h: 1.8, eye: 1.62, vx: 0, vy: 0, vz: 0 } };
  }
  update(dt) {
    this.acc += dt;
    while (this.acc >= M.tick) {
      this.acc -= M.tick;
      const k = { ...none, ...this.S.keys(this.t, this.f.s) };
      if (this.o.pitch !== undefined) k.pitch = this.o.pitch;
      step(this.f.s, k, M.tick, this.world, (w, v) => this.on?.(w, v)); Hit.settle?.(this.f.s, M.tick, this.world);
      this.f.yaw = k.yaw; this.f.pitch = k.pitch; this.t += M.tick;
    }
    const s = this.f.s, v = this.f.view, a = this.acc;
    v.x = s.x + s.vx * a; v.y = s.y + (s.ground ? s.vy * a : 0); v.z = s.z + s.vz * a; v.vx = s.vx; v.vy = s.vy; v.vz = s.vz; v.h = s.h;
  }
}
