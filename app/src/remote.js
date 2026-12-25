// ======================= Telecomando dal telefono + scheda "Collega" =======================
// Inserito da build.js dentro app.js (dopo midi.js e requests.js): vede decks, Automix, lib, compat, toast...
// Il PC apre una stanza con un nome casuale lungo (nel QR). Il telefono apre SITO/t#STANZA, si collega
// (diretto con WebRTC se possibile, altrimenti dal server) e manda comandi; il PC manda lo stato.
// Il profilo DJ è uno solo e sta nell'account. In 'mmProfile' resta una copia locale solo finché non è arrivata al server:
// dirty = salvata da te e ancora da mandare; senza dirty (avatar a caso, vecchie versioni) vince quello dell'account.
const Profile = {
  K: 'mmProfile',
  local() { try { return JSON.parse(localStorage.getItem(this.K) || '{}') || {}; } catch (e) { return {}; } },
  keep(p) { try { p ? localStorage.setItem(this.K, JSON.stringify(p)) : localStorage.removeItem(this.K); } catch (e) { toast('Spazio del browser pieno: profilo non salvato'); } },
  get linked() { return !!(window.MixMafiaLicense && MixMafiaLicense.linked); },
  get() {
    const l = this.local(), name = localStorage.getItem('mm_acc_name') || '', photo = localStorage.getItem('mm_acc_avatar') || '';
    const pick = (k, acc) => (l.dirty && k in l ? l[k] : acc || l[k] || '');
    return { name: pick('name', name).slice(0, 40), photo: pick('photo', photo) };
  },
  // Salva subito qui e poi sull'account. Ritorna 'account' | 'local' (senza account) | 'wait' (server non raggiunto, riprova da solo).
  async save(p) {
    this.keep(Object.assign(this.local(), p, { dirty: true })); this.changed();
    if (!this.linked) return 'local';
    return (await this.sync()) ? 'account' : 'wait';
  },
  busy: 0,
  async sync() {
    const l = this.local(), sent = JSON.stringify(l), d = {};
    if ('name' in l) d.name = l.name;
    if (l.photo) d.avatar = l.photo;
    this.busy++; let ok = false;
    try { ok = await MixMafiaLicense.pushProfile(d); } finally { this.busy--; }
    if (ok && JSON.stringify(this.local()) === sent) { this.keep(null); this.changed(); }
    return ok;
  },
  // dopo ogni lettura dell'account: manda quello che manca, altrimenti l'account ha ragione
  settle() {
    if (this.busy) return;   // invio in corso: ci pensa sync()
    const l = this.local(), accName = localStorage.getItem('mm_acc_name'), accPhoto = localStorage.getItem('mm_acc_avatar');
    if (this.linked) {
      if (!l.photo && !accPhoto) { l.photo = MMAvatars.random(); l.dirty = true; }
      const send = l.dirty || (l.name && !accName) || (l.photo && !accPhoto);
      if (send) { if (!l.dirty) { if (accName) delete l.name; if (accPhoto) delete l.photo; l.dirty = true; } this.keep(l); this.sync(); }
      else if (Object.keys(l).length) this.keep(null);
    } else if (!l.photo) { l.photo = MMAvatars.random(); this.keep(l); }
    this.changed();
  },
  changed() { Connect.render(); window.B2B && B2B.profileChanged(); document.dispatchEvent(new Event('mm:me')); },
  // foto scelta dal computer, quadrata e ridotta a 160 px (JPEG ~8 KB): viaggia nella stanza senza pesare
  choose() {
    return new Promise((done) => {
      const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*';
      inp.onchange = async () => {
        const f = inp.files[0]; if (!f) return done(null);
        try {
          const img = await createImageBitmap(f), S = 160, c = document.createElement('canvas'); c.width = c.height = S;
          const s = Math.min(img.width, img.height), g = c.getContext('2d');
          g.fillStyle = '#14151b'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high';
          g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, S, S);
          done(c.toDataURL('image/jpeg', 0.85));
        } catch (e) { toast('Questa immagine non si apre: prova con un JPG o un PNG'); done(null); }
      };
      inp.click();
    });
  },
  initials(n) { const w = String(n || 'DJ').trim().split(/\s+/); return ((w[0] || 'D')[0] + (w[1] ? w[1][0] : (w[0] || 'J')[1] || '')).toUpperCase(); },
  hue(n) { let h = 0; for (const c of String(n || 'dj')) h = (h * 31 + c.charCodeAt(0)) % 360; return h; },
  avatar(p, cls = '') {
    const n = (p && p.name) || 'DJ';
    if (p && p.photo && /^(data:image\/(jpeg|png|webp);base64,|https:\/\/)/.test(p.photo)) return `<span class="mm-av ${cls}"><img alt="" src="${escapeHtml(p.photo)}"></span>`;
    const h = this.hue(n);
    return `<span class="mm-av ${cls}" style="background:linear-gradient(135deg,hsl(${h} 55% 46%),hsl(${(h + 50) % 360} 60% 34%))">${escapeHtml(this.initials(n))}</span>`;
  },
};

// vista compatta di un brano, uguale per telefono e B2B
function linkTrack(t) {
  if (!t) return null;
  const k = t.a && t.a.key;
  return { id: t.id, title: t.title || '', artist: t.artist || '', bpm: t.a ? +trackBpm(t).toFixed(1) : 0, key: k ? k.camelotNum + k.camelotLetter : '', kc: k ? camColor(k.camelotNum) : '', dur: t.a ? Math.round(t.a.duration || 0) : 0, ok: !!t.a };
}
function linkQrSvg(text, px = 4, margin = 2) {
  const q = qrcode(0, 'M'); q.addData(text); q.make();
  const n = q.getModuleCount(), size = (n + margin * 2) * px;
  let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${(x + margin) * px} ${(y + margin) * px}h${px}v${px}h-${px}z`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
const linkSite = () => { try { const s = localStorage.getItem('mm_site'); if (s) return s.replace(/\/$/, ''); } catch (e) { } return /mixmafia/.test(location.host) ? location.origin : 'https://mixmafia.vercel.app'; };
const LINK_ICONS = {
  phone: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="7" y="2.5" width="10" height="19" rx="2.6"/><path d="M11 18.5h2"/></svg>',
  link: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3-3a4.5 4.5 0 0 0-6.4-6.4l-1 1"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3 3a4.5 4.5 0 0 0 6.4 6.4l1-1"/></svg>',
  b2b: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="8" cy="8" r="3.2"/><circle cx="16.5" cy="9.5" r="2.6"/><path d="M2.5 19.5c.8-3.2 3-5 5.5-5s4.7 1.8 5.5 5"/><path d="M14 15.2c.8-.5 1.6-.7 2.5-.7 2 0 3.7 1.4 4.3 3.9"/></svg>',
};

const Remote = {
  K: { room: 'mm_remote_room', on: 'mm_remote_on' },
  C: null, room: null, phones: [], seen: new Set(), sig: '', lastFull: 0, timer: null, link: 'offline',
  get on() { return !!this.C; },
  url() { return linkSite() + '/t#' + this.room; },
  start(fresh) {
    this.stop(true);
    this.room = (!fresh && localStorage.getItem(this.K.room)) || MMLink.rid(22);
    localStorage.setItem(this.K.room, this.room); localStorage.setItem(this.K.on, '1');
    this.C = MMLink.join({
      topic: 'mmr-' + this.room, role: 'host', hold: true, meta: { dev: 'pc', name: Profile.get().name || 'MixMafia' },
      onPeers: (l) => { 
        const was = this.phones.length; this.phones = l.filter((p) => p.dev === 'phone');
        // l'avviso solo la prima volta: un telefono che va alla home e torna è sempre lo stesso
        for (const p of this.phones) if (!this.seen.has(p.did || p.id)) { this.seen.add(p.did || p.id); toast('Telefono collegato come telecomando'); }
        if (this.phones.length > was) this.push(true); Connect.render();
      },
      onLink: (s) => { this.link = s; if (s === 'direct' || s === 'relay') this.push(true); Connect.render(); },
      onMsg: (ev, p, from) => this.onMsg(ev, p, from),
    });
    clearInterval(this.timer); this.timer = setInterval(() => this.push(false), 250);
    Connect.render();
  },
  stop(keep) {
    if (this.C) { this.C.send('bye', {}); this.C.close(); }
    this.C = null; this.phones = []; clearInterval(this.timer); this.timer = null;
    if (!keep) localStorage.removeItem(this.K.on);
    Connect.render();
  },
  // nuovo QR: chi aveva il vecchio non comanda più
  rotate() { localStorage.removeItem(this.K.room); this.start(true); toast('Nuovo QR: il vecchio non funziona più'); },
  // ---------- stato verso il telefono ----------
  audible(d) { return d.remote ? !!(d.playing && d.air) : !!(d.playing && ((Automix.on && (Automix.lead === d || (Automix.trans && Automix.trans.I === d))) || Levels.S[d.id].v > 4)); },
  deck(d) {
    const t = linkTrack(d.track);
    return { id: d.id, t, pos: d.track ? +d.pos.toFixed(2) : 0, dur: d.buffer ? +d.buffer.duration.toFixed(2) : 0, rate: +d.rate.toFixed(4), bpm: d.a ? +d.effBpm().toFixed(1) : 0, play: d.playing && !Hold.on, air: this.audible(d) };
  },
  // secondi alla partenza vera dello switch: fino alla preparazione, più i beat in cui il vecchio raggiunge il BPM del nuovo (come rampOut)
  goIn(O, p) {
    const at = (b) => O.timeAtPos(O.posOfBeat(b)) - ctx.currentTime, r0 = O.rate;
    if (p.far || p.R <= 0 || Math.abs(p.rO - r0) < 1e-4) return +Math.max(0, at(p.m)).toFixed(1);
    let t = at(Automix.prepBeat(p)); for (let k = 1; k <= p.R; k++) t += O.a.beatLen / (r0 + (p.rO - r0) * k / p.R);
    return +Math.max(0, t).toFixed(1);
  },
  amState() {
    const st = { on: Automix.on, full: $('#amAuto').checked, pace: $('#amPace').value, sw: $('#amSwitch').value, len: $('#amLen').value };
    if (Automix.trans) {
      const tr = Automix.trans, now = ctx.currentTime;
      const k = clamp((now - tr.tStart) / tr.bd, 0, Math.max(1, tr.L));
      st.tr = { o: tr.O.id, i: tr.I.id, style: STYLE_NAMES[tr.style] || '', prog: now < tr.tStart ? 0 : +(tr.L ? k / tr.L : 1).toFixed(3), wait: now < tr.tStart ? +(tr.tStart - now).toFixed(1) : 0, dur: +(tr.bd * tr.L).toFixed(1) };
    } else if (Automix.on && Automix.plan && Automix.lead && Automix.lead.a) {
      const O = Automix.lead, p = Automix.plan;
      st.plan = { o: O.id, next: linkTrack(Automix.to.track), left: Math.max(0, Math.round(O.timeAtPos(O.posOfBeat(Automix.prepBeat(p))) - ctx.currentTime)), style: STYLE_NAMES[p.style] || '', now: p.mode === 'now' };
      // dur: se cade la rete il telefono porta avanti da solo l'animazione
      if (st.plan.now) { st.plan.go = this.goIn(O, p); st.plan.dur = +(p.L * O.a.beatLen / (p.rO || O.rate) || 0).toFixed(1); }
    } else if (Automix.on) { const m = $('#amState .am-msg'); st.msg = m ? m.textContent.slice(0, 140) : ''; }
    st.vote = Votes.state();
    return st;
  },
  state() {
    return { decks: [this.deck(decks.A), this.deck(decks.B)], am: this.amState(), q: Automix.queue.slice(0, 40).map(linkTrack), master: +(+$('#master').value).toFixed(3), lib: Usb.pool().length, name: Profile.get().name };
  },
  push(force) {
    if (!this.C || !this.phones.length || !ctx) return;
    const s = this.state();
    // senza posizione: se cambia qualcosa d'altro manda subito, altrimenti ogni 3 s (il telefono fa scorrere il tempo da solo)
    const sig = JSON.stringify([s.decks.map((d) => [d.t && d.t.id, d.play, d.air, d.rate, d.bpm]), s.am, s.q.map((t) => t.id), s.master]);
    const nowMs = Date.now();
    if (!force && sig === this.sig && nowMs - this.lastFull < 3000) return;
    this.sig = sig; this.lastFull = nowMs;
    this.C.send('state', s);
  },
  // copertina e forma d'onda di un brano, chieste dal telefono una volta sola per brano
  async art(p, from) {
    const t = byId(p.id); if (!t) return;
    const out = { id: p.id, big: !!p.big, img: '', wave: null }, S = p.big ? 240 : 96;
    try {
      const u = await Cover.get(t);
      if (u) {
        const im = await createImageBitmap(await (await fetch(u)).blob()), c = document.createElement('canvas'); c.width = c.height = S;
        const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(im, 0, 0, S, S); im.close(); out.img = c.toDataURL('image/jpeg', 0.8);
      }
    } catch (e) { /* senza copertina il telefono mostra l'asterisco */ }
    const w = p.big && t.a && t.a.wave;
    if (w) {
      const N = 120, n = w.low.length, v = new Array(N).fill(0);
      // media e non picco: un brano compresso con i picchi sarebbe un muro piatto
      for (let i = 0; i < N; i++) { const a = Math.floor(i * n / N), b = Math.max(a + 1, Math.floor((i + 1) * n / N)); let s = 0; for (let f = a; f < b; f++) s += w.low[f] * 0.5 + w.mid[f] * 0.35 + w.high[f] * 0.15; v[i] = s / (b - a); }
      const max = Math.max(...v, 1e-6); out.wave = v.map((x) => Math.round(x / max * 100));
    }
    this.C && this.C.send('art', out, from);
  },
  hello(to) {
    const sw = $$('#amSwitch option').filter((o) => !o.hidden).map((o) => [o.value, o.textContent]);
    this.C.send('hello', { sw, colors: Settings.colors(), name: Profile.get().name, art: 1, now: 1 }, to);
    if (ctx) this.C.send('state', this.state(), to);   // a lui comunque, anche se l'elenco dei telefoni non è ancora aggiornato
  },
  // ---------- comandi dal telefono ----------
  find(q, n = 40) {
    const w = String(q || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/\s+/).filter(Boolean);
    const cur = (Automix.lead && Automix.lead.track) || (decks.A.playing ? decks.A.track : decks.B.playing ? decks.B.track : null);
    let list = Usb.pool();
    if (w.length) list = list.filter((t) => { const s = (t.title + ' ' + t.artist).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''); return w.every((x) => s.includes(x)); });
    else if (cur && cur.a) {
      const used = new Set([...Automix.played, ...Automix.queue.map((t) => t.id), decks.A.track && decks.A.track.id, decks.B.track && decks.B.track.id]);
      const g = Same.group(Same.ids(used)); list = list.filter((t) => t.a && !used.has(t.id) && !g.has(t)).map((t) => ({ t, s: Automix.pairScore(cur, t, 0) })).sort((a, b) => b.s - a.s).map((x) => x.t);
    }
    return list.slice(0, n).map((t) => { const v = linkTrack(t); if (cur && cur.a && t.a) { const c = compat(trackView(cur), trackView(t)); v.fit = Math.round(c.score != null ? c.score * 100 : (c.key.s * 60 + Math.max(0, 1 - c.bpmDiff / 0.25) * 40)); } return v; });
  },
  async onMsg(ev, p, from) {
    if (ev === 'hi') return this.hello(from);
    if (ev === 'find') return this.C.send('found', { q: p.q || '', list: this.find(p.q) }, from);
    if (ev === 'art') return p && this.art(p, from);
    if (ev !== 'cmd' || !p || typeof p.c !== 'string') return;
    let ok = true, msg = '';
    const tr = (id) => byId(id);
    const selSet = (sel, v) => { const el = $(sel); if (!el || ![...el.options].some((o) => o.value === v)) return false; el.value = v; el.dispatchEvent(new Event('change')); return true; };
    try {
      switch (p.c) {
        case 'am': if (p.on) { if (!Automix.on) await Automix.start(); else if (Automix.oneShot) Automix.toggle(); } else Automix.softStop();
          msg = Automix.on ? (Automix.oneShot ? 'Automix si spegne a fine transizione' : 'Automix acceso') : 'Automix spento'; break;
        case 'full': { const ck = $('#amAuto'); ck.checked = !!p.v; ck.dispatchEvent(new Event('change')); msg = p.v ? 'Automix completo' : 'Automix parziale'; break; }
        case 'pace': ok = selSet('#amPace', String(p.v)); break;
        case 'sw': ok = selSet('#amSwitch', String(p.v)); break;
        case 'now':
          if (Automix.on) { if (Automix.trans) { ok = false; msg = 'Transizione già in corso'; } else if (!Automix.plan) { ok = false; msg = 'Sto ancora preparando il prossimo brano'; } else { Automix.mixNow(); msg = 'Switch in arrivo'; } }
          else { ok = false; msg = 'Accendi prima l\'Automix'; }
          break;
        case 'play': { const d = decks[p.d]; if (!d || !d.track) { ok = false; msg = 'Deck vuoto'; break; } resumeAudio(); d.toggle(); msg = `Deck ${d.id}: ${d.playing && !Hold.on ? 'play' : 'pausa'}`; break; }
        case 'load': {
          const d = decks[p.d], t = tr(p.id);
          if (!d || !t) { ok = false; msg = 'Brano non trovato'; break; }
          if (this.audible(d) || (Automix.trans && (Automix.trans.O === d || Automix.trans.I === d))) { ok = false; msg = `Il deck ${d.id} è in onda`; break; }
          if (Automix.on && !Automix.oneShot && Automix.lead === d.other && Same.copy(t, d.other.track)) { ok = false; msg = 'Questa canzone è già in onda'; break; }
          const r = await d.load(t, { force: true });
          if (r === false) { ok = false; msg = 'Non caricato'; break; }
          if (Automix.on && !Automix.trans && Automix.lead === d.other) await Automix.prepareNext(t);
          msg = `Caricato su ${d.id}: ${t.title}`; break;
        }
        case 'vote': ok = Votes.answer(p.n, p.v); if (!ok) msg = 'Troppo tardi per questo switch: lo trovi nello storico sul computer'; break;
        case 'qadd': { const t = tr(p.id); if (!t) { ok = false; break; } ok = Automix.add(t) !== false; msg = ok ? 'In coda: ' + t.title : 'Questa canzone c\'è già'; break; }
        case 'qnext': {
          const t = tr(p.id); if (!t) { ok = false; break; }
          if (Automix.on && !Automix.trans && Automix.lead && Same.copy(t, Automix.lead.track)) { ok = false; msg = 'Questa canzone è già in onda'; break; }
          SetPath.own([t]); Automix.queue = Automix.queue.filter((x) => !Same.copy(x, t)); Automix.queue.unshift(t); Analyzer.bump(t); Automix.renderQueue();
          // se l'Automix ha già preparato un altro brano sul deck libero, lo sostituisce (se non sta già mixando)
          if (Automix.on && !Automix.trans && Automix.lead && !Jam.on && Automix.lead.other.track !== t && !Automix.lead.other.playing) { Automix.queue.shift(); await Automix.prepareNext(t); }
          msg = 'Prossimo: ' + t.title; break;
        }
        case 'qrm': { const i = Automix.queue.findIndex((x) => x.id === p.id); if (i >= 0) Automix.remove(i); break; }
        case 'qmove': {
          const i = Automix.queue.findIndex((x) => x.id === p.id); if (i < 0) { ok = false; break; }
          Automix.moveTo(i, clamp(p.to | 0, 0, Automix.queue.length - 1)); break;
        }
        case 'master': { const v = clamp(+p.v || 0, 0, 1); const el = $('#master'); el.value = v; el.oninput({ target: el }); rangeFills(); break; }
        default: ok = false; msg = 'Comando sconosciuto';
      }
    } catch (e) { ok = false; msg = 'Errore: ' + (e.message || e); }
    if (p.rid) this.C.send('ack', { rid: p.rid, ok, msg }, from);
    this.push(true);
  },
  bigQr() {
    const ov = document.createElement('div'); ov.className = 'overlay rq-big';
    ov.innerHTML = `<div class="rq-bigbox"><div class="rq-bigt">Telecomando</div><div class="rq-bigqr">${linkQrSvg(this.url(), 10, 2)}</div><div class="hint">Inquadra con la fotocamera del telefono. Tocca per chiudere.</div></div>`;
    const close = () => { ov.remove(); document.removeEventListener('keydown', esc, true); };
    const esc = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    ov.onclick = close; document.addEventListener('keydown', esc, true); document.body.appendChild(ov);
  },
  html() {
    if (!this.on) return `<div class="cn-sec"><div class="hint">Inquadri un QR e il telefono diventa il telecomando di questo set: Automix, switch, coda e brani nei deck. Comodo se ti allontani dalla console.</div>
      <button class="primary" data-cn="rOn">Attiva il telecomando</button></div>`;
    const st = { direct: ['ok', 'Diretto'], relay: ['ok2', 'Via internet'], connecting: ['wait', 'Mi collego…'], offline: ['bad', 'Senza rete'] };
    const ph = this.phones.length ? this.phones.map((p) => { const s = p.direct ? st.direct : st.relay; return `<div class="cn-peer"><span class="cn-dot ${s[0]}"></span>${LINK_ICONS.phone}<span class="grow">${escapeHtml(p.name || 'Telefono')}</span><span class="hint">${s[1]}</span></div>`; }).join('')
      : `<div class="cn-peer muted"><span class="cn-dot ${st[this.link] ? st[this.link][0] : 'wait'}"></span><span class="grow">${this.link === 'offline' ? 'Senza connessione: riprovo da solo' : 'In attesa del telefono'}</span></div>`;
    return `<div class="cn-sec"><div class="cn-qrrow"><div class="rq-qr cn-qr" data-cn="rBig" title="Mostra il QR in grande">${linkQrSvg(this.url(), 3, 2)}</div>
      <div class="cn-qrtxt"><div class="hint">Inquadra il QR con il telefono. Non serve installare niente.</div>${ph}</div></div>
      <div class="rq-btns"><button data-cn="rCopy">Copia link</button><button data-cn="rNew" title="Il vecchio QR smette di funzionare">Nuovo QR</button><button data-cn="rOff">Spegni</button></div></div>`;
  },
  async click(a) {
    if (a === 'rOn') this.start(false);
    else if (a === 'rOff') this.stop(false);
    else if (a === 'rNew') this.rotate();
    else if (a === 'rBig') this.bigQr();
    else if (a === 'rCopy') { try { await navigator.clipboard.writeText(this.url()); toast('Link copiato'); } catch (e) { toast(this.url(), 6000); } }
  },
  init() { if (localStorage.getItem(this.K.on) && localStorage.getItem(this.K.room)) this.start(false); },
};

// ---------- scheda "Collega": profilo DJ, telecomando, B2B ----------
const Connect = {
  body: null, btn: null,
  init() {
    const tabs = $('.sidepanel .tabs'); if (!tabs) return;
    this.btn = document.createElement('button'); this.btn.dataset.tab = 'connect'; this.btn.title = 'Collega: console MIDI, telecomando e B2B';
    this.btn.innerHTML = LINK_ICONS.link + '<span class="tl">Collega</span><i class="cn-badge" hidden></i>';
    tabs.insertBefore(this.btn, tabs.querySelector('[data-tab="info"]'));
    this.body = document.createElement('div'); this.body.className = 'tabbody'; this.body.id = 'tab-connect'; this.body.hidden = true;
    $('#tab-mashup').after(this.body);
    this.btn.onclick = () => { showTab('connect'); this.render(); };
    this.shell();
    this.body.addEventListener('click', (e) => {
      const b = e.target.closest('[data-cn]'); if (!b) return;
      const a = b.dataset.cn;
      if (a === 'prof') return Settings.open('account');
      if (a[0] === 'r') return Remote.click(a);
      if (window.B2B) B2B.click(a, b);
    });
    this.body.addEventListener('change', (e) => { if (e.target.id === 'cnName') Profile.save({ name: e.target.value.trim().slice(0, 40) }); });
    this.body.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && e.target.closest('[data-cn="bCopy"]')) { e.preventDefault(); if (window.B2B) B2B.click('bCopy', e.target); return; }
      if (e.key === 'Enter' && e.target.id === 'cnName') e.target.blur();
      if (e.key === 'Enter' && e.target.id === 'bbCode') { e.target.blur(); B2B.click('bJoin'); }
      if (e.key === 'Escape' && ConsoleUI.cancel()) { e.stopPropagation(); return; }
      if (!e.target.closest('.cn-midi')) e.stopPropagation(); // dalla console i tasti dei deck funzionano sempre
    });
  },
  // ---------- tre sezioni richiudibili ----------
  // Restano aperte o chiuse come le hai lasciate. Il contenuto lo danno Remote.html(), B2B.html() e ConsoleUI; qui sta la testata, con lo stato leggibile anche da chiusa.
  get FOLDS() { return [['midi', 'Console MIDI', 'Collega e configura la tua console'], ['remote', 'Telecomando', 'Comanda il set dal telefono'], ['b2b', 'B2B', Phone.on ? 'Suonate in due, ognuno dal suo dispositivo' : 'Suonate in due, ognuno dal suo PC']]; },
  shell() {
    const ic = { remote: LINK_ICONS.phone, b2b: LINK_ICONS.b2b, midi: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3"/><circle cx="7.5" cy="11" r="2.4"/><circle cx="16.5" cy="11" r="2.4"/><path d="M12 9v5M6.5 16h2M15.5 16h2"/></svg>' };
    let was = {}; try { was = JSON.parse(localStorage.getItem('mmFolds')) || {}; } catch (e) { }
    this.body.innerHTML = this.FOLDS.map(([k, t]) => `<details class="cn-fold cn-${k}" data-fold="${k}" ${was[k] ? 'open' : ''}><summary>${ic[k]}<span class="cn-ht"><b>${t}</b><small></small></span></summary>${k === 'b2b' ? '<div class="cn-me"></div>' : ''}<div class="cn-in"></div></details>`).join('');
    this.in('midi').append($('#midiPanel'));
    for (const d of this.body.querySelectorAll('.cn-fold')) {
      d.firstElementChild.addEventListener('click', (e) => { e.preventDefault(); this.fold(d, !d.open); });
      d.addEventListener('toggle', () => { const o = {}; for (const x of this.body.querySelectorAll('.cn-fold')) o[x.dataset.fold] = x.open ? 1 : 0; localStorage.setItem('mmFolds', JSON.stringify(o)); });
    }
  },
  in(k) { return this.body.querySelector(`.cn-fold[data-fold="${k}"]>.cn-in`); },
  // apre o chiude: le sezioni sotto scivolano al loro posto (solo transform, niente altezze animate)
  fold(d, open) {
    const next = []; for (let x = d.nextElementSibling; x; x = x.nextElementSibling) next.push(x); const y0 = next.map((x) => x.getBoundingClientRect().top);
    d.open = open; if (open && d.dataset.fold === 'midi') Midi.renderPanel();
    const r = d.getBoundingClientRect(), b = this.body.getBoundingClientRect(); if (open && r.bottom > b.bottom) this.body.scrollTop += Math.min(r.bottom - b.bottom, r.top - b.top);
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (open) { d.classList.add('opening'); setTimeout(() => d.classList.remove('opening'), 360); }
    next.forEach((x, i) => { const dy = y0[i] - x.getBoundingClientRect().top; if (dy) x.animate([{ transform: `translateY(${dy}px)` }, { transform: 'none' }], { duration: 340, easing: 'cubic-bezier(.16,1,.3,1)' }); });
  },
  // configurazione guidata: finché dura la scheda è tutta sua
  focus(on) { if (!this.body || this.body.classList.contains('cn-focus') === on) return; this.body.classList.toggle('cn-focus', on); if (on) { this.in('midi').parentElement.open = true; this.body.scrollTop = 0; } },
  // riga di stato di ogni sezione: [pallino, scritta]; senza niente da dire resta la descrizione
  state(k) {
    if (k === 'midi') return ConsoleUI.summary();
    if (k === 'remote') { const n = Remote.phones.length; return !Remote.on ? null : Remote.link === 'offline' ? ['bad', 'Senza rete'] : n ? ['ok', n > 1 ? n + ' telefoni collegati' : Remote.phones[0].name || 'Telefono collegato'] : ['wait', 'In attesa del telefono']; }
    if (!window.B2B || !B2B.active) return null; const p = B2B.state.partner; return [p ? 'ok' : 'wait', B2B.summary || (p ? 'Con ' + p.name : 'In attesa del socio')];
  },
  heads() {
    for (const [k, , desc] of this.FOLDS) { const s = this.state(k), e = this.in(k).parentElement.querySelector('summary small'), h = s ? `<i class="cn-dot ${s[0]}"></i>${escapeHtml(s[1])}` : escapeHtml(desc); if (e._h !== h) { e._h = h; e.innerHTML = h; e.className = s ? '' : 'idle'; } }
  },
  // riscrive una sezione solo se è cambiata, e mai mentre ci stai scrivendo
  put(el, h, always) { const a = document.activeElement; if (a && a.tagName === 'INPUT' && el.contains(a)) return; if (!always && el._h === h) return; el._h = h; el.innerHTML = h; },
  // aperta la jam, i due DJ salgono in cima alla scheda: con lo schermo basso restavano tagliati a metà
  toDuo() {
    const d = this.body.querySelector('.bb-duo'), was = this.duo; this.duo = !!d; if (!d || was) return;
    this.body.scrollTo({ top: this.body.scrollTop + d.getBoundingClientRect().top - this.body.getBoundingClientRect().top, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  },
  visible() { return this.body && !this.body.hidden; },
  render() {
    if (!this.body) return;
    const on = Remote.on || (window.B2B && B2B.active);
    if (this.btn) { const bd = this.btn.querySelector('.cn-badge'); bd.hidden = !on; }
    if (!this.visible()) return;
    const p = Profile.get(); this.heads();
    this.put(this.body.querySelector('.cn-me'), `<div class="cn-prof"><button class="cn-avbtn" data-cn="prof" title="Modifica il profilo" aria-label="Modifica il profilo">${Profile.avatar(p, 'lg')}</button><div class="cn-pinfo"><input id="cnName" maxlength="40" placeholder="Il tuo nome da DJ" value="${escapeHtml(p.name)}"><button class="ghost cn-photo" data-cn="prof">Modifica</button></div></div>`);
    this.put(this.in('remote'), Remote.html());
    if (window.B2B) this.put(this.in('b2b'), B2B.html(), B2B.active), this.toDuo(); // la coda della jam si ridisegna anche da sola (b2b.js): qui va sempre riscritta
  },
};

queueMicrotask(() => {
  Connect.init(); Remote.init();
  document.addEventListener('mm:profile', () => Profile.settle()); Profile.settle();
  if (window.__dj) Object.assign(window.__dj, { Remote, Connect, Profile });
});
