// Quanto pesa l'app nei momenti normali di una serata, una volta finiti i calcoli sui brani: ferma, in riproduzione, finestra nascosta; e memoria
// dopo tanti caricamenti. Da lanciare da solo.  uso: node test/light.js [index.html] [secondi] [cartella wav]   (PROF=1: funzioni più usate)
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), cp = require('child_process');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), SEC = +process.argv[3] || 6, DIR = process.argv[4] || '/tmp/sim';
(async () => {
  const srv = await chromium.launchServer({ args: ['--autoplay-policy=no-user-gesture-required'] }), HZ = +cp.execSync('getconf CLK_TCK'), root = srv.process().pid;
  const b = await chromium.connect(srv.wsEndpoint()), cx = await b.newContext({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 }), p = await cx.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  // secondi di processore e memoria privata di tutti i processi del browser, divisi per tipo
  const snap = () => { const kids = {}, o = {}; let mem = 0; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8'), f = s.slice(s.lastIndexOf(')') + 2).split(' '); (kids[f[1]] = kids[f[1]] || []).push(d); } catch (e) { }
    const walk = (id) => { try { const ty = (fs.readFileSync(`/proc/${id}/cmdline`, 'utf8').match(/--type=([\w-]+)/) || [])[1] || 'browser'; if (ty === 'renderer') mem += +(fs.readFileSync(`/proc/${id}/status`, 'utf8').match(/RssAnon:\s+(\d+)/) || [0, 0])[1] / 1024;
      for (const t of fs.readdirSync(`/proc/${id}/task`)) { const s = fs.readFileSync(`/proc/${id}/task/${t}/stat`, 'utf8'), n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')), f = s.slice(s.lastIndexOf(')') + 2).split(' '), k = ty === 'renderer' ? (/audio/i.test(n) ? 'audio' : /Worker/.test(n) && !/Pool/i.test(n) ? 'worker' : t === id ? 'pagina' : 'altro') : ty === 'gpu-process' ? 'grafica' : 'browser'; o[k] = (o[k] || 0) + (+f[11] + +f[12]) / HZ; } } catch (e) { } (kids[id] || []).forEach(walk); };
    walk(String(root)); return { o, mem: Math.round(mem) }; };
  const c = await cx.newCDPSession(p); await c.send('Performance.enable'); const met = async () => Object.fromEntries((await c.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  const meas = async (name) => {
    if (process.env.PROF) { await c.send('Profiler.enable'); await c.send('Profiler.start'); }
    const a = snap(), m0 = await met(), t0 = Date.now(); await p.waitForTimeout(SEC * 1000); const z = snap(), m1 = await met(), dt = (Date.now() - t0) / 1000, r = {}; let tot = 0; for (const k in z.o) { const v = (z.o[k] - (a.o[k] || 0)) / dt * 100; tot += v; if (v > 0.4) r[k] = +v.toFixed(1); }
    console.log(name.padEnd(24), `${tot.toFixed(0)}% di un core`, JSON.stringify(r), `layout/s ${((m1.LayoutCount - m0.LayoutCount) / dt).toFixed(0)} stile/s ${((m1.RecalcStyleCount - m0.RecalcStyleCount) / dt).toFixed(0)} · memoria ${z.mem} MB`);
    if (process.env.PROF) { const { profile: P } = await c.send('Profiler.stop'), own = {}, M = new Map(P.nodes.map(n => [n.id, n])); P.samples.forEach((s, i) => { const n = M.get(s).callFrame, k = n.functionName + ':' + (n.lineNumber + 1); own[k] = (own[k] || 0) + P.timeDeltas[i] / 1000; }); console.log('   ', Object.entries(own).filter(x => !/^\((idle|root)/.test(x[0])).sort((x, y) => y[1] - x[1]).slice(0, 24).map(x => x[0] + ' ' + (x[1] / dt / 10).toFixed(2) + '%').join(', ')); }
    return tot;
  };
  await p.goto('file://' + F); await p.waitForFunction(() => window.__dj); await p.waitForTimeout(1500); await meas('appena aperta');
  const files = fs.readdirSync(DIR).filter(f => /\.(wav|mp3)$/.test(f)).sort().map(f => path.join(DIR, f)); await p.setInputFiles('#fileInput', files); await p.waitForFunction(n => __dj.lib.tracks.length === n && __dj.lib.tracks.every(t => t.a), files.length, { timeout: 120000 });
  const quiet = () => p.waitForFunction(() => __dj.Stems.ready(__dj.decks.A) && __dj.Stems.ready(__dj.decks.B), null, { timeout: 90000 }).then(() => p.waitForTimeout(2500));
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); await __dj.decks.B.load(__dj.lib.tracks[1]); }); await quiet(); { const v = await meas('due brani, fermi'); if (v > 12) errs.push('app ferma troppo pesante: ' + v.toFixed(0) + '%'); }
  await p.evaluate(() => __dj.decks.A.play()); await p.waitForTimeout(800); await meas('un brano suona');
  await p.evaluate(() => __dj.decks.B.play()); await p.waitForTimeout(800); await meas('due brani suonano');
  // mentre suona: un solo strato a tutto schermo (ognuno in più si rifonde a ogni fotogramma) e misuratori che si spostano senza ridipingere il mixer
  { let L = []; c.on('LayerTree.layerTreeDidChange', e => { if (e.layers) L = e.layers; }); await c.send('DOM.enable'); await c.send('DOM.getDocument', { depth: 0 }); await c.send('LayerTree.enable'); await p.waitForTimeout(1000); await c.send('LayerTree.disable'); const full = L.filter(l => l.drawsContent && l.width >= 1536 && l.height >= 730).length, names = []; for (const l of L) try { const { node } = await c.send('DOM.describeNode', { backendNodeId: l.backendNodeId }); names.push((node.attributes || [])[(node.attributes || []).indexOf('id') + 1]); } catch (e) { }
    const vu = ['vuA', 'pkA', 'vuB', 'pkB'].every(x => names.includes(x)); console.log('strati a tutto schermo', full, '· misuratori su strati loro', vu); if (full > 1 || !vu) errs.push('ridisegno di troppo mentre suona'); }
  await p.evaluate(() => { __dj.decks.A.stop(); __dj.decks.B.stop(); }); await p.waitForTimeout(2500); await meas('di nuovo fermi');
  // memoria: tutti i brani uno dopo l'altro, due giri
  for (let g = 1; g <= 2; g++) { for (let i = 0; i < files.length; i++) { await p.evaluate(async i => { const d = i % 2 ? __dj.decks.B : __dj.decks.A; await d.load(__dj.lib.tracks[i], { force: true }); await new Promise(r => setTimeout(r, 750)); await __dj.Stems.prepare(d); }, i); } await p.waitForTimeout(1500); await c.send('HeapProfiler.collectGarbage'); await p.waitForTimeout(1500); console.log(`memoria dopo ${g * files.length} caricamenti: ${snap().mem} MB`); }
  // schermo a riposo: circa 10 disegni al secondo, e al primo gesto si torna a pieno ritmo
  const fps = () => p.evaluate(() => new Promise(r => { let n = 0; const L = __dj.Levels, f = L.tick; L.tick = function () { n++; return f.call(this); }; setTimeout(() => { L.tick = f; r(n); }, 1000); }));
  await p.evaluate(() => { __dj.decks.A.stop(); __dj.decks.B.stop(); }); await p.waitForTimeout(4000); const lo = await fps(); await p.mouse.move(300, 300); await p.mouse.move(320, 300); const hi = await fps(); await p.waitForTimeout(3500); await p.evaluate(() => __dj.decks.A.play()); await p.waitForTimeout(150); const pl = await fps();
  console.log('disegni al secondo: ferma', lo, '· dopo un gesto', hi, '· quando parte la musica', pl); if (lo > 15 || hi < 40 || pl < 40) errs.push('ritmo di disegno sbagliato');
  if (errs.length) console.log('errori', errs.slice(0, 3)); await b.close(); await srv.close(); process.exit(errs.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
