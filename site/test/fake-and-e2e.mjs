// Prova end-to-end del lato app: server finto con le stesse risposte delle API vere (firma reale) + Chrome headless.
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, porta } from './browser.mjs';
import { newKeys } from './license.mjs';
// uso: node app/build.js --api=https://prova.invalid/api --site=https://prova.invalid && node site/test/fake-and-e2e.mjs [app/dist/index.html]
// Le chiavi sono di prova, create sul momento: chiave pubblica e indirizzo del server si cambiano in una copia dell'app.
const keys = await newKeys(), signLicense = keys.sign;
const built = path.resolve(process.argv[2] || new URL('../../app/dist/index.html', import.meta.url).pathname.replace(/^\/(?=[A-Za-z]:)/, ''));

const st = { approved: false, plan: 'pro', trial: true, revoked: false };
const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type', 'content-type': 'application/json' };
const srv = http.createServer(async (req, res) => {
  let b = ''; for await (const c of req) b += c;
  const j = b ? JSON.parse(b) : {};
  const send = (o, s = 200) => { res.writeHead(s, cors); res.end(JSON.stringify(o)); };
  if (req.method === 'OPTIONS') { res.writeHead(204, cors); return res.end(); }
  if (req.url === '/api/device' && j.action === 'start') return send({ user_code: 'TEST-CODE', device_code: 'dc', verify_url: BASE + '/collega?code=TEST-CODE', interval: 1, expires_in: 60 });
  if (req.url === '/api/device' && j.action === 'poll') return send(st.approved ? { device_token: 'mmd_x' } : { pending: true });
  if (req.url === '/api/license') {
    if (req.headers.authorization !== 'Bearer mmd_x' || st.revoked) return send({ error: 'no' }, 401);
    const now = Math.floor(Date.now() / 1000);
    return send({ plan: st.plan, license: await signLicense({ v: 1, sub: 'u1', plan: st.plan, status: st.trial ? 'trialing' : 'paused', trial: st.trial, until: now + 30 * 86400, iat: now, exp: now + 7 * 86400 }) });
  }
  res.writeHead(200, { 'content-type': 'text/html' }); res.end('<p>collega</p>');
});
const { protect } = createRequire(import.meta.url)('../../app/csp.js');
const BASE = await porta(srv), PORT = +new URL(BASE).port;
const html = fs.readFileSync(built, 'utf8'), lic = html.replace(/const API = "[^"]*";/, () => `const API = "${BASE}/api";`).replace(/const PUB = \{[\s\S]*?\};/, () => `const PUB = ${JSON.stringify(keys.jwk)};`);
if (lic === html || !lic.includes(keys.jwk.x)) { console.error('Serve l\'app compilata con --api (vedi sopra)'); process.exit(2); }
const appFile = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mmlic-')), 'index.html'); fs.writeFileSync(appFile, protect(lic, 'app', [BASE]));   // script cambiato dalla prova: impronte rifatte, regole vere
const listen = () => new Promise((r) => srv.listen(PORT, '127.0.0.1', r)), stop = () => { srv.closeAllConnections(); return new Promise((r) => srv.close(r)); };

const b = await chromium.launch({ args: ['--no-sandbox', '--allow-file-access-from-files'] });
const ctx = await b.newContext(); const p = await ctx.newPage();
const errs = []; p.on('pageerror', (e) => errs.push(e.message));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const state = () => p.evaluate(() => ({ btn: document.querySelector('#mmPlan')?.textContent, tier: window.MixMafiaLicense?.state.tier }));
let fails = 0;
const ok = (name, cond, extra) => { if (!cond) fails++; console.log((cond ? 'PASS ' : 'FAIL ') + name, extra ? JSON.stringify(extra) : ''); };

await p.goto(pathToFileURL(appFile).href); await sleep(1500);
let s = await state(); ok('avvio senza account = Free + Accedi', s.tier === 'free' && s.btn === 'Accedi', s);
await p.click('#mmPlan'); await sleep(800);
const code = await p.evaluate(() => [...document.querySelectorAll('div')].find((d) => d.textContent === 'TEST-CODE')?.textContent);
ok('mostra il codice da confermare', code === 'TEST-CODE');
st.approved = true; await sleep(2500);
s = await state(); ok('dopo conferma = Pro in prova', s.tier === 'pro' && /prova 30 gg/.test(s.btn), s);
st.plan = 'free'; st.trial = false;
await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state();
ok('prova finita senza carta = Free', s.tier === 'free' && s.btn === 'Free · Passa a Pro', s);
st.plan = 'pro'; st.trial = false;
await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state(); ok('abbonato = Pro', s.tier === 'pro' && s.btn === 'Pro', s);
// licenza manomessa: plan cambiato a mano senza firma valida
await p.evaluate(() => { const [b, sig] = localStorage.mm_license.split('.'); const o = JSON.parse(atob(b.replace(/-/g, '+').replace(/_/g, '/'))); o.plan = 'pro'; o.exp += 9e6; localStorage.mm_license = btoa(JSON.stringify(o)).replace(/=+$/, '') + '.' + sig; });
await stop(); // offline: deve valere solo la licenza salvata
await p.reload(); await sleep(1500); s = await state(); ok('licenza manomessa offline = Free', s.tier === 'free', s);
// offline con licenza valida: resta Pro
await listen(); await p.evaluate(() => window.MixMafiaLicense.refresh()); await stop(); await p.reload(); await sleep(1500);
s = await state(); ok('offline con licenza valida = Pro', s.tier === 'pro', s);
// funzione Pro bloccata in Free
await listen(); st.plan = 'free'; await p.evaluate(() => window.MixMafiaLicense.refresh());
st.revoked = true; await p.evaluate(() => window.MixMafiaLicense.refresh()); s = await state();
ok('dispositivo scollegato = torna Accedi', s.tier === 'free' && s.btn === 'Accedi', s);
ok('nessun errore JS', errs.length === 0, errs);
await b.close(); srv.close(); process.exit(fails ? 1 : 0);
