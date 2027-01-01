// Vereinfachte Waffen für Gegner: eine Geometrie pro Waffe, gut für Instancing.
import { MODELS } from './models/index.js';

const cache = [];
// -> { geometry, gripRight, gripLeft, muzzle, back, rise, melee, length }. Ursprung am Griff, Lauf nach -z, Punkte als [x, y, z].
export function worldModel(slot) {
  if (cache[slot]) return cache[slot];
  const { part, ...info } = MODELS[slot].buildWorld(), geometry = part.geometry();
  geometry.deleteAttribute('aSurf');
  geometry.computeBoundingBox();
  const b = geometry.boundingBox;
  return (cache[slot] = { geometry, length: b.max.z - b.min.z, ...info });
}
