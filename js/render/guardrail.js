"use strict";
/* ============ ガードレール (W 形の鋼板) ============
 橋・川の両側に、道の曲がりに沿って立てる。脇道の口・給油所や休憩所の入口・ほかの道の上では切り、切れ目の端は道から離れる向きへ逃がして止める */
const Guardrail={
 /* (x, z) がほかの道 (脇道と、その隅の広がり) に掛かるか。pad: 余裕 m */
 onBranch(view,x,z,pad){ for(const b of view.branches||[]){ if(Math.abs(x-b.cx)>b.R+b.half+20||Math.abs(z-b.cz)>b.R+b.half+20) continue; const P=b.pts, r=(b.half+pad)**2;
   for(let i=0;i+1<P.length;i++){ const a=P[i], c=P[i+1], ex=c.x-a.x, ez=c.z-a.z, t=clamp(((x-a.x)*ex+(z-a.z)*ez)/(ex*ex+ez*ez||1),0,1); if((a.x+ex*t-x)**2+(a.z+ez*t-z)**2<r) return true; }
   for(const f of b.fillets||[]){ const Q=[f.C,...f.curve]; let inn=false; for(let i=0,j=Q.length-1;i<Q.length;j=i++){ const A=Q[i], B=Q[j]; if((A[1]>z)!==(B[1]>z)&&x<(B[0]-A[0])*(z-A[1])/(B[1]-A[1])+A[0]) inn=!inn;
      const ex=B[0]-A[0], ez=B[1]-A[1], t=clamp(((x-A[0])*ex+(z-A[1])*ez)/(ex*ex+ez*ez||1),0,1); if((A[0]+ex*t-x)**2+(A[1]+ez*t-z)**2<pad*pad) return true; } if(inn) return true; } }
  return false; },
 /* 道沿いの位置 s・側 sd の、道の中央から off m の所に置けるか */
 free(view,s,off,sd,lots){ const q=view.roadPoint(s), x=q.x+Math.cos(q.h)*off, z=q.z+Math.sin(q.h)*off; if(Scenery.mouthAt(view,s,sd)||this.onBranch(view,x,z,.7)) return false;
  if(Scenery.inStation(lots.st,x,z,3)) return false; for(const c of lots.open) if((!c.sd||c.sd===sd)&&Math.abs(s-c.s)<c.w) return false; return !Scenery.mainHit(view,x,z,.25); },
 /* 入口を空けておく所: 給油所・休憩所 (右側)・CS の敷地 */
 lots(view,s0){ const o=[]; for(const lm of LANDMARKS){ if(lm.t!=="camp"&&lm.t!=="river"&&lm.t!=="bridge") continue; const s=view.sOfKm(lm.km); if(Math.abs(s-s0)>140) continue; if(lm.t==="camp") o.push({s,sd:1,w:38}); else if(s<s0-.5) o.push({s,sd:0,w:25}); }   // 手前の橋のガードレールがある所には重ねない
  if(typeof RP_CS!=="undefined") for(const c of RP_CS){ const s=view.sOfKm(c.km); if(Math.abs(s-s0)<200) for(const sd of [-1,1]) o.push({s,sd,w:60}); } return {st:Scenery.stationLots(view,s0-60,s0+60,60),open:o}; },
 /* W 形の断面を 1 m 伸ばした型。+x が車道側 */
 beam(){ if(TPL.wbeam) return TPL.wbeam; const S=[[-.156,.006],[-.128,.072],[-.084,.083],[-.034,.014],[.034,.014],[.084,.083],[.128,.072],[.156,.006]], p=[], n=[], uv=[];
  for(const f of [1,-1]) for(let i=0;i+1<S.length;i++){ const [y0,x0]=S[i], [y1,x1]=S[i+1], dx=x1-x0, dy=y1-y0, l=Math.hypot(dx,dy), nx=dy/l*f, ny=-dx/l*f, o=f>0?0:-.004, q=[[x0+o,y0,-.5],[x1+o,y1,-.5],[x1+o,y1,.5],[x0+o,y0,.5]], T=f>0?[0,2,1,0,3,2]:[0,1,2,0,2,3];
   for(const k of T){ p.push(...q[k]); n.push(nx,ny,0); uv.push(q[k][2],q[k][1]); } }
  return TPL.wbeam={p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(uv)}; },
 /* view: 本線, B: 部品の束, rp0: 束の原点の道の点 (向き -h), sc: 中心の位置, half: 片側の長さ, gr: 舗装の路肩の幅。戻り値: 置いた柱の世界座標 (検査用) */
 place(view,B,rp0,sc,half,gr){ const cs=Math.cos(rp0.h), sn=Math.sin(rp0.h), lots=this.lots(view,sc), out=[], ST=2, N=Math.round(half/ST), [steel,dark,yel]=[0xaeb2b2,0x83888a,0xd8a018].map(c=>linCol(c).clone());
  const W=(s,off)=>{ const q=view.roadPoint(clamp(s,0,view.road.builtS-.01)); return {x:q.x+Math.cos(q.h)*off,z:q.z+Math.sin(q.h)*off,y:q.y-.05,h:q.h}; }, L=w=>{ const dx=w.x-rp0.x, dz=w.z-rp0.z; return {x:cs*dx+sn*dz,z:cs*dz-sn*dx,y:w.y-rp0.y}; };
  const edge=(s,sd)=>{ const q=view.roadPoint(clamp(s,0,view.road.builtS-.01)); return sd<0?-(q.L+gr+.85):q.R+gr+.85; };
  for(const sd of [-1,1]){ let run=[]; const flush=()=>{ const R=run; run=[]; if(R.length<5) return;   // 8 m より短い切れ端は立てない
    const n=R.length, pt=R.map((s,i)=>{ const e=Math.min(i,n-1-i), fl=e===0?.75:e===1?.28:0; const w=W(s,edge(s,sd)+sd*fl); return fl&&this.onBranch(view,w.x,w.z,.6)? W(s,edge(s,sd)) : w; });   // 両端は道から離す (斜めの脇道に寄るときは、そのまま)
    pt.forEach((w,i)=>{ const a=L(w), ry=rp0.h-w.h; out.push([w.x,w.z]); B.add(tpl("box"),M4(a.x+sd*.17*Math.cos(ry),a.y-.1,a.z-sd*.17*Math.sin(ry),.10,.80,.14,ry),dark); B.add(tpl("boxC"),M4(a.x+sd*.085*Math.cos(ry),a.y+.55,a.z-sd*.085*Math.sin(ry),.11,.29,.12,ry),dark); });
    for(let i=0;i+1<n;i++){ const a=L(pt[i]), b=L(pt[i+1]), dx=b.x-a.x, dz=b.z-a.z, l=Math.hypot(dx,dz), ry=Math.atan2(dx,dz)+(sd>0?Math.PI:0)+(Math.cos(Math.atan2(dx,dz))<0?Math.PI:0);   // 波の面を車道へ
     B.add(this.beam(),M4((a.x+b.x)/2,(a.y+b.y)/2+.55,(a.z+b.z)/2,1,1,l+.06,ry),steel); }
    for(const i of [0,n-1]){ const w=pt[i], a=L(w), ry=rp0.h-w.h, d=i?-1:1; B.add(tpl("cyl8"),M4(a.x+sd*.04,a.y+.37,a.z+d*.06,.10,.36,.10,ry),steel); B.add(tpl("boxC"),M4(a.x+sd*.05,a.y+.55,a.z+d*.17,.24,.30,.015,ry),yel); } };   // 端の丸めと黄色い反射板
   for(let i=-N;i<=N;i++){ const s=sc+i*ST; if(s>1&&s<view.road.builtS-1&&this.free(view,s,edge(s,sd),sd,lots)) run.push(s); else flush(); } flush(); }
  return out; }
};
