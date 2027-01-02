// copia intatta della pagina (per 'Scarica MixMafia' quando il MIDI è bloccato nel link)
window.__MM_SRC = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const A = window.DJAnalysis;
// Piani: Free (2 deck, libreria, analisi) e Pro (automix, abbinamenti, registrazione…).
// Nel prototipo tutte le funzioni Pro sono sbloccate; qui si aggancerà la licenza (account + Stripe).
const PLAN = { tier: 'pro-preview', PRO_FEATURES: ['automix', 'mashup', 'record'], has(f) { return this.tier !== 'free' || !this.PRO_FEATURES.includes(f); } };
function requirePro(f) { if (PLAN.has(f)) return true; toast('Funzione disponibile nel piano Pro'); return false; }
/*__LICENSE__*/
const AUDIO_EXT = /\.(mp3|wav|flac|aiff?|m4a|aac|ogg|opus)$/i;
const HOT_COLORS = ['#ff4d6d', '#3ddc97', '#4dabff', '#ffcc4d'];
const CAMELOT_COLORS = ['#56f0c8', '#7cf29a', '#b5f26c', '#f2e45c', '#f6b85a', '#f78f6a', '#f77b9b', '#e07ce8', '#b58cf7', '#8ea4fb', '#6cc4f7', '#55e3e8'];

function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.classList.add('show'); clearTimeout(t._h); t._h = setTimeout(() => t.classList.remove('show'), ms); }
function fmtTime(s) { if (!isFinite(s) || s < 0) s = 0; const m = Math.floor(s / 60), r = s - m * 60; return m + ':' + (r < 10 ? '0' : '') + r.toFixed(1); }
function fmtDur(s) { if (!isFinite(s)) return '--'; const m = Math.floor(s / 60), r = Math.floor(s % 60); return m + ':' + (r < 10 ? '0' : '') + r; }
function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
function escapeHtml(s) { return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c])); }

// ======================= Teoria armonica =======================
function camShift(num, semis) { return (((num - 1 + 7 * semis) % 12) + 12) % 12 + 1; }
function camColor(num) { return CAMELOT_COLORS[(num - 1) % 12]; }
function keyChip(num, letter) { return `<span class="keychip" style="background:${camColor(num)};--k:${camColor(num)}">${num}${letter}</span>`; }
function keyRelation(n1, l1, n2, l2) {
  const d = ((n2 - n1) % 12 + 12) % 12, dd = Math.min(d, 12 - d);
  if (dd === 0 && l1 === l2) return { s: 1, label: 'stessa tonalità' };
  if (dd === 0) return { s: 0.85, label: 'relativa ' + (l2 === 'A' ? 'minore' : 'maggiore') };
  if (dd === 1 && l1 === l2) return { s: 0.8, label: (d === 1 ? '+1' : '−1') + ' sulla ruota' };
  if (dd === 2 && l1 === l2) return { s: 0.45, label: 'energy boost ' + (d === 2 ? '+2' : '−2') };
  if (dd === 1) return { s: 0.4, label: 'diagonale' };
  return { s: 0, label: 'non compatibile' };
}
// rapporto di tempo migliore considerando metà/doppio
function bestTempoRatio(bpmTarget, bpm) {
  let best = { r: 1, mult: 1, diff: 9, ld: 99 };
  for (const mult of [1, 2, 0.5]) { const r = bpmTarget / (bpm * mult); const d = Math.abs(r - 1), ld = Math.abs(Math.log(r)) + (mult === 1 ? 0 : 0.01); if (ld < best.ld) best = { r, mult, diff: d, ld }; }
  return best;
}
// compatibilità di B rispetto ad A, portando B al tempo di A (la tonalità si sposta, se il lucchetto del deck non la tiene ferma)
function compat(a, b, locked) {
  const t = bestTempoRatio(a.bpm, b.bpm);
  const semis = locked ? 0 : 12 * Math.log2(t.r), sh = Math.abs(semis) >= 0.5 ? Math.round(semis) : 0;
  const bNum = camShift(b.key.camelotNum, sh);
  const kr = keyRelation(a.key.camelotNum, a.key.camelotLetter, bNum, b.key.camelotLetter);
  const bpmS = Math.max(0, 1 - t.diff / 0.08);
  const eS = 1 - Math.abs((a.energy || 5) - (b.energy || 5)) / 9;
  return { score: 0.55 * kr.s + 0.35 * bpmS + 0.10 * eS, key: kr, bpmDiff: t.diff, ratio: t.r, mult: t.mult, shift: sh, effNum: bNum };
}

// ======================= IndexedDB cache =======================
const DB = (() => {
  let dbp = null, closed = false;
  function open() {
    if (dbp) return dbp;
    dbp = new Promise((res) => {
      try {
        const r = indexedDB.open('deckmind', 3) /* nome DB invariato per non perdere le analisi salvate */;
        r.onupgradeneeded = () => { const d = r.result; if (!d.objectStoreNames.contains('ana')) d.createObjectStore('ana'); if (!d.objectStoreNames.contains('meta')) d.createObjectStore('meta'); if (!d.objectStoreNames.contains('files')) d.createObjectStore('files'); };
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      } catch (e) { res(null); }
    });
    return dbp;
  }
  // una scrittura è fatta solo quando si chiude tutta: a disco pieno la richiesta riesce ma poi il browser annulla
  async function op(store, mode, fn) { if (closed && store === 'meta' && mode !== 'readonly') return null; const d = await open(); if (!d) return null; return new Promise((res) => { try { const tx = d.transaction(store, mode); const q = fn(tx.objectStore(store)); if (mode === 'readonly') q.onsuccess = () => res(q.result); else tx.oncomplete = () => res(q.result); tx.onabort = tx.onerror = q.onerror = () => res(null); } catch (e) { res(null); } }); }
  return { get: (s, k) => op(s, 'readonly', st => st.get(k)), put: (s, k, v) => op(s, 'readwrite', st => st.put(v, k)), del: (s, k) => op(s, 'readwrite', st => st.delete(k)), all: (s) => op(s, 'readonly', st => st.getAll()), keys: (s) => op(s, 'readonly', st => st.getAllKeys()),
    // tanti dati insieme, per il backup: letture in una volta, scritture tutte o nessuna. shut = poi "meta" non si tocca più fino alla riapertura
    async getMany(s, keys) { const d = await open(); if (!d) return null; return new Promise((res) => { const tx = d.transaction(s, 'readonly'), st = tx.objectStore(s), q = keys.map(k => st.get(k)); tx.oncomplete = () => res(q.map(x => x.result)); tx.onabort = tx.onerror = () => res(null); }); },
    async write(s, rows, dels = [], shut = false) { const d = await open(); if (!d) return false; return new Promise((res) => { const tx = d.transaction(s, 'readwrite'), st = tx.objectStore(s); tx.oncomplete = () => res(true); tx.onabort = tx.onerror = () => { if (shut) closed = false; res(false); }; if (shut) closed = true; try { for (const [k, v] of rows) st.put(v, k); for (const k of dels) st.delete(k); } catch (e) { tx.abort(); } }); } };
})();

// ======================= Tag dei file =======================
// ID3v2.2, 2.3 e 2.4. Una copertina grande può stare prima del titolo: in quel caso si legge tutto il tag e non solo l'inizio
const TAG_IDS = { TIT2: 'title', TPE1: 'artist', TKEY: 'key', TBPM: 'bpm', TCON: 'genre', TT2: 'title', TP1: 'artist', TKE: 'key', TBP: 'bpm', TCO: 'genre' };
async function readTags(file) {
  const out = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return await otherTags(file, head);
    const ver = head[3], old = ver === 2, hl = old ? 6 : 10, idl = old ? 3 : 4, okId = old ? /^[A-Z0-9]{3}$/ : /^[A-Z0-9]{4}$/;
    const u28 = (b, o) => (b[o] << 21) | (b[o + 1] << 14) | (b[o + 2] << 7) | b[o + 3], u32 = (b, o) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
    const size = u28(head, 6), plain = (b) => { const o = new Uint8Array(b.length); let n = 0; for (let i = 0; i < b.length; i++) { o[n++] = b[i]; if (b[i] === 0xFF && b[i + 1] === 0) i++; } return o.subarray(0, n); };
    const read = async (max) => { const b = new Uint8Array(await file.slice(10, 10 + Math.min(size, max)).arrayBuffer()); return (head[5] & 0x80) && ver < 4 ? plain(b) : b; };
    let buf = await read(512 * 1024), part = size > 512 * 1024, p = 0;
    const dec = (enc, bytes) => {
      try {
        if (enc === 0) return new TextDecoder('latin1').decode(bytes);
        if (enc === 1) return new TextDecoder(bytes[0] === 0xFE && bytes[1] === 0xFF ? 'utf-16be' : 'utf-16').decode(bytes);
        if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
        return new TextDecoder('utf-8').decode(bytes);
      } catch (e) { return ''; }
    };
    const idAt = (o) => String.fromCharCode(...buf.subarray(o, o + idl)), good = (o) => o === buf.length || (o < buf.length && (!buf[o] || okId.test(idAt(o))));
    if (!old && (head[5] & 0x40)) p = ver === 4 ? u28(buf, 0) : u32(buf, 0) + 4;
    while (p + hl < buf.length || part) {
      const id = p + hl < buf.length ? idAt(p) : ''; if (id && !okId.test(id)) break;
      let fs = !id ? Infinity : old ? (buf[p + 3] << 16) | (buf[p + 4] << 8) | buf[p + 5] : ver === 4 ? u28(buf, p + 4) : u32(buf, p + 4);
      if (fs <= 0) break;
      if (part && p + hl + fs >= buf.length) { buf = await read(16e6); part = false; continue; }
      // alcuni programmi scrivono la 2.4 con le misure della 2.3: vale quella che porta a un altro pezzo
      if (ver === 4 && fs > 127 && !good(p + 10 + fs) && good(p + 10 + u32(buf, p + 4))) fs = u32(buf, p + 4);
      if (p + hl + fs > buf.length) break;
      if (TAG_IDS[id]) {
        let body = buf.subarray(p + hl, p + hl + fs);
        if (ver === 4) { if (buf[p + 9] & 1) body = body.subarray(4); if (buf[p + 9] & 2) body = plain(body); }
        const txt = dec(body[0], body.subarray(1)).replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
        out[TAG_IDS[id]] = txt;
      }
      p += hl + fs;
    }
  } catch (e) { /* tag illeggibile: si usa il nome del file */ }
  return out;
}
// I tag si leggono in fila, pochi per volta: con migliaia di brani le letture si accalcavano tutte insieme sulla chiavetta e il brano da
// mettere sul deck restava in fondo. Mentre un deck carica la fila aspetta; il brano sul deck passa davanti
const Tags = {
  q: [], busy: 0,
  read(t) { return new Promise((ok) => { this.q.push({ t, ok }); this.pump(); }); },
  first(t) { const i = this.q.findIndex((x) => x.t === t); if (i > 0) this.q.unshift(...this.q.splice(i, 1)); },
  pump() {
    if (!this.q.length) return;
    const load = decks.A && (decks.A.loading || decks.B.loading), max = load ? 1 : Analyzer.live() ? 2 : 8;
    while (this.busy < max && this.q.length) { const { t, ok } = this.q.shift(); this.busy++; readTags(t.file).then(ok).finally(() => { this.busy--; this.pump(); }); }
  }
};
// titolo, artista e genere di FLAC, M4A, WAV e AIFF. WAV e AIFF: prima l'ID3 (di solito in fondo al file), altrimenti le scritte proprie del formato
const TAG_ELSE = { TITLE: 'title', ARTIST: 'artist', GENRE: 'genre', INAM: 'title', IART: 'artist', IGNR: 'genre', NAME: 'title', AUTH: 'artist' };
async function otherTags(f, head) {
  const out = {}, id = Cover.str(head, 0, 4), text = (b) => { let s; try { s = new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { s = new TextDecoder('windows-1252').decode(b); } return s.replace(/\0[^]*$/, '').trim(); };
  const put = (k, v, sep) => { const n = TAG_ELSE[k]; if (n && v) out[n] = sep && out[n] ? out[n] + sep + v : out[n] || v; };
  if (id === 'fLaC') {
    const b = await Cover.flac(f, 4); if (!b) return out;
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength); let o = 4 + dv.getUint32(0, true);
    for (let i = dv.getUint32(o, true), p = o + 4; i > 0 && p + 4 <= b.length; i--) { const n = dv.getUint32(p, true), s = text(b.subarray(p + 4, p + 4 + n)), e = s.indexOf('='), k = s.slice(0, e).toUpperCase(); put(k, s.slice(e + 1).trim(), k === 'ARTIST' ? ', ' : k === 'GENRE' ? '; ' : ''); p += 4 + n; }
  } else if (Cover.str(head, 4, 4) === 'ftyp') {
    for (const [k, n] of [['\xa9nam', 'TITLE'], ['\xa9ART', 'ARTIST'], ['\xa9gen', 'GENRE']]) { const b = await Cover.mp4(f, k); if (b) put(n, text(b)); }
  } else if (id === 'RIFF' || id === 'FORM') {
    const le = id === 'RIFF', own = async (k, p, n) => {
      if (!le) { if (TAG_ELSE[k] && n < 4096) put(k, text(await Cover.bytes(f, p, p + n))); return; }
      if (k !== 'LIST' || n > 65536) return;
      const b = await Cover.bytes(f, p, p + n); if (Cover.str(b, 0, 4) !== 'INFO') return;
      for (let q = 4; q + 8 <= b.length;) { const m = (b[q + 4] | (b[q + 5] << 8) | (b[q + 6] << 16) | (b[q + 7] << 24)) >>> 0; put(Cover.str(b, q, 4), text(b.subarray(q + 8, q + 8 + m))); q += 8 + m + (m & 1); }
    };
    const t = await Cover.chunks(f, le, (p) => readTags(f.slice(p)), own); return { ...out, ...t };
  }
  return out;
}

// ======================= Audio =======================
let ctx = null, master = null, limiter = null, outBus = null;
function audio() {
  if (ctx) return ctx;
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: Phone.on ? 'balanced' : 'interactive' });
  limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
  master = ctx.createGain(); master.gain.value = Math.pow(+$('#master').value, 2) * 1.1;
  // il compressore del browser aggiunge da solo +1,1 dB di compenso: coi due deck al massimo l'uscita superava lo zero e
  // gracchiava. Qui si toglie quel compenso e resta un filo di margine.
  outBus = ctx.createGain(); outBus.gain.value = 0.87;
  master.connect(limiter); limiter.connect(outBus); outBus.connect(ctx.destination);
  ctx.addEventListener('statechange', () => again(0));
  return ctx;
}
// Il sistema può fermare il motore da solo (console staccata, scheda audio che si riavvia, telefonata): se un deck suona si riparte senza aspettare un clic.
let againT = 0;
function again(k) {
  clearTimeout(againT); if (ctx.state === 'running' || ctx.state === 'closed' || k > 20) return;
  againT = setTimeout(() => { if (!Hold.on && (decks.A.playing || decks.B.playing) && ctx.state !== 'running') ctx.resume().catch(() => { }); again(k + 1); }, k ? 1000 : 250);
}
function resumeAudio() { audio(); if (Hold.on) return; if (ctx.state !== 'running') ctx.resume(); }
document.addEventListener('pointerdown', resumeAudio, { capture: true });
document.addEventListener('keydown', resumeAudio, { capture: true });

const bufferCache = new Map(); // id -> AudioBuffer (piccolo LRU)
function cacheBuffer(id, b) { bufferCache.delete(id); bufferCache.set(id, b); while (bufferCache.size > 2) bufferCache.delete(bufferCache.keys().next().value); }
// Gli AIFF non li legge nessun Chrome: dentro hanno gli stessi campioni di un WAV, scritti al contrario. Si girano e si dà al browser un WAV.
// A pezzi, così un file grande non ferma i comandi. Gli altri formati passano come sono.
async function playable(ab) {
  const v = new DataView(ab), id = (p) => v.getUint32(p); if (ab.byteLength < 54 || id(0) !== 0x464f524d || (id(8) !== 0x41494646 && id(8) !== 0x41494643)) return ab; // FORM, AIFF, AIFC
  let ch = 0, bits = 0, sr = 0, kind = 0, at = 0, len = 0;
  for (let p = 12; p + 8 <= ab.byteLength;) {
    const k = id(p), n = v.getUint32(p + 4);
    if (k === 0x434f4d4d) { ch = v.getUint16(p + 8); bits = v.getUint16(p + 14); sr = Math.round(v.getUint32(p + 18) * 2 ** ((v.getUint16(p + 16) & 0x7fff) - 16414)); kind = id(8) === 0x41494643 ? id(p + 26) : 0; } // COMM
    if (k === 0x53534e44) { at = p + 16 + v.getUint32(p + 8); len = Math.min(n - 8 - v.getUint32(p + 8), ab.byteLength - at); } // SSND
    p += 8 + n + (n & 1);
  }
  const fl = kind === 0x666c3332 || kind === 0x464c3332, le = kind === 0x736f7774, B = Math.ceil(bits / 8); // fl32, FL32, sowt
  if (!ch || !sr || len <= 0 || B < 1 || B > 4 || (kind && !fl && !le && kind !== 0x4e4f4e45 && kind !== 0x74776f73)) return ab; // NONE, twos
  len -= len % (B * ch); const o = new ArrayBuffer(44 + len + (len & 1)), w = new DataView(o), s = new Uint8Array(ab, at, len), d = new Uint8Array(o, 44);
  w.setUint32(0, 0x52494646); w.setUint32(4, o.byteLength - 8, true); w.setUint32(8, 0x57415645); w.setUint32(12, 0x666d7420); w.setUint32(16, 16, true); w.setUint16(20, fl ? 3 : 1, true); w.setUint16(22, ch, true);
  w.setUint32(24, sr, true); w.setUint32(28, sr * ch * B, true); w.setUint16(32, ch * B, true); w.setUint16(34, B * 8, true); w.setUint32(36, 0x64617461); w.setUint32(40, len, true);
  if (B === 1) for (let i = 0; i < len; i++) d[i] = s[i] ^ 128; else if (le) d.set(s);
  else for (let i = 0; i < len;) {
    const z = Math.min(len, i + B * 1.5e6);
    if (B === 2) for (; i < z; i += 2) { d[i] = s[i + 1]; d[i + 1] = s[i]; } else if (B === 3) for (; i < z; i += 3) { d[i] = s[i + 2]; d[i + 1] = s[i + 1]; d[i + 2] = s[i]; } else for (; i < z; i += 4) { d[i] = s[i + 3]; d[i + 1] = s[i + 2]; d[i + 2] = s[i + 1]; d[i + 3] = s[i]; }
    if (i < len) await new Promise((r) => setTimeout(r));
  }
  return o;
}
async function decodeTrack(t) {
  if (bufferCache.has(t.id)) { const b = bufferCache.get(t.id); cacheBuffer(t.id, b); return b; }
  const ab = await playable(await t.file.arrayBuffer());
  let b = await audio().decodeAudioData(ab);
  // brani mono: due canali uguali, così la catena del deck è sempre stereo (il terzo canale è la voce, vedi Stems)
  if (b.numberOfChannels === 1) { const m = audio().createBuffer(2, b.length, b.sampleRate), d = b.getChannelData(0); m.copyToChannel(d, 0); m.copyToChannel(d, 1); b = m; }
  cacheBuffer(t.id, b); return b;
}

function reverbIR() {
  const c = audio(), len = Math.floor(c.sampleRate * 3.2), b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  return b;
}
// Voce già separata, salvata su disco per brano: la rete è il calcolo più pesante dell'app e si fa una volta sola, non a ogni caricamento.
// Database a parte con un limite di spazio: quando è pieno escono i brani usati meno di recente. Se qualcosa non va si ricalcola e basta.
const VoiceDB = {
  // V va alzato quando cambia la rete della voce: le voci salvate si rifanno
  V: 1, MAX: 1.5e9, dbp: null, chain: Promise.resolve(),
  open() {
    return this.dbp || (this.dbp = new Promise((res) => {
      try {
        const r = indexedDB.open('mixmafia-voce', this.V);
        r.onupgradeneeded = () => { const d = r.result; for (const s of [...d.objectStoreNames]) d.deleteObjectStore(s); d.createObjectStore('voce'); d.createObjectStore('uso'); };
        r.onsuccess = () => res(r.result); r.onerror = () => res(null);
      } catch (e) { res(null); }
    }));
  },
  async tx(mode, fn) {
    const d = await this.open(); if (!d) return null;
    return new Promise((res) => { try { const t = d.transaction(['voce', 'uso'], mode); let q; t.oncomplete = () => res(q && q.result !== undefined ? q.result : true); t.onerror = t.onabort = () => res(null); q = fn(t.objectStore('voce'), t.objectStore('uso')); } catch (e) { res(null); } });
  },
  async get(key) {
    const v = await this.tx('readonly', (a) => a.get(key)); if (!v || !v.pack) return null;
    // i campioni stanno in un Blob: si leggono e si scrivono fuori dal thread della pagina, senza scatti
    if (v.pack.d instanceof Blob) try { v.pack.d = new Int16Array(await v.pack.d.arrayBuffer()); } catch (e) { return null; }
    this.tx('readwrite', (a, u) => { u.put({ size: v.pack.d.byteLength, at: Date.now() }, key); }); return v;
  },
  del(k) { const r = IDBKeyRange.bound(k + '|', k + '|\uffff'); return this.tx('readwrite', (a, u) => { a.delete(r); u.delete(r); }); },
  put(key, v) {
    const size = v.pack.d.byteLength; v.pack.d = new Blob([v.pack.d]);
    return (this.chain = this.chain.then(async () => {
      let max = this.MAX; try { const e = await navigator.storage.estimate(); max = Math.min(max, e.quota * 0.2); } catch (e) { }
      const all = []; await this.tx('readonly', (a, u) => { u.openCursor().onsuccess = (e) => { const c = e.target.result; if (c) { all.push([c.key, c.value]); c.continue(); } }; });
      let tot = size; for (const [k, x] of all) if (k !== key) tot += x.size;
      const out = []; for (const [k, x] of all.sort((x, y) => x[1].at - y[1].at)) { if (tot <= max) break; if (k !== key) { out.push(k); tot -= x.size; } }
      if (tot > max) return;
      await this.tx('readwrite', (a, u) => { for (const k of out) { a.delete(k); u.delete(k); } a.put(v, key); u.put({ size, at: Date.now() }, key); });
    }).catch(() => {}));
  }
};
// lascia passare un fotogramma tra due copie d'audio: un brano intero sono decine di MB, tutte insieme fanno uno scatto
const breathe = () => new Promise(r => setTimeout(r, 16)).then(() => Motion.calm()); // e aspetta che la copertina sia atterrata sul deck
// Stems: voce e base separate una volta per brano in un worker (src/stems-worker.js), poi il brano ha quattro canali:
// sinistra, destra e voce (sinistra e destra). Il canale del mixer somma o toglie la voce con due guadagni: nessun calcolo durante il set,
// nessun ritardo audio, e i cambi voce/base cadono sul beat esatto.
const Stems = {
  ok: false, worker: null, cb: new Map(), seq: 1, jobs: new Map(),
  init() {
    if (this.worker === null) {
      try {
        const w = new Worker(URL.createObjectURL(new Blob([$('#stems-src').textContent], { type: 'text/javascript' })));
        w.onmessage = (e) => { const c = this.cb.get(e.data.id); this.cb.delete(e.data.id); c && c(e.data); };
        w.onerror = (e) => { console.error('Worker voce:', e); const err = { error: e.message || 'worker error' }; for (const [id, c] of this.cb) { this.cb.delete(id); c(err); } this.jobs.clear(); };
        this.worker = w; this.ok = true;
      } catch (e) { console.warn('Separazione voce non disponibile', e); this.worker = false; }
    }
    return Promise.resolve(this.ok);
  },
  // dopo 5 minuti senza lavoro il worker si chiude e restituisce la memoria (con la rete caricata sono circa 100 MB); alla prossima richiesta si riapre
  idle() { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.cb.size || this.jobs.size) return this.idle(); this.close(); }, this.REST); },
  REST: 300000,
  close() { if (this.worker) { this.worker.terminate(); this.worker = null; this.net = null; } },
  // la rete che trova la voce sta in un file a parte (12 MB), caricato solo quando c'è una voce da calcolare: per i brani già sentiti
  // basta il worker. Se manca si usa il metodo semplice e si riprova al brano dopo
  loadNet() {
    return new Promise((res) => {
      const s = document.createElement('script'); s.src = (/\/player$/.test(location.pathname) ? 'player/' : '') + 'voice-net.js';
      s.onload = () => { const n = window.MM_VOICE_NET; window.MM_VOICE_NET = null; s.remove(); if (!n) return res(false); this.call({ op: 'net', wasm: n.wasm, w: n.w }).then(() => res(true), (e) => { console.warn('Rete voce non disponibile', String(e)); res(false); }); };
      s.onerror = () => { s.remove(); res(false); }; document.head.appendChild(s);
    });
  },
  call(msg, transfer) { this.init(); this.idle(); return new Promise((res, rej) => { const id = this.seq++; this.cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d)); this.worker.postMessage(Object.assign({ id }, msg), transfer); }); },
  // cambio di tonalità per gli switch a BPM lontani, in un worker tutto suo: in quello della voce restava in fila dietro alla separazione
  // del brano dopo, arrivava tardi e il vecchio suonava accelerato e acuto
  tune(x, semis) {
    if (!this.fx) {
      const w = this.fx = new Worker(URL.createObjectURL(new Blob([$('#stems-src').textContent], { type: 'text/javascript' }))); w._cb = new Map(); w._n = 1;
      w.onmessage = (e) => { const c = w._cb.get(e.data.id); w._cb.delete(e.data.id); c && c(e.data); }; w.onerror = (e) => { for (const c of w._cb.values()) c({ error: e.message || 'worker error' }); w._cb.clear(); w.terminate(); if (this.fx === w) this.fx = null; };
    }
    const w = this.fx; clearTimeout(w._rest); w._rest = setTimeout(() => { if (w._cb.size) return; w.terminate(); if (this.fx === w) this.fx = null; }, this.REST);
    return new Promise((res, rej) => { const id = w._n++; w._cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d)); w.postMessage({ id, op: 'shift', x, semis }, [x.buffer]); });
  },
  ready(d) { return !!(d && d.buffer && d.buffer._voice); },
  // separa il brano caricato sul deck; se è già separato risponde subito
  async prepare(d) {
    await this.init();
    const t = d.track, buf = d.buffer; if (!this.ok || !t || !t.a || !buf) return false;
    if (buf._voice) return true;
    if (!this.jobs.has(t.id)) this.jobs.set(t.id, (async () => {
      try {
        const grid = { beatLen: t.a.beatLen, firstBeat: t.a.firstBeat }, sr = buf.sampleRate, key = t.key + '|' + sr, old = await VoiceDB.get(key); let r = null;
        if (old && old.pack.n === buf.length) r = await this.call({ op: 'unpack', pack: old.pack, lev: old.lev, dur: buf.length / sr, grid }, [old.pack.d.buffer]).catch(() => null);
        if (!r) {
          if (!await (this.net = this.net || this.loadNet())) this.net = null;
          const L = buf.getChannelData(0).slice(); await breathe(); const R = buf.getChannelData(1).slice(); await breathe();
          r = await this.call({ op: 'separate', L, R, sr, grid, keep: true }, [L.buffer, R.buffer]); if (r.pack) VoiceDB.put(key, { pack: r.pack, lev: r.lev });
        }
        await breathe(); const nb = ctx.createBuffer(4, buf.length, sr), src = [buf.getChannelData(0), buf.getChannelData(1), r.voice, r.voiceR || r.voice];
        for (let c = 0; c < 4; c++) { await breathe(); nb.copyToChannel(src[c], c); }
        await breathe(); nb._voice = true; nb._vb = r.beats; nb._vg = grid;
        if (bufferCache.has(t.id)) cacheBuffer(t.id, nb);
        for (const x of [decks.A, decks.B]) if (x.track === t && x.buffer === buf) x.swapBuffer(nb);
        this.findHooks(t, nb).catch((e) => console.warn('Ricerca delle frasi non riuscita', String(e)));
        return true;
      } catch (e) { console.warn('Separazione voce non riuscita', String(e && e.stack || e)); return false; } finally { this.jobs.delete(t.id); }
    })());
    return (await this.jobs.get(t.id)) && this.ready(d);
  },
  withVoice(buf, voice, voiceR) {
    const nb = ctx.createBuffer(4, buf.length, buf.sampleRate);
    nb.copyToChannel(buf.getChannelData(0), 0); nb.copyToChannel(buf.getChannelData(1), 1); nb.copyToChannel(voice, 2); nb.copyToChannel(voiceR || voice, 3);
    nb._voice = true; nb._vb = buf._vb; nb._vg = buf._vg; return nb;
  },
  // parole e frasi buone da mandare in loop ("Parola in loop"), cercate nel worker sulla sola voce
  async findHooks(t, nb) {
    if (t._hooks) return; await breathe();
    const D = Math.max(1, Math.round(nb.sampleRate / 11025)), n = Math.floor(nb.length / D), x = new Float32Array(n), v = nb.getChannelData(2), w = nb.getChannelData(3);
    for (let i = 0; i < n; i++) { let s = 0; for (let j = i * D, z = j + D; j < z; j++) s += v[j] + w[j]; x[i] = s / (2 * D); if (!(i & 0x3ffff)) await breathe(); }
    const a = gridView(t), pos = []; for (let k = 0; k <= a.nBeats; k++) { const p = gPosOfBeat(a, k); if (p >= 0 && p < nb.duration) pos.push(p); }
    t._hooks = (await this.call({ op: 'hooks', x, sr: nb.sampleRate / D, pos }, [x.buffer])).hooks;
  },
  // quanto si canta (0-1) sul deck tra le posizioni p0 e p1 (secondi del brano); null se non si sa ancora
  voiceIn(d, p0, p1) {
    if (!this.ready(d) || !d.buffer._vb) return null;
    const v = d.buffer._vb, g = d.buffer._vg, a = Math.max(0, Math.floor((p0 - g.firstBeat) / g.beatLen)), b = Math.min(v.length, Math.ceil((p1 - g.firstBeat) / g.beatLen));
    let s = 0; for (let i = a; i < b; i++) s += v[i]; return b > a ? s / (b - a) : 0;
  }
};

// ======================= Canale mixer =======================
class Channel {
  constructor(name) {
    const c = audio();
    this.name = name;
    // sorgenti del deck: sinistra, destra e (se il brano è già separato) voce. "gate" chiude il deck quando l'Automix
    // lo sostituisce con un loop o uno scratch, che entrano in "entry" e passano dagli stessi filtri ed effetti.
    this.gate = c.createGain(); this.entry = c.createGain(); this.input = c.createGain();
    for (const n of [this.gate, this.entry]) { n.channelCount = 4; n.channelCountMode = 'explicit'; n.channelInterpretation = 'discrete'; }
    const sp = c.createChannelSplitter(4), mg = c.createChannelMerger(2);
    this.stL = c.createGain(); this.stR = c.createGain(); this.stVoc = c.createGain(); this.stVocR = c.createGain(); this.stVoc.gain.value = this.stVocR.gain.value = 0;
    this.gate.connect(this.entry); this.entry.connect(sp);
    sp.connect(this.stL, 0); sp.connect(this.stR, 1); sp.connect(this.stVoc, 2); sp.connect(this.stVocR, 3);
    this.stL.connect(mg, 0, 0); this.stR.connect(mg, 0, 1); this.stVoc.connect(mg, 0, 0); this.stVocR.connect(mg, 0, 1);
    mg.connect(this.input);
    this.stemV = 1; this.stemI = 1;
    this.low = c.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 220;
    this.mid = c.createBiquadFilter(); this.mid.type = 'peaking'; this.mid.frequency.value = 1000; this.mid.Q.value = 0.7;
    this.hi = c.createBiquadFilter(); this.hi.type = 'highshelf'; this.hi.frequency.value = 3800;
    this.lp = c.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 22000; this.lp.Q.value = 0.9;
    this.hp = c.createBiquadFilter(); this.hp.type = 'highpass'; this.hp.frequency.value = 10; this.hp.Q.value = 0.9;
    // nodi dedicati all'automix (non toccano i controlli manuali)
    this.autoLow = c.createBiquadFilter(); this.autoLow.type = 'lowshelf'; this.autoLow.frequency.value = 200;
    this.autoMid = c.createBiquadFilter(); this.autoMid.type = 'peaking'; this.autoMid.frequency.value = 1000; this.autoMid.Q.value = 0.7;
    this.autoHi = c.createBiquadFilter(); this.autoHi.type = 'highshelf'; this.autoHi.frequency.value = 3200;
    this.autoHP = c.createBiquadFilter(); this.autoHP.type = 'highpass'; this.autoHP.frequency.value = 10;
    this.autoLP = c.createBiquadFilter(); this.autoLP.type = 'lowpass'; this.autoLP.frequency.value = 22000;
    // tre fasce che i due brani si dividono durante uno switch (Automix.share): corpo, presenza, brillantezza. A riposo sono trasparenti
    this.shBody = c.createBiquadFilter(); this.shBody.type = 'peaking'; this.shBody.frequency.value = 330; this.shBody.Q.value = 0.8;
    this.shMid = c.createBiquadFilter(); this.shMid.type = 'peaking'; this.shMid.frequency.value = 1500; this.shMid.Q.value = 0.6;
    this.shHi = c.createBiquadFilter(); this.shHi.type = 'highshelf'; this.shHi.frequency.value = 4500;
    this.shares = [this.shBody.gain, this.shMid.gain, this.shHi.gain];
    this.autoGain = c.createGain();
    // echo a tempo (usato dall'automix e dal pulsante ECHO): la coda resta anche quando il canale si spegne
    this.echoSend = c.createGain(); this.echoSend.gain.value = 0;
    this.echoDelay = c.createDelay(4); this.echoDelay.delayTime.value = 0.35;
    this.echoFb = c.createGain(); this.echoFb.gain.value = 0.5;
    this.echoTone = c.createBiquadFilter(); this.echoTone.type = 'highpass'; this.echoTone.frequency.value = 300;
    this.revSend = c.createGain(); this.revSend.gain.value = 0;
    this.rev = c.createConvolver(); this.rev.buffer = reverbIR();
    this.revWet = c.createGain(); this.revWet.gain.value = 0.9;
    this.fxIn = c.createGain(); // ingresso per roll, scratch e backspin (dopo il volume automix)
    this.fxHP = c.createBiquadFilter(); this.fxHP.type = 'highpass'; this.fxHP.frequency.value = 10;
    this.fader = c.createGain(); this.xf = c.createGain();
    this.an = c.createAnalyser(); this.an.fftSize = 1024;
    this.input.connect(this.low); this.low.connect(this.mid); this.mid.connect(this.hi); this.hi.connect(this.lp); this.lp.connect(this.hp);
    this.hp.connect(this.autoLow); this.autoLow.connect(this.autoMid); this.autoMid.connect(this.autoHi); this.autoHi.connect(this.shBody); this.shBody.connect(this.shMid); this.shMid.connect(this.shHi); this.shHi.connect(this.autoHP); this.autoHP.connect(this.autoLP); this.autoLP.connect(this.autoGain);
    this.autoLP.connect(this.echoSend); this.echoSend.connect(this.echoDelay); this.echoDelay.connect(this.echoTone); this.echoTone.connect(this.echoFb); this.echoFb.connect(this.echoDelay); this.echoTone.connect(this.fader);
    this.autoLP.connect(this.revSend); this.revSend.connect(this.rev); this.rev.connect(this.revWet); this.revWet.connect(this.fader);
    this.fxIn.connect(this.fxHP); this.fxHP.connect(this.fader);
    // eco dei tagli secchi: ascolta sempre il canale dopo il fader, così al taglio ha già in memoria l'ultimo pezzo
    // e lo ripete subito. Esce dritto nel master: non passa dal crossfader che lo ha appena spento
    this.cutIn = c.createGain(); this.cutDelay = c.createDelay(1.5); this.cutDelay.delayTime.value = 0.25;
    this.cutFb = c.createGain(); this.cutFb.gain.value = 0;
    this.cutLP = c.createBiquadFilter(); this.cutLP.type = 'lowpass'; this.cutLP.frequency.value = 6000; this.cutLP.Q.value = 0.5;
    this.cutHP = c.createBiquadFilter(); this.cutHP.type = 'highpass'; this.cutHP.frequency.value = 250;
    this.cutOut = c.createGain(); this.cutOut.gain.value = 0; this.cutOn = false;
    this.fader.connect(this.cutIn); this.cutIn.connect(this.cutDelay); this.cutDelay.connect(this.cutLP); this.cutLP.connect(this.cutFb); this.cutFb.connect(this.cutDelay);
    this.cutDelay.connect(this.cutHP); this.cutHP.connect(this.cutOut); this.cutOut.connect(master);
    // cuffia: il deck prima del fader e del volume dell'Automix, con scratch e roll
    this.pfl = c.createGain(); this.autoLP.connect(this.pfl); this.fxHP.connect(this.pfl);
    this.autoGain.connect(this.fader); this.fader.connect(this.xf); this.xf.connect(master); this.xf.connect(this.an);
    this.vuBuf = new Float32Array(1024);
  }
  set(k, v) {
    const now = ctx.currentTime, tc = 0.012;
    const eqDb = (x) => x < 0 ? -Math.pow(-x, 1.4) * 40 : x * 6;
    if (k === 'trim') this.input.gain.setTargetAtTime(Math.pow(10, (v * 12) / 20), now, tc);
    else if (k === 'low') this.low.gain.setTargetAtTime(eqDb(v), now, tc);
    else if (k === 'mid') this.mid.gain.setTargetAtTime(eqDb(v), now, tc);
    else if (k === 'hi') this.hi.gain.setTargetAtTime(eqDb(v), now, tc);
    else if (k === 'fader') this.fader.gain.setTargetAtTime(v * v, now, tc);
    else if (k === 'filter') {
      const lpF = v < -0.03 ? 20000 * Math.pow(60 / 20000, (-v - 0.03) / 0.97) : 22000;
      const hpF = v > 0.03 ? 15 * Math.pow(9000 / 15, (v - 0.03) / 0.97) : 10;
      this.lp.frequency.setTargetAtTime(lpF, now, tc); this.hp.frequency.setTargetAtTime(hpF, now, tc);
      this.lp.Q.value = this.hp.Q.value = Math.abs(v) > 0.03 ? 4 : 0.7;
    }
  }
  // riporta a riposo i nodi dell'Automix. Un filtro chiuso che torna aperto di colpo fa uno scoppio più forte della musica:
  // se il deck suona i valori scivolano in 0,25 s, se è fermo il canale resta muto finché i filtri si sono scaricati.
  resetAuto(live) {
    const now = ctx.currentTime, hp = this.autoHP.frequency.value, lp = this.autoLP.frequency.value, lo = this.autoLow.gain.value, g0 = this.autoGain.gain.value;
    const shut = hp > 40 || lp < 15000 || lo < -3;
    if (shut && !live) { this._quiet = now + 0.4; const q = this.pfl.gain; q.cancelScheduledValues(now); q.setValueAtTime(0, now); q.setValueAtTime(0, this._quiet); q.linearRampToValueAtTime(1, this._quiet + 0.01); }
    for (const p of [this.autoGain.gain, this.autoLow.gain, this.autoMid.gain, this.autoHi.gain, this.autoHP.frequency, this.autoLP.frequency, this.echoSend.gain, this.revSend.gain, this.gate.gain, this.autoHP.Q, this.echoFb.gain, this.revWet.gain]) p.cancelScheduledValues(now);
    this.gate.gain.setValueAtTime(1, now); this.entry.gain.cancelScheduledValues(now); this.entry.gain.setValueAtTime(1, now); this.autoHP.Q.setValueAtTime(1, now); this.echoFb.gain.setValueAtTime(this.manualEcho ? 0.45 : 0.5, now);
    this.autoMid.gain.setValueAtTime(0, now); this.autoHi.gain.setValueAtTime(0, now);
    for (const p of this.shares) { const v = p.value; p.cancelScheduledValues(now); p.setValueAtTime(live ? v : 0, now); if (live) p.linearRampToValueAtTime(0, now + 0.25); }
    this.revSend.gain.setValueAtTime(0, now); { const w = this.revWet.gain; if (w.value < 0.5) { w.setValueAtTime(0, now); w.setValueAtTime(0.9, now + 3.5); } else w.setValueAtTime(0.9, now); } /* chiuso da Effect Lab: si riapre quando la stanza è spenta */ this.fxIn.gain.cancelScheduledValues(now); this.fxIn.gain.setValueAtTime(1, now); this.fxHP.frequency.cancelScheduledValues(now); this.fxHP.frequency.setValueAtTime(10, now);
    this.autoGain.gain.setValueAtTime(1, now); this.autoLow.gain.setValueAtTime(0, now); this.autoHP.frequency.setValueAtTime(10, now); this.autoLP.frequency.setValueAtTime(22000, now);
    if (!this.manualEcho) this.echoSend.gain.setValueAtTime(0, now);
    if (shut && live) {
      const t = now + 0.25, glide = (p, a, b, m) => { p.setValueAtTime(a, now); p[m](b, t); };
      glide(this.autoHP.frequency, Math.max(10, hp), 10, 'exponentialRampToValueAtTime'); glide(this.autoLP.frequency, lp, 22000, 'exponentialRampToValueAtTime');
      glide(this.autoLow.gain, lo, 0, 'linearRampToValueAtTime'); glide(this.autoGain.gain, g0, 1, 'linearRampToValueAtTime');
    } else if (this._quiet > now) { const g = this.autoGain.gain; g.setValueAtTime(0, now); g.setValueAtTime(0, this._quiet); g.linearRampToValueAtTime(1, this._quiet + 0.01); }
  }
  // voce e base accese/spente. Con "when" il cambio è programmato sull'istante esatto (non dipende dai timer del browser)
  setStems(v, i, when) {
    const now = ctx.currentTime, ps = [[this.stL.gain, i], [this.stR.gain, i], [this.stVoc.gain, v - i], [this.stVocR.gain, v - i]];
    if (when == null) { this.stemV = v; this.stemI = i; for (const [p] of ps) p.cancelScheduledValues(now); }
    for (const [p, x] of ps) p.setTargetAtTime(x, Math.max(now, when || 0), 0.015);
  }
  // la voce sale o scende piano da t0 a t1, senza scalini udibili
  fadeVoice(from, to, t0, t1) { const n = 12; for (let k = 1; k <= n; k++) this.setStems(from + (to - from) * k / n, 1, t0 + (t1 - t0) * (k - 1) / n); }
  setEcho(on, beatSec) {
    const now = ctx.currentTime; this.manualEcho = on;
    this.echoDelay.delayTime.setValueAtTime(clamp(beatSec * 0.75, 0.05, 3.9), now); this.echoFb.gain.setValueAtTime(0.45, now);
    this.echoSend.gain.setTargetAtTime(on ? 0.6 : 0, now, 0.02);
  }
  // coda di eco a tempo dopo un taglio secco. alone = l'altro deck non suona: coda più lunga e con i bassi, copre il silenzio
  cutEcho(beatSec, alone) {
    const now = ctx.currentTime, dur = beatSec * (alone ? 8 : 4), g = this.cutOut.gain;
    clearTimeout(this._cutT); this.cutOn = true;
    this.cutDelay.delayTime.setValueAtTime(clamp(beatSec / 2, 0.12, 1.4), now);
    this.cutHP.frequency.setValueAtTime(alone ? 40 : 250, now);
    this.cutFb.gain.cancelScheduledValues(now); this.cutFb.gain.setValueAtTime(alone ? 0.8 : 0.6, now);
    this.cutIn.gain.cancelScheduledValues(now); this.cutIn.gain.setValueAtTime(1, now); this.cutIn.gain.linearRampToValueAtTime(0, now + 0.008);
    g.cancelScheduledValues(now); g.setValueAtTime(0, now); g.linearRampToValueAtTime(0.9, now + 0.008);
    g.setValueAtTime(0.9, now + dur * 0.6); g.linearRampToValueAtTime(0, now + dur);
    this._cutT = setTimeout(() => this.cutStop(), dur * 1000 + 50);
  }
  cutStop() {
    const now = ctx.currentTime, g = this.cutOut.gain; clearTimeout(this._cutT); this.cutOn = false;
    if (g.cancelAndHoldAtTime) g.cancelAndHoldAtTime(now); else g.cancelScheduledValues(now);
    g.setTargetAtTime(0, now, 0.03);
    this.cutFb.gain.cancelScheduledValues(now); this.cutFb.gain.setValueAtTime(0, now);
    this.cutIn.gain.cancelScheduledValues(now); this.cutIn.gain.setValueAtTime(1, now);
  }
  // picco adesso; in .rms resta il volume medio dello stesso pezzetto
  level() { this.an.getFloatTimeDomainData(this.vuBuf); let m = 0, q = 0; for (let i = 0; i < this.vuBuf.length; i++) { const v = Math.abs(this.vuBuf[i]); if (v > m) m = v; q += v * v; } this.rms = Math.sqrt(q / this.vuBuf.length); return m; }
}

// ======================= Protezioni durante il set =======================
// Regola (voluta dal DJ): la pausa ferma subito e davvero, tutto il resto non deve mai fermare la musica.
// I comandi che non servono mentre il deck suona (CUE, caricare un brano) sono bloccati finché non è in pausa.
const Guard = {
  k: null, t: 0,
  get on() { return !Settings.s || Settings.s.guard !== false; },
  level(d) { return d.playing && ctx ? d.ch.fader.gain.value * d.ch.xf.gain.value * d.ch.autoGain.gain.value : 0; },
  mixing(d) { const tr = Automix.on && Automix.trans; return !!tr && (tr.O === d || tr.I === d); },
  // il pubblico lo sente?
  onAir(d) { return !!d.playing && ((Automix.on && Automix.lead === d) || this.mixing(d) || this.level(d) > 0.05); },
  // conferma per ciò che ferma tutto (prova di un abbinamento). true = procedi. La seconda pressione vale dopo 180 ms (un rimbalzo del tasto non conta) ed entro 2,5 s
  ask(key, msg) {
    if (!this.on) return true;
    const n = performance.now(), dt = this.k === key ? n - this.t : Infinity;
    if (dt >= 180 && dt <= 2500) { this.k = null; return true; }
    if (dt > 2500) { this.k = key; this.t = n; toast(msg, 2500); }
    return false;
  }
};
// Pausa a metà transizione: i due brani sono già programmati sul motore audio, quindi si congela tutto il motore
// e alla ripresa la transizione continua dal punto esatto in cui era.
const Hold = {
  on: false,
  set(v) {
    if (this.on === v || !ctx) return;
    this.on = v; if (v) ctx.suspend(); else ctx.resume();
    for (const d of [decks.A, decks.B]) updateDeckUI(d);
  }
};
// riconosce lo switch secco: un deck che si sentiva sparisce in meno di ~0,16 s (crossfader o fader del canale)
const CutWatch = {
  h: { A: [], B: [] }, last: { A: -1e9, B: -1e9 }, WIN: 160,
  note(id) {
    const d = decks[id]; if (!d || !ctx) return;
    const x = xfVal, xg = id === 'A' ? (x <= 0.5 ? 1 : Math.cos((x - 0.5) * Math.PI)) : (x >= 0.5 ? 1 : Math.cos((0.5 - x) * Math.PI));
    const lv = Math.pow(mixerState[id].fader ?? 0.85, 2) * xg, n = performance.now(), H = this.h[id];
    H.push({ t: n, lv });
    while (H.length > 1 && H[1].t <= n - 2000) H.shift();
    let ref = H[0], peak = 0; for (const h of H) { if (h.t <= n - this.WIN) ref = h; peak = Math.max(peak, h.lv); }
    if (d.ch.cutOn) { if (lv > 0.1) d.ch.cutStop(); return; } // il deck è tornato: via l'eco
    // un attimo fa era ancora (quasi) tutto aperto e adesso è chiuso: una dissolvenza, anche svelta, non conta
    if (ref.lv < 0.2 || ref.lv < peak * 0.92 || lv > ref.lv * 0.06 || !d.playing || Automix.trans) return;
    if (Settings.s && Settings.s.cutEcho === false) return;
    if (n - this.last[id] < 1000) return; // tagli ripetuti (scratch, transformer): niente eco a raffica
    this.last[id] = n;
    const o = d.other, oAir = o.playing && Math.pow(mixerState[o.id].fader ?? 0.85, 2) * (o.id === 'A' ? (x <= 0.5 ? 1 : Math.cos((x - 0.5) * Math.PI)) : (x >= 0.5 ? 1 : Math.cos((0.5 - x) * Math.PI))) > 0.05;
    d.ch.cutEcho(d.a ? d.a.beatLen / d.rate : 0.5, !oAir);
  }
};

// ======================= Deck =======================
class Deck {
  constructor(id) {
    this.id = id; this.el = $('#deck' + id);
    this.ch = new Channel(id);
    this.track = null; this.a = null; this.buffer = null; this.src = null; this.playing = false;
    this.segs = [{ t: 0, pos: 0, rate: 1 }]; this.pausedPos = 0; this.rateNow = 1;
    this.cue = 0; this.hot = [null, null, null, null]; this.loop = null; this.syncOn = false; this.range = 0.08;
    this.overviewImg = null; this.loadToken = 0;
  }
  get other() { return this === decks.A ? decks.B : this === decks.B ? decks.A : this === decks.C ? decks.D : decks.C; } // C e D: deck del socio in B2B (jam.js)
  // ---- tempo/posizione ----
  segAt(t) { let s = this.segs[0]; for (const x of this.segs) if (x.t <= t) s = x; return s; }
  rateAt(t) { return this.segAt(t).rate; }
  posAt(t) {
    if (!this.playing) return this.pausedPos;
    const s = this.segAt(t);
    let p = s.pos + Math.max(0, t - s.t) * s.rate;
    if (this.loop && s.pos <= this.loop.end + 1e-4 && p > this.loop.end) { const L = this.loop.end - this.loop.start; p = this.loop.start + ((p - this.loop.end) % L); }
    return p;
  }
  get pos() { return this.posAt(ctx ? ctx.currentTime : 0); }
  timeAtPos(P) { const now = ctx.currentTime, s = this.segAt(now), p = this.posAt(now); return now + (P - p) / s.rate; }
  setRate(r, when) {
    when = Math.max(when || 0, ctx.currentTime);
    const p = this.posAt(when);
    this.segs = this.segs.filter(s => s.t < when); this.segs.push({ t: when, pos: p, rate: r });
    if (this.segs.length > 160) this.segs.splice(0, this.segs.length - 160);
    if (this.src) { const pr = this.src.playbackRate; pr.cancelScheduledValues(when); pr.setValueAtTime(r, when); }
    if (!this.playing) this.segs = [{ t: when, pos: this.pausedPos, rate: r }];
    this.rateNow = r;
  }
  get rate() { return this.playing && ctx ? this.rateAt(ctx.currentTime) : this.segs[this.segs.length - 1].rate; }
  // ---- beat helpers ----
  beatOf(p) { return gBeatOf(this.a, p); }
  posOfBeat(k) { return gPosOfBeat(this.a, k); }
  snap(p) { if (!this.a || !$('#quantize').checked) return p; return this.posOfBeat(Math.round(this.beatOf(p))); }
  effBpm() { return this.a ? this.a.bpm * this.rate : 0; }
  // griglia cambiata (analisi finita, ÷2/×2, griglia importata, parti trovate): se i beat non sono più quelli l'Automix rifà i conti
  regrid() {
    const t = this.track, old = this.a; if (!t || !t.a) return;
    const a = this.a = gridView(t), moved = old && (Math.abs(old.bpm - a.bpm) > 1e-6 || Math.abs(gPosOfBeat(old, 0) - gPosOfBeat(a, 0)) > 1e-3);
    if (moved && this._amFrom != null) this._amFrom = gBeatOf(a, gPosOfBeat(old, this._amFrom));
    this.renderOverview(); updateDeckUI(this);
    if (!old) Automix.analyzed(this); else if (moved) Automix.replan();
  }
  // voce e parti del brano: si preparano poco dopo il caricamento, oppure appena finisce l'analisi se il brano non era ancora pronto
  // (sul telefono la voce no, solo se serve: 12 MB da scaricare e tanta memoria)
  prep() {
    const t = this.track, buf = this.buffer, token = this.loadToken; if (!PLAN.has('automix') || !t || !buf) return;
    setTimeout(() => { if (token === this.loadToken && t.a) Parts.prepare(t, buf).then(() => token === this.loadToken && !Phone.on && Stems.prepare(this)); }, 600);
  }
  // ---- caricamento ----
  async load(t, opts = {}) {
    if (!t) return;
    if (!opts.force && Automix.swaps(this)) return Automix.recue(this, t, opts); // sta entrando con lo switch: si cambia al volo
    if (!opts.force && Guard.mixing(this)) { toast(`Il deck ${this.id} sta uscendo: si libera a fine switch`); return false; }
    if (this.playing && !opts.force && Automix.on && Automix.lead === this) { toast('Questo deck è in onda in Automix'); return false; }
    if (!opts.force && Guard.on && Guard.onAir(this)) { toast(`Il deck ${this.id} è in onda: mettilo in pausa per caricare un altro brano`); return false; }
    const token = ++this.loadToken; this.failed = null; Motion.load(this, t, opts.at);
    this.stop(); this.loading = true; this.wantPlay = false; this.due = t; if (!opts.force) this.autoT = null; // due = brano in arrivo. Caricato dal DJ: non è più una scelta dell'Automix
    // titolo e waveform vecchi sfumano, quelli nuovi entrano quando il brano è pronto; la scritta compare solo se ci mette un po'
    const fade = (on) => { for (const e of [this.el, $('#wave' + this.id)]) if (e) e.classList.toggle('loading', on); }; fade(true);
    setTimeout(() => { if (token === this.loadToken && this.el.classList.contains('loading')) { this.el.querySelector('.title').textContent = 'Caricamento…'; this.el.classList.add('slow'); } }, 350);
    // mai aperto prima (chiavetta): entra in fila adesso, quindi va portato davanti quando c'è
    if (t.lazy) prepTrack(t).then(() => { Tags.first(t); if (!t.a) Analyzer.bump(t); }); else Tags.first(t);
    try {
      if (t.peer) await Jam.pull(t, this); else if (!t.a) Analyzer.bump(t);
      const buf = await decodeTrack(t);
      if (token !== this.loadToken) return false;
      this.buffer = buf; this.track = t; this.loading = false; this.due = null; this.playedAt = 0;
      this.a = t.a ? gridView(t) : null;
      this.pausedPos = this.a ? Math.max(0, this.posOfBeat(this.a.mixIn)) : 0;
      if (this.pausedPos > 2) this.pausedPos = 0;
      if (t.cue != null && t.cue < buf.duration) this.pausedPos = t.cue;
      this.cue = this.pausedPos; this.hot = (t.hot || [null, null, null, null]).slice(); this.loop = null; this.syncOn = this._mixed = false; this._nudgeBase = null;
      this.ch.resetAuto();
      this.ch.setStems(1, 1); setStemUI(this, 1, 1); // un brano nuovo parte sempre intero, con voce e base
      this.setRate(1);
      this.prep(); Analyzer.check(t);
      this.renderOverview(); updateDeckUI(this); this.el.classList.remove('slow'); requestAnimationFrame(() => { if (token === this.loadToken) fade(false); }); Motion.loaded(this, t, true); renderLibraryMarks(); Mashup.refreshIfFollowing();
      if (lib.view === this.id) renderLibrary();
      if (this.wantPlay) { this.wantPlay = false; this.toggle(); }
      // brano caricato a mano sul deck libero mentre l'Automix è attivo: diventa il prossimo (in entrambe le modalità)
      if (Automix.on && !Automix.trans && !Automix._loading && Automix.lead && Automix.lead.other === this && Automix.lead.playing) setTimeout(() => { if (!Automix.on || Automix.trans || this.track !== t) return; Automix.wish.set(t.id, 'next'); SetPath.chose(t, Automix.mineToo(Automix.coming)); if (!(Automix.plan && Automix.plan.mode === 'now' && Automix.coming === t)) Automix.prepareNext(t); }, 0);
      // cambiato il brano in onda mentre l'Automix era in pausa: il piano di prima non vale più
      else if (Automix.on && !Automix.trans && !Automix._loading && Automix.lead === this) { this._amFrom = this.a ? this.beatOf(this.pausedPos) : null; Automix.plan = null; if (this.a) Automix.prepareNext(Automix.spare(this.other)); }
      return true;
    } catch (e) {
      console.error(e); toast(e && e.name === 'EncodingError' ? 'Impossibile leggere ' + t.name + ' (formato non supportato?)' : 'Non trovo più ' + t.name + (srcsOf(t).some(s => s.dev) ? ': ricollega la chiavetta' : ': il file è stato spostato o scollegato'));
      if (token !== this.loadToken) return false;
      this.loading = this.wantPlay = false; this.due = null; Motion.loaded(this, t, false); fade(false); this.el.classList.remove('slow'); this.failed = t; updateDeckUI(this); // resta il brano di prima: il deck deve dire quello che suona davvero
      if (Automix.on && !Automix.trans && !Automix._loading && !Automix.plan && Automix.lead && Automix.lead.other === this) Automix.prepareNext();
      return false;
    }
  }
  eject() { this.stop(); this.loadToken++; this.loading = this.wantPlay = false; this.due = null; this.track = null; this.a = null; this.buffer = null; this.overviewImg = null; updateDeckUI(this); renderLibraryMarks(); }
  // ---- trasporto ----
  play(when, pos) {
    if (!this.buffer) return;
    Hold.set(false); audio(); resumeAudio();
    when = when || ctx.currentTime;
    if (pos == null) pos = this.pausedPos;
    if (this.syncOn && this.a && this.other.playing && this.other.a && when - ctx.currentTime < 0.01) {
      when = ctx.currentTime + 0.03; pos = this.alignedPos(pos, when);
    }
    this.killSrc();
    pos = clamp(pos, 0, this.buffer.duration - 0.01);
    const s = ctx.createBufferSource(); s.buffer = this.buffer; s.playbackRate.value = this.rateNow;
    if (this.loop) { s.loop = true; s.loopStart = this.loop.start; s.loopEnd = this.loop.end; }
    s.connect(this.ch.gate);
    s.start(when, pos);
    s.onended = () => { Deck._dropSrc(s); if (this.src === s) { this.playing = false; this.pausedPos = this.buffer.duration; this.src = null; updateDeckUI(this); } };
    this.src = s; this.playing = true; this.playedAt = performance.now();
    this.segs = [{ t: when, pos, rate: this.rateNow }];
    updateDeckUI(this);
  }
  // sostituisce l'audio con la versione a tre canali (stesso suono più la voce separata) senza che si senta
  swapBuffer(nb) {
    const old = this.buffer, busy = this.scr || this._roll || this._brk || this._slice || this._cen || (Automix.trans && (Automix.trans.O === this || Automix.trans.I === this));
    if (this.playing && (busy || this.segs[this.segs.length - 1].t > ctx.currentTime)) { setTimeout(() => { if (this.buffer === old) this.swapBuffer(nb); }, 700); return; }
    this.buffer = nb; if (!this.playing || !this.src) return;
    const when = ctx.currentTime + 0.05, r = this.rate, pos = this.posAt(when), o = this.src;
    const s = ctx.createBufferSource(); s.buffer = nb; s.playbackRate.value = r;
    if (this.loop) { s.loop = true; s.loopStart = this.loop.start; s.loopEnd = this.loop.end; }
    s.connect(this.ch.gate); s.start(when, pos); o.onended = () => Deck._dropSrc(o); o.stop(when);
    s.onended = () => { Deck._dropSrc(s); if (this.src === s) { this.playing = false; this.pausedPos = this.buffer.duration; this.src = null; updateDeckUI(this); } };
    this.src = s; this.segs = this.segs.filter(x => x.t < when); this.segs.push({ t: when, pos, rate: r });
  }
  // una copia del keylock che passa il testimone suona ancora dentro _g: il volume si stacca solo quando ha finito
  static _dropSrc(s) { if (!s) return; try { s.disconnect(); } catch (e) { } if (s._kl && s._kl.leaving && !s._kl.dead) { setTimeout(() => Deck._dropSrc(s), 500); return; } if (s._dry) { try { s._dry.disconnect(); } catch (e) { } s._dry = null; } if (s._g) { try { s._g.disconnect(); } catch (e) { } s._g = null; } }
  killSrc() { if (this.src) { const s = this.src; this.src = null; try { s.onended = null; s.stop(); } catch (e) { } Deck._dropSrc(s); } }
  pause() { if (!this.playing) return; this.pausedPos = this.pos; this.killSrc(); this.playing = false; updateDeckUI(this); }
  stop() { this.pause(); this.playing = false; }
  // play/pausa (schermo, Spazio, console, telefono): una sola pressione, sempre. In Automix si ferma anche lui e aspetta
  toggle() {
    if (Hold.on) return Hold.set(false);
    if (Guard.mixing(this)) return Hold.set(true);
    // premuto mentre il brano si sta ancora caricando: parte appena è pronto (secondo tocco: ci ripensa)
    if (this.loading && !this.playing) { this.wantPlay = !this.wantPlay; return; }
    if (this.playing) return this.pause();
    if (this.ended) this.pausedPos = this.cue < this.buffer.duration - 1 ? this.cue : 0; // brano finito: Play lo fa ripartire dal cue
    if (Automix.playNext(this)) return;
    Automix.takeOver(this); this.play();
  }
  get ended() { return !!this.buffer && !this.playing && this.pausedPos >= this.buffer.duration - 0.05; }
  // SYNC: si spegne se è davvero agganciato (o se non c'è più niente a cui agganciarsi), altrimenti si aggancia al primo clic.
  // Spento vuol dire spento: il tempo resta dov'è, non torna da solo al BPM originale quando finisce l'altro brano (TempoHome)
  syncBtn() {
    const o = this.other, locked = this.syncOn && (this._b2b || (this.a && o.a && Math.abs(bestTempoRatio(o.effBpm(), this.a.bpm).r - this.rate) < 0.002));
    if (locked || (this.syncOn && !this._b2b && !o.playing)) { this.syncOn = this._mixed = false; this._home = null; updateDeckUI(this); } else this.sync();
  }
  seek(p) {
    if (!this.buffer) return;
    p = clamp(p, 0, this.buffer.duration - 0.05);
    if (this.loop && (p < this.loop.start || p > this.loop.end)) this.loop = null;
    if (this.playing) { const r = this.rate; this.rateNow = r; this.play(ctx.currentTime, p); } else { this.pausedPos = p; }
    updateDeckUI(this);
  }
  cueBtn() {
    if (!this.buffer) return;
    if (this.playing) {
      if (Guard.on) { toast(`Il deck ${this.id} sta suonando: mettilo in pausa per usare CUE`); return; }
      this.pause(); this.pausedPos = this.cue;
    }
    else { if (Math.abs(this.pausedPos - this.cue) < 0.02) return; this.cue = this.snap(this.pausedPos); this.pausedPos = this.cue; }
    updateDeckUI(this);
  }
  hotCue(i, del) {
    if (!this.buffer) return;
    if (del) { this.hot[i] = null; }
    else if (this.hot[i] == null) { this.hot[i] = this.snap(this.pos); }
    else { this.loop = null; if (this.playing) this.seek(this.hot[i]); else { this.pausedPos = this.hot[i]; this.cue = this.hot[i]; } }
    if (this.track) { this.track.hot = this.hot.slice(); saveTrackMeta(this.track); }
    updateDeckUI(this);
  }
  beatJump(n) { if (this.a) this.seek(this.pos + n * this.a.beatLen); }
  // ---- loop ----
  // Dove cucire un loop: tagliando esatto sul beat si mozza l'attacco del colpo e l'onda salta. Si anticipano insieme inizio e fine di
  // qualche millesimo (mai più di 18), dove i due punti si somigliano di più: la durata non cambia e il giro non si sente. Torna i secondi
  static seam(buf, a, b) {
    const sr = buf.sampleRate, x = buf.getChannelData(0), y = buf.getChannelData(1 % buf.numberOfChannels), A = Math.round(a * sr), B = Math.round(b * sr), W = Math.round(0.0012 * sr), top = Math.min(Math.round(0.018 * sr), A - W);
    if (B + W >= x.length || B <= A) return 0; let best = Infinity, at = 0;
    for (let d = Math.round(0.003 * sr); d <= top; d += 2) { let e = 0; for (let k = -W; k <= W; k += 2) { const u = x[A - d + k] - x[B - d + k], v = y[A - d + k] - y[B - d + k]; e += (u * u + v * v) * (k > -3 && k < 3 ? 30 : 1); } if (e < best) { best = e; at = d; } }
    return at / sr;
  }
  loopAt(start, beats) { const len = beats * this.a.beatLen, q = this.buffer ? Deck.seam(this.buffer, start, start + len) : 0; return { start: start - q, end: start + len - q, beats, raw: start }; }
  setLoop(beats) {
    if (!this.a || !this.buffer) return;
    if (this.loop && this.loop.beats === beats) return this.exitLoop();
    const now = ctx ? ctx.currentTime : 0, p = this.posAt(now);
    let start = this.loop ? (this.loop.raw != null ? this.loop.raw : this.loop.start) : ($('#quantize').checked ? this.posOfBeat(Math.floor(this.beatOf(p) + 1e-3)) : p);
    if (beats < 1 && !this.loop) start = this.posOfBeat(Math.floor(this.beatOf(p) / beats) * beats);
    const lp = this.loopAt(start, beats), end = lp.end; start = lp.start;
    // la testina è già oltre la fine (loop preso sull'ultimo pelo del beat): rientra nello stesso punto del giro, così resta a tempo
    if (this.playing && p > end) { const t = now + 0.012, at = start + (this.posAt(t) - start) % (end - start); this.loop = lp; Hands.swap(this, t, at); updateDeckUI(this); return; }
    // ribasa il segmento corrente prima di attivare il loop
    if (this.playing) { const s = this.segAt(now); this.segs = this.segs.filter(x => x.t < now); this.segs.push({ t: now, pos: p, rate: s.rate }); }
    this.loop = lp;
    if (this.src) { this.src.loopStart = start; this.src.loopEnd = end; this.src.loop = true; }
    updateDeckUI(this);
  }
  exitLoop() {
    if (!this.loop) return;
    const now = ctx.currentTime, p = this.posAt(now);
    if (this.src) this.src.loop = false;
    this.loop = null;
    if (this.playing) { const s = this.segAt(now); this.segs = [{ t: now, pos: p, rate: s.rate }]; }
    updateDeckUI(this);
  }
  // ---- sync ----
  alignedPos(p, when) {
    const o = this.other; if (!o.a || !this.a) return p;
    const t = bestTempoRatio(o.a.bpm, this.a.bpm);
    const bl = this.a.beatLen / t.mult;
    const ob = o.beatOf(o.posAt(when)); const mb = gBeatOf(this.a, p) * t.mult;
    let d = (ob - Math.floor(ob)) - (mb - Math.floor(mb)); if (d > 0.5) d -= 1; if (d < -0.5) d += 1;
    return p + d * bl;
  }
  sync() {
    const o = this.other; if (!this.a || !o.a) { toast('Serve un brano analizzato su entrambi i deck'); return; }
    const t = bestTempoRatio(o.effBpm(), this.a.bpm);
    const r = t.r;
    if (Math.abs(r - 1) > this.range) { this.range = Math.abs(r - 1) > 0.16 ? 0.5 : 0.16; this.el.querySelector('.range').value = String(this.range); }
    this.syncOn = true; this._mixed = o.playing && SetMemory.audible(o);
    if (this.playing) {
      const when = ctx.currentTime + 0.04;
      this.rateNow = r;
      if (o.playing) { const p = this.alignedPos(this.posAt(when), when); this.killSrc(); this.playing = false; this.play(when, p); }
      else this.setRate(r);
    } else { this.setRate(r); }
    updateDeckUI(this);
  }
  // ---- grafica ----
  renderOverview() {
    const cv = this.el.querySelector('.overview'); cv._k = null; const W = cv.width = cv.clientWidth * devicePixelRatio, H = cv.height = cv.clientHeight * devicePixelRatio;
    if (!this.a || !this.a.wave) { this.overviewImg = null; return; }
    const off = document.createElement('canvas'); off.width = W; off.height = H; const g = off.getContext('2d');
    const wv = this.a.wave, n = wv.low.length;
    for (let x = 0; x < W; x++) {
      const f0 = Math.floor(x / W * n), f1 = Math.max(f0 + 1, Math.floor((x + 1) / W * n));
      let l = 0, m = 0, h = 0; for (let f = f0; f < f1; f++) { l = Math.max(l, wv.low[f]); m = Math.max(m, wv.mid[f]); h = Math.max(h, wv.high[f]); }
      drawCol(g, x, H, l, m, h, 1, WAVE_PAL[this.id]);
    }
    // frasi
    g.fillStyle = 'rgba(255,255,255,.12)';
    for (const ph of this.a.phrases) { const x = this.posOfBeat(ph.beat) / this.a.duration * W; g.fillRect(x, 0, 1, H); }
    this.overviewImg = off;
  }
}
// waveform a 3 bande nei colori del deck: sopra piena, sotto riflesso più tenue
const WAVE_PAL = {
  A: ['#1d5fd6', '#5aa2ff', '#e6f1ff'],
  B: ['#d9481a', '#ff9a5c', '#fff0e4'],
  C: ['#1a8a5c', '#34d08a', '#dffbed'], D: ['#a8820e', '#ffd43b', '#fff8d9'] // deck del socio in B2B
};
function drawCol(g, x, H, l, m, h, w, pal, played) {
  pal = pal || WAVE_PAL.A;
  const c = H * 0.62, r = H - c; // asse un po' sotto il centro, riflesso più corto
  const hl = l / 255, hm = m / 255, hh = h / 255;
  g.globalAlpha = played ? 0.38 : 1;
  g.fillStyle = pal[0]; g.fillRect(x, c - hl * c * 0.96, w, hl * c * 0.96);
  g.fillStyle = pal[1]; g.fillRect(x, c - hm * c * 0.74, w, hm * c * 0.74);
  g.fillStyle = pal[2]; g.fillRect(x, c - hh * c * 0.5, w, hh * c * 0.5);
  g.globalAlpha = played ? 0.16 : 0.34;
  g.fillStyle = pal[0]; g.fillRect(x, c + 1, w, hl * r * 0.9);
  g.fillStyle = pal[1]; g.fillRect(x, c + 1, w, hm * r * 0.7);
  g.globalAlpha = 1;
}
// vista della griglia con eventuale ×2/÷2 scelto dall'utente
// griglia importata (rekordbox/Engine): si usa solo se concorda con l'analisi (±3%), allineata al primo beat trovato
// griglia: fissa (firstBeat + k * beatLen) oppure dinamica per i brani dal vivo (a.beatTimes, tempo che respira)
function gPosOfBeat(a, k) {
  const bt = a.beatTimes; if (!bt || bt.length < 2) return a.firstBeat + k * a.beatLen;
  const n = bt.length; if (k <= 0) return bt[0] + k * a.beatLen; if (k >= n - 1) return bt[n - 1] + (k - n + 1) * a.beatLen;
  const i = Math.floor(k); return bt[i] + (bt[i + 1] - bt[i]) * (k - i);
}
function gBeatOf(a, p) {
  const bt = a.beatTimes; if (!bt || bt.length < 2) return (p - a.firstBeat) / a.beatLen;
  const n = bt.length; if (p <= bt[0]) return (p - bt[0]) / a.beatLen; if (p >= bt[n - 1]) return n - 1 + (p - bt[n - 1]) / a.beatLen;
  let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (bt[m] <= p) lo = m; else hi = m; }
  return lo + (p - bt[lo]) / (bt[lo + 1] - bt[lo]);
}
// valori calcolati sulla griglia di prima (drop, genere, cassa dritta): con una griglia diversa si rifanno
const FRESH = { _drop: null, _genre: null, _ff: null, _dem: null };
function baseGrid(t) {
  const a = t.a, g = t.grid; if (!a || !g || !(g.bpm > 0) || Math.abs(g.bpm / a.bpm - 1) > 0.03) return a;
  const bl = 60 / g.bpm; return Object.assign({}, a, { bpm: g.bpm, beatLen: bl, firstBeat: g.first + Math.round((a.firstBeat - g.first) / bl) * bl, imported: true, beatTimes: null }, FRESH);
}
function gridView(t) { return withParts(gridBase(t), t); }
// parti del brano (Parts): i cambi di sezione cadono sulle battute della griglia. Quando sono d'accordo fra loro (60% del peso, almeno 3)
// dicono anche dove comincia davvero la frase da 16 beat
function withParts(a, t) {
  const src = t.a && t.a.parts; if (!a || !src || !src.length) return a;
  const sec = []; for (const p of src) { const b = a.barOffset + Math.round((gBeatOf(a, p.t) - a.barOffset - 0.4) / 4) * 4; if (b > 0 && b < a.nBeats && !(sec.length && sec[sec.length - 1].beat === b)) sec.push({ beat: b, from: p.from, to: p.to, w: p.w }); }
  const v = [0, 0, 0, 0], n = [0, 0, 0, 0]; let tot = 0; for (const x of sec) { const k = ((x.beat - a.barOffset) / 4 % 4 + 4) % 4; v[k] += x.w; n[k]++; tot += x.w; }
  const k = v.indexOf(Math.max(...v)); let phraseOffset = a.phraseOffset;
  if (n[k] >= 3 && v[k] >= tot * 0.6 && ((phraseOffset - a.barOffset) / 4 % 4 + 4) % 4 !== k) { const h = [0, 0]; for (const x of sec) h[Math.floor(((x.beat - a.barOffset - k * 4) % 32 + 32) % 32 / 16)] += x.w; phraseOffset = (a.barOffset + k * 4 + (h[1] > h[0] ? 16 : 0)) % 32; }
  return Object.assign({}, a, { sec, phraseOffset, _drop: null });
}
function gridBase(t) {
  const a = baseGrid(t), f = t.bpmMult || 1;
  if (f === 1) return a;
  const sc = (k) => f > 1 ? k * 2 : Math.floor(k / 2), nBeats = Math.floor(a.nBeats * f), lb = a.lowBeats;
  return Object.assign({}, a, FRESH, {
    bpm: a.bpm * f, beatLen: a.beatLen / f, nBeats, beatTimes: null,
    // i bassi sono un valore per beat: cambiano passo insieme alla griglia
    lowBeats: lb && Uint8Array.from({ length: nBeats }, (_, k) => f > 1 ? lb[k >> 1] : Math.max(lb[k * 2], lb[k * 2 + 1] || 0)),
    barOffset: f > 1 ? (a.barOffset * 2) % 4 : 0, phraseOffset: f > 1 ? (a.phraseOffset * 2) % 32 : Math.floor(a.phraseOffset / 2),
    introEnd: sc(a.introEnd), outroStart: sc(a.outroStart), mixIn: sc(a.mixIn), lastSoundBeat: sc(a.lastSoundBeat), firstSoundBeat: sc(a.firstSoundBeat),
    phrases: a.phrases.map(p => Object.assign({}, p, { beat: sc(p.beat) }))
  });
}
function trackBpm(t) { return t.a ? t.a.bpm * (t.bpmMult || 1) : t.pv ? t.pv.bpm : 0; }
const rowData = (t) => t.a || t.pv; // dei brani del socio si sanno solo i dati da mostrare: l'analisi arriva insieme al file
function trackView(t) { return t.a ? { bpm: trackBpm(t), key: t.a.key, energy: t.a.energy } : null; }

// ======================= Libreria =======================
const lib = { tracks: [], sel: null, sort: { k: 'idx', dir: 1 }, q: '' };
let nextId = 1;
function parseName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+[-–]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: base };
}
// da dove si legge un brano: dal PC (dev '') e/o da una o più chiavette. La stessa copia su due chiavette è un brano solo.
const srcsOf = (t) => t.srcs || [{ dev: t.usb || '', file: t.file, dirs: t.dirs || [] }];
function setSrcs(t, list) { Genres.changed(); t.srcs = list.sort((x, y) => !!x.dev - !!y.dev); const s = list[0]; t.file = s.file; t.usb = s.dev || null; t.dirs = s.dirs; }
// La chiave di un brano è nome|dimensione|data, ma la data cambia quasi sempre quando un file si copia: lo stesso brano sul PC e su una chiavetta, o su
// due chiavette, ha chiavi diverse. finder() trova il brano di una chiave: prima quella esatta, poi lo stesso file con un'altra data
const finder = () => {
  const L = lib.tracks, c = finder.c; if (c && c.L === L && c.n === L.length) return c.f;
  const by = new Map(L.map(t => [t.key, t])), id = new Map(); for (const t of L) { const v = t._vid || (t._vid = Votes.id(t.key)); if (!id.has(v)) id.set(v, t); }
  const f = (k) => by.get(k) || id.get(Votes.id(k)); finder.c = { L, n: L.length, f }; return f;
};
// file di un posto nuovo (opt.usb) che in libreria ci sono già da un altro: stesso nome, stessa dimensione e stesso contenuto in un punto a metà
async function copiesOf(list, opt) {
  const dev = opt.usb || '', by = new Map(), out = new Map(), exact = new Set(lib.tracks.map(t => t.key)), bit = async (f) => new Uint8Array(await f.slice(f.size >> 1, (f.size >> 1) + 16384).arrayBuffer());
  for (const t of lib.tracks) if (!srcsOf(t).some(s => s.dev === dev)) { const v = Votes.id(t.key); if (!by.has(v)) by.set(v, t); }
  const L = by.size ? list.map(f => [f, by.get(f.name + '|' + f.size)]).filter(([f, t]) => t && !exact.has(f.name + '|' + f.size + '|' + f.lastModified)) : [];
  for (let i = 0; i < L.length; i += 12) await Promise.all(L.slice(i, i + 12).map(async ([f, t]) => { try { const [x, y] = await Promise.all([bit(f), bit(t.file)]); if (x.length === y.length && x.every((v, k) => v === y[k])) out.set(f, t); } catch (e) { /* uno dei due non si legge: restano separati */ } }));
  return out;
}
async function addFiles(files, opt = {}) {
  const list = Array.from(files).filter(f => f && f.name && AUDIO_EXT.test(f.name) && !f.name.startsWith('._')); // "._" = file di servizio che il Mac lascia sulle chiavette
  if (!list.length) { if (opt.restore) return []; toast('Nessun file audio trovato (MP3, WAV, FLAC, AIFF, M4A, OGG)'); return []; }
  const twin = await copiesOf(list, opt), added = [], known = new Map(lib.tracks.map(t => [t.key, t])), all = new Set(lib.tracks), dev = opt.usb || '', woke = [];
  for (const f of list) {
    const key = f.name + '|' + f.size + '|' + f.lastModified;
    const dir = dirOf(f, opt), tw = twin.get(f), old = known.get(key) || (tw && all.has(tw) ? tw : null);
    if (old) { // stesso file già in libreria: si aggiunge solo il posto in cui sta (un'altra chiavetta, un'altra cartella)
      const L = srcsOf(old), have = L.find(x => x.dev === dev), src = have || { dev, file: f, dirs: [], key }; if (dev) src.file = f;
      const more = [].concat(dir || []).filter(d => !src.dirs.includes(d)); src.dirs.push(...more);
      setSrcs(old, have ? L : [...L, src]);
      if (!dev && !opt.restore) { if (!have) DB.put('files', key, { file: f, added: Date.now(), dirs: src.dirs }); else if (more.length) DB.get('files', key).then(r => r && DB.put('files', key, Object.assign(r, { dirs: src.dirs }))); }
      if (old.lazy && !(opt.lazy && opt.lazy.has(f))) woke.push(old);
      continue;
    }
    const pn = parseName(f.name);
    const t = { id: nextId++, key, file: f, name: f.name, title: pn.title, artist: pn.artist, status: 'in coda', a: null, bpmMult: 1, hot: null, usb: opt.usb || null, dirs: [].concat(dir || []), added: opt.usb ? f.lastModified : (opt.added && opt.added.get(f)) || Date.now(), got: opt.got || (opt.gots && opt.gots.get(f)) || 0 };   // got = numero dell'amico che me l'ha mandato
    setSrcs(t, srcsOf(t)); t.srcs[0].key = key;
    if (opt.lazy && opt.lazy.has(f)) { t.lazy = true; t.status = 'da analizzare'; }
    lib.tracks.push(t); added.push(t); known.set(key, t);
    if (!opt.restore && !opt.usb) DB.put('files', key, { file: f, added: Date.now(), dirs: t.dirs, ...(t.got && { got: t.got }) }).then(r => { if (r === null) toast('Spazio del browser pieno: il brano resta solo fino alla chiusura'); });
  }
  if (added.length && Playlists.list.some(p => p.keys.some(k => k.startsWith('rb-missing|')))) {
    const m = new Map(added.map(t => [fileKey(t.name), t.key]));
    for (const p of Playlists.list) if (!dev || !p.dev || p.dev === dev) p.keys = p.keys.map(k => (k.startsWith('rb-missing|') && m.get(fileKey(k.slice(11)))) || k); // le playlist di una chiavetta non prendono i brani dell'altra
    Playlists.save(); Playlists.renderSide();
  }
  if (!opt.restore && !opt.usb && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  renderLibrary();
  if (added.some(t => t.dirs.length)) Playlists.renderSide();
  // a gruppi: uno alla volta la tabella si ridisegnava per ogni brano e con centinaia di brani l'apertura durava parecchi secondi
  const prep = [...added.filter(t => !t.lazy), ...woke];
  for (let i = 0, n = 30; i < prep.length; i += n, n = 150) await Promise.all(prep.slice(i, i + n).map(prepTrack)); // prima quelli che si vedono
  updateCounts();
  if (!opt.restore && !opt.quiet) toast(!added.length ? 'Già in libreria' : (added.length === 1 ? '1 brano aggiunto (resta' : added.length + ' brani aggiunti (restano') + ' in libreria anche dopo la chiusura)');
  return added;
}
// cue e analisi già salvati per un brano, anche quando era lo stesso file con un'altra data (copiato su una chiavetta nuova). I WAV no: due esportazioni
// diverse possono avere lo stesso nome e la stessa dimensione
async function saved(st, t) {
  const v = await DB.get(st, t.key); if (v != null || /\.(wav|aiff?)$/i.test(t.name)) return v;
  const m = await (saved[st] || (saved[st] = DB.keys(st).then(L => { const m = new Map(); for (const k of L || []) if (typeof k === 'string' && k.includes('|')) m.set(Votes.id(k), k); return m; }))), k = m.get(Votes.id(t.key));
  const x = k && k !== t.key ? await DB.get(st, k) : null; if (x != null) DB.put(st, t.key, x); return x;
}
// tag, cue salvati e analisi di un brano. I brani della chiavetta fuori dalle playlist (lazy) passano di qui solo quando servono.
async function prepTrack(t) {
  t.lazy = false; await Backup.adopt(t);
  Tags.read(t).then(tags => { if (tags.title) t.title = tags.title; if (tags.artist) t.artist = tags.artist; if (tags.title || tags.artist) lib.named = (lib.named || 0) + 1; renderRow(t); return Smart.tag(t, tags); });
  const meta = await saved('meta', t);
  if (meta) { t.bpmMult = meta.bpmMult || 1; t.hot = meta.hot || null; t.cue = meta.cue != null ? meta.cue : null; t.grid = meta.grid || null; if (meta.gm) t.gm = meta.gm; if (meta.genre) Smart.outside(t, meta.genre); }
  Quality.read(t); const cached = await saved('ana', t);
  if (cached && cached.version === 8 && (cached.minBpm || 80) === +$('#bpmRange').value) { t.a = cached; t.status = 'pronto'; renderRow(t); Playlists.analyzed(t); }
  else Analyzer.enqueue(t);
}
// cambia quando cambiano i brani o i loro titoli (che arrivano dai tag un attimo dopo): chi si ricorda un abbinamento per titolo lo rifà
const libSign = () => lib.tracks.length + ':' + (lib.tracks.length ? lib.tracks[lib.tracks.length - 1].id : 0) + ':' + (lib.named || 0);
async function wake(list) { for (const t of list) if (t.lazy) await prepTrack(t); }
// cartella da cui arriva un file: chiavetta (opt.dirs), "Aggiungi una cartella" (webkitRelativePath) o trascinamento
function dirOf(f, opt) {
  if (opt.dirs && opt.dirs.has(f)) return opt.dirs.get(f);
  const p = f.webkitRelativePath || ''; return p.includes('/') ? p.slice(0, p.lastIndexOf('/')) : '';
}
async function restoreLibrary() {
  const rows = await DB.all('files');
  if (!rows || !rows.length) return;
  rows.sort((a, b) => (a.added || 0) - (b.added || 0));
  const dirs = new Map(), when = new Map(), gots = new Map();
  const files = rows.map(r => { const f = r.file; if (!f) return null; const x = f.name ? f : new File([f], r.name || 'brano', { type: f.type }); dirs.set(x, r.dirs || []); when.set(x, r.added); if (r.got) gots.set(x, r.got); return x; });
  const added = await addFiles(files, { restore: true, dirs, added: when, gots });
  if (added.length) toast(added.length === 1 ? '1 brano ripristinato dalla tua libreria' : added.length + ' brani ripristinati dalla tua libreria');
}
function removeTrack(t) {
  if (decks.A.track === t || decks.B.track === t) { toast('Il brano è su un deck: scaricalo prima'); return; }
  if (t.cover) { try { URL.revokeObjectURL(t.cover); } catch (e) { } t.cover = undefined; }
  lib.tracks = lib.tracks.filter(x => x !== t); for (const k of new Set([t.key, ...srcsOf(t).filter(s => !s.dev && s.key).map(s => s.key)])) DB.del('files', k); VoiceDB.del(t.key);
  Automix.queue = Automix.queue.filter(x => x !== t); Automix.renderQueue && Automix.renderQueue();
  if (lib.sel === t) lib.sel = null;
  Playlists.renderSide(); renderLibrary(); updateCounts(); toast('Brano tolto dalla libreria');
}
// ======================= Playlist e cartelle =======================
// Salvate in IndexedDB per "chiave brano" (nome|dimensione|data), così restano anche dopo il ricaricamento.
// Playlist (list) e cartelle (folders) hanno `parent` = id di chi le contiene, `ord` = posizione, `src` = da dove arrivano
// e `dev` = nome della chiavetta. Quelle della chiavetta sono una copia fedele: si rileggono a ogni collegamento e non si modificano.
// Le cartelle vere (PC e chiavetta) non si salvano: si ricavano da t.dirs dei brani.
const Playlists = {
  list: [], folders: [], active: null, seq: 1, open: new Set(), _dirs: new Map(),
  SRC: { engine: 'Engine DJ', rekordbox: 'rekordbox', serato: 'Serato' },
  async load() {
    const v = await DB.get('meta', '__playlists');
    if (v && v.list) {
      this.list = v.list; this.folders = v.folders || []; this.seq = v.seq || (Math.max(0, ...this.nodes().map(p => p.id)) + 1); this.active = v.active || null;
      if (!v.folders) this.migrate();
    }
    try { this.open = new Set(JSON.parse(localStorage.getItem('mmTree')) || []); } catch (e) { }
    this.renderSide();
  },
  // versioni vecchie: le cartelle erano scritte nel nome ("Serate / Sabato")
  migrate() {
    const at = new Map();
    for (const p of this.list) {
      if (!this.SRC[p.src] || !p.name.includes(' / ')) continue;
      const parts = p.name.split(' / '); let parent = null, path = p.src;
      for (const n of parts.slice(0, -1)) {
        path += '\n' + n;
        if (!at.has(path)) { const f = { id: this.seq++, name: n, parent, src: p.src, dev: '', ord: p.id, folder: true }; this.folders.push(f); at.set(path, f); }
        parent = at.get(path).id;
      }
      p.name = parts[parts.length - 1]; p.parent = parent;
    }
    this.save();
  },
  save() { Genres.changed(); DB.put('meta', '__playlists', { list: this.list, folders: this.folders, seq: this.seq, active: this.active }); },
  nodes() { return this.folders.concat(this.list); },
  byId(id) { return this.list.find(p => p.id === +id); },
  folderById(id) { return this.folders.find(p => p.id === +id); },
  node(id) { return id == null ? null : this.byId(id) || this.folderById(id); },
  viewOf(n) { return n.all ? 'all' : n.gen ? `gen:${n.gen}|${n.base}` : n.path != null ? 'dir:' + n.dev + '|' + n.path : (n.folder ? 'fd:' : 'pl:') + n.id; },
  atView(v) {
    if (!v) return null;
    if (v.startsWith('pl:')) return this.byId(v.slice(3)) || null;
    if (v.startsWith('fd:')) return this.folderById(v.slice(3)) || null;
    if (v.startsWith('dir:')) return this._dirs.get(v) || null;
    if (v.startsWith('gen:')) return Genres.node(v);
    return null;
  },
  // "Tutti i brani" si usa come una playlist: stesse scelte di ordine e stesso Automix, ma non si modifica
  ALL: { id: 'all', name: 'Tutti i brani', all: true },
  viewNode(v) { return !v || v === 'all' ? this.ALL : this.atView(v); },
  // tre gruppi di origine: '' = create qui (anche m3u, VirtualDJ, storico), altrimenti "engine|CHIAVETTA"
  group(p) { return this.SRC[p.src] ? p.src + '|' + (p.dev || '') : ''; },
  own(p) { return !!p && p.path == null && !this.group(p); },
  editable(p) { return !!p && p.path == null && !p.folder && !p.dev && !p.smart; },
  kids(n) {
    if (n.path != null) return n.sub;
    return this.nodes().filter(x => x.parent === n.id).sort((x, y) => this.pos(x) - this.pos(y));
  },
  pos(p) { return p.ord != null ? p.ord : p.id; },
  roots(group) { const ids = new Set(this.nodes().map(n => n.id)); return this.nodes().filter(n => this.group(n) === group && (n.parent == null || !ids.has(n.parent))).sort((x, y) => this.pos(x) - this.pos(y)); },
  up(n) { return n.path != null ? (n.up ? this._dirs.get(n.up) : null) : this.node(n.parent); },
  trail(n) { const out = []; let x = n, g = 0; while (x && g++ < 40) { out.unshift(x); x = this.up(x); } return out; },
  within(n, box) { return this.trail(n).includes(box); },
  create(name, keys = [], src = '', parent = null) {
    const id = this.seq++, p = { id, name: (name || 'Playlist ' + (this.list.length + 1)).trim(), keys: keys.slice(), src, parent, ord: id };
    this.list.push(p); this.active = p.id; this.save(); this.renderSide(); return p;
  },
  createFolder(name, parent = null) {
    const id = this.seq++, f = { id, name: (name || '').trim() || 'Nuova cartella', parent, src: '', ord: id, folder: true };
    this.folders.push(f); this.save(); this.renderSide(); return f;
  },
  // cartella "mia" in cui nascono le nuove playlist: quella aperta, o quella che contiene la playlist aperta
  place() { const n = this.atView(lib.view); if (!this.own(n)) return null; return n.folder ? n.id : (n.parent == null ? null : n.parent); },
  // playlist che riceve i brani con +P: l'ultima aperta, mai una della chiavetta
  target() { const a = this.byId(this.active); return (this.editable(a) && a) || this.list.filter(p => this.editable(p)).pop() || this.create('La mia playlist'); },
  // ordina un elenco {id, parent, name}: prima le cartelle, poi per nome (per chi non salva un ordine, come Serato)
  sortTree(items) { const par = new Set(items.map(i => i.parent)); return items.sort((x, y) => (par.has(y.id) - par.has(x.id)) || x.name.localeCompare(y.name, 'it', { numeric: true, sensitivity: 'base' })); },
  // struttura di un altro software DJ. items = [{id, parent, name, folder, keys}], fratelli già nell'ordine giusto.
  // Chi ha lo stesso percorso di prima tiene il suo id: vista aperta e cartelle aperte non cambiano.
  importTree(src, dev, items) {
    const sid = new Set(items.map(i => i.id)), byPar = new Map();
    for (const i of items) { const p = i.parent != null && sid.has(i.parent) && i.parent !== i.id ? i.parent : null; if (!byPar.has(p)) byPar.set(p, []); byPar.get(p).push(i); }
    const pathOf = (n) => (n.folder ? 'f' : 'p') + this.trail(n).map(x => x.name).join('\n');
    const mine = this.nodes().filter(n => n.src === src && ((n.dev || '') === dev || (dev && !n.dev))), old = new Map();
    for (const n of mine) { const k = pathOf(n); if (!old.has(k)) old.set(k, []); old.get(k)[(n.dev || '') === dev ? 'unshift' : 'push'](n); }
    const all = new Map(); for (const n of mine) { const k = pathOf(n); if (!all.has(k)) all.set(k, []); all.get(k).push(n); }
    const folders = [], lists = [], seen = new Set(), paths = new Set(); let ord = 0;
    const add = (par, parent, path) => {
      for (const i of byPar.get(par) || []) {
        if (seen.has(i.id)) continue; seen.add(i.id);
        const name = String(i.name || '').trim() || 'Senza nome', full = path ? path + '\n' + name : name, k = (i.folder ? 'f' : 'p') + full, was = (old.get(k) || []).shift();
        paths.add(k);
        const n = { id: was ? was.id : this.seq++, name, parent, src, dev, ord: ord++ };
        if (i.folder) { n.folder = true; folders.push(n); } else { n.keys = [...new Set(i.keys)]; lists.push(n); }
        add(i.id, n.id, full);
      }
    };
    add(null, null, '');
    for (const i of items) if (!seen.has(i.id)) { byPar.set(null, [i]); add(null, null, ''); } // cartelle che si contengono a vicenda (database rovinato)
    // dalla chiavetta: copia fedele, quello che non c'è più sparisce. Da file: si aggiorna solo quello che c'è nel file.
    const drop = new Set(); for (const [k, ns] of all) for (const n of ns) if (paths.has(k) || (dev && (n.dev || '') === dev)) drop.add(n);
    const keep = (n) => !drop.has(n);
    this.folders = this.folders.filter(keep).concat(folders); this.list = this.list.filter(keep).concat(lists);
    const live = new Set(this.nodes().map(n => n.id)); for (const n of this.nodes()) if (n.parent != null && !live.has(n.parent)) n.parent = null;
    // cartelle importate da file rimaste vuote dopo il passaggio alla chiavetta
    if (dev) { let gone; do { gone = this.folders.filter(f => f.src === src && !f.dev && !this.nodes().some(n => n.parent === f.id)); this.folders = this.folders.filter(f => !gone.includes(f)); } while (gone.length); }
    if (this.active && !this.byId(this.active)) this.active = null;
    this.save(); if (/^(pl|fd):/.test(lib.view || '') && !this.atView(lib.view)) setLibView('all');
  },
  rename(p, name) { if (name && name.trim()) { p.name = name.trim(); this.save(); this.renderSide(); updateLibHeader(); } },
  remove(p) {
    const gone = new Set([p.id]);
    if (this.own(p)) { for (const k of this.kids(p)) k.parent = p.parent == null ? null : p.parent; } // cartella mia: il contenuto sale di un livello
    else for (const n of this.nodes()) if (this.within(n, p)) gone.add(n.id);
    this.drop(gone);
  },
  removeGroup(g) { g = g.split('\n'); this.drop(new Set(this.nodes().filter(n => g.includes(this.group(n))).map(n => n.id))); },
  drop(ids) {
    this.list = this.list.filter(x => !ids.has(x.id)); this.folders = this.folders.filter(x => !ids.has(x.id));
    if (ids.has(this.active)) this.active = null;
    this.save(); if (/^(pl|fd):/.test(lib.view || '') && !this.atView(lib.view)) setLibView('all'); this.renderSide(); updateLibHeader();
  },
  moveTo(n, folder) {
    if (!this.own(n) || (folder && (!folder.folder || !this.own(folder) || this.within(folder, n)))) return;
    n.parent = folder ? folder.id : null; n.ord = this.seq++; if (folder) this.setOpen('fd:' + folder.id, true);
    this.save(); this.renderSide(); updateLibHeader();
  },
  // copia modificabile tra le mie playlist (cartelle comprese)
  copyToOwn(n, parent = null) {
    if (!n.folder && n.path == null && !this.kids(n).length) return this.create(n.name + (n.smart ? ' (copia)' : ''), this.keysOf(n), '', parent);
    const kids = this.kids(n), keys = n.path != null ? n.items.map(t => t.key) : n.keys || [];
    if (!kids.length) return this.create(n.name, keys, '', parent);
    const f = this.createFolder(n.name, parent);
    if (keys.length) this.create(n.name, keys, '', f.id);
    for (const k of kids) this.copyToOwn(k, f.id);
    return f;
  },
  addTrack(p, t) {
    if (!p || !t) return;
    if (!this.editable(p)) { toast(p.smart ? 'Questa playlist si riempie da sola: cambia le regole' : 'È una playlist della chiavetta: copiala tra le tue per modificarla'); return; }
    if (this.has(p, t)) { toast('Già in "' + p.name + '"'); return; }
    p.keys.push(t.key); this.active = p.id; this.save(); this.renderSide(); if (lib.view === 'pl:' + p.id) { updateLibHeader(); renderLibrary(); } toast('Aggiunto a "' + p.name + '"');
  },
  has(p, t) { const f = finder(); return p.keys.some(k => f(k) === t); },
  removeTrack(p, t) { if (!this.editable(p)) return; const f = finder(); p.keys = p.keys.filter(k => k !== t.key && f(k) !== t); this.save(); this.renderSide(); updateLibHeader(); renderLibrary(); },
  move(p, t, d) { if (!this.editable(p)) return; const f = finder(), i = p.keys.findIndex(k => f(k) === t), j = i < 0 ? -1 : (() => { let k = i + d; while (k >= 0 && k < p.keys.length && !f(p.keys[k])) k += d; return k; })(); if (i < 0 || j < 0 || j >= p.keys.length) return; p.keys.splice(j, 0, p.keys.splice(i, 1)[0]); /* i brani che mancano non si vedono: si scavalcano */ lib.order = 'pl'; lib.sort = { k: 'idx', dir: 1 }; this.save(); updateLibHeader(); renderLibrary(); },
  // chiavi dei brani: una cartella contiene i brani di tutte le sue playlist, nell'ordine in cui si vedono
  keysOf(p) {
    if (p.smart) return Smart.keys(p);
    if (!p.folder) return p.keys;
    const out = new Set(), walk = (n, g) => { for (const k of n.smart ? Smart.keys(n) : n.keys || []) out.add(k); if (g < 40) for (const c of this.kids(n)) walk(c, g + 1); };
    walk(p, 0); return [...out];
  },
  tracks(p) {
    if (p.fixed) return p.fixed;
    if (p.all) return Usb.pool();
    if (p.path != null) { const out = new Set(), walk = (n) => { n.items.forEach(t => out.add(t)); n.sub.forEach(walk); }; walk(p); return [...out]; }
    return [...new Set(this.keysOf(p).map(finder()))].filter(Boolean);
  },
  missing(p) { if (p.all || p.path != null) return 0; const f = finder(); return this.keysOf(p).filter(k => !f(k)).length; },
  // brani nell'ordine mostrato in tabella (playlist, compatibilità o colonna cliccata): è lo stesso ordine in cui parte l'Automix
  shown(p) {
    let arr = this.tracks(p);
    if (lib.order === 'compat') arr = this.compat(p, arr);
    else if (lib.sort.k !== 'idx') arr = sortTracks(arr, lib.sort.k, lib.sort.dir);
    lib.pos = this.free(p) && !Usb.split ? null : new Map(arr.map((t, i) => [t.id, i + 1])); return arr;
  },
  // l'ordine per compatibilità resta fermo finché la vista è aperta: si calcola quando lo si sceglie, quando cambiano i brani
  // della playlist e una volta sola quando finiscono le loro analisi. Così la lista non si muove mentre la si legge.
  // Con tanti brani il conto si fa a pezzi, per non bloccare lo schermo: intanto resta l'ordine di prima.
  compat(p, arr) {
    const f = this._fix, sig = this.viewOf(p) + '|' + arr.map(t => t.id).join(), same = f && f.sig === sig;
    if (same && !(f.dirty && !this.waiting(arr, p))) return f.arr.slice();
    const cur = Automix.on && Automix.lead && Automix.lead.track, rest = arr.filter(t => t !== cur && t.status !== 'errore'), start = cur && cur.a ? cur : null;
    if (rest.length > 400) { if (!this._job || this._job.sig !== sig) this.compatJob(sig, rest, start); return same ? f.arr.slice() : arr; }
    this._job = null; this._fix = { sig, dirty: false, arr: Automix.orderByCompat(rest, start) };
    return this._fix.arr.slice();
  },
  compatJob(sig, list, start) {
    const job = this._job = { sig, dirty: false }, view = lib.view;
    job.done = (async () => {
      await new Promise(r => setTimeout(r, 0));
      const it = Automix.compatSteps(list, start); let x;
      do { const t0 = performance.now(); do x = it.next(); while (!x.done && performance.now() - t0 < 10); await new Promise(r => setTimeout(r, 0)); }
      while (!x.done && this._job === job && lib.view === view && lib.order === 'compat');
      if (this._job !== job) return;
      this._job = null; if (!x.done || lib.view !== view || lib.order !== 'compat') return;
      this._fix = { sig, dirty: job.dirty, arr: x.value }; updateLibHeader(); renderLibrary(true);
    })();
  },
  waiting(arr, p) { return arr.filter(t => !t.a && t.status !== 'errore' && !(p && p.all && t.lazy)).length; }, // in "Tutti i brani" quelli della chiavetta mai aperti non si aspettano
  // "Tutti i brani" senza un ordine scelto: l'Automix sceglie da solo ogni brano dopo
  free(p) { return !!p.all && lib.order !== 'compat' && lib.sort.k === 'idx'; },
  // analisi di un brano finita: cambia solo il contatore; la tabella si riordina una volta, quando non ne manca nessuno.
  // Vale per la compatibilità e per le colonne che dipendono dall'analisi (BPM, tonalità, energia, durata).
  analyzed(t) {
    Genres.soon();
    const cp = lib.order === 'compat', p = this.viewNode(lib.view);
    if (!(cp ? p && (this._fix || this._job) : ANA_SORT.has(lib.sort.k))) return;
    const tr = p ? this.tracks(p) : lib.tracks; if (!tr.includes(t)) return;
    if (cp) for (const x of [this._fix, this._job]) if (x) x.dirty = true;
    const n = this.waiting(tr, p || this.ALL), h = p && $('#plBar .wait'); if (h) { h.textContent = this.waitText(n); h.title = this.waitTip(n); h.hidden = !n; }
    if (n) return;
    const old = LibRows.arr.map(x => x.id), now = libFiltered();
    if (now.length !== old.length || now.some((x, i) => x.id !== old[i])) renderLibrary(true);
  },
  waitText(n) { return `${n} in analisi`; },
  waitTip(n) { return n === 1 ? '1 brano ancora in analisi: l\'ordine si completa quando finisce' : `${n} brani ancora in analisi: l'ordine si completa una volta sola, quando finiscono`; },

  // ---------- cartelle vere, ricavate dai brani ----------
  buildDirs() {
    const m = new Map(), roots = new Map();
    const at = (dev, path) => {
      const id = 'dir:' + dev + '|' + path; if (m.has(id)) return m.get(id);
      const i = path.lastIndexOf('/'), n = { dev, path, name: path.slice(i + 1), folder: true, sub: [], items: [], up: null }; m.set(id, n);
      if (i > 0) { const p = at(dev, path.slice(0, i)); n.up = 'dir:' + dev + '|' + p.path; p.sub.push(n); }
      else { if (!roots.has(dev)) roots.set(dev, []); roots.get(dev).push(n); }
      return n;
    };
    for (const t of lib.tracks) for (const s of srcsOf(t)) for (const d of s.dirs) if (d) at(s.dev, d).items.push(t);
    const byName = (x, y) => x.name.localeCompare(y.name, 'it', { numeric: true, sensitivity: 'base' });
    for (const n of m.values()) { n.sub.sort(byName); n.items.sort(byName); }
    for (const r of roots.values()) r.sort(byName);
    this._dirs = m; return roots;
  },

  // ---------- albero nella barra laterale ----------
  IC: {
    pl: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 6h12M4 12h12M4 18h8"/><circle cx="18" cy="17" r="2.5"/><path d="M20.5 17V8"/></svg>',
    fd: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>',
    ch: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="m9 6 6 6-6 6"/></svg>',
    x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M6 6l12 12M18 6 6 18"/></svg>'
  },
  // le chiavette partono aperte, tutto il resto chiuso: una chiavetta chiusa dal DJ si ricorda come "!usb:NOME"
  isOpen(v) { return /^usb:/.test(v) ? !this.open.has('!' + v) : this.open.has(v); },
  turn(v, on) { if (/^usb:/.test(v)) this.setOpen('!' + v, !on); else this.setOpen(v, on); },
  setOpen(k, on) { if (on) this.open.add(k); else this.open.delete(k); try { localStorage.setItem('mmTree', JSON.stringify([...this.open].slice(-400))); } catch (e) { } },
  rowHtml(n, depth) {
    const v = this.viewOf(n), kids = this.kids(n), op = this.open.has(v), own = this.own(n);
    const cnt = n.path != null ? this.tracks(n).length : this.keysOf(n).length;
    return `<button data-lv="${escapeHtml(v)}" ${n.path == null && !n.folder && !n.smart ? `data-pl="${n.id}"` : ''} ${own ? `data-node="${n.id}" draggable="true"` : ''} ${kids.length ? `aria-expanded="${op}"` : ''} class="tn${lib.view === v ? ' on' : ''}" style="--d:${depth}" title="${escapeHtml(n.name)}">` +
      `<span class="tw${kids.length ? '' : ' none'}"${kids.length ? ' data-tw="1"' : ''}>${kids.length ? this.IC.ch : ''}</span>${n.folder || kids.length ? this.IC.fd : n.smart ? Smart.IC : this.IC.pl}<span class="tnm">${escapeHtml(n.name)}</span><span class="cnt">${cnt || ''}</span></button>` +
      (op ? kids.map(k => this.rowHtml(k, depth + 1)).join('') : '');
  },
  // programmi con playlist su una chiavetta. Il primo si vede da solo, senza nominarlo; gli altri solo se hanno playlist diverse (spesso sono le stesse, scritte due volte)
  sources(dev) {
    const gs = ['engine', 'rekordbox', 'serato'].map(s => s + '|' + dev).filter(g => this.nodes().some(n => this.group(n) === g)); if (gs.length < 2) return gs;
    const sig = (g) => this.nodes().filter(n => !n.folder && n.keys && n.keys.length && this.group(n) === g).map(n => this.trail(n).map(x => x.name).join('\n') + '\n' + n.keys.slice().sort().join('|')), seen = new Set(sig(gs[0]));
    return gs.filter((g, i) => { if (!i) return true; const L = sig(g), neu = L.some(x => !seen.has(x)); L.forEach(x => seen.add(x)); return neu; });
  },
  groupHtml(key, label, rows, depth, off, extra = '') {
    const op = this.open.has(key) || (!this.open.has('!' + key) && ((key === 'gd:' && !Usb.devs.length) || key.endsWith('|')));
    return `<div class="tgr${off ? ' off' : ''}"><button class="tn tg" data-tg="${escapeHtml(key)}" aria-expanded="${op}" style="--d:${depth}"><span class="tw">${this.IC.ch}</span><span class="tnm">${escapeHtml(label)}</span>${off ? '<span class="cnt">scollegata</span>' : ''}</button>${extra}</div>` + (op ? rows(depth + 1) : '');
  },
  renderSide() {
    const el = $('#plList'); if (!el) return;
    const roots = this.buildDirs(), tree = (ns, d) => ns.map(n => this.rowHtml(n, d)).join('');
    const groups = [...new Set(this.nodes().map(n => this.group(n)))].filter(Boolean), label = (g) => this.SRC[g.split('|')[0]];
    const rm = (g) => `<button class="ib" data-gdel="${escapeHtml(g)}" title="Togli da MixMafia (i brani restano)" aria-label="Togli">${this.IC.x}</button>`;
    // una sezione sola per le playlist: le mie, quelle importate da file, poi ogni chiavetta col suo nome e le sue playlist subito sotto
    const on = Usb.devs.map(d => d.name), devs = [...new Set([...on, ...groups.map(g => g.slice(g.indexOf('|') + 1)).filter(Boolean)])], files = groups.filter(g => g.endsWith('|'));
    el.innerHTML = (devs.length || files.length ? '<div class="plsub">Le mie</div>' : '') + (tree(this.roots(''), 0) || '<div class="hint">Creane una con +</div>') +
      files.map(g => this.groupHtml('g:' + g, 'Importate da ' + label(g), (d) => tree(this.roots(g), d), 0, false, rm(g))).join('');
    $('#usbTree').innerHTML = devs.map(dev => {
      const gs = this.sources(dev), body = () => gs.map((g, i) => (i ? this.groupHtml('g:' + g, 'Altre in ' + label(g), (x) => tree(this.roots(g), x), 1) : tree(this.roots(g), 1))).join('');
      if (!on.includes(dev)) return this.groupHtml('off:' + dev, dev, body, 0, true, rm(groups.filter(g => g.slice(g.indexOf('|') + 1) === dev).join('\n')));
      const fs = Usb.get(dev); return `<div class="stick">${Usb.rowHtml(fs)}${this.isOpen('usb:' + dev) ? `<div class="stin">${Usb.noteHtml(fs)}${body()}</div>` : ''}</div>`;
    }).join('');
    // i file come stanno davvero sul disco: PC e chiavette, in una sezione a parte
    const dirs = ['', ...on].filter(d => roots.get(d)); $('#dirHead').hidden = !dirs.length;
    $('#dirTree').innerHTML = dirs.map(d => this.groupHtml('gd:' + d, d || 'PC', (x) => tree(roots.get(d), x), 0)).join('');
    Jam.side();
  },
  // apre nell'albero tutto il percorso fino alla vista scelta
  reveal(n) { for (const x of this.trail(n).slice(0, -1)) this.setOpen(this.viewOf(x), true); const g = n.gen ? '' : n.path != null ? 'gd:' + n.dev : this.group(n) ? 'g:' + this.group(n) : ''; if (g) { this.setOpen('!' + g, false); this.setOpen(g, true); } if (n.dev) this.turn('usb:' + n.dev, true); },
  bind() {
    const nav = $('#sideNav');
    nav.addEventListener('click', (e) => {
      const gd = e.target.closest('[data-gdel]');
      if (gd) { if (!gd.dataset.sure) { gd.dataset.sure = 1; gd.classList.add('arm'); toast('Clicca di nuovo per togliere queste playlist da MixMafia'); setTimeout(() => { delete gd.dataset.sure; gd.classList.remove('arm'); }, 3000); } else this.removeGroup(gd.dataset.gdel); return; }
      const g = e.target.closest('[data-tg]');
      if (g) { const k = g.dataset.tg, op = g.getAttribute('aria-expanded') === 'true'; this.setOpen(k, !op); this.setOpen('!' + k, op); this.renderSide(); return; }
      const b = e.target.closest('[data-lv]'); if (!b) return;
      const v = b.dataset.lv, tw = e.target.closest('[data-tw]');
      if (tw || (b.hasAttribute('aria-expanded') && lib.view === v)) { this.turn(v, !this.isOpen(v)); this.renderSide(); return; }
      if (b.hasAttribute('aria-expanded')) this.turn(v, true);
      setLibView(v);
    });
    // trascinare: un brano su una playlist, una playlist o cartella dentro una cartella (o sul titolo "Playlist" per tirarla fuori)
    const el = $('#plList'), head = $('#plHead'), clear = () => $$('#sideNav .drag').forEach(x => x.classList.remove('drag'));
    el.addEventListener('dragstart', (e) => { const b = e.target.closest('[data-node]'); if (b) { e.dataTransfer.setData('text/x-node', b.dataset.node); e.dataTransfer.effectAllowed = 'move'; } });
    const spot = (e) => {
      const isNode = e.dataTransfer.types.includes('text/x-node');
      if (!isNode && !e.dataTransfer.types.includes('text/x-track')) return null;
      const b = e.target.closest('.tn');
      if (!isNode) return b && b.dataset.pl ? b : null;
      return e.target.closest('#plHead') || (b && (b.dataset.lv || '').startsWith('fd:') && b.dataset.node ? b : null);
    };
    for (const z of [el, head, $('#usbTree')]) {
      z.addEventListener('dragover', (e) => { const b = spot(e); clear(); if (b) { e.preventDefault(); b.classList.add('drag'); } });
      z.addEventListener('dragleave', clear); z.addEventListener('dragend', clear);
      z.addEventListener('drop', (e) => {
        const b = spot(e); clear(); if (!b) return; e.preventDefault(); e.stopPropagation();
        const n = e.dataTransfer.getData('text/x-node');
        if (n) this.moveTo(this.node(n), b === head ? null : this.folderById(b.dataset.node));
        else { const t = byId(e.dataTransfer.getData('text/x-track')); if (t) this.addTrack(this.byId(b.dataset.pl), t); }
      });
    }
    // nuova playlist / nuova cartella
    const inp = $('#plNewName'); let what = 'pl';
    const ask = (w) => { what = w; inp.placeholder = w === 'pl' ? 'Nome playlist e Invio' : 'Nome cartella e Invio'; inp.hidden = false; inp.value = ''; inp.focus(); };
    $('#plNew').onclick = () => ask('pl'); $('#fdNew').onclick = () => ask('fd');
    inp.onkeydown = (e) => {
      e.stopPropagation(); if (e.key === 'Escape') inp.hidden = true; if (e.key !== 'Enter') return;
      const at = this.place(), n = what === 'pl' ? this.create(inp.value, [], '', at) : this.createFolder(inp.value, at); inp.hidden = true;
      this.reveal(n); setLibView(this.viewOf(n)); this.renderSide(); toast(what === 'pl' ? 'Playlist creata: trascinaci i brani o usa +P' : 'Cartella creata: trascinaci dentro le playlist');
    };
    inp.onblur = () => { inp.hidden = true; };
    // barra sopra la tabella
    const bar = $('#plBar');
    bar.addEventListener('click', (e) => {
      const go = e.target.closest('[data-go]'); if (go) { this.goTo(go.dataset.go); return; }
      const b = e.target.closest('[data-pla]'), a = b && b.dataset.pla, p = this.viewNode(lib.view); if (!a || !p) return;
      if (a === 'rules') { Smart.open(p); return; }
      if (a === 'subs') { AutomixUI.pop(b, 'Cartelle e playlist qui dentro', this.kids(p).map(k => [this.viewOf(k), k.name]), null, (v) => this.goTo(v)); return; }
      if (a === 'pl' || a === 'compat') { lib.order = a; lib.sort = { k: 'idx', dir: 1 }; this._fix = this._job = null; renderLibrary(); updateLibHeader(); if (a === 'compat') this.wakeView(p); }
      else if (a === 'bpm') { sortLib('bpm'); this.wakeView(p); }
      else if (a === 'play' && this.free(p)) this.playFree();
      else if (a === 'play') this.whenOrdered(() => this.play({ name: p.name + (lib.order === 'compat' ? ' (per compatibilità)' : lib.sort.k === 'bpm' ? ` (per BPM ${lib.sort.dir > 0 ? 'crescente' : 'decrescente'})` : ''), all: p.all, fixed: this.shown(p).filter(t => !p.all || !t.lazy) }, true));
      else if (a === 'queue') this.whenOrdered(() => { const tr = this.shown(p); wake(tr); Automix.addMany(tr); toast(brani(tr.length) + ' in coda Automix'); });
      else if (a === 'copy') { const n = this.copyToOwn(p); this.reveal(n); setLibView(this.viewOf(n)); this.renderSide(); toast(p.smart ? 'Copia fissa creata: questa non cambia da sola' : 'Copiata tra le tue playlist: ora puoi modificarla'); }
      else if (a === 'del') { if (b.dataset.sure) this.remove(p); else { b.dataset.sure = 1; b.textContent = 'Conferma'; } }
    });
    bar.addEventListener('dblclick', (e) => {
      const n = e.target.closest('.plname'), p = this.atView(lib.view); if (!n || !p || p.path != null || p.dev) return;
      const i = document.createElement('input'); i.value = p.name; i.className = 'plrename'; n.replaceWith(i); i.focus(); i.select();
      const done = () => { this.rename(p, i.value); updateLibHeader(); };
      i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(); if (ev.key === 'Escape') { i.onblur = null; updateLibHeader(); } }; i.onblur = done;
    });
  },
  goTo(v) { const n = this.atView(v); if (n) { this.reveal(n); this.setOpen(v, true); setLibView(v); this.renderSide(); } },
  // analizza i brani della vista aperta non ancora analizzati (quelli delle cartelle della chiavetta)
  async wakeView(p) { if (p.all) return; const v = lib.view; for (const t of this.tracks(p)) { if (lib.view !== v) return; if (t.lazy) await prepTrack(t); } },
  // se l'ordine per compatibilità si sta ancora calcolando si aspetta quello, se intanto non si è cambiata vista
  async whenOrdered(f) { const v = lib.view; while (this._job && lib.view === v) await this._job.done; if (lib.view === v) f(); },
  // "Tutti i brani" in automatico: niente scaletta, i brani messi in coda a mano restano
  async playFree() {
    const AM = Automix, old = AM.fromList || new Set(), had = AM.queue.length; AM.fromList = null; AM.queueSource = '';
    AM.queue = AM.queue.filter(t => !old.has(t)); AM.renderQueue();
    showTab('automix');
    if (!AM.on) return AM.start();
    if (AM.oneShot) { AM.oneShot = false; AM.ui(true); }
    toast('Automix automatico: sceglie da solo i prossimi brani'); AM.resume();
    SetPath.sync();
    if (had === AM.queue.length || AM.trans) return;
    const O = AM.lead, left = AM.plan ? O.timeAtPos(O.posOfBeat(AM.prepBeat(AM.plan))) - ctx.currentTime : Infinity;
    if (left >= 12) await AM.prepareNext();
  },
  // Automix sulla playlist: in ordine oppure riordinata per BPM/tonalità
  async play(p, ordered) {
    const now = (Automix.on && Automix.lead && Automix.lead.track) || ([decks.A, decks.B].find(d => Guard.onAir(d)) || {}).track, tr = Quality.up(this.tracks(p).filter(t => t.status !== 'errore'), now); // stessa canzone in più file: suona quello migliore
    if (Same.unique(tr).length < 2) { toast(tr.length < 2 ? 'Servono almeno 2 brani nella playlist' : 'In questa playlist c\'è una canzone sola, in più copie'); return; }
    // musica in onda: non si ferma niente, la playlist parte dal prossimo brano
    const air = Automix.on ? (Automix.trans ? Automix.trans.I : Automix.lead) : [decks.A, decks.B].filter(d => Guard.onAir(d)).sort((a, b) => Guard.level(b) - Guard.level(a))[0];
    if (air && air.track && (air.playing || Automix.on)) { await this.playLive(p, ordered, tr, air); Automix.resume(); return; }
    const one = Same.unique(tr), list = ordered ? one : Automix.orderByCompat(one, null); // due copie della stessa canzone: ne suona una
    if (Automix.on) Automix.stop();
    for (const d of [decks.A, decks.B]) d.stop();
    SetPath.reset(); Automix.setList(list); Automix.queue = list.slice(2); Automix.queueSource = `${p.all ? p.name : `Playlist "${p.name}"`} · ${ordered ? 'in ordine' : 'ordinata per BPM e tonalità'}`;
    Automix.renderQueue();
    await decks.A.load(list[0], { force: true }); await decks.B.load(list[1], { force: true });
    showTab('automix');
    Automix.start(null, false);
  },
  // cambio di playlist o di ordine a set in corso: il brano in onda resta, cambia solo quello che viene dopo
  async playLive(p, ordered, tr, air) {
    const AM = Automix, cur = air.track, i = tr.indexOf(cur);
    const rot = (i >= 0 ? [...tr.slice(i + 1), ...tr.slice(0, i)] : tr);
    let rest = Same.unique(rot, [cur, ...Same.ids(AM.played)]); if (!rest.length) rest = Same.unique(rot, [cur]); // niente brani già suonati, se si può
    if (!rest.length) { toast('Qui non c\'è un\'altra canzone da mettere dopo questa'); return; }
    if (!ordered) rest = AM.orderByCompat(rest, cur.a ? cur : null);
    AM.queueSource = `${p.all ? p.name : `Playlist "${p.name}"`} · ${ordered ? 'in ordine' : 'ordinata per BPM e tonalità'}`;
    SetPath.reset(); AM.setList(rest); AM.queue = rest; AM.renderQueue(); showTab('automix');
    const how = ordered && !/per compatibilità/.test(p.name) ? 'in ordine' : 'per compatibilità';
    if (!AM.on) {
      const first = AM.queue.shift(); AM.renderQueue();
      await AM.start(first);
      if (!AM.on) { AM.queue.unshift(first); AM.renderQueue(); return; }
      toast(`Automix ${how}: continua da "${cur.title}"`); return;
    }
    if (AM.oneShot) { AM.oneShot = false; AM.ui(true); }
    if (AM.trans) { toast(`Automix ${how} dal prossimo brano`); return; }
    // se la transizione sta per partire il brano già pronto resta, il nuovo ordine vale da quello dopo
    const O = AM.lead, left = AM.plan ? O.timeAtPos(O.posOfBeat(AM.prepBeat(AM.plan))) - ctx.currentTime : Infinity;
    if (left < 12) { AM.queue = AM.queue.filter(t => t !== O.other.track); AM.renderQueue(); toast(`Automix ${how}: vale dopo il cambio che sta per partire`); return; }
    const first = AM.queue.shift(); AM.renderQueue();
    toast(`Automix ${how} dal prossimo brano: la musica non si ferma`);
    await AM.prepareNext(first);
  }
};
// barra sopra la tabella: percorso, sottocartelle, ordine e Automix
function updateLibHeader() {
  Genres.draw(); const bar = $('#plBar'), p = Playlists.viewNode(lib.view); bar.dataset.n = lib.tracks.length;
  if (!p || (p.all && !lib.tracks.length)) { bar.hidden = true; return; }
  const only = (p.all || (p.gen && !p.dev)) && Usb.split ? Usb.cur : '';
  const trail = Playlists.trail(p), kids = Playlists.kids(p), miss = Playlists.missing(p), tr = Playlists.tracks(p), compat = lib.order === 'compat';
  const grp = p.gen ? p.dev : p.path != null ? (p.dev || 'PC') + ' › Cartelle' : Playlists.group(p) ? (p.dev ? p.dev + ' › ' : '') + Playlists.SRC[p.src] : '';
  const can = !p.all && p.path == null && !p.dev, auto = Playlists.free(p), bpm = !compat && lib.sort.k === 'bpm', wait = compat || ANA_SORT.has(lib.sort.k) ? Playlists.waiting(tr, p) : p.smart ? Smart.waiting(p.smart) : 0, busy = compat && !!Playlists._job;
  const sorted = !compat && lib.sort.k !== 'idx';
  // tutto su una riga insieme alla ricerca: il posto serve ai brani. Il percorso completo sta nel titolo e la freccia torna alla cartella sopra
  const up = trail[trail.length - 2], svg = AutomixUI.svg, path = [grp, ...trail.map(n => n.name)].filter(Boolean).join(' › ');
  const ib = (a, tip, d) => `<button class="qb" data-pla="${a}" title="${escapeHtml(tip)}" aria-label="${escapeHtml(tip)}">${svg(d)}</button>`;
  bar.hidden = false;
  bar.innerHTML = `<div class="crumbs">${up ? `<button class="qb" data-go="${escapeHtml(Playlists.viewOf(up))}" title="Torna a ${escapeHtml(up.name)}" aria-label="Torna a ${escapeHtml(up.name)}">${svg('M14.5 6l-6 6 6 6')}</button>` : ''}` +
    `<b class="plname" title="${escapeHtml(path)}${can ? '. Doppio clic per rinominare' : ''}">${escapeHtml(p.name)}</b>${p.dev ? `<span class="hint ondev" title="Sta sulla chiavetta ${escapeHtml(p.dev)}">${Usb.IC}<span>${escapeHtml(p.dev)}</span></span>` : ''}${only ? `<span class="hint only" title="Le chiavette sono separate: qui, nella ricerca e nell'Automix ci sono i brani del PC e di ${escapeHtml(only)}. Con ∞ le unisci">${escapeHtml(only)}</span>` : ''}<span class="hint" title="${tr.length} brani${miss ? `, ${miss} non trovati` : ''}">${tr.length}<span class="lg"> brani</span></span>${wait ? `<span class="hint wait" title="${escapeHtml(Playlists.waitTip(wait))}">${Playlists.waitText(wait)}</span>` : busy ? '<span class="hint wait" title="Calcolo l\'ordine per compatibilità">Ordino…</span>' : ''}` +
    (kids.length === 1 ? `<button class="sub" data-go="${escapeHtml(Playlists.viewOf(kids[0]))}" title="Apri ${escapeHtml(kids[0].name)}">${Playlists.IC.fd}<span>${escapeHtml(kids[0].name)}</span></button>`
      : kids.length ? `<button class="sub" data-pla="subs" aria-haspopup="listbox" aria-expanded="false" title="Cartelle e playlist qui dentro">${Playlists.IC.fd}<span>${kids.length}</span>${svg('M7 10l5 5 5-5')}</button>` : '') + '</div>' +
    '<div class="plact">' +
    (tr.length > 1 ? `<div class="seg mini"${p.all ? '' : ' title="La tabella mostra i brani nell\'ordine in cui li suona l\'Automix"'}><button data-pla="pl" class="${!compat && !sorted ? 'on' : ''}"${p.all ? ' title="L\'Automix sceglie da solo ogni brano: BPM vicino e tonalità adatta. L\'ordine della tabella non conta">Automatico' : `>Ordine<span class="lg"> ${p.folder ? 'originale' : 'playlist'}</span>`}</button><button data-pla="compat" class="${compat ? 'on' : ''}"><span class="lg">Per </span>compatibilità</button><button data-pla="bpm" class="${bpm ? 'on' : ''}" title="Dal più lento al più veloce, per aprire la pista e salire. Ripremi per invertire"><span class="lg">Per </span>BPM ${bpm && lib.sort.dir < 0 ? '↓' : '↑'}</button></div><button data-pla="play" title="Avvia Automix: ${auto ? 'sceglie da solo i brani in tutta la libreria' : 'suona i brani dall\'1 in poi, nell\'ordine che vedi qui sotto'}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg><span><span class="lg">Avvia </span>Automix</span></button>` : '') +
    (tr.length && !p.all ? ib('queue', 'Metti tutti in coda all\'Automix', 'M4 7h16M4 12h9M4 17h9M18 12v8M14 16h8') : '') +
    (p.smart ? ib('rules', 'Cambia le regole: ' + Smart.about(p.smart), 'M4 8h8M17 8h3M4 16h3M12 16h8M14.5 5.5v5M9.5 13.5v5') : '') +
    (p.dev || p.path != null || p.smart ? ib('copy', p.smart ? 'Fai una copia fissa con i brani di adesso' : 'Copia tra le mie playlist, per poterla modificare', 'M9 9h11v11H9zM5 15H4V4h11v1') : '') +
    (can ? ib('del', p.folder && Playlists.own(p) ? 'Elimina la cartella: le playlist dentro restano' : 'Elimina la playlist: i brani restano in libreria', 'M5 7h14M10 7V4.5h4V7M7 7l1 13h8l1-13') : '') + '</div>';
}
function setLibView(v) {
  // ogni vista si apre nel suo ordine; "Tutti i brani" ricorda l'ultimo scelto
  if (v !== (lib.view || 'all')) {
    if (!lib.view || lib.view === 'all') lib.allOrder = { order: lib.order, sort: lib.sort };
    const o = v === 'all' && lib.allOrder; lib.order = o ? o.order : 'pl'; lib.sort = o ? o.sort : { k: 'idx', dir: 1 };
  }
  lib.view = v;
  const p = Playlists.atView(v);
  Usb.use(v.startsWith('usb:') ? v.slice(4) : p && p.dev);
  if (p) { if (Playlists.editable(p)) Playlists.active = p.id; Analyzer.bump(Playlists.tracks(p)); Playlists.wakeView(p); }
  let b = null; $$('#sideNav [data-lv]').forEach(x => { const on = x.dataset.lv === v || (v.startsWith('gen:') && x.dataset.lv === Genres.base(v)); x.classList.toggle('on', on); if (on) b = x; });
  if (b && b.hasAttribute('aria-expanded')) Playlists.renderSide();
  $('#libViewLabel').textContent = p ? '' : b ? b.classList.contains('lvd') ? b.title : (b.querySelector('.nm,.tnm') || b).textContent : '';
  renderLibrary(); updateLibHeader();
}

// ======================= Import rekordbox (XML) =======================
// rekordbox: File > Esporta collezione in formato xml. Si abbinano i brani per nome file a quelli in libreria.
const Rekordbox = {
  async importFile(file) {
    const txt = await file.text();
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    if (doc.querySelector('parsererror') || !doc.querySelector('DJ_PLAYLISTS')) { toast('Questo non sembra un file XML di rekordbox'); return null; }
        const byName = new Map(); for (const t of lib.tracks) byName.set(fileKey(t.name), t);
    const rbTracks = new Map(); let matched = 0, cues = 0, mem = 0, grids = 0;
    for (const el of doc.querySelectorAll('COLLECTION > TRACK')) {
      const id = el.getAttribute('TrackID'), name = fileKey(el.getAttribute('Location'));
      const info = { name, title: el.getAttribute('Name') || '', artist: el.getAttribute('Artist') || '', bpm: parseFloat(el.getAttribute('AverageBpm')) || 0, key: el.getAttribute('Tonality') || '' };
      const t = byName.get(name);
      rbTracks.set(id, { info, t });
      if (!t) continue;
      matched++;
      t.rb = info;
      if (info.title && t.title === parseName(t.name).title) t.title = info.title;
      if (info.artist && !t.artist) t.artist = info.artist;
      Smart.outside(t, el.getAttribute('Genre'));
      // hot cue A–D di rekordbox → hot cue 1–4
      const hot = (t.hot || [null, null, null, null]).slice();
      for (const pm of el.querySelectorAll('POSITION_MARK')) {
        const n = +pm.getAttribute('Num'), st = parseFloat(pm.getAttribute('Start')) || 0;
        if (n >= 0 && n < 4 && hot[n] == null) { hot[n] = st; cues++; }
        else if (n === -1 && t.cue == null) { t.cue = st; mem++; } // primo memory cue = cue principale
      }
      // griglia: primo marcatore TEMPO (Inizio in secondi, Bpm)
      const tp = el.querySelector('TEMPO'); if (tp) { const bpm = parseFloat(tp.getAttribute('Bpm')), st = parseFloat(tp.getAttribute('Inizio')); if (bpm > 0 && isFinite(st)) { t.grid = { bpm, first: st }; grids++; } }
      t.hot = hot; saveTrackMeta(t); refreshGrid(t);
      for (const d of [decks.A, decks.B]) if (d.track === t) { d.hot = hot.slice(); updateDeckUI(d); }
      renderRow(t);
    }
    // playlist e cartelle, con la stessa struttura e lo stesso ordine di rekordbox
    const items = []; let nPl = 0, seq = 0;
    const walk = (node, parent) => {
      for (const ch of node.children) {
        if (ch.tagName !== 'NODE') continue;
        const name = ch.getAttribute('Name') || '', folder = ch.getAttribute('Type') === '0';
        if (folder && name === 'ROOT' && parent == null) { walk(ch, null); continue; }
        const it = { id: ++seq, parent, name, folder, keys: [] }; items.push(it);
        if (folder) { walk(ch, it.id); continue; }
        for (const tr of ch.children) { const r = tr.tagName === 'TRACK' && rbTracks.get(tr.getAttribute('Key')); if (r) it.keys.push(r.t ? r.t.key : 'rb-missing|' + r.info.name); }
        nPl++;
      }
    };
    const root = doc.querySelector('PLAYLISTS > NODE'); if (root) walk(root, null);
    Playlists.importTree('rekordbox', '', items);
    Playlists.save(); Playlists.renderSide(); updateLibHeader(); renderLibrary();
    const tot = rbTracks.size;
    toast(`rekordbox: ${nPl} playlist, ${matched}/${tot} brani trovati in libreria, ${cues} hot cue, ${mem} cue, ${grids} griglie`, 6000);
    return { playlists: nPl, matched, total: tot, cues, mem, grids };
  }
};

// ---------- import da altri software: VirtualDJ, Serato, m3u (rekordbox sopra) ----------
// nome di un file per confrontarlo con un altro elenco: senza cartelle né maiuscole, con gli accenti scritti in un modo solo (il Mac li separa dalla lettera)
function fileKey(p) { let n = String(p || '').split(/[\\/]/).pop(); try { n = decodeURIComponent(n); } catch (e) { } return n.normalize('NFC').toLowerCase(); }
// testo di una playlist: UTF-8, oppure gli accenti di Windows (molti programmi scrivono così gli .m3u)
async function readText(f) { const b = await f.arrayBuffer(), h = new Uint8Array(b, 0, Math.min(2, b.byteLength)); if (h[0] + h[1] === 509 && h[0] > 253) return new TextDecoder(h[0] === 255 ? 'utf-16le' : 'utf-16be').decode(b); try { return new TextDecoder('utf-8', { fatal: true }).decode(b); } catch (e) { return new TextDecoder('windows-1252').decode(b); } }
const DJImport = {
  // brano di un database: prima per percorso esatto sulla chiavetta (due file possono avere lo stesso nome), poi per nome
  // dev = chiavetta che si sta leggendo: con due collegate i suoi elenchi trovano prima i suoi brani
  finder(dev = '') {
    const by = this.byName(dev), paths = new Map(); for (const t of lib.tracks) for (const s of srcsOf(t)) if (dev ? s.dev === dev : s.dev) for (const d of s.dirs) paths.set((d ? d + '/' : '').normalize('NFC').toLowerCase() + fileKey(t.name), t);
    return (path, name) => {
      const parts = []; for (const x of String(path || '').replace(/\\/g, '/').split('/')) { if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x.normalize('NFC').toLowerCase()); }
      if (parts.length) parts.push(fileKey(parts.pop()));
      return paths.get(parts.join('/')) || by.get(name);
    };
  },
  key(t, name) { return t ? t.key : 'rb-missing|' + name; },
  base: fileKey,
  byName(dev) { const m = new Map(); for (const t of lib.tracks) m.set(fileKey(t.name), t); if (dev) for (const t of lib.tracks) if (Usb.on(t, dev)) m.set(fileKey(t.name), t); return m; },
  // salva una playlist: brani trovati come chiavi, quelli assenti in attesa (si agganciano quando li aggiungi)
  pl(name, names, src) {
    const by = this.byName(), keys = names.map(n => { const t = by.get(n); return t ? t.key : 'rb-missing|' + n; });
    const old = Playlists.list.find(p => p.src === src && !p.dev && p.name === name);
    if (old) old.keys = keys; else Playlists.create(name, keys, src);
    return keys.filter(k => !k.startsWith('rb-missing|')).length;
  },
  cue(t, secs) {
    const hot = (t.hot || [null, null, null, null]).slice(); let n = 0;
    secs.forEach((x, i) => { if (i < 4 && x != null && hot[i] == null) { hot[i] = x; n++; } });
    if (!n) return 0;
    t.hot = hot; saveTrackMeta(t); for (const d of [decks.A, decks.B]) if (d.track === t) { d.hot = hot.slice(); updateDeckUI(d); }
    return n;
  },
  async importFiles(files) {
    const out = [], crates = [];
    for (const f of files) {
      const ext = (f.name.split('.').pop() || '').toLowerCase();
      try {
        if (ext === 'crate') crates.push([f.name, new Uint8Array(await f.arrayBuffer())]);
        else if (ext === 'db' || ext === 'sqlite') out.push(await EngineDJ.importFile(f));
        else {
          const txt = await readText(f);
          if (/<DJ_PLAYLISTS/i.test(txt)) { await Rekordbox.importFile(f); continue; }
          if (/<VirtualDJ_Database/i.test(txt)) out.push(this.vdjDatabase(txt));
          else if (/<VirtualFolder/i.test(txt) || ext === 'vdjfolder') out.push(this.vdjFolder(f.name, txt));
          else if (ext === 'm3u' || ext === 'm3u8' || /^#EXTM3U/.test(txt)) out.push(this.m3u(f.name, txt));
          else out.push({ msg: `${f.name}: formato non riconosciuto` });
        }
      } catch (e) { console.warn(e); out.push({ msg: `${f.name}: non riesco a leggerlo${e && e.message ? " (" + e.message + ")" : ""}` }); }
    }
    if (crates.length) { try { out.push(this.serato(crates, '')); } catch (e) { console.warn(e); out.push({ msg: 'Serato: crate non leggibili' }); } }
    Playlists.save(); Playlists.renderSide(); updateLibHeader(); renderLibrary();
    if (out.length) toast(out.map(o => o.msg).join(' · '), 7000);
    return out;
  },
  vdjFolder(fname, txt) {
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    const names = [...doc.querySelectorAll('song')].map(s => this.base(s.getAttribute('path')));
    const name = fname.replace(/\.vdjfolder$/i, '');
    const found = this.pl(name, names, 'virtualdj');
    return { msg: `VirtualDJ "${name}": ${found}/${names.length} brani` };
  },
  vdjDatabase(txt) {
    const doc = new DOMParser().parseFromString(txt, 'application/xml'), by = this.byName();
    let matched = 0, cues = 0, tot = 0;
    for (const s of doc.querySelectorAll('Song')) {
      tot++;
      const t = by.get(this.base(s.getAttribute('FilePath'))); if (!t) continue;
      matched++;
      const tg = s.querySelector('Tags');
      if (tg) { const ti = tg.getAttribute('Title'), ar = tg.getAttribute('Author'); if (ti && t.title === parseName(t.name).title) t.title = ti; if (ar && !t.artist) t.artist = ar; if (Smart.outside(t, tg.getAttribute('Genre'))) saveTrackMeta(t); }
      const sec = [];
      for (const p of s.querySelectorAll('Poi')) { if ((p.getAttribute('Type') || 'cue') !== 'cue' && p.getAttribute('Type') !== null) continue; const n = parseInt(p.getAttribute('Num') || '0', 10); const pos = parseFloat(p.getAttribute('Pos')); if (n >= 1 && n <= 4 && isFinite(pos)) sec[n - 1] = pos; }
      cues += this.cue(t, sec); renderRow(t);
    }
    return { msg: `VirtualDJ: ${matched}/${tot} brani in libreria, ${cues} hot cue` };
  },
  m3u(fname, txt) {
    const names = txt.split(/\r?\n/).map(l => l.trim()).filter(l => l && !l.startsWith('#')).map(l => this.base(l));
    const name = fname.replace(/\.m3u8?$/i, '');
    const found = this.pl(name, names, 'm3u');
    return { msg: `"${name}": ${found}/${names.length} brani` };
  },
  // crate di Serato: blocchi [tag 4 byte][lunghezza 4 byte]; i percorsi stanno in otrk > ptrk, in UTF-16 big endian
  cratePaths(b) {
    const out = [], dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const tag = (i) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3]);
    const u16 = (i, n) => { let s = ''; for (let k = 0; k + 1 < n; k += 2) s += String.fromCharCode(dv.getUint16(i + k)); return s; };
    const walk = (i, end) => {
      while (i + 8 <= end) {
        const t = tag(i), n = dv.getUint32(i + 4), body = i + 8;
        if (t === 'otrk') walk(body, Math.min(end, body + n));
        else if (t === 'ptrk') out.push(u16(body, n));
        i = body + n;
      }
    };
    walk(0, b.length); return out;
  },
  // i sotto-crate hanno il percorso nel nome del file: "Trap%%Club.crate" sta dentro "Trap"
  serato(files, dev) {
    const find = this.finder(dev), items = new Map(); let n = 0, found = 0, tot = 0;
    const node = (path) => {
      const id = path.join('%%'); if (items.has(id)) return items.get(id);
      const parent = path.length > 1 ? node(path.slice(0, -1)).id : null;
      const it = { id, parent, name: path[path.length - 1], folder: true, keys: [] }; items.set(id, it); return it;
    };
    for (const [fname, bytes] of files.slice().sort((x, y) => x[0].localeCompare(y[0], 'it', { numeric: true }))) {
      const it = node(fname.replace(/\.crate$/i, '').split('%%')); it.folder = false; n++;
      it.keys = this.cratePaths(bytes).map(p => { const nm = this.base(p), t = find(p, nm); tot++; if (t) found++; return this.key(t, nm); });
    }
    Playlists.importTree('serato', dev, Playlists.sortTree([...items.values()]));
    return { msg: `Serato: ${n} crate, ${found}/${tot} brani` };
  }
};
function saveTrackMeta(t) { if (t.peer) return; for (const k of new Set([t.key, ...srcsOf(t).map(s => s.key || t.key)])) DB.put('meta', k, { bpmMult: t.bpmMult || 1, hot: t.hot || null, cue: t.cue != null ? t.cue : null, grid: t.grid || null, genre: t.gx || undefined, gm: t.gm || undefined }); Smart.soon(); }
function refreshGrid(t) { for (const d of [decks.A, decks.B]) if (d.track === t) d.regrid(); }
// ---------- Engine DJ (Denon): database m.db (SQLite) letto direttamente, senza librerie ----------
// Lettore SQLite minimo in sola lettura: pagine b-tree delle tabelle, record, pagine di overflow.
const SQLiteRO = {
  open(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    if (String.fromCharCode(...b.subarray(0, 15)) !== 'SQLite format 3') throw new Error('non è un database SQLite');
    let ps = dv.getUint16(16); if (ps === 1) ps = 65536;
    const U = ps - b[20], dec = new TextDecoder(dv.getUint32(56) === 2 ? 'utf-16le' : dv.getUint32(56) === 3 ? 'utf-16be' : 'utf-8');
    const db = { b, dv, ps, U, dec };
    db.varint = (i) => SQLiteRO.vi(b, i);
    db.payload = (i, P) => {
      const X = U - 35; if (P <= X) return b.subarray(i, i + P);
      const M = Math.floor((U - 12) * 32 / 255) - 23, K = M + ((P - M) % (U - 4)), loc = K <= X ? K : M;
      const out = new Uint8Array(P); out.set(b.subarray(i, i + loc)); let got = loc, pg = dv.getUint32(i + loc);
      while (got < P && pg) { const o = (pg - 1) * ps, n = Math.min(U - 4, P - got); out.set(b.subarray(o + 4, o + 4 + n), got); got += n; pg = dv.getUint32(o); }
      return out;
    };
    // want = numeri delle colonne che servono: le altre (copertine e onde di Engine, quasi tutto il peso del file) non si copiano
    db.record = (p, want) => {
      const pd = new DataView(p.buffer, p.byteOffset, p.byteLength); let [hl, i] = SQLiteRO.vi(p, 0); const types = [];
      while (i < hl) { const r = SQLiteRO.vi(p, i); types.push(r[0]); i = r[1]; }
      let o = hl; const vals = [];
      for (const t of types) {
        if (want && !want.has(vals.length)) { o += t < 7 ? [0, 1, 2, 3, 4, 6, 8][t] : t === 7 ? 8 : t < 12 ? 0 : (t - (t % 2 ? 13 : 12)) / 2; vals.push(null); }
        else if (t === 0) vals.push(null);
        else if (t >= 1 && t <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][t]; let v = 0; for (let k = 0; k < n; k++) v = v * 256 + p[o + k]; if (p[o] & 128) v -= 2 ** (8 * n); vals.push(v); o += n; }
        else if (t === 7) { vals.push(pd.getFloat64(o)); o += 8; }
        else if (t === 8 || t === 9) vals.push(t - 8);
        else if (t >= 12 && t % 2 === 0) { const n = (t - 12) / 2; vals.push(p.slice(o, o + n)); o += n; }
        else if (t >= 13) { const n = (t - 13) / 2; vals.push(dec.decode(p.subarray(o, o + n))); o += n; }
      }
      return vals;
    };
    db.rows = (root) => [...db.walk(root)];
    db.walk = function* (root, want) {
      const stack = [root];
      while (stack.length) {
        const pg = stack.pop(), base = (pg - 1) * ps, h = base + (pg === 1 ? 100 : 0), type = b[h], n = dv.getUint16(h + 3);
        if (type === 5) { const kids = []; for (let c = 0; c < n; c++) kids.push(dv.getUint32(base + dv.getUint16(h + 12 + c * 2))); kids.push(dv.getUint32(h + 8)); for (let k = kids.length - 1; k >= 0; k--) stack.push(kids[k]); }
        else if (type === 13) for (let c = 0; c < n; c++) { let i = base + dv.getUint16(h + 8 + c * 2); const [P, i1] = db.varint(i); const [rowid, i2] = db.varint(i1); yield { rowid, v: db.record(db.payload(i2, P), want) }; }
      }
    };
    db.tables = {};
    for (const r of db.rows(1)) { const [type, name, , root, sql] = r.v; if (type === 'table' && sql) db.tables[name.toLowerCase()] = { root, cols: SQLiteRO.cols(sql) }; }
    // righe come oggetti {colonna: valore}; INTEGER PRIMARY KEY = rowid
    db.each = function* (name, only) {
      const t = db.tables[name.toLowerCase()]; if (!t) return; const want = only && new Set(t.cols.map((c, k) => (only.includes(c.name) ? k : -1)));
      for (const r of db.walk(t.root, want)) { const o = {}; t.cols.forEach((c, k) => { if (!want || want.has(k) || c.rowid) o[c.name] = c.rowid ? r.rowid : (k < r.v.length ? r.v[k] : null); }); yield o; }
    };
    db.select = (name, only) => (db.tables[name.toLowerCase()] ? [...db.each(name, only)] : null);
    return db;
  },
  // un database Engine della chiavetta può pesare 300 MB, quasi tutti di onde: prima si leggono solo le pagine delle tabelle che servono, messe al loro posto in b
  // (il resto resta a zero finché non arriva). read(da, a) dà i byte del file
  async pick(b, read, names) {
    const put = async (s, e) => { const u = await read(s, Math.min(e, b.length)); if (!u.length) throw new Error('database non leggibile'); b.set(u, s); }; await put(0, 65536);
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), ps = dv.getUint16(16) === 1 ? 65536 : dv.getUint16(16), have = new Set(); if (ps < 512) throw new Error('database non leggibile'); for (let p = 1; p * ps <= 65536; p++) have.add(p);
    // un livello dell'albero alla volta; le pagine vicine si leggono insieme
    const tree = async (roots) => {
      for (let L = roots; L.length;) {
        const need = L.filter(p => p > 0 && p * ps <= b.length && !have.has(p)).sort((x, y) => x - y);
        for (let i = 0; i < need.length;) { let j = i; while (j + 1 < need.length && (need[j + 1] - need[j]) * ps <= 131072 && (need[j + 1] - need[i]) * ps < 4 << 20) j++; await put((need[i] - 1) * ps, need[j] * ps); for (let k = i; k <= j; k++) have.add(need[k]); i = j + 1; }
        const next = []; for (const p of L) { const at = (p - 1) * ps, h = at + (p === 1 ? 100 : 0); if (b[h] !== 5) continue; for (let c = 0, n = dv.getUint16(h + 3); c < n; c++) next.push(dv.getUint32(at + dv.getUint16(h + 12 + c * 2))); next.push(dv.getUint32(h + 8)); } L = next;
      }
    };
    await tree([1]); const t = this.open(b).tables; await tree(names.map(n => t[n.toLowerCase()]).filter(Boolean).map(x => x.root)); return this.open(b);
  },
  vi(b, i) { let v = 0; for (let k = 0; k < 9; k++) { const x = b[i + k]; if (k === 8) return [v * 256 + x, i + 9]; v = v * 128 + (x & 127); if (x < 128) return [v, i + k + 1]; } },
  cols(sql) {
    const body = sql.slice(sql.indexOf('(') + 1, sql.lastIndexOf(')')); const parts = []; let d = 0, cur = '';
    for (const ch of body) { if (ch === '(') d++; if (ch === ')') d--; if (ch === ',' && !d) { parts.push(cur); cur = ''; } else cur += ch; }
    parts.push(cur);
    return parts.map(s => s.trim()).filter(s => s && !/^(PRIMARY|UNIQUE|FOREIGN|CONSTRAINT|CHECK)\b/i.test(s))
      .map(s => { const m = s.match(/^(?:"([^"]+)"|`([^`]+)`|\[([^\]]+)\]|(\S+))\s*(.*)$/); return { name: m[1] || m[2] || m[3] || m[4], rowid: /^INTEGER\s+PRIMARY\s+KEY/i.test(m[5] || '') }; });
  }
};
const EngineDJ = {
  // i blob di Engine sono qCompress: 4 byte di lunghezza + zlib
  async unz(blob) {
    if (!(blob instanceof Uint8Array) || blob.length < 6) return null;
    try { const s = new Blob([blob.subarray(4)]).stream().pipeThrough(new DecompressionStream('deflate')); return new Uint8Array(await new Response(s).arrayBuffer()); } catch (e) { return null; }
  },
  sr(td) { if (!td || td.length < 8) return 0; return new DataView(td.buffer, td.byteOffset).getFloat64(0); },
  // hot cue: conteggio (int64 BE), poi per ogni cue: etichetta, posizione in campioni (double), colore ARGB; poi cue principale
  cues(q, sr) {
    if (!q || !sr) return null;
    const dv = new DataView(q.buffer, q.byteOffset, q.byteLength); let o = 0; const n = Number(dv.getBigInt64(0)); o = 8; const hot = [];
    for (let k = 0; k < n && o < q.length; k++) { const L = q[o]; o += 1 + L; const pos = dv.getFloat64(o); o += 8 + 4; hot.push(pos >= 0 ? pos / sr : null); }
    let main = null; if (o + 8 <= q.length) { const m = dv.getFloat64(o); if (m >= 0) main = m / sr; }
    return { hot: hot.slice(0, 4), main };
  },
  // griglia: sr, campioni, flag, marcatori di default; poi quelli corretti dall'utente (questi in little endian)
  grid(bd) {
    if (!bd || bd.length < 33) return null;
    const dv = new DataView(bd.buffer, bd.byteOffset, bd.byteLength), sr = dv.getFloat64(0); let o = 17;
    const readM = () => { const n = Number(dv.getBigInt64(o)); o += 8; const m = []; for (let k = 0; k < n && o + 24 <= bd.length; k++) { m.push({ off: dv.getFloat64(o, true), beat: Number(dv.getBigInt64(o + 8, true)) }); o += 24; } return m; };
    const def = readM(); let adj = []; try { adj = readM(); } catch (e) { }
    const m = adj.length >= 2 ? adj : def; if (m.length < 2 || !sr) return null;
    const bl = (m[1].off - m[0].off) / sr / Math.max(1, m[1].beat - m[0].beat); if (!(bl > 0.2 && bl < 1.5)) return null;
    return { bpm: 60 / bl, first: m[0].off / sr - m[0].beat * bl };
  },
  // early: solo nomi, generi e playlist, prima che i brani si sveglino (quello che ha salvato il DJ non è ancora caricato: qui non si salva niente).
  // Con 7000 brani cue e griglie arrivano molto dopo, ma intanto la libreria è già in ordine
  async importFile(file, dev = '', early) {
    const db = file.select ? file : SQLiteRO.open(await file.arrayBuffer()), BL = ['trackData', 'quickCues', 'beatData'];
    const tracks = db.select('Track', ['id', 'path', 'filename', 'title', 'artist', 'genre', 'bitrate', 'length', 'sampleRate', 'originDatabaseUuid', 'originTrackId', ...(early ? [] : BL)]); if (!tracks) throw new Error('nessuna tabella Track');
    const perf = new Map(); { let t0 = performance.now(); if (!early) for (const p of db.each('PerformanceData', ['trackId', ...BL])) { perf.set(p.trackId, p); if (performance.now() - t0 > 12) { await new Promise(r => setTimeout(r)); t0 = performance.now(); } } } // un database grande si legge a pezzi, senza fermare lo schermo
    const find = DJImport.finder(dev), eng = new Map(), orig = new Map(); let matched = 0, cues = 0, grids = 0;
    let tick = performance.now();
    for (const r of tracks) {
      if (early && performance.now() - tick > 12) { await new Promise(r => setTimeout(r)); tick = performance.now(); }
      if (early) for (const k of ['title', 'artist', 'genre']) if (/\0/.test(r[k] || '')) r[k] = ''; // testo lungo finito in una pagina non ancora letta
      const name = DJImport.base(r.filename || r.path), t = find('Engine Library/' + (r.path || ''), name), key = DJImport.key(t, name); eng.set(r.id, key);
      if (r.originDatabaseUuid) orig.set(r.originDatabaseUuid + '|' + r.originTrackId, key);
      if (!t) continue; matched++; if (r.bitrate > 0) t.ekb = r.bitrate;
      if (r.title && t.title === parseName(t.name).title) t.title = r.title; if (r.artist && !t.artist) t.artist = r.artist; const g0 = Smart.outside(t, r.genre); if (early) { t.gxNew = t.gxNew || g0; continue; } if (g0 || t.gxNew) { t.gxNew = false; saveTrackMeta(t); }
      const p = perf.get(r.id) || r; // Engine 2/3: tabella a parte; Engine 1.x: colonne nella stessa tabella
      const sr = this.sr(await this.unz(p.trackData)) || r.sampleRate || 44100;
      const c = this.cues(await this.unz(p.quickCues), sr);
      if (c) { cues += DJImport.cue(t, c.hot); if (c.main != null && t.cue == null) { t.cue = c.main; saveTrackMeta(t); } }
      const g = this.grid(await this.unz(p.beatData)); if (g) { t.grid = g; grids++; saveTrackMeta(t); refreshGrid(t); }
      renderRow(t);
    }
    // playlist: cartelle con parentListId; l'ordine (playlist e brani) è un elenco collegato: nextListId / nextEntityId
    const ents = new Map(); let nPl = 0;
    const info = (db.select('Information') || [])[0], uuid = info && info.uuid;
    for (const e of db.select('PlaylistEntity') || []) { if (!ents.has(e.listId)) ents.set(e.listId, []); ents.get(e.listId).push(e); }
    // Engine lascia nel database resti di playlist non più salvate (isPersisted = 0) e vuote: la console non le mostra
    let lists = db.select('Playlist') || [], cut = true;
    while (cut) { const n = lists.length, par = new Set(lists.map(l => l.parentListId)); lists = lists.filter(l => l.isPersisted !== 0 || ents.has(l.id) || par.has(l.id)); cut = lists.length < n; }
    const chain = (arr, next) => {
      const m = new Map(arr.map(x => [x.id, x])), nexts = new Set(arr.map(x => x[next])), seen = new Set(), out = [];
      const run = (x) => { while (x && !seen.has(x.id)) { seen.add(x.id); out.push(x); x = m.get(x[next]); } };
      for (const x of arr) if (!nexts.has(x.id)) run(x);
      for (const x of arr) run(x);
      return out;
    };
    const kids = new Map(); for (const l of lists) { const p = l.parentListId || 0; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(l); }
    const items = lists.map(l => {
      // un brano copiato da un altro database (il PC) è indicato con l'id che aveva là
      const keys = chain(ents.get(l.id) || [], 'nextEntityId').map(e => (e.databaseUuid && e.databaseUuid !== uuid && orig.get(e.databaseUuid + '|' + e.trackId)) || eng.get(e.trackId)).filter(Boolean);
      const folder = !keys.length && kids.has(l.id); if (!folder) nPl++;
      return { id: l.id, parent: l.parentListId || null, name: l.title || '', folder, keys };
    });
    const rank = new Map(); for (const arr of kids.values()) chain(arr, 'nextListId').forEach((l, i) => rank.set(l.id, i));
    Playlists.importTree('engine', dev, items.sort((x, y) => rank.get(x.id) - rank.get(y.id)));
    return { msg: `Engine DJ: ${nPl} playlist, ${matched}/${tracks.length} brani in libreria, ${cues} hot cue, ${grids} griglie` };
  }
};


// Parti del brano (intro, strofa, ritornello, ponte...) riconosciute da una piccola rete in un worker, una volta per brano: il risultato
// resta salvato con l'analisi. La rete (net/parts-net.js, 0,9 MB) si carica solo quando serve; se manca, l'Automix usa le regole di prima.
const Parts = {
  worker: null, net: null, seq: 1, cb: new Map(), jobs: new Map(),
  init() {
    if (this.net) return this.net;
    return (this.net = new Promise((res) => {
      const s = document.createElement('script'); s.src = (/\/player$/.test(location.pathname) ? 'player/' : '') + 'parts-net.js';
      s.onerror = () => { s.remove(); res(false); };
      s.onload = () => {
        const net = window.MM_PARTS_NET; window.MM_PARTS_NET = null; s.remove(); if (!net) return res(false);
        try {
          const w = this.worker = new Worker(URL.createObjectURL(new Blob([$('#parts-src').textContent], { type: 'text/javascript' })));
          w.onmessage = (e) => { const c = this.cb.get(e.data.id); this.cb.delete(e.data.id); c && c(e.data); };
          w.onerror = (e) => { console.error('Worker parti:', e); const err = { error: e.message || 'worker error' }; for (const [id, c] of this.cb) { this.cb.delete(id); c(err); } this.jobs.clear(); };
          this.call({ op: 'net', net }).then(() => res(true), (e) => { console.warn('Parti del brano non disponibili', String(e)); res(false); });
        } catch (e) { console.warn('Parti del brano non disponibili', String(e)); res(false); }
      };
      document.head.appendChild(s);
    }));
  },
  // come per la voce: 5 minuti senza lavoro e la memoria si libera
  idle() { clearTimeout(this.rest); this.rest = setTimeout(() => { if (this.cb.size || this.jobs.size) return this.idle(); this.close(); }, Stems.REST); },
  close() { if (this.worker) { this.worker.terminate(); this.worker = null; this.net = null; } },
  call(msg, transfer) { this.idle(); return new Promise((res, rej) => { const id = this.seq++; this.cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d.r)); this.worker.postMessage(Object.assign({ id }, msg), transfer); }); },
  // brano caricato su un deck: trova le parti e, se il passaggio è già programmato ma lontano, lo ricalcola con il punto migliore
  prepare(t, buf) {
    if (!t || !t.a || !buf || t.a.parts) return Promise.resolve(!!(t && t.a && t.a.parts));
    if (!this.jobs.has(t.id)) this.jobs.set(t.id, (async () => {
      try {
        if (!await this.init()) return false;
        const a = t.a, n = buf.length, mono = buf.getChannelData(0).slice(); if (buf.numberOfChannels > 1) { const r = buf.getChannelData(1); for (let i = 0; i < n;) { await breathe(); for (const e = Math.min(n, i + 2e6); i < e; i++) mono[i] = (mono[i] + r[i]) / 2; } }
        const beats = []; for (let k = 0; k < a.nBeats; k++) { const p = gPosOfBeat(a, k); if (p < a.duration) beats.push(p); }
        const r = await this.call({ op: 'parts', mono, sr: buf.sampleRate, beats }, [mono.buffer]); if (t.a !== a) return false;
        a.parts = this.sections(r, beats); DB.put('ana', t.key, a); refreshGrid(t); Automix.partsReady(t); return true;
      } catch (e) { console.warn('Parti del brano non riuscite', String(e && e.stack || e)); return false; } finally { this.jobs.delete(t.id); }
    })());
    return this.jobs.get(t.id);
  },
  // confini netti (picco più alto nei 6 beat attorno) con la parte che finisce e quella che comincia
  sections(r, beats) {
    const N = ['silenzio', 'strofa', 'ritornello', 'intro', 'outro', 'strumentale', 'ponte'], out = []; if (!r) return out;
    const most = (x, y) => { const c = new Array(7).fill(0); for (let i = Math.max(0, x); i < Math.min(r.label.length, y); i++) c[r.label[i]]++; return N[c.indexOf(Math.max(...c))]; };
    const pk = []; for (let i = 3; i < r.bound.length - 3; i++) { let top = r.bound[i] > 90; for (let j = -6; top && j <= 6; j++) if (r.bound[i + j] > r.bound[i] || (j < 0 && r.bound[i + j] === r.bound[i])) top = false; if (top) pk.push(i); }
    pk.forEach((i, q) => out.push({ t: beats[i * r.step], w: r.bound[i] / 255, from: most(q ? pk[q - 1] : 0, i), to: most(i, pk[q + 1] || r.label.length) }));
    return out;
  }
};

const Analyzer = {
  q: [], busy: 0, worker: null, cb: new Map(), seq: 1, rush: new Set(), max: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)),
  init() {
    try {
      const src = $('#analysis-src').textContent;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.workers = [];
      for (let i = 0; i < this.max; i++) {
        const w = new Worker(url);
        w._cbs = new Set();
        w.onmessage = (e) => { const c = this.cb.get(e.data.id); w._cbs.delete(e.data.id); this.cb.delete(e.data.id); c && c(e.data); };
        w.onerror = (e) => { console.error('Worker analisi:', e); const err = { error: e.message || 'worker error' }; for (const id of w._cbs) { const c = this.cb.get(id); this.cb.delete(id); c && c(err); } w._cbs.clear(); if (this.used) this.used.delete(w); };
        this.workers.push(w);
      }
    } catch (e) { console.warn('Worker non disponibile, analisi nel thread principale', e); this.workers = null; }
  },
  enqueue(t) { t.status = 'in coda'; if (!this.q.includes(t)) this.q.push(t); if (['A', 'B'].some(k => decks[k] && decks[k].track === t)) this.rush.add(t); renderRow(t); this.pump(); },
  // prima i brani che servono subito: sul deck, in coda all'Automix, nella playlist aperta
  bump(list) {
    const want = (Array.isArray(list) ? list : [list]).filter(t => t && !t.a && this.q.includes(t));
    if (!want.length) return;
    const s = new Set(want); this.q = want.concat(this.q.filter(t => !s.has(t)));
    if (!Array.isArray(list)) { this.rush.add(list); this.pump(); } // un brano solo: serve adesso, non aspetta nemmeno mentre si suona
  },
  live() { return ['A', 'B', 'C', 'D'].some(k => decks[k] && decks[k].playing); },
  // A deck fermi si usano tutti i worker. Mentre si suona la musica viene prima: un brano alla volta (due se il PC ha tanti core)
  slots() { return !this.live() ? this.max : (navigator.hardwareConcurrency || 2) >= 8 && !this.tired() ? 2 : 1; },
  // l'audio è rimasto indietro rispetto all'orologio: il PC non ce la fa, per qualche secondo niente lavori in più
  tired() {
    if (!ctx || ctx.state !== 'running') { this._clk = null; return false; }
    const now = performance.now(), d = now / 1000 - ctx.currentTime, k = this._clk; if (!k || now - k.t > 400) { if (k && now - k.t < 5000 && d - k.d > 0.04) this._hot = now + 6000; this._clk = { t: now, d }; }
    return now < (this._hot || 0);
  },
  // mentre si suona i brani "di scorta" aspettano nei momenti delicati: un deck che carica, uno switch
  // da programmare, l'audio in affanno (e, sui PC con pochi core, la voce da separare)
  hush() {
    if (!this.live()) return false; if (this.tired() || ((navigator.hardwareConcurrency || 2) < 4 && (Stems.jobs.size || Parts.jobs.size))) return true;
    if (['A', 'B'].some(k => decks[k] && decks[k].loading) || Automix._loading) return true;
    const p = Automix.on && Automix.plan, O = Automix.lead; return !!(p && O && O.a && O.playing && O.timeAtPos(O.posOfBeat(Automix.prepBeat(p))) - ctx.currentTime < 6);
  },
  pump() {
    updateAnaStatus(); clearTimeout(this._w); if (!this.q.length) { this.rush.clear(); return; }
    const used = this.used || (this.used = new Set()), free = (this.workers || [0]).map((_, i) => i).filter(i => !used.has(i));
    const go = (t) => { const slot = free.shift(); this.busy++; used.add(slot); this.run(t, slot).finally(async () => { if (this.live() && !this.rush.size) await new Promise(r => setTimeout(r, 250)); this.busy--; used.delete(slot); this.pump(); }); };
    for (const t of [...this.rush]) { const i = this.q.indexOf(t); if (i < 0) this.rush.delete(t); else if (free.length) { this.rush.delete(t); this.q.splice(i, 1); go(t); } }
    const quiet = this.hush(), n = this.slots(); while (!quiet && this.busy < n && this.q.length && free.length) go(this.q.shift());
    if (this.q.length && this.live()) this._w = setTimeout(() => this.pump(), 700); // si riprova: il momento delicato passa, o la musica si ferma
  },
  // decodifica per l'analisi a 11 kHz (l'analisi lavora comunque a 11 kHz): 4 volte meno memoria e niente
  // ricampionamento nel worker. Se il brano è già decodificato per un deck si riusa quello.
  async decode(t) {
    if (bufferCache.has(t.id)) return bufferCache.get(t.id);
    const ab = await playable(await t.file.arrayBuffer()); let oc = null;
    for (const sr of [11025, 22050]) try { oc = new OfflineAudioContext(1, 1, sr); break; } catch (e) { }
    return await (oc || audio()).decodeAudioData(ab);
  },
  // Brani analizzati prima della correzione del kick lento (kick:1 nell'analisi): si ricontrollano in sottofondo, uno alla volta e solo quando vanno su un deck.
  // Mai se la griglia è corretta a mano o importata, o se ci sono cue salvati. La griglia nuova entra solo a brano fermo e senza switch in corso
  old(t) { return !!(t && t.a && t.a.version === 8 && !t.a.kick && !t.peer && !t.grid && t.cue == null && !(t.hot || []).some(h => h != null)); },
  still(t) { return !Automix.trans && !(Automix.on && Automix.plan && [Automix.coming, Automix.lead && Automix.lead.track].includes(t)) && !['A', 'B', 'C', 'D'].some(k => decks[k] && decks[k].track === t && (decks[k].playing || decks[k].loop)); },
  async check(t) {
    if (!this.workers || !this.old(t) || this._chk) return; this._chk = t;
    const rest = (ms) => new Promise(r => setTimeout(r, ms)), on = () => ['A', 'B'].some(k => decks[k] && decks[k].track === t);
    try {
      await rest(1500); while (this.busy || this.q.length || this.hush()) { await rest(1500); if (!on()) return; }
      if (!this.old(t)) return; const a = t.a, buf = await this.decode(t), ch = []; for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) { if (c && buf.length > 6e6) await breathe(); ch.push(buf.getChannelData(c).slice()); }
      const opts = { minBpm: a.minBpm || 80 }, used = this.used || (this.used = new Set()), i = this.workers.findIndex((_, k) => !used.has(k)); if (i < 0) return;
      this.busy++; used.add(i); let r;
      try { r = await new Promise((res, rej) => { const id = this.seq++, w = this.workers[i]; w._cbs.add(id); this.cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d.result)); w.postMessage({ id, ch, sr: buf.sampleRate, opts }, ch.map(x => x.buffer)); }); } finally { this.busy--; used.delete(i); this.pump(); }
      const gap = (gPosOfBeat(r, 0) - gPosOfBeat(a, 0)) / a.beatLen, late = Math.abs(gap - Math.round(gap)) * a.beatLen > 0.015 && Math.abs(r.bpm / a.bpm - 1) < 0.001;
      if (!late) { a.kick = 1; if (t.a === a) DB.put('ana', t.key, a); return; }
      r.minBpm = opts.minBpm; if (a.parts) r.parts = a.parts;
      while (!this.still(t)) await rest(1000);
      if (t.a !== a || !this.old(t)) return; // nel frattempo il DJ ha messo mano al brano
      t.a = r; DB.put('ana', t.key, r); refreshGrid(t); renderRow(t);
    } catch (e) { console.warn('Ricontrollo della griglia', e); } finally { this._chk = null; for (const k of ['A', 'B']) if (decks[k] && decks[k].track !== t && this.old(decks[k].track)) { this.check(decks[k].track); break; } }
  },
  async run(t, slot) {
    t.status = 'analisi…'; renderRow(t);
    try {
      const buf = await this.decode(t);
      // la somma dei canali la fa il worker: qui, con migliaia di brani, erano 40 ms di blocco a brano. Il terzo e il quarto canale sono la voce separata
      const ch = []; for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) { if (c && buf.length > 6e6) await breathe(); ch.push(buf.getChannelData(c).slice()); }
      const opts = { minBpm: +$('#bpmRange').value };
      let r;
      if (this.workers) {
        r = await new Promise((res, rej) => { const id = this.seq++; const w = this.workers[slot % this.workers.length]; if (w._cbs) w._cbs.add(id); this.cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d.result)); w.postMessage({ id, ch, sr: buf.sampleRate, opts }, ch.map(x => x.buffer)); });
      } else { await new Promise(r => setTimeout(r, 10)); r = A.analyze(A.mono(ch), buf.sampleRate, opts); }
      r.minBpm = opts.minBpm;
      t.a = r; t.status = 'pronto';
      DB.put('ana', t.key, r);
      for (const d of [decks.A, decks.B]) if (d.track === t) { d.regrid(); d.prep(); }
    } catch (e) { console.error(e); t.status = 'errore'; }
    this._done = (this._done || 0) + 1; try { SoulLive.done(t); } catch (e) { /* solo disegno */ } renderRow(t); Playlists.analyzed(t); Smart.soon(); SetPath.later(); updateCounts(); Mashup.refreshIfFollowing();
  }
};
function updateAnaStatus() {
  const pend = Analyzer.q.length + Analyzer.busy;
  $('#anaStatus').classList.toggle('idle', !pend); $('#anaStatus').textContent = pend ? `Analisi: ${pend} in corso` : 'Analisi: completata';
  // linea sottile sotto l'intestazione: avanzamento del gruppo di brani in analisi, poi sparisce
  if (pend > (Analyzer._tot || 0) - (Analyzer._done || 0)) Analyzer._tot = (Analyzer._done || 0) + pend;
  try { SoulLive.queue(pend, Analyzer._tot || 0); } catch (e) { /* solo disegno */ }
  const bar = $('#anaBar');
  if (bar) {
    const tot = Analyzer._tot || 0, f = tot ? 1 - pend / tot : 1;
    bar.style.setProperty('--f', f.toFixed(3)); bar.classList.toggle('on', pend > 0);
    if (!pend) { Analyzer._tot = 0; Analyzer._done = 0; }
  }
}
function updateCounts() { $('#libcount').textContent = brani(Usb.pool().length); $('#emptyLib').hidden = lib.tracks.length > 0; updateAnaStatus(); }

// ricerca: tutte le parole, in qualunque ordine e senza badare agli accenti ("eminem lose", "perche")
const brani = (n) => (n === 1 ? '1 brano' : n + ' brani');
const fold = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘`]/g, "'");
const foldOf = (t) => { const r = t.title + ' ' + (t.artist || '') + ' ' + (t.name || ''); if (t._fr !== r) { t._fr = r; t._f = fold(r); } return t._f; };
// una parola può essere anche i BPM (con 1,5 di tolleranza) o la tonalità ("8a", "la min")
function finds(q) {
  const s = fold(q).trim(), w = s.split(/\s+/).filter(Boolean).map((x) => [x, /^\d{2,3}([.,]\d+)?$/.test(x) ? parseFloat(x.replace(',', '.')) : NaN]);
  return (t) => {
    const f = foldOf(t); let a; const v = () => a || (a = rowData(t) || {});
    return w.every(([x, n]) => f.includes(x) || (n === n && v().key && Math.abs(trackBpm(t) - n) < 1.5) || (v().key && fold(a.key.camelot) === x)) || !!(v().key && fold(a.key.name) === s);
  };
}
function libFiltered() {
  const q = lib.q.trim();
  const view = lib.view || 'all', dev = view.startsWith('usb:') ? view.slice(4) : '';
  let arr = view === 'played' || dev ? lib.tracks.slice() : Usb.pool();
  const plv = Playlists.viewNode(view); lib.pos = null;
  if (plv) arr = Playlists.shown(plv);
  if (view === 'played') arr = arr.filter(t => t.wasPlayed);
  if (Jam.inShelf()) arr = Jam.tracks(view);
  if (dev) { arr = sortTracks(arr.filter(t => Usb.on(t, dev)), lib.sort.k, lib.sort.dir); lib.pos = new Map(arr.map((t, i) => [t.id, i + 1])); } // la chiavetta si conta da 1, come una playlist
  if (view === 'A' || view === 'B') {
    const d = decks[view];
    if (d && d.track && d.track.a) {
      // in cima i mix che hai ricordato, poi i consigli per il prossimo brano: stesso punteggio della coda Automix (tempo che sale a piccoli passi, tonalità, energia)
      const sc = new Map(arr.filter(t => t.a && t !== d.track).map(t => [t.id, Automix.pairScore(d.track, t, 0) + (Pairs.has(d.track, t) ? 1e6 : 0)]));
      arr = arr.filter(t => sc.has(t.id));
      if (!q && lib.sort.k === 'idx') return arr.sort((x, y) => sc.get(y.id) - sc.get(x.id));
    } else arr = [];
  }
  if (q) {
    arr = arr.filter(finds(q));
  }
  const { k, dir } = lib.sort;
  if (plv || dev) return arr; // già nell'ordine scelto (Playlists.shown; la chiavetta qui sopra)
  if (k === 'idx' && lib.pos) return arr; // playlist del socio: nel suo ordine
  return sortTracks(arr, k, dir);
}
const ANA_SORT = new Set(['bpm', 'key', 'genre', 'dur']);
// genere da mostrare: quello scritto nel file; se manca, quello di genres.js (own = false: solo stimato, più tenue)
function genreView(t) {
  const own = t.gm ? '' : (t.genre || '').split('; ').map(x => x.trim()).find(x => x && !Genres.JUNK.test(x.toLowerCase())); if (own) return { name: own, own: true };
  const g = Genres.of(t); return g && g.id !== 'altro' ? { name: Genres.name(g.id), own: !g.est } : null;
}
function genreHtml(t) { const g = genreView(t); return g ? `<span class="gen${g.own ? '' : ' est'}" title="${escapeHtml(g.name)}${g.own ? '' : ', stimato'}">${escapeHtml(g.name.replace('Trap italiana', 'Trap ITA').replace('Trap americana', 'Trap USA').replace('Funk brasiliano', 'Funk BR'))}</span>` : ''; }
const AZ = new Intl.Collator('it', { numeric: true, sensitivity: 'base' });
// chi non ha ancora il valore (analisi in corso, artista vuoto) resta in fondo in tutti e due i sensi
function sortTracks(arr, k, dir) {
  const val = (t) => k === 'idx' ? Math.abs(t.id) : k === 'title' ? t.title.trim() : k === 'artist' ? t.artist.trim() : k === 'genre' ? (genreView(t) || {}).name : k === 'file' ? Quality.score(t) : !rowData(t) ? null : k === 'bpm' ? trackBpm(t) : k === 'key' ? rowData(t).key.camelotNum * 2 + (rowData(t).key.camelotLetter === 'B' ? 1 : 0) : rowData(t).duration;
  const m = new Map(arr.map(t => [t, val(t)])), no = (v) => v == null || v === '';
  return arr.sort((x, y) => { const a = m.get(x), b = m.get(y); if (no(a) || no(b)) return no(a) - no(b); return (typeof a === 'string' ? AZ.compare(a, b) : a - b) * dir; });
}
// clic su una colonna o su "Per BPM": primo clic crescente (A-Z), secondo decrescente (Z-A)
function sortLib(k) {
  lib.sort = { k, dir: lib.order !== 'compat' && lib.sort.k === k ? -lib.sort.dir : 1 }; lib.order = 'pl';
  renderLibrary(); updateLibHeader();
}
function markSort() {
  $$('th[data-sort]').forEach(th => { const on = lib.order !== 'compat' && lib.sort.k === th.dataset.sort; if (on) th.setAttribute('aria-sort', lib.sort.dir > 0 ? 'ascending' : 'descending'); else th.removeAttribute('aria-sort'); });
}
// copertine in libreria: miniature lette una alla volta e solo per le righe che si vedono (oggetto Cover, comandi a mano)
function covHtml(t) { return t.cover ? `<i class="cov" style="background-image:url('${t.cover}')"></i>` : '<i class="cov none"></i>'; }
const LibCovers = {
  q: [], busy: false,
  watch(tr) {
    if (typeof Cover === 'undefined' || !window.IntersectionObserver) return;
    this.io = this.io || new IntersectionObserver(es => { for (const e of es) if (e.isIntersecting) { this.io.unobserve(e.target); this.q.push(e.target); } this.next(); }, { root: $('#lib'), rootMargin: '120px' });
    this.io.observe(tr);
  },
  reset() { if (this.io) this.io.disconnect(); this.q.length = 0; },
  async next() {
    if (this.busy) return; this.busy = true;
    while (this.q.length) {
      const tr = this.q.shift(); if (!tr.isConnected) continue;
      const t = lib.tracks.find(x => x.id === +tr.dataset.id); if (!t) continue;
      let u = t.cover; if (u === undefined) try { u = await Cover.get(t); } catch (e) { }
      const c = tr.querySelector('.cov'); if (u && c) { c.classList.remove('none'); c.style.backgroundImage = `url('${u}')`; }
    }
    this.busy = false;
  }
};
function rowHtml(t) {
  const a = rowData(t);
  const st = t.peer && Jam.joined ? `<span class="status mate">${escapeHtml(Jam.mate)}</span>` : t.status === 'pronto' ? '' : `<span class="status ${t.status === 'errore' ? 'err' : ''}">${t.status}</span>`;
  return `<td class="num">${lib.pos && lib.pos.get(t.id) || Math.abs(t.id)}</td><td title="${escapeHtml(t.name)}">${covHtml(t)}${escapeHtml(t.title)} ${st}</td><td>${escapeHtml(t.artist)}</td>` +
    `<td class="num">${a ? trackBpm(t).toFixed(1) : '--'}</td><td>${a ? keyChip(a.key.camelotNum, a.key.camelotLetter) : '--'}</td>` +
    `<td>${genreHtml(t)}</td><td class="num">${a ? fmtDur(a.duration) : '--'}</td>${Quality.html(t)}` +
    `<td class="act"><div class="rowact"><button data-act="A">A</button> <button data-act="B">B</button> <button data-act="N" title="Suona dopo questo" aria-label="Suona dopo questo"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V6M6.5 11.5L12 6l5.5 5.5M5 3h14"/></svg></button> <button data-act="Q" title="Metti in coda nell'Automix">+Q</button> <button data-act="M" title="Mostra con quali brani si abbina meglio (BPM e tonalità)" aria-label="Abbina"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><circle cx="9" cy="12" r="5.5"/><circle cx="15" cy="12" r="5.5"/></svg></button> ${t.got ? `<button data-act="DL" title="Scarica sul PC" aria-label="Scarica sul PC">${Friends.I.down}</button> ` : ''}${Playlists.editable(Playlists.atView(lib.view)) ? '<button data-act="up" title="Sposta su">↑</button> <button data-act="down" title="Sposta giù">↓</button> <button data-act="PX" title="Togli dalla playlist">−</button>' : '<button data-act="P" title="Aggiungi alla playlist attiva (o trascina il brano su una playlist)">+P</button> <button data-act="X" title="Togli dalla libreria">✕</button>'}</div></td>`;
}
// Righe della tabella: con liste lunghe stanno nella pagina solo quelle vicine a quelle visibili, il resto è spazio vuoto sopra e sotto.
// Così cambiare ordine a 400 brani costa come cambiarlo a 60 (prima il browser rimisurava tutto: 0,2-0,6 s di blocco).
const LibRows = {
  ALL: 60, PAD: 24, NEAR: 4, pad: 24, arr: [], h: 37, hk: '', a: 0, b: 0, up: null, dn: null,
  row(i, anim) {
    const t = this.arr[i], tr = document.createElement('tr'); tr.className = (anim >= 0 ? 'trk in' : 'trk') + (t.peer ? ' peer' : ''); if (anim >= 0) tr.style.animationDelay = (anim * 14) + 'ms';
    tr.dataset.id = t.id; tr.draggable = true; tr.innerHTML = rowHtml(t); markRow(tr); if (t.cover === undefined) LibCovers.watch(tr); return tr;
  },
  gap() { const tr = document.createElement('tr'), td = tr.insertCell(); tr.className = 'sp'; td.colSpan = 9; return tr; },
  // altezza della lista da un osservatore: chiederla alla pagina subito dopo averla cambiata la farebbe rimisurare tutta
  view() { const box = $('#lib'); if (!this.ro) { this.vh = box.clientHeight; (this.ro = new ResizeObserver(() => { this.vh = box.clientHeight; })).observe(box); } return this.vh || 600; },
  range(top) { const n = this.arr.length, v = Math.ceil(this.view() / this.h), i = clamp(Math.floor((top == null ? $('#lib').scrollTop : top) / this.h), 0, Math.max(0, n - v)); return [Math.max(0, i - this.pad), Math.min(n, i + v + this.pad), i, Math.min(n, i + v + 1)]; },
  size() { for (const [tr, n] of [[this.up, this.a], [this.dn, this.arr.length - this.b]]) { tr.hidden = !n; tr.firstChild.style.height = n * this.h + 'px'; } },
  set(arr, quiet) {
    const body = $('#libBody'), box = $('#lib'), top = box.scrollTop, all = arr.length <= this.ALL; this.arr = arr;
    this.pad = this.NEAR; clearTimeout(this.w); if (!all) this.w = setTimeout(() => this.widen(), 160); // subito le righe che si vedono, quelle intorno appena il tocco ha avuto risposta
    const [from, to, v, e] = this.range(top), h0 = this.h;
    if (all) { this.a = 0; this.b = arr.length; this.up = this.dn = null; } else { this.a = from; this.b = to; }
    const rows = []; for (let i = this.a, k = 0; i < this.b; i++) rows.push(this.row(i, !quiet && i >= v && i < e && k < 24 ? k++ : -1));
    if (!all) { this.up = this.gap(); this.dn = this.gap(); this.size(); rows.unshift(this.up); rows.push(this.dn); }
    body.replaceChildren(...rows);
    if (this.hk !== this.key()) this.fit();
    if (top) { if (box.scrollTop !== top) box.scrollTop = top; this.scroll(); } else if (h0 !== this.h) this.scroll(); // dalla cima non c'è niente da rimettere a posto
  },
  widen() { this.pad = this.PAD; this.scroll(); },
  // l'altezza cambia solo con la finestra o la densità: senza motivo non si rimisura (misurare blocca la pagina)
  key() { const c = document.body.classList; return innerWidth + 'x' + innerHeight + c.contains('density-compact') + c.contains('browse'); },
  // altezza vera di una riga (cambia con la finestra bassa): gli spazi vuoti si calcolano da qui
  fit() { this.hk = this.key(); this.hh = $('#lib thead').offsetHeight; const tr = this.up && this.up.nextSibling, h = tr && tr !== this.dn ? tr.getBoundingClientRect().height : 0; if (h > 10 && Math.abs(h - this.h) > 0.05) { this.h = h; this.size(); } },
  // scorrendo si tolgono le righe uscite da un lato e si aggiungono quelle che stanno per entrare dall'altro
  scroll() {
    if (!this.up) return; const [a, b, i, e] = this.range(), n = this.arr.length;
    const min = Math.min(8, this.pad - 1);
    if ((this.a === 0 || i - this.a >= min) && (this.b === n || this.b - e >= min)) return;
    const body = $('#libBody'), keep = a < this.b && b > this.a;
    if (!keep) { while (this.up.nextSibling !== this.dn) this.up.nextSibling.remove(); this.a = this.b = a; }
    while (this.a < a) { this.up.nextSibling.remove(); this.a++; }
    while (this.b > b) { this.dn.previousSibling.remove(); this.b--; }
    if (this.a > a) { const f = document.createDocumentFragment(); for (let k = a; k < this.a; k++) f.append(this.row(k, -1)); body.insertBefore(f, this.up.nextSibling); this.a = a; }
    if (this.b < b) { const f = document.createDocumentFragment(); for (let k = this.b; k < b; k++) f.append(this.row(k, -1)); body.insertBefore(f, this.dn); this.b = b; }
    this.size();
  }
};
// quiet: ridisegna senza animazione d'ingresso e senza perdere il punto in cui si era arrivati
function renderLibrary(quiet) { LibCovers.reset(); LibRows.set(libFiltered(), quiet); markSort(); updateCounts(); if ($('#plBar').dataset.n !== '' + lib.tracks.length) updateLibHeader(); }
// le righe cambiate si ridisegnano insieme: al fotogramma dopo, oppure ogni 250 ms quando ne arrivano tante (ogni volta il browser rimisura tutta la tabella)
const dirtyRows = new Set(); let rowsTimer = 0, rowsFrame = 0, rowsBusy = 0;
function renderRow(t) {
  dirtyRows.add(t); if (lib.sel === t) Info.render(t);
  if (rowsTimer) return;
  const wait = rowsBusy - performance.now();
  if (wait > 0) rowsTimer = setTimeout(flushRows, wait);
  else { rowsTimer = setTimeout(flushRows, 120); rowsFrame = requestAnimationFrame(flushRows); } // il timer serve a finestra nascosta
}
function flushRows() {
  clearTimeout(rowsTimer); cancelAnimationFrame(rowsFrame); rowsTimer = 0;
  if (dirtyRows.size < 4) for (const t of dirtyRows) { const tr = $(`#libBody tr[data-id="${t.id}"]`); if (tr) tr.innerHTML = rowHtml(t); }
  else { const rows = new Map([...$('#libBody').children].map(tr => [tr.dataset.id, tr])); for (const t of dirtyRows) { const tr = rows.get(String(t.id)); if (tr) tr.innerHTML = rowHtml(t); } }
  if (dirtyRows.size > 8) rowsBusy = performance.now() + 250;
  dirtyRows.clear();
}
function markRow(tr) {
  const id = +tr.dataset.id;
  tr.classList.toggle('playingA', !!(decks.A && decks.A.track && decks.A.track.id === id));
  tr.classList.toggle('playingB', !!(decks.B && decks.B.track && decks.B.track.id === id));
  tr.classList.toggle('sel', !!(lib.sel && lib.sel.id === id));
  tr.classList.toggle('mate', !!Pairs.mates && Pairs.mate(byId(id)));
  tr.classList.toggle('both', Jam.on && Jam.owner(byId(id)) == null);
}
function renderLibraryMarks() { $$('#libBody tr.trk').forEach(markRow); }
const _byIdMap = new Map();
const byId = (id) => {
  const n = +id, c = _byIdMap.get(n);
  if (c && c.id === n && lib.tracks.includes(c)) return c;
  const t = n < 0 ? Jam.byId(n) : lib.tracks.find(x => x.id === n);
  if (t) _byIdMap.set(n, t); else _byIdMap.delete(n);
  return t;
};

// ======================= Scheda Abbina =======================
const Mashup = {
  following: true, base: null,
  show(t) { this.base = t; if (!$('#tab-mashup').hidden) this.render(); }, // a scheda chiusa si disegna quando la apri
  refreshIfFollowing() { if (this.base && !$('#tab-mashup').hidden) this.render(); },
  render() {
    if (!PLAN.has('mashup')) { $('#mashHead').textContent = 'Gli abbinamenti fanno parte del piano Pro.'; return; }
    const t = this.base || (focusDeck && focusDeck.track) || (decks.A.track) || null, head = $('#mashHead'), list = $('#mashList');
    list.innerHTML = ''; this.shown = t; // il brano dell'elenco: senza una scelta in libreria è quello del deck
    if (!t) return;
    if (!t.a) { head.innerHTML = `<b>${escapeHtml(t.title)}</b>: analisi in corso…`; return; }
    const bv = trackView(t), on = Keylock.on, locked = decks.A.track === t ? on.B : decks.B.track === t ? on.A : on.A && on.B;
    head.innerHTML = `<div class="tk">${covHtml(t)}<div><b>${escapeHtml(t.title)}</b><span>${bv.bpm.toFixed(1)} BPM</span></div>${keyChip(bv.key.camelotNum, bv.key.camelotLetter)}</div>`;
    const res = [];
    for (const o of Usb.pool()) {
      if (o === t || !o.a) continue;
      const c = compat(bv, trackView(o), locked);
      const type = c.key.s >= 0.85 && c.bpmDiff <= 0.03 ? 'mashup' : c.key.s > 0 && c.bpmDiff <= 0.08 ? 'armonico' : 'creativo';
      res.push({ o, c, type });
    }
    res.sort((x, y) => y.c.score - x.c.score);
    const n = { all: res.length, mashup: 0, armonico: 0, creativo: 0 }; res.forEach(r => n[r.type]++);
    const LBL = { all: 'Tutti', mashup: 'Vicini', armonico: 'Armonico', creativo: 'Creativo' };
    const EXPL = { all: 'Dal più compatibile. Il numero è la % di compatibilità.',
      mashup: 'Stesso tempo e tonalità: adatti a uno switch lungo.',
      armonico: 'Transizione pulita, senza stonature.',
      creativo: 'BPM o tonalità lontani: switch a effetto.' };
    const f = this.filter || 'all';
    const seg = document.createElement('div'); seg.className = 'seg am-seg mfilter';
    seg.innerHTML = ['all', 'mashup', 'armonico', 'creativo'].map(k => `<button data-mf="${k}" class="${k === f ? 'on' : ''}">${LBL[k]} <small>${n[k]}</small></button>`).join('');
    seg.onclick = (e) => { const b = e.target.closest('[data-mf]'); if (!b) return; this.filter = b.dataset.mf; this.render(); };
    list.appendChild(seg);
    const ex = document.createElement('div'); ex.className = 'hint mexpl'; ex.innerHTML = EXPL[f]; list.appendChild(ex);
    if (!res.length) { list.insertAdjacentHTML('beforeend', '<div class="hint">Aggiungi altri brani alla libreria per vedere gli abbinamenti.</div>'); return; }
    const shown = res.filter(r => f === 'all' || r.type === f);
    if (!shown.length) list.insertAdjacentHTML('beforeend', `<div class="hint">Nessun brano di tipo ${LBL[f]} per questo brano. Prova un altro filtro.</div>`);
    for (const { o, c, type } of shown.slice(0, 60)) {
      const pct = Math.round(c.score * 100);
      const pctBpm = ((c.ratio - 1) * 100);
      const bpmTxt = `${trackBpm(o).toFixed(1)} BPM${c.mult !== 1 ? (c.mult > 1 ? ' (doppio)' : ' (metà)') : ''}`;
      const diffTxt = Math.abs(pctBpm) < 0.5 ? 'stesso tempo' : `${pctBpm > 0 ? '+' : ''}${pctBpm.toFixed(1)}% di tempo`;
      const why = type === 'mashup' ? 'Vicini: stesso tempo, tonalità che non stona.' : type === 'armonico' ? 'Transizione pulita: tonalità compatibile, tempo vicino.' : 'Mix con switch a effetto: ' + (c.bpmDiff > 0.08 ? 'tempo lontano' : '') + (c.bpmDiff > 0.08 && c.key.s === 0 ? ' e ' : '') + (c.key.s === 0 ? 'tonalità che stonerebbe' : '') + '.';
      const div = document.createElement('div'); div.className = 'sug'; div.draggable = true;
      div.title = `${why} ${bpmTxt}, ${diffTxt}, ${c.key.label}. Trascinalo su un deck per caricarlo`; div.dataset.cov = o.id;
      div.innerHTML = `${covHtml(o)}<div class="t"><b>${escapeHtml(o.title)}</b><span class="mdata">${trackBpm(o).toFixed(1)} · ${diffTxt}</span></div>` +
        `${keyChip(o.a.key.camelotNum, o.a.key.camelotLetter)}<div class="score s${pct > 85 ? 3 : pct > 70 ? 2 : 1}">${pct}<small>%</small></div>` +
        `<span class="qbs"><button class="qb" data-try="${o.id}" title="Prova: carica i due brani sincronizzati, allineati sulle frasi" aria-label="Prova">${AutomixUI.svg('M8 5.5v13l10-6.5z')}</button><button class="qb" data-q="${o.id}" title="Aggiungi alla coda dell'Automix" aria-label="Metti in coda">${AutomixUI.svg('M12 5v14M5 12h14')}</button></span>`;
      list.appendChild(div);
    }
    AutomixUI.covers(list);
  },
  async tryPair(baseT, otherT) {
    resumeAudio();
    if ((Guard.onAir(decks.A) || Guard.onAir(decks.B)) && !Guard.ask('try' + otherT.id, 'C\'è musica in onda: clicca di nuovo per fermarla e provare i due brani')) return;
    if (Automix.on) Automix.stop();
    const okA = await decks.A.load(baseT, { force: true }); const okB = await decks.B.load(otherT, { force: true });
    if (!okA || !okB || !decks.A.a || !decks.B.a) return;
    const A_ = decks.A, B_ = decks.B;
    const t = bestTempoRatio(A_.a.bpm, B_.a.bpm);
    B_.rateNow = t.r; B_.setRate(t.r); A_.rateNow = 1; A_.setRate(1);
    // parte entrambi dall'inizio della prima frase piena, allineati sul downbeat
    const kA = A_.a.introEnd, kB = B_.a.introEnd;
    const when = ctx.currentTime + 0.12;
    // abbassa i bassi di B per non sovrapporre due linee di basso
    mixerSet('B', 'low', -1); mixerSet('A', 'low', 0);
    setXfader(0.5);
    A_.play(when, A_.posOfBeat(kA)); B_.syncOn = true; B_.play(when, B_.posOfBeat(kB * 1));
    toast('Abbinamento in prova: bassi di B tagliati, entrambi a ' + A_.a.bpm.toFixed(1) + ' BPM');
  }
};

// ======================= Info brano =======================
const Info = {
  render(t) {
    const el = $('#infoBody');
    if (!t) { el.textContent = 'Seleziona un brano.'; return; }
    if (!t.a) { el.innerHTML = `<b>${escapeHtml(t.title)}</b><br>${t.status}`; return; }
    const a = gridView(t);
    const ph = a.phrases.map(p => `<i title="battuta ${Math.floor(p.beat / 4) + 1}" class="${p.low > 0.7 ? 'l' : ''}" style="height:${Math.round(14 + p.rel * 86)}%"></i>`).join('');
    const row = (k, v) => `<div class="ir"><span>${k}</span><b>${v}</b></div>`;
    el.innerHTML = `<div class="tk big" data-cov="${t.id}">${covHtml(t)}<div><b>${escapeHtml(t.title)}</b><span>${escapeHtml(t.artist || t.name)}</span></div></div>
      <div class="inum"><div><b>${a.bpm.toFixed(2)}</b><span>BPM</span></div><div>${keyChip(a.key.camelotNum, a.key.camelotLetter)}<span>${a.key.name}</span></div></div>
      <div class="seg am-seg imul"><button data-mult="0.5" title="Dimezza il BPM">÷2</button><button data-mult="1" title="Torna al BPM dell'analisi">Originale</button><button data-mult="2" title="Raddoppia il BPM">×2</button></div>
      <div class="istr" title="Struttura del brano a blocchi di 8 battute. Colorati: con i bassi pieni">${ph}</div>
      ${row('Genere', genreHtml(t) || '--')}${row('Intro', 'fino alla battuta ' + (Math.floor(a.introEnd / 4) + 1))}${row('Outro', 'dalla battuta ' + (Math.floor(a.outroStart / 4) + 1))}${row('Primo beat', `${a.firstBeat.toFixed(3)} s, downbeat sul ${a.barOffset + 1}`)}${row('Tonalità sicura al', Math.round(a.key.confidence * 100) + '%')}${row('File', escapeHtml(t.name))}`;
    AutomixUI.covers(el);
  }
};

// ======================= Automix =======================
// Regole (decise con l'utente):
// - BPM vicini: i due brani si incontrano a metà strada (Moves.meet), così nessuno dei due si sente tirato; dopo lo switch il nuovo scivola al suo BPM;
// - in jam resta il modo di prima: il nuovo al suo BPM originale, è il vecchio ad adattarsi;
// - con BPM molto diversi niente tempo tirato: switch con loop, vinyl, scratch, echo…;
// - tipo di switch casuale (mai due uguali di fila) oppure fisso, scelto dall'utente.
const FX = [
  { id: 'bassswap', name: 'Bass swap', kind: 'blend', beats: 0, desc: 'Blend lungo con scambio dei bassi' },
  { id: 'xfilter', name: 'Filtri incrociati', kind: 'blend', beats: 0, desc: 'Il nuovo si apre dal passa-basso, il vecchio sale col passa-alto' },
  { id: 'eqblend', name: 'EQ a tre bande', kind: 'blend', beats: 0, desc: 'Alti, medi e bassi passano uno alla volta' },
  { id: 'vocalswap', name: 'Scambio voce', kind: 'blend', beats: 0, desc: 'La voce del vecchio canta sulla base del nuovo, poi entra la nuova voce' },
  { id: 'weave', name: 'Incastro', kind: 'blend', beats: 0, desc: 'Il basso di un brano e la voce dell\'altro: ognuno suona solo quello che l\'altro lascia libero' },
  { id: 'breakdown', name: 'Blend nel break', kind: 'blend', beats: 0, desc: 'Dissolvenza morbida nel tratto senza bassi' },
  { id: 'looproll', name: 'Loop out 4→2', kind: 'fx', beats: 0, desc: 'Suonano insieme, poi il vecchio va in loop da 4, 2 e 1 beat mentre il nuovo cresce' },
  { id: 'hook', name: 'Parola in loop', kind: 'fx', beats: 4, desc: 'La parola o la frase più forte del brano che esce torna a tempo, in eco, mentre entra l\'intro del nuovo' },
  { id: 'bridge', name: 'Loop ponte', kind: 'fx', beats: 6, desc: 'Un colpo del vecchio si ripete e cambia passo da solo, dal suo BPM a quello del nuovo, senza cambiare nota' },
  { id: 'roll', name: 'Beat roll', kind: 'fx', beats: 4, desc: 'Suonano insieme, poi loop sempre più corti fino al drop' },
  { id: 'echo', name: 'Echo out', kind: 'fx', beats: 2, desc: 'Il vecchio si scioglie in un\'eco a tempo sotto il nuovo' },
  { id: 'brake', name: 'Vinyl brake', kind: 'fx', beats: 1, desc: 'Suonano insieme, poi il vecchio frena sul drop del nuovo' },
  { id: 'tapestop', name: 'Tape stop', kind: 'fx', beats: 2, desc: 'Suonano insieme, poi il nastro del vecchio rallenta fino al drop' },
  { id: 'backspin', name: 'Backspin', kind: 'fx', beats: 1, desc: 'Suonano insieme, poi il disco del vecchio gira all\'indietro' },
  { id: 'scratch', name: 'Scratch', kind: 'fx', beats: 2, desc: 'Suonano insieme, poi scratch a tempo sul vecchio sopra il nuovo' },
  { id: 'spinback', name: 'Spinback', kind: 'fx', beats: 2, desc: 'Suonano insieme, poi un disco tirato indietro di scatto che perde forza fino al drop' },
  { id: 'longspin', name: 'Long backspin', kind: 'fx', beats: 6, desc: 'Suonano insieme, poi il disco gira all\'indietro a lungo, sempre più lento' },
  { id: 'baby', name: 'Baby scratch', kind: 'fx', beats: 4, desc: 'Suonano insieme, poi la mano scratcha il vecchio avanti e indietro, due volte larga e due stretta, fino al drop' },
  { id: 'rewind', name: 'Rewind', kind: 'fx', beats: 3, desc: 'Suonano insieme, poi il disco riportato indietro a mano, giro dopo giro' },
  { id: 'release', name: 'Release', kind: 'fx', beats: 2, desc: 'Suonano insieme, poi due lasciate di disco, secche e a tempo, prima del drop' },
  { id: 'drag', name: 'Drag', kind: 'fx', beats: 2, desc: 'Suonano insieme, poi una nota trascinata a mano che sale e ricade sul drop' },
  { id: 'transformer', name: 'Transformer', kind: 'fx', beats: 8, desc: 'Suonano insieme, poi la mano scratcha il vecchio e il fader lo taglia a raffica fino al drop' },
  { id: 'filter', name: 'Filter sweep', kind: 'fx', beats: 8, desc: 'Il vecchio sale piano col passa-alto mentre il nuovo si apre' },
  { id: 'reverb', name: 'Reverb wash', kind: 'fx', beats: 2, desc: 'Il vecchio si allontana in un lungo riverbero mentre il nuovo cresce' },
  { id: 'slam', name: 'Taglio sul drop', kind: 'fx', beats: 0, desc: 'Suonano insieme, il vecchio perde i bassi e il nuovo esplode sul drop' },
  { id: 'silence', name: 'Pausa e drop', kind: 'fx', beats: 2, desc: 'Suonano insieme, un beat di vuoto e poi il drop del nuovo' }
];
const fxById = (id) => FX.find(f => f.id === id);
const STYLE_NAMES = Object.fromEntries(FX.map(f => [f.id, f.name]));
const RANDOM_POOLS = {
  near: ['bassswap', 'eqblend', 'eqblend', 'vocalswap', 'xfilter', 'breakdown', 'looproll', 'looproll', 'roll', 'echo', 'filter'],      // BPM entro l'8%
  mid: ['looproll', 'looproll', 'echo', 'brake', 'baby', 'spinback', 'rewind', 'release', 'drag', 'transformer', 'roll', 'tapestop', 'reverb'],                      // 8-20%
  far: ['brake', 'baby', 'backspin', 'echo', 'tapestop', 'roll', 'reverb', 'brake', 'spinback', 'longspin', 'rewind', 'release', 'drag', 'transformer', 'silence', 'slam']               // oltre il 20%
};
// set "veloce" (trap, reggaeton, hip hop): come nei set latini/open format, tagli corti e drop secchi, blend brevi.
// Pesi presi dal set di riferimento (Maloney, hip hop/baile funk, misurato sul segnale): ~55% dei cambi = bassi del vecchio
// tolti per 1-4 battute e nuovo pieno sull'1 della frase ("Taglio sul drop"), ~15% = 1 beat di silenzio prima del drop,
// filtri e blend lunghi rari, effetti "da computer" quasi mai.
// Vega (2026-12-21): i cambi secchi non piacciono, i due brani devono suonare insieme più a lungo. Taglio e pausa restano, ma meno spesso.
const FAST_POOLS = {
  near: ['bassswap', 'bassswap', 'eqblend', 'xfilter', 'vocalswap', 'vocalswap', 'looproll', 'looproll', 'reverb', 'reverb', 'echo', 'filter', 'slam', 'slam', 'silence', 'baby', 'spinback', 'longspin', 'rewind', 'release', 'drag', 'transformer', 'backspin', 'roll'],
  mid: ['looproll', 'looproll', 'reverb', 'reverb', 'echo', 'echo', 'slam', 'silence', 'backspin', 'brake', 'baby', 'spinback', 'longspin', 'rewind', 'release', 'drag', 'transformer', 'roll'],
  far: ['reverb', 'reverb', 'echo', 'echo', 'brake', 'backspin', 'baby', 'spinback', 'longspin', 'rewind', 'release', 'drag', 'transformer', 'tapestop', 'silence']
};
// stili senza blend lungo: si usano quando le tonalità si scontrano
const CUT_STYLES = ['slam', 'silence', 'echo', 'looproll', 'backspin', 'brake', 'roll', 'scratch', 'spinback', 'longspin', 'baby', 'rewind', 'release', 'drag', 'transformer', 'filter', 'reverb'];
const STEM_STYLES = ['vocalswap', 'weave']; // vogliono voce e base separate
const SEAM_IN = Float32Array.from([0, 0.36, 0.65, 0.88, 1]), SEAM_OUT = SEAM_IN.slice().reverse();
const sumDb = (e) => 10 * Math.log10(e.reduce((x, v) => x + 10 ** (v / 10), 0)); // tre fasce in dB, sommate
const Automix = {
  // switch scelto dal DJ nella scheda Switch (contorno bianco): vale una volta sola, per il prossimo, nei tempi dell'Automix; poi si torna come prima.
  // È un oggetto nuovo a ogni clic: chi risceglie lo stesso mentre sta suonando lo vuole anche dopo
  pick: null,
  setPick(id) {
    this.pick = id && fxById(id) ? { id } : null; AutomixUI.fxMarks(); this.replan(true);
    const p = this.plan, n = this.pick && STYLE_NAMES[id]; if (n) toast(this.on && !this.trans && p && p.style !== id ? `"${n}" non va con questi due brani: faccio "${STYLE_NAMES[p.style]}"` : `Prossimo switch: ${n}`);
  },
  oneShot: false, lastStyle: null, recent: [],
  on: false, queue: [], lead: null, plan: null, trans: null, timer: null, played: new Set(), broken: new Set(), firstMix: false,
  cross: null, // deck del socio (C o D) verso cui va il prossimo switch, quando tocca a lui (jam.js)
  get to() { return this.cross || (this.lead && this.lead.other); },
  // brani chiesti dal DJ uno per uno, id → 'next' (suona dopo) o 'queue' (in coda). In coda stanno davanti a playlist e percorso, prima i 'next',
  // ognuno in ordine di richiesta: chi chiede dopo si mette dietro, non sostituisce
  wish: new Map(), coming: null, // coming = brano pronto (o in caricamento) sul deck libero
  whole: null, // brano da lasciare finire: vale solo per lui
  get mode() { return this.whole && this.lead && this.lead.track === this.whole ? 'end' : $('#amPoint').value || 'smart'; },
  setWhole(v) {
    const d = this.trans ? this.trans.I : this.lead; if (!this.on || !d || !d.track) { toast('Vale con l\'Automix acceso'); return false; }
    this.whole = v ? d.track : null; const O = this.lead, p = this.plan;
    if (p && !this.trans && O.a && this.to.a) this.plan = Jam.plan(O, this.to, this.mode, p.sel === 'random' ? p.style : p.sel);
    this.status(); return true;
  },
  get L() { const v = $('#amLen').value; return v === 'auto' ? 'auto' : +v; },
  // drop del brano guardando i bassi nella wave: la prima battuta in cui i bassi entrano pieni (e prima erano bassi),
  // vicino alla fine dell'intro stimata a frasi. Precisione al beat (allineato alla battuta).
  // Primo drop: la PRIMA battuta in cui i bassi entrano e restano (almeno 4 battute), non la più forte del brano. Prima si cercava attorno al
  // primo blocco "pieno", e quando la strofa era più leggera del ritornello il nuovo entrava col primo drop già passato.
  dropOf(b) {
    if (b._drop != null) return b._drop;
    const base = b.introEnd < b.nBeats * 0.5 ? b.introEnd : b.mixIn, lb = b.lowBeats;
    if (!lb || lb.length < 32) return (b._drop = base);
    const srt = Array.from(lb).sort((x, y) => x - y), hi = srt[Math.floor(srt.length * 0.75)] || 1, mean = (x, y) => { x = Math.max(0, x); y = Math.min(lb.length, y); let s = 0; for (let i = x; i < y; i++) s += lb[i]; return y > x ? s / (y - x) : 0; };
    const bar0 = b.barOffset, to = Math.min(b.nBeats - 17, b.nBeats * 0.6), solid = (k) => mean(k, k + 4) >= hi * 0.4 && mean(k, k + 8) >= hi * 0.5 && mean(k, k + 16) >= hi * 0.5;
    // la battuta prima è solo la rullata? Se sul suo 1 cade già un basso pieno no: quello è il primo colpo del drop, e saltarlo si sente
    const roll = (k) => mean(k + 4, k + 8) > mean(k, k + 4) * 1.7 && lb[k] < hi * 0.6;
    // brano che parte già con i bassi: il drop è dove finisce l'intro secondo le parti, se c'è un'intro
    const first = bar0 + Math.max(0, Math.round((b.firstSoundBeat - bar0) / 4)) * 4;
    if (solid(first)) {
      const x = (b.sec || []).find(x => x.beat >= first + 8 && x.beat <= first + 64);
      if (x && ['intro', 'silenzio', 'strumentale'].includes(x.from) && !['intro', 'silenzio'].includes(x.to)) return (b._drop = x.beat);
      // altrimenti il rientro di basso più netto attorno al primo blocco pieno ("Para com a mão": beat 37, "Victory Lap": 41), entro 96 beat
      let best = base, bestS = -1;
      for (let k = bar0 + Math.ceil((Math.max(b.mixIn + 4, base - 32) - bar0) / 4) * 4; k <= Math.min(b.nBeats - 9, base + 32, first + 96); k += 4) {
        const aft = mean(k, k + 8), bef = mean(k - 4, k); if (aft < hi * 0.75 || bef > aft * 0.6) continue;
        const q = (aft - bef) / hi - Math.abs(k - base) / 96 + (((k - b.phraseOffset) % 16 + 16) % 16 === 0 ? 0.15 : 0) + ((b.sec || []).some(x => x.beat === k) ? 0.2 : 0);
        if (q > bestS) { bestS = q; best = k; }
      }
      return (b._drop = best <= first + 96 ? best : first);
    }
    // il primo blocco pieno è lontanissimo (oltre 96 beat e un minuto): se prima i bassi entrano già, anche più leggeri, il brano comincia lì.
    // Entrare al ritornello finale salta mezza canzone ("Lontano": beat 164, pollice giù)
    const near = (d) => {
      if (d <= first + 96 || d * b.beatLen < 60) return d;
      for (let k = bar0; k <= first + 96; k += 4) { const m = mean(k, k + 8); if (k > b.mixIn && m >= hi * 0.3 && mean(k, k + 16) >= hi * 0.3 && mean(k - 8, k) <= m * 0.55) return roll(k) ? k + 4 : k; }
      return d;
    };
    for (let k = bar0; k <= to; k += 4) if (k > b.mixIn && solid(k) && mean(k - 8, k) <= mean(k, k + 8) * 0.55) return (b._drop = near(roll(k) ? k + 4 : k));
    // i bassi salgono piano, senza un ingresso netto: fine dell'intro secondo le parti, altrimenti il primo blocco pieno
    const x = (b.sec || []).find(x => x.from === 'intro' && x.to !== 'intro' && x.beat <= to); return (b._drop = near(x ? x.beat : base));
  },
  // quanti beat suonano insieme i due brani prima del drop del nuovo. 32 di solito, 16 se le tonalità stonano o i tempi sono lontani.
  // Se Vega mixa a mano, conta la lunghezza dei suoi mix (Set memory). Poi si adatta all'intro del nuovo, mai sotto i 16.
  autoLen(o) {
    const short = o.bl && o.bl * 16 < 8.5 ? 24 : 16; // sopra i 113 BPM 16 beat passano in un attimo: 24, circa 10 secondi
    if (o.diff > 0.1) return short;
    const mine = SetMemory.len(false, o.genre); // 64 beat insieme solo in house e techno: con rap e reggaeton diventa confusione
    let K = mine ? Math.min(mine, o.pace === 'club' || (Styles.src(9) && o.genre === 'club') ? 64 : 32) : o.pace === 'club' && o.keyS >= 0.8 ? 64 : 32;
    if (o.keyS < 0.4) K = Math.min(K, short);
    // intro corta: da 8 beat in su si ripete in loop fino ad arrivare a 32, più corta di così ci si ferma a 16
    if (o.intro < K) K = o.intro >= 32 ? Math.floor(o.intro / 16) * 16 : o.intro >= 8 ? Math.min(K, 32) : Math.min(K, short);
    return o.pace !== 'club' && !mine && o.bl && K * o.bl > Moves.LONG ? 24 : K; // sui brani lenti 32 beat trascinano
  },
  // la stessa canzone in due file (Same): in coda ne entra una sola
  add(t) {
    if (!t) return; if (Jam.on && !this.oneShot) return B2B.addTrack(t); // in jam la coda è una sola, quella di tutti e due
    if (this.aired(t)) return false;
    if (this.next1 && Same.copy(this.next1, t)) { toast(`"${t.title}" è già il prossimo`); return false; }
    if (this.queue.some(x => this.wish.has(x.id) && Same.copy(x, t))) { toast(`"${t.title}" è già in coda`); return false; }
    this.put(t, 'queue');
  },
  // "Suona dopo": il primo diventa il prossimo, anche al posto di quello scelto dall'Automix; i successivi si mettono in fila dietro.
  // Torna la frase da mostrare, false se non si può (e l'ha già detto)
  async next(t) {
    if (!t) return false; if (Jam.on && !this.oneShot) return B2B.addTrack(t, true) !== false && `In cima alla coda: ${t.title}`;
    if (this.aired(t)) return false;
    const c = this.next1, O = this.lead; if (c && Same.copy(c, t)) { this.wish.set(c.id, 'next'); return `"${t.title}" è già il prossimo`; }
    const free = this.on && !this.oneShot && !this.trans && !this._re && O && O.a && !O.remote && !(c && this.wish.has(c.id)) && !(this.plan && (this.plan.mode === 'now' || (O.playing && (O.buffer.duration - O.pos) / O.rate < 12)));
    if (!free) { this.put(t, 'next'); const i = this.queue.indexOf(t), b = i > 0 ? this.queue[i - 1] : c || (this.trans && this.trans.I.track); return i < 0 || !b ? `Prossimo: ${t.title}` : `"${t.title}" dopo "${b.title}"`; }
    this.queue = this.queue.filter(x => !Same.copy(x, t)); SetPath.own([t]);
    if (c && this.fromList && this.fromList.has(c)) this.queue.splice(this.spot('queue'), 0, c); // quello della playlist che era pronto suona subito dopo
    SetPath.chose(t, this.mineToo(c)); this.wish.set(t.id, 'next'); this.renderQueue(); await this.prepareNext(t); return `Prossimo: ${t.title}`;
  },
  // brano scelto dall'Automix da solo (non dal DJ, non da una playlist): se viene sostituito vuol dire che non andava
  mineToo(t) { return t && !this.wish.has(t.id) && !(this.fromList && this.fromList.has(t)) ? t : null; },
  aired(t) { const d = this.on && !this.oneShot && (this.trans ? this.trans.I : this.lead); if (!d || !Same.copy(d.track, t)) return false; toast(`"${t.title}" è già in onda`); return true; },
  get next1() { return this.on && !this.trans ? this.coming : null; },
  spot(how, q = this.queue) { let i = 0; for (let w; i < q.length && (w = this.wish.get(q[i].id)) && (how === 'queue' || w === 'next');) i++; return i; },
  // mentre il prossimo si sta caricando o analizzando non si rifà la scelta: quello già tolto dalla coda andrebbe perso
  put(t, how) {
    SetPath.chose(t);
    const q = this.queue.filter(x => !Same.copy(x, t)); q.splice(this.spot(how, q), 0, t); this.wish.set(t.id, how); SetPath.own([t]); this.queue = q;
    Analyzer.bump(t); this.renderQueue(); SetPath.sync(); if (this.on && !this.plan && !this.trans && !this._loading && !this._wait) this.prepareNext();
  },
  addMany(list) { if (Jam.on) { list.forEach(t => B2B.addTrack(t)); return; } list = Quality.up(list); SetPath.add(Same.unique(list, this.queue.slice(0, SetPath.fixed()).filter(t => !list.includes(t)))); this.renderQueue(); if (this.on && !this.plan && !this.trans) this.prepareNext(); },
  // un brano tolto dal DJ non viene riproposto dal percorso (se lo rimette lui, torna a valere); quello che sposta lui resta dove l'ha messo
  remove(i) { const [t] = this.queue.splice(i, 1); if (!t) return; this.wish.delete(t.id); SetPath.own([t]); SetPath.skip.add(t.id); this.renderQueue(); SetPath.sync(); },
  move(i, d) { if (i === 0 && d < 0) return this.first(); this.moveTo(i, i + d); },
  // "Sposta su" sul primo della coda: prende il posto del prossimo, chiunque l'avesse scelto. Quello esce, la coda scala di uno (Vega, 2/1/2027).
  // Il resto della coda resta com'è: non è un cambio di mood. A switch partito è già lui il prossimo, e resta primo
  first() {
    const t = this.queue[0], O = this.lead, c = this.next1; if (!t || (Jam.on && !this.oneShot)) return;
    if (!this.on || this.oneShot) { toast(`"${t.title}" è già il primo: l'Automix parte da qui`); return; }
    if (this.trans || this._re) { this.wish.set(t.id, 'next'); SetPath.own([t]); this.renderQueue(); toast(`"${t.title}" entra dopo questo switch`); return; }
    if (!O || !O.a || O.remote || this.aired(t)) return;
    const go = this._asap || (this.plan && this.plan.mode === 'now'); // "Mixa ora" già premuto: vale per il brano nuovo
    this.queue.shift(); SetPath.own([t]); if (c && c !== t) { SetPath.own([c]); SetPath.skip.add(c.id); }
    this.wish.set(t.id, 'next'); if (go) this._asap = t; const r = this.prepareNext(t); this.renderQueue(); toast(`Prossimo: ${t.title}`); return r;
  },
  moveTo(i, j) { const t = this.queue[i]; if (!t || j < 0 || j >= this.queue.length || i === j) return; this.queue.splice(i, 1);
    // spostato tra i brani chiesti ne fa parte anche lui, portato più giù no
    if (j <= this.spot('next')) this.wish.set(t.id, 'next'); else if (j <= this.spot('queue')) this.wish.set(t.id, 'queue'); else this.wish.delete(t.id);
    this.queue.splice(j, 0, t); SetPath.own([t]); this.renderQueue(); SetPath.sync(); },
  clear() { this.queue = []; this.wish.clear(); this.queueSource = ''; SetPath.reset(); this.renderQueue(); SetPath.sync(true); },
  // quanto "t" sta bene dopo "cur" (coda Automix, consigli in libreria). Il tempo segue il set di riferimento (Maloney):
  // resta fermo a lungo o SALE a piccoli passi (+1…+3% a cambio, mai giù), il salto grosso solo a metà/doppio tempo quando
  // si è già in alto (194 → 102). Modalità "Scala BPM" = quella curva; nelle altre il tempo vicino conta, ma scendere pesa un po'.
  tempoFit(cur, t, mode) {
    const cb = trackBpm(cur), tr = bestTempoRatio(trackBpm(t), cb), step = tr.r - 1; // > 0: il nuovo è più veloce
    if (mode === 'climb') {
      const g = this.genreOf(cur.a, cur);
      // reggaeton: il set di riferimento non sale a scala, suona i brani al loro BPM e salta anche di molto: il tempo conta poco
      if (this.freeBpm(g)) return Math.max(0.45, 1 - Math.abs(step) / 0.25);
      // house/techno: tempo vicino come sempre
      if (g === 'club') return Math.max(0, 1 - Math.abs(step) / 0.25);
      // trap: salita lenta (+1% circa); open format: gradini Maloney (+2% circa)
      const tgt = g === 'trap' ? 0.01 : 0.02, w = g === 'trap' ? 0.015 : 0.025;
      let f = step < -0.01 ? 0.3 * Math.max(0, 1 + (step + 0.01) / 0.04) : Math.exp(-(((step - tgt) / w) ** 2));
      if (tr.mult !== 1 && cb < 150) f *= 0.3; // metà/doppio tempo: solo in cima alla scala
      return f;
    }
    let f = Math.max(0, 1 - Math.abs(step) / 0.25);
    if (mode !== 'down' && step < -0.015) f *= 0.8;
    return f;
  },
  // "mood" del brano dalla wave già analizzata: quanto sono pieni bassi, medi e alti dopo l'intro (bassi lunghi o secchi,
  // hi-hat fitti o radi). Nel set di riferimento brani vicini hanno mood più simili del caso (p < 0,001): cambi graduali.
  moodOf(a) {
    if (a._mood !== undefined) return a._mood;
    const w = a.wave; if (!w || !w.low || !w.low.length) return (a._mood = null);
    const fps = w.fps || 100, i0 = Math.min(w.low.length - 1, Math.max(0, Math.round((a.firstBeat + (a.introEnd || 0) * a.beatLen) * fps)));
    const m = (arr) => { let s = 0, n = 0; for (let i = i0; i < arr.length; i += 4) { s += arr[i]; n++; } return n ? s / n / 255 : 0; };
    return (a._mood = [m(w.low), m(w.mid), m(w.high)]);
  },
  // il carattere dei brani si calcola nei momenti liberi, così "Abbinati ad A" si apre subito anche la prima volta
  warmMoods() {
    if (!window.requestIdleCallback) return;
    const go = (dl) => { for (const t of lib.tracks) { if (!t.a || !t.a.wave || t.a._mood !== undefined) continue; if (dl.timeRemaining() < 3) return requestIdleCallback(go); this.moodOf(t.a); } };
    requestIdleCallback(go);
  },
  moodFit(a, b) {
    const x = this.moodOf(a), y = this.moodOf(b); if (!x || !y) return 0.5;
    return 1 - Math.min(1, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 0.3);
  },
  // voti del DJ su "t dopo cur"
  voted(cur, t) { const v = SetPath.vote(cur, t); return v > 0 ? 0.15 * v : 0.4 * v; },
  pairScore(cur, t, step, modeOver) {
    const cv = trackView(cur), c = compat(cv, trackView(t));
    const mode = modeOver || ($('#amEnergy') || { value: 'keep' }).value;
    const de = t.a.energy - cv.energy;
    const want = mode === 'up' ? 1 : mode === 'down' ? -1 : mode === 'wave' ? ((step % 6) < 3 ? 1 : -1) : 0;
    const eFit = 1 - Math.min(1, Math.abs(de - want) / 3);
    // nel set di riferimento conta prima il tempo, poi la tonalità (uguale o vicina, ma non obbligatoria)
    return 0.3 * c.key.s + 0.45 * this.tempoFit(cur, t, mode) + 0.1 * eFit + 0.15 * this.moodFit(cur.a, t.a) + this.voted(cur, t) + SetPath.lean(SetPath.feat(t)) + Learn.pull(SetPath.feat(cur), SetPath.feat(t));
  },
  // come una coda di Spotify: uno a caso tra i 5 più adatti (BPM simile prima di tutto)
  pickNext(cur, exclude, pool) {
    let cands = (pool || Usb.pool()).filter(t => t.a && !exclude.has(t.id));
    // come Spotify: se ha suonato tutto, ricomincia dai brani suonati (tranne quello in onda)
    if (!cands.length) return null;
    if (!cur || !cur.a) return cands[Math.floor(Math.random() * cands.length)];
    // prima i brani con BPM simile (entro l'8%, anche metà/doppio), poi il resto
    const climb = ($('#amEnergy') || {}).value === 'climb';
    const g = this.genreOf(cur.a, cur), rng = !climb || g === 'club' ? [-0.08, 0.08] : this.freeBpm(g) ? [-0.25, 0.25] : g === 'trap' ? [-0.005, 0.04] : [-0.01, 0.06];
    const near = cands.filter(t => { const r = bestTempoRatio(trackBpm(t), trackBpm(cur)).r - 1; return r >= rng[0] && r <= rng[1]; });
    if (near.length >= 1) cands = near;
    // scala finita (nessun brano un filo più veloce): si riparte dal tempo più vicino, come un DJ che "resetta" la scala
    const sm = climb && !near.length ? 'keep' : null;
    const sc = cands.map(t => ({ t, s: this.pairScore(cur, t, 0, sm) })).sort((x, y) => y.s - x.s).slice(0, 5);
    const tot = sc.reduce((a, x) => a + x.s * x.s, 0); let r = Math.random() * tot;
    for (const x of sc) { r -= x.s * x.s; if (r <= 0) return x.t; }
    return sc[0].t;
  },
  // brano scelto da solo: mai una canzone già passata, nemmeno da un altro file
  pickFresh(cur) {
    Quality.ready();
    const no = new Set(this.played); if (cur) no.add(cur.id);
    const g = Same.group(Same.ids(no)); return this.pickNext(cur, no, Usb.pool().filter(t => t.a && !no.has(t.id) && !this.broken.has(t.id) && !g.has(t) && !Quality.worse(t)));
  },
  // playlist scelta dal DJ: "base" = quello che era già passato prima, così rifarla da capo si può
  setList(list) { this.fromList = new Set(list); this.listBase = new Set(this.played); },
  // toglie dalla testa della coda le copie di quello che è in onda, e quelle già passate se non le ha volute il DJ una per una
  dropDoubles(cur) {
    let g = null;
    while (this.queue.length) {
      const t = this.queue[0], auto = SetPath.auto(t), list = !auto && !this.wish.has(t.id) && this.fromList && this.fromList.has(t);
      let bad = auto ? Same.song(t, cur) : Same.copy(t, cur);
      if (!bad && (auto || list)) { g = g || Same.group(Same.ids(auto ? this.played : new Set([...this.played].filter(id => !this.listBase.has(id)))), auto ? 'song' : 'copy'); bad = g.has(t); }
      if (!bad) return; this.queue.shift(); SetPath.own([t]);
    }
  },
  // il brano pronto sull'altro deck, se può essere il prossimo: non quello appena uscito e non un'altra copia di quello in onda
  spare(d) { const t = d.track; return t && !(d.playedAt && (this.played.has(t.id) || (d._hT === t && d._heard > 5))) && !Same.copy(t, d.other.track) ? t : null; },
  // ordina una lista di brani per compatibilità a partire da "start"
  orderByCompat(list, start) { const it = this.compatSteps(list, start); let x; do x = it.next(); while (!x.done); return x.value; },
  // un brano per volta, così con librerie grandi il conto si può fare a pezzi (Playlists.compatJob)
  *compatSteps(list, start) {
    const rest = list.filter(t => t.a), out = [];
    const mode = ($('#amEnergy') || { value: 'keep' }).value; // letto una volta sola: i confronti sono decine di migliaia
    let cur = start && start.a ? start : rest.shift();
    if (cur && !start) out.push(cur);
    while (rest.length) {
      let bi = 0, bs = -1;
      for (let i = 0; i < rest.length; i++) { const s = this.pairScore(cur, rest[i], out.length, mode); if (s > bs) { bs = s; bi = i; } }
      cur = rest.splice(bi, 1)[0]; out.push(cur); yield;
    }
    return out.concat(list.filter(t => !t.a));
  },
  // percorso nuovo da capo (i brani messi dal DJ restano)
  async fill() {
    await SetPath.sync(true, true); const n = SetPath.ids.size;
    toast(n ? `Percorso nuovo: ${brani(n)}` : this.queue.length >= SetPath.SIZE ? 'La coda è già piena' : 'Nessun altro brano analizzato in libreria');
  },
  renderQueue() { AutomixUI.queue(this); },
  ui(on, label) { this._lbl = label; document.body.classList.toggle('am-live', on); this.label(); $('#amToggle').classList.toggle('on', on); try { SoulLive.automix(on && (!this.oneShot || SoulLive.lit)); } catch (e) { /* solo disegno */ } },
  label() {
    const l = $('#amToggle .am-golbl'), t = this.paused ? 'Riprendi Automix' : this._lbl || (this.on ? 'Ferma Automix' : 'Avvia Automix');
    if (l.textContent !== t) l.textContent = t;
  },
  // acceso ma fermo: il DJ ha messo in pausa (anche a metà transizione, o durante la frenata del vinile)
  get paused() {
    if (!this.on) return false;
    const O = this.lead; return Hold.on || !!(O && O.buffer && !this.trans && ((!O.playing && !O.ended) || O._brk));
  },
  resume() { if (this.paused) Hold.on ? Hold.set(false) : this.lead.toggle(); },
  // Play sul deck fermo mentre l'altro suona (schermo, console, telefono): vuol dire "adesso tocca a lui", quindi mix ora (Vega, 31/12).
  // Se il passaggio non è ancora pronto parte appena lo è. Per ascoltarlo prima c'è la cuffia, che non fa partire il deck
  playNext(d) {
    const O = this.lead; if (!this.on || this.trans || !O || O === d || !O.playing || O.remote || d.remote || !d.buffer || this.to !== d) return false;
    if (this.plan && (!this.coming || this.coming === d.track)) { this.mixNow(); return true; }
    if (Jam.on || Same.copy(d.track, O.track)) return false;
    this._asap = d.track; if (!this._loading && !this._wait) this.prepareNext(d.track); return true;
  },
  // Play a mano sull'altro deck mentre quello in onda è in pausa: da qui l'Automix segue questo.
  // Prima il deck restava muto, perché per l'Automix era ancora il brano in attesa
  takeOver(d) {
    const O = this.lead; if (!this.on || this.trans || !O || O === d || O.playing || !d.buffer) return;
    this.lead = d; this.lastOut = O.track; this.played.add(d.track.id); this.firstMix = false; this.plan = this._re = null;
    this._loading = false; d.ch.resetAuto(); d._amFrom = d.a ? d.beatOf(d.pausedPos) : null; setFocusDeck(d); this.prepareNext();
  },
  // tasto Automix (schermo, tastiera, console): accende e spegne senza toccare il brano in onda. Se la musica è ferma la fa partire
  toggle() {
    if (!this.on) return this.start();
    if (this.paused) return this.resume();
    if (this.oneShot) { // sta finendo un singolo switch (o si stava per spegnere): resta acceso
      if (!requirePro('automix')) return;
      this.oneShot = false; this.ui(true); toast('Automix acceso'); if (!this.trans && !this.plan) this.prepareNext(); return;
    }
    this.softStop();
  },
  // spegne l'Automix senza toccare la musica: a metà transizione prima la finisce
  softStop() {
    if (!this.on) return;
    if (Hold.on) { for (const d of [decks.A, decks.B]) d.pause(); this.stop(); Hold.set(false); return; }
    if (this.trans) { this.oneShot = true; this.ui(true, 'Si ferma a fine transizione'); return; }
    if (this.lead && this.lead.remote) { this.stop(); toast('Automix spento: la musica del socio continua'); return; }
    const t = this.lead && this.lead.playing && this.lead.track; this.stop(); if (t) setFocusDeck(decks.A.track === t ? decks.A : decks.B);
    if (t) toast(`Automix spento: "${t.title}" continua, poi il prossimo lo metti tu`);
  },
  // own: il brano pronto sull'altro deck l'ha messo il DJ (no se è il secondo di una playlist)
  async start(nextTrack, own = true) {
    if (this.on || !requirePro('automix')) return;
    if (Jam.follow()) return; // sta già suonando l'Automix del socio: ci si mette in fila
    resumeAudio();
    if (!Phone.on) Stems.init();
    const A_ = decks.A, B_ = decks.B;
    let lead = null, next = null;
    if (A_.playing || B_.playing) {
      lead = A_.playing && B_.playing ? (Guard.level(A_) >= Guard.level(B_) ? A_ : B_) : (A_.playing ? A_ : B_);
      // il prossimo che ha preparato il DJ resta: fermo, ancora in caricamento, o già in play ma non ancora uscito dalle casse.
      // Se si sentono tutti e due, è quello che è entrato da meno
      const o = lead.other; next = o.due && !Same.copy(o.due, lead.track) ? o.due : o.playing && Guard.onAir(o) && o._hT === o.track && lead._hT === lead.track && o._heard < lead._heard && !Same.copy(o.track, lead.track) ? o.track : this.spare(o);
    } else if (A_.track || B_.track) {
      // tutto fermo: riparte l'ultimo che suonava, dal punto in cui era; un brano già finito lascia il posto all'altro
      const u = [A_, B_].filter(d => d.track && d.buffer && !d.loading).sort((a, b) => a.ended - b.ended || (b.playedAt || 0) - (a.playedAt || 0));
      lead = u[0]; if (!lead) { toast('Il brano si sta ancora caricando'); return; }
      if (lead.ended) lead.pausedPos = 0;
      const o = lead.other; if (o.ended) { this.played.add(o.track.id); this.lastOut = o.track; } else if (o.track) next = this.spare(o);
    } else {
      const t = Jam.first() || this.queue.shift() || this.pickFresh(null) || this.pickNext(null, new Set());
      if (!t) { toast('Carica dei brani nella libreria prima di avviare l\'Automix'); return; }
      this.renderQueue();
      A_._auto = t; await A_.load(t, { force: true }); lead = A_;
    }
    // caricato a mano vale più della playlist, che comincia subito dopo; quello messo prima dall'Automix no
    if (nextTrack && own && next && lead.other.autoT !== next) { this.queue.unshift(nextTrack); this.renderQueue(); } else if (nextTrack) { next = nextTrack; own = false; }
    if (next && own && lead.other.autoT !== next) this.wish.set(next.id, 'next');
    if (next && this.queue.some(x => Same.copy(x, next))) { this.queue = this.queue.filter(x => !Same.copy(x, next)); this.renderQueue(); }
    if (!lead.a) Analyzer.bump(lead.track); // non ancora analizzato: la musica parte lo stesso, il prossimo si prepara appena finisce l'analisi
    // la libreria è già passata tutta (il set di prima): senza ricominciare da capo suonerebbe un brano solo e poi silenzio
    if (!next && !this.queue.length && this.played.size > 1 && !this.pickFresh(lead.track)) { const o = lead.other.track || this.lastOut; this.played.clear(); if (o) this.played.add(o.id); }
    this.on = true; this.oneShot = false; this.firstMix = true; this.broken.clear(); this.ui(true);
    for (const id of ['A', 'B']) { mixerSet(id, 'low', 0); mixerSet(id, 'filter', 0); mixerSet(id, 'fader', 0.85); }
    setXfader(0.5);
    lead.syncOn = false; lead.ch.resetAuto(); lead.other.ch.resetAuto();
    if (!lead.playing) { if (lead.pausedPos < 0.05 && lead.a) lead.pausedPos = Math.max(0, lead.posOfBeat(lead.a.mixIn)); lead.play(ctx.currentTime + 0.05); }
    lead.other.stop();
    this.lead = lead; this.played.add(lead.track.id); lead._amFrom = lead.a ? lead.beatOf(lead.playing ? lead.pos : lead.pausedPos) : null;
    await this.prepareNext(next);
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50);
  },
  stop() {
    this.on = false; this.oneShot = false; this.coming = this.whole = this._asap = null; SetPath.forget(); clearInterval(this.timer); this.timer = null; if (this._re) { if (this._re.fade) this._re.I.stop(); this._re = null; this._loading = false; } // il brano sostituito sta ancora sfumando: non deve tornare fuori
    Jam.stopped(); this.ui(false); this._wait = false;
    // il brano appena uscito gira ancora muto finché finisce la sua coda di eco: riaprendo i canali tornerebbe fuori a tutto volume
    const tl = this._tail; this._tail = null; if (tl && tl.O.playing && tl.O.playedAt === tl.at && this.lead !== tl.O && !(this.trans && this.trans.I === tl.O)) tl.O.stop();
    for (const d of [decks.A, decks.B]) { d.ch.resetAuto(d.playing); if (d.playing && d.segs.length > 1) { d.rateNow = d.rate; d.setRate(d.rate); } }
    // a metà transizione resta in onda il deck che si sente: il vecchio se il nuovo non è ancora entrato
    if (this.trans) { const tr = this.trans, out = ctx.currentTime < tr.tStart && tr.O.playing ? tr.I : tr.O; out.stop(); out.rateNow = 1; out.setRate(1); this.trans = null; }
    this.cross = null;
    // voci/basi spente dallo switch: tornano
    if (this.restoreStems) this.restoreStems(); else if (this._stemsRestore) { for (const c of this._stemsRestore) c.setStems(1, 1); this._stemsRestore = null; }
    this.plan = null; SetPath.next = null; amIdle('Automix spento');
  },
  // ---- brano cambiato all'ultimo, con lo switch già partito ----
  // Regola di Vega (26/12): sul deck che entra si può caricare fino all'ultimo. Quello in onda torna intero e continua finché serve,
  // e appena il nuovo è pronto lo switch si rifà su misura
  swaps(d) {
    if (!this.on || d.remote) return false; const tr = this.trans;
    return tr ? tr.I === d && !tr.O.remote && !tr.pact : !!this._re && this._re.I === d;
  },
  get incoming() { return [decks.A, decks.B].find(d => this.swaps(d)) || null; },
  async recue(I, t, opts = {}) {
    const O = this.trans ? this.trans.O : this._re.O, sel = this.trans ? this.trans.sel : this._re.sel;
    if (Same.copy(t, O.track)) { toast(`"${t.title}" è già in onda sul deck ${O.id}`); return false; }
    if (this.trans && I.track === t) { toast(`"${t.title}" sta già entrando`); return false; }
    const tok = I.loadToken, re = this._re = { O, I, t, sel }, live = () => this.on && this._re === re && this.lead === O;
    this._gen = (this._gen || 0) + 1; this._loading = true;
    if (this.trans) {
      const out = re.out = this.undoSwitch(); this.stretch(O, 56); this.status(); if (!t.a) Analyzer.bump(t);
      if (out && !Hold.on) { re.fade = true; await new Promise(r => setTimeout(r, out * 1000 + 30)); re.fade = false; }
      if (!live() && (this.on || I.playing || I.loadToken !== tok)) return false; // Automix spento nel frattempo: il brano si carica lo stesso
    }
    let ok = await I.load(t, { force: true, at: opts.at }); if (!live()) return ok;
    // file che non si legge: sul deck è rimasto il brano di prima, si riparte da quello
    const nx = ok ? t : I.track;
    while (live() && nx && !nx.a && nx.status !== 'errore') { this.stretch(O, 40); await new Promise(r => setTimeout(r, 150)); }
    if (!live()) return ok;
    this._re = null; this._loading = false;
    if (!nx || !nx.a) { toast('Non riesco ad analizzare questo brano: scegline un altro'); this.prepareNext(); return ok; }
    this.stretch(O, 40); await this.prepareNext(nx);
    if (this.on && !this.trans && this.plan && this.lead === O && I.track === nx) { this.plan = Jam.plan(O, I, 'now', this.pick ? this.pick.id : sel, true); this.status(); }
    return ok;
  },
  // Quanto ci mette a uscire il brano sostituito (s), secondo il momento (Vega, 26/12). Non si sente ancora: 0, si cambia e basta.
  // Appena accennato: un beat. Ben presente: due. Ha già i bassi: glieli ridà sull'1 della battuta dopo, come in uno switch
  outTime(tr) {
    const { O, I } = tr, now = ctx.currentTime, v = I.ch.autoGain.gain.value; if (now < tr.tStart || v < 0.05) return 0;
    const at = I.beatOf(I.pos); if (v * this.heard(I, Math.max(0, at - 1), at + 1) < 0.004) return 0; // due beat, non un istante: tra un colpo e l'altro c'è silenzio
    if (v < 0.4) return tr.bd; if (I.ch.autoLow.gain.value < -10) return 2 * tr.bd;
    const b = I.beatOf(I.pos) - I.a.barOffset, k = 4 - (((b % 4) + 4) % 4); return (k < 1 ? k + 4 : k) * tr.bd;
  },
  // annulla lo switch in corso: chi entrava esce nel tempo di outTime, chi usciva torna intero senza scalini, al tempo che aveva in quel momento
  undoSwitch() {
    const tr = this.trans, { O, I } = tr, now = ctx.currentTime, co = O.ch, ci = I.ch, out = this.outTime(tr), dur = Math.max(0.25, out), bass = ci.autoLow.gain.value > -10 && out > 0;
    this.trans = null; this.plan = null; tr.x.dead = true; I._sw = null; this.recent = this.recent.slice(0, -1); this.lastStyle = this.recent[this.recent.length - 1];
    this.hushBits(tr.bits, now); const low = this.openWide(co, now, dur, 0.03); this.restoreStems();
    if (bass) { // i bassi tornano a chi resta in un colpo solo: mai due bassi insieme
      const z = now + dur, lo = co.autoLow.gain, li = ci.autoLow.gain, v = low; lo.cancelScheduledValues(now); lo.setValueAtTime(v, now); lo.setValueAtTime(v, z - 0.03); lo.linearRampToValueAtTime(0, z);
      li.cancelScheduledValues(now); li.setValueAtTime(0, now); li.setValueAtTime(0, z - 0.03); li.linearRampToValueAtTime(-40, z);
    }
    const r = O.rate; O.setRate(['brake', 'tapestop'].includes(tr.style) && r < tr.rO * 0.97 ? tr.rO : r); // a metà frenata riprende il passo
    const gi = ci.autoGain.gain, v = gi.value; gi.cancelScheduledValues(now); gi.setValueAtTime(v, now); gi.linearRampToValueAtTime(0, now + (out || 0.005));
    updateDeckUI(O); updateDeckUI(I); return out;
  },
  // il brano in onda deve durare almeno altri "need" beat: se sta finendo torna indietro di 32 beat (o multipli), a tempo
  stretch(O, need) {
    if (Hold.on || !O.a || !O.buffer || O.scr || O._roll || O._brk || (!O.playing && !O.ended)) return;
    const end = Math.min(O.a.lastSoundBeat, O.beatOf(O.buffer.duration - 0.3)), k = O.playing ? O.beatOf(O.pos) : end, left = end - k; if (left >= need) return;
    let n = Math.ceil((need - left) / 32) * 32; while (n > 0 && k - n < 0) n -= 16; if (n <= 0) return;
    if (O.playing) O.rateNow = O.rate; O.loop = null; O.play(ctx.currentTime, O.posOfBeat(k - n));
  },
  async prepareNext(preloaded) {
    if (this._re && !preloaded) return; // il DJ sta cambiando brano al volo: il prossimo è il suo
    const gen = this._gen = (this._gen || 0) + 1; // una richiesta più recente annulla questa
    const was = this.coming; this.plan = null; this._wait = false; this.cross = this.coming = null;
    const O = this.lead; if (O && O.track) { this.wish.delete(O.track.id); if (this.whole !== O.track) this.whole = null; } if (!O || !O.a || O.remote) return; // in onda c'è il socio: il prossimo lo prepara il suo PC
    const I = O.other;
    const full = $('#amAuto').checked; let t = preloaded || null; if (t && Jam.on) Jam.hand(); // scelto dal DJ: vale più della coda
    if (!t && Jam.on) {
      this._loading = true; let q; try { q = await Jam.turn(O); } finally { if (gen === this._gen) this._loading = false; }
      if (gen !== this._gen || !this.on || !this.lead.a) return;
      if (q.cross) { this.cross = q.cross; this.plan = Jam.plan(O, q.cross, this.mode); this.status(); return; }
      t = q.t || null;
    }
    // una coppia fissa viene prima della coda, non di un brano chiesto apposta dal DJ
    const mate = !t && !Jam.on && full && !(this.queue[0] && this.wish.has(this.queue[0].id)) && Moves.after(O.track); if (mate) { t = mate; const i = this.queue.indexOf(t); if (i >= 0) { this.queue.splice(i, 1); this.renderQueue(); } }
    // la stessa canzone due volte di fila mai, nemmeno da un altro file: se ne sceglie un'altra
    if (t && Same.copy(t, O.track)) { toast(`"${t.title}" è già in onda: dopo metto un'altra canzone`); t = null; }
    if (!t && !full) {
      // Automix parziale: niente caricamenti automatici, mixa solo verso il brano che carichi tu sull'altro deck
      if (I.track && I.buffer && !Same.copy(I.track, O.track) && I.track !== this.lastOut) { t = I.track; if (this.queue.includes(t)) { this.queue = this.queue.filter(x => x !== t); this.renderQueue(); } }
      else if (this.queue[0] && this.wish.has(this.queue[0].id) && !Same.copy(this.queue[0], O.track)) { t = this.queue.shift(); this.renderQueue(); } // chiesto da lui, dal telefono o dalla libreria
      else { this.status('Automix parziale: carica tu il prossimo brano sul deck ' + I.id + ', poi la transizione la fa da solo.'); return; }
    }
    if (!t) {
      SetPath.next = null; this.dropDoubles(O.track);
      // coda vuota: si aspetta il percorso (qualche decimo di secondo)
      if (!this.queue.length) { this._loading = true; try { await SetPath.sync(); } finally { if (gen === this._gen) this._loading = false; } if (gen !== this._gen || !this.on) return; }
      t = this.queue[0];
      if (t) { this.queue.shift(); this.renderQueue(); }
      else t = this.pickFresh(O.track);
    }
    if (!t) { this.status('Nessun altro brano da mixare: questo resta in onda fino alla fine. Aggiungi brani in coda per continuare.'); return; }
    // non ancora analizzato e il brano in onda sta per finire: meglio un altro già pronto che il silenzio
    if (!t.a && O.playing && (O.buffer.duration - O.pos) / O.rate < (this.wish.has(t.id) ? 12 : 30)) { // un brano chiesto dal DJ si aspetta di più
      const i = this.queue.findIndex(x => x.a && !Same.copy(x, O.track)), alt = i >= 0 ? this.queue.splice(i, 1)[0] : this.pickFresh(O.track);
      if (alt) { this.queue.unshift(t); this.renderQueue(); t = alt; }
    }
    if (!t.a) { this.status('Il prossimo brano è ancora in analisi…'); Analyzer.bump(t); this._wait = true; this.queue.unshift(t); setTimeout(() => this.on && gen === this._gen && !this.plan && !this.trans && this.prepareNext(), 1500); return; }
    this.coming = t; if (was && was !== t && !this.queue.includes(was)) this.wish.delete(was.id);
    if (!(I.track === t && I.buffer)) { this._loading = true; let ok = false; I.autoT = I._auto = t; try { ok = await I.load(t, { force: true }); } finally { if (gen === this._gen) this._loading = false; }
      if (gen !== this._gen || !this.on) return; // nel frattempo è cambiato il prossimo brano, o l'Automix è stato spento
      // il DJ sta caricando lui un altro brano su quel deck: vale il suo, appena è pronto
      if (!ok && I.failed !== t) return;
      // file che non si legge più (chiavetta staccata): non si riprova all'infinito, si passa oltre
      if (!ok) { this.broken.add(t.id); return this.prepareNext(); } }
    I.stop(); I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); I.syncOn = false; I.loop = null;
    this.plan = this.makePlan(O, I, this.mode); if (this._asap === t) this.mixNow(); this._asap = null;
    this.status();
    SetPath.next = t; SetPath.sync(); // un brano è uscito dalla coda: il percorso si allunga in fondo
  },
  // comandi o griglia cambiati con il passaggio già pronto: si rifanno i conti tenendo l'uscita scelta e, se non è cambiato, lo stesso switch
  replan(newStyle) {
    const O = this.lead, p = this.plan; if (!this.on || !p || this.trans || !O || !O.a || !this.to.a) return;
    const now = p.mode === 'now', sel = newStyle ? null : p.sel === 'random' ? p.style : p.sel;
    this.plan = Jam.plan(O, this.to, now ? 'now' : this.mode, sel, now && p.wait); this.status();
  },
  // analisi arrivata per un brano messo in onda ad Automix in pausa: adesso si può scegliere il prossimo
  analyzed(d) {
    if (!this.on || this.trans || this.plan || this._loading || this.lead !== d || d._amFrom != null) return;
    d._amFrom = d.beatOf(d.playing ? d.pos : d.pausedPos); this.prepareNext(this.spare(d.other));
  },
  // le parti del brano sono appena arrivate: se il passaggio non è vicino si riprogramma
  partsReady(t) {
    const O = this.lead, p = this.plan; if (!this.on || !p || this.trans || !O || p.mode === 'now' || (O.track !== t && this.to.track !== t)) return;
    if (O.beatOf(O.pos) < this.prepBeat(p) - 16) { this.plan = Jam.plan(O, this.to, this.mode, p.sel === 'random' ? p.style : p.sel); this.status(); }
  },
  // punto d'uscita dalle parti del brano: meglio la fine di un ritornello o l'inizio di un pezzo strumentale; mai appena prima di un ritornello
  // se c'è di meglio. Aspettare 64 beat costa quanto una scelta un gradino peggiore
  partExit(a, lo, hi, chorusOnly) {
    let best = null, bs = Infinity;
    for (const x of a.sec || []) {
      if (x.beat < lo || x.beat > hi) continue;
      const toC = x.to === 'ritornello', fromC = x.from === 'ritornello'; if (chorusOnly && (!fromC || toC)) continue;
      const s = (toC ? 1.2 : fromC ? 0 : ['ponte', 'strumentale', 'outro', 'silenzio'].includes(x.to) ? 0.15 : 0.5) + (x.beat - lo) / 64 + (1 - x.w) * 0.3;
      if (s < bs) { bs = s; best = { m: x.beat, where: toC ? 'fine di una parte' : fromC ? 'fine del ritornello' : x.from === 'strofa' ? 'fine della strofa' : 'cambio di parte' }; }
    }
    return best;
  },
  breaks(a, fromBeat) {
    const lb = a.lowBeats; if (!lb) return [];
    const out = []; let k = Math.max(0, Math.ceil(fromBeat));
    const thr = 120;
    while (k < a.lastSoundBeat) {
      if (lb[k] < thr) {
        let e = k; while (e < a.lastSoundBeat && lb[e] < thr) e++;
        if (e - k >= 8) { const bar = a.barOffset + Math.ceil((k - a.barOffset) / 4) * 4; if (e - bar >= 8) out.push({ start: bar, end: e }); }
        k = e + 1;
      } else k++;
    }
    return out;
  },
  // ritmo del set: "veloce" per trap/reggaeton/hip hop (brani da 1'30"-2'30", tagli secchi), "club" per house/techno (blend lunghi)
  // in automatico dal genere stimato: sotto i 110 BPM reggaeton/hip hop; sopra i 130 trap, a meno che la cassa sia dritta (techno)
  fourFloor(a) {
    if (a._ff != null) return a._ff;
    const w = a.wave && a.wave.low, fps = (a.wave && a.wave.fps) || 100; if (!w) return (a._ff = 0.5);
    let hit = 0, n = 0;
    for (let k = Math.max(a.introEnd, 0); k < Math.min(a.outroStart || a.nBeats, a.nBeats); k++) {
      const f = Math.round((a.firstBeat + k * a.beatLen) * fps), pre = Math.round(a.beatLen * fps * 0.45);
      if (f - pre < 0 || f + 6 >= w.length) continue;
      let pk = 0, mn = 255; for (let i = f - 2; i <= f + 6; i++) pk = Math.max(pk, w[i]); for (let i = f - pre; i < f - 3; i++) mn = Math.min(mn, w[i]);
      n++; if (pk - mn > 45) hit++;
    }
    return (a._ff = n ? hit / n : 0.5);
  },
  genreFast(a) { return this.genreOf(a) !== 'club'; },
  // profilo di genere, ognuno con le regole del suo set di riferimento (misurati sul segnale):
  //  club  = house/techno (cassa dritta): blend lunghi, regole di sempre
  //  reggaeton (80-110 BPM, niente cassa dritta): set reggaeton = ogni brano al suo BPM originale, salti grandi
  //            (80↔96↔105↔130) coperti da tagli e pause più lunghe, niente rincorse di pitch
  //  trap (120-160 o 60-80 BPM a mezzo tempo): set trap italiana = tempo che sale piano (+0,5…1,5% a cambio), tagli alla Maloney
  //  open  = hip hop, baile funk, edit e tutto il resto: set Maloney (gradini +1…3%, metà tempo in cima)
  //  rap   = stessi BPM del reggaeton ma senza dembow: stesse regole di tempo (freeBpm), il gusto lo impara insieme alla trap (family)
  // il genere scritto nel file (t) decide tra rap e reggaeton; se manca o non dice niente, decide il ritmo
  genreOf(a, t) {
    if (!a) return 'open';
    if (!a._genre) {
      const b = a.bpm, ff = this.fourFloor(a);
      if (ff >= 0.85 && b >= 110 && b < 150) a._genre = 'club';
      else if (b >= 80 && b < 110) a._genre = this.dembow(a) ? 'reggaeton' : 'rap';
      else if ((b >= 120 && b < 160) || (b >= 60 && b < 80)) a._genre = 'trap';
      else a._genre = 'open';
    }
    return ((a._genre === 'rap' || a._genre === 'reggaeton') && t && ((typeof Genres !== 'undefined' && Genres.fam(t)) || this.tagGenre(t) || this.artistGenre(t))) || a._genre;
  },
  // 'reggaeton', 'rap' o '' se il file non lo dice, o li dice tutti e due
  tagGenre(t) {
    if (!t.genre) return ''; const L = Smart.of(t).map((x) => x[0]);
    const r = L.some((x) => /reg+aeton|dembow|perreo|latin|urbano|dancehall|moombahton/.test(x)), h = L.some((x) => /rap|hiphop|trap|drill|grime|rnb|^rb$/.test(x) && !/latin|urbano/.test(x));
    return r === h ? '' : r ? 'reggaeton' : 'rap';
  },
  // il ritmo da solo prende per dembow tanta trap e tanto rap tra 80 e 110 BPM: prima si guarda chi lo canta. Contano gli altri suoi brani in libreria
  // (genere scritto nel file, o tempo da trap) e i nomi più noti. '' = non si sa, decide il ritmo
  RAP: 'sferaebbasta,gue,guepequeno,paky,artie5ive,shiva,rondodasosa,geolier,lazza,marracash,tedua,capoplaza,babygang,simbalarue,kidyugi,nerissimaserpe,papav,tonyboy,tonyeffe,sidebaby,darkpologang,drefgold,villabanks,anna,nikysavage,neimaezza,rkomi,ernia,fabrifibra,noyznarcos,salmo,nightskinny,luche,gallagher,traffik,sayf,thasupreme,vybes,madame,emiskilla,jakelafuria,clubdogo,izi,ghali,travisscott,future,gunna,youngthug,lilbaby,21savage,playboicarti,kencarson,destroylonely,nettspend,osamason,yeat,kendricklamar,migos,offset,quavo,metroboomin,latto,sexyyred,cardib,megantheestallion,glorilla,centralcee,dababy,popsmoke,50cent,eminem,asaprocky,asapferg,fettywap,chiefkeef,juicewrld,lildurk,kodakblack'.split(','),
  REG: 'badbunny,daddyyankee,karolg,jbalvin,maluma,ozuna,anuelaa,anuel,rauwalejandro,feid,myketowers,nickyjam,wisin,yandel,wisinyandel,donomar,farruko,sech,beckyg,nattinatasha,arcangel,delaghetto,jhayco,jhaycortez,lunay,mora,quevedo,ryancastro,blessd,tokischa,elalfa,planb,zionlennox,tegocalderon,ivyqueen,omarcourtz,youngmiko,yanglvcas,ynglvcas,kaydycain,saiko,badgyal,niogarcia,caspermagico,manuelturizo,lennytavarez,justinquiles,dalex,crismj,floyymenor'.split(','),
  names(t) { const f = /[([]?\b(?:feat|ft|featuring|with)\b\.?\s+([^)\]]+)/i.exec(t.title || ''), head = (t.artist || '') + (/\s[-–]\s/.test(t.title || '') ? ',' + t.title.replace(/[([].*$/, '').split(/\s[-–]\s/).join(',') : ''); return [...new Set((head + ',' + (f ? f[1] : '')).split(/\s*(?:[,/;&|]|\bfeat\b\.?|\bft\b\.?|\bx\b)\s*/i).map((x) => Smart.norm(x)).filter((x) => x.length > 1))]; },
  artistGenre(t) {
    const L = lib.tracks, now = performance.now(), A = this._ag; if (!A || (A.n !== L.length + '|' + (lib.named || 0) && now - A.at > 3000)) { // si rifà solo se la libreria è cambiata, e non a raffica
      const M = new Map(), put = (k, i, w) => { const r = M.get(k) || M.set(k, [0, 0]).get(k); r[i] += w; }; for (const k of this.RAP) put(k, 0, 3); for (const k of this.REG) put(k, 1, 3);
      for (const x of L) { const g = this.tagGenre(x), i = g ? +(g === 'reggaeton') : x.a && x.a._genre === 'trap' ? 0 : -1; if (i >= 0) for (const k of this.names(x)) put(k, i, g ? 1 : 0.6); }
      this._ag = { n: L.length + '|' + (lib.named || 0), at: now, M }; t._agK = null;
    }
    const r = t.artist + '|' + t.title; if (t._agK !== r || t._agM !== this._ag) { let a = 0, b = 0; for (const k of this.names(t)) { const v = this._ag.M.get(k); if (v) { const n = Math.max(3, v[0] + v[1]); a += v[0] / n; b += v[1] / n; } } t._agK = r; t._agM = this._ag; t._agV = a > b + 0.15 ? 'rap' : b > a + 0.15 ? 'reggaeton' : ''; }
    return t._agV;
  },
  freeBpm(g) { return g === 'reggaeton' || g === 'rap'; }, // brani al loro BPM, salti anche grandi
  family(g) { return g === 'rap' ? 'trap' : g; },
  // dembow o rap? Si guardano gli alti, dove si sente il rullante. In ogni mezza battuta quello del dembow cade sul 4º sedicesimo,
  // quello del rap sul 5º (il 2 e il 4 della battuta). Ognuno si confronta coi sedicesimi accanto, così i piatti fissi non contano
  dembow(a) {
    if (a._dem != null) return a._dem;
    const w = a.wave && a.wave.high, fps = (a.wave && a.wave.fps) || 100; if (!w) return (a._dem = false);
    const h = new Float64Array(8), n = new Float64Array(8), end = Math.min(a.outroStart || a.nBeats, a.nBeats);
    for (let s = Math.max(0, Math.ceil((a.introEnd - a.barOffset) / 4) * 16) || 0; a.barOffset + s / 4 < end; s++) {
      const f = Math.round((a.firstBeat + (a.barOffset + s / 4) * a.beatLen) * fps); if (f < 1 || f + 5 > w.length) continue;
      let pk = 0; for (let i = f - 1; i <= f + 4; i++) pk = Math.max(pk, w[i]); h[s % 8] += pk; n[s % 8]++;
    }
    let avg = 0; for (let i = 0; i < 8; i++) avg += (h[i] /= n[i] || 1) / 8;
    const over = (i) => h[i] - (h[(i + 6) % 8] + h[(i + 2) % 8]) / 2;
    // anche con la battuta presa un beat dopo: tutto si sposta di 4 sedicesimi
    return (a._dem = [0, 4].some((o) => over((3 + o) % 8) > Math.max(0, over((4 + o) % 8)) + avg * 0.04));
  },
  pace(O, I) {
    const v = ($('#amPace') || { value: 'auto' }).value;
    if (v === 'fast' || v === 'club') return v;
    // cassa dritta ma durata da canzone (sotto 4'30"): si tratta come un set veloce, i tempi lunghi restano ai brani da club veri
    const quick = (d) => this.genreFast(d.a) || d.a.duration < 270; return quick(O) || quick(I) ? 'fast' : 'club';
  },
  chooseStyle(sel, diff, oBreak, iFull, ctx2) {
    if (sel && sel !== 'random' && sel !== 'auto' && fxById(sel)) return sel;
    // voti del DJ su questo passaggio: col cuore si rifà lo stesso switch, quelli col pollice giù non tornano
    const no = (ctx2 && ctx2.no) || new Set(), yes = ctx2 && ctx2.yes;
    if (yes && fxById(yes) && Settings.fxEnabled(yes) && (!STEM_STYLES.includes(yes) || Stems.ok)) return yes;
    const fast = ctx2 && ctx2.pace === 'fast', clash = ctx2 && ctx2.keyS < 0.4 && diff <= 0.08;
    const suit = (x) => this.fresh(x) * this.fit(x, ctx2 && ctx2.tr) * Sign.lean(x), usable = (x) => !(ctx2 && ctx2.duo && Vinyl.is(x)) && (!STEM_STYLES.includes(x) || (Stems.ok && diff <= 0.1)) && Settings.fxEnabled(x) && (!clash || CUT_STYLES.includes(x)), genre = ctx2 && ctx2.genre;
    if (Styles.cur) { const x = Styles.choose(diff, genre, fast, (s) => s !== this.lastStyle && !no.has(s) && usable(s), suit); if (x) return x; }
    if (sel === 'auto') {
      const rule = diff <= 0.08 && !clash ? (fast ? (oBreak ? 'bassswap' : 'looproll') : oBreak ? 'breakdown' : iFull ? 'xfilter' : 'bassswap') : fast ? (diff <= 0.2 ? 'echo' : 'silence') : diff <= 0.2 ? 'looproll' : 'brake';
      // conosciuti i due brani nel punto dello switch, vince il tipo più adatto a loro; la regola di sempre parte avvantaggiata
      const P0 = fast ? FAST_POOLS : RANDOM_POOLS, x = !(ctx2 && ctx2.tr) ? rule : [...new Set([rule, ...(diff <= 0.08 ? P0.near : diff <= 0.2 ? P0.mid : P0.far)])].filter((k) => k === rule || (usable(k) && !no.has(k))).map((k) => [k, suit(k) * (k === rule ? 1.3 : 1)]).reduce((a, b) => (b[1] > a[1] + 1e-9 ? b : a))[0];
      // i cuori contano anche qui: metà delle volte uno switch che piace di più, e quello bocciato spesso lascia il posto agli altri
      const wx = Taste.w(x, diff, genre), L = Taste.liked(diff, genre).filter(s => s !== x && s !== this.lastStyle && !no.has(s) && usable(s) && Taste.w(s, diff, genre) > wx * 1.5);
      if (L.length && Math.random() < 0.5) return Taste.pick(L, diff, genre, suit);
      if (!no.has(x) && (wx >= 0.5 || Math.random() < wx)) return x;
    }
    // Set memory: 7 volte su 10 usa uno degli switch che fai tu a mano con BPM simili
    const mine = SetMemory.pick(diff, this.lastStyle); if (mine && !no.has(mine) && Settings.fxEnabled(mine) && Math.random() < 0.7 && !(STEM_STYLES.includes(mine) && diff > 0.1) && !(clash && !CUT_STYLES.includes(mine)) && Math.random() < Taste.w(mine, diff, genre) * Math.min(1, suit(mine))) return mine;
    // reggaeton con salto di BPM grande: nel set di riferimento il salto è coperto da un taglio o da una pausa (2-7 beat),
    // non da una rincorsa di pitch. Non sempre: circa metà delle volte, il resto resta vario come gli altri switch.
    if (ctx2 && this.freeBpm(ctx2.genre) && diff > 0.08 && Math.random() < 0.5) {
      const cut = ['silence', 'reverb', 'echo'].filter(x => x !== this.lastStyle && !no.has(x) && Settings.fxEnabled(x));
      if (cut.length) return Taste.pick(cut, diff, genre, suit);
    }
    const P = fast ? FAST_POOLS : RANDOM_POOLS;
    // tonalità che si scontrano: niente blend lunghi (due armonie insieme suonano male), meglio tagli ed effetti
    const base = diff <= 0.08 ? P.near : diff <= 0.2 ? P.mid : P.far, pool = base.concat(Taste.liked(diff, genre).filter(x => !base.includes(x))).filter(x => x !== this.lastStyle && !no.has(x) && usable(x));
    if (!pool.length) { const any = FX.filter(f => !f.my && Settings.fxEnabled(f.id) && !no.has(f.id) && (!STEM_STYLES.includes(f.id) || (Stems.ok && diff <= 0.1))).map(f => f.id); if (any.length) return Taste.pick(any, diff, genre, suit); }
    // tra i tipi adatti si sceglie a sorte, più spesso quelli col cuore (taste.js), quelli che stanno bene a questi due brani e quelli non appena sentiti
    return Taste.pick(pool, diff, genre, suit);
  },
  // un tipo sentito da poco torna più di rado: in un set gli switch non si somigliano
  fresh(st) { const n = this.recent.length - this.recent.lastIndexOf(st); return this.recent.includes(st) ? [1, 0.2, 0.35, 0.6, 0.8][n] || 1 : 1; },
  // com'è la musica nel punto dello switch: chi canta, quanto è piena l'intro del nuovo, quanto stacca il suo drop, quanto i due stanno
  // sulle stesse frequenze. Un campo che non si sa (voci non ancora separate) resta null. null = un brano è sul PC del socio
  traits(O, I, q) {
    if (O.remote || I.remote || !O.buffer || !I.buffer) return null;
    const per = I.a.beatLen * q.rO, o0 = O.posOfBeat(q.m), li = q.loopIn, i0 = I.posOfBeat(q.inBeat), i1 = I.posOfBeat(q.inBeat + (li ? li.len : q.L));
    const eO = this.fine(O, o0, Math.min(o0 + q.L * per, O.buffer.duration)), eI = this.fine(I, i0, i1), sO = Math.hypot(...eO) || 1, sI = Math.hypot(...eI) || 1;
    const drop = this.heard(I, q.land, q.land + 16, false, true), body = this.heard(I, q.land, q.land + 16), pre = this.heard(I, q.land - 8, q.land, false, true);
    return { vO: Stems.voiceIn(O, o0, o0 + q.L * per), vEnd: Stems.voiceIn(O, o0 + q.L * per / 2, o0 + (q.L - 1) * per), vI: Stems.voiceIn(I, i0, i1), full: body > 1e-4 ? clamp(this.heard(I, q.inBeat, q.inBeat + (li ? li.len : q.L)) / body, 0, 2) : 1, hit: drop > 1e-4 ? clamp(1 - pre / drop, 0, 1) : 0,
      same: eO.reduce((x, o, b) => x + Math.min(o / sO, eI[b] / sI) ** 2, 0), brk: !!q.brk, club: q.genre === 'club' };
  },
  // quanto un tipo di switch sta bene a questi due brani: 1 = come sempre. Stime mie, i voti (Taste) contano comunque di più
  fit(st, t) {
    if (!t) return 1;
    const v = t.vO, sung = v != null && v > 0.35, end = t.vEnd != null && t.vEnd > 0.35, mute = v != null && v < 0.15, both = sung && t.vI > 0.35, thin = t.full < 0.3; let w = 1;
    switch (st) {
      case 'vocalswap': w = v == null ? 1 : end ? 1.9 : 0.15; break; // serve una voce da lasciare sulla base nuova
      case 'eqblend': w = (t.same > 0.8 ? 1.5 : 1) * (thin ? 0.6 : 1) * (both ? 0.7 : 1); break; // stesse fasce: se le scambiano una alla volta
      case 'xfilter': w = (thin ? 0.5 : 1.3) * (both ? 0.7 : 1); break;
      case 'bassswap': w = (t.brk ? 0.6 : 1.2) * (thin ? 0.8 : 1.2); break;
      case 'breakdown': w = t.brk ? 1.9 : 0.5; break;
      case 'echo': w = end ? 1.6 : mute ? 0.7 : 1; break; // l'ultima frase si scioglie nell'eco
      case 'reverb': w = (end ? 1.3 : 1) * (t.brk ? 1.3 : 1) * (mute && !t.brk ? 0.8 : 1); break;
      case 'looproll': w = end ? 0.6 : mute ? 1.6 : 1.1; break; // un loop spezza le parole, su una base sola è pulito
      case 'roll': w = (end ? 0.6 : 1.1) * (t.hit > 0.65 ? 1.3 : 0.9); break;
      case 'filter': w = (end ? 0.8 : 1.2) * (thin ? 0.8 : 1.1); break;
      case 'slam': case 'silence': w = t.hit > 0.65 ? 1.4 : t.hit < 0.3 ? 0.5 : 1; break; // il vuoto vale se dopo il drop colpisce
      case 'scratch': case 'backspin': w = (t.club ? 0.5 : 1.1) * (t.brk ? 0.7 : 1); break;
      case 'spinback': case 'longspin': case 'baby': case 'rewind': case 'release': case 'drag': w = (t.club ? 0.25 : 0.5) * (t.brk ? 0.7 : 1); break; // sono tanti: insieme pesano come due o tre
      case 'transformer': w = (t.club ? 0.2 : 0.4) * (t.brk ? 0.7 : 1); break; // bello anche lui, un po' meno degli altri (Vega, 2/1/2027)
      case 'brake': case 'tapestop': w = (t.club ? 0.6 : 1) * (t.brk ? 0.6 : 1); break;
    }
    return w;
  },
  // "Parola in loop": la frase migliore del vecchio per questo passaggio (per = secondi di brano in un beat del nuovo).
  // Può venire da qualsiasi punto del brano; se più frasi si equivalgono se ne prende una a caso, così non torna sempre la stessa
  pickHook(O, per) {
    const L = (Stems.ready(O) && O.track._hooks) || [], a = O.a, C = [];
    for (const h of L) {
      const n = h.dur / per; if (n < 0.45 || n > 3.7) continue;
      const b = gBeatOf(a, h.t); let sec = null; for (const x of a.sec || []) if (x.beat <= b + 0.5) sec = x;
      C.push(Object.assign({}, h, { n, score: h.score + (sec && sec.to === 'ritornello' ? 0.06 : 0) }));
    }
    C.sort((x, y) => y.score - x.score); if (!C.length) return null;
    const near = C.filter((x, i) => i < 3 && x.score > C[0].score - 0.05); return near[Math.floor(Math.random() * near.length)];
  },
  // quando usarla da soli: frase forte e nuovo che entra senza cantare. Un'anteprima o un brano cortissimo finirebbe di colpo: lì vale quasi sempre
  hookFits(O, I, hook, q) {
    if (!hook || !Settings.fxEnabled('hook') || q.sel === 'auto' && this.lastStyle === 'hook') return false;
    if (O.buffer.duration < 75) return hook.score >= 0.42;
    if (this.lastStyle === 'hook' || q.keyS < 0.4 || hook.score < 0.7) return false;
    const F = this.hookLen(q.L), a = q.loopIn ? q.inBeat : q.inBeat + q.L - F, v = Stems.voiceIn(I, I.posOfBeat(a), I.posOfBeat(q.loopIn ? a + q.loopIn.len : a + F));
    if (v == null || v > 0.4) return false;
    const w = Taste.w('hook', q.diff, q.genre); return q.sel === 'auto' ? hook.score >= 0.8 && (w >= 0.5 || Math.random() < w) : Math.random() < (hook.score >= 0.8 ? 0.3 : 0.2) * Math.min(w, 2.5);
  },
  // il vecchio, a BPM lontano, può continuare per tutto il passaggio invece di andare in loop? Sì se il loop
  // spezzerebbe una frase cantata che valeva la pena far finire. Quanto dura, da dove, e con che coda. Uno switch col cuore resta com'era
  carryOn(O, q) {
    const a = O.a; if (q.again) { if (!q.again.cont || q.now) return null; } else if (q.H || !['random', 'auto', 'echo', 'reverb'].includes(q.sel)) return null; // un effetto scelto a mano resta quello
    if (!Stems.ready(O) || a.beatTimes || Math.abs(q.rO - 1) > 0.25 || !q.free || q.ent !== 'auto') return null;
    const style = q.style === 'reverb' || (q.no && q.no.has('echo')) ? 'reverb' : 'echo'; if (q.no && q.no.has(style)) return null;
    const sung = (x, y) => Stems.voiceIn(O, O.posOfBeat(x), O.posOfBeat(y)) || 0, edge = (k) => Math.min(sung(k - 1, k), sung(k, k + 1));
    // solo se uscire lì toglie qualcosa: si canta e sta per partire il ritornello, o il brano è quasi finito. Negli altri casi il loop va bene
    const chorus = (a.sec || []).some(x => x.beat >= q.m && x.beat <= q.m + 8 && x.to === 'ritornello');
    if (!q.again && (edge(q.m) < 0.6 || !(chorus || q.endBeat - q.m <= 24))) return null;
    const L = q.again ? q.again.L : Math.min(32, Math.floor(q.D / 4) * 4); if (L < 16 || L > q.D) return null;
    const room = Math.round(q.oBeats(L - 2)); if (q.m + room > q.endBeat) { if (q.now || q.again) return null; } // la voce esce due beat prima del drop
    if (q.now || q.again) return { L, m: q.m, room, style };
    // si parte dove la voce, alla fine del passaggio, ha finito la frase. Un brano che sta per finire arriva fino in fondo
    let best = null, bc = Infinity;
    for (let k = q.m - 8; k <= q.m + 16; k += 4) {
      if (k < q.minStart || k + room > q.endBeat || k > Math.max(q.m, q.last) + 8) continue;
      const left = q.endBeat - k - room, c = edge(k + room) * 0.6 + Math.abs(k - q.m) / 60 + (left < 24 ? left / 40 : 0); if (c < bc) { bc = c; best = k; }
    }
    return best == null ? null : { L, m: best, room, style };
  },
  hookLen(L) { return L >= 32 ? 16 : L >= 24 ? 12 : 8; },
  // ingresso scelto nel riquadro: vale anche per i brani dopo, finché non si cambia. Quello messo su un brano della coda vale solo per lui
  entry: 'auto',
  entryOf(t) { return (t && t.entry) || this.entry; },
  // il deck del prossimo brano si ferma dove entrerà, così si vede da dove parte
  showEntry() {
    const p = this.plan, I = this.to; if (!p || I.remote || this._shown === p || this.trans || !I || I.playing || !I.buffer || !I.a) return;
    this._shown = p; I.pausedPos = clamp(I.posOfBeat(p.inBeat), 0, I.buffer.duration - 0.05); updateDeckUI(I);
  },
  makePlan(O, I, mode, styleSel, wait) {
    const a = O.a, b = I.a;
    let sel = styleSel || (this.pick && this.pick.id) || $('#amSwitch').value; const asked = sel; // asked = quello scelto nel riquadro: resta scritto nel piano
    const curBeat = O.beatOf(O.pos);
    // il brano in uscita si adatta al BPM ORIGINALE del nuovo (metà/doppio se più vicino)
    const t = bestTempoRatio(b.bpm, a.bpm), rO = t.r, diff = Math.abs(rO - 1);
    const oBpm = a.bpm * O.rate;
    const kr = compat({ bpm: b.bpm, key: a.key, energy: a.energy }, { bpm: b.bpm, key: b.key, energy: b.energy }).key;
    const iFull = (b.introEnd - b.mixIn) < 8;
    const pace = this.pace(O, I), genre = this.genreOf(a, O.track), vote = Votes.plan(O.track, I.track), sctx = { pace, keyS: kr.s, genre, no: vote.no, yes: vote.how && vote.how.style };
    // Effect Lab: uno switch creato dal DJ, scelto a mano o uscito a sorte. Con un deck del socio suona il suo gemello, che conoscono tutti e due
    const duo2 = O.remote || I.remote; if (Jam.on) { if (sel === 'bridge') sel = 'roll'; if (sctx.yes === 'bridge') sctx.yes = 'roll'; } if (duo2) { sel = Vinyl.twin(sel); sctx.yes = Vinyl.twin(sctx.yes); sctx.duo = true; } else sel = Lab.draw(sel, O, I, vote, mode) || sel;
    let drop = this.dropOf(b);
    const base = a.phraseOffset % 16;
    const ceil16 = (k) => base + Math.ceil((k - base) / 16) * 16, floor16 = (k) => base + Math.floor((k - base) / 16) * 16;
    const endBeat = a.lastSoundBeat;
    // Tutti gli switch hanno la stessa forma: per L beat i due brani suonano insieme (il nuovo entra piano senza bassi, il vecchio
    // se ne va con l'effetto scelto) e il vecchio è GIÀ uscito quando il nuovo droppa. "m" = beat del vecchio dove entra il nuovo.
    let style = this.chooseStyle(sel, diff, false, iFull, sctx);
    const my = Lab.get(style);
    let own = !my && Moves.owns(O, I, rO, vote.how, sel); // salto troppo grande: il vecchio chiude al suo tempo e con la sua nota
    const far = diff > 0.1 || rO > Moves.UP && !vote.how || own || my && Lab.pulls(O, rO) ? 'loop' : null; // tempi lontani: le ultime battute del vecchio vanno in loop già al tempo del nuovo, senza cambiare nota
    const rI = Moves.meet(O, I, rO, far), rM = rO * rI; // rO = tutta la differenza, rM = quella che fa il vecchio, rI = la velocità del nuovo finché suonano insieme
    let R = far || Math.abs(rM - O.rate) < 1e-4 ? 0 : Math.abs(rM / O.rate - 1) < 0.005 ? 4 : Math.abs(rM / O.rate - 1) > 0.03 && mode !== 'now' && !vote.how ? 32 : 16;     // beat di rincorsa del vecchio prima dell'ingresso
    const ent = this.entryOf(I.track), clampB = (k) => Math.max(0, k);
    let land = drop, inBeat = null; // land = beat del nuovo in cui arrivano i suoi bassi
    if (ent === 'intro') inBeat = clampB(b.barOffset + Math.floor((b.firstSoundBeat - b.barOffset) / 4) * 4);
    else if (ent === 'cue' && I.track.hot && I.track.hot[0] != null) inBeat = clampB(Math.round(gBeatOf(b, I.track.hot[0])));
    const Lsel = this.L, first = clampB(b.mixIn);
    // questo passaggio ha un cuore: stessa durata e stesso punto dell'altra volta, se griglia e ingresso sono gli stessi
    const H = vote.how, again = H && H.style === style && H.ent === ent && !!H.far === !!far && Votes.same(H.gO, a) && Votes.same(H.gI, b) ? H : null; if (again && again.drop != null && again.inBeat != null) drop = land = again.drop;
    let L = Lsel === 'auto' && again ? again.L : Lsel === 'auto' && my ? Math.min(my.len, far ? 16 : 32) : Lsel === 'auto' ? this.autoLen({ keyS: kr.s, diff: own ? 1 : diff, pace, genre, intro: drop - first, bl: b.beatLen }) : far ? Math.min(Lsel, 16) : Lsel;
    if (mode === 'now') L = Math.min(L, 32); else if (mode === 'end') L = Math.min(L, 16); // "Lascia finire": il brano resta da solo il più possibile
    const short = far || again ? null : this.lastBeats(O, { L, R, rO, bl: b.beatLen, curBeat, endBeat, sel, style }); if (short) { L = short.L; R = short.R; }
    if (inBeat != null) {
      const d0 = drop - inBeat;
      // un'intro lunghissima non è un passaggio lunghissimo: il vecchio esce prima e l'intro finisce da sola, coi suoi bassi
      const top = again ? again.L : Lsel === 'auto' && ent === 'intro' ? (pace === 'club' ? 64 : b.beatLen * 32 > Moves.LONG ? 24 : 32) : 1e9;
      if (d0 >= 8 && !(short && d0 > L) && (ent === 'intro' || d0 <= 64)) { L = d0; if (L > top) { L = top; land = inBeat + L; } }
      else if (ent === 'intro' && !again) inBeat = null; // non c'è un'intro: il primo basso del drop non si suona senza bassi
      else { L = Math.min(L, 16); land = inBeat + L; }
    }
    // intro più corta del passaggio: si ripete a tempo (loop d'ingresso) invece di far droppare il nuovo col vecchio ancora dentro
    let loopIn = null;
    if (inBeat == null) {
      const D = ent === 'drop' ? 0 : drop - first;
      if (D >= L) inBeat = drop - L;
      else {
        const len = [32, 16, 8, 4].find(x => x <= D && L % x === 0);
        if (len) { inBeat = drop - len; loopIn = { from: inBeat, len, wraps: L / len - 1 }; }
        else { inBeat = drop; L = Math.max(4, Math.round(L / 4) * 4); const n = L >= 16 && L % 8 === 0 ? 8 : 4; loopIn = { from: drop, len: n, wraps: L / n }; } // un giro di 8 beat stanca meno di quattro da 4
      }
    }
    const oBeats = (n) => n * b.beatLen * rO / a.beatLen; // beat del vecchio che passano in n beat del nuovo
    let hook = !far && L >= 12 && (sel === 'random' || sel === 'auto' || style === 'hook') ? (again && again.hook) || this.pickHook(O, b.beatLen * rO) : null;
    if (style !== 'hook' && !H && !(vote.no && vote.no.has('hook')) && this.hookFits(O, I, hook, { sel, keyS: kr.s, L, inBeat, loopIn, diff, genre })) style = 'hook';
    if (['random', 'auto'].includes(sel) && !H && !far && style !== 'hook' && this.weaveFits(O, I, { sel, keyS: kr.s, L, m: null, inBeat, loopIn, diff, genre, no: vote.no })) style = 'weave';
    if (style === 'weave' && (far || diff > 0.1 || L < 12)) style = far ? 'echo' : 'bassswap';
    if (style === 'hook' && (far || L < 12 || (Stems.ready(O) && O.track._hooks && !hook))) style = 'echo';
    if (style !== 'hook') hook = null;
    // con la parola in loop il vecchio deve bastare solo fino a dove comincia il loop: un brano corto suona fino in fondo
    let room = far ? 4 : Math.ceil(oBeats(hook ? L - this.hookLen(L) : L));
    let minStart = curBeat + R + 4;
    if (mode !== 'now') {
      // il brano deve farsi sentire: dopo il drop (almeno 8 battute oltre l'intro), almeno 64 beat e almeno 1'20" DA QUANDO È ENTRATO
      // (prima si contava dall'inizio del file: un brano entrato sul drop restava in onda anche solo 1'). Set veloci veri: 1'20"-2'30" a brano.
      const from = O._amFrom != null ? O._amFrom : 0;
      const stay = Styles.stay(), floor = stay ? Math.max(from + 48, from + Math.ceil(stay[0] / a.beatLen)) : pace === 'club' ? Math.max(a.introEnd + 64, from + 128, from + Math.ceil(150 / a.beatLen)) : Math.max(from + 64, from + Math.ceil(55 / a.beatLen));
      const cap = Math.max(curBeat + R + 4, Math.min(a.nBeats * 0.8, a.lastSoundBeat - Math.max(hook ? 0 : 32, room)));
      minStart = Math.max(minStart, Math.min(floor, cap));
    }
    let m, where, last = Infinity, kept = false;
    // Scambio voce e Incastro vivono di un pezzo preciso del vecchio: la sua voce nella seconda metà oppure, se a cantare sarà il nuovo, i suoi bassi.
    // duo(k) = quanto ne manca entrando al beat k (0 = c'è tutto)
    const sings = style === 'weave' && Stems.ready(I) && Stems.voiceIn(I, I.posOfBeat(inBeat), I.posOfBeat(inBeat + (loopIn ? loopIn.len : L))) >= 0.3;
    const dry = (x, y) => { let e = 0, n = 0; for (let k = Math.round(x); k < y; k++) { e += (a.lowBeats && a.lowBeats[k] < 120) ? 1 : 0; n++; } return n ? e / n : 0; };
    const duo = far || !Stems.ready(O) || !['vocalswap', 'weave'].includes(style) ? null : sings ? (k) => 1.5 * dry(k, k + room)
      : (k) => 1.5 * (1 - Stems.voiceIn(O, O.posOfBeat(k + room / 2), O.posOfBeat(k + room - 2))) + 0.3 * Math.min(...[-1, 0].map((d) => Stems.voiceIn(O, O.posOfBeat(k + room + d), O.posOfBeat(k + room + d + 1)) || 0)) + 0.4 * dry(k, k + room / 2);
    if (mode === 'now') {
      m = a.barOffset + Math.ceil((curBeat + R + Math.max(1.5, this.slack() * O.rate / a.beatLen) - a.barOffset) / 4) * 4; where = 'subito';
      // "Mixa ora": se entro 4 battute c'è un punto migliore (cambio di parte, fine frase, chi canta che si ferma) si aspetta quello
      if (wait) {
        const sung = (x, y) => Stems.ready(O) ? Stems.voiceIn(O, O.posOfBeat(x), O.posOfBeat(y)) || 0 : 0, m0 = m;
        // il drop di chi è in onda è appena passato: finché non ha suonato 32 beat, entro le stesse 4 battute conviene lasciarlo respirare.
        // I due "Mixa ora" partiti subito dopo il drop hanno preso un pollice giù, quelli arrivati più tardi un cuore
        const from = O._amFrom || 0, dr = this.dropOf(a), born = dr >= from ? dr : from, young = (k) => clamp(1 - (k - born) / 32, 0, 1);
        const good = (k) => ((a.sec || []).some(x => x.beat === k) ? 0.6 : 0) + ((((k - a.phraseOffset) % 16) + 16) % 16 === 0 ? 0.4 : (((k - a.phraseOffset) % 8) + 8) % 8 === 0 ? 0.2 : 0) - 0.4 * Math.min(sung(k - 1, k), sung(k, k + 1)) - (k - m0) / 40 - young(k) - (duo ? duo(k) : 0);
        for (let k = m0 + 4; k <= m0 + 16 && k + room <= endBeat; k += 4) if (good(k) > good(m) + 0.05) m = k;
        if (m > m0) where = 'tra poche battute, sul punto giusto';
      }
    }
    // lascia finire: si entra all'ultimo, il brano arriva alla sua ultima battuta
    else if (mode === 'end') { m = Math.max(a.barOffset + Math.ceil((curBeat + R + 1.5 - a.barOffset) / 4) * 4, a.barOffset + Math.floor((endBeat - room - a.barOffset) / 4) * 4); where = 'a fine brano'; kept = true; }
    else if (mode === 'smart' && again && again.L === L && again.m >= minStart && again.m <= minStart + 160 && again.m + room <= endBeat) { m = again.m; where = 'come ti è piaciuto'; kept = true; }
    else {
      const br = this.breaks(a, minStart);
      const nextPhrase = a.phraseOffset + Math.ceil((minStart - a.phraseOffset) / 16) * 16;
      // fine ritornello: frase piena seguita da un calo netto di energia
      const PH = a.phrases || [];
      let chorusEnd = null;
      for (let i = 1; i < PH.length; i++) {
        const q = PH[i], pr = PH[i - 1];
        if (q.beat < minStart || q.beat + 16 > endBeat) continue;
        if (pr.rel >= 0.7 && (q.rel <= pr.rel * 0.78 || ((pr.lowRel ?? pr.low) >= 0.7 && (q.lowRel ?? q.low) <= (pr.lowRel ?? pr.low) * 0.6))) { chorusEnd = q.beat; break; }
      }
      // set veloce: drop, ritornello, poi via mentre parte la strofa dopo. Mai oltre la fine del secondo ritornello né oltre 1'40" da quando è entrato
      last = minStart + 160;
      const stay = Styles.stay(); if (stay) last = Math.max(minStart, (O._amFrom || 0) + Math.ceil(stay[1] / a.beatLen));
      else if (pace === 'fast') { const from = O._amFrom != null ? O._amFrom : 0, ch = (a.sec || []).filter(x => x.from === 'ritornello' && x.to !== 'ritornello' && x.beat > from + 16); last = Math.max(minStart, Math.min(from + Math.ceil(100 / a.beatLen), ch[1] ? ch[1].beat : Infinity)); }
      const part = mode === 'smart' || mode === 'chorus' ? this.partExit(a, minStart, Math.min(endBeat - room, last), mode === 'chorus') : null;
      if (part) { m = part.m; where = part.where; }
      else if (mode === 'smart') {
        const cands = [];
        if (br.length) cands.push({ m: br[0].start, where: 'break senza bassi' });
        if (chorusEnd != null) cands.push({ m: chorusEnd, where: 'fine del ritornello' });
        const c = cands.sort((x, y) => x.m - y.m)[0];
        // set veloce: un break lontano non si aspetta ("Ain't Going" restava in onda fino in fondo), si esce alla prima fine frase
        if (c && !(pace === 'fast' && c.m > minStart + 48 && nextPhrase + room <= endBeat)) { m = c.m; where = c.where; }
        else if (c) { m = nextPhrase; where = 'fine frase'; }
        else mode = 'break';
      } else if (mode === 'chorus') {
        if (chorusEnd != null) { m = chorusEnd; where = 'fine del ritornello'; } else mode = 'break';
      }
      if (m != null) { /* scelto sopra */ }
      else if (mode === 'break' && br.length && br[0].start <= nextPhrase + 48) { m = br[0].start; where = 'break senza bassi'; }
      else if (mode === 'break' && nextPhrase + 16 <= endBeat) { m = nextPhrase; where = 'prossima frase'; }
      else {
        const late = br.filter(x => x.start > a.nBeats * 0.6 && x.start + 8 <= endBeat);
        const latest = floor16(endBeat - Math.max(room, 16));
        if (late.length && late[0].start <= latest + 16) { m = late[0].start; where = 'outro senza bassi'; }
        else if (a.outroStart > a.nBeats * 0.5 && a.outroStart < latest && a.outroStart >= minStart) { m = floor16(a.outroStart); where = 'outro'; }
        else { m = Math.max(latest, ceil16(minStart)); where = 'fine brano'; }
      }
      if (m < minStart) m = ceil16(minStart);
      // set veloce: senza un cambio di parte adatto si esce comunque a fine frase entro lo stesso limite
      if (pace === 'fast' || stay) {
        const capB = Math.max(last, ceil16(minStart));
        if (m > capB && ceil16(minStart) <= capB) { const p = this.partExit(a, minStart, capB); m = p ? p.m : Math.max(ceil16(minStart), Math.min(nextPhrase, floor16(capB))); where = (p ? p.where : 'fine frase') + ' · set veloce'; }
      }
    }
    // si aspetta (o si anticipa) una frase di 8 beat se così non si taglia chi canta (con le voci già separate conta che la voce finisca dove
    // entra il nuovo e che nel passaggio si canti poco) e se così non resta un vuoto: il vecchio già nel suo break e il nuovo ancora a intro bassa
    if (mode !== 'now' && !kept) {
      const voc = Stems.ready(O), empty = this.hollow(O, I, { L, rO, inBeat, loopIn, far, hook });
      if (voc || empty) {
        const onPart = (a.sec || []).some(x => x.beat === m), sung = (x, y) => Stems.voiceIn(O, O.posOfBeat(x), O.posOfBeat(y)) || 0;
        // per Scambio voce e Incastro vale il contrario: serve un punto dove il vecchio canta, non dove tace
        const words = (k) => voc && duo ? duo(k) : voc ? Math.min(sung(k - 1, k), sung(k, k + 1)) * 0.6 + sing * sung(k, k + room) - 0.15 * sung(k - 8, k) : 0, gap = (k) => empty ? 1.4 * empty(k) : 0, 
          // meglio il vecchio che canta sull'intro del nuovo di mezzo passaggio vuoto, ma solo se quell'intro non canta anche lei: due voci insieme no
          duet = Stems.ready(I) ? Math.min(1, 1.5 * (Stems.voiceIn(I, I.posOfBeat(inBeat || 0), I.posOfBeat((inBeat || 0) + (loopIn ? loopIn.len : L))) || 0)) : 0, sing = gap(m) > 0.4 ? 0.35 + 0.65 * duet : 1;
        const cost = (k) => words(k) + gap(k) + Math.abs(k - m) / 80 + (onPart && k !== m && !a.sec.some(x => x.beat === k) ? 0.2 : 0);
        let best = m, bc = cost(m) - 0.05; for (const dk of voc && duo ? [-32, -24, -16, -8, 8, 16, 24, 32, 40, 48] : [-16, -8, 8, 16, 24, 32]) { const k = m + dk; if (k < minStart || k > Math.max(m, last) || k + room > endBeat || k < curBeat + R + 4) continue; const c = cost(k); if (c < bc) { bc = c; best = k; } }
        if (best !== m) { where = words(m) - words(best) >= gap(m) - gap(best) ? (voc && duo ? 'nel punto giusto per lo scambio' : 'fine della strofa cantata') : 'prima che il brano si svuoti'; if (best > m && where[0] === 'p') where = 'quando il brano è di nuovo pieno'; m = best; }
      }
    }
    // BPM lontani e il vecchio sta cantando: niente loop di due battute, che taglia la frase a metà. Continua a cantare sopra l'intro del nuovo
    const cont = far && !my && inBeat != null && mode !== 'end' && !(rO > 1 && own || rO > Moves.UP && !vote.how) ? this.carryOn(O, { m, room, L, D: drop - first, rO, style, sel, ent, again, H, no: vote.no, oBeats, minStart, last, endBeat, free: Lsel === 'auto', now: mode === 'now' }) : null;
    if (cont) { own = false; L = cont.L; m = cont.m; style = cont.style; inBeat = drop - L; land = drop; loopIn = null; room = cont.room; if (!kept && mode !== 'now') where = 'finisce la frase'; }
    const oBreak = a.lowBeats ? a.lowBeats[Math.min(a.nBeats - 1, m)] < 120 : false;
    // ora si sa dove escono ed entrano: la scelta si rifà guardando quei due pezzi. Uno switch col cuore resta quello
    if ((sel === 'auto' || sel === 'random') && !H && !my && !hook && !cont && style !== 'weave') { sctx.tr = this.traits(O, I, { m, L, rO, inBeat, loopIn, land, brk: oBreak, genre }); style = this.chooseStyle(sel, diff, oBreak, iFull, sctx); }
    if (own) { style = Moves.pick(style, sel, vote.no, H, diff, genre); if (!kept && mode !== 'end' && m - 8 >= minStart) m -= 8; } // il gesto finisce con la frase, non dopo
    if (style === 'bridge' && !own) style = 'roll'; // il ponte serve solo a cambiare tempo
    const oLoop = again ? !!again.oLoop : Moves.wants(O, I, { style, sel, far, L, loopIn, pact: I.remote || O.remote });
    const pair = Moves.duo(O.track, I.track) && !Jam.on && ['random', 'auto'].includes(sel) && !(vote.no && vote.no.has('looproll')) ? Moves.duoPlan(O, I, { a, b, m, R, rO, drop, endBeat, curBeat, minStart }) : null;
    const f = fxById(style);
    // il vecchio deve bastare per tutto il passaggio: se finisce prima si anticipa l'ingresso
    if (m + room > endBeat) {
      const earliest = a.barOffset + Math.ceil((curBeat + R + 1.5 - a.barOffset) / 4) * 4;
      m = Math.max(earliest, a.barOffset + Math.floor((endBeat - room - a.barOffset) / 4) * 4);
    }
    if (mode !== 'now' && where) {
      where += ` · ${L} beat insieme` + (genre === 'club' ? ' · house/techno' : genre === 'trap' ? ' · trap' : genre === 'reggaeton' ? ' · reggaeton' : genre === 'rap' ? ' · rap' : '');
      if (ent === 'intro') where += ' · intro fusa';
    }
    const sg = my ? null : again ? again.sg || null : own || pair ? null : Sign.pass(O, I, { style, far, cont, sel, L, genre });
    return Vinyl.warm(this.noRepeat(I, { ...(sg ? { sg } : {}), m, L, R, E: 0, genre, hook, inBeat, land, loopIn, far, cont: !!cont,
      rO: rM, ...(rI !== 1 ? { rI } : {}), mult: t.mult, oBpm, iBpm: b.bpm, diff, style, kind: f.kind, where, keyLabel: kr.label, mode, sel: asked, keyS: kr.s, share: !again || !!again.share, flow: !again || !!again.flow, liked: !!again, wait: !!wait, ib: ent === 'intro' && !loopIn, pace, drop, ...(own ? { own: true } : {}), ...(oLoop ? { oLoop: true } : {}), ...(again && again.bed ? { bed: true } : {}), ...(again && again.rise != null ? { rise: again.rise } : {}), ...(pair || {}) }), I);
  },
  // il brano in onda sta per finire e non basta per tutto il passaggio: la rincorsa si accorcia e, se serve, anche lo switch, così il vecchio
  // resta fino in fondo invece di sparire a metà. null = basta così com'è
  lastBeats(O, q) {
    const a = O.a, left = (R) => q.endBeat - a.barOffset - Math.ceil((q.curBeat + R + 1.5 - a.barOffset) / 4) * 4, need = (L) => Math.ceil((L - 1) * q.bl * q.rO / a.beatLen); // l'ultimo beat è già muto
    // con la parola in loop il vecchio serve solo fino a dove comincia il loop: se ci arriva, va bene com'era
    const h = q.style === 'hook' || (['random', 'auto'].includes(q.sel) && O.buffer && O.buffer.duration < 75) ? this.pickHook(O, q.bl * q.rO) : null, word = q.L >= 12 && (h ? q.style === 'hook' || h.score >= 0.42 : q.style === 'hook' && !(Stems.ready(O) && O.track._hooks));
    if (left(q.R) >= need(word ? q.L - this.hookLen(q.L) : q.L)) return null;
    const near = Math.abs(q.rO / O.rate - 1) < 0.03, R = (near ? [4, 0] : [8, 4]).map(x => Math.min(x, q.R)).find((x, i) => i || left(x) >= need(8)), n = left(R);
    return { R, L: need(q.L) <= n ? q.L : Math.min(q.L, [24, 16, 8].find(x => need(x) <= n) || 8) };
  },
  // il nuovo non ha un'intro e canta subito: ripetere i primi beat cantati lo fa ripartire più volte da capo (pollice giù), farlo andare avanti
  // senza bassi si mangia i primi colpi del suo drop (detto da Vega). Così gira la sola base, senza voce né bassi, come un'intro:
  // sul primo colpo del drop arrivano insieme voce e bassi. Scambio voce e Incastro lo fanno già per conto loro
  noRepeat(I, p) {
    const q = p.loopIn; if (!q || q.from !== p.land || q.wraps < 2 || p.liked || p.duo || I.remote || ['vocalswap', 'weave'].includes(p.style)) return p;
    if (!Stems.ready(I) || !(Stems.voiceIn(I, I.posOfBeat(q.from), I.posOfBeat(q.from + q.len)) >= 0.5)) return p;
    p.bed = true; return p;
  },
  mixNow() {
    if (!this.on) { toast('Avvia prima l\'Automix'); return; }
    if (!this.lead || this.trans || !this.plan) return; Sign.stop(); this.whole = null;
    // premuto due volte: parte alla prossima battuta senza aspettare
    this.plan = Jam.plan(this.lead, this.to, 'now', this.pick ? this.pick.id : this.plan.style, this.plan.mode !== 'now');
    this.status();
  },
  // brani dal vivo (griglia dinamica): durante il blend il vecchio segue il tempo locale del nuovo e corregge la fase,
  // così i colpi restano insieme anche se uno dei due "respira". Il nuovo tiene la sua velocità.
  phaseLock(now) {
    const tr = this.trans; if (!tr.lock || now < tr.tStart || now > tr.lockEnd) return;
    const { O, I } = tr; if (O.remote || !O.playing || !I.playing) return;
    const localBl = (d, b) => { const k = Math.floor(b); return gPosOfBeat(d.a, k + 1) - gPosOfBeat(d.a, k); };
    const bO = O.beatOf(O.posAt(now)), bI = I.beatOf(I.posAt(now)), mult = tr.mult || 1;
    let x = bO * mult - bI; x -= Math.round(x);
    const blI = localBl(I, bI) / (I.rate || 1), r0 = localBl(O, bO) / (blI * mult);
    // un pezzo di griglia sbagliato (o un brano che cambia tempo a metà) non deve far scappare la velocità: mai oltre il 6% da quella dello switch
    const r = clamp(r0 * clamp(1 - x * blI / 1.5, 0.98, 1.02), tr.rO * 0.94, tr.rO * 1.06);
    if (Math.abs(r - O.rate) > 1e-4) O.setRate(r, now);
  },
  // quando il brano in uscita deve iniziare a muoversi (rampa di tempo o effetto)
  prepBeat(p) { return p.m - p.R; },
  tick() {
    if (!this.on || !ctx) return;
    const now = ctx.currentTime, O = this.lead;
    if (O && O.remote && !this.trans) return Jam.wait(O); // in onda c'è il socio
    // pausa voluta dal DJ: il brano aspetta fermo, non parte quello dopo (a fine brano invece pausedPos è alla fine)
    if (!this.trans && O && O.buffer && !O.playing && O.pausedPos < O.buffer.duration - 0.05) { this.status(); return; }
    if (this.trans) { const tr = this.trans; if (tr.loopExit && now >= tr.loopExit) { tr.loopExit = 0; if (tr.I.loop) tr.I.exitLoop(); } if (now >= tr.tEnd) this.finish(); else this.phaseLock(now); this.status(); return; }
    if (!O || !O.playing) {
      if (this.cross && this.plan) return Jam.lost(); // il brano è finito prima dello switch verso il socio: si va avanti da soli
      if (O && !O.playing && this.plan) { const I = O.other; I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.play(now + 0.05, I.posOfBeat(this.plan.inBeat)); this.lead = I; this.played.add(I.track.id); this.firstMix = false; this.prepareNext(); }
      else if (this._loading || this._wait) return; // il prossimo sta arrivando: non chiudere il set
      else if (O && !O.playing && !this.plan) { this.status('Fine della scaletta.'); this.stop(); }
      return;
    }
    if (!this.plan) { this.status(); return; }
    const p = this.plan;
    if (O.loop && !(O._roll && Sign.run && Sign.run.d === O)) O.exitLoop();
    const tPrep = O.timeAtPos(O.posOfBeat(this.prepBeat(p)));
    // se il momento è passato (es. scheda in background, timer rallentati) mixa alla prossima battuta invece di rimandare a fine brano
    if (tPrep < now + Math.max(0.05, this.cost * 1.2)) { this.plan = Jam.plan(O, this.to, 'now', p.sel === 'random' ? p.style : p.sel); return; }
    if (this.cross) { if (Jam.ready(O, p, tPrep, now)) this.commit(O, this.cross, p, tPrep); this.status(); return; }
    const look = Math.max(2.5, this.slack()); // margine ampio: in background i timer girano 1 volta al secondo
    // "Scambio voce" ha bisogno delle voci separate: se mancano pochi secondi si aspetta la battuta giusta, non si ripiega subito
    if (STEM_STYLES.includes(p.style) && tPrep - now < look && !(Stems.ready(O) && Stems.ready(O.other)) && Stems.ok) {
      this._vsWait = this._vsWait || now; Stems.prepare(O); Stems.prepare(O.other);
      if (now - this._vsWait < 20 && O.a.lastSoundBeat - O.beatOf(O.pos) > p.L + p.R + 16) { this.plan = Object.assign({}, p, { m: p.m + 4 }); this.status('Separo le voci dei due brani, poi parte lo scambio…'); return; }
    }
    this._vsWait = 0;
    if (tPrep - now < look) this.commit(O, O.other, p, tPrep); else Sign.solo(O, p);
    this.status();
  },
  // rampa di tempo del brano in uscita fino al BPM del nuovo; ritorna l'istante in cui arriva al beat "toBeat"
  rampOut(O, fromT, beats, rTarget) {
    const r0 = O.rate; let t = fromT;
    if (beats <= 0 || Math.abs(rTarget - r0) < 1e-4) return O.timeAtPos(O.posOfBeat(this.plan.m));
    for (let k = 1; k <= beats; k++) { const r = r0 + (rTarget - r0) * k / beats; O.setRate(r, t); t += O.a.beatLen / r; }
    return t;
  },
  // voce e base di nuovo accese su entrambi i deck (a fine switch, o se l'Automix si ferma a metà)
  restoreStems() { if (!this._stemsRestore) return; for (const c of this._stemsRestore) c.setStems(1, 1); this._stemsRestore = null; },
  // Programmare uno switch è tutto o niente. Se il PC si inceppa proprio lì e l'ora prevista passa, mezzo switch lascerebbe il vecchio muto
  // e il nuovo mai partito: si rimette tutto com'era e si rifà alle prossime battute, con più anticipo. cost = quanto ci ha messo (s)
  cost: 0,
  slack() { return this.cost > 0.3 ? Math.min(6, this.cost * 2.5) : 0; },
  commit(O, I, p, tPrep) {
    if (O.remote || I.remote) return this.arrange(O, I, p, tPrep); // l'ora è già d'accordo col socio
    const was = { p: { ...p }, rate: O.rate, mixed: O._mixed, recent: this.recent, style: this.lastStyle, from: I._amFrom }, t0 = performance.now(); this._x = null; let bad = null;
    try { this.arrange(O, I, p, tPrep); } catch (e) { bad = e; }
    const s = (performance.now() - t0) / 1000; this.cost = Math.max(s, this.cost / 2);
    if (this.trans) this.trans.was = was;
    if (bad || ctx.currentTime > tPrep - 0.005) { console.warn('Switch programmato in ritardo, lo rifaccio', bad ? String(bad) : ''); this.again(O, I, was); }
  },
  // lo switch appena programmato non si può fare: il brano in onda torna come prima, chi entrava si ferma, e si sceglie un nuovo momento
  again(O, I, was) {
    const now = ctx.currentTime, x = this._x, p = was.p; if (x) x.dead = true; this.trans = null; this._x = null; I._sw = null;
    this.hushBits(this.bits || [], now); this.openWide(O.ch, now, 0.03); this.restoreStems(); O.setRate(was.rate); O._mixed = was.mixed;
    I.stop(); I.loop = null; I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.ch.autoGain.gain.setValueAtTime(0, now); I._amFrom = was.from;
    this.recent = was.recent; this.lastStyle = was.style; this.tries = (this.tries || 0) + 1;
    this.plan = Jam.plan(O, I, 'now', this.tries > 2 ? 'echo' : p.sel === 'random' ? p.style : p.sel); this.status();
  },
  // BPM lontani: la tonalità corretta non è arrivata in tempo. Meglio rimandare di qualche battuta che far sentire il vecchio accelerato e acuto
  tooLate(x) {
    const tr = this.trans; if (!tr || tr.x !== x || !tr.was || (this.tries || 0) > 1 || ctx.currentTime > x.tS - 0.03) return false;
    this.cost = Math.max(this.cost, 1.6); this.again(x.O, x.I, tr.was); return true;
  },
  hushBits(bits, now) { for (const { s, g } of bits) { try { g.gain.cancelScheduledValues(now); g.gain.setTargetAtTime(0, now, 0.01); s.stop(now + 0.06); } catch (e) { } } },
  // il canale di chi resta in onda torna intero da dove si trova, senza scalini. Torna quanto erano aperti i bassi
  openWide(co, now, dur, gate) {
    const back = [[co.gate.gain, 1, gate], [co.autoGain.gain, 1], [co.autoLow.gain, 0], [co.autoMid.gain, 0], [co.autoHi.gain, 0], [co.autoHP.frequency, 10], [co.autoLP.frequency, 22000]].map(([p, to, d]) => [p, p.value, to, d || dur]);
    co.resetAuto(true); for (const [p, v, to, d] of back) { p.cancelScheduledValues(now); p.setValueAtTime(v, now); p.linearRampToValueAtTime(to, now + d); }
    return back[2][1];
  },
  arrange(O, I, p, tPrep) {
    Sign.stop(); if (Jam.on && !I.remote) Jam.open(I);
    const now = ctx.currentTime, ci = I.ch, co = O.ch, L = p.L, rI = p.rI || 1, u = I.a.beatLen / rI; // u = durata di un beat del nuovo durante il passaggio
    co.resetAuto(); ci.resetAuto(); ci.autoGain.gain.setValueAtTime(0, now); ci.autoLow.gain.setValueAtTime(-40, now);
    I.rateNow = rI; I.setRate(rI); I.syncOn = false; I._mixed = rI !== 1; I._soft = I._mixed; O.syncOn = O._soft = false; O._mixed = true; // dopo lo switch TempoHome lo riporta al suo BPM
    this.bits = []; // loop, scratch ed echi di questo switch: se si annulla vanno zittiti
    const curve = (from, to, shape) => { const n = 64, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1); const y = shape === 'sin' ? Math.sin(x * Math.PI / 2) : shape === 'cos' ? 1 - Math.cos(x * Math.PI / 2) : x; a[i] = from + (to - from) * y; } return a; };
    const lin = (pr, a, t0, b, t1) => { pr.setValueAtTime(a, Math.max(now, t0)); pr.linearRampToValueAtTime(b, Math.max(now + 0.001, t1)); };
    const exp = (pr, a, t0, b, t1) => { pr.setValueAtTime(a, Math.max(now, t0)); pr.exponentialRampToValueAtTime(b, Math.max(now + 0.001, t1)); };
    const bO = O.a.beatLen / O.rate; // beat del vecchio al suo tempo di adesso
    // 1) il vecchio raggiunge il BPM d'incontro, poi i due brani suonano insieme per L beat
    const tS = p.tS ? p.tS : p.far ? O.timeAtPos(O.posOfBeat(p.m)) : this.rampOut(O, tPrep, p.R, p.rO), tB = (k) => tS + k * u, tD = tB(L);
    // 2) il nuovo: entra dall'intro (o da un pezzo dell'intro in loop) e deve sentirsi presto, senza bassi
    let loopExit = 0; if (p.duo) return Moves.duoGo(this, O, I, p, tPrep, { now, tS, tB, tD, u, curve, lin, exp });
    I.loop = null; if (!O.remote) this.noRepeat(I, p); // le voci possono essere arrivate dopo aver scelto il passaggio
    const weave = p.style === 'weave' ? this.weaveSide(O, I, p) : null; if (p.style === 'weave' && !weave) p.style = 'bassswap';
    if (p.style === 'vocalswap' && !p.far && Stems.ready(O) && !this.sings(O, O.posAt(tB(Math.floor(L / 8) * 4)), O.posAt(tB(L)))) p.style = 'bassswap';
    if (p.style === 'vocalswap' || weave === 'old') this.swapBed(I, p); else delete p.rise;
    if (p.loopIn) { const q = p.loopIn; I.loop = I.loopAt(I.posOfBeat(q.from), q.len); loopExit = tB(q.wraps * q.len) + 0.03; }
    else if (p.rise) { I.loop = I.loopAt(I.posOfBeat(p.land), L - p.rise); loopExit = tD + 0.03; } // dopo la base del drop si torna sul suo 1
    { const pos = I.posOfBeat(p.inBeat); I.play(tS + Math.max(0, -pos), Math.max(0, pos)); }
    const hand = p.far ? null : p.hand !== undefined ? p.hand : SetMemory.hand(); // tempi imparati dai mix a mano di Vega
    // il vecchio si è appena svuotato (comincia il suo break): il nuovo non ha niente da coprire e sale subito, sennò resta un vuoto
    const bare = p.flow && !p.far && L >= 12 && !I.remote && (p.prof ? sumDb(p.prof.e[0]) < sumDb(p.prof.b) - 9 : !O.remote && O.buffer && this.heard(O, p.m, p.m + 4) < 0.35 * this.heard(O, p.m - 16, p.m));
    const up = bare ? 1.5 : hand && hand.inn != null ? clamp(L * hand.inn * 1.6, 4, L * 0.6) : clamp(L / 4, 4, 8);
    // le intro sono spesso molto più basse del brano in onda: durante il passaggio si alzano (al massimo +6 dB) perché il nuovo si senta
    const cut = p.oLoop && !p.far && !weave && p.style !== 'vocalswap' && p.style !== 'hook' ? Moves.cut(this, O, I, p, tB) : null, bed = !!p.bed && Stems.ready(I) && !weave && p.style !== 'vocalswap' && (p.style !== 'hook' || !!p.own);
    const span = Moves.span(this.span(O, p, tS, u, L), cut), guard = p.style === 'vocalswap' || weave ? null : bed ? { c1: false, c2: false } : this.voiceClash(O, I, p, span, L);
    const swapOk = (p.style === 'vocalswap' || weave === 'old') && !p.far && Stems.ready(O) && Stems.ready(I);
    const lift0 = this.introLift(O, I, p, 0, weave === 'new' ? 'only' : swapOk || bed || (guard && guard.c1)), lift = this.introLift(O, I, p, 1, swapOk || bed), swapAt = this.breath(O, I, p, span, L),
      half = tB(Math.max(up + 1, p.rise || (p.flow && guard && guard.c1 ? swapAt : L / 2))); // il volume senza voce dura finché la voce non torna davvero: prima calava a metà e la musica del nuovo spariva per due beat
    ci.autoGain.gain.setValueCurveAtTime(curve(0, 0.9 * lift0, 'sin'), tS, up * u); lin(ci.autoGain.gain, 0.9 * lift0, tB(up) + 0.005, lift0, half - 0.03); lin(ci.autoGain.gain, lift0, half - 0.028, lift, half);
    lin(ci.autoGain.gain, lift, tD - 0.03, 1, tD);
    // 3) i bassi cambiano di mano in un colpo solo sull'1 di una battuta: quando il nuovo li ha, altrimenti sul suo drop
    const lbI = I.a.lowBeats; let swapK = L;
    if (p.kind === 'blend' && lbI && !p.loopIn && !p.far) { let kb = null; for (let k = Math.max(0, Math.round(p.inBeat)); k < Math.min(lbI.length, p.inBeat + L); k++) if (lbI[k] >= 120) { kb = k - p.inBeat; break; } if (kb != null) { const mid = Math.ceil(L * (hand && hand.bass != null ? clamp(hand.bass, 0.25, 0.9) : 0.5) / 4) * 4; swapK = clamp(kb > mid ? Math.floor(kb / 4) * 4 : mid, 4, L); } } // mai dopo il suo primo basso
    if (weave) swapK = weave === 'new' ? L : Math.floor(L / 8) * 4;
    const my = !O.remote && !I.remote && Lab.get(p.style); if (my) swapK = Lab.swap(my, p);
    // un basso in levare o una battuta prima del drop: è già il primo colpo, e deve essere pieno
    const early = swapK === L && !p.own ? Moves.pickup(I.a, p) : 0; swapK -= early;
    p.swapK = swapK; if (p.own) swapK = Moves.ownLow(O, I, p, u);
    // i bassi sono aperti PRIMA del colpo: aperti sul colpo, l'attacco della cassa usciva ancora filtrato
    ci.autoLow.gain.setValueAtTime(-40, Math.max(now, tB(swapK) - Moves.PRE)); ci.autoLow.gain.linearRampToValueAtTime(0, Math.max(now + 0.001, tB(swapK) - 0.02));
    if (bed) { ci.setStems(0, 1); ci.setStems(1, 1, tD - 0.06); this._stemsRestore = [co, ci]; }
    // il vecchio è sempre fuori un attimo prima del drop: i due brani pieni non si sovrappongono mai
    // con 16 beat o più è già muto due beat prima, così il drop resta tutto del nuovo
    const kEnd = L >= 16 ? L - 2 : L - 1, g = co.autoGain.gain, out = (k0, k1, shape) => { const a = tB(k0), z = Math.min(tB(k1), tB(Math.max(kEnd, k0 + 1)), tD - 0.008); g.setValueAtTime(1, a); g.setValueCurveAtTime(curve(1, 0, shape || 'cos').map(y => Math.pow(Math.max(0, y), 1.5)), a + 0.001, z - a - 0.002); }; // l'ultimo pezzo della sfumata è dolce: non si sente il punto in cui finisce
    const lowOut = (k, w) => { if (early) k = Math.min(k, swapK); lin(co.autoLow.gain, 0, tB(k) - 0.045, -40, tB(k) - 0.015 + (w || 0)); };
    if (p.kind === 'blend' && !p.far) lowOut(swapK >= L ? L - 0.05 : swapK);
    let style = p.style;
    const base = this._x = { half: swapAt, clash: guard, span, lift, lift0, hand, O, I, p, tPrep, tS, tB, tD, L, u, bO, now, curve, lin, exp, g, out, lowOut, swapK, co, ci, tail: 0, cut, bed };
    if (style === 'vocalswap' && !this.vocalSwap(base)) { style = p.style = 'bassswap'; }
    if (weave) this.weaveOut(base, weave);
    if (style === 'hook' && !p.own && !this.hookOut(base)) style = p.style = 'echo';
    if (my) { if (my.main !== 'voice') this.voiceGuard(base, p.far ? { c1: !!(guard && guard.c1) } : guard); Lab.exit(this, base, my); }
    else if (p.own) Moves.ownExit(this, base, style);
    else if (p.far) { if (!p.cont && p.flow && guard && guard.c1) this.voiceGuard(base, { c1: true }); this.farExit(base, style); } // il loop canta: la voce del nuovo entra quando lui se ne va
    else if (style !== 'vocalswap' && style !== 'hook' && !weave) { this.voiceGuard(base, guard); this.exitWith(base, style); }
    if (p.share && !weave && !p.own && !my) this.share(base, p.style);
    if (p.far && !my && !p.own && !p.cont && p.sg && p.sg.hand) Sign.clear(base);
    this.lastStyle = p.style; this.recent = this.recent.slice(-5).concat(p.style); I._amFrom = p.land;
    // brani dal vivo: il vecchio segue il tempo del nuovo, ma non mentre frena
    const lockEnd = ['brake', 'tapestop'].includes(style) ? tB(L - 4) - 0.1 : tD;
    this.trans = { O, I, x: base, bits: this.bits, sel: p.sel === 'random' ? undefined : p.sel, picked: !O.remote && this.pick && p.sel === this.pick.id ? this.pick : null, rO: p.own ? O.rate : p.rO, pact: p.pact, far: !!p.far, shared: base.shared, flow: base.flow, hook: base.hook, tPrep, tStart: tS, tEnd: tD + 0.03, L, ib: !!p.ib, bd: u, style: p.style, kind: p.kind, oBpm: p.oBpm, iBpm: p.iBpm, tail: base.tail, mult: p.mult, loopExit, lockEnd, lock: !p.far && !!(O.a.beatTimes || I.a.beatTimes) };
    if (p.sg && p.sg.fx) Sign.over(base);
    this.trans.sw = I._sw = { a: { key: O.track.key, title: O.track.title, id: O.track.id, deck: O.id }, b: { key: I.track.key, title: I.track.title, id: I.track.id, deck: I.id }, how: Votes.how(O, I, p) };
    this.plan = null;
  },
  // quanto è piena una battuta (dal beat b, bassi davvero esclusi). Il piano si rifà spesso: ogni battuta si misura una volta sola
  _body: new WeakMap(),
  body(d, b) {
    let M = this._body.get(d.buffer); if (!M) this._body.set(d.buffer, M = new Map());
    const p = d.posOfBeat(b), k = Math.round(p * 100); if (!M.has(k)) M.set(k, Math.hypot(...this.fine(d, p, d.posOfBeat(b + 4), undefined, 3)));
    return M.get(k);
  },
  // Quanto resta vuoto il passaggio se il nuovo entra al beat k del vecchio: 0 = mai, 1 = sempre. Si guarda una battuta alla volta la somma dei
  // due (senza bassi) rispetto a com'era prima; l'ultima battuta non conta, lì un respiro prima del drop ci sta. A BPM lontani
  // del vecchio girano le ultime due battute; con la parola in loop la seconda metà è piena di suo. null = non si può sapere
  hollow(O, I, q) {
    if (q.L < 12 || O.remote || !O.buffer || !I.remote && !I.buffer) return null;
    const per = I.a.beatLen * q.rO / O.a.beatLen, n = Math.floor((q.hook ? q.L - this.hookLen(q.L) : q.L - 4) / 4), old = (b) => this.body(O, Math.round(b));
    let full = 0; for (let b = 32; b < O.a.nBeats - 4; b += 32) full = Math.max(full, old(b));
    if (!(full > 0) || n < 1) return null;
    // il nuovo sta sul PC del socio: qui non si può ascoltare, si conta come un'intro qualsiasi
    const inn = []; for (let j = 0; j < n; j++) { const b = q.inBeat + (q.loopIn ? j * 4 % q.loopIn.len : j * 4); inn.push(I.remote ? full * 0.2 : this.body(I, b)); }
    const mean = inn.reduce((x, v) => x + v, 0) / n;
    const lift = clamp(0.85 * full / (mean || 1), 1, 2); // come introLift: le intro basse si alzano fino al doppio. 0.7: per lasciare spazio al vecchio il nuovo sta comunque un po' sotto
    return (k) => { let e = 0; for (let j = 0; j < n; j++) { const v = Math.hypot(old(q.far ? k - 8 + j * 4 % 8 : k + j * 4 * per), inn[j] * lift * (j ? 0.7 : 0.5)); e += clamp((-5 - 20 * Math.log10(v / full + 1e-6)) / 4, 0, 1); } return e / n; };
  },
  // quanto si sentono medi e alti di un brano tra due beat (bassi esclusi, come durante il passaggio); noVoice = senza la voce, 'only' = solo la voce
  heard(d, b0, b1, noVoice, low) {
    const B = d.buffer, sr = B.sampleRate, l = B.getChannelData(0), r = B.getChannelData(1), v = noVoice && B._voice ? B.getChannelData(2) : null, v2 = v && B.getChannelData(3);
    const a = Math.max(0, Math.floor(d.posOfBeat(b0) * sr)), z = Math.min(B.length, Math.floor(d.posOfBeat(b1) * sr)), step = 2, k = Math.exp(-2 * Math.PI * 220 * step / sr); let lp = 0, e = 0, n = 0;
    for (let i = a; i < z; i += step) { const w = v ? (v[i] + v2[i]) / 2 : 0, x = noVoice === 'only' ? w : (l[i] + r[i]) / 2 - w; lp += (1 - k) * (x - lp); const y = low ? x : x - lp; e += y * y; n++; }
    return n ? Math.sqrt(e / n) : 0;
  },
  // quanto alzare il nuovo nella prima (0) o seconda (1) metà del passaggio perché stia vicino al vecchio: le intro sono
  // basse, e senza bassi o senza voce (tolti per non coprire il vecchio) resta ancora meno
  introLift(O, I, p, part, noVoice) {
    const r = p.rise || p.L / 2, h = part ? p.L - r : r, a = p.inBeat + (p.loopIn ? 0 : part * r), z = a + (p.loopIn ? p.loopIn.len : h);
    // un'intro di sola cassa sembra piena, ma durante il passaggio la cassa non c'è: si misura quello che resta davvero
    const real = p.flow && (p.prof || !O.remote) && !I.remote && noVoice !== 'only' && O.buffer, lv = (d, x, y, v) => Math.hypot(...this.fine(d, d.posOfBeat(x), d.posOfBeat(y), v, 3));
    const i = real ? lv(I, a, z, noVoice ? false : undefined) : this.heard(I, a, z, noVoice), o = real ? p.prof ? 10 ** (sumDb(p.prof.b) / 20) : lv(O, p.m - 32, p.m + 16) : p.oLv != null ? p.oLv : this.heard(O, p.m - 32, p.m + 16);
    return i > 1e-4 && o > 0 ? clamp(0.85 * o / i, 1, part === 0 ? (noVoice ? 3 : 2) : noVoice ? 1.4 : 2) : 1;
  },
  // Scambio voce: la voce del vecchio deve cantare su una base che si sente. Se prima del drop il nuovo è un break quasi vuoto o senza bassi,
  // da metà passaggio suona la base del suo drop, e sul drop vero entra la voce nuova.
  // Prima quelle due battute giravano in loop per tutto il passaggio: lo stesso pezzo cinque volte di fila (Vega, Limousine e STUPIDA: "non si fonde").
  // Ora l'intro suona davvero e arriva da sola sul drop: la base va avanti dritta (rise = su quale beat), e si torna sull'1 una volta sola, con la voce
  swapBed(I, p) {
    if (p.far || !Stems.ready(I) || p.L % 8) return;
    const L = p.L, h = Math.floor(L / 8) * 4, bed = p.loopIn ? this.heard(I, p.inBeat, p.inBeat + p.loopIn.len, true, true) : this.heard(I, p.inBeat + h, p.inBeat + L, true, true), full = this.heard(I, p.land, p.land + 16, true, true);
    const old = p.liked && p.rise == null, own = p.loopIn && p.loopIn.from === p.land; delete p.rise; if (bed >= full * 0.5 && (old || !own)) return; // own: si entra già dal drop
    const r = L === 24 && p.style === 'vocalswap' ? 8 : h; // uno switch col cuore resta com'era
    // l'intro che porta al drop deve esserci e sentirsi (senza contare i bassi, che nel passaggio sono comunque chiusi)
    if (!old && !own && r % 8 === 0 && p.land >= r && this.heard(I, p.land - r, p.land, true) > 0.2 * this.heard(I, p.land, p.land + 16, true)) { p.inBeat = p.land - r; p.loopIn = null; p.rise = r; return; }
    const n = !old && L % 32 === 0 ? 16 : 8; p.inBeat = p.land; p.loopIn = { from: p.land, len: n, wraps: L / n }; if (!old) p.rise = 0;
  },
  // pezzo di brano suonato a parte (loop, scratch, backspin): passa dagli stessi filtri ed effetti del deck
  // seam: pezzo di un loop. Il passaggio da un giro all'altro avviene PRIMA del beat (da 12 a 4 ms) incrociando i due, così il colpo di cassa
  // resta intero e il volume non cala. Senza, ogni pezzo si apre e si chiude da solo
  piece(co, buf, when, offset, rate, stopAt, vol = 1, seam) {
    const s = ctx.createBufferSource(), g = ctx.createGain(); s.buffer = buf; s.playbackRate.value = rate; if (this.bits) this.bits.push({ s, g });
    g.channelCount = 4; g.channelCountMode = 'explicit'; g.channelInterpretation = 'discrete';
    if (seam && offset > 0.012 * rate) {
      g.gain.value = 0; when -= 0.012; offset -= 0.012 * rate; stopAt -= 0.004;
      g.gain.setValueCurveAtTime(SEAM_IN.map(x => x * vol), when, 0.008); g.gain.setValueCurveAtTime(SEAM_OUT.map(x => x * vol), Math.max(when + 0.009, stopAt - 0.008), 0.008);
    } else {
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(vol, when + 0.004);
      g.gain.setValueAtTime(vol, Math.max(when + 0.005, stopAt - 0.005)); g.gain.linearRampToValueAtTime(0, stopAt);
    }
    s.connect(g); g.connect(co.entry); s.start(when, Math.max(0, offset)); s.stop(stopAt + 0.01); s.onended = () => g.disconnect(); return s;
  },
  reversed(O, from, dur) {
    const sr = O.buffer.sampleRate, n = Math.max(1, Math.floor(dur * sr)), st = Math.max(0, Math.floor(from * sr) - n), b = ctx.createBuffer(O.buffer.numberOfChannels, n, sr);
    for (let c = 0; c < b.numberOfChannels; c++) { const s0 = O.buffer.getChannelData(c), d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = s0[st + n - 1 - i] || 0; }
    return b;
  },
  // loop del vecchio al tempo del nuovo, da tB(k0): lista di [lunghezza in beat del nuovo, volte]. Il pezzo è quello appena sentito.
  loops(x, k0, seq, endPos) {
    const { O, co, u, p, tB } = x, per = u * p.rO, len0 = seq._from || seq[0][0]; let k = k0; // secondi di brano in un beat del nuovo
    const c = x.cut || this.loopCut(O, endPos, len0 * per), a = c.end - len0 * per, duck = c.sung && len0 >= 2 && !(x.clash && x.clash.c2);
    co.gate.gain.setValueAtTime(1, tB(k0) - 0.012); co.gate.gain.linearRampToValueAtTime(0, tB(k0) - 0.004);
    if (duck) this._stemsRestore = [co, x.ci];
    for (const [len, n] of seq) for (let i = 0; i < n; i++) {
      this.piece(co, O.buffer, tB(k), a, p.rO, tB(k + len), 1, true); k += len;
      // parola a cavallo del giro: la voce si ritira un attimo prima e rientra col giro dopo, la base non si muove
      if (duck && len === len0) { co.setStems(0.6, 1, tB(k - 0.5)); co.setStems(0.15, 1, tB(k - 0.25)); co.setStems(1, 1, tB(k) - 0.012); }
    }
    return k;
  },
  // Quale pezzo mettere in loop: l'ultimo sentito, o lo stesso di una o due battute prima se lì il giro non spezza una parola
  loopCut(O, endPos, dur) {
    const bl = O.a.beatLen, v = (t) => Math.min(Stems.voiceIn(O, t - bl * 0.9, t - bl * 0.1) || 0, Stems.voiceIn(O, t + bl * 0.1, t + bl * 0.9) || 0);
    let best = { end: endPos, c: Infinity, sung: false };
    for (const n of [0, 4, 8]) { const e = endPos - n * bl; if (e - dur < 0.05) break; const z = v(e), c = z + v(e - dur) * 0.7 + n * 0.03; if (c < best.c - 1e-6) best = { end: e, c, sung: z > 0.4 }; }
    return best;
  },
  // B2B: il vecchio suona sul PC del socio e il suo audio qui non c'è. Chi lo suona ne manda il riassunto: quanto è forte in ogni fascia a ogni tratto
  // (dB; w = anche senza voce) e dove canta. Chi mette il nuovo fa tutti i conti e gli rimanda la sua parte, così i due PC dicono la stessa cosa
  profile(O, p) {
    if (!p.flow || O.remote || !O.buffer || p.L < 12 || p.L > 64) return null;
    const L = p.L, u = 60 / p.iBpm, s = L >= 32 ? 4 : 2, span = this.span(O, p, 0, u, L, O.posOfBeat(p.m)), db = (e) => e.map((v) => Math.round(200 * Math.log10(v + 1e-6)) / 10), e = [], w = [], v = [];
    for (let k = 0; k < Math.floor(L / s); k++) { const at = span(k * s, k * s + s); e.push(db(this.fine(O, ...at, undefined, 3))); if (Stems.ready(O)) w.push(db(this.fine(O, ...at, false, 3))); }
    if (Stems.ready(O)) for (let k = 0; k < L; k++) { const [a, z] = span(k, k + 1); v.push(Math.round((Stems.voiceIn(O, a + 0.01, z - 0.01) || 0) * 100) / 100); }
    return { e, w, v, b: db(this.fine(O, O.posOfBeat(p.m - 16), O.posOfBeat(p.m))) };
  },
  // quanto canta il vecchio tra i beat a e b del passaggio; null = non si sa
  sungOut(O, p, span, a, b) {
    if (!p.prof) return Stems.voiceIn(O, ...span(a, b));
    const v = p.prof.v.slice(Math.max(0, Math.round(a)), Math.max(1, Math.round(b))); return p.prof.v.length ? v.reduce((x, y) => x + y, 0) / (v.length || 1) : null;
  },
  // quale pezzo del vecchio si sente tra i beat a e b del passaggio (secondi del brano). A BPM vicini è il brano che va avanti; a BPM lontani
  // sono le ultime due battute in loop, o il brano al tempo del nuovo: guardando il deck si leggerebbe un punto che non suona
  span(O, p, tS, u, L, at) {
    if (at != null && !p.far) return (a, b) => [at + a * u * p.rO, at + b * u * p.rO]; // at = da dove parte, se il deck non è ancora al suo tempo
    if (!p.far || !p.flow || O.remote || !O.buffer) return (a, b) => [O.posAt(tS + a * u), O.posAt(tS + b * u)];
    const per = u * p.rO, s = at != null ? at : O.posAt(tS); if (p.cont) return (a, b) => [s + a * per, s + b * per];
    const n = Math.min(8, L), from = Math.max(0, this.loopCut(O, s, n * per).end - n * per);
    return (a, b) => { const k = b - a >= n ? 0 : a % n; return [from + k * per, from + Math.min(n, k + b - a) * per]; };
  },
  // cantano tutti e due? Nella prima (c1) e nella seconda metà (c2) del passaggio; null se le voci non sono ancora separate
  voiceClash(O, I, p, span, L) {
    if (L < 8) return null;
    if (p.mate) return p.mate.c; // l'ha già deciso il socio, che ha sentito tutti e due
    const h = L / 2, sung = (a, b) => this.sungOut(O, p, span, a, b), vO1 = sung(0, h), vO2 = sung(h, L);
    const i0 = I.posOfBeat(p.inBeat), im = I.posOfBeat(p.inBeat + (p.loopIn ? 0 : h)), i1 = I.posOfBeat(p.inBeat + (p.loopIn ? p.loopIn.len : L));
    const vI1 = Stems.voiceIn(I, i0, p.loopIn ? i1 : im), vI2 = Stems.voiceIn(I, im, i1);
    return vO1 == null || vI1 == null ? null : { c1: vO1 > 0.25 && vI1 > 0.25, c2: vO2 > 0.25 && vI2 > 0.25 };
  },
  // il beat, attorno a metà passaggio, dove il vecchio prende fiato (o canta meno): lì le voci e le fasce si danno il cambio
  breath(O, I, p, span, L) {
    const h = L / 2; if (p.mate) return p.mate.half; if (L < 8 || O.remote && !p.prof || I.remote) return h;
    const sung = (k) => { if (p.prof) return p.prof.v[k] || 0; const [a, z] = span(k, k + 1); return Stems.voiceIn(O, a + 0.01, z - 0.01) || 0; }, r = Math.min(4, L / 4); let best = h, bc = Infinity;
    for (let k = h - r; k <= h + r; k++) { const c = Math.min(sung(k - 1), sung(k)) + sung(k) * 0.5 + Math.abs(k - h) * 0.04 + (k % 4 ? 0.05 : 0); if (c < bc - 1e-6) { bc = c; best = k; } }
    return best;
  },
  // energia di un brano nelle tre fasce di Channel.shares tra due punti (secondi). voice: false = senza la voce, 'only' = solo la voce
  bands(d, p0, p1, voice) {
    const B = d.buffer, sr = B.sampleRate, l = B.getChannelData(0), r = B.getChannelData(1), v = B._voice && voice !== undefined ? B.getChannelData(2) : null, v2 = v && B.getChannelData(3);
    const a = Math.max(0, Math.floor(p0 * sr)), z = Math.min(B.length, Math.floor(p1 * sr)), c = (f) => 1 - Math.exp(-2 * Math.PI * f / sr), k1 = c(180), k2 = c(650), k3 = c(4000), E = [0, 0, 0], N = 4096; let n = 0;
    // un blocco ogni quattro: basta per un livello medio e non si vede sulla grafica
    for (let s = a; s < z; s += N * 4) { let x1 = 0, x2 = 0, x3 = 0; for (let i = s, e = Math.min(z, s + N); i < e; i++) {
      const w = v ? (v[i] + v2[i]) / 2 : 0, y = voice === 'only' ? w : (l[i] + r[i]) / 2 - w; x1 += k1 * (y - x1); x2 += k2 * (y - x2); x3 += k3 * (y - x3);
      const b = x2 - x1, m = x3 - x2, h = y - x3; E[0] += b * b; E[1] += m * m; E[2] += h * h; n++;
    } }
    return E.map(e => Math.sqrt(e / (n || 1)));
  },
  // come bands, ma con filtri ripidi: con quelli dolci la cassa si vede anche nei medi e negli alti, e sembra che un brano occupi fasce dove
  // non ha niente. Serve a flow, che deve sapere chi sta davvero dove (bassi sotto i 200 Hz esclusi: hanno già un padrone solo)
  fine(d, p0, p1, voice, skip = 2) {
    const B = d.buffer, sr = B.sampleRate, l = B.getChannelData(0), r = B.getChannelData(1), v = B._voice && voice === false ? B.getChannelData(2) : null, v2 = v && B.getChannelData(3);
    const a = Math.max(0, Math.floor(p0 * sr)), z = Math.min(B.length, Math.floor(p1 * sr)), N = 4096, E = [0, 0, 0]; let n = 0;
    const bq = (f, hp) => { const w = 2 * Math.PI * Math.min(f, sr * 0.45) / sr, c = Math.cos(w), q = Math.sin(w) * Math.SQRT1_2, k = 1 + q, g = (hp ? 1 + c : 1 - c) / 2 / k; return [g, (hp ? -2 : 2) * g, -2 * c / k, (1 - q) / k, 0, 0]; };
    const F = [bq(200, 1), bq(200, 1), bq(650), bq(650, 1), bq(4000), bq(4000, 1)], run = (f, x) => { const y = f[0] * x + f[4]; f[4] = f[1] * x - f[2] * y + f[5]; f[5] = f[0] * x - f[3] * y; return y; };
    for (let s = a; s < z; s += N * skip) for (let i = s, e = Math.min(z, s + N); i < e; i++) {
      const y = run(F[1], run(F[0], (l[i] + r[i]) / 2 - (v ? (v[i] + v2[i]) / 2 : 0))), up = run(F[3], y), b = run(F[2], y), m = run(F[4], up), h = run(F[5], up);
      if (i - s > 256) { E[0] += b * b; E[1] += m * m; E[2] += h * h; n++; } // l'attacco dei filtri non conta
    }
    return E.map((e) => Math.sqrt(e / (n || 1)));
  },
  // la voce tra p0 e p1 si sente davvero? Se restasse sola una voce quasi muta, il vecchio sparirebbe di colpo
  sings(d, p0, p1) { const v = this.bands(d, p0, p1, 'only'), a = this.bands(d, p0, p1); return Math.hypot(v[0], v[1]) > 0.18 * Math.hypot(a[0], a[1]); },
  // Chi tiene quale fascia, e quanto si ritira l'altro (dB, da 0 in giù), dati i livelli dei due brani. lead = chi guida: 'O' il vecchio, 'I' il nuovo.
  // La presenza va a chi canta; chi non guida tiene comunque la fascia dove è più forte, così si sentono tutti e due e nessuno copre l'altro
  split(eO, eI, lead, singer, keyS) {
    const db = eO.map((o, b) => 20 * Math.log10((eI[b] + 1e-6) / (o + 1e-6))), s = lead === 'O' ? 1 : -1, other = lead === 'O' ? 'I' : 'O', own = [lead, lead, lead]; // db * s = quanto l'altro sta sopra chi guida
    if (singer) own[1] = singer;
    if (!singer || singer === lead) { const b = (singer ? [0, 2] : [0, 1, 2]).reduce((x, k) => db[k] * s > db[x] * s ? k : x); if (db[b] * s > (lead === 'O' ? -8 : -3)) own[b] = other; } // troppo debole: non vale svuotare chi guida
    const O = [0, 0, 0], I = [0, 0, 0], stona = keyS < 0.4 ? 1.35 : 1;
    // più l'altro è forte lì dove non è a casa sua, più si ritira; se è già molto sotto non serve toccarlo
    [10, 7, 8].forEach((max, b) => { const over = own[b] === 'O' ? db[b] : -db[b], g = -max * (b < 2 ? stona : 1) * clamp(1 + over / 8, 0, 1); if (own[b] === 'O') I[b] = g; else O[b] = g; });
    if (lead === 'O') own.forEach((w, b) => { if (w === 'I') I[b] = 2; }); // il nuovo si fa notare dove il posto è suo
    return { own, O, I };
  },
  // I due brani sovrapposti si dividono le frequenze: prima metà guida il vecchio, poi il nuovo. Tutto si muove in qualche beat, mai di colpo,
  // e prima del drop il nuovo è di nuovo intero. I bassi non passano di qui: hanno già un padrone solo
  share(x, style) {
    const { O, I, p, tB, L, co, ci, lin, now, half, clash } = x; if (L < 8 || !O.buffer || !I.buffer) return;
    if (p.flow && L >= 12 && (p.mate || p.prof || !O.remote && !I.remote) && style !== 'vocalswap' && style !== 'hook') return this.flow(x);
    const at = (d, a, b) => [d.posAt(tB(a)), d.posAt(tB(b))], li = p.loopIn, iPos = (a, b) => li ? [I.posOfBeat(li.from), I.posOfBeat(li.from + li.len)] : [I.posOfBeat(p.inBeat + a), I.posOfBeat(p.inBeat + b)];
    // a BPM lontani il vecchio gira sulle ultime battute sentite
    const oPos = (a, b) => p.far && !p.cont ? [O.posOfBeat(p.m - 8), O.posOfBeat(p.m)] : at(O, a, b), swap = style === 'vocalswap', sung = (d, q) => (Stems.voiceIn(d, q[0], q[1]) || 0) > 0.25;
    const parts = [[0, half], [half, L - 1]].map(([a, b], i) => {
      // uno dei due suona sul PC del socio: il suo audio qui non c'è, i due PC usano la stessa divisione fissa
      if (O.remote || I.remote) return i ? this.split([0.7, 1, 0.7], [1, 1, 1], 'I', null, p.keyS) : this.split([1, 1, 1], [0.7, 0.7, 1], 'O', null, p.keyS);
      const qo = oPos(a, b), qi = iPos(a, b), noI = swap || (i === 0 && clash && clash.c1), noO = i === 1 && clash && clash.c2;
      const vO = !noO && sung(O, qo) || (i === 1 && (swap || style === 'hook')), vI = !noI && sung(I, qi), lead = i ? 'I' : 'O';
      const eO = this.bands(O, qo[0], qo[1], swap && i ? 'only' : noO ? false : undefined), eI = this.bands(I, qi[0], qi[1], noI ? false : undefined).map(e => e * x.lift);
      return this.split(eO, eI, lead, vO && vI ? lead : vO ? 'O' : vI ? 'I' : null, p.keyS == null ? 1 : p.keyS);
    });
    const w = Math.min(2, L / 16), [a, b] = parts;
    co.shares.forEach((g, k) => { lin(g, 0, tB(0), a.O[k], tB(w * 2)); lin(g, a.O[k], tB(half - w), b.O[k], tB(half + w)); });
    ci.shares.forEach((g, k) => { g.setValueAtTime(a.I[k], now); lin(g, a.I[k], tB(half - w), b.I[k], tB(half + w)); lin(g, b.I[k], tB(L - 1.5 - w / 2), 0, tB(L - 1)); });
    x.shared = parts.map(q => q.own.join('')).join(' ');
  },
  // Le tre fasce cambiano padrone UNA ALLA VOLTA, ognuna nel punto dove conviene a questi due brani: dove il vecchio lì si svuota e il nuovo c'è.
  // Così ordine e momenti nascono dalla musica e sono diversi a ogni coppia, in mezzo si sentono tutti e due e in ogni fascia ne suona uno solo.
  // eO/eI: livelli per tratto di "s" beat. lo/hi: tra quali beat può cambiare la presenza (dipende da chi canta). seed: la coppia, fa variare l'ordine
  // quando la musica è sempre uguale e un punto vale l'altro. Ritorna i tre beat
  turns(eO, eI, s, L, lo, hi, seed = 0) {
    const n = eO.length, top = [0, 1, 2].map((b) => Math.max(1e-6, ...eO.map((e) => e[b]), ...eI.map((e) => e[b])));
    // quanto guadagna la fascia b se passa di mano dopo k tratti: prima conta il vantaggio del vecchio, poi quello del nuovo, e il silenzio non conta
    const gain = [0, 1, 2].map((b) => { const d = eO.map((e, j) => clamp(20 * Math.log10((e[b] + 1e-6) / (eI[j][b] + 1e-6)), -12, 12) * Math.min(1, 2 * Math.max(e[b], eI[j][b]) / top[b])), mean = d.reduce((x, v) => x + v, 0) / n;
      // conta soprattutto QUANDO il rapporto cambia, meno chi è più forte in tutto il passaggio: a quello pensa quanto si ritira l'altro
      d.forEach((v, j) => { d[j] = v - 0.75 * mean; }); return (k) => d.reduce((x, v, j) => x + (j < k ? v : -v), 0) / n; });
    const ks = []; for (let k = 1; k < n; k++) if (k * s >= L / 8 && k * s <= L * 0.7) ks.push(k);
    const gap = Math.max(s, L / 8), off = (k) => (k * s < lo ? lo - k * s : k * s > hi ? k * s - hi : 0); let best = null, bc = -Infinity;
    for (const a of ks) for (const m of ks) for (const h of ks) {
      const x = Math.min(a, m, h) * s, z = Math.max(a, m, h) * s; if (x > L * 0.3 || z < L * 0.5) continue; // il nuovo si fa sentire presto, il vecchio tiene qualcosa fino a metà
      if (Math.min(Math.abs(a - m), Math.abs(m - h), Math.abs(a - h)) * s < gap) continue;
      const c = gain[0](a) + 1.2 * gain[1](m) + 0.8 * gain[2](h) - off(m) * 2 - (h > a ? 0.3 : 0) + (((seed ^ (a * 73 + m * 151 + h * 283)) * 2654435761 >>> 0) / 4294967296) * 0.8; // a parità entrano prima gli alti, come nei set di riferimento
      if (c > bc) { bc = c; best = [a * s, m * s, h * s]; }
    }
    return best;
  },
  flow(x) {
    const { O, I, p, tB, L, co, ci, lin, now, half, lift, span } = x, clash = p.cont ? { c1: true, c2: false } : x.clash, li = p.loopIn, s = L >= 32 ? 4 : 2, n = Math.floor(L / s), eO = [], eI = [];
    const w = L >= 32 ? 2 : 1.5, play = (k, gO, gI) => {
      k.forEach((z, b) => {
        const o = co.shares[b], i = ci.shares[b]; o.setValueAtTime(0, now); i.setValueAtTime(gI[b], now);
        lin(i, gI[b], tB(z - w), z < L / 2 ? 2 : 0, tB(z + w)); lin(o, 0, tB(z - w), gO[b], tB(z + w));
        if (z < L / 2) lin(i, 2, tB(Math.max(half, z + w)), 0, tB(Math.max(half, z + w) + 2)); // la prima fascia sua si fa notare
      });
      x.flow = { k, O: gO, I: gI, half, c: x.clash }; x.shared = ['corpo', 'presenza', 'alti'].map((q, b) => q + ' ' + k[b]).join(' ');
    };
    if (p.mate) return play(p.mate.k, p.mate.O, p.mate.I);
    for (let j = 0; j < n; j++) {
      const a = j * s, i0 = p.inBeat + (li ? a % li.len : a), mute = clash && clash.c2 && !p.far && a >= half, P = p.prof;
      eO.push(P ? (mute && P.w.length ? P.w : P.e)[j].map((v) => 10 ** (v / 20)) : this.fine(O, ...span(a, a + s), mute ? false : undefined));
      eI.push(this.fine(I, I.posOfBeat(i0), I.posOfBeat(i0 + s), x.bed || clash && clash.c1 && a < half ? false : undefined).map((e) => e * lift));
    }
    // la presenza segue la voce: se cantano tutti e due passa dove si danno il cambio, se canta uno solo resta a lui il più possibile
    const vO = this.sungOut(O, p, span, 0, L - 2) > 0.25, vI = !p.cont && !x.bed && Stems.voiceIn(I, I.posOfBeat(p.inBeat), I.posOfBeat(p.inBeat + (li ? li.len : L))) > 0.25, duet = !p.cont && clash && (clash.c1 || clash.c2);
    const k = this.turns(eO, eI, s, L, duet ? half - s / 2 : vO && !vI ? half : 0, duet ? half + s / 2 : vI && !vO ? half : L, [...(O.track.key + '>' + I.track.key)].reduce((h, c) => (h * 31 + c.charCodeAt(0)) | 0, 7)), stona = p.keyS != null && p.keyS < 0.4 ? 1.25 : 1;
    // chi non ha la fascia si ritira quanto basta per stare sotto chi ce l'ha; se ci sta già non si tocca. Il nuovo, che deve farsi sentire
    // da subito, si ritira meno (7 dB sotto) del vecchio che se ne va (13). Del vecchio conta il tratto più forte: è quello che può finire in loop
    const lev = (e, b, from, to, top) => { const q = e.filter((_, j) => j * s >= from && j * s < to).map((x) => x[b] ** 2 + 1e-12); return 10 * Math.log10(top ? Math.max(...q) : q.reduce((x, y) => x + y, 0) / q.length); };
    // Ma nessuno si ritira davanti a chi in quella fascia non c'è: se il vecchio è già nel suo break, o il nuovo lì è ancora vuoto, resterebbe un buco
    const was = p.prof ? p.prof.b : this.fine(O, O.posOfBeat(p.m - 16), O.posOfBeat(p.m)).map((e) => 20 * Math.log10(e + 1e-6)), there = (l, b) => clamp((l - was[b] + 16) / 8, 0, 1);
    const gI = k.map((z, b) => { const o = lev(eO, b, 0, z); return -there(o, b) * clamp(7 * stona + lev(eI, b, 0, z) - o, 0, [10, 9, 12][b]); });
    const gO = k.map((z, b) => { const i = lev(eI, b, z, L); return -clamp(13 - 8 * (1 - there(i + 4, b)) + lev(eO, b, Math.min(z, L / 2 - s), L, true) - i, 0, [12, 11, 14][b]); });
    play(k, gO, gI);
  },
  // mano dello switch, ricavata dal vecchio: dove comincia a uscire (dove prende fiato, non sempre allo stesso punto), ogni quanto ripete l'eco,
  // come si accorcia il loop. Senza "flow" (cuori dati prima) valgono i tempi fissi di sempre
  touch(x) {
    const { O, p, tB, L } = x; if (!p.flow || p.far || O.remote || !O.buffer) return { out: null, dly: 0.75, sung: null };
    const v = (k) => Stems.voiceIn(O, O.posAt(tB(k)) + 0.01, O.posAt(tB(k + 1)) - 0.01) || 0, e = (k) => this.heard(O, p.m + k * x.u * p.rO / O.a.beatLen, p.m + (k + 2) * x.u * p.rO / O.a.beatLen, false, true);
    let out = 0.6, bc = Infinity; const all = []; for (let k = Math.ceil(L * 0.45); k <= L * 0.7; k++) all.push([k, e(k)]); const mx = Math.max(1e-6, ...all.map((q) => q[1]));
    for (const [k, q] of all) { const c = v(k) + 0.5 * v(k - 1) + 0.5 * q / mx + Math.abs(k / L - 0.6) * 1.5 + (k % 2 ? 0.1 : 0); if (c < bc) { bc = c; out = k / L; } }
    // colpi per beat negli alti: su un brano fitto un'eco stretta resta in griglia, su uno vuoto una larga riempie
    const w = O.a.wave && O.a.wave.high, fps = (O.a.wave && O.a.wave.fps) || 100; let hits = 0; if (w) { const a = Math.max(2, Math.round(O.posAt(tB(0)) * fps)), z = Math.min(w.length, Math.round(O.posAt(tB(L)) * fps)); let pk = 1; for (let i = a; i < z; i++) pk = Math.max(pk, w[i]); for (let i = a, last = -9; i < z; i++) if (w[i] - w[i - 2] > pk * 0.2 && i - last > 5) { hits++; last = i; } hits /= L; }
    const sung = Stems.voiceIn(O, O.posAt(tB(L / 2)), O.posAt(tB(L - 1)));
    return (x.touched = { out, dly: sung > 0.35 ? 0.75 : hits >= 3 ? 0.5 : hits < 1.2 ? 1 : 0.75, sung, hits });
  },
  // le due voci non si coprono: finché canta il vecchio, quella del nuovo sta sotto; da metà passaggio il contrario
  voiceGuard(x, clash) {
    const { tB, L, co, ci, lin, now, half } = x; if (L < 8) return;
    const h = L / 2, w = Math.min(2, L / 8);
    if (clash) {
      if (!clash.c1 && !clash.c2) return;
      // il passaggio di voce cade dove il vecchio prende fiato, e una sfuma mentre l'altra sale: nessuna parola tagliata
      // l'intro bassa del nuovo si alza fino al doppio, e con lei il filo di voce che resta: si toglie quanto si è alzato
      const low = 0.15 / (x.p.flow ? Math.max(1, x.lift0) : 1);
      if (clash.c1) { ci.setStems(low, 1); ci.fadeVoice(low, 1, tB(half - w / 2), tB(half + w)); }
      if (clash.c2) Moves.voiceOut(x, w);
      this._stemsRestore = [co, ci]; return;
    }
    // voci non ancora separate: si abbassano i medi, dove sta la voce
    ci.autoMid.gain.setValueAtTime(-5, now); lin(ci.autoMid.gain, -5, tB(h - 1), 0, tB(h)); lin(co.autoMid.gain, 0, tB(h - 1), -7, tB(h));
  },
  // Scambio voce: metà passaggio col nuovo solo strumentale sotto il vecchio, poi la voce del vecchio canta da sola sulla base
  // del nuovo e si scioglie in un'eco prima che entri la nuova voce. Ritorna false se non si può fare (voci non pronte o assenti).
  vocalSwap(x) {
    const { O, I, p, tB, L, co, ci, u, lin, exp, out, lowOut } = x;
    if (p.far || !Stems.ready(O) || !Stems.ready(I)) return false;
    const h = p.rise || Math.floor(L / 8) * 4, v = Stems.voiceIn(O, O.posAt(tB(h)), O.posAt(tB(L)));
    if (v == null || v < 0.2) return false;
    ci.setStems(0, 1); ci.setStems(1, 1, tB(L) - 0.03);
    // resta solo la voce del vecchio: la sua musica si ritira nella battuta prima, i bassi si scambiano sull'1
    for (let k = 1; k <= 8; k++) co.setStems(1, 1 - k / 8, tB(h - 2 + k / 4) - 0.02);
    // la base passa al nuovo: con la base del vecchio spenta i bassi del nuovo entrano qui
    ci.autoLow.gain.cancelScheduledValues(x.now); ci.autoLow.gain.setValueAtTime(-40, x.now); lin(ci.autoLow.gain, -40, tB(h) - 0.012, 0, tB(h) + 0.015);
    co.autoLow.gain.cancelScheduledValues(x.now); co.autoLow.gain.setValueAtTime(0, x.now); x.p.swapK = h;
    exp(co.autoHP.frequency, 10, tB(h), 140, tB(h + 1));
    co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), x.now); this.lastWord(x, h);
    co.echoFb.gain.setValueAtTime(0.64, x.now); // nota di Vega (2/1/2027): un po' più di eco in fondo. Con 0,5 la coda spariva in un secondo
    out(L - 3, L - 0.5); x.tail = 4; this._stemsRestore = [co, ci];
    return true;
  },
  // l'ultima parola del vecchio si scioglie nell'eco: l'eco si apre dove la voce finisce davvero, che spesso è prima della fine del passaggio
  // (aperta dopo non avrebbe più niente da ripetere, e la voce sparirebbe di colpo)
  lastWord(x, h) {
    const { O, p, tB, L, co, lin } = x; let z = L;
    if (p.flow) for (z = L; z > h + 4; z--) if ((Stems.voiceIn(O, O.posAt(tB(z - 1)) + 0.01, O.posAt(tB(z)) - 0.01) || 0) > 0.5) break;
    if (z <= h + 4) z = L; // non si sa: come sempre
    lin(co.echoSend.gain, 0, tB(z - 4), 0.6, tB(z - 1)); lin(co.echoSend.gain, 0.6, tB(z - 0.5), 0, tB(z - 0.1)); x.word = z;
  },
  // Incastro: chi canta e chi tiene il basso? 'new' = canta il nuovo sulla base del vecchio, 'old' = canta il vecchio sul basso del nuovo.
  // null se nessuno canta abbastanza o le voci non sono separate: non c'è niente da incastrare
  weaveSide(O, I, p) {
    if (p.far || !Stems.ready(O) || !Stems.ready(I)) return null;
    const L = p.L, h = L / 2, bl = I.a.beatLen / (p.rI || 1) * p.rO, o0 = O.posOfBeat(p.m), i0 = p.inBeat;
    const vI = p.loopIn ? Stems.voiceIn(I, I.posOfBeat(i0), I.posOfBeat(i0 + p.loopIn.len)) : Stems.voiceIn(I, I.posOfBeat(i0), I.posOfBeat(i0 + L)), vO = Stems.voiceIn(O, o0 + h * bl, o0 + (L - 2) * bl);
    // sotto la voce del nuovo il vecchio deve avere davvero dei bassi
    const lb = O.a.lowBeats; let low = 0, n = 0; if (lb) for (let k = Math.max(0, Math.round(p.m)); k < Math.min(lb.length, p.m + L); k++) { low += lb[k] >= 120 ? 1 : 0; n++; }
    if (vI >= 0.3 && n && low / n >= 0.6 && vI >= vO * 0.7) return 'new';
    return vO >= 0.3 && this.sings(O, o0 + h * bl, o0 + (L - 2) * bl) ? 'old' : null;
  },
  // da solo parte circa una volta su quattro, dove le tonalità vanno d'accordo e qualcuno canta
  weaveFits(O, I, q) {
    if (!Settings.fxEnabled('weave') || (q.no && q.no.has('weave')) || this.lastStyle === 'weave' || q.keyS < 0.6 || q.diff > 0.08 || q.L < 16) return false;
    if (!Stems.ready(O) || !Stems.ready(I)) return false;
    const v = Stems.voiceIn(I, I.posOfBeat(q.inBeat), I.posOfBeat(q.inBeat + (q.loopIn ? q.loopIn.len : q.L))); if (v < 0.3 && !(O.buffer._vb && Stems.voiceIn(O, O.posOfBeat(O.beatOf(O.pos)), O.posOfBeat(O.a.lastSoundBeat)) >= 0.3)) return false;
    return Math.random() < Math.min(0.6, 0.25 * Taste.w('weave', q.diff, q.genre));
  },
  // In ogni momento basso, voce e parte centrale hanno un solo padrone, così i due brani si completano invece di coprirsi
  weaveOut(x, side) {
    const { tB, L, co, ci, u, lin, exp, out, now } = x, h = Math.floor(L / 8) * 4, set = (pr, v) => { pr.cancelScheduledValues(now); pr.setValueAtTime(v, now); };
    co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); this._stemsRestore = [co, ci]; set(co.autoMid.gain, 0); set(ci.autoMid.gain, 0);
    if (side === 'new') {
      // 1) la voce del vecchio finisce nell'eco, e sulla sua base canta il nuovo, solo voce
      ci.setStems(1, 0); for (let k = 1; k <= 4; k++) co.setStems(1 - k / 4, 1, tB(k / 2 - 0.5));
      lin(co.echoSend.gain, 0, tB(-1), 0.35, tB(0)); lin(co.echoSend.gain, 0.35, tB(0.5), 0, tB(1.5));
      // 2) da metà il vecchio lascia al nuovo la parte centrale e gli alti: di lui restano basso e cassa
      lin(co.autoMid.gain, 0, tB(h - 2), -14, tB(h)); exp(co.autoLP.frequency, 20000, tB(h - 2), 260, tB(h)); for (let k = 1; k <= 4; k++) ci.setStems(1, k / 4, tB(h - 2 + k / 2) - 0.02);
      // 3) il basso si ritira e sul drop arriva quello del nuovo
      out(L - 4, L - 1); x.tail = 1;
    } else {
      // 1) il vecchio intero, il nuovo senza voce né bassi. 2) da metà il basso è del nuovo: del vecchio restano voce e, per poco, un velo di musica
      const z = h + Math.max(2, Math.floor((L - h) / 2));
      ci.setStems(0, 1); ci.setStems(1, 1, tB(L) - 0.03); lin(ci.autoMid.gain, 0, tB(h - 1), -9, tB(h)); lin(ci.autoMid.gain, -9, tB(z - 1), 0, tB(z));
      for (let k = 0; k <= 4; k++) co.setStems(1, 0.7 * (1 - k / 4), tB(h + (z - h) * k / 4) - 0.02);
      exp(co.autoHP.frequency, 10, tB(h), 140, tB(h + 1));
      this.lastWord(x, h); out(L - 3, L - 0.5); x.tail = 3;
    }
  },
  // Parola in loop: il vecchio suona intero, poi la sua frase più forte (presa anche da un altro punto del brano) torna a tempo
  // sopra l'intro del nuovo: intera, poi più fitta, e l'ultima si scioglie nell'eco prima del drop. La base del vecchio se ne va piano sotto.
  hookOut(x) {
    const { O, I, p, tB, L, u, co, ci, lin, exp, out, lowOut, now, lift } = x, per = u * p.rO;
    const h = p.hook || (p.far ? null : this.pickHook(O, per)); if (!h || p.far || L < 12 || !Stems.ready(O)) return false;
    const F = this.hookLen(L), fs = L - F, B = O.buffer, sr = B.sampleRate, n = Math.min(Math.ceil(h.dur * sr), B.length - Math.floor(h.t * sr)), o = Math.floor(h.t * sr);
    // la frase tiene il suo posto nella battuta: un attacco in levare resta in levare
    const fb = O.beatOf(h.t) * O.a.beatLen / per, on = Math.round(fb), ph = fb - on, odd = ((on % 2) + 2) % 2, long = h.n > 1.9;
    const seq = F === 16 ? (long ? [0, 4, 8, 10, 12] : [0, 4, 8, 10, 12, 13]) : F === 12 ? (long ? [0, 4, 6, 8] : [0, 4, 6, 8, 9]) : long ? [0, 4] : [0, 2, 4, 5];
    const buf = ctx.createBuffer(2, n, sr); let e = 0, pk = 0; const ch = [0, 1].map(c => B.getChannelData(2 + c).slice(o, o + n));
    for (const d of ch) for (let i = 0; i < n; i++) { e += d[i] * d[i]; pk = Math.max(pk, Math.abs(d[i])); }
    // si deve sentire bene sopra il nuovo e tenere su l'energia mentre la base se ne va: fino a +8 dB sulla voce di prima
    const rms = Math.sqrt(e / (2 * n)), under = this.heard(I, p.inBeat, p.inBeat + (p.loopIn ? p.loopIn.len : L)) * lift, k0 = Math.min(clamp(Math.max(1.1 * under, 0.75 * this.heard(O, p.m - 32, p.m)) / (rms || 1), 1, 2.5), 0.95 / (pk || 1));
    p.hook = h; // resta nel piano: se lo switch prende un cuore si rifà con la stessa frase
    ch.forEach((d, c) => { if (k0 !== 1) for (let i = 0; i < n; i++) d[i] *= k0; buf.copyToChannel(d, c); });
    const ev = seq.map(k => k + odd).filter(k => k < F - 2.5), end = F - 1.5;
    ev.forEach((k, i) => { const t = tB(fs + k + ph), z = Math.min(k + ph + h.n, i + 1 < ev.length ? ev[i + 1] + ph - 0.02 : end); this.piece(co, buf, t, 0, p.rO, tB(fs + z)); });
    // del vecchio resta la sola base, che si spegne: la voce adesso è quella del loop
    const c = this.voiceClash(O, I, p, this.span(O, p, tB(0), u, L), L), sung = Stems.voiceIn(I, I.posOfBeat(p.inBeat + (p.loopIn ? 0 : fs)), I.posOfBeat(p.inBeat + (p.loopIn ? p.loopIn.len : L)));
    co.setStems(1, 1); co.setStems(0, 1, tB(fs + ev[0] + Math.min(0, ph)) - 0.03);
    if (c && c.c1) ci.setStems(0.15, 1); if (sung > 0.25) ci.setStems(0.3, 1, tB(fs) - 0.03); if ((c && c.c1) || sung > 0.25) ci.setStems(1, 1, tB(sung > 0.25 ? L - 1.5 : fs) - 0.03);
    this._stemsRestore = [co, ci];
    const bed = F * 0.75, a = O.a, left = Math.floor((a.lastSoundBeat - O.beatOf(O.posAt(tB(fs)))) * a.beatLen / per);
    if (left >= bed) lin(co.gate.gain, 1, tB(fs), 0, tB(fs + bed));
    else { // il brano finisce qui: l'ultima battuta della base gira ancora un po', sempre più piano, invece di lasciare un buco
      const k1 = Math.max(0, Math.floor(left / 4) * 4), end = O.posAt(tB(fs + k1)); lin(co.gate.gain, 1, tB(fs + k1) - 0.004, 0, tB(fs + k1) + 0.002);
      if (end > 4 * per) for (let k = k1; k < bed; k += 4) this.piece(co, B, tB(fs + k), end - 4 * per, p.rO, tB(fs + k + 4), 1 - (k + 2) / (bed + 2));
    }
    lowOut(fs + F / 2);
    exp(co.autoHP.frequency, 10, tB(fs), 170, tB(fs + F / 2)); co.autoHP.frequency.exponentialRampToValueAtTime(320, tB(L - 2));
    // eco: un velo fin dalla prima ripetizione, poi l'ultima ci cade dentro
    const last = fs + ev[ev.length - 1]; co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.55, now);
    lin(co.echoSend.gain, 0, tB(fs - 1), 0.4, tB(fs)); lin(co.echoSend.gain, 0.4, tB(last - 0.5), 0.8, tB(last)); lin(co.echoSend.gain, 0.8, tB(L - 1.4), 0, tB(L - 1));
    out(L - 3, L - 1); x.tail = 3; x.hook = { t: h.t, n: h.n, ev, fs };
    return true;
  },
  // uscita del vecchio, tempo già agganciato: prima si sentono bene tutti e due, poi l'effetto, che finisce sul drop del nuovo
  exitWith(x, style) {
    const { O, p, tB, tD, L, u, co, ci, lin, exp, g, out, lowOut, swapK, now } = x, h = L / 2;
    const F = L >= 32 ? 16 : L >= 16 ? 8 : 4, fs = L - F; // F = beat di effetto, fs = quando comincia
    const send = (pr, k0, k1, v, off) => { lin(pr, 0, tB(k0), v, tB(k1)); lin(pr, v, tB(off), 0, tB(off + 0.5)); }, hand = this.touch(x);
    const delay = () => { co.echoDelay.delayTime.setValueAtTime(clamp(u * hand.dly, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.58, now); };
    const cut = () => lin(g, 1, tD - 0.02, 0, tD - 0.006);
    const last = (k) => O.posAt(tB(k)); // punto del vecchio che si sente a tB(k)
    const o0 = x.hand && x.hand.out != null ? clamp(x.hand.out, 0.3, 0.8) : hand.out; // dove comincia a uscire il vecchio nei mix a mano
    if (x.cut) { this.loops(x, x.cut.k0, [[8, 2]]); if (['bassswap', 'xfilter', 'eqblend'].includes(style)) { delay(); co.echoFb.gain.setValueAtTime(0.5, now); send(co.echoSend.gain, L - 5, L - 2.5, 0.5, L - 1.2); x.tail = 3; } }
    if (Vinyl.is(style)) return Vinyl.exit(x, style);
    switch (style) {
      case 'bassswap': out(L * (o0 || 0.6), L); exp(co.autoHP.frequency, 10, tB(L * 0.6), 300, tD); break;
      case 'xfilter':
        exp(ci.autoLP.frequency, 700, tB(0), 20000, tB(h)); exp(co.autoHP.frequency, 10, tB(h), swapK >= L ? 500 : 1500, tD); out(L * 0.75, L); break;
      case 'eqblend': {
        // il nuovo entra con gli alti, a metà si scambiano i medi, poi i bassi, infine escono gli alti del vecchio
        const w = Math.min(4, L / 8);
        ci.autoMid.gain.cancelScheduledValues(now); co.autoMid.gain.cancelScheduledValues(now); co.autoMid.gain.setValueAtTime(0, now); ci.autoMid.gain.setValueAtTime(-14, now);
        lin(ci.autoMid.gain, -14, tB(L * 0.4 - w), 0, tB(L * 0.4)); lin(co.autoMid.gain, 0, tB(L * 0.4), -16, tB(L * 0.4 + w * 2));
        lin(co.autoHi.gain, 0, tB(L * 0.65), -24, tB(L * 0.95)); out(L * 0.75, L); break;
      }
      case 'breakdown': out(L * (hand.out ? o0 - 0.15 : o0 || 0.4), L); exp(co.autoHP.frequency, 10, tB(L * 0.4), 260, tD); send(co.revSend.gain, L * 0.4, L * 0.8, 0.35, L - 1); x.tail = 3; break;
      case 'looproll': {
        // l'ultima battuta appena sentita va in loop: 4, poi 2, poi 1 beat, col passa-alto che sale mentre il nuovo cresce
        // chi canta gira a frasi intere, una base sola si può stringere di più
        const seq = F < 8 ? [[2, 1], [1, 2]] : hand.sung > 0.35 ? (F === 16 ? [[8, 1], [4, 2]] : [[4, 1], [4, 1]]) : hand.sung != null && hand.sung < 0.15 ? (F === 16 ? [[4, 1], [2, 2], [1, 8]] : [[2, 2], [1, 4]]) : F === 16 ? [[4, 2], [2, 2], [1, 4]] : [[4, 1], [2, 1], [1, 2]];
        // gli ultimi giri si sciolgono in un'eco a tempo invece di spegnersi di colpo
        this.loops(x, fs, seq, last(fs)); const w = Math.min(4, F / 2);
        delay(); co.echoFb.gain.setValueAtTime(0.5, now); send(co.echoSend.gain, L - w - 1, L - 2, 0.6, L - 1); x.tail = 3;
        lowOut(fs + F / 2); exp(co.autoHP.frequency, 10, tB(fs), 1100, tD); out(L - F / 2, L); break;
      }
      case 'roll': {
        const R = Math.min(8, L / 2), seq = R >= 8 ? [[1, 4], [0.5, 4], [0.25, 8]] : [[1, 1], [0.5, 2], [0.25, 4]], k0 = L - R;
        this.loops(x, k0, seq, last(k0)); delay(); co.echoFb.gain.setValueAtTime(0.45, now); send(co.echoSend.gain, L - R / 2, L - 1, 0.4, L - 0.5); x.tail = 3; lowOut(k0 + R / 4); exp(co.autoHP.frequency, 10, tB(k0), 1400, tD); lin(g, 1, tB(k0), 0.35, tB(L - 0.5)); g.linearRampToValueAtTime(0, tD - 0.006); break;
      }
      case 'echo':
        delay(); send(co.echoSend.gain, h, L * 0.75, 0.75, L - 1); exp(co.autoHP.frequency, 10, tB(h), 450, tB(L * 0.85)); lowOut(L * 0.75); out(L * (hand.out || 0.6), L - 1); x.tail = 3; break;
      case 'reverb':
        send(co.revSend.gain, L * 0.3, L * 0.75, 1, L - 1); exp(co.autoHP.frequency, 10, tB(L * 0.4), 420, tB(L * 0.85)); lowOut(L * 0.7); out(L * (hand.out ? hand.out - 0.12 : 0.45), L - 1); x.tail = 3; break;
      case 'filter':
        co.autoHP.Q.setValueAtTime(3, now); exp(co.autoHP.frequency, 20, tB(L * 0.25), 220, tB(h)); co.autoHP.frequency.exponentialRampToValueAtTime(3200, tD);
        exp(ci.autoLP.frequency, 900, tB(0), 20000, tB(h)); out(L - Math.min(4, L / 4), L); break;
      case 'brake': case 'tapestop': {
        const E = style === 'brake' ? 2 : 4, steps = 24, t0 = tB(L - E), r0 = p.rO; let t = t0; lowOut(L - E - 4 > 0 ? L - E : h);
        for (let k = 1; k <= steps; k++) { const q = k / steps; O.setRate(Math.max(0.02, r0 * (style === 'brake' ? 1 - q : Math.pow(1 - q, 1.6))), t); t += E * u / steps; }
        exp(co.autoHP.frequency, 10, tB(h), 160, tB(L - E)); exp(co.autoLP.frequency, 20000, t0, style === 'brake' ? 700 : 350, tD); send(co.revSend.gain, L - E, L - 0.6, 0.4, L - 0.5); x.tail = 3; cut(); break;
      }
      case 'backspin': {
        // colpo secco all'indietro e riavvolgimento, calcolato in scratch.js come quello di Effect Lab. Il nuovo gli lascia posto e torna intero sul drop
        const E = L >= 16 ? 3 : 2, t0 = tB(L - E), at = O.posAt(t0), eg = ci.entry.gain; lowOut(L - E); exp(co.autoHP.frequency, 10, tB(h), 60, t0);
        lin(co.gate.gain, 1, t0 - 0.004, 0, t0 + 0.002); lin(eg, 1, t0 - 0.02, 0.45, t0 + 0.02); lin(eg, 0.45, tD - 0.03, 1, tD - 0.012);
        for (const q of co.shares) { q.cancelScheduledValues(t0 - 0.05); q.setTargetAtTime(0, t0 - 0.05, 0.015); }
        Lab.spin(this, co, O.buffer, at, t0, tD - 0.01);
        if (p.share) { delay(); send(co.echoSend.gain, L - 2, L - 1, 0.3, L - 0.6); x.tail = 3; } cut(); break;
      }
      case 'scratch': {
        // 8 beat: prima la mano sul disco alternata al brano, poi sempre più fitta, col nuovo sotto. La mano prende il brano dov'è arrivato (vinyl.js)
        const S = Math.min(8, L / 2), k0 = L - S, beats = S >= 8 ? [0, 1, 0, 1, 0, 1, 1, 1] : [0, 1, 1, 1]; lowOut(L - 0.05);
        beats.forEach((scr, i) => {
          if (!scr) return; const a = tB(k0 + i), n = i >= S - 2 ? (u > 0.52 ? 4 : 3) : 2;
          lin(co.gate.gain, 1, a - 0.004, 0, a + 0.002); lin(co.gate.gain, 0, a + u - 0.004, beats[i + 1] === 0 ? 1 : 0, a + u + 0.002);
          Vinyl.strokes(co, O.buffer, last(k0 + i), a, u / n, n);
        });
        cut(); break;
      }
      case 'slam': {
        // il vecchio perde i bassi nelle ultime 1-2 battute, si svuota piano e il nuovo entra pieno sul drop
        const kill = L >= 32 ? 8 : 4; lowOut(L - kill); exp(co.autoHP.frequency, 10, tB(L - kill), 350, tD); send(co.revSend.gain, L - kill, L - 1, 0.45, L - 0.5); lin(g, 1, tB(L - kill), 0.35, tB(L - 0.5)); g.linearRampToValueAtTime(0, tD - 0.006); x.tail = 3; break;
      }
      case 'silence': {
        // si chiudono tutti e due, un beat di vuoto con la sola coda del riverbero, poi il drop
        lowOut(L - 4); exp(co.autoHP.frequency, 10, tB(h), 250, tB(L - 2)); send(co.revSend.gain, L - 6, L - 2, 0.7, L - 1.2); out(L - 5, L - 1); x.tail = 3;
        const gi = ci.autoGain.gain, z = swapK > L - 8 ? swapK : L, tZ = tB(z); gi.cancelScheduledValues(tB(z - 1) - 0.04); gi.setValueAtTime(x.lift, tB(z - 1) - 0.03); gi.linearRampToValueAtTime(0, tB(z - 1)); gi.setValueAtTime(0, tZ - 0.025); gi.linearRampToValueAtTime(1, tZ - 0.01); break; // il vuoto finisce prima del primo basso
      }
      default: out(h, L);
    }
  },
  // tempi lontani, ma il vecchio canta: va avanti lui, al tempo del nuovo e con la sua tonalità. Prima intero, poi la base si ritira e
  // resta la voce, che si scioglie nell'eco prima del drop. La voce del nuovo intanto sta sotto
  carryExit(x, style) {
    const { O, p, tB, tS, L, u, co, ci, lin, exp, out, lowOut, now } = x, per = u * p.rO, B = O.buffer, sr = B.sampleRate, from = O.posAt(tS);
    lin(co.gate.gain, 1, tS - 0.004, 0, tS + 0.002);
    const a = Math.floor(from * sr), n = Math.min(Math.ceil((L * per + 0.1) * sr), B.length - a), four = B.numberOfChannels > 3;
    let done = false; const plain = () => { if (!done && !x.dead && !this.tooLate(x)) { done = true; this.piece(co, B, tS, from, p.rO, tB(L)); } };
    const wait = (tS - ctx.currentTime - 0.12) * 1000;
    if (Stems.ok && four && n > 0 && wait > 60) {
      const semis = -12 * Math.log2(p.rO), timer = setTimeout(plain, wait), cut = (c) => B.getChannelData(c).slice(a, a + n);
      // voce e base si intonano da sole e poi si risommano: così la base si può abbassare senza lasciare tracce di voce
      const V = [cut(2), cut(3)], M = [0, 1].map(c => { const d = cut(c); for (let i = 0; i < n; i++) d[i] -= V[c][i]; return d; });
      Promise.all([...M, ...V].map(d => Stems.tune(d, semis))).then(r => {
        if (done || x.dead || !this.trans || this.trans.O !== O) return; done = true; clearTimeout(timer);
        const b = ctx.createBuffer(4, n, sr); for (const c of [0, 1]) { const m = r[c].voice, v = r[c + 2].voice; for (let i = 0; i < n; i++) m[i] += v[i]; b.copyToChannel(m, c); b.copyToChannel(v, c + 2); }
        this.piece(co, b, tS, from - a / sr, p.rO, tB(L));
      }).catch(() => { clearTimeout(timer); plain(); });
    } else plain();
    const h = L / 2, z = L - 4; for (let k = 0; k <= 8; k++) co.setStems(1, 1 - 0.5 * k / 8, tB(h + (z - h) * k / 8));
    ci.setStems(0.15, 1); ci.setStems(0.5, 1, tB(L - 8)); ci.setStems(1, 1, tB(L - 4)); this._stemsRestore = [co, ci];
    lowOut(L * 0.75); exp(co.autoHP.frequency, 10, tB(h), 160, tB(z));
    const wet = style === 'reverb' ? co.revSend.gain : co.echoSend.gain; co.echoDelay.delayTime.setValueAtTime(clamp(u * 1.5, 0.05, 3.9), now);
    lin(wet, 0, tB(L - 7), 0.55, tB(L - 3)); lin(wet, 0.55, tB(L - 1.5), 0, tB(L - 1)); out(z, L - 1); x.tail = 3;
  },
  // tempi lontani (oltre il 10%): le ultime due battute del vecchio girano in loop già al tempo del nuovo e poi
  // escono con l'effetto scelto. L'intonazione viene corretta nel worker, così il vecchio non diventa più acuto o più grave.
  farExit(x, style) {
    if (x.p.cont) return this.carryExit(x, style);
    const { O, p, tB, tS, tD, L, u, co, lin, exp, out, lowOut, now } = x, per = u * p.rO, n8 = Math.min(8, L), bw = O.a.beatLen / 2, vin = Vinyl.is(style), sg = vin ? L - Vinyl.span(style, L, u).k : p.sg && p.sg.hand ? Sign.FROM(p) : L; // sg = da dove il loop lascia il posto al gesto della Soul
    const cut = this.loopCut(O, O.posAt(tS), n8 * per), end = cut.end, from = Math.max(0, end - n8 * per), sr = O.buffer.sampleRate;
    const seq = style === 'looproll' || style === 'roll' ? (L >= 16 ? [[8, Math.max(1, Math.floor(L / 8) - 1)], [4, 1], [2, 1], [1, 2]] : [[4, 1], [2, 1], [1, 2]]) : L >= 16 ? [[8, L / 8]] : [[4, L / 4]];
    lin(co.gate.gain, 1, tS - 0.012, 0, tS - 0.004);
    const play = (buf, off) => { let k = 0; for (const [len, n] of seq) for (let i = 0; i < n; i++) { if (k < sg) this.piece(co, buf, tB(k), off + (n8 - seq[0][0]) * per, p.rO, tB(Math.min(sg, k + len)), 1, true); k += len; } if (sg < L && !vin) Sign.far(x, buf, off, per); }; if (vin) Vinyl.exit(x, style);
    let done = false; const plain = () => { if (!done && !x.dead && !this.tooLate(x)) { done = true; play(O.buffer, from); } };
    const wait = (tS - ctx.currentTime - 0.12) * 1000;
    if (Stems.ok && wait > 60) {
      const a = Math.floor(Math.max(0, from - 0.05) * sr), n = Math.ceil((n8 * per + 0.1) * sr), z = Math.round((end - bw - a / sr) * sr), semis = -12 * Math.log2(p.rO), timer = setTimeout(plain, wait);
      // se il giro cade a metà parola, la voce sfuma nell'ultimo mezzo beat del pezzo
      Promise.all([0, 1].map(c => { const d = O.buffer.getChannelData(c).slice(a, a + n), v = cut.sung && O.buffer.numberOfChannels > 3 ? O.buffer.getChannelData(2 + c) : null; if (v) for (let i = Math.max(0, z); i < d.length; i++) d[i] -= v[a + i] * 0.9 * Math.min(1, (i - z) / (bw * 0.8 * sr)); return Stems.tune(d, semis); })).then(r => {
        if (done || x.dead || !this.trans || this.trans.O !== O) return; done = true; clearTimeout(timer);
        const b = ctx.createBuffer(2, r[0].voice.length, sr); r.forEach((q, c) => b.copyToChannel(q.voice, c)); play(b, from - a / sr);
      }).catch(() => { clearTimeout(timer); plain(); });
    } else plain();
    // prima metà: il vecchio resta pieno (il nuovo è ancora senza bassi), poi si svuota
    lowOut(L / 2); exp(co.autoHP.frequency, 10, tB(L / 2), sg < L ? 250 : 1100, tD); // un gesto si deve riconoscere: meno assottigliato
    if (vin) return;
    const wet = style === 'echo' || style === 'scratch' || style === 'looproll' || style === 'roll' ? co.echoSend.gain : co.revSend.gain; co.echoDelay.delayTime.setValueAtTime(clamp(u * 0.75, 0.05, 3.9), now);
    const top = style === 'looproll' || style === 'roll' ? 0.3 : 0.7, off = sg < L ? sg : top < 0.5 ? L - 2 : L - 1; // giri corti: l'eco si somma in fretta
    lin(wet, 0, tB(L * 0.4), top, tB(Math.min(L * 0.8, off - 1))); lin(wet, top, tB(off), 0, tB(off + 0.5));
    if (style === 'silence') { out(L * 0.6, L - 1); const gi = x.ci.autoGain.gain; gi.cancelScheduledValues(tB(L - 1) - 0.04); gi.setValueAtTime(x.lift, tB(L - 1) - 0.03); gi.linearRampToValueAtTime(0, tB(L - 1)); gi.setValueAtTime(0, tD - 0.012); gi.linearRampToValueAtTime(1, tD - 0.002); }
    else if (sg < L) { lin(x.g, 1, tB(L / 2), 0.8, tB(sg)); lin(x.g, 0.8, tD - 0.03, 0, tD - 0.01); }
    else out(L * 0.6, L - 0.25);
    x.tail = 3;
  },
  // "Switch ora": parte subito. Con uno switch scelto usa quello, senza (fxId vuoto) lo decide l'Automix. Funziona anche con l'Automix spento
  async fxSwitch(fxId) {
    resumeAudio();
    if (this.trans) return;
    const airs = [decks.A, decks.B].filter(d => Guard.onAir(d));
    let O = this.on ? this.lead : airs.length === 1 ? airs[0] : (decks.A.playing && decks.B.playing ? focusDeck : decks.A.playing ? decks.A : decks.B.playing ? decks.B : null);
    if (!O || !O.playing) { toast('Fai partire un brano, poi carica l\'altro deck'); return; }
    if (O.remote) { toast('In onda c\'è il socio: questo switch lo fa lui'); return; }
    const I = this.on ? this.to : O.other;
    if (I.remote) { this.plan = Jam.plan(O, I, 'now', fxId); this.status(); return; }
    if (!I.buffer || !I.a || Same.copy(I.track, O.track)) {
      this.dropDoubles(O.track); const nx = this.queue.shift() || this.pickFresh(O.track) || this.pickNext(O.track, new Set([O.track.id]));
      if (!nx) { toast('Carica un brano sull\'altro deck'); return; }
      this.renderQueue(); I._auto = nx; await I.load(nx, { force: true });
    }
    if (I.playing) I.stop();
    I.rateNow = 1; I.setRate(1);
    // crossfader o fader chiusi sul deck che entra: dopo lo switch non si sentirebbe niente
    if (!this.on) { setXfader(0.5); if ((mixerState[I.id].fader ?? 0.85) < 0.5) mixerSet(I.id, 'fader', 0.85); }
    if (!this.on) { this.oneShot = true; this.on = true; this.lead = O; clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50); }
    this.plan = this.makePlan(O, I, 'now', fxId);
    if (this.oneShot) SetMemory.note(O.id, 'fx:' + this.plan.style);
    this.status();
  },
  finish() {
    const tr = this.trans, { O, I } = tr; this.trans = null; this._x = null; this.tries = 0; this._endAt = performance.now(); this.lastOut = O.track; Votes.ask(tr.sw);
    if (tr.picked && tr.picked === this.pick) { this.pick = null; AutomixUI.fxMarks(); } // lo switch scelto è stato fatto: dal prossimo di nuovo in automatico
    // il brano uscito torna subito al suo BPM originale (con echo e reverb dopo la coda)
    this.lead = I;
    this.restoreStems();
    // la coda (echo/riverbero) finisce dopo qualche secondo: nel frattempo sul deck può essere già caricato il
    // prossimo brano o essere partita un'altra transizione, che non va fermata
    // (playedAt cambia solo se il brano riparte davvero; O.src cambia anche da solo, quando arrivano le voci separate)
    const outTrack = O.track, outAt = O.playedAt;
    const restore = () => {
      // il DJ l'ha già fatto ripartire a mano: non si ferma, si riapre soltanto
      if (!this.on && O.track === outTrack && O.playing && O.playedAt !== outAt) { O.ch.resetAuto(true); return; }
      if (this.lead !== O && O.track === outTrack && !(this.trans && this.trans.I === O)) { O.stop(); O.ch.resetAuto(); O.rateNow = 1; O.setRate(1); updateDeckUI(O); }
    };
    if (tr.tail) { this._tail = { O, at: outAt }; O.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); setTimeout(restore, tr.tail * 1000); } else restore();
    for (const p of [I.ch.autoGain.gain, I.ch.autoLow.gain, I.ch.autoHP.frequency, I.ch.autoLP.frequency]) p.cancelScheduledValues(ctx.currentTime);
    I.ch.resetAuto();
    SetPath.passed(I.track); this.lead = I; this.played.add(I.track.id); this.firstMix = false; this.cross = null; if (!I.remote) setFocusDeck(I); Jam.passed(O, I);
    if (this.oneShot) { this.oneShot = false; this.on = false; clearInterval(this.timer); this.timer = null; this.plan = null; this.ui(false); amIdle('Switch completato'); return; }
    this.prepareNext();
  },
  status(msg) { if (!this.on) return; this.showEntry(); AutomixUI.status(this, msg); }
};

function amIdle(t) { AutomixUI.idle(t); }
const ENTRY_NAMES = { auto: 'Auto', intro: 'Intro', drop: 'Drop', cue: 'Cue 1' };
const nextEntry = (e) => { const k = Object.keys(ENTRY_NAMES); return k[(k.indexOf(e || 'auto') + 1) % k.length]; };
function setNextEntry(ent) {
  const O = Automix.lead; if (!O || !Automix.to.track) return;
  const t = Automix.to.track;
  if (ent === 'cue') { if (!(t.hot && t.hot[0] != null)) { toast('Imposta prima l\'hot cue 1 su questo brano'); return; } t.entry = ent; }
  else { Automix.entry = ent; delete t.entry; }
  Automix.replan(); Automix.status();
}
// ======================= UI deck =======================
function deckHtmlBind(d) {
  const el = d.el;
  el.querySelector('.play').onclick = () => d.toggle();
  el.querySelector('.cue').onclick = () => d.cueBtn();
  el.querySelector('.sync').onclick = () => d.syncBtn();
  el.querySelectorAll('.bj').forEach(b => b.onclick = () => d.beatJump(+b.dataset.j));
  el.querySelectorAll('.hot button').forEach((b, i) => b.onclick = (e) => { d.hotCue(i, e.shiftKey); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); });
  el.querySelector('.x2').onclick = () => setMult(d, 2);
  el.querySelector('.echo').onclick = () => { if (!ctx) audio(); const on = !d.ch.manualEcho; if (on) { SetMemory.note(d.id, 'echo'); Learn.gest(d, 'echo'); } d.ch.setEcho(on, d.a ? d.a.beatLen / d.rate : 0.5); el.querySelector('.echo').classList.toggle('on', on); };
  // i comandi dell'altro deck funzionano subito senza rubare la priorità a quello in onda; per spostarla: clic sul deck, non sui tasti
  el.addEventListener('pointerdown', (e) => { if (e.target.closest('button,input,select,canvas')) focusSoft(d); else setFocusDeck(d); });
  el.querySelectorAll('.stem').forEach(b => b.onclick = async () => {
    audio(); resumeAudio();
    if (!d.buffer) return;
    if (!Stems.ready(d)) { toast('Separo la voce, qualche secondo…'); const ok = await Stems.prepare(d); if (!ok) { toast(d.a ? 'Separazione voce non riuscita su questo brano' : 'Il brano è ancora in analisi, riprova tra poco'); return; } }
    const k = b.dataset.stem; const off = !b.classList.contains('off');
    b.classList.toggle('off', off); if (off) Learn.gest(d, 'stem');
    const v = el.querySelector('.stem[data-stem="v"]').classList.contains('off') ? 0 : 1, i = el.querySelector('.stem[data-stem="i"]').classList.contains('off') ? 0 : 1;
    d.ch.setStems(v, i);
    toast(v && i ? 'Stems: tutto acceso' : !v && i ? 'Solo strumentale (voce spenta)' : v && !i ? 'Solo voce (acapella)' : 'Voce e base spente');
  });
  el.querySelector('.d2').onclick = () => setMult(d, 0.5);
  const sl = el.querySelector('.pitchSl');
  sl.oninput = () => { if (!ctx) audio(); d.syncOn = d._mixed = false; const r = 1 + (+sl.value) * d.range; d.rateNow = r; d.setRate(r); updateDeckUI(d); };
  // doppio clic: pitch esattamente a 0 (dopo che il primo clic ha spostato il cursore)
  sl.ondblclick = () => { sl.value = 0; sl.oninput(); setTimeout(() => { sl.value = 0; sl.oninput(); }, 0); };
  el.querySelector('.reset').onclick = () => { sl.value = 0; sl.oninput(); };
  el.querySelector('.range').onchange = (e) => { d.range = +e.target.value; updateDeckUI(d); };
  el.querySelectorAll('.nudge').forEach(b => {
    const dir = +b.dataset.n;
    const on = () => { if (!d.playing) return; d._nudgeBase = d.rate; d.setRate(d._nudgeBase * (1 + dir * 0.04)); };
    const off = () => { if (d._nudgeBase) { d.setRate(d._nudgeBase); d._nudgeBase = null; } };
    b.onpointerdown = on; b.onpointerup = b.onpointerleave = b.onpointercancel = off;
  });
  const ov = el.querySelector('.overview');
  ov.onclick = (e) => { if (!d.buffer) return;
    if (Guard.on && Guard.mixing(d)) { toast('Transizione in corso: aspetta che finisca'); return; }
    const r = ov.getBoundingClientRect(); d.seek((e.clientX - r.left) / r.width * d.buffer.duration); };
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault(); el.classList.remove('drag');
    const id = e.dataTransfer.getData('text/x-track');
    if (id) { Jam.place(d, byId(id), { at: [e.clientX, e.clientY] }); return; }
    if (e.dataTransfer.files.length) { const added = await addFiles(e.dataTransfer.files); if (added[0]) Jam.place(d, added[0]); }
  });
}
function setMult(d, f) {
  if (!d.track || !d.track.a) return;
  const t = d.track; const cur = t.bpmMult || 1; t.bpmMult = clamp(cur * f, 0.5, 2);
  saveTrackMeta(t); refreshGrid(t); renderRow(t); Info.render(lib.sel);
}
function updateDeckUI(d) {
  const el = d.el, t = d.track;
  { const ti = el.querySelector('.title'), ar = el.querySelector('.artist'), tt = t ? t.title : Phone.on ? 'Scegli un brano' : '—', at = t ? (t.artist || t.name) : Phone.on ? 'Tocca il disco' : 'Trascina un brano qui';
    if (ti.textContent !== tt) { ti.textContent = tt; if (t) { ti.classList.remove('swap'); ar.classList.remove('swap'); void ti.offsetWidth; ti.classList.add('swap'); ar.classList.add('swap'); } }
    if (ar.textContent !== at) ar.textContent = at; }
  const on = d.playing && !Hold.on;
  Automix.label();
  el.classList.toggle('playing', on);
  if (d.a && d.a.bpm) { const bt = (60 / d.effBpm()).toFixed(2) + 's'; if (el._bt !== bt) { el._bt = bt; el.style.setProperty('--beat', bt); } }
  el.querySelector('.play').classList.toggle('on', on);
  { const pb = el.querySelector('.play'), st = on ? 'pause' : 'play'; if (pb.dataset.st !== st) { pb.dataset.st = st; pb.innerHTML = st === 'pause' ? '<svg viewBox="0 0 24 24"><rect x="7" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'; } }
  el.querySelector('.sync').classList.toggle('on', d.syncOn);
  const sl = el.querySelector('.pitchSl'); if (!sl.matches(':active')) sl.value = clamp((d.rate - 1) / d.range, -1, 1);
  el.querySelectorAll('.hot button').forEach((b, i) => { const s = d.hot[i] != null; b.classList.toggle('set', s); b.style.background = s ? HOT_COLORS[i] : ''; });
  if (d.a) {
    const semis = Keylock.semis(d), sh = Math.abs(semis) >= 0.5 ? Math.round(semis) : 0;
    const k = d.a.key, q = el.querySelector('.key'), v = k.camelot + sh;
    // il valore cambia solo quando cambia davvero: quello nuovo entra dal basso
    if (q._v !== v) { q._v = v; q.innerHTML = keyChip(camShift(k.camelotNum, sh), k.camelotLetter); el.querySelector('.kt').textContent = sh ? 'orig. ' + k.camelot : 'Key'; }
  } else { el.querySelector('.kt').textContent = 'Key'; const q = el.querySelector('.key'); q._v = ''; q.textContent = '--'; }
}
function updateDeckLive(d) {
  const el = d.el;
  const p = d.pos, dur = d.buffer ? d.buffer.duration : 0;
  const Q = el._q || (el._q = { time: el.querySelector('.v.time'), el: el.querySelector('.elapsed'), bpm: el.querySelector('.bpm'), pv: el.querySelector('.pitchv'), sl: el.querySelector('.pitchSl'), ov: el.querySelector('.overview') });
  const setT = (n, v) => { if (n._v !== v) { n._v = v; n.textContent = v; } };
  Keylock.ui(d);
  setT(Q.time, '-' + fmtDur(Math.max(0, dur - p)));
  // fine brano vicina e niente pronto a entrare: il tempo diventa ambra (30 s) e poi corallo (10 s), senza lampeggi
  { const rem = dur - p, am = Automix.on && Automix.lead === d && (Automix.plan || Automix.trans), aud = d.ch.xf.gain.value * d.ch.fader.gain.value > 0.05;
    const w = d.playing && dur && aud && !am && !(d.other.playing) ? (rem < 10 ? 2 : rem < 30 ? 1 : 0) : 0;
    if (Q.time._w !== w) { Q.time._w = w; Q.time.classList.toggle('warn', w === 1); Q.time.classList.toggle('warn2', w === 2); } }
  setT(Q.el, fmtTime(p));
  setT(Q.bpm, d.a ? d.effBpm().toFixed(1) : '--.-');
  setT(Q.pv, ((d.rate - 1) * 100 >= 0 ? '+' : '') + ((d.rate - 1) * 100).toFixed(2) + '%');
  const sl = Q.sl; if (!sl.matches(':active')) { const v = clamp((d.rate - 1) / d.range, -1, 1); if (+sl.value !== v) sl.value = v; }
  // overview: ridisegna solo quando cambia
  const cv = Q.ov, W = cv.width, H = cv.height;
  const ok = `${Math.round(p / Math.max(dur, 1) * W)}|${d.loop ? d.loop.start + ':' + d.loop.end : ''}|${d.cue}|${d.hot.join()}|${W}|${d.overviewImg ? d.overviewImg._id || (d.overviewImg._id = Math.random()) : 0}|${Pairs.key(d)}`;
  if (cv._k === ok) return; cv._k = ok;
  const g = cv._g || (cv._g = cv.getContext('2d'));
  g.clearRect(0, 0, W, H);
  if (d.overviewImg && d.overviewImg.width) g.drawImage(d.overviewImg, 0, 0);
  if (dur) {
    const x = p / dur * W;
    g.fillStyle = 'rgba(7,8,11,.55)'; g.fillRect(0, 0, x, H);
    if (d.loop) { g.fillStyle = 'rgba(255,204,77,.25)'; g.fillRect(d.loop.start / dur * W, 0, Math.max(2, (d.loop.end - d.loop.start) / dur * W), H); }
    g.fillStyle = '#ffcc4d'; g.fillRect(d.cue / dur * W - 1, 0, 2, 8 * devicePixelRatio);
    d.hot.forEach((h, i) => { if (h != null) { g.fillStyle = HOT_COLORS[i]; g.fillRect(h / dur * W - 1, H - 8 * devicePixelRatio, 3, 8 * devicePixelRatio); } });
    Pairs.over(d, g, W, H, dur);
    g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, H);
  }
}


// ---------- Set memory: impara dai mix fatti a mano quali switch usi, così l'Automix suona come te ----------
const SetMemory = {
  on: localStorage.getItem('mmLearn') !== '0',
  data: { n: 0, near: {}, mid: {}, far: {}, beats: [], log: [] }, cur: null, t: 0,
  async load() { try { const d = await DB.get('meta', '__setmem'); if (d) this.data = Object.assign(this.data, d); } catch (e) { } this.render(); },
  save() { DB.put('meta', '__setmem', this.data); this.render(); },
  reset() { this.data = { n: 0, near: {}, mid: {}, far: {}, beats: [], log: [] }; this._hand = null; this.save(); Learn.reset(); toast('Dimenticato come mixi. I voti agli switch restano', 3500); },
  // lunghezza tipica dei tuoi mix, in beat (16, 32 o 64), da usare negli switch dell'Automix. I mix sotto gli 8 beat
  // sono tagli o prove dei pulsanti effetto e non contano. Servono almeno 3 mix.
  // mine: i miei, anche con lo stile spento o con quello di un altro acceso (style.js)
  len(mine, g) {
    const c = !mine && Styles.src(9), h = c && c.soul && c.soul.h; if (c === Styles.OFF) return 0; if (c && ((h && h.len[Learn.GI.indexOf(Automix.family(g))]) || c.len || Styles.trial)) return (h && h.len[Learn.GI.indexOf(Automix.family(g))]) || c.len; // quello che la Soul ricevuta non sa lo mette chi suona
    if (!mine && !this.on) return 0;
    const b = (this.data.beats || []).filter(x => x >= 8).sort((x, y) => x - y); if (b.length < 3) return 0;
    const m = b[b.length >> 1]; return m >= 48 ? 64 : m >= 20 ? 32 : 16;
  },
  // la "mano" di Vega, ricavata dai suoi mix registrati nei dettagli: in che punto del passaggio (0-1) il nuovo si sente a metà
  // volume, quando i bassi cambiano di mano e quando il vecchio comincia a uscire. Mediana sugli ultimi mix lunghi; null se pochi.
  hand(mine) {
    const s = mine ? null : Styles.src(9); if (s === Styles.OFF) return null;
    if (s) { const c = s.hand, o = Styles.trial || !this.on ? null : this.hand(true); return c && o ? { inn: c.inn ?? o.inn, out: c.out ?? o.out, bass: c.bass ?? o.bass, n: c.n } : c || o; }
    if (!mine && !this.on) return null;
    const L = (this.data.log || []).filter(m => m.beats >= 12 && m.ev && m.ev.length >= 3); if (L.length < 3) return null;
    if (this._hand && this._handN === this.data.n) return this._hand;
    const cx = (v) => v <= 0.5 ? 1 : Math.cos((v - 0.5) * Math.PI), xg = (e, out) => { const f = out ? e.out : e.in; return f[4] * f[4] * cx(out ? e.x : 1 - e.x); };
    const med = (a) => { a = a.filter(x => x != null).sort((x, y) => x - y); return a.length >= 3 ? a[a.length >> 1] : null; };
    const at = (m, fn) => { const e = m.ev.find(fn); return e ? clamp(e.b / m.beats, 0, 1) : null; };
    const inn = L.map(m => { const top = Math.max(...m.ev.map(e => xg(e, false))); return at(m, e => xg(e, false) >= top * 0.5); });
    const outg = L.map(m => { const top = Math.max(...m.ev.map(e => xg(e, true))); const i = m.ev.findIndex(e => xg(e, true) >= top * 0.95); return at(m, (e) => m.ev.indexOf(e) > i && xg(e, true) < top * 0.8); });
    const bass = L.map(m => at(m, e => e.out[0] < -0.5));
    this._handN = this.data.n; return (this._hand = { inn: med(inn), out: med(outg), bass: med(bass), n: L.length });
  },
  // fotografia dei comandi dei due deck: se ne salva una ogni volta che cambia qualcosa durante un tuo mix
  snap(c) {
    const r = (x) => Math.round(x * 100) / 100, side = (d) => { const m = mixerState[d.id] || {}; return [r(m.low || 0), r(m.mid || 0), r(m.hi || 0), r(m.filter || 0), r(m.fader == null ? 1 : m.fader), d.loop ? d.loop.beats : 0, d.ch.manualEcho ? 1 : 0]; };
    const x = +($('#xfader') || { value: 0.5 }).value;
    return { x: r(c.out.id === 'A' ? x : 1 - x), out: side(c.out), in: side(c.out.other) };
  },
  bucket(diff) { return diff <= 0.08 ? 'near' : diff <= 0.2 ? 'mid' : 'far'; },
  audible(d) {
    if (!d.playing) return false;
    const f = d.el && $(`.ch[data-ch="${d.id}"] .fader`), xf = +($('#xfader') || { value: 0.5 }).value;
    if (f && +f.value < 0.06) return false;
    return d.id === 'A' ? xf < 0.94 : xf > 0.06;
  },
  // chiamata dai comandi: knob, loop, echo, switch con effetto
  note(id, what, v) {
    const c = this.cur; if (!c || Sign.me) return;
    if (what === 'low' && v < -0.5) c.tags.add((id === c.out.id ? 'lowOut' : 'lowIn'));
    else if (what === 'filter' && Math.abs(v) > 0.35) c.tags.add(id === c.out.id ? 'filtOut' : 'filtIn');
    else if (what === 'echo' && id === c.out.id) c.tags.add('echo');
    else if (what === 'loop' && id === c.out.id) c.tags.add('loop');
    else if (what.startsWith('fx:')) c.fx = what.slice(3);
  },
  tick() {
    if (!this.on || !ctx) { this.cur = null; return; }
    const now = performance.now(); if (now - this.t < 250) return; this.t = now;
    if (Automix.on && !Automix.oneShot) { this.cur = null; return; }
    const A = decks.A, B = decks.B, a = this.audible(A), b = this.audible(B);
    if (!this.cur) {
      if (a && b && A.a && B.a) {
        const remA = A.buffer.duration - A.pos, remB = B.buffer.duration - B.pos;
        const out = A.pos > B.pos ? (remA < remB || A.pos > 30 ? A : B) : (remB < remA || B.pos > 30 ? B : A);
        this.cur = { t0: now, out, tags: new Set(), ev: [], fx: null, diff: Math.abs(bestTempoRatio(out.other.a.bpm, out.a.bpm).r - 1), gone: 0 };
      }
      return;
    }
    if (this.cur.ev.length < 80) { const q = this.snap(this.cur), k = JSON.stringify(q); if (k !== this.cur.k) { this.cur.k = k; q.b = Math.round((now - this.cur.t0) / 1000 / (this.cur.out.a.beatLen / this.cur.out.rate) * 2) / 2; this.cur.ev.push(q); } }
    const c = this.cur, outOn = this.audible(c.out), inOn = this.audible(c.out.other);
    if (outOn && inOn) { c.gone = 0; if (now - c.t0 > 150000) this.cur = null; return; } // più di 2'30" insieme: non è una transizione
    if (!c.gone) { c.gone = now; return; }
    if (now - c.gone < 1500) return;
    this.cur = null;
    if (!inOn) return; // è uscito il nuovo: transizione annullata
    const sec = (c.gone - c.t0) / 1000, beats = sec / (c.out.a.beatLen / c.out.rate);
    let style = c.fx || (c.tags.has('echo') ? 'echo' : c.tags.has('loop') ? 'looproll' : c.tags.has('filtOut') ? (beats < 10 ? 'filter' : 'xfilter') : c.tags.has('lowOut') || c.tags.has('lowIn') ? 'bassswap' : beats < 3 ? 'brake' : 'breakdown');
    if (!fxById(style)) return;
    const bk = this.bucket(c.diff), d = this.data;
    d[bk][style] = (d[bk][style] || 0) + 1; d.n++;
    if (beats >= 2) { d.beats.push(Math.round(beats)); if (d.beats.length > 30) d.beats.shift(); }
    (d.log = d.log || []).push({ beats: Math.round(beats), diff: Math.round(c.diff * 1000) / 1000, style, bpm: [Math.round(c.out.a.bpm), Math.round(c.out.other.a.bpm)], ev: c.ev }); if (d.log.length > 40) d.log.shift();
    this.save();
    toast(`Ho imparato: ${STYLE_NAMES[style]}`);
  },
  // stile preferito per questa distanza di BPM (pesato sulle volte che l'hai usato)
  pick(diff, avoid) {
    if (!this.on || Styles.cur) return null;
    const m = this.data[this.bucket(diff)] || {}; let tot = 0; let ent = Object.entries(m).filter(([k]) => fxById(k) && !fxById(k).my && !Styles.of(k)); if (ent.length > 1) ent = ent.filter(([k]) => k !== avoid);
    for (const [, n] of ent) tot += n;
    if (tot < 2) return null;
    let r = Math.random() * tot; for (const [k, n] of ent) { r -= n; if (r <= 0) return k; }
    return null;
  },
  sum() { const m = Math.max(this.data.n, Learn.n), v = Taste.n; return [m && m + ' mix', v && (v === 1 ? '1 voto' : v + ' voti')].filter(Boolean).join(' · '); },
  render() {
    Styles.paint(); const el = $('#amLearnInfo'); if (!el) return;
    const all = {}; for (const bk of ['near', 'mid', 'far']) for (const [k, n] of Object.entries(this.data[bk] || {})) all[k] = (all[k] || 0) + n;
    const top = Object.entries(all).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => STYLE_NAMES[k]).join(', ');
    const liked = Taste.top(); el.textContent = !this.on ? 'Spenta' : this.sum() ? [this.sum(), liked.length ? liked.join(', ') : top].filter(Boolean).join(' · ') : 'Suona: imparo da te';
    el.title = this.data.n || Learn.n ? 'Clic per dimenticare lo stile imparato' : '';
  }
};

// ---------- Ritorno al BPM originale ----------
// Se il tempo di un deck l'ha spostato l'app (SYNC, o l'Automix sul brano che esce), quando quel brano resta solo in onda
// scivola piano al suo BPM. Vale anche con un taglio secco e con l'Automix acceso dopo. Il pitch mosso a mano invece non si tocca.
// d._mixed = "tempo preso da un altro brano, da rendere"
const TempoHome = {
  t: 0,
  tick() {
    if (!ctx || Hold.on) return;
    const now = performance.now(), dt = (now - this.t) / 1000; if (dt < 0.2) return; this.t = now;
    for (const d of [decks.A, decks.B]) {
      if (!d.playing || !d.a || Automix.trans || d._b2b || d._back || d._brk || d.scr || d._roll) { d._home = null; continue; }
      const alone = !SetMemory.audible(d.other), on = SetMemory.audible(d);
      if (on && !alone) { if (d.syncOn) d._mixed = true; d._home = null; continue; } // mix in corso
      if (!d._mixed || !on || d._jogLoop || d._nudgeBase) { d._home = null; continue; }
      if (!d._home) { d._home = { t: now, v: d._soft ? Math.max(0.002, Math.abs(1 - d.rate) / 10) : Math.max(0.008, Math.abs(1 - d.rate) / 8) }; continue; } // dopo uno switch a metà strada: dieci secondi, non si sente
      if (now - d._home.t < 1500) continue; // il vecchio è uscito davvero
      const e = 1 - d.rate;
      if (Math.abs(e) < 0.0005) { d.setRate(1); d.syncOn = false; d._mixed = d._soft = false; d._home = null; updateDeckUI(d); continue; }
      const v = d._home.v * Math.min(dt, 0.5); d.setRate(d.rate + clamp(e, -v, v)); // meno dell'1% al secondo, o 8 secondi in tutto se i BPM erano lontani
    }
  }
};

// ---------- Tasti Voce / Base del deck ----------
function setStemUI(d, v, i) {
  const el = d.el; el.querySelector('.stem[data-stem="v"]').classList.toggle('off', !v); el.querySelector('.stem[data-stem="i"]').classList.toggle('off', !i);
}

// pannello "mix in corso" al centro delle waveform
const MixHud = {
  el: null,
  tick() {
    const el = this.el || (this.el = { box: $('#mixHud'), dir: $('#mixHud .mh-dir'), name: $('#mixHud .mh-name'), ph: $('#mixHud .mh-phase'), bar: $('#mixHud .mh-bar b') });
    if (!el.box) return;
    const tr = Automix.trans || Jam.trans;
    if (!tr || !ctx) { if (!el.box.hidden) el.box.hidden = true; return; }
    if (el.box.hidden) { el.box.hidden = false; el.dir.textContent = `${tr.O.id} → ${tr.I.id}`; el.box.style.setProperty('--from', deckVar(tr.O.id)); el.box.style.setProperty('--to', deckVar(tr.I.id)); el.name.textContent = STYLE_NAMES[tr.style] || ''; if (tr.ib) el.name.textContent += ' · intro'; }
    const now = ctx.currentTime, span = Math.max(0.1, tr.tEnd - tr.tPrep), k = clamp((now - tr.tPrep) / span, 0, 1);
    const toEnd = Math.max(0, Math.ceil((tr.tEnd - now) / tr.bd));
    const txt = now < tr.tStart ? `parte tra ${Math.max(0, Math.ceil((tr.tStart - now) / tr.bd))}` : toEnd > 0 ? `${toEnd} beat` : 'drop';
    if (el.ph._v !== txt) { el.ph._v = txt; el.ph.textContent = txt; }
    el.bar.style.transform = `scaleX(${k.toFixed(3)})`;
  }
};
// ======================= Impostazioni e personalizzazione =======================
// Inserito dentro app.js (segnaposto /*__SETTINGS__*/): vede $, $$, FX, RANDOM_POOLS, WAVE_PAL, decks, Coach, SetMemory, DB, toast.
// Una sfumatura dentro un pezzo nascosto non colora più nulla: ogni copia di un disegno porta la sua (vedi le tessere in Impostazioni).
const LOGO_DEFS = (() => {
  const G = (id, a, b, c) => `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="55" y1="5" x2="95" y2="45"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></linearGradient>`;
  const MM = (y0 = 8, y1 = 42, w = 7) => `<path d="M8 ${y1}V${y0}L24 ${(y0 + y1) / 2 - 1}L40 ${y0}V${y1}M110 ${y1}V${y0}L126 ${(y0 + y1) / 2 - 1}L142 ${y0}V${y1}" fill="none" stroke="#fff" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  const svg = (body, defs = '') => `<svg class="mark" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 150 50"><defs>${defs}</defs>${body}</svg>`;
  const ast = (cx, cy, r, sw, g) => { let s = ''; for (let k = 0; k < 3; k++) { const a = k * Math.PI / 3 + Math.PI / 2, dx = Math.cos(a) * r, dy = Math.sin(a) * r; s += `<line x1="${(cx - dx).toFixed(1)}" y1="${(cy - dy).toFixed(1)}" x2="${(cx + dx).toFixed(1)}" y2="${(cy + dy).toFixed(1)}"/>`; } return `<g stroke="url(#${g})" stroke-width="${sw}" stroke-linecap="round">${s}</g>`; };
  // pistola stilizzata spezzata a metà (la crepa è una linea del colore dello sfondo)
  // pistola spezzata: silhouette essenziale, taglio netto in diagonale, canna che si stacca
  const gunShape = `<path d="M0 3Q0 1 2 1H32Q34 1 34 3V8H0z"/><path d="M5 7.5h29v3.1H5z"/><path d="M23 10.4h11l2.4 11.4q.4 2.2-1.8 2.2h-5.2q-1.6 0-1.9-1.6z"/><path d="M14.5 10.4q0 5.4 5.4 5.4h3.4" fill="none" stroke="url(#gGun)" stroke-width="1.7" stroke-linecap="round"/>`;
  const gun = () => `<clipPath id="gcL"><path d="M-6-6H17.4L13.4 30H-6z"/></clipPath><clipPath id="gcR"><path d="M19.2-6H50V30H15.2z"/></clipPath>
    <g transform="translate(55 10) scale(1.2)" fill="url(#gGun)">
      <g clip-path="url(#gcR)">${gunShape}</g>
      <g clip-path="url(#gcL)" transform="translate(-2.2 -1.2) rotate(-7 16 5)">${gunShape}</g>
      <path d="M17.6-3.4l.9-2.2M20.6-2.2l1.9-1.4M14.4 13.6l-1 1.8" stroke="#ffd66b" stroke-width="1.2" stroke-linecap="round"/>
    </g>`;
  return [
    { id: 'classic', name: 'Asterisco', street: false, svg: svg(MM(8, 42) + ast(75, 25, 15, 8, 'gC'), G('gC', '#3fa2ff', '#a78bfa', '#ff7a3d')) },
    { id: 'mono', name: 'Minimal', street: false, svg: svg(MM(10, 40, 6) + ast(75, 25, 11, 6, 'gW'), G('gW', '#fff', '#fff', '#fff')) },
    { id: 'devil', name: 'Diavoletto', street: true, svg: svg(MM(8, 42) +
      `<path d="M66.5 18.5L61.5 6.5 71 15.6A12 12 0 0 1 79 15.6L88.5 6.5 83.5 18.5A12 12 0 1 1 66.5 18.5z" fill="url(#gD)"/>
       <path d="M67.6 24.6l6 2.6-6 1.4zM82.4 24.6l-6 2.6 6 1.4z" fill="#14040a"/>
       <path d="M69.6 32.2q5.4 4.2 10.8 0" fill="none" stroke="#14040a" stroke-width="1.9" stroke-linecap="round"/>`,
      G('gD', '#ff7a59', '#ff2d55', '#b3002d')) },
    { id: 'guns', name: 'Armi spezzate', street: true, svg: svg(MM(8, 42) + gun(), G('gGun', '#ffffff', '#dfe2ea', '#a9b0bf')) },
    { id: 'fedora', name: 'Il Boss', street: true, svg: svg(MM(16, 46) +
      `<path d="M42 21q33-11 66 0q-33 8-66 0z" fill="#16181f" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
       <path d="M55 19q2-17 20-15 18-2 20 15q-20 4-40 0z" fill="#16181f" stroke="#fff" stroke-width="2.4" stroke-linejoin="round"/>
       <path d="M55.6 15.5q19.4 4 38.8 0l.4 3.6q-20 4-39.6 0z" fill="url(#gF)"/>
       <path d="M75 4.5q-3 5 0 9" stroke="#fff" stroke-width="1.6" fill="none" opacity=".55"/>` + ast(75, 36, 7, 4.5, 'gF'),
      G('gF', '#3fa2ff', '#a78bfa', '#ff7a3d')) },
    { id: 'crown', name: 'Corona', street: true, svg: svg(MM(14, 46) +
      `<path d="M58 22l-3-16 10 8 10-12 10 12 10-8-3 16z" fill="url(#gK)" stroke="#2b1b00" stroke-width="1.2" stroke-linejoin="round"/>
       <circle cx="55" cy="6" r="2.4" fill="#ffe7a0"/><circle cx="75" cy="2.4" r="2.4" fill="#ffe7a0"/><circle cx="95" cy="6" r="2.4" fill="#ffe7a0"/>` + ast(75, 35, 8, 5, 'gK'),
      G('gK', '#fff1b8', '#ffc93c', '#d48806')) },
  ];
})();
const WORDMARKS = [
  { id: 'classic', name: 'Classica', text: 'MixMafia' },
  { id: 'street', name: 'Street', text: 'MixMafia' },
  { id: 'stencil', name: 'Stencil', text: 'MixMafia' },
  { id: 'gothic', name: 'Gotica', text: 'MixMafia' },
  { id: 'graffiti', name: 'Graffiti', text: 'MixMafia' },
  { id: 'neon', name: 'Neon', text: 'MixMafia' },
  { id: 'safe', name: 'MixMaf*a', text: 'MixMaf*a' },
];
const DECK_PALETTES = [
  { id: 'classic', name: 'Blu · Arancio', a: '#4f9dff', b: '#ff8a4c' },
  { id: 'ice', name: 'Ghiaccio · Rosa', a: '#38d6ff', b: '#ff4fa3' },
  { id: 'toxic', name: 'Lime · Viola', a: '#9cf04a', b: '#a970ff' },
  { id: 'mafia', name: 'Oro · Rosso', a: '#ffc93c', b: '#ff3b4e' },
  { id: 'mono', name: 'Bianco · Grigio', a: '#f2f3f5', b: '#8a90a0' },
];
const BG_THEMES = [
  { id: 'night', name: 'Notte' }, { id: 'graphite', name: 'Grafite' }, { id: 'aurora', name: 'Aurora' },
  { id: 'club', name: 'Club' }, { id: 'black', name: 'Nero' }, { id: 'image', name: 'Immagine' },
];

const Settings = {
  K: 'mmSettings',
  def: { logo: 'classic', word: 'classic', pal: 'classic', a: '', b: '', bg: 'night', deckBg: 'glass', wave: 'deck', layout: 'standard', density: 'comfort', motion: 'full', qual: 'full', rec: 'wav', replay: '10', fxOff: [], guard: true, cutEcho: true, assist: false },
  s: null, bgUrl: null,
  load() {
    try { this.s = Object.assign({}, this.def, JSON.parse(localStorage.getItem(this.K) || '{}')); } catch (e) { this.s = Object.assign({}, this.def); }
    this.apply();
    if (this.s.bg === 'image') DB.get('meta', '__bgimg').then(b => { if (b) { this.bgUrl = URL.createObjectURL(b); this.apply(); } });
  },
  save() { localStorage.setItem(this.K, JSON.stringify(this.s)); this.apply(); },
  set(k, v) { this.s[k] = v; this.save(); this.render(); },
  colors() { const p = DECK_PALETTES.find(x => x.id === this.s.pal) || DECK_PALETTES[0]; return { a: this.s.a || p.a, b: this.s.b || p.b }; },
  apply() {
    const s = this.s, root = document.documentElement, body = document.body, c = this.colors();
    root.style.setProperty('--a', c.a); root.style.setProperty('--b', c.b);
    // waveform: tre tonalità dal colore del deck (scuro, pieno, chiaro), oppure bande di frequenza o bianco
    const mix = (hex, to, k) => { const n = parseInt(hex.slice(1), 16), t = parseInt(to.slice(1), 16); const ch = (sh) => Math.round(((n >> sh) & 255) * (1 - k) + ((t >> sh) & 255) * k); return '#' + [16, 8, 0].map(sh => ch(sh).toString(16).padStart(2, '0')).join(''); };
    for (const [id, col] of [['A', c.a], ['B', c.b], ['C', '#34d08a'], ['D', '#ffd43b']]) {
      WAVE_PAL[id] = s.wave === 'mono' ? ['#5c6170', '#c9ccd4', '#ffffff'] : s.wave === 'rgb' ? ['#ff3b5c', '#3ddc97', '#5ab0ff'] : [mix(col, '#000000', 0.5), col, mix(col, '#ffffff', 0.62)];
    }
    for (const cls of [...body.classList]) if (/^(bg|deckbg|layout|density|motion|qual)-/.test(cls)) body.classList.remove(cls);
    body.classList.add('bg-' + s.bg, 'deckbg-' + s.deckBg, 'layout-' + s.layout, 'density-' + s.density, 'qual-' + s.qual, 'motion-' + s.motion);
    body.style.setProperty('--bgimg', s.bg === 'image' && this.bgUrl ? `url("${this.bgUrl}")` : 'none');
    // loghi
    const lg = LOGO_DEFS.find(x => x.id === s.logo) || LOGO_DEFS[0], wm = WORDMARKS.find(x => x.id === s.word) || WORDMARKS[0];
    const logoEl = $('header .logo'); if (logoEl && logoEl._id !== lg.id) { logoEl._id = lg.id; logoEl.innerHTML = lg.svg; logoEl.classList.toggle('street', lg.street); }
    const bn = $('.brandname'); if (bn) { bn.textContent = wm.text; bn.className = 'brandname wm-' + wm.id; }
    // banco effetti: quelli spenti spariscono dalla scheda Effetti e dagli switch casuali
    const off = new Set(s.fxOff);
    $$('#fxGrid [data-fx]').forEach(b => b.hidden = off.has(b.dataset.fx)); if (Automix.pick && off.has(Automix.pick.id)) Automix.setPick(null);
    $$('#amSwitch option').forEach(o => { if (FX.some(f => f.id === o.value)) o.hidden = off.has(o.value); });
    if (decks && decks.A) for (const d of [decks.A, decks.B]) { d.renderOverview && d.renderOverview(); const cv = $('#wave' + d.id); if (cv) cv._k = null; }
  },
  fxEnabled(id) { return !this.s || !this.s.fxOff.includes(id); },
  open(sec) { this.prof = null; $('#settings').hidden = false; this.sec = sec || this.sec || 'look'; this.render(); },
  close() { $('#settings').hidden = true; Backup.gone(); },
  IMG: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M4 17l5-5 4 4 2.5-2.5L20 18"/><circle cx="15.5" cy="9.5" r="1.2"/></svg>',
  // passando a un'altra voce il contenuto entra in un attimo; ridisegnare la stessa voce non muove niente
  go(sec) { this.sec = sec; this.prof = null; this.render(); $('#settings .st-main').scrollTop = 0; if (!Motion.still && !document.body.classList.contains('motion-reduced')) $('#settings .st-body').animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: Motion.OUT }); },
  seg(key, opts) { return `<div class="seg am-seg st-seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(this.s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`; },
  row(label, ctl, hint) { return `<div class="st-row"><div class="st-l"><b>${label}</b>${hint ? `<span>${hint}</span>` : ''}</div><div class="st-c">${ctl}</div></div>`; },
  // ----- profilo DJ: si prova qui (prof = bozza) e vale solo dopo "Salva" -----
  prof: null,
  profHtml() {
    const cur = Profile.get(); this.prof = this.prof || { name: cur.name, photo: cur.photo };
    const d = this.prof;
    return `<form class="pf" id="pfForm">
      <div class="pf-top"><button type="button" class="pf-big" data-pf="file" title="Carica una foto" aria-label="Carica una foto">${Profile.avatar(d, 'xl')}</button>
        <div class="pf-f"><label for="pfName">Nome da DJ</label><input id="pfName" maxlength="40" autocomplete="off" spellcheck="false" placeholder="Come ti chiami in consolle" value="${escapeHtml(d.name)}"><small>Nome e foto li vedono gli altri DJ nella jam.</small></div></div>
      <div class="pf-grid" role="group" aria-label="Avatar pronti">${MMAvatars.list.map((a, i) => `<button type="button" class="pf-av" data-pfav="${i}" title="${a.name}" aria-label="${a.name}"><img alt="" src="${a.src}"></button>`).join('')}
        <button type="button" class="pf-av pf-up" data-pf="file" title="Carica una foto" aria-label="Carica una foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"/></svg></button></div>
      <div class="pf-act"><span class="pf-msg" id="pfMsg" role="status"></span><button type="button" class="ghost" data-pf="undo">Annulla</button><button class="primary" id="pfSave">Salva</button></div></form>`;
  },
  // aggiorna solo quello che cambia, così la foto grande può sfumare da una all'altra
  profPaint() {
    const f = $('#pfForm'); if (!f || !this.prof) return;
    const cur = Profile.get(), d = this.prof, dirty = d.name.trim() !== cur.name || d.photo !== cur.photo;
    const big = f.querySelector('.pf-big'), next = Profile.avatar(d, 'xl');
    if (big._k !== next) { const first = big._k === undefined; big._k = next; big.innerHTML = next; if (!first) { big.classList.remove('swap'); void big.offsetWidth; big.classList.add('swap'); } }
    f.querySelectorAll('[data-pfav]').forEach(b => { const on = MMAvatars.list[+b.dataset.pfav].src === d.photo; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); });
    f.classList.toggle('dirty', dirty); $('#pfSave').disabled = !dirty; f.querySelector('[data-pf="undo"]').disabled = !dirty;
    if (dirty) this.profMsg('');
  },
  profMsg(t, cls) { const m = $('#pfMsg'); if (m) { m.textContent = t; m.className = 'pf-msg ' + (cls || ''); } },
  async profSave() {
    if (!this.prof || $('#pfSave').disabled) return;
    const p = { name: this.prof.name.trim().slice(0, 40), photo: this.prof.photo }, wait = Profile.save(p);
    this.prof = p; this.profPaint(); this.profMsg('Salvo…');
    const r = await wait; this.profPaint();
    if (this.prof !== p) return;   // nel frattempo hai ricominciato a modificare
    if (r === 'account') this.profMsg('Salvato, anche sul tuo account', 'ok');
    else if (r === 'wait') this.profMsg('Salvato qui. Arriva sull\'account quando torna la rete.', 'warn');
    else this.profMsg('Salvato su questo computer', 'ok');
  },
  render() {
    const box = $('#settings .st-body'); if (!box || $('#settings').hidden) return;
    $$('#settings .st-nav button').forEach(b => b.classList.toggle('on', b.dataset.sec === this.sec));
    if (this.sec === 'backup') return Backup.mount(box);
    Backup.gone(); if (this.sec === 'help') return Guide.mount(box); const s = this.s, c = this.colors(); let h = '';
    if (this.sec === 'look') {
      h += `<h3>Aspetto</h3>`;
      h += this.row('Colori dei deck', `<div class="st-pals">${DECK_PALETTES.map(p => `<button class="st-pal ${s.pal === p.id && !s.a && !s.b ? 'on' : ''}" data-pal="${p.id}" title="${p.name}"><i style="background:${p.a}"></i><i style="background:${p.b}"></i></button>`).join('')}
        <label class="st-color" title="Colore deck A"><input type="color" data-col="a" value="${c.a}"><span>A</span></label><label class="st-color" title="Colore deck B"><input type="color" data-col="b" value="${c.b}"><span>B</span></label></div>`);
      const bg = BG_THEMES.find(t => t.id === s.bg) || BG_THEMES[0];
      h += this.row('Sfondo', `<div class="st-seg st-bgs" data-k="bg" role="group" aria-label="Sfondo">${BG_THEMES.map(t => `<button data-v="${t.id}" class="bgt-${t.id}${s.bg === t.id ? ' on' : ''}" title="${t.name}" aria-label="${t.name}" aria-pressed="${s.bg === t.id}">${t.id === 'image' ? this.IMG : ''}</button>`).join('')}</div>` + (s.bg === 'image' ? `<button class="st-img" id="stBgPick">Scegli immagine</button>` : ''), bg.name);
      h += this.row('Deck', this.seg('deckBg', [['glass', 'Vetro'], ['tint', 'Colorato'], ['solid', 'Pieno'], ['clear', 'Trasparente']]));
      h += this.row('Onde', this.seg('wave', [['deck', 'Colore deck'], ['rgb', 'Frequenze'], ['mono', 'Bianche']]), s.wave === 'rgb' ? 'Rosso bassi, verde medi, blu alti' : '');
      if (!Phone.on) h += this.row('Layout', this.seg('layout', [['standard', 'Standard'], ['compact', 'Compatto'], ['nowaves', 'Senza onde in alto']]));
      h += this.row('Righe della libreria', this.seg('density', [['comfort', 'Comoda'], ['compact', 'Fitta']]));
      h += this.row('Qualità dei brani', this.seg('qual', [['off', 'Nascosta'], ['fmt', 'Formato'], ['full', 'Formato e kbps']]), 'A fine riga in libreria. In giallo quelli da riscaricare');
      h += this.row('Animazioni', this.seg('motion', [['full', 'Complete'], ['reduced', 'Ridotte']]), 'Ridotte sui PC lenti');
    } else if (this.sec === 'logo') {
      h += `<h3>Logo</h3><div class="st-sub">Simbolo a sinistra</div><div class="st-logos">${LOGO_DEFS.map(l => `<button class="st-logo ${s.logo === l.id ? 'on' : ''}" data-logo="${l.id}">${l.svg.replace(/(id="|url\(#)(g\w+)/g, '$1$2-st')}<span>${l.name}</span></button>`).join('')}</div>`;
      h += `<div class="st-sub">Scritta al centro</div><div class="st-words">${WORDMARKS.map(w => `<button class="st-word ${s.word === w.id ? 'on' : ''}" data-word="${w.id}"><span class="brandname-demo wm-${w.id}">${w.text}</span><small>${w.name}</small></button>`).join('')}</div>`;
    } else if (this.sec === 'fx') {
      h += `<h3>Switch</h3>`;
      h += this.row('La tua Soul', `<label class="toggle"><input type="checkbox" id="stLearn" ${SetMemory.on ? 'checked' : ''}><span class="sw"></span><span style="white-space:nowrap">${SetMemory.sum() || 'Ancora niente'}</span></label><button id="stForget" title="Cancella da questo computer quello che ha imparato da come mixi">Dimentica</button>`, 'Impara da sola mentre suoni: brani che scegli, momento, mani, effetti. Tutto resta qui; a un amico mandi solo le regole, mai i titoli. Da spenta non impara e l\'Automix usa lo stile di MixMafia' + (Taste.top().length ? '. Ti piacciono: ' + Taste.top().join(', ') : ''));
      h += `<div class="st-sub">Quali usare</div><div class="st-hint">Quelli spenti spariscono dalla scheda Switch e l'Automix non li sceglie.</div>
        <div class="st-actions"><button data-fxall="1">Tutti</button><button data-fxall="blend">Solo fusi</button><button data-fxall="fx">Solo a effetto</button></div>` +
        [['blend', 'Fusi'], ['fx', 'A effetto']].map(([k, t]) => `<div class="st-sub">${t}</div><div class="st-fx">${FX.filter(f => f.kind === k).map(f => `<label class="st-fxi toggle" title="${f.desc}">${AutomixUI.fxGlyph(f.id)}<b>${f.name}</b><input type="checkbox" data-fxon="${f.id}" ${s.fxOff.includes(f.id) ? '' : 'checked'}><span class="sw"></span></label>`).join('')}</div>`).join('');
    } else if (this.sec === 'live') {
      h += `<h3>Set</h3>`;
      h += this.row('Ausilio al set', `<label class="toggle"><input type="checkbox" id="stAssist" ${s.assist ? 'checked' : ''}><span class="sw"></span></label>`, 'Mixi tu, lui copre gli errori: tiene i brani a tempo, non fa scontrare i bassi, spegne gli effetti dimenticati. Con Automix e back to back sta fermo');
      h += this.row('Protezione del set', `<label class="toggle"><input type="checkbox" id="stGuard" ${s.guard !== false ? 'checked' : ''}><span class="sw"></span></label>`, 'Sul deck in onda CUE e caricamento aspettano la pausa. In Automix il crossfader fa partire il prossimo switch');
      h += this.row('Eco sui tagli secchi', `<label class="toggle"><input type="checkbox" id="stCutEcho" ${s.cutEcho !== false ? 'checked' : ''}><span class="sw"></span></label>`, 'Se passi di colpo da un deck all\'altro, una coda a tempo copre il vuoto');
      h += this.row('Consigli', `<label class="toggle"><input type="checkbox" id="stCoach" ${Coach.on ? 'checked' : ''}><span class="sw"></span></label>`, 'Illumina il comando che ci starebbe adesso');
      const rg = $('#bpmRange'); h += this.row('Intervallo BPM', `<div class="seg am-seg st-seg" data-k="bpm">${[...rg.options].sort((x, y) => x.value - y.value).map(o => `<button data-v="${o.value}" class="${o.value === rg.value ? 'on' : ''}">${o.textContent}</button>`).join('')}</div>`, 'Per la drum & bass 88–176. Se lo cambi, i brani si rianalizzano');
      h += this.row('Registrazione', this.seg('rec', [['wav', 'WAV'], ['small', 'Compatto']]), 'WAV circa 600 MB all\'ora, Compatto circa 115. Si salva mentre suoni: se l\'app si chiude, alla riapertura il mix c\'è');
      if (!Phone.on) h += this.row('Ultimi minuti', this.seg('replay', [['0', 'Spenti'], ['10', '10 minuti'], ['20', '20 minuti']]), 'Restano in memoria anche con Rec spento, da salvare con il tasto accanto a Rec');
    } else if (this.sec === 'account') {
      const st = window.MixMafiaLicense ? MixMafiaLicense.state : { tier: PLAN.tier };
      const L = window.MixMafiaLicense;
      h += `<h3>Account</h3>${this.profHtml()}<div class="st-rows">`;
      if (L && !L.linked) h += this.row('Accesso', `<button data-pf="link">Collega account</button>`, 'Così il profilo ti segue su ogni computer');
      if (Friends.me) h += this.row('Nome utente', `<button class="fr-hand" data-frcopy title="Copia">${escapeHtml(Friends.me.name)}<i>#${Friends.me.no}</i>${Friends.I.copy}</button>`, 'Dallo agli amici per farti trovare');
      h += this.row('Piano', `<span class="st-plan ${st.tier === 'free' ? '' : 'pro'}">${st.tier === 'free' ? 'Free' : 'Pro'}${st.license && st.license.until ? ' · fino al ' + new Date(st.license.until * 1000).toLocaleDateString('it-IT') : ''}</span>${L && L.linked ? '<button class="ghost" data-pf="bill">Fatturazione</button>' : ''}`);
      h += this.row('Codice', `<div class="st-code"><input id="stCode" placeholder="Inserisci codice" autocomplete="off" spellcheck="false" maxlength="40"><button class="primary" id="stCodeGo">Attiva</button></div><div class="st-msg" id="stCodeMsg"></div>`, 'Hai ricevuto un codice? Attiva qui il Pro');
      if (VoteSync.lic) h += this.row('Copia dei voti', `<label class="toggle"><input type="checkbox" id="stVoteOn" ${VoteSync.on ? 'checked' : ''}><span class="sw"></span><span id="stVotes">${VoteSync.text()}</span></label>`, 'Il tuo stile su ogni computer, e ci aiuta a migliorare gli switch. Spenta, la copia si cancella');
      h += '</div>';
    }
    box.innerHTML = h; this.profPaint();
  },
  async redeem() {
    const inp = $('#stCode'), msg = $('#stCodeMsg'), code = (inp.value || '').trim().toUpperCase().replace(/\s+/g, '');
    if (!code) { inp.focus(); return; }
    if (!window.MixMafiaLicense || !MixMafiaLicense.redeem) { msg.textContent = 'I codici funzionano nell\'app con account (sito o app per Windows), non in questa anteprima.'; msg.className = 'st-msg warn'; return; }
    msg.textContent = 'Verifico…'; msg.className = 'st-msg';
    try {
      const r = await MixMafiaLicense.redeem(code);
      msg.textContent = r && r.message ? r.message : r && r.ok ? 'Codice attivato.' : 'Codice non valido.';
      msg.className = 'st-msg ' + (r && r.ok ? 'ok' : 'warn');
      if (r && r.ok) { inp.value = ''; setTimeout(() => this.render(), 900); }
      else if (r && r.needLink && MixMafiaLicense.link) { msg.innerHTML = 'Prima collega MixMafia al tuo account, poi inserisci di nuovo il codice. <button id="stLink">Collega account</button>'; msg.className = 'st-msg warn'; $('#stLink').onclick = () => MixMafiaLicense.link(); }
    } catch (e) { msg.textContent = 'Server non raggiungibile, riprova.'; msg.className = 'st-msg warn'; }
  },
  init() {
    this.load();
    const ov = $('#settings');
    $('#settingsBtn').onclick = () => this.open();
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('.st-close')) return this.close();
      const t = e.target;
      const nav = t.closest('.st-nav button'); if (nav) return this.go(nav.dataset.sec);
      if (Guide.click(t)) return;
      const av = t.closest('[data-pfav]'); if (av) { this.prof = { ...this.prof, photo: MMAvatars.list[+av.dataset.pfav].src }; return this.profPaint(); }
      const pf = t.closest('[data-pf]'); if (pf) {
        const a = pf.dataset.pf;
        if (a === 'file') return Profile.choose().then(src => { if (src && this.prof) { this.prof = { ...this.prof, photo: src }; this.profPaint(); } });
        if (a === 'undo') { this.prof = Profile.get(); $('#pfName').value = this.prof.name; return this.profPaint(); }
        if (a === 'link') return MixMafiaLicense.link();
        if (a === 'bill') return MixMafiaLicense.openAccount('#fatturazione');
      }
      const sg = t.closest('.st-seg button'); if (sg) { const k = sg.parentNode.dataset.k;
        if (k === 'bpm') { const r = $('#bpmRange'); if (r.value !== sg.dataset.v) { r.value = sg.dataset.v; r.onchange(); this.render(); } return; }
        if (k === 'bg' && sg.dataset.v === 'image' && !this.bgUrl) { this.s.bg = 'image'; this.render(); return $('#stBgInput').click(); } return this.set(k, sg.dataset.v); }
      const pal = t.closest('[data-pal]'); if (pal) { this.s.a = ''; this.s.b = ''; return this.set('pal', pal.dataset.pal); }
      const lg = t.closest('[data-logo]'); if (lg) return this.set('logo', lg.dataset.logo);
      const wd = t.closest('[data-word]'); if (wd) return this.set('word', wd.dataset.word);
      const fa = t.closest('[data-fxall]'); if (fa) { const v = fa.dataset.fxall; this.s.fxOff = v === '1' ? [] : FX.filter(f => f.kind !== v).map(f => f.id); return this.set('fxOff', this.s.fxOff); }
      if (t.id === 'stBgPick') return $('#stBgInput').click();
      if (t.id === 'stCodeGo') return this.redeem();
    });
    ov.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.fxon) { const off = new Set(this.s.fxOff); t.checked ? off.delete(t.dataset.fxon) : off.add(t.dataset.fxon); if (off.size >= FX.length) { t.checked = true; toast('Lascia acceso almeno un effetto'); return; } this.s.fxOff = [...off]; return this.save(); }
      if (t.id === 'stGuard') { this.s.guard = t.checked; return this.save(); }
      if (t.id === 'stAssist') { this.s.assist = t.checked; return this.save(); }
      if (t.id === 'stCutEcho') { this.s.cutEcho = t.checked; return this.save(); }
      if (t.id === 'stCoach') { if (Coach.on !== t.checked) Coach.toggle(); }
      if (t.id === 'stVoteOn') { const v = t.checked; t.disabled = true; VoteSync.set(v).then((ok) => { t.disabled = false; if (!ok) toast('Server non raggiungibile, riprova'); VoteSync.paint(); }); return; }
      if (t.id === 'stLearn') Styles.power(t.checked);
    });
    ov.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'pfForm') this.profSave(); });
    ov.addEventListener('input', (e) => { const t = e.target; if (t.id === 'pfName') { this.prof = { ...this.prof, name: t.value }; return this.profPaint(); } if (t.dataset.col) { this.s[t.dataset.col] = t.value; this.save(); } });
    ov.addEventListener('keydown', (e) => { if (e.target.id === 'stCode' && e.key === 'Enter') this.redeem(); e.stopPropagation(); if (e.key === 'Escape') this.close(); });
    // Esc chiude la finestra aperta anche se il fuoco è rimasto sul tasto che l'ha aperta
    addEventListener('keydown', (e) => { if (e.key !== 'Escape') return; if (!ov.hidden) this.close(); else if (!$('#history').hidden) SetHistory.close(); });
    $('#stBgInput').onchange = async (e) => {
      const f = e.target.files[0]; if (!f) return;
      if (f.size > 12e6) { toast('Immagine troppo grande (max 12 MB)'); return; }
      await DB.put('meta', '__bgimg', f); if (this.bgUrl) URL.revokeObjectURL(this.bgUrl); this.bgUrl = URL.createObjectURL(f);
      this.set('bg', 'image'); e.target.value = '';
    };
    // il piano si ricontrolla ogni volta che torni sulla finestra: non deve ridisegnare i campi mentre scrivi
    document.addEventListener('mm:plan', () => { if (!ov.contains(document.activeElement) || document.activeElement.tagName !== 'INPUT') this.render(); });
    // profilo cambiato altrove (sito, scheda Collega): si vede subito, se qui non stai modificando
    document.addEventListener('mm:me', () => { const f = $('#pfForm'); if (!f) return; if (!f.classList.contains('dirty')) { const p = Profile.get(); this.prof = p; if (document.activeElement !== $('#pfName')) $('#pfName').value = p.name; } this.profPaint(); });
  }
};

// ---------- Consigli: un bordo leggero che scorre attorno al comando che "ci starebbe" adesso ----------
const Coach = {
  on: localStorage.getItem('mmCoach') !== '0', el: null, why: '', t: 0,
  toggle() { this.on = !this.on; localStorage.setItem('mmCoach', this.on ? '1' : '0'); $('#coachBtn').classList.toggle('on', this.on); if (!this.on) this.set(null); toast(this.on ? 'Consigli accesi' : 'Consigli spenti'); },
  set(el, why) {
    if (this.el === el) return;
    if (this.el) { this.el.classList.remove('sugg'); if (this.el._t0 != null) { this.el.title = this.el._t0; this.el._t0 = null; } }
    this.el = el; this.why = why || '';
    if (el) { el._t0 = el.title || ''; el.title = 'Consiglio: ' + why; el.classList.add('sugg'); }
  },
  tick() {
    if (!this.on || !ctx) return this.set(null);
    const now = performance.now(); if (now - this.t < 200) return; this.t = now;
    let r = null; try { r = this.compute(); } catch (e) { r = null; }
    this.set(r ? r.el : null, r ? r.why : '');
  },
  knob(d, k) { return document.querySelector(`.ch[data-ch="${d.id}"] .knob[data-k="${k}"]`); },
  compute() {
    if (Automix.trans) return null; // durante lo switch dell'Automix non si distrae
    const A = decks.A, B = decks.B, live = [A, B].filter(d => d.playing && d.a);
    if (!live.length) return null;
    // a mano con entrambi in riproduzione: scambio dei bassi sul cambio frase
    if (live.length === 2 && !Automix.on) {
      const out = (A.buffer.duration - A.pos) < (B.buffer.duration - B.pos) ? A : B;
      const k = this.knob(out, 'low'), lv = k ? +k.dataset.v || 0 : 0;
      const bt = out.beatOf(out.pos), toP = 16 - (((bt - out.a.phraseOffset) % 16) + 16) % 16;
      if (lv > -0.6 && toP <= 4 && !Assist.live) return { el: k, why: `togli i bassi di ${out.id} sul cambio frase` };
      if (lv <= -0.6 || (Assist.live && toP <= 4)) { const f = out.ch && $(`.ch[data-ch="${out.id}"] .fader`); if (f && +f.value > 0.05) return { el: f, why: `abbassa ${out.id}` }; }
      return null;
    }
    const L = Automix.on && Automix.lead && Automix.lead.playing ? Automix.lead : live[0], O = L.other, a = L.a;
    const bt = L.beatOf(L.pos), rem = (L.buffer.duration - L.pos) / L.rate;
    const ph = a.phraseOffset, inPh = (((bt - ph) % 16) + 16) % 16, toP = 16 - inPh, pIdx = Math.floor((bt - ph) / 16);
    // a mano: prepara l'altro deck verso la fine del brano
    if (!Automix.on && O.buffer && O.a && !O.playing) {
      const diff = Math.abs(O.effBpm() / L.effBpm() - 1);
      if (rem < 75 && !O.syncOn && diff > 0.004 && diff < 0.12) return { el: O.el.querySelector('.sync'), why: `allinea il BPM di ${O.id}` };
      if (rem < 60 && toP <= 4 && inPh >= 12) return { el: O.el.querySelector('.play'), why: `fai partire ${O.id} sulla prossima frase` };
    }
    const lb = a.lowBeats, cb = Math.max(0, Math.floor(bt));
    if (lb && cb + 6 < lb.length) {
      // break in arrivo (spariscono i bassi): filtro
      let drop = -1; for (let k = 1; k <= 4; k++) if (lb[cb + k] < 70 && lb[cb + k - 1] >= 110) { drop = k; break; }
      if (drop > 0 && lb[cb] >= 110) return { el: this.knob(L, 'filter'), why: 'break in arrivo: prova un filtro' };
    }
    const PH = a.phrases || [];
    const cur = PH.find(q => q.beat <= bt && bt < q.beat + 16), nxt = PH.find(q => q.beat >= bt + 0.5);
    if (cur && nxt && toP <= 4) {
      // fine ritornello: echo a tempo
      if (cur.rel >= 0.75 && nxt.rel <= cur.rel * 0.75) return { el: L.el.querySelector('.echo'), why: 'fine ritornello: un echo ci sta' };
      // build-up verso il drop: loop corto che stringe
      if (cur.rel <= 0.55 && nxt.rel >= 0.8 && toP <= 2) return { el: L.el.querySelector('.loopcar .hsel'), why: 'prima del drop: un loop corto' };
    }
    // ritornello pieno e lungo: togli la voce per variare (solo se gli stem ci sono)
    return null;
  }
};

// ---------- indicatore che scorre con un piccolo rimbalzo nei selettori ----------
const SegInd = {
  last: new Map(),
  key(seg) { const host = seg.closest('[id]'); const all = host ? [...host.querySelectorAll('.seg,.tabs')] : []; return (seg.id || (host ? host.id : '')) + ':' + all.indexOf(seg); },
  tick() {
    for (const seg of document.querySelectorAll('.seg,.tabs')) {
      if (!seg.offsetParent) continue;
      let ind = seg._ind; if (!ind || ind.parentNode !== seg) { ind = seg._ind = document.createElement('i'); ind.className = 'seg-ind'; seg.prepend(ind); seg.classList.add('has-ind'); const k = this.key(seg), pv = this.last.get(k); if (pv) { ind.style.transition = 'none'; ind.style.transform = `translateX(${pv.x}px)`; ind.style.width = pv.w + 'px'; ind.style.height = pv.h + 'px'; ind.style.top = pv.y + 'px'; ind.style.opacity = 1; void ind.offsetWidth; ind.style.transition = ''; } }
      const on = seg.querySelector(':scope > button.on');
      if (!on) { if (ind.style.opacity !== '0') ind.style.opacity = 0; continue; }
      const x = on.offsetLeft, w = on.offsetWidth, h = on.offsetHeight, y = on.offsetTop, sig = x + ',' + w + ',' + h + ',' + y;
      if (ind._s === sig) continue; ind._s = sig;
      // il rimbalzo cresce con la strada: nei selettori larghi l'indicatore usciva dal bordo di 16 px. Qui resta sempre di pochi pixel
      const far = Math.abs(x - (ind._x == null ? x : ind._x)); ind._x = x; ind.style.transitionTimingFunction = `cubic-bezier(.34,${(1 + 0.45 * Math.min(1, 90 / (far || 1))).toFixed(2)},.5,1)`;
      ind.style.transform = `translateX(${x}px)`; ind.style.width = w + 'px'; ind.style.height = h + 'px'; ind.style.top = y + 'px'; ind.style.opacity = 1;
      this.last.set(this.key(seg), { x, w, h, y });
    }
  }
};
let zoomSec = clamp(+localStorage.getItem('mmZoom') || 8, 2, 40);
// battute sull'onda, su tutta l'altezza: beat sottile, inizio battuta (ogni 4) netto, inizio frase (ogni 32) più spesso.
// I tratti pieni in alto e in basso si leggono anche dove l'onda è chiara. Con lo zoom largo i beat troppo fitti
// spariscono e restano battute e frasi. Solo rettangoli: a ogni fotogramma non costa quasi nulla.
const WAVE_FONT = '"Archivo MM","Segoe UI",sans-serif';
function drawGrid(g, W, H, a, t0, pxPerSec) {
  const u = devicePixelRatio, beatPx = a.beatLen * pxPerSec / u, every = beatPx >= 18 ? 1 : beatPx * 4 >= 9 ? 4 : 32;
  const kB = Math.floor(gBeatOf(a, t0 + W / pxPerSec)), num = !Phone.on && H >= 38 * u; if (num) { g.font = `700 ${12.5 * u}px ${WAVE_FONT}`; g.fontStretch = 'condensed'; }
  for (let k = Math.ceil(gBeatOf(a, t0)); k <= kB; k++) {
    const phrase = ((k - a.phraseOffset) % 32 + 32) % 32 === 0, bar = phrase || ((k - a.barOffset) % 4 + 4) % 4 === 0;
    if (every > 1 && !(every === 4 ? bar : phrase)) continue;
    const x = (gPosOfBeat(a, k) - t0) * pxPerSec, w = (phrase ? 2 : 1) * u, t = H * (phrase ? 0.24 : bar ? 0.18 : 0.09);
    if (bar) { g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x - w / 2 - u, 0, w + 2 * u, H); } // bordo scuro: stacca dalla cassa
    g.fillStyle = phrase ? 'rgba(255,255,255,.7)' : bar ? 'rgba(255,255,255,.42)' : 'rgba(255,255,255,.22)'; g.fillRect(x - w / 2, 0, w, H);
    g.fillStyle = bar ? '#fff' : 'rgba(255,255,255,.6)'; g.fillRect(x - w / 2, 0, w, t); g.fillRect(x - w / 2, H - t, w, t);
    // a ogni frase il numero della battuta: si vede a colpo d'occhio se le frasi dei due brani partono insieme
    if (phrase && num && k > a.barOffset) { const s = String(Math.round((k - a.barOffset) / 4) + 1), tw = g.measureText(s).width; g.fillStyle = 'rgba(8,9,12,.78)'; g.fillRect(x + w / 2, 0, tw + 9 * u, 16 * u); g.fillStyle = '#fff'; g.fillText(s, x + w / 2 + 4.5 * u, 12.5 * u); }
  }
}
// sz: misure tenute da un osservatore. Leggerle dalla pagina qui, a ogni fotogramma, la costringe a rimisurarsi
function drawZoom(d, cv, sz) {
  const cw = Math.round(sz.w * devicePixelRatio), ch = Math.round(sz.h * devicePixelRatio);
  if (cw < 1 || ch < 1) return; // canvas nascosto (layout senza waveform): un tile alto 0 fa fallire drawImage
  if (cv.width !== cw) cv.width = cw; if (cv.height !== ch) cv.height = ch;
  const W = cw, H = ch, g = cv._g || (cv._g = cv.getContext('2d'));
  g.clearRect(0, 0, W, H);
  const col = WAVE_PAL[d.id][1];
  if (!d.buffer) { if (Phone.on) return; g.fillStyle = '#848b9b'; g.font = `600 ${13 * devicePixelRatio}px ${WAVE_FONT}`; g.fillText('Deck ' + d.id + ': vuoto', 12, H / 2 + 4); return; }
  const p = d.pos, span = zoomSec * d.rate, t0 = p - span / 2, pxPerSec = W / span;
  if (d.a && d.a.wave) {
    // la forma d'onda si disegna una volta sola a pezzi (tile) e poi si sposta: sui PC lenti ridisegnare migliaia
    // di colonne a ogni fotogramma blocca l'interfaccia. Il tempo cambiato (pitch, jog) allarga solo l'immagine.
    const wv = d.a.wave, pps0 = W / zoomSec, TW = 1024;
    const tk = `${d.track && d.track.id}|${W}|${H}|${zoomSec}|${d.id}|${wv.low.length}|${WAVE_PAL[d.id].join()}`;
    if (!d._tiles || d._tiles.key !== tk) d._tiles = { key: tk, map: new Map() };
    const tileT = TW / pps0, i0 = Math.floor(t0 / tileT), i1 = Math.floor((t0 + span) / tileT), sc = pxPerSec / pps0;
    const tiles = [];
    for (let i = Math.max(0, i0); i <= i1; i++) {
      let tl = d._tiles.map.get(i);
      if (!tl) {
        tl = document.createElement('canvas'); tl.width = TW; tl.height = H; const tg = tl.getContext('2d');
        const fps = wv.fps, n = wv.low.length, step = Math.max(1, Math.round(devicePixelRatio)), ts = i * tileT;
        for (let x = 0; x < TW; x += step) {
          let f0 = Math.floor((ts + x / pps0) * fps), f1 = Math.max(f0 + 1, Math.floor((ts + (x + step) / pps0) * fps));
          if (f1 <= 0 || f0 >= n) continue; f0 = Math.max(0, f0); f1 = Math.min(n, f1);
          let l = 0, m = 0, h = 0; for (let f = f0; f < f1; f++) { if (wv.low[f] > l) l = wv.low[f]; if (wv.mid[f] > m) m = wv.mid[f]; if (wv.high[f] > h) h = wv.high[f]; }
          drawCol(tg, x, H, l, m, h, step, WAVE_PAL[d.id], false);
        }
        d._tiles.map.set(i, tl);
        if (d._tiles.map.size > 14) d._tiles.map.delete(d._tiles.map.keys().next().value);
      }
      tiles.push([i, tl]);
    }
    // a sinistra della testina (già suonato) più tenue
    for (const [x0, x1, al] of [[0, W / 2, 0.4], [W / 2, W, 1]]) {
      g.save(); g.beginPath(); g.rect(x0, 0, x1 - x0, H); g.clip(); g.globalAlpha = al;
      for (const [i, tl] of tiles) g.drawImage(tl, (i * tileT - t0) * pxPerSec, 0, TW * sc, H);
      g.restore();
    }
    drawGrid(g, W, H, d.a, t0, pxPerSec);
    // punti di mix dell'automix
    if (Automix.on && Automix.plan && Automix.lead === d) {
      const x = (d.posOfBeat(Automix.plan.m) - t0) * pxPerSec, x2 = (d.posOfBeat(Automix.plan.m + Automix.plan.L) - t0) * pxPerSec;
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x, 0, Math.max(2, x2 - x), H);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x, 0, 1.5 * devicePixelRatio, H); g.font = `700 ${12.5 * devicePixelRatio}px ${WAVE_FONT}`; g.fillText('Mix', x + 5 * devicePixelRatio, H - 6 * devicePixelRatio);
    }
    Pairs.draw(d, g, W, H, t0, pxPerSec);
  } else { g.fillStyle = '#848b9b'; g.font = `600 ${13 * devicePixelRatio}px ${WAVE_FONT}`; g.fillText('Analisi in corso…', 12, H / 2 + 4); }
  if (d.loop) { g.fillStyle = 'rgba(255,204,77,.18)'; g.fillRect((d.loop.start - t0) * pxPerSec, 0, (d.loop.end - d.loop.start) * pxPerSec, H); }
  const cx = (d.cue - t0) * pxPerSec; g.fillStyle = '#ffcc4d'; g.fillRect(cx - 1, 0, 2, H * 0.3);
  g.font = `700 ${12.5 * devicePixelRatio}px ${WAVE_FONT}`;
  d.hot.forEach((h, i) => { if (h != null) { const x = (h - t0) * pxPerSec; g.fillStyle = HOT_COLORS[i]; g.fillRect(x - 1, 0, 3, H); g.fillText(String(i + 1), x + 4, H - 6); } });
  // testina: linea bianca con alone (strisce trasparenti: shadowBlur a ogni fotogramma costa molto di più)
  g.fillStyle = col; for (const [r, al] of [[7, 0.08], [4.5, 0.12], [2.5, 0.2]]) { g.globalAlpha = al; g.fillRect(W / 2 - r * devicePixelRatio, 0, 2 * r * devicePixelRatio, H); }
  g.globalAlpha = 1; g.fillStyle = '#fff'; g.fillRect(W / 2 - devicePixelRatio, 0, 2 * devicePixelRatio, H);
}

// ======================= Mixer UI =======================
const mixerState = { A: {}, B: {} };
const KNOB_ARC = 2 * Math.PI * 15 * 0.75;
function knobRender(k) {
  const v = +k.dataset.v, min = +k.dataset.min, max = +k.dataset.max, f = (v - min) / (max - min);
  k.style.setProperty('--rot', (f * 270 - 135) + 'deg');
  if (!k._val) { k.innerHTML = '<svg viewBox="0 0 36 36"><circle class="trk" cx="18" cy="18" r="15"/><circle class="val" cx="18" cy="18" r="15"/></svg><i class="cap"></i>'; k._val = k.querySelector('.val'); }
  const c = (+k.dataset.def - min) / (max - min), a = Math.min(c, f), b = Math.max(c, f);
  k._val.style.strokeDasharray = `${Math.max(0.001, (b - a) * KNOB_ARC)} 200`;
  k._val.style.strokeDashoffset = `${-a * KNOB_ARC}`;
  k.classList.toggle('moved', Math.abs(f - c) > 0.01);
}
function mixerSet(id, key, v) {
  SetMemory.note(id, key, v);
  mixerState[id][key] = v;
  decks[id].ch.set(key, v);
  if (key === 'fader') CutWatch.note(id);
  const chEl = $(`.ch[data-ch="${id}"]`);
  const k = chEl.querySelector(`[data-k="${key}"]`);
  if (k) { if (k.classList.contains('knob')) { k.dataset.v = v; knobRender(k); } else k.value = v; }
}
let xfVal = 0.5, xfMsg = 0; const xfGo = { l: null, arm: false };
// Automix acceso: il volume del crossfader resta al centro (sfiorarlo spegnerebbe il brano in onda), ma portarlo tutto verso l'altro deck fa partire lo switch.
// Serve la corsa vera: se era già da quella parte, un tremolio non basta
function xfAutomix(x) {
  const L = Automix.lead, n = performance.now(); if (!L || L.remote || Automix.trans || Automix.oneShot) return;
  const far = L.id === 'A' ? x : 1 - x; if (xfGo.l !== L) { xfGo.l = L; xfGo.arm = false; } if (far < 0.6) xfGo.arm = true;
  if (far >= 0.92 && xfGo.arm) { xfGo.arm = false; xfMsg = n; if (Automix.plan) { Automix.mixNow(); toast(`Passo al deck ${L.other.id}`); } else toast('Il prossimo brano non è ancora pronto'); return; }
  if (xfGo.arm && n - xfMsg > 4000) { xfMsg = n; toast(`Automix acceso: porta il crossfader tutto verso ${L.other.id} per passare al prossimo brano`); }
}
function setXfader(v) {
  if (v !== 0.5 && Guard.on && Automix.on && (!Automix.oneShot || Automix.trans)) {
    if (!Jam.on) xfAutomix(v); else if (performance.now() - xfMsg > 4000) { xfMsg = performance.now(); toast('In Automix il crossfader resta al centro'); } v = 0.5;
  }
  xfVal = v; $('#xfader').value = v;
  const gA = v <= 0.5 ? 1 : Math.cos((v - 0.5) * Math.PI), gB = v >= 0.5 ? 1 : Math.cos((0.5 - v) * Math.PI);
  if (ctx) { decks.A.ch.xf.gain.setTargetAtTime(gA, ctx.currentTime, 0.01); decks.B.ch.xf.gain.setTargetAtTime(gB, ctx.currentTime, 0.01); CutWatch.note('A'); CutWatch.note('B'); }
}
// colora la parte "piena" dei cursori (pitch dal centro, fader e master dal basso)
function rangeFills() {
  for (const r of $$('input[type=range]')) {
    const min = +r.min, max = +r.max, f = (r.value - min) / (max - min);
    if (r._f === f) continue; r._f = f;
    if (r.classList.contains('pitchSl') || r.id === 'xfader' || r.id === 'xfaderJ') { r.style.setProperty('--fa', Math.min(f, 0.5) * 100 + '%'); r.style.setProperty('--fb', Math.max(f, 0.5) * 100 + '%'); }
    else { r.style.setProperty('--fa', '0%'); r.style.setProperty('--fb', f * 100 + '%'); }
  }
  const m = +$('#master').value, db = m > 0 ? 20 * Math.log10(m * m * 1.1) : -Infinity;
  const t = isFinite(db) ? (db > 0 ? '+' : '') + db.toFixed(1) + ' dB' : '−∞ dB';
  const M = $('#master'), tt = 'Volume generale: ' + t; if (M.title !== tt) M.title = tt;
}
function bindMixer() {
  $$('.ch').forEach(chEl => {
    const id = chEl.dataset.ch;
    chEl.querySelectorAll('.knob').forEach(k => {
      k.dataset.v = k.dataset.def; knobRender(k);
      let y0 = 0, v0 = 0;
      k.addEventListener('pointerdown', (e) => { k.setPointerCapture(e.pointerId); y0 = e.clientY; v0 = +k.dataset.v; });
      k.addEventListener('pointermove', (e) => { if (!k.hasPointerCapture(e.pointerId)) return; const min = +k.dataset.min, max = +k.dataset.max; const v = clamp(v0 - (e.clientY - y0) / 140 * (max - min), min, max); mixerSet(id, k.dataset.k, Math.abs(v) < 0.02 ? 0 : v); });
      k.addEventListener('dblclick', () => mixerSet(id, k.dataset.k, +k.dataset.def));
      k.addEventListener('wheel', (e) => { e.preventDefault(); const min = +k.dataset.min, max = +k.dataset.max; mixerSet(id, k.dataset.k, clamp(+k.dataset.v - Math.sign(e.deltaY) * 0.05 * (max - min) / 2, min, max)); }, { passive: false });
    });
    const f = chEl.querySelector('.fader'); f.oninput = () => mixerSet(id, 'fader', +f.value);
    f.ondblclick = () => mixerSet(id, 'fader', 0.85);
    mixerSet(id, 'fader', +f.value);
  });
  $('#xfader').oninput = (e) => setXfader(+e.target.value); setXfader(0.5);
  $('#xfader').ondblclick = () => setXfader(0.5);
  $('#master').ondblclick = () => { $('#master').value = 0.8; $('#master').oninput({ target: $('#master') }); };
  $('#master').oninput = (e) => { master.gain.setTargetAtTime(Math.pow(+e.target.value, 2) * 1.1, ctx.currentTime, 0.01); };
}

// ======================= Registrazione =======================
// il registratore è in src/rec.js
// true se il file è stato consegnato
async function saveFile(filename, blob, what = 'File salvato') {
  // dentro claude.ai il salvataggio passa dalla funzione downloads; altrove (browser, app desktop) è un normale download
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) {
    try { await dl.save({ filename, data: blob }); toast(what); return true; } catch (e) { toast(e && e.code === 'declined' ? 'Salvataggio annullato' : 'Impossibile salvare qui'); return false; }
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 600e3); // il download di un file grande legge ancora da qui
  // nell'.exe si apre "Salva con nome": si aspetta di sapere com'è finita, perché chi annulla non deve perdere la registrazione
  if (window.mmSave) { const st = await window.mmSave.wait(a.href), ok = st === 'completed'; toast(ok ? what : st === 'cancelled' ? 'Salvataggio annullato' : 'Non riesco a salvare qui: scegli un\'altra cartella'); return ok; }
  toast(what + ' nei download'); return true;
}

// ---------- rekordbox su chiavetta: PIONEER/rekordbox/export.pdb (DeviceSQL) + file di analisi ANLZ ----------
const RekordboxPdb = {
  str(b, dv, o) {
    const k = b[o];
    if (k === 0x40 || k === 0x90) { const n = dv.getUint16(o + 1, true) - 4, s = b.subarray(o + 4, o + 4 + n); return k === 0x90 ? new TextDecoder('utf-16le').decode(s) : new TextDecoder('latin1').decode(s); }
    if (k & 1) { const n = (k >> 1) - 1; return new TextDecoder('latin1').decode(b.subarray(o + 1, o + 1 + n)); }
    return '';
  },
  // tutte le righe di una tabella: pagine collegate, gruppi di 16 righe in fondo alla pagina
  rows(b, dv, type) {
    const ps = dv.getUint32(4, true), nt = dv.getUint32(8, true), out = [];
    for (let i = 0; i < nt; i++) {
      const o = 28 + i * 16; if (dv.getUint32(o, true) !== type) continue;
      let pg = dv.getUint32(o + 8, true); const last = dv.getUint32(o + 12, true), seen = new Set();
      while (!seen.has(pg) && (pg + 1) * ps <= b.length) {
        seen.add(pg); const p = pg * ps;
        if (dv.getUint32(p + 8, true) === type && !(b[p + 0x1b] & 0x40)) {
          const small = b[p + 0x18], large = dv.getUint16(p + 0x22, true), n = large > small && large !== 0x1fff ? large : small;
          for (let g = 0; g * 16 < n; g++) {
            const base = p + ps - g * 0x24, flags = dv.getUint16(base - 4, true);
            for (let r = 0; r < 16 && g * 16 + r < n; r++) if ((flags >> r) & 1) out.push(p + 0x28 + dv.getUint16(base - (6 + 2 * r), true));
          }
        }
        if (pg === last) break; pg = dv.getUint32(p + 12, true);
      }
    }
    return out;
  },
  parse(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const artists = new Map();
    for (const r of this.rows(b, dv, 2)) { const sub = dv.getUint16(r, true), ofs = sub === 0x64 ? dv.getUint16(r + 10, true) : b[r + 9]; artists.set(dv.getUint32(r + 4, true), this.str(b, dv, r + ofs)); }
    const tracks = new Map();
    for (const r of this.rows(b, dv, 0)) {
      const s = (i) => this.str(b, dv, r + dv.getUint16(r + 0x5e + i * 2, true));
      const id = dv.getUint32(r + 0x48, true);
      tracks.set(id, { id, title: s(17), file: s(19), path: s(20), anlz: s(14), artist: artists.get(dv.getUint32(r + 0x44, true)) || '', bpm: dv.getUint32(r + 0x38, true) / 100 });
    }
    const lists = [];
    for (const r of this.rows(b, dv, 7)) lists.push({ parent: dv.getUint32(r, true), sort: dv.getUint32(r + 8, true), id: dv.getUint32(r + 12, true), folder: dv.getUint32(r + 16, true) !== 0, name: this.str(b, dv, r + 20) });
    const ents = [];
    for (const r of this.rows(b, dv, 8)) ents.push({ idx: dv.getUint32(r, true), track: dv.getUint32(r + 4, true), list: dv.getUint32(r + 8, true) });
    return { tracks, lists, ents };
  },
  // ANLZ (.DAT/.EXT, big endian): PQTZ = griglia, PCOB/PCO2 = memory cue e hot cue (tempi in ms)
  anlz(buf) {
    const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
    const tag = (o) => String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]);
    if (b.length < 12 || tag(0) !== 'PMAI') return null;
    const res = { hot: [null, null, null, null], mem: [], grid: null }; let o = dv.getUint32(4);
    while (o + 12 <= b.length) {
      const t = tag(o), lh = dv.getUint32(o + 4), lt = dv.getUint32(o + 8); if (lt < 12) break;
      if (t === 'PQTZ' && !res.grid) {
        const n = dv.getUint32(o + 20), beats = [];
        for (let k = 0; k < n && o + 24 + k * 8 + 8 <= b.length; k++) beats.push(dv.getUint32(o + 24 + k * 8 + 4) / 1000);
        if (beats.length > 8) { const bl = (beats[beats.length - 1] - beats[0]) / (beats.length - 1); if (bl > 0.2 && bl < 1.5) res.grid = { bpm: 60 / bl, first: beats[0] }; }
      } else if (t === 'PCOB' || t === 'PCO2') {
        let e = o + lh;
        while (e + 12 <= o + lt) {
          const et = tag(e), le = dv.getUint32(e + 8); if (le < 12) break;
          const hc = dv.getUint32(e + 12), time = dv.getUint32(e + (et === 'PCP2' ? 20 : 32)) / 1000;
          if (et === 'PCPT' || et === 'PCP2') { if (hc === 0) res.mem.push(time); else if (hc <= 4 && res.hot[hc - 1] == null) res.hot[hc - 1] = time; }
          e += le;
        }
      }
      o += lt;
    }
    res.mem.sort((x, y) => x - y);
    return res;
  },
  // importa nel MixMafia: brani abbinati per nome file; readFile(percorso) legge i file ANLZ dalla chiavetta
  async import(buf, readFile, dev = '') {
    const db = this.parse(buf), find = DJImport.finder(dev), keys = new Map(); let matched = 0, cues = 0, grids = 0;
    for (const r of db.tracks.values()) {
      const nm = DJImport.base(r.file || r.path), t = find(r.path, nm); keys.set(r.id, DJImport.key(t, nm)); if (!t) continue; matched++;
      if (r.title && t.title === parseName(t.name).title) t.title = r.title; if (r.artist && !t.artist) t.artist = r.artist;
      if (!r.anlz || !readFile) { renderRow(t); continue; }
      let a = null; try { a = this.anlz(await readFile(r.anlz)); } catch (e) { }
      if (a && !a.hot.some(x => x != null)) { try { const x = this.anlz(await readFile(r.anlz.replace(/\.DAT$/i, '.EXT'))); if (x) a.hot = x.hot; } catch (e) { } }
      if (a) {
        cues += DJImport.cue(t, a.hot);
        if (a.mem.length && t.cue == null) t.cue = a.mem[0];
        if (a.grid) { t.grid = a.grid; grids++; }
        saveTrackMeta(t); refreshGrid(t);
      }
      renderRow(t);
    }
    const ents = new Map(); for (const e of db.ents) { if (!ents.has(e.list)) ents.set(e.list, []); ents.get(e.list).push(e); }
    const uniq = [...new Map(db.lists.map(l => [l.id, l])).values()].sort((x, y) => x.sort - y.sort), nPl = uniq.filter(l => !l.folder).length;
    Playlists.importTree('rekordbox', dev, uniq.map(l => ({ id: l.id, parent: l.parent || null, name: l.name, folder: l.folder,
      keys: (ents.get(l.id) || []).sort((x, y) => x.idx - y.idx).map(e => keys.get(e.track)).filter(Boolean) })));
    return { msg: `rekordbox: ${nPl} playlist, ${matched}/${db.tracks.size} brani, ${cues} hot cue, ${grids} griglie`, playlists: nPl, matched, cues, grids };
  }
};

// ======================= Chiavetta (come sulle console) =======================
// App desktop: la chiavetta con "Engine Library" o "PIONEER" viene vista appena la inserisci.
// Browser: la scegli una volta, MixMafia ricorda il permesso e la rilegge da sola alle aperture successive.
// Si leggono i database (Engine m.db, rekordbox export.pdb + ANLZ); i brani restano sulla chiavetta (non copiati).
// Più chiavette insieme: ognuna con la sua riga e il suo albero. Separate, "Tutti i brani", ricerca e Automix usano il PC e la chiavetta
// su cui si sta (cur); unite (∞) usano tutto, come una libreria sola.
const Usb = {
  devs: [], cur: '', fused: false, jobs: 0, msg: '', saved: [], names: [], off: new Set(), SKIP: /^(\.|\$|System Volume Information$|RECYCLER$|PIONEER$|_Serato_)/i,
  get busy() { return this.jobs > 0; },
  get dev() { return this.get(this.cur) || this.devs[0] || null; },
  get(name) { return this.devs.find(d => d.name === name); },
  on(t, name) { return srcsOf(t).some(s => s.dev === name); },
  get split() { return this.devs.length > 1 && !this.fused; },
  pool() { return this.split ? lib.tracks.filter(t => srcsOf(t).some(s => !s.dev || s.dev === this.cur)) : lib.tracks.slice(); },
  count(name) { let n = 0; for (const t of lib.tracks) if (this.on(t, name)) n++; return n; },
  // aperta una vista di quella chiavetta: da separate è lei quella in uso
  use(name) { if (!name || name === this.cur || !this.get(name)) return; this.cur = name; if (this.split) { updateCounts(); Playlists.renderSide(); } },
  fuse(on) {
    this.fused = on; try { localStorage.setItem('mmUsbFuse', on ? '1' : ''); } catch (e) { }
    this.render(); Playlists.renderSide(); updateLibHeader(); renderLibrary(); Mashup.refreshIfFollowing(); SetPath.sync(true);
    toast(on ? `Chiavette unite: ricerca, Tutti i brani e Automix ${this.devs.length > 2 ? 'le usano tutte' : 'usano entrambe'}` : `Chiavette separate: ricerca, Tutti i brani e Automix usano ${this.cur}`);
  },
  supported() { return !!(window.mmUsb || window.showDirectoryPicker); },
  // adattatori: stessa interfaccia per la cartella del browser e per l'app desktop
  fromHandle(h) {
    const dirs = new Map([['', h]]);
    const dir = async (rel) => {
      if (dirs.has(rel)) return dirs.get(rel);
      const i = rel.lastIndexOf('/'), parent = await dir(i < 0 ? '' : rel.slice(0, i));
      const d = await parent.getDirectoryHandle(rel.slice(i + 1)); dirs.set(rel, d); return d;
    };
    return {
      name: h.name, kind: 'browser',
      async list(rel) { const d = await dir(rel), out = []; for await (const [n, x] of d.entries()) out.push({ name: n, dir: x.kind === 'directory' }); return out; },
      async file(rel) { const i = rel.lastIndexOf('/'), d = await dir(i < 0 ? '' : rel.slice(0, i)); return (await d.getFileHandle(rel.slice(i + 1))).getFile(); },
      async bytes(rel) { return new Uint8Array(await (await this.file(rel)).arrayBuffer()); }
    };
  },
  drive(d) { const x = this.fromDesktop(d.root, d.name, d.letter); x.real = d.name; x.label = d.label; x.id = d.id; x.has = { engine: !!d.engine, pioneer: !!d.pioneer, serato: !!d.serato }; return x; },
  fromDesktop(root, name, letter) {
    const A = window.mmUsb, ab = (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
    return {
      name, root, letter, kind: 'desktop',
      list: (rel) => A.list(root, rel),
      async file(rel, info) {
        const st = info || await A.stat(root, rel), nm = rel.split('/').pop();
        const lazy = (s, e) => ({ arrayBuffer: async () => ab(await A.read(root, rel, s, e)) });
        // il file intero arriva a pezzi: un WAV da 80 MB in un colpo solo fermava lo schermo mentre si suona
        const whole = async () => { const out = new Uint8Array(st.size), N = 4 << 20; let o = 0; while (o < st.size) { const u = await A.read(root, rel, o, Math.min(st.size, o + N)); if (!u.byteLength) break; out.set(u, o); o += u.byteLength; } return o < st.size ? out.buffer.slice(0, o) : out.buffer; };
        return { name: nm, size: st.size, lastModified: Math.round(st.mtime), type: '', arrayBuffer: whole, slice: (s, e) => lazy(s, Math.min(e == null ? st.size : e, st.size)) };
      },
      // un database da centinaia di MB arriva a pezzi: in un colpo solo fermerebbe la finestra
      async size(rel) { return (await A.stat(root, rel)).size; },
      part: (rel, s, e) => A.read(root, rel, s, e),
      async bytes(rel, tell, into) {
        const { size } = await A.stat(root, rel), P = 16 << 20; if (size <= P) return new Uint8Array(await A.read(root, rel));
        const out = into && into.length === size ? into : new Uint8Array(size); let at = 0;
        while (at < size) { const b = await A.read(root, rel, at, Math.min(size, at + P)); if (!b.length) break; out.set(b, at); at += b.length; if (tell) tell(at / size); }
        return at < size ? out.subarray(0, at) : out;
      }
    };
  },
  // tutti i brani audio della chiavetta con la loro cartella (salta le cartelle di sistema e dei software DJ). "Engine Library/Music" no: lì Engine DJ
  // mette i brani che copia sulla chiavetta. out.miss = cartelle che non hanno risposto nemmeno riprovando: la chiavetta è letta solo in parte
  async index(fs) {
    const out = [], q = [['', 0]], dir = async ([rel, depth]) => {
      const ents = await fs.list(rel); if (!rel && !ents.length) out.bad = true;
      for (const e of ents) {
        const p = rel ? rel + '/' + e.name : e.name;
        if (e.dir) { if (depth < 12 && !this.SKIP.test(e.name) && !(/^Engine Library$/i.test(rel) && !/^Music$/i.test(e.name))) q.push([p, depth + 1]); }
        else if (AUDIO_EXT.test(e.name) && !e.name.startsWith('._')) out.push({ rel: p, dir: rel, name: fileKey(e.name), info: e.size != null ? { size: e.size, mtime: e.mtime } : null });
      }
    };
    out.miss = [];
    for (let k = 0; k < 4 && q.length && !fs.gone; k++) {
      if (k) await new Promise(r => setTimeout(r, 300 * k * k)); const again = [];
      while (q.length && out.length < 20000 && !fs.gone) { const d = q.shift(); try { await dir(d); } catch (e) { again.push(d); if (!d[0]) out.bad = true; } }
      q.push(...again); out.miss = again.map(d => d[0]);
    }
    return out;
  },
  async tryBytes(fs, rel, tell, into) { try { return await fs.bytes(rel, tell, into); } catch (e) { return null; } },
  // nel browser la radice di un'unità Windows non ha un nome: arriva "\\". Si chiama "Chiavetta 1", "Chiavetta 2" finché il DJ non le dà il suo
  bare: (n) => !/[^\\/\s:]/.test(n || ''),
  nick(h) {
    const i = this.saved.indexOf(h); if (i >= 0 && this.names[i]) return this.names[i]; if (!this.bare(h.name)) return h.name;
    let n = 1; while (this.names.includes('Chiavetta ' + n) || this.get('Chiavetta ' + n)) n++;
    if (i >= 0) { this.names[i] = 'Chiavetta ' + n; this.keep(); } return 'Chiavetta ' + n;
  },
  // una lettura alla volta: la seconda chiavetta aspetta la prima
  scan(fs) {
    const k = this.keyOf(fs), r = k && this.known[k]; if (r && r.own) { fs.name = r.n; fs.own = true; }
    const base = fs.name; for (let i = 2; this.taken(fs.name, k); i++) fs.name = base + ' ' + (i === 2 && fs.letter && !base.endsWith(`(${fs.letter}:)`) ? fs.letter : i); // due chiavette con lo stesso nome
    if (k) { this.park(fs.name, k); if (r) this.rename(r.n, fs.name); }
    if (!r) for (const old of [fs.letter, 'Chiavetta ' + fs.letter, fs.label && fs.label + ' ' + fs.letter, fs.label, fs.raw]) if (old && old !== fs.name && !this.get(old) && !Object.values(this.known).some(x => x.n === old)) this.rename(old, fs.name);
    if (k) this.learn(k, fs);
    this.devs.push(fs); if (!this.get(this.cur)) this.cur = fs.name;
    this.jobs++; this.render(); Playlists.renderSide();
    // prima nomi e playlist di tutte, una alla volta, poi analisi, cue e griglie: con la chiavetta grande nel PC quelle nella console restavano senza playlist finché non aveva finito lei
    const go = (this.q1 || Promise.resolve()).then(() => { if (fs.gone) return; fs.run = this.read(fs).catch(e => console.warn(e)).then(() => { if (fs.done) fs.done(); }); return Promise.race([fs.run, new Promise(r => { fs.named = r; })]); }); this.q1 = go;
    const all = go.then(() => fs.run).then(() => { this.jobs--; if (!this.jobs) this.msg = ''; fs.ready = true; this.render(); Playlists.renderSide(); });
    return this.q = Promise.all([this.q, all]);
  },
  // nomi e playlist ci sono: il resto aspetta che li abbiano anche le altre chiavette, e poi il suo turno
  async turn(fs) { if (fs.done) return; Playlists.renderSide(); fs.named(); await this.q1; const before = this.q2; this.q2 = new Promise(r => { fs.done = r; }); await before; },
  // cosa dire sotto il nome di una chiavetta: una chiavetta senza playlist non resta mai muta
  hasLists: (name) => ['engine', 'rekordbox', 'serato'].some(s => Playlists.roots(s + '|' + name).length),
  note(fs) {
    const none = !this.hasLists(fs.name);
    if (!fs.ready) return none ? ['Leggo le playlist…'] : null;
    if (fs.bad && fs.bad.length) return [fs.bad.join('. '), true];
    if (!none) return null;
    return [fs.db ? `Nessuna playlist in ${fs.db} su questa chiavetta` : 'Nessuna playlist: non c\'è un database di Engine DJ, rekordbox o Serato', true];
  },
  // nel browser il nome che si vede in Windows non si può leggere: si dice come metterlo
  nameless(fs) { return fs.h && this.bare(fs.h.name) && /^Chiavetta \d+$/.test(fs.name); },
  noteHtml(fs) { const n = this.note(fs); return (this.nameless(fs) ? '<div class="stnote"><span>Il browser non può leggere il nome: scrivilo tu con un doppio clic</span></div>' : '') + (n ? `<div class="stnote"><span>${escapeHtml(n[0])}</span>${n[1] ? `<button data-usbagain="${escapeHtml(fs.name)}" title="Rileggi ${escapeHtml(fs.name)}">Rileggi</button>` : ''}</div>` : ''); },
  // rilegge una chiavetta da capo, senza doverla togliere e rimettere
  again(name) {
    const fs = this.get(name); if (!fs || !fs.ready) return; this.detach(name, true);
    if (fs.h) return this.open(fs.h); const x = this.fromDesktop(fs.root, fs.own ? name : fs.real || name, fs.letter); for (const k of ['real', 'has', 'id', 'label', 'own']) x[k] = fs[k]; return this.scan(x);
  },
  // ---------- chi è questa chiavetta ----------
  // Nel nome c'è la lettera, che può cambiare da una volta all'altra: la chiavetta si riconosce dal numero di serie del volume. known ricorda con che nome
  // stanno le sue playlist (n) e se l'ha scelto il DJ (own): in quel caso vince sempre. Senza numero (Mac, cartelle scelte a mano) vale il percorso
  known: (() => { try { const k = JSON.parse(localStorage.getItem('mmUsbKnown')); return k && typeof k === 'object' ? k : {}; } catch (e) { return {}; } })(),
  tag: (d) => (!d.root ? '' : d.id ? 'v:' + d.id : d.letter ? '' : 'p:' + d.root),
  keyOf(fs) { const k = this.tag(fs); return k && this.devs.slice(0, this.devs.includes(fs) ? this.devs.indexOf(fs) : undefined).some(d => this.tag(d) === k) ? '' : k; }, // due copie identiche hanno lo stesso numero: la seconda vale per il suo nome
  learn(k, fs) { delete this.known[k]; this.known[k] = fs.own ? { n: fs.name, own: 1 } : { n: fs.name }; for (const x of Object.keys(this.known).slice(0, -60)) delete this.known[x]; try { localStorage.setItem('mmUsbKnown', JSON.stringify(this.known)); } catch (e) { } },
  taken(n, k) { return !!this.get(n) || Object.entries(this.known).some(([q, x]) => q !== k && x.own && x.n === n); },
  // un'altra chiavetta, ora scollegata, aveva questo nome (stessa etichetta e stessa lettera): le sue playlist si spostano di lato e la aspettano
  park(n, k) {
    const o = Object.entries(this.known).find(([q, x]) => q !== k && x.n === n); if (!o) return;
    let i = 2; while (this.get(n + ' ' + i) || Object.values(this.known).some(x => x.n === n + ' ' + i) || Playlists.nodes().some(x => x.dev === n + ' ' + i)) i++;
    this.rename(n, n + ' ' + i); o[1].n = n + ' ' + i;
  },
  reopen(f) { Playlists.open = new Set([...Playlists.open].map(f)); try { localStorage.setItem('mmTree', JSON.stringify([...Playlists.open])); } catch (e) { } },
  moved: (k, from, to) => k.replace(/^((?:!?(?:usb|gd|off):)|(?:gen:[a-z]+\|usb:))(.*)$/, (m, a, b) => (b === from ? a + to : m)).replace(/^(!?g:[a-z]+\|)(.*)$/, (m, a, b) => (b === from ? a + to : m)).replace(/^dir:([^|]*)\|/, (m, b) => (b === from ? `dir:${to}|` : m)),
  // le playlist salvate con un nome vecchio (la sola lettera, la lettera di ieri) passano a quello di adesso, con le cartelle aperte e chiuse
  rename(from, to) {
    if (from === to) return; const L = Playlists.nodes().filter(n => n.dev === from); if (Playlists.nodes().some(n => n.dev === to)) return;
    this.reopen(k => this.moved(k, from, to)); if (!L.length) return;
    for (const n of L) n.dev = to; Playlists.save();
  },
  // le playlist di una chiavetta scollegata che in realtà è questa: le ha già lette di nuovo
  purge(dev) { if (!this.get(dev)) for (const g of new Set(Playlists.nodes().filter(n => n.dev === dev).map(n => Playlists.group(n)))) Playlists.removeGroup(g); },
  // il numero di serie è arrivato dopo il nome: adesso si sa chi è
  late(fs, id) {
    fs.id = id; const k = this.keyOf(fs), r = k && this.known[k]; if (!k) return;
    if (fs.own) { this.park(fs.name, k); return this.learn(k, fs); }
    if (r && r.n !== fs.name) { if (Playlists.nodes().some(n => n.dev === fs.name)) this.purge(r.n); else this.rename(r.n, fs.name); if (r.own && !this.get(r.n)) { fs.own = true; if (this.retitle(fs.name, r.n)) return; fs.own = false; } }
    this.park(fs.name, k); this.learn(k, fs);
  },
  // dal DJ, col doppio clic. Vuoto = torna al nome che dà Windows
  call(fs, v) {
    v = v.trim(); if (fs.h) return !v || v === fs.name || this.retitle(fs.name, v); const was = fs.own, free = (n) => { let x = n; for (let i = 2; x !== fs.name && this.taken(x, this.keyOf(fs)); i++) x = n + ' ' + i; return x; };
    if (!v) { if (!was) return true; fs.own = false; v = free(fs.real || fs.name); } else if (v === fs.name) return true; else if (this.taken(v, this.keyOf(fs))) return false; else fs.own = true;
    if (v !== fs.name) { if (!this.retitle(fs.name, v)) { fs.own = was; return false; } } else if (this.keyOf(fs)) this.learn(this.keyOf(fs), fs); return true;
  },
  // la stessa chiavetta con un nome nuovo: quello vero arrivato in ritardo da Windows, o quello scelto dal DJ. Brani, playlist e vista aperta la seguono
  retitle(from, to) {
    const fs = this.get(from); to = String(to || '').trim(); if (!fs || !to || to === from || this.get(to)) return false;
    if (!fs.h) { this.park(to, this.keyOf(fs)); if (Playlists.nodes().some(n => n.dev === from)) this.purge(to); } // quelle salvate con quel nome sono le sue: bastano le ultime lette
    fs.name = to; for (const t of lib.tracks) { for (const s of t.srcs || []) if (s.dev === from) s.dev = to; if (t.usb === from) t.usb = to; }
    for (const n of Playlists.nodes()) if (n.dev === from) n.dev = to; Playlists.save();
    const v = (k) => this.moved(k, from, to), key = this.keyOf(fs); if (key) this.learn(key, fs);
    this.reopen(v); if (this.cur === from) this.cur = to;
    const i = fs.h ? this.saved.indexOf(fs.h) : -1; if (i >= 0) { this.names[i] = to; this.keep(); }
    const w = v(lib.view || 'all'); this.render(); Playlists.renderSide(); if (w !== (lib.view || 'all')) { lib.view = w; Playlists.renderSide(); renderLibrary(true); } if (w === 'usb:' + to) $('#libViewLabel').textContent = to; updateLibHeader(); Genres.draw(); return true;
  },
  async read(fs) {
    // una chiavetta senza playlist: si aprono le sue cartelle
    const show = () => { const k = 'gd:' + fs.name; if (!this.hasLists(fs.name) && !Playlists.open.has('!' + k)) Playlists.setOpen(k, true); };
    const say = (p) => { this.msg = `Leggo ${fs.name}…${p ? ' ' + Math.round(p * 100) + '%' : ''}`; this.render(); }; say();
    try {
      // prima i nomi dei brani, che arrivano subito: un database Engine da centinaia di MB, letto attraverso la console, può metterci minuti
      let idx = await this.index(fs); for (let k = 0; k < 4 && !fs.gone && !idx.length && idx.bad; k++) { await new Promise(r => setTimeout(r, 1500)); idx = await this.index(fs); } // appena entrata in Computer Mode la console può non rispondere ancora
      const files = [], dirs = new Map(), name = new Map(), has = (k, d) => fs.has && fs.has[k] ? true : d, low = (x) => x.normalize('NFC').toLowerCase(), seen = new Set();
      // apre i file trovati, a gruppi. Torna quelli che non si leggono
      const open = async (L) => {
        const no = []; for (let i = 0; i < L.length && !fs.gone; i += 24) {
          const g = L.slice(i, i + 24), got = await Promise.all(g.map(v => fs.file(v.rel, v.info).catch(() => null)));
          g.forEach((v, j) => { const f = got[j]; if (!f) return no.push(v); seen.add(low(v.rel)); files.push(f); dirs.set(f, [v.dir]); name.set(f, v.name); });
        } return no;
      };
      let bad = await open(idx); if (bad.length && !fs.gone) { await new Promise(r => setTimeout(r, 1000)); bad = await open(bad); }
      if (fs.gone) return;
      await addFiles(files, { usb: fs.name, quiet: true, dirs, lazy: new Set(files) }); if (fs.gone) return this.forget(fs.name); Playlists.renderSide();
      const lost = [], take = async (k, rel, what, tell, into) => { let b = await this.tryBytes(fs, rel, tell, into); for (let i = 0; !b && i < 3 && !fs.gone && has(k, false); i++) { await new Promise(r => setTimeout(r, 1500)); b = await this.tryBytes(fs, rel, tell, into); } if (!b && has(k, false)) lost.push(what); return b; };
      // titoli, generi e playlist di Engine subito: da un database grande si leggono prima solo quelle pagine
      const M = 'Engine Library/Database2/m.db'; let early = false, slot = null;
      const names = async (db) => { if (early || fs.gone) return; try { await EngineDJ.importFile(db, fs.name, true); early = true; lib.named = (lib.named || 0) + 1; Genres.changed(); Playlists.renderSide(); renderLibrary(); } catch (e) { console.warn(e); } };
      if (fs.part) try { const n = await fs.size(M); if (n > 16 << 20) { slot = new Uint8Array(n); await names(await SQLiteRO.pick(slot, (s, e) => fs.part(M, s, e), ['Track', 'Playlist', 'PlaylistEntity', 'Information'])); if (early) { fs.db = 'Engine DJ'; await this.turn(fs); if (fs.gone) return this.forget(fs.name); } } } catch (e) { } // senza database, o non leggibile così: si passa da quello intero
      let eng = await take('engine', M, 'Engine DJ', say, slot), edb = null; slot = null; const pdb = await take('pioneer', 'PIONEER/rekordbox/export.pdb', 'rekordbox');
      // quali brani servono: quelli nei database; senza database tutti i brani audio della chiavetta
      let want = null;
      if (eng || pdb) {
        want = new Set();
        if (eng) { try { edb = SQLiteRO.open(eng); for (const r of edb.select('Track', ['filename', 'path']) || []) want.add(DJImport.base(r.filename || r.path)); } catch (e) { console.warn(e); } if (edb) await names(edb); }
        if (pdb) { try { for (const r of RekordboxPdb.parse(pdb).tracks.values()) want.add(DJImport.base(r.file || r.path)); } catch (e) { console.warn(e); } }
      }
      const wrong = (what) => { fs.bad = [...(fs.bad || []), `Playlist di ${what} non lette`]; };
      if (!eng && !lost.includes('Engine DJ')) try { if ((await fs.list('Engine Library/Database2')).some(e => e.name === 'm.db')) lost.push('Engine DJ'); } catch (e) { } // c'è ma non si legge
      lost.forEach(wrong); if (eng && !edb) wrong('Engine DJ'); fs.db = [edb && 'Engine DJ', pdb && 'rekordbox'].filter(Boolean).join(' e ');
      await this.turn(fs); if (fs.gone) return this.forget(fs.name);
      // brani che stanno nel database Engine ma non nelle cartelle lette (una cartella che non ha risposto): si cercano uno per uno
      if (edb && !fs.gone) {
        const L = []; try { for (const r of edb.select('Track', ['path']) || []) {
          const at = ['Engine Library']; for (const x of String(r.path || '').split('/')) { if (x === '..') at.pop(); else if (x && x !== '.') at.push(x); } const rel = at.join('/'), k = low(rel);
          if (!/^(\/|[a-z]:)/i.test(r.path || '') && AUDIO_EXT.test(rel) && !seen.has(k)) { seen.add(k); L.push({ rel, dir: at.slice(0, -1).join('/'), name: fileKey(rel), info: null }); }
        } } catch (e) { console.warn(e); }
        const n = files.length; if (L.length) await open(L); const more = files.slice(n); if (more.length && !fs.gone) await addFiles(more, { usb: fs.name, quiet: true, dirs, lazy: new Set(more) });
        bad = bad.filter(v => !more.some(f => name.get(f) === v.name));
      }
      // Serato: i crate della chiavetta (_Serato_/Subcrates)
      const crates = [];
      try { for (const e of await fs.list('_Serato_/Subcrates')) if (!e.dir && /\.crate$/i.test(e.name)) { const b = await this.tryBytes(fs, '_Serato_/Subcrates/' + e.name); if (b) crates.push([e.name, b]); } } catch (e) { }
      if (crates.length) { want = want || new Set(); for (const c of crates) { try { for (const p of DJImport.cratePaths(c[1])) want.add(DJImport.base(p)); } catch (e) { console.warn(e); } } }
      // i brani delle playlist si analizzano subito, gli altri quando li apri
      if (fs.gone) return this.forget(fs.name);
      const go = new Set(files.filter(f => !want || want.has(name.get(f)))), up = lib.tracks.filter(t => t.lazy && srcsOf(t).some(x => x.dev === fs.name && go.has(x.file)));
      for (let i = 0, n = 30; i < up.length && !fs.gone; i += n, n = 150) await Promise.all(up.slice(i, i + n).map(prepTrack)); // a gruppi, come addFiles
      if (fs.gone) return this.forget(fs.name);
      const msgs = lost.map(x => x + ': la chiavetta non risponde, toglila e rimettila'); if (bad.length || idx.miss.length) fs.bad = [...(fs.bad || []), 'Letta solo in parte']; if (bad.length || idx.miss.length) msgs.push(`letta solo in parte (${[idx.miss.length && (idx.miss.length === 1 ? '1 cartella' : idx.miss.length + ' cartelle'), bad.length && brani(bad.length)].filter(Boolean).join(' e ')} senza risposta): toglila e rimettila`);
      if (eng) { try { msgs.push((await EngineDJ.importFile(edb || SQLiteRO.open(eng), fs.name)).msg); } catch (e) { if (edb) wrong('Engine DJ'); msgs.push('Engine DJ: database non leggibile'); console.warn(e); } eng = edb = null; }
      if (pdb) { try { msgs.push((await RekordboxPdb.import(pdb, (p) => fs.bytes(p.replace(/^\/+/, '')), fs.name)).msg); } catch (e) { wrong('rekordbox'); msgs.push('rekordbox: database non leggibile'); console.warn(e); } }
      if (crates.length) { fs.db = fs.db ? fs.db + ' e Serato' : 'Serato'; try { msgs.push(DJImport.serato(crates, fs.name).msg); } catch (e) { msgs.push('Serato: crate non leggibili'); console.warn(e); } }
      if (fs.gone) return this.forget(fs.name);
      Playlists.save(); const n = this.count(fs.name);
      toast(`Chiavetta "${fs.name}": ${brani(n)}${msgs.length ? ' · ' + msgs.join(' · ') : (want ? '' : ' (nessun database Engine o rekordbox: aggiunti i brani delle cartelle)')}`, 8000);
      renderLibrary();
    } catch (e) { console.warn(e); if (fs.gone) return this.forget(fs.name); fs.bad = ['Questa chiavetta non si legge']; toast(`Non riesco a leggere la chiavetta "${fs.name}"`); }
    show();
    Playlists.renderSide(); updateLibHeader();
  },
  // toglie i brani che stavano solo lì (non quelli sui deck); chi è anche sul PC o su un'altra chiavetta si legge da là
  forget(name) {
    const keep = new Set([decks.A.track, decks.B.track]);
    lib.tracks = lib.tracks.filter(t => {
      if (!this.on(t, name)) return true;
      const rest = srcsOf(t).filter(s => s.dev !== name); if (rest.length) { setSrcs(t, rest); return true; }
      if (keep.has(t)) return true;
      if (t.cover) { try { URL.revokeObjectURL(t.cover); } catch (e) { } t.cover = undefined; }
      return false;
    });
    const have = new Set(lib.tracks), n = Automix.queue.length; Automix.queue = Automix.queue.filter(t => have.has(t)); Automix.renderQueue && Automix.renderQueue(); if (Automix.queue.length < n) SetPath.sync();
  },
  detach(name, quiet) {
    const fs = this.get(name); if (!fs) return;
    fs.gone = true; this.devs = this.devs.filter(d => d !== fs); if (this.cur === name) this.cur = this.devs.length ? this.devs[0].name : '';
    this.forget(name);
    const v = lib.view, p = Playlists.atView(v); if (v === 'usb:' + name || (v || '').endsWith('|usb:' + name) || (p && p.dev === name)) setLibView('all'); else renderLibrary();
    Playlists.renderSide(); updateLibHeader(); updateCounts(); this.render(); if (!quiet) toast(`Chiavetta "${name}" scollegata`);
  },
  // tasto Scollega: resta fuori finché non la si toglie e rimette
  eject(name) {
    const fs = this.get(name); if (!fs) return; this.detach(name);
    if (fs.root) this.off.add(fs.root); else { this.drop(fs.h); this.keep(); }
  },
  keep() { if (this.saved.length) { DB.put('meta', '__usbHandle', this.saved); DB.put('meta', '__usbNames', this.saved.map((h, i) => this.names[i] || '')); } else { DB.del('meta', '__usbHandle'); DB.del('meta', '__usbNames'); } },
  async pick() {
    if (window.mmUsb) { // app desktop: le trova da sola; a mano si può indicare qualsiasi chiavetta o cartella
      const d = window.mmUsb.pick ? await window.mmUsb.pick() : null; if (!d) return;
      this.off.delete(d.root); if (this.devs.some(x => x.root === d.root)) toast('Questa chiavetta è già collegata'); else await this.scan(this.drive(d));
      return;
    }
    let h; try { h = await window.showDirectoryPicker({ id: 'mm-usb', mode: 'read' }); } catch (e) { return; }
    await this.take(h);
  },
  async take(h) {
    let nm = ''; for (const [i, x] of this.saved.entries()) if (await x.isSameEntry(h)) { const d = this.devs.find(d => d.h === x); if (d) this.detach(d.name, true); nm = this.names[i]; this.drop(x); break; } // la stessa: si rilegge
    this.saved.push(h); this.names.push(nm || ''); this.keep(); await this.open(h);
  },
  drop(h) { const i = this.saved.indexOf(h); if (i >= 0) { this.saved.splice(i, 1); this.names.splice(i, 1); } },
  open(h) { const fs = this.fromHandle(h); fs.h = h; fs.raw = h.name; fs.name = this.nick(h); return this.scan(fs); },
  // "Cartella intera" nel browser: se dentro c'è il database di una console è una chiavetta e si collega come tale, con nome e playlist
  async folder() {
    if (window.mmUsb || !window.showDirectoryPicker) return $('#folderInput').click();
    let h; try { h = await window.showDirectoryPicker({ id: 'mm-dir', mode: 'read' }); } catch (e) { return; }
    const fs = this.fromHandle(h), has = async (d) => { try { await fs.list(d); return true; } catch (e) { return false; } };
    if (this.bare(h.name) || (await Promise.all(['Engine Library/Database2', 'PIONEER/rekordbox', '_Serato_'].map(has))).some(Boolean)) return this.take(h);
    const files = [], dirs = new Map(); toast('Leggo la cartella…');
    for (const x of await this.index(fs)) try { const f = await fs.file(x.rel); files.push(f); dirs.set(f, [x.dir ? h.name + '/' + x.dir : h.name]); } catch (e) { }
    await addFiles(files, { dirs });
  },
  async reconnect(h) {
    try { if ((await h.requestPermission({ mode: 'read' })) !== 'granted') return; } catch (e) { return this.pick(); }
    if (!this.devs.some(d => d.h === h)) await this.open(h);
  },
  IC: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8v6H8z"/><path d="M6 9h12v8a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z"/><path d="M10.5 5.5h0M13.5 5.5h0"/></svg>',
  // due anelli separati che, uniti, diventano un infinito
  INF: '<svg class="inf" viewBox="0 0 32 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="8" cy="8" r="5"/><circle cx="24" cy="8" r="5"/><path pathLength="1" d="M16 8c-2.6-3.4-4.9-5-7.6-5a5 5 0 0 0 0 10c2.7 0 5-1.6 7.6-5s4.9-5 7.6-5a5 5 0 0 1 0 10c-2.7 0-5-1.6-7.6-5z"/></svg>',
  rowHtml(d) {
    const one = this.devs.length < 2;
    const v = 'usb:' + d.name, nm = escapeHtml(d.name), op = Playlists.isOpen(v);
    return `<div class="usbrow${this.split && d.name !== this.cur ? ' rest' : ''}"><button data-lv="${escapeHtml(v)}" class="${lib.view === v || Genres.base(lib.view) === v ? 'on' : ''}" aria-expanded="${op}" title="Brani della chiavetta ${nm}. Doppio clic per darle un nome"><span class="tw" data-tw="1">${Playlists.IC.ch}</span>${this.IC}<span class="nm">${nm}</span> <span class="cnt">${this.count(d.name) || ''}</span></button>` +
      (one ? this.addHtml() : '') + `<button class="ib" data-usboff="${nm}" title="Scollega ${nm}" aria-label="Scollega ${nm}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l7 8H5z"/><path d="M5 17h14"/></svg></button></div>`;
  },
  // riga con interruttore nella libreria: cosa fa, com'è adesso, acceso o spento (unire le mie chiavette, condividere col socio)
  swHtml(id, icon, cls = '') { return `<button id="${id}" class="libsw ${cls}">${icon}<span class="lt"><b></b><small></small></span><i class="lsw"></i></button>`; },
  swSet(b, on, name, now, tip) { b.setAttribute('aria-pressed', on); const [n, s] = b.querySelector('.lt').children; if (n.textContent !== name) n.textContent = name; if (s.textContent !== now) s.textContent = now; b.title = tip; },
  addHtml() { return '<button class="ib" data-usbadd title="Collega un\'altra chiavetta" aria-label="Collega un\'altra chiavetta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>'; },
  render() {
    const el = $('#usbBox'); if (!el) return;
    if (!this.supported()) { el.innerHTML = ''; return; }
    const n = this.devs.length, btn = (at, tip, label) => `<button ${at} title="${tip}">${this.IC}<span>${escapeHtml(label)}</span></button>`; let h = '';
    if (n > 1) {
      // il tasto resta lo stesso elemento: così gli anelli si muovono da uno stato all'altro
      let f = $('#usbFuse'); const all = n > 2 ? 'le chiavette' : 'le due chiavette';
      if (!f) { el.innerHTML = `<div class="usbrow">${this.swHtml('usbFuse', this.INF, 'fuse')}${this.addHtml()}</div><div class="more"></div>`; f = $('#usbFuse'); f.getBoundingClientRect(); }
      f.classList.toggle('fused', this.fused);
      this.swSet(f, this.fused, 'Unisci chiavette', this.fused ? this.devs.map(d => d.name).join(' + ') : `Ora usi solo ${this.cur || this.devs[0].name}`, this.fused ? `Ricerca, Tutti i brani e Automix usano ${all} insieme. Clicca per separarle` : `Unisci ${all}: ricerca, Tutti i brani e Automix le usano come una libreria sola`);
    }
    if (this.msg) h += `<button disabled>${this.IC}<span>${escapeHtml(this.msg)}</span></button>`;
    if (!window.mmUsb) for (const [i, x] of this.saved.entries()) if (!this.devs.some(d => d.h === x)) h += btn(`data-usbre="${i}"`, 'Rileggi la chiavetta scelta l\'ultima volta', `Ricollega "${this.names[i] || (this.bare(x.name) ? 'chiavetta' : x.name)}"`);
    if (!n && !h) h = btn('id="usbGo"', window.mmUsb ? 'Le chiavette con Engine DJ, rekordbox o Serato si collegano da sole, anche più di una. Se non la vedi, clicca e scegli tu la chiavetta o la cartella' : 'Scegli la chiavetta (o una cartella): la prossima volta si ricollega da sola', 'Collega chiavetta');
    (n > 1 ? el.querySelector('.more') : el).innerHTML = h;
  },
  async init() {
    const el = $('#usbBox'); if (!el) return;
    try { this.fused = localStorage.getItem('mmUsbFuse') === '1'; } catch (e) { }
    $('#sideNav').addEventListener('click', (e) => {
      const b = e.target.closest('[data-usboff],[data-usbagain],[data-usbadd],[data-usbre],#usbGo,#usbFuse'); if (!b) return;
      if (b.dataset.usboff != null) this.eject(b.dataset.usboff); else if (b.dataset.usbagain != null) this.again(b.dataset.usbagain); else if (b.dataset.usbre != null) this.reconnect(this.saved[+b.dataset.usbre]);
      else if (b.id === 'usbFuse') this.fuse(!this.fused); else this.pick();
    });
    // doppio clic: il nome lo dà il DJ, e vince su quello di Windows
    $('#sideNav').addEventListener('click', (e) => {
      if (e.detail !== 2) return; const b = e.target.closest('.usbrow [data-lv^="usb:"]'), d = b && this.get(b.dataset.lv.slice(4)), n = b && b.querySelector('.nm'); if (!d || !n || e.target.closest('[data-tw]')) return; e.stopPropagation(); // il secondo clic non apre e chiude la riga
      const i = document.createElement('input'), row = b.closest('.usbrow'); i.value = d.name; if (d.real) i.placeholder = d.real; i.className = 'plrename'; i.maxLength = 40; i.setAttribute('aria-label', 'Nome della chiavetta'); b.hidden = true; row.prepend(i); i.focus(); i.select();
      const end = (ok) => { i.onblur = null; const v = i.value; i.remove(); b.hidden = false; if (ok && !this.call(d, v)) toast('C\'è già una chiavetta con questo nome'); };
      i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') end(true); if (ev.key === 'Escape') end(false); }; i.onblur = () => end(true);
    }, true);
    this.render(); await Promise.resolve(Playlists.loaded).catch(() => { }); // le playlist salvate passano al nome di adesso: devono esserci già
    if (window.mmUsb) {
      const sync = (list) => {
        const has = (r) => list.some(d => d.root === r);
        for (const r of this.off) if (!has(r)) this.off.delete(r);
        for (const d of this.devs.slice()) { const now = list.find(x => x.root === d.root); if (!now) this.detach(d.name); else if (['engine', 'pioneer', 'serato'].some(k => now[k] && d.has && !d.has[k])) this.detach(d.name, true); // il database è comparso dopo: la console lo stava ancora preparando. Si rilegge tutto
          else {
            if (d.real !== now.name && now.name) { d.real = now.name; d.label = now.label; if (!d.own) this.retitle(d.name, this.get(now.name) ? now.name + ' ' + now.letter : now.name); }
            if (now.id && !d.id) this.late(d, now.id);
          } }
        return Promise.all(list.filter(d => !this.off.has(d.root) && !this.devs.some(x => x.root === d.root)).map(d => this.scan(this.drive(d))));
      };
      window.mmUsb.onChange(sync); sync(await window.mmUsb.drives()); return;
    }
    if (!window.showDirectoryPicker) return;
    this.saved = [].concat(await DB.get('meta', '__usbHandle').catch(() => null) || []); this.names = (await DB.get('meta', '__usbNames').catch(() => null)) || []; { const ok = this.saved.map(h => h && h.queryPermission); this.names = this.saved.map((h, i) => this.names[i] || '').filter((n, i) => ok[i]); this.saved = this.saved.filter((h, i) => ok[i]); } this.render(); // prima si salvava una chiavetta sola
    for (const h of this.saved) try { if ((await h.queryPermission({ mode: 'read' })) === 'granted') this.open(h); } catch (e) { }
  }
};

// ======================= Storico dei set =======================
// Ogni brano che resta in onda (deck in play e udibile) per almeno 20 s entra nella scaletta della serata.
// Una serata finisce dopo 3 ore senza brani. Se registri, la scaletta ha anche i tempi della registrazione.
const SetHistory = {
  data: [], MIN: 20, GAP: 3 * 3600e3, _t: 0,
  TRASH: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  async load() { try { const d = await DB.get('meta', '__history'); if (Array.isArray(d)) this.data = d; Smart.soon(); } catch (e) { } },
  save() { this.data = this.data.slice(-80); DB.put('meta', '__history', this.data); },
  cur(make) {
    const s = this.data[this.data.length - 1], now = Date.now();
    if (s && now - (s.end || s.start) < this.GAP) return s;
    if (!make) return null;
    const n = { id: 's' + now.toString(36), start: now, end: now, items: [], rec: [] }; this.data.push(n); return n;
  },
  audible(d) { return d.playing && d.ch && d.ch.fader.gain.value * d.ch.xf.gain.value > 0.06; },
  tick() {
    const now = performance.now(); if (now - this._t < 1000) return; const dt = this._t ? (now - this._t) / 1000 : 0; this._t = now;
    for (const d of [decks.A, decks.B]) {
      if (!d || !d.track) continue;
      if (d._hT !== d.track) { d._hT = d.track; d._heard = 0; d._logged = false; }
      if (!this.audible(d)) continue;
      // "Già suonati": ci entra chi si sente davvero, non chi è solo caricato; se la vista è aperta si aggiorna da sola
      if (!d.track.wasPlayed) { d.track.wasPlayed = true; if (lib.view === 'played') renderLibrary(true); }
      if (d._logged) continue;
      d._heard += dt;
      if (d._heard >= this.MIN) { d._logged = true; this.log(d, Date.now() - d._heard * 1000); }
    }
  },
  log(d, at) {
    const t = d.track, s = this.cur(true), v = trackView(t);
    s.items.push({ at: Math.round(at), key: t.key, name: t.name, title: t.title || parseName(t.name).title, artist: t.artist || '', bpm: v ? Math.round(v.bpm) : 0, tone: v && v.key ? (v.key.camelot || v.key.name || String(v.key)) : '', g: (genreView(t) || {}).name, deck: d.id, auto: !!Automix.on, sw: d._sw && d._sw.b.key === t.key ? { a: d._sw.a.key, how: d._sw.how } : undefined });
    s.end = Date.now(); this.save(); Smart.soon(); if (!$('#history').hidden) this.writing() ? (this._late = true) : this.render(); // chi sta scrivendo una nota non va interrotto
  },
  writing() { const f = document.activeElement && document.activeElement.closest('#history .vn'); return !!f; },
  recStart(at) { const s = this.cur(true); s.rec.push({ start: at || Date.now(), dur: 0, name: '' }); s.end = Date.now(); this.save(); },
  recStop(name) { const s = this.cur(false); const r = s && s.rec[s.rec.length - 1]; if (r && !r.dur) { r.dur = Math.round((Date.now() - r.start) / 1000); r.name = name; this.save(); } },
  // --- esportazioni ---
  hm(ms) { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
  ts(sec) { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = sec % 60, p = (n) => String(n).padStart(2, '0'); return (h ? h + ':' + p(m) : p(m)) + ':' + p(x); },
  day(ms) { return new Date(ms).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); },
  line(it) { return (it.artist ? it.artist + ' – ' : '') + it.title; },
  // tempi rispetto alla registrazione: il brano già in onda quando parte il Rec è a 00:00
  // con più registrazioni (Rec fermato e ripreso, file divisi in parti) ognuna ha i suoi minuti; t = quale (0 = sola)
  recTimes(s) {
    const L = s.rec.some(x => x.dur) ? s.rec.filter(x => x.dur || x === s.rec[s.rec.length - 1]) : s.rec.slice(0, 1), recs = [];
    for (const r of L) {
      const end = r.start + (r.dur ? r.dur * 1000 : 1e15), list = [];
      s.items.forEach((it, i) => { const nx = s.items[i + 1]; if (it.at < end && (it.at >= r.start || !nx || nx.at > r.start)) list.push({ it, sec: (it.at - r.start) / 1000 }); });
      if (list.length) recs.push({ r, list });
    }
    if (!recs.length) return L.length ? { r: L[0], list: [], recs } : null;
    const seen = new Set(), list = []; for (const x of recs) for (const y of x.list) if (!seen.has(y.it)) { seen.add(y.it); list.push(y); } // chi sta a cavallo di due vale nella prima
    return { r: recs[0].r, list, recs, dur: recs.reduce((n, x) => n + (x.r.dur || 0), 0) };
  },
  text(s, withRec) {
    const rt = withRec ? this.recTimes(s) : null;
    const head = `Set del ${this.day(s.start)} · ${brani(s.items.length)}\n\n`;
    if (rt) return head + (rt.recs.length ? rt.recs : [rt]).map((c, i, l) => (l.length > 1 ? `Registrazione ${i + 1}, dalle ${this.hm(c.r.start)}\n` : '') + c.list.map(x => `${this.ts(x.sec)} ${this.line(x.it)}`).join('\n')).join('\n\n') + '\n\nMixato con MixMafia';
    return head + s.items.map((it, i) => `${i + 1}. ${this.line(it)}`).join('\n') + '\n\nMixato con MixMafia';
  },
  m3u(s) { return '#EXTM3U\n' + s.items.map(it => `#EXTINF:-1,${this.line(it)}\n${it.name}`).join('\n') + '\n'; },
  csv(s) {
    const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"', rt = this.recTimes(s), rmap = new Map(rt ? rt.list.map(x => [x.it, this.ts(x.sec)]) : []);
    return 'N;Ora;Tempo registrazione;Artista;Titolo;BPM;Tonalita;Deck;File\n' + s.items.map((it, i) => [i + 1, this.hm(it.at), rmap.get(it) || '', it.artist, it.title, it.bpm || '', it.tone || '', it.deck, it.name].map(q).join(';')).join('\n') + '\n';
  },
  fname(s, ext) { const d = new Date(s.start), p = (n) => String(n).padStart(2, '0'); return `set-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.${ext}`; },
  async copy(txt) {
    try { await navigator.clipboard.writeText(txt); toast('Scaletta copiata: incollala dove vuoi'); return; } catch (e) { }
    const ta = document.createElement('textarea'); ta.value = txt; document.body.appendChild(ta); ta.select(); let ok = false; try { ok = document.execCommand('copy'); } catch (e) { } ta.remove();
    toast(ok ? 'Scaletta copiata: incollala dove vuoi' : 'Copia non riuscita qui: usa "Scarica testo"');
  },
  // --- voti: il tasto sta tra i due brani, perché il voto è del passaggio dal primo al secondo ---
  pair(s, i) {
    const y = s.items[i], x = s.items[i - 1]; if (!x || !y || !x.key || !y.key || x.key === y.key) return null;
    const sw = y.sw && y.sw.a === x.key ? y.sw : null; return { a: x, b: y, how: sw && sw.how };
  },
  voteHtml(s, i) {
    const p = this.pair(s, i); if (!p) return ''; const v = Votes.of(p.a.key, p.b.key, p.how && p.how.style), n = p.how && STYLE_NAMES[p.how.style];
    return `<span class="hs-v${v ? ' on' : ''}" data-hv="${i}" title="Da ${escapeHtml(p.a.title)} a ${escapeHtml(p.b.title)}${n ? ' · ' + escapeHtml(n) : ''}">${VoteUI.html(v)}<button type="button" class="hs-w" title="Scrivi cosa migliorare" aria-label="Scrivi cosa migliorare in questo switch">${AutomixUI.svg('M4 20l1-4.5L16.5 4a2.1 2.1 0 0 1 3 3L8 18.9z')}</button></span>`;
  },
  // la nota sta all'inizio della riga, subito sotto i tasti: si apre con la matita, se c'è già si vede
  noteRow(h, p, open) {
    const li = h.parentNode, k = p.how && p.how.style, t = Votes.noteOf(p.a.key, p.b.key, k), on = !!Votes.of(p.a.key, p.b.key, k); let f = li.querySelector('.vn');
    if (f && (!on || (!t && !open && !f.busy()))) { f.remove(); f = null; } else if (f) f.set(t);
    if (!f && on && (t || open)) {
      f = VoteUI.field(t, { shared: VoteSync.on, save: (x) => { Votes.note(p.a.key, p.b.key, p.how, x); }, out: () => setTimeout(() => { if (this.writing() || $('#history').hidden) return; if (this._late) this.render(); else this.votes(); }, 250) });
      li.prepend(f); if (open && !VoteUI.still) f.animate([{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: VoteUI.OUT });
    }
    h.classList.toggle('nt', !!f); if (f && open) f.focus();
  },
  vote(b) {
    const s = this.data.find(x => x.id === this.sel), h = b.closest('[data-hv]'), p = s && this.pair(s, +h.dataset.hv); if (!p) return;
    Votes.cast(p.a.key, p.b.key, p.how, VoteUI.next(b)); this.votes();
  },
  // rimette a posto i tasti già sullo schermo (lo stesso passaggio può esserci più volte), con l'animazione
  votes() {
    const s = this.data.find(x => x.id === this.sel); if (!s) return;
    for (const h of $$('#history [data-hv]')) { const p = this.pair(s, +h.dataset.hv); if (!p) continue; const v = Votes.of(p.a.key, p.b.key, p.how && p.how.style); h.classList.toggle('on', !!v); VoteUI.set(h.firstChild, v, true); this.noteRow(h, p); }
  },
  // --- pannello ---
  open() { $('#history').hidden = false; const s = this.data[this.data.length - 1]; this.sel = this.sel && this.data.some(x => x.id === this.sel) ? this.sel : s && s.id; this.render(); Motion.opened(); },
  close() { $('#history').hidden = true; },
  render() {
    this._late = false; const ov = $('#history'), nav = ov.querySelector('.hs-list'), body = ov.querySelector('.st-body');
    const list = this.data.slice().reverse(); if (list[0] && !this.data.some(x => x.id === this.sel)) this.sel = list[0].id;
    nav.innerHTML = list.length ? list.map(s => `<button data-hs="${s.id}" class="${s.id === this.sel ? 'on' : ''}"><b>${new Date(s.start).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</b><span>${this.hm(s.start)} · ${brani(s.items.length)}${s.rec.length ? ' · Rec' : ''}</span></button>`).join('') : '';
    const s = this.data.find(x => x.id === this.sel);
    if (!s) { body.innerHTML = `<h3>La scaletta si scrive mentre suoni</h3><div class="hs-empty"><p>Un brano entra in elenco dopo 20 secondi in onda, con l'ora. Se registri il set trovi anche i minuti, pronti per Mixcloud o YouTube.</p></div>`; return; }
    const dur = Math.max(0, (s.end - s.start) / 1000), rt = this.recTimes(s), rmap = new Map(rt ? rt.list.map(x => [x.it, this.ts(x.sec)]) : []);
    body.innerHTML = `<h3>${escapeHtml(this.day(s.start))}</h3>
      <div class="hs-sub">${this.hm(s.start)}–${this.hm(s.end)} · ${this.ts(dur)} · ${brani(s.items.length)}${rt ? ` · ${rt.recs.length > 1 ? rt.recs.length + ' registrazioni, ' + this.ts(rt.dur) : `registrazione ${this.ts(rt.r.dur || 0)}`}${rt.r.name && rt.recs.length < 2 ? ' (' + escapeHtml(rt.r.name) + ')' : ''}` : ''}</div>
      <div class="hs-acts"><button data-ha="copy" class="primary">Copia scaletta</button>${rt ? '<button data-ha="copyrec" title="Scaletta con i minuti della registrazione (Mixcloud, YouTube, SoundCloud)">Con i minuti del Rec</button>' : ''}<button data-ha="txt">Testo</button><button data-ha="m3u">M3U</button><button data-ha="csv">CSV</button><button data-ha="pl" title="Crea una playlist con questi brani">Playlist</button><button data-ha="soul" title="Rivedi questa serata nella tua DJ Soul, brano dopo brano">Rivedi</button><div class="spacer"></div><button data-ha="del" class="ghost ib" title="Elimina questo set dallo storico" aria-label="Elimina"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>
      <ol class="hs-items">${s.items.map((it, i) => `<li style="--i:${Math.min(i, 20)}"><span class="hs-t">${rmap.has(it) ? `<em>${rmap.get(it)}</em>` : ''}${this.hm(it.at)}</span><span class="hs-n">${i + 1}</span><span class="hs-tt"><b>${escapeHtml(it.title)}</b>${it.artist ? `<small>${escapeHtml(it.artist)}</small>` : ''}</span><span class="hs-m">${it.bpm || ''}${it.tone ? ' · ' + escapeHtml(it.tone) : ''}</span><span class="dotc" style="background:var(--${it.deck === 'A' ? 'a' : 'b'})" title="Deck ${it.deck}${it.auto ? ' · Automix' : ''}"></span>${this.voteHtml(s, i)}</li>`).join('') || '<li class="hint">Nessun brano ancora</li>'}</ol>`;
    this.votes();
  },
  act(a) {
    const s = this.data.find(x => x.id === this.sel); if (!s) return;
    if (a === 'copy') this.copy(this.text(s, false));
    else if (a === 'copyrec') this.copy(this.text(s, true));
    else if (a === 'txt') saveFile(this.fname(s, 'txt'), new Blob([this.text(s, !!this.recTimes(s))], { type: 'text/plain' }));
    else if (a === 'm3u') saveFile(this.fname(s, 'm3u'), new Blob([this.m3u(s)], { type: 'audio/x-mpegurl' }));
    else if (a === 'csv') saveFile(this.fname(s, 'csv'), new Blob(['\ufeff' + this.csv(s)], { type: 'text/csv' }));
    else if (a === 'pl') { const find = finder(), keys = s.items.map(it => find(it.key) ? find(it.key).key : 'rb-missing|' + fileKey(it.name)); Playlists.create('Set ' + new Date(s.start).toLocaleDateString('it-IT'), keys, 'storico'); Playlists.save(); Playlists.renderSide(); toast('Playlist creata dal set'); }
    else if (a === 'soul') { this.close(); DjSoul.open(s.id); }
    else if (a === 'del') {
      const b = $('#history [data-ha="del"]');
      if (!b.classList.contains('arm')) { b.classList.add('arm'); b.textContent = 'Conferma'; setTimeout(() => { if (b.isConnected) { b.classList.remove('arm'); b.innerHTML = this.TRASH; } }, 3000); return; }
      this.data = this.data.filter(x => x !== s); this.sel = this.data.length ? this.data[this.data.length - 1].id : null; this.save(); this.render();
    }
  },
  bind() {
    const ov = $('#history');
    $('#histBtn').onclick = () => this.open();
    ov.addEventListener('click', (e) => {
      if (e.target === ov || e.target.closest('.st-close')) return this.close();
      const h = e.target.closest('[data-hs]'); if (h) { this.sel = h.dataset.hs; this.render(); return; }
      const v = e.target.closest('.vb'); if (v) return this.vote(v);
      const w = e.target.closest('.hs-w'); if (w) { const h = w.parentNode, s = this.data.find(x => x.id === this.sel), p = s && this.pair(s, +h.dataset.hv); if (p) this.noteRow(h, p, true); return; }
      const a = e.target.closest('[data-ha]'); if (a) this.act(a.dataset.ha);
    });
    this.load();
  }
};

// ======================= Schermo acceso =======================
// Con la musica in onda lo schermo non si spegne (nell'app per Windows ci pensa anche main.js). Trenta secondi di silenzio e torna normale.
const Awake = {
  lock: null, on: 0, wait: 0,
  tick() {
    const now = performance.now(); if (!Hold.on && (decks.A.playing || decks.B.playing)) this.on = now;
    const want = this.on > 0 && now - this.on < 30000;
    if (!want) { if (this.lock) { this.lock.release().catch(() => { }); this.lock = null; } return; }
    if (this.lock || document.hidden || now < this.wait || !navigator.wakeLock) return;
    this.wait = now + 10000; // se il browser dice di no si riprova con calma
    navigator.wakeLock.request('screen').then((l) => { this.lock = l; l.onrelease = () => { if (this.lock === l) { this.lock = null; this.wait = 0; } }; }, () => { });
  }
};

// ======================= Bind generale =======================
let decks = {};
function init() {
  audio();
  decks = { A: new Deck('A'), B: new Deck('B') };
  deckHtmlBind(decks.A); deckHtmlBind(decks.B); setFocusDeck(decks.A);
  bindMixer(); Hands.init();
  Analyzer.init();
  // "tempo originale": icona invece dello 0 (si capiva poco)
  $$('.pitch .reset').forEach(b => { b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>'; b.setAttribute('aria-label', 'Tempo originale'); });
  updateDeckUI(decks.A); updateDeckUI(decks.B); updateCounts();
  Playlists.loaded = Playlists.load(); Backup.lib = Playlists.loaded.then(restoreLibrary);
  Midi.renderPanel();
  if (Midi.supported() && navigator.permissions) navigator.permissions.query({ name: 'midi' }).then(p => { if (p.state === 'granted') Midi.init(false); }).catch(() => {});

  $('#addFiles').onclick = () => $('#fileInput').click();
  $('#addFolder').onclick = () => Usb.folder(); $('#emptyFiles').onclick = () => $('#fileInput').click(); $('#emptyFolder').onclick = () => Usb.folder();
  $('#fileInput').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  $('#folderInput').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  $('#search').oninput = (e) => { lib.q = e.target.value; $('#lib').scrollTop = 0; renderLibrary(true); }; // mentre scrivi le righe cambiano e basta: rianimarle a ogni lettera le faceva lampeggiare
  // intervallo BPM ricordato: tornando a 80–160 a ogni apertura, chi ne usa un altro rianalizzava tutta la libreria ogni volta
  try { const v = localStorage.mmBpmRange; if (v && [...$('#bpmRange').options].some(o => o.value === v)) $('#bpmRange').value = v; } catch (e) { }
  $('#bpmRange').onchange = () => { try { localStorage.mmBpmRange = $('#bpmRange').value; } catch (e) { } lib.tracks.forEach(t => { if (t.lazy) return; t.a = null; Analyzer.enqueue(t); }); toast('Rianalisi con il nuovo intervallo BPM'); };
  $$('th[data-sort]').forEach(th => th.onclick = () => sortLib(th.dataset.sort));
  const libEl = $('#lib'); libEl.addEventListener('scroll', () => LibRows.widen(), { passive: true }); new ResizeObserver(() => { LibRows.fit(); LibRows.scroll(); }).observe(libEl);
  libEl.addEventListener('dragover', (e) => { if (e.dataTransfer.types.includes('Files')) { e.preventDefault(); libEl.classList.add('drag'); } });
  libEl.addEventListener('dragleave', () => libEl.classList.remove('drag'));
  libEl.addEventListener('drop', async (e) => {
    e.preventDefault(); libEl.classList.remove('drag');
    const items = Array.from(e.dataTransfer.items || []);
    const files = [], dirs = new Map();
    const walk = async (entry) => {
      if (!entry) return;
      if (entry.isFile) await new Promise(r => entry.file(f => { files.push(f); const d = entry.fullPath.replace(/^\//, ''); dirs.set(f, d.includes('/') ? d.slice(0, d.lastIndexOf('/')) : ''); r(); }, r));
      else if (entry.isDirectory) { const rd = entry.createReader(); let batch; do { batch = await new Promise(r => rd.readEntries(r, () => r([]))); for (const en of batch) await walk(en); } while (batch.length); }
    };
    if (items.length && items[0].webkitGetAsEntry) { const entries = items.map(i => i.webkitGetAsEntry()); for (const en of entries) await walk(en); addFiles(files, { dirs }); }
    else addFiles(e.dataTransfer.files);
  });
  // file lasciati fuori dalla libreria e dai deck: senza questo il browser li apre al posto dell'app e la musica si ferma
  document.addEventListener('dragover', (e) => { if (e.dataTransfer && e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  document.addEventListener('drop', (e) => { if (e.defaultPrevented || !e.dataTransfer || !e.dataTransfer.types.includes('Files')) return; e.preventDefault(); toast('Trascina i brani sulla libreria o su un deck'); });
  const dragTrack = (e, id) => { e.dataTransfer.setData('text/x-track', id); e.dataTransfer.effectAllowed = 'copy'; };
  $('#libBody').addEventListener('dragstart', (e) => { const tr = e.target.closest('tr.trk'); if (tr) dragTrack(e, tr.dataset.id); });
  // scheda Brano: compatibili e "I tuoi mix" si trascinano su un deck come le righe della libreria
  $('#tab-mashup').addEventListener('dragstart', (e) => { const s = e.target.closest('.sug[draggable="true"]'); if (s) dragTrack(e, s.dataset.cov); });
  $('#libBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr.trk'); if (!tr) return; const t = byId(tr.dataset.id);
    const act = e.target.dataset.act; if (t && t.peer && !/^[ABNQ]$/.test(act || '')) { lib.sel = t; renderLibraryMarks(); return; }
    if (act === 'A' || act === 'B') { decks[act].load(t); focusSoft(decks[act]); }
    else if (act === 'N') Automix.next(t).then(s => s && toast(s));
    else if (act === 'Q') { if (Automix.add(t) !== false) toast('In coda: ' + t.title); }
    else if (act === 'M') { selectTrack(t); showTab('mashup'); }
    else if (act === 'X') removeTrack(t);
    else if (act === 'DL') Files.keep(t);
    else if (act === 'P') Playlists.addTrack(Playlists.target(), t);
    else if (act === 'PX' || act === 'up' || act === 'down') { const p = Playlists.byId(lib.view.slice(3)); if (!p) return; if (act === 'PX') Playlists.removeTrack(p, t); else Playlists.move(p, t, act === 'up' ? -1 : 1); }
    else { if (t.lazy) prepTrack(t); selectTrack(t); }
  });
  $('#libBody').addEventListener('dblclick', (e) => { const tr = e.target.closest('tr.trk'); if (!tr || e.target.dataset.act) return; const t = byId(tr.dataset.id); if (Jam.on && !Phone.on) return Midi.loadFree(t); const d = !decks.A.playing ? decks.A : !decks.B.playing ? decks.B : null; if (d) d.load(t); else if (Automix.incoming) Automix.incoming.load(t); else toast('Entrambi i deck sono in riproduzione'); });

  $$('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  // banco effetti
  const fxGrid = $('#fxGrid');
  Lab.init();
  fxGrid.onclick = (e) => { if (Lab.click(e)) return; const b = e.target.closest('[data-fx]'); if (!b) return; const id = b.dataset.fx; Automix.setPick(Automix.pick && Automix.pick.id === id ? null : id); };
  $('#fxGo').onclick = () => Automix.fxSwitch(Automix.pick && Automix.pick.id);
  $('#fxUse').onclick = () => {
    const pin = AutomixUI.pinned(), id = Automix.pick && Automix.pick.id, S = $('#amSwitch'); if (!id && !pin) return toast('Scegli prima uno switch');
    Automix.pick = null; S.value = id && id !== pin ? id : 'random'; AutomixUI.fxMarks(); S.onchange();
    toast(AutomixUI.pinned() ? `Automix: userà sempre "${STYLE_NAMES[id]}"` : 'Automix: di nuovo switch automatici');
  };
  { const ck = $('#amAuto'), lb = $('#amAutoLbl'); ck.onchange = () => { lb.textContent = ck.checked ? 'Completo' : 'Parziale'; if (Automix.on && !Automix.plan && !Automix.trans) Automix.prepareNext(); }; }
  $('#amSwitch').onchange = () => { Automix.replan(true); Automix.status(); };
  // viste
  $$('#viewSeg button').forEach(b => b.onclick = () => { document.body.classList.toggle('browse', b.dataset.view !== 'mix'); $$('#viewSeg button').forEach(x => x.classList.toggle('on', x === b)); Friends.show(b.dataset.view === 'friends'); setTimeout(() => { for (const d of Jam.decks()) d.renderOverview(); }, 50); });
  Playlists.bind();
  $('#rbImport').onclick = () => $('#rbInput').click();
  $('#rbInput').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await DJImport.importFiles(fs); };
  $('#mashList').addEventListener('click', (e) => {
    const tId = e.target.dataset.try, qId = e.target.dataset.q;
    if (tId) Mashup.tryPair(Mashup.shown, byId(tId));
    if (qId) { if (Automix.add(byId(qId)) !== false) toast('In scaletta'); }
  });
  $('#infoBody').addEventListener('click', (e) => {
    const m = e.target.dataset.mult; if (!m || !lib.sel) return;
    const t = lib.sel; t.bpmMult = +m; saveTrackMeta(t); renderRow(t); Info.render(t); refreshGrid(t);
  });
  AutomixUI.init();
  $('#amToggle').onclick = () => Automix.toggle();
  $('#amNow').onclick = () => Automix.mixNow();
  $('#amFill').onclick = () => Automix.fill();
  $('#amClear').onclick = () => Automix.clear();
  for (const id of ['#amLen', '#amPoint', '#amPace']) $(id).onchange = () => Automix.replan();
  $('#amEnergy').addEventListener('change', () => SetPath.sync(true));
  $('#amAuto').addEventListener('change', (e) => { if (e.target.checked) SetPath.sync(); else SetPath.strip(); });
  $('#amState').addEventListener('click', (e) => { if (e.target.closest('[data-whole]')) return Automix.setWhole(!Automix.whole); const b = e.target.closest('[data-ent]'); if (b) setNextEntry(b.dataset.ent); });
  $('#queue').addEventListener('click', (e) => { if (e.target.dataset.qe != null) { const t = Automix.queue[+e.target.dataset.qe]; t.entry = nextEntry(t.entry); Automix.renderQueue(); return; } const qa = e.target.dataset.qa, i = +e.target.dataset.i; if (qa === 'up' || qa === 'down') AutomixUI.held = Automix.queue[i].id; if (qa === 'up') Automix.move(i, -1); if (qa === 'down') Automix.move(i, 1); if (qa === 'rm') Automix.remove(i); });
  const zoom = (f) => { zoomSec = clamp(zoomSec * f, 2, 40); try { localStorage.setItem('mmZoom', zoomSec.toFixed(2)); } catch (e) { } };
  $('#zoomIn').onclick = () => zoom(1 / 1.5);
  { let acc = 0; $('#waves').addEventListener('wheel', (e) => { e.preventDefault(); acc += e.deltaY * (e.deltaMode ? 30 : 1); if (Math.abs(acc) >= 30) { zoom(acc > 0 ? 1.25 : 0.8); acc = 0; } }, { passive: false }); }
  $('#zoomOut').onclick = () => zoom(1.5);
  $('#lvMatch').onclick = () => setLibView(decks.B.playing && !decks.A.playing ? 'B' : 'A');
  $('#rec').onclick = () => Rec.toggle(); Rec.init();
  $('#helpBtn').onclick = () => Settings.open('help');
  Votes.load().then(() => SetMemory.render()); SetMemory.load(); $('#amLearn').checked = SetMemory.on; $('#amLearn').onchange = (e) => Styles.power(e.target.checked);
  document.addEventListener('click', (e) => { const b = e.target; if (b.id !== 'stForget') return; if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Sicuro?'; setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = 'Dimentica'; } }, 3000); return; } SetMemory.reset(); Settings.render(); });
  $('#amLearnInfo').onclick = (e) => { e.preventDefault(); if (!SetMemory.data.n && !Learn.n) return; const n = Date.now(); if (n - (SetMemory._rc || 0) < 3000) { SetMemory._rc = 0; SetMemory.reset(); } else { SetMemory._rc = n; toast('Clicca di nuovo per dimenticare lo stile imparato'); } };
  Settings.init(); SetHistory.bind(); DjSoul.init(); Genres.init(); Quality.init(); Usb.init(); Phones.init();
  { const q = $('#quantize'), setQ = (on) => { q.checked = on; q.classList.toggle('on', on); q.setAttribute('aria-pressed', on); localStorage.setItem('mmQuantize', on ? '1' : '0'); }; setQ(localStorage.getItem('mmQuantize') !== '0'); q.onclick = () => setQ(!q.checked); }
  $('#coachBtn').classList.toggle('on', Coach.on); $('#coachBtn').onclick = () => Coach.toggle();
  Kit.init(); OnTime.init(); Replay.init(); Pairs.init(); Assist.init(); Learn.init(); Styles.init();
  Tidy.init(); setTimeout(() => Phone.init()); // dopo Tidy.tabs
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type=search],input[type=text],input:not([type]),select,textarea')) return;
    if (e.code === 'Space' && e.target.matches('button')) e.target.blur();
    const k = (e.key || '').toLowerCase(); // il completamento automatico manda tasti senza nome
    if (e.code === 'Space') {
      e.preventDefault(); if (e.repeat) return; // tasto tenuto giù: vale una volta sola, altrimenti la musica parte e si ferma da sola
      // Spazio = play/pausa del deck selezionato; Shift+Spazio = l'altro deck
      const am = Automix.on && Automix.lead; // in Automix lo Spazio ferma e riprende sempre quello che si sente
      if (am && !e.shiftKey) { am.toggle(); return; }
      const f = Jam.deck(focusDeck.id), d = e.shiftKey ? f.other : f;
      if (!d.buffer && d.other.buffer && !e.shiftKey) { setFocusDeck(focusDeck.other); d.other.toggle(); } else d.toggle();
      return;
    }
    if (e.target.matches('input[type=range]') && /^arrow/.test(k)) return;
    // in B2B valgono sui deck scelti: freccia su i tuoi, freccia giù quelli del socio
    const map = { z: () => Jam.deck('A').cueBtn(), x: () => Jam.deck('A').toggle(), c: () => Jam.deck('A').sync(), ',': () => Jam.deck('B').cueBtn(), '.': () => Jam.deck('B').toggle(), '-': () => Jam.deck('B').sync(),
      arrowleft: () => setFocusDeck(decks.A), arrowright: () => setFocusDeck(decks.B), a: () => Automix.toggle(), m: () => Automix.mixNow(), f: () => Automix.fxSwitch(Automix.pick && Automix.pick.id) };
    if (Jam.on) { map.arrowup = () => Jam.sel(false); map.arrowdown = () => Jam.sel(true); }
    if (map[k] && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) map[k](); }
  });
  setTimeout(() => Automix.warmMoods(), 2500); setInterval(() => { if (!document.hidden) Automix.warmMoods(); }, 60000);
  window.addEventListener('resize', () => { for (const d of Jam.decks()) d.renderOverview(); });
  window.addEventListener('beforeunload', (e) => { if (decks.A.playing || decks.B.playing) { e.preventDefault(); e.returnValue = ''; } });

  AppUpdate.boot(); DriverGet.boot();

  const LE = { waveA: $('#waveA'), waveB: $('#waveB') };
  const waveSz = { waveA: { w: LE.waveA.clientWidth, h: LE.waveA.clientHeight }, waveB: { w: LE.waveB.clientWidth, h: LE.waveB.clientHeight } };
  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver((es) => { for (const e of es) { const id = e.target.id; if (waveSz[id]) { waveSz[id].w = Math.round(e.contentRect.width); waveSz[id].h = Math.round(e.contentRect.height); } } });
    ro.observe(LE.waveA); ro.observe(LE.waveB);
  }
  document.addEventListener('input', (e) => { if (e.target && e.target.type === 'range') rangeFills(); });
  // storico e rientro del tempo vanno avanti anche con la finestra ridotta a icona (lì il disegno si ferma)
  setInterval(() => { try { SetHistory.tick(); TempoHome.tick(); Awake.tick(); } catch (e) { } }, 500);
  let frame = 0, lastT = 0, lastErr = '';
  // la prossima chiamata si prenota subito: un errore in un disegno non deve fermare per sempre tutta l'interfaccia
  // con la musica ferma e nessuno che tocca niente bastano 10 disegni al secondo: il PC riposa. Al primo gesto si torna subito a pieno ritmo
  let busyT = performance.now(), slow = 0;
  const wake = Awake.draw = () => { busyT = performance.now(); if (slow) { clearTimeout(slow); slow = 0; requestAnimationFrame(loop); } };
  for (const e of ['pointermove', 'pointerdown', 'pointerup', 'click', 'wheel', 'keydown', 'keyup', 'input', 'change', 'dragover', 'drop', 'resize', 'focus']) window.addEventListener(e, wake, { capture: true, passive: true });
  const moving = () => { for (const d of Jam.decks()) if (d.playing || d.scr) return true; return Automix.on || Levels.S.A.v > 0 || Levels.S.B.v > 0; };
  const loop = (t) => {
    if (moving()) busyT = t;
    if (t - busyT < 2500) requestAnimationFrame(loop); else if (!slow) slow = setTimeout(() => { slow = 0; requestAnimationFrame(loop); }, 100);
    if (document.hidden || t - lastT < 11.5) return; // sui monitor a 120-240 Hz bastano 60-80 disegni al secondo
    lastT = t; frame++;
    try { draw(); } catch (e) { if (lastErr !== e.message) { lastErr = e.message; console.error('Interfaccia:', e); } }
  };
  const draw = () => {
    for (const d of Jam.decks()) {
      updateDeckLive(d);
      const id = 'wave' + d.id, cv = LE[id] || d.wave, sz = waveSz[id] || d.waveSz, cw = sz.w, ch = sz.h;
      // ridisegna la waveform solo se qualcosa è cambiato (posizione, tempo, loop, cue, dimensioni)
      const key = d.buffer ? `${d.pos.toFixed(4)}|${d.rate}|${zoomSec}|${d.loop ? d.loop.start : ''}|${d.cue}|${d.hot.join()}|${cw}|${ch}|${d.a ? d.a.firstBeat + ':' + d.a.barOffset + ':' + d.a.phraseOffset : 0}|${d.track && d.track.bpmMult}|${Automix.on ? 1 : 0}|${Automix.plan ? Automix.plan.m + ':' + Automix.plan.L : ''}|${Pairs.key(d)}` : 'e' + cw;
      if (cv._k !== key && !DjSoul.full) { cv._k = key; drawZoom(d, cv, sz); } // sotto la DJ Soul le onde non si vedono
    }
    Levels.tick(); Jam.draw();
    if (frame % 15 === 0) rangeFills();
    if (frame % 6 === 0) SegInd.tick(); // le scelte cambiano anche senza clic: telefono, console, tastiera
    markLiveDeck(); Coach.tick(); SetMemory.tick(); TempoHome.tick(); MixHud.tick(); Motion.tick(); Hands.tick();
  };
  document.addEventListener('click', () => requestAnimationFrame(() => SegInd.tick()));
  requestAnimationFrame(loop);
  window.__dj = { Vinyl, Moves, Lab, LabUI, LabSound, LabOrg, FX, AppUpdate, DriverGet, DRIVERS, driverFor, DjSoul, SoulAir, Night, Galaxy, Kit, AudioOut, Genres, Quality, SQLiteRO, Sign, Learn, Look, Soul, Soul3, Styles, Pairs, Assist, readTags, decodeTrack, OnTime, Replay, FileCheck, Phone, Awake, Smart, Same, Phones, AudioOut, Votes, VoteSync, Taste, VoteUI, SetPath, Levels, MasterWave, SongFx, FxPop, Analyzer, Parts, withParts, Rec, get outBus() { return outBus; }, Hands, Cover, Hold, Guard, CutWatch, Usb, RekordboxPdb, SetHistory, EngineDJ, SQLiteRO, DJImport, Settings, SetMemory, Coach, SegInd, get ctx() { return ctx; }, Stems, VoiceDB, Midi, Playlists, Rekordbox, setLibView,  decks, lib, Automix, Mashup, addFiles, compat, bestTempoRatio, keyRelation };
}
let focusDeck = null;
function setFocusDeck(d) { focusDeck = d; const s = Jam.deck(d.id); for (const x of Object.values(decks)) x.el.classList.toggle('focus', x === s); }
function focusSoft(d) { if (!focusDeck || focusDeck === d || !Guard.onAir(focusDeck)) setFocusDeck(d); }
// deck in onda: quello che suona e si sente di più; con tutti e due alla pari resta acceso quello di prima
let liveDeck = null;
function markLiveDeck() {
  const { A, B } = decks, vol = (d) => d.playing ? 0.001 + (d.ch ? d.ch.xf.gain.value * d.ch.fader.gain.value : 0) : 0, a = vol(A), b = vol(B);
  let d = a || b ? liveDeck : null;
  if (a > b * 1.15) d = A; else if (b > a * 1.15) d = B; else if (!d && a) d = focusDeck || A;
  if (d === liveDeck) return; liveDeck = d;
  for (const x of [A, B]) x.el.classList.toggle('live', x === d);
  document.body.classList.toggle('has-live', !!d);
}
function selectTrack(t) { lib.sel = t; renderLibraryMarks(); Mashup.show(t); Info.render(t); }
function showTab(name) { name = { info: 'mashup', midi: 'connect' }[name] || name; $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); $$('.tabbody').forEach(b => b.hidden = b.id !== 'tab-' + name); if (name === 'mashup') { Mashup.render(); Info.render(lib.sel || Mashup.shown); } }

/*__MIDI__*/
/*__MOTION__*/
init();
__dj.Motion = Motion; __dj.SoulLive = SoulLive;
requestAnimationFrame(() => setTimeout(() => { try { SoulLive.logo(); } catch (e) { console.warn('Animazione:', e); } }, 0));
})();
