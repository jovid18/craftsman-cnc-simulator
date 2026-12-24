import math
def prim(segs,start_axis):
    """segments with corner marks -> list of primitives (kind,x,z,r) end points, corners expanded"""
    V=[];
    for s in segs:V.append(dict(t=s['t'],x=float(s['x']),z=float(s['z']),r=float(s.get('r') or 0),ct=s.get('ct') or '',cv=float(s.get('cv') or 0)))
    P=[(0.0,0.0)] if start_axis else [(V[0]['x']-1,V[0]['z'])]
    out=[]
    pts=[P[0]]+[(v['x'],v['z']) for v in V]
    def u(a,b):
        d=((b[0]-a[0])/2,b[1]-a[1]);l=math.hypot(*d);return (d[0]/l,d[1]/l) if l>1e-9 else (0,0)
    for i,v in enumerate(V):
        p=(v['x'],v['z']);prev=pts[i];nxt=pts[i+2] if i+2<len(pts) else (p[0]+20,p[1])
        if v['ct'] and v['cv']:
            a=u(p,prev);b=u(p,nxt);c=v['cv']
            if v['ct']=='R':
                dot=max(-1,min(1,a[0]*b[0]+a[1]*b[1]));th=math.acos(dot);c=c/math.tan(th/2) if 1e-3<th<math.pi-1e-3 else 0
            q=(p[0]+2*a[0]*c,p[1]+a[1]*c);w=(p[0]+2*b[0]*c,p[1]+b[1]*c)
            out.append((v['t'],q[0],q[1],v['r']));out.append(('R' if v['ct']=='R' else 'G01',w[0],w[1],v['cv'] if v['ct']=='R' else 0))
        else:out.append((v['t'],p[0],p[1],v['r']))
    # drop zero moves, merge collinear lines
    r=[];cur=pts[0]
    for k,x,z,R in out:
        if abs(x-cur[0])<.02 and abs(z-cur[1])<.02:continue
        if r and k=='G01' and r[-1][0]=='G01':
            pp=(r[-2][1],r[-2][2]) if len(r)>1 else pts[0];a=u(pp,cur);b=u(cur,(x,z))
            if abs(a[0]*b[1]-a[1]*b[0])<.004 and a[0]*b[0]+a[1]*b[1]>0:r[-1]=(k,x,z,0);cur=(x,z);continue
        r.append((k,x,z,R));cur=(x,z)
    return r
def show(P):return ' '.join(f"{k[-1] if k!='R' else 'r'}({x:g},{z:g}{',R%g'%R if R else ''})" for k,x,z,R in [(a,round(b,2),round(c,2),d) for a,b,c,d in P])
def diff(t,p,tol=.0111):
    """list of differences between truth t and reading p"""
    o=[]
    for k in('partL','chuckL'):
        if abs(float(t['s'][k])-float(p['s'][k]))>tol:o.append(f"{k}: expected {t['s'][k]} read {p['s'][k]}")
    for op in('op1','op2'):
        a,b=prim(t[op]['segs'],op=='op2' or True),prim(p[op]['segs'],True)
        if len(a)!=len(b) or any(x[0]!=y[0] or max(abs(x[i]-y[i]) for i in(1,2,3))>tol for x,y in zip(a,b)):
            i=next((i for i,(x,y) in enumerate(zip(a,b)) if x[0]!=y[0] or max(abs(x[j]-y[j]) for j in(1,2,3))>tol),min(len(a),len(b)))
            o.append(f"{op} outline from #{i}: expected {show(a[i:i+4])} | read {show(b[i:i+4])}")
        g=lambda q,ks:sorted([tuple(round(float(x[k]),2) for k in ks) for x in (q[op].get('grooves' if ks[0]=='zl' else 'threads') or [])])
        for ks in(('zl','w','d'),('m','p','zs','ze')):
            u,v=g(t,ks),g(p,ks)
            if len(u)!=len(v) or any(max(abs(i-j) for i,j in zip(x,y))>tol for x,y in zip(u,v)):o.append(f"{op} {'groove' if ks[0]=='zl' else 'thread'} {ks}: expected {u} read {v}")
    return o
