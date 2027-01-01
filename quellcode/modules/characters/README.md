# Figuren und Skins

17 Low-Poly-Spielzeugfiguren mit gerechneten Bewegungen: Laufen in alle Richtungen, B-Hop, Slide, Ducken, Wallrun, Walljump, Surfen,
Haken, Hochziehen, Zielen, Rückstoß, Nachladen, Nahkampf, Siegerehrung. Beim Tod fliegen sie in ihre Teile auseinander.
Alles prozedural, keine Bilder oder Modelle.

## Einbauen
```js
import { createCharacters, SKINS } from './modules/characters/index.js';
import { worldModel } from './modules/weapons/world-models.js';

const chars = createCharacters({ THREE, scene, bus, worldModel });
chars.setWorld({ world, map });               // bei jeder Karte: Licht der Karte, Füße stehen auf dem Boden, Waffen gehen vor Wänden hoch, Teile prallen ab
chars.update(dt, fighters, myId, camera);     // pro Bild. Legt Figuren an, bewegt sie, räumt sie weg
chars.die(id, { dx, dy, dz, head });          // Trefferrichtung, head = Kopfschuss (Helm fliegt höher)
```
- Mit `bus` reagieren sie selbst auf `shot`, `swing`, `reload`, `switch`, `hit`, `hurt`. `die` ruft ihr bei `kill` auf.
  Wird `f.alive` falsch, ohne dass `die` kam, zerfällt die Figur trotzdem.
  Das `part` aus `reload` zählt mit: Bei `open`, `shell` und `close` bleibt die Waffe gekippt, bis die letzte Patrone drin ist, und nur die linke Hand geht hin und her.
- Gelesen wird: `f.id, skin, slot, ads, yaw, pitch, alive, kind, protect, cheer, twist, ghost, ghostColor`, `f.view` (x,y,z,vx,vy,vz),
  `f.s` (`h, ground, sliding, run {x,z}, hook {x,y,z}`, wenn vorhanden auch `mantle {y,vx,vz}, surf, surfX/Y/Z, jumpWallT, lastWall, impact, gx, gy, gz`
  und `duck, slip, sag` aus `settle` in `js/hit.js`).
- Trefferzone und Figur bewegen sich mit denselben Werten: `duck` (geduckt), `slip` (Slide) und `sag` (so viel tiefer steht der Körper auf Schrägen
  als die Kollisionsbox). Deshalb trifft man, was man sieht. Fehlen sie im Zustand (Wiederholung, Geist), rechnet das Modul sie selbst aus.
  Wer an `HIT` oder an der Haltung dreht, lässt danach den Test laufen: Er misst, wie viel der sichtbaren Figur treffbar ist.
- `f.kind` `'net'` und `'replay'`: Dort fehlt `s.surf`, das Modul schaut dann selbst an der Karte nach, ob die Figur auf einer Schräge surft.
- `f.twist` = `{ size, head }` (Sonderschicht, `js/sonder.js`): So viel größer oder kleiner sind die ganze Figur und der Kopf. `resize` in `rig.js`
  und `headOf` in `js/hit.js` rechnen dasselbe, der Test prüft beide gegeneinander. Wer eins ändert, ändert auch das andere.
- `f.cheer` = 1, 2, 3: Jubelpose für den Platz auf dem Treppchen (Waffe und Faust hoch, klatschen, Arme verschränken).
- Steigt `f.protect`, leuchtet die Figur `RULES.protect` Sekunden lang türkis (Spawnschutz). Fällt es auf 0, geht das Leuchten sofort aus.
- `f.ghost` = 0 bis 1 macht aus der Figur einen Geist mit dieser Deckkraft: durchscheinend, der Rand leuchtet in `f.ghostColor` (0xRRGGBB, sonst Gold),
  ohne Schatten, Umriss und Neongelb, das Hakenseil ist gestrichelt. Unter 3,6 m vor der Kamera wird er dünner, unter 1 m ist er fast weg.
  Fehlt `ghost`, ist es wieder eine normale Figur. Wird `alive` falsch, verschwindet er einfach. Geister zählen zu den 24 Plätzen (`slots`).
- Dunkle Karten brauchen nichts extra: `map.light.night` = true heißt Nacht, sonst schätzt das Modul aus den Lichtfarben, wie dunkel es ist.
  Nachts leuchten Warnweste und Reflexstreifen, und die Lampen aus `map.lamps` strahlen die Figuren an, auch Strahler (`spot`) und nur ohne Wand
  dazwischen (`lamps.js`, gleiche Formel wie in `tools/bake.mjs`: wer sie dort ändert, ändert sie auch hier). Am Tag ändert sich nichts.
- `skin` ist eine id aus `SKINS` oder eine Nummer (läuft im Kreis). Unbekanntes wird zur Grundfigur.
- Geschrieben wird `f.muzzle = {x,y,z}` (Mündung in der Welt) für alle außer mir.
- Ich selbst (`myId`) werde nicht gezeichnet, werfe aber einen Schatten und zerfalle beim Tod sichtbar.
- Seile der Haken zeichnet das Modul für alle außer mir. `chars.handOf(id)` gibt die linke Hand.

## Kosten
Ein Draw Call für alle Körper samt Waffen, einer für die Umrisslinien, einer pro Schattenbild, dazu einer für Seile, falls jemand hängt.
Geister kosten zusammen drei weitere, egal wie viele es sind, und nur solange einer da ist. Bei `map.mode === 'parkour'` sind ihre Shader schon vorher fertig.
Jeder Skin und jede Waffe liegt nur einmal auf der Grafikkarte (`store.js`), auch wenn ihn fünf Figuren tragen. Spawn, Tod und Waffenwechsel
ändern nur ein paar Zahlen, pro Bild geht nur die Knochentextur hoch (29 KB). Wer nicht im Bild ist, wird nicht gezeichnet.
16 Figuren im echten Spiel: rund 0,3 ms Rechenzeit pro Bild, davon 0,1 ms für die Strahlen zu Boden und Wänden. Ein Skin braucht beim ersten Mal
rund 35 ms, deshalb werden alle kurz nach dem Start im Leerlauf vorgerechnet, in Stücken von ein paar Millisekunden.
Wer mitspielt oder gleich einsteigt, kommt zuerst dran. Taucht einer früher auf, wird er am Stück fertig gerechnet. Bis 7 m haben alle Kanten Striche, ab 22 m nur noch der äußere Umriss, und die Figuren werden heller.

Damit es so schnell bleibt: In `pose.js`, `rig.js`, `burst.js` und `update` in `index.js` entstehen pro Bild fast keine neuen Objekte und Felder,
`hypot` kommt aus `rig.js` (`Math.hypot` macht Müll). Neue weiche Werte stehen in der Namensliste `lag(...)` am Ende von `pose.js`. Alle anderen
Felder eines Animators legt sein Konstruktor an, auch leere: Kommen sie erst später dazu, wird jeder Zugriff im Animator langsamer.

## Für Menü und HUD
- `SKINS = [{ id, name, text, color, arm: { sleeve, glove, accent }, ... }]`, Farben als 0xRRGGBB, `text` = ein Satz fürs Menü.
  `modules/characters/skins/index.js` geht auch ohne three.
- `skinModel(id, { slot, yaw, pitch })` gibt ein normales `THREE.Group` mit einem Netz und Vertex-Farben. Steht am Ursprung, schaut nach -z, 1,86 m hoch.
  `slot: null` = ohne Waffe.

## Testen und anschauen (im Ordner browser-shooter)
- `node modules/characters/test/figures.test.mjs` (5 s): Skins, Bewegungen, Knie und Füße, Hände an der Waffe, Schrägen, Wände, Tod, Geist, Nacht, Tempo,
  ob ein Gelenk von einem Bild zum nächsten springt und ob man trifft, was man sieht.
- `node modules/characters/tools/sheet.mjs bild.png turn worker` (Skins rundum) oder `film run,slide,surfR worker 8 70` (Bewegung).

## Neuer Skin
Datei in `skins/` nach dem Muster von `worker.js`, in `skins/index.js` eintragen. Regeln: `skins/LIESMICH.md`. Baukasten und Maße: `kit.js`, `rig.js`.
