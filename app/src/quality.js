// ======================= Formato e qualità dei file =======================
// In fondo a ogni riga: "MP3 320", "Opus 160", "FLAC 980". Serve al DJ per vedere quali brani riscaricare, e all'Automix per suonare la copia migliore
// quando la stessa canzone c'è in più file. I kbps di un MP3 si leggono dal primo pezzo di musica: dal peso del file si sbaglierebbe, perché dentro c'è
// anche la copertina. Per gli altri formati valgono peso e durata.
const Quality = {
  NAME: { opus: 'Opus', aif: 'AIFF', mp4: 'M4A' },
  // un codec più nuovo suona come un MP3 con più kbps
  LIKE: { opus: 1.5, m4a: 1.3, mp4: 1.3, aac: 1.3, ogg: 1.25 },
  ext: (t) => (/\.([a-z0-9]{2,4})$/i.exec(t.name || '') || ['', ''])[1].toLowerCase(),
  fmt(t) { const e = this.ext(t); return this.NAME[e] || e.toUpperCase(); },
  kb(t) {
    if (t.kb) return t.kb; if (t.ekb && this.ext(t) === 'mp3') return t.ekb;
    const s = t.a ? t.a.duration || t.a.nBeats * 60 / t.a.bpm : 0; return s && t.file && t.file.size ? Math.round(t.file.size * 8 / s / 1000) : t.ekb || 0;
  },
  fake(t) { const s = FileCheck.data[t.key] && FileCheck.say(t); return s && s.kind === 'fake' ? s.like : 0; },
  // quanto suona bene, in kbps di un MP3. null = non si sa ancora
  score(t) { const f = this.fake(t); if (f) return f; if (FileCheck.lossless(t)) return 1000; const k = this.kb(t); return k ? Math.min(330, k * (this.LIKE[this.ext(t)] || 1)) : null; },
  low(t) { const s = this.score(t); return s != null && s <= 170; },
  html(t) {
    const f = this.fmt(t); if (!f) return '<td class="qc"></td>'; const k = this.kb(t), fk = this.fake(t), low = this.low(t);
    return `<td class="qc${low || fk ? ' low' : ''}" title="${f}${k ? ' a ' + k + ' kbps' : ''}${fk ? `, ma suona come un ${fk}: da riscaricare` : low ? ': qualità bassa, da riscaricare' : ''}">${f}${k ? ` <b>${k > 999 ? Math.round(k / 100) * 100 : k}</b>` : ''}</td>`;
  },

  // ---------- kbps veri di un MP3 ----------
  V1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320], V2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160], SR: [44100, 48000, 32000],
  frame(b, i) {
    if (b[i] !== 0xFF || (b[i + 1] & 0xE6) !== 0xE2) return null; const v = (b[i + 1] >> 3) & 3, s = (b[i + 2] >> 2) & 3, q = b[i + 2] >> 4; if (v === 1 || s === 3 || !q || q === 15) return null;
    const one = v === 3, br = (one ? this.V1 : this.V2)[q], sr = this.SR[s] / (one ? 1 : v === 2 ? 2 : 4); return { one, br, sr, mono: b[i + 3] >> 6 === 3, len: Math.floor((one ? 144000 : 72000) * br / sr) + ((b[i + 2] >> 1) & 1) };
  },
  async mp3(file) {
    const h = new Uint8Array(await file.slice(0, 10).arrayBuffer()), at = h[0] === 0x49 && h[1] === 0x44 && h[2] === 0x33 ? 10 + ((h[6] << 21) | (h[7] << 14) | (h[8] << 7) | h[9]) : 0;
    const b = new Uint8Array(await file.slice(at, at + 16384).arrayBuffer()), v = new DataView(b.buffer, b.byteOffset, b.byteLength), tag = (o) => String.fromCharCode(...b.subarray(o, o + 4));
    for (let i = 0; i + 200 < b.length; i++) {
      const f = this.frame(b, i); if (!f || (i + f.len + 4 < b.length && !this.frame(b, i + f.len))) continue;
      let o = i + 4 + (f.one ? (f.mono ? 17 : 32) : f.mono ? 9 : 17), n = 0, by = 0;
      if (/^(Xing|Info)$/.test(tag(o))) { const fl = v.getUint32(o + 4); o += 8; if (fl & 1) { n = v.getUint32(o); o += 4; } if (fl & 2) by = v.getUint32(o); } else if (tag(i + 36) === 'VBRI') { by = v.getUint32(i + 46); n = v.getUint32(i + 50); }
      if (!n) return f.br; const k = (by || file.size - at - i) * 8 / (n * (f.one ? 1152 : 576) / f.sr) / 1000, std = (f.one ? this.V1 : this.V2).find((x) => x && Math.abs(x / k - 1) < 0.02); return std || Math.round(k);
    }
    return 0;
  },
  q: [], run: 0,
  read(t) { if (this.ext(t) !== 'mp3' || t.kb || t.peer) return; this.q.push(t); while (this.run < 4 && this.q.length) this.next(); },
  async next() { this.run++; while (this.q.length) { const t = this.q.shift(), was = this.kb(t); try { t.kb = await this.mp3(t.file) || 0; } catch (e) { /* chiavetta staccata: resta la stima */ } if (this.kb(t) !== was) { this.fresh = true; renderRow(t); } }
    if (!--this.run && this.fresh) { this.fresh = false; this.ver++; } }, // kbps veri diversi dalla stima: finita la lettura le copie migliori si ricalcolano, una volta sola

  // ---------- la copia migliore ----------
  // stesso pezzo in più file: brano -> file migliore, solo se la differenza si sente e i due durano uguale (una versione più corta è un'altra cosa,
  // a meno che sia un'anteprima da 30 secondi). In un generatore: la prima volta su migliaia di brani si fa a pezzetti
  swap: new Map(), ver: 0,
  sig() { let n = 0; for (const t of lib.tracks) if (t.a) n++; return libSign() + '|' + this.ver + '|' + n + '|' + Usb.cur + Usb.fused + Usb.devs.length; },
  *build() {
    const s = this.sig(); if (this._s === s) return; const L = Usb.pool().filter((t) => t.a && t.status !== 'errore' && !Automix.broken.has(t.id)), g = Same.group([], 'copy'), G = new Map(); let i = 0;
    for (const t of L) { const f = g.find(t); if (f) { const r = G.get(f); if (r) r.push(t); else G.set(f, [f, t]); } else g.add(t); if (++i % 32 === 0) yield; }
    const m = new Map(); for (const l of G.values()) {
      const I = []; for (const t of l) { I.push({ t, sec: Same.of(t).sec, v: this.score(t) || 0 }); if (++i % 32 === 0) yield; }
      for (const a of I) {
        let best = null, bs = a.v + 24; const cut = a.sec < 45;
        for (const x of I) { if (++i % 2048 === 0) yield; if (x === a || !(Math.abs(x.sec - a.sec) <= 4 || (cut && x.sec > 90))) continue; const v = x.v + (cut && x.sec > 90 ? 1000 : 0); if (v >= bs) { best = x.t; bs = v + 0.01; } }
        if (best) m.set(a.t, best);
      }
    }
    this.swap = m; this._s = s;
  },
  ready() { if (lib.tracks.length > Genres.BIG) { if (this._s !== this.sig()) Genres.soon(); } else for (const _ of this.build()); }, // libreria grande: la cercano a pezzetti SetPath e Genres
  worse(t) { const b = this.swap.get(t); return !!b && b.status !== 'errore' && !Automix.broken.has(b.id); },
  // la lista con le copie migliori al posto di quelle peggiori. "stay" = brani da non toccare (quello in onda). Gli hot cue seguono, se la griglia è la stessa
  up(list, stay) {
    this.ready(); return list.map((t) => {
      if (stay === t || !this.worse(t)) return t; const b = this.swap.get(t); if (stay && Same.copy(stay, b)) return t;
      if (t.hot && t.hot.some((h) => h != null) && !(b.hot && b.hot.some((h) => h != null)) && Math.abs(gPosOfBeat(t.a, 0) - gPosOfBeat(b.a, 0)) < 0.02 && Math.abs(t.a.bpm - b.a.bpm) < 0.02) { b.hot = t.hot.slice(); saveTrackMeta(b); }
      return b;
    });
  },
  init() { FileCheck.load().then(() => { if (Object.keys(FileCheck.data).length) { this.ver++; renderLibrary(true); } }); }
};
