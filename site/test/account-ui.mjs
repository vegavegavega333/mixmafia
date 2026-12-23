// Pagina account con API e Supabase finti: menu, profilo, fatturazione, larghezze da telefono. uso: bash site/vercel-build.sh && node site/test/account-ui.mjs
// sito finto: out/ + API finta + supabase finto
import http from 'node:http';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {chromium,porta} from './browser.mjs';
const OUT=fileURLToPath(new URL('../../out',import.meta.url)),TMP=os.tmpdir();let B='http://x';
const now=Math.floor(Date.now()/1000);
const st={name:null,avatar:null,plan:{plan:'pro',status:'trialing',trial:true,until:now+29*86400,hasPaymentMethod:false,hasSubscription:true,trialUsed:true},card:null,inv:[],calls:[],failProfile:false};
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;const u=new URL(q.url,B),j=b?JSON.parse(b):{};const send=(o,s=200)=>setTimeout(()=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))},120);
 if(u.pathname.startsWith('/api/')){const n=u.pathname.slice(5);st.calls.push([n,j]);
  if(n==='config')return send({supabaseUrl:'x',supabaseAnonKey:'y',downloadWin:'https://example.com/a.exe'});
  if(n==='profile'){if(st.failProfile)return send({error:'Errore del server'},500);if('name'in j)st.name=j.name||null;if('avatar'in j)st.avatar=j.avatar;return send({...st.plan,name:st.name,avatar:st.avatar})}
  if(n==='license')return send({...st.plan,name:st.name,avatar:st.avatar,email:'vega@esempio.it',admin:true});
  if(n==='subscription'){if(j.action==='cancel')st.plan.cancelAtPeriodEnd=true;if(j.action==='resume')st.plan.cancelAtPeriodEnd=false;return send({plan:st.plan,card:st.card,invoices:st.inv})}
  return send({error:'no '+n},404)}
 let f=path.join(OUT,u.pathname==='/'?'index.html':u.pathname);if(!path.extname(f)&&fs.existsSync(f+'.html'))f+='.html';
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end('non trovata')}
 let d=fs.readFileSync(f);if(f.endsWith('mm.js'))d=String(d).replace(/import .*supabase\.js[^']*';/,`const createClient=()=>({auth:{getSession:async()=>({data:{session:{access_token:'t',user:{id:'u',email:'vega@esempio.it',app_metadata:{provider:'google'},user_metadata:{full_name:'Vega Test'}}}}}),onAuthStateChange(f){setTimeout(()=>f('SIGNED_IN'),50)},signOut:async()=>{}}});`).replace(/https:\/\/tvq[^']*\/api/,B+'/api').replace(/https:\/\/tvq[^']*/,B);
 r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});r.end(d)});B=await porta(srv);
const b=await chromium.launch();const errs=[];let bad=0;const ok=(c,m,x)=>{if(!c)bad++;console.log(c?'OK  ':'FAIL',m,x??'')};const W=ms=>new Promise(r=>setTimeout(r,ms));
const p=await b.newPage({viewport:{width:1280,height:900}});p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>m.type()==='error'&&!/status of 500/.test(m.text())&&errs.push(m.text()));
p.setDefaultTimeout(4000);await p.goto(B+'/account');await W(1200);console.log(errs, st.calls.map(c=>c[0]));
ok(st.avatar?.startsWith('data:image/jpeg'),'avatar a caso assegnato e salvato');ok(st.calls.filter(c=>c[0]==='profile').length===1,'una sola volta');
await p.screenshot({path:TMP+'/acct-home.png'});
await p.click('#meBtn');await W(350);await p.screenshot({path:TMP+'/acct-menu.png'});
await p.keyboard.press('Escape');await W(250);ok(await p.isHidden('#mePop'),'Esc chiude');
await p.keyboard.press('ArrowDown');await W(300);ok(await p.evaluate(()=>document.activeElement.textContent)==='Account','frecce entrano nel menu');
await p.keyboard.press('Enter');await W(800);ok(await p.isVisible('#djForm')&&await p.isHidden('#openWeb'),'vista Account');ok(await p.isHidden('#mePop'),'menu chiuso dopo la scelta');
await p.fill('#djName','DJ Vega');await p.click('[data-i="3"]');await W(400);ok(await p.isEnabled('#djSave'),'Salva attivo');await p.screenshot({path:TMP+'/acct-account.png'});
st.failProfile=true;await p.click('#djSave');await W(400);ok(await p.textContent('#djMsg')==='Errore del server'&&await p.isEnabled('#djSave'),'errore: bozza conservata');
st.failProfile=false;await p.click('#djSave');await W(500);ok(st.name==='DJ Vega'&&await p.textContent('#djMsg')==='Salvato','salvato');ok(await p.evaluate(()=>localStorage.mm_acc_name)==='DJ Vega','il player lo legge');
ok(await p.evaluate(()=>document.querySelector('.me-btn img').src===MMAvatars.list[3].src),'foto in alto aggiornata');
await p.click('[data-view=account] .back');await W(800);ok(p.url().endsWith('/account')||p.url().endsWith('#'),'indietro',p.url());ok((await p.textContent('#hHome'))==='Ciao, DJ Vega','saluto');
await p.click('#homePlanBtn');await W(900);await p.screenshot({path:TMP+'/acct-bill-trial.png',fullPage:true});
await p.goBack();await W(700);ok(await p.isVisible('#openWeb'),'tasto indietro del browser');
st.plan={...st.plan,status:'active',trial:false,hasPaymentMethod:true};st.card={brand:'visa',last4:'4242',exp:'08/28'};st.inv=[0,1,2].map(i=>({date:now-i*30*86400,amount:1200,currency:'eur',status:'paid',pdf:'https://example.com/x.pdf'}));
await p.goto('about:blank');await p.goto(B+'/account#fatturazione');await W(1200);await p.click('[data-cancel]');await W(400);await p.screenshot({path:TMP+'/acct-bill-pro.png',fullPage:true});
await p.click('[data-yes]');await W(500);ok(/Disdetto/.test(await p.textContent('#planText'))&&await p.isVisible('[data-resume]'),'disdetta');await p.click('[data-resume]');await W(500);ok(await p.isVisible('[data-cancel]'),'riattivata');
// dopo l'accesso si va solo su pagine di questo sito
for(const [n,to] of [['/\\\\evil.invalid/x','/account'],['//evil.invalid/x','/account'],['/.//evil.invalid/x','/'],['https://evil.invalid/x','/account'],['/collega?code=AB12-CD34','/collega?code=AB12-CD34']]){const m=await b.newPage(),out=[];await m.route(/^https?:\/\/evil\.invalid/,r=>{out.push(r.request().url());r.abort()});await m.goto(B+'/account?next='+encodeURIComponent(n)).catch(()=>{});await W(900);ok(!out.length&&m.url().startsWith(B+to),'ritorno dopo accesso: '+n,m.url());await m.close()}
for(const w of [320,390,560]){const m=await b.newPage({viewport:{width:w,height:780}});m.on('pageerror',e=>errs.push(e.message));for(const h of['','#account','#fatturazione']){await m.goto('about:blank');await m.goto(B+'/account'+h);await W(1100);const o=await m.evaluate(()=>document.documentElement.scrollWidth-innerWidth);ok(o<=0,`larghezza ${w} ${h||'home'}`,o);if(w===390)await m.screenshot({path:`${TMP}/acct-m${h.slice(1)||'home'}.png`,fullPage:true})}
 if(w===390){await m.click('#meBtn');await W(350);await m.screenshot({path:TMP+'/acct-mmenu.png'})}await m.close()}
console.log('ERR',errs,'bad',bad);await b.close();srv.close();process.exit(bad||errs.length?1:0);
