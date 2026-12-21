# Consolle: controller modellato + portatile con la vera schermata di MixMafia. Punto di vista di chi suona.
from common import *
import time, random
def txt(name,body,size,m,loc,parent=None,rot=(0,0,0)):
    c=bpy.data.curves.new(name,'FONT'); c.body=body; c.size=size; c.align_x='CENTER'; c.align_y='CENTER'; o=bpy.data.objects.new(name,c); bpy.context.collection.objects.link(o); o.data.materials.append(m); o.location=loc; o.rotation_euler=rot
    if parent:o.parent=parent
    return o
def controller():
    body=mat('corpo',(.012,.013,.016),.34,.6); face=mat('piastra',(.020,.021,.025),.42,.85); rub=mat('gomma',(.012,.012,.013),.6)
    alu=mat('allu',(.62,.64,.68),.2,1); dark=mat('nero lucido',(.004,.004,.005),.08,0,1,.03); cap=mat('cappuccio',(.03,.031,.035),.35,.2); line=mat('segno',(1,1,1),.4,emit=(1,1,1),es=1.2)
    ink=mat('scritte',(.55,.57,.62),.6)
    glow={'A':mat('gA',(0,0,0),.4,emit=(.02,.22,1),es=3.4),'B':mat('gB',(0,0,0),.4,emit=(1,.12,.02),es=3.0)}
    play=mat('play',(0,0,0),.4,emit=(.05,.85,.38),es=2.2); cue=mat('cue',(0,0,0),.4,emit=(1,.45,.03),es=2)
    box('corpo',12.6,6.4,.62,body,(0,0,0),.10); box('piastra',12.36,6.16,.06,face,(0,0,.32),.03); z=.35
    def knob(x,y,r=.17,ang=0,m=cap):
        cyl('k',r*1.18,.05,rub,(x,y,z+.02),48,.01); o=cyl('k2',r,.34,m,(x,y,z+.20),48,.035,rad2=r*.88)
        box('t',.028,r*.95,.02,line,(x+math.sin(ang)*r*.45,y+math.cos(ang)*r*.45,z+.375),0,rot=(0,0,-ang))
    def fader(x,y,L,pos,w=.34,horiz=False):
        sx,sy=(L,.06) if horiz else (.06,L); box('slot',sx,sy,.02,dark,(x,y,z+.005),.0)
        px,py=(x+pos*L/2,y) if horiz else (x,y+pos*L/2)
        cx,cy=(.24,w) if horiz else (w,.24); box('cap',cx,cy,.24,cap,(px,py,z+.14),.04)
        lx,ly=(.025,w*.98) if horiz else (w*.98,.025); box('cl',lx,ly,.01,line,(px,py,z+.265),0)
    for side,sg in(('A',-1),('B',1)):
        jx,jy=sg*3.72,.55
        lathe('jog base',[(1.86,0),(1.86,.10),(1.80,.14),(1.72,.14)],body,160,(jx,jy,z))
        lathe('anello',[(1.72,.13),(1.72,.155),(1.67,.155),(1.67,.13)],glow[side],160,(jx,jy,z))
        # bordo zigrinato
        N=120; vs=[];fs=[]
        for i in range(N*2):
            a=math.pi*i/N; r=1.62 if i%2 else 1.58
            vs+=[(r*math.cos(a),r*math.sin(a),.10),(r*math.cos(a),r*math.sin(a),.34),((r-.07)*math.cos(a),(r-.07)*math.sin(a),.385)]
        n=N*2
        for i in range(n):
            j=(i+1)%n; fs+=[(i*3,j*3,j*3+1,i*3+1),(i*3+1,j*3+1,j*3+2,i*3+2)]
        me=bpy.data.meshes.new('zig'); me.from_pydata(vs,[],fs); obj('zig',me,alu,(jx,jy,z))
        top=mat('jog'+side,(.045,.047,.052),.30,1,aniso=.85); lathe('jog top',[(1.53,.385),(1.50,.39),(.62,.375),(.60,.36)],top,200,(jx,jy,z))
        lathe('jog c',[(.60,.36),(0,.36)],dark,96,(jx,jy,z))
        am=mat('ast'+side,(0,0,0),.4,emit=(.02,.22,1) if side=='A' else (1,.12,.02),es=2.6)
        asterisk('a'+side,am,.30,.075,.02,(jx,jy,z+.372),(0,0,.35*sg),bev=.006)
        # pad 4x2, qualcuno acceso
        for r in range(2):
            for c in range(4):
                on=(r==0 and c<(3 if side=='A' else 2)) or (r==1 and c==1 and side=='B')
                m=glow[side] if on else rub
                if on: m=mat('pad%s%d%d'%(side,r,c),(.02,.02,.02),.45,emit=(.02,.2,.95) if side=='A' else (1,.13,.02),es=.9)
                box('pad',.56,.46,.10,m,(jx-1.02+c*.68+.12,-2.05-r*.56,z+.05),.045)
        x=jx-1.72+.05
        cyl('cue',.25,.09,cap,(x,-2.05,z+.045),48,.02); lathe('cr',[(.27,.02),(.27,.06),(.245,.06)],cue,48,(x,-2.05,z)); 
        cyl('play',.25,.09,cap,(x,-2.61,z+.045),48,.02); lathe('pr',[(.27,.02),(.27,.06),(.245,.06)],play,48,(x,-2.61,z))
        fader(jx+sg*2.17 if sg>0 else jx+2.17-4.34, .1,2.4,-.12 if sg<0 else .1,.30)
        mx=sg*.72
        for i,a in enumerate((.15,-.3,.5 if sg<0 else -1.9,.2)): knob(mx,2.45-i*.68,.17,a)
        fader(mx,-1.05,1.75,.55 if sg<0 else .1,.36)
        for i in range(3): knob(sg*(2.35+i*.62),2.72,.13,random.Random(i+sg).uniform(-1.5,1.5))
    # misuratori di livello
    for sg,co in((-1,A),(1,B)):
        for i in range(13):
            lit=i<(10 if sg<0 else 8); c=(.05,.8,.4) if i<9 else((1,.6,.08) if i<11 else (1,.1,.12))
            box('vu',.07,.075,.02,mat('vu',(.01,.01,.01),.4,emit=c if lit else None,es=1.6),(sg*.13,-1.9+i*.13+.2,z+.01),0)
    fader(0,-2.62,1.9,-.35,.40,True); knob(0,2.45,.17,.4,alu)
    txt('nome','MixMafia',.20,ink,(0,.95,z+.004))
def laptop(img,loc=(0,7.7,.45)):
    lid=mat('scocca',(.16,.165,.18),.32,1); bez=mat('cornice',(.003,.003,.004),.12,0,1,.03)
    W_,H_=9.0,5.625; root=bpy.data.objects.new('laptop',None); bpy.context.collection.objects.link(root); root.location=loc; root.rotation_euler=(math.radians(72),0,0)
    box('lid',W_+.34,H_+.42,.12,lid,(0,H_/2,-.075),.05,root); box('bez',W_+.26,H_+.34,.02,bez,(0,H_/2,-.01),.008,root)
    me=bpy.data.meshes.new('scr'); me.from_pydata([(-W_/2,0,.006),(W_/2,0,.006),(W_/2,H_,.006),(-W_/2,H_,.006)],[],[(0,1,2,3)]); uv=me.uv_layers.new()
    for i,u in enumerate([(0,0),(1,0),(1,1),(0,1)]): uv.data[i].uv=u
    m=bpy.data.materials.new('schermo'); m.use_nodes=True; nt=m.node_tree; p=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); t=nt.nodes.new('ShaderNodeTexImage'); t.image=bpy.data.images.load(img); t.interpolation='Cubic'
    nt.links.new(t.outputs[0],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=1.25; p.inputs['Base Color'].default_value=(0,0,0,1); p.inputs['Roughness'].default_value=.25
    obj('scr',me,m,parent=root)
    box('tast',W_+.34,4.1,.18,lid,(loc[0],loc[1]-2.05+.05,loc[2]-.16),.06); box('kbd',W_-.6,2.5,.02,bez,(loc[0],loc[1]-1.5,loc[2]-.065),.01)
    st=mat('supporto',(.02,.02,.022),.5,.8); box('st',7,.3,.12,st,(0,loc[1]-2.6,loc[2]-.32),.03)
def room():
    box('tavolo',40,14,.3,mat('tavolo',(.008,.008,.010),.3,0,.35,.15),(0,2,-.46),0)
    rnd=random.Random(4)
    # sala sfocata dietro: luci lontane, blu a sinistra e arancio a destra
    for i in range(90):
        x=rnd.uniform(-34,34); k=(x+34)/68; c=A if rnd.random()>k else B
        if rnd.random()<.10: c=(1,.03,.08)
        m=mat('l%d'%i,(0,0,0),1,emit=c,es=rnd.uniform(.8,3.2)); cyl('l',rnd.choice((.12,.2,.34,.5,.7)),.02,m,(x,rnd.uniform(24,40),rnd.uniform(-7,13)),12,0,rot=(math.pi/2,0,0))
if __name__=='__main__':
    t=time.time(); final=sys.argv[1]=='final'; img=sys.argv[2]
    s=reset(2400,1350,160 if final else 32,pct=100 if final else 40)
    controller(); laptop(img); room()
    area('A',A,900,(-11,3,5.5),(-3,0,0),3,5); area('B',B,850,(11,3,5.5),(3,0,0),3,5)
    area('top',W,420,(0,2.5,7.5),(0,-.5,0),9,1.2); area('bordo',(.6,.7,1),160,(0,9,7),(0,2,1),10,.4)
    cam((-2.6,-14.6,9.6),(-.05,3.15,1.75),36,4.0,(0,3.2,.9))
    render('booth.png' if final else 'booth_test.png'); print('T',time.time()-t)
