// Edge Function Supabase "requests" (verify_jwt = false: il controllo lo fa il codice).
// Richieste del pubblico via QR: il DJ apre la serata dall'app, il pubblico chiede i brani da /r/CODICE.
// La logica sta in handler.ts; qui solo il collegamento al database e al piano dell'utente.
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';
import { makeHandler } from './handler.ts';

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
const PRO = new Set(['trialing', 'active', 'past_due']);
const enc = new TextEncoder();
const sha256 = async (s: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');

let siteUrl = '', siteAt = 0;
async function site() {
  if (!siteUrl || Date.now() - siteAt > 60e3) {
    const { data } = await db.from('mm_settings').select('value').eq('key', 'site_url').maybeSingle();
    siteUrl = (data?.value || 'https://mixmafia.vercel.app').replace(/\/$/, ''); siteAt = Date.now();
  }
  return siteUrl;
}
// stesso token dispositivo "mmd_..." usato per la licenza (vedi la funzione "api")
async function userFromDevice(req: Request) {
  const h = req.headers.get('authorization') || '';
  const t = h.startsWith('Bearer ') ? h.slice(7).trim() : '';
  if (!t.startsWith('mmd_')) return null;
  const { data } = await db.from('mm_devices').select('user_id,revoked_at').eq('token_hash', await sha256(t)).maybeSingle();
  return data && !data.revoked_at ? { id: data.user_id as string } : null;
}
async function isPro(userId: string) {
  const { data, error } = await db.from('mm_profiles').select('sub_status,comp_active,comp_until').eq('id', userId).maybeSingle();
  if (error) throw error;
  // Pro anche con un buono ancora valido (stessa regola di planFromProfile nella funzione "api")
  const invite = !!data?.comp_active && (!data.comp_until || new Date(data.comp_until) > new Date());
  return invite || PRO.has(data?.sub_status || '');
}

Deno.serve(makeHandler({ db, isPro, site, userFromDevice }));
