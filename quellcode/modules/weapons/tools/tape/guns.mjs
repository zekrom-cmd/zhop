// Schüsse, Rohr, Explosion, Funken. Nah stehen zwei Mikrofone weit auseinander: Jedes hat seinen eigenen Schnitt, damit der Knall in beiden
// auf dasselbe Sample fällt und in der Mitte sitzt. Was danach kommt, bleibt verschieden und macht breit.
const near = (name, file, l, r, sec, o) => ({ [`${name}l`]: [file, l, l + sec, { ch: 'l', ...o }], [`${name}r`]: [file, r, r + sec, { ch: 'r', ...o }] });
const W = 'waffen/', F = 'freesound/firework-', AR = { hz: 44100, hp: 90, fade: 0.04 }, BIG = { hz: 32000, hp: 85, fade: 0.1 }, FAR = { hz: 24000, hp: 60, ch: 'l', fade: 0.15 };

export default {
  // Niethammer: fünf verschiedene Schüsse aus AK-47, AR-15 und SKS, dazu Verschlüsse, die auf Stahl schlagen, und Druckluft
  ...near('ar0', `${W}AK-47/C_28P`, 0.61277, 0.61082, 0.13, AR), ...near('ar1', `${W}AR-15/D_32P`, 0.70447, 0.70342, 0.13, AR), ...near('ar2', `${W}AK-47/C_28P`, 6.02234, 6.02036, 0.13, AR),
  ...near('ar3', `${W}AR-15/D_32P`, 5.64812, 5.64712, 0.13, AR), ...near('ar4', `${W}SKS/U_14P`, 13.29261, 13.29082, 0.13, AR),
  niet0: [`${W}AK-47/C_1`, 0.956, 1.02, { hz: 44100, hp: 400, ch: 'l' }], niet1: [`${W}AR-15/D_12`, 0.3285, 0.385, { hz: 44100, hp: 400, ch: 'l' }], niet2: [`${W}1911/A_9`, 0.6211, 0.68, { hz: 44100, hp: 400, ch: 'l' }],
  luft: ['opengameart/hiss-1', 0.02, 0.76, { hz: 32000, hp: 500, lp: 11000, fade: 0.1 }],
  // Kutter: vier Pumpflinten von der Seite, dazu jeweils, was der Schütze hört
  ...near('sg0', `${W}Model12/K_22P`, 0.84184, 0.84272, 0.62, BIG), ...near('sg1', `${W}Nova/O_21P`, 3.46519, 3.46571, 0.62, BIG), ...near('sg2', `${W}Mossberg/N_30P`, 1.69651, 1.69719, 0.62, BIG), ...near('sg3', `${W}CharlesDaly/H_21P`, 0.46404, 0.46451, 0.62, BIG),
  sgh0: [`${W}Model12/K_21`, 0.68295, 0.86, { ch: 'l', fade: 0.05 }], sgh1: [`${W}Nova/O_20`, 1.14032, 1.32, { ch: 'l', fade: 0.05 }], sgh2: [`${W}Mossberg/N_29`, 1.61855, 1.8, { ch: 'l', fade: 0.05 }],
  // Lotse: Mosin, Tikka und Enfield mit dem ganzen Rollen über das Tal, dazu der Peitschenknall am Ohr des Schützen
  ...near('sn0', `${W}Mosin/M_21P`, 1.03431, 1.03336, 1.4, BIG), ...near('sn1', `${W}Tikka/W_29P`, 5.6654, 5.66458, 1.4, { ...BIG, hp: 120 }), ...near('sn2', `${W}1917/B_24P`, 6.73195, 6.73082, 1.4, { ...BIG, hp: 120 }),
  snh0: [`${W}Mosin/M_22`, 16.17476, 16.3, { hz: 44100, hp: 120, ch: 'l', fade: 0.03 }], snh1: [`${W}Tikka/W_28`, 11.6824, 11.81, { hz: 44100, hp: 120, ch: 'l', fade: 0.03 }], snh2: [`${W}1917/B_18`, 8.91912, 9.045, { hz: 44100, hp: 120, ch: 'l', fade: 0.03 }],
  // Fern: rechts und links vom Schützen aufgestellt, erst der Knall der Kugel, dann der aus dem Lauf, dann das Echo vom Waldrand
  arf0: [`${W}AR-15/D_25`, 4.2155, 4.82, FAR], arf1: [`${W}AK-47/C_17`, 4.4035, 5, FAR], arf2: [`${W}AK-47/C_23`, 1.0245, 1.62, FAR],
  sgf0: [`${W}Nova/O_17P`, 3.7075, 4.7, FAR], sgf1: [`${W}Mossberg/N_26P`, 4.5735, 5.56, FAR],
  snf0: [`${W}Tikka/W_24P`, 5.3765, 7, FAR], snf1: [`${W}Mosin/M_26P`, 6.1045, 7.7, FAR], snf2: [`${W}1917/B_16P`, 5.9715, 7.6, FAR],
  // Silvester: drei echte Abschüsse aus dem Mörserrohr, Zündschnur, die Rakete pfeift davon
  rohr0: [`${F}1`, 0.0302, 0.3, { hp: 45, fade: 0.1 }], rohr1: [`${F}2`, 0.0505, 0.5, { hp: 45, fade: 0.2 }], rohr2: [`${F}4`, 0.0165, 0.35, { hp: 60, fade: 0.1 }],
  schnur: ['freesound/matchstick-1', 0.0325, 0.9, { hp: 300, fade: 0.1 }], pfiff: ['mediacut/185-fireworks', 0.02, 0.965, { hp: 500 }], schub: ['opengameart/whoosh-1', 0.05, 1.5, { hz: 32000, hp: 120, lp: 11000 }],
  // Explosion: echte Feuerwerksbomben, dann echtes Knistern und Funkenregen
  bumm0: [`${F}1`, 1.3848, 1.75, { hz: 44100, hp: 35, fade: 0.1 }], bumm1: [`${F}4`, 1.567, 2.95, { hp: 35, fade: 0.3 }], bumm2: [`${F}3`, 0.0035, 1.6, { hp: 35, fade: 0.4 }],
  knister0: [`${F}2`, 3.19, 4.95, { hz: 44100, hp: 400 }], knister1: [`${F}1`, 1.8, 2.375, { hz: 44100, hp: 400 }], regen: ['mediacut/185-fireworks', 0.99, 3.1, { hp: 300, fade: 0.3 }],
};
