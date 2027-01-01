"use strict";
/* ============ 個別プロップ (BatchSetへ書き込む) ============
 座標はワールド。ry は道路方向(-h)基準で回す。乱数は rnd() (チャンクごとに srand 済み) */
// 幹と枝を結ぶ先細りの小枝。M4 の YXZ 回転に合わせて、+Y 軸を枝先へ向ける。
function addTwig(bs,x,y,z,dx,dy,dz,r,color){
 const d=Math.hypot(dx,dz), len=Math.hypot(d,dy);
 if(len<.001) return;
 bs.get("bark").add(tpl("twig"),M4(x,y,z,r,len,r,Math.atan2(dx,dz),Math.atan2(d,dy)),color);
}
// 店先の板は道路に向く 2 三角形のみ。奥に壁があるので背面は不要。
// 0〜15 は店舗、16〜18 は窓、19 は給油機。retailTex のアトラスと対応。
const shopPanels=[];
function retailFront(bs,x,y,z,ry,w,h,i){
 if(!shopPanels[i]){
  const face=tpl("plane"), uv=face.uv.slice();
  const extra=i>=16, row=extra?i-16:Math.floor(i/4);
  for(let k=0;k<uv.length;k+=2){
   uv[k]=((extra?896:224*(i%4))+2+(extra?124:220)*uv[k])/1024;
   uv[k+1]=(3-row+.014+.972*uv[k+1])/4;
  }
  shopPanels[i]={p:face.p,n:face.n,uv};
 }
 bs.get("retail").add(shopPanels[i],M4(x,y+h*.5,z,w,h,1,ry+Math.PI),linCol(0xffffff));
}
// 端で窓が途切れないよう、建物の外寸を保って間口と階数を整数にそろえる。
function floorBox(w,h,d,resi,count,spacing=1){
 const geo=boxMetric(w,h,d), unit=resi?6:3, floorH=resi?3.2:3.5;
 const bays=length=>Math.max(1,Math.round(length/(unit*spacing)))*unit/6;
 const front=bays(w), side=bays(d), floors=(count||Math.max(1,Math.round(h/floorH)))*.5;
 const uv=geo.uv, src=tpl("box").uv;
 for(let i=0;i<uv.length;i+=2){
  uv[i]=src[i]*(i<24?side:front);
  uv[i+1]=src[i+1]*(i>=24&&i<48?side:floors);
 }
 return geo;
}
// 単位箱から見える面だけを共有。柱は上下、金物は壁側、腰板は壁側と上下を省く。
const streetParts={};
function streetPart(part){
 if(streetParts[part]) return streetParts[part];
 const t=tpl("box"), faces={post:[0,1,4,5],trim:[0,1,2,3,5],panel:[0,1,5]}[part];
 const select=(a,n)=>new Float32Array(faces.flatMap(f=>Array.from(a.subarray(f*n,(f+1)*n))));
 return streetParts[part]={p:select(t.p,18),n:select(t.n,18),uv:select(t.uv,12)};
}
// 店先に置くものはひさしの内側に収める。既存の不透明バッチで描き、配置用の乱数を消費しない。
function shopFurniture(bs,L,ry,y,lx,front,id){
 const solid=bs.get("solid");
 const box=(dx,dy,dz,w,h,d,color,rx=0,part=null)=>{
  const [x,z]=L(lx+dx,front+dz);
  solid.add(part?streetPart(part):tpl("box"),M4(x,y+dy,z,w,h,d,ry,rx),linCol(color));
 };
 if(id===0||id===4||id===11){
  // テラス席。卓板と座面が斜めからも読める高さにする。
  box(0,.81,0,.86,.06,.8,0x936140);
  box(0,0,0,.13,.81,.13,0x31322d,0,"post");
  for(const side of [-1,1]){
   box(side*.67,.46,0,.41,.06,.46,0x975935);
   box(side*.67,0,0,.12,.46,.12,0x2d312f,0,"post");
   box(side*.85,.52,0,.05,.42,.46,0x8f4d2e);
  }
 }else if(id%3===0){
  // 折り畳み看板。2 枚の板は上で突き合わせる。
  for(const side of [-1,1]) box(0,0,side*.21,.74,1.14,.07,0xa06b3d,-side*.18);
  const face=(height,depth,w,h,col)=>{
   const [x,z]=L(lx,front+depth);
   solid.add(tpl("plane"),M4(x,y+height,z,w,h,1,ry+Math.PI,-.18),linCol(col));
  };
  face(.587,-.156,.64,.94,0x1e3430);
  for(let i=0;i<4;i++) face(.83-i*.13,-.125-i*.024,i===0 ? .46:.32,.028,0xe3d7b6);
 }else{
  // 鉢植え。濃い葉を低く、上側の若い葉を明るくする。
  box(0,.03,0,.64,.56,.64,0x925138);
  box(0,.55,0,.7,.12,.7,0xae6447);
  for(let i=0;i<3;i++){
   const [x,z]=L(lx+(i-1)*.16,front);
   solid.add(tpl("ico0"),M4(x,y+.75+i*.14,z,.37,.36,.39,ry+i),linCol([0x344326,0x596937,0x7b8642][i]));
  }
 }
}
// 駐車車両のホイール。外周、タイヤ側面、リムを一体化。高画質では反対側から見える内側も閉じる。
const parkedWheels={};
function wheelFace(n=8){
 if(parkedWheels[n]) return parkedWheels[n];
 const p=[],c=[],rim=(i,r,x)=>[x,r*Math.sin(i*2*Math.PI/n),r*Math.cos(i*2*Math.PI/n)];
 for(let i=0;i<n;i++){
  const a=rim(i,1,0), b=rim(i+1,1,0), d=rim(i,1,1), e=rim(i+1,1,1);
  p.push(...a,...d,...b,...b,...d,...e,...d,1,0,0,...e);
  for(let k=0;k<27;k++) c.push(.012);
  if(n>8){
   p.push(...a,...b,0,0,0);
   for(let k=0;k<9;k++) c.push(.008);
  }
  p.push(...rim(i,.59,1.03),1.03,0,0,...rim(i+1,.59,1.03));
  for(let k=0;k<9;k++) c.push(i%2 ? .23:.39);
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
 g.setAttribute("color",new THREE.Float32BufferAttribute(c,3));
 return parkedWheels[n]=_tpl(g);
}
// 既存の接地影の束を共有する。幅・奥行は半径、ry は物体の向き。
function contactPatch(bs,x,y,z,rx,rz,ry=0){
 if(PHOTO.use()) bs.get("aoblob").add(tpl("aoblob"),M4(x,y+.024,z,rx,1,rz,ry),linCol(0xffffff));
}
// 側壁の端を階段室・防火壁に置き換える。窓面に板を重ねず、遠くでのちらつきを防ぐ。
function buildingShell(bs,L,ry,y,w,d,h,seed,resi,count,spacing){
 const shell=floorBox(w,h,d,resi,count,spacing);
 if(seed<.19||h<8) return shell;
 const width=d*(seed<.47 ? .19 : .36+.32*(seed-.47)/.53);
 const end=seed<.65?1:-1;
 const color=[0xc3b6a2,0x607780,0xd3d2cc,0xd6ba95,0x9a6856,0xede9dc][Math.floor(seed*13)%6];
 // boxMetric の最初の2面 (±X) だけ縮める。残した窓の数も間口に合わせる。
 const unit=resi?6:3, bays=Math.max(1,Math.round((d-width)/(unit*spacing)));
 for(let i=0;i<12;i++){
  if(shell.p[i*3+2]*end>0) shell.p[i*3+2]=end*(d/2-width);
  shell.uv[i*2]=tpl("box").uv[i*2]*bays*unit/6;
 }
 for(const side of [-1,1]){
  const wall=(a,b,tint)=>{
   const [px,pz]=L(side*w/2,end*(d/2-width*(a+b)/2));
   bs.get("solid").add(tpl("plane"),M4(px,y+h/2,pz,width*(b-a),h,1,ry+side*Math.PI/2),linCol(tint));
  };
  if(seed>.47&&seed<.83){
   wall(0,.2,color); wall(.2,.29,0x303f47); wall(.29,1,color);
  }else wall(0,1,color);
 }
 return shell;
}
// 道に面した建物は外壁の一部を設備コアや日よけで覆う。裏通りは窓の間隔・色だけ変える。
function streetFacade(bs,L,ry,y,w,d,h,seed){
 if(!PHOTO.use()) return;
 const [x,z]=L(0,-d/2-.5);
 contactPatch(bs,x,y+.07,z,w*.72,2.8,ry);
 const kind=Math.floor(seed*5), side=seed*5-kind>.5?1:-1;
 const trim=[0xebdfbf,0x497077,0xb36947,0xe5e6dc,0x546273][kind];
 const panel=(lx,ly,width,height,depth,color)=>{
  const [px,pz]=L(lx,-d/2-depth*.48);
  bs.get("solid").add(streetPart("trim"),M4(px,y+ly,pz,width,height,depth,ry),linCol(color));
 };
 if(kind===0||kind===2){
  // 通りに向いた階段室と細い縦窓
  const at=side*w*.29;
  panel(at,3.7,w*.18,h-3.1,1.56,trim);
  panel(at-side*w*.032,4,w*.035,h-4.6,1.61,0x34444a);
 }else if(kind===1||kind===3){
  for(let j=0;j<4;j++) panel(side*w*(.18+j*.086),3.7,.29,h-3.3,1.48,trim);
 }else{
  panel(0,h-.95,w+.2,1,1.55,trim);
  panel(-side*w*.43,3.9,w*.095,h-4.2,1.35,0xddd6c3);
 }
}
// 隣り合う店の幅と組み合わせを変える。同じ端点を使い、隙間や重なりを作らない。
function lobbyFront(bs,L,ry,y,w,depth,h,seed){
 const n=w<19?2:w>24?4:3, start=Math.floor(seed*16);
 let edge=-w/2;
 for(let i=0;i<n;i++){
  const end=i===n-1?w/2:w*((i+1+.16*Math.sin(start+4*i))/n-.5);
  const [px,pz]=L((edge+end)/2,depth);
  retailFront(bs,px,y,pz,ry,end-edge-.14,h,(start+i*3)%12);
  edge=end;
 }
}
function parkedCar(bs,x,y,z,ry,ute=false,paint=null){ // 長さ方向=ローカルz
 contactPatch(bs,x,y,z,1.56,3.32,ry);
 const col=paint!=null?linCol(paint):linCol(rndPick([0xf2f2f2,0xd8d8d8,0x2b2b2b,0x8a1d1d,0x1f3f7a,0x9a9a9a,0x5b6e5a,0xc9b48a]),0.05);
 const roof=col.clone();
 const sin=Math.sin(ry),cos=Math.cos(ry);
 const at=(lz)=>[x+lz*sin, z+lz*cos];
 if(GFX.key()==="high"){
  // 走行車の遠景形状を駐車枠に合わせ、チャンクの既存の材質にまとめる。
  const pk=typeof PVCars!=="undefined"&&PVCars.use("suv"), hk=Math.abs(Math.sin(x*12.9898+z*78.233)*43758.5453)%1, kind=ute?"ute":pk&&hk<.34?"suv":pk&&hk<.42?"van":"sedan", spec=RoadVehicles.specs[kind], sz=4.6/spec.L;
  const parts=RoadVehicles.parts(kind,typeof PV!=="undefined"&&PV.on()?"park":false).bs.b, matrix=M4(x,y,z,1.8/spec.W,1,sz,ry);
  bs.get("paint").add(parts.paint,matrix,roof);
  bs.get("glass").add(parts.glass,matrix,linCol(0xffffff));
  const solid=bs.get("solid");
  solid.add(parts.trim,matrix,linCol(0xffffff));
  solid.add(parts.head,matrix,linCol(0xe1dccc));
  solid.add(parts.tail,matrix,linCol(0xb01917));
  for(const side of [-1,1]) for(const axle of spec.axles){
   const lx=side*.78,lz=axle*sz;
   contactPatch(bs,x+lx*cos+lz*sin,y,z-lx*sin+lz*cos,.39,.62,ry);
  }
  return;
 }
 bs.get("solid").add(tpl("box"),M4(x,y+.26,z,1.8,.69,4.6,ry),col);
 const [cx,cz]=at(ute?-.49:.15), h=ute ? .73:.56, len=ute?1.98:2.94;
 bs.get("glass").add(tpl("cabin"),M4(cx,y+.94,cz,1.72,h,len,ry),linCol(0x293a42));
 const [rx,rz]=at((ute?-.49:.15)+len*.11);
 bs.get("solid").add(tpl("box"),M4(rx,y+.91+h,rz,1.46,.078,len*.45,ry),roof);
 for(const side of [-1,1]) for(const lz of [-1.4,1.4]){
  const lx=side*.70;
  bs.get("solid").add(wheelFace(8),M4(x+lx*cos+lz*sin,y+.34,z-lx*sin+lz*cos,.22,.34,.34,ry+(side<0?Math.PI:0)),linCol(0xffffff));
 }
}
const PR={
/* 建物の細部: 雨どい (軒の前後)・縦どい・玄関ドア・エアコン室外機・窓枠。配置の乱数 rnd() は使わない (景色の並びを変えない)
 L: ローカル→ワールド, w/d/h: 壁の幅・奥行・高さ, ew/ed: 軒の幅・奥行 (屋根の下端), y: 地面 */
_detail(bs,L,ry,x,y,z,w,d,h,ew,ed,opt={}){
 let sd=(Math.abs(Math.floor(x*13.7+z*7.1))%9973)+1; const r=()=>((sd=(sd*16807)%2147483647)/2147483647);
 const gc=linCol(opt.gutter||0xd7d8d2,0.04).clone(), ey=y+h-0.06;
 for(const sz of [-1,1]){ const [gx,gz]=L(0,sz*ed/2); bs.get("solid").add(tpl("box"),M4(gx,ey-0.12,gz,ew,0.14,0.14,ry),gc); }   // 雨どい
 for(const sx of [-1,1]){ const [px,pz]=L(sx*(w/2-0.15),-d/2-0.08); bs.get("solid").add(tpl("cyl5"),M4(px,y,pz,0.05,h,0.05,ry),gc); }   // 縦どい
 if(!opt.noDoor){ const [dx,dz]=L(opt.doorX||0,-d/2-0.04); bs.get("solid").add(tpl("box"),M4(dx,y,dz,1.0,2.1,0.08,ry),linCol(opt.door||[0x6b4a32,0x3d4a52,0xe8e4da,0x7a2e22][Math.floor(r()*4)],0.05)); }   // 玄関ドア
 if(r()<0.75){ const sx=r()<0.5?-1:1, [ax,az]=L(sx*(w/2+0.25),r()*d*0.6-d*0.3);   // エアコン室外機 (横の壁)
  bs.get("solid").add(tpl("box"),M4(ax,y+0.35,az,0.32,0.62,0.85,ry),linCol(0xdcdcd6,0.03));
  bs.get("solid").add(tpl("box"),M4(ax+Math.cos(ry)*sx*0.17,y+0.42,az-Math.sin(ry)*sx*0.17,0.02,0.45,0.45,ry),linCol(0x4a4c4e)); }
},
/* 葉の房: 画質「標準」以上は切り抜きの葉 (細長い葉と小枝)、「低」は従来の板の房 */
_leaf(bs,m,col,pair=false){ if(PHOTO.use()) bs.get("leafc").add(tpl(pair?"leafpair":"leafcard"),m,col); else bs.get("veg").add(tpl("leaves"),m,col); },
/* 接地の陰 (足元の地面を丸く暗く)。乱数 rnd() は使わない (景色の並びを変えない) */
_blob(bs,x,y,z,R){ if(!PHOTO.use()||R<0.25) return; const a=Math.abs(Math.sin(x*3.7+z*5.3))*6.28; bs.get("aoblob").add(tpl("aoblob"),M4(x,y+0.03,z,R,1,R*0.85,a),_gbC.setRGB(1,1,1)); },
/* ---------- 植物 ---------- */
tree(bs,x,y,z,kind,sc=1,lod=0){
 const ry=rnd()*6.28;
 const cfg={
  woodland:{h:[8,16],tr:[0.15,0.26],bark:0xa79a86,crown:0x76805b,cr:[1.3,2.1],n:5,spread:1.0,top:0.7},
  ghost:{h:[6,11],tr:[0.15,0.24],bark:0xe9e5dc,crown:0x84926b,cr:[1.6,2.5],n:5,spread:1.1,top:0.55},
  redgum:{h:[10,18],tr:[0.35,0.6],bark:0xb9b2a6,crown:0x647458,cr:[1.8,2.8],n:9,spread:1.9,top:0.5},
  mango:{h:[6,9],tr:[0.22,0.3],bark:0x4a3f35,crown:0x2f4a22,cr:[2.6,3.4],n:6,spread:0.9,top:0.35},
  street:{h:[6,10],tr:[0.18,0.26],bark:0x6b6156,crown:0x5a7034,cr:[1.8,2.6],n:5,spread:1.0,top:0.5},
  windbreak:{h:[9,15],tr:[0.2,0.32],bark:0x8d867a,crown:0x4f5c38,cr:[2.0,3.0],n:5,spread:0.9,top:0.5},
 }[kind]||null;
 if(!cfg) return;
 const H=rndr(cfg.h[0],cfg.h[1])*sc, tr=rndr(cfg.tr[0],cfg.tr[1])*sc;
 if(bs.reflectors&&!lod) bs.reflectors.push({x,y,z,w:cfg.cr[1]*sc*2.6,d:0,h:H,ry});
 const gum=kind==="woodland"||kind==="redgum"||kind==="ghost";
 // 同じ高さでも枝分かれの位置を変える。追加の乱数で後続の景観を動かさない。
 const canopy=gum&&PHOTO.use();
 // ユーカリの群落ごとの乾燥むらと、枯れて枝だけ残る部分。房の大きさを変え、乱数列は保つ。
 const dry=canopy&&!PR.watered?Math.max(0,(vnoise(x*.029,z*.029)-.43)*1.7+.25*Math.sin(ry*5)):0;
 if(dry>.55){ cfg.crown=kind==="ghost"?0xada477:0x948453; cfg.bark=0x998878; }
 else if(canopy&&dry<.12) cfg.crown=kind==="woodland"?0x667954:0x536e60;
 if(PR.watered&&(kind==="mango"||kind==="street")) cfg.crown=kind==="mango"?0x55693c:0x6c7b50;   // 途中の町の庭木・並木 (js/render/town.js)
 if(kind!=="mango"&&kind!=="street") cfg.crown=Look.leaf(cfg.crown);
 const fork=H*(gum?(.40+(canopy?.17:.12)*Math.sin(3*ry+x)):cfg.top);
 const lean=(rnd()-.5)*(gum ? .25 : .12);
 bs.get("bark").add(tpl("trunk"),M4(x,y,z,tr,fork+.6,tr,ry,lean,0),linCol(cfg.bark,.08));
 PR._blob(bs,x,y,z,Math.min(4.5,1.0+H*0.22));
 // 主枝の付け根は傾いた幹の中心。主枝の途中から葉の房まで小枝を伸ばす。
 if(!lod){
  const nB= cfg.n>=8? 5 : 4, hb=fork*rndr(.8,.95)*(canopy?.78:1);   // ユーカリ: 幹の下の方からも枝が出て、上へ細長く伸びる
  const dx=Math.sin(ry)*Math.sin(lean), dz=Math.cos(ry)*Math.sin(lean);
  for(let b=0;b<nB;b++){
   const a=ry+b*6.283/nB+rnd()*.7, t=rndr(.3,.62)*(canopy?.8:gum?1.33:1);
   const len=H*rndr(.2,.3)*(gum ? 1.68 : kind==="mango" ? .7 : 1);
   const base=hb+(fork-hb)*(b/(nB-1)), bx=x+base*dx, by=y+base*Math.cos(lean), bz=z+base*dz;
   bs.get("bark").add(tpl(canopy?"gumLimb":"trunk"),M4(bx,by,bz,tr*.46,len,tr*.46,a,t,0),linCol(cfg.bark,0.08));
   const tx=bx+len*Math.sin(t)*Math.sin(a), ty=by+len*Math.cos(t), tz=bz+len*Math.sin(t)*Math.cos(a);
   // 枝先から節に向かう途中に下がる房をつける。節は gumLimb の中間断面。
   const ex=canopy?tr*.46*(1.65*Math.cos(a)+1.1*Math.cos(t)*Math.sin(a)):0;
   const ey=canopy?-tr*.46*1.1*Math.sin(t):0;
   const ez=canopy?tr*.46*(-1.65*Math.sin(a)+1.1*Math.cos(t)*Math.cos(a)):0;
   const k=5+Math.floor(rnd()*3);
   const dieback=dry>.58&&Math.cos(3*a+ry)>.07;
   { const r=rndr(cfg.cr[0],cfg.cr[1])*sc*(dieback?.24:canopy?.81:.32);   // 枝の途中にも房 (枝がむき出しに見えない)
    PR._leaf(bs,M4(bx+(tx-bx)*.61+ex*.76,by+(ty-by)*.61+ey*.76,bz+(tz-bz)*.61+ez*.76,r,r*(canopy?1.18:.7),r,rnd()*6,rnd()*0.4,0),linCol(cfg.crown,0.16).clone().multiplyScalar(0.8)); }
   for(let j=0;j<k;j++){
    const r=rndr(cfg.cr[0],cfg.cr[1])*sc*(dieback?.33:kind==="mango" ? .6 : canopy ? .73 : gum ? .52 : .38);
    const span=canopy?2.3:3.35;
    const ox=(rnd()-.5)*r*span, oz=(rnd()-.5)*r*span, oy=(rnd()-(canopy?.62:.35))*r*(canopy?3.2:1.8);
    const col=linCol(cfg.crown,0.18).clone().multiplyScalar(oy<0? 0.78 : 1.06);
    if(gum&&PHOTO.use()&&j%2===0){
     const m=.64+.055*j,f=(1-m)/.51, ax=bx+(tx-bx)*m+ex*f, ay=by+(ty-by)*m+ey*f, az=bz+(tz-bz)*m+ez*f;
     addTwig(bs,ax,ay,az,tx+ox-ax,ty+oy-ay,tz+oz-az,tr*.21,linCol(cfg.bark));
    }
    const wd=canopy?.78:1, shape=M4(tx+ox,ty+oy,tz+oz,r*rndr(1.1,1.5)*wd,r*rndr(0.6,0.9)*(canopy?1.45:1),r*rndr(1.1,1.5)*wd,rnd()*6,rnd()*0.6,rnd()*0.6);
    if(!dieback||j===0) PR._leaf(bs,shape,col,j>0);   // 小さく平たい房を間をあけて散らす (丸い塊に見えない・透ける)
   }
  }
  // 幹のまわりの小さな房 (中が透けすぎない)
  const r0=rndr(cfg.cr[0],cfg.cr[1])*sc*0.35;
  PR._leaf(bs,M4(x,y+hb+H*0.12,z,r0*1.2,r0*0.7,r0*1.2,rnd()*6),linCol(cfg.crown,0.14).clone().multiplyScalar(0.85));
  return;
 }
 const nC=Math.max(2,Math.ceil(cfg.n/3));
 for(let i=0;i<nC;i++){
  const cy=y+H*rndr(.55,.95);
  const a=rnd()*6.28, d=rnd()*cfg.spread*cfg.cr[1]*sc*(canopy?.8:.8);
  const r=rndr(cfg.cr[0],cfg.cr[1])*sc*(canopy?1.48:kind==="mango"||gum?1:.75);
  const ax=x+fork*Math.sin(lean)*Math.sin(ry), az=z+fork*Math.sin(lean)*Math.cos(ry);
  const dx=Math.cos(a)*d, dz=Math.sin(a)*d, by=y+fork*Math.cos(lean);
  if(gum) addTwig(bs,ax,by,az,dx,cy-by,dz,tr*.45,linCol(cfg.bark));
  if(PHOTO.use()) PR._leaf(bs,M4(ax+dx,cy,az+dz,r*rndr(0.8,1.2)*1.25,r*(kind==="mango"?0.85:rndr(0.6,0.85))*1.3,r*rndr(0.8,1.2)*1.25,rnd()*6,rnd()*0.3,rnd()*0.3),linCol(cfg.crown,0.14),canopy);   // 遠くの木も切り抜きの葉 (少し大きめ)
  else bs.get("veg").add(tpl("ico0"),M4(ax+dx,cy,az+dz,r*rndr(0.8,1.2),r*(kind==="mango"?0.85:rndr(0.6,0.85)),r*rndr(0.8,1.2),rnd()*6,rnd(),rnd()),linCol(cfg.crown,0.14));
 }
 // 遠景は樹冠2房から水平の板を1枚ずつ節約し、幹の下の不揃いな低木に振り分ける。
 // 新しい描画バッチも乱数も増やさない。草地の切れ目には空間を残す。
 if(canopy&&kind!=="redgum"&&Math.sin(x*.21+z*.13)+Math.sin(z*.42)>-.62){
  const size=sc*(1.7+.75*Math.sin(ry+z));
  PR._leaf(bs,M4(x+Math.sin(ry)*.9,y+.54*size,z+Math.cos(ry)*.9,size*1.48,size,size*1.18,ry,.08,.15),linCol(Look.leaf(0x777b51)),true);
 }
},
desertoak(bs,x,y,z,sc=1){   // デザートオーク: 細長い柱のような樹形。灰緑の細い葉が垂れる房を縦に重ねる
 const H=rndr(7,12)*sc;
 bs.get("bark").add(tpl("trunk"),M4(x,y,z,0.2*sc,H*0.8,0.2*sc,rnd()*6),linCol(0x3d332c,0.1));
 const n=5+Math.floor(rnd()*3);
 for(let i=0;i<n;i++){ const f=i/(n-1), a=rnd()*6.28, d=(0.15+rnd()*0.5)*sc*(1-f*0.5), w=(1.15-0.55*f)*sc*rndr(0.8,1.1);
  PR._leaf(bs,M4(x+Math.cos(a)*d,y+H*(0.35+0.6*f),z+Math.sin(a)*d,w*1.2,w*rndr(1.4,1.9),w*1.2,rnd()*6,rnd()*0.3,0),linCol(Look.leaf(0x56604f),0.12).clone().multiplyScalar(0.85+0.25*f)); }
},
mulga(bs,x,y,z,sc=1,lod=0){   // マルガ: 根元から何本も V 字に分かれる低木。平たい灰緑の房。lod: 遠くは小枝と房を2つまで
 const H=rndr(2.5,5)*sc, n=3+Math.floor(rnd()*3);
 for(let i=0;i<n;i++){ const a=rnd()*6.28, t=0.25+rnd()*0.3, L=H*rndr(0.65,0.85);
  if(lod&&i>=2){ rnd(); rnd(); rnd(); continue; }
  if(!lod) bs.get("bark").add(tpl(PHOTO.use()?"trunk":"cyl5"),M4(x,y,z,0.06*sc,L,0.06*sc,a,t,0),linCol(0x3a2e25,0.1));
  const tx=x+L*Math.sin(t)*Math.sin(a), ty=y+L*Math.cos(t), tz=z+L*Math.sin(t)*Math.cos(a), r=rndr(0.7,1.1)*sc;
  const detail=PHOTO.use();
  if(lod&&detail) addTwig(bs,x,y,z,tx-x,ty-y,tz-z,.058*sc,linCol(0x4a3d2e));
  PR._leaf(bs,M4(tx,ty,tz,r*1.5,r*(detail?1.26:.7),r*1.5,rnd()*6,detail?.24*Math.sin(a):0),linCol(Look.leaf(0x6e7452),0.14).clone().multiplyScalar(rndr(0.85,1.08)),!!lod||i<2);
  if(!lod&&detail&&i<2) PR._leaf(bs,M4((x+tx)*.5,y+.45*L,(z+tz)*.5,r*1.1,L*.81,r*1.1,a,0,.12),linCol(Look.leaf(0x79815a)),true);
 }
},
spinifex(bs,x,y,z,sc=1){
 const r=rndr(0.4,0.95)*sc;
 const c=Look.leaf(rnd()<0.6?0x9a9160:0x8a8a62);
 bs.get("veg").add(tpl("ico0"),M4(x,y+0.15*r,z,r,r*rndr(0.55,0.75),r*rndr(0.8,1.2),rnd()*6),linCol(c,0.12));
 for(let i=0;i<3;i++){ const a=rnd()*6.28; bs.get("veg").add(tpl("blade"),M4(x+Math.cos(a)*r*0.5,y,z+Math.sin(a)*r*0.5,0.12*r,r*1.0,0.12*r,a,0.5,0),linCol(0xb0a466,0.1)); }
},
grass(bs,x,y,z,sc=1){ // 乾季の枯れ草の株(ソルガム/ミッチェルグラス): 細い葉束を放射状に
 const h=rndr(0.7,1.7)*sc, col=Look.straw(rnd()<0.7?0xb39a62:0x9c8c5c);
 for(let i=0;i<4;i++){ const a=rnd()*6.28;
  bs.get("veg").add(tpl("blade"),M4(x+Math.cos(a)*0.12,y,z+Math.sin(a)*0.12,0.16*sc,h*rndr(0.7,1),0.16*sc,a,0.25+rnd()*0.3,0),linCol(col,0.12)); }
},
saltbush(bs,x,y,z,sc=1){ // ソルトブッシュ/ブルーブッシュ: 低い灰緑の株 (画質「標準」以上は小さな葉の茂み。乱数の使う回数は前と同じ)
 const r=rndr(0.5,1.0)*sc, c=Look.leaf(rnd()<0.55?0x7d8a6c:0x8a9590), leafy=PHOTO.use();
 const shape=leafy?Math.sin(x*7.4+z*.81):0;
 const bush=(m,col)=>{ if(leafy) bs.get("bushc").add(tpl("leafcard"),m,col); else bs.get("veg").add(tpl("ico0"),m,col); };
 bush(M4(x,y+r*(leafy?.58+.15*shape:.3),z,r*(leafy?1.24-.17*shape:1),r*(leafy?.93+.22*shape:.75),r*rndr(0.8,1.2)*(leafy?1.15:1),rnd()*6,.13*shape,-.08*shape),linCol(c,0.1));
 PR._blob(bs,x,y,z,r*1.3);
 if(rnd()<0.6){ const a=rnd()*6.28; bush(M4(x+Math.cos(a)*r*0.8,y+r*(leafy?0.4:0.2),z+Math.sin(a)*r*0.8,r*0.7,r*0.6,r*0.7,rnd()*6),linCol(c,0.12)); }
},
pandanus(bs,x,y,z,sc=1){
 const H=rndr(2.5,4)*sc;
 bs.get("bark").add(tpl("trunk"),M4(x,y,z,0.1*sc,H,0.1*sc,0,(rnd()-0.5)*0.4,0),linCol(0x6a5a48));
 for(let i=0;i<9;i++){ const a=i/9*6.28;
  bs.get("veg").add(tpl("frond"),M4(x,y+H,z,1.4*sc,1.2*sc,1.3*sc,a,-0.3,0),linCol(0x6c7f3a,0.1)); }
},
palm(bs,x,y,z,sc=1){
 const H=rndr(7,13)*sc, lean=(rnd()-0.5)*0.18, ry=rnd()*6.28;
 contactPatch(bs,x,y,z,1.25*sc,1.1*sc,ry);
 bs.get("bark").add(tpl("palmStem"),M4(x,y,z,0.18*sc,H,0.18*sc,ry,lean,0),linCol(0x8a7c68,0.08));
 // 幹と同じ YXZ 回転で先端を求め、葉の付け根を幹から離さない。
 const tx=x+Math.sin(ry)*Math.sin(lean)*H, tz=z+Math.cos(ry)*Math.sin(lean)*H, ty=y+H*Math.cos(lean);
 if(bs.reflectors) bs.reflectors.push({x:tx,y,z:tz,w:6*sc,d:0,h:ty-y,ry,palm:true});
 const fine=GFX.key()==="high";
 for(let i=0;i<11;i++){
  const a=i/11*6.28+rnd()*.3, tilt=-.15-rnd()*.4;
  // 葉ごとの仰角とねじれ。頂点数と乱数の消費数は画質間で共通。
  const rank=Math.sin(i*2.4+ry), pitch=fine?tilt+.64*rank-.03:tilt;
  const span=sc*(fine?1+.17*Math.cos(i*4.7+ry):1);
  bs.get(fine?"palm":"veg").add(tpl("frond"),M4(tx,ty,tz,2.7*span,2.5*span,3.35*span,a,pitch,fine ? .5*Math.cos(3*a) : 0),linCol(fine?(rank>.92?0xa1874c:rank<-.25?0x95a848:0x647932):0x48702c,.12)); }
 bs.get(fine?"bark":"veg").add(tpl("ico0"),M4(tx,ty-0.2,tz,0.45*sc,0.5*sc,0.45*sc),linCol(0x6b5a35));
},
termite(bs,x,y,z,sc=1){   // アリ塚 (大聖堂型)。画質「標準」以上は溝・こぶ・尖塔のある形に赤土の肌。乱数の使う回数は前と同じ
 const H=rndr(1.2,4.2)*sc, r=rndr(0.45,0.9)*sc, col=rnd()<0.6?0xa2552d:0x8d7d6a, real=PHOTO.use();
 const h=Math.abs(Math.sin(x*7.31+z*3.17)*43758.5453)%1;
 if(real) bs.get("mound").add(tpl("mound"+Math.floor(h*3)),M4(x,y-0.15,z,r*1.15,H+0.15,r*rndr(0.8,1.1)*1.15,rnd()*6),linCol(col,0.08));
 else bs.get("solid").add(tpl("cone7"),M4(x,y-0.1,z,r,H,r*rndr(0.8,1.1),rnd()*6),linCol(col,0.08));
 PR._blob(bs,x,y,z,r*2.2);
 for(let i=0;i<2;i++){ const a=rnd()*6.28;
  if(real) bs.get("mound").add(tpl("moundS"),M4(x+Math.cos(a)*r*0.75,y-0.1,z+Math.sin(a)*r*0.75,r*0.5,H*rndr(0.4,0.75),r*0.5,rnd()*6),linCol(col,0.1));
  else bs.get("solid").add(tpl("cone5"),M4(x+Math.cos(a)*r*0.6,y-0.1,z+Math.sin(a)*r*0.6,r*0.55,H*rndr(0.4,0.75),r*0.55,rnd()*6),linCol(col,0.1)); }
 if(real) for(let i=0;i<4;i++){ const a=h*20+i*1.7, d=r*(1.1+0.5*((h*(i+3)*7)%1)), q=r*(0.12+0.1*((h*(i+2)*11)%1));   // 根元の崩れた土の塊 (乱数は使わない)
  bs.get("mound").add(tpl("rock"+(i%4)),M4(x+Math.cos(a)*d,y-0.02,z+Math.sin(a)*d,q*1.4,q*0.6,q,a),linCol(col,0)); }
},
/* 道ばたの小石・岩 (ギバー)。乱数 rnd() は使わない (景色の並びを変えない)。h: 0〜1 の決まった値 */
stone(bs,x,y,z,r,col,h){
 bs.get("rock").add(tpl("rock"+Math.floor(h*4)),M4(x,y+r*0.15,z,r*(1+0.4*((h*13)%1)),r*(0.5+0.3*((h*7)%1)),r,h*40,((h*17)%1-0.5)*0.3,((h*29)%1-0.5)*0.3),PR._rockCol(col,h));
 if(r>0.35) PR._blob(bs,x,y,z,r*1.6);
},
/* 庭の芝の束: 画質「PV」は芝の写真 (pv-ground.js) */
_lawn(){ return typeof PV!=="undefined"&&PV.on()&&typeof PVG!=="undefined"&&PHOTO.use()? "lawn" : "solid"; },
rock(bs,x,y,z,sc=1,col=0x8b4426){   // 割れて角ばった岩 (4 種の形)。乱数の使う回数は前と同じ (景色の並びを変えない)。大きい岩のまわりに小さな欠片
 const r=rndr(0.3,1.4)*sc, sx=rndr(0.9,1.5), sy=rndr(0.5,0.9), ry=rnd()*6, rx=rnd(), rz=rnd();
 const h=Math.abs(Math.sin(x*12.9898+z*78.233)*43758.5453)%1, kind="rock"+Math.floor(h*4);
 bs.get("rock").add(tpl(kind),M4(x,y+r*0.25,z,r*sx,r*sy*1.1,r,ry,(rx-0.5)*0.25,(rz-0.5)*0.25),PR._rockCol(col,h));
 PR._blob(bs,x,y,z,r*sx*1.5);
 if(r>0.7){ const n=1+Math.floor(h*7)%3;
  for(let i=0;i<n;i++){ const a=h*40+i*2.3, d=r*(1.3+0.5*((h*(i+3)*17)%1)), q=r*(0.15+0.15*((h*(i+5)*13)%1));
   bs.get("rock").add(tpl("rock"+((Math.floor(h*4)+i+1)%4)),M4(x+Math.cos(a)*d,y+q*0.2,z+Math.sin(a)*d,q*1.2,q*0.7,q,a,0,0),PR._rockCol(col,h)); } }
},
_rockCol(col,h,dk=1){ const c=linCol(col,0.1), l=(c.r+c.g+c.b)/3, k=(0.3+0.3*((h*31)%1))*dk; c.r+=(l*1.12-c.r)*k; c.g+=(l*0.98-c.g)*k; c.b+=(l*0.72-c.b)*k;   // 灰色へ寄せるときも暖色寄り (青を足すと紫に見える)
 return c.multiplyScalar(l<0.05? 1.7 : 1.3); },   // 型の陰で暗くなる分を戻す (黒っぽい岩は黒くつぶれないように)   // 岩の色をくすませる (岩ごとに少し違う)
marbles(bs,x,y,z,sc=1){ // デビルズマーブルズ: 丸く風化した花崗岩の群れ。大小の丸い塊・まっぷたつに割れた塊・積み重なった塊・地面に出た平たい岩盤・まわりの欠片
 const cols=[0xb4532a,0xa44a24,0xbb6232,0x9c4626,0xb4683c], brightness=PHOTO.use()?0.6:1;
 for(let i=0;i<2;i++){ const a=rnd()*6.28, d=rnd()*4*sc;   // 平たい岩盤
  bs.get("rock").add(tpl("rock"+(i*2)),M4(x+Math.cos(a)*d,y-0.08,z+Math.sin(a)*d,rndr(2,4.5)*sc,0.22*sc,rndr(1.8,3.5)*sc,rnd()*6),PR._rockCol(0x9a4a2a,rnd())); }
 const n=3+Math.floor(rnd()*8);
 for(let i=0;i<n;i++){
  const r=(i===0? rndr(1.6,3.0) : rndr(0.45,1.9))*sc, a=rnd()*6.28, d= i===0? 0 : rndr(1.2,6.5)*sc;
  const px=x+Math.cos(a)*d, pz=z+Math.sin(a)*d, ry=rnd()*6.28, col=PR._rockCol(cols[Math.floor(rnd()*cols.length)],rnd(),0.5).multiplyScalar(brightness).clone();
  const sx=r*rndr(1,1.35), sy=r*rndr(0.68,0.95), sz=r*rndr(0.85,1.15), u=rnd();
  PR._blob(bs,px,y,pz,r*1.6);
  if(u<0.2&&r>1){ const g=0.06*r, cx=Math.cos(ry), cz=-Math.sin(ry);   // まっぷたつに割れた塊 (半分ずつ少し開く)
   for(const sd of [-1,1]) bs.get("boulder").add(tpl("boulderH"),M4(px+cx*sd*g,y+sy*0.35,pz+cz*sd*g,sx,sy,sz,ry+(sd>0?Math.PI:0),0,-0.07),col);
  } else {
   bs.get("boulder").add(tpl("boulder"+Math.floor(rnd()*3)),M4(px,y+sy*0.35,pz,sx,sy,sz,ry,rndr(-0.12,0.12),rndr(-0.12,0.12)),col);
   if(u>0.78&&r>0.9){ const r2=r*rndr(0.45,0.75);   // 上に載った塊
    bs.get("boulder").add(tpl("boulder"+Math.floor(rnd()*3)),M4(px+rndr(-0.2,0.2)*r,y+sy*1.25+r2*0.2,pz+rndr(-0.2,0.2)*r,r2*1.2,r2*0.85,r2,rnd()*6,rndr(-0.2,0.2),rndr(-0.2,0.2)),PR._rockCol(cols[Math.floor(rnd()*cols.length)],rnd(),0.5).multiplyScalar(brightness)); }
  } }
 for(let i=0;i<5;i++){ const a=rnd()*6.28, d=rndr(2,8)*sc, q=rndr(0.12,0.35)*sc;   // 欠片
  bs.get("rock").add(tpl("rock"+(i%4)),M4(x+Math.cos(a)*d,y+q*0.15,z+Math.sin(a)*d,q*1.3,q*0.7,q,rnd()*6),PR._rockCol(0xa04c2a,rnd())); }
},
mullock(bs,x,y,z,sc=1){ // クーバーペディのオパール採掘ズリ山
 const r=rndr(3,7)*sc, h=rndr(2.5,5.5)*sc;
 bs.get("rock").add(tpl("heap"),M4(x,y-0.2,z,r*1.15,h*.8,r*rndr(0.85,1.6),rnd()*6),linCol([0xf0dab0,0xe5c69f,0xd49760,0xf1dfc4][Math.floor(rnd()*4)],0.08));
},
/* ---------- 構造物 ---------- */
// 豪州郊外の煉瓦平屋 (アデレード: 寄棟+テラコッタ/カラーボンド, ベランダ)
houseBrick(bs,x,y,z,ry,sc=1,front=false){
 const w=rndr(11,16), d=rndr(9,13), h=rndr(2.6,3.0);
 const bc=rndPick([0xb6644a,0xc98a62,0xd8c3a0,0x9a5640,0x8c8f96,0xc4b59a]);
 const cos=Math.cos(ry),sin=Math.sin(ry);
 const L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 bs.get("brick").add(boxMetric(w,h,d,2,2),M4(x,y,z,1,1,1,ry),linCol(bc,0.05));
 const terracotta=rnd()<0.5;
 const rc=terracotta? rndPick([0xa64b2c,0x8f3e24,0xb35a34]) : rndPick([0x4d4f48,0x6c6153,0x323233,0xd9d6c8,0x5e1d0e,0x7d7a70]);
 bs.get(terracotta?"tile":"corr").add(tpl("hiproof"),M4(x,y+h,z,w+1.0,rndr(2.0,2.8),d+1.0,ry+Math.PI/2),linCol(rc,0.05),6);
 // 窓 (道路側=ローカル -z 面)
 for(const lx of [-w*0.3,w*0.3]){ const [wx,wz]=L(lx,-d/2-0.05);
  bs.get("solid").add(tpl("box"),M4(wx,y+0.8,wz,1.9,1.45,0.1,ry),linCol(0xf2f0ea));
  bs.get("glass").add(tpl("box"),M4(wx-sin*0.04,y+0.88,wz-cos*0.04,1.7,1.25,0.08,ry),linCol(0x24323c)); }
 // ベランダ(ポーチ)
 if(rnd()<0.7){ const [vx,vz]=L(0,-d/2-1.4);
  bs.get("corr").add(tpl("box"),M4(vx,y+2.55,vz,w*0.55,0.08,2.8,ry,-0.06,0),linCol(rc,0.05));
  for(const lx of [-w*0.26,w*0.26]){ const [px,pz]=L(lx,-d/2-2.6); bs.get("solid").add(tpl("box"),M4(px,y,pz,0.12,2.55,0.12,ry),linCol(0xeeeeea)); } }
 PR._detail(bs,L,ry,x,y,z,w,d,h,w+1.0,d+1.0,{doorX:0});
 // 庭の芝・ドライブウェイ・低い塀
 const [gx,gz]=L(0,-d/2-6); bs.get(this._lawn()).add(tpl("box"),M4(gx,y-0.12,gz,w+4,0.14,11,ry),linCol(0x6f8a3c,0.12));
 const [dx,dz]=L(w/2+1.8,-d/2-5.5); bs.get("solid").add(tpl("box"),M4(dx,y-0.08,dz,3.2,0.12,12,ry),linCol(0xb9b4a8,0.05));
 const [fx,fz]=L(0,-d/2-11.4), fenceColor=linCol(bc,0.05);
 if(front&&GFX.key()!=="low") AdelaideStreets.garden(bs,x,y,z,ry,w,d,bc);
 else bs.get("brick").add(boxMetric(w+3,0.7,0.3,2,2),M4(fx,y,fz,1,1,1,ry),fenceColor);
 // 隣地境界のカラーボンド塀
 for(const sx of [-1,1]){ const [cx,cz]=L(sx*(w/2+3.6),0); bs.get("corr").add(tpl("box"),M4(cx,y,cz,0.05,1.8,d+6,ry),linCol(rndPick([0x8b8e84,0x9a9586,0x7d8478,0xb0ab9a]))); }
 if(rnd()<0.45){ const [cx,cz]=L(w/2+1.8,-d/2-4); PR.car(bs,cx,y,cz,ry); }
 if(rnd()<0.6){ const [tx,tz]=L(-w/2+1,-d/2-7); PR.tree(bs,tx,y,tz,rnd()<0.5?"street":"redgum",0.7); }
 if(front)return {w,d};
},
// ダーウィンの高床式トロピカル住宅 (ルーバー窓・低勾配カラーボンド屋根)
houseTropical(bs,x,y,z,ry){
 const w=rndr(10,14), d=rndr(8,11), h=2.8, stilt=rndr(2.3,2.9);
 const cos=Math.cos(ry),sin=Math.sin(ry);
 const L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 for(const lx of [-w/2+0.3,0,w/2-0.3]) for(const lz of [-d/2+0.3,d/2-0.3]){ const [px,pz]=L(lx,lz);
  bs.get("solid").add(tpl("box"),M4(px,y,pz,0.25,stilt,0.25,ry),linCol(0xd8d4c8)); }
 bs.get("solid").add(tpl("box"),M4(x,y+stilt,z,w,h,d,ry),linCol(rndPick([0xf1eee4,0xe8e1c9,0xdfe8e2,0xf3e7d3]),0.03));
 for(let i=0;i<3;i++){ const [wx,wz]=L(-w*0.32+i*w*0.32,-d/2-0.05);
  retailFront(bs,wx,y+stilt+.62,wz,ry,2.26,1.46,16+i); }
 PR._detail(bs,L,ry,x,y+stilt,z,w,d,h,w+1.6,d+2.4,{doorX:w*0.16});
 bs.get("corr").add(tpl("gable"),M4(x,y+stilt+h,z,d+2.4,1.1,w+1.6,ry+Math.PI/2),linCol(rndPick([0xe4e2d5,0xd9d6c8,0x8a9a93,0x6c7a83]),0.04),4);
 const [gx,gz]=L(0,-d/2-5); bs.get(this._lawn()).add(tpl("box"),M4(gx,y-0.12,gz,w+6,0.14,10,ry),linCol(0x5d7f31,0.12));
 if(rnd()<0.5){ const [cx,cz]=L(-w/2+1.5,0); PR.car(bs,cx,y,cz,ry); }
 // シェードクロス / 物置下の駐車
},
// アウトバックの町のトタン屋根住宅 (四周ベランダ + 雨水タンク)
houseOutback(bs,x,y,z,ry){
 const w=rndr(9,12), d=rndr(8,10), h=2.7;
 const cos=Math.cos(ry),sin=Math.sin(ry);
 const L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 bs.get("solid").add(tpl("box"),M4(x,y,z,w,h,d,ry),linCol(rndPick([0xe6dccb,0xd8cbb2,0xc9d2c8,0xe2d4bd]),0.04));
 bs.get("corr").add(tpl("hiproof"),M4(x,y+h,z,w+4,1.6,d+4,ry+Math.PI/2),linCol(rndPick([0xb7b9b4,0xa9aba6,0x8d3b2a,0x55635a]),0.05),4);
 for(const lx of [-w/2-1.8,w/2+1.8]) for(const lz of [-d/2-1.8,d/2+1.8]){ const [px,pz]=L(lx,lz);
  bs.get("solid").add(tpl("box"),M4(px,y,pz,0.12,h,0.12,ry),linCol(0xe8e6e0)); }
 for(const lx of [-w*0.28,w*0.28]){ const [wx,wz]=L(lx,-d/2-0.05);
  retailFront(bs,wx,y+.82,wz,ry,1.56,1.36,lx<0?16:18); }
 PR._detail(bs,L,ry,x,y,z,w,d,h,w+4,d+4);
 const [tx,tz]=L(w/2+4,d/2-1); PR.tank(bs,tx,y,tz,1);
 const [yx,yz]=L(0,-d/2-6); { const yc=linCol(0x9a7a55,0.15); if(this._lawn()==="solid") bs.get("solid").add(tpl("box"),M4(yx,y-0.12,yz,w+8,0.14,10,ry),yc); }   // 画質「PV」は写真の地面のまま (1 色の板を敷かない)
 if(rnd()<0.5){ const [cx,cz]=L(-w/2-4,-2); PR.car(bs,cx,y,cz,ry,true); }
},
tank(bs,x,y,z,sc=1){ // 波板の雨水タンク
 const r=rndr(1.2,1.9)*sc, h=rndr(1.8,2.6)*sc;
 bs.get("corr").add(tpl("cyl12"),M4(x,y,z,r,h,r),linCol(rndPick([0xc4c7c6,0x6f7d6e,0xd8d4c4]),0.04),3);
 bs.get("solid").add(tpl("cone7"),M4(x,y+h,z,r*1.02,0.25,r*1.02),linCol(0xb0b3b1));
},
windmill(bs,x,y,z){ // サザンクロス型風車
 const H=11;
 for(const [dx,dz] of [[-1,-1],[1,-1],[1,1],[-1,1]])
  bs.get("solid").add(tpl("cyl5"),M4(x+dx*0.9,y,z+dz*0.9,0.05,H,0.05,0,-dz*0.08,dx*0.08),linCol(0x8e9093));
 for(let k=1;k<5;k++){ const yy=y+k*H/5, w=1.8*(1-k/6);
  bs.get("solid").add(tpl("boxC"),M4(x,yy,z-w/2,w*2,0.05,0.05),linCol(0x8e9093));
  bs.get("solid").add(tpl("boxC"),M4(x,yy,z+w/2,w*2,0.05,0.05),linCol(0x8e9093)); }
 const ry=rnd()*6.28, hx=x, hy=y+H+0.4, hz=z;
 const sx=Math.cos(ry), sz=-Math.sin(ry);
 for(let i=0;i<16;i++){ const a=i/16*6.28;
  bs.get("solidDS").add(tpl("plane"),M4(hx+sx*Math.sin(a)*0.95,hy+Math.cos(a)*0.95,hz+sz*Math.sin(a)*0.95,0.32,1.3,1,ry,0,-a),linCol(0xc9cbcc)); }
 bs.get("solidDS").add(tpl("plane"),M4(hx-Math.sin(ry)*2.2,hy,hz-Math.cos(ry)*2.2,3.2,1.2,1,ry+Math.PI/2),linCol(0xb52020));
},
// 商店街 (歩道上に張り出したポスト付きベランダ=豪州の典型的メインストリート)
shopStrip(bs,x,y,z,ry,n=3,style="city"){
 const cos=Math.cos(ry),sin=Math.sin(ry);
 const L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 const town=style!=="city", north=style==="tropical", red=style==="ochre", opal=style==="opal";
 const bw=town?rndr(7.4,8.8):rndr(7,10), d=town?13:rndr(12,18);
 const row=north?4:opal?12:town?8:0, variant=Math.floor(Math.abs(1.9*x+3.1*z))%4;
 const trim=north?0x335649:red?0x913e28:opal?0x71604a:0x354558;
 const total=bw*n, detailed=GFX.key()==="high";
 const [sx,sz]=L(0,-d/2-.8);
 contactPatch(bs,sx,y+.07,sz,total*.7,3.1,ry);
 const masonry=PHOTO.use()?(opal?"storeBrick":"renderWall"):"solid";
 for(let i=0;i<n;i++){
  const lx=-total/2+bw*(i+0.5); const [bx,bz]=L(lx,0);
  const two=rnd()<(opal?0:north ? .72 : red ? .49 : town ? .1 : .35), h=two?7.2:rndr(4.2,5.2);
  if(bs.reflectors) bs.reflectors.push({x:bx,y,z:bz,w:bw,d,h,ry});
  const id=row+(((variant&1?3:1)*i+variant)%4);
  bs.get(masonry).add(boxMetric(bw,h,d,5,5),M4(bx,y,bz,1,1,1,ry),linCol(rndPick([0xe9e1cf,0xd6c7a8,0xc7b08b,0xf0ece2,0xb7a589,0xcfd3cf]),0.04));
  // 前面ファサード(ガラス+看板帯)
  const [fx,fz]=L(lx,-d/2-0.04);
  retailFront(bs,fx,y,fz,ry,bw-.32,4.12,id);
  if(detailed){
   shopFurniture(bs,L,ry,y,lx+bw*.28,-d/2-1.58,id);
   // 間口の境と短い袖壁。看板の面よりも少し手前に出す。
   for(const k of [-1,1]){
    const [px,pz]=L(lx+k*(bw/2-.09),-d/2-.12);
    bs.get("solid").add(streetPart("panel"),M4(px,y,pz,.18,h-.09,.32,ry),linCol(0xd9cfb4));
   }
  }
  const fascia=rndPick([0xe4ded1,0xc2af8d,0xb6b09f,0xeee4cd,0xcdbaa1,0x899c98]);
  bs.get("solid").add(streetPart("trim"),M4(fx,y+h-.16,fz,bw,.24,.38,ry),linCol(town?trim:fascia));
  if(!two&&id%3!==1){
   // 屋根を隠す段付き看板壁。内陸部では間口ごとに高さが異なる。
   const [px,pz]=L(lx,-d/2);
   bs.get("solid").add(tpl("box"),M4(px,y+h,pz,bw*.72,.49,.31,ry),linCol(fascia));
   bs.get("solid").add(tpl("box"),M4(px,y+h+.49,pz,bw*.75,.11,.42,ry),linCol(trim));
  }
  // 端の店舗の側面。波板の搬入口、腰壁と雨樋。隣に隠れる面には付けない。
  for(const side of [-1,1]){
   if(side<0?i!==0:i!==n-1) continue;
   const end=side*(total/2+.035), yaw=ry+side*Math.PI/2;
   const panel=(offset,base,w,h,col,mat="solid")=>{
    const [px,pz]=L(end,offset);
    bs.get(mat).add(tpl("plane"),M4(px,y+base+h*.5,pz,w,h,1,yaw),linCol(col));
   };
   for(const [a,b] of [[-d*.5,d*.18-1.7],[d*.18+1.7,d*.5]]) panel((a+b)/2,0,b-a,.55,trim);
   panel(0,h-.24,d,.24,trim);
   // 搬入口の巻き上げ戸。波板を横向きに使い、下端の水切りと日よけを手前に出す。
   const [hx,hz]=L(end,d*.18);
   bs.get("corr").add(tpl("plane"),M4(hx,y+1.49,hz,2.91,3.4,1,yaw,0,Math.PI/2),linCol(0xbeb9aa),2);
   panel(d*.18,2.96,3.55,.16,trim);
   const [px,pz]=L(end+side*.18,d*.18);
   bs.get("corr").add(tpl("plane"),M4(px,y+3.1,pz,3.55,.42,1,yaw,-1.48),linCol(trim));
   for(const t of [-.34,-.18]){
    const [wx,wz]=L(end,d*t), k=t===-.34?0:1;
    retailFront(bs,wx,y+1.06,wz,yaw+Math.PI,1.33,1.49,16+(id+k)%3);
    if(two) retailFront(bs,wx,y+4.46,wz,yaw+Math.PI,1.33,1.95,16+(id+k+1)%3);
   }
   const [dx,dz]=L(end,-d*.445);
   bs.get("solid").add(streetPart("post"),M4(dx,y,dz,.15,h,.15,ry),linCol(fascia));
  }
  if(two){
   for(const k of [-.25,.25]){
    const [wx,wz]=L(lx+k*bw,-d/2-.06);
    retailFront(bs,wx,y+4.45,wz,ry,bw*.38,1.95,16+(id+(k>0?1:0))%3);
    if(detailed){
     bs.get("solid").add(streetPart("trim"),M4(wx,y+4.36,wz,bw*.41,.13,.44,ry),linCol(fascia));
    }
   }
   if(north){
    for(let j=0;j<5;j++){
     const [ax,az]=L(lx,-d/2-.99);
     bs.get("corr").add(tpl("plane"),M4(ax,y+4.22+j*.53,az,bw-.24,.38,1,ry,1.04),linCol(0x486f59));
    }
    // 持ち出したルーバーの両端を軒から庇まで縦枠で固定。
    for(const side of [-1,1]){
     const [ux,uz]=L(lx+side*(bw/2-.16),-d/2-.99);
     bs.get("solid").add(streetPart("post"),M4(ux,y+3.1,uz,.095,h-3.1,.14,ry),linCol(trim));
    }
    const [gx,gz]=L(lx,-d/2-.45);
    bs.get("corr").add(tpl("gable"),M4(gx,y+h,gz,bw+.1,1.18,2.25,ry),linCol(0xc9c4b4));
   }
  }
  if(detailed&&i===0){
   // 端の店の庇を側面にも回す。
   const [sx,sz]=L(-total*.5-.68,-d/2+.75);
   bs.get("corr").add(tpl("box"),M4(sx,y+3.12,sz,1.42,.12,7.9,ry),linCol(fascia));
   for(const dz of [-3,4.5]){
    const [px,pz]=L(-total*.5-1.29,-d/2+dz);
    bs.get("solid").add(streetPart("post"),M4(px,y,pz,.115,3.13,.115,ry),linCol(trim));
   }
  }
 }
 // ベランダ屋根と柱 (歩道上)
 const [vx,vz]=L(0,-d/2-1.6);
 const [ax,az]=L(0,-d/2-3.17);
 bs.get("solid").add(tpl("box"),M4(ax,y+3.12,az,total,.22,.13,ry),linCol(trim));
 bs.get("corr").add(tpl("box"),M4(vx,y+3.15,vz,total,0.1,3.2,ry,0.05,0),linCol(rndPick([0xd9d6c8,0x9aa39b,0x8d3b2a]),0.04));
 for(let k=0;k<=n*2;k++){ const [px,pz]=L(-total/2+k*total/(n*2),-d/2-3.0);
  bs.get("solid").add(streetPart("post"),M4(px,y,pz,0.12,3.1,0.12,ry),linCol(0x2e3a35)); }
},
tower(bs,x,y,z,ry,style,front=true){ // CBDの高層ビル (高さはばらつかせる: 多くは 10〜15 階、ときどき 30 階)
 const w=rndr(16,30), d=rndr(14,24), u=rnd(), h= u<0.65? rndr(26,48) : u<0.9? rndr(48,70) : rndr(70,98);
 if(bs.reflectors) bs.reflectors.push({x,y,z,w,d,h,ry});
 const isResi=style==="resi", cos=Math.cos(ry), sin=Math.sin(ry), L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 const tint=isResi? rndPick([0xffffff,0xf4ead8,0xe9eef0,0xf1e3d2]) : rndPick([0xffffff,0xe0ecf2,0xf2ece0,0xcfe0ea,0xd9d2c4]);
 const seed=hash2(x,z), spacing=.84+.42*seed;
 const set=rnd()<0.45&&h>40, h1= set? h*rndr(0.6,0.78) : h;   // 上の階を一回り細くする (段のあるビル)
 bs.get(isResi?"resi":"office").add(buildingShell(bs,L,ry,y,w,d,h1,seed,isResi,null,spacing),M4(x,y,z,1,1,1,ry),linCol(tint,0.03));
 if(set) bs.get(isResi?"resi":"office").add(floorBox(w*.7,h-h1,d*.7,isResi,null,spacing),M4(x,y+h1,z,1,1,1,ry),linCol(tint,0.03));
 // ダーウィンの高層住宅。正面を立体的な日よけと縦の袖壁で分ける。
 if(isResi&&PHOTO.use()&&front){
  const pitch=h1/Math.round(h1/3.2);
  for(let level=pitch*2;level<h1-.1;level+=pitch){
   const [sx,sz]=L(0,-d/2-.56);
   // バルコニーは下面と正面のみ。見えない壁側と端面を省く。
   bs.get("solid").add(tpl("plane"),M4(sx,y+level-.18,sz,w+.18,1.22,1,ry,Math.PI/2),linCol(0xd4d2c9));
   bs.get("solid").add(tpl("plane"),M4(sx-.61*sin,y+level-.065,sz-.61*cos,w+.18,.23,1,ry+Math.PI),linCol(0xe9e6db));
  }
  for(const side of [-1,1]){
   const [sx,sz]=L(side*w*.46,-d/2-.4);
   bs.get("solid").add(streetPart("panel"),M4(sx,y+4.2,sz,.42,h1-4.2,1.24,ry),linCol(0xe3d3bc));
  }
 }
 const tw=set?w*0.7:w, td=set?d*0.7:d;
 if(front) streetFacade(bs,L,ry,y,w,d,h1,seed);
 if(front&&GFX.key()==="high"){
  // 屋上の縁、設備コアの縦帯。位置で外装を選び、建物の配置は変えない。
  const accent=[0x657781,0xe0d5bb,0x987053,0xdeddd6][Math.floor(Math.abs(x-z))%4];
  bs.get("solid").add(tpl("box"),M4(x,y+h-.24,z,tw+.48,.46,td+.48,ry),linCol(accent));
 }
 bs.get("solid").add(tpl("box"),M4(x,y+h,z,tw*0.6,rndr(1.5,4),td*0.6,ry),linCol(0xbfc3c5));   // 屋上の機械室
 { const [ax,az]=L(tw*0.22,td*0.18); bs.get("solid").add(tpl("box"),M4(ax,y+h,az,1.6,1.1,2.4,ry),linCol(0x9aa0a3)); }   // 空調の室外機
 if(rnd()<0.3) bs.get("solid").add(tpl("cyl8"),M4(x,y+h,z,0.12,rndr(6,12),0.12),linCol(0xd8d8d8));   // アンテナ
 bs.get("solid").add(tpl("box"),M4(x,y,z,w+1.2,4.2,d+1.2,ry),linCol(rndPick([0x8d9599,0x7d8589,0xa39a8c])));   // 低層部
 { lobbyFront(bs,L,ry,y,w,-d/2-.66,3.78,seed);
   const [vx,vz]=L(0,-d/2-2.0); bs.get("corr").add(tpl("box"),M4(vx,y+3.9,vz,w+1.2,0.12,2.8,ry),linCol(rndPick([0xd9d6c8,0x9aa39b,0x39424a]),0.04)); }   // ひさし
},
midrise(bs,x,y,z,ry,front=true){ // ダーウィン中心部に多い 3〜8 階の建物 (ホテル・事務所・集合住宅)。暑いので日よけ・ベランダが深い
 const w=rndr(16,26), d=rndr(13,20), fl=3+Math.floor(rnd()*6), h=fl*3.3+1.2, cos=Math.cos(ry), sin=Math.sin(ry), L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 if(bs.reflectors) bs.reflectors.push({x,y,z,w,d,h,ry});
 const resi=rnd()<0.55, tint=rndPick([0xf3ead7,0xe8d9bd,0xf2f0ea,0xdcc9a6,0xe6ddd0,0xd9e2e4,0xeccfb0]);
 const seed=hash2(x,z);
 if(front) streetFacade(bs,L,ry,y,w,d,h,seed);
 bs.get(resi?"resi":"office").add(buildingShell(bs,L,ry,y,w,d,h,seed,resi,fl,.82+.42*seed),M4(x,y,z,1,1,1,ry),linCol(tint,0.04));
 // 階ごとの日よけ (ベランダの床) を前面に
 if(resi) for(let k=1;k<=fl;k++){
  const [bx,bz]=L(0,-d/2-.7), color=linCol(0xe9e6de,.03), level=y+k*h/fl;
  if(!front) continue;
  bs.get("solid").add(tpl("plane"),M4(bx,level-.18,bz,w*.94,1.4,1,ry,Math.PI/2),color);
  bs.get("solid").add(tpl("plane"),M4(bx-.7*sin,level-.09,bz-.7*cos,w*.94,.18,1,ry+Math.PI),color);
 }
 bs.get("corr").add(tpl("box"),M4(x,y+h,z,w+0.8,0.5,d+0.8,ry),linCol(rndPick([0xb9b5a8,0x8d3b2a,0x7c8a86,0xc9c4b6]),0.04));   // 屋根
 { const [ax,az]=L(w*0.25,d*0.2); bs.get("solid").add(tpl("box"),M4(ax,y+h+0.5,az,2.2,1.2,1.6,ry),linCol(0x9aa0a3)); }
 // 1 階: 店と、歩道の上のひさし (柱付き)
 lobbyFront(bs,L,ry,y,w,-d/2-.05,3.44,seed);
 const [vx,vz]=L(0,-d/2-1.7); bs.get("corr").add(tpl("box"),M4(vx,y+3.5,vz,w,0.12,3.4,ry,0.04,0),linCol(rndPick([0xd9d6c8,0x8d3b2a,0x2f5d50,0x39424a]),0.04));
 if(front) for(let k=0;k<=4;k++){ const [px,pz]=L(-w/2+k*w/4,-d/2-3.2); bs.get("solid").add(streetPart("post"),M4(px,y,pz,0.14,3.45,0.14,ry),linCol(0x2e3a35)); }
},
/* 衛星画像の建物の形 (js/data/route-buildings.js) に合わせた建物。長さ L (ローカル x)・幅 W (ローカル z)、ローカル -z が道の側。
 H: 壁の高さ。o: {kind:'house'|'small'|'big'|'tall'|'canopy', reg:'adl'|'dwn'|'out', det: 細部, shop: 店の前面, roof: 0 形から 1 平 2 切妻 3 寄棟 4 片流れ}。乱数は位置から (rnd() は使わない) */
footprint(bs,x,y,z,ry,L,W,H,o){
 let sd=(Math.abs(Math.floor(x*7.3+z*13.1))%9973)+1; const r=()=>((sd=(sd*16807)%2147483647)/2147483647), pick=a=>a[Math.floor(r()*a.length)];
 const cos=Math.cos(ry), sin=Math.sin(ry), Lf=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos], k=o.kind, y0=y-0.6, rf=o.roof||0;
 if(bs.reflectors&&k!=="canopy") bs.reflectors.push({x,y,z,w:L,d:W,h:H,ry});
 const flat=(col,ov=0.3)=>bs.get("corr").add(tpl("box"),M4(x,y+H,z,L+ov,0.3,W+ov,ry),linCol(col,0.04));   // 平らな屋根
 const skil=(col,ov)=>bs.get("corr").add(tpl("box"),M4(x,y+H,z,L+ov,0.2,W+ov,ry,Math.atan(Math.min(1.2,W*0.12)/W),0),linCol(col,0.04));   // 片流れ (幅の向きに傾く)
 if(o.heritage){   // アデレードの古い店並び: 2 階建て、砂岩・レンガ・塗り壁の正面、上は平らな壁 (パラペット)、歩道の上に柱付きのひさし (o.heritage = ひさしの奥行き m)
  const brick=r()<0.4, wc= brick? pick([0xb6644a,0xa85a42,0xc07a5a]) : pick([0xd8c3a0,0xcdb48c,0xe8dcc0,0xe6e0d0,0xc9b79a,0xb9c4bd]);
  bs.get(brick?"storeBrick":"renderWall").add(boxMetric(L,H+0.6,W,2,2),M4(x,y0,z,1,1,1,ry),linCol(wc,0.04));
  flat(0x8f8f8a,0.05);
  const [px,pz]=Lf(0,-W/2+0.15), pH=1.2+r()*0.8;   // パラペット (正面の壁の上の延長) と軒の帯 (コーニス)
  bs.get(brick?"storeBrick":"renderWall").add(boxMetric(L,pH,0.3,2,2),M4(px,y+H,pz,1,1,1,ry),linCol(wc,0.04));
  const [cx,cz]=Lf(0,-W/2-0.05); bs.get("solid").add(tpl("box"),M4(cx,y+H-0.25,cz,L+0.1,0.3,0.4,ry),linCol(0xeeeae0,0.03));
  bs.get("solid").add(tpl("box"),M4(cx,y+H+pH-0.1,cz,L+0.1,0.2,0.4,ry),linCol(0xeeeae0,0.03));
  if(!o.det) return;
  const nw=Math.max(1,Math.floor(L/3.4));   // 2 階の縦長の窓
  for(let i=0;i<nw;i++){ const lx=-L/2+L*(i+0.5)/nw, [wx,wz]=Lf(lx,-W/2-0.05);
   retailFront(bs,wx,y+4.32,wz,ry,1.11,1.86,16+i%3); }
  const n=Math.max(1,Math.round(L/7)), bw=L/n;   // 1 階: 店のガラス面
  for(let i=0;i<n;i++){
   const [fx,fz]=Lf(-L/2+bw*(i+.5),-W/2-.06);
   retailFront(bs,fx,y,fz,ry,bw-.4,3.2,(sd+i*5)%12);
  }
  const vd=o.heritage, [vx,vz]=Lf(0,-W/2-vd/2);   // ひさし (少し外へ下がる波板) と柱・前の帯
  bs.get("corr").add(tpl("box"),M4(vx,y+3.35,vz,L,0.08,vd,ry,-0.06,0),linCol(pick([0x9aa39b,0xb7b9b4,0x5e6c75,0x8d3b2a]),0.04));
  const [bx,bz]=Lf(0,-W/2-vd+0.05); bs.get("solid").add(tpl("box"),M4(bx,y+3.05,bz,L,0.35,0.08,ry),linCol(pick([0x2f5d50,0x3a3f44,0xeeeae0,0x7a2e22])));
  const np=Math.max(1,Math.round(L/3.2));
  for(let i=0;i<=np;i++){ const [qx,qz]=Lf(-L/2+0.15+i*(L-0.3)/np,-W/2-vd+0.12); bs.get("solid").add(tpl("cyl8"),M4(qx,y,qz,0.07,3.1,0.07,ry),linCol(0x2e3a35)); }
  return; }
 if(k==="canopy"){   // 屋根だけ (給油所・駐車場のひさし): 屋根と柱
  bs.get("solid").add(tpl("box"),M4(x,y+H,z,L,0.45,W,ry),linCol(pick([0xe9e6df,0xd9d6c8,0xc4c7c6])));
  const nx=Math.max(1,Math.round(L/8)), nz=Math.max(1,Math.round(W/8));
  for(let i=0;i<=nx;i++) for(let j=0;j<=nz;j++){ if(i>0&&i<nx&&j>0&&j<nz) continue; const [px,pz]=Lf(-L/2+0.4+i*(L-0.8)/nx,-W/2+0.4+j*(W-0.8)/nz);
   bs.get("solid").add(tpl("box"),M4(px,y,pz,0.3,H,0.3,ry),linCol(0xd0d0cc)); }
  return; }
 if(k==="small"){   // 物置・車庫
  bs.get("corr").add(boxMetric(L,H+0.6,W,1,1),M4(x,y0,z,1,1,1,ry),linCol(pick([0xc4c7c6,0x9aa39b,0xd9d6c8,0x6f7d6e,0xb7a589])));
  if(rf===1||rf===4){ rf===1? flat(0xb7b9b4,0.2) : skil(0xb7b9b4,0.3); return; }
  bs.get("corr").add(tpl("gable"),M4(x,y+H,z,W+0.3,Math.min(0.6,W*0.12),L+0.3,ry+Math.PI/2),linCol(0xb7b9b4,0.04),2); return; }
 if(k==="tall"){   // 高い建物 (事務所・集合住宅)
  const resi=r()<0.5, seed=hash2(x,z);
  if(o.det&&L>9) streetFacade(bs,Lf,ry,y,L,W,H,seed);
  bs.get(resi?"resi":"office").add(buildingShell(bs,Lf,ry,y0,L,W,H+.6,L>9?seed:0,resi,null,.84+.42*seed),M4(x,y0,z,1,1,1,ry),linCol(pick([0xf3ead7,0xe8d9bd,0xf2f0ea,0xe0ecf2,0xd9e2e4,0xcfe0ea])));
  bs.get("solid").add(tpl("box"),M4(x,y+H,z,L*0.5,1.6,W*0.5,ry),linCol(0xbfc3c5));
  if(o.det&&L>3) lobbyFront(bs,Lf,ry,y,L,-W/2-.05,3.6,seed);
  return; }
 if(k==="big"){   // 倉庫・店・学校など (低い大きな建物)
  const cw=o.city||o.town&&o.town.mix? r() : 1, wall=cw<0.35?"renderWall":cw<0.6?"storeBrick":"corr";   // Adelaide: 塗り壁・コンクリート板・レンガの店や事務所が混ざる
  if(wall==="corr") bs.get("corr").add(boxMetric(L,H+0.6,W,1,1),M4(x,y0,z,1,1,1,ry),linCol(pick([0xd9d6c8,0x9aa39b,0xb7b9b4,0xe4e2d5,0xc9c4b6,0xd6c7a8]),0.04));
  else { bs.get(wall).add(boxMetric(L,H+0.6,W,2,2),M4(x,y0,z,1,1,1,ry),linCol(wall==="storeBrick"?pick([0xb6644a,0xa9705a,0xd2b48c,0x8a5a48]):pick([0xefece2,0xd9d2c4,0xb9b6ae,0xcfc3ad,0x8f9698]),0.04));
   if(!rf||rf===1){ bs.get(wall).add(boxMetric(L+0.1,0.9,W+0.1,2,2),M4(x,y+H-0.3,z,1,1,1,ry),linCol(wall==="storeBrick"?0xc9b79a:0xe4e0d6,0.04)); bs.get("corr").add(tpl("box"),M4(x,y+H+0.55,z,L-0.5,0.1,W-0.5,ry),linCol(0xa9aba6,0.04)); }   // 平らな屋根と低い縁
   if(o.det&&!o.shop){ const m=Math.min(8,Math.floor(L/4)); for(let i=0;i<m;i++){ const [wx,wz]=Lf(-L/2+L*(i+0.5)/m,-W/2-.05); retailFront(bs,wx,y+.8,wz,ry,2.2,1.5,16+i%3); } } }
  const rc=pick([0xc4c7c6,0xb7b9b4,0xd9d6c8,0x8d3b2a]);
  if(wall!=="corr"&&(!rf||rf===1)){}
  else if(rf===1){ flat(0xa9aba6,0.1); bs.get("corr").add(boxMetric(L+0.3,0.7,W+0.3,1,1),M4(x,y+H-0.2,z,1,1,1,ry),linCol(0xd9d6c8,0.04)); }   // 平らな屋根 + 低い縁 (パラペット)
  else if(rf===4) skil(rc,0.4);
  else bs.get("corr").add(tpl(rf===3?"hiproof":"gable"),M4(x,y+H,z,W+0.4,Math.min(1.8,W*0.07),L+0.4,ry+Math.PI/2),linCol(rc,0.04),6);
  if(!o.det) return;
  if(o.shop){   // 通り沿いの店: ガラスの前面・看板・歩道の上のひさし
   const n=Math.max(1,Math.round(L/9)), bw=L/n;
   for(let i=0;i<n;i++){ const lx=-L/2+bw*(i+0.5), [fx,fz]=Lf(lx,-W/2-0.04);
    retailFront(bs,fx,y,fz,ry,bw-.3,Math.min(4,H),[0,1,2,3,4,5,6,7,9,10,11][(sd+i*3)%11]);
    bs.get("solid").add(streetPart("trim"),M4(fx-sin*.02,y+H-.18,fz-cos*.02,bw,.18,.25,ry),linCol(pick([0xc0392b,0x1f5f9b,0xe5b324,0x2e7d4f,0xf0f0f0,0x333333]))); }
   const [vx,vz]=Lf(0,-W/2-1.5); bs.get("corr").add(tpl("box"),M4(vx,y+3.1,vz,L,0.1,3,ry,0.05,0),linCol(pick([0xd9d6c8,0x9aa39b,0x8d3b2a]),0.04));
   for(let i=0;i<=n*2;i++){ const [px,pz]=Lf(-L/2+i*L/(n*2),-W/2-2.8); bs.get("solid").add(streetPart("post"),M4(px,y,pz,0.12,3.05,0.12,ry),linCol(0x2e3a35)); }
  } else {   // 巻き上げの戸
   const [dx,dz]=Lf(r()*L*0.4-L*0.2,-W/2-0.05); bs.get("solid").add(tpl("box"),M4(dx,y,dz,Math.min(5,L*0.3),Math.min(4.4,H-0.5),0.1,ry),linCol(0x55595c)); }
  return; }
 // 家
 const adl=o.reg==="adl", st=o.city? r() : 0;   // Adelaide の市内: レンガのほか、ブルーストーン・砂岩・白い塗り壁の家
 const stone=st>0.55, wc= stone? pick([0xe9e2d0,0xf0ede4,0xcdb48c,0xb9ab92,0x9a9a98,0xd9cdb6]) : adl? pick([0xb6644a,0xc98a62,0xd8c3a0,0x9a5640,0xc4b59a]) : pick([0xe6dccb,0xd8cbb2,0xc9d2c8,0xe2d4bd,0xf1eee4,0xdfe8e2]);
 const tb=o.town? r() : 1, cp=o.town&&!o.town.lawn, tw=tb<(cp?.2:.42)? "storeBrick" : tb<.75? "renderWall" : null;   // 途中の町: レンガ・塗り壁・板張り。Coober Pedy は砂岩と土の色
 const twc=tw&&pick(cp?[0xc99a72,0xb98560,0xd8b48c,0xcaa27c,0xe0cdb0]:tw==="storeBrick"?[0xb6644a,0xa9705a,0xc99c74,0xd2b48c,0x9a5a46]:[0xd9b98a,0xcfa883,0xe6d6b4,0xb9c0ae,0xc8866a,0xa9b7bb]);
 if(tw) bs.get(tw).add(boxMetric(L,H+0.6,W,2,2),M4(x,y0,z,1,1,1,ry),linCol(twc,0.04));
 else if(!stone&&!adl&&typeof PV!=="undefined"&&PV.on()) bs.get("board").add(boxMetric(L,H+0.6,W,2,2),M4(x,y0,z,1,1,1,ry),linCol(wc,0.04));   // 画質「PV」: 板張りの壁の絵
 else bs.get(stone?"renderWall":adl?"brick":"solid").add(adl?boxMetric(L,H+0.6,W,2,2):tpl("box"),adl?M4(x,y0,z,1,1,1,ry):M4(x,y0,z,L,H+0.6,W,ry),linCol(wc,0.04));
 const tile=adl&&r()<(o.city?0.42:0.5), ov=o.reg==="out"?1.6:0.6;
 const hc=tile? pick(o.city?[0xa64b2c,0x9a5a40,0x7d5444,0x6b5f58,0x8f6a52]:[0xa64b2c,0x8f3e24,0xb35a34]) : o.city? pick([0xb7b9b4,0xa9aba6,0xc4c7c6,0x8b9094,0x6c7a83,0x4d5154,0x8a4a3a,0x8f8878]) : pick([0xb7b9b4,0xa9aba6,0x8d3b2a,0x55635a,0x4d4f48,0xd9d6c8,0x6c7a83]);
 if(rf===1) flat(hc,ov*0.5); else if(rf===4) skil(hc,ov);
 else bs.get(tile?"tile":"corr").add(tpl(rf===2?"gable":"hiproof"),M4(x,y+H,z,W+ov,Math.min(2.4,W*(o.reg==="dwn"?0.12:0.22)),L+ov,ry+Math.PI/2),linCol(hc,0.05),4);
 if(!o.det) return;
 const nw=Math.max(1,Math.min(4,Math.floor(L/4.5)));
 for(let i=0;i<nw;i++){ const lx=-L/2+L*(i+0.5)/nw; if(nw>1&&Math.abs(lx)<0.9) continue; const [wx,wz]=Lf(lx,-W/2-0.05);
  retailFront(bs,wx,y+.82,wz,ry,1.66,1.36,16+i%3); }
 PR._detail(bs,Lf,ry,x,y,z,L,W,H,L+ov,W+ov,{doorX:nw>1?0:L*0.3});
 if(o.reg==="out"&&r()<0.4){ const [tx,tz]=Lf(L/2+1.8,W/2-1.2); PR.tank(bs,tx,y,tz,0.9); }
},
shed(bs,x,y,z,ry){ // 工業団地の倉庫
 const w=rndr(18,34), d=rndr(20,40), h=rndr(5.5,8);
 const wc=rndPick([0xd9d6c8,0x9aa39b,0xb7b9b4,0x6f7d6e,0xe4e2d5]);
 bs.get("corr").add(boxMetric(w,h,d,1,1),M4(x,y,z,1,1,1,ry),linCol(wc,0.04));
 bs.get("corr").add(tpl("gable"),M4(x,y+h,z,d+0.6,rndr(1.2,2.0),w+0.6,ry+Math.PI/2),linCol(0xc4c7c6,0.04),6);
 const cos=Math.cos(ry),sin=Math.sin(ry);
 bs.get("solid").add(tpl("box"),M4(x-sin*(d/2+0.05),y,z-cos*(d/2+0.05),5,4.6,0.1,ry),linCol(0x55595c));
 bs.get("solid").add(tpl("box"),M4(x-sin*(d/2+0.08),y+h-1.6,z-cos*(d/2+0.08),w*0.5,1.1,0.1,ry),linCol(rndPick([0x1f5f9b,0xc0392b,0xf0f0f0])));
},
roadhouse(bs,x,y,z,ry,road=null){
 const closed=road&&road.closed;
 // -Z が道路。給油所と店舗は同じ舗装面を基準とし、基礎を地中まで延ばす。
 const cos=Math.cos(ry),sin=Math.sin(ry), high=GFX.key()==="high", solid=bs.get("solid");
 const L=(u,v)=>[x+u*cos+v*sin,z-u*sin+v*cos];
 const box=(u,h,v,w,b,d,col,shape="box",tilt=0)=>{
  const [px,pz]=L(u,v);
  solid.add(shape==="post"?streetPart(shape):tpl(shape),M4(px,y+h,pz,w,b,d,ry,tilt),linCol(col));
 };
 const shade=(u,v,w,d)=>{
  const [px,pz]=L(u,v);
  contactPatch(bs,px,y,pz,w,d,ry);
 };
 const trim=closed?0x5d6561:0x9f3626, chalk=0xe2dfcf;
 // キャノピー。下端の水切りと影の帯を分け、柱は給油機の後ろに立てる。
 box(0,4.63,-6,17,.5,9.4,chalk);
 box(0,4.68,-6,17.08,.23,9.48,trim,"post");
 box(0,4.58,-6,16.94,.06,9.34,0x46443f);
 shade(0,-6,11,6);
 if(high) for(const u of [-8.25,-2.75,2.75,8.25]){
  shade(u,-6,1.37,3.2);
  shade(u+.23,-5.31,.81,1.48);
 }
 for(const u of [-5.5,0,5.5]){
  box(u,0,-6,1.16,.15,3.34,0xa49e92);
  if(high) for(const side of [-1,1]) box(u,.004,-6+side*2.12,1.16,.009,.105,0xdcc797);
  box(u,.15,-5.22,.34,4.44,.34,0xb7b6ad,"post");
  box(u,.15,-6.48,.75,.88,1.08,trim,"post");
  box(u,1.03,-6.48,.84,.84,1.16,chalk);
  box(u,1.87,-6.48,.9,.09,1.2,0x434741);
  for(const side of [-1,1]){
   const [px,pz]=L(u+side*.431,-6.48);
   retailFront(bs,px,y+1.04,pz,ry-side*Math.PI/2,1.14,.81,19);
   if(!high) continue;
   box(u,.15,-6+side*1.44,.135,.81,.135,0xe1a92a);
   box(u,.72,-6+side*1.44,.14,.12,.14,0x30312c,"post");
   // 斜めに下がるホースとその折り返し。柱と同じ静的バッチ。
   const tube=u+side*.455;
   box(tube,.39,-6.96,.044,1.16,.044,0x1c2020,"post",.12);
   box(tube,.39,-6.96,.044,.85,.044,0x1c2020,"post",.57);
  }
  if(high) for(const v of [-9,-3]) box(u,4.54,v,1.48,.046,.42,0xf7efd9);
 }
 // 波板の切妻、棟包み、日陰の深いベランダ。既存の店先の画像を 2 区画に割り当てる。
 const [sx,sz]=L(0,8);
 bs.get("corr").add(boxMetric(20,4.2,11,1.5,1.5),M4(sx,y,sz,1,1,1,ry),linCol(0xe5d9bc,.05));
 bs.get("corr").add(tpl("gable"),M4(sx,y+4.2,sz,12,1.52,21,ry+Math.PI/2),linCol(0xb3a89a),9);
 box(0,5.63,8,21.15,.13,.21,trim);
 box(0,4.1,2,21,.17,.17,trim);
 box(0,3.17,.63,20.64,.14,3.9,0xada89b,"box",-.085);
 box(0,3.01,-1.32,20.72,.24,.12,trim);
 for(let i=-2;i<=2;i++) box(i*5,0,-1.19,.13,3.14,.13,0x42423c,"post");
 for(const side of [-1,1]){
  const [fx,fz]=L(side*4.34,2.44);
  if(closed) box(side*4.34,0,2.45,8.46,3.12,.11,0x696963);
  else retailFront(bs,fx,y,fz,ry,8.46,3.98,side>0?10:11);
  for(const v of [5.2,8.2]){
   const [wx,wz]=L(side*10.06,v);
   retailFront(bs,wx,y+1.1,wz,ry-side*Math.PI/2,1.87,1.52,17);
  }
  box(side*10.05,0,8,.13,.54,11,trim);
  box(side*10.05,0,2.55,.15,4.2,.15,chalk,"post");
 }
 shade(0,1.6,13,3.3);
 if(high&&!closed){
  shopFurniture(bs,L,ry,y,-6,.68,4);
  shopFurniture(bs,L,ry,y,1,.57,9);
  shopFurniture(bs,L,ry,y,8,.7,7);
 }
 for(let i=0;i<2;i++){
  const [cx,cz]=L(-13-i*3.6,3.9);
  PR.car(bs,cx,y,cz,ry,i===0);
 }
 for(let i=0;i<3;i++) box(-11.2-i*3.6,.004,3.8,.095,.009,5.65,0xe2d9bd);
 const [tx,tz]=L(13,10); PR.tank(bs,tx,y,tz,1.3);
 const [t2x,t2z]=L(16,6); PR.tank(bs,t2x,y,t2z,1.1);
 const [ax,az]=L(0,-.5);
 const paving=bs.get("pavement");
 const concrete=linCol(0x958373,.1);
 paving.add(boxMetric(40,1.2,31,5,5),M4(ax,y-1.2,az,1,1,1,ry),concrete);
 // 肩から入る通路。CS 会場では既存の舗装を使う。
 if(road){
  const [px,pz]=L(0,-18.97);
  const face=tpl("stripe"),uv=face.uv.slice();
  for(let i=0;i<uv.length;i+=2){ uv[i]=uv[i]*5.4+1.3; uv[i+1]=uv[i+1]*1.2+6.2; }
  paving.add({p:face.p,n:face.n,uv},M4(px,y-.028,pz,27,.003,6,ry,-.009),concrete);
 }
},
car:parkedCar,
/* ---------- 人物 (簡易シルエット) ---------- */
person(bs,x,y,z,ry,shirt){
 const sin=Math.sin(ry),cos=Math.cos(ry);
 const pants=rndPick([0x2b2f3a,0x3d3a33,0x1f2933,0x6b5d4a]);
 for(const lx of [-0.1,0.1]) bs.get("solid").add(tpl("box"),M4(x+lx*cos,y,z-lx*sin,0.15,0.85,0.18,ry),linCol(pants));
 bs.get("solid").add(tpl("box"),M4(x,y+0.85,z,0.44,0.6,0.24,ry),linCol(shirt,0.06));
 for(const lx of [-0.27,0.27]) bs.get("solid").add(tpl("box"),M4(x+lx*cos,y+0.9,z-lx*sin,0.1,0.55,0.12,ry,(rnd()-0.5)*0.4,0),linCol(shirt,0.06));
 bs.get("solid").add(tpl("ico0"),M4(x,y+1.6,z,0.12,0.14,0.12),linCol(rndPick([0xe0b899,0xc68e6a,0x8d5a3b,0xf1d2b6])));
 if(rnd()<0.5) bs.get("solid").add(tpl("cyl8"),M4(x,y+1.7,z,0.14,0.05,0.14),linCol(shirt));
},
/* ---------- 汎用ソーラーカー (実在チームの意匠は使わない) 長さ方向=ローカルz ---------- */
solarCar(bs,x,y,z,ry,kind,col){
 const sin=Math.sin(ry),cos=Math.cos(ry);
 const L=(lx,lz)=>[x+lx*cos+lz*sin, z-lx*sin+lz*cos];
 const panel=0x0e1624, glass=0x1a2228;
 if(kind==="cat"){
  for(const lx of [-0.62,0.62]){ const [px,pz]=L(lx,0); bs.get("solid").add(tpl("ico1"),M4(px,y+0.55,pz,0.3,0.36,2.3,ry),linCol(col)); }
  bs.get("solid").add(tpl("box"),M4(x,y+0.86,z,1.75,0.05,4.6,ry),linCol(panel));
  bs.get("solid").add(tpl("box"),M4(x,y+0.85,z,1.8,0.04,4.65,ry),linCol(0xeeeeee));
  const [cx,cz]=L(-0.62,0.3); bs.get("glass").add(tpl("ico1"),M4(cx,y+1.02,cz,0.3,0.3,0.75,ry),linCol(glass));
 } else if(kind==="mono"){
  bs.get("solid").add(tpl("ico1"),M4(x,y+0.55,z,0.75,0.32,2.4,ry),linCol(col));
  bs.get("solid").add(tpl("box"),M4(x,y+0.8,z,1.7,0.04,4.4,ry),linCol(panel));
  const [cx,cz]=L(0,0.5); bs.get("glass").add(tpl("ico1"),M4(cx,y+0.95,cz,0.32,0.3,0.8,ry),linCol(glass));
 } else {
  bs.get("solid").add(tpl("ico1"),M4(x,y+0.62,z,0.88,0.45,2.25,ry),linCol(col));
  bs.get("solid").add(tpl("box"),M4(x,y+1.08,z,1.6,0.04,3.4,ry,0.03,0),linCol(panel));
  const [cx,cz]=L(0,0.9); bs.get("glass").add(tpl("box"),M4(cx,y+0.82,cz,1.5,0.35,1.2,ry,-0.4,0),linCol(glass));
 }
 for(const [lx,lz] of kind==="mono"?[[-0.55,1.5],[0.55,1.5],[0,-1.6]]:[[-0.62,1.5],[0.62,1.5],[-0.62,-1.5],[0.62,-1.5]]){
  const [wx,wz]=L(lx,lz); bs.get("solid").add(tpl("cyl12"),M4(wx,y+0.27,wz,0.27,0.08,0.27,ry,0,Math.PI/2),linCol(0x161616)); }
},
/* ---------- 道路付属物 ---------- */
cattleGrid(bs,L,R,grade){
 const solid=bs.get("solid"), x=(R-L)/2, w=R+L+.96, half=Susp.gridHalf, pitch=Susp.gridPitch;
 // 道路を切り抜かず、暗い底板と縦桁の上に横桟を載せる。進行方向は -Z。
 // Y だけを路面に合わせる。柱を鉛直に保ち、坂道でも標識の白帯と板を離さない。
 const box=(x,y,z,w,h,d,col)=>{
  const m=M4(x,y-grade*z,z,w,h,d);
  m.elements[9]=-grade*d;
  solid.add(tpl("box"),m,linCol(col));
 };
 box(x,-.045,0,w,.058,2*half,0x141315);
 for(let i=1;i<8;i++) box(x+w*(i/8-.5),.013,0,.055,.003,2*half,0x5a4840);
 const n=Math.floor(half/pitch);
 for(let i=-n;i<=n;i++){
  const z=i*pitch;
  solid.add(tpl("gridBar"),M4(x,.013-grade*z,z,w,1,1,0,Math.atan(grade)),linCol(i%3?0x979495:0x888583));
 }
 for(const sd of [-1,1]){
  box(x,-.04,sd*(half+.055),w,.067,.11,0x65574d);
  const edge=sd<0?-L:R, rail=edge+sd*.6;
  box(rail,-.15,0,.26,.32,3.44,0x9b8976);
  box(rail,.17,0,.26,.034,3.44,0xc9bba8);
  // 白い側柵と斜材。両端には車道側に向けて下がる白黒の障害物標。
  for(const z of [-half,0,half]) box(rail,.18,z,.085,1.04,.085,0xdfdcd2);
  for(const h of [.57,1.16]) box(rail,h,0,.078,.068,3.14,0xe6e1d5);
  for(const face of [-1,1]){
   const z=face*half, dy=.9-grade*z;
   solid.add(tpl("boxC"),M4(rail,.69-grade*z/2,z/2,.048,Math.hypot(dy,z),.048,0,Math.atan2(z,dy)),linCol(0xc3c0b6));
   box(rail,.27,z+face*.06,.28,1.04,.036,0x201f1c);
   for(let i=0;i<3;i++){
    solid.add(tpl(face*sd<0?"gridStripeL":"gridStripeR"),M4(rail,.46+i*.327-grade*(z+face*.082),z+face*.082,.28,.16,1,face<0?Math.PI:0),linCol(0xf5f1dd));
   }
  }
  // 道路を横切る柵の端柱までつなぐ
  for(const h of [.51,.98]) box(edge+sd*1.05,h,0,.92,.055,.055,0x766553);
 }
},
// 路肩だけの小物。全て既存のバッチへまとめ、当たり判定や走行の乱数には加えない。
vergeObject(bs,q,kind,u){
 const body=bs.get("solid"), ry=-q.h+(u-.5)*1.3, c=Math.cos(ry),s=Math.sin(ry);
 const part=(shape,x,y,z,w,h,d,color,angle=0,rx=0)=>body.add(tpl(shape),
  M4(q.x+x*c+z*s,q.y+y,q.z+z*c-x*s,w,h,d,ry+angle,rx),linCol(color));
 if(kind==="rubber"){
  for(let i=-3;i<=3;i++) part("boxC",i*i*.012,.031+.013*Math.cos(i),i*.15,.15,.043,.17,0x2b2724,i*.16,.09*Math.sin(i));
  part("boxC",.18,.021,.59,.064,.027,.25,0x373430,.53);
 }else if(kind==="box"){
  part("box",0,0,0,.34,.082,.49,0x987049);
  part("box",0,.08,0,.08,.009,.49,0xc8a275);
  part("boxC",.28,.032,.04,.20,.04,.37,0x806044,-.33,.1);
 }else{
  // 路外に横たわるカンガルー。血液・傷の表現は入れない。
  part("ico1",0,.145,0,.21,.18,.43,0x786146);
  part("ico1",.02,.105,-.45,.105,.097,.17,0x67523d);
  for(const sd of [-1,1]){
   part("ico0",.02+sd*.052,.13,-.61,.04,.035,.106,0x554837,-.36*sd);
   part("ico1",.10,.115,.18*sd+.12,.30,.105,.114,0x977659,.26*sd);
   part("ico0",.41,.044,.18*sd+.12,.19,.046,.05,0x564739,-.25);
  }
  part("ico1",-.075,.08,.55,.095,.08,.32,0x6a543d,-.21);
  part("ico0",-.22,.042,.97,.048,.04,.24,0x584634,-.4);
 }
 contactPatch(bs,q.x,q.y,q.z,.56,.96,ry);
},
guidePost(bs,x,y,z,ry,left,bn="solid"){
 const body=bs.get(bn), retro=bs.get(bn==="solidB"?"retroB":"retro");
 body.add(tpl("box"),M4(x,y-.09,z,.112,1.09,.036,ry),linCol(0xedece3));
 // 進行方向から左が赤、右が白。反対車線から見た裏面では色を入れ替える。
 for(const front of [true,false]){
  const angle=front?ry:ry+Math.PI, nx=Math.sin(angle),nz=Math.cos(angle);
  body.add(tpl("plane"),M4(x+nx*.019,y+.83,z+nz*.019,.107,.227,1,angle),linCol(0x212324));
  retro.add(tpl("plane"),M4(x+nx*.021,y+.83,z+nz*.021,.067,.144,1,angle),linCol(front===left?0xd11a1a:0xf6f6f6));
 }
},
fencePost(bs,x,y,z,ry,farm=false){
 const h=Math.abs(Math.sin(x*12.9898+z*78.233)*43758.5)%1, lean=(h-0.5)*0.08;
 if(farm&&h<.25){ bs.get("bark").add(tpl("box"),M4(x,y-.1,z,.18,1.46,.16,ry,lean*.6,0),linCol(0x817565,.15)); return; }
 if(h<0.25){ bs.get("bark").add(tpl("cyl5"),M4(x,y-.1,z,.07,1.4,.07,ry,lean,0),linCol(0x6a5a48,.15)); return; }
 bs.get("solid").add(tpl("starPicket"),M4(x,y-.08,z,1,1,1,ry,lean,0),linCol(0xffffff,.08));
 // 従来は 3 枚の羽根ごとに色を振っていた。後続の景観の乱数列を維持。
 for(let i=0;i<4;i++) rnd();
},
// 電柱の腕木の上の碍子 (3 個) と、腕木を支える斜めの金具
_insul(bs,x,y,z,ry,half){ const cx=Math.cos(ry+Math.PI/2), cz=-Math.sin(ry+Math.PI/2);
 for(const t of [-0.85,0,0.85]){ const px=x+cx*t*half, pz=z+cz*t*half; bs.get("solid").add(tpl("cyl8"),M4(px,y+0.06,pz,0.045,0.16,0.045),linCol(0x6e4a32)); bs.get("solid").add(tpl("cyl8"),M4(px,y+0.12,pz,0.07,0.035,0.07),linCol(0x6e4a32)); }
 for(const sd of [-1,1]) bs.get("solid").add(tpl("boxC"),M4(x+cx*sd*half*0.3,y-0.35,z+cz*sd*half*0.3,0.03,0.85,0.03,ry+Math.PI/2,0,-sd*0.75),linCol(0x6b6e70)); },
stobie(bs,x,y,z,ry){ // アデレード名物のストビーポール(鋼+コンクリート)
 bs.get("solid").add(tpl("trunk"),M4(x,y,z,0.22,10,0.14,ry),linCol(0x9d9b95,0.04));
 bs.get("solid").add(tpl("boxC"),M4(x,y+9.4,z,2.4,0.12,0.12,ry+Math.PI/2),linCol(0x6b6b6b));
 // コンクリートを挟む二本の鋼材。
 for(const sd of [-1,1]) bs.get("solid").add(tpl("box"),M4(x+.18*sd*Math.cos(ry),y,z-.18*sd*Math.sin(ry),.046,9.57,.21,ry),linCol(0x57565a));
 PR._insul(bs,x,y+9.46,z,ry,1.2);
 return y+9.5;
},
woodPole(bs,x,y,z,ry){
 bs.get("bark").add(tpl("cyl5"),M4(x,y,z,0.13,9.5,0.13,ry),linCol(0x5d4a38,0.1));
 bs.get("solid").add(tpl("boxC"),M4(x,y+9.0,z,2.0,0.12,0.12,ry+Math.PI/2),linCol(0x5d4a38));
 PR._insul(bs,x,y+9.06,z,ry,1.0);
 bs.get("solid").add(tpl("cyl8"),M4(x,y+9.5,z,0.14,0.04,0.14),linCol(0x6b6e70));   // 頭の金属キャップ
 return y+9.1;
},
highwayLight(bs,x,y,z,dx,dz,both){ // 幹線道路の背の高い灯柱 (both: 分離帯の両腕)
 contactPatch(bs,x,y,z,.7,.7); const B=bs.get("solid"), ry=Math.atan2(dx,dz);
 B.add(tpl("cyl8"),M4(x,y,z,0.11,11.6,0.11),linCol(0xa4a8ab));
 for(const k of both?[-1,1]:[1]){ B.add(tpl("boxC"),M4(x+dx*k*1.5,y+11.75,z+dz*k*1.5,0.08,0.08,3.1,ry),linCol(0xa4a8ab)); B.add(tpl("boxC"),M4(x+dx*k*3.1,y+11.75,z+dz*k*3.1,0.32,0.12,0.75,ry),linCol(0x5a5d60)); }
},
streetLight(bs,x,y,z,dx,dz){ // (dx,dz)=道路方向の単位ベクトル
 contactPatch(bs,x,y,z,.6,.6);
 bs.get("solid").add(tpl("cyl5"),M4(x,y,z,0.09,9,0.09),linCol(0x8a8d90));
 const ry=Math.atan2(dx,dz);
 bs.get("solid").add(tpl("boxC"),M4(x+dx*1.1,y+9,z+dz*1.1,0.08,0.08,2.2,ry),linCol(0x8a8d90));
 bs.get("solid").add(tpl("boxC"),M4(x+dx*2.2,y+8.9,z+dz*2.2,0.35,0.15,0.8,ry),linCol(0x5a5d60));
},
};
