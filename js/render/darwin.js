"use strict";
/* ============ Darwin のスタート地点のまわり (State Square) ============
 js/data/darwin-start.js の実際の区画・道・建物の輪郭・地面の高さから、広場・芝・林・崖・海と、目印の建物 4 棟を作る。
 座標: スタート (km 0) を原点に東 E・北 N [m] (方位は時計回り)。ゲームの世界へは回転と平行移動だけで写す。
 本線・交差点・歩道はこれまでどおり scenery.js が作る。ここは地面と、道から離れた所 */
const DarwinSq={
 KM:2.4,                              // この km まで、地面をこちらで作る
 BRG:-25.6*Math.PI/180,               // スタートの所の道の方位
 AXIS:-45.6*Math.PI/180,              // 広場・Mitchell Street の方位
 BEND:20, STUB:25,                    // スタートの手前で広場の向きから曲がる長さ・スタートより後ろの車道の長さ [m]
 PLAZA:{back:215, l:-9.6, r:4.2},     // れんが敷きの広場: スタートから後ろの長さ・軸からの横の範囲 [m]
 fr:null,
 on(){ return P.mode==="race"&&typeof DARWIN_START!=="undefined"&&Scenery.realBld(0); },
 /* スタートの後ろの道: d = スタートまでの残り [m] → 曲率 (null: 区間の外) */
 approach(d){ if(!this.on()||d<0) return null; return d<this.BEND? (this.BRG-this.AXIS)/this.BEND : 0; },
 clear(view){ const f=this.fr; if(!f) return; this.fr=null;
  if(f.grp){ view.scene.remove(f.grp); f.grp.traverse(o=>{ if(o.geometry) o.geometry.dispose(); }); if(typeof Collide!=="undefined") Collide.removeOwner(f.grp); }
  for(const t of f.tex) t.dispose(); for(const m of f.mats) m.dispose(); },
 /* 道の塊を作る前に呼ぶ。Darwin の中なら塊ごとの設定 {r0: 車道の始まりの s, wide: 道に沿う地面の帯の幅 m} を返す */
 sync(view,s0,s1){
  if(this.fr&&(this.fr.road!==view.road||!this.on())) this.clear(view);
  if(this.fr&&view.kmOfS(view.s)>this.KM+3) this.clear(view);
  const kA=view.kmOfS(s0), kB=view.kmOfS(s1); if(!this.on()||kA>=this.KM) return null;
  if(!this.fr){ this.frame(view); this.build(view); }
  const f=this.fr; let near=true; for(let s=s0;s<=s1;s+=20){ const q=view.roadPoint(s), [e,n]=this.toL(q.x,q.z); if(Math.max(Math.abs(e),Math.abs(n))>DARWIN_START.half-25) near=false; }
  return {r0:f.r0,wide:kB>this.KM-0.55? 1e4 : near? 3.6 : 26};
 },
 frame(view){
  const t=OsmRoute.townAt(0), s0=view.sOfKm(0), SEG=view.SEG, path=[]; let E=0,N=0;
  for(let d=SEG;d<=3200&&d/1000<=t.km1-t.km0;d+=SEG){ const b=this.BRG+OsmRoute.H(t,t.km0+d/1000)-OsmRoute.H(t,t.km0); E+=Math.sin(b)*SEG; N+=Math.cos(b)*SEG; path.push([E,N,b]); }
  let p, a=[0,0,this.BRG]; if(s0>=0) p=view.roadPoint(s0); else { p=view.roadPoint(0); a=path[clamp(Math.round(-s0/SEG)-1,0,path.length-1)]; }
  const th=p.h-a[2], c=Math.cos(th), sn=Math.sin(th);
  this.fr={road:view.road,c,sn,x:p.x-(a[0]*c+a[1]*sn),z:p.z-(a[0]*sn-a[1]*c),y:p.y,th,s0,corner:[[0,0],...path.slice(0,24)],r0:Math.ceil((s0-this.STUB)/SEG)*SEG,path:path.filter((_,i)=>i%6===0),tex:[],mats:[],grp:null};
  const D=DARWIN_START; if(!this.dem){ const b=atob(D.dem); this.dem=new Int8Array(b.length); for(let i=0;i<b.length;i++) this.dem[i]=b.charCodeAt(i)<<24>>24; }
 },
 toW(e,n){ const f=this.fr; return [f.x+e*f.c+n*f.sn, f.z+e*f.sn-n*f.c]; },
 toL(x,z){ const f=this.fr, a=x-f.x, b=z-f.z; return [a*f.c+b*f.sn, a*f.sn-b*f.c]; },
 owns(x,z){ if(!this.fr) return false; const [e,n]=this.toL(x,z), h=DARWIN_START.half; return Math.abs(e)<h&&Math.abs(n)<h; },
 /* 40 m 格子の標高をなめらかに (3 次 B スプライン。直線でつなぐと崖・岸が角ばる) */
 elev(e,n){ const D=DARWIN_START, w=D.n, u=clamp((e+D.farHalf)/D.step,0,w-1.001), v=clamp((D.farHalf-n)/D.step,0,w-1.001), i=Math.floor(u), j=Math.floor(v), a=u-i, b=v-j, g=this.dem;
  const B=(t)=>[(1-t)**3/6,(3*t*t*t-6*t*t+4)/6,(-3*t*t*t+3*t*t+3*t+1)/6,t*t*t/6], bu=B(a), bv=B(b), cl=x=>x<0?0:x>w-1?w-1:x; let y=0;
  for(let q=0;q<4;q++){ const k=cl(j+q-1)*w; let c=0; for(let m=0;m<4;m++) c+=g[k+cl(i+m-1)]*bu[m]; y+=c*bv[q]; } return y/2; },
 TOP:25, SEA:-23.5,                   // 台地の縁とみなす高さ [m]・海面 (道の高さから)
 /* 地面の形 (道の高さから): 台地は平ら、縁から下だけ実際の高さ。経路の近くは平ら */
 shape(e,n){
  let y=Math.min(0,this.elev(e,n)-this.TOP); if(y>-0.02) return 0;
  let d2=1e12; for(const p of this.fr.path){ const q=(p[0]-e)**2+(p[1]-n)**2; if(q<d2) d2=q; }
  const [a,l]=this.along(e,n); if(a<0&&a>-this.PLAZA.back-40) d2=Math.min(d2,l*l);
  const k=clamp((Math.sqrt(d2)-22)/70,0,1); return y*k*k*(3-2*k); },
 along(e,n){ const s=Math.sin(this.AXIS), c=Math.cos(this.AXIS); return [e*s+n*c, e*c-n*s]; },   // 広場の軸に沿った距離 (後ろが負)・横 (右が正)
 ofA(a,l){ const s=Math.sin(this.AXIS), c=Math.cos(this.AXIS); return [a*s+l*c, a*c-l*s]; },
 plaza(e,n){ const [a,l]=this.along(e,n), Z=this.PLAZA; return a<-this.STUB+2&&a>-Z.back&&l>Z.l&&l<Z.r; },
 GAP:-0.07,
 tight(view,s){ const f=this.fr; return !!f&&f.road===view.road&&s<f.s0+80; },   // 出発点の先の角 (半径 1.6 m の折れ) で、手前の右車線まで細くしない
 /* Mitchell Street と Bennett Street が一続きになる所の車道か (縁石・歩道を置かない) */
 streets(){ const f=this.fr; if(f.st) return f.st; const o=[];
  for(const l of DARWIN_START.line) if(l[0]===0&&l[1]>80) for(let i=2;i+3<l.length;i+=2){ const a=[l[i]/10,l[i+1]/10], b=[l[i+2]/10,l[i+3]/10], p=this.along(...a), q=this.along(...b), L=Math.hypot(b[0]-a[0],b[1]-a[1]);
   if(L<0.1||Math.min(p[0],q[0])>85||Math.max(p[0],q[0])<21||Math.min(p[1],q[1])>32||Math.max(p[1],q[1])<-22) continue; o.push([a,b,l[1]/20,Math.abs(q[0]-p[0])/L>0.35]); }
  return f.st=o; },
 open(x,z){ if(!this.fr) return false; const [e,n]=this.toL(x,z), [a,l]=this.along(e,n); if(a<8||a>90||Math.abs(l)>40) return false;
  const C=this.fr.corner; for(let i=1;i<C.length;i++){ const p=C[i-1], q=C[i], ex=q[0]-p[0], ey=q[1]-p[1], t=clamp(((e-p[0])*ex+(n-p[1])*ey)/(ex*ex+ey*ey),0,1); if(Math.hypot(p[0]+ex*t-e,p[1]+ey*t-n)<4.6) return true; }   // 角の先の車道に出る歩道の切れ端
  if(a<19) return false;
  return this.streets().some(([p,q,h,m])=>{ if(!m) return false; const ex=q[0]-p[0], ey=q[1]-p[1], t=clamp(((e-p[0])*ex+(n-p[1])*ey)/(ex*ex+ey*ey),0,1); return Math.hypot(p[0]+ex*t-e,p[1]+ey*t-n)<h; }); },
 /* 置く物・道に沿う地面の高さ (世界座標)。KM の手前 500 m で、この先の平らな地面へなだらかにつなぐ */
 rel(x,z,km=0){ const [e,n]=this.toL(x,z), k=clamp((this.KM-0.02-km)/0.5,0,1); return this.fr.y+(this.plaza(e,n)? 0 : this.GAP+0.02+(k>0?this.shape(e,n)*k*k*(3-2*k):0)); },
 // ---------- 地面の絵 ----------
 paint(px){
  const D=DARWIN_START, H=D.half, [cv,c]=_cv(px,px), k=px/(2*H); let sd=4711; const R=()=>((sd=(sd*16807)%2147483647)/2147483647);
  const X=v=>(v/10+H)*k, Y=v=>(H-v/10)*k;
  const trace=(a,i0)=>{ c.beginPath(); for(let i=i0;i<a.length;i+=2) i===i0? c.moveTo(X(a[i]),Y(a[i+1])) : c.lineTo(X(a[i]),Y(a[i+1])); };
  c.fillStyle="#6f6e69"; c.fillRect(0,0,px,px);                                   // 街区の舗装
  const spot=(n,cols,r0,r1,al)=>{ for(let i=0;i<n;i++){ c.globalAlpha=al*(0.4+0.6*R()); c.fillStyle=cols[Math.floor(R()*cols.length)]; c.beginPath(); c.arc(R()*px,R()*px,(r0+R()*(r1-r0))*k,0,7); c.fill(); } c.globalAlpha=1; };
  spot(900,["#6a6963","#918d82","#a29b8a","#5e5d5a"],2,9,0.35);
  const COL=["#53602f","#535f33","#34422a","#a68d66","#7f5a49","#85705a","#4d4d4d","#3f93a3"], SP=[["#5f6d36","#78744a","#43532a"],["#626c39","#7b7049","#434f2b"],["#283521","#4a5530","#5c4f38"],["#cbb083","#9d7f58"],null,["#77624c","#978471","#6b6864"],["#454545","#585856"],null];
  for(const a of D.area){ trace(a,1); c.closePath(); c.fillStyle=COL[a[0]]; c.fill();
   if(SP[a[0]]){ let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9; for(let i=1;i<a.length;i+=2){ x0=Math.min(x0,X(a[i])); x1=Math.max(x1,X(a[i])); y0=Math.min(y0,Y(a[i+1])); y1=Math.max(y1,Y(a[i+1])); }
    c.save(); c.clip(); const m=Math.min(1500,(x1-x0)*(y1-y0)/(k*k)/14); for(let i=0;i<m;i++){ c.globalAlpha=0.1+0.22*R(); c.fillStyle=SP[a[0]][Math.floor(R()*SP[a[0]].length)]; c.beginPath(); c.ellipse(x0+R()*(x1-x0),y0+R()*(y1-y0),(0.6+R()*3.4)*k,(0.5+R()*2)*k,R()*3,0,7); c.fill(); }
    c.restore(); c.globalAlpha=1; } }
  // 写真にある区画: 芝生の広場 (乾いた色)、議事堂の南の芝、最高裁の前の駐車場
  const quad=(a0,a1,l0,l1,col)=>{ const q=[[a0,l0],[a1,l0],[a1,l1],[a0,l1]].flatMap(([a,l])=>this.ofA(a,l).map(v=>v*10)); trace([0,...q],1); c.closePath(); c.fillStyle=col; c.fill(); };
  const speck=(a0,a1,l0,l1,cols,n,r)=>{ for(let i=0;i<n;i++){ const [e,nn]=this.ofA(a0+R()*(a1-a0),l0+R()*(l1-l0)); c.globalAlpha=0.12+0.2*R(); c.fillStyle=cols[Math.floor(R()*cols.length)]; c.beginPath(); c.arc(X(e*10),Y(nn*10),(0.4+R()*r)*k,0,7); c.fill(); } c.globalAlpha=1; };
  quad(-122,-54,18,74,"#6c6440"); speck(-121,-55,19,73,["#81744c","#5b6034","#745f42","#877a52"],700,2.6);
  quad(-150,-126,18,64,"#535352"); for(let l=20;l<63;l+=2.6) for(const [a0,a1] of [[-149,-144],[-134,-129]]) quad(a0,a1,l,l+0.14,"#d8d8d2");
  quad(-220,-154,-86,-12,"#4d5c2d"); speck(-219,-155,-85,-13,["#5c6b35","#425428","#696c40"],700,3);
  // 道: 縁石 → 路面 → 線
  c.lineJoin="round"; c.lineCap="butt"; const road=D.line.filter(l=>l[0]===0), str=(l,w,col,dash)=>{ trace(l,2); c.setLineDash(dash?dash.map(v=>v*k):[]); c.lineWidth=Math.max(0.6,w*k); c.strokeStyle=col; c.stroke(); };
  for(const l of road) if(l[1]>80) str(l,l[1]/10+5.6,"#8f8b82");                  // 歩道
  for(const l of D.line) if(l[0]===1) str(l,l[1]/10,"#958e82");
  for(const l of D.line) if(l[0]===2) str(l,l[1]/10,"#7f5a49");
  for(const l of road) if(l[1]>80) str(l,l[1]/10+0.5,"#aeaaa0");
  for(const l of road) str(l,l[1]/10,l[1]>80?"#444443":"#525250");
  if(!(typeof PVT!=="undefined"&&PV.on())) for(const l of road) if(l[1]>=85) str(l,0.14,"#e6e4da",[3,6]);   // 画質「PV」は線をメッシュで引く (js/render/pv-town.js)
  c.setLineDash([]);
  // 建物の足元の暗がり
  c.fillStyle="rgba(40,36,30,.5)"; for(const b of D.bld){ trace(b,3); c.closePath(); c.fill(); }
  return cv;
 },
 // ---------- 組み立て ----------
 build(view){
  const f=this.fr, D=DARWIN_START, hi=GFX.key()==="high", low=GFX.key()==="low", grp=f.grp=new THREE.Group(), bs=new BatchSet(), H=D.half;
  view.scene.add(grp); grp.userData.darwin=true; const an=Math.min(8,view.renderer.capabilities.getMaxAnisotropy?view.renderer.capabilities.getMaxAnisotropy():1);
  const mesh=(half,cell,skip,y0,mat,uvHalf)=>{ const n=Math.round(2*half/cell)+1, p=new Float32Array(n*n*3), uv=new Float32Array(n*n*2), ix=[];
   for(let j=0;j<n;j++) for(let i=0;i<n;i++){ const e=-half+i*cell, nn=half-j*cell, k=j*n+i, [x,z]=this.toW(e,nn); p[k*3]=x; p[k*3+1]=f.y+y0+this.shape(e,nn); p[k*3+2]=z; uv[k*2]=(e+uvHalf)/(2*uvHalf); uv[k*2+1]=(nn+uvHalf)/(2*uvHalf); }
   for(let j=0;j<n-1;j++) for(let i=0;i<n-1;i++){ const e=-half+(i+0.5)*cell, nn=half-(j+0.5)*cell; if(skip&&Math.abs(e)<skip&&Math.abs(nn)<skip) continue; const a=j*n+i; ix.push(a,a+n,a+1,a+1,a+n,a+n+1); }
   const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(p,3)); g.setAttribute("uv",new THREE.BufferAttribute(uv,2)); g.setIndex(ix); g.computeVertexNormals();
   const m=new THREE.Mesh(g,mat); m.receiveShadow=true; m.matrixAutoUpdate=false; grp.add(m); return m; };
  // 近くで見ても絵がぼけないよう、世界座標の細かいむらを掛ける
  const grain=(mat,key)=>{ mat.customProgramCacheKey=()=>"darwin_"+key+(mat.map?1:0); mat.onBeforeCompile=sh=>{
   sh.vertexShader="varying vec3 vDw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvDw=position;");
   sh.fragmentShader=`varying vec3 vDw;
float dwH(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float dwN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(dwH(i),dwH(i+vec2(1,0)),f.x),mix(dwH(i+vec2(0,1)),dwH(i+vec2(1,1)),f.x),f.y); }
`+sh.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
 { float d=length(vViewPosition), a=dwN(vDw.xz*7.)*.5+dwN(vDw.xz*23.)*.5; float g=dwN(vDw.xz*1.3);
   diffuseColor.rgb*=1.+(a-.5)*.55*exp(-d*.022)+(g-.5)*.22*exp(-d*.006); }`); }; return mat; };
  const nt=_tex(this.paint(low?1024:typeof PV!=="undefined"&&PV.on()&&!GFX.lite?4096:hi?3072:2048)); nt.wrapS=nt.wrapT=THREE.ClampToEdgeWrapping; nt.anisotropy=an; f.tex.push(nt);
  const nm=grain(new THREE.MeshPhongMaterial({map:nt,shininess:4,specular:0x080808}),"near"); f.mats.push(nm); f.near=mesh(H,low?20:10,0,this.GAP,nm,H);
  const ft=this.farTex||(this.farTex=new THREE.TextureLoader().load("assets/darwin-far.jpg",()=>{ this.farOK=true; const g=this.fr; if(g&&g.fm){ g.fm.map=this.farTex; g.fm.color.setHex(0xb9b9b9); g.fm.needsUpdate=true; } }));   // 遠くの色は 1 度だけ読み、道を作り直しても使い回す。読めるまでは単色
  ft.encoding=nt.encoding; ft.anisotropy=an;
  const fm=f.fm=this.land(new THREE.MeshPhongMaterial({map:this.farOK?ft:null,shininess:4,specular:0x080808,color:this.farOK?0xb9b9b9:0x4b4a3a}),!hi); f.mats.push(fm); f.far=mesh(D.farHalf,low?40:20,H-1,-0.55,fm,D.farHalf);
  { const p=f.far.geometry.attributes.position, d=new Float32Array(p.count); for(let i=0;i<p.count;i++){ const [e,n]=this.toL(p.getX(i),p.getZ(i)); let m=1e9; for(const q of f.path){ const v=(q[0]-e)**2+(q[1]-n)**2; if(v<m) m=v; } d[i]=Math.min(200,Math.sqrt(m)); } f.far.geometry.setAttribute("aPd",new THREE.BufferAttribute(d,1)); }   // 経路までの距離
  if(typeof PVT!=="undefined"&&PV.on()) PVT.darwin(this,grp,nm);
  this.sea(grp,ft); this.square(view,bs); this.buildings(view,bs,grp); this.port(bs); this.trees(view,bs,hi,low);
  bs.toGroup(grp);
 },
 /* 遠くの地面: 衛星写真 (1 画素 6 m) は草・林・土・舗装・砂の見分けと大まかな明るさだけに使い、質感は繰り返しの細かい絵と模様で出す */
 land(mat,low){
  const L=this._landTex||(this._landTex=["ground-dry","ground-laterite","concrete_pavement"].map(n=>{ const t=new THREE.TextureLoader().load("assets/tex/"+n+".jpg"); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.encoding=THREE.sRGBEncoding; t.anisotropy=4; return t; }));
  mat.customProgramCacheKey=()=>"darwin_land"+(mat.map?1:0)+(low?"l":"");
  mat.onBeforeCompile=sh=>{ L.forEach((t,i)=>{ sh.uniforms["uL"+i]={value:t}; });
   sh.vertexShader="varying vec3 vDw; attribute float aPd; varying float vPd;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvDw=position; vPd=aPd;");
   sh.fragmentShader=`varying vec3 vDw; varying float vPd; uniform sampler2D uL0,uL1,uL2;
float dwH(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
float dwN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(dwH(i),dwH(i+vec2(1,0)),f.x),mix(dwH(i+vec2(0,1)),dwH(i+vec2(1,1)),f.x),f.y); }
vec3 dwL(vec3 c){ return c*c*(c*.305306+.682171)+c*.012523; }
`+sh.fragmentShader.replace("#include <map_fragment>",mat.map?`
 { vec2 w=vDw.xz; float n1=dwN(w*.09), n2=dwN(w*.33+7.), n3=${low?"n2":"dwN(w*1.1+3.)"};
   vec2 jit=${low?"(vec2(n1,n2)-.5)*14.":"(vec2(n1,dwN(w*.09+41.))-.5)*14.+(vec2(n2,dwN(w*.33+19.))-.5)*7."};   // 境目を不規則に (画素の四角・にじみを隠す)
   vec3 s=texture2D(map,vUv+jit/${(2*DARWIN_START.farHalf).toFixed(1)}).rgb;
   float lum=dot(s,vec3(.3,.59,.11)), sat=max(s.r,max(s.g,s.b))-min(s.r,min(s.g,s.b)), e=(n2-.5)*.1+(n3-.5)*.05;
   float pave=smoothstep(.5,.6,lum+e)*(1.-smoothstep(.1,.2,sat)), sand=smoothstep(.16,.26,s.r-s.b+e)*smoothstep(.42,.52,lum), wood=1.-smoothstep(.27,.37,lum+e), soil=smoothstep(.055,.12,s.r-s.g+e)*(1.-wood);
   ${low?"float g0=dot(dwL(texture2D(uL0,w*.17).rgb),vec3(.333)), g1=g0*.4, g2=g0;":`vec3 d0=mix(texture2D(uL0,w*.17).rgb,texture2D(uL0,w.yx*.041+.3).rgb,.45), d1=mix(texture2D(uL1,w*.15).rgb,texture2D(uL1,w.yx*.037).rgb,.45), d2=texture2D(uL2,w*.12).rgb;
   float g0=dot(dwL(d0),vec3(.333)), g1=dot(dwL(d1),vec3(.333)), g2=dot(dwL(d2),vec3(.333));`}   // 軽量画質は絵を 1 枚だけ読む
   vec3 grass=mix(dwL(vec3(.38,.45,.21)),dwL(vec3(.45,.48,.23)),smoothstep(.3,.75,n1*.6+n2*.4))*(.45+g0*uM.x);
   vec3 trees=mix(dwL(vec3(.20,.27,.13)),dwL(vec3(.33,.40,.19)),smoothstep(.25,.8,n2*.55+n3*.45))*(.6+g0*uM.x*.7);
   vec3 earth=dwL(vec3(.55,.42,.32))*(.45+g1*uM.y), road=dwL(vec3(.55,.54,.52))*(.5+g2*uM.z), beach=dwL(vec3(.74,.63,.46))*(.6+g1*uM.y*.6);
   vec3 c=mix(grass,trees,wood); c=mix(c,earth,soil*.75); c=mix(c,road,pave); c=mix(c,beach,sand); c=mix(grass*.95,c,smoothstep(24.,75.,vPd+(n2-.5)*26.));   // 道沿いの草地の帯になじませる
   diffuseColor.rgb=c*(.82+.36*clamp(lum*1.6,0.,1.))*uM.w; }`:"#include <map_fragment>");
   sh.uniforms.uM={value:new THREE.Vector4(3,7.5,3,1)};   // 絵の平均の明るさで割る
   sh.fragmentShader="uniform vec4 uM;\n"+sh.fragmentShader; };
  return mat; },
 sea(grp,ft){
  const f=this.fr, F=DARWIN_START.farHalf, low=GFX.key()==="low", g=new THREE.PlaneGeometry(9000,9000,1,1);
  const BN=low?129:257, bd=new Uint8Array(BN*BN*4); for(let j=0;j<BN;j++) for(let i=0;i<BN;i++){ const y=this.shape(-F+2*F*(i+.5)/BN,-F+2*F*(j+.5)/BN)-0.6, k=(j*BN+i)*4; bd[k]=bd[k+1]=bd[k+2]=clamp(255+(y-this.SEA)*255/25,0,255); bd[k+3]=255; }   // 海の底の高さ (海面から。25 m 下まで)
  const bt=new THREE.DataTexture(bd,BN,BN,THREE.RGBAFormat); bt.magFilter=bt.minFilter=THREE.LinearFilter; bt.needsUpdate=true; f.tex.push(bt);
  const mat=new THREE.ShaderMaterial({fog:true,uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uMap:{value:null},uBed:{value:null},uT:WindU.uTime||{value:0},uO:{value:new THREE.Vector4(f.x,f.z,f.c,f.sn)},uSun:{value:new THREE.Vector3(0,1,0)},uL:{value:new THREE.Color(1,1,1)},uSky:{value:new THREE.Color(.5,.65,.8)}}]),
   vertexShader:`varying vec3 vP; #include <fog_pars_vertex>
   void main(){ vec4 w=modelMatrix*vec4(position,1.); vP=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
   #include <fog_vertex>
   }`.replace("vP; #include","vP;\n#include"),
   fragmentShader:`uniform sampler2D uMap,uBed; uniform float uT; uniform vec4 uO; uniform vec3 uSun,uL,uSky; varying vec3 vP;
   #include <fog_pars_fragment>
   float hs(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x); }
   vec3 ns(vec2 p){ vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),d=6.*f*(1.-f); float a=hs(i),b=hs(i+vec2(1,0)),c=hs(i+vec2(0,1)),e=hs(i+vec2(1,1)),k=a-b-c+e;   // 値と傾き
     return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y, d*(vec2(b-a,c-a)+k*u.yx)); }
   vec2 wave(vec2 p,float t,float d){ vec2 g=vec2(0.); mat2 m=mat2(.8,.6,-.6,.8); float f=.16,a=.5; vec2 q=p+vec2(p.y*.35,0.);   // 向きの違う不規則な波を重ねる。遠い所の細かい波は消す (ちらつき・縞の防止)
     for(int i=0;i<${low?2:5};i++){ float w=exp(-d*f*.012); g+=ns(q*f+t*vec2(.35,.22)*(1.+float(i)*.35)).yz*a*w; q=m*q; t=-t; f*=2.03; a*=.72; } return g; }
   void main(){
    vec2 q=vP.xz-uO.xy; vec2 l=vec2(q.x*uO.z+q.y*uO.w,q.x*uO.w-q.y*uO.z);
    float d=length(cameraPosition-vP); vec2 g=wave(vP.xz,uT,d); float big=ns(vP.xz*.011).x;
    vec2 uv=clamp(l/${(2*F).toFixed(1)}+.5+${low?"(big-.5)*.005":"(vec2(big,ns(vP.zx*.023).x)-.5)*.006"},.004,.996); vec3 s=${low?"texture2D(uMap,uv).rgb":"(texture2D(uMap,uv).rgb*2.+texture2D(uMap,uv+vec2(.004,.002)).rgb+texture2D(uMap,uv-vec2(.003,.004)).rgb)*.25"}; s=s*s;
    float dep=(1.-texture2D(uBed,l/${(2*F).toFixed(1)}+.5).r)*${"25."};   // 水の深さの目安 [m] (岸 0)
    float sand=smoothstep(.02,.16,s.r-s.b)*smoothstep(9.,1.,dep);
    vec3 deep=vec3(.0,.085,.078), mid=vec3(.012,.21,.165), shoal=vec3(.36,.29,.17);
    float lum=clamp((s.g-.06)*5.,0.,1.); vec3 c=mix(mix(deep,mid,lum),shoal,sand*.55); c=mix(vec3(.10,.30,.23),c,smoothstep(0.,3.2,dep)); c*=.92+.16*big;
    vec3 v=normalize(cameraPosition-vP), n=normalize(vec3(-g.x*.16,1.,-g.y*.16));
    float fr=.02+.6*pow(1.-max(dot(n,v),0.),5.);
    float sp=pow(max(dot(n,normalize(v+uSun)),0.),180.);
    ${low?"":`float edge=dep+ns(vP.xz*.35+uT*.2).x*.9-.45, foam=smoothstep(.75,.15,edge)*.7+smoothstep(.16,.0,abs(edge-1.1-.5*sin(uT*.5+big*20.)))*.35;   // 波打ち際
    foam*=smoothstep(.35,.7,ns(vP.xz*1.7+uT*.3).x*.6+ns(vP.xz*4.1-uT*.4).x*.4+.12)*exp(-d*.0012); c=mix(c,vec3(.75,.78,.74),clamp(foam,0.,1.)*.8);`}
    gl_FragColor=vec4(mix(c*(.25*uSky+uL),uSky,fr)+uL*sp*.35,1.);
    #include <tonemapping_fragment>
    #include <encodings_fragment>
    #include <fog_fragment>
   }`});
  mat.uniforms.uMap.value=ft; mat.uniforms.uBed.value=bt; if(WindU.uTime) mat.uniforms.uT=WindU.uTime;
  g.rotateX(-Math.PI/2); const m=new THREE.Mesh(g,mat); m.position.set(f.x,f.y+this.SEA,f.z); f.mats.push(mat); f.sea=m; grp.add(m);
  m.onBeforeRender=()=>{ const V=View, u=mat.uniforms, L=V.sunLight; if(L){ u.uSun.value.copy(L.position).sub(L.target.position).normalize(); u.uL.value.copy(L.color).multiplyScalar(L.intensity*0.55); }
   const h=V.scene.fog; if(h) u.uSky.value.copy(h.color); };
 },
 /* 三角形を世界座標で積む道具 (面の向きは nHint = 外側 [E,N,上] に合わせる) */
 tris(bs,mat,col,list){ if(!list.length) return; const f=this.fr, p=[], n=[], uv=[];
  for(const [A,B,C,nh,ua,ub,uc] of list){ const w=[A,B,C].map(v=>{ const [x,z]=this.toW(v[0],v[1]); return [x,f.y+v[2],z]; });
   const u=[w[1][0]-w[0][0],w[1][1]-w[0][1],w[1][2]-w[0][2]], v=[w[2][0]-w[0][0],w[2][1]-w[0][1],w[2][2]-w[0][2]]; let N=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]; const l=Math.hypot(...N)||1; N=N.map(q=>q/l);
   const hx=nh[0]*f.c+nh[1]*f.sn, hz=nh[0]*f.sn-nh[1]*f.c, flip=N[0]*hx+N[1]*nh[2]+N[2]*hz<0; if(flip) N=N.map(q=>-q);
   for(const i of flip?[0,2,1]:[0,1,2]){ p.push(...w[i]); n.push(...N); uv.push(...([ua,ub,uc][i]||[0,0])); } }
  bs.get(mat).add({p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(uv),c:null},M4(0,0,0,1,1,1),linCol(col)); },
 ccw(P0){ let a=0; for(let i=0;i<P0.length;i++){ const p=P0[i], q=P0[(i+1)%P0.length]; a+=p[0]*q[1]-q[0]*p[1]; } return a<0? P0.slice().reverse() : P0; },
 /* 輪郭 A (高さ ya) から輪郭 B (高さ yb) への側面。uv: "floor" = 階と窓の数に合わせる、数 = m/枚 */
 side(bs,mat,col,A,B,ya,yb,uv=3){ const t=[], n=A.length;
  for(let i=0;i<n;i++){ const j=(i+1)%n, a=A[i], b=A[j], c=B[j], d=B[i], L=Math.hypot(b[0]-a[0],b[1]-a[1]); if(L<0.05) continue; const nh=[b[1]-a[1],a[0]-b[0],0].map(v=>v/L);
   const u= uv==="floor"? Math.max(1,Math.round(L/3))*.5 : L/uv, v= uv==="floor"? Math.max(1,Math.round((yb-ya)/3.5))*.5 : Math.max(0.1,yb-ya)/uv, h=[nh[0],nh[1],(yb-ya)<0?0.2:0];
   t.push([[...a,ya],[...b,ya],[...c,yb],h,[0,0],[u,0],[u,v]],[[...a,ya],[...c,yb],[...d,yb],h,[0,0],[u,v],[0,v]]); }
  this.tris(bs,mat,col,t); },
 cap(bs,mat,col,A,y,down){ const v=A.map(p=>new THREE.Vector2(p[0],p[1])), F=THREE.ShapeUtils.triangulateShape(v,[]);
  this.tris(bs,mat,col,F.map(q=>{ const [a,b,c]=q.map(i=>A[i]); return [[...a,y],[...b,y],[...c,y],[0,0,down?-1:1],[a[0]/4,a[1]/4],[b[0]/4,b[1]/4],[c[0]/4,c[1]/4]]; })); },
 prism(bs,mat,col,A,ya,yb,roof,uv){ this.side(bs,mat,col,A,A,ya,yb,uv); if(roof!=null) this.cap(bs,"solid",roof,A,yb); },
 centre(A){ let x=0,y=0,a=0; for(let i=0;i<A.length;i++){ const p=A[i], q=A[(i+1)%A.length], k=p[0]*q[1]-q[0]*p[1]; a+=k; x+=(p[0]+q[0])*k; y+=(p[1]+q[1])*k; } return [x/(3*a),y/(3*a)]; },
 /* 中心 C・広場の軸に平行な長方形 (軸に沿う半分の長さ ha・横の半分の幅 hl) */
 rect(C,ha,hl){ return this.ccw([[ha,-hl],[ha,hl],[-ha,hl],[-ha,-hl]].map(([a,l])=>{ const [e,n]=this.ofA(a,l); return [C[0]+e,C[1]+n]; })); },
 box(bs,mat,col,C,a,l,y,da,dl,h){ const [e,n]=this.ofA(a,l); this.prism(bs,mat,col,this.rect([C[0]+e,C[1]+n],da/2,dl/2),y,y+h,col); },
 // ---------- 広場 ----------
 square(view,bs){
  const Z=this.PLAZA, A=(a0,a1,l0,l1)=>this.ccw([[a0,l0],[a1,l0],[a1,l1],[a0,l1]].map(([a,l])=>this.ofA(a,l)));
  const pave=(P0,col,y,sc)=>{ const F=THREE.ShapeUtils.triangulateShape(P0.map(p=>new THREE.Vector2(p[0],p[1])),[]); this.tris(bs,"pavement",col,F.map(q=>{ const v=q.map(i=>P0[i]); return [[...v[0],y],[...v[1],y],[...v[2],y],[0,0,1],...v.map(p=>this.along(p[0],p[1]).map(w=>w/sc))]; })); };
  const end=-this.STUB+1.5, S=A(-Z.back,end,Z.l,Z.r); pave(S,0x8f6552,-0.004,2.2); this.side(bs,"solid",0x9b9184,S,S,-1.2,-0.004);
  for(const l of [Z.l+0.5,-5.4,4.9-1.2]) pave(A(-Z.back,end,l-0.25,l+0.25),0xb3aa9a,0.004,1.5);            // 帯の縁取り
  for(let a=end-12;a>-Z.back;a-=12) pave(A(a-0.3,a+0.3,Z.l,Z.r),0xb3aa9a,0.003,1.5);
  // 中央の丸い模様 (写真の議事堂の正面)
  const C=this.ofA(-91,-2.7), ring=(r0,r1,col,y,n=48)=>{ const t=[]; for(let i=0;i<n;i++){ const a=i/n*6.2832,b=(i+1)/n*6.2832, p=(r,q)=>[C[0]+Math.cos(q)*r,C[1]+Math.sin(q)*r,y]; t.push([p(r0,a),p(r1,a),p(r1,b),[0,0,1]],[p(r0,a),p(r1,b),p(r0,b),[0,0,1]]); } this.tris(bs,"solid",col,t); };
  ring(0,6.6,0x7d5446,0.006); ring(6.0,6.6,0xb9b0a0,0.009); ring(3.4,3.9,0xb9b0a0,0.009); ring(0,1.3,0x6e4a3c,0.009);
  { const t=[]; for(let i=0;i<24;i++){ const a=i/24*6.2832, p=(r,q)=>[C[0]+Math.cos(q)*r,C[1]+Math.sin(q)*r,0.012]; t.push([p(3.9,a-0.02),p(6.0,a-0.02),p(6.0,a+0.02),[0,0,1]],[p(3.9,a-0.02),p(6.0,a+0.02),p(3.9,a+0.02),[0,0,1]]); } this.tris(bs,"solid",0xb9b0a0,t); }
  // Mitchell–Bennett の交差点の路面: 道の線ごとの帯と、つなぎ目の丸
  { const t=[], uv=(p)=>{ const [a,l]=this.along(...p); return [0.2+0.05*Math.sin(l*0.4),a/12]; };
   this.streets().forEach(([a,b,h],i)=>{ const L=Math.hypot(b[0]-a[0],b[1]-a[1]), nx=-(b[1]-a[1])/L*h, ny=(b[0]-a[0])/L*h, y=-0.03+(i%5)*0.002, P0=[[a[0]+nx,a[1]+ny],[b[0]+nx,b[1]+ny],[b[0]-nx,b[1]-ny],[a[0]-nx,a[1]-ny]], v=P0.map(p=>[...p,y]);
    t.push([v[0],v[1],v[2],[0,0,1],...[0,1,2].map(k=>uv(P0[k]))],[v[0],v[2],v[3],[0,0,1],...[0,2,3].map(k=>uv(P0[k]))]);
    for(const c of [a,b]) for(let k=0;k<12;k++){ const p=(q)=>[c[0]+Math.cos(q)*h,c[1]+Math.sin(q)*h], A=p(k/12*6.2832), B=p((k+1)/12*6.2832); t.push([[...c,y],[...A,y],[...B,y],[0,0,1],uv(c),uv(A),uv(B)]); } });
   this.tris(bs,"road_urban",0xffffff,t); }
  // 議事堂の側の旗竿の列
  const cols=[0xc8102e,0x1f4f9c,0xf4f4f0,0xe0801f,0x111111];
  for(let i=0;i<14;i++){ const [e,n]=this.ofA(-48-i*7,-11.6), [x,z]=this.toW(e,n), y=this.fr.y+this.GAP; bs.get("solid").add(tpl("cyl8"),M4(x,y,z,0.07,11,0.07),linCol(0xf2f2ee));
   this.tris(bs,"solidDS",cols[i%5],[[[e,n,10.6],[e+1.7,n+0.5,10.4],[e+1.7,n+0.5,9.3],[0,0,1]],[[e,n,10.6],[e+1.7,n+0.5,9.3],[e,n,9.4],[0,0,1]]]); }
  for(let i=0;i<9;i++){ const [e,n]=this.ofA(-40-i*20,7.4), [x,z]=this.toW(e,n); PR.streetLight(bs,x,this.fr.y+this.GAP,z,-this.fr.c,-this.fr.sn); }
 },
 // ---------- 港 (右手: Frances Bay の漁港・貨物の置き場、Stokes Hill・Fort Hill の桟橋、石油タンク) ----------
 port(bs){
  const D=DARWIN_START.port, f=this.fr, low=typeof GFX!=="undefined"&&GFX.key()==="low", Y=this.SEA, R=(i)=>{ const v=Math.sin(i*127.1+3.7)*43758.5453; return v-Math.floor(v); }; if(!D) return;
  const pts=(a,i)=>{ const o=[]; for(;i<a.length;i+=2) o.push([a[i],a[i+1]]); return o; }, add=(b,t,e,n,y,sx,sy,sz,brg,c)=>{ const [x,z]=this.toW(e,n); bs.get(b).add(tpl(t),M4(x,f.y+y,z,sx,sy,sz,-(brg+f.th)),linCol(c)); };
  // 向き brg (北から右へ) に長さ L の船: 0 漁船 1 小さなボート 2 はしけ・作業船
  const boat=(e,n,brg,L,kind,i)=>{ const s=Math.sin(brg), c=Math.cos(brg), w=L*(kind===2?.26:.3)/2, P0=[[-.5,-.8],[-.5,.8],[-.1,1],[.25,.85],[.5,0],[.25,-.85],[-.1,-1]].map(([a,b])=>[e+s*a*L+c*b*w,n+c*a*L-s*b*w]), A=this.ccw(P0), h=L*(kind===1?.1:.13);
   const at=(a)=>[e+s*a*L,n+c*a*L], hull=kind===1?0xf0f0ec:[0xf2f1ec,0x2c5a7c,0x9c3a2e,0xe8e6de,0x3d6b5a][Math.floor(R(i)*5)];
   this.side(bs,"solid",hull,A,A,Y-0.4,Y+h); this.cap(bs,"solid",kind===2?0x7d6f62:0xb9b4a6,A,Y+h-0.1);
   if(kind===1){ add("solid","box",...at(-.05),Y+h,w*1.2,L*.09,L*.3,brg,0xe2e6e8); return; }
   const q=at(kind===2?-.33:.12); add("solid","box",...q,Y+h,w*1.4,L*.13,L*.2,brg,0xf4f3ee); add("solid","box",...q,Y+h+L*.13,w*1.1,L*.08,L*.12,brg,0xe9ecec); add("solid","box",...q,Y+h+L*.145,w*1.12,L*.035,L*.125,brg,0x2a343a);
   add("solid","cyl5",...q,Y+h+L*.2,.1,L*.25,.1,brg,0xd8d8d2);
   if(kind===0) for(const sd of [-1,1]) add("solid","boxC",e+c*sd*w*1.5,n-s*sd*w*1.5,Y+h+L*.24,w*1.5,.12,.12,brg,0xc9c6bc); };   // えび漁船の張り出し棒
  let k=0;
  for(const a of D.pier){ const P0=pts(a,1), top=Y+4.2;
   if(a[0]===0){ const A=this.ccw(P0); this.side(bs,"solid",0x8f8a7f,A,A,top-1.1,top); this.cap(bs,"pavement",0xb4aea1,A,top);
    const C=this.centre(A); for(let i=0;i<A.length;i++){ const p=A[i], q=A[(i+1)%A.length], L=Math.hypot(q[0]-p[0],q[1]-p[1]), m=Math.floor(L/(low?24:12)); for(let j=0;j<=m;j++){ const t=(j+.5)/(m+1), e=p[0]+(q[0]-p[0])*t, n=p[1]+(q[1]-p[1])*t, d=Math.hypot(C[0]-e,C[1]-n)||1; add("solid","cyl5",e+(C[0]-e)/d*1.5,n+(C[1]-n)/d*1.5,Y-3,.45,6.2,.45,0,0x6d675e); } }
    continue; }
   const big=P0[0][1]>1000&&P0[0][1]<1310&&Math.hypot(P0[P0.length-1][0]-P0[0][0],P0[P0.length-1][1]-P0[0][1])>80;                  // The Duck Pond の 3 本
   for(let i=0;i+1<P0.length;i++){ const p=P0[i], q=P0[i+1], L=Math.hypot(q[0]-p[0],q[1]-p[1]), brg=Math.atan2(q[0]-p[0],q[1]-p[1]); if(L<.5) continue; add("solid","boxC",(p[0]+q[0])/2,(p[1]+q[1])/2,Y+1.6,big?3:1.8,.35,L,brg,0xa59d8f);
    if(!low) for(let d=4;d<L;d+=14) add("solid","cyl5",p[0]+(q[0]-p[0])*d/L,p[1]+(q[1]-p[1])*d/L,Y-2,.22,5,.22,0,0x6d675e);
    const rx=Math.cos(brg), ry=-Math.sin(brg);
    if(big) for(let d=8;d<L-4;d+=low?20:9.5) for(const sd of [-1,1]){ k++; if(R(k)<.15) continue; const Lb=16+R(k+50)*8, o=sd*(Lb/2+2.6); boat(p[0]+(q[0]-p[0])*d/L+rx*o,p[1]+(q[1]-p[1])*d/L+ry*o,brg+sd*Math.PI/2,Lb,0,k); }
    else if(P0[0][1]>1700&&L<30&&!low){ k++; if(R(k)<.8) boat((p[0]+q[0])/2+rx*3,(p[1]+q[1])/2+ry*3,brg,8+R(k+9)*4,1,k); } } }
  for(const a of D.quay){ const A=this.ccw(pts(a,0)), C=this.centre(A), B=A.map(p=>[C[0]+(p[0]-C[0])*1.02+Math.sign(p[0]-C[0])*3,C[1]+(p[1]-C[1])*1.02+Math.sign(p[1]-C[1])*3]); this.side(bs,"solid",0x6a6258,B,A,Y-2,Y+4.6); this.cap(bs,"pavement",0xa79f92,A,Y+4.6); }
  for(const [e,n,r] of D.tank){ const y=this.shape(e,n)+this.GAP, h=clamp(r*.8,4,13), c=R(e)<.75?0xf1f0ea:0xb98f78, [x,z]=this.toW(e,n); bs.get("solid").add(tpl("cyl12"),M4(x,f.y+y-1.5,z,r,h+1.5,r),linCol(c)); bs.get("solid").add(tpl("cyl12"),M4(x,f.y+y+h,z,r*1.02,.35,r*1.02),linCol(0xd9d8d2)); add("solid","box",e+r+.3,n,y,.5,h,.8,0,0x9a9c9c); }
  const CC=[0x2f5f9a,0xa8452f,0xc9782f,0x4d7a5a,0xe3e2dc,0x8a3040], bc=Math.PI/2-D.ang;
  D.cont.forEach(([e,n,lv,c],i)=>{ if(low&&i%2) return; const y=this.shape(e,n)+this.GAP; for(let j=0;j<lv;j++) for(const o of [-2.6,0,2.6]){ if(R(i*7+j*3+o)<.2) continue; const s=Math.cos(bc)*o, t=-Math.sin(bc)*o; add("corr","box",e+s,n+t,y-(j?0:.6)+j*2.6,2.44,2.59+(j?0:.6),12.2,bc,CC[(c+Math.floor(R(i+j*5+o)*2.2))%6]); } });
  boat(842,700,1.35,46,2,901); boat(900,762,1.35,30,2,902); boat(700,-404,2.1,40,2,903); boat(1010,380,.4,62,2,904); boat(1190,820,2.6,24,0,905); boat(1420,240,1.1,20,0,906);
 },
 // ---------- 建物 ----------
 buildings(view,bs,grp){
  const D=DARWIN_START, path=this.fr.path, own=typeof Collide!=="undefined"? Collide.owner : null; if(typeof Collide!=="undefined") Collide.owner=grp;
  D.bld.forEach((b,bi)=>{
   let A=[]; for(let i=3;i<b.length;i+=2) A.push([b[i]/10,b[i+1]/10]); A=this.ccw(A); const C=this.centre(A);
   let ar=0; for(let i=0;i<A.length;i++){ const p=A[i], q=A[(i+1)%A.length]; ar+=(p[0]*q[1]-q[0]*p[1])/2; }
   const rd=[...path,...Array.from({length:12},(_,i)=>this.ofA(-i*18,0))];
   if(rd.some(p=>A.some(q=>(p[0]-q[0])**2+(p[1]-q[1])**2<36))&&!b[0]) return;   // 本線にかかる物は置かない
   const y0=Math.min(...A.map(p=>this.shape(p[0],p[1])))+this.GAP-0.3, base=this.shape(C[0],C[1])+this.GAP, R=(i)=>{ const v=Math.sin(bi*37.7+i*91.3)*43758.5; return v-Math.floor(v); };
   if(b[0]===1) this.parliament(bs,C); else if(b[0]===2) this.court(bs,C); else if(b[0]===3) this.ntHouse(bs,A,C); else if(b[0]===4) this.cdc(bs,A,C);
   else {
    const h=b[1]>0? b[1]/10 : ar>1500? 12+R(1)*6 : ar>500? 7.5+R(1)*4 : 4;
    if(b[2]===1){ this.prism(bs,"solid",0xe9e6df,A,base+Math.max(2.8,h-0.4),base+Math.max(3.2,h),0xe9e6df); for(const p of A){ const [x,z]=this.toW(...p); bs.get("solid").add(tpl("box"),M4(x,this.fr.y+base,z,0.2,Math.max(2.8,h-0.4),0.2),linCol(0xd0d0cc)); } return; }
    const tall=h>9, wall=[0xf0eee8,0xe4e1d8,0xf6f4ef,0xd9dcdc,0xe9ddc8][Math.floor(R(2)*5)];
    this.side(bs,tall?(b[2]===2?"resi":"office"):ar>350?"office":"renderWall",wall,A,A,y0,base+h,tall||ar>350?"floor":2.5);
    this.cap(bs,"solid",[0xc9c9c4,0xb7b8b5,0xdad8d0,0xa9a6a0][Math.floor(R(3)*4)],A,base+h);
    this.side(bs,"solid",0xf2f0ea,A,A,base+h-0.35,base+h+0.7); this.side(bs,"solidDS",0xd8d6cf,A.slice().reverse(),A.slice().reverse(),base+h,base+h+0.7);
    if(ar>300) for(let i=0;i<Math.min(5,1+ar/600);i++) this.box(bs,"solid",[0xd5d6d4,0x9fa3a5][i%2],C,(R(5+i)-.5)*Math.sqrt(ar)*0.4,(R(15+i)-.5)*Math.sqrt(ar)*0.4,base+h,2+R(25+i)*4,2+R(35+i)*3,1.2+R(45+i)*1.4);
   }
   if(typeof Collide!=="undefined"&&b[0]===3){ A.forEach((p,i)=>{ const q=A[(i+1)%A.length], [ax,az]=this.toW(...p), [bx,bz]=this.toW(...q); Collide.seg(ax,az,bx,bz,0.2,"wall"); }); }   // 角が丸い建物: 外形どおり (囲む四角だと車線に掛かる)
   else if(typeof Collide!=="undefined"&&ar>40){ let a0=1e9,a1=-1e9,l0=1e9,l1=-1e9; for(const p of A){ const [a,l]=this.along(...p); a0=Math.min(a0,a);a1=Math.max(a1,a);l0=Math.min(l0,l);l1=Math.max(l1,l); }
    const m=this.ofA((a0+a1)/2,(l0+l1)/2), [x,z]=this.toW(...m), hd=this.AXIS+this.fr.th; Collide.box(x,z,hd-Math.PI/2+Math.PI/2,a1-a0,l1-l0); }
  });
  if(typeof Collide!=="undefined") Collide.owner=own;
 },
 /* 準州議事堂: 大きな白い屋根が張り出す四角い建物。深い格子の窓・外の柱・四隅の丸い柱・屋根の中央の一段高い四角 */
 parliament(bs,C){
  const y=this.GAP, W=0xf4f2ec, HA=50, HL=31.7, r=(i)=>this.rect(C,HA-i,HL-i), G=0x26313a;
  this.prism(bs,"solid",0xd9d4c8,r(3.5),y-6,y+1.1,0xd9d4c8);
  this.side(bs,"solid",G,r(8),r(8),y+1.1,y+17.5);
  this.side(bs,"solid",W,r(5),r(5),y+15.2,y+17.6); this.cap(bs,"solid",0xd8d6d0,r(5),y+15.2,true);
  this.side(bs,"solid",0xeceae4,r(5),r(0.3),y+17.6,y+20.6); this.side(bs,"solid",0xffffff,r(0),r(0),y+20.6,y+21.8); this.cap(bs,"solid",W,r(0),y+20.6,true);
  const IN=[24,18.5], q=(d)=>this.rect(C,IN[0]-d,IN[1]-d);
  this.side(bs,"solid",0xf4f4f0,r(0),q(0),y+21.8,y+23.6,1.5); this.side(bs,"solid",W,q(0),q(0),y+23.6,y+27); this.side(bs,"solid",0xffffff,q(-0.8),q(-0.8),y+27,y+27.7); this.cap(bs,"solid",W,q(-0.8),y+27,true);
  this.side(bs,"solid",0xf4f4f0,q(-0.8),q(16),y+27.7,y+29,1.5); this.cap(bs,"solid",0xe8e8e4,q(16),y+29);
  for(const i of [-1,0,1]) this.box(bs,"solid",0x2c3033,C,i*4.5+9,11,y+28,2.6,3,0.55);
  this.box(bs,"glass",0x44525c,C,9,-5,y+28.3,6,8,0.5);
  // 柱と格子の窓: 4 面
  for(const [ax,half,off] of [[0,HA-6,HL-5],[1,HL-6,HA-5]]){ const n=Math.round(half*2/6.4), w=half*2/n;
   for(const sd of [-1,1]) for(let i=0;i<=n;i++){ const u=-half+i*w, P=(du,o,yy,lu,lo,h,col)=> ax? this.box(bs,"solid",col,C,sd*o,u+du,yy,lo,lu,h) : this.box(bs,"solid",col,C,u+du,sd*o,yy,lu,lo,h);
    P(0,off,y+1.1,1,1.2,14.2,W); if(i===n) break;
    P(w/2,off-2.6,y+6.4,w,0.5,1.7,W); P(w/2,off-2.6,y+13.6,w,0.5,2,W);                                       // 階の間の壁
    for(let k=1;k<4;k++) P(w*k/4,off-2.6,y+8.1,0.28,0.4,5.5,W); for(let k=1;k<3;k++) P(w/2,off-2.6,y+8.1+k*1.83,w-1,0.35,0.28,W); } }
  for(const a of [-1,1]) for(const l of [-1,1]){ const [e,n]=this.ofA(a*(HA-7.5),l*(HL-7.5)), c=[]; for(let k=0;k<14;k++) c.push([C[0]+e+Math.cos(k/14*6.2832)*3.2,C[1]+n+Math.sin(k/14*6.2832)*3.2]); this.side(bs,"solid",W,c,c,y,y+18.5); }
 },
 /* 最高裁: 灰色の寄棟屋根と中央の三角屋根の天窓、軒下の青いガラスの帯、白い水平の窓 */
 court(bs,C){
  const y=this.GAP, HA=35, HL=34.4, r=(i)=>this.rect(C,HA-i,HL-i), W=0xf1efe8, b=(d)=>this.rect(C,d,d);
  this.side(bs,"solid",W,r(3),r(3),y-14,y+12.5);
  for(let k=0;k<3;k++){ this.side(bs,"solid",0x2b353c,r(2.95),r(2.95),y+1.4+k*3.9,y+3.5+k*3.9); this.side(bs,"solid",W,r(2.3),r(2.3),y+3.6+k*3.9,y+4.1+k*3.9); this.cap(bs,"solid",0xd8d6d0,r(2.3),y+3.6+k*3.9,true); this.cap(bs,"solid",W,r(2.3),y+4.1+k*3.9); }
  for(const [ax,H1,o] of [[0,HA-3,HL-2.8],[1,HL-3,HA-2.8]]) for(const sd of [-1,1]) for(let i=0;i<=14;i++){ const u=-H1+i*H1/7; ax? this.box(bs,"solid",W,C,sd*o,u,y,0.6,0.7,12.5) : this.box(bs,"solid",W,C,u,sd*o,y,0.7,0.6,12.5); }
  this.side(bs,"glass",0x5a6f80,r(1.2),r(4.2),y+12.5,y+17); this.cap(bs,"solid",W,r(1.2),y+12.5,true);
  this.side(bs,"solid",0xf6f6f2,r(0),r(0),y+17,y+17.7); this.cap(bs,"solid",W,r(0),y+17,true);
  this.side(bs,"corr",0xb4b7b6,r(0),b(11),y+17.7,y+22.4,1.2); this.cap(bs,"solid",0x6f7577,b(11),y+22.2);
  this.side(bs,"glass",0x8ea3ad,b(8.6),b(0.05),y+22.3,y+28.5);
  const lin=(p,q,yp,yq)=>{ const L=Math.hypot(q[0]-p[0],q[1]-p[1]), nx=(q[1]-p[1])/L*0.35, ny=-(q[0]-p[0])/L*0.35; this.tris(bs,"solid",0xfafaf6,[[[p[0]-nx,p[1]-ny,yp],[p[0]+nx,p[1]+ny,yp],[q[0]+nx,q[1]+ny,yq],[0,0,1]],[[p[0]-nx,p[1]-ny,yp],[q[0]+nx,q[1]+ny,yq],[q[0]-nx,q[1]-ny,yq],[0,0,1]]]); };
  const O=r(0), I=b(11); for(let i=0;i<4;i++){ let k=0,d=1e9; for(let j=0;j<4;j++){ const q=(I[j][0]-O[i][0])**2+(I[j][1]-O[i][1])**2; if(q<d){ d=q; k=j; } } lin(O[i],I[k],y+17.95,y+22.65); lin(I[i],I[(i+1)%4],y+22.6,y+22.6); }
  this.box(bs,"solid",0x8f9698,C,3,-21,y+19,10,8,2.6); for(const a of [-2.2,2.2]) for(const l of [-1.8,1.8]) this.box(bs,"solid",0x3a3f42,C,3+a,-21+l,y+21.6,2.6,2.4,0.4);
 },
 /* 各階の白い帯と暗い窓を重ねた高い建物 */
 bands(bs,A,C,y0,y1,fl,wall,band,ex=1.012){ const B=A.map(p=>[C[0]+(p[0]-C[0])*ex,C[1]+(p[1]-C[1])*ex]), n=Math.round((y1-y0)/fl), h=(y1-y0)/n;
  this.side(bs,"glass",wall,A,A,y0,y1); for(let i=0;i<=n;i++){ const y=y0+i*h-(i===n?h*0.42:0); this.side(bs,"solid",band,B,B,y,y+h*0.42); if(i%1===0){ this.cap(bs,"solid",band,B,y+h*0.42); this.cap(bs,"solid",band,B,y,true); } } },
 ntHouse(bs,A,C){ const y=this.GAP; this.side(bs,"solid",0xe9e7e0,A,A,y-1,y+4.5); this.bands(bs,A,C,y+4.5,y+45,3.1,0x34414a,0xf3f2ee,1.03); this.cap(bs,"solid",0xd9d7cf,A,y+45.6); this.side(bs,"solid",0xf3f2ee,A,A,y+44,y+46.4); this.box(bs,"solid",0xb9bab6,C,0,0,y+45.6,9,12,2.8); },
 cdc(bs,A,C0){ const y=this.GAP; this.side(bs,"office",0xd9d6cd,A,A,y-1,y+14,"floor"); this.cap(bs,"solid",0xbdbcb6,A,y+14); this.side(bs,"solid",0xe9e7e0,A,A,y+13.4,y+15);
  const C=[52,112], T=[], a=34.5, b=15.5, R=(a*a+b*b)/(2*b), th=Math.asin(a/R);                                  // 2 つの円弧に挟まれた木の葉の形
  for(const sd of [-1,1]) for(let i=0;i<12;i++){ const t=-th+2*th*i/12, l=R*Math.sin(t)*-sd, k=(R*Math.cos(t)-(R-b))*sd, [e,n]=this.ofA(k,l); T.push([C[0]+e,C[1]+n]); }
  const P0=this.ccw(T); this.bands(bs,P0,C,y+14,y+80,3.3,0x2e3840,0x9a9d9e,1.02); this.side(bs,"solid",0xe4e4e0,P0,P0,y+79,y+82.5); this.cap(bs,"solid",0xe9e9e5,P0,y+81.6);
  for(let i=-2;i<=2;i++) this.box(bs,"solid",0x1f2a3a,C,3,i*8,y+81.7,7,6,0.3); this.box(bs,"solid",0xc9cac7,C,-4,0,y+81.6,7,16,3); },
 // ---------- 木 ----------
 trees(view,bs,hi,low){
  const D=DARWIN_START, H=D.half, G=6, occ=new Set(), key=(e,n)=>Math.floor(e/G)+","+Math.floor(n/G);
  const mark=(e,n,r)=>{ for(let a=-r;a<=r;a+=G/2) for(let b=-r;b<=r;b+=G/2) occ.add(key(e+a,n+b)); };
  const inP=(A,i0,e,n)=>{ let c=false; for(let i=i0,j=A.length-2;i<A.length;j=i,i+=2){ const yi=A[i+1]/10,yj=A[j+1]/10; if((yi>n)!==(yj>n)&&e<(A[j]/10-A[i]/10)*(n-yi)/(yj-yi)+A[i]/10) c=!c; } return c; };
  for(const l of D.line) for(let i=2;i+3<l.length;i+=2){ const a=[l[i]/10,l[i+1]/10], b=[l[i+2]/10,l[i+3]/10], L=Math.hypot(b[0]-a[0],b[1]-a[1]); for(let d=0;d<=L;d+=3) mark(a[0]+(b[0]-a[0])*d/L,a[1]+(b[1]-a[1])*d/L,l[1]/20+(l[0]?0.3:1.6)); }
  for(const p of this.fr.path) mark(p[0],p[1],9);
  for(let a=4;a>-this.PLAZA.back;a-=4) for(const l of [-8,-3,2]) mark(...this.ofA(a,l),2);
  const blocked=(e,n,r=2)=>{ if(occ.has(key(e,n))) return true; for(const b of D.bld) if(inP(b,3,e,n)||inP(b,3,e+r,n)||inP(b,3,e-r,n)||inP(b,3,e,n+r)||inP(b,3,e,n-r)) return true; return false; };
  const put=(e,n,k,sc,force)=>{ if(Math.abs(e)>H||Math.abs(n)>H||(!force&&blocked(e,n))) return; const y=this.shape(e,n); if(y<this.SEA+2) return; const [x,z]=this.toW(e,n), d=Math.hypot(e-20,n);
   if(k==="palm") PR.palm(bs,x,this.fr.y+y+this.GAP,z,sc); else PR.tree(bs,x,this.fr.y+y+this.GAP-0.1,z,k,sc,d>110||!hi?1:0); };
  srand(20021);
  for(let i=0;i<D.tree.length;i+=2) put(D.tree[i]/10,D.tree[i+1]/10,i%6? "mango":"street",1.1);
  // 写真で見える大きな木 (軸に沿う距離・横・大きさ): Bennett Park、芝生の広場のまわり、議事堂の北と南
  for(const [a,l,s] of [[-6,20,1.5],[-20,17,1.4],[-32,24,1.5],[-30,38,1.6],[-44,20,1.4],[-46,34,1.5],[-46,50,1.5],[-34,56,1.4],[-20,58,1.3],[-52,62,1.4],[-70,80,1.3],[-88,79,1.3],[-104,82,1.4],[-124,70,1.2],[-128,12,1.1],[-28,-22,1.2],[-32,-36,1.3],[-24,-50,1.3],[-36,-60,1.2],[-14,-30,1.2],[-8,-46,1.3],[-160,-22,1.4],[-170,-34,1.3],[-164,-48,1.2]]) put(...this.ofA(a,l),"mango",s);
  for(let i=0;i<13;i++) for(const l of [-13.6,8.2]) put(...this.ofA(-44-i*13,l),"palm",0.85);
  const dens=low?0.35:hi?1:0.6;
  for(const a of D.area){ const w=a[0]===2? 38 : a[0]===1? 330 : 0; if(!w) continue; let x0=1e9,x1=-1e9,y0=1e9,y1=-1e9; for(let i=1;i<a.length;i+=2){ x0=Math.min(x0,a[i]/10); x1=Math.max(x1,a[i]/10); y0=Math.min(y0,a[i+1]/10); y1=Math.max(y1,a[i+1]/10); }
   const n=(x1-x0)*(y1-y0)/w*dens; for(let i=0;i<n;i++){ const e=rndr(x0,x1), nn=rndr(y0,y1), u=rnd(); if(inP(a,1,e,nn)) put(e,nn,u<0.62?"mango":u<0.9?"street":"palm",a[0]===2?1.25:1.2); } }
 }
};
