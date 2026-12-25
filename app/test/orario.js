// All'ora esatta: l'Automix vero, in tempo reale. Il drop deve cadere all'ora scelta, anche con un brano in mezzo, e "finisce alle" chiude la serata.
// uso: node build.js && node test/orario.js [cartella di gen_set.py] [cartella screenshot]     (circa 2 minuti e mezzo, due browser insieme)
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os');
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3]; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
const open = async (names) => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(os.tmpdir(), 'mmor' + Date.now() + Math.random()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: SHOT ? 2 : 1 }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); const files = fs.readdirSync(DIR).filter((f) => names.includes(f.replace('.wav', ''))).map((f) => path.join(DIR, f));
  await (await p.$('#fileInput')).uploadFile(...files); await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000 }, files.length);
  // istante vero del drop di ogni passaggio, letto dalla posizione del brano che entra
  await p.evaluate(() => { window.T = (n) => __dj.lib.tracks.find((t) => t.name.startsWith(n)); window.log = []; let last = null;
    setInterval(() => { const A = __dj.Automix, tr = A.trans; if (tr && tr !== last && !tr.I.loop && __dj.ctx.currentTime > tr.tStart + 0.2) { last = tr; const I = tr.I, at = I.timeAtPos(I.posOfBeat(I._amFrom)); log.push({ b: I.track.name, drop: Date.now() + (at - __dj.ctx.currentTime) * 1000, end: tr.tEnd - 0.03 - at, style: tr.style, rate: +tr.O.rate.toFixed(4), t: Date.now() }); } }, 100); });
  return [b, p];
};
// 1) il drop all'ora scelta, con il brano già in onda
const uno = async () => {
  const [b, p] = await open(['trap1', 'trap2', 'trap3', 'house1']);
  await p.evaluate(async () => { const { decks, Automix } = __dj; await decks.A.load(T('trap1'), { force: true }); await Automix.start(); });
  const r = await p.evaluate(async () => { const X = T('trap2'), at = Date.now() + 71300; __dj.OnTime.set(X, at, false); await new Promise((r) => setTimeout(r, 1500)); window.AT = at; const A = __dj.Automix; return { on: A.to.track === X, q: A.queue.includes(X), ot: !!(A.plan && A.plan.ot) }; });
  ok(r.on && !r.q && r.ot, 'orario vicino: il brano va subito sul deck, fuori dalla coda', r);
  // il DJ mette in pausa 3 secondi: si recupera
  await p.evaluate(async () => { const O = __dj.Automix.lead; O.toggle(); await new Promise((r) => setTimeout(r, 3000)); O.toggle(); });
  if (SHOT) { await new Promise((r) => setTimeout(r, 9000)); await p.screenshot({ path: SHOT + '/orario.png' }); }
  await p.waitForFunction(() => log.length, { timeout: 90000 }); const g = await p.evaluate(() => ({ ...log[0], late: log[0].drop - AT }));
  ok(g.b.startsWith('trap2') && Math.abs(g.late) < 120, 'il drop cade all\'ora scelta (ms di scarto)', { ms: Math.round(g.late), style: g.style, rate: g.rate });
  ok(Math.abs(g.end) < 0.05, 'il vecchio esce proprio sul drop', g.end);
  await p.waitForFunction(() => !__dj.Automix.trans && !__dj.OnTime.list.length, { timeout: 40000 }); ok(await p.evaluate(() => __dj.Automix.on && !!__dj.Automix.lead), 'fatto: l\'orario sparisce e l\'Automix va avanti');
  ok(!p.errs.length, 'nessun errore', p.errs); await b.close();
};
// 2) orario lontano: ci sta un brano in mezzo, e l'ultimo chiude la serata
const due = async () => {
  const [b, p] = await open(['reg1', 'trap1', 'house1']);
  const s = await p.evaluate(async () => {
    const { decks, Automix, OnTime } = __dj; await decks.A.load(T('trap1'), { force: true }); await Automix.start(); const O = Automix.lead; O.seek(O.posOfBeat(70)); await new Promise((r) => setTimeout(r, 300));
    const X = T('house1'), a = X.a, tail = (a.lastSoundBeat - Automix.dropOf(a)) * a.beatLen; window.AT = Date.now() + (112 + tail) * 1000; OnTime.set(X, AT, true); await new Promise((r) => setTimeout(r, 2500));
    return { next: Automix.to.track.name, q: Automix.queue.map((t) => t.name), where: Automix.plan.where, say: OnTime.say(OnTime.list[0]) };
  });
  ok(s.next.startsWith('reg1') && !s.q.some((n) => n.startsWith('house1')), 'orario lontano: prima un altro brano, e quello dell\'orario non esce prima', s);
  await p.waitForFunction(() => log.length > 1, { timeout: 130000 });
  const g = await p.evaluate(() => { const D = __dj.decks, I = __dj.Automix.trans.I, end = Date.now() + (I.timeAtPos(I.posOfBeat(I.a.lastSoundBeat)) - __dj.ctx.currentTime) * 1000; return { b: log.map((x) => x.b), late: end - AT, first: (log[1].drop - log[0].drop) / 1000 }; });
  ok(g.b[1].startsWith('house1') && Math.abs(g.late) < 150, 'il brano finisce all\'ora scelta (ms di scarto)', g); ok(g.first >= 45, 'il brano in mezzo si fa sentire (secondi)', Math.round(g.first));
  await p.waitForFunction(() => !__dj.Automix.trans, { timeout: 40000 }); await new Promise((r) => setTimeout(r, 800));
  const z = await p.evaluate(async () => { const A = __dj.Automix, r = { plan: !!A.plan, say: __dj.OnTime.say(__dj.OnTime.list[0]) }; const L = A.lead; L.seek(L.buffer.duration - 1.2); await new Promise((r) => setTimeout(r, 2500)); return { ...r, on: A.on, left: __dj.OnTime.list.length }; });
  ok(!z.plan && !z.on && /Ultimo brano/.test(z.say), 'ultimo brano: dopo non parte niente e l\'Automix si spegne', z); ok(!p.errs.length, 'nessun errore', p.errs); await b.close();
};
(async () => { await Promise.all([uno(), due()]); console.log('bad', bad); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
