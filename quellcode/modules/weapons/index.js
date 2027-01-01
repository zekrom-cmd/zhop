// Waffen, Effekte und Sound. Aufbau und Schnittstellen: README.md in diesem Ordner.
import { THREE } from '../../js/lib.js';
import { lightOf } from '../../js/light.js';
import { createHand } from './hand.js';
import { createFx } from './fx/index.js';
import { makeEnv, compileHand, drawOnce, airOf } from './kit.js';
import { TIMING } from './timing.js';
import { valid } from './check.js';

export { WEAPONS, newWeapons, refill, tick, hudInfo, spreadOf, falloff, leadTime, eyeOf } from './logic.js';
export { prepare } from './hand.js';
export { worldModel } from './world-models.js';
export { createSound } from './sound/index.js';

// Bild: Waffe in der Hand und alle Effekte in der Welt.
// { scene, camera, bus, me, world, map, moves }  me = Kämpfer oder () => Kämpfer. world und map lassen sich mit setWorld() tauschen.
// moves: true zeichnet auch Staub, Ringe, Fahrtwind und Kette aus fx/moves.js. Im Spiel macht das js/fx.js.
export function createWeaponView({ scene, camera, bus, me, world = null, map = null, moves = false }) {
  const my = () => (typeof me === 'function' ? me() : me);
  let W = world, M = map, list = [];
  const air = airOf(scene); // wie dunkel es ist und welche Lampen leuchten, für Hand und Effekte
  if (M) air.set(W, M);
  const fx = createFx({ scene, world: () => W, moves });
  const hand = createHand({ camera, sun: M?.sun, light: M ? lightOf(M) : undefined, world: () => W, air });
  fx.guns.muzzle = (out) => hand.muzzle(out);
  const paint = new Map(); // Splitter und Ringe in den Farben des Skins. Ohne das Figuren-Modul bleiben die Ersatzfarben
  import('../characters/skins/index.js').then(({ SKINS }) => { for (const s of SKINS) paint.set(s.id, [s.color, s.arm.accent, s.arm.sleeve, s.arm.glove]); }).catch(() => {});
  fx.body.colors = (id) => paint.get(byId(id)?.skin);
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), byId = (id) => { for (let i = 0; i < list.length; i++) if (list[i].id === id) return list[i]; };
  // Hülsen: Das Sturmgewehr wirft sofort aus, Schrotflinte und Sniper erst, wenn beim Repetieren der Verschluss hinten ist
  const pump = TIMING.shotgun.cycle, bolt = TIMING.sniper.cycle, EJECT = [0, pump.at + pump.dur * 0.4, bolt.at + bolt.dur * 0.46];
  const brass = Array.from({ length: 8 }, () => ({ wait: Infinity, slot: 0 })); // Hülsen, die noch in der Waffe stecken
  let next = 0;

  // Vorwärmen: Unter Windows kostet jedes neue Shader-Programm bis zu einer Sekunde. Darum wird schon im Menü alles nebenher übersetzt
  // und dann einmal unsichtbar gezeichnet, pro Bild ein Häppchen. Den Renderer verrät das erste Bild.
  let gpu = null, warming = warmUp();
  scene.onBeforeRender = (r) => { gpu = r; delete scene.onBeforeRender; };
  hand.scene.add(hand.arms.left.root, hand.arms.right.root); // Die Hände hängen sonst erst ab der ersten Waffe in der Szene
  function* warmUp() {
    while (!gpu || !M) yield;
    gpu.compile(scene, camera); compileHand(gpu, hand.scene, hand.cam); yield;
    while (!gpu.info.programs.every((p) => p.isReady())) yield;
    hand.scene.environment = makeEnv(gpu, M.sun, lightOf(M)); yield;
    yield* drawOnce(gpu, hand.scene, hand.cam);
    yield* drawOnce(gpu, scene, camera);
  }

  // Wo beginnt der Schuss im Bild? Bei dir an der Mündung in der Hand, bei anderen an ihrer Waffe.
  function start(ev, f, own) {
    const r = ev.rays[0];
    if (ev.v) dir.set(ev.dx, ev.dy, ev.dz);
    else if (r) dir.set(r.x - ev.ox, r.y - ev.oy, r.z - ev.oz).normalize();
    else if (f) dir.set(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
    if (own) return hand.muzzle(from);
    if (f?.muzzle) return from.set(f.muzzle.x, f.muzzle.y, f.muzzle.z);
    return from.set(ev.ox + dir.x * 0.7 - dir.z * 0.22, ev.oy - 0.22 + dir.y * 0.7, ev.oz + dir.z * 0.7 + dir.x * 0.22);
  }
  function fire(e, f, own) {
    start(e, f, own);
    if (e.v) fx.boom.launch(e, from);
    if (e.slot !== 4 || e.rays.length) fx.guns.shot(e, from, dir, own, f);
    for (const r of e.rays) if (r.foot === 'water') fx.party.bullet(r.x, r.y, r.z, e.slot);
  }
  function blast(e) { fx.boom.boom(e); if (e.foot === 'water') fx.party.rocket(e); }

  // Was andere abfeuern, kommt an, bevor die Figuren für dieses Bild stehen: Ihre Mündungen sind noch die vom Bild davor, bei einem Läufer
  // eine Handbreit daneben. Darum warten Schüsse und Explosionen in ihrer Reihenfolge bis update(). f = Schütze, falls er bis dahin verschwindet
  const queue = Array.from({ length: 96 }, () => ({ e: null, f: null }));
  let held = 0;
  function later(e) { if (held === queue.length) flush(); const q = queue[held++]; q.e = e; q.f = byId(e.id); }
  function flush() {
    const n = held; held = 0; // zuerst: Wirft einer, bleibt nichts hängen
    for (let i = 0; i < n; i++) { const q = queue[i], e = q.e, f = byId(e.id) ?? q.f; q.e = q.f = null; if (e.rays) fire(e, f, false); else blast(e); }
  }
  function drop() { while (held) { const q = queue[--held]; q.e = q.f = null; } }

  const on = (type, fn) => bus.on(type, (e) => { if (valid(type, e)) fn(e); });
  const off = [
    on('shot', (e) => {
      if (e.id !== my()?.id) { fx.guns.note(e); later(e); return; }
      hand.on('shot', e);
      if (e.slot in EJECT) { const b = brass[next++ % brass.length]; b.wait = EJECT[e.slot]; b.slot = e.slot; }
      fire(e, my(), true);
    }),
    on('boom', (e) => { if (e.id === my()?.id) blast(e); else later(e); if (!e.replay) hand.on('boom', e); }),
    on('parcel', (e) => { const own = e.id === my()?.id; fx.party.parcel(e, own ? my() : byId(e.id), own); }),
    on('flow', (e) => { if (!e.replay && e.up && e.level === 4 && e.id === my()?.id) fx.party.wreath(); }),              // Hopfenrausch
    on('ladder', (e) => { if (!e.replay && e.up && e.step >= e.of && e.id === my()?.id) fx.party.cannons(); }), // letzte Stufe
    on('hit', (e) => { if (!e.tags?.includes('self')) fx.body.hit(e, e.from === my()?.id, e.to === my()?.id); }),
    on('hurt', (e) => { if (e.to === my()?.id) hand.on('hurt', e); }),
    on('kill', (e) => { fx.body.kill(e, byId(e.to), e.from === my()?.id); if (e.to === my()?.id) hand.on('die', e); }),
    on('move', (e) => { fx.moves?.event(e, e.id === my()?.id); if (e.id === my()?.id) hand.on('move', e); }),
    ...['reload', 'switch', 'dry', 'swing', 'spawn', 'inspect', 'splash'].map((t) => on(t, (e) => {
      if (e.id !== my()?.id) return;
      hand.on(t, e);
      if (t === 'switch' || t === 'spawn') for (const b of brass) b.wait = Infinity; // wer vorher wechselt, behält die Hülse
    })),
  ];

  const view = {
    hand, fx, viewKick: hand.kick,
    get scope() { return hand.scope; },          // 0..1, ab 0,3 kein Fadenkreuz zeichnen
    get zoom() { return hand.zoom; },            // 1 = normal, 0,24 = Zielfernrohr. Auch als Faktor für die Maus gut
    fov(deg) { return Math.atan(Math.tan(deg * Math.PI / 360) * hand.zoom) * 360 / Math.PI; }, // Sichtfeld samt Zoom
    setWorld(o) {
      if (o.world) W = o.world;
      if (M || o.map) air.set(W, o.map ?? M);
      if (o.map) { M = o.map; hand.setLight(M.sun, lightOf(M)); warming = warmUp(); } // neue Karte oder andere Schatten: manche Shader entstehen neu
      fx.P.clear(); drop();
    },
    // einmal pro Bild, nachdem Kamera und Figuren stehen. Ein Sprung von Sekunden räumt nur auf: Was noch wartet, gehört zur Runde davor
    update(dt, m = my(), fighters = list) {
      list = fighters;
      if (dt > 1) drop(); else flush();
      if (m) hand.update(dt, m); else hand.rest();
      for (let i = 0; i < brass.length; i++) { const b = brass[i]; if ((b.wait -= dt) > 0) continue; b.wait = Infinity; if (m) { hand.eject(from, dir); fx.guns.casing(from, dir, b.slot); } }
      fx.moves?.fighters(dt, fighters, m?.id);
      fx.update(dt, camera);
      if (warming?.next().done) warming = null;
    },
    render(renderer) { if (my()?.alive !== false) hand.render(renderer); },
    // Ruft js/warm.js beim Laden und nach jedem Kartenwechsel: alles auf einmal, bevor das erste Bild kommt. probe = nur Shader bestellen.
    // Das Vorwärmen von oben entfällt dann, es läuft nur noch, wo js/warm.js fehlt
    warm(renderer, all, probe) {
      warming = null; delete scene.onBeforeRender;
      if (probe) compileHand(renderer, hand.scene, hand.cam); else hand.warm(renderer, all);
    },
    dispose() { for (const f of off) f(); fx.P.dispose(); fx.party.dispose(); },
  };
  return view;
}
