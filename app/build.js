const fs=require('fs'),path=require('path');
const r=f=>fs.readFileSync(path.join(__dirname,'src',f),'utf8');
// Build di rilascio con licenza: node build.js --api=https://<ref>.supabase.co/functions/v1/api --site=https://<sito>  (serve license-public.json, vedi mixmafia-site/README.md)
const arg=k=>(process.argv.find(a=>a.startsWith('--'+k+'='))||'').slice(k.length+3).replace(/\/$/,'');
const API=arg('api'),SITE=arg('site')||API;
const PUBKEY=API?fs.readFileSync(path.join(__dirname,'license-public.json'),'utf8'):'null';
const LICENSE=r('license.js').replace("/*__MM_API__*/''",()=>JSON.stringify(API)).replace("/*__MM_SITE__*/''",()=>JSON.stringify(SITE)).replace('/*__MM_PUBKEY__*/null',()=>PUBKEY.trim());
// Richieste del pubblico via QR (src/requests.js + libreria QR in src/vendor): stesso server delle licenze
const REQUESTS=r('vendor/qrcode.js')+'\n'+r('requests.js').replace("/*__MM_REQ_API__*/''",()=>JSON.stringify(API?API.replace(/\/api\/?$/,'/requests'):''));
// Aspetto: ultimo foglio di stile, con carattere e immagine della libreria vuota dentro al file (l'app è un solo HTML)
const b64=f=>fs.readFileSync(path.join(__dirname,'src','look',f)).toString('base64');
const LOOK=(r('look/look.css')+r('look/backup.css')+r('look/connect.css')+r('look/windows.css')+r('look/jam.css')+r('look/news.css')+r('look/pairs.css')+r('look/assist.css')+r('look/style.css')+r('look/friends.css')+r('look/near.css')+r('look/sky.css')+r('look/update.css')+r('look/djsoul.css')+r('look/night.css')+r('look/kit.css')+r('look/genres.css')+r('look/lab.css')+r('look/soul-live.css')).replace('__FONT__',()=>'data:font/woff2;base64,'+b64('archivo-app.woff2')).replace('__VINYL__',()=>'data:image/webp;base64,'+b64('vinile.webp'));
const I={
 back:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6c8 0 7 11 14 11h4"/><path d="m18 14 3 3-3 3"/></svg>',
 brake:'<svg viewBox="0 0 28 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M2 4h6c8 0 6 13 18 13"/></svg>',
 lock:'<svg class="lk" viewBox="0 0 14 16" aria-hidden="true"><path class="lk-s" d="M4 8V4.8a3 3 0 0 1 6 0V8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><rect class="lk-b" x="1.8" y="7.2" width="10.4" height="7.6" rx="2.2" fill="currentColor"/></svg>',
 play:'<svg viewBox="0 0 24 24"><path d="M8 5.5v13l10.5-6.5z" fill="currentColor"/></svg>',
 prev:'<svg viewBox="0 0 24 24"><path d="M15 6l-6 6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
 tune:'<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M4 8h8M18 8h2M4 16h2M12 16h8"/><circle cx="15" cy="8" r="2.6"/><circle cx="9" cy="16" r="2.6"/></svg>',
 next:'<svg viewBox="0 0 24 24"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
};
const deck=id=>`<div class="deck" id="deck${id}">
 <div class="dhead"><div class="disc nodisc" title="Trascina il disco per fare scratch"><div class="disc-spin"><div class="disc-art"></div></div><div class="badge">${id}</div></div><div class="dmain">
 <div class="top"><div class="meta"><div class="title">—</div><div class="artist">Trascina un brano qui</div></div>
  <div class="stats"><div class="stat"><div class="v bpm">--.-</div><div class="l">BPM</div></div><button class="stat kl" data-kl="off" aria-pressed="false" aria-label="Blocca la tonalità del deck ${id}"><span class="v key">--</span><span class="l">${I.lock}<span class="kt">Key</span></span></button><div class="stat"><div class="v time" title="Tempo che resta">0:00</div><div class="l elapsed" title="Tempo suonato">0:00.0</div></div></div></div>
 <canvas class="overview"></canvas>
 <div class="pitch"><button class="nudge icon" data-n="-1" title="Rallenta (tieni premuto)">${I.prev}</button><input type="range" class="pitchSl" min="-1" max="1" step="0.0005" value="0" title="Tempo (doppio clic = 0)"><button class="nudge icon" data-n="1" title="Accelera (tieni premuto)">${I.next}</button><span class="time pitchv">+0.00%</span><button class="bpmback" title="BPM originale piano piano, entro il prossimo drop (R)">${I.back}</button><button class="dmoreb" title="Regolazioni del deck: ampiezza del pitch, griglia, stop vinile" aria-label="Regolazioni del deck ${id}" aria-expanded="false">${I.tune}</button></div>
 </div></div>
 <!-- comandi da suonare: sempre a vista, a sinistra e a destra allineati sulle tre righe -->
 <div class="full">
 <div class="row transport"><div class="cl"><button class="cue round" title="Cue">CUE</button><button class="play round" title="Play / pausa">${I.play}</button><button class="sync pill" title="Sync">SYNC</button><button class="hpb" data-pfl="${id}" aria-pressed="false" title="Ascolta il deck ${id} in cuffia" aria-label="Ascolta il deck ${id} in cuffia"></button></div><div class="cr trio"><button class="stem chipbtn" data-stem="v" title="Voce on/off">Voce</button><button class="stem chipbtn" data-stem="i" title="Base on/off">Base</button><button class="echo chipbtn" title="Echo a tempo">Echo</button></div></div>
 <div class="row cues"><div class="cl"><span class="hot">${[1,2,3,4].map(i=>`<button class="pad" title="Hot cue ${i} (Shift+clic cancella)">${i}</button>`).join('')}</span></div><div class="cr"><span class="seg mini jumps"><button class="bj" data-j="-4" title="Indietro 4 beat">−4</button><button class="bj" data-j="4" title="Avanti 4 beat">+4</button></span><span class="hcar loopcar"><button class="hprev" aria-label="Loop più corto"><span></span></button><button class="hsel" title="Loop acceso/spento (L per uscire)" aria-label="Loop: tocca per accendere o uscire"><small>Loop</small><span class="hn"></span></button><button class="hnext" aria-label="Loop più lungo"><span></span></button></span></div></div>
 <div class="row hands"><div class="cl"><span class="hcar fxcar"><button class="hprev" aria-label="Effetto precedente"><span></span></button><button class="hsel" aria-label="Effetto: tocca per accendere, tieni premuto per usarlo al volo"><span class="hn"></span><em class="hwait"></em></button><button class="hnext" aria-label="Effetto successivo"><span></span></button></span><button class="hbeat" title="Tempo dell'effetto in beat">1</button><div class="knob hamt" data-min="0" data-max="1" data-def="0" data-v="0.5" title="Quantità effetto (doppio clic = quella consigliata)"></div></div><div class="cr"><span class="hcar rollcar"><button class="hprev" aria-label="Roll più corto"><span></span></button><button class="hsel" aria-label="Roll: tieni premuto"><small>Roll</small><span class="hn"></span></button><button class="hnext" aria-label="Roll più lungo"><span></span></button></span></div></div>
 </div>
 <!-- cose che si regolano prima o ogni tanto: un clic, subito -->
 <div class="dmore" hidden>
  <div><span>Pitch</span><span class="seg mini rseg">${[['0.08','±8'],['0.16','±16'],['0.5','±50']].map(([v,l])=>`<button data-r="${v}">${l}</button>`).join('')}</span><select class="range" hidden><option value="0.08">±8</option><option value="0.16">±16</option><option value="0.5">±50</option></select></div>
  <div><span>Griglia BPM</span><span class="seg mini"><button class="d2" title="BPM ÷2">½×</button><button class="x2" title="BPM ×2">2×</button></span></div>
  <div><span>Stop vinile</span><button class="brk" title="Quanto dura lo stop quando premi pausa: clicca per scegliere, rotella per regolarlo">${I.brake}<b>off</b></button></div>
  <div class="pitch"><span>Tempo originale</span><button class="reset ghost" title="Tempo originale">0</button></div>
 </div>
</div>`;
let h=r('index.template.html').replace('/*__CSS__*/',()=>r('style.css')+'\n'+r('requests.css')+'\n'+r('link.css')+'\n'+r('hands.css')).replace('<!--__DECK_A__-->',deck('A')).replace('<!--__DECK_B__-->',deck('B'))
 .replace('/*__PARTS__*/',()=>r('parts-worker.js').replace(/<\/script/gi,'<\\/script')).replace('/*__STEMS__*/',()=>r('stems-worker.js').replace(/<\/script/gi,'<\\/script')).replace('/*__ANALYSIS__*/',()=>r('analysis.js').replace(/<\/script/gi,'<\\/script')).replace('/*__APP__*/',()=>r('app.js').replace('/*__LICENSE__*/',()=>LICENSE).replace('/*__MIDI__*/',()=>r('midi-presets.js')+'\n'+r('midi.js')+'\n'+r('look/console.js')+'\n'+r('songfx.js')+'\n'+r('drivers.js')+'\n'+r('phones.js')+'\n'+r('hands.js')+'\n'+r('keylock-dsp.js')+'\n'+r('keylock.js')+'\n'+r('rec.js')+'\n'+REQUESTS+'\n'+r('avatars.js')+'\n'+r('link.js')+'\n'+r('remote.js')+'\n'+r('b2b.js')+'\n'+r('jam.js')+'\n'+r('look/fx-art.js')+'\n'+r('look/automix.js')+'\n'+r('kit.js')+'\n'+r('replay.js')+'\n'+r('filecheck.js')+'\n'+r('quality.js')+'\n'+r('genres.js')+'\n'+r('same.js')+'\n'+r('setpath.js')+'\n'+r('ontime.js')+'\n'+r('pairs.js')+'\n'+r('assist.js')+'\n'+r('smart.js')+'\n'+r('vote-ui.js')+'\n'+r('votes.js')+'\n'+r('taste.js')+'\n'+r('soul-look.js')+'\n'+r('soul.js')+'\n'+r('soul3d.js')+'\n'+r('galaxy.js')+'\n'+r('djsoul.js')+'\n'+r('night.js')+'\n'+r('learn.js')+'\n'+r('moves.js')+'\n'+r('vinyl.js')+'\n'+r('scratch.js')+'\n'+r('lab.js')+'\n'+r('lab-sound.js')+'\n'+r('lab-org.js')+'\n'+r('lab-cell.js')+'\n'+r('lab-ui.js')+'\n'+r('sign.js')+'\n'+r('style.js')+'\n'+r('nodes.js')+'\n'+r('soul-live.js')+'\n'+r('soul-air.js')+'\n'+r('vote-sync.js')+'\n'+r('look/master.js')+'\n'+r('look/tidy.js')+'\n'+r('look/guide.js')+'\n'+r('backup.js')+'\n'+r('friend-files.js')+'\n'+r('friend-send.js')+'\n'+r('friend-near.js')+'\n'+r('friend-card.js')+'\n'+r('friend-sky.js')+'\n'+r('friends.js')+'\n'+r('update.js')+'\n'+r('look/phone.js')).replace(/<\/script/gi,'<\\/script'));
fs.mkdirSync(path.join(__dirname,'dist'),{recursive:true});
h=h.replace('</style>',()=>LOOK+'\n</style>'); // l'aspetto va sempre per ultimo
h=h.replace('</style>',()=>r('look/motion.css')+r('look/phone.css')+'\n</style>').replace('/*__MOTION__*/',()=>r('look/motion.js')); // animazioni
// cosa può girare e con chi può parlare l'app (vedi csp.js). Sempre per ultimo. Senza --api (prove) la rete resta aperta: serve ai server finti
h=require('./csp.js').protect(h,'app',API?[new URL(API).origin]:['*']);
fs.writeFileSync(path.join(__dirname,'dist','index.html'),h); console.log('dist/index.html',h.length);

// rete per separare la voce: file a parte, l'app lo carica solo quando serve
for(const f of ['voice-net.js','parts-net.js'])fs.copyFileSync(path.join(__dirname,'net',f),path.join(__dirname,'dist',f));
