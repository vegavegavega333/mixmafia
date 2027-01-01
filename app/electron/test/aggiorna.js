// Aggiornamento vero su Windows: installa la versione 0.0.1, la apre, preme Aggiorna, guarda la barra, preme Riavvia e controlla che si riapra la 0.0.2
// con i dati di prima. Le due versioni arrivano da un server su questo computer: non tocca i Release e non pubblica niente.
// uso: node test/aggiorna.js prepara <1|2>   (prima di electron-builder: mette versione e indirizzo di prova in package.json)
//      node test/aggiorna.js <cartella v1> <cartella v2>   (serve playwright-core)
const fs = require('fs'), path = require('path'), PORT = 9355, FEED = 9356, NAME = 'MixMafia Anteprima', W = (ms) => new Promise((r) => setTimeout(r, ms));
if (process.argv[2] === 'prepara') {
  const f = path.join(__dirname, '..', 'package.json'), p = JSON.parse(fs.readFileSync(f, 'utf8'));
  if (p.name !== 'mixmafia-anteprima') throw new Error('prima test/anteprima.js: la prova non deve toccare MixMafia vera');
  p.version = '0.0.' + process.argv[3]; p.build.publish = [{ provider: 'generic', url: `http://127.0.0.1:${FEED}`, useMultipleRangeRequest: false }];
  fs.writeFileSync(f, JSON.stringify(p, null, 2) + '\n'); return;
}
const { chromium } = require('playwright-core'), { spawn, spawnSync } = require('child_process'), http = require('http');
const [v1, v2] = process.argv.slice(2, 4).map((d) => path.resolve(d)), dir = path.join(process.env.LOCALAPPDATA, 'Programs', 'mixmafia-anteprima'), exe = path.join(dir, NAME + '.exe');
let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'OK  ' : 'FAIL', m, c || x == null ? '' : JSON.stringify(x)); };
// server degli aggiornamenti: a pezzi e un po' lento, come una rete vera; "giù" = rete caduta
let down = false; const asked = [];
const srv = http.createServer(async (q, r) => {
  const n = decodeURIComponent(q.url.split('?')[0].slice(1)), f = [v2, v1].map((d) => path.join(d, path.basename(n))).find((x) => fs.existsSync(x)); asked.push(n + ' ' + (q.headers.range || ''));
  if (!f) { r.writeHead(404); return r.end(); } if (down && /\.exe$/.test(n)) return q.socket.destroy();
  const size = fs.statSync(f).size, m = /bytes=(\d+)-(\d*)/.exec(q.headers.range || ''), a = m ? +m[1] : 0, z = m && m[2] ? +m[2] : size - 1;
  r.writeHead(m ? 206 : 200, { 'content-length': z - a + 1, 'accept-ranges': 'bytes', ...(m ? { 'content-range': `bytes ${a}-${z}/${size}` } : {}) });
  for await (const c of fs.createReadStream(f, { start: a, end: z, highWaterMark: 1 << 20 })) { if (!r.write(c)) await new Promise((k) => { r.once('drain', k); r.once('close', k); }); await W(60); if (r.destroyed) return; }
  r.end();
});
const page = async (port) => { let b; for (let i = 0; i < 80 && !b; i++) { await W(500); b = await chromium.connectOverCDP('http://127.0.0.1:' + port).catch(() => null); } if (!b) throw new Error('l\'app non si apre'); let p; for (let i = 0; i < 60 && !p; i++) { p = b.contexts()[0].pages().find((q) => q.url().startsWith('file:')); if (!p) await W(250); } await p.waitForFunction(() => window.__dj && __dj.AppUpdate && __dj.AppUpdate.cur, null, { timeout: 30000 }); return p; };
const open = (port) => spawn(exe, ['--remote-debugging-port=' + port], { detached: true, stdio: 'ignore' }).unref();
const alive = () => spawnSync('tasklist', ['/fi', `imagename eq ${NAME}.exe`, '/fo', 'csv', '/nh'], { encoding: 'utf8' }).stdout.includes(NAME);
const kill = () => spawnSync('taskkill', ['/f', '/t', '/im', NAME + '.exe']);
(async () => {
  await new Promise((k) => srv.listen(FEED, '127.0.0.1', k));
  spawnSync(path.join(v1, 'MixMafia-Anteprima-Setup.exe'), ['/S'], { timeout: 180000 }); ok(fs.existsSync(exe), 'versione 0.0.1 installata');
  // senza la copia dell'installer precedente si scarica tutto: il caso più lungo
  for (const d of fs.readdirSync(process.env.LOCALAPPDATA).filter((x) => /^mixmafia-anteprima.*-updater$/i.test(x))) { console.log('     cartella', d, fs.readdirSync(path.join(process.env.LOCALAPPDATA, d)).join()); fs.rmSync(path.join(process.env.LOCALAPPDATA, d), { recursive: true, force: true }); }
  open(PORT); let p = await page(PORT); ok(await p.evaluate(() => __dj.AppUpdate.cur) === '0.0.1', 'aperta la 0.0.1');
  await p.evaluate(() => localStorage.setItem('mmProva', 'ci sono'));
  await p.waitForSelector('.up-box .up-go', { timeout: 30000 }); ok(/0\.0\.2/.test(await p.textContent('.up-box')), 'all\'apertura dice che c\'è la 0.0.2'); if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, 'nuova.png') });
  ok(!asked.some((x) => /\.exe /.test(x)), 'non scarica niente prima del clic', asked);
  down = true; await p.click('.up-go'); await p.waitForFunction(() => __dj.AppUpdate.s.state === 'error', null, { timeout: 90000 }); ok(true, 'rete caduta: lo dice e si può riprovare'); down = false;
  const t0 = Date.now(), seen = new Set(); await p.click('.up-go');
  for (;;) { const s = await p.evaluate(() => ({ ...__dj.AppUpdate.s })); if (s.state === 'down') { seen.add(Math.floor(s.percent || 0)); if (process.env.SHOT && s.percent > 20 && !seen.shot) { seen.shot = 1; await p.screenshot({ path: path.join(process.env.SHOT, 'scarica.png') }); } } else if (s.state !== 'new') { ok(s.state === 'ready', 'scaricata', s); console.log('     scaricati', Math.round((s.total || 0) / 1048576), 'MB su', Math.round((s.size || 0) / 1048576)); break; } if (Date.now() - t0 > 240000) throw new Error('non finisce di scaricare'); await W(150); }
  ok(seen.size >= 3, 'la barra avanza', [...seen]);
  // con la musica che suona non si riavvia
  await p.evaluate(() => { __dj.decks.A.playing = true; }); await p.click('.up-go'); await W(2500); ok(alive() && await p.evaluate(() => __dj.AppUpdate.s.state) === 'ready', 'con la musica in onda resta aperta'); await p.evaluate(() => { __dj.decks.A.playing = false; });
  const t1 = Date.now(); await p.click('.up-go'); let off = 0, on = 0;
  while (Date.now() - t1 < 180000 && !on) { await W(250); const a = alive(); if (!off && !a) off = Date.now(); if (off && a) on = Date.now(); }
  ok(off && on, 'si chiude e si riapre da sola'); console.log(`     chiusa dopo ${((off - t1) / 1000).toFixed(1)} s, riaperta dopo altri ${((on - off) / 1000).toFixed(1)} s`);
  await W(6000); ok(alive(), 'resta aperta'); kill(); await W(2000);
  open(PORT + 5); p = await page(PORT + 5); ok(await p.evaluate(() => __dj.AppUpdate.cur) === '0.0.2', 'adesso è la 0.0.2'); ok(await p.evaluate(() => localStorage.getItem('mmProva')) === 'ci sono', 'i dati di prima ci sono ancora');
  await W(3000); ok(await p.evaluate(() => __dj.AppUpdate.s.state) === 'none', 'niente altro da aggiornare');
  kill(); console.log(bad ? bad + ' problemi' : 'aggiornamento: tutto a posto'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e, asked.slice(-10)); kill(); process.exit(1); });
