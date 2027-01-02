// Lettura delle unità nell'.exe (electron/main.js) con un Windows finto: ogni chiavetta col suo nome, e una che non risponde non ferma le altre.
// Uso: node test/unita.mjs
import assert from 'node:assert/strict'; import fs from 'node:fs'; import path from 'node:path'; import vm from 'node:vm'; import { fileURLToPath } from 'node:url';
const src = fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../electron/main.js'), 'utf8'), a = src.indexOf('function candidates()'), z = src.indexOf('function assertLocal(e)'); assert(a > 0 && z > a);
function pc({ disks, label, hang = [], facts = (cb) => cb(null, '') }) {
  const calls = { ps: 0, cim: 0 }, H = new Set(hang), ctx = {
    path: path.win32, os: {}, Date, Map, Promise, Set, console, picked: [], process: { platform: 'win32', env: {} }, calls,
    setTimeout: (f, ms) => setTimeout(f, ms / 40), clearTimeout, // il tempo corre 40 volte più in fretta
    fs: { promises: { access: (p) => { const r = p.slice(0, 3); if (H.has(r)) return new Promise(() => { }); return disks[r] && (p === r || disks[r].some((x) => p.endsWith(x))) ? Promise.resolve() : Promise.reject(new Error('no')); } } },
    execFile: (exe, args, o, cb) => { if (/Win32_/.test(args.at(-1))) { calls.cim++; facts(cb, setTimeout); } else { calls.ps++; label(cb, setTimeout); } }
  };
  vm.createContext(ctx); vm.runInContext(src.slice(a, z) + '\nthis.scan = scanDrives;', ctx);
  return { calls, H, disks, async raw() { return JSON.parse(JSON.stringify(await ctx.scan())); }, async see() { return (await this.raw()).map((d) => d.root + ' ' + d.name); } };
}
const ENG = ['m.db'], ok = (s) => console.log('ok  ', s);
{ // tre chiavette, una sola nel PC e due nella console; il disco E: dati del PC (tipo 3) senza musica da DJ non compare
  const w = pc({ disks: { 'D:\\': ENG, 'E:\\': ENG, 'F:\\': ['export.pdb'], 'G:\\': [], 'H:\\': [], 'I:\\': [] }, label: (cb) => cb(null, 'C:\\|3|Windows\r\nD:\\|2|VEGA\r\nE:\\|2|KINGSTON D\r\nF:\\|3|SAMSUNG\r\nG:\\|3|Dati\r\nH:\\|2|\r\nI:\\|2|\r\n'), facts: (cb) => cb(null, 'D:|id|1A2B3C4D\r\nE:|id|99887766\r\nF:|id|1\r\nG:|id|2\r\nH:|id|3\r\nI:|id|4\r\nH:|hw|SanDisk Ultra USB Device\r\nI:|hw|USB DISK 3.0 USB Device\r\n') });
  assert.deepEqual(await w.see(), ['D:\\ VEGA (D:)', 'E:\\ KINGSTON D (E:)', 'F:\\ SAMSUNG (F:)', 'H:\\ SanDisk (H:)', 'I:\\ Unità USB (I:)']); await w.see(); assert.equal(w.calls.ps, 1, 'i nomi si chiedono una volta'); assert.equal(w.calls.cim, 1); assert.deepEqual((await w.raw()).slice(0, 2).map((d) => [d.label, d.id]), [['VEGA', '1A2B3C4D'], ['KINGSTON D', '99887766']]); ok('tutte, ognuna col suo nome');
}
{ // un'unità non risponde mai: le altre arrivano lo stesso, e quando si sblocca compare
  const w = pc({ disks: { 'D:\\': ENG, 'E:\\': ENG }, hang: ['E:\\', 'Z:\\'], label: (cb) => cb(null, 'D:\\|2|UNO\r\n') }), t = Date.now();
  assert.deepEqual(await w.see(), ['D:\\ UNO (D:)']); assert.deepEqual(await w.see(), ['D:\\ UNO (D:)']); assert(Date.now() - t < 1500); ok('una bloccata non ferma le altre');
}
{ // Windows tarda a dire i nomi: prima "Unità USB (E:)", poi il nome vero
  const w = pc({ disks: { 'E:\\': ENG }, label: (cb, st) => st(() => cb(null, 'E:\\|2|KINGSTON\r\n'), 200) });
  assert.deepEqual(await w.see(), ['E:\\ Unità USB (E:)']); await new Promise((r) => setTimeout(r, 250)); assert.deepEqual(await w.see(), ['E:\\ KINGSTON (E:)']); ok('nome arrivato in ritardo');
}
{ // il comando scade a metà: valgono i nomi già scritti; quelli che mancano si richiedono poche volte, non all'infinito
  const w = pc({ disks: { 'D:\\': ENG, 'E:\\': ENG }, label: (cb) => cb(new Error('scaduto'), 'D:\\|2|UNO\r\nE:\\') });
  for (let i = 0; i < 8; i++) assert.deepEqual(await w.see(), ['D:\\ UNO (D:)', 'E:\\ Unità USB (E:)']); assert.equal(w.calls.ps, 4);
  // tolta e rimessa un'altra nella stessa lettera: il nome vecchio non resta
  delete w.disks['D:\\']; assert.deepEqual(await w.see(), ['E:\\ Unità USB (E:)']); ok('nomi a metà');
}
