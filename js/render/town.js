"use strict";
/* ============ 途中の町 (Katherine / Tennant Creek / Alice Springs / Coober Pedy / Port Augusta) の見た目 ============
 建物は js/data/route-buildings.js、裏通りは js/data/town-streets.js の実データ。ここでは敷地の地面 (芝・赤土)・縁石・並木・庭木・塀・街灯・給油所を置く。
 実際の建物を出す区間 (Scenery.realBld) だけ。見た目だけで、道の形・制限速度・風には使わない */
const TOWN_LOOK=[
 // lawn: 芝の敷地の割合 / soil・dry・green: 赤土・枯れた芝・緑の芝 / kerb: 縁石の色 (0 = 縁石なし) / ave: 並木の種類と割合 / yard: 庭木の種類と割合 / fence: 塀の割合 / bush: 道沿いの低い木の茂みの濃さ / light: 街灯の間隔 m
 {name:"Katherine",     a:314.31, b:317.9, garden:[314.42,315.42], mix:1,   lawn:.62, soil:0x8a5a3e, dry:0x9d9560, green:0x74843f, kerb:0xa79a8a, ave:["mango",.35],  yard:["mango","street","palm"],     yd:.62, fence:.5,  light:50},
 {name:"Tennant Creek", a:984.7,  b:988.75,  lawn:.42, soil:0x9c5a3a, dry:0x9f8f5c, green:0x76843f, kerb:0x9c7f68, ave:["ghost",.62],  yard:["ghost","redgum","street"],    yd:.5,  fence:.62, light:55},
 {name:"Alice Springs", a:1490.4, b:1497.6,  lawn:.34, soil:0x9a5c3c, dry:0xada068, green:0x7a8746, kerb:0xaca092, bush:.14, ave:["redgum",.42], yard:["redgum","ghost","street"],   yd:.5,  fence:.6,  light:50},
 {name:"Coober Pedy",   a:2179.2, b:2182.2,  lawn:0,   soil:0xa46c48, dry:0xb09a68, green:0x8d8c62, kerb:0,        bush:.72, thick:2, ave:["redgum",.2], yard:["redgum","woodland"],        yd:.2,  fence:.18, light:70},
 {name:"Port Augusta",  a:2715.6, b:2723.0,  lawn:.4,  soil:0xa88a68, dry:0xb2a472, green:0x7d8a4a, kerb:0xb0a89a, bush:.4, ave:["redgum",.42],  yard:["redgum","street","redgum"],    yd:.4,  fence:.55, light:50},
];
/* 給油所: 実際の位置 (Overture の places / 2025 年の映像)。[km, 横 m, 屋根の帯, 柱の看板] */
const TOWN_SERVO=[
 [314.426,-22.5,0x2a5caa,0x2a5caa],
 [985.000,-34,0xc8202a,0xc8202a],[985.085,-34,0x1f7a3d,0x1f8a45],[987.225,33,0xc8202a,0xc8202a],
 [1494.762,-34,0x1f7a3d,0x1f8a45],[2717.755,-34,0xe0b020,0xc8202a],[2718.238,-34,0x1f7a3d,0x1f8a45],
];
/* Alice Springs の CS (Traeger Park): 建物の位置・大きさは実データ、色と形は 2025 年の映像。競技場の芝の範囲は推定。[km, 横 m] は ROUTE_BUILDINGS の値 (ここで描くので dataBuildings では飛ばす) */
const ALICE_CS={hall:[1495.987,-43.6,74.4,44.1,4.5],club:[1496.095,-20.2,46.1,18.6,3.1],stand:[1496.149,-21.5,31.7,26.6],oval:[1496.012,83,76,60],fence:[1495.93,1496.083,16.6]};
/* Port Augusta の CS (Central Oval): 競技場・コートの形は OSM (Overture 経由, ODbL)。座標は TOWN_STREETS と同じ平面 (東, 北 m)。体育館の位置は ROUTE_BUILDINGS、舗装の広場の範囲は推定、色は 2025 年の映像 */
const H01=k=>Math.abs(Math.sin(k*91.7+4.1)*43758.5)%1;
const PA_CS={km:2720.3, hall:[2720.126,-89.9,84.9,57.1,4.3],
 lawn:[[[1973,-1958],[1988,-1969],[2000,-1975],[2020,-1976],[2046,-1968],[2062,-1963],[2072,-1955],[2089,-1936],[2094,-1924],[2101,-1904],[2102,-1887],[2098,-1862],[2092,-1847],[2078,-1835],[2066,-1829],[2047,-1825],[2029,-1827],[2008,-1833],[1994,-1843],[1979,-1856],[1967,-1871],[1959,-1887],[1954,-1903],[1954,-1926],[1960,-1944]],[[1877,-1639],[1862,-1651],[1851,-1673],[1848,-1700],[1851,-1734],[1870,-1766],[1891,-1782],[1916,-1783],[1935,-1775],[1953,-1756],[1964,-1731],[1960,-1704],[1949,-1673],[1934,-1652],[1916,-1639],[1896,-1636]]],
 lot:[[2126,-1738],[2160,-1692],[2186,-1690],[2208,-1722],[2206,-1752],[2182,-1826],[2150,-1838],[2112,-1842],[2098,-1826],[2112,-1784]],
 court:[[2200,-1730,2.56],[2178,-1805,-2.15],[2184,-1741,2.56],[2181,-1702,2.56],[2140,-1750,2.56],[2134,-1786,2.56],[2153,-1815,2.56],[2156,-1771,-2.15],[2156,-1739,2.56],[2168,-1790,-2.15]],
 tennis:[[2118,-1604],[2111,-1640],[2103,-1602],[2097,-1639],[2089,-1601],[2083,-1637],[2074,-1599],[2125,-1642],[2139,-1644]], tennisA:-3.01};
/* CS の前後の林 (2025 年の映像): [始 km, 終 km, 密度]。町の外なので地面は変えず、道の両側の木だけ足す */
const CS_WOODS=[[319.6,324.2,.42]];
const Town={
own(km,off){ return [ALICE_CS.hall,ALICE_CS.club,[1496.149,-11.8],PA_CS.hall,[314.429,-19.7],[314.423,-33.1]].some(b=>Math.abs(km-b[0])<.0006&&Math.abs(off-b[1])<.2); },
oval(km,off){ const o=ALICE_CS.oval, u=(km-o[0])*1000/o[2], v=(off-o[1])/o[3]; return u*u+v*v; },   // 1 未満 = 競技場の芝の上
at(km){ for(const t of TOWN_LOOK) if(km>=t.a&&km<=t.b) return Scenery.realBld(km)? t : null; return null; },
near(km){ for(const t of TOWN_LOOK) if(km>=t.a-1.8&&km<=t.b+1.8) return Scenery.realBld(km)? t : null; return null; },
/* 敷地ごとの芝の濃さ 0〜1 (横 22 m くらいの区画でそろえ、境目は少しにじませる) */
green(t,km,off){ if(!t.lawn) return 0; if(t.name==="Alice Springs"&&this.oval(km,off)<1.06) return 1.5; const m=(km-t.a)*1000, sd=off<0?-1:1, a=Math.abs(off), lot=Math.floor(m/22+.12*vnoise(m*.2,a*.2)), row=a<17?0:1+Math.floor((a-17)/38);
 const h=hash2(lot*3.7+sd*11,row*5.3+t.lawn*100), wear=vnoise(m*.09+7,off*.09); return h<t.lawn? clamp(1.15-wear*.75-h,.25,1) : clamp((wear-.72)*1.6,0,.3); },
/* 地面の色: groundAttrs の結果を町の中の値に置きかえる */
ground(t,km,off,a){
 const d=Math.abs(off), out=km<t.a||km>t.b, k=out?clamp(1-Math.max(t.a-km,km-t.b)/.3,0,1):1; if(!k) return a;   // 町の前後 300 m で、外の地面の色へなじませる
 const g=out||d>420?0:this.green(t,km,off), w=vnoise(km*1000*.05,off*.05), T=this._t||(this._t=[new THREE.Color(),new THREE.Color()]);
 a.c.lerp(T[0].setHex(t.soil).convertSRGBToLinear(),k);
 T[0].setHex(t.dry).convertSRGBToLinear().lerp(T[1].setHex(t.green).convertSRGBToLinear(),clamp(g*1.15,0,1)); if(g===1.5) T[0].setHex(0x66803a).convertSRGBToLinear();
 const v=a.veg; v[0]+=(T[0].r-v[0])*k; v[1]+=(T[0].g-v[1])*k; v[2]+=(T[0].b-v[2])*k; v[3]+=((t.lawn?.16+.3*w+.62*g:d<60?.2+.45*w:.1+.15*w)-v[3])*k;
 a.misc=[a.misc[0]*(1-k),a.misc[1]*(1-k)+(t.lawn?0:.25)*k,a.misc[2]*(1-k)]; return a; },
/* 路肩: 舗装の端 → 溝 → 縁石 → 芝か赤土の帯。o: 舗装の端からの距離 */
kerbCols(sd,W,SH){ return [[0,0],[.32,0],[.34,1],[.5,1],[.54,2],[SH-W,2]].map(([o,t])=>({off:sd*(W+o),t:"tk"+t})); },
kerbAt(t,c,km,SH,mouth,hidden){
 const k=+c.t[2], d=Math.abs(c.off0), C=this._k||(this._k=new THREE.Color());
 if(P.mode==="race"&&RP_CS.some(q=>Math.abs(Route.vis(q.km)-Route.vis(km))<44)){ C.setHex(0x6a625c).convertSRGBToLinear(); return {y:-.05,c:C,veg:[C.r,C.g,C.b,0],misc:[0,0,0]}; }   // CS の敷地の中には縁石を通さない (敷地の舗装の下に隠す)
 if(hidden!=null||mouth) { C.setHex(0x6a625c).convertSRGBToLinear(); return {y:hidden??(d>=SH-.01?-.05:0),c:C,veg:[C.r,C.g,C.b,0],misc:[0,0,0]}; }
 if(k===2){ const a=Scenery.groundAttrs(biomeAt(km),c.off0,km,true,0); return {y:d>=SH-.01?-.05:.09,...a}; }
 C.setHex(t.kerb).convertSRGBToLinear().multiplyScalar(k?1:.62); return {y:k?.12:0,c:C,veg:[C.r,C.g,C.b,0],misc:[0,0,0]}; },
free(ctx,x,z,s,r=0){ const {view}=ctx, O=ctx.bOcc; if(O) for(const [a,b] of r?[[0,0],[r,0],[-r,0],[0,r],[0,-r]]:[[0,0]]) if(O.cells.has(Math.floor((x+a)/O.CS)+","+Math.floor((z+b)/O.CS))) return false;
 if(this.siteHit(view,x,z,s)) return false;
 return Scenery.roadClear(view,x,z,s)&&!Scenery.surfHit(ctx,x,z,Math.max(.6,r)); },
/* 曲がり角の内側: 道に沿った地面の帯は折り重ならないよう途中で切ってあるので、その穴を格子の地面で埋める (帯より少し低く、帯のある所では見えない) */
infill(ctx){
 const {view,s0,s1}=ctx, rural=!ctx.town, bio=rural?biomeAt((ctx.kmA+ctx.kmB)/2):null, t=ctx.town||{lawn:0,soil:bio.soil,dry:bio.veg,green:bio.veg}, LIM=rural?1/90:.9/140, P=view.road.pts, SEG=view.SEG, CH=s1-s0, turn={}, bend=k=>{ if(turn[k]==null){ turn[k]=false; for(let s=s0+k*CH;s<=s1+k*CH;s+=10){ const [a,b]=view.maxCurv(s,45); if(Math.max(a,b)>LIM){ turn[k]=true; break; } } } return turn[k]; };
 if(!bend(0)) return;
 let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9; const i0=Math.floor(s0/SEG), i1=Math.min(P.length-1,Math.ceil(s1/SEG)); for(let i=i0;i<=i1;i++){ x0=Math.min(x0,P[i].x); x1=Math.max(x1,P[i].x); z0=Math.min(z0,P[i].z); z1=Math.max(z1,P[i].z); }
 const G=9, X0=Math.floor((x0-130)/G)*G, Z0=Math.floor((z0-130)/G)*G, nx=Math.ceil((x1+130-X0)/G), nz=Math.ceil((z1+130-Z0)/G);
 const near=[]; for(let i=Math.max(0,i0-240);i<Math.min(P.length,i1+240);i+=3){ const q=P[i]; if(!q.deck&&(q.bh||0)<.5&&q.x>X0-60&&q.x<X0+nx*G+60&&q.z>Z0-60&&q.z<Z0+nz*G+60) near.push({x:q.x,z:q.z,y:q.y,r:Math.max(q.L||5,q.R||5)+3,k:Math.floor((i*SEG-s0)/CH),h:q.h,s:i*SEG}); }
 // 重ね塗りしない: 曲がり角のある区画どうしでは、道が一番近い区画だけがそのます目を受け持つ
 const mine=(x,z)=>{ let m=1e9, k=0; for(const q of near){ const d=(q.x-x)**2+(q.z-z)**2; if(d<m&&bend(q.k)){ m=d; k=q.k; } } return k===0&&m<190*190; };
 /* 町の外は地面に起伏があるので、帯が途中で切れている所 (曲がりの内側、半径の 7 割より奥) のます目だけ */
 const hole=(x,z)=>{ let m=1e9, n=null; for(const q of near){ const d=(q.x-x)**2+(q.z-z)**2; if(d<m){ m=d; n=q; } } if(!n) return false; const lat=(x-n.x)*Math.cos(n.h)+(z-n.z)*Math.sin(n.h), c=view.maxCurv(n.s,45)[lat<0?1:0]; return c>LIM&&Math.abs(lat)>.7/c-G; };
 const pos=[],uv=[],col=[],veg=[],misc=[],idx=[], C=new THREE.Color(), D=new THREE.Color(), E=new THREE.Color();
 for(let j=0;j<=nz;j++) for(let i=0;i<=nx;i++){ const x=X0+i*G, z=Z0+j*G; let w=0,y=0,m=1e9; for(const q of near){ const d2=(q.x-x)**2+(q.z-z)**2+9, k=1/(d2*d2); w+=k; y+=k*q.y; m=Math.min(m,d2); }
  y=Scenery.capY(near,x,y/w-.16,z,G*1.42)-.02; if(typeof Gulf!=="undefined"&&Gulf.on((ctx.kmA+ctx.kmB)/2)){ const v=Gulf.y(x,z,Math.sqrt(m)-20,-.18); if(v!=null) y=Math.min(y,Gulf.fr.y+v-.02); } pos.push(x,m<170*170?y:y-3,z); uv.push(x*.25,z*.25);
  const h=hash2(Math.floor(x/22)*3.1,Math.floor(z/38)*5.7), n=vnoise(x*.05,z*.05), g=t.lawn&&h<t.lawn?clamp(1.1-n*.6-h,.2,1):0;
  C.setHex(t.soil).convertSRGBToLinear(); D.setHex(t.dry).convertSRGBToLinear().lerp(E.setHex(t.green).convertSRGBToLinear(),g); col.push(C.r,C.g,C.b); veg.push(D.r,D.g,D.b,(t.lawn?.16+.3*n+.62*g:.1+.1*n)); misc.push(0,t.lawn?0:.25,0,1);
  if(i<nx&&j<nz&&mine(x+G/2,z+G/2)&&(!rural||hole(x+G/2,z+G/2))){ const a=j*(nx+1)+i; idx.push(a,a+nx+1,a+1,a+1,a+nx+1,a+nx+2); } }
 const o=new THREE.BufferGeometry(); for(const [k,v,n] of [["position",pos,3],["uv",uv,2],["color",col,3],["aVeg",veg,4],["aMisc",misc,4]]) o.setAttribute(k,new THREE.Float32BufferAttribute(v,n));
 o.setIndex(idx); o.computeVertexNormals(); const M=new THREE.Mesh(o,SceneMats.get("ground").mat); M.receiveShadow=true; M.matrixAutoUpdate=false; M.name="townInfill"; M.renderOrder=1;   // 道と本来の地面の後に描く (隠れる所を塗らない)
  ctx.grp.add(M);
},
/* 給油所の敷地 (木・塀を置かない) */
servoAt(km,off,pad=0){ return TOWN_SERVO.some(v=>Math.abs(km-v[0])*1000<26+pad&&Math.sign(off)===Math.sign(v[1])&&Math.abs(off)<Math.abs(v[1])+20); },
/* 本通りの中央分離帯: 低木・ヤシの植え込み、縁のロープの柵、両側へ腕を出した街灯 (Katherine Terrace) */
garden(ctx,t,H,low){
 if(!t.garden) return; const {view,bs,s0,s1}=ctx, S=Scenery, so=bs.get("solid");
 const med=s=>{ const km=view.kmOfS(s); if(km<t.garden[0]||km>t.garden[1]) return null; const p=view.roadPoint(s); return (p.m1||0)<4||S.mouthAt(view,s,0)||S.mouthAt(view,s+7,0)||S.mouthAt(view,s-7,0)? null : p; };
 const at=(p,o)=>[p.x+Math.cos(p.h)*o,p.z+Math.sin(p.h)*o], keep=[S._guard,S._bOcc]; S._guard=S._bOcc=null;   // 分離帯は「路面の中」と判定されるので、ここだけ外す
 for(let i=Math.ceil(s0/2.6);i*2.6<s1;i++){ const s=i*2.6, p=med(s); if(!p) continue; const m=Math.round(view.kmOfS(s)*1000/2.6), y=p.y+.12;
  for(let j=0;j<(low?2:4);j++){ if(H(m,j+71)>.86||vnoise(m*.07,j*.4)<.22) continue; const [x,z]=at(p,1.7+(p.m1-3.4)*H(m,j+73)), k=H(m,j+75);
   if(k<.07) PR.tree(bs,x,y-.1,z,"palm",.55+.3*H(m,j+77)); else if(k<.2) PR.tree(bs,x,y-.1,z,"mango",.5+.25*H(m,j+77)); else if(k<.23) this.bougain(bs,{x,y:y-.4,z,h:p.h},-.65); else { const r=.75+.7*H(m,j+77), c=[0x5d7040,0x6f7d48,0x4d6238,0x82804a][Math.floor(H(m,j+81)*4)]; for(let b=0;b<3;b++) PR._leaf(bs,M4(x+Math.cos(b*2.1+k*9)*r*.5,y+.25+.32*r*(b%2),z+Math.sin(b*2.1+k*9)*r*.5,r,r*.8,r,b*1.7+k*6,.2*b,0),linCol(c,.14)); } }
  if(!low&&(m&1)) for(const o of [.75,p.m1-.75]){ const [x,z]=at(p,o); so.add(tpl("cyl5"),M4(x,y-.05,z,.07,.75,.07),linCol(0x8a6f55)); so.add(tpl("boxC"),M4(x,y+.55,z,.035,.035,5.2,-p.h),linCol(0xb9a98a)); }
 }
 for(let i=Math.ceil(s0/45);i*45<s1;i++){ const p=med(i*45); if(!p) continue; const [x,z]=at(p,p.m1/2), c=Math.cos(p.h), n=Math.sin(p.h); PR.streetLight(bs,x,p.y+.1,z,c,n); PR.streetLight(bs,x,p.y+.1,z,-c,-n); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(x,z,.15); }
 [S._guard,S._bOcc]=keep; },
/* 本通りの店先の庇 (歩道の上): 道から 34 m 以内の建物の、道側の面に付ける */
verandas(ctx,t){
 const {view,bs,s0,s1,kmA,kmB}=ctx, S=Scenery, so=bs.get("solid"); if(kmB<t.garden[0]||kmA>t.garden[1]) return;
 let lo=0, hi=ROUTE_BUILDINGS.length; while(lo<hi){ const m=(lo+hi)>>1; if(ROUTE_BUILDINGS[m][0]<kmA) lo=m+1; else hi=m; }
 for(let i=lo;i<ROUTE_BUILDINGS.length&&ROUTE_BUILDINGS[i][0]<kmB;i++){ const [k,off,l,w,rel]=ROUTE_BUILDINGS[i]; if(k<t.garden[0]||k>t.garden[1]||off>0||off<-34||Math.min(l,w)<7||S.csZone(k,off)) continue;
  const e=Math.min(Math.abs(rel%(Math.PI/2)),Math.PI/2-Math.abs(rel%(Math.PI/2))); if(e>.25) continue; const across=Math.abs(rel-Math.PI/2)<.8, deep=across?l:w, wide=across?w:l, front=-off-deep/2, s=view.sOfKm(k); if(s<s0||s>=s1) continue;
  const p=view.roadPoint(s), edge=p.L+1.3, D=Math.min(3.4,front-edge); if(D<1.4) continue; const q=S.at(view,s,-(front-D/2)), h=hash2(k*977,off), col=[0xeeeae0,0xb9502f,0xd98a35,0x5b6d78,0x7b2f2c,0xd8d2c4][Math.floor(h*6)], ry=-p.h; if(!S.roadClear(view,q.x,q.z,s)) continue;
  so.add(tpl("boxC"),M4(q.x,q.y+3.05,q.z,D,.14,wide-.4,ry),linCol(0xc9cbc6)); const P=(o,u)=>[p.x-Math.cos(p.h)*o+Math.sin(p.h)*u,p.z-Math.sin(p.h)*o-Math.cos(p.h)*u];
  { const a=p.L+.7, w2=front-a, [x,z]=P(a+w2/2,0); so.add(tpl("box"),M4(x,p.y-.2,z,w2,.31,wide+1.5,ry),linCol(0xa39b90)); }   // 店の前の歩道
  { const [x,z]=P(front-D+.05,0); so.add(tpl("boxC"),M4(x,q.y+3.2,z,.08,.55,wide-.4,ry),linCol(col)); }
  const n=Math.max(2,Math.round(wide/4.2)); for(let j=0;j<=n;j++){ const [x,z]=P(front-D+.15,(j/n-.5)*(wide-.9)); so.add(tpl("cyl5"),M4(x,q.y-.1,z,.07,3.1,.07),linCol(h<.4?0x6d7f8c:0xe4e0d6)); }
  { const [x,z]=P(front-.06,0); so.add(tpl("box"),M4(x,q.y-.1,z,.16,3.1,wide-.5,ry),linCol([0xe9e2d2,0xd6c4a4,0xf0ede4,0xb8c2c6][Math.floor(h*37)%4]));   // 店の正面: 塗り壁・窓・扉
   const nw=Math.max(2,Math.round(wide/3.6)); for(let j=0;j<nw;j++){ const u=((j+.5)/nw-.5)*(wide-1.2), door=j===(nw>>1), [a,b]=P(front-.18,u); so.add(tpl("box"),M4(a,q.y+(door?0:.55),b,.12,door?2.4:1.75,door?1.7:Math.min(2.7,wide/nw-.7),ry),linCol(door?0x3b4a52:0x26343d)); } }
  if(h>.45){ const [x,z]=P(front-.12,0); so.add(tpl("boxC"),M4(x,q.y+4.1,z,.12,1,Math.min(8,wide*.6),ry),linCol(col)); } } },
/* 川の水面: 濁った緑に、浅い角度ほど空と岸の木が映る。さざ波は 2 方向の細かい波とゆっくりした風のむら */
waterMat(sea){   // sea: 海 (青緑。低い角度は対岸の明るい地平を映す)
 const m=new THREE.MeshPhongMaterial({color:new THREE.Color(sea?0x2f5f66:0x3a4229).convertSRGBToLinear(),specular:0x8c98a0,shininess:140});
 m.userData.org={value:new THREE.Vector2()};   // 海: 波の模様の原点 (2048 m ごとの継ぎ目が水面に出ないように)
 m.onBeforeCompile=sh=>{ sh.uniforms.uTime=WindU.uTime; sh.uniforms.uOrg=m.userData.org;
  sh.vertexShader="varying vec3 vRw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n vRw=(modelMatrix*vec4(position,1.)).xyz;");
  sh.fragmentShader="varying vec3 vRw;\nuniform float uTime;\nuniform vec2 uOrg;\nfloat rvH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }\nfloat rvN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(rvH(i),rvH(i+vec2(1,0)),f.x),mix(rvH(i+vec2(0,1)),rvH(i+vec2(1,1)),f.x),f.y); }\n"+sh.fragmentShader
   .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
   vec3 rvV=normalize(cameraPosition-vRw); float rvD=length(cameraPosition-vRw), rvA=${sea?"clamp(60./rvD,.10,1.)":"clamp(7./rvD,.006,.30)"};   /* 遠くほど波を均す (細かい格子に見えないように)。川は流れが静か */
   vec2 rvP=${sea?"vRw.xz-uOrg":"mod(vRw.xz,2048.)"}; float e=.18;
   #define RV(q) (rvN(mat2(.80,-.60,.60,.80)*(q)*1.7+vec2(uTime*.5,uTime*.21))*.5+rvN(mat2(.28,.96,-.96,.28)*(q)*.63-vec2(uTime*.22,uTime*.34))+rvN(mat2(.95,.31,-.31,.95)*(q)*3.9+vec2(-uTime*.6,uTime*.4))*.18)
   float r0=RV(rvP); vec3 rvW=normalize(vec3((r0-RV(rvP+vec2(e,0.)))*.5*rvA/e,1.,(r0-RV(rvP+vec2(0.,e)))*.5*rvA/e));
   normal=normalize((viewMatrix*vec4(rvW,0.)).xyz);
   float rvF=.04+.96*pow(1.-clamp(dot(rvV,rvW),0.,1.),5.); vec3 rvR=reflect(-rvV,rvW);`)
   .replace("gl_FragColor = vec4( outgoingLight, diffuseColor.a );",`float rvT=${sea?"smoothstep(.10,.30,rvR.y+.09*(rvN(rvP*.11)-.5))":"smoothstep(.05,.46,rvR.y+.16*(rvN(rvP*vec2(.05,.11))-.5)+.05*(rvN(rvP*.9+uTime*.1)-.5))"};   // 低い角度は岸の林、上は空
   vec3 rvS=mix(${sea?"vec3(.34,.44,.52)":"vec3(.045,.06,.028)"},mix(vec3(.55,.68,.80),vec3(.16,.34,.66),clamp(rvR.y*1.3,0.,1.)),rvT)*clamp(length(outgoingLight)*9.,.05,1.);
   outgoingLight=mix(outgoingLight*(.8+.4*rvN(rvP*.045+uTime*.01)),rvS,clamp(rvF*1.35,0.,.9));
   gl_FragColor=vec4(outgoingLight,diffuseColor.a);`); };
 m.customProgramCacheKey=()=>"rv"+(sea?1:0); return m; },
/* 川の橋: 岸の林・水面・コンクリートの橋脚・左側の歩道と街灯。地面は OsmRoute.waterAt の深さで下げてある */
river(ctx,r){
 const {view,bs}=ctx, S=Scenery, B=bs.get("solid"), low=GFX.key()==="low", sa=Math.max(view.sOfKm(r.k0),ctx.s0), sb=Math.min(view.sOfKm(r.k1),ctx.s1); if(sb-sa<1) return;
 const wa=Math.max(view.sOfKm(r.w[0]),ctx.s0), wb=Math.min(view.sOfKm(r.w[1]),ctx.s1), H=(a,b)=>hash2(a*1.71+3,b*2.37);
 if(wb-wa>1){ const pos=[], idx=[], A=view.sOfKm(r.w[0]), Bk=view.sOfKm(r.w[1]), NX=48, NS=4;   // 岸の線は場所ごとに ±7 m ゆらす。チャンクの境では切る
  for(let i=0;i<=NX;i++){ const o=-300+600*i/NX, e0=A+14*(vnoise(o*.031,3.7)-.5), e1=Bk+14*(vnoise(o*.027,9.1)-.5), f0=ctx.s0>A?wa:e0, f1=ctx.s1<Bk?wb:e1; for(let j=0;j<=NS;j++){ const q=view.roadPoint(clamp(f0+(f1-f0)*j/NS,0,view.road.builtS-1)); pos.push(q.x+Math.cos(q.h)*o,q.y-r.depth+.35,q.z+Math.sin(q.h)*o); if(i<NX&&j<NS){ const v=i*(NS+1)+j; idx.push(v,v+1,v+NS+1,v+1,v+NS+2,v+NS+1); } } }
  S.upWind(pos,idx); const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals(); if(!this._rvMat) this._rvMat=this.waterMat(); const m=new THREE.Mesh(g,this._rvMat); m.matrixAutoUpdate=false; m.name="riverWater"; ctx.grp.add(m); }
 for(let s=Math.ceil(sa/28)*28;s<sb;s+=28){ const q=view.roadPoint(s), c=(q.R-q.L)/2, wd=q.wd||0; if(wd<2.5) continue; const bot=q.y-wd-1.4, top=q.y-1.5;
  for(const o of [-3,3]) B.add(tpl("box"),M4(q.x+Math.cos(q.h)*(c+o),bot,q.z+Math.sin(q.h)*(c+o),1.5,top-bot,1.1,-q.h),linCol(0xa39a8c)); B.add(tpl("box"),M4(q.x+Math.cos(q.h)*(c-1),top-.7,q.z+Math.sin(q.h)*(c-1),13,.8,1.4,-q.h),linCol(0xa39a8c)); }
 for(let s=sa;s<sb;s+=5){ const e=Math.min(5,sb-s), q=view.roadPoint(s+e/2), c=(q.R-q.L)/2, nx=Math.cos(q.h), nz=Math.sin(q.h), at=o=>[q.x+nx*o,q.z+nz*o], add=(o,y,w,h,c2)=>{ const [x,z]=at(o); B.add(tpl("boxC"),M4(x,q.y+y,z,w,h,e+.1,-q.h),linCol(c2)); };
  add(c,-.55,q.L+q.R+3.4,.9,0xb4aa9b); add(-q.L-.84,-.04,1.62,.1,0x5b5752); add(q.R+.84,-.04,1.62,.1,0x5b5752);   // 白線の外も舗装
  add(-q.L-3.1,-.05,2.7,.24,0xa8795f); for(const y of [.5,1.05]) add(-q.L-4.4,y,.06,.06,0xc6c9c8); const [x,z]=at(-q.L-4.4); B.add(tpl("cyl5"),M4(x,q.y,z,.05,1.08,.05),linCol(0xc6c9c8)); }
 for(let s=Math.ceil(sa/40)*40;s<sb;s+=40){ const q=view.roadPoint(s), o=-q.L-4.5; PR.streetLight(bs,q.x+Math.cos(q.h)*o,q.y,q.z+Math.sin(q.h)*o,Math.cos(q.h),Math.sin(q.h)); }
 // 岸の林: 谷の斜面を埋める。水の上と橋のすぐ脇は空ける
 PR.watered=true; const G=low?15:10; for(let i=Math.ceil(sa/G);i*G<sb;i++) for(const sd of [-1,1]) for(let j=0;j<(low?5:9);j++){ const s=i*G+(H(i,j*sd)-.5)*G, km=view.kmOfS(s); if(s<ctx.s0||s>=ctx.s1||km>r.w[0]-.006&&km<r.w[1]+.006||H(i+j*17,sd+5)>.86) continue;
  const off=sd*(18+j*(low?20:13)+9*H(i,j*3+sd)), q=S.at(view,s,off); if(!Number.isFinite(q.y)||!S.roadClear(view,q.x,q.z,s)) continue; PR.tree(bs,q.x,q.y-.2,q.z,H(i,j+sd*9)<.5?"street":"redgum",.75+.45*H(i+j,sd),j>1?1:0); }
 PR.watered=false; },
/* Katherine の CS (計量所): 本線から離れた台形の舗装の広場と、その奥の白い大屋根・小さな詰所 (2025 年の航空写真の配置。寸法は推定) */
weigh(ctx,sc){
 const {view,bs}=ctx, S=Scenery, so=bs.get("solid"), p=view.roadPoint(sc), f=[Math.sin(p.h),-Math.cos(p.h)], r=[Math.cos(p.h),Math.sin(p.h)], W=(u,o)=>[p.x+f[0]*u+r[0]*o,p.z+f[1]*u+r[1]*o], NU=30, NV=10, pos=[], uv=[], col=[], idx=[], C=new THREE.Color(0x8b8177).convertSRGBToLinear();
 for(let i=0;i<=NU;i++) for(let j=0;j<=NV;j++){ const v=j/NV, e=v*v*.4+v*.6, a=-108+26*e, b=112-42*e, u=a+(b-a)*i/NU, [x,z]=W(u,-4-84*v), y=view.roadPoint(clamp(sc+u,0,view.road.builtS-1)).y; pos.push(x,y+.004-.03*(v<.08?1:0),z); uv.push(x*.25,z*.25); const n=.88+.2*vnoise(x*.05,z*.05); col.push(C.r*n,C.g*n,C.b*n); if(i<NU&&j<NV){ const q=i*(NV+1)+j; idx.push(q,q+1,q+NV+1,q+1,q+NV+2,q+NV+1); } }
 S.upWind(pos,idx); const g=new THREE.BufferGeometry(); for(const [k,v,n] of [["position",pos,3],["uv",uv,2],["color",col,3]]) g.setAttribute(k,new THREE.Float32BufferAttribute(v,n)); g.setIndex(idx); g.computeVertexNormals();
 if(!S._padMat) S._padMat=new THREE.MeshLambertMaterial({vertexColors:true,map:detailTex(),polygonOffset:true,polygonOffsetFactor:-1}); const m=new THREE.Mesh(g,S._padMat); m.receiveShadow=true; m.matrixAutoUpdate=false; m.name="weighPad"; ctx.grp.add(m);
 const ry=-p.h, col0=typeof Collide!=="undefined"&&Collide.owner!=null;
 { const [x,z]=W(6,-46); so.add(tpl("box"),M4(x,p.y,z,14,.12,40,ry),linCol(0x9a958c)); for(let k=0;k<=5;k++) for(const sd of [-1,1]){ const [a,b]=W(-13.5+k*7.8,-46+sd*6.6); so.add(tpl("box"),M4(a,p.y,b,.3,5.6,.3,ry),linCol(0x8f9496)); if(col0&&Collide.circle) Collide.circle(a,b,.3); }
  bs.get("corr").add(tpl("gable"),M4(x,p.y+5.6,z,15,1.5,41,ry),linCol(0xf1f2ef),6); }
 for(const [u,o,l,w,h,c] of [[-16,-29,14,7,3,0xb9a98f],[4,-23,9,6,2.9,0xe2ded2]]){ const [x,z]=W(u,o); bs.get("renderWall").add(boxMetric(w,h,l,2,2),M4(x,p.y-.1,z,1,1,1,ry),linCol(c,.02)); bs.get("corr").add(tpl("gable"),M4(x,p.y+h-.1,z,w+1.4,.9,l+1.4,ry),linCol(0x9b9f9e),6); if(col0) Collide.box(x,z,p.h,l,w); } },
woods(ctx){
 const W=CS_WOODS.find(w=>ctx.kmB>w[0]&&ctx.kmA<w[1]); if(!W) return;
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER, low=GFX.key()==="low", S=Scenery, H=(a,b)=>hash2(a*1.37+W[0],b*2.11);
 for(const sd of [-1,1]) for(let i=Math.ceil(s0/7);i*7<s1;i++){ const km=view.kmOfS(i*7), m=Math.round(km*1000/7); if(km<W[0]||km>W[1]) continue;
  for(let j=0;j<(low?2:4);j++){ const e=sd*5+j*17; if(H(m,e)>W[2]*(vnoise(m*.09,sd*7+j)>.35?1.2:.4)) continue;
   const s=i*7+(H(m,e+1)-.5)*6, off=sd*(SH+11+j*9+8*H(m,e+2)); if(s<s0||s>=s1||S.csZone(km,off)||S.pavedSite(view,s,off)||S.waterSite(view,s,off)||S.brNear(view,s,3,sd)) continue;
   const q=S.capAt(ctx,S.at(view,s,off)); if(q.blocked||!Number.isFinite(q.y)||!this.free(ctx,q.x,q.z,s,1.6)) continue;
   if(H(m,e+3)<.25) PR.mulga(bs,q.x,q.y-.05,q.z,.7+.5*H(m,e+4),1); else PR.tree(bs,q.x,q.y-.1,q.z,"woodland",.6+.5*H(m,e+4),j?1:0); } }
},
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
   const w=vnoise(m*.045,sd*13+t.a); if(w<1-t.bush) continue;
   for(let j=0;j<(low?1:t.thick||1);j++){ const e=sd+j*61; if(H(m,e+31)>.62+.36*t.bush) continue;   // thick: 奥へ何列も重ねて、向こうが透けない茂みにする
    const q=spot(i*4.5+(H(m,e+33)-.5)*3,sd*(SH+8+j*6.5+(t.thick?6:17)*H(m,e+37)),1.1); if(!q) continue;
    if(H(m,e+41)<.22) PR.tree(bs,q.x,q.y-.1,q.z,"redgum",.42+.2*H(m,e+43),1); else PR.mulga(bs,q.x,q.y-.05,q.z,(t.thick?1.15:.8)+.5*H(m,e+47),j||H(m,e+49)>=.35?1:0); } }
  if(!low) this.fences(ctx,sd,H,spot);
  if(sd>0) this.garden(ctx,tM,H,low);
  // 街灯 (両側に交互)
  for(let i=Math.ceil(s0/10);i*10<s1;i++){ const km=view.kmOfS(i*10), t=this.at(km); if(!t||t.garden&&km>t.garden[0]&&km<t.garden[1]) continue; const m=Math.round(km*1000/10), n=Math.round(t.light/10); if((m+(sd>0?n>>1:0))%n) continue;
   const q=spot(i*10,sd*(SH+.6),0); if(!q) continue; PR.streetLight(bs,q.x,q.y,q.z,-sd*q.nx,-sd*q.nz); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,.15); }
 }
 for(const v of TOWN_SERVO){ const s=view.sOfKm(v[0]); if(s>=s0&&s<s1&&this.at(v[0])) this.servo(ctx,s,v); }
 this.aliceCS(ctx); this.paCS(ctx); if(tM.garden) this.verandas(ctx,tM);
 PR.watered=false;
},
/* 木を置かない所か (世界の座標で見る): Alice Springs の体育館・競技場、Port Augusta の競技場・広場、町の大きな建物。
   曲がり角の前後では、別の区間に属する建物の上にも木が立っていたので、近くの区間の建物もまとめて見る */
siteHit(view,x,z,s){
 if(this.aliceHit(view,x,z,s)) return true; const key=Math.floor(s/200), B=view.road.builtS; let c=this._st;
 if(!c||c.r!==view.road||c.k!==key||c.b!==B){ c=this._st={r:view.road,k:key,b:B,box:[],poly:[]}; const km=view.kmOfS(s);
  if(this.near(km)&&typeof ROUTE_BUILDINGS!=="undefined"){ let lo=0, hi=ROUTE_BUILDINGS.length; while(lo<hi){ const m=(lo+hi)>>1; if(ROUTE_BUILDINGS[m][0]<km-.45) lo=m+1; else hi=m; }
   for(let i=lo;i<ROUTE_BUILDINGS.length&&ROUTE_BUILDINGS[i][0]<km+.45;i++){ const [k,off,l,w,rel]=ROUTE_BUILDINGS[i]; if(l*w<220||Math.abs(off)>260) continue; const sk=view.sOfKm(k); if(sk<0||sk>=B) continue;
    const q=Scenery.at(view,sk,off), a=Math.PI/2-q.h-rel; c.box.push([q.x,q.z,Math.cos(a),Math.sin(a),l/2+1,w/2+1]); }
   if(Math.abs(km-2720.1)<.6){ const W=this.paFrame(view); if(W) for(const P of [...PA_CS.lawn,PA_CS.lot]) c.poly.push(P.map(p=>W(...p))); } } }
 for(const [bx,bz,co,sn,a,b] of c.box){ const dx=x-bx, dz=z-bz; if(Math.abs(dx*co-dz*sn)<a&&Math.abs(dx*sn+dz*co)<b) return true; }
 for(const P of c.poly){ let t=false; for(let i=0,j=P.length-1;i<P.length;j=i++) if((P[i][1]>z)!==(P[j][1]>z)&&x<(P[j][0]-P[i][0])*(z-P[i][1])/(P[j][1]-P[i][1])+P[i][0]) t=!t; if(t) return true; }
 return false; },
/* (東, 北) → 世界の座標。まっすぐな 2720.3 km の道の位置と向きで合わせる */
paFrame(view){
 const T=typeof TOWN_STREETS!=="undefined"&&TOWN_STREETS.find(t=>t.name==="Port Augusta"), n=T&&T.node.find(q=>Math.abs(q[0]-PA_CS.km)<.001), s=view.sOfKm(PA_CS.km); if(!n||s>=view.road.builtS-1) return null;
 const p=view.roadPoint(s), h=p.h-n[3], c=Math.cos(h), k=Math.sin(h); return (e,v)=>{ const x=e-n[1], y=v-n[2]; return [p.x+x*c+y*k,p.z-(y*c-x*k)]; }; },
paCS(ctx){
 const {view,bs,s0,s1,kmA,kmB}=ctx, A=PA_CS, S=Scenery, so=bs.get("solid"), low=GFX.key()==="low"; if(kmB<2719.9||kmA>2720.5||!S.realBld(A.km)) return;
 // 体育館: 黄土色の壁・白い上部・黒いよろい戸・銀色の煙突
 let s=view.sOfKm(A.hall[0]);
 if(s>=s0&&s<s1){ const [,off,l,w,h]=A.hall, q=S.capAt(ctx,S.at(view,s,off)), b=ROUTE_BUILDINGS.find(v=>v[0]===A.hall[0]&&v[1]===off), ry=Math.PI/2-q.h-(b?b[4]:0), c=Math.cos(ry), n=Math.sin(ry), L=(u,v)=>[q.x+u*c+v*n,q.z-u*n+v*c];
  bs.get("renderWall").add(boxMetric(l,3.4,w,2,2),M4(q.x,q.y-.6,q.z,1,1,1,ry),linCol(0xc9a780,.02)); bs.get("renderWall").add(boxMetric(l+.05,1.9,w+.05,2,2),M4(q.x,q.y+2.8,q.z,1,1,1,ry),linCol(0xece6d8,.02));
  bs.get("corr").add(tpl("gable"),M4(q.x,q.y+4.7,q.z,w+2,2.4,l+2,ry+Math.PI/2),linCol(0xc9cbc6,.02),6);
  for(const sd of [-1,1]) for(let u=-l/2+5;u<l/2-3;u+=7){ const [x,z]=L(u,sd*(w/2+.05)); so.add(tpl("box"),M4(x,q.y+.3,z,4.6,2.3,.12,ry),linCol(0x3a3634)); }
  for(const u of [-20,-17.6,-9]){ const [x,z]=L(u,-w/2-1.1); so.add(tpl("cyl8"),M4(x,q.y,z,.42,u===-9?8.2:9.6,.42),linCol(0xc4c8ca)); }
  if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.box(q.x,q.z,Math.PI/2-ry,l,w); }
 s=view.sOfKm(A.km); if(!(s>=s0&&s<s1)) return; const W=this.paFrame(view); if(!W) return;   // 競技場・広場は 1 つの区画がまとめて描く
 const iJ=Math.floor(view.sOfKm(2720.12)/view.SEG), Y=(x,z)=>S.groundAbs(view,x,z,iJ,Math.ceil(520/view.SEG))??view.roadPoint(s).y;
 const YL=(x,z)=>{ let d=1e9, y=0; for(let i=Math.max(0,iJ-40);i<Math.min(view.road.pts.length,iJ+40);i++){ const p=view.road.pts[i], e=(p.x-x)**2+(p.z-z)**2; if(e<d){ d=e; y=p.y; } } const g=Y(x,z), k=clamp((Math.sqrt(d)-14)/30,0,1); return Math.max(g,(y-.09)*(1-k)+g*k); };   // 広場: 道のそばは路面の高さ、離れるほど地面
 const mesh=(P,NR,mat,lift,col,name,Y0=Y)=>{ const cx=P.reduce((a,p)=>a+p[0],0)/P.length, cy=P.reduce((a,p)=>a+p[1],0)/P.length, n=P.length, pos=[],uv=[],cl=[],vg=[],ms=[],idx=[];
  for(let r=0;r<=NR;r++) for(let i=0;i<n;i++){ const f=r/NR, [x,z]=W(cx+(P[i][0]-cx)*f,cy+(P[i][1]-cy)*f); pos.push(x,Y0(x,z)+lift,z); uv.push(x*.25,z*.25); cl.push(col[0].r,col[0].g,col[0].b); vg.push(col[1].r,col[1].g,col[1].b,.55+.3*vnoise(x*.04,z*.04)); ms.push(0,0,0); if(r<NR){ const j=(i+1)%n, a=r*n; idx.push(a+i,a+j,a+n+i,a+j,a+n+j,a+n+i); } }
  const q=i=>[pos[i*3],pos[i*3+2]], a=q((NR-1)*n), b=q((NR-1)*n+1), c=q(NR*n); if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0) for(let i=0;i<idx.length;i+=3){ const t=idx[i+1]; idx[i+1]=idx[i+2]; idx[i+2]=t; }
  const g=new THREE.BufferGeometry(); for(const [k,v,m] of [["position",pos,3],["uv",uv,2],["color",cl,3],["aVeg",vg,4],["aMisc",ms,3]]) g.setAttribute(k,new THREE.Float32BufferAttribute(v,m)); g.setIndex(idx); g.computeVertexNormals();
  const m=new THREE.Mesh(g,mat); m.receiveShadow=true; m.matrixAutoUpdate=false; m.name=name; ctx.grp.add(m); };
 const LC=h=>new THREE.Color(h).convertSRGBToLinear(), gm=SceneMats.get("ground").mat;
 for(const P of A.lawn) mesh(P,8,gm,.09,[LC(0x5d7c35),LC(0x7a8f48)],"paLawn");
 if(!S._padMat) S._padMat=new THREE.MeshLambertMaterial({vertexColors:true,map:detailTex(),polygonOffset:true,polygonOffsetFactor:-1});
 mesh(A.lot,16,S._padMat,.03,[LC(0x7d706a),LC(0x7d706a)],"paLot",YL);
 const bar=(e,v,a,len,wid,h,col,y=.05)=>{ const [x,z]=W(e,v), [x2,z2]=W(e+Math.sin(a),v+Math.cos(a)); so.add(tpl("box"),M4(x,Y(x,z)+y,z,wid,h,len,Math.atan2(x2-x,z2-z)),linCol(col)); }, clear=(e,v,r)=>{ const [x,z]=W(e,v); return S.roadClear(view,x,z,s)&&!S.surfHit(ctx,x,z,r)&&!S.mainHit(view,x,z,r); };
 const rect=(e,v,a,l,w,col)=>{ const c=Math.cos(a), n=Math.sin(a); if(![[0,0],[l/2,0],[-l/2,0],[l/2,w/2],[-l/2,w/2],[l/2,-w/2],[-l/2,-w/2]].every(([p,q])=>clear(e+n*p+c*q,v+c*p-n*q,1))) return; for(const sd of [-1,1]){ bar(e+c*w/2*sd,v-n*w/2*sd,a,l,.12,.02,col); bar(e+n*l/2*sd,v+c*l/2*sd,a+Math.PI/2,w,.12,.02,col); } bar(e,v,a+Math.PI/2,w,.12,.02,col); };
 for(const [e,v,a] of A.court) rect(e,v,a,29,14,0xe8e6de);
 for(const [e,v] of A.tennis){ if(!clear(e,v,10)) continue; bar(e,v,A.tennisA,34,16.2,.05,0x3f6b58,.04); bar(e,v,A.tennisA,24,11,.02,0x4b7f9a,.1); bar(e,v,A.tennisA+Math.PI/2,12.4,.06,1,0xe8e8e4,.1); rect(e,v,A.tennisA,24,11,0xf0f0ea); }
 // 競技場の縁の車止めの柱・白黒のスコアボード・照明塔
 const O=A.lawn[0]; for(let i=0;i<O.length;i++){ const p=O[i], q=O[(i+1)%O.length], d=Math.hypot(q[0]-p[0],q[1]-p[1]), n=Math.round(d/(low?5:2.5)); for(let k=0;k<n;k++){ const e=p[0]+(q[0]-p[0])*k/n, v=p[1]+(q[1]-p[1])*k/n, ox=e-2028, oy=v+1900, r=1+2.2/Math.hypot(ox,oy); if(clear(2028+ox*r,-1900+oy*r,.3)) bar(2028+ox*r,-1900+oy*r,0,.2,.2,1.05,0x3c4440,-.05); } }
 { const a=Math.atan2(2110-2028,-1868+1900), e=2107, v=-1869; for(const u of [-3,3]) bar(e+Math.cos(a)*u,v-Math.sin(a)*u,a,.35,.35,4,0x2b2d2f,-.1); for(let k=0;k<7;k++) bar(e+Math.cos(a)*(k-3)*1.55,v-Math.sin(a)*(k-3)*1.55,a,.3,1.56,5.2,k&1?0x23252a:0xf1f1ec,3.4); }
 for(const [e,v] of [[1962,-1848],[2100,-1830],[2108,-1948],[1950,-1956],[2146,-1836],[2204,-1764]]){ const [x,z]=W(e,v), y=Y(x,z), t=e>2120?14:27; if(!clear(e,v,.6)) continue; so.add(tpl("cyl8"),M4(x,y-.3,z,t>20?.32:.16,t,.32),linCol(0xb9bcbd)); for(let r=0;r<(t>20?2:1);r++) for(let u=-2;u<=2;u++) so.add(tpl("box"),M4(x+u*(t>20?1.1:.5),y+t-1.2+r*1.1,z,t>20?.8:.45,.7,.3),linCol(0xdde1e2)); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(x,z,.4); }
 // 広場の駐車
 for(let k=0;k<11;k++){ const e=2118+k*5.6, v=-1833+k*.9, [x,z]=W(e,v); if(H01(k)<.25||!clear(e,v,3)) continue; const [x2,z2]=W(e+.1,v+1); PR.car(bs,x,Y(x,z)+.04,z,Math.atan2(x2-x,z2-z),k%4===1,[0xeeeae4,0xa5a5a5,0x354555,0xf4f3ed,0x792921][k%5]); }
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
