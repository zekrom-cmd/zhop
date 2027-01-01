// Vorberechnete Wegenetze, Schlüssel ist map.id. Schreibt tools/bake.mjs.
export const NAVS = {
  "bahnhof": () => import('./bahnhof.nav.js'),
  "freibad": () => import('./freibad.nav.js'),
  "gipfel": () => import('./gipfel.nav.js'),
  "kinderzimmer": () => import('./kinderzimmer.nav.js'),
  "kranplatz": () => import('./kranplatz.nav.js'),
  "nachtschicht": () => import('./nachtschicht.nav.js'),
  "tempel": () => import('./tempel.nav.js'),
};
