// ======================= La galassia di una serata: nasce dentro la DJ Soul, si salva e si manda =======================
// Inserito da build.js dentro app.js, dopo djsoul.js. Una serata sola, con la sua galassia: ogni brano che entra porta la sua polvere e il filo da quello di prima.
// Tutto passa da una scheda (card): generi, BPM, tonalità e tempi, e i titoli solo se il DJ lo chiede. La stessa scheda fa la vista nella DJ Soul, la cartolina
// (immagine e video) e il messaggio a un amico: quello che vedi prima di mandarla è quello che parte. Mai file, mai note o voti.
// L'avviso a fine set compare solo a musica ferma e sparisce appena riparte.
const Night = {
  MAX: 120, FIT: 13000, W: 1080, H: 1350, MIN: 5, QUIET: 75e3, AGAIN: 8, KEY: 'mm_night', NAME: /^[^\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]+$/,
  air() { return ['A', 'B', 'C', 'D'].some((k) => decks[k] && decks[k].playing); },

  // ---------- scheda ----------
  // all = la DJ Soul intera: un genere tiene lo stesso colore che ha lì. send = pronta da mandare, col peso che il server accetta
  card(s, { titles = true, all = null, send = false } = {}) {
    const d = DjSoul.read([s], []), S = d.sets[0]; if (!S) return null; const used = new Set(), main = (k) => (all ? all.genres.findIndex((g) => g.k === k) : -1), hue = d.genres.map((g) => { const m = main(g.k), i = m < 0 && g.k === '*' ? 7 : m; if (i < 0 || used.has(i % 8)) return -1; used.add(i % 8); return i % 8; }); hue.forEach((h, i) => { if (h >= 0) return; let k = 0; while (used.has(k) && k < 7) k++; used.add(k); hue[i] = k; });
    const n = send ? this.MAX : 1e4, items = S.items.slice(0, n), ids = S.ids.slice(0, n), map = new Map(), t = []; for (const i of ids) if (!map.has(i)) { map.set(i, t.length); t.push(d.tracks[i]); }
    const make = (a, b) => ({ night: 1, at: S.start, end: S.end, n: S.items.length, g: d.genres.map((g, i) => [g.name.slice(0, 24), hue[i]]), t: t.map((x) => [x.g, x.bpm, x.num, x.let, ...(titles ? [(x.title || '').slice(0, a), (x.artist || '').slice(0, b)] : [])]), i: items.map((it, j) => [map.get(ids[j]), Math.max(0, Math.round((it.at - S.start) / 1000))]) });
    if (!send) return make(200, 200); for (const [a, b] of [[60, 40], [40, 24], [26, 12], [20, 0]]) { const c = make(a, b); if (JSON.stringify(c).length < this.FIT) return c; } return make(12, 0);
  },
  // da un amico arriva quello che vuole lui: passano solo numeri al loro posto e scritte corte. null se non si legge
  msg(o) {
    if (!o || typeof o !== 'object' || o.night !== 1 || ![o.g, o.t, o.i].every(Array.isArray) || !o.i.length || o.i.length > this.MAX || !o.t.length || o.t.length > this.MAX || !o.g.length || o.g.length > 9) return null;
    const int = (x, a, b) => (Number.isFinite(x) ? Math.round(clamp(x, a, b)) : a), say = (x, n) => (typeof x === 'string' ? x.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').trim().slice(0, n) : ''), idx = (x, n) => Number.isInteger(x) && x >= 0 && x < n;
    if (!o.g.every(Array.isArray) || !o.t.every((x) => Array.isArray(x) && idx(x[0], o.g.length)) || !o.i.every((x) => Array.isArray(x) && idx(x[0], o.t.length))) return null; const at = int(o.at, 0, 4e12), end = int(o.end, at, at + 2 * 864e5); let was = 0;
    return { night: 1, at, end, n: int(o.n, o.i.length, 5000), g: o.g.map((g) => [say(g[0], 24) || 'Altri', int(g[1], 0, 7)]), t: o.t.map((x) => [x[0], int(x[1], 0, 400), int(x[2], 0, 12), x[3] === 'B' ? 'B' : 'A', ...(say(x[4], 200) ? [say(x[4], 200), say(x[5], 200)] : [])]), i: o.i.map((x) => [x[0], (was = int(x[1], was, 2 * 86400))]) };
  },
  // dalla scheda ai dati che la galassia sa disegnare, con la stessa forma di DjSoul.read
  data(c, id = 'serata') {
    const T = c.t.map(([g, bpm, num, l, title, artist]) => ({ g, bpm, num, let: num ? l : '', title: title || '', artist: artist || '', n: 0 })), G = c.g.map(([name, h]) => ({ name, k: name, n: 0, hue: h, c: Galaxy.RGB[h] })), ids = c.i.map((x) => x[0]), items = c.i.map(([, s]) => ({ at: c.at + s * 1000 })), P = new Map(), pairs = [];
    for (const i of ids) { T[i].n++; G[T[i].g].n++; } G.forEach((g) => { g.share = g.n / ids.length; }); ids.forEach((b, j) => { const a = ids[j - 1]; if (!j || a === b || items[j].at - items[j - 1].at > DjSoul.GAP) return; const k = a + '>' + b; let q = P.get(k); if (!q) { P.set(k, (q = { a, b, n: 0, at: j })); pairs.push(q); } q.n++; });
    return { night: true, titled: T.some((t) => t.title), genres: G, tracks: T, pairs, faint: [], plays: ids.length, sets: [{ id, start: c.at, end: c.end, items, ids }], count: c.n };
  },
  // accende i primi k+1 brani: la loro polvere, i fili già fatti, la nuvola del genere man mano che si riempie. all = tutta
  light(V, d, k, all) {
    const s = d.sets[0], on = new Set(s.ids.slice(0, all ? undefined : k + 1)), G = d.genres.map(() => 0); if (k >= 0 || all) s.ids.slice(0, all ? undefined : k + 1).forEach((i) => { G[d.tracks[i].g]++; }); const now = all ? -1 : s.ids[k];
    V.light((i) => (i === now ? 1.7 : on.has(i) ? 1 : 0), (i) => (all || d.pairs[i].at <= k ? 0.9 : 0), (g) => Math.sqrt(G[g] / (d.genres[g].n || 1)), 0.7);
  },

  // ---------- cartolina: immagine e video ----------
  day(ms, o = { weekday: 'long', day: 'numeric', month: 'long' }) { const s = new Date(ms).toLocaleDateString('it-IT', o); return s[0].toUpperCase() + s.slice(1); },
  long(ms) { const m = Math.round(ms / 60e3); return m < 60 ? m + ' min' : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; },
  facts(c) { const B = c.i.map((x) => c.t[x[0]][1]).filter(Boolean).sort((a, b) => a - b), lo = B[Math.floor(B.length * 0.05)], hi = B[Math.ceil(B.length * 0.95) - 1], m = c.end - c.at; return [brani(c.n), m >= 60e3 && this.long(m), B.length && (lo === hi ? lo : lo + '–' + hi) + ' BPM'].filter(Boolean); },
  // cv = la tela dove disegnarla. k = quanto è grande rispetto a 1080×1350
  poster(cv, c, { name = '', k = 1, view = 0 } = {}) {
    const W = Math.round(this.W * k / 2) * 2, H = Math.round(this.H * k / 2) * 2, d = this.data(c), F = getComputedStyle(document.documentElement).getPropertyValue('--num'), rows = d.titled ? Math.min(12, Math.ceil(c.i.length / 2)) : 0, sky = (rows ? 1010 - rows * 33 : 1010) * k, gc = document.createElement('canvas'), top = document.createElement('canvas'); cv.width = top.width = W; cv.height = top.height = H;
    const V = Galaxy.open(gc, d, { hand: true, view }), g = cv.getContext('2d'), n = d.sets[0].ids.length; V.size(W, Math.round(sky));
    { const x = top.getContext('2d'), font = (w, s, st = 'normal') => { x.font = `${w} ${s * k}px ${F}`; if ('fontStretch' in x) x.fontStretch = st; }, put = (t, X, Y, max) => { let s = String(t); if (max) while (s.length > 2 && x.measureText(s).width > max * k) s = s.slice(0, -2).trimEnd() + '…'; x.fillText(s, X * k, Y * k); return x.measureText(s).width / k; }, M = 72; x.textBaseline = 'alphabetic';
      const s = this.logo(x, k, this.W - M - 92, 62, 92); void s; if (name) { x.fillStyle = '#eef0f6'; font(800, 40, 'condensed'); put(name, M, 92, 620); }
      let y = this.H - 246 - rows * 33; if (rows) y -= 14; const f = x.createLinearGradient(0, (y - 210) * k, 0, (y - 40) * k); f.addColorStop(0, 'rgba(5,6,9,0)'); f.addColorStop(1, 'rgba(5,6,9,.94)'); x.fillStyle = f; x.fillRect(0, (y - 210) * k, W, H);
      x.fillStyle = '#fff'; font(800, 88, 'condensed'); put(this.day(c.at), M - 3, y, this.W - 2 * M); x.fillStyle = '#b4b9c8'; font(600, 33); put(this.facts(c).join('   '), M, y + 56, this.W - 2 * M); y += 56;
      if (rows) { const col = (this.W - 2 * M - 44) / 2, L = c.i.slice(0, rows * 2), left = c.n - L.length; L.forEach((it, j) => { const t = c.t[it[0]], X = M + (j >= rows ? col + 44 : 0), Y = y + 58 + (j % rows) * 33; if (left > 0 && j === L.length - 1) { x.fillStyle = '#8b90a1'; font(600, 24); return put(`e altri ${left + 1}`, X + 20, Y); } x.fillStyle = `rgb(${d.genres[t[0]].c})`; x.beginPath(); x.arc((X + 5) * k, (Y - 8) * k, 4.5 * k, 0, 7); x.fill(); x.fillStyle = '#e2e5ee'; font(660, 24); const w = put(t[4] || 'Senza titolo', X + 20, Y, col - 20); if (t[5] && col - w > 110) { x.fillStyle = '#8b90a1'; font(560, 24); put(t[5], X + 30 + w, Y, col - 34 - w); } }); y += 30 + rows * 33; }
      // i generi, dal più suonato. Quelli che non ci stanno non si vedono
      let X = M; y += 84; for (const q of d.genres.filter((z) => z.n).sort((a, b) => b.n - a.n)) { font(680, 30); const a = DjSoul.pct(q.share), w = 24 + x.measureText(q.name).width / k + 12 + x.measureText(a).width / k; if (X + w > this.W - M) break; x.fillStyle = `rgb(${q.c})`; x.beginPath(); x.arc((X + 7) * k, (y - 10) * k, 7 * k, 0, 7); x.fill(); x.fillStyle = '#dfe2ec'; const e = put(q.name, X + 24, y); x.fillStyle = '#8b90a1'; put(a, X + 36 + e, y); X += w + 40; }
    }
    // t in secondi: mezzo secondo di buio, la galassia che si compone, poi ferma. null = già finita
    const len = clamp(n * 0.42, 3.2, 9), O = { W, H, secs: 0.5 + len + 2.3, V, d }, step = n > 1 ? len / n : len; let was = null;
    O.draw = (t) => {
      const q = t == null ? 1e9 : (t - 0.5) / step, all = q >= n, j = all ? n : Math.floor(q); if (j !== was) { was = j; V.prog = 0; if (t == null) this.light(V, d, n, true); else this.light(V, d, j, all); O.t0 = t || 0; } if (!O.path) { O.path = true; V.route(d.sets[0].ids); }
      V.prog = all ? n : Math.max(0, Math.min(n - 1, q - 0.35)); V.draw(t == null ? 1 : clamp((t - O.t0) / Math.min(0.8, step * 0.96), 0, 1), 4 + (t || 0) * 0.16); const b = g.createRadialGradient(W / 2, sky * 0.5, 0, W / 2, sky * 0.5, W * 0.72); b.addColorStop(0, '#0c0d18'); b.addColorStop(0.6, '#07080d'); b.addColorStop(1, '#050609'); g.globalCompositeOperation = 'source-over'; g.fillStyle = b; g.fillRect(0, 0, W, H); g.drawImage(gc, 0, 0); g.drawImage(top, 0, 0);
    };
    O.close = () => { V.close(); O.dead = true; }; return O;
  },
  // il marchio, disegnato come nella barra in alto
  logo(x, k, X, Y, w) { const s = w / 388 * k; x.save(); x.translate(X * k, Y * k); x.scale(s, s); x.translate(-62, -204); x.lineCap = x.lineJoin = 'round'; x.strokeStyle = '#fff'; x.lineWidth = 24; x.stroke(new Path2D('M82 302V210L130 256L178 210V302M334 302V210L382 256L430 210V302')); const g = x.createLinearGradient(214, 214, 298, 298); g.addColorStop(0, '#3fa2ff'); g.addColorStop(0.5, '#a78bfa'); g.addColorStop(1, '#ff7a3d'); x.strokeStyle = g; x.lineWidth = 28; x.stroke(new Path2D('M256 214V298M292.4 235L219.6 277M292.4 277L219.6 235')); x.restore(); },
  fname(c, ext) { const d = new Date(c.at), p = (n) => String(n).padStart(2, '0'); return `serata-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.${ext}`; },
  async image(c, o) { await document.fonts.ready; const cv = document.createElement('canvas'), P = this.poster(cv, c, o); P.draw(null); const b = await new Promise((r) => cv.toBlob(r, 'image/png')); P.close(); return b; },
  TYPES: ['video/mp4;codecs=avc1.42E01F', 'video/mp4', 'video/webm;codecs=vp9', 'video/webm'],
  get films() { return !!window.MediaRecorder && !!HTMLCanvasElement.prototype.captureStream && this.TYPES.some((t) => MediaRecorder.isTypeSupported(t)); },
  // il video dura quanto lo si guarda: si registra mentre si compone. cv = dove si vede, on(0-1), stop() = true per lasciar perdere
  async video(c, o, cv, on, stop) {
    await document.fonts.ready; const P = this.poster(cv, c, { ...o, k: 2 / 3 }); try {
      for (const type of this.TYPES.filter((t) => MediaRecorder.isTypeSupported(t))) {
        let R, st; const parts = []; try { P.draw(0); st = cv.captureStream(30); R = new MediaRecorder(st, { mimeType: type, videoBitsPerSecond: 5e6 }); const done = new Promise((r, x) => { R.ondataavailable = (e) => e.data.size && parts.push(e.data); R.onstop = r; R.onerror = (e) => x(e.error || e); }); done.catch(() => {}); R.start(500); const t0 = performance.now(); let gone = false;
          await new Promise((r) => { const f = () => { if (stop()) { gone = true; return r(); } const t = (performance.now() - t0) / 1000; if (R.state !== 'recording') return r(); P.draw(Math.min(t, P.secs)); on(Math.min(1, t / P.secs)); if (t >= P.secs) return r(); setTimeout(f, 1000 / 31); }; f(); }); if (R.state !== 'inactive') R.stop(); await done; if (gone) return null; const b = new Blob(parts, { type: type.split(';')[0] }); if (b.size > 20000) return b;
        } catch (e) { console.warn('video', type, e); } finally { if (st) st.getTracks().forEach((x) => x.stop()); }
      } return null;
    } finally { P.close(); }
  },

  // ---------- con gli amici ----------
  _t: new Map(), _q: Promise.resolve(),
  // la miniatura si disegna una volta sola, poi resta un'immagine. Una alla volta, a pagina libera
  thumb(c, key) {
    if (this._t.has(key)) return this._t.get(key); const p = (this._q = this._q.then(() => new Promise((r) => setTimeout(r, 60))).then(() => { const gc = document.createElement('canvas'), d = this.data(c), V = Galaxy.open(gc, d, { hand: true }); V.size(480, 300); V.route(d.sets[0].ids); this.light(V, d, 0, true); V.prog = d.plays; V.draw(1, 4); const out = document.createElement('canvas'); out.width = 480; out.height = 300; const g = out.getContext('2d'); g.fillStyle = '#07080d'; g.fillRect(0, 0, 480, 300); g.drawImage(gc, 0, 0); V.close(); return out.toDataURL('image/jpeg', 0.86); }).catch(() => '')); if (this._t.size > 40) this._t.delete(this._t.keys().next().value); this._t.set(key, p); return p;
  },
  bubble(o, mine, from) {
    const c = this.msg(o), el = document.createElement('button'); el.type = 'button'; el.className = 'ng-b'; if (!c) { el.textContent = 'Serata non leggibile'; el.disabled = true; return el; } el.innerHTML = '<i></i><span><b></b><small></small></span>';
    el.querySelector('b').textContent = mine ? 'La tua serata' : 'La serata di ' + (from ? from.name : 'un amico'); el.querySelector('small').textContent = `${this.day(c.at)}, ${brani(c.n)}`; el.title = 'Guardala brano dopo brano'; this.thumb(c, JSON.stringify(c)).then((u) => { if (u) el.firstChild.style.backgroundImage = `url("${u}")`; }); el.onclick = () => DjSoul.open(null, { card: c, who: mine ? null : from }); return el;
  },

  // ---------- avviso a fine set ----------
  last: 0, el: null,
  // musica ferma da un po', niente registrazione in corso, una serata vera: almeno cinque brani. Una volta sola, a meno che dopo si riprenda a suonare davvero
  tick(now = Date.now()) {
    if (this.air() || Rec.cur) { this.last = now; return this.hush(); } if (!this.last || now - this.last < this.QUIET || this.el) return; const s = SetHistory.data[SetHistory.data.length - 1]; if (!s || s.items.length < this.MIN || now - s.end > 20 * 60e3) return;
    let k = {}; try { k = JSON.parse(localStorage.getItem(this.KEY)) || {}; } catch (e) { /* mai visto */ } if (k.id === s.id && s.items.length - k.n < this.AGAIN) return; if (document.hidden || DjSoul.ov || document.querySelector('[aria-modal=true]:not([hidden])') || !$('#history').hidden || !$('#settings').hidden) return;
    localStorage.setItem(this.KEY, JSON.stringify({ id: s.id, n: s.items.length })); const e = (this.el = document.createElement('div')); e.className = 'ng-say'; e.setAttribute('role', 'status'); e.innerHTML = `<i></i><span><b>La tua serata è una galassia</b><small>${brani(s.items.length)}, guardala comporsi</small></span><button class="primary" data-n="go">Guarda</button><button class="ng-x" data-n="x" title="Chiudi" aria-label="Chiudi">${DjSoul.icon('x')}</button>`;
    e.onclick = (x) => { const b = x.target.closest('[data-n]'); if (!b) return; this.hush(); if (b.dataset.n === 'go') DjSoul.open(s.id); }; document.body.append(e); const c = this.card(s); if (c) this.thumb(c, s.id + s.items.length).then((u) => { if (u && e.isConnected) e.firstChild.style.backgroundImage = `url("${u}")`; }); this._x = setTimeout(() => this.hush(), 10 * 60e3);
  },
  hush() { const e = this.el; if (!e) return; clearTimeout(this._x); this.el = null; e.classList.add('bye'); setTimeout(() => e.remove(), 240); },
  init() { setInterval(() => { try { this.tick(); } catch (e) { /* mai fermare il resto */ } }, 3000); },
};
