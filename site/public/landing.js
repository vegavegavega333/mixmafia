// L'asterisco sul vinile gira: è un video corto, con un'inquadratura per schermi larghi e una per il telefono, fermo quando non si vede.
(() => {
  const start = () => {
    const v = document.querySelector('.disc-spin');
    if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.connection && navigator.connection.saveData)) return;
    const small = matchMedia('(max-width: 900px)');   // come in landing.css
    let seen = false;
    const play = () => { if (seen) v.play().catch(() => {}); };
    const load = () => {
      v.classList.remove('on'); v.textContent = '';
      for (const [ext, type] of [['webm', 'video/webm'], ['mp4', 'video/mp4']]) { const s = document.createElement('source'); s.src = v.dataset.src + (small.matches ? '-telefono.' : '.') + ext; s.type = type; v.append(s); }
      v.load(); play();
    };
    v.addEventListener('playing', () => v.classList.add('on'));
    small.addEventListener('change', load);
    load();
    new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (seen) play(); else v.pause(); }).observe(v);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', start); else start();
})();
