# Il cambio visto da vicino: due brani come file di lamelle luminose. Il blu esce piano, l'arancio entra, in mezzo suonano insieme.
from common import *
import time, random
import numpy as np
P=32  # lamelle per beat
def env(seed,N,dens):
    r=np.random.default_rng(seed); e=np.zeros(N)
    for i in range(N):
        q=(i%P)/P; beat=(i//P)%4
        k=math.exp(-q*6.5)*(1 if beat in(0,2) else .72); sn=.62*math.exp(-q*8) if beat in(1,3) else 0
        hh=.34*math.exp(-((q*4)%1)*4.5); mel=.24+.12*math.sin(i/11+seed)+.10*math.sin(i/37)
        e[i]=max(k,sn,hh*dens,mel)*(.86+.14*r.random())
    return e
if __name__=='__main__':
    t=time.time(); final=sys.argv[1]=='final'
    s=reset(2400,1200,160 if final else 32,pct=100 if final else 40)
    box('piano',120,60,.2,mat('piano',(.003,.003,.004),.16,0,.4,.12),(0,0,-.1),0)
    N=900; pitch=.046; x0=-N*pitch/2; sm=lambda u:u*u*(3-2*u); LV=14; Z=1.85
    import bmesh
    for tr,(seed,col,y) in enumerate(((3,(.015,.20,1),.75),(8,(1,.115,.012),-.75))):
        e=env(seed,N,1+tr*.4); groups={}
        for i in range(N):
            x=x0+i*pitch; u=max(0,min(1,(x+9)/18)); g=1-sm(u) if tr==0 else sm(u)
            h=max(.02,e[i]*1.9*g**.8); l=min(LV-1,int(LV*min(1,e[i]*g**.6))); groups.setdefault(l,[]).append((x,h))
        for l,bs in groups.items():
            f=(l+.5)/LV; m=mat('m%d_%d'%(tr,l),tuple(c*.35 for c in col),.18,0,1,.05,emit=col,es=.5+3.4*f*f)
            bm=bmesh.new()
            for x,h in bs:
                r=bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(pitch*.52,pitch*.8,h*2),verts=r['verts']); bmesh.ops.translate(bm,vec=(x,y,Z),verts=r['verts'])
            me=bpy.data.meshes.new('w'); bm.to_mesh(me); bm.free(); obj('w',me,m)
    # testina: il punto in cui sei adesso
    box('testina',.022,.022,3.9,mat('t',(0,0,0),.4,emit=(1,1,1),es=5),(0,-1.25,1.95),0)
    area('top',W,260,(0,4,8),(0,0,0),20,1); area('l',A,400,(-16,-3,5),(-6,0,0),4,4); area('r',B,400,(16,-3,5),(6,0,0),4,4)
    cam((-5.6,-8.2,2.7),(.7,.2,1.55),30,1.6,(0,-1,1.8)); render('waves.png' if final else 'waves_test.png'); print('T',time.time()-t)
