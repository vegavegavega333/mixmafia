// Home: le prove dal vivo (schermate, switch, tonalità bloccata, Abbinati, richieste).
// Tutto finto e nel browser: brani inventati, nessun audio, nessuna chiamata al server.
(() => {
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // libreria finta, la stessa per tutte le prove
  const LIB = [
    { t: 'Late checkout', a: 'Mono Drive', bpm: 124, k: '8A', c: 0 },
    { t: 'Glass room', a: 'Ilse Vann', bpm: 126, k: '6A', c: 4 },
    { t: 'Seven a.m.', a: 'Mono Drive', bpm: 122, k: '7A', c: 2 },
    { t: 'Bajo cero', a: 'La Mira', bpm: 94, k: '6A', c: 5 },
    { t: 'Otra vuelta', a: 'Nando Rey', bpm: 96, k: '8A', c: 7 },
    { t: 'Sin hora', a: 'La Mira, Tello', bpm: 98, k: '8B', c: 3 },
    { t: 'Notte piena', a: 'Kaido', bpm: 140, k: '8A', c: 1 },
    { t: 'Zona nord', a: 'Reva', bpm: 142, k: '9A', c: 6 }
  ];
  const byT = (t) => LIB.find((x) => x.t === t);
  const cam = (k) => ({ n: parseInt(k, 10), l: k.slice(-1) });
  function keyFit(a, b) {
    const x = cam(a), y = cam(b), d = Math.min((x.n - y.n + 12) % 12, (y.n - x.n + 12) % 12);
    if (x.n === y.n && x.l === y.l) return 'Stessa tonalità';
    if (x.n === y.n) return 'Tonalità relativa';
    if (d === 1 && x.l === y.l) return 'Tonalità vicina';
    return '';
  }
  function bpmFit(a, b) { return [1, 2, 0.5].some((m) => Math.abs(b * m - a) / a <= 0.06); }

  // ---------- 1. schermate con segmenti ----------
  const shot = $('.app-shot');
  if (shot) {
    const seg = $('[data-seg]', shot), tabs = $$('[role=tab]', seg), imgs = $$('[role=tabpanel]', shot), cap = $('[data-cap]', shot);
    const CAPS = ['Mix: deck, mixer ed effetti in primo piano.', 'Libreria: deck compatti in alto, più spazio per i brani.'];
    let cur = 0;
    const show = (i, focus) => {
      i = (i + tabs.length) % tabs.length;
      if (i === cur) return;
      cur = i;
      tabs.forEach((t, j) => { t.setAttribute('aria-selected', j === i); t.tabIndex = j === i ? 0 : -1; });
      imgs.forEach((m, j) => { m.classList.toggle('on', j === i); m.setAttribute('aria-hidden', j !== i); });
      seg.style.setProperty('--i', i);
      cap.textContent = CAPS[i];
      if (focus) tabs[i].focus();
    };
    tabs.forEach((t, i) => t.addEventListener('click', () => show(i)));
    seg.addEventListener('keydown', (e) => { if (e.key === 'ArrowRight') show(cur + 1, true); if (e.key === 'ArrowLeft') show(cur - 1, true); });
    // trascinando col dito si cambia schermata
    let x0 = null;
    const fig = $('[data-carousel]', shot);
    fig.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') x0 = e.clientX; });
    fig.addEventListener('pointerup', (e) => { if (x0 == null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 40) show(cur + (dx < 0 ? 1 : -1)); });
    fig.addEventListener('pointercancel', () => { x0 = null; });
  }

  // onda finta ma sempre uguale per lo stesso brano
  function wave(name, n = 44) {
    let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    const r = () => ((h = (h * 1664525 + 1013904223) >>> 0) / 4294967296);
    let out = '';
    for (let i = 0; i < n; i++) {
      const env = i < 6 ? 0.35 + i * 0.1 : i > n - 7 ? 0.35 + (n - i) * 0.1 : 1;
      out += `<i style="--h:${(0.25 + r() * 0.75) * Math.min(1, env)};--d:${i}"></i>`;
    }
    return out;
  }
  const trk = (x) => `<span class="cov c${x.c}" aria-hidden="true"></span><span class="tt"><strong>${esc(x.t)}</strong><span>${esc(x.a)}</span></span><span class="nn"><b>${x.bpm}</b> BPM · <b>${x.k}</b></span><span class="wv" aria-hidden="true">${wave(x.t)}</span>`;

  // ---------- 2. switch ----------
  const SW = [
    ['Late checkout', 'Seven a.m.', 'Bass swap', 'Blend lungo con scambio dei bassi'],
    ['Seven a.m.', 'Glass room', 'Filtri incrociati', 'Il nuovo si apre dal passa-basso, il vecchio sale col passa-alto'],
    ['Glass room', 'Bajo cero', 'Echo out', "Il vecchio si scioglie in un'eco a tempo sotto il nuovo"],
    ['Bajo cero', 'Otra vuelta', 'Scambio voce', 'La voce del vecchio canta sulla base del nuovo, poi entra la nuova voce'],
    ['Otra vuelta', 'Sin hora', 'EQ a tre bande', 'Alti, medi e bassi passano uno alla volta'],
    ['Sin hora', 'Notte piena', 'Vinyl brake', 'Suonano insieme, poi il vecchio frena sul drop del nuovo'],
    ['Notte piena', 'Zona nord', 'Parola in loop', "La parola più forte del brano che esce torna a tempo, in eco, mentre entra l'intro del nuovo"],
    ['Zona nord', 'Late checkout', 'Tape stop', 'Suonano insieme, poi il nastro del vecchio rallenta fino al drop']
  ];
  const sw = $('[data-switch]');
  if (sw) {
    const out = $('[data-out]', sw), inn = $('[data-in]', sw), go = $('[data-go]', sw), nm = $('[data-name]', sw), ds = $('[data-desc]', sw);
    const votes = $('[data-votes]', sw), vmsg = $('[data-vmsg]', sw), box = $('.sw', sw);
    let step = 0, turn = 0, busy = false, last = null;
    const ask = (l) => `Appena fatto: ${l[2]}, da ${l[0]} a ${l[1]}. Ti è piaciuto?`;
    const paint = () => {
      const [a, b, n, d] = SW[step];
      out.innerHTML = trk(byT(a)); inn.innerHTML = trk(byT(b));
      nm.textContent = n; ds.textContent = d;
    };
    paint();
    const hideVotes = () => { votes.classList.remove('show'); $$('.vote', votes).forEach((v) => v.setAttribute('aria-pressed', 'false')); vmsg.textContent = ''; };
    go.addEventListener('click', () => {
      if (busy) return;
      busy = true;
      turn += 1;
      go.style.setProperty('--r', turn * 60 + 'deg');
      hideVotes();
      last = SW[step];
      box.classList.add('mixing');
      setTimeout(() => {
        box.classList.add('swap');
        setTimeout(() => {
          step = (step + 1) % SW.length;
          box.classList.remove('mixing', 'swap');
          paint();
          box.classList.add('enter');
          requestAnimationFrame(() => requestAnimationFrame(() => box.classList.remove('enter')));
          votes.hidden = false;
          requestAnimationFrame(() => votes.classList.add('show'));
          vmsg.textContent = ask(last);
          busy = false;
        }, calm ? 0 : 260);
      }, calm ? 0 : 1100);
    });
    $$('.vote', votes).forEach((v) => v.addEventListener('click', () => {
      const on = v.getAttribute('aria-pressed') !== 'true';
      $$('.vote', votes).forEach((o) => o.setAttribute('aria-pressed', 'false'));
      v.setAttribute('aria-pressed', on);
      if (!last) return;
      vmsg.textContent = !on ? ask(last)
        : v.classList.contains('love') ? `Ricordato: da ${last[0]} a ${last[1]} rifarà ${last[2]}, uguale.`
          : `Ricordato: ${last[2]} non torna da ${last[0]} a ${last[1]}.`;
    }));
  }

  // ---------- 2b. ascolta uno switch vero (registrato dal motore dell'app, site/render/switch-audio.cjs) ----------
  const ls = $('[data-listen]');
  if (ls) fetch('/audio/switch.json').then((r) => (r.ok ? r.json() : null)).then((info) => {
    if (!info || !info.tracks || info.start == null) return;
    const au = $('[data-audio]', ls), bar = $('[data-bar]', ls), head = $('[data-head]', ls), now = $('[data-lnow]', ls), btn = $('[data-play]', ls);
    const nm = (t) => t.t.replace(/\.[a-z0-9]+$/i, '');
    const [A, B] = info.tracks, NAMES = { bassswap: 'Bass swap', xfilter: 'Filtri incrociati', eqblend: 'EQ a tre bande', vocalswap: 'Scambio voce', weave: 'Incastro', breakdown: 'Blend nel break', looproll: 'Loop out', hook: 'Parola in loop', roll: 'Beat roll', echo: 'Echo out', brake: 'Vinyl brake', tapestop: 'Tape stop', backspin: 'Backspin', scratch: 'Scratch', spinback: 'Spinback', longspin: 'Long backspin', baby: 'Baby scratch', rewind: 'Rewind', release: 'Release', drag: 'Drag', transformer: 'Transformer', filter: 'Filter sweep', reverb: 'Reverb wash', slam: 'Taglio sul drop', silence: 'Pausa e drop' };
    $('[data-lt]', ls).textContent = `${nm(A)} → ${nm(B)}, ${NAMES[info.style] || info.style}${info.beats ? ', ' + info.beats + ' beat insieme' : ''}.`;
    au.src = '/audio/switch.m4a';
    let dur = 0;
    const lay = () => {
      dur = au.duration || info.len || 0; if (!dur) return;
      const s = info.start / dur * 100, e = (info.end || info.start) / dur * 100;
      $('.ls-a', bar).style.width = s + '%'; $('.ls-m', bar).style.left = s + '%'; $('.ls-m', bar).style.width = (e - s) + '%'; $('.ls-b', bar).style.left = e + '%';
    };
    if (info.len) lay();
    au.addEventListener('loadedmetadata', lay);
    const say = (t) => {
      const x = t < info.start ? `Suona ${nm(A)}. L'Automix aspetta la fine della frase.` : t < (info.end || 1e9) ? `${NAMES[info.style] || 'Switch'}: ${nm(A)} e ${nm(B)} suonano insieme.` : `${nm(B)} è in onda, al suo BPM.`;
      if (now.textContent !== x) now.textContent = x;
    };
    let raf = 0;
    const tick = () => { if (dur) head.style.transform = `scaleX(${1 - au.currentTime / dur})`; say(au.currentTime); if (!au.paused) raf = requestAnimationFrame(tick); };
    btn.addEventListener('click', () => { if (au.paused) au.play(); else au.pause(); });
    au.addEventListener('play', () => { ls.classList.add('on'); btn.setAttribute('aria-label', 'Pausa'); btn.title = 'Pausa'; cancelAnimationFrame(raf); tick(); });
    au.addEventListener('pause', () => { ls.classList.remove('on'); btn.setAttribute('aria-label', 'Ascolta lo switch'); btn.title = 'Ascolta lo switch'; cancelAnimationFrame(raf); tick(); });
    au.addEventListener('ended', () => { au.currentTime = 0; });
    bar.addEventListener('click', (e) => { if (!dur) return; const r = bar.getBoundingClientRect(); au.currentTime = Math.max(0, Math.min(dur, (e.clientX - r.left) / r.width * dur)); tick(); });
    ls.hidden = false;
  }).catch(() => {});

  // ---------- 3. tonalità bloccata ----------
  const kl = $('[data-keylock]');
  if (kl) {
    const pitch = $('[data-pitch]', kl), pv = $('[data-pv]', kl), bpm = $('[data-bpm]', kl), key = $('[data-key]', kl), k = $('[data-k]', kl), msg = $('[data-kmsg]', kl);
    const BASE = 124, KEY = '8A';
    const shift = (kk, semis) => { const c = cam(kk); return (((c.n - 1 + semis * 7) % 12 + 12) % 12 + 1) + c.l; };
    const upd = () => {
      const p = +pitch.value, lock = key.getAttribute('aria-pressed') === 'true';
      const semis = Math.round(12 * Math.log2(1 + p / 100));
      const now = lock ? KEY : shift(KEY, semis);
      pv.textContent = (p >= 0 ? '+' : '') + p.toFixed(1) + '%';
      bpm.textContent = (BASE * (1 + p / 100)).toFixed(1);
      if (k.textContent !== now) { k.textContent = now; k.classList.remove('pop'); void k.offsetWidth; k.classList.add('pop'); }
      key.classList.toggle('moved', now !== KEY);
      msg.textContent = Math.abs(p) < 0.05 ? 'Il brano suona alla sua velocità e nella sua tonalità.'
        : lock ? `Il tempo è cambiato, la tonalità resta ${KEY}.`
          : now !== KEY ? `Senza lucchetto il brano ${p > 0 ? 'sale' : 'scende'} di tono: ora è in ${now}.`
            : 'Poco pitch: la tonalità tiene ancora, ma la voce cambia già.';
    };
    pitch.addEventListener('input', upd);
    pitch.addEventListener('dblclick', () => { pitch.value = 0; upd(); });
    key.addEventListener('click', () => { key.setAttribute('aria-pressed', key.getAttribute('aria-pressed') !== 'true'); upd(); });
    upd();
  }

  // ---------- 4. Abbinati ----------
  const mt = $('[data-match]');
  if (mt) {
    const list = $('[data-list]', mt), msg = $('[data-mmsg]', mt);
    let air = LIB[0];
    list.innerHTML = LIB.map((x, i) => `<li data-i="${i}"><button type="button" aria-pressed="false"><span class="cov c${x.c}" aria-hidden="true"></span><span class="tt"><strong>${esc(x.t)}</strong><span>${esc(x.a)}</span></span><span class="why"></span><span class="nn"><b>${x.bpm}</b><b>${x.k}</b></span></button></li>`).join('');
    const rows = $$('li', list);
    const render = (anim) => {
      const first = anim && !calm ? new Map(rows.map((r) => [r, r.getBoundingClientRect().top])) : null;
      const scored = rows.map((r) => {
        const x = LIB[+r.dataset.i];
        if (x === air) return { r, x, rank: 0, why: 'In onda' };
        const kf = keyFit(air.k, x.k), bf = bpmFit(air.bpm, x.bpm);
        const ok = kf && bf;
        return { r, x, rank: ok ? 1 : 2, why: ok ? kf : '' };
      }).sort((a, b) => a.rank - b.rank || LIB.indexOf(a.x) - LIB.indexOf(b.x));
      let n = 0;
      for (const s of scored) {
        list.appendChild(s.r);
        s.r.className = s.rank === 0 ? 'air' : s.rank === 1 ? 'fit' : 'off';
        $('button', s.r).setAttribute('aria-pressed', s.rank === 0);
        $('.why', s.r).textContent = s.why;
        if (s.rank === 1) n++;
      }
      msg.textContent = n ? `${n} ${n === 1 ? 'brano sta' : 'brani stanno'} bene su ${air.t}.` : `Nessun brano della lista sta bene su ${air.t}: tempo o tonalità troppo lontani.`;
      if (first) for (const r of rows) {
        const dy = first.get(r) - r.getBoundingClientRect().top;
        if (!dy) continue;
        r.style.transition = 'none'; r.style.transform = `translateY(${dy}px)`;
        requestAnimationFrame(() => { r.style.transition = ''; r.style.transform = ''; });
      }
    };
    list.addEventListener('click', (e) => { const li = e.target.closest('li'); if (!li) return; const x = LIB[+li.dataset.i]; if (x === air) return; air = x; render(true); });
    render(false);
  }

  // ---------- 5. richieste ----------
  const rq = $('[data-req]');
  if (rq) {
    const form = $('[data-form]', rq), q = $('[data-q]', rq), ol = $('[data-reqs]', rq);
    const AIR = byT('Late checkout');
    const STOP = new Set(['the', 'a', 'il', 'la', 'lo', 'le', 'el', 'los', 'las', 'de', 'di', 'feat', 'ft', 'remix', 'mix']);
    const toks = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter((w) => w && !STOP.has(w));
    const near = (a, b) => {
      if (a === b) return true;
      if (Math.min(a.length, b.length) < 4 || Math.abs(a.length - b.length) > 1) return false;
      let i = 0, j = 0, e = 0;
      while (i < a.length && j < b.length) {
        if (a[i] === b[j]) { i++; j++; continue; }
        if (++e > 1) return false;
        if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
      }
      return e + (a.length - i) + (b.length - j) <= 1;
    };
    const find = (text) => {
      const w = toks(text); if (!w.length) return null;
      let best = null, bs = 0;
      for (const x of LIB) {
        const pool = toks(x.t + ' ' + x.a), s = w.filter((v) => pool.some((p) => near(v, p))).length / w.length;
        if (s > bs) { bs = s; best = x; }
      }
      return bs >= 0.6 ? best : null;
    };
    const asked = new Map();
    const draw = (fresh) => {
      if (!asked.size) { ol.innerHTML = '<li class="rq-empty">Nessuna richiesta, per ora.</li>'; return; }
      const items = [...asked.values()].map((r) => {
        const x = r.x, fit = x && x !== AIR && keyFit(AIR.k, x.k) && bpmFit(AIR.bpm, x.bpm);
        return { ...r, g: !x ? 2 : fit ? 0 : 1, fit };
      }).sort((a, b) => a.g - b.g || b.n - a.n);
      const G = ['Adatte adesso', 'In libreria, più avanti', 'Non in libreria'];
      let html = '', g = -1;
      for (const r of items) {
        if (r.g !== g) { g = r.g; html += `<li class="rq-h">${G[g]}</li>`; }
        const x = r.x;
        html += `<li class="rq-i g${r.g}${r.id === fresh ? ' new' : ''}"><span class="cov ${x ? 'c' + x.c : 'cx'}" aria-hidden="true"></span><span class="tt"><strong>${esc(x ? x.t : r.text)}</strong><span>${x ? esc(x.a) + (r.fit ? ' · ' + keyFit(AIR.k, x.k).toLowerCase() : '') : 'Da cercare'}</span></span>${x ? `<span class="nn"><b>${x.bpm}</b><b>${x.k}</b></span>` : '<span class="nn"></span>'}<span class="n${r.n > 1 ? ' on' : ''}">${r.n > 1 ? '+' + (r.n - 1) : ''}</span></li>`;
      }
      ol.innerHTML = html;
      const n = $('.rq-i.new', ol);
      if (n && !calm) requestAnimationFrame(() => n.classList.remove('new')); else if (n) n.classList.remove('new');
    };
    const mine = [];
    const note = (t) => { let s = $('.rq-note', form); if (!s) { s = document.createElement('p'); s.className = 'rq-note'; s.setAttribute('aria-live', 'polite'); form.appendChild(s); } s.textContent = t; };
    const send = (text) => {
      text = text.trim();
      if (!text) { note('Scrivi il titolo o l\'artista.'); q.focus(); return; }
      const x = find(text), id = x ? x.t : text.toLowerCase();
      if (asked.has(id)) { asked.get(id).n++; draw(id); note('Già chiesta da qualcuno: hai aggiunto un +1.'); q.value = ''; return; }
      if (mine.length >= 3) { note('Hai già 3 richieste in attesa. Riprova quando il DJ ne suona una.'); return; }
      mine.push(id);
      asked.set(id, { id, x, text, n: 1 });
      draw(id);
      note(x ? 'Inviata. Il DJ la vede già con BPM e tonalità.' : 'Inviata. Il DJ non ce l\'ha in libreria, la vede da cercare.');
      q.value = '';
    };
    form.addEventListener('submit', (e) => { e.preventDefault(); send(q.value); });
    $$('[data-chips] button', rq).forEach((b) => b.addEventListener('click', () => send(b.textContent)));
  }
})();
