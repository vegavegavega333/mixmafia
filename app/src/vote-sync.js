// ---------- Voti agli switch: copia nell'account ----------
// Serve a due cose: ritrovare i propri voti (e quindi il proprio stile, taste.js) su un altro computer, e far vedere a chi lavora sull'Automix
// quali switch piacciono. Vale per ogni account collegato, tranne chi la spegne in Impostazioni, Account: allora il server cancella la copia.
// Prima di mandare qualcosa si avvisa una volta (note). Si mandano solo i voti nuovi, cambiati o tolti: senza rete si recupera alla prossima occasione.
// Il voto vero resta quello sul PC: se il server non risponde non cambia niente per chi suona.
const VoteSync = {
  K: 'mm_votes_sent', OK: 'mm_votes_ok', V: 2, WAIT: 4000, MAX: 80, SIZE: 80000, ROW: 12000, busy: false, _t: 0,
  // null = niente account, server irraggiungibile o versione senza voti
  get lic() { const L = window.MixMafiaLicense; return L && L.linked && L.votes != null ? L : null; },
  get on() { return !!this.lic && this.lic.votes; },
  user() { const L = window.MixMafiaLicense, s = L && L.state.license; return (s && s.sub) || ''; },
  // di chi è un voto, se sullo stesso computer entrano due account: ognuno impara dai suoi. Senza segno = dato prima di collegarsi, lo prende il primo
  tag() { return this.user().slice(0, 8); },
  mine(r) { const t = this.tag(); return !r.u || !t || r.u === t; },
  // m = "a\nb" -> data del voto già arrivato, x = tolti e non ancora detti, since = fin dove si è letto dal server
  sent(u) {
    let o = null; try { o = JSON.parse(localStorage.getItem(this.K)); } catch (e) { }
    return o && o.u === u && o.v === this.V && o.m && o.x ? o : { u, v: this.V, m: {}, x: {}, since: '' };
  },
  keep(o) { try { localStorage.setItem(this.K, JSON.stringify(o)); } catch (e) { } },
  // tolto dal DJ: si segna subito, perché tra i voti non c'è più. Un voto che manca e basta (dati persi) non cancella la copia
  gone(a, b) { const u = this.user(); if (!u) return; const o = this.sent(u), k = a + '\n' + b; if (!o.m[k]) return; o.x[k] = Date.now(); this.keep(o); },
  soon(ms = this.WAIT) { if (!this.on) return; clearTimeout(this._t); this._t = setTimeout(() => this.run(), ms); },
  // titolo, artista, BPM e com'erano fatti gli switch: dallo storico, che li ha anche per i pollici giù
  past() {
    const T = new Map(), H = new Map();
    for (const s of SetHistory.data) s.items.forEach((y, i) => {
      if (y.key) T.set(Votes.id(y.key), { t: y.title, ar: y.artist, bpm: y.bpm, k: y.tone });
      const p = SetHistory.pair(s, i); if (p && p.how) H.set([Votes.id(p.a.key), Votes.id(p.b.key), p.how.style].join('\n'), p.how);
    });
    return { T, H };
  },
  row(a, b, r, P) {
    const how = {}; for (const st of Object.keys(r.s)) { const h = r.how && r.how.style === st ? r.how : P.H.get([a, b, st].join('\n')); if (h) how[st] = h; }
    const o = { s: r.s, f: r.f, note: r.note, how, a: P.T.get(a), b: P.T.get(b) };
    if (r.log) o.log = r.log.slice(); const big = () => JSON.stringify(o).length > this.ROW; while (o.log && o.log.length > 6 && big()) o.log.shift(); // troppi: partono i più recenti
    if (big()) o.how = {}; // un piano fuori misura non deve fermare gli altri voti
    return { a, b, at: r.at || 1, r: o };
  },
  todo(o) {
    const L = [], P = this.past(), t = this.tag(); let own = false; Taste.list(); // completa le situazioni che mancano
    for (const [a, m] of Votes.from) for (const [b, r] of m) if (this.mine(r)) { if (!r.u) { r.u = t; own = true; } if (o.m[a + '\n' + b] !== (r.at || 1)) L.push(this.row(a, b, r, P)); }
    if (own) Votes.save();
    for (const k of Object.keys(o.x)) { const [a, b] = k.split('\n'); if (!Votes.get(a, b)) L.push({ a, b, at: o.x[k], r: null }); }
    return L;
  },
  // voti dati su un altro computer: vince il più recente. Quelli tolti altrove qui restano: meglio un voto in più che perderli tutti per un errore
  list(r, at) { // quello che arriva dal server, ripulito
    const L = Array.isArray(r.log) ? r.log.filter((x) => x && (x.st === '' || fxById(x.st)) && Math.abs(x.v) === 1 && x.at > 0).slice(-Votes.LOG).map((x) => { const e = { st: x.st, v: x.v, at: +x.at }, t = typeof x.n === 'string' && VoteUI.text(x.n); if (t) e.n = t; if (x.h && typeof x.h === 'object') e.h = Backup.clean(x.h); return e; }) : undefined;
    return { s: r.s, at, note: r.note, log: L };
  },
  async pull(L, u) {
    let from = 0, since = this.sent(u).since, last = since;
    for (;;) {
      const d = await L.askVotes({ get: true, since, from }); if (!d || !Array.isArray(d.votes) || this.user() !== u) return false;
      const o = this.sent(u); let n = 0;
      for (const v of d.votes) {
        const r = v && v.r, at = v && +v.at; if (!r || !r.s || !(at > 0) || typeof v.a !== 'string' || typeof v.b !== 'string') continue;
        const k = v.a + '\n' + v.b, mine = Votes.get(v.a, v.b); if (o.x[k]) continue; if (mine && (mine.at || 1) >= at) { if (r.log && mine.at !== at) { const c = this.list(r, at); Votes.join(mine, c); for (const st of Object.keys(mine.s)) Votes.tell(mine, st); n++; } if (mine.at === at) o.m[k] = at; continue; }
        const s = {}; for (const st of Object.keys(r.s)) if ((st === '' || fxById(st)) && Math.abs(r.s[st]) === 1) s[st] = r.s[st]; if (!Object.keys(s).length) continue;
        const how = r.how || {}, up = Object.keys(s).find((st) => s[st] > 0 && how[st] && how[st].style === st), q = { s, how: up ? Backup.clean(how[up]) : null, at, u: this.tag(), f: {} };
        for (const st of Object.keys(s)) { const f = Taste.feat(r.f && r.f[st] ? { diff: r.f[st].d, g: r.f[st].g } : how[st]); if (f) q.f[st] = Backup.clean(f); }
        for (const st of Object.keys(s)) { const t = r.note && typeof r.note[st] === 'string' && VoteUI.text(r.note[st]); if (t) Votes.jot(q, st, t); }
        q.log = this.list(r, at).log; if (!q.log) delete q.log; if (q.log || mine) Votes.join(q, mine); if (q.log) for (const st of Object.keys(s)) Votes.tell(q, st); // i voti dati qui non si perdono
        Votes.put(v.a, v.b, q); o.m[k] = at; n++;
      }
      if (d.votes.length) last = d.last || last; if (n) { Votes.save(); SetMemory.render(); }
      if (d.more) { this.keep(o); from += d.votes.length; continue; }
      o.since = last; this.keep(o); return true;
    }
  },
  async run() {
    const L = this.lic, u = this.user(); if (!this.on || !u || this.busy) return; this.busy = true;
    try {
      await Votes.ready; if (localStorage.getItem(this.OK) !== u) { this.note(); return; }
      if (this._got !== u) { if (!await this.pull(L, u)) return; this._got = u; } // una volta per apertura
      const all = this.todo(this.sent(u));
      while (all.length) {
        const part = []; let n = 0; while (all.length && part.length < this.MAX) { const s = new Blob([JSON.stringify(all[0])]).size; if (part.length && n + s > this.SIZE) break; n += s; part.push(all.shift()); }
        if (!this.on || !((await L.askVotes({ votes: part })) || {}).ok || this.user() !== u) return;
        const o = this.sent(u); for (const v of part) { const k = v.a + '\n' + v.b; if (v.r) { o.m[k] = v.at; delete o.x[k]; } else if (o.x[k] === v.at) { delete o.m[k]; delete o.x[k]; } } // si rilegge: nel frattempo il DJ può aver tolto un voto
        this.keep(o);
      }
    } finally { this.busy = false; this.paint(); }
  },
  // acceso o spento, per tutto l'account. Spento: la copia sul server si cancella, i voti sul PC restano
  async set(on) {
    const L = this.lic, u = this.user(); if (!L || !u) return false;
    const d = await L.askVotes({ on }); if (!d || !d.ok) return false;
    if (!on) { clearTimeout(this._t); localStorage.removeItem(this.K); } this._got = null;
    localStorage.setItem(this.OK, u); this.hush(); if (on) this.soon(300); return true;
  },

  // ---------- avviso, una volta per account ----------
  // Non copre niente e non ferma la musica. Compare solo se c'è almeno un voto, e mai durante uno switch. Finché non si risponde non parte niente
  note() {
    if (this.el || !Votes.from.size || $('#toast') === null) return; if (Automix.trans) return this.soon(5000);
    const el = this.el = document.createElement('div'); el.className = 'vs-note'; el.setAttribute('role', 'status');
    el.innerHTML = `<b>L'Automix impara dai tuoi voti</b><p>Una copia va nel tuo account: titoli, nomi dei file, com'era lo switch e le note che scrivi, mai la musica. Così ti segue su ogni computer e ci aiuta a migliorare gli switch. Si spegne in Impostazioni, Account.</p><div><button class="ghost" data-n="0">Non inviare</button><button class="primary" data-n="1">Va bene</button></div>`;
    el.onclick = async (e) => {
      const b = e.target.closest('[data-n]'); if (!b) return;
      if (b.dataset.n === '1') { localStorage.setItem(this.OK, this.user()); this.hush(); return this.soon(300); }
      b.disabled = true; if (!await this.set(false)) { b.disabled = false; toast('Server non raggiungibile, riprova'); } else this.paint();
    };
    document.body.append(el);
    if (!VoteUI.still) el.animate([{ opacity: 0, transform: 'translate(-50%,18px)' }, { opacity: 1, transform: 'translate(-50%,0)' }], { duration: 420, easing: VoteUI.OUT });
  },
  hush() { const el = this.el; if (!el) return; this.el = null; if (VoteUI.still) return el.remove(); el.style.pointerEvents = 'none'; el.animate([{ opacity: 1, transform: 'translate(-50%,0)' }, { opacity: 0, transform: 'translate(-50%,14px)' }], { duration: 200, easing: 'ease-in', fill: 'both' }).onfinish = () => el.remove(); },

  // riga nelle Impostazioni, sezione Account
  text() { const u = this.user(), n = u ? Object.keys(this.sent(u).m).length : 0; return !this.on ? 'Spenta' : n === 1 ? '1 voto' : n + ' voti'; },
  paint() { if ($('#settings').hidden || Settings.sec !== 'account') return; const e = $('#stVotes'), c = $('#stVoteOn'); if (e) VoteUI.swap(e, this.text()); if (c) c.checked = this.on; },
};
document.addEventListener('mm:plan', () => { Taste._t = null; if (VoteSync.on) return VoteSync.soon(1500); VoteSync.hush(); if (VoteSync.lic) { localStorage.removeItem(VoteSync.K); VoteSync._got = null; } }); // spenta, magari da un altro computer: riaccendendola si rimanda tutto
