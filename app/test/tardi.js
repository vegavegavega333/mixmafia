// Il PC si inceppa proprio mentre l'Automix programma lo switch, o la tonalità corretta non arriva in tempo: niente silenzi, niente brano
// accelerato, lo switch si rifà poco dopo. E il SYNC spento resta spento: quando finisce l'altro brano il tempo non si muove.
// Uso: node build.js && node test/tardi.js [cartella di gen_set.py]   (con playwright)
const { chromium } = require('playwright'), fs = require('fs'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim', HTML = process.env.HTML || path.join(__dirname, '../dist/index.html');
let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x == null ? '' : JSON.stringify(x)); };
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] }), errs = [];
  const open = async () => {
    const p = await b.newPage(); p.on('pageerror', (e) => errs.push(e.message.slice(0, 160))); await p.goto('file://' + HTML); await p.waitForFunction(() => window.__dj);
    await p.setInputFiles('#fileInput', fs.readdirSync(DIR).filter((f) => /\.(wav|mp3)$/.test(f)).sort().slice(0, 4).map((f) => path.join(DIR, f)));
    await p.waitForFunction(() => __dj.lib.tracks.length === 4 && __dj.lib.tracks.every((t) => t.a), null, { timeout: 90000 }); return p;
  };
  // stall = quanto si blocca la pagina a metà della programmazione (ms); mute = la correzione della tonalità non risponde la prima volta
  const mix = async (stall, style, mute) => {
    const p = await open(), r = await p.evaluate(async ([stall, style, mute]) => {
      const { decks, lib, Automix: am, Stems, ctx } = __dj, w = (ms) => new Promise((r) => setTimeout(r, ms)), L = lib.tracks; document.querySelector('#amSwitch').value = style;
      let a = L[0], z = L[1], d = 0; for (const x of L) for (const y of L) { const q = Math.abs(Math.log(y.a.bpm / x.a.bpm)), e = Math.min(q, Math.abs(q - Math.LN2)); if (e > d) { d = e; a = x; z = y; } } // la coppia più lontana
      if (mute && z.a.bpm > a.a.bpm) [a, z] = [z, a];
      await decks.A.load(a); decks.A.play(undefined, a.a.duration * 0.3); am.addMany([z]); await am.start(); while (!am.plan) await w(50); await w(300);
      const an = ctx.createAnalyser(), buf = new Float32Array(2048); __dj.outBus.connect(an); let n = 0, tunes = 0, fast = 0; const c = am.commit, pc = am.piece, tu = Stems.tune;
      if (mute) Stems.tune = function (...q) { return ++tunes <= 2 ? new Promise(() => { }) : tu.apply(this, q); };
      am.piece = function (co, bf, when, off, rate, ...q) { if (bf === decks.A.buffer && Math.abs(rate - 1) > 0.1) fast++; return pc.call(this, co, bf, when, off, rate, ...q); };
      am.commit = function (...q) { if (++n === 1 && stall) { const h = this.introLift; this.introLift = function (...y) { this.introLift = h; const t = performance.now(); while (performance.now() - t < stall); return h.apply(this, y); }; } return c.apply(this, q); };
      const far = !!am.plan.far, O = decks.A; O.seek(O.posOfBeat(am.prepBeat(am.plan)) - 2.3); let quiet = 0, top = 0, last = performance.now(); const t0 = last;
      while (performance.now() - t0 < 45000 && !(am.lead === decks.B && !am.trans)) { await w(50); an.getFloatTimeDomainData(buf); let s = 0; for (const v of buf) s += v * v; const t = performance.now(); quiet = Math.sqrt(s / 2048) < 0.004 ? quiet + Math.min(200, t - last) : 0; top = Math.max(top, quiet); last = t; }
      return { far, n, top: Math.round(top), fast, tunes, done: am.lead === decks.B && am.on && decks.B.playing, g: +decks.B.ch.autoGain.gain.value.toFixed(2) };
    }, [stall, style, mute]); await p.close(); return r;
  };
  const good = (r) => r.far && r.done && r.n > 1 && r.top < 300 && !r.fast;
  const A = await mix(3500, 'echo'); ok('pagina bloccata 3,5 s mentre programma lo switch: si rifà e non c\'è silenzio', good(A), A);
  const B = await mix(2800, 'filter'); ok('lo stesso con un altro effetto', good(B), B);
  // a BPM così lontani il vecchio non si velocizza mai e di solito chiude al suo tempo (Moves.owns): la nota si corregge solo quando rallenta in loop con un effetto scelto a mano fuori da Moves.OWN
  const C = await mix(0, 'eqblend', true); ok('la tonalità corretta non arriva: si rimanda, il vecchio non suona storpiato', good(C) && C.tunes > 2, C);
  { const p = await open(), r = await p.evaluate(async () => {
      const { decks: { A, B }, lib } = __dj, w = (ms) => new Promise((r) => setTimeout(r, ms)), L = lib.tracks.slice().sort((x, y) => x.a.bpm - y.a.bpm); let x = L[0], y = L[1], d = 9;
      for (const u of L) for (const v of L) { const q = Math.abs(u.a.bpm / v.a.bpm - 1); if (q > 0.004 && q < d) { d = q; x = u; y = v; } }
      const run = async (off) => { await A.load(x); await B.load(y); A.play(undefined, 20); await w(100); B.sync(); B.play(undefined, 20); await w(900); if (off) B.syncBtn(); const r0 = B.rate; A.seek(A.buffer.duration - 0.4); await w(7000); const z = [+r0.toFixed(4), +B.rate.toFixed(4)]; B.pause(); return z; };
      return { spento: await run(true), acceso: await run(false) }; });
    ok('SYNC spento: a fine brano l\'altro tiene il suo tempo', r.spento[0] !== 1 && r.spento[0] === r.spento[1], r.spento);
    ok('SYNC acceso: torna al suo BPM come sempre', r.acceso[0] !== 1 && r.acceso[1] === 1, r.acceso);
    const g = await p.evaluate(async () => { const src = new Uint8Array(9e6).map((_, i) => i * 7), N = []; window.mmUsb = { read: async (r, f, s, e) => { N.push(e - s); return src.slice(s, e); } }; const f = await __dj.Usb.fromDesktop('D:\\', 'X').file('a.wav', { size: src.length, mtime: 1 }), u = new Uint8Array(await f.arrayBuffer()); return { same: u.length === src.length && u.every((v, i) => v === src[i]), pezzi: N }; });
    ok('i file grandi della chiavetta si leggono a pezzi, e tornano identici', g.same && g.pezzi.length === 3, g.pezzi);
    const z = await p.evaluate(async () => {
      const { decks: { A, B }, lib, Analyzer: N } = __dj, src = lib.tracks[0].file, f = new File([src, new Uint8Array(4)], 'mai aperto.wav'), h = N.hush; N.hush = () => true; A.play(undefined, 5); // momento delicato per tutta la prova
      const [t] = await __dj.addFiles([f], { usb: 'X', quiet: true, lazy: new Set([f]) }), era = t.lazy; await B.load(t); const t0 = performance.now(); while (!t.a && performance.now() - t0 < 15000) await new Promise((r) => setTimeout(r, 100)); N.hush = h; A.pause(); return { era, fatto: !!t.a }; });
    ok('un brano mai aperto, messo sul deck mentre si suona, si analizza subito', z.era && z.fatto, z); await p.close(); }
  ok('nessun errore', !errs.length, errs.slice(0, 3)); await b.close(); console.log(bad ? bad + ' errori' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})();
