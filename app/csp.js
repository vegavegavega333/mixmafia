// Regole su cosa può girare e dove può scrivere una pagina (Content-Security-Policy), messe durante la build.
// Gli script scritti nella pagina valgono solo se la loro impronta è in elenco: uno infilato dal titolo di un brano
// o dal messaggio di uno sconosciuto non parte. Usato da build.js (app) e da site/tools/csp.mjs (sito).
const crypto = require('crypto');
const SUPA = 'tvqrqhqhebqvltjiulwx.supabase.co';
const META = /<meta http-equiv="Content-Security-Policy"[^>]*>\n?/g;
const JS = /^(|module|text\/javascript|application\/javascript)$/i;
function hashes(html) {
  const out = new Set();
  for (const m of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if (/\bsrc\s*=/i.test(m[1]) || !JS.test((m[1].match(/\btype\s*=\s*["']?([^"'\s>]*)/i) || [, ''])[1])) continue;
    if (m[2]) out.add(`'sha256-${crypto.createHash('sha256').update(m[2]).digest('base64')}'`);
  }
  return [...out];
}
// kind: 'app' (app e player), 'pay' (account, con Stripe), 'site' (le altre pagine). connect: indirizzi in più, '*' = tutti (build di prova)
function policy(html, kind = 'site', connect = []) {
  const app = kind === 'app', pay = kind === 'pay', open = connect.includes('*');
  const rules = {
    'default-src': ["'self'"],
    // blob: e wasm servono ad analisi, voce/base, keylock, scratch e registrazione, che girano in processi a parte
    'script-src': ["'self'", ...hashes(html), ...(app ? ["'wasm-unsafe-eval'", 'blob:', 'data:'] : []), ...(pay ? ['https://js.stripe.com', 'https://*.js.stripe.com'] : [])],
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', 'blob:', ...(pay ? ['https://*.stripe.com'] : [])],
    'font-src': ["'self'", 'data:'],
    'media-src': ["'self'", 'blob:', 'data:'],
    'connect-src': open ? ['*', 'data:', 'blob:'] : ["'self'", 'blob:', 'data:', 'https://' + SUPA, 'wss://' + SUPA, ...(pay ? ['https://api.stripe.com'] : []), ...connect],
    'worker-src': ["'self'", 'blob:'],
    'frame-src': pay ? ['https://js.stripe.com', 'https://*.js.stripe.com', 'https://hooks.stripe.com'] : ["'none'"],
    'object-src': ["'none'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
  };
  return Object.entries(rules).map(([k, v]) => k + ' ' + v.join(' ')).join('; ');
}
// Mette (o rimette) la regola subito dopo il charset. Le righe finiscono sempre con \n: su Windows \r\n cambierebbe le impronte.
function protect(html, kind, connect) {
  const s = html.replace(/\r\n?/g, '\n').replace(META, '');
  const tag = `<meta http-equiv="Content-Security-Policy" content="${policy(s, kind, connect)}">`;
  if (!/<meta charset="?utf-8"?\s*\/?>/i.test(s)) throw new Error('CSP: manca <meta charset>');
  return s.replace(/<meta charset="?utf-8"?\s*\/?>/i, (m) => m + '\n' + tag);
}
module.exports = { protect, policy, hashes };
