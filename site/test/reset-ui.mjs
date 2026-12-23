// "Password dimenticata": dal link nell'email alla nuova password, con la vera libreria Supabase e un server di accesso finto.
// uso: bash site/vercel-build.sh && node site/test/reset-ui.mjs   (SHOT=1 salva le immagini nella cartella temporanea)
import http from 'node:http';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {fileURLToPath} from 'node:url';import {chromium,porta} from './browser.mjs';
const OUT=fileURLToPath(new URL('../../out',import.meta.url)),TMP=os.tmpdir(),now=Math.floor(Date.now()/1000);
let B='http://x';
const user={id:'u1',aud:'authenticated',email:'dj@esempio.it',app_metadata:{provider:'email'},user_metadata:{}};
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),jwt=b64({alg:'HS256',typ:'JWT'})+'.'+b64({sub:'u1',exp:now+3600,aud:'authenticated'})+'.c2ln';
const st={recover:[],put:[],recoverStatus:200,putErr:null,userOk:true};
const T={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png'};
const srv=http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;const u=new URL(q.url,B),j=b?JSON.parse(b):{};
 const send=(o,s=200)=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))};
 if(u.pathname==='/auth/v1/recover'){st.recover.push({...j,to:u.searchParams.get('redirect_to')});return send(st.recoverStatus===200?{}:{error_code:'over_email_send_rate_limit',msg:'x'},st.recoverStatus)}
 if(u.pathname==='/auth/v1/user'){if(!st.userOk)return send({error_code:'bad_jwt',msg:'x'},403);if(q.method==='PUT'){st.put.push(j);if(st.putErr)return send(...st.putErr)}return send(user)}
 if(u.pathname==='/api/config')return send({supabaseUrl:B,supabaseAnonKey:'k'});
 if(u.pathname.startsWith('/api/'))return send({plan:'free',status:'none',trialUsed:true,name:'DJ',avatar:'data:image/gif;base64,R0lGODlhAQABAAAAACw='});
 let f=path.join(OUT,u.pathname);if(!path.extname(f)&&fs.existsSync(f+'.html'))f+='.html';
 if(!fs.existsSync(f)||fs.statSync(f).isDirectory()){r.writeHead(404);return r.end()}
 let d=fs.readFileSync(f);if(f.endsWith('mm.js'))d=String(d).replace(/https:\/\/tvq[^']*\/api/,B+'/api').replace(/https:\/\/tvq[^']*/,B);
 r.writeHead(200,{'content-type':T[path.extname(f)]||'application/octet-stream'});r.end(d)});B=await porta(srv);
const br=await chromium.launch();let bad=0;const errs=[];const ok=(c,m,x)=>{if(!c)bad++;console.log(c?'OK  ':'FAIL',m,c?'':x??'')};
const open=async(h='',w=1280)=>{const c=await br.newContext({viewport:{width:w,height:860}}),p=await c.newPage();p.setDefaultTimeout(5000);p.on('pageerror',e=>errs.push(e.message));await p.goto(B+'/account'+h);await p.waitForSelector('#auth:not(.hidden),#reset:not(.hidden),#me:not(.hidden)');return p};
const text=async(p,s,re)=>{try{await p.waitForFunction(([s,r])=>new RegExp(r).test(document.querySelector(s).textContent),[s,re.source]);return true}catch{return false}};
const LINK=`#access_token=${jwt}&expires_at=${now+3600}&expires_in=3600&refresh_token=r1&token_type=bearer&type=recovery`;

let p=await open();await p.fill('#email','dj@esempio.it');await p.click('#forgot');
ok(await text(p,'#authMsg',/riceverai un link/),'richiesta inviata');
ok(st.recover[0]?.email==='dj@esempio.it'&&!st.recover[0].code_challenge&&st.recover[0].to===B+'/account','il link vale anche su un altro dispositivo',JSON.stringify(st.recover));
st.recoverStatus=429;await p.click('#forgot');ok(await text(p,'#authMsg',/Aspetta qualche minuto/),'troppe richieste: lo dice');

p=await open(LINK);
ok(await p.isVisible('#newPw')&&await p.isHidden('#me')&&await p.isHidden('#auth'),'il link apre il campo della nuova password');
ok(!p.url().includes('access_token'),'dati del link tolti dall\'indirizzo',p.url());
ok((await p.textContent('#resetSub')).includes(user.email),'dice per quale account');
if(process.env.SHOT)await p.waitForTimeout(500),await p.screenshot({path:TMP+'/reset.png'});
await p.reload();await p.waitForSelector('#reset:not(.hidden)');ok(await p.isVisible('#newPw'),'dopo un ricaricamento il campo c\'è ancora');
await p.fill('#newPw','corta');await p.click('#resetBtn');ok(st.put.length===0,'meno di 8 caratteri: non parte');
await p.click('#pwShow');ok(await p.getAttribute('#newPw','type')==='text','Mostra');
await p.fill('#newPw','vecchia-pass');st.putErr=[{error_code:'same_password',msg:'x'},422];await p.click('#resetBtn');ok(await text(p,'#resetMsg',/usi già/),'stessa password: lo dice');
st.putErr=[{error_code:'weak_password',msg:'x',weak_password:{reasons:['length']}},422];await p.click('#resetBtn');ok(await text(p,'#resetMsg',/troppo facile/),'password debole: lo dice');
st.putErr=null;await p.fill('#newPw','nuova-pass-9');await p.click('#resetBtn');
ok(await text(p,'#meMsg',/Password cambiata/)&&await p.isVisible('#openWeb'),'salvata: entra nell\'account');ok(st.put.at(-1).password==='nuova-pass-9','password arrivata al server');
await p.waitForTimeout(600);ok(await p.textContent('#meMsg')==='Password cambiata.','il messaggio resta');
await p.reload();await p.waitForSelector('#me:not(.hidden)');ok(await p.isHidden('#reset'),'poi non lo richiede');

p=await open(LINK);await p.click('#resetSkip');ok(await p.waitForSelector('#openWeb').then(()=>true,()=>false),'si può entrare senza cambiarla');
p=await open('#error=access_denied&error_code=otp_expired&error_description=x');ok(await text(p,'#authMsg',/scaduto/)&&await p.isVisible('#email'),'link scaduto: spiega cosa fare');
st.userOk=false;p=await open(LINK.replace(jwt,b64({alg:'HS256'})+'.'+b64({sub:'u1',exp:now-10})+'.c2ln'));ok(await text(p,'#authMsg',/scaduto/)&&await p.isHidden('#reset'),'link con sessione non valida');st.userOk=true;
for(const [w,h] of [[320,LINK],[390,LINK],[390,'']]){p=await open(h,w);const o=await p.evaluate(()=>{scrollTo(200,0);return Math.max(scrollX,document.querySelector('#reset:not(.hidden) .auth-card,#auth:not(.hidden) .auth-card').getBoundingClientRect().right-innerWidth)});ok(o<=0,'larghezza '+w+(h?'':' accesso'),o);if(process.env.SHOT&&h)await p.waitForTimeout(500),await p.screenshot({path:`${TMP}/reset-${w}.png`})}
console.log('ERR',errs,'bad',bad);await br.close();srv.close();process.exit(bad||errs.length?1:0);
