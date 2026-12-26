// MixMafia suonata dal telefono: node test/phone.js [cartella brani]  (prima: node build.js). SHOT=cartella salva le schermate.
// Viste, tasti raggiungibili col dito, due dita insieme, cursori che non saltano, brano caricato dalla libreria. Poi: sul computer non deve cambiare nulla.
const { chromium } = require('playwright'), path = require('path'), fs = require('fs'), assert = require('assert');
const DIR = process.argv[2] || '/tmp/sim', PAGE = 'file://' + path.resolve(__dirname, '../dist/index.html'), bad = [];
const ok = (c, m) => { console.log(c ? 'ok ' : 'NO ', m); if (!c) bad.push(m); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const c = await b.newContext({ viewport: { width: 800, height: 360 }, screen: { width: 800, height: 360 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 }), p = await c.newPage();
  p.on('pageerror', (e) => ok(false, 'errore nella pagina: ' + e.message)); await p.goto(PAGE); await p.waitForFunction(() => window.__dj && document.querySelector('.ph-start'));
  const cdp = await c.newCDPSession(p), W = (ms) => new Promise((r) => setTimeout(r, ms)), shot = (n) => process.env.SHOT && p.screenshot({ path: path.join(process.env.SHOT, n + '.png') });
  const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map((q, i) => ({ x: q[0], y: q[1], id: q[2] ?? i })) });
  const mid = (s) => p.evaluate((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, s);
  const st = () => p.evaluate(() => ({ A: __dj.decks.A.playing, B: __dj.decks.B.playing, fa: +document.querySelector('.ch[data-ch=A] .fader').value, x: +document.querySelector('#xfader').value, low: +document.querySelector('.ch[data-ch=B] [data-k=low]').dataset.v, hotA: __dj.decks.A.hot[0] }));
  const go = async (k) => { await p.tap('#phMenu'); await W(380); await p.tap(`#phNav [data-v=${k}]`); await W(380); };
  ok(await p.evaluate(() => !/Trascina/.test(document.querySelector('.console').innerText + document.querySelector('.emptyicon').parentNode.innerText)), 'niente inviti a trascinare'); process.env.SHOT && await (async () => { await p.tap('.ph-start .primary'); await W(500); await shot('vuoto'); await p.reload(); await p.waitForSelector('.ph-start'); })();
  await p.setInputFiles('#fileInput', fs.readdirSync(DIR).filter((f) => /\.wav$/.test(f)).slice(0, 4).map((f) => path.join(DIR, f)));
  await p.tap('.ph-start .primary'); ok(!await p.$('.ph-start'), 'Inizia chiude la schermata iniziale');
  await p.waitForFunction(() => __dj.lib.tracks.length === 4 && __dj.lib.tracks.every((t) => t.a), null, { timeout: 90000 });
  await p.tap('#deckB .disc'); await W(300); ok(await p.isVisible('#libBody') && !await p.isVisible('#deckB'), 'deck vuoto: toccandolo si sceglie il brano'); await go('mix');
  // dalla libreria ai deck con un tocco
  await go('lib');
  for (const [r, k] of [[1, 'A'], [2, 'B']]) await p.tap(`#libBody tr.trk:nth-child(${r}) [data-act=${k}]`);
  await p.waitForFunction(() => __dj.decks.A.buffer && __dj.decks.B.buffer && __dj.decks.A.a && __dj.decks.B.a); ok(true, 'brani caricati dalla libreria');
  const pos = () => p.evaluate(() => document.querySelector('#libBody tr.trk:nth-child(3) [data-act=A]').getBoundingClientRect().left);
  const x0 = await pos(); await p.tap('#libBody tr.trk:nth-child(3) td:nth-child(2)'); await W(200); ok(x0 === await pos(), 'il tasto A non si sposta quando la riga è scelta'); await shot('libreria'); ok(await p.evaluate(() => { const m = document.querySelector('#lvMatch span').getBoundingClientRect(), a = document.querySelector('.lvd').getBoundingClientRect(); return m.right <= a.left; }), 'Abbinati: la scritta non finisce sotto i tasti A e B');
  await go('mix');
  await p.tap('#deckA .play'); await W(150); ok((await st()).A, 'play: un tocco, una volta sola');
  // elenco di effetti e roll: esce ritoccando la linguetta aperta e resta dentro il suo deck
  const inside = () => p.evaluate(() => { const r = document.querySelector('.fxpop').getBoundingClientRect(), d = document.querySelector('#deckA').getBoundingClientRect(), b = [...document.querySelectorAll('.fxpop-l button')]; return r.left >= d.left - 1 && r.top >= d.top - 1 && r.right <= d.right + 1 && r.bottom <= d.bottom + 1 && b.every((x) => { const q = x.getBoundingClientRect(); return q.height >= 34 && q.bottom <= d.bottom && x.scrollWidth <= x.clientWidth + 1; }); });
  await p.tap('#deckA [data-p=fx]'); await W(200); ok(!await p.isVisible('.fxpop'), 'la linguetta Effetti apre solo i suoi comandi'); await p.tap('#deckA [data-p=fx]'); await W(350); ok(await p.isVisible('.fxpop') && await inside(), 'ritoccata mostra tutti gli effetti, dentro il deck'); await shot('effetti');
  await p.tap('.fxpop-l button:nth-child(5)'); ok(!await p.isVisible('.fxpop') && await p.evaluate(() => __dj.Hands.S.A.fx.sel) > 0, 'scelto un effetto si chiude'); await p.tap('#deckA [data-p=loop]'); await p.tap('#deckA [data-p=loop]'); await W(350); ok(await inside(), 'lo stesso per i roll'); await p.tap('#deckB .title'); await W(100); ok(!await p.isVisible('.fxpop'), 'toccando fuori si chiude'); await go('mix').catch(() => {});
  await p.tap('#deckA [data-p=pitch]'); ok((await p.evaluate(() => { const b = document.querySelector('#deckA .bpmback').getBoundingClientRect(), v = document.querySelector('#deckA .pitchv').getBoundingClientRect(); return b.width >= 40 && b.height >= 40 && v.height > 8 && v.right <= b.left; })), 'Pitch: BPM originale a misura di dito e valore in vista'); await p.tap('#deckA [data-p=cue]');
  // un dito tiene il fader di A, l'altro preme play su B
  const f = await mid('.ch[data-ch=A] .fd'), pb = await mid('#deckB .play'), v0 = (await st()).fa;
  await touch('touchStart', [[...f, 1]]); await W(40); ok(Math.abs((await st()).fa - v0) < 1e-6, 'toccare il fader non lo fa saltare');
  await touch('touchStart', [[...f, 1], [...pb, 2]]); await W(60); await W(120); ok((await st()).B, 'play su B con un dito fermo sul fader di A');
  await touch('touchMove', [[f[0], f[1] + 50, 1], [...pb, 2]]); await W(60); const v1 = (await st()).fa; ok(v1 < v0 - 0.15 && v1 > 0.05, `il fader segue il dito (${v0} > ${v1.toFixed(2)})`); await touch('touchEnd', []);
  // due cursori insieme: crossfader e bassi di B
  const xf = await mid('.xfade'), lo = await mid('.ch[data-ch=B] .kw:nth-child(4)');
  await touch('touchStart', [[...xf, 1], [...lo, 2]]); await touch('touchMove', [[xf[0] + 40, xf[1], 1], [lo[0], lo[1] + 45, 2]]); await W(80); await touch('touchEnd', []); let s = await st();
  ok(s.x > 0.65 && s.low < -0.4, `crossfader e bassi insieme (${s.x.toFixed(2)}, ${s.low.toFixed(2)})`);
  // righe che cambiano e hot cue
  await p.tap('#deckA [data-p=cue]'); await p.tap('#deckA .pad'); await W(150); ok((await st()).hotA != null, 'hot cue messo');
  await p.tap('#deckA [data-p=pitch]'); await p.tap('#deckA .dmoreb'); await W(150); await p.tap('#deckA [data-hc="0"]'); await W(100); ok((await st()).hotA == null, 'hot cue cancellato dalle regolazioni'); await shot('regolazioni'); await p.tap('#waves'); await W(100); ok(!await p.isVisible('#deckA .dmore'), 'le regolazioni si chiudono toccando fuori');
  await p.evaluate(() => document.fullscreenElement && document.exitFullscreen()); await W(300); await p.tap('#phMenu'); await W(380); ok(await p.isVisible('#phNav [data-v=full]'), 'uscendo dallo schermo intero compare il tasto per rientrare');
  // menu: ogni funzione ha icona e nome, si tocca bene e, chiuso, lascia i deck al centro
  await shot('menu'); const menu = await p.evaluate(() => [...document.querySelectorAll('#phNav .ph-g button')].map((b) => { const r = b.getBoundingClientRect(), s = b.querySelector('span'); return { k: b.dataset.v, ok: !!b.querySelector('svg') && r.width >= 44 && r.height >= 44 && s.scrollWidth <= b.clientWidth }; }));
  ok(menu.length === 11 && menu.every((x) => x.ok), 'menu: undici voci con icona e nome ' + menu.filter((x) => !x.ok).map((x) => x.k)); await touch('touchStart', [[760, 200, 1]]); await touch('touchEnd', []); await W(380); ok(await p.evaluate(() => !document.documentElement.classList.contains('ph-open')), 'toccando fuori il menu si chiude');
  const q0 = await p.evaluate(() => document.querySelector('#quantize').classList.contains('on')); await go('quant'); ok(await p.evaluate((q) => document.querySelector('#quantize').classList.contains('on') !== q && document.documentElement.classList.contains('ph-open'), q0), 'Quantize si cambia dal menu, che resta aperto'); await p.tap('#phNav [data-v=quant]'); await p.tap('#phShut'); await W(380);
  // cuffia: i comandi si aprono in una riga loro
  await go('hp'); await shot('cuffia'); ok(await p.evaluate(() => { const R = (s) => document.querySelector(s).getBoundingClientRect(), h = R('#hpBar'); return h.height > 30 && h.top >= R('#waves').bottom && h.bottom <= R('.console').top && R('.console').bottom <= innerHeight; }), 'cuffia: la riga non copre onde e deck'); await p.tap('#hpBtn'); await W(300);
  // niente fuori posto, tasti abbastanza grandi
  for (const [w, h] of [[667, 375], [740, 320], [780, 300], [800, 360], [844, 390], [915, 412]]) {
    await p.setViewportSize({ width: w, height: h });
    for (const pg of ['cue', 'loop', 'fx', 'stem', 'pitch']) {
      await p.tap(`#deckA [data-p=${pg}]`); await p.tap(`#deckB [data-p=${pg}]`); await W(60);
      const o = await p.evaluate(() => {
        const out = [], R = (e) => e.getBoundingClientRect(), mx = R(document.querySelector('.mixer')); if (Math.abs(mx.left + mx.width / 2 - innerWidth / 2) > 1) out.push('mixer non al centro'); const vis = (e) => { const r = R(e); return r.width > 0 && r.height > 0; };
        for (const box of document.querySelectorAll('.deck,.mixer')) { const q = R(box); if (q.bottom > innerHeight || q.right > innerWidth) out.push(box.id + ' fuori schermo'); for (const e of box.querySelectorAll('button,.knob,.disc,.ph-info,.overview,.fd,.xfade')) if (vis(e)) { const r = R(e); if (r.right > q.right + 1 || r.left < q.left - 1 || r.bottom > q.bottom + 1 || r.top < q.top - 1) out.push((box.id || 'mixer') + ' > ' + e.className); } }
        for (const d of document.querySelectorAll('.deck')) {
          const t = R(d.querySelector('.ph-tabs')); for (const e of d.querySelectorAll('.disc,.overview,.ph-side button')) if (R(e).bottom > t.top + 1) out.push(d.id + ' ' + e.className + ' sotto i tasti');
          const k = R(d.querySelector('.kl')), m = R(d.querySelector('.v.time')), g = R(d.querySelector('.v.bpm')); if (k.right - 4 > m.left - 2 || g.right > k.left + 5) out.push(d.id + ' numeri sovrapposti');
          for (const e of d.querySelectorAll('.ph-side button,.ph-pg>button,.pad,.chipbtn')) if (vis(e) && (R(e).height < 40 || R(e).width < 34)) out.push('piccolo: ' + e.className + ' ' + Math.round(R(e).width) + 'x' + Math.round(R(e).height));
        } return out;
      }); ok(!o.length, `${w}x${h} ${pg} ${o.join(', ')}`);
    }
    await shot(`suona-${w}x${h}`);
  }
  await p.setViewportSize({ width: 800, height: 360 });
  // Automix e Altro
  await go('auto'); await p.tap('#amToggle'); await W(400); ok(await p.evaluate(() => __dj.Automix.on), 'Automix parte'); await shot('automix'); await p.tap('#amToggle');
  await go('connect'); ok(await p.isVisible('#tab-connect') && !await p.isVisible('#tab-automix'), 'Collega si apre dal menu'); await shot('collega'); await go('requests'); ok(await p.isVisible('#tab-requests'), 'Richieste'); await go('mashup'); await shot('brano'); ok(await p.isVisible('#tab-mashup'), 'Brano'); await go('fx'); await shot('switch'); ok(await p.isVisible('#tab-fx'), 'Switch'); await go('lib'); await p.tap('#histBtn'); await W(300); ok(await p.isVisible('#history'), 'Storico'); await shot('storico'); await p.tap('#history .xclose');
  await go('set'); await shot('impostazioni'); await p.tap('#settings .st-close');
  ok(await p.evaluate(() => !__dj.Stems.worker), 'la rete della voce non si scarica da sola');
  await p.setViewportSize({ width: 360, height: 780 }); ok(await p.isVisible('.ph-turn'), 'in verticale chiede di girare il telefono'); await shot('verticale'); await c.close();
  // iPhone: niente schermo intero, blocco dell'orientamento, wake lock, MIDI e uscite audio; tacche ai lati. La prova sul motore di Safari è test/phone_webkit.py
  const i = await b.newContext({ viewport: { width: 852, height: 342 }, screen: { width: 393, height: 852 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1' }), ip = await i.newPage();
  ip.on('pageerror', (e) => ok(false, 'iPhone, errore nella pagina: ' + e.message));
  await ip.addInitScript(() => { const del = (o, k) => { try { delete o[k]; } catch (e) { } }; del(Element.prototype, 'requestFullscreen'); del(Navigator.prototype, 'wakeLock'); del(Navigator.prototype, 'requestMIDIAccess'); del(window, 'requestIdleCallback'); del(window, 'showDirectoryPicker'); del(window, 'showSaveFilePicker'); del(ScreenOrientation.prototype, 'lock'); del(AudioContext.prototype, 'setSinkId'); del(HTMLMediaElement.prototype, 'setSinkId'); });
  const ic = await i.newCDPSession(ip); await ic.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: 59, right: 59, bottom: 21 } }); await ip.goto(PAGE); await ip.waitForSelector('.ph-start');
  ok(await ip.evaluate(() => __dj.Phone.ios && __dj.Phone.on && /schermata Home/.test(document.querySelector('.ph-start').textContent)), 'iPhone riconosciuto, spiega lo schermo intero'); await ip.tap('.ph-start .primary');
  await ip.setInputFiles('#fileInput', fs.readdirSync(DIR).filter((f) => /\.wav$/.test(f)).slice(0, 2).map((f) => path.join(DIR, f))); await ip.waitForFunction(() => __dj.lib.tracks.length === 2 && __dj.lib.tracks.every((t) => t.a), null, { timeout: 90000 });
  await ip.tap('#phMenu'); await W(380); await ip.tap('#phNav [data-v=lib]'); await W(380); for (const [r, k] of [[1, 'A'], [2, 'B']]) await ip.tap(`#libBody tr.trk:nth-child(${r}) [data-act=${k}]`); await ip.waitForFunction(() => __dj.decks.A.a && __dj.decks.B.a);
  await ip.tap('#phMenu'); await W(380); process.env.SHOT && await ip.screenshot({ path: path.join(process.env.SHOT, 'iphone-menu.png') });
  ok(await ip.evaluate(() => [...document.querySelectorAll('#phNav button,#phMenu')].every((b) => b.getBoundingClientRect().left >= 59)), 'iPhone: il menu non finisce sotto la tacca'); await ip.tap('#phNav [data-v=mix]'); await W(380); await ip.tap('#deckA .play'); await ip.tap('#deckB .play');
  for (const [w, h, x] of [[852, 342, 59], [932, 380, 59], [812, 325, 44], [667, 325, 0], [874, 402, 62]]) {
    await ic.send('Emulation.setSafeAreaInsetsOverride', { insets: { left: x, right: x, bottom: x ? 21 : 0 } }); await ip.setViewportSize({ width: w, height: h }); await W(200); process.env.SHOT && await ip.screenshot({ path: path.join(process.env.SHOT, `iphone-${w}x${h}.png`) });
    const o = await ip.evaluate((x) => { const out = [], R = (e) => e.getBoundingClientRect(), m = R(document.querySelector('.mixer')); if (Math.abs(m.left + m.width / 2 - innerWidth / 2) > 1) out.push('non al centro'); for (const d of document.querySelectorAll('.deck')) if (R(d.querySelector('.kl')).right - 4 > R(d.querySelector('.v.time')).left - 2) out.push(d.id + ' numeri sovrapposti'); for (const e of document.querySelectorAll('.deck,.mixer,.waves,.ph-side button,.ph-pg button,.xfade,.kw,.v')) { const r = R(e); if (r.width && (r.left < x || r.right > innerWidth - x || r.bottom > innerHeight)) out.push(e.className); const d = e.closest('.deck'); if (d && r.width && (r.right > R(d).right || r.bottom > R(d).bottom)) out.push('esce dal deck: ' + e.className); } return out; }, x); ok(!o.length, `iPhone ${w}x${h} ${o.join(', ')}`);
  }
  ok(await ip.evaluate(() => __dj.decks.A.playing && __dj.decks.B.playing), 'iPhone: suonano tutti e due'); await i.close();
  // computer: nessuna traccia
  const q = await b.newPage({ viewport: { width: 1366, height: 768 } }); await q.goto(PAGE); await q.waitForFunction(() => window.__dj); await q.waitForTimeout(300);
  ok(await q.evaluate(() => !__dj.Phone.on && !document.querySelector('#phNav,#phMenu,.ph-tabs,.ph-start,.ph-tag') && !document.documentElement.className), 'sul computer non c\'è nulla del telefono');
  await b.close(); assert.deepStrictEqual(bad, []); console.log('phone: ok');
})().catch((e) => { console.error('FALLITO', e.message); process.exit(1); });
