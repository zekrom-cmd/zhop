// Stempelkarte: die Kunststücke aus js/deeds.js. Wer eins schafft, bekommt dessen Namen als Stempel auf die Karte.
import { LEVELS } from '../../js/flow.js';
import { h, button, lap, num, on, still, text } from './dom.js';
import { NOTE, PARCELS } from './boards.js';

const INK = { Movement: 'petrol', Kills: 'rot', Spielarten: 'pink', Parcours: 'orange', Unterwegs: 'lila', Runden: 'blau' };
const HIT = 130; // so viele Millisekunden nach dem Start der Animation trifft der Stempel aufs Papier

// Stempelfarbe deckt nie ganz: eine kleine Kachel mit blassen Flecken und Löchern, einmal gerechnet und als Maske benutzt
let grain = '';
function rough() {
  if (grain) return grain;
  const N = 128, c = h('canvas'); c.width = c.height = N;
  const x = c.getContext('2d'), img = x.createImageData(N, N);
  let seed = 77;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const noise = (k) => { // k × k Zufallswerte, weich verbunden und nahtlos
    const g = Array.from({ length: k * k }, rnd), at = (i, j) => g[(j % k) * k + i % k];
    return (u, v) => { const i = Math.floor(u * k), j = Math.floor(v * k), p = u * k - i, q = v * k - j; return (at(i, j) * (1 - p) + at(i + 1, j) * p) * (1 - q) + (at(i, j + 1) * (1 - p) + at(i + 1, j + 1) * p) * q; };
  };
  const blot = noise(6), hole = noise(44);
  for (let i = 0; i < N * N; i++) {
    const u = (i % N) / N, v = Math.floor(i / N) / N, b = blot(u, v);
    img.data[i * 4 + 3] = 255 * Math.min(1, 0.74 + 0.42 * b) * (hole(u, v) + 0.3 * (1 - b) > 0.98 ? 0.3 : 1);
  }
  x.putImageData(img, 0, 0);
  return (grain = `url(${c.toDataURL()})`);
}

// Breite eines Namens in der Stempelschrift bei 24 Punkt. Lange Namen werden kleiner, damit jeder Stempel in sein Feld passt.
let pen;
const wide = (s) => { pen ??= h('canvas').getContext('2d'); pen.font = '24px "Saira Stencil One", Impact, sans-serif'; return pen.measureText(s.toUpperCase()).width; };

// Jeder Stempel sitzt etwas anders schief, derselbe aber immer gleich
export function stamp(deed, slam) {
  let n = 7;
  for (const c of deed.id) n = (n * 31 + c.charCodeAt(0)) % 997;
  const el = h('span', `hu-stempel ${INK[deed.group] ?? 'blau'}${slam ? ' knall' : ''}`, deed.name);
  for (const [k, v] of Object.entries({ '--a': `${n % 9 - 6}deg`, '--l': Math.min(1, 186 / wide(deed.name)).toFixed(3), '--rauh': rough(), '--p': `${n % 128}px` })) el.style.setProperty(k, v);
  return el;
}

// Stand eines Zählers: „3 von 10“, „1,4 von 3 s“, „1850 von 3000 Punkten“
const amount = (d, v) => `${d.unit === 's' && v ? num(Math.floor(v * 10) / 10, 1) : num(Math.floor(v))} von ${num(d.need)}${d.unit ? ' ' + (d.unit === 'Punkte' ? 'Punkten' : d.unit) : ''}`;

export function createStamps(cx) {
  // Alles, was je auf einem Lieferschein als Rekord stand, dazu die Bestzeiten der Parcours
  const records = () => {
    const best = cx.progress.best, flow = LEVELS[best.flow], show = (v, f) => (v > 0 ? f(v) : '–');
    return [
      ...NOTE.map(([id, name, , f]) => [name, show(best[id], f)]), ['Bester Schwung', best.flow > 0 && flow ? flow.name : '–'], [`${PARCELS[1]} in einer Runde`, show(best.parcels, PARCELS[3])],
      ...cx.maps.filter((m) => cx.bestOf(m.id)).map((m) => [`Bestzeit ${m.name}`, lap(cx.bestOf(m.id))]),
    ];
  };
  const D = cx.deeds, unseen = new Set(), queue = [], note = h('div', 'hu-marke');
  const reading = (t) => 1 + t.length / 15; // Sekunden, um einen Text im Spiel zu lesen
  let round = [], left = 0, wait = 0, fresh = false, cut = false;
  setTimeout(rough, 1200); // im Menü, nicht mitten im ersten Kunststück
  cx.bus.on('deed', (d) => {
    const deed = D.list.find((x) => x.id === d.id);
    if (!deed || d.replay) return;
    unseen.add(deed.id); round.push(deed); queue.push([deed, d.n ?? D.count]);
  });
  cx.bus.on('match', (d) => { if (d.phase === 'play' && !d.replay) { round = []; queue.length = 0; left = 0; on(note, 'an', false); } });

  return {
    note,
    get news() { return unseen.size; },
    get round() { return round; },
    // Zettel im Spiel, einer nach dem anderen. hold = sein Platz ist gerade belegt, roof() = so weit hängt etwas von oben hinein.
    // Dann geht er weg und wartet, zusammen aber höchstens 8 s: Lieber liegt er kurz auf etwas, als dass niemand den Stempel sieht.
    // Zuletzt braucht er 0,3 s, um hinauszurutschen. Hängt schon der nächste an, müssen Name und Satz reichen.
    update(dt, hold = false, roof = null) {
      if (left <= 0) {
        if (!queue.length) return;
        const [deed, n] = queue.shift();
        note.replaceChildren(...[stamp(deed), h('span', '', deed.text), h('small', '', `Stempel ${n} von ${D.list.length}`), cx.stickers?.line(deed)].filter(Boolean));
        left = 0.3 + (queue.length ? Math.max(2.5, reading(deed.name + deed.text)) : Math.max(3.9, reading(note.textContent))); wait = 8; fresh = true;
      }
      if (wait > 0 && (hold || (roof && note.offsetTop < roof()))) { wait -= dt; cut = true; on(note, 'an', false); return; }
      if (cut) { cut = false; if (left > 0.3) left = Math.max(left, 2.8); }
      if (fresh) { fresh = false; on(note.firstChild, 'knall', true); setTimeout(() => cx.sound('stamp'), 170 + HIT); }
      left -= dt; on(note, 'an', left >= 0.3);
    },
    // Im Tod und in der Pause ist er nicht zu sehen. Danach steht er noch einmal lange genug da.
    rest() { cut = true; },
    // Die ganze Karte auf der Tafel, oben als Register alle Gruppen. Neue Stempel fallen erst, wenn man ihr Feld sieht.
    fill(body) {
      const fresh = [], tabs = h('nav', 'hu-register'), parts = [];
      const field = (d) => {
        if (D.done(d.id)) {
          const el = h('li', 'voll', stamp(d), h('span', '', d.text));
          if (unseen.has(d.id)) { fresh.push(el); on(el.firstChild, 'leer', true); }
          return el;
        }
        const el = h('li', '', h('b', '', d.name), h('span', '', d.text));
        if (d.need > 1) {
          const v = Math.min(D.value(d.id), d.need), bar = h('i');
          bar.style.transform = `scaleX(${(v / d.need).toFixed(3)})`;
          el.append(h('div', 'hu-stand', h('u', '', bar), h('em', '', amount(d, v))));
        }
        return el;
      };
      body.classList.add('hu-pappe'); tabs.setAttribute('aria-label', 'Gruppen');
      body.append(tabs, h('dl', '', h('dt', '', 'Name'), h('dd', '', cx.settings.name), h('dt', '', 'Gestempelt'), h('dd', '', `${D.count} von ${D.list.length}`)));
      const tab = (name, content, ...kids) => {
        const part = h('section', '', h('h3', '', name), content), b = button('', '', () => { cx.sound('click'); body.scrollTo({ top: part.offsetTop - tabs.offsetHeight, behavior: still() ? 'auto' : 'smooth' }); });
        b.append(h('b', '', name), ...kids);
        tabs.append(b); parts.push([b, part]); body.append(part);
        return b;
      };
      for (const g of new Set(D.list.map((d) => d.group))) {
        const list = D.list.filter((d) => d.group === g), n = list.filter((d) => D.done(d.id)).length, news = list.filter((d) => unseen.has(d.id)).length;
        const bar = h('i'), b = tab(g, h('ul', '', list.map(field)), h('span', '', h('span', '', `${n}`, h('small', '', ' von '), h('small', 'kurz', '/'), `${list.length}`), news ? h('em', '', `+${news}`) : null), h('u', '', bar));
        bar.style.transform = `scaleX(${(n / list.length).toFixed(3)})`;
        b.classList.add(INK[g] ?? 'blau');
        b.setAttribute('aria-label', `${g}, ${n} von ${list.length}${news ? `, ${news} neu` : ''}`);
      }
      const top = cx.progress.best.speed;
      tab('Bestwerte', top > 0 ? h('dl', 'hu-werte', records().map(([name, v]) => h('div', '', h('dt', '', name), h('dd', '', v)))) : h('p', '', 'Nach deiner ersten Runde steht hier, was du je geschafft hast.'), h('span', '', top > 0 ? NOTE[0][3](top) : 'noch keine'));
      // Hell ist im Register, was man gerade sieht
      const look = () => {
        const top = body.scrollTop + tabs.offsetHeight, end = body.scrollTop + body.clientHeight;
        for (const [b, part] of parts) on(b, 'an', Math.min(end, part.offsetTop + part.offsetHeight) - Math.max(top, part.offsetTop) > 70 * cx.u);
      };
      let first = true;
      const watch = new IntersectionObserver((seen) => {
        seen.filter((e) => e.isIntersecting).forEach(({ target: el }, i) => {
          const wait = (first ? 330 : 60) + i * 170, s = el.firstChild;
          watch.unobserve(el);
          s.style.animationDelay = `${wait}ms`; on(s, 'leer', false); on(s, 'knall', true);
          setTimeout(() => { if (el.isConnected) cx.sound('stamp'); }, wait + HIT);
        });
        first = false;
      }, { root: body, threshold: 0.7 });
      setTimeout(() => { // jetzt hängt die Tafel, vorher gibt es keine Maße
        if (fresh.length) body.scrollTop = fresh[0].offsetTop - (body.clientHeight + tabs.offsetHeight - fresh[0].offsetHeight) / 2;
        look(); body.addEventListener('scroll', look, { passive: true });
        fresh.forEach((el) => watch.observe(el));
      }, 0);
      unseen.clear();
    },
    // Die Stempel dieser Runde für den Lieferschein. Sie fallen nur aus kleiner Höhe, sonst wischen sie über ihre Nachbarn. Dafür ruckt bei jedem das Papier.
    row(el) {
      el.replaceChildren(...round.map((d, i) => {
        const s = stamp(d, true), wait = 500 + i * 200;
        s.style.animationDelay = `${wait}ms`;
        setTimeout(() => {
          if (s.hidden || cx.mode !== 'end') return;
          cx.sound('stamp');
          if (!still()) el.parentNode.animate([{ transform: `translateY(calc(var(--u)*4)) rotate(${i % 2 ? -0.35 : 0.35}deg)` }, { transform: 'none' }], { duration: 140, easing: 'ease-out' });
        }, wait + HIT);
        return s;
      }), h('b'));
    },
    // Oben neben den Titel, wenn sie in room passen, sonst als eigene Reihe. Was auch dort nicht passt, wird gezählt.
    place(el, room) {
      const all = [...el.children], more = all.pop(), n = all.length;
      el.hidden = !n;
      if (!n) return;
      const show = (k) => { all.forEach((s, i) => { s.hidden = i >= k; }); text(more, k < n ? `+${n - k}` : ''); };
      const width = () => more.offsetLeft + more.offsetWidth - all[0].offsetLeft;
      show(n); el.classList.add('oben');
      if (width() <= room) return;
      el.classList.remove('oben');
      for (let k = n; k > 1 && width() > el.clientWidth;) show(--k);
    },
  };
}
