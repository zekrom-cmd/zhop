// Zuschauer-Seite: das echte Spiel mit echter Karte und Grafik, aber nur Bots spielen.
// Die Technik steckt hier (Match, Zeit, Kameras), Einblendungen in hilfen.js, Bedienfeld in pult.js, Bildfolgen in film.js.
//
// URL-Parameter: seed, stufe (chillig | normal | schwitzer | gottlos | gemischt | Liste), anzahl (2 bis 16), bot (Nummer, id oder Name),
// kamera (verfolger | augen | oben | frei), zeit (Sekunden), tempo (1 = normal), pause=1, info=1 (Röntgenblick: Weg, Gegner, Zielfehler),
// karte und spielart (ids aus modules/maps und js/modes.js, sobald der Hauptcode sie mitbringt), regie=1 (Kamera sucht sich selbst was Spannendes), pult=0 (ohne Bedienfeld), grafik (niedrig | mittel | hoch), hand (kein eigener Takt, für Werkzeuge)
import { THREE, clamp, damp, lerp, wrap } from '../../../js/lib.js';
import { createStage } from '../../../js/stage.js';
import { createView } from '../../../js/view.js';
import { createFx } from '../../../js/fx.js';
import { createBus } from '../../../js/bus.js';
import * as basic from '../../../js/basic.js';
import { createMatch, levelsFor, openMap, KARTEN, SPIELARTEN, M, speedOf, logic } from './match.js';
import { createOverlay } from './hilfen.js';

const part = async (path) => { try { return await import(path); } catch (e) { console.warn(`Modul ${path} fehlt:`, e?.message ?? e); return {}; } };
const guard = (what, fn) => { try { return fn(); } catch (e) { if ((guard[what] = (guard[what] ?? 0) + 1) < 3) console.error(`${what}:`, e); } };
const FONT = '"Saira Stencil One", Impact, "Arial Black", sans-serif';

export async function createDemo({ canvas, over, query = '', onLoad = () => {} }) {
  const q = new URLSearchParams(query), num = (k, d) => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const step = (k, text) => { onLoad(k, text); return new Promise((r) => setTimeout(r, 30)); }; // kurz Luft lassen, sonst sieht man den Ladebalken nie
  await step(0.1, 'Container werden gestapelt');
  const rich = SPIELARTEN.length > 0, [gear, charMod, parcelMod, lifeMod] = await Promise.all([part('../../weapons/index.js'), part('../../characters/index.js'), rich && part('../../../js/parcel.js'), rich && part('../../../js/life.js')]);
  try { await Promise.race([document.fonts.load(`80px ${FONT}`, 'HOPS'), new Promise((r) => setTimeout(r, 2000))]); } catch { /* Ersatzschrift */ }

  const known = (list, id) => (list.find((e) => e.id === id) ?? list[0])?.id;
  const D = {
    opt: { seed: num('seed', 1), stufe: q.get('stufe') ?? 'gemischt', anzahl: clamp(num('anzahl', 8), 2, 16), karte: known(KARTEN, q.get('karte')), spielart: known(SPIELARTEN, q.get('spielart')) },
    cam: ['verfolger', 'augen', 'frei', 'oben'].includes(q.get('kamera')) ? q.get('kamera') : 'verfolger',
    tempo: clamp(num('tempo', 1), 0.05, 8), pause: q.has('pause') && q.get('pause') !== '0', sound: false, info: q.get('info') === '1', regie: q.get('regie') === '1',
    match: null, bot: null, trace: null, onChange: null, busy: false,
  };

  await step(0.35, 'Kran wird hochgefahren');
  const stage = createStage(canvas), { scene, camera, renderer } = stage;
  // Das Match meldet an raw. Bild und Ton hören auf bus und bekommen beim Spulen nichts mit.
  const bus = createBus(), raw = createBus();
  raw.on('*', (d, type) => { if (!D.busy) bus.emit(type, d); });
  const view = createView(stage), fx = createFx({ scene, camera, bus, G: () => D.match.game });
  const parcel = guard('Paket', () => parcelMod.createParcel?.({ scene, bus, fx })), life = guard('Möwen', () => lifeMod.createLife?.({ scene, bus, fx, G: () => D.match?.game }));
  const eyes = () => (D.cam === 'augen' && D.bot?.alive ? D.bot : null);
  const weaponView = guard('Waffen', () => gear.createWeaponView?.({ THREE, scene, camera, bus, me: eyes })) ?? basic.createWeaponView({ THREE, scene, camera, bus, me: { id: 'me' } });
  const chars = guard('Figuren', () => charMod.createCharacters?.({ THREE, scene, bus, worldModel: gear.worldModel })) ?? basic.createCharacters({ scene });
  fx.ropeForAll = !charMod.createCharacters;
  // Ton kostet Rechenzeit, deshalb entsteht er erst beim ersten Einschalten (vorher erlaubt ihn der Browser sowieso nicht)
  let sound = null;
  D.setSound = (on) => {
    D.sound = on;
    if (on && !sound) sound = guard('Ton', () => (gear.createSound ?? basic.createSound)({ bus, me: eyes }));
    guard('Ton', () => { if (on) { sound?.setWorld?.(D); sound?.unlock?.(); } sound?.setVolume?.(on ? 0.6 : 0); });
  };
  Object.assign(D, { stage, scene, camera, renderer, bus, fx, chars, weaponView });

  let map, world, nav;
  async function setMap(id) {
    const o = await openMap(id), light = await o.light();
    ({ map, world, nav } = o);
    Object.assign(D, { map, world, nav });
    stage.setMap(map, light, FONT); fx.setMap(map); life?.setMap(map, world);
    chars.world = world;
    for (const m of [weaponView, chars, sound]) guard('Welt', () => m?.setWorld?.({ world, map }));
  }
  await setMap(D.opt.karte);
  stage.setQuality(q.get('grafik') ?? 'mittel');
  if (stage.auto && q.has('hand')) stage.auto.wait = Infinity; // beim Filmen nie die Auflösung ändern
  await step(0.6, 'Bots ziehen sich an');

  bus.on('kill', (d) => { guard('Figur stirbt', () => chars.die?.(d.to, d)); if (d.to === D.bot?.id) { rig.by = d.from; rig.deadT = 0; } });
  bus.on('spawn', (d) => { if (d.id === D.bot?.id) rig.fresh = true; });
  bus.on('move', (d) => {
    if (d.id !== D.bot?.id) return;
    if (d.what === 'land') view.land(d.v);
    if (d.what === 'jump' || d.what === 'perfect' || d.what === 'walljump') view.jump();
  });
  bus.on('boom', (d) => { const k = 1 - Math.hypot(d.x - camera.position.x, d.y - camera.position.y, d.z - camera.position.z) / 24; if (k > 0 && D.cam === 'augen') view.shake(k * 0.75); });
  bus.on('hurt', (d) => { if (d.to === D.bot?.id && D.cam === 'augen') view.shake(clamp(d.dmg / 120, 0.1, 0.5)); });

  /* ---------------------------------------------------------------- Match */
  let acc = 0;
  D.setMatch = (o = {}) => {
    Object.assign(D.opt, o);
    D.match?.dispose();
    D.use(createMatch({ map, world, nav, rules: D.opt.spielart, bus: raw, seed: D.opt.seed, levels: levelsFor(D.opt.stufe, D.opt.anzahl) }));
  };
  // Neues Match, vorher wenn nötig die Karte umbauen
  D.start = async (o) => {
    if (o.karte && o.karte !== D.opt.karte) { D.busy = true; try { await setMap(o.karte); } finally { D.busy = false; } }
    D.setMatch(o);
  };
  // Match einlegen: ein echtes oder ein Mitschnitt aus Node (mitschnitt.js)
  D.use = (match) => {
    const keep = D.bot?.id;
    D.match = match;
    chars.clear?.();
    acc = 0; rig.fresh = true;
    for (const f of D.match.fighters) f.look = { y0: f.yaw, y1: f.yaw, p0: 0, p1: 0, ky0: 0, ky1: 0, kp0: 0, kp1: 0 };
    D.bot = D.match.fighters.find((f) => f.id === keep) ?? D.match.fighters[0];
    D.onChange?.('match');
  };
  D.find = (name) => {
    const list = D.match.fighters, n = Number(name);
    return list.find((f) => f.id === name) ?? (Number.isInteger(n) && n > 0 ? list[n - 1] : null) ?? list.find((f) => f.name.toLowerCase().includes(String(name).toLowerCase())) ?? null;
  };
  D.select = (who) => { const f = typeof who === 'object' ? who : D.find(who); if (!f || f === D.bot) return; D.bot = f; rig.fresh = true; D.onChange?.('bot'); };
  D.next = (dir) => { const l = D.match.fighters; D.select(l[(l.indexOf(D.bot) + dir + l.length) % l.length]); };
  D.setCam = (c) => { if (c === 'frei' && D.cam !== 'frei') takeFree(); D.cam = c; rig.fresh = true; view.reset(); D.onChange?.('cam'); };

  function tick() {
    for (const f of D.match.fighters) { const l = f.look; l.y0 = l.y1; l.p0 = l.p1; l.ky0 = l.ky1; l.kp0 = l.kp1; }
    D.match.tick();
    for (const f of D.match.fighters) { const l = f.look; l.y1 = f.yaw; l.p1 = f.pitch; l.ky1 = f.w?.ky ?? 0; l.kp1 = f.w?.kp ?? 0; if (f.spawnT === D.match.time) l.y0 = l.y1, l.p0 = l.p1; }
    D.trace?.push();
  }
  // Ohne Bild zu einer Stelle springen. Rückwärts heißt: dasselbe Match noch mal von vorn, es läuft ja immer gleich ab.
  D.seek = async (t, onStep) => {
    if (t < D.match.time) D.setMatch();
    const from = D.match.time;
    D.busy = true;
    let last = performance.now();
    while (D.match.time < t - 1e-6) {
      tick();
      if (onStep && performance.now() - last > 40) { onStep((D.match.time - from) / (t - from)); await new Promise((r) => setTimeout(r, 0)); last = performance.now(); }
    }
    D.busy = false;
    chars.clear?.(); acc = 0; rig.fresh = true; view.reset(); D.match.game.smooth(1);
  };

  /* -------------------------------------------------------------- Kameras */
  const V = () => new THREE.Vector3(), at = V(), dir = V(), side = V(), want = V(), eye = { yaw: 0, pitch: 0, ky: 0, kp: 0 };
  const rig = { fresh: true, yaw: 0, pitch: 0, y: 0, dist: 4.4, reach: 4.4, deadT: 0, by: null, x: 0, z: 0, high: 24, lift: 0, ox: 0, oy: 0, held: 0 };
  D.rig = rig;
  const free = D.free = { x: 0, y: 12, z: 22, yaw: 0, pitch: -0.4, vx: 0, vy: 0, vz: 0, pace: 1, keys: { f: 0, r: 0, u: 0, fast: false } };
  const takeFree = () => { const e = new THREE.Euler().setFromQuaternion(camera.quaternion, 'YXZ'); Object.assign(free, { x: camera.position.x, y: camera.position.y, z: camera.position.z, yaw: e.y, pitch: clamp(e.x, -1.5, 1.5), vx: 0, vy: 0, vz: 0 }); };
  // Maus ziehen: in der freien Kamera umsehen, beim Verfolgen um den Bot herumgehen (dreht nach einer Weile von selbst zurück)
  D.drag = (dx, dy) => {
    if (D.cam === 'frei') { free.yaw += dx * 0.0035; free.pitch = clamp(free.pitch + dy * 0.0035, -1.5, 1.5); }
    else if (D.cam === 'verfolger') { rig.ox += dx * 0.006; rig.oy = clamp(rig.oy + dy * 0.004, -1.2, 0.8); rig.held = 2.5; }
  };
  D.zoom = (d) => {
    if (D.cam === 'oben') rig.high = clamp(rig.high * (d > 0 ? 1.15 : 0.87), 12, 80);
    else if (D.cam === 'verfolger') rig.reach = clamp(rig.reach * (d > 0 ? 1.12 : 0.89), 2.2, 14);
    else if (D.cam === 'frei') free.pace = clamp(free.pace * (d > 0 ? 0.85 : 1.18), 0.2, 4);
  };
  const setNear = (n) => { if (Math.abs(camera.near - n) > 0.01) { camera.near = n; camera.updateProjectionMatrix(); } };

  // Verfolger: hängt hinter dem Kopf und dreht sich etwas träge mit. So sieht man an der Figur, wie sie sich dreht.
  function chase(dt, f) {
    const v = f.view, head = v.y + v.h * 0.88;
    if (rig.fresh) { rig.x = v.x; rig.z = v.z; rig.yaw = eye.yaw; rig.pitch = eye.pitch * 0.5; rig.y = head; rig.deadT = rig.ox = rig.oy = 0; }
    if (f.alive) {
      rig.yaw += wrap(eye.yaw - rig.yaw) * (1 - Math.exp(-6 * dt));
      rig.pitch = damp(rig.pitch, clamp(eye.pitch, -0.9, 0.8) * 0.6, 6, dt);
      rig.x = v.x; rig.z = v.z;
    } else {
      // Tot: langsam zum Sieger drehen
      rig.deadT += dt;
      const k = D.match.game.byId.get(rig.by);
      if (k?.alive && k !== f && rig.deadT > 0.35) rig.yaw += wrap(Math.atan2(v.x - k.view.x, v.z - k.view.z) - rig.yaw) * (1 - Math.exp(-3 * dt));
      rig.pitch = damp(rig.pitch, -0.12, 3, dt);
    }
    if (!D.pause && (rig.held -= dt) < 0) { rig.ox = damp(wrap(rig.ox), 0, 3, dt); rig.oy = damp(rig.oy, 0, 3, dt); }
    rig.y = Math.abs(rig.y - head) > 5 ? head : damp(rig.y, head, 11, dt);
    at.set(rig.x, rig.y, rig.z);
    // Ist hinter ihm kein Platz, geht die Kamera höher und schaut ihm über den Helm
    const yaw = rig.yaw + rig.ox, room = (lift) => {
      const pit = clamp(rig.pitch - 0.17 + rig.oy + lift, -1.5, 1.2), cp = Math.cos(pit);
      dir.set(-Math.sin(yaw) * cp, Math.sin(pit), -Math.cos(yaw) * cp); side.set(Math.cos(yaw), 0, -Math.sin(yaw));
      want.copy(dir).multiplyScalar(-rig.reach).addScaledVector(side, 0.55); want.y += 0.25;
      const l = want.length(), R = world.ray(at.x, at.y, at.z, want.x / l, want.y / l, want.z / l, l + 0.3);
      rig.full = l; rig.pit = pit;
      return R.brush ? clamp(R.t - 0.25, 0.1, l) : l;
    };
    const need = Math.min(2.6, rig.reach * 0.7);
    let best = 0, most = -1;
    for (const lift of [0, -0.35, -0.7, -1.05, -1.35]) { const r = room(lift); if (r > most + 0.2) { most = r; best = lift; } if (r >= need) break; }
    rig.lift = rig.fresh ? best : damp(rig.lift, best, best < rig.lift ? 9 : 2.5, dt);
    const r = room(rig.lift);
    rig.dist = r < rig.dist || rig.fresh ? r : damp(rig.dist, r, 4, dt);
    camera.position.copy(at).addScaledVector(want, rig.dist / rig.full);
    camera.rotation.set(rig.pit, yaw, 0);
    stage.setFov(80); setNear(0.05);
  }
  function eyesView(dt, f) {
    if (rig.fresh) view.reset();
    // Stirbt er, übernimmt der Verfolger genau hier
    rig.x = f.view.x; rig.z = f.view.z; rig.y = f.view.y + f.view.h * 0.88; rig.yaw = eye.yaw; rig.pitch = eye.pitch * 0.5; rig.dist = 0.1; rig.lift = 0;
    const W = logic.WEAPONS[f.slot], a = f.ads ?? 0, zoom = weaponView.zoom ?? lerp(1, W?.zoom ?? 1, a * a * (3 - 2 * a));
    view.update(dt, f, eye.yaw, eye.pitch, { fov: 105, zoom, kick: { yaw: eye.ky, pitch: eye.kp }, shake: 0.6 });
    setNear(0.05);
  }
  // Draufsicht: Alles, was höher als gut vier Meter über dem Bot liegt, wird weggeschnitten. So sieht man auch in die Halle.
  function top(dt, f) {
    const v = f.view;
    if (rig.fresh) { rig.x = v.x; rig.z = v.z; rig.y = v.y; }
    rig.x = damp(rig.x, v.x, 6, dt); rig.z = damp(rig.z, v.z, 6, dt); rig.y = damp(rig.y, v.y, 5, dt);
    camera.position.set(rig.x, rig.y + rig.high, rig.z); camera.rotation.set(-Math.PI / 2, 0, 0);
    stage.setFov(80); setNear(Math.max(0.05, rig.high - 4.4));
  }
  function freeView(dt) {
    const k = free.keys, sp = (k.fast ? 34 : 13) * free.pace, cp = Math.cos(free.pitch), sy = Math.sin(free.yaw), cy = Math.cos(free.yaw);
    const wx = (-sy * cp * k.f + cy * k.r) * sp, wy = (Math.sin(free.pitch) * k.f + k.u) * sp, wz = (-cy * cp * k.f - sy * k.r) * sp;
    free.vx = damp(free.vx, wx, 9, dt); free.vy = damp(free.vy, wy, 9, dt); free.vz = damp(free.vz, wz, 9, dt);
    const lo = map.min, hi = map.max;
    free.x = clamp(free.x + free.vx * dt, lo[0] - 35, hi[0] + 35); free.y = clamp(free.y + free.vy * dt, map.water ? -1 : lo[1] + 0.5, 70); free.z = clamp(free.z + free.vz * dt, lo[2] - 35, hi[2] + 35);
    camera.position.set(free.x, free.y, free.z); camera.rotation.set(free.pitch, free.yaw, 0);
    stage.setFov(95); setNear(0.05);
  }

  // Regie: Wer gerade kämpft und schnell ist, ist spannend. Nicht zu oft umschneiden.
  let cut = 0;
  function direct(dt) {
    cut -= dt;
    const score = (f) => { if (!f.alive) return -5; const b = D.match.bot(f.id); return (b.mode === 'fight' ? 4 : b.target ? 2 : 0) + speedOf(f.s) * 0.12 + Math.min(3, f.streak) * 0.7 + (D.match.time - f.hitT < 1 ? 1 : 0); };
    if (cut > 0 && !(D.bot && !D.bot.alive && D.match.time - D.bot.deadT > 1.1)) return;
    let best = D.bot, s = score(D.bot) + 1.5;
    for (const f of D.match.fighters) if (score(f) > s) { s = score(f); best = f; }
    if (best !== D.bot) { D.select(best); cut = 5; } else cut = 0.6;
  }

  /* ------------------------------------------------------------ Ein Bild */
  const overlay = createOverlay({ canvas: over, camera, D, M, speedOf, logic });
  D.overlay = overlay;
  // dt: echte Sekunden. blind: alles bewegen, aber nicht zeichnen (für Bildfolgen)
  D.advance = (dt, blind = false) => {
    if (D.busy) return; // beim Spulen bleibt das letzte Bild stehen
    const sim = D.pause ? 0 : dt * D.tempo;
    acc += sim;
    let n = Math.floor(acc / M.tick + 1e-9);
    if (n > 24 * Math.max(1, D.tempo)) { n = Math.ceil(24 * Math.max(1, D.tempo)); acc = n * M.tick; } // Rechner kommt nicht nach
    for (let i = 0; i < n; i++) tick();
    acc = Math.max(0, acc - n * M.tick);
    const a = clamp(acc / M.tick, 0, 1), G = D.match.game;
    G.smooth(a);
    if (D.regie && sim) direct(dt);
    const f = D.bot, l = f.look;
    eye.yaw = l.y0 + wrap(l.y1 - l.y0) * a; eye.pitch = lerp(l.p0, l.p1, a); eye.ky = lerp(l.ky0, l.ky1, a); eye.kp = lerp(l.kp0, l.kp1, a);
    const step = Math.max(sim, 1e-5), mine = eyes();
    if (D.cam === 'frei') freeView(dt); else if (D.cam === 'oben') top(rig.fresh ? 1 : sim || dt * 0.5, f); else if (mine) eyesView(step, f); else chase(step, f);
    rig.fresh = false;
    camera.updateMatrixWorld();
    // Auch die Figuren zwischen zwei Ticks weich drehen, sonst zittert in Zeitlupe die Seite statt der Bot
    for (const o of G.fighters) { const k = o.look; o.yaw = k.y0 + wrap(k.y1 - k.y0) * a; o.pitch = lerp(k.p0, k.p1, a); }
    // Klebt die Kamera im Kopf des Verfolgten, wird er wie in der eigenen Sicht weggelassen
    guard('Figuren', () => chars.update(step, G.fighters, mine?.id ?? (D.cam === 'verfolger' && f.alive && rig.dist < 0.8 ? f.id : null), camera, canvas.height));
    guard('Waffen', () => weaponView.update(step, mine, G.fighters));
    guard('Effekte', () => fx.update(step, mine, !!mine));
    guard('Paket', () => parcel?.update(step, G, mine)); guard('Möwen', () => life?.update(sim, stage.time));
    if (D.sound && sound) guard('Ton', () => {
      const s = f.s, on = mine && sim; sound.listener?.(camera.position.x, camera.position.y, camera.position.z, camera.rotation.y);
      sound.loops?.({ speed: on ? speedOf(s) : 0, sliding: !!on && s.sliding, wallrun: !!on && !!s.run, hook: !!on && !!s.hook, ground: !on || s.ground });
    });
    for (const o of G.fighters) { o.yaw = o.look.y1; o.pitch = o.look.p1; }
    if (blind) return;
    stage.render(step);
    if (mine) guard('Waffe zeichnen', () => weaponView.render?.(renderer));
    overlay.draw();
  };

  // Ein Stück weiter, obwohl Pause ist
  D.step = (dt) => { const { pause, tempo } = D; D.pause = false; D.tempo = 1; D.advance(dt); D.pause = pause; D.tempo = tempo; };

  D.setMatch();
  if (q.has('bot')) D.select(q.get('bot'));
  if (num('zeit', 0) > 0) await D.seek(num('zeit', 0), (k) => onLoad(0.6 + 0.35 * k, 'Match wird vorgespult'));
  onLoad(1);
  return D;
}
