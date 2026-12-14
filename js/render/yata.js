"use strict";
/* ============ ④ YATA(61)プロシージャルhull ============ */
const YATA_CACHE={};
/* 側面の塗り分け (u: 0=先端 1=後端, zn: 0=下端 1=上端) → "O"オレンジ / "K"黒 / "W"白 */
function yataLivery(u,zn){
 // ノーズの正面 (実車の写真から): 上面の黒のすぐ下に全幅のオレンジの帯、そこから中央下へすぼまるオレンジの V、V の左右は白
 if(u<0.30&&zn>0.86*Math.min(1,u/0.13)) return "O";
 if(zn>0.86) return "O";                                   // 上縁のオレンジ
 if(u>=0.34&&zn<0.09) return "K";                          // 下端の黒
 if(u>0.60&&zn<0.09+Math.min(1,(u-0.60)/0.02)*0.13) return "K";  // 後部で段差状に太くなる黒
 const st=(z0,z1,us)=>zn>=z0&&zn<z1&&u>us-(zn-z0)*0.08;   // 後部の黒ストライプ (前端が斜め)
 if(st(0.40,0.52,0.70)||st(0.62,0.73,0.80)) return "K";
 return "W";
}
/* BD (任意): 車両諸元の body。{L, noseTip, canopy:{x,len,w,top}, orangeU, skirtZ, profiles:{halfW,hullW,zPanel,zHull,zBell}}
 profiles は [u (0=先端,1=後端), 値 m] の列 (halfW/hullW は半幅, z* は地面からの高さ) */
/* 太陽電池を貼っていない所 (実車の写真から): ノーズの上面と、パネル前端の左右の角 (ウインカーの所)。つやのある黒い面にする。
 zN = 鼻先からの距離 [m]、ax = 中心からの横の距離 [m] */
const YATA_BARE={tip:0.5, front:0.85, side:0.40, sideBack:1.25};   // tip: 鼻先からここまでの上面はオレンジ
function yataBare(zN,ax){ const B=YATA_BARE; return zN>=B.tip&&(zN<B.front||(ax>B.side&&zN<B.sideBack)); }
function yataTipOrange(zN){ return zN<YATA_BARE.tip; }
// 高画質の自車だけ。封止面はなめらかに、セルの面取りとモジュールの継ぎ目は反射をぼかす。
// 既存の色テクスチャと同じ 8×8 枚。走行用の乱数は使わず車両を作り直しても共有する。
function yataCoating(){
 if(YATA_CACHE.coating) return YATA_CACHE.coating;
 const cv=document.createElement("canvas"); cv.width=cv.height=512;
 const c=cv.getContext("2d");
 c.fillStyle="#bbb"; c.fillRect(0,0,512,512);
 for(let j=0;j<8;j++) for(let i=0;i<8;i++){
  const x=i*64+1,y=j*64+1,w=62,k=3.5, v=58+(i*7+j*13+i*j*3)%18;
  c.fillStyle=`rgb(${v},${v},${v})`;
  c.beginPath(); c.moveTo(x+k,y); c.lineTo(x+w-k,y); c.lineTo(x+w,y+k); c.lineTo(x+w,y+w-k);
  c.lineTo(x+w-k,y+w); c.lineTo(x+k,y+w); c.lineTo(x,y+w-k); c.lineTo(x,y+k); c.closePath(); c.fill();
 }
 // 外周は圧着の継ぎ目。4 セルごとのモジュールの区切りを反射にも残す。
 c.fillStyle="#fff"; for(const x of [0,256]){ c.fillRect(x,0,3,512); c.fillRect(0,x,512,3); }
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=4;
 return YATA_CACHE.coating=t;
}
/* 1 m 四方の封止材。端の継ぎ目とわずかなうねりだけをクリア層の法線に焼く。
   下のセルの形も生成済みのメッシュも変えない。 */
function yataLaminate(){
 if(YATA_CACHE.laminate) return YATA_CACHE.laminate;
 const n=256, pixels=new Uint8Array(n*n*4), tau=Math.PI*2;
 const slope=new Float32Array(n), wave=new Float32Array(n);
 for(let i=0;i<n;i++){
  const x=(i+.5)/n, d=x-Math.round(2*x)*.5;
  slope[i]=d*28*Math.exp(-d*d*5600);
  wave[i]=.017*Math.sin(tau*x)+.012*Math.sin(3*tau*x)+.005*Math.sin(7*tau*x);
 }
 for(let j=0;j<n;j++) for(let i=0;i<n;i++){
  const p=4*(j*n+i), ripple=wave[(i+j)%n]*.5;
  pixels[p]=Math.round(127.5*(1+slope[i]+wave[i]+ripple));
  pixels[p+1]=Math.round(127.5*(1+slope[j]+wave[j]+ripple));
  pixels[p+2]=pixels[p+3]=255;
 }
 const t=new THREE.DataTexture(pixels,n,n,THREE.RGBAFormat);
 t.wrapS=t.wrapT=THREE.RepeatWrapping; t.generateMipmaps=true;
 t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter; t.needsUpdate=true;
 return YATA_CACHE.laminate=t;
}
/* 左右とも前端からの距離と底面からの高さで同じ塗装を参照する。旧設定の企業名は描かない。 */
function yataSidePaint(BD){
 const W=2048,H=256, front=BD.wheels.find(w=>w[1]<0);
 const key=JSON.stringify([BD.L,front,BD.hatches]);
 if(YATA_CACHE.sideKey===key) return YATA_CACHE.side;
 const cv=document.createElement("canvas"); cv.width=W; cv.height=H;
 const c=cv.getContext("2d"), im=c.createImageData(W,H), d=im.data;
 const col={O:[242,130,12],K:[19,22,26],W:[238,240,241]};
 for(let y=0;y<H;y++){
  // 上板の張り出しの下と、地面に近い所ほど回り込む光を弱める
  const v=1-(y+.5)/H, light=1-.30*Math.exp(-Math.abs(v-.854)*17)-.33*Math.exp(-v*5);
  for(let x=0;x<W;x++){
   const u=(x+.5)/W, rgb=col[yataLivery(u,v)], p=(y*W+x)*4;
   // 前のくぼみと、後部の張り出した翼の下は日陰になる。
   const recess=1-.34*Math.max(0,1-u/.18)*(1-v)-.17*Math.max(0,(u-.5)*2)*v;
   for(let j=0;j<3;j++) d[p+j]=rgb[j]*light*recess;
   d[p+3]=255;
  }
 }
 c.putImageData(im,0,0);
 c.fillStyle="rgba(30,18,10,.65)"; c.fillRect(0,34,W,2);
 if(BD.hatches&&front){
  const x=W*(.5+front[1]/BD.L), w=W*front[2]*1.3/BD.L;
  c.strokeStyle="rgba(22,26,33,.59)"; c.lineWidth=1.6;
  c.beginPath(); c.moveTo(x-w,H); c.lineTo(x-w,74); c.arcTo(x-w,60,x,60,14);
  c.arcTo(x+w,60,x+w,H,14); c.lineTo(x+w,H); c.stroke();
  for(const px of [x-w+12,x+w-12]) for(const y of [74,213]){
   c.fillStyle="#86888a"; c.beginPath(); c.arc(px,y,3,0,Math.PI*2); c.fill();
   c.fillStyle="#303339"; c.fillRect(px-2,y-1,4,2);
  }
 }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=8;
 YATA_CACHE.sideKey=key; return YATA_CACHE.side=t;
}
/* 影の板は 1 枚のまま。胴体の幅・底面までの高さと、タイヤ直下の濃い陰を重ねる。 */
function yataContact(BD,width,length,hullW,zBell){
 const key=JSON.stringify([BD.L,BD.profiles,BD.wheels,width]);
 if(YATA_CACHE.contactKey===key) return YATA_CACHE.contact;
 const cv=document.createElement("canvas"); cv.width=128; cv.height=512;
 const c=cv.getContext("2d"), im=c.createImageData(128,512);
 for(let j=0;j<512;j++){
  const z=((j+.5)/512-.5)*length, u=clamp(.5+z/BD.L,0,1);
  const h=Math.max(.07,zBell(u)), w=hullW(u), fall=.15+.52*h;
  const end=Math.max(0,Math.abs(z)-BD.L*.5);
  for(let i=0;i<128;i++){
   const x=((i+.5)/128-.5)*width, dx=Math.max(0,Math.abs(x)-w*.75);
   const fade=clamp((width*.5-Math.abs(x))/.22,0,1)*clamp((length*.5-Math.abs(z))/.38,0,1);
   im.data[4*(j*128+i)+3]=255*fade*.76/(1+2*h)*Math.exp(-(dx*dx+end*end)/(fall*fall));
  }
 }
 c.putImageData(im,0,0);
 for(const [x,z,r,w] of BD.wheels){
  c.save(); c.translate((.5+x/width)*128,(.5+z/length)*512);
  c.scale((w||.1)*1.6*128/width,r*.95*512/length);
  const g=c.createRadialGradient(0,0,0,0,0,1);
  g.addColorStop(0,"rgba(0,0,0,.94)"); g.addColorStop(.32,"rgba(0,0,0,.74)"); g.addColorStop(1,"rgba(0,0,0,0)");
  c.fillStyle=g; c.fillRect(-1,-1,2,2); c.restore();
 }
 YATA_CACHE.contactKey=key; return YATA_CACHE.contact=new THREE.CanvasTexture(cv);
}
/* 車両設定 body.marks の number / wordmark を既存の塗装に描く。
   box は [左, 上, 幅, 高さ]、各層は [SVG パス, 色]。色は単色か [x0,y0,x1,y1,開始色, …, 終了色]。
   外部画像を読まず、設定がない場合と読めない場合は従来の文字を使う。 */
function yataDrawMark(c,mark,x,y,w,h){
 if(!mark||!Array.isArray(mark.box)||mark.box.length!==4||!mark.box.every(Number.isFinite)||
    !Array.isArray(mark.layers)||!mark.layers.length||typeof Path2D==="undefined") return false;
 const [left,top,width,height]=mark.box;
 if(width<=0||height<=0) return false;
 c.save();
 try{
  c.translate(x,y); c.scale(w/width,h/height); c.translate(-left,-top);
  const bounds=new Path2D(); bounds.rect(left,top,width,height); c.clip(bounds);
  const color=v=>typeof v==="string"&&/^#([0-9a-f]{6}|[0-9a-f]{8})$/i.test(v);
  // 全ての層を検査してから描く。途中で従来の文字と混ざらないようにする。
  const layers=[];
  for(const layer of mark.layers){
   if(!Array.isArray(layer)) return false;
   const [path,fill]=layer;
   if(typeof path!=="string"||!/^\s*[Mm]/.test(path)) return false;
   const shape=new Path2D(path);
   if(!color(fill)){
    if(!Array.isArray(fill)||fill.length<6||!fill.slice(0,4).every(Number.isFinite)||!fill.slice(4).every(color)) return false;
   }
   layers.push([shape,fill]);
  }
  for(const [shape,fill] of layers){
   if(Array.isArray(fill)){
    const g=c.createLinearGradient(...fill.slice(0,4));
    for(let i=4;i<fill.length;i++) g.addColorStop((i-4)/(fill.length-5),fill[i]);
    c.fillStyle=g;
   }else c.fillStyle=fill;
   c.fill(shape,"evenodd");
  }
  return true;
 }catch(e){ return false; }
 finally{ c.restore(); }
}
function yataMarks(){
 return typeof VEH!=="undefined"&&VEH.active&&VEH.spec.body&&VEH.spec.body.marks||{};
}
/* キャノピーの両側に貼るゼッケン。曲面上の位置から窓と同じ座標で読み、平面の看板を浮かせない。 */
function yataCanopyPaint(){
 if(YATA_CACHE.canPaint) return YATA_CACHE.canPaint;
 const cv=document.createElement("canvas"); cv.width=1024; cv.height=512;
 const c=cv.getContext("2d");
 c.fillStyle="#090d14"; c.fillRect(0,0,1024,512);
 const marks=yataMarks();
 for(const s of [1,-1]){
  c.save(); c.translate(757,s===1?145:401); c.scale(s,1);
  c.textAlign="center";
  // 左右で読む向きを揃える。流線が支柱にかからないよう、右側だけ少し前へ寄せる。
  if(!yataDrawMark(c,marks.number,s===1?-104:-72,-64,188,74)){
   c.save(); c.scale(.94,.82);
   const g=c.createLinearGradient(-80,0,80,8);
   g.addColorStop(0,"#ff570a"); g.addColorStop(1,"#ffdb10");
   c.fillStyle=g; c.font="italic 900 148px Arial,sans-serif"; c.fillText("61",0,20,146);
   for(let i=0;i<3;i++) c.fillRect(-89+6*i,15-10*i,47,4);
   c.restore();
  }
  if(!yataDrawMark(c,marks.wordmark,-52-20*s,15,104,31)){
   c.scale(.94,.82); c.fillStyle="#ffbf14"; c.font="italic 900 51px Arial,sans-serif"; c.fillText("YATA",-10,74,133);
  }
  c.restore();
  const y=s===1?143:399;
  c.fillStyle="white"; c.fillRect(603,y-15,47,30);
  c.fillStyle="#ce2339"; c.beginPath(); c.arc(627,y,9,0,Math.PI*2); c.fill();
  c.save(); c.translate(909,y+18); c.scale(s*.85,.85);
  c.fillStyle="white"; c.beginPath(); c.arc(0,0,44,0,Math.PI*2); c.fill();
  c.fillStyle="#f59613"; c.beginPath(); c.arc(0,0,41,Math.PI,2*Math.PI);
  c.bezierCurveTo(38,37,-25,19,2,-4); c.bezierCurveTo(6,11,23,0,11,-10);
  c.bezierCurveTo(-3,-26,-25,-12,-41,0); c.fill(); c.restore();
 }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=4;
 return YATA_CACHE.canPaint=t;
}
/* ノーズの黒い部分の UV は (先端からの m, 横位置 + .9 m)。数字の上が後ろ。 */
function yataNose(){
 if(YATA_CACHE.nose) return YATA_CACHE.nose;
 const cv=document.createElement("canvas"); cv.width=cv.height=256;
 const c=cv.getContext("2d"); c.fillStyle="#121822"; c.fillRect(0,0,256,256);
 c.translate(128,128); c.rotate(Math.PI/2);
 if(!yataDrawMark(c,yataMarks().number,-52,-19,104,38)){
  const g=c.createLinearGradient(-46,0,46,0); g.addColorStop(0,"#f55b0c"); g.addColorStop(1,"#ffcf16");
  c.fillStyle=g; c.font="italic 900 86px Arial,sans-serif"; c.textAlign="center"; c.fillText("61",0,30);
 }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=4;
 t.repeat.set(2,2); t.offset.set(.5-(YATA_BARE.tip+.084)*2,.5-.9*2);
 return YATA_CACHE.nose=t;
}
// 小径の LED と反射鏡を 1 枚に焼き、点灯時もレンズ全体を白く飛ばさない。
function yataLed(){
 if(YATA_CACHE.led) return YATA_CACHE.led;
 const cv=document.createElement("canvas"); cv.width=128; cv.height=96;
 const c=cv.getContext("2d");
 c.fillStyle="#151d29"; c.fillRect(0,0,128,96);
 for(const x of [22,50,78,106]) for(const y of [30,66]){
  const r=c.createRadialGradient(x,y,1,x,y,13);
  r.addColorStop(0,"#fff"); r.addColorStop(.46,"#f3faff"); r.addColorStop(.58,"#96bce0");
  r.addColorStop(.78,"#334151"); r.addColorStop(.9,"#8093a2"); r.addColorStop(1,"#151d29");
  c.fillStyle=r; c.fillRect(x-13,y-13,26,26);
 }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=4;
 return YATA_CACHE.led=t;
}
function buildYATA(BD,noMesh,detail=false){
BD=BD||{};
const O=Object.assign({L:5,noseTip:.23,canopyX:1.83,canopyLen:1.55,canopyW:.44,canopyTop:1.15,orangeU:.16,skirtZ:.30,seg:48,side:10,deckK:4},
 BD.L!=null?{L:BD.L}:{}, BD.noseTip!=null?{noseTip:BD.noseTip}:{}, BD.orangeU!=null?{orangeU:BD.orangeU}:{}, BD.skirtZ!=null?{skirtZ:BD.skirtZ}:{},
 BD.canopy?{canopyX:BD.canopy.x,canopyLen:BD.canopy.len,canopyW:BD.canopy.w,canopyTop:BD.canopy.top}:{});
const PF=BD.profiles||{};
const fitted=typeof YATA_PUBLIC_BODY!=="undefined"&&BD===YATA_PUBLIC_BODY;
const own=fitted||(typeof VEH!=="undefined"&&VEH.active&&BD===VEH.spec.body);
const LIV=!!BD.livery;                       // 実車の塗り分け (側面: 白地・上縁オレンジ・下端黒・後部の黒ストライプ)
const BF0=BD.sectionBottom, BFE=BD.sectionBottomEnd!=null?BD.sectionBottomEnd:BF0;
const BF=BF0;   // 断面の底辺の割合 (後端に向けて BFE へ: 後端の面を長方形にできる)
const bfAt=u=>BF0==null?null: BF0+(BFE-BF0)*clamp((u-0.72)/0.28,0,1)**2;
const PG=BD.panelGap!=null?BD.panelGap:0.06;   // パネルと胴体上面のすき間 [m]                   // 断面: 底辺の幅の割合 (台形断面, 上ほど広い)。未指定なら丸い断面
if(LIV){ O.seg=fitted?160:200; O.side=fitted?20:28; }   // 公開車は曲面に必要な分割だけ残す
if(!YATA_CACHE.tex){
let cv=document.createElement("canvas");cv.width=cv.height=256;
let g=cv.getContext("2d");g.fillStyle="#0b0f13";g.fillRect(0,0,256,256);
g.strokeStyle="#232e38";g.lineWidth=3;
for(let i=0;i<=8;i++){g.beginPath();g.moveTo(i*32,0);g.lineTo(i*32,256);g.stroke();
g.beginPath();g.moveTo(0,i*32);g.lineTo(256,i*32);g.stroke();}
g.strokeStyle="rgba(255,255,255,.05)";g.lineWidth=1;
for(let i=0;i<32;i++){g.beginPath();g.moveTo(i*8,0);g.lineTo(i*8,256);g.stroke();}
const ct=new THREE.CanvasTexture(cv);ct.wrapS=ct.wrapT=THREE.RepeatWrapping;
ct.anisotropy=8;ct.encoding=THREE.sRGBEncoding;
cv=document.createElement("canvas");cv.width=256;cv.height=128;g=cv.getContext("2d");
const rd=g.createRadialGradient(128,64,10,128,64,120);
rd.addColorStop(0,"rgba(0,0,0,.5)");rd.addColorStop(1,"rgba(0,0,0,0)");
g.fillStyle=rd;g.fillRect(0,0,256,128);
// セルの模様 (明るい地に細い線): 色はマテリアル側で付ける (物理ベースの見た目用)
// 物理ベース用のセル (色ごと描く): 実車に合わせて、ほぼ黒の濃紺のセル (セルごとにわずかに違う) + 細く暗い灰色のすき間 + 角の小さな点。
// 母線は積層の下で目立たないので描かない。4 セルごと はモジュールの継ぎ目として少し明るい線。1 セル 128 画素
const N2=1024, C2=N2/8, cv2=document.createElement("canvas"); cv2.width=cv2.height=N2; const g2=cv2.getContext("2d");
g2.fillStyle="#2b3038"; g2.fillRect(0,0,N2,N2);   // すき間
let sd2=7; const r2=()=>((sd2=(sd2*16807)%2147483647)/2147483647);
for(let j=0;j<8;j++) for(let i=0;i<8;i++){ const x=i*C2+2, y=j*C2+2, w=C2-4, k=7, v=0.85+r2()*0.3;
 g2.fillStyle=`rgb(${Math.round(16*v)},${Math.round(22*v)},${Math.round(34*v)})`;
 g2.beginPath(); g2.moveTo(x+k,y); g2.lineTo(x+w-k,y); g2.lineTo(x+w,y+k); g2.lineTo(x+w,y+w-k); g2.lineTo(x+w-k,y+w); g2.lineTo(x+k,y+w); g2.lineTo(x,y+w-k); g2.lineTo(x,y+k); g2.closePath(); g2.fill();
 g2.strokeStyle="rgba(70,76,88,.18)"; g2.lineWidth=1; for(const b of [0.25,0.5,0.75]){ g2.beginPath(); g2.moveTo(x+w*b,y+3); g2.lineTo(x+w*b,y+w-3); g2.stroke(); } }   // ごく薄い母線
g2.fillStyle="#3c424c"; for(let j=0;j<=8;j++) for(let i=0;i<=8;i++){ g2.beginPath(); g2.arc(i*C2,j*C2,3.5,0,7); g2.fill(); }   // 角の点
g2.fillStyle="#414857"; for(const x of [0,N2/2]){g2.fillRect(x,0,3,N2); g2.fillRect(0,x,N2,3);}   // モジュールの継ぎ目
const ct2=new THREE.CanvasTexture(cv2); ct2.wrapS=ct2.wrapT=THREE.RepeatWrapping; ct2.anisotropy=8; ct2.encoding=THREE.sRGBEncoding;
// 接地の陰: 車体の下の輪郭に沿った濃い陰 (中ほど濃く、外へ柔らかく抜ける)。重ね塗りでぼかす (ブラウザのぼかし機能に頼らない)
const cs=document.createElement("canvas"); cs.width=128; cs.height=512; const gs=cs.getContext("2d");
const rr=(x,y,w,h,r)=>{ gs.beginPath(); gs.moveTo(x+r,y); gs.arcTo(x+w,y,x+w,y+h,r); gs.arcTo(x+w,y+h,x,y+h,r); gs.arcTo(x,y+h,x,y,r); gs.arcTo(x,y,x+w,y,r); gs.closePath(); gs.fill(); };
for(let k=0;k<22;k++){ const t=k/21, ix=6+t*34, iy=10+t*70; gs.fillStyle=`rgba(0,0,0,${0.035+0.03*t})`; rr(ix,iy,128-2*ix,512-2*iy,Math.min(60,(128-2*ix)/2)); }
const shT=new THREE.CanvasTexture(cs); shT.encoding=THREE.LinearEncoding;
YATA_CACHE.tex={cell:ct,cellL:ct2,shadow:shT};
}
const T=YATA_CACHE.tex;
/* 単調な 3 次補間 (Fritsch-Carlson): 点の間で行き過ぎない (段の付いた値でも波打たない) */
const spl=a=>{ const n=a.length, X=a.map(p=>p[0]), Y=a.map(p=>p[1]); if(n<2) return ()=>Y[0]||0;
 const h=[], d=[], m=new Array(n).fill(0);
 for(let i=0;i<n-1;i++){ h[i]=Math.max(X[i+1]-X[i],1e-6); d[i]=(Y[i+1]-Y[i])/h[i]; }
 m[0]=d[0]; m[n-1]=d[n-2];
 for(let i=1;i<n-1;i++){ if(d[i-1]*d[i]<=0) m[i]=0; else { const w1=2*h[i]+h[i-1], w2=h[i]+2*h[i-1]; m[i]=(w1+w2)/(w1/d[i-1]+w2/d[i]); } }
 return u=>{ u=clamp(u,X[0],X[n-1]); let i=0; while(i<n-2&&u>X[i+1]) i++;
  const t=(u-X[i])/h[i], t2=t*t, t3=t2*t;
  return (2*t3-3*t2+1)*Y[i]+(t3-2*t2+t)*h[i]*m[i]+(-2*t3+3*t2)*Y[i+1]+(t3-t2)*h[i]*m[i+1]; }; };
const panelWidth=spl(PF.halfW||[[0,.001],[.05,.16],[.16,.44],[.30,.62],[.45,.85],[.60,.90],[.75,.86],[.90,.78],[1,.70]]);
// 先端の最初の区間だけ丸める。外形の測点はそのまま。
const halfW=u=>fitted&&u<.05?.04+(panelWidth(u)-.04)*(1+.46*(1-u/.05)**2):panelWidth(u);
const hullW=spl(PF.hullW||[[0,.001],[.06,.10],[.16,.30],[.30,.44],[.50,.58],[.70,.52],[.85,.40],[1,.26]]);
const zPanel=spl(PF.zPanel||[[0,.30],[.10,.45],[.25,.60],[.50,.62],[.75,.60],[.90,.60],[1,.58]]);
const zHull=spl(PF.zHull||[[0,.24],[.15,.38],[.35,.48],[.60,.50],[.80,.44],[1,.34]]);
const zBell=spl(PF.zBell||[[0,O.noseTip],[.12,.20],[.30,.145],[.60,.15],[.80,.20],[1,.28]]);
// 公開車は写真に合わせ上面に浅いむくりを付け、縁を後端に向けて薄くする。
// ハルと翼で同じ断面を使い、充電時は翼の下面まで一緒に動かす。
const crown=(u,x)=>fitted?(.022+.014*u)*x*x+.009*Math.pow(x/halfW(u),12):0;
const thickness=u=>fitted ? .027-.017*u : .035;
const panelY=u=>fitted?zPanel(u):Math.max(zPanel(u),zHull(u)+PG);
const shoulder=u=>fitted?panelY(u)-crown(u,hullW(u))-thickness(u)-.009:zHull(u);
let ZB0=1e9; for(let k=0;k<=100;k++) ZB0=Math.min(ZB0,zBell(k/100));   // 塗り分けの高さの割合は車体全体の一番下から測る (後部で底が上がっても、ストライプが曲がらない)
const HL=O.L/2;   // 車体中心 (z=0) から先端までの距離
const DS=THREE.DoubleSide;
// 画質「標準」以上: 物理ベース (塗装はウレタンのクリア、セルはシリコンの青い反射、窓は透ける)。「低」は軽い材質のまま
const PBR=typeof GFX==="undefined"||GFX.pbr();
const paint=(c)=>PBR? new THREE.MeshPhysicalMaterial({color:c,metalness:.1,roughness:.15,clearcoat:1,clearcoatRoughness:.05,side:DS,envMapIntensity:1}) : new THREE.MeshStandardMaterial({color:c,roughness:.5,side:DS,envMapIntensity:.3});
const matWhite=paint(BD.base!=null?BD.base:0xe8eaee);   // BD.base / BD.accent: 他チームの車の色
const matOrange=paint(BD.accent!=null?BD.accent:BD.livery?0xe2560a:0xf27316);
// 単色面は塗膜下の顔料で光を広げる。画像を貼る実車の塗り分けは専用の質感を残す
if(PBR) for(const m of [matWhite,matOrange]){
 m.metalness=0; m.roughness=.29; m.reflectivity=.42; m.clearcoatRoughness=.085;
}
const matSkirt=PBR? new THREE.MeshPhysicalMaterial({color:0x101216,metalness:.1,roughness:.3,clearcoat:.8,clearcoatRoughness:.1,side:DS,envMapIntensity:.8}) : new THREE.MeshStandardMaterial({color:0x101216,roughness:.5,side:DS});
const race=(detail||own)&&PBR&&LIV&&!noMesh&&!BD.noLogo&&BD.L>0&&Array.isArray(BD.wheels);
const side=race?yataSidePaint(BD):null;
const paintSide=side?Object.assign(paint(0xffffff),{map:side,metalness:0,roughness:.29,clearcoatRoughness:.105}):null;
const matBare=race?new THREE.MeshStandardMaterial({color:0xffffff,map:yataNose(),roughness:.28,envMapIntensity:.55,side:DS}):PBR? new THREE.MeshPhongMaterial({color:0x07090c,specular:0x08090a,shininess:60,side:DS}) : new THREE.MeshStandardMaterial({color:0x07090c,roughness:.5,side:DS});   // 電池を貼っていない上面 (つやを抑えた黒)
const matTip=race?paint(0xf2820c):PBR? new THREE.MeshPhongMaterial({color:BD.accent!=null?BD.accent:0xa63a06,specular:0x020202,shininess:30,side:DS}) : matOrange;   // 鼻先の上面のオレンジ (空の映り込みで白っぽくならないように)
const matArray=PBR? new THREE.MeshPhysicalMaterial({color:0xffffff,metalness:0,roughness:.3,reflectivity:.5,clearcoat:.7,clearcoatRoughness:.05,map:T.cellL,side:DS,envMapIntensity:.5})
 : new THREE.MeshPhysicalMaterial({color:0x0b0e12,roughness:.42,clearcoat:.5,clearcoatRoughness:.25,map:T.cell,side:DS,envMapIntensity:.35});
if((detail||race)&&LIV&&PBR){
 if(race){
  matTip.color.convertSRGBToLinear().multiplyScalar(.78); matTip.metalness=0; matTip.roughness=.33; matTip.clearcoat=.67; matTip.clearcoatRoughness=.17;
  matArray.roughness=.21; matArray.clearcoat=.84; matArray.envMapIntensity=.81;
  if(detail) matArray.clearcoatNormalMap=yataLaminate();
  matOrange.color.copy(matTip.color);
 }
 matArray.clearcoatRoughness=.24; if(detail) matArray.clearcoatRoughnessMap=yataCoating();
}
// キャノピーの窓: 透過 (外から中が少し見える濃い色のガラス)
const glassMat=(c,fallback)=> PBR? new THREE.MeshPhysicalMaterial({color:c,transmission:.9,transparent:true,opacity:1,ior:1.5,roughness:.05,metalness:0,clearcoat:1,clearcoatRoughness:.03,side:DS,envMapIntensity:1,depthWrite:false}) : fallback;
const grp=new THREE.Group();
let plate=null;
const mkB=mat=>({mat,v:[],uv:[],idx:[],map:new Map()});
const vid=(b,Pp,Uv,i,r)=>{const k=i*1000+r;let id=b.map.get(k);
if(id===undefined){id=b.v.length/3;b.map.set(k,id);
b.v.push(Pp[i][r].x,Pp[i][r].y,Pp[i][r].z);b.uv.push(Uv[i][r].x,Uv[i][r].y);}return id;};
const finish=b=>{if(!b.idx.length)return;
const g2=new THREE.BufferGeometry();
g2.setAttribute("position",new THREE.Float32BufferAttribute(b.v,3));
g2.setAttribute("uv",new THREE.Float32BufferAttribute(b.uv,2));
g2.setIndex(b.idx);g2.computeVertexNormals();
const ms=new THREE.Mesh(g2,b.mat);ms.castShadow=true;grp.add(ms);};
/* ==== ハル(閉じた立体。上面はハル上端で閉じる) ==== */
{
const bW=mkB(matWhite),bO=mkB(matOrange),bS=mkB(matSkirt),bT=LIV?mkB(matBare):bS, bT2=LIV?mkB(matTip):bS;   // bT: 胴体の上面 (実車の塗り分けでは電池のない黒い面)
// 実車の塗り分け: 絵にして貼る (面ごとに色を分けると境目がギザギザになる)
const bL= LIV&&typeof YataMesh!=="undefined"? mkB(paintSide||Object.assign(paint(0xffffff),{map:YataMesh.livTex()})) : null;
const HT= BD.hatches&&Array.isArray(BD.wheels)? BD.wheels.filter(w=>w[1]<0).map(w=>({x:w[0],z:w[1],half:w[2]*1.3,top:w[2]*2-0.02,b:mkB(bL?bL.mat:matWhite)})) : null;
const R=2*(O.side+O.deckK)-1,Pp=[],Uv=[],TYP=[];
for(let i=0;i<=O.seg;i++){
const u=i/O.seg,xl=u*O.L,wh=hullW(u),zb=zBell(u),hd=shoulder(u),zPos=xl-HL;
const pts=[],typ=[];
// 前輪の間だけ底を持ち上げ、左右の覆いから肩に丸みを持たせる。
const arch=fitted?Math.min((hd-zb)*.78,.235)*Math.exp(-((u-.21)**2)/.05):0;
const flank=(r,sd)=>{
 if(fitted){
  if(r<=5){
   const a=r*Math.PI/10;
   return new THREE.Vector3(sd*wh*.82*Math.sin(a),zb+arch*Math.cos(a)**3,zPos);
  }
  const t=(r-5)/(O.side-5), f=.82+.18*(t+.48*Math.sqrt(t)*(1-t));
  return new THREE.Vector3(sd*wh*f,zb+(hd-zb)*t,zPos);
 }
 const t=r/O.side;
 return BF!=null?new THREE.Vector3(sd*wh*(bfAt(u)+(1-bfAt(u))*t),zb+(hd-zb)*t,zPos)
  :new THREE.Vector3(sd*wh*Math.pow(Math.sin(t*Math.PI/2),.85),zb+(hd-zb)*Math.pow(t,1.25),zPos);
};
pts.push(new THREE.Vector3(0,zb+arch,zPos));
for(let r=1;r<=O.side;r++){pts.push(flank(r,1));typ.push("S");}
for(let d=1;d<=O.deckK;d++){const s2=d/O.deckK;
pts.push(new THREE.Vector3(wh*(1-s2),hd,zPos));typ.push("K");}
for(let d=O.deckK-1;d>=1;d--){const s2=d/O.deckK;
pts.push(new THREE.Vector3(-wh*(1-s2),hd,zPos));typ.push("K");}
for(let r=O.side-1;r>=1;r--){pts.push(flank(r,-1));typ.push("S");}
typ.push("S");
Pp.push(pts);Uv.push(LIV&&typeof YataMesh!=="undefined"? pts.map(p=>new THREE.Vector2(u,clamp((p.y-ZB0)/Math.max(.01,hd-ZB0),0,1))) : pts.map(p=>new THREE.Vector2(xl,p.x+.9)));TYP.push(typ);
}
// コクピットの開口: キャノピーの下の上面 (K) をくり抜く。内装 (cockpit.js) が開口の縁に壁を立てる
const cu0=(O.canopyX-O.canopyLen*0.52)/O.L, cu1=(O.canopyX+O.canopyLen*0.52)/O.L, cw0=O.canopyW*0.46;
const OPN={w:0,z0:1e9,z1:-1e9,yTop:0,yMin:1e9};
for(let i=0;i<O.seg;i++)for(let r=0;r<R;r++){
const r2=(r+1)%R,u=i/O.seg;
if(TYP[i][r]==="K"&&!BD.noOpening){ const uc=(i+.5)/O.seg, xc=(Pp[i][r].x+Pp[i][r2].x+Pp[i+1][r].x+Pp[i+1][r2].x)/4;
 if(uc>cu0&&uc<cu1&&Math.abs(xc)<cw0){ for(const q of [Pp[i][r],Pp[i][r2],Pp[i+1][r],Pp[i+1][r2]]){ OPN.w=Math.max(OPN.w,Math.abs(q.x)); OPN.z0=Math.min(OPN.z0,q.z); OPN.z1=Math.max(OPN.z1,q.z); OPN.yTop=Math.max(OPN.yTop,q.y); OPN.yMin=Math.min(OPN.yMin,q.y); } continue; } }
const zm=(Pp[i][r].y+Pp[i][r2].y)/2;
let b=TYP[i][r]==="K"?(LIV&&yataTipOrange(u*O.L)?bT2:bT):(u<O.orangeU?bO:(zm<O.skirtZ?bS:bW));
if(LIV&&TYP[i][r]!=="K"){ const uc=(i+.5)/O.seg, zb2=zBell(uc), hd2=zHull(uc), zn=clamp((zm-zb2)/Math.max(.01,hd2-zb2),0,1);
 let c=yataLivery(uc,zn); if(c==="O"&&zn>0.86&&hullW(uc)<halfW(uc)-0.05) c="W";   // デッキより細い後部では上縁のオレンジは出さない
 const floor=BF!=null&&Math.min(r,R-1-r)<(fitted?5:1);
 if(floor) c= uc<0.12? "O" : "K";   // 底面 (平らな部分): 黒。先端だけオレンジ
 b= c==="O"?bO : c==="K"?bS : bW;
 if(bL&&!floor) b=bL; }
// メンテナンスハッチ (BD.hatches): 前輪の横の胴体を切り取って別の板にする (上辺が蝶番。ハンドルを切ると前輪が押して開く)
if(HT&&TYP[i][r]==="S"){ const xc=(Pp[i][r].x+Pp[i][r2].x)/2, zc=Pp[i][r].z+(Pp[i+1][r].z-Pp[i][r].z)/2;
 const h=HT.find(q=>Math.sign(xc)===Math.sign(q.x)&&Math.abs(zc-q.z)<q.half&&zm<q.top&&Math.abs(xc)>hullW((i+.5)/O.seg)*0.86); if(h){ b=h.b; } }   /* 側面だけ (底は含めない) */
const a=vid(b,Pp,Uv,i,r),c=vid(b,Pp,Uv,i,r2),d=vid(b,Pp,Uv,i+1,r2),e=vid(b,Pp,Uv,i+1,r);
b.idx.push(a,c,e,c,d,e);
}
{const i=O.seg,n=Pp[i].length;
const cid=bS.v.length/3;bS.v.push(0,(zBell(1)+zHull(1))/2,O.L-HL);bS.uv.push(O.L,.9);
for(let r=0;r<n;r++){const a=vid(bS,Pp,Uv,i,r),c=vid(bS,Pp,Uv,i,(r+1)%n);bS.idx.push(cid,a,c);}}
if(fitted){
 // 閉じた先端。翼の下面までの短い立ち上がりもオレンジでつなぐ。
 const n=Pp[0].length;
 for(let r=1;r<n-1;r++) bO.idx.push(vid(bO,Pp,Uv,0,0),vid(bO,Pp,Uv,0,r+1),vid(bO,Pp,Uv,0,r));
}
finish(bW);finish(bO);finish(bS); if(bT!==bS){ finish(bT); finish(bT2); } if(bL) finish(bL);
if(HT){ grp.userData.hatches=[];
 for(const h of HT){ if(!h.b.idx.length) continue; let yt=-1e9, xt=0; for(let k=0;k<h.b.v.length;k+=3) if(h.b.v[k+1]>yt){ yt=h.b.v[k+1]; xt=h.b.v[k]; }
  const n0=grp.children.length; finish(h.b); const m=grp.children[n0]; grp.remove(m); m.material=m.material.clone(); m.material.side=THREE.DoubleSide;   // 開いたとき裏側も見える
  const pv=new THREE.Group(); pv.position.set(xt,yt,h.z); m.position.set(-xt,-yt,-h.z); pv.add(m); grp.add(pv); grp.userData.hatches.push({g:pv,sd:Math.sign(h.x)});
  // ハッチの奥の囲い (開いたとき、穴から胴体の中や反対側の内側が見えないように)。内側の面だけ描くので、中の車輪は見える
  let ax0=1e9, y0=1e9, y1=-1e9, z0=1e9, z1=-1e9; for(let k=0;k<h.b.v.length;k+=3){ ax0=Math.min(ax0,Math.abs(h.b.v[k])); y0=Math.min(y0,h.b.v[k+1]); y1=Math.max(y1,h.b.v[k+1]); z0=Math.min(z0,h.b.v[k+2]); z1=Math.max(z1,h.b.v[k+2]); }
  const D=0.3, sd=Math.sign(h.x)||1, well=new THREE.Mesh(new THREE.BoxGeometry(D,y1-y0,z1-z0),new THREE.MeshLambertMaterial({color:0x101216,side:THREE.BackSide}));
  well.position.set(sd*(ax0-0.004-D/2),(y0+y1)/2,(z0+z1)/2); grp.add(well); } }
if(OPN.w>0) grp.userData.opening=OPN;
// 胴体の上端からパネルの下面までの側面 (パネルは胴体に載っている。すき間から向こうが見えないように閉じる)
{ const bWl=mkB(LIV?matOrange:matWhite);
  for(let i=0;i<O.seg;i++){ const P2=[i,i+1].map(k=>{ const u=k/O.seg; return {w:hullW(u),hd:shoulder(u),ap:panelY(u)-crown(u,hullW(u))-thickness(u),z:u*O.L-HL}; });
   if(P2[0].ap-P2[0].hd<0.003&&P2[1].ap-P2[1].hd<0.003) continue;
   for(const sd of [-1,1]){ const id=bWl.v.length/3;
    for(const q of P2){ bWl.v.push(sd*q.w,q.hd,q.z, sd*q.w,Math.max(q.hd,q.ap),q.z); bWl.uv.push(0,0,0,1); }
    bWl.idx.push(id,id+1,id+2, id+1,id+3,id+2); } }
  if(fitted){
   const w=hullW(0), y=shoulder(0), k=bWl.v.length/3;
   bWl.v.push(-w,y,-HL,w,y,-HL,w,y+.009,-HL,-w,y+.009,-HL);
   bWl.uv.push(0,0,1,0,1,1,0,1); bWl.idx.push(k,k+2,k+1,k,k+3,k+2);
  }
  finish(bWl); }
// カタマラン (他チームの車): 胴体を細くして左右 2 本にする
if(BD.cat){ const parts=grp.children.slice(); for(const m of parts){ grp.remove(m); for(const sd of [-1,1]){ const c=m.clone(); c.scale.x=BD.cat.s; c.position.x=sd*BD.cat.d; grp.add(c); } } }
// ナンバープレート (後端の平らな面)
if(BD.plate||fitted){ const cv=document.createElement("canvas"); cv.width=256; cv.height=92; const c=cv.getContext("2d");
 c.fillStyle="#f4f1ea"; c.fillRect(0,0,256,92); c.strokeStyle="#c2410c"; c.lineWidth=6; c.strokeRect(4,4,248,84);
 c.fillStyle="#111"; c.font="bold 58px Arial,sans-serif"; c.textAlign="center"; c.textBaseline="middle"; c.fillText(BD.plate||"SUN 61",128,50);
 const tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding;
 const pl=new THREE.Mesh(new THREE.PlaneGeometry(.30,.108),new THREE.MeshStandardMaterial({map:tx,roughness:.6,side:DS,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
 pl.position.set(0,shoulder(1)-.062,O.L-HL+.004); grp.add(pl); plate=pl; }
}
const nUpper0=grp.children.length;   // ここからアッパーカウル (パネル翼 + キャノピー)
// 縦断面と幅。前は傾斜した風防、後ろは垂直に近い丸いカット。
// 公開車の窓枠にも同じ超楕円の断面を使う。
const center=O.canopyX/O.L, baseY=panelY(center)-.03;
const hf=u=>u<.5?Math.sin(Math.PI/2*Math.pow(u/.5,.8)):u<.93?1-.08*Math.pow((u-.5)/.43,2):.92*(1-(u-.93)/.07*.25);
const wf=u=>u<.35 ? .55+.45*Math.sin(Math.PI/2*u/.35) : fitted ? 1-.13*Math.pow((u-.35)/.65,8) : 1;
/* ==== パネル翼 ==== */
{
const bA=mkB(matArray),bO=mkB(matOrange),bK=mkB(matBare),bTp=mkB(matTip),PW=LIV?28:12,Gp=[],Uv=[];
for(let i=0;i<=O.seg;i++){
const u=i/O.seg,xl=u*O.L,wa=halfW(u);
const ap=panelY(u),zPos=xl-HL;
const row=[];
const t=(xl-O.canopyX)/O.canopyLen+.5;
const rim=fitted&&t>0&&t<1;
const cut=rim?Math.max(0,O.canopyW*.5*wf(t)*Math.pow(Math.max(0,1-((ap-baseY)/((O.canopyTop-baseY)*hf(t)))**4),.25)-.004):0;
for(let j=0;j<=PW;j++){
 const n=j-PW/2;
 let x=wa*n*2/PW;
 if(rim&&Math.abs(n)<=3) x=cut*n/3;
 if(rim&&Math.abs(n)===4) x=Math.sign(n)*(cut+.024);
 row.push(new THREE.Vector3(x,ap-crown(u,x),zPos));
}
Gp.push(row);Uv.push(row.map(p=>new THREE.Vector2(xl,p.x+.9)));
}
const vid2=(b,i,j,dy=0)=>{const k=i*100+j;let id=b.map.get(k);
if(id===undefined){id=b.v.length/3;b.map.set(k,id);
b.v.push(Gp[i][j].x,Gp[i][j].y+dy,Gp[i][j].z);b.uv.push(Uv[i][j].x,Uv[i][j].y);}return id;};
const u0=(O.canopyX-O.canopyLen*0.52)/O.L, u1=(O.canopyX+canopyLenSafe())/O.L, wc=O.canopyW*0.46;
function canopyLenSafe(){return O.canopyLen*0.52;}
const inRim=i=>Math.abs(i/O.seg-center)<O.canopyLen*.5/O.L;
const opening=(i,j,u,x)=>fitted?inRim(i)&&inRim(i+1)&&Math.abs(j+.5-PW/2)<3:
 u>u0&&u<u1&&Math.abs(x-(BD.canopyOffset||0))<wc;
for(let i=0;i<O.seg;i++)for(let j=0;j<PW;j++){
const uc=(i+0.5)/O.seg;
const xc=((j+0.5)/PW*2-1)*((halfW(i/O.seg)+halfW((i+1)/O.seg))*0.5);
if(opening(i,j,uc,xc)) continue; // キャノピー開口はパネルをくり抜く (キャノピーを左右にずらした車はその位置)
const frame=fitted&&inRim(i)&&inRim(i+1)&&Math.abs(j+.5-PW/2)<4;
const b=frame?bK : LIV&&yataTipOrange(uc*O.L)? bTp : LIV&&yataBare(uc*O.L,Math.abs(xc))? bK : (i/O.seg)<O.orangeU?bO:bA;
const a=vid2(b,i,j),c=vid2(b,i,j+1),d=vid2(b,i+1,j+1),e=vid2(b,i+1,j);
b.idx.push(a,c,e,c,d,e);
}
finish(bA);finish(bO);finish(bK);finish(bTp);
// パネルの厚み: 白い下面と、外周の縁 (板が紙のように薄く見えないように)
{ const bU=mkB(LIV?matSkirt:matWhite), bE=mkB(fitted?matOrange:LIV?matBare:matWhite), V=(b,x,y,z)=>{ b.v.push(x,y,z); b.uv.push(0,0); return b.v.length/3-1; };
  // 公開車の裏面は外縁の丸みと窓枠を残し、その間だけ間引く。
  const cols=fitted?[0,1,4,8,11,14,17,20,24,27,28]:Array.from({length:PW+1},(_,j)=>j);
  for(let i=0;i<O.seg;i++)for(let k=0;k<cols.length-1;k++){
   const j=cols[k], next=cols[k+1], uc=(i+.5)/O.seg, xc=((j+.5)/PW*2-1)*((halfW(i/O.seg)+halfW((i+1)/O.seg))*.5);
   if(opening(i,j,uc,xc)) continue;
   const dy=-thickness(i/O.seg), dy1=-thickness((i+1)/O.seg);
   const a=vid2(bU,i,j,dy), b=vid2(bU,i,next,dy), c=vid2(bU,i+1,next,dy1), d=vid2(bU,i+1,j,dy1);
   bU.idx.push(a,c,b,a,d,c); }
  const edge=(i,j,k,l,b=bE)=>{
   const a=Gp[i][j], d=Gp[k][l], q=V(b,a.x,a.y,a.z);
   V(b,d.x,d.y,d.z); V(b,d.x,d.y-thickness(k/O.seg),d.z); V(b,a.x,a.y-thickness(i/O.seg),a.z);
   b.idx.push(q,q+1,q+2,q,q+2,q+3);
  };
  for(let i=0;i<O.seg;i++){
   for(const j of [0,PW]) edge(i,j,i+1,j);
   if(fitted&&inRim(i)&&inRim(i+1)) for(const j of [11,17]) edge(i,j,i+1,j,bU);
  }
  for(let j=0;j<PW;j++){
   edge(O.seg,j,O.seg,j+1);
   if(fitted) edge(0,j,0,j+1);
  }
  finish(bU); finish(bE); }
}
/* ==== キャノピー ==== */
let canopy=null;
if(fitted||BD.canopyShape==="yata61"){
 // 横: 前は低く斜めに立ち上がり、上面は丸く平ら、後端はほぼ垂直。前: 側面が立った細い形 (上は丸い)
 const apC=panelY(center), Hc=O.canopyTop-baseY;
 const z0=O.canopyX-O.canopyLen/2-HL, Lc=O.canopyLen, NU=detail?56:40, NT=detail?36:28;
 const pos=[],uv=[],grp0=[],grp1=[];
 const vtx=(iu,it)=>iu*(NT+1)+it;
 for(let iu=0;iu<=NU;iu++){ const u=iu/NU, h=Hc*hf(u), a=O.canopyW/2*wf(u), z=z0+u*Lc;
  for(let it=0;it<=NT;it++){ const t=Math.PI*it/NT, c=Math.cos(t), sn=Math.sin(t), n=4;
   const x=a*Math.sign(c)*Math.pow(Math.abs(c),2/n), y=apC-0.03+h*Math.pow(sn,2/n);
   pos.push(x,y,z); uv.push(u,it/NT); } }
 const winU=[0.10,0.55];
 for(let iu=0;iu<NU;iu++) for(let it=0;it<NT;it++){ const a=vtx(iu,it),b=vtx(iu,it+1),c=vtx(iu+1,it+1),d=vtx(iu+1,it);
  const u=(iu+.5)/NU, t=(it+.5)/NT*Math.PI, side=Math.abs(Math.cos(t))>0.45, hy=Math.sin(t);
  const win= side&&u>winU[0]+0.25*(1-hy)*0&&u<winU[1]-(hy>0.75?0.12:0)&&hy>0.2&&hy<0.9;
  (win?grp0:grp1).push(a,b,d,b,c,d); }
 // 後端の面 (ほぼ垂直) と前端
 const capFan=(iu)=>{ const ci=pos.length/3;
  pos.push(0,baseY,z0+iu/NU*Lc); uv.push(0,0); for(let it=0;it<NT;it++) grp1.push(ci,vtx(iu,it),vtx(iu,it+1)); };
 capFan(NU);   // 前端は高さ 0 なので、面を張らない。
 const cg=new THREE.BufferGeometry(); cg.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); cg.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 cg.setIndex(grp0.concat(grp1)); cg.addGroup(0,grp0.length,0); cg.addGroup(grp0.length,grp1.length,1); cg.computeVertexNormals();
 canopy=new THREE.Mesh(cg,[
  glassMat(0x2a3036,new THREE.MeshPhysicalMaterial({color:0x232528,roughness:.3,clearcoat:.4,envMapIntensity:.15,side:DS})),   // 横窓 (濃いグレー)
  new THREE.MeshPhysicalMaterial({color:BD.canopyCol!=null?BD.canopyCol:0x050607,roughness:.35,clearcoat:.5,envMapIntensity:.2,side:DS})]);  // 本体 (黒。他チームは BD.canopyCol)
 canopy.castShadow=true; grp.add(canopy);
 // 「61 YATA」(キャノピー後半の両側。他チームの車には付けない)
 if(!fitted&&!BD.noLogo&&!race&&!YATA_CACHE.logo){ const cv=document.createElement("canvas"); cv.width=256; cv.height=160; const c=cv.getContext("2d");
  c.font="italic bold 78px Arial Black,Arial,sans-serif"; c.textAlign="center";
  const g1=c.createLinearGradient(0,10,0,80); g1.addColorStop(0,"#ff6a00"); g1.addColorStop(1,"#ffd21f"); c.fillStyle=g1; c.fillText("61",120,74);
  c.font="italic bold 58px Arial Black,Arial,sans-serif"; c.fillStyle="#ffd21f"; c.fillText("YATA",128,140);
  YATA_CACHE.logo=new THREE.CanvasTexture(cv); YATA_CACHE.logo.encoding=THREE.sRGBEncoding; }
 if(!fitted&&!BD.noLogo&&!race) for(const sd of [-1,1]){ const u=0.74, a=O.canopyW/2*wf(u)*Math.pow(Math.abs(Math.cos(Math.PI*0.3)),.5);
  const lg=new THREE.Mesh(new THREE.PlaneGeometry(0.34,0.21),new THREE.MeshBasicMaterial({map:YATA_CACHE.logo,transparent:true,side:DS,depthWrite:false}));
  lg.position.set(sd*(O.canopyW/2+0.004),apC-0.03+Hc*hf(u)*0.55,z0+u*Lc); lg.rotation.y=sd*Math.PI/2; canopy.add(lg); }
} else {
const uC=O.canopyX/O.L;
const apC=Math.max(zPanel(uC),zHull(uC)+PG);
const cg=new THREE.SphereGeometry(1,detail?72:48,detail?32:24);
{const p=cg.attributes.position;
for(let i=0;i<p.count;i++){const z=p.getZ(i),f=z>0?1-.45*z*z:1-.25*z*z;
p.setX(i,p.getX(i)*f);p.setY(i,p.getY(i)*f*(p.getY(i)<0?0.15:1));}}   // 下半分は平らに (胴体の下へはみ出さない)
cg.scale(O.canopyW/2,O.canopyTop-apC+0.05,O.canopyLen/2);
cg.translate(0,apC-0.05,O.canopyX-HL);
const idx=cg.index.array,g0=[],g1=[],p=cg.attributes.position;
for(let i=0;i<idx.length;i+=3){
const cz=(p.getZ(idx[i])+p.getZ(idx[i+1])+p.getZ(idx[i+2]))/3;
(cz<O.canopyX-O.canopyLen*.18-HL?g0:g1).push(idx[i],idx[i+1],idx[i+2]);}
cg.setIndex(g0.concat(g1));cg.clearGroups();
cg.addGroup(0,g0.length,0);cg.addGroup(g0.length,g1.length,1);cg.computeVertexNormals();
canopy=new THREE.Mesh(cg,[   // 外から見て黒 (スモーク) のキャノピー: 照り返しは控えめ
glassMat(0x1a1e22,new THREE.MeshPhysicalMaterial({color:0x040506,roughness:.3,clearcoat:.6,clearcoatRoughness:.25,envMapIntensity:.25,side:DS})),
new THREE.MeshPhysicalMaterial({color:BD.canopyCol!=null?BD.canopyCol:0x040506,roughness:.35,clearcoat:.5,clearcoatRoughness:.3,envMapIntensity:.2,side:DS})]);
canopy.castShadow=true;grp.add(canopy);
}
/* ==== アッパーカウル: 充電のときはこれだけを傾ける (ロアカウル = 胴体は地面に置いたまま)。
 回転軸はパネル翼の右の縁 (+x)。軸の位置へ移した入れ物に入れ、中身は元の座標のまま ==== */
const upperParts=grp.children.slice(nUpper0);
let tiltX=0, tiltY=0; for(let i=0;i<=40;i++){ const u=i/40, w=halfW(u); if(w>tiltX){ tiltX=w; tiltY=panelY(u)-crown(u,w); } }
const tiltPivot=new THREE.Group(), upper=new THREE.Group(); tiltPivot.position.set(tiltX,tiltY,0); upper.position.set(-tiltX,-tiltY,0);
tiltPivot.add(upper); grp.add(tiltPivot);
for(const o of upperParts){ grp.remove(o); upper.add(o); o.userData.upper=true; }
if(BD.canopyOffset&&canopy) canopy.position.x=BD.canopyOffset;   // カタマラン: キャノピーは左右どちらかの胴体の上
/* ==== コンタクトシャドウ ==== */
const sw=2*Math.max(.8,halfW(.6))+(race ? .4 : 0), sl=O.L+.6;
const shM=new THREE.Mesh(new THREE.PlaneGeometry(sw,sl),
new THREE.MeshBasicMaterial({map:race?yataContact(BD,sw,sl,hullW,zBell):T.shadow,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2}));
shM.rotation.x=-Math.PI/2;shM.position.y=.02;grp.add(shM);
const Yp={group:grp,plate,shadow:shM,marked:race,canopy,opening:grp.userData.opening||null,tilt:tiltPivot};
// 自分の車で、実車の外形のデータ (非公開) が手元にあれば、胴体・上面・キャノピーをその形にする
if(!noMesh&&PBR&&typeof YataMesh!=="undefined"&&YataMesh.ready()&&typeof VEH!=="undefined"&&VEH.active&&BD===VEH.spec.body){
 try{ return YataMesh.build(Yp,{wheels:BD.wheels,paint,paintSide,array:matArray,bare:matBare,tip:matTip,glass:new THREE.MeshPhysicalMaterial({color:0x06080a,roughness:.08,metalness:0,clearcoat:1,clearcoatRoughness:.03,envMapIntensity:1.2,side:DS})}); }catch(e){ console.error(e); } }
return Yp;
}

/* 太陽電池に映るキャノピー。空の環境マップに自車は入らないため、クリア層の
   反射方向とキャノピーの外形を近似した楕円体を、同じ上部カウルの座標系で交差させる。
   車体の傾きや視点に追従し、鏡用のシーン描画とテクスチャの追加は不要。 */
function yataDeckReflection(upper,canopy){
 const bb=canopy.geometry.boundingBox, paint=canopy.userData.extMat[1].map;
 const span=bb.getSize(new THREE.Vector3()), base=bb.getCenter(new THREE.Vector3());
 if(!paint||Math.min(span.x,span.y,span.z)<.001) return;
 base.y=bb.min.y; base.add(canopy.position);
 for(const m of upper.children){
  const mat=m.material;
  if(!mat||!mat.clearcoatNormalMap) continue;
  mat.customProgramCacheKey=()=>"yataDeckReflection";
  mat.onBeforeCompile=sh=>{
   Object.assign(sh.uniforms,{cabBase:{value:base},cabSpan:{value:span},cabPaint:{value:paint}});
   // 環境マップで平均化される薄雲だけを復元。別カメラ・追加の描画は不要。
   const sky=typeof Atmos!=="undefined"&&Atmos.noise;
   if(sky){
    sh.uniforms.uNoise={value:sky};
    sh.uniforms.cirrusLight=Atmos.cirrusLight;
    sh.fragmentShader=sh.fragmentShader.replace("void main() {",ATM_CIRRUS+"\nuniform float cirrusLight;\nvoid main() {");
   }
   sh.vertexShader="varying vec3 deckPos;\n"+sh.vertexShader.replace("#include <begin_vertex>",
    "#include <begin_vertex>\ndeckPos=transformed;");
   sh.fragmentShader=`varying vec3 deckPos;
    uniform mat4 modelViewMatrix;
    uniform vec3 cabBase, cabSpan;
    uniform sampler2D cabPaint;
    `+sh.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
    #ifdef CLEARCOAT
     vec3 eye=normalize(vViewPosition);
     // 継ぎ目の強い凹凸は、遠くにもう一つ像を作らない程度に抑える。
     vec3 surface=normalize(mix(geometryNormal,clearcoatNormal,.46));
     vec3 bounce=reflect(-eye,surface);
     vec3 ray=inverseTransformDirection(bounce,modelViewMatrix);
     ${sky?`vec3 skyRay=inverseTransformDirection(bounce,viewMatrix);
     float ct=max(0.,skyRay.y);
     float thin=cirrusLight*smoothstep(.012,.13,ct)*(1.-smoothstep(.45,.72,atmA.x));
     float threads;
     float cloud=atmCirrus(skyRay,ct,threads)*thin;
     vec3 skyTint=reflectedLight.indirectSpecular;
     reflectedLight.indirectSpecular+=cloud*skyTint.b*vec3(.96,.90,.78);`:""}
     // モジュール境界の樹脂は鏡面が鈍る。縮小されたら平均に戻す。
     vec2 seam=abs(fract(vUv*2.+.5)-.5);
     vec2 px=max(fwidth(vUv)*2.,vec2(.001));
     vec2 line=1.-smoothstep(vec2(.002),vec2(.012)+px*.5,seam);
     line*=min(vec2(1.),vec2(.014)/px);
     reflectedLight.indirectSpecular*=1.-.58*max(line.x,line.y);
     vec3 radii=cabSpan*vec3(.48,.97,.49);
     vec3 start=(deckPos-cabBase)/radii, dir=normalize(ray/radii);
     float t=-dot(start,dir);
     vec3 nearPt=start+dir*t;
     float gap=1.-dot(nearPt,nearPt);
     vec3 hit=nearPt-dir*sqrt(max(gap,0.));
     float mask=smoothstep(-.12,.12,gap)*smoothstep(0.,.15,t)*smoothstep(-.14,0.,hit.y);
     vec2 label=vec2(.5+.5*hit.z,.46*hit.y+(hit.x<0. ? .52 : .02));
     vec3 decal=mapTexelToLinear(texture2D(cabPaint,clamp(label,0.,1.),1.5)).rgb;
     float grazing=1.-clamp(dot(eye,clearcoatNormal),0.,1.);
     // 遮られた空の反射だけを差し替える。直射光とセルの地色はそのまま。
     vec3 mirror=decal*reflectedLight.indirectSpecular*(.6+grazing)*smoothstep(.12,.42,abs(hit.x));
     reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,mirror,mask*.86);
    #endif`);
  };
 }
}
