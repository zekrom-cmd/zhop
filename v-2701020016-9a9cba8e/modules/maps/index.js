// Alle weiteren Maps. load() gibt { buildMap }, light() das vorberechnete Licht { BAKE, COUNT }.
// group: Abschnitt im Menü ('kampf' | 'parcours'). info: ein Satz fürs Menü. par: Zielzeit in Sekunden, nur bei Parcours. ghost: Vorläufer aus dem Löser, optional.
export const MAPS = [
  { id: 'freibad', name: 'Freibad', mode: 'ffa', group: 'kampf', info: 'Vom Rutschenturm mit Schwung ins leere Sportbecken.', load: () => import('./freibad.js'), light: () => import('./freibad.bake.js') },
  { id: 'bahnhof', name: 'Bahnhof', mode: 'ffa', group: 'kampf', info: 'Surf übers Hallendach, der nächste Zug kommt eh nicht.', load: () => import('./bahnhof.js'), light: () => import('./bahnhof.bake.js') },
  { id: 'nachtschicht', name: 'Nachtschicht', mode: 'ffa', group: 'kampf', info: 'Über den Dächern der Stadt, wenn alle schlafen.', load: () => import('./nachtschicht.js'), light: () => import('./nachtschicht.bake.js') },
  { id: 'gipfel', name: 'Gipfelstation', mode: 'ffa', group: 'kampf', info: 'Skisprung, Halfpipe und Eishöhle im Abendrot.', load: () => import('./gipfel.js'), light: () => import('./gipfel.bake.js') },
  { id: 'kinderzimmer', name: 'Kinderzimmer', mode: 'ffa', group: 'kampf', info: 'Du bist das Spielzeug und das Bett ist ein Hochhaus.', load: () => import('./kinderzimmer.js'), light: () => import('./kinderzimmer.bake.js') },
  { id: 'tempel', name: 'Tempelschlucht', mode: 'ffa', group: 'kampf', info: 'Stufentempel, Schlucht und ein Fluss zum Flitschen.', load: () => import('./tempel.js'), light: () => import('./tempel.bake.js') },
  { id: 'wolkenlauf', name: 'Wolkenlauf', mode: 'parkour', group: 'parcours', par: 60, info: 'Parcours über den Wolken, von Insel zu Insel.', load: () => import('./wolkenlauf.js'), light: () => import('./wolkenlauf.bake.js'), ghost: () => import('./wolkenlauf.ghost.js') },
  { id: 'neonwelle', name: 'Neonwelle', mode: 'parkour', group: 'parcours', par: 58, info: 'Surf-Strecke in den Sonnenuntergang.', load: () => import('./neonwelle.js'), light: () => import('./neonwelle.bake.js'), ghost: () => import('./neonwelle.ghost.js') },
];
