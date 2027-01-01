// ======================= Controlla i file =======================
// Due domande sulla libreria: il file suona davvero come c'è scritto? C'è lo stesso pezzo due volte?
// Un MP3 a 128 perde tutto sopra i 16 kHz con un taglio netto. Se poi viene riconvertito a 320 (o in WAV) il file diventa grande ma il taglio resta:
// basta guardare lo spettro. Conta solo un taglio netto: un brano scuro di suo cala piano e non viene segnalato.
// Si legge un pezzo del file (MP3 e WAV) e il risultato si ricorda, quindi la seconda volta è subito pronto. Non si tocca mai il file sul disco.
const FileCheck = {
  V: 1, data: {}, win: null, tab: 'fake',
  async load() { if (this._ld) return; this._ld = true; try { const d = await DB.get('meta', '__fileq'); if (d && d.v === this.V) this.data = d.q; } catch (e) { } },
  save() { DB.put('meta', '__fileq', { v: this.V, q: this.data }); },
  lossless: (t) => /\.(wav|flac|aiff?)$/i.test(t.name),
  kbps(t) { if (t.kb) return t.kb; const s = t.a ? t.a.duration || t.a.nBeats * 60 / t.a.bpm : 0; return s ? Math.round(t.file.size * 8 / s / 1000) : 0; },

  // ---------- leggere un pezzo ----------
  async piece(t) {
    const f = t.file, dec = (b) => new OfflineAudioContext(2, 1, 44100).decodeAudioData(b);
    if (/\.mp3$/i.test(t.name) && f.size > 1.2e6) try { return await dec(await f.slice(Math.floor(f.size * 0.4), Math.floor(f.size * 0.4) + 6e5).arrayBuffer()); } catch (e) { /* si prova con il file intero */ }
    if (/\.wav$/i.test(t.name) && f.size > 6e6) {
      const v = new DataView(await f.slice(0, 65536).arrayBuffer()); let p = 12, fmt = 0;
      while (p + 8 < v.byteLength) {
        const id = v.getUint32(p), n = v.getUint32(p + 4, true);
        if (id === 0x666d7420) fmt = p; // "fmt "
        if (id === 0x64617461 && fmt) { // "data"
          const al = v.getUint16(fmt + 20, true) || 4, len = Math.floor(4e6 / al) * al, at = p + 8 + Math.floor((f.size - p) * 0.4 / al) * al, fl = v.getUint32(fmt + 4, true) + 8, h = new DataView(new ArrayBuffer(20 + fl));
          h.setUint32(0, 0x52494646); h.setUint32(4, 12 + fl + len, true); h.setUint32(8, 0x57415645); new Uint8Array(h.buffer).set(new Uint8Array(v.buffer, fmt, fl), 12); h.setUint32(12 + fl, 0x64617461); h.setUint32(16 + fl, len, true);
          return dec(await new Blob([h, f.slice(at, at + len)]).arrayBuffer());
        }
        p += 8 + n + (n & 1);
      }
    }
    return dec(await playable(await f.arrayBuffer()));
  },
  // ---------- dove finisce lo spettro ----------
  fft(re, im) {
    const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let s = 2; s <= n; s <<= 1) { const h = s >> 1, w = -2 * Math.PI / s; for (let k = 0; k < h; k++) { const c = Math.cos(w * k), d = Math.sin(w * k); for (let i = k; i < n; i += s) { const j = i + h, x = re[j] * c - im[j] * d, y = re[j] * d + im[j] * c; re[j] = re[i] - x; im[j] = im[i] - y; re[i] += x; im[i] += y; } } }
  },
  // kHz del taglio netto, 0 = nessun taglio
  cutoff(buf) {
    const N = 4096, W = 40, L = buf.getChannelData(0), R = buf.getChannelData(1 % buf.numberOfChannels), P = new Float64Array(N / 2), re = new Float64Array(N), im = new Float64Array(N), hop = Math.floor((buf.length - N) / W); if (hop < 1) return 0;
    for (let w = 0; w < W; w++) { for (let i = 0; i < N; i++) { const h = 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N); re[i] = L[w * hop + i] * h; im[i] = R[w * hop + i] * h; } this.fft(re, im); for (let i = 1; i < N / 2; i++) P[i] += re[i] * re[i] + im[i] * im[i] + re[N - i] * re[N - i] + im[N - i] * im[N - i]; }
    const hz = buf.sampleRate / N, db = (a, b) => { let s = 0, n = 0; for (let i = Math.round(a / hz); i < Math.min(P.length, b / hz); i++) { s += P[i]; n++; } return 10 * Math.log10((n ? s / n : 0) + 1e-9); };
    let best = 0, at = 0; for (let f = 10000; f <= 20600; f += 100) { const d = db(f - 700, f - 100) - db(f + 250, f + 900); if (d > best) { best = d; at = f; } }
    return best >= 15 && db(at - 700, at - 100) > -15 ? at / 1000 : 0;
  },
  // cosa dire di un brano: null = va bene
  say(t) {
    const q = this.data[t.key]; if (!q) return null; const c = q.c, k = this.kbps(t), ll = this.lossless(t), like = !c || c >= 19.3 ? 0 : c >= 18.2 ? 192 : c >= 17.3 ? 160 : 128, form = t.name.split('.').pop().toUpperCase();
    if (like && (ll || k >= like * 1.5)) return { kind: 'fake', like, txt: `${ll ? form : form + ' ' + k} che suona come un ${like}`, c };
    if ((k && k <= 170 && !ll && /mp3/i.test(form)) || like === 128) return { kind: 'low', like: like || k, txt: `${form} ${k || ''}`.trim() + (like && like < k ? `, suona come un ${like}` : ''), c };
    return null;
  },
  score(t) { const s = this.say(t), k = this.kbps(t); return (s ? Math.min(s.like || k, 192) : this.lossless(t) ? 1000 : Quality.score(t) || 250) + (Usb.on && t.usb ? 0 : 0.5); },
  // gruppi di file con lo stesso pezzo, il migliore per primo
  doubles() {
    const g = Same.group([], 'copy'), m = new Map(); for (const t of this.pool()) { const f = g.find(t); if (f) { const r = m.get(f) || [f]; r.push(t); m.set(f, r); } else g.add(t); }
    return [...m.values()].map((l) => l.sort((a, b) => this.score(b) - this.score(a)));
  },
  pool() { return lib.tracks.filter((t) => t.a && !t.peer && !t.lazy && t.status !== 'errore'); },

  // ---------- controllo, un file alla volta e solo a finestra aperta ----------
  async run(w) {
    const L = this.pool().filter((t) => !this.data[t.key] || this.data[t.key].no); w.tot = L.length; w.n = 0; let sv = 0;
    for (const t of L) {
      if (this.win !== w) break;
      while (this.win === w && Automix.trans) await new Promise((r) => setTimeout(r, 400)); // durante uno switch il computer serve allo switch
      try { const b = await this.piece(t); await breathe(); this.data[t.key] = { c: this.cutoff(b) }; } catch (e) { if (e && e.name === 'EncodingError') this.data[t.key] = { c: 0, no: 1 }; } // chiavetta staccata a metà: non si segna, si riprova la prossima volta
      w.n++; if (++sv % 25 === 0) this.save(); if (this.win === w) this.paint(w); await breathe();
    }
    if (sv) { this.save(); Quality.ver++; } if (this.win === w) { w.done = true; this.paint(w); }
  },
  // tiene il migliore: nelle playlist prende il posto degli altri, che escono dalla libreria. I file sul disco restano
  keep(l) {
    const [best, ...rest] = l; let n = 0;
    for (const t of rest) {
      if (t.usb || decks.A.track === t || decks.B.track === t) continue;
      for (const p of Playlists.list) if (!p.dev && !p.smart && Playlists.has(p, t)) { const f = finder(); p.keys = Playlists.has(p, best) ? p.keys.filter((k) => f(k) !== t) : p.keys.map((k) => (f(k) === t ? best.key : k)); }
      if (!best.hot || !best.hot.some((h) => h != null)) if (t.hot && t.hot.some((h) => h != null) && Math.abs(gPosOfBeat(t.a, 0) - gPosOfBeat(best.a, 0)) < 0.02 && Math.abs(t.a.bpm - best.a.bpm) < 0.02) { best.hot = t.hot.slice(); saveTrackMeta(best); }
      removeTrack(t); n++;
    }
    if (n) { Playlists.save(); Playlists.renderSide(); } toast(n ? `Tenuto il migliore, ${n === 1 ? 'tolto un doppione' : `tolti ${n} doppioni`} dalla libreria` : 'Sono sulla chiavetta o su un deck: non li tocco');
  },

  // ---------- finestra ----------
  async open() {
    if (this.win) return; const back = document.activeElement, ov = document.createElement('div'); ov.className = 'overlay sm-ov'; ov.id = 'checkWin';
    ov.innerHTML = `<div class="sm fc" role="dialog" aria-modal="true" aria-label="Controlla i file">
      <header><h3 class="nw-t">Controlla i file</h3><button type="button" class="xclose" title="Chiudi" aria-label="Chiudi"><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3.5 3.5l5 5M8.5 3.5l-5 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg></button></header>
      <div class="fc-tabs"><div class="seg am-seg" role="group" aria-label="Cosa mostrare">${[['fake', 'Qualità finta'], ['low', 'Qualità bassa'], ['dup', 'Doppioni']].map(([k, l]) => `<button type="button" data-t="${k}">${l}<small></small></button>`).join('')}</div></div>
      <div class="sm-body fc-l"></div>
      <footer><div class="sm-n"><small role="status"></small></div><button class="primary" type="button">Crea playlist</button></footer></div>`;
    document.body.append(ov); const w = this.win = { ov, n: 0, tot: 0, done: false };
    const close = () => { if (this.win !== w) return; this.win = null; ov.classList.add('bye'); setTimeout(() => ov.remove(), 200); if (back && back.isConnected) back.focus({ preventScroll: true }); };
    ov.addEventListener('pointerdown', (e) => { if (e.target === ov) close(); }); ov.querySelector('.xclose').onclick = close;
    ov.addEventListener('keydown', (e) => { e.stopPropagation(); if (e.key === 'Escape') close(); if (e.key !== 'Tab') return; const f = [...ov.querySelectorAll('button')].filter((y) => !y.disabled && y.offsetParent), i = f.indexOf(document.activeElement); if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } });
    ov.addEventListener('click', (e) => {
      const t = e.target.closest('[data-t]'), k = e.target.closest('[data-keep]'), r = e.target.closest('[data-id]');
      if (t) { this.tab = t.dataset.t; this.paint(w); ov.querySelector('.fc-l').scrollTop = 0; } else if (k) {
        if (!k._sure) { k._sure = true; k.textContent = 'Confermi?'; setTimeout(() => { if (k.isConnected) { k._sure = false; k.textContent = 'Tieni il migliore'; } }, 3000); return; }
        this.keep(w.dup[+k.dataset.keep]); w.dup = null; this.paint(w);
      } else if (r) { const x = byId(r.dataset.id); if (x) selectTrack(x); close(); }
    });
    ov.querySelector('.primary').onclick = () => {
      const L = w.show || []; if (!L.length) return; close(); const p = Playlists.create(this.tab === 'fake' ? 'Da riscaricare' : 'Qualità bassa', L.map((t) => t.key)); setLibView('pl:' + p.id); toast(`Playlist "${p.name}" con ${L.length === 1 ? 'un brano' : L.length + ' brani'}`);
    };
    ov.querySelector('.xclose').focus({ preventScroll: true }); await this.load(); if (this.win !== w) return; this.paint(w); this.run(w);
  },
  paint(w) {
    const P = this.pool(), bad = { fake: [], low: [] }; for (const t of P) { const s = this.say(t); if (s) bad[s.kind].push([t, s]); }
    if (!w.dup || w.dn !== P.length) { w.dup = this.doubles(); w.dn = P.length; }
    const ov = w.ov, n = { fake: bad.fake.length, low: bad.low.length, dup: w.dup.length }, box = ov.querySelector('.fc-l');
    for (const b of ov.querySelectorAll('[data-t]')) { const on = b.dataset.t === this.tab, s = b.lastChild, v = n[b.dataset.t] || ''; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); if (s.textContent !== '' + v) s.textContent = v; }
    const row = (t, sub, end) => `<div class="fc-r" data-cov="${t.id}"><button type="button" data-id="${t.id}" title="Mostra il brano">${covHtml(t)}<span><b>${escapeHtml(t.title)}</b><small>${sub}</small></span></button>${end || ''}</div>`;
    const about = (t) => { const s = this.say(t), f = t.name.split('.').pop().toUpperCase(); return (s ? s.txt : f + (this.lossless(t) ? '' : ' ' + (this.kbps(t) || ''))) + (t.usb ? ' · chiavetta' : ''); };
    let h = '';
    if (this.tab === 'dup') h = w.dup.slice(0, 200).map((l, i) => `<div class="fc-g">${l.map((t, j) => row(t, (j ? '' : 'Il migliore · ') + escapeHtml(about(t)), j || !l.slice(1).some((x) => !x.usb) ? '' : `<button type="button" class="sm-g" data-keep="${i}">Tieni il migliore</button>`)).join('')}</div>`).join('');
    else h = bad[this.tab].sort((x, y) => x[1].like - y[1].like).slice(0, 300).map(([t, s]) => row(t, escapeHtml(s.txt) + (t.artist ? ' · ' + escapeHtml(t.artist) : ''), s.c ? `<em title="Sopra questa frequenza non c'è più niente">${s.c.toFixed(1).replace('.', ',')} kHz</em>` : '')).join('');
    if (!h) h = `<p class="hint">${!P.length ? 'Aggiungi dei brani e aspetta che siano analizzati.' : w.done || this.tab === 'dup' ? { fake: 'Nessun file gonfiato: suonano tutti come c\'è scritto.', low: 'Nessun file di qualità bassa.', dup: 'Nessun doppione.' }[this.tab] : 'Sto ascoltando i file…'}</p>`;
    if (w.h !== h && !box.querySelector('[data-keep]:focus')) { w.h = h; box.innerHTML = h; AutomixUI.covers(box); }
    w.show = this.tab === 'dup' ? [] : bad[this.tab].map((x) => x[0]); const go = ov.querySelector('.primary'); go.hidden = !w.show.length; go.disabled = !w.done;
    const late = lib.tracks.filter((t) => !t.a && !t.lazy && !t.peer && t.status !== 'errore').length;
    ov.querySelector('.sm-n small').textContent = !w.done ? `${w.n} di ${w.tot}` : late ? `${P.length} controllati, ${late} ancora da analizzare` : this.tab === 'dup' ? 'I file sul disco non si toccano' : `${P.length} brani controllati`;
  }
};
