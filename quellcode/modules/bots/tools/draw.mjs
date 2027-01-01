// Mini-Zeichenbrett für Draufsichten: Pixel, Linien, Kreise, PNG. Nur zum Anschauen beim Entwickeln.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const FONT = { // 3x5
  0: '757', 1: '262', 2: '617', 3: '717', 4: '551', 5: '747', 6: '747', 7: '711', 8: '777', 9: '757',
};
const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcTable[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

export class Canvas {
  constructor(w, h, bg = [18, 20, 26]) { this.w = w; this.h = h; this.d = new Uint8Array(w * h * 3); for (let i = 0; i < w * h; i++) this.d.set(bg, i * 3); }
  px(x, y, c, a = 1) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    for (let k = 0; k < 3; k++) this.d[i + k] = this.d[i + k] * (1 - a) + c[k] * a;
  }
  rect(x, y, w, h, c, a = 1) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c, a); }
  line(x0, y0, x1, y1, c, a = 1, t = 1) {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0)));
    for (let i = 0; i <= n; i++) { const x = x0 + (x1 - x0) * i / n, y = y0 + (y1 - y0) * i / n; if (t <= 1) this.px(x, y, c, a); else this.disc(x, y, t / 2, c, a); }
  }
  disc(x, y, r, c, a = 1) { for (let j = -Math.ceil(r); j <= r; j++) for (let i = -Math.ceil(r); i <= r; i++) if (i * i + j * j <= r * r + 0.3) this.px(x + i, y + j, c, a); }
  save(file) {
    const raw = Buffer.alloc((this.w * 3 + 1) * this.h);
    for (let y = 0; y < this.h; y++) Buffer.from(this.d.buffer, y * this.w * 3, this.w * 3).copy(raw, y * (this.w * 3 + 1) + 1);
    const chunk = (t, b) => { const o = Buffer.alloc(b.length + 12); o.writeUInt32BE(b.length); o.write(t, 4, 'ascii'); b.copy(o, 8); o.writeUInt32BE(crc(o.subarray(4, 8 + b.length)), 8 + b.length); return o; };
    const head = Buffer.alloc(13); head.writeUInt32BE(this.w); head.writeUInt32BE(this.h, 4); head[8] = 8; head[9] = 2;
    writeFileSync(file, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
  }
}

// Draufsicht des Wegenetzes. Höhe als Helligkeit, Kanten farbig.
export function drawNav(nav, scale = 6, { edges = true, nodes = false } = {}) {
  const px = (x) => (x - nav.x0 + 0.25) * scale * 2 / 2, w = Math.ceil(nav.nx * 0.5 * scale), h = Math.ceil(nav.nz * 0.5 * scale);
  const C = new Canvas(w, h);
  const X = (x) => (x - nav.x0) * scale + scale * 0.25, Z = (z) => (z - nav.z0) * scale + scale * 0.25;
  const order = Array.from({ length: nav.n }, (_, i) => i).sort((a, b) => nav.y[a] - nav.y[b]);
  for (const c of order) {
    const t = Math.min(1, Math.max(0, (nav.y[c] + 1) / 13)), wall = nav.wall[c] === 0, main = nav.comp[nav.own[c]] === nav.mainPart;
    const col = main ? [60 + 150 * t, 80 + 120 * t, 105 + 110 * t] : [120, 40, 40];
    const k = wall ? 0.75 : 1;
    C.rect(Math.floor((nav.ix[c] * 0.5) * scale), Math.floor((nav.iz[c] * 0.5) * scale), Math.ceil(scale / 2), Math.ceil(scale / 2), [col[0] * k, col[1] * k, col[2] * k]);
  }
  const COLS = [null, [80, 160, 255], [90, 230, 120], [255, 200, 60], [255, 90, 220], [255, 70, 50]];
  if (edges) for (const l of nav.edges) for (const e of l) if (e.kind && COLS[e.kind]) C.line(X(nav.X(e.from)), Z(nav.Z(e.from)), X(nav.X(e.to)), Z(nav.Z(e.to)), COLS[e.kind], e.kind === 3 ? 0.35 : 0.8);
  if (nodes) for (const c of nav.nodes) C.disc(X(nav.X(c)), Z(nav.Z(c)), 1.2, [255, 255, 255], 0.8);
  return { C, X, Z };
}
