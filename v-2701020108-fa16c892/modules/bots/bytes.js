// Kompakte Zahlen für vorberechnete Wegenetze: Bytes mit variabler Länge, Läufe von Nullen zusammengefasst, als Base64-Text.
export class ByteWriter {
  constructor() { this.a = []; }
  byte(v) { this.a.push(v & 255); }
  u(v) { while (v > 127) { this.a.push((v & 127) | 128); v = Math.floor(v / 128); } this.a.push(v); }   // ganze Zahl ab 0
  s(v) { this.u(v < 0 ? -v * 2 - 1 : v * 2); }                                                           // mit Vorzeichen
  // Liste mit vielen Nullen: 0 steht für einen Lauf von Nullen, danach kommt seine Länge minus 1
  runs(list) {
    for (let i = 0; i < list.length; i++) {
      if (list[i]) { this.s(list[i]); continue; }
      let j = i;
      while (j + 1 < list.length && !list[j + 1]) j++;
      this.a.push(0); this.u(j - i);
      i = j;
    }
  }
}

export class ByteReader {
  constructor(a) { this.a = a; this.i = 0; }
  byte() { return this.a[this.i++]; }
  u() {
    let b = this.a[this.i++];
    if (b < 128) return b;
    let v = b & 127, k = 128;
    do { b = this.a[this.i++]; v += (b & 127) * k; k *= 128; } while (b > 127);
    return v;
  }
  s() { const v = this.u(); return v & 1 ? -(v + 1) / 2 : v / 2; }
  runs(n) {
    const out = new Int32Array(n), A = this.a;
    let p = this.i;
    for (let i = 0; i < n; i++) {
      let v = A[p++], b, k;
      if (v > 127) { v &= 127; k = 7; do { b = A[p++]; v |= (b & 127) << k; k += 7; } while (b > 127); }
      if (v) { out[i] = v & 1 ? -(v + 1) >> 1 : v >> 1; continue; }
      v = A[p++];
      if (v > 127) { v &= 127; k = 7; do { b = A[p++]; v |= (b & 127) << k; k += 7; } while (b > 127); }
      i += v;
    }
    this.i = p;
    return out;
  }
}

export function toBase64(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 4096) s += String.fromCharCode(...bytes.slice(i, i + 4096));
  return btoa(s);
}
export function fromBase64(text) {
  const s = atob(text), out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
