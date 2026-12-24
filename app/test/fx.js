const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push(m.text())});
await p.goto('file://'+path.resolve('../dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
console.log('stems ok', await p.evaluate(async()=>{await new Promise(r=>setTimeout(r,1500));return [!!__dj.decks.A.ch.stems, typeof AudioWorkletNode]}));
for(const fx of ['tapestop','brake','backspin','roll','scratch','echo','filter','reverb']){
 await p.evaluate(async()=>{__dj.Automix.stop();const {A,B}=__dj.decks;A.stop();B.stop();A.ch.resetAuto();B.ch.resetAuto();await A.load(__dj.lib.tracks[0],{force:true});await B.load(__dj.lib.tracks[1],{force:true});A.play();});
 await new Promise(r=>setTimeout(r,700));
 await p.evaluate((fx)=>__dj.Automix.fxSwitch(fx),fx);
 const lv=[];for(let i=0;i<24;i++){await new Promise(r=>setTimeout(r,250));lv.push(await p.evaluate(()=>{const {A,B}=__dj.decks;return (A.ch.level()).toFixed(2)+'/'+(B.ch.level()).toFixed(2)}));}
 const st=await p.evaluate(()=>{const {A,B}=__dj.decks;return {on:__dj.Automix.on,Bplaying:B.playing,Brate:B.rate.toFixed(2),Bbpm:B.effBpm().toFixed(1),Aplaying:A.playing}});
 console.log(fx,JSON.stringify(st),lv.join(' '));
}
// stems: solo strumentale riduce il livello
await p.evaluate(async()=>{const {A,B}=__dj.decks;B.stop();A.ch.resetAuto();await A.load(__dj.lib.tracks[0],{force:true});A.play();});
await new Promise(r=>setTimeout(r,1500));
const l1=await p.evaluate(async()=>{let m=0;for(let i=0;i<20;i++){m+=__dj.decks.A.ch.level();await new Promise(r=>setTimeout(r,50));}return m/20});
await p.evaluate(()=>__dj.decks.A.ch.setStems(0,1));await new Promise(r=>setTimeout(r,500));
const l2=await p.evaluate(async()=>{let m=0;for(let i=0;i<20;i++){m+=__dj.decks.A.ch.level();await new Promise(r=>setTimeout(r,50));}return m/20});
console.log('stems full',l1.toFixed(3),'no-voice',l2.toFixed(3));
console.log('ERRS',errs);await b.close();})();
