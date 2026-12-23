// ======================= Meno tasti a vista =======================
// Inserito da build.js dentro app.js. Regola di Vega: ciò che si usa mentre si suona resta sempre visibile e fermo;
// si raccoglie solo ciò che si regola prima o ogni tanto, con un clic e apertura immediata, mai da solo.
const Tidy = {
  deck(d) {
    const el = d.el, b = el.querySelector('.dmoreb'), m = el.querySelector('.dmore'), sel = m.querySelector('.range'), R = [...m.querySelectorAll('[data-r]')];
    const mark = () => R.forEach((x) => x.classList.toggle('on', x.dataset.r === sel.value));
    const out = (e) => { if (!m.contains(e.target) && !b.contains(e.target)) close(); };
    const key = (e) => { if (e.key === 'Escape') { e.stopPropagation(); close(); b.focus(); } };
    const close = () => { m.hidden = true; b.setAttribute('aria-expanded', 'false'); removeEventListener('pointerdown', out, true); removeEventListener('keydown', key, true); removeEventListener('resize', close); };
    b.onclick = () => {
      if (!m.hidden) return close();
      mark(); m.hidden = false; const r = b.getBoundingClientRect(); m.style.left = Math.max(8, r.right - m.offsetWidth) + 'px'; m.style.top = r.bottom + 8 + 'px';
      b.setAttribute('aria-expanded', 'true'); addEventListener('pointerdown', out, true); addEventListener('keydown', key, true); addEventListener('resize', close);
    };
    R.forEach((x) => x.onclick = () => { sel.value = x.dataset.r; sel.onchange({ target: sel }); mark(); });
  },
  // un solo "+" al posto di più icone: apre un menu con le stesse azioni (id del tasto nascosto, oppure una funzione)
  plus(host, name, list) {
    const b = document.createElement('button'); b.className = 'ib'; b.title = name; b.setAttribute('aria-label', name); b.setAttribute('aria-haspopup', 'listbox');
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg>';
    list.forEach(([id, , run]) => { if (!run) $('#' + id).hidden = true; }); host.append(b);
    b.onclick = () => AutomixUI.pop(b, name, list, null, (id) => { const run = list.find((x) => x[0] === id)[2]; if (run) run(); else $('#' + id).click(); });
  },
  init() {
    this.deck(decks.A); this.deck(decks.B);
    const s = $$('#sideNav .sideh .sact');
    this.plus(s[0], 'Aggiungi musica', [['addFiles', 'Brani'], ['addFolder', 'Cartella intera']]);
    this.plus($('#plHead .sact'), 'Nuova playlist', [['plNew', 'Playlist'], ['smart', 'Playlist intelligente', () => Smart.open()], ['fdNew', 'Cartella di playlist'], ['rbImport', 'Importa da altri programmi']]);
    // Aiuto sta in fondo alle Impostazioni; Consigli c'era già, in Aspetto
    $('#coachBtn').hidden = true; const h = $('#helpBtn'), foot = document.createElement('div'), b = document.createElement('button'); h.hidden = true;
    foot.className = 'st-foot'; b.dataset.sec = 'help'; b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M9.6 9.4a2.5 2.5 0 1 1 3.6 2.3c-.8.4-1.2.9-1.2 1.8"/><path d="M12 16.6v.01"/></svg>Aiuto'; foot.append(b); $('#settings .st-nav').append(foot);
    setTimeout(() => this.tabs()); // dopo che Richieste e Collega hanno aggiunto le loro schede
  },
  // da sette schede a cinque: "Brano" tiene insieme abbinamenti e dettagli, la console MIDI sta dentro "Collega"
  tabs() {
    const T = $('.sidepanel .tabs'), box = (cls, t, inner) => { const d = document.createElement('details'); d.className = 'tidy-more ' + cls; d.innerHTML = `<summary>${t}</summary>`; d.append(inner); return d; };
    $('#tab-mashup').append(box('ab-info', 'Dettagli del brano', $('#infoBody')));
    const co = $('#tab-connect'); if (co) { this.midi = box('cn-midi', 'Console MIDI', $('#midiPanel')); this.midi.hidden = true; co.after(this.midi); T.querySelector('[data-tab="midi"]').remove(); }
    T.querySelector('[data-tab="info"]').remove();
    for (const [k, t] of [['mashup', 'Brano'], ['fx', 'Switch']]) { const b = T.querySelector(`[data-tab="${k}"]`); b.title = t; b.querySelector('.tl').textContent = t; }
  }
};
