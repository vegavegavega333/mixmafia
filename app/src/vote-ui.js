// ======================= Cuore e pollice giù: i due tasti, uguali su computer e telefono =======================
// Usato dall'app (build.js) e dal telecomando (/vote-ui.js). Disegna i tasti, li anima e dice cosa è stato scelto; non salva niente.
// Si muovono solo transform e opacity e ogni animazione finisce da sola: a riposo non consuma.
const VoteUI = {
  HEART: 'M12 20.3C5.6 15.9 2.6 12.6 2.6 8.9 2.6 6 4.8 3.9 7.4 3.9c1.9 0 3.6 1 4.6 2.7 1-1.7 2.7-2.7 4.6-2.7 2.6 0 4.8 2.1 4.8 5 0 3.7-3 7-9.4 11.4z',
  THUMB: 'M16.6 3.6v10.2l-4.2 7a2.3 2.3 0 0 1-2.6-2.9l.8-3.6H5.3a2.3 2.3 0 0 1-2.2-2.9l1.7-6a2.4 2.4 0 0 1 2.3-1.8z',
  CUFF: 'M20.4 4v9.4',
  SPRING: 'cubic-bezier(.34,1.56,.5,1)', OUT: 'cubic-bezier(.16,1,.3,1)', BACK: 'cubic-bezier(.5,0,.66,-.56)',
  CSS: `
.vt{display:inline-flex;gap:var(--vg,6px);flex:none}
.vt .vb{position:relative;flex:none;width:var(--vs,38px);height:var(--vs,38px);padding:0;border:0;border-radius:50%;background:none;box-shadow:none;color:var(--dim,#a3a9bb);display:grid;place-items:center;cursor:pointer;overflow:visible;isolation:isolate;-webkit-tap-highlight-color:transparent;touch-action:manipulation;transition:color .2s}
.vt .vb::before{content:"";position:absolute;inset:0;z-index:-1;border-radius:50%;background:var(--vbg,rgba(255,255,255,.07));transition:transform .3s cubic-bezier(.34,1.56,.5,1),opacity .2s}
.vt .vb:hover{color:#fff}.vt .vb:hover::before{transform:scale(1.08)}.vt .vb:active::before{transform:scale(.88)}
.vt .vb:focus-visible{outline:2px solid #fff;outline-offset:2px}
.vt .vi{position:relative;display:block;width:52%;height:52%;pointer-events:none}
.vt svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;display:block}
.vt .ln{fill:none;stroke:currentColor;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.vt .fl{opacity:0;transform:scale(0)}
.vt [aria-pressed=true] .fl{opacity:1;transform:none}
.vt [aria-pressed=true] .ln{opacity:0}
.vt .up .fl,.vt .hl{fill:#ff2d4d}.vt .dn .fl{fill:#fff;stroke:#fff;stroke-width:1.9;stroke-linecap:round;stroke-linejoin:round}
.vt .hl{opacity:0}.vt .hl.l{clip-path:polygon(0 0,50% 0,42% 28%,58% 48%,45% 68%,50% 100%,0 100%)}.vt .hl.r{clip-path:polygon(100% 0,50% 0,42% 28%,58% 48%,45% 68%,50% 100%,100% 100%)}
.vt .ry{position:absolute;left:50%;top:50%;width:0;height:0;pointer-events:none}
.vt .ry i{position:absolute;left:-2px;top:-7px;width:4px;height:14px;border-radius:4px;opacity:0}
.vt .rg{position:absolute;inset:0;border-radius:50%;box-shadow:inset 0 0 0 2px #ff2d4d;opacity:0;pointer-events:none}
.vn{--vf:13.5px;position:relative;min-width:0}
.vn textarea{display:block;box-sizing:border-box;width:100%;height:calc(var(--vf)*1.35 + 16px);min-height:0;max-height:calc(var(--vf)*5.4 + 16px);margin:0;padding:8px 11px;border:0;border-radius:11px;outline:0;resize:none;overflow:auto;scrollbar-width:none;background:var(--vbg,rgba(255,255,255,.07));box-shadow:none;color:#fff;font:inherit;font-size:var(--vf);font-weight:600;line-height:1.35;user-select:text;-webkit-user-select:text;transition:box-shadow .2s}
.vn textarea::placeholder{color:var(--dim,#a3a9bb);opacity:1}
.vn textarea:focus{box-shadow:inset 0 0 0 1.5px rgba(255,255,255,.55)}
.vn small{display:block;margin:5px 11px 0;color:var(--dim,#a3a9bb);font-size:12.5px;line-height:1.25}`,
  style() { if (document.getElementById('vtCss')) return; const s = document.createElement('style'); s.id = 'vtCss'; s.textContent = this.CSS; document.head.append(s); },
  get still() { return matchMedia('(prefers-reduced-motion:reduce)').matches; },

  // v = 1 cuore, -1 pollice giù, 0 niente
  html(v, attr = '') {
    const s = (c, d) => `<svg viewBox="0 0 24 24" class="${c}" aria-hidden="true">${d}</svg>`, H = `<path d="${this.HEART}"/>`, T = `<path d="${this.THUMB}"/><path d="${this.CUFF}"/>`;
    // sei raggi, come le punte dell'asterisco: da una parte la luce di chi esce, dall'altra quella di chi entra, viola dove si incontrano
    const rays = ['#a78bfa', 'var(--vb,var(--b,#ff7a3d))', 'var(--vb,var(--b,#ff7a3d))', '#a78bfa', 'var(--va,var(--a,#3fa2ff))', 'var(--va,var(--a,#3fa2ff))'].map((c) => `<i style="background:${c}"></i>`).join('');
    return `<span class="vt" role="group" aria-label="Voto allo switch" ${attr}><button type="button" class="vb up" data-vote="1" aria-pressed="${v === 1}" aria-label="Mi piace questo switch" title="Mi piace"><span class="rg"></span><span class="ry">${rays}</span><span class="vi">${s('ln', H)}${s('fl', H)}${s('hl l', H)}${s('hl r', H)}</span></button><button type="button" class="vb dn" data-vote="-1" aria-pressed="${v === -1}" aria-label="Non mi piace questo switch" title="Non mi piace"><span class="vi">${s('ln', T)}${s('fl', T)}</span></button></span>`;
  },
  val(g) { const b = g.querySelector('[aria-pressed=true]'); return b ? +b.dataset.vote : 0; },
  // cosa diventa il voto toccando il tasto b: ripremere quello acceso lo toglie
  next(b) { return b.getAttribute('aria-pressed') === 'true' ? 0 : +b.dataset.vote; },
  set(g, v, move) {
    for (const b of g.querySelectorAll('.vb')) {
      const on = +b.dataset.vote === v, was = b.getAttribute('aria-pressed') === 'true'; if (on === was) continue;
      b.setAttribute('aria-pressed', on); if (move && !this.still) this.play(b, on);
    }
  },
  play(b, on) {
    for (const a of b.getAnimations({ subtree: true })) if (!(window.CSSTransition && a instanceof CSSTransition)) a.cancel();
    const $ = (s) => b.querySelector(s), S = this.SPRING, O = this.OUT, up = b.classList.contains('up'), fl = $('.fl'), ln = $('.ln'), vi = $('.vi');
    if (up && on) {
      // si schiaccia, poi il cuore pieno scoppia fuori dal centro con i sei raggi
      vi.animate([{ transform: 'scale(1)' }, { transform: 'scale(.62)', offset: .16, easing: S }, { transform: 'scale(1.28)', offset: .5, easing: 'ease-in-out' }, { transform: 'scale(.94)', offset: .74 }, { transform: 'scale(1)' }], { duration: 620, easing: 'ease-out' });
      ln.animate([{ opacity: 1 }, { opacity: 1, offset: .4 }, { opacity: 0 }], { duration: 240 });
      fl.animate([{ opacity: 1, transform: 'scale(0)' }, { opacity: 1, transform: 'scale(1)' }], { duration: 300, delay: 90, easing: O, fill: 'backwards' });
      $('.rg').animate([{ opacity: .9, transform: 'scale(.3)' }, { opacity: 0, transform: 'scale(1.55)' }], { duration: 560, delay: 90, easing: O });
      const R = b.offsetWidth; [...$('.ry').children].forEach((r, i) => { const a = `rotate(${i * 60}deg) `; r.animate([{ opacity: 0, transform: a + `translateY(${-R * .2}px) scaleY(.2)` }, { opacity: 1, transform: a + `translateY(${-R * .6}px) scaleY(1)`, offset: .3 }, { opacity: 1, transform: a + `translateY(${-R * .74}px) scaleY(.6)`, offset: .6 }, { opacity: 0, transform: a + `translateY(${-R * .8}px) scaleY(.1)` }], { duration: 640, delay: 110, easing: O }); });
    } else if (up) {
      // il cuore si spezza e le due metà cadono, sotto torna il contorno
      const half = (e, d) => e.animate([{ opacity: 1, transform: 'none' }, { opacity: 1, transform: `translate(${d * 9}%,-6%) rotate(${d * 9}deg)`, offset: .28, easing: 'cubic-bezier(.5,0,.9,.6)' }, { opacity: 0, transform: `translate(${d * 34}%,85%) rotate(${d * 46}deg)` }], { duration: 520, easing: S });
      half($('.hl.l'), -1); half($('.hl.r'), 1);
      ln.animate([{ opacity: 0, transform: 'scale(.6)' }, { opacity: 0, transform: 'scale(.6)', offset: .35, easing: S }, { opacity: 1, transform: 'scale(1)' }], { duration: 620 });
    } else if (on) {
      // si alza, prende la rincorsa e batte giù
      vi.animate([{ transform: 'none' }, { transform: 'translateY(-26%) rotate(14deg)', offset: .28, easing: 'cubic-bezier(.6,0,.9,.5)' }, { transform: 'translateY(20%) rotate(-12deg) scale(1.08,.9)', offset: .52, easing: S }, { transform: 'translateY(-5%) rotate(3deg)', offset: .78 }, { transform: 'none' }], { duration: 620, easing: O });
      b.animate([{ transform: 'none' }, { transform: 'none', offset: .5 }, { transform: 'translateY(3px)', offset: .6, easing: S }, { transform: 'none' }], { duration: 620 });
      ln.animate([{ opacity: 1 }, { opacity: 1 }], { duration: 300 }); // il contorno resta finché non batte
      fl.animate([{ opacity: 0, transform: 'none' }, { opacity: 0, transform: 'none', offset: .7 }, { opacity: 1, transform: 'none' }], { duration: 340 });
    } else {
      vi.animate([{ transform: 'none' }, { transform: 'rotate(-13deg)', offset: .22 }, { transform: 'rotate(10deg)', offset: .5 }, { transform: 'rotate(-5deg)', offset: .76 }, { transform: 'none' }], { duration: 460, easing: 'ease-in-out' });
      fl.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'scale(.5)' }], { duration: 240, easing: 'ease-in' });
    }
  },
  // comparsa e uscita: i tasti saltano fuori uno dopo l'altro, poi rientrano
  enter(g, delay = 0) { if (!this.still) [...g.children].forEach((b, i) => b.animate([{ opacity: 0, transform: `scale(.2) rotate(${i ? 30 : -30}deg)` }, { opacity: 1, transform: 'none' }], { duration: 520, delay: delay + i * 80, easing: this.SPRING, fill: 'backwards' })); },
  leave(g) { if (!this.still) [...g.children].forEach((b, i) => b.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: `scale(.3) rotate(${i ? 24 : -24}deg)` }], { duration: 300, delay: (1 - i) * 40, easing: this.BACK, fill: 'forwards' })); },
  // scritta che cambia: la vecchia sale via, la nuova arriva da sotto
  swap(e, t) {
    if (e.textContent === t) return; if (this.still) { e.textContent = t; return; }
    clearTimeout(e._vt); e.animate([{ opacity: 1, transform: 'none' }, { opacity: 0, transform: 'translateY(-7px)' }], { duration: 130, easing: 'ease-in', fill: 'forwards' });
    e._vt = setTimeout(() => { e.textContent = t; for (const a of e.getAnimations()) a.cancel(); e.animate([{ opacity: 0, transform: 'translateY(8px)' }, { opacity: 1, transform: 'none' }], { duration: 300, easing: this.OUT }); }, 130);
  },
  // la nota sotto i tasti: cosa migliorare in quello switch. Facoltativa, non cambia il voto. Si salva da sola mentre si scrive, Invio chiude.
  // o = { shared: va anche nell'account, save(testo), done() dopo Invio, type() a ogni tasto, out() quando si esce dal campo }
  MAX: 240,
  text(t) { return String(t == null ? '' : t).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, this.MAX); },
  field(text, o) {
    const f = document.createElement('div'); f.className = 'vn';
    f.innerHTML = `<textarea rows="1" maxlength="${this.MAX}" placeholder="Cosa miglioreresti?" aria-label="Cosa miglioreresti in questo switch" enterkeyhint="done"></textarea><small>${o.shared ? 'La legge chi migliora l\'Automix' : 'Resta sul tuo computer'}</small>`;
    const ta = f.firstChild; let last = this.text(text), t = 0; ta.value = last;
    const grow = () => { if (!ta.scrollHeight) return; ta.style.height = 'auto'; ta.style.height = ta.scrollHeight + 'px'; };
    f.commit = () => { clearTimeout(t); const v = this.text(ta.value); if (v !== last) { last = v; o.save(v); } };
    f.retry = () => { last = null; }; // non è arrivata: al prossimo salvataggio si rimanda
    f.busy = () => document.activeElement === ta;
    f.set = (v) => { v = this.text(v); if (f.busy() || v === last) return; last = v; ta.value = v; grow(); };
    f.focus = () => ta.focus({ preventScroll: true }); f.grow = grow;
    ta.oninput = () => { grow(); clearTimeout(t); t = setTimeout(f.commit, 800); if (o.type) o.type(); };
    ta.onfocus = () => { if (o.type) o.type(); };
    ta.onkeydown = (e) => { // i tasti non devono arrivare ai deck
      e.stopPropagation(); if (e.isComposing || (e.key !== 'Enter' && e.key !== 'Escape')) return; e.preventDefault(); f.commit(); ta.blur(); if (e.key === 'Enter' && o.done) o.done();
    };
    ta.onblur = () => { f.commit(); if (o.out) o.out(); };
    requestAnimationFrame(grow); return f;
  },
  thanks: 'Nota salvata',
  ask: 'Com\'era lo switch?',
  said: (v, again) => (v > 0 ? 'Te lo ripropongo' : v < 0 ? (again ? 'Non li metto più di fila' : 'La prossima volta cambio') : VoteUI.ask),
};
