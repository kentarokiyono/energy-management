"use strict";
/* ============ 静的ジオメトリ結合 (チャンク単位で1マテリアル=1ドローコール) ============ */
function _tpl(geo,flat=true){
let g=geo.index? geo.toNonIndexed() : geo;
if(flat) g.computeVertexNormals();
return { p:g.attributes.position.array, n:g.attributes.normal.array, uv:g.attributes.uv?g.attributes.uv.array:null, c:g.attributes.color?g.attributes.color.array:null };
}
/* 岩の形 (4 種): 正 20 面体を細かくしてノイズででこぼこにし、平面で何か所か割って (角ばった割れ面)、底を平らに (半分埋まる)。
 頂点の明るさ: 上は日に焼けて明るく、下と割れ面のくぼみは暗く、黒っぽい筋 (砂漠の岩の表面の黒い膜) */
function _rockGeo(seed){
 let sd=seed*7919+13; const R=()=>((sd=(sd*16807)%2147483647)/2147483647);
 const g0=new THREE.IcosahedronGeometry(1,typeof GFX!=="undefined"&&GFX.key()==="high"? 3 : 2), P=g0.attributes.position, v=new THREE.Vector3();   // 細かく (写真の凹凸を載せても輪郭がカクカクしない)
 const ph=[R()*9,R()*9,R()*9], planes=[]; for(let k=0;k<5;k++){ const n=new THREE.Vector3(R()-0.5,R()*0.6-0.1,R()-0.5).normalize(); planes.push([n,0.45+R()*0.35]); }
 const nz=(x,y,z)=>Math.sin(x*2.1+ph[0])*Math.sin(y*2.7+ph[1])*Math.sin(z*2.3+ph[2])+0.5*Math.sin(x*5.3+ph[1])*Math.sin(y*4.9+ph[2])*Math.sin(z*5.7+ph[0]);
 for(let i=0;i<P.count;i++){ v.fromBufferAttribute(P,i);
  v.multiplyScalar(1+0.22*nz(v.x,v.y,v.z)+0.05*nz(v.x*3.1+1,v.y*3.3,v.z*2.9)+0.04*Math.sin(v.x*11+v.z*9));
  for(const [n,d] of planes){ const t=v.dot(n); if(t>d) v.addScaledVector(n,d-t); }
  if(v.y<-0.35) v.y=-0.35-(v.y+0.35)*0.1;
  P.setXYZ(i,v.x,v.y,v.z); }
 const g=g0.index? g0.toNonIndexed() : g0;
 g.computeVertexNormals();
 if(PHOTO.use()){   // なめらかな法線: 同じ位置の頂点の面の法線を平均 (割れ面の平らさは形のまま。輪郭のカクカクが消える)
  const Q=g.attributes.position, N=g.attributes.normal, acc=new Map(), key=i=>Math.round(Q.getX(i)*1e4)+","+Math.round(Q.getY(i)*1e4)+","+Math.round(Q.getZ(i)*1e4);
  for(let i=0;i<Q.count;i++){ const k=key(i); let a=acc.get(k); if(!a){ a=[0,0,0]; acc.set(k,a); } a[0]+=N.getX(i); a[1]+=N.getY(i); a[2]+=N.getZ(i); }
  for(let i=0;i<Q.count;i++){ const a=acc.get(key(i)), l=Math.hypot(a[0],a[1],a[2])||1; N.setXYZ(i,a[0]/l,a[1]/l,a[2]/l); } }   // 写真の岩肌のときはなめらかな法線 (割れ面の平らさは形のまま)
 const Q=g.attributes.position, col=new Float32Array(Q.count*3);
 for(let i=0;i<Q.count;i++){ const x=Q.getX(i), y=Q.getY(i), z=Q.getZ(i);
  let k=0.62+0.45*Math.min(1,Math.max(0,(y+0.35)/1.2));
  k*=1-0.5*Math.max(0,Math.sin(x*3.1+z*2.3+ph[0]*3)*Math.sin(y*9+ph[2]))**2;   // 黒い筋 (上から垂れる)
  k*=0.85+0.3*Math.abs(Math.sin(x*13+y*7+z*11+ph[1])*Math.sin(x*5-z*8+ph[2]));
  const li=Math.max(0,Math.sin(x*4.3+ph[1])*Math.sin(z*3.7+ph[0])*Math.sin(y*2.9+ph[2]+1)-0.15)*2.2;   // 灰色のまだら (赤い色を抜く)
  col[i*3]=k*(1-0.22*li); col[i*3+1]=k*(0.98-0.02*li); col[i*3+2]=k*(0.95+0.45*li); }
 g.setAttribute("color",new THREE.BufferAttribute(col,3));
 return g;
}
/* Karlu Karlu: PVの9個の花崗岩。丸み、上部の傾き、色の倍率を固定し、
   生成順や路上の乱数に依存させない。上下の極と経度の継ぎ目は頂点を共有する。 */
const KARLU_SHAPES=[
 [0.8291,0.1712,0.9318],[0.7416,-0.0766,1.1261],[0.6800,-0.1000,1.1224],
 [0.9801,0.0043,1.1731],[0.9318,0.1170,1.0394],[0.8384,-0.0596,0.9970],
 [0.8688,0.1509,1.1149],[0.7644,0.1852,0.9824],[0.9546,-0.0810,1.0649]
];
function karluStone(id,rows,half=false){
 const key="granite"+id+"_"+rows+(half?"H":"");
 if(TPL[key]) return TPL[key];
 const [power,lean,tone]=KARLU_SHAPES[id-1], cols=2*rows, p=[], colors=[];
 const curve=v=>Math.sign(v)*Math.pow(Math.abs(v),power);
 for(let j=0;j<=rows;j++){
  const v=Math.PI*(j/rows-0.5), pole=j===0||j===rows;
  for(let i=0;i<(pole?1:cols);i++){
   const u=i*2*Math.PI/cols, x=pole?0:Math.cos(u)*Math.cos(v), y=Math.sin(v), z=pole?0:Math.sin(u)*Math.cos(v);
   const w=x*3.2+y*1.6;
   const q=1+0.063*Math.sin(w+id)*Math.cos(z*3.1)+0.019*Math.sin(z*9.2+w*1.4)+0.012*Math.sin(y*13.2+w*0.93);
   const px=curve(x)*q;
   p.push(half?Math.min(px,-0.05):px,curve(y)*q,curve(z)*q);
   // 重なった岩の接触部の陰と風化の色むら。遠景でも同じ頂点色を使う。
   const t=Math.min(1,(y+1)*0.88);
   const contact=(id===1||id===4)?1-0.87*Math.max(0,y)**5:1;
   const stain=1-0.6*Math.max(0,Math.sin(w*2+id)*Math.sin(z*5-y*3))**2;
   const foot=(id===1||id===4||id===6)?0.5+0.5*Math.min(1,Math.max(0,y*2)):1;
   const k=(tone*(0.71+0.28*t*t*(3-2*t)))**2*contact*stain*foot;
   colors.push(k,k,k);
  }
 }
 const indices=step=>{
  const out=[], top=p.length/3-1;
  for(let i=0;i<cols;i+=step){
   const next=(i+step)%cols;
   for(let j=0;j<rows;j+=step){
    const a=1+(j-1)*cols, b=a+step*cols;
    if(j===0) out.push(0,b+i,b+next);
    else if(j+step===rows) out.push(a+i,top,a+next);
    else out.push(a+i,b+i,a+next, a+next,b+i,b+next);
   }
  }
  return out;
 };
 const g=new THREE.BufferGeometry(), near=indices(1);
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setIndex(near); g.computeVertexNormals();
 return TPL[key]={p:g.attributes.position.array,n:g.attributes.normal.array,c:new Float32Array(colors),lean,near,far:indices(2)};
}
/* アリ塚 (大聖堂型): 下が太く上へ細る塔に、縦の溝・こぶ・いくつかの尖塔。seed で形を変える。底面中心が原点・高さ 1・半径 1 前後
 slim=1 は脇の細い尖塔。頂点の明るさ: 根元は湿って暗め、上は日に焼けて明るい */
function _moundGeo(seed,slim=0){
 let sd=seed*7919+29; const R=()=>((sd=(sd*16807)%2147483647)/2147483647);
 const NA=22, NH=18, ph=[R()*6,R()*6,R()*6,R()*6], nf=4+Math.floor(R()*3), lx=(R()-0.5)*0.25, lz=(R()-0.5)*0.25;
 const tips=[]; if(!slim) for(let k=0;k<2+Math.floor(R()*2);k++) tips.push([R()*6.283,0.45+R()*0.35,0.35+R()*0.3]);   // 上の方で枝分かれする尖塔 (向き・高さ・強さ)
 const pos=[], col=[], ring=[];
 for(let j=0;j<=NH;j++){ const t=j/NH; const row=[];
  for(let i=0;i<NA;i++){ const a=i/NA*6.283;
   let r=Math.pow(1-t,slim?0.75:0.62)*(1+0.35*Math.pow(1-t,6))+0.035;   // 根元は裾が広がる
   r*=1+0.13*Math.sin(a*nf+ph[0]+t*1.5)*(0.35+0.65*t)+0.07*Math.sin(a*(nf*2+1)+ph[1])*(1-t);   // 縦の溝・ひだ
   r*=1+0.09*Math.sin(t*9+a*2+ph[2])*Math.sin(t*5.3+ph[3]);   // こぶ
   let x=Math.cos(a)*r, z=Math.sin(a)*r, y=t;
   for(const [ta,th,tk] of tips){ const da=Math.cos(a-ta), w=Math.max(0,(t-th)/(1-th)); if(w>0){ const k=tk*w*Math.max(0,da); x+=Math.cos(ta)*k*0.35; z+=Math.sin(ta)*k*0.35; y+=0.12*w*Math.max(0,da)*tk; } }
   x+=lx*t*t; z+=lz*t*t;
   row.push(pos.length/3); pos.push(x,y,z);
   const k=(0.72+0.38*t)*(0.9+0.2*Math.sin(a*nf+ph[0]+t*1.5)); col.push(k,k*0.97,k*0.93); }
  ring.push(row); }
 const top=pos.length/3; pos.push(lx,1.02,lz); col.push(1.1,1.06,1.0);
 // 同じ頂点を近景・遠景で共有。遠くでは縦横 1 つおきに結ぶ。
 const indices=step=>{
  const idx=[];
  for(let j=0;j<NH;j+=step) for(let i=0;i<NA;i+=step){
   const next=(i+step)%NA, a=ring[j][i], b=ring[j][next], c=ring[j+step][i], d=ring[j+step][next];
   idx.push(a,c,b, b,c,d);
  }
  for(let i=0;i<NA;i+=step) idx.push(ring[NH][i],top,ring[NH][(i+step)%NA]);
  return idx;
 };
 const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 const near=indices(1);
 g.setIndex(near); g.computeVertexNormals();
 return {p:g.attributes.position.array,n:g.attributes.normal.array,c:new Float32Array(col),near,far:indices(2)};
}
const TPL={};
// 車体は角を丸めた断面を積み上げる。隣の面と頂点を共有してから法線を求め、
// ボンネット・肩・ドアを横切る空の映り込みをつなげる。形は全車で共有。
function autoShell(name){
 const glass=name==="autoGlass", roof=name==="autoRoof";
 // 高さ、幅、前端、後端。客室の+Z側は立て気味にする。
 const rings=glass?[[0,1,-.5,.5],[.78,.884,-.219,.361],[1,.83,-.126,.304]]:
  roof?[[0,.837,-.13,.31],[.68,.801,-.112,.295],[1,.677,-.072,.261]]:
  [[0,.92,-.473,.473],[.19,.993,-.5,.5],[.72,1,-.498,.5],[.93,.976,-.485,.49],[1,.89,-.414,.425]];
 const p=[],idx=[],frame=[], n=12;
 for(let j=0;j<rings.length;j++){
  const [y,w,front,rear]=rings[j], x=w/2, r=.083*w, t=(rear-front)*.049;
  for(const [u,v] of [[-x+r,front],[x-r,front],[x-.2*r,front+.24*t],[x,front+t],
   [x,rear-t],[x-.2*r,rear-.24*t],[x-r,rear],[-x+r,rear],[-x+.2*r,rear-.24*t],[-x,rear-t],
   [-x,front+t],[-x+.2*r,front+.24*t]]) p.push(u,y,v);
  if(j) for(let i=0;i<n;i++){
   const a=(j-1)*n+i,b=(j-1)*n+(i+1)%n;
   // 客室の四隅だけ塗装に回す。同じ頂点を使い、窓とピラーを交差させない。
   const out=glass&&i%3!==0?frame:idx;
   out.push(a,a+n,b,b,a+n,b+n);
  }
 }
 if(!glass){
  const top=(rings.length-1)*n;
  p.push(0,1,0);
  for(let i=0;i<n;i++) idx.push(top+n,top+(i+1)%n,top+i);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setIndex(idx.concat(frame)); g.computeVertexNormals();
 if(glass){
  g.setIndex(frame); TPL.autoFrame=_tpl(g,false);
  g.setIndex(idx);
 }
 return _tpl(g,false);
}
function tpl(name){
if(TPL[name]) return TPL[name];
let g;
switch(name){
case "ico0": g=new THREE.IcosahedronGeometry(1,0); break;
case "ico1": g=new THREE.IcosahedronGeometry(1,1); break;
case "dode": g=new THREE.DodecahedronGeometry(1,0); break;
case "cone5": g=new THREE.ConeGeometry(1,1,5,1); g.translate(0,0.5,0); break;
case "cone7": g=new THREE.ConeGeometry(1,1,7,1); g.translate(0,0.5,0); break;
case "heap": { g=new THREE.ConeGeometry(1,1,14,5); g.translate(0,0.5,0); const p=g.attributes.position;   // ズリ山: 頂上は丸く、裾は広がって崩れた形
 for(let i=0;i<p.count;i++){ const x=p.getX(i), y=p.getY(i), z=p.getZ(i), a=Math.atan2(z,x), k=1+.16*Math.sin(3*a+y*5)+.09*Math.sin(7*a-y*9), r=Math.hypot(x,z); if(y<.001&&r<.01) continue; const q=r>.001?(r*(1-.12*Math.sin(Math.PI*y))+.03)*k/r:1; p.setXYZ(i,x*q,y>.9?.86:y*(1-.06*Math.cos(2*a)),z*q); }
 g.computeVertexNormals(); break; }
case "cyl5": g=new THREE.CylinderGeometry(1,1,1,5,1); g.translate(0,0.5,0); break;
case "cyl8": g=new THREE.CylinderGeometry(1,1,1,8,1); g.translate(0,0.5,0); break;
case "cyl12": g=new THREE.CylinderGeometry(1,1,1,12,1); g.translate(0,0.5,0); break;
case "twig": { // 先端は 1 点。底面と面積 0 の三角形を作らない。
 const p=[0,0,1,.866,0,-.5,-.866,0,-.5,0,1,0];
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setIndex([0,1,3,1,2,3,2,0,3]); break; }
case "limb": g=new THREE.CylinderGeometry(1,.69,1,5,1,true); g.translate(0,.5,0); return TPL[name]=_tpl(g,false);
case "shirt": // 肩を丸めた胴体。裾・腰・肩・首の4断面を全員で共有する
 g=new THREE.LatheGeometry([[.84,0],[.76,.37],[1,.86],[.36,1]].map(([r,y])=>new THREE.Vector2(r,y)),6);
 return TPL[name]=_tpl(g,false);
case "palmStem": {
 // 幹の裾と葉柄の基部は太く、古い葉痕で上部ほど明るくする。
 g=new THREE.LatheGeometry([[1.36,0],[.96,.13],[.72,.86],[1,1],[0,1]].map(([r,y])=>new THREE.Vector2(r,y)),6);
 const colors=[];
 for(let i=0;i<g.attributes.position.count;i++){
  const v=[.58,1,1.32,.84,.84][i%5];
  colors.push(v,v,v*.92);
 }
 g.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
 return TPL[name]=_tpl(g,false);
}
case "gumLimb": { // 主枝。中間の節を横に曲げ、三角断面2段で既存の幹と同じ12面に収める。
 const p=[],idx=[];
 for(const [x,y,z,r] of [[0,0,0,1],[1.65,.49,1.1,.8],[0,1,0,.28]]){
  for(let i=0;i<3;i++){
   const a=i*2*Math.PI/3;
   p.push(x+r*Math.cos(a),y,z+r*Math.sin(a));
  }
 }
 for(let j=0;j<6;j++){
  const k=j%3===2?j-2:j+1;
  idx.push(j,j+3,k,k,j+3,k+3);
 }
 g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));g.setIndex(idx);break; }
case "trunk": g=new THREE.CylinderGeometry(0.55,1,1,6,1,true); g.translate(0,0.5,0); break;
case "blade": g=new THREE.ConeGeometry(1,1,3,1,true); g.translate(0,0.5,0); break;
case "autoFrame": tpl("autoGlass"); return TPL.autoFrame;
case "bodyPanel": case "autoRoof": case "autoGlass":
 return TPL[name]=autoShell(name);
case "box": g=new THREE.BoxGeometry(1,1,1); g.translate(0,0.5,0); break;
case "stripe": // 道路の白線。従来の箱の上面だけを残す
 g=new THREE.PlaneGeometry(1,1); g.rotateX(-Math.PI/2); g.translate(0,.5,0); break;
case "boxC": g=new THREE.BoxGeometry(1,1,1); break;
case "plane": g=new THREE.PlaneGeometry(1,1); break;
case "gridStripeL": case "gridStripeR": { // 平行四辺形の帯。両端を標識板の縁で揃える。
 g=new THREE.PlaneGeometry(1,1);
 const p=g.attributes.position;
 for(let i=0;i<p.count;i++) p.setY(i,p.getY(i)+(name==="gridStripeL"?-1:1)*p.getX(i));
 break; }
case "gridBar": { // 断面の上半分だけ。中央はタイヤで磨かれ、縁の下は錆びて暗い
 const p=[],c=[];
 for(const [z,y,k] of [[.045,0,.12],[.032,.013,.56],[.018,.018,1],[-.018,.018,1],[-.032,.013,.56],[-.045,0,.12]]){
  for(const x of [-.5,.5]){ p.push(x,y,z); c.push(k,k*(.72+.28*k),k*(.55+.45*k)); }
 }
 g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setAttribute("color",new THREE.Float32BufferAttribute(c,3));
 const idx=[]; for(let a=0;a<8;a+=2) idx.push(a,a+1,a+2,a+2,a+1,a+3);
 g.setIndex(idx); break; }
case "starPicket": { // Y 断面の両面と頭の白塗り。軸を共有し、杭全体を一緒に傾ける
 const p=[],c=[];
 for(let i=0;i<3;i++){
  const x=Math.cos(i*Math.PI*2/3)*.025,z=Math.sin(i*Math.PI*2/3)*.025;
  for(const [lo,hi,col] of [[0,1.2,[.029,.042,.031]],[1.2,1.29,[.81,.81,.77]]]){
   const a=[0,lo,0],b=[x,lo,z],d=[0,hi,0],e=[x,hi,z];
   for(const v of [a,b,d,b,e,d,d,b,a,d,e,b]){ p.push(...v); c.push(...col); }
  }
 }
 g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setAttribute("color",new THREE.Float32BufferAttribute(c,3)); break; }
case "rock0": case "rock1": case "rock2": case "rock3": TPL[name]=_tpl(_rockGeo(+name[4]+1),false); return TPL[name];
case "boulder0": case "boulder1": case "boulder2": return karluStone(+name[7]+1,6);
case "boulderH": return karluStone(4,6,true);
case "mound0": case "mound1": case "mound2": TPL[name]=_moundGeo(+name[5]+3); return TPL[name];
case "moundS": TPL[name]=_moundGeo(41,1); return TPL[name];
case "cabin": { // 車の客室: 幅 1・高さ 1・長さ 1 の箱の上面を前後左右にすぼめた形 (前のガラスは寝て、後ろは少し立つ)。底面中心が原点
 const B=[[-0.5,0,-0.5],[0.5,0,-0.5],[0.5,0,0.5],[-0.5,0,0.5]], T=[[-0.42,1,-0.1],[0.42,1,-0.1],[0.42,1,0.32],[-0.42,1,0.32]], pos=[];
 const q=(a,b,c,d)=>pos.push(...a,...b,...c,...a,...c,...d);
 q(T[0],T[3],T[2],T[1]); q(B[0],B[1],B[2],B[3]); q(B[0],T[0],T[1],B[1]); q(B[2],T[2],T[3],B[3]); q(B[1],T[1],T[2],B[2]); q(B[3],T[3],T[0],B[0]);
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); break; }
case "leaves": { // 葉の房: 細長い葉 (ひし形) を半径 1 の球の中に向きばらばらに散らす。法線は房の外向き (塊に見えず、ふんわり明暗)
 const pos=[],nor=[]; let sd=12345; const R=()=>{ sd=(sd*1664525+1013904223)>>>0; return sd/4294967296; };
 for(let i=0;i<26;i++){
  let cx,cy,cz; do{ cx=R()*2-1; cy=R()*2-1; cz=R()*2-1; }while(cx*cx+cy*cy+cz*cz>1);
  const a=R()*6.283, e=(R()-0.3)*1.4, L=0.55+R()*0.25, W=0.14+R()*0.06;
  const dx=Math.cos(a)*Math.cos(e)*L, dy=Math.sin(e)*L, dz=Math.sin(a)*Math.cos(e)*L;   // 葉の向き
  const sa=R()*6.283, wx=-Math.sin(a)*Math.cos(sa)*W, wy=Math.sin(sa)*W, wz=Math.cos(a)*Math.cos(sa)*W;   // 葉の幅の向き (ねじれ)
  const P0=[cx-dx/2,cy-dy/2,cz-dz/2], P1=[cx+wx,cy+wy,cz+wz], P2=[cx+dx/2,cy+dy/2,cz+dz/2], P3=[cx-wx,cy-wy,cz-wz];
  const nl=Math.hypot(cx,cy+0.4,cz)||1, N=[cx/nl,(cy+0.4)/nl,cz/nl];
  pos.push(...P0,...P1,...P2, ...P0,...P2,...P3); for(let k=0;k<6;k++) nor.push(...N);
 }
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3));
 TPL[name]=_tpl(g,false); return TPL[name]; }
case "leafpair": { // 重なり合う樹冠の房には縦の 2 枚だけ使う。
 const card=tpl("leafcard");
 return TPL[name]={p:card.p.subarray(0,36),n:card.n.subarray(0,36),uv:card.uv.subarray(0,24)}; }
case "leafcard": { // 葉の房 (切り抜き): 縦に交差する 2 枚 + 寝た 1 枚の板 (半径 1)。法線は房の外向き (ふんわり明暗)
 const pos=[],nor=[],uv=[];
 const quad=(P)=>{ const idx=[0,1,2,0,2,3], U=[[0,0],[1,0],[1,1],[0,1]]; for(const k of idx){ const p=P[k]; pos.push(...p); const l=Math.hypot(p[0],p[1]+0.5,p[2])||1; nor.push(p[0]/l,(p[1]+0.5)/l,p[2]/l); uv.push(...U[k]); } };
 for(const a of [0.3,0.3+Math.PI/2]){ const c=Math.cos(a), s=Math.sin(a); quad([[-c,-0.75,-s],[c,-0.75,s],[c,0.75,s],[-c,0.75,-s]]); }
 { const t=0.35; quad([[-1,-t,-1],[1,t,-1],[1,t,1],[-1,-t,1]]); }   // 少し傾けた横の板 (上から見ても透け過ぎない)
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(nor,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 TPL[name]=_tpl(g,false); return TPL[name]; }
case "aoblob": g=new THREE.PlaneGeometry(2,2); g.rotateX(-Math.PI/2); break;
case "frond": { // 垂れ下がるヤシの葉(先端に向かって細く下がる)
 // 葉身の先まで細く曲げる。根元は幹の頂点、外側は重みで弓なりに垂らす。
 const pos=[],uv=[], N=5;
 const width=t=>.022+.244*Math.sin(Math.PI*Math.pow(t,.84));
 const drop=t=>.12*t-.22*t*t-.57*t*t*t;
 for(let i=0;i<N;i++){
  const t0=i/N,t1=(i+1)/N;
  const w0=width(t0),w1=width(t1),y0=drop(t0),y1=drop(t1);
  pos.push(-w0,y0,t0, w0,y0,t0, w1,y1,t1, -w0,y0,t0, w1,y1,t1, -w1,y1,t1);
  uv.push(0,t0,1,t0,1,t1,0,t0,1,t1,0,t1);
 }
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); break; }
case "hiproof": { // 寄棟屋根 (幅1×奥行1、棟は奥行方向、高さ1)
 const r=0.5, k=0.18; // 棟の長さ比
 const A=[-r,0,-r],B=[r,0,-r],C=[r,0,r],D=[-r,0,r],E=[0,1,-k],F=[0,1,k];
 const tri=(a,b,c)=>[...a,...b,...c];
 const pos=[...tri(A,E,B),...tri(C,F,D),...tri(B,E,F),...tri(B,F,C),...tri(D,F,E),...tri(D,E,A)];
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 const uv=[]; for(let i=0;i<pos.length;i+=3) uv.push(pos[i]+0.5,pos[i+2]+0.5);
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); break; }
case "gable": { // 切妻屋根 (棟は奥行z方向)
 const r=0.5;
 const pos=[ -r,0,-r, 0,1,-r, r,0,-r,   -r,0,r, r,0,r, 0,1,r,
   -r,0,-r, -r,0,r, 0,1,r,  -r,0,-r, 0,1,r, 0,1,-r,
   r,0,-r, 0,1,-r, 0,1,r,   r,0,-r, 0,1,r, r,0,r ];
 g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 const uv=[]; for(let i=0;i<pos.length;i+=3) uv.push(pos[i+2]+0.5,pos[i+1]);
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); break; }
}
TPL[name]=_tpl(g);
return TPL[name];
}
/* メートル単位UVの箱 (ファサード/煉瓦テクスチャを実寸でタイル) 底面中心が原点 */
function boxMetric(w,h,d,uScale=1,vScale=1){
// 単位箱と面の順序を共有。建物ごとの BoxGeometry・非索引化・法線再計算を省く。
const t=tpl("box"), p=new Float32Array(t.p.length), uv=new Float32Array(t.uv.length);
for(let i=0;i<p.length;i+=3){
 p[i]=t.p[i]*w; p[i+1]=t.p[i+1]*h; p[i+2]=t.p[i+2]*d;
}
for(let i=0;i<uv.length;i+=2){ // ±X, ±Y, ±Z の順に各 12 頂点
 uv[i]=t.uv[i]*(i<24?d:w)/uScale;
 uv[i+1]=t.uv[i+1]*(i>=24&&i<48?d:h)/vScale;
}
return {p,n:t.n,uv,c:null};
}
const _gbM=new THREE.Matrix4(), _gbN=new THREE.Matrix3(), _gbQ=new THREE.Quaternion(), _gbE=new THREE.Euler(),
 _gbP=new THREE.Vector3(), _gbS=new THREE.Vector3(), _gbC=new THREE.Color();
/* 位置/スケール/回転(ry,rx,rz)から行列 */
function M4(x,y,z,sx,sy,sz,ry=0,rx=0,rz=0){
_gbE.set(rx,ry,rz,"YXZ"); _gbQ.setFromEuler(_gbE);
_gbP.set(x,y,z); _gbS.set(sx,sy,sz);
return _gbM.compose(_gbP,_gbQ,_gbS);
}
/* sRGB16進 → linear (色ジッタ付き) */
function linCol(hex,jit=0){
_gbC.setHex(hex);
if(jit){ const k=1+(rnd()-0.5)*2*jit; _gbC.r*=k; _gbC.g*=k*(1+(rnd()-0.5)*jit*0.4); _gbC.b*=k; }
_gbC.convertSRGBToLinear();
return _gbC;
}
class GeoBatch{
constructor(ao=0){ this.p=[]; this.n=[]; this.c=[]; this.uv=[]; this.ao=ao; this.it=[]; }   // it: 置いた物ごとの [始めの頂点, 終わりの頂点, 大きさ m] (FineBatch が使う)
/* t: tpl()/boxMetric() / m: Matrix4 / col: THREE.Color(linear) */
add(t,m,col,uvs=1){
const e=m.elements; _gbN.getNormalMatrix(m); const ne=_gbN.elements;
const i0=this.p.length/3; let bx0=Infinity,bx1=-Infinity,by0=Infinity,by1=-Infinity,bz0=Infinity,bz1=-Infinity;
const P=t.p,N=t.n,U=t.uv,TC=t.c; let r=col.r,g=col.g,b=col.b; const r0=r,g0=g,b0=b;
// 根元の暗がり (焼き込み): 置いた物の一番下から少しの高さまで色を暗くする (地面との接地感・葉の房の下側の陰)
let y0=0, zone=0; if(this.ao){ let lo=Infinity, hi=-Infinity; for(let i=1;i<P.length;i+=3){ const wy=e[1]*P[i-1]+e[5]*P[i]+e[9]*P[i+1]+e[13]; if(wy<lo) lo=wy; if(wy>hi) hi=wy; }
 if(hi-lo>0.3){ y0=lo; zone=Math.min(0.7,(hi-lo)*0.3); } }
for(let i=0,j=0;i<P.length;i+=3,j+=2){
 const x=P[i],y=P[i+1],z=P[i+2], wy=e[1]*x+e[5]*y+e[9]*z+e[13];
 if(TC){ r=r0*TC[i]; g=g0*TC[i+1]; b=b0*TC[i+2]; }   // 型に頂点ごとの明るさがあるとき (岩)
 const wx=e[0]*x+e[4]*y+e[8]*z+e[12], wz=e[2]*x+e[6]*y+e[10]*z+e[14]; this.p.push(wx,wy,wz); if(wx<bx0) bx0=wx; if(wx>bx1) bx1=wx; if(wy<by0) by0=wy; if(wy>by1) by1=wy; if(wz<bz0) bz0=wz; if(wz>bz1) bz1=wz;
 const nx=N[i],ny=N[i+1],nz=N[i+2];
 let ax=ne[0]*nx+ne[3]*ny+ne[6]*nz, ay=ne[1]*nx+ne[4]*ny+ne[7]*nz, az=ne[2]*nx+ne[5]*ny+ne[8]*nz;
 const l=Math.hypot(ax,ay,az)||1; this.n.push(ax/l,ay/l,az/l);
 if(zone>0){ const t=Math.min(1,(wy-y0)/zone), k=1-this.ao*(1-t*t*(3-2*t)); if(this.dust) this.c.push(r*k,g*Math.pow(k,1.35),b*Math.pow(k,1.8)); else this.c.push(r*k,g*k,b*k); } else this.c.push(r,g,b);   // 壁は赤土の汚れ色で
 if(U) this.uv.push(U[j]*uvs,U[j+1]*uvs); else this.uv.push(0,0);
}
this.it.push(i0,this.p.length/3,Math.max(bx1-bx0,by1-by0,bz1-bz0));
}
get empty(){ return this.p.length===0; }
/* 大きな塊 (三角形 8000 個以上) を T m 角のタイルに分けた複数のメッシュにする (三角形の中心で振り分け)。
 画面の外・影の範囲の外のタイルは描かない (見た目は同じで、描く量が減る) */
meshes(mat,opt,T=200){
 const nT=this.p.length/9, S=this.fine&&nT>=200? FineBatch.sizes(this,nT) : null; if(nT<8000||this.noSplit) return [FineBatch.whole(this.mesh(mat,opt),S)];
 const tiles=new Map(), P=this.p;
 for(let t=0;t<nT;t++){ const o=t*9, cx=(P[o]+P[o+3]+P[o+6])/3, cz=(P[o+2]+P[o+5]+P[o+8])/3, k=Math.floor(cx/T)+","+Math.floor(cz/T);
  let a=tiles.get(k); if(!a){ a=[]; tiles.set(k,a); } a.push(t); }
 if(tiles.size<2) return [FineBatch.whole(this.mesh(mat,opt),S)];
 const out=[];
 for(const list of tiles.values()){ if(S) list.sort((a,b)=>S[b]-S[a]||a-b); const g=new GeoBatch(); g.p=new Float32Array(list.length*9); g.n=new Float32Array(list.length*9); g.c=new Float32Array(list.length*9); g.uv=new Float32Array(list.length*6);
  let i=0; for(const t of list){ for(let k=0;k<9;k++){ g.p[i*9+k]=P[t*9+k]; g.n[i*9+k]=this.n[t*9+k]; g.c[i*9+k]=this.c[t*9+k]; } for(let k=0;k<6;k++) g.uv[i*6+k]=this.uv[t*6+k]; i++; }
  out.push(S? FineBatch.mark(g.mesh(mat,opt),list,S) : g.mesh(mat,opt)); }
 return out; }
mesh(mat,{cast=false,receive=true}={}){
// 分割済みタイルは描画用の配列に直接格納。Float32BufferAttribute の再コピーを避ける
const asFloat=a=>a instanceof Float32Array?a:new Float32Array(a);
const g=new THREE.BufferGeometry();
g.setAttribute("position",new THREE.BufferAttribute(asFloat(this.p),3));
g.setAttribute("normal",new THREE.BufferAttribute(asFloat(this.n),3));
g.setAttribute("color",new THREE.BufferAttribute(asFloat(this.c),3));
g.setAttribute("uv",new THREE.BufferAttribute(asFloat(this.uv),2));
g.computeBoundingSphere();
const m=new THREE.Mesh(g,mat); m.castShadow=cast; m.receiveShadow=receive; m.matrixAutoUpdate=false;
return m;
}
}
/* 道の区画の束 (建物・柵・標識・小物) は、置いた物を大きい順に並べておき、遠くでは 1 画素に満たない小さな物を描かない。
   見た目は変わらず、頂点と細かすぎる三角形の仕事が減る。木の葉・岩・草は、小さな物の集まりで形を作るので対象外。?nofine で切る */
const FineBatch={
 off:typeof location!=="undefined"&&/[?&]nofine\b/.test(location.search), NO:new Set(["leafc","bushc","veg","bark","palm","leaf","rock","boulder","mound","aoblob","water","lawn","pvyard"]), TH:[.05,.08,.12,.18,.27,.4,.6,.9,1.35,2,3],
 /* 三角形ごとの、属する物の大きさ */
 sizes(b,nT){ const S=new Float32Array(nT).fill(1e6), I=b.it; for(let i=0;i<I.length;i+=3) S.fill(I[i+2],I[i]/3,I[i+1]/3); return S; },
 /* 頂点の並びは変えず (倒れる物が頂点の番号を覚えている)、描く順番だけを索引で持つ */
 whole(m,S){ if(!S) return m; const n=S.length, L=Array.from({length:n},(_,i)=>i).sort((a,b)=>S[b]-S[a]||a-b), ix=n*3>65535?new Uint32Array(n*3):new Uint16Array(n*3); for(let i=0;i<n;i++){ const t=L[i]*3; ix[i*3]=t; ix[i*3+1]=t+1; ix[i*3+2]=t+2; } m.geometry.setIndex(new THREE.BufferAttribute(ix,1)); return this.mark(m,L,S); },
 mark(m,L,S){ const N=L.length; if(S[L[N-1]]>=this.TH[this.TH.length-1]) return m; m.geometry.userData.fine=this.TH.map(t=>{ let a=0, b=N; while(a<b){ const c=(a+b)>>1; if(S[L[c]]>=t) a=c+1; else b=c; } return a*3; }); m.geometry.userData.all=N*3; return m; },
 /* カメラからの距離に合わせて描く範囲を決める。k: 距離 1 m あたり、1 画素になる大きさ (m) */
 k:0, frame(view){ const c=view.camera, r=view.renderer, vr=typeof VR!=="undefined"&&VR.on(), H=vr?2400:r.domElement.height*(typeof Post!=="undefined"&&Post.srK||1); this.k=this.off?0:.9*2/(H*c.projectionMatrix.elements[5]); },
 update(group,camera){ const F=group.fines; if(!F) return; const p=camera.position; for(const m of F){ const g=m.geometry, b=g.boundingSphere, s=Math.max(0,p.distanceTo(b.center)-b.radius)*this.k, T=this.TH, C=g.userData.fine; let n=g.userData.all; if(s>=T[0]){ let i=0; while(i<T.length-1&&T[i+1]<=s) i++; n=C[i]; } if(g.drawRange.count!==n) g.setDrawRange(0,n); } },
};
/* アリ塚と花崗岩は物体単位で区画に入れ、近景・遠景の索引を一度だけ作る。
   変形は従来どおり Crash.crumble が位置を直接更新。距離が変わっても崩れた形を保つ。 */
class MoundBatch{
 constructor(kind="mound"){ this.tiles=new Map(); this.kind=kind; }
 get empty(){ return !this.tiles.size; }
 add(t,m,col){
  const e=m.elements, key=Math.floor(e[12]/200)+","+Math.floor(e[14]/200);
  let tile=this.tiles.get(key);
  if(!tile){
   const batch=new GeoBatch(BatchSet.AO[this.kind]); batch.dust=true;
   tile={batch,near:[],far:[]}; this.tiles.set(key,tile);
  }
  const {batch,near,far}=tile, base=batch.p.length/3;
  batch.add(t,m,col);
  if(t.near){
   for(const i of t.near) near.push(base+i);
   for(const i of t.far) far.push(base+i);
  }else{
   // 根元の小石は近くでだけ描く
   for(let i=0;i<t.p.length/3;i++) near.push(base+i);
  }
 }
 meshes(mat,opt){
  const out=[];
  for(const {batch,near,far} of this.tiles.values()){
   const mesh=batch.mesh(mat,opt), g=mesh.geometry;
   g.setIndex(near.concat(far));
   g.setDrawRange(0,near.length);
   g.userData.nearCount=near.length;
   out.push(mesh);
  }
  return out;
 }
 static update(group,camera,range=180){
  if(!group.mounds) return;
  for(const mesh of group.mounds){
   const g=mesh.geometry, n=g.userData.nearCount, b=g.boundingSphere;
   // 区画の手前までの距離。望遠では精細な範囲を広げ、境界では 20 m の余裕を持たせる
   const limit=b.radius+range*Math.max(1,camera.projectionMatrix.elements[5]/1.43)+(g.drawRange.start===0?20:0);
   const far=n<g.index.count&&camera.position.distanceToSquared(b.center)>limit*limit;
   g.setDrawRange(far?n:0,far?g.index.count-n:n);
  }
 }
}
/* マテリアル名→GeoBatch の束 */
class BatchSet{
constructor(){ this.b={}; }
get(name){ if(!this.b[name]){ const g=(name==="mound"||name==="boulder")? new MoundBatch(name) : new GeoBatch(BatchSet.AO[name]||0); g.dust=BatchSet.DUST.includes(name); g.noSplit=name==="solidB"||name==="retroB"; this.b[name]=g; } return this.b[name]; }
toGroup(grp){
for(const k in this.b){ const bt=this.b[k]; if(bt.empty) continue;
 const def=SceneMats.get(k);
 // 幹と葉は細かく分割すると数本しか入らない区画が多い。広めにまとめて描く。
 bt.fine=this.fine&&!(bt instanceof MoundBatch)&&!FineBatch.NO.has(k);
 const ms=bt.meshes(def.mat,{cast:def.cast,receive:true},k==="bark"?400:k==="leafc"?300:200); if(bt instanceof MoundBatch) grp.mounds=(grp.mounds||[]).concat(ms); if(ms.length===1) bt._mesh=ms[0]; for(const m of ms){ grp.add(m); if(m.geometry.userData.fine) (grp.fines||(grp.fines=[])).push(m); } }
return grp;
}
}
BatchSet.AO={solidB:0.32,veg:0.4,leafc:0.4,bushc:0.45,bark:0.35,solid:0.32,rock:0.4,boulder:0.38,mound:0.3,solidDS:0.25,brick:0.3,corr:0.25,resi:0.3,shop:0.3,office:0.25};   // 根元の暗さ (材質ごと)
BatchSet.DUST=["solid","solidB","rock","boulder","mound","brick","corr","resi"];   // 根元を赤土の色で汚す材質

/* 遠方の植生・岩は配置と当たり判定を確定してから、頂点展開を数フレームに分ける。
   行列と色は M4/linCol が使い回すため、呼んだ時点で保存。乱数は後で使わない。
   キューは道路区画だけが所有し、リセットや区画廃棄のとき一緒に消える。 */
class StreamBatch extends BatchSet{
 constructor(){ super(); this.jobs=new Map(); }
 get(name){
  if(!StreamBatch.deferred.has(name)) return super.get(name);
  if(!this.jobs.has(name)){
   const ops=[];
   this.jobs.set(name,{ops,add(t,m,c,uv){ ops.push(t,m.clone(),c.clone(),uv); }});
  }
  return this.jobs.get(name);
 }
 toGroup(group){
  super.toGroup(group);
  if(this.jobs.size) group.buildSteps=this.expand(group);
  return group;
 }
 *expand(group){
  for(const [name,{ops}] of this.jobs){
   const bs=new BatchSet(), batch=bs.get(name); bs.fine=this.fine;
   let vertices=0;
   for(let i=0;i<ops.length;i+=4){
    batch.add(ops[i],ops[i+1],ops[i+2],ops[i+3]);
    vertices+=ops[i].p.length/3;
    if(vertices>=4096){ vertices=0; yield; }
   }
   ops.length=0;
   bs.toGroup(group);
   yield;
  }
 }
 static advance(road,s,budgetMs=2){
  const until=performance.now()+budgetMs;
  for(const chunk of road.chunks){
   const group=chunk.mesh;
   if(!group.buildSteps) continue;
   // 遠方では時間を分け、位置が飛んで近づいたらそのフレームで仕上げる
   while(chunk.startS<s+650||performance.now()<until){
    if(group.buildSteps.next().done){ delete group.buildSteps; break; }
   }
   if(group.buildSteps) break;
  }
 }
}
StreamBatch.deferred=new Set(["mound","rock","boulder","leafc","bushc","palm","veg","bark"]);
