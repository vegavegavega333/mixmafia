// Voti agli switch: l'app vera con la funzione "api" vera (database finto). Stile imparato, avviso, copia nell'account, altro computer, due persone.
// uso: node app/build.js --api=https://prova.invalid/api --site=https://prova.invalid && node site/test/voti-e2e.mjs [app/dist/index.html] [cartella schermate]
import { createRequire, registerHooks } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, porta } from './browser.mjs';
import { newKeys } from './license.mjs';
import { fakeDb } from './fake-db.mjs';

const keys = await newKeys(), { db, T } = fakeDb(), U1 = '00000000-0000-4000-8000-000000000001', U2 = '11111111-0000-4000-8000-000000000002', SHOT = process.argv[3];
T.mm_settings.push(...Object.entries({ license_private_key: keys.pem, stripe_mode: 'test', stripe_price_id: 'p', stripe_portal_config: 'b', stripe_webhook_id: 'w' }).map(([key, value]) => ({ key, value })));
const sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
for (const [t, u] of [['mmd_uno', U1], ['mmd_due', U2]]) T.mm_devices.push({ user_id: u, token_hash: await sha(t), name: t, kind: 'desktop' });
db.auth = { getUser: async () => ({ data: null, error: {} }), admin: { getUserById: async (id) => ({ data: { user: { id, email: 'x@test.it' } } }) } };
globalThis.__finti = { Stripe: class { static createFetchHttpClient() {} static createSubtleCryptoProvider() {} }, createClient: () => db };
registerHooks({
  resolve: (s, c, n) => (s.startsWith('npm:') ? { url: 'finto:' + s, shortCircuit: true } : n(s, c)),
  load: (u, c, n) => (u.startsWith('finto:') ? { format: 'module', shortCircuit: true, source: /stripe/.test(u) ? 'export default globalThis.__finti.Stripe' : 'export const createClient = globalThis.__finti.createClient' } : n(u, c)),
});
let api; globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', STRIPE_SECRET_KEY: 'sk_test_x' })[k] }, serve: (f) => { api = f; } };
await import('../supabase/functions/api/index.ts');

let html, down = false, asked = [];
const srv = http.createServer(async (q, r) => {
  if (!q.url.startsWith('/api/')) { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(html); }
  if (down) return q.destroy();
  const c = []; for await (const x of q) c.push(x); const body = Buffer.concat(c);
  if (q.url === '/api/votes' && body.length) asked.push(JSON.parse(body));
  const a = await api(new Request('https://db.test/functions/v1' + q.url, { method: q.method, headers: q.headers, ...(q.method === 'POST' ? { body } : {}) }));
  r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(Buffer.from(await a.arrayBuffer()));
});
const { protect } = createRequire(import.meta.url)('../../app/csp.js'), BASE = await porta(srv), src = fs.readFileSync(path.resolve(process.argv[2] || new URL('../../app/dist/index.html', import.meta.url).pathname), 'utf8');
const app = src.replace(/const API = "[^"]*";/, () => `const API = "${BASE}/api";`).replace(/const PUB = \{[\s\S]*?\};/, () => `const PUB = ${JSON.stringify(keys.jwk)};`);
if (!app.includes(keys.jwk.x)) { console.error('Serve l\'app compilata con --api (vedi sopra)'); process.exit(2); } html = protect(app, 'app', [BASE]);

let fails = 0; const errs = [], ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n, c && !SHOT || x === undefined ? '' : JSON.stringify(x)); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const b = await chromium.launch({ args: ['--no-sandbox'] });
const pc = async (tok) => { const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1 }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('dialog', (d) => d.accept()); await p.goto(BASE + '/'); await p.waitForFunction(() => window.__dj); if (tok) await enter(p, tok); return p; };
const enter = (p, tok) => p.evaluate(async (t) => { localStorage.setItem('mm_device', t); await MixMafiaLicense.refresh(); }, tok);
const rows = (u) => T.mm_switch_votes.filter((x) => x.user_id === u), until = async (f, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(60); } return false; };
const cast = (p, a, z, st, v, diff = 0.02, g = 'trap') => p.evaluate(([a, z, st, v, diff, g]) => __dj.Votes.cast(a, z, { style: st, L: 32, diff, g }, v), [a, z, st, v, diff, g]);
// quante volte su 4000 esce un tipo, per brani mai votati. Sorte sempre uguale (stessa sequenza a ogni misura): cambia solo ciò che cambiano i voti, non la fortuna
const share = (p, st, { diff = 0.02, g = 'trap', sel = 'random', keyS = 1 } = {}) => p.evaluate(([st, diff, g, sel, keyS]) => { const A = __dj.Automix, R = Math.random; let n = 0, z = 7; Math.random = () => { z = (z + 0x6D2B79F5) | 0; let t = Math.imul(z ^ (z >>> 15), 1 | z); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; A.lastStyle = null; for (let i = 0; i < 4000; i++) n += A.chooseStyle(sel, diff, false, false, { pace: 'fast', keyS, genre: g, no: null, yes: null }) === st; Math.random = R; return n / 4000; }, [st, diff, g, sel, keyS]);

// ---------- stile di ciascuno, senza account ----------
const p = await pc();
const e0 = await share(p, 'echo'), r0 = await share(p, 'roll'), f0 = await share(p, 'echo', { diff: 0.3 });
ok('senza voti la scelta è quella di prima (1 su 17)', Math.abs(e0 - 1 / 17) < 0.02 && Math.abs(r0 - 1 / 17) < 0.02, [e0, r0]);
await cast(p, 'a1|1|9', 'b1|1|9', 'echo', 1); const e1 = await share(p, 'echo');
ok('un cuore solo sposta poco', e1 > e0 * 1.3 && e1 < 0.18, e1);
for (let i = 2; i < 7; i++) await cast(p, `a${i}|1|9`, `b${i}|1|9`, 'echo', 1); for (let i = 0; i < 5; i++) await cast(p, `c${i}|1|9`, `d${i}|1|9`, 'roll', -1);
const e2 = await share(p, 'echo'), r2 = await share(p, 'roll'), far = await share(p, 'echo', { diff: 0.3 }), auto = await share(p, 'echo', { sel: 'auto' }), all = await share(p, 'slam');
ok('tanti cuori: quel tipo esce molto più spesso anche su brani mai votati', e2 > e0 * 3 && e2 < 0.6, e2);
ok('tanti pollici giù: quasi sparisce, senza essere vietato', r2 < r0 / 2 && r2 > 0, r2);
ok('gli altri tipi restano: niente switch sempre uguali', all > 0.03, all);
ok('conta anche con lo switch su Automatico', auto > 0.3 && auto < 0.7, auto);
const odds = (x) => x / (1 - x); ok('con BPM lontani conta meno', odds(far) / odds(f0) > 1.5 && odds(far) / odds(f0) < odds(e2) / odds(e0) * 0.75, [f0, far]);
await cast(p, 'z1|1|9', 'z2|1|9', 'eqblend', 1); await cast(p, 'z3|1|9', 'z4|1|9', 'eqblend', 1); await cast(p, 'z5|1|9', 'z6|1|9', 'eqblend', 1);
ok('un blend col cuore non torna dove suonerebbe male', await share(p, 'eqblend', { diff: 0.3 }) === 0 && await share(p, 'eqblend', { keyS: 0.1 }) === 0);
const off = await p.evaluate(() => { __dj.SetMemory.on = false; return __dj.Taste.w('echo', 0.02, 'trap'); }), e3 = await share(p, 'echo'); await p.evaluate(() => { __dj.SetMemory.on = true; });
ok('"Il tuo stile" spento: come senza voti', off === 1 && Math.abs(e3 - e0) < 0.02, e3);
ok('senza account non parte niente', !asked.length && !await p.$('.vs-note'));

// ---------- avviso e primo invio, con i voti già dati ----------
await enter(p, 'mmd_uno'); await p.waitForSelector('.vs-note'); await sleep(600); if (SHOT) await p.screenshot({ path: SHOT + '/avviso.png' });
ok('avvisa prima di mandare', !asked.length && !rows(U1).length);
await p.click('.vs-note .primary'); ok('poi arrivano anche i voti già dati', await until(() => rows(U1).length === 14), rows(U1).length);
ok('con la situazione di ogni voto', rows(U1).every((x) => Object.values(x.vote.f)[0].d === 0.02), rows(U1)[0]);
asked = []; await cast(p, 'a1|1|9', 'b1|1|9', 'echo', 0); ok('un voto tolto sparisce dal server, e si manda solo quello', await until(() => rows(U1).length === 13) && asked.length === 1 && asked[0].votes.length === 1, asked);
down = true; await cast(p, 'n1|1|9', 'n2|1|9', 'reverb', 1); await sleep(4600); down = false; ok('senza rete il voto resta sul PC', rows(U1).length === 13 && await p.evaluate(() => __dj.Votes.of('n1|1|9', 'n2|1|9', 'reverb')) === 1);
await p.reload(); await p.waitForFunction(() => window.__dj); ok('alla riapertura si recupera, senza richiedere', await until(() => rows(U1).length === 14) && !await p.$('.vs-note'));
await p.click('#settingsBtn'); await p.click('.st-nav button[data-sec=account]'); await sleep(500); if (SHOT) { await p.locator('#stVoteOn').evaluate((e) => e.closest('.st-row').scrollIntoView({ block: 'end' })); await p.screenshot({ path: SHOT + '/impostazioni.png' }); }
const t1 = await p.evaluate(() => { const G = __dj.Settings, v = document.querySelector('#stVotes').textContent; G.go('fx'); const l = document.querySelector('#stLearn').closest('.st-row').textContent; G.go('account'); return [v, l]; }); ok('Impostazioni: quanti voti e cosa piace', t1[0] === '14 voti' && /14 voti/.test(t1[1]) && /Ti piacciono: Echo out, EQ a tre bande/.test(t1[1]), t1);

// ---------- nota sotto il voto ----------
asked = []; await p.evaluate(() => __dj.Votes.note('a2|1|9', 'b2|1|9', { style: 'echo' }, 'un po\' più di "intro" <b>')); const nr = () => rows(U1).find((x) => x.a === 'a2|1' && x.b === 'b2|1');
ok('la nota arriva col suo voto, e si manda solo quello', await until(() => nr().vote.note) && nr().vote.note.echo === 'un po\' più di "intro" <b>' && nr().vote.s.echo === 1 && asked.length === 1 && asked[0].votes.length === 1, nr());
// stesso passaggio votato due volte: partono tutti e due i voti, ognuno con la sua nota
await p.evaluate(() => { const V = __dj.Votes, q = { v: 1 }, how = { style: 'echo', L: 32, diff: 0.02, g: 'trap' }; V.cast('a3|1|9', 'b3|1|9', how, 1, q); V.note('a3|1|9', 'b3|1|9', how, 'più intro', q); }); const due = () => (rows(U1).find((x) => x.a === 'a3|1' && x.b === 'b3|1').vote.log || []).map((x) => x.v + (x.n || '')).join();
ok('due voti allo stesso passaggio: arrivano tutti e due', await until(() => due() === '1,1più intro'), due());

// ---------- altro computer, altra persona ----------
const q = await pc('mmd_uno'); await cast(q, 'q1|1|9', 'q2|1|9', 'slam', 1); await q.waitForSelector('.vs-note', { timeout: 9000 }); await q.click('.vs-note .primary');
ok('altro computer: arrivano i voti e lo stile', await until(() => q.evaluate(() => __dj.Votes.from.size === 15 && __dj.Taste.top()[0] === 'Echo out')) && await share(q, 'echo') > e0 * 2.5);
ok('e i suoi si aggiungono', await until(() => rows(U1).length === 15)); ok('il cuore si porta dietro com\'era lo switch', await q.evaluate(() => { const r = __dj.Votes.get('a2|1', 'b2|1'); return r.how && r.how.L === 32; })); ok('e la nota', await q.evaluate(() => __dj.Votes.noteOf('a2|1', 'b2|1', 'echo')) === 'un po\' più di "intro" <b>');
ok('sull\'altro computer ci sono tutti e due i voti', await q.evaluate(() => __dj.Votes.get('a3|1', 'b3|1').log.map((x) => x.v + (x.n || '')).join()) === '1,1più intro');
const w = await pc('mmd_due'); await cast(w, 'w1|1|9', 'w2|1|9', 'roll', 1); await w.waitForSelector('.vs-note', { timeout: 9000 }); await w.click('.vs-note .primary'); await until(() => rows(U2).length === 1);
ok('un\'altra persona ha il suo stile, non quello degli altri', rows(U2).length === 1 && await w.evaluate(() => __dj.Votes.from.size) === 1 && Math.abs(await share(w, 'echo') - e0) < 0.02 && await share(w, 'roll') > r0 * 1.3, [e0, r0, rows(U2).length, await share(w, 'echo'), await share(w, 'roll')]);
await enter(q, 'mmd_due'); ok('due account sullo stesso computer non si mescolano', await until(() => q.evaluate(() => !!document.querySelector('.vs-note'))) && (await q.click('.vs-note .primary'), await until(() => q.evaluate(() => __dj.Votes.from.size === 16)), await sleep(800), rows(U2).length === 1) && await q.evaluate(() => __dj.Taste.n) === 1, [rows(U2).length, await q.evaluate(() => __dj.Taste.n)]);

// ---------- spegnere ----------
await p.evaluate(() => document.querySelector('#stVoteOn').click()); ok('spenta: la copia si cancella, i voti sul PC restano', await until(() => !rows(U1).length) && await p.evaluate(() => __dj.Votes.from.size) === 14 && await until(() => p.evaluate(() => document.querySelector('#stVotes').textContent === 'Spenta')));
asked = []; await cast(p, 's1|1|9', 's2|1|9', 'echo', 1); await sleep(4600); ok('spenta: non parte più niente', !asked.length && !rows(U1).length); ok('ma lo stile continua a imparare', await share(p, 'echo') > e0 * 3);
await p.evaluate(() => document.querySelector('#stVoteOn').click()); ok('riaccesa: tornano tutti', await until(() => rows(U1).length === 15), rows(U1).length);
const n = await pc('mmd_due'); await cast(n, 'k1|1|9', 'k2|1|9', 'roll', 1); await n.waitForSelector('.vs-note', { timeout: 9000 }); await n.click('.vs-note .ghost');
ok('"Non inviare" vale per l\'account', await until(() => !rows(U2).length && T.mm_profiles.find((x) => x.id === U2).votes_off) && await until(async () => !await n.$('.vs-note')));
ok('nessun errore JS', !errs.length, errs);
await b.close(); srv.close(); process.exit(fails ? 1 : 0);
