// Sezione Amici: due MixMafia vere (e una terza) con le funzioni "api" e "friends" vere, database e Realtime finti.
// Richieste, chat, foto trascinate, "Manda a", brano da PC a PC, invito a suonare, amicizia dal back to back, telefono.
// uso: node app/build.js --api=https://prova.invalid/api --site=https://prova.invalid && node site/test/amici-e2e.mjs [app/dist/index.html] [cartella schermate]
import { createRequire, registerHooks } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, porta } from './browser.mjs';
import { newKeys } from './license.mjs';
import { fakeDb } from './fake-db.mjs';

const ID = (n) => '00000000-0000-4000-8000-00000000000' + n, { db, T, down } = fakeDb(), keys = await newKeys(), SHOT = process.argv[3], RT = 21000 + (process.pid % 9000);
T.mm_settings.push(...Object.entries({ license_private_key: keys.pem, stripe_mode: 'test', stripe_price_id: 'p', stripe_portal_config: 'b', stripe_webhook_id: 'w' }).map(([key, value]) => ({ key, value })));
const sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
const { MMAvatars } = await (async () => { const g = {}; new Function('window', fs.readFileSync(new URL('../../app/src/avatars.js', import.meta.url), 'utf8') + ';window.MMAvatars=MMAvatars')(g); return g; })(), pic = (i) => MMAvatars.list[i % MMAvatars.list.length].src;
const seed = async (n, name, no) => { T.mm_profiles.push({ id: ID(n), dj_name: name, friend_no: no, inbox: 'inbox' + n, avatar: pic(n), avatar_h: 'h' + n, comp_active: true }); T.mm_devices.push({ user_id: ID(n), token_hash: await sha('mmd_' + n), name: 'x', kind: 'desktop' }); };
await seed(1, 'Vega', 4821); await seed(2, 'Marco Ferri', 1377); await seed(3, 'Lia', 9042);
db.auth = { getUser: async () => ({ data: null, error: {} }), admin: { getUserById: async (id) => ({ data: { user: { id, email: 'x@test.it' } } }) } };
globalThis.__finti = { Stripe: class { static createFetchHttpClient() {} static createSubtleCryptoProvider() {} }, createClient: () => db };
registerHooks({
  resolve: (s, c, n) => (s.startsWith('npm:') ? { url: 'finto:' + s, shortCircuit: true } : n(s, c)),
  load: (u, c, n) => (u.startsWith('finto:') ? { format: 'module', shortCircuit: true, source: /stripe/.test(u) ? 'export default globalThis.__finti.Stripe' : 'export const createClient = globalThis.__finti.createClient' } : n(u, c)),
});
let serve; globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', STRIPE_SECRET_KEY: 'sk_test_x' })[k] }, serve: (f) => { serve = f; } };
await import('../supabase/functions/api/index.ts'); const api = serve; await import('../supabase/functions/friends/index.ts'); const friends = serve;
const net = globalThis.fetch; globalThis.fetch = (u, o) => (String(u).startsWith('https://db.test/realtime/') ? net(`http://127.0.0.1:${RT}/broadcast`, { method: 'POST', body: o.body }) : net(u, o));   // gli avvisi veri del server arrivano al Realtime finto

const rt = spawn(process.execPath, [new URL('../../app/test/fake_rt.mjs', import.meta.url).pathname, String(RT)], { stdio: ['ignore', 'pipe', 'inherit'] }); await new Promise((r) => rt.stdout.once('data', r)); process.on('exit', () => rt.kill());
let html, off = false; const asked = [];
const srv = http.createServer(async (q, r) => {
  const u = q.url.split('?')[0]; if (u.endsWith('.js')) { r.writeHead(404); return r.end(); } if (!/^\/(api\/|friends)/.test(u)) { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(html); }
  if (off) return q.destroy(); const c = []; for await (const x of q) c.push(x); const body = Buffer.concat(c); if (u === '/friends') asked.push(body.toString());
  const a = await (u === '/friends' ? friends : api)(new Request('https://db.test/functions/v1' + q.url, { method: q.method, headers: q.headers, ...(q.method === 'POST' ? { body } : {}) })); r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(Buffer.from(await a.arrayBuffer()));
});
const { protect } = createRequire(import.meta.url)('../../app/csp.js'), BASE = await porta(srv), src = fs.readFileSync(path.resolve(process.argv[2] || new URL('../../app/dist/index.html', import.meta.url).pathname), 'utf8');
const app = src.replace(/const API = "[^"]*";/, () => `const API = "${BASE}/api";`).replace(/const PUB = \{[\s\S]*?\};/, () => `const PUB = ${JSON.stringify(keys.jwk)};`);
if (!app.includes(keys.jwk.x)) { console.error('Serve l\'app compilata con --api (vedi sopra)'); process.exit(2); } html = protect(app, 'app', [BASE, 'ws://127.0.0.1:' + RT]);

let fails = 0; const errs = [], ok = (n, c, x) => { if (!c) fails++; console.log((c ? 'PASS ' : 'FAIL ') + n, c || x === undefined ? '' : JSON.stringify(x)); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(60); } return false; };
const b = await chromium.launch({ args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
const pc = async (n, o = {}) => {
  const c = await b.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], ...o }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(n + ': ' + e.message)); p.on('dialog', (d) => d.accept());
  await p.addInitScript(([t, rt]) => { if (t && !localStorage.mm_device) localStorage.mm_device = t; localStorage.mm_rt = rt; }, [n && 'mmd_' + n, `ws://127.0.0.1:${RT}/socket`]); await p.goto(BASE + '/' + (o.hasTouch ? '?telefono' : '')); await p.waitForFunction(() => window.__dj && __dj.Friends); return p;
};
const shot = (p, n) => SHOT && sleep(700).then(() => p.screenshot({ path: `${SHOT}/${n}.png` })), F = (p, f, a) => p.evaluate(`(${f})(__dj.Friends, ${JSON.stringify(a ?? null)})`), txt = (p, s) => p.$eval(s, (e) => e.textContent).catch(() => '');
const amici = (p) => p.click('#viewSeg [data-view=friends]'), news = (p) => p.$eval('#viewSeg [data-view=friends]', (e) => e.classList.contains('news'));
// un brano vero: 10 secondi stereo, 1,7 MB
const wav = (hz) => { const n = 441000, x = Buffer.alloc(44 + n * 4); x.write('RIFF', 0); x.writeUInt32LE(36 + n * 4, 4); x.write('WAVEfmt ', 8); x.writeUInt32LE(16, 16); x.writeUInt16LE(1, 20); x.writeUInt16LE(2, 22); x.writeUInt32LE(44100, 24); x.writeUInt32LE(176400, 28); x.writeUInt16LE(4, 32); x.writeUInt16LE(16, 34); x.write('data', 36); x.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { const k = i % 22050, v = Math.round(14000 * Math.exp(-k / 2500) * Math.sin(k * 0.008) + 3000 * Math.sin(i * hz * 0.000142)); x.writeInt16LE(v, 44 + i * 4); x.writeInt16LE(v, 46 + i * 4); } return x; };
const put = (p, list) => p.setInputFiles('#fileInput', list.map(([name, hz]) => ({ name, mimeType: 'audio/wav', buffer: wav(hz) })));

// ---------- senza account ----------
const z = await pc(0); await amici(z); ok('senza account: invita ad accedere, e il server non viene cercato', /Accedi/.test(await txt(z, '.fr-void')) && !asked.length); await shot(z, '01-senza-account'); await z.context().close();

// ---------- nome utente e richiesta ----------
const v = await pc(1), m = await pc(2); await amici(v);
ok('il nome utente si vede subito', await until(async () => (await txt(v, '.fr-big')) === 'Vega#4821')); await shot(v, '02-nessun-amico');
await v.click('.fr-void [data-f=copy]'); ok('e si copia con un tocco', await v.evaluate(() => navigator.clipboard.readText()) === 'Vega #4821');
await v.fill('.fr-add input', 'Marco#1377'); await v.keyboard.press('Enter'); ok('nome sbagliato: lo dice lì sotto', await until(async () => /Nessuno/.test(await txt(v, '.fr-err'))));
await v.fill('.fr-add input', 'marco ferri #1377'); await v.keyboard.press('Enter'); ok('richiesta in attesa', await until(async () => /in attesa/.test(await txt(v, '.fr-r.sent'))));
ok('a chi la riceve si accende solo il pallino', await until(() => news(m)) && !await m.$('.fr-call')); await shot(m, '03-pallino'); await amici(m); await m.waitForSelector('.fr-r.ask'); await shot(m, '04-richiesta');
await m.click('.fr-r.ask .yes'); ok('accettata: online tutti e due', await until(() => m.$('.fr-r .live')) && await until(() => v.$('.fr-r .live')));
ok('con la foto vera', await until(() => v.$eval('.fr-r .mm-av img', (e) => e.src.startsWith('data:image')))); await amici(v);

// ---------- messaggi ----------
await v.waitForSelector('.fr-r'); if (!await v.$('.fr-top b')) await v.click('.fr-r'); await v.fill('.fr-say textarea', 'Ciao bro, stasera suoniamo?'); await v.keyboard.press('Enter');
ok('il messaggio arriva subito', await until(async () => /stasera suoniamo/.test(await txt(m, '.fr-m.you p')))); await m.fill('.fr-say textarea', 'Sì, https://mixmafia.vercel.app. <b>Alle 10</b>'); await m.keyboard.press('Enter');
ok('testo e basta, solo gli indirizzi diventano link', await until(() => v.$('.fr-m.you p a')) && await v.$eval('.fr-m.you p', (e) => e.textContent.includes('<b>Alle 10</b>') && e.querySelector('a').href === 'https://mixmafia.vercel.app/' && !e.querySelector('b')));
await v.click('#viewSeg [data-view=mix]'); const said = await txt(v, '#toast'); await m.fill('.fr-say textarea', 'Portati la chiavetta'); await m.keyboard.press('Enter'); ok('in Mix si accende solo il pallino', await until(() => news(v)) && await txt(v, '#toast') === said);   // può esserci ancora "Copiato" di prima: conta che non ne arrivino altri
await amici(v); ok('aprendo la chat si spegne', await until(async () => !(await news(v)) && T.mm_friends[0].read_a >= T.mm_friends[0].last_id && /chiavetta/.test(await txt(v, '.fr-m.you:last-child p'))));
off = true; await v.fill('.fr-say textarea', 'senza rete'); await v.keyboard.press('Enter'); ok('senza rete lo dice e si riprova', await until(() => v.$('.fr-re'))); off = false; await v.click('.fr-re'); ok('poi parte, una volta sola', await until(() => T.mm_friend_msgs.filter((x) => x.body.text === 'senza rete').length === 1) && await until(async () => /senza rete/.test(await txt(m, '.fr-m.you:last-child p'))));
await v.hover('.fr-m.me:last-child'); await v.click('.fr-m.me:last-child .fr-un'); await v.click('.fr-m.me:last-child .fr-un'); ok('un messaggio si toglie per tutti e due', await until(() => !T.mm_friend_msgs.some((x) => x.body.text === 'senza rete')) && await until(async () => !/senza rete/.test(await txt(m, '.fr-msgs'))));

// ---------- trascinare un brano sulla foto ----------
await put(v, [['Notte - Lungomare.wav', 440], ['Vega - Prima traccia.wav', 330]]); await v.click('#viewSeg [data-view=browse]'); await v.waitForSelector('#libBody tr.trk'); await until(() => v.evaluate(() => __dj.lib.tracks.every((t) => t.a)), 40000);
// trovato e misurato nello stesso istante: a fine analisi la libreria rifà le righe, e quella appena trovata può non esserci più
const mid = async (p, s) => (await p.waitForFunction((s) => { const e = document.querySelector(s), r = e && e.getBoundingClientRect(); return r && r.width && r.height ? [r.x + r.width / 2, r.y + r.height / 2] : null; }, s)).jsonValue();
const drag = async (p, s) => { const [x, y] = await mid(p, s); await p.mouse.move(x - 60, y); await p.mouse.down(); await p.mouse.move(x, y + 14, { steps: 4 }); await p.mouse.move(x + 30, y + 40, { steps: 4 }); };
await drag(v, '#libBody tr.trk td:nth-child(2)'); ok('trascinando salgono le foto', await until(() => v.$('.fr-dock .fr-to'))); await sleep(600); const at = await mid(v, '.fr-dock .fr-av'); await v.mouse.move(...at, { steps: 8 }); ok('la faccia si allarga', await until(() => v.$('.fr-dock .hot'))); await shot(v, '05-trascina'); await v.mouse.up();
ok('lasciato sulla faccia: è partito, e resto in Libreria', await until(() => T.mm_friend_msgs.some((x) => x.kind === 'track')) && await v.evaluate(() => document.body.classList.contains('browse') && !document.body.classList.contains('friends')) && await until(async () => !await v.$('.fr-dock')));
ok('sul server c\'è la scheda, non la canzone', JSON.stringify(T.mm_friend_msgs.find((x) => x.kind === 'track')).length < 20000 && asked.every((x) => x.length < 40000));
await until(() => m.$('.fr-tk')); await shot(m, '06-brano-arrivato'); ok('chi lo riceve vede titolo e tasto per prenderlo', !!await m.$('.fr-tk .fr-get')); const title = await txt(m, '.fr-tt b');
await m.click('.fr-get'); ok('arriva da PC a PC, in libreria', await until(() => m.evaluate(() => __dj.lib.tracks.length === 1), 25000), await m.evaluate(() => [...__dj.Files.jobs.values()].map((j) => [j.st, j.n, j.why])));
ok('identico', await (async () => { const h = (p, t) => p.evaluate(async (t) => { const f = __dj.lib.tracks.find((x) => x.title === t || x.name.includes(t)).file; return [f.name, f.lastModified, [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].join()].join(); }, t); return await h(v, title) === await h(m, title); })());
// la freccia in giù: solo sui brani ricevuti, nella chat, nel menu del tasto destro e sulla riga della libreria
const got = await v.evaluate(async (t) => { const f = __dj.lib.tracks.find((x) => x.title === t || x.name.includes(t)).file; return [f.name, [...new Uint8Array(await crypto.subtle.digest('SHA-256', await f.arrayBuffer()))].map((x) => x.toString(16).padStart(2, '0')).join('')].join(); }, title);
const save = async (go) => { const [d] = await Promise.all([m.waitForEvent('download'), go()]); return [d.suggestedFilename(), createHash('sha256').update(fs.readFileSync(await d.path())).digest('hex')].join() === got; };
await m.waitForSelector('.fr-tk [data-f=down]'); await sleep(400); await shot(m, '20-scarica-chat'); ok('scarica sul PC dalla chat: stesso file, col suo nome', await save(() => m.click('.fr-tk [data-f=down]')));
await m.click('.fr-tk[data-id]', { button: 'right' }); await m.waitForSelector('.fr-menu [data-save]'); await sleep(400); await shot(m, '21-scarica-menu'); ok('e dal tasto destro', await save(() => m.click('.fr-menu [data-save]')) && !await m.$('.fr-menu'));
await m.click('#viewSeg [data-view=browse]'); await m.hover('#libBody tr.trk'); await sleep(400); await shot(m, '22-scarica-libreria'); ok('e dalla libreria', await save(() => m.click('#libBody tr.trk [data-act=DL]'))); ok('i brani miei non ce l\'hanno', !await v.$('[data-act=DL]'));
ok('riaprendo si ricorda che è ricevuto', await m.evaluate(() => new Promise((res) => { const q = indexedDB.open('deckmind'); q.onsuccess = () => { const r = q.result.transaction('files').objectStore('files').getAll(); r.onsuccess = () => { q.result.close(); res(r.result.length === 1 && r.result[0].got === 4821); }; }; })));
ok('uno ricevuto prima si riconosce dalla chat', await m.evaluate(async () => { const t = __dj.lib.tracks[0], r = await __dj.Friends.api('chat', { no: 4821 }); t.got = 0; __dj.Files.mark(4821, r.data.msgs); return t.got === 4821; }));
await amici(m); await m.waitForSelector('.fr-ld'); await m.click('.fr-ld'); ok('e si carica sul deck A con un clic', await until(() => m.evaluate(() => !!__dj.decks.A.track)));
await m.evaluate((n) => { const C = __dj.Friends; C.tell(n, 'want', { id: 1, room: 'mmt-aaaaaaaaaaaaaaaaaaaaaaaa' }); }, 4821); await sleep(500); ok('si può chiedere solo un brano mandato davvero', await v.evaluate(() => __dj.Files.out.size === 0));

// ---------- tasto destro, tanti amici ----------
for (let i = 0; i < 14; i++) { const id = '00000000-0000-4000-9000-0000000000' + (10 + i); T.mm_profiles.push({ id, dj_name: ['Giada', 'Tommi', 'Nox', 'Rebecca Sanna', 'Dario', 'Kappa', 'Sole', 'Bruno', 'Ines', 'Zeta', 'Frah', 'Pietro', 'Nina', 'Ugo'][i], friend_no: 5000 + i, inbox: 'x' + i, avatar: pic(4 + i), avatar_h: 'z' + i }); T.mm_friends.push({ id: 'p' + i, a: ID(1), b: id, state: 'ok', hid: false, room: 'st' + i, read_a: 0, read_b: 0, last_id: 0, last: null, created_at: new Date().toISOString(), updated_at: new Date(Date.now() - (i + 1) * 36e5).toISOString() }); }
await F(v, (f) => f.sync()); await v.click('#libBody tr.trk td:nth-child(2)', { button: 'right' }); ok('tasto destro: subito tutti gli amici con la foto, senza scrivere', await until(async () => (await v.$$('.fr-menu .fr-to .mm-av')).length === 15) && !await v.$('.fr-menu input') && !await v.$('.fr-menu [data-save]')); await shot(v, '07-manda-a');
await v.click('.fr-menu .fr-to:nth-child(4)'); ok('un clic e parte', await until(() => T.mm_friend_msgs.filter((x) => x.kind === 'track').length === 2) && T.mm_friend_msgs.at(-1).pair !== T.mm_friends[0].id);
await drag(v, '#libBody tr.trk:nth-child(2) td:nth-child(2)'); await until(() => v.$('.fr-dock .more')); await sleep(600); ok('trascinando: 5 foto e un cerchio con gli altri', (await v.$$('.fr-dock [data-no]')).length === 5 && await txt(v, '.fr-dock .more .fr-av') === '+10', await txt(v, '.fr-dock .more')); await shot(v, '08-trascina-tanti');
await v.mouse.move(...await mid(v, '.fr-dock .more .fr-av'), { steps: 6 }); ok('fermandosi lì si aprono tutti', await until(async () => (await v.$$('.fr-all [data-no]')).length === 15)); await sleep(500); const far = await mid(v, '.fr-all [data-no]:nth-child(9) .fr-av'); await v.mouse.move(...far, { steps: 8 }); await shot(v, '09-trascina-tutti'); await v.mouse.up(); ok('e si lascia su uno qualunque', await until(() => T.mm_friend_msgs.filter((x) => x.kind === 'track').length === 3));
await until(async () => !await v.$('.fr-dock')); await v.evaluate(() => { const d = document.querySelector('#deckA .disc'), t = new DataTransfer(); d.dispatchEvent(new DragEvent('dragstart', { bubbles: true, dataTransfer: t })); }); await sleep(200); ok('dal vinile no', !await v.$('.fr-dock'));

// ---------- dalla chat, e quando l'altro non c'è ----------
await amici(v); await v.click('.fr-r[data-no="1377"]'); await v.click('[data-f=pick]'); await until(() => v.$('.fr-found button')); await v.fill('.fr-pick input', 'prima vega'); ok('dalla chat si cerca nella propria libreria', (await v.$$('.fr-found button')).length === 1); await shot(v, '10-scegli-brano');
await v.evaluate(() => { const c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = 600; for (let i = 0; i < 600; i += 6) { g.fillStyle = `hsl(${i / 2 + 200} 80% ${30 + i % 40}%)`; g.fillRect(0, i, 600, 6); } __dj.lib.tracks.find((t) => t.title === 'Prima traccia')._coverP = Promise.resolve(c.toDataURL('image/png')); });
await v.click('.fr-found button'); await until(async () => (await m.$$('.fr-tk')).length === 2); ok('la copertina viaggia con la scheda', /^url\("data:image\/jpeg/.test(await m.$eval('.fr-m:last-child .cov', (e) => e.style.backgroundImage))); await v.evaluate(() => scrollTo(0, 0)); await shot(v, '11-chat'); await v.close(); ok('chi esce risulta non online', await until(async () => !await m.$('.fr-r .live')) && await m.$eval('.fr-prof [data-f=play]', (x) => x.disabled));
await m.click('.fr-tk .fr-get'); ok('brano di chi non c\'è: resta in attesa', await until(async () => /appena Vega è online/.test(await txt(m, '.fr-tk.wait .fr-sa')))); await shot(m, '12-in-attesa');
const v2 = await (async () => { const p = await pc(1); await put(p, [['Vega - Prima traccia.wav', 330]]); return p; })(); await until(() => v2.evaluate(() => __dj.lib.tracks.length === 1));
ok('appena torna, il brano parte da solo', await until(() => m.evaluate(() => __dj.lib.tracks.length === 2), 15000), await txt(m, '.fr-sa'));

// ---------- Automix by… ----------
await amici(v2); await until(() => v2.$('.fr-r[data-no="1377"]')); await v2.click('.fr-r[data-no="1377"]'); await v2.click('.fr-say [data-f=style]'); await sleep(400); ok('senza voti non c\'è ancora uno stile da mandare', !T.mm_friend_msgs.some((x) => x.kind === 'style')); await v2.evaluate(() => { for (let i = 0; i < 12; i++) __dj.Votes.cast(`a${i}|1|9`, `b${i}|1|9`, { style: ['echo', 'roll', 'bassswap'][i % 3], L: 32, diff: 0.02, g: 'trap' }, i % 5 ? 1 : -1); });
await amici(v2); await v2.click('.fr-say [data-f=style]'); ok('l\'Automix di chi suona arriva in chat e nel suo profilo', await until(async () => /Automix Soul\s*by Vega/.test(await txt(m, '.fr-m.style'))) && await until(async () => /Automix Soul\s*by Vega/.test(await txt(m, '.fr-stys')))); await shot(m, '19-automix-by'); await m.click('.fr-m.style .sty-go'); ok('e si accende da lì', await until(() => m.evaluate(() => !!__dj.Styles.cur))); await m.evaluate(() => { const x = document.querySelector('.fr-m.style .sty-go'); if (x) x.click(); });

// ---------- suona insieme ----------
await until(() => v2.$('.fr-r[data-no="1377"] .live')); await v2.click('.fr-prof [data-f=play]'); ok('l\'invito compare all\'altro', await until(() => m.$('#frCall'))); await shot(m, '13-invito'); await m.click('#frCall [data-c=no]');
ok('rifiutato: si torna come prima', await until(async () => await txt(v2, '.fr-prof [data-f=play]') === 'Suona insieme' && await v2.evaluate(() => !__dj.B2B.active))); await v2.click('.fr-prof [data-f=play]'); await until(() => m.$('#frCall')); await m.click('#frCall [data-c=ok]');
ok('accettato: back to back aperto senza codice, tutti e due in Mix', await until(() => v2.evaluate(() => __dj.B2B.linked && !document.body.classList.contains('browse'))) && await until(() => m.evaluate(() => __dj.B2B.linked && !document.body.classList.contains('friends')))); ok('già amici: niente "aggiungi"', !await v2.$('[data-frask]'));
await v2.evaluate(() => __dj.B2B.stop()); await m.evaluate(() => __dj.B2B.stop());

// ---------- amicizia dal back to back ----------
const l = await pc(3); await until(() => F(l, (f) => !!f.handle)); await l.evaluate(() => __dj.B2B.start('host', 'JAM2026')); await sleep(400); await m.evaluate(() => __dj.B2B.start('guest', 'JAM2026')); await until(() => l.evaluate(() => __dj.B2B.linked));
ok('in back to back: accanto al nome del socio c\'è l\'amicizia', await until(() => l.$('#jamWho [data-frask]'))); await shot(l, '14-back-to-back'); await l.click('#jamWho [data-frask]'); ok('l\'altro la accetta da lì', await until(() => m.$('#jamWho [data-frask][title*=Accetta]'))); await m.click('#jamWho [data-frask]');
ok('amici, e il tasto sparisce', await until(() => F(l, (f) => f.list.length === 1)) && await until(async () => !await l.$('#jamWho [data-frask]') && !await m.$('#jamWho [data-frask]'))); await m.evaluate(() => __dj.B2B.stop()); await l.evaluate(() => __dj.B2B.stop());

// ---------- impostazioni, togliere, telefono ----------
await l.click('#settingsBtn'); await l.click('.st-nav button[data-sec=account]'); ok('il nome utente è anche nel profilo', await txt(l, '.fr-hand') === 'Lia#9042'); await shot(l, '15-profilo'); await l.click('.st-close');
await amici(l); await l.click('.fr-out'); await sleep(100); ok('togliere un amico chiede conferma', await F(l, (f) => f.list.length === 1)); await l.click('.fr-out'); ok('tolto, da tutte e due le parti', await until(() => F(l, (f) => !f.list.length)) && await until(() => F(m, (f) => f.list.length === 1)));
const t = await pc(1, { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3 }); await t.evaluate(() => { const s = document.querySelector('.ph-start'); if (s) s.remove(); __dj.Phone.go('friends'); }); await until(async () => (await t.$$('.fr-r')).length === 15); await shot(t, '16-telefono'); await t.tap('.fr-r[data-no="1377"]'); ok('sul telefono: elenco e chat', await until(async () => (await t.$$('.fr-m')).length > 3)); await shot(t, '17-telefono-chat');
await t.evaluate(() => { __dj.Phone.go('mix', true); __dj.Phone.open(true); }); await shot(t, '18-telefono-menu');
down.add('mm_friends'); await F(m, (f) => f.sync()); ok('database giù: l\'elenco resta', await F(m, (f) => f.list.length === 1)); down.clear();
ok('nessun errore JS', !errs.length, errs); await b.close(); srv.close(); rt.kill(); console.log(fails ? fails + ' FAIL' : 'tutto a posto'); process.exit(fails ? 1 : 0);
