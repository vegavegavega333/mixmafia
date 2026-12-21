// Avatar pronti del profilo DJ: disegna gli SVG in app/brand/avatars/ e genera app/src/avatars.js (JPEG 160 px come data URL).
// L'avatar scelto si salva come una foto qualsiasi, quindi sito, app e jam non devono sapere che è uno di questi.
// Se cambi un disegno, chi l'aveva già scelto tiene la versione vecchia finché non lo riseleziona.
// uso: node app/tools/gen_avatars.mjs   (serve playwright con Chromium)
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const { chromium } = createRequire(import.meta.url)('playwright');
const APP = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SIZE = 160;

const ast = (cx, cy, r, w, color) => {
  let d = '';
  for (let k = 0; k < 3; k++) { const a = Math.PI / 2 + k * Math.PI / 3, x = Math.cos(a) * r, y = Math.sin(a) * r; d += `M${(cx - x).toFixed(2)} ${(cy - y).toFixed(2)}L${(cx + x).toFixed(2)} ${(cy + y).toFixed(2)}`; }
  return `<path d="${d}" stroke="${color}" stroke-width="${w}" stroke-linecap="round" fill="none"/>`;
};
const grad = (a, b) => `<defs><linearGradient id="g" gradientUnits="userSpaceOnUse" x1="${a}" y1="${a}" x2="${b}" y2="${b}"><stop offset="0" stop-color="#3fa2ff"/><stop offset=".5" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff7a3d"/></linearGradient></defs>`;
const bars = [14, 30, 52, 36, 60, 24, 42, 18];

// [id, nome, sfondo, disegno] su tela 100x100: il soggetto sta nel cerchio centrale di raggio 40
const AVATARS = [
  ['logo', 'Logo MixMafia', '#0e1016', grad(41, 59) + `<path d="M15 60V40L25.5 50L36 40V60M64 60V40L74.5 50L85 40V60" fill="none" stroke="#fff" stroke-width="5.2" stroke-linecap="round" stroke-linejoin="round"/>` + ast(50, 50, 9, 6, 'url(#g)')],
  ['asterisco', 'Asterisco', '#0e1016', grad(28, 72) + ast(50, 50, 26, 15, 'url(#g)')],
  ['asterisco-rosso', 'Asterisco rosso', '#ff2d4d', ast(50, 50, 26, 15, '#fff')],
  ['vinile', 'Vinile', '#ffc93c', `<circle cx="50" cy="50" r="35" fill="#14151b"/><g fill="none" stroke="#3a3c48" stroke-width="1.4"><circle cx="50" cy="50" r="30"/><circle cx="50" cy="50" r="25.5"/><circle cx="50" cy="50" r="21"/></g><circle cx="50" cy="50" r="14.5" fill="#ff2d4d"/>` + ast(50, 50, 7, 4, '#fff')],
  ['cuffie', 'Cuffie', '#3fa2ff', `<path d="M22 58V52a28 28 0 0 1 56 0v6" fill="none" stroke="#fff" stroke-width="7" stroke-linecap="round"/><rect x="17" y="52" width="17" height="27" rx="7.5" fill="#0e1016"/><rect x="66" y="52" width="17" height="27" rx="7.5" fill="#0e1016"/>`],
  ['mixer', 'Mixer', '#17201d', `<g stroke="#3b4a44" stroke-width="5" stroke-linecap="round"><path d="M29 24V76M50 24V76M71 24V76"/></g><g fill="#3ddc97"><rect x="19" y="54" width="20" height="11" rx="3.5"/><rect x="40" y="32" width="20" height="11" rx="3.5"/><rect x="61" y="45" width="20" height="11" rx="3.5"/></g>`],
  ['onda', 'Onda', '#ff7a3d', `<g fill="#0e1016">${bars.map((h, i) => `<rect x="${(17.5 + i * 8.4).toFixed(1)}" y="${50 - h / 2}" width="5.2" height="${h}" rx="2.6"/>`).join('')}</g>`],
  ['cassetta', 'Cassetta', '#a78bfa', `<rect x="17" y="29" width="66" height="43" rx="6" fill="#0e1016"/><rect x="24" y="36" width="52" height="21" rx="4" fill="#fff"/><circle cx="37" cy="46.5" r="6.5" fill="#0e1016"/><circle cx="63" cy="46.5" r="6.5" fill="#0e1016"/><circle cx="37" cy="46.5" r="2.4" fill="#a78bfa"/><circle cx="63" cy="46.5" r="2.4" fill="#a78bfa"/><path d="M33 72L37 63H63L67 72z" fill="#a78bfa"/>`],
  ['boss', 'Il Boss', '#eceef4', `<path d="M31 53C31 34 34 25 42 25C46 25 47 28 50 28C53 28 54 25 58 25C66 25 69 34 69 53z" fill="#14151b"/><path d="M31 46Q50 52 69 46V56Q50 62 31 56z" fill="#ff2d4d"/><path d="M13 55Q50 74 87 55Q80 72 50 72Q20 72 13 55z" fill="#14151b"/>`],
  ['corona', 'Corona', '#5b1022', `<path d="M24 67L19 38L36 50L50 28L64 50L81 38L76 67z" fill="#ffc93c" stroke="#ffc93c" stroke-width="4" stroke-linejoin="round"/><path d="M26 76H74" stroke="#ffc93c" stroke-width="5.5" stroke-linecap="round"/>`],
];

const dir = path.join(APP, 'brand', 'avatars'); fs.mkdirSync(dir, { recursive: true });
const b = await chromium.launch(); const p = await b.newPage();
const out = [];
for (const [id, name, bg, body] of AVATARS) {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" fill="${bg}"/>${body}</svg>`;
  fs.writeFileSync(path.join(dir, id + '.svg'), svg + '\n');
  const src = await p.evaluate(async ([svg, S]) => {
    const i = new Image(); i.width = i.height = S * 2; i.src = 'data:image/svg+xml;base64,' + btoa(svg); await i.decode();
    const c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, S, S);
    return c.toDataURL('image/jpeg', 0.9);
  }, [svg, SIZE]);
  out.push({ id, name, src });
}
await b.close();
fs.writeFileSync(path.join(APP, 'src', 'avatars.js'), `// Generato da tools/gen_avatars.mjs: non modificare a mano. Usato dall'app (build.js) e dal sito (/avatars.js).
const MMAvatars = {
  list: ${JSON.stringify(out, null, 1).replace(/\n/g, '\n  ')},
  random() { return this.list[Math.floor(Math.random() * this.list.length)].src; },
};
`);
console.log(out.map((a) => a.id + ' ' + a.src.length).join('\n'));
