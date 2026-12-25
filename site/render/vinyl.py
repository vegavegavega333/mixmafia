from common import *
from mathutils import Matrix
import time
def build(w,h,samples,pct=100,portrait=False):
    s=reset(w,h,samples,pct=pct)
    # vinile: solchi veri come normali concentriche (bump) + riflesso anisotropo
    v=mat('vinile',(.006,.006,.007),.22,0,.6,.08)
    nt=v.node_tree; p=next(n for n in nt.nodes if n.type=='BSDF_PRINCIPLED')
    g=nt.nodes.new('ShaderNodeNewGeometry'); L=nt.nodes.new('ShaderNodeVectorMath'); L.operation='LENGTH'
    tc=nt.nodes.new('ShaderNodeTexCoord'); sep=nt.nodes.new('ShaderNodeSeparateXYZ'); comb=nt.nodes.new('ShaderNodeCombineXYZ')
    nt.links.new(tc.outputs['Object'],sep.inputs[0]); nt.links.new(sep.outputs[0],comb.inputs[0]); nt.links.new(sep.outputs[1],comb.inputs[1]); nt.links.new(comb.outputs[0],L.inputs[0])
    r=L.outputs['Value']
    def M(op,a,b=None,c=None):
        n=nt.nodes.new('ShaderNodeMath'); n.operation=op
        for i,x in enumerate((a,b,c)):
            if x is None: continue
            if isinstance(x,(int,float)): n.inputs[i].default_value=x
            else: nt.links.new(x,n.inputs[i])
        return n.outputs[0]
    fine=M('SINE',M('MULTIPLY',r,520.0))
    # "dinamica" del brano: larghezza dei solchi che cambia, come sui dischi veri
    ns=nt.nodes.new('ShaderNodeTexNoise'); ns.noise_dimensions='1D'; ns.inputs['Scale'].default_value=26; ns.inputs['Detail'].default_value=6; nt.links.new(r,ns.inputs['W'])
    loud=ns.outputs[0]
    hgt=M('ADD',M('MULTIPLY',fine,M('ADD',M('MULTIPLY',loud,.9),.15)),M('MULTIPLY',loud,1.4))
    bump=nt.nodes.new('ShaderNodeBump'); bump.inputs['Strength'].default_value=.5; bump.inputs['Distance'].default_value=.0022
    nt.links.new(hgt,bump.inputs['Height'])
    # niente solchi in bordo e uscita
    nt.links.new(bump.outputs[0],p.inputs['Normal'])
    nt.links.new(M('ADD',M('MULTIPLY',loud,.28),.12),p.inputs['Roughness'])
    prof=[(1.28,.02),(1.30,.028),(1.36,.03)]
    gaps=[1.75,2.22,2.61,3.02,3.44]
    prof+=[(1.46,.03)]
    for q in gaps: prof+=[(q-.018,.03),(q-.010,.024),(q+.010,.024),(q+.018,.03)]
    prof+=[(3.90,.03),(3.93,.034),(3.99,.034),(4.02,.026),(4.03,.0),(4.02,-.03),(0,-.03)]
    lathe('disco',prof,v,512)
    # etichetta nera opaca con filo in rilievo, foro largo da 45 giri
    lab=mat('etichetta',(.016,.016,.020),.62); lathe('lab',[(.80,.018),(.80,.034),(1.27,.034),(1.28,.02)],lab,256)
    ring=mat('filo',(.55,.56,.6),.25,1); 
    for rr in (1.19,.86): lathe('filo%s'%rr,[(rr,.034),(rr+.002,.0365),(rr+.008,.0365),(rr+.010,.034)],ring,256)
    # piatto sotto
    slip=mat('piatto',(.02,.02,.024),.5,1); lathe('piatto',[(.79,.018),(.79,-.02),(0,-.02)],slip,128)
    lathe('bordo piatto',[(3.6,-.05),(4.18,-.05),(4.24,-.09),(4.24,-.30),(4.18,-.34),(3.9,-.34)],mat('alu',(.32,.33,.36),.22,1),256)
    base=mat('base',(.010,.011,.014),.38,0,.2,.2); box('base',26,26,.4,base,(0,0,-.56),0)
    # l'asterisco del logo fa da adattatore 45 giri: metallo lucido
    chrome=mat('cromo',(.86,.87,.9),.07,1,0)
    a=asterisk('asterisco',chrome,.775,.775*28/112,.26,(0,0,.125),(0,0,math.radians(7)))
    # braccio
    arm=mat('braccio',(.45,.46,.5),.18,1)
    return s,a
def lights(k=1):
    area('A',A,950*k,(-8.5,2.5,2.6),(-.6,0,0),2.2,5.5)
    area('B',B,1050*k,(8.0,3.6,2.3),(.6,0,0),2.0,5.5)
    area('Aalto',A,130*k,(-3.4,5.5,4.8),(0,0,0),5,.5)
    area('Balto',B,150*k,(3.6,5.5,4.6),(0,0,0),5,.5)
    area('filo',W,34*k,(0,7,3.0),(0,0,0),4,.12)
def softbox(a,k=1,cam_y=-8.2,cam_z=7.0,cx=0):
    'pannelli che vede solo l asterisco: sul metallo compare lo stesso passaggio blu-viola-arancio del logo'
    c=bpy.data.collections.new('solo asterisco'); c.objects.link(a)
    cols=[A,(.10,.30,1),(.30,.20,1),(.62,.20,.75),(1,.22,.30),B]; pw=[3.6,3.6,4.2,3.6,3.2,3.4]
    H=5.0; y=.2+(H/cam_z)*(-cam_y); n=len(cols); span=2.5
    for i,co in enumerate(cols):
        x=cx+(-.5+(i+.5)/n)*span
        o=area('sb%d'%i,co,pw[i]*k,(x,y,H),(x*.35,0,.2),span/n*1.25,3.6); o.light_linking.receiver_collection=c
def solo_disco():
    'le due luci grandi non toccano il piano: lo sfondo resta nero e si fonde con la pagina'
    c=bpy.data.collections.new('senza base')
    for o in bpy.data.objects:
        if o.type in('MESH','CURVE') and o.name!='base': c.objects.link(o)
    for n in('A','B'): bpy.data.objects[n].light_linking.receiver_collection=c
HERO=dict(loc=(-.2,-8.2,7.0),target=(-1.95,.35,0),lens=46)
if __name__=='__main__':
    mode=sys.argv[1]; t=time.time()
    if mode=='test':
        s,a=build(1920,1080,40,50); lights(); softbox(a); solo_disco(); cam(HERO['loc'],HERO['target'],HERO['lens'],2.8,(0,-.3,.2)); render('vinyl_test.png')
    if mode=='test2':
        s,a=build(1000,1500,40,50); lights(); softbox(a); solo_disco(); cam((0,-7.2,7.6),(0,1.6,0),40,2.8,(0,-.3,.2)); render('vinyl_test2.png')
    if mode=='hero':
        s,a=build(2560,1440,110); lights(); softbox(a); solo_disco(); cam(HERO['loc'],HERO['target'],HERO['lens'],2.8,(0,-.3,.2)); render('hero.png')
    if mode=='herom':
        s,a=build(1170,1500,110); lights(); softbox(a,cam_y=-7.2,cam_z=7.6); solo_disco(); cam((0,-7.2,7.6),(0,1.35,0),38,2.8,(0,-.3,.2)); render('hero-m.png')
    if mode=='loop':
        # il marchio ha simmetria di 60 gradi: basta un sesto di giro per un ciclo senza stacchi
        s,a=build(2560,1440,64,75); lights(); softbox(a); solo_disco(); cam(HERO['loc'],HERO['target'],HERO['lens'],2.8,(0,-.3,.2))
        r=s.render; r.use_border=True; r.use_crop_to_border=True; r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=.555,.895,.18,.60
        i0,i1=int(sys.argv[2]),int(sys.argv[3]); os.makedirs(OUT+'/loop',exist_ok=True)
        for i in range(i0,i1):
            a.rotation_euler[2]=math.radians(7-60*i/72); render('loop/%03d.png'%i)
    if mode=='loopm':
        # lo stesso giro con l'inquadratura del telefono, ritagliato sull'etichetta (le percentuali stanno in .disc-spin.m di landing.css)
        s,a=build(1170,1500,64); lights(); softbox(a,cam_y=-7.2,cam_z=7.6); solo_disco(); cam((0,-7.2,7.6),(0,1.35,0),38,2.8,(0,-.3,.2))
        r=s.render; r.use_border=True; r.use_crop_to_border=True; r.border_min_x,r.border_max_x,r.border_min_y,r.border_max_y=.32,.68,.30,.50
        i0,i1=int(sys.argv[2]),int(sys.argv[3]); os.makedirs(OUT+'/loopm',exist_ok=True)
        for i in range(i0,i1):
            a.rotation_euler[2]=math.radians(7-60*i/72); render('loopm/%03d.png'%i)
    if mode=='sprite':
        # asterischi che ondeggiano nello spazio: mai di taglio, sempre riconoscibili. Un sesto di giro + un'oscillazione intera = ciclo perfetto
        os.makedirs(OUT+'/sp',exist_ok=True); n=72; passo=int(sys.argv[2]) if len(sys.argv)>2 else 1
        blu=(A,(.10,.22,1),(.34,.20,1),(.75,.16,.55),B); ros=((.6,.01,.05),(1,.03,.09),(1,.05,.11),(1,.03,.07),(.7,.01,.03))
        for nome,luci in (('logo',blu),('rosso',ros)):
            s=reset(224,224,96,transparent=True)
            chrome=mat('cromo',(.9,.9,.92),.24,1); a=asterisk('a',chrome,1,.25,.34)
            # parete di luce ad arco dietro la camera: il metallo riflette sempre uno dei due deck
            for k,co in enumerate(luci):
                g=math.radians((k-2)*36); area('l%d'%k,co,(330,230,300,230,360)[k],(9*math.sin(g),-9*math.cos(g),0),(0,0,0),5.4,22)
            area('alto',(1,.97,.95),60,(-1.5,-3,6),(0,0,0),3,1.2)
            cam((0,-4,0),(0,0,0),56); a.rotation_mode='QUATERNION'
            for i in range(0,n,passo):
                f=2*math.pi*i/n
                m=Matrix.Rotation(math.radians(36)*math.sin(f),4,'Z')@Matrix.Rotation(math.radians(90+24*math.cos(f)),4,'X')@Matrix.Rotation(-math.pi/3*i/n,4,'Z')
                a.rotation_quaternion=m.to_quaternion(); render('sp/%s%02d.png'%(nome,i))
    print('T',time.time()-t)
