// I tuoi mix (Pairs): riconosce un mix fatto a mano, lo ricorda, lo rifà sul beat. node build.js && node test/pairs.js [cartella di gen_set.py] [cartella screenshot]
const puppeteer = require('puppeteer-core'), path = require('path'), os = require('os'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3]; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
const open = async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(os.tmpdir(), 'mmpr' + Date.now() + Math.random()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 900, deviceScaleFactor: SHOT ? 2 : 1 }); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/ERR_/.test(m.text())) errs.push(m.text()); });
  const shot = async (n) => { if (SHOT) { await sleep(700); await p.screenshot({ path: `${SHOT}/${n}.png` }); } };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html'));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2', 'trap1'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000 });
  await p.evaluate(() => {
    const D = window.D = __dj.decks, P = window.P = __dj.Pairs; window.T = (n) => __dj.lib.tracks.find((t) => t.name.startsWith(n));
    window.wait = (f, ms = 40000) => new Promise((r, j) => { const t = Date.now(), k = setInterval(() => { if (f()) { clearInterval(k); r(true); } else if (Date.now() - t > ms) { clearInterval(k); r(false); } }, 20); });
    window.vol = (id, v) => { const f = document.querySelector(`.ch[data-ch="${id}"] .fader`); f.value = v; f.dispatchEvent(new Event('input', { bubbles: true })); };
    window.beat = (d) => d.beatOf(d.pos); window.hud = () => { const e = document.querySelector('.pairhud'); return e.hidden ? '' : e.className.split(' ').pop() + '|' + e.innerText.replace(/\s+/g, ' '); };
    window.start = async (at) => { D.A.stop(); D.B.stop(); vol('A', 0.85); vol('B', 0); await new Promise((r) => setTimeout(r, 1900)); P.last = null; await D.A.load(T('house1'), { force: true }); await D.B.load(T('house2'), { force: true }); D.B.pausedPos = D.B.posOfBeat(0); D.A.play(undefined, D.A.posOfBeat(at)); };
  });
  return { b, p, shot, errs };
};
const near = (x, y, e) => Math.abs(x - y) <= e;
const mix = async () => {
  const { b, p, shot, errs } = await open(); let r;
  // 1. un mix a mano: B parte muto con SYNC al beat 96 di A, si apre 8 beat dopo, A si chiude 16 beat dopo
  r = await p.evaluate(async () => {
    await start(66); await wait(() => beat(D.A) > 91); D.B.sync(); await wait(() => beat(D.A) >= 95.98); D.B.play(); await wait(() => beat(D.A) >= 104); vol('B', 0.85);
    const off = beat(D.A) - beat(D.B); await wait(() => beat(D.A) >= 120); vol('A', 0); const early = hud(); await wait(() => P.last); await wait(() => hud()); const m = P.last;
    return { off: +off.toFixed(2), early, m, ka: m && +(D.A.beatOf(m.pa)).toFixed(3), kb: m && +(D.B.beatOf(m.pb)).toFixed(3), kia: m && +(D.A.beatOf(m.ia)).toFixed(1), hud: hud() };
  });
  ok(r.m && r.m.sync && near(r.ka - r.kb, r.off, 0.12) && near(r.ka, 96, 1.1) && near(r.kia, 104, 1.5) && near(r.m.beats, 16, 2), 'mix a mano riconosciuto: partenza, apertura, durata', r);
  ok(!r.early && /^ask.*Ti è riuscito.*Ricorda/.test(r.hud), 'alla fine chiede se ricordarlo, non prima', r.hud); await shot('ricorda');
  await p.click('.pairhud .pr-go'); r = await p.evaluate(() => ({ n: P.list.length, last: !!P.last, hud: hud() })); ok(r.n === 1 && !r.last && !r.hud, 'un tocco e resta', r);
  // 2. la volta dopo: caricati i due brani lo ripropone, e rifacendolo parte sul beat
  r = await p.evaluate(async () => {
    await start(66); const seen = await wait(() => /^ready/.test(hud()), 4000), h = hud(); document.querySelector('.pairhud .pr-go').click(); const armed = hud(), cue = +beat(D.B).toFixed(2), moved = D.B.playing;
    return { seen, h, armed, cue, moved, mate: [...document.querySelectorAll('tr.mate')].map((x) => __dj.lib.tracks.find((t) => t.id === +x.dataset.id).name), dot: !!document.querySelector('.tabs .dot') };
  });
  ok(r.seen && /^ready.*Rifallo/.test(r.h) && /^arm.*Parte B.*beat/.test(r.armed) && !r.moved, 'lo ripropone e lo prepara', r); ok(r.mate.length === 1 && r.mate[0] === 'house2.wav' && r.dot, 'segno in libreria e sulla scheda', { mate: r.mate, dot: r.dot });
  await p.evaluate(() => wait(() => beat(D.A) > 82)); await shot('parte');
  r = await p.evaluate(async () => { const m = P.list[0], t = D.A.beatOf(m.pa) - D.B.beatOf(m.pb); await wait(() => D.B.playing && beat(D.A) > D.A.beatOf(m.pa) + 1); const o = []; for (let i = 0; i < 20; i++) { const n = __dj.ctx.currentTime; o.push(D.A.beatOf(D.A.posAt(n)) - D.B.beatOf(D.B.posAt(n)) - t); await new Promise((r) => setTimeout(r, 30)); } return { err: Math.max(...o.map(Math.abs)), hud: hud(), eff: D.A.effBpm() - D.B.effBpm(), vol: document.querySelector('.ch[data-ch="B"] .fader').value }; });
  ok(r.err < 0.01 && Math.abs(r.eff) < 0.01, 'parte sul beat giusto, a tempo', r); ok(/^run.*Apri B/.test(r.hud) && +r.vol === 0, 'dice quando aprire; il volume resta al DJ', r.hud); await shot('apri');
  // rifatto fino in fondo: conta 2 e non chiede niente
  r = await p.evaluate(async () => { await wait(() => beat(D.A) >= 104); vol('B', 0.85); await new Promise((r) => setTimeout(r, 300)); const h = hud(); await wait(() => beat(D.A) >= 120); vol('A', 0); await wait(() => P.list[0].n > 1, 12000); return { h, n: P.list[0].n, last: !!P.last, hud: hud() }; });
  ok(/^run.*Chiudi A/.test(r.h) && r.n === 2 && !r.last && !/^ask/.test(r.hud), 'rifatto uguale: si conta, senza domande', r);
  // 3. punto già passato: entra sulla battuta dopo, stessa linea
  r = await p.evaluate(async () => { await start(99); const seen = await wait(() => /^ready/.test(hud()), 4000), h = hud(); document.querySelector('.pairhud .pr-go').click(); await wait(() => D.B.playing, 6000); await new Promise((r) => setTimeout(r, 500)); const m = P.list[0], n = __dj.ctx.currentTime; return { seen, h, err: D.A.beatOf(D.A.posAt(n)) - D.B.beatOf(D.B.posAt(n)) - D.A.beatOf(m.pa) + D.B.beatOf(m.pb), play: D.B.playing }; });
  ok(r.seen && r.play && Math.abs(r.err) < 0.01, 'punto passato da poco: entra dopo, allineato uguale', r);
  // 4. loop sul brano che esce: aspetta; annulla; far partire a mano toglie la partenza
  r = await p.evaluate(async () => {
    await start(84); await wait(() => /^ready/.test(hud()), 4000); document.querySelector('.pairhud .pr-go').click(); D.A.setLoop(4); await new Promise((r) => setTimeout(r, 400)); const loop = hud(); await new Promise((r) => setTimeout(r, 6500)); const still = !D.B.playing; D.A.exitLoop(); await wait(() => D.B.playing, 9000); await new Promise((r) => setTimeout(r, 600));
    const m = P.list[0], n = __dj.ctx.currentTime, err = D.A.beatOf(D.A.posAt(n)) - D.B.beatOf(D.B.posAt(n)) - D.A.beatOf(m.pa) + D.B.beatOf(m.pb);
    await start(70); await wait(() => /^ready/.test(hud()), 4000); document.querySelector('.pairhud .pr-go').click(); document.querySelector('.pairhud .pr-no').click(); const no = hud(), arm = !!P.arm; P.go(P.list[0], D.A, D.B); await new Promise((r) => setTimeout(r, 200)); D.B.seek(20); await new Promise((r) => setTimeout(r, 300)); window.moved = !P.arm; await new Promise((r) => setTimeout(r, 400)); return { loop, still, err, no, arm, later: hud() };
  });
  ok(/quando esci dal loop/.test(r.loop) && r.still && Math.abs(r.err) < 0.02, 'in loop aspetta e poi parte giusto', r); ok(!r.no && !r.arm && !r.later && await p.evaluate(() => moved), 'annullata, o spostato il secondo: non parte e non insiste');
  ok(!errs.length, 'nessun errore', errs); await b.close();
};
const tab = async () => {
  const { b, p, shot, errs } = await open(); let r;
  await p.evaluate(() => P.keep({ a: T('house1').key, b: T('house2').key, ta: 'house1', tb: 'house2', pa: 46.609, pb: 0.426, ia: 50.562, beats: 16, sync: true, k: 1.01613, n: 2, at: 1 }));
  // 5. taglio secco tra brani a BPM lontani, e una prova rientrata subito che non conta
  r = await p.evaluate(async () => {
    D.A.stop(); D.B.stop(); vol('A', 0.85); vol('B', 0); await D.A.load(T('house1'), { force: true }); await D.B.load(T('trap1'), { force: true }); D.A.play(undefined, D.A.posOfBeat(64)); await new Promise((r) => setTimeout(r, 11000));
    D.B.play(undefined, D.B.posOfBeat(32)); vol('B', 0.85); await new Promise((r) => setTimeout(r, 1000)); vol('B', 0); D.B.pause(); await new Promise((r) => setTimeout(r, 11500)); const tease = !!P.last || !!P.c;
    const cut = beat(D.A); D.B.play(undefined, D.B.posOfBeat(32)); vol('B', 0.85); vol('A', 0); await wait(() => P.last, 14000); const m = P.last; return { tease, cut, m, ka: m && D.A.beatOf(m.pa), kb: m && D.B.beatOf(m.pb) };
  });
  ok(!r.tease, 'brano provato e tolto: non è un mix'); ok(r.m && !r.m.sync && r.m.beats <= 2 && near(r.ka, r.cut, 0.7) && near(r.ka, Math.round(r.ka), 0.01) && near(r.kb, 32, 0.01), 'taglio secco riconosciuto', r);
  // 6. scheda Brano
  r = await p.evaluate(async () => { document.querySelector('[data-tab="mashup"]').click(); document.querySelector('#libBody tr[data-id="' + T('house1').id + '"]').click(); await new Promise((r) => setTimeout(r, 200)); const a = document.querySelector('#pairBox').innerText; document.querySelector('[data-pr=yes]').click(); return { a, n: P.list.length, rows: document.querySelectorAll('.pr-r').length, t: document.querySelector('#pairBox').innerText }; });
  ok(/L'ultimo/.test(r.a) && r.n === 2 && r.rows === 2 && /battute/.test(r.t) && /taglio/.test(r.t), 'elenco nella scheda, e l\'ultimo si ricorda anche da lì', r); await shot('elenco');
  // le righe di "I tuoi mix" si trascinano come quelle della libreria: portano con sé il brano di arrivo
  r = await p.evaluate(() => { const s = document.querySelector('.pr-r:not(.miss)'), dt = new DataTransfer(); s.dispatchEvent(new DragEvent('dragstart', { dataTransfer: dt, bubbles: true })); return [s.draggable, dt.getData('text/x-track'), s.dataset.cov, s.querySelector('.t b').textContent]; });
  ok('si trascina su un deck', r[0] && r[1] && r[1] === r[2], r);
  r = await p.evaluate(async () => { __dj.setLibView('B'); __dj.setLibView('A'); await new Promise((r) => setTimeout(r, 200)); return [...document.querySelectorAll('#libBody tr.trk')].map((x) => __dj.lib.tracks.find((t) => t.id === +x.dataset.id).name); }); ok(r.length === 2, 'vista Abbinati ad A', r);
  // resta dopo la chiusura; a musica ferma "Rifallo" prova il passaggio da poco prima; dimentica in due tocchi
  await p.evaluate(() => { D.A.stop(); D.B.stop(); }); await sleep(400); await p.reload(); await p.waitForFunction(() => window.__dj && __dj.lib.tracks.length === 3 && __dj.Pairs.list.length === 2, { timeout: 30000 }); await sleep(1500);
  r = await p.evaluate(async () => { const D = __dj.decks, P = __dj.Pairs, m = P.list.find((x) => x.sync); await P.redo(m); await new Promise((r) => setTimeout(r, 600)); const armed = !!P.arm, d = D.A.beatOf(m.pa) - D.A.beatOf(D.A.pos); const t = Date.now(); while (!D.B.playing && Date.now() - t < 15000) await new Promise((r) => setTimeout(r, 30)); return { armed, d, play: D.B.playing }; });
  ok(r.armed && r.d < 16 && r.d > 12 && r.play, 'dopo la chiusura restano; a musica ferma si prova da 4 battute prima', r);
  r = await p.evaluate(async () => { document.querySelector('[data-tab="mashup"]').click(); const all = document.querySelector('[data-pr=all]'); if (all) all.click(); const n0 = document.querySelectorAll('.pr-r').length; document.querySelector('.pr-r [data-pr=rm]').click(); const one = __dj.Pairs.list.length; document.querySelector('.pr-r [data-pr=rm]').click(); return { n0, one, two: __dj.Pairs.list.length }; }); ok(r.n0 === 2 && r.one === 2 && r.two === 1, 'dimentica: due tocchi', r);
  // con l'Automix sta fermo
  r = await p.evaluate(async () => { __dj.Automix.start(); await new Promise((r) => setTimeout(r, 1500)); const h = document.querySelector('.pairhud').hidden; __dj.Automix.stop(); return h; }); ok(r, 'con l\'Automix il riquadro non c\'è');
  ok(!errs.length, 'nessun errore', errs); await b.close();
};
const extra = async () => {
  const { b, p, errs } = await open(); let r;
  // 7. in uscita stop vinile su A, dopo aver lasciato andare il tempo di B: resta un mix a tempo, sulla linea di prima
  r = await p.evaluate(async () => {
    await start(66); await wait(() => beat(D.A) > 91); D.B.sync(); await wait(() => beat(D.A) >= 95.98); D.B.play(); vol('B', 0.85); await wait(() => beat(D.A) >= 108); const off = beat(D.A) - beat(D.B), k = D.A.rate / D.B.rate;
    D.B.syncOn = false; D.B.rateNow = 1.03; D.B.setRate(1.03); await new Promise((r) => setTimeout(r, 1000)); __dj.Hands.setBrake(D.A, 2); __dj.Hands.brakeStart(D.A, () => D.A.pause()); await wait(() => P.last); const m = P.last; __dj.Hands.setBrake(D.A, 0);
    return { off, m, dk: m && Math.abs(m.k - k), ka: m && D.A.beatOf(m.pa), kb: m && D.B.beatOf(m.pb) };
  });
  ok(r.m && r.m.sync && near(r.ka - r.kb, r.off, 0.12) && r.dk < 0.001, 'stop vinile e tempo lasciato andare: resta la linea giusta', r);
  // 8. mix chiuso con un loop lungo: rifacendolo non si conta oltre la fine del brano. L'Automix toglie la partenza pronta
  r = await p.evaluate(async () => {
    await start(10); const bl = D.A.a.beatLen, dur = D.A.a.duration, m = { a: T('house1').key, b: T('house2').key, ta: 'a', tb: 'b', pa: dur - 40 * bl, pb: 0.426, ia: dur - 32 * bl, beats: 200, sync: true, k: 1, n: 1, at: 1 };
    P.keep(m); D.A.seek(m.pa - 6 * bl); await new Promise((r) => setTimeout(r, 300)); P.go(m, D.A, D.B); await wait(() => D.B.playing && D.A.pos > m.ia + bl); await new Promise((r) => setTimeout(r, 200)); const h = hud();
    D.B.stop(); D.A.seek(30); await new Promise((r) => setTimeout(r, 300)); P.go(m, D.A, D.B); const arm = !!P.arm; __dj.Automix.start(); await new Promise((r) => setTimeout(r, 400)); const off = !P.arm && !hud(); __dj.Automix.stop(); return { h, arm, off };
  });
  ok(/Chiudi A/.test(r.h) && +(/tra (\d+) beat/.exec(r.h) || [])[1] <= 32, 'loop in uscita: il conto finisce col brano', r.h); ok(r.arm && r.off, 'Automix acceso: la partenza pronta si toglie');
  // 9. ignorata tre volte di fila, non chiede più; ricordandone uno ricomincia
  r = await p.evaluate(async () => {
    await start(10); P.list.length = 0; P.rev(); const q = () => ({ a: 'k' + Math.random(), b: 'z|1', ta: 'a', tb: 'b', pa: 1, pb: 1, ia: 1, beats: 8, sync: true, k: 1, n: 1, at: Date.now() }), o = [], one = () => { P.offer(q(), D.A, D.B); P.hud(); o.push(/^ask/.test(hud())); };
    P.last = null; P.skip = 0; for (let i = 0; i < 5; i++) one(); P.yes(P.last); one(); return o;
  });
  ok(r.join() === 'true,true,true,false,false,true', 'ignorata tre volte: smette di chiedere', r);
  ok(!errs.length, 'nessun errore', errs); await b.close();
};
(async () => { await Promise.all([mix(), tab(), extra()]); console.log('bad', bad); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
