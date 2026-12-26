"use strict";
/* ============ 町の外の道端の景色 (林・低木の帯、草の高さと色、赤土の路肩) ============
 2025 年の車載映像で見た様子を、区間ごとの表にした。映像に km の表示は無いので、境目は日ごとの走行距離と字幕からの推定。
 見た目だけに使う (風・転がり抵抗は biome の cov のまま)。衛星の 10 m マスの木 (Scenery.dataTrees) に足す形で置く。
 行: km0 〜 km1
  d: 帯の濃さ 0〜1 / near: 路肩の端から最初の列まで m / w: 種類の割合 [高い木, マルガ, 緑の低木] / z: 大きさ / leaf: 低木の葉の色
  gk: 道端の枯れ草の量の倍率 / gh: 草の高さの倍率 / tint: 草の色 (gm の割合で混ぜる) / gap: 草の無い土の幅 m / st: 丸い株を麦わら型の草に替える割合 / red: 路肩の砂利を土の色へ寄せる割合 */
const Roadside={
 ROWS:[
  {km0:14,  km1:230, d:.88,near:4.5,w:[.68,.04,.28],z:.86,leaf:0x66753f,gk:.8, gh:.62,tint:0x7a6540,gm:0.85,gap:.6, red:.35,st:0.7},   // Darwin の南: 道のすぐ脇まで林の壁、丈の低い茶色の草
  {km0:230, km1:330, d:.9, near:6,  w:[.66,.06,.28],z:.9, leaf:0x6a7746,gk:.75,gh:.6, tint:0x7d6844,gm:0.85,gap:.8, red:.4,st:0.7},
  {km0:330, km1:480, d:.6, near:8,  w:[.45,.1,.45], z:.66,leaf:0x737a4c,gk:.8, gh:.7, tint:0x8c7048,gm:0.75,gap:2.2,red:.65,st:0.6},   // Katherine の南: 赤い砂利の路肩と、とぎれがちな林
  {km0:480, km1:700, d:.78,near:7,  w:[.7,.08,.22], z:.84,leaf:0x737a4c,gk:.7, gh:.62,tint:0x806a45,gm:0.8, gap:1.2,red:.5,st:0.6},
  {km0:700, km1:960, d:0.8,near:9,  w:[.12,.28,.6], z:.8,leaf:0x6b7a45,gk:.85,gh:.72,tint:0xb39f6c,gm:0.65,gap:1.6,red:.7,st:0.5},    // Tennant Creek の北: 緑の低木の茂み
  {km0:960, km1:1086,d:.5, near:11, w:[.12,.5,.38], z:.7, leaf:0x6c7a4a,gk:.55,gh:.6, tint:0xa8925e,gm:0.6, gap:4,  red:1,st:0.4},      // 赤土の広い路肩
  {km0:1086,km1:1250,d:.12,near:14, w:[.15,.6,.25], z:.6, leaf:0x6f784e,gk:.8, gh:.62,tint:0xa8955f,gm:0.7, gap:1,  red:.6,st:0.35},
  {km0:1250,km1:1425,d:.62,near:22, w:[.04,.9,.06], z:.95,leaf:0x70775a,gk:1.15,gh:1.05,tint:0xcdb77e,gm:0.9,gap:0, red:.3,st:0.85},     // 麦わら色の草原と、奥のマルガの列
  {km0:1425,km1:1500,d:.2, near:13, w:[.15,.6,.25], z:.75,leaf:0x737a52,gk:1.05,gh:.85,tint:0xc4ad76,gm:0.8,gap:.5, red:.4,st:0.7},
  {km0:1500,km1:1600,d:.95,near:8,  w:[.03,.85,.12],z:.92,leaf:0x59633f,gk:.6, gh:.5, tint:0x847750,gm:0.7, gap:1,  red:.5,st:0.4},    // Alice Springs の南: 濃いマルガの林
  {km0:1600,km1:1800,d:.08,near:16, w:[0,.7,.3],    z:.6, leaf:0x737852,gk:.75,gh:.5, tint:0xb3a06a,gm:0.75,gap:1.2,red:.7,st:0.45},
  {km0:1800,km1:2100,d:.02,near:20, w:[0,.7,.3],    z:.55,leaf:0x73785a,gk:.62,gh:.42,tint:0xb09f70,gm:0.8, gap:1.5,red:.6,st:0.6},    // SA 北部: 木の無い低い草
  {km0:2100,km1:2285,d:0,  near:20, w:[0,1,0],      z:.5, leaf:0x73785a,gk:.6, gh:.36,tint:0xb8a578,gm:0.85,gap:1.8,red:.6,st:0.65},
  {km0:2285,km1:2385,d:.85,near:8,  w:[.05,.75,.2], z:.72,leaf:0x565a40,gk:.5, gh:.5, tint:0xa39068,gm:0.7, gap:3,  red:.7,st:0.3},    // Glendambo の北: 暗い低木の列
  {km0:2385,km1:2500,d:.05,near:16, w:[0,.7,.3],    z:.6, leaf:0x676c4c,gk:.4, gh:.4, tint:0xa58f66,gm:0.7, gap:2.5,red:.9,st:0.4},
  {km0:2500,km1:2645,d:.01,near:18, w:[0,.5,.5],    z:.5, leaf:0x6c7458,gk:.5, gh:.45,tint:0x9c8f64,gm:0.7, gap:1.2,red:.7,st:0.2},
  {km0:2645,km1:2716,d:.85,near:6.5,w:[.12,.13,.75],z:.92,leaf:0x65753f,gk:.7, gh:.55,tint:0x827c4b,gm:0.75,gap:1,  red:.4,st:0.4},    // Port Augusta の手前: 緑の低木の帯
  {km0:2724,km1:2896,d:.5, near:8,  w:[.3,.05,.65], z:.9, leaf:0x65753f,gk:.9, gh:.6, tint:0x87914c,gm:0.85,gap:1.2,red:.2,st:0.6},    // 農地: 低木とユーカリの並び、緑がかった草
  {km0:2896,km1:2990,d:.55,near:9,  w:[.42,.03,.55],z:1,  leaf:0x61713c,gk:.9, gh:.6, tint:0x7f8f45,gm:0.9, gap:1.2,red:.1,st:0.7},
 ],
 BLEND:8,
 NUM:["d","near","z","gk","gh","gm","gap","red","st"],
 _c1:new THREE.Color(), _c2:new THREE.Color(), _memo:new Map(),
 /* 表の値 (境目の前後 BLEND km でなめらかに変える)。表に無い所・イベントは null。0.25 km ごとに覚える */
 at(km){
  if(P.mode!=="race"||P.event) return null;
  const key=Math.floor(km*4); if(this._memo.has(key)) return this._memo.get(key);
  const k=(key+.5)/4, R=this.ROWS, i=R.findIndex(r=>k>=r.km0&&k<r.km1); let out=null;
  if(i>=0){ const a=R[i], B=this.BLEND; let b=null, t=0;
   if(i+1<R.length&&R[i+1].km0===a.km1&&k>a.km1-B){ b=R[i+1]; t=.5*(k-(a.km1-B))/B; } else if(i&&R[i-1].km1===a.km0&&k<a.km0+B){ b=R[i-1]; t=.5*(a.km0+B-k)/B; }
   out={...a}; if(b){ for(const n of this.NUM) out[n]=a[n]*(1-t)+b[n]*t; out.w=a.w.map((v,j)=>v*(1-t)+b.w[j]*t);
    for(const n of ["leaf","tint"]) out[n]=this._c1.setHex(a[n]).lerp(this._c2.setHex(b[n]),t).getHex(); } }
  if(this._memo.size>4000) this._memo.clear(); this._memo.set(key,out); return out;
 },
 /* 道端の林・低木の帯。道のりの決まった位置から乱数を作るので、チャンクの分け方や行き来で変わらない */
 place(ctx){
  const {view,bs,s0,s1}=ctx, S=Scenery, SH=view.SHOULDER, g=GFX.key(), rows=g==="low"?2:g==="high"?4:3, ST=4.5, o0=view.visOrigin||0, H=(a,b)=>hash2(a*1.37+.5,b*2.11);
  if(!this.at(view.kmOfS((s0+s1)/2))) return;
  for(let i=Math.ceil((s0+o0)/ST);i*ST-o0<s1;i++) for(const sd of [-1,1]){
   const c=i*ST-o0, km=view.kmOfS(clamp(c,0,view.road.builtS-1)), R=this.at(km); if(!R||R.d<.01||Town.at(km)||OsmRoute.townAt(km)||CS_WOODS.some(w=>km>w[0]&&km<w[1])||townKind(km)) continue;
   const lump=vnoise(i*.11+sd*31,sd*5.3+7), gate=R.d*(lump>.3?1.1:.15+.9*R.d*R.d);   // かたまりと、間の空き。濃い区間ほど切れ目が少ない
   for(let j=0;j<rows;j++){ const e=sd*7+j*19; if(H(i,e)>gate) continue;
    const s=c+(H(i,e+1)-.5)*ST, off=sd*(SH+R.near+j*6.5+5*H(i,e+2)); if(s<s0||s>=s1) continue;
    const p=view.roadPoint(clamp(s,0,view.road.builtS-1)); if(Cutting.blocks(km,off)||p.deck||p.wd||(p.bh||0)>.5||S.csZone(km,off)||S.pavedSite(view,s,off)||S.waterSite(view,s,off)||S.salt(km,off)||S.brNear(view,s,5+j*3,sd)) continue;
    const q=S.capAt(ctx,S.at(view,s,off)); if(q.blocked||!Number.isFinite(q.y)||!S.roadClear(view,q.x,q.z,s)||S.surfHit(ctx,q.x,q.z,2.6)) continue;
    if(S.reservedLot(ctx,q.x,q.z)) continue;   // 記念碑と案内板の周囲を空ける
    const u=H(i,e+3), z=R.z*(.72+.5*H(i,e+4));
    if(u<R.w[0]) this.gum(ctx,q,z,H(i,e+5),H(i,e+6));
    else if(u<R.w[0]+R.w[1]) this.mulga(ctx,q,z,R.leaf,H(i,e+5),j<2);
    else this.shrub(ctx,q,z,R.leaf,H(i,e+5)); } } },
 /* 道端の林の木: 葉が幹の半分より下まで茂る。1 本を少ない葉の束で作る (帯で見るための木) */
 gum(ctx,q,z,h,h2){
  const {bs}=ctx, T=(6+5*h)*z, ry=h2*6.28, dry=h2<.18, bark=h<.3?0xd9d2c4:0x7d7061, leaf=dry?0x93825a:h2<.55?0x6d7a4a:0x7b8053, lx=.12*Math.sin(ry)*T, lz=.12*Math.cos(ry)*T;
  bs.get("bark").add(tpl("trunk"),M4(q.x,q.y,q.z,.13*z+.03,T*.8,.13*z+.03,ry,.15*(h-.5),0),linCol(bark,.08));
  const n=GFX.key()==="low"?3:6, big=n<6?1.35:1;   // 低画質: 少なく大きい葉の束
  for(let b=0;b<n;b++){ const t=b/(n-1), a=ry+b*2.4, y=T*(.36+.6*t), R=T*(.17-.05*t)*big, w=T*(.2*(1-.75*t)+.03);
   PR._leaf(bs,M4(q.x+lx*t+Math.cos(a)*w,q.y+y,q.z+lz*t+Math.sin(a)*w,R*1.15,R*1.5,R*1.15,a*2,.35*Math.sin(a*1.7),.3*Math.cos(a)),linCol(Look.leaf(leaf),.16).clone().multiplyScalar(.7+.32*t),true); }
  PR._blob(bs,q.x,q.y,q.z,T*.3); },
 /* マルガ (アカシア): 根元から分かれた細い幹と、2〜4.5 m の暗い葉の茂み */
 mulga(ctx,q,z,leaf,h,stem){
  const {bs}=ctx, T=(2.9+1.9*h)*z, ry=h*40;
  const low=GFX.key()==="low"; if(stem&&!low) for(let b=0;b<3;b++) bs.get("bark").add(tpl("trunk"),M4(q.x,q.y,q.z,.055,T*.75,.055,ry+b*2.1,.32,0),linCol(0x4a4036,.08));
  for(let b=0;b<4;b+=low?2:1){ const a=ry+b*1.9, R=T*(.34-.03*b)*(low?1.25:1); PR._leaf(bs,M4(q.x+Math.cos(a)*T*.24,q.y+T*(.4+.16*b),q.z+Math.sin(a)*T*.24,R*1.25,R,R*1.25,a*2,.2*Math.sin(a),0),linCol(Look.leaf(leaf),.14).clone().multiplyScalar(.62+.1*b),true); }
  PR._blob(bs,q.x,q.y,q.z,T*.42); },
 /* 緑の低木: 地面から葉の茂る丸い茂み (高さ 1.5〜4 m) */
 shrub(ctx,q,z,leaf,h){
  const {bs}=ctx, r=(1.3+.7*h)*z, n=GFX.key()==="low"?2:h<.35?3:4;
  for(let b=0;b<n;b++){ const a=h*40+b*2.2, y=r*(.6+.5*b*(.6+h)); PR._leaf(bs,M4(q.x+Math.cos(a)*r*.62,q.y+y,q.z+Math.sin(a)*r*.62,r*1.25,r*(1.05-.12*b),r*1.25,a*3,.18*Math.sin(a),0),linCol(Look.leaf(leaf),.16).clone().multiplyScalar(.74+.13*b),true); }
  PR._blob(bs,q.x,q.y,q.z,r*1.5); },
};
