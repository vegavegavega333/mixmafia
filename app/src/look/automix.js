// ---------- riquadro Automix: comandi, stato e coda ----------
// I <select> restano nella pagina (nascosti) e sono la fonte dei valori: telecomando, prove e codice leggono e scrivono lì.
const AutomixUI = {
  ENERGY: { climb: 'M3 18h5v-5h5V8h5V4h3', keep: 'M3 12h18', up: 'M4 18L20 6', down: 'M4 6l16 12', wave: 'M3 12c3-9 6-9 9 0s6 9 9 0' },
  SHORT: { auto: 'Auto', 8: '2', 16: '4', 32: '8', 64: '16' },
  svg: (d) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`,

  // disegnino di ogni switch: blu il brano che esce, arancio quello che entra
  FXG: {
    bassswap: ['M2 6h20c8 0 4 12 12 12h20', 'M2 18h20c8 0 4-12 12-12h20'], xfilter: ['M2 6c26 0 30 2 52 14', 'M2 20C24 8 30 6 54 6'],
    eqblend: ['M2 5h12v5h13v5h13v5h14', 'M2 20h12v-5h13v-5h13V5h14'], vocalswap: ['M2 8q4-7 8 0t8 0 8 0 8 0', 'M2 19h28c8 0 8-12 24-12'],
    breakdown: ['M2 6c14 0 16 12 30 12', 'M24 18c14 0 16-12 30-12'], looproll: ['M2 18V8h12v10M18 18V8h8v10M30 18V8h4v10', 'M2 21h30c8 0 10-15 22-15'],
    weave: ['M2 7h12c5 0 5 10 10 10h6c5 0 5-10 10-10h14', 'M2 17h12c5 0 5-10 10-10h6c5 0 5 10 10 10h14'],
    hook: ['M2 12h2M6 7v10M9 4v16M12 9v6M18 7v10M21 4v16M24 9v6M31 8v8M34 6v12M41 10v4M46 11v2', 'M2 22h26c10 0 12-15 26-15'],
    roll: ['M3 6v12M13 6v12M21 6v12M27 6v12M31 6v12M34 6v12', 'M40 18V6h14'], echo: ['M3 4v16M12 6v12M21 8v8M30 10v4M39 11v2', 'M2 22c30 0 34-16 52-16'],
    brake: ['M2 6h22c8 0 11 4 12 13', 'M38 19V6h16'], tapestop: ['M2 6c18 0 30 2 36 14', 'M40 20V6h14'],
    backspin: ['M2 7h22c14 0 14 13 3 13-9 0-9-10 0-10', 'M42 20V6h12'], scratch: ['M2 12l5-7 5 14 5-14 5 14 5-14 5 14 4-7', 'M40 19V6h14'],
    filter: ['M2 18C24 18 34 14 42 3', 'M2 22c30 0 34-14 52-14'], reverb: ['M2 7c20 0 30 3 42 12M2 7c18 0 24 5 32 12M2 7c12 0 17 6 22 12', 'M34 19c8 0 8-13 20-13'],
    slam: ['M2 6h12v12h14', 'M30 20V4h24'], silence: ['M2 6h18v13', 'M36 19V6h18']
  },
  fxGlyph(id) { const g = this.FXG[id] || this.FXG[Lab.twin(id)]; return g ? `<svg class="fxg" viewBox="0 0 56 24" preserveAspectRatio="xMinYMid" fill="none" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path class="o" d="${g[0]}"/><path class="i" d="${g[1]}"/></svg>` : ''; },

  init() {
    this.seg('#amLen', (o) => this.SHORT[o.value] || o.text);
    this.seg('#amPace', (o) => o.text);
    this.seg('#amEnergy', (o) => this.svg(this.ENERGY[o.value]) + `<span class="tl">${o.text}</span>`, 'am-en');
    this.step('#amPoint'); this.step('#amSwitch');
    // le regolazioni si scelgono prima del set: stanno in una riga che dice cosa è cambiato, la coda resta in vista
    const m = $('#amMore'); try { m.open = localStorage.getItem('mmAmMore') === '1'; } catch (e) { }
    m.addEventListener('toggle', () => { try { localStorage.setItem('mmAmMore', m.open ? '1' : '0'); } catch (e) { } });
    $('#amAuto').addEventListener('change', () => this.sum()); this.sum();
  },
  // solo ciò che non è di partenza; se è tutto di partenza, "Automatico"
  sum() {
    const t = (id) => { const s = $(id), o = s.selectedOptions[0], d = [...s.options].find((x) => x.defaultSelected) || s.options[0]; return !o || o === d ? '' : o.text; }, len = t('#amLen'), pace = t('#amPace');
    const L = [$('#amAuto').checked ? '' : 'Parziale', len, pace && 'Ritmo ' + pace.toLowerCase(), t('#amEnergy'), t('#amPoint'), t('#amSwitch'), Styles.cur && !Styles.trial ? 'by ' + Styles.cur.by : ''].filter(Boolean), s = L.join(', ') || 'Automatico', e = $('#amSum');
    if (e.textContent !== s) { e.textContent = s; e.title = s; } e.classList.toggle('set', !!L.length);
  },
  // chiama paint ogni volta che il valore cambia, anche quando lo scrive il codice
  bind(sel, face) {
    const paint = () => { face(); this.sum(); };
    const pd = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value');
    Object.defineProperty(sel, 'value', { configurable: true, get() { return pd.get.call(this); }, set(v) { pd.set.call(this, v); paint(); } });
    sel.addEventListener('change', paint); new MutationObserver(paint).observe(sel, { childList: true, attributes: true, subtree: true, attributeFilter: ['hidden'] });
    sel.classList.add('am-src'); sel.tabIndex = -1; sel.setAttribute('aria-hidden', 'true'); paint();
  },
  set(sel, v) { if (sel.value === v) return; sel.value = v; sel.dispatchEvent(new Event('change')); },
  seg(id, face, cls) {
    const sel = $(id), box = document.createElement('div'), name = sel.previousElementSibling.textContent;
    box.className = 'seg am-seg ' + (cls || ''); box.setAttribute('role', 'group'); box.setAttribute('aria-label', name);
    box.innerHTML = [...sel.options].map((o) => `<button data-v="${o.value}" title="${o.text}" aria-label="${o.text}">${face(o)}</button>`).join('');
    sel.after(box);
    box.onclick = (e) => { const b = e.target.closest('button'); if (b) this.set(sel, b.dataset.v); };
    this.bind(sel, () => { for (const b of box.querySelectorAll('button')) { const on = b.dataset.v === sel.value; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on); } });
  },
  step(id) {
    const sel = $(id), box = document.createElement('div'), name = sel.previousElementSibling.textContent;
    box.className = 'hcar am-step';
    box.innerHTML = `<button class="hprev" aria-label="${name}: precedente">${this.svg('M15 5l-7 7 7 7')}</button><button class="hsel" aria-haspopup="listbox" aria-expanded="false"><span class="hn"></span></button><button class="hnext" aria-label="${name}: successivo">${this.svg('M9 5l7 7-7 7')}</button>`;
    sel.after(box);
    const mid = box.querySelector('.hsel'); let dir = 0;
    const go = (d) => { const o = [...sel.options].filter((x) => !x.hidden); const i = o.findIndex((x) => x.value === sel.value); dir = d; this.set(sel, o[(i + d + o.length) % o.length].value); dir = 0; };
    box.querySelector('.hprev').onclick = () => go(-1); box.querySelector('.hnext').onclick = () => go(1);
    mid.onclick = () => this.menu(sel, mid, name);
    mid.onkeydown = (e) => { if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); e.stopPropagation(); this.menu(sel, mid, name); } };
    this.bind(sel, () => {
      const o = sel.selectedOptions[0], t = o ? o.text : '', was = mid.dataset.t; if (was === t) return;
      mid.dataset.t = t; mid.setAttribute('aria-label', `${name}: ${t}`);
      const n = document.createElement('span'); n.className = 'hn ' + (was == null ? '' : dir < 0 ? 'p' : 'n'); n.textContent = t; mid.replaceChildren(n);
    });
  },
  menu(sel, anchor, name) {
    this.pop(anchor, name, [...sel.options].filter((o) => !o.hidden).map((o) => [o.value, o.text]), sel.value, (v) => this.set(sel, v), anchor.parentNode);
  },
  // menu a comparsa: voci [valore, testo], quella scelta e cosa fare al clic. "box" è il riquadro a cui si allinea
  pop(anchor, name, list, value, pick, box = anchor) {
    if (this.close) { const same = this.close.a === anchor; this.close(); if (same) return; }
    const m = document.createElement('div'); m.className = 'am-menu'; m.setAttribute('role', 'listbox'); m.setAttribute('aria-label', name); m.tabIndex = -1;
    m.innerHTML = list.map(([v, t]) => `<button role="option" data-v="${escapeHtml(v)}" aria-selected="${v === value}">${escapeHtml(t)}</button>`).join('');
    document.body.append(m);
    const r = box.getBoundingClientRect(), below = innerHeight - r.bottom - 14, above = r.top - 14, want = m.scrollHeight + 2, up = below < Math.min(want, 240) && above > below;
    m.style.width = Math.max(r.width, 210) + 'px'; m.style.left = Math.min(r.left, innerWidth - Math.max(r.width, 210) - 8) + 'px'; m.style.maxHeight = Math.min(want, 340, up ? above : below) + 'px';
    if (up) { m.style.bottom = innerHeight - r.top + 6 + 'px'; m.classList.add('up'); } else m.style.top = r.bottom + 6 + 'px';
    anchor.setAttribute('aria-expanded', 'true');
    const items = [...m.children], cur = items.find((b) => b.dataset.v === value) || items[0];
    cur.scrollIntoView({ block: 'center' }); cur.focus({ preventScroll: true });
    const out = (e) => { if (!m.contains(e.target) && !anchor.contains(e.target)) close(); };
    const close = (back) => { removeEventListener('pointerdown', out, true); removeEventListener('resize', close); anchor.setAttribute('aria-expanded', 'false'); this.close = null; m.classList.add('bye'); setTimeout(() => m.remove(), 140); if (back === true) anchor.focus({ preventScroll: true }); };
    close.a = anchor; this.close = close;
    addEventListener('pointerdown', out, true); addEventListener('resize', close);
    m.onclick = (e) => { const b = e.target.closest('button'); if (!b) return; close(true); pick(b.dataset.v); };
    m.onkeydown = (e) => { // i tasti del menu non devono arrivare ai deck
      e.stopPropagation(); const i = items.indexOf(document.activeElement);
      if (e.key === 'Escape' || e.key === 'Tab') { e.preventDefault(); close(true); }
      const j = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
      if (j != null) { e.preventDefault(); items[(j + items.length) % items.length].focus(); }
    };
  },

  // ---------- stato: brano in onda, brano che arriva, quanto manca ----------
  idle(t) { const el = $('#amState'); el._h = null; el._k = null; el.classList.remove('live'); el.innerHTML = `<div class="am-msg">${t}</div>`; },
  card(d, t, sub, cls) {
    return `<div class="am-t ${cls}" data-d="${d}" data-cov="${t.id}">${covHtml(t)}<div><b>${escapeHtml(t.title)}</b><span>${sub}</span></div>${Jam.on ? `<em class="nm">${escapeHtml(Jam.label(decks[d]))}</em>` : `<em>${d}</em>`}</div>`;
  },
  status(am, msg) {
    const inc = am.incoming, id = inc ? inc.id : ''; if (document.body.dataset.amin !== id) document.body.dataset.amin = id; // a switch partito, in libreria torna il tasto del deck che entra
    const el = $('#amState'), O = am.lead, now = ctx.currentTime;
    // appena finito lo switch il brano dopo sta arrivando: si cambia una volta sola, quando c'è, invece di accorciarsi e riallungarsi
    if (!msg && !am.trans && am._loading && el._k && performance.now() - (am._endAt || -9e9) < 1500) return;
    let h = msg ? `<div class="am-msg">${msg}</div>` : '', txt = '', prog = 0, key = '';
    const mx = am.trans || Jam.trans; if (mx) {
      const tr = mx, to = Math.max(0, Math.ceil((tr.tStart - now) / tr.bd));
      if (now < tr.tStart) txt = `${tr.kind === 'blend' ? 'entra' : 'drop'} tra ${to} beat`;
      else { const k = clamp((now - tr.tStart) / tr.bd, 0, Math.max(1, tr.L)); prog = tr.L ? k / tr.L : 1; txt = tr.ib ? `intro · drop tra ${Math.max(0, Math.ceil(tr.L - k))} beat` : tr.L ? (k < tr.L / 2 ? 'blend' : 'bassi scambiati') : 'drop'; }
      if (tr.O.track && tr.I.track) { key = 'mix' + tr.O.track.id + '>' + tr.I.track.id; h += this.card(tr.O.id, tr.O.track, 'Esce', 'now') + this.bar(tr.O.id, tr.I.id) + this.card(tr.I.id, tr.I.track, 'Entra', 'next') + `<div class="am-chips"><span class="chip strong">${STYLE_NAMES[tr.style]}</span>${Sign.say ? `<span class="chip">Soul · ${Sign.say}</span>` : ''}</div>`; }
    } else if (O && O.track) {
      key = 'on' + O.track.id; h += this.card(O.id, O.track, O.playing ? 'In onda' : 'In pausa', 'now');
      const p = am.plan, nt = am.to.track;
      if (p && O.a && nt) {
        const left = Math.max(0, O.timeAtPos(O.posOfBeat(am.prepBeat(p))) - now), ent = am.entryOf(nt), tk = O.track.id + '>' + nt.id;
        if (!this.wait || this.wait.k !== tk || left > this.wait.max) this.wait = { k: tk, max: left };
        prog = this.wait.max ? 1 - left / this.wait.max : 1; txt = fmtDur(left); key = 'on' + tk;
        h += this.bar(O.id, am.to.id) + this.card(am.to.id, nt, `${p.iBpm.toFixed(0)} BPM · ${p.keyLabel}`, 'next') +
          `<div class="am-chips">${Sign.say ? `<span class="chip strong">Soul · ${Sign.say}</span>` : ''}<span class="chip strong">${STYLE_NAMES[p.style]}</span><span class="chip" title="${p.where}">${p.where.split(' (')[0].split(' · ')[0]}</span><button class="chip am-whole" data-whole aria-pressed="${!!am.whole}" title="Lo switch parte solo alla fine di questo brano. Vale solo per lui">Lascia finire</button></div>` +
          `<div class="am-entry"><span class="am-k">Ingresso</span><div class="seg mini am-seg">${Object.entries(ENTRY_NAMES).map(([k, v]) => `<button data-ent="${k}" class="${k === ent ? 'on' : ''}">${v}</button>`).join('')}</div></div>`;
      } else if (O.remote) h += Jam.waiting();
      else h += `<div class="am-msg">${am._re ? `Cambio al volo: preparo «${escapeHtml(am._re.t.title)}», intanto il deck ${O.id} continua.` : !O.a ? 'Sto analizzando questo brano, poi preparo il prossimo.' : $('#amAuto').checked ? 'Nessun altro brano: resta questo fino alla fine.' : 'Automix parziale: carica tu il prossimo brano.'}</div>`;
    }
    // si riscrive solo quando cambia qualcosa di vero; tempo e barra si aggiornano a parte
    if (el._h !== h) {
      el._h = h; el.innerHTML = h; el.classList.add('live'); el.classList.toggle('swap', el._k !== key); el._k = key; this.covers(el);
      el._left = el.querySelector('.am-left'); el._bar = el.querySelector('.am-bar i');
    }
    const t = el._left, i = el._bar;
    if (t && t.textContent !== txt) t.textContent = txt;
    const x = (Math.round(clamp(prog, 0, 1) * 250) / 250).toFixed(3); if (i && i._x !== x) { i._x = x; i.style.transform = `scaleX(${x})`; }
    // l'asterisco sul tasto fa uno scatto a ogni battuta
    if (O && O.a && O.playing) { const b = Math.floor(O.beatOf(O.pos) / 4); if (b !== this.beat) { this.beat = b; this.turn = (this.turn || 0) + 60; const st = this._star || (this._star = $('#amToggle .am-star')); if (st) st.style.transform = `rotate(${this.turn}deg)`; } }
  },
  bar: (d, to) => `<div class="am-bar${d === 'B' && (!to || to === 'A') ? ' ba' : ''}"${to && d + to !== 'AB' && d + to !== 'BA' ? ` style="--from:${deckVar(d)};--to:${deckVar(to)};--mid:color-mix(in srgb,${deckVar(d)},${deckVar(to)})"` : ''}><i></i><span class="am-left"></span></div>`,

  // coda della jam, sopra a quella dell'Automix: è la stessa della scheda Collega
  jam() {
    let b = $('#amJam'); if (!b) { if (!Jam.on) return; b = document.createElement('div'); b.id = 'amJam'; $('#amState').after(b); b.addEventListener('click', (e) => { const x = e.target.closest('[data-cn]'); if (x) B2B.click(x.dataset.cn, x); }); B2B.core.bindDrag(b); }
    b.hidden = !Jam.on; if (Jam.on && !B2B.core.dragging) { if (!b.firstElementChild) b.append(document.createElement('div')); B2B.core.fillJam(b.firstElementChild); }
  },

  // ---------- coda ----------
  queue(am) {
    const el = $('#queue'), at = new Map(), nodes = new Map(), seen = {}, vis = !!el.offsetParent;
    const cut0 = el.querySelector('.am-cut'), still = matchMedia('(prefers-reduced-motion:reduce)').matches;
    for (const d of el.children) if (d.dataset.k) { nodes.set(d.dataset.k, d); if (vis && at.size < 40) at.set(d.dataset.k, d.offsetTop + this.shift(d)); }
    const first = !el._n && !nodes.size; el._n = am.queue.length;
    $('#amCount').textContent = am.queue.length;
    for (const h of el.querySelectorAll('.hint')) h.remove();
    const hint = (c, t) => { const h = document.createElement('div'); h.className = c; h.textContent = t; el.prepend(h); };
    if (!am.queue.length) hint('hint am-empty', 'Vuota: il prossimo brano lo scelgo dalla libreria.');
    const mine = SetPath.fixed(am.queue), some = mine < am.queue.length; // brani del DJ in testa, poi quelli del percorso
    if (am.queueSource && mine) hint('hint', am.queueSource); else if (some && !mine) hint('hint', 'Il percorso che ho in mente. Sposta o togli quello che vuoi.');
    // i riquadri già presenti si tengono: a ogni passaggio esce solo il primo, rifarne centinaia ferma lo schermo
    const b = (a, tt, p) => `<button class="qb" data-qa="${a}" title="${tt}" aria-label="${tt}">${this.svg(p)}</button>`, list = [];
    am.queue.slice(0, 150).forEach((t, i) => { // con tutta la libreria in coda bastano i primi
      const n = seen[t.id] = (seen[t.id] || 0) + 1, k = t.id + '.' + n, h = `<span class="n"></span>${covHtml(t)}<span class="t"><b>${escapeHtml(t.title)}</b><span>${t.a ? +trackBpm(t).toFixed(1) : '--'}${SetPath.auto(t) && SetPath.roles.get(t.id) ? ` · <i class="am-role ${SetPath.roles.get(t.id)}">${SetPath.ROLE[SetPath.roles.get(t.id)]}</i>` : ''}</span></span>${t.a ? keyChip(t.a.key.camelotNum, t.a.key.camelotLetter) : ''}<button class="entry" data-qe="" title="Ingresso del brano">${ENTRY_NAMES[t.entry || 'auto']}</button><span class="qbs">${b('up', 'Sposta su', 'M6 15l6-6 6 6')}${b('down', 'Sposta giù', 'M6 9l6 6 6-6')}${b('rm', 'Togli dalla coda', 'M7 7l10 10M17 7L7 17')}</span>`;
      let d = nodes.get(k); nodes.delete(k);
      if (!d) { d = document.createElement('div'); d.className = 'qitem'; d.dataset.k = k; d.dataset.cov = t.id; }
      if (d._h !== h) { d._h = h; d.innerHTML = h; d._i = -1; }
      if (d._i !== i) { d._i = i; d.firstChild.textContent = i + 1; for (const e of d.querySelectorAll('[data-qa]')) e.dataset.i = i; d.querySelector('.entry').dataset.qe = i; }
      list.push(d);
    });
    // chi esce scivola via: verso l'alto se va sul deck, di lato se è stato tolto
    let gone = 0;
    for (const d of nodes.values()) {
      const y = at.get(d.dataset.k); if (y == null || still) { d.remove(); continue; }
      const id = +d.dataset.cov, up = [decks.A, decks.B].some((x) => x.track && x.track.id === id) || (SetPath.next && SetPath.next.id === id) || (y < 60 && am._loading);
      delete d.dataset.k; d.classList.add('bye'); d.style.top = y + 'px';
      d.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: up ? 'translateY(-26px) scale(.96)' : 'translateX(34px) scale(.97)' }], { duration: 240, delay: Math.min(gone++, 8) * 18, easing: 'cubic-bezier(.4,0,.8,.4)', fill: 'both' }).onfinish = () => d.remove();
    }
    if (cut0) cut0.remove();
    let cur = el.querySelector('.qitem:not(.bye)'); for (const d of list) { if (d === cur) cur = cur.nextElementSibling; else el.insertBefore(d, cur); }
    if (mine && some && mine < list.length) { const c = cut0 || document.createElement('div'); c.className = 'am-cut'; c.textContent = SetPath.picks.length ? 'Poi brani simili ai tuoi' : 'Poi il percorso'; el.insertBefore(c, list[mine]); if (!cut0 && vis && !still) c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 300 }); }
    if (am.queue.length > list.length) { const h = document.createElement('div'); h.className = 'hint'; h.textContent = `e altri ${am.queue.length - list.length} brani`; el.append(h); }
    this.covers(el);
    if (!vis || still) return;
    const spring = 'cubic-bezier(.34,1.45,.5,1)', ease = 'cubic-bezier(.2,.8,.2,1)', top = list.slice(0, 40).map((d) => d.offsetTop);
    // onda dall'alto in basso: ogni riga parte un attimo dopo quella sopra; chi risale passa davanti agli altri
    const held = this.held; this.held = null; let n = 0;
    top.forEach((y1, i) => {
      const d = list[i], y = at.get(d.dataset.k);
      if (d._mv && y !== y1) d._mv.cancel();
      if (y == null) d._mv = d.animate([{ opacity: 0, transform: first ? 'translateY(18px)' : 'translateX(46px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 420, delay: Math.min(n++, 10) * 32, easing: ease, fill: 'backwards' });
      else if (Math.abs(y - y1) > 0.5) {
        const up = held != null ? +d.dataset.cov === held : y - y1 > 60, from = `translateY(${y - y1}px)`, o = { duration: 460 + Math.min(Math.abs(y - y1), 300) * 0.5, delay: held != null ? 0 : Math.min(n++, 10) * 22, easing: Math.abs(y - y1) > 60 ? 'cubic-bezier(.3,1.14,.4,1)' : spring, fill: 'backwards' };
        d._mv = d.animate([{ transform: from }, { transform: 'none' }], o);
        d.classList.add('mv'); d.classList.toggle('lift', up); clearTimeout(d._lf); d._lf = setTimeout(() => d.classList.remove('mv', 'lift'), o.duration + o.delay);
        if (up) { const c = d.querySelector('.cov'); c.animate([{ transform: 'none' }, { transform: 'scale(1.22) rotate(-7deg)', offset: 0.35 }, { transform: 'none' }], { duration: o.duration, delay: o.delay, easing: 'ease-in-out' }); }
      }
    });
  },
  // di quanto è spostata in questo momento una riga che si sta ancora muovendo: la nuova animazione riparte da lì, senza salti
  shift(d) { return d._mv && d._mv.playState === 'running' ? new DOMMatrix(getComputedStyle(d).transform).m42 : 0; },
  // copertine non ancora lette: solo le prime della lista
  covers(el) {
    if (typeof Cover === 'undefined') return;
    for (const d of [...el.querySelectorAll('[data-cov]')].slice(0, 14)) {
      const t = byId(d.dataset.cov); if (!t || t.cover !== undefined) continue;
      Cover.get(t).then((u) => { const c = d.querySelector('.cov'); if (u && c) { c.classList.remove('none'); c.style.backgroundImage = `url('${u}')`; } }).catch(() => {});
    }
  }
};
