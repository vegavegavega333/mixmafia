// Avviso cookie di MixMafia. Il sito usa solo cookie e memoria locale tecnici (accesso, pagamenti, impostazioni):
// per questi non serve il consenso, basta informare. L'avviso compare una volta e si chiude con "Ho capito".
(() => {
  const KEY = 'mm_cookie_seen';
  try { if (localStorage.getItem(KEY)) return; } catch (e) { return; }
  const show = () => {
    const d = document.createElement('div');
    d.className = 'mm-cookie'; d.setAttribute('role', 'region'); d.setAttribute('aria-label', 'Avviso cookie');
    d.innerHTML = '<p>Usiamo solo cookie tecnici: servono per farti accedere, per i pagamenti e per ricordare le tue impostazioni. Niente pubblicità e niente tracciamento. <a href="/cookie">Dettagli</a></p><button type="button">Ho capito</button>';
    d.style.cssText = 'position:fixed;left:16px;right:16px;bottom:16px;z-index:100;max-width:560px;margin:0 0 0 auto;display:flex;gap:14px;align-items:center;padding:14px 16px;border-radius:18px;background:#12151d;border:1px solid #232836;box-shadow:0 20px 50px rgba(0,0,0,.45);color:#eef0f6;font:14px/1.45 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif';
    const p = d.querySelector('p'); p.style.margin = '0'; p.style.flex = '1';
    d.querySelector('a').style.color = '#a78bfa';
    const b = d.querySelector('button');
    b.style.cssText = 'border:0;border-radius:999px;padding:9px 16px;font-weight:600;font-size:14px;font-family:inherit;cursor:pointer;color:#0b0d12;background:#fff;white-space:nowrap';
    b.onclick = () => { try { localStorage.setItem(KEY, '1'); } catch (e) {} d.remove(); };
    document.body.append(d);
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', show); else show();
})();
