// ======================= Richieste del pubblico via QR =======================
// Inserito da build.js dentro app.js (insieme a MIDI), quindi vede lib, decks, Automix, compat, trackView, toast...
// Non modifica app.js: aggiunge da solo la scheda "Richieste" dopo init().
// Server: Edge Function Supabase "requests" (site/supabase/functions/requests). Pagina per il pubblico: SITO/r/CODICE.
const Requests = (() => {
  const API = /*__MM_REQ_API__*/'';     // URL completo della funzione, es. https://xxx.supabase.co/functions/v1/requests
  const K = { sess: 'mm_req_session', title: 'mm_req_title', shut: 'mm_req_shut' };
  const POLL_MS = 5000;
  const api = () => (localStorage.getItem('mm_req_api') || API || '').replace(/\/$/, '');
  let S = null;            // { code, dj_key, url, title, paused }
  let reqs = [];           // richieste dal server
  let sureTill = 0; // conferma di "Termina": vale 4 secondi
  let timer = null, lastErr = '', seenNew = new Set(), libSig = '';
  const matchCache = new Map();
  PLAN.PRO_FEATURES.includes('requests') || PLAN.PRO_FEATURES.push('requests');

  // ---------- server ----------
  async function call(action, data, auth) {
    const r = await fetch(api(), {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(auth ? { authorization: 'Bearer ' + auth } : {}) },
      body: JSON.stringify({ action, ...data }),
    }).catch(() => { throw new Error('Connessione assente. Riprova tra poco.'); });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(j.error || 'Errore ' + r.status), { status: r.status, closed: j.closed });
    return j;
  }

  // ---------- abbinamento con la libreria ----------
  const STOP = new Set(['the', 'a', 'il', 'la', 'lo', 'le', 'i', 'gli', 'el', 'los', 'las', 'de', 'di', 'and', 'e', 'y', 'feat', 'ft', 'featuring', 'vs', 'x', 'con', 'with', 'original', 'mix', 'radio', 'edit', 'extended', 'version', 'official', 'video', 'audio', 'lyrics', 'remastered', 'clean', 'dirty']);
  const words = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/&/g, ' ').split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  const toks = (s) => { const w = words(s), k = w.filter((x) => !STOP.has(x)); return k.length ? k : w; }; // "La La La": tolte le parole vuote non resterebbe niente
  const toksOf = (t) => { const k = t.title + '\n' + t.artist; if (t._tkK !== k) { t._tkK = k; t._tk = [toks(t.title), toks(t.artist)]; } return t._tk; };
  function near(a, b) {                     // stesse parole, tollera un errore di battitura nelle parole lunghe
    if (a === b) return true;
    if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, e = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++e > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return e + (a.length - i) + (b.length - j) <= 1;
  }
  function cover(q, pool) { if (!q.length) return 0; let n = 0; for (const w of q) if (pool.some((p) => near(w, p))) n++; return n / q.length; }
  function matchScore(r, t, rk) {
    const [rt, ra] = rk || [toks(r.title), toks(r.artist)], [tt, ta] = toksOf(t);
    if (!rt.length) return 0;
    const all = tt.concat(ta);                                   // a volte l'artista è nel titolo (nome file)
    const tS = Math.min(cover(rt, all), (cover(tt, rt.concat(ra)) + cover(rt, tt)) / 2 + 0.25);
    if (tS < 0.6) return 0;
    if (!ra.length) return tS * 0.92;
    const aS = cover(ra, all);
    return 0.72 * tS + 0.28 * aS;
  }
  function bestMatch(r) {
    const sig = libSig + '|' + r.title + '|' + r.artist;
    if (matchCache.has(r.id) && matchCache.get(r.id).sig === sig) return matchCache.get(r.id).m;
    let best = null, bs = 0; const rk = [toks(r.title), toks(r.artist)];
    for (const t of lib.tracks) { const s = matchScore(r, t, rk); if (s > bs) { bs = s; best = t; } }
    const m = bs >= 0.62 ? { t: best, s: bs } : null;
    matchCache.set(r.id, { sig, m });
    return m;
  }

  // brano "in onda": quello che guida l'automix, altrimenti il deck che suona più forte
  let airId = null;
  function onAir() {
    if (Automix.on && Automix.lead && Automix.lead.track) return Automix.lead.track;
    const p = [decks.A, decks.B].filter((d) => d.playing && d.track);
    if (p.length === 1) { airId = p[0].track.id; return p[0].track; }
    if (p.length === 2) {
      // conta quello che esce davvero: fader del canale e crossfader insieme.
      // A pari livello resta il brano di prima, così la lista non salta durante il mix.
      const lv = (d) => (d.ch ? d.ch.fader.gain.value * d.ch.xf.gain.value : 0), [a, b] = p.map(lv);
      const old = p.findIndex((d) => d.track.id === airId);
      const i = Math.abs(a - b) < 0.1 && old >= 0 ? old : b > a ? 1 : 0;
      airId = p[i].track.id;
      return p[i].track;
    }
    return (focusDeck && focusDeck.track) || null;
  }

  // classifica: adatte adesso / in libreria ma non ora / non in libreria
  function classify() {
    const cur = onAir(), cv = cur && cur.a ? trackView(cur) : null;
    const out = { now: [], later: [], missing: [], done: [] };
    for (const r of reqs) {
      if (r.status === 'played' || r.status === 'rejected') { out.done.push({ r }); continue; }
      const m = bestMatch(r);
      if (!m) { out.missing.push({ r }); continue; }
      const t = m.t;
      if (!cv || !t.a || t === cur) { out.later.push({ r, t, why: !t.a ? 'in analisi' : t === cur ? 'in onda adesso' : 'nessun brano in onda' }); continue; }
      const c = compat(cv, trackView(t));
      const fit = c.bpmDiff <= 0.08 && c.key.s >= 0.4;
      const why = (c.bpmDiff > 0.08 ? 'BPM lontano (' + trackBpm(t).toFixed(0) + ' vs ' + cv.bpm.toFixed(0) + ')' : '') + (c.bpmDiff > 0.08 && c.key.s < 0.4 ? ' · ' : '') + (c.key.s < 0.4 ? 'tonalità ' + c.key.label : '');
      (fit ? out.now : out.later).push({ r, t, c, why: fit ? c.key.label : why });
    }
    const rank = (x) => (x.c ? x.c.score : 0) * 2 + Math.log2(1 + (x.r.votes || 1)) + (x.r.status === 'queued' ? -5 : 0);
    out.now.sort((a, b) => rank(b) - rank(a));
    out.later.sort((a, b) => (b.r.votes - a.r.votes) || (rank(b) - rank(a)));
    out.missing.sort((a, b) => b.r.votes - a.r.votes);
    return out;
  }

  // ---------- QR ----------
  function qrSvg(text, px = 4, margin = 3) {
    const q = qrcode(0, 'M'); q.addData(text); q.make();
    const n = q.getModuleCount(), size = (n + margin * 2) * px;
    let d = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${(x + margin) * px} ${(y + margin) * px}h${px}v${px}h-${px}z`;
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
  }
  function bigQr() {
    if (!S) return;
    const ov = document.createElement('div');
    ov.className = 'overlay rq-big';
    ov.innerHTML = `<div class="rq-bigbox"><div class="rq-bigt">Chiedi un brano al DJ</div><div class="rq-bigqr">${qrSvg(S.url, 10, 2)}</div><div class="rq-bigurl">${escapeHtml(S.url.replace(/^https?:\/\//, ''))}</div><div class="hint">Inquadra con la fotocamera · clic o Esc per chiudere</div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    ov.onclick = close; document.addEventListener('keydown', esc, true);
    document.body.appendChild(ov);
  }

  // ---------- interfaccia ----------
  let body, tabBtn, doneOpen = false, shown = '';
  function setupTab() {
    const tabs = $('.sidepanel .tabs'); if (!tabs) return;
    tabBtn = document.createElement('button'); tabBtn.dataset.tab = 'requests'; tabBtn.title = 'Richieste'; tabBtn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3M21 14v.01M14 21h7v-4"/></svg><span class="tl">Richieste</span><span class="rq-badge" hidden></span>';
    tabs.insertBefore(tabBtn, tabs.querySelector('[data-tab="info"]'));
    body = document.createElement('div'); body.className = 'tabbody'; body.id = 'tab-requests'; body.hidden = true;
    $('#tab-mashup').after(body);
    tabBtn.onclick = () => { showTab('requests'); seenNew = new Set(reqs.filter((r) => r.status === 'new').map((r) => r.id)); badge(); render(); };
    body.addEventListener('click', onClick);
    body.addEventListener('keydown', (e) => { if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('.rq-qr')) { e.preventDefault(); bigQr(); } });
  }
  const visible = () => body && !body.hidden;
  function badge() {
    if (!tabBtn) return;
    const n = reqs.filter((r) => r.status === 'new' && !seenNew.has(r.id)).length;
    const b = tabBtn.querySelector('.rq-badge'); b.hidden = !n || visible(); b.textContent = n;
  }

  function render() {
    if (!body) return;
    if (!S) {
      body.innerHTML = `<div class="rq-intro"><b>Richieste</b><div class="hint">Mostra il QR: chi è in pista ti chiede i brani dal telefono, senza app né account.</div></div>
        <input id="rqTitle" class="rq-input" maxlength="60" placeholder="Nome della serata (facoltativo)" value="${escapeHtml(localStorage.getItem(K.title) || '')}">
        <button class="primary" data-rq="open">Apri le richieste</button>
        ${!api() ? '<div class="hint warn">Funziona con la versione online di MixMafia (serve il server per ricevere le richieste dal telefono).</div>' : ''}
        ${lastErr ? `<div class="hint warn">${escapeHtml(lastErr)}</div>` : ''}`;
      return;
    }
    const g = classify(), was = body.querySelector('details'); if (was) doneOpen = was.open;
    const item = (x, kind) => {
      const r = x.r, t = x.t;
      const pct = x.c ? Math.round(x.c.score * 100) : null;
      const lib_ = t && (t.title !== r.title || t.artist !== r.artist) ? `<div class="hint">→ ${escapeHtml(t.artist ? t.artist + ' – ' : '')}${escapeHtml(t.title)}</div>` : '';
      const st = r.status === 'queued' ? 'In coda' : r.status === 'played' ? 'Suonata' : r.status === 'rejected' ? 'Scartata' : '', svg = AutomixUI.svg;
      const bt = (a, tt, face) => `<button class="qb" data-rq="${a}" data-id="${escapeHtml(r.id)}" title="${tt}" aria-label="${tt}">${face}</button>`;
      const btns = kind === 'done' ? bt('new', 'Rimetti tra le richieste', svg('M4 9h10a5 5 0 0 1 0 10H8M8 5L4 9l4 4'))
        : (t ? bt('queue', 'Aggiungi alla coda dell\'Automix', svg('M12 5v14M5 12h14')) + bt('A', 'Carica sul deck A', '<em class="da">A</em>') + bt('B', 'Carica sul deck B', '<em class="db_">B</em>') : bt('find', 'Cerca in libreria', svg('M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4.5 4.5')))
          + '<span class="grow"></span>' + bt('played', 'Segna come suonata', svg('M5 12.5l4.5 4.5L19 7.5')) + bt('rejected', 'Scarta (il pubblico vede &quot;Non stasera&quot;)', svg('M7 7l10 10M17 7L7 17'));
      return `<div class="sug rq-item${kind === 'done' ? ' rq-done' : ''}"${t ? ` data-cov="${t.id}"` : ''}>${t ? covHtml(t) : '<i class="cov none"></i>'}
        <div class="t"><b>${escapeHtml(r.title)}</b><span class="mdata">${[escapeHtml(r.artist || ''), r.name ? 'da ' + escapeHtml(r.name) : '', st].filter(Boolean).join(' · ')}</span>${lib_}</div>
        ${r.votes > 1 ? `<span class="rq-v" title="Voti del pubblico">${r.votes}${svg('M12 20s-7.5-4.6-7.5-10A4.3 4.3 0 0 1 12 7.4 4.3 4.3 0 0 1 19.5 10c0 5.4-7.5 10-7.5 10z')}</span>` : ''}${t && t.a ? keyChip(t.a.key.camelotNum, t.a.key.camelotLetter) : ''}${pct != null ? `<div class="score s${pct > 85 ? 3 : pct > 70 ? 2 : 1}" title="Compatibilità con il brano in onda. ${escapeHtml(x.why || '')}">${pct}<small>%</small></div>` : ''}
        <div class="rq-acts">${btns}</div></div>`;
    };
    const sec = (title, list, kind, empty) => `<div class="rq-sec"><div class="rq-h">${title} <span>${list.length}</span></div>${list.length ? list.map((x) => item(x, kind)).join('') : empty ? `<div class="hint">${empty}</div>` : ''}</div>`;
    const html = `<div class="rq-head"><div class="rq-qr" data-rq="big" role="button" tabindex="0" aria-label="QR a schermo intero" title="QR a schermo intero">${qrSvg(S.url, 3, 2)}</div>
        <div class="rq-info"><b>${escapeHtml(S.title || 'Richieste aperte')}</b><div class="rq-url">${escapeHtml(S.url.replace(/^https?:\/\//, ''))}</div>
        <div class="rq-btns"><button class="qb" data-rq="big" title="QR a schermo intero" aria-label="QR a schermo intero">${AutomixUI.svg('M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5')}</button><button class="qb" data-rq="pause" title="${S.paused ? 'Riapri le richieste' : 'Metti in pausa le richieste'}" aria-label="${S.paused ? 'Riapri' : 'Pausa'}">${AutomixUI.svg(S.paused ? 'M8 5.5v13l10-6.5z' : 'M9 6v12M15 6v12')}</button><button class="qb rq-end${sureTill ? ' sure' : ''}" data-rq="close" title="Chiudi le richieste della serata">${AutomixUI.svg('M7 7l10 10M17 7L7 17')}${sureTill ? 'Confermi?' : 'Termina'}</button></div></div></div>
      ${S.paused ? '<div class="hint warn">In pausa: il pubblico non può inviare nuove richieste.</div>' : ''}
      ${lastErr ? `<div class="hint warn">${escapeHtml(lastErr)}</div>` : ''}
      ${sec('Adatte adesso', g.now, 'now', reqs.length ? 'Nessuna richiesta sta bene con il brano in onda.' : 'Ancora nessuna richiesta. Mostra il QR al pubblico.')}
      ${g.later.length ? sec('In libreria, più avanti', g.later, 'later') : ''}
      ${g.missing.length ? sec('Non in libreria', g.missing, 'missing') : ''}
      ${g.done.length ? `<details class="rq-sec"><summary class="rq-h">Suonate e scartate <span>${g.done.length}</span></summary>${g.done.map((x) => item(x, 'done')).join('')}</details>` : ''}`;
    if (html === shown && body.querySelector('.rq-head')) return; // niente di nuovo: non si tocca, un clic a metà non va perso
    shown = html; body.innerHTML = html; const dn = body.querySelector('details'); if (dn) dn.open = doneOpen; AutomixUI.covers(body);
  }

  let marks = 0; // un elenco partito prima di un segno porta ancora lo stato vecchio: non vale
  async function mark(r, status) {
    const prev = r.status; r.status = status; marks++; render();
    try { await call('mark', { dj_key: S.dj_key, id: r.id, status }); } catch (e) { r.status = prev; toast(e.message); render(); } finally { marks++; }
  }

  async function onClick(e) {
    const b = e.target.closest('[data-rq]'); if (!b) return;
    const a = b.dataset.rq, r = reqs.find((x) => x.id === b.dataset.id);
    if (a === 'open') return open();
    if (a === 'big') return bigQr();
    if (a === 'close') { // non si torna indietro: il primo clic chiede conferma
      if (Date.now() < sureTill) { sureTill = 0; return close(); }
      sureTill = Date.now() + 4000; render(); return void setTimeout(() => { if (sureTill && Date.now() >= sureTill) { sureTill = 0; render(); } }, 4050);
    }
    if (a === 'pause') { try { const j = await call('pause', { dj_key: S.dj_key, paused: !S.paused }); S.paused = j.paused; save(); render(); } catch (err) { toast(err.message); } return; }
    if (!r) return;
    const m = bestMatch(r);
    if (a === 'queue' && m) { if (Automix.add(m.t) !== false) toast('In coda Automix: ' + m.t.title); return mark(r, 'queued'); }
    if ((a === 'A' || a === 'B') && m) {
      const d = decks[a];
      if (d.playing) return toast('Il deck ' + a + ' sta suonando');
      if (!await d.load(m.t)) return; // brano non caricato: per il pubblico resta in attesa
      setFocusDeck(d); return mark(r, 'queued');
    }
    if (a === 'find') { const s = $('#search'); s.value = lib.q = r.title; setLibView('all'); if (Phone.on) Phone.go('lib'); s.focus(); return; }
    if (a === 'played' || a === 'rejected' || a === 'new') return mark(r, a);
  }

  // ---------- serata ----------
  function save() { if (S) localStorage.setItem(K.sess, JSON.stringify(S)); else localStorage.removeItem(K.sess); }
  async function open() {
    if (!requirePro('requests')) return;
    const dev = localStorage.getItem('mm_device');
    const title = ($('#rqTitle') && $('#rqTitle').value.trim()) || '';
    localStorage.setItem(K.title, title);
    if (!api()) { lastErr = 'Server MixMafia non configurato in questa versione.'; return render(); }
    if (!dev) { lastErr = 'Collega prima l\'app al tuo account MixMafia (pulsante Accedi in alto).'; return render(); }
    try {
      const j = await call('open', { title }, dev);
      S = { code: j.code, dj_key: j.dj_key, url: j.url, title: title || 'Richieste al DJ', paused: false };
      reqs = []; seenNew = new Set(); lastErr = ''; save(); render(); start();
    } catch (e) { lastErr = e.message; render(); }
  }
  // serate da chiudere sul server: senza rete si riprova, altrimenti il pubblico continua a chiedere brani che nessuno legge
  const shutting = () => { try { const l = JSON.parse(localStorage.getItem(K.shut) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; } };
  let shutT = null;
  async function shut() {
    clearTimeout(shutT); let left = 0;
    for (const k of shutting()) { try { await call('close', { dj_key: k }); } catch (e) { if (!e.status || e.status >= 500) { left++; continue; } } localStorage.setItem(K.shut, JSON.stringify(shutting().filter((x) => x !== k))); }
    if (left) shutT = setTimeout(shut, 30000); else localStorage.removeItem(K.shut);
    return left;
  }
  async function close() {
    if (!S) return;
    localStorage.setItem(K.shut, JSON.stringify([...shutting(), S.dj_key].slice(-10)));
    S = null; reqs = []; localStorage.removeItem(K.title); save(); stop(); render(); badge();
    if (await shut()) toast('Senza connessione: chiudo la pagina del pubblico appena torna la rete', 5000);
  }
  async function poll() {
    const s = S; if (!s) return; const m = marks;
    try {
      const j = await call('list', { dj_key: s.dj_key }); if (S !== s || m !== marks) return; // serata chiusa o cambiata mentre arrivava la risposta
      reqs = j.requests || []; S.paused = !!j.paused; lastErr = '';
      autoPlayed();
    } catch (e) {
      if (S !== s) return;
      if (e.status === 404 || e.status === 410) { S = null; reqs = []; save(); stop(); lastErr = 'La serata è stata chiusa.'; }
      else lastErr = 'Connessione assente, riprovo…';
    }
    libSig = lib.tracks.length + ':' + (lib.tracks.length ? lib.tracks[lib.tracks.length - 1].id : 0); // non le analisi: con una libreria grande si rifarebbero tutti i conti a ogni brano analizzato
    badge();
    if (visible()) { const a = document.activeElement; if (!(a && body.contains(a) && a.tagName === 'INPUT')) render(); }
  }
  // quando un brano richiesto va in onda lo segna "suonata": il pubblico lo vede sul telefono
  const onAirSince = new Map();
  function autoPlayed() {
    const now = Date.now(), playing = new Set([decks.A, decks.B].filter((d) => d.playing && d.track).map((d) => d.track.id));
    for (const r of reqs) {
      if (r.status !== 'new' && r.status !== 'queued') continue;
      const m = bestMatch(r); if (!m) continue;
      if (playing.has(m.t.id) && m.t === onAir()) {
        if (!onAirSince.has(r.id)) onAirSince.set(r.id, now);
        else if (now - onAirSince.get(r.id) > 20000) { onAirSince.delete(r.id); mark(r, 'played'); }
      } else onAirSince.delete(r.id);
    }
  }
  function start() { stop(); poll(); timer = setInterval(poll, POLL_MS); }
  function stop() { clearInterval(timer); timer = null; }

  function init() {
    setupTab();
    try { S = JSON.parse(localStorage.getItem(K.sess) || 'null'); } catch { S = null; }
    render();
    if (S) start();
    if (api() && shutting().length) shut();
  }
  return { init, get state() { return { session: S, requests: reqs }; }, classify, matchScore, keys: (r) => [toks(r.title), toks(r.artist)], poll, onAir };
})();
queueMicrotask(() => { Requests.init(); if (window.__dj) window.__dj.Requests = Requests; });
