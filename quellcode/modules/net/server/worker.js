// Cloudflare Worker. Dateien liefert Cloudflare selbst aus (kostet nichts), hier landen nur /ws/<CODE>, /rooms und was es nicht gibt.
// Je Raumcode ein Durable Object `Room`, dazu eine `Lobby` für die Liste der offenen Räume.
// Kostenlos sind am Tag 100.000 Anfragen (auch von Objekt zu Objekt, 20 WebSocket-Nachrichten zählen als eine), das reicht für rund 18 Spielerstunden,
// und 13.000 GB-s, also gut 28 Raumstunden.
import '../../../js/steady.js'; // zuerst: Damit rechnet Cloudflare wie die Browser der Spieler
import { DurableObject } from 'cloudflare:workers';
import { isOpen } from '../shared/names.js';
import { codeOf } from './options.js';
import { Room as Core, refuse } from './room.js';

const NEAR = { locationHint: 'weur' };
const KEEP = 90e3;        // so lange bleibt ein leerer Raum mit halben Leitungen liegen, so lange merkt sich auch das Match die Punkte
const STALE = 300e3;      // meldet sich ein Raum so lange nicht, ist er abgestürzt (sonst kommt alle zwei Minuten etwas)
const LIMIT = /free tier|exceeded allowed/i;
const lobby = (env) => env.LOBBY.get(env.LOBBY.idFromName('lobby'), NEAR);
const pair = () => { const { 0: there, 1: here } = new WebSocketPair(); here.accept(); here.binaryType = 'arraybuffer'; return [here, new Response(null, { status: 101, webSocket: there })]; };

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url);
    if (pathname === '/rooms') {
      const list = await lobby(env).list().catch(() => []); // Tageslimit erreicht: Das Menü soll online trotzdem anbieten, der Grund kommt beim Beitreten
      return Response.json(list, { headers: { 'cache-control': 'no-store', 'access-control-allow-origin': '*' } });
    }
    if (!pathname.startsWith('/ws/')) return env.ASSETS.fetch(request);
    const code = codeOf(pathname);
    if (!code) return new Response('kein Raumcode', { status: 400 });
    if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') return new Response('nur WebSocket', { status: 426, headers: { upgrade: 'websocket' } });
    try { return await env.ROOMS.get(env.ROOMS.idFromName(code), NEAR).fetch(request); } catch (e) {
      if (!LIMIT.test(String(e))) throw e;
      // Einen HTTP-Fehler sieht der Browser hier nur als „Leitung weg“. Also nehmen wir ab, sagen den Grund und legen auf.
      const [ws, answer] = pair();
      refuse(ws, 'limit');
      return answer;
    }
  },
};

export class Room extends DurableObject {
  core = null;
  lobby = null;
  lines = new Set();
  timer = null;

  async fetch(request) {
    const url = new URL(request.url), code = codeOf(url.pathname);
    this.core ??= new Core({ code, now: () => Date.now(), onchange: isOpen(code) ? (info) => this.tell(info) : null });
    this.watch();   // nicht gerade jetzt aufräumen, wo jemand kommt
    await this.core.prepare(url.searchParams);
    const [ws, answer] = pair(), line = this.core.open(ws), gone = () => { line.closed(); this.lines.delete(ws); this.watch(); };
    this.lines.add(ws); this.watch();
    ws.addEventListener('message', (e) => line.message(e.data));
    ws.addEventListener('close', () => { gone(); ws.close(); });
    ws.addEventListener('error', gone);
    return answer;
  }

  // Geht ein Client im falschen Moment weg, etwa beim Neuladen mitten im Verbinden, erfahren wir das nie. So eine halbe Leitung hält das
  // Objekt für immer im Speicher und frisst das Tageskontingent auf. Ist lange niemand mehr da und trotzdem etwas offen, fängt es neu an.
  watch() {
    clearTimeout(this.timer);
    if (this.lines.size) this.timer = setTimeout(() => { if (this.core.busy || Date.now() - this.core.quiet < KEEP) this.watch(); else this.ctx.abort('halbe Leitungen'); }, KEEP / 2);
  }

  tell(info) {
    this.lobby ??= lobby(this.env);   // immer dieselbe Leitung, sonst überholt ein „leer“ das „einer da“
    this.ctx.waitUntil(this.lobby.tell(info).catch(() => { this.lobby = null; })); // spätestens in zwei Minuten kommt die nächste Meldung
  }
}

export class Lobby extends DurableObject {
  // players = 0 trägt den Raum aus
  async tell({ code, ...info }) {
    if (info.players) await this.ctx.storage.put(code, { ...info, at: Date.now() }); else await this.ctx.storage.delete(code);
  }

  async list() {
    const now = Date.now(), list = [];
    for (const [code, { at, ...info }] of await this.ctx.storage.list()) {
      const age = now - at;
      if (age > STALE) await this.ctx.storage.delete(code);
      else list.push({ code, ...info, left: Math.max(0, info.left - Math.round(age / 1000)) });
    }
    return list;
  }
}
