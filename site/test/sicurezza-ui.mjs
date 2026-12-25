// Interfaccia: dati ostili nel telecomando e nelle richieste, pagina QR senza rete o senza memoria, finestra di pagamento, pannello admin.
// uso: bash site/vercel-build.sh && node site/test/sicurezza-ui.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { chromium, porta } from './browser.mjs';
const { protect } = createRequire(import.meta.url)('../../app/csp.js');
const OUT = fileURLToPath(new URL('../../out', import.meta.url)), T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' };
const st = { rq: 'ok', fail: false, calls: [], lic: {}, player: 200 }; let B = 'http://x';
const EVIL = '"><img src=x onerror="window.__xss=1">';
const srv = http.createServer(async (q, r) => {
  let b = ''; for await (const c of q) b += c; const u = new URL(q.url, B), j = b ? JSON.parse(b) : {};
  const send = (o, s = 200) => { r.writeHead(s, { 'content-type': 'application/json' }); r.end(JSON.stringify(o)); };
  if (/^\/player\/?$/.test(u.pathname)) { r.writeHead(st.player, { 'content-type': 'text/html' }); return r.end('<title>' + (st.player === 200 ? 'player' : 'errore') + '</title>'); }
  if (u.pathname === '/requests') return st.rq === 'giù' ? send({ error: 'Errore del server' }, 500) : send({ title: EVIL, paused: false, mine: [{ id: EVIL, title: EVIL, artist: EVIL, votes: EVIL, status: EVIL }], open: [{ id: EVIL, title: EVIL, artist: EVIL, votes: EVIL, status: 'new' }] });
  if (u.pathname.startsWith('/api/')) {
    const n = u.pathname.slice(5); st.calls.push([n, j]);
    if (n === 'config') return send({ downloadWin: 'javascript:alert(1)' });
    if (n === 'admin') return st.fail && j.action !== 'list' ? send({ error: 'Errore del server' }, 500) : send({ users: [{ id: 'u', email: 'a@b.it', plan: 'free', status: 'none', devices: 0, confirmed: true, invite: true, inviteUntil: 1, inviteDays: EVIL }], codes: [{ id: 'c1', hint: 'AAAA', created_at: '2026-12-01' }] });
    if (n === 'setup-intent') return setTimeout(() => send({ clientSecret: 's', publishableKey: 'pk' }), 300);
    if (n === 'subscription') return send({ plan: { plan: 'free', status: 'none' }, card: null, invoices: [{ date: 1, amount: 1200, currency: 'eur', status: 'paid', pdf: 'javascript:alert(1)' }] });
    if (n === 'start-trial') return send({ error: 'Conferma prima la tua email' }, 403);
    if (n === 'activate') return send({ error: 'Pagamento non riuscito' }, 402);
    if (n === 'device') return setTimeout(() => send({ error: 'Errore del server' }, 500), 300);
    return send({ plan: 'free', status: 'none', trialUsed: true, name: 'DJ', avatar: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', ...st.lic });
  }
  let f = path.join(OUT, u.pathname.startsWith('/r/') ? 'r.html' : u.pathname); if (!path.extname(f)) f += '.html';
  if (!fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let d = fs.readFileSync(f);
  if (f.endsWith('mm.js')) d = String(d).replace(/import .*supabase\.js[^']*';/, `const createClient=()=>({auth:{getSession:async()=>({data:{session:{access_token:'t',user:{id:'u',email:'a@b.it',app_metadata:{},user_metadata:{}}}}}),onAuthStateChange(){}}});`).replace(/https:\/\/tvq[^']*\/api/, B + '/api').replace(/https:\/\/tvq[^']*/, B);
  if (f.endsWith('r.html')) d = protect(String(d).replace(/https:\/\/tvq[^']*\/requests/, B + '/requests'), 'site');   // script cambiato dalla prova: impronte rifatte
  if (f.endsWith('link.js')) d = 'window.MMLink={rid:()=>"r",join:(o)=>{window.__net=o;return{send(){},wake(){}}}};';   // il collegamento lo fa la prova
  r.writeHead(200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(d);
});
B = await porta(srv);
const br = await chromium.launch(); let bad = 0; const errs = []; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', m, c ? '' : x ?? ''); }, W = (ms) => new Promise((r) => setTimeout(r, ms));
const page = async (o = {}) => { const c = await br.newContext({ viewport: { width: 390, height: 844 }, ...o }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', (e) => errs.push(e.message)); return p; };
const clean = (p) => p.evaluate(() => !window.__xss && !document.querySelector('img[onerror]'));

// telecomando
let p = await page(); await p.goto(B + '/t#' + 'a'.repeat(20)); await W(200);
await p.evaluate((E) => {
  const n = window.__net, t = { id: E, title: E, artist: E, bpm: E, key: E, kc: 'red;background:url(' + E + ')' };
  n.onPeers([{ role: 'host', id: 'h' }]); n.onLink('direct'); n.onMsg('hello', { art: true, sw: [[E, E]], colors: {} });
  const deck = (id, x) => ({ id, t: x, air: id === 'A', play: true, pos: 1, dur: 100, rate: 1, bpm: E });
  n.onMsg('state', { decks: [deck('A', t), deck('B', { ...t, bpm: null })], am: { on: true, full: true, pace: 'auto', tr: { o: 'A', i: 'B', style: E } }, q: [t, { ...t, id: 5 }], master: 1 });
  n.onMsg('art', { id: E, big: false, img: '' });
}, EVIL); await W(600);
ok(await p.isVisible('#now') && await clean(p), 'telecomando: dati ostili mostrati come testo, senza errori');
await p.evaluate(() => window.__net.onMsg('state', { decks: [{ id: 'A' }, { id: 'B' }], am: { on: false }, q: [], master: 1 })); await p.click('#qAdd');
ok(await p.evaluate(() => document.activeElement.id === 'shX'), 'telecomando: aprendo il foglio il fuoco entra nel foglio');
await p.evaluate((E) => window.__net.onMsg('found', { q: '', list: [{ id: E, title: E, fit: E, bpm: E, kc: E, key: '8A' }] }), EVIL); await W(200);
ok(await p.locator('#res .ri').count() === 1 && await clean(p), 'telecomando: risultati ostili');

// richieste del pubblico
p = await page(); await p.goto(B + '/r/ABC123'); await p.waitForSelector('#main:not(.hidden)'); await W(200);
ok(await clean(p) && (await p.textContent('.vote')).trim().endsWith('0'), 'richieste: dati ostili mostrati come testo');
p = await page(); st.rq = 'giù'; await p.goto(B + '/r/ABC123'); await p.waitForSelector('#oops:not(.hidden)'); ok(await p.isHidden('#main'), 'richieste: server giù, si vede un errore con Riprova');
st.rq = 'ok'; await p.click('#again'); ok(await p.waitForSelector('#main:not(.hidden)').then(() => true, () => false) && await p.isHidden('#oops'), 'richieste: Riprova riapre la pagina');
p = await page(); await p.addInitScript(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('vietata'); } })); await p.goto(B + '/r/ABC123'); ok(await p.waitForSelector('#main:not(.hidden)').then(() => true, () => false), 'richieste: funziona anche con la memoria vietata');
p = await page(); await p.goto(B + '/r/ABC123'); await p.waitForSelector('.vote'); await p.focus('.vote'); await p.evaluate(() => load()); ok(await p.evaluate(() => document.activeElement.className === 'vote'), 'richieste: aggiornandosi non toglie il fuoco dal voto');
await p.route('**/requests', (r) => r.abort()); const NET = 'Non riesco a collegarmi. Controlla la connessione e riprova.';
await p.click('.vote'); await W(200); ok(await p.textContent('#m') === NET && await p.isEnabled('.vote'), 'richieste: voto senza rete, lo dice in italiano e si può riprovare', await p.textContent('#m'));
await p.fill('#title', 'Gasolina'); await p.click('#send'); await W(200); ok(await p.textContent('#m') === NET && await p.inputValue('#title') === 'Gasolina' && await p.isEnabled('#send'), 'richieste: invio senza rete, il titolo resta scritto', await p.textContent('#m'));
p = await page(); await p.goto(B + '/collega?code=AB12-CD34'); await p.route('**/api/**', (r) => r.abort()); await p.click('#ok'); await W(200); ok(await p.textContent('#m') === NET, 'account: senza rete lo dice in italiano', await p.textContent('#m'));

// regole sugli script: ogni pagina le ha, uno script infilato non parte e i dati non escono verso altri indirizzi
const all = [...fs.readdirSync(OUT).filter((x) => x.endsWith('.html')), 'player/index.html'];
ok(all.every((f) => /<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy"/i.test(fs.readFileSync(path.join(OUT, f), 'utf8'))), 'regole sugli script in tutte le pagine');
for (const f of ['/t', '/r/ABC123', '/account', '/player/index.html']) {
  p = await page(); await p.goto(B + f); await W(200);
  const got = await p.evaluate(async () => {
    window.__xss = 0; const d = document.createElement('div'); d.innerHTML = '<img src=x onerror="window.__xss=1"><a href="javascript:window.__xss=2">x</a>'; document.body.append(d); d.querySelector('a').click();
    const s = document.createElement('script'); s.textContent = 'window.__xss=3'; document.body.append(s);
    const e = document.createElement('script'); e.src = 'https://evil.invalid/x.js'; const why = new Promise((r) => document.addEventListener('securitypolicyviolation', (v) => /evil/.test(v.blockedURI) && r(v.effectiveDirective))); document.body.append(e);
    const net = new Promise((r) => document.addEventListener('securitypolicyviolation', (v) => v.effectiveDirective === 'connect-src' && r('connect-src'))); fetch('https://evil.invalid/ruba').catch(() => {});
    const late = new Promise((r) => setTimeout(r, 1500, 'niente')); const out = [await Promise.race([why, late]), await Promise.race([net, late])]; await new Promise((r) => setTimeout(r, 200)); return [window.__xss, ...out];
  });
  ok(got[0] === 0 && got[1] === 'script-src-elem' && got[2] === 'connect-src', f + ': script infilati e invii verso altri siti bloccati', got);
}

// account
p = await page({ viewport: { width: 1280, height: 900 } }); await p.route(/js\.stripe\.com/, (r) => r.fulfill({ contentType: 'text/javascript', body: 'window.Stripe=()=>({elements:()=>({create:()=>({on:(e,f)=>setTimeout(f,50),mount(){window.__mounted=(window.__mounted||0)+1}})})})' }));
await p.goto(B + '/account'); await p.waitForSelector('#openWeb'); await W(500);
ok(await p.locator('#djGrid button').count() === 0, 'account: gli avatar non si creano finché non servono');
ok(!(await p.getAttribute('#dlWin', 'href'))?.startsWith('javascript'), 'account: link per Windows non https ignorato');
await p.click('#openWeb'); ok(await p.isDisabled('#openWeb'), 'Apri MixMafia: un clic solo'); await W(600); ok(await p.isEnabled('#openWeb'), 'e dopo un errore si può riprovare');
await p.click('#homePlanBtn'); await p.waitForSelector('.inv'); ok(await p.locator('.inv a').count() === 0, 'ricevuta con indirizzo non https: niente link');
await p.click('#billBtn'); await p.waitForSelector('.pay-ov'); await p.keyboard.press('Escape'); await W(700);
ok(!(await p.evaluate(() => window.__mounted)) && await p.locator('.pay-ov').count() === 0, 'pagamento: chiuso mentre carica, non si monta niente');
ok(await p.evaluate(() => document.activeElement.id === 'billBtn' && !document.querySelector('.wrap').inert), 'pagamento: il fuoco torna al pulsante');
await p.click('#billBtn'); await p.waitForSelector('[data-ok]:not(:disabled)'); const seen = new Set(); for (let i = 0; i < 9; i++) { await p.keyboard.press('Tab'); seen.add(await p.evaluate(() => !!document.activeElement.closest('.pay'))); }
await p.keyboard.press('Shift+Tab'); seen.add(await p.evaluate(() => !!document.activeElement.closest('.pay')));
ok(seen.size === 1 && seen.has(true), 'pagamento: Tab resta nella finestra'); await p.click('.pay .btn[data-x]'); ok(await p.locator('.pay-ov').count() === 0, 'pagamento: Annulla chiude');

st.lic = { trialUsed: false }; await p.goto(B + '/account'); await W(500);
ok(await p.locator('#homePlanBtn').isVisible() && /Conferma prima/.test(await p.textContent('#meMsg')), 'account: se la prova non parte, il piano si vede lo stesso con il motivo');
st.lic = {}; await p.goto(B + '/account?mode=card&setup_intent=seti_1&redirect_status=succeeded'); await W(500);
ok(st.calls.some((c) => c[0] === 'activate' && c[1].mode === 'card') && /non riuscito/.test(await p.textContent('#meMsg')) && !/setup_intent/.test(p.url()), 'ritorno dalla banca: resta un cambio carta, e un errore non blocca la pagina');

// service worker
p = await page(); await p.goto(B + '/privacy'); await p.evaluate(() => navigator.serviceWorker.register('/sw.js').then(() => navigator.serviceWorker.ready)); await W(300);
await p.goto(B + '/player'); await W(200); st.player = 503; await p.goto(B + '/player/'); ok(await p.title() === 'player', 'player: server in errore, si apre la copia salvata', await p.title()); st.player = 200;

// admin
p = await page({ viewport: { width: 1280, height: 900 } }); await p.goto(B + '/admin'); await p.waitForSelector('#panel:not(.hidden)'); ok(await clean(p), 'admin: dati ostili mostrati come testo');
await p.click('#tCodes'); await p.dblclick('[data-rev]'); await W(200); ok(!st.calls.some((c) => c[1].action === 'revoke-code'), 'admin: il doppio clic non annulla un buono');
await W(500); await p.click('[data-rev]'); await W(200); ok(st.calls.some((c) => c[1].action === 'revoke-code'), 'admin: il secondo clic voluto sì');
await p.click('#tUsers'); st.fail = true; const was = await p.inputValue('select[data-u]'); await p.selectOption('select[data-u]', 'forever'); await W(300); ok(await p.inputValue('select[data-u]') === was && await p.isEnabled('select[data-u]'), 'admin: se non si salva, il menu torna alla scelta vera');
ok(!errs.length, 'nessun errore nelle pagine', errs.join(' | '));
await br.close(); srv.close(); console.log(bad ? bad + ' problemi' : 'tutto a posto'); process.exit(bad ? 1 : 0);
