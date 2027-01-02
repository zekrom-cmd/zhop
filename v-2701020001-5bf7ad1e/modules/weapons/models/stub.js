// Einfaches Ersatzmodell, solange ein Modell noch fehlt. Zeigt, was jedes Modell liefern muss.
import { THREE } from '../../../js/lib.js';
import { Part, PAL, SURF, node } from '../kit.js';

export function stub({ col = PAL.yellow, len = 0.5, two = true } = {}) {
  const root = new THREE.Group();
  const body = new Part('body');
  body.prof([[-0.22, 0.02], [-0.22, 0.09], [len * 0.6, 0.09], [len * 0.6, 0.03], [0.05, 0.02], [0.02, -0.08], [-0.04, -0.08], [-0.02, 0.02]], 0.05, { col });
  body.tube(len * 0.5, 0.012, { f: len * 0.58, y: 0.065, hole: 0.007 });
  root.add(body.mesh());
  const mag = new Part('mag');
  mag.box(0.05, 0.13, 0.026, { f: 0.09, y: -0.05, col: PAL.dark });
  const bolt = new Part('bolt');
  bolt.box(0.06, 0.02, 0.02, { f: 0.02, y: 0.08, x: 0.03, col: PAL.steel, surf: SURF.metall });
  const m = mag.mesh(), b = bolt.mesh();
  root.add(m, b);
  const points = {
    gripR: node(0, -0.03, 0, -14), gripL: node(len * 0.42, 0.03), muzzle: node(len * 1.08, 0.065),
    eject: node(0.03, 0.08, 0.03), sight: node(-0.05, 0.12), magHand: node(0.09, -0.08), boltHand: node(0.02, 0.08, 0.04),
  };
  for (const k of ['gripR', 'gripL', 'muzzle', 'eject', 'sight']) root.add(points[k]);
  m.add(points.magHand); b.add(points.boltHand);
  if (!two) points.gripL = null;
  return { root, parts: { mag: m, bolt: b }, points, travel: { bolt: 0.05 }, hold: { x: 0.15, y: -0.15, z: -0.34, ads: 0.2 } };
}

// Vereinfachtes Modell für Gegner
export function stubWorld({ col = PAL.yellow, len = 0.5, two = true, melee = false } = {}) {
  const p = new Part('world');
  p.box(len * 0.9 + 0.2, 0.08, 0.05, { f: len * 0.25, y: 0.05, col }).box(0.05, 0.12, 0.04, { f: 0, y: -0.03, col: PAL.dark }).tube(len * 0.4, 0.014, { f: len * 0.7, y: 0.06, n: 6 });
  return { part: p, gripRight: [0, -0.02, 0], gripLeft: two ? [0, 0.03, -len * 0.42] : null, muzzle: [0, 0.06, -len * 1.1], back: 0.04, rise: 0.06, melee };
}
