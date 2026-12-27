// ======================= Collegamento tra dispositivi (telecomando e B2B) =======================
// Un "canale" è una stanza: il server Supabase Realtime (broadcast + presence) fa solo da punto d'incontro.
// Appena possibile i dispositivi si parlano diretti con WebRTC (stessa rete o hotspot: pochi ms),
// altrimenti i messaggi passano dal server. Funziona sia dentro l'app sia nella pagina del telefono (/t).
// Test: localStorage.mm_rt = 'ws://127.0.0.1:PORT/socket' usa un server finto (app/test/fake_rt.mjs).
(function () {
  const RT_URL = 'wss://tvqrqhqhebqvltjiulwx.supabase.co/realtime/v1/websocket';
  // chiave pubblica "anon" del progetto: è fatta per stare nel client (le stanze sono protette dal nome casuale)
  const ANON = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR2cXJxaHFoZWJxdmx0aml1bHd4Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3OTc3ODE5MTgsImV4cCI6MjExMzM1NzkxOH0.lnOayjvFmosCrMHmL1_S9Sz_p-Kso0tvpDEgnDIDILw';
  const ICE = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun.cloudflare.com:3478' }];
  const now = () => performance.timeOrigin + performance.now();
  const rid = (n = 16) => { const b = new Uint8Array(n); crypto.getRandomValues(b); return Array.from(b, (x) => 'abcdefghijkmnpqrstuvwxyz23456789'[x & 31]).join(''); };

  // ---------- socket condiviso (protocollo Phoenix di Supabase Realtime) ----------
  let ws = null, wsOpen = false, ref = 1, hb = null, retry = 0, retryT = null, heard = 0, asked = 0, bornAt = 0, beatAt = 0;
  const chans = new Set();
  function rtUrl() {
    let u = RT_URL; try { u = localStorage.getItem('mm_rt') || RT_URL; } catch (e) { }
    return u + (u.includes('?') ? '&' : '?') + 'apikey=' + ANON + '&vsn=1.0.0';
  }
  function raw(m) { if (ws && wsOpen && ws.readyState === 1) { ws.send(JSON.stringify(m)); return true; } return false; }
  // chiede al server se c'è ancora. Un telefono che si addormenta può lasciare un collegamento "aperto" ma morto, che da solo non si chiude mai
  function beat() { asked = Date.now(); raw({ topic: 'phoenix', event: 'heartbeat', payload: {}, ref: String(ref++) }); }
  // butta il collegamento morto senza aspettare che se ne accorga il sistema, e ne apre subito un altro
  function renew() {
    const w = ws; ws = null; wsOpen = false; clearInterval(hb); clearTimeout(retryT); retry = 0;
    if (w) { w.onopen = w.onmessage = w.onclose = w.onerror = null; try { w.close(); } catch (e) { } for (const c of chans) c._down(); }
    if (chans.size) sock();
  }
  // Rete caduta senza avviso (il Wi-Fi che cade, il router che riparte): il collegamento resta "aperto" ma muto. Con qualcuno in stanza
  // si chiede ogni 3 s e dopo 6 s senza risposta se ne apre un altro; da soli basta ogni 25 s.
  function pulse() {
    const t = Date.now(), late = t - beatAt > 9000, busy = Array.from(chans).some((c) => c.peers.size && !c.opts.calm); beatAt = t;
    if (heard < asked) {
      if (t - asked < 5500) return;
      if (!late) return renew();
      // il computer era fermo o la pagina dormiva: la risposta può essere già arrivata e non ancora letta
      const w = ws; setTimeout(() => { if (ws === w && heard < asked) renew(); }, 1000); return;
    }
    if (t - asked >= (busy ? 2500 : 24000)) beat();
  }
  // la pagina è tornata davanti (o è tornata la rete): se il server non risponde entro un secondo si ricomincia da capo
  function check() {
    if (!chans.size) return;
    if (!ws || ws.readyState > 1) return renew();
    if (ws.readyState === 0) { if (Date.now() - bornAt > 3000) renew(); return; }
    const w = ws, t = Date.now(); beat();
    for (const c of chans) if (c.wake) c.wake();
    setTimeout(() => { if (ws === w && heard < t) renew(); }, 1000);
  }
  function sock() {
    if (ws) return;
    clearTimeout(retryT); bornAt = Date.now();
    let w; try { w = ws = new WebSocket(rtUrl()); } catch (e) { return later(); }
    // senza rete vera un tentativo può restare appeso per minuti: dopo 7 s si riprova
    setTimeout(() => { if (ws !== w || w.readyState !== 0) return; w.onopen = w.onmessage = w.onclose = w.onerror = null; try { w.close(); } catch (e) { } ws = null; later(); }, 7000);
    w.onopen = () => {
      if (ws !== w) return;
      wsOpen = true; retry = 0; asked = 0; heard = Date.now();
      beatAt = heard; clearInterval(hb); hb = setInterval(pulse, 3000);
      for (const c of chans) c._join();
    };
    ws.onmessage = (e) => { heard = Date.now(); let m; try { m = JSON.parse(e.data); } catch (x) { return; } for (const c of chans) if (c.topic === m.topic) c._in(m); };
    ws.onclose = () => { wsOpen = false; ws = null; clearInterval(hb); for (const c of chans) c._down(); if (chans.size) later(); };
    ws.onerror = () => { };
  }
  function later() { clearTimeout(retryT); const ms = Math.min(5000, 700 * Math.pow(1.7, retry++)); retryT = setTimeout(sock, ms); }
  addEventListener('online', check);
  // il telefono passa dal Wi-Fi alla rete mobile (o il contrario) senza restare mai "senza rete": i collegamenti vecchi però sono morti
  const net = window.navigator && navigator.connection; let kind = net && net.type;
  if (net && net.addEventListener) net.addEventListener('change', () => { if (net.type === kind) return; kind = net.type; if (kind !== 'none') check(); });
  addEventListener('pageshow', (e) => { if (e.persisted) check(); });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) check(); });

  // ---------- file su più strade ----------
  // Un collegamento solo rallenta a ogni pacchetto perso: su 4G o Wi-Fi debole un brano ci mette minuti. I file viaggiano quindi su quattro
  // collegamenti insieme: ogni pezzo parte da quello più libero con davanti il suo numero, e chi riceve li rimette in fila.
  // Da fuori si usa come un canale solo; se una strada si rompe a metà si rifà tutto, e chi spediva riprende da dove era arrivato.
  const LEGS = 4;
  class Fan extends EventTarget {
    constructor(main, got) { super(); this.legs = []; this.got = got; this.out = 0; this.next = 0; this.early = new Map(); this.low = 0; this.win = 524288; this.add(main); }   // win: quanto se ne può tenere in viaggio, tutto insieme
    add(dc) {
      this.legs.push(dc); dc.binaryType = 'arraybuffer'; dc.bufferedAmountLowThreshold = this.low / LEGS;
      dc.addEventListener('bufferedamountlow', () => { if (this.bufferedAmount <= this.low) this.dispatchEvent(new Event('bufferedamountlow')); });
      dc.addEventListener('close', () => this.dispatchEvent(new Event('close')));
      dc.onmessage = (e) => {
        const d = e.data; let n, v; if (typeof d === 'string') { const i = d.indexOf('|'); n = +d.slice(0, i); v = d.slice(i + 1); } else { if (d.byteLength < 4) return; n = new DataView(d).getUint32(0); v = d.slice(4); }
        if (!(n >= this.next) || this.early.size > 4096) return; this.early.set(n, v);
        while (this.early.has(this.next)) { const w = this.early.get(this.next); this.early.delete(this.next++); this.got(w); }
      };
    }
    get readyState() { return this.legs.every((l) => l.readyState === 'open' || l.readyState === 'connecting') ? this.legs[0].readyState : 'closed'; }
    get bufferedAmount() { return this.legs.reduce((s, l) => s + l.bufferedAmount, 0); }
    set bufferedAmountLowThreshold(n) { this.low = n; for (const l of this.legs) l.bufferedAmountLowThreshold = n / LEGS; }
    send(d) {
      const L = this.legs.filter((l) => l.readyState === 'open'), to = L.reduce((a, b) => (b.bufferedAmount < a.bufferedAmount || b.bufferedAmount === a.bufferedAmount && (b._at || 0) < (a._at || 0) ? b : a)), n = this.out++; to._at = n + 1;
      if (typeof d === 'string') return to.send(n + '|' + d);
      const u = d instanceof ArrayBuffer ? new Uint8Array(d) : d, x = new Uint8Array(u.length + 4); new DataView(x.buffer).setUint32(0, n); x.set(u, 4); to.send(x);
    }
  }

  // ---------- stanza ----------
  // opts: { topic, role: 'host'|'guest'|'phone', meta, onMsg(ev, data, fromId), onPeers(list), onLink(state), p2p,
  //         bulk(data) = arrivi dal secondo canale diretto, quello dei file (B2B: C.bulk(id) lo dà per spedire),
  //         calm: true = stanza in cui basta sapere chi c'è (amici): non fa controllare il server ogni 3 s,
  //         hold: true = chi esce dal server ma ha ancora il collegamento diretto aperto resta in stanza (telecomando) }
  function join(opts) {
    const me = opts.id || rid(10);
    const C = {
      topic: 'realtime:' + opts.topic, id: me, joined: false, peers: new Map(), pcs: new Map(), opts,
      state: 'connecting', q: [],
      _join() {
        this.jref = String(ref++);
        raw({ topic: this.topic, event: 'phx_join', join_ref: this.jref, ref: this.jref, access_token: ANON,
          payload: { config: { broadcast: { self: false, ack: false }, presence: { key: me }, private: false }, access_token: ANON } });
      },
      refs: new Map(),   // presenze aperte di ogni peer: chi torna in fretta ne ha due per un attimo, la vecchia esce dopo
      _down() { this.joined = false; this._set(); },
      _in(m) {
        const p = m.payload || {};
        if (m.event === 'phx_reply' && m.ref === this.jref) {
          if (p.status === 'ok') { this.joined = true; this._track(); this._set(); const q = this.q.filter((x) => Date.now() - x.t < 8000); this.q = []; for (const x of q) raw({ topic: this.topic, event: 'broadcast', ref: String(ref++), join_ref: this.jref, payload: { type: 'broadcast', event: 'm', payload: x.e } }); } else { this.err = (p.response && (p.response.reason || p.response.message)) || 'join'; this._set(); }
          return;
        }
        if (m.event === 'presence_state') {
          const held = opts.hold ? Array.from(this.peers).filter(([k]) => this._open(k) && !p[k]) : [];
          this.peers = new Map(held); this.refs = new Map(); this._pres(p, {}); return;
        }
        if (m.event === 'presence_diff') { this._pres(p.joins || {}, p.leaves || {}); return; }
        if (m.event === 'broadcast' && p.event === 'm') this._env(p.payload, 'relay');
        if (m.event === 'phx_error' || m.event === 'phx_close') { this.joined = false; this._set(); setTimeout(() => wsOpen && chans.has(this) && this._join(), 1500); }
      },
      _track() { raw({ topic: this.topic, event: 'presence', ref: String(ref++), join_ref: this.jref, payload: { type: 'presence', event: 'track', payload: Object.assign({ id: me, role: opts.role }, opts.bulk ? { legs: 1 } : {}, this.meta) } }); },
      meta: Object.assign({}, opts.meta || {}),
      setMeta(m) { Object.assign(this.meta, m); if (this.joined) this._track(); },
      _pres(joins, leaves) {
        // prima chi entra e poi chi esce (come fa Phoenix): un profilo aggiornato o un telefono che rientra non deve sembrare un'uscita
        for (const k of Object.keys(joins)) if (k !== me) {
          const ms = joins[k].metas || [], meta = ms[ms.length - 1] || {}, set = this.refs.get(k) || new Set();
          for (const m of ms) set.add(m.phx_ref || ''); this.refs.set(k, set);
          this.peers.set(k, Object.assign({ id: k }, meta));
        }
        for (const k of Object.keys(leaves)) if (k !== me) {
          const set = this.refs.get(k) || new Set(); for (const m of leaves[k].metas || []) set.delete(m.phx_ref || '');
          if (set.size) continue;
          this.refs.delete(k);
          if (opts.hold && this._open(k)) continue;   // è ancora qui, collegato direttamente: uscirà quando si chiude quello
          this.peers.delete(k); this._closePc(k);
        }
        // si chiama anche se una chiamata di prima è rimasta senza risposta (l'altro era senza rete)
        for (const [k, v] of this.peers) if (opts.p2p !== false && this._offerer(v) && (!this.pcs.has(k) || !this._open(k) && Date.now() - this.pcs.get(k).at > 8000)) this._pc(k, true);
        opts.onPeers && opts.onPeers(this.list());
        this._set();
      },
      list() { return Array.from(this.peers.values()).map((p) => Object.assign({}, p, { direct: this.direct(p.id) })); },
      // chi chiama: sempre l'ospite verso chi ospita (il telefono verso il PC, il socio verso il master)
      _offerer(peer) { return opts.role !== 'host' && peer.role === 'host'; },
      _open(id) { const x = this.pcs.get(id); return !!(x && x.dc && x.dc.readyState === 'open'); },
      // mute = il canale diretto risulta aperto ma dall'altra parte non risponde nessuno: finché non si fa sentire si passa dal server
      direct(id) { return this._open(id) && !this.pcs.get(id).mute; },
      bulk(id) { const x = this.pcs.get(id); return x && x.fc && x.fc.readyState === 'open' ? x.fc : null; },
      // chi chiama apre le altre strade appena la prima è aperta, se anche dall'altra parte c'è una versione che le conosce
      _legs(k, x) { if (this.pcs.get(k) !== x || x.legs.length || !(x.fc instanceof Fan)) return; for (let i = 1; i < LEGS; i++) this._leg(k, x, i, true); },
      _leg(k, x, i, offer) {
        const pc = new RTCPeerConnection({ iceServers: ICE }), l = { pc, was: false }; x.legs[i] = l;
        const sig = (p) => this.send('__sig', Object.assign({ leg: i }, p), k), on = (dc) => { dc.binaryType = 'arraybuffer'; const go = () => { if (this.pcs.get(k) === x && !l.was) { l.was = true; x.fc.add(dc); } }; if (dc.readyState === 'open') go(); else dc.onopen = go; };
        pc.onicecandidate = (e) => { if (e.candidate) sig({ c: e.candidate.toJSON() }); };
        pc.onconnectionstatechange = () => { if (pc.connectionState === 'failed') { if (l.was) this._lost(k, x); else pc.close(); } };
        if (offer) { on(pc.createDataChannel('mmx')); pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => sig({ sdp: pc.localDescription.toJSON() })).catch(() => { }); } else pc.ondatachannel = (e) => on(e.channel);
        return l;
      },
      _lost(k, x) { if (this.pcs.get(k) !== x) return; this._closePc(k); this._set(); if (this.peers.has(k) && this._offerer(this.peers.get(k))) this._pc(k, true); },
      _gone(k) { if (opts.hold && !this.refs.has(k) && this.joined && this.peers.delete(k)) opts.onPeers && opts.onPeers(this.list()); },
      // la pagina è tornata davanti: prova il canale diretto e, se non risponde, lo rifà da capo
      wake() {
        for (const [k, x] of Array.from(this.pcs)) {   // copia: _pc() rimette la stessa chiave e il giro non finirebbe più
          if (!this._open(k)) { if (this.peers.has(k) && this._offerer(this.peers.get(k))) this._pc(k, true); continue; }
          this._probe(k, x);
          setTimeout(() => { if (this.pcs.get(k) !== x || !x.mute) return; this._closePc(k); this._set(); if (this.peers.has(k) && this._offerer(this.peers.get(k))) this._pc(k, true); }, 1500);
        }
        this._set();
      },
      // il telefono non sente più il computer: controlla che il server risponda, senza toccare il collegamento diretto
      nudge() { if (ws && ws.readyState === 1 && heard >= asked) beat(); },
      _probe(k, x) { x.mute = true; try { x.dc.send(JSON.stringify({ ev: '__ping', p: { t0: now() }, from: me, to: k })); } catch (e) { } },
      _set() {
        const s = Array.from(this.pcs.keys()).some((k) => this.direct(k)) ? 'direct' : !wsOpen ? 'offline' : !this.joined ? 'connecting' : 'relay';
        if (s !== this.state) { this.state = s; opts.onLink && opts.onLink(s); }
      },
      _env(env, via) {
        if (!env || typeof env !== 'object' || typeof env.from !== 'string' || env.from === me) return;
        if (!env.p || typeof env.p !== 'object') env.p = {};   // un messaggio rovinato non deve fermare gli altri
        if (env.to && env.to !== me) return;
        const x = this.pcs.get(env.from);
        if (x && via === 'direct') { if (x.mute) { x.mute = false; this._set(); } }
        // mi scrive dal server anche se il canale diretto risulta aperto: per lui è chiuso, rispondergli di lì sarebbe parlare al vuoto
        else if (x && !x.mute && env.ev !== '__sig' && this._open(env.from)) { this._probe(env.from, x); this._set(); }
        if (env.ev === '__sig') return opts.p2p === false ? undefined : this._sig(env.from, env.p);
        if (env.ev === '__ping') {
          const a = { t0: env.p.t0, t1: now() };
          if (via === 'direct' && x && x.dc) { try { x.dc.send(JSON.stringify({ ev: '__pong', p: a, from: me, to: env.from })); return; } catch (e) { } }
          return this.send('__pong', a, env.from);
        }
        if (env.ev === '__pong') return this._pong(env.from, env.p);
        opts.onMsg && opts.onMsg(env.ev, env.p, env.from, via);
      },
      // invio: diretto se c'è il canale WebRTC, altrimenti dal server. to = id del destinatario (vuoto = tutti)
      send(ev, p, to) {
        const env = { ev, p, from: me, to: to || '' }, s = JSON.stringify(env);
        const targets = to ? [to] : Array.from(this.peers.keys()), slow = [];
        for (const k of targets) { const x = this.pcs.get(k); if (x && this.direct(k) && s.length < 60000) { try { x.dc.send(s); continue; } catch (e) { } } slow.push(k); }
        // se il server non c'è in questo momento, il messaggio aspetta (max 8 s) e parte appena si ricollega
        const rel = (e) => { if (this.joined && raw({ topic: this.topic, event: 'broadcast', ref: String(ref++), join_ref: this.jref, payload: { type: 'broadcast', event: 'm', payload: e } })) return true; if (e.ev !== '__ping' && e.ev !== '__pong') { if (e.ev === 'state') this.q = this.q.filter((x) => x.e.ev !== 'state' || x.e.to !== e.to); this.q.push({ e, t: Date.now() }); if (this.q.length > 60) this.q.shift(); } return false; };
        // il saluto passa anche dal server: subito dopo il canale diretto si chiude e può portarselo via
        if (ev === 'bye' && slow.length < targets.length) return rel(env);
        if (!targets.length) return rel(env);                       // nessuno ancora in stanza: lo lascia passare comunque
        if (slow.length === targets.length) return rel(env);
        for (const k of slow) rel(Object.assign({}, env, { to: k }));   // solo a chi non è diretto, per non arrivare due volte
        return true;
      },
      // ---------- WebRTC ----------
      _pc(k, offer) {
        if (typeof RTCPeerConnection === 'undefined') return null;
        this._closePc(k);
        const pc = new RTCPeerConnection({ iceServers: ICE }), x = { pc, dc: null, rtt: [], off: 0, at: Date.now(), legs: [] };
        if (opts.bulk && !this.keep) this.keep = setInterval(() => this._keep(), 1000);
        this.pcs.set(k, x);
        const sig = (p) => this.send('__sig', p, k);
        pc.onicecandidate = (e) => { if (e.candidate) sig({ c: e.candidate.toJSON ? e.candidate.toJSON() : e.candidate }); };
        const bind = (dc) => {
          x.dc = dc;
          dc.onopen = () => { x.was = true; this.tries = 0; this._set(); opts.onPeers && opts.onPeers(this.list()); };
          dc.onclose = () => { this._set(); opts.onPeers && opts.onPeers(this.list()); if (this.pcs.get(k) === x) this._gone(k); };
          dc.onmessage = (e) => { let env; try { env = JSON.parse(e.data); } catch (z) { return; } if (env) env.from = k; this._env(env, 'direct'); };   // dal canale diretto può scrivere solo chi c'è dall'altra parte: il mittente dichiarato non conta
        };
        const many = (this.peers.get(k) || {}).legs;   // versione di prima dall'altra parte: un canale solo, com'era
        const heavy = (dc) => { const got = (d) => { try { opts.bulk(d); } catch (z) { console.warn('File dal socio', z); } }; if (many) { x.fc = new Fan(dc, got); if (offer) dc.addEventListener('open', () => this._legs(k, x)); return; } x.fc = dc; dc.binaryType = 'arraybuffer'; dc.onmessage = (e) => got(e.data); };
        pc.ondatachannel = (e) => { if (e.channel.label !== 'mmf') bind(e.channel); else if (opts.bulk) heavy(e.channel); };
        pc.onconnectionstatechange = () => {
          // la rete diretta traballa: si passa subito dal server, e si torna diretti appena l'altro risponde
          if ((pc.connectionState === 'disconnected' || pc.connectionState === 'connected') && this.pcs.get(k) === x && this._open(k)) { if (!x.mute || pc.connectionState === 'connected') this._probe(k, x); this._set(); }
          if (pc.connectionState === 'failed' && this.pcs.get(k) === x) { this._closePc(k); this._set(); this._gone(k); if (offer) setTimeout(() => this.peers.has(k) && !this.pcs.has(k) && this._pc(k, true), 4000); }
        };
        if (offer) {
          bind(pc.createDataChannel('mm', { ordered: true })); if (opts.bulk) heavy(pc.createDataChannel('mmf', { ordered: true }));
          pc.createOffer().then((o) => pc.setLocalDescription(o)).then(() => sig({ sdp: pc.localDescription.toJSON ? pc.localDescription.toJSON() : pc.localDescription })).catch(() => { });
        }
        return x;
      },
      async _sig(from, p) {
        let x = this.pcs.get(from);
        try {
          if (p.leg) { if (!x || !(p.leg > 0 && p.leg < LEGS)) return; x = p.sdp && p.sdp.type === 'offer' ? this._leg(from, x, p.leg, false) : x.legs[p.leg]; if (!x) return; }
          if (p.sdp) {
            if (p.sdp.type === 'offer' && !p.leg) { x = this._pc(from, false); if (!x) return; }
            if (!x) return;
            await x.pc.setRemoteDescription(p.sdp);
            for (const c of x.pend || []) await x.pc.addIceCandidate(c).catch(() => { }); x.pend = null;
            if (p.sdp.type === 'offer') { await x.pc.setLocalDescription(await x.pc.createAnswer()); this.send('__sig', Object.assign(p.leg ? { leg: p.leg } : {}, { sdp: x.pc.localDescription.toJSON ? x.pc.localDescription.toJSON() : x.pc.localDescription }), from); }
          } else if (p.c && x) {
            if (!x.pc.remoteDescription) (x.pend = x.pend || []).push(p.c); else await x.pc.addIceCandidate(p.c).catch(() => { });
          }
        } catch (e) { }
      },
      // B2B: tra due PC i file passano solo dal canale diretto. Se cade e nessuno lo rifà (rete cambiata, risposta persa) si riprova, sempre più di rado
      // Se il diretto tace ma il server risponde, la strada tra i due è morta (indirizzo nuovo, router ripartito): si rifà subito,
      // senza aspettare i 25-30 secondi che il browser ci mette a dichiararla persa. Se tace anche il server, si cambia prima quello
      _dead(x) {
        const t = Date.now(); if (!x || !x.was || ![x, ...x.legs].some((l) => l && l.was && l.pc.connectionState === 'disconnected')) { if (x) x.dis = 0; return false; }
        if (!x.dis) { x.dis = t; if (heard >= asked) beat(); }
        return t - x.dis > 4000 && heard > x.dis;
      },
      _keep() {
        const dead = new Set(); for (const [k, x] of this.pcs) if (this._dead(x)) dead.add(k);
        if (!this.joined) return;
        for (const [k, p] of this.peers) {
          if (!this._offerer(p)) continue; if (dead.has(k)) { this.triedAt = Date.now(); this._pc(k, true); this._set(); continue; } if (this._open(k)) continue;
          const x = this.pcs.get(k), wait = Math.min(60000, (x && !x.was ? 12000 : 3000) * Math.pow(2, this.tries || 0));
          if (x && x.was && !x.lost) { x.lost = x.at = Date.now(); continue; }
          if (Date.now() - Math.max(x ? x.at : 0, this.triedAt || 0) < wait) continue;
          this.tries = (this.tries || 0) + 1; this.triedAt = Date.now(); this._pc(k, true);
        }
      },
      _closePc(k) { const x = this.pcs.get(k); if (!x) return; this.pcs.delete(k); for (const l of x.legs) if (l) try { l.pc.close(); } catch (e) { } try { x.dc && x.dc.close(); } catch (e) { } try { x.pc.close(); } catch (e) { } },
      // ---------- orologio comune (per andare a tempo tra due PC) ----------
      clk: new Map(),
      ping(k) { this.send('__ping', { t0: now() }, k); },
      _pong(k, p) {
        const t3 = now(), rtt = t3 - p.t0, off = p.t1 - (p.t0 + t3) / 2;
        const c = this.clk.get(k) || { s: [] }; c.s.push({ rtt, off }); if (c.s.length > 60) c.s.shift();
        // il campione col giro più veloce è il più affidabile (errore al massimo metà della sua attesa in più)
        const best = c.s.reduce((a, b) => (b.rtt < a.rtt ? b : a));
        c.rtt = best.rtt; c.off = best.off; c.at = t3;
        this.clk.set(k, c);
      },
      // ora del peer k convertita nel mio orologio
      toLocal(k, t) { const c = this.clk.get(k); return t - (c ? c.off : 0); },
      rtt(k) { const c = this.clk.get(k); return c ? c.rtt : null; },
      close() {
        clearInterval(this.keep);
        for (const k of Array.from(this.pcs.keys())) this._closePc(k);
        raw({ topic: this.topic, event: 'phx_leave', ref: String(ref++), join_ref: this.jref, payload: {} });
        chans.delete(this);
        if (!chans.size && ws) { const w = ws; ws = null; wsOpen = false; clearInterval(hb); w.onopen = null; w.onerror = null; w.onclose = null; w.onmessage = null; setTimeout(() => { if (w.readyState <= 1) try { w.close(); } catch (e) { } }, 300); }
      },
    };
    chans.add(C);
    if (wsOpen) C._join(); else sock();
    return C;
  }
  window.MMLink = { join, rid, now };
})();
