// @ts-nocheck  (logica condivisa con il test Node, tipi lasciati larghi)
// POST .../functions/v1/requests (Edge Function Supabase "requests")  — richieste del pubblico via QR.
//
// Lato DJ (app MixMafia):
//  {action:"open", title}                      token dispositivo "mmd_..." di un utente Pro: apre la serata.
//                                              Risposta: {code, url, dj_key}. dj_key resta solo nell'app.
//  {action:"list", dj_key, since?}             richieste della serata (con voti e stato)
//  {action:"mark", dj_key, id, status}         status: queued | played | rejected | new
//  {action:"pause", dj_key, paused}            sospende / riapre le nuove richieste
//  {action:"close", dj_key}                    chiude la serata
//
// Lato pubblico (pagina /r/CODICE sul telefono, nessun account):
//  {action:"info", code, client}               nome serata, stato, richieste in attesa (per votarle), le mie richieste
//  {action:"send", code, client, title, artist?, name?}   nuova richiesta (o +1 se il brano è già stato chiesto)
//  {action:"vote", code, client, id}           +1 a una richiesta in attesa
// Logica senza dipendenze: index.ts la collega a Supabase, test/requests-e2e.mjs la prova con un database finto.
// deps: db (client supabase-js), isPro(userId), site() → URL del sito, userFromDevice(req)
export function makeHandler(deps: any) {
const { db, isPro, site, userFromDevice } = deps;
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'POST, OPTIONS' };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const enc = new TextEncoder();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const randomToken = (n = 24) => btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(n)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const SESSION_HOURS = 12;          // una serata dura al massimo 12 ore
const MAX_PENDING_PER_CLIENT = 3;  // richieste in attesa per telefono
const MIN_GAP_SEC = 20;            // tra una richiesta e l'altra dallo stesso telefono
const MAX_PER_SESSION = 2000;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STATUSES = new Set(['new', 'queued', 'played', 'rejected']);

// via anche i caratteri invisibili o che girano la scritta al contrario, e le pile di accenti che escono dalla riga
const clean = (s: unknown, n: number) => String(s ?? '').slice(0, 1000).replace(/[\u200b\u200e\u200f\u202a-\u202e\u2060-\u2069\ufeff]/g, '').replace(/(\p{M}{3})\p{M}+/gu, '$1').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029<>]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);
const norm = (s: unknown) => clean(s, 200).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();
// titolo per il confronto: se è fatto solo di simboli ("!!!", "???") resta com'è, altrimenti sarebbero tutti uguali
const normTitle = (s: string) => norm(s) || s.toLowerCase().replace(/\|/g, ' ').trim();
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// distanza tra due scritte (quante lettere cambiare)
function edits(a: string, b: string) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}
// stesso artista: mancante, uguale, con un'aggiunta in fondo ("daddy yankee feat snow") o con un refuso ("daddy yanke")
const sameArtist = (a: string, b: string) => !a || !b || a === b || a.startsWith(b + ' ') || b.startsWith(a + ' ') || edits(a, b) <= Math.min(2, Math.floor(Math.min(a.length, b.length) / 5));
// l'IP lo scrive la rete davanti alla funzione; x-forwarded-for, che chiunque può mandare, solo se manca il resto
const ip = (req: Request) => (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0]).trim() || 'x';
// Freno alle raffiche per IP, in memoria. È largo apposta: in un locale tutto il pubblico può uscire dallo stesso Wi-Fi.
const BURST = { send: 40, vote: 200 }, burst = new Map();
function tooFast(req: Request, action: 'send' | 'vote') {
  const now = Date.now(), k = action + '|' + ip(req);
  if (burst.size > 5000) for (const [x, v] of burst) if (now - v.t > 60e3) burst.delete(x);
  let v = burst.get(k); if (!v || now - v.t > 60e3) burst.set(k, v = { n: 0, t: now });
  return ++v.n > BURST[action];
}
const clientHash = async (req: Request, client: unknown) => await sha256('mmreq|' + clean(client, 64) + '|' + ip(req));
function sessionCode() {
  const b = crypto.getRandomValues(new Uint8Array(6));
  return [...b].map((x) => CODE_ALPHABET[x % CODE_ALPHABET.length]).join('');
}
const MAX_BODY = 8000;             // una richiesta vera sta in poche centinaia di caratteri
async function readBody(req: Request, max: number): Promise<string | null> {
  if (Number(req.headers.get('content-length') || 0) > max) return null;
  if (!req.body) return '';
  const rd = req.body.getReader(), dec = new TextDecoder(); let n = 0, s = '';
  for (;;) {
    const { done, value } = await rd.read();
    if (done) return s + dec.decode();
    n += value.length;
    if (n > max) { await rd.cancel().catch(() => {}); return null; }
    s += dec.decode(value, { stream: true });
  }
}
const live = (s: any) => s && !s.closed_at && new Date(s.expires_at) > new Date();
const pub = (r: any) => ({ id: r.id, title: r.title, artist: r.artist, votes: r.votes, status: r.status });

async function byKey(k: unknown) {
  if (!k) return null;
  const { data } = await db.from('mm_req_sessions').select('*').eq('dj_key_hash', await sha256(String(k))).maybeSingle();
  return data;
}
async function byCode(c: unknown) {
  const code = String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (!code) return null;
  const { data } = await db.from('mm_req_sessions').select('*').eq('code', code).maybeSingle();
  return data;
}


async function route(req: Request, b: any): Promise<Response> {

  // ---------------- DJ ----------------
  if (b.action === 'open') {
    const user = await userFromDevice(req);
    if (!user) return json({ error: 'Collega l\'app al tuo account MixMafia' }, 401);
    if (!(await isPro(user.id))) return json({ error: 'Le richieste del pubblico sono incluse nel piano Pro' }, 402);
    const now = new Date().toISOString();
    await db.from('mm_req_sessions').update({ closed_at: now }).eq('user_id', user.id).is('closed_at', null);
    const dj_key = 'mrk_' + randomToken(24);
    for (let i = 0; i < 6; i++) {
      const code = sessionCode();
      const { error } = await db.from('mm_req_sessions').insert({
        code, user_id: user.id, title: clean(b.title, 60) || 'Richieste al DJ', dj_key_hash: await sha256(dj_key),
        expires_at: new Date(Date.now() + SESSION_HOURS * 3600e3).toISOString(),
      });
      if (!error) return json({ code, dj_key, url: (await site()) + '/r/' + code, expires_in: SESSION_HOURS * 3600 });
    }
    return json({ error: 'Riprova' }, 500);
  }

  if (['list', 'mark', 'pause', 'close'].includes(b.action)) {
    const s = await byKey(b.dj_key);
    if (!s) return json({ error: 'Serata non trovata' }, 404);
    if (b.action === 'close') {
      await db.from('mm_req_sessions').update({ closed_at: new Date().toISOString() }).eq('id', s.id);
      return json({ ok: true });
    }
    if (!live(s)) return json({ error: 'Serata chiusa', closed: true }, 410);
    if (b.action === 'pause') {
      await db.from('mm_req_sessions').update({ paused: !!b.paused }).eq('id', s.id);
      return json({ ok: true, paused: !!b.paused });
    }
    if (b.action === 'mark') {
      if (!STATUSES.has(b.status)) return json({ error: 'Stato non valido' }, 400);
      if (!UUID.test(String(b.id))) return json({ error: 'Richiesta non valida' }, 400);
      const { error } = await db.from('mm_requests').update({ status: b.status, updated_at: new Date().toISOString() }).eq('id', b.id).eq('session_id', s.id);
      if (error) throw error;
      return json({ ok: true });
    }
    const { data, error } = await db.from('mm_requests').select('id,title,artist,name,votes,status,created_at,updated_at')
      .eq('session_id', s.id).order('created_at', { ascending: true }).limit(MAX_PER_SESSION);
    if (error) throw error;
    return json({ code: s.code, title: s.title, paused: !!s.paused, url: (await site()) + '/r/' + s.code, requests: data });
  }

  // ---------------- Pubblico ----------------
  const s = await byCode(b.code);
  if (!s) return json({ error: 'Codice serata non valido' }, 404);
  if (!live(s)) return json({ error: 'La serata è finita, grazie!', closed: true }, 410);
  const ch = await clientHash(req, b.client);

  if (b.action === 'info') {
    // le mie si chiedono a parte: così vedo anche quelle scartate e quelle con pochi voti
    const [{ data: rows, error: e1 }, { data: mine, error: e2 }] = await Promise.all([
      db.from('mm_requests').select('id,title,artist,votes,status').eq('session_id', s.id).eq('status', 'new').order('votes', { ascending: false }).limit(30),
      db.from('mm_requests').select('id,title,artist,votes,status').eq('session_id', s.id).eq('client_hash', ch).order('created_at', { ascending: false }).limit(20),
    ]);
    if (e1 || e2) throw e1 || e2;
    const ids = (rows || []).map((r) => r.id);
    const { data: myVotes } = ids.length ? await db.from('mm_req_votes').select('request_id').eq('client_hash', ch).in('request_id', ids) : { data: [] };
    const voted = new Set((myVotes || []).map((v) => v.request_id));
    return json({
      title: s.title, paused: !!s.paused,
      open: (rows || []).map((r) => ({ ...pub(r), voted: voted.has(r.id) })),
      mine: (mine || []).map((r) => pub(r)),
    });
  }

  if (s.paused) return json({ error: 'Il DJ al momento non accetta richieste' }, 423);

  if ((b.action === 'vote' || b.action === 'send') && tooFast(req, b.action)) return json({ error: 'Troppe richieste da questa rete. Riprova tra un minuto.' }, 429);

  if (b.action === 'vote') {
    if (!UUID.test(String(b.id))) return json({ error: 'Richiesta non più disponibile' }, 404);
    const { data: r } = await db.from('mm_requests').select('id,votes,status').eq('id', b.id).eq('session_id', s.id).maybeSingle();
    if (!r || r.status !== 'new') return json({ error: 'Richiesta non più disponibile' }, 404);
    const { error } = await db.from('mm_req_votes').insert({ request_id: r.id, client_hash: ch });
    if (error?.code === '23505') return json({ ok: true, already: true });   // voto già dato
    if (error) throw error;
    const { error: e2 } = await db.rpc('mm_req_vote', { rid: r.id });
    if (e2) throw e2;
    return json({ ok: true });
  }

  if (b.action === 'send') {
    const title = clean(b.title, 120), artist = clean(b.artist, 80), name = clean(b.name, 30);
    if (title.length < 2) return json({ error: 'Scrivi il titolo del brano' }, 400);
    const { data: mine } = await db.from('mm_requests').select('id,status,created_at').eq('session_id', s.id).eq('client_hash', ch).order('created_at', { ascending: false }).limit(20);
    const pending = (mine || []).filter((r) => r.status === 'new').length;
    if (pending >= MAX_PENDING_PER_CLIENT) return json({ error: `Hai già ${pending} richieste in attesa: aspetta che il DJ le veda` }, 429);
    if (mine?.[0] && Date.now() - new Date(mine[0].created_at).getTime() < MIN_GAP_SEC * 1000) return json({ error: 'Aspetta qualche secondo prima della prossima richiesta' }, 429);
    const { count } = await db.from('mm_requests').select('id', { count: 'exact', head: true }).eq('session_id', s.id);
    if ((count || 0) >= MAX_PER_SESSION) return json({ error: 'Troppe richieste per questa serata' }, 429);

    // stesso brano già chiesto da altri e ancora in attesa: diventa un +1
    // (stesso titolo; artista uguale, mancante o quasi uguale: "daddy yanke" = "Daddy Yankee")
    const tKey = normTitle(title), aKey = norm(artist), key = tKey + '|' + aKey;
    const { data: waiting } = await db.from('mm_requests').select('id,norm_key').eq('session_id', s.id).eq('status', 'new').limit(500);
    const same = (waiting || []).find((r) => {
      const [t, a] = r.norm_key.split('|');
      return t === tKey && sameArtist(a || '', aKey);
    });
    if (same) {
      const { error } = await db.from('mm_req_votes').insert({ request_id: same.id, client_hash: ch });
      if (error && error.code !== '23505') throw error;
      if (!error) await db.rpc('mm_req_vote', { rid: same.id });
      return json({ ok: true, id: same.id, merged: true });
    }
    const { data: row, error } = await db.from('mm_requests').insert({
      session_id: s.id, title, artist, name, norm_key: key, client_hash: ch,
    }).select('id').single();
    if (error) throw error;
    await db.from('mm_req_votes').insert({ request_id: row.id, client_hash: ch });
    return json({ ok: true, id: row.id });
  }

  return json({ error: 'Azione non valida' }, 400);
}

return async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  if (req.method !== 'POST') return json({ error: 'Usa POST' }, 405);
  try {
    const raw = await readBody(req, MAX_BODY);
    if (raw === null) return json({ error: 'Richiesta troppo grande' }, 413);
    let b: any = null; try { b = JSON.parse(raw); } catch { /* corpo vuoto o non valido */ }
    return await route(req, b && typeof b === 'object' ? b : {});
  }
  catch (e) { console.error(e); return json({ error: 'Errore del server' }, 500); }
};
}
