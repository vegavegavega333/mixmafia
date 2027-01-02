// ======================= Effect Lab: gli switch creati dal DJ =======================
// Uno switch creato è una manciata di numeri (fit). Entra in FX accanto ai 18 di MixMafia, quindi voti, storico, menu, Impostazioni e telecomando lo
// vedono come gli altri. Qui: dati, scelta nell'Automix, e come suona sui deck veri (exit). La schermata è in lab-ui.js.
// Quello che il DJ NON può togliere (regole di Vega): il vecchio è muto prima del drop, i bassi hanno un padrone solo e passano di scatto sull'1,
// dal primo colpo del drop i bassi del nuovo sono pieni, le voci non si coprono.
// Dati in IndexedDB "meta", '__effects': entrano da soli nel backup.
const Lab = {
  K: '__effects', MAX: 24, list: [], now: null, ready: null,
  MAIN: { loop: 'Loop', roll: 'Roll', echo: 'Echo', reverb: 'Reverb', filter: 'Filter', scratch: 'Scratch', backspin: 'Backspin', brake: 'Vinyl brake', voice: 'Voce', cut: 'Taglio' },
  SEC: { none: 'Nessuno', echo: 'Echo', reverb: 'Reverb', filter: 'Filter', gate: 'Auto Gate' }, FIN: { full: 'Pieno', tail: 'Coda', cut: 'Taglio', vinyl: 'Vinile', gap: 'Un beat di vuoto' },
  USE: ['Mai', 'Ogni tanto', 'Spesso'], ODDS: [0, 0.12, 0.3], // quanto spesso l'Automix da solo ne sceglie uno
  // lo switch di MixMafia più simile: dà il disegnino, e suona al suo posto in back to back (il PC del socio non conosce i nostri)
  TWIN: { loop: 'looproll', roll: 'roll', echo: 'echo', reverb: 'reverb', filter: 'filter', scratch: 'scratch', backspin: 'backspin', brake: 'brake', voice: 'echo', cut: 'slam' },
  BASE: { name: 'Il mio switch', main: 'loop', rate: 1, sec: 'echo', amt: 0.55, fade: 0.45, hi: 0, mid: 0.5, low: 0.75, fin: 'vinyl', len: 16, use: 1 },

  // ---------- dati ----------
  // può arrivare da un amico o da un backup: si tengono solo i campi conosciuti. Il nome finisce anche dentro l'HTML, quindi niente segni speciali
  clean: (s, n) => String(typeof s === 'string' ? s : '').replace(/[<>&"`\\\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e\u2066-\u2069]/g, '').replace(/\s+/g, ' ').trim().slice(0, n),
  fit(o) {
    const q = {}, B = this.BASE, has = (M, k) => typeof k === 'string' && Object.hasOwn(M, k); o = o && typeof o === 'object' ? o : {};
    for (const k of ['amt', 'fade', 'hi', 'mid', 'low']) q[k] = typeof o[k] === 'number' && isFinite(o[k]) ? Math.round(clamp(o[k], 0, 1) * 1000) / 1000 : B[k];
    q.main = has(this.MAIN, o.main) ? o.main : B.main; q.sec = has(this.SEC, o.sec) && o.sec !== q.main ? o.sec : 'none'; q.fin = has(this.FIN, o.fin) ? o.fin : 'full';
    q.rate = [0, 1, 2, 3].includes(o.rate) ? o.rate : 1; q.len = [8, 16, 32].includes(o.len) ? o.len : 16; q.use = [0, 1, 2].includes(o.use) ? o.use : 1; q.name = this.clean(o.name, 24) || B.name;
    q.low = Math.round(q.low * q.len / 4) * 4 / q.len; if (/^my-[0-9a-f]{8}$/.test(o.id)) q.id = o.id; const by = this.clean(o.by, 40); if (by) q.by = by; return q;
  },
  // quello che viaggia: niente frequenza, che è di chi lo usa
  card(o) { const q = this.fit(o); delete q.use; return q; },
  // un messaggio della chat che contiene uno switch. null = non lo è
  msg(o) { return o && typeof o === 'object' && o.lab === 1 && o.fx && typeof o.fx === 'object' && /^my-[0-9a-f]{8}$/.test(o.fx.id) ? this.fit({ ...o.fx, use: 1 }) : null; },
  load() { return (this.ready = (async () => { try { const d = await DB.get('meta', this.K); if (d) { this.list = this.uniq([...(Array.isArray(d.list) ? d.list : []), ...this.list]); if (d.now) this.now = this.fit(d.now); } } catch (e) { } this.sync(); })()); },
  uniq(L) { const M = new Map(); for (const o of L) { const q = this.fit(o); if (q.id && !M.has(q.id)) M.set(q.id, q); } return [...M.values()].slice(0, this.MAX); },
  store() { DB.put('meta', this.K, { list: this.list, now: this.now }); },
  newId: () => 'my-' + [...crypto.getRandomValues(new Uint8Array(4))].map((x) => x.toString(16).padStart(2, '0')).join(''),
  get: (id) => { const f = fxById(id); return f && f.my ? f.my : null; },
  // salva: con un id già nei miei lo aggiorna, altrimenti è nuovo. null = posto finito
  save(o) {
    const q = this.fit(o), i = q.id ? this.list.findIndex((x) => x.id === q.id) : -1; if (i < 0 && this.list.length >= this.MAX) { toast(`Puoi tenerne ${this.MAX}: togline uno per salvarlo`); return null; }
    if (!q.id) q.id = this.newId(); if (i >= 0) this.list[i] = q; else this.list.unshift(q); this.store(); this.sync(); return q;
  },
  remove(id) {
    const q = this.list.find((x) => x.id === id); if (!q) return; const i = this.list.indexOf(q); this.list.splice(i, 1); this.store(); if (Automix.fxChoice === id) Automix.fxChoice = 'looproll'; const s = $('#amSwitch'), was = s.value === id; if (was) s.value = 'random';
    this.sync(); if (was || (Automix.plan && Automix.plan.style === id)) Automix.replan(true); return () => { this.list.splice(i, 0, q); this.store(); this.sync(); };
  },
  desc(q) { const S = this.SEC[q.sec].toLowerCase(); return `${q.by ? 'Di ' + q.by + '. ' : ''}${this.MAIN[q.main]}${q.sec === 'none' ? '' : ' con ' + S}, ${{ full: 'dritto sul drop', tail: 'e coda sul drop', cut: 'e taglio sul drop', vinyl: 'e colpo di vinile sul drop', gap: 'e un beat di vuoto' }[q.fin]}`; },
  // FX e i nomi seguono la lista. Il nome di uno tolto resta fino alla chiusura, così lo storico di oggi lo dice ancora
  sync() {
    for (let i = FX.length - 1; i >= 0; i--) if (FX[i].my) FX.splice(i, 1);
    for (const q of this.list) { FX.push({ id: q.id, name: q.name, kind: 'fx', beats: 0, desc: this.desc(q), my: q }); STYLE_NAMES[q.id] = q.name; }
    this.grid(); document.dispatchEvent(new Event('mm:lab'));
  },

  // ---------- il riquadro Switch: la porta, i tuoi, poi quelli di MixMafia ----------
  IC: { edit: 'M4 20l1-4L16.5 4.5a2 2 0 0 1 3 3L8 19z', send: 'M21 3L10 14M21 3l-7 18-4-7-7-4z', rm: 'M7 7l10 10M17 7L7 17' },
  grid() {
    const G = $('#fxGrid'), S = $('#amSwitch'); if (!G || !S) return; const on = (id) => Settings.fxEnabled(id);
    const card = (f) => `<button class="fxcard${f.id === Automix.fxChoice ? ' on' : ''}" data-fx="${f.id}" title="${f.desc}"${on(f.id) ? '' : ' hidden'}>${AutomixUI.fxGlyph(f.id)}<b>${f.name}</b></button>`, act = (k, id, t) => `<button data-lab="${k}" data-id="${id}" title="${t}" aria-label="${t}">${AutomixUI.svg(this.IC[k])}</button>`;
    const mine = FX.filter((f) => f.my).map((f) => `<div class="lab-my">${card(f)}<span>${act('edit', f.id, 'Modifica ' + f.name)}${Styles.chat ? act('send', f.id, 'Manda ' + f.name + ' a un amico') : ''}${act('rm', f.id, 'Togli ' + f.name)}</span></div>`).join('');
    G.innerHTML = `<button class="lab-door" data-lab="new"><span><b>Effect Lab</b><small>Crea il tuo switch</small></span></button>` + (mine ? `<div class="fxh">I tuoi</div>${mine}` : '') + [['blend', 'Fusi'], ['fx', 'A effetto']].map(([k, h]) => `<div class="fxh">${h}</div>` + FX.filter((f) => f.kind === k && !f.my).map(card).join('')).join('');
    LabCell.put(G.querySelector('.lab-door'));
    const v = S.value, opt = (f) => `<option value="${f.id}"${on(f.id) ? '' : ' hidden'}>${f.name}</option>`; S.innerHTML = '<option value="random" selected>Casuale</option><option value="auto">Scelto dall\'Automix</option>' + FX.filter((f) => f.my).map(opt).join('') + FX.filter((f) => !f.my).map(opt).join(''); S.value = !v || v === 'auto' || fxById(v) ? v || 'random' : 'random';
  },
  click(e) {
    const a = e.target.closest('[data-lab]'); if (!a) return false; const k = a.dataset.lab, q = this.list.find((x) => x.id === a.dataset.id);
    if (k === 'new') LabUI.open(); else if (k === 'edit' && q) LabUI.open(q); else if (k === 'send' && q) this.send(q, a); else if (k === 'rm' && q) { const back = this.remove(q.id); LabUI.bar(`"${q.name}" tolto`, back); } return true;
  },
  send(q, el) { const by = Profile.get().name.trim(); return Friends.sendStyle({ lab: 1, by: this.clean(by, 40), fx: { ...this.card(q), by: q.by || this.clean(by, 40) } }, el); },
  // in chat: si vede, si prende, si riapre
  bubble(o, mine) {
    const q = this.msg(o), el = document.createElement('div'); el.className = 'lab-b'; if (!q) { el.textContent = 'Switch non leggibile'; return el; }
    el.innerHTML = `<div class="lab-bg">${AutomixUI.fxGlyph(this.TWIN[q.main])}</div><div><small>Switch da Effect Lab</small><b></b><span></span></div><button></button>`; el.querySelector('b').textContent = q.name; el.querySelector('span').textContent = this.desc(q);
    const b = el.querySelector('button'), has = () => this.list.find((x) => x.id === q.id), lab = () => { b.textContent = has() ? 'Apri' : 'Prendi'; }; lab(); if (mine) delete q.by;
    b.onclick = () => { if (!has()) { if (this.save(q)) toast(`"${q.name}" è tra i tuoi switch`); } else LabUI.open(has()); lab(); }; return el;
  },
  // nella Soul: i miei più usati in Automix, al massimo sei, senza la frequenza
  top() { const n = {}; for (const s of SetHistory.data) for (const x of s.items) if (x.sw && x.sw.how && x.sw.how.style) n[x.sw.how.style] = (n[x.sw.how.style] || 0) + 1; return this.list.filter((q) => !q.by).map((q) => [q, n[q.id] || 0]).sort((a, b) => b[1] - a[1]); },
  forCard() { return this.top().slice(0, 6).map(([q]) => this.card(q)); },
  // aperta in grande: i nomi degli switch creati. Da un amico si prendono con un clic, i miei si riaprono
  inSoul(c) { return c.fx ? `<li class="lab-so"><em>Switch creati</em>${c.fx.map((q, i) => `<button data-i="${i}" title="Tieni questo switch">${escapeHtml(q.name)}</button>`).join('')}</li>` : ''; },
  soulTie(ov, c, mine) {
    for (const b of ov.querySelectorAll('.lab-so button')) { const q = c.fx[+b.dataset.i], has = () => this.list.find((x) => x.id === q.id), lab = () => { b.title = has() ? 'Apri in Effect Lab' : 'Tieni questo switch'; b.classList.toggle('on', !!has()); }; lab(); b.onpointerdown = (e) => e.stopPropagation(); b.ondblclick = (e) => e.stopPropagation(); b.onclick = (e) => { e.stopPropagation(); if (has()) LabUI.open(has()); else if (!mine && this.save({ ...q, by: c.by })) LabUI.bar(`"${q.name}" è tra i tuoi switch`); lab(); }; }
  },
  // DJ Soul: quanto usa ognuno dei suoi
  inGalaxy() { const L = this.top().slice(0, 6); return L.length ? `<div class="dj-l">${L.map(([q, n]) => `<button class="dj-r" data-lab="edit" data-id="${q.id}"><i style="--c:#a78bfa"></i><span><b>${escapeHtml(q.name)}</b><small>${this.desc({ ...q, by: '' })}</small></span><em>${n ? n + (n === 1 ? ' volta' : ' volte') : 'mai usato'}</em></button>`).join('')}</div>` : ''; },
  fromCard(L) { return Array.isArray(L) ? this.uniq(L.slice(0, 6)).map((q) => this.card(q)) : []; },

  // ---------- quando lo sceglie l'Automix ----------
  twin(id) { const q = this.get(id); return q ? this.TWIN[q.main] : id; },
  // sel = quello scelto nel riquadro. Con Casuale o Scelto dall'Automix, ogni tanto tocca a uno dei miei. Un cuore o una coppia fissa vengono prima
  draw(sel, O, I, vote, mode) {
    if (!['random', 'auto'].includes(sel) || vote.how || Styles.cur || Jam.on || Moves.duo(O.track, I.track)) return null;
    // il piano si rifà spesso: per la stessa coppia la sorte è già decisa
    const k = O.track.id + '>' + I.track.id, L = this.list.filter((q) => q.use && Settings.fxEnabled(q.id) && !(vote.no && vote.no.has(q.id)) && q.id !== Automix.lastStyle); if (this._d && this._d.k === k) return this._d.id && L.some((q) => q.id === this._d.id) ? this._d.id : null;
    const W = L.map((q) => this.ODDS[q.use] * Automix.fresh(q.id) * Math.min(1.5, Taste.own(q.id, 0, null))), miss = W.reduce((x, w) => x * (1 - Math.min(0.6, w)), 1); let id = null;
    if (L.length && Math.random() < 1 - miss) { let r = Math.random() * W.reduce((x, w) => x + w, 0); id = L[L.length - 1].id; for (let i = 0; i < L.length; i++) { r -= W[i]; if (r < 0) { id = L[i].id; break; } } }
    this._d = { k, id }; return id;
  },

  // il salto di tempo si sentirebbe come una nota tirata (Moves.owns): il vecchio gira in loop con la sua tonalità invece di rincorrere
  pulls: (O, rO) => !Jam.on && !O.a.beatTimes && (rO > Moves.UP || rO < Moves.DOWN),

  // ---------- come si comporta nel tempo (lo usano la schermata, l'ascolto e i deck) ----------
  RATE: { loop: [[4, 4, 2], [4, 2, 1], [2, 1, 0.5], [1, 0.5, 0.25]], roll: [[1, 0.5, 0.25], [0.5, 0.25, 0.125], [0.25, 0.125, 0.125], [0.125, 0.0625, 0.0625]] },
  F: (L) => (L >= 32 ? 16 : L >= 16 ? 8 : L >= 8 ? 4 : 2), // quanti beat dura l'effetto: L può non essere quello salvato (intro corta, brano che finisce)
  seq(S, L = S.len) { const F = this.F(L), out = [], base = this.RATE[S.main === 'roll' ? 'roll' : 'loop'][S.rate]; let k = L - F; [F / 2, F / 4, F / 4].forEach((room, i) => { const l = Math.min(base[i], room); for (let q = 0; q < room / l; q++) { out.push([k, l]); k += l; } }); return out; },
  end: (S, L = S.len) => (S.fin === 'gap' ? L - 1 : L - 0.06),
  lowAt: (S, L) => clamp(Math.round(S.low * L / 4) * 4, 0, L),
  // ---------- la scena: finché suona l'effetto il brano nuovo gli fa posto ----------
  // Prima il nuovo copriva tutto (effetto 5 dB sotto sui medi, fino a 24 sugli alti) e i dieci effetti si somigliavano.
  // Quanti dB scende il nuovo su medi e alti, e quanto volume gli resta
  ROOM: { loop: [8, 1], roll: [10, 1], echo: [9, 0.9], reverb: [9, 0.9], filter: [9, 1], scratch: [10, 0.75], backspin: [10, 0.4], brake: [10, 0.5], voice: [9, 1], cut: [4, 1] },
  // finale Vinile: l'ultimo beat di chi esce è un colpo di disco indietro, che finisce sul drop. Dopo un backspin o una frenata non serve. Ha preso
  // il posto del beat di vuoto (Vega, 2/1/2027: nel silenzio l'attacco sembra in ritardo), che resta solo per gli switch già salvati
  // dove arriva il passa-alto di chi esce: l'effetto lascia i bassi al nuovo e si assottiglia fino al drop
  SWEEP: { roll: 650, loop: 450, echo: 700, reverb: 450 },
  flick: (S) => S.fin === 'vinyl' && S.main !== 'backspin' && S.main !== 'brake',
  // quanto volume resta al nuovo
  spot(S, k, L = S.len, Z = L) { let r = this.ROOM[S.main][1]; if (S.main === 'brake') r += (1 - r) * clamp((k - Z + 3) / 2.5, 0, 1); /* il disco si ferma: il nuovo sale e riempie, sennò prima del drop resta un vuoto */ const a = 1 - (1 - r) * this.scene(S, k, L, Z); if (k >= Z - 0.03) return 1; return this.flick(S) ? Math.min(a, 1 - 0.55 * clamp((k - this.end(S, Z) + 1.06) / 0.06, 0, 1)) : a; },
  LOUD: { loop: 0.9, roll: 0.9, voice: 1, filter: 0.9, scratch: 1, backspin: 1, brake: 1, cut: 0.9, echo: 0, reverb: 0 },
  dry(S, L = S.len) { const F = this.F(L); return L - F + F * (S.main === 'echo' ? 0.25 : 0.5); }, // da qui del brano si sente solo l'eco, o solo la stanza
  throws(S, L = S.len) { const F = this.F(L), a = L - F; return [[a - 0.5, a + F * 0.25], [a + F * 0.5, a + F * 0.5 + Math.max(0.5, F / 8)]]; }, // quando il brano entra nell'eco
  dur(S, L = S.len) { return Math.min([4, 3, 2, 1][S.rate], this.F(L)); }, // backspin e frenata: quanto durano
  from(S, L = S.len, E = this.end(S, L)) { return S.main === 'backspin' || S.main === 'brake' ? E - this.dur(S, L) : L - this.F(L); },
  scene(S, k, L = S.len, Z = L) { const a = this.from(S, L, this.end(S, Z)), w = S.main === 'backspin' ? 0.06 : 0.5; return k >= Z - 0.03 ? 0 : clamp((k - a + w) / w, 0, 1); },
  past(S, k, L = S.len, Z = L) { const E = this.end(S, Z), a = this.from(S, L, E); return clamp((k - a) / (E - a), 0, 1); }, // a che punto è la scena, 0…1
  // dB di una fascia (mid, hi) al beat k. old = chi esce. Fuori dalla scena le fasce passano di mano in due beat, dove ha scelto il DJ
  band(S, b, k, L, old, deep, Z = L) { // Z = beat del drop, se arriva prima della fine
    const t = Math.min(Math.round(S[b] * L), this.end(S, Z)), x = t <= 0 ? clamp(k, 0, 1) * (old ? 1 : 0) + (old ? 0 : 1) : clamp((k - Math.max(0, t - 2)) / Math.min(2, Math.max(0.5, t)), 0, 1), s = this.scene(S, k, L, Z);
    if (old) return -deep * x * (1 - s); if (k >= Z - 0.03) return 0; const d = deep * (1 - x); return -(d + (Math.max(d, this.ROOM[S.main][0] * (1 - 0.4 * this.past(S, k, L, Z))) - d) * s); // verso il drop il nuovo torna su: i due si passano il posto invece di darsi il cambio di scatto
  },
  level(S, k, L = S.len, E = this.end(S, L)) {
    const a = L * (0.88 - 0.76 * S.fade); if (k >= E) return 0; if (S.fin === 'cut') return k < a ? 1 : 1 - 0.3 * (k - a) / (E - a);
    const v = k <= a ? 1 : Math.max(0, Math.cos(Math.PI / 2 * (k - a) / (E - a))) ** 1.2, fs = L - this.F(L), lo = k < fs ? 0 : this.LOUD[S.main];
    if ((S.main === 'echo' || S.main === 'reverb') && !(this.flick(S) && k >= E - 1)) { const z = this.dry(S, L); if (k > fs) return S.main === 'echo' ? (k < z ? 1 : 0) : Math.max(0, 1 - (k - fs) / (z - fs)); } // resta solo la scia
    if (this.flick(S) && k >= E - 1) return 1; return Math.max(v, lo * Math.min(1, (E - k) / 0.5));
  },

  // ---------- ritmo: che cosa vuol dire per ogni effetto ----------
  STEP: {
    loop: ['Giro', ['4, 4, 2', '4, 2, 1', '2, 1, 1/2', '1, 1/2, 1/4']], roll: ['Giro', ['1, 1/2, 1/4', '1/2, 1/4, 1/8', '1/4, 1/8, 1/8', '1/8, 1/16, 1/16']], voice: ['Frase', ['4, 4, 2', '4, 2, 1', '2, 1, 1/2', '1, 1/2, 1/4']],
    echo: ['Tempo', ['1 beat', '3/4 di beat', '1/2 beat', '1/4 di beat']], reverb: ['Spazio', ['Immenso', 'Grande', 'Medio', 'Stretto']], filter: ['Onda', ['Dritta', 'Ogni 4 beat', 'Ogni 2 beat', 'Ogni beat']],
    scratch: ['Mano', ['1 a beat', '2 a beat', '3 a beat', '4 a beat']], backspin: ['Giro', ['4 beat', '3 beat', '2 beat', '1 beat']], brake: ['Frenata', ['4 beat', '3 beat', '2 beat', '1 beat']], cut: ['Senza bassi', ['8 beat', '4 beat', '2 beat', '1 beat']]
  },

  // ---------- come suona sui deck ----------
  // bassi: nel punto scelto, ma se gira già il drop del nuovo restano chiusi fino al drop vero (altrimenti arriverebbero due volte)
  swap(S, p) { return p.loopIn && p.loopIn.from === p.land || p.bed ? p.L : this.lowAt(S, p.L); },
  exit(A, x, S) {
    const { O, I, p, tB, tS, tD, L, u, co, ci, lin, exp, now } = x, per = u * p.rO, F = this.F(L), fs = L - F, far = !!p.far, early = x.swapK < L && this.swap(S, p) === L ? L - x.swapK : 0, Z = L - early, E = S.fin === 'gap' ? Z - 1 : Z - 0.06, flick = this.flick(S), EB = flick ? E - 1 : E; // EB = da qui il colpo di vinile
    const at = (pr, v, t) => pr.setValueAtTime(v, Math.max(now, t)), hp = co.autoHP.frequency, sec = S.sec, wave = (pr, f, k0, k1, n) => { const C = new Float32Array(n); for (let i = 0; i < n; i++) C[i] = f(k0 + (k1 - k0) * i / (n - 1)); pr.setValueCurveAtTime(C, Math.max(now, tB(k0)) + 0.001, (k1 - k0) * u - 0.003); };
    // voce: serve separata, e il vecchio deve cantare. Altrimenti gira il loop di sempre
    let m = S.main, sing = null; if (m === 'voice') { if (!far && Stems.ready(O)) { const r0 = O.posAt(tB(fs)); for (let q = 0; q < 4; q++) { const a = r0 - (q + 1) * 4 * per, v = a > 0.05 ? Stems.voiceIn(O, a, a + 4 * per) || 0 : 0; if (v >= 0.3 && (!sing || v > sing.v + 0.1)) sing = { a, v }; } } if (!sing) m = 'loop'; }

    // 1) le tre fasce: ognuna passa di mano nel suo punto. Gli alti e i medi in due beat, i bassi di scatto (quelli del nuovo li apre già arrange)
    x.lowOut(Math.min(x.swapK, E)); for (const [o, i, b, deep] of [[co.autoMid.gain, ci.autoMid.gain, 'mid', 12], [co.autoHi.gain, ci.autoHi.gain, 'hi', 16]]) for (const [pr, old] of [[o, true], [i, false]]) { pr.cancelScheduledValues(now); at(pr, this.band(S, b, 0, L, old, deep, Z), now); wave(pr, (k) => this.band(S, b, k, L, old, deep, Z), 0, L, Math.round(L * 32)); at(pr, this.band(S, b, L, L, old, deep, Z), tB(L)); }
    wave(ci.entry.gain, (k) => this.spot(S, k, L, Z), 0, L, Math.round(L * 64)); at(ci.entry.gain, 1, tB(L));

    // 2) il volume del vecchio, con dentro l'Auto Gate. Da E in poi è muto, qualunque cosa suoni sotto
    const gate = (k) => { if (sec !== 'gate' || k < fs) return 1; const f = (k * 4) % 1, on = Math.floor(k * 4 + 1e-6) % 4 !== 3; return 1 - S.amt * (on ? 0.92 : 1) * clamp((f - 0.45) / 0.12, 0, 1) * clamp((1 - f) / 0.06, 0, 1); };
    const g = co.autoGain.gain; at(g, 1, tS); wave(g, (k) => this.level(S, k, L, E) * gate(k), 0, E, Math.round(L * 64)); at(g, 0, tB(E) + 0.001);

    // 3) echi e riverberi. Tranne che col finale Coda sono spenti prima del drop: il drop è del nuovo
    const tail = S.fin === 'tail', time = m === 'echo' ? [1, 0.75, 0.5, 0.25][S.rate] : 0.75, fb = m === 'echo' ? [0.55, 0.6, 0.66, 0.74][S.rate] : 0.4, wet = { echo: 0, reverb: 0 }, from = { echo: fs, reverb: fs }, kill = Math.min([8, 4, 2, 1][S.rate], L / 2);
    if (sec === 'echo' || sec === 'reverb') wet[sec] = S.amt * 0.85; if (m === 'echo' || m === 'reverb') { wet[m] = m === 'echo' ? 0.85 : [1, 0.9, 0.8, 0.7][S.rate]; from[m] = fs; } if (m === 'voice' && !wet.echo) wet.echo = 0.35; if (m === 'cut' && !wet.reverb) { wet.reverb = 0.3; from.reverb = L - kill; }
    const closeE = tail ? E - 0.1 : E - Math.max(time, 0.5) - 0.1, closeR = tail ? E - 0.1 : E - 1;
    if (wet.echo) { co.echoSend.gain.cancelScheduledValues(now); at(co.echoSend.gain, 0, now); at(co.echoDelay.delayTime, clamp(u * time, 0.05, 3.9), now); at(co.echoFb.gain, fb, now); const s = co.echoSend.gain; if (m === 'echo') { for (const [a, b] of this.throws(S, L)) { lin(s, 0, tB(a), 1, tB(a + 0.1)); lin(s, 1, tB(b), 0, tB(b + 0.03)); } } else { const a = Math.max(0, from.echo - 1), b = Math.min(from.echo + F / 2, closeE - 0.5); lin(s, 0, tB(a), wet.echo, tB(Math.max(a + 0.5, b))); lin(s, wet.echo, tB(closeE), 0, tB(closeE + 0.08)); } if (!tail) lin(co.echoFb.gain, fb, tB(closeE), 0, tB(closeE + 0.08)); }
    if (wet.reverb) { const s = co.revSend.gain, a = Math.max(0, from.reverb - 1), b = Math.min(from.reverb + F / 2, closeR - 0.3), w = co.revWet.gain; lin(s, 0, tB(a), wet.reverb, tB(Math.max(a + 0.3, b))); lin(s, wet.reverb, tB(closeR), 0, tB(closeR + 0.3)); if (!tail) lin(w, 0.9, tB(E - 0.9), 0, tB(E)); }
    x.tail = tail ? 4 : 0;

    // 4) il passa-alto che sale
    const sweep = (to, q, k0 = Math.max(0, fs - 0.5)) => { at(co.autoHP.Q, q, now); exp(hp, 20, tB(k0), to, tB(EB)); if (flick) lin(hp, to, tB(EB), 30, tB(EB + 0.06)); };
    if (m === 'filter') { if (!S.rate) sweep(3000, 2.5); else { const w = [0, 4, 2, 1][S.rate]; at(co.autoHP.Q, 2.5, now); wave(hp, (k) => 40 * 60 ** ((k - fs) / (E - fs) * (0.45 + 0.55 * (0.5 - 0.5 * Math.cos(6.283 * (k - fs) / w)))), fs, EB, 160); if (flick) at(hp, 30, tB(EB) + 0.002); } }
    else if (sec === 'filter') sweep(200 + 3200 * S.amt ** 2, 1.5 + 2 * S.amt);
    else if (m === 'cut') { at(co.autoHP.Q, 0.7, now); exp(hp, 20, tB(L - kill - 0.15), 260, tB(L - kill)); } else if (['loop', 'roll', 'echo', 'reverb'].includes(m)) sweep(this.SWEEP[m], 0.8);

    // 5) il beat di vuoto: tace anche il nuovo, e torna intero un attimo prima del suo primo basso
    if (S.fin === 'gap') { const gi = ci.autoGain.gain, t = tB(Z - 1), z = tB(Z); gi.cancelScheduledValues(t - 0.04); gi.setValueAtTime(x.lift, t - 0.03); gi.linearRampToValueAtTime(0, t); gi.setValueAtTime(0, z - 0.03); gi.linearRampToValueAtTime(early ? x.lift : 1, z - 0.012); }

    // 6) il vecchio. pos(k) = punto del brano che cade sul beat k. A BPM lontani girano le sue ultime due battute, già intonate
    const go = (buf, pos, a0) => {
      const put = (k, off, len, vol = 1, seam) => (k < EB - 0.02 ? A.piece(co, buf, tB(k), off, p.rO, tB(Math.min(EB, k + len)), vol, seam) : null), dur = Math.min([4, 3, 2, 1][S.rate], F), k0 = E - dur, shut = (k) => { if (!far) lin(co.gate.gain, 1, tB(k) - 0.012, 0, tB(k) - 0.004); };
      const body = (z) => { if (far) for (let k = 0; k < z; k += 8) put(k, pos(k), Math.min(8, z - k), 1, true); };
      if (m === 'loop' || m === 'roll') { const Q = this.seq(S, L); body(fs); shut(fs); const a = far ? pos(8 - Q[0][1]) : A.loopCut(O, O.posAt(tB(fs)), Q[0][1] * per).end - Q[0][1] * per; for (const [k, l] of Q) put(k, a, l, 1, true); }
      else if (m === 'voice') { shut(fs); for (const [k, l] of this.seq(S, L)) put(k, sing.a, l, 1, true); for (let k = 0; k <= 8; k++) co.setStems(1 + 0.4 * k / 8, 1 - k / 8, tB(fs + F * 0.6 * k / 8)); ci.setStems(0.15, 1, tB(fs) - 0.03); ci.setStems(1, 1, tB(L) - 0.06); A._stemsRestore = [co, ci]; }
      else if (m === 'brake') { body(k0); shut(k0); const t = tB(k0), z = tB(E), s = A.piece(co, buf, t, pos(k0), p.rO, z); s.playbackRate.setValueAtTime(p.rO, t); s.playbackRate.linearRampToValueAtTime(0.03, z); }
      else if (m === 'backspin') { body(k0); shut(k0); this.spin(A, co, buf, pos(k0), tB(k0), tB(E)); }
      else if (m === 'scratch') {
        body(fs); shut(fs); const n = S.rate + 1, P = pos(fs), seg = 0.5 * per, rb = this.back(buf, P + seg, seg), d = 0.5 / n, C = new Float32Array(24), top = Math.min(3, seg / (d * u) * 1.5); for (let i = 0; i < 24; i++) C[i] = 0.08 + top * Math.sin(Math.PI * i / 23);
        for (let k = fs; k < E - 0.01; k++) { if (F > 4 && (k - fs) % 4 === 0 && k < L - 2) { put(k, pos(k), 1); continue; } for (let q = 0; q < 2 * n; q++) { const w = k + q * d; if (w + d > E) break; const s = A.piece(co, q % 2 ? rb : buf, tB(w), q % 2 ? 0 : P, 0.01, tB(w + d), 1.1); s.playbackRate.setValueCurveAtTime(C, tB(w), d * u * 0.96); } }
      } else body(EB);
      if (flick) { shut(EB); this.spin(A, co, buf, pos(EB), tB(EB), tB(E)); }
    };
    if (!far) go(O.buffer, (k) => O.posAt(tB(k))); else this.tuned(A, x, go);
    x.lab = { m, fs, E, swapK: x.swapK };
  },
  // il suono dello scratch e del backspin si calcola prima e si suona come un pezzo qualsiasi (scratch.js). Li usano anche gli switch di serie
  buf(D, sr) { const b = ctx.createBuffer(2, D[0].length, sr); for (const c of [0, 1]) b.copyToChannel(D[c] || D[0], c); return b; },
  back(buf, end, dur) { const sr = buf.sampleRate, n = Math.max(1, Math.floor(dur * sr)), e = Math.floor(end * sr), b = ctx.createBuffer(buf.numberOfChannels, n, sr); for (let c = 0; c < b.numberOfChannels; c++) { const s = buf.getChannelData(c), d = b.getChannelData(c); for (let i = 0; i < n; i++) d[i] = s[e - 1 - i] || 0; } return b; },
  spin(A, co, buf, at, t, z) { const sr = buf.sampleRate; return A.piece(co, this.buf(Scratch.spin([buf.getChannelData(0), buf.getChannelData(1)], sr, at, z - t), sr), t, 0, 1, z); },
  // BPM lontani: le ultime battute al tempo del nuovo, con la loro tonalità (stessa strada di Automix.farExit). Se il conto non arriva in tempo si rimanda
  tuned(A, x, go) {
    const { O, p, tS, u, co, lin } = x, per = u * p.rO, n8 = 8, cut = A.loopCut(O, O.posAt(tS), n8 * per), from = Math.max(0.05, cut.end - n8 * per), sr = O.buffer.sampleRate; lin(co.gate.gain, 1, tS - 0.012, 0, tS - 0.004);
    let done = false; const plain = () => { if (!done && !x.dead && !A.tooLate(x)) { done = true; go(O.buffer, (k) => from + (k % n8) * per); } }, wait = (tS - ctx.currentTime - 0.12) * 1000; if (!Stems.ok || wait <= 60) return plain();
    const a = Math.floor((from - 0.05) * sr), n = Math.ceil((n8 * per + 0.15) * sr), timer = setTimeout(plain, wait);
    Promise.all([0, 1].map((c) => Stems.tune(O.buffer.getChannelData(c).slice(a, a + n), -12 * Math.log2(p.rO)))).then((r) => {
      if (done || x.dead || !A.trans || A.trans.O !== O) return; done = true; clearTimeout(timer); const b = ctx.createBuffer(2, r[0].voice.length, sr); r.forEach((q, c) => b.copyToChannel(q.voice, c)); go(b, (k) => from - a / sr + (k % n8) * per);
    }).catch(() => { clearTimeout(timer); plain(); });
  },

  init() { this.grid(); this.load(); }
};
