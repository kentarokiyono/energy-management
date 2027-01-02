const _WHITE=new THREE.Color(1,1,1);
"use strict";
/* キャノピーの窓 (実車の写真から): 前から横の前寄り (長さの約 2/3 まで) の、高さの 61 % までが透明。屋根と後ろ寄りは黒。
 同じ形を 2 回描く (材質 0 = 窓、材質 1 = 黒)。描く点ごとに、キャノピーの外枠 (前が -z) の中の位置で窓か黒かを決め、合わない方を描かない (境目がなめらか) */
function canopyMask(mat,bb,win,seal=false,probe=null){ const m=mat.clone(), lo=bb.min.clone(), hi=bb.max.clone();
 m.onBeforeCompile=(sh)=>{ sh.uniforms.uCanLo={value:lo}; sh.uniforms.uCanHi={value:hi};
  sh.vertexShader=sh.vertexShader.replace("#include <common>","#include <common>\nvarying vec3 vCanP;").replace("#include <begin_vertex>","#include <begin_vertex>\nvCanP=position;");
  sh.fragmentShader=sh.fragmentShader.replace("#include <common>","#include <common>\nvarying vec3 vCanP; uniform vec3 uCanLo; uniform vec3 uCanHi;").replace("void main() {",`void main() {
   float sealDistance=0.0;
   { float zN=(vCanP.z-uCanLo.z)/max(uCanHi.z-uCanLo.z,1e-4), hN=(vCanP.y-uCanLo.y)/max(uCanHi.y-uCanLo.y,1e-4);
     float top= zN<0.5? 0.61 : 0.61*max(0.0,1.0-(zN-0.5)/0.22); bool w=hN<top;   // 窓: 高さ 61 % まで (下の縁まで透明)。目線 10 cm 下げで、屋根の黒が見える広さを前と同じに
     sealDistance=(hN-top)*(uCanHi.y-uCanLo.y);
     if(w!=${win?"true":"false"}) discard; }`);
  if(mat.map&&seal) sh.fragmentShader=sh.fragmentShader.replace("#include <map_fragment>",`
   vec3 q=(vCanP-uCanLo)/max(uCanHi-uCanLo,vec3(1e-4));
   vec2 labelUV=vec2(q.z, q.y*.46+(vCanP.x<0. ? .52 : .02));
   // 垂直な後端では側面の絵を引き伸ばさず、左右の渦を後ろへ投影する。
   if(q.z>.985){
    vec2 back=vec2((abs(q.x-.5)-.22)*.44,(q.y-.35)*.61);
    labelUV=vec2(.888,vCanP.x<0. ? .686 : .186)+clamp(back,vec2(-.05,-.09),vec2(.05,.09));
   }
   vec4 coat=mapTexelToLinear(texture2D(map,labelUV));
   // 天頂付近の左右の境界で文字が引き伸ばされないようにする。
   diffuseColor.rgb*=mix(vec3(.003,.004,.007),coat.rgb,gl_FrontFacing?smoothstep(.015,.063,abs(vCanP.x)):0.);
   // 写真の青枠は屋根の前後2セル。局所座標を使い、充電時も曲面に密着させる。
   float pitch=${YATA_GRID.pitch};
   vec2 roof=abs((vCanP.zx-(uCanLo.zx+uCanHi.zx)*.5)/pitch);
   float aa=clamp(fwidth(roof.x)+fwidth(roof.y),.008,.18)*.5;
   float rim=max(roof.x-1.,roof.y-.5);
   float film=(1.-smoothstep(.016-aa,.016+aa,rim))*step(.72,q.y);
   vec2 cell=vec2(abs(roof.x-.5),roof.y);
   float edge=max(max(cell.x,cell.y)-.488,cell.x+cell.y-.92);
   float silicon=1.-smoothstep(-aa,aa,edge);
   float wire=min(abs(cell.x-.25),cell.x);
   float strip=1.-smoothstep(.004-aa,.004+aa,wire);
   vec3 pv=mix(vec3(.029,.039,.054),vec3(.006,.011,.024)+.008*strip,silicon);
   diffuseColor.rgb=mix(diffuseColor.rgb,pv,film);`)
   .replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
    #ifdef CLEARCOAT
     material.clearcoatRoughness=mix(material.clearcoatRoughness,mix(.24,.135,silicon),film);
    #endif`);
  // 外板の側だけに窓のゴムと細い縁を描く。運転席の視界、ガラスの開口は変えない。
  if(seal) sh.fragmentShader=sh.fragmentShader.replace("#include <color_fragment>",`
   #include <color_fragment>
   float gasket=1.0-smoothstep(.010,.014,sealDistance);
   float lip=1.0-smoothstep(.0005,.0025,abs(sealDistance-.010));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.010,.013,.016),gasket)+lip*vec3(.082,.09,.1);`)
   .replace("#include <roughnessmap_fragment>","#include <roughnessmap_fragment>\nroughnessFactor=mix(roughnessFactor,.76,gasket);");
  // ガラス外面の斜視時は透過率が下がる。周縁は接着層の青緑を少し残す。
  if(win&&m.isMeshPhysicalMaterial) sh.fragmentShader=sh.fragmentShader.replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
   float path=1.-abs(dot(normalize(vViewPosition),normal));
   float bead=1.-smoothstep(.002,.011,abs(sealDistance));
   diffuseColor.a=mix(diffuseColor.a,.985,clamp(pow(max(0.,path),3.)+.8*bead,0.,1.));
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.014,.032,.034),.68*bead);`);
  if(probe&&probe.map.value){
   const local=probe.shader(sh,"reflect(-normalize(vViewPosition),normal)");
   sh.fragmentShader=sh.fragmentShader.replace("#include <aomap_fragment>","#include <aomap_fragment>\n"+local);
  }
 };
 m.customProgramCacheKey=()=>"canwin"+(probe&&probe.map.value?"street":"")+(seal?2:win?1:0)+(mat.type||""); m.userData.canopyMask=win; return m; }
function canopyWindow(cm,marked=false,probe=null){ const g=cm&&cm.geometry; if(!g) return;
 g.computeBoundingBox(); const bb=g.boundingBox, n=g.index? g.index.count : g.attributes.position.count;
 g.clearGroups(); g.addGroup(0,n,0); g.addGroup(0,n,1);
 const M=Array.isArray(cm.material)? cm.material : [cm.material];
 const body=new THREE.MeshPhysicalMaterial({color:0x050607,roughness:.3,clearcoat:.7,clearcoatRoughness:.12,envMapIntensity:.35,side:THREE.DoubleSide});   // 黒い本体 (つや)
 if(marked){
  body.map=yataCanopyPaint(); body.color.setHex(0xffffff); body.envMapIntensity=probe ? 1.25 : .86; body.roughness=.21; body.clearcoatRoughness=.075;
  // スモーク窓の奥に内装をうっすら残す。全景の再描画が必要な transmission は使わない。
  Object.assign(M[0],{transmission:0,transparent:true,opacity:.76,depthWrite:false,roughness:.085,clearcoat:.94,envMapIntensity:probe ? 1.8 : 1.06});
  M[0].color.setHex(0x030609);
 }
 cm.material=[canopyMask(M[0],bb,true,false,probe),canopyMask(body,bb,false,marked||GFX.key()==="high",probe)];
 // 内側から (運転席視点): 窓はほぼ透明、黒い部分は見えない (写真と同じ視界)
 const smoke=new THREE.MeshBasicMaterial({color:0x0a0f16,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide}), dark=new THREE.MeshBasicMaterial({color:0x07080a,side:THREE.DoubleSide});
 cm.userData.extMat=cm.material; cm.userData.inMat=[canopyMask(smoke,bb,true),canopyMask(dark,bb,false)]; }
/* 前の場面の描画データ (形・材質・絵) を GPU から片付ける。場面を作り直すたびに呼ぶ (デモ映像のように何度も作り直すと、溜まって重くなる)。
 使い回している材質・形を片付けても、次に使うときに作り直されるので問題ない */
function disposeScene(sc,renderer){ if(!sc) return; const seen=new Set(); if(VR.rig&&VR.rig.parent===sc) sc.remove(VR.rig);   // VR の台は次の場面で使い続ける
 const tex=(t)=>{ if(t&&t.isTexture&&!t.pvKeep&&!seen.has(t)){ seen.add(t); t.dispose(); } };
 const mat=(m)=>{ if(!m||seen.has(m)) return; seen.add(m); for(const k in m) tex(m[k]); if(m.uniforms) for(const k in m.uniforms){ const u=m.uniforms[k]; if(u) tex(u.value); } m.dispose(); };
 sc.traverse(o=>{ if(o.geometry&&!seen.has(o.geometry)){ seen.add(o.geometry); o.geometry.dispose(); } if(o.material) (Array.isArray(o.material)?o.material:[o.material]).forEach(mat);
  if(o.isLight&&o.shadow&&o.shadow.map){ o.shadow.map.dispose(); o.shadow.map=null; } });
 tex(sc.environment); tex(sc.background); sc.environment=null;
 while(sc.children.length) sc.remove(sc.children[0]);
 if(renderer&&renderer.renderLists) renderer.renderLists.dispose(); }
// 影の奥行きは正規化される。1,800 m の範囲で -0.0006 は 1.08 m もずれ、低い車体が浮く。
function setNearShadowBias(shadow){
 const cam=shadow.camera;
 const texel=(cam.right-cam.left)/shadow.mapSize.x;
 shadow.bias=-0.4*texel/(cam.far-cam.near);
 shadow.normalBias=0.55*texel;
}
const View={
scene:null,camera:null,renderer:null,car:null,carBody:null,canopyMesh:null,
sun:null,sunLight:null,hemiLight:null,ground:null,
road:null, scenery:[], structures:[], lmPool:[], lmMap:new Map(),
roadTrains:[], escortLead:null, escortChase:null, leadLat:-2.4, leadLatT:-2.4, chaseLat:-2.4, latHist:[],
pitGroup:null, inPit:false, pitBlend:0,
fireGroup:null, fireOn:false, speedLines:[],
s:0, lateral:-2.4, cam:0, carSlope:0, upcomingGrade:0, redSignalKm:null,
SEG:2.5, EYE_DROP:0.10, eyeDrop(){ return VEH.active? this.EYE_DROP+0.02 : this.EYE_DROP; }, eyeBack(){ return VEH.active? 0.05 : 0; }, eyePitch(){ return 0; }, eyeFov(v){ return 70+clamp((v-55)/120,0,1)*8; },   /* eyePitch: 運転席の視線を下げる量 (傾き)。画質「PV」だけ (pv-cockpit.js) */   /* 実車の諸元: さらに 2 cm 低く・5 cm 後ろ (公開の車は縁が地平線にかかるので 10 cm 低くだけ) */ ROAD_W:5.0, SHOULDER:8.5, visOrigin:0, branches:[], junctions:[],
gen:{grade:0,targetGrade:0,gradeRemain:400,curv:0,targetCurv:0,curvRemain:600},
init(){
// 描画エンジンは最初の 1 回だけ作って使い回す (同じ canvas に作り直すと GL の状態がずれ、2 回目以降に車体が真っ白になる)
if(!this.renderer){ const canvas=document.getElementById("three-canvas");
 this.aa=!Post.want(); this.renderer=new THREE.WebGLRenderer({canvas,antialias:this.aa,powerPreference:GFX.ultra()?"high-performance":"default"});
 /* GPU のメモリ不足などで描画が途切れたとき (画面が真っ白・真っ黒になる): three.js が作り直すので、戻ったら解像度を一番下げ、影を切って続ける */
 if(!this.aa){ const gl=this.renderer.getContext(), ga=gl.getContextAttributes.bind(gl); gl.getContextAttributes=()=>Object.assign({},ga(),{antialias:true}); }   // VR の画面は、canvas の設定に関係なくふちを滑らかに
 canvas.addEventListener("webglcontextlost",e=>{ e.preventDefault(); this.ctxLost=(this.ctxLost||0)+1; },false);
 canvas.addEventListener("webglcontextrestored",()=>{ if(typeof Perf!=="undefined"){ Perf.lv=Math.max(Perf.lv,Perf.steps().length-1); Perf.good=0; Perf.apply(); }
  if(typeof Atmos!=="undefined"&&Atmos.canCut&&Atmos.canCut()) Atmos.setCut(Atmos.cut+1);
  if(typeof toast==="function") toast("描画が途切れたため、解像度を下げて再開しました","#f59e0b"); },false);
 }
this.renderer.setSize(innerWidth,innerHeight);
disposeScene(this.scene,this.renderer); if(typeof Test!=="undefined"&&Test.scene&&!Test.active){ disposeScene(Test.scene,this.renderer); Test.scene=null; }
this.scene=new THREE.Scene();
this.scene.background=null;
setupRenderQuality(this.renderer,this.scene); EnvLight.reset();
this.skyDome=makeSkyDome(GFX.cur().far*0.95); this.skyDome.frustumCulled=false; this.scene.add(this.skyDome);
if(typeof Atmos!=="undefined"){ Atmos.build(this); Spray.reset(); WetTrk.dispose(); CarWet.reset(); Steam.dispose(); WetRefl.dispose(); }   // 物理の空・雲・雲の影・しぶき (js/render/atmos.js)
this.camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,0.1,GFX.cur().far);
this.hemiLight=new THREE.HemisphereLight(0xbfe6ff,0x8a5a33,0.9);
this.scene.add(this.hemiLight);
this.sunLight=new THREE.DirectionalLight(0xfff3d6,1.2);
this.scene.add(this.sunLight);
this.renderer.shadowMap.enabled=true; Perf.reset(); SceneBudget.clear();
this.renderer.shadowMap.type=THREE.PCFSoftShadowMap;
{ const sz=GFX.cur().shadow||1024; this.sunLight.castShadow=GFX.cur().shadow>0; this.sunLight.shadow.mapSize.set(sz,sz); if(this.sunLight.shadow.map){ this.sunLight.shadow.map.dispose(); this.sunLight.shadow.map=null; } }
{ const e=GFX.ultra()?70:45; Object.assign(this.sunLight.shadow.camera,{left:-e,right:e,top:e,bottom:-e,near:800,far:2600}); this.sunLight.shadow.camera.updateProjectionMatrix(); }
setNearShadowBias(this.sunLight.shadow);
this.scene.add(this.sunLight.target);
// 遠くの影 (粗い 2 枚目): 強さ 0 の平行光源で影だけ作る。地面・景色 (Lambert) で近くの影の外側に使う (getShadowMask の差し替えは materials.js)。
// 重いので 12 フレームに 1 回だけ作り直す (前方へずらして範囲を取る)
this.farSun=null;
if(GFX.cur().shadow>0){ const f=new THREE.DirectionalLight(0xffffff,0), sz=GFX.key()==="mid"?1024:2048, e=GFX.key()==="mid"?220:320;
 f.castShadow=true; f.shadow.mapSize.set(sz,sz); Object.assign(f.shadow.camera,{left:-e,right:e,top:e,bottom:-e,near:600,far:2600}); f.shadow.camera.updateProjectionMatrix();
 f.shadow.bias=-0.0015; f.shadow.normalBias=0.4; f.shadow.autoUpdate=false; f.shadow.needsUpdate=true; this.scene.add(f); this.scene.add(f.target); this.farSun=f; this._fsN=99; }
this.sun=new THREE.Mesh(new THREE.SphereGeometry(22,16,16),
new THREE.MeshBasicMaterial({color:0xfff1b0}));
this.sun.visible=false; this.scene.add(this.sun);
const ground=new THREE.Mesh(new THREE.PlaneGeometry(9000,9000,16,16)   /* 細かく割る: 9 km の三角形 2 枚だと、画面の切り取りで奥行きの誤差が出て、30 cm 上の路面を覆う視点があった */,SceneMats.get("ground").mat);
{ const g=ground.geometry, n=g.attributes.position.count;
 g.setAttribute("color",new THREE.Float32BufferAttribute(new Float32Array(n*3),3));
 g.setAttribute("aVeg",new THREE.Float32BufferAttribute(new Float32Array(n*4),4));
 g.setAttribute("aMisc",new THREE.Float32BufferAttribute(new Float32Array(n*3),3)); }
ground.rotation.x=-Math.PI/2; ground.position.y=-0.35; ground.receiveShadow=false;
ground.renderOrder=1; this.ground=ground; this.scene.add(ground);   // 予備の地面は後に描く (隠れる所を塗らない)
this.buildCar();
Horizon.build(this.scene);
this.buildEscorts();
this.buildPit();
this.buildBay();
this.buildFire();
this.speedLines=[];
for(let i=0;i<12;i++){
  const mt=new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0,
    blending:THREE.AdditiveBlending,depthWrite:false});
  const pl=new THREE.Mesh(new THREE.PlaneGeometry(0.05,5+Math.random()*7),mt);
  pl.visible=false;pl.frustumCulled=false;this.scene.add(pl);this.speedLines.push(pl);
}
this.aiPool=[]; this.aiMeshes=new Map();   // 表示枠 10 台。車の形はチームごとに作って使い回す
for(let i=0;i<10;i++) this.aiPool.push({mesh:null,team:null,lead:null,chase:null});
this.relK=0;
this.roadTrains.length=0; if(typeof Traffic!=="undefined") Traffic.reset(this); if(typeof TeamCars!=="undefined") TeamCars.reset(); if(typeof Wildlife!=="undefined") Wildlife.reset(this); this.rollT=0; if(typeof Rain!=="undefined") Rain.reset();
this.lmMap.clear(); this.redSignalKm=null; this.inPit=false; this.pitBlend=0; this.fireOn=false;
this.resetRoad();
if(!this._resizeBound){ this._resizeBound=true;   // 1 回だけ (場面ごとに足すと溜まっていく)
addEventListener("resize",()=>{ if(!this.camera) return;
this.camera.aspect=innerWidth/innerHeight; this.camera.updateProjectionMatrix();
this.renderer.setSize(innerWidth,innerHeight);
}); }
},
/* ============ リプレイカメラ (中継のような視点。どの画質でも動く) ============
 道ばたの固定カメラ (低い三脚・高いクレーン) が車を追って首を振り、通り過ぎたら次のカメラへ。合間に、車に付けたカメラ・空からの追走を挟む */
REPLAY:["side","low","wheel","crane","heli","front"],
replayCam(dtR,vv,hCar){ const R=this.rp||(this.rp={i:-1,t:1e9}), car=this.car.position; R.t+=dtR;
 const pick=()=>{ R.i=(R.i+1)%this.REPLAY.length; R.kind=this.REPLAY[R.i]; R.t=0; R.sd= (R.i%2? 1 : -1);
  const ahead=clamp(vv*4.5,45,130), s=Math.min(this.s+ahead,this.road.builtS-20), rp=this.roadPoint(s), off= R.kind==="crane"? R.sd*((R.sd>0?rp.R:rp.L)+7) : R.sd*((R.sd>0?rp.R:rp.L)+3.2);
  const q=typeof Scenery!=="undefined"? Scenery.at(this,s,off) : rp; R.p=new THREE.Vector3(q.x,(q.y!=null?q.y:rp.y)+(R.kind==="crane"?6.5:R.kind==="low"?0.45:1.5),q.z); R.s=s; };
 if(R.i<0) pick();
 const fixed=R.kind==="side"||R.kind==="low"||R.kind==="crane";
 if(fixed? (this.s>R.s+Math.max(40,vv*2.5)||R.t>14||this.s<R.s-200) : R.t>(vv<1?6:7)) pick();
 const f=new THREE.Vector3(Math.sin(hCar),0,-Math.cos(hCar)), r=new THREE.Vector3(Math.cos(hCar),0,Math.sin(hCar)), look=car.clone(); look.y+=0.5;
 if(R.kind==="side"||R.kind==="low"||R.kind==="crane"){ const d=R.p.distanceTo(car), fov=clamp(2*Math.atan(4.2/Math.max(d,3))*180/Math.PI,7,48);   // 車が画面の半分ほどになるように寄る
  return {pos:R.p.clone(),look,fov}; }
 if(R.kind==="wheel"){ const p=car.clone().addScaledVector(r,R.sd*1.25).addScaledVector(f,-2.6); p.y+=0.32; return {pos:p,look:car.clone().addScaledVector(f,6).setY(car.y+0.35),fov:62}; }
 if(R.kind==="front"){ const p=car.clone().addScaledVector(f,7.5).addScaledVector(r,R.sd*1.6); p.y+=0.7; return {pos:p,look,fov:34}; }
 const a=R.t*0.12*R.sd, p=car.clone().addScaledVector(f,-26*Math.cos(a)).addScaledVector(r,26*Math.sin(a)+R.sd*6); p.y+=17; return {pos:p,look,fov:30}; },   // heli
// 一枚の影を車体の姿勢から路面座標へ戻す。傾斜は進行方向が道路とずれても同じ。
groundContact(car,road,y,heading,tip,rolled){
 const mesh=car.userData.contact;
 if(!mesh) return;
 mesh.visible=!rolled&&tip<.6;
 if(!mesh.visible) return;
 const inv=this._contactInv||(this._contactInv=new THREE.Quaternion());
 const e=this._contactEuler||(this._contactEuler=new THREE.Euler());
 const turn=this._contactTurn||(this._contactTurn=new THREE.Quaternion());
 inv.copy(car.quaternion).invert();
 mesh.position.set(0,y+.008-car.position.y,0).applyQuaternion(inv);
 mesh.quaternion.setFromEuler(e.set(Math.atan(road.g||0),-road.h,0,"YXZ"));
 turn.setFromEuler(e.set(-Math.PI/2,road.h-heading,0,"YXZ"));
 mesh.quaternion.multiply(turn).premultiply(inv);
 mesh.material.opacity=1-clamp(tip/.6,0,1);
},
buildCar(){
if(this.car){ const old=this.car, sc=this.scene; sc.remove(old); setTimeout(()=>{ if(this.scene===sc) Thrift.drop(old,sc); },0); }   // 新しい車ができた後で、前の車の形と絵を GPU から消す
if(typeof Crash!=="undefined") Crash.clear();
if(this.streetProbe) this.streetProbe.dispose();
this.streetProbe=P.shape==="wadai"&&GFX.key()==="high"&&P.mode==="race"&&GFX.pbr()&&!/[?&]noenv\b/.test(location.search)?new YataReflections():null;
const m=this.buildCarModelImpl(this.streetProbe);
this.car=m.group; this.carBody=m.body;
// 接地影は自車直下に移し、外板の揺れや衝突変形から切り離す。
if(this.car.userData.contact) this.car.add(this.car.userData.contact);
this.canopyMesh=m.canopy; if(typeof Cockpit!=="undefined") Cockpit.attachRearView(this);
this.scene.add(this.car);
},
/* 自車とは別の場面に置く車 (朝・夕方の話し合いなど)。作るときに運転席の部品 (ハンドル・液晶・バックビュー・スイッチ) の参照が
 その車に置き換わらないよう、前後で戻す (置き換わると、走行中のハンドル・液晶が止まり、パーキングブレーキなどが操作できなくなる) */
buildCarModelCopy(){ const K=["dashCanvas","dashTex","rearCam","rearFrame","rearMon","rearRT","rearScreen","yokeMesh","yokePivot","cockDeckY","cockE0","cockOpening","carDY"], sv={};
 for(const k of K) sv[k]=this[k]; const ck=typeof Cockpit!=="undefined"? Object.assign({},Cockpit) : null;
 try{ return this.buildCarModelImpl(); } finally{ for(const k of K) this[k]=sv[k]; if(ck) for(const k in ck) if(typeof ck[k]!=="function") Cockpit[k]=ck[k]; } },
buildCarModelImpl(probe=null){
const g=new THREE.Group();
const body=new THREE.Group();
const panelMat=new THREE.MeshPhongMaterial({color:0x0d1b2e,shininess:140,specular:0x5588cc});
const orangeMat=new THREE.MeshPhongMaterial({color:0xf97316,shininess:70});
const whiteMat=new THREE.MeshPhongMaterial({color:0xf3f4f6,shininess:50});
const canopyMat=new THREE.MeshPhongMaterial({color:0x0a1015,shininess:220,specular:0x99ccff});
const mkWheelFair=(x,z,mat)=>{
const w=new THREE.Mesh(new THREE.CylinderGeometry(0.26,0.26,0.09,18),
new THREE.MeshPhongMaterial({color:0x111418}));
w.rotation.z=Math.PI/2; w.position.set(x,0.26,z); g.add(w);
const f=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.36,0.8),mat||whiteMat);
f.position.set(x,0.40,z); body.add(f);
};
if(P.shape==="wadai"){
// YATA(61) — 車両諸元 (非公開ファイル) があれば実車の形
const SB=VEH.active?VEH.spec.body:(typeof YATA_PUBLIC_BODY!=="undefined"?YATA_PUBLIC_BODY:null);   // 実車の値が無い端末は公開用の形 (2 cm 単位に丸めた値)
const Y=buildYATA(SB,false,GFX.key()==="high"); this.cockOpening=Y.opening; g.userData.yMesh=Y.mesh? Y : null; g.userData.hatches=Y.group.userData.hatches||null;   // メンテナンスハッチ
body.add(Y.group); g.userData.contact=Y.shadow; g.userData.shell=Y.group;   // 外板 (衝突のへこみ・割れを付ける所)
if(Y.canopy) canopyWindow(Y.canopy,Y.marked,probe);
if(Y.marked&&GFX.pbr()) g.userData.weathering=yataWeathering(Y.group);
if(Y.marked&&Y.canopy) yataDeckReflection(Y.tilt.children[0],Y.canopy,probe);
g.userData.canopy=Y.canopy; g.userData.upperTilt=Y.tilt;
// 車輪 (諸元にある場合): [x, z(車体中心基準, 前方 -), 半径, 幅]
if(SB&&SB.wheels){ g.userData.wheels=[];
 for(const [x,z,r,w] of SB.wheels){ const wg=new THREE.Group(); wg.position.set(x,r,z); const wheel=this.mkWheel(r,w||0.1,x<0?-1:1); wg.add(wheel);
  if(Y.marked) wg.traverse(o=>{ if(o.isMesh) o.receiveShadow=true; });
  g.add(wg); g.userData.wheels.push({g:wg,r,front:z<0,contactMotion:wheel.userData.contactMotion,profile:wheel.userData.profile}); }
 // 実車の外形 (STL のタイヤの位置が分かるとき): 車輪を形のタイヤの位置へ (7 cm 上・前後) 置き、車全体を 7 cm 下げて接地させる
 const WF=Y.wheelFit; this.carDY=0;
 if(WF){ g.userData.wheels.forEach((w,i)=>{ w.dy=WF[i].dy; w.g.position.z=WF[i].z; w.g.position.y=w.r+w.dy; }); this.carDY=-WF[0].dy; }
 YataHatches.fit(g); }
// ---- コックピット内装(ドライバーカメラで体感) ----
const cock=new THREE.Group();
// カーボン調 (2x2 綾織) の質感: 濃いグレー〜黒
if(!View._carbonTex){ const cv=document.createElement("canvas"); cv.width=cv.height=128; const c=cv.getContext("2d");
 c.fillStyle="#0d0f12"; c.fillRect(0,0,128,128);
 for(let y=0;y<16;y++) for(let x=0;x<16;x++){ const on=((x+y)>>1)%2===0; const g=c.createLinearGradient(x*8,y*8,x*8+(on?8:0),y*8+(on?0:8));
  g.addColorStop(0,on?"#1d2126":"#121418"); g.addColorStop(1,on?"#121418":"#1d2126"); c.fillStyle=g; c.fillRect(x*8,y*8,8,8); }
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.repeat.set(6,6); t.encoding=THREE.sRGBEncoding; View._carbonTex=t; }
const carbon=new THREE.MeshStandardMaterial({color:0x9aa0a8,map:View._carbonTex,roughness:.45,metalness:.15,envMapIntensity:.4});
const E0=(VEH.active&&VEH.spec.eye)||[0,.84,-.45];
const deckY=SB&&SB.profiles? .68 : .62;
this.cockE0=E0; this.cockDeckY=deckY;   // 乗降手順 (crew.js) の配置基準
Cockpit.build(this,cock,E0,deckY,carbon);   // 内装は js/render/cockpit.js
if(typeof ChassisMesh!=="undefined"){ g.userData.chassis=ChassisMesh.build(this,body,SB,E0,carbon,g.userData.wheels);
 if(g.userData.yMesh&&YataMesh.section()){ const n=ChassisMesh.fit(g.userData.chassis,YataMesh.section()); if(n) console.info(`[chassis] 実車の外形に合わせて ${n} 個の部品を胴体の内側へ寄せた`); }
 if(g.userData.chassis){ const sec=g.userData.yMesh&&YataMesh.section(); ChassisMesh.fitRollbar(g.userData.chassis,g.userData.canopy,sec? sec.top : g.userData.chassis.top); } }   // 車内の構造 (前の足回り・上面の板・後部の板・バッテリー・ロールバー)
body.add(cock);
} else if(P.shape==="catamaran"){
for(const sx of [-0.72,0.72]){
const hull=new THREE.Mesh(new THREE.SphereGeometry(0.5,20,14),orangeMat);
hull.scale.set(0.55,0.5,4.4); hull.position.set(sx,0.42,0); body.add(hull);
}
const deck=new THREE.Mesh(new THREE.BoxGeometry(2.05,0.06,4.4),panelMat);
deck.position.set(0,0.66,0); body.add(deck);
const canopy=new THREE.Mesh(new THREE.SphereGeometry(0.34,16,12),canopyMat);
canopy.scale.set(0.9,0.75,1.7); canopy.position.set(-0.72,0.82,-0.3); body.add(canopy);
g.userData.canopy=canopy;
mkWheelFair(-0.72,1.35); mkWheelFair(0.72,1.35); mkWheelFair(-0.72,-1.45); mkWheelFair(0.72,-1.45);
} else {
const hull=new THREE.Mesh(new THREE.SphereGeometry(0.62,24,16),orangeMat);
hull.scale.set(1.3,0.62,3.6); hull.position.set(0,0.5,0.2); body.add(hull);
const deck=new THREE.Mesh(new THREE.BoxGeometry(1.5,0.05,3.4),panelMat);
deck.position.set(0,0.86,0.2); body.add(deck);
const canopy=new THREE.Mesh(new THREE.SphereGeometry(0.3,16,12),canopyMat);
canopy.scale.set(0.9,0.8,1.6); canopy.position.set(0,1.0,-0.5); body.add(canopy);
g.userData.canopy=canopy;
mkWheelFair(-0.62,1.2); mkWheelFair(0.62,1.2); mkWheelFair(0,-1.35);
}
const isW=P.shape==="wadai";
const LP=(isW&&VEH.active&&VEH.spec.lamps)||null;   // 灯火の位置 (諸元): [x, z, y]
const drlMat=new THREE.MeshBasicMaterial({color:0xffffff});
const PB=typeof YATA_PUBLIC_BODY!=="undefined"? YATA_PUBLIC_BODY : null, PUB=isW&&!LP&&!!(PB&&PB.profiles);   // 実車の値が無い端末は公開用の形に合わせて置く
const nose=PUB? -PB.L/2 : 0;
const drlPos=LP&&LP.head? LP.head : PUB? [[-0.27,nose+0.68],[0.27,nose+0.68]] : isW?[[-0.10,-2.28,0.32],[0.10,-2.28,0.32]]:[[-0.28,-2.10,0.52],[0.28,-2.10,0.52]];
const brakeMat=new THREE.MeshBasicMaterial({color:0x4a0505});
if(LP&&LP.stop){ for(const [x,z,y] of LP.stop){ const b2=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.035,0.04),brakeMat); b2.position.set(x,y,z);
  // ハイマウント (高い位置のもの) はキャノピー後端の表面に載せる
  const cn=g.userData.canopy;
  if(y>0.8&&cn&&g.userData.yMesh){ // 実車の形: キャノピー後端に埋め込んだ赤い点 (面に沿わせる)
   body.updateMatrixWorld(true); cn.geometry.computeBoundingBox(); const bb=cn.geometry.boundingBox, yc=bb.min.y+(bb.max.y-bb.min.y)*0.5;
   const rc=new THREE.Raycaster(new THREE.Vector3(x,yc,bb.max.z+1),new THREE.Vector3(0,0,-1)), h=rc.intersectObject(cn,false)[0];
   if(h){ const n=h.face.normal.clone(); if(n.z<0) n.negate(); const dot=new THREE.Mesh(new THREE.CircleGeometry(0.02,24),brakeMat), p=cn.worldToLocal(h.point.clone());
    dot.position.copy(p).addScaledVector(n,0.0012); dot.lookAt(p.clone().add(n)); cn.add(dot); continue; } }
  if(y>0.8&&cn){ body.updateMatrixWorld(true); cn.geometry.computeBoundingBox(); const bb=cn.geometry.boundingBox;
   const zz=bb.max.z-0.1, rc=new THREE.Raycaster(new THREE.Vector3(x,3,zz),new THREE.Vector3(0,-1,0)), h=rc.intersectObject(cn,false)[0];
   if(h){ b2.position.set(x,h.point.y+0.012,zz); const n=h.face.normal; b2.rotation.x=-Math.atan2(n.z,n.y); cn.add(b2); } }   // キャノピーと一緒に動く
  if(!b2.parent) body.add(b2); } }
else { const bl=new THREE.Mesh(new THREE.BoxGeometry(isW?0.22:0.7,isW?0.035:0.05,0.04),brakeMat);
bl.position.set(0,isW?0.50:0.53,isW?2.52:2.18);body.add(bl); } // アレイ直下の細いブレーキライト
g.userData.brakeMat=brakeMat;
g.userData.winkL=[];g.userData.winkR=[];
const winkPos=LP&&LP.wink? LP.wink : PUB? [[-0.47,nose+1.18],[0.47,nose+1.18],[-0.76,nose+1.64],[0.76,nose+1.64]] : isW?[[-0.60,-1.05],[0.60,-1.05],[-0.40,1.90],[0.40,1.90]]
  :[[-0.57,-1.05],[0.57,-1.05],[-0.94,1.95],[0.94,1.95]];
const hullMeshes=[]; if(isW&&(LP||PUB)&&g.userData.canopy){ body.updateMatrixWorld(true); body.traverse(m=>{ if(m.isMesh&&m!==g.userData.canopy&&m.geometry.type==="BufferGeometry"&&!(m.material&&m.material.colorWrite===false)) hullMeshes.push(m); }); }
/* 車体の上面に沿わせた薄いレンズ (前照灯・前のウインカー)。poly は上から見た形 [横, 前後] (前が -)。真上から当てて面の高さに合わせる */
const decal=(cx,cz,poly,mat,o)=>{ if(!hullMeshes.length) return null; o=o||{}; const lift=o.lift||0.003, rc=new THREE.Raycaster();
 const cast=(p,d)=>{ rc.set(p,d); return rc.intersectObjects(hullMeshes,false)[0]||null; };
 if(o.edge!=null){ // 上面の外の端 (面が横を向き始める所) を探し、そこから o.edge だけ内側に置く
  const sd=Math.sign(cx)||1, up=new THREE.Vector3(0,1,0).transformDirection(body.matrixWorld), dn0=up.clone().negate(); let ex=null;
  let obj=null; for(let x=o.edgeFrom? Math.abs(cx) : 0;x<1.2;x+=o.edgeFrom? 0.003 : 0.01){ const h=cast(body.localToWorld(new THREE.Vector3(sd*x,4,cz)),dn0); if(!h) break; if(!obj) obj=h.object; const nn=h.face.normal.clone().transformDirection(h.object.matrixWorld); if((h.object!==obj&&!(o.edgeFrom&&h.object.userData.upper&&obj.userData.upper))||Math.abs(nn.dot(up))<0.3) break; ex=x; }   // 同じ面 (ノーズ上面の黒) が続く所まで
  if(ex!=null) cx=sd*Math.max(Math.abs(cx),ex-o.edge); }
 if(o.fit){ // 形の全体が同じ上向きの面に載るまで、内側・後ろへずらす (角からはみ出して宙に浮かない)
  const up=new THREE.Vector3(0,1,0).transformDirection(body.matrixWorld), dnF=up.clone().negate(), sd=Math.sign(cx)||1;
  const onTop=(x,z,obj)=>{ const h=cast(body.localToWorld(new THREE.Vector3(x,4,z)),dnF); if(!h||(obj&&h.object!==obj&&!(h.object.userData.upper&&obj.userData.upper&&h.object.parent===obj.parent))) return null; return Math.abs(h.face.normal.clone().transformDirection(h.object.matrixWorld).dot(up))>0.6? h : null; };   // 面が裏向き (両面の材質) でも上向きの面と見る
  const fits=(x,z)=>{ const c=onTop(x,z); return !!c&&poly.every(([px,pz])=>onTop(x+px*1.04,z+pz*1.04,c.object)); };
  for(let k=0;k<25&&!fits(cx,cz);k++){ cx-=sd*0.006; cz+=0.006; }   // まず載る所まで内側・後ろへ
  for(let it=0;it<3;it++){ for(let j=0;j<80&&fits(cx+sd*0.003,cz);j++) cx+=sd*0.003; for(let j=0;j<80&&fits(cx,cz-0.003);j++) cz-=0.003; } }   // そこから外の端・前の端ぎりぎりまで寄せる
 const h0=cast(body.localToWorld(new THREE.Vector3(cx,4,cz)),new THREE.Vector3(0,-1,0).transformDirection(body.matrixWorld)); if(!h0) return null;
 const par=h0.object.userData.upper? h0.object : body;
 // 当たった所の面の向きに沿った平面に形を置き、面の向きの逆から当て直す (角の丸みの上でも面に沿う)
 const dn=new THREE.Vector3(0,-1,0).transformDirection(body.matrixWorld), n0=h0.face.normal.clone().transformDirection(h0.object.matrixWorld).normalize(); if(n0.dot(dn)>0) n0.negate();   /* 両面の材質で面が裏向きのときは、当てた側を表に */
 const fz=new THREE.Vector3(0,0,1).transformDirection(body.matrixWorld);
 const t2=fz.clone().addScaledVector(n0,-fz.dot(n0)).normalize(), t1=new THREE.Vector3().crossVectors(t2,n0).normalize();
 if(t1.dot(new THREE.Vector3(1,0,0).transformDirection(body.matrixWorld))<0) t1.negate();
 const E=[]; for(let i=0;i<poly.length;i++){ const a=poly[i], b=poly[(i+1)%poly.length]; for(let k=0;k<3;k++){ const t=k/3; E.push([a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]); } }
 const RG=[0,0.35,0.7,1], pos=[], tint=[], idx=[], n=E.length;
 const C=h0.point.clone().addScaledVector(n0,-0.35);   // 車体の内側の点。各点はそこへ向けて当てる (縁の丸みを回り込んでも欠けない)
 const put=(dx,dz,r)=>{ const o=h0.point.clone().addScaledVector(t1,dx*0.65/0.35).addScaledVector(t2,dz*0.65/0.35).addScaledVector(n0,0.3), h=cast(o,C.clone().sub(o).normalize());   // 内側の点へ向かって縮む分だけ外で広げる
  const pp=h0.point.clone().addScaledVector(t1,dx).addScaledVector(t2,dz); let w; if(h&&h.point.distanceTo(pp)<0.035){ const nn=h.face.normal.clone().transformDirection(h.object.matrixWorld); if(nn.dot(n0)<0) nn.negate(); w=h.point.clone().addScaledVector(nn,lift); }
  else w=pp.addScaledVector(n0,lift);   // 薄い縁の外に出た所: 下の胴体まで伸びないよう、面の向きの平面に置く
  // 既存の同心状の頂点でガラスの透け方を調整。縁に向けて反射が強くなる。
  if(mat.vertexColors){
   const edge=r*r, light=.18+.28*edge;
   tint.push(light,light+.07,light+.17,.38+.55*edge);
  }
  par.worldToLocal(w); pos.push(w.x,w.y,w.z); };
 put(0,0,0); for(let r=1;r<RG.length;r++) for(const [ex,ez] of E) put(ex*RG[r],ez*RG[r],RG[r]);
 for(let k=0;k<n;k++) idx.push(0,1+(k+1)%n,1+k);
 for(let r=1;r<RG.length-1;r++){ const a=1+(r-1)*n, b=1+r*n; for(let k=0;k<n;k++){ const k2=(k+1)%n; idx.push(a+k,a+k2,b+k2, a+k,b+k2,b+k); } }
 const geo=new THREE.BufferGeometry(); geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); geo.setIndex(idx); geo.computeVertexNormals();
 if(tint.length) geo.setAttribute("color",new THREE.Float32BufferAttribute(tint,4));
 const m=new THREE.Mesh(geo,mat); m.renderOrder=2; par.add(m); return m; };
// 従来の台形のまま、縁取りを透かして空を映す薄いガラス。透過用の再描画は不要。
const lensMat=new THREE.MeshStandardMaterial({
 color:0x7d8792,metalness:0,roughness:.075,envMapIntensity:1.35,
 vertexColors:true,transparent:true,opacity:.78,depthWrite:false,
 emissive:0xffffff,emissiveIntensity:.03,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3
});
const rimMat=new THREE.MeshStandardMaterial({color:0x15181c,roughness:0.5,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});   // レンズの縁取り
g.userData.headMat=lensMat;   // 前照灯のレンズ: モタコンが入っている間だけ光る (updateWinkers)
{ // 前照灯の光: 夜・極端に暗いときだけ前の路面を少し照らす (明るさは View の明るさの所で決める。光源の数は変えず強さだけ変える)
 const zN=Math.min(...drlPos.map(q=>q[1])), yN=drlPos[0][2]!=null? drlPos[0][2] : 0.5, sp=new THREE.SpotLight(0xfff0d8,0,55,0.42,0.65,1.0);
 sp.position.set(0,yN,zN); sp.target.position.set(0,0,zN-18); sp.castShadow=false; g.add(sp,sp.target); g.userData.headSpot=sp; }
for(const [sx,sz,sy] of drlPos){ const sd=Math.sign(sx)||1;
  const poly=[[-0.07*sd,-0.075],[0.02*sd,-0.075],[0.09*sd,0.075],[-0.07*sd,0.075]]; if(sd<0) poly.reverse();
  if(isW&&decal(sx,sz,poly.map(([x,z])=>[x*1.14,z*1.14]),rimMat,{lift:0.003,edge:0.04})){ decal(sx,sz,poly,lensMat,{lift:0.0045,edge:0.04}); continue; }   // 上面の外の端に寄せる (写真では黒とオレンジの境の角)
  const dl=new THREE.Mesh(new THREE.BoxGeometry(isW?0.09:0.20,isW?0.03:0.048,isW?0.22:0.05),drlMat); dl.position.set(sx,sy!=null?sy:0.5,sz); body.add(dl); }
for(const [wx,wz,wy] of winkPos){
  const wm=new THREE.MeshBasicMaterial({color:0x7a5512});
  // 前のウインカー (内寄り): パネル上面の外寄りに、角の丸い横長のレンズ
  if(isW&&Math.abs(wx)<0.6){ const sd=Math.sign(wx)||1, r=0.014, poly=[[-0.07*sd,-0.046],[0.06*sd,-0.06],[0.085*sd,-0.06+r],[0.08*sd,0.048],[-0.07*sd,0.06]]; if(sd<0) poly.reverse();   // パネル前端の角の丸みに載る、角の丸い台形のレンズ
   // 前照灯と同じ部品 (縁取り + レンズ、同じ色) を、パネル上面の外の端ぎりぎりに置く。点滅するときだけレンズが橙に光る
   const hp=[[-0.07*sd,-0.075],[0.02*sd,-0.075],[0.09*sd,0.075],[-0.07*sd,0.075]]; if(sd<0) hp.reverse();
   const lm=lensMat.clone(); lm.userData.lens=true;
   const rp=hp.map(([x,z])=>[x*sd>0? x+sd*0.002 : x*1.14,z*1.14]);   // 縁取り: 外の端の側は細く (レンズを端ぎりぎりに置く)
   if(decal(wx,wz,rp,rimMat,{lift:0.003,edge:0.094,edgeFrom:true})){ decal(wx,wz,hp,lm,{lift:0.0045,edge:0.094,edgeFrom:true}); (wx<0?g.userData.winkL:g.userData.winkR).push(lm); continue; } }
  const wk=new THREE.Mesh(new THREE.BoxGeometry(isW?0.05:0.10,0.045,0.32),wm);
  wk.position.set(wx,wy!=null?wy:(isW?0.50:0.55),wz);
  // 横のウインカー: 外側から車体へ向けて当て、側面に沿わせた薄いレンズにする
  if(hullMeshes.length){ const sd=Math.sign(wx)||1, rc=new THREE.Raycaster(body.localToWorld(new THREE.Vector3(sd*3,wk.position.y,wz)),new THREE.Vector3(-sd,0,0).transformDirection(body.matrixWorld));
   const h=rc.intersectObjects(hullMeshes,false)[0];
   if(h){ wk.geometry.dispose(); wk.geometry=new THREE.BoxGeometry(0.008,0.04,0.22); const n=h.face.normal.clone().transformDirection(h.object.matrixWorld).normalize();
    const out=new THREE.Vector3(sd,0,0).transformDirection(body.matrixWorld); if(n.dot(out)<0) n.negate();   // 面が裏向きでも外を向ける
    const par=h.object.userData.upper||h.object.userData.hatch? h.object : body; par.updateMatrixWorld(true); const pw=h.point.clone().addScaledVector(n,0.004); wk.position.copy(par.worldToLocal(pw)); par.add(wk);   // 面の 4 mm 外 (内側に置くと車体とちらつく)
    // 向き: 厚み = 面の向き、長い辺 = 車の前後 (面に沿わせる)、残り = 上下。斜めにならない
    const fwd=new THREE.Vector3(0,0,1).transformDirection(body.matrixWorld), zt=fwd.clone().addScaledVector(n,-fwd.dot(n)).normalize(), yt=new THREE.Vector3().crossVectors(zt,n).normalize();
    const pq=new THREE.Quaternion(); par.getWorldQuaternion(pq); wk.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(n,yt,zt)).premultiply(pq.invert()); wk.userData.noSnap=true; } }   // アッパーカウルに付くものは一緒に傾く
  if(!wk.parent) body.add(wk);
  (wx<0?g.userData.winkL:g.userData.winkR).push(wm);
}
// 後端の両角: 透明レンズのブレーキランプ兼ウインカー/ハザード (諸元 lamps.rearCombo: [x, z, y, 幅])
// 実車の値が無い端末は、公開用の形の後端の角に置く
let RC=LP&&LP.rearCombo;
if(!RC&&isW&&!VEH.active&&PB&&PB.profiles){ const last=(k)=>{ const a=PB.profiles[k]; return a&&a.length? a[a.length-1][1] : null; }, hw=last("halfW"), zp=last("zPanel");
 if(hw!=null&&zp!=null) RC=[[-(hw-0.08),PB.L/2,zp-0.02,0.18],[hw-0.08,PB.L/2,zp-0.02,0.18]]; }
const rcLens=[];
if(RC){ g.userData.rearCombo=[];
 for(const [x,z,y,w] of RC){ const m=new THREE.MeshBasicMaterial({color:0xd8dde2,transparent:true,opacity:.55});
  const ln=new THREE.Mesh(new THREE.BoxGeometry(w||0.18,0.03,0.06),m); ln.position.set(x,y,z); ln.userData.noSnap=true; body.add(ln); rcLens.push(ln);
  g.userData.rearCombo.push({m,side:x<0?-1:1}); } }
g.add(body);
if(g.userData.yMesh){ try{ YataMesh.snap(body,g.userData.yMesh.hull); }catch(e){ console.error(e); } }
// 後端のレンズは後ろから車体へ当て、後端の面に沿わせる (角の外に浮いたり、中に埋もれたりしないように)
if(rcLens.length){ body.updateMatrixWorld(true); const hm=[]; body.traverse(o=>{ if(o.isMesh&&o.visible&&!rcLens.includes(o)&&o.geometry&&o.geometry.type==="BufferGeometry"&&!(o.material&&o.material.colorWrite===false)) hm.push(o); });
 const rc=new THREE.Raycaster();
 for(const ln of rcLens){ const p0=ln.position.clone(); let h=null;
  // 実車の外形 (STL) のときは後端の形が諸元と少し違うので、上下・内側へ広く探す (レンズの幅の半分が面に収まる所)
  const DY=g.userData.yMesh? [0,-0.015,0.015,-0.03,0.03,-0.045,0.045,-0.06,0.06] : [0,-0.015,0.015,-0.03,0.03], DX=g.userData.yMesh? [0,0.02,0.04,0.06,0.08,0.1,0.12,0.15] : [0], ZT=g.userData.yMesh? 0.3 : 0.12, hw=(ln.geometry.parameters.width||0.18)/2, sg=Math.sign(p0.x)||1;
  const hit=(x,y)=>{ rc.set(body.localToWorld(new THREE.Vector3(x,y,p0.z+1.5)),new THREE.Vector3(0,0,-1).transformDirection(body.matrixWorld)); const q=rc.intersectObjects(hm,false)[0]; return q&&Math.abs(body.worldToLocal(q.point.clone()).z-p0.z)<ZT? q : null; };
  search: for(const dx of DX) for(const dy of DY){ const x=p0.x-sg*dx, q=hit(x,p0.y+dy); if(!q) continue;   // 後端の面に当たったものだけ (奥まで抜けたものは使わない)
   if(g.userData.yMesh&&!(hit(x+sg*hw,p0.y+dy)&&hit(x-sg*hw,p0.y+dy))) continue;   // レンズの両端も後端の面の上
   h=q; h.dy=dy; h.x=x; break search; }
  ln.geometry.dispose(); ln.geometry=new THREE.BoxGeometry(ln.geometry.parameters.width,0.03,0.008); ln.quaternion.identity();   // 薄いレンズ。常に真後ろへ向ける
  if(h){ const p=body.worldToLocal(h.point.clone()); ln.position.set(h.x!=null? h.x : p0.x,p0.y+h.dy,p.z+0.004);
   if(h.object.userData.upper){ h.object.updateMatrixWorld(true); h.object.attach(ln); } } } }   // アッパーカウルの後端に付くものは、傾けたときも一緒に動く
if(typeof Glare!=="undefined") Glare.build(g);   // 灯火のグレア
g.userData.body=body; if(typeof SuspMesh!=="undefined") SuspMesh.build(g);   // サスペンションの部品 (車体を透かすと見える)
return {group:g, body, canopy:g.userData.canopy};
},
/* 自車の車輪 (タイヤ + ホイール)。r = タイヤの外半径、w = 幅、side = 外側の向き (+1 右 / -1 左)。軸は X。
 タイヤ: 断面は角の丸い楕円 (肩が丸く、サイドウォールがふくらむ)。トレッドは中央が平滑、肩に小さな点の模様。
 ホイール: 赤いアルマイトのリム、細い直線スポーク 10 本、中央は大きな穴のあいたリング (肉抜き穴 12 個)、バルブ (青いキャップ) */
mkWheel(r,w,side){
 const C=this._wheelC||(this._wheelC={}), key=r.toFixed(3)+"/"+w.toFixed(3);
 if(!C[key]){
  const rb=Math.min(0.2032,r*0.86), a=(r-rb)/1.746,   // 16 インチのリム (ビード座の直径 406.4 mm)
  rc=r-a, b=w/2, n=2.6, pw=(v)=>Math.sign(v)*Math.pow(Math.abs(v),2/n), tp=[];
  for(let i=0;i<=40;i++){ const t=-(Math.PI/2+0.7)+i/40*(Math.PI+1.4); tp.push(new THREE.Vector2(rc+a*pw(Math.cos(t)),b*pw(Math.sin(t)))); }   // 内側のビードから外側のビードまで (ほぼ半周より少し多く回り込む)
  const tire=new THREE.LatheGeometry(tp,64);
  const rim=[[rb+0.010,-0.43*w],[rb+0.002,-0.44*w],[rb-0.004,-0.38*w],[rb-0.014,-0.33*w],[rb-0.014,0.33*w],[rb-0.004,0.38*w],[rb+0.002,0.44*w],[rb+0.010,0.43*w]].map(([x,y])=>new THREE.Vector2(x,y));
  const rimG=new THREE.LatheGeometry(rim,64);
  const rIn=r*0.17, rOut=r*0.31, ht=0.009;
  // 中央のリング: 平らな板に、中央の大きな穴と肉抜き穴 12 個 (半径方向に長い楕円) を抜く
  const hs=new THREE.Shape(); hs.absarc(0,0,rOut,0,Math.PI*2,false);
  const bore=new THREE.Path(); bore.absarc(0,0,rIn,0,Math.PI*2,true); hs.holes.push(bore);
  const rm=(rIn+rOut)/2; for(let i=0;i<12;i++){ const an=(i+0.5)/12*Math.PI*2, ho=new THREE.Path(); ho.absellipse(Math.cos(an)*rm,Math.sin(an)*rm,(rOut-rIn)*0.3,(rOut-rIn)*0.2,0,Math.PI*2,true,an); hs.holes.push(ho); }
  const hubG=new THREE.ExtrudeGeometry(hs,{depth:ht*2,bevelEnabled:true,bevelThickness:0.002,bevelSize:0.002,bevelSegments:1,curveSegments:40}); hubG.translate(0,0,-ht); hubG.rotateX(-Math.PI/2);
  const spL=(rb-0.014)-rOut+0.01, spG=new THREE.BoxGeometry(spL,0.014,0.013); spG.translate(rOut-0.005+spL/2,0,0);   // 半径方向 (+X) に伸びる
  // トレッドの模様: u = 周、v = 断面 (0 内側のビード → 0.5 クラウン → 1 外側のビード)
  if(!View._tireTex){ const cv=document.createElement("canvas"); cv.width=512; cv.height=128; const c=cv.getContext("2d");
   c.fillStyle="#151618"; c.fillRect(0,0,512,128);
   const gr=c.createLinearGradient(0,0,0,128); gr.addColorStop(0.36,"rgba(40,42,44,0)"); gr.addColorStop(0.5,"rgba(40,42,44,0.55)"); gr.addColorStop(0.64,"rgba(40,42,44,0)"); c.fillStyle=gr; c.fillRect(0,0,512,128);   // 接地面は少し明るい (すり減り)
   c.fillStyle="#08090a"; for(const v0 of [0.35,0.39,0.61,0.65]) for(let i=0;i<128;i++){ c.beginPath(); c.ellipse(i*4+(v0>0.5?2:0),v0*128,0.9,1.4,0,0,Math.PI*2); c.fill(); }   // 肩の小さな点
   c.strokeStyle="rgba(0,0,0,0.6)"; c.lineWidth=1; for(const v0 of [0.12,0.2,0.8,0.88]){ c.beginPath(); c.moveTo(0,v0*128); c.lineTo(512,v0*128); c.stroke(); }   // サイドウォールの細い線
   View._tireTex=new THREE.CanvasTexture(cv); View._tireTex.anisotropy=4; }
  C[key]={tire,rimG,hubG,spG,rb,rIn,rOut,profile:{rc,a,b,n}};
 }
 const K=C[key], M=View._wheelM||(View._wheelM={
  tire:new THREE.MeshStandardMaterial({map:View._tireTex,roughness:0.86,metalness:0}),
  rim:new THREE.MeshStandardMaterial({color:0xb01722,roughness:0.32,metalness:0.55,side:THREE.DoubleSide}),
  hub:new THREE.MeshStandardMaterial({color:0x6e1c22,roughness:0.4,metalness:0.5,side:THREE.DoubleSide}),
  valve:new THREE.MeshStandardMaterial({color:0x9aa0a6,roughness:0.3,metalness:0.8}), cap:new THREE.MeshStandardMaterial({color:0x2f6fd6,roughness:0.5}) });
 const rot=new THREE.Group(); rot.rotation.z= side<0? Math.PI/2 : -Math.PI/2;   // 中の +Y = 車輪の外側
 const t=new THREE.Mesh(K.tire,M.tire); t.castShadow=true; rot.add(t);
 rot.add(new THREE.Mesh(K.rimG,M.rim));
 const off=0.22*w, hub=new THREE.Mesh(K.hubG,M.hub); hub.position.y=off; rot.add(hub);
 const spokes=[];
 for(let i=0;i<10;i++){ const s=new THREE.Mesh(K.spG,M.rim); spokes.push(s); s.position.y=off; s.rotation.y=i/10*Math.PI*2; rot.add(s); }
 const holeG=View._holeG||(View._holeG=new THREE.CylinderGeometry(1,1,1,12));
 const va=new THREE.Mesh(holeG,M.valve); va.scale.set(0.004,0.03,0.004); va.position.set(K.rb-0.03,0.1*w,0); va.rotation.z=Math.PI/2; rot.add(va);
 const cp=new THREE.Mesh(holeG,M.cap); cp.scale.set(0.006,0.012,0.006); cp.position.set(K.rb-0.05,0.1*w,0); cp.rotation.z=Math.PI/2; rot.add(cp);
 if(GFX.key()==="high") rot.userData.contactMotion=yataTyre(rot,t,K,r,off,spokes);
 rot.userData.profile=K.profile;
 return rot;
},
mkVan(color){ // 随伴車: 4WDワゴン(ブルバー・ルーフラック・回転灯)  前方=-z
const v=new THREE.Group(), bs=new BatchSet();
srand(color);
const body=linCol(color).clone(), dark=0x1b1f22;
bs.get("solid").add(tpl("box"),M4(0,0.45,0,1.92,0.95,4.8),body);
bs.get("solid").add(tpl("box"),M4(0,1.4,0.45,1.84,0.85,3.3),body);
bs.get("glass").add(tpl("box"),M4(0,1.47,0.45,1.87,0.62,3.1),linCol(0x1a242b));
bs.get("glass").add(tpl("box"),M4(0,1.42,-1.24,1.7,0.7,0.06,0,-0.45,0),linCol(0x1a242b));
bs.get("solid").add(tpl("box"),M4(0,0.62,-2.42,1.9,0.55,0.08),linCol(0x2a2d30));            // グリル
bs.get("solid").add(tpl("box"),M4(0,0.32,-2.6,2.0,0.7,0.22),linCol(0x34383b));             // ブルバー
bs.get("solid").add(tpl("box"),M4(0,2.25,0.45,1.7,0.08,2.8),linCol(0x2a2a2a));             // ルーフラック
bs.get("solid").add(tpl("cyl8"),M4(0.6,2.29,-0.6,0.13,0.04,0.13),linCol(0x2a2a2a));          // 回転灯の台
// タイヤ: 円柱の付け根を内側に置いて外へ向ける (左右とも同じ向きに回すと片側が車体へ沈み、反対側がはみ出す)。外の面は車体の横 (±0.96) の内側
for(const [x,z] of [[-0.8,1.55],[0.8,1.55],[-0.8,-1.5],[0.8,-1.5]]){ const sx=Math.sign(x);
 bs.get("solid").add(tpl("cyl12"),M4(x-sx*0.15,0.38,z,0.38,0.3,0.38,0,0,-sx*Math.PI/2),linCol(dark));
 bs.get("solid").add(tpl("cyl8"),M4(x-sx*0.15,0.38,z,0.2,0.31,0.2,0,0,-sx*Math.PI/2),linCol(0x9a9da0)); }
bs.get("solid").add(tpl("cyl12"),M4(0,0.95,2.5,0.36,0.25,0.36,0,Math.PI/2,0),linCol(dark));  // 背面スペア
bs.toGroup(v);
const dm=new THREE.MeshBasicMaterial({color:0xffffff});
for(const sx of [-0.7,0.7]){ const dl=new THREE.Mesh(new THREE.BoxGeometry(0.3,0.12,0.06),dm); dl.position.set(sx,0.82,-2.42); v.add(dl); }
const tm=new THREE.MeshBasicMaterial({color:0xaa1111});
for(const sx of [-0.85,0.85]){ const tl=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.35,0.05),tm); tl.position.set(sx,0.9,2.42); v.add(tl); }
// ハザード(四隅のウインカー)
const hz=new THREE.MeshBasicMaterial({color:0x7a5512});
for(const [x,z] of [[-0.9,-2.44],[0.9,-2.44],[-0.9,2.44],[0.9,2.44]]){ const l=new THREE.Mesh(new THREE.BoxGeometry(0.16,0.12,0.05),hz); l.position.set(x,0.62,z); v.add(l); }
v.userData.hazMat=hz;
// 回転灯 (黄色): 走行中はいつも点灯して回る (明暗の点滅)。光る材質
const bm=new THREE.MeshBasicMaterial({color:0xffb000}), bc=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.11,0.16,10),bm); bc.position.set(0.6,2.41,-0.6); v.add(bc);
v.userData.beaconMat=bm;
if(typeof Glare!=="undefined") Glare.attach(v,[   // 灯火のグレア
 ...[-0.7,0.7].map(x=>({p:[x,0.82,-2.5],f:[0,0,-1],role:"head"})), ...[-0.85,0.85].map(x=>({p:[x,0.9,2.48],f:[0,0,1],role:"tail"})),
 ...[[-0.9,-2.5,-1],[0.9,-2.5,-1],[-0.9,2.5,1],[0.9,2.5,1]].map(([x,z,f])=>({p:[x,0.62,z],f:[0,0,f],role:"haz",mat:hz,s:0.8})),
 ...[[0,-1],[0,1],[-1,0],[1,0]].map(([fx,fz])=>({p:[0.6+fx*0.12,2.41,-0.6+fz*0.12],f:[fx,0,fz],role:"haz",mat:bm,s:0.7}))]);
return v;
},
buildEscorts(){
if(this.escortLead) this.scene.remove(this.escortLead);
if(this.escortChase) this.scene.remove(this.escortChase);
this.escortLead=RoadVehicles.make("carnival",0xf6f6f3);
this.escortChase=RoadVehicles.make("carnival",0x666b70);
// 後続車への注意表示は後方車のリアガラスのみ。
this.escortChase.add(RoadVehicles.rearSticker("carnival",signTex("banner","CAUTION\nSOLAR CAR AHEAD")));
this.escortChase.traverse(m=>{ if(m.isMesh) m.castShadow=false; });   // 後方車はカメラの真後ろ (画面の外) にいることが多く、影だけが道に暗い四角として見えていた
this.scene.add(this.escortLead,this.escortChase);
},
mkRoadTrain(){ return RoadTrain.make(); },
/* 連結式ロードトレインを道に沿わせる: sOf(z) = 全体の座標 z の点の道の位置 s、latOf(q) = その点の道の中心からの横のずれ。
 各部品は前と後ろの車軸を路面 (車線) の上に置き、その 2 点で向きと前後の傾きを決める。全体 (m) の位置・向きは先に決めておく (当たり判定・しぶき用) */
poseRT(m,sOf,latOf,dt,speed){ TrainMotion.pose(this,m,sOf,latOf,dt,speed); },
buildPit(){
const g=new THREE.Group();
const pad=new THREE.Mesh(new THREE.BoxGeometry(14,0.06,20),new THREE.MeshLambertMaterial({color:0x3a3d44}));
pad.position.y=0.01; g.add(pad);
const tent=new THREE.Mesh(new THREE.ConeGeometry(3,2.4,4),new THREE.MeshLambertMaterial({color:0x1d4ed8}));
tent.position.set(4.5,1.2,-5); tent.rotation.y=Math.PI/4; g.add(tent);
// 旗・幕・看板は光らない (照明の当たる材質)。以前は夜も明るく光って見えていた
const flag=new THREE.Mesh(new THREE.BoxGeometry(0.08,3,0.08),new THREE.MeshLambertMaterial({color:0xffffff}));
flag.position.set(-3,1.5,8); g.add(flag);
const banner=new THREE.Mesh(new THREE.BoxGeometry(1.6,0.5,0.05),new THREE.MeshLambertMaterial({color:0xf97316}));
banner.position.set(-3,2.6,8); g.add(banner);
g.visible=false;
this.pitGroup=g; this.scene.add(g);
},
buildBay(){
const g=new THREE.Group();
const pad=new THREE.Mesh(new THREE.BoxGeometry(16,0.05,44),new THREE.MeshLambertMaterial({color:0x3a3d44}));
pad.position.y=0.01; g.add(pad);
const post=new THREE.Mesh(new THREE.CylinderGeometry(0.1,0.1,4,8),new THREE.MeshLambertMaterial({color:0x444}));
post.position.set(-6,2,-20); g.add(post);
const board=new THREE.Mesh(new THREE.BoxGeometry(5,1.6,0.15),new THREE.MeshLambertMaterial({color:0xf97316}));
board.position.set(-6,4.2,-20); g.add(board);
const board2=new THREE.Mesh(new THREE.BoxGeometry(4.4,1.0,0.16),new THREE.MeshLambertMaterial({color:0xffffff}));
board2.position.set(-6,4.2,-19.9); g.add(board2);
const tent=new THREE.Mesh(new THREE.ConeGeometry(3,2.4,4),new THREE.MeshLambertMaterial({color:0x1d4ed8}));
tent.position.set(-5,1.2,5); tent.rotation.y=Math.PI/4; g.add(tent);
for(let i=0;i<6;i++){
const cone=new THREE.Mesh(new THREE.ConeGeometry(0.22,0.6,8),new THREE.MeshLambertMaterial({color:0xff5500}));
cone.position.set(7.4,0.3,-20+i*8); g.add(cone);
}
g.visible=false;
this.bayGroup=g; this.scene.add(g);
},
buildFire(){
const g=new THREE.Group();
this.flames=[];
for(let i=0;i<7;i++){
const f=new THREE.Mesh(new THREE.ConeGeometry(0.25+Math.random()*0.2,0.9+Math.random()*0.6,6),
new THREE.MeshBasicMaterial({color:i%2?0xff6a00:0xffc233,transparent:true,opacity:0.9}));
f.position.set((Math.random()-0.5)*1.6,0.7,(Math.random()-0.5)*3);
g.add(f); this.flames.push(f);
}
this.smokes=[];
for(let i=0;i<5;i++){
const sm=new THREE.Mesh(new THREE.SphereGeometry(0.4,8,8),
new THREE.MeshBasicMaterial({color:0x333333,transparent:true,opacity:0.5}));
sm.position.set((Math.random()-0.5)*1.2,1.2,(Math.random()-0.5)*2);
g.add(sm); this.smokes.push(sm);
}
g.visible=false;
this.fireGroup=g; this.scene.add(g);
},
/* 後流: 同じ向きに走る前の車 (前方誘導車・一般車・ロードトレイン) のすぐ後ろでは空気抵抗が減る。
 減る割合 = 車の大きさの最大 (乗用車 22 %・4WD 28 %・バン 32 %・ロードトレイン 45 %) × 距離で減る (乗用車 8 m・大型 22 m で 1/e) × 横のずれで減る (1.6 m で 1/e) */
draft(){
 const [cL]=typeof carDims==="function"? carDims() : [4.6], me=this.s+cL/2, cand=[];
 if(this.escortLead&&this.escortLead.visible&&this.leadS!=null) cand.push([this.leadS-2.4-me,this.leadLat,"van"]);
 if(typeof Traffic!=="undefined") for(const c of Traffic.cars) if(c.mesh){
  if(c.kind==="rt"){
   const t=c.mesh.userData.rt;
   cand.push([c.s-c.L-me,TrainMotion.lateral(t,c.L,c.lat),c.kind,TrainMotion.exposure(t)]);
  }else if(c.mode!=="pass") cand.push([c.s-c.L-me,c.lat,c.kind]);
 }
 let best=0; for(const [d,lat,k,exposure=1] of cand){ if(d<0.5||d>90) continue;
  const P= k==="rt"? [0.45,22] : k==="van"||k==="caravan"? [0.32,12] : k==="suv"||k==="ute"? [0.28,10] : [0.22,8], dy=this.lateral-lat;
  best=Math.max(best,exposure*P[0]*Math.exp(-d/P[1])*Math.exp(-(dy/1.6)*(dy/1.6))); }
 return best; },
startFire(){ this.fireOn=true; this.fireGroup.visible=true; },
updateDash(es){
if(!this.dashCanvas||!this.dashTex) return;
Cockpit.drawLCD(this,es); Cockpit.sync(this,es);
},
mkLandmark(lm){
const g=new THREE.Group(), W=this.ROAD_W;
const rp0=this.roadPoint(clamp(this.sOfKm(lm.km),0,Math.max(0,this.road.builtS-this.SEG)));
const Lw=rp0.L||W, Rw=rp0.R||W, M1=rp0.m1||0, Cw=(Rw-Lw)/2, Fw=Lw+Rw;   // 左端/右端/分離帯/中心/全幅
const bs=new BatchSet();
srand(Math.floor(lm.km*997)+7);
const lam=(c)=>new THREE.MeshLambertMaterial({color:new THREE.Color(c).convertSRGBToLinear()});
const signBoard=(kind,text,x,y,z,w,h)=>{
 if(kind==="warn"){   // ひし形の板: 四隅を抜く (抜かないと黒い四角に見える)。裏も同じ形の灰色の板
  const map=signTex(kind,text,true,w/h), f=new THREE.Mesh(new THREE.PlaneGeometry(w,h),addRetro(PHOTO.use()? new THREE.MeshStandardMaterial({map,alphaTest:.5,roughness:.42,metalness:0}) : new THREE.MeshLambertMaterial({map,alphaTest:.5}),3.5));
  const b=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshLambertMaterial({map:signBackTex(kind,w/h),alphaTest:.5})); f.userData.signBoard=true; f.position.set(x,y,z); b.position.set(x,y,z-.012); b.rotation.y=Math.PI; f.castShadow=b.castShadow=true; g.add(f,b);
  for(const t of [.36,.64]) bs.get("solid").add(tpl("box"),M4(x,y-h/2+h*t-.03,z-.03,w*.42,.06,.025),linCol(0x9a9fa2));
  bs.get("solid").add(tpl("cyl8"),M4(x,0,z-.055,.038,y+h*.32,.038),linCol(0xa3a8ab)); return; }
 const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshLambertMaterial({map:signTex(kind,text)}));   // 表だけ
 m.userData.signBoard=true; m.position.set(x,y,z); g.add(m);
 bs.get("solid").add(tpl("box"),M4(x,y-h/2,z-0.012,w,h,0.018),linCol(0x8d9093));   // 裏: 灰色のアルミ板
 for(const t of [0.22,0.78]) bs.get("solid").add(tpl("box"),M4(x,y-h/2+h*t-0.03,z-0.035,w*0.92,0.06,0.03),linCol(0x6f7275));
 if(w>3){ for(const s of [-1,1]) bs.get("solid").add(tpl("box"),M4(x+s*w*.31,0,z-0.07,0.09,y+h*.42,0.09),linCol(0x9a9da0)); for(const t of [.2,.8]) bs.get("solid").add(tpl("box"),M4(x,y-h/2+h*t,z-0.034,w*.94,0.06,0.03),linCol(0x9a9fa2)); }   // 大きい板は柱 2 本と裏の桟
 else bs.get("solid").add(tpl("box"),M4(x,0,z-0.05,0.08,y-h/2+0.1,0.08),linCol(0x9a9da0));
};
if(lm.t==="pedlight"){ // 押しボタン式横断歩道の信号
 for(const sd of [-1,1]){ bs.get("solid").add(tpl("cyl8"),M4((sd<0?-(Lw+1.2):(Rw+1.2)),0,0,0.09,3.4,0.09),linCol(0x3a3d40));
  bs.get("solid").add(tpl("boxC"),M4((sd<0?-(Lw+1.2):(Rw+1.2)),2.9,0.12,0.4,0.9,0.25),linCol(0x1c1c1c)); }
 for(let x=-Lw+0.6;x<Rw-0.5;x+=1.25){ if(M1>0.3&&x>-0.3&&x<M1+0.3) continue; bs.get("solid").add(tpl("box"),M4(x,0.005,0,0.6,0.012,3.0),linCol(0xf2f0e6)); }
} else if(lm.t==="floodway"){ // フラッドウェイ: 深さ標柱 + 注意標識 (路面は浅いくぼみ)
 for(const sd of [-1,1]) for(const z of [-30,30]){
  bs.get("solid").add(tpl("box"),M4((sd<0?-(Lw+1.6):(Rw+1.6)),0,z,0.12,2.0,0.12),linCol(0xf2f2ee));
  for(let k=0;k<4;k++) bs.get("solid").add(tpl("box"),M4((sd<0?-(Lw+1.6):(Rw+1.6)),0.3+k*0.4,z+0.07,0.13,0.18,0.02),linCol(k%2?0xd11a1a:0xf2f2ee)); }
 signBoard("warn","FLOOD\nWAY",-(Lw+2.4),2.4,60,1.3,1.3);
} else if(lm.t==="rail"){ // 鉄道: 跨線橋(The Ghan) または踏切
 if(/overpass|bridge|Bridge/i.test(lm.n)){
  bs.get("solid").add(tpl("boxC"),M4(Cw,7.2,0,Fw+24,1.4,9,0),linCol(0xb8b6ae));
  for(const sd of [-1,1]) bs.get("solid").add(tpl("box"),M4((sd<0?-(Lw+5):(Rw+5)),0,0,2,6.5,8),linCol(0xa9a69e));
  bs.get("solid").add(tpl("boxC"),M4(Cw,8.1,-3.2,Fw+24,0.15,0.25),linCol(0x6b5a4a));
 } else if(!/station/i.test(lm.n)){   // 駅への分かれ道は踏切ではない
  const s=this.sOfKm(lm.km), cs=Math.cos(rp0.h), sn=Math.sin(rp0.h);
  Railway.cross(g,bs,Lw,Rw,(x,z)=>{ const S=clamp(s-z,0,this.road.builtS-.01), q=this.roadPoint(S), wx=rp0.x+cs*x-sn*z, wz=rp0.z+sn*x+cs*z; return Scenery.groundY(this,S,(wx-q.x)*Math.cos(q.h)+(wz-q.z)*Math.sin(q.h))-rp0.y; });
 }
} else if(lm.t==="signal"){
 // 豪州型: 左側の柱+右側の柱、3灯(赤/黄/緑)・黒い背板
 const lamps=[];
 const head=(x,y,z)=>{
  bs.get("solid").add(tpl("boxC"),M4(x,y,z-0.02,0.62,1.5,0.06),linCol(0x111111));
  bs.get("solid").add(tpl("boxC"),M4(x,y,z+0.06,0.4,1.2,0.25),linCol(0x1c1c1c));
  for(const e of [-1,1]){ bs.get("solid").add(tpl("boxC"),M4(x+.3*e,y,z+.012,.022,1.5,.01),linCol(0xe9e9e4)); bs.get("solid").add(tpl("boxC"),M4(x,y+.74*e,z+.012,.62,.022,.01),linCol(0xe9e9e4)); }   // 背板の白い縁
  for(let i=0;i<3;i++){ const ly=y+.38-i*.38; bs.get("solid").add(tpl("boxC"),M4(x,ly+.15,z+.28,.3,.015,.2),linCol(0x17181a)); for(const e of [-1,1]) bs.get("solid").add(tpl("boxC"),M4(x+.145*e,ly+.06,z+.27,.012,.19,.17),linCol(0x17181a)); }   // 灯のひさし
  [0xff2020,0xffb000,0x20ff60].forEach((c,i)=>{
   const m=new THREE.Mesh(new THREE.CircleGeometry(0.13,14),new THREE.MeshBasicMaterial({color:0x111111}));
   m.position.set(x,y+0.38-i*0.38,z+0.19); g.add(m); lamps.push({m,c,i});
  });
 };
 const bay0=P.event?null:Scenery.turnBays(this).find(b=>b.sig&&Math.abs(b.km-lm.km)<0.001), bl=bay0&&bay0.l? 4.2 : 0;   // 左折車線の分、左の柱を外へ
 for(const sd of [-1,1]){
  const px=(sd<0?-(Lw+1.4+bl):(Rw+1.4+2.2*(rp0.hw||0)));
  bs.get("solid").add(tpl("cyl8"),M4(px,0,0,0.11,sd<0?6.2:3.6,0.11),linCol(0x9a9e9f));   // 亜鉛めっきの柱
  head(px,sd<0?2.9:2.9,0.15);
 }
 bs.get("solid").add(tpl("boxC"),M4(-Lw*0.6-0.7-bl/2,6.0,0,Lw*0.9+1.4+bl,0.14,0.14),linCol(0x9a9e9f));
 head(-Lw*0.45,5.3,0.15); if(Lw>6) head(-Lw*0.8,5.3,0.15);
 if(M1>0.8){ bs.get("solid").add(tpl("cyl8"),M4(M1/2,0,0,0.11,3.6,0.11),linCol(0x9a9e9f)); head(M1/2,2.9,0.15); }   // 中央分離帯の信号
 // 停止線 + 横断歩道 (停止線の先, 分離帯は除く)
 bs.get("solid").add(tpl("box"),M4(-Lw/2,0.005,3.5,Lw,0.012,0.4),linCol(0xf2f0e6));
 for(const z of [0.1,2.6]) for(const [a,b] of M1>.3? [[-Lw+.3,-.3],[M1+.3,Rw-.3]] : [[-Lw+.3,Rw-.3]]) if(b-a>.5) bs.get("solid").add(tpl("box"),M4((a+b)/2,0.006,z,b-a,0.012,0.15),linCol(0xf2f0e6));   // 豪州の信号の横断歩道: 縞ではなく、2 本の線
 // 上下線分離の幹線: 230 m 手前の両側に PREPARE TO STOP。赤の間、上の両角の黄色い灯が交互に点滅
 const flash=[]; { const bay=lm.km<50&&bay0;   // (Tiger Brennan Drive・Stuart Highway の Darwin 側だけ)
  if(bay){ const s=bay.s-230, p=this.roadPoint(clamp(s,0,this.road.builtS-0.02)), sn=Math.sin(rp0.h), cs=Math.cos(rp0.h);
   if(s>2&&s<this.road.builtS&&p.hw>0.9){ if(!this._prepMat){ this._prepMat=addRetro(new THREE.MeshLambertMaterial({map:prepareTex(),transparent:true,alphaTest:.5}),3.5); this._prepGeo=new THREE.PlaneGeometry(1.6,2.75); this._lampGeo=new THREE.CircleGeometry(.13,14); }
    for(const off of [-(p.L+3.1),Math.min(p.m1/2,((Scenery.bayAt(this,s+30)||{}).r||0)+1.6)]){ const dx=p.x+Math.cos(p.h)*off-rp0.x, dz=p.z+Math.sin(p.h)*off-rp0.z, ry=rp0.h-p.h, y=p.y-rp0.y-0.15, x=cs*dx+sn*dz, z=cs*dz-sn*dx;
     const q=(a,h,f)=>[x+Math.cos(ry)*a+Math.sin(ry)*f,y+h,z-Math.sin(ry)*a+Math.cos(ry)*f], sg=new THREE.Mesh(this._prepGeo,this._prepMat); sg.position.set(...q(0,3.55,0.03)); sg.rotation.y=ry; g.add(sg);
     bs.get("solid").add(tpl("boxC"),M4(...q(0,3.55,-0.02),1.6,2.75,.03,ry),linCol(0x9a9d9f));
     for(const a of [-.42,.42]) bs.get("solid").add(tpl("cyl8"),M4(...q(a,-.1,-.08),.045,4.9,.045,ry),linCol(0xa4a8ab));
     [-.6,.6].forEach((a,i)=>{ bs.get("solid").add(tpl("boxC"),M4(...q(a,4.72,.1),.34,.34,.18,ry),linCol(0x161616)); const m=new THREE.Mesh(this._lampGeo,new THREE.MeshBasicMaterial({color:0x2a2010})); m.position.set(...q(a,4.72,.2)); m.rotation.y=ry; g.add(m); flash.push({m,i}); }); } } } }
 g.userData.setRed=(red)=>{ const ph=Math.floor(performance.now()/500)%2; for(const f of flash) f.m.material.color.setHex(red&&f.i===ph?0xffb000:0x2a2010); for(const L of lamps){ const on= red? L.i===0 : L.i===2; L.m.material.color.setHex(on?L.c:0x161616); } };
 g.userData.setRed(false);
} else if(lm.t==="grid"){
 const s=this.sOfKm(lm.km), pts=[];
 PR.cattleGrid(bs,Lw,Rw,rp0.g||0);
 for(const sd of [-1,1]){
  if(pts.length) pts.push(null);
  for(let off=1.5;off<155;off+=7){
   const x=sd*((sd<0?Lw:Rw)+off), y=Scenery.groundY(this,s,sd*(W+off))-rp0.y;
   bs.get("solid").add(tpl("box"),M4(x,y-.12,0,.09,1.37,.09),linCol(0x5a4a3a,.1));
   pts.push([x,y,0]);
  }
 }
 Scenery.wires({grp:g},pts,[.56,1.03],.03,0x625447);
 // カーブでも格子の 30 m 手前の路肩に注意標識を立てる。裏板・柱は横桟と同じバッチにまとめる。
 const q=Scenery.at(this,s-30,-(W+3)), dx=q.x-rp0.x, dz=q.z-rp0.z, sn=Math.sin(rp0.h), cs=Math.cos(rp0.h);
 const x=cs*dx+sn*dz, z=cs*dz-sn*dx, y=q.y-rp0.y, ry=rp0.h-q.h;
 if(!this._gridWarning){
  const mat=addRetro(new THREE.MeshLambertMaterial({map:signTex("warn","GRID",true,1),alphaTest:.5}),3.5);
  this._gridWarning=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.3),mat);
 }
 const plate=this._gridWarning.clone();
 plate.position.set(x,y+2.35,z); plate.rotation.y=ry; g.add(plate);
 bs.get("solid").add(tpl("boxC"),M4(x-.015*Math.sin(ry),y+2.35,z-.015*Math.cos(ry),.83,.83,.018,ry,0,Math.PI/4),linCol(0x94999b));
 bs.get("solid").add(tpl("cyl8"),M4(x-.062*Math.sin(ry),y-.09,z-.062*Math.cos(ry),.038,2.68,.038,ry),linCol(0x969b9c));
} else if(lm.t==="bridge"||lm.t==="river"){
 const wet=/Katherine River|Elizabeth River|Gawler River|Broughton River|Adelaide River/.test(lm.n);
 const gr=2.2*(rp0.hw||0);   // 舗装の路肩がある道はその外
 g.userData.rails=Guardrail.place(this,bs.get("solid"),rp0,clamp(this.sOfKm(lm.km),0,this.road.builtS),24,gr);   // 脇道の口では切る (js/render/guardrail.js)
 if(lm.t==="river"&&typeof PVG!=="undefined"&&PV.on()) this.creek(g,bs,lm,rp0,Lw,Rw,wet);   // 砂の川床と両岸の木 (画質「PV」)
 else if(lm.t==="river"){
  const bed=new THREE.Mesh(new THREE.PlaneGeometry(420,22),lam(wet?0x8a7a5a:0xd8bb8c));
  bed.rotation.x=-Math.PI/2; bed.position.y=-2.2-(rp0.bh||0); g.add(bed);   // bh: 立体交差で持ち上げた道のそばでも、地面の下のまま
  if(wet){
   bs.get("water").add(tpl("box"),M4(0,-2.0,0,420,0.02,14),linCol(0x4d6a5c));
  } else for(let i=0;i<40;i++) PR.rock(bs,rndr(-200,200),-2.2,rndr(-9,9),0.5,0xc9b08a);
  for(let i=0;i<22;i++){ const x=(rnd()<0.5?-1:1)*rndr(Rw+6,190), z=(rnd()<0.5?-1:1)*rndr(11,16); PR.tree(bs,x,-1.2,z,"redgum",rndr(0.7,1.1)); }
  for(const sd of [-1,1]){ const bank=new THREE.Mesh(new THREE.PlaneGeometry(420,8),lam(0x9a7a55)); bank.rotation.x=-Math.PI/2+sd*0.25; bank.position.set(0,-1.2,sd*14.5); g.add(bank); }
 }
 if(!/^\(OSM\)/.test(lm.n)) signBoard("green",(/^.*?\b(?:River|Creek|Gorge)\b/i.exec(lm.n.replace(/^(?:Sign: *\S+|Bridge(?= Baroota)) */,""))||[lm.n.slice(0,22)])[0].slice(0,26),-(Lw+2.6),2.4,-34,3.6,0.9);
} else if(lm.t==="camp"){
 signBoard("blue","REST AREA\n500 m",-(Lw+3),2.6,60,3.2,1.6);
 if(typeof PVG!=="undefined"&&PV.on()){   // 砂利の敷地: 地面の起伏に沿わせ、縁は草と土へなだらかに消す
  const so=new THREE.Color(biomeAt(lm.km).soil).convertSRGBToLinear(), pg=new THREE.PlaneGeometry(36,72,18,24), P3=pg.attributes.position, s=this.sOfKm(lm.km), cs=Math.cos(rp0.h), sn=Math.sin(rp0.h); pg.rotateX(-Math.PI/2);
  for(let i=0;i<P3.count;i++){ const x=P3.getX(i)+Rw+19, z=P3.getZ(i), S=clamp(s-z,0,this.road.builtS-.01), q=this.roadPoint(S), wx=rp0.x+cs*x-sn*z, wz=rp0.z+sn*x+cs*z; P3.setY(i,Guardrail.onBranch(this,wx,wz,1.5)? -.35 : Math.max(.02,Scenery.groundY(this,S,(wx-q.x)*Math.cos(q.h)+(wz-q.z)*Math.sin(q.h))-rp0.y+.05)); }
  pg.computeVertexNormals(); const pad=new THREE.Mesh(pg,PVG.pad(0xffffff,18,36,3)); pad.material.color.setRGB(so.r,so.g,so.b).lerp(new THREE.Color(.40,.31,.22),.45); pad.position.set(Rw+19,0,0); pad.receiveShadow=true; pad.renderOrder=-1; g.add(pad);
 } else { const pad=new THREE.Mesh(new THREE.BoxGeometry(28,0.06,60),lam(0x9a7a5a)); pad.position.set(Rw+18,0.0,0); g.add(pad); }
 bs.get("solid").add(tpl("box"),M4(Rw+16,0,-8,4,0.75,1.4),linCol(0x8a6a4a));
 for(const dx of [-1.8,1.8]) for(const dz of [-1.6,1.6]) bs.get("solid").add(tpl("box"),M4(Rw+16+dx,0,-8+dz,0.1,2.6,0.1),linCol(0x6a6a6a));
 bs.get("corr").add(tpl("gable"),M4(Rw+16,2.6,-8,4.4,0.7,4.6),linCol(0x55635a),3);
 PR.tank(bs,Rw+24,0,6,0.9);
 bs.get("solid").add(tpl("cyl8"),M4(Rw+13,0,4,0.35,0.9,0.35),linCol(0x2e6b3a));
 // 時間圧縮で休憩所と給油所が近接する場合、隣の前庭には植えない。
 const s=this.sOfKm(lm.km), lots=Scenery.stationLots(this,s-40,s+40), sn=Math.sin(rp0.h), cs=Math.cos(rp0.h);
 for(let i=0;i<6;i++){
  const x=Rw+rndr(8,40), z=rndr(-28,28), sp=rnd()<.5?"redgum":"ghost";
  if(x<28&&(lm.km===1788&&Math.abs(z+this.sOfKm(1789)-s)<9||lm.km===1464&&Math.abs(z)<7)) continue;   // 州境碑・南回帰線の台座
  if(!Scenery.inStation(lots,rp0.x+x*cs-z*sn,rp0.z+x*sn+z*cs,2)) PR.tree(bs,x,0,z,sp,.8);
 }
 if(rnd()<0.6){ const tn=new THREE.Mesh(new THREE.ConeGeometry(1.8,1.5,4),lam(0x2f6b3a)); tn.position.set(Rw+22,0.75,14); g.add(tn); }
} else if(lm.t==="roadhouse"){
 const sd=Scenery.stationSide(lm), edge=sd<0?Lw:Rw, closed=/\bclosed\b/i.test(lm.n);
 // 建物の正面はローカル -Z。給油機側を必ず本線へ向ける。
 PR.roadhouse(bs,sd*(edge+22),.045,0,sd*Math.PI/2,{closed});
 const name=lm.n.split(/\s+(?:on |roadhouse|police|medical|control |services|\()/i)[0].trim();
 const title=name.length<=18&&!/fuel/i.test(name)?name.toUpperCase():"ROADHOUSE";
 signBoard("brown",title+(closed?"\nCLOSED":"\nFUEL · FOOD"),sd*(edge+4),3.4,24,4.2,1.7);
 for(let i=0;i<5;i++){
  const d=rndr(30,70), dz=rndr(-40,40);
  PR.tree(bs,sd*(edge+(Math.abs(dz)<23?Math.max(42,d):d)),0,dz,rnd()<.5?"redgum":"ghost",.9);
 }
 PR.windmill(bs,sd*(edge+52),0,-22);
}
bs.toGroup(g);
return g;
},
/* 2025 年の対戦車はチーム別の形状。タイムアタックのゴースト (引数なし) と
   登録外のチームには従来の汎用車を使う。どちらも userData.top だけが充電時に傾く。 */
TEAM_COLOR:{ "BRUNEL":0xf26b1d, "TWENTE":0xc8102e, "INNOPTUS":0x1a1a1a, "SONNENWAGEN":0x1f5fbf, "TOKAI":0x1d4fa8, "MICHIGAN":0x00274c, "KOGAKUIN":0x1d3f9a, "WESTERN SYDNEY":0xd4001a, "JU SOLAR":0x1b6fd1, "ECLIPSE":0x7a1fa2 },
mkAICar(tm){
if(tm){ const car=Opponents.build(tm); if(car) return car; }
const g=new THREE.Group(), name=tm&&tm.team||"";
let h=0; for(let i=0;i<name.length;i++) h=(h*31+name.charCodeAt(i))>>>0;
const r=(k)=>((h>>>(k*3))%97)/96;   // チームごとに決まる 0〜1 の値
const key=Object.keys(this.TEAM_COLOR).find(k=>name.toUpperCase().includes(k));
const accent= key? this.TEAM_COLOR[key] : new THREE.Color().setHSL(((tm&&tm.hue)||h%360)/360,0.7,0.45).getHex();
const L=4.5+0.45*r(1), cw=0.42+0.08*r(2), pw=0.82+0.12*r(3), hw=0.5+0.1*r(4);
// カタマラン (半分ほどのチーム): 細い胴体 2 本、キャノピーは左右どちらかの胴体の上
const cat= key==="TOKAI"||key==="SONNENWAGEN"||key==="WESTERN SYDNEY"||key==="ECLIPSE"||(!key&&r(12)<0.5), cd=0.52+0.08*r(13), cs=0.46, csd=(r(14)<0.5?-1:1);
const sc=(arr,f)=>arr.map(([u,v])=>[u,v*f]);
const BD={L, noOpening:true, cat:cat?{d:cd,s:cs}:null, canopyOffset:cat?csd*cd:0, noLogo:true, canopyCol:r(11)<0.6?0xeceef1:0x111316, accent, base:(key? key==="INNOPTUS" : r(5)<0.15)?0x24262b:0xeceef1, orangeU:0.08+0.08*r(6), skirtZ:0.26,
 canopy:{x:L*(0.3+0.12*r(7)),len:1.3+0.3*r(8),w:cw,top:1.05+0.12*r(9)}, 
 profiles:{halfW:sc([[0,.001],[.05,.16],[.16,.44],[.30,.62],[.45,.85],[.60,.90],[.75,.86],[.90,.78],[1,.70]],pw/0.9),
  hullW:sc([[0,.001],[.06,.10],[.16,.30],[.30,.44],[.50,.58],[.70,.52],[.85,.40],[1,.26]],hw/0.58)}};
const Y=buildYATA(BD); g.add(Y.group);
// ゼッケン: 国旗 + 番号 (番号がないチームは車名の頭文字)。胴体の両側
const cv=document.createElement("canvas"); cv.width=256; cv.height=96; const c=cv.getContext("2d");
c.fillStyle="#fbfbf7"; c.fillRect(0,0,256,96); c.strokeStyle="#111"; c.lineWidth=4; c.strokeRect(2,2,252,92);
if(tm&&tm.cc&&typeof HV!=="undefined"&&HV.flag) try{ HV.flag(c,tm.cc,12,22,72,52); }catch(e){}
c.fillStyle="#111"; c.font="900 58px 'Chakra Petch',Arial,sans-serif"; c.textAlign="center"; c.textBaseline="middle";
c.fillText(String(tm&&(tm.no||(tm.car||"").replace(/[^A-Za-z0-9]/g,"").slice(0,3).toUpperCase())||""),170,52);
const tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding;
for(const sd of [-1,1]){ const pl=new THREE.Mesh(new THREE.PlaneGeometry(0.46,0.17),new THREE.MeshBasicMaterial({map:tx})); pl.position.set(sd*(cat? cd+hw*cs+0.02 : hw+0.03),0.36,0.1); pl.rotation.y=sd*Math.PI/2; g.add(pl); }
g.userData.top=Y.tilt; g.userData.hullM=null; g.userData.tiltSign=-1;
if(typeof Glare!=="undefined") Glare.attach(g,[-0.22,0.22].map(x=>({p:[x,0.45,-L/2+0.35],f:[0,0,-1],role:"head",s:0.8})).concat([-0.25,0.25].map(x=>({p:[x,0.55,L/2+0.02],f:[0,0,1],role:"tail",s:0.8}))));   // 灯火のグレア
return g;
},
/* 画質を「低」に下げたとき: 物理ベースの材質 (クリア塗装・透過) を軽い材質に置き換え、路面の凹凸マップを外す */
lighten(){
 if(this.streetProbe){ this.streetProbe.dispose(); this.streetProbe=null; }
 if(!this.scene) return; const map=new Map();
 const lite=(m)=>{ if(!m) return m; if(map.has(m)) return map.get(m); let n=m;
  if(m.isMeshPhysicalMaterial){ n=new THREE.MeshStandardMaterial({color:m.color,map:m.map,roughness:Math.max(0.35,m.roughness),metalness:Math.min(0.5,m.metalness),side:m.side,
    transparent:m.transparent||m.transmission>0,opacity:m.transmission>0?0.55:m.opacity,depthWrite:m.depthWrite,envMapIntensity:0.4,vertexColors:m.vertexColors}); }
  else if(m.isMeshStandardMaterial&&(m.normalMap||m.roughnessMap)){ m.normalMap=null; m.roughnessMap=null; m.needsUpdate=true; }
  if(n!==m&&m.onBeforeCompile&&m.userData&&m.userData.canopyMask!=null){ n.onBeforeCompile=m.onBeforeCompile; n.customProgramCacheKey=m.customProgramCacheKey; n.userData.canopyMask=m.userData.canopyMask; }   // キャノピーの窓の切り分けを残す
  map.set(m,n); return n; };
 this.scene.traverse(o=>{ if(!o.isMesh||!o.material) return; o.material= Array.isArray(o.material)? o.material.map(lite) : lite(o.material); });
 const cm=this.canopyMesh; if(cm&&cm.userData.extMat) cm.userData.extMat= Array.isArray(cm.userData.extMat)? cm.userData.extMat.map(lite) : lite(cm.userData.extMat);
 if(this.scene.environment&&typeof EnvLight!=="undefined") EnvLight.t=Infinity;   // 映り込みの作り直しも止める
},
/* チームの車 (一度作ったら使い回す) */
aiMesh(tm){ let m=this.aiMeshes.get(tm); if(!m){ m=this.mkAICar(tm); m.visible=false; this.scene.add(m); this.aiMeshes.set(tm,m); } return m; },
updateAITeams(es,dtR){
if(P.mode!=="race"||!es.teams||!this.aiPool){ if(this.aiPool) this.aiPool.forEach(sl=>{ if(sl.mesh) sl.mesh.visible=false; if(sl.lead){ sl.lead.visible=false; sl.chase.visible=false; } }); return; }
this.relK=Route.scaleAt(es.km);
/* 位置と速さは TeamCars (js/render/teams.js): 近くのチームは画面上の車として動く */
const shown=TeamCars.update(this,es,dtR);
for(const sl of this.aiPool){ if(!shown.some(o=>o.tm===sl.team)){ sl.team=null; if(sl.mesh) sl.mesh.visible=false; sl.mesh=null; if(sl.lead){ sl.lead.visible=false; sl.chase.visible=false; } } }
for(const o of shown){
let sl=this.aiPool.find(x=>x.team===o.tm)||this.aiPool.find(x=>!x.team);
if(!sl) break;
if(sl.team!==o.tm){ sl.team=o.tm; sl.mesh=this.aiMesh(o.tm); }
sl.mesh.visible=true; sl._s=this.s+o.rel; sl._sL=sl._sC=null;
const rp=this.roadPoint(clamp(this.s+o.rel,0,this.road.builtS-this.SEG));
const stopped=o.tm.status==="run"&&!(o.tm.vNow>0.5)&&o.tm.latV<-(rp.L+1);   // CS・夜: 道の外に止めて、アッパーカウルを傾ける
const nx=Math.cos(rp.h), nz=Math.sin(rp.h);
sl.mesh.position.set(rp.x+nx*o.tm.latV,rp.y,rp.z+nz*o.tm.latV);
sl.mesh.rotation.set(Math.atan(rp.g||0),-rp.h,0,"YXZ");
Opponents.brake(sl.mesh,o.braking);
/* 他チームも 前方車 + ソーラーカー + 後方車 の隊列 (止まっているときは同じく道の外に並べる) */
if(!sl.lead){ sl.lead=this.mkVan(0xf4f4f4); sl.chase=this.mkVan(0xc9ced6); this.scene.add(sl.lead,sl.chase); }
{ const dnf=o.tm.status==="dnf", put=(m,ds,lat)=>{ const q=this.roadPoint(clamp(this.s+o.rel+ds,0,this.road.builtS-this.SEG)), cx=Math.cos(q.h), cz=Math.sin(q.h); m.position.set(q.x+cx*lat,q.y,q.z+cz*lat); m.rotation.set(Math.atan(q.g||0),-q.h,0,"YXZ"); m.visible=!dnf; };
  const latC= stopped? o.tm.latV-1.2 : o.tm.latV, same=!stopped&&!o.tm.passing&&Math.abs(latC-this.lateral)<2.2;
  // 同じ車線で自車をはさむときは、自車から 12 m 以上離れる所まで隊列を詰める (入らなければその車は出さない)
  let dL=stopped?9:70, dC=stopped?-9:-24;
  if(same&&o.rel<0) dL=Math.min(dL,-o.rel-12); if(same&&o.rel>0) dC=Math.max(dC,-(o.rel-12));
  put(sl.lead,dL,latC); put(sl.chase,dC,latC); sl._sL=sl._s+dL; sl._sC=sl._s+dC; if(dL<8) sl.lead.visible=false; if(dC>-8) sl.chase.visible=false; }
const top=sl.mesh.userData.top; if(top){ const tw=stopped&&o.tm.status==="run"? 0.6*(sl.mesh.userData.tiltSign||-1) : 0; top.rotation.z=lerp(top.rotation.z,tw,clamp(dtR*2,0,1)); }   // 充電: アッパーカウルだけ傾ける
Opponents.range(sl.mesh,this.camera.position.distanceTo(sl.mesh.position));
}   // 自車との接触は当たり判定 (dynColliders) が見る
if(es.camp||es.stopTimer>0||es.fire) return;
/* 前の遅いチームに目標の速さを聞く: 相手の今の速さと、自車が出したい速さ (指示の速さ・自動運転の設定) で比べる。
 相手の隊列の後端 (後方車) まで 200 m 以内なら、間に自車の前方誘導車がいても聞く (自車が既に相手に合わせて遅くなっていても聞ける) */
const wantKmh=this.wantKmh(es);
this.otTick(es,dtR);
const ahead=shown.find(o=>o.rel-TeamCars.REAR>0&&o.rel-TeamCars.REAR<200&&o.tm.status==="run"&&!o.tm.passing&&!o.tm.otGo&&Math.abs((o.tm.latV??-2.4)+2.4)<1.5);
if(ahead&&wantKmh>(ahead.tm.vNow||0)+5){
const tm=ahead.tm;
tm.askCd-=dtR;
if(tm.askCd<=0&&!tm.otPending&&!tm.otGo&&!(typeof OTP!=="undefined"&&OTP.active)){
this.askOvertake(tm);
}
}
if(!OT.active){
const behind=shown.find(o=>o.rel<-6&&o.rel>-160&&o.tm.status==="run"&&o.tm.spd>es.v*3.6+3&&!o.tm.passing&&!(o.tm.holdT>0));
if(behind){
behind.tm.reqCd-=dtR;
if(behind.tm.reqCd<=0){
behind.tm.reqCd=55;
OT.ask(behind.tm);
}
}
}
},
/* 前のチームに目標の速さを聞く (自動で、またはエネマネ欄のボタンから)。相手は車線と速さを保ったまま (寄らない・落とさない)。
 返事を見てプレイヤーが追い越すか決める (OTP)。追い越すなら対向車線 (右) を使う */
askOvertake(tm){
 if(!tm||tm.otPending||tm.otGo) return false;
 tm.otPending=true; tm.askCd=60;
 Radio.push(`What's your target speed? (→${tm.name})`,"我々");
 setTimeout(()=>{ tm.otPending=false; const es=Engine.st; if(tm.status!=="run"||!es) return;
  const tgt=Math.round(tm.vSet!=null? Math.min(tm.vSet,speedLimitAt(tm.km)) : (tm.vNow||0));
  Radio.push(`Our target speed is ${tgt} km/h.`,tm.name);
  if(typeof OTP!=="undefined") OTP.ask(tm,tgt,this.wantKmh(es),this.oppClear(this.s));
 },1600);
 return true;
},
/* 自車の目標の速さ [km/h]: 今の速さ・指示の速さ・自動運転の設定のうち最も速いもの */
wantKmh(es){ return Math.max(es.v*3.6,(typeof Orders!=="undefined"&&Orders.cur&&Orders.cur.v)||0,typeof AutoDrive!=="undefined"&&AutoDrive.on? (AutoDrive.vSet||70) : 0); },
/* 追い越すと決めたチーム (tm.otGo) と、その画面上の車 {tm, a}。なければ null */
otTarget(){ if(typeof TeamCars==="undefined") return null; for(const [tm,a] of TeamCars.ag) if(tm.otGo) return {tm,a}; return null; },
/* 追い越しの終わり: 後方車まで相手の隊列の前に出て車線に戻った・相手が画面から消えた・止まった・5 分たった */
otTick(es,dtR){ if(typeof TeamCars==="undefined"||!es.teams) return;
 for(const tm of es.teams){ if(!tm.otGo) continue; tm.otT=(tm.otT||0)+dtR;
  const a=TeamCars.ag.get(tm), done=!!a&&this.s-32-2.4>a.s+TeamCars.FRONT+5&&this.lateral<-1.2&&this.chaseLat<-1.2;
  if(done||!a||a.off||tm.status!=="run"||tm.otT>300){ tm.otGo=false; tm.askCd= done? 120 : 60; if(done) Radio.push(`${tm.name} を追い越しました。`,"後方車"); } } },
/* 対向のロードトレインがまだ自車の隊列 (後方車) とすれ違っていない */
oncomingAt(s){ const r=Math.min(s,this.s-40)-60; return this.roadTrains.some(rt=>rt.sVis>r); },
/* s から対向車線へ出てよい: 片側 1 車線・町の外・先 500 m に急なカーブなし・対向のロードトレインなし・右の車線で追い越し中の車なし */
oppClear(s){ const rp=this.roadPoint(clamp(s,0,this.road.builtS-this.SEG)); if(rp.m1>0.3||rp.ow||rp.L>6) return false;
 if(Route.inZone(clamp(this.kmOfS(s),0,TOTAL_KM))) return false;
 const [cp,cn]=this.maxCurv(s+250,250); if(Math.max(cp,cn)>=1/350) return false;
 if(this.oncomingAt(s)) return false;
 if(typeof Traffic!=="undefined"&&Traffic.passing()) return false;
 if(typeof TeamCars!=="undefined"&&[...TeamCars.ag.values()].some(b=>b.mode==="pass")) return false;
 return true; },
/* 自車の隊列 (前方誘導車・自車・後方車) が対向車線にいる */
oppBusy(){ return this.leadLat>0.6||this.leadLatT>0||this.lateral>0.6||this.chaseLat>0.6; },
/* 前にいるいちばん近いチーム (隊列の後端まで range m 以内、走っていて道を譲っていない) */
teamAhead(range){
 let best=null; if(typeof TeamCars==="undefined") return null;
 for(const [tm,a] of TeamCars.ag){ if(a.off||tm.status!=="run"||tm.passing) continue; const g=a.s-TeamCars.REAR-this.s; if(g<=0||g>range) continue; if(!best||g<best.g) best={tm,g}; }
 return best;
},
/* ---- 視覚距離 s ⇔ ルート km ---- */
kmOfS(s){ return clamp(Route.kmAtVis(this.visOrigin+s),0,TOTAL_KM); },
sOfKm(km){ return Route.vis(km)-this.visOrigin; },
/* ルートノートの動作 → 曲率プログラム [{len, k}] */
turnProgram(m){
 const D=Math.PI/180, arc=(deg,r)=>({len:Math.abs(deg*D)*r, k:deg*D/(Math.abs(deg*D)*r)});
 switch(m.turn){
  case "L": return [arc(-90,12)];
  case "R": return [arc(90,12)];
  case "veerL": return [arc(-30,40)];
  case "veerR": return [arc(30,40)];
  case "uturn": return [arc(90,9),{len:8,k:0},arc(90,9)];
  case "rab": { const c=m.exit==="R"?180:m.exit==="L"?0:90; return [arc(-40,14),arc(c+80,13),arc(-40,14)]; }
  default: return [];   // keepS/keepL/keepR: 進路は直進 (分岐だけ作る)
 }
},
advanceGen(sNext){
const g=this.gen;
const km=this.kmOfS(sNext);
const zone=Route.real(km);
// 地形の勾配
g.gradeRemain-=this.SEG;
if(g.gradeRemain<=0){
 const mid=(km>950&&km<2150), hilly=P.event&&typeof EventGame!=="undefined"&&EventGame.hilly&&!zone;   // イベントの Port Augusta 区間: 激しいアップダウン
 const flatBias= hilly?0.15:zone?1:(mid?0.75:0.45);
 if(hilly&&Math.random()>flatBias){ g.targetGrade=(Math.random()<0.5?-1:1)*(0.025+Math.random()*0.03); g.gradeRemain=150+Math.random()*250; }
 else if(Math.random()<flatBias){ g.targetGrade=0; g.gradeRemain=400+Math.random()*1400; }
 else{ const mag= mid?(0.004+Math.random()*0.010):(0.006+Math.random()*0.018);
  g.targetGrade=(Math.random()<0.5?-1:1)*mag; g.gradeRemain=150+Math.random()*650; }
 if(this.genY>(hilly?45:25)) g.targetGrade=Math.min(g.targetGrade,-0.006);
 if(this.genY<-(hilly?45:25)) g.targetGrade=Math.max(g.targetGrade,0.006);
}
// 実際の勾配に沿わせる (イベントの起伏区間と町の区間を除く)
if(typeof Geo!=="undefined"&&Geo.ok&&P.mode==="race"&&!(P.event&&EventGame.hilly)&&!(zone&&OsmRoute.townAt(km))){
 g.targetGrade=clamp(Geo.grade(km),-0.08,0.08); g.gradeRemain=this.SEG;
 if(this.genY>60) g.targetGrade=Math.min(g.targetGrade,-0.002); if(this.genY<-60) g.targetGrade=Math.max(g.targetGrade,0.002); }
// 縦断の曲率は半径 1 万 m 程度 (勾配変化 0.0001/m)。急だと坂の頂上の先の道路が数十 m で見えなくなる
g.grade+=clamp(g.targetGrade-g.grade,-0.0001,0.0001)*this.SEG*(zone?0.3:1)*(P.event&&typeof EventGame!=="undefined"&&EventGame.hilly&&!zone?5:1);
// OSM の町区間 (等倍) は平坦: 道路が同じ場所を再び通るので、高さがずれると地形が別の区間の道路を覆う
if(P.mode==="race"&&zone&&OsmRoute.townAt(km)){ g.grade*=0.85; g.targetGrade=0; g.gradeRemain=Math.max(g.gradeRemain,200); }
this.genY=(this.genY||0)+g.grade*this.SEG;
// OSM の町区間: 等倍ゾーン内は実形状 (方位 = osmOff + H(km))。ゾーン外 (圧縮区間) は直線で、次のゾーンで合わせ直す
const kmPrev=this.lastGenKm, lastH=this.road.pts[this.road.pts.length-1].h;
const town= P.mode==="race"&&!this.prog? OsmRoute.townAt(km) : null;
let osmCurv=null;
if(town&&zone){
 if(this.osmTown!==town){ this.osmTown=town; this.osmOff=lastH-OsmRoute.H(town,km); osmCurv=0; }
 else osmCurv=(OsmRoute.H(town,km)-OsmRoute.H(town,kmPrev))/this.SEG;
}else if(town) osmCurv=0;
if(!(town&&zone)) this.osmTown=null;
// ルートノートの右左折: 区間に入ったら曲率プログラムを実行 (OSM 区間の動作は実形状に含まれる)
if(!this.prog&&P.mode==="race"){
 const m=RP_MANEUVERS.find(m=>m.km>kmPrev-1e-9&&m.km<=km&&!this.doneMan.has(m));
 if(m){ this.doneMan.add(m);
  const osm=m.osm&&osmCurv!==null&&this.osmTown===m.osm;
  if(!osm){ this.prog=this.turnProgram(m).map(p=>({...p})); g.curv=0; g.targetCurv=0; g.curvRemain=60; osmCurv=null; this.osmTown=null; }
  this.junctions.push({s:sNext,km:m.km,m,osm,h: osm&&m.osmHin!=null? this.osmOff+m.osmHin : lastH}); }
}
this.lastGenKm=km;
if(this.prog&&this.prog.length){
 const p=this.prog[0]; p.len-=this.SEG; const k=p.k; if(p.len<=0) this.prog.shift(); if(!this.prog.length){ this.prog=null; this.geoHold=km+0.6; }   // 曲がったあとしばらくは実際の方位に合わせない (同じ曲がりを二重にしない)
 return {grade:g.grade,curv:k};
}
if(town&&km<=0){ const c=DarwinSq.approach(this.sOfKm(0)-sNext); if(c!=null){ osmCurv=c; this.osmOff=lastH+c*this.SEG; } }   // スタートの後ろは広場の向き (Mitchell Street の延長)
if(osmCurv!==null){ g.curv=0; g.targetCurv=0; g.curvRemain=60; this.geoOff=null; return {grade:g.grade,curv:osmCurv}; }
// 町の外: 画面の道の向きを実際の道の方位 (なめらかにしたもの) に少しずつ合わせる。
// 圧縮区間 (画面 1 m = 実際の数十 m) では実際の曲がりをそのまま描くと急になりすぎるので、曲がりの強さに上限を付ける
if(typeof Geo!=="undefined"&&Geo.ok&&P.mode==="race"&&!(P.event&&typeof EventGame!=="undefined"&&EventGame.hilly)){
 if(this.geoHold!=null&&km<this.geoHold){ g.curv=0; return {grade:g.grade,curv:0}; }
 // 時間 ×1 (実寸) で道路の細かい形があれば、OSM の線のカーブをほぼそのまま (前後 100 m の方位・半径 120 m まで)
 const fine=Route.base<=1&&Geo.shape, w=fine?0.1:zone?0.3:1.5, B=fine? Geo.sBearing(km,w) : (()=>{ const a=Math.max(0,km-w), b=Math.min(TOTAL_KM,km+w), la=Geo.lat(a), lb=Geo.lat(b); return Math.atan2((Geo.lon(b)-Geo.lon(a))*Math.cos(la*Math.PI/180),lb-la); })();
 if(this.geoOff==null||this.geoHold!=null){ this.geoOff=lastH-B; this.geoHold=null; }
 const err=Math.atan2(Math.sin(this.geoOff+B-lastH),Math.cos(this.geoOff+B-lastH)), kmax=fine?1/120:zone?1/150:1/450;
 const curv=clamp(err/(fine?25:zone?40:120),-kmax,kmax); g.curv=curv; return {grade:g.grade,curv};
}
// 等倍ゾーン(町中)は直線、それ以外は緩いカーブを自動生成
g.curvRemain-=this.SEG;
if(g.curvRemain<=0){
 const tp=townProx(km), towny=tp<12, mid=(km>950&&km<2150);
 const straightBias= zone?1:(mid?0.85:(towny?0.35:0.65));
 if(Math.random()<straightBias){ g.targetCurv=0; g.curvRemain=towny?150+Math.random()*300:600+Math.random()*1800; }
 else{ const r= towny?(220+Math.random()*500):(900+Math.random()*1800);
  g.targetCurv=(Math.random()<0.5?-1:1)/r; g.curvRemain=120+Math.random()*380; }
}
g.curv+=clamp(g.targetCurv-g.curv,-0.00002,0.00002)*this.SEG;
return {grade:g.grade,curv:g.curv};
},
ensureRoad(upTo,stream=false){   // 作った区画の数を返す
const r=this.road, CHUNK=200;
// OSM の町区間では、町の終わりまで道路の形を先に作る (ループ・往復で後から通る区間の上に景観を置かないため)
let ahead=upTo+CHUNK+900;
if(P.mode==="race"){ const kA=this.kmOfS(upTo), kB=this.kmOfS(ahead+300);
 for(const t of OsmRoute.towns) if(t.km1>kA&&t.km0<kB&&Route.real(Math.max(t.km0,kA))) ahead=Math.max(ahead,Math.min(this.sOfKm(t.km1)+60,upTo+12000)); }
// ゴールの先は道を作らない (公園の構内路は RP_FINISH_PARK.after m で終わる)
const sEnd= P.mode==="race"&&typeof RP_FINISH_PARK!=="undefined"? this.sOfKm(TOTAL_KM)+RP_FINISH_PARK.after : Infinity;
if(ahead>sEnd) ahead=sEnd;
const nOld=r.pts.length;
while(r.builtS<ahead){
const last=r.pts[r.pts.length-1];
const sN=r.builtS+this.SEG;
const gen=this.advanceGen(sN);
const km=this.kmOfS(sN);
const macroSlope=Route.real(km)?0:profileAt(km).slope;
const grade0=gen.grade+macroSlope;
const h=last.h+gen.curv*this.SEG;
// 路面高さ = 地形に沿った基準高さ yb + 立体交差の持ち上げ bh (等倍ゾーン内のみ)
const yb=(last.yb!=null?last.yb:last.y)+grade0*this.SEG;
const bm= P.mode==="race"? (Route.real(km)&&OsmRoute.bumpAt(km))||OsmRoute.gsepBump(km) : null, bh=bm?bm.h:0;
const y=yb+bh, grade=grade0+(bh-(last.bh||0))/this.SEG;
const x=last.x+Math.sin(h)*this.SEG;
const z=last.z-Math.cos(h)*this.SEG;
const pr= P.mode==="race"? OsmRoute.profAt(km) : OsmRoute.DEF_PROF;
const wt= P.mode==="race"&&Route.real(km)? OsmRoute.waterAt(km) : null;
r.pts.push({x,z,y,h,g:grade,c:gen.curv,L:pr.L,m1:pr.m1,R:pr.R,ow:pr.ow,dual:pr.dual,hw:pr.hw||0,yb,bh,deck:!!(bm&&bm.deck)||!!wt,wd:wt?wt.depth*wt.edge:0});
r.builtS=sN;
}
if(r.pts.length>nOld&&typeof Scenery!=="undefined"&&Scenery.capOldGround) Scenery.capOldGround(this,nOld);   // 新しくできた本線の上に、前に作った地面がかぶらないように
while(true){
const lastEnd=r.chunks.length? r.chunks[r.chunks.length-1].endS:0;
const tail=r.builtS>=sEnd-this.SEG&&lastEnd<r.builtS-this.SEG;   // 道の終わり: 残りを短いチャンクで作る
if(!tail&&(lastEnd>=upTo || lastEnd+CHUNK>r.builtS)) break;
const e1= tail? Math.min(lastEnd+CHUNK,r.builtS) : lastEnd+CHUNK;
const mesh=this.buildRoadChunk(lastEnd,e1);
r.chunks.push({startS:lastEnd,endS:e1,mesh,branches:mesh.userData.branches||[]});
this.scene.add(mesh);
// 通常走行での先読みは 1 フレーム 1 区画。開始・ジャンプ直後と近くの当たり判定を優先。
if(stream&&e1>=this.s+1000) break;
}
while(r.chunks.length&&r.chunks[0].endS<this.s-400){
const c=r.chunks.shift();
this.scene.remove(c.mesh);
c.mesh.traverse(ch=>{ if(ch.geometry) ch.geometry.dispose(); }); Thrift.signs(this);
for(const b of c.branches){ const i=this.branches.indexOf(b); if(i>=0) this.branches.splice(i,1); }
if(typeof Collide!=="undefined") Collide.removeOwner(c.mesh);
}
},
roadPoint(s){
const r=this.road;
const i=clamp(Math.floor(s/this.SEG),0,r.pts.length-2);
const t=clamp((s-i*this.SEG)/this.SEG,0,1);
const a=r.pts[i], b=r.pts[i+1];
let dh=b.h-a.h;
return { x:lerp(a.x,b.x,t), y:lerp(a.y,b.y,t), z:lerp(a.z,b.z,t), h:a.h+dh*t, g:lerp(a.g,b.g,t), c:lerp(a.c||0,b.c||0,t),
 L:lerp(a.L||5,b.L||5,t), m1:lerp(a.m1||0,b.m1||0,t), R:lerp(a.R||5,b.R||5,t), ow:t<0.5?!!a.ow:!!b.ow, dual:t<0.5?!!a.dual:!!b.dual, hw:lerp(a.hw||0,b.hw||0,t),
 bh:lerp(a.bh||0,b.bh||0,t), deck:t<0.5?!!a.deck:!!b.deck, wd:lerp(a.wd||0,b.wd||0,t) };
},
/* 区間 [s-w, s+w] の最大曲率 (地形帯の内側クランプ用) */
maxCurv(s,w){
 const r=this.road, i0=clamp(Math.floor((s-w)/this.SEG),0,r.pts.length-1), i1=clamp(Math.ceil((s+w)/this.SEG),0,r.pts.length-1);
 let mp=0, mn=0; for(let i=i0;i<=i1;i++){ const c=r.pts[i].c||0; if(c>mp) mp=c; if(-c>mn) mn=-c; }
 return [mp,mn];
},
buildRoadChunk(s0,s1){ return Scenery.buildChunk(this,s0,s1); },
/* 現在kmで道路と景観を作り直す (スタート/ワープ/デバッグ用) */
resetRoad(ahead=1500){   // ahead: すぐ作る先の距離 [m] (イベントの地点移動は暗転中に少しずつ作るので短く)
 if(typeof Relief!=="undefined") Relief.begin();
 if(this.road&&this.road.cbd) Adelaide.release(this);
 if(this.road) for(const c of this.road.chunks){ this.scene.remove(c.mesh); c.mesh.traverse(ch=>{ if(ch.geometry) ch.geometry.dispose(); }); }
 if(typeof Collide!=="undefined") Collide.clear();
 const es=Engine.st, km=es?es.km:0;
 this.road={pts:[{x:0,z:0,y:0,h:0,g:0,c:0,L:5,m1:0,R:5}],builtS:0,chunks:[]}; if(typeof Scenery!=="undefined") Scenery._bld=[];
 this.branches=[]; this._medPads=[]; this.junctions=[]; this.prog=null; this.doneMan=new Set(); this.lastGenKm=-1; this.osmTown=null; this.geoOff=null; this.geoHold=null;
 this.s=320; this.visOrigin=Route.vis(km)-this.s;
 // 現在地より手前の動作は実行済み扱い
 for(const m of RP_MANEUVERS) if(m.km<this.kmOfS(0)) this.doneMan.add(m);
 this.lastGenKm=this.kmOfS(0);
 this.lateral=-2.4; this.relHeading=0; this.prevRoadH=0; this.genY=0;
 this.gen={grade:0,targetGrade:0,gradeRemain:400,curv:0,targetCurv:0,curvRemain:600};
 for(const [,e] of this.lmMap) this.removeLandmark(e); this.lmMap.clear();
 this.ensureRoad(this.s+ahead); Horizon.lastKm=-1e9;
 const p=this.roadPoint(this.s);
 this.cx=p.x+Math.cos(p.h)*this.lateral; this.cz=p.z+Math.sin(p.h)*this.lateral; this.ch=p.h; this.tire=null; this.susp=null; this._gt=null; this.tipA=0; this.tipW=0; this.rollX=undefined; this.rollXd=0; this.tumble=null; if(typeof Skid!=="undefined"){ Skid.clear(); Ruts.clear(); if(typeof Scrape!=="undefined") Scrape.clear(); } if(typeof Crash!=="undefined") Crash.clear(); if(typeof WetTrk!=="undefined") WetTrk.clear(); this.sink=0; this.pushOn=false; this.stuckT=0; this.soilA=0; this.tipA=0; this.tipW=0; this.iProj=Math.floor(this.s/this.SEG);
 this.onBranch=null;
},
/* 本線への射影 (直前インデックス近傍のみ探索: 折り返しで反対側に飛ばない) */
project(x,z){
 const P=this.road.pts, n=P.length; let best=null, bd=1e18;
 const i0=clamp(this.iProj-30,0,n-2), i1=clamp(this.iProj+30,0,n-2);
 for(let i=i0;i<=i1;i++){
  const a=P[i], b=P[i+1], dx=b.x-a.x, dz=b.z-a.z, L2=dx*dx+dz*dz||1;
  const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/L2,0,1), px=a.x+dx*t, pz=a.z+dz*t;
  const d=(x-px)**2+(z-pz)**2+Math.abs(i-this.iProj)*0.02;
  if(d<bd){ bd=d; best={i,t,px,pz}; }
 }
 const a=P[best.i], b=P[best.i+1];
 const h=a.h+(b.h-a.h)*best.t;
 const lat=(x-best.px)*Math.cos(h)+(z-best.pz)*Math.sin(h);
 return {s:(best.i+best.t)*this.SEG, lat, h, i:best.i};
},
/* 分岐道路への距離 */
branchAt(x,z){
 let hit=null, bd=1e9;
 for(const b of this.branches){
  if(b.carriage||Math.abs(b.sJ-this.s)>b.len+80) continue;
  const P=b.pts;
  for(let i=0;i<P.length-1;i++){
   const a=P[i], c=P[i+1], dx=c.x-a.x, dz=c.z-a.z, L2=dx*dx+dz*dz||1;
   const t=clamp(((x-a.x)*dx+(z-a.z)*dz)/L2,0,1), d=Math.hypot(a.x+dx*t-x,a.z+dz*t-z);
   if(d<bd){ bd=d; hit={b,i,t,d,y:a.y+(c.y-a.y)*t,along:(i+t)*b.step}; }
  }
 }
 if(hit&&hit.d<=hit.b.half+1.2) return hit;
 // 隅切り (交差点の角の舗装) の上も分岐の一部
 for(const b of this.branches){ if(Math.abs(b.sJ-this.s)>60) continue;
  for(const f of b.fillets||[]){ if(Math.hypot(f.C[0]-x,f.C[1]-z)<8.5) return {b,i:0,t:0,d:0,y:b.pts[0].y,along:0}; } }
 return null;
},
/* 片輪が浮いた・擦れたときの演出と影響: 擦れ (火花・擦れる音・擦り跡・ハンドルの振動・減速・車体の傷)、着地と底が当たる衝撃 */
tipFx(es,R,vv,dtR){
 const dir=R.dir||1, ch=this.ch, fx=Math.sin(ch), fz=-Math.cos(ch), rx=Math.cos(ch), rz=Math.sin(ch), gy=this.car? this.car.position.y : 0;
 const thump=(k)=>{ k=clamp(k,0,1.5); if(k<0.15) return; Snd.thump(0.5+k*0.6); if(typeof FFB!=="undefined"&&FFB.kick) FFB.kick(0.4+0.4*Math.min(1,k),0.6,180); if(typeof Crash!=="undefined") Crash.shake=Math.max(Crash.shake||0,0.02+0.03*Math.min(1,k)); };
 if(this.touchV>0){ thump(this.touchV*2.5); this.touchV=0; }   // 浮いた車輪が戻る
 if(this.landV>0){ thump(this.landV*3); if(typeof Crash!=="undefined") Crash.burst("sparks",this.cx+rx*dir*0.62-fx*1.3,gy+0.05,this.cz+rz*dir*0.62-fz*1.3,fx,fz,vv*0.6,Math.round(18*Math.min(1.5,this.landV*3))); this.landV=0; }   // 底が当たる
 if(es.scraping){
  const k=Math.min(1,vv/12), px=this.cx+rx*dir*0.62-fx*1.3, pz=this.cz+rz*dir*0.62-fz*1.3;   // 擦れる所: 後ろ寄りの底の角 (外側)
  this.scrapeT=(this.scrapeT||0)+dtR; es.v=Math.max(0,es.v-1.4*dtR);   // 底と路面の摩擦 (底に約 3 割の重さ、摩擦係数 0.45)
  if(typeof Crash!=="undefined"){ this._spk=(this._spk||0)+dtR*90*k; const n=Math.floor(this._spk); if(n>0){ this._spk-=n; Crash.burst("sparks",px,gy+0.04,pz,fx,fz,vv*0.55,n); } Crash.shake=Math.max(Crash.shake||0,0.012*k); }
  if(typeof FFB!=="undefined"&&FFB.kick){ this._ffbT=(this._ffbT||0)-dtR; if(this._ffbT<=0){ this._ffbT=0.12; FFB.kick(0.25+0.35*k,0.7,140); } }
  if(P.event){ if(!this._scrapeHit&&typeof EventGame!=="undefined"){ this._scrapeHit=true; EventGame.onHit({level:"light"}); } }
  else if(es.damage){ const add=Math.min(0.006*dtR*k,Math.max(0,0.08-(es.scrapeDmg||0))); es.damage.aero+=add; es.scrapeDmg=(es.scrapeDmg||0)+add;   // 擦った分だけ車体の底が削れる (空気抵抗 最大 +8 %)
   if(!(this._scrapeMsgT>0)){ this._scrapeMsgT=12; Radio.push("車体が路面を擦っています!ハンドルを戻して、ゆっくり減速。","後方追走車",{speak:true}); toast("⚠ 車体が路面を擦っています","#f59e0b"); } }
  this._scrapeAt={x:px,z:pz,dir}; }
 else { this._scrapeHit=false; this._spk=0; this._scrapeAt=null; }
 if(this._scrapeMsgT>0) this._scrapeMsgT-=dtR;
 if(typeof Scrape!=="undefined") Scrape.frame(this.scene,this.cx,gy,this.cz,ch,es.scraping? [{px:-1.3,py:dir*0.62}] : null,()=>1);
},
/* 横転の危険度と片輪の浮き・車体の擦れ。
 ・転倒させる力と踏ん張る力の比 (VehDyn.roll: 横風 + 旋回の横 G) を、車体のロールの揺り返し (固有振動数 ROLL_DEF.dyn.hz・減衰比 zeta) に通す。
   急にハンドルを切ると一瞬行き過ぎる (荷重が抜ける) ので、定常では浮かない横 G でも片輪が浮く (実車でも切りすぎで浮いた)
 ・比が 1 を超えると、外側の車輪を結ぶ線のまわりに車体が回る (tipA)。転倒させる力と、傾くほど小さくなる踏ん張る力 W·(d·cosθ − h·sinθ) の差で回転が速く・遅くなる
 ・約 24° (ROLL_DEF.scrape: 車体の底の角) で底が路面に着く → そこが新しい支点になり、それ以上は倒れにくい (擦りながら滑る。2025 年の映像)。
   底の角のまわりでも踏ん張れないほど強いと横転 (重心が底の角の真上を越える) */
tipRisk(es,vv,shield,dtR){
 const Rr=VehDyn.roll(es,-((es.lastCross||0)+(es.gustCross||0)),vv,shield), D=ROLL_DEF.dyn, om=2*Math.PI*D.hz, n=Math.max(1,Math.ceil(dtR/0.004)), dt=dtR/n;
 // 車体 (ばね上) がばねの上で外へ傾いた分、重心が外へ寄って踏ん張れる幅が減る (ロール軸から重心までの高さ × sin ロール角)
 const Sp=typeof Susp!=="undefined"? Susp.params() : null, ph=this.susp&&Number.isFinite(this.susp.ph)? this.susp.ph : 0, dd=Rr.half||0.3;
 const shift=Sp? clamp((Sp.h-Sp.hRA)*Math.sin(ph)*(Sp.ms/Sp.m),-0.4*dd,0.4*dd) : 0;
 const raw= Number.isFinite(Rr.mw)? Rr.mw+Rr.mc*(D.turnK||1) : (Rr.risk||0)*(Rr.dir||1), tgt= Math.sign(shift)===Math.sign(raw)? raw*dd/(dd-Math.abs(shift)) : raw*dd/(dd+Math.abs(shift)); let x=Number.isFinite(this.rollX)? this.rollX : tgt, xd=Number.isFinite(this.rollXd)? this.rollXd : 0;
 for(let k=0;k<n;k++){ xd+=(om*om*(tgt-x)-2*D.zeta*om*xd)*dt; x+=xd*dt; }
 if(!Number.isFinite(x)){ x=tgt; xd=0; } this.rollX=x; this.rollXd=xd; this.ltrF=x;
 const g=VehDyn.scrape(Rr), d=g.d, hh=g.h, W=Rr.W||1, I=(Rr.m||270)*(d*d+hh*hh)*1.2, crit1=Math.atan2(d,hh);
 if(!(this.tipA>0)&&Math.abs(x)>1){ this.tipA=1e-4; this.tipW=0; this.tipDirL=Math.sign(x)||1; }
 let scrape=false;
 if(this.tipA>0){ const Mo=Math.abs(x)*(Math.sign(x)===this.tipDirL? 1 : -1)*W*d, th=g.th;
  const Mr= this.tipA<th? W*(d*Math.cos(this.tipA)-hh*Math.sin(this.tipA)) : W*(g.D2*Math.cos(this.tipA-th)-g.H2*Math.sin(this.tipA-th));   // 底が着いたら底の角のまわり
  const I2= this.tipA<th? I : (Rr.m||270)*(g.D2*g.D2+g.H2*g.H2)*1.2, a0=this.tipA;
  this.tipW+=((Mo-Mr)/I2)*dtR; this.tipA+=this.tipW*dtR;
  if(a0<th&&this.tipA>=th&&Mo<W*g.D2){ this.landV=Math.max(this.landV||0,this.tipW); this.tipA=th; this.tipW=-0.15*Math.max(0,this.tipW); }   // 底が路面に当たる: 跳ね返り
  else if(a0>=th&&this.tipA<th&&Mo>=W*(d*Math.cos(th)-hh*Math.sin(th))){ this.tipA=th; this.tipW=0; }   // 押し付けられている間は底が着いたまま
  scrape=this.tipA>=th-0.004;
  if(this.tipA<=0){ this.touchV=Math.max(0,-this.tipW); this.tipA=0; this.tipW=0; } }
 const crit=g.th+Math.atan2(g.D2,g.H2);   // 横転する角度 (底の角の真上を重心が越える)
 return {risk:Math.max(Math.abs(x),this.tipA>0? 1+this.tipA/crit1 : 0),dir:this.tipA>0? this.tipDirL : Math.sign(x)||Rr.dir,wind:Rr.wind,turn:Rr.turn,lift:Rr.lift,ltr:x,tipA:this.tipA||0,tipCrit:crit,scrape,th:g.th};
},
/* 短い突風 [m/s] (横から、右へ吹く向き +): 数秒の連続した揺らぎ (乱れの強さ 20 %) と、ときどき来る一吹き (1.5〜4 秒、平均の風の 3〜8 割)。
 実時間で進む (時間の早送りに関係なく、運転の感覚どおり)。天気番号ごとに同じ並び (乱数の turb) */
gustTurb(es,dtR){
 const U=Math.max(0,es.windSpeed||0), g=this._gt||(this._gt={t:0,ph:[0,1,2,3].map(()=>Rng.r("turb")*Math.PI*2),next:null,cur:null});
 g.t+=dtR; const F=[0.07,0.15,0.31,0.6], A=[0.62,0.5,0.4,0.25];
 let v=0; for(let k=0;k<4;k++) v+=A[k]*Math.sin(2*Math.PI*F[k]*g.t+g.ph[k]); v*=0.2*U;
 if(g.next==null) g.next=g.t+5+Rng.r("turb")*30;
 if(g.t>=g.next){ const dur=1.5+Rng.r("turb")*2.5, amp=U*(0.3+0.5*Rng.r("turb"))*(Rng.r("turb")<0.5?-1:1); g.cur={t0:g.t,dur,amp}; g.next=g.t+dur+Math.max(5,150/Math.max(U,1))*(0.3+1.4*Rng.r("turb")); }
 if(g.cur){ const x=(g.t-g.cur.t0)/g.cur.dur; if(x>=1) g.cur=null; else v+=g.cur.amp*0.5*(1-Math.cos(2*Math.PI*x)); }
 return v;
},
/* 右向きを正とする横力 [N]。対向車の sVis は車両の原点、同方向の c.s は先頭。 */
trainWake(es,vv){
 const rho=es.lastRho||1.17,lat=this.lateral||0;
 let F=0;
 for(const rt of this.roadTrains||[]){
  const d=this.s-rt.sVis+TrainMotion.nose;
  if(d< -18||d>82) continue;
  const q=this.roadPoint(clamp(rt.sVis,0,this.road.builtS-this.SEG));
  if(!q.ow) F+=TrainMotion.wake(rt.mesh,d,TrainMotion.oncoming(q),lat,vv,-TrainMotion.speed,rho);
 }
 if(typeof Traffic!=="undefined") for(const c of Traffic.cars){
  if(c.kind!=="rt"||!c.mesh) continue;
  F+=TrainMotion.wake(c.mesh.userData.rt,c.s-this.s,c.lat,lat,vv,c.v,rho);
 }
 return Number.isFinite(F)?clamp(F,-390,390):0;
},
/* パンクした車輪 (前のどちらか・後ろ。パンクのたびに決める) */
flatWheel(es){ return es.burstWheel==null? 0 : es.burstWheel; },
/* 道の外の土の抵抗 (レース): 締まった砂利・土の転がり抵抗と、柔らかい砂で沈む分 (遅いほど深く沈み、抵抗が大きくなる → 止まると埋まる)。
 埋まって 3 秒アクセルを踏んでも動けないと、クルーが押し出す (固い所・道へ戻るまで) */
soilStep(es,q,dtR){
 const lat=this.lateral||0, L=q.L||3.5, R=q.R||3.5, out= !es.offroad? 0 : lat<-L? -L-lat : lat>R? lat-R : 0;
 const sig=Tire.softAt(this.s,out); this.sink=Tire.sinkStep(this.sink||0,es.v,es.offroad? sig : 0,dtR); this.soilSig=sig;
 const crr=es.offroad? Tire.soilCrr(out,this.sink) : 0, a=crr*GRAV; this.soilA=a;
 const drive=(es.tireReq&&es.tireReq.drive)||0;
 if(this.pushOn&&(!es.offroad||sig<0.05||es.v>3)){ this.pushOn=false; this.stuckT=0; }
 if(es.offroad&&this.sink>0.03&&es.v<0.3&&drive>0&&!this.pushOn){ this.stuckT=(this.stuckT||0)+dtR;
  if(this.stuckT>3){ this.pushOn=true; Radio.push("砂に埋まりました。クルーが降りて押し出します。アクセルはゆっくり。","後方追走車",{speak:true}); toast("砂に埋まった ― クルーが押し出し中","#f59e0b"); } }
 else if(!(es.v<0.3)) this.stuckT=0;
 const push= this.pushOn&&drive>0? 600 : 0;
 es.v=Math.max(0,es.v+(push/Math.max(1,massTotal())-a)*dtR);
},
/* 車輪の下の路面の高さ [m] を返す関数 (Susp.step の road): 舗装の細かいうねり (町はなめらか、郊外は粗い、路肩・土はもっと荒い) とキャトルグリッド。
 ds: このフレームで進む距離 [m]。f (0〜1) でフレームの中の位置 */
roadFn(es,ds){
 if(!this.road||this.cx===undefined) return null;
 const p=Tire.params(), q=this.roadPoint(this.s), rh=this.relHeading||0, sn=Math.sin(rh), cs=Math.cos(rh), L=q.L||3.5, R=q.R||3.5;
 const city= typeof isCity==="function"&&(isCity(es.km)||(typeof townProx==="function"&&townProx(es.km)<2.5));
 if(!this._gridS||this._gridO!==this.visOrigin){ this._gridO=this.visOrigin; this._gridS= typeof GRID_KMS!=="undefined"? GRID_KMS.map(k=>this.sOfKm(k)) : []; }
 const W=p.wh.map(w=>{ const lat=(this.lateral||0)+w.px*sn+w.py*cs, out= lat<-L? -L-lat : lat>R? lat-R : 0, paved=this.onBranch||this.lastSite;
  return {ds:w.px*cs, y:lat, k: out>0&&!paved? (out<2? 4 : 8) : city? 0.6 : 1}; });
 const s0=this.s, G=this._gridS.filter(g=>Math.abs(g-s0)<20+Math.abs(ds));
 return (i,f)=>{ const w=W[i], si=s0+ds*f+w.ds; let z=Susp.roughAt(si,w.y,w.k); for(const g of G) z+=Susp.gridAt(si-g); return z; };
},
/* 車輪ごとの路面の μ の倍率 (乾いた舗装 = 1): 雨で濡れる・路肩の砂利・道の外の土。位置は前のフレームの値 */
wheelMu(es){
 const p=Tire.params(), S=Tire.SURF, wet= typeof Rain!=="undefined"? (Rain.wet||0) : 0, road=1-S.wetK*wet;
 if(this.onBranch||this.lastSite||!this.road||this.cx===undefined) return road;
 const q=this.roadPoint(this.s), rh=this.relHeading||0, sn=Math.sin(rh), cs=Math.cos(rh), L=q.L||3.5, Rr=q.R||3.5;
 return p.wh.map(w=>{ const lat=(this.lateral||0)+w.px*sn+w.py*cs;
  if(lat>=-L&&lat<=Rr) return road;
  const out= lat<-L? -L-lat : lat-Rr;
  return (out<2? S.shoulder : S.dirt)*(1-0.2*wet); });
},
update(dtR){
const es=Engine.st; if(!es) return;
if(this.cx===undefined) this.resetRoad();
const vv=es.v;
// ---- ワールド座標での運動 (分岐/Uターンに対応) ----
/* 横の動きはタイヤの計算 (Tire): 前後の速さは Engine、横すべり・向きの変わり方は車輪ごとのタイヤの力と横風から */
const T=this.tire||(this.tire=Tire.init()), u=vv*gearDir()+(T.ub||0), S=this.susp||(this.susp=Susp.init());   // T.ub: スピンして後ろ向きに滑っている分 (Tire.long)
this.delta=Tire.steerAngle(Input.steer,vv,Input.steerMode);
/* 横風の力 (レース)。停車して約 8 秒たつと誘導車・追走車の風よけで風速半分 (this.stillT は前のフレームの値) */
/* 短い突風 (数秒の揺らぎ・ときどき来る強い一吹き) を横風に足す。ロードトレインとすれ違うときの風圧 (押されて → 吸い寄せられる) も横の力に */
const raceW=P.mode==="race"&&!P.event, gT=raceW? this.gustTurb(es,dtR) : 0; es.gustCross=gT;
const shieldW=raceW&&(this.stillT||0)>8, crossR=-((es.lastCross||0)+gT)*(shieldW?0.5:1);
/* 車が横に滑っている分 (T.vy) も横から風を受けるのと同じ (スピン・横すべりで横を向くと空気の力が大きく、滑りを止める向き。風の力の中心も後ろへ) */
const crossE=(raceW? crossR : 0)-(T.vy||0), useW=raceW||Math.abs(T.vy||0)>0.3, uA=Math.abs(u);
const head=raceW? (es.lastHead||0)*(shieldW?0.5:1) : 0;
const wind=useW? VehDyn.aeroSide(crossE,uA,es.lastRho||1.17,head) : null;
es.trainFy=raceW?this.trainWake(es,u*Math.cos(this.relHeading||0)):0;
if(wind) wind.Fy+=es.trainFy;
/* サスペンション: 実際の加速度 (速度の変化) とタイヤの横力 (前のフレーム) から車体の動きと車輪ごとの荷重・キャンバー。
 止まっているときはタイヤが横風とつり合う (動かない)。風上側の浮き上がりは左右の傾きの力に、クルーが押さえる力は荷重に */
const moving=vv>0.05, Wd=carDims()[1];
Susp.step(S,{ax:(es.gPitch||0)*GRAV,Fy:moving? (this.lastFyT||0) : -(wind?wind.Fy:0),FxR:moving? (this.lastFxR||0) : 0,FxF:moving? (this.lastFxF||0) : 0,Fside:wind?wind.Fy:0,lift:wind?wind.L:0,
 hcp:wind? Susp.params().h*wind.cpK : undefined, Mx:wind? Math.sign(crossE)*wind.L*Wd/4 : 0,hold:shieldW? ROLL_DEF.hold : 0,flat:es.burst? this.flatWheel(es) : -1,road:this.roadFn(es,u*dtR)},dtR);
if(vv>0.05||Math.abs(T.vy)>0.05||T.ub){
 const rq=es.tireReq||{};
 T.ax=(es.gLong||0)*GRAV;
 const R=Tire.step(T,{u,delta:this.delta,drive:T.ub?0:rq.drive,brake:rq.brake,regen:T.ub?0:rq.regen},
  {mu:this.wheelMu(es),Fside:wind?wind.Fy:0,cpX:wind? VehDyn.cpAt(wind.beta) : null,Fz:S.Fz,camber:S.camber,flat:es.burst? this.flatWheel(es) : -1},dtR);
 es.v=Tire.long(T,es.v,gearDir(),R,dtR,0.12+(this.soilA||0));   // スピン: 車体が回ると前へ進む速さが横の滑りに移り、横の滑りはタイヤの摩擦で止まる。半回転を越えると後ろ向きに滑る
 this.lastFyT=R.fy; this.lastFxR=R.fxR; this.lastFxF=R.fxF;
 es.tireFx=R.fx; es.tireFxReq=R.fxReq; es.tireW=R.wheels; es.tireUse=T.use; es.tireSlide=T.slide; es.tireLock=T.lockAny; es.tireSat=T.sat;
 if(typeof DrvRec!=="undefined") DrvRec.tire(es,dtR);
 this.yawR=T.r; this.ch+=T.r*dtR;
 es.gLat=T.ay/GRAV;
} else { es.gLat=0; this.yawR=0; T.vy=0; T.r=0; T.ay=0; T.ub=0; es.tireFx=null; es.tireW=null; es.tireUse=0; es.tireSlide=false; es.tireLock=false; es.tireSat=0; }
const cx0=this.cx, cz0=this.cz;   // 当たり判定の掃引用
this.cx+=(Math.sin(this.ch)*u+Math.cos(this.ch)*T.vy)*dtR; this.cz+=(-Math.cos(this.ch)*u+Math.sin(this.ch)*T.vy)*dtR;
// 横転の危険度 (レース・イベント): 横風・浮き上がり・旋回 (横 G)・加減速。0.6 で後方追走車が警告、0.85 で警報。1 を超えると片輪が浮き、約 24° で車体の底が擦れる
if(P.mode==="race"&&!es.crashed&&!es.camp&&!es.rolledOver){
 this.stillT= vv<0.5&&!(es.gear==="R")? (this.stillT||0)+dtR : 0;   // 停車して約 8 秒: 誘導車・追走車が風上で風よけ、クルーが車体を押さえる
 const shield=this.stillT>8&&!P.event; if(shield&&!this._shieldMsg&&Math.abs(es.lastCross||0)>10){ this._shieldMsg=true; Radio.push("停車確認。誘導車と追走車を風上側に寄せて風よけにします。クルーは降りて車体を押さえて。","後方追走車",{speak:true}); }
 if(!shield) this._shieldMsg=false; es.shielded=shield;
 es.draftK=this.draft();
 const R=this.tipRisk(es,vv,shield,dtR); es.tipRatio=R.risk; es.tipDir=R.dir; es.tipWind=R.wind; es.tipTurn=R.turn; es.tipLift=R.tipA; es.scraping=R.scrape&&vv>0.5;
 es.tipMax=Math.max(es.tipMax||0,R.risk);
 if(this.tipWarnT>0) this.tipWarnT-=dtR;
 if(R.risk>=(R.turn>R.wind? 0.85 : 0.6)&&!(this.tipWarnT>0)&&!P.event){ this.tipWarnT= R.risk>=0.85? 4 : 8; if(R.risk>=0.85) Snd.alarm(); const turn=R.turn>R.wind;
  Radio.push(R.risk>=0.85? `⚠ 片輪が浮きそうです!${turn?"ハンドルを戻して":"すぐに減速、ハンドルはゆっくり"} (危険度 ${(R.risk*100).toFixed(0)} %)` : turn? `横 G が大きいです。ハンドルはゆっくり (横転の危険度 ${(R.risk*100).toFixed(0)} %)` : `車体が風であおられています。減速してください (横転の危険度 ${(R.risk*100).toFixed(0)} %)`,"後方追走車",{speak:true}); }
 this.tipFx(es,R,vv,dtR);
 if(R.tipA>=R.tipCrit) Engine.rollover(R,vv);   // 底の角の真上を重心が越えたら横転
} else { es.tipRatio=0; es.scraping=false; es.tipLift=0;
 if(es.rolledOver){ es.v=0; es.rollT=(es.rollT||0)-dtR; if(!(es.stopTimer>0)&&es.rollT<=0){ es.rolledOver=false; this.tipA=0; this.tipW=0; this.rollX=0; this.rollXd=0; this.rollSlide=0;
  if(this.tumble){ const q=this.roadPoint(this.s), ed=this.lateral>0? (q.R||5)-1.2 : -((q.L||5)-1.2), d=ed-this.lateral;   // 転がって道の外へ出た車は、クルーが路肩まで運んで起こす
   if(Math.abs(this.lateral)>Math.abs(ed)){ this.cx+=Math.cos(this.ch)*d; this.cz+=Math.sin(this.ch)*d; this.lateral=ed; this.sink=0; if(this.tire){ this.tire.vy=0; this.tire.r=0; } } }
  this.tumble=null; } } }   // 横転: 修理の停車が終わったら起こした状態に戻す
{ const el=this._rollEl||(this._rollEl=document.getElementById("hud-roll")), r=es.tipRatio||0, show=r>=0.25||(es.scenario==="storm"&&!es.crashed);   // 画面: 横転の危険度
  if(el){ if(show!==this._rollShow){ this._rollShow=show; el.style.display=show?"flex":"none"; }
   const k=Math.round(r*100); if(show&&k!==this._rollK){ this._rollK=k; el.classList.toggle("hi",r>=0.6); el.querySelector("b").textContent=Math.min(999,k); el.querySelector(".bar>i").style.width=Math.min(100,k)+"%";
    el.querySelector(".w").textContent=`横風 ${Math.abs(es.lastCross||0).toFixed(0)} m/s${es.shielded?"・風よけ":""}`; } } }
// 当たり判定 (レースモード): 沿道の固定物・壁・他の車両・人
if(P.mode==="race"&&typeof Collide!=="undefined"&&Collide.enabled&&!es.fire&&!(typeof Crew!=="undefined"&&Crew.busy()&&Crew.phase==="outside")){
 const st={x:this.cx,z:this.cz,h:this.ch,v:es.v*gearDir()}, [L,W]=carDims();
 const v0=Math.abs(es.v), hit=Collide.sweep(cx0,cz0,st,L,W,this.dynColliders(es)), cy=this.car? this.car.position.y : 0;
 if(Collide.softHits.length&&typeof Crash!=="undefined") Crash.onSoft(Collide.softHits,{x:st.x,z:st.z,h:this.ch,v:v0,y:cy});   // ガイドポストなど: 折れて飛ぶだけ
 if(hit){ this.cx=st.x; this.cz=st.z; es.v=Math.abs(st.v); Engine.collision(hit); if(this.tire){ this.tire.vy*=0.2; this.tire.r*=0.3; }
  if(typeof Crash!=="undefined"&&hit.level!=="touch") Crash.onHit(hit,{x:st.x,z:st.z,h:this.ch,v:v0,y:cy,view:this}); }
 if(typeof Crash!=="undefined"&&Crash.slide) Crash.slideStep(this,dtR);   // 大破: 弾かれて回り、滑って止まる (見た目だけ)
}
const sPrev=this.s;
const pr=this.project(this.cx,this.cz);
this.iProj=pr.i; this.s=pr.s; this.lateral=pr.lat;
this.relHeading=Math.atan2(Math.sin(this.ch-pr.h),Math.cos(this.ch-pr.h));
es.progRate= vv>0.3? clamp((this.s-sPrev)/(vv*dtR),-1,1) : 1;
this.ensureRoad(this.s+GFX.cur().ahead,true);
StreamBatch.advance(this.road,this.s);
const pHere=this.roadPoint(this.s), pHere0=pHere;
// 分岐道路 (脇道・曲がり損ね)
const onMain=this.lateral>=-(pHere0.L+0.4+2*(pHere0.hw||0)+((Scenery.bayAt(this,this.s)||{}).l||0))&&this.lateral<=pHere0.R+0.4;
const br=onMain? null : this.branchAt(this.cx,this.cz);
if(br&&!this.onBranch&&!br.b.ring){ this.onBranch=br.b; this.branchWarned=false; }
if((!br||br.b.ring)&&this.onBranch&&onMain) { if(this.branchWarned) Radio.push("ルートに復帰しました。","前方誘導車"); this.onBranch=null; }
if(this.onBranch&&br&&!this.branchWarned&&br.along>12){
 this.branchWarned=true; Snd.alarm();
 const b=this.onBranch;
 Radio.push(b.wrong? `⚠ ルートを外れました!(${b.name||"脇道"}) 安全な場所でUターンして戻ってください。` : `⚠ 脇道(${b.name||"t/o"})に入っています。Uターンして本線へ戻ってください。`,"前方誘導車");
 toast("⚠ ルート外走行中 ― Uターンして戻る","#f59e0b");
}
es.offRoute=!!this.onBranch;
this.carSlope=Math.atan(pHere.g);
const ahead=this.roadPoint(this.s+300);
this.upcomingGrade= Math.abs(ahead.g)>0.02 ? Math.sign(ahead.g) : 0;
const site=Scenery.pavedSite(this,this.s,this.lateral); this.lastSite=site;
es.offroad=!onMain && !br && !site && !es.camp && es.stopTimer<=0;
this.soilStep(es,pHere0,dtR);
let carY= br? br.y : site? pHere.y+(site.y||0) : pHere.y;
if(!Number.isFinite(carY)) carY=pHere.y;   // 高さが壊れても画面全体を道連れにしない
carY-=(this.sink||0)*0.8;   // 柔らかい土に沈む
if(typeof Skid!=="undefined"){ const gy=carY+(this.sink||0)*0.8, slid=es.v>2||Math.abs(this.tire&&this.tire.vy||0)>1;   // タイヤ痕 (舗装の上で滑る)・轍 (道の外の土・砂を転がる)
 const edge=Math.min(pHere.L+this.lateral,pHere.R-this.lateral);
 const verge=edge<2.5&&!br&&!site&&!es.camp&&!pHere.deck&&!pHere.wd&&looseVerge(es.km);
 const lat=verge?this.lateral:null;
 Skid.frame(this.scene,this.cx,gy,this.cz,this.ch,slid&&(!es.offroad||verge)&&!br? es.tireW : null,Skid.kOf,pHere,lat);
 Ruts.frame(this.scene,this.cx,gy,this.cz,this.ch,es.offroad||verge? (es.tireW||Tire.params().wh) : null,Ruts.kOfSink(this.sink),pHere,lat);
 if(typeof WetTrk!=="undefined") WetTrk.frame(this.scene,this.cx,gy,this.cz,this.ch,(!es.offroad||verge)&&Math.abs(es.v||0)>1? es.tireW : null,typeof Rain!=="undefined"? Rain.wet||0 : 0,pHere,lat); }
if(typeof PushCrew!=="undefined"&&(this.pushOn||PushCrew.g)) PushCrew.update(this.scene,!!this.pushOn,this.cx,carY+(this.sink||0)*0.8,this.cz,this.ch,es.v,carDims()[0],dtR);   // 砂に埋まったとき、押し出すクルー
const nx=Math.cos(pHere.h), nz=Math.sin(pHere.h);
const hCar=this.ch;
this.car.position.set(this.cx, carY+(this.carDY||0), this.cz);
this.car.rotation.y=-hCar;
if(this.car.userData.wheels) this.car.userData.wheels.forEach((w,i)=>{   // 車輪の回転と前輪の舵角
 const spinSpeed=es.tireW?.[i]?.lock?0:vv;
 if(w.contactMotion){
  const tyre=Susp._p?.wh[i];
  const flex=tyre?(this.susp?.Fz?.[i]??tyre.F0)/tyre.kt:.004;
  w.contactMotion(flex,spinSpeed);
 }
 w.spin=((w.spin||0)+spinSpeed*dtR/w.r)%(Math.PI*2); w.g.rotation.order="YZX";
 const tp=Tire.params(), tw=tp.wh[i]; w.g.rotation.y= w.front? -(tw? Tire.steerOf(tp,tw,this.delta||0,Tire.align()) : (this.delta||0)) : 0; w.g.rotation.x=-w.spin; });   // 前輪の舵角は実際の値 (アッカーマン・トー込み)
/* サスペンション (Susp): 車体の上下・前後の傾き・左右の傾きはばねとダンパーの計算から (加減速・旋回・横風)。路面のうねり・荒れで上下に揺れる分を足す。
 車輪は路面に着いたまま (車体の動きの分を打ち消す)。前輪はアームの幾何でキャンバーが変わる */
{ const S=this.susp, hv=0;   // 路面の凸凹による揺れはサスペンションの計算 (Susp) の中
  // 坂: 前輪と後輪の真下の路面の高さから車体の傾きと高さを決める (縦の曲がりがあっても両方の車輪が路面に着く)
  const W=this.car.userData.wheels; let df=1.3, dr=1.3; if(W&&W.length){ df=0; dr=0; for(const w of W){ const z=w.g.position.z; if(z<0) df=Math.max(df,-z); else dr=Math.max(dr,z); } df=df||1.3; dr=dr||1.3; }
  let slopeA=0;
  if(!br&&!site&&this.road){ const yF=this.roadPoint(Math.min(this.s+df,this.road.builtS-1)).y, yR=this.roadPoint(Math.max(0,this.s-dr)).y;
   if(Number.isFinite(yF)&&Number.isFinite(yR)){ slopeA=Math.atan2(yF-yR,df+dr); this.car.position.y+= yR+(yF-yR)*dr/(df+dr)-pHere.y; } }
  else slopeA=Math.atan(pHere.g||0);
  const th=(S? S.th : 0), zb=(S? S.z : 0)+hv, ph=S&&!es.rolledOver? S.ph : 0;   // th: 機首上げ +、ph: 右が下がる向き +
  this.car.position.y+=zb; this.heave=zb; this.pitchS=th; this.suspRoll=ph;
  this.car.rotation.x=slopeA+th;
  if(typeof SuspMesh!=="undefined") SuspMesh.pose(this.car,th,ph,zb,S&&S.zu); }
if(typeof ChassisMesh!=="undefined") ChassisMesh.sync(this.car);
YataHatches.update(this.car,dtR);
const film=this.car.userData.weathering;
if(film) film.value.set(es.redDust||0,es.droplets||0,es.insects||0);
this.car.rotation.order="YXZ";
/* 何回も転がる横転 (強い突風・走行中): 風下へ転がりながら前へ滑る。回るたびに地面に当たって跳ね、砂ぼこりと火花。最後は横倒しで止まる */
let tumbling=false;
if(es.rolledOver&&(es.rollN||1)>1){ const TB=this.tumble||(this.tumble={t:0,f:0,N:es.rollN,dir:es.tipDir||1,v0:es.rollV0||0,q:0});
 if(TB.f<1){ tumbling=true; TB.t+=dtR; const u=Math.min(1,TB.t/(0.8*TB.N)), f=1-(1-u)*(1-u), df=f-TB.f; TB.f=f;
  const ang=f*(2*Math.PI*TB.N+1.75), dLat=TB.dir*2.6*TB.N*df, dFwd=(TB.v0*TB.v0/12)*df, fx=Math.sin(this.ch), fz=-Math.cos(this.ch), rx=Math.cos(this.ch), rz=Math.sin(this.ch);
  this.cx+=rx*dLat+fx*dFwd; this.cz+=rz*dLat+fz*dFwd; this.carRoll=TB.dir*ang; this.car.rotation.z=-this.carRoll; this.car.rotation.y+=TB.dir*0.5*f;
  const sa=Math.abs(Math.sin(ang)); this.car.position.y+=0.5*sa+0.21*(1-Math.cos(ang))+0.8*Math.pow(1-u,1.5)*sa;   // 横倒し・逆さの高さ + 勢いのある間は跳ねる
  const q=Math.floor(ang/(Math.PI/2)); if(q>TB.q){ TB.q=q; const k=1-u*0.7, gy=this.car.position.y-0.4;   // 屋根・側面・車輪の側が地面に当たる
   Snd.thump(0.6+0.6*k); if(typeof FFB!=="undefined"&&FFB.kick) FFB.kick(0.5+0.5*k,0.8,200);
   if(typeof Crash!=="undefined"){ Crash.shake=Math.max(Crash.shake||0,0.03+0.05*k); Crash.burst("dust",this.cx,gy,this.cz,0,0,0,Math.round(3+5*k)); Crash.burst("sparks",this.cx,gy,this.cz,fx,fz,TB.v0*0.4*k+1,Math.round(10*k)); } }
  if(TB.f>=1){ this.carRoll=TB.dir*1.75; this.rollSlide=99; } } }   // 止まったら横倒し (2π の倍数を戻す)。路肩へ滑る分は転がりで済み
if(!tumbling){ const want= es.rolledOver? 1.75*(es.tipDir||1) : 0;   // 片輪が浮いている間の傾きは下 (外側の車輪を結ぶ線のまわり)   // 横転: 風下へ倒れる (旋回・横風の傾きはサスペンションの計算 suspRoll)
  this.carRoll=lerp(this.carRoll||0,want,clamp(dtR*(es.rolledOver?2.2:6),0,1)); this.car.rotation.z=-(this.carRoll+(this.suspRoll||0)); if(es.rolledOver) this.car.position.y+=Math.sin(Math.abs(this.carRoll))*0.5;
  // 横転したら風下へ転がりながら滑り、路肩で止まる (2025 年の映像のように)
  if(es.rolledOver){ const p0=this.roadPoint(this.s), edge=(es.tipDir||1)>0? p0.R+1.2 : -(p0.L+1.2), dl=edge-this.lateral; this.rollSlide=(this.rollSlide||0)+dtR;
   if(this.rollSlide<3&&Math.abs(dl)>0.05){ const st=clamp(dl,-3*dtR,3*dtR); this.lateral+=st; this.cx+=Math.cos(this.ch)*st; this.cz+=Math.sin(this.ch)*st; this.car.rotation.y+=(es.tipDir||1)*0.25*Math.min(1,this.rollSlide); } } else this.rollSlide=0; }
/* 片輪が浮いている・擦れている間: 外側の前輪と後輪を結ぶ線 (地面の上) のまわりに車体を回す。内側の前輪が浮き、反対側の底が路面に近づく */
if(!es.rolledOver&&this.tipA>0&&this.car){ const W=this.car.userData.wheels, dir=es.tipDir||1;
 let F=null, Rw=null; if(W) for(const w of W){ const q=w.g.position; if(q.z<0){ if(Math.sign(q.x)===dir&&(!F||Math.abs(q.x)>Math.abs(F.x))) F=q; } else if(!Rw||q.z>Rw.z) Rw=q; }
 const A=this._tipAx||(this._tipAx=new THREE.Vector3()), Pp=this._tipP||(this._tipP=new THREE.Vector3()), Q=this._tipQ||(this._tipQ=new THREE.Quaternion()), O=this._tipO||(this._tipO=new THREE.Vector3());
 Pp.set(F? F.x : dir*0.42,0,F? F.z : -1.32); A.set((Rw? Rw.x : 0)-Pp.x,0,(Rw? Rw.z : 1.34)-Pp.z).normalize();
 Q.setFromAxisAngle(A,-dir*Math.sign(A.z||1)*this.tipA);   // 反対側 (内側) が上がる向き
 O.copy(Pp).negate().applyQuaternion(Q).add(Pp);   // 支点のまわりに回したときの原点の動き (車の座標)
 O.applyQuaternion(this.car.quaternion); this.car.quaternion.multiply(Q); this.car.position.add(O); }
let wantTilt=!es.rolledOver&&(es.camp||es.stopTimer>0||StopMenu.mode==="charge"||Engine.gridWait())&&!es.disconnected&&!Engine.preStartFlat()&&!Engine.csFlatEnd();
if(typeof Crew!=="undefined"&&Crew.busy()&&Crew.phase!=="outside") wantTilt=false;   // ドライバーが乗っている間は傾けない
const targetRoll=wantTilt&&!(P.csTilt===false&&es.stopKind==="cp"&&es.hour>=8&&es.hour<17&&StopMenu.mode!=="charge")? -es.tiltDeg*Math.PI/180 : 0;
const UT=this.car.userData.upperTilt;   // 和大型: アッパーカウルだけを傾ける
if(UT){ UT.rotation.z=lerp(UT.rotation.z,targetRoll,dtR*2); this.carBody.rotation.z=0; }
else this.carBody.rotation.z=lerp(this.carBody.rotation.z,targetRoll,dtR*2);
if(es.burst&&es.v>2) this.car.position.y+=Math.random()*0.04;
if(this.car.userData.brakeMat)
this.car.userData.brakeMat.color.setHex((es.brakePhys>0.05)?0xff2222:0x4a0505);
updateWinkers(this.car,es);
updateRearCombo(this.car,es); reverseBeep(es);
View.updateDash(es);
if(View.yokeMesh) View.yokeMesh.rotation.z=-VR.yoke(Input.steer*.9,dtR);
// ヨーク回転: 右ステア→右へ回転(車の右旋回と同じ向き)
if(View.yokeMesh) View.yokeMesh.rotation.z=-VR.yoke(Input.steer*.9,dtR);
View.updateDash(es);
if(es.gridShake>0){ es.gridShake-=dtR; if(es.v>1) this.car.position.y+=(Math.random()-0.5)*0.13; }
this.groundContact(this.car,pHere,carY+(this.sink||0)*.8,hCar,this.tipA||0,es.rolledOver);
if(es.camp){
this.pitGroup.visible=true;
const pk=typeof Demo!=="undefined"&&Demo.on? -9 : -11; if(this.pitGroup.children[0]) this.pitGroup.children[0].visible=pk===-11;   // デモ映像: 道の外の野営地 (床の板なし、テントは車の横)
this.pitGroup.position.set(this.car.position.x+nx*pk,pk===-11? pHere.y : this.car.position.y,this.car.position.z+nz*pk);
this.pitGroup.rotation.y=-pHere.h;
} else this.pitGroup.visible=false;
this.bayGroup.visible=false;
if(this.fireOn){
this.fireGroup.position.copy(this.car.position);
this.fireGroup.rotation.y=this.car.rotation.y;
const t=performance.now()/1000;
this.flames.forEach((f,i)=>{ f.scale.y=0.8+0.5*Math.sin(t*13+i*2.1); f.scale.x=f.scale.z=0.8+0.3*Math.sin(t*17+i); });
this.smokes.forEach((sm,i)=>{ sm.position.y=1.2+((t*0.8+i*0.5)%2.5); sm.material.opacity=0.5*(1-((t*0.8+i*0.5)%2.5)/2.5); sm.scale.setScalar(1+((t*0.8+i*0.5)%2.5)*0.8); });
}
let camPos,lookAt;
const ride=yataRide(this.car,es,this.susp,dtR,vv);
if(this.cam===0){
const cx=this.car.position.x, cy=this.car.position.y, cz=this.car.position.z;
const cd=7+clamp(vv,0,36)*0.05;   // 速いほど少し離れる (速度感)
camPos=new THREE.Vector3(cx-Math.sin(hCar)*cd, cy+2.9-clamp(vv,0,36)*0.01, cz+Math.cos(hCar)*cd);
camPos.x+=Math.cos(hCar)*ride.side-Math.sin(hCar)*ride.fore;
camPos.z+=Math.sin(hCar)*ride.side+Math.cos(hCar)*ride.fore;
camPos.y-=ride.lift;
lookAt=new THREE.Vector3(cx+Math.sin(hCar)*20, cy+1.1+clamp(this.pitchS||0,-.04,.04)*5, cz-Math.cos(hCar)*20);
} else if(this.cam===1){
const cx=this.car.position.x, cy=this.car.position.y, cz=this.car.position.z;
camPos=new THREE.Vector3(cx-Math.sin(hCar)*1.8, cy+1.45, cz+Math.cos(hCar)*1.8);
lookAt=new THREE.Vector3(cx+Math.sin(hCar)*40, cy+1.0, cz-Math.cos(hCar)*40);
} else if(this.cam===2){ // ドライバー: 頭を車体に固定(勾配ピッチ・オフロード揺れを継承)
this.car.updateMatrixWorld();
const E0=(this.cockE0||(VEH.active&&VEH.spec.eye)||[0,.84,-.45]).slice(); E0[1]-=this.eyeDrop(); E0[2]+=this.eyeBack();   // 目線は低め (窓の上の縁より下から前を見る)
/* 頭の動き: 横 G で外へ・加減速で前後へ傾き、路面の細かい揺れ (速いほど。硬い車体なので 11〜24 Hz の小刻みな震え) を拾う。曲がる先を少し見る */
 const gl=clamp(es.gLat||0,-1,1), gg=clamp(es.gLong||0,-1,1), t=this.s/26, rv=clamp(vv/28,0,1)*(es.offroad?0.004:0.0015);   // 道の外の大きな揺れはサスの計算 (土の凸凹) で車体ごと揺れる
 const vr=typeof VR!=="undefined"&&VR.on(); this.headX=lerp(this.headX||0,-gl*0.07,clamp(dtR*5,0,1)); this.headZ=lerp(this.headZ||0,gg*0.05,clamp(dtR*4,0,1)); this.lookX=lerp(this.lookX||0,clamp(this.yawR||0,-0.6,0.6)*9,clamp(dtR*3,0,1));
 if(vr) this.headX=this.headZ=this.lookX=0;   // VR: 頭は本人が動かす (視点を勝手に振らない)
 const eye=new THREE.Vector3(E0[0]+this.headX+.048*ride.side, E0[1]-.12*ride.lift+(Math.sin(t*71)+Math.sin(t*109.3)*0.6+Math.sin(t*151.7)*0.35)*(vr?0:rv)-(vr?0:Math.abs(gg)*0.008), E0[2]+this.headZ);
eye.applyMatrix4(this.car.matrixWorld);
const aim=new THREE.Vector3(this.lookX,.76-30*this.eyePitch(),-30).applyMatrix4(this.car.matrixWorld);
camPos=eye; lookAt=aim;
} else if(this.cam===4){ const R=(typeof Demo!=="undefined"&&Demo.on&&Demo.cam(this,dtR,vv,hCar))||this.replayCam(dtR,vv,hCar); camPos=R.pos; lookAt=R.look; this.replayFov=R.fov;
} else {
const cx=this.car.position.x, cy=this.car.position.y, cz=this.car.position.z;
camPos=new THREE.Vector3(cx+Math.sin(hCar)*0.3, cy+2.2, cz-Math.cos(hCar)*0.3);
lookAt=new THREE.Vector3(cx-Math.sin(hCar)*60, cy+1.2, cz+Math.cos(hCar)*60);
}
if(typeof Demo!=="undefined"&&Demo.on) Demo.shake(camPos,lookAt,this);   // デモ映像: 手持ち・車載・空撮の揺れ
if(this.canopyMesh){ // ドライバー視点: キャノピーを内側から見る (前窓はほぼ透明、屋根は濃いスモーク。照り返しなし)
 const inside=this.cam===2&&(typeof Crew==="undefined"||Crew.inCar()), cm=this.canopyMesh;
 if(!cm.userData.extMat){ cm.userData.extMat=cm.material;
  const smoke=new THREE.MeshBasicMaterial({color:0x0a0f16,transparent:true,opacity:.16,depthWrite:false,side:THREE.DoubleSide}), dark=new THREE.MeshBasicMaterial({color:0x07080a,side:THREE.DoubleSide});
  cm.userData.inMat=[smoke,dark]; }   // 内側から: 窓はほぼ透明、黒い部分は見えない (写真と同じ視界)
 cm.material= inside? cm.userData.inMat : cm.userData.extMat;
 cm.visible=true; }
if(typeof Ghost!=="undefined") Ghost.frame(this,es);   // 実車のゴースト (この端末に実車のログがあるとき)
if(typeof Crew!=="undefined"){ Crew.update(dtR); }
if(typeof Crew!=="undefined"&&Crew.camera(this)){}   // 乗降手順・車外歩行の視点
else { if(this.cam>=2) this.camera.position.copy(camPos);
else this.camera.position.lerp(camPos,clamp(dtR*(this.cam===0?5:12),0,1));
if(!Number.isFinite(this.camera.position.x+this.camera.position.y+this.camera.position.z)&&Number.isFinite(camPos.x+camPos.y+camPos.z)) this.camera.position.copy(camPos);   // 一度でも壊れた値になると補間で戻らない (画面が真っ黒のまま) ため
this.camera.lookAt(lookAt); if(typeof Pad!=="undefined") Pad.look(this.camera); }
if(typeof Demo!=="undefined"&&Demo.on&&Demo.roll&&this.cam===4) this.camera.rotateZ(Demo.roll);   // デモ映像: 傾けたカット
// 予備の地面: OSM の町区間 (平坦) では路面のすぐ下に置き、急な右左折の内側で地形の帯が縮んでできる隙間を塞ぐ
const flatTown=P.mode==="race"&&Route.real(es.km)&&OsmRoute.townAt(es.km);
const nearRiver=P.mode==="race"&&Route.real(es.km)&&OsmRoute.riverAt(es.km,.9);
const nearWater=flatTown&&[-0.3,-0.15,0,0.15,0.3,0.45].some(d=>OsmRoute.waterAt(es.km+d));   // 水面の橋の近くでは川底より下へ
// 右左折の区間 (平らに作る所: CS の出入りなど) も同じ。折れ目で地形の帯が重なってできる隙間から、深い穴が見えていた
const flatZone=!flatTown&&P.mode==="race"&&[-0.25,0,0.25,0.5,0.75].some(d=>Route.zoneFade(es.km+d)<=0.02);
{ const gT= nearRiver?nearRiver.depth+3:flatTown?(nearWater?7:typeof Town!=="undefined"&&Town.at(es.km)?0.8:0.3):flatZone?0.5:60; this.gDrop= flatTown||!Number.isFinite(this.gDrop)||this._gKm==null||Math.abs(es.km-this._gKm)>0.2? gT : lerp(this.gDrop,gT,clamp(dtR*3,0,1)); if(nearRiver) this.gDrop=gT; this._gKm=es.km; }   /* 走行中はなめらかに、開始・移動の直後はすぐに */
// 平らな板なので、道が前後で下っていると板が路面より上に出る。見える範囲 (後ろ 200 m〜前 800 m) の路面の一番低い所より下に置く
let gY=(pHere.y-(pHere.bh||0))-this.gDrop;
if(this.gDrop<5||nearRiver){ for(let d=-200;d<=800;d+=25){ const q=this.roadPoint(clamp(this.s+d,0,this.road.builtS-this.SEG)); if(Number.isFinite(q.y)) gY=Math.min(gY,q.y-this.gDrop); } }
this.ground.position.set(pHere.x,DarwinSq.fr? DarwinSq.fr.y-34 : gY,pHere.z);   // Darwin 中心部では海の底より下
// 発電モデルは日没後の高度を 0 に丸める。描画だけは薄明と夜を区別する。
const profile=profileAt(es.km);
const alt=es.sunAlt||Math.min(0,Phys.sunPos(profile.lat,profile.lon,es.dayOfYear,es.hour).alt), az=es.sunAz||0;
// 太陽の向き: 画面の道の向き (pHere.h) と実際の道の方位 (bearing) のずれ を足して画面の方位にする。
// 町 (実際の道の形) とそれ以外 (作った道) でずれが変わるので、急に回らないよう走った距離に応じてゆっくり合わせる
const wrapA=a=>Math.atan2(Math.sin(a),Math.cos(a)), geoB=profile.bearing, dOff=wrapA((Number.isFinite(pHere.h)?pHere.h:geoB)-geoB);
if(this.sunOff==null||!Number.isFinite(this.sunOff)||Math.abs(es.km-this.sunKm)>5) this.sunOff=dOff;
else this.sunOff=wrapA(this.sunOff+wrapA(dOff-this.sunOff)*clamp(Math.abs(es.km-this.sunKm)/8,0,1));
this.sunKm=es.km;
const relAz=az+this.sunOff;
const sunDist=1400, sy=Math.sin(alt)*sunDist, shD=Math.cos(alt)*sunDist;
this.sun.position.set(pHere.x+Math.sin(relAz)*shD, Math.max(sy,-80), pHere.z-Math.cos(relAz)*shD);
this.sunLight.position.copy(this.sun.position);
// 天候の切り替わりは約 10 秒 (実時間) かけて移る (空・日差し・雲・明るさ・映り込み・陽炎)
{ const want=es.weather?1:0; if(this.wxMix==null||this._wxGame!==es) { this.wxMix=want; this._wxGame=es; } this.wxMix+=clamp(want-this.wxMix,-dtR/10,dtR/10); }
const WX=this.wxMix;
/* 明るさ: 目 (カメラ) は暗さに慣れるので、太陽が 10° も上がればほぼ昼の明るさに見える。夕焼けの色は地平線近く (約 8° 以下) だけ */
const sunUp=clamp(Math.sin(alt)/0.5,0,1), dayK=Math.pow(sunUp,0.45);
this.sunLight.intensity=clamp(1.25*dayK,0.02,1.2)*(1-0.65*WX);
{ const warm=clamp(alt/0.3,0,1); this.sunLight.color.setRGB(1.0,0.62+0.33*warm,0.38+0.5*warm); }
const eyeN=this.eyeN=typeof PV!=="undefined"&&PV.on()? clamp((0.06-alt)/0.2,0,1) : 0;   // 画質「PV」: 日没から夜へ (0〜1)。目が暗さに慣れる分だけ明るくし、夜は月の光で照らす
if(eyeN>0&&alt<-0.05){ this.sunLight.intensity=0.34*clamp((-alt-0.05)/0.09,0,1)*(1-0.7*WX); this.sunLight.color.setRGB(.60,.74,1); this.sunLight.position.set(pHere.x+620,980,pHere.z-540); }
this.sunLight.target.position.copy(this.car.position);
this.sunLight.position.sub(this.car.position).normalize().multiplyScalar(1400).add(this.car.position);
if(this.farSun&&(++this._fsN>=120||!this._fsP||this.car.position.distanceToSquared(this._fsP)>SceneBudget.current().shadow**2)){ this._fsN=0; this._fsP=this.car.position.clone(); /* 遠くの影: 通常 15 m 進んだら (止まっていても 120 コマごとに太陽の動きを入れる) */ const f=this.farSun, c=this.car.position.clone().add(new THREE.Vector3(Math.sin(this.ch),0,-Math.cos(this.ch)).multiplyScalar(f.shadow.camera.right*0.45));
 f.target.position.copy(c); f.position.copy(this.sunLight.position).sub(this.car.position).add(c); f.target.updateMatrixWorld(); f.updateMatrixWorld(); f.shadow.needsUpdate=true; }
const dayTop=new THREE.Color(0x2f7fc4),dayHor=new THREE.Color(0xbdd7ea);
const setTop=new THREE.Color(0x27356b),setHor=new THREE.Color(0xe8814f);
const nigTop=new THREE.Color(0x040914),nigHor=new THREE.Color(0x0a1226);
const t1=clamp((alt+0.1)/0.13,0,1),t2=clamp((alt-0.02)/0.2,0,1);   /* 夜 → 薄明 (太陽が地平線の下 6° から) → 昼 (太陽が約 12° で昼の空) */
const hor=nigHor.clone().lerp(setHor,t1).lerp(dayHor,t2);
const top=nigTop.clone().lerp(setTop,t1).lerp(dayTop,t2);
if(typeof Atmos!=="undefined") Atmos.frame(this,es,dtR,top,hor,alt);   // 昼の空の色を物理モデルの空に合わせる
if(WX>0){hor.lerp(new THREE.Color(0x8a94a0),0.5*WX);top.lerp(new THREE.Color(0x5c6672),0.5*WX);}
if(this.scene.fog)this.scene.fog.color.copy(hor).convertSRGBToLinear();
if(this.skyDome){
const u=this.skyDome.material.uniforms;
u.uTop.value.copy(top);u.uHor.value.copy(hor);
u.uSunDir.value.copy(this.sun.position).sub(this.car.position).normalize();
u.uCover.value=0.22+0.38*WX;
if(u.uDust){ const b=biomeAt(es.km); u.uDust.value.setHex(b.urban?0xc9c4b8:0xd9b48c).convertSRGBToLinear().lerp(hor,0.35); }
u.uNight.value=clamp(1-(alt+0.1)/0.1,0,1);   /* 星は太陽が沈んでから */
u.uTime.value=performance.now()/1000;
this.skyDome.position.copy(this.camera.position);
}
this.hemiLight.intensity=(clamp(0.14+0.66*dayK+0.12*t1,0.12,0.8)+0.44*Math.min(1,eyeN*3)*(1-0.3*eyeN))*(1-0.4*WX);
{ const sp=this.car.userData.headSpot; if(sp){ const amb=dayK*(1-0.65*WX), dk=clamp((0.45-amb)/0.4,0,1);   // 暗さ: 夜は 1、ひどい荒天で少し
  sp.intensity= this.car.userData.headLit? 3*dk : 0; if(typeof PVC!=="undefined") PVC.light(this,es,sp,dk);   // 夜営 (画質「PV」)
  if(typeof RetroU!=="undefined"){ const c=this.car, h=this.ch, fx=Math.sin(h), fz=-Math.cos(h); RetroU.uHK.value= c.userData.headLit? dk : 0;   // 再帰反射 (標識・ガイドポスト)
   RetroU.uHP.value.set(c.position.x+fx*2.2,c.position.y+0.55,c.position.z+fz*2.2); RetroU.uHD.value.set(fx,-0.03,fz).normalize(); } }
  if(typeof Glare!=="undefined"){ const amb=dayK*(1-0.65*WX); const gdk=clamp((0.6-amb)/0.55,0,1); Glare.update(this.car,this.camera,es,gdk); Glare.updateExt(this.camera,gdk); } }
// 空からの光の色: 空そのものの色で照らす (朝夕は暖かく、曇りは灰色、昼は青み)。白を混ぜて色が付きすぎないように
this.hemiLight.color.copy(top).lerp(hor,0.35).lerp(_WHITE,0.45);
// 車体などに映る空 (時刻・天気・土地の色に合わせて作り直す。画質「低」は作らない)
EnvLight.update(this.renderer,this.scene,top,hor,new THREE.Color(biomeAt(es.km).soil),this.sun.position.clone().sub(this.car.position).normalize(),clamp(Math.sin(alt)*1.3,0,1)*(1-0.8*WX),this.sunLight.color);
if(this.streetProbe) this.streetProbe.update(this);
this.updateEnvironment(es,pHere,alt,hor);
if(typeof Rain!=="undefined") Rain.update(this,es,dtR);
if(typeof Crash!=="undefined") Crash.update(this,dtR);   // 衝突の見た目 (倒れる標識・破片・土煙・火花)   // 雨 (雨筋・しぶき・濡れた路面・視界・音・雷)
if(typeof Atmos!=="undefined"){ Atmos.post(this,es,dtR); Spray.update(this,es,dtR); CarWet.update(this,es,dtR); }   // 雲・雲の影・霧の色、水しぶき・砂ぼこり、濡れた車体
this.updateLandmarks(es);
this.updateRoadTrains(es,dtR);
// 前方誘導車: 通常は150m前。信号で先に抜けて赤で分断されたら、その場でハザードを点けて停車し待機
{ const want=this.s+150, fix=typeof Lesson!=="undefined"&&Lesson.active? Lesson.leadFix : null;
  if(this.leadS===undefined||(!fix&&Math.abs(this.leadS-want)>2000)){ this.leadS= fix? this.s+60 : want; this.leadV= fix||es.v; this.leadLat=this.leadLatT=-2.4; }
  // 追い越し (tm.otGo): 前方誘導車が先に対向車線 (右) へ出て、相手の隊列の前 (前方車の 40 m 先) まで行って戻る。出た後は相手の 100 m 前を保つ (相手が詰まって減速しない)
  let leadPass=false, tgtMin=-Infinity; const ot=fix? null : this.otTarget();
  if(ot){ const tRear=ot.a.s-TeamCars.REAR, tFront=ot.a.s+TeamCars.FRONT;
   if(this.leadLatT>0){ if(this.leadS-2.4>tFront+40) this.leadLatT=-2.4; else if(this.leadS+2.4<tRear&&this.oncomingAt(this.leadS)) this.leadLatT=-2.4; else leadPass=true; }   // 戻る (抜けた / 並ぶ前に対向が来た)
   else if(this.leadS+2.4<tFront&&tRear-this.leadS<70&&this.oppClear(this.leadS)){ this.leadLatT=2.4; leadPass=true; }
   if(leadPass||this.leadS-2.4>tFront) tgtMin=tFront+100; }
  else this.leadLatT=-2.4;
  let hold=false, stopAt=Infinity;
  for(const [,ent] of this.lmMap){ if(ent.lm.t!=="signal"||!ent.red) continue;
   const sg=this.sOfKm(ent.lm.km);
   if(sg>this.s && this.leadS>sg) hold=true;                 // ソーラーカーは赤信号の手前、誘導車は通過済み
   else if(sg>this.leadS-2 && sg<want+5) stopAt=Math.min(stopAt,sg-10); } // 誘導車の前が赤 → 停止線で止まる
  if(fix){ hold=false; this.leadHold=false; this.leadV=fix; this.leadS+=fix*dtR; }   // 入門: 前方誘導車が一定の速さで走る
  else if(hold) this.leadHold=true;
  else { this.leadHold=false; const tgt=Math.min(Math.max(want,tgtMin),stopAt), gap=tgt-this.leadS, lim=speedLimitAt(clamp(this.kmOfS(this.leadS),0,TOTAL_KM))/3.6;
   // 自車の速さに合わせて走り、150 m 前を保つ。制限速度を守り、止まるときは手前から減速 (急発進・急停止しない)
   let vT= gap<=0.5? 0 : clamp(es.v+(gap-20)*0.08,0,lim); vT=Math.min(vT,(stopAt<=Math.max(want,tgtMin)? 0 : es.v)+Math.sqrt(Math.max(0,2*2.5*(gap-0.5))));   // 止まる所 (赤信号) へは止まれる速さ、自車に合わせて動く所へは自車の速さ + 追いつける分
   if(!leadPass&&tgtMin>want&&tgtMin<stopAt) vT=clamp(Math.max(ot.a.v,Math.min(lim,(ot.tm.vSet||0)/3.6))+gap*0.15,0,lim);   // 抜いた相手の前 (100 m) で自車を待つ: 相手の速さに合わせる (急に落とさない)
   if(leadPass) vT=Math.max(vT,Math.min(lim,ot.a.v+25/3.6));   // 対向車線にいる間は相手 +25 km/h (制限速度まで) で早く抜ける
   // 前を走る他チームの隊列をすり抜けない: 後方車の 25 m 後ろより前に出ない (道を譲っている・自車を抜いている隊列は見ない)
   if(typeof TeamCars!=="undefined") for(const [tm,a] of TeamCars.ag){ if(a.off||tm.status!=="run"||tm.passing||(tm.otGo&&leadPass)||Math.abs(a.lat+2.4)>1.5) continue;
    const rear=a.s-TeamCars.REAR, g=rear-this.leadS; if(g<-3||g>300) continue;
    vT=Math.min(vT,Math.max(0,a.v+(g-25)*0.3),Math.sqrt(Math.max(0,2*3*(g-12)))+a.v); }
   const v0=this.leadV||0; this.leadV= vT>v0? Math.min(vT,v0+2.0*dtR) : Math.max(vT,v0-4.0*dtR);
   this.leadS+=this.leadV*dtR; }
  if(hold) this.leadV=0;
  if(this.leadHold&&!this._leadHoldMsg){ this._leadHoldMsg=true; Radio.push("赤信号で分断。前方誘導車はハザードを点けて停車・待機します。","前方誘導車"); }
  if(!this.leadHold) this._leadHoldMsg=false;
  const on=this.leadHold&&(performance.now()%800)<400;
  if(this.escortLead.userData.hazMat) this.escortLead.userData.hazMat.color.setHex(on?0xffb020:0x291b0c);
}
this.leadLat+=clamp(this.leadLatT-this.leadLat,-1.3*dtR,1.3*dtR);
// 後方車は自車の通った横の位置をたどる (自車が対向車線へ出れば、同じ所で出て同じ所で戻る)
{ const H=this.latHist; if(H.length&&this.s<H[H.length-1].s-5) H.length=0;
  if(!H.length||this.s-H[H.length-1].s>1) H.push({s:this.s,lat:this.lateral});
  while(H.length>2&&H[1].s<this.s-60) H.shift();
  const sc=this.s-32; let lt=-2.4; for(let i=H.length-1;i>0;i--) if(H[i-1].s<=sc){ const p=H[i-1], q=H[i], t=clamp((sc-p.s)/Math.max(1e-3,q.s-p.s),0,1); lt=p.lat+(q.lat-p.lat)*t; break; }
  this.chaseLat=clamp(lt,-2.4,2.4); }
const lead=this.roadPoint(clamp(this.leadS,0,this.road.builtS-this.SEG));
this.escortLead.position.set(lead.x+Math.cos(lead.h)*this.leadLat,lead.y,lead.z+Math.sin(lead.h)*this.leadLat);
this.escortLead.rotation.y=-lead.h;
const chase=this.roadPoint(Math.max(this.s-32,0));
this.escortChase.position.set(chase.x+Math.cos(chase.h)*this.chaseLat,chase.y,chase.z+Math.sin(chase.h)*this.chaseLat);
this.escortChase.rotation.y=-chase.h;
{ const t=performance.now()%760, k=t<300? 1 : t<380? 0.6 : 0.25;   // 回転灯: 光が回って来たときだけ強く光る
 for(const m of [this.escortLead,this.escortChase]) if(m&&m.userData.beaconMat) m.userData.beaconMat.color.setRGB(1,0.69*k+0.06,0.02*k).multiplyScalar(0.35+0.65*k); }
this.escortLead.visible=(P.mode==="race"&&!es.camp&&es.stopTimer<=0);
this.escortChase.visible=(P.mode==="race"&&!es.camp&&es.stopTimer<=0&&this.s>45);
this.updateAITeams(es,dtR);
if(typeof Traffic!=="undefined") Traffic.update(this,es,dtR);   // 一般車両 (js/render/traffic.js)
if(typeof Wildlife!=="undefined") Wildlife.update(this,es,dtR);   // 動物・路上の死骸 (js/render/wildlife.js)
const fovT= this.cam===4&&this.replayFov? this.replayFov : this.cam===2&&typeof Demo!=="undefined"&&Demo.on? 2*Math.atan(Math.tan(41*Math.PI/180)/Math.max(1,this.camera.aspect))*180/Math.PI : this.cam===2? this.eyeFov(es.v*3.6) : 70+clamp((es.v*3.6-55)/120,0,1)*8;   // デモの運転席: 横長の画面でもキャノピーの外が映らないよう、横の画角を 82° に
if(Math.abs(fovT-this.camera.fov)>0.15){this.camera.fov=lerp(this.camera.fov,fovT,this.cam===4?0.25:0.12);this.camera.updateProjectionMatrix();}
FineBatch.frame(this);
for(const chunk of this.road.chunks){
 MoundBatch.update(chunk.mesh,this.camera,SceneBudget.current().mound); FineBatch.update(chunk.mesh,this.camera);
 StreetLife.update(chunk.mesh,this.camera,dtR);
}
if(typeof PV!=="undefined"){ PV.update(this); PVP.update(this); }   // 画質「PV」の植物 (js/render/pv.js)
if(typeof Grass!=="undefined") Grass.update(this,es,dtR);   // 近くの草 (js/render/grass.js)
const sInt=0
this.speedLines.forEach((pl,i)=>{
  if(sInt<=0){pl.visible=false;return;}
  pl.visible=true;pl.quaternion.copy(this.camera.quaternion);
  const fwd=new THREE.Vector3(0,0,-1).applyQuaternion(this.camera.quaternion);
  const rt=new THREE.Vector3(1,0,0).applyQuaternion(this.camera.quaternion);
  const up=new THREE.Vector3(0,1,0).applyQuaternion(this.camera.quaternion);
  pl.position.copy(this.camera.position)
    .addScaledVector(fwd,26+((i*13)%10))
    .addScaledVector(rt,(i%2?1:-1)*(3.5+((i*37)%50)/10))
    .addScaledVector(up,((i*29)%40)/10-2);
  pl.material.opacity=sInt*0.28;});
Cockpit.renderRear(this);
if(this._camCls!==this.cam){ this._camCls=this.cam; document.body.classList.toggle("cam-drv",this.cam===2); }   // 運転席視点: ハンドルの液晶を隠さないよう、指示の欄を上へ
Post.blur= this.cam===4||this.cam===3? 0 : clamp((es.v-14)/26,0,1);
if(this.escortLead.visible) RoadVehicles.escortPose(this.escortLead,this.leadS,this.leadV,dtR,this.camera);
if(this.escortChase.visible) RoadVehicles.escortPose(this.escortChase,Math.max(this.s-32,0),es.v,dtR,this.camera);
Post.dof= this.cam===4&&this.rp&&this.rp.kind!=="wheel"? {focus:this.camera.position.distanceTo(this.car.position),k:this.rp.kind==="side"||this.rp.kind==="low"||this.rp.kind==="crane"? 0.4 : 1} : null;   /* 道ばたの望遠カメラは弱めに */   // リプレイ: 車にピント (車載カメラは掛けない)   // 速度のぶれ (最高画質。リプレイの固定カメラ・後ろ向きでは掛けない)
if(/[?&]noshadow\b/.test(location.search)){ if(this.sunLight) this.sunLight.castShadow=false; if(this.farSun) this.farSun.castShadow=false; }   // 切り分け用: 影なし
if(typeof Demo!=="undefined"&&Demo.on&&this.cam===4&&Demo.dofV!==undefined) Post.dof=/[?&]nodof\b/.test(location.search)? null : Demo.dofV;   // ?nodof: 切り分け用   // デモ映像: カットごとのピント (ピント送り)
if(typeof VR!=="undefined"&&VR.on()){
 if(SceneBudget.frames||SceneBudget.gl) SceneBudget.clear();
 VR.draw(this.scene,this.camera);
}   // VR: ヘッドセットに描く (ポストプロセスなし)
else {
 const timed=SceneBudget.begin(this.renderer);
 if(typeof Thrift!=="undefined"){ if(this.scene._thr!==this.scene){ this.scene._thr=this.scene; Thrift.init(this); } }
 try{ if(!window._noDraw||typeof Tele!=="undefined"&&Tele.conns.length) Post.render(this.renderer,this.scene,this.camera); }
 finally{ if(timed) SceneBudget.end(); }
}   // 画質「高」はブルーム・周辺減光つき
if(typeof Tele!=="undefined"&&Tele.conns.length) Tele.cam(this.renderer.domElement);   // 監視画面の「車載カメラ」(描いた直後に縮めて送る)
Cockpit.rearHud(this);
},
updateEnvironment(es,pHere,alt,hor){
 const bio=biomeAt(es.km);
 // 遠方地面: 現在地の土色
 const g=this.ground.geometry, ca=g.attributes.color.array, va=g.attributes.aVeg.array, ma=g.attributes.aMisc.array;
 const sc=new THREE.Color(bio.soil).convertSRGBToLinear(), vc=new THREE.Color(bio.veg).convertSRGBToLinear();
 const tw=typeof Town!=="undefined"&&P.mode==="race"? Town.at(es.km) : null; let cv=bio.vis??bio.cov, st=bio.stone;
 if(tw){ sc.setHex(tw.soil).convertSRGBToLinear(); vc.setHex(tw.dry).convertSRGBToLinear(); cv=tw.lawn?.3:.15; st=tw.lawn?0:.25; }   // 町の中は町の地面の色にそろえる
 const gk=[sc.r,sc.g,sc.b,vc.r,vc.g,vc.b,cv,st,bio.field].map(v=>v.toFixed(4)).join();
 if(gk!==this._gcKey){ this._gcKey=gk; for(let i=0;i<g.attributes.position.count;i++){ ca.set([sc.r,sc.g,sc.b],i*3); va.set([vc.r,vc.g,vc.b,cv],i*4); ma.set([0,st,bio.field],i*3); }
  g.attributes.color.needsUpdate=g.attributes.aVeg.needsUpdate=g.attributes.aMisc.needsUpdate=true; }
 // 半球光の地面色=土の照り返し
 this.hemiLight.groundColor.copy(sc).multiplyScalar(1.05);
 // 逃げ水: 晴天・日中・高温ほど強い
 const heat=clamp(((es.Troad??es.Tamb??25)-30)/18,0,1)*clamp((alt-.22)/.48,0,1)
   *(1-.85*(this.wxMix||0))*(1-clamp((es.roadWet||0)*4,0,1));
 const t=performance.now()/1000;
 { const sd=this.sun.position.clone().sub(this.car.position).normalize(), sc=this.sunLight.color.clone().multiplyScalar(this.sunLight.intensity*(sd.y>0?1:0));
  SceneMats.eachRoad(u=>{ u.uMirage.value=heat*(bio.urban?0.3:1); u.uSkyCol.value.copy(hor).multiplyScalar(1.05); u.uTime.value=t; u.uSunDir.value.copy(sd); u.uSunCol.value.copy(sc); }); if(typeof PHOTO!=="undefined") PHOTO.sun.value.copy(sd); }
 Horizon.update(this,es);
},
/* 川の跡: 曲がりながら道の下を横切る砂の川床 (地面の起伏に沿わせ、縁は土と草へ消す)、両岸のリバーレッドガム、流木と石。雨季だけ水が流れる川なので、大会の時期は乾いている */
creek(g,bs,lm,rp0,Lw,Rw,wet){
 const s0=this.sOfKm(lm.km), cs=Math.cos(rp0.h), sn=Math.sin(rp0.h), e=Math.max(Lw,Rw)+1.6, a1=rnd()*6.28, a2=rnd()*6.28, sl=rndr(-.16,.16), X=216;
 const onRd=(x,z,p)=>Guardrail.onBranch(this,rp0.x+cs*x-sn*z,rp0.z+sn*x+cs*z,p);   // 脇道の上には川床も木も石も置かない
 const gy=(x,z)=>{ const S=clamp(s0-z,0,this.road.builtS-.01), q=this.roadPoint(S), wx=rp0.x+cs*x-sn*z, wz=rp0.z+sn*x+cs*z; return Scenery.groundY(this,S,(wx-q.x)*Math.cos(q.h)+(wz-q.z)*Math.sin(q.h))-rp0.y; };
 const mid=x=>{ const k=clamp((Math.abs(x)-e)/40,0,1); return k*(7*Math.sin(x*.021+a1)+2.6*Math.sin(x*.063+a2)+sl*x); }, hw=x=>8+1.8*Math.sin(x*.037+a2);
 const so=new THREE.Color(biomeAt(lm.km).soil).convertSRGBToLinear(), sand=new THREE.Color(.56,.43,.29).lerp(so,.3), damp=new THREE.Color(.17,.125,.08).lerp(so,.2), C=new THREE.Color(), V=[-1.55,-1.15,-.8,-.4,0,.4,.8,1.15,1.55];
 for(const sd of [-1,1]){ const p=[], col=[], idx=[]; let n=0;
  for(let a=e;a<=X;a+=6){ const x=sd*a, m=mid(x), w=hw(x), far=1-clamp((a-150)/60,0,1); for(const v of V){ const z=m+v*w, t=Math.abs(v), rd=onRd(x,z,2.6); p.push(x,gy(x,z)+(rd?-.25:.05-.10*Math.max(0,1-t)),z); C.copy(sand).lerp(damp,wet?.55*(1-t*.6):.22*Math.max(0,Math.sin(x*.05+v*2+a1))); col.push(C.r,C.g,C.b,rd?0:clamp((1.5-t)/.62,0,1)*far*clamp((a-e)/9+.1,0,1)); }
   if(n){ const j=(n-1)*9; for(let k=0;k<8;k++) idx.push(j+k,j+k+1,j+k+9,j+k+1,j+k+10,j+k+9); } n++; }
  const ge=new THREE.BufferGeometry(); Scenery.upWind(p,idx); ge.setAttribute("position",new THREE.Float32BufferAttribute(p,3)); ge.setAttribute("color",new THREE.Float32BufferAttribute(col,4)); ge.setIndex(idx); ge.computeVertexNormals();
  const me=new THREE.Mesh(ge,PVG.sand()); me.receiveShadow=true; me.renderOrder=-1; g.add(me); }
 const lots=Scenery.stationLots(this,s0-60,s0+60), free=(x,z)=>!Scenery.inStation(lots,rp0.x+x*cs-z*sn,rp0.z+x*sn+z*cs,2)&&!onRd(x,z,2);
 for(let i=0;i<26;i++){ const x=(rnd()<.5?-1:1)*(e+4+Math.pow(rnd(),1.3)*170), z=mid(x)+(rnd()<.5?-1:1)*(hw(x)*rndr(1.15,1.7)); if(free(x,z)) PR.tree(bs,x,gy(x,z),z,"redgum",rndr(.75,1.2)); }   // 川沿いだけに大きな木が並ぶ
 for(let i=0;i<22;i++){ const x=(rnd()<.5?-1:1)*(e+2+rnd()*90), z=mid(x)+rndr(-1.1,1.1)*hw(x), r=rndr(.12,.42); if(!onRd(x,z,1)) PR.rock(bs,x,gy(x,z)-r*.2,z,r,0x9a8468); }
 for(let i=0;i<5;i++){ const x=(rnd()<.5?-1:1)*(e+6+rnd()*60), z=mid(x)+rndr(-.8,.8)*hw(x), l=rndr(2.5,6), r=rndr(.07,.16), y=rnd()*3.14; if(!onRd(x,z,4)) bs.get("solid").add(tpl("cyl8"),M4(x,gy(x,z)+r,z,r,l,r,y,Math.PI/2-.04,0),linCol(0x8b7f70)); }   // 流木
},
removeLandmark(ent){
 this.scene.remove(ent.mesh);
 // この地点のために作った形を GPU から解放する。標識板の共有の形 (_gridWarning) と、共有の材質 (SceneMats) は残す
 const own=new Set(Object.values(SceneMats._m||{}).map(d=>d.mat)), keep=this._gridWarning;
 ent.mesh.traverse(m=>{
  if(m.isInstancedMesh){ m.dispose(); return; } if(!(m.isMesh||m.isLine||m.isPoints)||m.isSprite) return;
  if(m.geometry&&!(keep&&m.geometry===keep.geometry)) m.geometry.dispose();
  if(m.userData.signBoard&&!(keep&&m.material===keep.material)||m.material&&!Array.isArray(m.material)&&!m.material.map&&!own.has(m.material)&&!(keep&&m.material===keep.material)) m.material.dispose();
 });
},
updateLandmarks(es){
const range=1000;
const visNow=Route.vis(es.km);
for(const lm of LANDMARKS){
if((lm.t==="river"||lm.t==="bridge")&&P.mode==="race"&&Route.real(lm.km)&&(lm.t==="river"&&OsmRoute.riverAt(lm.km,0.35)||typeof Gulf!=="undefined"&&lm.km>2718.3&&lm.km<2718.95)) continue;   // 実寸の橋と川がある
if((lm.t==="bridge"||lm.t==="rail")&&P.mode==="race"&&OsmRoute.gsepNear(lm.km,0.35)) continue;   // 町の外の立体交差はチャンク側 (Scenery.gradeSeps) で描く
if(lm.t==="hwmarker"||lm.t==="distsign"||lm.t==="warn"||lm.t==="otl"||lm.t==="works"||lm.t==="gravel"||lm.t==="tower"||lm.t==="solarfarm") continue; // チャンク側で生成
const distVis=Route.vis(lm.km)-visNow;
if((lm.t==="river"||lm.t==="bridge")&&this.sOfKm(lm.km)+70>this.road.builtS&&distVis>250) continue;   // 前後の脇道ができてから (ガードレールを口で切る)
const interactive=Route.inZone(lm.km);
const key=lm.km+"_"+lm.t;
if(distVis>-80 && distVis<range){
let ent=this.lmMap.get(key);
if(!ent){
const mesh=this.mkLandmark(lm);
ent={mesh,lm,red:false,decided:false,t0:performance.now()};
if(lm.t==="signal"&&interactive&&(Math.random()<0.4||(P.event&&lm.km>0.4&&lm.km<0.7)||(typeof Lesson!=="undefined"&&Lesson.redAt(lm.km)))){ ent.red=true; }   // イベントの課題 1: McMinn Street の信号は必ず赤
this.lmMap.set(key,ent);
this.scene.add(mesh);
}
const sVis=this.sOfKm(lm.km);
const rp=this.roadPoint(clamp(sVis,0,this.road.builtS-this.SEG));
ent.mesh.position.set(rp.x,rp.y,rp.z);
ent.mesh.rotation.y=-rp.h;
if(ent.lm.t==="signal"&&ent.mesh.userData.setRed){
ent.mesh.userData.setRed(ent.red);
if(ent.red&&!ent.decided&&(distVis<50||performance.now()-ent.t0>15000)){   // 赤は自車が近づくか、出てから 15 秒で数え始める (自車が遠くで止まっていても青に変わる)
ent.decided=true;
this.redSignalKm=ent.lm.km;
setTimeout(()=>{ ent.red=false; if(this.redSignalKm===ent.lm.km) this.redSignalKm=null; },(10+Math.random()*15)*1000);
}
}
} else {
const ent=this.lmMap.get(key);
if(ent){ this.removeLandmark(ent); this.lmMap.delete(key); }
}
}
},
/* 動く障害物 (他チームの車・誘導車・ロードトレイン): 回転箱 {x,z,h,L,W,v} */
dynColliders(es){
 const out=[], add=(m,L,W,v,kind)=>{ if(!m||!m.visible) return;
  const train=m.userData.rt||(m.userData.units&&m);
  if(train&&TrainMotion.colliders(out,train,m,v)) return;
  if(!m.userData._cz){ // メッシュの原点から車体中心までのずれ (ローカル z) を一度だけ測る
   const q=m.position.clone(), r=m.rotation.y; m.position.set(0,0,0); m.rotation.y=0; m.updateMatrixWorld(true);
   const b=new THREE.Box3().setFromObject(m); m.userData._cz=[(b.min.x+b.max.x)/2,(b.min.z+b.max.z)/2]; m.position.copy(q); m.rotation.y=r; m.updateMatrixWorld(true); }
  const [ox,oz]=m.userData._cz, c=Math.cos(m.rotation.y), sn=Math.sin(m.rotation.y);
  out.push({t:2,x:m.position.x+ox*c+oz*sn,z:m.position.z-ox*sn+oz*c,h:-m.rotation.y,L,W,v,kind,m}); };   // m: 見た目 (へこみ・ハザード) 用
 for(const sl of this.aiPool||[]) if(sl.team&&sl.mesh){ const v=(sl.team.vNow||0)/3.6; add(sl.mesh,4.9,2.0,v,"vehicle"); add(sl.lead,5.6,2.0,v,"vehicle"); add(sl.chase,5.6,2.0,v,"vehicle"); }
 add(this.escortLead,5.6,2.0,es.v,"vehicle"); add(this.escortChase,5.6,2.0,es.v,"vehicle");
 for(const rt of this.roadTrains) add(rt.mesh,53,2.6,-TrainMotion.speed,"vehicle");
 if(typeof Traffic!=="undefined") Traffic.colliders(add);
 if(typeof Wildlife!=="undefined") Wildlife.colliders(add);
 return out;
},
updateRoadTrains(es,dtR){
if(P.mode==="race"&&!es.camp&&!Route.inZone(es.km)){
es.nextRoadTrainH-=dtR*Route.scaleAt(es.km)/3600;
if(es.nextRoadTrainH<=0&&((typeof Traffic!=="undefined"&&Traffic.passing())||this.oppBusy()||(typeof TeamCars!=="undefined"&&[...TeamCars.ag.values()].some(b=>b.mode==="pass")))) es.nextRoadTrainH=0.01;   // 一般車両・他チーム・自車の隊列が右の車線で追い越し中は、対向のロードトレインを出さない
else if(es.nextRoadTrainH<=0){
es.nextRoadTrainH=1/Math.max(0.1,PRO.trainPerHour*(0.7+0.6*Math.random()));
const t=this.mkRoadTrain();
this.scene.add(t);
this.roadTrains.push({mesh:t, sVis:this.s+1100, warned:false});
Radio.push("前方からロードトレイン接近中!すれ違い注意。","偵察車");
}
}
for(let i=this.roadTrains.length-1;i>=0;i--){
const rt=this.roadTrains[i];
rt.sVis-=TrainMotion.speed*dtR;
const rp=this.roadPoint(clamp(rt.sVis,0,this.road.builtS-this.SEG));
const rl=TrainMotion.oncoming(rp);   // 対向車線 (分離帯の向こう側)
rt.mesh.position.set(rp.x+Math.cos(rp.h)*rl,rp.y,rp.z+Math.sin(rp.h)*rl);
rt.mesh.rotation.y=-rp.h;
const rel=rt.sVis-this.s;
RoadTrain.range(rt.mesh,rel,-rt.sVis);
this.poseRT(rt.mesh,z=>rt.sVis-z,TrainMotion.oncoming,dtR,TrainMotion.speed);
if(!rt.warned&&rel<180){ rt.warned=true; Snd.horn(); }
if(Math.abs(rel)<18 && !rp.ow && Math.abs(this.lateral-rl)<2 && es.v*3.6>15 && !es.fire){
if(P.event) EventGame.onTrainHit(); else Engine.ignite("ロードトレインと正面衝突");
}
// レースでは横力が足回りに入る。簡易イベントだけ従来の揺れを残す。
if(P.event&&Math.abs(rel)<12&&es.v>5) this.car.position.y+=Math.random()*0.03;
if(rel<-250){ this.scene.remove(rt.mesh); RoadTrain.dispose(rt.mesh);
this.roadTrains.splice(i,1); }
}
},
};
