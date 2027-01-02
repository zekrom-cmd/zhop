// Einfache Platzhalter-Waffen, bis modules/weapons/world-models.js da ist. Gleiche Felder:
// Ursprung am Pistolengriff, Lauf nach -z, y oben.
import { createKit, compile } from './kit.js';

const pal = { body: 0x39434c, dark: 0x20262b, wood: 0xa8693a, red: 0xe04a2f, steel: 0x9aa6ad, yellow: 0xf4a81d };
const SPEC = [
  { gripRight: [0, 0, 0], gripLeft: [0, 0.055, -0.27], muzzle: [0, 0.095, -0.56], back: 0.035, rise: 0.05, build(k) {
    k.box(0.05, 0.085, 0.30, { at: [0, 0.075, -0.10], b: 0.012, col: 'body' }); k.box(0.036, 0.11, 0.05, { at: [0, -0.01, 0.012], rot: [-16, 0, 0], b: 0.01, col: 'dark' });
    k.box(0.036, 0.13, 0.06, { at: [0, -0.005, -0.115], rot: [14, 0, 0], b: 0.01, col: 'yellow' }); k.box(0.04, 0.085, 0.14, { at: [0, 0.05, 0.13], b: 0.014, col: 'dark' });
    k.box(0.044, 0.055, 0.16, { at: [0, 0.08, -0.31], b: 0.012, col: 'yellow' }); k.cyl(0.014, 0.014, 0.17, { at: [0, 0.095, -0.47], rot: [90, 0, 0], n: 6, col: 'dark' }); k.box(0.026, 0.035, 0.09, { at: [0, 0.135, -0.08], b: 0.008, col: 'dark' });
  } },
  { gripRight: [0, 0, 0], gripLeft: [0, 0.05, -0.27], muzzle: [0, 0.09, -0.5], back: 0.09, rise: 0.16, build(k) {
    k.box(0.056, 0.085, 0.24, { at: [0, 0.075, -0.06], b: 0.014, col: 'body' }); k.box(0.04, 0.10, 0.05, { at: [0, -0.005, 0.02], rot: [-20, 0, 0], b: 0.012, col: 'wood' }); k.box(0.044, 0.08, 0.17, { at: [0, 0.04, 0.14], rot: [12, 0, 0], b: 0.014, col: 'wood' });
    k.cyl(0.022, 0.022, 0.32, { at: [0, 0.095, -0.33], rot: [90, 0, 0], n: 6, col: 'dark' }); k.box(0.056, 0.05, 0.15, { at: [0, 0.055, -0.27], b: 0.014, col: 'wood' });
  } },
  { gripRight: [0, 0, 0], gripLeft: [0, 0.055, -0.25], muzzle: [0, 0.09, -0.80], back: 0.10, rise: 0.14, build(k) {
    k.box(0.05, 0.08, 0.32, { at: [0, 0.07, -0.08], b: 0.012, col: 'steel' }); k.box(0.036, 0.10, 0.05, { at: [0, -0.005, 0.012], rot: [-16, 0, 0], b: 0.01, col: 'dark' }); k.box(0.042, 0.10, 0.18, { at: [0, 0.045, 0.15], b: 0.014, col: 'steel' });
    k.cyl(0.013, 0.013, 0.52, { at: [0, 0.09, -0.50], rot: [90, 0, 0], n: 6, col: 'dark' }); k.cyl(0.024, 0.024, 0.055, { at: [0, 0.09, -0.77], rot: [90, 0, 0], n: 6, col: 'dark' }); k.cyl(0.028, 0.028, 0.20, { at: [0, 0.155, -0.08], rot: [90, 0, 0], n: 8, col: 'dark' });
  } },
  { gripRight: [0, 0, 0], gripLeft: [-0.02, 0.02, -0.20], muzzle: [0, 0.12, -0.52], back: 0.12, rise: 0.16, build(k) {
    k.cyl(0.066, 0.066, 0.80, { at: [0, 0.12, -0.10], rot: [90, 0, 0], n: 8, b: 0.01, col: 'red' }); k.cyl(0.078, 0.078, 0.07, { at: [0, 0.12, -0.49], rot: [90, 0, 0], n: 8, b: 0.012, col: 'dark' }); k.cyl(0.078, 0.078, 0.07, { at: [0, 0.12, 0.27], rot: [90, 0, 0], n: 8, b: 0.012, col: 'dark' });
    k.box(0.036, 0.10, 0.05, { at: [0, 0.0, 0.01], rot: [-14, 0, 0], b: 0.01, col: 'dark' }); k.box(0.034, 0.08, 0.04, { at: [-0.01, 0.02, -0.20], b: 0.01, col: 'dark' });
  } },
  { gripRight: [0, 0, 0], gripLeft: null, muzzle: [0, 0.0, -0.45], back: 0, rise: 0, melee: true, build(k) {
    k.box(0.034, 0.045, 0.42, { at: [0, 0, -0.10], b: 0.012, col: 'red' }); k.box(0.04, 0.10, 0.08, { at: [0, 0.03, -0.34], b: 0.014, col: 'steel' }); k.box(0.04, 0.045, 0.10, { at: [0, 0.075, -0.42], b: 0.012, col: 'steel' }); k.box(0.04, 0.04, 0.09, { at: [0, -0.005, -0.42], b: 0.012, col: 'steel' });
  } },
];
const cache = [];
export function placeholder(slot) {
  if (!SPEC[slot]) slot = 0; // unbekannt, etwa von einem neueren Mitspieler
  if (!cache[slot]) { const k = createKit(pal); k.on('weapon'); SPEC[slot].build(k); cache[slot] = { ...SPEC[slot], mesh: compile(k) }; }
  return cache[slot];
}
