// Console MIDI simulata (DDJ-FLX4): costo di ogni messaggio, raffiche di jog, pitch a 14 bit, spinta del jog sulla fase.
const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmsm'+Date.now(),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.evaluateOnNewDocument(()=>{const mk=(id,name)=>({id,name,state:'connected',onmidimessage:null});window.__inputs=new Map([['1',mk('1','DDJ-FLX4')]]);const acc={inputs:window.__inputs,outputs:new Map(),onstatechange:null};navigator.requestMIDIAccess=async()=>acc;
 window.__send=(bytes)=>{const t=performance.now();window.__inputs.get('1').onmidimessage({data:new Uint8Array(bytes)});return performance.now()-t;};});
await p.goto('file://'+path.resolve(__dirname,'../dist/index.html'));
await (await p.$('#fileInput')).uploadFile('/tmp/sim/a_house1.wav','/tmp/sim/a_house2.wav');
await p.waitForFunction(()=>__dj.lib.tracks.length===2&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
await p.evaluate(async()=>{await __dj.decks.A.load(__dj.lib.tracks[0]);await __dj.decks.B.load(__dj.lib.tracks[1]);});
await p.click('[data-tab="connect"]'); await p.click('.cn-midi summary');await sleep(100);await p.click('#midiOn');await sleep(300);
const r=await p.evaluate(async()=>{
  const sleep=ms=>new Promise(r=>setTimeout(r,ms)), A=__dj.decks.A, B=__dj.decks.B, out={};
  window.__lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())__lt.push(e.duration)}).observe({entryTypes:['longtask']});
  // play: tempo di gestione del messaggio
  out.playMs=__send([0x90,0x0B,127]);__send([0x90,0x0B,0]);await sleep(300);
  B.sync();B.play();await sleep(500);
  // pitch 14 bit: sweep lento, risoluzione e monotonia
  let prev=null,mono=true,steps=[],cost=[];for(let v=0;v<16384;v+=37){const t0=performance.now();__send([0xB0,0x00,v>>7]);__send([0xB0,0x20,v&127]);cost.push(performance.now()-t0);const rr=A.rate;if(prev!=null){if(rr>prev+1e-9)mono=false;steps.push(Math.abs(rr-prev));}prev=rr;}
  out.pitch={monotono:mono,passoMin:Math.min(...steps.filter(s=>s>0)).toExponential(2),costoMedioMs:(cost.reduce((a,b)=>a+b)/cost.length).toFixed(3),costoMaxMs:Math.max(...cost).toFixed(2)};
  __send([0xB0,0x00,64]);__send([0xB0,0x20,0]);await sleep(100);out.rateCentro=A.rate;
  // spinta col jog: stessa rotazione (60 tacche) a velocità diverse, spostamento di fase risultante
  const phase=()=>{const bo=A.beatOf(A.pos);return bo;};
  out.jog=[];
  for(const [msgs,per,dt] of [[60,1,2],[20,3,6],[6,10,20],[60,1,25]]){
    await sleep(400);const b0=phase()-B.beatOf(B.pos);let c=[];
    for(let i=0;i<msgs;i++){c.push(__send([0xB0,0x21,64+per]));await sleep(dt);}
    await sleep(600);const b1=phase()-B.beatOf(B.pos);
    out.jog.push({tacche:msgs*per,msgOgniMs:dt,spostamentoMs:((b1-b0)*A.a.beatLen*1000).toFixed(1),rateDopo:A.rate.toFixed(5),costoMaxMs:Math.max(...c).toFixed(2)});
  }
  // raffica: 3000 messaggi jog in 3 s (jog HD), misura i task lunghi
  const t0=performance.now();let n=0;while(performance.now()-t0<3000){__send([0xB0,0x21,65]);n++;if(n%30===0)await sleep(1);}
  await sleep(300);out.raffica={messaggi:n,taskLunghi:__lt.length,maxTaskMs:Math.max(0,...__lt).toFixed(0),rateDopo:A.rate.toFixed(5)};
  return out;});
console.log(JSON.stringify(r,null,1));console.log('ERRS',errs);await b.close();})();
