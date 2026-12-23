"use strict";
/* ============ サスペンションの見た目 (車体を透かすと見える) ============
 前: ロアアーム・アッパーアーム (A 字の 2 本ずつ)・アップライト・ばねとダンパー。後ろ (片持ち): 上の V 字・下の A 字のアーム (サスのブラケット付き、車輪の中心から横に 18 cm の面)・アップライト・モーターの車軸への横向きの角材の腕・細いリンク・コイルばねとダンパー (前の車体側へ斜め)。前のサスはマウンテンバイク用のエアサス。
 位置は Susp の幾何 (ストロークごとの表) から毎フレーム決める。車体 (car のグループ) の座標: x 右・y 上・z 後ろ、接地点の高さが y = 0 (静止のとき) */
const SuspMesh={
 mats:null,
 mat(){ return this.mats||(this.mats={arm:new THREE.MeshStandardMaterial({color:0x9aa3ad,roughness:0.35,metalness:0.8}),
  up:new THREE.MeshStandardMaterial({color:0x3b4552,roughness:0.5,metalness:0.6}),
  coil:new THREE.MeshStandardMaterial({color:0xf5b51c,roughness:0.4,metalness:0.5}),
  damp:new THREE.MeshStandardMaterial({color:0x22272e,roughness:0.4,metalness:0.7})}); },
 /* 2 点を結ぶ棒 (長さ 1 の円柱を伸ばして向ける) */
 rod(r,m){ const g=new THREE.CylinderGeometry(r,r,1,8); g.translate(0,0.5,0); return new THREE.Mesh(g,m); },
 _up:null, _v:null,
 link(o,a,b){ const v=this._v||(this._v=new THREE.Vector3()), up=this._up||(this._up=new THREE.Vector3(0,1,0)); v.subVectors(b,a); const L=v.length()||1e-4;
  o.position.copy(a); o.quaternion.setFromUnitVectors(up,v.multiplyScalar(1/L)); o.scale.set(1,L,1); },
 /* ばね (長さ 1 のコイル) */
 coilGeo:null,
 coil(){ if(!this.coilGeo){ const pts=[], N=7*24; for(let i=0;i<=N;i++){ const t=i/N, a=t*7*Math.PI*2; pts.push(new THREE.Vector3(Math.cos(a)*0.024,t,Math.sin(a)*0.024)); }
   this.coilGeo=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts),N,0.0045,5,false); }
  return new THREE.Mesh(this.coilGeo,this.mat().coil); },
 build(car){
  if(typeof Susp==="undefined"||!car.userData.wheels) return null;
  const p=Susp.params(), M=this.mat(), g=new THREE.Group(); g.visible=false; car.add(g);
  const detailed=P.shape==="wadai"&&car.userData.wheels.filter(w=>w.front).length===2&&typeof YataFront!=="undefined";
  const rearDetail=detailed&&typeof YataRear!=="undefined"&&p.wh.filter(w=>!w.front).length===1;
  const parts=p.wh.map((w,i)=>{ const o={w,i};
   if(w.geo.kind==="wishbone"){ if(detailed) return o; o.lf=this.rod(0.009,M.arm); o.lr=this.rod(0.009,M.arm); o.uf=this.rod(0.008,M.arm); o.ur=this.rod(0.008,M.arm);
    o.upr=this.rod(0.016,M.up); o.spd=this.rod(0.012,M.up); o.br=this.rod(0.008,M.arm); o.can=this.rod(0.024,M.damp); o.stan=this.rod(0.013,M.arm); [o.lf,o.lr,o.uf,o.ur,o.upr,o.spd,o.br,o.can,o.stan].forEach(m=>g.add(m)); }   // 前: ロアアームのサス受けのブラケット・マウンテンバイク用のエアサス (空気の缶 + 細い筒)
   else if(rearDetail&&car.userData.wheels[i]){
    o.rear=true;
    YataRear.motor(car.userData.wheels[i],w.R,w.geo.side);
   }
   else { o.ls=this.rod(0.009,M.arm); o.ld=this.rod(0.009,M.arm); o.us=this.rod(0.009,M.arm); o.ud=this.rod(0.009,M.arm); o.br=this.rod(0.008,M.arm); o.upr=this.rod(0.02,M.up); o.hub=(()=>{ const g2=new THREE.BoxGeometry(0.045,1,0.045); g2.translate(0,0.5,0); return new THREE.Mesh(g2,M.arm); })(); o.toe=this.rod(0.006,M.arm); o.toeB=this.rod(0.013,M.arm); g.add(o.toe,o.toeB); o.cal=new THREE.Mesh(new THREE.BoxGeometry(0.03,0.07,0.05),new THREE.MeshStandardMaterial({color:0xd9a521,roughness:0.35,metalness:0.6})); o.blk=new THREE.Mesh(new THREE.BoxGeometry(0.05,0.05,0.05),M.arm); o.adj=[0,1].map(()=>this.rod(0.014,M.arm)); g.add(o.cal,o.blk,...o.adj);   // キャリパー (金)・上のアームの先の継ぎ手のブロック・上のアームの長さ調整部
    if(car.userData.wheels&&car.userData.wheels[i]){ const wg=car.userData.wheels[i].g, sd=w.geo.side||1, R=w.R||0.26;   // インホイールモーター (外側が回る): 赤い外殻・紫のハブ・ブレーキディスク。車輪と一緒に回る
     const mot=new THREE.Mesh(new THREE.CylinderGeometry(R*0.68,R*0.68,0.11,32),new THREE.MeshStandardMaterial({color:0xb3262e,roughness:0.4,metalness:0.55})); mot.rotation.z=Math.PI/2; wg.add(mot);
     const hubP=new THREE.Mesh(new THREE.CylinderGeometry(0.05,0.05,0.14,16),new THREE.MeshStandardMaterial({color:0x7b3fbf,roughness:0.35,metalness:0.6})); hubP.rotation.z=Math.PI/2; wg.add(hubP);
     const disc=new THREE.Mesh(new THREE.CylinderGeometry(R*0.66,R*0.66,0.005,32),new THREE.MeshStandardMaterial({color:0xb8bcc2,roughness:0.3,metalness:0.85})); disc.rotation.z=Math.PI/2; disc.position.x=sd*0.07; wg.add(disc); } o.dmp=this.rod(0.016,M.damp); o.cl=this.coil(); [o.ls,o.ld,o.us,o.ud,o.br,o.upr,o.hub,o.dmp,o.cl].forEach(m=>g.add(m));
    o.bk=[0,1,2,3].map(()=>{ const b=new THREE.Mesh(new THREE.BoxGeometry(.045,.06,.03),M.arm); g.add(b); return b; }); }   // 仕切り板のアルミのブラケット (アームの車体側の軸)   // 後ろ: 上の V 字のアーム・下の A 字のアーム (サスを付けるブラケット)・アップライト・モーターへの取り付け・ばね (コイル)
   return o; });
  return car.userData.susp={g,parts,detailed,V:[0,1,2,3,4,5,6,7].map(()=>new THREE.Vector3())};
 },
 /* 毎フレーム: c = 車輪ごとのストローク [m] (縮む +)。車輪のグループの位置もここで決める (アームとつながるように) */
 update(car,c,show){
  const U=car.userData.susp; if(!U) return;
  if(U.detailed&&U.g.visible!==!!show){
   const steer=car.userData.chassis?.steer;
   if(steer){ steer.arm.visible=steer.col.visible=!show; for(const tie of steer.ties) tie.m.visible=!show; }
  }
  U.g.visible=!!show; if(!show) return;
  const p=Susp.params(), W=car.userData.wheels, V=U.V;
  if(U.detailed){
   if(!U.front){ U.front=new YataFront(); U.g.add(U.front.root); }
   U.front.update(W,p,c,false,car.userData.chassis?.steer?.socket);
  }
  for(const o of U.parts){ const w=p.wh[o.i]||o.w;
   if(U.detailed&&w.front) continue;
   const wm=W&&W[o.i]; if(!wm) continue; const wx=wm.g.position.x, wz=wm.g.position.z, sg=wx>=0?1:-1, ci=c[o.i]||0;
   if(o.rear){
    if(!U.rear){ U.rear=new YataRear(); U.g.add(U.rear.root); }
    U.rear.update(wm,w,wm.rearPose||Susp.geoAt(w,ci),p.mr,car.userData.chassis);
    continue;
   }
   if(w.geo.kind==="wishbone"){ const G=w.geo, s=Susp.geoAt(w,ci), P=(q,dz)=>new THREE.Vector3(wx+sg*q.y,q.z,wz+dz);
    const li=G.li, ui=G.ui, mr=p.mr;
    this.link(o.lf,P(li,-0.13),P(s.L1,0)); this.link(o.lr,P(li,0.13),P(s.L1,0));
    this.link(o.uf,P(ui,-0.10),P(s.U1,0)); this.link(o.ur,P(ui,0.10),P(s.U1,0));
    this.link(o.upr,P(s.L1,0),P(s.U1,0)); this.link(o.spd,P({y:(s.L1.y+s.U1.y)/2,z:(s.L1.z+s.U1.z)/2},0),P(s.wc,0));
    // サス受けのブラケット: ロアアームの 2 本の脚の mr の所をつなぐ横棒。その中ほど → 車体 (静止の位置の真上 0.26 m、少し内側)。上の太い缶、下の細い筒が出入りする
    const bf=P(li,-0.13).lerp(P(s.L1,0),mr), bb=P(li,0.13).lerp(P(s.L1,0),mr); this.link(o.br,bf,bb);
    const FB=car.userData.chassis&&car.userData.chassis.fbox, a=V[0].copy(bf).lerp(bb,0.5), b= FB? V[1].set(sg*FB.fbx,FB.yTop,wz) : V[1].set(wx+sg*(li.y+(G.lo.y-li.y)*mr-0.05),li.z+0.26,wz);   // サスの上端: 足回りボックスの天板の外側の角
    const cb=V[2].copy(b).addScaledVector(V[3].subVectors(a,b).normalize(),0.15); this.link(o.can,b,cb); this.link(o.stan,a,V[4].lerpVectors(a,cb,1.15));
   } else { /* 後ろ (片持ち): アームは車輪の片側 (side: +1 右)。横から見た座標 y (前 +) を車体の z (後ろ +) へ */
    /* アームの面は車輪の中心から横に 18 cm、V の開き vw。胴体 (仕切り板の所) の幅に収まらないときは、比を保って縮める */
    const G=w.geo, RH=car.userData.chassis&&car.userData.chassis.rearHalf, sc= RH&&RH>0.05? Math.min(1,(RH-Math.abs(wx))/(0.18+G.vw)) : 1, off=0.18*sc, vw=G.vw*sc;
    const s=Susp.geoAt(w,ci), z0=wm.z0!=null? wm.z0 : wz, ax=wx+G.side*off, P=(q,k)=>V[k].set(ax,q.z,z0-q.y), mr=p.mr;
    const pl=P(G.li,3).clone(), pu=P(G.ui,4).clone(), L1=P(s.L1,5).clone(), U1=P(s.U1,6).clone(), wc=P(s.wc,7).clone();
    const dv=new THREE.Vector3(G.side*vw,0,0), pl2=pl.clone().add(dv), pu2=pu.clone().add(dv);   // V の斜めの脚: 車体側の 2 点目 (車体の中心側へ vw)
    this.link(o.ls,pl,L1); this.link(o.ld,pl2,L1); this.link(o.us,pu,U1); this.link(o.ud,pu2,U1); this.link(o.upr,L1,U1); this.link(o.hub,wc,V[0].set(wx,s.wc.z,z0-s.wc.y));   // 横向きの角材の腕: アームの先 (アップライト) からモーターの車軸へ
    { const tb=pl2.clone().add(V[0].set(0,0.05,0.01)), te=V[1].lerpVectors(L1,U1,0.18).clone(), tm=tb.clone().lerp(te,0.35);   // 細いリンク (ロッドエンド付き): 仕切り板の外側のブラケット (斜めの脚と同じ所) → V 字の先 (アップライトの下寄り)
     this.link(o.toe,tb,te); this.link(o.toeB,tb.clone().lerp(te,0.2),tm); }
    if(o.cal){ const R=w.R||0.26; o.cal.position.set(wx+G.side*0.075,s.wc.z+R*0.5,z0-s.wc.y+R*0.42); o.blk.position.copy(U1);   // キャリパー: ディスクの縁の後ろ上
     o.adj.forEach((m,k)=>{ const b0=k? pu2 : pu; this.link(m,V[2].lerpVectors(b0,U1,0.12).clone(),V[3].lerpVectors(b0,U1,0.3)); }); }   // 上のアームの脚の付け根寄りの長さ調整部
    // 下のアームのブラケット (2 本の脚をつなぐ横棒) の中ほどにサスの下端。上端は前の車体側へ斜め (前に 0.30 m・上に 0.20 m)。車体側の取り付けは静止の位置で固定
    const bs=V[1].lerpVectors(pl,L1,mr).clone(), bd=V[2].lerpVectors(pl2,L1,mr).clone(); this.link(o.br,bs,bd); const a=bs.clone().lerp(bd,0.5);
    const st=pu.clone();   // サスの上端: 仕切り板の上のブラケット (上のアームと同じ所)
    if(o.bk) [pl,pl2,pu,pu2].forEach((q,k)=>o.bk[k].position.set(q.x,q.y,q.z+0.015));
    this.link(o.cl,a,st); this.link(o.dmp,a,V[3].lerpVectors(a,st,0.55)); }   // ダンパーの本体は下側 (ブラケット側)、ばねはその外側に全長
  }
 },
 /* 車体の姿勢 (th 機首上げ・ph 右が下がる・zb 上へ [m]) と車輪の上下 zu に対して車輪を置く。前輪はアームの幾何のキャンバー。
  部品の見た目も合わせる。戻り値: 車輪ごとのストローク */
 pose(car,th,ph,zb,zu){
  const W=car.userData.wheels; if(!W) return null; const cv=car.userData._cv||(car.userData._cv=[]), tp=typeof Susp!=="undefined"? Susp.params() : null;
  W.forEach((w,i)=>{ if(w.z0==null) w.z0=w.g.position.z; if(w.x0==null) w.x0=w.g.position.x; const x=w.x0, z=w.z0, u=zu&&Number.isFinite(zu[i])? zu[i] : 0, c=th*z+ph*x-zb+u; cv[i]=c;   // u: 車輪の上下 (路面の凸凹で跳ねる)
   w.g.position.y=w.r+(w.dy||0)+c; const sw=tp&&tp.wh[i], gm=sw&&sw.geo.tab? Susp.geoAt(sw,c) : null;
   if(w.front) w.frontPose=gm; else w.rearPose=gm;
   w.g.position.x=x;
   if(gm&&sw.geo.cad){
    const a=Susp.frontPose(sw,gm,Math.sign(x),w.g.rotation.y,tp.cam0);
    w.g.position.x=x+a.x; w.g.position.z=z+a.z;
    w.g.rotation.order="YZX"; w.g.rotation.z=a.roll;
    return;
   }
   w.g.position.z= gm&&sw.geo.kind==="link"? z-gm.wc.y : z;   // 後ろ: リンクの動きで車輪が少し前後する
   const c0= sw&&sw.geo.kind==="wishbone"? tp.cam0 : 0;
   w.g.rotation.order="YZX"; w.g.rotation.z=ph-(x>=0?1:-1)*((gm? gm.camber : 0)+c0); });   // 車体のロールを打ち消し、アームの幾何のキャンバーだけ傾ける
  this.update(car,cv,!!P.xray); this.xray(car,!!P.xray); return cv;
 },
 /* 車体を半透明に (アーム・ばねが見える)。材質はこの車だけの複製に差し替え (他の車・ゴーストは変えない)、戻すときは元の材質 */
 xray(car,on){
  const body=car.userData.body; if(!body||!!car.userData._xray===!!on) return; car.userData._xray=!!on;
  const cp=car.userData.canopy, tg=[body]; if(cp&&cp.traverse&&!body.getObjectById(cp.id)) tg.push(cp);   // キャノピーも
  for(const t of tg) t.traverse(o=>{ if(!o.isMesh||!o.material||o.userData.noXray) return;   // 車内の構造 (chassis.js) は透かさない
   if(on){ o.userData._m0=o.material; const mk=m=>{ const c=m.clone(); c.transparent=true; c.opacity=Math.min(m.opacity,0.16); c.depthWrite=false; return c; };
    o.material= Array.isArray(o.material)? o.material.map(mk) : mk(o.material); }
   else if(o.userData._m0){ const cur=o.material; o.material=o.userData._m0; o.userData._m0=null; (Array.isArray(cur)?cur:[cur]).forEach(m=>m.dispose()); } });
 },
};
