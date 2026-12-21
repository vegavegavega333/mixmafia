// carica i brani di prova con nomi e copertine inventate e lascia l'app in un punto bello del mix
module.exports=async function(p,html){
 const fs=require('fs');await p.goto('file://'+html);
 await p.setInputFiles('#fileInput',fs.readdirSync('/tmp/sim').filter(f=>f.endsWith('.wav')).map(f=>'/tmp/sim/'+f));
 await p.waitForFunction(()=>__dj.lib.tracks.length===9&&__dj.lib.tracks.every(t=>t.status==='pronto'),null,{timeout:120000});
 await p.evaluate(async()=>{
  const N={trap1:['Notte piena','Kaido'],trap2:['Zona nord','Reva'],trap3:['Fumo e neon','Kaido, Sette'],reg1:['Bajo cero','La Mira'],reg2:['Otra vuelta','Nando Rey'],reg3:['Sin hora','La Mira, Tello'],house1:['Late checkout','Mono Drive'],house2:['Glass room','Ilse Vann'],house3:['Seven a.m.','Mono Drive']};
  const art=(s)=>{const c=document.createElement('canvas');c.width=c.height=256;const g=c.getContext('2d');let r=s*7919+17;const R=()=>((r=(r*16807)%2147483647)/2147483647);
   const P=[['#10131c','#3fa2ff','#dfe9ff'],['#1b0d08','#ff7a3d','#ffe3cf'],['#120a1e','#a78bfa','#f1eaff'],['#1c060b','#ff2d4d','#ffd9df'],['#07170f','#3ddc97','#dffbee'],['#17140a','#ffc94d','#fff3d0'],['#e9e4da','#1a1a1a','#ff2d4d'],['#0b1a22','#58d3e6','#f4f4f4'],['#d9d9de','#2440ff','#0b0b0f']][s%9];
   g.fillStyle=P[0];g.fillRect(0,0,256,256);const k=s%5;
   if(k===0){for(let i=9;i>0;i--){g.beginPath();g.arc(128+R()*20,150,i*15,0,7);g.strokeStyle=P[1];g.lineWidth=2+i*.8;g.globalAlpha=.25+i*.07;g.stroke()}}
   if(k===1){for(let i=0;i<14;i++){g.fillStyle=i%3?P[1]:P[2];const h=30+R()*170;g.fillRect(14+i*16.6,128-h/2,9,h)}}
   if(k===2){const q=g.createRadialGradient(90,80,10,128,128,150);q.addColorStop(0,P[2]);q.addColorStop(.35,P[1]);q.addColorStop(1,P[0]);g.fillStyle=q;g.beginPath();g.arc(128,128,96,0,7);g.fill()}
   if(k===3){g.fillStyle=P[1];g.beginPath();g.moveTo(0,256);g.lineTo(256,40);g.lineTo(256,256);g.fill();g.fillStyle=P[2];g.beginPath();g.arc(80,80,34,0,7);g.fill()}
   if(k===4){g.fillStyle=P[1];for(let y=0;y<6;y++)for(let x=0;x<6;x++){g.beginPath();g.arc(33+x*38,33+y*38,3+R()*14,0,7);g.fill()}}
   g.globalAlpha=1;return c.toDataURL('image/jpeg',.85)};
  __dj.lib.tracks.forEach((t,i)=>{const n=N[t.title]||N[t.name.replace('.wav','')];if(n){t.title=n[0];t.artist=n[1]}t.cover=art(i);t._coverP=Promise.resolve(t.cover)});
  const T=n=>__dj.lib.tracks.find(t=>t.title===n);
  await __dj.decks.A.load(T('Late checkout'));await __dj.decks.B.load(T('Glass room'));
  ['Seven a.m.','Otra vuelta','Sin hora','Zona nord'].forEach(n=>__dj.Automix.add(T(n)));
  __dj.setLibView('all');
 });
 await p.waitForTimeout(600);
 await p.evaluate(()=>{const A=__dj.decks.A,B=__dj.decks.B;[1,2,3].forEach(i=>{A.seek(A.posOfBeat(i*32));document.querySelectorAll('#deckA .pad')[i-1].click()});[0,2].forEach(i=>{B.seek(B.posOfBeat(i*32+16));document.querySelectorAll('#deckB .pad')[i].click()});document.querySelector('#deckB .sync').click();A.seek(A.posOfBeat(63.2));B.seek(B.posOfBeat(31.2));document.querySelector('#deckA .play').click();document.querySelector('#deckB .play').click()});
 await p.waitForTimeout(1700);
};
