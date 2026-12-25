// Client condiviso delle pagine del sito: Supabase Auth + chiamate alle API MixMafia.
import { createClient } from '/vendor/supabase.js';

// Le API stanno nella Edge Function Supabase "api".
export const API = 'https://tvqrqhqhebqvltjiulwx.supabase.co/functions/v1/api';
// Indirizzo e chiave pubblica (fatta per stare nelle pagine) sono scritti qui: chiederli al server teneva la pagina vuota fino a 2 secondi.
const URL_ = 'https://tvqrqhqhebqvltjiulwx.supabase.co', KEY = 'sb_publishable_8xyDw-MS6h-99SQowfxqYA__qOQLKfO';
// Il resto della configurazione (link per scaricare l'app) arriva dopo, senza far aspettare la pagina.
export const config = fetch(API + '/config').then((r) => r.json()).catch(() => ({}));
export const sb = createClient(URL_, KEY, { auth: { flowType: 'pkce', detectSessionInUrl: true, persistSession: true } });
// L'email per cambiare password si apre spesso su un altro dispositivo: qui serve un link che non dipende dal browser che l'ha chiesto.
export const askReset = (email, redirectTo) => createClient(URL_, KEY, { auth: { flowType: 'implicit', storageKey: 'mm-reset', persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } }).auth.resetPasswordForEmail(email, { redirectTo });
export const $ = (s) => document.querySelector(s);

export async function session() {
  const { data } = await sb.auth.getSession();
  return data.session;
}
export async function api(path, data) {
  const s = await session();
  const r = await fetch(API + '/' + path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(s ? { authorization: 'Bearer ' + s.access_token } : {}) },
    body: JSON.stringify(data || {}),
  }).catch(() => { throw new Error('Non riesco a collegarmi. Controlla la connessione e riprova.'); });   // senza rete il browser risponde in inglese
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Errore ' + r.status), { status: r.status });
  return j;
}
export function msg(el, text, err) {
  el.textContent = text || '';
  el.classList.toggle('err', !!err);
}
