// Mette ?v=<impronta del contenuto> ai file del sito dentro pagine, stili e script di out/.
// Così il browser li tiene per sempre (vedi vercel.json) e un file cambiato ha un indirizzo nuovo: mai versioni vecchie.
import fs from 'node:fs'; import path from 'node:path'; import crypto from 'node:crypto';
const out = path.resolve(process.argv[2] || 'out'), done = new Map();
const REF = /(["'(,\s])(\/(?:(?:img|fonts|vendor|icons)\/)?[\w.-]+\.(?:css|js|webp|jpg|png|woff2|svg))(?=["')\s])/g;
const SKIP = new Set(['/sw.js']);   // il service worker deve avere sempre lo stesso indirizzo
function stamp(url) {
  if (done.has(url)) return done.get(url);
  const f = path.join(out, url);
  if (SKIP.has(url) || !fs.existsSync(f)) return url;
  done.set(url, url);   // riferimenti circolari: restano senza impronta
  if (/\.(css|js)$/.test(url) && !url.startsWith('/vendor/')) rewrite(f);
  const v = url + '?v=' + crypto.createHash('sha256').update(fs.readFileSync(f)).digest('hex').slice(0, 10);
  done.set(url, v); return v;
}
function rewrite(f) {
  const s = fs.readFileSync(f, 'utf8'), n = s.replace(REF, (m, a, url) => a + stamp(url));
  if (n !== s) fs.writeFileSync(f, n);
}
for (const f of fs.readdirSync(out)) if (f.endsWith('.html')) rewrite(path.join(out, f));
if (fs.existsSync(path.join(out, 'player/index.html'))) rewrite(path.join(out, 'player/index.html'));
console.log('File con impronta:', [...done.values()].filter((v) => v.includes('?v=')).length);
