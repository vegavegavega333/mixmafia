// Errori trovati nella caccia del 22/12: ognuno ha qui la sua prova, così non torna.
// uso: node build.js && node test/regress.js [cartella wav di gen_set.py] [index.html]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs');
const DIR = process.argv[2] || '/tmp/sim', HTML = path.resolve(process.argv[3] || path.join(__dirname, '../dist/index.html'));
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  // server delle richieste finto: le risposte si trattengono a comando
  await p.addInitScript(() => {
    localStorage.setItem('mm_req_api', 'https://finto.invalid/requests'); localStorage.setItem('mm_device', 'mmd_x');
    window.__rq = { n: 0, hold: null, log: [] }; const real = window.fetch;
    window.fetch = async (u, o) => {
      if (!String(u).includes('finto.invalid')) return real(u, o);
      const q = JSON.parse(o.body), J = (d) => new Response(JSON.stringify(d), { status: 200 }); __rq.log.push(q);
      if (q.action === 'open') { __rq.n++; return J({ code: 'S' + __rq.n, dj_key: 'k' + __rq.n, url: 'https://x.invalid/r/S' + __rq.n }); }
      if (q.action === 'list') { if (__rq.hold) await __rq.hold; return J({ paused: false, requests: [{ id: 'r-' + q.dj_key, title: 'house1', artist: '', votes: 1, status: 'new' }] }); }
      return J({ ok: true });
    };
  });
  await p.goto('file://' + HTML);
  const files = ['house1', 'house2', 'reg1'].map((f) => path.join(DIR, f + '.wav'));
  await p.setInputFiles('#fileInput', files);
  await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), files.length, { timeout: 120000 });

  // 1. scrivere il nome della serata non deve comandare i deck
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); });
  await p.click('[data-tab="requests"]'); await p.click('#rqTitle'); await p.keyboard.type('a festa mia'); await sleep(200);
  const typed = await p.evaluate(() => ({ v: document.querySelector('#rqTitle').value, am: __dj.Automix.on, play: __dj.decks.A.playing }));
  ok('nome della serata: i tasti scrivono e basta', typed.v === 'a festa mia' && !typed.am && !typed.play, typed);
  await p.evaluate(() => { document.activeElement.blur(); if (__dj.Automix.on) __dj.Automix.stop(); __dj.decks.A.pause(); __dj.decks.B.pause(); });

  // 2. richieste: la risposta di una serata chiusa (o di quella prima) non conta più
  await p.click('[data-rq="open"]'); await p.waitForFunction(() => __dj.Requests.state.requests.length === 1);
  await p.evaluate(() => { __rq.hold = new Promise((r) => { __rq.go = r; }); __dj.Requests.poll(); });
  await p.click('[data-rq="close"]'); await p.click('[data-rq="close"]'); await p.waitForFunction(() => !__dj.Requests.state.session); // "Termina" chiede conferma
  await p.evaluate(() => { __rq.go(); __rq.hold = null; }); await sleep(200);
  let r = await p.evaluate(() => ({ n: __dj.Requests.state.requests.length, warn: !!document.querySelector('#tab-requests .hint.warn') }));
  ok('serata chiusa: niente richieste vecchie né avvisi', r.n === 0 && !r.warn, r);
  await p.click('[data-rq="open"]'); await p.waitForFunction(() => __dj.Requests.state.requests.length === 1);

  // 3. richiesta caricata su un deck che rifiuta il brano: il pubblico non deve leggere "In scaletta"
  r = await p.evaluate(async () => { const d = __dj.decks.B, old = d.load; d.load = async () => false; __rq.log.length = 0; document.querySelector('#tab-requests [data-rq="B"]').click(); await new Promise((r) => setTimeout(r, 200)); d.load = old; return __rq.log.filter((q) => q.action === 'mark').length; });
  ok('caricamento non riuscito: la richiesta resta in attesa', r === 0, r);
  await p.evaluate(() => { for (let i = 0; i < 2; i++) document.querySelector('[data-rq="close"]').click(); }); await sleep(100);

  // 4. file illeggibile su un deck che ha già un brano: il deck torna a mostrare quello che suona davvero
  r = await p.evaluate(async () => { const d = __dj.decks.A, t = d.track, res = await d.load({ id: 9999, name: 'rotto.mp3', title: 'Rotto', artist: '', key: 'rotto', a: {}, file: new File([new Uint8Array(50)], 'rotto.mp3') }); return { res, title: d.el.querySelector('.title').textContent, want: t.title, same: d.track === t }; });
  ok('file illeggibile: resta il titolo del brano caricato', r.res === false && r.same && r.title === r.want, r);

  // 5. la copertina letta mentre la tabella si ridisegna deve comparire
  r = await p.evaluate(async () => {
    const c = document.createElement('canvas'); c.width = c.height = 40; c.getContext('2d').fillRect(0, 0, 40, 40);
    const img = new Uint8Array(await (await new Promise((r) => c.toBlob(r, 'image/jpeg'))).arrayBuffer()), n = img.length + 14, S = (s) => [...s].map((x) => x.charCodeAt(0));
    const be = (x) => [x >>> 24, (x >> 16) & 255, (x >> 8) & 255, x & 255], sync = (x) => [(x >> 21) & 127, (x >> 14) & 127, (x >> 7) & 127, x & 127];
    const f = new File([new Uint8Array([...S('ID3'), 3, 0, 0, ...sync(n + 10), ...S('APIC'), ...be(n), 0, 0, 0, ...S('image/jpeg'), 0, 3, 0, ...img])], 'x.mp3');
    const t = __dj.lib.tracks[1]; window.__f1 = window.__f1 || t.file; t.file = Object.assign(f, {}); t._coverP = null; delete t.cover;
    const w = __dj.Cover.get(t); __dj.setLibView('all'); const u = await w; await new Promise((r) => setTimeout(r, 400));
    return { u: !!u, bg: document.querySelector(`#libBody tr[data-id="${t.id}"] .cov`).style.backgroundImage.length > 0 };
  });
  ok('copertina arrivata durante un ridisegno: si vede', r.u && r.bg, r);

  // 6. voce e parti si preparano anche se l'analisi finisce dopo il caricamento
  r = await p.evaluate(async () => {
    const { decks, lib, Analyzer, Parts, Stems } = __dj, t = lib.tracks[2], seen = [], op = Parts.prepare, os = Stems.prepare;
    Parts.prepare = async (x) => { if (x.a) seen.push('parti'); return true; }; Stems.prepare = async (d) => { if (d.a) seen.push('voce'); return true; };
    t.a = null; await decks.B.load(t); await new Promise((r) => setTimeout(r, 900)); const before = seen.length;
    Analyzer.enqueue(t); while (t.status !== 'pronto') await new Promise((r) => setTimeout(r, 50)); await new Promise((r) => setTimeout(r, 900));
    Parts.prepare = op; Stems.prepare = os; return { before, seen };
  });
  ok('analisi finita dopo il caricamento: voce e parti preparate', r.before === 0 && r.seen.join() === 'parti,voce', r);

  // 7. Automix: i comandi cambiati a brano in onda valgono per il passaggio già pronto
  await p.evaluate(async () => { const { Automix: M, lib, decks } = __dj; decks.A.stop(); decks.B.stop(); await decks.A.load(lib.tracks[0]); M.add(lib.tracks[1]); await M.start(); });
  await p.waitForFunction(() => __dj.Automix.plan);
  const sec = () => p.evaluate(() => { const M = __dj.Automix, O = M.lead; return { t: O.posOfBeat(M.plan.m), m: M.plan.m, mode: M.plan.mode, where: M.plan.where, L: M.plan.L, from: O.posOfBeat(O._amFrom), pace: M.plan.pace, style: M.plan.style }; });
  const pick = (id, v) => p.evaluate(([id, v]) => { const s = document.querySelector(id); s.value = v; s.dispatchEvent(new Event('change')); }, [id, v]);
  const calls = await p.evaluate(() => { const M = __dj.Automix, o = M.makePlan; window.__mk = []; M.makePlan = function (O, I, mode, st, w) { __mk.push([mode, st || null, !!w]); return o.call(this, O, I, mode, st, w); }; return true; });
  const s0 = await sec(); await pick('#amLen', '16');
  let k = await p.evaluate(() => __mk.splice(0)); ok('durata cambiata: stessa uscita e stesso switch', k.length === 1 && k[0][0] === 'smart' && k[0][1] === s0.style, { k, style: s0.style });
  await pick('#amLen', 'auto'); await p.evaluate(() => __mk.splice(0));
  await pick('#amPoint', 'outro'); k = await p.evaluate(() => __mk.splice(0)); const s1 = await sec();
  ok('uscita cambiata: vale da subito', k.length === 1 && k[0][0] === 'outro' && s1.t > s0.t, { k, prima: s0.t, dopo: s1.t }); await pick('#amPoint', 'smart');
  await pick('#amPace', 'club'); const s2 = await sec(); ok('ritmo cambiato: vale da subito', s2.pace === 'club', s2.pace); await pick('#amPace', 'auto');

  // 8. BPM raddoppiato o dimezzato a brano in onda: il passaggio si ricalcola sulla griglia nuova
  const a0 = await sec(); await p.evaluate(() => __mk.splice(0));
  await p.evaluate(() => __dj.decks.A.el.querySelector('.d2').click()); const a1 = await sec(); k = await p.evaluate(() => __mk.splice(0));
  ok('÷2 in onda: il passaggio si ricalcola', k.length === 1 && Math.abs(a1.from - a0.from) < 1 && a1.t < a0.t * 1.6, { k, prima: a0, dopo: a1 });
  await p.evaluate(() => __dj.decks.A.el.querySelector('.x2').click()); const a2 = await sec();
  ok('tornato al BPM di prima: stesso passaggio', Math.abs(a2.from - a0.from) < 1 && Math.abs(a2.t - a0.t) < 20, { prima: a0.t, dopo: a2.t });

  // 9. "Mixa ora" sta aspettando il punto buono: scegliere l'ingresso non deve farlo partire di scatto
  await p.evaluate(() => { __dj.Automix.mixNow(); __mk.splice(0); document.querySelector('[data-ent="intro"]').click(); });
  k = await p.evaluate(() => __mk.splice(0)); ok('ingresso scelto dopo Mixa ora: aspetta ancora il punto buono', k.length === 1 && k[0][0] === 'now' && k[0][2], k);
  await p.evaluate(() => { __mk.splice(0); __dj.Automix.mixNow(); }); k = await p.evaluate(() => __mk.splice(0)); ok('secondo tocco su Mixa ora: subito', k.length === 1 && !k[0][2], k);

  // 10. drop allo stesso secondo con BPM normale, doppio e dimezzato (i bassi sono un valore per beat)
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, out = []; M.stop(); decks.A.stop(); decks.B.stop();
    for (const t of lib.tracks) { await decks.B.load(t); const d = decks.B, at = () => d.posOfBeat(M.dropOf(d.a)), a = at(), bl = d.a.beatLen; d.el.querySelector('.x2').click(); const x2 = at(); d.el.querySelector('.d2').click(); d.el.querySelector('.d2').click(); const d2 = at(); d.el.querySelector('.x2').click(); out.push([a, x2, d2, bl, d.a.lowBeats.length === d.a.nBeats]); }
    return out.map((x) => x.map((v) => typeof v === 'number' ? +v.toFixed(2) : v));
  });
  ok('drop allo stesso punto anche con ÷2 e ×2', r.every(([a, x2, d2, bl]) => Math.abs(x2 - a) < bl * 4.5 && Math.abs(d2 - a) < bl * 8.5), r);

  // 11. brano non ancora analizzato messo in onda ad Automix in pausa: quando l'analisi arriva il set riprende
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks, Analyzer } = __dj, [t0, t1, t2] = lib.tracks; if (window.__f1) t1.file = __f1; await decks.A.load(t0); await decks.B.load(t1); await M.start(); decks.A.pause();
    const was = t2.a; t2.a = null; const res = await decks.A.load(t2); const plan0 = !!M.plan; t2.status = 'x'; Analyzer.enqueue(t2);
    for (let i = 0; i < 100 && !M.plan; i++) await new Promise((r) => setTimeout(r, 100)); const o = { res, plan0, plan: !!M.plan, on: M.on }; t2.a = t2.a || was; M.stop(); decks.A.stop(); decks.B.stop(); return o;
  });
  ok('brano senza analisi in onda ad Automix in pausa: il passaggio arriva con l\'analisi', r.res === true && !r.plan0 && r.plan, r);

  // 12. chiavetta staccata: i brani che non si leggono più si saltano, senza riprovare all'infinito
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, keep = lib.tracks.slice(), t0 = keep[0], gone = [1, 2, 3].map((i) => Object.assign({}, keep[1], { id: 900 + i, _sp: null, key: 'via' + i, title: 'Via ' + i, file: { arrayBuffer: () => Promise.reject(new Error('staccata')), slice: () => ({ arrayBuffer: () => Promise.reject(new Error('staccata')) }) } }));
    lib.tracks = [t0, ...gone]; M.clear(); M.played.clear(); decks.B.eject(); await decks.A.load(t0); let n = 0; const o = decks.B.load; decks.B.load = function (...a) { if (++n > 40) return new Promise(() => {}); return o.apply(this, a); };
    M.start(); await new Promise((r) => setTimeout(r, 1500)); const res = { n, msg: document.querySelector('#amState').textContent.slice(0, 40) }; delete decks.B.load; M.stop(); decks.A.stop(); lib.tracks = keep; M._gen++; M._loading = false; return res;
  });
  ok('brani illeggibili: un tentativo ciascuno', r.n === 3, r);

  // 13. brano caricato a mano mentre l'Automix sta caricando il suo: vale quello del DJ
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, [t0, t1, t2] = lib.tracks, slow = (t, ms) => { const f = t.file, c = Object.assign({}, t, { id: t.id + 500, file: { arrayBuffer: async () => { await new Promise((r) => setTimeout(r, ms)); return f.arrayBuffer(); }, slice: (a, b) => f.slice(a, b) } }); return c; };
    const a1 = slow(t1, 500), a2 = slow(t2, 700); const keep = lib.tracks; lib.tracks = [t0, a1, a2, t1]; M.clear(); M.played.clear(); decks.B.eject(); await decks.A.load(t0); M.add(a1); M.start(); await new Promise((r) => setTimeout(r, 150)); const mine = decks.B.load(a2);
    await mine; await new Promise((r) => setTimeout(r, 1500)); const res = { su: decks.B.track && decks.B.track.id - t2.id, plan: !!M.plan }; M.stop(); decks.A.stop(); lib.tracks = keep; return res;
  });
  ok('brano scelto a mano mentre l\'Automix carica: vale quello', r.su === 500 && r.plan, r);

  // Automix spento appena finito uno switch: il brano uscito, muto nella sua coda di eco, non torna fuori a tutto volume
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, w = (ms) => new Promise((r) => setTimeout(r, ms)); document.querySelector('#amLen').value = '16'; decks.A.stop(); decks.B.stop(); await decks.A.load(lib.tracks[0]); decks.A.play(); M.add(lib.tracks[1]); await M.start(); for (let i = 0; i < 100 && !M.plan; i++) await w(100);
    M.mixNow(); for (let i = 0; i < 300 && !M.trans; i++) await w(100); if (!M.trans) return { mix: false };
    const { O, I } = M.trans, g = O.ch.autoGain.gain; const next = M.prepareNext; M.prepareNext = () => { }; M.trans.tail = 3; for (let i = 0; i < 900 && M.trans; i++) await w(50); await w(200); const muto = O.playing && g.value < 0.01; M.stop(); await w(200); const res = { mix: true, muto, fuori: O.playing && g.value > 0.01, su: I.playing }; M.prepareNext = next; decks.A.stop(); decks.B.stop(); return res;
  });
  ok('Automix spento subito dopo uno switch: il brano uscito non torna fuori', r.mix && r.muto && !r.fuori && r.su, r);

  // switch fatto a mano mentre l'app finisce di separare le voci: il brano uscito cambia audio nella sua coda di eco. Prima sembrava ripartito dal DJ e tornava fuori a tutto volume
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, w = (ms) => new Promise((r) => setTimeout(r, ms)); decks.A.stop(); decks.B.stop(); await decks.A.load(lib.tracks[0]); await decks.B.load(lib.tracks[1]); decks.A.play(); await w(300);
    M.fxSwitch('bassswap'); for (let i = 0; i < 100 && !M.trans; i++) await w(50); if (!M.trans) return { mix: false }; const { O, I } = M.trans; M.trans.tail = 3; for (let i = 0; i < 900 && M.trans; i++) await w(50);
    const s = O.src; O.swapBuffer(O.buffer); await w(200); const cambia = !!s && O.src !== s; await w(3300); const res = { mix: true, cambia, fuori: O.playing, su: I.playing }; decks.A.stop(); decks.B.stop(); return res;
  });
  ok('voci pronte subito dopo uno switch a mano: il brano uscito si ferma', r.mix && r.cambia && !r.fuori && r.su, r);

  // dai voti: un brano con la strofa leggera e il ritornello pieno lontano non deve entrare al ritornello; chi non ha bassi prima resta com'era
  r = await p.evaluate(() => {
    const M = __dj.Automix, mk = (f, over) => { const lowBeats = Uint8Array.from({ length: 320 }, (_, k) => f(k)); return Object.assign({ nBeats: 320, beatLen: 60 / 95, barOffset: 0, phraseOffset: 0, firstSoundBeat: 0, mixIn: 0, introEnd: 164, lowBeats, sec: [] }, over); };
    return { leggera: M.dropOf(mk((k) => k < 32 ? 5 : k < 164 ? 90 : 240)), senza: M.dropOf(mk((k) => k < 164 ? 5 : 240)), solito: M.dropOf(mk((k) => k < 84 ? 60 : 240)), corta: M.dropOf(mk((k) => k < 32 ? 5 : 240)) };
  });
  ok('ingresso: mai saltare mezza canzone se i bassi entrano prima', r.leggera === 32 && r.senza === 164 && r.solito === 84 && r.corta === 32, r);

  // dai voti: "Mixa ora" subito dopo il drop aspetta qualche battuta; più tardi, o premuto due volte, non cambia niente
  r = await p.evaluate(async () => {
    const { Automix: M, lib, decks } = __dj, { A, B } = decks; await A.load(lib.tracks[0]); await B.load(lib.tracks[1]); A._amFrom = null; const d = M.dropOf(A.a), at = (k, w) => { A.pausedPos = A.posOfBeat(k); const c = A.beatOf(A.pos), q = M.makePlan(A, B, 'now', 'bassswap', w); return q.m - c; };
    return { presto: at(d + 6, true), due: at(d + 6, false), tardi: at(d + 34, true), tardiDue: at(d + 34, false) };
  });
  ok('"Mixa ora" subito dopo il drop: aspetta, ma al massimo 4 battute in più', r.presto > r.due && r.presto - r.due <= 16 && r.tardi - r.tardiDue <= 16, r);

  // voci separate pronte mentre tieni premuto CENSOR: il brano normale non deve tornare fuori sopra quello al contrario
  r = await p.evaluate(async () => {
    const { decks: { A }, Hands: H, ctx: c } = __dj, zz = (ms) => new Promise((r) => setTimeout(r, ms)); await c.resume(); A.play(null, 30); await zz(200);
    const b0 = A.buffer, nb = c.createBuffer(b0.numberOfChannels, b0.length, b0.sampleRate); for (let i = 0; i < nb.numberOfChannels; i++) nb.copyToChannel(b0.getChannelData(i), i);
    const g = A.src; H.censor(A, true); const on = !!A._cen; A.swapBuffer(nb); await zz(300); const muto = A.src === g && g._g.gain.value < 0.05; H.censor(A, false); await zz(100); const torna = A.src._g.gain.value > 0.95;
    await zz(900); const dopo = A.buffer === nb; A.stop(); return { on, muto, torna, dopo };
  });
  ok('CENSOR: se arrivano le voci separate il brano sotto resta muto, il cambio aspetta il rilascio', r.on && r.muto && r.torna && r.dopo, r);

  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad ? bad + ' errori' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
