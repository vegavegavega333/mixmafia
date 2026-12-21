// Profilo DJ nell'app: avatar a caso, salvataggio sull'account, senza rete, cambio dal sito. uso: node app/test/profile.mjs (serve playwright)
import http from 'node:http';import fs from 'node:fs';import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');import {execSync} from 'node:child_process';
const R=new URL('..',import.meta.url).pathname.replace(/\/$/,'');
execSync(`node ${R}/build.js --api=http://127.0.0.1:8912/api --site=http://127.0.0.1:8912`);const html=fs.readFileSync(R+'/dist/index.html');execSync(`node ${R}/build.js`);const plain=fs.readFileSync(R+'/dist/index.html');
const st={name:null,avatar:null,down:false,n:0};
http.createServer(async(q,r)=>{let b='';for await(const c of q)b+=c;const j=b?JSON.parse(b):{};const send=(o,s=200)=>setTimeout(()=>{r.writeHead(s,{'content-type':'application/json'});r.end(JSON.stringify(o))},80);
 if(q.url==='/api/profile'){st.n++;if(st.down)return send({error:'x'},500);if(!q.headers.authorization)return send({},401);if('name'in j)st.name=j.name||null;if(j.avatar)st.avatar=j.avatar;return send({name:st.name,avatar:st.avatar,license:'a.b'})}
 if(q.url==='/api/license')return send({name:st.name,avatar:st.avatar,license:'a.b'});
 if(q.url.startsWith('/api'))return send({});
 r.writeHead(200,{'content-type':'text/html'});r.end(q.url==='/plain'?plain:html)}).listen(8912);
const W=ms=>new Promise(r=>setTimeout(r,ms));let bad=0;const ok=(c,m,x)=>{if(!c)bad++;console.log(c?'OK  ':'FAIL',m,x??'')};
const b=await chromium.launch();const errs=[];const page=async(dev,u='/')=>{const c=await b.newContext({viewport:{width:1440,height:900}});const p=await c.newPage();p.on('pageerror',e=>errs.push(e.message));if(dev)await p.addInitScript(()=>localStorage.mm_device='mmd_x');await p.goto('http://127.0.0.1:8912'+u);await W(900);return p};
const P=(p)=>p.evaluate(()=>__dj.Profile.get()),L=(p)=>p.evaluate(()=>localStorage.mmProfile||null);
let p=await page(false,'/plain');ok((await P(p)).photo.startsWith('data:'),'senza account: avatar a caso');const ph=(await P(p)).photo;await p.reload();await W(800);ok((await P(p)).photo===ph,'resta lo stesso');
await p.click('#settingsBtn');await p.click('[data-sec=account]');await p.fill('#pfName','Nonna');await p.keyboard.press('Enter');await W(200);ok((await P(p)).name==='Nonna','salva in locale',await p.textContent('#pfMsg'));await p.close();
p=await page(true);await W(400);ok(!!st.avatar&&st.n===1,'collegato senza foto: la manda una volta',st.n);ok(await L(p)===null,'copia locale tolta');
await p.click('#settingsBtn');await p.click('[data-sec=account]');await W(300);await p.fill('#pfName','DJ Vega');await p.click('[data-pfav="8"]');await W(400);
await p.click('#pfSave');await W(400);ok(st.name==='DJ Vega'&&st.n===2,'salvato sull\'account',await p.textContent('#pfMsg'));ok(await p.isDisabled('#pfSave'),'Salva spento');
st.down=true;await p.fill('#pfName','Offline');await p.click('#pfSave');await W(400);ok((await P(p)).name==='Offline'&&st.name==='DJ Vega','senza server resta qui',await p.textContent('#pfMsg'));
st.down=false;await p.evaluate(()=>MixMafiaLicense.refresh());await W(500);ok(st.name==='Offline'&&await L(p)===null,'poi arriva da solo');
st.name='Dal sito';await p.evaluate(()=>MixMafiaLicense.refresh());await W(400);ok((await P(p)).name==='Dal sito'&&await p.inputValue('#pfName')==='Dal sito','cambio dal sito visto nell\'app');
await p.fill('#pfName','bozza');st.name='X';await p.evaluate(()=>MixMafiaLicense.refresh());await W(400);ok(await p.inputValue('#pfName')==='bozza','la bozza non si perde');
const n=st.n;await W(1200);ok(st.n===n,'nessun invio ripetuto');
await p.keyboard.press('Escape');await p.click('.tabs [data-tab=connect]');await W(200);await p.click('.cn-photo');await W(300);ok(await p.isVisible('#pfForm'),'da Collega si apre il profilo');
console.log('ERR',errs,'bad',bad);await b.close();process.exit(0)
