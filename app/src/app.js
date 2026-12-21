// copia intatta della pagina (per 'Scarica MixMafia' quando il MIDI è bloccato nel link)
window.__MM_SRC = '<!DOCTYPE html>\n' + document.documentElement.outerHTML;
(function () {
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const A = window.DJAnalysis;
// Piani: Free (2 deck, libreria, analisi) e Pro (automix, mashup, registrazione…).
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
function keyChip(num, letter) { return `<span class="keychip" style="background:${camColor(num)}">${num}${letter}</span>`; }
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
// compatibilità di B rispetto ad A, portando B al tempo di A (senza keylock la tonalità si sposta)
function compat(a, b) {
  const t = bestTempoRatio(a.bpm, b.bpm);
  const semis = 12 * Math.log2(t.r), sh = Math.abs(semis) >= 0.5 ? Math.round(semis) : 0;
  const bNum = camShift(b.key.camelotNum, sh);
  const kr = keyRelation(a.key.camelotNum, a.key.camelotLetter, bNum, b.key.camelotLetter);
  const bpmS = Math.max(0, 1 - t.diff / 0.08);
  const eS = 1 - Math.abs((a.energy || 5) - (b.energy || 5)) / 9;
  return { score: 0.55 * kr.s + 0.35 * bpmS + 0.10 * eS, key: kr, bpmDiff: t.diff, ratio: t.r, mult: t.mult, shift: sh, effNum: bNum };
}

// ======================= IndexedDB cache =======================
const DB = (() => {
  let dbp = null;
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
  async function op(store, mode, fn) { const d = await open(); if (!d) return null; return new Promise((res) => { try { const tx = d.transaction(store, mode); const q = fn(tx.objectStore(store)); q.onsuccess = () => res(q.result); q.onerror = () => res(null); } catch (e) { res(null); } }); }
  return { get: (s, k) => op(s, 'readonly', st => st.get(k)), put: (s, k, v) => op(s, 'readwrite', st => st.put(v, k)), del: (s, k) => op(s, 'readwrite', st => st.delete(k)), all: (s) => op(s, 'readonly', st => st.getAll()) };
})();

// ======================= Tag ID3 (MP3) =======================
async function readTags(file) {
  const out = {};
  try {
    const head = new Uint8Array(await file.slice(0, 10).arrayBuffer());
    if (head[0] !== 0x49 || head[1] !== 0x44 || head[2] !== 0x33) return out;
    const ver = head[3];
    const size = (head[6] << 21) | (head[7] << 14) | (head[8] << 7) | head[9];
    const buf = new Uint8Array(await file.slice(10, 10 + Math.min(size, 512 * 1024)).arrayBuffer());
    let p = 0;
    const dec = (enc, bytes) => {
      try {
        if (enc === 0) return new TextDecoder('latin1').decode(bytes);
        if (enc === 1) return new TextDecoder('utf-16').decode(bytes);
        if (enc === 2) return new TextDecoder('utf-16be').decode(bytes);
        return new TextDecoder('utf-8').decode(bytes);
      } catch (e) { return ''; }
    };
    while (p + 10 < buf.length) {
      const id = String.fromCharCode(buf[p], buf[p + 1], buf[p + 2], buf[p + 3]);
      if (!/^[A-Z0-9]{4}$/.test(id)) break;
      const fs = ver === 4 ? (buf[p + 4] << 21) | (buf[p + 5] << 14) | (buf[p + 6] << 7) | buf[p + 7] : (buf[p + 4] << 24) | (buf[p + 5] << 16) | (buf[p + 6] << 8) | buf[p + 7];
      if (fs <= 0 || p + 10 + fs > buf.length) break;
      if (id === 'TIT2' || id === 'TPE1' || id === 'TKEY' || id === 'TBPM') {
        const body = buf.subarray(p + 10, p + 10 + fs);
        const txt = dec(body[0], body.subarray(1)).replace(/\u0000+$/g, '').replace(/\u0000/g, ' / ').trim();
        out[{ TIT2: 'title', TPE1: 'artist', TKEY: 'key', TBPM: 'bpm' }[id]] = txt;
      }
      p += 10 + fs;
    }
  } catch (e) { /* tag illeggibile: si usa il nome del file */ }
  return out;
}

// ======================= Audio =======================
let ctx = null, master = null, limiter = null, recDest = null;
function audio() {
  if (ctx) return ctx;
  ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' });
  limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -2; limiter.knee.value = 0; limiter.ratio.value = 20; limiter.attack.value = 0.002; limiter.release.value = 0.12;
  master = ctx.createGain(); master.gain.value = Math.pow(+$('#master').value, 2) * 1.1;
  master.connect(limiter); limiter.connect(ctx.destination);
  recDest = ctx.createMediaStreamDestination(); limiter.connect(recDest);
  return ctx;
}
function resumeAudio() { audio(); if (ctx.state !== 'running') ctx.resume(); }
document.addEventListener('pointerdown', resumeAudio, { capture: true });
document.addEventListener('keydown', resumeAudio, { capture: true });

const bufferCache = new Map(); // id -> AudioBuffer (piccolo LRU)
function cacheBuffer(id, b) { bufferCache.delete(id); bufferCache.set(id, b); while (bufferCache.size > 2) bufferCache.delete(bufferCache.keys().next().value); }
async function decodeTrack(t) {
  if (bufferCache.has(t.id)) { const b = bufferCache.get(t.id); cacheBuffer(t.id, b); return b; }
  const ab = await t.file.arrayBuffer();
  const b = await audio().decodeAudioData(ab);
  cacheBuffer(t.id, b); return b;
}

function reverbIR() {
  const c = audio(), len = Math.floor(c.sampleRate * 3.2), b = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3.2); }
  return b;
}
// Stems (beta): worklet caricato una volta, poi inserito tra la sorgente e il gain di ogni canale
const Stems = {
  ok: false, ready: null, pending: [],
  init() {
    if (this.ready) return this.ready;
    const c = audio();
    this.ready = (async () => {
      try {
        if (!c.audioWorklet) throw new Error('AudioWorklet non disponibile');
        const code = $('#stems-src').textContent;
        try { await c.audioWorklet.addModule(URL.createObjectURL(new Blob([code], { type: 'text/javascript' }))); }
        catch (e1) { await c.audioWorklet.addModule('data:text/javascript;base64,' + btoa(unescape(encodeURIComponent(code)))); }
        this.ok = true;
        this.pending.forEach(ch => this.attach(ch)); this.pending = [];
      } catch (e) { console.warn('Stems non disponibili', String(e && e.stack || e)); this.ok = false; }
      return this.ok;
    })();
    return this.ready;
  },
  // si collegano sempre entrambi i canali: il ritardo del separatore resta uguale sui due deck e i beat restano allineati
  attach(ch) {
    if (!this.ok) { this.pending.push(ch); this.init(); return; }
    for (const c of [decks.A.ch, decks.B.ch, ch]) if (c) this.attachOne(c);
  },
  attachOne(ch) {
    if (ch.stems) return;
    const n = new AudioWorkletNode(ctx, 'stems', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [2], channelCount: 2, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
    ch.entry.disconnect(); ch.entry.connect(n); n.connect(ch.input); ch.stems = n;
    n.port.postMessage({ v: ch.stemV, i: ch.stemI });
  }
};

// ======================= Canale mixer =======================
class Channel {
  constructor(name) {
    const c = audio();
    this.name = name;
    this.entry = c.createGain(); // qui si collegano le sorgenti del deck
    this.input = c.createGain();
    this.entry.connect(this.input);
    this.stems = null; this.stemV = 1; this.stemI = 1;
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
    this.hp.connect(this.autoLow); this.autoLow.connect(this.autoMid); this.autoMid.connect(this.autoHi); this.autoHi.connect(this.autoHP); this.autoHP.connect(this.autoLP); this.autoLP.connect(this.autoGain);
    this.autoLP.connect(this.echoSend); this.echoSend.connect(this.echoDelay); this.echoDelay.connect(this.echoTone); this.echoTone.connect(this.echoFb); this.echoFb.connect(this.echoDelay); this.echoTone.connect(this.fader);
    this.autoLP.connect(this.revSend); this.revSend.connect(this.rev); this.rev.connect(this.revWet); this.revWet.connect(this.fader);
    this.fxIn.connect(this.fxHP); this.fxHP.connect(this.fader);
    Stems.attach(this);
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
  resetAuto() {
    const now = ctx.currentTime;
    for (const p of [this.autoGain.gain, this.autoLow.gain, this.autoMid.gain, this.autoHi.gain, this.autoHP.frequency, this.autoLP.frequency, this.echoSend.gain, this.revSend.gain]) p.cancelScheduledValues(now);
    this.autoMid.gain.setValueAtTime(0, now); this.autoHi.gain.setValueAtTime(0, now);
    this.revSend.gain.setValueAtTime(0, now); this.fxIn.gain.cancelScheduledValues(now); this.fxIn.gain.setValueAtTime(1, now); this.fxHP.frequency.cancelScheduledValues(now); this.fxHP.frequency.setValueAtTime(10, now);
    this.autoGain.gain.setValueAtTime(1, now); this.autoLow.gain.setValueAtTime(0, now); this.autoHP.frequency.setValueAtTime(10, now); this.autoLP.frequency.setValueAtTime(22000, now);
    if (!this.manualEcho) this.echoSend.gain.setValueAtTime(0, now);
  }
  setStems(v, i) {
    this.stemV = v; this.stemI = i;
    if (this.stems) this.stems.port.postMessage({ v, i });
  }
  setEcho(on, beatSec) {
    const now = ctx.currentTime; this.manualEcho = on;
    this.echoDelay.delayTime.setValueAtTime(clamp(beatSec * 0.75, 0.05, 3.9), now); this.echoFb.gain.setValueAtTime(0.45, now);
    this.echoSend.gain.setTargetAtTime(on ? 0.6 : 0, now, 0.02);
  }
  level() { this.an.getFloatTimeDomainData(this.vuBuf); let m = 0; for (let i = 0; i < this.vuBuf.length; i++) m = Math.max(m, Math.abs(this.vuBuf[i])); return m; }
}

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
  get other() { return this === decks.A ? decks.B : decks.A; }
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
    if (this.segs.length > 40) this.segs.splice(0, this.segs.length - 40);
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
  // ---- caricamento ----
  async load(t, opts = {}) {
    if (!t) return;
    if (this.playing && !opts.force && Automix.on && Automix.lead === this) { toast('Questo deck è in onda in Automix'); return false; }
    const token = ++this.loadToken;
    this.stop();
    this.el.querySelector('.title').textContent = 'Caricamento…';
    if (t.lazy) prepTrack(t);
    if (!t.a) Analyzer.bump(t);
    try {
      const buf = await decodeTrack(t);
      if (token !== this.loadToken) return false;
      this.buffer = buf; this.track = t;
      this.a = t.a ? gridView(t) : null;
      this.pausedPos = this.a ? Math.max(0, this.posOfBeat(this.a.mixIn)) : 0;
      if (this.pausedPos > 2) this.pausedPos = 0;
      if (t.cue != null && t.cue < buf.duration) this.pausedPos = t.cue;
      this.cue = this.pausedPos; this.hot = (t.hot || [null, null, null, null]).slice(); this.loop = null;
      this.ch.resetAuto();
      this.setRate(1);
      this.renderOverview(); { const ov = this.el.querySelector('canvas'); if (ov) { ov.classList.remove('swap'); void ov.offsetWidth; ov.classList.add('swap'); } } updateDeckUI(this); renderLibraryMarks(); Mashup.refreshIfFollowing();
      t.wasPlayed = true; if (lib.view === this.id) renderLibrary();
      // brano caricato a mano sul deck libero mentre l'Automix è attivo: diventa il prossimo (in entrambe le modalità)
      if (Automix.on && !Automix.trans && !Automix._loading && Automix.lead && Automix.lead.other === this && Automix.lead.playing) setTimeout(() => { if (Automix.on && !Automix.trans && this.track === t) Automix.prepareNext(t); }, 0);
      return true;
    } catch (e) {
      console.error(e); toast('Impossibile leggere ' + t.name + ' (formato non supportato?)');
      this.el.querySelector('.title').textContent = '—'; return false;
    }
  }
  eject() { this.stop(); this.track = null; this.a = null; this.buffer = null; this.overviewImg = null; updateDeckUI(this); renderLibraryMarks(); }
  // ---- trasporto ----
  play(when, pos) {
    if (!this.buffer) return;
    audio(); resumeAudio();
    when = when || ctx.currentTime;
    if (pos == null) pos = this.pausedPos;
    if (this.syncOn && this.a && this.other.playing && this.other.a && when - ctx.currentTime < 0.01) {
      when = ctx.currentTime + 0.03; pos = this.alignedPos(pos, when);
    }
    this.killSrc();
    pos = clamp(pos, 0, this.buffer.duration - 0.01);
    const s = ctx.createBufferSource(); s.buffer = this.buffer; s.playbackRate.value = this.rateNow;
    if (this.loop) { s.loop = true; s.loopStart = this.loop.start; s.loopEnd = this.loop.end; }
    s.connect(this.ch.entry);
    s.start(when, pos);
    s.onended = () => { if (this.src === s) { this.playing = false; this.pausedPos = this.buffer.duration; this.src = null; updateDeckUI(this); } };
    this.src = s; this.playing = true;
    this.segs = [{ t: when, pos, rate: this.rateNow }];
    updateDeckUI(this);
  }
  killSrc() { if (this.src) { const s = this.src; this.src = null; try { s.onended = null; s.stop(); } catch (e) { } s.disconnect(); } }
  pause() { if (!this.playing) return; this.pausedPos = this.pos; this.killSrc(); this.playing = false; updateDeckUI(this); }
  stop() { this.pause(); this.playing = false; }
  toggle() { this.playing ? this.pause() : this.play(); }
  seek(p) {
    if (!this.buffer) return;
    p = clamp(p, 0, this.buffer.duration - 0.05);
    if (this.loop && (p < this.loop.start || p > this.loop.end)) this.loop = null;
    if (this.playing) { const r = this.rate; this.rateNow = r; this.play(ctx.currentTime, p); } else { this.pausedPos = p; }
    updateDeckUI(this);
  }
  cueBtn() {
    if (!this.buffer) return;
    if (this.playing) { this.pause(); this.pausedPos = this.cue; }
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
  setLoop(beats) {
    if (!this.a || !this.buffer) return;
    if (this.loop && this.loop.beats === beats) return this.exitLoop();
    const now = ctx ? ctx.currentTime : 0, p = this.posAt(now);
    let start = this.loop ? this.loop.start : ($('#quantize').checked ? this.posOfBeat(Math.floor(this.beatOf(p) + 1e-3)) : p);
    if (beats < 1 && !this.loop) start = this.posOfBeat(Math.floor(this.beatOf(p) / beats) * beats);
    const end = start + beats * this.a.beatLen;
    if (this.playing && p > end) { this.loop = { start, end, beats }; this.seek(start); this.loop = { start, end, beats }; this.play(ctx.currentTime, start); updateDeckUI(this); return; }
    // ribasa il segmento corrente prima di attivare il loop
    if (this.playing) { const s = this.segAt(now); this.segs = this.segs.filter(x => x.t < now); this.segs.push({ t: now, pos: p, rate: s.rate }); }
    this.loop = { start, end, beats };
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
    this.syncOn = true;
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
  B: ['#d9481a', '#ff9a5c', '#fff0e4']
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
function baseGrid(t) {
  const a = t.a, g = t.grid; if (!a || !g || !(g.bpm > 0) || Math.abs(g.bpm / a.bpm - 1) > 0.03) return a;
  const bl = 60 / g.bpm; return Object.assign({}, a, { bpm: g.bpm, beatLen: bl, firstBeat: g.first + Math.round((a.firstBeat - g.first) / bl) * bl, imported: true, beatTimes: null });
}
function gridView(t) {
  const a = baseGrid(t), f = t.bpmMult || 1;
  if (f === 1) return a;
  const sc = (k) => f > 1 ? k * 2 : Math.floor(k / 2);
  return Object.assign({}, a, {
    bpm: a.bpm * f, beatLen: a.beatLen / f, nBeats: Math.floor(a.nBeats * f), beatTimes: null,
    barOffset: f > 1 ? (a.barOffset * 2) % 4 : 0, phraseOffset: f > 1 ? (a.phraseOffset * 2) % 32 : Math.floor(a.phraseOffset / 2),
    introEnd: sc(a.introEnd), outroStart: sc(a.outroStart), mixIn: sc(a.mixIn), lastSoundBeat: sc(a.lastSoundBeat), firstSoundBeat: sc(a.firstSoundBeat),
    phrases: a.phrases.map(p => Object.assign({}, p, { beat: sc(p.beat) }))
  });
}
function trackBpm(t) { return t.a ? t.a.bpm * (t.bpmMult || 1) : 0; }
function trackView(t) { return t.a ? { bpm: trackBpm(t), key: t.a.key, energy: t.a.energy } : null; }

// ======================= Libreria =======================
const lib = { tracks: [], sel: null, sort: { k: 'idx', dir: 1 }, q: '' };
let nextId = 1;
function parseName(name) {
  const base = name.replace(/\.[^.]+$/, '').replace(/_/g, ' ').trim();
  const m = base.match(/^(.+?)\s+[-–]\s+(.+)$/);
  return m ? { artist: m[1].trim(), title: m[2].trim() } : { artist: '', title: base };
}
async function addFiles(files, opt = {}) {
  const list = Array.from(files).filter(f => f && f.name && AUDIO_EXT.test(f.name));
  if (!list.length) { if (opt.restore) return []; toast('Nessun file audio trovato (MP3, WAV, FLAC, AIFF, M4A, OGG)'); return []; }
  const added = [], known = new Map(lib.tracks.map(t => [t.key, t]));
  for (const f of list) {
    const key = f.name + '|' + f.size + '|' + f.lastModified;
    const dir = dirOf(f, opt), old = known.get(key);
    if (old) { // stesso file già in libreria: si aggiunge solo la cartella in cui sta
      if (opt.usb) old.usb = opt.usb;
      for (const d of [].concat(dir || [])) if (!(old.dirs || (old.dirs = [])).includes(d)) { old.dirs.push(d); if (!opt.usb && !opt.restore) DB.get('files', key).then(r => r && DB.put('files', key, Object.assign(r, { dirs: old.dirs }))); }
      continue;
    }
    const pn = parseName(f.name);
    const t = { id: nextId++, key, file: f, name: f.name, title: pn.title, artist: pn.artist, status: 'in coda', a: null, bpmMult: 1, hot: null, usb: opt.usb || null, dirs: [].concat(dir || []) };
    if (opt.lazy && opt.lazy.has(f)) { t.lazy = true; t.status = 'da analizzare'; }
    lib.tracks.push(t); added.push(t); known.set(key, t);
    if (!opt.restore && !opt.usb) DB.put('files', key, { file: f, added: Date.now(), dirs: t.dirs }).then(r => { if (r === null) toast('Spazio del browser pieno: il brano resta solo fino alla chiusura'); });
  }
  if (added.length && Playlists.list.some(p => p.keys.some(k => k.startsWith('rb-missing|')))) {
    const m = new Map(added.map(t => ['rb-missing|' + t.name.toLowerCase(), t.key]));
    for (const p of Playlists.list) p.keys = p.keys.map(k => m.get(k) || k);
    Playlists.save(); Playlists.renderSide();
  }
  if (!opt.restore && !opt.usb && navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  renderLibrary();
  if (added.some(t => t.dirs.length)) Playlists.renderSide();
  for (const t of added) if (!t.lazy) await prepTrack(t);
  updateCounts();
  if (!opt.restore && !opt.quiet) toast(added.length + ' brani aggiunti (restano in libreria anche dopo la chiusura)');
  return added;
}
// tag, cue salvati e analisi di un brano. I brani della chiavetta fuori dalle playlist (lazy) passano di qui solo quando servono.
async function prepTrack(t) {
  t.lazy = false;
  readTags(t.file).then(tags => { if (tags.title) t.title = tags.title; if (tags.artist) t.artist = tags.artist; renderRow(t); });
  const meta = await DB.get('meta', t.key);
  if (meta) { t.bpmMult = meta.bpmMult || 1; t.hot = meta.hot || null; t.cue = meta.cue != null ? meta.cue : null; t.grid = meta.grid || null; }
  const cached = await DB.get('ana', t.key);
  if (cached && cached.version === 5 && (cached.minBpm || 80) === +$('#bpmRange').value) { t.a = cached; t.status = 'pronto'; renderRow(t); }
  else Analyzer.enqueue(t);
}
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
  const dirs = new Map();
  const files = rows.map(r => { const f = r.file; if (!f) return null; const x = f.name ? f : new File([f], r.name || 'brano', { type: f.type }); dirs.set(x, r.dirs || []); return x; });
  const added = await addFiles(files, { restore: true, dirs });
  if (added.length) toast(added.length + ' brani ripristinati dalla tua libreria');
}
function removeTrack(t) {
  if (decks.A.track === t || decks.B.track === t) { toast('Il brano è su un deck: scaricalo prima'); return; }
  lib.tracks = lib.tracks.filter(x => x !== t); DB.del('files', t.key);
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
  save() { DB.put('meta', '__playlists', { list: this.list, folders: this.folders, seq: this.seq, active: this.active }); },
  nodes() { return this.folders.concat(this.list); },
  byId(id) { return this.list.find(p => p.id === +id); },
  folderById(id) { return this.folders.find(p => p.id === +id); },
  node(id) { return id == null ? null : this.byId(id) || this.folderById(id); },
  viewOf(n) { return n.path != null ? 'dir:' + n.dev + '|' + n.path : (n.folder ? 'fd:' : 'pl:') + n.id; },
  atView(v) {
    if (!v) return null;
    if (v.startsWith('pl:')) return this.byId(v.slice(3)) || null;
    if (v.startsWith('fd:')) return this.folderById(v.slice(3)) || null;
    if (v.startsWith('dir:')) return this._dirs.get(v) || null;
    return null;
  },
  // tre gruppi di origine: '' = create qui (anche m3u, VirtualDJ, storico), altrimenti "engine|CHIAVETTA"
  group(p) { return this.SRC[p.src] ? p.src + '|' + (p.dev || '') : ''; },
  own(p) { return !!p && p.path == null && !this.group(p); },
  editable(p) { return !!p && p.path == null && !p.folder && !p.dev; },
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
  removeGroup(g) { this.drop(new Set(this.nodes().filter(n => this.group(n) === g).map(n => n.id))); },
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
    if (!n.folder && n.path == null && !this.kids(n).length) return this.create(n.name, n.keys, '', parent);
    const kids = this.kids(n), keys = n.path != null ? n.items.map(t => t.key) : n.keys || [];
    if (!kids.length) return this.create(n.name, keys, '', parent);
    const f = this.createFolder(n.name, parent);
    if (keys.length) this.create(n.name, keys, '', f.id);
    for (const k of kids) this.copyToOwn(k, f.id);
    return f;
  },
  addTrack(p, t) {
    if (!p || !t) return;
    if (!this.editable(p)) { toast('È una playlist della chiavetta: copiala tra le tue per modificarla'); return; }
    if (p.keys.includes(t.key)) { toast('Già in "' + p.name + '"'); return; }
    p.keys.push(t.key); this.active = p.id; this.save(); this.renderSide(); if (lib.view === 'pl:' + p.id) { updateLibHeader(); renderLibrary(); } toast('Aggiunto a "' + p.name + '"');
  },
  removeTrack(p, t) { if (!this.editable(p)) return; p.keys = p.keys.filter(k => k !== t.key); this.save(); this.renderSide(); updateLibHeader(); renderLibrary(); },
  move(p, t, d) { if (!this.editable(p)) return; const i = p.keys.indexOf(t.key), j = i + d; if (i < 0 || j < 0 || j >= p.keys.length) return; [p.keys[i], p.keys[j]] = [p.keys[j], p.keys[i]]; lib.order = 'pl'; lib.sort = { k: 'idx', dir: 1 }; this.save(); updateLibHeader(); renderLibrary(); },
  // chiavi dei brani: una cartella contiene i brani di tutte le sue playlist, nell'ordine in cui si vedono
  keysOf(p) {
    if (!p.folder) return p.keys;
    const out = new Set(), walk = (n, g) => { for (const k of n.keys || []) out.add(k); if (g < 40) for (const c of this.kids(n)) walk(c, g + 1); };
    walk(p, 0); return [...out];
  },
  tracks(p) {
    if (p.fixed) return p.fixed;
    if (p.path != null) { const out = new Set(), walk = (n) => { n.items.forEach(t => out.add(t)); n.sub.forEach(walk); }; walk(p); return [...out]; }
    const m = new Map(lib.tracks.map(t => [t.key, t])); return this.keysOf(p).map(k => m.get(k)).filter(Boolean);
  },
  missing(p) { if (p.path != null) return 0; const s = new Set(lib.tracks.map(t => t.key)); return this.keysOf(p).filter(k => !s.has(k)).length; },
  // brani nell'ordine mostrato in tabella (playlist, compatibilità o colonna cliccata): è lo stesso ordine in cui parte l'Automix
  shown(p) {
    let arr = this.tracks(p);
    if (lib.order === 'compat') arr = this.compat(arr);
    else if (lib.sort.k !== 'idx') arr = sortTracks(arr, lib.sort.k, lib.sort.dir);
    lib.pos = new Map(arr.map((t, i) => [t.id, i + 1])); return arr;
  },
  compat(arr) {
    const cur = Automix.on && Automix.lead && Automix.lead.track, rest = arr.filter(t => t !== cur && t.status !== 'errore');
    return Automix.orderByCompat(rest, cur && cur.a ? cur : null);
  },
  // in vista "compatibilità" l'ordine si aggiorna man mano che le analisi finiscono
  reorderSoon() { if (lib.order !== 'compat' || this._ro || !this.atView(lib.view)) return; this._ro = setTimeout(() => { this._ro = 0; if (lib.order === 'compat') { updateLibHeader(); renderLibrary(); } }, 1200); },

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
    for (const t of lib.tracks) for (const d of t.dirs || []) if (d) at(t.usb || '', d).items.push(t);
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
  setOpen(k, on) { if (on) this.open.add(k); else this.open.delete(k); try { localStorage.setItem('mmTree', JSON.stringify([...this.open].slice(-400))); } catch (e) { } },
  rowHtml(n, depth) {
    const v = this.viewOf(n), kids = this.kids(n), op = this.open.has(v), own = this.own(n);
    const cnt = n.path != null ? this.tracks(n).length : this.keysOf(n).length;
    return `<button data-lv="${escapeHtml(v)}" ${n.path == null && !n.folder ? `data-pl="${n.id}"` : ''} ${own ? `data-node="${n.id}" draggable="true"` : ''} ${kids.length ? `aria-expanded="${op}"` : ''} class="tn${lib.view === v ? ' on' : ''}" style="--d:${depth}" title="${escapeHtml(n.name)}">` +
      `<span class="tw${kids.length ? '' : ' none'}"${kids.length ? ' data-tw="1"' : ''}>${kids.length ? this.IC.ch : ''}</span>${n.folder || kids.length ? this.IC.fd : this.IC.pl}<span class="tnm">${escapeHtml(n.name)}</span><span class="cnt">${cnt || ''}</span></button>` +
      (op ? kids.map(k => this.rowHtml(k, depth + 1)).join('') : '');
  },
  groupHtml(key, label, rows, depth, off, extra = '') {
    const op = this.open.has(key) || (!this.open.has('!' + key) && (key === 'gd:' || key.endsWith('|')));
    return `<div class="tgr${off ? ' off' : ''}"><button class="tn tg" data-tg="${escapeHtml(key)}" aria-expanded="${op}" style="--d:${depth}"><span class="tw">${this.IC.ch}</span><span class="tnm">${escapeHtml(label)}</span>${off ? '<span class="cnt">scollegata</span>' : ''}</button>${extra}</div>` + (op ? rows(depth + 1) : '');
  },
  renderSide() {
    const el = $('#plList'); if (!el) return;
    const roots = this.buildDirs(), tree = (ns, d) => ns.map(n => this.rowHtml(n, d)).join('');
    const groups = [...new Set(this.nodes().map(n => this.group(n)))].filter(Boolean), label = (g) => this.SRC[g.split('|')[0]];
    const rm = (g) => `<button class="ib" data-gdel="${escapeHtml(g)}" title="Togli da MixMafia (i brani restano)" aria-label="Togli">${this.IC.x}</button>`;
    // le mie playlist, poi quelle importate da file
    el.innerHTML = (tree(this.roots(''), 0) || '<div class="hint">Nessuna playlist tua</div>') +
      groups.filter(g => g.endsWith('|')).map(g => this.groupHtml('g:' + g, label(g), (d) => tree(this.roots(g), d), 0, false, rm(g))).join('');
    // chiavette: Engine DJ, rekordbox, Serato e le cartelle vere, come le sorgenti di una console
    const cur = Usb.dev && Usb.dev.name, devs = [...new Set([...(cur ? [cur] : []), ...groups.map(g => g.slice(g.indexOf('|') + 1)).filter(Boolean)])];
    $('#usbTree').innerHTML = devs.map(dev => {
      const gs = groups.filter(g => g.slice(g.indexOf('|') + 1) === dev), dirs = roots.get(dev);
      const body = (d) => gs.map(g => this.groupHtml('g:' + g, label(g), (x) => tree(this.roots(g), x), d, false, dev === cur ? '' : rm(g))).join('') + (dirs ? this.groupHtml('gd:' + dev, 'Cartelle', (x) => tree(dirs, x), d) : '');
      return dev === cur ? body(0) : this.groupHtml('off:' + dev, dev, body, 0, true);
    }).join('');
    // cartelle del PC
    const pc = roots.get(''); $('#dirTree').innerHTML = pc ? this.groupHtml('gd:', 'Cartelle del PC', (d) => tree(pc, d), 0) : '';
  },
  // apre nell'albero tutto il percorso fino alla vista scelta
  reveal(n) { for (const x of this.trail(n).slice(0, -1)) this.setOpen(this.viewOf(x), true); const g = n.path != null ? 'gd:' + n.dev : this.group(n) ? 'g:' + this.group(n) : ''; if (g) { this.setOpen('!' + g, false); this.setOpen(g, true); } },
  bind() {
    const nav = $('#sideNav');
    nav.addEventListener('click', (e) => {
      const gd = e.target.closest('[data-gdel]');
      if (gd) { if (!gd.dataset.sure) { gd.dataset.sure = 1; gd.classList.add('arm'); toast('Clicca di nuovo per togliere queste playlist da MixMafia'); setTimeout(() => { delete gd.dataset.sure; gd.classList.remove('arm'); }, 3000); } else this.removeGroup(gd.dataset.gdel); return; }
      const g = e.target.closest('[data-tg]');
      if (g) { const k = g.dataset.tg, op = g.getAttribute('aria-expanded') === 'true'; this.setOpen(k, !op); this.setOpen('!' + k, op); this.renderSide(); return; }
      const b = e.target.closest('[data-lv]'); if (!b) return;
      const v = b.dataset.lv, tw = e.target.closest('[data-tw]');
      if (tw || (b.hasAttribute('aria-expanded') && lib.view === v)) { this.setOpen(v, !this.open.has(v)); this.renderSide(); return; }
      if (b.hasAttribute('aria-expanded')) this.setOpen(v, true);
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
      const go = e.target.closest('[data-go]'); if (go) { const n = this.atView(go.dataset.go); if (n) { this.reveal(n); this.setOpen(go.dataset.go, true); setLibView(go.dataset.go); this.renderSide(); } return; }
      const b = e.target.closest('[data-pla]'), a = b && b.dataset.pla, p = this.atView(lib.view); if (!a || !p) return;
      if (a === 'pl' || a === 'compat') { lib.order = a; lib.sort = { k: 'idx', dir: 1 }; updateLibHeader(); renderLibrary(); if (a === 'compat') this.wakeView(p); }
      else if (a === 'play') this.play({ name: p.name + (lib.order === 'compat' ? ' (per compatibilità)' : ''), fixed: this.shown(p) }, true);
      else if (a === 'queue') { const tr = this.shown(p); wake(tr); Automix.addMany(tr); toast(tr.length + ' brani in coda Automix'); }
      else if (a === 'copy') { const n = this.copyToOwn(p); this.reveal(n); setLibView(this.viewOf(n)); this.renderSide(); toast('Copiata tra le tue playlist: ora puoi modificarla'); }
      else if (a === 'del') { if (b.dataset.sure) this.remove(p); else { b.dataset.sure = 1; b.textContent = 'Conferma'; } }
    });
    bar.addEventListener('dblclick', (e) => {
      const n = e.target.closest('.plname'), p = this.atView(lib.view); if (!n || !p || p.path != null || p.dev) return;
      const i = document.createElement('input'); i.value = p.name; i.className = 'plrename'; n.replaceWith(i); i.focus(); i.select();
      const done = () => { this.rename(p, i.value); updateLibHeader(); };
      i.onkeydown = (ev) => { ev.stopPropagation(); if (ev.key === 'Enter') done(); if (ev.key === 'Escape') { i.onblur = null; updateLibHeader(); } }; i.onblur = done;
    });
  },
  // analizza i brani della vista aperta non ancora analizzati (quelli delle cartelle della chiavetta)
  async wakeView(p) { const v = lib.view; for (const t of this.tracks(p)) { if (lib.view !== v) return; if (t.lazy) await prepTrack(t); } },
  // Automix sulla playlist: in ordine oppure riordinata per BPM/tonalità
  async play(p, ordered) {
    const tr = this.tracks(p).filter(t => t.status !== 'errore');
    if (tr.length < 2) { toast('Servono almeno 2 brani nella playlist'); return; }
    const list = ordered ? tr : Automix.orderByCompat(tr, null);
    if (Automix.on) Automix.stop();
    for (const d of [decks.A, decks.B]) d.stop();
    Automix.queue = list.slice(2); Automix.queueSource = `Playlist "${p.name}" · ${ordered ? 'in ordine' : 'ordinata per BPM e tonalità'}`;
    Automix.renderQueue();
    await decks.A.load(list[0], { force: true }); await decks.B.load(list[1], { force: true });
    showTab('automix');
    Automix.start();
  }
};
// barra sopra la tabella: percorso, sottocartelle, ordine e Automix
function updateLibHeader() {
  const bar = $('#plBar'), p = Playlists.atView(lib.view);
  if (!p) { bar.hidden = true; return; }
  const trail = Playlists.trail(p), kids = Playlists.kids(p), miss = Playlists.missing(p), tr = Playlists.tracks(p), compat = lib.order === 'compat';
  const grp = p.path != null ? (p.dev || 'PC') + ' › Cartelle' : Playlists.group(p) ? (p.dev ? p.dev + ' › ' : '') + Playlists.SRC[p.src] : '';
  const can = p.path == null && !p.dev, wait = compat ? tr.filter(t => !t.a && t.status !== 'errore').length : 0;
  const sorted = !compat && lib.sort.k !== 'idx';
  bar.hidden = false;
  bar.innerHTML = `<div class="crumbs">${grp ? `<span>${escapeHtml(grp)}</span><i>›</i>` : ''}${trail.slice(0, -1).map(n => `<button data-go="${escapeHtml(Playlists.viewOf(n))}">${escapeHtml(n.name)}</button><i>›</i>`).join('')}<b class="plname"${can ? ' title="Doppio clic per rinominare"' : ''}>${escapeHtml(p.name)}</b><span class="hint">${tr.length} brani${miss ? ` · ${miss} non trovati` : ''}</span></div>` +
    `<div class="spacer"></div>` +
    (tr.length > 1 ? `<div class="seg mini" title="La tabella mostra i brani nell'ordine in cui li suona l'Automix"><button data-pla="pl" class="${!compat && !sorted ? 'on' : ''}">${p.folder ? 'Ordine originale' : 'Ordine playlist'}</button><button data-pla="compat" class="${compat ? 'on' : ''}">Per compatibilità</button></div><button data-pla="play" title="Suona i brani dall'1 in poi, nell'ordine che vedi qui sotto">▶ Avvia Automix</button>` : '') +
    (tr.length ? '<button data-pla="queue">+ In coda</button>' : '') +
    (p.dev || p.path != null ? `<button data-pla="copy" title="Crea una copia modificabile tra le tue playlist">Copia tra le mie</button>` : '') +
    (can ? `<button data-pla="del" title="${p.folder && Playlists.own(p) ? 'Elimina la cartella: le playlist dentro restano' : 'I brani restano in libreria'}">Elimina</button>` : '') +
    (kids.length ? `<div class="subs">${kids.map(k => `<button data-go="${escapeHtml(Playlists.viewOf(k))}">${k.folder || Playlists.kids(k).length ? Playlists.IC.fd : Playlists.IC.pl}<span>${escapeHtml(k.name)}</span></button>`).join('')}</div>` : '') +
    (wait ? `<div class="subs hint">${wait} brani ancora in analisi: finiscono in fondo e prendono posto appena pronti</div>` : '');
}
function setLibView(v) {
  if (v !== lib.view && Playlists.atView(v)) { lib.order = 'pl'; lib.sort = { k: 'idx', dir: 1 }; } // ogni playlist si apre nel suo ordine
  lib.view = v;
  const p = Playlists.atView(v);
  if (p) { if (Playlists.editable(p)) Playlists.active = p.id; Analyzer.bump(Playlists.tracks(p)); Playlists.wakeView(p); }
  let b = null; $$('#sideNav [data-lv]').forEach(x => { const on = x.dataset.lv === v; x.classList.toggle('on', on); if (on) b = x; });
  if (b && b.hasAttribute('aria-expanded')) Playlists.renderSide();
  $('#libViewLabel').textContent = p ? (p.folder ? 'Cartella' : 'Playlist') : b ? b.textContent : '';
  updateLibHeader(); renderLibrary();
}

// ======================= Import rekordbox (XML) =======================
// rekordbox: File > Esporta collezione in formato xml. Si abbinano i brani per nome file a quelli in libreria.
const Rekordbox = {
  async importFile(file) {
    const txt = await file.text();
    const doc = new DOMParser().parseFromString(txt, 'application/xml');
    if (doc.querySelector('parsererror') || !doc.querySelector('DJ_PLAYLISTS')) { toast('Questo non sembra un file XML di rekordbox'); return null; }
    const fname = (loc) => { try { return decodeURIComponent((loc || '').split('/').pop()).toLowerCase(); } catch (e) { return (loc || '').split('/').pop().toLowerCase(); } };
    const byName = new Map(); for (const t of lib.tracks) byName.set(t.name.toLowerCase(), t);
    const rbTracks = new Map(); let matched = 0, cues = 0, mem = 0, grids = 0;
    for (const el of doc.querySelectorAll('COLLECTION > TRACK')) {
      const id = el.getAttribute('TrackID'), name = fname(el.getAttribute('Location'));
      const info = { name, title: el.getAttribute('Name') || '', artist: el.getAttribute('Artist') || '', bpm: parseFloat(el.getAttribute('AverageBpm')) || 0, key: el.getAttribute('Tonality') || '' };
      const t = byName.get(name);
      rbTracks.set(id, { info, t });
      if (!t) continue;
      matched++;
      t.rb = info;
      if (info.title && t.title === parseName(t.name).title) t.title = info.title;
      if (info.artist && !t.artist) t.artist = info.artist;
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
const DJImport = {
  // brano di un database: prima per percorso esatto sulla chiavetta (due file possono avere lo stesso nome), poi per nome
  finder() {
    const by = this.byName(), paths = new Map(); for (const t of lib.tracks) for (const d of (t.usb && t.dirs) || []) paths.set((d ? d + '/' : '').toLowerCase() + t.name.toLowerCase(), t);
    return (path, name) => {
      const parts = []; for (const x of String(path || '').replace(/\\/g, '/').split('/')) { if (x === '..') parts.pop(); else if (x && x !== '.') parts.push(x.toLowerCase()); }
      return paths.get(parts.join('/')) || by.get(name);
    };
  },
  key(t, name) { return t ? t.key : 'rb-missing|' + name; },
  base(p) { let n = String(p || '').split(/[\\/]/).pop(); try { n = decodeURIComponent(n); } catch (e) { } return n.toLowerCase(); },
  byName() { const m = new Map(); for (const t of lib.tracks) m.set(t.name.toLowerCase(), t); return m; },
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
          const txt = await f.text();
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
      if (tg) { const ti = tg.getAttribute('Title'), ar = tg.getAttribute('Author'); if (ti && t.title === parseName(t.name).title) t.title = ti; if (ar && !t.artist) t.artist = ar; }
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
    const find = this.finder(), items = new Map(); let n = 0, found = 0, tot = 0;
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
function saveTrackMeta(t) { DB.put('meta', t.key, { bpmMult: t.bpmMult || 1, hot: t.hot || null, cue: t.cue != null ? t.cue : null, grid: t.grid || null }); }
function refreshGrid(t) { for (const d of [decks.A, decks.B]) if (d.track === t && t.a) { d.a = gridView(t); d.renderOverview(); updateDeckUI(d); } }
// ---------- Engine DJ (Denon): database m.db (SQLite) letto direttamente, senza librerie ----------
// Lettore SQLite minimo in sola lettura: pagine b-tree delle tabelle, record, pagine di overflow.
const SQLiteRO = {
  open(buf) {
    const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength);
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
    db.record = (p) => {
      const pd = new DataView(p.buffer, p.byteOffset, p.byteLength); let [hl, i] = SQLiteRO.vi(p, 0); const types = [];
      while (i < hl) { const r = SQLiteRO.vi(p, i); types.push(r[0]); i = r[1]; }
      let o = hl; const vals = [];
      for (const t of types) {
        if (t === 0) vals.push(null);
        else if (t >= 1 && t <= 6) { const n = [0, 1, 2, 3, 4, 6, 8][t]; let v = 0; for (let k = 0; k < n; k++) v = v * 256 + p[o + k]; if (p[o] & 128) v -= 2 ** (8 * n); vals.push(v); o += n; }
        else if (t === 7) { vals.push(pd.getFloat64(o)); o += 8; }
        else if (t === 8 || t === 9) vals.push(t - 8);
        else if (t >= 12 && t % 2 === 0) { const n = (t - 12) / 2; vals.push(p.slice(o, o + n)); o += n; }
        else if (t >= 13) { const n = (t - 13) / 2; vals.push(dec.decode(p.subarray(o, o + n))); o += n; }
      }
      return vals;
    };
    db.rows = (root) => {
      const out = [], stack = [root];
      while (stack.length) {
        const pg = stack.pop(), base = (pg - 1) * ps, h = base + (pg === 1 ? 100 : 0), type = b[h], n = dv.getUint16(h + 3);
        if (type === 5) { const kids = []; for (let c = 0; c < n; c++) kids.push(dv.getUint32(base + dv.getUint16(h + 12 + c * 2))); kids.push(dv.getUint32(h + 8)); for (let k = kids.length - 1; k >= 0; k--) stack.push(kids[k]); }
        else if (type === 13) for (let c = 0; c < n; c++) { let i = base + dv.getUint16(h + 8 + c * 2); const [P, i1] = db.varint(i); const [rowid, i2] = db.varint(i1); out.push({ rowid, v: db.record(db.payload(i2, P)) }); }
      }
      return out;
    };
    db.tables = {};
    for (const r of db.rows(1)) { const [type, name, , root, sql] = r.v; if (type === 'table' && sql) db.tables[name.toLowerCase()] = { root, cols: SQLiteRO.cols(sql) }; }
    // righe come oggetti {colonna: valore}; INTEGER PRIMARY KEY = rowid
    db.select = (name) => {
      const t = db.tables[name.toLowerCase()]; if (!t) return null;
      return db.rows(t.root).map(r => { const o = {}; t.cols.forEach((c, k) => { o[c.name] = c.rowid ? r.rowid : (k < r.v.length ? r.v[k] : null); }); return o; });
    };
    return db;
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
  async importFile(file, dev = '') {
    const db = SQLiteRO.open(await file.arrayBuffer());
    const tracks = db.select('Track'); if (!tracks) throw new Error('nessuna tabella Track');
    const perf = new Map(); for (const p of db.select('PerformanceData') || []) perf.set(p.trackId, p);
    const find = DJImport.finder(), eng = new Map(), orig = new Map(); let matched = 0, cues = 0, grids = 0;
    for (const r of tracks) {
      const name = DJImport.base(r.filename || r.path), t = find('Engine Library/' + (r.path || ''), name), key = DJImport.key(t, name); eng.set(r.id, key);
      if (r.originDatabaseUuid) orig.set(r.originDatabaseUuid + '|' + r.originTrackId, key);
      if (!t) continue; matched++;
      if (r.title && t.title === parseName(t.name).title) t.title = r.title; if (r.artist && !t.artist) t.artist = r.artist;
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


const Analyzer = {
  q: [], busy: 0, worker: null, cb: new Map(), seq: 1, max: Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)),
  init() {
    try {
      const src = $('#analysis-src').textContent;
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      this.workers = [];
      for (let i = 0; i < this.max; i++) {
        const w = new Worker(url);
        w.onmessage = (e) => { const c = this.cb.get(e.data.id); this.cb.delete(e.data.id); c && c(e.data); };
        this.workers.push(w);
      }
    } catch (e) { console.warn('Worker non disponibile, analisi nel thread principale', e); this.workers = null; }
  },
  enqueue(t) { t.status = 'in coda'; if (!this.q.includes(t)) this.q.push(t); renderRow(t); this.pump(); },
  // prima i brani che servono subito: sul deck, in coda all'Automix, nella playlist aperta
  bump(list) {
    const want = (Array.isArray(list) ? list : [list]).filter(t => t && !t.a && this.q.includes(t));
    if (!want.length) return;
    const s = new Set(want); this.q = want.concat(this.q.filter(t => !s.has(t)));
  },
  // mentre si suona si lascia un core libero all'audio; a deck fermi si usano tutti i worker
  slots() { return (decks.A && decks.A.playing) || (decks.B && decks.B.playing) ? Math.max(1, this.max - 1) : this.max; },
  pump() {
    updateAnaStatus();
    const free = (this.workers || [0]).map((_, i) => i).filter(i => !(this.used || (this.used = new Set())).has(i));
    while (this.busy < this.slots() && this.q.length && free.length) {
      const t = this.q.shift(), slot = free.shift(); this.busy++; this.used.add(slot);
      this.run(t, slot).finally(() => { this.busy--; this.used.delete(slot); this.pump(); });
    }
  },
  // decodifica per l'analisi a 11 kHz (l'analisi lavora comunque a 11 kHz): 4 volte meno memoria e niente
  // ricampionamento nel worker. Se il brano è già decodificato per un deck si riusa quello.
  async decode(t) {
    if (bufferCache.has(t.id)) return bufferCache.get(t.id);
    const ab = await t.file.arrayBuffer();
    for (const sr of [11025, 22050]) {
      try { const oc = new OfflineAudioContext(1, 1, sr); return await oc.decodeAudioData(ab.slice(0)); } catch (e) { }
    }
    return await audio().decodeAudioData(ab);
  },
  async run(t, slot) {
    t.status = 'analisi…'; renderRow(t);
    try {
      const buf = await this.decode(t);
      const n = buf.length, mono = new Float32Array(n);
      for (let c = 0; c < buf.numberOfChannels; c++) { const d = buf.getChannelData(c); for (let i = 0; i < n; i++) mono[i] += d[i]; }
      if (buf.numberOfChannels > 1) for (let i = 0; i < n; i++) mono[i] /= buf.numberOfChannels;
      const opts = { minBpm: +$('#bpmRange').value };
      let r;
      if (this.workers) {
        r = await new Promise((res, rej) => { const id = this.seq++; this.cb.set(id, (d) => d.error ? rej(new Error(d.error)) : res(d.result)); this.workers[slot % this.workers.length].postMessage({ id, mono, sr: buf.sampleRate, opts }, [mono.buffer]); });
      } else { await new Promise(r => setTimeout(r, 10)); r = A.analyze(mono, buf.sampleRate, opts); }
      r.minBpm = opts.minBpm;
      t.a = r; t.status = 'pronto';
      DB.put('ana', t.key, r);
      for (const d of [decks.A, decks.B]) if (d.track === t) { d.a = gridView(t); d.renderOverview(); updateDeckUI(d); }
    } catch (e) { console.error(e); t.status = 'errore'; }
    this._done = (this._done || 0) + 1; renderRow(t); Playlists.reorderSoon(); updateCounts(); Mashup.refreshIfFollowing();
  }
};
function updateAnaStatus() {
  const pend = Analyzer.q.length + Analyzer.busy;
  $('#anaStatus').textContent = pend ? `Analisi: ${pend} in corso` : 'Analisi: completata';
  // linea sottile sotto l'intestazione: avanzamento del gruppo di brani in analisi, poi sparisce
  if (pend > (Analyzer._tot || 0) - (Analyzer._done || 0)) Analyzer._tot = (Analyzer._done || 0) + pend;
  const bar = $('#anaBar');
  if (bar) {
    const tot = Analyzer._tot || 0, f = tot ? 1 - pend / tot : 1;
    bar.style.setProperty('--f', f.toFixed(3)); bar.classList.toggle('on', pend > 0);
    if (!pend) { Analyzer._tot = 0; Analyzer._done = 0; }
  }
}
function updateCounts() { $('#libcount').textContent = lib.tracks.length + ' brani'; $('#emptyLib').hidden = lib.tracks.length > 0; updateAnaStatus(); }

function libFiltered() {
  const q = lib.q.trim().toLowerCase();
  let arr = lib.tracks.slice();
  const view = lib.view || 'all';
  const plv = Playlists.atView(view); lib.pos = null;
  if (plv) arr = Playlists.shown(plv);
  if (view === 'played') arr = arr.filter(t => Automix.played.has(t.id) || t.wasPlayed);
  if (view === 'usb') arr = arr.filter(t => t.usb);
  if (view === 'A' || view === 'B') {
    const d = decks[view];
    if (d && d.track && d.track.a) {
      // consigli per il prossimo brano: stesso punteggio della coda Automix (tempo che sale a piccoli passi, tonalità, energia)
      const sc = new Map(arr.filter(t => t.a && t !== d.track).map(t => [t.id, Automix.pairScore(d.track, t, 0)]));
      arr = arr.filter(t => sc.has(t.id));
      if (!q && lib.sort.k === 'idx') return arr.sort((x, y) => sc.get(y.id) - sc.get(x.id));
    } else arr = [];
  }
  if (q) {
    arr = arr.filter(t => {
      const s = (t.title + ' ' + t.artist + ' ' + t.name).toLowerCase();
      if (s.includes(q)) return true;
      if (t.a) {
        if ((t.a.key.camelot.toLowerCase() === q) || t.a.key.name.toLowerCase() === q) return true;
        const bq = parseFloat(q); if (!isNaN(bq) && Math.abs(trackBpm(t) - bq) < 1.5) return true;
      }
      return false;
    });
  }
  const { k, dir } = lib.sort;
  if (plv) return arr; // già nell'ordine scelto (Playlists.shown)
  return sortTracks(arr, k, dir);
}
function sortTracks(arr, k, dir) {
  const val = (t) => k === 'idx' ? t.id : k === 'title' ? t.title.toLowerCase() : k === 'artist' ? t.artist.toLowerCase() : k === 'bpm' ? trackBpm(t) : k === 'key' ? (t.a ? t.a.key.camelotNum * 2 + (t.a.key.camelotLetter === 'B' ? 1 : 0) : 99) : k === 'energy' ? (t.a ? t.a.energy : 0) : (t.a ? t.a.duration : 0);
  arr.sort((x, y) => { const a = val(x), b = val(y); return (a < b ? -1 : a > b ? 1 : 0) * dir; });
  return arr;
}
function rowHtml(t) {
  const a = t.a;
  const st = t.status === 'pronto' ? '' : `<span class="status ${t.status === 'errore' ? 'err' : ''}">${t.status}</span>`;
  return `<td class="num">${lib.pos && lib.pos.get(t.id) || t.id}</td><td title="${escapeHtml(t.name)}">${escapeHtml(t.title)} ${st}</td><td>${escapeHtml(t.artist)}</td>` +
    `<td class="num">${a ? trackBpm(t).toFixed(1) : '--'}</td><td>${a ? keyChip(a.key.camelotNum, a.key.camelotLetter) : '--'}</td>` +
    `<td class="num">${a ? a.energy : '--'}</td><td class="num">${a ? fmtDur(a.duration) : '--'}</td>` +
    `<td class="act"><button data-act="A">A</button> <button data-act="B">B</button> <button data-act="Q" title="Aggiungi alla scaletta Automix">+Q</button> <button data-act="M" title="Mostra con quali brani si abbina meglio (BPM e tonalità)">Abbina</button> ${Playlists.editable(Playlists.atView(lib.view)) ? '<button data-act="up" title="Sposta su">↑</button> <button data-act="down" title="Sposta giù">↓</button> <button data-act="PX" title="Togli dalla playlist">−</button>' : '<button data-act="P" title="Aggiungi alla playlist attiva (o trascina il brano su una playlist)">+P</button> <button data-act="X" title="Togli dalla libreria">✕</button>'}</td>`;
}
function renderLibrary() {
  const body = $('#libBody'); body.innerHTML = '';
  const frag = document.createDocumentFragment();
  let k = 0;
  for (const t of libFiltered()) {
    const tr = document.createElement('tr'); tr.className = k < 24 ? 'trk in' : 'trk'; if (k < 24) tr.style.animationDelay = (k * 14) + 'ms'; k++; tr.dataset.id = t.id; tr.draggable = true; tr.innerHTML = rowHtml(t);
    if (lib.sel === t) tr.classList.add('sel');
    frag.appendChild(tr);
  }
  body.appendChild(frag); renderLibraryMarks(); updateCounts();
}
function renderRow(t) { const tr = $(`#libBody tr[data-id="${t.id}"]`); if (tr) { tr.innerHTML = rowHtml(t); } if (lib.sel === t) Info.render(t); }
function renderLibraryMarks() {
  $$('#libBody tr').forEach(tr => {
    const id = +tr.dataset.id;
    tr.classList.toggle('playingA', !!(decks.A && decks.A.track && decks.A.track.id === id));
    tr.classList.toggle('playingB', !!(decks.B && decks.B.track && decks.B.track.id === id));
    tr.classList.toggle('sel', !!(lib.sel && lib.sel.id === id));
  });
}
const byId = (id) => lib.tracks.find(t => t.id === +id);

// ======================= Mashup =======================
const Mashup = {
  following: true, base: null,
  show(t) { this.base = t; this.render(); },
  refreshIfFollowing() { if (this.base && !$('#tab-mashup').hidden) this.render(); },
  render() {
    if (!PLAN.has('mashup')) { $('#mashHead').textContent = 'I suggerimenti mashup fanno parte del piano Pro.'; return; }
    const t = this.base || (focusDeck && focusDeck.track) || (decks.A.track) || null, head = $('#mashHead'), list = $('#mashList');
    list.innerHTML = '';
    if (!t) return;
    if (!t.a) { head.innerHTML = `<b>${escapeHtml(t.title)}</b>: analisi in corso…`; return; }
    const bv = trackView(t);
    head.innerHTML = `<div class="mhead">Abbinamenti per <b>${escapeHtml(t.title)}</b><br><span class="mdata">${bv.bpm.toFixed(1)} BPM · ${keyChip(bv.key.camelotNum, bv.key.camelotLetter)} ${bv.key.name}</span></div>`;
    const res = [];
    for (const o of lib.tracks) {
      if (o === t || !o.a) continue;
      const c = compat(bv, trackView(o));
      const type = c.key.s >= 0.85 && c.bpmDiff <= 0.03 ? 'mashup' : c.key.s > 0 && c.bpmDiff <= 0.08 ? 'armonico' : 'creativo';
      res.push({ o, c, type });
    }
    res.sort((x, y) => y.c.score - x.c.score);
    const n = { all: res.length, mashup: 0, armonico: 0, creativo: 0 }; res.forEach(r => n[r.type]++);
    const LBL = { all: 'Tutti', mashup: 'Mashup', armonico: 'Armonico', creativo: 'Creativo' };
    const EXPL = { all: 'Dal più compatibile. Il numero è la % di compatibilità.',
      mashup: 'Si suonano uno sopra l\'altro.',
      armonico: 'Transizione pulita, senza stonature.',
      creativo: 'BPM o tonalità lontani: switch a effetto.' };
    const f = this.filter || 'all';
    const seg = document.createElement('div'); seg.className = 'seg mfilter';
    seg.innerHTML = ['all', 'mashup', 'armonico', 'creativo'].map(k => `<button data-mf="${k}" class="${k === f ? 'on' : ''}">${LBL[k]} <small>${n[k]}</small></button>`).join('');
    seg.onclick = (e) => { const b = e.target.closest('[data-mf]'); if (!b) return; this.filter = b.dataset.mf; this.render(); };
    list.appendChild(seg);
    const ex = document.createElement('div'); ex.className = 'hint mexpl'; ex.innerHTML = EXPL[f]; list.appendChild(ex);
    if (!res.length) { list.insertAdjacentHTML('beforeend', '<div class="hint">Aggiungi altri brani alla libreria per vedere gli abbinamenti.</div>'); return; }
    const shown = res.filter(r => f === 'all' || r.type === f);
    if (!shown.length) list.insertAdjacentHTML('beforeend', `<div class="hint">Nessun brano di tipo ${LBL[f]} per questo brano. Prova un altro filtro.</div>`);
    const TAG = { mashup: '<span class="tag m">MASHUP</span>', armonico: '<span class="tag t">ARMONICO</span>', creativo: '<span class="tag e">CREATIVO</span>' };
    for (const { o, c, type } of shown.slice(0, 60)) {
      const pct = Math.round(c.score * 100);
      const pctBpm = ((c.ratio - 1) * 100);
      const bpmTxt = `${trackBpm(o).toFixed(1)} BPM${c.mult !== 1 ? (c.mult > 1 ? ' (doppio)' : ' (metà)') : ''}`;
      const diffTxt = Math.abs(pctBpm) < 0.5 ? 'stesso tempo' : `${pctBpm > 0 ? '+' : ''}${pctBpm.toFixed(1)}% di tempo`;
      const eff = c.shift ? ` → effettiva ${keyChip(c.effNum, o.a.key.camelotLetter)}` : '';
      const why = type === 'mashup' ? 'Sovrapponibili: stesso tempo, tonalità che non stona.' : type === 'armonico' ? 'Transizione pulita: tonalità compatibile, tempo vicino.' : 'Mix con switch a effetto: ' + (c.bpmDiff > 0.08 ? 'tempo lontano' : '') + (c.bpmDiff > 0.08 && c.key.s === 0 ? ' e ' : '') + (c.key.s === 0 ? 'tonalità che stonerebbe' : '') + '.';
      const div = document.createElement('div'); div.className = 'sug';
      div.innerHTML = `<div class="score" title="Compatibilità" style="background:${pct > 85 ? '#123d2a' : pct > 70 ? '#2c2a10' : '#262b38'}">${pct}<small>%</small></div>` +
        `<div class="t"><div><b>${escapeHtml(o.title)}</b> ${TAG[type]}</div>` +
        `<div class="mdata">${bpmTxt} · ${diffTxt} · ${keyChip(o.a.key.camelotNum, o.a.key.camelotLetter)} ${escapeHtml(o.a.key.name)}${eff} · ${c.key.label}</div>` +
        `<div class="why">${why}</div></div>` +
        `<button data-try="${o.id}" title="Carica i due brani sincronizzati, allineati sulle frasi">Prova</button><button data-q="${o.id}" title="Aggiungi alla scaletta">+Q</button>`;
      list.appendChild(div);
    }
  },
  async tryPair(baseT, otherT) {
    resumeAudio();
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
    toast('Mashup in prova: bassi di B tagliati, entrambi a ' + A_.a.bpm.toFixed(1) + ' BPM');
  }
};

// ======================= Info brano =======================
const Info = {
  render(t) {
    const el = $('#infoBody');
    if (!t) { el.textContent = 'Seleziona un brano.'; return; }
    if (!t.a) { el.innerHTML = `<b>${escapeHtml(t.title)}</b><br>${t.status}`; return; }
    const a = gridView(t);
    const ph = a.phrases.map(p => `<span title="battuta ${Math.floor(p.beat / 4) + 1}" style="display:inline-block;width:10px;height:${8 + p.rel * 30}px;margin-right:2px;vertical-align:bottom;background:${p.low > 0.7 ? '#1f6fe0' : '#445'}"></span>`).join('');
    el.innerHTML = `<div><b>${escapeHtml(t.title)}</b><br><span class="hint">${escapeHtml(t.artist)} · ${escapeHtml(t.name)}</span></div>
      <div class="grid2" style="margin-top:8px">
      <span class="hint">BPM</span><span><b>${a.bpm.toFixed(2)}</b> <button data-mult="0.5">÷2</button> <button data-mult="2">×2</button> <button data-mult="1">originale</button></span>
      <span class="hint">Tonalità</span><span>${keyChip(a.key.camelotNum, a.key.camelotLetter)} ${a.key.name} <span class="hint">(affidabilità ${Math.round(a.key.confidence * 100)}%)</span></span>
      <span class="hint">Energia</span><span>${a.energy}/10</span>
      <span class="hint">Primo beat</span><span>${a.firstBeat.toFixed(3)} s · downbeat sul beat ${a.barOffset + 1}</span>
      <span class="hint">Intro</span><span>fino alla battuta ${Math.floor(a.introEnd / 4) + 1}</span>
      <span class="hint">Outro</span><span>dalla battuta ${Math.floor(a.outroStart / 4) + 1}</span>
      </div>
      <div class="hint" style="margin-top:8px">Struttura (blocchi da 8 battute, blu = con bassi pieni)</div><div style="height:40px;display:flex;align-items:flex-end;overflow:hidden">${ph}</div>`;
  }
};

// ======================= Automix =======================
// Regole (decise con l'utente):
// - il brano nuovo suona SEMPRE al suo BPM originale: il drop non è mai rallentato o accelerato;
// - è il brano in uscita ad adattarsi, solo per poco, e torna al suo BPM appena esce;
// - con BPM molto diversi niente tempo tirato: switch con loop, vinyl, scratch, echo…;
// - tipo di switch casuale (mai due uguali di fila) oppure fisso, scelto dall'utente.
const FX = [
  { id: 'bassswap', name: 'Bass swap', kind: 'blend', beats: 0, desc: 'Blend lungo con scambio dei bassi' },
  { id: 'xfilter', name: 'Filtri incrociati', kind: 'blend', beats: 0, desc: 'Il nuovo si apre dal passa-basso, il vecchio sale col passa-alto' },
  { id: 'eqblend', name: 'EQ a tre bande', kind: 'blend', beats: 0, desc: 'Alti, medi e bassi passano uno alla volta' },
  { id: 'vocalswap', name: 'Scambio voce', kind: 'blend', beats: 0, desc: 'Con gli stems le due voci non si sovrappongono' },
  { id: 'breakdown', name: 'Blend nel break', kind: 'blend', beats: 0, desc: 'Dissolvenza morbida nel tratto senza bassi' },
  { id: 'looproll', name: 'Loop out 4→2', kind: 'fx', beats: 0, desc: 'Il vecchio va in loop da 4 e poi da 2 beat, filtri incrociati, poi via il loop' },
  { id: 'roll', name: 'Beat roll', kind: 'fx', beats: 4, desc: 'Loop sempre più corti: 1/2, 1/4, 1/8, 1/16' },
  { id: 'echo', name: 'Echo out', kind: 'fx', beats: 2, desc: 'Eco a tempo che sfuma' },
  { id: 'brake', name: 'Vinyl brake', kind: 'fx', beats: 1, desc: 'Frenata del piatto' },
  { id: 'tapestop', name: 'Tape stop', kind: 'fx', beats: 2, desc: 'Il nastro rallenta fino a fermarsi' },
  { id: 'backspin', name: 'Backspin', kind: 'fx', beats: 1, desc: 'Il disco gira all\'indietro' },
  { id: 'scratch', name: 'Scratch', kind: 'fx', beats: 2, desc: 'Baby scratch sull\'ultimo beat' },
  { id: 'filter', name: 'Filter sweep', kind: 'fx', beats: 8, desc: 'Passa-alto che sale per 2 battute' },
  { id: 'reverb', name: 'Reverb wash', kind: 'fx', beats: 2, desc: 'Coda di riverbero sul vecchio brano' },
  { id: 'slam', name: 'Taglio sul drop', kind: 'fx', beats: 0, desc: 'Il vecchio finisce la frase, il nuovo entra di colpo sul suo drop (stile trap e reggaeton)' },
  { id: 'silence', name: 'Pausa e drop', kind: 'fx', beats: 2, desc: 'Il vecchio si chiude e si ferma per un beat, poi il drop del nuovo esplode' }
];
const fxById = (id) => FX.find(f => f.id === id);
const STYLE_NAMES = Object.fromEntries(FX.map(f => [f.id, f.name]));
const RANDOM_POOLS = {
  near: ['bassswap', 'eqblend', 'eqblend', 'vocalswap', 'xfilter', 'breakdown', 'looproll', 'looproll', 'roll', 'echo', 'filter'],      // BPM entro l'8%
  mid: ['looproll', 'looproll', 'echo', 'brake', 'scratch', 'roll', 'tapestop', 'reverb'],                      // 8-20%
  far: ['brake', 'scratch', 'backspin', 'echo', 'tapestop', 'roll', 'reverb', 'brake', 'scratch', 'silence', 'slam']               // oltre il 20%
};
// set "veloce" (trap, reggaeton, hip hop): come nei set latini/open format, tagli corti e drop secchi, blend brevi.
// Pesi presi dal set di riferimento (Maloney, hip hop/baile funk, misurato sul segnale): ~55% dei cambi = bassi del vecchio
// tolti per 1-4 battute e nuovo pieno sull'1 della frase ("Taglio sul drop"), ~15% = 1 beat di silenzio prima del drop,
// filtri e blend lunghi rari, effetti "da computer" quasi mai.
const FAST_POOLS = {
  near: ['slam', 'slam', 'slam', 'slam', 'slam', 'silence', 'silence', 'looproll', 'looproll', 'filter', 'bassswap', 'echo', 'eqblend', 'backspin', 'vocalswap'],
  mid: ['slam', 'silence', 'echo', 'looproll', 'backspin', 'brake', 'scratch', 'roll'],
  far: ['silence', 'slam', 'echo', 'brake', 'backspin', 'scratch', 'tapestop']
};
// stili senza blend lungo: si usano quando le tonalità si scontrano
const CUT_STYLES = ['slam', 'silence', 'echo', 'looproll', 'backspin', 'brake', 'roll', 'scratch', 'filter', 'reverb'];
const Automix = {
  fxChoice: 'looproll', oneShot: false, lastStyle: null,
  on: false, queue: [], lead: null, plan: null, trans: null, timer: null, played: new Set(), firstMix: false,
  get L() { const v = $('#amLen').value; return v === 'auto' ? 'auto' : +v; },
  // drop del brano guardando i bassi nella wave: la prima battuta in cui i bassi entrano pieni (e prima erano bassi),
  // vicino alla fine dell'intro stimata a frasi. Precisione al beat (allineato alla battuta).
  dropOf(b) {
    if (b._drop != null) return b._drop;
    const base = b.introEnd < b.nBeats * 0.5 ? b.introEnd : b.mixIn, lb = b.lowBeats;
    if (!lb || lb.length < 32) return (b._drop = base);
    const srt = Array.from(lb).sort((x, y) => x - y), hi = srt[Math.floor(srt.length * 0.75)] || 1;
    const from = Math.max(b.mixIn + 4, base - 32), to = Math.min(b.nBeats - 9, base + 32);
    let best = base, bestS = -1;
    for (let k = b.barOffset + Math.ceil((from - b.barOffset) / 4) * 4; k <= to; k += 4) {
      let aft = 0, bef = 0; for (let j = 0; j < 8; j++) aft += lb[k + j]; aft /= 8; for (let j = 1; j <= 4; j++) bef += lb[k - j]; bef /= 4;
      if (aft < hi * 0.75 || bef > aft * 0.6) continue;
      const s = (aft - bef) / hi - Math.abs(k - base) / 96 + (((k - b.phraseOffset) % 16 + 16) % 16 === 0 ? 0.15 : 0);
      if (s > bestS) { bestS = s; best = k; }
    }
    return (b._drop = best);
  },
  // quanti beat dura il blend: 32 se i brani si sposano bene e c'è spazio, 16 di solito, 8 se c'è poco tempo o poco feeling
  autoLen(O, I, p) {
    const a = O.a, b = I.a, drop = p.drop;
    let L = p.keyS >= 0.8 && p.diff <= 0.03 ? 32 : p.keyS >= 0.4 && p.diff <= 0.06 ? 16 : 8;
    // set veloce: cambi corti come nel set di riferimento (blend lunghi rari): 16 beat solo se tutto combacia, altrimenti 8
    if (p.pace === 'fast') L = p.keyS >= 0.8 && p.diff <= 0.03 ? Math.min(L, 16) : 8;
    const intro = drop - b.mixIn; // il blend ideale finisce sul drop del nuovo: serve intro sufficiente
    while (L > 8 && intro < L) L /= 2;
    return L;
  },
  add(t) { if (!t) return; this.queue.push(t); Analyzer.bump(t); this.renderQueue(); if (this.on && !this.plan && !this.trans) this.prepareNext(); },
  addMany(list) { list.forEach(t => this.queue.push(t)); this.renderQueue(); if (this.on && !this.plan && !this.trans) this.prepareNext(); },
  remove(i) { this.queue.splice(i, 1); this.renderQueue(); },
  move(i, d) { const j = i + d; if (j < 0 || j >= this.queue.length) return; [this.queue[i], this.queue[j]] = [this.queue[j], this.queue[i]]; this.renderQueue(); },
  clear() { this.queue = []; this.renderQueue(); },
  // quanto "t" sta bene dopo "cur" (coda Automix, consigli in libreria). Il tempo segue il set di riferimento (Maloney):
  // resta fermo a lungo o SALE a piccoli passi (+1…+3% a cambio, mai giù), il salto grosso solo a metà/doppio tempo quando
  // si è già in alto (194 → 102). Modalità "Scala BPM" = quella curva; nelle altre il tempo vicino conta, ma scendere pesa un po'.
  tempoFit(cur, t, mode) {
    const cb = trackBpm(cur), tr = bestTempoRatio(trackBpm(t), cb), step = tr.r - 1; // > 0: il nuovo è più veloce
    if (mode === 'climb') {
      const g = this.genreOf(cur.a);
      // reggaeton: il set di riferimento non sale a scala, suona i brani al loro BPM e salta anche di molto: il tempo conta poco
      if (g === 'reggaeton') return Math.max(0.45, 1 - Math.abs(step) / 0.25);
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
  moodFit(a, b) {
    const x = this.moodOf(a), y = this.moodOf(b); if (!x || !y) return 0.5;
    return 1 - Math.min(1, Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]) / 0.3);
  },
  pairScore(cur, t, step, modeOver) {
    const cv = trackView(cur), c = compat(cv, trackView(t));
    const mode = modeOver || ($('#amEnergy') || { value: 'keep' }).value;
    const de = t.a.energy - cv.energy;
    const want = mode === 'up' ? 1 : mode === 'down' ? -1 : mode === 'wave' ? ((step % 6) < 3 ? 1 : -1) : 0;
    const eFit = 1 - Math.min(1, Math.abs(de - want) / 3);
    // nel set di riferimento conta prima il tempo, poi la tonalità (uguale o vicina, ma non obbligatoria)
    return 0.3 * c.key.s + 0.45 * this.tempoFit(cur, t, mode) + 0.1 * eFit + 0.15 * this.moodFit(cur.a, t.a);
  },
  // come una coda di Spotify: uno a caso tra i 5 più adatti (BPM simile prima di tutto)
  pickNext(cur, exclude, pool) {
    let cands = (pool || lib.tracks).filter(t => t.a && !exclude.has(t.id));
    // come Spotify: se ha suonato tutto, ricomincia dai brani suonati (tranne quello in onda)
    if (!cands.length) return null;
    if (!cur || !cur.a) return cands[Math.floor(Math.random() * cands.length)];
    // prima i brani con BPM simile (entro l'8%, anche metà/doppio), poi il resto
    const climb = ($('#amEnergy') || {}).value === 'climb';
    const g = this.genreOf(cur.a), rng = !climb || g === 'club' ? [-0.08, 0.08] : g === 'reggaeton' ? [-0.25, 0.25] : g === 'trap' ? [-0.005, 0.04] : [-0.01, 0.06];
    const near = cands.filter(t => { const r = bestTempoRatio(trackBpm(t), trackBpm(cur)).r - 1; return r >= rng[0] && r <= rng[1]; });
    if (near.length >= 1) cands = near;
    // scala finita (nessun brano un filo più veloce): si riparte dal tempo più vicino, come un DJ che "resetta" la scala
    const sm = climb && !near.length ? 'keep' : null;
    const sc = cands.map(t => ({ t, s: this.pairScore(cur, t, 0, sm) })).sort((x, y) => y.s - x.s).slice(0, 5);
    const tot = sc.reduce((a, x) => a + x.s * x.s, 0); let r = Math.random() * tot;
    for (const x of sc) { r -= x.s * x.s; if (r <= 0) return x.t; }
    return sc[0].t;
  },
  // ordina una lista di brani per compatibilità a partire da "start"
  orderByCompat(list, start) {
    const rest = list.filter(t => t.a), out = [];
    let cur = start && start.a ? start : rest.shift();
    if (cur && !start) out.push(cur);
    while (rest.length) {
      let bi = 0, bs = -1;
      rest.forEach((t, i) => { const s = this.pairScore(cur, t, out.length); if (s > bs) { bs = s; bi = i; } });
      cur = rest.splice(bi, 1)[0]; out.push(cur);
    }
    return out.concat(list.filter(t => !t.a));
  },
  fill() {
    const used = new Set(this.queue.map(t => t.id));
    for (const d of [decks.A, decks.B]) if (d.track) used.add(d.track.id);
    let cur = this.queue[this.queue.length - 1] || (this.lead && this.lead.track) || decks.A.track || decks.B.track || lib.sel;
    let n = 0;
    while (n < 20) { const nx = this.pickNext(cur, used); if (!nx) break; this.queue.push(nx); used.add(nx.id); cur = nx; n++; }
    this.renderQueue(); toast(n ? `In coda: ${this.queue.length} brani` : 'Nessun altro brano analizzato in libreria');
  },
  renderQueue() {
    const el = $('#queue'); el.innerHTML = '';
    if (this.queueSource) { const h = document.createElement('div'); h.className = 'hint'; h.textContent = this.queueSource; el.appendChild(h); }
    this.queue.forEach((t, i) => {
      const d = document.createElement('div'); d.className = 'qitem';
      const k = t.a ? keyChip(t.a.key.camelotNum, t.a.key.camelotLetter) : '';
      d.innerHTML = `<span class="n">${i + 1}</span><span class="t">${escapeHtml(t.title)} <span class="hint">${t.a ? trackBpm(t).toFixed(1) : '--'}</span></span>${k}<button class="entry" data-qe="${i}" title="Ingresso del brano">${ENTRY_NAMES[t.entry || 'auto']}</button><button data-qa="up" data-i="${i}">↑</button><button data-qa="down" data-i="${i}">↓</button><button data-qa="rm" data-i="${i}">✕</button>`;
      el.appendChild(d);
    });
  },
  async start() {
    if (!requirePro('automix')) return;
    resumeAudio();
    // prepara gli stems per lo switch "Scambio voce" (si collegano subito, non a metà mix)
    if (['random', 'vocalswap'].includes($('#amSwitch').value)) Stems.init().then(ok => { if (ok) Stems.attach(decks.A.ch); });
    const A_ = decks.A, B_ = decks.B;
    let lead = null, next = null;
    if (A_.playing || B_.playing) {
      lead = A_.playing && B_.playing ? (A_.ch.fader.gain.value >= B_.ch.fader.gain.value ? A_ : B_) : (A_.playing ? A_ : B_);
      if (lead.other.track && !lead.other.playing) next = lead.other.track;
    } else if (A_.track || B_.track) {
      lead = A_.track ? A_ : B_;
      if (lead.other.track) next = lead.other.track;
    } else {
      const t = this.queue.shift() || this.pickNext(null, new Set());
      if (!t) { toast('Carica dei brani nella libreria prima di avviare l\'Automix'); return; }
      this.renderQueue();
      await A_.load(t, { force: true }); lead = A_;
    }
    if (!lead.a) { toast('Il brano non è ancora analizzato, riprova tra qualche secondo'); return; }
    this.on = true; this.oneShot = false; this.firstMix = true; $('#amToggle').textContent = 'Ferma Automix'; $('#amToggle').classList.add('on');
    for (const id of ['A', 'B']) { mixerSet(id, 'low', 0); mixerSet(id, 'filter', 0); mixerSet(id, 'fader', 0.85); }
    setXfader(0.5);
    lead.syncOn = false; lead.ch.resetAuto(); lead.other.ch.resetAuto();
    if (!lead.playing) { if (lead.pausedPos < 0.05) lead.pausedPos = Math.max(0, lead.posOfBeat(lead.a.mixIn)); lead.play(ctx.currentTime + 0.05); }
    lead.other.stop();
    this.lead = lead; this.played.add(lead.track.id); lead._amFrom = lead.beatOf(lead.playing ? lead.pos : lead.pausedPos);
    await this.prepareNext(next);
    clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50);
  },
  stop() {
    this.on = false; this.oneShot = false; clearInterval(this.timer); this.timer = null;
    $('#amToggle').textContent = 'Avvia Automix'; $('#amToggle').classList.remove('on');
    for (const d of [decks.A, decks.B]) { d.ch.resetAuto(); if (d.playing && d.segs.length > 1) { d.rateNow = d.rate; d.setRate(d.rate); } }
    if (this.trans) { this.trans.O.stop(); this.trans.O.rateNow = 1; this.trans.O.setRate(1); this.trans = null; }
    this.plan = null; amIdle('Automix spento');
  },
  async prepareNext(preloaded) {
    this.plan = null;
    const O = this.lead; if (!O || !O.a) return;
    const I = O.other;
    let t = preloaded || null;
    const full = $('#amAuto').checked;
    if (!t && !full) {
      // Automix parziale: niente caricamenti automatici, mixa solo verso il brano che carichi tu sull'altro deck
      if (I.track && I.buffer && I.track !== O.track && I.track !== this.lastOut) t = I.track;
      else { this.status('Automix parziale: carica tu il prossimo brano sul deck ' + I.id + ', poi la transizione la fa da solo.'); return; }
    }
    if (!t) {
      t = this.queue[0];
      if (t) { this.queue.shift(); this.renderQueue(); }
      else t = this.pickNext(O.track, new Set([...this.played, O.track.id]));
    }
    if (!t) { this.status('Nessun altro brano da mixare: questo resta in onda fino alla fine. Aggiungi brani in coda per continuare.'); return; }
    if (!t.a) { this.status('Il prossimo brano è ancora in analisi…'); this.queue.unshift(t); setTimeout(() => this.on && !this.plan && !this.trans && this.prepareNext(), 1500); return; }
    if (!(I.track === t && I.buffer)) { this._loading = true; let ok = false; try { ok = await I.load(t, { force: true }); } finally { this._loading = false; } if (!ok) return this.prepareNext(); }
    I.stop(); I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); I.syncOn = false; I.loop = null;
    this.plan = this.makePlan(O, I, $('#amPoint').value || 'smart');
    this.status();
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
  genreOf(a) {
    if (!a) return 'open';
    if (a._genre) return a._genre;
    const b = a.bpm, ff = this.fourFloor(a);
    let g;
    if (ff >= 0.85 && b >= 110 && b < 150) g = 'club';
    else if (b >= 80 && b < 110) g = 'reggaeton';
    else if ((b >= 120 && b < 160) || (b >= 60 && b < 80)) g = 'trap';
    else g = 'open';
    return (a._genre = g);
  },
  pace(O, I) {
    const v = ($('#amPace') || { value: 'auto' }).value;
    if (v === 'fast' || v === 'club') return v;
    return this.genreFast(O.a) || this.genreFast(I.a) ? 'fast' : 'club';
  },
  chooseStyle(sel, diff, oBreak, iFull, ctx2) {
    if (sel && sel !== 'random' && sel !== 'auto' && fxById(sel)) return sel;
    const fast = ctx2 && ctx2.pace === 'fast', clash = ctx2 && ctx2.keyS < 0.4 && diff <= 0.08;
    if (sel === 'auto') {
      if (diff <= 0.08 && !clash) return fast ? (oBreak ? 'bassswap' : 'slam') : oBreak ? 'breakdown' : iFull ? 'xfilter' : 'bassswap';
      if (fast) return diff <= 0.2 ? 'echo' : 'silence';
      return diff <= 0.2 ? 'looproll' : 'brake';
    }
    // Set memory: 7 volte su 10 usa uno degli switch che fai tu a mano con BPM simili
    const mine = SetMemory.pick(diff, this.lastStyle); if (mine && Settings.fxEnabled(mine) && Math.random() < 0.7 && !(clash && !CUT_STYLES.includes(mine))) return mine;
    // reggaeton con salto di BPM grande: nel set di riferimento il salto è coperto da un taglio o da una pausa (2-7 beat),
    // non da una rincorsa di pitch. Non sempre: circa metà delle volte, il resto resta vario come gli altri switch.
    if (ctx2 && ctx2.genre === 'reggaeton' && diff > 0.08 && Math.random() < 0.5) {
      const cut = ['silence', 'silence', 'slam'].filter(x => x !== this.lastStyle && Settings.fxEnabled(x));
      if (cut.length) return cut[Math.floor(Math.random() * cut.length)];
    }
    const P = fast ? FAST_POOLS : RANDOM_POOLS;
    // tonalità che si scontrano: niente blend lunghi (due armonie insieme suonano male), meglio tagli ed effetti
    const pool = (diff <= 0.08 ? P.near : diff <= 0.2 ? P.mid : P.far).filter(x => x !== this.lastStyle && (x !== 'vocalswap' || Stems.ok) && Settings.fxEnabled(x) && (!clash || CUT_STYLES.includes(x)));
    if (!pool.length) { const any = FX.filter(f => Settings.fxEnabled(f.id) && (f.id !== 'vocalswap' || Stems.ok)).map(f => f.id); if (any.length) return any[Math.floor(Math.random() * any.length)]; }
    return pool[Math.floor(Math.random() * pool.length)];
  },
  makePlan(O, I, mode, styleSel) {
    const a = O.a, b = I.a;
    const sel = styleSel || $('#amSwitch').value;
    const curBeat = O.beatOf(O.pos);
    // il brano in uscita si adatta al BPM ORIGINALE del nuovo (metà/doppio se più vicino)
    const t = bestTempoRatio(b.bpm, a.bpm), rO = t.r, diff = Math.abs(rO - 1);
    const oBpm = a.bpm * O.rate;
    const kr = compat({ bpm: b.bpm, key: a.key, energy: a.energy }, { bpm: b.bpm, key: b.key, energy: b.energy }).key;
    const iFull = (b.introEnd - b.mixIn) < 8;
    const pace = this.pace(O, I), genre = this.genreOf(a), sctx = { pace, keyS: kr.s, genre };
    const drop = this.dropOf(b);
    const base = a.phraseOffset % 16;
    const ceil16 = (k) => base + Math.ceil((k - base) / 16) * 16, floor16 = (k) => base + Math.floor((k - base) / 16) * 16;
    const endBeat = a.lastSoundBeat;
    // per sapere quanta "rincorsa" serve si sceglie lo stile su una stima, poi si conferma sul punto scelto
    let style = this.chooseStyle(sel, diff, false, iFull, sctx);
    const fxInfo = () => fxById(style);
    const leadBeats = () => { const f = fxInfo(); if (f.kind === 'blend') return diff < 0.005 ? 0 : 16; if (style === 'looproll') return pace === 'fast' || (diff <= 0.2 && diff >= 0.005) ? 8 : 0; if (style === 'slam') return 20; return f.beats + 4; };
    const Lsel = this.L, autoL = Lsel === 'auto' ? this.autoLen(O, I, { drop, keyS: kr.s, diff, pace }) : null;
    let L = fxInfo().kind === 'blend' ? (autoL || (pace === 'fast' ? Math.min(Lsel, 16) : Lsel)) : 0;
    let minStart = curBeat + leadBeats() + 4;
    if (mode !== 'now') {
      // il brano deve farsi sentire: dopo il drop (almeno 8 battute oltre l'intro), almeno 64 beat e almeno 1'20" DA QUANDO È ENTRATO
      // (prima si contava dall'inizio del file: un brano entrato sul drop restava in onda anche solo 1'). Set veloci veri: 1'20"-2'30" a brano.
      const from = O._amFrom != null ? O._amFrom : 0;
      const floor = pace === 'club' ? Math.max(a.introEnd + 64, from + 128, from + Math.ceil(150 / a.beatLen)) : Math.max(a.introEnd + 32, from + 64, from + Math.ceil(80 / a.beatLen));
      const cap = Math.max(curBeat + leadBeats() + 4, Math.min(a.nBeats * 0.8, a.lastSoundBeat - 32));
      minStart = Math.max(minStart, Math.min(floor, cap));
    }
    let m, where;
    if (mode === 'now') { m = a.barOffset + Math.ceil((curBeat + leadBeats() + 1.5 - a.barOffset) / 4) * 4; where = 'subito'; if (L) L = Math.min(L, 16); }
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
      if (mode === 'smart') {
        const cands = [];
        if (br.length) cands.push({ m: br[0].start, where: 'break senza bassi' });
        if (chorusEnd != null) cands.push({ m: chorusEnd, where: 'fine del ritornello' });
        const c = cands.sort((x, y) => x.m - y.m)[0];
        if (c) { m = c.m; where = c.where; } else mode = 'break';
      } else if (mode === 'chorus') {
        if (chorusEnd != null) { m = chorusEnd; where = 'fine del ritornello'; } else mode = 'break';
      }
      if (m != null) { /* scelto sopra */ }
      else if (mode === 'break' && br.length && br[0].start <= nextPhrase + 48) { m = br[0].start; where = 'break senza bassi'; }
      else if (mode === 'break' && nextPhrase + 16 <= endBeat) { m = nextPhrase; where = 'prossima frase'; }
      else {
        const late = br.filter(x => x.start > a.nBeats * 0.6 && x.start + 8 <= endBeat);
        const latest = floor16(endBeat - Math.max(L, 16));
        if (late.length && late[0].start <= latest + 16) { m = late[0].start; where = 'outro senza bassi'; }
        else if (a.outroStart > a.nBeats * 0.5 && a.outroStart < latest && a.outroStart >= minStart) { m = floor16(a.outroStart); where = 'outro'; }
        else { m = Math.max(latest, ceil16(minStart)); where = 'fine brano'; }
      }
      if (m < minStart) m = ceil16(minStart);
      // set veloce: un brano non resta in onda oltre ~2'30" (come nei set trap/reggaeton): si esce a fine frase
      if (pace === 'fast') {
        const from = O._amFrom != null ? O._amFrom : 0, capB = from + Math.ceil(150 / a.beatLen) * 1;
        if (m > capB && ceil16(minStart) <= capB) { m = Math.max(ceil16(minStart), floor16(capB)); where = 'fine frase · set veloce'; }
      }
    }
    const oBreak = a.lowBeats ? a.lowBeats[Math.min(a.nBeats - 1, m)] < 120 : false;
    if (sel === 'auto') style = this.chooseStyle(sel, diff, oBreak, iFull, sctx);
    const f = fxInfo();
    if (f.kind === 'blend' && !L) L = autoL || (Lsel === 'auto' ? 16 : Lsel);
    if (f.kind === 'blend' && L && m + L > endBeat) L = Math.max(8, Math.floor((endBeat - m) / 8) * 8);
    if (f.kind === 'blend' && mode !== 'now' && where) where += ` · ${L} beat`;
    // ingresso: il drop del nuovo cade alla fine della transizione, al suo BPM originale
    let inBeat = f.kind === 'blend' ? (drop - L >= b.mixIn ? drop - L : b.mixIn) : drop;
    // ingresso scelto dall'utente per questo brano
    const ent = (I.track && I.track.entry) || 'auto';
    if (ent === 'intro') inBeat = Math.max(0, b.barOffset + Math.floor((b.firstSoundBeat - b.barOffset) / 4) * 4);
    else if (ent === 'drop') inBeat = drop;
    else if (ent === 'cue' && I.track.hot && I.track.hot[0] != null) inBeat = Math.round(gBeatOf(b, I.track.hot[0]));
    let R = leadBeats() - (f.kind === 'fx' && style !== 'looproll' ? f.beats + 4 : 0), ib = null;
    // "Intro": l'intro del nuovo si fonde col vecchio (ammorbidito), lo switch avviene poco prima del drop del nuovo
    if (ent === 'intro' && drop - inBeat >= 8) {
      const D = drop - inBeat, matched = diff <= 0.1;
      R = matched && diff >= 0.005 ? 16 : 0;
      const rDuring = matched ? rO : O.rate;
      const need = Math.ceil(D * b.beatLen / (a.beatLen / rDuring));
      if (m + need > endBeat) m = floor16(endBeat - need);
      const earliest = a.barOffset + Math.ceil((curBeat + R + 2 - a.barOffset) / 4) * 4;
      if (m < earliest) m = earliest;
      ib = { D, matched, need };
      if (mode !== 'now') where = (where || '') + ' · intro fusa';
    }
    let E = f.kind === 'fx' ? f.beats : 0;
    // "Taglio sul drop" come nel set di riferimento: il vecchio perde i bassi per le ultime 1, 2 o 4 battute della frase
    // (misurato: ~45% 1 battuta, ~35% 2, ~20% 4) e il nuovo entra pieno sull'1. Se i BPM sono vicini (entro il 6%) il vecchio
    // nelle 16 beat prima "spinge" il pitch fino al BPM del nuovo, così il drop parte già al tempo giusto (al BPM originale del nuovo).
    if (style === 'looproll' && pace === 'fast' && !ib) R = Math.max(R, 8);
    if (style === 'slam' && !ib) {
      const KILL = [4, 4, 4, 4, 8, 8, 8, 16, 16];
      E = mode === 'now' ? 4 : KILL[((O.track ? O.track.id : 0) * 31 + (I.track ? I.track.id : 0) * 17) % KILL.length];
      // reggaeton: ogni brano al suo BPM originale, niente spinta di pitch prima del drop (come nel set di riferimento)
      R = genre !== 'reggaeton' && diff >= 0.005 && diff <= 0.06 ? 16 : 0;
      if (mode !== 'now' && where) where += E >= 16 ? ' · bassi via 4 battute' : E >= 8 ? ' · bassi via 2 battute' : ' · bassi via 1 battuta';
    }
    // reggaeton, salto di BPM grande coperto da una pausa: più lunga che negli altri generi (set di riferimento: 1-7 beat,
    // spesso 2-3). La lunghezza cambia da coppia a coppia, così non è sempre uguale.
    if (style === 'silence' && genre === 'reggaeton' && diff > 0.08 && mode !== 'now' && !ib) {
      const PAUSE = [1, 2, 2, 3, 3, 4];
      E = 1 + PAUSE[((O.track ? O.track.id : 0) * 13 + (I.track ? I.track.id : 0) * 7) % PAUSE.length];
      if (where) where += ` · pausa ${E - 1} beat`;
    }
    if (mode !== 'now' && where && genre !== 'open') where += genre === 'club' ? ' · house/techno' : genre === 'trap' ? ' · trap' : ' · reggaeton';
    return { m, L, R, E, genre,
      inBeat, rO, mult: t.mult, oBpm, iBpm: b.bpm, diff, style, kind: f.kind, where, keyLabel: kr.label, mode, sel, ib, pace, drop };
  },
  mixNow() {
    if (!this.on) { toast('Avvia prima l\'Automix'); return; }
    if (!this.lead || this.trans || !this.plan) return;
    this.plan = this.makePlan(this.lead, this.lead.other, 'now', this.plan.style);
    this.status();
  },
  // brani dal vivo (griglia dinamica): durante il blend il vecchio segue il tempo locale del nuovo e corregge la fase,
  // così i colpi restano insieme anche se uno dei due "respira". Il nuovo resta al suo BPM originale.
  phaseLock(now) {
    const tr = this.trans; if (!tr.lock || now < tr.tStart) return;
    const { O, I } = tr; if (!O.playing || !I.playing) return;
    const localBl = (d, b) => { const k = Math.floor(b); return gPosOfBeat(d.a, k + 1) - gPosOfBeat(d.a, k); };
    const bO = O.beatOf(O.posAt(now)), bI = I.beatOf(I.posAt(now)), mult = tr.mult || 1;
    let x = bO * mult - bI; x -= Math.round(x);
    const blI = localBl(I, bI) / (I.rate || 1), r0 = localBl(O, bO) / (blI * mult);
    const r = r0 * clamp(1 - x * blI / 1.5, 0.98, 1.02);
    if (Math.abs(r - O.rate) > 1e-4) O.setRate(r, now);
  },
  // quando il brano in uscita deve iniziare a muoversi (rampa di tempo o effetto)
  prepBeat(p) { if (p.ib) return p.m - p.R; return p.m - Math.max(p.R, p.kind === 'fx' && p.style !== 'looproll' ? p.E : 0); },
  tick() {
    if (!this.on || !ctx) return;
    const now = ctx.currentTime, O = this.lead;
    if (this.trans) { if (now >= this.trans.tEnd) this.finish(); else this.phaseLock(now); this.status(); return; }
    if (!O || !O.playing) {
      if (O && !O.playing && this.plan) { const I = O.other; I.rateNow = 1; I.setRate(1); I.ch.resetAuto(); I.play(now + 0.05, I.posOfBeat(this.plan.inBeat)); this.lead = I; this.played.add(I.track.id); this.firstMix = false; this.prepareNext(); }
      else if (O && !O.playing && !this.plan) { this.status('Fine della scaletta.'); this.stop(); }
      return;
    }
    if (!this.plan) { this.status(); return; }
    const p = this.plan;
    if (O.loop) O.exitLoop();
    const tPrep = O.timeAtPos(O.posOfBeat(this.prepBeat(p)));
    // se il momento è passato (es. scheda in background, timer rallentati) mixa alla prossima battuta invece di rimandare a fine brano
    if (tPrep < now + 0.05) { this.plan = this.makePlan(O, O.other, 'now', p.sel === 'random' ? p.style : p.sel); return; }
    const look = (p.kind === 'fx' && p.style !== 'looproll' ? 5 * O.a.beatLen / O.rate : 0) + 2.5; // margine ampio: in background i timer girano 1 volta al secondo // l'effetto fa entrare il nuovo 4 beat prima
    if (tPrep - now < look) this.commit(O, O.other, p, tPrep);
    this.status();
  },
  // rampa di tempo del brano in uscita fino al BPM del nuovo; ritorna l'istante in cui arriva al beat "toBeat"
  rampOut(O, fromT, beats, rTarget) {
    const r0 = O.rate; let t = fromT;
    if (beats <= 0 || Math.abs(rTarget - r0) < 1e-4) return O.timeAtPos(O.posOfBeat(this.plan.m));
    for (let k = 1; k <= beats; k++) { const r = r0 + (rTarget - r0) * k / beats; O.setRate(r, t); t += O.a.beatLen / r; }
    return t;
  },
  commit(O, I, p, tPrep) {
    const now = ctx.currentTime, ci = I.ch, co = O.ch;
    for (const pr of [ci.autoMid.gain, ci.autoHi.gain, co.autoMid.gain, co.autoHi.gain, ci.autoGain.gain, ci.autoLow.gain, ci.autoHP.frequency, ci.autoLP.frequency, ci.echoSend.gain, co.autoGain.gain, co.autoLow.gain, co.autoHP.frequency, co.autoLP.frequency, co.echoSend.gain, co.revSend.gain, co.fxIn.gain, co.fxHP.frequency]) pr.cancelScheduledValues(now);
    ci.autoGain.gain.setValueAtTime(0, now); ci.autoLow.gain.setValueAtTime(-40, now); co.fxIn.gain.setValueAtTime(1, now);
    for (const pr of [ci.autoMid.gain, ci.autoHi.gain, co.autoMid.gain, co.autoHi.gain]) pr.setValueAtTime(0, now);
    I.rateNow = 1; I.setRate(1); I.syncOn = false;
    const u = I.a.beatLen; // durata di un beat del nuovo brano (al suo BPM originale)
    const curve = (from, to, shape) => { const n = 64, a = new Float32Array(n); for (let i = 0; i < n; i++) { const x = i / (n - 1); const y = shape === 'sin' ? Math.sin(x * Math.PI / 2) : shape === 'cos' ? Math.cos((1 - x) * Math.PI / 2) : x; a[i] = from + (to - from) * y; } return a; };
    const playI = (when, beat) => { const pos = I.posOfBeat(beat); I.play(when + Math.max(0, -pos), Math.max(0, pos)); };
    const cutO = (at, dur) => { co.autoGain.gain.setValueAtTime(1, Math.max(now, at - (dur || 0.02))); co.autoGain.gain.linearRampToValueAtTime(0, at); };
    // scambio dei bassi secco sul primo beat della battuta (come con le manopole su una console): ~15 ms
    const bassIn = (at) => { ci.autoLow.gain.setValueAtTime(-40, Math.max(now, at - 0.012)); ci.autoLow.gain.linearRampToValueAtTime(0, at + 0.015); };
    let tStart, tEnd, tail = 0;
    if (p.ib) {
      const r = this.introBlend(O, I, p, tPrep, u, { now, playI, curve, bassIn });
      tStart = r.tStart; tEnd = r.tEnd; tail = r.tail;
    } else if (p.kind === 'blend') {
      // il vecchio raggiunge il BPM del nuovo con una rampa di 16 beat, poi blend al BPM originale del nuovo
      tStart = this.rampOut(O, tPrep, p.R, p.rO);
      const L = p.L, tB = (k) => tStart + k * u, half = tB(L / 2); tEnd = tB(L);
      // scambio dei bassi quando il nuovo HA i bassi: se a metà blend è ancora nell'intro (trap, reggaeton, intro senza cassa)
      // il vecchio li tiene fino al drop del nuovo, altrimenti per mezzo blend non suonerebbero i bassi di nessuno dei due
      const lbI = I.a.lowBeats; let swapK = L / 2;
      if (lbI && p.inBeat != null) {
        let kb = null; for (let k = Math.max(0, Math.round(p.inBeat)); k < Math.min(lbI.length, p.inBeat + L + 1); k++) if (lbI[k] >= 120) { kb = k; break; }
        const rel = kb == null ? L : kb - p.inBeat; if (rel > L / 2 + 1) swapK = Math.min(L, Math.ceil(rel / 4) * 4);
      }
      const swapAt = tB(swapK); p.swapK = swapK;
      playI(tStart, p.inBeat);
      const bassSwap = (at) => { co.autoLow.gain.setValueAtTime(0, at - 0.03); co.autoLow.gain.linearRampToValueAtTime(-40, at + 0.008); bassIn(at); };
      // niente due voci insieme: con gli stems la voce del nuovo resta bassa fino allo scambio, poi è il vecchio a perderla;
      // senza stems si gioca con i medi (dove sta la voce)
      const vocalGuard = (at) => {
        if (co.stems && ci.stems && Stems.ok) {
          const later = (t, fn) => setTimeout(fn, Math.max(0, (t - ctx.currentTime) * 1000));
          ci.setStems(0.2, 1); later(at - u, () => co.setStems(0.25, 1)); later(at, () => ci.setStems(1, 1));
          this._stemsRestore = [co, ci];
        } else {
          ci.autoMid.gain.setValueAtTime(-10, now); ci.autoMid.gain.setValueAtTime(-10, at - u); ci.autoMid.gain.linearRampToValueAtTime(0, at);
          co.autoMid.gain.setValueAtTime(0, at - u); co.autoMid.gain.linearRampToValueAtTime(-10, at);
        }
      };
      if (p.style === 'vocalswap' && !Stems.ok) p.style = 'bassswap';
      const eqSwap = (pi, po, at, w) => { pi.setValueAtTime(-30, Math.max(now, at - w)); pi.linearRampToValueAtTime(0, at + w * 0.2); po.setValueAtTime(0, Math.max(now, at - w * 0.2)); po.linearRampToValueAtTime(-30, at + w); };
      if (p.style === 'eqblend') {
        // EQ a tre bande: il nuovo entra con i soli alti, poi si scambiano i medi, poi i bassi, infine escono gli alti del vecchio
        ci.autoMid.gain.setValueAtTime(-30, now); ci.autoHi.gain.setValueAtTime(0, now);
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, tB(L / 4) - tStart);
        eqSwap(ci.autoMid.gain, co.autoMid.gain, tB(L * 0.375), u * 2);
        bassSwap(swapAt);
        co.autoHi.gain.setValueAtTime(0, tB(L * 0.65)); co.autoHi.gain.linearRampToValueAtTime(-24, tB(L * 0.9));
        co.autoGain.gain.setValueAtTime(1, tB(Math.max(L * 0.75, swapK - 1))); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(Math.max(L * 0.75, swapK - 1)), tEnd - tB(Math.max(L * 0.75, swapK - 1)));
      } else if (p.style === 'vocalswap') {
        // scambio voce (stems): durante il blend si sente solo la voce di un brano alla volta
        Stems.attach(co); Stems.attach(ci);
        const at = (t, fn) => setTimeout(fn, Math.max(0, (t - ctx.currentTime) * 1000));
        ci.setStems(0, 1);
        at(tStart - u, () => co.setStems(1, 1));
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, half - tStart - 0.01);
        bassSwap(swapAt);
        at(half - u, () => co.setStems(0, 1));          // il vecchio perde la voce prima dello scambio dei bassi
        at(tB(L * 0.75) - u * 0.5, () => ci.setStems(1, 1)); // la voce del nuovo entra nell'ultimo quarto
        co.autoGain.gain.setValueAtTime(1, tB(Math.max(L * 0.7, swapK - 1))); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(Math.max(L * 0.7, swapK - 1)), tEnd - tB(Math.max(L * 0.7, swapK - 1)));
        co.autoHP.frequency.setValueAtTime(10, tB(Math.max(L * 0.6, swapK - 1))); co.autoHP.frequency.exponentialRampToValueAtTime(250, tEnd);
        this._stemsRestore = [co, ci];
      } else if (p.style === 'bassswap') {
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, half - tStart - 0.01);
        bassSwap(swapAt); if (L >= 16) vocalGuard(half);
        // il vecchio resta più a lungo, poi esce con un filtro leggero
        co.autoGain.gain.setValueAtTime(1, tB(Math.max(L * 0.7, swapK - 1))); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(Math.max(L * 0.7, swapK - 1)), tEnd - tB(Math.max(L * 0.7, swapK - 1)));
        co.autoHP.frequency.setValueAtTime(10, tB(Math.max(L * 0.6, swapK - 1))); co.autoHP.frequency.exponentialRampToValueAtTime(300, tEnd);
      } else if (p.style === 'breakdown') {
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, tB(L * 0.6) - tStart);
        bassSwap(swapAt); if (L >= 16) vocalGuard(half);
        co.autoGain.gain.setValueAtTime(1, tB(Math.max(L * 0.5, swapK - 1))); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tB(Math.max(L * 0.5, swapK - 1)), tEnd - tB(Math.max(L * 0.5, swapK - 1)));
      } else { // xfilter
        ci.autoLP.frequency.setValueAtTime(250, now); ci.autoLP.frequency.setValueAtTime(250, tStart); ci.autoLP.frequency.exponentialRampToValueAtTime(20000, half);
        ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tStart, tB(L / 4) - tStart);
        bassSwap(swapAt);
        co.autoHP.frequency.setValueAtTime(10, swapAt); co.autoHP.frequency.exponentialRampToValueAtTime(1500, Math.max(tEnd, swapAt + u));
        co.autoGain.gain.setValueAtTime(1, tB(Math.max(L * 0.8, swapK - 1))); co.autoGain.gain.linearRampToValueAtTime(0, tEnd);
      }
    } else {
      const res = this.fxSwitchAudio(O, I, p, tPrep, u, { now, cutO, bassIn, playI, curve });
      tStart = res.tStart; tEnd = res.tEnd; tail = res.tail;
    }
    this.lastStyle = p.style; I._amFrom = p.inBeat;
    this.trans = { O, I, tPrep, tStart, tEnd, L: p.ib ? p.ib.D : p.L, ib: !!p.ib, bd: u, style: p.style, kind: p.kind, oBpm: p.oBpm, iBpm: p.iBpm, tail, mult: p.mult, lock: (p.kind === 'blend' || !!p.ib) && p.diff <= 0.1 && !!(O.a.beatTimes || I.a.beatTimes) };
    this.plan = null;
  },
  // ingresso "Intro": il nuovo parte dall'intro mentre il vecchio continua ammorbidito (filtro + volume),
  // lo switch vero (echo, filtro, brake o fade a seconda dello stile) cade poco prima del drop del nuovo
  introBlend(O, I, p, tPrep, u, h) {
    const { playI, curve, bassIn } = h, co = O.ch, ci = I.ch, D = p.ib.D;
    const tOv = this.rampOut(O, tPrep, p.R, p.ib.matched ? p.rO : O.rate);
    const tB = (k) => tOv + k * u, tDrop = tB(D), half = tB(Math.floor(D / 8) * 4 || 4);
    playI(tOv, p.inBeat);
    ci.autoGain.gain.setValueCurveAtTime(curve(0, 1, 'sin'), tOv, Math.min(4, D / 2) * u);
    co.autoGain.gain.setValueAtTime(1, tOv);
    if (p.ib.matched) {
      // stesso tempo: il vecchio perde gradualmente bassi e corpo, i bassi passano al nuovo a metà intro
      co.autoHP.frequency.setValueAtTime(10, tOv); co.autoHP.frequency.exponentialRampToValueAtTime(180, half);
      co.autoGain.gain.linearRampToValueAtTime(0.75, half);
      co.autoLow.gain.setValueAtTime(0, half - u * 0.5); co.autoLow.gain.linearRampToValueAtTime(-40, half + u * 0.25);
      bassIn(half);
    } else {
      // tempi diversi: il vecchio resta come atmosfera (senza cassa, volume basso) per non scontrarsi
      co.autoHP.frequency.setValueAtTime(10, tOv); co.autoHP.frequency.exponentialRampToValueAtTime(700, tB(4));
      co.autoGain.gain.linearRampToValueAtTime(0.5, tB(4));
      co.autoLow.gain.setValueAtTime(0, tOv); co.autoLow.gain.linearRampToValueAtTime(-40, tB(2));
      bassIn(tB(4));
    }
    // uscita del vecchio prima del drop
    const st = p.style, bdO = O.a.beatLen / (p.ib.matched ? p.rO : O.rate); let tail = 0;
    const exitT = tDrop - Math.min(4, D / 2) * u;
    if (st === 'tapestop' || st === 'brake' || st === 'backspin') {
      const t0 = tDrop - 2 * u, steps = 16; let t = t0;
      for (let k = 1; k <= steps; k++) { const x = k / steps; O.setRate(Math.max(0.02, (p.ib.matched ? p.rO : O.rate) * (1 - x)), t); t += 2 * u / steps; }
      co.autoGain.gain.setValueAtTime(p.ib.matched ? 0.75 : 0.5, t0); co.autoGain.gain.linearRampToValueAtTime(0, tDrop - 0.01);
    } else if (st === 'filter' || st === 'xfilter') {
      co.autoHP.frequency.setValueAtTime(p.ib.matched ? 180 : 700, exitT); co.autoHP.frequency.exponentialRampToValueAtTime(3000, tDrop);
      co.autoGain.gain.setValueAtTime(p.ib.matched ? 0.75 : 0.5, exitT); co.autoGain.gain.linearRampToValueAtTime(0, tDrop - 0.01);
    } else if (p.kind === 'blend') {
      co.autoGain.gain.setValueAtTime(p.ib.matched ? 0.75 : 0.5, exitT); co.autoGain.gain.setValueCurveAtTime(curve(p.ib.matched ? 0.75 : 0.5, 0, 'cos'), exitT, tDrop - exitT - 0.01);
    } else {
      // echo out a tempo
      co.echoDelay.delayTime.setValueAtTime(clamp(bdO * 0.75, 0.05, 3.9), h.now); co.echoFb.gain.setValueAtTime(0.55, h.now);
      co.echoSend.gain.setValueAtTime(0, exitT); co.echoSend.gain.linearRampToValueAtTime(0.85, tDrop - u);
      co.autoGain.gain.setValueAtTime(p.ib.matched ? 0.75 : 0.5, tDrop - u); co.autoGain.gain.linearRampToValueAtTime(0, tDrop - 0.01);
      co.echoSend.gain.setValueAtTime(0.85, tDrop); co.echoSend.gain.linearRampToValueAtTime(0, tDrop + 0.05);
      tail = 5;
    }
    return { tStart: tOv, tEnd: tDrop + 0.02, tail };
  },
  // switch con effetto: il nuovo entra già 4 beat prima, filtrato e senza bassi, e "esplode" sul drop
  fxSwitchAudio(O, I, p, tPrep, u, h) {
    const { now, cutO, bassIn, playI, curve } = h, co = O.ch, ci = I.ch;
    const src = (buf, when, offset, rate, stopAt, gain) => {
      const s = ctx.createBufferSource(); s.buffer = buf; s.playbackRate.value = rate;
      const g = ctx.createGain(), gv = gain == null ? 1 : gain;
      g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gv, when + 0.004);
      g.gain.setValueAtTime(gv, Math.max(when + 0.005, stopAt - 0.006)); g.gain.linearRampToValueAtTime(0, stopAt);
      s.connect(g); g.connect(co.fxIn); s.start(when, Math.max(0, offset)); s.stop(stopAt + 0.01); return s;
    };
    const reversed = (from, dur) => {
      const sr = O.buffer.sampleRate, n = Math.max(1, Math.floor(dur * sr)), st = Math.max(0, Math.floor(from * sr) - n);
      const b = ctx.createBuffer(O.buffer.numberOfChannels, n, sr);
      for (let c = 0; c < b.numberOfChannels; c++) { const s0 = O.buffer.getChannelData(c), d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = s0[st + n - 1 - i] || 0; }
      return b;
    };
    // ingresso del nuovo: 4 beat prima del drop, filtrato, poi pieno con i bassi sul drop
    const preIn = (tDrop, beats) => {
      beats = beats || 4;
      const t0 = tDrop - beats * u;
      playI(t0, p.inBeat - beats);
      ci.autoLP.frequency.setValueAtTime(350, now); ci.autoLP.frequency.setValueAtTime(350, t0); ci.autoLP.frequency.exponentialRampToValueAtTime(20000, tDrop);
      ci.autoGain.gain.setValueAtTime(0, t0); ci.autoGain.gain.setValueCurveAtTime(curve(0, 0.9, 'sin'), t0, beats * u * 0.9); ci.autoGain.gain.setValueAtTime(1, tDrop);
      bassIn(tDrop);
    };
    const r0 = O.rate, bd = O.a.beatLen / r0;
    let tStart, tail = 0;
    switch (p.style) {
      case 'looproll': {
        const tm = this.rampOut(O, tPrep, p.R, p.R ? p.rO : r0);
        if (p.pace === 'fast') {
          // set veloce (come nel set di riferimento): l'ultima battuta della frase del vecchio diventa un loop corto,
          // 2 beat e poi 1 beat ×2, coi bassi via e il passa-alto che sale; il nuovo entra pieno sull'1 della frase
          const rate = O.a.beatLen / u, bdo = O.a.beatLen / (p.R ? p.rO : r0), tL = Math.max(now + 0.02, tm - 4 * bdo);
          cutO(tL, 0.005);
          let t = tL;
          for (const [len, times, from] of [[2, 1, 4], [1, 2, 3]]) { const P = O.posOfBeat(p.m - from); for (let i = 0; i < times; i++) { src(O.buffer, t, P, rate, t + len * u); t += len * u; } }
          tStart = t;
          co.fxHP.frequency.setValueAtTime(120, tL); co.fxHP.frequency.exponentialRampToValueAtTime(700, tStart);
          co.fxIn.gain.setValueAtTime(1, tStart - 0.01); co.fxIn.gain.linearRampToValueAtTime(0, tStart);
          playI(tStart, p.inBeat); ci.autoGain.gain.setValueAtTime(1, tStart); bassIn(tStart);
          break;
        }
        // rincorsa breve (8 beat) verso il BPM del nuovo, poi loop 4 beat ×2 e 2 beat ×2 al tempo del nuovo
        const rate = O.a.beatLen / u; // i loop suonano già al tempo del nuovo brano
        cutO(tm, 0.005);
        let t = tm;
        for (const [len, times] of [[4, 2], [2, 2]]) {
          const P = O.posOfBeat(p.m - len);
          for (let i = 0; i < times; i++) { src(O.buffer, t, P, rate, t + len * u); t += len * u; }
        }
        tStart = t;
        co.fxHP.frequency.setValueAtTime(10, tm + 4 * u); co.fxHP.frequency.exponentialRampToValueAtTime(900, tStart);
        co.fxIn.gain.setValueAtTime(1, tStart - 2 * u); co.fxIn.gain.linearRampToValueAtTime(0, tStart);
        preIn(tStart, 8);
        break;
      }
      case 'roll': {
        const tFx = tPrep; cutO(tFx + 0.005);
        const P = O.posAt(tFx), rate = O.a.beatLen / u; let t = tFx;
        [0.5, 0.25, 0.125, 0.0625].forEach(frac => { const n = Math.round(1 / frac); for (let i = 0; i < n; i++) { const dur = u * frac; src(O.buffer, t, P, rate, t + dur); t += dur; } });
        tStart = t;
        co.fxHP.frequency.setValueAtTime(10, tFx); co.fxHP.frequency.exponentialRampToValueAtTime(1200, tStart);
        preIn(tStart); break;
      }
      case 'tapestop': case 'brake': {
        const E = p.E, steps = 24; let t = tPrep;
        for (let k = 1; k <= steps; k++) { const x = k / steps; const r = Math.max(0.02, r0 * (p.style === 'brake' ? 1 - x : Math.pow(1 - x, 1.6))); O.setRate(r, t); t += (E * bd) / steps; }
        tStart = tPrep + E * bd;
        co.autoLP.frequency.setValueAtTime(20000, tPrep); co.autoLP.frequency.exponentialRampToValueAtTime(p.style === 'brake' ? 600 : 300, tStart);
        cutO(tStart); preIn(tStart); break;
      }
      case 'backspin': {
        cutO(tPrep + 0.01);
        tStart = tPrep + bd * 1.5;
        const b = reversed(O.posAt(tPrep), 3.5), s = src(b, tPrep, 0, 3, tStart);
        s.playbackRate.setValueAtTime(3, tPrep); s.playbackRate.exponentialRampToValueAtTime(0.25, tStart);
        preIn(tStart); break;
      }
      case 'scratch': {
        cutO(tPrep + 0.005);
        const P = O.posAt(tPrep), seg = O.a.beatLen * 0.6, rb = reversed(P + seg, seg);
        let t = tPrep;
        for (let i = 0; i < p.E * 2; i++) {
          const dur = bd * 0.5, s = i % 2 === 0 ? src(O.buffer, t, P, 0.01, t + dur) : src(rb, t, 0, 0.01, t + dur);
          const c = new Float32Array(32); for (let k = 0; k < 32; k++) c[k] = 0.05 + 1.9 * Math.sin(Math.PI * k / 31);
          s.playbackRate.setValueCurveAtTime(c, t, dur); t += dur;
        }
        tStart = t; preIn(tStart); break;
      }
      case 'echo': {
        tStart = tPrep + p.E * bd;
        co.echoDelay.delayTime.setValueAtTime(clamp(bd * 0.75, 0.05, 3.9), now); co.echoFb.gain.setValueAtTime(0.6, now);
        co.echoSend.gain.setValueAtTime(0, tPrep); co.echoSend.gain.linearRampToValueAtTime(0.9, tPrep + bd);
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(500, tStart);
        cutO(tStart, bd * 0.5); co.echoSend.gain.setValueAtTime(0.9, tStart); co.echoSend.gain.linearRampToValueAtTime(0, tStart + 0.05);
        tail = 6; preIn(tStart); break;
      }
      case 'filter': {
        tStart = tPrep + p.E * bd;
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(2500, tStart);
        cutO(tStart, bd); preIn(tStart); break;
      }
      case 'slam': {
        // taglio secco sul primo beat della frase: il nuovo parte già pieno sul drop. Prima (stile set di riferimento) il vecchio
        // perde i bassi per p.E beat, con lo scatto sul beat; se serve il pitch del vecchio sale al BPM del nuovo nelle ultime 16 beat
        const pre = Math.max(0, p.m - this.prepBeat(p));
        tStart = p.R ? this.rampOut(O, tPrep, pre, p.rO) : tPrep + pre * bd;
        const bdK = O.a.beatLen / (p.R ? p.rO : r0), tK = tStart - Math.min(p.E || 0, pre) * bdK;
        if (p.E && tK > now) { co.autoLow.gain.setValueAtTime(0, Math.max(now, tK - 0.012)); co.autoLow.gain.linearRampToValueAtTime(-40, tK + 0.008); }
        co.revSend.gain.setValueAtTime(0, Math.max(now, tStart - bdK)); co.revSend.gain.linearRampToValueAtTime(0.3, tStart);
        cutO(tStart, 0.012); co.revSend.gain.setValueAtTime(0.3, tStart); co.revSend.gain.linearRampToValueAtTime(0, tStart + 0.04);
        playI(tStart, p.inBeat); ci.autoGain.gain.setValueAtTime(1, tStart); bassIn(tStart);
        tail = 3; break;
      }
      case 'silence': {
        // pausa prima del drop: il vecchio si chiude col passa-basso nel primo beat, poi un beat di silenzio, poi il drop
        tStart = tPrep + p.E * bd;
        co.autoLP.frequency.setValueAtTime(20000, tPrep); co.autoLP.frequency.exponentialRampToValueAtTime(350, tPrep + bd * 0.9);
        co.autoGain.gain.setValueAtTime(1, tPrep); co.autoGain.gain.setValueCurveAtTime(curve(1, 0, 'cos'), tPrep, bd * 0.95);
        playI(tStart, p.inBeat); ci.autoGain.gain.setValueAtTime(1, tStart); bassIn(tStart);
        break;
      }
      case 'reverb': default: {
        tStart = tPrep + p.E * bd;
        co.revSend.gain.setValueAtTime(0, tPrep); co.revSend.gain.linearRampToValueAtTime(1, tStart);
        co.autoHP.frequency.setValueAtTime(10, tPrep); co.autoHP.frequency.exponentialRampToValueAtTime(400, tStart);
        cutO(tStart, bd * 0.5); co.revSend.gain.setValueAtTime(1, tStart); co.revSend.gain.linearRampToValueAtTime(0, tStart + 0.05);
        tail = 4; preIn(tStart); break;
      }
    }
    return { tStart, tEnd: tStart + 0.05, tail };
  },
  // pulsante "Esegui mix con questo effetto": funziona anche con l'Automix spento
  async fxSwitch(fxId) {
    resumeAudio();
    if (this.trans) return;
    let O = this.on ? this.lead : (decks.A.playing && decks.B.playing ? focusDeck : decks.A.playing ? decks.A : decks.B.playing ? decks.B : null);
    if (!O || !O.playing) { toast('Fai partire un brano, poi carica l\'altro deck'); return; }
    const I = O.other;
    if (!I.buffer || !I.a) {
      const nx = this.queue.shift() || this.pickNext(O.track, new Set([O.track.id]));
      if (!nx) { toast('Carica un brano sull\'altro deck'); return; }
      this.renderQueue(); await I.load(nx, { force: true });
    }
    if (I.playing) I.stop();
    I.rateNow = 1; I.setRate(1);
    if (!this.on) { this.oneShot = true; this.on = true; this.lead = O; clearInterval(this.timer); this.timer = setInterval(() => this.tick(), 50); }
    this.plan = this.makePlan(O, I, 'now', fxId === 'auto' ? 'auto' : fxId);
    if (this.oneShot) SetMemory.note(O.id, 'fx:' + this.plan.style);
    this.status();
  },
  finish() {
    const tr = this.trans, { O, I } = tr; this.trans = null; this.lastOut = O.track;
    // il brano uscito torna subito al suo BPM originale (con echo e reverb dopo la coda)
    this.lead = I;
    if (this._stemsRestore) { const [a, b] = this._stemsRestore; this._stemsRestore = null; b.setStems(1, 1); setTimeout(() => a.setStems(1, 1), 1500); }
    // la coda (echo/riverbero) finisce dopo qualche secondo: nel frattempo sul deck può essere già caricato il
    // prossimo brano o essere partita un'altra transizione, che non va fermata
    const outTrack = O.track;
    const restore = () => { if (this.lead !== O && O.track === outTrack && !(this.trans && this.trans.I === O)) { O.stop(); O.ch.resetAuto(); O.rateNow = 1; O.setRate(1); updateDeckUI(O); } };
    if (tr.tail) { O.ch.autoGain.gain.setValueAtTime(0, ctx.currentTime); setTimeout(restore, tr.tail * 1000); } else restore();
    for (const p of [I.ch.autoGain.gain, I.ch.autoLow.gain, I.ch.autoHP.frequency, I.ch.autoLP.frequency]) p.cancelScheduledValues(ctx.currentTime);
    I.ch.resetAuto();
    this.lead = I; this.played.add(I.track.id); this.firstMix = false;
    if (this.oneShot) { this.oneShot = false; this.on = false; clearInterval(this.timer); this.timer = null; this.plan = null; amIdle('Switch completato'); return; }
    this.prepareNext();
  },
  status(msg) {
    const el = $('#amState');
    if (!this.on) return;
    const O = this.lead;
    const esc = escapeHtml;
    let h = msg ? `<div class="am-msg">${msg}</div>` : '';
    const row = (lbl, title, sub) => `<div class="am-row"><span class="am-lbl">${lbl}</span><span class="am-title">${esc(title || '—')}</span>${sub ? `<span class="am-sub">${sub}</span>` : ''}</div>`;
    if (this.trans) {
      const tr = this.trans, now = ctx.currentTime;
      const beatsTo = Math.max(0, Math.ceil((tr.tStart - now) / tr.bd));
      let prog = 0, phase = '';
      if (now < tr.tStart) { phase = tr.kind === 'blend' ? `entra tra ${beatsTo} beat` : `drop tra ${beatsTo} beat`; prog = 0; }
      else { const k = clamp((now - tr.tStart) / tr.bd, 0, Math.max(1, tr.L)); prog = tr.L ? k / tr.L : 1; phase = tr.ib ? `intro · drop tra ${Math.max(0, Math.ceil(tr.L - k))} beat` : tr.L ? (k < tr.L / 2 ? 'blend' : 'bassi scambiati') : 'drop'; }
      h += row(`${tr.O.id} → ${tr.I.id}`, tr.I.track && tr.I.track.title, `${STYLE_NAMES[tr.style]} · ${phase}`);
      h += `<div class="prog"><i style="width:${(prog * 100).toFixed(1)}%"></i></div>`;
    } else if (O && O.track) {
      h += row('In onda', O.track.title, `Deck ${O.id}`);
      if (this.plan && O.a) {
        const p = this.plan, left = O.timeAtPos(O.posOfBeat(this.prepBeat(p))) - ctx.currentTime;
        const nt = O.other.track, ent = (nt && nt.entry) || 'auto';
        h += row('Prossimo', nt && nt.title, `${p.iBpm.toFixed(0)} BPM · ${p.keyLabel}`);
        h += `<div class="am-chips"><span class="chip strong">${fmtDur(Math.max(0, left))}</span><span class="chip">${STYLE_NAMES[p.style]}</span><span class="chip">${p.where.split(' (')[0]}</span></div>`;
        h += `<div class="am-entry"><span class="am-lbl">Ingresso</span><div class="seg mini">${Object.entries(ENTRY_NAMES).map(([k, v]) => `<button data-ent="${k}" class="${k === ent ? 'on' : ''}">${v}</button>`).join('')}</div></div>`;
      } else h += `<div class="am-msg">${$('#amAuto').checked ? 'Nessun altro brano: resta questo fino alla fine.' : 'Automix parziale: carica tu il prossimo brano.'}</div>`;
    }
    if (el._h !== h) { el._h = h; el.innerHTML = h; }
  }
};

function amIdle(t) { const el = $('#amState'); el._h = null; el.innerHTML = `<div class="am-msg">${t}</div>`; }
const ENTRY_NAMES = { auto: 'Auto', intro: 'Intro', drop: 'Drop', cue: 'Cue 1' };
const nextEntry = (e) => { const k = Object.keys(ENTRY_NAMES); return k[(k.indexOf(e || 'auto') + 1) % k.length]; };
function setNextEntry(ent) {
  const O = Automix.lead; if (!O || !O.other.track) return;
  const t = O.other.track;
  if (ent === 'cue' && !(t.hot && t.hot[0] != null)) { toast('Imposta prima l\'hot cue 1 su questo brano'); return; }
  t.entry = ent;
  if (Automix.plan && !Automix.trans) Automix.plan = Automix.makePlan(O, O.other, Automix.plan.mode, Automix.plan.sel === 'random' ? Automix.plan.style : Automix.plan.sel);
  Automix.status();
}
// ======================= UI deck =======================
function deckHtmlBind(d) {
  const el = d.el;
  el.querySelector('.play').onclick = () => d.toggle();
  el.querySelector('.cue').onclick = () => d.cueBtn();
  el.querySelector('.sync').onclick = () => { if (d.syncOn && !d._justSynced) { d.syncOn = false; updateDeckUI(d); } else d.sync(); };
  el.querySelectorAll('.bj').forEach(b => b.onclick = () => d.beatJump(+b.dataset.j));
  el.querySelectorAll('.hot button').forEach((b, i) => b.onclick = (e) => { d.hotCue(i, e.shiftKey); b.classList.remove('flash'); void b.offsetWidth; b.classList.add('flash'); });
  el.querySelectorAll('.loops button').forEach(b => b.onclick = () => { SetMemory.note(d.id, 'loop'); d.setLoop(+b.dataset.l); });
  el.querySelector('.x2').onclick = () => setMult(d, 2);
  el.querySelector('.echo').onclick = () => { if (!ctx) audio(); const on = !d.ch.manualEcho; if (on) SetMemory.note(d.id, 'echo'); d.ch.setEcho(on, d.a ? d.a.beatLen / d.rate : 0.5); el.querySelector('.echo').classList.toggle('on', on); };
  el.addEventListener('pointerdown', () => setFocusDeck(d));
  el.querySelectorAll('.stem').forEach(b => b.onclick = async () => {
    audio(); resumeAudio();
    const ok = await Stems.init(); if (!ok) { toast('Stems non disponibili in questo browser'); return; }
    Stems.attach(d.ch);
    const k = b.dataset.stem; const off = !b.classList.contains('off');
    b.classList.toggle('off', off);
    const v = el.querySelector('.stem[data-stem="v"]').classList.contains('off') ? 0 : 1, i = el.querySelector('.stem[data-stem="i"]').classList.contains('off') ? 0 : 1;
    d.ch.setStems(v, i);
    toast(v && i ? 'Stems: tutto acceso' : !v && i ? 'Solo strumentale (voce spenta)' : v && !i ? 'Solo voce (acapella)' : 'Voce e base spente');
  });
  el.querySelector('.d2').onclick = () => setMult(d, 0.5);
  const sl = el.querySelector('.pitchSl');
  sl.oninput = () => { if (!ctx) audio(); d.syncOn = false; const r = 1 + (+sl.value) * d.range; d.rateNow = r; d.setRate(r); updateDeckUI(d); };
  // doppio clic: pitch esattamente a 0 (dopo che il primo clic ha spostato il cursore)
  sl.ondblclick = () => { sl.value = 0; sl.oninput(); setTimeout(() => { sl.value = 0; sl.oninput(); }, 0); };
  el.querySelector('.reset').onclick = () => { sl.value = 0; sl.oninput(); };
  el.querySelector('.range').onchange = (e) => { d.range = +e.target.value; updateDeckUI(d); };
  el.querySelectorAll('.nudge').forEach(b => {
    const dir = +b.dataset.n;
    const on = () => { if (!d.playing) return; d._nudgeBase = d.rate; d.setRate(d._nudgeBase * (1 + dir * 0.04)); };
    const off = () => { if (d._nudgeBase) { d.setRate(d._nudgeBase); d._nudgeBase = null; } };
    b.onpointerdown = on; b.onpointerup = off; b.onpointerleave = off;
  });
  const ov = el.querySelector('.overview');
  ov.onclick = (e) => { if (!d.buffer) return; const r = ov.getBoundingClientRect(); d.seek((e.clientX - r.left) / r.width * d.buffer.duration); };
  el.addEventListener('dragover', (e) => { e.preventDefault(); el.classList.add('drag'); });
  el.addEventListener('dragleave', () => el.classList.remove('drag'));
  el.addEventListener('drop', async (e) => {
    e.preventDefault(); el.classList.remove('drag');
    const id = e.dataTransfer.getData('text/x-track');
    if (id) { d.load(byId(id)); return; }
    if (e.dataTransfer.files.length) { const added = await addFiles(e.dataTransfer.files); if (added[0]) d.load(added[0]); }
  });
}
function setMult(d, f) {
  if (!d.track || !d.track.a) return;
  const t = d.track; const cur = t.bpmMult || 1; t.bpmMult = clamp(cur * f, 0.5, 2);
  saveTrackMeta(t); d.a = gridView(t); d.renderOverview(); updateDeckUI(d); renderRow(t); Info.render(lib.sel);
}
function updateDeckUI(d) {
  const el = d.el, t = d.track;
  { const ti = el.querySelector('.title'), ar = el.querySelector('.artist'), tt = t ? t.title : '—', at = t ? (t.artist || t.name) : 'Trascina un brano qui';
    if (ti.textContent !== tt) { ti.textContent = tt; if (t) { ti.classList.remove('swap'); ar.classList.remove('swap'); void ti.offsetWidth; ti.classList.add('swap'); ar.classList.add('swap'); } }
    if (ar.textContent !== at) ar.textContent = at; }
  el.classList.toggle('playing', d.playing);
  if (d.a && d.a.bpm) { const bt = (60 / d.effBpm()).toFixed(2) + 's'; if (el._bt !== bt) { el._bt = bt; el.style.setProperty('--beat', bt); } }
  el.querySelector('.play').classList.toggle('on', d.playing);
  { const pb = el.querySelector('.play'), st = d.playing ? 'pause' : 'play'; if (pb.dataset.st !== st) { pb.dataset.st = st; pb.innerHTML = st === 'pause' ? '<svg viewBox="0 0 24 24"><rect x="7" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/><rect x="13.4" y="5.5" width="3.6" height="13" rx="1" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>'; } }
  el.querySelector('.sync').classList.toggle('on', d.syncOn);
  const sl = el.querySelector('.pitchSl'); if (document.activeElement !== sl) sl.value = clamp((d.rate - 1) / d.range, -1, 1);
  el.querySelectorAll('.hot button').forEach((b, i) => { const s = d.hot[i] != null; b.classList.toggle('set', s); b.style.background = s ? HOT_COLORS[i] : ''; });
  el.querySelectorAll('.loops button').forEach(b => b.classList.toggle('on', !!(d.loop && d.loop.beats === +b.dataset.l)));
  if (d.a) {
    const semis = 12 * Math.log2(d.rate), sh = Math.abs(semis) >= 0.5 ? Math.round(semis) : 0;
    const k = d.a.key;
    el.querySelector('.key').innerHTML = keyChip(camShift(k.camelotNum, sh), k.camelotLetter) + (sh ? `<div class="l" style="margin-top:2px">orig. ${k.camelot}</div>` : '');
  } else el.querySelector('.key').textContent = '--';
}
function updateDeckLive(d) {
  const el = d.el;
  const p = d.pos, dur = d.buffer ? d.buffer.duration : 0;
  const Q = el._q || (el._q = { time: el.querySelector('.v.time'), el: el.querySelector('.elapsed'), bpm: el.querySelector('.bpm'), pv: el.querySelector('.pitchv'), sl: el.querySelector('.pitchSl'), ov: el.querySelector('.overview') });
  const setT = (n, v) => { if (n._v !== v) { n._v = v; n.textContent = v; } };
  setT(Q.time, '-' + fmtDur(Math.max(0, dur - p)));
  // fine brano vicina e niente pronto a entrare: il tempo diventa ambra (30 s) e poi corallo (10 s), senza lampeggi
  { const rem = dur - p, am = Automix.on && Automix.lead === d && (Automix.plan || Automix.trans), aud = d.ch.xf.gain.value * d.ch.fader.gain.value > 0.05;
    const w = d.playing && dur && aud && !am && !(d.other.playing) ? (rem < 10 ? 2 : rem < 30 ? 1 : 0) : 0;
    if (Q.time._w !== w) { Q.time._w = w; Q.time.classList.toggle('warn', w === 1); Q.time.classList.toggle('warn2', w === 2); } }
  setT(Q.el, fmtTime(p));
  setT(Q.bpm, d.a ? d.effBpm().toFixed(1) : '--.-');
  setT(Q.pv, ((d.rate - 1) * 100 >= 0 ? '+' : '') + ((d.rate - 1) * 100).toFixed(2) + '%');
  const sl = Q.sl; if (document.activeElement !== sl && !sl.matches(':active')) { const v = clamp((d.rate - 1) / d.range, -1, 1); if (+sl.value !== v) sl.value = v; }
  // overview: ridisegna solo quando cambia
  const cv = Q.ov, W = cv.width, H = cv.height;
  const ok = `${Math.round(p / Math.max(dur, 1) * W)}|${d.loop ? d.loop.start + ':' + d.loop.end : ''}|${d.cue}|${d.hot.join()}|${W}|${d.overviewImg ? d.overviewImg._id || (d.overviewImg._id = Math.random()) : 0}`;
  if (cv._k === ok) return; cv._k = ok;
  const g = cv._g || (cv._g = cv.getContext('2d'));
  g.clearRect(0, 0, W, H);
  if (d.overviewImg) g.drawImage(d.overviewImg, 0, 0);
  if (dur) {
    const x = p / dur * W;
    g.fillStyle = 'rgba(7,8,11,.55)'; g.fillRect(0, 0, x, H);
    if (d.loop) { g.fillStyle = 'rgba(255,204,77,.25)'; g.fillRect(d.loop.start / dur * W, 0, Math.max(2, (d.loop.end - d.loop.start) / dur * W), H); }
    g.fillStyle = '#ffcc4d'; g.fillRect(d.cue / dur * W - 1, 0, 2, 8 * devicePixelRatio);
    d.hot.forEach((h, i) => { if (h != null) { g.fillStyle = HOT_COLORS[i]; g.fillRect(h / dur * W - 1, H - 8 * devicePixelRatio, 3, 8 * devicePixelRatio); } });
    g.fillStyle = '#fff'; g.fillRect(x - 1, 0, 2, H);
  }
}


// ---------- Set memory: impara dai mix fatti a mano quali switch usi, così l'Automix suona come te ----------
const SetMemory = {
  on: localStorage.getItem('mmLearn') !== '0',
  data: { n: 0, near: {}, mid: {}, far: {}, beats: [] }, cur: null, t: 0,
  async load() { try { const d = await DB.get('meta', '__setmem'); if (d) this.data = Object.assign(this.data, d); } catch (e) { } this.render(); },
  save() { DB.put('meta', '__setmem', this.data); this.render(); },
  reset() { this.data = { n: 0, near: {}, mid: {}, far: {}, beats: [] }; this.save(); toast('Stile dimenticato'); },
  bucket(diff) { return diff <= 0.08 ? 'near' : diff <= 0.2 ? 'mid' : 'far'; },
  audible(d) {
    if (!d.playing) return false;
    const f = d.el && $(`.ch[data-ch="${d.id}"] .fader`), xf = +($('#xfader') || { value: 0.5 }).value;
    if (f && +f.value < 0.06) return false;
    return d.id === 'A' ? xf < 0.94 : xf > 0.06;
  },
  // chiamata dai comandi: knob, loop, echo, switch con effetto
  note(id, what, v) {
    const c = this.cur; if (!c) return;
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
        this.cur = { t0: now, out, tags: new Set(), fx: null, diff: Math.abs(bestTempoRatio(out.other.a.bpm, out.a.bpm).r - 1), gone: 0 };
      }
      return;
    }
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
    this.save();
    toast(`Ho imparato: ${STYLE_NAMES[style]}`);
  },
  // stile preferito per questa distanza di BPM (pesato sulle volte che l'hai usato)
  pick(diff, avoid) {
    if (!this.on) return null;
    const m = this.data[this.bucket(diff)] || {}; let tot = 0; let ent = Object.entries(m).filter(([k]) => fxById(k)); if (ent.length > 1) ent = ent.filter(([k]) => k !== avoid);
    for (const [, n] of ent) tot += n;
    if (tot < 2) return null;
    let r = Math.random() * tot; for (const [k, n] of ent) { r -= n; if (r <= 0) return k; }
    return null;
  },
  render() {
    const el = $('#amLearnInfo'); if (!el) return;
    const all = {}; for (const bk of ['near', 'mid', 'far']) for (const [k, n] of Object.entries(this.data[bk] || {})) all[k] = (all[k] || 0) + n;
    const top = Object.entries(all).sort((x, y) => y[1] - x[1]).slice(0, 2).map(([k]) => STYLE_NAMES[k]).join(', ');
    el.textContent = this.data.n ? `${this.data.n} mix · ${top}` : 'mixa a mano: imparo da te';
    el.title = this.data.n ? 'Clic per dimenticare lo stile imparato' : '';
  }
};

// ---------- Mashup live: voce di un deck sulla base dell'altro, a tempo, con un clic ----------
function setStemUI(d, v, i) {
  const el = d.el; el.querySelector('.stem[data-stem="v"]').classList.toggle('off', !v); el.querySelector('.stem[data-stem="i"]').classList.toggle('off', !i);
}
const LiveMash = {
  on: false, base: null, voc: null,
  async toggle(vocId) { if (this.on) this.stop(); else await this.start(vocId); },
  async start(vocId) {
    if (!requirePro('mashup')) return;
    audio(); resumeAudio();
    const A = decks.A, B = decks.B;
    if (!A.a || !B.a) { toast('Carica un brano analizzato su entrambi i deck'); return; }
    const ok = await Stems.init(); if (!ok) { toast('Stems non disponibili in questo browser'); return; }
    // base = il deck che sta suonando (o quello selezionato); la voce arriva dall'altro
    const base = vocId ? decks[vocId].other : (A.playing && !B.playing ? A : B.playing && !A.playing ? B : (focusDeck || A));
    const voc = base.other;
    if (Automix.on) Automix.stop();
    Stems.attach(base.ch); Stems.attach(voc.ch);
    base.ch.setStems(0, 1); setStemUI(base, 0, 1);
    voc.ch.setStems(1, 0); setStemUI(voc, 1, 0);
    if (!base.playing) base.play();
    // tempo: la voce segue il BPM della base
    if (voc.playing) voc.stop();
    voc.sync();
    // la voce entra dal suo drop (dove di solito c'è il ritornello) sulla prossima battuta della base
    const bb = base.beatOf(base.pos), ba = base.a, nb = ba.barOffset + Math.ceil((bb + 1.5 - ba.barOffset) / 4) * 4;
    const when = Math.max(ctx.currentTime + 0.08, base.timeAtPos(base.posOfBeat(nb)));
    const va = voc.a, vb = va.introEnd < va.nBeats * 0.5 ? va.introEnd : va.mixIn;
    voc.play(when, voc.posOfBeat(vb));
    const xf = $('#xfader'); if (xf) { xf.value = 0.5; xf.dispatchEvent(new Event('input', { bubbles: true })); }
    for (const d of [base, voc]) { const f = $(`.ch[data-ch="${d.id}"] .fader`); if (f && +f.value < 0.6) { f.value = 0.85; f.dispatchEvent(new Event('input', { bubbles: true })); } }
    this.on = true; this.base = base; this.voc = voc;
    // tonalità dopo il cambio di tempo (senza key lock il pitch si sposta con il tempo)
    const semis = Math.round(12 * Math.log2(voc.rate)), vk = va.key, bk = ba.key;
    const kr = keyRelation(bk.camelotNum, bk.camelotLetter, camShift(vk.camelotNum, semis), vk.camelotLetter);
    toast(`Mashup live: voce di ${voc.id} sulla base di ${base.id} · ${kr.s >= 0.4 ? 'in tonalità (' + kr.label + ')' : 'tonalità lontana, prova un altro brano da Abbina'}`);
    this.ui();
  },
  stop() {
    for (const d of [decks.A, decks.B]) { if (d.ch.stems) d.ch.setStems(1, 1); setStemUI(d, 1, 1); }
    this.on = false; this.base = this.voc = null; this.ui(); toast('Mashup live chiuso: voce e base riaccese');
  },
  ui() { for (const b of $$('.livemash')) { b.classList.toggle('on', this.on); const l = b.querySelector('.lbl'); if (l) l.textContent = this.on ? 'Chiudi mashup live' : 'Mashup live'; } }
};


// pannello "mix in corso" al centro delle waveform
const MixHud = {
  el: null,
  tick() {
    const el = this.el || (this.el = { box: $('#mixHud'), dir: $('#mixHud .mh-dir'), name: $('#mixHud .mh-name'), ph: $('#mixHud .mh-phase'), bar: $('#mixHud .mh-bar b') });
    if (!el.box) return;
    const tr = Automix.trans;
    if (!tr || !ctx) { if (!el.box.hidden) el.box.hidden = true; return; }
    if (el.box.hidden) { el.box.hidden = false; el.dir.textContent = `${tr.O.id} → ${tr.I.id}`; el.dir.classList.toggle('ba', tr.O.id === 'B'); el.name.textContent = STYLE_NAMES[tr.style] || ''; if (tr.ib) el.name.textContent += ' · intro'; }
    const now = ctx.currentTime, span = Math.max(0.1, tr.tEnd - tr.tPrep), k = clamp((now - tr.tPrep) / span, 0, 1);
    const toEnd = Math.max(0, Math.ceil((tr.tEnd - now) / tr.bd));
    const txt = now < tr.tStart ? `parte tra ${Math.max(0, Math.ceil((tr.tStart - now) / tr.bd))}` : toEnd > 0 ? `${toEnd} beat` : 'drop';
    if (el.ph._v !== txt) { el.ph._v = txt; el.ph.textContent = txt; }
    el.bar.style.transform = `scaleX(${k.toFixed(3)})`;
  }
};
// ======================= Impostazioni e personalizzazione =======================
// Inserito dentro app.js (segnaposto /*__SETTINGS__*/): vede $, $$, FX, RANDOM_POOLS, WAVE_PAL, decks, Coach, SetMemory, DB, toast.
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
  def: { logo: 'classic', word: 'classic', pal: 'classic', a: '', b: '', bg: 'night', deckBg: 'glass', wave: 'deck', layout: 'standard', density: 'comfort', motion: 'full', fxOff: [] },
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
    for (const [id, col] of [['A', c.a], ['B', c.b]]) {
      WAVE_PAL[id] = s.wave === 'mono' ? ['#5c6170', '#c9ccd4', '#ffffff'] : s.wave === 'rgb' ? ['#ff3b5c', '#3ddc97', '#5ab0ff'] : [mix(col, '#000000', 0.35), mix(col, '#ffffff', 0.12), mix(col, '#ffffff', 0.88)];
    }
    for (const cls of [...body.classList]) if (/^(bg|deckbg|layout|density|motion)-/.test(cls)) body.classList.remove(cls);
    body.classList.add('bg-' + s.bg, 'deckbg-' + s.deckBg, 'layout-' + s.layout, 'density-' + s.density, 'motion-' + s.motion);
    body.style.setProperty('--bgimg', s.bg === 'image' && this.bgUrl ? `url("${this.bgUrl}")` : 'none');
    // loghi
    const lg = LOGO_DEFS.find(x => x.id === s.logo) || LOGO_DEFS[0], wm = WORDMARKS.find(x => x.id === s.word) || WORDMARKS[0];
    const logoEl = $('header .logo'); if (logoEl && logoEl._id !== lg.id) { logoEl._id = lg.id; logoEl.innerHTML = lg.svg; logoEl.classList.toggle('street', lg.street); }
    const bn = $('.brandname'); if (bn) { bn.textContent = wm.text; bn.className = 'brandname wm-' + wm.id; }
    // banco effetti: quelli spenti spariscono dalla scheda Effetti e dagli switch casuali
    const off = new Set(s.fxOff);
    $$('#fxGrid [data-fx]').forEach(b => b.hidden = off.has(b.dataset.fx));
    $$('#amSwitch option').forEach(o => { if (FX.some(f => f.id === o.value)) o.hidden = off.has(o.value); });
    if (window.decks && decks.A) for (const d of [decks.A, decks.B]) { d.renderOverview && d.renderOverview(); const cv = $('#wave' + d.id); if (cv) cv._k = null; }
  },
  fxEnabled(id) { return !this.s || !this.s.fxOff.includes(id); },
  open(sec) { this.prof = null; $('#settings').hidden = false; this.sec = sec || this.sec || 'look'; this.render(); },
  close() { $('#settings').hidden = true; },
  seg(key, opts) { return `<div class="seg st-seg" data-k="${key}">${opts.map(([v, l]) => `<button data-v="${v}" class="${String(this.s[key]) === String(v) ? 'on' : ''}">${l}</button>`).join('')}</div>`; },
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
    const s = this.s, c = this.colors(); let h = '';
    if (this.sec === 'look') {
      h += `<h3>Aspetto</h3>`;
      h += this.row('Colori dei deck', `<div class="st-pals">${DECK_PALETTES.map(p => `<button class="st-pal ${s.pal === p.id && !s.a && !s.b ? 'on' : ''}" data-pal="${p.id}" title="${p.name}"><i style="background:${p.a}"></i><i style="background:${p.b}"></i></button>`).join('')}
        <label class="st-color" title="Colore deck A"><input type="color" data-col="a" value="${c.a}"><span>A</span></label><label class="st-color" title="Colore deck B"><input type="color" data-col="b" value="${c.b}"><span>B</span></label></div>`, 'Bordo, waveform e comandi di ogni deck');
      h += this.row('Sfondo', this.seg('bg', BG_THEMES.map(t => [t.id, t.name])) + (s.bg === 'image' ? `<button class="st-img" id="stBgPick">Scegli immagine</button>` : ''));
      h += this.row('Sfondo dei deck', this.seg('deckBg', [['glass', 'Vetro'], ['tint', 'Colorato'], ['solid', 'Pieno'], ['clear', 'Trasparente']]));
      h += this.row('Waveform', this.seg('wave', [['deck', 'Colore deck'], ['rgb', 'Frequenze'], ['mono', 'Bianca']]), 'Frequenze: rosso bassi, verde medi, blu alti');
      h += this.row('Layout', this.seg('layout', [['standard', 'Standard'], ['compact', 'Compatto'], ['nowaves', 'Senza waveform grandi']]));
      h += this.row('Densità', this.seg('density', [['comfort', 'Comoda'], ['compact', 'Fitta']]));
      h += this.row('Animazioni', this.seg('motion', [['full', 'Complete'], ['reduced', 'Ridotte']]), 'Ridotte: meglio al buio e su PC lenti');
      h += this.row('Consigli', `<label class="toggle"><input type="checkbox" id="stCoach" ${Coach.on ? 'checked' : ''}><span class="sw"></span></label>`, 'Bordo leggero attorno al comando che ci starebbe adesso');
    } else if (this.sec === 'logo') {
      h += `<h3>Logo</h3><div class="st-sub">Simbolo a sinistra</div><div class="st-logos">${LOGO_DEFS.map(l => `<button class="st-logo ${s.logo === l.id ? 'on' : ''}" data-logo="${l.id}">${l.svg}<span>${l.name}</span></button>`).join('')}</div>`;
      h += `<div class="st-sub">Scritta al centro</div><div class="st-words">${WORDMARKS.map(w => `<button class="st-word ${s.word === w.id ? 'on' : ''}" data-word="${w.id}"><span class="brandname-demo wm-${w.id}">${w.text}</span><small>${w.name}</small></button>`).join('')}</div>`;
    } else if (this.sec === 'fx') {
      h += `<h3>Banco effetti</h3><div class="st-hint">Scegli quali switch vedere nella scheda Effetti e quali può usare l'Automix quando è su Casuale.</div><div class="st-fx">${FX.map(f => `<label class="st-fxi"><input type="checkbox" data-fxon="${f.id}" ${s.fxOff.includes(f.id) ? '' : 'checked'}><span class="sw"></span><b>${f.name}</b><small>${f.kind === 'blend' ? 'Blend' : 'FX'} · ${f.desc}</small></label>`).join('')}</div>
        <div class="st-actions"><button data-fxall="1">Tutti</button><button data-fxall="blend">Solo blend</button><button data-fxall="fx">Solo effetti</button></div>`;
    } else if (this.sec === 'account') {
      const st = window.MixMafiaLicense ? MixMafiaLicense.state : { tier: PLAN.tier };
      const L = window.MixMafiaLicense;
      h += `<h3>Account</h3>${this.profHtml()}<div class="st-rows">`;
      if (L && !L.linked) h += this.row('Accesso', `<button data-pf="link">Collega account</button>`, 'Così il profilo ti segue su ogni computer');
      h += this.row('Piano', `<span class="st-plan ${st.tier === 'free' ? '' : 'pro'}">${st.tier === 'free' ? 'Free' : 'Pro'}${st.license && st.license.until ? ' · fino al ' + new Date(st.license.until * 1000).toLocaleDateString('it-IT') : ''}</span>${L && L.linked ? '<button class="ghost" data-pf="bill">Fatturazione</button>' : ''}`);
      h += this.row('Codice', `<div class="st-code"><input id="stCode" placeholder="Inserisci codice" autocomplete="off" spellcheck="false" maxlength="40"><button class="primary" id="stCodeGo">Attiva</button></div><div class="st-msg" id="stCodeMsg"></div>`, 'Hai ricevuto un codice? Attiva qui il Pro');
      h += this.row('Il tuo stile', `<label class="toggle"><input type="checkbox" id="stLearn" ${SetMemory.on ? 'checked' : ''}><span class="sw"></span>${SetMemory.data.n ? SetMemory.data.n + ' mix imparati' : 'ancora nessun mix'}</label>`, 'L\'Automix impara dai tuoi mix a mano') + '</div>';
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
      const nav = t.closest('.st-nav button'); if (nav) { this.sec = nav.dataset.sec; this.prof = null; return this.render(); }
      const av = t.closest('[data-pfav]'); if (av) { this.prof = { ...this.prof, photo: MMAvatars.list[+av.dataset.pfav].src }; return this.profPaint(); }
      const pf = t.closest('[data-pf]'); if (pf) {
        const a = pf.dataset.pf;
        if (a === 'file') return Profile.choose().then(src => { if (src && this.prof) { this.prof = { ...this.prof, photo: src }; this.profPaint(); } });
        if (a === 'undo') { this.prof = Profile.get(); $('#pfName').value = this.prof.name; return this.profPaint(); }
        if (a === 'link') return MixMafiaLicense.link();
        if (a === 'bill') return MixMafiaLicense.openAccount('#fatturazione');
      }
      const sg = t.closest('.st-seg button'); if (sg) { const k = sg.parentNode.dataset.k; if (k === 'bg' && sg.dataset.v === 'image' && !this.bgUrl) { this.s.bg = 'image'; this.render(); return $('#stBgInput').click(); } return this.set(k, sg.dataset.v); }
      const pal = t.closest('[data-pal]'); if (pal) { this.s.a = ''; this.s.b = ''; return this.set('pal', pal.dataset.pal); }
      const lg = t.closest('[data-logo]'); if (lg) return this.set('logo', lg.dataset.logo);
      const wd = t.closest('[data-word]'); if (wd) return this.set('word', wd.dataset.word);
      const fa = t.closest('[data-fxall]'); if (fa) { const v = fa.dataset.fxall; this.s.fxOff = v === '1' ? [] : FX.filter(f => f.kind !== v).map(f => f.id); return this.set('fxOff', this.s.fxOff); }
      if (t.id === 'stBgPick') return $('#stBgInput').click();
      if (t.id === 'stCodeGo') return this.redeem();
    });
    ov.addEventListener('change', (e) => {
      const t = e.target;
      if (t.dataset.fxon) { const off = new Set(this.s.fxOff); t.checked ? off.delete(t.dataset.fxon) : off.add(t.dataset.fxon); if (off.size >= FX.length) { t.checked = true; toast('Lascia acceso almeno un effetto'); return; } return this.set('fxOff', [...off]); }
      if (t.id === 'stCoach') { if (Coach.on !== t.checked) Coach.toggle(); }
      if (t.id === 'stLearn') { SetMemory.on = t.checked; localStorage.setItem('mmLearn', t.checked ? '1' : '0'); const a = $('#amLearn'); if (a) a.checked = t.checked; }
    });
    ov.addEventListener('submit', (e) => { e.preventDefault(); if (e.target.id === 'pfForm') this.profSave(); });
    ov.addEventListener('input', (e) => { const t = e.target; if (t.id === 'pfName') { this.prof = { ...this.prof, name: t.value }; return this.profPaint(); } if (t.dataset.col) { this.s[t.dataset.col] = t.value; this.save(); } });
    ov.addEventListener('keydown', (e) => { if (e.target.id === 'stCode' && e.key === 'Enter') this.redeem(); e.stopPropagation(); if (e.key === 'Escape') this.close(); });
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
      if (lv > -0.6 && toP <= 4) return { el: k, why: `togli i bassi di ${out.id} sul cambio frase` };
      if (lv <= -0.6) { const f = out.ch && $(`.ch[data-ch="${out.id}"] .fader`); if (f && +f.value > 0.05) return { el: f, why: `abbassa ${out.id}` }; }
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
      if (cur.rel <= 0.55 && nxt.rel >= 0.8 && toP <= 2) return { el: L.el.querySelector('.loops [data-l="1"]'), why: 'prima del drop: loop di 1 beat' };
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
      ind.style.transform = `translateX(${x}px)`; ind.style.width = w + 'px'; ind.style.height = h + 'px'; ind.style.top = y + 'px'; ind.style.opacity = 1;
      this.last.set(this.key(seg), { x, w, h, y });
    }
  }
};
let zoomSec = 8;
function drawZoom(d, cv) {
  const cw = Math.round(cv.clientWidth * devicePixelRatio), ch = Math.round(cv.clientHeight * devicePixelRatio);
  if (cw < 1 || ch < 1) return; // canvas nascosto (layout senza waveform): un tile alto 0 fa fallire drawImage
  if (cv.width !== cw) cv.width = cw; if (cv.height !== ch) cv.height = ch;
  const W = cw, H = ch, g = cv._g || (cv._g = cv.getContext('2d'));
  g.clearRect(0, 0, W, H);
  const col = WAVE_PAL[d.id][1];
  if (!d.buffer) { g.fillStyle = '#3a4152'; g.font = `${12 * devicePixelRatio}px sans-serif`; g.fillText('Deck ' + d.id + ': vuoto', 12, H / 2 + 4); return; }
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
    // griglia
    const a = d.a, kA = Math.ceil(gBeatOf(a, t0)), kB = Math.floor(gBeatOf(a, t0 + span));
    for (let k = kA; k <= kB; k++) {
      const x = (gPosOfBeat(a, k) - t0) * pxPerSec;
      const isBar = ((k - a.barOffset) % 4 + 4) % 4 === 0, isPhrase = ((k - a.phraseOffset) % 32 + 32) % 32 === 0;
      g.fillStyle = isPhrase ? 'rgba(255,255,255,.55)' : isBar ? 'rgba(255,255,255,.28)' : 'rgba(255,255,255,.09)';
      g.fillRect(x, 0, isPhrase ? 2 : 1, isPhrase ? H : isBar ? H * 0.16 : H * 0.08);
    }
    // punti di mix dell'automix
    if (Automix.on && Automix.plan && Automix.lead === d) {
      const x = (d.posOfBeat(Automix.plan.m) - t0) * pxPerSec, x2 = (d.posOfBeat(Automix.plan.m + Automix.plan.L) - t0) * pxPerSec;
      g.fillStyle = 'rgba(255,255,255,.06)'; g.fillRect(x, 0, Math.max(2, x2 - x), H);
      g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(x, 0, 1.5 * devicePixelRatio, H); g.font = `600 ${10 * devicePixelRatio}px -apple-system,system-ui,sans-serif`; g.fillText('Mix', x + 5 * devicePixelRatio, H - 6 * devicePixelRatio);
    }
  } else { g.fillStyle = '#3a4152'; g.font = `${12 * devicePixelRatio}px sans-serif`; g.fillText('Analisi in corso…', 12, H / 2 + 4); }
  if (d.loop) { g.fillStyle = 'rgba(255,204,77,.18)'; g.fillRect((d.loop.start - t0) * pxPerSec, 0, (d.loop.end - d.loop.start) * pxPerSec, H); }
  const cx = (d.cue - t0) * pxPerSec; g.fillStyle = '#ffcc4d'; g.fillRect(cx - 1, 0, 2, H * 0.3);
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
  const chEl = $(`.ch[data-ch="${id}"]`);
  const k = chEl.querySelector(`[data-k="${key}"]`);
  if (k) { if (k.classList.contains('knob')) { k.dataset.v = v; knobRender(k); } else k.value = v; }
}
function setXfader(v) {
  $('#xfader').value = v;
  const gA = v <= 0.5 ? 1 : Math.cos((v - 0.5) * Math.PI), gB = v >= 0.5 ? 1 : Math.cos((0.5 - v) * Math.PI);
  if (ctx) { decks.A.ch.xf.gain.setTargetAtTime(gA, ctx.currentTime, 0.01); decks.B.ch.xf.gain.setTargetAtTime(gB, ctx.currentTime, 0.01); }
}
const meterPk = { A: { v: 0 }, B: { v: 0 } };
// colora la parte "piena" dei cursori (pitch dal centro, fader e master dal basso)
function rangeFills() {
  for (const r of $$('input[type=range]')) {
    const min = +r.min, max = +r.max, f = (r.value - min) / (max - min);
    if (r._f === f) continue; r._f = f;
    if (r.classList.contains('pitchSl') || r.id === 'xfader') { r.style.setProperty('--fa', Math.min(f, 0.5) * 100 + '%'); r.style.setProperty('--fb', Math.max(f, 0.5) * 100 + '%'); }
    else { r.style.setProperty('--fa', '0%'); r.style.setProperty('--fb', f * 100 + '%'); }
  }
  const m = +$('#master').value, db = m > 0 ? 20 * Math.log10(m * m * 1.1) : -Infinity;
  const t = isFinite(db) ? (db > 0 ? '+' : '') + db.toFixed(1) + ' dB' : '−∞ dB';
  if ($('#masterDb').textContent !== t) $('#masterDb').textContent = t;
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
let recorder = null, recChunks = [];
async function saveFile(filename, blob) {
  // dentro claude.ai il salvataggio passa dalla funzione downloads; altrove (browser, app desktop) è un normale download
  let dl = null;
  try { dl = window.claude && window.claude.use ? await window.claude.use('downloads') : null; } catch (e) { dl = null; }
  if (dl) {
    try { await dl.save({ filename, data: blob }); toast('Mix salvato'); } catch (e) { toast(e && e.code === 'declined' ? 'Salvataggio annullato' : 'Impossibile salvare il mix qui'); }
    return;
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename; document.body.appendChild(a); a.click(); a.remove();
  toast('Mix salvato nei download');
}
function toggleRec() {
  if (!requirePro('record')) return;
  audio(); resumeAudio();
  if (recorder) { recorder.stop(); return; }
  if (!window.MediaRecorder) { toast('Registrazione non supportata da questo browser'); return; }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg'].find(m => MediaRecorder.isTypeSupported(m)) || '';
  recorder = new MediaRecorder(recDest.stream, mime ? { mimeType: mime, audioBitsPerSecond: 256000 } : undefined); recChunks = [];
  recorder.ondataavailable = (e) => e.data.size && recChunks.push(e.data);
  recorder.onstop = () => {
    const blob = new Blob(recChunks, { type: recorder.mimeType || 'audio/webm' }); recorder = null; $('#rec').classList.remove('on'); $('#rec').querySelector('.lbl').textContent = 'Rec';
    const d = new Date(), pad = (n) => String(n).padStart(2, '0');
    const filename = `mix-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.webm`;
    SetHistory.recStop(filename); saveFile(filename, blob);
  };
  recorder.start(1000); SetHistory.recStart(); $('#rec').classList.add('on'); $('#rec').querySelector('.lbl').textContent = 'Stop';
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
    const db = this.parse(buf), find = DJImport.finder(), keys = new Map(); let matched = 0, cues = 0, grids = 0;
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
const Usb = {
  dev: null, busy: false, tracks: 0, SKIP: /^(\.|\$|System Volume Information$|RECYCLER$|PIONEER$|Engine Library$|_Serato_)/i,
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
  fromDesktop(root, name) {
    const A = window.mmUsb, ab = (u) => u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength);
    return {
      name, root, kind: 'desktop',
      list: (rel) => A.list(root, rel),
      async file(rel, info) {
        const st = info || await A.stat(root, rel), nm = rel.split('/').pop();
        const lazy = (s, e) => ({ arrayBuffer: async () => ab(await A.read(root, rel, s, e)) });
        return { name: nm, size: st.size, lastModified: Math.round(st.mtime), type: '', arrayBuffer: () => lazy(0, st.size).arrayBuffer(), slice: (s, e) => lazy(s, Math.min(e == null ? st.size : e, st.size)) };
      },
      async bytes(rel) { return new Uint8Array(await A.read(root, rel)); }
    };
  },
  // tutti i brani audio della chiavetta con la loro cartella (salta le cartelle di sistema e dei software DJ)
  async index(fs) {
    const out = [], q = [['', 0]];
    while (q.length && out.length < 20000) {
      const [rel, depth] = q.shift(); let ents = [];
      try { ents = await fs.list(rel); } catch (e) { continue; }
      for (const e of ents) {
        const p = rel ? rel + '/' + e.name : e.name;
        if (e.dir) { if (depth < 8 && !this.SKIP.test(e.name)) q.push([p, depth + 1]); }
        else if (AUDIO_EXT.test(e.name) && !e.name.startsWith('._')) out.push({ rel: p, dir: rel, name: e.name.toLowerCase(), info: e.size != null ? { size: e.size, mtime: e.mtime } : null });
      }
    }
    return out;
  },
  async tryBytes(fs, rel) { try { return await fs.bytes(rel); } catch (e) { return null; } },
  async scan(fs) {
    if (this.busy) return; this.busy = true; this.dev = fs; this.render('Leggo la chiavetta…');
    try {
      const eng = await this.tryBytes(fs, 'Engine Library/Database2/m.db'), pdb = await this.tryBytes(fs, 'PIONEER/rekordbox/export.pdb');
      const idx = await this.index(fs);
      // quali brani servono: quelli nei database; senza database tutti i brani audio della chiavetta
      let want = null;
      if (eng || pdb) {
        want = new Set();
        if (eng) { try { const db = SQLiteRO.open(eng.buffer.slice(eng.byteOffset, eng.byteOffset + eng.byteLength)); for (const r of db.select('Track') || []) want.add(DJImport.base(r.filename || r.path)); } catch (e) { console.warn(e); } }
        if (pdb) { try { for (const r of RekordboxPdb.parse(pdb).tracks.values()) want.add(DJImport.base(r.file || r.path)); } catch (e) { console.warn(e); } }
      }
      // Serato: i crate della chiavetta (_Serato_/Subcrates)
      const crates = [];
      try { for (const e of await fs.list('_Serato_/Subcrates')) if (!e.dir && /\.crate$/i.test(e.name)) { const b = await this.tryBytes(fs, '_Serato_/Subcrates/' + e.name); if (b) crates.push([e.name, b]); } } catch (e) { }
      if (crates.length) { want = want || new Set(); for (const c of crates) { try { for (const p of DJImport.cratePaths(c[1])) want.add(DJImport.base(p)); } catch (e) { console.warn(e); } } }
      // prima i brani delle playlist (analizzati subito), poi gli altri: si vedono nelle cartelle e si analizzano quando li apri
      const files = [], dirs = new Map(), lazy = new Set();
      if (want) idx.sort((x, y) => want.has(y.name) - want.has(x.name));
      for (let i = 0; i < idx.length && i < 8000; i += 24) {
        const got = await Promise.all(idx.slice(i, i + 24).map(async v => { try { return [v, await fs.file(v.rel, v.info)]; } catch (e) { return null; } }));
        for (const g of got) if (g) { files.push(g[1]); dirs.set(g[1], [g[0].dir]); if (want && !want.has(g[0].name)) lazy.add(g[1]); }
      }
      await addFiles(files, { usb: fs.name, quiet: true, dirs, lazy });
      const msgs = [];
      if (eng) { try { msgs.push((await EngineDJ.importFile(new Blob([eng]), fs.name)).msg); } catch (e) { msgs.push('Engine DJ: database non leggibile'); console.warn(e); } }
      if (pdb) { try { msgs.push((await RekordboxPdb.import(pdb, (p) => fs.bytes(p.replace(/^\/+/, '')), fs.name)).msg); } catch (e) { msgs.push('rekordbox: database non leggibile'); console.warn(e); } }
      if (crates.length) { try { msgs.push(DJImport.serato(crates, fs.name).msg); } catch (e) { msgs.push('Serato: crate non leggibili'); console.warn(e); } }
      Playlists.save();
      this.tracks = lib.tracks.filter(t => t.usb === fs.name).length;
      toast(`Chiavetta "${fs.name}": ${this.tracks} brani${msgs.length ? ' · ' + msgs.join(' · ') : (want ? '' : ' (nessun database Engine o rekordbox: aggiunti i brani delle cartelle)')}`, 8000);
      renderLibrary();
    } catch (e) { console.warn(e); toast('Non riesco a leggere la chiavetta'); }
    this.busy = false; this.render();
    // prima volta con questa chiavetta: si apre la prima sorgente, le altre restano chiuse
    { const g = ['engine', 'rekordbox', 'serato'].map(s => s + '|' + fs.name), n = g.find(x => Playlists.roots(x).length), key = n ? 'g:' + n : 'gd:' + fs.name; if (![...g.map(x => 'g:' + x), 'gd:' + fs.name].some(k => Playlists.open.has(k) || Playlists.open.has('!' + k))) Playlists.setOpen(key, true); }
    Playlists.renderSide(); updateLibHeader();
  },
  // scollega: tolgo dalla libreria i brani della chiavetta (non quelli sui deck)
  detach(quiet) {
    const name = this.dev && this.dev.name; if (!name) return;
    const keep = new Set([decks.A.track, decks.B.track]);
    lib.tracks = lib.tracks.filter(t => t.usb !== name || keep.has(t));
    Automix.queue = Automix.queue.filter(t => lib.tracks.includes(t)); Automix.renderQueue && Automix.renderQueue();
    this.dev = null; this.tracks = 0; { const n = Playlists.atView(lib.view); if (lib.view === 'usb' || (n && n.dev === name)) setLibView('all'); else renderLibrary(); }
    Playlists.renderSide();
    updateCounts(); this.render(); if (!quiet) toast('Chiavetta scollegata');
  },
  async pick() {
    if (window.mmUsb) { // app desktop: la trova da sola; a mano si può indicare qualsiasi chiavetta o cartella
      const d = window.mmUsb.pick ? await window.mmUsb.pick() : null; if (d) { if (this.dev) this.detach(true); await this.scan(this.fromDesktop(d.root, d.name)); }
      return;
    }
    let h; try { h = await window.showDirectoryPicker({ id: 'mm-usb', mode: 'read' }); } catch (e) { return; }
    DB.put('meta', '__usbHandle', h); this.saved = h; await this.scan(this.fromHandle(h));
  },
  async reconnect() {
    const h = this.saved; if (!h) return this.pick();
    try { if ((await h.requestPermission({ mode: 'read' })) !== 'granted') return; } catch (e) { return this.pick(); }
    await this.scan(this.fromHandle(h));
  },
  render(msg) {
    const el = $('#usbBox'); if (!el) return;
    if (!this.supported()) { el.innerHTML = ''; return; }
    const ic = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 3h8v6H8z"/><path d="M6 9h12v8a4 4 0 0 1-4 4h-4a4 4 0 0 1-4-4z"/><path d="M10.5 5.5h0M13.5 5.5h0"/></svg>';
    if (msg) { el.innerHTML = `<button disabled>${ic}<span>${escapeHtml(msg)}</span></button>`; return; }
    if (this.dev) { el.innerHTML = `<div class="usbrow"><button data-lv="usb" class="${lib.view === 'usb' ? 'on' : ''}" title="Brani della chiavetta">${ic}<span>${escapeHtml(this.dev.name)}</span> <span class="cnt">${this.tracks}</span></button><button class="ib" id="usbOff" title="Scollega la chiavetta"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M12 4l7 8H5z"/><path d="M5 17h14"/></svg></button></div>`; return; }
    if (window.mmUsb) { el.innerHTML = `<button id="usbGo" title="La chiavetta con Engine DJ, rekordbox o Serato si collega da sola. Se non la vedi, clicca e scegli tu la chiavetta o la cartella">${ic}<span>Collega chiavetta</span></button>`; return; }
    el.innerHTML = this.saved ? `<button id="usbGo" title="Rileggi la chiavetta scelta l'ultima volta">${ic}<span>Ricollega "${escapeHtml(this.saved.name)}"</span></button>` : `<button id="usbGo" title="Scegli la chiavetta (o una cartella): la prossima volta si ricollega da sola">${ic}<span>Collega chiavetta</span></button>`;
  },
  async init() {
    const el = $('#usbBox'); if (!el) return;
    el.addEventListener('click', (e) => {
      if (e.target.closest('#usbOff')) { this.detach(); if (!window.mmUsb) { this.saved = null; DB.del('meta', '__usbHandle'); this.render(); } return; }
      if (e.target.closest('#usbGo')) this.saved ? this.reconnect() : this.pick();
    });
    this.render();
    if (window.mmUsb) {
      const sync = async (list) => {
        const cur = this.dev && this.dev.root;
        if (cur && !list.some(d => d.root === cur)) this.detach();
        if (!this.dev && list.length) await this.scan(this.fromDesktop(list[0].root, list[0].name));
      };
      window.mmUsb.onChange(sync); sync(await window.mmUsb.drives()); return;
    }
    if (!window.showDirectoryPicker) return;
    const h = await DB.get('meta', '__usbHandle').catch(() => null); if (!h || !h.queryPermission) return;
    this.saved = h; this.render();
    try { if ((await h.queryPermission({ mode: 'read' })) === 'granted') await this.scan(this.fromHandle(h)); } catch (e) { }
  }
};

// ======================= Storico dei set =======================
// Ogni brano che resta in onda (deck in play e udibile) per almeno 20 s entra nella scaletta della serata.
// Una serata finisce dopo 3 ore senza brani. Se registri, la scaletta ha anche i tempi della registrazione.
const SetHistory = {
  data: [], MIN: 20, GAP: 3 * 3600e3, _t: 0,
  TRASH: '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg>',
  async load() { try { const d = await DB.get('meta', '__history'); if (Array.isArray(d)) this.data = d; } catch (e) { } },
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
      if (d._logged || !this.audible(d)) continue;
      d._heard += dt;
      if (d._heard >= this.MIN) { d._logged = true; this.log(d, Date.now() - d._heard * 1000); }
    }
  },
  log(d, at) {
    const t = d.track, s = this.cur(true), v = trackView(t);
    s.items.push({ at: Math.round(at), key: t.key, name: t.name, title: t.title || parseName(t.name).title, artist: t.artist || '', bpm: v ? Math.round(v.bpm) : 0, tone: v && v.key ? (v.key.camelot || v.key.name || String(v.key)) : '', deck: d.id, auto: !!Automix.on });
    s.end = Date.now(); this.save(); if (!$('#history').hidden) this.render();
  },
  recStart() { const s = this.cur(true); s.rec.push({ start: Date.now(), dur: 0, name: '' }); s.end = Date.now(); this.save(); },
  recStop(name) { const s = this.cur(false); const r = s && s.rec[s.rec.length - 1]; if (r && !r.dur) { r.dur = Math.round((Date.now() - r.start) / 1000); r.name = name; this.save(); } },
  // --- esportazioni ---
  hm(ms) { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); },
  ts(sec) { sec = Math.max(0, Math.round(sec)); const h = Math.floor(sec / 3600), m = Math.floor(sec / 60) % 60, x = sec % 60, p = (n) => String(n).padStart(2, '0'); return (h ? h + ':' + p(m) : p(m)) + ':' + p(x); },
  day(ms) { return new Date(ms).toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }); },
  line(it) { return (it.artist ? it.artist + ' – ' : '') + it.title; },
  // tempi rispetto alla registrazione: il brano già in onda quando parte il Rec è a 00:00
  recTimes(s) {
    const r = s.rec.find(x => x.dur) || s.rec[0]; if (!r) return null;
    const end = r.start + (r.dur ? r.dur * 1000 : 1e15), out = [];
    s.items.forEach((it, i) => { const nx = s.items[i + 1]; if (it.at < end && (it.at >= r.start || !nx || nx.at > r.start)) out.push({ it, sec: (it.at - r.start) / 1000 }); });
    return { r, list: out };
  },
  text(s, withRec) {
    const rt = withRec ? this.recTimes(s) : null;
    const head = `Set del ${this.day(s.start)} · ${s.items.length} brani\n\n`;
    if (rt) return head + rt.list.map(x => `${this.ts(x.sec)} ${this.line(x.it)}`).join('\n') + '\n\nMixato con MixMafia';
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
  // --- pannello ---
  open() { $('#history').hidden = false; const s = this.data[this.data.length - 1]; this.sel = this.sel && this.data.some(x => x.id === this.sel) ? this.sel : s && s.id; this.render(); },
  close() { $('#history').hidden = true; },
  render() {
    const ov = $('#history'), nav = ov.querySelector('.hs-list'), body = ov.querySelector('.st-body');
    const list = this.data.slice().reverse();
    nav.innerHTML = list.length ? list.map(s => `<button data-hs="${s.id}" class="${s.id === this.sel ? 'on' : ''}"><b>${new Date(s.start).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' })}</b><span>${this.hm(s.start)} · ${s.items.length} brani${s.rec.length ? ' · rec' : ''}</span></button>`).join('') : '<div class="hint" style="padding:8px 10px">Ancora nessun set</div>';
    const s = this.data.find(x => x.id === this.sel);
    if (!s) { body.innerHTML = `<h3>Storico dei set</h3><div class="hs-empty"><p>Qui trovi la scaletta di ogni serata: ogni brano che resta in onda per almeno 20 secondi viene segnato con l'ora.</p><p>Se registri il set, la scaletta ha anche i tempi della registrazione, pronti per Mixcloud o YouTube.</p></div>`; return; }
    const dur = Math.max(0, (s.end - s.start) / 1000), rt = this.recTimes(s), rmap = new Map(rt ? rt.list.map(x => [x.it, this.ts(x.sec)]) : []);
    body.innerHTML = `<h3>${escapeHtml(this.day(s.start))}</h3>
      <div class="hs-sub">${this.hm(s.start)}–${this.hm(s.end)} · ${this.ts(dur)} · ${s.items.length} brani${rt ? ` · registrazione ${this.ts(rt.r.dur || 0)}${rt.r.name ? ' (' + escapeHtml(rt.r.name) + ')' : ''}` : ''}</div>
      <div class="hs-acts"><button data-ha="copy" class="primary">Copia per i social</button>${rt ? '<button data-ha="copyrec" title="Scaletta con i minuti della registrazione (Mixcloud, YouTube, SoundCloud)">Copia con tempi del Rec</button>' : ''}<button data-ha="txt">Testo</button><button data-ha="m3u">m3u</button><button data-ha="csv">CSV</button><button data-ha="pl" title="Crea una playlist con questi brani">Playlist</button><div class="spacer"></div><button data-ha="del" class="ghost ib" title="Elimina questo set dallo storico" aria-label="Elimina"><svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 13h10l1-13M9 7V4h6v3"/></svg></button></div>
      <ol class="hs-items">${s.items.map((it, i) => `<li style="--i:${Math.min(i, 20)}"><span class="hs-t">${rmap.has(it) ? `<em>${rmap.get(it)}</em>` : ''}${this.hm(it.at)}</span><span class="hs-n">${i + 1}</span><span class="hs-tt"><b>${escapeHtml(it.title)}</b>${it.artist ? `<small>${escapeHtml(it.artist)}</small>` : ''}</span><span class="hs-m">${it.bpm || ''}${it.tone ? ' · ' + escapeHtml(it.tone) : ''}</span><span class="dotc" style="background:var(--${it.deck === 'A' ? 'a' : 'b'})" title="Deck ${it.deck}${it.auto ? ' · Automix' : ''}"></span></li>`).join('') || '<li class="hint">Nessun brano ancora</li>'}</ol>`;
  },
  act(a) {
    const s = this.data.find(x => x.id === this.sel); if (!s) return;
    if (a === 'copy') this.copy(this.text(s, false));
    else if (a === 'copyrec') this.copy(this.text(s, true));
    else if (a === 'txt') saveFile(this.fname(s, 'txt'), new Blob([this.text(s, !!this.recTimes(s))], { type: 'text/plain' }));
    else if (a === 'm3u') saveFile(this.fname(s, 'm3u'), new Blob([this.m3u(s)], { type: 'audio/x-mpegurl' }));
    else if (a === 'csv') saveFile(this.fname(s, 'csv'), new Blob(['\ufeff' + this.csv(s)], { type: 'text/csv' }));
    else if (a === 'pl') { const keys = s.items.map(it => lib.tracks.some(t => t.key === it.key) ? it.key : 'rb-missing|' + it.name.toLowerCase()); Playlists.create('Set ' + new Date(s.start).toLocaleDateString('it-IT'), keys, 'storico'); Playlists.save(); Playlists.renderSide(); toast('Playlist creata dal set'); }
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
      const a = e.target.closest('[data-ha]'); if (a) this.act(a.dataset.ha);
    });
    this.load();
  }
};

// ======================= Bind generale =======================
let decks = {};
function init() {
  audio();
  decks = { A: new Deck('A'), B: new Deck('B') };
  deckHtmlBind(decks.A); deckHtmlBind(decks.B); setFocusDeck(decks.A);
  bindMixer();
  Analyzer.init();
  // "tempo originale": icona invece dello 0 (si capiva poco)
  $$('.pitch .reset').forEach(b => { b.innerHTML = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 12a8 8 0 1 0 2.4-5.7"/><path d="M4 4v4.5h4.5"/></svg>'; b.setAttribute('aria-label', 'Tempo originale'); });
  updateDeckUI(decks.A); updateDeckUI(decks.B); updateCounts();
  Playlists.load().then(restoreLibrary);
  Midi.renderPanel();
  if (Midi.supported() && navigator.permissions) navigator.permissions.query({ name: 'midi' }).then(p => { if (p.state === 'granted') Midi.init(false); }).catch(() => {});

  $('#addFiles').onclick = () => $('#fileInput').click();
  $('#addFolder').onclick = () => $('#folderInput').click();
  $('#fileInput').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  $('#folderInput').onchange = (e) => { addFiles(e.target.files); e.target.value = ''; };
  $('#search').oninput = (e) => { lib.q = e.target.value; renderLibrary(); };
  $('#bpmRange').onchange = () => { lib.tracks.forEach(t => { if (t.lazy) return; t.a = null; Analyzer.enqueue(t); }); toast('Rianalisi con il nuovo intervallo BPM'); };
  $$('th[data-sort]').forEach(th => th.onclick = () => { const k = th.dataset.sort; lib.sort = { k, dir: lib.sort.k === k ? -lib.sort.dir : 1 }; lib.order = 'pl'; updateLibHeader(); renderLibrary(); });
  const libEl = $('#lib');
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
  $('#libBody').addEventListener('dragstart', (e) => { const tr = e.target.closest('tr.trk'); if (tr) { e.dataTransfer.setData('text/x-track', tr.dataset.id); e.dataTransfer.effectAllowed = 'copy'; } });
  $('#libBody').addEventListener('click', (e) => {
    const tr = e.target.closest('tr.trk'); if (!tr) return; const t = byId(tr.dataset.id);
    const act = e.target.dataset.act;
    if (act === 'A' || act === 'B') { decks[act].load(t); setFocusDeck(decks[act]); }
    else if (act === 'Q') { Automix.add(t); toast('In scaletta: ' + t.title); }
    else if (act === 'M') { selectTrack(t); showTab('mashup'); }
    else if (act === 'X') removeTrack(t);
    else if (act === 'P') Playlists.addTrack(Playlists.target(), t);
    else if (act === 'PX' || act === 'up' || act === 'down') { const p = Playlists.byId(lib.view.slice(3)); if (!p) return; if (act === 'PX') Playlists.removeTrack(p, t); else Playlists.move(p, t, act === 'up' ? -1 : 1); }
    else { if (t.lazy) prepTrack(t); selectTrack(t); }
  });
  $('#libBody').addEventListener('dblclick', (e) => { const tr = e.target.closest('tr.trk'); if (!tr || e.target.dataset.act) return; const t = byId(tr.dataset.id); const d = !decks.A.playing ? decks.A : !decks.B.playing ? decks.B : null; if (d) d.load(t); else toast('Entrambi i deck sono in riproduzione'); });

  $$('.tabs button').forEach(b => b.onclick = () => showTab(b.dataset.tab));
  // banco effetti
  const fxGrid = $('#fxGrid');
  fxGrid.innerHTML = FX.map(f => `<button class="fxcard ${f.kind}${f.id === Automix.fxChoice ? ' on' : ''}" data-fx="${f.id}" title="${f.desc}"><span class="fxk">${f.kind === 'blend' ? 'Blend' : 'FX'}</span><b>${f.name}</b></button>`).join('');
  fxGrid.onclick = (e) => { const b = e.target.closest('[data-fx]'); if (!b) return; Automix.fxChoice = b.dataset.fx; $$('.fxcard').forEach(x => x.classList.toggle('on', x === b)); };
  $('#fxGo').onclick = () => Automix.fxSwitch(Automix.fxChoice);
  $('#fxUse').onclick = () => { $('#amSwitch').value = Automix.fxChoice; $('#amSwitch').onchange(); toast('Automix: userà sempre "' + STYLE_NAMES[Automix.fxChoice] + '" finché non rimetti Casuale'); };
  { const ck = $('#amAuto'), lb = $('#amAutoLbl'); ck.onchange = () => { lb.textContent = ck.checked ? 'completo' : 'parziale'; if (Automix.on && !Automix.plan && !Automix.trans) Automix.prepareNext(); }; }
  $('#amSwitch').innerHTML = '<option value="random">Casuale</option><option value="auto">Scelto dall\'Automix</option>' + FX.map(f => `<option value="${f.id}">${f.name}</option>`).join('');
  $('#amSwitch').onchange = () => { if (Automix.on && Automix.plan && Automix.lead && !Automix.trans) Automix.plan = Automix.makePlan(Automix.lead, Automix.lead.other, Automix.plan.mode); Automix.status(); };
  // viste
  $$('#viewSeg button').forEach(b => b.onclick = () => { document.body.classList.toggle('browse', b.dataset.view === 'browse'); $$('#viewSeg button').forEach(x => x.classList.toggle('on', x === b)); setTimeout(() => { decks.A.renderOverview(); decks.B.renderOverview(); }, 50); });
  Playlists.bind();
  $('#rbImport').onclick = () => $('#rbInput').click();
  $('#rbInput').onchange = async (e) => { const fs = [...e.target.files]; e.target.value = ''; if (fs.length) await DJImport.importFiles(fs); };
  $('#mashList').addEventListener('click', (e) => {
    const tId = e.target.dataset.try, qId = e.target.dataset.q;
    if (tId) Mashup.tryPair(Mashup.base, byId(tId));
    if (qId) { Automix.add(byId(qId)); toast('In scaletta'); }
  });
  $('#infoBody').addEventListener('click', (e) => {
    const m = e.target.dataset.mult; if (!m || !lib.sel) return;
    const t = lib.sel; t.bpmMult = +m; saveTrackMeta(t); renderRow(t); Info.render(t);
    for (const d of [decks.A, decks.B]) if (d.track === t) { d.a = gridView(t); d.renderOverview(); updateDeckUI(d); }
  });
  $('#amToggle').onclick = () => Automix.on ? Automix.stop() : Automix.start();
  $('#amNow').onclick = () => Automix.mixNow();
  $('#amFill').onclick = () => Automix.fill();
  $('#amClear').onclick = () => Automix.clear();
  $('#amLen').onchange = () => { if (Automix.on && Automix.plan && Automix.lead) Automix.plan = Automix.makePlan(Automix.lead, Automix.lead.other); };
  $('#amState').addEventListener('click', (e) => { const b = e.target.closest('[data-ent]'); if (b) setNextEntry(b.dataset.ent); });
  $('#queue').addEventListener('click', (e) => { if (e.target.dataset.qe != null) { const t = Automix.queue[+e.target.dataset.qe]; t.entry = nextEntry(t.entry); Automix.renderQueue(); return; } const qa = e.target.dataset.qa, i = +e.target.dataset.i; if (qa === 'up') Automix.move(i, -1); if (qa === 'down') Automix.move(i, 1); if (qa === 'rm') Automix.remove(i); });
  $('#zoomIn').onclick = () => { zoomSec = Math.max(2, zoomSec / 1.5); };
  $('#zoomOut').onclick = () => { zoomSec = Math.min(40, zoomSec * 1.5); };
  $('#rec').onclick = toggleRec;
  $('#helpBtn').onclick = () => $('#help').hidden = false;
  SetMemory.load(); $('#amLearn').checked = SetMemory.on; $('#amLearn').onchange = (e) => { SetMemory.on = e.target.checked; localStorage.setItem('mmLearn', SetMemory.on ? '1' : '0'); };
  $('#amLearnInfo').onclick = (e) => { e.preventDefault(); if (!SetMemory.data.n) return; const n = Date.now(); if (n - (SetMemory._rc || 0) < 3000) { SetMemory._rc = 0; SetMemory.reset(); } else { SetMemory._rc = n; toast('Clicca di nuovo per dimenticare lo stile imparato'); } };
  for (const b of $$('.livemash')) b.onclick = () => LiveMash.toggle();
  Settings.init(); SetHistory.bind(); Usb.init();
  { const q = $('#quantize'), setQ = (on) => { q.checked = on; q.classList.toggle('on', on); q.setAttribute('aria-pressed', on); localStorage.setItem('mmQuantize', on ? '1' : '0'); }; setQ(localStorage.getItem('mmQuantize') !== '0'); q.onclick = () => setQ(!q.checked); }
  $('#coachBtn').classList.toggle('on', Coach.on); $('#coachBtn').onclick = () => Coach.toggle();
  $('#helpClose').onclick = () => $('#help').hidden = true;
  document.addEventListener('keydown', (e) => {
    if (e.target.matches('input[type=search],input[type=text],select')) return;
    if (e.code === 'Space' && e.target.matches('button')) e.target.blur();
    const k = e.key.toLowerCase();
    if (e.code === 'Space') {
      e.preventDefault();
      // Spazio = play/pausa del deck selezionato; Shift+Spazio = l'altro deck
      const d = e.shiftKey ? focusDeck.other : focusDeck;
      if (!d.buffer && d.other.buffer && !e.shiftKey) { setFocusDeck(d.other); d.other.toggle(); } else d.toggle();
      return;
    }
    if (e.target.matches('input[type=range]') && /^arrow/.test(k)) return;
    const map = { z: () => decks.A.cueBtn(), x: () => decks.A.toggle(), c: () => decks.A.sync(), ',': () => decks.B.cueBtn(), '.': () => decks.B.toggle(), '-': () => decks.B.sync(),
      arrowleft: () => setFocusDeck(decks.A), arrowright: () => setFocusDeck(decks.B), a: () => Automix.on ? Automix.stop() : Automix.start(), m: () => Automix.mixNow(), f: () => Automix.fxSwitch(Automix.fxChoice) };
    if (map[k] && !e.ctrlKey && !e.metaKey) { e.preventDefault(); map[k](); }
  });
  window.addEventListener('resize', () => { decks.A.renderOverview(); decks.B.renderOverview(); });
  window.addEventListener('beforeunload', (e) => { if (decks.A.playing || decks.B.playing) { e.preventDefault(); e.returnValue = ''; } });

  const LE = { waveA: $('#waveA'), waveB: $('#waveB'), vuA: $('#vuA'), vuB: $('#vuB'), pkA: $('#pkA'), pkB: $('#pkB') };
  let frame = 0, lastT = 0, lastErr = '';
  // la prossima chiamata si prenota subito: un errore in un disegno non deve fermare per sempre tutta l'interfaccia
  const loop = (t) => {
    requestAnimationFrame(loop);
    if (document.hidden || t - lastT < 11.5) return; // sui monitor a 120-240 Hz bastano 60-80 disegni al secondo
    lastT = t; frame++;
    try { draw(); } catch (e) { if (lastErr !== e.message) { lastErr = e.message; console.error('Interfaccia:', e); } }
  };
  const draw = () => {
    for (const d of [decks.A, decks.B]) {
      updateDeckLive(d);
      const cv = LE['wave' + d.id];
      // ridisegna la waveform solo se qualcosa è cambiato (posizione, tempo, loop, cue, dimensioni)
      const key = d.buffer ? `${d.pos.toFixed(4)}|${d.rate}|${zoomSec}|${d.loop ? d.loop.start : ''}|${d.cue}|${d.hot.join()}|${cv.clientWidth}|${cv.clientHeight}|${d.a ? 1 : 0}|${d.track && d.track.bpmMult}|${Automix.on ? 1 : 0}|${Automix.plan ? Automix.plan.m + ':' + Automix.plan.L : ''}` : 'e' + cv.clientWidth;
      if (cv._k !== key) { cv._k = key; drawZoom(d, cv); }
    }
    if (ctx) for (const id of ['A', 'B']) {
      const lv = decks[id].ch.level(), db = lv > 0 ? 20 * Math.log10(lv) : -99;
      const h = clamp((db + 48) / 48, 0, 1) * 100, pk = meterPk[id];
      pk.v = h >= pk.v ? h : Math.max(0, pk.v - 0.6);
      const tf = `scaleY(${(h / 100).toFixed(2)})`, vu = LE['vu' + id], pe = LE['pk' + id];
      if (vu._t !== tf) { vu._t = tf; vu.style.transform = tf; }
      const pb = pk.v.toFixed(0); if (pe._b !== pb) { pe._b = pb; pe.style.transform = `translateY(calc(${100 - pb}% - 2px))`; pe.classList.toggle('hot', pk.v > 87.5); }
    }
    if (frame % 3 === 0) rangeFills();
    if (frame % 6 === 0) SegInd.tick();
    markLiveDeck(); Coach.tick(); SetMemory.tick(); MixHud.tick(); SetHistory.tick();
  };
  document.addEventListener('click', () => requestAnimationFrame(() => SegInd.tick()));
  requestAnimationFrame(loop);
  window.__dj = { Usb, RekordboxPdb, SetHistory, EngineDJ, SQLiteRO, DJImport, Settings, LiveMash, SetMemory, Coach, SegInd, get ctx() { return ctx; }, Midi, Playlists, Rekordbox, setLibView,  decks, lib, Automix, Mashup, addFiles, compat, bestTempoRatio, keyRelation };
}
let focusDeck = null;
function setFocusDeck(d) { focusDeck = d; for (const x of [decks.A, decks.B]) x.el.classList.toggle('focus', x === d); }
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
function showTab(name) { $$('.tabs button').forEach(b => b.classList.toggle('on', b.dataset.tab === name)); $$('.tabbody').forEach(b => b.hidden = b.id !== 'tab-' + name); if (name === 'mashup') Mashup.render(); if (name === 'info') Info.render(lib.sel); }

/*__MIDI__*/
init();
})();
