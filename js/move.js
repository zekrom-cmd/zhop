// Movement. Reine Physik ohne Grafik, damit sie sich auch außerhalb des Browsers testen lässt.
// Einheiten: Meter und Sekunden. Vorwärts ist bei yaw = 0 die Richtung -z.
//
// Leitidee: Tempo gehört dir. Boden, Ecken, Kanten und Wände nehmen es dir nur, wenn du voll
// dagegen läufst, und selbst dann gibt dir ein schneller Walljump alles zurück.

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

export function newState(x = 0, y = 0, z = 0) {
  return {
    x, y, z, vx: 0, vy: 0, vz: 0, h: M.tall, time: 0,
    ground: false, gx: 0, gy: 1, gz: 0, brush: null,
    landT: -9, leftT: -9, airBefore: 0, impact: 0, hopped: false,
    tapT: -9, tap: false, tapClean: true, chain: 0,
    sliding: false, slideT: -9, slideHeld: false,
    wall: null, wallT: -9, wallCount: 0, lastWall: null, jumpWallT: -9,
    run: null, runEnd: -9, lastRun: null,
    bumpT: -9, bumpX: 0, bumpZ: 0, mantle: null, stepOff: 0,
    hook: null, hookReady: 0, speedMul: 1, noStick: 0, skims: 0, skimT: -9, slideTapT: -9,
    surf: 0, surfT: -9, surfOff: -9, surfX: 0, surfY: 0, surfZ: 0, // Dauer, letzter Kontakt und Normale der Schräge
  };
}

export const speedOf = (s) => Math.hypot(s.vx, s.vz);

// inp: { f, r: -1..1, yaw, pitch, jump, jumpTap, slide, hook, hookTap }
export function step(s, inp, dt, W, ev = NOOP) {
  s.time += dt;
  const sy = Math.sin(inp.yaw), cy = Math.cos(inp.yaw);
  let wx = -sy * inp.f + cy * inp.r, wz = -cy * inp.f - sy * inp.r;
  let wish = Math.hypot(wx, wz);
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
    const H = W.box(s.x, s.y, s.z, 0, -reach, 0, M.r, s.h);
    if (H.t < 1 && H.ny >= M.walk) {
      const away = s.vx * H.nx + s.vy * H.ny + s.vz * H.nz;
      // Wer schnell über eine Kante oder Rampe kommt, hebt ab. Beim normalen Laufen klebt man.
      if (away < (was && speedOf(s) < M.run * 1.12 ? 4.6 : 1.4)) {
        on = true;
        s.gx = H.nx; s.gy = H.ny; s.gz = H.nz; s.brush = H.brush;
        s.y -= reach * H.t;
      }
    }
  }
  if (on && !was) {
    const hs = speedOf(s), into = s.vx * s.gx + s.vy * s.gy + s.vz * s.gz;
    s.impact = Math.max(0, -s.vy);
    s.vx -= s.gx * into; s.vz -= s.gz * into;
    const now = speedOf(s);
    if (now < hs * 0.98 && now > 0.1) { const k = hs * 0.98 / now; s.vx *= k; s.vz *= k; }
    s.landT = s.time;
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
    const perfect = s.tap && s.tapClean && on && s.airBefore > 0.25 && Math.abs(s.tapT - s.landT) <= M.perfect;
    let grade = 'jump';
    if (perfect) {
      grade = 'perfect';
      s.chain++;
      const add = M.hopBonus * Math.max(0, 1 - hs / M.hopCap);
      if (hs > 3) { s.vx *= (hs + add) / hs; s.vz *= (hs + add) / hs; }
    } else if (on && inp.f > 0 && hs > M.run * 0.9 && hs < M.flowCap && s.airBefore > 0.25 && s.time - s.landT < M.grace) {
      const add = Math.min(M.flow, (M.flowCap - hs) * 0.25);
      s.vx *= (hs + add) / hs; s.vz *= (hs + add) / hs;
    }
    s.vy = M.jump + Math.max(0, on ? s.vy : 0) * 0.55; // Rampen geben Extrahöhe
    s.ground = false; s.hopped = true; s.tap = false; s.sliding = false;
    s.leftT = s.time; s.noStick = s.time + 0.05;
    jumped = true;
    ev(grade, s.chain);
  }

  // Wände in der Nähe
  if (!s.ground) {
    // Absprung von der Schräge, geht wie ein Walljump
    if (!jumped && s.tap && s.surf > M.surfMin && s.time - s.jumpWallT > 0.12) {
      const l = Math.hypot(s.surfX, s.surfZ);
      wallJump(s, { x: s.surfX / l, z: s.surfZ / l }, wx, wz, wish, ev);
      s.surfT = -9; s.surfOff = s.time;
    }
    if (s.tap || inp.f > 0 || s.run) findWall(s, W);
    const wall = s.time - s.wallT < 0.12 ? s.wall : null;
    // Kurz vor der Landung gehört die Leertaste dem B-Hop, außer du bist gerade gegen die Wand geflogen.
    const free = s.time - s.bumpT < M.bump || !landingSoon(s, W);
    if (!jumped && s.tap && wall && s.time - s.jumpWallT > 0.12 && free) wallJump(s, wall, wx, wz, wish, ev);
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
      s.vx += s.gx * s.gy * M.gravity * dt;
      s.vz += s.gz * s.gy * M.gravity * dt;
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
      accelerate(s, wx, wz, wish * (s.h < M.tall ? M.crouch : M.run * s.speedMul), M.accel, dt);
    }
    s.vy = -(s.gx * s.vx + s.gz * s.vz) / s.gy;
    groundMove(s, dt, W, ev);
  } else {
    if (!s.run && wish) airMove(s, inp, wx, wz, wish, dt);
    const g = s.run ? 0 : M.gravity * (s.hook ? 0.45 : 1);
    s.vy -= g * dt / 2;
    slide(s, dt, W, true, wx, wz, ev);
    s.vy -= g * dt / 2;
    if (s.y <= W.water && s.y > W.water - 0.4 && s.vy < 0 && (inp.jump || s.tap)) skim(s, W.water, ev);
    if (s.vy < -38) s.vy = -38;
    surfing(s, dt, ev);
    if (s.mantle) {
      const m = s.mantle;
      if (s.y >= m.y - 0.02) { s.vx = m.vx; s.vz = m.vz; s.vy = Math.min(s.vy, 2.2); s.mantle = null; }
      else if (s.time > m.end) s.mantle = null;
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
  if (t >= M.surfMin) ev('surfEnd', t);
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

function airMove(s, inp, wx, wz, wish, dt) {
  const v = speedOf(s);
  // Beim Surfen hältst du die Taste zur Schräge. Direkt nach dem Absprung zählt das nicht, sonst wäre der Schwung sofort weg.
  if (s.time - s.surfOff < 0.35 && wx * s.surfX + wz * s.surfZ < 0) return;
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
  accelerate(s, wx, wz, M.run * wish, dot < 0 ? stop : M.airAccel, dt);
  if (v > 0.5 && dot > 0) {
    // W: Die Flugbahn folgt dem Blick, Tempo bleibt gleich.
    const v2 = speedOf(s), k = M.control * dot * dot * dt * wish;
    const x = s.vx + wx * k, z = s.vz + wz * k, l = Math.hypot(x, z) || 1;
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

const DIRS = Array.from({ length: 8 }, (_, i) => [Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)]);

function findWall(s, W) {
  let best = 1, nx = 0, nz = 0, b = null;
  for (const [x, z] of DIRS) {
    const H = W.box(s.x, s.y + 0.1, s.z, x * M.reach, 0, z * M.reach, M.r, s.h - 0.1);
    if (H.t < best && Math.abs(H.ny) < 0.3 && H.nx * x + H.nz * z < -0.5) { best = H.t; nx = H.nx; nz = H.nz; b = H.brush; }
  }
  if (!b) return;
  const l = Math.hypot(nx, nz);
  s.wall = { x: nx / l, z: nz / l, gap: best * M.reach, brush: b };
  s.wallT = s.time;
}

function sameWall(a, n, s) {
  return a && a.x * n.x + a.z * n.z > 0.9 && Math.abs((s.x - a.px) * n.x + (s.z - a.pz) * n.z) < 1.2;
}

function wallJump(s, n, wx, wz, wish, ev) {
  let vx = s.vx, vz = s.vz;
  if (s.time - s.bumpT < M.bump) { vx = s.bumpX; vz = s.bumpZ; } // Tempo von vor dem Aufprall
  const before = Math.hypot(vx, vz);
  const vn = vx * n.x + vz * n.z;
  vx -= vn * n.x; vz -= vn * n.z;
  const out = Math.max(M.wallPush, -vn * 0.9);
  vx += n.x * out; vz += n.z * out;
  if (wish && wx * n.x + wz * n.z > 0.2) { vx += wx * 1.4; vz += wz * 1.4; }
  const now = Math.hypot(vx, vz);
  if (now < before) { vx *= before / now; vz *= before / now; }
  // Dieselbe Wand trägt immer weniger, zwei Wände kommst du endlos hoch.
  s.wallCount = sameWall(s.lastWall, n, s) ? s.wallCount + 1 : 0;
  const up = [1, 0.72, 0.4, 0.12, 0][Math.min(4, s.wallCount)];
  s.vx = vx; s.vz = vz;
  s.vy = Math.max(M.wallUp * up + Math.max(0, s.vy) * 0.2, s.vy);
  s.lastWall = { x: n.x, z: n.z, px: s.x, pz: s.z };
  s.jumpWallT = s.time; s.tap = false; s.hopped = true; s.wallT = -9; s.bumpT = -9;
  s.mantle = null;
  if (s.run) { s.runEnd = s.time; s.run = null; }
  ev('walljump', n);
}

function wallRun(s, inp, dt, W, wall, sy, cy, ev) {
  if (!s.run) {
    if (!wall || inp.f <= 0 || inp.slide || s.hook || s.mantle || s.time - s.leftT < 0.12 || s.time - s.jumpWallT < 0.22) return;
    if (wall.gap > 0.16 || s.vy > 6.5 || s.vy < -15) return;
    if (sameWall(s.lastRun, wall, s) && s.time - s.runEnd < 1.2) return;
    const vn = s.vx * wall.x + s.vz * wall.z, tx = s.vx - vn * wall.x, tz = s.vz - vn * wall.z, v = Math.hypot(tx, tz);
    if (v < M.wallMin || (tx * -sy + tz * -cy) / v < 0.35) return;
    if (s.vy <= 0) {
      const H = W.box(s.x, s.y, s.z, 0, -0.9, 0, M.r, s.h);
      if (H.t < 1 && H.ny >= M.walk) return; // so knapp über dem Boden lohnt es nicht
    }
    s.run = { x: wall.x, z: wall.z, t: s.time, side: Math.sign(cy * wall.x - sy * wall.z) || 1 };
    s.hopped = true;
    ev('wallrun', s.run.side);
  }
  const R = s.run;
  const H = W.box(s.x, s.y + 0.1, s.z, -R.x * 0.5, 0, -R.z * 0.5, M.r, s.h - 0.1);
  const age = s.time - R.t;
  if (H.t >= 1 || Math.abs(H.ny) > 0.3 || inp.f <= 0 || inp.slide || age > M.wallTime) return endRun(s, R, ev);
  const l = Math.hypot(H.nx, H.nz);
  R.x = H.nx / l; R.z = H.nz / l;
  const vn = s.vx * R.x + s.vz * R.z;
  let tx = s.vx - vn * R.x, tz = s.vz - vn * R.z;
  let v = Math.hypot(tx, tz);
  if (v < 3.5) return endRun(s, R, ev);
  const v2 = Math.max(v, Math.min(M.wallSpeed, v + 15 * dt));
  tx *= v2 / v; tz *= v2 / v;
  s.vx = tx - R.x * 0.7; s.vz = tz - R.z * 0.7; // leicht an die Wand drücken
  if (s.vy > 0) s.vy -= M.gravity * 0.62 * dt;
  else if (age < 0.95) s.vy += (-0.5 - s.vy) * Math.min(1, 11 * dt);
  else s.vy -= M.gravity * 0.4 * dt;
  s.wall = { x: R.x, z: R.z, gap: 0, brush: H.brush };
  s.wallT = s.time;
}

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
      const ey = s.y + (s.h < M.tall ? M.eyeLow : M.eye);
      const H = W.ray(s.x, ey, s.z, dx, dy, dz, M.hookLen);
      if (H.brush) {
        s.hook = { x: s.x + dx * H.t, y: ey + dy * H.t, z: s.z + dz * H.t, t: s.time, len: H.t };
        s.run = null; s.mantle = null;
        ev('hook', s.hook);
      } else { s.hookReady = s.time + 0.35; ev('hookMiss'); }
    }
  }
  if (!s.hook) return;
  const h = s.hook, dx = h.x - s.x, dy = h.y - (s.y + 1), dz = h.z - s.z, d = Math.hypot(dx, dy, dz) || 1;
  const jumpOff = s.tap && !s.ground;
  if (!inp.hook || s.time - h.t > M.hookMax || d < 2 || jumpOff) {
    if (jumpOff) { s.vy = Math.max(s.vy, 0) + 4.6; s.tap = false; ev('jump', 0); }
    s.hook = null; s.hookReady = s.time + M.hookCd; s.hopped = true;
    ev('unhook');
    return;
  }
  const nx = dx / d, ny = dy / d, nz = dz / d;
  const along = s.vx * nx + s.vy * ny + s.vz * nz;
  if (along < 0 && d >= h.len) { s.vx -= nx * along; s.vy -= ny * along; s.vz -= nz * along; }
  h.len = Math.min(h.len, d);
  if (along < M.hookSpeed) { s.vx += nx * M.hookPull * dt; s.vy += ny * M.hookPull * dt; s.vz += nz * M.hookPull * dt; }
  if (s.ground) { s.vy = Math.max(s.vy, 3.4); s.ground = false; s.hopped = true; s.leftT = s.time; s.noStick = s.time + 0.1; }
}

// Bewegt die Box und rutscht an Flächen entlang
function slide(s, dt, W, air, wx, wz, ev) {
  let left = 1, n = 0;
  const px = [], py = [], pz = [];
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
      if (into > 2 && s.time - s.bumpT > M.bump) { s.bumpT = s.time; s.bumpX = s.vx; s.bumpZ = s.vz; }
      if (air && (into > 0.4 || wx * nx + wz * nz < -0.3) && ledge(s, nx, nz, W, wx, wz, ev)) {
        if (!s.mantle) continue; // niedrige Kante: einfach drüber
      }
      clip(s, nx, ny, nz);
      // Streifst du eine Wand nur, behältst du dein Tempo.
      const q = into / (hs || 1), now = speedOf(s);
      if (q < 0.62 && now > 0.1) {
        const keep = hs * (q < 0.35 ? 1 : 1 - (q - 0.35) * 0.55);
        if (keep > now) { s.vx *= keep / now; s.vz *= keep / now; }
      }
    } else {
      const hs = speedOf(s);
      clip(s, nx, ny, nz);
      if (air && ny > 0.3 && ny < M.walk) { s.surfT = s.time; s.surfX = nx; s.surfY = ny; s.surfZ = nz; }
      if (ny >= M.walk) { // Landung bergauf bremst nicht
        const now = speedOf(s);
        if (now < hs * 0.98 && now > 0.1) { s.vx *= hs * 0.98 / now; s.vz *= hs * 0.98 / now; }
      }
    }
    // Ecke aus zwei Flächen: nur entlang der gemeinsamen Kante weiter
    for (let i = 0; i < n; i++) {
      if (s.vx * px[i] + s.vy * py[i] + s.vz * pz[i] >= -1e-4) continue;
      const cx = py[i] * nz - pz[i] * ny, cyy = pz[i] * nx - px[i] * nz, cz = px[i] * ny - py[i] * nx;
      const l = Math.hypot(cx, cyy, cz);
      if (l < 1e-4) { s.vx = s.vz = 0; s.vy = Math.min(s.vy, 0); break; }
      const d = (s.vx * cx + s.vy * cyy + s.vz * cz) / (l * l);
      s.vx = cx * d; s.vy = cyy * d; s.vz = cz * d;
    }
    px[n] = nx; py[n] = ny; pz[n] = nz; n++;
  }
}

function clip(s, nx, ny, nz) {
  const d = s.vx * nx + s.vy * ny + s.vz * nz;
  if (d >= 0) return;
  s.vx -= nx * d; s.vy -= ny * d; s.vz -= nz * d;
}

// Kante knapp verpasst? Dann ziehst du dich hoch und behältst deinen Schwung.
function ledge(s, nx, nz, W, wx, wz, ev) {
  if (s.mantle || s.vy < -11 || s.run) return false;
  const l = Math.hypot(nx, nz), ix = -nx / l, iz = -nz / l;
  const up = M.ledge * W.box(s.x, s.y, s.z, 0, M.ledge, 0, M.r, M.low).t;
  if (up < 0.1) return false;
  if (W.box(s.x, s.y + up, s.z, ix * 0.34, 0, iz * 0.34, M.r, M.low).t < 1) return false;
  const H = W.box(s.x + ix * 0.34, s.y + up, s.z + iz * 0.34, 0, -up, 0, M.r, M.low);
  if (H.t >= 1 || H.ny < M.walk) return false;
  const dh = up - up * H.t;
  if (dh < 0.01) return false;
  if (dh <= M.step && s.vy < 3) { // niedrig: ohne Bremse drüber
    s.y += dh + 0.01; s.stepOff += dh;
    if (s.vy < 0) s.vy = 0;
    return true;
  }
  let vx = s.vx, vz = s.vz;
  if (s.time - s.bumpT < M.bump) { vx = s.bumpX; vz = s.bumpZ; }
  let v = Math.hypot(vx, vz);
  if (v < 0.5 || (vx * ix + vz * iz) / v < 0.25) { vx = ix; vz = iz; v = 1; }
  const keep = Math.max(6.2, Math.hypot(s.vx, s.vz), v * 0.94);
  s.mantle = { y: s.y + dh, vx: vx / v * keep, vz: vz / v * keep, end: s.time + 0.5 };
  s.vy = Math.max(s.vy, Math.sqrt(2 * M.gravity * (dh + 0.1)));
  ev('mantle', dh);
  return true;
}

function groundMove(s, dt, W, ev) {
  const x = s.x, y = s.y, z = s.z, vx = s.vx, vy = s.vy, vz = s.vz;
  slide(s, dt, W, false, 0, 0, ev);
  const want = Math.hypot(vx, vz) * dt;
  const got = Math.hypot(s.x - x, s.z - z);
  if (got > want * 0.985) return;
  // Blockiert: über die Stufe steigen
  const A = [s.x, s.y, s.z, s.vx, s.vy, s.vz];
  s.x = x; s.y = y; s.z = z; s.vx = vx; s.vy = 0; s.vz = vz;
  const up = M.step * W.box(x, y, z, 0, M.step, 0, M.r, s.h).t;
  s.y = y + up;
  slide(s, dt, W, false, 0, 0, ev);
  const H = W.box(s.x, s.y, s.z, 0, -(up + 0.02), 0, M.r, s.h);
  const far = Math.hypot(s.x - x, s.z - z);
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
  s.vx += x; s.vy += y; s.vz += z;
  if (y > 1.5) {
    if (s.ground) { s.ground = false; s.leftT = s.time; }
    s.hopped = true; s.noStick = s.time + 0.08; s.sliding = false;
  }
}
