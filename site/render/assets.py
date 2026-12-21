# Dai render alle immagini del sito e dell'app. OUT = cartella dei render, SHOT = schermata dell'app a 2x con la libreria aperta.
from PIL import Image
import os
R=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'); O=os.environ.get('OUT','out').rstrip('/')+'/'; D=R+'/site/public/img/'; os.makedirs(D,exist_ok=True)
def src(n):
    f=O+n+'.png'
    if os.path.exists(f): return Image.open(f).convert('RGB')
    t={'hero-m':'vinyl_test2','waves':'waves_test','booth':'booth_test','phone':'phone_test'}[n]; print('bozza',n); return Image.open(O+t+'.png').convert('RGB')
def put(im,name,w,q=80):
    im.resize((w,round(im.height*w/im.width)),Image.LANCZOS).save(D+name+'.webp',quality=q,method=6); print(name,os.path.getsize(D+name+'.webp')//1024,'KB')
h=src('hero'); put(h,'vinile-2560',2560,78); put(h,'vinile-1600',1600,80); put(src('hero-m'),'vinile-telefono',1170,78)
w=src('waves'); [put(w,f'onde-{x}',x,80) for x in (1000,1600,2400)]
b=src('booth'); [put(b,f'console-{x}',x,80) for x in (1000,1600,2400)]
put(src('phone'),'telefono',1400,82)
h.crop((320,60,2560,1236)).resize((1200,630),Image.LANCZOS).save(D+'anteprima.jpg',quality=86)
v=h.crop((560,60,2360,1073)); v.resize((600,338),Image.LANCZOS).save(R+'/app/src/look/vinile.webp',quality=78)
l=Image.open(os.environ.get('SHOT','app-lib-2x.png')).convert('RGB'); print(l.size); put(l.crop((536,716,2136,1492)),'libreria',1600,84)
if os.path.exists(O+'sp/rosso71.png'):
    for n,o in(('logo','asterischi'),('rosso','asterischi-rossi')):
        s=Image.new('RGBA',(72*160,160))
        for i in range(72): s.paste(Image.open(O+f'sp/{n}{i:02d}.png').resize((160,160),Image.LANCZOS),(i*160,0))
        s.save(D+o+'.webp',quality=72,method=6); print(o,os.path.getsize(D+o+'.webp')//1024)
