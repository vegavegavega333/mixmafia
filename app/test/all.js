// Le prove che fermano la versione Windows: node test/all.js  (prima: node build.js). Qui stanno solo quelle stabili e con esito chiaro (codice di uscita).
// Servono numpy, puppeteer-core e playwright con il suo Chromium; CHROME=percorso di Chrome. Tre alla volta, quelle in SOLO da sole; chi fallisce si riprova una volta da solo.
// node test/all.js insieme | solo: metà dell'elenco. Con una parte (solo 2/5) ne fa una fetta: su GitHub ogni fetta ha la sua macchina (test.yml).
// Le fette insieme fanno sempre l'elenco intero: se in test.yml ne manca una, tutte si fermano con errore (coperte, qui sotto).
// Per aggiungerne una: scriverla in T. Le lunghe prima, così il totale resta corto.
const { spawn, spawnSync } = require('child_process'), fs = require('fs'), path = require('path');
const T = ['assist.js', 'fill.js', 'pairs.js', 'keylock_dsp.js', 'formati.js', 'jam_usb.js', 'tempo_home.js', 'pl2.js', 'path.js', 'doubles.js', 'regress.js', 'difetti.js', 'richieste.js', 'abbina.js', 'pl.js', 'reopen.js', 'phones.js', 'sort.js', 'schermi.js', 'midi_core.js', 'prime2.js', 'backup.js', 'motion.js', 'battute.js', 'griglia.js', 'phone.js', 'serata.js', 'played.js', 'track_a_unit.mjs', 'usb_due.js', 'generi.js', 'unita.mjs', 'tree.js', 'genre.js', 'loops.js', 'share.js', 'collega.js', 'ordine.js', 'minuti.js', 'aggiorna.js', 'kit.js', 'nota.js', 'onda.js', 'soul_live.js', 'piatto.js', 'scratch_sw.js', 'scelta.js', 'base_drop.js'];
// Misurano millesimi di secondo tra due audio dal vivo, o aspettano la Soul in 3D: vogliono il PC scarico, quindi vanno in fondo e una alla volta
const SOLO = ['mosse.js', 'grande.js', 'effectlab.js', 'djsoul.js', 'soul_onda.js', 'notte.js', 'coda.js', 'tanti.js', 'tardi.js', 'firma.js', 'learn.js', 'style.js', 'nodi.js', 'start_paused.js', 'cambio_volo.js', 'jam_phone.js', 'jam_comandi.js', 'jam.js', 'jam_ordine.js', 'jam_fine.js', 'jam_fase.js', 'orario.js'];
// secondi misurati su GitHub, servono solo a dividere le fette alla pari; chi manca vale 40
const TEMPI = { 'mosse.js': 105, 'base_drop.js': 12, 'grande.js': 23, 'effectlab.js': 120, 'djsoul.js': 60, 'coda.js': 119, 'tanti.js': 56, 'tardi.js': 92, 'firma.js': 118, 'learn.js': 79, 'style.js': 136, 'nodi.js': 15, 'start_paused.js': 59, 'cambio_volo.js': 151, 'jam_phone.js': 18, 'jam_comandi.js': 28, 'jam.js': 103, 'jam_ordine.js': 98, 'jam_fine.js': 48, 'jam_fase.js': 46, 'orario.js': 121, 'assist.js': 104, 'pairs.js': 100, 'regress.js': 76, 'loops.js': 75, 'doubles.js': 67, 'motion.js': 64, 'path.js': 61, 'minuti.js': 61, 'prime2.js': 51, 'tempo_home.js': 50, 'phone.js': 50, 'share.js': 47, 'backup.js': 47, 'pl2.js': 46, 'usb_due.js': 45, 'keylock_dsp.js': 8, 'formati.js': 9, 'richieste.js': 9, 'midi_core.js': 10, 'battute.js': 7, 'track_a_unit.mjs': 7, 'unita.mjs': 1, 'tree.js': 7, 'genre.js': 5, 'sort.js': 12, 'schermi.js': 15, 'played.js': 16, 'pl.js': 17, 'reopen.js': 17, 'onda.js': 17, 'ordine.js': 18, 'aggiorna.js': 19, 'difetti.js': 23, 'nota.js': 23, 'serata.js': 24, 'kit.js': 27 };
// la fetta "i/n": dalla prova più lunga alla più corta, ognuna alla fetta più scarica. Stesso elenco, stesse fette, su ogni macchina.
const fetta = (lista, parte) => {
  if (!parte) return [...lista];
  const [i, n] = parte.split('/').map(Number); if (!(n >= 1 && i >= 1 && i <= n)) { console.error('Fetta non valida: ' + parte); process.exit(1); }
  const peso = f => TEMPI[f] || 40, carico = Array(n).fill(0), mie = new Set();
  for (const f of [...lista].sort((a, b) => peso(b) - peso(a) || (a < b ? -1 : 1))) { const k = carico.indexOf(Math.min(...carico)); carico[k] += peso(f); if (k === i - 1) mie.add(f); }
  return lista.filter(f => mie.has(f));
};
const G = process.argv[2], PARTE = process.argv[3], ELENCHI = { insieme: T, solo: SOLO };
if (G && !ELENCHI[G]) { console.error('Gruppo sconosciuto: ' + G); process.exit(1); }
// con le fette si controlla prima che test.yml le lanci tutte: nessuna prova deve sparire in silenzio
if (PARTE) {
  const yml = fs.readFileSync(path.join(__dirname, '../../.github/workflows/test.yml'), 'utf8'), coperte = [];
  for (const [, g, p] of ((yml.match(/^ *gruppo: \[(.*)\]/m) || [])[1] || '').matchAll(/(insieme|solo) (\d+\/\d+)/g)) coperte.push(...fetta(ELENCHI[g], p));
  const tutte = [...T, ...SOLO]; if (coperte.length !== tutte.length || tutte.some(f => !coperte.includes(f))) { console.error('Le fette in test.yml non fanno l\'elenco intero, una volta sola. Mancano: ' + tutte.filter(f => !coperte.includes(f)).join(', ')); process.exit(1); }
  console.log(`${G} ${PARTE}: ${fetta(ELENCHI[G], PARTE).join(', ')}`);
}
const SIM = path.join(require('os').tmpdir(), 'mm-prove'), WITH_SIM = new Set(['soul_onda.js', 'scelta.js', 'scratch_sw.js', 'mosse.js', 'effectlab.js', 'assist.js', 'coda.js', 'tanti.js', 'tardi.js', 'firma.js', 'learn.js', 'style.js', 'cambio_volo.js', 'pairs.js', 'fill.js', 'start_paused.js', 'tempo_home.js', 'path.js', 'doubles.js', 'regress.js', 'difetti.js', 'reopen.js', 'backup.js', 'phones.js', 'motion.js', 'battute.js', 'griglia.js', 'prime2.js', 'phone.js', 'jam_phone.js', 'jam_comandi.js', 'played.js', 'loops.js', 'share.js', 'jam.js', 'jam_ordine.js', 'jam_fase.js', 'jam_fine.js', 'ordine.js', 'orario.js', 'minuti.js', 'kit.js', 'soul_live.js']);
const py = (...a) => { const r = spawnSync(process.platform === 'win32' ? 'python' : 'python3', a, { cwd: __dirname, stdio: ['ignore', 'ignore', 'inherit'] }); if (r.status !== 0) { console.error('Brani di prova non creati (serve numpy)'); process.exit(1); } };
if (![0, 1, 2, 3, 4, 5, 6, 7].every(i => fs.existsSync(path.join(__dirname, `t${i}.wav`)))) for (const g of ['gen.py', 'gen2.py']) py(g);
if (!fs.existsSync(path.join(SIM, 'truth.json'))) { fs.mkdirSync(SIM, { recursive: true }); py('gen_set.py', SIM, '7'); }
const GEN = path.join(require('os').tmpdir(), 'mm-generi'); if (!fs.existsSync(path.join(GEN, 'truth.json'))) { fs.mkdirSync(GEN, { recursive: true }); py('gen_set.py', GEN, '400'); }
const run = (f) => new Promise(ok => { const t = Date.now(), c = spawn(process.execPath, [path.join(__dirname, f), ...(f === 'genre.js' ? [GEN] : WITH_SIM.has(f) ? [SIM] : [])], { cwd: f === 'abbina.js' ? path.join(__dirname, '..') : __dirname }); let out = ''; c.stdout.on('data', d => out += d); c.stderr.on('data', d => out += d); const k = setTimeout(() => { out += '\nTEMPO SCADUTO'; c.kill(); }, 180000); c.on('close', code => { clearTimeout(k); ok({ f, ok: code === 0, out, s: ((Date.now() - t) / 1000).toFixed(0) }); }); });
(async () => {
  const bad = [], work = async (q) => { while (q.length) { const r = await run(q.shift()); console.log(r.ok ? 'ok     ' : 'NO     ', r.f, r.s + 's'); if (!r.ok) { console.log(r.out.slice(-1500)); bad.push(r.f); } } }; const q = G === 'solo' ? [] : fetta(T, PARTE); await Promise.all([work(q), work(q), work(q)]); if (G !== 'insieme') await work(fetta(SOLO, PARTE));
  let left = 0; for (const f of bad) { const r = await run(f); console.log(r.ok ? 'ok (al secondo tentativo)' : 'FALLITO', f); if (!r.ok) { console.log(r.out.slice(-3000)); left++; } }
  console.log(left ? left + ' test falliti' : 'Tutti i test passano'); process.exit(left ? 1 : 0);
})();
