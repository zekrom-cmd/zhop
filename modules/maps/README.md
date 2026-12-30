# Weitere Maps

`index.js` exportiert `MAPS` (Format wie in der SCHNITTSTELLEN.md im Hauptordner, plus `info` fürs Menü und `par` als Zielzeit bei Parcours).
Jede Map ist eine Datei `<id>.js` mit `buildMap()` und `routes`, das Licht liegt daneben in `<id>.bake.js`.

## Was die Maps vom Hauptcode brauchen
Ist alles schon eingebaut:
1. `js/scenery.js`: Block `EXTRA` aus `patterns.js` (Fliesen, Rasen, Schnee, Fels, Neon, Eis, Pfeile ...), Nummern ab 40, kommt sich mit euren Mustern nicht in die Quere.
2. `js/stage.js`: Hat eine Map `env`, kommen Himmel, Wolken, Boden und Ferne aus `env.js` statt Hafen und Meer. Dazu `scene.fog` und `toneMappingExposure`.
3. `js/meshgen.js`: Körper mit `clip: true` sind unsichtbare Begrenzungen und werden nicht gezeichnet.
4. `js/meshgen.js`, `frame()`: Bei fast waagerechten Schrägen stand U nicht senkrecht zur Fläche, dadurch schwebten einzelne Dreiecke daneben.
5. `js/meshgen.js`: `map.low` (optional) sagt, wie tief eine Map sichtbar ist. Ohne die Angabe bleibt alles wie bisher (Schluss bei -3,2 m, keine Unterseiten unter -1 m).

## Prüfen (im Hauptordner starten)
- `node modules/maps/tools/check.mjs modules/maps/<id>.js --routes`: Startpunkte, Fallen, Löcher, flimmernde Flächen, Sicht, und jede Route in `routes` wird mit dem echten Movement abgelaufen. `--only=Name` nimmt einzelne Routen.
- `node modules/maps/tools/look.mjs modules/maps/<id>.js bild.jpg over+plan+spawns`: Vorschaubilder.
- `node modules/maps/tools/route.mjs modules/maps/<id>.js "Name der Route" bild.jpg`: eine Route aus Spielersicht.
- `node modules/maps/tools/ingame.mjs <id> bild.jpg`: Bilder aus dem echten Spiel samt Siegerehrung.
- `node modules/maps/tools/bake.mjs modules/maps/<id>.js`: Licht neu rechnen, nach jeder Änderung an Körpern nötig. Kann mehr als `tools/bake.mjs`: Neonflächen leuchten ihre Umgebung an.

Ändern sich Werte in `js/move.js`, bitte einmal `check.mjs --routes` über alle Maps laufen lassen, dann ist klar, ob noch jeder Sprung geht.
