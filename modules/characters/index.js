// Figuren und Skins. Schnittstelle: siehe README.md in diesem Ordner.
import { NB, BONE, writeMatrices } from './rig.js';
import { Animator } from './pose.js';
import { Burst } from './burst.js';
import { Crowd } from './crowd.js';
import { createRopes } from './ropes.js';
import { meshOf, gunOf, useWorldModels } from './models.js';
import { SKINS, skinOf } from './skins/index.js';
import { RULES } from '../../js/game.js';
import { M } from '../../js/move.js';

export { SKINS, skinOf, useWorldModels };
export { skinModel } from './portrait.js';

// Skins nach und nach vorrechnen, solange der Browser nichts zu tun hat: dann hakt es nicht, wenn einer zum ersten Mal auftaucht
let warmed = false;
function warm() {
  if (warmed || typeof document === 'undefined') return;
  warmed = true;
  const todo = SKINS.map((s) => s.id), idle = globalThis.requestIdleCallback ?? ((fn) => setTimeout(fn, 40));
  const next = () => { const id = todo.shift(); if (id) { meshOf(id); idle(next, { timeout: 500 }); } };
  setTimeout(() => idle(next, { timeout: 500 }), 600);
}

const lin = (v) => ((v & 255) / 255) ** 2.2;

/* ------------------------------------------------------------ Alle Kämpfer im Bild */
export function createCharacters({ THREE, scene, bus = null, world = null, slots = 24, worldModel = null, shadow = true }) {
  if (worldModel) useWorldModels(worldModel);
  const crowd = new Crowd({ THREE, scene, slots, shadow }), D = crowd.data, ropes = createRopes({ THREE, scene, max: slots });
  warm();
  const live = new Map(); // id -> { slot, skin, gun, anim, ... }
  const dead = [];        // { slot, burst }
  let time = 0;

  function make(f) {
    let slot = crowd.take();
    if (slot < 0 && dead.length) { const d = dead.shift(); crowd.free(d.slot); slot = crowd.take(); }
    if (slot < 0) return null;
    const c = { id: f.id, slot, skin: null, gun: -1, anim: new Animator(), flash: 0, safe: 0, seen: true };
    live.set(f.id, c);
    return c;
  }
  function drop(c) { crowd.free(c.slot); live.delete(c.id); }

  // Figur in Teile zerlegen. d = Richtung des Treffers, head = Kopfschuss
  function die(id, d = {}) {
    const c = live.get(id);
    if (!c) return;
    live.delete(id);
    const v = c.v ?? {}, o = crowd.row(c.slot), e = crowd.extra(c.slot), g = c.gun >= 0 ? gunOf(c.gun).mesh.mass[BONE.weapon] : null;
    D[e] = 0; D[e + 1] = 1; D[e + 2] = 1; D[e + 7] = D[e + 8] = D[e + 9] = D[e + 10] = D[e + 11] = 0;
    dead.push({ slot: c.slot, burst: new Burst().start(D, o, meshOf(c.skin).mass, g, { vx: v.vx, vy: v.vy, vz: v.vz, dx: d.dx, dy: d.dy, dz: d.dz, head: d.head ?? c.headHit, power: d.power, world: api.world, floor: v.y ?? 0 }) });
  }

  // Surft er gerade? Online und in der Wiederholung steht das nicht im Zustand, also an der Karte nachsehen
  function slope(c, f, v, dt) {
    const s = f.s, W = api.world;
    if (!W?.box || (f.kind !== 'net' && f.kind !== 'replay') || s.ground || s.run || s.hook || s.mantle) { c.ride = 0; return null; }
    const H = W.box(v.x, v.y + 0.04, v.z, 0, -0.22, 0, M.r, s.h), n = c.n ??= { x: 0, y: 1, z: 0 };
    if (H.t < 1 && H.ny > 0.3 && H.ny < M.walk) { n.x = H.nx; n.y = H.ny; n.z = H.nz; c.ride = (c.ride ?? 0) + dt; c.miss = 0; }
    else if ((c.miss = (c.miss ?? 0) + dt) > 0.08) c.ride = 0;
    return c.ride > M.surfMin ? n : null;
  }

  const local = (f, dx, dz) => { const c = Math.cos(f.yaw), s = Math.sin(f.yaw); return [dx * c - dz * s, dx * s + dz * c]; };
  const off = [];
  if (bus) {
    const on = (t, fn) => { const r = bus.on(t, fn); if (typeof r === 'function') off.push(r); };
    on('shot', (e) => { const c = live.get(e.id); if (c) { const g = gunOf(e.slot ?? 0); g.melee ? c.anim.swing() : c.anim.shoot(g.back, g.rise); } });
    on('swing', (e) => live.get(e.id)?.anim.swing());
    on('reload', (e) => live.get(e.id)?.anim.reload(e.t));
    on('switch', (e) => live.get(e.id)?.anim.change());
    on('hit', (e) => { const c = live.get(e.to); if (c) c.headHit = !!e.head; });
    on('hurt', (e) => {
      const c = live.get(e.to), a = live.get(e.from);
      if (!c) return;
      c.flash = 1;
      if (a?.v && c.v) { const x = c.v.x - a.v.x, z = c.v.z - a.v.z, l = Math.hypot(x, z) || 1, q = local(c.f, x / l, z / l); c.anim.hurt(q[0], q[1], Math.min(1.6, 0.5 + (e.dmg ?? 20) / 50)); }
    });
  }

  const api = {
    SKINS, world, crowd,
    die,
    // Neue Karte: Licht übernehmen, Teile prallen von ihren Wänden ab
    setWorld({ world: w, map }) { api.world = w; crowd.setMap(map); },
    // Pro Bild aufrufen. Legt Figuren an, bewegt sie und räumt sie weg.
    update(dt, fighters, myId, camera, height) {
      time += dt;
      for (const c of live.values()) c.seen = false;
      ropes.begin(crowd.uniforms.uPx.value);
      for (const f of fighters) {
        let c = live.get(f.id);
        const ghost = f.ghost !== undefined;
        if (!f.alive) { if (c && !ghost) { c.seen = true; die(f.id, f.lastHit ?? {}); } continue; }
        if (!c && !(c = make(f))) continue;
        c.seen = true; c.f = f;
        const skin = skinOf(f.skin).id, slot = f.slot ?? 0;
        if (c.skin !== skin) { c.skin = skin; crowd.setBody(c.slot, meshOf(skin)); }
        if (c.gun !== slot) { if (c.gun >= 0) c.anim.change(); c.gun = slot; crowd.setGun(c.slot, gunOf(slot).mesh); }
        const v = f.view ?? f.s; c.v = v;
        c.anim.slope = slope(c, f, v, dt);
        c.anim.update(dt, f, gunOf(slot), meshOf(skin).dyn);
        const o = crowd.row(c.slot), e = crowd.extra(c.slot);
        writeMatrices(c.anim.rig, D, o, v.x, v.y, v.z, f.yaw);
        const cy = Math.cos(f.yaw), sy = Math.sin(f.yaw), m = c.anim.muzzle;
        if (f.id !== myId) {
          const q = f.muzzle ??= { x: 0, y: 0, z: 0 };
          q.x = v.x + cy * m[0] + sy * m[2]; q.y = v.y + m[1]; q.z = v.z - sy * m[0] + cy * m[2];
        }
        if (ghost !== c.ghost) { c.ghost = ghost; crowd.setGhost(c.slot, ghost); }
        if (ghost) { const q = f.ghostColor ?? 0xffc02e; D[e + 12] = lin(q >> 16); D[e + 13] = lin(q >> 8); D[e + 14] = lin(q); D[e + 15] = Math.min(1, Math.max(0, f.ghost)); }
        const h = f.s.hook;
        c.hookT = h ? (c.hookT ?? 0) + dt : 0;
        if (h && f.id !== myId) { const q = c.anim.leftHand; ropes.add(v.x + cy * q[0] + sy * q[2], v.y + q[1], v.z - sy * q[0] + cy * q[2], h.x, h.y, h.z, c.hookT, D[e + 12], D[e + 13], D[e + 14], ghost ? D[e + 15] : 0); }
        c.flash = Math.max(0, c.flash - dt * 7);
        // Spawnschutz: helle, pulsierende Hülle, solange Treffer nichts bringen
        if (f.protect !== c.protect) { c.safe = f.protect > (c.protect ?? 0) ? RULES.protect : 0; c.protect = f.protect; }
        c.safe = Math.max(0, c.safe - dt);
        const g = Math.min(1, c.safe * 5) * (0.75 + 0.25 * Math.sin(time * 16));
        D[e] = c.flash * 0.3; D[e + 1] = f.id === myId ? 0 : 1; D[e + 2] = 1; D[e + 3] = 0;
        D[e + 4] = 0.30; D[e + 5] = 0.95; D[e + 6] = 1.25; D[e + 7] = g * 0.42;
        D[e + 8] = g * 0.3; D[e + 9] = g * 1.5; D[e + 10] = g * 2.0; D[e + 11] = g;
      }
      ropes.end();
      for (const c of [...live.values()]) if (!c.seen) drop(c);
      for (let i = dead.length - 1; i >= 0; i--) if (!dead[i].burst.update(dt, D, crowd.row(dead[i].slot))) { crowd.free(dead[i].slot); dead.splice(i, 1); }
      crowd.commit(camera, dt, height);
    },
    // Weltposition von linker Hand (für Seile) und Kopf (für Namen)
    handOf(id, out = {}) { const c = live.get(id); if (!c) return null; const h = c.anim.leftHand, f = c.f, cy = Math.cos(f.yaw), sy = Math.sin(f.yaw); out.x = c.v.x + cy * h[0] + sy * h[2]; out.y = c.v.y + h[1]; out.z = c.v.z - sy * h[0] + cy * h[2]; return out; },
    animOf(id) { return live.get(id)?.anim ?? null; },
    hurt(id, dx = 0, dz = 0, k = 1) { const c = live.get(id); if (c) { c.flash = 1; c.anim.hurt(dx, dz, k); } },
    clear() { for (const d of dead) crowd.free(d.slot); dead.length = 0; for (const c of [...live.values()]) drop(c); },
    dispose() { for (const f of off) f(); crowd.dispose(); ropes.dispose(); live.clear(); dead.length = 0; },
  };
  return api;
}
