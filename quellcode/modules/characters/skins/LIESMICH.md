# Skins bauen

Look: Low-Poly wie lackiertes Spielzeug (Playmobil trifft Hafen), klare Farbflächen, gefaste Kanten, etwas Humor.
Das Game heißt HOPS, spielt in einem bunten Containerhafen in Nachmittagssonne und ist ein schneller Shooter mit B-Hop.
Gegner sieht man meist nur kurz, aus 5 bis 40 m, in Bewegung. **Eine starke Silhouette schlägt jedes Detail.**

## Technik
- Ein Skin ist eine Datei `skins/<id>.js` nach dem Muster von `worker.js`:
  `export default { id, name, text, color, pal, arm: { sleeve, glove, accent }, build(k) { ... } }`
  `name` höchstens 18 Zeichen, `text` ein lustiger Satz fürs Menü (höchstens 60 Zeichen), `color` Hauptfarbe für Listen (soll sich von anderen Skins unterscheiden).
- `k` ist der Baukasten aus `../kit.js` (Kommentar ganz oben lesen!). Fertige Körperteile zum Wiederverwenden: `torso, vest, hips, legs, foot, arms, fist, head, helmet, earmuffs` aus `worker.js`, alle mit Optionen (auch `null` zum Weglassen).
- Jeder Knochen hat eigene Koordinaten, Ursprung im Gelenk (Maße in `../rig.js`). Vorn ist **-z**, rechts der Figur ist +x.
  `head`/`hat`: y 0 = Hals, y 0.24 = Kopfmitte, y 0.44 = Scheitel. `chest`: y 0 = Taille, y 0.48 = Hals. `hips`: y 0 = Beckenmitte.
  Arme und Beine zeigen vom Gelenk nach **-y**. `hat` (Helm, Hut) und `back` (Rucksack, Flosse, Umhang; Koordinaten wie `chest`) sind eigene Teile und fliegen beim Tod einzeln weg.
- Alle Teile sind starr, geschlossen und gehören zu genau einem Knochen. An Gelenken überlappen sie, damit beim Beugen keine Lücke entsteht (so machen es `arms` und `legs`).
- Schwingendes (Ohren, Schal, Schwanz, Federbusch, Antenne): `const n = k.swing('head', { at, dir, len, stiff, damp, grav, max })`, dann `k.on(n)` und in seinen Koordinaten bauen. Höchstens 6 pro Skin, Ketten gehen (parent = vorheriger Name).
- Farben kommen aus `pal` (Namen), nie direkt als Zahl in `build`. Leuchtendes mit `glow` 0..1, Metall und Lack mit `gloss` 0..1.
- Höchstens **3400 Dreiecke**. Keine Flächen, die genau aufeinander liegen (Flimmern): mindestens 4 mm Abstand.

## Regeln fürs Spiel
1. **Neongelb `0xd9f20b` = Gegner.** Jeder Skin trägt am Oberkörper gut sichtbar Neongelb mit Reflektorstreifen, vorn und hinten, meist als Warnweste über dem Kostüm (`vest(k)`). Sonst nirgends große Flächen in Neongelb. Die Streifen haben immer die Farbe `0xeef2ec`. An genau diesen beiden Farben erkennt das Modul, was auf dunklen Karten leuchtet, also `0xeef2ec` nur für Reflexstreifen nehmen.
2. Kopfmasse in die Trefferkugel: Mitte (0, 0.24, 0) in Kopf-Koordinaten, Radius 0.24. Der Kopf darf auch nicht viel kleiner sein. Nur Dünnes (Ohren, Hörner, Krempe, Federn, Schal) darf herausragen: höchstens 20 cm neben die Trefferzonen (`js/hit.js`) und aus keiner Richtung mehr als 6 % der sichtbaren Figur, im Stehen wie im Laufen (dort im Schnitt über den Schritt). Schwingendes kurz halten und mit `max` begrenzen.
3. Körper höchstens 0.37 m von der Mitte, der Rücken höchstens bis z = +0.36. Nichts, was die Waffe vor der Brust oder das Beugen der Beine verdeckt.
4. Man muss sofort sehen, wohin die Figur schaut: klares Gesicht, Visier oder Schnauze vorn.
5. Große Flächen nicht in Containerfarben (rot e04a2f, gelb f4a81d, blau 2467a8, türkis 23a19a, weiß eef0ea, pflaume 7b3b5f), als Akzent ist alles erlaubt.
6. Skins dürfen spielerisch keinen Vorteil bringen: nicht dunkel und unauffällig, nicht schmaler als die Grundfigur.

## Anschauen (im Ordner browser-shooter starten)
```
node modules/characters/tools/sheet.mjs /tmp/out/x.png turn <id>[,<id>]            # rundum und Kopf groß
node modules/characters/tools/sheet.mjs /tmp/out/x.png film run,hop,slide <id> 8 70 # Bewegung, letzte Zahl = Blickwinkel (0 vorn, 90 rechts, 180 hinten)
COLS=3 CW=420 CH=420 node modules/characters/tools/sheet.mjs /tmp/out/x.png cells '[{"skin":"<id>","view":20,"el":8,"dist":2,"look":[0,1.5,0]}]'  # frei, siehe demo/studio.js
```
Abläufe: idle, up, down, run, runR, runB, hop, fall, slide, crouch, climb, wallL, wallR, surfL, surfR, hook, sieger, zweiter, dritter. Die Datei wird automatisch geladen.
Fertig: in `skins/index.js` eintragen und `node modules/characters/test/figures.test.mjs` laufen lassen (prüft Dreiecke, Neongelb, Texte, Trefferzonen).
Ein paar Teile stehen in Nachbardateien: `vest` und Körperteile in `worker.js`, Aufkleber (`decal`) in `welder.js`.
