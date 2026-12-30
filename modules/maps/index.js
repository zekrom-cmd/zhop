// Alle weiteren Maps. load() gibt { buildMap }, light() das vorberechnete Licht { BAKE, COUNT }.
// info: ein Satz fürs Menü. par: Zielzeit in Sekunden, nur bei Parcours.
export const MAPS = [
  { id: 'freibad', name: 'Freibad', mode: 'ffa', info: 'Vom Rutschenturm mit Schwung ins leere Sportbecken.', load: () => import('./freibad.js'), light: () => import('./freibad.bake.js') },
];
