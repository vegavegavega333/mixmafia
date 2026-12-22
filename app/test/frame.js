const puppeteer=require('puppeteer-core');const path=require('path');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:'/usr/bin/google-chrome',headless:'new',userDataDir:'/tmp/mmf'+Date.now(),args:['--no-sandbox','--allow-file-access-from-files']});
const p=await b.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('test/frame.html'));await sleep(2500);
const f=p.frames().find(x=>x.url().includes('dist'));
await f.evaluate(()=>{document.querySelector('[data-tab="connect"]').click();document.querySelector('.cn-midi').open=true;});await sleep(300);
console.log(await f.evaluate(()=>document.querySelector('#midiPanel').innerText.slice(0,300)));
console.log('src len',await f.evaluate(()=>window.__MM_SRC.length), 'has dl', await f.evaluate(()=>!!document.querySelector('#midiDl')));
console.log('ERRS',errs);await b.close();})();
