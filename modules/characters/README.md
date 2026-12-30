# Figuren und Skins

17 Low-Poly-Spielzeugfiguren mit gerechneten Bewegungen: Laufen in alle Richtungen, B-Hop, Slide, Ducken, Wallrun, Walljump, Surfen,
Haken, Hochziehen, Zielen, Rückstoß, Nachladen, Nahkampf, Siegerehrung. Beim Tod fliegen sie in ihre Teile auseinander.
Alles prozedural, keine Bilder oder Modelle.

## Einbauen
```js
import { createCharacters, SKINS } from './modules/characters/index.js';
import { worldModel } from './modules/weapons/world-models.js';

const chars = createCharacters({ THREE, scene, bus, worldModel });
chars.setWorld({ world, map });               // bei jeder Karte: Licht der Karte, Teile prallen an ihr ab
chars.update(dt, fighters, myId, camera);     // pro Bild. Legt Figuren an, bewegt sie, räumt sie weg
chars.die(id, { dx, dy, dz, head });          // Trefferrichtung, head = Kopfschuss (Helm fliegt höher)
```
- Mit `bus` reagieren sie selbst auf `shot`, `swing`, `reload`, `switch`, `hit`, `hurt`. `die` ruft ihr bei `kill` auf.
  Wird `f.alive` falsch, ohne dass `die` kam, zerfällt die Figur trotzdem.
- Gelesen wird: `f.id, skin, slot, ads, yaw, pitch, alive, kind, protect, cheer, ghost, ghostColor`, `f.view` (x,y,z,vx,vy,vz),
  `f.s` (`h, ground, sliding, run {x,z}, hook {x,y,z}`, wenn vorhanden auch `mantle {y,vx,vz}, surf, surfX/Y/Z, jumpWallT, lastWall, impact`).
- `f.kind` `'net'` und `'replay'`: Dort fehlt `s.surf`, das Modul schaut dann selbst an der Karte nach, ob die Figur auf einer Schräge surft.
- `f.cheer` = 1, 2, 3: Jubelpose für den Platz auf dem Treppchen (Waffe und Faust hoch, klatschen, Arme verschränken).
- Steigt `f.protect`, leuchtet die Figur `RULES.protect` Sekunden lang türkis (Spawnschutz). Fällt es auf 0, geht das Leuchten sofort aus.
- `f.ghost` = 0 bis 1 macht aus der Figur einen Geist mit dieser Deckkraft: durchscheinend, der Rand leuchtet in `f.ghostColor` (0xRRGGBB, sonst Gold),
  ohne Schatten, Umriss und Neongelb, das Hakenseil ist gestrichelt. Unter 3,6 m vor der Kamera wird er dünner, unter 1 m ist er fast weg.
  Fehlt `ghost`, ist es wieder eine normale Figur. Wird `alive` falsch, verschwindet er einfach. Höchstens 6 Geister.
- `skin` ist eine id aus `SKINS` oder eine Nummer (läuft im Kreis). Unbekanntes wird zur Grundfigur.
- Geschrieben wird `f.muzzle = {x,y,z}` (Mündung in der Welt) für alle außer mir.
- Ich selbst (`myId`) werde nicht gezeichnet, werfe aber einen Schatten und zerfalle beim Tod sichtbar.
- Seile der Haken zeichnet das Modul für alle außer mir. `chars.handOf(id)` gibt die linke Hand.

## Kosten
Ein Draw Call für alle Körper samt Waffen, einer für die Umrisslinien, einer pro Schattenbild, dazu einer für Seile, falls jemand hängt.
Geister kosten zusammen drei weitere, egal wie viele es sind, und nur solange einer da ist. Bei `map.mode === 'parkour'` sind ihre Shader schon vorher fertig.
16 Figuren im echten Spiel: 0,3 ms Rechenzeit pro Bild. Ein Skin braucht beim ersten Mal rund 35 ms, deshalb werden alle
kurz nach dem Start im Leerlauf vorgerechnet. Bis 7 m haben alle Kanten Striche, ab 22 m nur noch der äußere Umriss, und die Figuren werden heller.

## Für Menü und HUD
- `SKINS = [{ id, name, text, color, arm: { sleeve, glove, accent }, ... }]`, Farben als 0xRRGGBB, `text` = ein Satz fürs Menü.
  `modules/characters/skins/index.js` geht auch ohne three.
- `skinModel(id, { slot, yaw, pitch })` gibt ein normales `THREE.Group` mit einem Netz und Vertex-Farben. Steht am Ursprung, schaut nach -z, 1,86 m hoch.
  `slot: null` = ohne Waffe.

## Testen und anschauen (im Ordner browser-shooter)
- `node modules/characters/test/figures.test.mjs` (4 s): Skins, Bewegungen, Knie und Füße, Hände an der Waffe, Tod, Geist, Tempo,
  ob ein Gelenk von einem Bild zum nächsten springt und ob man trifft, was man sieht.
- `node modules/characters/tools/sheet.mjs bild.png turn worker` (Skins rundum) oder `film run,slide,surfR worker 8 70` (Bewegung).

## Neuer Skin
Datei in `skins/` nach dem Muster von `worker.js`, in `skins/index.js` eintragen. Regeln: `skins/LIESMICH.md`. Baukasten und Maße: `kit.js`, `rig.js`.
