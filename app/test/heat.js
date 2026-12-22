// Quanto lavora il PC in un set con tanti switch di fila: Automix acceso, "Mixa ora" appena il brano nuovo è entrato.
// Divide i secondi di CPU per tipo di lavoro. Da lanciare da solo.  uso: node heat.js [index.html] [secondi] [cartella wav] [giri]
// giri = 2: ricarica la pagina e rifà lo stesso set, per vedere cosa resta salvato dalla prima volta
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), cp = require('child_process'), os = require('os');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), SEC = +process.argv[3] || 60, DIR = process.argv[4] || '/tmp/sim', RUNS = +process.argv[5] || 1;
(async () => {
  const srv = await chromium.launchServer({ args: ['--autoplay-policy=no-user-gesture-required'] }), HZ = +cp.execSync('getconf CLK_TCK'), root = srv.process().pid;
  const b = await chromium.connect(srv.wsEndpoint()), cx = await b.newContext({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 });
  const snap = () => { const kids = {}, o = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' '); (kids[f[1]] = kids[f[1]] || []).push(d); } catch (e) {}
    const walk = id => { try { const ty = (fs.readFileSync(`/proc/${id}/cmdline`, 'utf8').match(/--type=([\w-]+)/) || [])[1] || 'browser';
      for (const t of fs.readdirSync(`/proc/${id}/task`)) { const s = fs.readFileSync(`/proc/${id}/task/${t}/stat`, 'utf8'), n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')), f = s.slice(s.lastIndexOf(')') + 2).split(' ');
        const k = ty === 'renderer' ? (/audio/i.test(n) ? 'audio' : /Worker/.test(n) && !/Pool/i.test(n) ? 'worker' : t === id ? 'pagina' : 'altro') : ty === 'gpu-process' ? 'grafica' : 'browser'; o[k] = (o[k] || 0) + (+f[11] + +f[12]) / HZ; } } catch (e) {} (kids[id] || []).forEach(walk); };
    walk(String(root)); return o; };
  for (let g = 1; g <= RUNS; g++) {
    const p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /warn|error/.test(m.type()) && errs.push(m.text().slice(0, 160)));
    await p.addInitScript(() => { window.__jobs = {}; const pm = Worker.prototype.postMessage; Worker.prototype.postMessage = function (m, t) { const op = m && (m.op || 'analisi'); if (op !== 'net') __jobs[op] = (__jobs[op] || 0) + 1; return pm.call(this, m, t); }; });
    await p.goto('file://' + F); const files = fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).map(f => path.join(DIR, f));
    if (g === 1) await p.setInputFiles('#fileInput', files);
    await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 120000 });
    await p.evaluate(async () => { document.querySelector('#amSwitch').value = 'eqblend'; const am = __dj.Automix, T = __dj.lib.tracks.slice().sort((a, b) => a.name < b.name ? -1 : 1); am.addMany(T.slice(1)); await __dj.decks.A.load(T[0], { force: true }); await am.start(); });
    await p.waitForTimeout(1000); const a = snap(), t0 = Date.now(); let n = 0, was = false;
    while (Date.now() - t0 < SEC * 1000) { const s = await p.evaluate(() => { const am = __dj.Automix, r = { tr: !!am.trans }; if (am.on && !am.trans && am.lead && am.lead.other.buffer && am.plan && am.plan.mode !== 'now') am.mixNow(); return r; }); if (was && !s.tr) n++; was = s.tr; await p.waitForTimeout(1000); }
    const c = snap(), dt = (Date.now() - t0) / 1000, r = {}; let tot = 0; for (const k in c) { const v = c[k] - (a[k] || 0); tot += v; r[k] = +(v / dt * 100).toFixed(1); }
    console.log(`giro ${g}: ${(tot / dt * 100).toFixed(0)}% di un core`, JSON.stringify(r), `switch ${n}`, 'lavori', JSON.stringify(await p.evaluate(() => __jobs)), errs.length ? errs.slice(0, 4) : '');
    await p.close();
  }
  await b.close(); await srv.close();
})().catch(e => { console.error(e); process.exit(1); });
