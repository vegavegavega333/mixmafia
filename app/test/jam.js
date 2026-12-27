// B2B a quattro deck, su due PC con librerie diverse: deck C e D del socio, comandi in tutti e due i versi, libreria e file
// da PC a PC, coda in comune, Automix che passa A, B, C, D e di nuovo A con i due PC che partono nello stesso istante.
// uso: node test/jam.js [cartellaBrani]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms)), DIR = process.argv[2] || '/tmp/sim', PORT = 9000 + Math.floor(Math.random() * 90);
(async () => {
  const srv = spawn('node', [path.join(__dirname, 'fake_rt.mjs'), String(PORT)], { stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((r) => srv.stdout.once('data', r));
  process.on('exit', () => srv.kill()); const errs = [], fails = [], ok = (c, m) => { console.log((c ? 'OK  ' : 'FAIL') + ' ' + m); if (!c) fails.push(m); };
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
  const all = fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).map((f) => path.join(DIR, f));
  const AV = fs.readFileSync(path.join(__dirname, '../src/avatars.js'), 'utf8').match(/data:image\/[^"]+/g); // una foto per uno: quelle a caso ogni tanto sono uguali
  const pc = async (name, files) => {
    const p = await (await b.createBrowserContext()).newPage(); p.on('pageerror', (e) => errs.push(name + ': ' + e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errs.push(name + ': ' + m.text()); });
    await p.evaluateOnNewDocument((port, name, photo) => { if (location.protocol !== 'http:') return; localStorage.setItem('mm_rt', `ws://127.0.0.1:${port}/socket`); localStorage.setItem('mmProfile', JSON.stringify({ name, photo, dirty: true })); }, PORT, name, AV[name === 'Vega' ? 0 : 1]);
    await p.evaluateOnNewDocument(() => { const R = window.RTCPeerConnection; window.__pc = []; window.RTCPeerConnection = function (...a) { const c = new R(...a); __pc.push(c); return c; }; window.RTCPeerConnection.prototype = R.prototype; }); // per far cadere il collegamento
    await p.setViewport({ width: 1536, height: 730 }); await p.goto(`http://127.0.0.1:${PORT}/app`); await (await p.$('#fileInput')).uploadFile(...files);
    await p.waitForFunction((n) => __dj.lib.tracks.length === n && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 150000, polling: 300 }, files.length); return p;
  };
  const [H, G] = await Promise.all([pc('Vega', all.slice(0, 4)), pc('Marco', all.slice(4, 8))]);
  const wf = (p, fn, ms = 6000, ...a) => p.waitForFunction(fn, { timeout: ms, polling: 50 }, ...a).then(() => true, () => false), css = (p, q, k) => p.evaluate((q, k) => getComputedStyle(document.querySelector(q))[k], q, k);
  const alt = await H.evaluate(() => document.querySelector('.console').offsetHeight);
  for (const [p, k] of [[H, 'bHost'], [G, 'bJoin']]) { await p.click('.tabs [data-tab="connect"]'); await p.click('.cn-b2b summary'); await p.type('#bbCode', '1234'); await p.click(`[data-cn="${k}"]`); await sleep(300); }
  ok(await wf(G, () => __dj.B2B.state.link === 'direct' && __dj.decks.D, 10000) && await wf(H, () => __dj.decks.D), 'collegati, quattro deck su tutti e due');
  ok(/Marco/.test(await H.evaluate(() => document.querySelector('#jamWho').textContent)) && await H.evaluate(() => document.querySelector('#deckC .mm-av').innerHTML !== document.querySelector('#deckA .mm-av').innerHTML), 'nome del socio in alto, foto diverse sui miei deck e sui suoi');
  ok(await css(H, '#deckC .badge', 'borderColor') === 'rgb(52, 208, 138)' && await css(H, '#deckD .badge', 'borderColor') === 'rgb(255, 212, 59)', 'C verde, D giallo');
  ok(!await H.evaluate(() => /Fai uscire/.test(document.body.textContent)), 'c\'è solo "Chiudi la jam"');

  // libreria del socio
  ok(await wf(H, () => { const x = document.querySelector('#sideNav [data-lv=b2b]'); return x && /Marco.*4/.test(x.textContent); }), 'la libreria di Marco compare di lato');
  await H.evaluate(() => document.querySelector('#sideNav [data-lv=b2b]').click());
  const names = await H.evaluate(() => [...document.querySelectorAll('#libBody tr.trk')].map((r) => r.children[1].title)), his = await G.evaluate(() => __dj.lib.tracks.map((t) => t.title));
  ok(names.length === 4 && names.every((n) => his.includes(n)), 'i brani di Marco si sfogliano: ' + names.join(', '));
  // lasciato con il mouse sul mio deck: il file arriva qui (il tasto A lo manderebbe su un deck di Marco)
  await H.evaluate(() => { const D = new DataTransfer(); D.setData('text/x-track', document.querySelector('#libBody tr.trk').dataset.id); document.querySelector('#deckA').dispatchEvent(new DragEvent('drop', { dataTransfer: D, bubbles: true, cancelable: true })); });
  ok(await wf(H, () => { const d = __dj.decks.A; return d.track && d.track.peer && d.buffer && d.a && d.a.wave; }, 20000), 'un brano di Marco arriva sul mio deck A con la sua analisi');
  const same = await H.evaluate(() => ({ t: __dj.decks.A.track.title, dur: __dj.decks.A.buffer.duration, bpm: __dj.decks.A.a.bpm, n: __dj.lib.tracks.length })), src = await G.evaluate((t) => { const x = __dj.lib.tracks.find((x) => x.title === t); return { bpm: x.a.bpm, dur: x.a.duration }; }, same.t);
  ok(Math.abs(same.dur - src.dur) < 0.05 && same.bpm === src.bpm && same.n === 4, `stesso file e stessa griglia (${same.t}), la mia libreria non cambia`);
  await H.evaluate(() => __dj.decks.A.play()); await sleep(600);
  ok(await H.evaluate(() => __dj.decks.A.ch.level()) > 0.001, 'e suona davvero');

  // stato: C di Marco = A di Vega
  ok(await wf(G, () => { const c = __dj.decks.C; return c.playing && c.a && c.a.wave && c.wave._k !== 'e' + c.waveSz.w; }), 'Marco lo vede suonare sul suo deck C, con onda e griglia');
  const now = (p, id) => p.evaluate((id) => { const d = __dj.decks[id], c = __dj.B2B.core, ct = d.ch.fader.context.currentTime; return { pos: d.posAt(ct), at: c.epochOf(ct), loc: c.local(0) }; }, id);
  let e = 0; for (let i = 0; i < 5; i++) { const h = await now(H, 'A'), g = await now(G, 'C'); e = Math.max(e, Math.abs((g.pos - h.pos) * 1000 - (g.at - (h.at + g.loc)))); await sleep(130); }
  ok(e < 25, `la posizione che vede Marco è quella vera (scarto massimo ${e.toFixed(1)} ms)`);

  // comandi di Marco sul deck di Vega
  await G.evaluate(() => { __dj.decks.C.el.querySelectorAll('.pad')[0].click(); __dj.decks.C.el.querySelector('.loopcar .hsel').click(); });
  ok(await wf(H, () => __dj.decks.A.loop && __dj.decks.A.hot[0] != null), 'Marco mette un hot cue e un loop sul deck di Vega');
  ok(await wf(G, () => __dj.decks.C.loop && __dj.decks.C.el.querySelector('.pad').classList.contains('set')), 'e li vede accesi da lui');
  await G.evaluate(() => { __dj.decks.C.el.querySelector('.loopcar .hsel').click(); const k = document.querySelector('.ch[data-ch=C] [data-k=low]'); k.dispatchEvent(new WheelEvent('wheel', { deltaY: 100, bubbles: true, cancelable: true })); const f = document.querySelector('.ch[data-ch=C] .fader'); f.value = 0.5; f.oninput(); });
  ok(await wf(H, () => !__dj.decks.A.loop && Math.abs(document.querySelector('.ch[data-ch=A] .fader').value - 0.5) < 0.01 && +document.querySelector('.ch[data-ch=A] [data-k=low]').dataset.v < 0), 'toglie il loop, muove bassi e volume');
  await H.evaluate(() => { const f = document.querySelector('.ch[data-ch=A] .fader'); f.value = 0.85; f.dispatchEvent(new Event('input')); });
  ok(await wf(G, () => Math.abs(document.querySelector('.ch[data-ch=C] .fader').value - 0.85) < 0.01), 'il fader di Vega si muove anche da Marco');
  await G.evaluate(() => __dj.decks.C.el.querySelector('.fxcar .hnext').click());
  const fx = await H.evaluate(() => new Promise((r) => setTimeout(() => r(document.querySelector('#deckA .fxcar .hsel .hn').textContent), 500))); ok(await wf(G, (x) => __dj.decks.C.el.querySelector('.fxcar .hsel .hn').textContent === x, 3000, fx), 'effetto cambiato uguale su tutti e due: ' + fx);
  await G.evaluate(() => { const b = __dj.decks.C.el.querySelector('.fxcar .hsel'); b.dispatchEvent(new PointerEvent('pointerdown', { button: 0, pointerId: 1, bubbles: true })); });
  ok(await wf(H, () => document.querySelector('#deckA .fxcar .hsel').classList.contains('on')), 'effetto tenuto premuto da lontano: si accende'); await sleep(500);
  await G.evaluate(() => __dj.decks.C.el.querySelector('.fxcar .hsel').dispatchEvent(new PointerEvent('pointerup', { button: 0, pointerId: 1, bubbles: true })));
  ok(await wf(H, () => !document.querySelector('#deckA .fxcar .hsel').classList.contains('on')), 'e lasciandolo si spegne');
  await G.evaluate(() => __dj.decks.D.load(__dj.lib.tracks[0]));
  ok(await wf(H, () => { const d = __dj.decks.B; return d.buffer && d.track.peer; }, 15000), 'Marco carica un suo brano sul deck B di Vega');
  await G.evaluate(() => __dj.decks.D.el.querySelector('.play').click()); ok(await wf(H, () => __dj.decks.B.playing), 'e lo fa partire'); await G.evaluate(() => __dj.decks.D.el.querySelector('.play').click()); ok(await wf(H, () => !__dj.decks.B.playing), 'e lo ferma');
  await H.evaluate(() => __dj.Jam.set('ctl', false)); await sleep(500); const was = await H.evaluate(() => __dj.decks.A.playing); await G.evaluate(() => __dj.decks.C.el.querySelector('.play').click()); await sleep(400);
  ok(await H.evaluate(() => __dj.decks.A.playing) === was, 'con "Il socio può usare i miei deck" spento non risponde'); await H.evaluate(() => __dj.Jam.set('ctl', true));

  // un tasto premuto da Marco torna acceso sul suo schermo quasi subito
  const lag = []; for (let i = 0; i < 6; i++) lag.push(await G.evaluate(() => new Promise((r) => { const d = __dj.decks.C, was = d.playing, t = performance.now(); d.el.querySelector('.play').click(); const f = () => (d.playing !== was ? r(performance.now() - t) : performance.now() - t > 2000 ? r(2000) : setTimeout(f, 2)); f(); })).then((x) => sleep(160).then(() => x)));
  lag.sort((a, b) => a - b); ok(lag[3] < 200, `Play sul deck del socio: risposta in ${lag[3].toFixed(0)} ms`);

  // brani del socio presi in anticipo: messo in coda, arriva da solo; se l'invio si blocca a metà riprende da lì
  await G.evaluate(() => { const ch = __dj.B2B.core.bulk, s = ch.send.bind(ch); let n = 0; window.__heads = []; ch.send = (d) => { if (typeof d === 'string') { const h = JSON.parse(d); if (h.kind === 'file') { __heads.push(h); if (h.from) ch.send = s; } } else if (++n > 80) return; s(d); }; });
  const pre = await H.evaluate(() => { const t = __dj.Jam.shelf.list.find((x) => !x.file); __dj.B2B.addTrack(t); return t.key; });
  ok(await wf(H, () => /Arriva da Marco · \d+%/.test((document.querySelector('#bbJam .bb-get') || {}).textContent || ''), 5000), 'in coda si vede quanto manca al brano del socio');
  ok(await wf(H, (k) => { const t = __dj.Jam.byKey(k); return t.file && t.a && t.a.wave; }, 15000, pre), 'il brano in coda arriva prima che serva');
  const heads = await G.evaluate(() => __heads.map((h) => [h.from, h.size])), sum = (p) => p.evaluate(async (k) => { const u = await crypto.subtle.digest('SHA-256', await __dj.Jam.byKey(k).file.arrayBuffer()); return [...new Uint8Array(u)].join(); }, pre);
  ok(heads.length === 2 && heads[1][0] > 1e6, `invio bloccato: riprende da ${(heads[1] ? heads[1][0] / 1e6 : 0).toFixed(1)} MB invece che da capo`); ok(await sum(H) === await sum(G), 'e il file è identico');
  // cade il collegamento a metà di un file: si rifà da solo e il brano riprende
  await G.evaluate(() => { const ch = __dj.B2B.core.bulk, s = ch.send.bind(ch); let n = 0; ch.send = (d) => { if (typeof d !== "string" && ++n > 40) return; s(d); }; });
  await H.evaluate(() => { window.__t = __dj.Jam.shelf.list.find((x) => !x.file); window.__r = 0; __dj.Jam.pull(__t).then(() => { __r = 1; }, () => { __r = -1; }); }); await sleep(700);
  await G.evaluate(() => __pc.forEach((c) => c.close())); ok(await wf(H, () => __r, 25000) && await H.evaluate(() => __r === 1 && __dj.B2B.state.link === 'direct'), 'collegamento caduto a metà brano: si rifà da solo e il brano arriva'); if (fails.length) for (const p of [H, G]) console.log('     ', JSON.stringify(await p.evaluate(() => [__dj.B2B.state.link, !!__dj.B2B.core.bulk, window.__r, __pc.map((c) => c.connectionState)])));
  await H.evaluate(() => { for (const x of __dj.B2B.state.jam.slice()) __dj.B2B.jamDo({ op: 'rm', j: x.j }); }); await sleep(200);

  // Automix in due con la coda: Vega ne mette uno, Marco due, poi Vega; poi due a testa
  await H.evaluate(() => { __dj.decks.A.pause(); }); const add = (p, i) => p.evaluate((i) => __dj.Automix.add(__dj.lib.tracks[i]), i);
  await add(H, 1); await sleep(200); await add(G, 1); await sleep(200); await add(G, 2); await sleep(200); await add(H, 2); await sleep(300);
  const qs = await Promise.all([H, G].map((p) => p.evaluate(() => __dj.B2B.state.jam.map((x) => x.title).join())));
  ok(qs[0] === qs[1] && qs[0].split(',').length === 4, 'una coda sola: ' + qs[0]);
  for (const p of [H, G]) await p.evaluate(() => { document.querySelector('#amLen').value = '8'; });
  await H.evaluate(() => __dj.Automix.start()); await sleep(1500); await G.evaluate(() => __dj.Automix.start());
  ok(await G.evaluate(() => __dj.Automix.lead && __dj.Automix.lead.remote && !__dj.decks.A.playing), 'Marco accende l\'Automix e si mette in fila senza far partire niente');
  // Marco aveva lasciato giù volume, bassi e filtro dei suoi deck
  await G.evaluate(() => { for (const d of ['A', 'B']) { __dj.Midi.cont('fader', __dj.decks[d], d, 0); __dj.Midi.cont('low', __dj.decks[d], d, 0); __dj.Midi.cont('filter', __dj.decks[d], d, 0.9); } });
  const seq = [], drift = [], shares = []; let seen = null, both = 0, silent = 0, light = 0;
  for (let t0 = Date.now(); seq.length < +(process.env.N || 7) && Date.now() - t0 < 150000;) {
    const s = (p) => p.evaluate(() => { const A = __dj.Automix, O = A.lead, tr = A.trans, c = __dj.B2B.core; if (A.on && A.plan && !tr && O && !O.remote && A.plan.mode !== 'now' && O.beatOf(O.pos) > 6) A.mixNow(); return { lead: O && O.id, mix: tr && { o: tr.O.id, i: tr.I.id, s: tr.style, sh: tr.shared, at: c.epochOf(tr.tStart), loc: c.local(0) }, t: O && O.track && O.track.title, on: ['A', 'B'].filter((k) => __dj.decks[k].playing && __dj.decks[k].ch.autoGain.gain.value > 0.02).length, see: !!__dj.Jam.trans, edge: document.querySelectorAll('.deck.jd .mo-edge').length }; });
    const [h, g] = await Promise.all([s(H), s(G)]);
    if (h.mix && g.mix && h.mix.sh && g.mix.sh) shares.push([h.mix.sh, g.mix.sh]);
    if (h.mix && g.mix && h.mix.i !== seen) { seen = h.mix.i; drift.push(Math.abs(h.mix.at - (g.mix.at + h.mix.loc))); }
    if (!h.mix && !g.mix && h.lead && (!seq.length || seq[seq.length - 1].id !== h.lead)) seq.push({ id: h.lead, t: h.t, g: g.lead, at: Date.now() });
    else if (!h.mix && !g.mix && seq.length && h.lead === seq[seq.length - 1].id && Date.now() - seq[seq.length - 1].at < 1500) seq[seq.length - 1].g = g.lead; // lo stato dell'altro arriva qualche decimo dopo
    if ((g.see && g.edge) || (h.see && h.edge)) light++;
    if (h.on && g.on && !h.mix && !g.mix) { both++; if (both < 8) console.log('     insieme', JSON.stringify([h, g])); } if (!h.on && !g.on && !h.mix && !g.mix) silent++; // dentro lo switch la pausa può essere voluta (Pausa e drop)
    await sleep(120);
  }
  const mir = { A: 'C', B: 'D', C: 'A', D: 'B' }, tt = await Promise.all([H, G].map((p) => p.evaluate(() => __dj.lib.tracks.map((t) => t.title))));
  console.log('     ' + seq.map((x) => x.id + '=' + x.g + ' ' + x.t).join('  >  '));
  const mine = (x) => 'AB'.includes(x.id);
  ok(seq.length === 7 && seq.every((x) => mir[x.id] === x.g), 'i due PC sono sempre d\'accordo su chi è in onda');
  ok(seq.slice(1, 5).map((x) => x.t).join() === [tt[0][1], tt[1][1], tt[1][2], tt[0][2]].join() && [1, 2, 3, 4].map((i) => (mine(seq[i]) ? 'V' : 'M')).join('') === 'VMMV', 'la coda comanda: ogni brano suona sul PC di chi l\'ha messo');
  ok(await G.evaluate(() => ['A', 'B'].every((d) => { const q = (k) => document.querySelector(`.ch[data-ch=${d}] ${k}`); return +q('.fader').value > 0.8 && +q('[data-k=low]').dataset.v === 0 && +q('[data-k=filter]').dataset.v === 0; })), 'i deck di Marco erano rimasti bassi: si riaprono prima che tocchi a loro');
  ok(seq.every((x, i) => !i || x.id !== seq[i - 1].id), 'mai due volte lo stesso deck di fila');
  console.log('     distanza tra i due PC all\'inizio degli switch (ms):', drift.map((x) => x.toFixed(1)).join(' '));
  ok(shares.length && shares.every(([a, b]) => a === b), 'le frequenze si dividono allo stesso modo sui due PC');
  // qui i brani hanno BPM lontani: chi entra parte da solo sul suo drop. Che le casse restino insieme lo controlla jam_fase.js
  ok(drift.length >= 3 && Math.max(...drift) < 60, 'gli switch partono insieme sui due PC');
  ok(both <= 2 && silent <= 2, `mai due musiche scollegate e mai silenzio (${both}, ${silent})`);
  ok(light > 5, 'lo switch tra due deck del socio si vede anche da me, con la luce che passa da C a D');
  ok(await H.evaluate(() => __dj.B2B.state.jam.every((x) => x.played)), 'brani della coda segnati come suonati');

  // libreria non condivisa e chiusura
  await G.evaluate(() => { __dj.Automix.stop(); __dj.Jam.set('share', false); }); ok(await wf(H, () => document.querySelector('#jamLib [data-lv=shared]').parentNode.hidden && /non condivide/.test(document.querySelector('.jl-h').textContent), 7000), 'Marco non condivide più: la sua libreria sparisce');
  await H.evaluate(() => { __dj.Automix.stop(); document.querySelector('.tabs [data-tab="connect"]').click(); document.querySelector('[data-cn="bLeave"]').click(); }); await sleep(600);
  ok(await H.evaluate((h) => !document.body.classList.contains('b2b-on') && Math.abs(document.querySelector('.console').offsetHeight - h) < 3 && !document.querySelector('#deckC').offsetParent, alt), 'chiusa la jam tornano i due deck di sempre'); ok(await wf(G, () => !document.body.classList.contains('b2b-on')), 'anche da Marco');
  if (errs.length) { console.log(errs); fails.push('errori'); }
  console.log(fails.length ? 'FALLITI ' + fails.length : 'TUTTO OK'); await b.close(); srv.kill(); process.exit(fails.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
