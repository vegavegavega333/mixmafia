// Sicurezza e regole del server, senza browser e senza rete: le vere Edge Function con database, Stripe e accesso finti.
// uso: node site/test/security.mjs   (Node 22.18 o più nuovo)
import { registerHooks } from 'node:module';
import fs from 'node:fs';
import { fakeDb } from './fake-db.mjs';
import { newKeys } from './license.mjs';

let bad = 0;
const ok = (name, cond, extra) => { if (!cond) bad++; console.log((cond ? 'OK   ' : 'FAIL ') + name, cond || extra === undefined ? '' : JSON.stringify(extra)); };
const quiet = console.error; console.error = () => {};   // gli errori provocati apposta non sporcano l'esito
const U1 = '00000000-0000-4000-8000-000000000001', U2 = '00000000-0000-4000-8000-000000000002', ADMIN = '00000000-0000-4000-8000-00000000000a';
const DAY = 864e5, iso = (t) => new Date(t).toISOString(), sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');

// ---------- funzione "api" ----------
const keys = await newKeys(), { db, T, down } = fakeDb();
T.mm_settings.push(...Object.entries({ license_private_key: keys.pem, admin_user_ids: ADMIN, site_url: 'https://sito.test', stripe_mode: 'test', stripe_price_id: 'price_1', stripe_portal_config: 'bpc_1', stripe_webhook_id: 'we_1' }).map(([key, value]) => ({ key, value })));
const users = { t1: { id: U1, email: 'uno@test.it', email_confirmed_at: 'x' }, t2: { id: U2, email: 'due@test.it', email_confirmed_at: 'x' }, ta: { id: ADMIN, email: 'admin@test.it', email_confirmed_at: 'x' } };
db.auth = { getUser: async (t) => (users[t] ? { data: { user: users[t] } } : { data: null, error: {} }), admin: { listUsers: async () => ({ data: { users: Object.values(users) } }) } };
const S = { subs: {}, customers: {}, events: {}, si: {}, paused: [], fail: null, asked: 0 };
class Stripe {
  static createFetchHttpClient() {} static createSubtleCryptoProvider() {}
  customers = { create: async () => ({ id: 'cus_1' }), update: async () => ({}), retrieve: async (id) => S.customers[id] || { id } };
  subscriptions = { retrieve: async (id) => S.subs[id], create: async () => { if (S.fail) throw S.fail; return (S.subs.sub_new = { id: 'sub_new', status: 'active', customer: 'cus_1', default_payment_method: 'pm_1', metadata: { user_id: U1 } }); }, update: async (id, o) => { if ('pause_collection' in o) S.paused.push(id); return Object.assign(S.subs[id], o); } };
  setupIntents = { retrieve: async (id) => { S.asked++; return S.si[id]; } };
  events = { retrieve: async (id) => { if (!S.events[id]) throw new Error('evento sconosciuto'); return S.events[id]; } };
  billingPortal = { sessions: { create: async () => ({ url: 'https://billing.test' }) } };
  webhooks = { constructEventAsync: async (raw, sig, secret) => { if (sig !== 'firma-' + secret) throw new Error('firma'); return JSON.parse(raw); } };
}
globalThis.__finti = { Stripe, createClient: () => db };
registerHooks({
  resolve: (s, c, n) => (s.startsWith('npm:') ? { url: 'finto:' + s, shortCircuit: true } : n(s, c)),
  load: (u, c, n) => (u.startsWith('finto:') ? { format: 'module', shortCircuit: true, source: /stripe/.test(u) ? 'export default globalThis.__finti.Stripe' : 'export const createClient = globalThis.__finti.createClient' } : n(u, c)),
});
const env = { SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', STRIPE_SECRET_KEY: 'sk_test_x' }; let serve;
globalThis.Deno = { env: { get: (k) => env[k] }, serve: (f) => { serve = f; } };
await import('../supabase/functions/api/index.ts'); const api = serve;
const call = async (name, body, token, o = {}) => { const r = await api(new Request('https://db.test/functions/v1/api/' + name, { method: 'POST', body: JSON.stringify(body ?? {}), headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...o } })); return [r.status, await r.json()]; };
const get = async (name, method = 'GET') => (await api(new Request('https://db.test/functions/v1/api/' + name, { method }))).status;
const prof = (id, o) => { const p = T.mm_profiles.find((x) => x.id === id); if (p) Object.assign(p, o); else T.mm_profiles.push({ id, ...o }); };

down.add('mm_settings');
ok('impostazioni irraggiungibili: errore, non risposte a caso', (await call('license', {}, 't1'))[0] === 500);
down.clear();
ok('poi si riprende da sola', (await call('license', {}, 't1'))[0] === 200);
ok('metodi: GET solo dove si legge', await get('redeem') === 405 && await get('webhook') === 405 && await get('config') === 200 && await get('license') === 401 && await get('license', 'DELETE') === 405);
ok('percorsi interni di JavaScript non sono rotte', (await call('constructor'))[0] === 404 && (await call('toString'))[0] === 404);

const licOf = async (o) => { prof(U1, { sub_status: null, period_end: null, comp_active: false, comp_until: null, cancel_at_period_end: false, has_payment_method: false, ...o }); return keys.open((await call('license', {}, 't1'))[1].license); };
const soon = Date.now() + 2 * DAY, left = (l) => Math.round((l.exp - l.iat) / 86400);
ok('licenza offline: il buono che scade tra 2 giorni vale 2 giorni', left(await licOf({ comp_active: true, comp_until: iso(soon) })) === 2);
ok('licenza offline: prova senza carta, idem', left(await licOf({ sub_status: 'trialing', period_end: iso(soon) })) === 2);
ok('licenza offline: disdetta, idem', left(await licOf({ sub_status: 'active', period_end: iso(soon), cancel_at_period_end: true, has_payment_method: true })) === 2);
ok('licenza offline: chi rinnova da solo tiene 7 giorni', left(await licOf({ sub_status: 'active', period_end: iso(soon), has_payment_method: true })) === 7);
ok('licenza offline: Free 7 giorni', left(await licOf({ sub_status: 'paused', period_end: iso(Date.now() - DAY) })) === 7);
prof(U1, { sub_status: null, period_end: null });

ok('admin: solo per gli amministratori', (await call('admin', { action: 'list' }, 't1'))[0] === 403 && (await call('admin', { action: 'list' }, 'ta'))[0] === 200);
for (const days of ['boh', -5, 0, {}]) ok('buono con durata ' + JSON.stringify(days) + ' rifiutato', (await call('admin', { action: 'create', days }, 'ta'))[0] === 400 && !T.mm_invite_codes.length);
ok('regalo con durata sbagliata rifiutato', (await call('admin', { action: 'set-invite', userId: U1, mode: 'days', days: 'boh' }, 'ta'))[0] === 400 && (await call('admin', { action: 'set-invite', userId: 'x', mode: 'forever' }, 'ta'))[0] === 400);
const mk = async (days) => (await call('admin', { action: 'create', days }, 'ta'))[1].codes[0], row = async (c) => { const h = await sha(c.replace(/-/g, '').slice(2)); return T.mm_invite_codes.find((x) => x.code_hash === h); };
const c30 = await mk(30), c90 = await mk(90), cAll = await mk(null), cRev = await mk(30);
ok('buono: 90 giorni attivati', (await call('redeem', { code: c90 }, 't1'))[1].inviteDays === 90);
let r = await call('redeem', { code: c30 }, 't1');
ok('buono più corto: non si brucia', r[0] === 409 && !(await row(c30)).redeemed_by, r);
ok('buono già usato da un altro: rifiutato', (await call('redeem', { code: c90 }, 't2'))[0] === 404);
ok('proprio buono reinviato col Pro attivo: va bene', (await call('redeem', { code: c90 }, 't1'))[0] === 200);
const u1 = T.mm_profiles.find((x) => x.id === U1), had = u1.comp_until; u1.comp_until = iso(Date.now() - DAY);
for (let i = 0; i < 4; i++) await call('redeem', { code: 'MM-BBBB-BBBB-BBB' + i }, 't1');
ok('proprio buono scaduto reinviato: rifiutato, i tentativi restano', (await call('redeem', { code: c90 }, 't1'))[0] === 409 && T.mm_redeem_attempts.filter((x) => x.user_id === U1).length === 4);
u1.comp_until = had; T.mm_redeem_attempts = T.mm_redeem_attempts.filter((x) => x.user_id !== U1);
(await row(cRev)).revoked_at = iso(Date.now()); ok('buono annullato: rifiutato', (await call('redeem', { code: cRev }, 't2'))[0] === 404);
for (let i = 0; i < 3; i++) await call('redeem', { code: 'MM-AAAA-AAAA-AAA' + i }, 't2');
ok('dopo 5 errori si ferma anche il codice giusto', (await call('redeem', { code: cAll }, 't2'))[0] === 429 && T.mm_redeem_attempts.length === 5);
down.add('mm_redeem_attempts'); ok('il freno regge anche senza la tabella', (await call('redeem', { code: cAll }, 't2'))[0] === 429); down.clear();

let s = (await call('device', { action: 'start', name: 'PC' }))[1];
ok('collegamento: prima della conferma aspetta', (await call('device', { action: 'poll', device_code: s.device_code }))[1].pending === true);
const app = await Promise.all(['t1', 't2'].map((t) => call('device', { action: 'approve', user_code: s.user_code }, t)));
ok('conferma contemporanea di due account: uno solo', app.filter((x) => x[0] === 200).length === 1, app);
const polls = await Promise.all([1, 2, 3].map(() => call('device', { action: 'poll', device_code: s.device_code })));
ok('tre richieste insieme: un solo token', polls.filter((x) => x[1].device_token).length === 1, polls);

const tok = polls.find((x) => x[1].device_token)[1].device_token;
ok('uscita: il dispositivo vale prima e non vale dopo', (await call('license', {}, tok))[0] === 200 && (await call('device', { action: 'logout' }, tok))[0] === 200 && (await call('license', {}, tok))[0] === 401);
const live = T.mm_devices.filter((x) => !x.revoked_at).length;
ok('uscita con un token inventato: non tocca gli altri', (await call('device', { action: 'logout' }, 'mmd_inventato'))[0] === 200 && T.mm_devices.filter((x) => !x.revoked_at).length === live);
const from = (ip) => ({ 'cf-connecting-ip': ip }); let starts = 0; for (let i = 0; i < 25; i++) if ((await call('device', { action: 'start' }, null, from('7.7.7.7')))[0] === 200) starts++;
ok('codici di collegamento a raffica: fermati dopo 20, gli altri no', starts === 20 && (await call('device', { action: 'start' }, null, from('8.8.8.8')))[0] === 200, starts);
let tries = 0; for (let i = 0; i < 25; i++) if ((await call('device', { action: 'approve', user_code: 'AAAA-AAA' + i }, 't2'))[0] === 404) tries++;
ok('codici di collegamento indovinati: fermati', tries <= 20 && (await call('device', { action: 'approve', user_code: 'AAAA-AAAA' }, 't2'))[0] === 429, tries);
ok('richiesta enorme rifiutata, la foto più grande no', (await call('profile', { avatar: 'x'.repeat(200000) }, 't1'))[0] === 413 && (await call('profile', { avatar: 'data:image/jpeg;base64,' + 'A'.repeat(59900) }, 't1'))[0] === 200);

ok('billing: azione sconosciuta rifiutata', (await call('billing', { action: 'boh' }, 't1'))[0] === 400);
ok('activate: identificativo strano mai mandato a Stripe', (await call('activate', { setupIntent: '../x' }, 't1'))[0] === 400 && S.asked === 0);
S.si.seti_1 = { id: 'seti_1', customer: 'cus_1', status: 'succeeded', payment_method: 'pm_1' };
S.fail = Object.assign(new Error('No such price: price_segreto'), { type: 'StripeInvalidRequestError' });
r = await call('activate', { setupIntent: 'seti_1' }, 't1'); ok('activate: gli errori interni di Stripe non escono', r[0] === 402 && !/price/.test(r[1].error), r);
S.fail = Object.assign(new Error('Carta rifiutata'), { type: 'StripeCardError' });
r = await call('activate', { setupIntent: 'seti_1' }, 't1'); ok('activate: quelli della carta sì', /Carta rifiutata/.test(r[1].error), r);
S.fail = null; await call('activate', { setupIntent: 'seti_1' }, 't1'); ok('activate col buono attivo: abbonamento sospeso', S.paused.includes('sub_new'));

const sn = S.subs.sub_new; sn.cancel_at_period_end = true;
for (const mode of ['card', undefined]) await call('activate', { setupIntent: 'seti_1', mode }, 't1');
ok('cambiare carta non annulla la disdetta', sn.cancel_at_period_end === true);
await call('activate', { setupIntent: 'seti_1', mode: 'subscribe' }, 't1'); ok('riattivare sì', sn.cancel_at_period_end === false);
const P1 = () => T.mm_profiles.find((x) => x.id === U1);
S.subs.sub_new.default_payment_method = null; S.events.evt_1 = { type: 'customer.subscription.updated', data: { object: { id: 'sub_new' } } };
await call('webhook', { id: 'evt_1' }); ok('carta tolta: il profilo lo sa', P1().has_payment_method === false);
S.customers.cus_1 = { id: 'cus_1', invoice_settings: { default_payment_method: 'pm_9' } };
await call('webhook', { id: 'evt_1' }); ok('carta salvata sul cliente: vale', P1().has_payment_method === true);
S.customers.cus_1 = { id: 'cus_1' }; S.events.evt_2 = { type: 'customer.updated', data: { object: { id: 'cus_1', invoice_settings: { default_payment_method: 'pm_vecchio' } } } };
await call('webhook', { id: 'evt_2' }); ok('customer.updated: conta lo stato di adesso, non quello dell\'evento', P1().has_payment_method === false);
ok('webhook inventato, senza segreto: rifiutato', (await call('webhook', { id: 'evt_falso' }))[0] === 500);
env.STRIPE_WEBHOOK_SECRET = 'whsec';
ok('webhook con firma sbagliata o assente: rifiutato', (await call('webhook', { id: 'evt_1' }))[0] === 400 && (await call('webhook', { id: 'evt_1' }, null, { 'stripe-signature': 'x' }))[0] === 400);
ok('webhook firmato: accettato', (await call('webhook', { id: 'evt_9', ...S.events.evt_1 }, null, { 'stripe-signature': 'firma-whsec' }))[0] === 200);
ok('foto profilo: solo JPEG in base64', (await call('profile', { avatar: 'data:image/jpeg;base64,AA"onerror=x' }, 't1'))[0] === 400 && (await call('profile', { avatar: 'data:image/jpeg;base64,/9j/4AA=' }, 't1'))[0] === 200);

// ---------- funzione "requests" ----------
await import('../supabase/functions/requests/index.ts'); const rq = serve;
const ask = async (b, ip = '1.1.1.1', h = {}) => { const x = await rq(new Request('https://db.test/functions/v1/requests', { method: 'POST', body: JSON.stringify(b), headers: { 'cf-connecting-ip': ip, ...h } })); return [x.status, await x.json()]; };
const dev = { authorization: 'Bearer mmd_prova' }; T.mm_devices.push({ id: 'd', user_id: U2, token_hash: await sha('mmd_prova') });
prof(U2, { sub_status: null, comp_active: false }); ok('QR: senza Pro niente serata', (await ask({ action: 'open' }, '9', dev))[0] === 402);
prof(U2, { comp_active: true, comp_until: iso(Date.now() - DAY) }); ok('QR: buono scaduto, niente serata', (await ask({ action: 'open' }, '9', dev))[0] === 402);
prof(U2, { comp_until: iso(soon) }); r = await ask({ action: 'open', title: 'Sabato' }, '9', dev); ok('QR: col buono valido si apre', r[0] === 200, r);
const { code, dj_key } = r[1]; let n = 0;
const send = async (title, artist = '') => { n++; return (await ask({ action: 'send', code, client: 'c' + n, title, artist }, '10.0.0.' + n))[1]; };
const g = await send('Gasolina', 'Daddy Yankee');
ok('refuso nell\'artista: stesso brano', (await send('gasolina', 'daddy yanke')).id === g.id);
ok('artista diverso con le stesse prime lettere: altro brano', (await send('Gasolina', 'Daddy Longlegs')).id !== g.id);
const jp = await send('夜に駆ける'); ok('titoli in altri alfabeti non si confondono', (await send('千本桜')).id !== jp.id && (await send('夜に駆ける')).id === jp.id);
const ex = await send('!!!'); ok('titoli di soli simboli non si confondono', (await send('???')).id !== ex.id && (await send('!!!')).id === ex.id);
ok('voto con id inventato', (await ask({ action: 'vote', code, client: 'z', id: "x' or 1" }))[0] === 404 && (await ask({ action: 'mark', dj_key, id: 'x', status: 'played' }))[0] === 400);
ok('voto doppio: contato una volta', (await ask({ action: 'vote', code, client: 'z', id: g.id }))[1].ok && (await ask({ action: 'vote', code, client: 'z', id: g.id }))[1].already && T.mm_requests.find((x) => x.id === g.id).votes === 3);
down.add('mm_req_votes'); ok('voto con database giù: errore, non "già votato"', (await ask({ action: 'vote', code, client: 'y', id: g.id }))[0] === 500); down.clear();
await ask({ action: 'mark', dj_key, id: g.id, status: 'rejected' });
r = (await ask({ action: 'info', code, client: 'c1' }, '10.0.0.1'))[1]; ok('chi l\'ha chiesta vede che è stata scartata, gli altri non la votano', r.mine[0]?.status === 'rejected' && !r.open.some((x) => x.id === g.id), r);
ok('l\'indirizzo falso nell\'intestazione non cambia chi sei', (await ask({ action: 'info', code, client: 'c1' }, '10.0.0.1', { 'x-forwarded-for': '6.6.6.6' }))[1].mine.length === 1);
const odd = (await ask({ action: 'send', code, client: 'odd', title: 'Ga\u202eso\u200blina' + 'e' + '\u0301'.repeat(50) + ' <b>', name: '\u2067Anna' }, '10.9.9.9'))[1], oddRow = T.mm_requests.find((x) => x.id === odd.id);
ok('niente caratteri invisibili, scritte girate o pile di accenti sullo schermo del DJ', oddRow.title.startsWith('Gasolina') && oddRow.title.length < 20 && oddRow.name === 'Anna' && !/[<>]/.test(oddRow.title), oddRow);
ok('emoji e accenti normali restano', (await (async () => { const z = (await ask({ action: 'send', code, client: 'emo', title: 'Perché 👨‍👩‍👧 però' }, '10.9.9.8'))[1]; return T.mm_requests.find((x) => x.id === z.id).title; })()) === 'Perché 👨‍👩‍👧 però');
ok('richiesta enorme o rovinata: rifiutata senza errori del server', (await ask({ action: 'send', code, title: 'x'.repeat(20000) }))[0] === 413 && (await ask(null))[0] === 404 && (await ask([1]))[0] === 404);
let first429 = 0; for (let i = 1; i <= 45 && !first429; i++) if ((await ask({ action: 'send', code, client: 'spam' + i, title: 'Brano ' + i }, '66.6.6.6'))[0] === 429) first429 = i;
ok('raffica dalla stessa rete fermata dopo 40', first429 === 41, first429);

// ---------- voti agli switch ----------
const V = (o) => ({ a: 'A.mp3|1', b: 'B.mp3|2', at: Date.now(), r: { s: { echo: 1 }, how: { echo: { style: 'echo' } } }, ...o }), vt = (l, t = 't1') => call('votes', { votes: l }, t), VT = () => T.mm_switch_votes;
const vget = async (t, o = {}) => (await call('votes', { get: true, ...o }, t))[1];
ok('voti: la licenza dice a ogni account che la copia è accesa', (await call('license', {}, 't1'))[1].votes === true && (await call('license', {}, 't2'))[1].votes === true);
ok('voti: senza accesso non entra e non esce niente', (await vt([V()], null))[0] === 401 && (await call('votes', { get: true }))[0] === 401 && !VT().length);
ok('voti: da A a B e da B ad A sono due righe', (await vt([V(), V({ a: 'B.mp3|2', b: 'A.mp3|1' })]))[0] === 200 && VT().length === 2 && VT().every((x) => x.user_id === U1));
await vt([V({ r: { s: { roll: -1 } } })], 't2');
const v1 = await vget('t1'), v2 = await vget('t2'); ok('voti: ognuno legge solo i suoi', v1.votes.length === 2 && v1.votes.every((x) => x.r.s.echo === 1) && v2.votes.length === 1 && v2.votes[0].r.s.roll === -1 && !v1.more, [v1, v2]);
ok('voti: lo stesso passaggio votato da due persone resta di tutte e due', VT().length === 3);
ok('voti: cambiato resta una riga, tolto sparisce, e non tocca gli altri', (await vt([V({ r: { s: { echo: -1 } } })]))[0] === 200 && VT().length === 3 && (await vt([V({ r: null })]))[0] === 200 && VT().length === 2 && VT().some((x) => x.user_id === U2));
for (const [n, l] of [['vuoto', []], ['non elenco', 'x'], ['troppi', Array(101).fill(V())], ['voto 5', [V({ r: { s: { echo: 5 } } })]], ['senza voto', [V({ r: { s: {} } })]], ['nome enorme', [V({ a: 'x'.repeat(401) })]], ['piano enorme', [V({ r: { s: { echo: 1 }, how: 'x'.repeat(20001) } })]], ['data assurda', [V({ at: 1e300 })]], ['nullo', [null]]]) ok('voti rifiutati: ' + n, (await vt(l))[0] === 400 && VT().length === 2);
for (let i = 0; i < 3; i++) await vt(Array.from({ length: 80 }, (_, k) => V({ a: `${i}-${k}|1` })));
const all = []; for (let from = 0, d; ; from += d.votes.length) { d = await vget('t1', { from }); all.push(...d.votes); if (!d.more) break; }
ok('voti: tanti arrivano a pagine, tutti e una volta sola', all.length === 241 && new Set(all.map((x) => x.a + x.b)).size === 241, all.length);
ok('voti: chi è in pari riceve solo gli ultimi', (await vget('t1', { since: new Date(Date.now() + 120e3).toISOString() })).votes.length === 0 && (await vget('t1', { since: 'boh', from: -4 })).votes.length === 100);
ok('voti: tetto per account', await (async () => { const n = VT().length; for (let i = 0; i < 9760; i++) VT().push({ user_id: U1, a: 'p' + i, b: 'q' }); const s = (await vt([V()]))[0]; VT().splice(n); return s; })() === 413);
down.add('mm_switch_votes'); ok('voti: database giù, errore e non un sì', (await vt([V()]))[0] === 500 && (await call('votes', { on: false }, 't1'))[0] === 500); down.clear();
ok('voti: spenta, la copia si cancella e non entra più niente', (await call('votes', { on: false }, 't1'))[1].ok && !VT().some((x) => x.user_id === U1) && VT().length === 1 && (await call('license', {}, 't1'))[1].votes === false && (await vt([V()]))[0] === 403 && (await call('votes', { get: true }, 't1'))[0] === 403);
ok('voti: riaccesa riprende', (await call('votes', { on: true }, 't1'))[1].ok && (await vt([V()]))[0] === 200 && VT().length === 2);

// ---------- funzione "friends" ----------
{
  const pokes = []; globalThis.fetch = async (u, o) => { pokes.push([u, JSON.parse(o.body).messages[0]]); return new Response(''); };
  await import('../supabase/functions/friends/index.ts'); const vera = serve, { makeHandler } = await import('../supabase/functions/friends/handler.ts');
  const { db, T, down } = (() => { const f = fakeDb(); return f; })(), ID = (n) => '00000000-0000-4000-8000-0000000000' + n, A = ID('f1'), B = ID('f2'), C = ID('f3'), bump = [];
  T.mm_profiles.push({ id: A, dj_name: 'Àna  DJ', friend_no: 1111, inbox: 'ia', avatar: 'foto-a', avatar_h: 'ha' }, { id: B, dj_name: 'Bob', friend_no: 2222, inbox: 'ib', avatar: 'foto-b', avatar_h: 'hb' }, { id: C, friend_no: 3333, inbox: 'ic', avatar: 'foto-c' });
  const mk = () => makeHandler({ db, poke: (x) => bump.push(x), userFromDevice: async (r) => { const t = r.headers.get('authorization'); return t ? { id: t } : null; } }); let h = mk();   // un gestore nuovo azzera i contatori al minuto
  const f = async (who, action, o = {}) => { const r = await h(new Request('https://db.test/functions/v1/friends', { method: 'POST', body: JSON.stringify({ action, ...o }), headers: who ? { authorization: who } : {} })); return [r.status, await r.json()]; };
  const cid = (() => { let n = 0; return () => 'prova-' + ++n; })(), say = (who, no, text, o) => f(who, 'send', { no, kind: 'text', body: { text }, cid: cid(), ...o });

  // l'ingresso vero: solo il token di un computer collegato
  const raw = async (tok) => (await vera(new Request('https://db.test/x', { method: 'POST', body: '{"action":"sync"}', headers: tok ? { authorization: 'Bearer ' + tok } : {} }))).status;
  globalThis.__finti.createClient().from('mm_devices').insert({ user_id: U1, token_hash: await sha('mmd_amico') }).run();
  ok('amici: si entra solo con il token di un computer collegato', await raw() === 401 && await raw('t1') === 401 && await raw('mmd_boh') === 401 && await raw('mmd_amico') === 200);
  ok('amici: senza accesso niente, azioni inventate niente', (await f(null, 'sync'))[0] === 401 && (await f(A, 'constructor'))[0] === 400 && (await h(new Request('https://x', { method: 'GET' }))).status === 405);
  ok('amici: corpo enorme rifiutato', (await f(A, 'sync', { x: 'x'.repeat(41_000) }))[0] === 413);

  const s0 = (await f(A, 'sync'))[1]; ok('amici: vedo il mio nome e numero', s0.me.name === 'Àna  DJ' && s0.me.no === 1111 && !s0.friends.length, s0);
  ok('amici: serve nome e numero giusti insieme', (await f(A, 'ask', { handle: 'Bib#2222' }))[0] === 404 && (await f(A, 'ask', { handle: 'Bob#9999' }))[0] === 404 && (await f(A, 'ask', { handle: '2222' }))[0] === 400 && (await f(A, 'ask', { handle: 'ana dj#1111' }))[0] === 400);
  ok('amici: maiuscole, accenti e spazi non contano; chi non ha nome è "DJ"', (await f(B, 'ask', { handle: ' ana dj # 1111 ' }))[1].state === 'ask' && (await f(C, 'ask', { handle: 'BOB#2222' }))[1].state === 'ask' && (await f(A, 'ask', { handle: 'dj#3333' }))[1].state === 'ask');
  ok('amici: chi riceve viene avvisato', bump.join() === 'ia,ib,ic', bump); bump.length = 0;
  await f(B, 'ask', { handle: 'ana dj#1111' }); ok('amici: chiedere due volte non disturba due volte', !bump.length && T.mm_friends.length === 3);
  const s1 = (await f(A, 'sync'))[1]; ok('amici: richieste ricevute e mandate, nessun id interno né stanza segreta degli altri', s1.asks[0].no === 2222 && s1.sent[0].no === 3333 && !s1.friends.length && !/0000-4000|"i[bc]"|room/.test(JSON.stringify(s1)), s1);
  ok('amici: prima del sì non si scrive, non si legge', (await say(B, 1111, 'ehi'))[0] === 403 && (await f(B, 'chat', { no: 1111 }))[0] === 403 && (await f(B, 'styles', { no: 1111 }))[0] === 403);
  ok('amici: la foto di chi non ha ancora accettato non si vede, quella di chi chiede sì', !(await f(B, 'faces', { nos: [1111] }))[1].faces.length && (await f(A, 'faces', { nos: [2222, 3333] }))[1].faces.map((x) => x.photo).join() === 'foto-b');
  ok('amici: non si accetta la propria richiesta', (await f(B, 'reply', { no: 1111, yes: true }))[0] === 404);
  h = mk(); ok('amici: accettata', (await f(A, 'reply', { no: 2222, yes: true }))[0] === 200 && (await f(B, 'sync'))[1].friends[0].name === 'Àna  DJ');

  await f(C, 'reply', { no: 1111, yes: false }); bump.length = 0;
  const s2 = (await f(A, 'sync'))[1]; ok('amici: chi viene rifiutato non lo sa e non può insistere', s2.sent[0]?.no === 3333 && (await f(A, 'ask', { handle: 'dj#3333' }))[1].state === 'ask' && (await f(A, 'drop', { no: 3333 }))[0] === 200 && !(await f(A, 'sync'))[1].sent.length && (await f(A, 'ask', { handle: 'dj#3333' }))[1].state === 'ask' && !bump.length && !(await f(C, 'sync'))[1].asks.length);
  ok('amici: chi ha rifiutato può ripensarci', (await f(C, 'ask', { handle: 'ana dj#1111' }))[1].state === 'ok' && (await f(A, 'sync'))[1].friends.length === 2); await f(C, 'drop', { no: 1111 });
  T.mm_friends = T.mm_friends.filter((r) => r.b !== B); await f(C, 'ask', { handle: 'bob#2222' }); ok('amici: se se lo chiedono a vicenda sono amici', (await f(B, 'ask', { handle: 'dj#3333' }))[1].state === 'ok'); await f(C, 'drop', { no: 2222 });

  bump.length = 0; const m1 = (await say(A, 2222, ' ciao\n\n\n\nbro\u202e ', {}))[1].msg; ok('chat: arriva, ripulita dai caratteri che imbrogliano', m1.body.text === 'ciao\n\nbro' && m1.me && bump.join() === 'ib', m1);
  const sb = (await f(B, 'sync'))[1].friends[0]; ok('chat: chi riceve vede che c\'è da leggere, chi scrive no', sb.fresh && sb.last.text === 'ciao bro' && !sb.last.me && !(await f(A, 'sync'))[1].friends[0].fresh, sb);
  await f(B, 'read', { no: 1111, id: 1e9 }); ok('chat: letto, e il prossimo torna da leggere', !(await f(B, 'sync'))[1].friends[0].fresh && (await say(A, 2222, 'due'))[0] === 200 && (await f(B, 'sync'))[1].friends[0].fresh);
  await f(A, 'send', { no: 2222, kind: 'text', body: { text: 'x' }, cid: 'uguale' }); const n = T.mm_friend_msgs.length; ok('chat: rimandato dopo un errore non si doppia', (await f(A, 'send', { no: 2222, kind: 'text', body: { text: 'x' }, cid: 'uguale' }))[0] === 200 && T.mm_friend_msgs.length === n);
  const tr = { k: 'a.mp3|1|2', title: 'Bass <b>', artist: 'X', bpm: 128, key: '8A', dur: 200.4, size: 5e6, cov: 'data:image/jpeg;base64,AAAA', file: 'x'.repeat(99) }, sent = (await f(A, 'send', { no: 2222, kind: 'track', body: tr, cid: cid() }))[1].msg;
  ok('chat: del brano passa solo la scheda', sent.body.dur === 200 && sent.body.cov && !('file' in sent.body) && (await f(A, 'send', { no: 2222, kind: 'track', body: { ...tr, cov: 'javascript:1', key: '99Z' }, cid: cid() }))[1].msg.body.cov === '', sent);
  for (const [w, kind, body] of [['vuoto', 'text', { text: ' \u200b ' }], ['tipo inventato', 'html', { text: 'x' }], ['stile troppo grande', 'style', { style: { a: 'x'.repeat(14e3) } }], ['stile non oggetto', 'style', { style: [1] }], ['brano senza titolo', 'track', { k: 'x' }]]) ok('chat: rifiutato: ' + w, (await f(A, 'send', { no: 2222, kind, body, cid: cid() }))[0] === 400);
  await f(A, 'send', { no: 2222, kind: 'style', body: { style: { v: 1 } }, cid: cid() }); ok('stili: li vede chi li riceve', (await f(B, 'styles', { no: 1111 }))[1].styles[0].body.style.v === 1 && !(await f(A, 'styles', { no: 2222 }))[1].styles.length);
  h = mk(); for (let i = 0; i < 45; i++) await say(B, 1111, 'n' + i); const c1 = (await f(A, 'chat', { no: 2222 }))[1], c2 = (await f(A, 'chat', { no: 2222, before: c1.msgs[0].id }))[1];
  ok('chat: a pagine, dal più vecchio al più nuovo', c1.msgs.length === 40 && c1.more && c1.msgs[39].body.text === 'n44' && c2.msgs.at(-1).body.text === 'n4' && !c2.more, [c1.msgs.length, c2.msgs.length]);
  ok('chat: un altro account non legge, non scrive, non cancella', (await f(C, 'chat', { no: 1111 }))[0] === 403 && (await say(C, 2222, 'x'))[0] === 403 && (await f(C, 'unsend', { no: 1111, id: m1.id }))[0] === 404 && T.mm_friend_msgs.some((x) => x.id === m1.id));
  await f(B, 'unsend', { no: 1111, id: m1.id }); ok('chat: si cancella solo un messaggio proprio', T.mm_friend_msgs.some((x) => x.id === m1.id)); const lastId = c1.msgs[39].id;
  await f(B, 'unsend', { no: 1111, id: lastId }); ok('chat: tolto l\'ultimo, l\'elenco torna a quello prima', (await f(A, 'sync'))[1].friends[0].last.text === 'n43');
  let st; for (let i = 0; i < 20; i++) st = (await say(B, 1111, 'piove'))[0]; ok('chat: troppi messaggi in un minuto, si ferma', st === 429);
  down.add('mm_friend_msgs'); ok('chat: database giù, errore e non un sì', (await say(A, 2222, 'x'))[0] === 500); down.clear();
  for (let i = 0; i < 20; i++) T.mm_friends.push({ a: C, b: ID('0' + (i % 10)) + i, state: 'ask' }); ok('amici: non si tempesta tutti di richieste', (await f(C, 'ask', { handle: 'bob#2222' }))[0] === 429);
  await f(B, 'drop', { no: 1111 }); ok('amici: tolto, per tutti e due, e non si legge più', !(await f(A, 'sync'))[1].friends.length && (await f(A, 'chat', { no: 2222 }))[0] === 403);
}

// ---------- configurazione ----------
const v = JSON.parse(fs.readFileSync(new URL('../../vercel.json', import.meta.url), 'utf8')), H = Object.fromEntries(v.headers.find((h) => h.source === '/(.*)').headers.map((h) => [h.key, h.value]));
ok('intestazioni di sicurezza su tutto il sito', H['X-Frame-Options'] === 'DENY' && H['X-Content-Type-Options'] === 'nosniff' && /frame-ancestors 'none'/.test(H['Content-Security-Policy']));
ok('il microfono resta permesso al player (serve alla scelta della cuffia)', /microphone=\(self\)/.test(H['Permissions-Policy']));
const sql = fs.readFileSync(new URL('../supabase/schema.sql', import.meta.url), 'utf8'), tabs = [...sql.matchAll(/create table if not exists public\.(\w+)/g)].map((m) => m[1]);
ok('RLS su tutte le tabelle', tabs.length >= 9 && tabs.every((t) => new RegExp(`alter table public\\.${t}\\s+enable row level security`).test(sql)), tabs);
console.error = quiet; console.log(bad ? bad + ' problemi' : 'tutto a posto'); process.exit(bad ? 1 : 0);
