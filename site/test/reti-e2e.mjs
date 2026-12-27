// Amici e back to back tra due case con router e linee diverse (la rete finta sta in reti.py). Serve root, iproute2 e iptables: si lancia a mano.
// uso: node app/build.js --api=https://prova.invalid/api --site=https://prova.invalid && node site/test/reti-e2e.mjs [app/dist/index.html] [cartella schermate]
process.env.RETI = '1';
import { spawn } from 'node:child_process';
const py = spawn('python3', [new URL('reti.py', import.meta.url).pathname], { stdio: ['pipe', 'pipe', 'inherit'] }), wait = []; py.stdout.on('data', () => wait.splice(0).forEach((f) => f())); await new Promise((r) => wait.push(r));
const { T, ID, S, casa, pc, until, sleep, ok, amici, errs, F, txt, shot } = await import('./amici-banco.mjs');
const rete = (k, o) => new Promise((r) => { wait.push(r); py.stdin.write(JSON.stringify({ casa: k, ...o }) + '\n'); }), FIBRA = { ms: 15, jit: 4, up: 20, down: 100, loss: 0, coda: 0.25, nat: 'cono', giu: false }, fibra = () => Promise.all([rete('A', FIBRA), rete('B', FIBRA)]);
const cade = (k, s) => async () => { await rete(k, { giu: true }); setTimeout(() => rete(k, { giu: false }), s * 1000); };
const now = new Date().toISOString(); T.mm_friends.push({ id: 'pp', a: ID(1), b: ID(2), state: 'ok', hid: false, room: 'stanza1', read_a: 0, read_b: 0, last_id: 0, last: null, created_at: now, updated_at: now });
await fibra(); const [ba, bb] = [await casa('A'), await casa('B')], [v, m] = [await pc(1, {}, ba), await pc(2, {}, bb)];
// 45 secondi stereo, 8 MB come un MP3 lungo
const n = 44100 * 45, x = Buffer.alloc(44 + n * 4); x.write('RIFF', 0); x.writeUInt32LE(36 + n * 4, 4); x.write('WAVEfmt ', 8); x.writeUInt32LE(16, 16); x.writeUInt16LE(1, 20); x.writeUInt16LE(2, 22); x.writeUInt32LE(44100, 24); x.writeUInt32LE(176400, 28); x.writeUInt16LE(4, 32); x.writeUInt16LE(16, 34); x.write('data', 36); x.writeUInt32LE(n * 4, 40);
for (let i = 0; i < n; i++) { const k = i % 22050, q = Math.round(14000 * Math.exp(-k / 2500) * Math.sin(k * 0.008) + 3000 * Math.sin(i * 0.06)); x.writeInt16LE(q, 44 + i * 4); x.writeInt16LE(q, 46 + i * 4); }
await v.setInputFiles('#fileInput', [{ name: 'Notte - Lungomare.wav', mimeType: 'audio/wav', buffer: x }]); await until(() => v.evaluate(() => __dj.lib.tracks.length === 1 && __dj.lib.tracks[0].a), 40000);
ok('due case, tutti e due online', await until(() => F(v, (f) => f.on(1377)), 15000) && await until(() => F(m, (f) => f.on(4821)), 15000)); await amici(m); await v.evaluate(() => __dj.Friends.sendTrack(1377, __dj.lib.tracks[0])); await until(() => T.mm_friend_msgs.length); await m.click('.fr-r').catch(() => { }); await m.waitForSelector('.fr-tk');

// prende il brano da capo; mid = cosa succede quando ne sono arrivati 2 MB. Torna [com'è finita, secondi, quante volte è ripartito da zero]
const prendi = async (mid, ms) => {
  await m.evaluate(async () => { __dj.lib.tracks.length = 0; const r = await __dj.Friends.api('chat', { no: 4821 }); __dj.Files.want(4821, r.data.msgs.find((x) => x.kind === 'track')); }); const t0 = Date.now(); let s, last = 0, zero = 0, did = !mid;
  while (Date.now() - t0 < ms) { s = await m.evaluate(() => { const j = [...__dj.Files.jobs.values()][0]; return j ? [j.st, j.n, j.why] : ['fatto', 0]; }); if (s[0] === 'fatto' || s[0] === 'bad') break; if (s[1] < last) zero++; last = s[1]; if (!did && s[1] > 2e6) { did = true; await mid(); } await sleep(100); }
  const r = [s[0] === 'bad' ? s[2] : s[0], Math.round((Date.now() - t0) / 100) / 10, zero]; if (s[0] === 'fatto') { const h = (p) => p.evaluate(async () => [...new Uint8Array(await crypto.subtle.digest('SHA-256', await __dj.lib.tracks[0].file.arrayBuffer()))].join()); if (await h(v) !== await h(m)) r[0] = 'diverso'; }
  console.log('     ', ...r); return r;
};
const via = async (nome, max, mid) => { const r = await prendi(mid, max * 1000); ok(nome, r[0] === 'fatto' && !r[2], r); await sleep(800); };
await via('router normali: il brano arriva identico', 12);
await rete('A', { nat: 'simmetrico' }); await rete('B', { nat: 'aperto' }); await via('router chiuso con uno aperto', 12);
await rete('B', { nat: 'cono' }); { const r = await prendi(null, 45000); ok('router che non si parlano: lo dice, senza aspettare in eterno', /non si collegano tra loro/.test(r[0]) && /altra rete/.test(await txt(m, '.fr-sa')), r); await shot(m, '30-reti-chiuse'); }
await fibra(); await rete('A', { loss: 0.0025 }); await rete('B', { loss: 0.0025 }); await via('fibra con lo 0,5% perso', 20);
await rete('A', { ms: 45, jit: 25, up: 5 }); await rete('B', { ms: 45, jit: 25, down: 20 }); await via('4G con lo 0,5% perso', 60);
await fibra(); await via('linea giù 12 s: riprende da dov\'era', 45, cade('A', 12)); await via('linea di chi riceve giù 45 s: riprende da dov\'era', 100, cade('B', 45));
await via('chi manda cambia indirizzo', 26, () => rete('A', { ip: '198.51.100.77' })); await via('chi riceve cambia indirizzo', 26, () => rete('B', { ip: '198.51.100.88' }));

// ---------- suona insieme ----------
const stato = (p) => p.evaluate(() => __dj.B2B.linked ? __dj.B2B.state.link : 'fuori'), diretti = async (ms) => until(async () => await stato(v) === 'direct' && await stato(m) === 'direct', ms);
const invito = async () => { await v.evaluate(() => __dj.Friends.play(1377)); await m.waitForSelector('#frCall [data-c=ok]'); await m.click('#frCall [data-c=ok]'); return until(async () => await stato(v) !== 'fuori' && await stato(m) !== 'fuori', 15000); }, fine = async () => { await v.evaluate(() => __dj.B2B.stop()); await sleep(1200); await m.evaluate(() => __dj.B2B.stop()); await sleep(500); };
const suoi = () => m.evaluate(() => { const x = document.querySelector('#jamLib [data-lv=b2b]'); return x && !x.parentNode.hidden ? +x.querySelector('.cnt').textContent : 0; });
const carica = async (nome, max, mid) => { await m.evaluate(() => { document.querySelector('#jamLib [data-lv=b2b]').click(); const D = new DataTransfer(); D.setData('text/x-track', document.querySelector('#libBody tr.trk').dataset.id); document.querySelector('#deckA').dispatchEvent(new DragEvent('drop', { bubbles: true, dataTransfer: D })); }); const t0 = Date.now(); if (mid) { await sleep(1200); await mid(); } const y = await until(() => m.evaluate(() => !!__dj.decks.A.track && !__dj.decks.A.loading), max * 1000); console.log('     ', (Date.now() - t0) / 1000); ok(nome, y, await txt(m, '#deckA .title')); };
await fibra(); await m.evaluate(() => { __dj.lib.tracks.length = 0; }); ok('invito tra due case: diretti, con la libreria del socio', await invito() && await diretti(10000) && await until(async () => await suoi() === 1, 8000));
for (const [k, s] of [['A', 4], ['B', 12]]) { await rete(k, { giu: true }); await sleep(s * 1000); await rete(k, { giu: false }); ok(`jam: linea giù ${s} s, poi di nuovo diretti`, await sleep(500) || await diretti(15000), [await stato(v), await stato(m)]); }
await rete('A', { ip: '198.51.100.99' }); await sleep(7000); ok('jam: cambio di indirizzo', await diretti(12000), [await stato(v), await stato(m)]);
await carica('jam: il brano del socio arriva anche se la linea cade a metà', 40, cade('B', 8)); await fine();
await fibra(); await rete('A', { nat: 'simmetrico' }); ok('jam tra router che non si parlano: si suona passando dal server', await invito() && await until(async () => await stato(v) === 'relay' && await stato(m) === 'relay', 15000)); ok('e spiega perché i brani non ci sono', await until(async () => /non si collegano tra loro/.test(await txt(m, '#jamLib .jl-h')), 40000), await txt(m, '#jamLib .jl-h')); await m.evaluate(() => __dj.Friends && document.querySelector('#viewSeg [data-view=browse]').click()); await shot(m, '31-jam-reti-chiuse'); await fine();
ok('nessun errore JS', !errs.length, errs); await ba.close(); await bb.close(); py.stdin.end(); await sleep(500); console.log(S.fails ? S.fails + ' FAIL' : 'tutto a posto'); process.exit(S.fails ? 1 : 0);
