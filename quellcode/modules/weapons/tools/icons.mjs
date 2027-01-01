// Einfarbige Zeichen für HUD, Killfeed und Menü: node modules/weapons/tools/icons.mjs [kontrollblatt.png]
// Schreibt icons.js. Mit Bildnamen kommt ein Kontrollblatt dazu: Modell, Zeichnung über der Vorlage, alle Größen auf dunkel und hell.
//
// Vorlage ist die echte Seitenansicht: Modelle bauen, Dreiecke projizieren, vereinigen, vereinfachen. Im Killfeed ist eine Waffe aber nur 20 px hoch,
// da läuft jede Lücke unter 2,5 Einheiten zu. Darum liegt über der Vorlage eine Zeichnung von Hand, die weglässt und übertreibt.
// Die Deckung (62 bis 77 %) misst beide aneinander: Fällt sie, hat sich ein Modell geändert und seine Zeichnung muss nach.
// So bleibt es eine Familie: volle Breite, gerade Kanten, Ecken schräg gebrochen, Striche ab 3 und ausgesparte Linien GAP breit, wie die Stege der Schablonenschrift im Menü.
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { THREE } from '../../../js/lib.js';
import { MODELS } from '../models/index.js';

const GAP = 3, MAX = 1200, png = process.argv[2];

/* ------------------------------------------------------- Zeichnungen
   add Formen, cut Löcher, line ausgesparte Linien: SVG-Pfade, nur M L H V z und absolut.
   u, v: Stützstellen [mm im Modell, Einheit im Zeichen]. Lange Läufe sind gestaucht, sonst bliebe dem Rest zu wenig Höhe. */
const GUNS = [{
  id: 'ar', u: [[-268, 6], [178, 78], [334, 102], [452, 121]], v: [[-137, 45.5], [108, 8], [162, 2]],
  add: `M6 10L8 8H11V10H34V8H66V3.5L67.5 2H70.5L72 3.5V8H101L103 10V11H107V10L109 8H119L121 10V17L119 19H109L107 17V16H103V20L99 23L95 20
    H78L77 27L80.5 42L79 44L69 46.5L67 45L63 29H52L50 26L48 34L46 36L40 34.5L39 32.5L42 20H34L17 29H8L6 27z`,
  cut: 'M11 15H31L15 24.5H11z M53.5 20H61V26H55z M66.5 28L73 27L75.5 38.5L69 40.2z',
  line: 'M84 18L88 10.5 M93 18L97 10.5',
}, {
  id: 'shotgun', u: [[-284, 4], [515, 124]], v: [[-85, 42], [92, 10], [113, 6]],
  add: `M4 22L6 20H30L36 24H41L47 19L51 28L45 38L39 39L35 35H29L9 41.7V42H6L4 40z
    M44 21L53 10H114L118 8V6H122V8L124 10V18H72V21H118V26H108V29L106 31H86L84 29V26H66L63 35H53z`,
  cut: 'M54.5 26H61.5L60 32H56z',
  line: 'M10.5 16V44 M42.5 17L53 37 M91.5 20V32 M100.5 20V32 M109.5 20V32',
}, {
  id: 'sniper', u: [[-312, 2], [340, 87], [752, 115], [844, 126]], v: [[-90, 45], [183, 1]],
  add: `M34 5L36 3H41L46 5H55V2.5L56.5 1H59.5L61 2.5V5H71L77 3H86L88 5V12L86 14H77L71 11H70V19H75L78 20.5H112V18L114 16H117V20.5H120V16H124L126 18V27L124 29H120V25H117V29H114L112 27V25H98
    L88 28L76 29H68V39L66 41H55V38H44L42 45H4L2 43V22L4 20H21L25 23H34V21L36 19H45V11L41 13H36L34 11z`,
  cut: 'M7.5 28H37.5L35 40.5H10.5L7.5 37.5z M47.5 29H55V34.5H47.5z M50 11H65V19H50z',
}, {
  id: 'rocket', u: [[-309, 4], [577, 124]], v: [[-102, 45], [175, 2], [238, 0]],
  add: `M4 17L7 14H11V37H7L4 34z M58 4L60 2H109V13H58z M112 2L124 7.5L112 13z M112 16L124 21.5L112 27z
    M14 21H58V16H109V27H95L98 43L92 45L87 27H67L64 30V36L62 38H51L49 35L47 45H39L37 43L41 29H14z`,
  cut: 'M53 30H60V34.5H54z',
  line: 'M68 14L74 1 M82 14L88 1',
}, {
  id: 'melee', u: [[-116, 6], [446, 122]], v: [[-69, 6], [64, 42]], // Maul nach unten wie beim Schlag
  add: `M5 21L8 18H14L17 19H68L74 17H58V11L60 9H79V8L81 6H92L94 8V9H116L122 15V34L116 42L111 38.5L108 35.5L111 32.5L108 29.5L111 26.5L108 23.5L111 20.5V17H99V20.5L102 23.5L99 26.5L102 29.5L99 32.5V39H90
    L78 36L66 29H17L14 30H8L5 27z`,
  cut: 'M8.5 24L10.5 21.5H13.5L15.5 24L13.5 26.5H10.5z',
  line: 'M83.5 9.5V20 M89.5 9.5V20',
}];

const SIGNS = [{
  id: 'head', // Der Helm fliegt vom Schädel. Im Killfeed kommt der Schuss von links, also hebt er dort ab
  add: `M3.4 15.5L4.7 11.2L9.5 12.6L12.2 6.6L17.3 3.4L21.8 2.4L18.4 14.1L20.8 14.8L24.4 2.3L26.3 1.3L32 2.9L33 4.8L29.5 17.3L31.9 17.9L35.2 6.2L38.5 9.4L41.1 14.9L40.2 21.4L45 22.8L43.8 27.1z
    M7 27.5H37V37.5L33 41V47H11V41L7 37.5z`,
  cut: 'M11.5 31H19V37.5H11.5z M25 31H32.5V37.5H25z M17 42.5H19.5V48H17z M24.5 42.5H27V48H24.5z',
}, {
  id: 'boom',
  add: 'M29 1.5L31.5 13H41L37.5 21.5L46.5 29L35 31.5V41L26.5 37.5L19 46.5L16.5 35H7L10.5 26.5L1.5 19L13 16.5V7L21.5 10.5z',
  cut: 'M24 14.5L26.5 21L33.5 21.5L28.5 26L30 32.5L24 29L18 32.5L19.5 26L14.5 21.5L21.5 21z',
}, {
  id: 'fall', // Hand aus dem Wasser
  add: `M18 34.75V30L14 26.5L5 19V16L7 14H9.5L14.5 18L12.5 8L14.5 6H17L18.5 7L20.5 17H22.5V3.5L24 2H26.5L28 3.5V17H30L32.5 8L34 7H36.5L38 9L35 24L32 29.5V33.25L27 37H21z
    M1 47V40.5L9 34.5H13L21 40.5H27L35 34.5H39L47 40.5V47L39 41H35L27 47H21L13 41H9z`,
}];

/* ------------------------------------------------------- Pfade */
// 'M0 0H4V4z' -> [[[0, 0], [4, 0], [4, 4]]]
const points = (d = '') => d.split('M').slice(1).map((s) => {
  const P = []; let x, y;
  for (const [, c, a] of `L${s}`.matchAll(/([LHV])([^LHVz]*)/g)) {
    const v = a.trim().split(' ').map(Number);
    if (c === 'H') x = v[0]; else if (c === 'V') y = v[0]; else [x, y] = v;
    P.push([x, y]);
  }
  return P;
});
const path = (rings) => rings.map((ring) => {
  const P = ring.map((p) => p.map((v) => +v.toFixed(2)));
  return P.map(([x, y], i) => (!i ? `M${x} ${y}` : x === P[i - 1][0] ? `V${y}` : y === P[i - 1][1] ? `H${x}` : `L${x} ${y}`)).join('') + 'z';
}).join('');

/* ------------------------------------------------------- Vorlage */
// Alle Dreiecke von der Seite, in mm: [nach vorn, nach oben]. Die Zange liegt schräg in der Faust, sie zählt in ihrer eigenen Ebene: [zum Maul, nach unten]
function side(slot) {
  const { root } = MODELS[slot].build(), melee = slot === 4, back = new THREE.Matrix4(), v = new THREE.Vector3(), out = [];
  root.updateMatrixWorld(true);
  if (melee) back.copy(root.children[0].matrixWorld).invert();
  root.traverse((m) => {
    if (!m.isMesh || !m.visible || m.material.transparent) return;
    const p = m.geometry.attributes.position, M = back.clone().multiply(m.matrixWorld);
    for (let i = 0; i < p.count; i++) { v.fromBufferAttribute(p, i).applyMatrix4(M).multiplyScalar(1000); out.push(melee ? [v.y, -v.z] : [-v.z, v.y]); }
  });
  return out;
}

// Vereinigen und Abziehen kann shapely am besten. Es wird nur hier gebraucht: pip install shapely
const PY = `
import sys, json, numpy as np, shapely as S
from shapely import Polygon, LineString, unary_union as U
grow = lambda g, r: g.buffer(r, join_style='mitre', mitre_limit=3)
def rings(g):  # außen und innen gegenläufig, dann stimmen die Löcher auch ohne fill-rule
    g = S.simplify(S.orient_polygons(g), .01)
    return [list(r.coords)[:-1] for p in getattr(g, 'geoms', [g]) for r in (p.exterior, *p.interiors)]
out = []
for q in json.load(sys.stdin):
    add, cut = ([Polygon(r) for r in q[k]] for k in ('add', 'cut'))
    for p in add + cut: assert p.is_valid, (q['id'], 'Umriss kreuzt sich selbst', p.wkt)
    g = U(add).difference(U(cut + [LineString(l).buffer(q['gap'] / 2, cap_style='flat', join_style='mitre') for l in q['line']]))
    # zu dünn: Fläche der Striche unter 2,9 Einheiten. zu eng: Fläche der Lücken unter 2,4 (bei der Zange sind das die Zähne)
    r = dict(id=q['id'], rings=rings(g), box=g.bounds, thin=(g - grow(grow(grow(g, -1.45), 1.45), .05)).area, tight=(grow(grow(g, 1.2), -1.2) - grow(g, .05)).area)
    if q.get('side'):
        u = U([p.buffer(0) for p in map(Polygon, np.reshape(q['side'], (-1, 3, 2))) if p.area > 1e-3])
        u = S.transform(S.segmentize(u, 5), lambda c: np.stack([np.interp(c[:, i], *np.transpose(q[k])) for i, k in enumerate('uv')], 1)).buffer(0)
        u = S.simplify(grow(grow(grow(u, .4), -.8), .4), .3)
        r |= dict(under=rings(u), fit=(u & g).area / (u | g).area)
    out.append(r)
print(json.dumps(out))`;
function build(list) {
  const r = spawnSync(process.env.PYTHON ?? 'python3', ['-I', '-c', PY], { input: JSON.stringify(list), encoding: 'utf8', maxBuffer: 1 << 26 });
  if (r.status) throw new Error(r.stderr);
  return JSON.parse(r.stdout);
}

const parsed = (o) => ({ ...o, gap: GAP, add: points(o.add), cut: points(o.cut), line: points(o.line) });
const icons = build([...GUNS.map((o, i) => parsed({ ...o, side: side(i) })), ...SIGNS.map(parsed)]).map((o, i) => ({ ...o, viewBox: i < GUNS.length ? '0 0 128 48' : '0 0 48 48', path: path(o.rings) }));
for (const o of icons) {
  const [x0, y0, x1, y1] = o.box, [, , w, h] = o.viewBox.split(' ');
  if (x0 < 0 || y0 < 0 || x1 > w || y1 > h || o.path.length > MAX) throw new Error(`${o.id}: ragt aus dem Rahmen oder ist zu lang`);
  console.log(`${o.id.padEnd(8)} ${String(o.path.length).padStart(4)} Zeichen   zu dünn ${o.thin.toFixed(1)}   zu eng ${o.tight.toFixed(1)}${o.fit ? `   Deckung ${Math.round(o.fit * 100)} %` : ''}`);
}

const entry = (o) => `{ viewBox: '${o.viewBox}', path: '${o.path}' }`;
writeFileSync(new URL('../icons.js', import.meta.url), `// Einfarbige Zeichen für HUD, Killfeed und Menü, erzeugt von tools/icons.mjs. Dort stehen die Zeichnungen, hier nichts von Hand ändern.
// <svg viewBox="\${o.viewBox}" fill="currentColor"><path fill-rule="evenodd" d="\${o.path}"/></svg> oder dasselbe als CSS-Maske. Lesbar ab 16 px Höhe.

// Index = slot: ar, shotgun, sniper, rocket, melee. Mündung nach rechts
export const WEAPON_ICONS = [
${icons.slice(0, GUNS.length).map((o) => `  ${entry(o)},`).join('\n')}
];

// head = Kopftreffer, boom = Explosion, fall = ins Wasser gefallen
export const ICONS = {
${icons.slice(GUNS.length).map((o) => `  ${o.id}: ${entry(o)},`).join('\n')}
};
`);
if (png) await sheet();

/* ------------------------------------------------------- Kontrollblatt */
async function sheet() {
  const { serve } = await import('../../../tools/serve.mjs'), { open } = await import('../../../tools/chrome.mjs');
  const server = await serve(0), { browser, page } = await open(`http://localhost:${server.address().port}/modules/weapons/range/viewer.html`, { quiet: true });
  try {
    await page.waitForFunction('window.ready', null, { timeout: 30000 });
    const photos = await page.evaluate(() => V.MODELS.map((M, slot) => {
      let o = M.build().root;
      if (slot === 4) { o = o.children[0]; o.rotation.set(-Math.PI / 2, 0, 0); }
      V.turn(o, { views: ['rechts'], cols: 1, w: 420, h: 170 });
      return V.sheet.toDataURL();
    }));
    const svg = (o, h, more = '') => `<svg viewBox="${o.viewBox}" height="${h}">${more}<path fill="currentColor" fill-rule="evenodd" d="${o.path}"/></svg>`;
    const sizes = (o) => [96, 36, 24, 18].map((h) => svg(o, h)).join('');
    await page.setContent(`<style>body{margin:0;width:max-content;display:grid;grid-template-columns:repeat(4,max-content);gap:4px;background:#5d6b76}div{display:flex;align-items:center;gap:18px;padding:0 18px;height:170px}
      .v{background:#20262c;color:rgb(255 255 255/.55)}.d{background:#1a2229;color:#fff}.l{background:#f1f0ea;color:#1a2229}</style>${icons.map((o, i) => `${photos[i] ? `<img src="${photos[i]}">` : '<div></div>'}
      <div class="v">${svg(o, 144, o.under ? `<path fill="#f0742a" fill-rule="evenodd" d="${path(o.under)}"/>` : '')}</div><div class="d">${sizes(o)}</div><div class="l">${sizes(o)}</div>`).join('')}`);
    const [width, height] = await page.evaluate(() => [document.body.scrollWidth, document.body.scrollHeight]);
    await page.setViewportSize({ width, height });
    await page.screenshot({ path: png });
    console.log('Kontrollblatt:', png);
  } finally { await browser.close(); server.close(); }
}
