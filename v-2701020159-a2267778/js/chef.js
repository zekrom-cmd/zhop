// Wer das Admin-Panel bekommt: nur, wer den geheimen Schlüssel hat. Hier steht nur das öffentliche Gegenstück, damit lässt sich prüfen, aber nichts aufschließen.
//   Der Schlüssel kommt einmal über einen privaten Link (#admin=…), verschwindet sofort aus der Adresse und bleibt in diesem Browser. #admin=aus nimmt ihn wieder weg.
//   Online unterschreibt man damit eine Zufallszahl vom Match. Der Schlüssel selbst geht nie über die Leitung, und die Unterschrift gilt nur für diesen Raum und dieses eine Mal.
// Der private Schlüssel gehört NIE in den Code, ins Repo oder in eine Datei, die hochgeladen wird.
export const PUB = { x: 'NF3wbDPdpZD8v5BheTr__eqXGodq1SRc2mwPkUXElN0', y: 'mwSmURaMeAfaf56wohaa9EjJ_VQsi_3D1Fz-lZlX-Tc' };

const STORE = 'hops.chef', HOW = { name: 'ECDSA', namedCurve: 'P-256' }, SIGN = { name: 'ECDSA', hash: 'SHA-256' };
const subtle = () => globalThis.crypto?.subtle; // gibt es nur mit https und auf localhost
const words = (room, ask) => new TextEncoder().encode(`hops-admin|${room}|${ask}`);
const text = (b) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export const question = () => text(crypto.getRandomValues(new Uint8Array(24)));
// Unterschrift für einen Raum. Wirft, wenn der Schlüssel keiner ist
export async function sign(key, room, ask, pub = PUB) {
  return text(await subtle().sign(SIGN, await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', ...pub, d: key }, HOW, false, ['sign']), words(room, ask)));
}
export async function proven(sig, room, ask, pub = PUB) {
  try { return await subtle().verify(SIGN, await subtle().importKey('jwk', { kty: 'EC', crv: 'P-256', ...pub }, HOW, false, ['verify']), bytes(sig), words(room, ask)); } catch { return false; }
}

// on: Dieser Browser hat den echten Schlüssel. fresh: gerade eben über den Link bekommen
export const chef = { on: false, fresh: false, prove: async (room, ask) => (key ? sign(key, room, ask).catch(() => null) : null) };
let key = '';
async function use(k, fresh) {
  const ask = 'probe';
  if (!await proven(await sign(k, '', ask).catch(() => ''), '', ask)) return;
  key = k; chef.on = true; chef.fresh = fresh;
  if (fresh) try { localStorage.setItem(STORE, k); } catch { /* gesperrt, dann gilt er bis zum Neuladen */ }
}
function read() {
  const m = /^#admin=([\w-]*)/.exec(location.hash);
  if (!m) return false;
  try { history.replaceState(history.state, '', location.pathname + location.search); } catch { /* eingebettet geht das nicht */ }
  if (m[1] === 'aus') { key = ''; chef.on = chef.fresh = false; try { localStorage.removeItem(STORE); } catch { /* gesperrt */ } } else chef.ready = use(m[1], true);
  return true;
}
if (globalThis.document && globalThis.location) {
  if (!read()) try { const k = localStorage.getItem(STORE); if (k) chef.ready = use(k, false); } catch { /* gesperrt */ }
  globalThis.addEventListener?.('hashchange', read); // vor dem Menü angemeldet, das in # sonst einen Raumcode sucht
}
