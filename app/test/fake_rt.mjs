// Server finto di Supabase Realtime (broadcast + presence, protocollo Phoenix) + file statici, per i test di telecomando e B2B.
// node test/fake_rt.mjs PORT  → ws://127.0.0.1:PORT/socket ; http://127.0.0.1:PORT/app (dist/index.html), /t (pagina telefono), /link.js
// RT_DELAY=ms aggiunge un ritardo a ogni messaggio inoltrato (simula internet).
import http from 'http';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let WS; try { WS = require('ws'); } catch (e) { WS = require('/home/claude/djapp/node_modules/ws'); }
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..', '..');
const PORT = +process.argv[2] || 8787, DELAY = +process.env.RT_DELAY || 0, JIT = +process.env.RT_JITTER || 0;
const files = {
  '/app': 'app/dist/index.html', '/t': 'site/public/t.html', '/link.js': 'app/src/link.js', '/vote-ui.js': 'app/src/vote-ui.js', '/logo.svg': 'site/public/logo.svg',
};
const srv = http.createServer((q, r) => {
  if (q.url.startsWith('/ctl?')) { ctl(new URL(q.url, 'http://x').searchParams); return r.end('ok'); }
  // il server che avvisa un'app dall'esterno (funzione "friends"), come l'indirizzo vero /realtime/v1/api/broadcast
  if (q.method === 'POST' && q.url === '/broadcast') { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => { for (const m of JSON.parse(b).messages) for (const [w] of topics.get('realtime:' + m.topic) || []) out(w, { topic: 'realtime:' + m.topic, event: 'broadcast', payload: { type: 'broadcast', event: m.event, payload: m.payload } }); r.end('ok'); }); return; }
  const u = q.url.split('?')[0].split('#')[0];
  const f = files[u] || (u.startsWith('/fonts/') || u.startsWith('/icons/') ? 'site/public' + u : null);
  if (!f) { r.writeHead(404); return r.end('no'); }
  const p = path.join(ROOT, f), ext = path.extname(p);
  r.writeHead(200, { 'content-type': ext === '.js' ? 'text/javascript' : ext === '.svg' ? 'image/svg+xml' : ext === '.woff2' ? 'font/woff2' : 'text/html; charset=utf-8' });
  fs.createReadStream(p).pipe(r);
});
const wss = new WS.WebSocketServer({ server: srv, path: '/socket' });
const topics = new Map(); // topic -> Map(ws -> {key, meta, jref})
let stats = { msgs: 0 }, nref = 1;
// Guasti a comando, per provare il telefono che torna dalla home (role = phone|host):
//   /ctl?cut=ROLE     chiude i collegamenti di quel ruolo (il sistema ha chiuso la rete della pagina)
//   /ctl?zombie=ROLE  li lascia aperti ma muti; l'uscita dalla stanza arriva solo dopo ZOMBIE_MS, come sul server vero
//   /ctl?down=1|0     server irraggiungibile: rifiuta tutti
let down = false;
const roleOf = (ws) => { for (const m of topics.values()) { const c = m.get(ws); if (c && c.meta) return c.meta.role; } return ''; };
function ctl(q) {
  for (const ws of wss.clients) {
    if (q.get('cut') === roleOf(ws) || q.get('down') === '1') ws.terminate();
    else if (q.get('zombie') === roleOf(ws)) { ws.mute = true; setTimeout(() => { for (const t of topics.keys()) leave(ws, t); }, +process.env.ZOMBIE_MS || 4000); }
  }
  if (q.has('down')) down = q.get('down') === '1';
}
// RT_JITTER: ritardo casuale in più per ogni messaggio (andata e ritorno diversi, come su 4G)
const out = (ws, m) => { if (ws.mute) return; stats.msgs++; const s = JSON.stringify(m), d = DELAY + Math.random() * JIT; d ? setTimeout(() => ws.readyState === 1 && ws.send(s), d) : ws.readyState === 1 && ws.send(s); };
function presState(t) { const o = {}; for (const [, c] of topics.get(t) || []) if (c.meta) o[c.key] = { metas: [...((o[c.key] || {}).metas || []), Object.assign({ phx_ref: c.ref }, c.meta)] }; return o; }
wss.on('connection', (ws) => {
  if (down) return ws.terminate();
  ws.on('message', (data) => {
    if (ws.mute) return;
    let m; try { m = JSON.parse(data); } catch (e) { return; }
    const t = m.topic;
    if (m.event === 'heartbeat') return out(ws, { topic: 'phoenix', event: 'phx_reply', ref: m.ref, payload: { status: 'ok', response: {} } });
    if (m.event === 'phx_join') {
      if (!topics.has(t)) topics.set(t, new Map());
      const key = (m.payload.config && m.payload.config.presence && m.payload.config.presence.key) || Math.random().toString(36).slice(2);
      topics.get(t).set(ws, { key, meta: null, jref: m.join_ref });
      out(ws, { topic: t, event: 'phx_reply', ref: m.ref, join_ref: m.join_ref, payload: { status: 'ok', response: { postgres_changes: [] } } });
      out(ws, { topic: t, event: 'presence_state', payload: presState(t) });
      return;
    }
    const room = topics.get(t); if (!room || !room.has(ws)) return;
    const me = room.get(ws);
    if (m.event === 'presence' && m.payload.event === 'track') {
      // come Phoenix: ogni registrazione ha il suo phx_ref; aggiornarla vuol dire "entra la nuova, esce la vecchia" nello stesso messaggio
      const old = me.meta ? { [me.key]: { metas: [Object.assign({ phx_ref: me.ref }, me.meta)] } } : {};
      me.meta = m.payload.payload; me.ref = 'r' + nref++;
      for (const [w] of room) out(w, { topic: t, event: 'presence_diff', payload: { joins: { [me.key]: { metas: [Object.assign({ phx_ref: me.ref }, me.meta)] } }, leaves: old } });
      return;
    }
    if (m.event === 'broadcast') { for (const [w] of room) if (w !== ws) out(w, { topic: t, event: 'broadcast', payload: m.payload }); return; }
    if (m.event === 'phx_leave') { leave(ws, t); return; }
  });
  ws.on('close', () => { for (const t of topics.keys()) leave(ws, t); });
});
function leave(ws, t) {
  const room = topics.get(t); if (!room || !room.has(ws)) return;
  const me = room.get(ws); room.delete(ws);
  if (me.meta) for (const [w] of room) out(w, { topic: t, event: 'presence_diff', payload: { joins: {}, leaves: { [me.key]: { metas: [Object.assign({ phx_ref: me.ref }, me.meta)] } } } });
}
srv.listen(PORT, process.env.HOST || '127.0.0.1', () => console.log('fake rt on', PORT));
process.on('SIGTERM', () => { console.log('msgs', stats.msgs); process.exit(0); });
