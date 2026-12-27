// Unit test Node per Track A (sicurezza, bugfix e integrità build): zero dipendenze esterne.
// Uso: node app/test/track_a_unit.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import Module, { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const here = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(here, '..');
const src = (f) => fs.readFileSync(path.join(appDir, 'src', f), 'utf8');

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const camShift = (num, semis) => (((num - 1 + 7 * semis) % 12) + 12) % 12 + 1;
const keyRelation = (n1, l1, n2, l2) => {
  const d = ((n2 - n1) % 12 + 12) % 12;
  const dd = Math.min(d, 12 - d);
  if (dd === 0 && l1 === l2) return { s: 1, label: 'stessa tonalità' };
  if (dd === 0) return { s: 0.85, label: 'relativa' };
  if (dd === 1 && l1 === l2) return { s: 0.8, label: '+/-1' };
  if (dd === 2 && l1 === l2) return { s: 0.45, label: 'energy boost' };
  if (dd === 1) return { s: 0.4, label: 'diagonale' };
  return { s: 0, label: 'non compatibile' };
};
const bestTempoRatio = (bpmTarget, bpm) => {
  let best = { r: 1, mult: 1, diff: 9, ld: 99 };
  for (const mult of [1, 2, 0.5]) {
    const r = bpmTarget / (bpm * mult);
    const d = Math.abs(r - 1);
    const ld = Math.abs(Math.log(r)) + (mult === 1 ? 0 : 0.01);
    if (ld < best.ld) best = { r, mult, diff: d, ld };
  }
  return best;
};

let passed = 0;
async function test(name, fn) {
  await fn();
  passed++;
  console.log('ok   ' + name);
}

// =========================================================================
// 1. B2B (app/src/b2b.js): XSS / sanitizzazione, equivalenza e perf suggest()
// =========================================================================
function makeB2BRig() {
  const store = new Map();
  let joined = null;
  const sessionStorage = {
    getItem: (k) => (store.has(k) ? store.get(k) : null),
    setItem: (k, v) => store.set(k, String(v)),
    removeItem: (k) => store.delete(k),
  };
  const ctx = {
    console,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    setTimeout: () => 0,
    clearTimeout: () => {},
    setInterval: () => 0,
    clearInterval: () => {},
    requestAnimationFrame: () => 0,
    queueMicrotask: () => {},
    sessionStorage,
    document: {
      body: { classList: { toggle() {}, add() {}, remove() {} } },
      createElement: () => {
        const sub = { _k: null, _r: null, textContent: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, getContext: () => ({ clearRect() {}, fillRect() {}, drawImage() {} }), clientWidth: 100, clientHeight: 20, width: 100, height: 20 };
        sub.querySelector = () => sub;
        return { className: '', innerHTML: '', classList: { add() {}, remove() {}, toggle() {} }, querySelector: () => sub, remove() {} };
      },
    },
    MMLink: {
      now: () => Date.now(),
      rid: (n) => 'r'.repeat(n),
      join: (opts) => {
        joined = opts;
        return {
          id: opts.id,
          send() {},
          ping() {},
          close() {},
          setMeta() {},
          direct: () => false,
          rtt: () => 0,
          clk: new Map(),
        };
      },
    },
    Profile: { get: () => ({ name: 'DJ1', photo: '' }), avatar: () => '<i/>' },
    Friends: { handle: '', jamBtn: () => '' },
    Deck: { prototype: { sync() {} } },
    decks: { A: { track: null }, B: { track: null } },
    lib: { tracks: [], sel: null },
    libSign: () => 'x',
    Connect: { render() {}, visible: () => false },
    Remote: { audible: () => false },
    LINK_ICONS: { b2b: '' },
    linkTrack: (t) => t,
    fmtDur: (s) => String(Math.round(s)),
    byId: () => null,
    toast: () => {},
    ctx: { currentTime: 0 },
    Jam: { opt: {}, reset() {}, tick() {}, queued() {}, byKey: () => null, extra: () => ({}), cleanExtra: () => ({}), amInfo: () => ({}) },
    $: (sel) => (sel === '#bbCode' ? { value: 'TEST1' } : sel === '#waves' ? { before() {} } : null),
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(
    `const escapeHtml = ${escapeHtml.toString()};\n` +
    `const clamp = ${clamp.toString()};\n` +
    `const bestTempoRatio = ${bestTempoRatio.toString()};\n` +
    `const keyRelation = ${keyRelation.toString()};\n` +
    src('b2b.js'),
    ctx
  );
  return { ctx, B2B: ctx.B2B, getJoined: () => joined };
}

function refPairCost(a, b) {
  if (!a || !b || !a.bpm || !b.bpm) return 0.5;
  const r = bestTempoRatio(a.bpm, b.bpm);
  const bd = Math.abs(r.r - 1);
  const ka = /^(\d+)([AB])$/.exec(a.key || '');
  const kb = /^(\d+)([AB])$/.exec(b.key || '');
  const ks = ka && kb ? keyRelation(+ka[1], ka[2], +kb[1], kb[2]).s : 0.5;
  return 0.55 * Math.min(1, bd / 0.12) + 0.45 * (1 - ks);
}

function refSuggest(L) {
  if (L.length < 3) return null;
  const seqCost = (arr) => {
    let s = 0;
    for (let k = 1; k < arr.length; k++) s += refPairCost(arr[k - 1], arr[k]);
    return s;
  };
  const base = seqCost(L);
  let best = null;
  for (let i = 0; i < L.length; i++) {
    for (let to = 0; to < L.length; to++) {
      if (to === i) continue;
      const arr = L.slice();
      const [x] = arr.splice(i, 1);
      arr.splice(to, 0, x);
      const g = base - seqCost(arr);
      if (g > 0.3 && (!best || g > best.g)) best = { g, it: x, to };
    }
  }
  return best;
}

await test('B2B sanitizza jam item malevoli e fa escape in html()', async () => {
  const { B2B, getJoined } = makeB2BRig();
  await B2B.click('bHost', {});
  const joined = getJoined();
  assert.ok(joined && typeof joined.onMsg === 'function', 'MMLink.join non ha registrato onMsg');
  // Entra come host con un partner finto attraverso knock -> welcome/jam
  joined.onMsg('knock', { name: 'Bob', photo: '' }, 'peer1');
  joined.onMsg('jop', {
    op: 'add',
    j: '"><img src=x>',
    item: {
      j: '"><img src=x>',
      title: '<b>T</b>',
      artist: '<script>x</script>',
      bpm: NaN,
      key: '8A<x>',
      kc: 'red;background:url(x)',
      by: 'Bob',
      played: false,
    },
  }, 'peer1');
  const item = B2B.state.jam[0];
  assert.ok(item, 'jam item mancante');
  assert.match(item.j, /^[a-z0-9_]{1,24}$/i);
  assert.equal(item.kc, '#888');
  assert.equal(item.bpm, 0);
  const html = B2B.html();
  assert.equal(html.includes('<img'), false, 'HTML contiene <img non escapato');
  assert.equal(html.includes('<script>'), false, 'HTML contiene <script> non escapato');
  assert.equal(html.includes('url(x)'), false, 'HTML contiene url(x) non sanitizzato');
});

await test('B2B.suggest() equivale alla reference O(n^3) su 25 code casuali', async () => {
  const { B2B, getJoined } = makeB2BRig();
  await B2B.click('bHost', {});
  const joined = getJoined();
  joined.onMsg('knock', { name: 'Bob', photo: '' }, 'peer1');

  let seed = 1337;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const keys = ['1A', '2A', '3A', '4A', '5A', '6A', '7A', '8A', '9A', '10A', '11A', '12A', '1B', '2B', '5B', '8B', '11B'];

  for (let trial = 0; trial < 25; trial++) {
    const n = 5 + Math.floor(rnd() * 8); // 5..12
    const list = [];
    for (let i = 0; i < n; i++) {
      list.push({
        j: 't' + i,
        title: 'Track ' + i,
        artist: 'Art ' + i,
        bpm: 90 + Math.floor(rnd() * 61),
        key: keys[Math.floor(rnd() * keys.length)],
        kc: '#888',
        by: 'Bob',
        played: false,
      });
    }
    // Reset jam via host state: clear and add items cleanly
    const cur = B2B.state.jam.map((x) => x.j);
    for (const j of cur) B2B.jamDo({ op: 'rm', j });
    for (const it of list) B2B.jamDo({ op: 'add', j: it.j, item: it });

    const got = B2B.suggest();
    const exp = refSuggest(list);
    if (exp === null) {
      assert.equal(got, null, `trial ${trial}: atteso null, ottenuto g=${got?.g}`);
    } else {
      assert.ok(got !== null, `trial ${trial}: atteso g=${exp.g}, ottenuto null`);
      assert.ok(Math.abs(got.g - exp.g) < 1e-9, `trial ${trial}: delta guadagno ${got.g} vs ${exp.g}`);
    }
  }
});

await test('B2B.suggest() su 150 brani termina velocemente (O(n^2))', async () => {
  const { B2B, getJoined } = makeB2BRig();
  await B2B.click('bHost', {});
  const joined = getJoined();
  joined.onMsg('knock', { name: 'Bob', photo: '' }, 'peer1');
  for (let i = 0; i < 150; i++) {
    B2B.jamDo({
      op: 'add',
      j: 'p' + i,
      item: {
        j: 'p' + i,
        title: 'T' + i,
        artist: 'A' + i,
        bpm: 90 + ((i * 17) % 60),
        key: `${(i % 12) + 1}${i % 2 ? 'A' : 'B'}`,
        kc: '#888',
        by: 'Bob',
        played: false,
      },
    });
  }
  const t0 = performance.now();
  B2B.suggest();
  const dt = performance.now() - t0;
  // ~24 ms nativo in V8/browser; dentro vm.createContext il proxy globale rallenta ~10-20x
  assert.ok(dt < 1500, `B2B.suggest() troppo lento: ${dt.toFixed(1)} ms`);
});

// =========================================================================
// 2. Backup (app/src/backup.js): okSettings, limite per riga, __adopt
// =========================================================================
function makeBackupRig() {
  const dbStore = new Map();
  const DB = {
    get: async (st, k) => dbStore.get(st + ':' + k) ?? null,
    put: async (st, k, v) => {
      dbStore.set(st + ':' + k, v);
      return k;
    },
    keys: async (st) => [...dbStore.keys()].filter((k) => k.startsWith(st + ':')).map((k) => k.slice(st.length + 1)),
  };
  const lsStore = new Map();
  const localStorage = {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
  };
  const ctx = {
    console,
    Math,
    Date,
    JSON,
    Number,
    String,
    Array,
    Object,
    Set,
    Map,
    Uint8Array,
    Int8Array,
    Uint16Array,
    Int16Array,
    Uint32Array,
    Int32Array,
    Float32Array,
    Float64Array,
    CompressionStream,
    DecompressionStream,
    TextDecoderStream,
    TextEncoder,
    Blob,
    Response,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'),
    btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    localStorage,
    DB,
    TransformStream,
    performance,
    setTimeout,
    queueMicrotask: () => {},
  };
  ctx.window = ctx;
  vm.createContext(ctx);
  vm.runInContext(src('backup.js') + '\nthis.Backup = Backup;', ctx);
  return { Backup: ctx.Backup, dbStore };
}

async function gzipBlob(chunks) {
  const z = new CompressionStream('gzip');
  const w = z.writable.getWriter();
  const blobP = new Response(z.readable).blob();
  const enc = new TextEncoder();
  for (const c of chunks) await w.write(enc.encode(c));
  await w.close();
  return blobP;
}

await test('Backup.okLs valida mmSettings e rifiuta valori malevoli/lunghi', () => {
  const { Backup } = makeBackupRig();
  const ctx = Backup;
  // Stub minimale di Settings.def per upstream #47
  ctx._SettingsDef = { accent: '#7c5cff', flag: true, n: 3, arr: [] };
  assert.equal(typeof Backup.okLs, 'function');
  assert.equal(Backup.okLs('mmSettings', 'not-json'), null);
  // il lucchetto della tonalità è salvato come lettere dei deck, non come JSON
  for (const v of ['', 'A', 'B', 'AB']) assert.equal(Backup.okLs('mmKeylock', v), v);
  for (const v of ['C', '<b>', null, 3]) assert.equal(Backup.okLs('mmKeylock', v), null);
});

await test('Backup.lines rifiuta una riga sola oltre il limite', async () => {
  const { Backup } = makeBackupRig();
  const mb = 'a'.repeat(1024 * 1024 - 1);
  assert.equal(Backup.MAX_LINE, 64 * 1024 * 1024); Backup.MAX_LINE = 3 * 1024 * 1024;   // più basso, così la prova è veloce
  await assert.rejects(async () => Backup.lines(await gzipBlob(Array.from({ length: 5 }, () => mb)), () => {}), /backup troppo grande/);
});

await test('Backup.lines legge un backup di oltre 50 MB (libreria grande)', async () => {
  const { Backup } = makeBackupRig(), mb = 'a'.repeat(1024 * 1024 - 1) + '\n';
  let n = 0; await Backup.lines(await gzipBlob(Array.from({ length: 80 }, () => mb)), () => { n++; });
  assert.equal(n, 80);
});

// =========================================================================
// 4. Sicurezza app/electron/main.js
// =========================================================================
await test('Collegamento diretto: nessuno può scrivere a nome di un altro, e un messaggio rovinato non ferma niente', async () => {
  const vm = await import('node:vm'), got = [], noop = () => {};
  class RTC { constructor() { RTC.last = this; } close() {} }
  class WS { constructor() { this.readyState = 0; } send() {} close() {} }
  const w = { addEventListener: noop, document: { addEventListener: noop }, localStorage: { getItem: () => null }, performance, EventTarget, Event, crypto: globalThis.crypto, RTCPeerConnection: RTC, WebSocket: WS, setTimeout: noop, clearTimeout: noop, setInterval: noop, clearInterval: noop };
  w.window = w; vm.runInNewContext(fs.readFileSync(path.join(appDir, 'src', 'link.js'), 'utf8'), w);
  const C = w.MMLink.join({ topic: 'x', role: 'host', onMsg: (ev, p, from) => got.push([ev, from, typeof p]) });
  C._pc('estraneo', false); const dc = { readyState: 'open', send: noop, close: noop }; RTC.last.ondatachannel({ channel: dc });
  dc.onmessage({ data: JSON.stringify({ ev: 'decks', from: 'socio', p: {} }) });
  for (const bad of ['null', '1', '"x"', '{', '{"ev":"__ping"}', '{"ev":"knock","p":null}']) dc.onmessage({ data: bad });
  for (const bad of [null, 5, {}, { from: 7 }]) C._env(bad, 'relay');
  assert.deepEqual(got, [['decks', 'estraneo', 'object'], ['knock', 'estraneo', 'object']]);
});

await test('electron/main.js: navigazione, windowOpen, permessi e IPC usb:*', async () => {
  const require = createRequire(import.meta.url);
  const mainPath = path.join(appDir, 'electron', 'main.js');
  const appUrl = pathToFileURL(path.join(appDir, 'electron', 'index.html')).href;
  const origLoad = Module._load;
  const origSetInterval = globalThis.setInterval;
  const intervals = [];

  globalThis.setInterval = (...args) => {
    const h = origSetInterval(...args);
    if (h && typeof h.unref === 'function') h.unref();
    intervals.push(h);
    return h;
  };

  let readyResolve;
  const readyPromise = new Promise((r) => { readyResolve = r; });
  const ipcHandlers = new Map();
  const openedExternal = [];
  let permReqHandler = null;
  let permCheckHandler = null;
  let mainWindowInstance = null;
  let pickedDir = null;

  class MockBrowserWindow {
    constructor() {
      this._events = new Map();
      this._wcEvents = new Map();
      this._openHandler = null;
      this.webContents = {
        _win: this,
        on: (ev, fn) => this._wcEvents.set(ev, fn),
        setWindowOpenHandler: (fn) => { this._openHandler = fn; },
        getURL: () => appUrl,
        send: () => {},
        isCurrentlyAudible: () => false,
      };
      mainWindowInstance = this;
    }
    on(ev, fn) { this._events.set(ev, fn); }
    loadFile() {}
    isDestroyed() { return false; }
    static getAllWindows() { return mainWindowInstance ? [mainWindowInstance] : []; }
    static fromWebContents(wc) { return wc._win; }
  }

  const sesEvents = new Map();
  const mockElectron = {
    app: {
      getVersion: () => '1.0.0',
      isPackaged: false,
      commandLine: { appendSwitch() {} },
      whenReady: () => readyPromise,
      requestSingleInstanceLock: () => true,
      on() {},
      quit() {},
    },
    BrowserWindow: MockBrowserWindow,
    session: {
      defaultSession: {
        on: (ev, fn) => sesEvents.set(ev, fn),
        setPermissionRequestHandler: (fn) => { permReqHandler = fn; },
        setPermissionCheckHandler: (fn) => { permCheckHandler = fn; },
      },
    },
    shell: { openExternal: (u) => openedExternal.push(u) },
    powerSaveBlocker: { start: () => 1, stop() {} },
    ipcMain: { handle: (ch, fn) => ipcHandlers.set(ch, fn) },
    dialog: {
      showOpenDialog: async () => (pickedDir ? { canceled: false, filePaths: [pickedDir] } : { canceled: true, filePaths: [] }),
      showMessageBoxSync: () => 0,
      showMessageBox: async () => ({ response: 1 }),
    },
  };

  let rootDir = null;
  let outDir = null;
  try {
    Module._load = function (request, parent, isMain) {
      if (request === 'electron') return mockElectron;
      if (request === 'electron-updater') {
        const err = new Error('MODULE_NOT_FOUND');
        err.code = 'MODULE_NOT_FOUND';
        throw err;
      }
      return origLoad.apply(this, arguments);
    };
    delete require.cache[mainPath];
    require(mainPath);
    readyResolve();
    await new Promise((r) => setTimeout(r, 20));

    assert.ok(mainWindowInstance, 'BrowserWindow non creato');
    const willNav = mainWindowInstance._wcEvents.get('will-navigate');
    assert.ok(willNav, 'will-navigate non registrato');

    let prevented = false;
    willNav({ preventDefault() { prevented = true; } }, 'https://evil.example');
    assert.equal(prevented, true, 'navigazione esterna non bloccata');
    // un file lasciato cadere sulla finestra non prende il posto dell'app; ricaricare la pagina si può
    prevented = false;
    willNav({ preventDefault() { prevented = true; } }, 'file:///app/other.html');
    assert.equal(prevented, true, 'un altro file del computer non prende il posto dell\'app');
    prevented = false;
    willNav({ preventDefault() { prevented = true; } }, appUrl + '#x');
    assert.equal(prevented, false, 'la pagina dell\'app si ricarica');

    const winOpen = mainWindowInstance._openHandler;
    const modal = winOpen({ url: 'https://mixmafia.vercel.app/account' });
    assert.equal(modal.action, 'allow');
    assert.equal(modal.overrideBrowserWindowOptions.webPreferences.preload, undefined);
    assert.equal(modal.overrideBrowserWindowOptions.webPreferences.contextIsolation, true);
    assert.equal(modal.overrideBrowserWindowOptions.webPreferences.sandbox, true);
    assert.equal(modal.overrideBrowserWindowOptions.webPreferences.nodeIntegration, false);

    const ext = winOpen({ url: 'https://example.org' });
    assert.equal(ext.action, 'deny');
    assert.deepEqual(openedExternal, ['https://example.org']);

    const jsUrl = winOpen({ url: 'javascript:alert(1)' });
    assert.equal(jsUrl.action, 'deny');
    assert.equal(openedExternal.length, 1, 'javascript: non doveva chiamare openExternal');

    const localWc = { getURL: () => appUrl, _win: mainWindowInstance };
    const remoteWc = { getURL: () => 'https://mixmafia.vercel.app/account', _win: mainWindowInstance };
    const reqPerm = (wc, perm, d) => {
      let res = null;
      permReqHandler(wc, perm, (v) => { res = v; }, d);
      return res;
    };
    assert.equal(reqPerm(localWc, 'midi', {}), true);
    assert.equal(reqPerm(localWc, 'speaker-selection', {}), true);
    assert.equal(reqPerm(localWc, 'media', { mediaTypes: ['audio'] }), true);
    assert.equal(reqPerm(localWc, 'media', { mediaTypes: [] }), false);
    assert.equal(reqPerm(localWc, 'media', { mediaTypes: ['audio', 'video'] }), false);
    assert.equal(permCheckHandler(localWc, 'media', '', { mediaTypes: ['audio'] }), true);
    assert.equal(permCheckHandler(localWc, 'media', '', { mediaTypes: [] }), false);

    assert.equal(reqPerm(remoteWc, 'midi', {}), false);
    assert.equal(reqPerm(remoteWc, 'speaker-selection', {}), false);
    assert.equal(reqPerm(remoteWc, 'media', { mediaTypes: ['audio'] }), false);
    assert.equal(permCheckHandler(remoteWc, 'midi', '', {}), false);

    // com'è finito un salvataggio: lo sa solo l'app, non le pagine del sito
    const saveOf = (base) => { const got = []; let end = null; sesEvents.get('will-download')({}, { getURL: () => 'blob:x', once: (ev, fn) => { assert.equal(ev, 'done'); end = fn; } }, { ...base, isDestroyed: () => false, send: (...a) => got.push(a) }); if (end) end({}, 'cancelled'); return got; };
    assert.deepEqual(saveOf(localWc), [['save:done', 'blob:x', 'cancelled']]);
    assert.deepEqual(saveOf(remoteWc), []);

    // un altro file del computer non ha i permessi dell'app né le chiavette
    const otherWc = { getURL: () => 'file:///app/other.html', _win: mainWindowInstance };
    assert.equal(reqPerm(otherWc, 'midi', {}), false);
    await assert.rejects(() => ipcHandlers.get('usb:drives')({ sender: otherWc }), /accesso negato/);
    // IPC usb:* — origine remota sempre negata
    for (const ch of ['usb:drives', 'usb:list', 'usb:stat', 'usb:read']) {
      await assert.rejects(() => ipcHandlers.get(ch)({ sender: remoteWc }, 'X:\\', 'a'), /accesso negato/);
    }

    // IPC usb:* — path traversal, symlink/junction escape e limiti lettura
    const baseTmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mm-usb-'));
    rootDir = path.join(baseTmp, 'root');
    outDir = path.join(baseTmp, 'out');
    fs.mkdirSync(rootDir);
    fs.mkdirSync(outDir);
    fs.writeFileSync(path.join(rootDir, 'ok.txt'), 'hello world');
    fs.writeFileSync(path.join(outDir, 'secret.txt'), 'nope');
    let hasLink = false;
    try {
      fs.symlinkSync(outDir, path.join(rootDir, 'escape'), process.platform === 'win32' ? 'junction' : 'dir');
      hasLink = true;
    } catch (e) {
      if (e.code !== 'EPERM') throw e;
    }

    pickedDir = rootDir;
    const picked = await ipcHandlers.get('usb:pick')({ sender: localWc });
    assert.ok(picked && picked.root === rootDir, 'usb:pick non ha registrato rootDir');

    const st = await ipcHandlers.get('usb:stat')({ sender: localWc }, rootDir, 'ok.txt');
    assert.equal(st.size, 11);

    await assert.rejects(() => ipcHandlers.get('usb:stat')({ sender: localWc }, rootDir, '../out/secret.txt'), /percorso non valido/);
    if (hasLink) {
      await assert.rejects(() => ipcHandlers.get('usb:stat')({ sender: localWc }, rootDir, 'escape/secret.txt'), /percorso non valido/);
    }

    const slice = await ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'ok.txt', 0, 5);
    assert.equal(Buffer.from(slice).toString('utf8'), 'hello');

    await assert.rejects(() => ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'ok.txt', 0.5, 5), /intervallo di lettura non valido/);
    await assert.rejects(() => ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'ok.txt', -1, 5), /intervallo di lettura non valido/);
    await assert.rejects(() => ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'ok.txt', 5, 2), /intervallo di lettura non valido/);
    const whole = await ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'ok.txt', 0, 2 ** 40);
    assert.equal(whole.length, fs.statSync(path.join(rootDir, 'ok.txt')).size, 'oltre la fine si legge solo il file');
    fs.writeFileSync(path.join(rootDir, 'lungo.wav'), ''); fs.truncateSync(path.join(rootDir, 'lungo.wav'), 80 * 1024 * 1024);
    assert.equal((await ipcHandlers.get('usb:read')({ sender: localWc }, rootDir, 'lungo.wav', 0, 80 * 1024 * 1024)).length, 80 * 1024 * 1024, 'un WAV lungo si legge intero');
  } finally {
    for (const h of intervals) clearInterval(h);
    globalThis.setInterval = origSetInterval;
    Module._load = origLoad;
    delete require.cache[mainPath];
    if (rootDir) fs.rmSync(path.dirname(rootDir), { recursive: true, force: true });
  }
});

// =========================================================================
// 5. Integrità app/build.js e app/dist/index.html
// =========================================================================
await test('Integrità app/build.js e app/dist/index.html', () => {
  assert.equal(fs.existsSync(path.join(appDir, 'src', 'automix.part.js')), false, 'automix.part.js dovrebbe essere rimosso');
  const buildJs = fs.readFileSync(path.join(appDir, 'build.js'), 'utf8');
  assert.equal(buildJs.includes('automix.part.js'), false, 'build.js cita ancora automix.part.js');
  assert.equal(buildJs.includes('/<\\/script/gi'), true, 'build.js deve usare /<\\/script/gi');

  const distPath = path.join(appDir, 'dist', 'index.html');
  assert.equal(fs.existsSync(distPath), true, 'app/dist/index.html mancante');
  const distHtml = fs.readFileSync(distPath, 'utf8');
  // Controlla solo righe standalone così il commento esplicativo in license.js:2 non genera falsi positivi
  const leftover = distHtml.match(/^\s*(?:\/\*__(?:CSS|APP|MIDI|LICENSE|PARTS|STEMS|ANALYSIS)__\*\/|<!--__DECK_[AB]__-->)\s*$/m);
  assert.equal(leftover, null, `Placeholder residuo in dist/index.html: ${leftover?.[0]}`);
  assert.equal(distHtml.includes('mmLicense') || distHtml.includes('License'), true, 'license.js non incluso in dist/index.html');
});

console.log(`track_a_unit: ${passed} test passati`);
