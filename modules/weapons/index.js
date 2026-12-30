// Waffen, Effekte und Sound. Aufbau und Schnittstellen: README.md in diesem Ordner.
import { THREE } from '../../js/lib.js';
import { lightOf } from '../../js/light.js';
import { createHand } from './hand.js';
import { createFx } from './fx/index.js';
import { TIMING } from './timing.js';

export { WEAPONS, newWeapons, refill, tick, hudInfo, spreadOf, falloff, leadTime, eyeOf } from './logic.js';
export { worldModel } from './world-models.js';
export { createSound } from './sound/index.js';

// Bild: Waffe in der Hand und alle Effekte in der Welt.
// { scene, camera, bus, me, world, map, moves }  me = Kämpfer oder () => Kämpfer. world und map lassen sich mit setWorld() tauschen.
// moves: true zeichnet auch Staub, Ringe, Fahrtwind und Kette aus fx/moves.js. Im Spiel macht das js/fx.js.
export function createWeaponView({ scene, camera, bus, me, world = null, map = null, moves = false }) {
  const my = () => (typeof me === 'function' ? me() : me);
  let W = world, list = [];
  const L = map ? lightOf(map) : undefined, sun = map?.sun;
  const fx = createFx({ scene, world: () => W, moves });
  const hand = createHand({ camera, sun, light: L, world: () => W });
  fx.guns.muzzle = (out) => hand.muzzle(out);
  const from = new THREE.Vector3(), dir = new THREE.Vector3(), byId = (id) => list.find((f) => f.id === id);
  // Hülsen: Das Sturmgewehr wirft sofort aus, Schrotflinte und Sniper erst, wenn beim Repetieren der Verschluss hinten ist
  const pump = TIMING.shotgun.cycle, bolt = TIMING.sniper.cycle, EJECT = [0, pump.at + pump.dur * 0.4, bolt.at + bolt.dur * 0.46];
  let brass = []; // [Sekunden bis zum Auswurf, slot]

  // Wo beginnt der Schuss im Bild? Bei dir an der Mündung in der Hand, bei anderen an ihrer Waffe.
  function start(ev, own) {
    const f = own ? my() : byId(ev.id), r = ev.rays[0];
    if (ev.v) dir.set(ev.dx, ev.dy, ev.dz);
    else if (r) dir.set(r.x - ev.ox, r.y - ev.oy, r.z - ev.oz).normalize();
    else if (f) dir.set(-Math.sin(f.yaw) * Math.cos(f.pitch), Math.sin(f.pitch), -Math.cos(f.yaw) * Math.cos(f.pitch));
    if (own) return hand.muzzle(from);
    if (f?.muzzle) return from.set(f.muzzle.x, f.muzzle.y, f.muzzle.z);
    return from.set(ev.ox + dir.x * 0.7 - dir.z * 0.22, ev.oy - 0.22 + dir.y * 0.7, ev.oz + dir.z * 0.7 + dir.x * 0.22);
  }

  const off = [
    bus.on('shot', (e) => {
      const own = e.id === my()?.id;
      if (own) { hand.on('shot', e); if (e.slot in EJECT) brass.push([EJECT[e.slot], e.slot]); }
      start(e, own);
      if (e.v) fx.boom.launch(e, from, own);
      if (e.slot !== 4 || e.rays.length) fx.guns.shot(e, from, dir, own);
    }),
    bus.on('boom', (e) => { fx.boom.boom(e, e.id === my()?.id); if (!e.replay) hand.on('boom', e); }),
    bus.on('hit', (e) => { if (!e.tags?.includes('self')) fx.body.hit(e, e.from === my()?.id, e.to === my()?.id); }),
    bus.on('hurt', (e) => { if (e.to === my()?.id) hand.on('hurt', e); }),
    bus.on('kill', (e) => { fx.body.kill(e, byId(e.to), e.from === my()?.id); if (e.to === my()?.id) hand.on('die', e); }),
    bus.on('move', (e) => { fx.moves?.event(e, e.id === my()?.id); if (e.id === my()?.id) hand.on('move', e); }),
    ...['reload', 'switch', 'dry', 'swing', 'spawn'].map((t) => bus.on(t, (e) => {
      if (e.id !== my()?.id) return;
      hand.on(t, e);
      if (t === 'switch' || t === 'spawn') brass = []; // wer vorher wechselt, behält die Hülse
    })),
  ];

  const view = {
    hand, fx, viewKick: hand.kick,
    get scope() { return hand.scope; },          // 0..1, ab 0,3 kein Fadenkreuz zeichnen
    get zoom() { return hand.zoom; },            // 1 = normal, 0,24 = Zielfernrohr. Auch als Faktor für die Maus gut
    fov(deg) { return Math.atan(Math.tan(deg * Math.PI / 360) * hand.zoom) * 360 / Math.PI; }, // Sichtfeld samt Zoom
    setWorld(o) { if (o.world) W = o.world; if (o.map) hand.setLight?.(o.map.sun, lightOf(o.map)); fx.P.clear(); },
    // einmal pro Bild, nachdem die Kamera steht
    update(dt, m = my(), fighters = list) {
      list = fighters;
      if (m) hand.update(dt, m);
      for (const b of brass) if ((b[0] -= dt) <= 0 && m) { hand.eject(from, dir); fx.guns.casing(from, dir, b[1]); }
      brass = brass.filter((b) => b[0] > 0);
      fx.moves?.fighters(dt, fighters, m?.id);
      fx.update(dt, camera);
    },
    render(renderer) { if (my()?.alive !== false) hand.render(renderer); },
    dispose() { for (const f of off) f(); fx.P.dispose(); },
  };
  return view;
}
