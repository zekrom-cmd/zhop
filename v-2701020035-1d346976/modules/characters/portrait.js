// Eine einzelne Figur als normales three-Objekt, zum Beispiel für Porträts im Menü.
import { THREE } from '../../js/lib.js';
import { newState } from '../../js/move.js';
import { NB, writeMatrices } from './rig.js';
import { Animator } from './pose.js';
import { meshOf, gunOf } from './models.js';

// Steht am Ursprung, schaut nach -z, 1,86 m hoch. o.slot = Waffe (null = ohne), o.yaw = Drehung, o.pitch = Blick
export function skinModel(id, o = {}) {
  const slot = o.slot === undefined ? 0 : o.slot, gun = slot === null ? null : gunOf(slot), a = new Animator();
  const s = newState(0, 0, 0); s.ground = true;
  const f = { s, view: null, yaw: 0, pitch: o.pitch ?? 0, ads: 0, slot: slot ?? 0 };
  for (let i = 0; i < 60; i++) a.update(1 / 30, f, gun, meshOf(id).dyn);
  const m = new Float32Array(NB * 12); writeMatrices(a.rig, m, 0, 0, 0, 0, o.yaw ?? 0);
  const src = [meshOf(id), ...(gun ? [gun.mesh] : [])], n = src.reduce((x, c) => x + c.count, 0);
  const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
  let j = 0;
  for (const c of src) for (let i = 0; i < c.count; i++, j++) {
    const b = c.meta[i * 4] * 12, x = c.pos[i * 3], y = c.pos[i * 3 + 1], z = c.pos[i * 3 + 2], u = c.nor[i * 4] / 127, v = c.nor[i * 4 + 1] / 127, w = c.nor[i * 4 + 2] / 127;
    const ao = 0.55 + 0.45 * c.meta[i * 4 + 2] / 255, g = 1 + c.col[i * 4 + 3] / 255 * 0.8;
    for (let r = 0; r < 3; r++) {
      pos[j * 3 + r] = m[b + r * 4] * x + m[b + r * 4 + 1] * y + m[b + r * 4 + 2] * z + m[b + r * 4 + 3];
      nor[j * 3 + r] = m[b + r * 4] * u + m[b + r * 4 + 1] * v + m[b + r * 4 + 2] * w;
      col[j * 3 + r] = Math.min(1, (c.col[i * 4 + r] / 255) ** 2.2 * ao * g);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3)); geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mesh = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ vertexColors: true }));
  mesh.name = 'Figur';
  const group = new THREE.Group(); group.add(mesh);
  return group;
}
