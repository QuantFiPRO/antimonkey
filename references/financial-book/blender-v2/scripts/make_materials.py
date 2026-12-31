"""Original deterministic V2 PBR: layered walnut grain, milled leather, fine paper.
Small runtime images, rather than V1's large mostly uniform maps. No reference pixels.
"""
from pathlib import Path
import numpy as np
from PIL import Image, ImageFilter
ROOT=Path(__file__).resolve().parents[1]/'textures'; ROOT.mkdir(parents=True,exist_ok=True)
rng=np.random.default_rng(73022)
def noise(n,scale):
 a=rng.normal(0,1,(scale,scale)); a=(a-a.min())/(a.max()-a.min())
 return np.asarray(Image.fromarray(np.uint8(a*255)).resize((n,n),Image.Resampling.BICUBIC),float)/255-.5
def save(name,a,size=None):
 im=Image.fromarray(np.uint8(np.clip(a,0,255)))
 if size: im=im.resize((size,size),Image.Resampling.LANCZOS)
 if name.endswith('.jpg'): im.save(ROOT/name,quality=95,subsampling=0)
 else: im.save(ROOT/name,optimize=True)
def normal(h,strength):
 dy,dx=np.gradient(h); n=np.stack([-dx*strength,-dy*strength,np.ones_like(dx)],-1); n/=np.linalg.norm(n,axis=-1,keepdims=True)
 return (n*.5+.5)*255
n=1024;y,x=np.mgrid[0:n,0:n].astype(float)/n
warp=y+.016*np.sin(x*9.1)+.008*np.sin(x*23.6+y*9)+noise(n,9)*.014
grain=np.sin(warp*490+x*11)+.5*np.sin(warp*1150)+.21*np.sin(warp*2370)
broad=noise(n,12)*.08+noise(n,64)*.018
pores=np.power(np.maximum(0,np.sin(warp*1800+x*3.1)),12)
tone=.48+grain*.085+broad-pores*.03
save('desk-walnut.jpg',np.stack([tone*37+2,tone*20+1,tone*11+1],-1))
save('desk-normal.png',normal(grain*.028+pores*.018,4),256)
save('desk-orm.png',np.stack([np.full((n,n),255),175+grain*14+broad*60,np.zeros((n,n))],-1),256)
n=512;y,x=np.mgrid[0:n,0:n].astype(float)/n
# Grain is irregular, not evenly spaced noise. Low-frequency press variation and
# restrained highlight roughness make this new premium leather, not old damage.
cells=noise(n,126); pores=noise(n,244); press=noise(n,8); mottling=noise(n,25)
leather=17+cells*5+press*2.6+mottling*2
save('leather-charcoal.jpg',np.stack([leather*.94,leather*.94,leather*.92],-1))
save('leather-normal.png',normal(cells*.064+pores*.026,3.7),256)
save('leather-orm.png',np.stack([np.full((n,n),255),185+cells*17+press*15,np.zeros((n,n))],-1),256)
n=256;f=rng.normal(0,1,(n,n));fibres=noise(n,92)
save('paper-ivory.jpg',np.stack([237+f*.55+fibres*1.4,229+f*.6+fibres*1.5,212+f*.7+fibres*2],-1))
save('paper-normal.png',normal(f*.002+fibres*.006,1.5))
print('V2 original PBR textures generated:',ROOT)
