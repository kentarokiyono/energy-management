"use strict";
/* ============ 途中の町 (Katherine / Tennant Creek / Alice Springs / Coober Pedy / Port Augusta) の見た目 ============
 建物は js/data/route-buildings.js、裏通りは js/data/town-streets.js の実データ。ここでは敷地の地面 (芝・赤土)・縁石・並木・庭木・塀・街灯・給油所を置く。
 実際の建物を出す区間 (Scenery.realBld) だけ。見た目だけで、道の形・制限速度・風には使わない */
const TOWN_LOOK=[
 // lawn: 芝の敷地の割合 / soil・dry・green: 赤土・枯れた芝・緑の芝 / kerb: 縁石の色 (0 = 縁石なし) / ave: 並木の種類と割合 / yard: 庭木の種類と割合 / fence: 塀の割合 / bush: 道沿いの低い木の茂みの濃さ / light: 街灯の間隔 m
 {name:"Katherine",     a:314.9,  b:317.9,   lawn:.62, soil:0x8a5a3e, dry:0x9d9560, green:0x74843f, kerb:0xa79a8a, ave:["mango",.35],  yard:["mango","street","palm"],     yd:.62, fence:.5,  light:50},
 {name:"Tennant Creek", a:984.7,  b:988.75,  lawn:.42, soil:0x9c5a3a, dry:0x9f8f5c, green:0x76843f, kerb:0x9c7f68, ave:["ghost",.62],  yard:["ghost","redgum","street"],    yd:.5,  fence:.62, light:55},
 {name:"Alice Springs", a:1490.4, b:1497.6,  lawn:.34, soil:0x9a5c3c, dry:0xada068, green:0x7a8746, kerb:0xaca092, bush:.14, ave:["redgum",.42], yard:["redgum","ghost","street"],   yd:.5,  fence:.6,  light:50},
 {name:"Coober Pedy",   a:2179.2, b:2182.2,  lawn:0,   soil:0xa46c48, dry:0xb09a68, green:0x8d8c62, kerb:0,        bush:.62, ave:["redgum",.2], yard:["redgum","woodland"],        yd:.2,  fence:.18, light:70},
 {name:"Port Augusta",  a:2715.6, b:2723.0,  lawn:.4,  soil:0xa88a68, dry:0xb2a472, green:0x7d8a4a, kerb:0xb0a89a, bush:.4, ave:["redgum",.42],  yard:["redgum","street","redgum"],    yd:.4,  fence:.55, light:50},
];
/* 給油所: 実際の位置 (Overture の places / 2025 年の映像)。[km, 横 m, 屋根の帯, 柱の看板] */
const TOWN_SERVO=[
 [985.000,-34,0xc8202a,0xc8202a],[985.085,-34,0x1f7a3d,0x1f8a45],[987.225,33,0xc8202a,0xc8202a],
 [1494.762,-34,0x1f7a3d,0x1f8a45],[2717.755,-34,0xe0b020,0xc8202a],[2718.238,-34,0x1f7a3d,0x1f8a45],
];
/* Alice Springs の CS (Traeger Park): 建物の位置・大きさは実データ、色と形は 2025 年の映像。競技場の芝の範囲は推定。[km, 横 m] は ROUTE_BUILDINGS の値 (ここで描くので dataBuildings では飛ばす) */
const ALICE_CS={hall:[1495.987,-43.6,74.4,44.1,4.5],club:[1496.095,-20.2,46.1,18.6,3.1],stand:[1496.149,-21.5,31.7,26.6],oval:[1496.012,83,76,60],fence:[1495.93,1496.083,16.6]};
const Town={
own(km,off){ return [ALICE_CS.hall,ALICE_CS.club,[1496.149,-11.8]].some(b=>Math.abs(km-b[0])<.0006&&Math.abs(off-b[1])<.2); },
oval(km,off){ const o=ALICE_CS.oval, u=(km-o[0])*1000/o[2], v=(off-o[1])/o[3]; return u*u+v*v; },   // 1 未満 = 競技場の芝の上
at(km){ for(const t of TOWN_LOOK) if(km>=t.a&&km<=t.b) return Scenery.realBld(km)? t : null; return null; },
near(km){ for(const t of TOWN_LOOK) if(km>=t.a-1.8&&km<=t.b+1.8) return Scenery.realBld(km)? t : null; return null; },
/* 敷地ごとの芝の濃さ 0〜1 (横 22 m くらいの区画でそろえ、境目は少しにじませる) */
green(t,km,off){ if(!t.lawn) return 0; if(t.name==="Alice Springs"&&this.oval(km,off)<1.06) return 1.5; const m=(km-t.a)*1000, sd=off<0?-1:1, a=Math.abs(off), lot=Math.floor(m/22+.12*vnoise(m*.2,a*.2)), row=a<17?0:1+Math.floor((a-17)/38);
 const h=hash2(lot*3.7+sd*11,row*5.3+t.lawn*100), wear=vnoise(m*.09+7,off*.09); return h<t.lawn? clamp(1.15-wear*.75-h,.25,1) : clamp((wear-.72)*1.6,0,.3); },
/* 地面の色: groundAttrs の結果を町の中の値に置きかえる */
ground(t,km,off,a){
 const d=Math.abs(off), out=km<t.a||km>t.b, k=out?clamp((d-60)/80,0,1):1; if(!k) return a;   // 町の前後: 道から離れた所だけ (曲がり角で町の地面と重なるため、色をそろえる)
 const g=out||d>420?0:this.green(t,km,off), w=vnoise(km*1000*.05,off*.05), T=this._t||(this._t=[new THREE.Color(),new THREE.Color()]);
 a.c.lerp(T[0].setHex(t.soil).convertSRGBToLinear(),k);
 T[0].setHex(t.dry).convertSRGBToLinear().lerp(T[1].setHex(t.green).convertSRGBToLinear(),clamp(g*1.15,0,1)); if(g===1.5) T[0].setHex(0x66803a).convertSRGBToLinear();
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
 if(this.aliceHit(view,x,z,s)) return false;
 return Scenery.roadClear(view,x,z,s)&&!Scenery.surfHit(ctx,x,z,Math.max(.6,r)); },
/* 曲がり角の内側: 道に沿った地面の帯は折り重ならないよう途中で切ってあるので、その穴を格子の地面で埋める (帯より少し低く、帯のある所では見えない) */
infill(ctx){
 const {view,s0,s1,town:t}=ctx, P=view.road.pts, SEG=view.SEG, CH=s1-s0, turn={}, bend=k=>{ if(turn[k]==null){ turn[k]=false; for(let s=s0+k*CH;s<=s1+k*CH;s+=10){ const [a,b]=view.maxCurv(s,45); if(Math.max(a,b)>.9/140){ turn[k]=true; break; } } } return turn[k]; };
 if(!bend(0)) return;
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9; const i0=Math.floor(s0/SEG), i1=Math.min(P.length-1,Math.ceil(s1/SEG)); for(let i=i0;i<=i1;i++){ x0=Math.min(x0,P[i].x); x1=Math.max(x1,P[i].x); z0=Math.min(z0,P[i].z); z1=Math.max(z1,P[i].z); }
 const G=9, X0=Math.floor((x0-130)/G)*G, Z0=Math.floor((z0-130)/G)*G, nx=Math.ceil((x1+130-X0)/G), nz=Math.ceil((z1+130-Z0)/G);
 const near=[]; for(let i=Math.max(0,i0-240);i<Math.min(P.length,i1+240);i+=3){ const q=P[i]; if(!q.deck&&(q.bh||0)<.5&&q.x>X0-60&&q.x<X0+nx*G+60&&q.z>Z0-60&&q.z<Z0+nz*G+60) near.push({x:q.x,z:q.z,y:q.y,r:Math.max(q.L||5,q.R||5)+3,k:Math.floor((i*SEG-s0)/CH)}); }
 // 重ね塗りしない: 曲がり角のある区画どうしでは、道が一番近い区画だけがそのます目を受け持つ
 const mine=(x,z)=>{ let m=1e9, k=0; for(const q of near){ const d=(q.x-x)**2+(q.z-z)**2; if(d<m&&bend(q.k)){ m=d; k=q.k; } } return k===0&&m<190*190; };
 const pos=[],uv=[],col=[],veg=[],misc=[],idx=[], C=new THREE.Color(), D=new THREE.Color(), E=new THREE.Color();
 for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++){ const x=X0+i*G, z=Z0+j*G; let w=0,y=0,m=1e9; for(const q of near){ const d2=(q.x-x)**2+(q.z-z)**2+9, k=1/(d2*d2); w+=k; y+=k*q.y; m=Math.min(m,d2); }
  y=Scenery.capY(near,x,y/w-.3,z,G*1.42)-.02; pos.push(x,m<170*170?y:y-3,z); uv.push(x*.25,z*.25);
  const h=hash2(Math.floor(x/22)*3.1,Math.floor(z/38)*5.7), n=vnoise(x*.05,z*.05), g=t.lawn&&h<t.lawn?clamp(1.1-n*.6-h,.2,1):0;
  C.setHex(t.soil).convertSRGBToLinear(); D.setHex(t.dry).convertSRGBToLinear().lerp(E.setHex(t.green).convertSRGBToLinear(),g); col.push(C.r,C.g,C.b); veg.push(D.r,D.g,D.b,(t.lawn?.16+.3*n+.62*g:.1+.1*n)); misc.push(0,t.lawn?0:.25,0,1);
  if(i<nx&&j<nz&&mine(x+G/2,z+G/2)){ const a=j*(nx+1)+i; idx.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2); } }
 const o=new THREE.BufferGeometry(); for(const [k,v,n] of [["position",pos,3],["uv",uv,2],["color",col,3],["aVeg",veg,4],["aMisc",misc,4]]) o.setAttribute(k,new THREE.Float32BufferAttribute(v,n));
 o.setIndex(idx); o.computeVertexNormals(); const M=new THREE.Mesh(o,SceneMats.get("ground").mat); M.receiveShadow=true; M.matrixAutoUpdate=false; M.name="townInfill"; M.renderOrder=1;   // 道と本来の地面の後に描く (隠れる所を塗らない)
  ctx.grp.add(M);
},
/* 給油所の敷地 (木・塀を置かない) */
servoAt(km,off,pad=0){ return TOWN_SERVO.some(v=>Math.abs(km-v[0])*1000<26+pad&&Math.sign(off)===Math.sign(v[1])&&Math.abs(off)<Math.abs(v[1])+20); },
place(ctx){
 const {view,bs,s0,s1}=ctx, tM=this.at((ctx.kmA+ctx.kmB)/2); if(!tM) return;
 PR.watered=true; const SH=view.SHOULDER, low=GFX.key()==="low", H=(a,b)=>hash2(a*1.37+tM.a,b*2.11), S=Scenery;
 const spot=(s,off,r)=>{ if(s<s0||s>=s1) return null; const km=view.kmOfS(s), t=this.at(km); if(!t||S.csZone(km,off)||t.name==="Alice Springs"&&(this.oval(km,off)<1.12||off<0&&km>1496.066&&km<1496.168&&off>-37)||S.pavedSite(view,s,off)||S.waterSite(view,s,off)||S.brNear(view,s,3,off<0?-1:1)||this.servoAt(km,off)) return null;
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
  // 道沿いの低い木の茂み (数十 m 続いて、間が空く)
  for(let i=Math.ceil(s0/4.5);i*4.5<s1;i++){ const km=view.kmOfS(i*4.5), m=Math.round(km*1000/4.5), t=this.at(km); if(!t||!t.bush||low&&(m&1)) continue;
   const w=vnoise(m*.045,sd*13+t.a); if(w<1-t.bush||H(m,sd+31)>.8) continue;
   const q=spot(i*4.5+(H(m,sd+33)-.5)*3,sd*(SH+8+17*H(m,sd+37)),1.1); if(!q) continue;
   if(H(m,sd+41)<.22) PR.tree(bs,q.x,q.y-.1,q.z,"redgum",.42+.2*H(m,sd+43),1); else PR.mulga(bs,q.x,q.y-.05,q.z,.8+.5*H(m,sd+47),H(m,sd+49)<.35?0:1); }
  if(!low) this.fences(ctx,sd,H,spot);
  // 街灯 (両側に交互)
  for(let i=Math.ceil(s0/10);i*10<s1;i++){ const km=view.kmOfS(i*10), t=this.at(km); if(!t) continue; const m=Math.round(km*1000/10), n=Math.round(t.light/10); if((m+(sd>0?n>>1:0))%n) continue;
   const q=spot(i*10,sd*(SH+.6),0); if(!q) continue; PR.streetLight(bs,q.x,q.y,q.z,-sd*q.nx,-sd*q.nz); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.15); }
 }
 for(const v of TOWN_SERVO){ const s=view.sOfKm(v[0]); if(s>=s0&&s<s1&&this.at(v[0])) this.servo(ctx,s,v); }
 this.aliceCS(ctx);
 PR.watered=false;
},
/* 体育館・競技場の芝の上か (世界の座標で見る。手前の曲がり角の前の区間からも木を置かないように) */
aliceHit(view,x,z,s){
 const k=view.kmOfS(s); if(k<1495.4||k>1496.5) return false; let c=this._al;
 if(!c||c.r!==view.road||c.b!==view.road.builtS){ const f=([km,off],a,b)=>{ const sk=view.sOfKm(km); if(!(sk<view.road.builtS)) return null; const q=Scenery.at(view,sk,off); return {x:q.x,z:q.z,c:Math.cos(q.face),n:Math.sin(q.face),a,b}; };
  c=this._al={r:view.road,b:view.road.builtS,hall:f(ALICE_CS.hall,ALICE_CS.hall[3]/2+2,ALICE_CS.hall[2]/2+2),oval:f(ALICE_CS.oval,ALICE_CS.oval[2]+4,ALICE_CS.oval[3]+4)}; }
 const uv=o=>{ const dx=x-o.x, dz=z-o.z; return [(dx*o.c-dz*o.n)/o.a,(dx*o.n+dz*o.c)/o.b]; };
 if(c.hall){ const [u,v]=uv(c.hall); if(Math.abs(u)<1&&Math.abs(v)<1) return true; } if(c.oval){ const [u,v]=uv(c.oval); if(u*u+v*v<1) return true; } return false; },
/* Alice Springs の CS: 白とレンガ色の体育館・緑の柵・黄土色のクラブハウス・白い屋根の観客席・照明塔・ユーカリ */
aliceCS(ctx){
 const {view,bs,s0,s1,kmA,kmB}=ctx, A=ALICE_CS, S=Scenery; if(kmB<1495.9||kmA>1496.2||!S.realBld(1496)) return;
 const so=bs.get("solid"), own=k=>{ const s=view.sOfKm(k); return s>=s0&&s<s1? s : null; }, low=GFX.key()==="low";
 const site=(s,off)=>{ const q=S.capAt(ctx,S.at(view,s,off)), ry=q.face, c=Math.cos(ry), n=Math.sin(ry); return {q,ry,L:(u,w)=>[q.x+u*c+w*n,q.z-u*n+w*c]}; };   // u: 道に沿って / -w: 道の側
 const solid=(o,l,w)=>{ if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.box(o.q.x,o.q.z,Math.PI/2-o.ry,l,w); if(ctx.bOcc) for(let u=-l/2;u<=l/2;u+=3) for(let v=-w/2;v<=w/2;v+=3){ const [x,z]=o.L(u,v), C=ctx.bOcc.CS; ctx.bOcc.cells.add(Math.floor(x/C)+","+Math.floor(z/C)); } };
 let s=own(A.hall[0]);
 if(s!=null){ const [,off,dep,l,h]=A.hall, o=site(s,off), {q,ry}=o;   // 長い向きが道に直角
  bs.get("renderWall").add(boxMetric(l,3.2,dep,2,2),M4(q.x,q.y-.6,q.z,1,1,1,ry),linCol(0xa8695a,.02)); bs.get("corr").add(boxMetric(l-.1,h-1.4,dep-.1,1,1),M4(q.x,q.y+2.6,q.z,1,1,1,ry),linCol(0xeef0ee,.02));
  bs.get("corr").add(tpl("gable"),M4(q.x,q.y+h+1.2,q.z,l+.5,2.6,dep+.5,ry),linCol(0xdfe2e2,.02),6); solid(o,l,dep);
  for(let u=-l/2+4;u<l/2;u+=6){ const [x,z]=o.L(u,-dep/2-.05); so.add(tpl("box"),M4(x,q.y,z,.35,2.6,.12,ry),linCol(0xa0563f)); } }
 s=own(A.club[0]);
 if(s!=null){ const [,off,l,w,h]=A.club, o=site(s,off), {q,ry}=o, f=-w/2;
  bs.get("renderWall").add(boxMetric(l,h+.6,w,2,2),M4(q.x,q.y-.6,q.z,1,1,1,ry),linCol(0xd9b878,.02)); solid(o,l,w);
  bs.get("corr").add(tpl("gable"),M4(q.x,q.y+h,q.z,w+2.6,2.3,l+1.2,ry+Math.PI/2),linCol(0xb3a35c,.02),6);
  const [ex,ez]=o.L(0,f-1.3); so.add(tpl("box"),M4(ex,q.y+h-.16,ez,l+1.2,.2,.14,ry),linCol(0x2f5a44));   // 緑の軒
  for(let k=0;k<9;k++){ const u=-l/2+3+k*(l-6)/8, [x,z]=o.L(u,f-.05), door=k%3===1; so.add(tpl("box"),M4(x,q.y+(door?0:1.35),z,door?1.2:1.9,door?2.15:.75,.1,ry),linCol(door?0x24503c:0x3b4448)); if(!door) so.add(tpl("box"),M4(x,q.y+1.28,z,2.1,.08,.16,ry),linCol(0xefe6cf)); }
  for(const u of [-12,2]){ const [x,z]=o.L(u,f-.12); so.add(tpl("box"),M4(x,q.y+2.25,z,4.2,.7,.05,ry),linCol(0xf4f4f2)); so.add(tpl("box"),M4(x,q.y+2.25,z,4.2,.14,.07,ry),linCol(0x1f3f8f)); }
  for(const [u,g] of [[-19,1.3],[-7,1],[9,1.5],[19,1.2]]){ const [x,z]=o.L(u,f-3-g*.4); if(this.free(ctx,x,z,s,1.2)) PR._leaf(bs,M4(x,q.y+g*.5,z,g*1.2,g,g*1.1,u,0,0),linCol(0x6f7a4c,.08)); } }
 s=own(A.stand[0]);
 if(s!=null){ const [,off,l,w]=A.stand, o=site(s,off), {q,ry}=o; let ok=true; for(let u=-l/2;u<=l/2&&ok;u+=4) for(const v of [-w/2,0,w/2]){ const [x,z]=o.L(u,v); if(!S.roadClear(view,x,z,s)||S.surfHit(ctx,x,z,1)) ok=false; }
  if(ok){ solid(o,l,w); bs.get("renderWall").add(boxMetric(l,4.6,w*.55,2,2),M4(...(([x,z])=>[x,q.y-.6,z])(o.L(0,w*.2)),1,1,1,ry),linCol(0xd9c08c,.02));
   for(let k=0;k<7;k++){ const [x,z]=o.L(0,-w/2+1.2+k*1.5); so.add(tpl("box"),M4(x,q.y,z,l,.55+k*.62,1.5,ry),linCol(k&1?0xc4beb0:0xb5afa2)); }
   const [rx,rz]=o.L(0,-1); so.add(tpl("box"),M4(rx,q.y+8.1,rz,l+3,.4,w*.95,ry,.07,0),linCol(0xf4f3ee));   // 前へ張り出す白い屋根
   const [tx,tz]=o.L(0,3); so.add(tpl("box"),M4(tx,q.y+8.4,tz,5,1.6,4,ry),linCol(0xeceae2)); so.add(tpl("hiproof"),M4(tx,q.y+10,tz,2,1.8,2,ry),linCol(0xf4f3ee));
   for(let u=-l/2+1;u<=l/2;u+=(l-2)/4) for(const v of [-w/2+11,w/2-2]){ const [x,z]=o.L(u,v); so.add(tpl("box"),M4(x,q.y,z,.3,8.2,.3,ry),linCol(0xdad7cc)); } } }
 // 競技場の芝: 地形に沿わせて少し上に敷く
 s=own(A.oval[0]);
 if(s!=null){ const [,off,ra,rb]=A.oval, pos=[],uv=[],col=[],veg=[],misc=[],idx=[], NR=8, NA=48, o=site(s,off), C=new THREE.Color(0x5f7a34).convertSRGBToLinear(), D=new THREE.Color(0x7c8a48).convertSRGBToLinear(), h=view.roadPoint(s).h, e=o.L(1,0), dir=(e[0]-o.q.x)*Math.sin(h)-(e[1]-o.q.z)*Math.cos(h)>0?1:-1, vs=Math.sign(off);   // u: 道の向き / v: 道から離れる向き
  for(let r=0;r<=NR;r++) for(let a=0;a<=NA;a++){ const t=a/NA*Math.PI*2, u=Math.cos(t)*ra*r/NR, v=Math.sin(t)*rb*r/NR, [x,z]=o.L(u,v), k=Math.floor((v+rb)/9)&1; const q=S.at(view,s+u*dir,off+v*(vs)); pos.push(x,Math.max(o.q.y-.25,Number.isFinite(q.y)?q.y:o.q.y)+.09,z); uv.push(x*.25,z*.25); col.push(C.r,C.g,C.b); veg.push(D.r,D.g,D.b,k?.75:.45); misc.push(0,0,0);
   if(r<NR&&a<NA){ const i=r*(NA+1)+a; idx.push(i,i+1,i+NA+1,i+1,i+NA+2,i+NA+1); } }
  const g=new THREE.BufferGeometry(); for(const [k,v,n] of [["position",pos,3],["uv",uv,2],["color",col,3],["aVeg",veg,4],["aMisc",misc,3]]) g.setAttribute(k,new THREE.Float32BufferAttribute(v,n));
  const P0=i=>[pos[i*3],pos[i*3+2]]; { const m=NA+1, [a,b,c]=[P0(idx[m*0+6*NA]),P0(idx[6*NA+1]),P0(idx[6*NA+2])]; if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0) for(let i=0;i<idx.length;i+=3){ const t=idx[i+1]; idx[i+1]=idx[i+2]; idx[i+2]=t; } }   // 表を上に
  g.setIndex(idx); g.computeVertexNormals(); const m=new THREE.Mesh(g,SceneMats.get("ground").mat); m.receiveShadow=true; m.matrixAutoUpdate=false; m.name="aliceOval"; ctx.grp.add(m); }
 // 照明塔 (競技場の四隅)
 for(const [dk,dl] of [[-.062,34],[.076,34],[-.062,134],[.076,134]]){ const sk=own(A.oval[0]+dk); if(sk==null) continue; const o=site(sk,dl), {q,ry}=o; if(!this.free(ctx,q.x,q.z,sk,.5)) continue; so.add(tpl("cyl8"),M4(q.x,q.y-.3,q.z,.32,27,.32),linCol(0xb9bcbd));
  for(let r=0;r<3;r++){ so.add(tpl("box"),M4(q.x,q.y+24.6+r*1.1,q.z,5.2,.14,.2,ry),linCol(0x9a9da0)); for(let u=-2;u<=2;u++){ const [x,z]=o.L(u*1.15,-Math.sign(dl-83)*.3); so.add(tpl("box"),M4(x,q.y+24.75+r*1.1,z,.8,.75,.3,ry),linCol(0xdde1e2)); } }
  if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.4); }
 // 緑の柵 (縦格子): CS の手前は道のすぐ脇、会場の中は敷地の縁
 const f0=view.sOfKm(A.fence[0]), f1=view.sOfKm(A.fence[1]), sc=view.sOfKm(1496), fo=s=>{ const d=sc-46-s; return d>0? A.fence[2]-7.4*clamp(d/9,0,1) : A.fence[2]; }, G=linCol(0x2f5f47), Gd=linCol(0x274f3b);
 for(let i=Math.ceil(Math.max(s0,f0)/2.4);i*2.4<Math.min(s1,f1);i++){ const s=i*2.4, a=S.at(view,s,fo(s)), b=S.at(view,Math.min(s+2.4,s1),fo(s+2.4)), x=(a.x+b.x)/2, z=(a.z+b.z)/2, dx=b.x-a.x, dz=b.z-a.z, len=Math.hypot(dx,dz), ry=Math.atan2(dx,dz), y=Math.min(a.y,b.y); if(!this.free(ctx,x,z,s,.3)) continue;
  so.add(tpl("box"),M4(a.x,y-.1,a.z,.08,2.5,.08,ry),Gd); for(const h of [.35,2.05]) so.add(tpl("box"),M4(x,y+h,z,.05,.06,len,ry),G);
  const n=low?6:14; for(let k=0;k<n;k++){ const t=(k+.5)/n; so.add(tpl("box"),M4(a.x+dx*t,y+.12,a.z+dz*t,.02,2.3,low?.09:.055,ry),G); }
  if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.seg(a.x,a.z,b.x,b.z,.1,"wall"); }
 // 柵の内側と奥のユーカリ
 for(const [k,off,sz] of [[1495.944,11.5,.62],[1495.966,19.5,1],[1496.004,20,.75],[1496.034,19.8,.85],[1496.062,20,.85],[1496.079,12.6,.85],[1496.066,-19,.9],[1496.128,-34,1],[1496.09,-35,.85],[1496.178,-17,.95]]){ const sk=own(k); if(sk==null) continue; const q=S.capAt(ctx,S.at(view,sk,off)); if(!Number.isFinite(q.y)||!this.free(ctx,q.x,q.z,sk,1)) continue; PR.tree(bs,q.x,q.y-.1,q.z,"redgum",sz); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.35); }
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
