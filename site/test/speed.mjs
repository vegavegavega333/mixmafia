// Il sito non aspetta il server: profilo e accesso subito anche con la configurazione lenta, file con impronta tenuti dal browser,
// player dalla copia salvata se la rete è lenta o assente, versione nuova alla riapertura.  uso: bash site/vercel-build.sh && node site/test/speed.mjs
import http from 'node:http';import fs from 'node:fs';import path from 'node:path';import {fileURLToPath} from 'node:url';import {chromium,porta} from './browser.mjs';
const OUT=fileURLToPath(new URL('../../out',import.meta.url)),now=Math.floor(Date.now()/1000);
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp'};
let B='http://x';
const st={player:0,ver:'uno',hits:[]};
const srv=http.createServer(async(q,r)=>{const u=new URL(q.url,B);
 if(u.pathname.startsWith('/api/'))return setTimeout(()=>{r.writeHead(200,{'content-type':'application/json'});r.end(JSON.stringify(u.pathname==='/api/config'?{downloadWin:'https://example.com/a.exe'}:{plan:'free',status:'none',trialUsed:true,name:'DJ',avatar:'data:image/gif;base64,R0lGODlhAQABAAAAACw='}))},u.pathname==='/api/config'?2000:350);
 st.hits.push(u.pathname);
 if(/^\/player\/?$/.test(u.pathname))return setTimeout(()=>{r.writeHead(200,{'content-type':'text/html'});r.end('<title>'+st.ver+'</title>')},st.player);
 let f=path.join(OUT,u.pathname==='/'?'index.html':u.pathname);if(!path.extname(f)&&fs.existsSync(f+'.html'))f+='.html';
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
 let d=fs.readFileSync(f);if(f.endsWith('mm.js'))d=String(d).replace(/https:\/\/tvq[^']*\/api/,B+'/api').replace(/https:\/\/tvq[^']*/,B);
 r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream','cache-control':u.searchParams.has('v')?'public, max-age=31536000, immutable':'public, max-age=0, must-revalidate'});r.end(d)});B=await porta(srv);
const b=await chromium.launch();let bad=0;const ok=(c,m,x)=>{if(!c)bad++;console.log(c?'OK  ':'FAIL',m,x??'')};
const cx=await b.newContext(),p=await cx.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
const seen=async(s)=>{await p.waitForSelector(s,{timeout:8000});return p.evaluate(()=>Math.round(performance.now()))};
await p.goto(B+'/account',{waitUntil:'commit'});let t=await seen('#auth:not(.hidden)');ok(t<1200,'accesso visibile senza aspettare la configurazione (2 s)',t+' ms');
const user={id:'u1',aud:'authenticated',email:'dj@esempio.it',app_metadata:{provider:'email'},user_metadata:{}},b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
await p.evaluate(([k,v])=>localStorage.setItem(k,v),['sb-127-auth-token',JSON.stringify({access_token:b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:'u1',exp:now+3600})+'.c2ln',refresh_token:'r',expires_at:now+3600,expires_in:3600,token_type:'bearer',user})]);
await p.waitForFunction(()=>navigator.serviceWorker.controller,null,{timeout:8000});st.hits=[];
await p.goto(B+'/account',{waitUntil:'commit'});t=await seen('#me:not(.hidden)');ok(t<1200,'profilo visibile subito',t+' ms');
await p.waitForFunction(()=>document.querySelector('#dlWin').href.includes('example.com'));ok(true,'il link per Windows arriva dopo');
const again=st.hits.filter(h=>/\.(css|js|woff2)$/.test(h)&&h!=='/sw.js'&&h!=='/pwa.js');ok(!again.length,'alla seconda visita stili, script e caratteri non si richiedono',again.join());
await p.goto(B+'/player/');ok(await p.title()==='uno','player dalla rete');await p.waitForTimeout(300);
st.ver='due';st.player=5000;let a=Date.now();await p.goto(B+'/player/',{waitUntil:'commit'});await p.waitForFunction(()=>document.title);a=Date.now()-a;ok(a<2500&&await p.title()==='uno','rete lenta: si apre la copia salvata',a+' ms');
await p.waitForTimeout(4500);st.player=0;await p.goto(B+'/player');ok(await p.title()==='due','la versione nuova arriva alla riapertura');
await cx.setOffline(true);await p.goto(B+'/player/');ok(await p.title()==='due','senza rete si apre lo stesso');
ok(!errs.length,'nessun errore',errs.join(' | '));await b.close();srv.close();console.log(bad?bad+' errori':'tutto a posto');process.exit(bad?1:0);
