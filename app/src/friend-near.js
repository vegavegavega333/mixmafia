// ======================= DJ vicini: chi usa MixMafia sulla stessa Wi-Fi, in cima alla vista Amici =======================
// Inserito da build.js dentro app.js, prima di friends.js. Lo sa il server (azione "near"): stessa Wi-Fi = stesso indirizzo visto da fuori.
// Di chi non è amico si vedono solo nome e numero, mai la foto. Suonare, libreria e messaggi partono, ma succede qualcosa solo dopo il suo sì.
// Chi si nasconde non vede gli altri e non è visto. Il disegno: ogni DJ è una cellula di polvere, un filo la lega a me (più forte se siamo amici).
const Near = (() => {
  const svg = (d, w = 1.7) => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const I = {
    duo: svg('<circle cx="8.6" cy="12" r="5.6"/><circle cx="15.4" cy="12" r="5.6"/><path d="M12 10.6v2.8"/>'), lib: svg('<path d="M4.5 5v14M8.8 5v14M13 5.6l4.8 13.2"/>', 2),
    say: svg('<path d="M20 11.5c0 4-3.6 7-8 7-1 0-2-.15-2.9-.45L4.5 19.5l1.3-3.6C4.7 14.7 4 13.2 4 11.5c0-4 3.6-7 8-7s8 3 8 7z"/>'),
    eye: svg('<path d="M2.8 12S6.2 5.8 12 5.8 21.2 12 21.2 12 17.8 18.2 12 18.2 2.8 12 2.8 12z"/><circle cx="12" cy="12" r="2.7"/>'), shut: svg('<path d="M3.5 9.5c2 2.6 5 4.2 8.5 4.2s6.5-1.6 8.5-4.2M12 13.7v3.2M6.6 12.3l-1.7 2.7M17.4 12.3l1.7 2.7"/>'),
  };
  const BEAT = 180e3, QUIET = 600e3, KEY = 'mm_near', seen = () => localStorage.getItem(KEY) !== '0';
  // con la rete del telefono l'indirizzo è di tutti: lì "stessa Wi-Fi" non vuol dire niente
  const mobile = () => !!navigator.connection && navigator.connection.type === 'cellular';
  let L = [], can = false, el = null, t = 0, run = 0, writing = 0, hot = 0, noted = new Set(); const mute = new Map();
  const who = (no) => L.find((x) => x.no === no) || null, esc = escapeHtml;

  // ---------- chi c'è ----------
  async function hello() {
    clearTimeout(t); t = 0; if (!Friends.me) return; if (!seen() || mobile()) { L = []; can = !mobile(); return paint(); }
    const n = ++run, r = await Friends.api('near', { on: true }); if (n !== run || !Friends.me) return; if (!t) t = setTimeout(hello, r && r.status === 200 ? BEAT : 40e3);   // un avviso arrivato nel frattempo ha già il suo giro: non si cancella
    if (!r || r.status !== 200 || !Array.isArray(r.data.near)) { L = []; can = false; return paint(); }   // server di prima, o senza rete: la fascia non c'è
    can = true; L = r.data.near.filter((x) => Number.isInteger(x.no) && typeof x.name === 'string').map((x) => ({ no: x.no, name: x.name.slice(0, 60) })); if (writing && !who(writing)) writing = 0; paint();
  }
  const soon = (ms) => { clearTimeout(t); t = setTimeout(hello, ms); };
  function start() { if (!t) soon(0); }
  function stop() { clearTimeout(t); t = 0; run++; L = []; can = false; writing = 0; noted.clear(); mute.clear(); paint(); }
  function bye() { if (Friends.me && seen()) Friends.api('near', { on: false }); }
  async function toggle() { const v = !seen(); localStorage.setItem(KEY, v ? '1' : '0'); if (!v) { run++; clearTimeout(t); L = []; writing = 0; paint(); await Friends.api('near', { on: false }); } else hello(); toast(v ? 'I DJ su questa Wi-Fi ti vedono' : 'Ora nessuno ti vede sulla Wi-Fi, e tu non vedi gli altri'); }
  // dal server, con il nome scritto da lui: è cambiato chi c'è, o un invito
  function heard(ev, p) {
    if (ev === 'near') return soon(Math.random() * 1200); const m = /^near-(play(?:x|ok|no)?)$/.exec(ev); if (!m || !seen() || !p || !Number.isInteger(p.no) || typeof p.name !== 'string') return;
    const from = { no: p.no, name: p.name.slice(0, 60) }; if (m[1] === 'play' && (mute.get(p.no) || 0) > Date.now()) return ring(p.no, 'playno'); Friends.called(from, m[1], p, (e, d) => ring(p.no, e, d));
  }
  async function ring(no, ev, d) { const r = await Friends.api('ring', { no, ev, ...d }); if (r && r.status === 200) return true; if (ev === 'play') { toast(r ? r.data.error : 'Senza rete: l\'invito non è partito'); if (r && r.status === 409) soon(0); } return false; }

  // ---------- la fascia ----------
  const act = (x) => {
    const u = `${x.name}#${x.no}`, s = Friends.bond(u), inv = Friends.invite && Friends.invite.no === x.no, name = esc(x.name), b = (a, ic, tip, c = '') => `<button class="nr-b ${c}" data-n="${a}" data-tip="${esc(tip)}" aria-label="${esc(tip)}: ${name}">${ic}</button>`;
    return b('play', inv && !Friends.invite.lib ? Friends.I.no : I.duo, inv && !Friends.invite.lib ? 'Annulla l\'invito' : 'Back to back', inv && !Friends.invite.lib ? 'go' : '') + b('lib', inv && Friends.invite.lib ? Friends.I.no : I.lib, inv && Friends.invite.lib ? 'Annulla l\'invito' : 'Unite le librerie', inv && Friends.invite.lib ? 'go' : '')
      + b('say', I.say, s === 'ok' ? 'Apri la chat' : noted.has(x.no) || Friends.noted(x.no) ? 'Messaggio mandato' : 'Manda un messaggio') + (s === 'ok' ? b('track', Friends.I.note, 'Manda un brano') : s === 'ask' ? b('add', Friends.I.ok, 'Accetta l\'amicizia', 'hi') : s === 'sent' ? b('sent', Friends.I.ok, 'Richiesta mandata', 'off') : b('add', Friends.I.add, 'Chiedi l\'amicizia'));
  };
  const line = (x) => { const s = Friends.bond(`${x.name}#${x.no}`); return Friends.invite && Friends.invite.no === x.no ? 'Aspetto la risposta…' : s === 'ok' ? 'Siete amici' : s === 'ask' ? 'Vuole la tua amicizia' : '#' + x.no; };
  const cell = (x) => `<div class="nr-core">${Friends.face(x)}</div><div class="nr-i"><b>${esc(x.name)}</b><small aria-live="polite">${esc(line(x))}</small>${writing === x.no ? `<form class="nr-w"><input maxlength="200" placeholder="Scrivi a ${esc(x.name)}" aria-label="Messaggio per ${esc(x.name)}" autocomplete="off"><button class="nr-b hi" aria-label="Invia">${Friends.I.send}</button></form>` : `<div class="nr-a">${act(x)}</div>`}</div>`;
  function paint() {
    if (!el || !Friends.shown) return; const v = can && !!Friends.me, on = seen(), root = el.parentNode; root.classList.toggle('near', v); el.hidden = !v; if (!v) return Dust.stop();
    el.classList.toggle('none', !L.length); el.classList.toggle('shut', !on);
    const h = `${Friends.avatar()}<div><b>${L.length || ''}</b><span>${!on ? 'Nessuno ti vede sulla Wi-Fi' : L.length ? 'DJ sulla tua Wi-Fi' : 'Nessun altro DJ su questa Wi-Fi'}</span></div><button class="nr-b" data-n="eye" data-t="1" title="${on ? 'I DJ su questa Wi-Fi ti vedono. Clicca per nasconderti' : 'Clicca per farti vedere e vedere gli altri'}" aria-label="Visibile sulla Wi-Fi" aria-pressed="${on}">${on ? I.eye : I.shut}</button>`, me = el.querySelector('.nr-me');
    if (me._h !== h) { me._h = h; me.innerHTML = h; }
    const row = el.querySelector('.nr-row'), old = new Map([...row.children].map((e) => [+e.dataset.no, e])), at = new Map([...old].map(([k, e]) => [k, e.offsetLeft]));
    const S = [...L].sort((a, b) => (Friends.F(b.no) ? 1 : 0) - (Friends.F(a.no) ? 1 : 0) || a.name.localeCompare(b.name));
    S.forEach((x, i) => {
      let e = old.get(x.no); const made = !e; if (made) { e = document.createElement('div'); e.className = 'nr-dj'; e.dataset.no = x.no; e.setAttribute('role', 'group'); e.setAttribute('aria-label', x.name); } old.delete(x.no);
      const c = cell(x); if (e._h !== c) { const had = e.querySelector('.nr-w input'), val = had && had.value, f = e.contains(document.activeElement) && document.activeElement.dataset.n; e._h = c; e.innerHTML = c; const now = e.querySelector('.nr-w input'); if (now) { if (val) now.value = val; now.focus(); } else if (f) { const b = e.querySelector(`[data-n=${f}]`); if (b) b.focus(); } }
      if (row.children[i] !== e) row.insertBefore(e, row.children[i] || null);
      if (Motion.still) return; if (made) e.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 1, transform: 'none' }], { duration: 620, delay: i * 60, easing: Motion.OUT, fill: 'backwards' }); else if (at.get(x.no) !== e.offsetLeft) e.animate([{ transform: `translateX(${at.get(x.no) - e.offsetLeft}px)` }, { transform: 'none' }], { duration: 460, easing: Motion.OUT });
    });
    for (const e of old.values()) e.remove(); if (!who(hot)) hot = 0; Dust.go();
  }
  async function click(e) {
    const b = e.target.closest('[data-n]'); if (!b) return; const a = b.dataset.n; if (a === 'eye') return toggle();
    const x = who(+b.closest('.nr-dj').dataset.no); if (!x) return; const u = `${x.name}#${x.no}`, pal = Friends.F(x.no);
    if (a === 'play' || a === 'lib') Friends.play(x.no, a === 'lib', x);
    else if (a === 'track') Friends.pick(x.no);
    else if (a === 'say') { if (pal) return Friends.open(x.no); if (noted.has(x.no) || Friends.noted(x.no)) return toast(`${x.name} ha già il tuo messaggio: la chat si apre appena accetta`); writing = x.no; paint(); }
    else if (a === 'add') { b.disabled = true; const r = await Friends.ask(u); b.disabled = false; if (r.bad) toast(r.bad); else if (r.state === 'ok') Friends.open(x.no); }
  }
  async function write(e) {
    e.preventDefault(); const i = e.target.querySelector('input'), v = i.value.trim(), x = who(+e.target.closest('.nr-dj').dataset.no); if (!v || !x || i.disabled) return; i.disabled = true;
    const r = await Friends.ask(`${x.name}#${x.no}`, v); i.disabled = false; if (r.bad) { toast(r.bad); return i.focus(); } noted.add(x.no); writing = 0; paint(); if (r.state === 'ok') Friends.open(x.no); else toast(`Mandato: ${x.name} lo legge con la tua richiesta di amicizia`);
  }

  // ---------- la materia ----------
  const Dust = (() => {
    const RGB = [[122, 104, 255], [226, 92, 206], [70, 176, 255], [62, 214, 190], [255, 176, 84], [186, 150, 255]], ME = [214, 222, 244], bodies = new Map(); let cv = null, g = null, raf = 0, prev = 0, W = 0, H = 0;
    // una cellula: membrana a chiazze, polpa rada, un velo che si perde fuori. Lo stesso DJ ha sempre la stessa forma
    function body(no) {
      let b = bodies.get(no); if (b) return b; let s = Math.abs(no) * 7919 % 2147483647 || 1; const rnd = () => (s = s * 48271 % 2147483647) / 2147483647, f1 = rnd() * 6, f2 = rnd() * 6, c = no === -1 ? ME : RGB[no % RGB.length], P = [];
      const lobe = (a) => 1 + 0.07 * Math.sin(a * 3 + f1) + 0.05 * Math.sin(a * 5 + f2);
      for (let i = 0; i < 620; i++) { const a = rnd() * 6.283, k = rnd(), skin = Math.sin(a * 4 + f2) > -0.55, r = k < 0.3 ? 0.5 + 0.45 * Math.sqrt(rnd()) : k < 0.82 && skin ? 0.97 + (rnd() + rnd() - 1) * 0.07 : 1 + rnd() ** 2 * 0.42, w = rnd(); P.push({ a, r: r * lobe(a), al: (k >= 0.3 && k < 0.82 && skin ? 0.85 : 0.42) * (0.35 + rnd() * 0.65), z: rnd() < 0.12 ? 1.9 : 1.15, f: rnd() * 6.283, v: 0.5 + rnd(), c: w < 0.16 ? 'rgb(236,240,255)' : `rgb(${c.map((x) => Math.round(x + (255 - x) * (w < 0.6 ? 0.08 : 0.28))).join()})` }); }
      P.sort((a, b) => (a.c < b.c ? -1 : a.c > b.c ? 1 : 0)); bodies.set(no, b = { c: c.join(), P, f: f1 }); return b;
    }
    function one(b, x, y, R, al, tm, still) {
      const q = g.createRadialGradient(x, y, R * 0.3, x, y, R * 1.5); q.addColorStop(0, `rgba(${b.c},${0.16 * al})`); q.addColorStop(1, `rgba(${b.c},0)`); g.fillStyle = q; g.fillRect(x - R * 1.5, y - R * 1.5, R * 3, R * 3);
      let ink = ''; const br = 1 + 0.018 * Math.sin(tm * 0.9 + b.f); for (const p of b.P) { const a = p.a + Math.sin(tm * 0.11 * p.v + p.f) * 0.09, r = p.r * R * br * (1 + 0.014 * Math.sin(tm * p.v + p.f)); if (p.c !== ink) g.fillStyle = ink = p.c; g.globalAlpha = Math.min(1, p.al * al * (still ? 1 : 0.8 + 0.2 * Math.sin(tm * 1.3 * p.v + p.f))); g.fillRect(x + Math.cos(a) * r, y + Math.sin(a) * r, p.z, p.z); }
      g.globalAlpha = 1;
    }
    function draw(now, still) {
      const dpr = Math.min(2, devicePixelRatio || 1), box = el.getBoundingClientRect(), w = Math.round(box.width), h = Math.round(box.height); if (!w) return; if (w !== W || h !== H || cv.width !== w * dpr) { W = w; H = h; cv.width = w * dpr; cv.height = h * dpr; } g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, w, h);
      const tm = now / 1000, C = (e) => { const r = e.getBoundingClientRect(); return [r.left - box.left + r.width / 2, r.top - box.top + r.height / 2, r.width / 2]; }, mine = el.querySelector('.nr-me .mm-av'); if (!mine || !L.length) return; const c0 = C(mine), [mx, my, mr] = c0[2] ? c0 : [-6, h / 2, 0], edge = el.querySelector('.nr-row').getBoundingClientRect().left - box.left;
      const all = [...el.querySelectorAll('.nr-dj')].map((e) => { const [x, y, r] = C(e.querySelector('.nr-core .mm-av')); return { no: +e.dataset.no, x, y, r }; }).filter((o) => o.x < w + 80 && o.x > edge - 10);
      // i fili: un fascio sottile per ognuno, dietro a tutto. Corrono impulsi solo tra amici o con un invito in attesa
      for (const o of all) {
        const b = body(o.no), pal = !!Friends.F(o.no), inv = Friends.invite && Friends.invite.no === o.no, dim = hot && hot !== o.no ? 0.35 : 1, dx = o.x - mx, lift = 0.5 * h;
        const path = (k) => [[mx, my], [mx + dx * 0.3, my + lift * Math.sin(k * 1.7 + b.f)], [mx + dx * 0.72, o.y - lift * Math.sin(k * 1.3 + b.f + 1)], [o.x, o.y]];
        for (let k = 0; k < (pal || inv ? 7 : 3); k++) { const p = path(k * 0.24); g.strokeStyle = `rgba(${b.c},${(pal || inv ? 0.2 : 0.09) * dim})`; g.lineWidth = 0.7; g.beginPath(); g.moveTo(...p[0]); g.bezierCurveTo(...p[1], ...p[2], ...p[3]); g.stroke(); }
        if (!still && (pal || inv)) for (let k = 0; k < (inv ? 7 : 2); k++) { const p = path(k * 0.24), u = (tm * (inv ? 0.42 : 0.1) + k * 0.37) % 1, v = 1 - u, at = (i) => v * v * v * p[0][i] + 3 * v * v * u * p[1][i] + 3 * v * u * u * p[2][i] + u * u * u * p[3][i]; g.fillStyle = `rgba(236,240,255,${0.8 * Math.sin(u * Math.PI) * dim})`; g.fillRect(at(0) - 1, at(1) - 1, 2, 2); }
      }
      if (mr) one(body(-1), mx, my, mr * 1.45, 0.7, tm, still); for (const o of all) { const pal = !!Friends.F(o.no); one(body(o.no), o.x, o.y, o.r * 1.5, (hot && hot !== o.no ? 0.35 : 1) * (pal ? 1.25 : 0.85), tm, still); }
    }
    const frame = (now) => { raf = 0; if (!Friends.shown || el.hidden) return; const still = Motion.still; if (still || now - prev > 48) { prev = now; draw(now, still); } if (!still && L.length) raf = requestAnimationFrame(frame); };
    return { mount(c) { cv = c; g = c.getContext('2d'); }, go() { if (!raf && cv) { prev = 0; raf = requestAnimationFrame(frame); } }, stop() { cancelAnimationFrame(raf); raf = 0; }, get on() { return !!raf; } };
  })();

  function mount(root) {
    el = document.createElement('section'); el.className = 'panel fr-near'; el.hidden = true; el.setAttribute('aria-label', 'DJ sulla tua Wi-Fi'); el.innerHTML = '<canvas aria-hidden="true"></canvas><div class="nr-me"></div><div class="nr-row"></div>'; root.prepend(el); Dust.mount(el.firstChild);
    el.addEventListener('click', click); el.addEventListener('submit', write); el.addEventListener('keydown', (e) => { if (e.key === 'Escape' && writing) { e.stopPropagation(); writing = 0; paint(); } });
    // sopra un'icona la riga sotto il nome dice cosa fa, e gli altri DJ si abbassano
    const tip = (e) => { const d = e.target.closest && e.target.closest('.nr-dj'), b = e.target.closest && e.target.closest('[data-tip]'); for (const s of el.querySelectorAll('small.tip')) { s.textContent = s._was; s.classList.remove('tip'); } hot = d ? +d.dataset.no : 0; el.classList.toggle('hot', !!hot); for (const x of el.querySelectorAll('.nr-dj')) x.classList.toggle('is', x === d); if (b && d) { const s = d.querySelector('small'); s._was = s.textContent; s.textContent = b.dataset.tip; s.classList.add('tip'); } if (Motion.still) Dust.go(); };
    el.addEventListener('pointerover', tip); el.addEventListener('pointerleave', () => tip({ target: {} })); el.addEventListener('focusin', tip); el.addEventListener('focusout', () => tip({ target: {} }));
    el.querySelector('.nr-row').addEventListener('scroll', () => Dust.go(), { passive: true }); el.querySelector('.nr-row').addEventListener('wheel', (e) => { const r = e.currentTarget; if (r.scrollWidth > r.clientWidth && !e.deltaX) { r.scrollLeft += e.deltaY; e.preventDefault(); } }, { passive: false });
    new ResizeObserver(() => Friends.shown && Dust.go()).observe(el); document.addEventListener('visibilitychange', () => { if (!document.hidden) { Dust.go(); } });
    addEventListener('online', () => Friends.me && soon(500)); if (navigator.connection) navigator.connection.addEventListener('change', () => Friends.me && soon(1500)); addEventListener('pagehide', bye); addEventListener('pageshow', (e) => { if (e.persisted && Friends.me) soon(0); });
  }
  return { mount, start, stop, heard, ring, paint, who, hush: (no) => mute.set(no, Date.now() + QUIET), get list() { return L; }, get el() { return el; }, get drawing() { return Dust.on; } };
})();
