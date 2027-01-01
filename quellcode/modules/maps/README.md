# Weitere Maps

`index.js` exportiert `MAPS` (Format wie in der README des Hauptcodes, plus `info` fürs Menü und `par` als Zielzeit bei Parcours).
Jede Map ist eine Datei `<id>.js` mit `buildMap()` und `routes`, das Licht liegt daneben in `<id>.bake.js`.

## Die Karten
- **Freibad** (`freibad`, Kampf): Hochsommer, das Wasser ist abgelassen. Rutschenturm mit Zehnmeterbrett, leeres Sport- und Sprungbecken, Sonnensegel zum Surfen, Kiosk, Umkleiden, Liegewiese. Speed-Linie: Sportbecken, Dach, Wandlauf am Schriftzug, Steilkurve, Rutschenturm und zurück. Am Beckenrand steht ein Blitzer: Laufen und braves Hüpfen gehen durch, ab 50 km/h gibt es ein Foto.
- **Bahnhof** (`bahnhof`, Kampf): Bad Hüpfingen Hbf im Nachmittagslicht. Drei Bahnsteige mit Dampflok Emma und begehbarem Regionalzug, Uhrturm, Schalterhalle, Wartesaal, Vorplatz mit Markt und Café, Güterhof, Baugrube. Drei Besonderheiten: Das Hallendach ist eine 56 m lange Surframpe mit 52°, die durch die große Uhr auf den Vorplatz wirft. Ins Stellwerk 1 führen zwei Wege, beide nur mit Walljumps und danach Lücken von 9,6 m, für die es Slide und Sprung oder Hops braucht: der Aufzugschacht im Güterschuppen und die Förderbrücke über der Laderampe. Unter den Bühnen bläst es abwärts, damit niemand per Rakete abkürzt. In der gefliesten Unterführung hallt es. Speed-Linie: Vorplatz, Paletten im Güterhof, Erdhügel, Fußgängerbrücke, Hallendach, Uhr.
- **Gipfelstation** (`gipfel`, Kampf): Skigebiet im Abendrot. Schanzenturm mit 36 m Flug, Halfpipe, Hauptpiste mit Kickern und Tunnel, Gletscher mit Eishöhle, Surfwand in der Schlucht, zugefrorener See, Hütte mit Skikeller, Gondeln als Hakenziele. Speed-Linie: Schanze, See, Gletscherwand, Eisspalte, Gratlauf zurück zur Schanze.
- **Wolkenlauf** (`wolkenlauf`, Parcours): sieben Abschnitte über den Wolken, von den Hop-Inseln über Luftschiffe, Himmelswal, Glockenturm, Ballons und Regenbogen bis zum Himmelssee. Jeder Abschnitt geht auch aus dem Stand vom Checkpoint, ein guter Lauf dauert unter 40 Sekunden, der Vorläufer braucht 45.
- **Neonwelle** (`neonwelle`, Parcours): eine Surf-Strecke in den Sonnenuntergang, gut anderthalb Kilometer lang und 60 m bergab. Acht Abschnitte: Rinne, Zickzack, Spirale rein, Spirale raus, Riesensprung, Wände, Slalom, Finale. An der pinken Wand hältst du D, an der blauen A, Grün gibt Schub, Gold ist ein Checkpoint. Ein guter Lauf dauert unter 40 Sekunden, der Vorläufer Neon-Nico hält an jedem Checkpoint kurz an und braucht 63. Am Turm der Spirale hält kein Haken.
- **Kinderzimmer** (`kinderzimmer`, Kampf): Du bist so groß wie eine Spielfigur, und das Bett ist ein Hochhaus. Dazu Schreibtisch mit Rennbahn, Regal, Karton-Fort, Burg, Klotzstadt und Straßenteppich. Speed-Linie: Rennbahn, Bett, Trampolin, Surfen auf dem Bilderbuch, Fortdach, Balkon im Regal, Wandlauf am Lexikon und zurück auf den Schreibtisch.
- **Nachtschicht** (`nachtschicht`, Kampf): die Dächer einer verspielten Großstadt um halb vier Uhr nachts. Oben Neon, Wassertanks und Dachgarten, unten der Nachtmarkt mit Nudelküche, dazwischen eine Hochbahn und in der Mitte eine goldene Winkekatze. Speed-Linie: Ausfahrt vom Parkhaus, Schanze, LED-Kurve auf dem Bahnhof, Zugdach, Surfen auf der Passage, Landung am Markt und die Auffahrt wieder hoch.
- **Tempelschlucht** (`tempel`, Kampf): Wüstenschlucht mit Sonnentempel, Ausgrabungslager, Oase und einem Fluss, der aus einem riesigen Wasserhahn kommt. Speed-Linie: Tempelspitze, Osthang, übers Wasser flitschen, Wandlauf an der Südwand, Aquädukt, Surfen auf dem Obelisken und mit dem Haken an der Sonnenscheibe zurück auf die Spitze.

## Was im Hauptcode dazugehört (alles schon eingebaut)
- `js/scenery.js`: Block `EXTRA` aus `patterns.js` (Fliesen, Rasen, Schnee, Fels, Neon, Eis, Pfeile ...), Nummern ab 40.
- `js/stage.js`: Hat eine Map `env`, kommen Himmel, Wolken, Boden und Ferne aus `env.js` statt Hafen und Meer. Dazu `scene.fog` und `toneMappingExposure`.
- `js/meshgen.js`: Körper mit `clip: true` sind unsichtbare Begrenzungen und werden nicht gezeichnet. `map.low` (optional) sagt, wie tief eine Map sichtbar ist.
- `js/game.js`: Zonen im Parcours dürfen `low` haben, die Sturzhöhe bis zum nächsten Checkpoint.
- `js/game.js` und `js/move.js`: Hat eine Sprungplatte `t` (Flugzeit in Sekunden), wird der Wurf zur Plattenmitte korrigiert, und W und S zählen bis zur Landung nicht. Lenken mit A und D geht weiter. Nach Landung, Walljump, Wandkontakt oder Haken ist die Kontrolle sofort zurück. `pad(x, y, z, h, ziel)` in `kit.js` rechnet `t` selbst aus, Platten ohne Ziel haben keins.
- `js/move.js`: Hinter einer sichtbaren Treppenrampe `ramp(...).treppe = true` schreiben, dann hebt man oben beim Hochrennen nicht ab (bis 45 Grad). Unsichtbare Rampen (`clip`) haben das von selbst.

## Felder und Bausteine, die nur wir benutzen
- `echo: [{ min: [x,y,z], max: [x,y,z], t60, wet }]`: In diesen Kästen soll es hallen (Tunnel, Höhlen, Hallen). t60 = Nachhallzeit in Sekunden, wet = Anteil Hall. Der Sound liest es aus der Karte, ohne Unterstützung ändert sich nichts.
- `slick(body)` in `kit.js` setzt `slick: true`: Der Haken findet dort keinen Halt.
- `air: true` an einem Körper: Spieler laufen hindurch, Schüsse hält er auf (Laub, Stoff, Plüsch). Nur für Teile, in die keine Figur hineinpasst: Wer mit dem Auge drinsteckt, schießt ungestraft hinaus, und niemand trifft hinein.
- `sounds: [{ name, at: [x, y, z], gain?, every?: [von, bis] }]`: Klänge an festen Orten, mit `every` nur ab und zu (Sekunden). Die Namen stehen in `modules/weapons/README.md`, ob es irgendwo zu laut wird, sagt `node modules/weapons/tools/mix.mjs --karte <id>`.
- `skywall(...)` in `kit.js` ist eine unsichtbare Randwand mit `sky: true`: hält nur Spieler auf, Schüsse, Raketen und Haken fliegen durch. Alles Sichtbare am Rand braucht deshalb einen eigenen festen Körper, zum Beispiel einen unsichtbaren mit `clip(x0, y0, z0, x1, y1, z1)` knapp hinter der Oberfläche. Unsichtbare Körper brauchen kein neues Licht.
- Startpunkte: `Object.assign(k.spawns[i], { yaw, fixed: true })` legt den Blick fest. Ohne `fixed` sucht das Spiel selbst die freieste Richtung.
- Zielorte fürs Eilpaket: `rings: ringsAt(k.spawns, [[x, y, z], …])` aus `kit.js`, zehn bis zwölf je Karte, eben und frei im Umkreis von 3,2 m, zu Fuß erreichbar. Ohne Angabe sucht das Spiel nur nah an den Startpunkten. Startpunkte auf flachen Boden setzen: Das Paket fällt dort aus der Luft und rollt von einer Schräge weg.
- `tree(x, y, z, h, { solid: true })`: Krone fest. Überall nötig, wo gekämpft wird, sonst versteckt sich darin jemand, den man nicht sieht.
- `env.movers[i].at`: [{ x, y, z, on }] je Kopie, von `env.js` in jedem Bild geschrieben. Für Töne, die mitfahren.
- `put` in `kit.js` teilt verzogene Flächen (über 8 mm) selbst in Dreiecke, damit Bild und Kollision zusammenpassen.
- Ändert sich `kit.js` oder `js/meshgen.js`, kann sich die Eckenzahl ändern. Dann alle Karten neu backen, sonst sind sie überall gleich hell.

## Prüfen (im Hauptordner starten)
- `node modules/maps/tools/check.mjs modules/maps/<id>.js --routes`: Startpunkte, Fallen, Löcher, flimmernde Flächen, Sicht, und jede Route in `routes` wird mit dem echten Movement abgelaufen. `--only=Name` nimmt einzelne Routen.
- `node modules/maps/tools/look.mjs modules/maps/<id>.js bild.jpg over+plan+spawns`: Vorschaubilder.
- `node modules/maps/tools/route.mjs modules/maps/<id>.js "Name der Route" bild.jpg`: eine Route aus Spielersicht.
- `node modules/maps/tools/ingame.mjs <id> bild.jpg`: Bilder aus dem echten Spiel samt Siegerehrung.
- `node modules/maps/tools/course.mjs modules/maps/<id>.js`: Parcours Abschnitt für Abschnitt und am Stück, `--bild=` macht Filmbilder, `--geist=gemach` schreibt einen Vorläufer, der an jedem Checkpoint kurz wartet.
- `node modules/maps/tools/ingame-lauf.mjs <id> bild.jpg`: spielt den ganzen Parcours im echten Spiel nach, samt Uhr, Checkpoints und Ziel.
- `node modules/maps/tools/bake.mjs modules/maps/<id>.js`: Licht neu rechnen, nach jeder Änderung an Körpern nötig. Kann mehr als `tools/bake.mjs`: Neonflächen leuchten ihre Umgebung an.
- `node modules/maps/tools/alltag.mjs modules/maps/<id>.js`: was im Spiel nervt. Treppen, die mit W nicht gehen, Deko, die Gegner verdeckt, aber keinen Schuss aufhält, Startpunkte ohne Platz, Haken im freien Himmel. Dauert 3 Sekunden.
- `node modules/maps/tools/versteck.mjs modules/maps/<id>.js`: sucht Stellen, an denen Deko einen unsichtbar macht, Schüsse aber durchgehen (Sarg, Plüschberg, Wasserstrahl), und Körper mit `air: true`, in denen ein Kopf Platz hat (dort kann man selbst nicht getroffen werden). Ziel: keine. Dauert 10 Sekunden.
- `node modules/maps/tools/ringe.mjs modules/maps/<id>.js`: prüft die Zielorte fürs Eilpaket (`map.rings`). Liegt der Ring ganz auf ebenem Boden, ohne in einer Wand zu stecken oder über eine Kante zu ragen? Nennt gleich den besten Platz daneben. Auf der Tempelschlucht sind sieben von zwölf ganz sauber, mehr Platz ist dort nicht.
- `node modules/maps/tools/labels.mjs modules/maps/<id>.js`: Passt die Schrift in die Schildertextur? Was nicht passt, erscheint im Spiel als Strichcode.
- `node modules/maps/tools/platten.mjs modules/maps/<id>.js`: Anlauf auf jede Sprungplatte aus acht Richtungen, einmal mit W stur gehalten, einmal gedreht, einmal losgelassen. Ziel sind 100 %.
- `node modules/maps/tools/randwand.mjs modules/maps/<id>.js`: Wie viele Schüsse in Richtung Kartenrand durch etwas Sichtbares fliegen. Ziel unter 1 %.

Nach Änderungen an Körpern oder Platten außerdem das Bot-Netz neu rechnen: `node modules/bots/tools/bake.mjs modules/maps/<id>.js`, sonst passt es nicht mehr zur Karte.
Danach das Vorschaubild fürs Menü erneuern: `node modules/ui/tools/pictures.mjs` (12 s, `--pruefen` sagt nur, was alt ist). Sonst rechnet das Menü es bei jedem Spieler neu.
Ändern sich Werte in `js/move.js`, bitte einmal `check.mjs --routes` über alle Maps laufen lassen, dann ist klar, ob noch jeder Sprung geht.
