// Finestre da 1270 px in su: niente esce dai deck, dal mixer o dalla testata, e i titoli si leggono. Sotto i 1270 px alcuni tasti escono ancora: da sistemare a parte. CHROME=percorso, SHOT=cartella.
const puppeteer = require('puppeteer-core'), path = require('path'), assert = require('assert');
(async () => {
  const b = await puppeteer.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: 'new', args: ['--no-sandbox'] }), p = await b.newPage(); await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  await p.evaluate(() => { for (let i = 0; i < 4; i++) __dj.lib.tracks.push({ id: 900 + i, key: 'x|' + i, name: 'x' + i, title: 'Titolo di prova abbastanza lungo', artist: 'Artista di Prova', status: 'coda', file: { size: 1 }, dirs: [] }); __dj.setLibView('all'); });
  const bad = [];
  for (const [w, h] of [[1270, 760], [1280, 720], [1366, 768], [1500, 900], [1920, 1080]]) for (const m of ['mix', 'browse']) {
    await p.setViewport({ width: w, height: h }); await p.evaluate(m => document.body.classList.toggle('browse', m === 'browse'), m); await new Promise(r => setTimeout(r, 450));
    const r = await p.evaluate(() => { const o = []; for (const box of document.querySelectorAll('.deck,.mixer,header')) { const R = box.getBoundingClientRect(); for (const e of box.querySelectorAll('button,select,input,.knob,canvas,.ch')) { const q = e.getBoundingClientRect(); if (!q.width || !q.height || e.closest('.hcar') && !e.matches('.hcar')) continue; if (q.right > R.right + 1 || q.left < R.left - 1 || q.bottom > R.bottom + 1) o.push((box.id || box.className) + ' > ' + (e.id || e.className || e.textContent).toString().slice(0, 24) + ' ' + Math.round(q.right - R.right) + '/' + Math.round(q.bottom - R.bottom)); } } const bn = document.querySelector('.brandname'), sg = document.querySelector('header .seg'); if (bn && sg) { const q = bn.getBoundingClientRect(); if (q.width && q.right > sg.getBoundingClientRect().left) o.push('nome coperto'); } return { o, t: Math.round(document.querySelector('#lib th:nth-child(2)').getBoundingClientRect().width), x: document.documentElement.scrollWidth - innerWidth }; });
    console.log(w, m, 'titolo', r.t, r.o.length ? r.o : 'ok'); if (r.o.length || r.t < 150 || r.x > 0) bad.push(w + m); if (process.env.SHOT) await p.screenshot({ path: path.join(process.env.SHOT, `s_${w}${m}.png`) });
  }
  await b.close(); assert.deepStrictEqual(bad, []); console.log('schermi: ok');
})().catch(e => { console.error('FALLITO', e.message); process.exit(1); });
