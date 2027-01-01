// Effect Lab: gli switch creati dal DJ. Dati che arrivano da fuori, salvataggio e riapertura, scelta nell'Automix, e soprattutto il suono sui deck veri:
// con ognuno dei dieci effetti il vecchio è muto al drop, i bassi del nuovo sono pieni dal primo colpo e non suonano mai insieme a quelli del vecchio.
// uso: node build.js && node test/effectlab.js [cartella wav di gen_set.py] [cartella foto]
const puppeteer = require('puppeteer-core'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim'; let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log((c ? 'OK   ' : 'FAIL ') + n + (x === undefined ? '' : ' · ' + JSON.stringify(x))); };
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const errs = [];
  const open = async () => {
  const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(process.env.DIST || path.join(__dirname, '../dist/index.html')));
  await (await p.$('#fileInput')).uploadFile(...['house1', 'house2'].map(f => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every(t => t.status === 'pronto'), { timeout: 60000 });
  // brani finti sulla griglia di quelli veri: cassa su ogni beat (attacco immediato, sostegno a 60 Hz), accordo a 1500 Hz, voce a 700 Hz dove si vuole
  await p.evaluate(async () => {
    const { A, B } = __dj.decks, c = __dj.ctx;
    window.fake = async (d, name, sung) => {
      await d.load(__dj.lib.tracks.find(t => t.name.startsWith(name)), { force: true }); const f = d.buffer, sr = f.sampleRate, n = f.length, m = new Float32Array(n), v = new Float32Array(n), bl = d.a.beatLen, vb = new Float32Array(d.a.nBeats);
      for (let k = 0; k < d.a.nBeats; k++) { const s = sung(k), t0 = d.posOfBeat(k); vb[k] = s ? 1 : 0; const i0 = Math.round(t0 * sr); for (let i = 0; i < bl * sr && i0 + i < n; i++) { if (i0 + i < 0) continue; const t = i / sr; m[i0 + i] = 0.4 * Math.cos(2 * Math.PI * 60 * t) * Math.exp(-t * 5) + 0.05 * Math.sin(2 * Math.PI * 1500 * (t0 + t)); if (s) v[i0 + i] = 0.15 * Math.sin(2 * Math.PI * 700 * (t0 + t)); } }
      const x = m.map((q, i) => q + v[i]), nb = c.createBuffer(2, n, sr); nb.copyToChannel(x, 0); nb.copyToChannel(x, 1);
      const w = __dj.Stems.withVoice(nb, v); w._vb = vb; w._vg = { firstBeat: d.a.firstBeat, beatLen: bl }; d.buffer = w; d.track._hooks = []; d.a.lowBeats = d.a.lowBeats && d.a.lowBeats.map(() => 255);
    };
    // registratore esatto al campione, uno per deck
    await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(`registerProcessor('rec', class extends AudioWorkletProcessor { constructor() { super(); this.b = new Float32Array(4096); this.n = 0; this.f = 0; }
      process(I) { const x = I[0][0]; if (!this.n) this.f = currentFrame; if (x) this.b.set(x, this.n); else this.b.fill(0, this.n, this.n + 128); this.n += 128; if (this.n === 4096) { this.port.postMessage([this.f, this.b.slice()]); this.n = 0; } return true; } })`));
    window.REC = {}; for (const d of [A, B]) { const s = new AudioWorkletNode(c, 'rec', { numberOfInputs: 1, numberOfOutputs: 1 }); s.connect(c.destination); d.ch.fader.connect(s); REC[d.id] = []; s.port.onmessage = e => REC[d.id].push([e.data[0] / c.sampleRate, e.data[1]]); }
    window.cut = (id, a, z) => { const sr = c.sampleRate, o = new Float32Array(Math.round((z - a) * sr)); for (const [t, x] of REC[id]) { const k = Math.round((t - a) * sr); if (k + x.length < 0 || k > o.length) continue; for (let i = 0; i < x.length; i++) if (k + i >= 0 && k + i < o.length) o[k + i] = x[i]; } return o; };
    window.band = (x, f) => { const sr = c.sampleRate; let a = 0, b = 0, w = 0; for (let i = 0; i < x.length; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / x.length); a += h * x[i] * Math.cos(2 * Math.PI * f * i / sr); b += h * x[i] * Math.sin(2 * Math.PI * f * i / sr); w += h; } return 2 * Math.hypot(a, b) / w; };
  });
  return p; };

  const go = (p, style, sa, sb, more = {}) => p.evaluate(async (style, sa, sb, more) => {
    const { A, B } = __dj.decks, am = __dj.Automix, c = __dj.ctx, M = __dj.Moves; am.prepareNext = async () => {}; /* il brano dopo non deve caricarsi nella prova seguente */ if (am.on) am.stop(); A.pause(); B.pause(); REC.A.length = REC.B.length = 0;
    const wants = M.wants; M.wants = () => !!more.loop; await fake(A, 'house1', () => !!sa); await fake(B, 'house2', () => !!sb); M.wants = wants;
    if (more.entry) B.track.entry = more.entry;
    if (more.low) { B.a.lowBeats = B.a.lowBeats.map(() => 255); for (let k = 0; k < more.low; k++) B.a.lowBeats[k] = 0; B.a._drop = more.drop; } if (more.names) { [A.track.title, A.track.artist] = more.names[0]; [B.track.title, B.track.artist] = more.names[1]; }
    M.wants = () => !!more.loop; am.on = true; am.lead = A; A.ch.resetAuto(); A.play(null, A.posOfBeat(100)); await new Promise((r) => setTimeout(r, 300));
    if (more.fast) B.a = Object.assign({}, B.a, { bpm: A.a.bpm * more.fast, beatLen: A.a.beatLen / more.fast }); // qui e non prima: l'analisi in sottofondo può rimettere la griglia vera mentre si aspetta
    const P = am.makePlan(A, B, 'now', more.sel || style); if (!more.sel) P.style = P.duo ? P.style : style; M.wants = wants; am.plan = P; const vo = M.voiceOut; if (more.dry) M.voiceOut = (x, w) => vo.call(M, { ...x, p: { ...x.p, flow: false } }, w); am.commit(A, B, P, A.timeAtPos(A.posOfBeat(am.prepBeat(P)))); M.voiceOut = vo; const t = am.trans; window.__x = t.x.lab; const o = { s: t.tStart, u: t.bd, L: t.L, r: t.rO, style: t.style, far: t.far, own: P.own ? t.x.own : null, swapK: P.swapK, bed: !!P.bed, duo: P.duo || 0, inBeat: P.inBeat, land: P.land, drop: P.drop, cut: t.x.cut && t.x.cut.k0, loopIn: P.loopIn };
    while (c.currentTime < t.tEnd + 5 * t.bd) { await new Promise((r) => setTimeout(r, 50)); if (am.trans && c.currentTime > t.tEnd) { am.finish(); clearInterval(am.timer); am.timer = null; am._gen++; } } B.track.entry = null; am.on = false; return o; }, style, sa, sb, more);
  const lev = (p, id, a, z, f) => p.evaluate((id, a, z, f) => band(cut(id, a, z), f), id, a, z, f), db = (x) => 20 * Math.log10(x + 1e-6);
  const kick = (p, t, k, id) => lev(p, id, t.s + k * t.u, t.s + k * t.u + 0.1, 60);
  const casi = async (L, k) => { const t = Date.now(), p = await open(); for (const f of L) await f(p); await p.close(); if (process.env.TEMPI) console.log(k, ((Date.now() - t) / 1000).toFixed(0) + 's'); };
  const mk = (p, o) => p.evaluate((o) => { const q = __dj.Lab.save({ name: 'Prova', sec: 'none', fin: 'full', low: 0.5, len: 16, ...o }); return q.id; }, o);

  // un effetto sui deck: o = lo switch, more = come in mosse.js (fast = BPM lontani)
  const suona = (o, more = {}) => async (p) => {
    const nome = [o.main, o.rate, o.sec, o.fin, more.fast ? 'BPM x' + more.fast : ''].filter((x) => x !== undefined && x !== '').join(' '), id = await mk(p, o), t = await go(p, id, more.canta ? 1 : 0, 0, more), q = await p.evaluate(() => __x), E = q.E;
    if (!t || t.style !== id) return ok(nome + ': parte', false, t && t.style);
    const pieno = await kick(p, t, t.L + 3, 'B'), b = []; for (const k of [0, 1, 2]) b.push(db(await kick(p, t, t.L + k, 'B')) - db(pieno));
    const rms = (d, a, z) => p.evaluate((d, a, z) => { const x = cut(d, a, z); let e = 0, m = 0; for (const v of x) { e += v * v; m = Math.max(m, Math.abs(v)); } return [Math.sqrt(e / x.length), m]; }, d, t.s + a * t.u, t.s + z * t.u);
    const prima = await rms('A', 0, 2), dopo = await rms('A', t.L + 0.02, t.L + 3), in_ = await rms('A', t.L / 2, E - 0.1), tutto = await rms('A', 0, t.L);
    if (!more.fast) ok(nome + ': il primo colpo del drop ha tutti i bassi', b.every((x) => Math.abs(x) < 1.2), b.map((x) => +x.toFixed(1)));
    else { const v = db((await rms('B', t.L, t.L + 2))[0]) - db((await rms('B', t.L + 2, t.L + 4))[0]); ok(nome + ': dal drop il nuovo è intero', Math.abs(v) < 1.5, +v.toFixed(1)); } // qui la griglia del nuovo è finta: i colpi non cadono sui beat
    ok(nome + ': al drop il vecchio è fuori', db(dopo[0]) < (o.fin === 'tail' ? -30 : -55) && Number.isFinite(dopo[0]), +db(dopo[0]).toFixed(0));
    ok(nome + ': durante lo switch si sente, senza picchi', in_[0] > prima[0] * 0.05 && tutto[1] < 1.3, [prima[0], in_[0], tutto[1]].map((x) => +x.toFixed(3)));
    // bassi: un padrone solo
    const s = q.swapK, a0 = await kick(p, t, 0, 'A'), dopoO = s < t.L ? await kick(p, t, s + 1, 'A') : 0, primaI = s > 0 ? await kick(p, t, s - 1, 'B') : 0; ok(nome + `: bassi del vecchio via al beat ${s}, quelli del nuovo chiusi prima`, dopoO < Math.max(a0, pieno) * 0.1 && primaI < pieno * 0.1, [a0, dopoO, primaI, pieno].map((x) => +x.toFixed(4)));
    if (o.fin === 'gap') { const v = [await rms('A', t.L - 0.85, t.L - 0.15), await rms('B', t.L - 0.85, t.L - 0.15)]; ok(nome + ': il beat di vuoto è vuoto', db(v[0][0]) < -45 && db(v[1][0]) < -45, v.map((x) => +db(x[0]).toFixed(0))); }
    if (more.fast) { const sua = await lev(p, 'A', t.s + 0.1, t.s + 3 * t.u, 1500), tirata = await lev(p, 'A', t.s + 0.1, t.s + 3 * t.u, 1500 * more.fast); ok(nome + ': chi esce tiene la sua nota', sua > tirata * 2, [sua, tirata]); }
    if (more.canta) ok('la voce suona davvero in loop', q.m === 'voice', q.m);
  };

  const dati = async (p) => { const r = await p.evaluate(async () => {
      const L = __dj.Lab, FX = __dj.FX, o = {}; o.n0 = FX.length; o.strano = [null, 5, 'x', [], { main: '__proto__', sec: 'constructor', rate: 9, hi: NaN, low: '1', name: '<img src=x onerror=alert(1)>"&`' }].map((x) => JSON.stringify(L.fit(x)));
      const id = L.save({ name: 'Mio', main: 'roll' }).id; o.in = FX.some((f) => f.id === id) && [...document.querySelectorAll('#amSwitch option')].some((x) => x.value === id); o.porta = document.querySelector('#fxGrid').firstElementChild.className; o.gruppo = [...document.querySelectorAll('#fxGrid .fxh')].map((e) => e.textContent);
      const m = { lab: 1, by: 'X', fx: { ...L.card(L.get(id)), id: 'my-00000001', by: 'Amico' } }; o.msg = L.msg(m); o.falso = [L.msg({ lab: 1, fx: {} }), L.msg({ v: 1 }), L.msg(null)]; const b = L.bubble(m, false); document.body.append(b); b.querySelector('button').click(); o.preso = L.list.some((q) => q.id === 'my-00000001' && q.by === 'Amico'); b.remove();
      o.card = L.card(L.get(id)).use; const back = L.remove(id); o.via = !FX.some((f) => f.id === id); back(); o.torna = FX.some((f) => f.id === id);
      for (let i = 0; i < 40; i++) L.save({ name: 'n' + i }); o.max = L.list.length; for (const q of [...L.list]) L.remove(q.id); o.fine = FX.length; L.save({ name: 'Resta', main: 'scratch', rate: 2 }); await new Promise((r) => setTimeout(r, 300)); return o; });
    ok('dati strani: si tengono solo valori buoni, niente HTML nel nome', r.strano.every((x) => !/[<>]/.test(x) && /"main":"(loop)"/.test(x)), r.strano[4]); ok('lo switch creato entra tra gli switch e nel menu dell\'Automix', r.in && r.fine === r.n0, [r.n0, r.fine]); ok('Effect Lab è il primo, poi i tuoi', r.porta === 'lab-door' && r.gruppo[0] === 'I tuoi', r.gruppo);
    ok('da un amico: si riconosce, si prende, quello finto no', r.msg && r.msg.by === 'Amico' && r.preso && r.falso.every((x) => x === null) && r.card === undefined, r.falso); ok('togli e annulla', r.via && r.torna); ok('al massimo 24', r.max === 24, r.max);
    await p.reload(); await p.waitForFunction(() => window.__dj && __dj.Lab.list.length, { timeout: 8000 }); ok('dopo la ricarica c\'è ancora', await p.evaluate(() => __dj.Lab.list[0].name === 'Resta' && __dj.FX.some((f) => f.my && f.name === 'Resta'))); };

  const scelta = async (p) => { const r = await p.evaluate(async () => {
      const L = __dj.Lab, am = __dj.Automix, { A, B } = __dj.decks, V = { how: null, no: new Set() }, o = {}; await fake(A, 'house1', () => false); await fake(B, 'house2', () => false);
      const giri = (sel, v = V) => { let n = 0; for (let i = 0; i < 400; i++) { L._d = null; if (L.draw(sel, A, B, v, 'smart')) n++; } return n / 400; }; for (const q of [...L.list]) L.remove(q.id);
      const id = L.save({ name: 'U', main: 'echo', use: 0 }).id; o.mai = giri('random'); L.save({ ...L.get(id), use: 1 }); o.ogni = giri('random'); L.save({ ...L.get(id), use: 2 }); o.spesso = giri('auto'); o.no = giri('random', { how: null, no: new Set([id]) }); o.cuore = giri('random', { how: {}, no: new Set() }); o.scelto = giri('bassswap');
      L._d = { k: A.track.id + '>' + B.track.id, id }; am.lead = A; A.pausedPos = 0; const P = am.makePlan(A, B, 'smart', 'random'); o.P = [P.style === id, P.sel, P.L, P.own]; o.L32 = (L.save({ ...L.get(id), len: 32 }), am.makePlan(A, B, 'now', id).L); o.twin = L.twin(id); L.save({ ...L.get(id), use: 0 }); o.any = Array.from({ length: 60 }, () => am.chooseStyle('random', 0.3, false, false, { no: new Set(), yes: 'my-deadbeef' })).some((x) => !x || x.startsWith('my-')); return o; });
    ok('Mai, ogni tanto, spesso', r.mai === 0 && r.ogni > 0.05 && r.ogni < 0.22 && r.spesso > 0.2 && r.spesso < 0.5, [r.mai, r.ogni, r.spesso]); ok('pollice giù, cuore o scelta a mano vengono prima', r.no === 0 && r.cuore === 0 && r.scelto === 0); ok('nel piano: il tuo switch, la sua durata, e nel menu resta Casuale', r.P[0] && r.P[1] === 'random' && r.P[2] === 16 && !r.P[3] && r.L32 === 32, [r.P, r.L32]); ok('uno tolto o impostato su Mai non torna da solo', !r.any && r.twin === 'echo'); };

  const schermo = async (p) => {
    const foto = (n) => process.argv[3] ? p.screenshot({ path: path.join(process.argv[3], n + '.png') }) : 0; await p.setViewport({ width: 1440, height: 860 }); await p.evaluate(() => { document.querySelector('.tabs [data-tab="fx"]').click(); }); await new Promise((r) => setTimeout(r, 300)); await foto('1-riquadro');
    await p.click('.lab-door'); await p.waitForFunction(() => __dj.LabUI.cur && __dj.LabUI.cur.R, { timeout: 20000 }); await new Promise((r) => setTimeout(r, 900)); await foto('2-schermata');
    await p.click('#lab-rail [data-m="scratch"]'); await p.evaluate(() => { const n = document.querySelector('#lab-name'); n.value = 'Mano sinistra'; n.dispatchEvent(new Event('input')); }); await p.click('.lab-lb[data-k="fin"]'); await p.click('#lab-pop [data-o="tail"]'); await p.keyboard.press('Space'); await new Promise((r) => setTimeout(r, 1200)); const s1 = await p.evaluate(() => ({ S: { ...__dj.LabUI.cur.S }, play: __dj.LabUI.cur.playing, deck: __dj.decks.A.playing || __dj.decks.B.playing })); await foto('3-scratch');
    await p.click('#lab-save'); await p.click('#lab-use [data-u="2"]'); await foto('4-salva'); await p.click('#lab-pop [data-s="1"]'); const s2 = await p.evaluate(() => [__dj.Lab.list[0], __dj.Automix.fxChoice, document.querySelector('#lab-save').textContent]);
    ok('si crea, si ascolta con la barra spaziatrice senza toccare i deck, si salva', s1.S.main === 'scratch' && s1.S.fin === 'tail' && s1.play && !s1.deck && s2[0].name === 'Mano sinistra' && s2[0].use === 2 && s2[1] === s2[0].id && s2[2] === 'Salvato', [s1, s2]);
    const d = await p.evaluate(async () => { const { A, B } = __dj.decks; await fake(A, 'house1', () => false); await fake(B, 'house2', () => false); __dj.LabUI.cur.set({}); const b = document.querySelector('#lab-src [data-f="1"]'); b.click(); const t = performance.now(); while (performance.now() - t < 9000 && !(__dj.LabUI.cur.real && __dj.LabSound.src && __dj.LabSound.src.b.post && __dj.LabUI.cur.R)) await new Promise((r) => setTimeout(r, 60)); await new Promise((r) => setTimeout(r, 900)); const R = __dj.LabUI.cur.R, e = R.env.map((x) => Math.max(...x)); A.play(); await new Promise((r) => setTimeout(r, 400)); const zitto = !__dj.LabUI.cur.playing; __dj.LabUI.cur.play(); await new Promise((r) => setTimeout(r, 200)); const q = __dj.LabUI.cur.playing; A.pause(); return { on: !b.disabled, real: __dj.LabUI.cur.real, e, zitto, q }; });
    ok('si ascolta sui brani dei deck; con musica in onda e senza cuffia tace', d.on && d.real && d.e.every((x) => x > 0.01) && d.zitto && !d.q, d);
    await p.keyboard.press('Escape'); await new Promise((r) => setTimeout(r, 400)); await foto('5-tuoi'); ok('Esc chiude e libera tutto', await p.evaluate(() => !document.querySelector('.lab-ov') && !__dj.LabUI.cur && !__dj.LabSound.src && !__dj.LabOrg.gl));
  };
  const anime = async (p) => { await p.setViewport({ width: 1440, height: 860 }); const r = await p.evaluate(() => {
      const S = __dj.Styles, L = __dj.Lab, base = { v: 1, id: 'a'.repeat(12), by: 'Amico', at: 5, w: { bassswap: { 'near|-': [6, 1] } } }, o = {}; o.senza = 'fx' in S.valid(base); const q = { ...L.card(L.fit({ name: 'Onda lunga', main: 'filter' })), id: 'my-0000abcd' }, c = S.valid({ ...base, fx: [q, { id: 'x' }, null, q] }); o.n = c.fx.length; o.due = JSON.stringify(S.valid(c)) === JSON.stringify(c); o.peso = JSON.stringify(c.fx).length;
      L.save({ name: 'Mio', main: 'echo' }); o.mia = S.make().fx.map((x) => x.name); o.gal = L.inGalaxy(); S.explore(c, { mine: false, from: '7' }); return o; });
    ok('nella Soul: solo switch buoni, una volta sola, e senza niente resta com\'era', !r.senza && r.n === 1 && r.due && r.mia[0] === 'Mio' && r.peso < 260, [r.n, r.peso, r.mia]); ok('in DJ Soul: il mio, mai usato', r.gal.includes('Mio') && r.gal.includes('mai usato'));
    await new Promise((r) => setTimeout(r, 1500)); await p.click('.lab-so button'); if (process.argv[3]) await p.screenshot({ path: path.join(process.argv[3], '6-soul.png') }); ok('dalla Soul di un amico si tiene con un clic', await p.evaluate(() => { const q = __dj.Lab.list.find((x) => x.id === 'my-0000abcd'); return q && q.by === 'Amico'; })); };
  const telefono = async (p) => { for (const [n, w, h] of [['7-tel', 390, 844], ['8-tel-oriz', 844, 390]]) { await p.setViewport({ width: w, height: h, isMobile: true, hasTouch: true }); await p.evaluate(() => { __dj.LabUI.open({ name: 'Notte fonda', main: 'loop', sec: 'echo' }); }); await p.waitForFunction(() => __dj.LabUI.cur && __dj.LabUI.cur.R, { timeout: 20000 }); await new Promise((r) => setTimeout(r, 800)); if (process.argv[3]) await p.screenshot({ path: path.join(process.argv[3], n + '.png') });
      const r = await p.evaluate(() => { const B = (q) => document.querySelector(q).getBoundingClientRect(), x = B('#lab-play'), o = document.querySelector('.lab-ov'); return { x: [x.left, x.right, x.top, x.bottom].map(Math.round), larga: o.scrollWidth - o.clientWidth, sopra: ['#lab-x', '#lab-play', '#lab-save'].every((q) => { const r = B(q); return document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2).closest(q); }) }; }); ok('telefono ' + w + 'x' + h + ': Ascolta, Salva e Chiudi si toccano, niente di fuori', r.larga <= 0 && r.sopra && r.x[1] <= w && r.x[3] <= h, r); await p.evaluate(() => __dj.LabUI.cur.close()); await new Promise((r) => setTimeout(r, 300)); } };
  const M = (main, o = {}) => ({ main, rate: 1, amt: 0.6, fade: 0.3, hi: 0, mid: 0.5, ...o }), PRIMI = process.env.SOLO;
  const G = { dati: [dati], scelta: [scelta], schermo: [schermo], anime: [anime], telefono: [telefono], a: [suona(M('loop', { sec: 'echo', fin: 'gap', low: 0.75 })), suona(M('roll', { sec: 'gate' })), suona(M('backspin', { low: 1, fin: 'cut' }))], b: [suona(M('echo', { rate: 2 })), suona(M('reverb', { sec: 'filter', fin: 'tail' })), suona(M('brake', { sec: 'reverb', low: 1 }))], c: [suona(M('filter', { rate: 2 })), suona(M('scratch', { rate: 2, sec: 'echo', low: 1 })), suona(M('cut', { low: 0.25 }))], d: [suona(M('voice', { fin: 'gap' }), { canta: true }), suona(M('loop', { sec: 'echo' }), { fast: 1.2 }), suona(M('scratch', { low: 1 }), { fast: 1.2 })] };
  const q = ['a', 'b', 'c', 'd', 'schermo', 'telefono', 'scelta', 'anime', 'dati'].map((k) => [k, G[k]]).filter(([k]) => !PRIMI || PRIMI.split(',').includes(k)), work = async () => { while (q.length) { const [k, L] = q.shift(); try { await casi(L, k); } catch (e) { ok('errore nella prova', false, e.message); } } }; await Promise.all([work(), work(), work()]);
  ok('nessun errore in pagina', !errs.length, errs); await b.close(); console.log(bad ? bad + ' controlli falliti' : 'Tutto a posto'); process.exit(bad ? 1 : 0);
})();
