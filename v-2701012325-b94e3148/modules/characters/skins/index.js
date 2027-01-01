// Alle Skins. Jeder liegt in einer eigenen Datei und baut sich aus dem Baukasten in ../kit.js.
// Die Reihenfolge ist die im Menü, der erste ist die Vorgabe.
import worker from './worker.js';
import rabbit from './rabbit.js';
import shark from './shark.js';
import robot from './robot.js';
import pirate from './pirate.js';
import duck from './duck.js';
import ninja from './ninja.js';
import astronaut from './astronaut.js';
import skeleton from './skeleton.js';
import captain from './captain.js';
import frog from './frog.js';
import knight from './knight.js';
import diver from './diver.js';
import box from './box.js';
import welder from './welder.js';
import firework from './firework.js';
import gold from './gold.js';

export const SKINS = [worker, rabbit, shark, robot, pirate, duck, ninja, astronaut, skeleton, captain, frog, knight, diver, box, welder, firework, gold];
const byId = new Map(SKINS.map((s) => [s.id, s]));
// id oder Nummer in der Liste
export const skinOf = (id) => byId.get(id) ?? SKINS[Number.isFinite(+id) ? Math.abs(Math.floor(+id)) % SKINS.length : 0];
// Nur für die Entwicklung: Skin nachträglich anmelden
export function register(s) { if (!byId.has(s.id)) { SKINS.push(s); byId.set(s.id, s); } }
