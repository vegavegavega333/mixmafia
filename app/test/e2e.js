const puppeteer=require('puppeteer-core');const path=require('path');
(async()=>{
const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',args:['--autoplay-policy=no-user-gesture-required','--no-sandbox','--allow-file-access-from-files']});
const p=await b.newPage(); await p.setViewport({width:1500,height:950});
const errs=[];p.on('console',m=>{if(['error','warning'].includes(m.type()))errs.push(m.text())});p.on('pageerror',e=>errs.push('PAGEERR '+e.message));
await p.goto('file://'+path.resolve('dist/index.html'));
const inp=await p.$('#fileInput'); await inp.uploadFile(...[0,1,3,4,5].map(i=>path.resolve(`test/t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===5&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
console.log(await p.evaluate(()=>__dj.lib.tracks.map(t=>`${t.title} ${t.a.bpm} ${t.a.key.camelot} e${t.a.energy}`).join(' | ')));
await p.click('#libBody tr:nth-child(1) button[data-act="A"]');
await p.click('#libBody tr:nth-child(2) button[data-act="B"]');
await new Promise(r=>setTimeout(r,3000)); console.log('E',errs, await p.evaluate(()=>[!!__dj.decks.A.buffer,!!__dj.decks.A.a,document.querySelector('#deckA .title').textContent]));await p.waitForFunction(()=>__dj.decks.A.a&&__dj.decks.B.a);
await p.click('#deckA .play'); await new Promise(r=>setTimeout(r,500));
await p.click('#deckB .play'); await p.click('#deckB .sync'); await new Promise(r=>setTimeout(r,1500));
console.log('sync', await p.evaluate(()=>{const {A,B}=__dj.decks;const ctx=null;const fa=A.beatOf(A.pos),fb=B.beatOf(B.pos);return {bpmA:A.effBpm().toFixed(2),bpmB:B.effBpm().toFixed(2),phaseA:(fa%1).toFixed(3),phaseB:(fb%1).toFixed(3)}}));
await p.click('#deckA .loopcar .hsel'); await new Promise(r=>setTimeout(r,3000));
console.log('loop', await p.evaluate(()=>{const A=__dj.decks.A;return {pos:A.pos.toFixed(2),loop:[A.loop.start.toFixed(2),A.loop.end.toFixed(2)]}}));
await p.click('#deckA .loopcar .hsel');
// mashup tab
await p.click('#libBody tr:nth-child(1) button[data-act="M"]'); await new Promise(r=>setTimeout(r,300));
console.log('mashup:', await p.evaluate(()=>Array.from(document.querySelectorAll('#mashList .sug')).map(s=>s.innerText.replace(/\s+/g,' ')).join(' || ')));
await p.screenshot({path:'test/shot1.png'});
// automix
await p.evaluate(()=>{__dj.decks.A.pause();__dj.decks.B.pause();});
await p.click('.tabs button[data-tab="automix"]');
await p.evaluate(()=>{__dj.Automix.clear();});
await p.click('#amFill'); 
console.log('queue', await p.evaluate(()=>__dj.Automix.queue.map(t=>t.title).join(' > ')));
await p.click('#amToggle'); await new Promise(r=>setTimeout(r,2500));
// salta vicino al punto di mix
const info=await p.evaluate(()=>{const am=__dj.Automix,O=am.lead;const pl=am.plan;O.seek(O.posOfBeat(pl.m-10));return {lead:O.id,m:pl.m,L:pl.L,inBeat:pl.inBeat,ratio:pl.ratio,synced:pl.synced}});
console.log('plan',info);
await new Promise(r=>setTimeout(r,4000));
console.log('trans', await p.evaluate(()=>{const am=__dj.Automix;const tr=am.trans;if(!tr)return 'none: '+document.getElementById('amState').innerText; const O=tr.O,I=tr.I;const bo=O.beatOf(O.pos),bi=I.beatOf(I.pos);return {O:O.id,I:I.id,beatO:bo.toFixed(3),beatI:bi.toFixed(3),bpmO:O.effBpm().toFixed(2),bpmI:I.effBpm().toFixed(2),gainI:I.ch.autoGain.gain.value.toFixed(2)}}));
await p.screenshot({path:'test/shot2.png'});
const L=info.L; const wait=(L*60/124)*1000+1500; await new Promise(r=>setTimeout(r,wait));
console.log('after', await p.evaluate(()=>{const am=__dj.Automix;return {lead:am.lead.id,trans:!!am.trans,leadTrack:am.lead.track.title,otherPlaying:am.lead.other.playing,rate:am.lead.rate.toFixed(4),plan:!!am.plan,state:document.getElementById('amState').innerText}}));
await new Promise(r=>setTimeout(r,3000));
console.log('rate later', await p.evaluate(()=>__dj.Automix.lead.rate.toFixed(4)));
console.log('ERRS',errs.slice(0,10));
await b.close();})();
