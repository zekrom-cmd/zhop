// Tagestour von Hand prüfen: baut Tage und zeigt Abschnitte, Zeiten und Fehlversuche des Autopiloten.
// Aufruf: node tools/tour.mjs [2026-12-31] [Anzahl Tage] [--laut]   Ohne Angaben: heute
import { plan, buildMap, today } from '../js/tour.js';
const args = process.argv.slice(2).filter((a) => !a.startsWith('--')), loud = process.argv.includes('--laut');
const n = Number(args.find((a) => /^\d+$/.test(a)) ?? 1), d = new Date(`${args.find((a) => a.includes('-')) ?? today()}T12:00:00`);
for (let i = 0; i < n; i++, d.setDate(d.getDate() + 1)) {
  const day = today(d), t = performance.now();
  try {
    const T = plan(day), ms = performance.now() - t, marks = [...T.R.marks, T.R.time];
    console.log(`${day} ${T.mood.id.padEnd(10)} ${T.R.time.toFixed(2)} s, ${T.list.length} Abschnitte, ${T.tries} Fehlversuche, ${ms.toFixed(0)} ms`);
    if (n === 1 || loud) { for (const [k, s] of T.list.entries()) console.log(`  ${k + 1} ${s.id.padEnd(10)} ${(marks[k] - (marks[k - 1] ?? 0)).toFixed(2)} s, Höhe ${s.y} bis ${s.y1}  ${JSON.stringify(s.p)}`); for (const w of T.whys) console.log('  neu gewürfelt:', w); console.log('  Medaillen', buildMap(day).tour.medals); }
  } catch (e) { console.log(day, e.message); process.exitCode = 1; }
}
