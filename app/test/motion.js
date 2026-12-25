// Animazioni (look/motion.js): partono al momento giusto, non rallentano niente e non lasciano resti sullo schermo.
// Uso: node build.js && node test/motion.js [cartella wav]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'); const DIR = process.argv[2] || '/tmp/sim';
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }); let bad = 0; const errs = [], ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
  const open = async (o) => {
    const p = await (await b.newContext({ viewport: { width: 1440, height: 1200 }, acceptDownloads: true, ...o })).newPage(); p.on('pageerror', e => errs.push(e.message)); p.on('console', m => /^Animazione/.test(m.text()) && errs.push(m.text()));
    await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.setInputFiles('#fileInput', fs.readdirSync(DIR).filter(f => f.endsWith('.wav')).sort().slice(0, 5).map(f => path.join(DIR, f)));
    await p.waitForFunction(() => __dj.lib.tracks.length === 5 && __dj.lib.tracks.every(t => t.a), null, { timeout: 90000 }); return p;
  };
  const left = (p) => p.evaluate(() => document.querySelectorAll('#motion > *,.mo-edge').length);
  const p = await open(), q = await open({ reducedMotion: 'reduce' });

  // caricamento: la copertina vola mentre il file si legge, il disco nuovo compare all'atterraggio, i clic passano sempre
  const L = await p.evaluate(async () => {
    const d = __dj.decks.A, T = __dj.lib.tracks, t0 = performance.now(); const r = d.load(T[0]); const fly = document.querySelectorAll('.mo-fly').length; await r; const ready = performance.now() - t0;
    await d.load(T[1]); const h = __dj.Hands.S.A, held = h.track !== T[1], hit = document.elementFromPoint(...(() => { const r = d.el.querySelector('.play').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()).closest('.play');
    while (h.track !== T[1] && performance.now() - t0 < 6000) await new Promise(r => setTimeout(r, 10)); return { fly, ready: Math.round(ready), held, hit: !!hit, end: h.track === T[1] };
  });
  ok('la copertina parte subito e il disco cambia quando atterra', L.fly === 1 && L.held && L.end, L); ok('i comandi restano cliccabili', L.hit);
  // all'impatto il disco affonda e poi rimbalza più grande, senza lineette attorno
  const watch = (p, id, until) => p.evaluate(async ([id, until]) => { const D = __dj.decks[id].el.querySelector('.disc'), t0 = performance.now(), m = [1]; let rays = 0; while (performance.now() - t0 < until) { m.push(new DOMMatrix(getComputedStyle(D).transform).a); rays = Math.max(rays, document.querySelectorAll('.mo-ray').length); await new Promise(r => setTimeout(r, 8)); } const lo = m.indexOf(Math.min(...m)), hi = m.indexOf(Math.max(...m)); return { lo: +m[lo].toFixed(3), hi: +m[hi].toFixed(3), order: lo < hi, end: +m.at(-1).toFixed(3), rays }; }, [id, until]);
  await p.waitForTimeout(900); p.evaluate(() => __dj.decks.A.load(__dj.lib.tracks[0])); const W = await watch(p, 'A', 2300); ok('la copertina si schianta e rimbalza, senza lineette', W.lo < 0.93 && W.hi > 1.06 && W.order && W.end === 1 && !W.rays, W);
  // fluidità: ogni pezzo ha una sola animazione di transform, senza percentuali né rotate/scale separati. Altrimenti la muove la pagina e scatta quando è occupata
  const RULE = () => { const by = new Map(), bad = []; for (const n of document.getAnimations()) { const e = n.effect && n.effect.target; if (!e || !e.closest('#motion,.mo-edge,.disc') || n.playState !== 'running') continue; const K = n.effect.getKeyframes(); if (K.some(k => k.rotate || k.scale || /%/.test(k.transform || ''))) bad.push('tipo ' + e.className); if (K.some(k => k.transform)) { by.set(e, (by.get(e) || 0) + 1); if (by.get(e) > 1) bad.push('doppia ' + e.className); } } return { n: by.size, bad }; };
  await p.waitForTimeout(700); const C = await p.evaluate(async (rule) => { const f = (0, eval)('(' + rule + ')'), r = []; __dj.decks.A.load(__dj.lib.tracks[1]); await new Promise(r => setTimeout(r, 60)); const free = (async () => { const t = performance.now(); await __dj.Motion.calm(); return performance.now() - t; })(); for (const w of [150, 300, 350]) { await new Promise(r => setTimeout(r, w)); r.push(f()); } return { r, wait: Math.round(await free) }; }, RULE.toString());
  ok('le animazioni restano fuori dalla pagina', C.r.every(x => x.n > 0 && !x.bad.length), C.r); ok('i lavori pesanti aspettano che la copertina sia atterrata', C.wait > 900 && C.wait < 3000, C.wait);
  await p.waitForTimeout(1300); ok('dopo il caricamento non resta niente', await left(p) === 0);
  // tre caricamenti di fila e un file rotto: vale l'ultimo, nessun resto
  await p.evaluate(async () => { const d = __dj.decks.B, T = __dj.lib.tracks; d.load(T[2]); d.load(T[3]); await d.load(T[4]); const x = Object.assign({}, T[0], { id: 999, file: new File(['x'], 'rotto.mp3'), key: 'x', name: 'rotto.mp3' }); await d.load(x); });
  await p.waitForTimeout(1500); ok('caricamenti di fila e file rotto', await left(p) === 0 && await p.evaluate(() => __dj.decks.B.track === __dj.lib.tracks[4] && __dj.Hands.S.B.track === __dj.decks.B.track));

  // switch vero dell'Automix: si carica negli ultimi 4 beat, il colpo è sul drop
  const S = await p.evaluate(async () => {
    const M = __dj.Motion, ev = []; window.EDGE = []; { const f = M.edges, mix = document.querySelector('#mixer').getBoundingClientRect(); M.edges = function (w, p) { f.call(this, w, p); EDGE.push([+p.toFixed(3), w.edge.length, [...document.querySelectorAll('#motion > *')].filter(e => { const r = e.getBoundingClientRect(), x = r.left + r.width / 2; return x > mix.left && x < mix.right; }).length]); }; } for (const k of ['charge', 'strike']) { const f = M[k]; M[k] = function (w, i) { ev.push([k, +((__dj.ctx.currentTime - w.drop) / w.bd).toFixed(2), +(__dj.ctx.currentTime - w.drop).toFixed(3)]); return f.call(this, w, i); }; }
    document.querySelector('#amSwitch').value = 'slam'; document.querySelector('#amLen').value = '8'; const am = __dj.Automix; am.add(__dj.lib.tracks[2]); __dj.decks.A.play(); await am.start(); while (!am.plan) await new Promise(r => setTimeout(r, 30)); am.mixNow();
    { const f = M.strike; M.strike = function (w) { f.call(this, w); const D = __dj.decks[w.I].el.querySelector('.disc'), z = window.DROP = { lo: 1, hi: 1, rays: 0 }, t = performance.now(), go = () => { const a = new DOMMatrix(getComputedStyle(D).transform).a; z.lo = Math.min(z.lo, a); z.hi = Math.max(z.hi, a); z.rays = Math.max(z.rays, document.querySelectorAll('.mo-ray').length); if (performance.now() - t < 800) setTimeout(go, 8); }; go(); }; }
    const t0 = performance.now(); while (!ev.some(e => e[0] === 'strike') && performance.now() - t0 < 45000) await new Promise(r => setTimeout(r, 30)); await new Promise(r => setTimeout(r, 700)); return ev;
  });
  const Z = await p.evaluate(() => window.DROP); ok('sul drop anche il disco che entra rimbalza, senza lineette', !!Z && Z.lo < 0.93 && Z.hi > 1.06 && !Z.rays, Z);
  const hits = S.filter(e => e[0] === 'strike'); ok('quattro scatti e un colpo solo sul drop', S.length === 5 && hits.length === 1 && hits[0][2] >= 0 && hits[0][2] < 0.12, S);
  const G = await p.evaluate(() => EDGE); ok('la luce passa da un deck all\'altro a ogni beat, niente al centro', G.length >= 5 && G[0][0] > 0 && G.at(-1)[0] === 1 && G.every((g, i) => g[1] === 2 && !g[2] && (!i || g[0] > G[i - 1][0])), G);
  ok('la copertina del brano dopo aspetta la fine del colpo', await p.evaluate(async () => { const M = __dj.Motion, t0 = performance.now(); while (performance.now() - t0 < 5000) { if (document.querySelector('.mo-fly')) return performance.now() - M.hitAt >= 900; await new Promise(r => setTimeout(r, 20)); } return false; }));
  await p.waitForTimeout(2600); ok('dopo lo switch non resta niente', await left(p) === 0, await left(p));
  // fermato a metà: l'asterisco se ne va, niente colpo
  const F = await p.evaluate(async () => { const am = __dj.Automix, M = __dj.Motion; let n = 0; const f = M.strike; M.strike = function (w) { n++; return f.call(this, w); }; while (!am.plan) await new Promise(r => setTimeout(r, 30)); am.mixNow(); const t0 = performance.now(); while (!(M.tr && M.tr.edge && M.tr.k >= -3) && performance.now() - t0 < 45000) await new Promise(r => setTimeout(r, 20)); const c = !!(M.tr && M.tr.edge); am.stop(); await new Promise(r => setTimeout(r, 3000)); return { c, n, box: document.querySelectorAll('#motion > *,.mo-edge').length }; });
  ok('Automix fermato prima del drop: niente colpo e niente resti', F.c && !F.n && !F.box, F);

  // coda: riordino a metà di un altro riordino, le righe finiscono al loro posto
  const Q = await p.evaluate(async () => { const am = __dj.Automix, T = __dj.lib.tracks; am.queue.length = 0; am.addMany ? am.addMany(T.slice()) : T.forEach(t => am.add(t)); await new Promise(r => setTimeout(r, 900)); am.queue.reverse(); am.renderQueue(); await new Promise(r => setTimeout(r, 90)); const y0 = [...document.querySelectorAll('#queue .qitem')].map(e => [e.dataset.k, e.getBoundingClientRect().top]); am.queue.push(am.queue.shift()); am.renderQueue(); const y1 = new Map([...document.querySelectorAll('#queue .qitem')].map(e => [e.dataset.k, e.getBoundingClientRect().top])); const jump = Math.max(...y0.map(([k, y]) => Math.abs((y1.get(k) ?? y) - y))); await new Promise(r => setTimeout(r, 1500)); const it = [...document.querySelectorAll('#queue .qitem')], sh = Math.max(...it.map(e => Math.abs(new DOMMatrix(getComputedStyle(e).transform).m42))); return { jump: Math.round(jump), sh, order: it.map(e => +e.dataset.cov).join() === am.queue.slice(0, it.length).map(t => t.id).join(), cls: document.querySelectorAll('#queue .mv,#queue .lift,#queue .bye').length }; });
  ok('coda: nessun salto e ordine giusto', Q.jump < 12 && Q.sh === 0 && Q.order && !Q.cls, Q);

  // registrazione, con e senza animazioni
  for (const [n, g] of [['con animazioni', p], ['movimento ridotto', q]]) {
    await g.click('#rec'); await g.waitForFunction(() => document.querySelector('#rec').classList.contains('on')); await g.waitForTimeout(2500); const d = g.waitForEvent('download'); await g.click('#rec'); await g.waitForTimeout(150); await g.click('#rec'); await d;
    await g.waitForTimeout(2600); const r = await g.evaluate(() => ({ st: document.querySelector('#rec').className, l: document.querySelector('#rec .lbl').textContent, fresh: document.querySelector('#histBtn').classList.contains('fresh'), box: document.querySelectorAll('#motion > *,.rec-fill,.rec-left').length }));
    ok('registrazione ' + n, r.l === 'Rec' && !/\bon\b|arm/.test(r.st) && r.fresh && !r.box, r); await g.click('#histBtn'); ok('storico aperto: il puntino si spegne', await g.evaluate(() => !document.querySelector('#histBtn').classList.contains('fresh'))); await g.click('#history .st-close');
  }
  const R = await q.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); return { n: document.querySelectorAll('#motion > *').length, a: document.getAnimations().length }; }); await q.waitForTimeout(100); ok('movimento ridotto: niente voli', R.n === 0 && await q.evaluate(() => __dj.Hands.S.A.track === __dj.decks.A.track), R);
  // un'animazione rotta non ferma il caricamento
  ok('animazione rotta: il brano si carica lo stesso', await q.evaluate(async () => { const w = console.warn; console.warn = () => { }; __dj.Motion.drop = () => { throw new Error('x'); }; const r = await __dj.decks.B.load(__dj.lib.tracks[1]); console.warn = w; return r; }));
  ok('nessun errore', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? bad + ' prove fallite' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
