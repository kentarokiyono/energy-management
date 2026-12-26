"use strict";
/* ============ Port Augusta の橋の下の海峡 (Spencer Gulf の奥) ============
 岸の線は実データ (js/data/gulf.js)。町の道と同じく、橋の上の node の位置・向きに合わせて回して置く。
 地面: 岸の 12 m 手前から下り、水面 (路面の 3.2 m 下) より深くする。道のすぐ脇は、橋の区間 (OsmRoute.waterAt) と前後の盛土のまま。見た目だけ */
const Gulf={
 K0:2717.9, K1:2719.4, DEPTH:3.2, fr:null,
 on(km){ return !!this.fr&&km>=this.K0&&km<=this.K1; },
 /* 区画を作る前に呼ぶ: 道が作り直されたら位置を合わせ直す */
 begin(view,kmA,kmB){
  if(this.fr&&this.fr.road!==view.road) this.fr=null; if(this.fr||P.mode!=="race"||P.event||typeof GULF==="undefined"||kmB<this.K0||kmA>this.K1||!Route.real(clamp((kmA+kmB)/2,this.K0,this.K1))) return;
  const D=TOWN_STREETS.find(t=>t.name==="Port Augusta"), end=view.road.builtS-1; let nd=null, best=1e9;
  for(const q of D.node){ const d=Math.abs(q[0]-2718.65); if(d>=best||q[0]<this.K0||q[0]>this.K1||!Route.real(q[0])) continue; const s=view.sOfKm(q[0]); if(s>12&&s<end-12){ best=d; nd=q; } } if(!nd) return;
  const s=view.sOfKm(nd[0]), p=view.roadPoint(s), a=view.roadPoint(s-10), b=view.roadPoint(s+10), h=Math.atan2(b.x-a.x,-(b.z-a.z))-nd[3];
  this.fr={road:view.road,x:p.x,z:p.z,y:p.y-(p.bh||0),e:nd[1],n:nd[2],c:Math.cos(h),s:Math.sin(h)};
  if(!this.box){ const r=GULF.ring[0], X=r.filter((_,i)=>!(i&1)), Y=r.filter((_,i)=>i&1); this.box=[Math.min(...X),Math.max(...X),Math.min(...Y),Math.max(...Y)]; } },
 xz(e,n){ const f=this.fr, x=e-f.e, y=n-f.n; return [f.x+x*f.c+y*f.s,f.z-(y*f.c-x*f.s)]; },
 /* 岸からの距離 m (水の側が正)。岸から遠い陸は -99 */
 sd(X,Z){
  const f=this.fr, a=X-f.x, b=f.z-Z, e=f.e+a*f.c-b*f.s, n=f.n+a*f.s+b*f.c, B=this.box; if(e<B[0]-20||e>B[1]+20||n<B[2]-20||n>B[3]+20) return -99;
  let m=1e9, ins=false; for(const r of GULF.ring) for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){ const x0=r[j], y0=r[j+1], dx=r[i]-x0, dy=r[i+1]-y0, t=clamp(((e-x0)*dx+(n-y0)*dy)/(dx*dx+dy*dy||1),0,1), d=(x0+dx*t-e)**2+(y0+dy*t-n)**2; if(d<m) m=d;
   if((y0>n)!==(r[i+1]>n)&&e<x0+(n-y0)/dy*dx) ins=!ins; }
  return ins?Math.sqrt(m):-Math.sqrt(m); },
 /* 地面の高さ (路面の高さ 0 に対して)。水から離れた陸は null。side: 道の端からの距離、land: 道の脇の高さ */
 y(X,Z,side,land){ const t=this.sd(X,Z); if(t<=-12) return null; const D=this.DEPTH, v=t<0?-.18-(D-.18)*(1+t/12):-D-2.4*Math.min(1,t/14), k=clamp((side-3)/14,0,1); return land+(v-land)*k*k*(3-2*k); },
 /* 物を置かない所か (水の中と岸の斜面) */
 wet(X,Z){ return this.sd(X,Z)>-7; },
 /* 岸の砂と泥の色 */
 tint(a,X,Z){ const t=this.sd(X,Z), k=clamp((t+16)/12,0,1)*.85; if(k<=0) return a; const c=this._c||(this._c=new THREE.Color(0xa99a7e).convertSRGBToLinear()); a.c.lerp(c,k); a.veg[3]*=1-k; return a; },
 place(ctx){
  const {kmA,kmB}=ctx; if(!this.on((kmA+kmB)/2)||this.fr.road!==ctx.view.road) return; const V=GULF.v, T=GULF.t, id=new Map(), p=[], idx=[], y=this.fr.y-this.DEPTH;
  const vid=i=>{ if(!id.has(i)){ const [x,z]=this.xz(V[i*3],V[i*3+1]); id.set(i,p.length/3); p.push(x,y,z); } return id.get(i); };
  for(let t=0;t<T.length;t+=3){ const k=(V[T[t]*3+2]+V[T[t+1]*3+2]+V[T[t+2]*3+2])/3; if(k>=kmA&&k<kmB) idx.push(vid(T[t]),vid(T[t+1]),vid(T[t+2])); }
  if(!idx.length) return; Scenery.upWind(p,idx); const g=new THREE.BufferGeometry(), N=new Float32Array(p.length); for(let i=1;i<N.length;i+=3) N[i]=1;
  g.setAttribute("position",new THREE.Float32BufferAttribute(p,3)); g.setAttribute("normal",new THREE.BufferAttribute(N,3)); g.setIndex(idx);
  const m=new THREE.Mesh(g,this._m||(this._m=Town.waterMat(true))); m.material.userData.org.value.set(this.fr.x,this.fr.z); m.matrixAutoUpdate=false; m.name="gulfWater"; ctx.grp.add(m); }
};
