// Was übers Netz kommt, kann kaputt sein. Ein einziges NaN bliebe sonst in den Federn der Hand oder in einer Tonquelle stecken.
import { WEAPONS } from './logic.js';

const num = (...v) => v.every(Number.isFinite), at = (p) => !!p && num(p.x, p.y, p.z), gun = (e) => !!WEAPONS[e.slot], nr = (n) => Number.isInteger(n) && n >= 0;
const RULES = {
  shot: (e) => gun(e) && num(e.ox, e.oy, e.oz) && Array.isArray(e.rays) && e.rays.every((r) => at(r) && num(r.nx, r.ny, r.nz)) && (e.v === undefined ? e.slot !== 3 : nr(e.n) && num(e.v, e.life, e.dx, e.dy, e.dz)),
  boom: (e) => at(e) && Number.isInteger(e.n) && num(e.r, e.nx, e.ny, e.nz), // n -1: Hier platzt die Heiße Kartoffel, eine Rakete gehört nicht dazu
  reload: (e) => gun(e) && num(e.t), switch: (e) => gun(e) && num(e.t),
  hit: at, kill: at, splash: at, hurt: (e) => e.dmg === undefined || num(e.dmg),
  move: (e) => at(e) && (['hook', 'walljump', 'surf'].includes(e.what) ? at(e.v) : num(e.v)),
};
// Darf man dieses Ereignis glauben? Unbekannte Arten ja.
export const valid = (type, e) => !!e && (RULES[type]?.(e) ?? true);
