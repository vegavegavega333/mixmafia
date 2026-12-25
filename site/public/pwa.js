// Installazione di MixMafia come app (Chrome, Edge, Android; su iPhone: Condividi → Aggiungi alla schermata Home).
(() => {
  if ('serviceWorker' in navigator) addEventListener('load', () => {
    const reg = () => navigator.serviceWorker.register('/sw.js').catch(() => {});
    // in home aspetta un momento libero: installandosi scarica il player, e la pagina scattava
    if (location.pathname === '/' && window.requestIdleCallback) requestIdleCallback(reg, { timeout: 2500 }); else reg();
  });
  const standalone = matchMedia('(display-mode: standalone)').matches || matchMedia('(display-mode: window-controls-overlay)').matches || navigator.standalone;
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let deferred = null;
  window.mmInstall = {
    get available() { return !!deferred; }, standalone: !!standalone, ios,
    async prompt() {
      if (!deferred) return false;
      deferred.prompt();
      const { outcome } = await deferred.userChoice; deferred = null; update();
      return outcome === 'accepted';
    },
  };
  function update() {
    document.querySelectorAll('[data-install],[data-install-row]').forEach((b) => { b.hidden = standalone || !deferred; });
    document.querySelectorAll('[data-install-ios]').forEach((b) => { b.hidden = standalone || !ios; });
    document.dispatchEvent(new Event('mm-install'));
  }
  addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferred = e; update(); });
  addEventListener('appinstalled', () => { deferred = null; update(); });
  document.addEventListener('click', (e) => { const b = e.target.closest('[data-install]'); if (b) { e.preventDefault(); window.mmInstall.prompt(); } });
  // nel player: pulsante piccolo in basso a destra, solo se l'app si può installare
  if (location.pathname.startsWith('/player') && !standalone) {
    addEventListener('DOMContentLoaded', () => {
      const b = document.createElement('button'); b.dataset.install = ''; b.hidden = true; b.textContent = 'Installa MixMafia';
      b.style.cssText = 'position:fixed;right:14px;bottom:14px;z-index:9999;border:0;border-radius:999px;padding:10px 18px;font:600 14px -apple-system,Segoe UI,Inter,sans-serif;color:#0b0d12;cursor:pointer;background:linear-gradient(90deg,#3fa2ff,#a78bfa,#ff7a3d);box-shadow:0 8px 24px rgba(0,0,0,.4)';
      document.body.append(b); update();
    });
  }
  if (document.readyState !== 'loading') update(); else addEventListener('DOMContentLoaded', update);
})();
