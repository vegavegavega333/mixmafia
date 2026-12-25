// ======================= Registrazione del mix =======================
// Il suono dell'uscita master viene preso campione per campione da un AudioWorklet (nessun buco se l'interfaccia è
// impegnata) e scritto subito sul disco, un paio di secondi alla volta. Se l'app si chiude o il PC si spegne, al
// riavvio la registrazione c'è ancora. Formati: WAV 16 bit (piena qualità) oppure compatto (AAC, o Opus dove manca).
const Rec = {
  WORKLET: `registerProcessor('mm-rec', class extends AudioWorkletProcessor {
    constructor() { super(); this.N = Math.round(sampleRate / 2); this.b = new Int16Array(this.N * 2); this.i = 0; this.stop = false; this.t0 = true; this.port.onmessage = (e) => { if (e.data === 'cut') { this.flush(); this.port.postMessage('cut'); } else this.stop = true; }; }
    flush() { const x = this.b.slice(0, this.i * 2); this.i = 0; this.port.postMessage(x.buffer, [x.buffer]); }
    process(inp) {
      if (this.stop) { this.flush(); this.port.postMessage('fine'); return false; }
      if (this.t0) { this.t0 = false; this.port.postMessage({ t0: currentTime }); } // istante del primo campione
      const L = inp[0][0], R = inp[0][1] || L, n = L ? L.length : 128;
      for (let k = 0; k < n; k++) {
        const d = (Math.random() - Math.random()) / 32768, l = (L ? L[k] : 0) + d, r = (R ? R[k] : 0) + d;
        this.b[this.i * 2] = l > 0.99997 ? 32767 : l < -1 ? -32768 : Math.round(l * 32767); this.b[this.i * 2 + 1] = r > 0.99997 ? 32767 : r < -1 ? -32768 : Math.round(r * 32767);
        if (++this.i === this.N) this.flush();
      }
      return true;
    }
  });`,
  MAX: 3.9e9,               // un WAV non può superare 4 GB: oltre (circa 6 ore) si continua in un secondo file
  cur: null, busy: false, armed: 0, ui: null, line: [], _wk: null, _db: null,
  // ---------- archivio su disco, separato da quello della libreria ----------
  db() {
    return this._db || (this._db = new Promise((res) => {
      try {
        const r = indexedDB.open('mixmafia-rec', 1);
        r.onupgradeneeded = () => { r.result.createObjectStore('info'); r.result.createObjectStore('dati'); };
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
  },
  async tx(stores, mode, fn) {
    const d = await this.db(); if (!d) throw new Error('archivio non disponibile');
    return new Promise((ok, ko) => { const t = d.transaction(stores, mode, mode === 'readwrite' ? { durability: 'strict' } : undefined), out = fn(t); t.oncomplete = () => ok(out && out.result); t.onabort = t.onerror = () => ko(t.error || new Error('scrittura non riuscita')); });
  },
  info(id) { return this.tx('info', 'readonly', (t) => t.objectStore('info').get(id)); },
  range(id) { return IDBKeyRange.bound([id, 0], [id, Infinity]); },
  del(id) { return this.tx(['info', 'dati'], 'readwrite', (t) => { t.objectStore('info').delete(id); t.objectStore('dati').delete(this.range(id)); }).catch(() => { }); },
  // ---------- formato ----------
  small() { return !!(window.MediaRecorder && Settings.s && Settings.s.rec === 'small'); },
  mime() { return ['audio/mp4;codecs=mp4a.40.2', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find((m) => MediaRecorder.isTypeSupported(m)) || ''; },
  header(bytes, sr) {
    const v = new DataView(new ArrayBuffer(44)), s = (o, x) => { for (let i = 0; i < 4; i++) v.setUint8(o + i, x.charCodeAt(i)); };
    s(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); s(8, 'WAVE'); s(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
    v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); s(36, 'data'); v.setUint32(40, bytes, true); return v.buffer;
  },
  fname(m) { const d = new Date(m.start), p = (n) => String(n).padStart(2, '0'); return `mix-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${m.part > 1 ? '-parte' + m.part : ''}.${m.ext}`; },
  secs(m) { return m.wav ? m.bytes / 4 / m.sr : (m.at - m.start) / 1000; },
  // ---------- registrare ----------
  get on() { return !!this.cur; },
  async toggle() {
    if (this.busy) return;
    if (!this.cur) return this.start(1);
    // fermare è in due tocchi: un clic per sbaglio non deve chiudere la registrazione della serata
    if (!this.armed || performance.now() - this.armed > 3000) { this.armed = performance.now(); this.paint(); return; }
    return this.stop();
  },
  // carica l'ascoltatore una volta sola (lo usa anche Replay)
  worklet() {
    if (!this._wk) { this._wk = (async () => { try { await ctx.audioWorklet.addModule(URL.createObjectURL(new Blob([this.WORKLET], { type: 'text/javascript' }))); } catch (e) { await ctx.audioWorklet.addModule('data:text/javascript,' + encodeURIComponent(this.WORKLET)); } })(); this._wk.catch(() => { this._wk = null; }); }
    return this._wk;
  },
  // back: la registrazione comincia dagli ultimi minuti già in memoria (Replay)
  async start(part, back) {
    if (!requirePro('record')) return;
    audio(); resumeAudio(); this.busy = true;
    const small = this.small(), m = { id: Date.now(), start: Date.now(), at: Date.now(), part: part || 1, n: 0, bytes: 0, sr: ctx.sampleRate, wav: !small, ext: 'wav', type: 'audio/wav', saved: false };
    const R = { m, buf: [], held: 0, ram: null, chain: Promise.resolve() };
    try {
      if (small) {
        const mt = this.mime(), dest = ctx.createMediaStreamDestination(); outBus.connect(dest);
        const mr = new MediaRecorder(dest.stream, { ...(mt ? { mimeType: mt } : {}), audioBitsPerSecond: 256000 });
        m.type = (mr.mimeType || mt || 'audio/webm').split(';')[0]; m.ext = m.type.includes('mp4') ? 'm4a' : m.type.includes('ogg') ? 'ogg' : 'webm';
        mr.ondataavailable = (e) => e.data.size && this.push(R, e.data, e.data.size);
        R.end = () => new Promise((ok) => { mr.onstop = ok; mr.stop(); }).then(() => outBus.disconnect(dest)); mr.start(1000);
      } else {
        const f = back ? await Replay.feed((d, n) => this.push(R, d, n)) : null;
        if (f) { m.start = Math.round(Date.now() - f.secs * 1000); R.end = f.end; } else {
        await this.worklet();
        const n = new AudioWorkletNode(ctx, 'mm-rec', { numberOfInputs: 1, numberOfOutputs: 0, channelCount: 2, channelCountMode: 'explicit' });
        let fin; const done = new Promise((ok) => { fin = ok; });
        n.port.onmessage = (e) => { if (e.data === 'fine') { fin(); return; } if (e.data.byteLength) this.push(R, e.data, e.data.byteLength); };
        // se il motore audio è fermo il worklet non risponde: dopo 1,5 s si chiude con quello che c'è
        R.end = () => { n.port.postMessage(0); return Promise.race([done, new Promise((ok) => setTimeout(ok, 1500))]).then(() => { outBus.disconnect(n); n.port.onmessage = null; }); };
        outBus.connect(n);
        }
      }
    } catch (e) { console.error(e); this._wk = null; this.busy = false; toast('Registrazione non disponibile in questo browser'); return; }
    this.cur = R; this.busy = false; SetHistory.recStart(m.start);
    this.ui = setInterval(() => this.paint(), 500); this.paint(); this.space(m);
  },
  // avvisa prima, non a metà serata
  async space(m) {
    try { const e = await navigator.storage.estimate(), min = (e.quota - e.usage) / (m.wav ? m.sr * 4 : 32000) / 60; if (min < 180) toast(`Spazio sul disco per circa ${Math.floor(min)} minuti di registrazione`, 6000); } catch (e) { }
  },
  push(R, data, size) {
    R.buf.push(data); R.held += size; R.m.bytes += size; R.m.at = Date.now();
    if (R.held >= (R.m.wav ? R.m.sr * 8 : 60000)) this.write(R);
    if (R.m.wav && R.m.bytes > this.MAX && this.cur === R && !this.busy) this.stop(R.m.part + 1);
  },
  write(R) {
    if (!R.buf.length) return R.chain;
    const b = new Blob(R.buf), n = R.m.n++, info = { ...R.m, n: n + 1 }; R.buf = []; R.held = 0;
    if (R.ram) { R.ram.push(b); return R.chain; }
    return R.chain = R.chain.then(() => {
      if (R.ram) { R.ram.push(b); return; }
      return this.tx(['info', 'dati'], 'readwrite', (t) => { t.objectStore('dati').put(b, [info.id, n]); t.objectStore('info').put(info, info.id); });
    }).catch((e) => {
      // disco pieno o archivio bloccato: si va avanti in memoria, senza perdere il pezzo appena arrivato
      console.warn('Registrazione in memoria:', e); R.ram = [b]; R.from = n; toast('Il disco non accetta altri dati: ferma e salva la registrazione appena puoi', 8000);
    });
  },
  // next: numero della parte dopo. Riparte subito, prima di consegnare il file: aspettando il salvataggio si perdeva musica
  async stop(next) {
    const R = this.cur; if (!R || this.busy) return; this.busy = true; this.armed = 0;
    clearInterval(this.ui);
    try { await R.end(); } catch (e) { console.warn('Registrazione, chiusura:', e); } // si salva comunque quello che c'è
    this.write(R); await R.chain;
    this.cur = null; const name = this.fname(R.m); SetHistory.recStop(name); this.paint(); const filed = Motion.recOut(R, this.secs(R.m));
    this.busy = false; if (next) await this.start(next); else this.busy = true;
    let ok = false; try { ok = await this.save(R.m, R.ram, R.from); } finally { if (!next) this.busy = false; filed(ok); }
  },
  async file(m, ram, from) {
    let parts = [];
    const lim = ram ? from : Infinity;
    if (lim > 0) { try { parts = (await this.tx('dati', 'readonly', (t) => t.objectStore('dati').getAll(IDBKeyRange.bound([m.id, 0], [m.id, lim], false, true)))) || []; } catch (e) { if (!ram) throw e; console.warn('Registrazione, lettura:', e); m.torn = true; } }
    if (ram) parts = parts.concat(ram);
    const bytes = parts.reduce((a, b) => a + b.size, 0);
    return new Blob(m.wav ? [this.header(bytes, m.sr), ...parts] : parts, { type: m.type });
  },
  async save(m, ram, from) {
    let f; try { f = await this.file(m, ram, from); } catch (e) {
      // lettura non riuscita: sul disco c'è ancora, non si cancella niente
      console.warn('Registrazione, lettura:', e); toast('Non riesco a leggere la registrazione, ma è ancora sul disco. Riprova tra poco.', 8000); this.offer(m); return false;
    }
    if (f.size <= 44) { toast('La registrazione è vuota'); this.del(m.id); return false; }
    const ok = await saveFile(this.fname(m), f, 'Mix salvato');
    // la copia su disco si toglie al prossimo avvio: finché il file si sta scaricando serve ancora
    if (ok && m.torn) toast('Ho salvato solo l\'ultima parte: il resto è ancora sul disco e te lo ripropongo alla prossima apertura', 8000);
    else if (ok) await this.tx('info', 'readwrite', (t) => t.objectStore('info').put({ ...m, saved: true }, m.id)).catch(() => { });
    if (!ok) this.offer(m, ram, from);
    return ok;
  },
  // ---------- registrazioni rimaste a metà ----------
  async recover() {
    let all = []; try { all = (await this.tx('info', 'readonly', (t) => t.objectStore('info').getAll())) || []; } catch (e) { return; }
    for (const m of all.sort((a, b) => a.start - b.start)) {
      if (Date.now() - m.at < 15000 && !m.saved) { setTimeout(() => this.recoverOne(m), 16000); continue; } // potrebbe essere un'altra finestra che sta registrando
      if (m.saved) this.del(m.id); else this.offer(m);
    }
  },
  async recoverOne(m) { const x = await this.info(m.id).catch(() => null); if (x && !x.saved && x.at === m.at) this.offer(x); },
  offer(m, ram, from) {
    if ($('.rec-back')) { this.line.push([m, ram, from]); return; } // una alla volta, le altre in fila: quelle rimaste in memoria al prossimo avvio non ci sarebbero più
    const el = document.createElement('div'); el.className = 'bb-ask rec-back';
    const d = new Date(m.start), when = d.toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) + ', ' + d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
    el.innerHTML = `<div class="bb-askt"><b>Registrazione recuperata</b><span>${when} · ${SetHistory.ts(this.secs(m))}</span></div><button data-a="no">Elimina</button><button class="primary" data-a="ok">Salva</button>`;
    const shut = () => { el.classList.remove('in'); setTimeout(() => { el.remove(); const x = this.line.shift(); if (x) this.offer(...x); }, 300); };
    el.onclick = async (e) => {
      const b = e.target.closest('[data-a]'); if (!b) return;
      if (b.dataset.a === 'ok') { shut(); setTimeout(() => this.save(m, ram, from), 320); return; }
      if (!b._sure) { b._sure = true; b.textContent = 'Elimina davvero'; return; }
      shut(); this.del(m.id);
    };
    document.body.appendChild(el); requestAnimationFrame(() => el.classList.add('in'));
  },
  // ---------- tasto ----------
  paint() {
    const b = $('#rec'); if (!b) return; const l = b.querySelector('.lbl'), arm = this.cur && performance.now() - this.armed < 3000 && this.armed > 0;
    if (this.cur) Motion.env(this.cur);
    const st = arm ? 'arm' : this.cur ? 'on' : 'off', t = !this.cur ? 'Rec' : arm ? 'Fermo?' : SetHistory.ts((Date.now() - this.cur.m.start) / 1000);
    const put = () => { b.classList.toggle('on', !!this.cur); b.classList.toggle('arm', !!arm); if (l.textContent !== t) l.textContent = t; };
    if (st !== (this._st || 'off')) { this._st = st; Motion.rec(b, st, put); } else put();
    b.title = !this.cur ? 'Registra il mix' : arm ? 'Tocca ancora per fermare e salvare' : 'Sto registrando. Due tocchi per fermare e salvare';
  },
  init() { this.recover(); addEventListener('pagehide', () => { if (this.cur) this.write(this.cur); }); }
};
