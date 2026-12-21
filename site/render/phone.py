# Il telefono di chi balla, con la vera pagina delle richieste.
from common import *
import time, random
def rr(w,h,r,n=24):
    p=[]
    for cx,cy,a0 in((w/2-r,h/2-r,0),(-w/2+r,h/2-r,90),(-w/2+r,-h/2+r,180),(w/2-r,-h/2+r,270)):
        for i in range(n+1): a=math.radians(a0+90*i/n); p.append((cx+r*math.cos(a),cy+r*math.sin(a)))
    return p
def slab(name,w,h,r,d,m,bev,parent,z=0):
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='2D'; cu.fill_mode='BOTH'; P=rr(w,h,r); sp=cu.splines.new('POLY'); sp.points.add(len(P)-1)
    for i,(x,y) in enumerate(P): sp.points[i].co=(x,y,0,1)
    sp.use_cyclic_u=True; cu.extrude=d/2-bev; cu.bevel_depth=bev; cu.bevel_resolution=5; cu.offset=-bev
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); o.data.materials.append(m); o.parent=parent; o.location=(0,0,z); return o
if __name__=='__main__':
    t=time.time(); final=sys.argv[1]=='final'; s=reset(1700,1900,160 if final else 32,pct=100 if final else 40)
    root=bpy.data.objects.new('tel',None); bpy.context.collection.objects.link(root); root.rotation_euler=(math.radians(74),math.radians(-9),math.radians(-20))
    W_,H_=3.0,3.0*844/390; R_=.42
    slab('scocca',W_+.20,H_+.20,R_+.10,.30,mat('titanio',(.30,.31,.34),.24,1),.05,root)
    slab('vetro',W_+.11,H_+.11,R_+.055,.02,mat('vetro',(.002,.002,.003),.06,0,1,.02),.006,root,.15)
    P=rr(W_,H_,R_); me=bpy.data.meshes.new('s'); me.from_pydata([(x,y,.1615) for x,y in P],[],[tuple(range(len(P)))]); uv=me.uv_layers.new()
    for i,(x,y) in enumerate(P): uv.data[i].uv=(x/W_+.5,y/H_+.5)
    m=bpy.data.materials.new('schermo'); m.use_nodes=True; nt=m.node_tree; p=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED'); tx=nt.nodes.new('ShaderNodeTexImage'); tx.image=bpy.data.images.load(sys.argv[2]); tx.interpolation='Cubic'
    nt.links.new(tx.outputs[0],p.inputs['Emission Color']); p.inputs['Emission Strength'].default_value=1.5; p.inputs['Base Color'].default_value=(0,0,0,1); p.inputs['Roughness'].default_value=.2; p.inputs['Coat Weight'].default_value=.3
    obj('scr',me,m,parent=root)
    for y,l in((1.3,.5),(.62,.42),(.1,.42)): box('tasto',.04,l,.10,mat('tt',(.3,.31,.34),.25,1),(-W_/2-.115,y,0),.015,root)
    rnd=random.Random(11)
    for i in range(34):
        x=rnd.uniform(-11,11); c=A if rnd.random()>(x+11)/22 else B
        if rnd.random()<.12: c=(1,.03,.08)
        cyl('l',rnd.choice((.1,.16,.28,.42)),.02,mat('l%d'%i,(0,0,0),1,emit=c,es=rnd.uniform(.25,1.0)),(x,rnd.uniform(14,24),rnd.uniform(-9,9)),14,0,rot=(math.pi/2,0,0))
    area('A',A,700,(-5.5,-.5,1.5),(0,0,0),1.2,5); area('B',B,700,(5.5,.6,1.0),(0,0,0),1.2,5); area('c',W,60,(0,-3,6),(0,0,0),4,.5)
    cam((0,-13.5,.6),(0,0,.02),62,2.0,(0,-.2,0)); render('phone.png' if final else 'phone_test.png'); print('T',time.time()-t)
