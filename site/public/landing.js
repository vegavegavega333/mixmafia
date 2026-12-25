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
