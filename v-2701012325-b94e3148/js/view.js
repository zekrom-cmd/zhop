// Kameragefühl: Augenhöhe, Federn beim Landen, Neigung an der Wand, Sichtfeld nach Tempo, Wackeln.
import { M, speedOf } from './move.js';
import { clamp, damp } from './math.js';

// Wie weit ist das Bild zwischen den letzten beiden Ticks (0..1)? Das steckt in der geglätteten Position p, am genauesten auf der Achse mit dem längsten Weg.
function between(s, q, p) {
  if (!q) return 1;
  let k = 'y';
  for (const c of ['x', 'z']) if (Math.abs(s[c] - q[c]) > Math.abs(s[k] - q[k])) k = c;
  const d = s[k] - q[k];
  return Math.abs(d) > 1e-5 ? clamp((p[k] - q[k]) / d, 0, 1) : 1;
}

export function createView(stage) {
  const { camera } = stage;
  const v = { eye: M.eye, roll: 0, dip: 0, dipV: 0, wide: 0, zoom: 1, trauma: 0, t: 0, step: 0, tilt: 0 };

  v.reset = () => { v.eye = M.eye; v.roll = v.dip = v.dipV = v.wide = v.trauma = v.tilt = 0; v.zoom = 1; };
  v.land = (impact) => { if (impact > 3) v.dipV -= clamp((impact - 2) * 0.12, 0.2, 2.4); };
  v.jump = () => { v.dipV += 0.35; };
  v.shake = (k) => { v.trauma = Math.min(1, v.trauma + k); };

  // yaw und pitch kommen direkt von der Maus, damit sich nichts verzögert
  v.update = (dt, me, yaw, pitch, { fov = 105, zoom = 1, kick = null, shake = 1 } = {}) => {
    const s = me.s, p = me.view, speed = speedOf(s);
    v.t += dt;
    v.eye = damp(v.eye, (s.h < M.tall ? M.eyeLow : M.eye) * (me.twist?.size ?? 1) - (s.sag ?? 0), 17, dt); // auf Schrägen steht der Körper tiefer als die Box (settle in hit.js), sonst schaut man über den eigenen Kopf hinweg
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
      const h = Math.min(0.008, left);
      v.dipV += (-v.dip * 210 - v.dipV * 22) * h;
      v.dip = clamp(v.dip + v.dipV * h, -0.22, 0.06);
    }
    const side = s.vx * Math.cos(yaw) - s.vz * Math.sin(yaw);
    let roll = -clamp(side / 24, -1, 1) * 0.032;
    if (s.run) roll = -s.run.side * 0.2;
    else if (s.surf > M.surfMin) roll = (s.surfX * Math.cos(yaw) - s.surfZ * Math.sin(yaw)) / (Math.hypot(s.surfX, s.surfZ) || 1) * -0.1; // in die Schräge legen
    else if (s.sliding) roll += 0.045;
    v.roll = damp(v.roll, roll, s.run ? 11 : 9, dt);
    v.wide = damp(v.wide, clamp((speed - 10.5) / 17, 0, 1) * 15, 5, dt);
    v.zoom = zoom;
    v.trauma = Math.max(0, v.trauma - dt * 1.7);
    const q = v.trauma * v.trauma * shake, n = (a) => Math.sin(v.t * a) * 0.6 + Math.sin(v.t * a * 1.73 + a) * 0.4;

    // Die Position ist zwischen zwei Ticks überblendet. Der Ausgleich für Stufen muss es genauso sein, sonst zuckt das Bild um die ganze Stufe.
    const was = s.stepWas ?? s.stepOff;
    p.eye = v.eye + v.dip - was - (s.stepOff - was) * between(s, me.prev, p); // von hier startet auch der Schuss
    // Die Bildmitte ist immer die Schussrichtung: Landung und Wackeln kippen und schieben das Bild (höchstens 5 cm), drehen es aber nie vom Ziel weg
    const wob = q * 0.05 * n(31);
    camera.position.set(p.x + Math.cos(yaw) * wob, p.y + p.eye + q * 0.05 * n(37), p.z - Math.sin(yaw) * wob);
    camera.rotation.set(clamp(pitch + (kick?.pitch ?? 0), -1.57, 1.57), yaw + (kick?.yaw ?? 0), v.roll + (kick?.roll ?? 0) + q * 0.09 * n(43));
    stage.setFov(fov + v.wide * Math.max(0, 1 - (1 - zoom) * 1.6), zoom);
  };
  return v;
}
