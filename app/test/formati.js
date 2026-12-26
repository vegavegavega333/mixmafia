// AIFF che suonano (nessun Chrome li legge da solo) e titolo/artista presi anche da FLAC, M4A, WAV e AIFF.
// I file si costruiscono qui, senza ffmpeg. uso: node build.js && node test/formati.js
const { chromium } = require('playwright'), path = require('path');
const cat = (...a) => Buffer.concat(a.map((x) => (typeof x === 'string' ? Buffer.from(x, 'latin1') : x))), be = (n, s) => { const b = Buffer.alloc(s); b.writeUIntBE(n, 0, s); return b; }, le = (n, s = 4) => { const b = Buffer.alloc(s); b.writeUIntLE(n, 0, s); return b; };
const ck = (id, d, L) => cat(id, L ? le(d.length) : be(d.length, 4), d, d.length & 1 ? '\0' : ''), SR = 44100, N = SR * 2;
const id3 = (o) => { const f = Object.entries(o).map(([k, v]) => cat(k, be(Buffer.byteLength(v) + 1, 4), '\0\0\x03', Buffer.from(v))), b = cat(...f), n = b.length; return cat('ID3\x03\0\0', Buffer.from([n >> 21 & 127, n >> 14 & 127, n >> 7 & 127, n & 127]), b); };
const wave = (i, c) => Math.sin(i * (c ? 0.05 : 0.031)) * 0.6;
// k: '' = AIFF, altrimenti la scrittura dichiarata in un AIFC
const aiff = (bits, k, tags) => {
  const B = bits / 8, d = Buffer.alloc(N * 2 * B); for (let i = 0, o = 0; i < N; i++) for (let c = 0; c < 2; c++, o += B) { const x = wave(i, c); if (k === 'fl32') d.writeFloatBE(x, o); else if (k === 'sowt') d.writeInt16LE(Math.round(x * 32767), o); else d.writeIntBE(Math.round(x * (2 ** (bits - 1) - 1)), o, B); }
  const comm = cat(be(2, 2), be(N, 4), be(bits, 2), be(0x400e, 2), be(SR * 65536, 4), Buffer.alloc(4), k ? cat(k, '\0\0') : '');
  return cat('FORM', be(0, 4), k ? 'AIFC' : 'AIFF', ck('COMM', comm), tags ? ck('NAME', Buffer.from('nome del formato')) : '', ck('SSND', cat(Buffer.alloc(8), d)), tags ? ck('ID3 ', id3(tags)) : '');
};
(async () => {
  const b = await chromium.launch(), p = await b.newPage(), errs = []; p.on('pageerror', (e) => errs.push(e.message));
  let bad = 0; const ok = (n, c, x) => { if (!c) bad++; console.log(c ? 'ok  ' : 'NO  ', n, x === undefined ? '' : JSON.stringify(x)); };
  await p.goto('file://' + path.resolve(__dirname, '../dist/index.html')); await p.waitForFunction(() => window.__dj);
  const wav = (extra) => cat('RIFF', le(0), 'WAVE', ck('fmt ', cat(le(1, 2), le(1, 2), le(SR), le(SR * 2), le(2, 2), le(16, 2)), 1), ck('data', Buffer.alloc(SR), 1), extra);
  const vc = (L) => { const c = cat(le(3), 'app', le(L.length), ...L.map((s) => cat(le(Buffer.byteLength(s)), Buffer.from(s)))); return cat('fLaC', '\x84', be(c.length, 3), c, Buffer.alloc(40)); };
  const box = (id, ...d) => { const x = cat(...d); return cat(be(x.length + 8, 4), id, x); }, it = (k, v) => box(k, box('data', be(1, 4), be(0, 4), Buffer.from(v)));
  const m4a = cat(box('ftyp', 'M4A \0\0\0\0'), box('moov', box('udta', box('meta', be(0, 4), box('ilst', it('\xa9nam', 'Però'), it('\xa9ART', 'Tizio'), it('\xa9gen', 'House'))))));
  const F = { 'aiff16.aiff': aiff(16, '', { TIT2: 'Notte più lunga', TPE1: 'Caio', TCON: 'Techno' }), 'aiff24.aif': aiff(24, ''), 'aiff8.aif': aiff(8, ''), 'aiff32.aif': aiff(32, ''), 'sowt.aiff': aiff(16, 'sowt'), 'float.aiff': aiff(32, 'fl32'),
    'nome.aiff': cat('FORM', be(0, 4), 'AIFF', ck('NAME', Buffer.from('Solo nome'))), 'id3.wav': wav(ck('id3 ', id3({ TIT2: 'Dal WAV', TPE1: 'Sempronio' }), 1)), 'info.wav': wav(ck('LIST', cat('INFO', ck('INAM', Buffer.from('Citt\xe0', 'latin1'), 1), ck('IART', Buffer.from('Vecchio PC'), 1)), 1)), 'liscio.wav': wav(''),
    'x.flac': vc(['title=Ciao=ciao', 'Artist=Uno', 'ARTIST=Due', 'genre=Rap']), 'rotto.flac': cat('fLaC', '\x84', be(9999, 3), le(3), 'app', le(500), le(4e9)), 'y.m4a': m4a };
  const r = await p.evaluate(async (F) => {
    const out = {}; for (const [n, s] of Object.entries(F)) {
      const f = new File([Uint8Array.from(atob(s), (c) => c.charCodeAt(0))], n), g = await __dj.readTags(f); let e = null;
      if (/16|24|8\.|32|sowt|float/.test(n)) try { const a = await __dj.decodeTrack({ id: n, file: f }), L = a.getChannelData(0), R = a.getChannelData(1), k = a.sampleRate / 44100; e = 0; for (let i = 100; i < a.length - 100; i += 7) e = Math.max(e, Math.abs(L[i] - Math.sin(i / k * 0.031) * 0.6), Math.abs(R[i] - Math.sin(i / k * 0.05) * 0.6)); e = [+e.toFixed(3), +a.duration.toFixed(2)]; } catch (x) { e = String(x); }
      out[n] = [g.title || '', g.artist || '', g.genre || '', e];
    } return out;
  }, Object.fromEntries(Object.entries(F).map(([k, v]) => [k, v.toString('base64')])));
  for (const n of Object.keys(F).filter((x) => r[x][3])) ok('suona ' + n, r[n][3][0] < 0.02 && r[n][3][1] === 2, r[n][3]);
  const T = (n, ...w) => ok('scritte di ' + n, JSON.stringify(r[n].slice(0, 3)) === JSON.stringify(w), r[n].slice(0, 3));
  T('aiff16.aiff', 'Notte più lunga', 'Caio', 'Techno'); T('nome.aiff', 'Solo nome', '', ''); T('id3.wav', 'Dal WAV', 'Sempronio', ''); T('info.wav', 'Città', 'Vecchio PC', ''); T('liscio.wav', '', '', ''); T('x.flac', 'Ciao=ciao', 'Uno, Due', 'Rap'); T('rotto.flac', '', '', ''); T('y.m4a', 'Però', 'Tizio', 'House');
  console.log('ERRS', JSON.stringify(errs)); if (errs.length) bad++; await b.close(); console.log('bad', bad); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
