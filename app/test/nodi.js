// Nodi della Soul: ogni parte può venire dalla mia Soul, da quella di un amico, o essere spenta. Cambia solo quella, nel suono e nel disegno.
// uso: node build.js && node test/nodi.js
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1280, height: 760 } }), errs = []; let bad = 0; const ok = (v, n, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); }, E = (f, a) => p.evaluate(f, a); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(10000);
  const start = async () => { await p.waitForFunction(() => window.__dj); await E(async () => { window.S = __dj.Styles; await S.ready; const o = __dj.Soul3.open; __dj.Soul3.open = function (...a) { return (window.V3 = o.apply(this, a)); }; }); await p.click('[data-tab=automix]'); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await start();
  await E(() => {
    const V = __dj.Votes, g = (u, d) => ({ 'near|club': [u, d], 'near|trap': [u, d] }); let i = 0; for (const [st, n] of [['eqblend', 6], ['bassswap', 6], ['echo', 3], ['looproll', 5], ['slam', 2]]) for (let k = 0; k < n; k++, i++) V.put('a' + i, 'b' + i, { s: { [st]: 1 }, f: { [st]: { d: 0.02, g: k % 2 ? 'rap' : 'club' } }, how: null, at: i + 1 });
    localStorage.setItem('mmProfile', JSON.stringify({ ...JSON.parse(localStorage.mmProfile || '{}'), name: 'Vega' })); S.look = 0;
    const soul = { n: 60, ev: 4, w: Array.from({ length: 34 }, (_, i) => 20 + i), s: { all: { n: 60, y: Array(20).fill(20), o: Array(20).fill(10) } }, m: { n: 20, air: 90, g: [90, 90, 90], p: [90, 90, 90] }, e: { n: 60, c: [0.2, 0.4, 0.8] }, h: { n: 9, len: [16, 16, 16], all: 16, inn: 0.2, out: 0.6, bass: 0.3 }, g: [['echo', 9, 20, 10, 5, 5, 9, 9, 9, 5, 5, 5, 5]] };
    const mk = (id, by, look, w) => S.add(S.valid({ v: 1, id, look, by, photo: '', n: [60, 20], len: 16, hand: { inn: 0.2, out: 0.6, bass: 0.3, n: 9 }, air: 90, w, soul }), '1'); window.BO = mk('b3f7c2d19e0a', 'Bosche', 2, { echo: g(9, 0), filter: g(6, 0), slam: g(5, 0), scratch: g(8, 1), eqblend: g(0, 6) }); window.MA = mk('77a1c2d19e0b', 'Marco', 4, { eqblend: g(8, 0), looproll: g(6, 0) });
    window.FXS = S.FAM.flat(); window.ws = () => FXS.map((st) => __dj.Taste.w(st, 0.02, 'club')); window.rest = () => { const M = __dj; return JSON.stringify([M.SetMemory.len(false, 'club'), M.SetMemory.hand(), S.stay(), M.Learn.rules() && [...M.Learn.rules()], M.Sign.list, M.Sign.dare]); };
  });

  // --- come suona: cambia solo la parte scelta ---
  const r = await E(() => {
    const M = __dj, o = {}, w0 = ws(), t0 = rest(), kb = S.key(BO), diff = (i) => { const w = ws(); return FXS.every((st, k) => (S.part(st) === i) || w[k] === w0[k]); }, chg = (i) => { const w = ws(); return FXS.some((st, k) => S.part(st) === i && w[k] !== w0[k]); };
    S.setNode('', 3, kb); o.eff = [diff(3), chg(3), rest() === t0, M.Taste.w('echo', 0.02, 'club') > w0[FXS.indexOf('echo')], M.Taste.w('eqblend', 0.02, 'club') === w0[FXS.indexOf('eqblend')]];
    S.setNode('', 3, 'off'); o.off = [diff(3), M.Taste.w('echo', 0.02, 'club')]; S.setNode('', 3, ''); o.back = JSON.stringify(ws()) === JSON.stringify(w0) && rest() === t0 && !Object.keys(S.mix).length;
    // la spina, una parte alla volta: [durata, mani, tempo in onda, regole, firma, rischio]
    const base = JSON.parse(t0); o.spine = [6, 7, 8, 9, 10, 11].map((i) => { S.setNode('', i, kb); const x = JSON.parse(rest()); S.setNode('', i, ''); return x.map((v, k) => (JSON.stringify(v) === JSON.stringify(base[k]) ? '' : k)).join(''); });
    S.setNode('', 6, kb); const a = [...M.Learn.rules()]; S.setNode('', 6, ''); S.setNode('', 8, kb); const e = [...M.Learn.rules()]; S.setNode('', 8, ''); o.split = a.every((v, i) => (v !== 0) !== (e[i] !== 0));
    // dentro la Soul di un amico una parte può tornare mia
    S.use(BO); const wb = ws(); S.setNode(kb, 0, 'me'); const wm = ws(); o.mine = FXS.every((st, k) => (S.part(st) === 0 ? wm[k] === w0[k] : wm[k] === wb[k])); S.setNode(kb, 0, ''); S.use(null); o.w = JSON.stringify(ws()) === JSON.stringify(w0); return o;
  });
  ok(r.eff.every(Boolean), 'Effect di un amico: cambiano solo gli switch con eco e filtri', r.eff); ok(r.off[0] && r.off[1] === 1, 'spento: solo lì vale lo stile di MixMafia', r.off); ok(r.back && r.w, 'tolti i Nodi è tutto come prima'); ok(r.spine.join() === '3,2,3,01,4,5' && r.split, 'spina: ogni Nodo tocca solo il suo', r.spine); ok(r.mine, 'nella Soul di un amico una parte può tornare mia');
  const sh = await E(() => {
    const A = __dj.Automix, run = () => { let sd = 7; const R0 = Math.random; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647; const n = Array(6).fill(0); for (let i = 0; i < 3000; i++) { A.lastStyle = null; A.recent = []; const f = S.part(A.chooseStyle('random', 0.02, false, false, { pace: 'club', keyS: 1, genre: 'club', no: new Set() })); if (f >= 0) n[f]++; } Math.random = R0; return n.map((x) => x / 3000); };
    const a = run(); S.setNode('', 3, S.key(BO)); const c = run(); S.setNode('', 3, ''); const q = (v) => v[0] / (v[0] + v[2]); return { a, c, gap: Math.abs(q(a) - q(c)) };
  });
  ok(sh.c[3] > sh.a[3] * 1.3 && sh.gap < 0.05, 'negli switch scelti quella parte cresce, le altre restano in proporzione', sh);

  // --- com'è disegnata ---
  const d = await E(() => {
    const U = __dj.Soul, L = __dj.Look, eq = (x, y) => x.length === y.length && x.every((v, i) => v === y[i]), hubs = () => Array.from({ length: 12 }, (_, z) => ({ z, n: 0.5, kids: [] })), body = (v) => __dj.Soul3.body(Object.assign(U.from(BO, v.rays, { open: true, looks: v.looks }), { id: BO.id, tint: [90, 90, 90] }), hubs()).slice(0, 12), v = S.view(BO), a = body(v), o = {};
    o.same = a.every((x, i) => eq(x.L, body(S.view(BO))[i].L)); o.only = [1, 3, 5, 6, 9].map((z) => { const w = { rays: v.rays, looks: v.looks.map((x, i) => (i === z ? L.of(MA) : x)) }, c = body(w); return c.map((x, i) => (eq(x.D, a[i].D) && eq(x.L, a[i].L) ? '' : i)).filter((x) => x !== '').join(); });
    o.fin = a.every((x) => x.L.every(Number.isFinite) && x.D.every(Number.isFinite)); const K = new Set(), P = new Set(); for (let i = 0; i < 200; i++) { const k = L.of({ id: (i * 7919 + 1e9).toString(16).padStart(12, '0'), look: null }); K.add(k.k); P.add(k.k + k.pal.join() + k.shift + k.flip); } o.kinds = K.size; o.all = P.size;
    o.k = Array.from({ length: 9 }, (_, look) => { const x = { ...BO, look }, s = S.view(x), c = __dj.Soul3.body(Object.assign(U.from(x, s.rays, { open: true, looks: s.looks }), { id: x.id }), hubs()); return Math.round(c.reduce((n, q) => n + q.L.length + q.D.length, 0) / 12000); }); return o;
  });
  ok(d.same && d.fin, 'stessa scheda, stesso disegno'); ok(d.only.join('|') === '1|3|5|6|9', 'un Nodo cambia solo la sua parte', d.only); ok(d.kinds === 8 && d.all === 200, 'duecento Soul, duecento aspetti diversi', [d.kinds, d.all]); ok(Math.max(...d.k) < 260, 'nessun aspetto pesa troppo (migliaia di vertici)', d.k);

  // --- a mano: clic su una zona, anteprima, scelta ---
  const px = () => E(() => { const e = document.querySelector('#amBy canvas'), q = e.getContext('2d').getImageData(0, 0, e.width, e.height).data, h = [0, 0, 0]; for (let i = 0; i < q.length; i += 4) if (q[i + 3] > 60) for (let k = 0; k < 3; k++) h[k] += q[i + k]; const t = h[0] + h[1] + h[2]; return h.map((x) => Math.round(x / t * 100)); }), at = async (i) => { const q = await E((i) => { const r = document.querySelector(`.so-p[data-i="${i}"]`).getBoundingClientRect(); return [r.x, r.y]; }, i); await p.mouse.click(...q); }, ks = () => E(() => V3.P.looks.map((x) => x.k).join(''));
  const was = await px(); await p.click('#amBy'); await p.waitForTimeout(400); await p.click('.sty-r[data-k=""] [data-sa=eye]'); await p.waitForTimeout(700); ok(await p.isHidden('.so-bk'), 'la banca non si apre da sola'); const k0 = await ks();
  await at(3); await p.waitForTimeout(200); ok(JSON.stringify(await p.$$eval('.so-bk [data-n] b', (L) => L.map((x) => x.textContent))) === JSON.stringify(['Vega Effect Node', 'Marco Effect Node', 'Bosche Effect Node', 'Spento']) && await p.isDisabled('.so-bk [data-n="1"]'), 'un clic su una zona: gli stessi Nodi di tutti, chi non ne sa niente non si sceglie');
  await p.hover('.so-bk [data-n="2"]'); await p.waitForTimeout(400); const k1 = await ks(), kept = await E(() => JSON.stringify(S.mix)); await p.mouse.move(640, 420); await p.waitForTimeout(1600); ok(k1 === k0.slice(0, 3) + '2' + k0.slice(4) && kept === '{}' && await ks() === k0, 'passandoci sopra solo quella zona si riorganizza, andando via torna com\'era', [k0, k1]);
  await p.click('.so-bk [data-n="2"]'); await p.waitForTimeout(200); await at(0); await p.waitForTimeout(200); await p.click('.so-bk button:has-text("Marco")'); await p.waitForTimeout(200); await p.keyboard.press('Escape'); ok(await p.isHidden('.so-bk') && !!await p.$('.so-box'), 'Esc chiude prima la banca'); await p.waitForTimeout(1200);
  ok(await ks() === '4' + k0.slice(1, 3) + '2' + k0.slice(4) && await E(() => S.told('')) === 'Nodi: Blend di Marco; Effect di Bosche', 'due amici, due aspetti insieme', await E(() => S.told(''))); await p.keyboard.press('Escape'); await p.waitForTimeout(1500); const now = await px(); ok(was.some((x, i) => Math.abs(x - now[i]) > 2), 'il cervellino accanto a Mixa ora cambia colori', [was, now]);
  await p.waitForTimeout(400); await p.reload(); await start(); ok(await E(() => S.told('') === 'Nodi: Blend di Marco; Effect di Bosche' && S.src(3).by === 'Bosche' && S.src(1) === null && __dj.Backup.okMeta('__styles', S.data()).mix[''][0] === S.key(S.list.find((x) => x.by === 'Marco'))), 'riaprendo resta, ed è nel backup');
  ok(await E(() => { S.power(false); const a = S.src(3); S.power(true); return a === null && S.src(3).by === 'Bosche'; }), 'Soul spenta: nessun Nodo; riaccesa tornano'); ok(await E(() => { S.remove(S.list.find((x) => x.by === 'Bosche')); return S.src(3) === null && S.told('') === 'Nodi: Blend di Marco'; }), 'tolta la Soul di un amico spariscono i suoi Nodi');
  ok(await E(() => Object.keys(S.mixOk({ '': { 0: 'x', 1: 'off', 2: '<img>|b3f7c2d19e0z', 14: 'off' }, 'a|b': { 1: 'off' }, __proto__: { 1: 'off' } })).length === 1), 'roba strana da un backup non entra');
  console.log('ERRS', errs); console.log('bad', bad + errs.length); await b.close(); process.exit(bad + errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
