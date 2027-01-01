// Zeigt alle Helfer aus kit.js auf einer Fläche
import { createMapKit, MOVE } from '../../kit.js';
export function buildMap() {
  const k = createMapKit(3); const { B, ramp, stairs, arrows, boost, pad, rock, tree, pine, palm, chute, quarter, ring, text, parasol, spawn } = k;
  B(-40, -2, -30, 40, 0, 30, { mat: 'grass', col: 0x7cc152, cell: 1.6 });
  const mats = ['tiles', 'grass', 'snow', 'rock', 'neon', 'windows', 'ice', 'stripes', 'arrow', 'arrowBack', 'strata', 'glowArrow', 'ruin', 'bark', 'plain'];
  const cols = [0x7fd6dd, 0x7cc152, 0xf4f8fc, 0x8d8478, 0xff3d81, 0x39405c, 0xa9dcf0, 0xe04a2f, 0x2ec4d6, 0x2ec4d6, 0xe0935a, 0x59d66b, 0xd9b98a, 0x7a5a3c, 0xeef0ea];
  mats.forEach((m, i) => { B(-37 + i * 5, 0, -26, -33 + i * 5, 3, -22, { mat: m, col: cols[i], cell: 1 }); text(m, -35 + i * 5, 3.6, -22, 0, 3.6, 0.8, '#222'); });
  ramp(-36, -14, -30, -6, 0, 3, 'n', { mat: 'concrete' }); stairs(-26, -14, -21, -6, 0, 3, 'n', { mat: 'concrete' });
  arrows(-16, 0, -14, -15.5, 4, -4, 'n'); arrows(-14, 0, -8, -4, 4, -7.5, 'e'); boost(-2, -14, 2, -4, 0, 'n');
  tree(8, 0, -10); pine(14, 0, -10, 9); pine(18, 0, -10, 9, { snow: true }); palm(24, 0, -10); rock(31, 0, -10, 3, 3);
  parasol(8, 0, -2, 1.6, 2.6, MOVE.hook); ring(20, 4, 2, 3.4);
  chute([[-34, 9, 4], [-30, 8, 4], [-24, 5.5, 5], [-18, 3.5, 9], [-15, 2, 15], [-14, 1, 22]], 2.2);
  quarter('x', -6, 10, 14, 0, 4, 1); pad(20, 0, 12, 6, [30, 0, 12]);
  spawn(0, 0, 26, 0, -10);
  return { id: 'kitdemo', name: 'Baukasten', mode: 'ffa', solids: k.solids, decor: k.decor, labels: k.labels, pads: k.pads, boosts: k.boosts, spawns: k.spawns, killY: -10, min: [-40, -2, -30], max: [40, 10, 30], sun: [-0.4, 0.7, 0.5], env: { far: 'village', clouds: {}, ground: { y: -2.2, color: [0.30, 0.48, 0.18] }, sky: { ground: [0.5, 0.6, 0.5] } } };
}
