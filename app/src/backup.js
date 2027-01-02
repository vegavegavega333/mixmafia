// ======================= Backup della libreria: tutto quello che hai costruito, in un file .mixmafia =======================
// Dentro: playlist, cue, griglie, analisi, storico dei set, voti agli switch, mix ricordati, stile imparato, comandi MIDI e impostazioni.
// Fuori: le canzoni e tutto quello che è personale o segreto (account, licenza, codici di jam, telecomando e serate).
// Formato: una riga JSON per dato, compressa con gzip. Prima riga l'intestazione, ultima il conto delle righe.
// Regole: un backup appena fatto si rilegge prima di dire "salvato"; un file si controlla tutto prima di toccare qualcosa;
// playlist, cue, voti, mix e storico si scrivono in una transazione sola (o tutto o niente) e si può tornare a com'era prima.
// Chi aggiunge un'impostazione in localStorage la metta in LS; quello che sta in IndexedDB "meta" entra da solo.
const Backup = {
  V: 1, EXT: '.mixmafia', UNDO: 7 * 864e5, MAX_LINE: 64 * 1024 * 1024, // MAX_LINE: per riga, non in tutto (le analisi si leggono una alla volta, con migliaia di brani passano i 100 MB)
  LS: ['mmSettings', 'mmHands', 'mmFxSong', 'mmTree', 'mmQuantize', 'mmBpmRange', 'mmLearn', 'mmStyle', 'mmCoach', 'mmPhones', 'mmKeylock', 'mmZoom', 'mmAmMore', 'mmFolds', 'mmUsbKnown', 'mmUsbFuse'],
  SKIP: new Set(['__usbHandle', '__before', '__moved', '__bgimg']), // legati a questo computer, oppure scritti a parte (__bgimg)
  FREE: new Set(['name', 'title', 'artist', 'key', 'keys', 'a', 'b', 'dev']), // nomi scritti da persone o file: la pagina li protegge già
  TYPES: { Uint8Array, Int8Array, Uint16Array, Int16Array, Uint32Array, Int32Array, Float32Array, Float64Array },
  moved: null, // brani del backup che qui non ci sono ancora: { map: { "nome|dimensione": [chiavi] }, lib: [nome|dimensione] }

  // ---------- file ----------
  b64(b) { let s = ''; for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode.apply(null, b.subarray(i, i + 8192)); return btoa(s); },
  bytes(s) { const r = atob(s), b = new Uint8Array(r.length); for (let i = 0; i < r.length; i++) b[i] = r.charCodeAt(i); return b; },
  pack(v) { return JSON.stringify(v, (k, x) => (ArrayBuffer.isView(x) ? { $t: x.constructor.name, b: this.b64(new Uint8Array(x.buffer, x.byteOffset, x.byteLength)) } : x)); },
  unpack(s) {
    return JSON.parse(s, (k, x) => {
      if (!x || typeof x !== 'object' || typeof x.$t !== 'string') return x;
      if (!Object.hasOwn(this.TYPES, x.$t)) throw new Error('dato sconosciuto'); return new this.TYPES[x.$t](this.bytes(x.b).buffer);
    });
  },
  name() { const d = new Date(), z = (n) => String(n).padStart(2, '0'); return `MixMafia ${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}${this.EXT}`; },
  async make(tick = () => { }) {
    const z = new CompressionStream('gzip'), w = z.writable.getWriter(), out = new Response(z.readable).blob(), enc = new TextEncoder(); let n = 0;
    const line = (s) => w.write(enc.encode(s + '\n')), row = (s) => { n++; return line(s); };
    await line(JSON.stringify({ mixmafia: 'backup', v: this.V, at: Date.now() }));
    for (const k of this.LS) { const v = localStorage.getItem(k); if (v != null) await row(JSON.stringify(['ls', k, v])); }
    await row(this.pack(['lib', '', lib.tracks.filter((t) => !t.usb).map((t) => t.key)]));
    const img = Settings.s.bg === 'image' && await DB.get('meta', '__bgimg'); if (img instanceof Blob) await row(this.pack(['img', img.type, new Uint8Array(await img.arrayBuffer())]));
    const L = []; for (const st of ['meta', 'ana']) for (const k of await DB.keys(st) || []) if (typeof k === 'string' && !this.SKIP.has(k)) L.push([st, k]);
    for (let i = 0; i < L.length; i++) { const v = await DB.get(...L[i]); if (v != null && !(v instanceof Blob)) await row(this.pack([...L[i], v])); await this.rest(); if (i % 8 === 0) tick(i / L.length); }
    await line(JSON.stringify(['fine', n])); await w.close(); tick(1); return out;
  },
  // a pezzi corti: si può salvare anche mentre la musica suona
  async rest() { const t = performance.now(); if (t - (this._br || 0) > 10) { await new Promise((r) => setTimeout(r, 0)); this._br = performance.now(); } },
  async lines(f, each, tick = () => { }) {
    let got = 0, buf = '', i = 0; const count = new TransformStream({ transform(c, x) { got += c.byteLength; x.enqueue(c); } });
    const r = f.stream().pipeThrough(count).pipeThrough(new DecompressionStream('gzip')).pipeThrough(new TextDecoderStream()).getReader();
    for (;;) {
      const { value, done } = await r.read(); if (done) break;
      const p = (buf + value).split('\n'); buf = p.pop(); if (buf.length > this.MAX_LINE) throw new Error('backup troppo grande'); for (const s of p) { await each(s, i++); await this.rest(); } if (p.length) tick(Math.min(1, got / f.size));
    }
    if (buf) throw new Error('file tagliato');
  },
  // Il file può arrivare da chiunque: fuori dai nomi, nei testi non passa niente che possa diventare codice nella pagina
  clean(v, free) {
    if (typeof v === 'string') return free ? v : v.replace(/[<>"]/g, '');
    if (!v || typeof v !== 'object' || ArrayBuffer.isView(v)) return v;
    if (Array.isArray(v)) return v.map((x) => this.clean(x, free));
    const o = {}; for (const k of Object.keys(v)) if (k !== '__proto__') o[k] = this.clean(v[k], this.FREE.has(k)); return o;
  },
  okLs(k, s) {
    if (k === 'mmKeylock') return /^A?B?$/.test(s) ? s : null; // i deck col lucchetto chiuso, non è JSON
    if (k === 'mmStyle') return /^[^<>"|]{0,40}\|[0-9a-f]{12}$/.test(s) ? s : null; // Automix di un amico acceso (style.js)
    let v; try { v = this.clean(JSON.parse(s)); } catch (e) { return null; }
    if (k !== 'mmSettings') return JSON.stringify(v);
    const o = {}, same = (x, d) => typeof x === typeof d && Array.isArray(x) === Array.isArray(d), txt = (x) => typeof x !== 'string' || /^[\w#. -]{0,60}$/.test(x);
    for (const [q, d] of Object.entries(Settings.def)) { const x = v && v[q]; if (same(x, d) && txt(x) && (!Array.isArray(x) || x.every((y) => typeof y === 'string' && txt(y)))) o[q] = x; }
    return JSON.stringify(o);
  },
  okMeta(k, v) {
    const arr = (x) => { if (!Array.isArray(x)) throw new Error('dato non valido: ' + k); return x; };
    if (k === '__votes') return arr(v).filter((r) => Array.isArray(r) && typeof r[0] === 'string' && typeof r[1] === 'string' && r[2] && typeof r[2].s === 'object' && r[2].s).map(([a, b, r]) => [a, b, this.clean(r)]);
    if (k === '__styles') return Styles.stored(v);
    if (k === '__pads') return Kit.valid(v); // i set di suoni; i file sono righe a parte
    if (k.startsWith('__padsnd:')) { if (!v || !(v.d instanceof Uint8Array)) throw new Error('suono non valido'); return { name: String(v.name || '').slice(0, 60), d: v.d }; }
    if (k === '__learn') return Learn.valid(v); // cosa ha imparato la Soul
    if (k === '__pairs') return Pairs.valid(this.clean(arr(v)));
    if (k === '__history') return this.clean(arr(v)).filter((s) => s && s.id && Array.isArray(s.items)).map((s) => Object.assign(s, { start: +s.start || 0, end: +s.end || 0, rec: Array.isArray(s.rec) ? s.rec : [] }));
    if (k === '__playlists') {
      const node = (p) => p && Number.isInteger(p.id) && typeof p.name === 'string', c = this.clean(v); if (!arr(c && c.list).every(node) || !arr(c.folders || []).every(node)) throw new Error('playlist non valide');
      for (const p of c.list) p.keys = (Array.isArray(p.keys) ? p.keys : []).filter((x) => typeof x === 'string'), p.smart && (p.smart = Smart.valid(p.smart)); return c;
    }
    return this.clean(v);
  },
  // legge e controlla tutto senza toccare niente; le analisi, che pesano, si contano e basta
  async check(f, tick) {
    const c = { at: 0, meta: new Map(), ls: {}, lib: [], img: null, ana: [] }; let n = 0, end = -1;
    await this.lines(f, (s, i) => {
      if (!i) { const h = JSON.parse(s); if (h.mixmafia !== 'backup') throw new Error('non è un backup'); if (h.v > this.V) throw Object.assign(new Error('versione nuova'), { newer: true }); c.at = +h.at || 0; return; }
      if (end >= 0) throw new Error('righe dopo la fine');
      const [st, k, v] = this.unpack(s); if (st === 'fine') { end = k; return; } n++;
      if (typeof k !== 'string') throw new Error('riga non valida');
      if (st === 'ana') { if (!v || typeof v !== 'object') throw new Error('analisi non valida'); c.ana.push(k); }
      else if (st === 'meta') { if (!this.SKIP.has(k)) c.meta.set(k, this.okMeta(k, v)); }
      else if (st === 'ls') { const x = this.LS.includes(k) ? this.okLs(k, v) : null; if (x != null) c.ls[k] = x; }
      else if (st === 'lib') c.lib = v.filter((x) => typeof x === 'string');
      else if (st === 'img' && /^image\/[\w.+-]+$/.test(k) && v instanceof Uint8Array) c.img = new Blob([v], { type: k });
    }, tick);
    if (end !== n) throw new Error('file incompleto');
    c.sum = this.sum(c.meta, c.ana); return c;
  },
  sum(meta, ana) {
    const cue = new Set(); for (const [k, m] of meta) if (!k.startsWith('__') && m && ((Array.isArray(m.hot) && m.hot.some((h) => h != null)) || m.cue != null)) cue.add(Votes.id(k)); // lo stesso brano con due date conta una volta
    return { pl: ((meta.get('__playlists') || {}).list || []).filter((p) => !p.dev).length, cue: cue.size, ana: new Set(ana.map((k) => Votes.id(k))).size, set: (meta.get('__history') || []).filter((s) => s.items.length).length, voti: (meta.get('__votes') || []).length };
  },
  async now() {
    const meta = new Map(); for (const k of await DB.keys('meta') || []) if (typeof k === 'string' && !this.SKIP.has(k)) meta.set(k, await DB.get('meta', k));
    return this.sum(meta, await DB.keys('ana') || []);
  },

  // ---------- ripristino ----------
  isTrack: (k) => /\|\d+\|\d+$/.test(k),
  // Su un altro computer lo stesso file può avere un'altra data: si riconosce da nome e dimensione (come i voti)
  async apply(f, c, tick = () => { }) {
    const have = new Set(lib.tracks.map((t) => t.key)), byId = new Map(lib.tracks.map((t) => [Votes.id(t.key), t.key]));
    const to = (k) => (!this.isTrack(k) || have.has(k) ? k : byId.get(Votes.id(k)) || k);
    const moved = { map: {}, lib: [...new Set(c.lib.filter((k) => !have.has(to(k))).map((k) => Votes.id(k)))] }, M = new Map();
    const note = (k) => { if (!this.isTrack(k) || have.has(to(k))) return; const id = Votes.id(k); M.has(id) ? M.get(id).add(k) : M.set(id, new Set([k])); };
    for (const k of c.meta.keys()) note(k); c.ana.forEach(note); c.lib.forEach(note);
    // analisi: sono solo un risparmio di tempo, quelle buone che ci sono già restano
    const range = +(JSON.parse(c.ls.mmBpmRange || '0')) || +$('#bpmRange').value; let box = [];
    const flush = async () => {
      const L = box; box = []; const old = await DB.getMany('ana', L.map((x) => x[0])), put = L.filter((x, i) => { const o = old && old[i]; return !o || o.version < x[1].version || (o.minBpm || 80) !== range; });
      if (put.length && !await DB.write('ana', put)) throw new Error('spazio finito');
    };
    await this.lines(f, async (s, i) => { if (!i || !s.startsWith('["ana"')) return; const [, k, v] = this.unpack(s); box.push([to(k), this.clean(v)]); if (box.length >= 40) await flush(); }, tick);
    if (box.length) await flush();
    // tutto il resto in un colpo solo
    const put = new Map();
    for (const [k, v] of c.meta) if (!k.startsWith('__')) { if (!put.has(to(k)) || k === to(k)) put.set(to(k), v); } else put.set(k, v);
    const pl = put.get('__playlists'); if (pl) for (const p of pl.list) { p.keys = [...new Set(p.keys.map(to))]; p.keys.forEach(note); }
    // storico e voti non si perdono mai: a quelli del backup si aggiungono quelli fatti dopo
    const hs = put.get('__history'); if (hs) { for (const s of hs) for (const it of s.items) { if (it.key) it.key = to(it.key); if (it.sw && it.sw.a) it.sw.a = to(it.sw.a); } const m = new Map(hs.map((s) => [s.id, s])); for (const s of SetHistory.data) { const o = m.get(s.id); if (!o || o.items.length <= s.items.length) m.set(s.id, s); } put.set('__history', [...m.values()].sort((x, y) => x.start - y.start)); }
    const vo = put.get('__votes'); if (vo) { const m = new Map(vo.map((r) => [r[0] + '\n' + r[1], r])); for (const r of await DB.get('meta', '__votes') || []) { const k = r[0] + '\n' + r[1], o = m.get(k); if (!o || (o[2].at || 0) < (r[2].at || 0)) m.set(k, o ? [r[0], r[1], Votes.join(r[2], o[2])] : r); else Votes.join(o[2], r[2]); } put.set('__votes', [...m.values()]); }
    const pr = put.get('__pairs'); if (pr) put.set('__pairs', Pairs.merge(pr, Pairs.list)); // lo stesso per i mix ricordati
    const sy = put.get('__styles'); if (sy) put.set('__styles', { id: sy.id || Styles.id, list: Styles.merge(sy.list, Styles.list), look: sy.look ?? Styles.look, mix: { ...Styles.mix, ...sy.mix } }); // e per gli Automix ricevuti
    const kt = put.get('__pads'); if (kt) put.set('__pads', Kit.merge(kt, Kit.S)); // e i set di suoni fatti dopo
    const ln = put.get('__learn'); if (ln && Learn.data) put.set('__learn', Learn.merge(ln, Learn.data)); // e per quello che ha imparato la Soul
    if (c.img) put.set('__bgimg', c.img);
    if (c.ls.mmFxSong) { const o = JSON.parse(c.ls.mmFxSong) || {}, n = {}; for (const k in o) n[to(k)] = o[k]; c.ls.mmFxSong = JSON.stringify(n); }
    for (const [id, s] of M) moved.map[id] = [...s];
    // com'era prima, per poter tornare indietro
    const before = { at: Date.now(), of: c.at, put: [], del: [], ls: {} }, keys = [...put.keys()], old = await DB.getMany('meta', keys); if (!old) throw new Error('memoria non leggibile');
    keys.forEach((k, i) => (old[i] === undefined ? before.del.push(k) : before.put.push([k, old[i]])));
    for (const k of [...Object.keys(c.ls), 'mm_backup']) before.ls[k] = localStorage.getItem(k);
    if (!await DB.write('meta', [...put, ['__before', before], ['__moved', moved]], [], true)) throw new Error('scrittura non riuscita');
    this.setLs(Object.assign(c.ls, { mm_backup: JSON.stringify({ at: c.at, size: f.size, sum: c.sum }) }));
  },
  setLs(o) { for (const k in o) try { o[k] == null ? localStorage.removeItem(k) : localStorage.setItem(k, o[k]); } catch (e) { console.warn(e); } },
  async revert() { const b = this.before; if (!b || !await DB.write('meta', b.put, [...b.del, '__before', '__moved'], true)) return false; this.setLs(b.ls); return true; },

  // un brano aggiunto dopo il ripristino riprende cue, analisi e posto nelle playlist (chiamata da prepTrack)
  async adopt(t) {
    await this.ready; const m = this.moved; if (!m) return; const id = Votes.id(t.key), L = Object.hasOwn(m.map, id) && m.map[id]; if (!L) return;
    const at = L.indexOf(t.key);
    if (at >= 0) { L.splice(at, 1); if (!L.length) delete m.map[id]; }
    else {
      delete m.map[id];
      for (const st of ['meta', 'ana']) { if (await DB.get(st, t.key) != null) continue; for (const k of L) { const v = await DB.get(st, k); if (v != null) { await DB.put(st, t.key, v); break; } } }
      for (const k of L) this.swap.set(k, t.key);
    }
    const n = m.lib.length; m.lib = m.lib.filter((x) => x !== id); this.found += n - m.lib.length;
    clearTimeout(this._s); this._s = setTimeout(() => this.settle(), 400);
  },
  swap: new Map(), found: 0,
  settle() {
    const S = this.swap, to = (k) => S.get(k) || k; this.swap = new Map();
    if (S.size) {
      for (const p of Playlists.list) if (p.keys && p.keys.some((k) => S.has(k))) p.keys = [...new Set(p.keys.map(to))];
      for (const s of SetHistory.data) for (const i of s.items) { i.key = to(i.key); if (i.sw) i.sw.a = to(i.sw.a); }
      const fx = (SongFx.own(null), SongFx.mem); for (const k of Object.keys(fx)) if (S.has(k)) { fx[to(k)] = fx[k]; delete fx[k]; } try { localStorage.setItem(SongFx.K, JSON.stringify(fx)); } catch (e) { }
      Playlists.save(); SetHistory.save();
    }
    DB.put('meta', '__moved', this.moved); if (this.found) { toast(this.found === 1 ? '1 brano ritrovato, con i suoi cue e le playlist' : `${this.found} brani ritrovati, con i loro cue e le playlist`, 4000); this.found = 0; }
    Playlists.renderSide(); updateLibHeader(); if (Playlists.atView(lib.view)) renderLibrary(true); if (this.el) this.paint();
  },

  // ---------- schermata (Impostazioni › Backup) ----------
  // La cassa dei dischi: aperta con le tue copertine finché c'è qualcosa da salvare, chiusa quando è tutto nel file.
  st: 'idle', el: null, cur: null, chk: null, file: null,
  COLS: [['pl', 'Playlist', 'Playlist'], ['cue', 'Brano con cue', 'Brani con cue'], ['ana', 'Brano analizzato', 'Brani analizzati'], ['set', 'Set suonato', 'Set suonati'], ['voti', 'Voto agli switch', 'Voti agli switch']],
  get still() { return VoteUI.still || document.body.classList.contains('motion-reduced'); },
  get last() { try { return JSON.parse(localStorage.getItem('mm_backup')) || null; } catch (e) { return null; } },
  day(ms) { return new Date(ms).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }); },
  when(ms) { const d = new Date(ms), a = (x) => new Date(x).setHours(0, 0, 0, 0), g = Math.round((a(Date.now()) - a(ms)) / 864e5), h = SetHistory.hm(ms); return g === 0 ? 'oggi alle ' + h : g === 1 ? 'ieri alle ' + h : g < 7 && g > 0 ? `${g} giorni fa` : 'il ' + this.day(ms); },
  size(b) { return b < 1e6 ? Math.max(1, Math.round(b / 1e3)) + ' KB' : (b / 1e6).toFixed(b < 1e7 ? 1 : 0).replace('.', ',') + ' MB'; },
  html() {
    const cov = this.covers().map((t, i, L) => { const x = i - (L.length - 1) / 2; return `<span class="bk-r" style="--x:${x};--r:${(x * 2.2 + (i % 2 ? 1.3 : -1.3)).toFixed(1)}deg;--y:${Math.abs(x) * 5 + (i % 2) * 7}px;--i:${i}">${covHtml(t)}</span>`; }).join('');
    return `<section class="bk"><h3>Backup</h3>
      <div class="bk-stage"><div class="bk-case"><div class="bk-in">${cov}</div><i class="bk-lid"></i><div class="bk-front"><svg class="bk-star" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 14V86M81.2 32L18.8 68M81.2 68L18.8 32" stroke="url(#bkG)" stroke-width="19" stroke-linecap="round"/><defs><linearGradient id="bkG" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="80" y2="80"><stop offset="0" stop-color="var(--a)"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="var(--b)"/></linearGradient></defs></svg></div></div><i class="bk-bar"></i></div>
      <div class="bk-say" role="status"><b></b><p></p></div>
      <dl class="bk-n">${this.COLS.map(([k]) => `<div data-n="${k}"><dd>–</dd><dt></dt><small></small></div>`).join('')}</dl>
      <div class="bk-act"></div><input type="file" id="bkFile" accept="${this.EXT}" hidden></section>`;
  },
  // sette dischi: prima quelli con una copertina
  covers() { const L = lib.tracks.filter((t) => t.cover).slice(0, 7); for (const t of lib.tracks) { if (L.length >= 7) break; if (!L.includes(t)) L.push(t); } while (L.length < 7) L.push({}); return L; },
  async loadCovers() {
    if (lib.tracks.filter((t) => t.cover).length >= 7) return;
    for (const t of lib.tracks.slice(0, 40)) if (t.cover === undefined) try { await Cover.get(t); } catch (e) { }
    if (!this.el) return; const c = this.covers(); this.el.querySelectorAll('.bk-r').forEach((r, i) => { if (c[i].cover && r.firstChild.classList.contains('none')) r.innerHTML = covHtml(c[i]); });
  },
  mount(box) {
    if (this.el && box.contains(this.el)) return this.paint(); // la schermata è già qui: non si ricomincia l'animazione
    box.innerHTML = this.html(); this.el = box.querySelector('.bk'); this._shut = undefined; this.paint(); this.loadCovers();
    this.now().then((s) => { this.cur = s; this.paint(); });
  },
  gone() { this.el = null; if (this.st === 'review' || this.st === 'done') { this.st = 'idle'; this.chk = this.file = null; } },
  // novità dall'ultimo backup, a parole
  news() {
    const l = this.last, c = this.cur; if (!l || !c) return null; const w = { pl: ['playlist', 'playlist'], cue: ['brano con cue', 'brani con cue'], ana: ['brano analizzato', 'brani analizzati'], set: ['set', 'set'], voti: ['voto', 'voti'] };
    const L = Object.keys(w).filter((k) => c[k] > (l.sum[k] || 0)).map((k) => { const n = c[k] - (l.sum[k] || 0); return n + ' ' + w[k][n === 1 ? 0 : 1]; });
    return L.length > 1 ? L.slice(0, -1).join(', ') + ' e ' + L[L.length - 1] : L[0] || '';
  },
  view() {
    const l = this.last, news = this.news(), miss = this.moved ? this.moved.lib.length : 0, B = (a, t, c = '') => `<button data-bk="${a}" class="${c}">${t}</button>`, undo = this.before ? B('undo', 'Torna a com\'era prima', 'ghost') : '';
    const pick = B('pick', 'Ripristina da file');
    if (this.st === 'saving') return { shut: false, t: 'Metto via tutto…', p: 'Tieni aperta l\'app ancora un momento.', act: '' };
    if (this.st === 'reading') return { shut: true, t: 'Apro il backup…', p: 'Controllo che il file sia intero.', act: '' };
    if (this.st === 'restoring') return { shut: true, t: 'Rimetto tutto a posto…', p: 'Tra poco MixMafia si riapre da sola.', act: '' };
    if (this.st === 'review') return { shut: true, t: 'Backup del ' + this.day(this.chk.at), p: 'Playlist, cue e impostazioni tornano quelle del file. Canzoni, set, voti e mix che hai già restano.', act: B('no', 'Annulla', 'ghost') + B('go', 'Ripristina', 'primary'), n: this.chk.sum, vs: true };
    const add = miss ? { t: miss === 1 ? 'Manca 1 brano' : `Mancano ${miss} brani`, p: 'Aggiungi la cartella con la tua musica: cue e playlist si riattaccano da soli.' } : null;
    if (this.st === 'done') return { shut: false, t: add ? 'Ripristinato. ' + add.t : 'Tutto al suo posto', p: add ? add.p : 'Playlist, cue e impostazioni sono di nuovo qui.', act: undo + (miss ? B('add', 'Aggiungi la cartella', 'primary') : B('ok', 'Fatto', 'primary')) };
    if (this.st === 'saved') return { shut: true, t: 'Salvato e controllato', p: `${this.size(l.size)}. Tienilo su una chiavetta o nel cloud, non solo su questo computer.`, act: undo + pick + B('save', 'Salva un altro') };
    if (add) return { shut: false, t: add.t, p: add.p, act: undo + pick + B('save', 'Salva un backup') + B('add', 'Aggiungi la cartella', 'primary') };
    const fresh = !!l && news === '';
    return { shut: fresh, t: l ? 'Ultimo backup ' + this.when(l.at) : 'Nessun backup ancora', p: l ? (news ? `Da allora: ${news}.` : 'Da allora niente di nuovo da salvare.') : 'Playlist, cue e set stanno solo su questo computer. Salvali in un file: le canzoni restano fuori.', act: undo + pick + B('save', 'Salva un backup', 'primary') };
  },
  paint() {
    const el = this.el; if (!el) return; const v = this.view(), $e = (s) => el.querySelector(s), first = this._shut === undefined, put = (e, t) => (first || !e.textContent || this.still ? (clearTimeout(e._vt), e.textContent = t) : VoteUI.swap(e, t));
    put($e('.bk-say b'), v.t); put($e('.bk-say p'), v.p);
    const act = $e('.bk-act'); if (act._h !== v.act) { act._h = v.act; act.innerHTML = v.act; if (!first && !this.still) [...act.children].forEach((b, i, L) => b.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 320, delay: (L.length - 1 - i) * 50, easing: VoteUI.OUT, fill: 'backwards' })); }
    const n = v.n || this.cur; if (n) for (const [k, one, many] of this.COLS) { const d = el.querySelector(`[data-n=${k}]`), [dd, dt, sm] = d.children; this.count(dd, n[k]); dt.textContent = n[k] === 1 ? one : many; const diff = v.vs && this.cur && Object.values(this.cur).some(Boolean) && this.cur[k] !== n[k]; if (diff) sm.textContent = 'ora ' + this.cur[k].toLocaleString('it-IT'); sm.classList.toggle('on', !!diff); }
    if (this._shut !== v.shut) this.lid(v.shut, first); this._shut = v.shut;
    el.classList.toggle('busy', ['saving', 'reading', 'restoring'].includes(this.st)); el.setAttribute('aria-busy', el.classList.contains('busy'));
  },
  // il numero corre fino a quello nuovo
  count(e, to) {
    const from = e._n || 0; if (e._n === to) return; e._n = to; cancelAnimationFrame(e._r); if (this.still) { e.textContent = to.toLocaleString('it-IT'); return; }
    const t0 = performance.now(), f = (t) => { const k = Math.min(1, Math.max(0, (t - t0) / 600)), x = Math.round(from + (to - from) * (1 - (1 - k) ** 4)); e.textContent = x.toLocaleString('it-IT'); if (k < 1) e._r = requestAnimationFrame(f); }; f(t0);
  },
  bar(f) { const b = this.el && this.el.querySelector('.bk-bar'); if (b) b.style.transform = `scaleX(${f})`; },
  // cassa: chiudendo i dischi scendono uno alla volta, poi arriva il coperchio e l'asterisco scatta come una serratura
  lid(shut, now) {
    const c = this.el.querySelector('.bk-case'); c.classList.toggle('shut', shut); if (now || this.still) return Promise.resolve();
    const S = VoteUI.SPRING, O = VoteUI.OUT, D = [...c.querySelectorAll('.bk-r')], lid = c.querySelector('.bk-lid'), star = c.querySelector('.bk-star'), an = [];
    c.getAnimations({ subtree: true }).forEach((a) => a.cancel());
    const up = (d) => { const g = getComputedStyle(d), v = (k) => g.getPropertyValue(k); return `translate(${+v('--x') * 43}px,${v('--y')}) rotate(${v('--r')})`; }, down = (d) => `translate(${+getComputedStyle(d).getPropertyValue('--x') * 34}px,124px)`;
    if (shut) {
      D.forEach((d, i) => an.push(d.animate([{ transform: up(d) }, { transform: up(d) + ' translateY(-12px)', offset: .3, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: down(d) }], { duration: 420, delay: i * 70, easing: O, fill: 'backwards' })));
      an.push(lid.animate([{ opacity: 0, transform: 'translateY(-70px) rotate(-5deg)' }, { opacity: 1, transform: 'translateY(-30px) rotate(-3deg)', offset: .4 }, { opacity: 1, transform: 'none' }], { duration: 440, delay: 760, easing: 'cubic-bezier(.5,0,.75,.6)', fill: 'backwards' }));
      an.push(c.animate([{ transform: 'none' }, { transform: 'translateY(4px) scale(1.012,.985)', offset: .3 }, { transform: 'none' }], { duration: 380, delay: 1190, easing: S }));
      an.push(star.animate([{ transform: 'rotate(0)' }, { transform: 'rotate(60deg)' }], { duration: 520, delay: 1260, easing: S, fill: 'backwards' }));
    } else {
      an.push(star.animate([{ transform: 'rotate(60deg)' }, { transform: 'rotate(0)' }], { duration: 460, easing: S }));
      an.push(lid.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: 'translateY(-26px) rotate(4deg)', offset: .5 }, { opacity: 0, transform: 'translateY(-64px) rotate(7deg)' }], { duration: 420, delay: 220, easing: O, fill: 'backwards' }));
      D.forEach((d, i) => an.push(d.animate([{ transform: down(d) }, { transform: up(d) }], { duration: 620, delay: 400 + i * 60, easing: S, fill: 'backwards' })));
    }
    return Promise.all(an.map((a) => a.finished)).catch(() => { });
  },
  // l'asterisco scatta di un sesto di giro, come a ogni battuta
  tick() { const s = this.el && this.el.querySelector('.bk-star'); if (s) s.animate([{ transform: 'rotate(60deg)' }, { transform: 'rotate(120deg)' }], { duration: 480, easing: VoteUI.SPRING }); },
  go(st) { this.st = st; this.paint(); },
  busy() { return ['saving', 'reading', 'restoring'].includes(this.st); },

  // Il posto si sceglie prima, finché vale il clic; dove il browser non lo permette si passa dai download
  async save() {
    if (this.busy()) return; const name = this.name(); let h = null;
    try { h = await window.showSaveFilePicker({ id: 'mixmafia-backup', startIn: 'documents', suggestedName: name, types: [{ description: 'Backup MixMafia', accept: { 'application/x-mixmafia': [this.EXT] } }] }); }
    catch (e) { if (e && e.name === 'AbortError') return; }
    this.go('saving');
    try {
      const f = await this.make((x) => this.bar(x * .75)), c = await this.check(f, (x) => this.bar(.75 + x * .25)); let ok = false;
      if (h) try { const w = await h.createWritable(); try { await w.write(f); await w.close(); ok = true; } catch (e) { w.abort().catch(() => { }); throw e; } } catch (e) { console.warn(e); }
      if (!ok && !await saveFile(name, f, 'Backup')) { this.bar(0); return this.go('idle'); }
      try { localStorage.setItem('mm_backup', JSON.stringify({ at: c.at, size: f.size, sum: c.sum })); } catch (e) { }
      this.cur = c.sum; this.go('saved'); this.bar(0);
    } catch (e) { console.warn(e); this.bar(0); this.go('idle'); toast('Backup non riuscito. Libera un po\' di spazio e riprova.', 5000); }
  },
  async pick(f) {
    if (this.busy()) return;
    if ($('#settings').hidden || Settings.sec !== 'backup') Settings.open('backup');
    this.file = f; this.go('reading');
    try { this.chk = await this.check(f, (x) => this.bar(x)); this.cur = await this.now(); this.bar(0); this.go('review'); }
    catch (e) { console.warn(e); this.bar(0); this.go('idle'); toast(e.newer ? 'Questo backup viene da una versione più nuova: aggiorna MixMafia e riprova.' : 'Questo file non è un backup di MixMafia, oppure è rovinato. Non ho cambiato niente.', 6000); }
  },
  // niente ricariche con la musica in onda, durante una registrazione o in jam
  free() {
    const w = decks.A.playing || decks.B.playing || Automix.on ? 'Ferma prima la musica' : Rec.on ? 'Ferma prima la registrazione' : B2B.active ? 'Esci prima dalla jam' : ''; if (w) toast(w + ': per ripristinare l\'app si riapre.', 4500); return !w;
  },
  async restore() {
    if (this.st !== 'review' || !this.free()) return; const f = this.file, c = this.chk; this.go('restoring'); const tk = this.still ? 0 : setInterval(() => this.tick(), 600);
    try { await Promise.all([this.apply(f, c, (x) => this.bar(x)), new Promise((r) => setTimeout(r, this.still ? 0 : 1300))]); this.reload('done'); }
    catch (e) { console.warn(e); this.bar(0); this.go('idle'); toast('Ripristino non riuscito: è rimasto tutto com\'era.', 6000); } finally { clearInterval(tk); }
  },
  async undo(b) {
    if (!this.free()) return; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sicuro? Tocca di nuovo'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Torna a com\'era prima'; } }, 3500); return; }
    if (await this.revert()) this.reload('undone'); else toast('Non riesco a tornare indietro adesso. Riprova.', 5000);
  },
  reload(why) { try { sessionStorage.setItem('mm_backup_done', why); } catch (e) { } location.reload(); },

  boot() {
    this.ready = (async () => {
      const m = await DB.get('meta', '__moved'); if (m && m.map && Object.keys(m.map).length) this.moved = m;
      const b = await DB.get('meta', '__before'); if (b && Date.now() - b.at < this.UNDO) this.before = b; else if (b) DB.del('meta', '__before');
    })();
    let why = null; try { why = sessionStorage.getItem('mm_backup_done'); sessionStorage.removeItem('mm_backup_done'); } catch (e) { }
    if (why === 'undone') toast('Tornato tutto com\'era prima', 4000);
    // aspetta che la libreria sia di nuovo sullo schermo, così i dischi escono con le copertine
    if (why === 'done') Promise.all([this.ready, this.lib]).then(() => { this.st = 'restoring'; Settings.open('backup'); setTimeout(() => { if (this.st === 'restoring') this.go('done'); }, 450); });
    const ov = $('#settings'), isB = (f) => f && f.name.toLowerCase().endsWith(this.EXT);
    ov.addEventListener('click', (e) => {
      const b = e.target.closest('[data-bk]'); if (!b) return; const a = b.dataset.bk;
      if (a === 'save') this.save(); else if (a === 'pick') $('#bkFile').click(); else if (a === 'go') this.restore(); else if (a === 'undo') this.undo(b);
      else if (a === 'no' || a === 'ok') { this.chk = this.file = null; this.go('idle'); } else if (a === 'add') { Settings.close(); $('#folderInput').click(); }
    });
    ov.addEventListener('change', (e) => { if (e.target.id === 'bkFile') { const f = e.target.files[0]; e.target.value = ''; if (f) this.pick(f); } });
    $('#emptyBackup').onclick = () => Settings.open('backup');
    // il file si può anche trascinare ovunque nella finestra
    document.addEventListener('drop', (e) => { const f = [...(e.dataTransfer ? e.dataTransfer.files : [])].find(isB); if (!f) return; e.preventDefault(); e.stopPropagation(); $('#lib').classList.remove('drag'); this.pick(f); }, true);
    ov.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); }); ov.addEventListener('drop', (e) => e.preventDefault());
    if (window.__dj) Object.assign(window.__dj, { Backup, DB });
  }
};
queueMicrotask(() => Backup.boot());
