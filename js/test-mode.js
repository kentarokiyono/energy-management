"use strict";
const _TM_TOP=new THREE.Color(), _TM_HOR=new THREE.Color(), _TM_W=new THREE.Color(1,1,1);
const Test={
PIT_KMH:20,   // ピットレーンの制限速度 (km/h)
active:false, kind:"circuit", state:"ready",
scene:null, camera:null, car:null, carBody:null, canopy:null,
x:0,z:0,heading:0,v:0, t:0, tSide:0,
laps:[], best:null, progress:0, lastIdx:0, prevLapIdx:undefined, trackPts:null, trackN:0,
cones:[], coneHit:false, brakeEntry:null, brakeDist:null,
f8:{accA:0,accB:0,prevA:null,prevB:null,moved:0,sides:[],done:[],count:0,best8:null},
startHeading:0, grade:0,
/* 車。外形や画質「PV」の絵が後から届いたときは、作り直して置き換える */
buildCar(){ const o=this.car; if(o&&o.parent) o.parent.remove(o); if(typeof PVCar!=="undefined"&&PV.on()) PVCar.load();
const m=View.buildCarModelImpl(); if(typeof PVCar!=="undefined") PVCar.lens(m.group);
this.car=m.group; this.carBody=m.body; this.canopy=m.canopy;
this.car.traverse(q=>{ if(q.isMesh) q.castShadow=true; });
this.scene.add(this.car); if(this.atm) this.atm.car=this.car; },
start(kind){
this.kind=kind; this.active=true;
if(!View.renderer){
const canvas=document.getElementById("three-canvas");
View.renderer=new THREE.WebGLRenderer({canvas,antialias:true});
View.renderer.setSize(innerWidth,innerHeight);
}
if(!this._resizeBound){ this._resizeBound=true;
addEventListener("resize",()=>{ if(Test.active&&Test.camera){ View.renderer.setSize(innerWidth,innerHeight);
Test.camera.aspect=innerWidth/innerHeight; Test.camera.updateProjectionMatrix(); } });
}
View.renderer.shadowMap.enabled=true; View.renderer.shadowMap.type=THREE.PCFSoftShadowMap; Perf.reset();
disposeScene(this.scene,View.renderer);   // 前のコースの場面を片付ける
this.scene=new THREE.Scene();
setupRenderQuality(View.renderer,this.scene);
this.camera=new THREE.PerspectiveCamera(70,innerWidth/innerHeight,0.1,4000);
// 会場 (Hidden Valley) は初回のみ生成して再利用
{ const q=typeof PV!=="undefined"&&PV.on(); if(this._venue&&this._venueQ!==q){ if(typeof Collide!=="undefined") Collide.clear("hv"); this._venue=null; } this._venueQ=q; }   // 画質「PV」とほかの画質では、会場の部品が違う
if(!this._venue) this._venue=HV.build();
this.cones=HV.cones;
// 試験ごとのローカル座標系 (車両/判定はローカル、会場を逆変換して配置)
const fr=HV.frames();
let F=new THREE.Matrix4();
if(kind==="slalom"||kind==="combo") F=HV.frameMatrix(fr.strip);
else if(kind==="brake") F=HV.frameMatrix(fr.strip).multiply(new THREE.Matrix4().makeTranslation(HV.BRAKE_X,0,0));
else if(kind==="fig8") F=HV.frameMatrix(fr.fig8);
this.frameM=F; this.frameInv=F.clone().invert();
this.root=new THREE.Group(); this.root.matrixAutoUpdate=false; this.root.matrix.copy(this.frameInv);
this.root.add(this._venue); this.scene.add(this.root);
// 空・太陽 (ダーウィン 8月 正午前後)
this.sky=makeSkyDome(); this.sky.frustumCulled=false; this.scene.add(this.sky);
const es=Engine.st, sp=Phys.sunPos(-12.448,130.907,es.dayOfYear||236,es.hour||12);
const dW=new THREE.Vector3(Math.sin(sp.az)*Math.cos(sp.alt),Math.sin(sp.alt),-Math.cos(sp.az)*Math.cos(sp.alt));
const rotInv=new THREE.Matrix4().extractRotation(this.frameInv);
this.sunDir=dW.applyMatrix4(rotInv).normalize();
const u=this.sky.material.uniforms;
u.uTop.value.setHex(0x2f7fc4); u.uHor.value.setHex(0xc4dbea); u.uSunDir.value.copy(this.sunDir);
u.uCover.value=0.30; u.uNight.value=0; u.uDust.value.setHex(0xd9c3a0).convertSRGBToLinear();
this.scene.fog.color.setHex(0xc4dbea).convertSRGBToLinear(); this.scene.fog.near=400; this.scene.fog.far=2600;
this.hemi=new THREE.HemisphereLight(0xbfe0ff,new THREE.Color(0x7a5a3c).convertSRGBToLinear(),0.75); this.scene.add(this.hemi);
const sun=new THREE.DirectionalLight(0xfff1dc,1.2*clamp(Math.sin(sp.alt)*1.4,0.2,1));
sun.castShadow=GFX.cur().shadow>0; { const sz=GFX.cur().shadow||1024; sun.shadow.mapSize.set(sz,sz); }
Object.assign(sun.shadow.camera,{left:-40,right:40,top:40,bottom:-40,near:1,far:900});
setNearShadowBias(sun.shadow);
this.scene.add(sun); this.scene.add(sun.target); this.sun=sun;
this.atm=null; this.buildCar();
// 本戦と同じ物理の空・雲・雲の影・光の筋 (js/render/atmos.js)。Atmos は View と同じ形の入れ物を受け取る
this.atm=null;
if(typeof Atmos!=="undefined"){ this.atm={scene:this.scene,camera:this.camera,sun:{position:new THREE.Vector3()},car:this.car,sunLight:sun,hemiLight:this.hemi,skyDome:this.sky,wxMix:0,ch:0,cx:0,cz:0};
 Atmos.build(this.atm); if(typeof Steam!=="undefined") Steam.dispose(); if(typeof WetRefl!=="undefined") WetRefl.dispose();
 if(Atmos.on){ this.camera.far=Math.max(4000,GFX.cur().far); this.camera.updateProjectionMatrix(); this.sky.scale.setScalar(GFX.cur().far*0.95/2200); } }   // 空の半球は物理の空の外側に (本戦と同じ並び)
this.laps=[]; this.best=null; this.prevLapIdx=undefined;
const T=HV.track();
this.trackPts=T.pts; this.trackN=T.n;
this.startHeading=Math.atan2(T.fwd[0][0],-T.fwd[0][1]);
this.buildGates();
this.retry();
if(typeof HVRec!=="undefined") HVRec.begin(kind);   // 分析画面用の記録 (自動)
},
retry(){
show("test-result",false);
const es=Engine.st;
es.throttleSet=0; es.brakePhys=0; es.brakeRegen=0;
this.v=0; this.tire=null; this.susp=null; this.tireFx=null; this.t=0; this.tSide=0; this.dmgAero=0; this.state="ready"; this.progress=0; this.prevLapIdx=undefined; this.lapPit=false; this.lapStartPit=false; this.inPit=false; this.pitViol=0; this.pitOver=false;
this.coneHit=false; this.brakeEntry=null; this.brakeDist=null; this.slalomT=null; this.slalomOK=null;
this.cones.forEach(c=>{c.userData.hit=false;c.userData.vel=null;c.rotation.set(0,0,0);c.position.y=0.38; if(c.userData.x0!==undefined){ c.position.x=c.userData.x0; c.position.z=c.userData.z0; } }); this.coneN=0;
this.f8={accA:0,accB:0,prevA:null,prevB:null,moved:0,sides:[],done:[],count:0,best8:null};
if(this.kind==="circuit"){
const p=this.trackPts[0];
this.x=p.x; this.z=p.z; this.heading=this.startHeading; this.lastIdx=0;
toast("🏁 Hot Lap ― スタンディングスタート。ベストラップでグリッド決定!","#34d399");
} else if(this.kind==="combo"){
this.x=-45; this.z=0; this.heading=Math.PI/2;
toast("〰→🛑 ドラッグストリップ北東端から進入。スラローム(11.5秒未満)を抜けて加速し、"+(HV.BRAKE_X-126)+"m先の白線から制動(40km/h以上→14m以内)","#34d399");
} else if(this.kind==="slalom"){
this.x=-45; this.z=0; this.heading=Math.PI/2;
toast("〰 白線から計測開始。パイロン7本(18m間隔)を縫って126m先のオレンジ線へ ― 11.5秒未満","#34d399");
} else if(this.kind==="brake"){
this.x=-220; this.z=0; this.heading=Math.PI/2;
toast("🛑 40km/h以上で白線を通過し、14m(赤線)以内に完全停止","#34d399");
} else {
this.x=0; this.z=0; this.heading=0;
toast("∞ 白マーカーから発進。片側9秒未満・合計18秒未満。コースアウト無効","#34d399");
}
},
nearestIdx(){
const pts=this.trackPts,n=this.trackN;
let best=this.lastIdx,bd=1e18;
for(let k=-80;k<=80;k++){
const i=((this.lastIdx+k)%n+n)%n;
const d=(pts[i].x-this.x)**2+(pts[i].z-this.z)**2;
if(d<bd){bd=d;best=i;}
}
this.lastIdx=best;
return {i:best,d:Math.sqrt(bd)};
},
frame(dtR){
const es=Engine.st;
const sol=Engine.solarCalc(-12.46,12,false);
const Tamb=32;
const Tcell=cellTempSS(Tamb,sol.G,this.v+1,false);
const tempLoss=clamp(1-PANEL_TYPES[P.panel].gamma*Math.max(0,Tcell-25),0.6,1);
const Psolar=P.arrayArea*P.cellEff*tempLoss*P.mpptEff*sol.G*PRO.solarScale;
es.lastSolar=Psolar; es.lastGeff=sol.G; es.lastTcell=Tcell; es.Tamb=Tamb; es.sunAlt=sol.alt;
let grade=0, offTrack=false;
if(this.kind==="circuit"&&this.trackPts){
const near=this.nearestIdx();
const pts=this.trackPts,n=this.trackN;
const a=pts[near.i], b=pts[(near.i+1)%n];
grade=(b.y-a.y)/(Math.hypot(b.x-a.x,b.z-a.z)||1);
offTrack=near.d>HV.track().hw[near.i]+1.2 && HV.pitDist(this.x,this.z)>9.5; this.offTrack=offTrack;   // ピットレーン走行は可
}
this.grade=grade;
const m=massTotal(), mEff=m+PRO.mRot;
const Froll=Phys.crr(this.v)*m*GRAV+motorIronW(this.v)/Math.max(this.v,0.5);
const Fdrag=0.5*Phys.airDensity(20,Tamb)*P.Cd*(1+(this.dmgAero||0))*P.frontal*this.v*this.v;
const Fcorner=cornerDrag(m,es.gLat);
const Fslope=m*GRAV*grade*gearDir();
let thr=es.throttleSet;
if(es.brakePhys>0.05||es.brakeRegen>0.05){ thr=0; es.throttleSet=0; }
const I_cmd=thr*(es.gear==="R"? Math.min(REVERSE.maxA,motorMaxA(es.powerMode)) : motorMaxA(es.powerMode));
const mmT=motorModel(I_cmd,this.v,es.soc,es.powerMode);
const Ftrac= es.gear==="R"&&this.v>REVERSE.maxV? 0 : mmT.F;
let Fbrake=0,Pregen=0,Fr=0;
if(es.brakePhys>0) Fbrake+=Engine.brakeForce(es,m);
const FbFric=Fbrake;
if(es.brakeRegen>0){ const rg=regenModel(es.brakeRegen,this.v,es.soc,es.powerMode); Fr=rg.F; Fbrake+=Fr; Pregen=rg.Pgen; }
// タイヤが伝えられる分だけ効く (ロック・空転)。前のフレームの割合
const T=this.tire||(this.tire=Tire.init()), u=this.v*gearDir()+(T.ub||0);   // T.ub: 後ろ向きに滑っている分 (Tire.long)
let FxT=Ftrac-Fbrake;
if(this.tireFx!=null&&Math.abs(this.tireFxReq)>1&&Math.sign(this.tireFxReq)===Math.sign(FxT)) FxT*=clamp(this.tireFx/this.tireFxReq,0,1);
const Foff= offTrack&&this.v>0.05? m*GRAV*Tire.soilCrr(2,0) : 0;   // コースの外の土 (締まった土の転がり抵抗、レースと同じ)
const FnetT=FxT-Froll-Fdrag-Fslope-Fcorner-Foff;
const v0=this.v; this.v=Math.max(0,this.v+FnetT/mEff*dtR);
Engine.brakeHeat(es,FbFric*(this.tireFx!=null&&Math.abs(this.tireFxReq)>1? clamp(this.tireFx/this.tireFxReq,0,1) : 1)*(v0>0.1?1:0),v0,dtR,dtR,Tamb);
{ const a=dtR>0? (this.v-v0)/dtR : 0; es.gLong=a/GRAV; es.gPitch=(a+Fslope/mEff)/GRAV; }   // 実際の速度の変化から (止まってブレーキを踏んでも沈まない)
const Pmotor=Math.max(0,mmT.Pelec-Pregen);
es.lastAmp=I_cmd; es.lastMotorW=Pmotor;
const Pnet=Pmotor+P.auxW-Psolar;
const Voc=VOC(es.soc), R=Phys.rInt(es.Tbat,es.soc);
const Ibat=Phys.battCurrent(Voc,R,Pnet);
es.lastVterm=Math.max(0,Voc-Ibat*R);
if(P.infiniteBattery) es.soc=clamp(PRO.startSoc,0.5,1);
else es.soc=clamp(es.soc-(Ibat*dtR)/(CAP_AH()*3600),0,1);
es.lastIbat=Ibat; es.lastNet=Pnet;
if(Ibat>0) es.ahUsed+=Ibat*dtR/3600;
es.v=this.v;
// 横の動き: タイヤの計算 (レースと同じ Tire)。コースの外は土
const S=this.susp||(this.susp=Susp.init());
{ const ds=this.v*dtR, s0=(this.odo=(this.odo||0)+ds)-ds, k=offTrack? 8 : 0.8, wh=Tire.params().wh;   // 路面の凸凹 (コースは舗装、外は土)
 Susp.step(S,{ax:(es.gPitch||0)*GRAV,Fy:this.v>0.05? (this.lastFyT||0) : 0,FxR:this.v>0.05? (this.lastFxR||0) : 0,road:(i,f)=>Susp.roughAt(s0+ds*f+wh[i].px,wh[i].py,k)},dtR); }   // サスペンション (レースと同じ)
if(this.v>0.05||Math.abs(T.vy)>0.05||T.ub){
 T.ax=(es.gLong||0)*GRAV;
 const wet=typeof Rain!=="undefined"? (Rain.wet||0) : 0, mu= offTrack? Tire.SURF.dirt : 1-Tire.SURF.wetK*wet;
 const dl=this.delta=Tire.steerAngle(Input.steer,this.v,Input.steerMode), R=Tire.step(T,{u,delta:dl,drive:T.ub?0:Ftrac,brake:FbFric,regen:T.ub?0:Fr},{mu,Fz:S.Fz,camber:S.camber,...this.slideAir(T,u)},dtR);
 this.v=Tire.long(T,this.v,gearDir(),R,dtR); es.v=this.v;   // スピン: 前へ進む速さが横の滑りに移る・後ろ向きに滑る (レースと同じ)
 this.lastFyT=R.fy; this.lastFxR=R.fxR;
 this.tireFx=R.fx; this.tireFxReq=R.fxReq; es.tireW=R.wheels; es.tireUse=T.use; es.tireSlide=T.slide; es.tireLock=T.lockAny; es.tireSat=T.sat;
 this.heading+=T.r*dtR; es.gLat=T.ay/GRAV;
} else { es.gLat=0; T.vy=0; T.r=0; T.ay=0; T.ub=0; this.tireFx=null; es.tireW=null; es.tireUse=0; es.tireSlide=false; es.tireLock=false; es.tireSat=0; }
const x0=this.x, z0=this.z;
this.x+=(Math.sin(this.heading)*u+Math.cos(this.heading)*T.vy)*dtR;
this.z+=(-Math.cos(this.heading)*u+Math.sin(this.heading)*T.vy)*dtR;
this.collide(x0,z0);
if(this.state!=="done") this.judge(dtR);
let carY=0;
if(this.kind==="circuit"&&this.trackPts){ const n=this.trackN, a=this.trackPts[this.lastIdx], b=this.trackPts[(this.lastIdx+1)%n];
 const L2=(b.x-a.x)**2+(b.z-a.z)**2||1, t=clamp(((this.x-a.x)*(b.x-a.x)+(this.z-a.z)*(b.z-a.z))/L2,-1,2); carY=a.y+(b.y-a.y)*t; }
if(this.sun){ this.sun.target.position.set(this.x,carY,this.z); this.sun.position.copy(this.sun.target.position).addScaledVector(this.sunDir,400); }
if(this.sky) this.sky.position.copy(this.camera.position);
if(this.atm&&Atmos.view===this.atm){ const A=this.atm, es2=Engine.st, u=this.sky.material.uniforms, top=_TM_TOP.setHex(0x2f7fc4), hor=_TM_HOR.setHex(0xc4dbea);
 A.sun.position.copy(this.car.position).addScaledVector(this.sunDir,1000); A.ch=this.heading; A.cx=this.x; A.cz=this.z;
 Atmos.frame(A,es2,dtR,top,hor); u.uTop.value.copy(top); u.uHor.value.copy(hor); u.uSunDir.value.copy(this.sunDir);
 this.scene.fog.color.copy(hor).convertSRGBToLinear(); this.hemi.color.copy(top).lerp(hor,0.35).lerp(_TM_W,0.45);
 Atmos.post(A,es2,dtR); }
// 坂: 前輪と後輪の真下のコースの高さから車体の傾きと高さを決める (両方の車輪が路面に着く)。加減速で前後に沈む (ブレーキで前のめり)
let slopeA=Math.atan(grade||0);
if(this.kind==="circuit"&&this.trackPts){ const n=this.trackN, P=this.trackPts, i0=this.lastIdx;
 const hY=(x,z)=>{ let best=1e18, y=carY; for(let k=-25;k<=25;k++){ const a=P[(i0+k+n)%n], b=P[(i0+k+1+n)%n], L2=(b.x-a.x)**2+(b.z-a.z)**2||1, t=clamp(((x-a.x)*(b.x-a.x)+(z-a.z)*(b.z-a.z))/L2,0,1), px=a.x+(b.x-a.x)*t, pz=a.z+(b.z-a.z)*t, d=(px-x)**2+(pz-z)**2; if(d<best){ best=d; y=a.y+(b.y-a.y)*t; } } return y; };
 const W=this.car.userData.wheels; let df=1.3, dr=1.3; if(W&&W.length){ df=0; dr=0; for(const w of W){ const z=w.g.position.z; if(z<0) df=Math.max(df,-z); else dr=Math.max(dr,z); } df=df||1.3; dr=dr||1.3; }
 const fx=Math.sin(this.heading), fz=-Math.cos(this.heading), yF=hY(this.x+fx*df,this.z+fz*df), yR=hY(this.x-fx*dr,this.z-fz*dr);
 if(Number.isFinite(yF)&&Number.isFinite(yR)){ slopeA=Math.atan2(yF-yR,df+dr); carY=yR+(yF-yR)*dr/(df+dr); } }
this.pitchS=S.th;   // サスペンションの計算 (機首上げ +)
this.car.position.set(this.x,carY+S.z+(View.carDY||0),this.z);
if(typeof Skid!=="undefined"){ const slid=this.v>2||Math.abs(T.vy||0)>1;   // タイヤ痕 (コースで滑る)・轍 (コースの外の土を転がる)
 Skid.frame(this.scene,this.x,carY,this.z,this.heading,slid&&!offTrack? es.tireW : null,Skid.kOf);
 Ruts.frame(this.scene,this.x,carY,this.z,this.heading,offTrack? (es.tireW||Tire.params().wh) : null,Ruts.kOfSink(0)); }
this.car.rotation.order="YXZ";   // 向きを決めてから、車体の前後・左右の傾き
this.car.rotation.y=-this.heading;
this.car.rotation.x=slopeA+S.th;
this.car.rotation.z=-S.ph;
if(this.car.userData.wheels){ const tp=Tire.params(); this.car.userData.wheels.forEach((w,i)=>{   // 車輪の回転と前輪の舵角 (本戦と同じ)
 w.spin=((w.spin||0)+this.v*dtR/w.r)%(Math.PI*2); w.g.rotation.order="YZX"; const tw=tp.wh[i];
 w.g.rotation.y= w.front? -(tw? Tire.steerOf(tp,tw,this.delta||0,Tire.align()) : (this.delta||0)) : 0; w.g.rotation.x=-w.spin; }); }
if(typeof SuspMesh!=="undefined") SuspMesh.pose(this.car,S.th,S.ph,S.z,S.zu); if(typeof ChassisMesh!=="undefined") ChassisMesh.sync(this.car);   // 車輪は路面に着いたまま (傾くのは車体だけ)
if(this.car.userData.brakeMat)
this.car.userData.brakeMat.color.setHex((es.brakePhys>0.05)?0xff2222:0x4a0505);
updateWinkers(this.car,es); updateRearCombo(this.car,es); reverseBeep(es); YataHatches.update(this.car,dtR);
View.updateDash(es);
if(View.yokeMesh) View.yokeMesh.rotation.z=-VR.yoke(Input.steer*.9,dtR); // 右ステア→右へ回転
const hCar=this.heading, cx=this.x, cy=carY, cz=this.z;
let camPos,lookAt;
if(View.cam===0){
camPos=new THREE.Vector3(cx-Math.sin(hCar)*11,cy+4.2,cz+Math.cos(hCar)*11);
lookAt=new THREE.Vector3(cx+Math.sin(hCar)*20,cy+1.1,cz-Math.cos(hCar)*20);
this.camera.position.lerp(camPos,clamp(dtR*5,0,1));
} else if(View.cam===1){
camPos=new THREE.Vector3(cx-Math.sin(hCar)*1.8,cy+1.45,cz+Math.cos(hCar)*1.8);
lookAt=new THREE.Vector3(cx+Math.sin(hCar)*40,cy+1.0,cz-Math.cos(hCar)*40);
this.camera.position.copy(camPos);
} else if(View.cam===2){
this.car.updateMatrixWorld();
const E0=View.cockE0||(VEH.active&&VEH.spec.eye)||[0,.84,-.45];   // 本戦と同じ目の位置 (違うと座席の背もたれの後ろに入る)
camPos=new THREE.Vector3(E0[0],E0[1]-View.eyeDrop(),E0[2]+View.eyeBack()).applyMatrix4(this.car.matrixWorld);
lookAt=new THREE.Vector3(0,.76-30*View.eyePitch(),-30).applyMatrix4(this.car.matrixWorld);
this.camera.position.copy(camPos);
} else if(View.cam===4&&!(typeof Demo!=="undefined"&&Demo.on)&&this.kind!=="circuit"){   // 試験の俯瞰 (8の字は全体、スラローム・制動は車を追って斜め上から)
if(this.kind==="fig8"){ camPos=new THREE.Vector3(0,30,24); lookAt=new THREE.Vector3(0,0,0); }
else { camPos=new THREE.Vector3(cx-6,20,cz+16); lookAt=new THREE.Vector3(cx+10,0,cz); }
this.camera.position.lerp(camPos,clamp(dtR*3,0,1));
} else if(View.cam===4&&typeof Demo!=="undefined"&&Demo.on){ const R=Demo.hvCam(this,dtR); camPos=R.pos; lookAt=R.look; this.camera.position.copy(camPos);
 if(Math.abs(this.camera.fov-R.fov)>0.1){ this.camera.fov=R.fov; this.camera.updateProjectionMatrix(); } Post.dof={focus:R.focus,k:R.k};
} else {
camPos=new THREE.Vector3(cx+Math.sin(hCar)*0.3,cy+2.2,cz-Math.cos(hCar)*0.3);
lookAt=new THREE.Vector3(cx-Math.sin(hCar)*60,cy+1.2,cz+Math.cos(hCar)*60);
this.camera.position.copy(camPos);
}
if(this.canopy){ const cm=this.canopy; if(cm.userData.inMat){ cm.material= View.cam===2? cm.userData.inMat : cm.userData.extMat; cm.visible=true; } else cm.visible=(View.cam!==2); }   // 運転席からは窓越しに (黒い屋根は内側から見える)
this.camera.lookAt(lookAt); if(typeof Pad!=="undefined") Pad.look(this.camera);
Post.blur= View.cam===2||View.cam===0? clamp((this.v-14)/36,0,1) : 0; if(!(typeof Demo!=="undefined"&&Demo.on&&View.cam===4)) Post.dof=null;
this.animCones(dtR); this.gateDraw();
if(typeof PV!=="undefined"){ const v={scene:this.scene,camera:this.camera,sunLight:this.sun}; PV.update(v); PVP.update(v); }   // 画質「PV」の植物と人
if(VR.on()) VR.draw(this.scene,this.camera); else Post.render(View.renderer,this.scene,this.camera);
updateHUD();
document.getElementById("hud-clock").textContent={circuit:"HOT LAP",slalom:"SLALOM",brake:"BRAKE",combo:"SLALOM+BRAKE",fig8:"FIGURE-8"}[this.kind];
document.getElementById("hud-dist").textContent=(this.v*3.6).toFixed(0)+" km/h"; document.body.classList.add("hv-on");
setT("hud-nextcp",{circuit:"目標 2:20台",slalom:"目標 <11.5s",brake:"40km/h→14m",combo:"<11.5s → 14m",fig8:"9s / 18s"}[this.kind]);
{ const L=document.getElementById("hud-limit"); L.textContent=this.inPit? String(this.PIT_KMH) : "―"; L.style.color=this.pitOver? "#dc2626" : ""; }   // ピットレーンでは制限速度
this.updateTestHud(); drawG();
Snd.update(this.v, es.lastAmp/Math.max(motorMaxA(es.powerMode),1), false);
FFB.update(Object.assign({v:this.v,steer:Input.gamepadOK?Input.gpSteer:Input.steer,offroad:!!this.offTrack,shoulder:false,rough:0.3,cross:0,trainRel:null,brake:es.brakePhys||0,gLat:es.gLat||0,dt:dtR},FFB.tireIn(es)));   // サーキット: 旋回の横 G・コース外
if(typeof HVRec!=="undefined") HVRec.frame(dtR);
},
/* パイロンに当たった: 車の進む向きへはね飛ばし、転がって倒れる (frame の animCones で動かす) */
kickCone(c){ const u=c.userData; if(u.x0===undefined){ u.x0=c.position.x; u.z0=c.position.z; }
 u.hit=true; this.coneN=(this.coneN||0)+1; const h=this.heading, v=Math.max(2,this.v), side=(Math.random()-0.5)*0.8;
 u.vel=new THREE.Vector3((Math.sin(h)+Math.cos(h)*side)*v*0.65,1.2+v*0.12,(-Math.cos(h)+Math.sin(h)*side)*v*0.65); u.spin=(Math.random()-0.5)*14; u.tip=0; },
animCones(dt){ for(const c of this.cones){ const u=c.userData; if(!u.vel) continue;
 c.position.addScaledVector(u.vel,dt); u.vel.y-=9.8*dt; c.rotation.y+=u.spin*dt; u.tip=Math.min(1,u.tip+dt*4); c.rotation.z=1.3*u.tip;
 if(c.position.y<=0.15&&u.vel.y<0){ c.position.y=0.15; u.vel.y*=-0.25; u.vel.x*=0.55; u.vel.z*=0.55; u.spin*=0.5; if(Math.hypot(u.vel.x,u.vel.z)<0.3&&Math.abs(u.vel.y)<0.6){ u.vel=null; } } } },
/* 計測ゲート (スラローム): 白線とオレンジ線の両脇にポール、スタート側に経過時間の表示 */
buildGates(){
 this.gate=null; if(!(this.kind==="slalom"||this.kind==="combo")) return;
 const W=HV.STRIP_HALF+0.9, post=new THREE.MeshLambertMaterial({color:0x2a2d31}), band=new THREE.MeshLambertMaterial({color:0xf2c200});
 for(const x of [0,126]) for(const sd of [-1,1]){ const p=new THREE.Mesh(new THREE.BoxGeometry(0.16,2.4,0.16),post); p.position.set(x,1.2+0.06,sd*W); this.scene.add(p);
  const b=new THREE.Mesh(new THREE.BoxGeometry(0.18,0.25,0.18),band); b.position.set(x,2.2,sd*W); this.scene.add(b); }
 const cv=document.createElement("canvas"); cv.width=256; cv.height=96; const tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding;
 const disp=new THREE.Mesh(new THREE.PlaneGeometry(1.6,0.6),new THREE.MeshBasicMaterial({map:tx})); disp.position.set(-0.2,2.75,-W); disp.rotation.y=-Math.PI/2; this.scene.add(disp);
 const box=new THREE.Mesh(new THREE.BoxGeometry(0.2,0.72,1.72),post); box.position.set(0,2.75,-W); this.scene.add(box);
 this.gate={cv,tx,last:""}; },
gateDraw(){ const G=this.gate; if(!G) return; const t=this.state==="run"? (this.slalomT!=null? this.slalomT : this.t) : 0, txt=t.toFixed(2);
 const col=this.slalomT!=null? (this.slalomOK?"#3cf06a":"#ff4040") : this.coneHit? "#ff8a20" : "#ffcf20", key=txt+col; if(key===G.last) return; G.last=key;
 const c=G.cv.getContext("2d"); c.fillStyle="#07080a"; c.fillRect(0,0,256,96); c.fillStyle=col; c.font="bold 72px monospace"; c.textAlign="center"; c.textBaseline="middle"; c.fillText(txt,128,52); G.tx.needsUpdate=true; },
judge(dtR){
const k=this.kind;
if(k==="circuit"){
if(this.state==="ready"&&this.v>0.5){ this.state="run"; this.t=0; }
if(this.state==="run"){
this.t+=dtR;
const i=this.lastIdx, n=this.trackN;
// ピットレーン走行(コース外側でピット中心線付近)を検出 → その周はアウトラップ
{ const T=HV.track(), p=T.pts[i], r=T.right[i];
  const lat=(this.x-p.x)*r[0]+(this.z-p.z)*r[1];
  // ピットウォールより外側 = 分離後のピットレーン
  this.inPit = lat>T.hw[i]+4 && HV.pitDist(this.x,this.z)<7;
  if(this.inPit){ if(!this.lapPit) toast("🅿 ピットレーン ― この周はタイム対象外 (制限 20 km/h)","#fbbf24"); this.lapPit=true; }
  // ピットレーンの速度制限 20 km/h (超えたら 1 回ごとに警告。20 以下に落とすまで次は数えない)
  const kmh=this.v*3.6; if(this.inPit&&kmh>this.PIT_KMH+0.5){ if(!this.pitOver){ this.pitOver=true; this.pitViol++; toast(`⚠ ピットレーン速度超過 ${kmh.toFixed(0)} km/h (制限 ${this.PIT_KMH} km/h)`,"#f87171"); } } else if(!this.inPit||kmh<=this.PIT_KMH) this.pitOver=false; }
if(this.prevLapIdx!==undefined){
let diff=i-this.prevLapIdx;
if(diff<-n/2) diff+=n; if(diff>n/2) diff-=n;
this.progress+=diff;
if(this.progress>=n){
this.progress-=n;
this.laps.push(this.t);
if(typeof HVRec!=="undefined") HVRec.lap(this.t,this.lapPit,this.lapPit?(this.lapStartPit?"OUT LAP":"IN LAP"):"");
if(this.lapPit){
 // ピットから出た周=OUT LAP / ピットに入った周=IN LAP (どちらも記録対象外)
 const tag=this.lapStartPit?"OUT LAP":"IN LAP";
 toast(`🅿 LAP ${this.laps.length}: ${fmtLap(this.t)} (${tag} ― 記録対象外)`,"#fbbf24");
} else {
 if(!this.best||this.t<this.best) this.best=this.t;
  if(!P.event&&!(typeof Demo!=="undefined"&&Demo.on)&&this.t===this.best){ try{ const o=parseFloat(localStorage.getItem(Engine.QUALI_KEY)); if(!(o>0)||this.t<o) localStorage.setItem(Engine.QUALI_KEY,String(this.t)); }catch(e){} }   // レースのグリッドに使う
 toast(`🏁 LAP ${this.laps.length}: ${fmtLap(this.t)}${this.t===this.best?" (BEST)":""}`,"#34d399");
}
Snd.chime();
this.t=0; this.lapStartPit=!!this.inPit; this.lapPit=this.lapStartPit;
}
}
this.prevLapIdx=i;
}
} else if(k==="slalom"){
if(this.state==="ready"&&this.x>0){ this.state="run"; this.t=0; }
if(this.state==="run"){
this.t+=dtR;
for(const c of this.cones){
if(!c.userData.hit&&Math.hypot(c.position.x-this.x,c.position.z-this.z)<1.5){
this.kickCone(c); this.coneHit=true; Snd.bang();
toast("💥 パイロン接触! ("+this.coneN+" 本)","#ef4444");
}
}
if(Math.abs(this.z)>HV.STRIP_HALF-0.2&&this.x<126) this.coneHit=true;
if(this.x>=126){
this.state="done";
const pass=this.t<11.5&&!this.coneHit;
this.finish(pass?"✅ 合格":"❌ 不合格",[
["タイム",this.t.toFixed(2)+" 秒 (規定 11.5秒未満)"],
["パイロン",this.coneHit?(this.coneN?"接触 "+this.coneN+" 本":"コース逸脱"):"クリーン"],
["判定",pass?"車検通過!":"要再試験"]],pass);
}
}
} else if(k==="combo"){
if(this.state==="ready"&&this.x>0){ this.state="run"; this.t=0; }
if(this.state==="run"){
 this.t+=dtR;
 if(this.slalomT===null){
  for(const c of this.cones){
   if(!c.userData.hit&&Math.hypot(c.position.x-this.x,c.position.z-this.z)<1.5){
    this.kickCone(c); this.coneHit=true; Snd.bang(); toast("💥 パイロン接触! ("+this.coneN+" 本)","#ef4444"); }
  }
  if(Math.abs(this.z)>HV.STRIP_HALF-0.2) this.coneHit=true;
  if(this.x>=126){ this.slalomT=this.t; this.slalomOK=this.t<11.5&&!this.coneHit;
   toast(`〰 スラローム ${this.t.toFixed(2)}s ${this.slalomOK?"✅":"❌"} ― 加速して制動へ`,this.slalomOK?"#34d399":"#f59e0b"); }
 } else if(this.brakeEntry===null){
  if(this.x>=HV.BRAKE_X){ this.brakeEntry=this.v; toast(`🛑 制動開始 ${(this.v*3.6).toFixed(1)} km/h ― 全力制動!`,"#fbbf24"); }
  else if(this.v<0.3&&this.x>130){ this.state="done"; this.finish("⚠ 無効(制動ライン手前で停止)",[["スラローム",this.slalomT.toFixed(2)+" 秒"]],false); }
 } else if(this.v<0.3){
  this.state="done";
  this.brakeDist=this.x-HV.BRAKE_X;
  const entryOK=this.brakeEntry*3.6>=35, brakeOK=entryOK&&this.brakeDist<=14;
  const pass=this.slalomOK&&brakeOK;
  this.finish(pass?"✅ 合格(スラローム+制動)":"❌ 不合格",[
   ["スラローム",this.slalomT.toFixed(2)+" 秒 "+(this.coneHit?"(接触/逸脱)":"")+(this.slalomOK?"✅":"❌")],
   ["進入速度",(this.brakeEntry*3.6).toFixed(1)+" km/h (35以上)"],
   ["制動距離",this.brakeDist.toFixed(2)+" m (14m以内) "+(brakeOK?"✅":"❌")]],pass);
 }
}
} else if(k==="brake"){
if(this.state==="ready"&&this.x>0){
this.state="run"; this.brakeEntry=this.v; this.t=0;
toast(`計測開始!進入 ${(this.v*3.6).toFixed(1)} km/h ― 全力制動!`,"#fbbf24");
}
if(this.state==="run"){
this.t+=dtR;
if(this.v<0.3){
this.state="done";
this.brakeDist=this.x;
const entryOK=this.brakeEntry*3.6>=35;
const pass=entryOK&&this.brakeDist<=14;
this.finish(pass?"✅ 合格":(entryOK?"❌ 不合格":"⚠ 無効(進入速度不足)"),[
["進入速度",(this.brakeEntry*3.6).toFixed(1)+" km/h (35以上)"],
["制動距離",this.brakeDist.toFixed(2)+" m (規定 14m以内)"],
["平均減速度",(this.brakeEntry**2/(2*Math.max(this.brakeDist,0.1))).toFixed(2)+" m/s²"]],pass);
}
}
} else {
const f=this.f8;
if(this.state==="ready"&&this.v>0.5){ this.state="run"; this.t=0; this.tSide=0; }
if(this.state!=="run") return;
this.t+=dtR; this.tSide+=dtR;
f.moved+=this.v*dtR;
const aA=Math.atan2(this.z,this.x+8.5), aB=Math.atan2(this.z,this.x-8.5);
if(f.prevA!==null){
let dA=aA-f.prevA; if(dA>Math.PI)dA-=2*Math.PI; if(dA<-Math.PI)dA+=2*Math.PI;
let dB=aB-f.prevB; if(dB>Math.PI)dB-=2*Math.PI; if(dB<-Math.PI)dB+=2*Math.PI;
f.accA+=dA; f.accB+=dB;
}
f.prevA=aA; f.prevB=aB;
const rA=Math.hypot(this.x+8.5,this.z), rB=Math.hypot(this.x-8.5,this.z);
const onCourse=(rA>=5.5&&rA<=11.5)||(rB>=5.5&&rB<=11.5);
if(!onCourse&&f.moved>2){
this.state="done";
this.finish("❌ コースアウト(無効)",[["経過",this.t.toFixed(2)+" 秒"],["","Backspaceでリトライ"]],false);
return;
}
const doneSide=(which)=>{
const sideT=this.tSide;
f.sides.push(sideT); f.done.push(which);
f.accA=0; f.accB=0; this.tSide=0;
const n=f.done.length;
if(n>=2 && f.done[n-1]!==f.done[n-2]){
const s1=f.sides[n-2], s2=f.sides[n-1], tot=s1+s2;
const ok=s1<9&&s2<9&&tot<18;
f.count=(f.count||0)+1;
if(ok && (!f.best8||tot<f.best8)) f.best8=tot;
if(typeof HVRec!=="undefined") HVRec.fig8(s1,s2,tot,ok);
toast(`${which} ${sideT.toFixed(2)}s ― 8の字#${f.count} 計${tot.toFixed(2)}s ${ok?"✅":"❌"}`, ok?"#34d399":"#f59e0b");
Snd.chime();
} else {
toast(`${which} 完了: ${sideT.toFixed(2)}秒`,"#34d399"); Snd.chime();
}
};
if(Math.abs(f.accA)>=2*Math.PI) doneSide("左円");
else if(Math.abs(f.accB)>=2*Math.PI) doneSide("右円");
}
},
/* 当たり判定: 試験の座標 (ローカル) → 会場の座標に直して判定し、押し出しを戻す。破損・大破はその試験を失格 */
/* 横に滑っている分の空気の力 (レースと同じ: 横から風を受けるのと同じ) → Tire.step の env */
slideAir(T,u){ const c=-(T.vy||0); if(Math.abs(c)<=0.3||typeof VehDyn==="undefined") return {}; const w=VehDyn.aeroSide(c,Math.abs(u),1.17); return {Fside:w.Fy,cpX:VehDyn.cpAt(Math.atan2(Math.abs(c),Math.max(1,Math.abs(u))))}; },
collide(x0,z0){
 if(typeof Collide==="undefined"||!Collide.enabled||this.state==="done") return;
 const e=this.frameM.elements, toV=(x,z)=>[e[0]*x+e[8]*z+e[12], e[2]*x+e[10]*z+e[14]];
 const [vx,vz]=toV(this.x,this.z), [ux,uz]=toV(x0,z0), fx=Math.sin(this.heading), fz=-Math.cos(this.heading);
 const hv=Math.atan2(e[0]*fx+e[8]*fz, -(e[2]*fx+e[10]*fz));
 Collide.world="hv"; const st={x:vx,z:vz,h:hv,v:this.v*gearDir()}, [L,W]=carDims();
 const hit=Collide.sweep(ux,uz,st,L,W,null); Collide.world="race";
 if(!hit) return;
 const dx=st.x-vx, dz=st.z-vz;                    // 押し出し量を試験の座標へ (回転の転置)
 this.x+=e[0]*dx+e[2]*dz; this.z+=e[8]*dx+e[10]*dz; this.v=Math.abs(st.v); Engine.st.v=this.v; if(this.tire){ this.tire.vy*=0.2; this.tire.r*=0.3; }
 if(hit.level==="touch") return;
 const what=COLLIDE_WHAT[hit.kind]||"障害物", kmh=(hit.vn*3.6).toFixed(0), now=performance.now();
 if(hit.level==="light"){ if(now>(this.hitCd||0)){ this.hitCd=now+2500; Snd.alarm(); toast(`⚠ ${what}に接触 (${kmh} km/h)`,"#f59e0b"); } return; }
 Snd.bang(); this.state="done";
 if(hit.level==="damage") this.dmgAero=(this.dmgAero||0)+0.05;
 this.finish(hit.level==="damage"? "💥 接触による破損 ― 失格" : "💥 事故 ― 失格",
  [["相手",what],["衝突速度",kmh+" km/h"],["", hit.kind==="person"? "人との接触は重大事故です。" : hit.level==="damage"? "車体が破損したため、この試験は失格です。" : "車両大破。この試験は失格です。"]],false);
},
finish(title,rows,pass){
if(!P.event&&typeof HVRec!=="undefined") HVRec.result(title,rows,pass);
if(P.event){ EventGame.hvResult(title,rows,pass); return; }   // イベント (ヒドゥンバレー版) は採点して次の課題へ
document.getElementById("test-result-title").textContent=title;
document.getElementById("test-result-title").style.color=pass?"#5cb85c":"#d23a2e";
document.getElementById("test-result-body").innerHTML=
rows.map(r=>`<div class="flex justify-between gap-6"><span class="text-cyan-100/60">${r[0]}</span><span>${r[1]}</span></div>`).join("");
show("test-result",true);
if(pass) Snd.chime(); else Snd.alarm();
},
updateTestHud(){
const tm=document.getElementById("test-timer"), sub=document.getElementById("test-sub");
if(this.kind==="circuit"){
tm.textContent=this.state==="run"?fmtLap(this.t):"READY";
sub.textContent=`LAP ${this.laps.length+1}${this.lapPit?(this.lapStartPit?" (OUT LAP)":" (IN LAP)"):""} ― BEST ${this.best?fmtLap(this.best):"―"}${this.best?` / 推定グリッド P${clamp(Math.round(1+(this.best-141)/3),1,40)}`:""}${this.pitViol?` / ピット速度超過 ${this.pitViol} 回`:""}`;
} else if(this.kind==="fig8"){
const f=this.f8;
tm.textContent=this.tSide.toFixed(2);
const recent=f.sides.slice(-2).map(s=>s.toFixed(2)+"s").join(" / ");
sub.textContent=`現在の円 ${this.tSide.toFixed(2)}s ― 8の字${f.count||0}本 / ベスト計${f.best8?f.best8.toFixed(2)+"s":"―"} ${recent?"("+recent+")":"| 発進で計測開始"}`;
} else if(this.kind==="combo"){
tm.textContent=this.state!=="run"?"READY": this.slalomT===null? this.t.toFixed(2) : this.brakeEntry===null? (this.v*3.6).toFixed(0)+" km/h" : (this.x-HV.BRAKE_X).toFixed(1)+" m";
sub.textContent=this.slalomT===null? (this.coneHit?(this.coneN?"⚠ パイロン接触 "+this.coneN+" 本":"⚠ コース逸脱"):"スラローム ― 白線通過で計測開始") : this.brakeEntry===null? `制動ラインまで ${(HV.BRAKE_X-this.x).toFixed(0)} m (40km/h以上で進入)` : "制動距離";
} else if(this.kind==="brake"){
tm.textContent=this.state==="run"?this.x.toFixed(1)+" m":(this.v*3.6).toFixed(0)+" km/h";
sub.textContent=this.state==="run"?"制動距離":"進入速度(40km/h以上で白線へ)";
} else {
tm.textContent=this.state==="run"?this.t.toFixed(2):"READY";
sub.textContent=this.coneHit?(this.coneN?"⚠ パイロン接触 "+this.coneN+" 本":"⚠ コース逸脱"):"白線通過で計測開始";
}
},
};
