// Home: asterischi del logo in metallo (render 3D) sparsi per tutta la pagina, ognuno con il suo movimento lento.
(() => {
  // chi chiede meno movimento o risparmia dati non scarica le immagini degli asterischi (465 KB)
  if (matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection && navigator.connection.saveData)) return;
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  if (!document.body.classList.contains('home')) return;
  // quelli fuori dallo schermo stanno fermi
  const io = new IntersectionObserver((es) => es.forEach((e) => e.target.classList.toggle('off', !e.isIntersecting)), { rootMargin: '80px' });
  const layer = document.createElement('div');
  layer.className = 'ast-layer'; layer.setAttribute('aria-hidden', 'true');
  // zone da lasciare sempre libere: loghi, scritte, link e pulsanti (più il margine del movimento)
  const KEEP = 'header, footer, h1, h2, h3, a, .btn, button, .price, p, li, small, [data-keep], .plan.pro, .try, .seg, .app-shot';
  const place = () => {
    io.disconnect(); layer.textContent = '';
    const H = document.documentElement.scrollHeight, W = document.documentElement.clientWidth;
    const sy = scrollY, small = W < 700, pad = small ? 14 : 44, move = small ? 20 : 55;
    const busy = [...document.querySelectorAll(KEEP)].map((el) => el.getBoundingClientRect())
      .filter((r) => r.width && r.height)
      .map((r) => ({ l: r.left - pad, t: r.top + sy - pad, r: r.right + pad, b: r.bottom + sy + pad }));
    const header = document.querySelector('header'), footer = document.querySelector('footer');
    const top = header ? header.getBoundingClientRect().bottom + sy + 30 : 100;
    const bottom = footer ? footer.getBoundingClientRect().top + sy - 50 : H;
    const free = (x, y, sz) => !busy.some((z) => x + sz > z.l && x < z.r && y + sz > z.t && y < z.b);
    const n = Math.round(Math.min(64, Math.max(22, H / (W < 600 ? 220 : 130))));
    for (let i = 0; i < n; i++) {
      const big = rnd() < 0.12, size = big ? 84 + rnd() * 36 : 30 + rnd() * 34;
      const red = rnd() < 0.2;
      // cerca un punto libero nella sua fascia di pagina; se non lo trova, salta quell'asterisco
      let x, y, ok = false;
      for (let k = 0; k < (small ? 80 : 30) && !ok; k++) {
        const side = rnd();
        x = (small ? rnd() * 1.1 : side < 0.4 ? rnd() * 0.18 : side < 0.8 ? 0.82 + rnd() * 0.16 : 0.18 + rnd() * 0.64) * W - size / 2;
        y = top + ((i + rnd()) / n) * (bottom - top - size);
        ok = x > 0 && x + size < W && free(x, y, size);
      }
      if (!ok) continue;
      busy.push({ l: x - 70, t: y - 70, r: x + size + 70, b: y + size + 70 }); // non si toccano tra loro
      const el = document.createElement('div'); el.className = 'ast3' + (red ? ' red' : '');
      const turn = (6 + rnd() * 4).toFixed(1);
      el.style.cssText = `left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${size.toFixed(0)}px;height:${size.toFixed(0)}px;rotate:${Math.round(rnd() * 60 - 30)}deg;` +
        `--dx:${Math.round((rnd() - 0.5) * move)}px;--dy:${Math.round((rnd() - 0.5) * move)}px;animation-duration:${(16 + rnd() * 20).toFixed(1)}s;animation-delay:-${(rnd() * 20).toFixed(1)}s`;
      const strip = document.createElement('i'); strip.style.animationDuration = turn + 's'; strip.style.animationDelay = `-${(rnd() * turn).toFixed(2)}s`; strip.style.animationDirection = rnd() < 0.5 ? 'normal' : 'reverse';
      el.append(strip); io.observe(el);
      layer.append(el);
    }
  };
  const start = () => { document.body.prepend(layer); place(); (document.fonts ? document.fonts.ready : Promise.resolve()).then(() => { seed = 11; place(); }); };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
  let t; addEventListener('resize', () => { clearTimeout(t); t = setTimeout(() => { seed = 11; place(); }, 300); });
})();

// L'asterisco sul vinile gira: è un video corto, caricato solo su schermi larghi e fermo quando non si vede.
(() => {
  const start = () => {
    const v = document.querySelector('.disc-spin');
    if (!v || matchMedia('(max-width: 900px), (prefers-reduced-motion: reduce)').matches || (navigator.connection && navigator.connection.saveData)) return;
    for (const [ext, type] of [['webm', 'video/webm'], ['mp4', 'video/mp4']]) { const s = document.createElement('source'); s.src = v.dataset.src + '.' + ext; s.type = type; v.append(s); }
    v.addEventListener('playing', () => v.classList.add('on'), { once: true });
    new IntersectionObserver(([e]) => { if (e.isIntersecting) v.play().catch(() => {}); else v.pause(); }).observe(v);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
