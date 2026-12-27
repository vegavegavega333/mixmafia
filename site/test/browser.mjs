// Browser e porte per le prove del sito. Serve playwright oppure playwright-core (NODE_PATH va bene); CHROME = browser già installato.
import { createRequire } from 'node:module';
const req = createRequire(import.meta.url);
let lib;
for (const n of ['playwright', 'playwright-core', '/opt/node22/lib/node_modules/playwright']) try { lib = req(n); break; } catch { /* prova il prossimo */ }
if (!lib) { console.error('Manca playwright: npm install --no-save playwright-core@1, poi CHROME=percorso del browser'); process.exit(2); }
export const chromium = { launch: (o = {}) => lib.chromium.launch({ ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}), ...o }) };
// porta libera scelta dal sistema: più prove possono girare insieme
export const porta = (srv, host = '127.0.0.1') => new Promise((ok) => srv.listen(0, host, () => ok(`http://${host}:${srv.address().port}`)));
