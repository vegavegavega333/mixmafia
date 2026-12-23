import { API, sb, config, $, session, api, msg, askReset } from '/mm.js';

const params = new URLSearchParams(location.search);
let signup = params.has('signup');
// es. /collega?code=... Solo pagine di questo sito: "//altro.sito" e "/\\altro.sito" porterebbero fuori appena fatto l'accesso (indirizzo intero: "/.//altro.sito" ridotto al percorso uscirebbe)
const next = (() => { try { const u = new URL(params.get('next') || '', location.origin); return params.get('next') && u.origin === location.origin ? u.href : null; } catch { return null; } })();

function authMode() {
  $('#authTitle').textContent = signup ? 'Entra in MixMafia' : 'Bentornato';
  $('#authSub').textContent = signup ? 'Crea l\'account in un minuto e prova Pro gratis per 30 giorni.' : 'Accedi per riprendere da dove avevi lasciato.';
  $('#authBtn').textContent = signup ? 'Crea account e inizia la prova' : 'Accedi';
  $('#googleTxt').textContent = signup ? 'Iscriviti con Google' : 'Continua con Google';
  $('#pw').autocomplete = signup ? 'new-password' : 'current-password';
  $('#forgot').classList.toggle('hidden', signup);
  $('#authPerks').classList.toggle('hidden', !signup);
  $('#switch').textContent = signup ? 'Hai già un account? Accedi' : 'Non hai un account? Iscriviti gratis';
  document.querySelectorAll('.auth-tabs [data-mode]').forEach((b) => b.setAttribute('aria-selected', String((b.dataset.mode === 'signup') === signup)));
  $('.auth-tabs').dataset.on = signup ? 'signup' : 'login';
  msg($('#authMsg'), '');
}
$('#switch').onclick = (e) => { e.preventDefault(); signup = !signup; authMode(); };
document.querySelectorAll('.auth-tabs [data-mode]').forEach((b) => { b.onclick = () => { signup = b.dataset.mode === 'signup'; authMode(); }; });
const redirectTo = location.origin + '/account' + (next ? '?next=' + encodeURIComponent(next) : '');

$('#authForm').onsubmit = async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim(), password = $('#pw').value;
  $('#authBtn').disabled = true; msg($('#authMsg'), '');
  try {
    if (signup) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { emailRedirectTo: redirectTo } });
      if (error) throw error;
      if (!data.session) return msg($('#authMsg'), 'Ti abbiamo mandato un link a ' + email + '. Aprilo per confermare l\'email e attivare la prova.');
    } else {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw error;
    }
    await show();
  } catch (err) {
    msg($('#authMsg'), /invalid login/i.test(err.message) ? 'Email o password non corretti.' : err.message, true);
  } finally { $('#authBtn').disabled = false; }
};
$('#google').onclick = async () => {
  const b = $('#google'); b.disabled = true;
  const { error } = await sb.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } }).catch((e) => ({ error: e }));
  if (error) b.disabled = false;
  if (error) msg($('#authMsg'), /provider is not enabled|Unsupported provider/i.test(error.message) ? 'L\'accesso con Google sarà attivo a breve. Per ora usa l\'email.' : error.message, true);
};
$('#forgot').onclick = async (e) => {
  e.preventDefault();
  const email = $('#email').value.trim();
  if (!email) return msg($('#authMsg'), 'Scrivi prima la tua email.', true);
  const { error } = await askReset(email, location.origin + '/account');
  if (error) return msg($('#authMsg'), error.status === 429 ? 'Hai già chiesto un link da poco. Aspetta qualche minuto e riprova.' : 'Non riesco a mandare l\'email adesso. Riprova tra poco.', true);
  msg($('#authMsg'), 'Se l\'email è registrata riceverai un link per scegliere una nuova password.');
};

// --- nuova password: il link dell'email torna qui con i dati nell'indirizzo, che togliamo subito ---
const RESET = 'mm_reset';   // resta nella scheda: ricaricando la pagina il campo c'è ancora
let linkMsg = '';
async function readLink() {
  const h = new URLSearchParams(location.hash.slice(1));
  if (!h.has('access_token') && !h.has('error_code')) return;
  history.replaceState(null, '', location.pathname + location.search);
  const dead = 'Questo link è scaduto o è già stato usato. Se stavi cambiando password, scrivi la tua email e premi "Password dimenticata?" per riceverne un altro.';
  if (h.has('error_code')) { linkMsg = h.get('error_code') === 'otp_expired' ? dead : 'Il link non ha funzionato. Riprova ad accedere.'; return; }
  if (h.get('type') !== 'recovery') return;
  sessionStorage.setItem(RESET, '1');
  const { error } = await sb.auth.setSession({ access_token: h.get('access_token'), refresh_token: h.get('refresh_token') || '' });
  if (error) { sessionStorage.removeItem(RESET); linkMsg = dead; }
}
function showReset(email) {
  if (!$('#reset').classList.contains('hidden')) return;
  $('#auth').classList.add('hidden'); $('#me').classList.add('hidden'); $('#reset').classList.remove('hidden');
  document.title = 'Nuova password · MixMafia';
  $('#resetSub').textContent = 'Per l\'account ' + email + '.'; $('#resetMail').value = email;
  $('#newPw').focus();
}
function endReset(text) {
  sessionStorage.removeItem(RESET); $('#newPw').value = ''; $('#reset').classList.add('hidden');
  linkMsg = text || ''; return show();
}
$('#pwShow').onclick = (e) => {
  const on = $('#newPw').type === 'password'; $('#newPw').type = on ? 'text' : 'password';
  e.currentTarget.textContent = on ? 'Nascondi' : 'Mostra'; e.currentTarget.setAttribute('aria-pressed', String(on));
};
$('#resetSkip').onclick = (e) => { e.preventDefault(); endReset(); };
$('#resetForm').onsubmit = async (e) => {
  e.preventDefault();
  const b = $('#resetBtn'); b.disabled = true; msg($('#resetMsg'), '');
  try {
    const { error } = await sb.auth.updateUser({ password: $('#newPw').value });
    if (!error) return await endReset('Password cambiata.');
    msg($('#resetMsg'), error.code === 'same_password' ? 'È la password che usi già. Scegline una diversa.'
      : error.code === 'weak_password' ? 'Password troppo facile da indovinare. Provane una più lunga, con lettere e numeri.'
      : error.name === 'AuthSessionMissingError' || error.status === 401 || error.status === 403 ? 'Il link è scaduto. Torna all\'accesso e chiedine un altro.'
      : 'Non riesco a salvarla adesso. Riprova tra poco.', true);
  } finally { b.disabled = false; }
};
$('#logout').onclick = async () => {
  // anche il player di questo browser smette di valere sul server; senza rete si esce lo stesso
  const dev = localStorage.getItem('mm_device');
  if (dev) await fetch(API + '/device', { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + dev }, body: '{"action":"logout"}', signal: AbortSignal.timeout(3000) }).catch(() => {});
  await sb.auth.signOut(); for (const k of ['mm_device', 'mm_license', 'mm_acc_name', 'mm_acc_avatar']) localStorage.removeItem(k); location.href = '/'; };

const fmt = (t) => new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' });
// "senza scadenza" oppure "per 3 mesi, fino al 21 marzo 2027"
function inviteLen(p) {
  if (!p.inviteUntil) return 'senza scadenza';
  const d = p.inviteDays, dur = !d ? '' : d % 365 === 0 ? (d / 365 === 1 ? '1 anno' : d / 365 + ' anni') : d % 30 === 0 && d >= 60 ? d / 30 + ' mesi' : d === 30 ? '1 mese' : d + ' giorni';
  return (dur ? 'per ' + dur + ', ' : '') + 'fino al ' + fmt(p.inviteUntil);
}
const daysLeft = (t) => Math.max(0, Math.ceil((t * 1000 - Date.now()) / 864e5));

// Stato del piano in parole: titolo, testo, nota e azione principale (subscribe = finestra della carta).
function planCopy(p) {
  if (p.status === 'invite') {
    return { name: 'Pro con buono', text: `MixMafia Pro ${inviteLen(p)}.`,
      note: p.hasSubscription ? 'Finché il buono è attivo il tuo abbonamento è sospeso: nessun addebito.' + (p.inviteUntil ? ` Riprende dopo il ${fmt(p.inviteUntil)}, solo se hai una carta salvata.` : '') : '' };
  }
  if (p.trial) {
    const n = daysLeft(p.until), left = n === 1 ? 'ancora 1 giorno' : `ancora ${n} giorni`;
    const end = p.cancelAtPeriodEnd ? 'Disdetto: a fine prova torni a Free, senza addebiti.' : p.hasPaymentMethod ? `Dal ${fmt(p.until)} paghi 12 € al mese. Disdici quando vuoi.` : 'Senza carta, a fine prova MixMafia torna Free: niente automix e abbinamenti.';
    return { name: 'Pro in prova', text: `${left[0].toUpperCase() + left.slice(1)}, fino al ${fmt(p.until)}.`, note: end, act: p.hasPaymentMethod || p.cancelAtPeriodEnd ? '' : 'Aggiungi una carta' };
  }
  if (p.plan === 'pro') {
    if (p.status === 'past_due') return { name: 'Pro', text: 'L\'ultimo pagamento non è andato a buon fine.', note: 'Cambia la carta per non perdere Pro.' };
    return { name: 'Pro', text: p.cancelAtPeriodEnd ? `Disdetto: resta attivo fino al ${fmt(p.until)}, poi torni a Free.` : `12 € al mese. Prossimo rinnovo il ${fmt(p.until)}.`, note: '' };
  }
  return { name: 'Free', text: 'Due deck, libreria, analisi BPM e tonalità.', note: 'Pro aggiunge automix, abbinamenti e registrazione del mix.', act: p.status === 'paused' ? 'Rinnova Pro, 12 € al mese' : 'Passa a Pro, 12 € al mese' };
}
function renderPlan(p) {
  lastPlan = p;
  const c = planCopy(p), btn = $('#billBtn');
  $('#planName').textContent = c.name; $('#planText').textContent = c.text; $('#billNote').textContent = c.note;
  btn.classList.toggle('hidden', !c.act); btn.textContent = c.act || '';
  $('#menuPlan').textContent = c.name;
  $('#homePlan').textContent = 'Piano ' + c.name; $('#homePlanTxt').textContent = c.text;
  $('#homePlanBtn').textContent = c.act ? (p.trial ? 'Aggiungi una carta' : 'Passa a Pro') : 'Fatturazione';
}
$('#billBtn').onclick = () => payModal('subscribe', loadBilling).catch((e) => msg($('#meMsg'), e.message, true));

// --- finestre MixMafia (pagamento e gestione abbonamento) ---
// Si aprono subito in alto, col logo visibile; il contenuto lungo scorre (mouse, tastiera, touch).
let stripeJs;
function loadStripe() {
  return (stripeJs ||= new Promise((ok, ko) => {
    const s = document.createElement('script'); s.src = 'https://js.stripe.com/v3/';
    s.onload = ok; s.onerror = () => { stripeJs = null; ko(new Error('Non riesco a caricare i pagamenti, riprova.')); };
    document.head.append(s);
  }));
}
let lastPlan = null;
const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
// indirizzi che arrivano dal server: solo https, mai javascript: o altro
const safeHttps = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
function sheet(title, body) {
  const from = document.activeElement;
  const ov = document.createElement('div'); ov.className = 'pay-ov';
  ov.innerHTML = `<div class="pay card" role="dialog" aria-modal="true" aria-label="${esc(title)}" tabindex="-1">
    <div class="pay-head"><img src="/logo.svg" alt=""><span class="sp"></span><span class="name">MixMafia</span><button class="pay-x" data-x aria-label="Chiudi">×</button></div>
    ${body}<div class="msg" data-m></div></div>`;
  document.body.append(ov); document.body.classList.add('noscroll');
  const box = ov.querySelector('.pay');
  ov.scrollTop = 0; box.focus({ preventScroll: true });
  requestAnimationFrame(() => ov.classList.add('in'));
  // la pagina sotto non si raggiunge; le finestre della banca (3D Secure) Stripe le aggiunge dopo e restano libere
  const under = [...document.querySelectorAll('body > .wrap, body > .mm-cookie')]; under.forEach((x) => { x.inert = true; });
  let closed = false;
  const close = () => {
    if (closed) return; closed = true;
    ov.remove(); document.body.classList.remove('noscroll'); under.forEach((x) => { x.inert = false; });
    if (from?.isConnected) from.focus({ preventScroll: true });
  };
  ov.addEventListener('click', (e) => { if (e.target === ov || e.target.closest('[data-x]')) close(); });
  ov.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') return close();
    if (e.key !== 'Tab') return;   // Tab gira dentro la finestra
    const l = [...box.querySelectorAll('button:not(:disabled),a[href],input,iframe')].filter((x) => x.offsetParent), a = document.activeElement;
    if (e.shiftKey ? a === l[0] || a === box : a === l.at(-1)) { e.preventDefault(); l.at(e.shiftKey ? -1 : 0).focus(); }
  });
  return { ov, close, get closed() { return closed; }, m: ov.querySelector('[data-m]'), $: (q) => ov.querySelector(q) };
}
const appearance = { theme: 'night', variables: { colorPrimary: '#a78bfa', colorBackground: '#0e1118', colorText: '#eef0f6', colorDanger: '#ff6b81', borderRadius: '12px', fontFamily: '-apple-system, Segoe UI, Inter, Roboto, sans-serif' } };

// mode 'subscribe' = attiva/rinnova Pro, 'card' = cambia solo la carta
async function payModal(mode = 'subscribe', onDone) {
  const p = lastPlan || {};
  const when = p.trial && p.until ? new Date(p.until * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long' }) : null;
  const card = mode === 'card';
  // la finestra compare subito; Stripe si carica mentre la guardi
  const setup = api('setup-intent'); loadStripe().catch(() => {});
  const w = sheet(card ? 'Cambia carta' : 'MixMafia Pro', card
    ? `<h2>Cambia carta</h2><p class="small">La nuova carta verrà usata dai prossimi rinnovi.</p>`
    : `<h2>MixMafia Pro</h2><div class="price">12 € <small>al mese</small></div>
       <p class="small">${when ? 'Nessun addebito oggi: il primo pagamento è il ' + when + ', alla fine della prova.' : 'Addebito di 12 € oggi, poi ogni mese. Disdici quando vuoi.'}</p>`);
  w.$('.msg').insertAdjacentHTML('beforebegin', `<div class="pe-wrap"><div class="pe-load"><span></span><span></span><span></span></div><div id="pe"></div></div>
    <div class="row"><button class="btn ghost" data-x>Annulla</button><button class="btn grad" data-ok disabled>${card ? 'Salva carta' : when ? 'Conferma' : 'Abbonati · 12 €'}</button></div>
    ${card ? '' : `<p class="small pay-foot">Confermando accetti i <a href="/termini" target="_blank" rel="noopener">Termini</a> e chiedi di attivare il Pro ${when ? 'appena finisce la prova' : 'subito'}. Hai 14 giorni dal primo pagamento per ripensarci: ti rimborsiamo la parte non usata. <a href="/recesso" target="_blank" rel="noopener">Come fare</a></p>`}
    <p class="small pay-foot">Pagamenti sicuri con Stripe. MixMafia non vede il numero della carta.</p>`);
  let stripe, elements;
  try {
    const { clientSecret, publishableKey } = await setup;
    if (!publishableKey) throw new Error('I pagamenti non sono ancora attivi.');
    await loadStripe();
    if (w.closed) return;   // chiusa mentre si caricava
    stripe = window.Stripe(publishableKey);
    elements = stripe.elements({ clientSecret, appearance, locale: 'it' });
    const pe = elements.create('payment', { layout: 'tabs' });
    pe.on('ready', () => { w.$('.pe-load').remove(); w.$('#pe').classList.add('in'); w.$('[data-ok]').disabled = false; });
    pe.mount(w.$('#pe'));
  } catch (e) { w.$('.pe-load')?.remove(); msg(w.m, e.message, true); return; }
  const ok = w.$('[data-ok]');
  ok.onclick = async () => {
    ok.disabled = true; ok.classList.add('busy'); msg(w.m, '');
    const { error, setupIntent } = await stripe.confirmSetup({ elements, redirect: 'if_required', confirmParams: { return_url: location.origin + '/account?mode=' + mode } });
    if (error) { msg(w.m, error.message || 'Carta non valida', true); ok.disabled = false; ok.classList.remove('busy'); return; }
    try {
      const plan = await api('activate', { setupIntent: setupIntent.id, mode });
      renderPlan(plan); w.close();
      msg($('#meMsg'), card ? 'Carta aggiornata.' : plan.trial ? 'Carta salvata: Pro continua anche dopo la prova.' : 'Pro è attivo.');
      onDone?.();
    } catch (e) { msg(w.m, e.message, true); ok.disabled = false; ok.classList.remove('busy'); }
  };
}

// --- fatturazione: carta, ricevute, disdetta ---
const day = (t) => new Date(t * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
const money = (c, cur) => (c / 100).toLocaleString('it-IT', { style: 'currency', currency: (cur || 'eur').toUpperCase() });
let billing = null, billSeq = 0;
async function loadBilling() {
  const body = $('#billBody'), seq = ++billSeq;
  if (!billing) body.innerHTML = '<div class="block" aria-label="Carico"><h2>Metodo di pagamento</h2><p><span class="sk w"></span></p></div><div class="block"><h2>Ricevute</h2><p><span class="sk w"></span></p></div>';
  try {
    const d = await api('subscription', { action: 'info' });
    if (seq !== billSeq) return;
    billing = d; renderPlan(d.plan); renderBilling();
  } catch (e) {
    if (seq !== billSeq || billing) return;
    body.innerHTML = '<div class="block"><h2>Metodo di pagamento e ricevute</h2><p>Non riesco a caricarli adesso.</p><div class="acts"><button class="btn ghost sm" type="button">Riprova</button></div></div>';
    body.querySelector('button').onclick = loadBilling;
  }
}
function renderBilling() {
  const { plan: p, card: c, invoices } = billing;
  const brand = c ? (c.brand || '').replace(/^./, (x) => x.toUpperCase()) : '';
  const state = { paid: 'Pagata', open: 'Da pagare', void: 'Annullata', uncollectible: 'Non pagata' };
  $('#billBody').innerHTML = `
    <div class="block"><h2>Metodo di pagamento</h2>
      <div class="split"><p>${c ? esc(brand) + (c.last4 ? ' che finisce con ' + esc(c.last4) : '') + (c.exp ? `<span class="hint">Scade ${esc(c.exp)}</span>` : '') : 'Nessuna carta salvata.'}</p>
        ${c ? '<button class="btn ghost sm" type="button" data-card>Cambia carta</button>' : ''}</div></div>
    <div class="block"><h2>Ricevute</h2>
      ${invoices.length ? `<ul class="inv">${invoices.map((i) => `<li><span>${esc(day(i.date))}</span><span>${esc(money(i.amount, i.currency))}</span><span class="${i.status === 'paid' ? 'dim' : 'warn'}">${esc(state[i.status] || 'In attesa')}</span>${safeHttps(i.pdf) ? `<a href="${esc(safeHttps(i.pdf))}" target="_blank" rel="noopener" aria-label="Scarica la ricevuta del ${esc(day(i.date))}">PDF</a>` : '<span></span>'}</li>`).join('')}</ul>`
        : '<p>La prima arriva con il primo pagamento.</p>'}</div>`;
  const canCancel = p.plan === 'pro' && p.hasSubscription && p.status !== 'invite';
  $('#billEnd').innerHTML = `<div class="block end">
    <a href="#" data-portal>Dati di fatturazione e partita IVA</a>
    ${p.cancelAtPeriodEnd ? '<button class="btn sm" type="button" data-resume>Riattiva l\'abbonamento</button>' : canCancel ? '<button class="btn ghost sm danger" type="button" data-cancel>Disdici abbonamento</button>' : ''}
    <div class="sure" data-sure hidden><p>Pro resta attivo fino al ${esc(fmt(p.until))}, poi torni a Free. Puoi riattivarlo quando vuoi.</p><div class="acts"><button class="btn sm danger-fill" type="button" data-yes>Sì, disdici</button><button class="btn ghost sm" type="button" data-no>Tieni Pro</button></div></div>
    <span class="note err" data-err role="status"></span></div>`;
  const end = $('#billEnd'), q = (x) => end.querySelector(x), err = (t) => { q('[data-err]').textContent = t; };
  const act = async (action, b) => {
    b.disabled = true; err('');
    try { billing.plan = (await api('subscription', { action })).plan; renderPlan(billing.plan); renderBilling(); $('#hBill').focus({ preventScroll: true }); scrollTo({ top: 0, behavior: calm() ? 'auto' : 'smooth' }); }
    catch (e) { err(e.message); b.disabled = false; }
  };
  const card = $('#billBody [data-card]'); if (card) card.onclick = () => payModal('card', loadBilling);
  const cancel = q('[data-cancel]'), sure = q('[data-sure]');
  if (cancel) {   // conferma sul posto, senza finestre del browser
    cancel.onclick = () => { cancel.hidden = true; sure.hidden = false; q('[data-no]').focus(); };
    q('[data-no]').onclick = () => { sure.hidden = true; cancel.hidden = false; cancel.focus(); };
    q('[data-yes]').onclick = (e) => act('cancel', e.currentTarget);
  }
  const resume = q('[data-resume]'); if (resume) resume.onclick = () => act('resume', resume);
  q('[data-portal]').onclick = async (e) => {
    e.preventDefault(); err('');
    try {
      const url = safeHttps((await api('billing', { action: 'portal' })).url); if (!url) throw new Error('Pagina non disponibile, riprova.');
      location.href = url;
    } catch (er) { err(er.message); }
  };
}

// --- profilo DJ: bozza finché non premi Salva; vale sul sito, nell'app e nella jam ---
const Av = MMAvatars;
let saved = { name: localStorage.getItem('mm_acc_name') || '', avatar: localStorage.getItem('mm_acc_avatar') || '' }, draft = { ...saved }, mail = '', nick = '';
function paintMe() {   // foto e nome in alto a destra, nel menu e nel saluto
  document.querySelectorAll('[data-av]').forEach((i) => { if (saved.avatar && i.getAttribute('src') !== saved.avatar) { i.src = saved.avatar; pop(i); } });
  document.querySelectorAll('[data-dj]').forEach((x) => { x.textContent = saved.name || nick; });
  document.querySelectorAll('[data-mail]').forEach((x) => { x.textContent = mail; });
  $('[data-hello]').textContent = saved.name ? ', ' + saved.name : '';
}
function paintDraft() {
  const big = $('#djAv'), dirty = draft.name.trim() !== saved.name || draft.avatar !== saved.avatar;
  if (draft.avatar && big.getAttribute('src') !== draft.avatar) { big.src = draft.avatar; pop(big); }
  if ($('#djName').value !== draft.name) $('#djName').value = draft.name;
  document.querySelectorAll('#djGrid [data-i]').forEach((b) => b.setAttribute('aria-pressed', String(Av.list[+b.dataset.i].src === draft.avatar)));
  $('#djSave').disabled = $('#djUndo').disabled = !dirty;
  if (dirty) note($('#djMsg'), '');
}
const note = (el, t, err) => { el.textContent = t; el.classList.toggle('err', !!err); };
function setSaved(p) {
  const clean = draft.name.trim() === saved.name && draft.avatar === saved.avatar;
  saved = { name: p.name || '', avatar: p.avatar || '' };
  // stesse chiavi che legge il player: aprendolo il profilo è già giusto
  try { for (const [k, v] of [['mm_acc_name', saved.name], ['mm_acc_avatar', saved.avatar]]) v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* spazio pieno */ }
  if (clean) draft = { ...saved };
  paintMe(); paintDraft();
}
// gli avatar pronti: si creano solo aprendo la vista Account
function buildGrid() {
  if ($('#djGrid').firstChild) return;
  $('#djGrid').innerHTML = Av.list.map((a, i) => `<button type="button" data-i="${i}" title="${esc(a.name)}" aria-label="${esc(a.name)}" aria-pressed="false"><img alt="" src="${a.src}"></button>`).join('')
    + '<button type="button" class="up" data-file title="Carica una foto" aria-label="Carica una foto"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 16V5M7.5 9.5L12 5l4.5 4.5M5 19h14"/></svg></button>';
  paintDraft();
}
$('#djForm').addEventListener('click', (e) => {
  const a = e.target.closest('[data-i]'); if (a) { draft.avatar = Av.list[+a.dataset.i].src; return paintDraft(); }
  if (e.target.closest('[data-file]')) $('#djFile').click();
});
$('#djName').oninput = (e) => { draft.name = e.target.value; paintDraft(); };
$('#djUndo').onclick = () => { draft = { ...saved }; paintDraft(); };
// la foto si ritaglia quadrata e si riduce a 160 px qui nel browser
function shrink(file) {
  return new Promise((ok, ko) => {
    const img = new Image(); const url = URL.createObjectURL(file);
    img.onload = () => {
      const S = 160, c = document.createElement('canvas'), g = c.getContext('2d'); c.width = c.height = S;
      const side = Math.min(img.width, img.height);
      g.fillStyle = '#14151b'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
      g.drawImage(img, (img.width - side) / 2, (img.height - side) / 2, side, side, 0, 0, S, S);
      URL.revokeObjectURL(url); ok(c.toDataURL('image/jpeg', 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); ko(new Error('Questa immagine non si apre: prova con un JPG o un PNG.')); };
    img.src = url;
  });
}
$('#djFile').onchange = async (e) => {
  const f = e.target.files[0]; e.target.value = ''; if (!f) return;
  try { draft.avatar = await shrink(f); paintDraft(); } catch (er) { note($('#djMsg'), er.message, true); }
};
$('#djForm').onsubmit = async (e) => {
  e.preventDefault();
  if ($('#djSave').disabled) return;
  $('#djSave').disabled = $('#djUndo').disabled = true; note($('#djMsg'), 'Salvo…');
  const sent = { name: draft.name.trim(), avatar: draft.avatar };
  try {
    const p = await api('profile', { name: sent.name, ...(sent.avatar ? { avatar: sent.avatar } : {}) });
    if (draft.name.trim() === sent.name && draft.avatar === sent.avatar) draft = { name: p.name || '', avatar: p.avatar || '' };
    saved = { name: p.name || '', avatar: p.avatar || '' }; setSaved(p); note($('#djMsg'), 'Salvato');
  } catch (err) { paintDraft(); note($('#djMsg'), err.message, true); }
};
$('#codeForm').onsubmit = async (e) => {
  e.preventDefault();
  const code = $('#codeIn').value.trim(); if (!code) return $('#codeIn').focus();
  const b = $('#codeForm button'); b.disabled = true; note($('#codeMsg'), 'Controllo…');
  try {
    const p = await api('redeem', { code });
    renderPlan(p); $('#codeIn').value = ''; note($('#codeMsg'), 'Buono attivato: Pro ' + inviteLen(p) + '.'); loadBilling();
  } catch (err) { note($('#codeMsg'), err.message, true); }
  b.disabled = false;
};

// --- menu della foto profilo ---
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const EASE = 'cubic-bezier(.16,1,.3,1)';
function pop(el) { if (!calm() && el.offsetParent) el.animate([{ opacity: .2, transform: 'scale(.92)' }, { opacity: 1, transform: 'none' }], { duration: 320, easing: EASE }); }
const menu = {
  btn: $('#meBtn'), pop: $('#mePop'), anim: null,
  get open() { return this.btn.getAttribute('aria-expanded') === 'true'; },
  items() { return [...this.pop.querySelectorAll('[role=menuitem]')].filter((x) => !x.classList.contains('hidden')); },
  set(on, focus) {
    if (on === this.open) return;
    this.btn.setAttribute('aria-expanded', String(on)); this.anim?.cancel(); this.pop.hidden = false;
    const shut = { opacity: 0, transform: 'translateY(-6px) scale(.97)' }, full = { opacity: 1, transform: 'none' };
    this.anim = this.pop.animate(on ? [shut, full] : [full, shut], { duration: calm() ? 0 : on ? 240 : 140, easing: on ? EASE : 'ease-in' });
    if (!on) this.anim.onfinish = () => { this.pop.hidden = true; };
    if (on && focus) this.items()[0].focus();
    if (!on && focus) this.btn.focus();
  },
};
menu.btn.onclick = (e) => menu.set(!menu.open, e.detail === 0);   // da tastiera entra subito nel menu
document.addEventListener('pointerdown', (e) => { if (menu.open && !$('#meMenu').contains(e.target)) menu.set(false); });
$('#meMenu').addEventListener('focusout', (e) => { if (menu.open && e.relatedTarget && !$('#meMenu').contains(e.relatedTarget)) menu.set(false); });
$('#meMenu').addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && menu.open) { e.preventDefault(); return menu.set(false, true); }
  if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
  e.preventDefault(); if (!menu.open) return menu.set(true, true);
  const l = menu.items(), i = l.indexOf(document.activeElement);
  l[e.key === 'Home' ? 0 : e.key === 'End' ? l.length - 1 : (i + (e.key === 'ArrowDown' ? 1 : l.length - 1) + (i < 0 && e.key === 'ArrowUp' ? 1 : 0)) % l.length].focus();
});
menu.pop.addEventListener('click', (e) => { if (e.target.closest('[role=menuitem]')) menu.set(false); });

// --- viste: home, #account, #fatturazione. Avanti entra da destra, indietro torna da sinistra ---
const TITLES = { home: 'MixMafia', account: 'Account · MixMafia', fatturazione: 'Fatturazione · MixMafia' };
let view = null, viewSeq = 0;
const wanted = () => { const h = location.hash.slice(1); return h !== 'home' && TITLES[h] ? h : 'home'; };
async function route() {
  const to = wanted(); if (to === view) return;
  const from = view, seq = ++viewSeq, dir = to === 'home' ? -1 : 1;
  const el = (v) => document.querySelector(`[data-view="${v}"]`);
  if (to === 'account') buildGrid();
  view = to; document.title = TITLES[to]; msg($('#meMsg'), '');
  menu.items().forEach((a) => (a.getAttribute('href') === '#' + to ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')));
  if (to !== 'account' && !$('#djSave').disabled) { draft = { ...saved }; paintDraft(); }
  if (from && !calm()) await el(from).animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `translateX(${-16 * dir}px)` }], { duration: 120, easing: 'ease-in', fill: 'forwards' }).finished.catch(() => {});
  if (seq !== viewSeq) return;
  document.querySelectorAll('[data-view]').forEach((x) => { x.getAnimations().forEach((a) => a.cancel()); x.hidden = x !== el(to); });
  if (from) scrollTo(0, 0);
  if (!calm()) [...el(to).children].forEach((c, i) => c.animate([{ opacity: 0, transform: from ? `translateX(${28 * dir}px)` : 'translateY(10px)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(i, 5) * 28, easing: EASE, fill: 'backwards' }));
  if (from) el(to).querySelector('h1').focus({ preventScroll: true });
  if (to === 'fatturazione') loadBilling();
}
addEventListener('hashchange', () => { if (!$('#me').classList.contains('hidden')) route(); });
document.querySelectorAll('.back').forEach((a) => { a.onclick = (e) => { e.preventDefault(); if (cameFromHome) history.back(); else { history.replaceState(null, '', location.pathname); route(); } }; });
let cameFromHome = false;
document.addEventListener('click', (e) => { const a = e.target.closest('a[href="#account"],a[href="#fatturazione"]'); if (a) cameFromHome = view === 'home'; });

$('#openWeb').onclick = async () => {
  $('#openWeb').disabled = true;
  try {
    const { device_token } = await api('device', { action: 'web' });
    localStorage.setItem('mm_device', device_token);
    location.href = '/player';
  } catch (e) { msg($('#meMsg'), e.message, true); $('#openWeb').disabled = false; }
};
// tornando indietro il browser può riaprire la pagina com'era: i pulsanti devono essere di nuovo vivi
addEventListener('pageshow', (e) => { if (e.persisted) $('#openWeb').disabled = $('#google').disabled = false; });

let shown = null;
async function show() {
  const s = await session();
  if (!s) { $('#auth').classList.remove('hidden'); $('#me').classList.add('hidden'); authMode(); if (linkMsg) { msg($('#authMsg'), linkMsg, true); linkMsg = ''; } return; }
  if (sessionStorage.getItem(RESET)) return showReset(s.user.email);
  if (next) { location.href = next; return; }
  if (shown === s.user.id) return;   // l'accesso può avvisare più volte
  shown = s.user.id;
  $('#auth').classList.add('hidden'); $('#me').classList.remove('hidden');
  const g = s.user.app_metadata?.provider === 'google';
  mail = s.user.email; nick = s.user.user_metadata?.full_name || mail.split('@')[0];
  $('#how').textContent = g ? 'Google' : 'Email e password';
  config.then((c) => { const win = safeHttps(c.downloadWin); if (win) $('#dlWin').href = win; else { $('#dlWin').removeAttribute('href'); $('#dlWin').textContent = 'In arrivo'; } });
  if (saved.avatar) $('#meMenu').classList.remove('hidden');
  paintMe(); paintDraft();
  if (params.has('pay') && !location.hash) history.replaceState(null, '', location.pathname + location.search + '#fatturazione');
  route();
  if (linkMsg) { msg($('#meMsg'), linkMsg); linkMsg = ''; }
  try {
    let p = await api('license');
    let wrong = '';   // se uno di questi passi non riesce, l'account si vede lo stesso
    if (p.status === 'none' && !p.trialUsed) try { p = { ...p, ...(await api('start-trial')) }; } catch (e) { wrong = e.message; }   // la prova parte alla prima apertura dell'account
    if (params.get('setup_intent') && params.get('redirect_status') === 'succeeded') {   // ritorno da una verifica della banca
      const mode = params.get('mode') === 'card' ? 'card' : 'subscribe';
      try { p = { ...p, ...(await api('activate', { setupIntent: params.get('setup_intent'), mode })) }; } catch (e) { wrong = e.message; }
      history.replaceState(null, '', '/account' + location.hash);
    }
    renderPlan(p);
    if (wrong) msg($('#meMsg'), wrong, true);
    if (!p.avatar) {   // nessuna foto scelta: ne parte una a caso tra gli avatar pronti
      p.avatar = Av.random(); api('profile', { avatar: p.avatar }).catch(() => {});
    }
    setSaved(p); $('#meMenu').classList.remove('hidden');
    if (p.admin) $('#adminLink').classList.remove('hidden');
    setTimeout(() => loadStripe().catch(() => {}), 300);   // pronto prima del clic
    if (params.has('pay') && (p.plan !== 'pro' || (p.trial && !p.hasPaymentMethod))) payModal('subscribe', loadBilling).catch((e) => msg($('#meMsg'), e.message, true));
    if (params.has('ok')) msg($('#meMsg'), 'Fatto. Se hai appena pagato, lo stato si aggiorna entro qualche secondo.');
  } catch (e) { shown = null; $('#meMenu').classList.remove('hidden'); msg($('#meMsg'), e.message, true); }
}
sb.auth.onAuthStateChange((ev) => { if (ev === 'SIGNED_IN') show(); });
await readLink();
show();
