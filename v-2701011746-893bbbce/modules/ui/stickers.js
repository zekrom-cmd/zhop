// Aufkleber: welchen man im Spiel mit der Taste an die Wand klatscht. Gezeichnet sind sie in js/sticker-art.js, geklebt wird in js/sticker.js.
import { MOTIFS, FONTS } from '../../js/sticker-art.js';
import { h, button } from './dom.js';
import { label } from './keys.js';
import { arrows, tabStop } from './options.js';

// So heißt ein Motiv im Menü. Kein Wort über sieben Buchstaben, sonst wird es neben dem Aufkleber zu klein
const NAMES = {
  fragil: 'Dein Ego', oben: 'Hier oben', eilt: 'Eilt', stapeln: 'Nicht stapeln', langsam: 'Zu langsam', mir: 'Gehört mir', digga: 'Digga Cargo', unfall: 'Ohne Unfall',
  moewe: 'Meins!', fisch: 'Mit Fisch', zange: 'Passt schon', krone: 'Frei Haus', blitz: 'Bitte lächeln', neujahr: 'Guten Rutsch', haken: 'Am Haken', nass: 'Zu spät',
};
export const ANY = 'Immer anders';
export const nameOf = (m) => m.name ?? NAMES[m.id] ?? m.id[0].toUpperCase() + m.id.slice(1);
export const isFree = (m, deeds) => !m.deed || !deeds || deeds.done(m.deed);
// Was wirklich gilt: Unbekanntes und Gesperrtes zählt wie keine Wahl
export const choice = (list, id, deeds) => list.find((m) => m.id === id && isFree(m, deeds)) ?? null;
// Gesperrte mit dem Stempel, der sie freischaltet
export const locked = (list, deeds) => list.filter((m) => !isFree(m, deeds)).map((m) => ({ m, deed: deeds.list.find((d) => d.id === m.deed) })).filter((x) => x.deed);

/* ------------------------------------------------------------- Zeichnen */
const PAPER = '#f8f3e7', BLANK = ['#aaa598', '#dedace']; // Papierrand wie in sticker-art.js, Umriss: Rand und Fläche
let fonts;
// Ein Motiv auf seiner eigenen Leinwand, so wie paintSheet() es auf den Bogen druckt. blank: nur der Umriss, für die, die man noch nicht hat
export async function paint(m, blank) {
  await (fonts ??= Promise.all(FONTS.map((f) => document.fonts.load(f, 'AÄ0'))).catch(() => {}));
  const fine = blank ? 2 : 3, w = Math.round(m.w * fine), t = Math.round(m.h * fine); // Bildpunkte je Zentimeter
  const sheet = () => { const c = Object.assign(h('canvas'), { width: w, height: t }); return [c, c.getContext('2d')]; };
  const around = (c, image, r, n) => { for (let i = 0; i < n; i++) c.drawImage(image, Math.cos(i / n * 6.2832) * r * fine, Math.sin(i / n * 6.2832) * r * fine); };
  const tint = (c, color) => { c.globalCompositeOperation = 'source-in'; c.fillStyle = color; c.fillRect(0, 0, w, t); c.globalCompositeOperation = 'source-over'; };
  const [art, a] = sheet(), [out, c] = sheet();
  a.setTransform(fine, 0, 0, fine, w / 2, t / 2); m.draw(a);
  if (m.cut) { around(c, art, m.cut, 32); tint(c, PAPER); }
  c.drawImage(art, 0, 0);
  if (!blank) return out;
  // Innen heller: Was nach jeder Seite um den Rand verschoben noch deckt, liegt innen
  const [inner, n] = sheet();
  n.drawImage(out, 0, 0); n.globalCompositeOperation = 'destination-in'; around(n, out, 2.4, 12);
  tint(n, BLANK[1]); tint(c, BLANK[0]); c.drawImage(inner, 0, 0);
  return out;
}

export function createStickers(cx, list = MOTIFS) {
  if (!list.length) return null;
  const { settings: S, deeds, pics } = cx, unseen = new Set(), free = () => list.filter((m) => isFree(m, deeds));
  cx.bus.on('deed', (d) => { const m = !d.replay && list.find((x) => x.deed === d.id); if (m) unseen.add(m.id); });

  // Jeder klebt etwas anders schief, derselbe aber immer gleich
  const tilt = (m) => { let n = 5; for (const c of m.id) n = (n * 31 + c.charCodeAt(0)) % 997; return (n % 2 ? 1 : -1) * (2 + n % 5); };
  function motif(m, a = tilt(m), blank) {
    const el = h('span', 'hu-motiv', pics.frame(blank ? pics.blank(m) : pics.sticker(m)));
    el.style.aspectRatio = `${m.w} / ${m.h}`; el.style.setProperty('--cm', m.w); el.style.setProperty('--a', `${a}deg`);
    return el;
  }
  // „Immer anders“ ist ein kleiner Stapel aus dreien, die man schon hat
  const pile = () => { const all = free(), want = ['langsam', 'mir', 'fragil'].map((id) => all.find((m) => m.id === id)); return h('span', 'hu-haufen', (want.every(Boolean) ? want : all.slice(0, 3)).map((m, i) => motif(m, [-12, 10, -4][i]))); };

  const K = {
    choice: () => choice(list, S.sticker, deeds),
    name: () => { const m = K.choice(); return m ? nameOf(m) : ANY; },
    get news() { return unseen.size; },
    // Zeile auf dem Zettel im Spiel, wenn ein Stempel einen Aufkleber mitbringt. Wer fest gewählt hat, klebt weiter seinen, der neue liegt dann im Menü.
    line(deed) {
      if (!list.some((m) => m.deed === deed.id)) return null;
      const key = K.choice() ? '' : label(S.keys?.sticker?.[0], true);
      return h('small', 'neu', key ? [h('kbd', '', key), ' Neuer Aufkleber'] : 'Neuer Aufkleber im Menü');
    },
    // Was vorne auf dem Container klebt
    dress(box) {
      const m = K.choice(), now = m?.id ?? '';
      box.classList.toggle('news', unseen.size > 0);
      if (box.kleber === now) return;
      const el = h('span', 'hu-klebt', m ? motif(m, -7) : pile());
      if (box.kleber !== undefined) el.classList.add('patsch');
      box.kleber = now; box.querySelector('.hu-klebt')?.remove(); box.append(el);
    },
    fill(body, pick) {
      const now = K.choice(), key = label(S.keys?.sticker?.[0]), wall = h('div'), left = locked(list, deeds);
      wall.setAttribute('role', 'radiogroup'); wall.setAttribute('aria-label', 'Aufkleber'); arrows(wall);
      const add = (m, ...kids) => {
        const b = button(`hu-kleber${m ? '' : ' alle'}`, '', () => { S.sticker = m?.id ?? ''; for (const o of wall.children) o.setAttribute('aria-checked', String(o === b)); tabStop(wall); pick(); });
        b.setAttribute('role', 'radio'); b.setAttribute('aria-checked', String(m === now)); b.setAttribute('aria-label', m ? nameOf(m) : ANY); b.append(...kids);
        if (m && unseen.has(m.id)) { b.append(h('em', 'hu-neu', 'Neu')); b.setAttribute('aria-label', `${nameOf(m)}, neu`); }
        wall.append(b);
      };
      add(null, pile(), h('b', '', ANY));
      for (const m of free()) add(m, motif(m));
      body.append(key ? h('p', '', 'Geh im Spiel nah an eine Wand und drück ', h('kbd', '', key), '. Boden und Decke gehen auch.') : h('p', '', 'Fürs Kleben ist gerade keine Taste belegt. Leg dir in den Optionen eine fest.'), h('div', 'hu-wand', wall));
      if (left.length) body.append(h('h3', '', 'Gibt es für Stempel'), h('ul', 'hu-offen', left.map(({ m, deed }) => h('li', '', motif(m, 0, true), h('span', '', h('b', '', deed.name), deed.text)))));
      unseen.clear();
    },
  };
  return K;
}
