// Difetti trovati usando l'app come in una serata (26/12): ricerca, tasti, tag, playlist, salvataggi. Ognuno ha qui la sua prova.
// uso: node build.js && node test/difetti.js [cartella wav di gen_set.py] [index.html]
const { chromium } = require('playwright'), path = require('path');
const DIR = process.argv[2] || '/tmp/sim', HTML = path.resolve(process.argv[3] || path.join(__dirname, '../dist/index.html'));
let bad = 0; const ok = (n, c, x) => { console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!c) bad++; };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required'] });
  const p = await b.newPage({ viewport: { width: 1366, height: 768 } }), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('file://' + HTML);
  await p.setInputFiles('#fileInput', ['house1', 'house2', 'reg1'].map((f) => path.join(DIR, f + '.wav')));
  await p.waitForFunction(() => __dj.lib.tracks.length === 3 && __dj.lib.tracks.every((t) => t.status === 'pronto'), null, { timeout: 120000 });
  let r;

  // 1. tasto tenuto giù: vale una volta sola
  await p.evaluate(async () => { await __dj.decks.A.load(__dj.lib.tracks[0]); document.activeElement.blur(); const d = __dj.decks.A, t = d.toggle; window.__tg = 0; d.toggle = function () { __tg++; return t.call(this); }; });
  for (let i = 0; i < 6; i++) await p.keyboard.down('Space'); await p.keyboard.up('Space');
  r = await p.evaluate(() => ({ n: __tg, play: __dj.decks.A.playing })); ok('Spazio tenuto giù: play una volta sola', r.n === 1 && r.play, r);
  await p.evaluate(() => { __tg = 0; }); for (let i = 0; i < 5; i++) await p.keyboard.down('x'); await p.keyboard.up('x');
  r = await p.evaluate(() => ({ n: __tg, play: __dj.decks.A.playing })); ok('X tenuto giù: pausa una volta sola', r.n === 1 && !r.play, r);

  // 2. ricerca: parole in ordine sparso, accenti, numeri nel titolo
  r = await p.evaluate(async () => {
    const T = __dj.lib.tracks, old = T.map((t) => [t.title, t.artist]), S = [['Lose Yourself', 'Eminem'], ['Perché lo fai', 'Marco'], ['In Da Club', '50 Cent']]; S.forEach(([a, b], i) => { T[i].title = a; T[i].artist = b; });
    const q = document.querySelector('#search') || document.querySelector('input[type=search]'), out = [];
    for (const s of ['eminem lose', 'perche', 'MARCO perché', '50 cent', 'club 50', Math.round(T[0].a.bpm) + '', T[0].a.key.camelot.toLowerCase() + ' lose', 'niente']) { q.value = s; q.dispatchEvent(new Event('input', { bubbles: true })); await new Promise((r) => setTimeout(r, 450)); out.push([...document.querySelectorAll('#libBody tr[data-id]')].map((x) => T.findIndex((t) => t.id === +x.dataset.id))); }
    q.value = ''; q.dispatchEvent(new Event('input', { bubbles: true })); T.forEach((t, i) => { [t.title, t.artist] = old[i]; }); return out;
  });
  ok('ricerca con più parole', r[0].join() === '0' && r[4].join() === '2', r);
  ok('ricerca senza badare agli accenti', r[1].join() === '1' && r[2].join() === '1');
  ok('"50 cent" trova 50 Cent e basta; i BPM e la tonalità si cercano ancora', r[3].join() === '2' && r[5].includes(0) && r[6].join() === '0' && !r[7].length);

  // 3. tag dei vecchi MP3, copertina prima del titolo, accenti
  r = await p.evaluate(async () => {
    const S = (s) => [...s].map((x) => x.charCodeAt(0)), be = (x) => [x >>> 24, (x >> 16) & 255, (x >> 8) & 255, x & 255], sync = (x) => [(x >> 21) & 127, (x >> 14) & 127, (x >> 7) & 127, x & 127];
    const tag = (v, fl, body, n = body.length) => new File([new Uint8Array([...S('ID3'), v, 0, fl, ...sync(n)]), body instanceof Uint8Array ? body : new Uint8Array(body)], 'x.mp3');
    const F3 = (id, b) => [...S(id), ...be(b.length), 0, 0, ...b], F2 = (id, b) => [...S(id), ...be(b.length).slice(1), ...b], F4 = (id, b, fl = 0) => [...S(id), ...sync(b.length), 0, fl, ...b];
    const u16be = (s) => [0xFE, 0xFF, ...S(s).flatMap((c) => [c >> 8, c & 255])], u16le = (s) => [0xFF, 0xFE, ...S(s).flatMap((c) => [c & 255, c >> 8])];
    const uns = (b) => b.flatMap((x, i) => (x === 0xFF && (b[i + 1] === 0 || b[i + 1] >= 0xE0) ? [x, 0] : [x]));
    const pic = new Uint8Array(700 * 1024), ph = F3('APIC', []); ph.splice(4, 4, ...be(pic.length)); const tit = F3('TIT2', [0, ...S('Dopo la foto')]), big = new Uint8Array(ph.length + pic.length + tit.length); big.set(ph); big.set(pic, ph.length); big.set(tit, ph.length + pic.length);
    const itunes = [...S('APIC'), ...be(300), 0, 0, ...new Array(300).fill(7), ...F4('TIT2', [3, ...S('iTunes')])];
    const L = { v22: tag(2, 0, [...F2('TT2', [0, ...S('Vecchio')]), ...F2('TP1', [0, ...S('Autore')]), ...F2('TBP', [0, ...S('128')])]), be: tag(3, 0, F3('TIT2', [1, ...u16be('Città')])), foto: tag(3, 0, big), uns: tag(3, 0x80, uns(F3('TIT2', [1, ...u16le('Unsync')]))), ext: tag(3, 0x40, [...be(6), 0, 0, 0, 0, 0, 0, ...F3('TIT2', [0, ...S('Esteso')])]), v24: tag(4, 0, F4('TIT2', [...sync(5), 3, ...S('Nuov')], 1)), itunes: tag(4, 0, itunes) };
    const out = {}; for (const k in L) { L[k] = new File([L[k]], k + '.mp3'); } await __dj.addFiles(Object.values(L)); await new Promise((r) => setTimeout(r, 1500)); for (const k in L) { const t = __dj.lib.tracks.find((t) => t.name === k + '.mp3'); out[k] = t && t.title; out[k + '_a'] = t && t.artist; } return out;
  });
  ok('tag ID3 di ogni versione', r.v22 === 'Vecchio' && r.v22_a === 'Autore' && r.be === 'Città' && r.uns === 'Unsync' && r.ext === 'Esteso' && r.v24 === 'Nuov' && r.itunes === 'iTunes', r);
  ok('titolo scritto dopo una copertina grande', r.foto === 'Dopo la foto', r.foto);

  // 4. disco pieno: l'app se ne accorge anche quando il browser annulla alla fine
  r = await p.evaluate(async () => {
    const o = IDBObjectStore.prototype.put; IDBObjectStore.prototype.put = function (...a) { const q = o.apply(this, a), tx = this.transaction; q.addEventListener('success', () => { try { tx.abort(); } catch (e) { } }); return q; };
    const T = [], mo = new MutationObserver(() => T.push(document.body.innerText.includes('Spazio del browser pieno'))); mo.observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true });
    await __dj.addFiles([new File([new Uint8Array(40)], 'pieno.mp3')], { quiet: true }); await new Promise((r) => setTimeout(r, 500)); IDBObjectStore.prototype.put = o; mo.disconnect(); return T.some(Boolean);
  });
  ok('disco pieno: avvisa', r);

  // 5. file di servizio del Mac
  r = await p.evaluate(async () => { const n = __dj.lib.tracks.length; await __dj.addFiles([new File([new Uint8Array(40)], '._casa.mp3')]); return __dj.lib.tracks.length - n; }); ok('i "._" del Mac non diventano brani', r === 0, r);

  // 6. playlist: su e giù scavalcano i brani che mancano
  r = await p.evaluate(() => { const [a, b2] = __dj.lib.tracks, P = __dj.Playlists, l = P.create('Prova', [a.key, 'rb-missing|x.mp3', 'rb-missing|y.mp3', b2.key]); P.move(l, a, 1); const o1 = l.keys.indexOf(a.key) > l.keys.indexOf(b2.key); P.move(l, a, -1); return [o1, l.keys.indexOf(a.key) < l.keys.indexOf(b2.key), l.keys.length]; });
  ok('sposta in giù e in su anche con brani mancanti in mezzo', r[0] && r[1] && r[2] === 4, r);

  // 7. m3u con gli accenti di Windows, e nomi con gli accenti separati come fa il Mac
  r = await p.evaluate(async () => {
    const D = __dj, m = (n) => new File([new Uint8Array(60)], n); await D.addFiles([m('Città.mp3'), m('Perche\u0301.mp3'), m('Un%20Nome.mp3')], { quiet: true });
    const win = new Uint8Array([...'#EXTM3U\r\nC:\\Musica\\Citt'].map((c) => c.charCodeAt(0)).concat([0xE0], [...'.mp3\r\n'].map((c) => c.charCodeAt(0))));
    await D.DJImport.importFiles([new File([win], 'finestre.m3u'), new File(['/x/Perché.mp3\n/x/Un%20Nome.mp3\n/x/Dopo\u0300.mp3\n'], 'mac.m3u8')]);
    const by = (n) => D.Playlists.list.find((p) => p.name === n).keys.map((k) => !k.startsWith('rb-missing')); const x = [by('finestre'), by('mac')]; await D.addFiles([m('Dopò.mp3')], { quiet: true }); return [...x, by('mac')];
  });
  ok('m3u: accenti di Windows e del Mac', r[0].join() === 'true' && r[1].join() === 'true,true,false' && r[2].join() === 'true,true,true', r);

  // 8. Play su un brano finito riparte dal cue
  r = await p.evaluate(async () => { const d = __dj.decks.A; d.pause(); d.cue = 0.5; d.seek(d.buffer.duration - 0.05); d.toggle(); await new Promise((r) => setTimeout(r, 600)); const was = { play: d.playing, end: d.ended }; if (!d.playing) d.toggle(); await new Promise((r) => setTimeout(r, 500)); const x = { ...was, play2: d.playing, pos: d.pos }; d.pause(); return x; });
  ok('Play su un brano finito: riparte', r.play2 && r.pos < 2, r);

  // 9. loop preso proprio alla fine del beat: resta a tempo
  r = await p.evaluate(async () => {
    const d = __dj.decks.A, D = d.constructor, o = D.seam; D.seam = () => 0.015; const bl = d.a.beatLen; d.loop = null; for (let i = 0; i < 60; i++) { d.pausedPos = d.posOfBeat(40) + bl - 0.005; d.play(); const b = d.beatOf(d.posAt(__dj.ctx.currentTime)); if (b > 40.985 && b < 40.998) break; d.pause(); await new Promise((r) => setTimeout(r, 7)); }
    const c = __dj.ctx, t0 = c.currentTime, b0 = d.beatOf(d.posAt(t0)); d.setLoop(1); const t1 = c.currentTime + 0.05, dt = (t1 - t0) / bl, ph = (d.beatOf(d.posAt(t1)) - b0 - dt) % 1, e = Math.min(Math.abs(ph), 1 - Math.abs(ph)) * bl * 1000; D.seam = o; const l = !!d.loop; d.pause(); d.loop = null; return { ms: +e.toFixed(2), at: b0, l };
  });
  ok('loop preso sulla fine del beat: a tempo', r.l && r.ms < 2, r);

  // 10. brano cambiato col tasto del pitch ancora giù
  r = await p.evaluate(async () => { const d = __dj.decks.A, b = d.el.querySelector('.nudge'); d.play(); b.onpointerdown(); d.pause(); d.setRate(1.05); d._nudgeBase = 1.05; await d.load(__dj.lib.tracks[1]); b.onpointerup(); return d.rate; });
  ok('brano nuovo: il tempo non eredita la spinta di prima', r === 1, r);

  // 11. scaletta con due registrazioni nella stessa serata
  r = await p.evaluate(() => {
    const H = __dj.SetHistory, t = Date.now(), it = (m, n) => ({ at: t + m * 60000, title: n, artist: '', name: n + '.mp3', key: n, deck: 'A' }), s = { start: t, end: t + 60 * 60000, rec: [{ start: t, dur: 600, name: 'a' }, { start: t + 30 * 60000, dur: 1200, name: 'b' }], items: [it(0, 'uno'), it(5, 'due'), it(31, 'tre'), it(35, 'quattro')] };
    const one = { ...s, rec: [s.rec[0]] }; return { due: H.text(s, true), una: H.text(one, true), csv: H.csv(s).split('\n').slice(1, 5).map((l) => l.split(';')[2]) };
  });
  ok('ogni registrazione ha i suoi minuti', /01:00 tre/.test(r.due) && /05:00 due/.test(r.due) && /05:00 quattro/.test(r.due) && r.csv[3] === '"05:00"' && !/Registrazione 1/.test(r.una), r);

  // 12. nell'.exe chi annulla "Salva con nome" non perde la registrazione
  r = await p.evaluate(async () => {
    const R = __dj.Rec, d = __dj.decks.A; window.mmSave = { wait: async () => 'cancelled' }; HTMLAnchorElement.prototype.click = () => { }; d.play(); await R.start(); await new Promise((r) => setTimeout(r, 1500)); const id = R.cur.m.id; await R.stop(); d.pause();
    const a = await R.info(id), ask = !!document.querySelector('.rec-back'); window.mmSave = { wait: async () => 'completed' }; document.querySelector('.rec-back [data-a=ok]')?.click(); await new Promise((r) => setTimeout(r, 1200)); const b2 = await R.info(id); return { saved: a && a.saved, ask, after: b2 && b2.saved };
  });
  ok('salvataggio annullato: la registrazione resta e viene riproposta', r.saved === false && r.ask && r.after === true, r);

  // 13. Automix riacceso dopo che la libreria è già passata tutta: si ricomincia, non un brano solo e poi silenzio
  r = await p.evaluate(async () => {
    const D = __dj, M = D.Automix; for (const d of [D.decks.A, D.decks.B]) d.pause(); M.queue = []; M.played = new Set(D.lib.tracks.map((t) => t.id)); await M.start();
    for (let i = 0; i < 60 && !M.plan; i++) await new Promise((r) => setTimeout(r, 100)); const q = { plan: !!M.plan, altro: !!M.to.track && M.to.track !== M.lead.track }; M.stop(); return q;
  });
  ok('Automix riacceso con tutto già suonato: ricomincia', r.plan && r.altro, r);

  // 14. Controlla i file: una chiavetta staccata a metà non vale come "file a posto"
  r = await p.evaluate(async () => { const F = __dj.FileCheck, t = __dj.lib.tracks.find((x) => x.a), o = F.piece; F.data = {}; F.piece = async () => { throw new DOMException('via', 'NotReadableError'); }; F.win = {}; F.paint = () => { }; await F.run(F.win); F.win = null; F.piece = o; delete F.data.v; return Object.keys(F.data).length; });
  ok('Controlla i file: se il file non si legge non lo segna', r === 0, r);

  // 15. disegni sfumati: ognuno con la sua sfumatura dentro, altrimenti spariscono quando l'altra copia è nascosta (il logo sul telefono)
  r = await p.evaluate(async () => {
    const D = __dj, out = [], look = (sel) => { for (const e of document.querySelectorAll(sel + ' svg [stroke^="url(#"],' + sel + ' svg [fill^="url(#"]')) for (const a of ['stroke', 'fill']) { const m = /url\(#([^)]+)/.exec(e.getAttribute(a) || ''); if (m && e.closest('svg') !== document.getElementById(m[1])?.closest('svg')) out.push(m[1]); } return document.querySelectorAll(sel + ' svg').length; };
    D.Settings.open('logo'); document.querySelector('#settings [data-sec=logo]')?.click(); const n = look('.st-logos'); D.Settings.close?.(); D.Smart.open(); const m = look('.sm header'); document.querySelector('.sm .xclose')?.click(); return { n, m, out };
  });
  ok('logo e asterisco: la sfumatura è dentro ogni disegno', r.n === 6 && r.m >= 1 && !r.out.length, r);

  // 16. il sistema ferma il motore audio (console staccata): si riparte da soli, ma la pausa voluta resta pausa
  r = await p.evaluate(async () => {
    const D = __dj, d = D.decks.A, w = (ms) => new Promise((r) => setTimeout(r, ms)); await d.load(D.lib.tracks[0], { force: true }); d.play(); await w(300); await D.ctx.suspend(); await w(900); const via = D.ctx.state;
    D.Hold.set(true); await w(700); const pausa = D.ctx.state; D.Hold.set(false); d.pause(); return { via, pausa };
  });
  ok('motore audio fermato dal sistema: riparte da solo', r.via === 'running' && r.pausa === 'suspended', r);

  // 17. chiavetta staccata: il messaggio non dà la colpa al formato
  r = await p.evaluate(async () => {
    const D = __dj, L = D.lib.tracks, t = Object.assign(Object.create(Object.getPrototypeOf(L[0])), L[0], { id: 9e8, srcs: null, usb: 'E:', file: { name: 'x.wav', arrayBuffer: async () => { throw new DOMException('via', 'NotFoundError'); } } });
    D.decks.B.pause(); await D.decks.B.load(t, { force: true }); return [...document.querySelectorAll('.toast')].map((x) => x.innerText).join('|');
  });
  ok('file sparito: dice di ricollegare la chiavetta', /ricollega la chiavetta/.test(r) && !/formato/.test(r), r);

  console.log('ERRS', JSON.stringify(errs)); if (errs.length) bad++; await b.close(); console.log('bad', bad); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
