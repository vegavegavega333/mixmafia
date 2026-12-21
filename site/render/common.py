# Base comune dei render MixMafia: luce blu (deck A) da sinistra, luce arancio (deck B) da destra. Dove si incontrano nasce il viola del logo.
import bpy, math, sys, os
from mathutils import Vector
A=(0.05,0.36,1.0); B=(1.0,0.19,0.045); W=(1,.96,.92)
OUT=os.environ.get('OUT',os.path.abspath('out'))
def reset(w,h,samples=96,transparent=False,pct=100):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    s=bpy.context.scene; s.render.engine='CYCLES'; c=s.cycles
    c.device='CPU'; c.samples=samples; c.use_adaptive_sampling=True; c.adaptive_threshold=.02
    c.use_denoising=True; c.denoiser='OPENIMAGEDENOISE'; c.max_bounces=8; c.glossy_bounces=5; c.transmission_bounces=8; c.caustics_reflective=False; c.caustics_refractive=False
    c.sample_clamp_indirect=4
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.resolution_percentage=pct
    s.render.film_transparent=transparent; s.view_settings.view_transform='AgX'; s.view_settings.look='AgX - Medium High Contrast'
    s.render.use_persistent_data=True
    wd=bpy.data.worlds.new('w'); s.world=wd; wd.use_nodes=True
    bg=[n for n in wd.node_tree.nodes if n.type=='BACKGROUND']
    bg=bg[0] if bg else wd.node_tree.nodes.new('ShaderNodeBackground'); bg.inputs[0].default_value=(.004,.005,.008,1); bg.inputs[1].default_value=1
    return s
def mat(name,col=(.02,.02,.02),rough=.4,metal=0,coat=0,coat_r=.05,trans=0,ior=1.45,emit=None,es=0,aniso=0):
    m=bpy.data.materials.new(name); m.use_nodes=True; p=next(n for n in m.node_tree.nodes if n.type=='BSDF_PRINCIPLED')
    I=p.inputs; I['Base Color'].default_value=(*col,1); I['Roughness'].default_value=rough; I['Metallic'].default_value=metal
    I['Coat Weight'].default_value=coat; I['Coat Roughness'].default_value=coat_r; I['Transmission Weight'].default_value=trans; I['IOR'].default_value=ior
    I['Anisotropic'].default_value=aniso
    if emit: I['Emission Color'].default_value=(*emit,1); I['Emission Strength'].default_value=es
    return m
def obj(name,mesh,m=None,loc=(0,0,0),rot=(0,0,0),parent=None):
    o=bpy.data.objects.new(name,mesh); bpy.context.collection.objects.link(o); o.location=loc; o.rotation_euler=rot
    if m: o.data.materials.append(m)
    if parent: o.parent=parent
    return o
def area(name,col,power,loc,target,sx,sy=None,spread=180):
    l=bpy.data.lights.new(name,'AREA'); l.energy=power; l.color=col; l.shape='RECTANGLE'; l.size=sx; l.size_y=sy or sx; l.spread=math.radians(spread)
    o=bpy.data.objects.new(name,l); bpy.context.collection.objects.link(o); o.location=loc
    o.rotation_euler=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y').to_euler(); return o
def cam(loc,target,lens=50,fstop=None,focus=None,shift=(0,0),roll=0):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.shift_x,c.shift_y=shift; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); o.location=loc
    q=(Vector(target)-Vector(loc)).to_track_quat('-Z','Y'); o.rotation_euler=q.to_euler()
    if roll: o.rotation_euler.rotate_axis('Z',roll)
    if fstop: c.dof.use_dof=True; c.dof.aperture_fstop=fstop; c.dof.focus_distance=(Vector(focus or target)-Vector(loc)).length
    bpy.context.scene.camera=o; return o
def bevel(o,w,seg=4):
    b=o.modifiers.new('b','BEVEL'); b.width=w; b.segments=seg; b.limit_method='ANGLE'; b.harden_normals=False; smooth(o); return o
def smooth(o):
    for p in o.data.polygons: p.use_smooth=True
def box(name,sx,sy,sz,m,loc=(0,0,0),r=.02,parent=None,rot=(0,0,0)):
    import bmesh
    me=bpy.data.meshes.new(name); bm=bmesh.new(); bmesh.ops.create_cube(bm,size=1); bmesh.ops.scale(bm,vec=(sx,sy,sz),verts=bm.verts); bm.to_mesh(me); bm.free()
    o=obj(name,me,m,loc,rot,parent)
    if r: bevel(o,r)
    return o
def cyl(name,rad,h,m,loc=(0,0,0),seg=96,r=.01,parent=None,rad2=None,rot=(0,0,0)):
    import bmesh
    me=bpy.data.meshes.new(name); bm=bmesh.new(); bmesh.ops.create_cone(bm,cap_ends=True,segments=seg,radius1=rad,radius2=rad if rad2 is None else rad2,depth=h); bm.to_mesh(me); bm.free()
    o=obj(name,me,m,loc,rot,parent)
    if r: bevel(o,r)
    else: smooth(o)
    return o
def lathe(name,profile,m,seg=256,loc=(0,0,0),parent=None):
    vs=[];fs=[];n=len(profile)
    for i in range(seg):
        a=2*math.pi*i/seg
        for r,z in profile: vs.append((r*math.cos(a),r*math.sin(a),z))
    for i in range(seg):
        j=(i+1)%seg
        for k in range(n-1): fs.append((i*n+k,j*n+k,j*n+k+1,i*n+k+1))
    me=bpy.data.meshes.new(name); me.from_pydata(vs,[],fs); me.update(); o=obj(name,me,m,loc,(0,0,0),parent); smooth(o); return o
def asterisk(name,m,R=1.0,w=.30,depth=.22,loc=(0,0,0),rot=(0,0,0),parent=None,bev=None):
    """Asterisco del logo: tre barre a punte tonde. Proporzioni del marchio: lunghezza 84, spessore 28 (R = 42+14)."""
    import bmesh
    # unione 2D esatta: contorno delle tre capsule, campionato come curva polare a tratti
    import numpy as np
    hw=w; L=R-hw; pts=[]
    N=1440
    def inside(x,y):
        ok=False
        for k in range(3):
            a=math.pi/2+k*math.pi/3; dx,dy=math.cos(a),math.sin(a); t=max(-L,min(L,x*dx+y*dy)); 
            if (x-t*dx)**2+(y-t*dy)**2<=hw*hw: return True
        return ok
    for i in range(N):
        a=2*math.pi*i/N; lo,hi=0,R*1.01
        for _ in range(26):
            mid=(lo+hi)/2
            if inside(mid*math.cos(a),mid*math.sin(a)): lo=mid
            else: hi=mid
        pts.append((lo*math.cos(a),lo*math.sin(a)))
    # ricampiona a passo costante per uno smusso pulito
    P=np.array(pts+[pts[0]]); d=np.r_[0,np.cumsum(np.hypot(*np.diff(P,axis=0).T))]; M=420; s=np.linspace(0,d[-1],M,endpoint=False)
    X=np.interp(s,d,P[:,0]); Y=np.interp(s,d,P[:,1])
    cu=bpy.data.curves.new(name,'CURVE'); cu.dimensions='2D'; cu.fill_mode='BOTH'; sp=cu.splines.new('POLY'); sp.points.add(M-1)
    for i in range(M): sp.points[i].co=(X[i],Y[i],0,1)
    sp.use_cyclic_u=True; b=bev if bev is not None else depth*.42
    cu.extrude=depth/2-b; cu.bevel_depth=b; cu.bevel_resolution=8; cu.offset=-b
    o=bpy.data.objects.new(name,cu); bpy.context.collection.objects.link(o); o.data.materials.append(m); o.location=loc; o.rotation_euler=rot
    for sp in cu.splines: sp.use_smooth=True
    if parent:o.parent=parent
    return o
def render(name,fmt='PNG'):
    s=bpy.context.scene; s.render.image_settings.file_format=fmt
    s.render.image_settings.color_mode='RGBA' if s.render.film_transparent else 'RGB'
    s.render.filepath=os.path.join(OUT,name); bpy.ops.render.render(write_still=True)
