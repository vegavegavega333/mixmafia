// ======================= Amici: mandare un brano senza cambiare vista =======================
// Inserito da build.js dentro app.js, prima di friends.js. Trascinando un brano dalla libreria o dalla scheda Brano salgono le foto degli amici:
// lo lasci su una faccia ed è partito. Se sono tanti l'ultimo cerchio apre l'elenco intero. Tasto destro su un brano: "Manda a", stesso elenco; se il brano è arrivato da un amico anche la freccia in giù per scaricarlo.
// Dal disco di un deck no: lì si fa scratch (scelta di Vega).
const SendTo = (() => {
  const FEW = 6; let dock = null, drag = null, all = null, tick = 0, y = 0, openT = 0, shutT = 0, menu = null;
  const live = (f) => `<span class="fr-av${Friends.on(f.no) ? ' live' : ''}">${Friends.face(f)}</span>`, name = (f) => `<b>${escapeHtml(f.name)}</b>`;
  const rows = (L) => L.map((f) => `<button class="fr-to" data-no="${f.no}">${live(f)}${name(f)}</button>`).join('');

  // ---------- trascinando ----------
  function up(id) {
    down(true); const L = Friends.ranked(); if (!L.length || !byId(id) || byId(id).peer) return; drag = id;
    const few = L.length <= FEW ? L : L.slice(0, FEW - 1), rest = L.length - few.length, box = $('.bottom .panel:not(.sidepanel)').getBoundingClientRect();
    dock = document.createElement('div'); dock.className = 'fr-dock'; dock.style.left = box.left + box.width / 2 + 'px'; dock.style.bottom = Math.max(10, innerHeight - box.bottom + 14) + 'px';
    dock.innerHTML = `<div class="fr-row">${few.map((f) => `<div class="fr-to" data-no="${f.no}">${live(f)}${name(f)}</div>`).join('')}${rest ? `<div class="fr-to more"><span class="fr-av">+${rest}</span><b>Tutti</b></div>` : ''}</div>`;
    document.body.append(dock); for (const [k, f] of Object.entries({ dragenter: over, dragover: over, dragleave: leave, drop: drop })) dock.addEventListener(k, f);
    if (!Motion.still) [...dock.querySelectorAll('.fr-to')].forEach((e, i, a) => e.animate([{ opacity: 0, transform: `translate(${((a.length - 1) / 2 - i) * 34}px,58px) scale(.4)` }, { opacity: 1, transform: 'none' }], { duration: 460, delay: Math.abs(i - (a.length - 1) / 2) * 22, easing: Motion.SPRING, fill: 'backwards' }));
  }
  function down(now) {
    drag = null; clearTimeout(openT); clearTimeout(shutT); cancelAnimationFrame(tick); tick = 0; all = null; const d = dock; dock = null; if (!d) return; if (now || Motion.still) return d.remove();
    d.classList.add('bye'); d.animate([{ opacity: 1, transform: 'translateX(-50%)' }, { opacity: 0, transform: 'translate(-50%,26px)' }], { duration: 220, easing: Motion.IN }).onfinish = () => d.remove();
  }
  function hot(e) { for (const x of dock.querySelectorAll('.hot')) if (x !== e) x.classList.remove('hot'); if (e) e.classList.add('hot'); }
  function over(e) {
    if (!drag) return; e.preventDefault(); const to = e.target.closest('.fr-to'), ok = to && to.dataset.no; e.dataTransfer.dropEffect = ok ? 'copy' : 'none'; hot(to); y = e.clientY;
    if (to && to.classList.contains('more')) { if (!all && !openT) openT = setTimeout(wide, 160); } else { clearTimeout(openT); openT = 0; } clearTimeout(shutT); shutT = 0; if (all && !tick) roll();
  }
  function leave(e) { const at = document.elementFromPoint(e.clientX, e.clientY); if (dock.contains(e.relatedTarget) || dock.contains(at)) return; hot(null); clearTimeout(openT); openT = 0; cancelAnimationFrame(tick); tick = 0; if (all && !shutT) shutT = setTimeout(narrow, 500); }
  // tutti gli amici: una griglia di facce sopra la fila
  function wide() {
    openT = 0; if (!dock || all) return; all = document.createElement('div'); all.className = 'fr-all'; all.innerHTML = Friends.ranked().map((f) => `<div class="fr-to" data-no="${f.no}">${live(f)}${name(f)}</div>`).join(''); dock.prepend(all); dock.classList.add('wide');
    all.style.maxHeight = Math.max(150, Math.min(380, all.getBoundingClientRect().bottom - 70)) + 'px'; if (!Motion.still) all.animate([{ opacity: 0, transform: 'translateY(24px) scale(.94)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: Motion.OUT });
  }
  function narrow() { shutT = 0; if (all) all.remove(); all = null; if (dock) dock.classList.remove('wide'); }
  // vicino al bordo l'elenco scorre da solo, più veloce più ci si avvicina
  function roll() { tick = 0; if (!all) return; const r = all.getBoundingClientRect(), k = y < r.top + 56 ? y - r.top - 56 : y > r.bottom - 56 && y < r.bottom + 10 ? y - r.bottom + 56 : 0; if (k) { all.scrollTop += k / 6; tick = requestAnimationFrame(roll); } }
  async function drop(e) {
    const to = e.target.closest('.fr-to[data-no]'), t = byId(drag); if (!drag) return; e.preventDefault(); if (!to || !t) return down();
    const no = +to.dataset.no, d = dock, x = e.clientX, yy = e.clientY; drag = null; to.classList.add('got'); fly(t, to.querySelector('.fr-av'), x, yy); setTimeout(() => dock === d && down(), Motion.still ? 0 : 720); if (await Friends.sendTrack(no, t)) told(no, t);
  }
  const told = (no, t) => { const f = Friends.F(no); if (f && !(Friends.shown && Friends.sel === no)) toast(`«${t.title}» mandato a ${f.name}`); };
  // la copertina cade dentro la faccia, che la prende e rimbalza
  function fly(t, av, x, yy) {
    if (Motion.still || !av) return; const r = av.getBoundingClientRect(), [cx, cy] = Motion.mid(r), e = document.createElement('i'); e.className = 'cov fr-fly' + (t.cover ? '' : ' none'); if (t.cover) e.style.backgroundImage = `url('${t.cover}')`; e.style.left = cx - 26 + 'px'; e.style.top = cy - 26 + 'px'; document.body.append(e);
    e.animate([{ transform: `translate(${x - cx}px,${yy - cy}px)`, opacity: 1 }, { transform: 'translateY(-46px) rotate(-60deg) scale(.9)', opacity: 1, offset: 0.45, easing: Motion.IN }, { transform: 'rotate(-180deg) scale(.12)', opacity: 0.4 }], { duration: 420, easing: Motion.OUT }).onfinish = () => e.remove();
    av.animate([{ transform: 'none' }, { transform: 'scale(.82)', offset: 0.3 }, { transform: 'none' }], { duration: 480, delay: 330, easing: Motion.SPRING });
  }

  // ---------- "Manda a": subito tutti gli amici con foto e nome, un clic e parte ----------
  // at = punto [x, y] oppure un elemento. Dà il numero scelto, 0 se si chiude senza scegliere
  // save = salva il file sul PC, per i brani ricevuti da un amico; people = false: solo quello (senza account)
  function choose(at, title, save, people = true) {
    shut(0); return new Promise((res) => {
      const L = Friends.ranked(), m = document.createElement('div'), back = document.activeElement; m.className = 'fr-menu'; m.setAttribute('role', 'dialog'); m.setAttribute('aria-label', title);
      m.innerHTML = `<div class="fr-mh"><h4>${escapeHtml(title)}</h4>${save ? `<button class="fr-ic" data-save title="Scarica sul PC" aria-label="Scarica sul PC">${Friends.I.down}</button>` : ''}</div>${!people ? '' : L.length ? `<div class="fr-lst">${rows(L)}</div>` : '<p class="fr-hint">Ancora nessun amico</p><button class="primary" data-add>Aggiungi</button>'}`; document.body.append(m);
      const r = Array.isArray(at) ? { left: at[0], top: at[1], bottom: at[1] } : at && at.getBoundingClientRect ? at.getBoundingClientRect() : { left: innerWidth / 2 - 130, top: innerHeight / 3, bottom: innerHeight / 3 }, h = m.offsetHeight, w = m.offsetWidth, top = clamp(r.bottom + 4, 8, Math.max(8, innerHeight - h - 8));
      m.style.left = clamp(r.left, 8, innerWidth - w - 8) + 'px'; m.style.top = top + 'px'; m.style.transformOrigin = `20px ${Math.max(0, r.bottom - top)}px`;
      menu = { m, res, back }; m.onclick = (e) => { const b = e.target.closest('[data-no]'); if (b) shut(+b.dataset.no); else if (e.target.closest('[data-save]')) { shut(0); save(); } else if (e.target.closest('[data-add]')) { shut(0); Friends.add(); } };
      m.onkeydown = (e) => { const B = [...m.querySelectorAll('button')], i = B.indexOf(document.activeElement); e.stopPropagation(); if (e.key === 'Escape') shut(0); else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); const n = B[(i + (e.key === 'ArrowDown' ? 1 : -1) + B.length) % B.length]; if (n) n.focus(); } };
      const f = m.querySelector('.fr-to,.primary') || m.querySelector('button'); if (f) f.focus({ preventScroll: true, focusVisible: false }); if (!Motion.still) { m.animate([{ opacity: 0, transform: 'scale(.9)' }, { opacity: 1, transform: 'none' }], { duration: 240, easing: Motion.OUT }); [...m.querySelectorAll('.fr-to')].slice(0, 10).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateX(-12px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 30 + i * 18, easing: Motion.OUT, fill: 'backwards' })); }
    });
  }
  function shut(no) { if (!menu) return; const { m, res, back } = menu; menu = null; m.remove(); if (back && back.isConnected && back.focus) back.focus({ preventScroll: true }); res(no); }
  async function track(t, at) {
    const name = t.title.length > 34 ? t.title.slice(0, 33) + '…' : t.title, save = t.got && !t.peer ? () => Files.keep(t) : null;
    if (!Friends.linked) return save && choose(at, `«${name}»`, save, false); if (t.peer) return toast('Questo brano è del tuo socio: può mandarlo solo chi ce l\'ha'); const no = await choose(at, `Manda «${name}» a`, save); if (no && await Friends.sendTrack(no, t)) told(no, t);
  }

  function init() {
    const from = '#libBody tr.trk, #tab-mashup .sug[data-cov]';
    // la fila compare un attimo dopo: cambiare la pagina durante dragstart annulla il trascinamento
    document.addEventListener('dragstart', (e) => { if (!Friends.linked || !e.target.closest || !e.target.closest(from)) return; const id = e.dataTransfer.getData('text/x-track'); if (id) setTimeout(() => up(id), 0); });
    document.addEventListener('dragend', () => { if (dock && drag) down(); });
    document.addEventListener('contextmenu', (e) => { const r = e.target.closest('#libBody tr.trk, #tab-mashup .sug[data-cov], .fr-tk[data-id]'), t = r && byId(r.dataset.id || r.dataset.cov); if (!t || !(Friends.linked || t.got)) return; e.preventDefault(); track(t, [e.clientX, e.clientY]); });
    document.addEventListener('pointerdown', (e) => { if (menu && !menu.m.contains(e.target)) shut(0); }, true); addEventListener('blur', () => shut(0)); addEventListener('resize', () => shut(0));
  }
  return { init, choose, track, get dock() { return dock; } };
})();
queueMicrotask(() => SendTo.init());
