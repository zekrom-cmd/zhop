// Motive der Frachtaufkleber: Maße in cm, Stempel, Zeichnung. Nullpunkt in der Mitte, y nach unten.
// Nur draw() und paintSheet() brauchen eine Leinwand, der Rest läuft auch in Node. Neongelb und Pink bleiben frei, sie bedeuten im Spiel etwas.
const ST = (s) => `${s}px "Saira Stencil One", Impact, "Arial Black", sans-serif`, CO = (s) => `800 ${s}px "Saira Condensed", "Arial Narrow", sans-serif`;
export const FONTS = [ST(40), CO(40)];
const INK = '#1b2228', PAPER = '#f8f3e7', RED = '#d2321d', ORANGE = '#f07c1a', NAVY = '#17365e', GREEN = '#1a7550', STEEL = '#a9b7bf', GOLD = '#f3a81f';

const put = (c, fill, line, lw = 2.6) => { if (fill) { c.fillStyle = fill; c.fill(); } if (line) { c.strokeStyle = line; c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.stroke(); } };
const box = (c, x, y, w, h, r, fill, line, lw) => { c.beginPath(); c.roundRect(x, y, w, h, r); put(c, fill, line, lw); };
const disc = (c, x, y, r, fill, line, lw) => { c.beginPath(); c.arc(x, y, r, 0, 7); put(c, fill, line, lw); };
const oval = (c, x, y, rx, ry, fill, line, lw) => { c.beginPath(); c.ellipse(x, y, rx, ry, 0, 0, 7); put(c, fill, line, lw); };
const path = (c, d, fill, line, lw = 2.6) => { const p = new Path2D(d); if (fill) { c.fillStyle = fill; c.fill(p); } if (line) { c.strokeStyle = line; c.lineWidth = lw; c.lineJoin = c.lineCap = 'round'; c.stroke(p); } };
// Schrift mittig um (x, y), nie breiter als max
const word = (c, text, x, y, size, max, fill = INK, font = ST) => {
  c.textAlign = 'center'; c.textBaseline = 'alphabetic'; c.fillStyle = fill;
  c.font = font(size); size *= Math.min(1, max / c.measureText(text).width); c.font = font(size);
  c.fillText(text, x, y + c.measureText('H').actualBoundingBoxAscent / 2);
};
const turned = (c, deg, x, y, fn) => { c.save(); c.translate(x, y); c.rotate(deg * Math.PI / 180); fn(); c.restore(); };
// Bedrucktes Etikett: heller Rand, Farbfläche, feine Linie
const plate = (c, w, h, fill, line = null, r = 6) => { box(c, -w / 2, -h / 2, w, h, r, PAPER); box(c, -w / 2 + 2.4, -h / 2 + 2.4, w - 4.8, h - 4.8, r - 1.8, fill); if (line) box(c, -w / 2 + 4.6, -h / 2 + 4.6, w - 9.2, h - 9.2, r - 3, null, line, 1.1); };
const ribbon = (c, y, w, h, fill, text, size, ink = PAPER) => { box(c, -w / 2, y - h / 2, w, h, 3, fill); word(c, text, 0, y, size, w - 8, ink); };

// cut = Rand folgt dem Bild wie bei einem ausgestanzten Aufkleber, peel = so weit darf sich eine Ecke lösen (nur bei eckigen)
export const MOTIFS = [
  { id: 'fragil', w: 112, h: 82, peel: 3, draw(c) {
    plate(c, 112, 82, RED, PAPER);
    path(c, 'M-15-33H15C17-16 12-6 3-3.4V8C4 10.4 12 10.4 13 14H-13C-12 10.4-4 10.4-3 8V-3.4C-12-6-17-16-15-33Z', PAPER);
    path(c, 'M3-33L-3.4-25.4L4.4-19.6L-2.4-12.4L1-7', null, RED, 2.4);
    word(c, 'INHALT:', -31, -11, 11, 30, PAPER, CO); word(c, 'DEIN EGO', 32, -11, 11, 30, PAPER, CO);
    word(c, 'ZERBRECHLICH', 0, 25.5, 22, 96, PAPER);
  } },
  { id: 'oben', w: 80, h: 98, peel: 3, draw(c) {
    plate(c, 80, 98, PAPER, INK);
    for (const x of [-16, 16]) path(c, `M${x}-39L${x + 14.5}-19H${x + 6.5}V4H${x - 6.5}V-19H${x - 14.5}Z`, INK);
    box(c, -31, 8.4, 62, 4.6, 1, INK);
    word(c, 'HIER OBEN', 0, 23, 17, 62); word(c, '(MEISTENS)', 0, 36.2, 10.5, 50, RED, CO);
  } },
  { id: 'eilt', w: 116, h: 64, draw(c) {
    const para = (k) => `M${-44 + k}${-32 + k}H${58 - k * 1.5}L${44 - k} ${32 - k}H${-58 + k * 1.5}Z`;
    path(c, para(2), PAPER, PAPER, 4); path(c, para(4.6), ORANGE, ORANGE, 2);
    for (const [x, y, w] of [[-41, -17, 19], [-46, -7, 21], [-45, 3, 16]]) path(c, `M${x} ${y}H${x + w}L${x + w - 2} ${y + 5}H${x - 2}Z`, INK);
    c.save(); c.transform(1, 0, -0.22, 1, 0, 0); word(c, 'EILT', 11, -6, 48, 68, PAPER); word(c, 'WAR GESTERN FÄLLIG', 0, 20, 11.5, 78, INK, CO); c.restore();
  } },
  { id: 'stapeln', w: 94, h: 94, peel: 3, draw(c) {
    plate(c, 94, 94, PAPER, INK);
    box(c, -20, -11, 40, 24, 2, INK); box(c, -5, -11, 10, 8, 0, PAPER); box(c, -18.4, -36.4, 36.8, 21, 1.5, null, INK, 3.4);
    for (const [k, w] of [[PAPER, 9], [RED, 6]]) path(c, 'M-27-38L27-14M27-38L-27-14', null, k, w);
    word(c, 'NICHT STAPELN', 0, 23.5, 20, 78, INK, CO); word(c, 'DRAUFHÜPFEN OK', 0, 35.6, 10, 70, RED, CO);
  } },
  { id: 'langsam', w: 110, h: 90, cut: 2.4, draw(c) {
    disc(c, 0, 0, 42, PAPER); disc(c, 0, 0, 38, null, RED, 7.5);
    path(c, 'M-29 9C-20 6-14 5-6 5C8 5 14 2 16-8C17-15 21-19 26-18C30-17 31-12 28-8C24-2 23 9 10 10Z', INK, INK, 2);
    path(c, 'M23-17L20-26M28-17L30-26', null, INK, 2); disc(c, 19.6, -27, 2, INK); disc(c, 30.4, -27, 2, INK); disc(c, 26, -13, 1.6, PAPER);
    disc(c, -6, -8, 16.5, ORANGE, INK, 2.8); path(c, 'M-6-8C-4-12-11-12-11-7C-11-1-1-1 0-8C1-17-15-18-17-7', null, INK, 2.6);
    ribbon(c, 23, 105, 21, INK, 'ZU LANGSAM', 21);
  } },
  { id: 'mir', w: 106, h: 78, peel: 3, draw(c) {
    plate(c, 106, 78, PAPER); path(c, 'M-50.6-10.6V-32.4A4.2 4.2 0 0 1-46.4-36.6H46.4A4.2 4.2 0 0 1 50.6-32.4V-10.6Z', GREEN);
    word(c, 'GEHÖRT', 0, -22.4, 23, 80, PAPER);
    path(c, 'M-33 27L-29-1L-17 18L-5-2L-1 26M12 0L13.5 26M26 27L25 0C38-5 45 8 27 13L43 27', null, NAVY, 6);
  } },
  { id: 'digga', deed: 'first', w: 114, h: 76, draw(c) {
    oval(c, 0, 0, 57, 38, PAPER); oval(c, 0, 0, 54.4, 35.4, NAVY); oval(c, 0, 0, 51, 32, null, ORANGE, 1.6);
    word(c, 'DIGGA', 0, -13, 27, 70, PAPER); word(c, 'CARGO', 0, 7.5, 27, 74, ORANGE); word(c, 'SEIT VORHIN', 0, 23, 9.6, 44, PAPER, CO);
  } },
  { id: 'unfall', deed: 'streak5', w: 114, h: 72, peel: 3, draw(c) {
    plate(c, 114, 72, GREEN, PAPER);
    box(c, -47, -25, 36, 50, 3, PAPER); box(c, -47, -0.7, 36, 1.4, 0, '#d8d0bd'); word(c, '0', -29, 0, 56, 31, RED);
    for (const [t, y] of [['TAGE', -17], ['OHNE', 0], ['UNFALL', 17]]) word(c, t, 21, y, 19, 55, PAPER);
  } },
  { id: 'moewe', deed: 'gull', w: 102, h: 94, cut: 2.4, draw(c) {
    disc(c, -3, 3, 39, '#2f7690');
    c.save(); c.beginPath(); c.rect(-60, -60, 120, 63); c.arc(-3, 3, 39, 0, Math.PI); c.clip();
    path(c, 'M-26-21A21 21 0 0 1 16-22C16-8 27 8 31 60H-48C-44 24-26 4-26-21Z', '#ffffff', INK, 2.8);
    path(c, 'M-48 60C-46 24-34 6-22 8C-6 14-4 36-6 60Z', '#9fb1bb', INK, 2.4); c.restore();
    path(c, 'M13-29C26-34 40-30 46-18C47.6-12 44.6-9.6 42-11.6C37-17 27-18 14-16Z', ORANGE, INK, 2.4);
    path(c, 'M14-16C25-18 33-16 36.4-12.4C30-7.4 21-7.6 13-11Z', '#d9600f', INK, 2.4);
    disc(c, 2.4, -26, 6, '#ffffff', INK, 2.4); disc(c, 4.4, -25, 2.9, INK); path(c, 'M-8-36L11-30.4', null, INK, 4.4);
    ribbon(c, 31, 84, 23, RED, 'MEINS!', 25);
  } },
  { id: 'fisch', deed: 'score3000', w: 116, h: 84, cut: 2.4, draw(c) {
    path(c, 'M-41 4H41C43 20 30 25 0 25S-43 20-41 4Z', '#cf8436', INK, 2.6);
    path(c, 'M-43 3C-40 13-33 5-28 10S-16 5-11 10S1 5 6 10S18 5 23 10S38 11 43 3Z', '#4f9a43', INK, 2.2);
    path(c, 'M-54-3C-42-15 26-15 38-6L53-15C49.6-6 49.6 0 53 8L38 2C26 9-42 9-54-3Z', '#8db3c4', INK, 2.6); path(c, 'M-34-10C-10-14 18-13 34-7', null, '#5a8296', 3);
    disc(c, -44.6, -4, 2.3, '#ffffff', INK, 1.6); path(c, 'M-37-9C-34-5-34-1-37 3', null, INK, 1.8);
    for (const x of [-16, 3, 21]) oval(c, x, -10, 9, 3.4, null, '#f3e8f0', 2.8);
    path(c, 'M-39-10C-41-31-22-38 0-38S41-31 39-10C22-6-22-6-39-10Z', '#e09a45', INK, 2.6); path(c, 'M-28-23C-24-31-12-33-4-33', null, '#f6cf8e', 3.4);
    for (const [x, y] of [[4, -24], [16, -28], [26, -19], [12, -17], [-8, -21], [-20, -17]]) turned(c, x * 7, x, y, () => oval(c, 0, 0, 2.2, 1.1, '#fbe9c2'));
    ribbon(c, 26, 92, 22, NAVY, 'MAHLZEIT', 24);
  } },
  { id: 'zange', deed: 'back', w: 110, h: 88, cut: 2.4, draw(c) {
    turned(c, -27, -1.5, -5.5, () => { c.scale(0.94, 0.94);
      path(c, 'M-6-17H38C45-17 49-13 49-6V20L39 16.6V3C39-2 37-4.6 32-4.6H-6Z', STEEL, INK, 2.6);
      path(c, 'M-52-3C-53-8-48-9-43-8L4-7H26V8H4L-43 8C-48 9-53 8-52 3Z', RED, INK, 2.6); path(c, 'M14 7H26V17.6L14 21Z', STEEL, INK, 2.6);
      path(c, 'M-34 0H4', null, '#8f1d10', 4.6); disc(c, -43.4, 0, 2.7, PAPER, INK, 1.8);
      for (const y of [5, 9.4, 13.8]) path(c, `M39 ${y}L35.6 ${y + 2}M26 ${y + 3}L29 ${y + 1}`, null, INK, 1.9);
      box(c, 3, -20, 12, 17, 2, '#4b575f', INK, 2.4); for (const x of [6, 9, 12]) path(c, `M${x}-18V-5`, null, INK, 1.3);
    });
    ribbon(c, 28, 104, 22, INK, 'PASST SCHON', 23);
  } },
  { id: 'krone', deed: 'win', w: 110, h: 90, cut: 2.4, draw(c) {
    path(c, 'M-38 14L-45-19L-21-2L0-31L21-2L45-19L38 14Z', GOLD, INK, 3); path(c, 'M-38 14L-45-19L-21-2L-27 14ZM0-31L21-2L16 14H0Z', '#d98a10');
    path(c, 'M-38 14L-45-19L-21-2L0-31L21-2L45-19L38 14Z', null, INK, 3);
    for (const [x, y, r] of [[-45, -22, 5], [0, -34, 5.6], [45, -22, 5]]) disc(c, x, y, r, RED, INK, 2.6);
    path(c, 'M0-10L6-2L0 6L-6-2Z', PAPER, INK, 2.2);
    ribbon(c, 25, 101, 23, NAVY, 'GELIEFERT', 25);
  } },
  { id: 'blitz', deed: 'kmh60', w: 90, h: 100, peel: 3, draw(c) {
    box(c, -45, -50, 90, 100, 3, '#fffdf6'); box(c, -40, -45, 80, 60, 1, '#59646b'); c.save(); c.beginPath(); c.rect(-40, -45, 80, 60); c.clip();
    for (let i = 0; i < 16; i++) box(c, -50 + (i * 37) % 40, -44 + i * 3.8, 34 + (i * 23) % 40, 1.7, 1, i % 3 ? '#6d7a82' : '#7f8c94');
    path(c, 'M-25 18C-25-2-14-6 1-6S27-2 27 18Z', '#d5dcdf', INK, 2.6); disc(c, 1, -16, 16, '#eef2f3', INK, 2.8); box(c, -9, -22, 24, 11, 5, INK); path(c, 'M-4-18H4', null, '#ffffff', 2.4);
    path(c, 'M-40-30L-20-26M-40-12L-19-12M-40 6L-26 4', null, '#eef2f3', 2.6);
    path(c, 'M30-42L32-34L40-36L34-30L40-24L32-26L30-18L28-26L20-24L26-30L20-36L28-34Z', '#ffffff'); c.restore();
    for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) path(c, `M${x * 35} ${-15 + y * 17}V${-15 + y * 25}H${x * 27}`, null, '#ffffff', 1.8);
    word(c, '128 KM/H', 0, 25.6, 21, 78, RED); word(c, 'BITTE LÄCHELN', 0, 40, 13, 74, INK, CO);
  } },
  { id: 'neujahr', deed: 'rocket', w: 116, h: 92, draw(c) {
    const burst = (rx, ry, k, fill) => { c.beginPath(); for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, q = i % 2 ? k : 1; c.lineTo(Math.cos(a) * rx * q, Math.sin(a) * ry * q); } c.closePath(); put(c, fill, fill, 1.5); };
    burst(57, 45, 0.86, PAPER); burst(53, 41, 0.86, RED); oval(c, 0, 0, 43, 32, '#142746');
    for (const [x, y, r, k] of [[-24, -20, 8, ORANGE], [25, -19, 8, '#8fd0dc'], [1, -23, 6.5, PAPER]]) for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; path(c, `M${x + Math.cos(a) * r * 0.35} ${y + Math.sin(a) * r * 0.35}L${x + Math.cos(a) * r} ${y + Math.sin(a) * r}`, null, k, 1.5); }
    word(c, '2027', 0, -1, 36, 76, PAPER); word(c, 'GUTEN RUTSCH', 0, 19, 11.5, 50, GOLD, CO);
  } },
  { id: 'haken', deed: 'hook', w: 104, h: 104, draw(c) {
    const dia = (r, fill, line, lw) => path(c, `M0 ${-r}L${r} 0L0 ${r}L${-r} 0Z`, fill, line, lw);
    dia(49, PAPER, PAPER, 6); dia(45.4, ORANGE, ORANGE, 5); dia(42.6, null, INK, 1.3); path(c, 'M-43.5 2.5H43.5L27 19H-27Z', ORANGE);
    disc(c, 0, -29.5, 3.6, null, INK, 3.2); path(c, 'M0-25V-19', null, INK, 5.4);
    path(c, 'M0-19C12-18 13-1 0-0.6C-6-0.6-10-4-10.6-9', null, INK, 5.8); path(c, 'M-13.6-7L-10.8-14L-7-8Z', INK, INK, 1);
    word(c, 'EINHAKEN', 0, 10, 20, 62); word(c, 'BITTE', 0, 23.4, 12, 26, PAPER, CO);
  } },
  { id: 'nass', deed: 'bath', w: 84, h: 100, peel: 3, draw(c) {
    plate(c, 84, 100, PAPER, NAVY);
    for (const [x, y] of [[-25, -35], [-9, -40], [8, -40], [24, -35]]) path(c, `M${x} ${y - 4}C${x + 4} ${y + 2} ${x + 2.6} ${y + 5} ${x} ${y + 5}S${x - 4} ${y + 2} ${x} ${y - 4}Z`, '#3d86b0');
    path(c, 'M-30-6A30 25 0 0 1 30-6C25-11 19-11 15-6C10-11 5-11 0-6C-5-11-10-11-15-6C-19-11-25-11-30-6Z', NAVY); path(c, 'M0-8V9C0 15 9 15 9 9', null, NAVY, 3.4);
    word(c, 'VOR NÄSSE', 0, 25, 14.5, 66, NAVY); word(c, 'SCHÜTZEN', 0, 37.4, 14.5, 66, NAVY);
    turned(c, -13, 0, -4, () => { box(c, -31, -10.5, 62, 21, 2, '#f8f3e7e6', RED, 2.6); word(c, 'ZU SPÄT', 0, 0, 19, 54, RED); });
  } },
];

/* ------------------------------------------------------------- Druckbogen */
// Alle Motive in Reihen auf einem Blatt. at[id] = Lage in Punkten
export const SHEET = (() => {
  const px = 5.4, W = 2560, gap = 24, at = {};
  let x = gap, y = gap, row = 0;
  for (const m of [...MOTIFS].sort((a, b) => b.h - a.h)) {
    const w = Math.round(m.w * px), h = Math.round(m.h * px);
    if (x + w + gap > W) { x = gap; y += row + gap; row = 0; }
    at[m.id] = { x, y, w, h }; x += w + gap; row = Math.max(row, h);
  }
  return { px, W, H: Math.ceil((y + row + gap) / 64) * 64, at };
})();

// Ein Umriss malt sein Motiv 32 Mal übereinander, das dauert je rund 40 ms. Davor wartet der Maler auf pause(), sonst steht die Seite beim Laden 0,2 s still
export async function paintSheet(cv, pause = () => {}) {
  const { px, W, H, at } = SHEET, sheet = (w, h) => { const k = document.createElement('canvas'); k.width = w; k.height = h; return k; };
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  c.fillStyle = 'rgba(248,243,231,.004)'; c.fillRect(0, 0, W, H); // fast durchsichtiges Papier: sonst zieht der Texturfilter einen dunklen Saum um jeden Rand
  for (const m of MOTIFS) {
    if (m.cut) await pause();
    const { x, y, w, h } = at[m.id], art = sheet(w, h), a = art.getContext('2d');
    a.setTransform(px, 0, 0, px, w / 2, h / 2); m.draw(a);
    if (m.cut) {
      const rim = sheet(w, h), r = rim.getContext('2d');
      for (let i = 0; i < 32; i++) r.drawImage(art, Math.cos(i / 32 * 6.2832) * m.cut * px, Math.sin(i / 32 * 6.2832) * m.cut * px);
      r.globalCompositeOperation = 'source-in'; r.fillStyle = PAPER; r.fillRect(0, 0, w, h);
      c.drawImage(rim, x, y);
    }
    c.drawImage(art, x, y);
  }
  return cv;
}
