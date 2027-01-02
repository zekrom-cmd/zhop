// Welche Karten online gehen: der Kranplatz und alles mit mode 'ffa' aus modules/maps. Neue Karten dort sind von selbst dabei.
// Die Pfade in import() stehen als feste Texte da, damit auch der Bündler für den Worker sie findet. Fehlt der Ordner, bleibt der Kranplatz.
import { World } from '../../../js/world.js';
import { navFor } from '../../bots/index.js';

const HOME = { id: 'kranplatz', mode: 'ffa', load: () => import('../../../js/map.js') };
const NACHT = { id: 'nacht', mode: 'ffa', load: () => import('../../../js/night.js') };
const more = () => import('../../maps/index.js').then((m) => [NACHT, ...m.MAPS], () => [NACHT]);
export const mapIds = async () => [HOME, ...await more()].filter((m) => m.mode === 'ffa').map((m) => m.id);
const find = async (id) => (id === HOME.id ? null : (await more()).find((m) => m.id === id && m.mode === 'ffa')) ?? HOME;

// Fertig gebaute Karten ändern sich nicht mehr, deshalb teilen sich alle Räume Körper und Wegenetz (Bauen dauert rund eine halbe Sekunde)
const built = new Map();

async function build(entry) {
  const map = (await entry.load()).buildMap();
  map.id = entry.id;
  const world = new World(map.solids, map.water?.y);
  return { mapId: entry.id, map, world, nav: await navFor(map, world) }; // vorberechnet, falls es eine Datei gibt, mit allen Tricks
}

// -> { mapId, map, world, nav } für new Match(). Unbekannt oder kaputt: Kranplatz.
export async function loadMap(id) {
  const entry = await find(id);
  if (!built.has(entry.id)) built.set(entry.id, build(entry).catch((e) => {
    console.error(`Karte ${entry.id}:`, e);
    if (entry === HOME) { built.delete(HOME.id); throw e; }
    return loadMap(HOME.id);
  }));
  return built.get(entry.id);
}
