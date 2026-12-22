// Percorso del set contro la scelta un brano alla volta (Automix.pickNext), su librerie finte ma verosimili: nessun audio, solo le scelte.
// uso: node path_sim.js [serate] [brani in libreria]   (serve dist/index.html aggiornata)
const puppeteer = require('puppeteer-core'); const path = require('path');
const N = +process.argv[2] || 40, SIZE = +process.argv[3] || 300;
(async () => {
  const b = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', headless: 'new', userDataDir: '/tmp/mmpath' + Date.now(), args: ['--no-sandbox'] });
  const p = await b.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  const r = await p.evaluate(async (N, SIZE) => {
    const { SetPath: SP, Automix: AM, lib, compat, bestTempoRatio } = __dj;
    let sd = 1; const R = () => { sd = (sd * 1664525 + 1013904223) >>> 0; return sd / 4294967296; }, G = () => (R() + R() + R() + R() - 2) * 1.2;
    const mk = (n, only) => Array.from({ length: n }, (_, i) => {
      const u = R(), g = only || (u < 0.4 ? 'trap' : u < 0.7 ? 'reggaeton' : u < 0.85 ? 'club' : 'open');
      let bpm = g === 'trap' ? (R() < 0.8 ? 138 + G() * 9 : 72 + G() * 4) : g === 'reggaeton' ? 94 + G() * 7 : g === 'club' ? 126 + G() * 3 : R() < 0.5 ? 112 + G() * 5 : 162 + G() * 10;
      bpm = Math.max(g === 'reggaeton' ? 80 : 60, bpm); if (g === 'reggaeton') bpm = Math.min(109, bpm); if (R() < 0.7) bpm = Math.round(bpm);
      const num = 1 + Math.floor(R() * 12), let_ = R() < 0.7 ? 'A' : 'B', en = Math.max(1, Math.min(10, Math.round(6 + G() * 2)));
      return { id: i + 1, title: 'Brano ' + i, name: 'b' + i, artist: 'Artista ' + Math.floor(R() * R() * 60), key: 'k' + i, status: 'pronto', hot: [], a: { bpm, key: { camelotNum: num, camelotLetter: let_, camelot: num + let_ }, energy: en, loudDb: (en - 3) * 3 - 30 + G(), _genre: g, _mood: [0.5 + G() * 0.1, 0.4 + G() * 0.1, 0.35 + G() * 0.1] } };
    });
    const T = () => ({ n: 0, key: 0, clash: 0, mood: 0, art: 0, jump: 0, down: 0, genre: 0, runs: [], steps: [], twoPeaks: 0, breath: [], ms: 0 });
    const measure = (seq, m) => {
      let run = 1, since = 0; const F = seq.map(t => SP.feat(t));
      for (let i = 1; i < seq.length; i++) {
        const a = F[i - 1], c = F[i], tr = bestTempoRatio(c.bpm, a.bpm), s = tr.r - 1, k = compat({ bpm: a.bpm, key: a.a.key, energy: 5 }, { bpm: c.bpm, key: c.a.key, energy: 5 }).key.s;
        m.n++; m.key += k; if (k < 0.4) m.clash++; m.mood += AM.moodFit(a.a, c.a); if (a.art === c.art) m.art++; if (a.g !== c.g) m.genre++;
        if (a.g !== 'reggaeton') { if (Math.abs(s) > 0.08) m.jump++; if (s < -0.01 && s > -0.08) m.down++; if (s > 0.01 && s <= 0.08) m.steps.push(s); }
        if (tr.mult === 1 && Math.abs(s) <= 0.01) run++; else { m.runs.push(run); run = 1; }
        if (a.p >= 0.8 && c.p >= 0.8) m.twoPeaks++; since++; if (c.p <= 0.5 && c.p - a.p <= -0.2) { m.breath.push(since); since = 0; }
      }
      m.runs.push(run);
    };
    const out = {};
    for (const g of ['', 'trap', 'reggaeton', 'club', 'open']) {
      const O = T(), P = T();
      for (let s = 0; s < N; s++) {
        lib.tracks = mk(SIZE, g); const st = lib.tracks[0], LEN = 30; SP.rank(lib.tracks.map(t => SP.feat(t)));
        let seq = [st], used = new Set([st.id]); while (seq.length < LEN) { const t = AM.pickNext(seq[seq.length - 1], used); if (!t) break; seq.push(t); used.add(t.id); } measure(seq, O);
        const t0 = performance.now(); seq = [st];
        while (seq.length < LEN) { const u = new Set(seq.map(t => t.id)); const add = await SP.drive(SP.search(seq.slice(-22), lib.tracks.filter(t => !u.has(t.id)), seq.length === 1 ? 10 : 1, { mode: 'climb', seed: s * 7919 })); if (!add.length) break; seq.push(...add.map(x => x.t)); }
        P.ms += (performance.now() - t0) / 21; SP.rank(lib.tracks.map(t => SP.feat(t))); measure(seq, P);
      }
      const avg = L => L.length ? L.reduce((a, x) => a + x, 0) / L.length : 0;
      const sum = m => ({ tonalita: +(m.key / m.n).toFixed(2), stonate: +(100 * m.clash / m.n).toFixed(0), carattere: +(m.mood / m.n).toFixed(2), stessoArtista: +(100 * m.art / m.n).toFixed(1), cambioGenere: +(100 * m.genre / m.n).toFixed(0), saltiBpm: +(100 * m.jump / m.n).toFixed(1), scende: +(100 * m.down / m.n).toFixed(1), braniAlloStessoTempo: +avg(m.runs).toFixed(1), gradino: +(100 * avg(m.steps)).toFixed(1), piccoDopoPicco: +(100 * m.twoPeaks / m.n).toFixed(0), respiroOgni: +avg(m.breath).toFixed(1), msPerRicerca: +(m.ms / N).toFixed(0) });
      out[g || 'mista'] = { prima: sum(O), percorso: sum(P) };
    }
    return out;
  }, N, SIZE);
  for (const g in r) { console.log(g); console.table(r[g]); }
  console.log('ERRS', errs); await b.close();
})();
