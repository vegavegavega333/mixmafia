// Ultimi minuti (Replay) e Controlla i file (FileCheck): node build.js && node test/minuti.js [cartella di gen_set.py] [cartella screenshot]
const puppeteer = require('puppeteer-core'), path = require('path'), fs = require('fs'), os = require('os'), sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DIR = process.argv[2] || '/tmp/sim', SHOT = process.argv[3]; let bad = 0; const ok = (c, m, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', m, x === undefined ? '' : JSON.stringify(x)); };
const open = async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', userDataDir: path.join(os.tmpdir(), 'mmmi' + Date.now() + Math.random()), args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage(); await p.setViewport({ width: 1440, height: 1000, deviceScaleFactor: SHOT ? 2 : 1 }); p.errs = []; p.on('pageerror', (e) => p.errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); return [b, p];
};
const load = async (p, files, n = files.length) => { await (await p.$('#fileInput')).uploadFile(...files); await p.waitForFunction((k) => __dj.lib.tracks.length === k && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 120000 }, n); };
const minuti = async () => {
  const [b, p] = await open(); await load(p, ['trap1.wav', 'trap2.wav'].map((f) => path.join(DIR, f)));
  // i file salvati si leggono qui: un seno continuo soddisfa x[i+1] = 2cos(w)x[i] - x[i-1], un campione perso o doppio rompe la relazione
  await p.evaluate(() => { window.out = []; const c = URL.createObjectURL; HTMLAnchorElement.prototype.click = function () { if (this.download) out.push({ name: this.download, blob: window.lastBlob }); }; URL.createObjectURL = (x) => { window.lastBlob = x; return c.call(URL, x); };
    window.look = async (o, skip) => { const v = new DataView(await o.blob.arrayBuffer()), sr = v.getUint32(24, true), n = v.getUint32(40, true) / 4, w = 2 * Math.PI * 441 / sr; let j = 0; for (let i = Math.round(skip * sr) + 1; i < n - 1 - skip * sr; i++) { const x = (k) => v.getInt16(44 + k * 4, true) / 32768; j = Math.max(j, Math.abs(x(i + 1) - 2 * Math.cos(w) * x(i) + x(i - 1))); } return { name: o.name, sec: +(n / sr).toFixed(2), jump: +j.toFixed(5), size: v.byteLength === 44 + n * 4 }; }; });
  ok(await p.evaluate(() => { document.querySelector('#replayBtn').click(); return !document.querySelector('.am-menu') && /tengo sempre/.test(document.querySelector('#toast').textContent); }), 'niente musica: lo dice, senza menu');
  // musica (muta) + un seno nell'uscita
  await p.evaluate(async () => { const { decks, ctx, outBus } = __dj; await decks.A.load(__dj.lib.tracks[0], { force: true }); decks.A.ch.fader.gain.value = 0; document.querySelector('.ch[data-ch="A"] .fader').value = 0; document.querySelector('.ch[data-ch="A"] .fader').dispatchEvent(new Event('input', { bubbles: true })); decks.A.play(); const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = 441; g.gain.value = 0.4; o.connect(g); g.connect(outBus); window.osc = o; o.start(); });
  await p.waitForFunction(() => __dj.Replay.secs > 13, { timeout: 30000 });
  ok(await p.evaluate(() => __dj.Replay.src.parts.some((x) => x.b instanceof Blob)), 'i pezzi vecchi stanno fuori dalla memoria della pagina');
  let r = await p.evaluate(async () => { const s = __dj.Replay.secs; await __dj.Replay.save('all'); return { ...(await look(out.pop(), 0.6)), s }; }); ok(r.jump < 0.001 && r.size && r.sec >= r.s && r.sec < r.s + 1.2, 'salva tutto con Rec spento, nessun buco', r);
  // Rec che comincia da prima: il file contiene il passato e il presente, senza cuciture
  const s0 = await p.evaluate(async () => { const s = __dj.Replay.secs; await __dj.Rec.start(1, true); return s; }); await sleep(4000);
  r = await p.evaluate(async () => { const lbl = document.querySelector('#rec .lbl').textContent; await __dj.Rec.stop(); return { ...(await look(out.pop(), 0.6)), lbl, sink: !!__dj.Replay.sink, live: !!__dj.Replay.live }; });
  ok(r.sec > s0 + 3.5 && r.jump < 0.001 && r.size && !r.sink && r.live, 'Rec dagli ultimi minuti: passato e presente senza cuciture', { ...r, s0 });
  // ultimo switch
  await p.evaluate(async () => { osc.stop(); const { decks, Automix, mixerSet } = __dj, A = decks.A; A.pause(); await Automix.start(); const O = Automix.lead; O.seek(O.posOfBeat(60)); await new Promise((r) => setTimeout(r, 8000)); Automix.mixNow(); Automix.mixNow(); });
  await p.waitForFunction(() => __dj.Replay.sw && __dj.ctx.currentTime > __dj.Replay.sw.t1 + 2, { timeout: 45000 });
  r = await p.evaluate(async () => { document.querySelector('#replayBtn').click(); const m = [...document.querySelectorAll('.am-menu:not(.bye) button')].map((x) => x.textContent), sw = __dj.Replay.sw; await __dj.Replay.save('sw'); const o = out.pop(); return { m, name: o.name, sec: (o.blob.size - 44) / 4 / __dj.ctx.sampleRate, sw: sw.t1 - sw.t0 }; });
  if (SHOT) await p.screenshot({ path: SHOT + '/minuti.png' });
  ok(/ x .*\.wav$/.test(r.name) && r.sec > r.sw + 8 && r.sec < r.sw + 25 && r.m.length >= 3, 'ultimo switch: file col nome dei due brani', r);
  r = await p.evaluate(async () => { __dj.Settings.set('replay', '0'); await new Promise((r) => setTimeout(r, 1200)); return { live: !!__dj.Replay.src, hid: document.querySelector('#replayBtn').hidden }; }); ok(!r.live && r.hid, 'spento in Impostazioni: niente memoria e niente tasto', r);
  ok(!p.errs.length, 'nessun errore', p.errs); await b.close();
};
const file = async () => {
  const [b, p] = await open();
  // tre "canzoni" di rumore a ritmo: intera, tagliata a 16 kHz (come un MP3 a 128 riconvertito) e scura ma senza taglio; più una copia della prima
  await p.evaluate(async () => {
    const sr = 44100, S = 60, mk = async (seed, how) => { const c = new OfflineAudioContext(2, sr * S, sr), n = c.createBuffer(1, sr * S, sr), d = n.getChannelData(0); let x = seed; const bt = sr * 60 / 120; for (let i = 0; i < d.length; i++) { x = (x * 16807) % 2147483647; const t = (i % bt) / bt; d[i] = (x / 1073741823 - 1) * 0.35 * Math.exp(-t * 6) + 0.5 * Math.sin(2 * Math.PI * (50 + seed) * (i % bt) / sr) * Math.exp(-t * 5); }
      const s = c.createBufferSource(); s.buffer = n; let e = s; if (how === 'cut') { const N = 511, ir = c.createBuffer(1, N, sr), h = ir.getChannelData(0), fc = 16000 / sr; for (let i = 0; i < N; i++) { const k = i - 255; h[i] = (k ? Math.sin(2 * Math.PI * fc * k) / (Math.PI * k) : 2 * fc) * (0.42 - 0.5 * Math.cos(2 * Math.PI * i / 510) + 0.08 * Math.cos(4 * Math.PI * i / 510)); } const v = c.createConvolver(); v.normalize = false; v.buffer = ir; e.connect(v); e = v; } if (how === 'dark') { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 5000; e.connect(f); e = f; }
      e.connect(c.destination); s.start(); const o = await c.startRendering(), i16 = new Int16Array(o.length * 2); for (let k = 0; k < 2; k++) { const q = o.getChannelData(k); for (let i = 0; i < q.length; i++) i16[i * 2 + k] = Math.max(-1, Math.min(1, q[i])) * 32000; } return [__dj.Rec.header(i16.byteLength, sr), i16]; };
    const A = await mk(3, ''), F = (parts, name) => new File(parts, name, { type: 'audio/wav', lastModified: 1 });
    await __dj.addFiles([F(A, 'Uno - Intera.wav'), F(await mk(17, 'cut'), 'Due - Gonfiata.wav'), F(await mk(29, 'dark'), 'Tre - Scura.wav'), F([...A, new Uint8Array(64)], 'Uno - Intera (1).wav')]); });
  await p.waitForFunction(() => __dj.lib.tracks.length === 4 && __dj.lib.tracks.every((t) => t.status === 'pronto'), { timeout: 90000 });
  let r = await p.evaluate(async () => { const { FileCheck: F, Playlists: P, lib } = __dj; window.P1 = P.create('Prova', lib.tracks.map((t) => t.key)); await F.open(); while (F.win && !F.win.done) await new Promise((r) => setTimeout(r, 100)); return lib.tracks.map((t) => { const s = F.say(t); return [t.name, F.data[t.key].c, s && s.txt]; }); });
  if (SHOT) { await sleep(400); await p.screenshot({ path: SHOT + '/file.png' }); }
  const by = Object.fromEntries(r.map((x) => [x[0], x])); ok(/come un 128/.test(by['Due - Gonfiata.wav'][2]) && Math.abs(by['Due - Gonfiata.wav'][1] - 16) < 0.5, 'taglio a 16 kHz: qualità finta', by['Due - Gonfiata.wav']);
  ok(!by['Uno - Intera.wav'][2] && !by['Tre - Scura.wav'][2], 'brano intero e brano scuro: nessun falso allarme', [by['Uno - Intera.wav'], by['Tre - Scura.wav']]);
  await p.click('[data-t=dup]'); if (SHOT) { await sleep(400); await p.screenshot({ path: SHOT + '/doppioni.png' }); }
  const one = await p.$$eval('.fc-g', (x) => x.length); await p.click('[data-keep]'); const still = await p.evaluate(() => __dj.lib.tracks.length); await p.click('[data-keep]');
  r = await p.evaluate(() => ({ n: __dj.lib.tracks.length, keys: P1.keys.length, all: P1.keys.every((k) => __dj.lib.tracks.some((t) => t.key === k)) })); ok(one === 1 && still === 4 && r.n === 3 && r.keys === 3 && r.all, 'doppione: due tocchi, resta il migliore anche nelle playlist', { one, still, ...r });
  await p.click('[data-t=fake]'); await p.click('#checkWin .primary'); ok(await p.evaluate(() => { const q = __dj.Playlists.list.find((x) => x.name === 'Da riscaricare'); return !!q && q.keys.length === 1 && !__dj.FileCheck.win; }), 'playlist "Da riscaricare"');
  // finestra dell'orario: campi, giorno, Esc
  r = await p.evaluate(async () => { const { OnTime: O } = __dj; __dj.lib.sel = __dj.lib.tracks[0]; document.querySelector('[data-ot=new]').click(); const w = document.querySelector('#otWin'), t = w.querySelector('input[type=time]'), d = new Date(Date.now() - 60e3 * 30), hm = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); t.value = hm; t.dispatchEvent(new Event('input')); const msg = w.querySelector('.sm-n small').textContent; w.querySelector('form').requestSubmit(); return { msg, n: O.list.length, far: O.list[0] && Math.round((O.list[0].at - Date.now()) / 3600e3), row: document.querySelector('.ot') && document.querySelector('.ot').textContent }; });
  // tra mezzanotte e mezza "mezz'ora fa" era ieri: quell'ora oggi deve ancora arrivare, e domani non c'entra
  const same = new Date(Date.now() - 60e3 * 30).getDate() === new Date().getDate(); ok(r.n === 1 && r.far >= 23 && /domani/.test(r.msg) === same, 'ora già passata: vale domani', r);
  await p.reload(); await p.waitForFunction(() => window.__dj && __dj.lib.tracks.length === 3, { timeout: 30000 }); await sleep(1500); r = await p.evaluate(() => { const n = document.querySelectorAll('.ot').length; if (n) document.querySelector('.ot [data-ot=rm]').click(); return [n, __dj.OnTime.list.length]; }); ok(r[0] === 1 && r[1] === 0, 'l\'orario resta dopo la chiusura, e si toglie', r);
  if (SHOT) { await p.evaluate(() => { __dj.lib.sel = __dj.lib.tracks[0]; document.querySelector('[data-ot=new]').click(); }); await sleep(600); await p.screenshot({ path: SHOT + '/finestra.png' }); }
  ok(!p.errs.length, 'nessun errore', p.errs); await b.close();
};
(async () => { await Promise.all([minuti(), file()]); console.log('bad', bad); process.exit(bad ? 1 : 0); })().catch((e) => { console.error(e); process.exit(1); });
