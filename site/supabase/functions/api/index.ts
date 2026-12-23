// MixMafia API (Supabase Edge Function "api", verify_jwt = false: l'autenticazione la fa il codice).
// Percorsi: /api/config | /api/start-trial | /api/billing | /api/webhook | /api/license | /api/device
// Segreti: SUPABASE_URL e SUPABASE_SERVICE_ROLE_KEY sono automatici; la chiave Stripe è il secret STRIPE_SECRET_KEY
// oppure, in alternativa, la riga stripe_secret_key di mm_settings.
// Impostazioni non segrete e chiave privata della licenza stanno in public.mm_settings (leggibile solo dal service role).
import Stripe from 'npm:stripe@23.4.0';
import { createClient } from 'npm:@supabase/supabase-js@2.120.1';

const TRIAL_DAYS = 30;
const LICENSE_TTL = 7 * 24 * 3600;     // l'app resta Pro offline al massimo 7 giorni
const MAX_DESKTOP_DEVICES = 3;
const CODE_TTL_MIN = 15;
const PRO = new Set(['trialing', 'active', 'past_due']);

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
let _stripe: Stripe | null = null;
const stripe = () => { if (!_stripe) throw new Error('Stripe non inizializzato'); return _stripe; };

let _settings: Record<string, string> | null = null;
let _settingsAt = 0;
async function settings(): Promise<Record<string, string>> {
  if (_settings && Date.now() - _settingsAt < 60e3) return _settings;
  const { data, error } = await db.from('mm_settings').select('key,value');
  if (error) {   // database irraggiungibile: valgono le ultime impostazioni lette, mai un elenco vuoto
    if (_settings) return _settings;
    throw error;
  }
  const loaded: Record<string, string> = Object.fromEntries((data || []).map((r) => [r.key, r.value]));
  _settings = loaded;
  _settingsAt = Date.now();
  return loaded;
}
const site = async () => ((await settings()).site_url || 'http://localhost:3000').replace(/\/$/, '');

// --- HTTP ---
const CORS = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info', 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Max-Age': '7200' };
const json = (d: unknown, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...CORS } });
const bearer = (req: Request) => { const h = req.headers.get('authorization') || ''; return h.startsWith('Bearer ') ? h.slice(7).trim() : null; };

// Freno per chi insiste (in memoria, per istanza): max richieste ogni ms per la stessa chiave.
const MAX_BODY = 100_000;              // la cosa più grande che arriva è la foto del profilo (60.000 caratteri)
const hits = new Map<string, { n: number; t: number; ms: number }>();
function tooFast(key: string, max: number, ms = 60e3) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (now - v.t > v.ms) hits.delete(k);
  let v = hits.get(key);
  if (!v || now - v.t > ms) hits.set(key, v = { n: 0, t: now, ms });
  return ++v.n > max;
}
const VOTES_MAX = 10_000, VOTES_PAGE = 100;   // voti agli switch: quanti per account e quanti per risposta
const slowDown = () => json({ error: 'Troppe richieste. Riprova tra qualche minuto.' }, 429);
// l'IP lo scrive la rete davanti alla funzione; x-forwarded-for, che chiunque può mandare, solo se manca il resto
const ip = (req: Request) => (req.headers.get('cf-connecting-ip') || req.headers.get('x-real-ip') || (req.headers.get('x-forwarded-for') || '').split(',')[0]).trim() || 'x';

// --- crypto (WebCrypto) ---
const enc = new TextEncoder();
const b64u = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const randomToken = (n = 32) => b64u(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(s: string) { return [...new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join(''); }
const ALPH = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
function userCode() { const s = [...crypto.getRandomValues(new Uint8Array(8))].map((x) => ALPH[x % ALPH.length]).join(''); return s.slice(0, 4) + '-' + s.slice(4); }
let _key: Promise<CryptoKey> | null = null;
function licenseKey() {
  return (_key ||= settings().then((s) => {
    const pem = s.license_private_key.replace(/\\n/g, '\n').replace(/-----[^-]+-----/g, '').replace(/\s/g, '');
    const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
    return crypto.subtle.importKey('pkcs8', der, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  }).catch((e) => { _key = null; throw e; }));   // un errore passeggero non deve restare in memoria
}
async function signLicense(payload: unknown) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  const sig = new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await licenseKey(), enc.encode(body)));
  return body + '.' + b64u(sig);           // WebCrypto firma già in formato r||s (P1363), come lo verifica l'app
}

// --- utenti ---
async function userFromSession(req: Request) {
  const t = bearer(req);
  if (!t || t.startsWith('mmd_')) return null;
  const { data, error } = await db.auth.getUser(t);
  return error || !data?.user ? null : data.user;
}
async function userFromDevice(req: Request) {
  const t = bearer(req);
  if (!t || !t.startsWith('mmd_')) return null;
  const { data } = await db.from('mm_devices').select('id,user_id,revoked_at').eq('token_hash', await sha256(t)).maybeSingle();
  if (!data || data.revoked_at) return null;
  await db.from('mm_devices').update({ last_seen_at: new Date().toISOString() }).eq('id', data.id);
  return { id: data.user_id as string, email: undefined as string | undefined, deviceId: data.id as string };
}
async function getProfile(id: string) {
  const { data } = await db.from('mm_profiles').select('*').eq('id', id).maybeSingle();
  if (data) return data;
  const { data: c, error } = await db.from('mm_profiles').upsert({ id }).select('*').single();
  if (error) throw error;
  return c;
}
async function ensureCustomer(user: { id: string; email?: string }, p: any) {
  if (p.stripe_customer_id) return p.stripe_customer_id as string;
  const c = await stripe().customers.create({ email: user.email, metadata: { user_id: user.id } }, { idempotencyKey: 'customer-' + user.id });
  await db.from('mm_profiles').update({ stripe_customer_id: c.id, updated_at: new Date().toISOString() }).eq('id', user.id);
  p.stripe_customer_id = c.id;
  return c.id;
}
async function issueDeviceToken(userId: string, name: string, kind: 'desktop' | 'web') {
  const token = 'mmd_' + randomToken(32);
  const now = new Date().toISOString();
  if (kind === 'web') {
    await db.from('mm_devices').update({ revoked_at: now }).eq('user_id', userId).eq('kind', 'web').is('revoked_at', null);
  } else {
    const { data: act } = await db.from('mm_devices').select('id').eq('user_id', userId).eq('kind', 'desktop').is('revoked_at', null).order('created_at', { ascending: true });
    const extra = (act?.length || 0) - (MAX_DESKTOP_DEVICES - 1);
    if (extra > 0) await db.from('mm_devices').update({ revoked_at: now }).in('id', act!.slice(0, extra).map((d) => d.id));
  }
  const { error } = await db.from('mm_devices').insert({ user_id: userId, token_hash: await sha256(token), name: (name || '').slice(0, 80), kind });
  if (error) throw error;
  return token;
}

// --- piano ---
function planFromProfile(p: any) {
  const status = p?.sub_status || 'none';
  const invite = !!p?.comp_active && (!p.comp_until || new Date(p.comp_until) > new Date());
  const inviteUntil = invite && p.comp_until ? Math.floor(new Date(p.comp_until).getTime() / 1000) : null;
  const base = {
    trialUsed: !!p?.trial_used, cancelAtPeriodEnd: !!p?.cancel_at_period_end, hasPaymentMethod: !!p?.has_payment_method,
    hasSubscription: !!p?.sub_id, invite, inviteUntil,
    inviteDays: invite ? (p.comp_days ?? null) : null,
    inviteSince: invite && p.comp_since ? Math.floor(new Date(p.comp_since).getTime() / 1000) : null,
  };
  // Pro regalato con un buono: vale finché lo decide l'admin (o fino alla data scelta).
  // Intanto l'abbonamento Stripe (prova o pagamento) resta sospeso: nessun addebito, vedi syncInvitePause.
  if (invite) return { ...base, plan: 'pro', status: 'invite', subStatus: status, trial: false, until: inviteUntil };
  return {
    ...base, plan: PRO.has(status) ? 'pro' : 'free', status, trial: status === 'trialing',
    until: p?.period_end ? Math.floor(new Date(p.period_end).getTime() / 1000) : null,
  };
}
// carta salvata sul cliente (vale anche per gli abbonamenti che non ne hanno una propria)
async function customerHasCard(id: string) {
  const c: any = await stripe().customers.retrieve(id);
  return !c.deleted && !!(c.invoice_settings?.default_payment_method || c.default_source);
}
async function syncSubscription(sub: any) {
  const customerId = typeof sub.customer === 'string' ? sub.customer : sub.customer?.id;
  const end = sub.status === 'trialing' && sub.trial_end ? sub.trial_end : (sub.items?.data?.[0]?.current_period_end ?? sub.current_period_end ?? null);
  const row: Record<string, unknown> = {
    sub_id: sub.id, sub_status: sub.status, period_end: end ? new Date(end * 1000).toISOString() : null,
    cancel_at_period_end: !!sub.cancel_at_period_end, has_payment_method: !!(sub.default_payment_method || sub.default_source) || await customerHasCard(customerId),
    updated_at: new Date().toISOString(),
  };
  if (sub.trial_end) row.trial_used = true;
  const uid = sub.metadata?.user_id;
  const sel = db.from('mm_profiles').select('id,sub_id,sub_status');
  const { data: prof } = await (uid ? sel.eq('id', uid) : sel.eq('stripe_customer_id', customerId)).maybeSingle();
  if (!prof) return;
  // un evento in ritardo di un vecchio abbonamento non sovrascrive quello nuovo ancora valido
  if (prof.sub_id && prof.sub_id !== sub.id && PRO.has(prof.sub_status) && !PRO.has(sub.status)) return;
  const { error } = await db.from('mm_profiles').update(row).eq('id', prof.id);
  if (error) throw error;
}


// --- configurazione Stripe automatica (una volta sola, idempotente) ---
// Crea prodotto + prezzo 12 €/mese, configurazione del portale clienti e webhook, e li salva in mm_settings.
let _setup: Promise<void> | null = null;
async function putSetting(key: string, value: string) {
  const { error } = await db.from('mm_settings').upsert({ key, value });
  if (error) throw error;
  if (_settings) _settings[key] = value;
}
function ensureStripe() {
  return (_setup ||= (async () => {
    const s = await settings();
    const key = Deno.env.get('STRIPE_SECRET_KEY') || s.stripe_secret_key;
    if (!key) throw new Error('Chiave Stripe mancante');
    _stripe ||= new Stripe(key, { httpClient: Stripe.createFetchHttpClient() });
    const mode = key.startsWith('sk_live') || key.startsWith('rk_live') ? 'live' : 'test';
    if (s.stripe_mode === mode && s.stripe_price_id && s.stripe_portal_config && s.stripe_webhook_id) return;
    const st = stripe();
    const LK = 'mixmafia_pro_monthly';
    let price = (await st.prices.list({ lookup_keys: [LK], active: true, limit: 1 })).data[0];
    if (!price) {
      const product = await st.products.create({ name: 'MixMafia Pro', description: 'Automix, abbinamenti e registrazione del mix' });
      price = await st.prices.create({ product: product.id, currency: 'eur', unit_amount: 1200, recurring: { interval: 'month' }, tax_behavior: 'inclusive', lookup_key: LK });
    }
    const portal = await st.billingPortal.configurations.create({
      business_profile: { headline: 'MixMafia: gestisci il tuo abbonamento Pro' },
      features: {
        payment_method_update: { enabled: true },
        invoice_history: { enabled: true },
        customer_update: { enabled: true, allowed_updates: ['email', 'address', 'tax_id'] },
        subscription_cancel: { enabled: true, mode: 'at_period_end' },
      },
    });
    const hookUrl = Deno.env.get('SUPABASE_URL') + '/functions/v1/api/webhook';
    const hooks = (await st.webhookEndpoints.list({ limit: 100 })).data.filter((h) => h.url === hookUrl);
    const hook = hooks[0] || await st.webhookEndpoints.create({
      url: hookUrl, description: 'MixMafia',
      enabled_events: ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed', 'customer.subscription.trial_will_end', 'checkout.session.completed', 'customer.updated'],
    });
    await putSetting('stripe_price_id', price.id);
    await putSetting('stripe_portal_config', portal.id);
    // Stripe dà il segreto della firma solo quando crea il webhook. Per un webhook già esistente quello vecchio potrebbe non valere più.
    if (hook.secret) await putSetting('stripe_webhook_secret', hook.secret);
    else if (hook.id !== s.stripe_webhook_id && s.stripe_webhook_secret) await putSetting('stripe_webhook_secret', '');
    await putSetting('stripe_webhook_id', hook.id);
    await putSetting('stripe_mode', mode);
  })().catch((e) => { _setup = null; throw e; }));
}

const isAdmin = async (id: string) => ((await settings()).admin_user_ids || '').split(',').map((x) => x.trim()).includes(id);
async function licenseFor(user: { id: string; email?: string }) {
  const p = await getProfile(user.id), info = planFromProfile(p);
  const now = Math.floor(Date.now() / 1000);
  // Se il Pro ha una fine certa (buono, prova senza carta, disdetta) la licenza offline finisce lì.
  // Con il rinnovo automatico no: chi paga non deve restare senza Pro a metà serata perché è offline o il webhook tarda.
  const ends = info.plan === 'pro' && info.until && (info.invite || info.cancelAtPeriodEnd || (info.trial && !info.hasPaymentMethod));
  const exp = ends ? Math.min(now + LICENSE_TTL, info.until!) : now + LICENSE_TTL;
  const name = p.dj_name || null, avatar = p.avatar || null;
  const license = await signLicense({ v: 1, sub: user.id, plan: info.plan, status: info.status, trial: info.trial, until: info.until, name, iat: now, exp });
  const admin = await isAdmin(user.id);
  // votes: copia dei voti agli switch nell'account, accesa finché l'utente non la spegne dall'app
  return { ...info, email: user.email, name, avatar, license, votes: !p.votes_off, ...(admin ? { admin: true } : {}) };
}
// Buono attivo → sospende gli addebiti dell'abbonamento (pause_collection) fino alla fine del buono; buono tolto → riprende.
async function syncInvitePause(userId: string) {
  const p = await getProfile(userId);
  if (!p.sub_id || !['trialing', 'active', 'past_due', 'unpaid'].includes(p.sub_status)) return;
  await ensureStripe();
  const invite = !!p.comp_active && (!p.comp_until || new Date(p.comp_until) > new Date());
  const pause = invite ? { behavior: 'void', ...(p.comp_until ? { resumes_at: Math.floor(new Date(p.comp_until).getTime() / 1000) } : {}) } : '';
  try { await stripe().subscriptions.update(p.sub_id, { pause_collection: pause as any }); } catch (e) { console.error('pausa abbonamento', e); }
}
const normCode = (c: unknown) => String(c || '').toUpperCase().replace(/[^A-Z0-9]/g, '').replace(/^MM(?=[A-Z0-9]{12}$)/, '');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Tentativi sbagliati di riscattare un buono: contati nel database (le istanze della funzione sono tante e durano poco).
// Il conto in memoria resta come riserva se la tabella non c'è o non risponde.
const TRY_WINDOW = 15 * 60e3, MAX_TRIES = 5;
const failures = new Map<string, { n: number; t: number }>();
const recent = (id: string) => { const f = failures.get(id); return f && Date.now() - f.t < TRY_WINDOW ? f.n : 0; };
async function redeemTries(userId: string) {
  const { count } = await db.from('mm_redeem_attempts').select('id', { count: 'exact', head: true }).eq('user_id', userId).gt('created_at', new Date(Date.now() - TRY_WINDOW).toISOString());
  return Math.max(count || 0, recent(userId));
}
async function redeemFailed(userId: string) {
  failures.set(userId, { n: recent(userId) + 1, t: Date.now() });
  const { error } = await db.from('mm_redeem_attempts').insert({ user_id: userId });
  if (error) console.error('tentativi buono', error);
}
async function redeemClear(userId: string) {
  failures.delete(userId);
  await db.from('mm_redeem_attempts').delete().eq('user_id', userId);
}

// --- rotte ---
const routes: Record<string, (req: Request, b: any, raw: string) => Promise<Response>> = {
  async config() {
    let stripeReady = false;
    try { await ensureStripe(); stripeReady = true; } catch (e) { console.error('setup Stripe', e); }
    const s = await settings();
    return json({ stripeReady, supabaseUrl: Deno.env.get('SUPABASE_URL'), supabaseAnonKey: s.supabase_anon_key || '', stripePublishableKey: s.stripe_publishable_key || '', downloadWin: s.download_win || '', downloadMac: s.download_mac || '' });
  },

  // Avvia la prova Pro di 30 giorni senza carta. A fine prova senza carta l'abbonamento va in pausa = Free.
  async 'start-trial'(req) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (!user.email_confirmed_at) return json({ error: 'Conferma prima la tua email' }, 403);
    const p = await getProfile(user.id);
    if (p.trial_used || p.sub_id) return json(planFromProfile(p));
    await ensureStripe();
    const customer = await ensureCustomer(user, p);
    const sub = await stripe().subscriptions.create({
      customer, items: [{ price: (await settings()).stripe_price_id }],
      trial_period_days: TRIAL_DAYS,
      trial_settings: { end_behavior: { missing_payment_method: 'pause' } },
      payment_settings: { save_default_payment_method: 'on_subscription' },
      metadata: { user_id: user.id },
    }, { idempotencyKey: 'trial-' + user.id });
    await db.from('mm_profiles').update({ trial_used: true }).eq('id', user.id);
    await syncSubscription(sub);
    return json(planFromProfile(await getProfile(user.id)));
  },

  // subscribe: prova/pausa/attivo → portale Stripe (aggiungi carta, riattiva); altrimenti Checkout 12 €/mese.
  async billing(req, b) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (b.action !== 'portal' && b.action !== 'subscribe') return json({ error: 'Azione non valida' }, 400);
    await ensureStripe();
    const p = await getProfile(user.id);
    const customer = await ensureCustomer(user, p);
    const back = (await site()) + '/account?ok=1';
    if (b.action === 'portal' || ['trialing', 'paused', 'active', 'past_due', 'unpaid'].includes(p.sub_status)) {
      const s = await stripe().billingPortal.sessions.create({ customer, return_url: back, configuration: (await settings()).stripe_portal_config });
      return json({ url: s.url });
    }
    const s = await stripe().checkout.sessions.create({
      mode: 'subscription', customer, line_items: [{ price: (await settings()).stripe_price_id, quantity: 1 }],
      subscription_data: { metadata: { user_id: user.id } }, allow_promotion_codes: true,
      success_url: back, cancel_url: (await site()) + '/account', locale: 'it',
    });
    return json({ url: s.url });
  },

  // Webhook Stripe: se c'è il segreto (STRIPE_WEBHOOK_SECRET o mm_settings) controlla la firma;
  // altrimenti rilegge l'evento da Stripe con la chiave segreta (un evento falso non esiste lì).
  async webhook(req, b, raw) {
    if (!/^evt_[A-Za-z0-9_]{1,80}$/.test(String(b.id || ''))) return json({ error: 'Evento non valido' }, 400);
    await ensureStripe();
    const secret = Deno.env.get('STRIPE_WEBHOOK_SECRET') || (await settings()).stripe_webhook_secret;
    let ev: any;
    if (secret) {
      try { ev = await stripe().webhooks.constructEventAsync(raw, req.headers.get('stripe-signature') || '', secret, undefined, Stripe.createSubtleCryptoProvider()); }
      catch (e) { console.error('firma webhook', e); return json({ error: 'Firma non valida' }, 400); }
    } else {
      if (tooFast('webhook|' + ip(req), 120)) return slowDown();   // senza firma ogni evento costa una domanda a Stripe
      ev = await stripe().events.retrieve(b.id);
    }
    const o = ev.data.object;
    if (ev.type.startsWith('customer.subscription.')) await syncSubscription(await stripe().subscriptions.retrieve(o.id));
    else if (ev.type === 'checkout.session.completed' && o.subscription) await syncSubscription(await stripe().subscriptions.retrieve(o.subscription));
    else if (ev.type === 'customer.updated') {
      // lo stato di adesso, non quello dell'evento: gli eventi possono arrivare in ritardo o in disordine
      const { data: prof } = await db.from('mm_profiles').select('id,sub_id').eq('stripe_customer_id', o.id).maybeSingle();
      if (prof) {
        const has = await customerHasCard(o.id) || !!(prof.sub_id && (await stripe().subscriptions.retrieve(prof.sub_id)).default_payment_method);
        const { error } = await db.from('mm_profiles').update({ has_payment_method: has, updated_at: new Date().toISOString() }).eq('id', prof.id);
        if (error) throw error;
      }
    }
    return json({ received: true });
  },

  // Pagamento dentro MixMafia (finestra con Stripe Payment Element, senza uscire dal sito/app).
  // 1) setup-intent: prepara il salvataggio della carta  2) activate: usa la carta per la prova, la riattivazione o un nuovo abbonamento.
  async 'setup-intent'(req) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (tooFast('carta|' + user.id, 10, 10 * 60e3)) return slowDown();   // niente prove di carte a raffica
    await ensureStripe();
    const p = await getProfile(user.id);
    const customer = await ensureCustomer(user, p);
    const si = await stripe().setupIntents.create({ customer, usage: 'off_session', automatic_payment_methods: { enabled: true }, metadata: { user_id: user.id } });
    return json({ clientSecret: si.client_secret, publishableKey: (await settings()).stripe_publishable_key || '', plan: planFromProfile(p) });
  },

  async activate(req, b) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (!/^seti_[A-Za-z0-9]+$/.test(String(b.setupIntent || ''))) return json({ error: 'Carta non confermata' }, 400);
    await ensureStripe();
    const p = await getProfile(user.id);
    const customer = await ensureCustomer(user, p);
    const si = await stripe().setupIntents.retrieve(String(b.setupIntent));
    if (si.customer !== customer || si.status !== 'succeeded' || !si.payment_method) return json({ error: 'Carta non confermata' }, 400);
    const pm = typeof si.payment_method === 'string' ? si.payment_method : si.payment_method.id;
    await stripe().customers.update(customer, { invoice_settings: { default_payment_method: pm } });
    let sub: any = p.sub_id ? await stripe().subscriptions.retrieve(p.sub_id) : null;
    try {
      if (sub && ['trialing', 'active', 'past_due', 'unpaid'].includes(sub.status)) {
        // una disdetta programmata si annulla solo se chi paga l'ha chiesto davvero ('subscribe'), mai cambiando carta
        sub = await stripe().subscriptions.update(sub.id, b.mode === 'subscribe' ? { default_payment_method: pm, cancel_at_period_end: false } : { default_payment_method: pm });
      } else if (sub && sub.status === 'paused') {
        await stripe().subscriptions.update(sub.id, { default_payment_method: pm });
        sub = await stripe().subscriptions.resume(sub.id);
      } else {
        sub = await stripe().subscriptions.create({
          customer, items: [{ price: (await settings()).stripe_price_id }], default_payment_method: pm,
          payment_behavior: 'error_if_incomplete', metadata: { user_id: user.id },
        }, { idempotencyKey: 'sub-' + si.id });
      }
    } catch (e: any) {
      // solo i messaggi della banca sulla carta: gli altri parlano della nostra configurazione
      console.error('activate', e);
      return json({ error: e?.type === 'StripeCardError' && e.message ? 'Pagamento non riuscito: ' + e.message : 'Pagamento non riuscito. Riprova tra poco.' }, 402);
    }
    await syncSubscription(sub);
    if (p.comp_active) await syncInvitePause(user.id);   // col buono attivo anche il nuovo abbonamento resta sospeso
    return json(planFromProfile(await getProfile(user.id)));
  },

  // Gestione abbonamento dentro MixMafia: info (carta + ricevute), cancel (disdetta a fine periodo), resume (annulla la disdetta).
  async subscription(req, b) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    await ensureStripe();
    const p = await getProfile(user.id);
    if (b.action === 'cancel' || b.action === 'resume') {
      if (!p.sub_id) return json({ error: 'Nessun abbonamento' }, 404);
      const sub = await stripe().subscriptions.update(p.sub_id, { cancel_at_period_end: b.action === 'cancel' });
      await syncSubscription(sub);
      return json({ plan: planFromProfile(await getProfile(user.id)) });
    }
    const customer = await ensureCustomer(user, p);
    const [sub, invoices]: any[] = await Promise.all([
      p.sub_id ? stripe().subscriptions.retrieve(p.sub_id, { expand: ['default_payment_method'] }) : null,
      stripe().invoices.list({ customer, limit: 12 }),
    ]);
    let pm: any = sub?.default_payment_method;
    if (!pm) {
      const c: any = await stripe().customers.retrieve(customer, { expand: ['invoice_settings.default_payment_method'] });
      pm = c?.invoice_settings?.default_payment_method || null;
    }
    const card = pm && typeof pm === 'object'
      ? (pm.card ? { brand: pm.card.brand, last4: pm.card.last4, exp: String(pm.card.exp_month).padStart(2, '0') + '/' + String(pm.card.exp_year).slice(-2) } : { brand: pm.type, last4: '', exp: '' })
      : null;
    return json({
      plan: planFromProfile(p), card, paused: !!sub?.pause_collection,
      invoices: invoices.data.filter((i: any) => (i.total || 0) > 0).map((i: any) => ({ date: i.created, amount: i.total, currency: i.currency, status: i.status, url: i.hosted_invoice_url, pdf: i.invoice_pdf })),
    });
  },

  // Stato del piano + licenza firmata che l'app verifica anche offline.
  async license(req) {
    const user = (await userFromDevice(req)) || (await userFromSession(req));
    if (!user) return json({ error: 'Dispositivo non collegato' }, 401);
    return json(await licenseFor(user));
  },

  // Profilo DJ (nome e foto mostrati nella jam B2B): foto = JPEG piccolo come data URL, già ridimensionato da chi lo manda.
  // Si cambia dal sito (sessione) e dalle Impostazioni dell'app (dispositivo collegato).
  async profile(req, b) {
    const user = (await userFromDevice(req)) || (await userFromSession(req));
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    const row: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if ('name' in b) row.dj_name = String(b.name || '').replace(/\s+/g, ' ').trim().slice(0, 40) || null;
    if ('avatar' in b) {
      const a = b.avatar ? String(b.avatar) : null;
      if (a && (a.length > 60000 || !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(a))) return json({ error: 'Foto non valida o troppo grande' }, 400);
      row.avatar = a;
    }
    await getProfile(user.id);
    const { error } = await db.from('mm_profiles').update(row).eq('id', user.id);
    if (error) throw error;
    return json(await licenseFor(user));
  },

  // Copia dei voti agli switch (cuore e pollice giù): segue l'utente sugli altri computer e serve a migliorare l'Automix. Ognuno vede solo i suoi.
  // { on: true | false } accende o spegne (spenta si cancella tutto); { get, since, from } legge a pagine; { votes: [...] } scrive.
  // Un voto per coppia e verso: da A a B. r = { s: { tipo: 1 | -1 }, how: { tipo: com'era fatto }, a, b: titolo e artista }; r nullo = voto tolto.
  async votes(req, b) {
    const user = (await userFromDevice(req)) || (await userFromSession(req));
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (tooFast('voti|' + user.id, 60)) return slowDown();
    const p = await getProfile(user.id);
    if (typeof b.on === 'boolean') {
      const { error } = await db.from('mm_profiles').update({ votes_off: !b.on, updated_at: new Date().toISOString() }).eq('id', user.id);
      if (error) throw error;
      if (!b.on) { const { error } = await db.from('mm_switch_votes').delete().eq('user_id', user.id); if (error) throw error; }
      return json({ ok: true });
    }
    if (p.votes_off) return json({ error: 'Copia dei voti spenta' }, 403);
    if (b.get) {
      const t = Date.parse(b.since), from = Math.min(VOTES_MAX, Math.max(0, Math.floor(Number(b.from)) || 0));
      // un minuto indietro: due scritture quasi insieme possono arrivare in ordine diverso
      const { data, error } = await db.from('mm_switch_votes').select('a,b,vote,voted_at,updated_at').eq('user_id', user.id).gt('updated_at', new Date(t > 0 ? t - 60e3 : 0).toISOString())
        .order('updated_at').order('a').order('b').range(from, from + VOTES_PAGE - 1);
      if (error) throw error;
      const l = data || [];
      return json({ votes: l.map((x) => ({ a: x.a, b: x.b, at: Date.parse(x.voted_at), r: x.vote })), last: l.length ? l[l.length - 1].updated_at : null, more: l.length === VOTES_PAGE });
    }
    const list = Array.isArray(b.votes) ? b.votes : [];
    const name = (x: unknown) => typeof x === 'string' && x.length > 0 && x.length <= 400;
    const good = (v: any) => v && name(v.a) && name(v.b) && Number.isFinite(v.at) && v.at > 0 && v.at < Date.now() + 864e5 && (v.r === null || (v.r && typeof v.r === 'object'
      && v.r.s && typeof v.r.s === 'object' && Object.values(v.r.s).length > 0 && Object.values(v.r.s).every((x) => x === 1 || x === -1) && JSON.stringify(v.r).length <= 20000));
    if (!list.length || list.length > 100 || !list.every(good)) return json({ error: 'Voti non validi' }, 400);
    const rows = new Map(list.filter((v) => v.r).map((v) => [v.a + '\n' + v.b, { user_id: user.id, a: v.a, b: v.b, vote: v.r, voted_at: new Date(v.at).toISOString(), updated_at: new Date().toISOString() }]));
    if (rows.size) {
      const { count, error: e } = await db.from('mm_switch_votes').select('a', { count: 'exact', head: true }).eq('user_id', user.id);
      if (e) throw e;
      if ((count || 0) + rows.size > VOTES_MAX) return json({ error: 'Troppi voti' }, 413);
      const { error } = await db.from('mm_switch_votes').upsert([...rows.values()], { onConflict: 'user_id,a,b' });
      if (error) throw error;
    }
    for (const v of list) if (!v.r) {
      const { error } = await db.from('mm_switch_votes').delete().eq('user_id', user.id).eq('a', v.a).eq('b', v.b);
      if (error) throw error;
    }
    return json({ ok: true });
  },

  // Codice invito: Pro gratis senza carta. Monouso, controllato qui sul server (l'app non può inventarselo).
  async redeem(req, b) {
    const user = (await userFromDevice(req)) || (await userFromSession(req));
    if (!user) return json({ error: 'Collega prima MixMafia al tuo account' }, 401);
    if (await redeemTries(user.id) >= MAX_TRIES) return json({ error: 'Troppi tentativi: riprova tra 15 minuti' }, 429);
    const code = normCode(b.code);
    const { data: row } = code ? await db.from('mm_invite_codes').select('*').eq('code_hash', await sha256(code)).maybeSingle() : { data: null };
    if (!row || row.revoked_at || (row.redeemed_by && row.redeemed_by !== user.id)) {
      await redeemFailed(user.id);
      return json({ error: 'Codice non valido o già usato' }, 404);
    }
    const p = await getProfile(user.id);
    if (row.redeemed_by) {
      // il proprio codice reinviato (per esempio dopo un errore di rete): vale solo se il Pro è attivo, e non azzera i tentativi
      const on = p.comp_active && (!p.comp_until || new Date(p.comp_until) > new Date());
      if (!on) return json({ error: 'Hai già usato questo codice' }, 409);
    } else {
      // prima si guarda se serve: un codice che non allunga niente resta libero
      const newUntil = row.days ? new Date(Date.now() + row.days * 864e5) : null;
      const keep = p.comp_active && (!p.comp_until || (newUntil && new Date(p.comp_until) > newUntil));
      if (keep) return json({ error: 'Hai già un buono che dura di più. Questo codice resta valido: puoi usarlo dopo o darlo a qualcun altro.' }, 409);
      const { data: took, error: e1 } = await db.from('mm_invite_codes').update({ redeemed_by: user.id, redeemed_at: new Date().toISOString() })
        .eq('id', row.id).is('redeemed_by', null).is('revoked_at', null).select('id');
      if (e1) throw e1;
      if (!took?.length) return json({ error: 'Codice già usato' }, 409);
      const { error: e2 } = await db.from('mm_profiles').update({ comp_active: true, comp_until: newUntil?.toISOString() ?? null, comp_days: row.days ?? null, comp_since: new Date().toISOString(), comp_note: row.note, updated_at: new Date().toISOString() }).eq('id', user.id);
      if (e2) {   // il Pro non è partito: il codice torna libero
        await db.from('mm_invite_codes').update({ redeemed_by: null, redeemed_at: null }).eq('id', row.id).eq('redeemed_by', user.id);
        throw e2;
      }
      await syncInvitePause(user.id);
      await redeemClear(user.id);
    }
    return json(await licenseFor(user));
  },

  // Pannello admin (solo gli account in mm_settings.admin_user_ids): codici invito e Pro regalati.
  async admin(req, b) {
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (!(await isAdmin(user.id))) return json({ error: 'Non autorizzato' }, 403);
    const now = new Date().toISOString();
    if (b.action === 'create') {
      const count = Math.min(20, Math.max(1, Math.floor(Number(b.count)) || 1));
      const forever = b.days === undefined || b.days === null || b.days === '';
      if (!forever && !(Number(b.days) >= 1)) return json({ error: 'Durata non valida' }, 400);   // mai "per sempre" per sbaglio
      const days = forever ? null : Math.min(3650, Math.floor(Number(b.days)));
      const note = String(b.note || '').slice(0, 80) || null;
      const codes: string[] = [];
      for (let i = 0; i < count; i++) {
        const raw = [...crypto.getRandomValues(new Uint8Array(12))].map((x) => ALPH[x % ALPH.length]).join('');
        const code = 'MM-' + raw.slice(0, 4) + '-' + raw.slice(4, 8) + '-' + raw.slice(8);
        const { error } = await db.from('mm_invite_codes').insert({ code_hash: await sha256(normCode(code)), hint: raw.slice(8), note, days });
        if (error) throw error;
        codes.push(code);
      }
      return json({ codes });   // il codice in chiaro si vede solo adesso: nel database resta solo l'impronta
    }
    if (b.action === 'revoke-code') {
      const { error } = await db.from('mm_invite_codes').update({ revoked_at: now }).eq('id', String(b.id)).is('redeemed_by', null);
      if (error) throw error;
    } else if (b.action === 'set-invite') {
      const uid = String(b.userId || '');
      if (!UUID.test(uid)) return json({ error: 'Utente non valido' }, 400);
      if (!['off', 'forever', 'days'].includes(b.mode) || (b.mode === 'days' && !(Number(b.days) >= 1))) return json({ error: 'Durata non valida' }, 400);
      const row = b.mode === 'off' ? { comp_active: false }
        : b.mode === 'forever' ? { comp_active: true, comp_until: null, comp_days: null, comp_since: now }
        : (() => { const d = Math.min(3650, Math.floor(Number(b.days))); return { comp_active: true, comp_until: new Date(Date.now() + d * 864e5).toISOString(), comp_days: d, comp_since: now }; })();
      const { error } = await db.from('mm_profiles').upsert({ id: uid, ...row, updated_at: now });
      if (error) throw error;
      await syncInvitePause(uid);
    } else if (b.action !== 'list') return json({ error: 'Azione non valida' }, 400);
    // elenco aggiornato
    const [{ data: users }, { data: profs }, { data: devs }, { data: codes }] = await Promise.all([
      db.auth.admin.listUsers({ perPage: 1000 }),
      db.from('mm_profiles').select('*'),
      db.from('mm_devices').select('user_id,kind,name,last_seen_at').is('revoked_at', null),
      db.from('mm_invite_codes').select('id,hint,note,days,created_at,redeemed_by,redeemed_at,revoked_at').order('created_at', { ascending: false }).limit(200),
    ]);
    const byId = new Map((profs || []).map((p: any) => [p.id, p]));
    const email = new Map((users?.users || []).map((u: any) => [u.id, u.email]));
    return json({
      users: (users?.users || []).map((u: any) => {
        const p = byId.get(u.id) || {};
        const d = (devs || []).filter((x: any) => x.user_id === u.id);
        return { id: u.id, email: u.email, created: u.created_at, confirmed: !!u.email_confirmed_at, ...planFromProfile(p), note: p.comp_note || null,
          devices: d.length, lastSeen: d.map((x: any) => x.last_seen_at).filter(Boolean).sort().pop() || null };
      }),
      codes: (codes || []).map((c: any) => ({ ...c, redeemedEmail: c.redeemed_by ? email.get(c.redeemed_by) || null : null })),
    });
  },

  // Collegamento app ↔ account con codice da confermare sul sito.
  async device(req, b) {
    if (b.action === 'start') {
      // non serve l'accesso: senza un limite chiunque potrebbe riempire la tabella
      if (tooFast('start|' + ip(req), 20, 10 * 60e3)) return slowDown();
      const device_code = randomToken(32);
      for (let i = 0; i < 5; i++) {
        const code = userCode();
        const { error } = await db.from('mm_device_codes').insert({ user_code: code, device_code_hash: await sha256(device_code), name: String(b.name || 'MixMafia').slice(0, 80), expires_at: new Date(Date.now() + CODE_TTL_MIN * 60e3).toISOString() });
        if (!error) return json({ user_code: code, device_code, verify_url: (await site()) + '/collega?code=' + code, interval: 3, expires_in: CODE_TTL_MIN * 60 });
      }
      return json({ error: 'Riprova' }, 500);
    }
    if (b.action === 'poll') {
      if (!b.device_code) return json({ error: 'device_code mancante' }, 400);
      const { data: row } = await db.from('mm_device_codes').select('*').eq('device_code_hash', await sha256(String(b.device_code))).maybeSingle();
      if (!row || new Date(row.expires_at) < new Date()) return json({ error: 'Codice scaduto' }, 410);
      if (!row.user_id) return json({ pending: true });
      // chi cancella la riga prende il token: due richieste insieme non ne ricevono due
      const { data: took, error } = await db.from('mm_device_codes').delete().eq('user_code', row.user_code).not('user_id', 'is', null).select('user_id,name');
      if (error) throw error;
      if (!took?.length) return json({ error: 'Codice scaduto' }, 410);
      return json({ device_token: await issueDeviceToken(took[0].user_id, took[0].name, 'desktop') });
    }
    // uscita dall'account: il token di questo dispositivo smette di valere anche sul server
    if (b.action === 'logout') {
      const dev = await userFromDevice(req);
      if (dev) {
        const { error } = await db.from('mm_devices').update({ revoked_at: new Date().toISOString() }).eq('id', dev.deviceId);
        if (error) throw error;
      }
      return json({ ok: true });
    }
    const user = await userFromSession(req);
    if (!user) return json({ error: 'Accesso richiesto' }, 401);
    if (b.action === 'approve') {
      if (tooFast('approve|' + user.id, 20, 10 * 60e3)) return slowDown();   // niente codici a tentativi
      const code = String(b.user_code || '').toUpperCase().trim();
      const { data: row } = await db.from('mm_device_codes').select('user_code,expires_at,user_id').eq('user_code', code).maybeSingle();
      if (!row || new Date(row.expires_at) < new Date()) return json({ error: 'Codice non valido o scaduto' }, 404);
      if (row.user_id && row.user_id !== user.id) return json({ error: 'Codice già usato' }, 409);
      // il controllo si ripete nella scrittura: nessuno può prendersi il codice tra la lettura e qui
      const { data: took, error } = await db.from('mm_device_codes').update({ user_id: user.id }).eq('user_code', code).or('user_id.is.null,user_id.eq.' + user.id).select('user_code');
      if (error) throw error;
      if (!took?.length) return json({ error: 'Codice già usato' }, 409);
      return json({ ok: true });
    }
    if (b.action === 'web') return json({ device_token: await issueDeviceToken(user.id, 'Web player', 'web') });
    return json({ error: 'Azione non valida' }, 400);
  },
};

// legge il corpo fermandosi al limite: una richiesta enorme non arriva mai tutta in memoria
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
const GET_OK = new Set(['config', 'license']);   // le sole letture senza effetti
Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const name = new URL(req.url).pathname.split('/').filter(Boolean).pop() || '';
  const fn = Object.hasOwn(routes, name) ? routes[name] : null;
  if (!fn) return json({ error: 'Non trovato' }, 404);
  if (req.method !== 'POST' && !(req.method === 'GET' && GET_OK.has(name))) return json({ error: 'Metodo non valido' }, 405);
  try {
    const raw = req.method === 'POST' ? await readBody(req, MAX_BODY) : '';
    if (raw === null) return json({ error: 'Richiesta troppo grande' }, 413);
    let b: any = {};
    try { b = JSON.parse(raw); } catch { /* corpo vuoto o non valido */ }
    return await fn(req, b && typeof b === 'object' ? b : {}, raw);
  } catch (e) {
    console.error(e);
    return json({ error: 'Errore del server' }, 500);
  }
});
