// MixMafia: licenza Free / Pro.
// Viene inserito dentro app.js (segnaposto /*__LICENSE__*/), quindi vede PLAN, requirePro e toast.
// Attivo solo nelle build di rilascio (node build.js --api=https://...). Nell'anteprima MM_API è vuoto e resta tutto sbloccato.
// Flusso: l'app chiede un codice al server, apre il sito per confermarlo, riceve un token dispositivo
// e da lì scarica una licenza firmata (ECDSA P-256) che verifica da sola, anche offline, fino alla scadenza (7 giorni).
(() => {
  const API = /*__MM_API__*/'';
  const SITE = /*__MM_SITE__*/'';
  const PUB = /*__MM_PUBKEY__*/null;
  if (!API || !PUB) return;

  const K = { dev: 'mm_device', lic: 'mm_license', seen: 'mm_license_checked' };
  const REFRESH_MS = 6 * 3600e3;
  PLAN.tier = 'free';                          // finché la licenza non è verificata
  let current = null, linking = false, votes = null;   // votes: copia dei voti agli switch nell'account, true o false. null = non si sa

  const b64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
  let keyP;
  async function verify(tok) {
    try {
      const [body, sig] = String(tok || '').split('.');
      if (!body || !sig) return null;
      keyP ||= crypto.subtle.importKey('jwk', { ...PUB, ext: true }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
      const ok = await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, await keyP, b64(sig), new TextEncoder().encode(body));
      if (!ok) return null;
      const p = JSON.parse(new TextDecoder().decode(b64(body)));
      return p.exp * 1000 > Date.now() ? p : null;
    } catch { return null; }
  }

  async function apply() {
    current = await verify(localStorage.getItem(K.lic));
    PLAN.tier = current?.plan === 'pro' ? 'pro' : 'free';
    render();
    document.dispatchEvent(new CustomEvent('mm:plan', { detail: { tier: PLAN.tier, license: current } }));
  }

  async function call(action, data, token) {
    const r = await fetch(API + '/' + action, {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { authorization: 'Bearer ' + token } : {}) },
      body: JSON.stringify(data || {}),
    });
    return { status: r.status, data: await r.json().catch(() => ({})) };
  }

  // nome e foto del profilo DJ (per la jam B2B): l'app li legge da qui
  function saveProfile(d) {
    const set = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch { /* spazio pieno */ } };
    set('mm_acc_name', d?.name || ''); set('mm_acc_avatar', d?.avatar || '');
    document.dispatchEvent(new CustomEvent('mm:profile', { detail: { linked: !!d } }));
  }
  // Salva il profilo sull'account: vale anche sul sito e sugli altri computer. false = non arrivato al server.
  let profSeq = 0;
  async function pushProfile(p) {
    const dev = localStorage.getItem(K.dev);
    if (!dev) return false;
    const seq = ++profSeq;
    try {
      const { data } = await call('profile', p, dev);
      if (!data.license) return false;
      if (seq === profSeq) { localStorage.setItem(K.lic, data.license); saveProfile(data); }
      return true;
    } catch { return false; }
  }

  async function refresh() {
    const dev = localStorage.getItem(K.dev);
    if (!dev) return apply();
    const seq = profSeq;
    try {
      const { status, data } = await call('license', null, dev);
      if (typeof data.votes === 'boolean') votes = data.votes;
      if (status === 401) { localStorage.removeItem(K.dev); localStorage.removeItem(K.lic); saveProfile(null); }
      else if (data.license) { localStorage.setItem(K.lic, data.license); if (seq === profSeq) saveProfile(data); }   // un profilo salvato nel frattempo è più recente
      localStorage.setItem(K.seen, String(Date.now()));
    } catch { /* offline: resta valida la licenza salvata finché non scade */ }
    return apply();
  }

  // --- collegamento dell'app all'account (codice da confermare sul sito) ---
  async function link() {
    if (linking) return;
    linking = true;
    const ov = modal();
    try {
      const { data: s } = await call('device', { action: 'start', name: deviceName() });
      if (!s.device_code) throw new Error(s.error || 'Server non raggiungibile');
      ov.code.textContent = s.user_code;
      ov.open.onclick = () => window.open(s.verify_url, '_blank');
      window.open(s.verify_url, '_blank');
      const until = Date.now() + (s.expires_in || 900) * 1000;
      while (linking && Date.now() < until) {
        await new Promise((r) => setTimeout(r, (s.interval || 3) * 1000));
        if (!linking) break;
        const { status, data } = await call('device', { action: 'poll', device_code: s.device_code });
        if (data.device_token) { localStorage.setItem(K.dev, data.device_token); await refresh(); ov.close(); toastMsg(PLAN.tier === 'pro' ? 'MixMafia Pro attivo' : 'Account collegato'); return; }
        if (status === 410) break;
      }
      if (linking) ov.text.textContent = 'Il codice è scaduto. Chiudi e riprova.';
    } catch (e) {
      ov.text.textContent = 'Non riesco a contattare il server MixMafia. Controlla la connessione e riprova.';
    } finally { linking = false; }
  }
  function deviceName() {
    const ua = navigator.userAgent;
    const os = /Windows/.test(ua) ? 'Windows' : /Mac/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'PC';
    return (/Electron/.test(ua) ? 'App ' : 'Browser ') + os;
  }

  // --- interfaccia: pulsante nella barra in alto + finestra del codice ---
  const openAccount = (where = '') => window.open(SITE + '/account' + where, '_blank');
  function toastMsg(m) { typeof toast === 'function' ? toast(m) : console.log(m); }
  let btn;
  function render() {
    if (!btn) {
      btn = document.createElement('button');
      btn.id = 'mmPlan'; btn.className = 'pill-btn';
      btn.onclick = () => (localStorage.getItem(K.dev) ? openAccount(PLAN.tier === 'pro' && !(current?.trial) ? '#fatturazione' : '?pay=1#fatturazione') : link());
      const help = document.getElementById('helpBtn');
      help ? help.before(btn) : document.querySelector('header')?.append(btn);
    }
    const linked = !!localStorage.getItem(K.dev);
    const days = current?.until ? Math.max(0, Math.ceil((current.until * 1000 - Date.now()) / 864e5)) : null;
    btn.textContent = !linked ? 'Accedi'
      : PLAN.tier !== 'pro' ? 'Free · Passa a Pro'
      : current.trial ? `Pro · prova ${days} gg` : 'Pro';
    btn.title = !linked ? 'Collega MixMafia al tuo account' : 'Gestisci il tuo piano sul sito';
    btn.style.cssText = PLAN.tier === 'pro' && linked ? 'background:linear-gradient(120deg,#3fa2ff,#a78bfa 50%,#ff7a3d) border-box;border-color:transparent;color:#fff;font-weight:650' : '';
  }
  function modal() {
    const w = document.createElement('div');
    w.setAttribute('role', 'dialog'); w.setAttribute('aria-modal', 'true'); w.setAttribute('aria-label', 'Collega MixMafia');
    w.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(5,6,10,.72);display:flex;align-items:center;justify-content:center';
    w.innerHTML = `<div style="background:var(--panel,#12151d);border:1px solid var(--line2,#232836);border-radius:18px;padding:28px;width:min(420px,92vw);color:var(--text,#eef0f6);font:15px/1.5 system-ui,sans-serif;text-align:center">
      <div style="font-size:20px;font-weight:650;margin-bottom:6px">Collega MixMafia</div>
      <div class="t" style="color:var(--dim,#8a91a5)">Si è aperto il sito MixMafia: accedi o iscriviti e conferma questo codice.</div>
      <div class="c" style="font:700 32px/1 ui-monospace,Menlo,Consolas,monospace;letter-spacing:4px;margin:20px 0;padding:16px;border:1px dashed var(--line2,#232836);border-radius:12px">····-····</div>
      <div style="display:flex;gap:10px;justify-content:center"><button class="o pill-btn">Riapri il sito</button><button class="x pill-btn">Chiudi</button></div></div>`;
    document.body.append(w);
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    const close = () => { linking = false; document.removeEventListener('keydown', onKey, true); w.remove(); };
    document.addEventListener('keydown', onKey, true);
    w.onclick = (e) => { if (e.target === w) close(); };
    w.querySelector('.x').onclick = close;
    return { code: w.querySelector('.c'), text: w.querySelector('.t'), open: w.querySelector('.o'), close };
  }

  // quando un utente Free prova una funzione Pro, il messaggio porta al piano
  if (typeof requirePro === 'function') {
    requirePro = (f) => {
      if (PLAN.has(f)) return true;
      if (Phone.on) toastMsg('Funzione Pro: apri Impostazioni, Account' + (localStorage.getItem(K.dev) ? '' : ' per la prova gratuita')); // sul telefono il pulsante in alto non c'è
      else toastMsg(localStorage.getItem(K.dev) ? 'Funzione Pro: clicca "Passa a Pro" in alto' : 'Funzione Pro: clicca "Accedi" in alto per la prova gratuita');
      return false;
    };
  }

  // Voti agli switch (vote-sync.js): manda { votes }, legge { get, since, from }, accende o spegne { on }. null = non riuscito, si riprova più avanti.
  async function askVotes(q) {
    const dev = localStorage.getItem(K.dev);
    if (!dev) return null;
    try { const { status, data } = await call('votes', q, dev); if (status === 403) votes = false; if (status !== 200) return null; if (typeof q.on === 'boolean') votes = q.on; return data; } catch { return null; }
  }

  // Sezione Amici (friends.js): stessa chiave del computer collegato, altra funzione del server. null = senza rete o senza account
  async function friends(q) {
    const dev = localStorage.getItem(K.dev); if (!dev) return null;
    try { const r = await fetch(API.replace(/\/api\/?$/, '/friends'), { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + dev }, keepalive: q.action === 'near', body: JSON.stringify(q) }); return { status: r.status, data: await r.json().catch(() => ({})) }; } catch { return null; }
  }

  // Codice invito (per le Impostazioni): lo controlla il server, poi arriva una licenza firmata come le altre.
  // Ritorna { ok, message, until? (secondi unix, se il Pro scade), tier?, needLink? }.
  async function redeem(code) {
    const dev = localStorage.getItem(K.dev);
    if (!dev) { const m = 'Prima collega MixMafia al tuo account (pulsante "Accedi" in alto).'; return { ok: false, needLink: true, message: m, error: m }; }
    try {
      const { status, data } = await call('redeem', { code: String(code || '').trim() }, dev);
      if (status === 401) { const m = 'Questo computer non è più collegato: premi "Accedi" in alto.'; return { ok: false, needLink: true, message: m, error: m }; }
      if (!data.license) { const m = data.error || 'Codice non valido'; return { ok: false, message: m, error: m }; }
      localStorage.setItem(K.lic, data.license);
      saveProfile(data);
      await apply();
      const until = data.inviteUntil || undefined;
      const message = 'Codice attivato: MixMafia Pro ' + (until ? 'fino al ' + new Date(until * 1000).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric' }) : 'senza scadenza');
      return { ok: true, message, until, tier: PLAN.tier };
    } catch { const m = 'Non riesco a contattare il server MixMafia.'; return { ok: false, message: m, error: m }; }
  }

  window.MixMafiaLicense = { refresh, link, redeem, pushProfile, askVotes, friends, openAccount, get votes() { return votes; }, get linked() { return !!localStorage.getItem(K.dev); }, get state() { return { tier: PLAN.tier, license: current }; } };
  apply().then(refresh);
  setInterval(refresh, REFRESH_MS);
  // tornando all'app dopo aver pagato sul sito, ricontrolla subito
  window.addEventListener('focus', () => { if (Date.now() - Number(localStorage.getItem(K.seen) || 0) > 5e3) refresh(); });
})();
