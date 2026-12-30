// Gemeinsame Zeitpunkte für Animation (hand.js) und Klang (sound/index.js), damit Bild und Ton zusammenpassen.
// Nachladen: Anteil 0..1 der Dauer t aus dem reload-Ereignis. Nach dem Schuss: Sekunden.
export const TIMING = {
  ar: { mag: { out: 0.17, in: 0.52, bolt: 0.80 } },          // Magazin raus, rein, Verschluss schnappt vor
  sniper: { mag: { out: 0.15, in: 0.47, bolt: 0.70 }, cycle: { at: 0.26, dur: 0.62 } }, // cycle: Repetieren nach jedem Schuss
  shotgun: { open: { roll: 0.5 }, shell: { in: 0.62 }, close: { rack: 0.35 }, cycle: { at: 0.2, dur: 0.36 } }, // in: Patrone klickt rein
  rocket: { mag: { open: 0.12, in: 0.50, close: 0.80 } },    // aufklappen, neues Bündel rein, zuklappen
  melee: { swing: { hit: 0.09 } },
};

// Farben der vier Silvesterraketen (Rohr, Rakete und Explosion): rot, gold, türkis, pink
export const ROCKET_COLORS = [0xe04a2f, 0xf4a81d, 0x23a19a, 0xd8488f];
