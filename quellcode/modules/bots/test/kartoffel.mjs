// Heiße Kartoffel mit 8 Bots je Stufe: Stürze ins Wasser, Übergaben, Knaller. node modules/bots/test/kartoffel.mjs [matches] [sek] [stufen] [karte] [--orte]
import { pathToFileURL } from 'node:url';
const R = pathToFileURL(process.cwd() + '/').href, orte = process.argv.includes('--orte');
const [N = '3', secs = '60', stufen = 'normal,schwitzer', karte = 'kranplatz'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const { createArena, navOf } = await import(R + 'modules/bots/test/arena.mjs');
const map = (await import(karte === 'kranplatz' ? R + 'js/map.js' : R + `modules/maps/${karte}.js`)).buildMap(), nav = await navOf(map);
for (const level of stufen.split(',')) {
  const n = { traeger: 0, traegerSchubs: 0, andere: 0, andereSchubs: 0, pass: 0, get: 0, boom: 0, luft: 0 }; let tm = 0, live = 0, vt = 0; const wo = [];
  for (let seed = 1; seed <= +N; seed++) {
    const A = createArena({ map, nav, seed, levels: Array(8).fill(level), rules: 'kartoffel' }), G = A.game, H = new Map();
    A.bus.on('potato', (e) => { if (n[e.what] !== undefined) n[e.what]++; });
    const pushed = new Map(); A.bus.on('push', (e) => pushed.set(e.to, G.time)); A.bus.on('hit', (e) => pushed.set(e.to, G.time)); A.bus.on('boom', () => { for (const f of G.fighters) pushed.set(f.id, G.time); });
    A.bus.on('splash', (e) => {
      const f = G.byId.get(e.id), has = H.get(e.id)?.has, p = G.time - (pushed.get(e.id) ?? -9) < 1.6;
      n[has ? (p ? 'traegerSchubs' : 'traeger') : p ? 'andereSchubs' : 'andere']++;
      const h = H.get(e.id); if (h) wo.push(`${level} s${seed} ${e.id} ${G.time.toFixed(1)} ${has ? 'TRÄGER' : 'frei'}${p ? ' geschubst' : ''} Absprung ${h.x.toFixed(0)}/${h.y.toFixed(1)}/${h.z.toFixed(0)} v ${h.v.toFixed(1)} ${h.why} ${h.mode} link ${h.link}`);
    });
    G.restart?.(0);
    while (A.time < +secs) { A.step(); for (const f of G.fighters) if (f.alive) { live++; const has = G.mode.potatoes.some((P) => P.by === f.id), v = Math.hypot(f.s.vx, f.s.vz); if (has) { tm++; vt += v; } if (f.s.ground || !H.has(f.id)) { const b = A.bots.bots.get(f.id); H.set(f.id, { x: f.s.x, y: f.s.y, z: f.s.z, v, has, why: b?.brain.why, mode: b?.mode, link: b?.motor.link?.kind ?? '-' }); } else H.get(f.id).has = has; } }
  }
  const min = live / 128 / 60;
  console.log(level.padEnd(10), `Bot-min ${min.toFixed(1)}, Wasser je Bot-min ${((n.traeger + n.traegerSchubs + n.andere + n.andereSchubs) / min).toFixed(2)}:`, JSON.stringify(n), `Träger ${(tm / 128 / 60).toFixed(1)} min, Ø ${(vt / tm).toFixed(1)} m/s`);
  if (orte) console.log(wo.join('\n'));
}
