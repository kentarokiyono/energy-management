"use strict";
/* ============ 途中の町 (Katherine / Tennant Creek / Alice Springs / Coober Pedy / Port Augusta) の見た目 ============
 建物は js/data/route-buildings.js、裏通りは js/data/town-streets.js の実データ。ここでは敷地の地面 (芝・赤土)・縁石・並木・庭木・塀・街灯・給油所を置く。
 実際の建物を出す区間 (Scenery.realBld) だけ。見た目だけで、道の形・制限速度・風には使わない */
const TOWN_LOOK=[
 // lawn: 芝の敷地の割合 / soil・dry・green: 赤土・枯れた芝・緑の芝 / kerb: 縁石の色 (0 = 縁石なし) / ave: 並木の種類と割合 / yard: 庭木の種類と割合 / fence: 塀の割合 / light: 街灯の間隔 m
 {name:"Katherine",     a:314.9,  b:317.9,   lawn:.62, soil:0x8a5a3e, dry:0x9d9560, green:0x74843f, kerb:0xa79a8a, ave:["mango",.35],  yard:["mango","street","palm"],     yd:.62, fence:.5,  light:50},
 {name:"Tennant Creek", a:984.7,  b:988.75,  lawn:.42, soil:0x9c5a3a, dry:0x9f8f5c, green:0x76843f, kerb:0x9c7f68, ave:["ghost",.62],  yard:["ghost","redgum","street"],    yd:.5,  fence:.62, light:55},
 {name:"Alice Springs", a:1490.4, b:1497.6,  lawn:.34, soil:0x9a5c3c, dry:0xada068, green:0x7a8746, kerb:0xaca092, ave:["redgum",.42], yard:["redgum","ghost","street"],   yd:.5,  fence:.6,  light:50},
 {name:"Coober Pedy",   a:2179.2, b:2182.2,  lawn:0,   soil:0xa46c48, dry:0xb09a68, green:0x8d8c62, kerb:0,        ave:["woodland",.24], yard:["woodland","redgum"],        yd:.2,  fence:.18, light:70},
 {name:"Port Augusta",  a:2715.6, b:2723.0,  lawn:.4,  soil:0xa88a68, dry:0xb2a472, green:0x7d8a4a, kerb:0xb0a89a, ave:["street",.4],  yard:["street","redgum","palm"],    yd:.4,  fence:.55, light:50},
];
/* 給油所: 実際の位置 (Overture の places / 2025 年の映像)。[km, 横 m, 屋根の帯, 柱の看板] */
const TOWN_SERVO=[
 [985.000,-34,0xc8202a,0xc8202a],[985.085,-34,0x1f7a3d,0x1f8a45],[987.225,33,0xc8202a,0xc8202a],
 [1494.762,-34,0x1f7a3d,0x1f8a45],[2717.755,-34,0xe0b020,0xc8202a],[2718.238,-34,0x1f7a3d,0x1f8a45],
];
const Town={
at(km){ for(const t of TOWN_LOOK) if(km>=t.a&&km<=t.b) return Scenery.realBld(km)? t : null; return null; },
near(km){ for(const t of TOWN_LOOK) if(km>=t.a-1.8&&km<=t.b+1.8) return Scenery.realBld(km)? t : null; return null; },
/* 敷地ごとの芝の濃さ 0〜1 (横 22 m くらいの区画でそろえ、境目は少しにじませる) */
green(t,km,off){ if(!t.lawn) return 0; const m=(km-t.a)*1000, sd=off<0?-1:1, a=Math.abs(off), lot=Math.floor(m/22+.12*vnoise(m*.2,a*.2)), row=a<17?0:1+Math.floor((a-17)/38);
 const h=hash2(lot*3.7+sd*11,row*5.3+t.lawn*100), wear=vnoise(m*.09+7,off*.09); return h<t.lawn? clamp(1.15-wear*.75-h,.25,1) : clamp((wear-.72)*1.6,0,.3); },
/* 地面の色: groundAttrs の結果を町の中の値に置きかえる */
ground(t,km,off,a){
 const d=Math.abs(off), out=km<t.a||km>t.b, k=out?clamp((d-60)/80,0,1):1; if(!k) return a;   // 町の前後: 道から離れた所だけ (曲がり角で町の地面と重なるため、色をそろえる)
 const g=out||d>420?0:this.green(t,km,off), w=vnoise(km*1000*.05,off*.05), T=this._t||(this._t=[new THREE.Color(),new THREE.Color()]);
 a.c.lerp(T[0].setHex(t.soil).convertSRGBToLinear(),k);
 T[0].setHex(t.dry).convertSRGBToLinear().lerp(T[1].setHex(t.green).convertSRGBToLinear(),clamp(g*1.15,0,1));
 const v=a.veg; v[0]+=(T[0].r-v[0])*k; v[1]+=(T[0].g-v[1])*k; v[2]+=(T[0].b-v[2])*k; v[3]+=((t.lawn?.16+.3*w+.62*g:d<60?.2+.45*w:.1+.15*w)-v[3])*k;
 a.misc=[a.misc[0]*(1-k),a.misc[1]*(1-k)+(t.lawn?0:.25)*k,a.misc[2]*(1-k)]; return a; },
/* 路肩: 舗装の端 → 溝 → 縁石 → 芝か赤土の帯。o: 舗装の端からの距離 */
kerbCols(sd,W,SH){ return [[0,0],[.32,0],[.34,1],[.5,1],[.54,2],[SH-W,2]].map(([o,t])=>({off:sd*(W+o),t:"tk"+t})); },
kerbAt(t,c,km,SH,mouth,hidden){
 const k=+c.t[2], d=Math.abs(c.off0), C=this._k||(this._k=new THREE.Color());
 if(hidden!=null||mouth) { C.setHex(0x6a625c).convertSRGBToLinear(); return {y:hidden??(d>=SH-.01?-.05:0),c:C,veg:[C.r,C.g,C.b,0],misc:[0,0,0]}; }
 if(k===2){ const a=Scenery.groundAttrs(biomeAt(km),c.off0,km,true,0); return {y:d>=SH-.01?-.05:.09,...a}; }
 C.setHex(t.kerb).convertSRGBToLinear().multiplyScalar(k?1:.62); return {y:k?.12:0,c:C,veg:[C.r,C.g,C.b,0],misc:[0,0,0]}; },
free(ctx,x,z,s,r=0){ const {view}=ctx, O=ctx.bOcc; if(O) for(const [a,b] of r?[[0,0],[r,0],[-r,0],[0,r],[0,-r]]:[[0,0]]) if(O.cells.has(Math.floor((x+a)/O.CS)+","+Math.floor((z+b)/O.CS))) return false;
 return Scenery.roadClear(view,x,z,s)&&!Scenery.surfHit(ctx,x,z,Math.max(.6,r)); },
/* 曲がり角の内側: 道に沿った地面の帯は折り重ならないよう途中で切ってあるので、その穴を格子の地面で埋める (帯より少し低く、帯のある所では見えない) */
infill(ctx){
 const {view,s0,s1,town:t}=ctx, P=view.road.pts, SEG=view.SEG; let sc=null;
 for(let s=s0;s<=s1&&sc==null;s+=10){ const [a,b]=view.maxCurv(s,45); if(Math.max(a,b)>.9/140) sc=s; } if(sc==null) return;
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9; const i0=Math.floor(s0/SEG), i1=Math.min(P.length-1,Math.ceil(s1/SEG)); for(let i=i0;i<=i1;i++){ x0=Math.min(x0,P[i].x); x1=Math.max(x1,P[i].x); z0=Math.min(z0,P[i].z); z1=Math.max(z1,P[i].z); }
 const G=9, X0=Math.floor((x0-130)/G)*G, Z0=Math.floor((z0-130)/G)*G, nx=Math.ceil((x1+130-X0)/G), nz=Math.ceil((z1+130-Z0)/G);
 const near=[]; for(let i=Math.max(0,i0-240);i<Math.min(P.length,i1+240);i+=3){ const q=P[i]; if(!q.deck&&(q.bh||0)<.5&&q.x>X0-60&&q.x<X0+nx*G+60&&q.z>Z0-60&&q.z<Z0+nz*G+60) near.push({x:q.x,z:q.z,y:q.y,r:Math.max(q.L||5,q.R||5)+3}); }
 const pos=[],uv=[],col=[],veg=[],misc=[],idx=[], C=new THREE.Color(), D=new THREE.Color(), E=new THREE.Color();
 for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++){ const x=X0+i*G, z=Z0+j*G; let w=0,y=0,m=1e9; for(const q of near){ const d2=(q.x-x)**2+(q.z-z)**2+9, k=1/(d2*d2); w+=k; y+=k*q.y; m=Math.min(m,d2); }
  y=Scenery.capY(near,x,y/w-.3,z,G*1.42)-.02; pos.push(x,m<170*170?y:y-3,z); uv.push(x*.25,z*.25);
  const h=hash2(Math.floor(x/22)*3.1,Math.floor(z/38)*5.7), n=vnoise(x*.05,z*.05), g=t.lawn&&h<t.lawn?clamp(1.1-n*.6-h,.2,1):0;
  C.setHex(t.soil).convertSRGBToLinear(); D.setHex(t.dry).convertSRGBToLinear().lerp(E.setHex(t.green).convertSRGBToLinear(),g); col.push(C.r,C.g,C.b); veg.push(D.r,D.g,D.b,(t.lawn?.16+.3*n+.62*g:.1+.1*n)); misc.push(0,t.lawn?0:.25,0,1);
  if(i<nx&&j<nz){ const a=j*(nx+1)+i; idx.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2); } }
 const o=new THREE.BufferGeometry(); for(const [k,v,n] of [["position",pos,3],["uv",uv,2],["color",col,3],["aVeg",veg,4],["aMisc",misc,4]]) o.setAttribute(k,new THREE.Float32BufferAttribute(v,n));
 o.setIndex(idx); o.computeVertexNormals(); const M=new THREE.Mesh(o,SceneMats.get("ground").mat); M.receiveShadow=true; M.matrixAutoUpdate=false; M.name="townInfill"; ctx.grp.add(M);
},
/* 給油所の敷地 (木・塀を置かない) */
servoAt(km,off,pad=0){ return TOWN_SERVO.some(v=>Math.abs(km-v[0])*1000<26+pad&&Math.sign(off)===Math.sign(v[1])&&Math.abs(off)<Math.abs(v[1])+20); },
place(ctx){
 const {view,bs,s0,s1}=ctx, tM=this.at((ctx.kmA+ctx.kmB)/2); if(!tM) return;
 PR.watered=true; const SH=view.SHOULDER, low=GFX.key()==="low", H=(a,b)=>hash2(a*1.37+tM.a,b*2.11), S=Scenery;
 const spot=(s,off,r)=>{ if(s<s0||s>=s1) return null; const km=view.kmOfS(s), t=this.at(km); if(!t||S.csZone(km,off)||S.pavedSite(view,s,off)||S.waterSite(view,s,off)||S.brNear(view,s,3,off<0?-1:1)||this.servoAt(km,off)) return null;
  const q=S.capAt(ctx,S.at(view,s,off)); return q.blocked||!Number.isFinite(q.y)||!this.free(ctx,q.x,q.z,s,r)? null : q; };
 for(const sd of [-1,1]){
  // 並木: 縁石の外の芝の帯。何本かずつかたまって、間が空く
  for(let i=Math.ceil(s0/11);i*11<s1;i++){ const km=view.kmOfS(i*11), m=Math.round(km*1000/11), t=this.at(km); if(!t||!t.ave[1]) continue;
   const grove=vnoise(m*.16,sd*7+3); if(H(m,sd)>t.ave[1]*(grove>.42?1.25:.45)) continue;
   const q=spot(i*11+(H(m,sd+5)-.5)*5,sd*(SH+2.2+3.6*H(m,sd+9)),1.2); if(!q) continue;
   PR.tree(bs,q.x,q.y-.1,q.z,t.ave[0],t.ave[0]==="ghost"?1.15+.5*H(m,sd+3):t.ave[0]==="redgum"?.7+.25*H(m,sd+3):.85+.3*H(m,sd+3));
   if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.3); }
  // 庭木: 建物・裏通りの間の空いた所
  for(let i=Math.ceil(s0/13);i*13<s1;i++){ const km=view.kmOfS(i*13), m=Math.round(km*1000/13), t=this.at(km); if(!t) continue;
   for(let j=0;j<(low?4:9);j++){ const u=H(m+j*31,sd*3+j); if(u>t.yd*(j<3?1:.7)) continue;
    const off=sd*(SH+10+j*15+H(m,j*7+sd)*12), q=spot(i*13+(H(m,j+sd*2)-.5)*11,off,1.6); if(!q) continue;
    const kd=t.yard[Math.floor(H(m*3+j,sd+8)*t.yard.length)], d=Math.abs(off);
    if(t.lawn&&d<60&&u<.035){ this.bougain(bs,q,H(m,j)); continue; }
    if(u>t.yd*.72&&d<90){ PR.mulga(bs,q.x,q.y-.05,q.z,.5+.4*H(j,m),d>50?1:0); continue; }
    PR.tree(bs,q.x,q.y-.1,q.z,kd,.62+.42*H(j,m),d>62?1:0); } }
  if(!low) this.fences(ctx,sd,H,spot);
  // 街灯 (両側に交互)
  for(let i=Math.ceil(s0/10);i*10<s1;i++){ const km=view.kmOfS(i*10), t=this.at(km); if(!t) continue; const m=Math.round(km*1000/10), n=Math.round(t.light/10); if((m+(sd>0?n>>1:0))%n) continue;
   const q=spot(i*10,sd*(SH+.6),0); if(!q) continue; PR.streetLight(bs,q.x,q.y,q.z,-sd*q.nx,-sd*q.nz); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.15); }
 }
 for(const v of TOWN_SERVO){ const s=view.sOfKm(v[0]); if(s>=s0&&s<s1&&this.at(v[0])) this.servo(ctx,s,v); }
 PR.watered=false;
},
bougain(bs,q,h){ const r=1.3+h; for(let k=0;k<5;k++) PR._leaf(bs,M4(q.x+Math.cos(k*1.9)*r*.55,q.y+.7+.45*(k%3),q.z+Math.sin(k*1.9)*r*.55,r,r*.72,r,k*1.3,.2*k,0),linCol(k===3?0x5b6b38:0x8e2a66,.12)); },
/* 塀: 区画 (22 m) ごとに 波板 / 木の板 / 低い金網。建物・裏通りに当たる所は切る */
fences(ctx,sd,H,spot){
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER, L=2.75, P2=[];
 for(let i=Math.ceil(s0/L);(i+1)*L<=s1;i++){ const s=i*L, km=view.kmOfS(s+L/2), t=this.at(km); if(!t) continue;
  const lot=Math.floor((km-t.a)*1000/22), h=H(lot,sd*5); if(h>t.fence) continue;
  const off=sd*(SH+8.5+Math.floor(H(lot,sd+21)*3)*1.6), a=spot(s,off,1), b=spot(s+L*.999,off,1); if(!a||!b) continue;
  const f=h/t.fence, x=(a.x+b.x)/2, z=(a.z+b.z)/2, y=Math.min(a.y,b.y), dx=b.x-a.x, dz=b.z-a.z, len=Math.hypot(dx,dz)+.03, ry=Math.atan2(dx,dz);
  if(f<.42){ bs.get("corr").add(boxMetric(.06,1.95,len,1,1),M4(x,y-.12,z,1,1,1,ry),linCol([0xb9bcb8,0xa7aca6,0xc9c2b0,0x7d8a80][lot&3],.03)); }
  else if(f<.66){ bs.get("solid").add(tpl("box"),M4(x,y-.1,z,.05,1.75,len,ry),linCol([0x7a5538,0x86603f,0x6d4c34][lot%3],.1)); }
  else { bs.get("solid").add(tpl("cyl5"),M4(a.x,a.y,a.z,.03,1.25,.03),linCol(0x9a9da0)); P2.push([a.x,a.y,a.z],[b.x,b.y,b.z],null); } }
 if(P2.length) Scenery.wires(ctx,P2,[.35,.8,1.22],0,0x8f9396);
},
/* 給油所: 平らな大屋根 (色の帯)・給油機・店・柱の看板・黄色い車止め。前庭の舗装は道の端まで */
servo(ctx,s,v){
 const {view,bs}=ctx, [,off,band,pole]=v, q=Scenery.at(view,s,off), sd=Math.sign(off), W=view.ROAD_W, ry=q.face, c=Math.cos(ry), n=Math.sin(ry), so=bs.get("solid"), y=q.y;
 const L=(u,w)=>[q.x+u*c+w*n,q.z-u*n+w*c], box=(u,h,w,a,b,d,col)=>{ const [x,z]=L(u,w); so.add(tpl("box"),M4(x,y+h,z,a,b,d,ry),linCol(col)); };   // -w が道の側
 Scenery.padRibbon(ctx,s-24,s+24,sd<0?off-14:W+.6,sd<0?-W-.6:off+14,0x6d6560,.03);
 box(0,4.9,-6,20,.9,11,0xf2f1ec); box(0,5.05,-6,20.1,.6,11.1,band); box(0,4.86,-6,19.6,.05,10.6,0xdedcd4);
 for(const u of [-6.5,0,6.5]){ box(u,0,-6,.35,4.9,.35,0xd8d8d4); box(u,0,-7.6,1.1,.15,3,0xb5b1a8); box(u,.15,-7.6,.6,1.9,1,0xe9e8e2); box(u,1.2,-7.6,.64,.5,1.04,band); }
 const [sx,sz]=L(0,7); if(this.free(ctx,sx,sz,s,5)){ bs.get("renderWall").add(boxMetric(19,3.9,9,2,2),M4(sx,y-.3,sz,1,1,1,ry),linCol(0xeeebe2,.03)); box(0,3.3,2.4,19.2,.75,.25,band); box(0,3.6,7,19.4,.2,9.4,0xb7b9b4);
  for(const u of [-6.3,0,6.3]){ const [fx,fz]=L(u,2.46); retailFront(bs,fx,y,fz,ry,6,3.1,u?10:11); } }
 // 柱の看板 (道の近く)・車止め
 box(15,0,-sd*0-(Math.abs(off)-W-5.5),2.1,7.6,.45,pole); box(15,5.4,-(Math.abs(off)-W-5.5),2.2,1.9,.5,0xf4f4f0); for(let k=0;k<3;k++) box(15,1.7+k*1.1,-(Math.abs(off)-W-5.5),1.8,.75,.52,0x23262a);
 for(let k=0;k<11;k++) if(k<4||k>6) box(-13+k*2.6,0,-(Math.abs(off)-W-6.6),.16,.95,.16,0xe8b81c);
 for(const [u,w,p] of [[-3.2,-8.2,0],[3.4,-3.8,1]]){ const [x,z]=L(u,w); PR.car(bs,x,y,z,ry+Math.PI/2,!!p); }
 if(ctx.bOcc) for(let u=-24;u<=24;u+=3) for(let w=-20;w<=12;w+=3){ const [x,z]=L(u,w), C=ctx.bOcc.CS; ctx.bOcc.cells.add(Math.floor(x/C)+","+Math.floor(z/C)); }
},
};
