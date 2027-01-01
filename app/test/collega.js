// Scheda Collega: sezioni che si aprono e si chiudono, console MIDI (disegno, elenco, impara, passo per passo). Niente brani: basta la dist.
// uso: node collega.js. Esce con codice 1 se qualcosa non va.
const { chromium } = require('playwright'), path = require('path');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ viewport: { width: 1536, height: 730 } }), p = await c.newPage(), errs = [], bad = [];
  p.setDefaultTimeout(8000); p.on('pageerror', (e) => errs.push(e.message));
  const ok = (n, v, x) => { console.log(v ? 'OK  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); if (!v) bad.push(n); }, E = (f, a) => p.evaluate(f, a), zz = (ms) => p.waitForTimeout(ms);
  await p.addInitScript(() => {
    const I = new Map(); window.ACC = { inputs: I, outputs: new Map(), onstatechange: null }; navigator.requestMIDIAccess = async () => ACC;
    window.plug = (id, name) => { I.set(id, { id, name, state: 'connected', onmidimessage: null }); if (ACC.onstatechange) ACC.onstatechange(); }; window.unplug = (id) => { I.delete(id); ACC.onstatechange(); };
    window.S = (id, ...m) => I.get(id).onmidimessage({ data: new Uint8Array(m) });
  });
  const url = 'file://' + path.resolve(__dirname, '../dist/index.html'), open = async () => { await p.goto(url); await p.waitForFunction(() => window.__dj && document.querySelector('.cn-midi')); await zz(300); await p.click('[data-tab="connect"]'); await zz(100); };
  const folds = () => E(() => [...document.querySelectorAll('.cn-fold')].map((d) => +d.open).join(''));
  await open();
  ok('all\'inizio tre sezioni chiuse', await folds() === '000');
  await p.click('.cn-remote summary'); await p.click('.cn-b2b summary'); ok('ognuna si apre per conto suo', await folds() === '011');
  await p.fill('#bbCode', '4321'); await p.locator('#bbCode').blur(); await E(() => __dj.Connect.render()); ok('il codice scritto non si perde', await p.inputValue('#bbCode') === '4321');
  await p.click('.cn-remote summary'); await zz(50); await open(); ok('riaprendo l\'app restano come le ho lasciate', await folds() === '001');
  await p.click('.cn-b2b summary'); await p.click('.cn-midi summary'); await p.click('#midiOn'); await zz(100);
  await E(() => plug('1', 'PRIME 2')); await zz(100);
  ok('testata con il nome della console', (await p.textContent('.cn-midi small')) === 'Denon DJ Prime 2');
  ok('nell\'elenco i numeri della mappa', (await p.textContent('[data-ml="play"][data-md="A"]')) === 'Nota 10' && (await p.textContent('[data-ml="play"][data-md="B"]')) === 'Nota 10');
  let r = await E(async () => { S('1', 0xB2, 0x1F, 127); S('1', 0x92, 10, 127); await new Promise((r) => setTimeout(r, 60)); const q = (s) => document.querySelector(s); return [q('[data-k=playA]').classList.contains('hot'), q('[data-ml=play][data-md=A]').classList.contains('hit'), q('[data-k=playB]').classList.contains('hot'), q('#midiLast span').textContent, q('[data-k=rateA] .mv').style.transform]; });
  ok('il disegno segue la console', r[0] && r[1] && !r[2] && r[3] === 'Play / pausa, deck A' && r[4] === 'translateY(34px)', r);
  r = await E(async () => { const n = 4000; const t = performance.now(); for (let i = 0; i < n; i++) S('1', 0xB2, 0x4D, i % 128); return (performance.now() - t) / n; }); ok('il piatto non pesa (ms a messaggio)', r < 0.1, +r.toFixed(4));
  r = await E(() => { const o = []; for (const b of document.querySelectorAll('#csTabs [data-t]')) { b.click(); o.push(...[...document.querySelectorAll('.cs-list:not(.cs-duo) [data-ml]')].map((x) => x.dataset.ml + (x.dataset.md || ''))); } return [o.length, new Set(o).size]; }); ok('ogni comando sta in una scheda sola', r[0] === r[1] && r[0] === 40 * 2 + 9 + 5, r);
  await p.click('#csTabs [data-t="deck"]'); await p.click('[data-ml="cue"][data-md="B"]'); ok('impara: resta in ascolto', (await p.textContent('[data-ml="cue"][data-md="B"]')) === 'Annulla'); await p.click('[data-ml="cue"][data-md="B"]'); ok('e si annulla', await E(() => !__dj.Midi.learn));
  // console sconosciuta: configurazione guidata dall'inizio alla fine, su finestre diverse
  await E(() => { unplug('1'); plug('2', 'Zeta BX'); }); await zz(100); ok('console sconosciuta: da configurare', (await p.textContent('.cn-midi small')) === 'Da configurare', await p.textContent('.cn-midi small'));
  await p.click('#midiGuide'); await zz(100);
  for (const [w, h] of [[1536, 730], [1280, 720], [1440, 900], [1920, 1080]]) {
    await p.setViewportSize({ width: w, height: h }); await zz(150);
    // con il testo più lungo di tutta la guida
    r = await E(() => { const G = __dj.Midi.guide; G.i = G.steps.reduce((m, s, i) => (s.t.length > G.steps[m].t.length ? i : m), 0); __dj.Midi.guideGo(0); }); await zz(400);
    r = await E(() => { const t = document.querySelector('#tab-connect'), R = t.getBoundingClientRect(), k = [...document.querySelectorAll('.cs-guide .cs-svg,.mg-t,.mg-btns')].map((e) => e.getBoundingClientRect()); return { alto: t.clientHeight, dentro: k.every((x) => x.top >= R.top && x.bottom <= R.bottom && x.left >= R.left && x.right <= R.right), sopra: k[0].bottom <= k[1].top + 1 && k[1].bottom <= k[2].top + 1, soli: [...t.children].filter((x) => x.offsetHeight).length }; });
    ok(`guida tutta in vista a ${w}×${h}`, r.dentro && r.sopra && r.soli === 1, r);
    r = await E(async () => { const G = __dj.Midi.guide, o = []; for (const a of ['play', 'jog', 'fader', 'trim', 'xf', 'loadfree']) { G.i = G.steps.findIndex((s) => s.a === a); __dj.Midi.guideGo(0); await new Promise((r) => setTimeout(r, 650)); const v = document.querySelector('.cs-guide .cs-svg').getBoundingClientRect(), k = document.querySelector('.ck.ask .f').getBoundingClientRect(), g = document.querySelector('.cs-guide .gs'); if (!g || !g.querySelector({ play: '.rip', jog: '.cw', fader: '.u', trim: '.tw', xf: '.l', loadfree: '.rip' }[a]) || k.left < v.left - 1 || k.right > v.right + 1 || k.top < v.top - 6 || k.bottom > v.bottom + 6 || Math.max(k.width, k.height) < 11) o.push([a, k.width, k.height, k.top - v.top, v.bottom - k.bottom]); } return o; });
    ok(`comando da muovere in vista e col suo gesto a ${w}×${h}`, !r.length, r);
  }
  r = await E(async () => {
    __dj.Midi.guide.i = 0; __dj.Midi.guideGo(0); const G = __dj.Midi.guide, n = G.steps.length, w = (ms) => new Promise((r) => setTimeout(r, ms)); let no = 1, tagli = 0;
    while (__dj.Midi.guide) {
      const i = G.i, a = G.steps[i].a, box = document.querySelector('.mg-t'); if (box.firstChild.offsetWidth > box.clientWidth || box.firstChild.offsetHeight > box.clientHeight) tagli++;
      if (a === 'jog') { for (let k = 0; k < 40; k++) S('2', 0xB1, no, 65); await w(760); } else if (['rate', 'fader', 'trim', 'hi', 'mid', 'low', 'filter', 'xf', 'hpmix', 'hpvol'].includes(a)) { for (let v = 0; v < 128; v += 8) S('2', 0xB2 + (no >> 5), no % 32, v); } else if (a === 'browse') S('2', 0xB6, 9, 1); else S('2', 0x90, no, 127);
      if (__dj.Midi.guide && G.i === i) return ['fermo a', a]; no++; if (i === 5) window.ACCESI = document.querySelectorAll('.cs-guide .ck.m').length;
    }
    return [n, tagli, ACCESI];
  });
  ok('guida fino in fondo, un comando alla volta', r[0] === 41 && r[1] === 0 && r[2] === 6, r); await zz(100);
  ok('alla fine: elenco pieno e sezioni di nuovo in vista', (await p.textContent('.cn-midi small')) === 'Zeta BX' && (await p.textContent('[data-ml="play"][data-md="A"]')) === 'Nota 1' && await p.isVisible('.cn-b2b summary'));
  await p.click('#midiClear'); ok('cancellare chiede conferma', await E(() => [...__dj.Midi.maps.keys()].length > 30)); await p.click('#midiClear'); ok('poi cancella', await E(() => ![...__dj.Midi.maps.keys()].some((k) => k.startsWith('L:'))));
  ok('nessun errore', !errs.length, errs); await b.close(); console.log(bad.length ? 'FALLITI: ' + bad.join(' | ') : 'Tutto a posto'); process.exit(bad.length ? 1 : 0);
})();
