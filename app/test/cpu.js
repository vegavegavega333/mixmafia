// Consumo di CPU con due deck che suonano (è quello che scalda il PC). Senza scheda video vera il disegno lo fa la CPU,
// quindi il processo "gpu" vale come stima del lavoro della scheda grafica. Da lanciare da solo, senza altri test insieme.
// uso: node cpu.js [index.html] [mix|browse] [secondi]
const { chromium } = require('playwright'); const path = require('path'), fs = require('fs'), cp = require('child_process');
const F = path.resolve(process.argv[2] || path.join(__dirname, '../dist/index.html')), VIEW = process.argv[3] || 'mix', SEC = +process.argv[4] || 8;
(async () => {
  const srv = await chromium.launchServer({ args: ['--autoplay-policy=no-user-gesture-required'] }), b = await chromium.connect(srv.wsEndpoint());
  const p = await b.newPage({ viewport: { width: 1536, height: 730 }, deviceScaleFactor: 1.25 });
  await p.goto('file://' + F); if (process.env.CSS) await p.addStyleTag({ content: process.env.CSS }); await p.setInputFiles('#fileInput', ['/tmp/sim/house1.wav', '/tmp/sim/house2.wav']);
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), null, { timeout: 60000 });
  await p.evaluate(async () => { const { A, B } = __dj.decks; await A.load(__dj.lib.tracks[0]); await B.load(__dj.lib.tracks[1]); });
  const cdp = await p.context().newCDPSession(p); await cdp.send('Performance.enable');
  const root = srv.process().pid, HZ = +cp.execSync('getconf CLK_TCK');
  const snap = async () => { const o = {}, kids = {}; for (const d of fs.readdirSync('/proc')) if (/^\d+$/.test(d)) try { const s = fs.readFileSync(`/proc/${d}/stat`, 'utf8').split(') ')[1].split(' '); (kids[s[1]] = kids[s[1]] || []).push(d); } catch (e) {}
    const walk = id => { let c = ''; try { c = fs.readFileSync(`/proc/${id}/cmdline`, 'utf8'); } catch (e) {} const ty = (c.match(/--type=([\w-]+)/) || [])[1] || 'browser';
      try { for (const t of fs.readdirSync(`/proc/${id}/task`)) { const s = fs.readFileSync(`/proc/${id}/task/${t}/stat`, 'utf8'), n = s.slice(s.indexOf('(') + 1, s.lastIndexOf(')')), f = s.slice(s.lastIndexOf(')') + 2).split(' '); const k = ty === 'renderer' ? 'renderer:' + (/audio|worklet/i.test(n) ? 'audio' : t === String(id) ? 'main' : 'altro') : ty; o[k] = (o[k] || 0) + (+f[11] + +f[12]) / HZ; } } catch (e) {}
      (kids[id] || []).forEach(walk); }; walk(String(root));
    const m = Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(x => [x.name, x.value])); return { o, m, t: Date.now() }; };
  const run = async (lbl) => { await p.waitForTimeout(1500); const a = await snap(), fr = await p.evaluate(s => new Promise(r => { let n = 0, t0 = performance.now(); const f = () => { n++; performance.now() - t0 < s * 1000 ? requestAnimationFrame(f) : r(n / s); }; f(); }), SEC); const c = await snap(), dt = (c.t - a.t) / 1000, r = {}; let tot = 0;
    for (const k in c.o) { const v = (c.o[k] - (a.o[k] || 0)) / dt * 100; tot += v; if (v > 0.5) r[k] = +v.toFixed(1); }
    console.log(lbl.padEnd(8), 'CPU % di un core:', tot.toFixed(0), JSON.stringify(r), 'fps', fr.toFixed(0), 'layout/s', ((c.m.LayoutCount - a.m.LayoutCount) / dt).toFixed(0), 'stile/s', ((c.m.RecalcStyleCount - a.m.RecalcStyleCount) / dt).toFixed(0)); };
  if (VIEW === 'browse') await p.click('#viewSeg [data-view=browse]');
  await run('fermo'); await p.evaluate(() => { __dj.decks.A.play(); __dj.decks.B.play(); }); await run('suona');
  if (process.env.PROF) { await cdp.send('Profiler.enable'); await cdp.send('Profiler.start'); await p.waitForTimeout(4000); const { profile } = await cdp.send('Profiler.stop'), by = new Map(profile.nodes.map(n => [n.id, n])), t = {}; profile.samples.forEach((id, i) => { const c = by.get(id).callFrame, k = c.functionName + ':' + c.lineNumber; t[k] = (t[k] || 0) + profile.timeDeltas[i] / 4e4; }); console.log(Object.entries(t).sort((a, b) => b[1] - a[1]).slice(0, 12).map(([k, v]) => k + ' ' + v.toFixed(1) + '%').join('\n')); }
  await b.close(); await srv.close();
})().catch(e => { console.error(e); process.exit(1); });
