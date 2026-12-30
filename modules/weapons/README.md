# Waffen, Effekte und Sound (`modules/weapons`)

| Datei | Was | Stand |
|---|---|---|
| `logic.js` | Waffenlogik ohne DOM, ohne three, ohne `lib.js`. Kein Zustand auf Modulebene. | **fertig, getestet** |
| `index.js` | `createWeaponView`, `createSound`, `worldModel` und alles aus `logic.js` | in Arbeit |
| `test/logic.test.mjs` | `node --test modules/weapons/test/logic.test.mjs` | grün |

## Die fünf Waffen (`WEAPONS[slot]`, reine Zahlen)
| slot | id | Name | Schaden | Kopf | Abstand (s) | Magazin | Besonderes |
|---|---|---|---|---|---|---|---|
| 0 | `ar` | Niethammer (Sturmgewehr) | 21 | ×1,65 | 0,091 | 32 | Rückstoßmuster zum Lernen, erste Schüsse genau |
| 1 | `shotgun` | Kutter (Schrotflinte) | 10 × 11 | ×1,3 | 0,78 | 6 | lädt Patrone für Patrone, schiebt dich mit 6 m/s nach hinten |
| 2 | `sniper` | Lotse (Scharfschützengewehr) | 100 | ×2 | 1,12 | 5 | nur im Zielfernrohr genau (`ads` > 0,88) |
| 3 | `rocket` | Silvester (Raketenwerfer) | 100 direkt, 82 bis 14 im Radius 5 m | – | 0,82 | 4 | Feuerwerksrakete mit 46 m/s, Raketensprung mit 13 m/s, 28 % Eigenschaden |
| 4 | `melee` | Rohrzange (Nahkampf) | 55, von hinten 110 | – | 0,5 | – | Reichweite 2,7 m, 12 % schneller laufen |

Felder: `dmg, head, rays` (Kugeln pro Schuss)`, near, far, low` (Abfall: bis `near` voll, ab `far` nur noch Anteil `low`)`, range, rate, mag, reload, draw,
spread, spreadAds` (halber Winkel in Radiant)`, zoom, adsTime, speed, best` (gute Entfernung für Bots, Meter)`, rocket: { v, r, splash, edge, life, push, selfDmg }`.
`falloff(W, dist)` gibt den Faktor, `leadTime(slot, dist)` die Flugzeit für den Vorhalt.

## Logik einbauen
```js
import { WEAPONS, newWeapons, tick, refill, hudInfo } from './modules/weapons/logic.js';
f.w = newWeapons(); f.slot = 0; f.ads = 0;            // einmal beim Anlegen
tick(f, inp, dt, { world, fighters, emit, rng, time }); // jeden Tick, für mich und Bots, nach step()
refill(f);                                             // beim Respawn (nicht newWeapons, sonst verschwinden Raketen in der Luft)
```
- **Auch für tote Kämpfer aufrufen**, damit ihre Raketen weiterfliegen. Für `kind: 'net'` nicht aufrufen.
- `tick` setzt `f.slot`, `f.ads` (0..1) und `f.s.speedMul` (Waffe und Zielen machen etwas langsamer, die Rohrzange schneller).
- Alle fünf Waffen hat jeder immer dabei. Abklingzeiten laufen im Hintergrund weiter, also lohnen sich Kombos (Rakete, dann Sniper).
- `inp.fire` gehalten reicht für alles außer dem Sniper, der braucht `fireTap`. Ein Klick bis 0,2 s zu früh wird gemerkt.
- Geschossen wird genau in die Bildmitte, wenn die Kamera `yaw + w.ky` und `pitch + w.kp` benutzt (kommt als `view.viewKick`).
- Stöße auf den eigenen Körper (Schrotflinte, Raketensprung) macht `tick` direkt mit `push()`. Stöße auf andere kommen als Ereignis `push`.

## Ereignisse (`emit(type, data)`, reines JSON, gerundet)
| Typ | Daten |
|---|---|
| `shot` | `{ id, slot, ox,oy,oz, rays: [{ x,y,z, nx,ny,nz, foot }] }`, `foot` ist `body` bei Treffern und `null` im Himmel. Rakete: `rays: []`, dazu `n, dx,dy,dz, v, life`, daraus zeichnet jeder die Rakete, bis `boom` mit derselben Nummer `n` kommt |
| `hit` | `{ from, to, dmg, head, slot, x,y,z, dist, tags }`, ein Ereignis pro Gegner und Schuss. `tags`: `noscope, longshot, airshot, direct, backstab, self` |
| `push` | `{ from, to, x,y,z }`: Stoß in m/s auf den Getroffenen. Offline: `bus.on('push', e => push(fighterById(e.to).s, e.x, e.y, e.z))`, online macht das der Browser des Getroffenen |
| `boom` | `{ id, slot, n, x,y,z, r, nx,ny,nz, foot }` |
| `swing` | `{ id, slot, t }`: Nahkampf holt aus. Trifft er etwas, folgt ein `shot` mit einem Strahl |
| `reload` | `{ id, slot, t, part }`, `part`: `mag`, oder bei der Schrotflinte `open`, `shell` (je Patrone), `close` |
| `switch`, `dry` | `{ id, slot, t }` |

## Für Menü und HUD
`hudInfo(me, time)` gibt alles auf einmal: `{ slot, id, name, kind, ammo, mag, reloading, load /* 0..1 */, spread /* Radiant, halber Winkel */, scope /* 0..1 */, cool /* 0..1 */, slots: [{ slot, id, name, ammo, mag, ready }] }`.
`ammo` und `mag` sind bei der Rohrzange `null`. Reserve gibt es nicht, Nachladen geht immer. Fadenkreuz-Radius in Pixeln: `tan(spread) / tan(fov / 2) * höhe / 2`.
Hitmarker, Schadenszahlen und Trefferrichtung zeichnet `modules/ui`. Das **Zielfernrohr zeichnet dieses Modul selbst** (`view.scope` 0..1): Fadenkreuz ab 0,3 ausblenden.
Töne: `bus.emit('ui', { what: 'hover' | 'click' | 'back' | 'start' | 'count' })`.

## Für die Figuren: `worldModel(slot)` (kommt)
```js
{ geometry /* BufferGeometry mit position, normal, color; unter 500 Dreiecke */, gripRight: [x,y,z], gripLeft: [x,y,z] | null, muzzle: [x,y,z],
  back /* Rückstoß nach hinten in m */, rise /* Hochschlagen in rad */, melee: bool, length }
```
Ursprung am Griff, Lauf nach -z, y oben, 1 = 1 m. Die Geometrie gibt es je Waffe nur einmal, also gut für Instancing.
Wenn ihr je Bild `f.muzzle = {x,y,z}` setzt (Mündung in der Welt), starten Mündungsfeuer und Tracer dort, sonst neben dem Körper.
