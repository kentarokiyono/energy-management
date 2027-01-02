"use strict";
const view_SH=()=>View.SHOULDER, view_W=()=>View.ROAD_W;
/* Emerald Springs の実際の駐車帯 (見た目と路面だけ。ゲームの交代は左の路肩のまま): 道の右 15 m の側道 (Overture transportation, km 191.59〜191.95) と店の前庭 */
const DC_PARK={km0:191.585, km1:191.951, shop0:191.69, shop1:191.80};
/* ============ チャンク単位の地形・道路・景観生成 ============
 視覚空間の距離 s[m] と実距離 km の対応: km = 現在km + (s - View.s) * timeScale / 1000 */
const TERRAIN_OFFS=[0,3.5,7,12,18,26,38,55,80,115,165,235,330,460,640,900];
/* 途中の町 (js/render/town.js): 道が曲がって戻る所で、ほかの区間の道より下へ削る範囲 (頂点の間隔で決まる) を狭くするため細かく */
const TOWN_OFFS=[0,3.5,7,12,18,26,38,52,68,85,102,120,140,160,180,200,220,240,270,310,360,430,520,640,900];
const SKIRT_OFF=1500;
const _sc=new THREE.Color(), _sv=new THREE.Color();
// OSM の実寸区間のうち沿道の建物データが欠けた町。画像から推定した街並みの種類。
function highwayStreet(km){
 if(typeof OsmRoute==="undefined") return null;
 const t=OsmRoute.townAt(km);
 if(!t) return null;
 switch(t.name){
 case "Katherine": return "tropical";
 case "Tennant Creek": return "veranda";
 case "Alice Springs": return Math.abs(km-1496)<3?"ochre":null;
 case "Coober Pedy": return "opal";
 default: return null;
 }
}
/* 骨材の色で赤みのある舗装の区間 (2025 年の映像): [始 km, 終 km, r, g, b] */
const ROAD_SEAL=[[314.32,315.6,.98,.85,.77],[15,330,.99,.91,.90],[2181.0,2235,1,.80,.76],[2380,2719.7,.95,.80,.75]];
const Scenery={
kmOfS(view,s){ return view.kmOfS(s); },
/* 横オフセットを道路断面に合わせる: ±ROAD_W 以遠は左端 L / 右端 R からの距離として扱う */
warpOff(p,off){ const W=5; if(off<=-W+0.01) return off-((p.L||W)-W); if(off>=W-0.01) return off+((p.R||W)-W); return off; },
/* 走行可能な舗装敷地 (CS構内・ドライバー交代の駐車帯・ゴール) → {y} */
/* 橋の下の川・海 (建物・電柱を置かない範囲) */
waterSite(view,s,lat){ const km=view.kmOfS(s); if(typeof Gulf!=="undefined"&&Gulf.on(km)&&Math.abs(lat)>view.SHOULDER+8){ const p=view.roadPoint(clamp(s,0,view.road.builtS-.01)), o=this.warpOff(p,lat); return Gulf.wet(p.x+Math.cos(p.h)*o,p.z+Math.sin(p.h)*o); } return Math.abs(lat)<190&&Route.real(km)&&[-0.015,0,0.015].some(d=>OsmRoute.waterAt(km+d)); },
/* CS の会場のまわり (テント・駐車・ロードハウスを置く所) には町の家を建てない */
csZone(km,lat){ { const c=RP_CS[0]; if(Math.abs(km-c.km)<.125&&lat<0&&lat>-98&&Route.real(km)) return true; }   /* Katherine: 計量所の舗装の広場 */
 if(typeof RP_FINISH_PARK!=="undefined"&&km>RP_FINISH_PARK.turnNote+0.01&&Math.abs(lat)<30) return true;   /* 公園 (ゴール) の構内路のまわり。外側は実際の建物 (ピット・スタンド・町) */
 for(const c of RP_CS){ const osm=OsmRoute.townAt(c.km); if(Math.abs(km-c.km)<(osm?0.07:0.2)&&Math.abs(lat)<(osm?32:62)) return true;
  if((c.site==="park"||c.site==="oval")&&Math.abs(km-c.km)<0.1&&lat>0&&lat<92) return true; }   /* 芝のオーバルの上にも建てない */
 return false; },
pavedSite(view,s,lat){
 const km=view.kmOfS(s);
 for(const c of RP_CS){ const osm=OsmRoute.townAt(c.km); if(Math.abs(km-c.km)<(osm?0.045:0.16)&&Math.abs(lat)<(osm?14:24)) return {y:0.02,cs:c}; }
 const dc=RP_RULES.driverChange;
 if(km>dc.km-0.03&&km<dc.km+dc.len+0.03&&lat<-view.ROAD_W+0.5&&lat>-view.ROAD_W-16) return {y:0.02,dc:true};
 if(km>DC_PARK.km0-0.02&&km<DC_PARK.km1+0.02&&lat>view.ROAD_W-0.5&&lat<view.ROAD_W+18) return {y:0.02,dcPark:true};
 if(km>RP_FINISH.km-0.12&&Math.abs(lat)<40) return {y:0.02,finish:true};
 return null;
},
/* 塩湖: 道路側の縁はゆるく波打ち、両端は丸く (端の 3.5 km で道路から遠ざかる)。縁より外 (道路から遠い側) が塩湖 */
salt(km,off){ const a=Math.abs(off); if(a<110) return false;
 for(const f of FEATURES){ if(f.id!=="salt_lake"||km<f.km0||km>=f.km1||Math.sign(off)!==f.side) continue;
  const x=Math.abs(km-(f.km0+f.km1)/2)*1000, L=(f.km1-f.km0)*500, R=Math.min(3500,L), q=Math.max(0,(x-(L-R))/R);
  if(q>=1) return false;
  const edge=110+18*(1+Math.sin(km*1.9))+10*(1+Math.sin(km*6.1+1.3))+R*1.2*(1-Math.sqrt(1-q*q));
  return a>edge; }
 return false; },
/* ラウンドアバウトの中心と環道の内外の半径。画面の本線は曲がりをなめらかにした線なので、環道を進む区間の本線が環道の中央 (半径 R) に乗るよう中心を 3 m まで動かす。外側は、本線の中央から 2.4 m 左を走る車が収まる幅 */
rabGeo(view,t,r){
 const k0=r.ks[0][0], k1=r.ks[0][1], sE=view.sOfKm(k1)+5; if(sE>=view.road.builtS-1) view.ensureRoad(sE+5);
 const P0=view.roadPoint(view.sOfKm(k0)), off=P0.h-OsmRoute.H(t,k0), a0=r.b+off, x0=P0.x+Math.sin(a0)*r.d, z0=P0.z-Math.cos(a0)*r.d, q=[]; let x=x0, z=z0;
 for(let i=1;i<12;i++) q.push(view.roadPoint(view.sOfKm(k0+(k1-k0)*i/12)));
 for(let it=0;it<8;it++){ let a=.5,b=0,c=.5,u=(x0-x)*.5,v=(z0-z)*.5; for(const p of q){ const dx=x-p.x, dz=z-p.z, d=Math.hypot(dx,dz)||1, e=r.R-d, gx=dx/d, gz=dz/d; a+=gx*gx; b+=gx*gz; c+=gz*gz; u+=gx*e; v+=gz*e; } const D=a*c-b*b; x+=(u*c-v*b)/D; z+=(a*v-b*u)/D; }
 const m=Math.hypot(x-x0,z-z0); if(m>3){ x=x0+(x-x0)*3/m; z=z0+(z-z0)*3/m; }
 return {P0,off,C:{x,z},rIn:r.R-r.hw,rOut:r.R+Math.max(r.hw,3.8)}; },
/* ラウンドアバウトの円 (世界座標の中心・外半径)。本線の縁石・歩道・分離帯をその中で下げる */
rabDiscs(view){
 const br=view.branches; if(br._rabD&&br._rabD.n===view.road.pts.length) return br._rabD.list;
 const list=[];
 if(P.mode==="race") for(const t of OsmRoute.towns) for(const r of t.rabs||[]){ const k0=r.ks[0][0]; if(!Route.real(k0)) continue;
  const s=view.sOfKm(k0); if(s>=view.road.builtS-1||s<0) continue;
  const g=this.rabGeo(view,t,r); list.push({x:g.C.x, z:g.C.z, r:g.rOut+2.2}); }
 br._rabD={n:view.road.pts.length,list}; return list;
},
inRab(view,x,z){ if(x==null) return false; for(const d of this.rabDiscs(view)){ const dx=x-d.x, dz=z-d.z; if(dx*dx+dz*dz<d.r*d.r) return true; } return false; },
/* 地表の高さ (道路中心高さ基準の相対値) */
groundRel(x,z,off,bio,km){ let y=this.groundRaw(x,z,off,bio,km); if(typeof Cutting!=="undefined"&&!bio.urban&&!(this._rowBh>0)&&!(this._rowWd>0)) y=Math.max(y,Cutting.ground(km,off)); return Math.min(y,this.branchCap(x,z)); },
/* 地表の高さ (分岐道路で削る前) */
groundRaw(x,z,off,bio,km){
 if(typeof Gulf!=="undefined"&&Gulf.on(km)){ const g=Gulf.y(x,z,Math.abs(off)-view_SH(),this._rowWd>0?-this._rowWd-0.6:-.18); if(g!=null) return g+(Gulf.fr.y-this._rowY)*clamp((Math.abs(off)-view_SH()-3)/14,0,1); }   // Port Augusta の海峡
 if(this._rowWd>0) return -this._rowWd-0.6;           // 水面の橋: 下は川底/海 (水面は bridges() で描く)
 if(this._rowBh>0&&(this._rowDeck||Math.abs(off)>=view_SH()+3.4)) return -this._rowBh-0.18;   // 立体交差: 盛土の外/橋桁の下は元の地面
 if(this.salt(km,off)) return -0.25;
 { const zr=this.zoneRelief(km,off,bio); if(zr!=null) return zr; }
 if(km<DarwinSq.KM&&DarwinSq.fr&&P.mode==="race") return DarwinSq.rel(x,z,km)-this._rowY;   // Darwin 中心部: 台地と海へ下る崖 (js/render/darwin.js)
 const zf=Route.zoneFade(km);      // 等倍ゾーン(町中の右左折区間)は平坦: 他の道路区間を地形が覆わないように。境界は滑らかに
 if(zf<=0){
  // 町の地面が平坦なとき、離れた区間の赤土が駐車場に重ならないよう、路面より低い範囲で少し持ち上げる。
  if(Math.abs(off)<27&&P.mode==="race"&&(bio.urban==="darwin_cbd"||(!this.realBld(km)&&highwayStreet(km)))) return -.065;
  return -.18;
 }
 const a=Math.abs(off);
 const urb=bio.urban?0.25:1;
 if(typeof Relief!=="undefined"&&Relief.active){   // 実際の起伏 (DEM) + 小さな凹凸 (決まりの起伏は弱める)
  const cmp=Route.base>1&&!Route.real(km);
  return -0.18+terrainH(x,z,a,bio.hill*urb*zf*0.3)*0.5+(cmp?Relief.atGame(km,off):Relief.at(km,off,false))*urb*zf; }
 return -0.18+terrainH(x,z,a,bio.hill*urb*zf);
},
/* 等倍区間 (町の外: 信号・CS・交代地点など) の範囲 [a, b]。町の区間 (OSM の実形状) は除いて切る。町の中・区間外は null */
zoneSpan(km){
 if(!Route.inZone(km)||OsmRoute.townAt(km)) return null;
 if(this._zsZ!==Route.zones){ this._zsZ=Route.zones; this._zs=[];
  const T=(OsmRoute.towns||[]).map(t=>[t.km0,t.km1]);
  for(const [a,b] of Route.zones){ let parts=[[a,b]];
   for(const [ta,tb] of T) parts=parts.flatMap(([x,y])=> tb<=x||ta>=y? [[x,y]] : [[x,ta],[tb,y]].filter(([u,v])=>v-u>0.02));
   this._zs.push(...parts); } }
 for(const z of this._zs) if(km>=z[0]&&km<=z[1]) return z;
 return null;
},
/* 等倍区間で平らにしておく横の幅 (道の中心から m): CS の会場・交代の駐車帯・右の駐車場。0 = なし */
zonePad(km,off){
 const W=view_W(), dc=RP_RULES.driverChange; let pad=0;
 if(off<0&&km>dc.km-0.06&&km<dc.km+dc.len+0.06) pad=W+16;
 if(off>0&&km>DC_PARK.km0-0.05&&km<DC_PARK.km1+0.05) pad=Math.max(pad,W+18);
 for(const c of RP_CS) if(Math.abs(km-c.km)<0.25) pad=Math.max(pad,(c.site==="park"||c.site==="oval")&&off>0? 96 : 64);
 return pad;
},
/* 右左折で折り返す所 (CS の出入りなど) の近くは平らに: 道の別の区間の地面が重なり、起伏が違うと建物や木が埋まる */
turnFlat(km){ let d=9; for(const m of RP_MANEUVERS) d=Math.min(d,Math.abs(m.km-km)); return clamp((d-.5)/.25,0,1); },
/* 等倍区間 (町の外) の地面: 実際の起伏 (DEM) を等倍で。区間・町の境で 0 へ戻し、会場・駐車帯の下は平ら。
 道から 230 m までの起伏 (その先は先の道の高さの上限で削られて段になるので 0 へ戻す)。イベントは今のまま平ら */
zoneRelief(km,off,bio){
 if(typeof Relief==="undefined"||!Relief.active||P.mode!=="race"||P.event) return null;
 const z=this.zoneSpan(km); if(!z) return null;
 const R=Math.min(0.15,(z[1]-z[0])/3), t=clamp(Math.min(km-z[0],z[1]-km)/R,0,1), f=t*t*(3-2*t)*this.turnFlat(km);
 const A=Math.abs(off), pad=this.zonePad(km,off), g=(pad? clamp((A-pad-2)/12,0,1) : 1)*clamp((360-A)/130,0,1);
 return -0.18+Relief.at(km,off,false)*f*g*(bio&&bio.urban?0.25:1);
},
/* 本線から離れた点 (x, z) の地表の絶対の高さ (分岐道路の高さを決める用)。本線の点 iJ の近く (± win 点) で最も近い行を基準にする */
groundAbs(view,x,z,iJ,win){
 const P=view.road.pts; let bi=-1, bd=1e18;
 for(let i=Math.max(0,iJ-win);i<Math.min(P.length,iJ+win);i++){ const q=P[i], d=(q.x-x)**2+(q.z-z)**2; if(d<bd){ bd=d; bi=i; } }
 if(bi<0) return null;
 const q=P[bi], off=(x-q.x)*Math.cos(q.h)+(z-q.z)*Math.sin(q.h), km=view.kmOfS(bi*view.SEG), bio=biomeAt(km);
 const keep=[this._rowY,this._rowBh,this._rowDeck,this._rowWd]; this._rowY=q.y; this._rowBh=q.bh||0; this._rowDeck=!!q.deck; this._rowWd=q.wd||0;
 const y=q.y+(Math.abs(off)<view.SHOULDER? -0.05 : this.groundRaw(x,z,off,bio,km));
 [this._rowY,this._rowBh,this._rowDeck,this._rowWd]=keep; return y;
},
/* ---- 本線のほかの区間 (町で曲がって戻ってくる道・カーブの内側・往復) の上に地面がかぶらないように ----
 地形は道の横へ 900 m まで広がり、遠いほど頂点の間隔が広い (最大 260 m)。道が頂点の間を通っても面が路面より上に来ないよう、
 頂点の上限 = 路面 − 0.15 m + 傾き CAP_SLOPE × (距離 − 道の半幅 − 3 m − その頂点のまわりの間隔) */
CAP_SELF:40, CAP_SLOPE:0.06,
/* 区間 [s0, s1] の地面にかかりうる本線の点 (その区間と前後 CAP_SELF m は除く。5 m おき) */
capList(view,s0,s1,i0){
 const P=view.road.pts, SEG=view.SEG, a=Math.max(0,Math.floor(s0/SEG)), b=Math.min(P.length-1,Math.ceil(s1/SEG));
 let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity; for(let n=a;n<=b;n++){ const q=P[n]; if(q.x<x0) x0=q.x; if(q.x>x1) x1=q.x; if(q.z<z0) z0=q.z; if(q.z>z1) z1=q.z; }
 const M=SKIRT_OFF, out=[], st=Math.max(1,Math.round(5/SEG));
 // 等倍区間 (zoneRelief の起伏) の塊: 450 m 以内で、この塊の道をまっすぐ延ばした線から 20 m 以内の点 (同じ道の続き) では削らない。曲がる所は今までどおり
 const k0=view.kmOfS(s0), k1=view.kmOfS(s1), zr=P.length>b&&(this.zoneSpan(k0)||this.zoneSpan(k1)||this.zoneSpan((k0+k1)/2)), SELF=zr? 450 : this.CAP_SELF;
 const A0=P[a], dl=zr? Math.hypot(P[b].x-A0.x,P[b].z-A0.z)||1 : 1, ux=zr? (P[b].x-A0.x)/dl : 0, uz=zr? (P[b].z-A0.z)/dl : 0;
 for(let n=i0||0;n<P.length;n+=st){ const sn=n*SEG; if(sn>s0-this.CAP_SELF&&sn<s1+this.CAP_SELF) continue; const q=P[n];
  if(sn>s0-SELF&&sn<s1+SELF&&Math.abs((q.x-A0.x)*uz-(q.z-A0.z)*ux)<20) continue;
  if((q.bh||0)>0.5||q.deck) continue;   // 橋・立体交差の上の路面は下の地面と関係ない
  if(q.x<x0-M||q.x>x1+M||q.z<z0-M||q.z>z1+M) continue; out.push({x:q.x,z:q.z,y:q.y,r:Math.max(q.L||5,q.R||5)+3}); }
 return out;
},
/* 頂点 (x, y, z) の高さを list の路面で抑える。sp: その頂点から隣の頂点までの最大の距離 [m]
 (道が三角形の中を通るなら、その 3 頂点とも道から sp 以内にある → 3 頂点とも路面より下になり、面も路面より下) */
capY(list,x,y,z,sp){
 for(const q of list){ const R=q.r+sp+Math.max(0,y-q.y+0.15)/this.CAP_SLOPE, dx=q.x-x, dz=q.z-z; if(dx>R||dx<-R||dz>R||dz<-R) continue;
  const d=Math.sqrt(dx*dx+dz*dz), cap=q.y-0.15+Math.max(0,d-q.r-sp)*this.CAP_SLOPE; if(cap<y) y=cap; }
 return y;
},
/* 町の中の物の高さを、削った地面 (capMesh) に合わせる */
capAt(ctx,q){ if(ctx.town&&ctx.capL&&ctx.capL.length&&Number.isFinite(q.y)) q.y=Math.min(q.y,this.capY(ctx.capL,q.x,q.y,q.z,21)); return q; },
/* 見えている地面 (地形の帯の三角形) の高さを返す関数: この区間と、先にできた区間。無い所は null */
groundTop(ctx){ if(ctx._top) return ctx._top; const G=24, W=this._gTop||(this._gTop=new WeakMap());
 const grid=grp=>{ let C=W.get(grp); if(C) return C; W.set(grp,C=new Map());
  grp.traverse(o=>{ if(!(o.isMesh&&o.userData.terrain)) return; const p=o.geometry.attributes.position.array, I=o.geometry.index.array, sk=o.userData.skirtCol, nc=o.userData.nc, F=Math.floor;
   for(let i=0;i<I.length;i+=3){ const a=I[i]*3, b=I[i+1]*3, c=I[i+2]*3; if(nc&&(I[i]%nc===sk||I[i+1]%nc===sk||I[i+2]%nc===sk)) continue; const x0=F(Math.min(p[a],p[b],p[c])/G), x1=F(Math.max(p[a],p[b],p[c])/G), z0=F(Math.min(p[a+2],p[b+2],p[c+2])/G), z1=F(Math.max(p[a+2],p[b+2],p[c+2])/G); if(!(x1-x0<12&&z1-z0<12)) continue;
    for(let x=x0;x<=x1;x++) for(let z=z0;z<=z1;z++){ const k=x*100003+z, q=C.get(k); q? q.push(p,a,b,c) : C.set(k,[p,a,b,c]); } } }); return C; };
 const S=[ctx.grp,...ctx.view.road.chunks.map(c=>c.mesh)].filter(Boolean).map(grid);
 return ctx._top=(x,z)=>{ const k=Math.floor(x/G)*100003+Math.floor(z/G); let h=null; for(const C of S){ const L=C.get(k); if(!L) continue; for(let i=0;i<L.length;i+=4){ const p=L[i], a=L[i+1], b=L[i+2], c=L[i+3], ax=p[a]-p[c], az=p[a+2]-p[c+2], bx=p[b]-p[c], bz=p[b+2]-p[c+2], d=bz*ax-bx*az; if(Math.abs(d)<1e-9) continue; const u=(bz*(x-p[c])-bx*(z-p[c+2]))/d, v=(ax*(z-p[c+2])-az*(x-p[c]))/d; if(u<-1e-4||v<-1e-4||u+v>1.0001) continue; const y=u*p[a+1]+v*p[b+1]+(1-u-v)*p[c+1]; if(h===null||y>h) h=y; } } return h; }; },
/* 地形の帯 (行 × nc 列の格子) の頂点を list の路面より下へ。変えたら true */
capMesh(o,list){
 if(!list.length) return false;
 const ps=o.geometry.attributes.position, nc=o.userData.nc, n=ps.count, skirt=o.userData.skirtCol; let ch=false;
 const dist=(a,b)=>Math.hypot(ps.getX(a)-ps.getX(b),ps.getZ(a)-ps.getZ(b));
 for(let k=0;k<n;k++){ const col=k%nc; if(col===skirt) continue;
  let sp=0; for(const m of [k-1,k+1,k-nc,k+nc,k-nc+1,k+nc-1]){ if(m<0||m>=n) continue; const cm=m%nc; if(Math.abs(cm-col)>1||cm===skirt) continue; sp=Math.max(sp,dist(k,m)); }
  const y=ps.getY(k), y2=this.capY(list,ps.getX(k),y,ps.getZ(k),sp); if(y2<y){ if(!o.userData.capped) o.userData.capped=new Uint8Array(n); o.userData.capped[k]=1; ps.setY(k,y2); ch=true; } }
 if(ch){ ps.needsUpdate=true; o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); }
 return ch;
},
/* 上の処理で下がった地面の高さを返す関数 (下がった三角形の外は null)。木や岩が元の高さのまま宙に残らないように使う */
capGround(grp){
 const G=24, cells=new Map(); let any=false;
 grp.traverse(o=>{ const cp=o.isMesh&&o.userData.terrain&&o.userData.capped; if(!cp) return; const p=o.geometry.attributes.position.array, I=o.geometry.index.array, sk=o.userData.skirtCol, nc=o.userData.nc;
  for(let i=0;i<I.length;i+=3){ const a=I[i], b=I[i+1], c=I[i+2]; if(!(cp[a]||cp[b]||cp[c])||a%nc===sk||b%nc===sk||c%nc===sk) continue; any=true;
   const T=[p[a*3],p[a*3+1],p[a*3+2],p[b*3],p[b*3+1],p[b*3+2],p[c*3],p[c*3+1],p[c*3+2]], x0=Math.floor(Math.min(T[0],T[3],T[6])/G), x1=Math.floor(Math.max(T[0],T[3],T[6])/G), z0=Math.floor(Math.min(T[2],T[5],T[8])/G), z1=Math.floor(Math.max(T[2],T[5],T[8])/G);
   for(let x=x0;x<=x1;x++) for(let z=z0;z<=z1;z++){ const k=x+","+z, q=cells.get(k); q? q.push(T) : cells.set(k,[T]); } } });
 if(!any) return null;
 return (x,z)=>{ const L=cells.get(Math.floor(x/G)+","+Math.floor(z/G)); let h=null; if(L) for(const T of L){ const d=(T[5]-T[8])*(T[0]-T[6])+(T[6]-T[3])*(T[2]-T[8]); if(Math.abs(d)<1e-9) continue; const u=((T[5]-T[8])*(x-T[6])+(T[6]-T[3])*(z-T[8]))/d, v=((T[8]-T[2])*(x-T[6])+(T[0]-T[6])*(z-T[8]))/d, w=1-u-v; if(u<-1e-4||v<-1e-4||w<-1e-4) continue; const y=u*T[1]+v*T[4]+w*T[7]; if(h===null||y>h) h=y; } return h; };
},
/* 場面にある地面 (地形の帯・町の埋め地) の (x, z) での高さ。区画ごとに三角形の索引を 1 回だけ作る。無ければ null */
topGround(view,x,z){
 const G=24, K=(a,b)=>(a+40000)*80000+b+40000, k=K(Math.floor(x/G),Math.floor(z/G)); let h=null;
 for(const c of view.road.chunks){ let I=c._gix; if(!I){ I=c._gix={m:new Map(),n:0}; c.mesh.traverse(o=>{ if(!o.isMesh||!o.geometry.attributes.aVeg) return; const p=o.geometry.attributes.position.array, ix=o.geometry.index.array, sk=o.userData.skirtCol==null?-1:o.userData.skirtCol, nc=o.userData.nc||1e9;
    for(let i=0;i<ix.length;i+=3){ const a=ix[i], b=ix[i+1], d=ix[i+2]; if(sk>=0&&(a%nc===sk||b%nc===sk||d%nc===sk)) continue; const T=[p[a*3],p[a*3+1],p[a*3+2],p[b*3],p[b*3+1],p[b*3+2],p[d*3],p[d*3+1],p[d*3+2]], x0=Math.floor(Math.min(T[0],T[3],T[6])/G), x1=Math.floor(Math.max(T[0],T[3],T[6])/G), z0=Math.floor(Math.min(T[2],T[5],T[8])/G), z1=Math.floor(Math.max(T[2],T[5],T[8])/G);
     for(let u=x0;u<=x1;u++) for(let v=z0;v<=z1;v++){ const q=K(u,v), L=I.m.get(q); L? L.push(T) : I.m.set(q,[T]); } } }); }
  const L=I.m.get(k); if(L) for(const T of L){ const y=this.triY(T,x,z); if(y!==null&&(h===null||y>h)) h=y; } }
 return h;
},
triY(T,x,z){ const d=(T[5]-T[8])*(T[0]-T[6])+(T[6]-T[3])*(T[2]-T[8]); if(Math.abs(d)<1e-9) return null; const u=((T[5]-T[8])*(x-T[6])+(T[6]-T[3])*(z-T[8]))/d, v=((T[8]-T[2])*(x-T[6])+(T[0]-T[6])*(z-T[8]))/d, w=1-u-v; return u<-1e-4||v<-1e-4||w<-1e-4? null : u*T[1]+v*T[4]+w*T[7]; },
/* 画質「PV」の植物を実際の地面に合わせる。地面の式 (groundY) の高さに置いたのに、面がほかの道のために下げられた・曲がりの内側で切れている所だけ直す。
 大きく離れて地面が無い所の木は描かない (丘やがけの上に置いた木は式の高さと違うので、そのまま) */
settle(view,N){
 let q=N.grp; const C=view.road.chunks; let own=null; while(q&&!own){ own=C.find(c=>c.mesh===q)||null; q=q.parent; } if(!own||biomeAt(this.kmOfS(view,(own.startS+own.endS)/2)).urban) return;   // 都市部は地面が別の面 (敷地・歩道・芝) なので触らない
 const P=view.road.pts, SEG=view.SEG, a=Math.max(0,Math.floor(own.startS/SEG)-20), b=Math.min(P.length-1,Math.ceil(own.endS/SEG)+20);
 for(const t of N.list){ if(t.cut) continue; const h=this.topGround(view,t.x,t.z); if(h!==null&&t.y-h<.45) continue;
  let on=false; for(let i=a;i<=b&&!on;i++){ const p=P[i], dx=t.x-p.x, dz=t.z-p.z; if(Math.abs(dx*Math.sin(p.h)-dz*Math.cos(p.h))>SEG) continue; const off=dx*Math.cos(p.h)+dz*Math.sin(p.h); if(Math.abs(off)>view.SHOULDER+2&&Math.abs(this.groundY(view,i*SEG,off)-t.y)<1.5) on=true; } if(!on) continue;
  if(h!==null&&t.y-h<30) t.y=h; else t.cut=true; }
},
/* 後から下がった地面に、先に置いた植物を合わせる */
capPlants(view,c){
 c._gix=null; if(typeof PV==="undefined") return; for(const N of PV.nodes){ if(!N.set) continue; let q=N.grp; while(q&&q!==c.mesh) q=q.parent; if(q){ N.set=false; N.ok=false; } }
},
/* 本線の点 i0 以降が新しくできたとき: 前に作った地面 (場面にあるチャンク) をその路面より下へ */
capOldGround(view,i0){
 for(const c of view.road.chunks){ const list=this.capList(view,c.startS,c.endS,i0); if(!list.length) continue;
  let ch=false; c.mesh.traverse(o=>{ if(o.isMesh&&o.userData.terrain&&this.capMesh(o,list)) ch=true; }); if(ch) this.capPlants(view,c); }
},
/* 分岐道路の周囲は道路面より下へ (地形が脇道を埋めないように) — 戻り値は本線行の高さ基準 */
branchCap(x,z){
 const brs=this._capBr; if(!brs||!brs.length) return Infinity;
 let cap=Infinity;
 for(const b of brs){
  if(Math.abs(x-b.cx)>b.R||Math.abs(z-b.cz)>b.R) continue;
  let bd=1e9, by=b.y0; const P=b.pts;
  for(let i=0;i<P.length-1;i+=1){ const p=P[i], q=P[i+1], dx=q.x-p.x, dz=q.z-p.z, L2=dx*dx+dz*dz||1;
   const t=clamp(((x-p.x)*dx+(z-p.z)*dz)/L2,0,1), d=(p.x+dx*t-x)**2+(p.z+dz*t-z)**2; if(d<bd){ bd=d; by=p.y+(q.y-p.y)*t; } }
  const d=Math.sqrt(bd);
  // 分岐の路面 (地形に沿う) より下へ。離れるほど緩く (1 m 離れるごとに 0.3 m まで高くてよい)
  if(d<b.half+24){ const base=by-(this._rowY||0)-0.15; cap=Math.min(cap, base+Math.max(0,d-b.half-3)*0.3); }
 }
 return cap;
},
/* メッシュと同じ折れ線補間で地表高さを返す(物体の接地用) */
groundY(view,s,off){
 const p=view.roadPoint(clamp(s,0,view.road.builtS-0.01)), nx=Math.cos(p.h), nz=Math.sin(p.h);
 const km=this.kmOfS(view,s), bio=biomeAt(km), SH=view.SHOULDER;
 this._rowY=p.y; this._rowBh=p.bh||0; this._rowDeck=!!p.deck; this._rowWd=p.wd||0;
 const sd=Math.sign(off)||1, a=Math.abs(off)-SH;
 if(a<=0) return p.y+(bio.urban?0.15:-0.05);
 let i=0; while(i<TERRAIN_OFFS.length-2 && TERRAIN_OFFS[i+1]<a) i++;
 const hAt=(o)=>{ const oo=SH+o; if(o===0) return bio.urban?0.15:-0.05; const ow=this.warpOff(p,oo*sd); return this.groundRel(p.x+nx*ow,p.z+nz*ow,oo*sd,bio,km); };
 const o0=TERRAIN_OFFS[i], o1=TERRAIN_OFFS[i+1];
 return p.y+lerp(hAt(o0),hAt(o1),clamp((a-o0)/(o1-o0),0,1));
},
/* 帯状メッシュ: cols=[{off,y(rel),u}] / attr(row s, col) で色等 */
ribbon(view,s0,s1,cols,mat,rowFn,step){
 step=step||view.SEG;
 const pos=[],uv=[],col=[],veg=[],misc=[],idx=[];
 let rows=0, prev=null;
 const push=(s,p)=>{
  const nx=Math.cos(p.h), nz=Math.sin(p.h);
  const rd=rowFn(s,p);
  this._rowY=p.y; this._rowBh=p.bh||0; this._rowDeck=!!p.deck; this._rowWd=p.wd||0;
  const [cp,cn]=view.maxCurv(s,DarwinSq.tight(view,s)?6:45), limR=cp>1/700?0.9/cp:1e9, limL=cn>1/700?0.9/cn:1e9;
  for(const c0 of cols){
   let off= c0.offFn? c0.offFn(p) : c0.warp===false? c0.off : this.warpOff(p,c0.off);
   const cut=off>limR||-off>limL; if(off>limR) off=limR; if(-off>limL) off=-limL;
   const c=Object.assign({},c0,{off,off0:c0.off!=null?c0.off:off,cut});
   const x=p.x+nx*c.off, z=p.z+nz*c.off;
   const a=rd.at(c,x,z);
   pos.push(x,p.y+a.y,z); uv.push(a.u!=null?a.u:x*0.25, a.v!=null?a.v:z*0.25);
   col.push(a.c.r,a.c.g,a.c.b);
   if(a.veg){ veg.push(a.veg[0],a.veg[1],a.veg[2],a.veg[3]); misc.push(a.misc[0],a.misc[1],a.misc[2],1+(a.margin||0)); }
  }
  rows++;
 };
 for(let s=s0;s<=s1+0.01;s+=step){ const p=view.roadPoint(Math.min(s,view.road.builtS-0.01));
  // 車線の割り付けが変わる所 (分離帯の始まり・車線の増減) は、同じ位置に前の割り付けの行も置く: 白線が次の行まで斜めに流れない
  if(rowFn.split&&prev&&rowFn.split(prev,p)) push(s,Object.assign({},p,{dual:prev.dual,ow:prev.ow,nL:Math.round(prev.L/3.5)}));
  push(s,p); prev=p; }
 const nc=cols.length;
 for(let r=0;r<rows-1;r++) for(let k=0;k<nc-1;k++){
  if(cols[k+1].breakBefore) continue; // 同じ材質の帯の間 (分離帯・車道など) を接続しない
  const a=r*nc+k,b=a+1,c=a+nc,d=c+1;
  idx.push(a,b,c, b,d,c);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));
 if(veg.length){ g.setAttribute("aVeg",new THREE.Float32BufferAttribute(veg,4)); g.setAttribute("aMisc",new THREE.Float32BufferAttribute(misc,4)); }
 g.setIndex(idx); g.computeVertexNormals();
 const m=new THREE.Mesh(g,mat); m.receiveShadow=true; m.matrixAutoUpdate=false;
 return m;
},
groundAttrs(bio,off,km,rural,edge=0){
 let soil=bio.soil, veg=bio.veg, cov=bio.vis, misc=[bio.burn,bio.stone,bio.field];
 const a=Math.abs(off);
 if(this.salt(km,off)){ soil=0xe8e4da; cov=0.04; veg=0xd9cfc0; misc=[0,0,0]; }
 else {
  if(a<14) misc=[misc[0]*0.2,misc[1],0];      // 刈り払い帯
  if(rural&&a<45){ const k=bio.verge*(1-Math.max(0,a-18)/27); cov=Math.max(cov,.95*k); misc[1]*=1-.8*k; const R=a<30&&typeof Roadside!=="undefined"&&Roadside.at(km); if(R){ cov*=clamp((a-5.5-R.gap)/2.5,.12,1); if(R.gm){ _sc.setHex(veg).lerp(_sv.setHex(R.tint),R.gm*.6*(1-a/30)); veg=_sc.getHex(); } } } }   // 道端の枯れ草 (js/render/grass.js) の下地
 const rv=OsmRoute.riverAt&&Route.real(km)? OsmRoute.riverAt(km) : null; if(rv){ const e=Math.max(rv.w[0]-km,km-rv.w[1])*1000, k=clamp((26+16*vnoise(off*.03,rv.k0)-e)/14,0,1); if(k>0){ _sc.setHex(soil).lerp(_sv.setHex(0xb8a27a),k*.9); soil=_sc.getHex(); cov*=1-.9*k; } }   // 川の水際の砂
 // 路肩と草地が接する頂点は双方に同じ色と被覆率を渡す。
 if(edge>0&&rural){ cov*=edge; misc[1]+=(.15-misc[1])*(1-edge); }
 if(a>1000){ misc[1]*=0.5; }
 _sc.setHex(soil).convertSRGBToLinear(); _sv.setHex(veg).convertSRGBToLinear();
 const out={ c:_sc, veg:[_sv.r,_sv.g,_sv.b,cov], misc }, T=rural&&typeof Town!=="undefined"? Town.near(km) : null;
 return T? Town.ground(T,km,off,out) : out;
},
// 分岐の路面・隅切り・縁石・環道は区画内で材質ごとに結合する。
// 面をまたいで頂点を共有せず、道路の接続情報や当たり判定は元のまま。
branchSurface(ctx,mat,pos,idx,uv){
 this.upWind(pos,idx);
 let b=ctx.surfaces.get(mat);
 if(!b){ b={pos:[],idx:[],uv:[]}; ctx.surfaces.set(mat,b); }
 const base=b.pos.length/3;
 for(const n of pos) b.pos.push(n);
 for(const i of idx) b.idx.push(base+i);
 if(uv) for(const u of uv) b.uv.push(u);
},
/* 枝道の両側の歩道: ほかの枝道・本線の路面に重なる所は切る (交差する 2 本の枝道で、歩道が相手の車道の上に乗らないように) */
branchKerbs(ctx){
 const list=ctx.kerbLines; if(!list) return; ctx.kerbLines=null; const kp=[], ki=[], bs=list.map(k=>k.b);
 const inB=(o,x,z)=>{ if(Math.abs(x-o.cx)>o.R+o.half||Math.abs(z-o.cz)>o.R+o.half) return false; for(let i=0;i+1<o.pts.length;i++){ const A=o.pts[i], C=o.pts[i+1], ex=C.x-A.x, ez=C.z-A.z, t=clamp(((x-A.x)*ex+(z-A.z)*ez)/(ex*ex+ez*ez||1),0,1); if((A.x+ex*t-x)**2+(A.z+ez*t-z)**2<(o.half-0.1)**2) return true; } return false; };
 for(const {b,line} of list){ let prev=-1; for(let i=0;i<line.length;i++){ const [x,z,ox,oz,y]=line[i];
   if([0.3,1.9].some(w=>this.surfHit(ctx,x+ox*w,z+oz*w,-0.5)||bs.some(o=>o!==b&&inB(o,x+ox*w,z+oz*w)))){ prev=-1; continue; }
   const q=kp.length/3; kp.push(x,y+0.15,z, x+ox*2.2,y+0.15,z+oz*2.2); if(prev>=0) ki.push(prev,prev+1,q, prev+1,q+1,q); prev=q; } }
 if(ki.length){ if(!this._kerbMat) this._kerbMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0xb9b4a8).convertSRGBToLinear(),side:THREE.DoubleSide}); this.branchSurface(ctx,this._kerbMat,kp,ki); }
},
flushKerbs(ctx){ if(!ctx.kerbLines) return; ctx.surfaces=new Map(); this.branchKerbs(ctx); this.finishSurfaces(ctx); },
finishSurfaces(ctx){
 for(const [mat,{pos,idx,uv}] of ctx.surfaces){
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  if(uv.length) g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  if(mat===ctx.rabGround){   // 円の中央島・分離島の土: まわりの地面と同じ色・草
   const a=this.groundAttrs(biomeAt(ctx.kmA),60,ctx.kmA,true), n=pos.length/3, C=new Float32Array(n*3), V=new Float32Array(n*4), Q=new Float32Array(n*4);
   for(let i=0;i<n;i++){ C.set([a.c.r,a.c.g,a.c.b],i*3); V.set(a.veg,i*4); Q.set([0,a.misc[1],0,1],i*4); }
   for(const [k,v,z] of [["color",C,3],["aVeg",V,4],["aMisc",Q,4]]) g.setAttribute(k,new THREE.BufferAttribute(v,z));
  } else if(mat.vertexColors){ const c=new Float32Array(pos.length).fill(1), w=ctx.sealC; if(w&&mat.userData.gfx) for(let i=0;i<c.length;i+=3){ c[i]=w.r; c[i+1]=w.g; c[i+2]=w.b; } g.setAttribute("color",new THREE.BufferAttribute(c,3)); }   // 路面は本線と同じ色
  g.setIndex(idx); g.computeVertexNormals();
  const m=new THREE.Mesh(g,mat); m.matrixAutoUpdate=false; m.receiveShadow=true; if(g.attributes.aVeg) m.name="rabSoil"; ctx.grp.add(m);
 }
 ctx.surfaces.clear();
},
buildChunk(view,s0,s1){
 const grp=new THREE.Group();
 const kmA=this.kmOfS(view,s0), kmB=this.kmOfS(view,s1), kmM=(kmA+kmB)/2;
 if(typeof TreeData!=="undefined"&&TreeData.on()){ TreeData.need(kmA); TreeData.need(kmB); }   // 地面の舗装 (町) にも使うので、地形より先に読み始める
 const bioM=biomeAt(kmM);
 const urban=bioM.urban;
 const street=P.mode==="race"&&Route.real(kmM)&&!this.realBld(kmM)?highwayStreet(kmM):null;
 const kerb=street&&street!=="opal";
 const town=!urban&&typeof Town!=="undefined"? Town.at(kmM) : null, tk=town&&town.kerb? town : null;   // 途中の町 (js/render/town.js)
 const dwn=DarwinSq.sync(view,s0,s1);   // Darwin のスタート地点のまわり (地面・海・建物は js/render/darwin.js)
 const rs0=dwn&&dwn.r0>s0&&dwn.r0<s1? dwn.r0 : s0, nBr=0;   // 広場より後ろに車道は無い
 srand(Math.floor(kmA*1000)+Math.floor(s0)*7+13);
 const W=view.ROAD_W, SH=view.SHOULDER;
 // ---- 分岐道路を先に作る (周囲の地形をその高さに合わせるため) ----
 const bs=s0>view.s+1000? new StreamBatch() : new BatchSet(); bs.fine=true;   // 遠くで細かい部品を省く (geobatch.js の FineBatch)
 if(view.streetProbe) bs.reflectors=grp.userData.reflectors=[];
 const signs=[];
 const ctx={view,grp,bs,signs,s0,s1,kmA,kmB,street,town,branches:[]};
 if(P.mode==="race"&&urban&&typeof Collide!=="undefined"&&GFX.key()==="high") ctx.parked=[];
 ctx.vegOK=(urban==="adelaide"||urban==="parklands"||(urban==="darwin_cbd"&&kmA>0.55))&&P.mode==="race"&&this.realBld(kmM)&&typeof TreeData!=="undefined"&&TreeData.on()&&TreeData.state(kmA,kmB)==="ok";   // 町の中の木を衛星の 10 m マスで置ける
 if(this._bld&&this._bld.length>400) this._bld=this._bld.filter(b=>b.o&&b.o.parent);   // 捨てたチャンクの建物を台帳から外す
 if(typeof Collide!=="undefined"){ this.guardPR(); Collide.owner=grp; }   // このチャンクの障害物 (チャンクを捨てるときに消す)
 grp.userData.branches=ctx.branches;
 // 本線の路面の材質と色 (交差点・脇道の舗装も同じものにする)
 const hwy=view.road.pts.slice(Math.floor(s0/view.SEG),Math.ceil(s1/view.SEG)+1).some(q=>q.hw>0.05);   // 上下線分離の幹線: 端の崩れの無い舗装・赤みのある骨材の色
 const roadMat=SceneMats.get((urban||kerb||hwy)?"road_urban":"road_rural").mat;
 const seal=P.mode==="race"&&!urban? ROAD_SEAL.find(r=>kmM>=r[0]&&kmM<r[1]) : null;
 const white=seal? new THREE.Color(seal[2],seal[3],seal[4]) : hwy? new THREE.Color(1,.92,.87) : new THREE.Color(1,1,1);
 ctx.sealUrban=urban||kerb||hwy; ctx.sealC=white;
 if(P.mode==="race"){ ctx.surfaces=new Map(); this.branches(ctx); this.roundabouts(ctx); this.finishSurfaces(ctx); }
 this._capBr=view.branches.filter(b=>b.sJ>s0-400&&b.sJ<s1+400);
 if(typeof Gulf!=="undefined") Gulf.begin(view,kmA,kmB);
 // ---- 路面 ----
 // 自分側の車道 [-L,0] と対向側 [m1,R]。2車線道路はテクスチャの左右半分 (中央の破線が中央線)、
 // 上下線分離/多車線は各車道に全幅 (両端の実線 + 車線境界の破線)
 // 3 車線以上 (道幅 L から) は、内側の車線を折り返して写す: 車線の境がどれも中央の破線に当たる
 const uN=(k,n)=>{ if(n<3) return k; const v=k*n, i=Math.min(n-1,Math.floor(v+1e-6)), f=v-i; return i===0? f*.5 : i===n-1? .5+f*.5 : .5-(f<.5?f:1-f)*.44; };
 const wide3=view.road.pts.slice(Math.floor(s0/view.SEG),Math.ceil(s1/view.SEG)+1).some(q=>q.dual&&q.L>=8.75);
 const uOf=(p,k,right)=> p.dual? uN(k,p.nL||Math.round(p.L/3.5)) : (right? 0.5+k*0.5 : k*0.5);
 // 本線が先に通った路面・分岐の上に重なる所は、後から通る側を沈めて下に隠す。頂点ごとに決める (行ごとだと、重なりかけの行が交互に沈んでしまになる)
 const hid=new Map(), hl=(s)=>{ const k=Math.round(s*4); if(!hid.has(k)) hid.set(k,P.mode==="race"? this.hideList(view,s) : null); return hid.get(k); };
 const sink=(s,x,z)=>{ const L=hl(s); return L&&this.hiddenAt(L,x,z)? -0.12 : 0; };
 // 白の二重線 (追い越し禁止): 途中の町の中と、見通しの悪い曲がり (半径 350 m 未満) を含む 2 車線の区間
 const dbl=P.mode==="race"&&!view.road.pts.slice(Math.floor(s0/view.SEG),Math.ceil(s1/view.SEG)+1).some(q=>q.dual||q.ow)&&(town||!urban&&Math.max(...view.maxCurv((s0+s1)/2,(s1-s0)/2))>1/350)? 2 : 0;
 const RC=wide3?[0,.1,.25,1/3,.375,.5,.625,2/3,.75,.9,1]:[0,0.1,0.25,0.5,0.75,0.9,1];   // 車道の横の列 (重なりの境目で沈む幅を狭くするため細かめ)
 const lanes=RC.map(k=>({offFn:p=>-p.L*(1-k),k})).concat(
  RC.map(k=>({offFn:p=>p.m1+(p.R-p.m1)*k,k,right:true,breakBefore:k===0})));
 const laneRow=(s,p)=>({at:(c,x,z)=>({
  y:sink(s,x,z),u:(c.right&&p.ow?0.12+Math.min(0.32,c.k*p.R/12):uOf(p,c.k,c.right))+dbl,v:s/12,c:white
 })});
 laneRow.split=(a,b)=>!!a.dual!==!!b.dual||!!a.ow!==!!b.ow||!!b.dual&&Math.round(a.L/3.5)!==Math.round(b.L/3.5);
 grp.add(this.ribbon(view,rs0,s1,lanes,roadMat,laneRow));
 ctx.sink=sink;
 // 中央分離帯 (縁石 + 芝/コンクリート)
 if(view.road.pts.slice(Math.floor(s0/view.SEG),Math.ceil(s1/view.SEG)+1).some(q=>(q.m1||0)>0.3)){
  const gm=SceneMats.get("ground").mat;
  grp.add(this.ribbon(view,rs0,s1,[{offFn:()=>0,t:"k"},{offFn:p=>Math.min(0.2,p.m1/2),t:"k"},{offFn:p=>Math.min(0.25,p.m1/2),t:"g"},{offFn:p=>Math.max(p.m1-0.25,p.m1/2),t:"g"},{offFn:p=>Math.max(p.m1-0.2,p.m1/2),t:"k"},{offFn:p=>p.m1,t:"k"}],gm,(s,p)=>{
   const wide=p.m1>3, open=this.mouthAt(view,s,0), hw=p.hw||0, h=(p.m1>0.3&&!open)?0.15-0.33*hw:0, bio=biomeAt(this.kmOfS(view,s));
   return {at:(c,x,z)=>{
    const sk=ctx.sink(s,x,z); if(sk){ _sc.setHex(0x3b3c40).convertSRGBToLinear(); return {y:sk-0.05,c:_sc,veg:[0,0,0,0],misc:[0,0,0]}; }
    if(this.inRab(view,x,z)){ _sc.setHex(0x3b3c40).convertSRGBToLinear(); return {y:-0.06,c:_sc,veg:[0,0,0,0],misc:[0,0,0]}; }   // ラウンドアバウトの中は環道の下へ
    const isEdge=(c.t==="k"&&(c.off<0.01||c.off>p.m1-0.01));
    if(open){ _sc.setHex(0x3b3c40).convertSRGBToLinear(); _sv.setHex(bio.veg).convertSRGBToLinear(); return {y:0.004,c:_sc,veg:[_sv.r,_sv.g,_sv.b,0],misc:[0,0,0]}; }   // 交差点では分離帯を切る
    if((p.wd||0)>1||p.deck){ _sc.setHex(0x96928a).convertSRGBToLinear(); return {y:isEdge?0.005-0.065*Math.min(1,hw*20):h,c:_sc,veg:[0,0,0,0],misc:[0,0,0]}; }   // 橋の上の分離帯は舗装 (草や土にしない)
    if(town&&wide&&c.t==="g"){ const a=Town.ground(town,this.kmOfS(view,s),.8+c.off*.2,{c:_sc.setHex(bio.soil).convertSRGBToLinear(),veg:[0,0,0,.3],misc:[0,0,0]}); return {y:h,...a}; }
    _sc.setHex(c.t==="k"&&hw<.5?0xc9c5ba:(wide?bio.soil:0xb3aea2)).convertSRGBToLinear(); _sv.setHex(bio.veg).convertSRGBToLinear();
    return {y:isEdge?0.005-0.065*Math.min(1,hw*20):h,c:_sc,veg:[_sv.r,_sv.g,_sv.b,c.t==="g"&&wide?Math.min(0.6,bio.cov+0.25):0],misc:[0,0.1,0]}; }};
  }));
 }
 // 幹線 (上下線分離): 車道の両側の舗装した路肩。車道と同じ材質の線の無い所
 if(hwy){
  const sh=[[p=>-p.L-2*p.hw,p=>-p.L+.06],[()=>-.06,p=>1.3*p.hw],[p=>p.m1-1.3*p.hw,p=>p.m1+.06],[p=>p.R-.06,p=>p.R+2*p.hw]];   // 6 cm は車道の下へ入れる (継ぎ目から下の地面が見えない)
  const cols=sh.flatMap(([a,b],i)=>[{offFn:a,e:i===1||i===3?0:1,breakBefore:true},{offFn:b,e:i===1||i===3?1:0}]);
  grp.add(this.ribbon(view,rs0,s1,cols,roadMat,(s,p)=>{ const open=this.mouthAt(view,s,0);
   return {at:(c,x,z)=>({y:(c.off>-0.07&&c.off<p.m1+0.07&&open?-0.05:0)+(p.hw<0.02?-0.05:c.e?0:-0.02)+sink(s,x,z),u:c.e?4.03:4.13,v:s/12,c:white})}; }));   // 交差点の面と同じ、線の無い舗装 (引き伸ばさない)
 }
 this.turnLanes(ctx,white,roadMat);
 // ---- 路肩 / 歩道 ----
 const gmat=SceneMats.get("ground").mat;
 const shoulderCols=(sd)=> tk? Town.kerbCols(sd,W,SH) : (urban||kerb)?
  [{off:sd*W,t:"gut"},{off:sd*(W+0.45),t:"gut"},{off:sd*(W+0.46),t:"kerb"},{off:sd*(W+0.6),t:"path"},{off:sd*SH,t:"path"}] :
  [{off:sd*W,t:"grav"},{off:sd*(W+1.2),t:"grav"},{off:sd*SH,t:"grav"}];
 const shoulders=shoulderCols(-1).reverse().concat(shoulderCols(1));
 shoulders[shoulders.length/2].breakBefore=true;
 grp.add(this.ribbon(view,rs0,s1,shoulders,(urban||kerb)?SceneMats.get("pavement").mat:gmat,s=>{
  const bio=biomeAt(this.kmOfS(view,s));
  const left=(bio.urban||kerb||tk)&&this.mouthAt(view,s,-1), right=(bio.urban||kerb||tk)&&this.mouthAt(view,s,1);
  const rp=view.roadPoint(s), br=(rp.wd||0)>1||rp.deck;   // 橋の上: 路肩も舗装
  return {at:(c,x,z)=>{
   const sk=ctx.sink(s,x,z), hidden=sk?sk-0.05:dwn&&DarwinSq.open(x,z)?-0.1:this.inRab(view,x,z)?-0.06:null;
   const mouth=c.off0<0?left:right, gutter=c.t==="gut";
   if(tk){ const a=Town.kerbAt(tk,c,this.kmOfS(view,s),SH,mouth,hidden); if(br&&hidden==null){ a.c=_sc.setHex(0x8f8b84).convertSRGBToLinear(); if(a.veg) a.veg=[0,0,0,0]; if(a.misc) a.misc=[0,0,0]; } return a; }
   if(br&&hidden==null&&!urban&&!kerb){ _sc.setHex(0x77736d).convertSRGBToLinear(); return {y:Math.abs(c.off0)===W?0:-.03,c:_sc,veg:[0,0,0,0],misc:[0,0,0],margin:1}; }
   if(urban||kerb){
    const y=hidden??(mouth?0:gutter?-.02:kerb?(Math.abs(c.off0)===SH?-.05:.095):.15);
    _sc.setHex(hidden!=null||gutter?0x8d8b85:0xb9b4a8).convertSRGBToLinear();
    return {y,c:_sc,u:c.off0/1.8,v:s/1.8};
   }
   // 区画の途中で市街地に入る場合は従来どおり交差点口を下げる。
   if(hidden!=null||mouth){
    _sc.setHex(hidden!=null?0x8d8b85:0xb9b4a8).convertSRGBToLinear();
    _sv.setHex(hidden!=null?0:bio.soil).convertSRGBToLinear();
    return {y:hidden??0,c:_sc,veg:[_sv.r,_sv.g,_sv.b,0],misc:[0,0,0]};
   }
   if(Math.abs(c.off0)===SH&&!bio.urban){
    const a=this.groundAttrs(bio,c.off0,this.kmOfS(view,s),true,Math.max(.25+.62*vnoise(x*.26,z*.26),bio.verge*(.62+.36*vnoise(x*.09,z*.09))));
    return {y:-.05,...a};
   }
   { const R=bio.urban||typeof Roadside==="undefined"?null:Roadside.at(this.kmOfS(view,s)); _sc.setHex(bio.urban?0x8f8a7a:0x8a6a50).lerp(_sv.setHex(bio.soil),R?Math.max(.35,R.red):0.35); }
   _sc.setHex(_sc.getHex()).convertSRGBToLinear(); _sv.convertSRGBToLinear();
   // 路端で舗装とつなぎ、1.2 m 外側までに 5 cm 下げる。
   const edge=Math.abs(c.off0)===W, hwp=view.roadPoint(s).hw||0;
   return {y:edge?-.05*hwp:-.05-(Math.abs(c.off0)<SH?.02*hwp:0),c:_sc,veg:[_sv.r,_sv.g,_sv.b,0.08],misc:[0,0.15,0],margin:edge?1:.6};
  }};
 }));
 // ---- 周辺地形 ----
 const capL=this.capList(view,s0,s1); ctx.capL=capL;   // 近くを通る本線のほかの区間 (木も同じ高さの上限で置く)
 for(const sd of [-1,1]){
  let cols=(town?TOWN_OFFS:TERRAIN_OFFS).map(o=>({off:sd*(SH+o)})).concat([{off:sd*SKIRT_OFF,skirt:true}]);
  if(dwn&&dwn.wide<1e4) cols=cols.filter(c=>!c.skirt&&Math.abs(c.off)<=SH+dwn.wide);
  if(sd<0) cols=cols.slice().reverse();
  const tm=this.ribbon(view,rs0,s1,cols,gmat,(s)=>{
   const km=this.kmOfS(view,s), bio=biomeAt(km);
   return {at:(c,x,z)=>{
    let y= c.skirt? (town&&c.cut&&Math.abs(c.off)<200?-.4:-38) : (Math.abs(c.off0)<SH+0.1&&!this._rowDeck? Math.min(bio.urban?0.15:-0.05,this.branchCap(x,z)) : this.groundRel(x,z,c.off0,bio,km));
    if(c.cut&&!c.skirt&&!town&&Math.abs(c.off)<80) y=Math.min(y,-.16);   // 急な曲がりの内側で 1 点に集まる列: 高さの違いが縦の壁に見えないよう、内側を埋める地面 (Town.infill) の高さへ
    const edge=Math.abs(c.off0)===SH ? .25+.62*vnoise(x*.26,z*.26) : 0;
    const a=this.groundAttrs(bio,c.off0,km,!bio.urban,edge); if(typeof Gulf!=="undefined"&&Gulf.on(km)&&!c.skirt) Gulf.tint(a,x,z);
    // 既存の地形の上で歩道から店先までを舗装。道路形状と分岐の高さは変えない。
    const d=Math.abs(c.off0)-SH, hard=kerb||urban==="darwin_cbd", open=!c.skirt&&!this._rowDeck&&this._rowWd<=0;
    let apron=hard&&open?Math.max(0,Math.min(1,(22-d)/9)):0, u=d;
    // アデレード (実際の建物の区間): 歩道 (道の端から 4 m) と、衛星の 10 m マスで「建物・舗装」の所 (駐車場・敷地) を舗装に。
    // u をずらして、店先用の斜めの駐車枠・油染みは描かない
    if(open&&(bio.urban==="adelaide"||bio.urban==="parklands")&&d<130&&this.realBld(km)){
     let pv=Math.max(0,Math.min(1,(5.5-d)/2));
     if(d>3&&typeof TreeData!=="undefined"){ let n=0, m=0; for(const e of [-6,0,6]){ const v=TreeData.cls(km,c.off0+e); if(v>=0){ m++; if(v===0) n++; } } if(m) pv=Math.max(pv,n/m); }
     apron=Math.max(apron,pv); u=d+30; }
    if(km>=3019.345&&km<=3019.445&&c.off0<-SH-2&&c.off0>=-72&&open){ apron=1; u=d+30; }
    return {y,c:a.c,veg:a.veg,misc:a.misc,margin:-apron,u,v:s};
   }};
  }); tm.userData.terrain=true; tm.userData.nc=cols.length; tm.userData.skirtCol=cols.findIndex(c=>c.skirt);
  this.capMesh(tm,capL); grp.add(tm);   // 近くを通る本線のほかの区間の上にかぶらない
 }
 if(dwn&&s1<=dwn.r0) for(const m of grp.children.slice(nBr)) m.visible=false;
 this._capT=capL.length? this.capGround(grp) : null;   // 下がった地面の上に物を置く
 // ---- 景観オブジェクト ----
 ctx.stations=this.stationLots(view,ctx.s0,ctx.s1,420);
 this.buildOcc(ctx); this._ctxOcc=ctx.occ;
 this.buildSurf(ctx); this.flushKerbs(ctx); this.flushNames(ctx); this.guardPR(); this._guard=ctx;
 if(P.mode==="race"){ if(kmB>=3023.7) Adelaide.skyline(view,kmB); this.sites(ctx); this.padLots(ctx); this.bridges(ctx); this.gradeSeps(ctx); this.creeks(ctx); }
 this.dataBuildings(ctx); this.cityStreets(ctx); if(typeof AliceGap!=="undefined") AliceGap.place(ctx); if(typeof Gulf!=="undefined") Gulf.place(ctx); this._bOcc=ctx.bOcc; grp.userData.kmA=kmA; grp.userData.kmB=kmB; grp.userData.bOcc=ctx.bOcc;
 if(P.mode==="race"&&kmB>=1074&&kmA<3020) RouteLandmarks.place(this,ctx);
 if(P.mode==="race"&&kmB>=2160&&kmA<=2200) CooberPedy.place(this,ctx);
 if(urban) this.urban(ctx,urban); else this.rural(ctx);
 if(P.mode==="race"&&kmB>=2985&&kmA<3014&&ctx.bOcc) Adelaide.suburbs(this,ctx);
 if(urban&&ctx.vegOK) this.dataTrees(ctx,true);   // 実際の木 (衛星の 10 m マス)
 if(town){ Town.infill(ctx); Town.place(ctx); } else if(P.mode==="race"&&!urban){ Town.infill(ctx); Town.woods(ctx); if(typeof Cutting!=="undefined") Cutting.place(ctx); Roadside.place(ctx); }
 if(P.mode==="race"&&kmB>=3019.345&&kmA<=3019.445) Adelaide.plaza(this,ctx);
 if(P.mode==="race"&&kmB>=3024.8&&kmA<3025.78) Adelaide.gardens(this,ctx);
 this.townOverlay(ctx);
 this.features(ctx);
 this.roadSigns(ctx);
 if(P.mode==="race"&&urban&&kmB>=2991&&kmA<3024.7&&typeof Collide!=="undefined") AdelaideStreets.verge(this,ctx);
 if(P.mode==="race"&&P.roadAds) RoadAds.place(this,ctx,!!(urban||street));
 if(P.mode==="race"&&(urban||street)&&typeof Collide!=="undefined") StreetLife.populate(this,ctx,urban);
 this._ctxOcc=null; this._capBr=null; this._capT=null; this._guard=null; this._bOcc=null; if(typeof Collide!=="undefined") Collide.owner=null;
 bs.toGroup(grp);
 for(const sg of signs) grp.add(sg);
 return grp;
},
/* 路面 (本線の全区間・分岐・環道) の空間索引: 景観オブジェクトを道路の上に置かないための最終チェック用 */
buildSurf(ctx){
 const view=ctx.view, G=8, cells=new Map(), RP=view.road.pts;
 const c0s=clamp((ctx.s0+ctx.s1)/2,0,view.road.builtS-0.01), c0=view.roadPoint(c0s), BOX=520;
 const put=(x,z,item)=>{ const k=Math.floor(x/G)+","+Math.floor(z/G); let a=cells.get(k); if(!a) cells.set(k,a=[]); a.push(item); };
 for(let i=0;i<RP.length;i++){ const q=RP[i]; if(Math.abs(q.x-c0.x)>BOX||Math.abs(q.z-c0.z)>BOX) continue; if((q.bh||0)>3&&OsmRoute.townAt(view.kmOfS(i*view.SEG))) continue;   // 町の橋の上の路面は下の物と干渉しない (町の外の立体交差の橋は、建物が橋に重ならないよう入れる)
  put(q.x,q.z,{m:1,x:q.x,z:q.z,h:q.h,L:q.L||5,R:q.R||5}); }
 for(const b of view.branches){ if(b.island) continue; if(Math.abs(b.cx-c0.x)>BOX+b.R||Math.abs(b.cz-c0.z)>BOX+b.R) continue;
  const B=b.pts; for(let i=0;i<B.length-1;i++){ const a=B[i], c=B[i+1]; put((a.x+c.x)/2,(a.z+c.z)/2,{m:0,a,c,hw:b.half}); } }
 // これから作る分岐道路 (先のチャンクの交差道路) の路面も予測して入れる: 先に置いた街路樹・街灯が後で道路の上にならないように
 const D=Math.PI/180, seg=(sJ,ang,len,hw,shape,ref)=>{ if(sJ<0||sJ>=view.road.builtS-1) return; const p=view.roadPoint(sJ);
  if(Math.abs(p.x-c0.x)>BOX+len||Math.abs(p.z-c0.z)>BOX+len) return;
  const segs= shape&&shape.length? shape.map(([a2,l])=>[p.h+a2-(ref||0),l]) : [[p.h+ang,len]];
  const side=Math.sin(ang)>=0?1:-1, edge=(side>0?p.R:p.L)||5;   // makeBranch と同じく路端から出す
  let x=p.x+Math.cos(p.h)*side*(edge-0.4), z=p.z+Math.sin(p.h)*side*(edge-0.4), acc=0;
  for(const [hh,l] of segs){ let d=0; while(d<l&&acc<len){ const st=Math.min(4,l-d); const nx=x+Math.sin(hh)*st, nz=z-Math.cos(hh)*st;
    put((x+nx)/2,(z+nz)/2,{m:0,a:{x,z},c:{x:nx,z:nz},hw}); x=nx; z=nz; d+=st; acc+=st; } } };
 if(P.mode==="race"){
  const sA=ctx.s1, sB=Math.min(view.road.builtS-1,ctx.s1+1000), kA=view.kmOfS(sA), kB=view.kmOfS(sB);
  for(const t of OsmRoute.towns){ if(t.km1<kA||t.km0>=kB) continue;
   for(const [k,hb,name,half,shape] of t.arms){ if(k<kA||k>=kB||!Route.real(k)) continue; const Hk=OsmRoute.H(t,k), ang=Math.atan2(Math.sin(hb-Hk),Math.cos(hb-Hk)); if(Math.abs(ang)<0.2||Math.abs(ang)>2.9) continue;   // 本線とほぼ平行な合流・分岐は branches() でも作らない
    const atMan=RP_MANEUVERS.some(m=>m.osm===t&&Math.abs(m.km-k)<0.015); seg(view.sOfKm(k),ang,atMan?200:150,(half||3.5)+0.4,shape,Hk); }
   // ラウンドアバウト: 環・中央島・流入路
   for(const r of t.rabs||[]){ const k0=r.ks[0][0]; if(k0<kA-0.3||k0>=kB+0.25||!Route.real(k0)) continue; const s0r=view.sOfKm(k0); if(s0r>=view.road.builtS-1) continue;
    const P0=view.roadPoint(s0r), off=P0.h-OsmRoute.H(t,k0), a0=r.b+off, C={x:P0.x+Math.sin(a0)*r.d, z:P0.z-Math.cos(a0)*r.d};
    const W=(b2,rr)=>({x:C.x+Math.sin(b2+off)*rr, z:C.z-Math.cos(b2+off)*rr});
    put(C.x,C.z,{m:0,a:{x:C.x,z:C.z},c:{x:C.x+0.01,z:C.z},hw:r.R+r.hw+0.5});
    for(let i=0;i<24;i++){ const A=W(i/24*Math.PI*2,r.R), Bq=W((i+1)/24*Math.PI*2,r.R); put(A.x,A.z,{m:0,a:A,c:Bq,hw:r.hw+0.6}); }
    for(const a of r.arms){ if(a[2]) continue; const ps=a[5].map(([b2,rr])=>W(b2,rr));
     for(let i=0;i<ps.length-1;i++){ const A=ps[i], Cq=ps[i+1], n=Math.max(1,Math.ceil(Math.hypot(Cq.x-A.x,Cq.z-A.z)/4));   // 長い辺は 4 m ごとに分けて格子へ
      for(let j=0;j<n;j++){ const u0=j/n, u1=(j+1)/n, p0={x:A.x+(Cq.x-A.x)*u0,z:A.z+(Cq.z-A.z)*u0}, p1={x:A.x+(Cq.x-A.x)*u1,z:A.z+(Cq.z-A.z)*u1}; put((p0.x+p1.x)/2,(p0.z+p1.z)/2,{m:0,a:p0,c:p1,hw:a[1]+0.5}); } } } } }
  // 町の外の立体交差の上・下を通る道路・線路 (と取付の盛土)
  for(const g of OsmRoute.gseps()){ const su=view.sOfKm(g.km); if(su<0||su>=view.road.builtS-1||Math.abs(su-c0s)>BOX+200) continue;
   const p=view.roadPoint(su), hu=p.h+g.a, ux=Math.sin(hu), uz=-Math.cos(hu), L=g.rel===1? 140 : 260;
   for(const l of g.lines){ const cx=p.x+Math.sin(p.h)*l.d, cz=p.z-Math.cos(p.h)*l.d;
    for(let d=-L;d<L;d+=4){ const a={x:cx+ux*d,z:cz+uz*d}, c={x:cx+ux*(d+4),z:cz+uz*(d+4)}; put((a.x+c.x)/2,(a.z+c.z)/2,{m:0,a,c,hw:g.half+1.5}); } } }
 const uk=biomeAt((kA+kB)/2).urban;
  if(uk&&uk!=="parklands") for(let sq=Math.ceil(sA/330)*330+40;sq<sB;sq+=330){ const kk=view.kmOfS(sq); if(OsmRoute.townAt(kk)&&Route.real(kk)) continue; for(const sd of [-1,1]) seg(sq,sd*90*D,180,4.4); }
  for(const e of Route.eventsIn(kA,kB,"signal")) for(const sd of [-1,1]) seg(view.sOfKm(e.km),sd*90*D,160,4.0);
  for(const e of Route.eventsIn(kA,kB,"sideroad")) seg(view.sOfKm(e.km),(e.v==="R"?1:-1)*90*D,200,4.2);
 }
 ctx.surf={cells,G};
},
surfHit(ctx,x,z,pad){
 const S=ctx.surf; if(!S||!Number.isFinite(x)||!Number.isFinite(z)) return false;
 const G=S.G, gx=Math.floor(x/G), gz=Math.floor(z/G);
 for(let dx=-2;dx<=2;dx++) for(let dz=-2;dz<=2;dz++){ const a=S.cells.get((gx+dx)+","+(gz+dz)); if(!a) continue;
  for(const it of a){
   if(it.m){ const ex=x-it.x, ez=z-it.z, lat=ex*Math.cos(it.h)+ez*Math.sin(it.h), lon=ex*Math.sin(it.h)-ez*Math.cos(it.h);
    if(Math.abs(lon)<1.4&&lat>-(it.L+pad)&&lat<it.R+pad) return true; }
   else { const A=it.a, C=it.c, ex=C.x-A.x, ez=C.z-A.z, L2=ex*ex+ez*ez||1, t=clamp(((x-A.x)*ex+(z-A.z)*ez)/L2,0,1);
    if((A.x+ex*t-x)**2+(A.z+ez*t-z)**2<(it.hw+pad)**2) return true; } } }
 return false;
},
/* 景観の部品 (PR.*) を呼ぶ前に、置き場所が路面の上なら置かない */
/* CS の芝のオーバル (sites() で道の右 40 m に作る) の中か */
ovalHit(view,x,z){ for(const c of RP_CS){ if(c.site!=="park"&&c.site!=="oval") continue; let o=c._ov;
  if(!o||o.v!==view.road){ const sc=view.sOfKm(c.km); if(!(sc<=view.road.builtS)) continue; const q=this.at(view,sc,40); o=c._ov={v:view.road,x:q.x,z:q.z}; }
  if((o.x-x)*(o.x-x)+(o.z-z)*(o.z-z)<50*50) return true; } return false; },
/* 建物の置き場所の台帳 (チャンクをまたいで重なりを防ぐ)。空いていれば登録して true */
bldFree(x,z,r,owner){ const L=this._bld||(this._bld=[]);
 for(const b of L){ const d=r+b.r; if(Math.abs(b.x-x)<d&&Math.abs(b.z-z)<d&&(b.x-x)*(b.x-x)+(b.z-z)*(b.z-z)<d*d*0.72) return false; }
 L.push({x,z,r,o:owner}); return true; },
// Route Notes で左側と指定された給油所だけ左に移す。未指定は従来の右側。
stationSide(lm){ return /\bleft\b/i.test(lm.n)?-1:1; },
// 本線沿いのロードハウス。近くの区画にだけ敷地を登録し、時間圧縮のある区間も表示距離で判定。
stationLots(view,s0,s1,pad=32){
 const out=[];
 if(typeof LANDMARKS==="undefined") return out;
 // 草の区画ごとに全地点を距離変換しない。ワープ時は道路ごと更新。
 if(!view.road.stations) view.road.stations=LANDMARKS.filter(lm=>lm.t==="roadhouse").map(lm=>({s:view.sOfKm(lm.km),sd:this.stationSide(lm)}));
 for(const {s,sd} of view.road.stations){
  if(s<s0-pad||s>s1+pad||s<0||s>=view.road.builtS+32) continue;   // pad: 木を置くときは広く取る (曲がった道では、先の区画の遠くの木がここまで届く)
  const e=Math.max(0,s-view.road.builtS+.01), q=view.roadPoint(s-e), nx=Math.cos(q.h),nz=Math.sin(q.h);   // まだ道ができていない先 (すぐ次の区画) は、端から真っすぐ延ばした位置
  const d=sd*((sd<0?q.L:q.R)+22);
  out.push({x:q.x+d*nx+nz*e,z:q.z+d*nz-nx*e,nx,nz,sd});
 }
 return out;
},
inStation(lots,x,z,pad=0){
 for(const q of lots){
  const dx=x-q.x,dz=z-q.z;
  const across=(dx*q.nx+dz*q.nz)*q.sd, along=Math.abs(dz*q.nx-dx*q.nz);
  if(along<20+pad&&across<15+pad&&across>-(along<14+pad?22:16)-pad) return true;
 }
 return false;
},
reservedLot(ctx,x,z){ const f=l=>(x-l.x)**2+(z-l.z)**2<l.r*l.r, R=ctx.view&&ctx.view.road, L=R&&R.lots; return !!(ctx.clearLots&&ctx.clearLots.some(f)||L&&L.some(f)); },
guardPR(){
 if(PR.__guarded) return; PR.__guarded=true;
 const keep=new Set(["solarCar","woodPole","stobie"]), DECOR=new Set(["tree","desertoak","mulga","spinifex","grass","saltbush","pandanus","palm","termite","rock"]);   // 柱は電線の高さを返すので常に置く (位置は clearAt で道路を避け済み)
 const BR={houseOutback:8.5,houseTropical:8,houseBrick:8,shopStrip:14,shed:11,roadhouse:17,tower:15,midrise:13,mullock:4.5,marbles:7,windmill:2.5,tank:1.8};   // 建物の占める半径 [m]
 const pad={tree:0.8,redgum:0.8,houseOutback:2.5,houseTropical:2.5,houseBrick:2.5,shopStrip:3,shed:2,roadhouse:3,tower:4,midrise:4,windmill:1,termite:0.4,rock:0.3,tank:1};
 for(const k of Object.keys(PR)){ const f=PR[k]; if(typeof f!=="function") continue;
  const kp=keep.has(k);
  const decor=DECOR.has(k);
  PR[k]=function(bs,x,y,z,...r){ const g=Scenery._guard; if(!kp&&g&&Scenery.surfHit(g,x,z,pad[k]!=null?pad[k]:0.25)) return;
   if(g&&g.stations&&g.stations.length&&(decor||BR[k]||k==="car"||k==="stone")&&Scenery.inStation(g.stations,x,z,BR[k]||1)) return;
   if(g&&BR[k]&&k!=="tank"&&Scenery.ovalHit(g.view,x,z)) return;   // CS の芝のオーバルの上には建てない
   if(g&&BR[k]){ const rr= k==="shopStrip"? 5+4.5*(r[1]||3) : k==="mullock"||k==="marbles"? BR[k]*(r[0]||1) : BR[k];
    if(Scenery.mainHit(g.view,x,z,((typeof Collide!=="undefined"&&Collide.PR_R[k])||rr*0.75)+0.5)) return;   // 本線の路面に掛かる建物・ボタ山は置かない (曲線の内側など)
    if(!Scenery.bldFree(x,z,rr,g.grp)) return; }   // 建物どうしが重ならない
   if(decor&&g&&Scenery.reservedLot(g,x,z)) return;
   if(decor&&g&&g.town&&Town.siteHit(g.view,x,z,g.s0)) return;   // 途中の町の大きな建物・CS の競技場
   if(decor&&typeof GFX!=="undefined"&&GFX.skip(x,z)) return;
   const bo=Scenery._bOcc; if(bo&&(decor||BR[k])&&bo.cells.has(Math.floor(x/bo.CS)+","+Math.floor(z/bo.CS))) return;   // 衛星画像の建物の中には置かない   // 画質設定で景観の小物を間引く
   if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.addPR(k,x,z,y,typeof r[0]==="number"?r[0]:typeof r[1]==="number"?r[1]:1);   // 当たり判定に登録
   // 色指定済みの駐車車両は乱数を消費しない。登録だけ先に済ませて街路の追加車両と一括描画。
   if(k==="car"&&g&&g.parked&&r[2]!=null){ g.parked.push([k,x,y,z,...r]); return; }
   return f.call(this,bs,x,y,z,...r); }; }
},
/* 分岐道路の入口付近か (街灯・ガイドポスト・フェンスを置かない) */
brNear(view,s,w=0,sd=0){
 for(const b of view.branches){
  if(b.mouth){ if(s>=b.mouth.sA-4-w&&s<=b.mouth.sB+4+w&&(!sd||b.side===sd)) return true; }
  else if(Math.abs(b.sJ-s)<b.half+4+w) return true;
 }
 return RP_MANEUVERS.some(m=>Math.abs(view.sOfKm(m.km)-s)<30+w);
},
/* 先にできた区画の木が、後からできた脇道の上に残らないように抜く (画質「PV」) */
clearUnder(view,b){ if(typeof PV==="undefined"||!PV.on()) return; const one={branches:[b]}; for(const N of PV.nodes){ let n=0; for(const t of N.list){ if(t.cut||Math.abs(t.x-b.cx)>b.R+b.half+20||Math.abs(t.z-b.cz)>b.R+b.half+20||!Guardrail.onBranch(one,t.x,t.z,1)) continue; t.cut=true; n++; } if(n){ if(N.ok) PV.fill(N); PV.dirty=true; } } },
/* 標識を立てる位置: すぐ先にできる脇道の口 (まだ分岐の面がない) に立てないよう、手前へ 22 m 下げる */
/* 標識に書く地名・道路名: ルートノートの書き込み (信号・曲がる向き・注意書き) を除き、略語を実物の標識の書き方に直す。標識にならない物は "" */
signName(t){
 if(!this._sn) this._sn=new Map(); if(this._sn.has(t)) return this._sn.get(t);
 let s=String(t||"").replace(/^\(OSM\)\s*/,"").replace(/[’‘]/g,"'").trim(), out=null;
 const FIX=[[/Uluru|Ayers/i,"Uluru"],[/Arnhem Hwy/i,"Arnhem Highway"],[/Fox Road/i,"Fox Road"],[/PINE CREEK/,"Pine Creek"],[/Tortilla Flats/i,"Tortilla Flats"],[/Coolalinga/i,"Coolalinga"],[/Salisbury/i,"Salisbury"],[/Montaque/i,"Montague Road"],[/Regency R/i,"Regency Road"],
  [/North Tce/i,"North Terrace"],[/Rundle St/i,"Rundle Street"],[/Bartels/i,"Bartels Road"],[/Walkerville/i,"Walkerville Terrace"],[/Bolivar/i,"Bolivar"],[/Parsons/i,"Parsons Street"],[/Buchann?an/i,"Buchanan Highway"],[/Majorie/i,"Marjorie Street"],[/Cox Peninsular/i,"Cox Peninsula Road"],[/^Claire\b/i,"Clare"],
  [/^Jalan /,"Tanami Road"],[/Victoria Parade/i,"Victoria Parade"],[/Coober Pedy.*Oodnadatta/i,"Oodnadatta Track"],[/Hidden Valley Race/i,"Hidden Valley\nRaceway"],[/Dunmarra/i,"Dunmarra"],[/Erldunda/i,"Erldunda"],[/^(\(OSM\)|Road Works|Speed Limit|Traffic|Side road|Track on|Road junction|Cotton process)/i,""]];
 for(const [re,v] of FIX) if(re.test(s)){ out=v; break; }
 if(out===null){
  s=s.replace(/^Sign:\s*/i,"").replace(/\(.*$/,"").replace(/\b(t\/o|traffic lights?|signals?|on left|on right|exit|straight|left|right|speed limit|keep|turn off|bear)\b.*$/i,"").replace(/[\s\-–,\/]+$/,"");
  const sh=s.match(/^([AB]\d+)\s+(.+)$/); if(sh) s=sh[2];
  s=s.replace(/\s+M\d+$/,"").replace(/\bH\/S\b/g,"Homestead").replace(/\s+R\/S\b/g,"").replace(/\bSt(at)?n\b/gi,"Station").replace(/\bHwy\b/gi,"Highway").replace(/\bRd\b/g,"Road").replace(/\bAve\b/g,"Avenue").replace(/\bTce\b/g,"Terrace").replace(/\bSt$/,"Street").replace(/\bPt\b/g,"Port")
   .replace(/\b(station|track|drive|crossing|snowtown|road|street)\b/g,m=>m[0].toUpperCase()+m.slice(1)).replace(/\s+\/\s+/g,"\n").trim();
  out=s.length>1? s+(sh&&!s.includes("\n")?"|"+sh[1]:"") : ""; }
 this._sn.set(t,out); return out; },
/* ためておいた脇道の名前: ほかの脇道や本線の上なら、自分の道に沿って奥へずらす。置く所が無ければ立てない */
flushNames(ctx){ ctx.namesOut=true; const view=ctx.view; for(const [q,name,ph] of ctx.nameQ||[]) for(const d of [0,4,8,13,19]){ const x=q.x+Math.sin(q.h)*d, z=q.z-Math.cos(q.h)*d;
  if(Guardrail.onBranch(view,x,z,.9)||this.mainHit(view,x,z,.9)) continue; this.nameSign(ctx,d?{...q,x,z}:q,name,ph); break; } ctx.nameQ=null; },
/* 案内板 (緑): 字数に合わせて板の幅を決める。長い名前は 2 段に (途中で切らない) */
nameSign(ctx,q,name,ph,arrow){
 if(!arrow&&ctx.view&&!ctx.namesOut){ (ctx.nameQ||(ctx.nameQ=[])).push([q,name,ph]); return; }   // 脇道の名前は、この区間の脇道が全部できてから置く
 let t=this.signName(name); if(!t) return; if(arrow) t=arrow+t.split("|")[0].replace("\n"," / ");
 if(!arrow&&!t.includes("\n")&&!t.includes("|")&&t.length>17){ let b=-1; for(let i=0;i<t.length;i++) if(t[i]===" "&&(b<0||Math.abs(i-t.length/2)<Math.abs(b-t.length/2))) b=i; if(b>0) t=t.slice(0,b)+"\n"+t.slice(b+1); }
 const L=t.split("\n"), n=Math.max(...L.map(l=>l.length+(l.includes("|")?2:0)));
 if(arrow) this.signMesh(ctx,q,"green",t,clamp(n*.2+.7,3.2,4.9),1.0,ph||2.2);
 else if(L.length>1) this.signMesh(ctx,q,"green",t,clamp(n*.112+.45,1.5,3.6),.9,ph||2.1);
 else this.signMesh(ctx,q,"green",t,clamp(n*.116+.42,1.3,2.7),.55,ph||2.2); },
/* 道端の標識どうしを離す: 同じ所 (5 m 以内) にもう立っていれば 12 m ずつ先へ。同じ標識は、作り直しても同じ場所 */
signSpot(view,s,tag){ const M=view.road.signAt||(view.road.signAt=new Map()); if(M.has(tag)) return M.get(tag); let t=s; for(let n=0;n<5&&[...M.values()].some(v=>Math.abs(v-t)<5);n++) t+=12; M.set(tag,t); return t; },
offMouth(view,s,sd){ const hit=q=>Route.eventsIn(this.kmOfS(view,Math.max(0,q-20)),this.kmOfS(view,q+20)).some(e=>e.k==="sideroad"&&(e.v==="R"?1:-1)===sd&&Math.abs(view.sOfKm(e.km)-q)<16); for(const d of [0,-22,22,-40,40]) if(s+d>2&&!hit(s+d)) return s+d; return s; },
/* 三角形の向きを上向き (+Y) にそろえる (DoubleSide の Lambert は裏面が暗くなるため) */
upWind(pos,idx){ for(let i=0;i<idx.length;i+=3){ const a=idx[i]*3,b=idx[i+1]*3,c=idx[i+2]*3;
  const ny=(pos[b+2]-pos[a+2])*(pos[c]-pos[a])-(pos[b]-pos[a])*(pos[c+2]-pos[a+2]); if(ny<0){ const t=idx[i+1]; idx[i+1]=idx[i+2]; idx[i+2]=t; } } },
/* 沿道の柱など: 道路にかかる場合は前後にずらして置く (置けなければ null) */
/* 本線の路面 (左右の端 + pad) に掛かるか。点の索引は道を伸ばすたびに足す */
mainHit(view,x,z,pad){ const R=view.road; if(!R||!R.pts||!Number.isFinite(x)) return false; const G=16, P=R.pts;
 let M=this._mIdx; if(!M||M.r!==R){ M=this._mIdx={r:R,n:0,c:new Map()}; }
 for(;M.n<P.length;M.n++){ const q=P[M.n], k=Math.floor(q.x/G)+","+Math.floor(q.z/G); let a=M.c.get(k); if(!a) M.c.set(k,a=[]); a.push(M.n); }
 const gx=Math.floor(x/G), gz=Math.floor(z/G), nr=Math.ceil((pad+12)/G), SEG=view.SEG;
 for(let dx=-nr;dx<=nr;dx++) for(let dz=-nr;dz<=nr;dz++){ const a=M.c.get((gx+dx)+","+(gz+dz)); if(!a) continue;
  for(const i of a){ const q=P[i], ex=x-q.x, ez=z-q.z, lon=ex*Math.sin(q.h)-ez*Math.cos(q.h);
   const lat=ex*Math.cos(q.h)+ez*Math.sin(q.h); if(lat<=-((q.L||5)+pad)||lat>=(q.R||5)+pad) continue;
   if(Math.abs(lon)<=SEG*0.5+0.05) return true;
   // 急なカーブの外側は点ごとの帯の間がくさび形に空く: 次の点との間にあり、次の点から見ても幅の中なら路面とみなす
   const n=P[i+1]; if(!n||lon<0) continue; const nx=x-n.x, nz=z-n.z, l2=nx*Math.cos(n.h)+nz*Math.sin(n.h);
   if(nx*Math.sin(n.h)-nz*Math.cos(n.h)<=0&&l2>-((n.L||5)+pad)&&l2<(n.R||5)+pad) return true; } }
 return false; },
clearAt(view,s,off,sd){ for(const d of [0,6,-6,12,-12]){ if(this.brNear(view,s+d,0,sd)) continue; if(this.waterSite(view,s+d,off)) continue; const q=this.at(view,s+d,off); if(this.roadClear(view,q.x,q.z,s+d)&&!(this._guard&&this.surfHit(this._guard,q.x,q.z,0.5))) return q; } return null; },
/* 本線が同じ場所を再び通る (ループ・上下線の往復) 区間: 後から通る側の路面は先の路面/分岐の下へ沈めて重ね描きを避ける */
hideList(view,s){
 const P=view.road.pts, i0=Math.round(s/view.SEG); if(i0>=P.length) return null;
 const q=P[i0], R=Math.max(q.L||5,q.R||5)+view.SHOULDER+3, out=[];
 for(let i=Math.max(0,i0-1600);i<i0-40&&i<P.length-1;i++){ const o=P[i], w=Math.max(o.L||5,o.R||5), dx=o.x-q.x, dz=o.z-q.z, lim=R+w+3;
  if(dx*dx+dz*dz<lim*lim&&Math.abs(o.y-q.y)<1.5) out.push({a:o,b:P[i+1],r:w-0.3}); }
 for(const b of view.branches){ if(b.sJ>=s-30) continue; const B=b.pts, lim=R+b.half+3;
  for(let i=0;i<B.length-1;i++){ const dx=B[i].x-q.x, dz=B[i].z-q.z; if(dx*dx+dz*dz<lim*lim&&Math.abs(B[i].y-q.y)<1.5) out.push({a:B[i],b:B[i+1],r:b.half-0.3}); } }
 return out.length? out : null;
},
/* (x, z) が hideList の路面の上か */
hiddenAt(L,x,z){ for(const g of L){ const a=g.a, b=g.b, ex=b.x-a.x, ez=b.z-a.z, l2=ex*ex+ez*ez||1, t=clamp(((x-a.x)*ex+(z-a.z)*ez)/l2,0,1), dx=a.x+ex*t-x, dz=a.z+ez*t-z;
  if(dx*dx+dz*dz<g.r*g.r) return true; } return false; },
/* 交差点口 (本線の路肩・縁石・分離帯を切る区間) */
mouthAt(view,s,sd){ for(const b of view.branches){ const m=b.mouth; if(m&&s>=m.sA&&s<=m.sB&&(!sd||b.side===sd)) return true; } return false; },
/* 点 (x,z) が分岐道路・隅切りの上でないか (沿道の柱・樹木の配置用) */
roadClear(view,x,z,s){
 for(const b of view.branches){
  if(Math.abs(b.sJ-s)>b.len+60) continue;
  for(const f of b.fillets||[]){ const dx=f.C[0]-x, dz=f.C[1]-z; if(dx*dx+dz*dz<121) return false; }
  const P=b.pts, r=b.half+1.3;
  for(let i=0;i<P.length;i+=2){ const dx=P[i].x-x, dz=P[i].z-z; if(dx*dx+dz*dz<(r+2.5)*(r+2.5)){
   for(let k=Math.max(0,i-2);k<Math.min(P.length-1,i+2);k++){ const a=P[k],c=P[k+1],ex=c.x-a.x,ez=c.z-a.z,L2=ex*ex+ez*ez||1,t=clamp(((x-a.x)*ex+(z-a.z)*ez)/L2,0,1);
    if((a.x+ex*t-x)**2+(a.z+ez*t-z)**2<r*r) return false; } } }
 }
 // 本線の他の区間 (ループ・並走) の上
 const P=view.road.pts, i0=Math.round(s/view.SEG);
 for(let i=Math.max(0,i0-300);i<Math.min(P.length,i0+300);i+=2){ if(Math.abs(i-i0)<24) continue; const q=P[i], w=Math.max(q.L||5,q.R||5)+1.2, dx=q.x-x, dz=q.z-z; if(dx*dx+dz*dz<w*w) return false; }
 return true;
},
/* 道路(本線の他区間・分岐)との重なり判定用の占有グリッド */
buildOcc(ctx){
 const view=ctx.view, CS=4, near=new Set(), far=new Set();
 const mark=(set,x,z,R)=>{ for(let dx=-R;dx<=R;dx+=CS) for(let dz=-R;dz<=R;dz+=CS){ if(dx*dx+dz*dz>R*R) continue; set.add(Math.floor((x+dx)/CS)+","+Math.floor((z+dz)/CS)); } };
 const P=view.road.pts, i0=Math.max(0,Math.floor((ctx.s0-400)/view.SEG)), i1=Math.min(P.length-1,Math.ceil((ctx.s1+400)/view.SEG));
 for(let i=i0;i<=i1;i+=2){ const hw=Math.max(P[i].L||5,P[i].R||5); mark(near,P[i].x,P[i].z,hw+3); mark(far,P[i].x,P[i].z,hw+15); }
 for(const b of view.branches) if(Math.abs(b.sJ-(ctx.s0+ctx.s1)/2)<b.len+500) for(const q of b.pts){ mark(near,q.x,q.z,b.half+3); mark(far,q.x,q.z,b.half+15); }
 ctx.occ={near,far,CS,
  // own: 自分の区間(sOwn 付近)は除外して判定
  hit:(x,z,kind,sOwn,offOwn,hwOwn)=>{ const set=kind==="far"?far:near; if(!set.has(Math.floor(x/CS)+","+Math.floor(z/CS))) return false;
   // 自分の区間由来のヒットを除く: 本線の同じ区間までの距離が十分あれば他区間/分岐との重なり
   const ownR=(kind==="far"?15:3)+(hwOwn||view.ROAD_W);
   if(Math.abs(offOwn)>ownR+2){ // 自分の区間とは十分離れている → 他道路に重なっている
    return true; }
   return false; }};
},
/* 位置ヘルパ: s, 横オフセット → ワールド座標 & 道路向き */
at(view,s,off){
 const p=view.roadPoint(clamp(s,0,view.road.builtS-0.01)), nx=Math.cos(p.h), nz=Math.sin(p.h);
 const wo=this.warpOff(p,off), x=p.x+nx*wo, z=p.z+nz*wo;
 const occ=this._ctxOcc, g0=this.groundY(view,s,off), gc=this._capT? this._capT(x,z) : null, gy=gc!==null&&gc<g0? gc : g0, wet=!!DarwinSq.fr&&P.mode==="race"&&gy<DarwinSq.fr.y+DarwinSq.SEA+0.8&&this.kmOfS(view,s)<DarwinSq.KM;   // Darwin の海の中
 return { x, z, y:gy, h:p.h, nx, nz, fx:Math.sin(p.h), fz:-Math.cos(p.h),
  face: off<0? -p.h-Math.PI/2 : -p.h+Math.PI/2,
  blocked: wet||(occ? occ.hit(x,z,"near",s,wo,Math.max(p.L||5,p.R||5)) : false), blockedFar: wet||(occ? occ.hit(x,z,"far",s,wo,Math.max(p.L||5,p.R||5)) : false) };
},
floraWeights(km){
 const b=biomeAt(km), w={};
 const add=(fl,k)=>{ for(const n in fl) w[n]=(w[n]||0)+fl[n]*k; };
 add(b.b.flora,1-(b.nb?b.t:0)); if(b.nb) add(b.nb.flora,b.t);
 return w;
},
rural(ctx){
 if(ctx.street) return this.mainStreet(ctx,ctx.street);
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER, W=view.ROAD_W;
 // 道から 150 m 以内の木は、実際の木のデータ (js/treedata.js) があればそれで置く。読み込み中なら後で足す (treeOverlay)
 const TD=typeof TreeData!=="undefined"&&TreeData.on()? TreeData : null; if(TD){ TD.need(ctx.kmA); TD.need(ctx.kmB); }
 const tdSt= TD? TD.state(ctx.kmA,ctx.kmB) : "none";
 this.flora(ctx,tdSt==="none"?"all":"far");
 if(tdSt==="ok") this.dataTrees(ctx); else if(tdSt==="load") ctx.grp.userData.treeMiss=true;
 this.ruralRest(ctx);
},
/* 植物・岩・アリ塚を決まり (biome・土地の種類) で置く。mode: "all" / "far" (道から 150 m 以内の木を除く) / "near" (その木だけ) */
flora(ctx,mode){
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER, TREE_SP={woodland:1,ghost:1,redgum:1,mango:1,desertoak:1,mulga:1,palm:1,pandanus:1,saltbush:1}, NEAR=typeof TreeData!=="undefined"?TreeData.NEAR:150;
 const PER={spinifex:260,grass:300,saltbush:300,termite:40,woodland:120,mulga:55,rock:30,ghost:12,redgum:10,desertoak:20,pandanus:16,palm:10,mango:6,jacaranda:0,windbreak:0,fence:0};
 for(const sd of [-1,1]){
  for(const sp in PER){
   const n0=PER[sp]; if(!n0) continue;
   for(let i=0;i<n0;i++){
    const s=rndr(s0,s1), km=this.kmOfS(view,s);
    const w=this.floraWeights(km)[sp]||0;
    const u=rnd(); if(u>w*3) continue;   // (衛星の土地の種類で最大 3 倍まで増える分を見込んで、先に粗く間引く)
    const small=(sp==="spinifex"||sp==="grass"||sp==="saltbush"||sp==="rock");
    const minOff= small? 2.5 : 9;
    const maxOff= sp==="grass"? 90 : small? 170 : 560;
    const off=sd*(SH+minOff+Math.pow(rnd(),small?1.7:1.3)*(maxOff-minOff));
    if(mode!=="all"&&(mode==="far")===(!!TREE_SP[sp]&&Math.abs(off)<NEAR)) continue;
    if(u>w*(typeof LandCover!=="undefined"&&LandCover.OF[sp]? LandCover.k(km,sd,off,LandCover.OF[sp]) : 1)) continue;   // 衛星画像の土地の種類 (この側・この距離で多いか少ないか)
    if((sp==="spinifex"||sp==="grass")&&Math.abs(off)<SH+Grass.OFF1&&typeof Grass!=="undefined") continue;   // 近くの草は js/render/grass.js が細かく置く
    const q=this.at(view,s,off);
    if(q.blocked||this.salt(km,off)||OsmRoute.wetAt(km)||typeof Gulf!=="undefined"&&Gulf.on(km)&&Gulf.wet(q.x,q.z)) continue;
    if(Math.abs(off)<260&&typeof Town!=="undefined"&&Town.at(km)) continue;   // 町の中は js/render/town.js
    if(small&&sp!=="rock"&&Math.abs(off)<NEAR&&typeof TreeData!=="undefined"){ const c=TreeData.cls(this.dataKm(view,s),off); if(c===0&&rnd()<0.85) continue; }   // 衛星の 10 m マスで裸地の所は草を減らす
    // 樹木は群生させる(ノイズマスク)
    if(!small && sp!=="woodland" && vnoise(q.x*0.006+3.1,q.z*0.006-7.7)<0.35) continue;
    if(sp==="woodland" && vnoise(q.x*0.01+3.1,q.z*0.01-7.7)<0.2) continue;
    let y=q.y-0.05;
    if(ctx.capL&&ctx.capL.length){   // 地面はほかの区間の道の下へ削ってある (capMesh): 遠くの木・草も同じ上限で (空に浮かせない)
     const d=Math.abs(off)-SH, TO=typeof Town!=="undefined"&&Town.at((ctx.kmA+ctx.kmB)/2)? TOWN_OFFS : TERRAIN_OFFS; let j=0; while(j<TO.length-2&&TO[j+1]<d) j++;
     y=Math.min(y,this.capY(ctx.capL,q.x,y,q.z,Math.max(TO[j+1]-TO[j],j>0?TO[j]-TO[j-1]:0))); }
    switch(sp){
     case "woodland": PR.tree(bs,q.x,y,q.z,"woodland",1,Math.abs(off)>150?1:0); break;
     case "ghost": PR.tree(bs,q.x,y,q.z,"ghost",1,Math.abs(off)>150?1:0); break;
     case "redgum": PR.tree(bs,q.x,y,q.z,"redgum",1,Math.abs(off)>150?1:0); break;
     case "mango": PR.tree(bs,q.x,y,q.z,"mango"); break;
     case "desertoak": PR.desertoak(bs,q.x,y,q.z); break;
     case "mulga": PR.mulga(bs,q.x,y,q.z); break;
     case "spinifex": PR.spinifex(bs,q.x,y,q.z); break;
     case "grass": PR.grass(bs,q.x,y,q.z); break;
     case "saltbush": PR.saltbush(bs,q.x,y,q.z); break;
     case "termite": PR.termite(bs,q.x,y,q.z); break;
     case "rock": PR.rock(bs,q.x,y,q.z,1,Look.rock(biomeAt(km).stone>0.5?0x4a2a1c:0x8b4426)); break;
     case "pandanus": PR.pandanus(bs,q.x,y,q.z); break;
     case "palm": PR.palm(bs,q.x,y,q.z,0.8); break;
    }
   }
  }
 }
},
ruralRest(ctx){
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER, W=view.ROAD_W;
 // 道ばたの小石・岩 (画質「標準」以上): 路肩の外 1.5〜35 m に、土地の石の多さ (biome の stone・岩の植生) に応じて。
 // 専用の乱数 (区間の位置から決まる) を使い、ほかの景色の並びは変えない
 if(PHOTO.use()){ let sd=(Math.floor(s0)*2654435761+97)>>>0; const R=()=>{ sd=(sd*1664525+1013904223)>>>0; return sd/4294967296; };
  for(const side of [-1,1]){ const n=Math.round((s1-s0)/2.5);
   for(let i=0;i<n;i++){ const s=s0+R()*(s1-s0), km=this.kmOfS(view,s), b=biomeAt(km), dens=Math.min(1,b.stone*1.2+(this.floraWeights(km).rock||0)*0.8)*(b.urban?0:1);
    const u=R(), off=side*(SH+1.2+Math.pow(R(),2.2)*33.8), big=R(), h=R(); if(u>dens) continue;
    const q=this.at(view,s,off); if(q.blocked||!Number.isFinite(q.y)||this.salt(km,off)||typeof Town!=="undefined"&&Town.at(km)) continue;
    const r= big<0.12? 0.5+0.6*h : 0.16+0.3*h;   // ほとんどは小石、ときどき 1 m 前後の岩
    PR.stone(bs,q.x,q.y-0.03,q.z,r,Look.rock(b.stone>0.5?0x4a2a1c:0x8b4426),h); } } }
 // 走行障害物とは別に、路肩の外側へ低頻度で置く。位置はチャンクの分け方や乱数に依存しない。
 if(GFX.key()==="high"&&P.mode==="race"&&!P.event){
  for(let k=Math.floor(s0/480);k*480<s1;k++){
   const u=hash2(k,68), s=(k+.18+.64*hash2(k,19))*480;
   if(s<s0||s>=s1||u>.44) continue;
   const km=this.kmOfS(view,s), side=hash2(k,45)<.5?-1:1;
   const off=side*(SH+.35+hash2(k,79)*1.1), road=view.roadPoint(s);
   const animal=u<.065;
   if(animal&&(typeof Wildlife==="undefined"||!Wildlife.level()||Wildlife.forceOnly)) continue;
   if(road.deck||road.wd||road.bh>.15||townKind(km)||this.salt(km,off)||this.csZone(km,off)) continue;
   if(this.brNear(view,s,8,side)||this.pavedSite(view,s,off)||this.waterSite(view,s,off)) continue;
   const q=this.at(view,s,off);
   if(q.blocked||!Number.isFinite(q.y)||this.inStation(ctx.stations,q.x,q.z,2)||!this.roadClear(view,q.x,q.z,s)) continue;
   PR.vergeObject(bs,q,animal?"animal":u<.31?"rubber":"box",hash2(k,66));
  }
 }
 // ガイドポスト (20m毎・左=赤/右=白 反射板)
 const g0=Math.ceil(s0/20)*20;
 for(let s=g0;s<s1;s+=20) for(const sd of [-1,1]){
  if(this.brNear(view,s,0,sd)||(sd<0&&(this.bayAt(view,s)||{}).l>0.2)||(typeof Town!=="undefined"&&(Town.at(this.kmOfS(view,s))||{}).kerb)) continue;
  const q=this.at(view,s,sd*(W+2.3)); if(!this.roadClear(view,q.x,q.z,s)||this.inStation(ctx.stations,q.x,q.z)) continue;
  if(typeof Crash!=="undefined"&&typeof Collide!=="undefined"&&Collide.owner!=null){ const r0=bs.get("retroB").p.length/3, pt=Crash.part(bs,"solidB",bn=>PR.guidePost(bs,q.x,q.y,q.z,-q.h,sd<0,bn)), pr={bt:bs.get("retroB"),a:r0,b:bs.get("retroB").p.length/3}; Crash.regPost(ctx.grp,q.x,q.y,q.z,[pt,pr],Collide.circle(q.x,q.z,0.09,"solid")); }   // 当たると折れて飛ぶ (止まらない・罰なし)
  else PR.guidePost(bs,q.x,q.y,q.z,-q.h,sd<0);
 }
 // 幹線の灯柱 (Darwin〜Palmerston): 両側の路肩の外に交互ではなく向かい合わせで 60 m ごと。町の中の分離帯には並木
 for(let s=Math.ceil(s0/60)*60;s<s1;s+=60){ const km=this.kmOfS(view,s), p=view.roadPoint(s); if(p.hw<0.9||km>21) continue;
  for(const sd of [-1,1]){ if(this.brNear(view,s,2,sd)) continue; const q=this.at(view,s,sd*(W+3.6)-(sd<0?((this.bayAt(view,s)||{}).l||0):0)); if(this.waterSite(view,s,0)||!this.roadClear(view,q.x,q.z,s)||this.inStation(ctx.stations,q.x,q.z)||OsmRoute.gsepNear(km,0.02)) continue;
   PR.highwayLight(bs,q.x,q.y,q.z,-sd*q.nx,-sd*q.nz); if(typeof Collide!=="undefined"&&Collide.owner!=null&&Collide.circle) Collide.circle(q.x,q.z,0.2); } }
 for(let s=Math.ceil(s0/15)*15;s<s1;s+=15){ const km=this.kmOfS(view,s), p=view.roadPoint(s); if(p.hw<0.95||km>2.4||p.m1<9||this.mouthAt(view,s,0)||this.mouthAt(view,s+12,0)||this.mouthAt(view,s-12,0)) continue;
  PR.tree(bs,p.x+Math.cos(p.h)*p.m1/2,p.y-0.2,p.z+Math.sin(p.h)*p.m1/2,"street",0.75); }
 // 牧場の境界フェンス (農地は常時/内陸は時々)
 const w=this.floraWeights(this.kmOfS(view,(s0+s1)/2));
 const fenceP=(w.fence||0)>0.5?1:(biomeAt(this.kmOfS(view,s0)).id==="barkly"||biomeAt(this.kmOfS(view,s0)).id==="sa_north")?0.6:0.25;
 if(rnd()<fenceP&&!(typeof Town!=="undefined"&&Town.at(this.kmOfS(view,(s0+s1)/2)))){
  const pts=[];
  for(const sd of [-1,1]){
   const off=sd*(SH+rndr(14,22));
   for(let s=Math.ceil(s0/8)*8;s<s1;s+=8){
    const q=this.at(view,s,off);
    if(this.brNear(view,s,8,sd)||!this.roadClear(view,q.x,q.z,s)||this.inStation(ctx.stations,q.x,q.z,1)){ pts.push(null); continue; }
    PR.fencePost(bs,q.x,q.y,q.z,-q.h,(w.fence||0)>.5);
    pts.push([q.x,q.y,q.z]);
   }
   pts.push(null);
  }
  this.wires(ctx,pts,(w.fence||0)>.5?[.36,.71,1.08]:[.55,.95],.02,0x6b5d4f);
 }
 if((w.windbreak||0)>0.2 && rnd()<0.6){ // 防風林の並木
  const sd=rnd()<0.5?-1:1, off=sd*rndr(60,160);
  for(let s=s0;s<s1;s+=rndr(7,11)){ const q=this.at(view,s,off+rndr(-2,2)); PR.tree(bs,q.x,q.y,q.z,"windbreak"); }
 }
 if((w.fence||0)>0.5 && rnd()<0.15){ // サイロ
  const q=this.at(view,rndr(s0,s1),rnd()<0.5?-90:110);
  for(let i=0;i<4;i++) bs.get("corr").add(tpl("cyl12"),M4(q.x+i*7.5*q.fx,q.y,q.z+i*7.5*q.fz,3.4,22,3.4),linCol(0xc9ccca,0.03),3);
 }
},
urban(ctx,kind){
 const {view,bs,s1}=ctx, SH=view.SHOULDER, W=view.ROAD_W, s0=kind==="darwin_cbd"&&DarwinSq.fr? Math.max(ctx.s0,DarwinSq.fr.r0+20) : ctx.s0;
 // 街路樹 / 街灯
 for(let s=Math.ceil(s0/30)*30;s<s1;s+=30) for(const sd of [-1,1]){
  if(this.brNear(view,s,0,sd)) continue;
  const q=this.at(view,s,sd*(SH-0.8)); if(!this.roadClear(view,q.x,q.z,s)) continue;
  PR.streetLight(bs,q.x,q.y,q.z,-sd*q.nx,-sd*q.nz);
 }
 for(let s=Math.ceil(s0/16)*16+8;s<s1;s+=16) for(const sd of [-1,1]){
  if(rnd()<0.25) continue;
  if(this.brNear(view,s,0,sd)) continue;
  const q=this.at(view,s,sd*(SH-1.6)); if(!this.roadClear(view,q.x,q.z,s)) continue;
  if(kind.startsWith("darwin")) PR.palm(bs,q.x,q.y,q.z,0.75); else PR.tree(bs,q.x,q.y,q.z,"street",0.8);
 }
 // 電柱+電線 (アデレード=ストビーポール)
 const poles=[];
 if(!(kind==="darwin_cbd"&&DarwinSq.fr)) for(let s=Math.ceil(s0/40)*40;s<s1;s+=40){   // Darwin 中心部は電線が地中
  if((view.roadPoint(s).bh||0)>.4) continue;   // 立体交差の盛土の斜面には立てない
  const q=this.clearAt(view,s,-(SH+1.0),-1); if(!q) continue;
  const top=kind==="adelaide"? PR.stobie(bs,q.x,q.y,q.z,-q.h) : PR.woodPole(bs,q.x,q.y,q.z,-q.h);
  poles.push([q.x,top,q.z,q.nx,q.nz]);
 }
 if(kind!=="parklands"&&kind!=="darwin_cbd") for(const k of [-0.9,0,0.9]) this.wires(ctx,poles.map(p=>[p[0]+p[3]*k,p[1],p[2]+p[4]*k]),[0],0.35,0x222222);
 // 交差する脇道 (110m毎)
 const sideStreets=[];
 if(kind!=="parklands") for(let s=Math.ceil(s0/330)*330+40;s<s1;s+=330) sideStreets.push(s);   // 脇道そのものは branches() で作る (敷地割りはここを避ける)
 const nearSide=(s)=>sideStreets.some(x=>Math.abs(x-s)<11);
 // 敷地割り
 const rows= kind==="darwin_cbd"? [[24,34],[66,90],[120,160],[200,260]]
  : kind==="parklands"? [] : [[SH+20,SH+22],[SH+53,SH+56],[SH+87,SH+90]];
 for(const sd of [-1,1]) for(const [oa,ob] of rows){
  let s=s0+rndr(0,8);
  while(s<s1){
   const km=this.kmOfS(view,s);
   const lotW= kind==="darwin_cbd"? rndr(30,44) : kind==="adelaide"? rndr(17,21) : rndr(18,26);
   if(nearSide(s)||this.realBld(km)){ s+=lotW; continue; }   /* 実寸の区間は衛星画像の建物 (dataBuildings) */
   const off=sd*rndr(oa,ob), q=this.at(view,s,off), y=q.y-0.05;
   if(q.blockedFar||this.pavedSite(view,s,off)||this.waterSite(view,s,off)){ s+=lotW; continue; }
   if(kind==="darwin_cbd"){ // 高層ビルは敷地の四隅も道路にかからないこと
    if([[-12,-12],[12,-12],[-12,12],[12,12]].some(([a,c])=>this.at(view,s+a,off+c).blockedFar)){ s+=lotW; continue; }
    const front=Math.abs(off)<40, r=rnd();   // 通り沿いは低い建物が中心、高層は奥に
    // 歩道の外に十分な奥行きがある区画だけに駐車。建物や植生の乱数列は進めない。
    if(front&&Math.abs(off)>27&&GFX.key()==="high"){
     const key=vnoise(s*.14,sd*17);
     if(key>.36) this.parkCar(ctx,s,sd,key,true);
     if(key>.63) this.parkCar(ctx,s-3.15,sd,1-key,true);
    }
    if(front? r<0.55 : r<0.3) PR.midrise(bs,q.x,y,q.z,q.face,front);
    else if(front&&r<0.72){ PR.shopStrip(bs,q.x,y,q.z,q.face,3+Math.floor(rnd()*2)); const t=this.at(view,s+lotW*0.5,off-sd*9); if(!t.blockedFar&&this.roadClear(view,t.x,t.z,s)) PR.palm(bs,t.x,t.y,t.z,0.85); }
    else PR.tower(bs,q.x,y,q.z,q.face,rnd()<0.55?"resi":"office",front); }
   else if(kind==="darwin_sub"){
    const ind=km>5&&km<10.5;
    if(ind&&rnd()<0.8) PR.shed(bs,q.x,y,q.z,q.face);
    else if(rnd()<0.12&&Math.abs(off)<SH+20) PR.shopStrip(bs,q.x,y,q.z,q.face,2+Math.floor(rnd()*2));
    else { PR.houseTropical(bs,q.x,y,q.z,q.face); if(rnd()<0.6){ const t=this.at(view,s+rndr(-6,6),off+sd*rndr(8,14)); rnd()<0.6?PR.palm(bs,t.x,t.y,t.z,0.8):PR.tree(bs,t.x,t.y,t.z,"mango"); } }
   } else if(kind==="adelaide"){
    const r=rnd();
    if(Math.abs(off)<SH+20 && r<0.16) { PR.shopStrip(bs,q.x,y,q.z,q.face,3+Math.floor(rnd()*3)); s+=lotW*1.8; }
    else if(Math.abs(off)<SH+20 && r<0.2) PR.shed(bs,q.x,y,q.z,q.face);
    else {
     const house=PR.houseBrick(bs,q.x,y,q.z,q.face,1,Math.abs(off)<40);
     if(house&&GFX.key()!=="low") AdelaideStreets.access(this,ctx,s,off,house);
    }
   }
   s+=lotW;
  }
 }
 if(kind==="parklands"){
  for(let i=0;i<34;i++){ const sd=rnd()<0.5?-1:1, q=this.at(view,rndr(s0,s1),sd*(SH+rndr(8,160))), sc=rndr(0.8,1.2); if(!ctx.vegOK) PR.tree(bs,q.x,q.y,q.z,"redgum",sc); }   // 衛星の木のマスがあればそちら (乱数の並びは変えない)
  // 右手(西)にアデレードCBDのスカイライン
  for(let i=0;i<10;i++){ const q=this.at(view,rndr(s0,s1),rndr(300,520)); if(this.realBld(this.kmOfS(view,s0))) continue; PR.tower(bs,q.x,q.y,q.z,q.face,rnd()<0.3?"resi":"office"); }
 }
 if(kind==="darwin_sub"||kind==="adelaide") for(let i=0;i<10;i++){ const sd=rnd()<0.5?-1:1, q=this.at(view,rndr(s0,s1),sd*rndr(110,300)); PR.tree(bs,q.x,q.y,q.z,kind==="adelaide"?"redgum":"mango"); }
},
/* ゴールから見える遠くの建物 (ROUTE_SKYLINE: 緯度・経度のまま)。道の 3 点 (ゴール・その 200 m 手前・Wakefield Rd) の画面上の位置と
 緯度・経度から、緯度経度 → 画面の座標の変換 (回転・平行移動) を作って置く。ゴールを含む塊で 1 回だけ */
skyline(ctx,sf){
 const view=ctx.view, B=typeof ROUTE_SKYLINE!=="undefined"? ROUTE_SKYLINE : null; if(!B||!B.length||!Geo.shape||GFX.cur().far<2000) return;
 const ks=[TOTAL_KM,TOTAL_KM-0.2,TOTAL_KM-0.42], ss=ks.map(k=>view.sOfKm(k)); if(ss.some(x=>x<0||x>view.road.builtS-1)) return;
 const la0=Geo.f(Geo.SLA,Geo.ss,ks[0]), lo0=Geo.f(Geo.SLO,Geo.ss,ks[0]), KX=111320*Math.cos(la0*Math.PI/180), KY=110950;
 const G=ks.map(k=>[(Geo.f(Geo.SLO,Geo.ss,k)-lo0)*KX,(Geo.f(Geo.SLA,Geo.ss,k)-la0)*KY]), W=ss.map(x=>view.roadPoint(x));
 const g1=[G[1][0]-G[0][0],G[1][1]-G[0][1]], g2=[G[2][0]-G[0][0],G[2][1]-G[0][1]], w1=[W[1].x-W[0].x,W[1].z-W[0].z], w2=[W[2].x-W[0].x,W[2].z-W[0].z];
 // 回転と平行移動だけ (縮尺・ゆがみなし): 向きはゴール前のまっすぐな区間、表裏 (画面の座標の左右) は 3 点目で決める
 const cr=(a,b)=>a[0]*b[1]-a[1]*b[0], fl=Math.sign(cr(g1,g2))!==Math.sign(cr(w1,w2))? -1 : 1;
 const ph=Math.atan2(w1[1],w1[0])-Math.atan2(fl*g1[1],g1[0]), c=Math.cos(ph), sn=Math.sin(ph);
 const map=(e,n)=>{ n*=fl; return [c*e-sn*n, sn*e+c*n]; }, y=W[0].y-3;
 for(const [la,lo,L,Wd,ang,hd] of B){
  if(hd>=40&&view.road.cbd) continue;
  const [dx,dz]=map((lo-lo0)*KX,(la-la0)*KY), x=W[0].x+dx, z=W[0].z+dz, [vx,vz]=map(Math.sin(ang),Math.cos(ang)), ry=Math.atan2(-vz,vx);
  const Ar=L*Wd, h=hd>0? hd : -1, kind=(h>11&&Ar>150)? "tall" : (Ar>320||L/Wd>3.2)? "big" : "house";
  const H=(kind==="tall"? clamp(h,10,90) : kind==="big"? clamp(h>0?h-0.8:5.5,3.6,12) : (h>7.2? 5.6 : 2.7))+3;
  if(kind!=="tall"){ Adelaide.distant(ctx.bs,x,y,z,ry,L,Wd,H); continue; }
  PR.footprint(ctx.bs,x,y,z,ry,L,Wd,H,{kind,reg:"adl",det:false,shop:false});
 }
},
/* 実際の植生 (js/treedata.js): 道から 150 m 以内を、衛星画像の 10 m マス (木・低木) どおりに置く。種類は土地の決まり (biome の植生) の重みで
 (位置から決まる値で選ぶ。乱数の並びを変えない) */
dataTrees(ctx,treesOnly=false){   // treesOnly: 木のマスだけ (町の中: 低木のマスは庭・空き地なので置かない)
 const {view,bs,s0,s1,kmA,kmB}=ctx, SH=view.SHOULDER;
 const TREE=["woodland","ghost","redgum","mango","desertoak","palm","pandanus"], SHRUB=["mulga","saltbush"];
 const H=(a,b)=>{ const v=Math.sin(a*127.1+b*311.7)*43758.5453; return v-Math.floor(v); };
 const pick=(set,w,u,def)=>{ let tot=0; for(const k of set) tot+=w[k]||0; if(tot<=0) return def; let a=u*tot; for(const k of set){ a-=w[k]||0; if(a<=0) return k; } return set[0]; };
 let wk=-1, w=null;
 // 時間を縮めた区間 (道 1 m で実際の何 m も進む) は、チャンクの真ん中の実際の道 (チャンクと同じ長さ) の植生をそのまま並べる (密度・並びは実際どおり)
 const L=(s1-s0)/1000, cmp=(kmB-kmA)>L*1.2, wA= cmp? (kmA+kmB)/2-L/2 : kmA, wB= cmp? wA+L : kmB;
 TreeData.each(wA,wB,(km,off0,v,cell)=>{
  if(v===3||(treesOnly&&v!==1)) return;   // 草は grass.js と決まりの草で
  const n= v===1? (H(km,off0)<0.75?1:0) : (H(km,off0)<0.85?1:0)+(H(off0,km)<0.35?1:0);
  for(let i=0;i<n;i++){
   const kmi=km+(H(km+i,off0*3.1)-0.5)*cell/1000, off=off0+(H(off0+i*7,km*5.3)-0.5)*cell;
   if(Math.abs(off)<SH+2.5||OsmRoute.wetAt(kmi)) continue;
   const s= cmp? s0+(kmi-wA)*1000 : view.sOfKm(kmi); if(!(s>=s0&&s<s1)) continue;
   if(Math.floor(km*10)!==wk){ wk=Math.floor(km*10); w=this.floraWeights(km); }
   if(this.salt(km,off)||v!==1&&typeof Town!=="undefined"&&Town.at(km)) continue;
   let ofw=off; { const rp=view.roadPoint(s); if(rp.hw>0.5){ if(off>0){ if(off<rp.R+5) continue; ofw=off-(rp.R-5); } else { if(-off<rp.L+5) continue; ofw=off+(rp.L-5); } } }   // 広い道: at() が道の端からの距離に直す分を引いて、実際の位置に置く
   const q=this.at(view,s,ofw); if(q.blocked||!Number.isFinite(q.y)||typeof Gulf!=="undefined"&&Gulf.on(km)&&Gulf.wet(q.x,q.z)) continue;
   let y=q.y-0.05; const u=H(kmi*3.7,off*1.3);
   if(ctx.capL&&ctx.capL.length){   // 地面はほかの区間の道の下へ削ってある (capMesh): 木も同じ上限で (浮かせない)
    const d=Math.abs(off)-SH, TO=typeof Town!=="undefined"&&Town.at((kmA+kmB)/2)? TOWN_OFFS : TERRAIN_OFFS; let j=0; while(j<TO.length-2&&TO[j+1]<d) j++;
    const sp=Math.max(TO[j+1]-TO[j],j>0?TO[j]-TO[j-1]:0);
    y=Math.min(y,this.capY(ctx.capL,q.x,y,q.z,sp)); }
   if(v===1){
    const sp=pick(TREE,w,u,"woodland"), lod=Math.abs(off)>45?1:0;
    switch(sp){
     case "desertoak": PR.desertoak(bs,q.x,y,q.z); break;
     case "pandanus": PR.pandanus(bs,q.x,y,q.z); break;
     case "palm": PR.palm(bs,q.x,y,q.z,0.8); break;
     default: PR.tree(bs,q.x,y,q.z,sp,1,lod);
    }
   } else {
    const sp=pick(SHRUB,w,u,"mulga");
    if(sp==="saltbush") PR.saltbush(bs,q.x,y,q.z,1.3); else PR.mulga(bs,q.x,y,q.z,0.6+0.5*H(off,kmi),Math.abs(off)>60?1:0);
   }
  }
 });
},
/* 道の上の距離 s → 植生データを引く実際の km (時間を縮めた区間は dataTrees と同じく、チャンクの真ん中の実際の道を等倍で) */
dataKm(view,s){
 let c=this._dkC; const C=view.road.chunks;
 if(!c||c.mesh.parent==null||s<c.startS||s>=c.endS){ c=null; for(const q of C) if(s>=q.startS&&s<q.endS){ c=q; break; } this._dkC=c; }
 if(!c) return view.kmOfS(s); const u=c.mesh.userData, L=(c.endS-c.startS)/1000;
 if(u.kmA==null||!((u.kmB-u.kmA)>L*1.2)) return view.kmOfS(s);
 return (u.kmA+u.kmB)/2-L/2+(s-c.startS)/1000; },
/* 実際の木のデータが後から読めたとき: 木なしで作ったチャンクに木を足す */
treeOverlay(view,chunk){
 const grp=chunk.mesh, u=grp.userData; if(!u.treeMiss) return; u.treeMiss=false;
 const bs=new BatchSet(), ctx={view,grp,bs,signs:[],s0:chunk.startS,s1:chunk.endS,kmA:u.kmA,kmB:u.kmB,branches:[]};
 if(view.streetProbe){ bs.reflectors=u.reflectors||(u.reflectors=[]); view.streetProbe.road=null; }
 ctx.stations=this.stationLots(view,ctx.s0,ctx.s1,420);
 this.buildOcc(ctx); this._ctxOcc=ctx.occ; this._capT=this.capGround(chunk.mesh); this.buildSurf(ctx); this.flushKerbs(ctx); this.flushNames(ctx); this.guardPR(); this._guard=ctx; this._bOcc=u.bOcc||null;
 if(typeof Collide!=="undefined") Collide.owner=grp;
 srand(Math.floor(u.kmA*1000)+Math.floor(chunk.startS)*7+29);
 try{ if(TreeData.state(u.kmA,u.kmB)==="ok") this.dataTrees(ctx); else this.flora(ctx,"near"); } finally{ this._ctxOcc=null; this._capT=null; this._guard=null; this._bOcc=null; if(typeof Collide!=="undefined") Collide.owner=null; }
 const g=new THREE.Group(); bs.toGroup(g); grp.add(g);
},
/* 衛星画像の建物 (js/data/route-buildings.js) を使う所か: 実寸で描く区間 (町・等倍ゾーン・時間 ×1) */
realBld(km){ return typeof ROUTE_BUILDINGS!=="undefined"&&ROUTE_BUILDINGS.length>0&&P.mode==="race"&&(Route.real(km)||Route.base<=1)
  &&!(typeof ROUTE_BUILDINGS_SKIP!=="undefined"&&ROUTE_BUILDINGS_SKIP.some(r=>km>=r[0]&&km<=r[1])); },   /* 町の経路の始点が無い町 (データなし) は今の決まりの家 */
/* Adelaide の市内: 実際の横の距離 (OSM の道の線 = 自車線側の車道の中央から) → at() に渡す値。at() は広い道の分だけ外へずらすので、その分を戻す。
 half: 建物の奥行きの半分 (歩道にかかる時は、歩道のすぐ外まで寄せる) */
trueOff(view,km,off,half=0){
 const p=view.roadPoint(clamp(view.sOfKm(km),0,view.road.builtS-0.01)), SH=view.SHOULDER, L=p.L||5, R=p.R||5, sg=off<0?-1:1, a=Math.abs(off), t=off<0? a+L/2-(L-5) : a-L/2-(R-5);
 return sg*Math.max(t,Math.min(a,SH+4.3+half));
},
/* Adelaide の市内と途中の町の裏通り (js/data/adelaide-streets.js・town-streets.js の実際の線): 歩道・縁石の帯の上に車道。路上駐車と街路樹 (近い所だけ)。
 点は本線の線と同じ平面の座標 → この区画の本線の位置・向きに合わせて回して置く。ゲームの枝道・交差点・本線に重なる所は切り、残った短い切れ端は描かない */
// ラウンドアバウトの中心 (js/data/town-streets.js の座標: 東・北 m) と、route-osm.js の方位の基準 (tools/town-frames.json の b0)。流入路の線と町の道が重なる位置
RAB_EN:{"Alice Springs":[-962.1,-3387.6,2.528742], "Port Augusta":[2361.7,-1916.5,2.39849]},
cityStreets(ctx){
 const {view,bs,s0,s1,kmA,kmB}=ctx, adl=typeof ADELAIDE_STREETS!=="undefined"&&kmB>=ADELAIDE_STREETS.km0, D= adl? ADELAIDE_STREETS : typeof TOWN_STREETS!=="undefined"? TOWN_STREETS.find(t=>kmB>=t.km0&&kmA<=t.km1) : null; if(!D||P.mode!=="race"||kmB<D.km0||kmA>D.km1||!this.realBld((kmA+kmB)/2)) return;
 const links=adl&&!ctx.town&&typeof Collide!=="undefined"&&GFX.key()!=="low"?[]:null;
 const low=GFX.key()==="low", MAX=low?160:420, end=view.road.builtS-1, buf={}, SH=view.SHOULDER, cs=ctx.bOcc&&ctx.bOcc.CS;
 const frame=nd=>{ const s=view.sOfKm(nd[0]), p=view.roadPoint(clamp(s,0,end)), a=view.roadPoint(clamp(s-10,0,end)), b=view.roadPoint(clamp(s+10,0,end)), h=Math.atan2(b.x-a.x,-(b.z-a.z))-nd[3]; return {x:p.x,z:p.z,c:Math.cos(h),n:Math.sin(h),nd}; };
 const nk=Math.round(((kmA+kmB)/2-D.node[0][0])/0.05), ok=nd=>{ const s=view.sOfKm(nd[0]); return s>12&&s<end-12; }; let nd=null;
 for(let j=0;j<40&&!nd;j++) for(const q of [nk-j,nk+j]) if(!nd&&D.node[q]&&ok(D.node[q])) nd=D.node[q]; if(!nd) return;
 const F=frame(nd), W0=(e,n)=>{ const x=e-F.nd[1], y=n-F.nd[2]; return {x:F.x+x*F.c+y*F.n, z:F.z-(y*F.c-x*F.n)}; }, rb=[], armE=[];
 // ラウンドアバウトの周り: 流入路 (roundabouts()) とつながるよう、円の中心が合うように寄せる (130 m まで全部、330 m で 0)
 if(!adl) for(const t of OsmRoute.towns) for(const r of t.rabs||[]){ const k0=r.ks[0][0], s=view.sOfKm(k0); if(k0<D.km0||k0>D.km1||!Route.real(k0)||s<12||s>end-12) continue;
  const m=this.RAB_EN[D.name]; if(!m) continue; const g=this.rabGeo(view,t,r), h=g.off-m[2]; rb.push([m[0],m[1],g.C.x,g.C.z,Math.cos(h),Math.sin(h)]);
  for(const a of r.arms) if(!a[2]&&a[5].length>1){ const [q,o]=a[5].slice(-2).map(([b,rr])=>({x:g.C.x+Math.sin(b+g.off)*rr,z:g.C.z-Math.cos(b+g.off)*rr})), d=Math.hypot(o.x-q.x,o.z-q.z)||1; armE.push({x:o.x,z:o.z,ux:(o.x-q.x)/d,uz:(o.z-q.z)/d,w:a[1],y:g.P0.y}); } }   // 流入路の外側の端: 位置・外向き・半幅
 const W=(e,n)=>{ const q=W0(e,n); for(const [ce,cn,x,z,co,si] of rb){ const u=clamp((330-Math.hypot(e-ce,n-cn))/200,0,1), w=u*u*(3-2*u); if(w<=0) continue; const a=e-ce, b=n-cn; return {x:q.x+(x+a*co+b*si-q.x)*w,z:q.z+(z-b*co+a*si-q.z)*w}; } return q; };
 const lk=adl||biomeAt((kmA+kmB)/2).urban?"road_urban":"road_rural";   // 町の外と途中の町: 本線・円の流入路と同じ路面
 for(const l of D.line){ const w=l[0]/20; let n=(l.length-1)/4; let k0=1e9,k1=-1e9; for(let i=0;i<n;i++){ const k=D.km0+l[3+i*4]/1000; k0=Math.min(k0,k); k1=Math.max(k1,k); } if(k1<kmA||k0>kmB) continue;
  const V=[], Q=[]; for(let i=0;i<n;i++){ const k=D.km0+l[3+i*4]/1000, o=l[4+i*4]; V.push([k,o]); if(k<kmA-0.6||k>kmB+0.6||Math.abs(o)>MAX&&!(Math.abs(o)<420&&rb.some(q=>Math.hypot(l[1+i*4]/10-q[0],l[2+i*4]/10-q[1])<300))){ Q.push(null); continue; } const q=W(l[1+i*4]/10,l[2+i*4]/10); q.y=this.at(view,Math.min(view.sOfKm(k),end),o).y; this.capAt(ctx,q); Q.push(q); }
  // 本線の手前 (点の間隔 14 m の分) で終わる道は、路端まで延ばしてつなぐ
  if(!adl) for(const e of [0,1]){ const i=e?V.length-1:0, j=e?i-1:1, a=V[i], b=V[j], qa=Q[i], qb=Q[j]; if(!b||!qa||!qb||Math.sign(a[1])!==Math.sign(b[1])) continue;
   const p=view.roadPoint(clamp(view.sOfKm(a[0]),0,end)), ed=(a[1]<0?p.L:p.R)-.3, da=Math.abs(a[1]), db=Math.abs(b[1]), gain=db-da; if(da<=ed||gain<2.5) continue;
   const t=(da-ed)/gain, len=Math.hypot(qa.x-qb.x,qa.z-qb.z); if(t*len>20||len<1) continue; const k=a[0]+(a[0]-b[0])*t, q={x:qa.x+(qa.x-qb.x)*t,z:qa.z+(qa.z-qb.z)*t}, v=[k,Math.sign(a[1])*ed];
   q.y=this.at(view,Math.min(view.sOfKm(k),end),v[1]).y; if(!Number.isFinite(q.y)) continue; if(e){ V.push(v); Q.push(q); } else { V.unshift(v); Q.unshift(q); } n++; }
  // 本線から離れて走る反対車線 (幅 7 m の幹線) が小川を渡る所: 谷に下ろさず、両岸を結ぶ橋にする
  const span=[]; if(rb.length&&l[0]===70) for(let i=1;i<n;i++){ if(!Q[i]||!Q[i-1]||Q[i].y>Q[i-1].y-.8) continue; let j=i; while(j<n&&Q[j]&&Q[j].y<Q[i-1].y-.8) j++; if(j>=n||!Q[j]||j-i>8) break; const a=Q[i-1], b=Q[j]; for(let m=i;m<j;m++) Q[m].y=a.y+(b.y-a.y)*(m-i+1)/(j-i+1); for(let m=i-1;m<j;m++) span[m]=1; i=j; }
  // アデレード: 本線の歩道 (路面 +0.15) を横切る所は、歩道に埋もれないよう歩道の上に出す。歩道の外の端に点を足し、そこから外は元の高さへ下る
  if(adl){ const T=SH+1.4, ry=k=>view.roadPoint(clamp(view.sOfKm(k),0,end)).y; for(let i=0;i+1<Q.length;i++){ const a=Q[i], b=Q[i+1], oa=V[i][1], ob=V[i+1][1]; if(!a||!b) continue; const c=[-T,T].filter(t=>(t-oa)*(t-ob)<0&&Math.abs(t-oa)>.4&&Math.abs(t-ob)>.4).sort((p,q)=>Math.abs(p-oa)-Math.abs(q-oa))[0]; if(c===undefined) continue;
    const f=(c-oa)/(ob-oa), k=V[i][0]+(V[i+1][0]-V[i][0])*f; V.splice(i+1,0,[k,c]); Q.splice(i+1,0,{x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f,z:a.z+(b.z-a.z)*f}); n++; }
   Q.forEach((q,i)=>{ if(q&&Math.abs(V[i][1])<=T+.01) q.y=Math.max(q.y,ry(V[i][0])+.055); }); }
  const N=Q.map((q,i)=>{ const a=Q[i-1]||q, b=Q[i+1]||q; if(!q) return null; const dx=b.x-a.x, dz=b.z-a.z, d=Math.hypot(dx,dz)||1; return [-dz/d,dx/d]; });
  const L=[], free=[], own=[]; for(let i=0;i+1<n;i++){ const a=Q[i], b=Q[i+1]; L[i]=a&&b? Math.hypot(b.x-a.x,b.z-a.z) : 0;   // 線分ごとに、枝道・本線に重ならないか (両端と中)
   free[i]=0; if(!(a&&b&&L[i]>0.2&&L[i]<40)) continue; const big=l[0]===70, hit=f=>this.surfHit(ctx,a.x+(b.x-a.x)*f,a.z+(b.z-a.z)*f,big?w*0.8:0.2); let lo=0, hi=1;   // free: [始, 終] の割合。片方の端だけ重なる線分は、路面の端まで
   const ha=hit(0), hb=hit(1); if(ha&&hb) continue; if(ha!==hb){ let u=ha?1:0, v=ha?0:1; for(let q=0;q<6;q++){ const c=(u+v)/2; if(hit(c)) v=c; else u=c; } if(ha) lo=u; else hi=u; }
   if([0.25,0.5,0.75].some(f=>hit(lo+(hi-lo)*f))||(hi-lo)*L[i]<0.6) continue; free[i]=[lo,hi]; }
  for(let i=0;i+1<n;i++) if(free[i]){ let j=i, t=0; while(j+1<n&&free[j]&&(j===i||free[j][0]===0&&free[j-1][1]===1)){ t+=L[j]*(free[j][1]-free[j][0]); j++; } if(t<30&&(l[0]===70||i>0||j<n-1||free[i][0]>0||free[j-1][1]<1)) for(let m=i;m<j;m++) free[m]=0; else if(t<150){ const c=(i+j-1)>>1; for(let m=i;m<j;m++) own[m]=(V[c][0]+V[c+1][0])/2; } i=j-1; }   // 切れ端
  // 円の流入路の端とのすき間 (重なりを調べる余白の分) を埋める
  for(let i=0;i+1<n;i++) if(free[i]&&rb.length){ const f=free[i], near=u=>rb.some(q=>{ const d=Math.hypot(Q[i].x+(Q[i+1].x-Q[i].x)*u-q[2],Q[i].z+(Q[i+1].z-Q[i].z)*u-q[3]); return (d>75&&d<200)||(l[0]===70&&d>330); }), g=(l[0]===70&&V[i][0]>k1-.03?9:5)/L[i]; if((f[0]>0||(i>0&&!free[i-1]))&&near(f[0])) f[0]-=g; if((f[1]<1||(i+2<n&&!free[i+1]))&&near(f[1])) f[1]+=g; }
  // 流入路の端との間を、幅と向きを合わせた面で継ぐ
  if(armE.length) for(let i=0;i+1<n;i++) if(free[i]) for(const e of [0,1]){ if(e? free[i][1]>=1&&free[i+1] : free[i][0]<=0&&free[i-1]) continue; const f=free[i][e], m=view.sOfKm(own[i]!=null?own[i]:(V[i][0]+V[i+1][0])/2); if(m<s0||m>=s1) continue;
   const x=Q[i].x+(Q[i+1].x-Q[i].x)*f, z=Q[i].z+(Q[i+1].z-Q[i].z)*f, y=Q[i].y+(Q[i+1].y-Q[i].y)*f, dx=(Q[i+1].x-Q[i].x)/L[i]*(e?1:-1), dz=(Q[i+1].z-Q[i].z)/L[i]*(e?1:-1); let E=null, bd=20;
   for(const a of armE){ const d=Math.hypot(a.x-x,a.z-z); if(d<bd&&dx*a.ux+dz*a.uz<-.7){ bd=d; E=a; } } if(!E) continue;
   const B=buf[lk]||(buf[lk]={p:[],u:[],i:[]}), j=B.p.length/3, nn=N[i+e], sg=-E.uz*nn[0]+E.ux*nn[1]>0?1:-1, ex=-E.uz*sg, ez=E.ux*sg, past=(x-E.x)*E.ux+(z-E.z)*E.uz;   // past: 道の端が流入路の端より外にある距離
   if(past<-3.5) continue; const wide=w>E.w+.5, on=(d,h,up)=>[E.x-E.ux*d,E.z-E.uz*d,ex*h,ez*h,E.y+up], R=[[x,z,nn[0]*w,nn[1]*w,y+.1],...(past>.5?[on(0,wide?w:E.w,.03)]:[]),wide?on(12,E.w-.2,.02):on(5.5,E.w,.02)]; let v=0;   // 道のほうが広いときは 12 m かけて絞る
   R.forEach(([a,b,c,d,h],r)=>{ if(r) v+=Math.hypot(a-R[r-1][0],b-R[r-1][1]); for(const k of [-1,1]){ B.p.push(a+c*k,h,b+d*k); B.u.push(lk==="road_rural"?.25+.12*k:.23+.04*k,v/12); } if(r){ const q=j+r*2-2; B.i.push(q,q+1,q+2,q+1,q+3,q+2); } }); }
  let run=0;
  for(let i=0;i+1<n;i++){ if(!free[i]) continue; const A=Q[i], Bq=Q[i+1], cut=f=>f===0?A:f===1?Bq:{x:A.x+(Bq.x-A.x)*f,y:A.y+(Bq.y-A.y)*f,z:A.z+(Bq.z-A.z)*f}, a=cut(free[i][0]), b=cut(free[i][1]), Li=L[i]*(free[i][1]-free[i][0]), m=view.sOfKm(own[i]!=null?own[i]:(V[i][0]+V[i+1][0])/2); run+=Li; if(m<s0||m>=s1) continue;   // 区画の受け持ちは線分の中点 (150 m 未満の道はまとめて 1 つの区画) で
   const mx=(a.x+b.x)/2, mz=(a.z+b.z)/2;
   if(span[i]) bs.get("solid").add(tpl("boxC"),M4(mx,(a.y+b.y)/2-0.4,mz,w*2+1.6,0.9,Li+0.3,-Math.atan2(b.x-a.x,-(b.z-a.z))),linCol(0xbab7ae));
   const low0=t=>free[i][t]!==t&&Math.abs(V[i][1]+(V[i+1][1]-V[i][1])*free[i][t])<=SH+1;   // 本線の歩道の中で終わる端 (裏通りの歩道は下へ隠す)
   for(const [key,h,y] of adl?[["pavement",w+1.7,0.05],["road_urban",w,0.12]]:[[lk,w,0.1]]){ const B=buf[key]||(buf[key]={p:[],u:[],i:[]}), j=B.p.length/3;
    const side=(q,nn,e)=>[q.x+nn[0]*h*e,q.z+nn[1]*h*e], trim=(q,nn,e)=>{ const A0=side(q,nn,e); if(adl||!this.mainHit(view,A0[0],A0[1],-.25)) return A0; const O=q===a?side(b,N[i+1],e):side(a,N[i],e); let u=0, t=1; if(this.mainHit(view,O[0],O[1],-.25)) return O; for(let g=0;g<7;g++){ const c=(u+t)/2; if(this.mainHit(view,A0[0]+(O[0]-A0[0])*c,A0[1]+(O[1]-A0[1])*c,-.25)) u=c; else t=c; } return [A0[0]+(O[0]-A0[0])*t,A0[1]+(O[1]-A0[1])*t]; };   // 斜めに着く道の角が本線の上へはみ出さないよう、本線の端で切る
    for(const [q,nn,v] of [[a,N[i],run-Li],[b,N[i+1],run]]) for(const e of [-1,1]){ const sp=trim(q,nn,e); B.p.push(sp[0],q.y+(key==="pavement"&&low0(q===b?1:0)?-.1:y),sp[1]); B.u.push(key==="pavement"?e*h/1.8:lk==="road_rural"?0.25+0.12*e:adl?4.05+h*(e+1)/20:0.23+0.04*e,key==="pavement"?v/1.8:v/12); }
    B.i.push(j,j+1,j+2,j+1,j+3,j+2);
    if(adl&&key==="road_urban") for(const t of [0,1]) if(low0(t)){   // 本線の路面の端へ下りる斜面 (縁石の切り下げ)
     const q=t?b:a, ux=(b.x-a.x)/Li*(t?1:-1)*.55, uz=(b.z-a.z)/Li*(t?1:-1)*.55, py=view.roadPoint(clamp(view.sOfKm(V[i][0]+(V[i+1][0]-V[i][0])*free[i][t]),0,end)).y, m=B.p.length/3; for(const r of [0,1]) for(const e of [-1,1]){ const nn=N[i+t]; B.p.push(q.x+nn[0]*h*e+ux*r,r?py+.004:q.y+y,q.z+nn[1]*h*e+uz*r); B.u.push(4.05+h*(e+1)/20,(run+r)/12); } B.i.push(m,m+1,m+2,m+1,m+3,m+2); } }
   if(cs) for(let t=0;t<=Li;t+=cs) for(let e=-w-1;e<=w+1;e+=cs/2){ const f=t/Li; ctx.bOcc.cells.add(Math.floor((a.x+(b.x-a.x)*f+N[i][0]*e)/cs)+","+Math.floor((a.z+(b.z-a.z)*f+N[i][1]*e)/cs)); }
   const hj=Math.abs(Math.sin(V[i][0]*8123+V[i][1]*31.7)*43758.5)%1, of=Math.min(Math.abs(V[i][1]),Math.abs(V[i+1][1]));
   if(links&&of>SH+10&&of<130){
    links.push({a,b,w,line:l,seed:Math.floor(hj*10000),edge:!free[i-1]||!free[i+1]});
   }else if(!low&&l[0]>70&&l[0]<80&&Li>7&&of>SH+22&&of<200&&hj<0.3){ const e=hj<0.15?1:-1; PR.car(bs,mx+N[i][0]*(w-1.1)*e,(a.y+b.y)/2+0.12,mz+N[i][1]*(w-1.1)*e,Math.atan2(b.x-a.x,b.z-a.z)+(e>0?0:Math.PI),hj<0.05,[0xeeeae4,0x5e6c75,0xa5a5a5,0x792921,0xf4f3ed,0x354555,0x1d2a44][Math.floor(hj*331)%7]); } } }
 if(links) AdelaideStreets.sideStreets(this,ctx,links);
 for(const k in buf){ const B=buf[k], g=new THREE.BufferGeometry(), nv=B.p.length/3; g.setAttribute("position",new THREE.Float32BufferAttribute(B.p,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(B.u,2));
  g.setAttribute("normal",new THREE.Float32BufferAttribute(new Float32Array(nv*3).map((_,i)=>i%3===1?1:0),3)); g.setAttribute("color",new THREE.Float32BufferAttribute(new Float32Array(nv*3).map((_,i)=>k==="pavement"?(adl?[.485,.456,.392][i%3]:.72):.95),3));
  const I=B.i; for(let i=0;i<I.length;i+=3){ const P3=(j)=>[B.p[j*3],B.p[j*3+2]], [a,b,c]=[P3(I[i]),P3(I[i+1]),P3(I[i+2])]; if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>0){ const t=I[i+1]; I[i+1]=I[i+2]; I[i+2]=t; } }   // 上向きに
  g.setIndex(I); const m=new THREE.Mesh(g,SceneMats.get(k).mat); m.receiveShadow=true; m.matrixAutoUpdate=false; m.name="cityStreets"; ctx.grp.add(m); }
},
/* 実際の建物を、実際の位置・大きさ・向きで置く。決まりで置く家 (urban・townOverlay) は、この区間では置かない */
dataBuildings(ctx){
 const {view,bs,s0,s1,kmA,kmB}=ctx, B=typeof ROUTE_BUILDINGS!=="undefined"? ROUTE_BUILDINGS : null; if(!B||P.mode!=="race") return;
 let lo=0, hi=B.length; while(lo<hi){ const m=(lo+hi)>>1; if(B[m][0]<kmA) lo=m+1; else hi=m; }
 const MAX=900, cells=new Set(), CS=4, led=this._bld||(this._bld=[]);
 ctx.bOcc={cells,CS};
 // 道の終わり (ゴールの先) の塊: 道より先の建物 (公園の向こうの町) は、道の終わりからまっすぐ延ばした線の上に置く
 const endS=view.road.builtS-1, tail=P.mode==="race"&&typeof RP_FINISH_PARK!=="undefined"&&s1>=endS-0.5&&view.kmOfS(endS)>=TOTAL_KM-0.001;
 let fx=0, fz=0; if(tail){ const a=view.roadPoint(endS-5), b=view.roadPoint(endS), d=Math.hypot(b.x-a.x,b.z-a.z)||1; fx=(b.x-a.x)/d; fz=(b.z-a.z)/d; }
 for(let i=lo;i<B.length&&(B[i][0]<kmB||tail);i++){
  let [km,off,L,W,rel,hd]=B[i]; if(km>3018.9&&Math.abs(off)<=MAX) off=this.trueOff(view,km,off,Math.abs(Math.sin(rel))*L/2+Math.abs(Math.cos(rel))*W/2);
  const cls=B[i][6]||0, roof=B[i][7]||0, parts=B[i][8]; if(Math.abs(off)>MAX||!this.realBld(Math.min(km,TOTAL_KM))) continue;
  const s=view.sOfKm(km), past=tail&&s>=endS; if(s<s0||(!past&&(s>=s1||s>=endS))) continue;
  if(typeof Town!=="undefined"&&Town.own(km,off)||this.pavedSite(view,s,off)||this.waterSite(view,s,off)||this.csZone(km,off)||this.salt(km,off)) continue;
  const q=this.capAt(ctx,past? this.at(view,endS,off) : this.at(view,s,off)), sg=Math.sign(off)||1;
  if(past){ q.x+=fx*(s-endS); q.z+=fz*(s-endS); }
  if(km<DarwinSq.KM&&DarwinSq.owns(q.x,q.z)) continue;   // スタート地点のまわりの建物は輪郭どおりに置いてある
  let ry=Math.PI/2-q.h-rel;   // 長い向き = 道の向きから rel (時計回り)
  if(Math.sin(ry)*(-q.nx*sg)+Math.cos(ry)*(-q.nz*sg)>0) ry+=Math.PI;   // ローカル -z を道の側へ
  const c=Math.cos(ry), sn=Math.sin(ry), P2=(lx,lz)=>[q.x+lx*c+lz*sn, q.z-lx*sn+lz*c];
  // 路面に掛からないか: 建物全体 (と部分) の中を 3 m 以下の間隔で調べる (細長い建物が道を横切ると、角と中心だけでは間を道がすり抜ける)
  const cover=(Pf,l,w)=>{ const na=Math.max(2,Math.ceil(l/3)), nb=Math.max(2,Math.ceil(w/3));
   for(let ia=0;ia<=na;ia++) for(let ib=0;ib<=nb;ib++){ const [px,pz]=Pf((ia/na-0.5)*l,(ib/nb-0.5)*w);
    if(this.surfHit(ctx,px,pz,1.0)||this.inRab(view,px,pz)||this.ovalHit(view,px,pz)||!this.roadClear(view,px,pz,s)) return true; } return false; };
  let hit=cover(P2,L,W);
  if(!hit&&parts&&parts.length>=8) for(let j=0;j+3<parts.length&&!hit;j+=4){ const sp=view.sOfKm(km+parts[j]/1000); if(past||sp>=endS) continue; const qp=this.at(view,Math.max(0,sp),off+parts[j+1]);
   hit=cover((lx,lz)=>[qp.x+lx*c+lz*sn, qp.z-lx*sn+lz*c],parts[j+2],parts[j+3]); }
  if(hit) continue;
  const R=Math.min(L,W)/2; if(led.some(b=>!b.data&&(b.x-q.x)**2+(b.z-q.z)**2<(R+b.r)**2*0.72)) continue;   // CS の会場などの建物と重ならない
  const A=L*W, h=hd>0? hd : -1, tallH=h>11&&A>150;
  // 種類 (OSM の building=*): 1 家 2 物置・車庫 3 倉庫・工場 4 店・事務所 5 学校・教会など 6 集合住宅 7 屋根だけ。0 = 不明 (大きさ・高さから)
  const kind= cls===1? (A<28?"small":A>400?"big":"house") : cls===2? (A<80?"small":"big") : cls===3? (A<28?"small":"big")
   : cls===4? (tallH?"tall":A<60?"house":"big") : cls===5? (tallH?"tall":"big") : cls===6? ((h>8||A>300)?"tall":"house") : cls===7? "canopy"
   : A<28? "small" : tallH? "tall" : (A>(km>3018?620:320)||L/W>3.2)? "big" : "house";   // Adelaide の市内: 種類が不明の 600 m2 くらいまでは大きな家・長屋
  const H= kind==="small"? 2.3 : kind==="canopy"? clamp(h>0?h:4.5,3,8) : kind==="tall"? clamp(h>0?h:9,8,90) : kind==="big"? clamp(h>0?h-0.8:5.5,3.6,12) : (h>7.2? 5.6 : 2.7);
  const reg= km>2900? "adl" : km<60? "dwn" : "out", det=Math.abs(off)<(km>=2991?110:220);
  // 部分 (L 字などを分けた四角): それぞれ道の km・横の距離で置く。無ければ全体を 1 つの四角で
  const pc=[]; if(parts&&parts.length>=8) for(let j=0;j+3<parts.length;j+=4){ const sp=view.sOfKm(km+parts[j]/1000), op=off+parts[j+1];
   const qp=this.capAt(ctx,past? this.at(view,endS,op) : this.at(view,Math.max(0,Math.min(sp,endS)),op)); if(past){ qp.x+=fx*(sp-endS); qp.z+=fz*(sp-endS); }
   pc.push({x:qp.x,y:qp.y,z:qp.z,L:parts[j+2],W:parts[j+3],d:Math.abs(op)-parts[j+3]/2}); }
  if(!pc.length) pc.push({x:q.x,y:q.y,z:q.z,L,W,d:Math.abs(off)-W/2});
  /* 見えている地面より下に置かない: できている地面の高さと、道が曲がって近くを通り直す所 (あとで作る区間) の地面の高さに合わせる */
  if(!past){ const T=this.groundTop(ctx), Z=view.road.pts; for(const p of pc){ const g=T(p.x,p.z); let y=g===null?p.y:g, bd=1e9, bi=-1; for(let j=0;j<Z.length;j+=6){ const d=(Z[j].x-p.x)**2+(Z[j].z-p.z)**2; if(d<bd){ bd=d; bi=j; } }
    const s2=bi*view.SEG; if(bi>=0&&Math.abs(s2-s)>60&&bd<(Math.abs(off)*.85)**2){ const c=Z[bi], y2=this.at(view,s2,(p.x-c.x)*Math.cos(c.h)+(p.z-c.z)*Math.sin(c.h)).y; if(Number.isFinite(y2)) y=Math.max(y,y2); } if(y-p.y>.7) p.y=y-.1; } }
 const yLo=Math.min(...pc.map(p=>p.y)), yHi=Math.max(...pc.map(p=>p.y)), yb=yHi-yLo>.9? yHi-.35 : yLo, front=pc.reduce((m,p)=>p.d<m.d?p:m,pc[0]);
  const shop= kind==="big"&&front.d<26&&A<2500&&(cls===4||OsmRoute.townAt(km)||km<60||km>2900);
  // アデレードの幹線沿いの店 (道の端から 20 m 以内・道に平行に近い): 2 階建ての古い店並び。ひさしは建物の前 (車道には出さない)
  const hnF=Math.abs(Math.sin(rel))*L/2+Math.abs(Math.cos(rel))*W/2, gap=Math.abs(off)-hnF-view.SHOULDER;
  const her= reg==="adl"&&!past&&(km<3022||cls===4)&&gap>1.6&&gap<20&&A<1800&&(cls===4&&A>=40||cls===0&&A>=120)&&(kind==="house"||kind==="big")&&Math.abs(Math.sin(rel))<0.5? Math.min(3,gap-0.6) : 0;
  const special=km>3025&&km<3026&&Adelaide.special(ctx,B[i],q,ry);
  let marked=false;
  if(km>=2990&&km<3024.7&&!past&&(kind==="house"||kind==="big")&&gap>0&&gap<26&&Math.abs(off)<60&&!(km===3019.402&&B[i][1]===-82.3)){
   const retail=!!her||cls===4||shop, seed=Math.round(km*1000+Math.abs(off));
   const width=Math.abs(Math.sin(rel))>.71?W:L;
   marked=AdelaideStreets.lot(this,ctx,s,off,gap,width,retail,seed);
   if(retail&&GFX.key()!=="low"){
    const junction=view.branches.find(b=>Math.abs(b.sJ-s)<width*.5+38);
    if(junction) AdelaideStreets.corner(ctx,front,ry,her?7:H,rel,seed,q.h,junction.sJ-s);
   }
  }
  for(const p of pc){
   const one=p===front; if(yb-p.y>.25&&!special&&kind!=="canopy") bs.get("solid").add(tpl("box"),M4(p.x,p.y-.6,p.z,p.L+.1,yb-p.y+.6,p.W+.1,ry),linCol(0x9c968a));   // 斜面に建つ建物: 低い側に基礎を見せる
   if(km>=2985&&Math.abs(off)>275&&kind!=="tall"&&kind!=="canopy") Adelaide.distant(bs,p.x,yb,p.z,ry,p.L,p.W,H);
   else if(!special) PR.footprint(bs,p.x,yb-0.05,p.z,ry,p.L,p.W,her?7:H,{kind,reg,det:det&&one,shop:shop&&one,roof,part:pc.length>1,city:km>2998,town:typeof Town!=="undefined"?Town.at(km):null,far:Math.abs(off)>320,heritage:her&&one?her:her?0.0001:0});
   if(one&&km===3019.402&&B[i][1]===-82.3) Adelaide.arcade(ctx,p,yb,ry);
   if(!special&&one&&reg==="adl"&&km>=2991&&gap>2&&gap<30&&Math.abs(Math.sin(rel))>.86&&
      p.W>=5&&p.W<48&&(kind==="house"||kind==="big"))
    Adelaide.frontage(ctx,p,ry,H,kind==="big"||cls===4,rel);
   if(typeof Collide!=="undefined"&&Collide.owner!=null&&kind!=="small"&&kind!=="canopy") Collide.box(p.x,p.z,Math.PI/2-ry,p.L,p.W);
   const P3=(lx,lz)=>[p.x+lx*c+lz*sn, p.z-lx*sn+lz*c];
   for(let a=-p.L/2;a<=p.L/2+0.01;a+=Math.min(CS,p.L/2)) for(let b=-p.W/2;b<=p.W/2+0.01;b+=Math.min(CS,p.W/2)){ const [px,pz]=P3(a,b); cells.add(Math.floor(px/CS)+","+Math.floor(pz/CS)); }   // 木・草を建物の中に置かない
  }
  led.push({x:q.x,z:q.z,r:R,o:ctx.grp,data:true});
  // アデレードの店・倉庫の前の駐車場: 道に平行に近い建物の前 (衛星の 10 m マスで舗装の所) に、建物へ頭を向けて並べる
  if(!marked&&reg==="adl"&&!(km===3019.402&&B[i][1]===-82.3)&&!past&&(kind==="big"||cls===4)&&GFX.key()!=="low"&&typeof TreeData!=="undefined"){
   const cr=Math.abs(Math.cos(rel)), sr=Math.abs(Math.sin(rel)), hn=sr*L/2+cr*W/2, ha=cr*L/2+sr*W/2;   // 道の横向き・道沿いの半分の幅
   const oc=off-sg*(hn+6), n=Math.floor((2*ha-2)/2.7);
   if(Math.abs(oc)-view.SHOULDER>6) for(let j=0;j<n;j++){
    const a=-ha+1+2.7*(j+0.5), hj=Math.abs(Math.sin(km*9301+off*49.3+j*17.1)*43758.5)%1; if(hj>0.62) continue;
    const sc=view.sOfKm(km+a/1000); if(sc<s0||sc>=s1) continue;
    if(TreeData.cls(km+a/1000,oc)!==0) continue;
    const qc=this.at(view,sc,oc); if(qc.blocked||!Number.isFinite(qc.y)||this.surfHit(ctx,qc.x,qc.z,3)||!this.roadClear(view,qc.x,qc.z,sc)) continue;
    if(typeof Collide!=="undefined"&&Collide.test(qc.x,qc.z,qc.h,2.2,4.8)) continue;
    PR.car(bs,qc.x,qc.y,qc.z,qc.face,hj<0.12,[0xeeeae4,0x5e6c75,0xa5a5a5,0x792921,0xf4f3ed,0x354555,0x1d2a44][Math.floor(hj*97)%7]);
   } }
 }
},
// 斜めの駐車枠の中央にそろえる。道路の両側で車体の向きを反転。
parkCar(ctx,s,sd,key,city=false){
 const {view,bs}=ctx, shift=(12.2-view.SHOULDER)*.46;
 const bay=Math.round((s+shift)/3.15)*3.15-shift, off=sd*12.2;
 if(bay<0||bay>=view.road.builtS||this.pavedSite(view,bay,off)||this.waterSite(view,bay,off)||this.brNear(view,bay,4,sd)) return;
 const car=this.at(view,bay,off);
 if(this.surfHit(ctx,car.x,car.z,2.8)) return;
 const paint=city?[0xeeeae4,0x5e6c75,0xa5a5a5,0x792921,0xf4f3ed,0x354555][Math.floor(key*13)%6]:null;
 PR.car(bs,car.x,car.y,car.z,car.face-sd*Math.atan(.46),key>.69,paint);
},
// 沿道の店舗。実際の脇道・合流・CS・橋と重なる区画は空け、従来の建物台帳と当たり判定を通す。
mainStreet(ctx,style){
 const {view,bs,s0,s1}=ctx, opal=style==="opal";
 const pitch=opal?46:32;
 for(const sd of [-1,1]){
  for(let s=Math.ceil((s0-sd*6)/pitch)*pitch+sd*6;s<s1;s+=pitch){
   const km=this.kmOfS(view,s), off=sd*(opal?29:24);
   if(highwayStreet(km)!==style||this.realBld(km)||this.csZone(km,off)||this.brNear(view,s,10,sd)) continue;
   const q=this.at(view,s,off);
   if(q.blockedFar||this.pavedSite(view,s,off)||this.waterSite(view,s,off)||this.surfHit(ctx,q.x,q.z,12)) continue;
   if(!this.roadClear(view,q.x,q.z,s)) continue;
   const key=vnoise(s*.12,sd*23);
   PR.shopStrip(bs,q.x,q.y-.06,q.z,q.face,key>.26?3:2,style);
   if(key>.32&&GFX.key()!=="low") this.parkCar(ctx,s,sd,key);
  }
  for(let s=Math.ceil(s0/28)*28;s<s1;s+=28){
   if(this.brNear(view,s,3,sd)||this.csZone(this.kmOfS(view,s),sd*10)) continue;
   const a=this.clearAt(view,s,sd*7.45,sd);
   if(a&&!opal) PR.streetLight(bs,a.x,a.y,a.z,-sd*a.nx,-sd*a.nz);
   if(opal||s+7>=s1||style==="veranda"&&rnd()<.6) continue;
   const tree=this.clearAt(view,s+7,sd*8.9,sd);
   if(tree) PR.tree(bs,tree.x,tree.y,tree.z,style==="tropical"?"mango":"ghost",.8);
  }
 }
},
townOverlay(ctx){
 const {view,bs,s0,s1}=ctx, SH=view.SHOULDER;
 const lots=[];
 for(let s=s0;s<s1;s+=rndr(16,26)) for(const sd of [-1,1]){
  const km=this.kmOfS(view,s), tk=townKind(km);
  if(!tk) continue;
  const ts=townSize(km);
  if(rnd()>(1.15-ts.dist/ts.r)*ts.dens) continue;
  for(const [oa,ob] of [[SH+16,SH+26],[SH+50,SH+62],[SH+95,SH+120]]){
   if(rnd()<0.35||this.realBld(km)||(oa===SH+16&&ctx.street)) continue;
   const off=sd*rndr(oa,ob), q=this.at(view,s,off), y=q.y-0.05;
   if(q.blockedFar||this.pavedSite(view,s,off)||this.waterSite(view,s,off)||this.csZone(km,off)) continue;
   if(tk==="cooberpedy"){ rnd()<0.5? PR.mullock(bs,q.x,y,q.z,0.6) : PR.houseOutback(bs,q.x,y,q.z,q.face); }
   else if(Math.abs(off)<SH+30 && rnd()<(tk==="alice"||tk==="ptaugusta"?0.3:0.12)) PR.shopStrip(bs,q.x,y,q.z,q.face,2+Math.floor(rnd()*2));
   else PR.houseOutback(bs,q.x,y,q.z,q.face);
   if(rnd()<0.35){ const t=this.at(view,s+rndr(-8,8),off+sd*rndr(6,12)); PR.tree(bs,t.x,t.y,t.z,tk==="alice"?"ghost":"redgum",0.8); }
  }
  if(rnd()<0.08&&!this.realBld(km)&&!ctx.street){ const q=this.at(view,s,sd*(SH+rndr(30,70))); PR.windmill(bs,q.x,q.y,q.z); }
  lots.push(s);
 }
 // 町中の電柱
 if(lots.length>2){
  const poles=[];
  for(let s=Math.ceil(s0/40)*40;s<s1;s+=40){ if(!townKind(this.kmOfS(view,s))) continue;
   const q=this.clearAt(view,s,-(SH+3)-1.3*((this.bayAt(view,s)||{}).l||0),-1); if(!q) continue;
   const pole=this.kmOfS(view,s)>1800?PR.stobie:PR.woodPole;
   poles.push([q.x,pole(bs,q.x,q.y,q.z,-q.h),q.z,q.nx,q.nz]); }
  for(const k of [-0.8,0.8]) this.wires(ctx,poles.map(p=>[p[0]+p[3]*k,p[1],p[2]+p[4]*k]),[0],0.35,0x222222);
 }
},
/* PVの主岩群。道路に沿う位置と路肩からの奥行きは実寸(m)。
   上段は土台の地面を共有し、斜面でも岩の間に隙間を作らない。 */
karlu(ctx,s,side){
 const {view,bs}=ctx, high=GFX.key()==="high";
 // 写真の岩肌を使わない場合は、拡散色だけで赤褐色を出す。
 const granite=PHOTO.use()? (typeof PV!=="undefined"&&PV.on()?0xb4734e:0xa85c36) : 0xb16036;
 const stack=(along,depth,stones)=>{
  const q=this.at(view,s+along,side*(view.SHOULDER+8+depth));
  const radius=stones[0][4];
  if(q.blocked||this.surfHit(ctx,q.x,q.z,radius)) return;
  const ry=Math.PI/2-q.h;
  for(const [id,dx,dy,dz,rx,rySize,rz] of stones){
   const x=q.x+q.fx*dx+q.nx*dz, z=q.z+q.fz*dx+q.nz*dz;
   // 二段の主岩を最も細かくし、周囲の単岩と小岩は面数を抑える。
   const rows=!high||rx<2?8:stones.length===2?12:10;
   const stone=karluStone(id,rows);
   const m=M4(x,q.y+dy,z,rx,rySize,rz,ry);
   // PVと同様、実寸の高さに比例して岩を前後に傾ける。
   m.elements[4]+=q.fx*stone.lean*rySize;
   m.elements[6]+=q.fz*stone.lean*rySize;
   bs.get("boulder").add(stone,m,linCol(granite));
  }
  PR._blob(bs,q.x,q.y,q.z,radius*1.5);
  if(typeof Collide!=="undefined"&&Collide.owner!=null){
   const it=Collide.circle(q.x,q.z,radius);
   if(it){ it.pr="marbles"; it.y=q.y; it.sc=radius/3; }
  }
 };
 // 石ごとに [形、土台からの前・上・右、3軸の半径]
 stack(-5.7,4,[[1,0,0,0,5,2.23,3.7],[2,0.1,4.08,-0.3,3.07,2.45,2.71]]);
 stack(-1.8,2.1,[[3,0,0.64,0,1.26,1.21,1.33]]);
 stack(4.1,5,[[4,0,-0.15,0,4.36,2.78,3.64],[5,0.3,4.47,0,2.73,2.37,2.96]]);
 stack(10,5.6,[[6,0,0.25,0,3.5,2.95,3.35]]);
 stack(-13,7,[[7,0,1,0,3.75,3.7,3.3]]);
 stack(-11,0.4,[[8,0,1,0,1.27,1.8,2.47]]);
 stack(14,12,[[9,0,1.9,0,3.35,3.8,3.9]]);
 // 手前の欠片は高画質のみ。路肩を空け、周辺の植生用の乱数には触れない。
 if(high) for(let i=0;i<18;i++){
  const along=-12+((i*17)%29), depth=6+2.5*Math.sin(4.7*i);
  const q=this.at(view,s+along,side*(view.SHOULDER+depth));
  const r=0.17+0.44*Math.sin(i*2.7)**2;
  if(q.blocked||this.surfHit(ctx,q.x,q.z,r)) continue;
  bs.get("boulder").add(karluStone(6+i%4,4),M4(q.x,q.y,q.z,r*1.15,r*0.68,r,i),linCol(granite));
  PR._blob(bs,q.x,q.y,q.z,r*1.7);
 }
},
features(ctx){
 const {view,bs,s0,s1,kmA,kmB}=ctx, SH=view.SHOULDER;
 for(const f of FEATURES){
  if(kmB<f.km0||kmA>f.km1) continue;
  if(f.id==="devils_marbles"){
   const anchor=view.sOfKm(1090)+5;   // 入口の枝道から離す
   if(s0<=anchor&&anchor<s1) this.karlu(ctx,anchor,f.side);
   for(let i=0;i<34;i++){ const s=rndr(s0,s1); if(this.kmOfS(view,s)<f.km0||this.kmOfS(view,s)>f.km1) continue;
    const sd=f.side||(rnd()<0.5?-1:1), depth=rndr(12,200);
    if(Math.abs(s-anchor)<27&&depth<32) continue;   // 主岩群に別の岩を重ねない
    const q=this.at(view,s,sd*(SH+depth)); PR.marbles(bs,q.x,q.y,q.z,rndr(0.7,1.3)); }
   for(let i=0;i<30;i++){ const s=rndr(s0,s1); if(this.kmOfS(view,s)<f.km0||this.kmOfS(view,s)>f.km1) continue;   // 群れの間に散らばる 1 個ずつの丸い岩
    const sd=f.side||(rnd()<0.5?-1:1), q=this.at(view,s,sd*(SH+rndr(8,220))), r=rndr(0.4,1.4);
    PR.rock(bs,q.x,q.y,q.z,r,0xa84c27); }
  } else if(f.id==="mullock"){
   for(let i=0;i<60;i++){ const s=rndr(s0,s1); if(this.kmOfS(view,s)<f.km0||this.kmOfS(view,s)>f.km1) continue;
    const sd=rnd()<0.5?-1:1, q=this.at(view,s,sd*(SH+rndr(20,420))); const mk=rndr(0.6,1.3); if(!(Math.hypot(q.x-view.roadPoint(s).x,q.z-view.roadPoint(s).z)<170&&typeof Town!=="undefined"&&Town.at(this.kmOfS(view,s)))) PR.mullock(bs,q.x,q.y,q.z,mk); }   // 町の中の道沿いには無い
  }
 }
},
/* 電線/フェンス線 (たるみ付き) */
wires(ctx,pts,heights,sag,color){
 if(pts.length<2) return;
 const v=[];
 for(const hh of heights) for(let i=0;i<pts.length-1;i++){
  const a=pts[i],b=pts[i+1], N=sag<=.03?3:6;
  if(!a||!b) continue; // null で柵を切り、道路の両側を 1 回で描画
  for(let k=0;k<N;k++){
   const t0=k/N,t1=(k+1)/N, s0=sag*4*t0*(1-t0), s1=sag*4*t1*(1-t1);
   v.push(lerp(a[0],b[0],t0),lerp(a[1],b[1],t0)+hh-s0,lerp(a[2],b[2],t0), lerp(a[0],b[0],t1),lerp(a[1],b[1],t1)+hh-s1,lerp(a[2],b[2],t1));
  }
 }
 if(!v.length) return;
 const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(v,3));
 if(!this._lineMats) this._lineMats={};
 const lm=this._lineMats[color]||(this._lineMats[color]=new THREE.LineBasicMaterial({color:new THREE.Color(color).convertSRGBToLinear(),transparent:true,opacity:0.8}));
 const l=new THREE.LineSegments(g,lm); l.matrixAutoUpdate=false; ctx.grp.add(l);
},
/* 点が道路 (本線のどの区間か・分岐道路) の上か → 最も近い道路の点 (外へずらす向きの計算用) か null */
roadHit(view,x,z,pad){
 const P=view.road.pts;
 for(let i=0;i<P.length;i+=2){ const q=P[i], w=Math.max(q.L||5,q.R||5)+pad, dx=x-q.x, dz=z-q.z; if(dx*dx+dz*dz<w*w) return q; }
 for(const b of view.branches){ if(Math.abs(x-b.cx)>b.R+b.half||Math.abs(z-b.cz)>b.R+b.half) continue;
  for(const q of b.pts){ const dx=x-q.x, dz=z-q.z; if(dx*dx+dz*dz<(b.half+pad)**2) return q; } }
 return null;
},
signMesh(ctx,q,kind,text,w,h,postH,off){
 const {bs}=ctx;
 // 道路の上に立たないように: 重なっていれば最寄りの道路から離れる向きに最大 10 m ずらす。だめなら置かない
 if(ctx.view&&kind!=="banner"){ let hit=this.roadHit(ctx.view,q.x,q.z,0.6);
  if(hit){ let ok=false;
   for(let k=1;k<=8&&!ok;k++){ const dx=q.x-hit.x, dz=q.z-hit.z, L=Math.hypot(dx,dz)||1; const nx2=q.x+dx/L*1.3, nz2=q.z+dz/L*1.3;
    q=Object.assign({},q,{x:nx2,z:nz2}); hit=this.roadHit(ctx.view,q.x,q.z,0.6); if(!hit) ok=true; }
   if(!ok) return; } }
 if(kind!=="banner"&&this._guard&&this.surfHit(this._guard,q.x,q.z,0.4)) return;   // 先に通った/後で通る区間の路面の上
 if(kind!=="banner"&&ctx.view&&ctx.s0!=null){ const Z=ctx.view.road.pts, i0=Math.max(0,Math.floor(ctx.s0/ctx.view.SEG)-4), i1=Math.min(Z.length-1,Math.ceil(ctx.s1/ctx.view.SEG)+4); for(let i=i0;i<=i1;i++) if((Z[i].wd||0)>1&&(Z[i].x-q.x)**2+(Z[i].z-q.z)**2<400) return; }   // 水の上の橋には立てない
 const ry=-q.h;
 const posts= w>2.2? [-w*0.35,w*0.35] : [0];
 if(kind!=="banner"){ this._signPlate(ctx,q,kind,text,w,h,postH,ry,posts); return; }
 for(const px of posts) bs.get("solid").add(tpl("box"),M4(q.x+q.nx*px,q.y,q.z+q.nz*px,0.08,postH,0.08,ry),linCol(0x9a9da0));
 if(typeof Collide!=="undefined"&&Collide.owner!=null&&kind!=="banner") for(const px of posts) Collide.circle(q.x+q.nx*px,q.z+q.nz*px,0.12,"solid");
 if(!this._signMats) this._signMats=new Map();
 const key=kind+"|"+text;
 let mat=this._signMats.get(key);
 if(!mat){ mat=new THREE.MeshLambertMaterial({map:signTex(kind,text)}); this._signMats.set(key,mat); }   // 表だけ (裏は下のアルミ板)
 const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),mat);
 m.scale.set(w,h,1); m.position.set(q.x,q.y+postH+h/2-0.1,q.z); m.rotation.y=ry; m.castShadow=true;
 { const bx=-Math.sin(ry)*0.014, bz=-Math.cos(ry)*0.014, y0=q.y+postH-0.1;   // 裏: 灰色のアルミ板と、柱に留める横の金具 2 本
  bs.get("solid").add(tpl("box"),M4(q.x+bx,y0,q.z+bz,w,h,0.018,ry),linCol(0x8d9093));
  for(const t of [0.22,0.78]) bs.get("solid").add(tpl("box"),M4(q.x+bx*2.6,y0+h*t-0.03,q.z+bz*2.6,w*0.92,0.06,0.03,ry),linCol(0x6f7275)); }
 ctx.signs.push(m);
},
/* 標識板: 外形どおりに切り抜いた表 (汚れ・日焼け入り) と同じ形の灰色の裏、亜鉛めっきの丸柱を板の後ろに通し、横の金具で留める */
_signPlate(ctx,q,kind,text,w,h,postH,ry,posts){
 const bx=-Math.sin(ry), bz=-Math.cos(ry), yc=q.y+postH+h/2-0.1, brk=!q.decorative&&typeof Crash!=="undefined"&&ctx.grp;
 const B=ctx.bs, bs={get:(n)=>B.get(brk&&n==="solid"?"solidB":n)}, a0=brk? B.get("solidB").p.length/3 : 0;   // 柱・金具は壊れる物の束へ (倒れるとき抜き出す)
 const top=kind==="warn"? yc+h*0.32 : yc+h*0.4, cols=[];
 for(const px of posts){ const x=q.x+q.nx*px+bx*0.055, z=q.z+q.nz*px+bz*0.055;
  bs.get("solid").add(tpl("cyl8"),M4(x,q.y-1.5,z,0.038,top-q.y+1.5,0.038,ry),linCol(0xa3a8ab));   // 斜面でも柱が浮かないよう地面の下まで
  bs.get("solid").add(tpl("cyl8"),M4(x,top,z,0.042,0.02,0.042,ry),linCol(0x8a8f92)); }
 if(!q.decorative&&typeof Collide!=="undefined"&&Collide.owner!=null) for(const px of posts) cols.push(Collide.circle(q.x+q.nx*px,q.z+q.nz*px,0.12,"solid"));
 const rails= kind==="warn"? [[0.36,0.42],[0.64,0.42]] : [[0.22,0.92],[0.78,0.92]];
 for(const [t,f] of rails) bs.get("solid").add(tpl("box"),M4(q.x+bx*0.03,yc-h/2+h*t-0.03,q.z+bz*0.03,w*f,0.06,0.025,ry),linCol(0x9a9fa2));
 if(!this._signMats) this._signMats=new Map();
 const key=kind+"|"+text+"|w|"+(w/h).toFixed(2); let mat=this._signMats.get(key);
 if(!mat){ const map=signTex(kind,text,true,w/h);
  mat=addRetro(PHOTO.use()? new THREE.MeshStandardMaterial({map,alphaTest:0.5,roughness:0.42,metalness:0.0}) : new THREE.MeshLambertMaterial({map,alphaTest:0.5}),3.5);   // 板は反射シート
  this._signMats.set(key,mat); }
 const bk="back|"+kind+"|"+(w/h).toFixed(1); let bm=this._signMats.get(bk);
 if(!bm){ bm=new THREE.MeshLambertMaterial({map:signBackTex(kind,w/h),alphaTest:0.5}); this._signMats.set(bk,bm); }
 const m=new THREE.Mesh(new THREE.PlaneGeometry(1,1),mat);
 m.scale.set(w,h,1); m.position.set(q.x,yc,q.z); m.rotation.y=ry; m.castShadow=true;
 const b=new THREE.Mesh(m.geometry,bm); b.scale.set(w,h,1); b.position.set(q.x+bx*0.012,yc,q.z+bz*0.012); b.rotation.y=ry+Math.PI; b.castShadow=true;
 ctx.signs.push(m,b);
 if(brk&&cols.length) Crash.regSign(ctx.grp,q.x,q.y,q.z,ry,top-q.y,[m,b],[{bt:B.get("solidB"),a:a0,b:B.get("solidB").p.length/3}],cols);
},
/* 同じ地点に標識が重なるとき、後の標識を 28 m ずつ先へずらす枚数 (制限速度の標識が先)。前後の並びだけで決まるので、どの塊から作っても同じ */
signShift(km,e){
 const near=0.02, isSign=k=>k==="distsign"||k==="warn"||k==="otl"||k==="otl_start"; let n=0;
 for(const [k] of Route.limits()) if(k>0.05&&Math.abs(k-km)<near) n++;
 if(e) for(const o of Route.eventsIn(km-near,km+near)){ if(o===e) break; if(isSign(o.k)) n++; }
 return n*28;
},
roadSigns(ctx){
 const {view,kmA,kmB}=ctx, W=view.ROAD_W;
 const sAt=(k)=>view.sOfKm(k);
 // 野生動物の注意板。路線記録の規制・案内標識とは独立した内陸の景観用。
 if(P.mode==="race"&&!P.event&&typeof Wildlife!=="undefined"&&Wildlife.level()>0){
  for(let k=47*Math.ceil(Math.max(750,kmA)/47);k<Math.min(2650,kmB);k+=47){
   const s=sAt(k), off=-(W+3.35);
   if(this.signShift(k)||Route.eventsIn(k-.04,k+.04).length||townKind(k)||this.brNear(view,s,25,-1)||this.csZone(k,off)||this.waterSite(view,s,off)||this.pavedSite(view,s,off)) continue;
   const q=this.at(view,s,off);
   if(q.blocked||this.inStation(ctx.stations,q.x,q.z,4)||!this.roadClear(view,q.x,q.z,s)) continue;
   this.signMesh(ctx,{...q,decorative:true},"warn","kangaroo",1.3,1.3,1.8);
  }
 }
 // 制限速度標識 (Route Notes の変化点・左側)
 const LM=Route.limits(); for(let i=0;i<LM.length;i++){ const [k,v]=LM[i], nx=LM[i+1]; if(nx&&sAt(nx[0])-sAt(k)<14) continue;   // すぐ次の制限に変わる標識は立てない (縮めた区間で 2 枚が重なる)
  if(k>=kmA&&k<kmB&&k>0.05){ const q=this.at(view,this.signSpot(view,this.offMouth(view,sAt(k),-1),"v"+k),-(W+3.2)); this.signMesh(ctx,q,"speed",String(v),0.9,1.12,1.9); } }
 for(const e of Route.eventsIn(kmA,kmB)){
  let sq=sAt(e.km); if(e.k==="distsign"||e.k==="warn"||e.k==="otl"||e.k==="otl_start") sq+=this.signShift(e.km,e);
  if(e.k==="distsign"||e.k==="otl"||e.k==="otl_start") sq=this.offMouth(view,sq,-1);
  if(e.k==="distsign"){ // 距離標識 (例: "TC 100" = Tennant Creek まで100km)
   const q=this.at(view,this.signSpot(view,sq,"d"+e.km+e.v),-(W+4.0)); { const m=String(e.v).match(/^([A-Z]{1,2}) ?(\d+)$/); if(m&&+m[2]>1) this.signMesh(ctx,q,"green",m[1]+"\n"+m[2],.86,.86,1.25); else this.signMesh(ctx,q,"green",String(e.v).replace(/^([A-Z]) (\d)$/,"$1$2"),1.5,.7,2.0); }   // 距離標: 次の町の頭文字と km の小さな板 (1 本柱)
  } else if(e.k==="hwmarker"&&e.v!=null){ // SA の道路距離ポスト (道路から約10m・1km毎)
   const q=this.at(view,this.signSpot(view,sq,"h"+e.km+e.v),-(W+10)); ctx.bs.get("solid").add(tpl("box"),M4(q.x,q.y,q.z,0.12,1.2,0.12,-q.h),linCol(0xf2f2ee));
   this.signMesh(ctx,q,"banner",String(e.v),0.35,0.25,1.0);
  } else if(e.k==="warn"){
   const q=this.at(view,sq,-(W+3.0)); this.signMesh(ctx,q,"warn",e.v==="CREST"?"CREST":e.v==="FLOOD"?"FLOOD\nWAY":"cow",1.3,1.3,1.8);
  } else if(e.k==="otl"||e.k==="otl_start"){
   const q=this.at(view,sq,-(W+3.4)); this.signMesh(ctx,q,"green","OVERTAKING LANE\n1 km",2.6,1.0,1.9);
  } else if(e.k==="works"){
   for(let k=0;k<14;k++){ const q=this.at(view,sq+k*6,-(W-0.4)); if(typeof PVT!=="undefined"&&PV.on()) PVT.cone(ctx.bs,q.x,q.y,q.z); else ctx.bs.get("solid").add(tpl("cone7"),M4(q.x,q.y,q.z,0.2,0.7,0.2),linCol(0xff6a00)); }
   const q=this.at(view,sq-40,-(W+3.0)); this.signMesh(ctx,q,"warn","ROAD\nWORK",1.3,1.3,1.8);
  } else if(e.k==="gravel"){
   const q=this.at(view,sq-30,-(W+3.0)); this.signMesh(ctx,q,"warn","LOOSE\nGRAVEL",1.3,1.3,1.8);
  } else if(e.k==="tower"){ // 無線塔 (トラス鉄塔)
   const off=(e.v==="R"?1:-1)*(W+rndr(25,60)), q=this.at(view,sq,off);
   for(const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]]) ctx.bs.get("solid").add(tpl("cyl5"),M4(q.x+dx*0.9,q.y,q.z+dz*0.9,0.06,42,0.06,0,-dz*0.02,dx*0.02),linCol(0xc8c8c8));
   for(let k=0;k<14;k++) ctx.bs.get("solid").add(tpl("boxC"),M4(q.x,q.y+k*3,q.z,2*(1-k/16),0.06,2*(1-k/16)),linCol(k%2?0xd23b2b:0xeeeeee));
   ctx.bs.get("solid").add(tpl("box"),M4(q.x+4,q.y,q.z+3,3,2.6,2.4,-q.h),linCol(0xd9d6c8));
  } else if(e.k==="solarfarm"){ // 太陽光パネル群
   const sd=e.v==="R"?1:-1;
   for(let r=0;r<6;r++) for(let k=0;k<5;k++){ const q=this.at(view,sq+k*9-18,sd*(W+28+r*6));
    ctx.bs.get("solid").add(tpl("boxC"),M4(q.x,q.y+1.1,q.z,7.5,0.06,3.0,-q.h,0.45,0),linCol(0x1b2a44));
    ctx.bs.get("solid").add(tpl("box"),M4(q.x,q.y,q.z,0.1,1.0,0.1,-q.h),linCol(0x9a9da0)); }
  }
 }
 // 右左折の路面矢印 (動作の 15 m / 40 m 手前, 曲がる側の車線)
 for(const m of Route.maneuversIn(kmA-0.1,kmB+0.1)){
  if(!/^(L|R|veerL|veerR)$/.test(m.turn)) continue;
  const left=m.turn==="L"||m.turn==="veerL";
  for(const back of [15,40]){
   const sq=sAt(m.km)-back; if(sq<ctx.s0||sq>=ctx.s1) continue;
   const p=view.roadPoint(sq), [,cn]=view.maxCurv(sq,45), effL=Math.min(p.L||5, cn>1/700? 0.9/cn : 1e9);   // 急カーブ手前で路面を細めるクランプと同じ
   const multi=effL>6.2, lat= multi? (left? -(effL-1.75) : -1.75) : -Math.min(2.4,effL/2);
   this.laneArrow(ctx,sq,lat,left?-1:1);
  }
 }
 // 右左折の予告標識 (緑) と動作地点の矢印
 for(const m of Route.maneuversIn(kmA-0.2,kmB)){
  if(!m.name||m.name.startsWith("(")) continue;
  const sq=sAt(m.km)-60;
  if(sq>=ctx.s0&&sq<ctx.s1){ const arrow={L:"← ",R:"→ ",veerL:"↖ ",veerR:"↗ ",rab:"⟳ ",uturn:"",keepL:"↖ ",keepR:"↗ ",keepS:"↑ "}[m.turn]||"";
   const q=this.at(view,sq,-(W+4.2)-1.2*((this.bayAt(view,sq)||{}).l||0)); this.nameSign(ctx,q,m.name,2.2,arrow); }
 }
},
makeBranchMats(){
 this._brMat={
  asph:new THREE.MeshLambertMaterial({color:new THREE.Color(1.5,1.5,1.5),map:roadTex("urban"),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}),
  gravel:new THREE.MeshLambertMaterial({color:new THREE.Color(0x9c7450).convertSRGBToLinear(),map:detailTex(),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2})};
 this._brPv=typeof PV!=="undefined"&&PV.on(); if(this._brPv&&typeof PVG!=="undefined"){ const m=PVG.pad(0x957762,1e6,1e6); m.color.convertSRGBToLinear(); m.side=THREE.DoubleSide; m.polygonOffset=true; m.polygonOffsetFactor=-1; m.polygonOffsetUnits=-2; this._brMat.gravel=m; }   // 未舗装の脇道: 砂利と土の写真
},
/* ---- OSM の橋: 欄干 (全区間) と、下を道路がくぐる立体交差 (橋桁・橋台・下の道路) ---- */
bridges(ctx){
 const {view,kmA,kmB,bs}=ctx, B=bs.get("solid");
 for(const t of OsmRoute.towns.concat(P.event?[]:{bridges:OsmRoute.RIVERS.map(r=>[r.k0,r.k1,[]])})){
  for(const [k0,k1,under] of t.bridges||[]){
   if(k1<kmA||k0>=kmB||!Route.real((k0+k1)/2)) continue;
   // 欄干: 橋の区間を 5 m ごとの箱で (左右とも路端の外)
   const sa=Math.max(view.sOfKm(Math.max(k0,kmA)),ctx.s0), sb=Math.min(view.sOfKm(Math.min(k1,kmB)),ctx.s1);
   for(let s=sa;s<sb;s+=2.5){ const e=Math.min(2.5,sb-s), ps=view.roadPoint(s+e/2), nx=Math.cos(ps.h), nz=Math.sin(ps.h), fx=Math.sin(ps.h), fz=-Math.cos(ps.h);
    for(const [lat,c] of [[-(ps.L+1.6),0xc8c6be],[ps.R+1.6,0xc8c6be]]){ const x=ps.x+nx*lat, z=ps.z+nz*lat; if(this.mouthAt(view,s+e/2,Math.sign(lat))||Guardrail.onBranch(view,x,z,.3)) continue;   // 脇道の口をふさがない
     if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.seg(x-fx*e/2,z-fz*e/2,x+fx*e/2,z+fz*e/2,0.2,"wall");
     B.add(tpl("box"),M4(x,ps.y-0.05,z,0.35,1.05,e+0.05,-ps.h),linCol(c));
     B.add(tpl("box"),M4(x,ps.y+0.98,z,0.45,0.12,e+0.05,-ps.h),linCol(0xdedcd4)); } }
   // 水面の橋: 水面・川底へ下りる岸・橋脚 (35 m ごと)・路面下の床版
   const wt=OsmRoute.waterAt((k0+k1)/2), rv=wt&&wt.river;
   if(rv&&typeof Town!=="undefined") Town.river(ctx,rv);
   if(wt&&!rv){
    const sa2=Math.max(view.sOfKm(wt.k0),ctx.s0), sb2=Math.min(view.sOfKm(wt.k1),ctx.s1);
    if(sb2>sa2){
     if(!this._waterMat) this._waterMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0x3f6f7a).convertSRGBToLinear(),transparent:true,opacity:0.92});
     const dry=wt.k0>1490&&wt.k1<1500;   // Alice Springs の小川 (Chinamans Creek): 普段は水がない砂の川床
     if(dry&&!this._dryMat) this._dryMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0xc9a878).convertSRGBToLinear()});
     const pos=[],idx=[]; let n=0; if(!(typeof Gulf!=="undefined"&&Gulf.on(wt.k0))){   // Port Augusta は実際の岸の線で (js/render/gulf.js)
     for(let s=sa2;s<=sb2+0.01;s+=5){ const q=view.roadPoint(Math.min(s,sb2)), nx=Math.cos(q.h), nz=Math.sin(q.h), y=q.y-(q.bh||0)-3.2;
      pos.push(q.x-nx*180,y,q.z-nz*180, q.x+nx*180,y,q.z+nz*180); if(n>0){ const v=(n-1)*2; idx.push(v,v+1,v+2, v+1,v+3,v+2); } n++; }
     this.upWind(pos,idx); const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setIndex(idx); g.computeVertexNormals();
     const m=new THREE.Mesh(g,dry?this._dryMat:this._waterMat); m.matrixAutoUpdate=false; ctx.grp.add(m); }
     for(let s=Math.ceil(sa2/35)*35;s<sb2;s+=35){ const q=view.roadPoint(s), c=(q.R-q.L)/2, x=q.x+Math.cos(q.h)*c, z=q.z+Math.sin(q.h)*c, top=q.y-0.9, bot=q.y-(q.wd||4)-1.2;
      B.add(tpl("box"),M4(x,bot,z,(q.L+q.R)*0.7,top-bot,2.2,-q.h),linCol(0xb2afa6)); }
     for(let s=sa2;s<sb2;s+=5){ const e=Math.min(5,sb2-s), q=view.roadPoint(s+e/2), c=(q.R-q.L)/2;   // 床版
      B.add(tpl("boxC"),M4(q.x+Math.cos(q.h)*c,q.y-0.6,q.z+Math.sin(q.h)*c,q.L+q.R+3.4,0.9,e+0.1,-q.h),linCol(0xbab7ae)); }
    }
   }
   // 立体交差 (道路・鉄道)
   for(const [ku,hb,name,uh,kind] of under||[]){
    if(ku<kmA||ku>=kmB||kind==="water") continue;
    const su=view.sOfKm(ku), p=view.roadPoint(su), base=p.y-(p.bh||0), half=kind==="rail"? 1.9 : (uh||3.5);
    const Hk=OsmRoute.H(t,ku), hu=p.h+(hb-Hk), ux=Math.sin(hu), uz=-Math.cos(hu);
    const deckW=p.L+p.R+3.6, cLat=(p.R-p.L)/2, nx=Math.cos(p.h), nz=Math.sin(p.h);
    const cx=p.x+nx*cLat, cz=p.z+nz*cLat;
    // 橋桁 (路面の下, 下の道路の幅 + 余裕)
    B.add(tpl("boxC"),M4(cx,p.y-0.75,cz,deckW,1.4,half*2+7,-p.h),linCol(0xb7b4aa));
    for(const sd of [-1,1]) B.add(tpl("boxC"),M4(cx+Math.sin(p.h)*sd*(half+3.2),p.y-1.7,cz-Math.cos(p.h)*sd*(half+3.2),deckW-1,0.6,0.6,-p.h),linCol(0x9d9a90));
    // 橋台 (下の道路の両側の壁)
    for(const sd of [-1,1]){ const ox=Math.cos(hu)*sd*(half+2.4), oz=Math.sin(hu)*sd*(half+2.4);
     B.add(tpl("box"),M4(p.x+ox,base-0.2,p.z+oz,1.2,(p.bh||0)-0.6,deckW+4,-hu+Math.PI/2),linCol(0xa9a69c)); }
    // 下の道路 (くぐる道路, 走行はしない)
    const L=110, pos=[],uv=[],idx=[];
    for(let i=0;i<=44;i++){ const d=-L+i*(2*L/44), x=p.x+ux*d, z=p.z+uz*d, rx=Math.cos(hu), rz=Math.sin(hu);
     pos.push(x-rx*half,base+0.02,z-rz*half, x+rx*half,base+0.02,z+rz*half); uv.push(0,i*(2*L/44)/12, 1,i*(2*L/44)/12);
     if(i>0){ const q=(i-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); } }
    this.upWind(pos,idx);
    const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals();
    if(!this._brMat||this._brPv!==(typeof PV!=="undefined"&&PV.on())) this.makeBranchMats();
    if(kind==="rail"){ // 線路: 道床 (砂利)・枕木・レール 2 本
     if(!this._ballastMat) this._ballastMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0x7c776c).convertSRGBToLinear(),map:detailTex(),side:THREE.DoubleSide});
     const m=new THREE.Mesh(g,this._ballastMat); m.receiveShadow=true; m.matrixAutoUpdate=false; ctx.grp.add(m);
     for(let d=-L;d<=L;d+=0.65){ const x=p.x+ux*d, z=p.z+uz*d; B.add(tpl("box"),M4(x,base+0.03,z,2.4,0.12,0.22,-hu+Math.PI/2),linCol(0x5a4a3a)); }
     for(const sd of [-0.72,0.72]){ const x=p.x+Math.cos(hu)*sd, z=p.z+Math.sin(hu)*sd; B.add(tpl("boxC"),M4(x,base+0.22,z,0.07,0.14,2*L,-hu),linCol(0x8f9399)); }
    } else {
    const m=new THREE.Mesh(g,this._brMat.asph); m.receiveShadow=true; m.matrixAutoUpdate=false; ctx.grp.add(m); }
    if(name){ const q={x:p.x+ux*(-24)+Math.cos(hu)*(half+2),z:p.z+uz*(-24)+Math.sin(hu)*(half+2),y:base,h:hu,nx:Math.cos(hu),nz:Math.sin(hu)}; this.nameSign(ctx,q,name); }
   }
  }
 }
},
/* 川床 (View.creek) と線路の上に木や茂みを生やさない */
creeks(ctx){ const {view}=ctx, L=view.road.lots||(view.road.lots=[]);
 for(const lm of LANDMARKS) if(lm.t==="river"&&lm.km>=ctx.kmA&&lm.km<ctx.kmB){ const p=view.roadPoint(view.sOfKm(lm.km)), nx=Math.cos(p.h), nz=Math.sin(p.h); for(let d=10;d<=130;d+=8) for(const s of [-1,1]) L.push({x:p.x+nx*d*s,z:p.z+nz*d*s,r:8}); } },
/* ---- 町の外の立体交差 (OsmRoute.gseps: Overture の道路・鉄道とルートの交点)。位置は見た目の距離 (時間を縮めた区間でも置く)、形は実寸 ----
 rel -1: ルートが橋で上を渡る (路面は view の持ち上げ bh)。欄干・床版・橋台・下をくぐる道路/線路
 rel 1: 上を高架が通る。橋桁・柱・欄干と、両側へ下りる盛土 (擁壁) の取付道路 */
gradeSeps(ctx){
 const {view,bs}=ctx, B=bs.get("solid");
 for(const g of OsmRoute.gseps()){
  const su=view.sOfKm(g.km); if(su<ctx.s0||su>=ctx.s1||su>=view.road.builtS-2) continue;
  const p=view.roadPoint(su), fx=Math.sin(p.h), fz=-Math.cos(p.h), nx=Math.cos(p.h), nz=Math.sin(p.h);
  const hu=p.h+g.a, ux=Math.sin(hu), uz=-Math.cos(hu), rx=Math.cos(hu), rz=Math.sin(hu);
  const W=(p.L||5)+(p.R||5), cLat=((p.R||5)-(p.L||5))/2, base=p.y-(p.bh||0), half=g.half;
  const ctr=(d)=>({x:p.x+fx*d+nx*cLat, z:p.z+fz*d+nz*cLat});
  if(!this._brMat||this._brPv!==(typeof PV!=="undefined"&&PV.on())) this.makeBranchMats();
  const strip=(c,hw,y,L,mat)=>{ const pos=[],uv=[],idx=[], n=Math.ceil(2*L/5);
   for(let i=0;i<=n;i++){ const d=-L+i*(2*L/n), x=c.x+ux*d, z=c.z+uz*d; pos.push(x-rx*hw,y,z-rz*hw, x+rx*hw,y,z+rz*hw); uv.push(0,(d+L)/12, 1,(d+L)/12);
    if(i>0){ const q=(i-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); } }
   this.upWind(pos,idx); const ge=new THREE.BufferGeometry(); ge.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); ge.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); ge.setIndex(idx); ge.computeVertexNormals();
   const m=new THREE.Mesh(ge,mat); m.receiveShadow=true; m.matrixAutoUpdate=false; ctx.grp.add(m); };
  const wall=(x,z,y,thk,hgt,len,head,col)=>{ B.add(tpl("box"),M4(x,y,z,thk,hgt,len,-head),linCol(col)); };
  const col=(x,z)=>{ if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.box(x,z,0,1.4,1.4); };
  if(g.rel===-1){
   // 欄干・床版 (ルートの路面に沿って)
   const sa=Math.max(su-g.Ld,ctx.s0-40), sb=Math.min(su+g.Ld,view.road.builtS-1);
   for(let s=sa;s<sb;s+=2.5){ const e=Math.min(2.5,sb-s), q=view.roadPoint(s+e/2), qx=Math.cos(q.h), qz=Math.sin(q.h), c=((q.R||5)-(q.L||5))/2;
    for(const lat of [-((q.L||5)+1.6),(q.R||5)+1.6]){ const x=q.x+qx*lat, z=q.z+qz*lat; if(this.mouthAt(view,s+e/2,Math.sign(lat))||Guardrail.onBranch(view,x,z,.3)) continue;
     if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.seg(x-Math.sin(q.h)*e/2,z+Math.cos(q.h)*e/2,x+Math.sin(q.h)*e/2,z-Math.cos(q.h)*e/2,0.2,"wall");
     B.add(tpl("box"),M4(x,q.y-0.05,z,0.35,1.05,e+0.05,-q.h),linCol(0xc8c6be)); B.add(tpl("box"),M4(x,q.y+0.98,z,0.45,0.12,e+0.05,-q.h),linCol(0xdedcd4));
     const l2=lat-Math.sign(lat)*.82; B.add(tpl("box"),M4(q.x+qx*l2,q.y-.09,q.z+qz*l2,1.62,.105,e+.08,-q.h),linCol(0x5b5752)); }   // 橋の上は、白線の外から欄干まで舗装
    B.add(tpl("boxC"),M4(q.x+qx*c,q.y-0.82,q.z+qz*c,(q.L||5)+(q.R||5)+3.6,1.1,e+0.1,-q.h),linCol(0x9a978f)); }
   // 下をくぐる道路・線路と、その両側の橋台 (外側の線の外) と線の間の橋脚
   const Lsk=(W+3.6)/g.sin+4, ds=g.lines.map(l=>l.d).sort((a,b)=>a-b);
   { const L=view.road.lots||(view.road.lots=[]); for(const l of g.lines){ const c=ctr(l.d); for(let d=-216;d<=216;d+=8) L.push({x:c.x+ux*d,z:c.z+uz*d,r:half+3}); } }
   for(const l of g.lines){ const c=ctr(l.d);
    if(l.rail){
     if(!this._ballastMat) this._ballastMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0x7c776c).convertSRGBToLinear(),map:detailTex(),side:THREE.DoubleSide});
     strip(c,half,base+0.03,220,this._ballastMat);
     for(let d=-220;d<=220;d+=0.65){ const x=c.x+ux*d, z=c.z+uz*d; B.add(tpl("box"),M4(x,base+0.04,z,2.4,0.12,0.22,-hu+Math.PI/2),linCol(0x5a4a3a)); }
     for(const sd of [-0.72,0.72]) B.add(tpl("boxC"),M4(c.x+rx*sd,base+0.23,c.z+rz*sd,0.07,0.14,440,-hu),linCol(0x8f9399));
    } else {
     strip(c,half,base+0.02,260,this._brMat.asph);
     for(let d=-256;d<=256;d+=9) B.add(tpl("box"),M4(c.x+ux*d,base+0.03,c.z+uz*d,0.14,0.012,3.2,-hu),linCol(0xf2f0e6));   // 中央の破線
     for(const sd of [-1,1]) B.add(tpl("boxC"),M4(c.x+rx*sd*(half-0.4),base+0.035,c.z+rz*sd*(half-0.4),0.14,0.012,520,-hu),linCol(0xf2f0e6));
    } }
   const bh=p.bh||(g.rail?OsmRoute.CLEAR_RAIL:OsmRoute.CLEAR);
   for(const [d,sd] of [[ds[0],-1],[ds[ds.length-1],1]]){ const c=ctr(d), o=sd*(half+2.0)/g.sin;
    wall(c.x+fx*o,c.z+fz*o,base-0.2,1.2,bh-0.5,Lsk,hu,0xa9a69c); }
   for(let i=0;i+1<ds.length;i++){ const c=ctr((ds[i]+ds[i+1])/2); if(ds[i+1]-ds[i]<2*half/g.sin+3) continue;
    wall(c.x,c.z,base-0.2,0.9,bh-0.9,Lsk-2,hu,0xb2afa6); }
   if(g.name){ const c=ctr(ds[0]), q={x:c.x-fx*(half/g.sin+6)+ux*30,z:c.z-fz*(half/g.sin+6)+uz*30,y:base,h:hu,nx:rx,nz:rz}; this.nameSign(ctx,q,g.name); }
  } else {
   // 上を通る高架: 線ごとに橋桁・欄干・柱。橋桁の端から両側へ 6 % で下りる盛土 (擁壁) の取付道路
   const Hd=OsmRoute.CLEAR+1.2, Lsp=(W/2+11)/g.sin, Lr=Hd/0.06, top=base+Hd;
   // 近い線 (上下線・乗り口の坂) は 1 枚の広い橋にまとめる
   const ds=g.lines.map(l=>l.d).sort((a,b)=>a-b), grp=[[ds[0],ds[0]]];
   for(const d of ds.slice(1)){ const z=grp[grp.length-1]; if((d-z[1])*g.sin<2*half+6) z[1]=d; else grp.push([d,d]); }
   for(const [d0,d1] of grp){ const c=ctr((d0+d1)/2), half=g.half+(d1-d0)*g.sin/2, w2=2*half+1.4;
    B.add(tpl("boxC"),M4(c.x,top-0.6,c.z,w2,1.2,2*Lsp,-hu),linCol(0xa8a8a4));
    B.add(tpl("boxC"),M4(c.x,top+0.02,c.z,2*half,0.06,2*Lsp,-hu),linCol(0x3c3e42));
    for(const sd of [-1,1]){ const ox=rx*sd*(half+0.45), oz=rz*sd*(half+0.45);
     B.add(tpl("boxC"),M4(c.x+ox,top+0.55,c.z+oz,0.4,1.1,2*Lsp,-hu),linCol(0xc8c5bc)); }
    // 柱: ルートの両端の外 (路肩の先)
    for(const sd of [-1,1]){ const t=sd*(W/2+3.5)/g.sin;
     const nk=Math.max(1,Math.round(half/4.5)); for(let k=-nk;k<=nk;k++){ const x=c.x+ux*t+rx*k*half*0.75/nk, z=c.z+uz*t+rz*k*half*0.75/nk; if(this.mainHit(view,x,z,1.5)) continue; B.add(tpl("cyl8"),M4(x,base-0.2,z,0.55,Hd-1.0,0.55),linCol(0xb3b0a6)); col(x,z); }
     B.add(tpl("boxC"),M4(c.x+ux*t,top-1.5,c.z+uz*t,w2,0.7,1.4,-hu),linCol(0xaaa79d)); }
    // 取付道路 (盛土・擁壁): 4 m ごとの箱。上が路面
    for(const sd of [-1,1]) for(let d=0;d<Lr;d+=4){ const e=Math.min(4,Lr-d), t=sd*(Lsp+d+e/2), hh=Hd*(1-(d+e/2)/Lr), x=c.x+ux*t, z=c.z+uz*t;
     B.add(tpl("box"),M4(x,base-0.6,z,w2,hh+0.6-0.03,e+0.02,-hu),linCol(0xb9b5aa));
     B.add(tpl("box"),M4(x,base+hh-0.04,z,2*half,0.05,e+0.02,-hu),linCol(0x3c3e42));
     for(const s2 of [-1,1]) B.add(tpl("box"),M4(x+rx*s2*(half+0.45),base+hh-0.03,z+rz*s2*(half+0.45),0.4,1.1,e+0.02,-hu),linCol(0xc8c5bc));
     if(d<36&&typeof Collide!=="undefined"&&Collide.owner!=null) for(const s2 of [-1,1]){ const ex=x+rx*s2*w2/2, ez=z+rz*s2*w2/2; Collide.seg(ex-ux*e/2,ez-uz*e/2,ex+ux*e/2,ez+uz*e/2,0.3,"wall"); } }
   }
   if(g.name){ const c=ctr(g.lines[0].d); this.nameSign(ctx,{x:c.x,z:c.z,y:top-0.2,h:p.h,nx,nz},g.name,.01); }
  }
 }
},
/* 手前で増える右折車線 (中央分離帯を削る)・左折車線 (路肩の外へ広がる)・立体交差などの出口 (ex)。[{s, km, r, l: 車線の数, Dr, Dl: 長さ m, ex, sig: 信号か}]
 場所と長さは js/data/route-turns.js (OSM。一覧は tools/turn-lanes.md)。上下線分離の幹線の信号で右折のデータが無い所は 1 車線・150 m とする。縁石のある町の道には左折車線を描かない */
turnBays(view){
 const c=this._tb; if(c&&c.road===view.road&&c.z===Route.zones) return c.list;
 const list=[]; if(P.mode==="race"&&!P.event&&typeof ROUTE_TURNS!=="undefined"){
  const SG=RN_EVENTS.filter(e=>e.k==="signal").map(e=>e.km), T=ROUTE_TURNS.map(([km,r,l,Dr,Dl,ex])=>{ const g=ex?null:SG.find(k=>Math.abs(k-km)<0.07); return {km:g!=null?g:km,r,l,Dr,Dl,ex:!!ex,sig:g!=null}; });
  for(const k of SG){ const p=OsmRoute.profAt(k); if((p.hw||0)<0.95||T.some(t=>Math.abs(t.km-k)<0.03)||SG.some(q=>q>k&&q-k<0.3&&(OsmRoute.profAt(q).hw||0)>=0.95)) continue; T.push({km:k,r:1,l:0,Dr:150,Dl:0,ex:false,sig:true}); }   // 続けて並ぶ信号は最後の 1 つだけ
  for(const t of T.sort((a,b)=>a.km-b.km)){ const p=OsmRoute.profAt(Math.max(0,t.km-0.05)); let {r,l}=t;
   if(!(p.m1>=4.4)||p.ow) r=0; if(!(p.hw>0.95)&&(p.dual&&!p.taper||p.ow||biomeAt(t.km).urban)) l=0; if(!r&&!l) continue; Object.assign(t,{r,l,s:view.sOfKm(t.km)});
   if(Route.base>1){ const a=q=>q.s-Math.max(q.r&&q.Dr,q.l&&q.Dl), z=q=>q.s+(q.sig&&q.r?60:5); let ok=true;   // 時間を縮めた区間は道のりも縮む: 隣と重なったら、信号・等倍の方を残す
    while(list.length&&a(t)<z(list[list.length-1])){ const o=list[list.length-1], w=q=>(q.sig?2:0)+(Route.inZone(q.km)?1:0); if(w(o)>=w(t)){ ok=false; break; } list.pop(); }
    if(!ok) continue; }
   list.push(t); } }
 this._tb={road:view.road,z:Route.zones,list}; return list;
},
TB:{W:3.4, T0:50, T1:35, END:5},
/* s での広がり [m] {r: 自車線側の右折車線, l: 左折車線, o: 対向車線側の右折車線 (信号だけ), b: 交差点} (無い所は null) */
bayAt(view,s){
 const T=this.TB, sm=t=>{ t=clamp(t,0,1); return t*t*(3-2*t); }; let out=null;
 for(const b of this.turnBays(view)){ const d=b.s-s; if(d>Math.max(b.r&&b.Dr,b.l&&b.Dl)||d<(b.sig&&b.r?-150:0)||Math.abs(d)<T.END) continue; const p=view.roadPoint(clamp(s,0,view.road.builtS-0.01));
  const n=p.m1<T.W*b.r+1? Math.min(1,b.r) : b.r, lim=Math.max(0,p.m1-1);
  const q= d>0? {r:n?Math.min(lim,T.W*n*sm((b.Dr-d)/T.T0)):0,l:b.l?T.W*sm((b.Dl-d)/T.T1)*(b.ex?sm((d-T.END)/30):1):0,o:0,b,d,n} : {r:0,l:0,o:Math.min(lim,T.W*sm((150+d)/T.T0)),b,d,n:1};
  if(!out) out=q; else { for(const k of ["r","l","o"]) if(q[k]>out[k]) out[k]=q[k]; } }
 return out;
},
turnLanes(ctx,tint,mat){
 const view=ctx.view, T=this.TB, {s0,s1}=ctx, solid=ctx.bs.get("solid"), wh=linCol(0xf2f0e6);
 for(const b of this.turnBays(view)){
  const strip=(a,z,key)=>{ a=Math.max(a,s0); z=Math.min(z,s1,view.road.builtS-0.02); if(z-a<0.5) return; let w=0;
   const v=(s)=>{ const q=this.bayAt(view,s); return q? q[key] : 0; };
   // 舗装: 車道の端の白線 (0.6 m) まで重ねて、広がった所を車線にする
   const E={r:(p,k)=>-0.55+(w+0.55)*k, l:(p,k)=>-p.L-w+(w+0.55)*k, o:(p,k)=>p.m1-w+(w+0.55)*k}[key];
   grpAdd(this.ribbon(view,a,z,[0,0.5,1].map(k=>({offFn:p=>w>0.05?E(p,k):E(p,key==="r"?0:1),k})),mat,(s)=>{ w=v(s); return {at:(c)=>({y:w>0.05?0.014:-0.03,u:0.2+0.08*c.k,v:s/12,c:tint})}; }));
   // 縁: 分離帯側は縁石、左は白い実線と舗装の路肩
   if(key==="l"){ const L=view.road.lots||(view.road.lots=[]); for(let s=a+1;s<z;s+=3){ const bw=v(s); if(bw<.3) continue; const p=view.roadPoint(s), m=p.L+bw*.5+.9, r=bw*.5+1.6; L.push({x:p.x-Math.cos(p.h)*m,z:p.z-Math.sin(p.h)*m,r}); } }   // 車線の上に草を生やさない
   const edge=(p)=> key==="r"? w+0.2 : key==="o"? p.m1-w-0.2 : -p.L-w+0.12;
   for(let s=Math.ceil(a/2.5)*2.5;s<z;s+=2.5){ const e=Math.min(2.5,z-s), w0=v(s), w1=v(s+e); if(w0<0.4&&w1<0.4) continue;
    const p=view.roadPoint(s), q=view.roadPoint(s+e), at=(r,ww)=>{ w=ww; const o=edge(r); return [r.x+Math.cos(r.h)*o,r.y,r.z+Math.sin(r.h)*o]; }, A=at(p,w0), B=at(q,w1), dx=B[0]-A[0], dz=B[2]-A[2], L=Math.hypot(dx,dz), ry=Math.atan2(dx,dz);
    if(key==="l") solid.add(tpl("box"),M4((A[0]+B[0])/2,(A[1]+B[1])/2+0.022,(A[2]+B[2])/2,0.14,0.01,L+0.02,ry),wh);
    else solid.add(tpl("box"),M4((A[0]+B[0])/2,(A[1]+B[1])/2-0.25,(A[2]+B[2])/2,0.3,0.4,L+0.04,ry),linCol(0xa3947a)); }
   if(key==="l") grpAdd(this.ribbon(view,a,z,[0,1].map(k=>({offFn:p=>-p.L-w-1.6*(1-k)*(w>0.05?1:0),k})),mat,(s)=>{ w=v(s); return {at:(c)=>({y:w>0.05?(c.k?0.004:-0.03):-0.04,u:c.k?0.27:0.2,v:s/12,c:tint})}; }));
   // 線: 直進車線との境 = 幅の広い短い破線 (停止線の手前 30 m は実線)、右折車線どうしの境 = 細い破線
   const line=(lat,s,len,wd)=>{ if(s<s0||s>=s1) return; const at=t=>{ const p=view.roadPoint(clamp(t,0,view.road.builtS-.02)), o=lat(p); return [p.x+Math.cos(p.h)*o,p.y,p.z+Math.sin(p.h)*o]; }, A=at(s-len/2), B=at(s+len/2), dx=B[0]-A[0], dz=B[2]-A[2]; solid.add(tpl("box"),M4((A[0]+B[0])/2,(A[1]+B[1])/2+0.022,(A[2]+B[2])/2,wd,0.01,Math.hypot(dx,dz),Math.atan2(dx,dz)),wh); };   // 両端を道に合わせる (道幅が変わる所で段にならない)
   const base= key==="r"? ()=>-0.1 : key==="l"? p=>-p.L+0.1 : p=>p.m1+0.1, dir=key==="o"?-1:1, D=key==="l"?b.Dl:key==="o"?150:b.Dr;
   for(let d=8;d<D-4;d+= d<30?3:4){ const s=b.s-dir*d; if(v(s)>1.2) line(base,s,d<30?3.05:1.1,d<30?0.14:0.22); }
   const n=key==="r"?b.r:1;
   if(n>1) for(let d=9;d<D-55;d+=d<30?3:9){ const s=b.s-dir*d; if(v(s)>T.W*1.9) line(()=>T.W,s,d<30?3.05:3,0.12); }
   // 停止線・矢印
   const c=(p,i)=> key==="r"? T.W*(i+0.5) : key==="l"? -p.L-T.W/2 : p.m1-T.W/2;
   for(let i=0;i<n;i++){ for(const d of key==="l"?[18,55]:[18,55,95]){ const s=b.s-dir*d; if(s<s0||s>=s1||v(s)<T.W*(i+1)*0.97) continue; const p=view.roadPoint(s); this.laneArrow(ctx,s,c(p,i),key==="l"?-1:1,key==="o",0.012); }
    if(key!=="o"&&b.sig){ const s=b.s-T.END-0.6; if(s>=s0&&s<s1){ const p=view.roadPoint(s), o=c(p,i); solid.add(tpl("box"),M4(p.x+Math.cos(p.h)*o,p.y+0.022,p.z+Math.sin(p.h)*o,T.W-0.3,0.01,0.4,-p.h),wh); } } }
  };
  const grpAdd=m=>ctx.grp.add(m);
  if(b.s-Math.max(b.Dr,b.Dl)>=s1||b.s+150<=s0) continue;
  if(b.r) strip(b.s-b.Dr,b.s-T.END,"r"); if(b.l) strip(b.s-b.Dl,b.s-T.END,"l"); if(b.sig&&b.r) strip(b.s+T.END,b.s+150,"o");
  if(b.r&&!b.sig&&!this.mouthAt(view,b.s,0)){ const a=Math.max(s0,b.s-T.END-0.5), z=Math.min(s1,b.s+9,view.road.builtS-0.02);   // 分離帯の切れ目 (舗装)
   if(z-a>0.5) grpAdd(this.ribbon(view,a,z,[0,0.5,1].map(k=>({offFn:p=>-0.55+(p.m1+1.1)*k,k})),mat,(s)=>({at:(c)=>({y:0.016,u:0.2+0.08*c.k,v:s/12,c:tint})}))); }
 }
},
/* 路面の矢印 (dir: -1=左折 / 1=右折 / 0=直進)。白い箱を路面に並べて描く */
laneArrow(ctx,s,lat,dir,back,dy=0){   // back: 対向車線 (向きを逆に)
 const view=ctx.view, p=Object.assign({},view.roadPoint(s)); if(back){ p.x+=2*Math.cos(p.h)*lat; p.z+=2*Math.sin(p.h)*lat; p.h+=Math.PI; }
 const nx=Math.cos(p.h), nz=Math.sin(p.h), fx=Math.sin(p.h), fz=-Math.cos(p.h), y=p.y+0.013+dy, col=linCol(0xf2f0e6), B=ctx.bs.get("solid");
 const P=(a,l)=>[p.x+nx*(lat+l)+fx*a, p.z+nz*(lat+l)+fz*a];
 const box=(a,l,w,len,rot)=>{ const [x,z]=P(a,l); B.add(tpl("box"),M4(x,y,z,w,0.01,len,-p.h+(rot||0)),col); };
 box(-1.2,0,0.22,3.4);                                   // 軸
 if(dir===0){ box(1.0,-0.3,0.2,1.0,-0.6); box(1.0,0.3,0.2,1.0,0.6); return; }
 box(0.6,dir*0.55,1.1,0.22);                             // 曲がる腕
 box(0.95,dir*1.15,0.2,0.9,dir*0.75); box(0.25,dir*1.15,0.2,0.9,-dir*0.75);   // 矢じり
},
/* ---- 分岐道路 (脇道 t/o・信号の交差道路・曲がり損ね) ----
 ・路端から始め、角は隅切り (2 次ベジェの円弧) で本線とつなぐ。市街地は隅切りに縁石
 ・opt.shape: [[本線方向からの相対角 rad, 長さ m], ...] (OSM の実形状)。無ければ直線 + わずかな揺らぎ
 ・本線の別の区間 (ループ・並走) に重なったところで打ち切る */
makeBranch(ctx,sJ,angle,opt){
 const view=ctx.view, p=view.roadPoint(sJ), h0=(opt.h!=null?opt.h:p.h);
 if((p.bh||0)>0.25&&!OsmRoute.townAt(view.kmOfS(sJ))) return null;   // 町の外の立体交差で持ち上げた路面 (坂・橋) からは脇道を出さない
 const half=opt.half||3.6, step=2.5, len=opt.len||220;
 const side=Math.sin(h0+angle-p.h)>=0?1:-1;                    // 分岐が出る側 (右 +1 / 左 -1)
 const edge= side>0? p.R : p.L;
 const nX=Math.cos(p.h), nZ=Math.sin(p.h), fX=Math.sin(p.h), fZ=-Math.cos(p.h);   // 本線の右向き法線 / 前方
 const urban=!!biomeAt(view.kmOfS(sJ)).urban;
 const start= opt.off!=null? [p.x+nX*opt.off,p.z+nZ*opt.off] : opt.fromCentre? [p.x,p.z] : [p.x+nX*side*(edge-0.4), p.z+nZ*side*(edge-0.4)];
 // 既にある分岐と付け根が重なり、同じ向きに出るもの (上下線分離の交差道路・同じ道の重複) は作らない
 const hd=h0+angle;
 if(!opt.carriage) for(const o of view.branches){ if(o.dir==null||Math.abs(o.sJ-sJ)>60) continue;
  const da=Math.abs(Math.atan2(Math.sin(o.dir-hd),Math.cos(o.dir-hd))); if(da>0.45) continue;
  const dx=o.pts[0].x-start[0], dz=o.pts[0].z-start[1], perp=Math.abs(dx*(-Math.cos(hd))-dz*Math.sin(hd));   // 分岐の向きに対する横ずれ
  if(perp<half+o.half&&Math.hypot(dx,dz)<60) return null; }
 // 中心線
 const segs= opt.shape&&opt.shape.length? opt.shape.map(([a,l])=>[h0+a-(opt.shapeRef||0),l]) : [[h0+angle,len]];
 const pts=[]; let x=start[0], z=start[1], wob=opt.shape?0:(rnd()-0.5)*0.004, hh=segs[0][0], acc=0;
 pts.push({x,z,y:p.y});
 const P=view.road.pts, iJ=Math.round(sJ/view.SEG);
 const clash=(x,z,d)=>{ // 本線の他の区間に重なるか (分岐の付け根の前後は除く)
  if(opt.carriage||d<half+edge+6) return false;
  for(let i=Math.max(0,iJ-400);i<Math.min(P.length,iJ+400);i+=2){
   if(Math.abs(i-iJ)*view.SEG<half+edge+4) continue;
   const q=P[i], dx=q.x-x, dz=q.z-z, w=Math.max(q.L||5,q.R||5)+1;
   if(dx*dx+dz*dz<w*w) return true;
  }
  // 既にある別の分岐道路 (同じ道を反対側の交差点から作ったもの等) に入ったら打ち切る
  for(const o of view.branches){ if(Math.abs(o.sJ-sJ)<3) continue;
   if(Math.abs(x-o.cx)>o.R+half||Math.abs(z-o.cz)>o.R+half) continue;
   const w=o.half+half*0.6;
   for(let i=0;i<o.pts.length-1;i+=2){ const dx=o.pts[i].x-x, dz=o.pts[i].z-z; if(dx*dx+dz*dz>=w*w) continue;
    // 交わるだけ (X 字) なら続ける。同じ向き/逆向きに重なって走る場合だけ打ち切る
    const ox=o.pts[i+1].x-o.pts[i].x, oz=o.pts[i+1].z-o.pts[i].z, oh=Math.atan2(ox,-oz), da=Math.abs(Math.atan2(Math.sin(oh-hh),Math.cos(oh-hh)));
    if(da<0.5||da>Math.PI-0.5) return true; } }
  return false;
 };
 for(const [hs,l] of segs){
  let d=0; hh=hs;
  while(d<l-1e-6&&acc<len){
   const st=Math.min(step,l-d); if(!opt.shape&&acc>30) hh+=wob;
   x+=Math.sin(hh)*st; z-=Math.cos(hh)*st; d+=st; acc+=st;
   if(clash(x,z,acc)) { acc=len; break; }
   pts.push({x,z,y:p.y});
  }
  if(acc>=len) break;
 }
 if(pts.length<3) return null;
 // 高さ: 付け根は本線の路面と同じ。隅切りの先から地形に沿わせる (勾配 7 % まで、なめらかに)。平らなまま伸ばすと地形を削って溝になる
 const rc0= opt.fromCentre||opt.noFillet? 0 : (urban? 6 : 10);
 if(opt.carriage){ let d=0; for(let i=0;i<pts.length;i++){ if(i>0) d+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z); pts[i].y=view.roadPoint(clamp(sJ+d*opt.carriage,0,view.road.builtS-1)).y; } }
 else if(!opt.fromCentre){
  const win=Math.ceil((acc+40)/view.SEG), yT=pts.map(q=>{ const g=this.groundAbs(view,q.x,q.z,iJ,win); return g==null? p.y : g+0.17; });
  let d=0; const raw=pts.map((q,i)=>{ if(i>0) d+=Math.hypot(q.x-pts[i-1].x,q.z-pts[i-1].z); const w=clamp((d-rc0-4)/36,0,1), k=w*w*(3-2*w); return p.y+(yT[i]-p.y)*k; });
  for(let i=1;i<raw.length;i++){ const st=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z), m=0.07*st; raw[i]=clamp(raw[i],raw[i-1]-m,raw[i-1]+m); }
  for(let i=0;i<pts.length;i++){ let s=0,n=0; for(let j=Math.max(0,i-3);j<=Math.min(pts.length-1,i+3);j++){ s+=raw[j]; n++; } pts[i].y= i<2? p.y : s/n; }
 }
 const b={pts,sJ,kmJ:view.kmOfS(sJ),len:acc,half,step,name:(opt.name||"").replace(/\|.*$/,"").replace("\n"," / "),wrong:!!opt.wrong,carriage:!!opt.carriage,surface:opt.surface||"asph",y0:p.y,side,dir:opt.carriage? h0 : hd,
  cx:(pts[0].x+pts[pts.length-1].x)/2, cz:(pts[0].z+pts[pts.length-1].z)/2, R:acc/2+40, edge0:edge};
 // メッシュ (帯)
 const pos=[],uv=[],idx=[];
 let vacc=0;
 for(let i=0;i<pts.length;i++){
  const a=pts[Math.max(0,i-1)], c=pts[Math.min(pts.length-1,i+1)];
  const dx=c.x-a.x, dz=c.z-a.z, L=Math.hypot(dx,dz)||1, rx=-dz/L, rz=dx/L;
  if(i>0) vacc+=Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z);
  pos.push(pts[i].x-rx*half,pts[i].y,pts[i].z-rz*half, pts[i].x+rx*half,pts[i].y,pts[i].z+rz*half);
  uv.push(0,vacc/12, 1,vacc/12);
  if(i>0){ const q=(i-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); }
 }
 const jnGen=!opt.fromCentre&&!opt.noFillet&&!opt.carriage, jnRow=!jnGen||(opt.surface||"asph")==="gravel"? 0 : Math.min(pts.length-2,Math.ceil((urban?6:10)/step)+1), JN=(d)=>4+clamp(d,0,18)/20, vJ=sJ/12;   // 付け根から隅切りの先までの行
 // 付け根の高さ: 本線に沿っては本線の勾配に、離れるほど分岐の高さに合わせる (坂の途中でも、隅切りが埋もれたり浮いたりしない)
 const uL=Math.hypot(pts[1].x-pts[0].x,pts[1].z-pts[0].z)||1, uX=(pts[1].x-pts[0].x)/uL, uZ=(pts[1].z-pts[0].z)/uL, yR=(t)=>{ const i=clamp(Math.floor(t/step),0,pts.length-2), f=clamp(t/step-i,0,1); return pts[i].y+(pts[i+1].y-pts[i].y)*f; };
 const yOff=(x,z)=>{ const a=(x-p.x)*fX+(z-p.z)*fZ, lat=((x-p.x)*nX+(z-p.z)*nZ)*side-edge, k=1-clamp(lat/12,0,1); return k<=0? 0 : (view.roadPoint(clamp(sJ+a,0,view.road.builtS-.1)).y-p.y)*k*k*(3-2*k); };
 const yJ=(x,z)=>yR(Math.max(0,(x-start[0])*uX+(z-start[1])*uZ))+yOff(x,z);
 if(jnGen) for(let i=0;i<pts.length&&i*step<16;i++) for(const o of [0,1]){ const k=(i*2+o)*3; pos[k+1]+=yOff(pos[k],pos[k+2]); }
 // 隅切り: 本線の路端線と分岐の側線の交点 C を制御点に、路端上の A から側線上の B へ 2 次ベジェ
 const rc= opt.fromCentre||opt.noFillet? 0 : (urban? 6 : 10);
 const fil=[];
 if(rc>0){
  const u0=[pts[1].x-pts[0].x, pts[1].z-pts[0].z], ul=Math.hypot(u0[0],u0[1])||1, ux=u0[0]/ul, uz=u0[1]/ul;
  const vx=-uz, vz=ux;                                   // 分岐の右向き法線
  const ex=p.x+nX*side*edge, ez=p.z+nZ*side*edge;       // 路端線上の点
  for(const sg of [-1,1]){
   // 側線: start + v*sg*half + u*t / 路端線: e + f*s → 交点
   const sx=start[0]+vx*sg*half, sz=start[1]+vz*sg*half;
   const det=fX*(-uz)-fZ*(-ux); if(Math.abs(det)<0.3) continue;   // 斜めすぎる側は隅切りしない
   const rx=sx-ex, rz=sz-ez, sP=(rx*(-uz)-rz*(-ux))/det, tP=(fX*rz-fZ*rx)/det;
   if(Math.abs(sP)>half/Math.abs(det)+3||tP<-3||tP>half/Math.abs(det)+3) continue;   // 交点が付け根から外れる (形状が崩れる) 場合は省く
   const C=[ex+fX*sP, ez+fZ*sP];
   const dirA=Math.sign((sx-start[0])*fX+(sz-start[1])*fZ)||sg;   // 側線がずれている向きへ路端を進む
   const cosT=dirA*(fX*ux+fZ*uz), rcE= cosT>0.4? rc*Math.max(0.25,Math.sqrt(1-cosT*cosT)) : rc;   // 鋭角の角は小さな隅切り (細長いトゲにしない)
   const A=[C[0]+fX*dirA*rcE, C[1]+fZ*dirA*rcE], B=[C[0]+ux*Math.max(rcE,tP+rcE*0.6), C[1]+uz*Math.max(rcE,tP+rcE*0.6)];
   const NC=14, curve=[]; for(let k=0;k<=NC;k++){ const t=k/NC, m0=(1-t)*(1-t), m1=2*(1-t)*t, m2=t*t; curve.push([m0*A[0]+m1*C[0]+m2*B[0], m0*A[1]+m1*C[1]+m2*B[1]]); }
   fil.push({C,curve,A,B});
   const base=pos.length/3, fuv=(x,z,d)=>uv.push(JN(d),(sJ+(x-p.x)*fX+(z-p.z)*fZ)/12);   // 交差点の面 (舗装の端からの距離つき)。色むらの区間は本線に合わせる
   pos.push(C[0],yJ(C[0],C[1])+0.002,C[1]); fuv(C[0],C[1],Math.min(...curve.map(q=>Math.hypot(q[0]-C[0],q[1]-C[1]))));
   curve.forEach((q,k)=>{ pos.push(q[0],yJ(q[0],q[1])+0.002,q[1]); fuv(q[0],q[1],k===0||k===NC?3:0); });   // 両端は本線・分岐の舗装につながる (端ではない)
   for(let k=0;k<NC;k++) idx.push(base,base+1+k,base+2+k);
  }
 }
 b.fillets=fil;
 // 付け根の行は、線と轍の無い交差点の面にする (側線・中央線が本線まで突き抜けない)。境の行は頂点を分ける
 if(jnRow>0&&rc>0){ const n0=pos.length/3, k=jnRow*2; pos.push(pos[k*3],pos[k*3+1],pos[k*3+2],pos[k*3+3],pos[k*3+4],pos[k*3+5]); uv.push(JN(18),vJ,JN(18),vJ);
  const q=(jnRow-1)*6; idx[q+2]=n0; idx[q+4]=n0+1; idx[q+5]=n0; for(let i=0;i<jnRow;i++) for(const o of [0,1]){ uv[(i*2+o)*2]=JN(18); uv[(i*2+o)*2+1]=vJ; }
  // 白線: 本線の外側線から隅切りに沿って分岐の側線へ。幅 12 cm
  const strip=(L,w)=>{ const b0=pos.length/3; L.forEach(([x,z,y],i)=>{ const a=L[Math.max(0,i-1)], c=L[Math.min(L.length-1,i+1)], dx=c[0]-a[0], dz=c[1]-a[1], l=Math.hypot(dx,dz)||1, ox=-dz/l*w/2, oz=dx/l*w/2; pos.push(x-ox,y,z-oz, x+ox,y,z+oz); uv.push(6,vJ,6,vJ); if(i>0){ const g=b0+(i-1)*2; idx.push(g,g+1,g+2, g+1,g+3,g+2); } }); };
  const u0=[pts[1].x-pts[0].x,pts[1].z-pts[0].z], ul=Math.hypot(u0[0],u0[1])||1, ux=u0[0]/ul, uz=u0[1]/ul, dMain=.027*(p.dual? edge : 2*edge), dBr=.027*2*half; 
  if(!urban) for(const f of fil){ const cv=f.curve, m=cv[7], sg0=Math.sign((cv[8][0]-cv[6][0])*(f.C[1]-m[1])-(cv[8][1]-cv[6][1])*(f.C[0]-m[0]))||1, L=[];
   const la=Math.hypot(f.A[0]-f.C[0],f.A[1]-f.C[1])||1; L.push([f.A[0]+(f.A[0]-f.C[0])/la*1.2,f.A[1]+(f.A[1]-f.C[1])/la*1.2]); L.push(...cv);
   const tB=(f.B[0]-start[0])*ux+(f.B[1]-start[1])*uz, sB=Math.sign((f.B[0]-start[0])*(-uz)+(f.B[1]-start[1])*ux)||1, E=pts[jnRow], E0=pts[Math.max(0,jnRow-1)], E1=pts[jnRow+1], el=Math.hypot(E1.x-E0.x,E1.z-E0.z)||1; const end=[E.x-(E1.z-E0.z)/el*sB*(half-dBr),E.z+(E1.x-E0.x)/el*sB*(half-dBr)];
   const out=L.map((q,i)=>{ const a=L[Math.max(0,i-1)], c=L[Math.min(L.length-1,i+1)], dx=c[0]-a[0], dz=c[1]-a[1], l=Math.hypot(dx,dz)||1, d=dMain+(dBr-dMain)*i/(L.length-1), x=q[0]-dz/l*sg0*d, z=q[1]+dx/l*sg0*d, t=(x-start[0])*ux+(z-start[1])*uz; return [x,z,0]; });
   /* 始まりを本線の外側線に合わせる (道幅の変わり目でもずれない)。ずれは隅切りの半分までに消す */
   { const e0=out.slice(0,2).map((q,i)=>{ const o=L[i], a=clamp(sJ+(o[0]-p.x)*fX+(o[1]-p.z)*fZ,0,view.road.builtS-.1), w=view.roadPoint(a), e=side>0?w.R:w.L, d=side*(e-.027*(w.dual?e:w.L+w.R)); return [w.x+Math.cos(w.h)*d-q[0],w.z+Math.sin(w.h)*d-q[1]]; }); out.forEach((q,i)=>{ const v=e0[Math.min(i,1)], k=i<2?1:Math.max(0,1-(i-1)/8); if(Math.hypot(...v)<4){ q[0]+=v[0]*k; q[1]+=v[1]*k; } }); }
   if(tB<jnRow*step-.2) out.push([end[0],end[1],0]); for(const q of out) q[2]=yJ(q[0],q[1])+.010; strip(out,.12); }
  // 本線の手前の停止位置: 郊外は「ゆずれ」の破線、町は実線。本線へ向かう車は分岐の +r 側 (左側通行)
  if(!opt.plain){ const t0=.4+.55, vx=-uz, vz=ux, dash=urban?[[.12,half-.25]]:Array.from({length:Math.floor((half-.3)/1.2)+1},(_,i)=>[.15+i*1.2,Math.min(half-.25,.75+i*1.2)]).filter(q=>q[1]-q[0]>.25), w=urban?.30:.20;
   for(const [a,c] of dash) strip([a,c].map(o=>{ const x=start[0]+ux*t0+vx*o, z=start[1]+uz*t0+vz*o; return [x,z,yJ(x,z)+.010]; }),w); } }
 // 本線沿いの交差点口 (縁石・ガイドポスト等を置かない区間)
 const along=(q)=>(q[0]-p.x)*fX+(q[1]-p.z)*fZ;
 let ma=-half-1, mb=half+1; for(const f of fil){ const v=along(f.A); ma=Math.min(ma,v); mb=Math.max(mb,v); }
 if(!opt.carriage) b.mouth={sA:sJ+ma-1, sB:sJ+mb+1};
 if(!this._brMat||this._brPv!==(typeof PV!=="undefined"&&PV.on())) this.makeBranchMats();
 const asph=b.surface!=="gravel", roadOv=SceneMats.get(urban||ctx.sealUrban?"road_urban_ov":"road_rural_ov").mat;   // 舗装の分岐は本線と同じ路面 (色・ひび・轍・端の崩れ)
 this.branchSurface(ctx,asph?roadOv:this._brMat.gravel,pos,idx,uv);
 if(asph&&!opt.fromCentre&&!opt.carriage) this.junctionPad(ctx,b,side,roadOv);
 // 市街地: 隅切りと分岐の両側に縁石・歩道 (本線の縁石は交差点口で切れる)
 if(urban&&!opt.fromCentre&&!opt.plain&&b.surface!=="gravel"){
  const kp=[],ki=[];
  const strip=(line,outX,outZ)=>{ // line: [[x,z,y?],...] / 外側方向
   const base=kp.length/3;
   for(let i=0;i<line.length;i++){ const [qx,qz,qy]=line[i], o=outX(i), oz=outZ(i), y=(qy!=null? qy : p.y)+0.15;
    kp.push(qx,y,qz, qx+o*2.2,y,qz+oz*2.2); if(i>0){ const q=base+(i-1)*2; ki.push(q,q+1,q+2, q+1,q+3,q+2); } }
  };
  for(const f of fil){ // 隅切りの外側 = 交点 C から遠ざかる向き
   const cv=f.curve; strip(cv,(i)=>{ const dx=cv[i][0]-f.C[0], dz=cv[i][1]-f.C[1], l=Math.hypot(dx,dz)||1; return dx/l; },(i)=>{ const dx=cv[i][0]-f.C[0], dz=cv[i][1]-f.C[1], l=Math.hypot(dx,dz)||1; return dz/l; });
  }
  for(const sg of opt.carriage? [opt.carriage] : [-1,1]){ // 分岐の側線の外側 (隅切りの終点 B から先)。上下線の続きは外側だけ
   const line=[]; const sk=Math.ceil(rc/step)+1;
   for(let i=sk;i<pts.length;i+=2){ const a=pts[Math.max(0,i-1)], c=pts[Math.min(pts.length-1,i+1)], dx=c.x-a.x, dz=c.z-a.z, L=Math.hypot(dx,dz)||1; line.push([pts[i].x+(-dz/L)*sg*half, pts[i].z+(dx/L)*sg*half, -dz/L*sg, dx/L*sg, pts[i].y]); }
   if(line.length>1&&opt.carriage) strip(line.map(q=>[q[0],q[1],q[4]]),(i)=>line[i][2],(i)=>line[i][3]);
   else if(line.length>1) (ctx.kerbLines||(ctx.kerbLines=[])).push({b,line});   // 歩道は、この区画の枝道が出そろってから (branchKerbs)
  }
  if(ki.length){
   if(!this._kerbMat) this._kerbMat=new THREE.MeshLambertMaterial({color:new THREE.Color(0xb9b4a8).convertSRGBToLinear(),side:THREE.DoubleSide});
   this.branchSurface(ctx,this._kerbMat,kp,ki); }
 }
 // 止まれ線 (分岐側から本線へ出る車線, 隅切りの終わり)
 if(!(jnRow>0&&rc>0)&&!opt.fromCentre&&!opt.carriage&&!opt.plain&&b.surface!=="gravel"&&pts.length>4){
  const i=Math.min(pts.length-2,Math.ceil((rc+1.5)/step)), a=pts[i-1], c=pts[i+1], dx=c.x-a.x, dz=c.z-a.z, L=Math.hypot(dx,dz)||1;
  const rx=-dz/L, rz=dx/L;   // 本線へ向かう車は分岐の +r 側 (左側通行)
  ctx.bs.get("solid").add(tpl("box"),M4(pts[i].x+rx*half/2,pts[i].y+0.012,pts[i].z+rz*half/2,half*0.95,0.01,0.35,-Math.atan2(dx,-dz)),linCol(0xf2f0e6));
 }
 // 道路名標識 (分岐の入口, 隅切りの外側)
 if(opt.name&&opt.sign!==false){ const hb=segs[0][0], cs=Math.cos(hb), sn=Math.sin(hb);
  const q={x:start[0]+Math.sin(hb)*(rc+3)+cs*(half+1.8),z:start[1]-Math.cos(hb)*(rc+3)+sn*(half+1.8),y:p.y,h:hb,nx:cs,nz:sn};
  this.nameSign(ctx,q,opt.name); }
 ctx.branches.push(b); view.branches.push(b); this.clearUnder(view,b);
 return b;
},
/* ---- 交差点の面: 本線と分岐の継ぎ目を本線と同じ路面で覆う ----
 交差点口 (b.mouth) の間、本線の路端の内側 0.7 m から外側 0.3 m まで (路端の白線・崩れた縁・路肩の帯を消す)。
 上下線分離の道は分離帯の切れ目も舗装する (左右の分岐で 1 回だけ)。路面の模様は本線の同じ所に合わせ、線の無い所の模様を使う */
junctionPad(ctx,b,side,mat){
 const view=ctx.view, m=b.mouth; if(!m) return;
 const pos=[],uv=[],idx=[], strip=(cols,rows)=>{ const base=pos.length/3, nc=cols;
  for(let r=0;r<rows.length;r++) for(const q of rows[r]){ pos.push(q[0],q[1],q[2]); uv.push(q[3],q[4]); }
  for(let r=0;r<rows.length-1;r++) for(let k=0;k<nc-1;k++){ const a=base+r*nc+k; idx.push(a,a+1,a+nc, a+1,a+nc+1,a+nc); } };
 const sA=Math.max(0,m.sA), sB=Math.min(view.road.builtS-0.01,m.sB); if(sB-sA<1) return;
 const N=Math.max(2,Math.ceil((sB-sA)/1.25)), rowsE=[], rowsM=[];
 const wMax=Math.max(0,...view.road.pts.slice(Math.floor(sA/view.SEG),Math.ceil(sB/view.SEG)+1).map(q=>q.m1||0)), med=wMax>0.3, nM=Math.max(1,Math.ceil(wMax/1.2));
 const medDone=med&&(view._medPads||(view._medPads=[])).some(o=>o[0]<sB&&o[1]>sA);
 if(med&&!medDone){ view._medPads.push([sA,sB]); if(view._medPads.length>200) view._medPads.splice(0,100); }
 for(let i=0;i<=N;i++){ const s=sA+(sB-sA)*i/N, p=view.roadPoint(s), nx=Math.cos(p.h), nz=Math.sin(p.h), v=s/12, y=p.y+0.004;
  const edge= side>0? p.R : p.L;
  const ext=clamp(((sB-sA)/2-Math.abs(s-(sA+sB)/2))/2.5-.4,0,1), out=Math.max(0.3*ext,clamp((b.edge0||edge)-edge+.04,0,2.5)*(s>m.sA+1&&s<m.sB-1?1:0)), row=[]; for(const d of [0.7,0.35,0,-out]){ const off=side*(edge-d); row.push([p.x+nx*off,y,p.z+nz*off,4.9,v]); }   // 交差点の面 (線・轍なし)。口の両端では路端の外へはみ出さない。道幅が変わる所では、隅切りとのすき間も埋める
  if(side<0) row.reverse(); rowsE.push(row);
  if(med&&!medDone){ const w=p.m1||0, r2=[];
   for(let k=0;k<=nM;k++){ const off=w*k/nM; r2.push([p.x+nx*off,p.y+0.006,p.z+nz*off,4.9,v]); } rowsM.push(r2); }
 }
 strip(4,rowsE);
 if(rowsM.length) strip(nM+1,rowsM);
 this.branchSurface(ctx,mat,pos,idx,uv);
},
/* ---- ラウンドアバウト (OSM の実形状): 環道・エプロン・中央島・流入路・分離島・Give Way 線と標識 ----
 環道と経路以外の流入路は分岐道路として登録 (走行可・標識/樹木の配置よけ)。経路の流入/流出は本線の帯がそのまま通る */
roundabouts(ctx){
 const {view,kmA,kmB,bs}=ctx, B=bs.get("solid");
 if(!this._brMat||this._brPv!==(typeof PV!=="undefined"&&PV.on())) this.makeBranchMats();
 const pvR=typeof PV!=="undefined"&&PV.on()&&typeof PVG!=="undefined"; if(!this._rabMats||this._rabPv!==pvR){ this._rabPv=pvR; const lam=(c,o)=>new THREE.MeshLambertMaterial(Object.assign({color:new THREE.Color(c).convertSRGBToLinear(),side:THREE.DoubleSide},o||{}));
  this._rabMats={
   apron:lam(0x9a5a44), kerb:lam(0xc9c5bb), grassU:lam(0x6d8a3a), line:lam(0xf2f0e6,{polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6})};
  if(pvR){ const g=PVG.pad(0x737a48,1e6,1e6,1); g.color.convertSRGBToLinear(); g.side=THREE.DoubleSide; this._rabMats.grassU=g; PVG.grit(this._rabMats.apron); PVG.grit(this._rabMats.kerb); } }   // 芝の写真と、舗装の粒
 const M=this._rabMats, GR=ctx.rabGround=SceneMats.get("ground").mat;   // 町の外の島はまわりと同じ地面
 const mesh=(pos,idx,mat,uv)=>this.branchSurface(ctx,mat,pos,idx,uv);
 for(const t of OsmRoute.towns) for(const r of t.rabs||[]){
  const k0=r.ks[0][0]; if(k0<kmA||k0>=kmB||!Route.real(k0)) continue;
  const {P0,off,C,rIn,rOut}=this.rabGeo(view,t,r), y=P0.y;
  const W=(b,rr)=>({x:C.x+Math.sin(b+off)*rr, z:C.z-Math.cos(b+off)*rr});
  const urban=!!biomeAt(k0).urban, ROV=SceneMats.get(urban?"road_urban_ov":"road_rural_ov").mat, R=(rIn+rOut)/2, hw=(rOut-rIn)/2, apron=Math.min(2.0,Math.max(0,rIn-2.5)), rIs=rIn-apron;
  const N=Math.max(48,Math.round(R*3));
  // 環道 (アスファルト): 2 車線なら車線境界の破線 (テクスチャの中央線) が出る
  { const pos=[],uv=[],idx=[];
   for(let i=0;i<=N;i++){ const b=i/N*Math.PI*2, ci=Math.sin(b), co=-Math.cos(b), v=b*R/12;
    pos.push(C.x+ci*rIn,y+0.02,C.z+co*rIn, C.x+ci*rOut,y+0.02,C.z+co*rOut);
    if(r.lanes>=2) uv.push(0.06,v, 0.94,v); else uv.push(0.1,v, 0.4,v);   // 外側線はテクスチャでなく別に描く (流入口で切るため)
    if(i>0){ const q=(i-1)*2; idx.push(q,q+2,q+1, q+1,q+2,q+3); } }
   mesh(pos,idx,ROV,uv); }   // 本線と同じ路面
  // 環の外側の白線 (流入路の口は切る) と内側の白線
  const mouths=r.arms.map(a=>{ const p=a[5][0]; return {b:p[0], w:(a[1]+1.5)/rOut}; });
  const inMouth=(b)=>mouths.some(m=>Math.abs(Math.atan2(Math.sin(b-m.b),Math.cos(b-m.b)))<m.w);
  for(const [rl,cut] of [[rOut-0.35,true],[rIn+0.3,false]]){ const n=Math.round(N*1.5);
   for(let i=0;i<n;i++){ const b=(i+0.5)/n*Math.PI*2; if(cut&&inMouth(b)) continue;
    const q=W(b-off,rl), L=2*Math.PI*rl/n; B.add(tpl("stripe"),M4(q.x,y+0.035,q.z,0.12,0.01,L*1.02,-(b+Math.PI/2)),linCol(0xf2f0e6)); } }
  // エプロン (乗り上げ可の舗装) と中央島 (縁石 + 植栽)
  if(rIs>0.8){
   const ring=(r0,r1,y0,y1,mat)=>{ const pos=[],idx=[]; for(let i=0;i<=N;i++){ const b=i/N*Math.PI*2, ci=Math.sin(b), co=-Math.cos(b);
     pos.push(C.x+ci*r0,y0,C.z+co*r0, C.x+ci*r1,y1,C.z+co*r1); if(i>0){ const q=(i-1)*2; idx.push(q,q+2,q+1, q+1,q+2,q+3); } } mesh(pos,idx,mat); };
   if(apron>0.3){ ring(rIs,rIn,y+0.09,y+0.05,M.apron); ring(rIn,rIn,y+0.02,y+0.05,M.kerb); }
   ring(rIs,rIs,y+0.05,y+0.22,M.kerb); ring(rIs-0.25,rIs,y+0.22,y+0.22,M.kerb);
   { const pos=[C.x,y+0.24,C.z],idx=[]; for(let i=0;i<=N;i++){ const b=i/N*Math.PI*2; pos.push(C.x+Math.sin(b)*(rIs-0.25),y+0.22,C.z-Math.cos(b)*(rIs-0.25)); if(i>0) idx.push(0,i,i+1); } mesh(pos,idx,urban?M.grassU:GR); }
   srand(Math.floor(k0*1000)+77);
   const nT=Math.min(9,Math.floor(rIs*rIs/40));
   for(let i=0;i<nT;i++){ const b=rnd()*Math.PI*2, rr=Math.sqrt(rnd())*(rIs-3); if(rIs<4) break;
    PR.tree(bs,C.x+Math.sin(b)*rr,y+0.22,C.z-Math.cos(b)*rr,"street",0.8); }
   if(!urban&&rIs>20) for(let i=0,n=GFX.key()==="low"?30:90;i<n;i++){ const b=rnd()*Math.PI*2, rr=Math.sqrt(rnd())*(rIs-1.5), x=C.x+Math.sin(b)*rr, z=C.z-Math.cos(b)*rr; if(i%9===0) PR.rock(bs,x,y+0.2,z,0.6); else PR.spinifex(bs,x,y+0.2,z,0.9); }   // 広い中央島: 草の株と岩
  }
  // 環そのものを走行可能な道として登録 (中心線の円。本線から外れても路外扱いにしない)
  { const pts=[]; for(let i=0;i<=N;i++){ const b=i/N*Math.PI*2; pts.push({x:C.x+Math.sin(b)*R,z:C.z-Math.cos(b)*R,y:y+0.02}); }
   const rb={pts,sJ:view.sOfKm(k0),kmJ:k0,len:2*Math.PI*R,half:hw,step:2*Math.PI*R/N,name:"",ring:true,surface:"asph",y0:y,side:0,dir:null,cx:C.x,cz:C.z,R:R+hw+4,fillets:[]};
   ctx.branches.push(rb); view.branches.push(rb);
   // 中央島の上に物を置かない (島全体を覆う円を登録)
   const isl={pts:[{x:C.x,z:C.z,y},{x:C.x+0.01,z:C.z,y}],sJ:rb.sJ,kmJ:k0,len:2*R+40,half:Math.max(0.5,rIs),step:1,name:"",ring:true,island:true,surface:"asph",y0:y+0.22,side:0,dir:null,cx:C.x,cz:C.z,R:rIs+2,fillets:[]};
   ctx.branches.push(isl); view.branches.push(isl); }
  // 流入路: 中心線の折れ線 (世界座標), 環の外端から外へ
  const line=(a)=>{ const ps=a[5].map(([b,rr])=>W(b,rr)); const out=[]; let started=false;
   for(let i=0;i<ps.length;i++){ const rr=Math.hypot(ps[i].x-C.x,ps[i].z-C.z);
    if(!started){ if(rr<rOut-0.8&&i<ps.length-1) continue; started=true;
     if(i>0){ const p0=ps[i-1], r0=Math.hypot(p0.x-C.x,p0.z-C.z), t=clamp((rOut-0.8-r0)/((rr-r0)||1),0,1); out.push({x:p0.x+(ps[i].x-p0.x)*t,z:p0.z+(ps[i].z-p0.z)*t}); } }
    out.push(ps[i]); }
   // 2.5 m ごとに打ち直す
   const res=[]; if(out.length<2) return res; res.push(out[0]); let acc=0;
   for(let i=1;i<out.length;i++){ const a=out[i-1], c=out[i], L=Math.hypot(c.x-a.x,c.z-a.z); let d=2.5-acc;
    while(d<=L){ res.push({x:a.x+(c.x-a.x)*d/L,z:a.z+(c.z-a.z)*d/L}); d+=2.5; } acc=(acc+L)%2.5; }
   if(res.length<2) res.push(out[out.length-1]); return res; };
  const lines=r.arms.map(line);
  const pointAt=(L,d)=>{ const i=clamp(Math.floor(d/2.5),0,L.length-2), t=clamp(d/2.5-i,0,1), a=L[i], c=L[i+1]; return {x:a.x+(c.x-a.x)*t,z:a.z+(c.z-a.z)*t,dx:c.x-a.x,dz:c.z-a.z}; };
  r.arms.forEach((a,ia)=>{ const [name,half,route,dirn]=a, L=lines[ia]; if(L.length<3) return;
   if(!route){ // 経路でない流入路は道路として描く (一方通行は車線の中央だけ, 対面通行は中央線つき)
    // 相手の車線が本線 (上下線の分かれていない道) のとき: 本線に合流する所は、本線の路面の外に出ている分だけ描く
    const pa=r.arms[a[4]], RP=[]; if(pa&&pa[2]) for(let s=Math.max(0,view.sOfKm(k0)-220);s<Math.min(view.road.builtS-1,view.sOfKm(r.ks[0][1])+220);s+=2){ const q=view.roadPoint(s); if((q.m1||0)<.3&&Math.hypot(q.x-C.x,q.z-C.z)>rOut+1) RP.push(q); }
    const clip=(x,z)=>{ let m=1e9, p=null; for(const q of RP){ const d=(q.x-x)**2+(q.z-z)**2; if(d<m){ m=d; p=q; } } if(!p||m>900) return null; const lat=(x-p.x)*Math.cos(p.h)+(z-p.z)*Math.sin(p.h); return {p,lat}; };
    let gone=false; const pos=[],uv=[],idx=[]; let v=0;
    for(let i=0;i<L.length;i++){ const p=L[Math.max(0,i-1)], c=L[Math.min(L.length-1,i+1)], dx=c.x-p.x, dz=c.z-p.z, l=Math.hypot(dx,dz)||1, rx=-dz/l, rz=dx/l;
     if(i>0) v+=Math.hypot(L[i].x-L[i-1].x,L[i].z-L[i-1].z);
     let ax=L[i].x-rx*half, az=L[i].z-rz*half, bx=L[i].x+rx*half, bz=L[i].z+rz*half;
     if(RP.length&&i>3){ const A=clip(ax,az), D=clip(bx,bz); if(A&&D){ const far=Math.abs(A.lat)>Math.abs(D.lat)?A:D, sg=far.lat<0?-1:1, e=(sg<0?far.p.L:far.p.R)-.3; if(far.lat*sg<e+.2) gone=true; else { const mv=(q,x,z)=>{ const k=e-q.lat*sg; return k>0?[x+Math.cos(q.p.h)*k*sg,z+Math.sin(q.p.h)*k*sg]:[x,z]; }; [ax,az]=mv(A,ax,az); [bx,bz]=mv(D,bx,bz); } } }
     if(gone) break;
     pos.push(ax,y+0.015,az, bx,y+0.015,bz);
     if(dirn===0) uv.push(0,v/12, 1,v/12); else uv.push(0.06,v/12, 0.44,v/12);
     if(i>0){ const q=(i-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); } }
    mesh(pos,idx,ROV,uv);
    const pts=L.map(q=>({x:q.x,z:q.z,y:y+0.015}));
    const ab={pts,sJ:view.sOfKm(k0),kmJ:k0,len:(L.length-1)*2.5,half,step:2.5,name:name||"",wrong:true,surface:"asph",y0:y,side:0,dir:Math.atan2(L[2].x-L[0].x,-(L[2].z-L[0].z)),
     cx:(L[0].x+L[L.length-1].x)/2,cz:(L[0].z+L[L.length-1].z)/2,R:(L.length-1)*1.25+20,fillets:[],rabArm:true};
    ctx.branches.push(ab); view.branches.push(ab);
    // 道路名
    if(name&&(dirn!==1||a[4]<0)){ const q=pointAt(L,14), l=Math.hypot(q.dx,q.dz)||1, ux=q.dx/l, uz=q.dz/l, h=Math.atan2(ux,-uz);
     this.nameSign(ctx,{x:q.x-uz*(half+2.2),z:q.z+ux*(half+2.2),y,h,nx:Math.cos(h),nz:Math.sin(h)},name); }
   }
   // Give Way: 環へ入る車線を横切る破線と、左側の標識
   if(dirn>=0){ const q=pointAt(L,0.9), l=Math.hypot(q.dx,q.dz)||1, ox=q.dx/l, oz=q.dz/l;   // 外向き
    const ix=-ox, iz=-oz, lx=iz, lz=-ix;   // 環へ向かう向き / その左
    const w0= dirn===0? 0 : -half, w1=half;   // 左側通行: 入る車線は (環へ向かう向きの) 左半分 = 外向きの右側
    const rxo=-oz, rzo=ox;   // 外向き右
    for(let w=w0+0.3;w<w1-0.2;w+=1.2){ B.add(tpl("stripe"),M4(q.x+rxo*(w+0.3),y+0.03,q.z+rzo*(w+0.3),0.6,0.01,0.3,-Math.atan2(ix,-iz)+Math.PI/2),linCol(0xf2f0e6)); }
    const hIn=Math.atan2(ix,-iz), sp=pointAt(L,2.5);
    this.signMesh(ctx,{x:sp.x+lx*(half+1.4)*-1*-1,z:sp.z+lz*(half+1.4),y,h:hIn,nx:Math.cos(hIn),nz:Math.sin(hIn)},"giveway","",0.9,0.8,1.9);
    // 予告 (ラウンドアバウトあり)
    if(L.length>30){ const pq=pointAt(L,65); this.signMesh(ctx,{x:pq.x+lx*(half+1.6),z:pq.z+lz*(half+1.6),y,h:hIn,nx:Math.cos(hIn),nz:Math.sin(hIn)},"warn","rab",1.2,1.2,1.8); }
   }
  });
  // 分離島: 上下線 (一方通行の組) の間 / 対面通行の流入路の中央の涙形
  const island=(eA,eB)=>{ // eA, eB: 島の両側の縁 [{x,z}] (同じ数)
   if(eA.length<2) return; const top=[],ti=[],wall=[],wi=[], NC=Math.max(1,Math.ceil(Math.hypot(eA[0].x-eB[0].x,eA[0].z-eB[0].z)/3));
   // 環側の縁は環道の外周に沿う円弧 (直線で結ぶと環道の上にかぶる)
   const outR=q=>{ const d=Math.hypot(q.x-C.x,q.z-C.z), f=d<rOut+0.4?(rOut+0.4)/(d||1):1; return {x:C.x+(q.x-C.x)*f,z:C.z+(q.z-C.z)*f}; };
   const G=eA.map((p,i)=>Array.from({length:NC+1},(_,j)=>outR({x:p.x+(eB[i].x-p.x)*j/NC,z:p.z+(eB[i].z-p.z)*j/NC})));
   G.forEach((g,i)=>{ for(const q of g) top.push(q.x,y+0.17,q.z); if(i>0) for(let j=0;j<NC;j++){ const q=(i-1)*(NC+1)+j, w=q+NC+1; ti.push(q,q+1,w, q+1,w+1,w); } });
   mesh(top,ti,urban?M.grassU:GR);
   const rim=G[0].slice().reverse().concat(G.slice(1).map(g=>g[0]),G.slice(1).reverse().map(g=>g[NC]),[G[0][NC]]);
   for(let i=0;i<rim.length;i++){ wall.push(rim[i].x,y,rim[i].z, rim[i].x,y+0.19,rim[i].z); if(i>0){ const q=(i-1)*2; wi.push(q,q+1,q+2, q+1,q+3,q+2); } }
   mesh(wall,wi,M.kerb);
   // 島を物の配置よけとして登録
   const mid=eA.map((p,i)=>{ const q=outR({x:(p.x+eB[i].x)/2,z:(p.z+eB[i].z)/2}); return {x:q.x,z:q.z,y:y+0.17}; });
   const wmax=Math.max(...eA.map((p,i)=>Math.hypot(p.x-eB[i].x,p.z-eB[i].z)))/2;
   const ib={pts:mid,sJ:view.sOfKm(k0),kmJ:k0,len:mid.length*2,half:wmax+0.3,step:2,name:"",ring:true,island:true,surface:"asph",y0:y+0.17,side:0,dir:null,cx:mid[0].x,cz:mid[0].z,R:mid.length*2+wmax+10,fillets:[]};
   ctx.branches.push(ib); view.branches.push(ib);
  };
  r.arms.forEach((a,ia)=>{ const ib=a[4];
   if(ib>ia){ const A=lines[ia], Bl=lines[ib]; if(A.length<3||Bl.length<3) return;
    const hA=a[2]?Math.max(a[1],5.4):a[1], hB=r.arms[ib][2]?Math.max(r.arms[ib][1],5.4):r.arms[ib][1], eA=[], eB=[];
    // 環を斜めに離れる道は、道の縁が環の外へ出た所から島を始める (それより手前は道と環が重なっている)
    let dA=0.6, dB=0.6; for(let q=0;q<120;q++){ const pa=pointAt(A,dA), pb=pointAt(Bl,dB), dx=pb.x-pa.x, dz=pb.z-pa.z, g=Math.hypot(dx,dz)||1, rr=(p,h)=>Math.hypot(p.x+dx/g*h-C.x,p.z+dz/g*h-C.z)<rOut+0.4, a1=rr(pa,hA+0.3)&&dA<40, b1=rr(pb,-hB-0.3)&&dB<40; if(!a1&&!b1) break; if(a1) dA+=0.5; if(b1) dB+=0.5; }
    for(let d=0;d<46;d+=2){ const pa=pointAt(A,d+dA), pb=pointAt(Bl,d+dB), dx=pb.x-pa.x, dz=pb.z-pa.z, g=Math.hypot(dx,dz);
     if(g<hA+hB+1.0) break; if(d+dA>(A.length-1)*2.5||d+dB>(Bl.length-1)*2.5) break;
     const ux=dx/g, uz=dz/g; eA.push({x:pa.x+ux*(hA+0.3),z:pa.z+uz*(hA+0.3)}); eB.push({x:pb.x-ux*(hB+0.3),z:pb.z-uz*(hB+0.3)}); }
    if(eA.length>=2){ const g=Math.hypot(eA[eA.length-1].x-eB[eB.length-1].x,eA[eA.length-1].z-eB[eB.length-1].z);   // 先端をとがらせる
     const tip={x:(eA[eA.length-1].x+eB[eB.length-1].x)/2,z:(eA[eA.length-1].z+eB[eB.length-1].z)/2}; if(g>0.4){ eA.push(tip); eB.push(tip); } }
    island(eA,eB);
   } else if(a[3]===0&&a[4]<0){ const L=lines[ia]; if(L.length<6) return;   // 対面通行: 中央に涙形 (環側が太い)
    const eA=[], eB=[]; const Ls=Math.min(16,(L.length-1)*2.5-2);
    for(let d=0.8;d<=Ls;d+=1.6){ const q=pointAt(L,d), l=Math.hypot(q.dx,q.dz)||1, rx=-q.dz/l, rz=q.dx/l, t=(d-0.8)/(Ls-0.8), w=Math.max(0.05,(0.9+0.25*Math.min(1,a[1]/3.5))*Math.sqrt(Math.max(0,1-t))*Math.min(1,(d+0.4)/2));
     eA.push({x:q.x-rx*w,z:q.z-rz*w}); eB.push({x:q.x+rx*w,z:q.z+rz*w}); }
    island(eA,eB);
   }
  });
 }
},
branches(ctx){
 const {view,kmA,kmB,s0,s1}=ctx;
 const D=Math.PI/180;
 // 曲がり損ね (ルートの右左折地点)
 for(const j of view.junctions){
  if(j.s<s0||j.s>=s1||j.built) continue; j.built=true;
  const m=j.m; if(!m.wrong||j.osm) continue;   // OSM 区間は実際の交差道路 (下の arms) が曲がり損ねの道になる
  const ang={S:0,L:-90*D,R:90*D,veerL:-30*D,veerR:30*D}[m.wrong]||0;
  const nm={S:"(直進)",L:"(左)",R:"(右)"}[m.wrong]||"";
  this.makeBranch(ctx,j.s,ang,{h:j.h,wrong:true,name:m.wrong==="S"? (m.note&&m.note.includes("空港")?"Airport Road":"") : "",len:m.wrong==="S"?260:200,fromCentre:m.wrong==="S"||m.wrong.startsWith("veer"),sign:false});
 }
 // 曲がってはいけない分岐 (Daly Waters 等)
 for(const t of RP_TRAPS){ if(t.km>=kmA&&t.km<kmB&&!t.dummy) this.makeBranch(ctx,view.sOfKm(t.km),(t.side==="R"?90:-90)*D,{wrong:true,name:t.name,len:240}); }
 // 脇道 (t/o) — すべて走行可能
 const near=(k)=>RP_MANEUVERS.some(m=>Math.abs(m.km-k)<0.08);
 const osmHere=(k)=>OsmRoute.townAt(k)&&Route.real(k);
 for(const e of Route.eventsIn(kmA,kmB,"sideroad")){
  if(near(e.km)||osmHere(e.km)||this.brNear(view,view.sOfKm(e.km),25)) continue;   // 縮尺区間で脇道が数 m 間隔に並ばないように
  const dirt=/station|track|dirt|H\/S|homestead|quarry|stn|camp/i.test(e.t);
  const name=this.signName(e.t);
  this.makeBranch(ctx,view.sOfKm(e.km),(e.v==="R"?1:-1)*(80+rnd()*20)*D,{name,surface:dirt?"gravel":"asph",half:dirt?3.0:3.6,len:200});
 }
 // 信号交差点の交差道路 (左右とも)
 for(const e of Route.eventsIn(kmA,kmB,"signal")){
  if(near(e.km)||osmHere(e.km)||this.brNear(view,view.sOfKm(e.km),25)) continue;
  for(const sd of [-1,1]) this.makeBranch(ctx,view.sOfKm(e.km),sd*90*D,{name:sd<0?this.signName(e.t):"",len:160});
 }
 /* 中央分離帯のある道からルートが曲がる所: 本線の断面は手前 42 m で 2 車線に戻る (profAt) ので、向こう側の車線が斜めに切れて交差点まで草地になる。
  その車線を交差点まで真っすぐ延ばす (走行・分岐の判定には使わない) */
 for(const m of RP_MANEUVERS){ const t=m.osm; if(!t||!/^(L|R)$/.test(m.turn)||m.km<kmA-0.05||m.km>=kmB+0.05||!Route.real(m.km)) continue;
  const sM=view.sOfKm(m.km);
  for(const dk of [-0.054,0.054]){ const k0=m.km+dk; if(k0<t.km0||k0<kmA||k0>=kmB) continue; const pr=OsmRoute._profRaw(t,k0); if(pr.ow||pr.m1<1.5||pr.R-pr.m1<3) continue;
   const sA=view.sOfKm(k0); if(sA>=view.road.builtS-1||sM>=view.road.builtS-1) continue;
   const p0=view.roadPoint(sA), hw=(pr.R-pr.m1)/2;
   this.makeBranch(ctx,sA,dk<0?0:Math.PI,{h:p0.h,off:(pr.m1+pr.R)/2,half:hw,len:Math.abs(sA-sM)+(dk<0?hw:5),carriage:dk<0?1:-1,noFillet:true,sign:false}); } }
 // OSM 区間の交差道路 (実際の向き)。動作地点の腕は曲がり損ねの道として扱う
 for(const t of OsmRoute.towns){
  if(t.km1<kmA||t.km0>=kmB) continue;
  /* 中央分離帯のある道を横切る所は、片側ずつの道 (同じ向きへ 10〜25 m おきに出る腕) と、その間の名前のない細い道が重なって描かれる。
   近く (25 m 以内)・同じ側・向きの差 55° 以内の腕は 1 本だけ描く (曲がり損ねの道 > 名前のある道 > 名前のない道 の順に残す) */
  const keepA=[], rank=a=>(RP_MANEUVERS.some(m=>m.osm===t&&Math.abs(m.km-a.k)<0.015)?0:a.name?1:2);
  const cand=t.arms.filter(([k])=>k>=kmA&&k<kmB).map(([k,hb,name])=>{ const Hk=OsmRoute.H(t,k); return {k,name,ang:Math.atan2(Math.sin(hb-Hk),Math.cos(hb-Hk))}; });
  cand.sort((a,b)=>rank(a)-rank(b)||a.k-b.k);
  const dup=new Set();
  for(const a of cand){ if(Math.abs(a.ang)<0.2||Math.abs(a.ang)>2.9) continue;
   if(keepA.some(b=>Math.abs(b.k-a.k)<0.025&&Math.sign(b.ang)===Math.sign(a.ang)&&Math.abs(b.ang-a.ang)<55*D)) dup.add(a.k+"|"+a.ang.toFixed(4)); else keepA.push(a); }
  for(const [k,hb,name,half,shape] of t.arms){
   if(k<kmA||k>=kmB||k<=t.km0+0.005||k>=t.km1-0.005||!Route.real(k)) continue;
   { const Hk=OsmRoute.H(t,k), an=Math.atan2(Math.sin(hb-Hk),Math.cos(hb-Hk)); if(dup.has(k+"|"+an.toFixed(4))) continue; }
   if(k<RP_START.km+0.07&&!(DarwinSq.fr&&name==="Mitchell Street")) continue;   // スタート会場の出口まわり: 経路の右折と一続きの Mitchell Street だけ
   if((t.rabs||[]).some(r=>r.ks.some(([q0,q1])=>k>q0-0.012&&k<q1+0.012))) continue;   // ラウンドアバウトの腕は roundabouts() で描く
   const Hk=OsmRoute.H(t,k), ang=Math.atan2(Math.sin(hb-Hk),Math.cos(hb-Hk));
   if(Math.abs(ang)<0.2||Math.abs(ang)>2.9) continue;
   const atMan=RP_MANEUVERS.some(m=>m.osm===t&&Math.abs(m.km-k)<0.015);
   const L=atMan?200:150;
   this.makeBranch(ctx,view.sOfKm(k),ang,{name,wrong:atMan,len:L,plain:k<0.07,half:k<0.07? 5.2 : half||3.5,shape,shapeRef:Hk,sign:!!name&&!atMan,noFillet:atMan});   // ルートが曲がる交差点は路端が曲線なので隅切りしない
  }
 }
 // 市街地 (OSM 区間外) の交差する脇道 110 m ごと: 隅切り・縁石・止まれ線つきの分岐道路として作る
 const uk=biomeAt((kmA+kmB)/2).urban;
 if(uk&&uk!=="parklands") for(let s=Math.ceil(s0/330)*330+40;s<s1;s+=330){
  const kk=view.kmOfS(s); if(OsmRoute.townAt(kk)&&Route.real(kk)) continue;
  if(this.brNear(view,s,10)) continue;
  for(const sd of [-1,1]) this.makeBranch(ctx,s,sd*90*D,{len:180,half:4,sign:false});
 }
 // ラウンドアバウトの他の出口
 for(const j of view.junctions){ if(j.s>=s0&&j.s<s1&&j.m.turn==="rab"&&!j.osm&&!j.rabBuilt){ j.rabBuilt=true;
  for(const a of [-90,90]) if(!((j.m.exit==="R"&&a===90)||(j.m.exit==="L"&&a===-90))) this.makeBranch(ctx,j.s+26,a*D,{h:j.h,len:150,sign:false}); } }
},
/* ---- CS 構内・強制ドライバー交代の駐車帯・スタート/ゴール ---- */
padRibbon(ctx,sa,sb,la,lb,color,y=0.012){
 const view=ctx.view, c=new THREE.Color(color).convertSRGBToLinear();
 if(!this._padMat) this._padMat=new THREE.MeshLambertMaterial({vertexColors:true,map:detailTex(),polygonOffset:true,polygonOffsetFactor:-1});
 const sA=clamp(sa,0,view.road.builtS-1), sB=clamp(sb,0,view.road.builtS-1); if(sB-sA<5) return;
 (ctx.pads||(ctx.pads=[])).push([sA,sB,la,lb,y]);
 // 横に細かく割り、地面が盛り上がる所ではその上に沿わせる (地面が四角く突き出ない)
 const n=Math.max(1,Math.ceil((lb-la)/3)), cols=[]; for(let k=0;k<=n;k++) cols.push({off:la+(lb-la)*k/n});
 ctx.grp.add(this.ribbon(view,sA,sB,cols,typeof PVG!=="undefined"&&PV.on()?PVG.yard():this._padMat,(s,p)=>({at:(cc,x,z)=>({y:Math.abs(cc.off0)>view.SHOULDER&&!p.deck? Math.max(y,cc.cut?y:Math.min(this.groundY(view,s,cc.off0)-p.y+.02,.6)) : y,c,u:x*0.25,v:z*0.25})})));
},
/* CS の敷地 (舗装・砂利) の上に、アリ塚・岩・茂みを生やさない */
padLots(ctx){ const {view}=ctx, L=view.road.lots||(view.road.lots=[]); for(const [sA,sB,la,lb] of ctx.pads||[]) for(let s=sA+3;s<=sB;s+=9) for(let l=la+3;l<=lb;l+=9){ const p=view.roadPoint(s); L.push({x:p.x+Math.cos(p.h)*l,z:p.z+Math.sin(p.h)*l,r:7}); } },
/* 停止位置のまわりの敷地: 本線の舗装はそのまま見せて、道の端から half [m] までの両側だけを敷地の面にする */
padSides(ctx,sa,sb,half,color,y=0.012){
 const view=ctx.view, c=new THREE.Color(color).convertSRGBToLinear(), sA=clamp(sa,0,view.road.builtS-1), sB=clamp(sb,0,view.road.builtS-1); if(sB-sA<5) return;
 if(!this._padMat) this._padMat=new THREE.MeshLambertMaterial({vertexColors:true,map:detailTex(),polygonOffset:true,polygonOffsetFactor:-1});
 (ctx.pads||(ctx.pads=[])).push([sA,sB,-half,half,y]);
 const n=Math.max(2,Math.ceil((half-5)/3)), edge=(p,sd)=>((sd<0?p.L:p.R)||5)+.05;
 for(const sd of [-1,1]){ const cols=[]; for(let k=0;k<=n;k++) cols.push({offFn:p=>{ const e=edge(p,sd); return sd*(e+Math.max(0,half-e)*k/n); }}); if(sd<0) cols.reverse();
  ctx.grp.add(this.ribbon(view,sA,sB,cols,typeof PVG!=="undefined"&&PV.on()?PVG.yard():this._padMat,(s,p)=>({at:(cc,x,z)=>{ const a=Math.abs(cc.off); return {y:a>view.SHOULDER&&!p.deck? Math.max(y,Math.min(this.groundY(view,s,cc.off)-p.y+.02,.6)) : a<edge(p,sd)+.01? 0 : y,c,u:x*0.25,v:z*0.25}; }}))); }
},
banner(ctx,s,lat,w,text,bg,fg,hgt=4.8){
 const view=ctx.view, q=this.at(view,s,lat), ry=-q.h;
 for(const sd of [-1,1]){ const px=q.x+q.nx*sd*w/2, pz=q.z+q.nz*sd*w/2; ctx.bs.get("solid").add(tpl("box"),M4(px,q.y,pz,0.35,hgt+1.2,0.35,ry),linCol(0x30343a)); }
 const m=new THREE.Mesh(new THREE.PlaneGeometry(w,1.3),new THREE.MeshLambertMaterial({map:HV.textBoard(text,bg,fg),side:THREE.FrontSide}));
 m.position.set(q.x,q.y+hgt+0.5,q.z); m.rotation.y=ry; ctx.grp.add(m); const back=new THREE.Mesh(m.geometry,m.material); back.position.copy(m.position); back.rotation.y=ry+Math.PI; ctx.grp.add(back);   // 裏からも読める向きに
},
crowd(ctx,s,lat,n,spread,shirts,o){
 for(let i=0;i<n;i++){ const a=s+rndr(-spread,spread), b=lat+rndr(-2,2), q=this.at(ctx.view,a,b); if(this.mainHit(ctx.view,q.x,q.z,0.8)) continue;
  if(typeof PV!=="undefined"&&PV.on()) for(const p of ctx.pads||[]) if(a>p[0]&&a<p[1]&&b>p[2]&&b<p[3]) q.y=Math.max(q.y,(ctx.view.roadPoint(a).y||0)+p[4]);   // 敷地の舗装の上に立たせる
  PR.person(ctx.bs,q.x,q.y,q.z,rnd()*6.28,rndPick(shirts),o||null); }
},
sites(ctx){
 const {view,kmA,kmB,bs}=ctx, W=view.ROAD_W, grp0=ctx.grp;
 const sAt=(k)=>view.sOfKm(k);
 // コントロールストップ
 for(const c of RP_CS){
  if(c.km<kmA-0.2||c.km>=kmB+0.2) continue;
  const sc=sAt(c.km); if(sc<ctx.s0-150||sc>=ctx.s1+150) continue;
  if(c.km<kmA||c.km>=kmB) continue;      // 1チャンクで一度だけ
  const padCol=c.n===3? 0x8f5f45 : c.n===7? 0xb98a6a : {weigh:0x8a8780,roadhouse:typeof PV!=="undefined"&&PV.on()? new THREE.Color(0x9c7458).lerp(new THREE.Color(biomeAt(c.km).soil),.45).getHex() : 0x9a8a74,lot:0x8d8b85,park:0x8d8b85,oval:0x8d8b85}[c.site]||0x8d8b85;
  if(OsmRoute.townAt(c.km)) this.padSides(ctx,sc-45,sc+45,14,padCol);   // 実形状の町: 敷地の道路そのものを使うので停止位置まわりだけ
  else this.padSides(ctx,sc-150,sc+150,24,padCol);
  const alice=c.n===5&&typeof Town!=="undefined"&&!!Town.at(c.km);   // 競技場の芝・柵・建物は js/render/town.js
  if(!alice&&!(c.n===9&&typeof Town!=="undefined"&&Town.at(c.km))&&(c.site==="park"||c.site==="oval")){ // 芝のオーバル
   const q=this.at(view,sc,40); const m=new THREE.Mesh(new THREE.CircleGeometry(1,48),new THREE.MeshLambertMaterial({color:new THREE.Color(0x7f8a4c).convertSRGBToLinear()}));   // 乾季の芝 (鮮やかすぎない)
   this.bldFree(q.x,q.z,40,grp0);
   m.scale.set(45,30,1); m.rotation.x=-Math.PI/2; m.position.set(q.x,q.y+0.01,q.z); ctx.grp.add(m);
  }
  const clear=(t,r)=>(view.road.lots||(view.road.lots=[])).push({x:t.x,z:t.z,r});   // 敷地の物の中に木や茂みを生やさない
  // 入口アーチ・停止枠・計時テント・係員
  this.banner(ctx,sc-45,0,14,`CONTROL STOP ${c.n} — ${c.name.toUpperCase()}`,"#c8102e","#ffffff");
  const q=this.at(view,sc,-2.4);
  bs.get("solid").add(tpl("box"),M4(q.x,q.y+0.015,q.z,0.25,0.01,5.2,-q.h),linCol(0xffffff));
  for(const d of [-2.6,2.6]){ const r=this.at(view,sc+d,-2.4); bs.get("solid").add(tpl("box"),M4(r.x,r.y+0.015,r.z,4.2,0.01,0.25,-r.h),linCol(0xffffff)); }
  const sq=this.at(view,sc+4,-2.4); this.signMesh(ctx,{...sq,y:sq.y-1.6},"banner","STOP",1.6,0.6,0.02);
  for(const [ds,dl] of [[-10,-12],[10,-12],[25,alice?11.5:14]]){ const t=this.at(view,sc+ds,dl); clear(t,5.2);
   for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) bs.get("solid").add(tpl("cyl5"),M4(t.x+u*2.9,t.y,t.z+v*2.9,0.05,2.6,0.05),linCol(0x8a8d90));
   bs.get("solidDS").add(tpl("hiproof"),M4(t.x,t.y+2.6,t.z,6,0.9,6,-t.h),linCol(alice?0x2450a8:0xffffff)); }
  this.crowd(ctx,sc,-11,8,10,[0xf6c400,0xf97316]);
  this.crowd(ctx,sc+20,alice?12:14,6,12,[0x2a5aa0,0xffffff,0xc0392b]);
  for(let k=0;k<5;k++){ const t=this.at(view,alice?sc-34+k*(k>1?21:15):sc-60+k*28,alice?13.4:18); PR.car(bs,t.x,t.y,t.z,-t.h+Math.PI/2*0,rnd()<0.5); }
  if(c.site==="roadhouse"){ const t=this.at(view,sc+40,-36); PR.roadhouse(bs,t.x,t.y,t.z,t.face); clear(t,21); }
  if(c.site==="weigh"&&typeof Town!=="undefined"&&Route.real(c.km)) Town.weigh(ctx,sc); else if(c.site==="weigh"){ const t=this.at(view,sc+30,-30); PR.shed(bs,t.x,t.y,t.z,t.face); }
  for(let k=0;k<16;k++){ const t=this.at(view,sc-80+k*10,(k%2?1:-1)*(W+1.2)); if(typeof PVT!=="undefined"&&PV.on()) PVT.cone(bs,t.x,t.y,t.z); else bs.get("solid").add(tpl("cone7"),M4(t.x,t.y,t.z,0.2,0.7,0.2),linCol(0xff6a00)); }
  const lim=this.at(view,sc-140,-(W+3.2)); this.signMesh(ctx,lim,"speed","25",0.9,1.12,1.9);
 }
 // 強制ドライバー交代 (Emerald Springs)。ゲームの停車帯は左の路肩。実際の場所は左が丘、右に駐車帯と店 (建物は実データ)
 const dc=RP_RULES.driverChange;
 { const pk=DC_PARK, km=(pk.km0+pk.km1)/2;
  if(km>=kmA&&km<kmB){
   const s0=sAt(pk.km0), s1=sAt(pk.km1), T=60;
   this.padRibbon(ctx,s0,s1,W+0.2,W+18,0x8c705a,0.004);                 // 砂利の路肩
   this.padRibbon(ctx,s0+T,s1-T,W+6,W+14,0x55575a,0.008);              // 舗装の側道
   for(const [a,b,sg] of [[s0,s0+T,1],[s1-T,s1,-1]]) for(let k=0;k<20;k++){   // 両端は本線へ斜めに寄る
    const u=(k+0.5)/20, f=sg>0? u : 1-u, sa=a+(b-a)*k/20, sb=a+(b-a)*(k+1)/20;
    this.padRibbon(ctx,sa,sb+0.5,W+0.2+5.8*f,W+4+10*f,0x55575a,0.008); }
   this.padRibbon(ctx,sAt(pk.shop0),sAt(pk.shop1),W+14,W+24,0x8c705a,0.006);   // 店の前庭
   for(let k=0;k<3;k++){ const t=this.at(view,sAt(pk.shop0)+20+k*14,W+19); PR.car(bs,t.x,t.y,t.z,-t.h+Math.PI/2,rnd()<0.5); }
  } }
 if(dc.km>=kmA&&dc.km<kmB){
  const sa=sAt(dc.km-0.03), sb=sAt(dc.km+dc.len+0.03);
  this.padRibbon(ctx,sa,sb,-W-16,-W+0.2,0x6a6560,0.005);
  this.banner(ctx,sa+20,-W-8,14,"COMPULSORY DRIVER CHANGE","#1f4f9c","#ffffff",3.6);
  this.crowd(ctx,(sa+sb)/2,-W-15,4,40,[0xf6c400]);
  const q=this.at(view,sa-80,-(W+4.2)); this.signMesh(ctx,q,"blue","DRIVER CHANGE\nUSE LEFT LANES",3.6,1.6,2.0);
 }
 // スタート: State Square (Darwin) ― Parliament House 前
 if(kmA<=0.001&&ctx.s0<view.sOfKm(0.01)){
  const s0=view.sOfKm(0);
  // 会場の舗装は直後の右折 (実形状) にかからないように手前で止め、幅も道路の外 12 m まで
  const sTurn=Math.min(...RP_MANEUVERS.filter(m=>m.km<0.2).map(m=>view.sOfKm(m.km)),s0+40);
  this.banner(ctx,s0,0,16,"BRIDGESTONE WORLD SOLAR CHALLENGE — START","#ffffff","#c8102e",5.2);
  if(DarwinSq.fr){
   this.crowd(ctx,s0-60,-9,46,70,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f],{crowd:true});
   this.crowd(ctx,s0-60,9,46,70,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f],{crowd:true});
  } else {
  this.padRibbon(ctx,s0-200,sTurn-14,-(W+7),W+7,0xc9c4b8);
  const ph=this.at(view,s0-60,-62);   // Parliament House (白い大きな立方体の建物・列柱)
  bs.get("solid").add(boxMetric(70,26,50),M4(ph.x,ph.y,ph.z,1,1,1,ph.face),linCol(0xf4f2ec));
  for(let k=0;k<12;k++){ const t=this.at(view,s0-60-30+k*5.4,-36); bs.get("solid").add(tpl("box"),M4(t.x,t.y,t.z,0.8,22,0.8,-t.h),linCol(0xfbfaf6)); }
  bs.get("solid").add(boxMetric(76,2,56),M4(ph.x,ph.y+26,ph.z,1,1,1,ph.face),linCol(0xe7e4dc));
  const sc=this.at(view,s0-60,62); bs.get("office").add(boxMetric(40,18,30,6,7),M4(sc.x,sc.y,sc.z,1,1,1,sc.face),linCol(0xffffff)); // Supreme Court 側の建物
  this.crowd(ctx,s0-60,-24,40,90,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f],{crowd:true});
  this.crowd(ctx,s0-60,24,40,90,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f],{crowd:true});
  }
  for(let k=0;k<10;k++){ const t=this.at(view,s0-20-k*14,(k%2?1:-1)*4); PR.solarCar(bs,t.x,t.y,t.z,-t.h+Math.PI,rndPick(["cat","mono","cruiser"]),rndPick([0xffffff,0xf97316,0x1f5f9b,0xc0392b]),Object.keys(Opponents.spec.cars)[k],true); }
  if(!DarwinSq.fr) for(let k=0;k<8;k++){ const t=this.at(view,s0-180+k*22,(k%2?1:-1)*20); PR.palm(bs,t.x,t.y,t.z,0.9); }
 }
 // ゴール: Victoria Park (Adelaide Street Circuit) の構内。左折後の構内路の両側にコンクリート壁と金網、
 // ゴールのアーチ・チェッカーの線・停止枠、左の路肩にゴールのボタン台 (降りて押す)、その先は撤収エリア (テント・車列) で道が終わる
 const fk=RP_FINISH.km, FP=typeof RP_FINISH_PARK!=="undefined"? RP_FINISH_PARK : null;
 if(fk>=kmA-0.5&&fk<kmB+0.5){
  const sf=sAt(fk), sT=FP? sAt(FP.turnNote)+FP.R*FP.deg*Math.PI/180+6 : sf-200, sE=sf+(FP?FP.after:60), S=bs.get("solid");
  if(sE>=ctx.s0-10&&sT<ctx.s1){
   const a0=Math.max(sT,ctx.s0), a1=Math.min(sE,ctx.s1), pvt=typeof PVT!=="undefined"&&PV.on(), net=[];
   // 壁 (2.5 m ごと) と金網の柱・網
   for(let s=Math.ceil(a0/2.5)*2.5;s<a1;s+=2.5){ for(const sd of [-1,1]){ if(sd<0&&s>sf-5&&s<sf+6) continue; const lat=sd*6.2, q=this.at(view,s+1.25,lat);   // ボタン台の所は壁を切る (歩いて近づける)   // at() の横の距離は道の端 (5 m) からの見かけの値 (実際の幅は warpOff が足す)
     S.add(tpl("box"),M4(q.x,q.y,q.z,0.5,0.9,2.45,-q.h),linCol(0xd9d6cf));
     if(Math.round(s/2.5)%2===0) S.add(tpl("box"),M4(q.x+q.nx*sd*0.3,q.y+0.9,q.z+q.nz*sd*0.3,0.06,2.6,0.06,-q.h),linCol(0x6d7176));
     if(pvt) net.push([q.x+q.nx*sd*.3,q.y+.92,q.z+q.nz*sd*.3,q.h]); else S.add(tpl("box"),M4(q.x+q.nx*sd*0.3,q.y+2.2,q.z+q.nz*sd*0.3,0.02,2.4,2.5,-q.h),linCol(0x9aa0a6)); } }
   if(pvt) PVT.net(ctx,net);   // 画質「PV」: 網目の見える金網
   // 縁石 (赤白)
   for(let s=Math.ceil(a0/2)*2;s<a1;s+=2){ for(const sd of [-1,1]){ const q=this.at(view,s+1,sd*5.35); S.add(tpl("box"),M4(q.x,q.y+0.02,q.z,0.7,0.05,2,-q.h),linCol(Math.round(s/2)%2?0xc8102e:0xf4f4f0)); } }
  }
  if(sf>=ctx.s0&&sf<ctx.s1){   // ゴールの所を含む塊で 1 回だけ (前後の塊で二重に置かない)
      this.banner(ctx,sf-14,0,16,"FINISH — ADELAIDE","#111111","#ffffff",5.2);
   for(let k=0;k<16;k++){ const t=this.at(view,sf-14,-4.5+k*0.6); S.add(tpl("box"),M4(t.x,t.y+0.016,t.z,0.6,0.01,0.6,-t.h),linCol(k%2?0x111111:0xffffff));
    const u=this.at(view,sf-13.4,-4.5+k*0.6); S.add(tpl("box"),M4(u.x,u.y+0.016,u.z,0.6,0.01,0.6,-u.h),linCol(k%2?0xffffff:0x111111)); }
   // 停止枠 (左車線, ゴールのボタンの横)
   { const p=view.roadPoint(sf), w=p.L-0.6, c=-p.L/2;
    for(const [ds,lt,len,wd] of [[-4,c,0.15,w],[4,c,0.15,w],[0,c-w/2,8,0.15],[0,c+w/2,8,0.15]]){ const q=this.at(view,sf+ds,lt); S.add(tpl("box"),M4(q.x,q.y+0.018,q.z,wd,0.01,len,-q.h),linCol(0xf6c400)); } }
   // ゴールのボタン台 (左の路肩) と案内板
   { const p=view.roadPoint(sf+1), q=this.at(view,sf+1,-5.9); S.add(tpl("box"),M4(q.x,p.y,q.z,0.6,1.1,0.6,-q.h),linCol(0x2b2f36));   // 箱の原点は底。台の高さは路面に合わせる
    const g=this.at(view,sf+2.4,-6.5); g.y=p.y; this.signMesh(ctx,g,"green","FINISH BUTTON",1.6,0.45,1.9); }   // 案内板はボタンの先 (ボタンを隠さない)
   this.skyline(ctx,sf);
   // サーキットの施設: 右にピット棟 (シャッターの並ぶ 2 階建て)、左にスタンド (段の客席と屋根)。道はまっすぐなので中心の向きで置く
   { const box=(sc,lat,w,h,len,col,y0=0)=>{ const q=this.at(view,sc,lat); S.add(tpl("box"),M4(q.x,q.y+y0,q.z,w,h,len,-q.h),linCol(col)); return q; };
    const pc=sf-105, PL=120;
    box(pc,26,12,7.2,PL,0xd9d9d4);                                       // ピット棟
    box(pc,26,14,0.45,PL+3,0x50565d,7.2);                                // 屋根のひさし
    box(pc,19.9,0.2,0.9,PL,0x1f4f9c,5.4);                                // 2 階の帯
    for(let k=0;k<14;k++) box(pc-PL/2+4.3+k*8.5,19.95,0.12,4.4,7.2,0x8b9096);   // シャッター
    { const q=this.at(view,pc,19.8), m=new THREE.Mesh(new THREE.PlaneGeometry(30,1.6),new THREE.MeshLambertMaterial({map:HV.textBoard("ADELAIDE  PIT BUILDING","#1f4f9c","#ffffff")}));
     m.position.set(q.x,q.y+6.4,q.z); m.rotation.y=-q.h-Math.PI/2; ctx.grp.add(m); }
    const gc=sf-95, GL=90;
    for(let k=0;k<7;k++){ box(gc,-(19+k*1.7),1.7,0.7+k*0.6,GL,0xbdbab2); box(gc,-(18.6+k*1.7),0.9,0.12,GL,k%2?0x1f4f9c:0x2563b0,0.7+k*0.6); }   // 段と客席
    for(let k=0;k<6;k++){ box(gc-GL/2+k*GL/5,-31.5,0.3,8.5,0.3,0x6d7176); box(gc-GL/2+k*GL/5,-17.8,0.25,8.5,0.25,0x6d7176); }   // 屋根の柱
    box(gc,-24.6,15,0.3,GL+2,0xeeeeea,8.5);                               // 屋根
    for(let i=0;i<70;i++){ const k=Math.floor(rnd()*7), q=this.at(view,gc+rndr(-GL/2+2,GL/2-2),-(18.9+k*1.7)); PR.person(bs,q.x,q.y+0.7+k*0.6+0.12,q.z,Math.PI/2-q.h+Math.PI,rndPick([0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f,0xf97316]),{crowd:true}); }
   }
   if(typeof PVT!=="undefined"&&PV.on()) PVT.finish(this,ctx,sf);   // 画質「PV」: シャッター・窓・1 席ずつの椅子
   // 観客 (壁の外) と撤収エリアのテント・車列
   this.crowd(ctx,sf-25,-12,40,30,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f,0xf97316],{crowd:true});
   this.crowd(ctx,sf-25,12,40,30,[0xffffff,0xc8102e,0x1f4f9c,0xf6c400,0x2e7d4f,0xf97316],{crowd:true});
   for(let k=0;k<12;k++){ const t=this.at(view,sf+18+(k>>1)*6,(k&1?1:-1)*(16+(k>>2)*0));
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]) S.add(tpl("cyl5"),M4(t.x+u*2.9,t.y,t.z+v*2.9,0.05,2.6,0.05),linCol(0x8a8d90));
    bs.get("solidDS").add(tpl("hiproof"),M4(t.x,t.y+2.6,t.z,6,0.9,6,-t.h),linCol(rndPick([0xffffff,0xf97316,0x1f5f9b,0xc0392b,0x2e7d4f]))); }
   for(let l=-7;l<=7;l+=2.5){ const q=this.at(view,sE-1.5,l); S.add(tpl("box"),M4(q.x,q.y,q.z,2.45,0.9,0.5,-q.h),linCol(0xd9d6cf)); }   // 道の終わりの壁
   for(let k=0;k<8;k++){ const t=this.at(view,sE-8-k*6,(k%2?1:-1)*24); PR.solarCar(bs,t.x,t.y,t.z,-t.h+Math.PI,rndPick(["cat","mono","cruiser"]),rndPick([0xffffff,0xf97316,0x1f5f9b,0xc0392b]),Object.keys(Opponents.spec.cars)[k]); }
   for(let k=0;k<24;k++){ const t=this.at(view,sf+rndr(-250,FP?FP.after-2:50),(rnd()<0.5?-1:1)*rndr(38,90)); PR.tree(bs,t.x,t.y,t.z,"redgum"); }
  }
 }
},
};
/* ============ 遠景の山並み (MacDonnell / Flinders / ブレイクアウェイ) ============ */
const Horizon={
mesh:null, lastKm:-1e9,
build(scene){
 // 奥と手前を同じメッシュで描く。低画質では従来の 2 本の帯と同じ面数。
 const N=this.N=GFX.key()==="low"?192:GFX.key()==="mid"?320:512;
 const count=N*4, idx=[], g=new THREE.BufferGeometry();
 for(let i=0;i<2*N;i++){
  const a=i*2, b=(i+1)%N===0?a-2*(N-1):a+2;
  idx.push(a,a+1,b,a+1,b+1,b);
 }
 g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(count*3),3));
 g.setAttribute("slope",new THREE.BufferAttribute(new Float32Array(count*3),3));
 g.setIndex(idx);
 this.heights=new Float32Array(N);
 // 雲より後に奥→手前の順に描く。遠方の深度精度が低い端末でも空が稜線を切り抜かない。
 const detail=typeof Atmos!=="undefined"&&Atmos.on&&Atmos.noise;
 const mat=new THREE.ShaderMaterial({side:THREE.BackSide,transparent:true,depthWrite:false,defines:{ROCK_DETAIL:detail?1:0},
  uniforms:{uGrain:{value:detail||null},uFog:{value:new THREE.Color()},uRock:{value:new THREE.Color()},uSun:{value:new THREE.Vector3()},
   uLight:{value:new THREE.Color()},uMist:{value:0}},
  vertexShader:`attribute vec3 slope; uniform vec3 uSun; varying vec4 vLand; varying vec3 vPos;
   void main(){
    vec3 d=normalize(mat3(modelMatrix)*vec3(position.x,0.,position.z));
    vec3 n=normalize(-d*.57+vec3(0.,.65,0.)+vec3(d.z,0.,-d.x)*slope.x);
    vPos=position; vLand=vec4(max(dot(n,uSun),0.),slope.yz,max(dot(d,uSun),0.));
    gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
   }`,
  fragmentShader:`uniform sampler2D uGrain; uniform vec3 uFog,uRock,uLight; uniform float uMist; varying vec4 vLand; varying vec3 vPos;
   void main(){
    float relief=smoothstep(.14,.94,vLand.y);
    float air=mix(.73,.35,relief)+vLand.z*.21;
    air=mix(air,.98,max(uMist,.38*pow(vLand.w,6.)));
    float light=vLand.x;
    #if ROCK_DETAIL
     vec2 q=vPos.xz*11.+vPos.y*vec2(3.,-4.);
     vec2 stone=texture2D(uGrain,q).rg;
     float strata=texture2D(uGrain,q*.52+vec2(0.,vPos.y*54.+stone.r*.3)).r;
     light=clamp(light+(.62*(stone.r-.5)+.5*(strata-.5))*relief,0.,1.);
    #endif
    vec3 rock=uRock*(.26*smoothstep(0.,.14,uLight.r)+uLight*(.14+1.12*light));
    gl_FragColor=vec4(mix(rock,uFog,air),1.-smoothstep(.55,.85,uMist));
   }`});
 this.mesh=new THREE.Mesh(g,mat);
 this.mesh.frustumCulled=false; this.mesh.renderOrder=-1;
 scene.add(this.mesh); this.lastKm=-1e9;
},
profile(km,rel){ // rel: 南を0とした相対方位(右=+)
 let h=6+5*vnoise(rel*3+km*0.002,1.3)+4*vnoise(rel*11,km*0.01);
 const side=(r,c,w)=>Math.exp(-Math.pow((((r-c+Math.PI*3)%(Math.PI*2))-Math.PI)/w,2));
 const bump=(c,w,k)=>Math.max(0,1-Math.abs(km-c)/w)*k;
 // MacDonnell: アリス前後で道路を横切る東西の稜線
 const mac=bump(1496,70,1);
 if(mac>0) h+=mac*(120+90*vnoise(rel*6,3.3)+30*vnoise(rel*20,1.1))*(0.35+0.65*Math.abs(Math.sin(rel)));
 // Flinders Ranges: ポートオーガスタ以南で東(左)側
 const fl=bump(2760,140,1);
 if(fl>0) h+=fl*side(rel,-Math.PI/2,0.9)*(100+80*vnoise(rel*9,7.1)+40*vnoise(rel*25,2.2));
 // ブレイクアウェイ(メサ): クーバーペディ北西
 const br=bump(2150,60,1);
 if(br>0) h+=br*side(rel,Math.PI/2,0.7)*(vnoise(rel*7,9.9)>0.45?28:6);
 // トップエンドの丘陵 / ヘイズクリーク
 h+=bump(190,120,1)*(25+20*vnoise(rel*5,4.4));
 // ジェームズ山脈(アリス南)
 h+=bump(1590,60,1)*(45+35*vnoise(rel*7,8.8))*Math.abs(Math.sin(rel));
 return h;
},
// 形は地理上の方角に固定し、進路変更で山が回らないようにする。
shape(km,hill){
 const {N,heights,mesh}=this, {position,slope}=mesh.geometry.attributes;
 const step=2*Math.PI/N;
 for(let layer=0;layer<2;layer++){
  const radius=layer ? .74 : .86;
  for(let i=0;i<N;i++){
   const a=i*step, x=Math.sin(a), z=-Math.cos(a), t=km*.003+layer*17;
   const rel=Math.atan2(x,-z);
   const range=this.profile(km,rel);
   const folds=vnoise(x*13+t,z*13)*.56+vnoise(x*34,z*34+t)*.30+vnoise(x*82+t,z*82)*.14;
   const hills=Math.max(0,hill-.5)*32*Math.max(0,vnoise(4*x+t,4*z)-.24);
   heights[i]=(range*(layer ? .17+.96*folds : .78+.64*folds)+hills)/1750;
  }
  for(let i=0;i<N;i++){
   const a=i*step, x=Math.sin(a)*radius, z=-Math.cos(a)*radius, j=(layer*N+i)*2;
   const tilt=(heights[(i+1)%N]-heights[(i+N-1)%N])/(2*step);
   position.setXYZ(j,x,-.025,z); position.setXYZ(j+1,x,heights[i]*radius,z);
   slope.setXYZ(j,tilt*.18,0,1-layer); slope.setXYZ(j+1,tilt,1,1-layer);
  }
 }
 position.needsUpdate=slope.needsUpdate=true;
 this.lastKm=km;
},
update(view,es){
 if(!this.mesh) return;
 const m=this.mesh, cam=view.camera, km=es.km, bio=biomeAt(km);
 m.position.set(cam.position.x,view.roadPoint(view.s).y,cam.position.z);
 m.rotation.y=-Math.PI-(view.sunOff||0);
 m.scale.setScalar(cam.far);
 if(Math.abs(km-this.lastKm)>.5) this.shape(km,bio.hill);
 // 毎コマ頂点色を書き換えず、日射と霧の色だけを渡す。
 const u=m.material.uniforms;
 if(view.scene.fog) u.uFog.value.copy(view.scene.fog.color);
 u.uRock.value.setHex(bio.id==="pt_augusta"||bio.id==="farm"?0x626971:Look.hill(bio.soil)).convertSRGBToLinear();
 u.uSun.value.copy(view.sun.position).sub(view.car.position).normalize();
 u.uLight.value.copy(view.sunLight.color).multiplyScalar(view.sunLight.intensity);
 // 強い雨では視程外の山を消す。暗い雨雲の下に明るい帯を残さない。
 u.uMist.value=Math.max((view.wxMix||0)*.55,typeof Rain!=="undefined"?Rain.I||0:0);
 m.visible=u.uMist.value<.85;
},
};
