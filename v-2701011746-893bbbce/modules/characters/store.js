// Netz-Speicher: Jeder Skin und jede Waffe liegt genau einmal auf der Grafikkarte, alle hintereinander in einem
// gemeinsamen Ecken- und Indexpuffer. Gleiche Ecken werden zusammengelegt. Gezeichnet wird in Teilen: Ein Draw Call
// bekommt eine Liste von Bereichen im Indexpuffer (WEBGL_multi_draw).
const FIELDS = [['position', 'pos', 3, Float32Array, false], ['normal', 'nor', 4, Int8Array, true], ['aInk', 'ink', 4, Int8Array, true], ['aCol', 'col', 4, Uint8Array, true], ['aMeta', 'meta', 4, Uint8Array, false]];

export class Store {
  constructor(THREE, verts, index) {
    this.THREE = THREE; this.geo = new THREE.BufferGeometry();
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e5); // sonst rechnet three sie über alle Ecken aus
    this.known = new Map(); this.v = this.i = 0; this.drawn = false;
    this._room(verts, index);
  }
  _room(verts, index) {
    const { THREE, geo } = this, old = this.at;
    if (old) geo.dispose();
    this.drawn = false; this.verts = verts; this.at = {};
    for (const [name, key, size, Type, norm] of FIELDS) {
      const a = this.at[key] = new THREE.BufferAttribute(new Type(verts * size), size, norm);
      if (old) a.array.set(old[key].array.subarray(0, this.v * size));
      geo.setAttribute(name, a);
    }
    this.at.pos.onUpload(() => { this.drawn = true; });
    const list = new THREE.BufferAttribute(new Uint32Array(index), 1);
    if (old) list.array.set(this.index.array.subarray(0, this.i));
    geo.setIndex(this.index = list);
  }

  // c: Ergebnis von compile() in kit.js. Zurück kommen die Bereiche im Indexpuffer als [Anfang in Bytes, Anzahl]:
  // body = zum Malen, ink = für die Umrisslinie, depth = nur Form. reach = größter Abstand einer Ecke von ihrem Knochen.
  add(c) {
    let m = this.known.get(c);
    if (m) return m;
    const n = c.count, W = (a) => new Uint32Array(a.buffer, a.byteOffset, a.byteLength >> 2), pos = W(c.pos), nor = W(c.nor), ink = W(c.ink), col = W(c.col), meta = W(c.meta);
    // Nummer der ersten gleichen Ecke. Für Umriss und Schatten zählen weniger Merkmale (niedrigstes Byte zuerst)
    const full = weld(n, pos, [nor, ink, col, meta], [-1, -1, -1, -1]), line = weld(n, pos, [ink, col, meta], [0xffffff, 0xffffff, 255]), form = weld(n, pos, [meta], [255]);
    const place = new Int32Array(n);
    let count = 0, reach = 0;
    for (let i = 0; i < n; i++) if (full[i] === i) place[i] = count++;
    if (this.v + count > this.verts || this.i + n * 3 > this.index.count) this._room(Math.max(this.verts * 1.5 | 0, this.v + count), Math.max(this.index.count * 1.5 | 0, this.i + n * 3));
    for (const [, key, size] of FIELDS) {
      const a = this.at[key], from = c[key], to = a.array;
      for (let i = 0, o = this.v * size; i < n; i++) if (full[i] === i) for (let k = 0; k < size; k++) to[o++] = from[i * size + k];
      if (this.drawn) { a.addUpdateRange(this.v * size, count * size); a.needsUpdate = true; }
    }
    for (let i = 0; i < n; i++) reach = Math.max(reach, Math.hypot(c.pos[i * 3], c.pos[i * 3 + 1], c.pos[i * 3 + 2]));
    const at0 = this.i, I = this.index.array, base = this.v, list = (map) => {
      const from = this.i;
      for (let i = 0; i < n; i++) I[this.i++] = base + place[full[map[i]]];
      return [from * 4, this.i - from];
    };
    m = { reach, body: list(full), ink: list(line), depth: list(form) };
    if (this.drawn) { this.index.addUpdateRange(at0, this.i - at0); this.index.needsUpdate = true; }
    this.v += count;
    this.known.set(c, m);
    return m;
  }
}

// Für jede Ecke die Nummer der ersten gleichen Ecke
function weld(n, pos, rest, mask) {
  let size = 1024; while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1), out = new Int32Array(n);
  const same = (a, b) => { for (let k = 0; k < 3; k++) if (pos[a * 3 + k] !== pos[b * 3 + k]) return false; for (let k = 0; k < rest.length; k++) if ((rest[k][a] ^ rest[k][b]) & mask[k]) return false; return true; };
  for (let i = 0; i < n; i++) {
    let h = 0;
    for (let k = 0; k < 3; k++) h = Math.imul(h ^ pos[i * 3 + k], 0x9E3779B1) ^ h >>> 15;
    for (let k = 0; k < rest.length; k++) h = Math.imul(h ^ rest[k][i] & mask[k], 0x9E3779B1) ^ h >>> 15;
    h = (h ^ h >>> 13) & size - 1;
    while (table[h] >= 0 && !same(table[h], i)) h = h + 1 & size - 1;
    if (table[h] < 0) table[h] = i;
    out[i] = table[h];
  }
  return out;
}

// In Teilen zeichnen. Im Vertex-Shader sagt PART, der wievielte Teil gerade dran ist (PART_HEAD muss davor stehen).
// Kann der Browser WEBGL_multi_draw nicht, zeichnet three die Teile einzeln und gibt die Nummer so mit.
export const PART_HEAD = /* glsl */`
  #undef USE_BATCHING
  #ifdef GL_ANGLE_multi_draw
    #define PART gl_DrawID
  #else
    uniform int _gl_DrawID;
    #define PART _gl_DrawID
  #endif
`;
// Liste mit Platz für n Teile, ein Teil davon ist range = [Anfang in Bytes, Anzahl] oder nichts
export const parts = (n) => ({ at: new Int32Array(n), n: new Int32Array(n) });
export function put(list, i, range) { if (range) { list.at[i] = range[0]; list.n[i] = range[1]; } else list.n[i] = 0; }
export function show(mesh, list) { mesh._multiDrawStarts = list.at; mesh._multiDrawCounts = list.n; mesh._multiDrawCount = list.n.length; return mesh; }
// Aus einem normalen Netz wird eins mit Teilen. three.js 0.170 macht das sonst nur für sein BatchedMesh (js/lib.js hält die Version fest)
export const multi = (mesh, list) => show(Object.assign(mesh, { isBatchedMesh: true, frustumCulled: false, colorTexture: null, _colorsTexture: null, _matricesTexture: null, _indirectTexture: null, _multiDrawInstances: null }), list);
