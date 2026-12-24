# Brani di prova "realistici": trap (808 a mezzo tempo), reggaeton (dembow), house (cassa dritta).
# Struttura nota: intro senza bassi, drop, strofa, break senza bassi, ritornello, outro. Voce al centro, accordi ai lati.
import numpy as np, json, sys, wave
SR=44100; OUT=sys.argv[1] if len(sys.argv)>1 else '/tmp/gen'; SEED=int(sys.argv[2]) if len(sys.argv)>2 else 7; rng=np.random.default_rng(SEED)
NOTES=['C','C#','D','D#','E','F','F#','G','G#','A','A#','B']
def mtof(m): return 440*2**((m-69)/12)
def add(buf,start,sig,gl=1.0,gr=1.0):
    s=int(start*SR); 
    if s>=buf.shape[1]: return
    e=min(buf.shape[1],s+len(sig)); n=e-s
    buf[0,s:e]+=sig[:n]*gl; buf[1,s:e]+=sig[:n]*gr
def env(n,a=0.003,d=0.2):
    t=np.arange(n)/SR; return np.minimum(1,t/a)*np.exp(-t/d)
def kick(): n=int(0.35*SR); t=np.arange(n)/SR; f=45+80*np.exp(-t/0.04); return np.sin(2*np.pi*np.cumsum(f)/SR)*env(n,0.001,0.12)*0.9
def b808(freq,dur): n=int(dur*SR); t=np.arange(n)/SR; f=freq*(1+0.8*np.exp(-t/0.03)); return np.tanh(1.5*np.sin(2*np.pi*np.cumsum(f)/SR))*env(n,0.002,dur*0.6)*0.7
def bassnote(freq,dur): n=int(dur*SR); t=np.arange(n)/SR; return (np.sin(2*np.pi*freq*t)+0.3*np.sin(4*np.pi*freq*t))*env(n,0.005,dur*0.5)*0.5
def noise(n): x=rng.standard_normal(n); return x
def hat(dur=0.05): n=int(dur*SR); x=np.diff(noise(n+1)); return x*env(n,0.001,dur*0.3)*0.12
def snare(): n=int(0.2*SR); x=noise(n); x=x-np.convolve(x,np.ones(8)/8,'same'); t=np.arange(n)/SR; return (x*0.5+np.sin(2*np.pi*190*t))*env(n,0.001,0.06)*0.45
def chord(root,minor,dur):
    n=int(dur*SR); t=np.arange(n)/SR; ints=[0,3,7,12] if minor else [0,4,7,12]; L=np.zeros(n); R=np.zeros(n)
    for i,iv in enumerate(ints):
        f=mtof(root+iv); ph=rng.random()*6.28
        L+=np.sign(np.sin(2*np.pi*f*1.003*t+ph))*0.03; R+=np.sign(np.sin(2*np.pi*f*0.997*t+ph+1))*0.03
    e=np.minimum(1,t/0.05)*np.minimum(1,(dur-t)/0.05); return L*e,R*e
def voice(f,dur):
    n=int(dur*SR); t=np.arange(n)/SR; vib=1+0.006*np.sin(2*np.pi*5.5*t); ph=2*np.pi*np.cumsum(f*vib)/SR
    x=sum(np.sin(k*ph)*a for k,a in [(1,1),(2,0.6),(3,0.45),(4,0.25),(5,0.15)])
    return x*np.minimum(1,t/0.03)*np.minimum(1,(dur-t)/0.05)*0.12
def make(name,genre,bpm,key_pc,minor,intro=32,first=0.25,brk=16,drift=0.0,outro=32,full=False):
    # brk=0: brano senza break; drift: tempo che oscilla (registrazione live), ampiezza relativa
    secs=[('intro',intro,False),('strofa',64,True)]+([('break',brk,False)] if brk else [])+[('rit',64,True),('outro',outro,False)]
    # full: brano intero come un singolo vero (~3'): intro, ritornello, strofa, ritornello, break, strofa, ritornello, outro
    if full: secs=[('intro',intro,False),('rit',32,True),('strofa',64,True),('rit',32,True),('break',16,False),('strofa',64,True),('rit',32,True),('outro',outro,False)]
    nb=sum(s[1] for s in secs)
    BT=[first]
    for b in range(nb+1): BT.append(BT[-1]+60/(bpm*(1+drift*np.sin(2*np.pi*b/96))))
    dur=BT[-1]+2; buf=np.zeros((2,int(dur*SR)))
    scale=[0,2,3,5,7,8,10] if minor else [0,2,4,5,7,9,11]; root=48+key_pc
    prog=[0,5,3,4] if minor else [0,5,3,4]
    k=0; drop=None; bsec=[]
    for sname,L,bass in secs:
        if bass and drop is None: drop=k
        if bass: bsec.append([k,k+L])
        for b in range(k,k+L):
            t=BT[b]; bl=BT[b+1]-BT[b]; bar=b//4; deg=prog[bar%4]; cr=root+scale[deg%7]
            if b%4==0: cl,cr_=chord(cr+12,minor if deg in(0,3) else False,4*bl); add(buf,t,cl,1,0); add(buf,t,cr_,0,1)
            # hats sempre (anche intro), sui lati
            for s16 in range(2 if genre!='trap' else 4): add(buf,t+s16*bl/(2 if genre!='trap' else 4),hat(),0.9,0.5)
            if not bass:
                continue
            if genre=='house':
                add(buf,t,kick()); add(buf,t+bl/2,bassnote(mtof(cr-12),bl*0.45))
                if b%2==1: add(buf,t,snare()*0.6)
            elif genre=='reggaeton':
                add(buf,t,kick()); 
                if b%2==0: add(buf,t+0.75*bl,snare()*0.7)
                else: add(buf,t+0.5*bl,snare()*0.7)
                if b%2==0: add(buf,t,bassnote(mtof(cr-12),bl*1.8))
            elif genre=='rap': # boom bap: cassa sull'1 e in levare, rullante sul 2 e sul 4
                if b%4==0: add(buf,t,kick()); add(buf,t,bassnote(mtof(cr-12),bl*1.5))
                if b%4==2: add(buf,t+0.5*bl,kick())
                if b%2==1: add(buf,t,snare())
            else: # trap: mezzo tempo, 808 irregolari
                pos=b%8
                if pos in (0,5): add(buf,t,kick()); add(buf,t,b808(mtof(cr-24),bl*2.2))
                if pos==3: add(buf,t+0.5*bl,b808(mtof(cr-24),bl*1.2))
                if pos in (2,6): add(buf,t,snare())
            # voce in strofa e ritornello, al centro
            if sname in ('strofa','rit') and b%2==0:
                deg2=[0,2,4,2,1,0,4,3][(b//2)%8]; f=mtof(root+24+scale[(deg+deg2)%7]); add(buf,t,voice(f,bl*1.8))
        k+=L
    buf/=max(1e-9,np.abs(buf).max())*1.12
    with wave.open(f'{OUT}/{name}.wav','wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(SR); w.writeframes((buf.T*32767).astype('<i2').tobytes())
    return dict(name=name,genre=genre,bpm=bpm,key=NOTES[key_pc]+('m' if minor else ''),drop=drop,first=first,beats=nb,brk=(intro+128 if full else intro+64) if brk else None,bass=bsec,drift=drift,bt=[round(x,4) for x in BT] if drift else None)
T=[]
if SEED==100:
    # salti di genere e BPM, come in un set vero
    for i,(g,b,k,mi) in enumerate([('reggaeton',95,7,True),('house',124,9,True),('trap',140,2,True),('reggaeton',90,0,False),('trap',150,4,True),('house',126,7,True),('reggaeton',100,9,True),('trap',75,5,True),('house',120,2,True)]):
        T.append(make(f'j{i}_{g[:3]}{b}',g,b,k,mi,32,round(0.07*i+0.05,3)))
elif SEED==200:
    # brani difficili: intro lunga, senza break, live con tempo che varia, outro corta
    T.append(make('d0_introlunga','house',124,9,True,96,0.2)); T.append(make('d1_nobreak','reggaeton',96,7,True,16,0.1,brk=0))
    T.append(make('d2_nobreak_trap','trap',142,2,True,16,0.3,brk=0)); T.append(make('d3_live','house',122,4,True,32,0.15,drift=0.012))
    T.append(make('d4_live_reg','reggaeton',94,0,False,32,0.25,drift=0.015)); T.append(make('d5_outrocorta','trap',138,5,True,32,0.4,outro=8))
elif SEED==300:
    # brani interi (~3') trap e reggaeton: misura quanto resta in onda ciascuno e dove esce
    for i,(g,b,k,mi,it) in enumerate([('reggaeton',94,7,True,16),('reggaeton',96,9,True,8),('reggaeton',92,2,True,16),('trap',140,4,True,16),('trap',142,9,True,8),('trap',138,0,False,16),('reggaeton',95,5,True,16),('trap',141,7,True,16)]):
        T.append(make(f'f{i}_{g[:3]}{b}',g,b,k,mi,it,round(0.06*i+0.1,3),outro=16,full=True))
elif SEED==400:
    # stessi BPM, generi diversi: il rap non va preso per reggaeton
    for i,(g,b) in enumerate([('rap',89),('rap',95),('rap',104),('trap',82),('reggaeton',90),('reggaeton',96),('reggaeton',104)]):
        T.append(make(f'g{i}_{g}{b}',g,b,(i*5)%12,True,16,round(0.05*i+0.1,3)))
elif SEED==7:
    T.append(make('trap1','trap',140,9,True,32,0.30)); T.append(make('trap2','trap',142,4,True,16,0.11)); T.append(make('trap3','trap',138,2,True,48,0.52))
    T.append(make('reg1','reggaeton',94,7,True,16,0.20)); T.append(make('reg2','reggaeton',96,9,True,32,0.05)); T.append(make('reg3','reggaeton',98,0,False,16,0.33))
    T.append(make('house1','house',124,9,True,32,0.15)); T.append(make('house2','house',126,7,True,32,0.42)); T.append(make('house3','house',122,2,True,16,0.27))
else:
    r=np.random.default_rng(SEED+1)
    for g,lo,hi in [('trap',128,152),('reggaeton',86,104),('house',116,130)]:
        for i in range(3):
            T.append(make(f'{g[:3]}{i}',g,int(r.integers(lo,hi+1)),int(r.integers(0,12)),bool(r.random()<0.75),int(r.choice([16,32,48])),round(float(r.random()*0.5),3)))
json.dump(T,open(f'{OUT}/truth.json','w'),indent=1); print(json.dumps(T))
