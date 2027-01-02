// ======================= Amici: terza vista accanto a Mix e Libreria =======================
// Inserito da build.js dentro app.js. A sinistra gli amici, al centro la chat, a destra chi è l'amico scelto.
// Il server (funzione "friends") tiene amicizie e messaggi. Le canzoni no: passano da PC a PC (friend-files.js).
// Tempo reale (link.js): una stanza segreta mia, dove il server avvisa "c'è una novità", e una per ogni amico, per sapere chi è online,
// invitarsi a suonare e chiedersi i file. Se un avviso si perde l'app ricontrolla comunque da sola.
// Senza una chat aperta, al centro c'è la rete degli amici (friend-sky.js); che DJ sono, se lo mostrano: friend-card.js.
// Trascinare un brano sulle foto e "Manda a": friend-send.js. I DJ sulla stessa Wi-Fi, in cima: friend-near.js.
const Friends = (() => {
  const svg = (d, w = 1.8) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    copy: svg('<rect x="9" y="9" width="11" height="11" rx="2.6"/><path d="M5.5 15H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5"/>'),
    add: svg('<circle cx="10" cy="8" r="3.8"/><path d="M3.2 19.5c.8-3.4 3.4-5.3 6.8-5.3 1.6 0 3 .4 4.1 1.2"/><path d="M18 14.5v6M15 17.5h6"/>'),
    ok: svg('<path d="M5 12.5l4.6 4.6L19 7.5"/>', 2.2), no: svg('<path d="M7 7l10 10M17 7L7 17"/>', 2), send: svg('<path d="M12 19V5M6 11l6-6 6 6"/>', 2.2),
    note: svg('<path d="M9 17.5V6l10-2v11.5"/><circle cx="6.5" cy="17.5" r="2.5"/><circle cx="16.5" cy="15.5" r="2.5"/>'), get: svg('<path d="M12 5v14M5 12h14"/>', 2.2), down: svg('<path d="M12 4v11M7 10.5l5 5 5-5M5 20h14"/>', 2),
    back: svg('<path d="M15 5l-7 7 7 7"/>', 2), star: svg('<path d="M12 4v16M18.9 8 5.1 16M18.9 16 5.1 8"/>', 3.4),
  };
  const lic = () => window.MixMafiaLicense, able = () => !!(lic() && lic().friends), linked = () => able() && lic().linked;
  const api = (action, o) => lic().friends(Object.assign({ action }, o));   // { status, data }, oppure null senza rete
  const FACE = /^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/, OLD = 120e3, IDLE = 600e3;
  let me = null, box = null, list = [], asks = [], sent = [], sel = 0, shown = false, tried = false, down = false, busy = null, again = false, lastSync = 0, root = null;
  const rooms = new Map(), chats = new Map();   // numero dell'amico -> stanza in tempo reale / messaggi
  const F = (no) => list.find((x) => x.no === no), on = (no) => !!(rooms.get(no) || {}).on, handle = () => (me ? me.name + '#' + me.no : '');
  const q = (s) => root.querySelector(s), esc = escapeHtml;

  // ---------- foto: si scaricano una volta, poi solo se cambiano ----------
  const faces = (() => { try { return new Map(JSON.parse(localStorage.getItem('mm_faces') || '[]')); } catch (e) { return new Map(); } })();
  const face = (p, cls = '') => Profile.avatar({ name: p.name, photo: (faces.get(p.no) || {}).photo }, cls);
  async function loadFaces() {
    const all = [...list, ...asks], known = new Set(all.map((x) => x.no)), want = all.filter((x) => x.face && (faces.get(x.no) || {}).h !== x.face).map((x) => x.no); let hit = false;
    for (const k of [...faces.keys()]) if (!known.has(k)) { faces.delete(k); hit = true; }
    for (let i = 0; i < want.length; i += 12) { const r = await api('faces', { nos: want.slice(i, i + 12) }); if (!r || r.status !== 200) break; for (const f of r.data.faces) { faces.set(f.no, { h: f.h, photo: FACE.test(f.photo) ? f.photo : '' }); hit = true; } }
    if (!hit) return; try { localStorage.setItem('mm_faces', JSON.stringify([...faces])); } catch (e) { /* spazio pieno: si riscaricano */ } paint();
  }

  // ---------- stato dal server ----------
  function sync() {
    if (!linked()) { if (me) reset(); return Promise.resolve(); }
    if (busy) { again = true; return busy; }
    return (busy = (async () => {
      do { again = false; const r = await api('sync'); if (!linked()) { reset(); break; } tried = true; lastSync = Date.now(); down = !r || r.status !== 200 || !whole(r.data); if (down) paint(); else take(r.data); } while (again);
    })().finally(() => { busy = null; }));
  }
  function reset() { if (box) box.close(); box = null; for (const r of rooms.values()) r.C.close(); rooms.clear(); chats.clear(); me = null; list = []; asks = []; sent = []; sel = 0; tried = false; Near.stop(); told(); paint(); }
  // un Wi-Fi con la pagina di accesso risponde 200 con altro dentro: vale come rete assente
  const whole = (d) => !!(d && d.me && d.inbox && [d.friends, d.asks, d.sent].every(Array.isArray));
  function take(d) {
    if (me && me.no !== d.me.no) reset();
    const was = handle(), old = new Map(list.map((f) => [f.no, f])), had = !!me; me = d.me; asks = d.asks; sent = d.sent; list = d.friends; tried = true;
    if (!box || box.key !== d.inbox) { if (box) box.close(); box = MMLink.join({ topic: 'mmu-' + d.inbox, role: 'guest', p2p: false, calm: true, onMsg: (ev, p) => { if (ev === 'new') soon(); else Near.heard(ev, p); } }); box.key = d.inbox; }
    for (const [no, r] of rooms) if (!F(no) || F(no).room !== r.key) { r.C.close(); rooms.delete(no); chats.delete(no); }
    for (const f of list) if (!rooms.has(f.no)) enter(f);
    if (sel && !F(sel)) { sel = 0; phoneList(); }
    // chat già aperte in cui è cambiato qualcosa
    for (const f of list) { const c = chats.get(f.no), o = old.get(f.no); if (c && c.loaded && (!o || JSON.stringify(o.last) !== JSON.stringify(f.last))) { c.stale = true; if (f.no === sel && shown) load(f.no); } }
    if (was !== handle()) { if (window.B2B) B2B.profileChanged(); if (!$('#settings').hidden && Settings.sec === 'account') Settings.render(); }
    order(); told(); paint(); loadFaces(); DjCard.load(list).then((v) => v && paint()); DjCard.fresh(); if (had) for (const f of list) { const o = old.get(f.no); if (f.last && o && (o.last || {}).at !== f.last.at) Sky.news(f.no, f.last.me); } if (B2B.linked) B2B.core.repaint(); Files.kick(); Near.start();
  }
  let soonT = 0; const soon = () => { clearTimeout(soonT); soonT = setTimeout(sync, 60); };
  const when = (f) => (f.last ? f.last.at : f.since);
  const order = () => list.sort((a, b) => on(b.no) - on(a.no) || when(b) - when(a));
  // per mandare un brano: prima chi sta suonando con me, poi chi è online, poi gli ultimi sentiti
  function ranked() { const p = numOf(B2B.core.partner && B2B.core.partner.u); return [...list].sort((a, b) => (b.no === p) - (a.no === p)); }
  // in Mix e Libreria si accende solo un pallino
  function told() {
    const n = asks.length + list.filter((f) => f.fresh).length, b = $('#viewSeg [data-view=friends]'), hot = n > 0 && !shown, was = b.classList.contains('news');
    b.classList.toggle('news', hot); b.title = hot ? 'Amici: ci sono novità' : 'Amici, messaggi e brani da mandare'; document.documentElement.classList.toggle('ph-news', n > 0 && !shown); if (hot && !was) Motion.still || b.animate([{ transform: 'none' }, { transform: 'scale(1.08)' }, { transform: 'none' }], { duration: 420, easing: Motion.SPRING });
  }

  // ---------- la stanza con un amico ----------
  function enter(f) {
    const role = f.host ? 'host' : 'guest', r = { key: f.room, on: false, ids: [] }; rooms.set(f.no, r);
    r.C = MMLink.join({ topic: 'mmf-' + f.room, role, p2p: false, calm: true, meta: {},
      onPeers: (l) => { r.ids = l.filter((p) => p.role !== role).map((p) => p.id); const v = !!r.ids.length; if (v === r.on) return; r.on = v; order(); paint(); if (v) Files.kick(); else if (call && call.no === f.no) ring(null); },
      onMsg: (ev, p, from) => { const o = r.C.peers.get(from), mine = !!o && o.role === role; heard(f.no, ev, p, from, mine); } });
  }
  const tell = (no, ev, p, to) => { const r = rooms.get(no); if (r) r.C.send(ev, p || {}, to || ''); };
  function heard(no, ev, p, from, mine) {
    const f = F(no); if (!f) return;
    if (mine) { if ((ev === 'playok' || ev === 'playno') && call && call.no === no) ring(null); return; }   // un'altra mia finestra ha già risposto
    if (/^play/.test(ev)) called(f, ev, p, (e, d) => tell(no, e, d, e === 'playno' && d ? from : '')); else Files.heard(no, ev, p, from);
  }
  // un invito, o la sua risposta: da un amico (la nostra stanza) o da un DJ sulla stessa Wi-Fi (friend-near.js). back = come rispondergli
  function called(w, ev, p, back) {
    const no = w.no;
    if (ev === 'play') { if (!/^[A-Z0-9]{12}$/.test(p.code)) return; if (B2B.linked || (call && call.no !== no)) return back('playno', { why: 'busy' }); ring({ no, w, code: p.code, lib: !!p.lib, back }); }
    else if (ev === 'playx') { if (call && call.no === no) ring(null); }
    else if (ev === 'playok') { if (invite && invite.no === no) { const lib = invite.lib; endInvite(); lib ? toShelf() : toDecks(); } }
    else if (ev === 'playno') { if (invite && invite.no === no) { cancel(true); toast(p.why === 'busy' ? `${w.name} sta già suonando con qualcuno` : `${w.name} adesso non può`); } }
  }

  // ---------- Suona insieme: il back to back senza scriversi il codice ----------
  let invite = null, call = null, callT = 0;
  const RING = 60e3;
  // lib: l'invito è a unire le librerie, che nell'app stanno dentro il back to back. near: un DJ vicino, anche se non è amico
  function play(no, lib, near) {
    const f = F(no) || near; if (!f) return; if (invite) return cancel(); const room = !!F(no) && on(no);
    if (B2B.linked) return toast('Stai già suonando con ' + B2B.core.partner.name); if (!room && !Near.who(no)) return toast(`${f.name} non è online`);
    const code = MMLink.rid(12).toUpperCase(); B2B.start('host', code); const back = room ? (e, d) => tell(no, e, d) : (e, d) => Near.ring(no, e, d), mine = invite = { no, code, lib: !!lib, back, t: setTimeout(() => { cancel(); toast(`${f.name} non ha risposto`); }, RING) }; paint(); Promise.resolve(back('play', { code, lib: !!lib })).then((v) => { if (v === false && invite === mine) cancel(true); });
  }
  function endInvite() { if (invite) clearTimeout(invite.t); invite = null; paint(); }
  function cancel(quiet) { if (!invite) return; if (!quiet) invite.back('playx'); if (!B2B.linked) B2B.stop(); endInvite(); }
  const toDecks = () => (Phone.on ? Phone.go('mix') : document.body.classList.contains('friends') && $('#viewSeg [data-view=mix]').click());
  // librerie unite: si va in Libreria, e appena arriva l'elenco del socio si apre quella condivisa
  function toShelf() {
    if (!Jam.opt.share) Jam.set('share', true); if (Phone.on) Phone.go('lib'); else $('#viewSeg [data-view=browse]').click();
    let n = 0; const t = setInterval(() => { const b = $('#jamLib [data-lv=shared]'); if (++n > 120 || (!B2B.active && n > 8)) return clearInterval(t); if (Jam.on && b && !b.parentNode.hidden) { clearInterval(t); if (!Jam.inShelf()) b.click(); } }, 250);
  }
  // l'invito che arriva: un riquadro piccolo in alto, che non copre deck e onde
  function ring(c) {
    clearTimeout(callT); const was = $('#frCall'); if (was) { was.removeAttribute('id'); if (Motion.still) was.remove(); else was.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-16px)' }], { duration: 180, easing: Motion.IN }).onfinish = () => was.remove(); }
    call = c; if (!c) { if (shown) Near.paint(); return; } const f = F(c.no) || c.w, say = c.lib ? 'vuole unire la sua libreria alla tua' : 'vuole suonare con te', e = document.createElement('div'); e.id = 'frCall'; e.className = 'fr-call'; e.setAttribute('role', 'alertdialog'); e.setAttribute('aria-label', `${f.name} ${say}`);
    e.innerHTML = `${face(f)}<div><b>${esc(f.name)}</b><span>${say}${F(c.no) ? '' : ', è sulla tua Wi-Fi'}</span></div><button class="fr-ic" data-c="no" title="Rifiuta" aria-label="Rifiuta">${I.no}</button><button class="primary" data-c="ok">${c.lib ? 'Unisci' : 'Suona'}</button>`;
    e.onclick = (x) => { const b = x.target.closest('[data-c]'); if (!b) return; const { no, code, lib, back } = call; ring(null); if (b.dataset.c === 'no') { if (!F(no)) Near.hush(no); return back('playno'); } back('playok'); if (invite) cancel(); B2B.start('guest', code); lib ? toShelf() : toDecks(); };
    document.body.append(e); callT = setTimeout(() => ring(null), RING);
    if (!Motion.still) { e.animate([{ opacity: 0, transform: 'translateY(-26px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 460, easing: Motion.SPRING }); e.querySelector('.mm-av').animate([{ transform: 'none' }, { transform: 'scale(1.14)' }, { transform: 'none' }], { duration: 620, delay: 380, iterations: 3, easing: 'ease-in-out' }); }
  }

  // ---------- amicizie ----------
  const numOf = (u) => { const m = /^.{1,60}#(\d{4,8})$/.exec(u || ''); return m ? +m[1] : 0; };
  // com'è messa l'amicizia con chi ha questo nome e numero: 'ok' | 'ask' (me l'ha chiesta) | 'sent' | 'new' | '' (non si può)
  function bond(u) { const no = numOf(u); return !me || !no || no === me.no ? '' : F(no) ? 'ok' : asks.some((x) => x.no === no) ? 'ask' : sent.some((x) => x.no === no) ? 'sent' : 'new'; }
  async function ask(u, note) {
    const r = await api('ask', note ? { handle: u, note } : { handle: u }), d = r && r.data; if (!r || r.status !== 200) return { bad: !r ? 'Non riesco a contattare il server' : d.error || 'Qualcosa non va, riprova' };
    await sync(); if (d.state === 'ok' || !note) toast(d.state === 'ok' ? `Tu e ${d.name} siete amici` : `Richiesta mandata a ${d.name}`); return d;
  }
  async function reply(no, yes) {
    const a = asks.find((x) => x.no === no), net = Sky.shown && Sky.pick === no; asks = asks.filter((x) => x.no !== no); told(); paint();
    const r = await api('reply', { no, yes }); if (!r || r.status !== 200) toast(r ? r.data.error : 'Non riesco a contattare il server'); await sync(); if (yes && F(no)) { toast(`Tu e ${a ? a.name : F(no).name} siete amici`); if (shown) { if (net && !sel) Sky.choose(no); else open(no); } }
  }
  async function drop(no) { const f = F(no); if (invite && invite.no === no) cancel(); const r = await api('drop', { no }); if (!r || r.status !== 200) return toast('Non riesco a contattare il server'); if (f) toast(`${f.name} non è più tra gli amici`); await sync(); }
  async function copy() { if (!me) return; const h = `${me.name} #${me.no}`; try { await navigator.clipboard.writeText(h); toast('Copiato: mandalo al tuo socio'); } catch (e) { toast('Il tuo nome utente è ' + h, 5000); } }

  // ---------- messaggi ----------
  const chat = (no) => { let c = chats.get(no); if (!c) chats.set(no, c = { msgs: [], more: false, loaded: false, nodes: new Map(), draft: '' }); return c; };
  // la pagina arrivata dal server ha ragione da lì in giù: aggiunge i nuovi e toglie quelli cancellati. Restano quelli non ancora partiti
  function merge(c, page, older) {
    const ids = new Set(page.map((m) => m.id)), mine = new Set(page.map((m) => m.cid).filter(Boolean)), lo = page.length ? page[0].id : 0, joined = older || !c.msgs.length || c.msgs.some((m) => ids.has(m.id));
    const keep = c.msgs.filter((m) => (m.id ? !ids.has(m.id) && (older || (joined && m.id < lo)) : !mine.has(m.cid)));
    c.msgs = [...keep, ...page].sort((a, b) => (a.id || 1e15) - (b.id || 1e15) || a.at - b.at); return joined;
  }
  async function load(no, older) {
    const c = chat(no); if (c.busy) { c.again = !older; return; } c.busy = true;
    const first = c.msgs.find((m) => m.id), r = await api('chat', older && first ? { no, before: first.id } : { no }); c.busy = false; if (!r || r.status !== 200 || !F(no)) { c.off = !c.loaded; return paintChat(); }
    Files.mark(no, r.data.msgs); const had = c.loaded, joined = merge(c, r.data.msgs, !!older); if (older || !had || !joined) c.more = r.data.more; c.loaded = true; c.stale = c.off = false; if (older || had) c.old = older;
    if (r.data.msgs.some((m) => m.kind === 'style')) c.styles = null; paintChat(older ? 'old' : had ? '' : 'open'); seen(); if (no === sel) paintProf(); if (c.again) { c.again = false; load(no); }
  }
  function seen() {
    const f = F(sel), c = f && chats.get(sel); if (!f || !f.fresh || !shown || document.hidden || !c.loaded || c.stale) return;
    const last = c.msgs.filter((m) => m.id).pop(); f.fresh = false; told(); paintList(); if (last) api('read', { no: sel, id: last.id });
  }
  function send(no, kind, body) { const m = { cid: MMLink.rid(16), me: true, kind, body, at: Date.now(), st: 'go' }; chat(no).msgs.push(m); if (no === sel) paintChat('mine'); return deliver(no, m); }
  async function deliver(no, m) {
    m.st = 'go'; if (no === sel) paintChat(); const r = await api('send', { no, kind: m.kind, body: m.body, cid: m.cid }), c = chat(no), f = F(no);
    if (!r || r.status !== 200) { m.st = 'bad'; if (no === sel) paintChat(); toast(r ? r.data.error : 'Senza rete: il messaggio non è partito'); return false; }
    Object.assign(m, r.data.msg, { st: '' }); c.msgs = c.msgs.filter((x) => x === m || x.id !== m.id); if (f) { f.last = { me: true, kind: m.kind, text: m.kind === 'text' ? m.body.text : m.kind === 'track' ? m.body.title : '', at: m.at }; order(); }
    if (no === sel) paintChat(); paintList(); return true;
  }
  async function unsend(no, m) { const c = chat(no); c.msgs = c.msgs.filter((x) => x !== m); paintChat(); if (m.id) { const r = await api('unsend', { no, id: m.id }); if (!r || r.status !== 200) toast('Non riesco a toglierlo adesso'); await sync(); load(no); } }
  // scheda di un brano: la canzone resta sul PC, qui va solo come si chiama
  async function thumb(t) {
    try {
      const u = await Cover.get(t); if (!u) return ''; const im = await createImageBitmap(await (await fetch(u)).blob()), c = document.createElement('canvas'), s = Math.min(im.width, im.height); c.width = c.height = 112;
      const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, (im.width - s) / 2, (im.height - s) / 2, s, s, 0, 0, 112, 112); im.close();
      for (const k of [0.82, 0.6, 0.35]) { const d = c.toDataURL('image/jpeg', k); if (d.length < 13500) return d; } return '';
    } catch (e) { return ''; }
  }
  async function sendTrack(no, t) {
    if (!t || !F(no)) return false; if (t.peer || !t.file) { toast('Questo brano è del tuo socio: può mandarlo solo chi ce l\'ha'); return false; }
    const v = linkTrack(t); return send(no, 'track', { k: t.key, title: t.title || t.name, artist: t.artist || '', bpm: v.bpm, key: v.key, dur: v.dur, size: t.file.size, cov: await thumb(t) });
  }
  // "Automix by…" (style.js): si sceglie a chi mandarlo. true se è partito
  async function sendStyle(card, el) { if (!linked()) { toast('Accedi per mandarlo a un amico'); return false; } const no = await SendTo.choose(el, 'Manda a'); return no ? send(no, 'style', { style: card }) : false; }

  // la galassia di una serata (night.js): stessa strada, dopo averla vista e scelta dalla DJ Soul
  const sendNight = (no, card) => (F(no) ? send(no, 'style', { style: card }) : false);

  // ---------- la vista ----------
  const clock = (t) => new Date(t).toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' }), day0 = (t) => new Date(t).setHours(0, 0, 0, 0), ago = (t) => Math.round((day0(Date.now()) - day0(t)) / 864e5);
  const dayName = (t) => { const n = ago(t); return n <= 0 ? 'Oggi' : n === 1 ? 'Ieri' : new Date(t).toLocaleDateString('it-IT', n < 7 ? { weekday: 'long' } : { day: 'numeric', month: 'long' }); };
  const shortTime = (t) => { const n = ago(t); return n <= 0 ? clock(t) : n === 1 ? 'ieri' : new Date(t).toLocaleDateString('it-IT', n < 7 ? { weekday: 'short' } : { day: 'numeric', month: 'numeric' }); };
  const put = (el, h) => { if (el._h === h) return false; el._h = h; el.innerHTML = h; return true; };
  // l'ultimo messaggio dice solo "style": se la chat è già qui si sa se era una Soul o uno switch creato
  const styleName = (f) => { const c = chats.get(f.no), m = c && c.msgs && c.msgs[c.msgs.length - 1]; return !m || m.kind !== 'style' ? 'Soul, switch o serata' : Lab.msg(m.body.style) ? 'Switch' : Night.msg(m.body.style) ? 'Serata' : 'Automix Soul'; };
  const brief = (f) => { const l = f.last; if (!l) return 'Siete amici, scrivi qualcosa'; const w = l.me ? 'Tu: ' : ''; return l.kind === 'track' ? `${I.note}${w}${esc(l.text)}` : l.kind === 'style' ? `${I.star}${w}${styleName(f)}` : w + esc(l.text); };
  function build() {
    root = document.createElement('section'); root.id = 'friends'; root.className = 'fr'; root.setAttribute('aria-label', 'Amici');
    root.innerHTML = `<aside class="panel fr-side"><div class="fr-me"></div>
      <form class="fr-add" hidden><input type="text" placeholder="Nome #1234" aria-label="Nome e numero dell'amico" maxlength="80" autocomplete="off" spellcheck="false"><button class="fr-ic" title="Manda la richiesta" aria-label="Manda la richiesta">${I.send}</button><p class="fr-err" role="status"></p></form>
      <div class="fr-rows"></div></aside>
      <section class="panel fr-chat"><header class="fr-top"></header><div class="fr-msgs" tabindex="-1"></div><div class="fr-pick" hidden><input type="search" placeholder="Quale brano?" aria-label="Cerca un brano da mandare"><div class="fr-found"></div></div>
      <form class="fr-say" hidden><button type="button" class="fr-ic" data-f="pick" title="Manda un brano" aria-label="Manda un brano" aria-expanded="false">${I.note}</button>${typeof Styles !== 'undefined' ? `<button type="button" class="fr-ic" data-f="style" title="Manda la tua Automix Soul" aria-label="Manda la tua Automix Soul">${I.star}</button>` : ''}<textarea rows="1" maxlength="2000" placeholder="Scrivi" aria-label="Messaggio"></textarea><button class="fr-ic fr-go" title="Invia" aria-label="Invia">${I.send}</button></form></section>
      <aside class="panel fr-prof"></aside>`;
    $('.bottom').append(root); Sky.mount(root); Near.mount(root);
    root.addEventListener('click', click);
    q('.fr-add').onsubmit = async (e) => {
      e.preventDefault(); const i = q('.fr-add input'), v = i.value.trim(); if (!v || root._ask) return; root._ask = true; q('.fr-err').textContent = ''; const r = await ask(v); root._ask = false;
      if (r.bad) { q('.fr-err').textContent = r.bad; if (!Motion.still) i.animate([{ transform: 'translateX(-5px)' }, { transform: 'translateX(5px)' }, { transform: 'none' }], { duration: 200 }); return i.focus(); } i.value = ''; adding(false); if (r.state === 'ok') open(r.no);
    };
    const ta = q('.fr-say textarea'), grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(120, ta.scrollHeight) + 'px'; q('.fr-say').classList.toggle('full', !!ta.value.trim()); if (sel) chat(sel).draft = ta.value; };
    ta.oninput = root._grow = grow; ta.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); q('.fr-say').requestSubmit(); } };
    q('.fr-say').onsubmit = (e) => { e.preventDefault(); const v = ta.value.trim(); if (!v || !sel) return; ta.value = ''; grow(); ta.focus(); send(sel, 'text', { text: v }); };
    const ms = q('.fr-msgs'); ms.addEventListener('scroll', () => { const c = chats.get(sel); if (c && c.more && !c.busy && ms.scrollTop < 80) load(sel, true); }, { passive: true });
    q('.fr-pick input').oninput = () => found(); q('.fr-pick').addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); picking(false); } });
    // sulla chat si lasciano brani di MixMafia (dalla scheda di un altro messaggio) o file del computer
    const z = q('.fr-chat'), fits = (e) => sel && (e.dataTransfer.types.includes('text/x-track') || e.dataTransfer.types.includes('Files'));
    z.addEventListener('dragover', (e) => { if (!fits(e)) return; e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; z.classList.add('over'); }); z.addEventListener('dragleave', (e) => { if (!z.contains(e.relatedTarget)) z.classList.remove('over'); });
    z.addEventListener('drop', async (e) => {
      z.classList.remove('over'); if (!fits(e)) return; e.preventDefault(); const no = sel, t = byId(e.dataTransfer.getData('text/x-track')); if (t) return void sendTrack(no, t);
      const fs = [...e.dataTransfer.files].filter((f) => AUDIO_EXT.test(f.name)).slice(0, 10); if (!fs.length) return toast('Qui si mandano brani: MP3, WAV, FLAC, AIFF, M4A, OGG');
      const got = await addFiles(fs, { quiet: true }); for (const f of fs) { const k = f.name + '|' + f.size + '|' + f.lastModified, x = got.find((t) => t.key === k) || Files.have(k); if (x) await sendTrack(no, x); }
    });
    root.addEventListener('dragstart', (e) => { const k = e.target.closest('.fr-tk[draggable=true]'); if (k) { e.dataTransfer.setData('text/x-track', k.dataset.id); e.dataTransfer.effectAllowed = 'copy'; } });
  }
  let wantAdd = false;
  const adding = (v) => { const a = q('.fr-add'); wantAdd = v; q('.fr-err').textContent = ''; paintList(); if (v && !a.hidden) { a.querySelector('input').focus(); if (!Motion.still) a.animate([{ opacity: 0, transform: 'translateY(-8px)' }, { opacity: 1, transform: 'none' }], { duration: 260, easing: Motion.OUT }); } };
  // chi clicca due volte entro 3 s conferma: niente finestre
  function sure(b, text, run) { if (b._sure) { b._sure = 0; return run(); } const t = b.innerHTML; b._sure = 1; b.classList.add('sure'); b.textContent = text; setTimeout(() => { if (b._sure) { b._sure = 0; b.classList.remove('sure'); b.innerHTML = t; } }, 3000); }
  function click(e) {
    const b = e.target.closest('[data-f]'); if (!b) return; const a = b.dataset.f, no = +b.dataset.no || sel;
    if (a === 'copy') copy(); else if (a === 'login') lic().link(); else if (a === 'retry') sync(); else if (a === 'add') adding(!wantAdd); else if (a === 'skall') Sky.all(); else if (a === 'unpick') Sky.choose(null);
    else if (a === 'share') { b.disabled = true; DjCard.share(!me.dj).then((v) => { b.disabled = false; if (v) toast(me.dj ? 'Ora i tuoi amici vedono che DJ sei' : 'Spento: i tuoi amici non lo vedono più'); paintProf(); }); }
    else if (a === 'open') open(no); else if (a === 'yes' || a === 'no') reply(no, a === 'yes'); else if (a === 'unask') drop(no); else if (a === 'play') play(no); else if (a === 'back') { sel = 0; phoneList(); paint(); }
    else if (a === 'drop') sure(b, 'Clicca di nuovo per togliere', () => drop(no)); else if (a === 'pick') picking(q('.fr-pick').hidden);
    else if (a === 'style') { const c = Styles.mine(); if (c) send(sel, 'style', { style: c }); else Styles.ask(Styles.need()); }
    else if (a === 'pk') { picking(false); sendTrack(sel, byId(b.dataset.cov)); }
    else {
      const w = b.closest('.fr-m'), m = w && chat(sel).msgs.find((x) => key(x) === w.dataset.k); if (!m) return;
      if (a === 'again') deliver(sel, m); else if (a === 'unsend') sure(b, 'Togli', () => unsend(sel, m)); else if (a === 'get') Files.want(sel, m); else if (a === 'stop') Files.stop(m.id); else if (a === 'down') Files.keep(Files.have(m.body.k)); else if (a === 'A' || a === 'B') deckLoad(Files.have(m.body.k), a);
    }
  }
  async function deckLoad(t, id) { if (!t) return; if (Jam.on && !Phone.on) return void Jam.put(t, id); const d = decks[id]; if (Remote.audible(d) && !Automix.swaps(d)) return toast(`Il deck ${id} è in onda`); if (await d.load(t) !== false) setFocusDeck(d); }
  function picking(v) { const p = q('.fr-pick'); p.hidden = !v; q('[data-f=pick]').setAttribute('aria-expanded', v); q('[data-f=pick]').classList.toggle('on', v); if (!v) return q('.fr-say textarea').focus(); p.firstChild.value = ''; found(); p.firstChild.focus(); if (!Motion.still) p.animate([{ opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'none' }], { duration: 280, easing: Motion.OUT }); }
  // senza scrivere niente: prima quello che è sui deck, poi gli ultimi aggiunti
  function found() {
    const n = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), w = n(q('.fr-pick input').value).split(/\s+/).filter(Boolean), up = new Set(['A', 'B'].map((x) => decks[x].track).filter((t) => t && !t.peer));
    const all = w.length ? lib.tracks.filter((t) => { const s = n(t.title + ' ' + t.artist); return w.every((x) => s.includes(x)); }) : [...up, ...lib.tracks.filter((t) => !up.has(t)).sort((a, b) => (b.added || 0) - (a.added || 0))];
    const L = all.filter((t) => !t.peer).slice(0, 40), el = q('.fr-found');
    el.innerHTML = L.length ? L.map((t) => `<button type="button" data-f="pk" data-cov="${t.id}">${covHtml(t)}<span><b>${esc(t.title)}</b><small>${esc(t.artist || '')}</small></span></button>`).join('') : `<p class="fr-hint">${lib.tracks.length ? 'Nessun brano con questo nome' : 'La tua libreria è vuota'}</p>`; el.scrollTop = 0; AutomixUI.covers(el);
  }
  const phoneList = () => root && root.classList.toggle('one', !!sel);
  function open(no) {
    if (!F(no)) return; const c = chat(no), swap = sel !== no; sel = no; phoneList(); if (!q('.fr-pick').hidden) picking(false);
    const ta = q('.fr-say textarea'); if (swap) { ta.value = c.draft; q('.fr-msgs')._no = 0; } paint(); root._grow(); if (swap) paintChat('open'); if (!c.loaded || c.stale) load(no); else seen(); if (!Phone.on) ta.focus();
    if (swap && !Motion.still) for (const [s, x] of [['.fr-top', 0], ['.fr-prof', 22]]) q(s).animate([{ opacity: 0, transform: `translateX(${x}px)` }, { opacity: 1, transform: 'none' }], { duration: 320, easing: Motion.OUT });
  }
  let left = 0;
  // entrando le tre colonne arrivano dai loro lati, come i deck
  function show(v) {
    if (v === shown) return; shown = v; document.body.classList.toggle('friends', v); told(); if (!v) { left = Date.now(); Sky.paint(); return; }
    // si entra dalla rete, a meno che qualcuno ti abbia appena scritto. La chat di poco fa resta dov'era
    if (sel && Date.now() - left > 600e3) { sel = 0; phoneList(); } if (linked() && (!tried || Date.now() - lastSync > 15e3)) sync(); const f = !sel && !Phone.on && list.find((x) => x.fresh); if (f) open(f.no); else { paint(); if (sel && (chat(sel).stale || !chat(sel).loaded)) load(sel); else seen(); }
    if (!Motion.still) [['.fr-side', 'translateX(-28px)'], ['.fr-chat', 'translateY(22px)'], ['.fr-sky', 'none'], ['.fr-prof', 'translateX(28px)'], ['.fr-near', 'translateY(-18px)']].forEach(([s, t], i) => q(s).animate([{ opacity: 0, transform: t }, { opacity: 1, transform: 'none' }], { duration: 420, delay: i * 45, easing: Motion.OUT, fill: 'backwards' }));
  }
  function paint() { if (!root || !shown) return; Near.paint(); Sky.paint(); paintList(); paintChat(); paintProf(); }
  function paintList() {
    if (!root || !shown) return; const ready = !!me; root.classList.toggle('none', ready && !list.length); q('.fr-add').hidden = !ready || !(wantAdd || !list.length);
    put(q('.fr-me'), ready ? `<button class="fr-id" data-f="copy" title="Il tuo nome utente: clicca per copiarlo">${Profile.avatar(Profile.get())}<b>${esc(me.name)}<i>#${me.no}</i></b>${I.copy}</button>${list.length ? `<button class="fr-ic" data-f="add" title="Aggiungi un amico" aria-label="Aggiungi un amico">${I.add}</button>` : ''}` : '');
    const el = q('.fr-rows'), at = new Map(); if (!Motion.still) for (const r of el.children) if (r.dataset.no) at.set(r.dataset.no, r.offsetTop);
    const h = asks.map((x) => `<div class="fr-r ask${x.note ? ' says' : ''}" data-no="${x.no}">${face(x)}<span><b>${esc(x.name)}</b><small>${x.note ? `«${esc(x.note)}»` : 'vuole la tua amicizia'}</small></span><button class="fr-ic" data-f="no" data-no="${x.no}" title="Rifiuta" aria-label="Rifiuta ${esc(x.name)}">${I.no}</button><button class="fr-ic yes" data-f="yes" data-no="${x.no}" title="Accetta" aria-label="Accetta ${esc(x.name)}">${I.ok}</button></div>`).join('')
      + list.map((f) => `<button class="fr-r${f.no === sel ? ' on' : ''}${f.fresh ? ' fresh' : ''}" data-f="open" data-no="${f.no}"${f.no === sel ? ' aria-current="true"' : ''}><span class="fr-av${on(f.no) ? ' live' : ''}">${face(f)}</span><span><b>${esc(f.name)}</b><small>${brief(f)}</small></span><time>${shortTime(when(f))}</time></button>`).join('')
      + sent.map((x) => `<div class="fr-r sent" data-no="${x.no}"><span><b>${esc(x.name)}<i>#${x.no}</i></b><small>in attesa di risposta</small></span><button class="fr-ic" data-f="unask" data-no="${x.no}" title="Ritira la richiesta" aria-label="Ritira la richiesta a ${esc(x.name)}">${I.no}</button></div>`).join('');
    if (!put(el, h) || Motion.still) return;
    for (const r of [...el.children].slice(0, 30)) { const y = at.get(r.dataset.no); if (y === undefined) r.animate([{ opacity: 0, transform: 'translateX(-18px)' }, { opacity: 1, transform: 'none' }], { duration: 340, easing: Motion.OUT }); else if (y !== r.offsetTop) r.animate([{ transform: `translateY(${y - r.offsetTop}px)` }, { transform: 'none' }], { duration: 420, easing: Motion.SPRING }); }
  }
  const status = (f) => (invite && invite.no === f.no ? 'Aspetto la risposta…' : on(f.no) ? 'Online' : 'Non è online');
  const key = (m) => m.cid || 'i' + m.id;
  // how: 'open' = appena aperta, 'mine' = ho scritto io, 'old' = arrivati quelli più vecchi
  function paintChat(how) {
    if (!root || !shown) return; const f = F(sel), top = q('.fr-top'), ms = q('.fr-msgs'), c = f && chat(sel); q('.fr-say').hidden = top.hidden = !f;
    if (!f) { ms._no = 0; if (!q('.fr-pick').hidden) q('.fr-pick').hidden = true; put(ms, empty()); return; }
    put(top, `<button class="fr-ic fr-back" data-f="back" title="La tua rete" aria-label="La tua rete">${I.back}</button><span class="fr-av${on(sel) ? ' live' : ''}">${face(f)}</span><span class="fr-who"><b>${esc(f.name)}</b><small>${status(f)}</small></span><button class="fr-duo" data-f="play"${on(sel) || invite ? '' : ' disabled'}>${invite ? 'Annulla' : 'Suona insieme'}</button>`);
    if (ms._no !== sel) { ms._no = sel; ms._h = null; ms.textContent = ''; }
    if (!c.msgs.length) { ms.innerHTML = `<div class="fr-void">${!c.loaded ? (c.off ? `<p>Non riesco a leggere i messaggi</p><button data-f="open" data-no="${sel}">Riprova</button>` : '') : `<b>Scrivi a ${esc(f.name)}</b><p>I messaggi arrivano anche se non è online. I brani passano da PC a PC. Dopo 30 giorni i messaggi si cancellano da soli.</p>`}</div>`; ms._void = 1; return; }
    if (ms._void) { ms.textContent = ''; ms._void = 0; }
    const near = ms.scrollHeight - ms.scrollTop - ms.clientHeight < 90, h0 = ms.scrollHeight, t0 = ms.scrollTop, want = [], fresh = []; let day = 0, prev = null;
    if (!c.more) { let n = c.nodes.get('keep'); if (!n) { n = document.createElement('div'); n.className = 'fr-keep'; n.textContent = 'I messaggi si cancellano da soli dopo 30 giorni'; c.nodes.set('keep', n); } want.push(n); }
    for (const m of c.msgs) {
      const d = day0(m.at); if (d !== day) { day = d; const k = 'd' + d; let n = c.nodes.get(k); if (!n) { n = document.createElement('div'); n.className = 'fr-day'; c.nodes.set(k, n); } n.textContent = dayName(d); want.push(n); prev = null; }
      const near2 = prev && prev.me === m.me && m.at - prev.at < 300e3, S = m.kind === 'track' ? Files.view(m) : null, sig = [m.id, m.st, near2, S && S.sig, f.name].join(); let n = c.nodes.get(key(m));
      if (!n || n._sig !== sig) { const x = bubble(m, f, near2, S); x._sig = sig; if (n) n.replaceWith(x); else fresh.push(x); c.nodes.set(key(m), n = x); } else if (S) Files.ring(n, S);
      want.push(n); prev = m;
    }
    let i = 0; for (const n of want) { if (ms.children[i] !== n) ms.insertBefore(n, ms.children[i] || null); i++; } while (ms.children.length > want.length) ms.lastChild.remove(); const live = new Set(want); for (const [k, n] of c.nodes) if (!live.has(n)) c.nodes.delete(k);
    if (how === 'old') ms.scrollTop = t0 + ms.scrollHeight - h0; else if (how || near) ms.scrollTop = ms.scrollHeight;
    if (Motion.still || how === 'old') return; const L = how === 'open' ? want.slice(-10) : fresh.slice(-6);
    L.forEach((n, j) => n.animate([{ opacity: 0, transform: how === 'open' ? 'translateY(14px)' : `translate(${n.classList.contains('me') ? 26 : -26}px,8px) scale(.94)` }, { opacity: 1, transform: 'none' }], { duration: how === 'open' ? 320 : 420, delay: how === 'open' ? j * 16 : 0, easing: how === 'open' ? Motion.OUT : Motion.SPRING, fill: 'backwards' }));
  }
  function bubble(m, f, glued, S) {
    const e = document.createElement('div'), foot = m.st === 'bad' ? `<button class="fr-re" data-f="again">Non inviato, riprova</button>` : `<time>${m.st === 'go' ? '…' : clock(m.at)}</time>`;
    e.className = `fr-m ${m.kind} ${m.me ? 'me' : 'you'}${glued ? ' glued' : ''}${m.st ? ' ' + m.st : ''}`; e.dataset.k = key(m);
    if (m.kind === 'text') e.innerHTML = `<p></p>`; else if (m.kind === 'track') { e.innerHTML = Files.card(m, S); Files.dress(e, m, S); }
    else if (Lab.msg(m.body.style)) e.append(Lab.bubble(m.body.style, m.me)); else if (m.body.style && m.body.style.night) e.append(Night.bubble(m.body.style, m.me, f));
    else { const box = document.createElement('div'), S2 = typeof Styles !== 'undefined' && Styles.valid(m.body.style); box.className = 'fr-sty'; if (S2) box.append(Styles.bubble(S2, { mine: m.me, from: m.me ? me.no : f.no })); else box.innerHTML = `${I.star}<span>${m.me ? 'La tua Automix Soul' : 'Automix Soul di ' + esc(f.name)}</span>`; e.append(box); }
    if (m.kind === 'text') words(e.firstChild, m.body.text);
    e.insertAdjacentHTML('beforeend', `<span class="fr-ft">${foot}${m.me && m.st !== 'go' ? `<button class="fr-un" data-f="unsend" title="Togli per tutti e due" aria-label="Togli per tutti e due">${I.no}</button>` : ''}</span>`); return e;
  }
  // il testo resta testo; solo gli indirizzi https diventano link
  function words(p, s) { let i = 0; for (const m of s.matchAll(/https:\/\/[^\s<>"']+[^\s<>"'.,;:!?)]/g)) { p.append(s.slice(i, m.index)); const a = document.createElement('a'); a.href = m[0]; a.target = '_blank'; a.rel = 'noopener noreferrer'; a.textContent = m[0].slice(8); p.append(a); i = m.index + m[0].length; } p.append(s.slice(i)); }
  function empty() {
    const star = `<span class="fr-star">${I.star}</span>`;
    if (!able()) return `<div class="fr-void">${star}<b>Gli amici stanno nell'account</b><p>Qui è un'anteprima senza account.</p></div>`;
    if (!linked()) return `<div class="fr-void">${star}<b>Suona con i tuoi amici</b><p>Vi scrivete, vi mandate i brani da PC a PC e aprite il back to back con un clic.</p><button class="primary" data-f="login">Accedi</button></div>`;
    if (!me) return `<div class="fr-void">${down ? '<b>Non riesco a collegarmi</b><p>Controlla la rete.</p><button data-f="retry">Riprova</button>' : ''}</div>`;
    if (!list.length) return `<div class="fr-void">${star}<b class="fr-big">${esc(me.name)}<i>#${me.no}</i></b><p>Questo sei tu. Dallo al tuo socio, oppure scrivi il suo qui a sinistra.</p><button class="primary" data-f="copy">Copia</button></div>`;
    return `<div class="fr-void">${star}<b>Scegli un amico</b></div>`;
  }
  // a destra chi è: l'amico della chat, oppure quello toccato nella rete
  function paintProf() {
    if (!root || !shown) return; const net = !sel && Sky.shown ? Sky.pick : null, f = F(sel || net), el = q('.fr-prof'), side = net !== null ? Sky.panel() : ''; el.classList.toggle('off', !f && !side); root.classList.toggle('pick', net !== null); if (!f) return put(el, side);
    const no = f.no, c = chat(no), w = invite && invite.no === no, has = typeof Styles !== 'undefined'; if (has && !c.styles) { c.styles = []; api('styles', { no }).then((r) => { if (!r || r.status !== 200 || !r.data.styles.length) return; c.styles = r.data.styles; paintProf(); }); }
    const L = has ? c.styles.map((m) => Styles.valid(m.body.style)).filter(Boolean) : [], go = `<button class="${w || net !== null ? '' : 'primary'}" data-f="play" data-no="${no}"${on(no) || w ? '' : ' disabled'}>${w ? 'Annulla' : 'Suona insieme'}</button>`;
    if (put(el, `${net !== null ? `<button class="fr-ic sk-x" data-f="unpick" title="Chiudi" aria-label="Chiudi">${I.no}</button>` : ''}<div class="fr-card"><span class="fr-av big${on(no) ? ' live' : ''}">${face(f)}</span><b>${esc(f.name)}</b><small>${status(f)}</small>${net !== null ? `<button class="primary" data-f="open" data-no="${no}">Scrivi</button>` : ''}${go}</div>${Sky.about(f)}${L.length ? `<h4>Le sue Automix Soul</h4><div class="fr-stys" data-n="${L.map((s) => JSON.stringify(s).length)}"></div>` : ''}<button class="fr-out" data-f="drop" data-no="${no}">Togli dagli amici</button>`)) { const b = el.querySelector('.fr-stys'); if (b) b.append(...L.map((s) => Styles.bubble(s, { mine: false, from: no }))); }
  }

  // ---------- dentro il back to back: chiedere l'amicizia al socio ----------
  const ASK = { new: 'Aggiungi agli amici', ask: 'Accetta l\'amicizia', sent: 'Richiesta mandata' };
  const jamBtn = (u) => { const s = bond(u); return ASK[s] ? `<button class="fr-jam" data-frask="${esc(u)}"${s === 'sent' ? ' disabled' : ''}>${I.add}${ASK[s]}</button>` : ''; };
  const jamIcon = (u) => { const s = bond(u); return s === 'new' || s === 'ask' ? `<button class="fr-ic" data-frask="${esc(u)}" title="${ASK[s]}" aria-label="${ASK[s]}">${I.add}</button>` : ''; };

  function init() {
    build(); told(); if (!able()) return;
    document.addEventListener('click', async (e) => { const b = e.target.closest('[data-frask]'); if (b && !b.disabled) { b.disabled = true; const r = await ask(b.dataset.frask); if (r.bad) { b.disabled = false; toast(r.bad); } return; } if (e.target.closest('[data-frcopy]')) copy(); });
    document.addEventListener('mm:profile', () => { if (!linked()) reset(); else if (Date.now() - lastSync > 4000 || (me && me.name !== (Profile.get().name || 'DJ'))) soon(); });
    document.addEventListener('visibilitychange', () => { if (!document.hidden) seen(); });
    addEventListener('focus', () => { if (linked() && Date.now() - lastSync > 20e3) sync(); });
    setInterval(() => { if (linked() && !document.hidden && Date.now() - lastSync > (down ? 30e3 : shown ? OLD : IDLE)) sync(); }, 15e3);
    if (linked()) sync();
  }
  return { init, show, open, sync, ask, called, avatar: () => Profile.avatar(Profile.get()), noted: (no) => sent.some((x) => x.no === no && x.note), pick: (no) => { open(no); if (sel === no) picking(true); }, sendTrack, sendStyle, sendNight, play, bond, paintProf: () => paintProf(), jamBtn, jamIcon, ranked, face, on, tell, api, chat, F, I, copy, paintChat: () => paintChat(), go: () => (Phone.on ? Phone.go('friends') : $('#viewSeg [data-view=friends]').click()), add: () => { Friends.go(); adding(true); },
    get linked() { return linked(); }, get me() { return me; }, get handle() { return handle(); }, get list() { return list; }, get asks() { return asks; }, get sent() { return sent; }, get sel() { return sel; }, get shown() { return shown; }, get ids() { return (no) => (rooms.get(no) || { ids: [] }).ids; }, get invite() { return invite; } };
})();
window.Friends = Friends;
queueMicrotask(() => { Friends.init(); if (window.__dj) Object.assign(window.__dj, { Friends, Files, SendTo, Near, Sky, DjCard }); });
