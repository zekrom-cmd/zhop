// SVOX Pico (Apache-2.0) als WebAssembly in Node: Text rein, 16-kHz-Stimme raus.
// dir = Ordner mit package/ (npm pack @echogarden/svoxpico-wasm) und lang/ (de-DE_ta.bin, de-DE_gl0_sg.bin aus github.com/naggety/picotts)
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
export const RATE = 16000;

export async function createPico(dir) {
  const { default: load } = await import(pathToFileURL(`${dir}/package/svoxpico.js`).href);
  const P = await load({ wasmBinary: readFileSync(`${dir}/package/svoxpico.wasm`), print: () => {}, printErr: () => {} });
  const MEM = 2.5e6, mem = P._malloc(MEM), out = P._malloc(4), str = P._malloc(1024), view = () => new DataView(P._memory?.buffer ?? P.HEAPU8.buffer);
  const word = (at) => view().getInt32(at, true), half = (at) => view().getInt16(at, true);
  const put = (at, s) => { const b = Buffer.from(s + '\0', 'utf8'); new Uint8Array(view().buffer).set(b, at); return b.length; };
  const text = (at) => { const u = new Uint8Array(view().buffer); let e = at; while (u[e]) e++; return Buffer.from(u.subarray(at, e)).toString('utf8'); };
  let sys = 0;
  const ok = (code, what) => { if (code) { P._pico_getSystemStatusMessage(sys, code, str); throw new Error(`Pico ${what}: ${code} ${text(str)}`); } };
  ok(P._pico_initialize(mem, MEM, out), 'initialize'); sys = word(out);
  const names = ['de-DE_ta.bin', 'de-DE_gl0_sg.bin'].map((f) => {
    P.FS.writeFile('/' + f, readFileSync(`${dir}/lang/${f}`));
    put(str, '/' + f); ok(P._pico_loadResource(sys, str, out), f);
    ok(P._pico_getResourceName(sys, word(out), str), 'name'); return text(str);
  });
  put(str, 'stimme'); ok(P._pico_createVoiceDefinition(sys, str), 'voice');
  const other = P._malloc(256);
  for (const n of names) { put(str, 'stimme'); put(other, n); ok(P._pico_addResourceToVoiceDefinition(sys, str, other), n); }

  // Liefert Float32Array mit 16 kHz. Pico versteht <speed level='120'>, <pitch level='90'>, <break time='80ms'/> und <phoneme alphabet='xsampa' ph='...'/>
  return (say) => {
    put(str, 'stimme'); ok(P._pico_newEngine(sys, str, out), 'engine');
    const eng = word(out), buf = P._malloc(4096), len = put(buf, say), parts = [], got = P._malloc(8);
    for (let at = 0; at < len;) { ok(P._pico_putTextUtf8(eng, buf + at, len - at, got), 'text'); at += half(got); if (!half(got)) break; }
    for (let i = 0; i < 1e6; i++) {
      const s = P._pico_getData(eng, buf, 2048, got, got + 4), n = half(got);
      if (n > 0) parts.push(new Int16Array(view().buffer.slice(buf, buf + n)));
      if (s === 200) break;       // fertig
      if (s !== 201) throw new Error('Pico getData: ' + s);
    }
    P._pico_disposeEngine(sys, out); P._free(buf); P._free(got);
    const o = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
    let k = 0; for (const p of parts) for (const v of p) o[k++] = v / 32768;
    return o;
  };
}
