const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmp2'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[6,7,0].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===3&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.evaluate(()=>{const P=__dj.Playlists;const pl=P.create('Due');P.addTrack(pl,__dj.lib.tracks[0]);P.addTrack(pl,__dj.lib.tracks[1]);__dj.setLibView('pl:'+pl.id);});
await p.click('[data-pla="play"]'); await sleep(1500);
const info=()=>p.evaluate(()=>{const am=__dj.Automix,{A,B}=__dj.decks,pl=am.plan,L=am.lead;return {lead:L&&L.id,leadTrack:L&&L.track.name,pos:L?(L.playing?L.pos:L.pausedPos).toFixed(1):0,plan:pl?{m:pl.m,where:pl.where,style:pl.style,secAt:(pl.m*L.a.beatLen).toFixed(1)}:null,trans:!!am.trans,A:A.playing,B:B.playing,on:am.on,state:document.querySelector('#amState').textContent.slice(0,90)}});
console.log('start',JSON.stringify(await info()));
// accelera: salta a poco prima del punto di mix
await p.evaluate(()=>{const am=__dj.Automix,L=am.lead;L.seek(L.posOfBeat(am.plan.m-24));}); await sleep(300);
let t0=Date.now(),log=[];while(Date.now()-t0<40000){const s=await info();log.push(s.lead+(s.trans?'*':''));if(!s.trans&&s.lead==='B'&&log.includes('A*'))break;await sleep(250);}
await sleep(3000);
console.log('after switch',JSON.stringify(await info()));
await sleep(8000);
console.log('8s later',JSON.stringify(await info()));
console.log('ERRS',errs);await p.evaluate(()=>{__dj.Automix.stop();__dj.decks.A.stop();__dj.decks.B.stop();});await b.close();})();
