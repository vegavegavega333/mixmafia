const puppeteer=require('puppeteer-core');const path=require('path'),assert=require('assert');const sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{const b=await puppeteer.launch({executablePath:process.env.CHROME||'/usr/bin/google-chrome',headless:'new',userDataDir:path.join(require('os').tmpdir(),'mmpl'+Date.now()),args:['--no-sandbox','--autoplay-policy=no-user-gesture-required']});
const p=await b.newPage();const clk=s=>p.$eval(s,e=>e.click());await p.setViewport({width:1440,height:900});const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+path.resolve('../dist/index.html'));
await (await p.$('#fileInput')).uploadFile(...[0,1,5,6,7].map(i=>path.resolve(`t${i}.wav`)));
await p.waitForFunction(()=>__dj.lib.tracks.length===5&&__dj.lib.tracks.every(t=>t.status==='pronto'),{timeout:60000});
// crea playlist da UI
await clk('#plNew'); await p.type('#plNewName','Prova'); await p.keyboard.press('Enter'); await sleep(200);
await p.evaluate(()=>__dj.setLibView('all')); await sleep(100);
for(const id of [2,1,3]) await clk(`#libBody tr[data-id="${id}"] button[data-act="P"]`);
await clk('#plList [data-pl]'); await sleep(200);
console.log('playlist view', await p.evaluate(()=>[...document.querySelectorAll('#libBody tr')].map(r=>r.children[1].textContent.trim()).join(',')));
await clk('#libBody tr[data-id="3"] button[data-act="up"]'); await sleep(100);
console.log('after up', await p.evaluate(()=>[...document.querySelectorAll('#libBody tr')].map(r=>r.children[1].textContent.trim()).join(',')));
assert.deepStrictEqual(await p.evaluate(()=>__dj.Playlists.list[0].keys.length),3);
// import rekordbox
await (await p.$('#rbInput')).uploadFile(path.resolve('rb.xml')); await sleep(800);
console.log('playlists', await p.evaluate(()=>__dj.Playlists.list.map(x=>x.name+':'+x.keys.length).join(' | ')));
console.log('hot t6', await p.evaluate(()=>JSON.stringify(__dj.lib.tracks.find(t=>t.name==='t6.wav').hot)));
await p.evaluate(()=>__dj.setLibView('pl:'+__dj.Playlists.list.find(x=>x.name==='Sabato').id)); await sleep(200);
await p.screenshot({path:'pl.png'});
// reload persistence
await p.reload(); await p.waitForFunction(()=>__dj.lib.tracks.length===5,{timeout:20000}); await sleep(500);
console.log('after reload', await p.evaluate(()=>__dj.Playlists.list.map(x=>x.name+':'+__dj.Playlists.tracks(x).map(t=>t.name).join('>')).join(' | ')), await p.evaluate(()=>JSON.stringify(__dj.lib.tracks.find(t=>t.name==='t6.wav').hot)));
assert(await p.evaluate(()=>__dj.Playlists.list.length>=2&&__dj.Playlists.tracks(__dj.Playlists.list[0]).length===3));
// automix in ordine
await p.evaluate(()=>__dj.setLibView('pl:'+__dj.Playlists.list.find(x=>x.name==='Sabato').id)); await sleep(100);
await clk('[data-pla="play"]'); await p.waitForFunction(()=>__dj.Automix.on&&__dj.Automix.lead&&__dj.Automix.plan,{timeout:30000}); await sleep(500);
console.log('in ordine: A=',await p.evaluate(()=>__dj.decks.A.track.name+' playing '+__dj.decks.A.playing+' B='+(__dj.decks.B.track&&__dj.decks.B.track.name)+' queue='+__dj.Automix.queue.map(t=>t.name).join(',')+' src='+__dj.Automix.queueSource));
await clk('[data-pla="compat"]');await clk('[data-pla="play"]'); await p.waitForFunction(()=>__dj.Automix.on&&__dj.Automix.lead&&__dj.Automix.plan,{timeout:30000}); await sleep(500);
console.log('compat: A=',await p.evaluate(()=>__dj.decks.A.track.name+' B='+(__dj.decks.B.track&&__dj.decks.B.track.name)+' queue='+__dj.Automix.queue.map(t=>t.name).join(',')));
await p.evaluate(()=>{__dj.Automix.stop();__dj.decks.A.stop();__dj.decks.B.stop();});
console.log('ERRS',errs);await b.close();assert.deepStrictEqual(errs,[]);})().catch(e=>{console.error('FALLITO',e);process.exit(1);});
