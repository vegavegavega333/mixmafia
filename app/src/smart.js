// ======================= Playlist intelligenti: si riempiono da sole =======================
// Una playlist con p.smart non ha brani propri (p.keys resta vuoto): i brani si ricavano dalle regole ogni volta che servono.
// p.smart = { genres: [nomi], bpm: [da, a] (null = senza limite), rest: giorni senza suonarla (-1 = mai suonata), fresh: aggiunta negli ultimi giorni }
// Un brano ancora da analizzare entra solo quando si conoscono i suoi BPM, se la regola li usa.
const Smart = {
  DAY: 864e5,
  REST: [[0, 'Tutti'], [7, '7 giorni'], [30, '30 giorni'], [90, '90 giorni'], [-1, 'Mai suonati']],
  FRESH: [[0, 'Tutti'], [7, '7 giorni'], [30, '30 giorni'], [90, '90 giorni']],
  // elenco dei generi dei vecchi tag MP3, dove il genere è scritto come numero (fino a 79 lo standard, poi le aggiunte di Winamp)
  ID3: 'Blues,Classic Rock,Country,Dance,Disco,Funk,Grunge,Hip-Hop,Jazz,Metal,New Age,Oldies,Other,Pop,R&B,Rap,Reggae,Rock,Techno,Industrial,Alternative,Ska,Death Metal,Pranks,Soundtrack,Euro-Techno,Ambient,Trip-Hop,Vocal,Jazz+Funk,Fusion,Trance,Classical,Instrumental,Acid,House,Game,Sound Clip,Gospel,Noise,Alternative Rock,Bass,Soul,Punk,Space,Meditative,Instrumental Pop,Instrumental Rock,Ethnic,Gothic,Darkwave,Techno-Industrial,Electronic,Pop-Folk,Eurodance,Dream,Southern Rock,Comedy,Cult,Gangsta,Top 40,Christian Rap,Pop/Funk,Jungle,Native US,Cabaret,New Wave,Psychedelic,Rave,Showtunes,Trailer,Lo-Fi,Tribal,Acid Punk,Acid Jazz,Polka,Retro,Musical,Rock & Roll,Hard Rock,Folk,Folk-Rock,National Folk,Swing,Fast Fusion,Bebop,Latin,Revival,Celtic,Bluegrass,Avantgarde,Gothic Rock,Progressive Rock,Psychedelic Rock,Symphonic Rock,Slow Rock,Big Band,Chorus,Easy Listening,Acoustic,Humour,Speech,Chanson,Opera,Chamber Music,Sonata,Symphony,Booty Bass,Primus,Porn Groove,Satire,Slow Jam,Club,Tango,Samba,Folklore,Ballad,Power Ballad,Rhythmic Soul,Freestyle,Duet,Punk Rock,Drum Solo,A Cappella,Euro-House,Dancehall,Goa,Drum & Bass,Club-House,Hardcore,Terror,Indie,Britpop,,Polsk Punk,Beat,Christian Gangsta Rap,Heavy Metal,Black Metal,Crossover,Contemporary Christian,Christian Rock,Merengue,Salsa,Thrash Metal,Anime,J-Pop,Synthpop'.split(','),

  // ---------- genere scritto nei file ----------
  norm(s) { return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\p{L}\p{N}]+/gu, ''); },
  clean(raw) {
    const out = new Map();
    for (let x of String(raw || '').replace(/\((\d+)\)/g, (m, n) => (this.ID3[n] || '') + ';').split(/\s+\/\s+|[;,|\u0000]/)) { x = x.trim(); if (/^\d+$/.test(x)) x = this.ID3[x] || ''; const k = this.norm(x); if (k && k !== 'other' && k !== 'unknown' && !out.has(k)) out.set(k, x); }
    return [...out.values()].join('; ');
  },
  // chi non ha il genere nel file usa quello che si legge in libreria, stimato dal ritmo
  of(t) { const a = t.genre ? null : t.a; if (t._gRaw !== t.genre || t._gA !== a) { t._gRaw = t.genre; t._gA = a; const g = a && genreView(t); t._g = g ? [[this.norm(g.name), g.name]] : (t.genre || '').split('; ').filter(Boolean).map((x) => [this.norm(x), x]); } return t._g || []; },
  // genere arrivato da rekordbox, Engine DJ o VirtualDJ: vale solo se nel file non c'è
  outside(t, raw) { const g = this.clean(raw); if (!g || t.gx === g) return false; t.gx = g; if (!t.genre) t.genre = g; this.soon(); return true; },
  // i tag ID3 all'inizio del file li legge già readTags; qui FLAC, M4A e i tag in fondo a WAV e AIFF
  async read(f) {
    try {
      if (/\.flac$/i.test(f.name)) {
        const b = await Cover.flac(f, 4); if (!b) return '';
        const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), dec = new TextDecoder(), out = []; let o = 4 + dv.getUint32(0, true);
        for (let i = dv.getUint32(o, true), p = o + 4; i > 0; i--) { const n = dv.getUint32(p, true), s = dec.decode(b.subarray(p + 4, p + 4 + n)); if (/^genre=/i.test(s)) out.push(s.slice(6)); p += 4 + n; }
        return out.join('; ');
      }
      if (/\.(m4a|mp4|aac)$/i.test(f.name)) { const b = await Cover.mp4(f, '\xa9gen'); return b ? new TextDecoder().decode(b) : ''; }
      if (/\.(wav|aiff?)$/i.test(f.name)) return (await Cover.chunks(f, /\.wav$/i.test(f.name), async (p) => (await readTags(f.slice(p))).genre)) || '';
    } catch (e) { /* tag illeggibile: il brano resta senza genere */ }
    return '';
  },
  async tag(t, tags) {
    const g = this.clean(tags.genre || await this.read(t.file)); if (g) t.genre = g; else if (!t.genre && t.gx) t.genre = t.gx;
    this.soon();
  },

  // ---------- regole ----------
  // regole lette da un backup: si tiene solo ciò che ha la forma giusta
  valid(r) {
    r = r && typeof r === 'object' ? r : {}; const n = (x) => (Number.isFinite(x) ? x : null), b = Array.isArray(r.bpm) ? r.bpm : [], one = (L, x) => (L.some((o) => o[0] === x) ? x : 0);
    return { genres: (Array.isArray(r.genres) ? r.genres : []).filter((x) => typeof x === 'string'), bpm: [n(b[0]), n(b[1])], rest: one(this.REST, r.rest), fresh: one(this.FRESH, r.fresh) };
  },
  empty(r) { return !r.genres.length && r.bpm[0] == null && r.bpm[1] == null && !r.rest && !r.fresh; },
  // ultima volta che ogni brano è stato in onda, dallo storico dei set
  played() { const m = new Map(); for (const s of SetHistory.data) for (const i of s.items || []) if (!(m.get(i.key) > i.at)) m.set(i.key, i.at); return m; },
  test(r, skip) {
    const now = Date.now(), g = skip === 'genres' || !r.genres.length ? null : new Set(r.genres.map((x) => this.norm(x))), [lo, hi] = skip === 'bpm' ? [null, null] : r.bpm, last = r.rest ? this.played() : null;
    return (t) => {
      if (t.status === 'errore') return false;
      if (g && !this.of(t).some((x) => g.has(x[0]))) return false;
      if (lo != null || hi != null) { if (!t.a) return false; const b = Math.round(trackBpm(t)); if ((lo != null && b < lo) || (hi != null && b > hi)) return false; }
      if (last) { const at = last.get(t.key); if (at && (r.rest < 0 || now - at < r.rest * this.DAY)) return false; }
      return !(r.fresh && now - (t.added || 0) > r.fresh * this.DAY);
    };
  },
  // dal più nuovo in libreria al più vecchio
  match(r) { return Usb.pool().filter(this.test(r)).map((t, i) => [t, i]).sort((x, y) => (y[0].added || 0) - (x[0].added || 0) || x[1] - y[1]).map((x) => x[0]); },
  // la stessa playlist viene chiesta più volte nello stesso disegno: il conto si fa una volta sola
  keys(p) {
    if (!this._c) { this._c = new Map(); queueMicrotask(() => { this._c = null; }); }
    if (!this._c.has(p)) this._c.set(p, this.match(p.smart).map((t) => t.key)); return this._c.get(p);
  },
  // brani che potrebbero ancora entrare quando finisce la loro analisi
  waiting(r) { if (r.bpm[0] == null && r.bpm[1] == null) return 0; const ok = this.test(r, 'bpm'); return Usb.pool().filter((t) => !t.a && !t.lazy && ok(t)).length; },
  // nome corto che viene dalle regole: si usa quando il DJ non ne scrive uno. about() dice tutte le regole, per il suggerimento del tasto
  name(r) {
    const g = r.genres, bpm = r.bpm[0] != null || r.bpm[1] != null, w = g.length ? (g.length < 3 ? g.join(' e ') : `${g[0]} e altri ${g.length - 1}`) : '';
    const s = w ? w + (bpm ? ' ' + this.span(r) : '') : bpm ? this.span(r) + ' BPM' : r.rest < 0 ? 'mai suonati' : r.rest ? `fermi da ${r.rest} giorni` : r.fresh ? `nuovi, ultimi ${r.fresh} giorni` : '';
    return s && s[0].toUpperCase() + s.slice(1);
  },
  about(r) {
    const bpm = r.bpm[0] != null || r.bpm[1] != null;
    return [r.genres.join(', '), bpm && this.span(r) + ' BPM', r.rest < 0 ? 'mai suonati' : r.rest && `non suonati da ${r.rest} giorni`, r.fresh && `aggiunti negli ultimi ${r.fresh} giorni`].filter(Boolean).join(' · ');
  },
  span(r) { const [lo, hi] = r.bpm; return lo == null && hi == null ? 'Tutti' : lo == null ? 'fino a ' + hi : hi == null ? 'da ' + lo : lo === hi ? '' + lo : lo + '–' + hi; },

  // ---------- aggiornamento ----------
  // arrivano analisi, generi o ascolti nuovi: si guarda al massimo una volta al secondo e si ridisegna solo se cambia qualcosa
  soon() { if (this._t || !Playlists.list.some((p) => p.smart)) { if (this.win) this.win.later(); return; } this._t = setTimeout(() => { this._t = 0; this.refresh(); }, 1000); },
  refresh() {
    const L = Playlists.list.filter((p) => p.smart), was = this._sig || new Map(), now = new Map(), up = []; this._c = null;
    for (const p of L) { const k = this.keys(p).join('\n'); now.set(p.id, k); if (was.get(p.id) !== k) up.push(p); } this._sig = now;
    if (this.win) this.win.later();
    const v = Playlists.atView(lib.view), h = v && v.smart && $('#plBar .wait'); if (h) { const n = this.waiting(v.smart); h.textContent = Playlists.waitText(n); h.hidden = !n; }
    if (up.length) { Playlists.renderSide(); for (const p of up) if (was.has(p.id)) this.spin(p); }
    // la lista aperta non si muove mentre la si legge: con analisi in corso si aggiorna una volta sola, alla fine
    if (up.some((p) => v && (p === v || Playlists.within(p, v)))) this._late = true;
    if (!this._late || Analyzer.q.length + Analyzer.busy) return;
    this._late = false; updateLibHeader(); renderLibrary(true);
  },
  // l'asterisco nell'albero fa uno scatto quando la playlist cambia
  spin(p, big) {
    const s = $(`#plList [data-node="${p.id}"] .sm-ic .st`), row = s && s.closest('button'); if (!s || matchMedia('(prefers-reduced-motion:reduce)').matches) return;
    s.animate([{ transform: `rotate(${big ? -180 : -60}deg)` }, { transform: 'none' }], { duration: big ? 900 : 550, easing: 'cubic-bezier(.34,1.45,.5,1)' });
    if (big) row.animate([{ opacity: 0, transform: 'translateX(-14px)' }, { opacity: 1, transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.16,1,.3,1)' });
  },
  IC: '<svg class="sm-ic" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 6h9M3 12h6M3 18h9"/><path class="st" d="M17 7v10M12.67 9.5l8.66 5M12.67 14.5l8.66-5"/></svg>',

  // ---------- finestra ----------
  open(p) {
    if (this.win) return;
    const r = p ? { genres: p.smart.genres.slice(), bpm: p.smart.bpm.slice(), rest: p.smart.rest, fresh: p.smart.fresh } : { genres: [], bpm: [null, null], rest: 0, fresh: 0 };
    const back = document.activeElement, still = matchMedia('(prefers-reduced-motion:reduce)').matches, own = p && p.name !== this.name(p.smart) ? p.name : '';
    const ov = document.createElement('div'); ov.className = 'overlay sm-ov'; ov.id = 'smartWin';
    const seg = (k, l, list) => `<div class="sm-row"><span class="sm-k" id="sm-${k}">${l}</span><div class="seg am-seg" role="group" aria-labelledby="sm-${k}" data-k="${k}">${list.map(([v, t]) => `<button type="button" data-v="${v}">${t}</button>`).join('')}</div></div>`;
    ov.innerHTML = `<form class="sm" role="dialog" aria-modal="true" aria-label="${p ? 'Regole della playlist' : 'Nuova playlist intelligente'}">
      <header><svg class="sm-star" viewBox="0 0 100 100" fill="none" aria-hidden="true"><path d="M50 14V86M81.2 32L18.8 68M81.2 68L18.8 32" stroke="url(#smG)" stroke-width="19" stroke-linecap="round"/><defs><linearGradient id="smG" gradientUnits="userSpaceOnUse" x1="20" y1="20" x2="80" y2="80"><stop offset="0" stop-color="#3fa2ff"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs></svg><input class="sm-name" maxlength="60" value="${escapeHtml(own)}" aria-label="Nome della playlist" autocomplete="off" spellcheck="false"><button type="button" class="xclose" title="Chiudi" aria-label="Chiudi"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></header>
      <div class="sm-body">
        <section><div class="sm-h"><span class="sm-k">Genere</span></div><div class="sm-gen" role="group" aria-label="Genere"></div></section>
        <section class="sm-bpm"><div class="sm-h"><span class="sm-k">BPM</span><output class="sm-v"></output></div><div class="sm-hist" aria-hidden="true"></div><div class="sm-rng"><i></i><input type="range" aria-label="BPM minimi"><input type="range" aria-label="BPM massimi"></div></section>
        ${seg('rest', 'Non suonati da', this.REST)}${seg('fresh', 'Aggiunti negli ultimi', this.FRESH)}
      </div>
      <footer><div class="sm-cov" aria-hidden="true"></div><div class="sm-n"><b><span></span></b><small role="status"></small></div><button class="primary">${p ? 'Salva' : 'Crea playlist'}</button></footer></form>`;
    document.body.append(ov);
    const $o = (s) => ov.querySelector(s), nm = $o('.sm-name'), gen = $o('.sm-gen'), hist = $o('.sm-hist'), val = $o('.sm-v'), [a, b] = ov.querySelectorAll('.sm-rng input'), go = $o('.primary'), star = $o('.sm-star');
    const w = this.win = { ov, timer: 0, turn: 0, n: null, sig: '', lo: 0, hi: 0, covs: new Map(), all: false };

    // generi della libreria, dal più presente; quelli già scelti restano anche se ora non c'è nessun brano
    const genres = () => {
      const m = new Map(); for (const t of lib.tracks) for (const [k, l] of this.of(t)) { const e = m.get(k) || { k, n: 0, l: new Map() }; e.n++; e.l.set(l, (e.l.get(l) || 0) + 1); m.set(k, e); }
      const L = [...m.values()].map((e) => ({ k: e.k, n: e.n, l: [...e.l].sort((x, y) => y[1] - x[1])[0][0] })).sort((x, y) => y.n - x.n || AZ.compare(x.l, y.l));
      for (const g of r.genres) if (!m.has(this.norm(g))) L.push({ k: this.norm(g), n: 0, l: g }); return L;
    };
    const drawGen = () => {
      const L = genres(), on = new Set(r.genres.map((x) => this.norm(x))), MAX = 12, cut = !w.all && L.length > MAX + 2, S = cut ? L.filter((g, i) => i < MAX || on.has(g.k)) : L, sig = S.map((g) => g.k + g.n).join() + cut + lib.tracks.length;
      if (gen._s !== sig) {
        gen._s = sig;
        gen.innerHTML = S.length ? S.map((g) => `<button type="button" class="sm-g" data-g="${escapeHtml(g.k)}" data-l="${escapeHtml(g.l)}">${escapeHtml(g.l)}<small>${g.n}</small></button>`).join('') + (cut ? `<button type="button" class="sm-g more" data-more>Altri ${L.length - S.length}</button>` : '')
          : `<p class="hint">${lib.tracks.length ? (lib.tracks.some((t) => !t.a) ? 'I generi arrivano man mano che i brani vengono analizzati.' : 'Non riconosco il genere di questi brani. Usa i BPM.') : 'Aggiungi dei brani e qui trovi i loro generi.'}</p>`;
      }
      for (const x of gen.querySelectorAll('[data-g]')) { const y = on.has(x.dataset.g); x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); }
    };
    // BPM: una barretta per ogni valore, alta quanti brani hai lì tenendo conto delle altre regole
    const span = () => {
      const v = lib.tracks.filter((t) => t.a).map((t) => Math.round(trackBpm(t))).concat(r.bpm.filter((x) => x != null)); let lo = 80, hi = 160;
      if (v.length) { lo = v.reduce((x, y) => Math.min(x, y)) - 2; hi = v.reduce((x, y) => Math.max(x, y)) + 2; if (hi - lo < 40) { const m = Math.round((lo + hi) / 2); lo = m - 20; hi = m + 20; } }
      if (lo === w.lo && hi === w.hi) return; w.lo = lo; w.hi = hi;
      hist.innerHTML = '<i></i>'.repeat(hi - lo + 1); for (const x of [a, b]) { x.min = lo; x.max = hi; x.step = 1; }
      a.value = r.bpm[0] == null ? lo : r.bpm[0]; b.value = r.bpm[1] == null ? hi : r.bpm[1];
    };
    const drawBpm = () => {
      span(); const ok = this.test(r, 'bpm'), n = new Array(w.hi - w.lo + 1).fill(0); for (const t of lib.tracks) if (t.a && ok(t)) n[Math.round(trackBpm(t)) - w.lo]++;
      const top = Math.max(1, ...n), x = +a.value, y = +b.value, W = w.hi - w.lo;
      [...hist.children].forEach((e, i) => { const h = n[i] ? 0.12 + 0.88 * Math.sqrt(n[i] / top) : 0.03, s = `scaleY(${h.toFixed(3)})`; if (e._h !== s) { e._h = s; e.style.transform = s; } e.classList.toggle('in', i + w.lo >= x && i + w.lo <= y); });
      $o('.sm-rng i').style.transform = `translateX(${(x - w.lo) / W * 100}%) scaleX(${(y - x) / W})`;
      val.textContent = this.span(r); val.classList.toggle('on', r.bpm[0] != null || r.bpm[1] != null);
      a.setAttribute('aria-valuetext', r.bpm[0] == null ? 'senza limite' : x + ' BPM'); b.setAttribute('aria-valuetext', r.bpm[1] == null ? 'senza limite' : y + ' BPM');
      a.style.zIndex = x > (w.lo + w.hi) / 2 ? 3 : 1; // con i due cursori sovrapposti a destra resta afferrabile quello che può ancora muoversi
    };
    // copertine dei primi brani che entrano: chi resta scivola al suo posto, chi arriva sale, chi esce svanisce
    const covers = (L) => {
      const box = $o('.sm-cov'), top = L.slice(0, 5), seen = new Set(), ease = 'cubic-bezier(.34,1.45,.5,1)';
      top.forEach((t, i) => {
        seen.add(t.id); let e = w.covs.get(t.id), first = !e;
        if (first) { e = document.createElement('span'); e.innerHTML = covHtml(t); w.covs.set(t.id, e); box.append(e); if (t.cover === undefined) Cover.get(t).then((u) => { const c = e.firstChild; if (u) { c.classList.remove('none'); c.style.backgroundImage = `url('${u}')`; } }).catch(() => {}); }
        if (first && !still) e.firstChild.animate([{ opacity: 0, transform: 'translateY(14px) scale(.7)' }, { opacity: 1, transform: 'none' }], { duration: 380, delay: i * 30, easing: ease, fill: 'backwards' });
        e.style.zIndex = 9 - i; e.style.transform = `translateX(${i * 24}px)`;
      });
      for (const [id, e] of w.covs) if (!seen.has(id)) { w.covs.delete(id); if (still) e.remove(); else e.firstChild.animate([{ opacity: 1 }, { opacity: 0, transform: 'scale(.7)' }], { duration: 160, fill: 'forwards' }).onfinish = () => e.remove(); }
      box.style.width = top.length ? 40 + (top.length - 1) * 24 + 'px' : '0';
    };
    const paint = () => {
      drawGen(); drawBpm(); for (const s of ov.querySelectorAll('[data-k]')) for (const x of s.querySelectorAll('button')) { const y = +x.dataset.v === r[s.dataset.k]; x.classList.toggle('on', y); x.setAttribute('aria-pressed', y); }
      const none = this.empty(r), L = none ? [] : this.match(r), n = L.length, wait = none ? 0 : this.waiting(r), num = $o('.sm-n b'), sig = L.map((t) => t.id).join();
      nm.placeholder = this.name(r) || 'Nuova playlist'; covers(L); go.disabled = none; $o('.sm-n').classList.toggle('off', none);
      if (w.n !== n || none !== w.none) { const s = document.createElement('span'); s.textContent = none ? '' : n + (n === 1 ? ' brano' : ' brani'); s.className = w.n == null ? '' : n > w.n ? 'up' : 'dn'; num.replaceChildren(s); }
      $o('.sm-n small').textContent = none ? 'Scegli almeno una regola' : wait ? `${wait} in analisi, entrano appena pronti` : n ? 'Si aggiorna da sola' : 'Entrano da soli appena ne arrivano';
      if (w.n != null && w.sig !== sig) star.style.transform = `rotate(${w.turn += 60}deg)`;
      w.n = n; w.none = none; w.sig = sig;
    };
    // mentre la finestra è aperta finiscono analisi e letture dei tag: si ridisegna con calma
    w.later = () => { if (!w.timer) w.timer = setTimeout(() => { w.timer = 0; if (this.win === w) paint(); }, 400); };
    const close = (then) => { if (this.win !== w) return; this.win = null; clearTimeout(w.timer); ov.classList.add('bye'); setTimeout(() => ov.remove(), still ? 0 : 200); if (then !== true && back && back.isConnected) back.focus({ preventScroll: true }); };

    ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); });
    $o('.xclose').onclick = close;
    gen.onclick = (e) => {
      const x = e.target.closest('button'); if (!x) return;
      if (x.hasAttribute('data-more')) { w.all = true; drawGen(); return; }
      const k = x.dataset.g, i = r.genres.findIndex((g) => this.norm(g) === k); if (i >= 0) r.genres.splice(i, 1); else r.genres.push(x.dataset.l); paint();
    };
    ov.addEventListener('click', (e) => { const x = e.target.closest('[data-k] button'); if (x) { r[x.closest('[data-k]').dataset.k] = +x.dataset.v; paint(); } });
    // ai due estremi il limite non c'è: così entrano anche brani più lenti o più veloci aggiunti dopo
    const slide = (x) => { if (+a.value > +b.value) { if (x === a) a.value = b.value; else b.value = a.value; } r.bpm = [+a.value <= w.lo ? null : +a.value, +b.value >= w.hi ? null : +b.value]; paint(); };
    a.oninput = () => slide(a); b.oninput = () => slide(b);
    // anche il grafico si tocca e si trascina: si muove il cursore più vicino
    let grab = null; const at = (e) => { const q = hist.getBoundingClientRect(); return Math.round(w.lo + clamp((e.clientX - q.left) / q.width, 0, 1) * (w.hi - w.lo + 1) - 0.5); };
    hist.onpointerdown = (e) => { if (e.button) return; const v = at(e), d = Math.abs(v - a.value) - Math.abs(v - b.value); grab = d < 0 || (!d && v < +a.value) ? a : b; hist.setPointerCapture(e.pointerId); grab.value = v; slide(grab); };
    hist.onpointermove = (e) => { if (grab) { grab.value = at(e); slide(grab); } }; hist.onpointerup = hist.onpointercancel = () => { grab = null; };
    val.ondblclick = () => { r.bpm = [null, null]; a.value = w.lo; b.value = w.hi; paint(); };
    // i tasti non devono arrivare ai deck
    ov.addEventListener('keydown', (e) => {
      e.stopPropagation(); if (e.key === 'Escape') { e.preventDefault(); close(); }
      if (e.key !== 'Tab') return; const f = [...ov.querySelectorAll('button,input')].filter((x) => !x.disabled), i = f.indexOf(document.activeElement);
      if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
    });
    $o('form').onsubmit = (e) => { e.preventDefault(); if (this.empty(r)) return; close(true); this.save(p, r, nm.value.trim() || this.name(r)); };
    paint(); if (matchMedia('(hover:hover)').matches) nm.focus();
  },
  save(p, r, name) {
    const q = p || Playlists.create(name, [], '', Playlists.place()), neu = !p; q.smart = r; q.name = name; if (Playlists.active === q.id) Playlists.active = null;
    this._c = null; if (this._sig) this._sig.set(q.id, this.keys(q).join('\n'));
    Playlists.save(); Playlists.reveal(q); lib.view = null; setLibView('pl:' + q.id); Playlists.renderSide(); this.spin(q, neu);
    const row = $(`#plList [data-node="${q.id}"]`); if (row) { row.scrollIntoView({ block: 'nearest' }); row.focus({ preventScroll: true }); }
  },

};
