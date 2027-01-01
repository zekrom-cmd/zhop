// Teststrecke und Kunststücke: alles, was die Bot-KI nicht oder zu selten macht. Tempo bis 40 m/s, Surfen, Haken, Wände, Platten, wilde Maus.
import { World, makeBrush } from '../../../../js/world.js';
import { M, newState } from '../../../../js/move.js';
import { createBus } from '../../../../js/bus.js';
import { createGame } from '../../../../js/game.js';
import * as logic from '../../../weapons/logic.js';
import { fromFighter } from '../../shared/proto.js';
import { random } from './net.mjs';

const FACES = [[0, 1, 2, 3], [7, 6, 5, 4], [0, 4, 5, 1], [1, 5, 6, 2], [2, 6, 7, 3], [3, 7, 4, 0]];
export const box = (x0, y0, z0, x1, y1, z1) => makeBrush([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], [x0, y1, z0], [x1, y1, z0], [x1, y1, z1], [x0, y1, z1]], FACES);
const LONG = 260;

// Alles läuft in Richtung +x. Jedes Kunststück hat seinen eigenen Streifen in z.
export function testTrack() {
  const solids = [box(-100, -2, -300, 700, 0, 400)];
  for (let i = 0; i < 90; i++) solids.push(box(i * 2.3, 0, 0, i * 2.3 + 1.1, [0.3, 0.5, 0.18, 0.9][i % 4], 6)); // Kanten, über die man läuft und springt
  solids.push(box(0, 0, 39, LONG, 40, 40), box(0, 0, 45, LONG, 40, 46));                                     // enge Gasse
  solids.push(box(0, 0, 60, LONG, 12, 61));                                                                  // Wand
  // Surframpe, 52 Grad
  solids.push(makeBrush([[0, 0, 88], [0, 0, 112], [0, 15.36, 100], [LONG, 0, 88], [LONG, 0, 112], [LONG, 15.36, 100]], [[0, 1, 2], [3, 5, 4], [0, 3, 4, 1], [1, 4, 5, 2], [2, 5, 3, 0]]));
  for (let i = 0; i < 12; i++) solids.push(box(i * 22 + 14, 13, 148, i * 22 + 17, 15, 152));                  // Balken für den Haken
  const pads = [];
  for (let i = 0; i < 9; i++) pads.push({ x: i * 20 + 5, y: 0, z: 200, r: 1.15, vx: i % 2 ? 9.4 : 0, vy: i % 2 ? 19 : 21.5, vz: 0 });
  const map = { id: 'teststrecke', name: 'Teststrecke', solids, pads, spawns: Array.from({ length: 12 }, (_, i) => ({ x: -40, y: 0, z: -60 - i * 6, yaw: -Math.PI / 2 })), killY: -30, mode: 'ffa' };
  return { map, world: new World(solids), nav: {} };
}

const DT = M.tick, EAST = -Math.PI / 2;
const go = (o) => ({ f: 0, r: 0, yaw: EAST, pitch: 0, jump: false, jumpTap: false, slide: false, hook: false, hookTap: false, fire: false, fireTap: false, ads: false, reload: false, slot: -1, ...o });
// Tippt genau zur Landung
const hop = (s, W, k) => {
  const H = W.box(s.x, s.y, s.z, 0, -0.35, 0, M.r, s.h), near = !s.ground && s.vy < 0 && H.t < 1 && H.t * 0.35 / -s.vy < 0.03;
  const tap = (near && s.time - (k.tap ?? -9) > 0.3) || (s.ground && s.time - s.landT > 0.05);
  if (tap) k.tap = s.time;
  return tap;
};

// at: Startort und Tempo. play(t, s, k, W, rng): Eingabe, t = Sekunden seit Beginn, k = eigener Merkzettel des Kunststücks
export const SCENES = {
  hops: { at: () => ({ x: 0, z: -80, vx: 12 }), play: (t, s, k, W) => go({ f: 1, jumpTap: hop(s, W, k) }) },
  strafe: {
    at: (rng) => ({ x: 0, z: -140, vx: 22 + rng() * 16 }), play(t, s, k, W) {
      const tap = hop(s, W, k);
      k.yaw ??= EAST; k.side ??= 1;
      if (tap) { k.side = -k.side; k.yaw = Math.atan2(-s.vx, -s.vz); }
      if (s.ground) return go({ f: 1, yaw: k.yaw, jumpTap: tap });
      k.yaw += k.side * 2.4 * DT;
      return go({ r: -k.side, yaw: k.yaw, jumpTap: tap });
    },
  },
  zickzack: {
    at: () => ({ x: 0, z: -180, vx: 9 }), play(t, s, k, W, rng) {
      if (t >= (k.next ?? 0)) { k.next = t + 0.1 + rng() * 0.3; k.r = k.r > 0 ? -1 : 1; k.f = rng() < 0.3 ? 1 : 0; }
      return go({ f: k.f, r: k.r, yaw: EAST + Math.sin(t * 5) * 0.4 });
    },
  },
  slide: { at: () => ({ x: 0, z: -220, vx: 13 }), play: (t, s, k, W) => { const p = t % 1.3; return go({ f: 1, slide: p > 0.35 && p < 0.95, jumpTap: p > 0.95 && p < 0.95 + DT, jump: p > 0.95 && p < 1 }); } },
  kanten: { at: () => ({ x: -4, z: 3, vx: 10 }), play: (t, s, k, W, rng) => go({ f: 1, r: Math.sin(t * 3) * 0.2, jump: (t % 1.7) > 1.5 }) },
  gasse: { // ohne Vorwärtstaste, sonst wird ein Wandlauf daraus
    at: () => ({ x: 4, z: 42, vx: 13, vz: 6 }), play(t, s, k) {
      const tap = s.ground ? s.time - s.landT > 0.03 : s.time - s.bumpT < 0.05 && s.time - (k.tap ?? -9) > 0.15;
      if (tap) k.tap = s.time;
      return go({ jumpTap: tap });
    },
  },
  wand: {
    at: () => ({ x: 4, z: 54, vx: 12, vz: 5 }), play(t, s, k) {
      const p = t % 2.4; // erst schräg dagegen laufen und entlangrutschen, dann Wandlauf und weg
      return go({ f: 1, yaw: EAST - 0.45, jumpTap: (p > 0.9 && p < 0.9 + DT) || (p > 2 && p < 2 + DT) });
    },
  },
  surfen: { // rechts ist +z, da liegt die Schräge. Blick weg davon heißt runter, hin heißt hoch
    at: (rng) => ({ x: 4, y: 7.5, z: 92.4, vx: 18 + rng() * 17, vy: -3 }), play: (t, s) => go({ r: 1, yaw: EAST + Math.max(-0.2, Math.min(0.5, 0.17 + (s.y - 6.5) * 0.07)) + 0.05 * Math.sin(t * 5) }),
  },
  haken: {
    at: () => ({ x: 0, z: 150, vx: 13 }), play(t, s, k) {
      const p = t % 1.5, x = Math.ceil((s.x + 7 - 15.5) / 22) * 22 + 15.5 - s.x, y = 13.6 - (s.y + M.eye), z = 150 - s.z;
      if (p < 0.1) s.hookReady = 0;
      return go({ f: 1, yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)), jumpTap: (p > 0.05 && p < 0.05 + DT) || (p > 1.05 && p < 1.05 + DT), hookTap: !s.hook && p > 0.3 && p < 0.3 + DT * 1.5, hook: p > 0.3 && p < 1.1 });
    },
  },
  platte: { at: () => ({ x: 0, z: 200, vx: 10 }), play: () => go({ f: 1 }) },
  rakete: {
    at: () => ({ x: 0, z: -100, vx: 11 }), play(t, s, k) {
      const p = t % 1.6;
      return go({ f: 1, slot: 3, pitch: -1.25, jumpTap: p > 0.4 && p < 0.4 + DT, fireTap: p > 0.42 && p < 0.42 + DT, fire: p > 0.42 && p < 0.45 });
    },
  },
  maus: {
    at: () => ({ x: 0, z: -200, vx: 9 }), play(t, s, k, W, rng) {
      if (t >= (k.next ?? 0)) { k.next = t + 0.15 + rng() * 0.5; k.from = k.yaw ?? EAST; k.to = k.from + (rng() - 0.5) * 4; k.t0 = t; k.dur = 0.05 + rng() * 0.12; k.p0 = k.pitch ?? 0; k.p1 = (rng() - 0.5) * 1.6; }
      const u = Math.min(1, (t - k.t0) / k.dur), e = u * u * (3 - 2 * u);
      k.yaw = k.from + (k.to - k.from) * e; k.pitch = k.p0 + (k.p1 - k.p0) * e;
      return go({ f: 1, r: Math.sin(t * 3), yaw: k.yaw, pitch: k.pitch, jump: Math.sin(t * 2) > 0 });
    },
  },
};

// Steuerung, die alle paar Sekunden an den Start des nächsten Kunststücks springt. player.cuts zählt die Sprünge, fürs Messen sind das neue Leben.
export function stuntPilot({ scenes = Object.keys(SCENES), secs = 3.2, rng = Math.random, lane = 0 } = {}) {
  let i = -1, t0 = -99, k = null;
  return (time, me, G, player) => {
    const s = me.s;
    if (time - t0 > secs) {
      i++; t0 = time; k = {};
      const a = SCENES[scenes[i % scenes.length]].at(rng), clock = s.time;
      Object.assign(s, newState(a.x, a.y ?? 0.01, a.z + lane), { time: clock, landT: clock - 9, leftT: clock, hookReady: clock, vx: a.vx ?? 0, vy: a.vy ?? 0, vz: a.vz ?? 0 });
      me.prev.x = s.x; me.prev.y = s.y; me.prev.z = s.z;
      player.cuts = (player.cuts ?? 0) + 1; player.scene = scenes[i % scenes.length];
    }
    return SCENES[scenes[i % scenes.length]].play(time - t0, s, k, player.world, rng);
  };
}

// Ein Kunststück ohne Netz aufzeichnen: Liste von Bahnen, jede mit einer Probe pro Tick
export function record(name, { laps = 4, seed = 7, secs = 3.2, track = testTrack() } = {}) {
  const rng = random(seed), G = createGame({ map: track.map, world: track.world, bus: createBus(), weapons: logic, rng }), me = G.add({ id: 'me', name, kind: 'me' });
  const pilot = stuntPilot({ scenes: [name], rng, secs }), player = { world: track.world }, paths = [];
  G.spawn(me, { x: 0, y: 0, z: -60, yaw: 0, fixed: true });
  for (let i = 1, cuts = 0; i <= secs * laps / M.tick; i++) {
    me.hp = 100;
    G.tick(M.tick, new Map([['me', pilot(G.time, me, G, player)]]));
    if (player.cuts !== cuts) { cuts = player.cuts; paths.push([]); }
    paths.at(-1).push(fromFighter(me, i * M.tick * 1000, 1));
  }
  return paths;
}
