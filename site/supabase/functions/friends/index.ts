// Edge Function Supabase "friends" (verify_jwt = false: il controllo lo fa il codice).
// Sezione Amici dell'app: amicizie, chat, schede dei brani. La logica sta in handler.ts; qui solo database, accesso e avvisi in tempo reale.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { makeHandler } from './handler.ts';

const URL_ = Deno.env.get('SUPABASE_URL')!, KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
const db = createClient(URL_, KEY, { auth: { persistSession: false, autoRefreshToken: false } });
const enc = new TextEncoder();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

// stesso token dispositivo "mmd_..." usato per la licenza (vedi la funzione "api")
async function userFromDevice(req: Request) {
  const h = req.headers.get('authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!t.startsWith('mmd_')) return null;
  const { data, error } = await db.from('mm_devices').select('user_id,revoked_at').eq('token_hash', await sha256(t)).maybeSingle();
  if (error) throw error;
  return data && !data.revoked_at ? { id: data.user_id as string } : null;
}
// "c'è una novità": un colpetto vuoto sulla stanza segreta di chi deve saperlo. Cosa c'è di nuovo lo chiede poi la sua app, con il suo accesso.
// Se non arriva non si perde niente: l'app ricontrolla comunque da sola.
// ev e p servono solo ai DJ vicini ("near" = è cambiato chi c'è, "play…" = invito a suonare): lì il nome lo scrive il server, non chi invita.
function poke(to: string | string[], ev = 'new', p: unknown = {}) {
  const list = [to].flat(); if (!list.length) return;
  const job = fetch(URL_ + '/realtime/v1/api/broadcast', {
    method: 'POST', headers: { 'content-type': 'application/json', apikey: KEY, authorization: 'Bearer ' + KEY }, signal: AbortSignal.timeout(4000),
    body: JSON.stringify({ messages: list.map((x) => ({ topic: 'mmu-' + x, event: 'm', payload: { ev, p, from: 'server', to: '' }, private: false })) }),
  }).then((r) => { if (!r.ok) console.error('avviso', r.status); return r.body?.cancel(); }).catch((e) => console.error('avviso', e));
  (globalThis as any).EdgeRuntime?.waitUntil?.(job);
}
// "stessa Wi-Fi" = stesso indirizzo visto da fuori. Lo scrive la rete davanti alla funzione (come in "api"); x-forwarded-for, che chiunque può mandare, non si guarda.
// Esce solo un'impronta. Con IPv6 ogni apparecchio ha il suo indirizzo: conta la parte della rete, le prime quattro cifre.
let hk: Promise<CryptoKey> | null = null;
async function netOf(req: Request) {
  let ip = (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || '').trim().toLowerCase(); if (!ip) return '';
  const v4 = /^(?:::ffff:)?(\d+\.\d+\.\d+\.\d+)$/.exec(ip); if (v4) ip = v4[1];
  else { const [a, b] = ip.split('::'), l = a ? a.split(':') : [], r = b ? b.split(':') : []; ip = [...l, ...(b === undefined ? [] : Array(Math.max(0, 8 - l.length - r.length)).fill('0')), ...r].slice(0, 4).map((x) => x.replace(/^0+(?=.)/, '')).join(':'); }
  const k = await (hk ??= crypto.subtle.importKey('raw', enc.encode(KEY), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']));
  return [...new Uint8Array(await crypto.subtle.sign('HMAC', k, enc.encode('mm-near|' + ip)))].slice(0, 16).map((b) => b.toString(16).padStart(2, '0')).join('');
}

Deno.serve(makeHandler({ db, userFromDevice, poke, netOf }));
