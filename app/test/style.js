// Automix by…: scheda senza dati privati, schede cattive respinte, il proprio stile non cambia, quello di un altro si sente, elenco, file, riapertura, backup.
// uso: node build.js && node test/style.js [cartella wav di gen_set.py] [cartella schermate]
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), os = require('os'), DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3];
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), c = await b.newContext({ viewport: { width: 1270, height: 760 }, acceptDownloads: true }), p = await c.newPage(), errs = [];
  let bad = 0; const ok = (v, n, x) => { if (!v) bad++; console.log(v ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); }, E = (f, a) => p.evaluate(f, a); p.on('pageerror', (e) => errs.push(e.message)); p.setDefaultTimeout(10000);
  const F = ['house1', 'house2', 'reg1', 'reg2', 'trap1', 'trap2'].map((f) => path.join(DIR, f + '.wav')), url = 'file://' + path.resolve(__dirname, '../dist/index.html');
  await p.goto(url); await p.setInputFiles('#fileInput', F); await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), F.length, { timeout: 90000 }); await p.click('[data-tab=automix]');

  // --- la mia scheda ---
  await p.click('#amBy'); ok((await p.textContent('.sty-r')).includes('Ancora 8 voti') && !await p.$('[data-sa=save]'), 'senza voti: dice quanti ne mancano e non si può mandare'); await p.keyboard.press('Escape'); ok(!await p.$('.sty-open'), 'Esc torna all\'Automix');
  await E(() => {
    window.S = __dj.Styles; window.V = __dj.Votes; window.vote = (L) => { V.from.clear(); V.rev++; let i = 0; for (const [st, v, n, g] of L) for (let k = 0; k < n; k++, i++) V.put('SEGRETO' + i + '.mp3|123', 'NASCOSTO' + i + '.mp3|9', { s: { [st]: v }, f: { [st]: { d: [0.01, 0.03, 0.12, 0.25][k % 4], g } }, how: null, at: i + 1 }); };
    window.CLUB = [['eqblend', 1, 8, 'club'], ['bassswap', 1, 8, 'club'], ['xfilter', 1, 6, 'club'], ['slam', -1, 3, 'club'], ['scratch', -1, 3, 'club']]; window.CUT = [['slam', 1, 8, 'rap'], ['silence', 1, 6, 'rap'], ['scratch', 1, 6, 'rap'], ['backspin', 1, 4, 'rap'], ['eqblend', -1, 4, 'rap'], ['reverb', -1, 2, 'rap']];
  });
  ok(await E(() => { vote(CUT); localStorage.setItem('mmProfile', JSON.stringify(Object.assign(JSON.parse(localStorage.mmProfile || '{}'), { name: '' }))); return S.mine() === null && S.need() === 'name'; }), 'senza nome da DJ non parte');
  const card = await E(async () => { localStorage.setItem('mmProfile', JSON.stringify(Object.assign(JSON.parse(localStorage.mmProfile), { name: 'Franz <b>' }))); document.dispatchEvent(new Event('mm:me')); await S.shrink(); await new Promise((r) => setTimeout(r, 200)); return S.mine(); });
  const s = JSON.stringify(card); ok(card.name === 'Automix by Franz <b>' && s.length < 12000 && card.photo.length > 500, 'nome, foto, sotto i 12 KB', s.length); ok(!/SEGRETO|NASCOSTO|\.mp3/.test(s) && Object.keys(card).join() === 'v,id,name,by,photo,at,n,w,len,hand,air', 'nessun titolo e nessun file dentro la scheda');

  // --- roba che arriva da fuori ---
  const evil = await E((c) => { const V2 = (o) => S.valid(Object.assign({}, c, o)), x = V2({ photo: 'javascript:alert(1)', w: { slam: { 'near|trap': [1e9, -5], '__proto__': [1, 1], 'x"><img': [3, 3] }, brutto: { 'near|trap': [5, 0] } }, len: 7, air: 1e9, hand: { inn: 'a', out: NaN, bass: 4 }, extra: '<script>', by: '\u202e' + 'x'.repeat(200) });
    const el = S.bubble(Object.assign({}, c, { by: '<img src=x onerror=window.HACK=1>' }), { from: 1 }); document.body.append(el); const img = el.querySelectorAll('img').length; el.remove();
    return { no: [null, 5, {}, [], V2({ v: 2 }), V2({ id: '../x' }), V2({ by: '  ' }), V2({ w: {} }), V2({ w: null })].map((o) => (o === null || o === 5 || !o.v ? S.valid(o) : o)).every((o) => o === null), x, img, none: V2({ air: 0 }).air, t: S.bubble({}, {}).textContent }; }, card);
  ok(evil.no, 'schede rotte respinte'); ok(evil.x.photo === '' && evil.x.w.slam['near|trap'][0] === 200 && Object.keys(evil.x.w).join() === 'slam' && Object.keys(evil.x.w.slam).length === 1 && evil.x.len === 0 && evil.x.air === 360 && !evil.x.extra && evil.x.by.length === 40 && evil.x.hand.bass === 1, 'campi strani ripuliti', evil.x); ok(evil.img === 0 && evil.none === 0 && evil.t, 'il nome non diventa codice');

  // --- come suona ---
  const r = await E(async (card) => {
    const { Automix: A, decks: { A: O, B: I }, lib, Taste, SetMemory: M } = __dj, T = lib.tracks, n = 50, res = { tv: {}, own: 0 }; const by = (x) => T.find((t) => t.name.startsWith(x)), h = (L) => { const o = {}; for (const x of L) o[x] = (o[x] || 0) + 1 / L.length; return o; }, tv = (x, y) => { x = h(x); y = h(y); return [...new Set([...Object.keys(x), ...Object.keys(y)])].reduce((s, k) => s + Math.abs((x[k] || 0) - (y[k] || 0)), 0) / 2; };
    vote(CLUB); const club = S.valid(Object.assign(S.make(), { id: 'c'.repeat(12), by: 'Marco', len: 16, air: 60 })), cut = card; const R0 = Math.random; res.club = club;
    const tr0 = A.traits, C = new Map(); A.traits = function (O, I, q) { const k = [O.track.id, I.track.id, q.m, q.L, q.inBeat].join(); if (!C.has(k)) C.set(k, tr0.call(this, O, I, q)); return C.get(k); };
    const D = { a: [], b: [], n: [] }; let L16 = 0, m1 = 0, m0 = 0;
    for (const [x, y] of [['house1', 'house2'], ['reg1', 'reg2'], ['trap1', 'trap2']]) {
      await O.load(by(x), { force: true }); await I.load(by(y), { force: true });
      const run = (cur) => { S.cur = cur; const L = []; for (let i = 0; i < n; i++) { A.lastStyle = null; A.recent = []; L.push(A.makePlan(O, I, 'smart', 'random')); } S.cur = null; return L; };
      vote([]); const a = run(club), c2 = run(cut), z = run(null); D.a.push(tv(a.map((q) => q.style), c2.map((q) => q.style))); D.n.push(tv(z.map((q) => q.style), c2.map((q) => q.style))); if (a.every((q) => q.L <= 16)) L16++; if (a[0].m <= z[0].m) m1++;
      // stesso seme: con lo stile proprio il piano non dipende da questa funzione
      vote(CUT); let sd = 5; const seed = () => { sd = 5; Math.random = () => (sd = (sd * 16807) % 2147483647) / 2147483647; }; const own = () => { seed(); const L = JSON.stringify(run(null)); Math.random = R0; return L; }; const o1 = own(); S.list = [club]; S.use(club); S.use(null); if (own() === o1) res.own++; S.list = [];
    }
    // di seguito, come in un set: non sempre lo stesso switch
    S.cur = cut; A.lastStyle = null; A.recent = []; const seq = []; for (let i = 0; i < 16; i++) { const q = A.makePlan(O, I, 'smart', 'random'); seq.push(q.style); A.lastStyle = q.style; A.recent.push(q.style); } S.cur = null; A.recent = []; A.lastStyle = null; A.traits = tr0;
    res.kinds = new Set(seq).size; res.twice = seq.some((x, i) => i && x === seq[i - 1]); res.L16 = L16; res.m = m1; const m = (L) => +(L.reduce((x, y) => x + y, 0) / L.length).toFixed(2); res.tv = { duedj: m(D.a), base: m(D.n) };
    S.cur = club; const no = new Set(['bassswap', 'eqblend', 'xfilter']); const L = []; for (let i = 0; i < 60; i++) L.push(A.chooseStyle('random', 0.01, false, false, { pace: 'fast', keyS: 1, genre: 'club', no })); res.no = L.every((x) => !no.has(x)); res.fix = A.chooseStyle('roll', 0.01, false, false, {}) === 'roll'; S.cur = null; return res;
  }, card);
  ok(r.own === 3, 'il proprio stile resta identico, prima e dopo'); ok(r.tv.duedj > 0.6 && r.tv.base > 0.35, 'due DJ diversi si sentono diversi sugli stessi brani', r.tv); ok(r.L16 === 3 && r.m === 3, 'durata dei mix e tempo in onda sono quelli della scheda'); ok(r.kinds >= 4 && !r.twice, 'in un set gli switch restano vari', r.kinds); ok(r.no && r.fix, 'i tuoi pollici giù e lo switch scelto a mano vincono');

  // --- elenco, file, chat ---
  await E(({ card, club }) => { vote(CUT); S.add(card, '4821'); S.add(club, '77'); S.changed(); }, { card, club: r.club }); await p.click('#amBy'); await p.waitForTimeout(500);
  ok((await p.$$('.sty-r')).length === 3, 'in elenco il mio e i due ricevuti'); if (SHOT) { fs.mkdirSync(SHOT, { recursive: true }); await p.screenshot({ path: path.join(SHOT, 'elenco.png') }); }
  await p.click('.sty-r:has-text("Marco") .sty-p'); ok(await E(() => S.cur && S.cur.by === 'Marco' && document.querySelector('#amSum').textContent === 'by Marco' && document.querySelector('#amBy').classList.contains('on')), 'un clic e si accende, si legge anche in Come mixa');
  const bub = await E(({ club, card }) => { const a = S.bubble(club, { from: 77 }), z = S.bubble(card, { from: '5' }), n = S.bubble(Object.assign({}, club, { at: club.at + 1e6 }), { from: 77 }), me = S.bubble(card, { mine: true }); document.body.append(a, z, n, me); const t = (x) => x.querySelector('button').textContent, o = [t(a), t(z), t(n), !!me.querySelector('button')]; z.querySelector('button').click(); o.push(t(a), t(z), S.cur.from); z.querySelector('button').click(); o.push(t(z), S.cur); n.querySelector('button').click(); o.push(t(n), S.list.filter((x) => x.by === 'Marco').length); for (const x of [a, z, n, me]) x.remove(); return o; }, { club: r.club, card });
  ok(JSON.stringify(bub) === JSON.stringify(['Spegni', 'Accendi', 'Aggiorna', false, 'Accendi', 'Spegni', '5', 'Accendi', null, 'Spegni', 1]), 'chat: accendi, spegni e aggiorna si tengono al passo', bub);
  await p.click('[data-sa=ear]'); ok(await E(() => S.trial && S.cur.id === S.id && !localStorage.getItem('mmStyle')), 'cuffia: sento la mia scheda come la sente un amico'); await p.click('[data-sa=ear]'); ok(await E(() => !S.cur && !S.trial), 'e la spengo');
  const [d] = await Promise.all([p.waitForEvent('download'), p.click('[data-sa=save]')]), f = path.join(os.tmpdir(), 'mm-style-' + Date.now() + '.automix'); await d.saveAs(f); ok(/^Automix by .*\.automix$/.test(d.suggestedFilename()), 'si salva il file', d.suggestedFilename());
  await p.setInputFiles('#styFile', f); await p.waitForFunction(() => S.cur && S.cur.from === ''); fs.writeFileSync(f, 'non è una scheda'); await p.setInputFiles('#styFile', f); await p.waitForTimeout(200); ok(await E(() => S.list.length === 4 && S.cur.from === ''), 'il file si riapre; uno rotto non cambia niente');
  await p.click('.sty-r:has-text("Marco") .sty-p'); const x = '.sty-r:has-text("Marco") [data-sa=rm]';
  for (const w of [1270, 1536]) { await p.setViewportSize({ width: w, height: 760 }); ok(await E(() => { const T = document.querySelector('#tab-automix'); S.toggle(false); const b = [...document.querySelectorAll('.am-go button')].map((x) => x.getBoundingClientRect()), l = document.querySelector('.am-golbl'), was = l.textContent, z = T.getBoundingClientRect(); l.textContent = 'Riprendi Automix'; const fit = l.getBoundingClientRect().right <= document.querySelector('#amToggle').getBoundingClientRect().right - 3; l.textContent = was; S.toggle(true); for (const a of S.pane.getAnimations()) a.finish(); return fit && b[2].right <= z.right - 13 && T.scrollWidth <= T.clientWidth; }), 'niente esce dal pannello a ' + w); }

  // --- riapertura, backup, togli ---
  const bk = await E(() => { const B = __dj.Backup, ok = B.okMeta('__styles', { id: S.id, list: [...S.list, { v: 1, by: '<x>' }] }); return [ok.list.length, S.list.length, B.okLs('mmStyle', localStorage.mmStyle) === localStorage.mmStyle, B.okLs('mmStyle', '"><img|x')]; }); ok(bk[0] === bk[1] && bk[2] && bk[3] === null, 'backup: tiene le schede buone', bk);
  await p.reload(); await p.waitForFunction(() => window.__dj && __dj.Styles.cur); ok(await E(() => { window.S = __dj.Styles; return S.cur.by === 'Marco' && S.list.length === 4; }), 'riaprendo resta acceso quello di prima');
  await p.click('[data-tab=automix]'); await p.click('#amBy'); await p.click(x); ok(await E(() => S.list.length === 4), 'per togliere si chiede conferma'); await p.click(x); ok(await E(() => S.list.length === 3 && !S.cur), 'tolto quello acceso torna il mio stile');
  if (fs.existsSync(f)) fs.unlinkSync(f); console.log('ERRS', errs); console.log('bad', bad + errs.length); await b.close(); process.exit(bad + errs.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
