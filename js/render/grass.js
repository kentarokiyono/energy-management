"use strict";
/* ============ 近くの草 (スピニフェックス・枯れ草の株) ============
 カメラのまわり (後ろ 40 m 〜 前 220 m、道の外 1 〜 75 m) に、細い葉を束ねた株を大量に置く (1 つの形を何千回も描く方法)。
  ・置き場所は道に沿った区画 (6 m) ごとに決まった乱数で決める (同じ所に同じ株。行ったり来たりしてもちらつかない)
  ・多さと種類は土地の植生 (Scenery.floraWeights・biome の被覆) から。スピニフェックス = 低く丸い株、枯れ草 = 細く背が高い株
  ・風でそよぐ (先ほど大きく)。画質で数を減らす (標準 65 %・低 35 %)
 遠く (75 m より先) はこれまでどおり景色の部品 (PR.spinifex / PR.grass)。毎フレーム View から Grass.update */
const Grass={
 CELL:6, BACK:40, AHEAD:220, OFF0:1.2, OFF1:75, MAX:18000,
 mesh:null, cells:new Map(), dirty:false, mat:null, t:0,
 // 1 枚のアトラスに、丸く垂れる葉と、乾季の穂を付けた草を描く。
 // 形は画質・端末によらず一定。地形と景観に使う乱数列には触れない。
 atlas(){
  if(this._atlas) return this._atlas;
  const [cv,c]=_cv(512,512);
  let seed=737;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  for(const windblown of [false,true]) for(const tall of [false,true]){
   c.save(); c.translate(tall?384:128,windblown?256:0);
   // 外側ほど短い葉を扇状に出す。根元を複数に分けて、棒状の輪郭を避ける。
   for(let i=0;i<(windblown?190:250);i++){
    const a=rand()*2-1, x=a*40+rand()*25-12, end=a*117;
    const broken=windblown&&a<-.26 ? .57 : 1;
    const h=(tall?175:220)*(.28+.72*rand())*(1-.44*a*a)*broken;
    const mid=255-h*(.75+.53*Math.abs(a)), bend=x+(end-x)*.36+(windblown?21:0);
    const l=132+rand()*118, w=.8+rand()*1.7;
    c.fillStyle=`rgb(${l},${l*.98},${l*(.7+.3*rand())})`;
    c.beginPath(); c.moveTo(x-w,256); c.quadraticCurveTo(bend-w,mid,end,255-h);
    c.quadraticCurveTo(bend+w,mid,x+w,256); c.fill();
   }
   if(tall) for(let i=0;i<(windblown?7:19);i++){
    const x=rand()*96-48, dx=windblown?rand()*54+8:rand()*132-66, y=26+rand()*97;
    c.strokeStyle="#ffefcc"; c.lineWidth=1.25;
    c.beginPath(); c.moveTo(x,256); c.quadraticCurveTo(x,y+64,x+dx,y); c.stroke();
    c.save(); c.translate(x+dx,y); c.rotate(dx/86);
    c.fillStyle="#ffeabe";
    for(let j=0;j<12;j++){
     c.beginPath(); c.ellipse(j%2?1:-1,2-j*1.55,1.2,3.7,j%2 ? .42 : -.42,0,Math.PI*2); c.fill();
    }
    c.restore();
   }
   c.restore();
  }
  return this._atlas=foliageTexture(cv,[203,201,184],2);
 },
 // 遠くは交差した 2 枚。近くは同じ根元・輪郭を保ち、葉を途中で反らせて前後にも重ねる。
 geo(near){
  const pos=[], normals=[], uv=[], color=[], idx=[];
  const layers=near?4:2, steps=near?2:1;
  for(let i=0;i<layers;i++){
   const a=i*Math.PI/2+(i>1 ? .76 : 0), ca=Math.cos(a), sa=Math.sin(a);
   const height=[1,.94,.69,.74][i], offset=[0,0,.23,-.22][i];
   for(let k=0;k<=steps;k++){
    const t=k/steps, y=height*t, w=(i<2?1:.82)*(.69+.37*t), z=offset+.16*t*t;
    const light=(.22+.84*Math.min(1,y*1.6))*(i>1 ? .87 : 1);
    const first=pos.length/3;
    for(const side of [-1,1]){
     pos.push(side*w*ca-z*sa,y,side*w*sa+z*ca);
     normals.push(side*ca*.4,.92,side*sa*.4);
     uv.push(side===1 ? .99 : .01,t);
     color.push(light,light,light*(.86+.14*y));
    }
    if(k) idx.push(first-2,first-1,first,first,first-1,first+1);
   }
  }
  const g=new THREE.BufferGeometry();
  for(const [name,arr,size] of [["position",pos,3],["normal",normals,3],["color",color,3],["uv",uv,2]])
   g.setAttribute(name,new THREE.Float32BufferAttribute(arr,size));
  g.setIndex(idx); return g;
 },
 build(view){
  const mat=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide,map:this.atlas(),alphaTest:.26});
  mat.userData.u=WindU;   // 葉と同じ風 (js/render/materials.js)
  mat.onBeforeCompile=(sh)=>{ Object.assign(sh.uniforms,mat.userData.u);
   sh.vertexShader="uniform float uTime;\nuniform vec2 uWind;\n"+sh.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
   #ifdef USE_INSTANCING
   { // 背丈と幅の比から穂の有無を選ぶ。既存のインスタンス行列だけを使う。
     float tall=step(.86*length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
     // 回転から草姿を選ぶ。同じ株は遠近とも同じ輪郭にする。
     float bent=step(0.,instanceMatrix[0].z);
     vUv=.5*(vec2(uv.x,mix(.008,.992,uv.y))+vec2(tall,bent));
     transformed.x+=.14*uv.y*(bent*2.-1.);
     float aT=uv.y;
     float ph=instanceMatrix[3].x*0.23+instanceMatrix[3].z*0.19; float s=sin(uTime*1.9+ph)*0.6+sin(uTime*3.7+ph*1.7)*0.25+0.35;
     transformed.xz+=uWind*s*0.10*aT*aT; }
   #endif`).replace("#include <lights_lambert_vertex>","#include <lights_lambert_vertex>\n#ifdef DOUBLE_SIDED\nvLightBack=vLightFront;\n#ifndef PHYSICALLY_CORRECT_LIGHTS\n#endif\nvIndirectBack=vIndirectFront;\n#endif"); };   // 葉の裏も表と同じ明るさ (裏側が黒く見えない)
  this.mat=mat;
  const mk=(g)=>{ const m=new THREE.InstancedMesh(g,mat,this.MAX); m.count=0; m.frustumCulled=false; m.receiveShadow=true; m.castShadow=false;
   m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   m.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(this.MAX*3),3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
   view.scene.add(m); return m; };
  if(this.meshFar&&this.meshFar.parent) this.meshFar.parent.remove(this.meshFar);
  this.mesh=mk(this.geo(true)); this.meshFar=mk(this.geo(false));
  // 近くの株の根元にだけ淡い陰。草の行列と樹木の陰の画像を再利用し、まとめて 1 回描く。
  const shade=makeAoBlobMaterial(); shade.opacity=.68;
  const plane=new THREE.PlaneGeometry(1.65,1.5).rotateX(-Math.PI/2).translate(0,.105,0);
  this.shade=new THREE.InstancedMesh(plane,shade,0);
  this.shade.instanceMatrix=this.mesh.instanceMatrix; this.shade.frustumCulled=false;
  this.mesh.add(this.shade);
  this.scene=view.scene; this.reset(); },
 reset(){ this.cells.clear(); this.dirty=true; },
 /* 区画 i (s = i·CELL) の株: [x,y,z, 回転, 横の大きさ, 縦の大きさ, r,g,b] の並び */
 /* 1 区画の草。左折車線の舗装・川床・敷地など (view.road.lots の円) の中の株は抜く */
 cell(view,i){ const o=this.cell0(view,i); if(!o.length) return o; const c=view.roadPoint(Math.min(view.road.builtS-.02,Math.max(0,(i+.5)*this.CELL))), L=(view.road.lots||[]).filter(l=>(l.x-c.x)**2+(l.z-c.z)**2<(l.r+this.OFF1+40)**2); if(!L.length) return o;
  let n=0; for(let j=0;j<o.length;j+=9){ const x=o[j], z=o[j+2]; if(L.some(l=>(x-l.x)**2+(z-l.z)**2<l.r*l.r)) continue; if(n!==j) for(let k=0;k<9;k++) o[n+k]=o[j+k]; n+=9; } o.length=n; return o; },
 cell0(view,i){
  const out=[], s0=i*this.CELL; if(s0<0||s0>view.road.builtS-1) return out;
  const km=view.kmOfS(s0+this.CELL/2), zoned=typeof Route!=="undefined"&&Route.zoneFade&&Route.zoneFade(km)<0.99;
  const bio=biomeAt(km); if(bio.urban||typeof Town!=="undefined"&&Town.at(km)||zoned&&(townKind(km)||OsmRoute.townAt(km))) return out;
  const fw=Scenery.floraWeights(km), sp=fw.spinifex||0, gr=fw.grass||0, sb=(fw.saltbush||0)*0.5, tot=sp+gr+sb;
  if(tot<0.05&&bio.verge<.05&&bio.bush<.05) return out;
  const k=typeof GFX!=="undefined"? GFX.cur().density : 1, SH=view.SHOULDER;
  let seed=(i*2654435761)>>>0; const rnd=()=>{ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; };
  const n=Math.round(Math.min(1.4,tot)*(0.45+0.6*bio.cov)*200*k*1.6);   // (衛星の草地の多さで間引く分を見込む)
  const c=new THREE.Color(), lots=Scenery.stationLots(view,s0,s0+this.CELL), RS=typeof Roadside!=="undefined"?Roadside.at(km):null, tint=RS&&new THREE.Color(RS.tint);   // 道端の景色の表 (js/render/roadside.js)
  this.verge(view,s0,km,bio,k,lots,rnd,out,zoned);
  if(zoned) return out;   // 右左折の区間・CS の構内は道端の草だけ (舗装・分岐をよける)
  const near=this.nearBr(view,s0), kindSkip=(d,u)=>d<16&&u<.8*bio.verge;
  for(let j=0;j<n;j++){
   const sd=rnd()<0.5?-1:1, off=sd*(SH+this.OFF0+Math.pow(rnd(),1.45)*(this.OFF1-this.OFF0)), s=s0+rnd()*this.CELL;
   if(Scenery.salt(km,off)||RS&&Math.abs(off)<SH+RS.gap) continue;
   // 衛星の 10 m マス (WorldCover) があればその分類で: 0 裸地・建物・水 1 木 2 低木 3 草地。無ければ 300 m の草地の多さ
   const vc= typeof TreeData!=="undefined"? TreeData.cls(Scenery.dataKm(view,s),off) : -1, u0=rnd();
   if(vc>=0){ if(u0>[0.08,0.45,0.55,1][vc]) continue; }
   else if(typeof LandCover!=="undefined"&&LandCover.ok()&&u0*1.6>LandCover.k(km,sd,off,"grass")) continue;
   const q=Scenery.at(view,s,off); if(!Number.isFinite(q.y)||lots.length&&Scenery.inStation(lots,q.x,q.z,.45)||near&&!Scenery.roadClear(view,q.x,q.z,s)) continue;
   // まばらにまとまる (広い濃淡)
   if(vc!==3&&vnoise(q.x*0.045+1.3,q.z*0.045-2.1)<0.18+0.3*(1-bio.cov)) continue;
   if(kindSkip(Math.abs(off)-SH,rnd())) continue;   // 道端は枯れ草 (verge) が主
   const r=rnd()*tot; let kind= r<sp? 0 : r<sp+gr? 1 : 2; if(RS&&kind!==1&&hash2(q.x*3.1,q.z*1.7)<RS.st) kind=1;
   const big=(0.75+rnd()*0.6)*(vc===3?1.25:1);
   let sx,sy;
   if(kind===0){ sx=(0.6+rnd()*0.5)*big; sy=(0.5+rnd()*0.25)*big; c.setHex(Look.leaf(rnd()<0.6?0x8c8a48:0x7c8550)); }        // スピニフェックス: 低く丸い、くすんだ黄緑
   else if(kind===1){ sx=(0.35+rnd()*0.2)*big; sy=(0.9+rnd()*0.8)*big; c.setHex(Look.straw(rnd()<0.7?0xb39758:0x9c8754)); }      // 枯れ草: 細く高い、麦わら色
   else { sx=(0.6+rnd()*0.3)*big; sy=(0.4+rnd()*0.2)*big; c.setHex(Look.leaf(rnd()<0.5?0x7f8a70:0x8b958c)); }                  // ソルトブッシュ: 灰緑
   // 同じ群落は色・高さが揃い、隣の群落とは枯れ具合が違う。
   const patch=vnoise(q.x*.19,q.z*.19), dry=kind===1;
   sx*=dry?1.88:1.18; sy*=dry ? .35+.54*patch : .83+.33*patch;
   if(RS){ const f=clamp((Math.abs(off)-SH-18)/40,0,1), g=RS.gh+(1-RS.gh)*f*.6; sy*=g; sx*=.55+.45*g; c.lerp(tint,RS.gm*(1-f*.5)*(dry?1:.6)); }   // 道に近いほど、映像の高さ・色へ
   const v=(.72+rnd()*.28)*(.75+.52*patch);
   c.r*=v*.70; c.g*=v*(.76-.06*patch); c.b*=v*(dry?1.01-.15*patch:.72);
   out.push(q.x,q.y-0.03,q.z,rnd()*6.283,sx,sy,c.r,c.g,c.b); }
  return out; },
 /* 分岐の道の近くか (路面の上に草を生やさない確認が要るか) */
 nearBr(view,s0){ return view.branches.some(b=>Math.abs(b.sJ-s0)<b.len+70); },
 /* 道端の枯れ草 (舗装の端から 1.2〜22 m) と、南部の低木 (〜75 m)。衛星の 10 m マスは道端の細い草の帯を拾えないので、
    車載映像で見た濃さ (biome の verge・bush) で置く。数は画質で減らし、減らした分は株を大きくする */
 verge(view,s0,km,bio,k,lots,rnd,out,zoned){
  const RS=typeof Roadside!=="undefined"?Roadside.at(km):null, tint=RS&&new THREE.Color(RS.tint), gap=RS?RS.gap:0, gh=RS?RS.gh:1;
  const c=new THREE.Color(), SH=view.SHOULDER, W=view.ROAD_W, near=this.nearBr(view,s0), big=1/Math.sqrt(Math.max(.3,k)); if(k<.5) k*=.6;   // 画質「低」はさらに減らす
  const put=(sd,off,s,sx,sy,hex,v)=>{
   if(Scenery.salt(km,off)||zoned&&(Scenery.csZone(km,off)||Scenery.pavedSite(view,s,off))) return;
   const q=Scenery.at(view,s,off); if(q.blocked||!Number.isFinite(q.y)||lots.length&&Scenery.inStation(lots,q.x,q.z,.45)) return;
   if(near&&(Scenery.brNear(view,s,0,sd)||!Scenery.roadClear(view,q.x,q.z,s))) return;
   c.setHex(hex); out.push(q.x,q.y-.04,q.z,rnd()*6.283,sx*big,sy,c.r*v,c.g*v,c.b*v); };
  const straw=(hex)=> tint? c.setHex(Look.straw(hex)).lerp(tint,RS.gm).getHex() : Look.straw(hex);
  for(let j=Math.round(560*bio.verge*k*(RS?RS.gk:1));j>0;j--){
   const sd=rnd()<.5?-1:1, u=rnd(), off=sd*(W+.9+gap+20*Math.pow(u,1.25)), s=s0+rnd()*this.CELL, r1=rnd(), r2=rnd(), r3=rnd();
   // 数十 m のむらで、刈られた所・土の見える所を残す。道に近いほど低い
   const patch=vnoise(s*.021+sd*9.1,off*.09+km); if(r1>.35+1.5*patch) continue;
   const far=Math.min(1,(Math.abs(off)-W-.9-gap)/3.8); if(rnd()>.35+1.3*far) continue; const h=(.14+.56*far)*(.65+.7*patch)*(.75+.5*r2)*gh;
   put(sd,off,s,Math.min(.36+.34*r3,.12+h),h,straw(r2<.6?0xb89d62:r2<.88?0xa78f5c:0x8f8450),(.62+.3*r3)*(.8+.35*patch)); }
  for(let j=Math.round(210*bio.bush*k);j>0;j--){
   const sd=rnd()<.5?-1:1, off=sd*(SH+3+71*Math.pow(rnd(),1.3)), s=s0+rnd()*this.CELL, r1=rnd(), r2=rnd();
   if(r1>.3+1.4*vnoise(s*.03-4.2,off*.05+sd*3.3)) continue;
   put(sd,off,s,.7+.6*r2,.38+.42*r1*r2+.12*r2,Look.bush(r1<.55?0x74805f:r1<.8?0x84907f:0x6b7050),.33+.2*r2); }
 },
 _m:new THREE.Matrix4(), _q:new THREE.Quaternion(), _e:new THREE.Euler(), _p:new THREE.Vector3(), _s:new THREE.Vector3(),
 // 草は影を落とさない。単一視点では視野の外側に余裕をとり、画面外の株を転送・描画しない。
 _frustum:new THREE.Frustum(), _saved:new THREE.Frustum(), _vp:new THREE.Matrix4(), _eye:new THREE.Vector3(),
 _setView(view){
  const c=view.camera, cull=!(view.cam===2&&view.rearRT)&&!(typeof VR!=="undefined"&&VR.on());
  if(cull!==this._cull||this._eye.distanceToSquared(c.position)>36) this.dirty=true;
  if(cull){
   c.updateMatrixWorld();
   this._frustum.setFromProjectionMatrix(this._vp.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse));
   // 側面の法線が 0.08 以上変化したら再判定 (向き・ズーム・画面サイズの変更)
   for(let i=0;i<4;i++) if(this._frustum.planes[i].normal.distanceToSquared(this._saved.planes[i].normal)>0.08**2) this.dirty=true;
  }
  if(this.dirty){ this._eye.copy(c.position); this._saved.copy(this._frustum); this._cull=cull; }
 },
 /* 草を隠す四角: 野営地の床・休憩所の敷地 [x, z, cos, sin, 横の中心, 横の半分, 縦の半分] */
 pads(view,es){
  const L=[], add=(o,h,cx,hx,hz)=>L.push([o.x,o.z,Math.cos(h),Math.sin(h),cx,hx,hz]);
  if(es.camp&&view.pitGroup.visible) add(view.pitGroup.position,-view.pitGroup.rotation.y,0,7.5,10.5);
  for(const e of view.lmMap.values()){ if(e.lm.t==="camp") add(e.mesh.position,-e.mesh.rotation.y,view.ROAD_W+18,14,30); else if(e.lm.t==="river"&&typeof PV!=="undefined"&&PV.on()) add(e.mesh.position,-e.mesh.rotation.y,0,60,8); }
  const key=L.map(p=>p.map(v=>v.toFixed(1)).join()).join("|"); if(key!==this._padKey){ this._padKey=key; this.dirty=true; }
  return L; },
 _onPad(L,x,z){ for(const p of L){ const dx=x-p[0], dz=z-p[1]; if(Math.abs(dx*p[2]+dz*p[3]-p[4])<p[5]&&Math.abs(dz*p[2]-dx*p[3])<p[6]) return true; } return false; },
 _outside(x,y,z){
  this._p.set(x,y,z);
  // カメラ移動 6 m + 株の高さと風 4 m + 視野の変化分
  const margin=10+0.08*this._eye.distanceTo(this._p);
  for(let i=0;i<4;i++) if(this._saved.planes[i].distanceToPoint(this._p)<-margin) return true;
  return false;
 },
 update(view,es,dtR){
  // 風: 天気の風の向き・強さでそよぐ (車から見た向かい風・横風を世界の向きへ戻す)。強いときは突風で揺れ幅が変わる
  this.t+=dtR; const u=WindU; u.uTime.value=this.t;
  const hd=es.lastHead||0, cr=es.lastCross||0, ms=Math.hypot(hd,cr), fx=Math.sin(view.ch), fz=-Math.cos(view.ch), rx=Math.cos(view.ch), rz=Math.sin(view.ch);
  const w=Math.min(1.8,0.25+ms/7)*(1+0.25*Math.sin(this.t*0.7)*Math.min(1,ms/8))*(typeof Demo!=="undefined"&&Demo.on?Demo.windK:1), ux=ms>0.05? (-hd*fx-cr*rx)/ms : rx, uz=ms>0.05? (-hd*fz-cr*rz)/ms : rz;
  u.uWind.value.set(ux*w,uz*w);
  const on=P.mode==="race"&&view.road&&view.scene&&!P.event;
  if(!on){ if(this.mesh) this.mesh.visible=false; if(this.meshFar) this.meshFar.visible=false; return; }
  if(!this.mesh||this.scene!==view.scene) this.build(view);
  if(this._road!==view.road){ this._road=view.road; this.reset(); }   // 道を作り直した (別の場所から走る)

  { const g=GFX.key()+GFX.pvLevel(); if(this._gfx!==g){ this._gfx=g; this.reset(); } }
  if(this._lastS!=null&&Math.abs(view.s-this._lastS)>400) this.reset(); this._lastS=view.s;   // 場所が飛んだ
  const a=Math.floor((view.s-this.BACK)/this.CELL), b=Math.floor((view.s+this.AHEAD)/this.CELL);
  for(const key of [...this.cells.keys()]) if(key<a||key>b){ this.cells.delete(key); this.dirty=true; }
  let made=0; for(let i=a;i<=b&&made<8;i++) if(!this.cells.has(i)){ this.cells.set(i,this.cell(view,i)); made++; this.dirty=true; }   // 1 フレームに 8 区画まで (重くならない)
  const radius=SceneBudget.current().grass;
  if(this._radius!==radius){ this._radius=radius; this.dirty=true; }
  this._setView(view); const pads=this.pads(view,es);
  if(this.dirty){ this.dirty=false; const Ms=[this.mesh,this.meshFar], cnt=[0,0], cx=view.camera.position.x, cz=view.camera.position.z, R2=radius*radius;
   for(const arr of this.cells.values()) for(let j=0;j<arr.length;j+=9){
    if(this._cull&&this._outside(arr[j],arr[j+1],arr[j+2])) continue;
    if(pads.length&&this._onPad(pads,arr[j],arr[j+2])) continue;
    const dx=arr[j]-cx, dz=arr[j+2]-cz, w=dx*dx+dz*dz<R2? 0 : 1, M=Ms[w], n=cnt[w]; if(n>=this.MAX) continue; const cl=M.instanceColor.array;
    this._e.set(0,arr[j+3],0); this._q.setFromEuler(this._e); this._p.set(arr[j],arr[j+1],arr[j+2]); this._s.set(arr[j+4],arr[j+5],arr[j+4]);
    this._m.compose(this._p,this._q,this._s); M.setMatrixAt(n,this._m); cl[n*3]=arr[j+6]; cl[n*3+1]=arr[j+7]; cl[n*3+2]=arr[j+8]; cnt[w]++; }
   for(let w=0;w<2;w++){ const M=Ms[w]; M.count=cnt[w]; if(!M.count) continue;
    // 全株分のバッファのうち、今回描く先頭部分だけを転送
    for(const attr of [M.instanceMatrix,M.instanceColor]){
     attr.updateRange.count=M.count*attr.itemSize; attr.needsUpdate=true;
    } } }
  this.mesh.visible=this.mesh.count>0; this.meshFar.visible=this.meshFar.count>0;
  this.shade.count=this.mesh.count; this.shade.visible=GFX.key()!=="low";
 },
};
