// Movement. Reine Physik ohne Grafik, damit sie sich auch außerhalb des Browsers testen lässt.
// Einheiten: Meter und Sekunden. Vorwärts ist bei yaw = 0 die Richtung -z.
//
// Leitidee: Tempo gehört dir. Boden, Ecken, Kanten und Wände nehmen es dir nur, wenn du voll
// dagegen läufst, und selbst dann gibt dir ein schneller Walljump alles zurück.

import { SKIN } from './world.js';
import { len2, len3 } from './math.js';

export const M = {
  tick: 1 / 128,
  r: 0.4, tall: 1.8, low: 1.0, eye: 1.62, eyeLow: 0.86,
  // Boden
  run: 9.6, accel: 12, friction: 6.5, stop: 3.4, crouch: 4.8,
  step: 0.55, walk: 0.7,
  // Sprung
  gravity: 25, jump: 8.7, coyote: 0.1, buffer: 0.13,
  // B-Hop: Leertaste so nah an der Landung ist perfekt
  perfect: 0.07, grace: 0.1, hopBonus: 0.8, hopCap: 24, spam: 0.14, flow: 0.3, flowCap: 12, // auch einfaches Weiterhüpfen macht langsam schneller
  // Luft
  airAccel: 1.15, airStop: 2.6, control: 115,
  strafeCap: 1.05, strafeAccel: 74, strafeKeep: 0.7, softCap: 21, hardCap: 40,
  // Slide
  // voller Schub nur, wenn die Taste frisch gedrückt ist (kurz vor der Landung), gehalten gibt es weniger
  slideMin: 5.2, slideBoost: 3.6, slideLazy: 0.45, slideFresh: 0.3, slideCap: 17.5, slideCd: 1.0, slideFriction: 0.5, slideDrag: 0.9,
  slideEnd: 3.8, slideTurn: 2.4,
  // Wand
  reach: 0.42, wallPush: 7.6, wallUp: 8.4, bump: 0.18, wallMin: 5.2, wallSpeed: 12, wallTime: 1.5,
  ledge: 1.25,
  // Wasser: Wer schnell ist und springt, flitscht wie ein Stein darüber. Dreimal von selbst, mit perfekten Sprüngen endlos.
  skimMin: 8, skimUp: 7.4, skimLoss: 1.5, skimPerfect: 0.4, skimMax: 3,
  // Surfen: Flächen, die zum Stehen zu steil sind (45 bis 72 Grad), tragen dich, solange du sie seitlich anlenkst.
  surfMin: 0.12, // erst nach so viel Kontakt zählt es
  // Haken
  hookLen: 36, hookPull: 36, hookSpeed: 23, hookMax: 2.4, hookCd: 3,
};

const NOOP = () => {};
const EDGE = 0.11; // so weit schiebt es dich höchstens an einer Kante vorbei, die du nur gestreift hast
const NEAR = 2.5;  // nähere Ziele nimmt der Haken nicht: Er löst bei 2 m aus und hätte nichts zu ziehen
const TOWARD = 0.42; // Blick mindestens 25 Grad zur Wand: Du willst hoch, nicht an ihr entlang

export function newState(x = 0, y = 0, z = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0, h: M.tall, time: 0,
    ground: false, gx: 0, gy: 1, gz: 0, brush: null,
    landT: -9, leftT: -9, airBefore: 0, impact: 0, fall: 0, hopped: false,
    tapT: -9, tap: false, tapClean: true, chain: 0,
    sliding: false, slideT: -9, slideHeld: false,
    wall: null, wallT: -9, wallCount: 0, lastWall: null, jumpWallT: -9,
    run: null, runEnd: -9, lastRun: null,
    bumpT: -9, bumpX: 0, bumpZ: 0, mantle: null, stepOff: 0, stepWas: 0, // Abstand der Kamera zur echten Höhe nach Stufen, jetzt und einen Tick vorher
    hook: null, hookReady: 0, speedMul: 1, noStick: 0, skims: 0, skimT: -9, slideTapT: -9,
    surf: 0, surfT: -9, surfOff: -9, padFree: -9, surfGone: -9, surfX: 0, surfY: 0, surfZ: 0, // Dauer, letzter Kontakt und Normale der Schräge
    groundY: undefined, // Höhe beim letzten Landen oder Abspringen
  };
}
// Der Browser merkt sich je Feld, ob dort ganze Zahlen oder Kommazahlen stehen. Taucht mitten im Spiel irgendwo die erste Kommazahl auf,
// wirft er den schnellen Code der ganzen Physik weg und fängt von vorn an. Dieses Muster sagt ihm gleich beim Laden: überall Kommazahlen.
// Exportiert, damit es am Leben bleibt, sonst vergisst er es wieder.
export const PATTERN = newState();
for (const k in PATTERN) if (typeof PATTERN[k] === 'number') PATTERN[k] = 0.5;
for (const k of ['duck', 'slip', 'sag']) PATTERN[k] = 0.5; // die drei hängt settle() in hit.js an, in dieser Reihenfolge

export const speedOf = (s) => len2(s.vx, s.vz);

// inp: { f, r: -1..1, yaw, pitch, jump, jumpTap, slide, hook, hookTap }
export function step(s, inp, dt, W, ev = NOOP) {
  s.time += dt;
  s.stepWas = s.stepOff;
  const sy = Math.sin(inp.yaw), cy = Math.cos(inp.yaw);
  let wx = -sy * inp.f + cy * inp.r, wz = -cy * inp.f - sy * inp.r;
  let wish = len2(wx, wz);
  if (wish > 1e-4) { wx /= wish; wz /= wish; wish = Math.min(1, wish); } else { wx = wz = wish = 0; }

  if (inp.jumpTap) {
    s.tapClean = s.time - s.tapT > M.spam;
    s.tapT = s.time;
    s.tap = true;
  }
  if (s.tap && s.time - s.tapT > M.buffer) s.tap = false;

  // Haltung
  if (inp.slide) s.h = M.low;
  else if (s.h < M.tall && !W.solid(s.x, s.y + 0.01, s.z, M.r, M.tall)) s.h = M.tall;
  if (W.solid(s.x, s.y, s.z, M.r, s.h)) W.unstick(s, M.r, s.h);

  // Boden suchen
  const was = s.ground;
  let on = false;
  if (s.time >= s.noStick) {
    const reach = was ? M.step : 0.03;
    let H = W.box(s.x, s.y, s.z, 0, -reach, 0, M.r, s.h);
    // Am Fuß einer steilen Schräge berührst du beides, und wer dagegenläuft, wird ein paar Millimeter hochgeschoben. Der Boden ist trotzdem noch da, sonst flackern Slide und Schritte.
    if (was && H.ny > 0 && H.ny < M.walk && H.t * reach < 0.01) {
      const nx = H.nx, nz = H.nz, k = H.ny / (nx * nx + nz * nz);
      H = W.box(s.x + nx * 0.03, s.y, s.z + nz * 0.03, 0, -reach, 0, M.r, s.h);
      const d = H.t * reach;
      if (H.ny >= M.walk && d < (s.vy < 1 ? 0.03 : 0.01)) { s.x += nx * k * d; s.z += nz * k * d; } else H.t = 1;
    }
    if (H.t < 1 && H.ny >= M.walk) {
      const away = s.vx * H.nx + s.vy * H.ny + s.vz * H.nz;
      // Wer schnell über eine Kante oder Rampe kommt, hebt ab. Beim normalen Laufen klebt man. Oben an einer Treppe (unsichtbare Schräge oder treppe: true) auch bei 45 Grad, Schanzen tragen dagegen schon im Lauf.
      if (away < ((s.brush?.clip || s.brush?.treppe) && was && s.vy > 2 && speedOf(s) < M.run * W.pace * 1.13 ? 11 : was && speedOf(s) < M.run * W.pace * 1.12 ? 4.6 : 1.4)) {
        on = true;
        s.gx = H.nx; s.gy = H.ny; s.gz = H.nz; s.brush = H.brush;
        s.y -= reach * H.t;
        if (was) s.stepOff -= reach * H.t; // Stufe runter: Der Körper steht sofort unten, die Kamera kommt weich nach
      }
    }
  }
  if (on && !was) {
    s.impact = Math.max(0, -s.vy, s.fall); // vy ist meist schon 0, weil der Aufprall einen Tick vorher war
    touchDown(s, s.gx, s.gy, s.gz);
    s.landT = s.time; s.padFree = -9;
    s.airBefore = s.time - s.leftT;
    s.hopped = false;
    s.wallCount = 0; s.lastWall = null; s.lastRun = null; s.mantle = null; s.skims = 0;
    ev('land', s.impact);
  } else if (!on && was) {
    s.leftT = s.time;
    s.sliding = false;
  }
  s.ground = on;
  if (on && s.time - s.landT > 0.22 && !s.sliding) s.chain = 0;

  // Slide
  const hs0 = speedOf(s);
  if (inp.slide && !s.slideHeld) s.slideTapT = s.time;
  if (on && inp.slide && !s.sliding && hs0 >= M.slideMin && (!s.slideHeld || s.time - s.landT < 0.05)) {
    s.sliding = true;
    let add = 0;
    if (s.time - s.slideT > M.slideCd) { add = Math.max(0, Math.min(M.slideBoost * (s.time - s.slideTapT < M.slideFresh ? 1 : M.slideLazy), M.slideCap - hs0)); s.slideT = s.time; }
    // Fallhöhe wird zu Tempo
    if (s.time - s.landT < 0.05 && s.impact > 9) add += Math.min(5, (s.impact - 9) * 0.45);
    const k = (hs0 + add) / hs0;
    s.vx *= k; s.vz *= k;
    ev('slide', add);
  }
  if (s.sliding && (!inp.slide || hs0 < M.slideEnd)) s.sliding = false;
  s.slideHeld = inp.slide;

  hookStep(s, inp, dt, W, ev);

  // Springen
  let jumped = false;
  const coyote = !on && !s.hopped && s.time - s.leftT <= M.coyote;
  if ((on || coyote) && (s.tap || (inp.jump && on))) {
    const hs = speedOf(s);
    const flown = s.airBefore > 0.25, perfect = s.tap && s.tapClean && flown && Math.abs(s.tapT - s.landT) <= M.perfect; // auch wenn die Kante schon hinter dir liegt
    let grade = 'jump';
    if (perfect) {
      grade = 'perfect';
      s.chain++;
      const add = M.hopBonus * Math.max(0, 1 - hs / M.hopCap);
      if (hs > 3) { s.vx *= (hs + add) / hs; s.vz *= (hs + add) / hs; }
    } else if (on && inp.f > 0 && hs > M.run * 0.9 && hs < M.flowCap && flown && s.time - s.landT < M.grace) {
      const add = Math.min(M.flow, (M.flowCap - hs) * 0.25);
      s.vx *= (hs + add) / hs; s.vz *= (hs + add) / hs;
    }
    if (!perfect && flown) s.chain = 0; // „am Stück“ heißt ohne Fehlversuch dazwischen. Treppen und steile Rampen rauf ist der Flug für einen perfekten Hop zu kurz, das reißt nicht ab
    s.vy = M.jump * W.leap + Math.max(0, on ? s.vy : 0) * 0.55; // Rampen geben Extrahöhe
    s.ground = false; s.hopped = true; s.tap = false; s.sliding = false;
    s.leftT = s.time; s.noStick = s.time + 0.05;
    jumped = true;
    ev(grade, s.chain);
  }

  // Wände in der Nähe
  if (!s.ground) {
    // Absprung von der Schräge, geht wie ein Walljump. Kurz nach dem Loslassen zählt er noch, solange es dich von ihr wegträgt:
    // Über den First hinaus würde er dich zurückwerfen, und kurz vor der Landung gehört die Leertaste dem B-Hop.
    const late = s.time - s.surfGone < 0.08 && s.surfGone > s.leftT && s.vx * s.surfX + s.vz * s.surfZ > 0 && !landingSoon(s, W);
    if (!jumped && s.tap && (s.surf > M.surfMin || late) && s.time - s.jumpWallT > 0.12) {
      const l = len2(s.surfX, s.surfZ);
      wallJump(s, { x: s.surfX / l, z: s.surfZ / l }, wx, wz, wish, W, ev);
      s.surfT = -9; s.surfOff = s.time;
    }
    if (s.tap || inp.f > 0 || s.run) findWall(s, W);
    const wall = s.time - s.wallT < 0.12 ? s.wall : null;
    // Kurz vor der Landung gehört die Leertaste dem B-Hop, außer du bist gerade gegen die Wand geflogen.
    if (!jumped && s.tap && wall && s.time - s.jumpWallT > 0.12 && (s.time - s.bumpT < M.bump || !landingSoon(s, W))) wallJump(s, wall, wx, wz, wish, W, ev);
    wallRun(s, inp, dt, W, wall, sy, cy, ev);
  } else s.run = null;

  // Geschwindigkeit
  if (s.ground) {
    if (s.sliding) {
      let v = speedOf(s);
      const down = (s.vx * s.gx + s.vz * s.gz) / (v || 1);
      const drag = down > 0.05 ? 0.12 : 1;
      const v2 = Math.max(0, v - (v * M.slideFriction + M.slideDrag) * drag * dt);
      if (v > 0) { s.vx *= v2 / v; s.vz *= v2 / v; }
      s.vx += s.gx * s.gy * M.gravity * W.pull * dt;
      s.vz += s.gz * s.gy * M.gravity * W.pull * dt;
      if (wish) turnTo(s, wx, wz, M.slideTurn * dt);
    } else {
      if (s.time - s.landT > M.grace || s.airBefore < 0.2) {
        const v = speedOf(s);
        if (v < 0.04) s.vx = s.vz = 0;
        else {
          const k = Math.max(0, v - Math.max(v, M.stop) * M.friction * dt) / v;
          s.vx *= k; s.vz *= k;
        }
      }
      accelerate(s, wx, wz, wish * W.pace * (s.h < M.tall ? M.crouch : M.run * s.speedMul), M.accel, dt);
    }
    s.vy = -(s.gx * s.vx + s.gz * s.vz) / s.gy;
    groundMove(s, dt, W, ev);
  } else {
    if (!s.run && wish) airMove(s, inp, wx, wz, wish, dt, W.pace);
    const g = s.run ? 0 : M.gravity * W.pull * (s.hook ? 0.45 : 1);
    s.vy -= g * dt / 2;
    s.fall = -s.vy;
    slide(s, dt, W, true, wx, wz, ev);
    s.vy -= g * dt / 2;
    if (s.y <= W.water && s.y > W.water - 0.4 && s.vy < 0 && (inp.jump || s.tap)) skim(s, W.water, ev);
    if (s.vy < -38) s.vy = -38;
    surfing(s, dt, ev);
    if (s.mantle) {
      if (s.y >= s.mantle.y - 0.02) topOut(s);
      else if (s.time > s.mantle.end) s.mantle = null;
    }
  }
  if (s.ground && s.surf) endSurf(s, ev);
  s.stepOff *= Math.exp(-16 * dt);
  return jumped;
}

// Surfen braucht keine eigene Physik: Schwerkraft zieht dich die Schräge runter und macht dich schneller,
// Lenken zur Schräge hält dich oben. Hier wird nur mitgezählt, damit Bild, Ton und Punkte davon wissen.
function surfing(s, dt, ev) {
  if (s.time - s.surfT > 0.06 || speedOf(s) < 4) { if (s.surf) endSurf(s, ev); return; }
  const before = s.surf;
  s.surf += dt;
  if (before < M.surfMin && s.surf >= M.surfMin) { s.lastRun = null; s.hopped = true; ev('surf', { x: s.surfX, y: s.surfY, z: s.surfZ }); }
}
function endSurf(s, ev) {
  const t = s.surf;
  s.surf = 0;
  if (t >= M.surfMin) { s.surfGone = s.time; ev('surfEnd', t); }
}

function accelerate(s, wx, wz, target, accel, dt, cap = target) {
  const add = cap - (s.vx * wx + s.vz * wz);
  if (add <= 0) return;
  const a = Math.min(add, accel * target * dt);
  s.vx += wx * a; s.vz += wz * a;
}

// Dreht die Flugrichtung, ohne das Tempo zu ändern
function turnTo(s, wx, wz, max) {
  const v = speedOf(s);
  if (v < 0.5) return;
  const a = Math.atan2(s.vx * wz - s.vz * wx, s.vx * wx + s.vz * wz);
  const t = Math.max(-max, Math.min(max, a)), c = Math.cos(t), n = Math.sin(t);
  const x = s.vx * c - s.vz * n;
  s.vz = s.vx * n + s.vz * c;
  s.vx = x;
}

function airMove(s, inp, wx, wz, wish, dt, pace) {
  const v = speedOf(s);
  // Beim Surfen hältst du die Taste zur Schräge. Direkt nach dem Absprung zählt das nicht, sonst wäre der Schwung sofort weg.
  if (s.time - s.surfOff < 0.35 && wx * s.surfX + wz * s.surfZ < 0) return;
  // Nach einer Platte mit Ziel (pad.t) lenken bis zur Landung nur A und D mit der Maus, W und S zählen nicht. Sonst bremst jeder, der einfach weiterläuft, seinen eigenen Flug.
  if (s.time < s.padFree && inp.f && !s.hook) { if (inp.r) airStrafe(s, Math.cos(inp.yaw) * Math.sign(inp.r), -Math.sin(inp.yaw) * Math.sign(inp.r), M.strafeCap, dt); return; }
  if (!inp.f && inp.r) { airStrafe(s, wx, wz, M.strafeCap, dt); return; }
  if (inp.f > 0 && inp.r && v > M.run * 0.6) {
    // W mit A oder D: Du lenkst mit der Maus und bekommst einen Teil vom Strafe-Tempo. Verlieren kannst du dabei nichts.
    const sy = Math.sin(inp.yaw), cy = Math.cos(inp.yaw), side = Math.sign(inp.r);
    const ahead = (s.vx * -sy + s.vz * -cy) / v, across = (s.vx * cy - s.vz * sy) / v * side;
    if (ahead > 0.1) {
      const a = Math.atan2(across, ahead); // Flugrichtung gegen den Blick, positiv = zur gedrückten Seite
      const rate = Math.min(9, 78 / v) * dt;
      if (a < 0) turnTo(s, -sy, -cy, rate); // Blick ist voraus: Flugbahn kommt nach
      else if (a > 0.8) turnTo(s, wx, wz, rate * 0.5);
      airStrafe(s, cy * side, -sy * side, M.strafeCap * 0.6, dt);
      const now = speedOf(s);
      if (now < v) { s.vx *= v / now; s.vz *= v / now; }
      return;
    }
  }
  const dot = v > 0.1 ? (s.vx * wx + s.vz * wz) / v : 1;
  // Kurz nach einem Walljump bremst Gegenlenken kaum, damit du dich in Ruhe umdrehen kannst.
  const stop = s.time - s.jumpWallT < 0.45 ? 0.35 : M.airStop;
  accelerate(s, wx, wz, M.run * pace * wish, dot < 0 ? stop : M.airAccel, dt);
  if (v > 0.5 && dot > 0) {
    // W: Die Flugbahn folgt dem Blick, Tempo bleibt gleich.
    const v2 = speedOf(s), k = M.control * dot * dot * dt * wish;
    const x = s.vx + wx * k, z = s.vz + wz * k, l = len2(x, z) || 1;
    s.vx = x / l * v2; s.vz = z / l * v2;
  }
}

// Nur A oder D: Tempo kommt nur, wenn du die Maus mitziehst.
function airStrafe(s, wx, wz, cap, dt) {
  const v = speedOf(s), soft = v < M.softCap ? 1 : Math.max(0, 1 - (v - M.softCap) / (M.hardCap - M.softCap));
  const add = cap - (s.vx * wx + s.vz * wz);
  if (add <= 0) return;
  const a = Math.min(add, M.strafeAccel * dt * soft);
  let px = wx * a, pz = wz * a;
  const along = v > 0.5 ? (px * s.vx + pz * s.vz) / v : 0;
  // Drehst du schneller, als die Flugbahn nachkommt, lenkt es weiter voll, bremst aber nur wenig.
  if (along < 0) { px -= s.vx / v * along * M.strafeKeep; pz -= s.vz / v * along * M.strafeKeep; }
  s.vx += px; s.vz += pz;
  const now = speedOf(s);
  if (soft < 1 && now > v) { const k = (v + (now - v) * soft) / now; s.vx *= k; s.vz *= k; }
}

function landingSoon(s, W) {
  if (s.vy > 0) return false;
  const H = W.box(s.x, s.y, s.z, 0, s.vy * 0.1 - 0.05, 0, M.r, s.h);
  return H.t < 1 && H.ny >= M.walk;
}

const DIRS = Array.from({ length: 8 }, (_, i) => ({ x: Math.cos(i * Math.PI / 4), z: Math.sin(i * Math.PI / 4) }));

function findWall(s, W) {
  if (!W.near(s.x, s.y + 0.1, s.z, M.r + M.reach, s.h - 0.1)) return; // meistens steht gar nichts in Reichweite
  let best = 1, nx = 0, nz = 0, b = null;
  for (const d of DIRS) {
    const H = W.box(s.x, s.y + 0.1, s.z, d.x * M.reach, 0, d.z * M.reach, M.r, s.h - 0.1);
    if (H.t < best && Math.abs(H.ny) < 0.3 && H.nx * d.x + H.nz * d.z < -0.5) { best = H.t; nx = H.nx; nz = H.nz; b = H.brush; }
  }
  if (!b) return;
  const l = len2(nx, nz);
  s.wall = { x: nx / l, z: nz / l, gap: best * M.reach, brush: b };
  s.wallT = s.time;
}

function sameWall(a, n, s) {
  return a && a.x * n.x + a.z * n.z > 0.9 && Math.abs((s.x - a.px) * n.x + (s.z - a.pz) * n.z) < 1.2;
}

function wallJump(s, n, wx, wz, wish, W, ev) {
  let vx = s.vx, vz = s.vz;
  if (s.time - s.bumpT < M.bump && !(s.run && len2(vx, vz) > len2(s.bumpX, s.bumpZ))) { vx = s.bumpX; vz = s.bumpZ; } // Tempo von vor dem Aufprall, außer du bist an der Wand schon schneller geworden
  const before = len2(vx, vz);
  const vn = vx * n.x + vz * n.z;
  vx -= vn * n.x; vz -= vn * n.z;
  const out = Math.max(M.wallPush, -vn * 0.9);
  vx += n.x * out; vz += n.z * out;
  if (wish && wx * n.x + wz * n.z > 0.2) { vx += wx * 1.4; vz += wz * 1.4; }
  const now = len2(vx, vz);
  if (now < before) { vx *= before / now; vz *= before / now; }
  // Ecke: auch von der zweiten Wand weg, sonst ist das Tempo gleich wieder fort
  const H = W.box(s.x, s.y + 0.1, s.z, vx * 0.03, 0, vz * 0.03, M.r, s.h - 0.1), q = vx * H.nx + vz * H.nz;
  if (H.t < 1 && q < 0 && Math.abs(H.ny) < 0.3 && H.nx * n.x + H.nz * n.z > -0.3) { vx -= 2 * q * H.nx; vz -= 2 * q * H.nz; }
  // Dieselbe Wand trägt immer weniger, zwei Wände kommst du endlos hoch.
  s.wallCount = sameWall(s.lastWall, n, s) ? s.wallCount + 1 : 0;
  const up = [1, 0.72, 0.4, 0.12, 0][Math.min(4, s.wallCount)];
  s.vx = vx; s.vz = vz;
  s.vy = Math.max(M.wallUp * W.leap * up + Math.max(0, s.vy) * 0.2, s.vy);
  s.lastWall = { x: n.x, z: n.z, px: s.x, pz: s.z };
  s.jumpWallT = s.time; s.padFree = -9; s.tap = false; s.hopped = true; s.wallT = -9; s.bumpT = -9;
  s.mantle = null;
  if (s.run) { s.runEnd = s.time; s.run = null; }
  ev('walljump', n);
}

function wallRun(s, inp, dt, W, wall, sy, cy, ev) {
  if (!s.run) {
    if (!wall || inp.f <= 0 || inp.slide || s.hook || s.mantle || s.time - s.leftT < 0.12 || s.time - s.jumpWallT < 0.22) return;
    if (s.wallT < s.time) return; // nur noch gemerkt: reicht für einen Walljump, aber nicht zum Laufen
    if (wall.gap > 0.16 || s.vy > 6.5 || s.vy < -15) return;
    if (sameWall(s.lastRun, wall, s) && s.time - s.runEnd < 1.2) return;
    const vn = s.vx * wall.x + s.vz * wall.z, tx = s.vx - vn * wall.x, tz = s.vz - vn * wall.z, v = len2(tx, tz);
    if (v < M.wallMin || (tx * -sy + tz * -cy) / v < 0.35) return;
    if (vn > v * 0.2 && (cy * inp.r - sy * inp.f) * wall.x - (sy * inp.r + cy * inp.f) * wall.z > 0) return; // wer wegfliegt und auch weg will, wird nicht festgehalten
    if (s.vy <= 0) {
      const H = W.box(s.x, s.y, s.z, 0, -0.9, 0, M.r, s.h);
      if (H.t < 1 && H.ny >= M.walk) return; // so knapp über dem Boden lohnt es nicht
    }
    if (climbs(s, W, wall, sy, cy, Math.max(0, s.vy) ** 2 / (2 * M.gravity * W.pull))) return;
    s.run = { x: wall.x, z: wall.z, t: s.time, side: Math.sign(cy * wall.x - sy * wall.z) || 1 };
    s.hopped = true;
    ev('wallrun', s.run.side);
  }
  const R = s.run;
  if (climbs(s, W, R, sy, cy, 0)) return endRun(s, R, ev);
  const H = W.box(s.x, s.y + 0.1, s.z, -R.x * 0.5, 0, -R.z * 0.5, M.r, s.h - 0.1);
  const age = s.time - R.t;
  if (H.t >= 1 || Math.abs(H.ny) > 0.3 || inp.f <= 0 || inp.slide || age > M.wallTime) return endRun(s, R, ev);
  const l = len2(H.nx, H.nz), nx = H.nx / l, nz = H.nz / l, turn = R.x * nx + R.z * nz;
  if (turn < 0.8) return endRun(s, R, ev); // Mast oder scharfe Ecke: Du fliegst geradeaus weiter, statt herumgerissen zu werden
  const hs = speedOf(s), vn = s.vx * nx + s.vz * nz;
  let tx = s.vx - vn * nx, tz = s.vz - vn * nz;
  const v = len2(tx, tz);
  if (v < 3.5) return endRun(s, R, ev);
  R.x = nx; R.z = nz;
  if (!age) bump(s, -vn);
  const kept = !age || turn < 0.9999 ? Math.max(v, graze(hs, -vn)) : v; // Anlegen und Knicke kosten nicht mehr als ein Streifer
  const v2 = Math.max(kept, Math.min(M.wallSpeed, kept + 15 * dt));
  tx *= v2 / v; tz *= v2 / v;
  s.vx = tx - R.x * 0.7; s.vz = tz - R.z * 0.7; // leicht an die Wand drücken
  if (s.vy > 0) s.vy -= M.gravity * W.pull * 0.62 * dt;
  else if (age < 0.95) s.vy += (-0.5 - s.vy) * Math.min(1, 11 * dt);
  else s.vy -= M.gravity * W.pull * 0.4 * dt;
  s.wall = { x: R.x, z: R.z, gap: 0, brush: H.brush };
  s.wallT = s.time;
}

// Blick zur Wand und Oberkante in Griffweite (rise: so hoch trägt der Sprung noch): Dann ziehst du dich hoch, statt daran entlangzulaufen.
const climbs = (s, W, n, sy, cy, rise) => s.vy > -11 && sy * n.x + cy * n.z > TOWARD && edgeAbove(s, -n.x, -n.z, W, rise) > 0;

function endRun(s, R, ev) {
  s.lastRun = { x: R.x, z: R.z, px: s.x, pz: s.z };
  s.runEnd = s.time;
  s.run = null;
  ev('wallrunEnd');
}

function hookStep(s, inp, dt, W, ev) {
  if (inp.hookTap && !s.hook) {
    if (s.time < s.hookReady) ev('hookNo');
    else {
      const cp = Math.cos(inp.pitch), dx = -Math.sin(inp.yaw) * cp, dy = Math.sin(inp.pitch), dz = -Math.cos(inp.yaw) * cp;
      const ey = s.y + (inp.eye ?? (s.h < M.tall ? M.eyeLow : M.eye)); // genau aus der Kamera, auch während sie beim Ducken noch gleitet
      const H = W.ray(s.x, ey, s.z, dx, dy, dz, M.hookLen);
      if (H.brush && !H.brush.slick && len3(dx * H.t, ey + dy * H.t - s.y - 1, dz * H.t) > NEAR) {
        s.hook = { x: s.x + dx * H.t, y: ey + dy * H.t, z: s.z + dz * H.t, t: s.time, len: H.t, far: H.t };
        s.run = null; s.mantle = null; s.padFree = -9;
        if (!s.ground) s.tap = false; // eine Leertaste von eben soll den Haken nicht gleich wieder lösen
        ev('hook', s.hook);
      } else { s.hookReady = s.time + 0.35; ev('hookMiss'); }
    }
  }
  if (!s.hook) return;
  const h = s.hook, dx = h.x - s.x, dy = h.y - (s.y + 1), dz = h.z - s.z, d = len3(dx, dy, dz) || 1;
  const jumpOff = s.tap && !s.ground;
  const nx = dx / d, ny = dy / d, nz = dz / d;
  const along = s.vx * nx + s.vy * ny + s.vz * nz;
  // Unter dem Ziel durch oder darüber weg und schon wieder davon weg: loslassen, sonst reißt dich das Seil zurück.
  // Liegt das Ziel neben dir, ist es eine Ecke, um die du schwingst. Da hält das Seil.
  const past = along < 0 && d < Math.min(7, h.far * 0.45) && Math.abs(ny) > 0.5;
  if (!inp.hook || s.time - h.t > M.hookMax || d < 2 || past || jumpOff) {
    if (jumpOff) { s.vy = Math.max(s.vy, 0) + 4.6; s.tap = false; ev('jump', 0); }
    s.hook = null; s.hookReady = s.time + M.hookCd; s.hopped = true;
    ev('unhook');
    return;
  }
  if (along < 0 && d >= h.len) { s.vx -= nx * along; s.vy -= ny * along; s.vz -= nz * along; }
  h.len = Math.min(h.len, d);
  if (along < M.hookSpeed) { s.vx += nx * M.hookPull * dt; s.vy += ny * M.hookPull * dt; s.vz += nz * M.hookPull * dt; }
  if (s.ground) { s.vy = Math.max(s.vy, 3.4); s.ground = false; s.hopped = true; s.leftT = s.time; s.noStick = s.time + 0.1; }
}

// Bewegt die Box und rutscht an Flächen entlang
const HITS = new Float64Array(15); // Normalen der getroffenen Flächen, höchstens fünf je Tick
function slide(s, dt, W, air, wx, wz, ev) {
  let left = 1, n = 0;
  for (let k = 0; k < 5 && left > 1e-4; k++) {
    const dx = s.vx * dt * left, dy = s.vy * dt * left, dz = s.vz * dt * left;
    if (dx * dx + dy * dy + dz * dz < 1e-12) break;
    const H = W.box(s.x, s.y, s.z, dx, dy, dz, M.r, s.h);
    s.x += dx * H.t; s.y += dy * H.t; s.z += dz * H.t;
    if (H.t >= 1) break;
    left *= 1 - H.t;
    const nx = H.nx, ny = H.ny, nz = H.nz;

    if (Math.abs(ny) < 0.3) {
      const hs = speedOf(s), into = -(s.vx * nx + s.vz * nz);
      const used = into > hs * 0.35 && hs > 0.5 ? pastEdge(s, H.brush, nx, ny, nz, hs * dt * left, W) : 0;
      if (used) { left *= 1 - used; continue; }
      bump(s, into);
      if (air && (into > 0.4 || wx * nx + wz * nz < -0.3) && ledge(s, nx, ny, nz, W, wx, wz, ev)) {
        if (!s.mantle) continue; // niedrige Kante: einfach drüber
      }
      clip(s, nx, ny, nz);
      const now = speedOf(s), keep = graze(hs, into);
      if (keep > now && now > 0.1) { s.vx *= keep / now; s.vz *= keep / now; }
    } else {
      if (ny >= M.walk) touchDown(s, nx, ny, nz); else clip(s, nx, ny, nz);
      if (air && ny > 0.3 && ny < M.walk) { s.surfT = s.time; s.surfX = nx; s.surfY = ny; s.surfZ = nz; }
    }
    // Ecke aus zwei Flächen: nur entlang der gemeinsamen Kante weiter
    for (let i = 0; i < n; i += 3) {
      const px = HITS[i], py = HITS[i + 1], pz = HITS[i + 2];
      if (s.vx * px + s.vy * py + s.vz * pz >= -1e-4) continue;
      const cx = py * nz - pz * ny, cyy = pz * nx - px * nz, cz = px * ny - py * nx;
      const l = len3(cx, cyy, cz);
      if (l < 1e-4) { clip(s, px, py, pz); continue; } // dieselbe Fläche noch mal
      const d = (s.vx * cx + s.vy * cyy + s.vz * cz) / (l * l);
      s.vx = cx * d; s.vy = cyy * d; s.vz = cz * d;
    }
    HITS[n++] = nx; HITS[n++] = ny; HITS[n++] = nz;
  }
}

// Tempo von vor dem Aufprall, ein schneller Walljump gibt es zurück
function bump(s, into) { if (into > 2) s.padFree = -9; if (into > 2 && s.time - s.bumpT > M.bump) { s.bumpT = s.time; s.bumpX = s.vx; s.bumpZ = s.vz; } }

// So viel Tempo bleibt dir an einer Wand mindestens: Streifst du sie nur, behältst du alles. into = der Teil, der in sie hineinzeigt
function graze(hs, into) {
  const q = into / (hs || 1);
  return q < 0.35 ? hs : q < 0.62 ? hs * (1 - (q - 0.35) * 0.55) : 0;
}

// Eine Kante nur um ein paar Zentimeter erwischt: daran vorbeigleiten statt anhalten, wenn der Weg daneben frei ist.
// Das gilt auch, wo zwei Wandstücke mit leichtem Knick aneinanderstoßen. h = getroffene Fläche, an ihr entlang geht es zur Seite.
// go = Rest des Weges in diesem Tick. Gibt zurück, welchen Teil davon das Ausweichen gekostet hat, 0 = geht nicht.
function pastEdge(s, brush, hx, hy, hz, go, W) {
  const P = brush.hull, up = s.h / 2, v = speedOf(s);
  let off = EDGE, x = 0, y = 0, z = 0;
  for (let i = 0; i < P.length; i += 4) { // die Seite des Körpers, an der am wenigsten fehlt und an der du nur entlangstreifst
    const nx = P[i], ny = P[i + 1], nz = P[i + 2], c = nx * hx + ny * hy + nz * hz, q = 1 - c * c;
    if (q < 0.1 || ny < -0.3 || ny >= (v < 3 ? 0.1 : M.walk) || nx * s.vx + ny * s.vy + nz * s.vz < -0.35 * v) continue; // schräge Seiten nur in Bewegung, sonst zitterst du davor
    const out = (P[i + 3] + (Math.abs(nx) + Math.abs(nz)) * M.r + Math.abs(ny) * up - nx * s.x - ny * (s.y + up) - nz * s.z + SKIN * 2) / q;
    if (out * Math.sqrt(q) < off) { off = out * Math.sqrt(q); x = (nx - hx * c) * out; y = (ny - hy * c) * out; z = (nz - hz * c) * out; }
  }
  if (off >= EDGE || W.box(s.x, s.y, s.z, x, y, z, M.r, s.h).t < 1) return 0;
  const dx = s.vx / v, dz = s.vz / v, H = W.box(s.x + x, s.y + y, s.z + z, dx * 0.5, 0, dz * 0.5, M.r, s.h);
  if (H.t < 1 && dx * H.nx + dz * H.nz < -0.35) return 0;
  const k = Math.min(1, go / off);
  s.x += x * k; s.y += y * k; s.z += z * k;
  return k * off / go;
}

function clip(s, nx, ny, nz) {
  const d = s.vx * nx + s.vy * ny + s.vz * nz;
  if (d >= 0) return;
  s.vx -= nx * d; s.vy -= ny * d; s.vz -= nz * d;
}

// Landung: Bergab wird aus dem Fallen Tempo, quer am Hang schiebt es dich zur Seite. Bergauf bremst es dich nicht und wirft dich nicht zurück.
function touchDown(s, nx, ny, nz) {
  const hs = speedOf(s), dx = s.vx / (hs || 1), dz = s.vz / (hs || 1);
  clip(s, nx, ny, nz);
  const lost = Math.min(hs * 0.98 - s.vx * dx - s.vz * dz, hs * 2), most = Math.max(hs, speedOf(s)); // wer fast nur fällt, rutscht trotzdem ab
  if (lost <= 0) return;
  s.vx += dx * lost; s.vz += dz * lost;
  const k = Math.min(1, most / (speedOf(s) || 1));
  s.vx *= k; s.vz *= k;
  s.vy = -(nx * s.vx + nz * s.vz) / ny; // an der Fläche entlang, sonst trifft der Rest des Ticks sie gleich noch mal
}

// Oberkante in Griffweite? Gibt ihre Höhe über den Füßen zurück, sonst 0. rise: so viel höher kommst du noch von selbst.
// Gesucht wird mit der kleinen Box, sonst stößt sie an den Sturz über dem Fenster. Danach muss der ganze Körper hoch und hinein passen, sonst hängst du zitternd davor.
function edgeAbove(s, ix, iz, W, rise = 0) {
  const up = (rise + M.ledge) * W.box(s.x, s.y, s.z, 0, rise + M.ledge, 0, M.r, M.low).t;
  if (up < 0.1 || W.box(s.x, s.y + up, s.z, ix * 0.34, 0, iz * 0.34, M.r, M.low).t < 1) return 0;
  const H = W.box(s.x + ix * 0.34, s.y + up, s.z + iz * 0.34, 0, -up, 0, M.r, M.low), dh = up - up * H.t;
  if (H.t >= 1 || H.ny < M.walk) return 0;
  return W.box(s.x, s.y, s.z, 0, dh, 0, M.r, s.h).t < 1 || W.box(s.x, s.y + dh, s.z, ix * 0.34, 0, iz * 0.34, M.r, s.h).t < 1 ? 0 : dh;
}

// Kante knapp verpasst? Dann ziehst du dich hoch und fliegst oben in deiner Richtung weiter.
function ledge(s, nx, ny, nz, W, wx, wz, ev) {
  const l = len2(nx, nz), ix = -nx / l, iz = -nz / l;
  if (s.run || s.vy < -11 || (s.mantle && s.vx * nx + s.vy * ny + s.vz * nz > -2)) return false; // schon dabei, außer du fliegst gegen die nächste Wand
  const dh = edgeAbove(s, ix, iz, W);
  if (!dh) return false; // auch wenn nur ein Millimeter fehlt: Sonst stehst du an der Kante, auf der du fast gelandet wärst
  if (dh <= M.step && s.vy < 3) { // niedrig: ohne Bremse drüber, wenn auch der Kopf Platz hat
    if (W.box(s.x, s.y, s.z, 0, dh + 0.01, 0, M.r, s.h).t < 1) return false;
    s.y += dh + 0.01; s.stepOff += dh + 0.01;
    if (s.vy < 0) s.vy = 0;
    return true;
  }
  const fresh = s.time - s.bumpT < M.bump, vx = fresh ? s.bumpX : s.vx, vz = fresh ? s.bumpZ : s.vz;
  const into = vx * ix + vz * iz, sx = vx - ix * into, sz = vz - iz * into, side = len2(sx, sz);
  const up = Math.max(s.vy, Math.sqrt(2 * M.gravity * W.pull * (dh + 0.1))), t = (up - Math.sqrt(up * up - 2 * M.gravity * W.pull * dh)) / (M.gravity * W.pull);
  // Bis du oben bist, ist die Wand schon zu Ende? Dann nur daran vorbei.
  if (side > 2 && !edgeAbove({ x: s.x + sx * t, y: s.y, z: s.z + sz * t, h: s.h }, ix, iz, W)) return false;
  // Aus dem Stand oder langsam kommst du mit etwas Schwung oben an, aber nur, wenn du auch zur Wand willst.
  const least = wx * ix + wz * iz > 0.3 ? 6.2 : 1;
  const pull = Math.max(1, into * 0.94, Math.sqrt(Math.max(0, least * least - side * side)));
  s.mantle = { y: s.y + dh, vx: ix * pull, vz: iz * pull, v: Math.max(least, speedOf(s), len2(vx, vz) * 0.94), own: s.vy > M.jump, end: s.time + 0.5 };
  s.vy = up;
  ev('mantle', dh);
  return true;
}

// Oben: Die Wand hat dir nur den Anteil genommen, der in sie hineinzeigt. Den gibt es zurück, höchstens bis zum alten Tempo.
// Was du unterwegs gelenkt hast, bleibt. Willst du wieder weg von der Wand, bekommst du keinen Schubs zurück zu ihr.
function topOut(s) {
  const m = s.mantle, pull = len2(m.vx, m.vz), ix = m.vx / pull, iz = m.vz / pull;
  const on = s.vx * ix + s.vz * iz, add = on < -1 ? 0 : Math.max(0, pull - Math.max(0, on)), most = Math.max(m.v, speedOf(s));
  s.vx += ix * add; s.vz += iz * add;
  const k = Math.min(1, most / (speedOf(s) || 1));
  s.vx *= k; s.vz *= k;
  if (!m.own) s.vy = Math.min(s.vy, 2.2); // Rakete oder Sprungplatte tragen dich weiter hoch
  s.mantle = null;
}

function groundMove(s, dt, W, ev) {
  const x = s.x, y = s.y, z = s.z, vx = s.vx, vy = s.vy, vz = s.vz;
  slide(s, dt, W, false, 0, 0, ev);
  const want = len2(vx, vz) * dt;
  const got = len2(s.x - x, s.z - z);
  if (got > want * 0.985) return;
  // Blockiert: über die Stufe steigen
  const A = [s.x, s.y, s.z, s.vx, s.vy, s.vz];
  s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = 0; s.vz = vz;
  const up = M.step * W.box(x, y, z, 0, M.step, 0, M.r, s.h).t;
  s.y = y + up;
  slide(s, dt, W, false, 0, 0, ev);
  const H = W.box(s.x, s.y, s.z, 0, -(up + 0.02), 0, M.r, s.h);
  const far = len2(s.x - x, s.z - z);
  if (H.t < 1 && H.ny >= M.walk && far > got + 1e-4) {
    s.y -= (up + 0.02) * H.t;
    s.stepOff += Math.max(0, s.y - y);
    s.vy = vy;
    return;
  }
  [s.x, s.y, s.z, s.vx, s.vy, s.vz] = A;
}

// Übers Wasser springen. Jeder Aufsetzer kostet Tempo, ein perfekter Sprung fast nichts.
function skim(s, water, ev) {
  const v = speedOf(s);
  if (v < M.skimMin) return;
  const perfect = s.tap && s.tapClean && s.time - s.tapT <= M.perfect;
  if (!perfect && ++s.skims > M.skimMax) return;
  const k = (v - (perfect ? M.skimPerfect : M.skimLoss)) / v;
  s.vx *= k; s.vz *= k;
  s.y = water; s.vy = M.skimUp; s.skimT = s.time;
  s.tap = false; s.hopped = true; s.leftT = s.time;
  s.wallCount = 0; s.lastWall = null; s.lastRun = null; s.mantle = null;
  s.chain = perfect ? s.chain + 1 : 0;
  ev('skim', perfect ? s.chain : 0);
}

// Stoß von außen (Explosion, Rückstoß, Sprungplatte)
export function push(s, x, y, z) {
  s.vx += x; s.vy += y; s.vz += z; s.padFree = -9;
  if (y > 1.5) {
    if (s.ground) { s.ground = false; s.leftT = s.time; }
    s.hopped = true; s.noStick = s.time + 0.08; s.sliding = false;
  }
}
