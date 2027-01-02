// Ereignisse, die ein Client schickt, werden hier Feld für Feld neu gebaut. Was nicht passt, wirft, und das Match lässt das Ereignis weg.
// So kann niemand Müll oder riesige Texte an die anderen weiterreichen.
const num = (x, lim = 3000, low = -lim) => {
  if (typeof x !== 'number' || !(x >= low && x <= lim)) throw new Error('keine Zahl');
  return x;
};
const opt = (x, lim, low) => (x === undefined || x === null ? 0 : num(x, lim, low));
const slot = (x) => { if (!Number.isInteger(x) || x < 0 || x > 4) throw new Error('keine Waffe'); return x; };
const point = (d) => ({ x: num(d.x), y: num(d.y), z: num(d.z) });
const word = (x) => (typeof x === 'string' && /^[a-z]{1,12}$/i.test(x) ? x : null);
const name = (x) => { if (typeof x !== 'string' || !x || x.length > 12) throw new Error('kein Kämpfer'); return x; };

export const MOVES = new Set(['jump', 'perfect', 'land', 'slide', 'walljump', 'skim', 'wallrun', 'wallrunEnd', 'hook', 'unhook', 'hookMiss', 'hookNo', 'mantle', 'pad', 'surf', 'surfEnd']);
const TAGS = ['noscope', 'longshot', 'airshot', 'direct', 'backstab', 'self'];

export const clean = {
  move(d) {
    if (!MOVES.has(d.what)) throw new Error('unbekannt');
    return { what: d.what, v: typeof d.v === 'object' && d.v ? point(d.v) : opt(d.v), ...point(d), foot: word(d.foot) ?? 'stone', speed: opt(d.speed, 200, 0) };
  },
  shot(d) {
    if (!Array.isArray(d.rays) || d.rays.length > 12) throw new Error('zu viele Kugeln');
    const o = {
      slot: slot(d.slot), ox: num(d.ox), oy: num(d.oy), oz: num(d.oz),
      rays: d.rays.map((r) => ({ ...point(r), nx: opt(r.nx, 2), ny: opt(r.ny, 2), nz: opt(r.nz, 2), foot: word(r.foot) })),
    };
    // Rakete: daraus zeichnet jeder selbst den Flug
    if (d.n !== undefined) Object.assign(o, { n: num(d.n, 1e6, 0), dx: num(d.dx, 2), dy: num(d.dy, 2), dz: num(d.dz, 2), v: num(d.v, 200, 0), life: num(d.life, 20, 0) });
    return o;
  },
  boom(d) { return { slot: slot(d.slot), n: opt(d.n, 1e6, 0), ...point(d), r: num(d.r, 20, 0), nx: opt(d.nx, 2), ny: opt(d.ny, 2), nz: opt(d.nz, 2), foot: word(d.foot) }; },
  swing: (d) => ({ slot: slot(d.slot), t: opt(d.t, 20, 0) }),
  reload: (d) => ({ slot: slot(d.slot), t: opt(d.t, 20, 0), part: word(d.part) ?? 'mag' }),
  switch: (d) => ({ slot: slot(d.slot), t: opt(d.t, 20, 0) }),
  dry: (d) => ({ slot: slot(d.slot), t: 0 }),
  // Ob es das Motiv gibt, weiß erst js/sticker.js, und das übergeht unbekannte
  sticker(d) {
    if (typeof d.motif !== 'string' || !/^[a-z]{1,12}$/.test(d.motif)) throw new Error('kein Motiv');
    return { motif: d.motif, ...point(d), nx: num(d.nx, 2), ny: num(d.ny, 2), nz: num(d.nz, 2), a: num(d.a, 7) };
  },
  hit(d) {
    return {
      to: name(d.to), dmg: num(d.dmg, 400, 0), head: d.head === true, slot: slot(d.slot), ...point(d), dx: opt(d.dx, 2), dy: opt(d.dy, 2), dz: opt(d.dz, 2), dist: opt(d.dist, 1000, 0),
      tags: [...new Set(Array.isArray(d.tags) ? d.tags : [])].filter((t) => TAGS.includes(t)), // jeder höchstens einmal, denn jeder bringt Punkte
    };
  },
  push: (d) => ({ to: name(d.to), x: num(d.x, 60), y: num(d.y, 60), z: num(d.z, 60) }), // beim Flipperautomaten bis zu 35
};
