// Rete delle parti del brano fuori dal browser: confini trovati, tempo, e quanti cadono su una battuta della griglia.
// Uso: node test/parts.js brano1 [brano2...]   (serve ffmpeg)
const { execFileSync } = require('child_process'), path = require('path'), P = require('../src/parts-worker.js'), A = require('../src/analysis.js');
global.self = {}; require('../net/parts-net.js');
(async () => {
  let bad = 0; await P.load(self.MM_PARTS_NET);
  for (const f of process.argv.slice(2)) {
    const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, '-ac', '1', '-ar', '44100', '-f', 'f32le', '-'], { maxBuffer: 1e9 }), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), a = A.analyze(x, 44100, {});
    const beats = Array.from({ length: a.nBeats }, (_, k) => a.beatTimes ? a.beatTimes[k] : a.firstBeat + k * a.beatLen).filter(t => t < a.duration), t = Date.now(), r = P.analyze(x, 44100, beats), pk = [];
    for (let i = 3; i < r.bound.length - 3; i++) { let top = r.bound[i] > 90; for (let j = -6; j <= 6; j++) if (r.bound[i + j] > r.bound[i]) top = false; if (top) pk.push(i * r.step); }
    const on = pk.filter(k => { const q = ((k - a.barOffset) % 4 + 4) % 4; return q <= 1; }).length, ok = r.bound.every(Number.isFinite) && pk.length > 0 && on >= pk.length * 0.6; if (!ok) bad++;
    console.log(ok ? 'ok  ' : 'NO  ', path.basename(f), ((Date.now() - t) / 1000).toFixed(1) + ' s', 'confini', pk.join(' '), '· sulla battuta', on + '/' + pk.length);
  }
  console.log(bad ? bad + ' errori' : 'TUTTO OK'); process.exit(bad ? 1 : 0);
})();
