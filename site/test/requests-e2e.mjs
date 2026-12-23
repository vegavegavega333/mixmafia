// Prova end-to-end delle richieste del pubblico via QR.
// Esegue la vera logica della Edge Function (supabase/functions/requests/handler.ts) con un database finto in memoria (stessa interfaccia di supabase-js per le chiamate usate),
// serve la pagina pubblica /r/CODICE e l'app (dist/index.html) in Chrome headless: telefono che chiede, DJ che riceve.
//   node app/build.js && node site/test/requests-e2e.mjs app/dist/index.html
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { chromium, porta } from './browser.mjs';
import { fakeDb } from './fake-db.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const site = path.resolve(here, '..');
const appFile = path.resolve(process.argv[2] || path.join(site, '../app/dist/index.html'));
let BASE = 'http://x';

const { db, T } = fakeDb();
const st = { plan: 'pro' };

// la vera logica della Edge Function (handler.ts) con dipendenze finte: utente e piano simulati
const { makeHandler } = await import(pathToFileURL(path.join(site, 'supabase/functions/requests/handler.ts')));
const handle = makeHandler({
  db,
  isPro: async () => st.plan === 'pro',
  site: async () => BASE,
  userFromDevice: async (req) => (req.headers.get('authorization') === 'Bearer mmd_x' ? { id: 'u1' } : null),
});
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mmreq-'));

let fakeIp = '1.1.1.1';
const srv = http.createServer(async (req, res) => {
  const url = new URL(req.url, BASE);
  if (url.pathname === '/functions/v1/requests') {
    let b = ''; for await (const c of req) b += c;
    const r = new Request(BASE + req.url, { method: req.method, headers: { ...req.headers, 'x-forwarded-for': fakeIp }, body: req.method === 'POST' ? b : undefined });
    const out = await handle(r);
    res.writeHead(out.status, Object.fromEntries(out.headers)); return res.end(await out.text());
  }
  let f = url.pathname.startsWith('/r/') ? 'r.html' : url.pathname.slice(1);
  const p = path.join(site, 'public', f);
  if (!fs.existsSync(p)) { res.writeHead(404); return res.end(); }
  const ct = { html: 'text/html', css: 'text/css', svg: 'image/svg+xml', png: 'image/png', js: 'text/javascript' }[f.split('.').pop()];
  res.writeHead(200, { 'content-type': ct || 'application/octet-stream' }); res.end(fs.readFileSync(p));
});
BASE = await porta(srv);
const FN = BASE + '/functions/v1/requests';

// ---------- prova ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name, extra !== undefined && !cond ? JSON.stringify(extra) : ''); };
const REAL_FN = 'https://tvqrqhqhebqvltjiulwx.supabase.co/functions/v1/requests';
// i telefoni chiamano l'indirizzo vero della funzione: lo giriamo al server locale
const toLocal = (ctx) => ctx.route(REAL_FN, async (rt) => {
  const q = rt.request();
  const r = await fetch(FN, { method: q.method(), headers: q.headers(), body: q.method() === 'POST' ? q.postData() : undefined });
  await rt.fulfill({ status: r.status, headers: Object.fromEntries(r.headers), body: await r.text() });
});
const browser = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const errs = [];

// app del DJ
const app = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage();
app.on('pageerror', (e) => errs.push('app: ' + e.message));
await app.goto(pathToFileURL(appFile).href); await sleep(800);
await app.evaluate((fn) => { localStorage.mm_req_api = fn; localStorage.mm_device = 'mmd_x'; }, FN);
await app.reload(); await sleep(1000);
ok('scheda Richieste presente', await app.locator('.tabs [data-tab="requests"]').count() === 1);

// libreria finta: brani già analizzati
await app.evaluate(() => {
  const dj = window.__dj, K = (n, l, name) => ({ camelotNum: n, camelotLetter: l, camelot: n + l, name, confidence: 0.9 });
  const mk = (id, artist, title, bpm, key, energy) => ({ id, artist, title, key: 'k' + id, a: { bpm, key, energy, duration: 200 } });
  dj.lib.tracks.push(
    mk(901, 'Daddy Yankee', 'Gasolina', 96, K(8, 'A', 'A min'), 8),
    mk(902, 'Bad Bunny', 'Tití Me Preguntó', 107, K(3, 'A', 'Bb min'), 7),
    mk(903, 'Calvin Harris', 'Summer (Extended Mix)', 128, K(8, 'A', 'A min'), 8),
    mk(904, 'Don Omar', 'Danza Kuduro', 95, K(9, 'A', 'E min'), 8),
  );
  dj.decks.A.track = dj.lib.tracks.find((t) => t.id === 904);   // "in onda": Danza Kuduro 95 BPM 9A
});
await app.click('.tabs [data-tab="requests"]');
await app.fill('#rqTitle', 'Sabato al Mafia Club');
await app.click('[data-rq="open"]'); await sleep(600);
let s = await app.evaluate(() => window.__dj.Requests.state.session);
ok('il DJ apre la serata e riceve il codice', !!s && /^[A-Z2-9]{6}$/.test(s.code), s);
ok('QR mostrato nella scheda', await app.locator('.rq-qr svg path').count() === 1);
const pageUrl = s.url;

// telefono 1
const phoneCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
await toLocal(phoneCtx);
const ph = await phoneCtx.newPage();
ph.on('pageerror', (e) => errs.push('phone: ' + e.message));
await ph.goto(pageUrl); await sleep(500);
ok('pagina pubblica mostra il nome della serata', (await ph.textContent('#evt')) === 'Sabato al Mafia Club');
await ph.fill('#title', 'gasolina'); await ph.fill('#artist', 'daddy yanke'); await ph.fill('#name', 'Giulia'); await ph.click('#send'); await sleep(400);
ok('richiesta inviata', /Inviata/.test(await ph.textContent('#m')), await ph.textContent('#m'));
ok('compare in "Le tue richieste" come In attesa', /In attesa/.test(await ph.textContent('#mine')));
await ph.fill('#title', 'Summer'); await ph.click('#send'); await sleep(300);
ok('seconda richiesta troppo ravvicinata bloccata', /Aspetta/.test(await ph.textContent('#m')), await ph.textContent('#m'));
await ph.screenshot({ path: path.join(tmp, 'phone.png') });

// altri telefoni (altro IP / altro client)
const c2 = await browser.newContext({ viewport: { width: 390, height: 844 } }); await toLocal(c2); const ph2 = await c2.newPage();
fakeIp = '2.2.2.2';
await ph2.goto(pageUrl); await sleep(300);
await ph2.fill('#title', 'Summer'); await ph2.fill('#artist', 'Calvin Harris'); await ph2.click('#send'); await sleep(300);
await ph2.fill('#title', 'Despacito'); await ph2.click('#send'); await sleep(300);
ok('limite di tempo per telefono rispettato anche qui', /Aspetta/.test(await ph2.textContent('#m')));
T.mm_requests.forEach((r) => (r.created_at = new Date(Date.now() - 60e3).toISOString()));
await ph2.fill('#title', 'Despacito'); await ph2.click('#send'); await sleep(300);
await ph2.reload(); await sleep(400);
const votes = await ph2.locator('.vote').count();
ok('il pubblico vede le richieste degli altri da votare', votes >= 3, votes);
await ph2.locator('.vote:not([disabled])').first().click(); await sleep(400);
fakeIp = '3.3.3.3';
const c3 = await browser.newContext(); await toLocal(c3); const ph3 = await c3.newPage();
await ph3.goto(pageUrl); await sleep(300);
await ph3.fill('#title', 'GASOLINA'); await ph3.fill('#artist', 'Daddy Yankee'); await ph3.click('#send'); await sleep(300);
ok('stessa canzone già chiesta diventa un +1', /\+1/.test(await ph3.textContent('#m')), await ph3.textContent('#m'));
const gas = T.mm_requests.find((r) => /gasolina/i.test(r.title));
ok('voti contati', gas.votes === 3, gas.votes);

// il DJ riceve e vede le richieste ordinate
await app.evaluate(() => window.__dj.Requests.poll()); await sleep(300);
const g = await app.evaluate(() => { const c = window.__dj.Requests.classify(); const f = (l) => l.map((x) => x.r.title + (x.t ? ' → ' + x.t.title : '')); return { now: f(c.now), later: f(c.later), missing: f(c.missing) }; });
ok('Gasolina (95→96 BPM, 8A su 9A) è tra le "Adatte adesso" anche con il refuso', g.now.some((x) => /gasolina → Gasolina/.test(x)), g);
ok('Summer (128 BPM) è in libreria ma "più avanti"', g.later.some((x) => /Summer → Summer/.test(x)), g);
ok('Despacito non è in libreria', g.missing.includes('Despacito'), g);
await app.screenshot({ path: path.join(tmp, 'app.png') });

// il DJ mette in coda Gasolina: il telefono lo vede "In scaletta"
const gid = gas.id;
await app.click(`[data-rq="queue"][data-id="${gid}"]`); await sleep(400);
const q = await app.evaluate(() => window.__dj.Automix.queue.map((t) => t.title));
ok('+Q aggiunge il brano della libreria alla coda Automix', q.includes('Gasolina'), q);
fakeIp = '1.1.1.1';
await ph.reload(); await sleep(400);
ok('sul telefono di chi l\'ha chiesta: In scaletta', /In scaletta/.test(await ph.textContent('#mine')), await ph.textContent('#mine'));
const desp = T.mm_requests.find((r) => r.title === 'Despacito');
await app.click(`[data-rq="rejected"][data-id="${desp.id}"]`); await sleep(300);
ok('scartata: stato salvato', desp.status === 'rejected');
fakeIp = '2.2.2.2'; await ph2.reload(); await sleep(400);
ok('chi l\'ha chiesta vede "Non stasera"', /Non stasera/.test(await ph2.textContent('#mine')), await ph2.textContent('#mine'));

// pausa e chiusura
await app.click('[data-rq="pause"]'); await sleep(300);
fakeIp = '4.4.4.4';
const c4 = await browser.newContext(); await toLocal(c4); const ph4 = await c4.newPage();
await ph4.goto(pageUrl); await sleep(400);
ok('in pausa il pulsante Invia è disattivato', await ph4.isDisabled('#send'));
await app.click('[data-rq="pause"]'); await sleep(300);
await app.click('[data-rq="big"]'); await sleep(200);
ok('QR a schermo intero', await app.locator('.rq-big svg').count() === 1);
await app.screenshot({ path: path.join(tmp, 'app-big.png') });
await app.keyboard.press('Escape'); await sleep(100);
ok('Esc chiude lo schermo intero', await app.locator('.rq-big').count() === 0);
await app.reload(); await sleep(1200);
ok('la serata resta aperta dopo il riavvio dell\'app', !!(await app.evaluate(() => window.__dj.Requests.state.session)));
await app.click('.tabs [data-tab="requests"]'); await app.click('[data-rq="close"]'); await app.click('[data-rq="close"].sure'); await sleep(300); // il primo clic chiede conferma
await ph4.reload(); await sleep(400);
ok('serata chiusa: il telefono mostra Grazie', await ph4.isVisible('#end'));

// piano Free
st.plan = 'free';
await app.click('[data-rq="open"]'); await sleep(400);
ok('senza Pro il server rifiuta', /piano Pro/.test(await app.textContent('#tab-requests')), await app.textContent('#tab-requests'));
ok('nessun errore JS', errs.length === 0, errs);
console.log('screenshot in', tmp);
await browser.close(); srv.close();
process.exit(fails ? 1 : 0);
