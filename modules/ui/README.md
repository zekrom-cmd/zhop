# Menü und HUD

`modules/ui/index.js` baut Startmenü, Pause, Anzeige im Spiel, Rangliste, Todes- und Endbild als DOM über dem 3D-Bild. Schriften stecken als Base64 in `fonts.js`, es wird nichts von außen geladen.

```js
import { createUI, loadSettings } from './modules/ui/index.js';
const settings = loadSettings();               // läuft auch ohne localStorage
const ui = createUI({ root, bus, settings, maps, weapons, skins, levels, features, parts });
ui.onPlay = ({ mode, name, map, slot, skin, bots, difficulty, room }) => {};   // läuft noch im Klick
ui.onResume = ui.onLeave = ui.onFullscreen = () => {};
ui.onSettings = (settings, key) => {};         // key = Name der obersten Einstellung: 'sens', 'keys', 'quality' ...
ui.show('menu' | 'game' | 'pause' | 'replay' | 'end');
ui.update(dt, { me, fighters, match, speed, camera, time, respawn, hud, input });
ui.error('Text');                              // Hinweis oben im Menü
ui.free;                                       // { x, y, w, h } in Pixeln: Fläche, die Menü oder Endtafel frei lassen
```

- `--hu-tipps` (CSS-Variable am `<html>`) = Abstand vom unteren Rand, ab dem über Tempo und Schwung Platz für Tipps ist: `#tips { bottom: var(--hu-tipps, 21%) }`. Die Kill-Meldung hält darüber Abstand.
- `update` darf zusätzlich `map` bekommen (`map.id`), wichtig online: daran hängen Kartenname und Bestzeiten.
- Lieferschein am Ende: `f.top`, `f.best`, `f.stats.{chain, walls, air, surf, flow}`. Fehlt `flow`, fehlt die Zeile „Bester Schwung“.
- Parcours: Ereignis `course` mit `delta` zeigt Vorsprung oder Rückstand, `par` einer Karte die Zielzeit. Bestzeiten je Karte liegen unter `hops.progress`.
- Vorschaubild einer Karte: Körper mit `clip` fehlen, `map.env.ground` gibt der Platte ihre Farbe, sonst Wasser.

- `levels` (optional) = `DIFFICULTIES` der Bots, sonst gelten eigene Texte mit denselben ids.
- `parts` (optional) = `{ worldModel(slot), skinModel(id, { slot }) }` für die Vorschaubilder. Ohne Angabe lädt das Modul `../weapons/world-models.js` und `../characters/portrait.js` selbst.
- `features.fps` (optional) zeigt den Schalter „Bildrate anzeigen“ (`settings.fps`).
- Online erscheint im Menü, sobald ein Ereignis `net` mit einem anderen Zustand als `off` kommt, oder mit `features.online`.
- `room` in `onPlay`: `''` = nächste offene Runde, `'NEU'` = eigener Raum, sonst der Code. Steht ein Code in der Adresse (`#K7QXM`), heißt der große Knopf „Raum K7QXM beitreten“.
- Töne: das Modul meldet `bus.emit('ui', { what })` mit `hover`, `click`, `back`, `start`, `count`.
- Ereignisse mit `replay: true` werden überall übersprungen.

Testseite ohne Hauptcode: `node tools/serve.mjs`, dann `/modules/ui/demo/index.html?state=game&case=chain`. Bilder aller Zustände: `node modules/ui/demo/shots.mjs [filter] [größe]`. Tests: `node --test modules/ui/test/*.test.mjs`.
