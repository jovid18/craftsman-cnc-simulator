import numpy as np, math
def flat(prims,step=.006):
    P=[]
    for t in prims:
        if t[0]=='L': P.append(t[1]); 
        elif t[0]=='E':
            c,p1,p2,a,b,d=t[1:7]; u=(p1[0]-c[0],p1[1]-c[1]); v=(p2[0]-c[0],p2[1]-c[1])
            if u[0]*v[1]-u[1]*v[0]<0: v=(-v[0],-v[1])
            f=lambda q:math.atan2(((q[0]-c[0])*v[0]+(q[1]-c[1])*v[1])/(v[0]**2+v[1]**2),((q[0]-c[0])*u[0]+(q[1]-c[1])*u[1])/(u[0]**2+u[1]**2))
            a0,a1=f(a),f(b)
            if d>0:
                while a1<=a0+1e-9: a1+=2*math.pi
            else:
                while a1>=a0-1e-9: a1-=2*math.pi
            n=max(2,int(abs(a1-a0)/step/2)); P.append(a)
            for k in range(1,n):
                w=a0+(a1-a0)*k/n; P.append([c[0]+math.cos(w)*u[0]+math.sin(w)*v[0],c[1]+math.cos(w)*u[1]+math.sin(w)*v[1]])
        else:
            c,a,b,d=t[1],t[2],t[3],t[4]
            r=(math.hypot(a[0]-c[0],a[1]-c[1])+math.hypot(b[0]-c[0],b[1]-c[1]))/2
            a0=math.atan2(a[1]-c[1],a[0]-c[0]); a1=math.atan2(b[1]-c[1],b[0]-c[0])
            if d>0:
                while a1<=a0+1e-9: a1+=2*math.pi
            else:
                while a1>=a0-1e-9: a1-=2*math.pi
            n=max(2,int(abs(a1-a0)/step/2))
            P.append(a)
            for k in range(1,n): P.append([c[0]+r*math.cos(a0+(a1-a0)*k/n),c[1]+r*math.sin(a0+(a1-a0)*k/n)])
    return np.array(P,float)
def area(P): x,y=P[:,0],P[:,1]; return abs(np.dot(x,np.roll(y,-1))-np.dot(y,np.roll(x,-1)))/2
def inside(P,Q):
    a=P;b=np.roll(P,-1,0); r=np.zeros(len(Q),bool)
    for i in range(0,len(Q),4000):
        q=Q[i:i+4000]; x=q[:,0][:,None];y=q[:,1][:,None]
        c=((a[:,1]>y)!=(b[:,1]>y)); dy=np.where(b[:,1]==a[:,1],1e-12,b[:,1]-a[:,1])
        r[i:i+4000]=((c&(x<(b[:,0]-a[:,0])*(y-a[:,1])/dy+a[:,0])).sum(1)%2)==1
    return r
def dist(P,Q):
    a=P;b=np.roll(P,-1,0);d=b-a;l=(d**2).sum(1)+1e-18; out=np.full(len(Q),1e9)
    for i in range(0,len(Q),2000):
        q=Q[i:i+2000]; v=q[:,None]-a; t=np.clip((v*d).sum(2)/l,0,1); w=v-t[...,None]*d; out[i:i+2000]=np.sqrt((w**2).sum(2).min(1))
    return out
class Model:
    def __init__(s,prj):
        s.stock=prj['stock']; o=prj['outer']; s.od=o['depth']; s.c=[]
        for pr in [o['prims']]+list(o.get('extra') or []): s.c.append((0,flat(pr)))
        for q in prj.get('pockets') or []: s.c.append((q['depth'],flat(q['prims'])))
        s.c=[(d,P,area(P)) for d,P in s.c if len(P)>2]; s.c.sort(key=lambda t:-t[2])
        s.holes=prj.get('holes') or []
    def depth(s,Q):
        z=np.full(len(Q),float(s.od))
        for d,P,_ in s.c: z[inside(P,Q)]=d
        return z
    def bdist(s,Q): return np.min([dist(P,Q) for _,P,_ in s.c],0)
    def samples(s,off):
        o=[]
        for _,P,_ in s.c:
            a=P;b=np.roll(P,-1,0);d=b-a;L=np.hypot(d[:,0],d[:,1]);cum=np.concatenate([[0],np.cumsum(L)]);n=int(cum[-1]/.25)+1
            u=(np.arange(n)+.5)*cum[-1]/n;k=np.clip(np.searchsorted(cum,u,'right')-1,0,len(P)-1);t=(u-cum[k])/np.maximum(L[k],1e-12)
            p=a[k]+d[k]*t[:,None];nn=np.stack([-d[k][:,1],d[k][:,0]],1)/np.maximum(L[k],1e-12)[:,None]
            o+= [p+nn*off,p-nn*off]
        return np.concatenate(o)
def compare(T,R,tol=.03):
    """T,R prj dicts. -> list of difference strings (empty = correct), area"""
    out=[]
    for k in 'wht':
        if abs(T['stock'][k]-R['stock'][k])>.001: out.append(f"stock.{k} {T['stock'][k]}->{R['stock'][k]}")
    a,b=Model(T),Model(R)
    if abs(a.od-b.od)>.001: out.append(f'outer depth {a.od}->{b.od}')
    pd=lambda m:sorted(q[0] for q in m.c if q[0])
    if pd(a)!=pd(b): out.append(f'pocket depths {pd(a)}->{pd(b)}')
    h1=sorted((q['x'],q['y'],q['d']) for q in a.holes);h2=sorted((q['x'],q['y'],q['d']) for q in b.holes)
    if len(h1)!=len(h2) or any(max(abs(u-v) for u,v in zip(p,q))>tol for p,q in zip(h1,h2)): out.append(f'holes {h1}->{h2}')
    W,H=T['stock']['w'],T['stock']['h']
    g=.1;xs=np.arange(g/2,W,g);ys=np.arange(g/2,H,g);X,Y=np.meshgrid(xs,ys);G=np.stack([X.ravel(),Y.ravel()],1)
    # geometry only: normalise depth to class (0 / outer / pocket)
    cl=lambda m,Q:np.where(m.depth(Q)==0,0,1)
    ga=coarse(a,G,len(ys),len(xs),g);gb=coarse(b,G,len(ys),len(xs),g)
    D=ga!=gb;ar=D.sum()*g*g
    off=tol+.01;bad=[]
    for m in (a,b):
        q=m.samples(off);ok=(q[:,0]>.05)&(q[:,1]>.05)&(q[:,0]<W-.05)&(q[:,1]<H-.05);q=q[ok]
        q=q[m.bdist(q)>=tol+.004]
        if len(q): 
            z=cl(a,q)!=cl(b,q); bad.append(q[z])
    bad=np.concatenate(bad) if bad else np.zeros((0,2))
    if len(bad)>1:
        lo,hi=bad.min(0),bad.max(0); c=np.median(bad,0); near=bad[np.argmin(((bad-c)**2).sum(1))]
        out.append(f'contour off >{tol} at {len(bad)} pts box ({lo[0]:.1f},{lo[1]:.1f})-({hi[0]:.1f},{hi[1]:.1f}) maxdev {maxdev(a,b):.2f} area {ar:.2f}mm2')
    return out,ar
def maxdev(a,b):
    r=0
    for m,n in((a,b),(b,a)):
        q=m.samples(0); W,H=m.stock['w'],m.stock['h'];q=q[(q[:,0]>.05)&(q[:,1]>.05)&(q[:,0]<W-.05)&(q[:,1]<H-.05)]
        r=max(r,float(n.bdist(q).max()))
    return r
def coarse(m,G,ny,nx,g):
    # scanline raster, class map
    z=np.ones((ny,nx),int)
    ys=np.arange(ny)*g+g/2;xs=np.arange(nx)*g+g/2
    for d,P,_ in m.c:
        a=P;b=np.roll(P,-1,0)
        for j,y in enumerate(ys):
            c=(a[:,1]>y)!=(b[:,1]>y)
            if not c.any(): continue
            x=np.sort((b[c,0]-a[c,0])*(y-a[c,1])/(b[c,1]-a[c,1])+a[c,0])
            k=np.searchsorted(x,xs)%2==1; z[j,k]=0 if d==0 else 1
    return z
