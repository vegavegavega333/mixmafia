// @ts-nocheck  (logica condivisa con le prove Node, tipi lasciati larghi)
// POST .../functions/v1/friends — sezione Amici. Serve sempre il token dispositivo "mmd_..." di un account collegato.
//  {action:"sync"}                         il mio nome e numero, amici, richieste ricevute e mandate
//  {action:"ask", handle:"Vega#4821", note?}  chiede l'amicizia (o l'accetta, se l'altro l'aveva già chiesta). note: due parole, solo a chi è sulla stessa Wi-Fi
//  {action:"reply", no, yes}               risponde a una richiesta ricevuta
//  {action:"drop", no}                     toglie un amico (con la chat) o ritira una richiesta
//  {action:"chat", no, before?}            40 messaggi, dal più vecchio al più nuovo
//  {action:"send", no, kind, body, cid}    kind: text | track (solo la scheda, mai la canzone) | style ("Automix by…")
//  {action:"unsend", no, id}               cancella un proprio messaggio
//  {action:"read", no, id}                 letto fino a qui
//  {action:"styles", no}                   gli "Automix by…" che mi ha mandato
//  {action:"faces", nos:[...]}             foto
//  {action:"near", on}                     ci sono (o non ci sono più): chi altro è adesso sulla mia stessa Wi-Fi. Chi si nasconde non vede e non è visto
//  {action:"ring", no, ev, code?, lib?}    invito a suonare tra DJ vicini che non sono amici, e la risposta (ev: play | playx | playok | playno)
//  {action:"dj", dj|null}                  mostra agli amici che DJ sono (solo somme e medie), o smette
//  {action:"djs", nos:[...]}               che DJ sono gli amici che hanno scelto di mostrarlo
//  {action:"played", no, min, first}       abbiamo suonato insieme altri "min" minuti (lo dice solo chi ha aperto il back to back)
// Gli altri si indicano sempre con il loro numero: l'id interno dell'account non esce mai. Ogni azione riguarda solo coppie in cui c'è chi chiede.
export function makeHandler(deps: any) {
const { db, userFromDevice, poke, netOf } = deps;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Max-Age': '7200' };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const no = (error: string, status = 400) => json({ error }, status);
const MAX_BODY = 40_000, PAGE = 40, MAX_FRIENDS = 80, MAX_WAITING = 20, MAX_STYLE = 14_000, MAX_NEAR = 40, AWAY = 7 * 60e3;

// freno per chi insiste, in memoria: quante volte al minuto la stessa persona può fare la stessa cosa
const PER_MIN = { sync: 60, ask: 10, reply: 40, drop: 30, chat: 120, send: 60, unsend: 40, read: 120, styles: 60, faces: 60, near: 40, ring: 12, dj: 10, djs: 60, played: 4 }, hits = new Map();
function tooFast(k: string, max: number) {
  const now = Date.now(); if (hits.size > 5000) for (const [x, v] of hits) if (now - v.t > 60e3) hits.delete(x);
  let v = hits.get(k); if (!v || now - v.t > 60e3) hits.set(k, v = { n: 0, t: now }); return ++v.n > max;
}
// via i caratteri invisibili, quelli che girano la scritta e le pile di accenti. Nei messaggi gli a capo restano
const clean = (s: unknown, n: number, lines = false) => {
  let t = String(s ?? '').slice(0, n * 2 + 200).replace(/\r\n?/g, '\n').replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/(\p{M}{3})\p{M}+/gu, '$1');
  t = lines ? t.replace(/[\u0000-\u0009\u000b-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\n{3,}/g, '\n\n') : t.replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, ' ').replace(/\s+/g, ' ');
  return t.trim().slice(0, n);
};
const same = (s: unknown) => clean(s, 60).normalize('NFKD').replace(/\p{M}/gu, '').replace(/\s+/g, ' ').toLowerCase();
const num = (v: unknown, lo: number, hi: number) => (Number.isFinite(+v) ? Math.min(hi, Math.max(lo, +v)) : 0);
const nameOf = (p: any) => p?.dj_name || 'DJ';
const must = (r: any) => { if (r.error) throw r.error; return r.data; };

async function profile(id: string) {
  const p = must(await db.from('mm_profiles').select('id,dj_name,friend_no,inbox').eq('id', id).maybeSingle());
  return p || must(await db.from('mm_profiles').upsert({ id }).select('id,dj_name,friend_no,inbox').single());
}
const byNo = async (n: unknown) => (Number.isInteger(n) && n > 0 && n < 1e9 ? must(await db.from('mm_profiles').select('id,dj_name,friend_no,inbox').eq('friend_no', n).maybeSingle()) : null);
const pairOf = async (x: string, y: string) => must(await db.from('mm_friends').select('*').in('a', [x, y]).in('b', [x, y]).maybeSingle());
// l'amico con quel numero, solo se siamo davvero amici
async function friend(me: string, n: unknown) { const p = await byNo(n), r = p && await pairOf(me, p.id); return r && r.state === 'ok' ? { p, r } : null; }
// vicini: visti da poco sulla stessa rete
const fresh = () => new Date(Date.now() - AWAY).toISOString();
const spot = async (id: string) => must(await db.from('mm_near').select('net').eq('user_id', id).gt('seen', fresh()).maybeSingle())?.net;
async function around(x: string, y: string) { const n = await spot(x); return !!n && n === await spot(y); }
// le parole mandate con la richiesta diventano un messaggio normale della chat
async function say(r: any, by: string, note: string) {
  const { data: m, error } = await db.from('mm_friend_msgs').insert({ pair: r.id, by, kind: 'text', body: { text: note }, cid: 'note-' + by.slice(0, 8) }).select('*').single();
  if (error) { if (error.code !== '23505') throw error; return; } must(await db.from('mm_friends').update({ last: brief(m), last_id: m.id }).eq('id', r.id).lt('last_id', m.id));
}
const show = (m: any, me: string) => ({ id: m.id, me: m.by === me, kind: m.kind, body: m.body, at: Date.parse(m.created_at), cid: m.by === me ? m.cid : undefined });
// ciò che si vede nell'elenco: poche parole, mai tutto il messaggio
const brief = (m: any) => ({ by: m.by, kind: m.kind, at: m.created_at, text: m.kind === 'text' ? m.body.text.replace(/\s+/g, ' ').slice(0, 80) : m.kind === 'track' ? m.body.title.slice(0, 80) : '' });

// quanto ci siamo sentiti: solo conteggi
const TIE = ['msg', 'track', 'soul', 'play', 'min'], tieOf = (t: any) => Object.fromEntries(TIE.map((k) => [k, Math.floor(num(t?.[k], 0, 1e9))]));
const more = (t: any, o: any) => { const v: any = tieOf(t); for (const k in o) v[k] += o[k]; return v; };
// che DJ è: passano solo i campi previsti, e sono numeri. Di testo c'è solo il nome dei generi
function djOf(x: any) {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return null; const n = (v, lo, hi, d = 0) => +num(v, lo, hi).toFixed(d), maybe = (v, lo, hi, d = 3) => (typeof v === 'number' && Number.isFinite(v) ? n(v, lo, hi, d) : null);
  const g = (Array.isArray(x.g) ? x.g : []).slice(0, 8).map((e) => (Array.isArray(e) ? [clean(e[0], 24), n(e[1], 0, 1, 3)] : ['', 0])).filter((e) => e[0]), bpm = Array.isArray(x.bpm) && x.bpm.length === 3 ? x.bpm.map((b) => n(b, 0, 400)) : null, curve = Array.isArray(x.curve) && x.curve.length === 10 ? x.curve.map((c) => n(c, -1, 1, 3)) : null;
  return { v: 1, nights: n(x.nights, 0, 1e5), hours: n(x.hours, 0, 1e6, 1), tracks: n(x.tracks, 0, 1e6), moves: n(x.moves, 0, 1e7), g, bpm, curve, jump: maybe(x.jump, 0, 2), harm: maybe(x.harm, 0, 1), air: maybe(x.air, 0, 3600, 0), fresh: maybe(x.fresh, 0, 1), auto: maybe(x.auto, 0, 1) };
}

function body(kind: string, b: any) {
  if (!b || typeof b !== 'object') return null;
  if (kind === 'text') { const text = clean(b.text, 2000, true); return text ? { text } : null; }
  if (kind === 'track') {
    const title = clean(b.title, 200), k = typeof b.k === 'string' ? b.k.slice(0, 400) : ''; if (!title || !k) return null;
    const cov = typeof b.cov === 'string' && b.cov.length < 14_000 && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(b.cov) ? b.cov : '';
    return { k, title, artist: clean(b.artist, 200), bpm: num(b.bpm, 0, 400), key: /^(1[0-2]|[1-9])[AB]$/.test(b.key) ? b.key : '', dur: Math.round(num(b.dur, 0, 86400)), size: Math.round(num(b.size, 0, 4e9)), cov };
  }
  if (kind === 'style') { const s = b.style; return s && typeof s === 'object' && !Array.isArray(s) && JSON.stringify(s).length <= MAX_STYLE ? { style: s } : null; }
  return null;
}

const stamp = (p: any) => (p?.dj_at ? Date.parse(p.dj_at) : 0);
const acts = {
  async sync(me) {
    const P = await profile(me), rows = must(await db.from('mm_friends').select('*').or(`a.eq.${me},b.eq.${me}`)) || [], mineDj = must(await db.from('mm_profiles').select('dj_at').eq('id', me).maybeSingle());
    const other = (r) => (r.a === me ? r.b : r.a), ids = [...new Set(rows.map(other))], who = new Map();
    if (ids.length) for (const p of must(await db.from('mm_profiles').select('id,dj_name,friend_no,avatar_h,dj_at').in('id', ids))) who.set(p.id, p);
    const out = { me: { name: nameOf(P), no: P.friend_no, dj: stamp(mineDj) }, inbox: P.inbox, friends: [], asks: [], sent: [] };
    for (const r of rows) {
      const p = who.get(other(r)); if (!p) continue; const v = { no: p.friend_no, name: nameOf(p) }, mine = r.a === me;
      if (r.state === 'ok') { const l = r.last; out.friends.push({ ...v, face: p.avatar_h || '', dj: stamp(p), tie: tieOf(r.tie), room: r.room, host: mine, since: Date.parse(r.updated_at), fresh: !!l && l.by !== me && r.last_id > (mine ? r.read_a : r.read_b), last: l ? { me: l.by === me, kind: l.kind, text: l.text, at: Date.parse(l.at) } : null }); }
      else if (mine) { if (!r.hid) out.sent.push({ ...v, note: !!r.note }); }          // rifiutata o no, chi ha chiesto vede "in attesa"
      else if (r.state === 'ask') out.asks.push({ ...v, face: p.avatar_h || '', note: r.note || '', at: Date.parse(r.created_at) });
    }
    return json(out);
  },
  async ask(me, b) {
    const m = /^(.{1,60})#\s*(\d{4,8})$/.exec(clean(b.handle, 80)); if (!m) return no('Scrivi nome e numero, così: Nome#1234');
    const p = await byNo(+m[2]); if (!p || same(nameOf(p)) !== same(m[1])) return no('Nessuno con questo nome e numero', 404);
    if (p.id === me) return no('Questo sei tu');
    const note = clean(b.note, 200); if (note && !await around(me, p.id)) return no(`${nameOf(p)} non è più su questa Wi-Fi`, 409);
    const done = (state) => { poke(p.inbox); return json({ ok: true, state, name: nameOf(p), no: p.friend_no }); };
    for (let i = 0; i < 2; i++) {
      const r = await pairOf(me, p.id), set = async (o) => must(await db.from('mm_friends').update({ ...o, updated_at: new Date().toISOString() }).eq('id', r.id));
      if (r) {
        if (r.state === 'ok') return json({ ok: true, state: 'ok', name: nameOf(p), no: p.friend_no });
        if (r.a === me) { if (note && !r.note) { await set({ note, hid: false }); if (r.state === 'ask') poke(p.inbox); } else if (r.hid) await set({ hid: false }); return json({ ok: true, state: 'ask', name: nameOf(p), no: p.friend_no }); }   // già chiesta: nessun secondo avviso
        if (r.state === 'no' && r.hid) { await set({ a: me, b: p.id, state: 'ask', hid: false, note: note || null }); return done('ask'); }                          // io l'avevo rifiutata, lui l'aveva ritirata: riparto da me
        if (await full(me, p.id)) return no('Uno dei due ha già troppi amici', 409);
        await set({ state: 'ok', hid: false, note: null }); if (r.note) await say(r, p.id, r.note); if (note) await say(r, me, note); return done('ok');
      }
      const wait = must(await db.from('mm_friends').select('id').eq('a', me).in('state', ['ask', 'no'])) || [];
      if (wait.length >= MAX_WAITING) return no('Hai già tante richieste in attesa: ritirane qualcuna', 429);
      const { error } = await db.from('mm_friends').insert({ a: me, b: p.id, ...(note ? { note } : {}) });
      if (!error) return done('ask'); if (error.code !== '23505') throw error;   // chiesta da tutti e due nello stesso istante: si rilegge
    }
    return no('Riprova', 409);
  },
  async reply(me, b) {
    const p = await byNo(b.no), r = p && await pairOf(me, p.id); if (!r || r.state !== 'ask' || r.b !== me) return no('Questa richiesta non c\'è più', 404);
    if (b.yes && await full(me, p.id)) return no('Uno dei due ha già troppi amici', 409);
    must(await db.from('mm_friends').update({ state: b.yes ? 'ok' : 'no', updated_at: new Date().toISOString(), ...(b.yes && r.note ? { note: null } : {}) }).eq('id', r.id).eq('state', 'ask'));
    if (b.yes && r.note) await say(r, r.a, r.note);
    if (b.yes) poke(p.inbox); return json({ ok: true });   // il rifiuto non si comunica
  },
  async drop(me, b) {
    const p = await byNo(b.no), r = p && await pairOf(me, p.id); if (!r) return json({ ok: true });
    if (r.state === 'no' && r.a === me) must(await db.from('mm_friends').update({ hid: true }).eq('id', r.id));   // ritirarla non dà il diritto di rimandarla
    else if (r.state === 'ok' || (r.state === 'ask' && r.a === me)) { must(await db.from('mm_friends').delete().eq('id', r.id)); poke(p.inbox); }
    return json({ ok: true });
  },
  async chat(me, b) {
    const f = await friend(me, b.no); if (!f) return no('Non siete amici', 403);
    let q = db.from('mm_friend_msgs').select('*').eq('pair', f.r.id); if (Number.isInteger(b.before)) q = q.lt('id', b.before);
    const l = must(await q.order('id', { ascending: false }).limit(PAGE)) || [];
    return json({ msgs: l.reverse().map((m) => show(m, me)), more: l.length === PAGE });
  },
  async send(me, b) {
    const f = await friend(me, b.no); if (!f) return no('Non siete amici', 403);
    const o = body(b.kind, b.body), cid = String(b.cid || ''); if (!o || !/^[\w-]{6,40}$/.test(cid)) return no('Messaggio non valido');
    let again = false; const row = { pair: f.r.id, by: me, kind: b.kind, body: o, cid }; let { data: m, error } = await db.from('mm_friend_msgs').insert(row).select('*').single();
    if (error && error.code === '23505') { again = true; m = must(await db.from('mm_friend_msgs').select('*').eq('pair', row.pair).eq('by', me).eq('cid', cid).maybeSingle()); } else if (error) throw error;
    must(await db.from('mm_friends').update({ last: brief(m), last_id: m.id }).eq('id', f.r.id).lt('last_id', m.id));   // un invio più vecchio arrivato dopo non copre il più nuovo
    if (!again) must(await db.from('mm_friends').update({ tie: more(f.r.tie, { [b.kind === 'text' ? 'msg' : b.kind === 'track' ? 'track' : 'soul']: 1 }) }).eq('id', f.r.id));
    poke(f.p.inbox); return json({ msg: show(m, me) });
  },
  async unsend(me, b) {
    const f = await friend(me, b.no); if (!f || !Number.isInteger(b.id)) return no('Messaggio non trovato', 404);
    must(await db.from('mm_friend_msgs').delete().eq('id', b.id).eq('pair', f.r.id).eq('by', me));
    if (f.r.last_id === b.id) { const [m] = must(await db.from('mm_friend_msgs').select('*').eq('pair', f.r.id).order('id', { ascending: false }).limit(1)) || []; must(await db.from('mm_friends').update({ last: m ? brief(m) : null, last_id: m ? m.id : 0 }).eq('id', f.r.id).eq('last_id', b.id)); }
    poke(f.p.inbox); return json({ ok: true });
  },
  async read(me, b) {
    const f = await friend(me, b.no); if (!f || !Number.isInteger(b.id)) return no('Non siete amici', 403);
    const k = f.r.a === me ? 'read_a' : 'read_b', id = Math.min(b.id, f.r.last_id);
    if (id > f.r[k]) must(await db.from('mm_friends').update({ [k]: id }).eq('id', f.r.id).lt(k, id)); return json({ ok: true });
  },
  async styles(me, b) {
    const f = await friend(me, b.no); if (!f) return no('Non siete amici', 403);
    const l = must(await db.from('mm_friend_msgs').select('*').eq('pair', f.r.id).eq('by', f.p.id).eq('kind', 'style').order('id', { ascending: false }).limit(12)) || [];
    return json({ styles: l.map((m) => show(m, me)) });
  },
  async near(me, b, req) {
    const was = must(await db.from('mm_near').select('*').eq('user_id', me).maybeSingle()), net = b.on ? await netOf(req) : '', live = was && was.seen > fresh();
    const at = async (n) => (must(await db.from('mm_near').select('user_id').eq('net', n).gt('seen', fresh()).order('seen', { ascending: false }).limit(MAX_NEAR + 1)) || []).map((r) => r.user_id).filter((id) => id !== me).slice(0, MAX_NEAR);
    const who = async (ids, c) => (ids.length ? must(await db.from('mm_profiles').select(c).in('id', ids)) || [] : []), wake = async (ids) => poke((await who(ids, 'id,inbox')).map((p) => p.inbox), 'near');
    if (net) must(await db.from('mm_near').upsert({ user_id: me, net, seen: new Date().toISOString() })); else if (was) must(await db.from('mm_near').delete().eq('user_id', me));
    if (live && was.net !== net) await wake(await at(was.net));   // a chi lascio
    if (!net) return json({ near: [] });
    const ids = await at(net); if (!live || was.net !== net) await wake(ids);   // a chi trovo
    return json({ near: (await who(ids, 'id,dj_name,friend_no')).map((p) => ({ no: p.friend_no, name: nameOf(p) })) });
  },
  async ring(me, b) {
    const p = await byNo(b.no), ev = ['play', 'playx', 'playok', 'playno'].includes(b.ev) ? b.ev : ''; if (!p || p.id === me || !ev) return no('Invito non valido');
    if (ev === 'play' && !/^[A-Z0-9]{12}$/.test(b.code)) return no('Invito non valido');
    if (!await around(me, p.id)) return no(`${nameOf(p)} non è più su questa Wi-Fi`, 409);
    const r = await pairOf(me, p.id); if (ev === 'play' && r && r.state === 'no' && r.b === p.id) return json({ ok: true });   // ha rifiutato la mia amicizia: l'invito non gli arriva, e non si dice
    const P = await profile(me); poke(p.inbox, 'near-' + ev, { no: P.friend_no, name: nameOf(P), ...(ev === 'play' ? { code: b.code, lib: !!b.lib } : ev === 'playno' ? { why: b.why === 'busy' ? 'busy' : '' } : {}) });
    return json({ ok: true });
  },
  async dj(me, b) {
    const dj = b.dj ? djOf(b.dj) : null; if (b.dj && !dj) return no('Scheda non valida'); await profile(me);
    const at = dj ? new Date().toISOString() : null; must(await db.from('mm_profiles').update({ dj, dj_at: at }).eq('id', me)); return json({ ok: true, at: at ? Date.parse(at) : 0 });
  },
  async djs(me, b) {
    const want = (Array.isArray(b.nos) ? b.nos : []).filter((n) => Number.isInteger(n)).slice(0, MAX_FRIENDS); if (!want.length) return json({ djs: [] });
    const rows = must(await db.from('mm_friends').select('a,b,state').or(`a.eq.${me},b.eq.${me}`)) || [], ok = new Set(rows.filter((r) => r.state === 'ok').map((r) => (r.a === me ? r.b : r.a)));
    const L = must(await db.from('mm_profiles').select('id,friend_no,dj,dj_at').in('friend_no', want)) || []; return json({ djs: L.filter((p) => ok.has(p.id) && p.dj).map((p) => ({ no: p.friend_no, at: stamp(p), dj: p.dj })) });
  },
  async played(me, b) {
    const f = await friend(me, b.no); if (!f) return no('Non siete amici', 403);
    must(await db.from('mm_friends').update({ tie: more(f.r.tie, { min: Math.round(num(b.min, 0, 10)), play: b.first ? 1 : 0 }) }).eq('id', f.r.id)); return json({ ok: true });
  },
  async faces(me, b) {
    const want = (Array.isArray(b.nos) ? b.nos : []).filter((n) => Number.isInteger(n)).slice(0, 12); if (!want.length) return json({ faces: [] });
    const L = must(await db.from('mm_profiles').select('id,friend_no,avatar,avatar_h').in('friend_no', want)) || [], rows = must(await db.from('mm_friends').select('a,b,state').or(`a.eq.${me},b.eq.${me}`)) || [];
    // la foto la vedono gli amici e chi ha ricevuto la richiesta, non chi l'ha solo mandata
    const ok = new Set(rows.filter((r) => r.state === 'ok' || (r.state === 'ask' && r.b === me)).map((r) => (r.a === me ? r.b : r.a)));
    return json({ faces: L.filter((p) => ok.has(p.id)).map((p) => ({ no: p.friend_no, h: p.avatar_h || '', photo: p.avatar || '' })) });
  },
};
async function full(...ids: string[]) { for (const id of ids) if ((must(await db.from('mm_friends').select('id').or(`a.eq.${id},b.eq.${id}`).eq('state', 'ok')) || []).length >= MAX_FRIENDS) return true; return false; }

async function readBody(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') || 0) > max) return null;
  if (!req.body) return '';
  const rd = req.body.getReader(), dec = new TextDecoder(); let n = 0, s = '';
  for (;;) {
    const { done, value } = await rd.read(); if (done) return s + dec.decode();
    n += value.length; if (n > max) { await rd.cancel().catch(() => {}); return null; }
    s += dec.decode(value, { stream: true });
  }
}
return async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return no('Metodo non valido', 405);
  try {
    const raw = await readBody(req, MAX_BODY); if (raw === null) return no('Messaggio troppo grande', 413);
    let b: any; try { b = JSON.parse(raw); } catch { b = null; } if (!b || typeof b !== 'object') return no('Richiesta non valida');
    const act = typeof b.action === 'string' && Object.hasOwn(acts, b.action) ? acts[b.action] : null; if (!act) return no('Azione non valida');
    const u = await userFromDevice(req); if (!u) return no('Collega prima MixMafia al tuo account', 401);
    if (tooFast(b.action + '|' + u.id, PER_MIN[b.action])) return no('Un attimo: troppe richieste insieme', 429);
    return await act(u.id, b, req);
  } catch (e) { console.error(e); return no('Errore del server', 500); }
};
}
