// La schermata di Effect Lab: la sinapsi al centro, i punti da tirare, l'ascolto. Lo stato S è lo switch: forma, striscia, suono e testi si ricavano da lì.
// Alla chiusura si libera tutto (scheda grafica, brani di prova, tasti): mentre si suona non deve costare niente.
const LabUI = {
  cur: null,
  // avviso breve con, se serve, "Annulla". Sta sopra a tutto, anche alla schermata
  bar(msg, undo) { const o = document.querySelector('.lab-snack'); if (o) o.remove(); const e = document.createElement('div'); e.className = 'lab-snack'; e.setAttribute('role', 'status'); e.append(msg); if (undo) { const b = document.createElement('button'); b.textContent = 'Annulla'; b.onclick = () => { undo(); e.remove(); }; e.append(b); } document.body.append(e); setTimeout(() => e.remove(), undo ? 6000 : 2600); },
  // la costruzione va a passi: un passo, una domanda, e il disegno accende la parte di cui si parla
  STEPS: [['Effetto', 'Che effetto vuoi?', 'Si sente sul brano che esce, poco prima del drop.'], ['Scambio', 'Come si danno il cambio?', 'Il brano nuovo prende il posto del vecchio un pezzo alla volta.'], ['Aggiunta', 'Vuoi aggiungere altro?', 'Un secondo effetto sopra il primo. Puoi anche lasciare così.'], ['Finale', 'Come arriva il drop?', 'L\'ultimo istante prima che il brano nuovo parta pieno.'], ['Salva', 'Dagli un nome', 'Poi lo trovi in cima agli switch.']],
  // che cosa si sente, detto semplice
  EFF: { loop: 'Un pezzo del brano si ripete, sempre più corto.', roll: 'Ripetizioni a raffica: la tensione sale fino al drop.', echo: 'Le ultime note rimbalzano e si allontanano.', reverb: 'Il brano si allarga, come in una stanza enorme.', filter: 'Il suono si svuota dal basso e resta un filo sottile.', scratch: 'La mano sul disco, avanti e indietro a tempo.', backspin: 'Il disco torna indietro di colpo.', brake: 'Il disco rallenta fino a fermarsi.', voice: 'Resta una frase cantata, che si ripete.', cut: 'Spariscono i bassi, poi si stacca netto.' },
  STEP: { loop: 'Quanti beat dura ogni giro', roll: 'Quanti beat dura ogni giro', voice: 'Quanti beat di frase', echo: 'Ogni quanto si ripete', reverb: 'Quanto è grande la stanza', filter: 'Come si muove', scratch: 'Quanto è veloce la mano', backspin: 'Quanto dura', brake: 'Quanto ci mette a fermarsi', cut: 'Quanto resta senza bassi' },
  SECS: { none: 'Lascio solo il primo.', echo: 'Le note rimbalzano.', reverb: 'Il suono si allarga.', filter: 'Si toglie corpo un po\' alla volta.', gate: 'Il suono va a scatti, a tempo.' },
  FINS: { full: 'L\'effetto arriva fino in fondo, poi parte il nuovo.', tail: 'Chi esce lascia una scia che svanisce sul drop.', cut: 'Chi esce resta forte e si ferma di colpo.', vinyl: 'Un colpo di vinile indietro riempie l\'ultimo beat.', gap: 'Un attimo di silenzio, poi il drop.' },
  MIX: { poco: ['Un po\' alla volta', 'Prima gli alti, poi medi e bassi insieme.', { hi: 0, mid: 0.5, low: 0.5 }], meta: ['Tutto a metà', 'Alti, medi e bassi cambiano insieme.', { hi: 0.5, mid: 0.5, low: 0.5 }], fine: ['Tutto alla fine', 'Chi esce tiene i bassi fino al drop.', { hi: 0.5, mid: 0.75, low: 1 }] },
  // la ricetta consigliata per ogni effetto: scegliendolo, il resto è già a posto
  REC: { loop: ['poco', { rate: 1, sec: 'none', amt: 0.55, fade: 0.45, fin: 'vinyl', len: 16 }], roll: ['poco', { rate: 1, sec: 'none', amt: 0.5, fade: 0.3, fin: 'vinyl', len: 16 }], echo: ['meta', { rate: 1, sec: 'none', amt: 0.5, fade: 0.5, fin: 'tail', len: 16 }], reverb: ['meta', { rate: 0, sec: 'none', amt: 0.4, fade: 0.45, fin: 'tail', len: 16 }], filter: ['poco', { rate: 0, sec: 'none', amt: 0.4, fade: 0.3, fin: 'full', len: 32 }], scratch: ['fine', { rate: 1, sec: 'none', amt: 0.5, fade: 0.1, fin: 'cut', len: 16 }], backspin: ['fine', { rate: 1, sec: 'none', amt: 0.4, fade: 0.1, fin: 'cut', len: 16 }], brake: ['fine', { rate: 0, sec: 'none', amt: 0.6, fade: 0.15, fin: 'cut', len: 16 }], voice: ['meta', { rate: 1, sec: 'echo', amt: 0.7, fade: 0.2, fin: 'vinyl', len: 16 }], cut: ['meta', { rate: 1, sec: 'none', amt: 0.5, fade: 0.1, fin: 'full', len: 8 }] },
  rec(m) { const [k, o] = this.REC[m]; return { main: m, ...o, ...this.MIX[k][2] }; },
  HTML: `<div id="lab-stage"><canvas id="lab-cv" aria-label="Lo switch visto da vicino: trascina per girarlo, rotella o due dita per entrare"></canvas><i id="lab-fog"></i><svg id="lab-lines" aria-hidden="true"></svg><div id="lab-caps" aria-hidden="true"><div>Brano che esce</div><div></div><div>Brano che entra</div></div><div id="lab-hands"></div><div id="lab-labels" aria-hidden="true"></div><div id="lab-tags" aria-hidden="true"></div></div>
<h1 class="lab-top">Effect Lab</h1><nav id="lab-steps" aria-label="Passi"></nav>
<div id="lab-more"><button id="lab-mine" class="lab-pill" aria-haspopup="true" title="I tuoi switch">Switch<svg viewBox="0 0 24 24"><path d="M6 9l6 6 6-6"/></svg></button><button id="lab-new" class="lab-pill">Ricomincia</button></div>
<button id="lab-x" class="lab-rd" aria-label="Chiudi" title="Chiudi"><svg viewBox="0 0 24 24"><path d="M7 7l10 10M17 7L7 17"/></svg></button><div id="lab-zoom"><button id="lab-zi" aria-label="Entra" title="Entra"><svg viewBox="0 0 24 24"><path d="M12 5v14M5 12h14"/></svg></button><button id="lab-zo" aria-label="Rivedi tutto" title="Rivedi tutto"><svg viewBox="0 0 24 24"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg></button></div>
<section id="lab-panel" aria-live="off"><div class="lab-q"><h2 tabindex="-1"></h2><p></p></div><div id="lab-body"></div><div id="lab-nav"><button id="lab-back" class="lab-pill">Indietro</button><button id="lab-next" class="lab-pill">Avanti</button></div></section>
<div id="lab-time"><canvas id="lab-strip" aria-label="Lo switch beat per beat. Tocca per ascoltare da lì"></canvas></div>
<div class="lab-bot"><div id="lab-say"><b></b><span></span></div>
<div id="lab-opts"><div class="lab-seg" id="lab-src" role="group" aria-label="Su quali brani ascoltare"></div></div>
<div id="lab-bar"><button id="lab-undo" class="lab-rd" aria-label="Annulla l'ultima modifica" title="Annulla l'ultima modifica"><svg viewBox="0 0 24 24"><path d="M9 14L4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3"/></svg></button><button id="lab-play" class="lab-pill"><svg viewBox="0 0 24 24"><path d="M7 4.5v15l12-7.5z"/></svg><span>Ascolta</span></button></div></div>`,
  open(q) {
  if (this.cur) this.cur.close(); const { STEPS, EFF, MIX, REC } = this;
  const was = document.activeElement, ov = document.createElement('div'); ov.className = 'lab-ov'; ov.tabIndex = -1; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-label', 'Effect Lab'); ov.innerHTML = this.HTML; document.body.append(ov);
  const $ = (q) => ov.querySelector(q), $$ = (q) => [...ov.querySelectorAll(q)], still = Motion.still, small = () => getComputedStyle($('#lab-lines')).display === 'none', bye = new AbortController(), MN = Lab.MAIN, SEC = Lab.SEC, FIN = Lab.FIN;
  // aperto da uno switch salvato (la matita) si modifica quello (edit); aperto dalla porta si crea: si riprende una bozza mai salvata, mai uno già salvato
  let S = { ...Lab.fit(q || (Lab.now && !Lab.now.id && Lab.now) || this.rec('loop')) }, edit = S.id || '', past = [], open = null, step = 0, seenStep = 0, real = false, dead = false;
  const onDecks = () => { const { A, B: D } = decks; return !!(A.buffer && A.a && D.buffer && D.a && A.track && D.track && !A.remote && !D.remote); };
  // dove si ascolta: in cuffia se c'è, nelle casse solo se non sta suonando niente. null = adesso no
  // in pausa (Hold) il motore dei deck è fermo e deve restarlo: l'ascolto va da solo sulle casse del computer (solo)
  let solo = null, C = null; const loud = () => !Hold.on && (decks.A.playing || decks.B.playing), out = () => (Jam.on && !Phones.live ? null : Hold.on ? (solo || (solo = new AudioContext())).destination : Phones.live ? Phones.n.cue : loud() || Automix.trans ? null : master);

  // ---------- testi ----------
  const beat = (t) => { const x = Math.round(t * S.len); return x <= 0 ? 'Subito' : x >= S.len ? 'Sul drop' : x === S.len / 2 ? 'A metà' : 'Beat ' + (x + 1); };
  const P = {
    fade: { t: () => 'Si abbassa', v: () => (S.fade < 0.25 ? 'Tardi' : S.fade < 0.6 ? 'A metà' : 'Presto'), d: 'Quando il brano vecchio comincia a uscire.' },
    hi: { t: () => 'Alti', v: () => beat(S.hi), d: 'Quando gli alti passano al brano nuovo.' }, mid: { t: () => 'Medi', v: () => beat(S.mid), d: 'Quando i medi passano al brano nuovo.' }, low: { t: () => 'Bassi', v: () => beat(S.low), d: 'Passano di scatto, all\'inizio di una battuta.' },
    rate: { t: () => Lab.STEP[S.main][0], v: () => Lab.STEP[S.main][1][S.rate], d: 'Il passo dell\'effetto principale.' }, sec: { t: () => (S.sec === 'none' ? 'Secondo effetto' : SEC[S.sec]), v: () => (S.sec === 'none' ? 'Nessuno' : Math.round(S.amt * 100) + '%'), d: 'Si aggiunge sopra il primo.' },
    fin: { t: () => 'Finale', v: () => FIN[S.fin], d: 'Come si arriva sul drop del nuovo.' }
  }, KEYS = Object.keys(P);
  const snap = (k, x) => (k === 'low' ? Math.round(x * S.len / 4) * 4 / S.len : k === 'hi' || k === 'mid' ? Math.round(x * S.len) / S.len : x);
  // il nome si fa da solo con quello che si è scelto, corto perché nel riquadro Switch si legga intero, e segue ogni cambio anche ripartendo da uno switch
  // salvato. Si ferma solo se il DJ ne scrive uno suo (hand). Un nome salvato che comincia come uno dei nostri ("Voce + Auto Gate lungo") è automatico
  const plainName = (o) => MN[o.main] + (o.sec === 'none' ? '' : ' + ' + (o.sec === 'gate' ? 'Gate' : SEC[o.sec])), OLD = [Lab.BASE.name, 'Notte fonda', 'Filtro lungo', 'Colpo secco', 'Nastro', 'Ultima parola', 'Senza nome'];
  const ours = (t) => OLD.includes(t) || Object.values(MN).some((m) => t === m || t.startsWith(m + ' + ') || /^ \d+$/.test(t.startsWith(m) ? t.slice(m.length) : ''));
  // un nome mai usato da un altro switch; e lo switch già salvato che suona uguale (contano le scelte, non il nome)
  const free = (n, id = S.id) => { const T = Lab.list.filter((x) => x.id !== id).map((x) => x.name); let i = 1, t = n; while (T.includes(t)) t = n.slice(0, 21) + ' ' + ++i; return t; };
  const sound = (o) => JSON.stringify(['main', 'rate', 'sec', 'fin', 'len', 'fade', 'hi', 'mid', 'low'].map((k) => o[k]).concat(o.sec === 'none' ? 0 : o.amt)), twin = () => { const k = sound(Lab.fit(S)); return Lab.list.find((x) => x.id !== S.id && sound(x) === k); };
  const auto = () => { const o = S.id && Lab.list.find((x) => x.id === S.id); if (o && o.main === S.main && o.sec === S.sec) return o.name; const w = twin(); return w ? w.name : free(plainName(S)); };
  const byHand = () => { hand = ours(S.name) ? '' : S.name; }; let hand = ''; byHand(); if (!hand) S.name = auto();
  // com'è adesso lo scambio: una delle tre ricette, o regolato a mano
  const like = (o) => { const a = Lab.fit({ ...S, ...o }); return ['hi', 'mid', 'low'].every((k) => Math.abs(a[k] - S[k]) < 0.02); }, mixNow = () => Object.keys(MIX).find((k) => like(MIX[k][2])), plain = () => { const a = Lab.fit({ ...S, ...LabUI.rec(S.main) }); return ['rate', 'sec', 'amt', 'fade', 'hi', 'mid', 'low', 'fin', 'len'].every((k) => a[k] === S[k]); };

  // ---------- pagina ----------
  $('#lab-steps').innerHTML = STEPS.map(([n], i) => `<button data-i="${i}"><i></i><span>${n}</span><b></b></button>`).join('');
  $('#lab-labels').innerHTML = KEYS.map((k) => `<div class="lab-lb" data-k="${k}"><span></span><b></b></div>`).join('');
  $('#lab-hands').innerHTML = KEYS.map((k) => `<div class="lab-hd" data-k="${k}"></div>`).join(''); $('#lab-lines').innerHTML = KEYS.map((k) => `<line data-k="${k}"/>`).join('');
  $('#lab-src').innerHTML = '<button data-f="">Brani di prova</button><button data-f="1">I tuoi brani</button><button id="lab-dice" aria-label="Altri due brani" title="Altri due brani"><svg viewBox="0 0 24 24"><path d="M4 7h3c5 0 5 10 10 10h3M4 17h3c2 0 3.2-1.600 4.200-3.600M13 9.500C14 8 15 7 17 7h3M17.500 4.500L20 7l-2.500 2.500M17.500 14.500L20 17l-2.500 2.500"/></svg></button>';
  // la sinapsi di solito è già pronta (LabOrg.warm). Se no i comandi si vedono subito e lei arriva appena la scheda video ha finito, senza fermare niente
  let ok = false; const got = LabOrg.take($('#lab-cv')); if (got.ok) ok = true;
  let no3 = false; const flat = () => { LabOrg.born = 1; no3 = true; paint(); };
  const later = () => { if (dead) return; if (!LabOrg.gl && !LabOrg.start(got.cv)) return flat(); const go = () => { if (dead) return; if (!LabOrg.done()) return void setTimeout(go, 16); LabOrg.finish(); ok = true; shaped = ''; icons(); size(); paint(); }; go(); };
  const H = Object.fromEntries($$('.lab-hd').map((e) => [e.dataset.k, e])), LB = Object.fromEntries($$('.lab-lb').map((e) => [e.dataset.k, e])), LN = Object.fromEntries($$('#lab-lines line').map((e) => [e.dataset.k, e])), CP = [...$('#lab-caps').children];
  // le maniglie si vedono solo nel passo di cui parlano
  const WHERE = { rate: 0, fade: 1, hi: 1, mid: 1, low: 1, sec: 2, fin: 3 }, here = (k) => WHERE[k] === step;
  // le icone: la stessa forma del nucleo, in piccolo. Quella scelta e quella sotto il mouse girano
  const icon = (b, a) => { const c = b._c || (b._c = b.querySelector('canvas').getContext('2d')), F = LabOrg.F, id = b.dataset.m, q = LabOrg.seed, co = Math.cos(a), si = Math.sin(a); c.clearRect(0, 0, 52, 52); c.fillStyle = '#cdbfff'; for (let i = 0; i < 230; i++) { const p = F[id](i, q[i * 4], q[i * 4 + 1], q[i * 4 + 2], 1), x = p[0] * co + p[2] * si; c.fillRect(26 + x * 36, 26 - p[1] * 36, 1.7, 1.7); } };
  let RB = []; const icons = () => { RB = $$('#lab-rail button'); if (ok) RB.forEach((b) => icon(b, (b._a = 0.67))); };

  let shaped = '', dTo = 1.45; const DIST = { 8: 1.2, 16: 1.45, 32: 1.8 };
  const form = (m, r) => { if (!ok || m + r === shaped) return; LabOrg.shape(m, r, !shaped || still); shaped = m + r; wake(); };
  // quello che si vede insegue quello che si sceglie: E = bande, ritmo e forza come sono adesso sullo schermo; T = dove sta andando la vista; M = la mano
  const E = { hi: S.hi, mid: S.mid, low: S.low, amt: S.sec === 'none' ? 0 : S.amt, rate: S.rate }, T = { zoom: 1, pan: [0, 0, 0], yaw: LabOrg.yaw, pitch: LabOrg.pitch }, M = { x: 0, y: 0, on: 0 }; let lit = null;
  const GRP = { fade: 0, fin: 1, hi: 2, mid: 3, low: 4, rate: 5, sec: 6 }, light = (k) => { lit = k; if (k) LabOrg.lit[0] = GRP[k]; wake(); };
  const HINT = ['Scegli, poi premi Ascolta: cambia mentre suona.', 'Puoi anche tirare i punti sui fili.', 'Tira il punto in alto per sentirlo di più.', 'Il segno bianco sulla striscia è il drop.', 'A mano lo usi quando vuoi, come gli altri switch.'];
  function paint() {
    for (const k of KEYS) { const s = LB[k].children; s[0].textContent = P[k].t(); s[1].textContent = P[k].v(); }
    const two = !!LabSound.lib() || onDecks(); $$('#lab-src [data-f]').forEach((b) => { b.setAttribute('aria-pressed', !!b.dataset.f === real); if (b.dataset.f) { b.disabled = !two; b.title = two ? 'Ascolta con due brani della tua libreria, ogni volta diversi. I deck non si toccano' : 'Aggiungi almeno due brani alla libreria'; } }); $('#lab-dice').hidden = !real || !LabSound.lib();
    { const N = real && LabSound.src && LabSound.src.names; CP[0].textContent = N ? 'Esce: ' + N[0] : 'Brano che esce'; CP[2].textContent = N ? 'Entra: ' + N[1] : 'Brano che entra'; CP[0]._w = CP[2]._w = 0; }
    $('#lab-say b').textContent = Lab.desc({ ...S, by: '' }); $('#lab-say span').textContent = no3 ? 'Questo browser non mostra il 3D, ma comandi e suono funzionano.' : HINT[step]; $('#lab-undo').disabled = !past.length; dTo = DIST[S.len]; CP[1].textContent = MN[S.main];
    const V = [MN[S.main], S.len + ' beat', S.sec === 'none' ? 'Niente' : SEC[S.sec], FIN[S.fin], same() ? 'Salvato' : S.name]; $$('#lab-steps button').forEach((b, i) => { b.lastChild.textContent = i === 4 && seenStep < 4 && !same() ? '' : V[i]; b.setAttribute('aria-current', i === step ? 'step' : 'false'); b.classList.toggle('ok', i <= seenStep); }); sync();
    form(S.main, S.rate); Object.assign(LabOrg.v, { len: S.len, fade: S.fade }); Lab.now = { ...S }; saved(); strip(); wake();
  }
  const keep = () => { past.push({ ...S }); if (past.length > 60) past.shift(); };
  function set(o, silent) { if (!silent) keep(); S = { ...Lab.fit({ ...S, ...o }) }; if (o.name) byHand(); const m = S.id && S.id !== edit && known(); if (m && sound(m) !== sound(S)) { S.id = S.by = undefined; hand = ''; } /* appena salvato e cambiato ancora: è un altro */ if (!hand || hand !== S.name) S.name = auto(); paint(); cook(); }
  // ascoltando, una scelta si sente subito: si riparte poco prima del punto che cambia
  let jump = null; const hear = (o, k) => { if (playing) jump = k; set(o); };
  const effect = (m) => { if (m === S.main) return; hear(plain() ? LabUI.rec(m) : { main: m }, null); if (playing) jump = S.len - Lab.F(S.len) - 1; ring('nuc', 0.8); };

  // ---------- suono ----------
  let R = null, node = null, amp = null, t0 = 0, playing = false, timer = 0, turn = 0, ready = null;
  // i brani del DJ: due a caso dalla libreria, ogni volta altri. Con meno di due brani pronti, quelli dei deck
  const mine = async () => { try { if (LabSound.lib()) await LabSound.other(!loud()); else { const { A, B: D } = decks, x = A.playing || !D.playing, q = x ? [A, D] : [D, A]; await LabSound.real(...q); LabSound.src.names = q.map((d) => d.track.title || d.track.name); } } catch (e) { real = false; await LabSound.load(); toast('Con questi due brani non riesco: uso quelli di prova'); } if (!dead) paint(); };
  const songs = () => (ready = ready || (real ? mine() : LabSound.load())), now = () => (playing ? (C.currentTime - t0) % R.total : 0), beatAt = (t) => (t - R.t0) / R.u, secAt = (k, r = R) => r.t0 + k * r.u;
  async function cook(fast) { clearTimeout(timer); const me = ++turn; await new Promise((r) => (timer = setTimeout(r, fast ? 0 : 140))); await songs(); if (me !== turn || dead) return; const r = await LabSound.render(S); if (me !== turn || dead) return; const k = playing ? beatAt(now()) : 0, oldL = R ? R.L : r.L, j = jump; jump = null; R = r; if (playing) from(j !== null ? j : k > oldL ? r.L + (k - oldL) : Math.min(k, k < 0 ? k : k / oldL * r.L)); strip(); wake(); }
  function from(k) { // riparte dal beat k con una dissolvenza brevissima, così cambiare un parametro non fa rumore
    const to = out(), c = to ? to.context : ctx; if (c !== C && node) { node.stop(); node = null; } C = c; if (C === solo) solo.resume();
    const t = C.currentTime + 0.02, at = clamp(secAt(k), 0, R.total - 0.1); if (node) { amp.gain.setValueAtTime(1, t); amp.gain.linearRampToValueAtTime(0, t + 0.03); node.stop(t + 0.04); }
    node = C.createBufferSource(); amp = C.createGain(); node.buffer = R.mix; node.loop = true; node.connect(amp); amp.connect(to || master); amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(1, t + 0.03); node.start(t, at); t0 = t - at; playing = true;
  }
  const btn = (txt, d) => { $('#lab-play span').textContent = txt; $('#lab-play path').setAttribute('d', d); };
  function stop() { if (node) { const n = node; amp.gain.setTargetAtTime(0, C.currentTime, 0.015); n.stop(C.currentTime + 0.1); node = null; } playing = false; btn('Ascolta', 'M7 4.5v15l12-7.5z'); wake(); }
  async function play(k = -4) { audio(); resumeAudio(); if (!out()) return LabUI.bar('Un deck sta suonando: metti in pausa, oppure ascolta in cuffia'); if (!R) { btn('Preparo', 'M5 11h3v2H5zM10.5 11h3v2h-3zM16 11h3v2h-3z'); await (cooking || cook(true)); while (!R && !dead) await new Promise((r) => setTimeout(r, 60)); if (dead || !out()) return dead || btn('Ascolta', 'M7 4.5v15l12-7.5z'); } from(k); ring('fade'); btn('Ferma', 'M6 5h4.2v14H6zM13.8 5H18v14h-4.2z'); wake(); }
  $('#lab-play').onclick = () => (playing ? stop() : play());

  // ---------- striscia dei beat: le onde vere dei due brani ----------
  const sc = $('#lab-strip'); let sw = 0, sh = 0; const K0 = -4, X = (k) => 4 + (k - K0) / (S.len + 8.5) * (sw - 8);
  function strip() {
    const r = sc.getBoundingClientRect(), d = Math.min(2, devicePixelRatio || 1); sw = r.width; sh = r.height; if (!sw) return; sc.width = sw * d; sc.height = sh * d; const c = sc.getContext('2d'); c.scale(d, d); const L = S.len, y = sh / 2, a = sh / 2 - 27, fs = Lab.from(S);
    if (R && R.L === L) { const pk = 0.62; for (let x = X(K0); x < X(L + 4); x += 2) { const k = K0 + (x - 4) / (sw - 8) * (L + 8.5), t = secAt(k), i = Math.floor(t * R.W); let va = 0, vb = 0; for (let j = 0; j < 3; j++) { va = Math.max(va, R.env[0][i + j] || 0); vb = Math.max(vb, R.env[1][i + j] || 0); } va = Math.min(1, (va / pk) ** 0.55); vb = Math.min(1, (vb / pk) ** 0.55); c.fillStyle = k >= fs && k < L ? '#9a8cff' : '#3fa2ff'; c.fillRect(x, y - 1 - a * va, 1.4, a * va); c.fillStyle = '#ff7a3d'; c.fillRect(x, y + 1, 1.4, a * vb); } }
    for (let k = 0; k <= L; k++) { if (L > 16 && k % 2 && sw < 700) continue; c.fillStyle = k % 4 ? 'rgba(255,255,255,.1)' : 'rgba(255,255,255,.28)'; c.fillRect(X(k), 24, 1, sh - 48); } c.fillStyle = '#fff'; c.fillRect(X(L) - 1, 18, 2.5, sh - 36);
    c.font = '620 13.5px "Archivo MM"'; let last = -99; const put = (t, x, yy, col) => { if (x < last) return; c.fillStyle = col; c.fillText(t, x, yy); last = x + c.measureText(t).width + 8; };
    if (step === 1) { const M = new Map(); for (const [k, n] of [['hi', 'Alti'], ['mid', 'Medi'], ['low', 'Bassi']]) { const b = Math.round(S[k] * L); M.set(b, M.has(b) ? M.get(b) + ', ' + n.toLowerCase() : n); } for (const [b, n] of [...M].sort((p, q) => p[0] - q[0])) { c.fillStyle = '#cbbcff'; c.fillRect(X(b), 18, 1.5, sh - 42); if (b < L) put(n, X(b), 13, '#cbbcff'); else { c.textAlign = 'right'; c.fillText(n, X(b) - 6, 13); c.textAlign = 'left'; } } }
    else if (put('Insieme', X(0), 13, '#a3a9b7'), S.main === 'loop' || S.main === 'voice' || S.main === 'roll') { let p = 0; const F = { 0.5: '1/2', 0.25: '1/4', 0.125: '1/8', 0.0625: '1/16' }; Lab.seq(S).forEach(([k, l], i) => { if (l !== p) put((i ? '' : MN[S.main] + ' ') + (F[l] || l), X(k), 13, '#cbbcff'); p = l; }); } else put(MN[S.main], X(fs), 13, '#cbbcff');
    if (step !== 1 && L < 32 && (S.fin === 'gap' || Lab.flick(S))) put(S.fin === 'gap' ? 'Vuoto' : 'Vinile', X(L - 1), 13, '#cbbcff'); last = -99; for (let k = 0; k < L; k += 4) put(String(k + 1), X(k), sh - 6, '#a3a9b7'); put('Drop', X(L), sh - 6, '#fff');
    if (R && playing) { const k = beatAt(now()); if (k > K0 && k < L + 4) { c.fillStyle = '#fff'; c.fillRect(X(k) - 1, 18, 2, sh - 36); c.beginPath(); c.arc(X(k), 18, 4, 0, 7); c.fill(); } }
  }
  sc.onclick = (e) => { const r = sc.getBoundingClientRect(); play(clamp(K0 + (e.clientX - r.left - 4) / (sw - 8) * (S.len + 8.5), K0, S.len + 4)); };

  // ---------- posto di maniglie e scritte ----------
  const at = (k) => { const D = LabOrg.D; if (k === 'fade') return [-D, 0, 0]; if (k === 'fin') return [D, 0, 0]; if (k === 'sec') return [0, 0.72 + 0.43 * E.amt, 0]; if (k === 'rate') { const q = 0.56 - E.rate * 0.07; return [0, -q * 0.72, q * 0.7]; } return LabOrg.arc({ hi: 0, mid: 1, low: 2 }[k], clamp(E[k], 0.13, 0.87)); };
  const OFF = { fade: [-34, 0.56], fin: [0, -0.98], hi: [-60, -64], mid: [70, -78], low: [0, 58], sec: [110, -14], rate: [-104, 40] }, SIDE = 396;
  function place() {
    const w = LabOrg.w, h = LabOrg.h, sm = small(), x0 = sm ? 0 : SIDE - 10, top = w <= 1180 ? 176 : 118, box = []; let low = h - 300; if (!w) return;
    // i tre nomi, sempre: chi esce, l'effetto, chi entra
    { const D = LabOrg.D, c = [-D, 0, D].map((x) => LabOrg.to([x, 0, 0])), y = Math.max(...c.map((q) => q[1] + 1.02 * q[3])); low = clamp(y, 60, h - 282) - 26; CP.forEach((e, i) => { const q = c[i], W = e._w || (e._w = e.offsetWidth), yy = sm ? h - 22 : clamp(y, 60, h - 282), v = q[0] > x0 && q[0] < w && q[2] > 0.15; e.style.visibility = v ? '' : 'hidden'; e.style.transform = `translate(${clamp(q[0] - W / 2, x0 + 8, w - W - 8).toFixed(1)}px,${yy.toFixed(1)}px)`; }); }
    for (const k of KEYS) { if (!here(k)) { H[k].style.visibility = LB[k].style.visibility = LN[k].style.visibility = 'hidden'; continue; }
      const p = LabOrg.to(at(k)), vis = p[2] > 0.15 && (sm ? p[0] > 0 && p[0] < w && p[1] > 0 && p[1] < h : p[0] > x0 && p[0] < w - 20 && p[1] > 60 && p[1] < h - 245); H[k].style.transform = `translate(${p[0]}px,${p[1]}px)`; H[k].style.visibility = vis ? '' : 'hidden'; if (sm) continue; const o = OFF[k], e = LB[k], W = e._w || (e._w = e.offsetWidth), x = p[0] + o[0], y = p[1] + (k === 'fade' || k === 'fin' ? Math.max(-230, o[1] * p[3]) : o[1]); box.push({ k, x: clamp(x, x0 + 10 + W / 2, w - 100 - W / 2), y: clamp(y, top, low), W, p, vis }); }
    if (sm) return; for (let n = 0; n < 5; n++) { for (let i = 0; i < box.length; i++) for (let j = 0; j < i; j++) { const a = box[i], b = box[j], ox = (a.W + b.W) / 2 + 8 - Math.abs(a.x - b.x), oy = 46 - Math.abs(a.y - b.y); if (ox > 0 && oy > 0) { const s = a.y >= b.y ? 1 : -1; a.y += s * oy / 2; b.y -= s * oy / 2; } }
      for (const q of box) for (const o of box) { const ox = q.W / 2 + 16 - Math.abs(q.x - o.p[0]), oy = 37 - Math.abs(q.y - o.p[1]); if (o.vis && ox > 0 && oy > 0) q.y += (q.y >= o.p[1] ? 1 : -1) * oy; } }
    for (const q of box) { q.y = clamp(q.y, top, low); LB[q.k].style.transform = `translate(${(q.x - q.W / 2).toFixed(1)}px,${(q.y - 19).toFixed(1)}px)`; LB[q.k].style.visibility = LN[q.k].style.visibility = q.vis ? '' : 'hidden'; const l = LN[q.k]; l.setAttribute('x1', q.p[0]); l.setAttribute('y1', q.p[1]); l.setAttribute('x2', q.x); l.setAttribute('y2', q.y); }
  }
  // entrando si leggono i particolari: i beat sui fili e i pezzi del nucleo
  const TG = Array.from({ length: 44 }, () => { const e = document.createElement('div'); e.className = 'lab-tg'; e.style.display = 'none'; $('#lab-tags').append(e); return e; });
  function tags() {
    const a = clamp((LabOrg.zoom - 1.9) / 0.9, 0, 1); let n = 0; const put = (p, t) => { if (n >= TG.length) return; const q = LabOrg.to(p); const sm = small(); if (q[2] < 0.15 || q[0] < (sm ? 0 : SIDE) || q[0] > LabOrg.w - (sm ? 60 : 130) || q[1] < (sm ? 24 : 120) || q[1] > LabOrg.h - (sm ? 0 : 260)) return; const e = TG[n++]; if (e._t !== t) e.textContent = e._t = t; e.style.display = ''; e.style.opacity = a; e.style.transform = `translate(${q[0] + 9}px,${q[1] - 22}px)`; };
    if (a > 0) { const B = ['Alti', 'Medi', 'Bassi'], T = [S.hi, S.mid, S.low], j = S.len > 16 ? 4 : 2; for (let b = 0; b < 3; b++) for (let k = 0; k < S.len; k += j) { const u = (k + 0.5) / S.len; put(LabOrg.arc(b, u), `${k + 1} ${B[b].toLowerCase()} ${u < T[b] ? 'vecchio' : 'nuovo'}`); } if (['loop', 'voice', 'roll'].includes(S.main)) P.rate.v().split(', ').forEach((t, i) => put([0, [0.56, 0.36, 0.17][i] * 0.8, 0.2], (i ? 'poi ' : 'prima ') + 'giri da ' + t)); }
    for (; n < TG.length; n++) if (TG[n].style.display !== 'none') TG[n].style.display = 'none'; else break;
  }

  // ---------- disegno: fermo non lavora, girando va piano, suonando segue la musica ----------
  // se la scheda grafica fatica si abbassa la finezza, mai la fluidità
  let slow = 0, seen = 0; const pace = (ms) => { if (ms > 200 || LabOrg.q <= 0.5 || LabOrg.born < 1) return; seen++; if (ms > 24) slow++; if (seen >= 50) { if (slow > 30 && LabOrg.dpr > 1) { LabOrg.q = Math.max(0.5, LabOrg.q - 0.2); LabOrg.size(); } seen = slow = 0; } };
  const ring = (k, f = 1) => { if (still || !ok) return; const q = LabOrg.to(k === 'nuc' ? [0, 0, 0] : at(k)); LabOrg.wave(q[0], q[1], f); wake(); };
  let think = 0, reply = -1, dropped = false, over = null, raf = 0, last = 0, hot = 0, la = 1, lb = 1, fx = 0.6; 
  // un giro solo, sempre: chi chiama wake da dentro il giro non ne fa partire un altro. Prima si sommavano, e dopo 20 secondi il tempo correva 18 volte
  let inside = false; const next = () => { if (!raf && !dead) raf = requestAnimationFrame(tick); }, wake = () => { hot = performance.now(); if (!inside) next(); };
  function tick(t) { raf = 0; if (dead || document.hidden) return; inside = true; let more = false; try { more = frame(t); } finally { inside = false; } if (more) next(); }
  function frame(t) {
    if (playing && (!out() || out().context !== C)) { stop(); LabUI.bar('Il deck è ripartito: ascolto fermato'); } const busy = playing || t - hot < 1200 || LabOrg.morph < 1 || LabOrg.born < 1; if (!busy && t - last < 31) return true;
    const gone = t - last, dt = Math.min(0.06, gone / 1000 || 0.016); last = t; if (busy) pace(gone); let A = 1 - 0.55 * S.fade, B = 0.85, X2 = 0.55, k = -9, fl = 0;
    if (playing && R) { const s = now(), i = Math.floor(s * R.W), g = (e) => { let v = 0; for (let j = -2; j < 4; j++) v = Math.max(v, e[i + j] || 0); return clamp((v / 0.33) ** 0.6, 0, 1); }; k = beatAt(s); A = g(R.env[0]); B = g(R.env[1]); X2 = k >= S.len / 2 && k < Lab.end(S) ? 0.45 + 0.75 * A : 0.08; if (k >= S.len) fl = Math.exp(-(k - S.len) * 1.1); }
    const q = 1 - Math.exp(-dt * 2.6); la += (A - la) * q; lb += (B - lb) * q; fx += (X2 - fx) * q; LabOrg.D += (dTo - LabOrg.D) * (still ? 1 : 1 - Math.exp(-dt * 7)); Object.assign(LabOrg.v, { la, lb, fx, beat: k, flash: still ? 0 : fl, sec: S.sec === 'none' ? 0 : 1, amt: S.amt });
    // tutto insegue con la stessa molla; lo zoom si muove come 1/zoom, così il punto sotto il mouse resta fermo
    const sm = (r) => (still ? 1 : 1 - Math.exp(-dt * r)), o = LabOrg, a = sm(20), b = sm(18); for (const x of ['hi', 'mid', 'low', 'rate']) E[x] += (S[x] - E[x]) * a; E.amt += ((S.sec === 'none' ? 0 : S.amt) - E.amt) * a; Object.assign(o.v, { hi: E.hi, mid: E.mid, low: E.low });
    o.zoom = 1 / (1 / o.zoom + (1 / T.zoom - 1 / o.zoom) * b); o.pan = o.pan.map((v, i) => v + (T.pan[i] - v) * b); o.yaw += (T.yaw - o.yaw) * b; o.pitch += (T.pitch - o.pitch) * b;
    o.born = still ? 1 : Math.min(1, o.born + (ok ? dt / 0.9 : 0)); o.lit[1] += ((lit ? 1 : 0) - o.lit[1]) * sm(14); { const f = o.foc, g = FOCUS[step]; f[0] = g[0]; f[1] = g[1]; f[2] += (g[2] - f[2]) * sm(5); } const m = o.mouse, p = o.spot(M.x, M.y), c = sm(18); if (m[2] < 0.03) { m[0] = p[0]; m[1] = p[1]; } m[0] += (p[0] - m[0]) * c; m[1] += (p[1] - m[1]) * c; m[2] += ((still ? 0 : M.on) - m[2]) * sm(10);
    // il colpo: la cassa dell'ascolto, oppure il brano che è in onda sui deck
    let kick = 0; if (!still) { if (playing && R) kick = Math.exp(-((k % 1 + 1) % 1) * 4.5) * 0.8; } o.v.kick += (kick - o.v.kick) * sm(28); if (fl > 0.6 && !dropped) ring('fin'); dropped = fl > 0.6;
    // da ferma pensa: una luce parte da una parte e poco dopo un'altra risponde
    if (!still && o.born >= 1 && t > think) { const w = ['fade', 'nuc', 'fin'], i = Math.random() * 3 | 0, z = reply < 0 ? i : (reply + 1 + (Math.random() * 2 | 0)) % 3, h = hot; ring(w[z], reply < 0 ? 0.42 : 0.3); hot = h; think = t + (reply < 0 ? 1400 : 7000 + Math.random() * 5000); reply = reply < 0 ? z : -1; }
    for (const x of RB) if (!still && ok && (x === over || x.dataset.m === S.main)) icon(x, (x._a += dt * (x === over ? 0.7 : 0.15)));
    if (ok) { LabOrg.draw(still ? 0 : dt); place(); tags(); } if (playing) strip();
    return !still || busy;
  }
  document.addEventListener('visibilitychange', wake, { signal: bye.signal });
  function size() { LabOrg.size(); const sm = small(); if (sm) { LabOrg.fw = LabOrg.w - 16; LabOrg.fh = LabOrg.h - 20; LabOrg.cx = 0; LabOrg.cy = 0; } else { LabOrg.fw = LabOrg.w - SIDE - 90; LabOrg.fh = LabOrg.h - 400; LabOrg.cx = (SIDE - 60) / 2; LabOrg.cy = 110 + LabOrg.fh / 2 - LabOrg.h / 2; } for (const k of KEYS) LB[k]._w = 0; for (const e of CP) e._w = 0; strip(); wake(); }
  const ro = new ResizeObserver(() => dead || size()); ro.observe($('#lab-stage'));

  // ---------- girare ed entrare ----------
  const cv = $('#lab-cv'), pts = new Map(); let pinch = 0;
  const zoomAt = (x, y, f) => { const o = LabOrg, z0 = T.zoom, z1 = clamp(z0 * f, 1, 9), c = o.cam(), base = c.f / (c.z * o.zoom) * o.h / 2, k0 = base * z0, k1 = base * z1, dx = (x - o.w / 2 - o.cx) * (1 / k0 - 1 / k1), dy = -(y - o.h / 2 - o.cy) * (1 / k0 - 1 / k1), cy = Math.cos(T.yaw), sy = Math.sin(T.yaw), cp = Math.cos(T.pitch), sp = Math.sin(T.pitch); T.zoom = z1; if (z1 >= z0) T.pan = [T.pan[0] + cy * dx + sp * sy * dy, T.pan[1] + cp * dy, T.pan[2] + sy * dx - sp * cy * dy]; else { const s = z1 <= 1.001 ? 0 : (z1 - 1) / (z0 - 1); T.pan = T.pan.map((v) => v * s); } wake(); };
  let vx = 0, vy = 0, when = 0, far = 0;
  cv.onpointerdown = (e) => { shut(); cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); pinch = vx = vy = far = 0; };
  cv.onpointermove = (e) => { const p = pts.get(e.pointerId); if (!p) return; const n = [e.clientX, e.clientY]; if (pts.size === 1) { const dx = (n[0] - p[0]) * 0.006, dy = (n[1] - p[1]) * 0.006, t = performance.now(), d = Math.max(4, t - when); when = t; vx += (dx / d - vx) * 0.4; vy += (dy / d - vy) * 0.4; far += Math.abs(n[0] - p[0]) + Math.abs(n[1] - p[1]); T.yaw += dx; T.pitch = clamp(T.pitch + dy, -1.4, 1.4); } pts.set(e.pointerId, n); if (pts.size === 2) { const [a, b] = [...pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]), r = cv.getBoundingClientRect(); if (pinch) zoomAt((a[0] + b[0]) / 2 - r.left, (a[1] + b[1]) / 2 - r.top, d / pinch); pinch = d; } wake(); };
  cv.onpointerup = cv.onpointercancel = (e) => { // lasciata in corsa continua un poco; un clic fermo manda un'onda
    const one = pts.size === 1; pts.delete(e.pointerId); pinch = 0; if (!one || e.type !== 'pointerup') return; const r = cv.getBoundingClientRect(); if (far < 5) { if (!still && ok) { LabOrg.wave(e.clientX - r.left, e.clientY - r.top); wake(); } } else if (!still && performance.now() - when < 60) { T.yaw += clamp(vx * 90, -0.4, 0.4); T.pitch = clamp(T.pitch + clamp(vy * 90, -0.25, 0.25), -1.4, 1.4); wake(); } };
  // la mano: i filamenti si tendono verso il mouse, i fasci si scostano. Col dito solo mentre tocca
  ov.addEventListener('pointermove', (e) => { const r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top; M.x = x; M.y = y; M.on = open || e.target.closest('#lab-panel,.lab-bot,#lab-steps,#lab-time,#lab-more') ? 0 : e.target.closest('.lab-hd') ? 0.45 : 1; wake(); }, { passive: true });
  const off = (e) => { if (e.type === 'pointerleave' || e.pointerType !== 'mouse') { M.on = 0; wake(); } }; ov.addEventListener('pointerleave', off); ov.addEventListener('pointerup', off); ov.addEventListener('pointercancel', off);
  ov.addEventListener('wheel', (e) => { if (!e.target.closest('#lab-stage') && (small() || !e.target.closest('.lab-lb'))) return; e.preventDefault(); // anche sopra punti e scritte
    const r = cv.getBoundingClientRect(); zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-clamp(e.deltaY, -120, 120) * 0.0022)); }, { passive: false });
  $('#lab-zi').onclick = () => zoomAt(LabOrg.w / 2 + LabOrg.cx, LabOrg.h / 2 + LabOrg.cy, 1.6); $('#lab-zo').onclick = () => { LabOrg.yaw = Math.atan2(Math.sin(LabOrg.yaw), Math.cos(LabOrg.yaw)); Object.assign(T, { zoom: 1, pan: [0, 0, 0], yaw: -0.18, pitch: 0.1 }); wake(); }; // tutto intero, in ogni passo

  // ---------- tirare i punti ----------
  for (const k of KEYS) { const e = H[k]; let d = null;
    e.onpointerdown = (v) => { v.preventDefault(); shut(); e.setPointerCapture(v.pointerId); e.classList.add('on'); d = { x: v.clientX, y: v.clientY, s: { ...S }, moved: false }; };
    e.onpointermove = (v) => {
      if (!d) return; const dx = v.clientX - d.x, dy = v.clientY - d.y; if (!d.moved && Math.hypot(dx, dy) < 4) return; if (!d.moved) { d.moved = true; keep(); }
      const o = LabOrg.to([0, 0, 0]), a = LabOrg.to([-LabOrg.D, 0, 0]), b = LabOrg.to([LabOrg.D, 0, 0]), ax = [b[0] - a[0], b[1] - a[1]], len = Math.hypot(...ax) || 1, along = (dx * ax[0] + dy * ax[1]) / len, r = cv.getBoundingClientRect(), mx = v.clientX - r.left, my = v.clientY - r.top; let n = {};
      if (k === 'fade') n.fade = clamp(d.s.fade + along / (len * 0.45), 0, 1);
      else if (k === 'hi' || k === 'mid' || k === 'low') { let best = 1e9, u0 = 0; for (let i = 0; i <= 64; i++) { const q = LabOrg.to(LabOrg.arc({ hi: 0, mid: 1, low: 2 }[k], 0.13 + 0.74 * i / 64)), m = Math.hypot(q[0] - mx, q[1] - my); if (m < best) { best = m; u0 = i / 64; } } n[k] = snap(k, u0); }
      else if (k === 'sec') { const q = LabOrg.to([0, 1, 0]), l = Math.hypot(q[0] - o[0], q[1] - o[1]) || 1, up = ((mx - o[0]) * (q[0] - o[0]) + (my - o[1]) * (q[1] - o[1])) / l / l, amt = clamp((up - 0.7) / 0.45, 0, 1); n = amt < 0.04 ? { sec: 'none' } : { amt, sec: S.sec === 'none' ? (S.main === 'echo' ? 'reverb' : 'echo') : S.sec }; }
      else if (k === 'rate') n.rate = clamp(Math.round(d.s.rate + (Math.hypot(d.x - r.left - o[0], d.y - r.top - o[1]) - Math.hypot(mx - o[0], my - o[1])) / 30), 0, 3);
      else { const L = Object.keys(FIN); n.fin = L[clamp(L.indexOf(d.s.fin) + Math.round(along / 55), 0, 3)]; }
      if (Object.keys(n).some((x) => n[x] !== S[x])) set(n, true);
    };
    e.onpointerup = e.onpointercancel = () => { e.classList.remove('on'); if (!e.matches(':hover')) light(null); if (d && d.moved) ring(k, 0.7); d = null; }; e.onpointerenter = (v) => { if (v.pointerType === 'mouse' && !ov.querySelector('.lab-hd.on')) light(k); }; e.onpointerleave = () => { if (!e.classList.contains('on')) light(null); }; }

  // ---------- il passo in corso: la domanda, le scelte, Avanti ----------
  const shut = () => { if (!open) return; open.el.remove(); open.by.setAttribute('aria-expanded', 'false'); open = null; };
  function panel(by, html, k) { const was = open && open.k === k; shut(); if (was) return null; const el = document.createElement('div'); el.id = 'lab-pop'; el.innerHTML = html; ov.append(el); if (!small()) { const r = by.getBoundingClientRect(); el.style.left = clamp(r.right - 264, 12, innerWidth - 276) + 'px'; el.style.top = r.bottom + 10 + 'px'; } open = { el, by, k }; by.setAttribute('aria-expanded', 'true'); return el; }
  const FOCUS = [[5, 5, 1], [2, 4, 0.8], [5, 6, 1], [1, 1, 1], [0, 8, 0]], FRAME = [[1.22, 0], [1, 0], [1.22, 0], [1.25, 0.62], [1, 0]]; // gruppi del disegno da tenere accesi, e quanto ci si avvicina
  const TIP = '<em>Consigliato</em>', row = (k, n, d, tip) => `<button class="lab-row" data-o="${k}"><b>${n}</b>${tip ? TIP : ''}<small>${d}</small></button>`, range = (id, t) => `<label class="lab-sl"><span>${t}</span><b></b><input type="range" id="r-${id}" min="0" max="100" aria-label="${t}"></label>`, know = (t) => `<div class="k">${t}</div>`;
  const BODY = [
    () => `<div id="lab-rail" role="group" aria-label="Effetto">${Object.entries(MN).map(([k, n]) => `<button data-m="${k}"><canvas width="52" height="52"></canvas>${n}</button>`).join('')}</div><p id="lab-what"></p>${know('<span id="lab-rt"></span>')}<div id="lab-rate" class="lab-two" role="group"></div>`,
    () => `${know('Quanto dura')}<div class="lab-seg" id="lab-len" role="group" aria-label="Durata">${[8, 16, 32].map((n) => `<button data-n="${n}">${n} beat</button>`).join('')}</div><div id="lab-mix" role="group" aria-label="Scambio">${Object.entries(MIX).map(([k, m]) => row(k, m[0], m[1], k === REC[S.main][0])).join('')}</div>${know('Oppure a mano')}${range('hi', 'Alti')}${range('mid', 'Medi')}${range('low', 'Bassi')}${range('fade', 'Chi esce si abbassa')}`,
    () => `<div id="lab-sec" role="group" aria-label="Secondo effetto">${Object.entries(SEC).filter(([k]) => k !== S.main).map(([k, n]) => row(k, k === 'none' ? 'Niente' : n, LabUI.SECS[k], k === REC[S.main][1].sec)).join('')}</div>${range('amt', 'Quanto si sente')}`,
    () => `<div id="lab-fin" role="group" aria-label="Finale">${Object.entries(FIN).filter(([k]) => k !== 'gap' || S.fin === 'gap').map(([k, n]) => row(k, n, LabUI.FINS[k], k === REC[S.main][1].fin)).join('')}</div>`,
    () => `<input id="lab-name" maxlength="24" aria-label="Nome dello switch" spellcheck="false" autocomplete="off"><p id="lab-twin" role="status" hidden></p><div id="lab-sum">${STEPS.slice(0, 4).map(([n], i) => `<button data-i="${i}"><span>${n}</span><b></b></button>`).join('')}</div>${know('L\'Automix può sceglierlo da solo')}<div class="lab-seg" id="lab-use" role="group" aria-label="Quanto spesso">${Lab.USE.map((n, i) => `<button data-u="${i}">${n}</button>`).join('')}</div><button class="lab-pill w" id="lab-save">Salva</button><button class="lab-pill" id="lab-copy">Salva come nuovo</button>`
  ];
  const on = (q, f) => $$(q).forEach((b) => b.setAttribute('aria-pressed', f(b.dataset)));
  let peeked = null, ratesOf = ''; const what = () => { const e = $('#lab-what'); if (e) e.textContent = EFF[peeked || S.main]; };
  function sync() { // stato del pannello, senza rifarlo: così un cursore tirato resta in mano
    if (step === 0) { on('#lab-rail button', (d) => d.m === S.main); what(); if (ratesOf !== S.main) { ratesOf = S.main; $('#lab-rt').textContent = LabUI.STEP[S.main]; $('#lab-rate').innerHTML = Lab.STEP[S.main][1].map((n, i) => `<button data-r="${i}">${n}</button>`).join(''); } on('#lab-rate button', (d) => +d.r === S.rate); }
    if (step === 1) { const m = mixNow(); on('#lab-len button', (d) => +d.n === S.len); on('#lab-mix button', (d) => d.o === m); }
    if (step === 2) { on('#lab-sec button', (d) => d.o === S.sec); $('#r-amt').parentNode.style.visibility = S.sec === 'none' ? 'hidden' : ''; }
    if (step === 3) on('#lab-fin button', (d) => d.o === S.fin);
    if (step === 4) { const n = $('#lab-name'); if (document.activeElement !== n) n.value = S.name; [MN[S.main] + ' ' + Lab.STEP[S.main][1][S.rate].toLowerCase(), S.len + ' beat, ' + (mixNow() ? MIX[mixNow()][0].toLowerCase() : 'a mano'), S.sec === 'none' ? 'Niente' : SEC[S.sec] + ' ' + Math.round(S.amt * 100) + '%', FIN[S.fin]].forEach((t, i) => ($$('#lab-sum b')[i].textContent = t)); on('#lab-use button', (d) => +d.u === S.use); }
    $$('#lab-body input[type=range]').forEach((r) => { const k = r.id.slice(2), v = Math.round(S[k] * 100); if (document.activeElement !== r || Math.abs(+r.value - v) > 7) r.value = v; r.style.setProperty('--p', r.value + '%'); const t = k === 'amt' ? v + '%' : P[k].v(); r.previousSibling.textContent = t; r.setAttribute('aria-valuetext', t); }); saved();
  }
  function goto(i, quiet) {
    shut(); step = clamp(i, 0, 4); seenStep = Math.max(seenStep, step); ov.dataset.step = step; peeked = over = null; ratesOf = ''; light(null); const [, h, p] = STEPS[step]; $('#lab-panel h2').textContent = h; $('#lab-panel .lab-q p').textContent = p; $('#lab-body').innerHTML = BODY[step](); $('#lab-panel').scrollTop = 0; $('#lab-back').style.visibility = step ? '' : 'hidden'; $('#lab-next').hidden = step === 4; icons(); wire();
    if (!small()) { const f = FRAME[step]; T.zoom = f[0]; T.pan = [f[1] * DIST[S.len], 0, 0]; } paint(); if (!quiet) { $('#lab-panel h2').focus({ preventScroll: true }); if (small()) ov.scrollTo({ top: 0 }); }
  }
  function wire() {
    for (const b of RB) { b.onclick = () => effect(b.dataset.m); b.onpointerenter = (e) => { if (e.pointerType !== 'mouse') return; over = b; peeked = b.dataset.m; what(); wake(); }; b.onpointerleave = () => { if (over !== b) return; over = peeked = null; what(); }; } // passandoci sopra si legge cosa fa e gira la sua icona: il disegno cambia al clic
    const pick = (q, f) => { const e = $(q); if (e) e.onclick = (v) => { const b = v.target.closest('button'); if (b) f(b.dataset); }; }, L = () => S.len;
    pick('#lab-rate', (d) => hear({ rate: +d.r }, L() - Lab.F(L()) - 1)); pick('#lab-mix', (d) => hear(MIX[d.o][2], -1)); pick('#lab-sec', (d) => hear({ sec: d.o }, L() - Lab.F(L()) - 1)); pick('#lab-fin', (d) => hear({ fin: d.o }, L() - 4)); pick('#lab-sum', (d) => goto(+d.i));
    pick('#lab-len', (d) => { const n = +d.n, m = mixNow(); if (n === S.len) return; keep(); S.len = n; set(m ? MIX[m][2] : { hi: snap('hi', S.hi), mid: snap('mid', S.mid), low: snap('low', S.low) }, true); if (T.pan[0]) T.pan = [FRAME[step][1] * DIST[n], 0, 0]; });
    pick('#lab-use', (d) => { S.use = +d.u; Lab.now = { ...S }; paint(); });
    $$('#lab-body input[type=range]').forEach((r) => { const k = r.id.slice(2); let first = true; r.oninput = () => { if (first) { keep(); first = false; } set({ [k]: snap(k, r.value / 100) }, true); }; r.onchange = () => { first = true; r.value = Math.round(S[k] * 100); r.style.setProperty('--p', r.value + '%'); }; r.onpointerenter = () => light(k === 'amt' ? 'sec' : k); r.onpointerleave = () => light(null); });
    const n = $('#lab-name'); if (n) { n.oninput = () => { S.name = n.value.slice(0, 24); hand = Lab.clean(S.name, 24); Lab.now = { ...S }; saved(); }; n.onblur = () => { S.name = Lab.clean(S.name, 24) || auto(); hand = hand && S.name; paint(); }; $('#lab-save').onclick = () => keepIt(); $('#lab-copy').onclick = () => keepIt(true); }
  }
  $('#lab-steps').onclick = (e) => { const b = e.target.closest('button'); if (b) goto(+b.dataset.i); }; $('#lab-next').onclick = () => goto(step + 1); $('#lab-back').onclick = () => goto(step - 1);
  $('#lab-src').onclick = (e) => { const b = e.target.closest('button'); if (!b || b.disabled) return; if (b.id === 'lab-dice') { if (b.classList.contains('on')) return; b.classList.add('on'); ready = null; jump = -4; return void cook().finally(() => b.classList.remove('on')); } if (!!b.dataset.f === real) return; real = !!b.dataset.f; ready = null; paint(); cook(); };
  $('#lab-mine').onclick = () => { const L = Lab.list, el = panel($('#lab-mine'), '<h2>I tuoi switch</h2><div class="op">' + L.map((m, i) => `<button data-i="${i}" aria-pressed="${m.id === S.id}">${m.name}</button>`).join('') + '</div>', 'mine'); if (el) el.onclick = (e) => { const b = e.target.closest('button'); if (b) { const m = L[+b.dataset.i]; edit = m.id; set({ id: undefined, by: undefined, ...m }); goto(0); } }; };
  $('#lab-new').onclick = () => { keep(); S = { ...Lab.fit(LabUI.rec('loop')) }; edit = hand = ''; S.name = auto(); seenStep = 0; goto(0); cook(); };
  $('#lab-undo').onclick = () => { if (!past.length) return; shut(); S = past.pop(); if (S.name !== hand) hand = ''; paint(); cook(); };
  // ---------- salvare ----------
  const known = () => S.id && Lab.list.find((m) => m.id === S.id), same = () => { const m = known(); return !!m && JSON.stringify(Lab.fit(S)) === JSON.stringify(m); };
  function saved() {
    $('#lab-mine').hidden = !Lab.list.length; const b = $('#lab-save'); if (!b) return; const w = same() ? null : twin(), t = same() ? 'Salvato' : w ? 'Rinominalo' : known() ? 'Salva le modifiche' : 'Salva'; if (b.textContent !== t) b.textContent = t;
    $('#lab-copy').hidden = !!w || !known() || S.id !== edit; const e = $('#lab-twin'); e.hidden = !w; if (w) e.textContent = `Questo effetto esiste già: è "${w.name}". Se vuoi, scrivi qui sopra un altro nome e rinominalo.`;
  }
  function keepIt(fresh) {
    if (!fresh && same()) return; let w = twin(), q; if (fresh && !w && sound(known()) === sound(Lab.fit(S))) { LabUI.bar(`Questo effetto esiste già: è "${known().name}". Cambia qualcosa per farne uno nuovo`); return; }
    if (w) { const n = Lab.clean(S.name, 24); if (!n || Lab.list.some((x) => x.name === n)) { const e = $('#lab-name'); e.focus(); e.select(); return; } q = Lab.save({ ...w, name: n }); if (!q) return; S = { ...q }; hand = S.name; Lab.grid(); paint(); LabUI.bar(`Ora si chiama "${q.name}"`); return; }
    if (fresh) { S = { ...S, id: undefined, by: undefined }; S.name = hand ? free(hand) : auto(); } q = Lab.save(S); if (!q) return; if (fresh) edit = ''; S = { ...q }; if (!hand) byHand(); Automix.fxChoice = q.id; Lab.grid(); paint(); shut(); ring('nuc', 1.5); LabUI.bar(`"${q.name}" è tra i tuoi switch`);
  }
  // ---------- tastiera e chiusura. I tasti non devono arrivare ai deck ----------
  document.addEventListener('keydown', (e) => {
    const typing = e.target.id === 'lab-name'; e.stopPropagation();
    if (e.key === 'Escape') { e.preventDefault(); if (open) shut(); else if (typing) e.target.blur(); else close(); }
    else if (e.key === 'Enter' && typing) e.target.blur();
    else if (e.code === 'Space' && !(e.target.closest && e.target.closest('button,input'))) { e.preventDefault(); $('#lab-play').click(); }
    else if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !typing) { e.preventDefault(); $('#lab-undo').click(); }
    else if (e.key === 'Tab') { const L = [...ov.querySelectorAll('button:not(:disabled),input')].filter((x) => x.offsetParent && getComputedStyle(x).visibility !== 'hidden'), a = L[0], z = L[L.length - 1], f = document.activeElement; if (!ov.contains(f) || (e.shiftKey ? f === a : f === z)) { e.preventDefault(); (e.shiftKey ? z : a).focus(); } }
  }, { capture: true, signal: bye.signal });
  document.addEventListener('keyup', (e) => e.stopPropagation(), { capture: true, signal: bye.signal });
  ov.addEventListener('pointerdown', (e) => { if (open && !open.el.contains(e.target) && !open.by.contains(e.target)) shut(); }, true);
  function close() {
    if (dead) return; dead = true; bye.abort(); clearTimeout(timer); cancelAnimationFrame(raf); ro.disconnect(); if (node) { amp.gain.setTargetAtTime(0, C.currentTime, 0.015); try { node.stop(C.currentTime + 0.1); } catch (e) { } node = null; } if (solo) setTimeout(() => solo.close(), 200); R = null; if (LabOrg.gl) LabOrg.close(); LabSound.free(); Lab.store(); LabUI.cur = null;
    ov.inert = true; ov.classList.add('bye'); setTimeout(() => ov.remove(), still ? 0 : 240); if (was && was.isConnected) was.focus({ preventScroll: true });
  }
  $('#lab-x').onclick = close; ov.addEventListener('click', (e) => { if (e.detail && !dead && e.target.closest('button')) ov.focus({ preventScroll: true }); }); // dopo un clic la barra spaziatrice torna ad Ascolta

  LabOrg.born = still ? 1 : 0; if (!ok) requestAnimationFrame(() => setTimeout(later)); goto(0, true); size(); T.zoom = LabOrg.zoom = small() ? 1 : FRAME[0][0]; ov.focus({ preventScroll: true }); let cooking = null; document.fonts.ready.then(() => { if (dead) return; for (const e of [...Object.values(LB), ...CP]) e._w = 0; strip(); wake(); setTimeout(() => dead || (cooking = cook(true)), 200); });
  LabUI.cur = { get S() { return S; }, get R() { return R; }, get k() { return R ? beatAt(now()) : null; }, get real() { return real; }, get playing() { return playing; }, get step() { return step; }, goto, set, play, stop, close, E, T, think() { think = 0; } };
  }
};
