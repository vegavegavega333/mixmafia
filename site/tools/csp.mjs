// Mette la Content-Security-Policy in ogni pagina di out/. Va per ultimo: ogni modifica dopo cambierebbe le impronte degli script.
import fs from 'node:fs'; import path from 'node:path'; import { createRequire } from 'node:module';
const { protect } = createRequire(import.meta.url)('../../app/csp.js'), out = path.resolve(process.argv[2] || 'out');
const extra = (process.env.MM_API ? [new URL(process.env.MM_API).origin] : []);
for (const f of [...fs.readdirSync(out).filter((x) => x.endsWith('.html')), 'player/index.html']) {
  const p = path.join(out, f);
  fs.writeFileSync(p, protect(fs.readFileSync(p, 'utf8'), f === 'account.html' ? 'pay' : f.startsWith('player/') ? 'app' : 'site', extra));
}
console.log('Regole di sicurezza nelle pagine: ok');
