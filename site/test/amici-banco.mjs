// Banco di prova degli Amici: funzioni "api" e "friends" vere, database e Realtime finti, app vere. Lo usano amici-e2e.mjs e reti-e2e.mjs.
import { createRequire, registerHooks } from 'node:module';
import { spawn } from 'node:child_process';
import http from 'node:http';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { chromium, porta } from './browser.mjs';
import { newKeys } from './license.mjs';
import { fakeDb } from './fake-db.mjs';

// RETI=1 (reti-e2e.mjs): i server stanno su 203.0.113.1 e ogni app gira nella rete della sua casa
const HOST = process.env.RETI ? '203.0.113.1' : '127.0.0.1';
export const ID = (n) => '00000000-0000-4000-8000-00000000000' + n; export const { db, T, down } = fakeDb(); const keys = await newKeys(), RT = 21000 + (process.pid % 9000);
T.mm_settings.push(...Object.entries({ license_private_key: keys.pem, stripe_mode: 'test', stripe_price_id: 'p', stripe_portal_config: 'b', stripe_webhook_id: 'w' }).map(([key, value]) => ({ key, value })));
const sha = async (s) => Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s))).toString('hex');
const { MMAvatars } = await (async () => { const g = {}; new Function('window', fs.readFileSync(new URL('../../app/src/avatars.js', import.meta.url), 'utf8') + ';window.MMAvatars=MMAvatars')(g); return g; })(); export const pic = (i) => MMAvatars.list[i % MMAvatars.list.length].src;
const seed = async (n, name, no) => { T.mm_profiles.push({ id: ID(n), dj_name: name, friend_no: no, inbox: 'inbox' + n, avatar: pic(n), avatar_h: 'h' + n, comp_active: true }); T.mm_devices.push({ user_id: ID(n), token_hash: await sha('mmd_' + n), name: 'x', kind: 'desktop' }); };
export const SHOT = process.argv[3];
await seed(1, 'Vega', 4821); await seed(2, 'Marco Ferri', 1377); await seed(3, 'Lia', 9042);
db.auth = { getUser: async () => ({ data: null, error: {} }), admin: { getUserById: async (id) => ({ data: { user: { id, email: 'x@test.it' } } }) } };
globalThis.__finti = { Stripe: class { static createFetchHttpClient() {} static createSubtleCryptoProvider() {} }, createClient: () => db };
registerHooks({
  resolve: (s, c, n) => (s.startsWith('npm:') ? { url: 'finto:' + s, shortCircuit: true } : n(s, c)),
  load: (u, c, n) => (u.startsWith('finto:') ? { format: 'module', shortCircuit: true, source: /stripe/.test(u) ? 'export default globalThis.__finti.Stripe' : 'export const createClient = globalThis.__finti.createClient' } : n(u, c)),
});
let serve; globalThis.Deno = { env: { get: (k) => ({ SUPABASE_URL: 'https://db.test', SUPABASE_SERVICE_ROLE_KEY: 'k', STRIPE_SECRET_KEY: 'sk_test_x' })[k] }, serve: (f) => { serve = f; } };
await import('../supabase/functions/api/index.ts'); const api = serve; await import('../supabase/functions/friends/index.ts'); const friends = serve;
const net = globalThis.fetch; globalThis.fetch = (u, o) => (String(u).startsWith('https://db.test/realtime/') ? net(`http://${HOST}:${RT}/broadcast`, { method: 'POST', body: o.body }) : net(u, o));   // gli avvisi veri del server arrivano al Realtime finto

export const rt = spawn(process.execPath, [new URL('../../app/test/fake_rt.mjs', import.meta.url).pathname, String(RT)], { stdio: ['ignore', 'pipe', 'inherit'], env: { ...process.env, HOST } }); await new Promise((r) => rt.stdout.once('data', r)); process.on('exit', () => rt.kill());
let html; export const asked = [], S = { off: false, fails: 0, ip: {} };   // ip: da quale indirizzo si vede arrivare ogni account (numero -> IP)
export const srv = http.createServer(async (q, r) => {
  const u = q.url.split('?')[0]; if (u.endsWith('.js')) { r.writeHead(404); return r.end(); } if (!/^\/(api\/|friends)/.test(u)) { r.writeHead(200, { 'content-type': 'text/html; charset=utf-8' }); return r.end(html); }
  if (S.off) return q.destroy(); const c = []; for await (const x of q) c.push(x); const body = Buffer.concat(c); if (u === '/friends') asked.push(body.toString());
  const a = await (u === '/friends' ? friends : api)(new Request('https://db.test/functions/v1' + q.url, { method: q.method, headers: { ...q.headers, ...(S.ip[(q.headers.authorization || '').split('_')[1]] ? { 'cf-connecting-ip': S.ip[q.headers.authorization.split('_')[1]] } : {}) }, ...(q.method === 'POST' ? { body } : {}) })); r.writeHead(a.status, Object.fromEntries(a.headers)); r.end(Buffer.from(await a.arrayBuffer()));
});
const { protect } = createRequire(import.meta.url)('../../app/csp.js'), BASE = await porta(srv, HOST), src = fs.readFileSync(path.resolve(process.argv[2] || new URL('../../app/dist/index.html', import.meta.url).pathname), 'utf8');
const app = src.replace(/const API = "[^"]*";/, () => `const API = "${BASE}/api";`).replace(/const PUB = \{[\s\S]*?\};/, () => `const PUB = ${JSON.stringify(keys.jwk)};`);
if (!app.includes(keys.jwk.x)) { console.error('Serve l\'app compilata con --api (vedi sopra)'); process.exit(2); } html = protect(app, 'app', [BASE, `ws://${HOST}:${RT}`]);

export const errs = [], ok = (n, c, x) => { if (!c) S.fails++; console.log((c ? 'PASS ' : 'FAIL ') + n, c || x === undefined ? '' : JSON.stringify(x)); }, sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const until = async (f, ms = 9000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (await f()) return true; await sleep(60); } return false; };
const open = (o = {}) => chromium.launch({ ...o, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', ...(o.args || ['--disable-features=WebRtcHideLocalIpsWithMdns'])] });
export const b = process.env.RETI ? null : await open();
export const casa = (k) => open({ executablePath: new URL('reti-casa.sh', import.meta.url).pathname, env: { ...process.env, CASA: k }, args: ['--no-proxy-server', '--unsafely-treat-insecure-origin-as-secure=' + BASE] });
export const pc = async (n, o = {}, B = b) => {
  const c = await B.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: SHOT ? 2 : 1, permissions: ['clipboard-read', 'clipboard-write'], ...o }), p = await c.newPage(); p.on('pageerror', (e) => errs.push(n + ': ' + e.message)); p.on('dialog', (d) => d.accept());
  // gli STUN veri qui non ci sono: al loro posto quello finto di reti.py
  if (process.env.RETI) await p.addInitScript(() => { const R = RTCPeerConnection; window.RTCPeerConnection = function (c) { return new R({ ...c, iceServers: c.iceServers.map((x) => ({ ...x, urls: x.urls.replace(/^stun:[^:]+/, 'stun:203.0.113.1') })) }); }; window.RTCPeerConnection.prototype = R.prototype; });
  await p.addInitScript(([t, rt]) => { if (t && !localStorage.mm_device) localStorage.mm_device = t; localStorage.mm_rt = rt; }, [n && 'mmd_' + n, `ws://${HOST}:${RT}/socket`]); await p.goto(BASE + '/' + (o.hasTouch ? '?telefono' : '')); await p.waitForFunction(() => window.__dj && __dj.Friends); return p;
};
export const shot = (p, n) => SHOT && sleep(700).then(() => p.screenshot({ path: `${SHOT}/${n}.png` })), F = (p, f, a) => p.evaluate(`(${f})(__dj.Friends, ${JSON.stringify(a ?? null)})`), txt = (p, s) => p.$eval(s, (e) => e.textContent).catch(() => '');
export const amici = (p) => p.click('#viewSeg [data-view=friends]'), news = (p) => p.$eval('#viewSeg [data-view=friends]', (e) => e.classList.contains('news'));
// un brano vero: 10 secondi stereo, 1,7 MB
export const wav = (hz) => { const n = 441000, x = Buffer.alloc(44 + n * 4); x.write('RIFF', 0); x.writeUInt32LE(36 + n * 4, 4); x.write('WAVEfmt ', 8); x.writeUInt32LE(16, 16); x.writeUInt16LE(1, 20); x.writeUInt16LE(2, 22); x.writeUInt32LE(44100, 24); x.writeUInt32LE(176400, 28); x.writeUInt16LE(4, 32); x.writeUInt16LE(16, 34); x.write('data', 36); x.writeUInt32LE(n * 4, 40); for (let i = 0; i < n; i++) { const k = i % 22050, v = Math.round(14000 * Math.exp(-k / 2500) * Math.sin(k * 0.008) + 3000 * Math.sin(i * hz * 0.000142)); x.writeInt16LE(v, 44 + i * 4); x.writeInt16LE(v, 46 + i * 4); } return x; };
export const put = (p, list) => p.setInputFiles('#fileInput', list.map(([name, hz]) => ({ name, mimeType: 'audio/wav', buffer: wav(hz) })));
