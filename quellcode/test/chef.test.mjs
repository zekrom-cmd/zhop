// Schlüssel fürs Admin-Panel: node test/chef.test.mjs. Mit einem Paar nur für diesen Test, den echten privaten kennt niemand hier.
import { PUB, chef, proven, question, sign } from '../js/chef.js';
let bad = 0;
const ok = (c, t) => { if (!c) bad++; console.log(c ? 'ok    ' : 'FEHLER', t); };
const pair = async () => { const { x, y, d } = await crypto.subtle.exportKey('jwk', (await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify'])).privateKey); return { pub: { x, y }, d }; };
const A = await pair(), B = await pair(), ask = question(), sig = await sign(A.d, 'K7QXM', ask, A.pub);
ok(sig.length <= 100 && await proven(sig, 'K7QXM', ask, A.pub), 'Die richtige Unterschrift gilt');
ok(!await proven(sig, 'ABCDE', ask, A.pub), 'nicht in einem anderen Raum'); ok(!await proven(sig, 'K7QXM', question(), A.pub), 'und nicht noch einmal');
ok(!await proven(sig, 'K7QXM', ask), 'Mit dem echten öffentlichen Schlüssel gilt sie nicht');
ok(!await proven(await sign(B.d, 'K7QXM', ask, B.pub), 'K7QXM', ask, A.pub), 'Ein anderer Schlüssel passt nicht');
for (const x of ['', 'quatsch', '%%%', null, undefined, 5, 'A'.repeat(86)]) ok(!await proven(x, 'K7QXM', ask, A.pub), `Unsinn: ${x}`);
ok(new Set(Array.from({ length: 50 }, question)).size === 50, 'Jede Frage ist neu');
ok(Object.keys(PUB).join() === 'x,y', 'Im Code steht nur der öffentliche Teil'); ok(!chef.on && await chef.prove('K7QXM', ask) === null, 'Ohne Schlüssel keine Unterschrift');
process.exit(bad ? 1 : 0);
