/* Aggiornare l'app Windows da dentro: tasto in alto, riquadro con la barra di avanzamento, riavvio.
   Scarica e installa electron/main.js; qui si mostra a che punto è. Nel browser window.mmUpdate non c'è e non compare niente. */
const AppUpdate = {
  s: { state: 'none' }, box: null,
  IC: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M5 19.5h14"/></svg>',
  async boot() {
    const U = window.mmUpdate; if (!U) return; const btn = $('#updBtn');
    btn.onclick = () => (this.box ? this.close() : this.open());
    document.addEventListener('pointerdown', (e) => { if (this.box && !this.box.contains(e.target) && !btn.contains(e.target)) this.close(); }, true);
    U.onChange((s) => this.set(s));
    const s = await U.get(); this.cur = s.current; this.set(s);
    // dopo un aggiornamento lo si dice una volta, così si sa che è andato a buon fine
    try { const old = localStorage.getItem('mmVersion'); if (old && old !== s.current) toast('MixMafia aggiornata alla versione ' + s.current, 5000); localStorage.setItem('mmVersion', s.current); } catch (e) { }
  },
  playing: () => Jam.decks().some((d) => d.playing) || Automix.on,
  // perché adesso non si può riavviare
  wait() { return this.playing() ? 'Ferma prima la musica' : Rec.on || Rec.busy ? 'Ferma prima la registrazione' : B2B.active ? 'Esci prima dalla jam' : ''; },
  set(s) {
    const was = this.s.state; this.s = { ...this.s, ...s }; const st = this.s.state;
    // si apre da solo solo appena si avvia l'app e a musica ferma; durante un set resta il tasto in alto
    if (st === 'new' && was === 'none' && !this.box && performance.now() < 60e3 && !this.playing() && $('#settings').hidden) this.open();
    if (st === 'ready' && was === 'down' && !this.box) toast('Aggiornamento pronto: riavvia quando vuoi', 4500);
    this.paint(was);
  },
  mb: (b) => Math.max(1, Math.round(b / 1048576)),
  left() {
    const { total: t, done: d, speed: v } = this.s; if (!t || !v || d >= t) return ''; const s = (t - d) / v;
    return s < 50 ? 'meno di un minuto' : s < 90 ? 'circa un minuto' : `circa ${Math.round(s / 60)} minuti`;
  },
  // titolo, riga sotto, tasto bianco, tasto per rimandare
  view() {
    const s = this.s, v = 'MixMafia ' + s.version;
    return {
      new: ['È uscita ' + v, `Hai la ${this.cur}.${s.size ? ` Sono al massimo ${this.mb(s.size)} MB` : ' Si scarica'} e puoi suonare mentre scarica.`, 'Aggiorna', 'Più tardi'],
      down: ['Scarico ' + v, '', '', ''],
      ready: [v + ' è pronta', 'Si chiude e si riapre da sola. Se rimandi, si installa quando chiudi l\'app.', 'Riavvia adesso', 'Più tardi'],
      installing: ['Installo ' + v, 'MixMafia si chiude e si riapre da sola in meno di un minuto. Non aprirla tu.', '', ''],
      error: ['Download interrotto', 'Controlla la rete e riprova. La versione che hai funziona come prima.', 'Riprova', 'Più tardi']
    }[s.state];
  },
  paint(was) {
    const st = this.s.state, btn = $('#updBtn'), pc = Math.floor(Math.min(100, this.s.percent || 0)); btn.hidden = st === 'none'; if (st === 'none') return this.close();
    const txt = { new: 'Aggiorna', down: pc + '%', ready: 'Riavvia', installing: 'Installo', error: 'Riprova' }[st];
    if (btn.dataset.st !== st) { btn.dataset.st = st; btn.innerHTML = this.IC + '<span></span>'; btn.title = { new: 'C\'è una versione nuova di MixMafia', down: 'Sto scaricando l\'aggiornamento', ready: 'L\'aggiornamento è pronto', installing: 'MixMafia si riapre da sola', error: 'Aggiornamento non scaricato' }[st]; }
    btn.lastChild.textContent = txt;
    const m = this.box; if (!m) return;
    if (was !== st || !m.firstChild) {
      const [t, p, go, no] = this.view(), had = m.contains(document.activeElement);
      m.innerHTML = `<h3></h3><p aria-live="polite"></p>${st === 'down' || st === 'installing' ? '<div class="up-bar" role="progressbar" aria-label="Avanzamento" aria-valuemin="0" aria-valuemax="100"><i></i></div>' : ''}${go ? `<div class="up-act"><button class="up-no">${no}</button><button class="up-go">${go}</button></div>` : ''}`;
      m.querySelector('h3').textContent = t; m.querySelector('p').textContent = p;
      if (go) { m.querySelector('.up-no').onclick = () => this.close(); m.querySelector('.up-go').onclick = () => this.go(); if (had) m.querySelector('.up-go').focus(); } else if (had) m.focus();
    }
    const bar = m.querySelector('.up-bar'); if (!bar) return;
    const full = st === 'installing' ? 100 : pc; bar.setAttribute('aria-valuenow', full); bar.firstChild.style.transform = `scaleX(${full / 100})`;
    if (st === 'down') { const l = this.left(); m.querySelector('p').textContent = this.s.total ? `${pc}%, ${Math.round(this.s.done / 1048576)} di ${this.mb(this.s.total)} MB${l ? ', ' + l : ''}` : 'Un attimo…'; }
  },
  go() {
    const st = this.s.state; if (st === 'new' || st === 'error') return mmUpdate.download();
    if (st !== 'ready') return; const w = this.wait(); if (w) return toast(w + ', poi riavvia.', 4000);
    mmUpdate.install();
  },
  open() {
    if (this.s.state === 'none') return; const btn = $('#updBtn'), m = this.box = document.createElement('div'); m.className = 'up-box'; m.tabIndex = -1; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', 'Aggiornamento di MixMafia');
    // la tastiera qui non deve arrivare ai deck (spazio, frecce); Esc chiude
    m.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') { this.close(); btn.focus(); } };
    btn.hidden = false; document.body.append(m); this.paint(); btn.setAttribute('aria-expanded', 'true');
    const b = btn.getBoundingClientRect(); m.style.top = b.bottom + 8 + 'px'; m.style.left = Math.max(8, Math.min(b.right - m.offsetWidth, innerWidth - m.offsetWidth - 8)) + 'px';
  },
  close() { if (this.box) this.box.remove(); this.box = null; $('#updBtn').setAttribute('aria-expanded', 'false'); }
};
