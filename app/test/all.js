// Le prove che fermano la versione Windows: node test/all.js  (prima: node build.js). Qui stanno solo quelle stabili e con esito chiaro (codice di uscita).
// Servono numpy, puppeteer-core e playwright con il suo Chromium; CHROME=percorso di Chrome. Tre alla volta, quelle in SOLO da sole; chi fallisce si riprova una volta da solo.
// Per aggiungerne una: scriverla in T. Le lunghe prima, così il totale resta corto.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const T = ['fill.js', 'pairs.js', 'keylock_dsp.js', 'formati.js', 'start_paused.js', 'jam_usb.js', 'tempo_home.js', 'pl2.js', 'path.js', 'doubles.js', 'regress.js', 'difetti.js', 'richieste.js', 'abbina.js', 'pl.js', 'reopen.js', 'phones.js', 'sort.js', 'schermi.js', 'midi_core.js', 'prime2.js', 'backup.js', 'motion.js', 'battute.js', 'phone.js', 'serata.js', 'played.js', 'track_a_unit.mjs', 'usb_due.js', 'tree.js', 'genre.js', 'loops.js', 'share.js', 'collega.js', 'ordine.js', 'minuti.js'];
// Misurano millesimi di secondo tra due audio dal vivo: vogliono il PC scarico, quindi vanno in fondo e una alla volta
const SOLO = ['cambio_volo.js', 'jam_phone.js', 'jam_comandi.js', 'jam.js', 'jam_ordine.js', 'jam_fine.js', 'jam_fase.js', 'orario.js'];
const SIM = path.join(require('os').tmpdir(), 'mm-prove'), WITH_SIM = new Set(['cambio_volo.js', 'pairs.js', 'fill.js', 'start_paused.js', 'tempo_home.js', 'path.js', 'doubles.js', 'regress.js', 'difetti.js', 'reopen.js', 'backup.js', 'phones.js', 'motion.js', 'battute.js', 'prime2.js', 'phone.js', 'jam_phone.js', 'jam_comandi.js', 'played.js', 'loops.js', 'share.js', 'jam.js', 'jam_ordine.js', 'jam_fase.js', 'jam_fine.js', 'ordine.js', 'orario.js', 'minuti.js']);
const py = (...a) => { const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', a, { cwd: __dirname, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status !== 0) { console.error('Brani di prova non creati (serve numpy)'); process.exit(1); } };
if (![0, 1, 2, 3, 4, 5, 6, 7].every(i => fs.existsSync(path.join(__dirname, `t${i}.wav`)))) for (const g of ['gen.py', 'gen2.py']) py(g);
if (!fs.existsSync(path.join(SIM, 'truth.json'))) { fs.mkdirSync(SIM, { recursive: true }); py('gen_set.py', SIM, '7'); }
const GEN = path.join(require('os').tmpdir(), 'mm-generi'); if (!fs.existsSync(path.join(GEN, 'truth.json'))) { fs.mkdirSync(GEN, { recursive: true }); py('gen_set.py', GEN, '400'); }
const run = (f) => new Promise(ok => { const t = Date.now(), c = spawn(process.execPath, [path.join(__dirname, f), ...(f === 'genre.js' ? [GEN] : WITH_SIM.has(f) ? [SIM] : [])], { cwd: f === 'abbina.js' ? path.join(__dirname, '..') : __dirname }); let out = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d); const k = setTimeout(() => { out += '\nTEMPO SCADUTO'; c.kill(); }, 180000); c.on('close', code => { clearTimeout(k); ok({ f, ok: code === 0, out, s: ((Date.now() - t) / 1000).toFixed(0) }); }); });
(async () => {
  const bad = [], work = async (q) => { while (q.length) { const r = await run(q.shift()); console.log(r.ok ? 'ok     ' : 'NO     ', r.f, r.s + 's'); if (!r.ok) { console.log(r.out.slice(-1500)); bad.push(r.f); } } }; const q = [...T]; await Promise.all([work(q), work(q), work(q)]); await work([...SOLO]);
  let left = 0; for (const f of bad) { const r = await run(f); console.log(r.ok ? 'ok (al secondo tentativo)' : 'FALLITO', f); if (!r.ok) { console.log(r.out.slice(-3000)); left++; } }
  console.log(left ? left + ' test falliti' : 'Tutti i test passano'); process.exit(left ? 1 : 0);
})();
