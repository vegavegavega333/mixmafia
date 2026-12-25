// Pagine legali, supporto e piè di pagina: link e ancore esistono, piè di pagina uguale ovunque, modulo di recesso, niente scorrimento laterale.
// uso: bash site/vercel-build.sh && node site/test/pages.mjs   (SHOT=cartella salva le immagini)
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {chromium,porta} from './browser.mjs';
const OUT=fileURLToPath(new URL('../../out',import.meta.url));let B='http://x';
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
const file=u=>{let f=path.join(OUT,u);if(fs.existsSync(f)&&fs.statSync(f).isDirectory())f=path.join(f,'index.html');if(!path.extname(f))f+='.html';return fs.existsSync(f)?f:null};
const srv=http.createServer((q,r)=>{const f=file(new URL(q.url,B).pathname);if(!f){r.writeHead(404);return r.end()}r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});r.end(fs.readFileSync(f))});B=await porta(srv);
let bad=0;const ok=(c,m,x)=>{if(!c)bad++;console.log(c?'OK  ':'FAIL',m,c?'':x??'')};
const PAGES=['index','guida','assistenza','termini','licenza','recesso','privacy','cookie','licenze'],read=p=>fs.readFileSync(file('/'+p),'utf8');
const foot=PAGES.map(p=>read(p).match(/<footer[\s\S]*<\/footer>/)?.[0]);
ok(foot.every(f=>f&&f===foot[0]),'piè di pagina uguale su tutte le pagine');
const broken=[];
for(const p of [...PAGES,'account','r'])for(const [,h] of read(p).replace(/<script[\s\S]*?<\/script>/g,'').matchAll(/<a\b[^>]*?href="([^"]+)"/g)){
 if(/^(https?|mailto):/.test(h)||h==='#')continue;const u=new URL(h,B+'/'+(p==='index'?'':p)),f=file(u.pathname);
 if(!f)broken.push(p+' -> '+h);else if(u.hash&&!f.endsWith('account.html')&&!fs.readFileSync(f,'utf8').includes(`id="${u.hash.slice(1)}"`))broken.push(p+' -> '+h)}
ok(!broken.length,'nessun link o ancora rotta',broken.join(', '));
const br=await chromium.launch(),errs=[];
for(const [n,w] of [['pc',1280],['tel',360],['tel piccolo',320]]){const c=await br.newContext({viewport:{width:w,height:800}});await c.addInitScript(()=>localStorage.setItem('mm_cookie_seen','1'));const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));
 for(const x of PAGES){await p.goto(B+'/'+(x==='index'?'':x));const o=await p.evaluate(()=>document.documentElement.scrollWidth-innerWidth);if(o>0)ok(false,`${x} ${n}: scorre di lato`,o);
  if(process.env.SHOT){await p.waitForTimeout(200);await p.screenshot({path:`${process.env.SHOT}/${x}-${n}.png`,fullPage:x!=='index'});if(x==='index')await p.locator('footer').screenshot({path:`${process.env.SHOT}/foot-${n}.png`})}}
 ok(true,n+': pagine aperte')}
for(const [n,w,src] of [['pc',1280,'asterisco'],['tel',390,'asterisco-telefono']]){const p=await br.newPage({viewport:{width:w,height:800}});await p.goto(B+'/');await p.locator('.disc-pic').evaluate(e=>e.scrollIntoView({block:'end'}));
 const g=await p.waitForFunction(()=>{const v=document.querySelector('.disc-spin');return v.classList.contains('on')&&v.currentTime>.1&&v.currentSrc},null,{timeout:8000}).then(h=>h.jsonValue(),()=>'fermo');ok(g.includes('/'+src+'.'),n+": l'asterisco sul vinile gira",g);await p.close()}
const p=await br.newPage();p.on('pageerror',e=>errs.push(e.message));await p.goto(B+'/');
const shot=n=>p.getByRole('img',{name:'MixMafia nella vista '+n}).count(),s0=[await shot('Mix'),await shot('Libreria')];await p.click('#tab-lib');
ok(s0+''==='1,0'&&await shot('Mix')===0&&await shot('Libreria')===1,'home: i lettori di schermo leggono solo la schermata scelta',s0);
await p.goto(B+'/recesso');
await p.click('#rec button');ok(await p.isHidden('#rOut'),'recesso: campi vuoti, non parte');
await p.fill('#rNome','Anna & Co');await p.fill('#rMail','a@b.it');await p.fill('#rData','2026-12-20');await p.click('#rec button');
const t=await p.textContent('#rTxt'),m=new URL(await p.getAttribute('#rGo','href'));
ok(/pagamento: 20\/12\/2026/.test(t)&&t.includes('Anna & Co')&&t.includes('a@b.it'),'recesso: testo con i dati',t);
ok(m.pathname==='managementdiegor@gmail.com'&&m.searchParams.get('body').replace(/\r/g,'')===t,'recesso: email uguale al testo',m.href);
if(process.env.SHOT)await p.screenshot({path:process.env.SHOT+'/recesso-fatto.png',fullPage:true});
ok(!errs.length,'nessun errore nelle pagine',errs.join('; '));
await br.close();srv.close();console.log(bad?bad+' problemi':'tutto a posto');process.exit(bad?1:0);
