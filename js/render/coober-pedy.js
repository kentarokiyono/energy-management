"use strict";
/* Coober Pedy — Route Notes 2025 "Parking bay on right Truck on pole".
   形と色の参考 (Wikimedia Commons、画像の収録なし):
   Outback Trip - Coober Pedy Welcome Sign (4157723082).jpg
   CSIRO ScienceImage 3836 Opal fields at Coober Pedy South Australia 1992.jpg
   Coober Pedy Warning sign 02427.jpg
   採掘現場の配置・機械の寸法は走行用の近似。道路チャンクに結合し、乱数列を進めない。 */
const CooberPedy=(()=>{
 const steel=0xb5b3a5, rust=0x8c4527, dark=0x212225, chalk=0xe6d5b6;
 const labels={};
 function label(danger){
  const key=danger?"shaft":"welcome";
  if(labels[key]) return labels[key];
  const c=document.createElement("canvas"); c.width=danger?512:1024; c.height=danger?384:128;
  const g=c.getContext("2d");
  g.fillStyle=danger?"#eee2c9":"#181719"; g.fillRect(0,0,c.width,c.height);
  g.textAlign="center";
  if(!danger){
   g.fillStyle="#fff9ed"; g.font="900 106px sans-serif"; g.fillText("COOBER    PEDY",512,102,960);
  }else{
   g.fillStyle="#b22316"; g.fillRect(8,8,496,90);
   g.fillStyle="white"; g.font="900 88px sans-serif"; g.fillText("DANGER",256,84);
   g.fillStyle="#221d1a"; g.font="bold 48px sans-serif"; g.fillText("DEEP SHAFTS",256,364);
   g.fillRect(22,242,153,46); g.fillRect(327,242,163,46);
   g.beginPath(); g.arc(196,185,20,0,Math.PI*2); g.fill();
   g.lineWidth=17; g.lineCap="round"; g.strokeStyle=g.fillStyle; g.beginPath();
   g.moveTo(206,209); g.lineTo(261,243); g.lineTo(299,178); g.lineTo(351,202);
   g.moveTo(261,243); g.lineTo(267,162); g.lineTo(309,125);
   g.moveTo(167,128); g.lineTo(225,218); g.lineTo(217,275); g.stroke();
  }
  const map=new THREE.CanvasTexture(c); map.encoding=THREE.sRGBEncoding;
  return labels[key]=new THREE.MeshLambertMaterial({map});
 }
 function site(ctx,q,yaw,monument){
  const sin=Math.sin(yaw), cos=Math.cos(yaw), fine=GFX.key()!=="low";
  const point=(x,y,z)=>new THREE.Vector3(q.x+x*cos+z*sin,q.y+y,q.z+z*cos-x*sin);
  const solid=ctx.bs.get("solid");
  function part(type,x,y,z,w,h,d,col,turn=0){
   const p=point(x,y,z);
   (type==="heap"?ctx.bs.get("rock"):solid).add(tpl(type),M4(p.x,p.y,p.z,w,h,d,yaw+turn),linCol(col));
  }
  const box=(...a)=>part("box",...a);
  function rod(a,b,r,col,type="cyl8"){
   const p=point(...a), v=point(...b).sub(p), len=v.length();
   const rot=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());
   solid.add(tpl(type),new THREE.Matrix4().compose(p,rot,new THREE.Vector3(r,len,r)),linCol(col));
  }
  function post(x,z,h,r,color){
   rod([x,-.45,z],[x,h,z],r,color);
   const p=point(x,0,z);
   if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.circle(p.x,p.z,r,"solid");
   PR._blob(ctx.bs,p.x,p.y,p.z,.42);
  }
  function board(x,y,z,w,h,danger){
   box(x,y,z,w,h,.08,danger?rust:dark);
   const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),label(danger));
   m.position.copy(point(x,y+h/2,z+.045)); m.rotation.y=yaw; ctx.signs.push(m);
  }
  // 保存展示は架台の上、採掘中の車は地面に置く。
  const floor=monument?4.55:0, paint=monument?0x262832:0xb04d24, pipe=monument?0x509094:0x83776a;
  if(monument){
   for(const z of [-.92,.92]){
    for(const x of [-3.85,.4,3.85]){
     post(x,z,floor,.092,chalk);
     box(x,floor-.42,z,.21,.42,.21,rust);
    }
    for(const x of [-3.85,3.85]) rod([x,2.3,z],[.4,4.48,z],.032,steel);
    box(0,floor-.16,z,8.05,.16,.19,dark);
   }
   box(0,floor-.08,0,8,.08,2.06,0x41342f);
   board(0,3.14,1.09,8,.98,false);
   for(const x of [-.56,.56]) post(x,2,1.18,.036,steel);
   box(0,.75,2,1.25,.51,.07,0xbf9874);
   for(let i=0;i<5;i++) box(-.16,.84+i*.07,2.04,.66,.016,.01,0x714d37);
  }else{
   for(const x of [-7.75,-6.35]) post(x,3.55,1.96,.044,steel);
   board(-7.05,1.02,3.62,1.98,1.48,true);
   // 立坑の暗い口と土の縁、巻上げ用の三脚とバケツ
   part("cyl12",-4.95,-.27,0,1.29,.43,1.29,0xb57c50);
   part("cyl12",-4.95,.16,0,.93,.02,.93,0x231914);
   const apex=[-4.95,3.68,0];
   for(const [x,z] of [[-6.25,.83],[-3.95,1],[-5.3,-1.4]]) rod([x,-.24,z],apex,.067,rust);
   rod(apex,[-4.95,1.13,0],.02,dark);
   part("cyl8",-4.95,.68,0,.28,.48,.28,steel);
   for(const [x,z,r,h,col] of [[-9,-3,4.1,3.7,chalk],[-6,-7,5.5,4.3,0xc18957],[0,-10,5,5.6,chalk],[7,-7,5.2,4.9,0xe1b17a],[9,-2,4,3.6,chalk],[7,1,2.6,1.6,0xd39964]]){
    part("heap",x,-.42,z,r,h,r*.87,col,x);
    if(fine) part("heap",x-1,-.43,z+1.5,r*.71,h*.55,r*.65,0xdfb589,z);
   }
   for(const x of [4.5,5.24]){
    part("cyl12",x,-.12,1.8,.31,1,.31,rust);
    for(const y of [.18,.58]) part("cyl12",x,y,1.8,.324,.046,.324,steel);
   }
   for(const x of [-2,0,2]){ const p=point(x,0,0); PR._blob(ctx.bs,p.x,p.y,p.z,2.3); }
  }
  // 旧型ボンネットトラック。側窓と前窓を分け、輪郭を丸めた屋根とフェンダー。
  const body=(x,y,z,w,h,d,c)=>box(x,y+floor,z,w,h,d,c);
  body(0,.49,0,7.4,.23,1.48,dark);
  body(-1.65,.87,0,4.58,.14,1.94,monument?dark:rust);
  body(1.33,.69,0,1.38,1,1.9,paint);
  body(1.33,1.69,0,1.21,.58,1.77,0x526776);
  body(1.31,2.22,0,1.19,.11,1.9,paint);
  part("ico1",1.31,floor+2.28,0,.79,.21,1.07,paint);
  body(2.72,.76,0,1.57,.94,1.58,paint);
  part("ico1",2.65,floor+1.68,0,.97,.17,.83,paint);
  body(3.51,.84,0,.05,.72,1.05,dark);
  body(3.54,.53,0,.19,.16,2,steel);
  for(const side of [-1,1]){
   const z=side*.91;
   body(.79,1.65,z,.22,.62,.08,paint);
   rod([2,1.68,z],[1.85,2.27,z],.065,paint);
   body(1.4,1.68,z,.97,.05,.1,steel);
   if(fine){
    body(1.25,1.04,z*1.048,.36,.26,.012,0x32434a);
    for(let i=0;i<4;i++) body(1.25,1.08+.05*i,z*1.06,.24,.017,.015,steel);
    for(let i=0;i<5;i++) body(2.22+i*.094,1.37,z*.875,.038,.25,.032,dark);
   }
   body(1.03,1.49,z*1.06,.2,.04,.045,steel);
   body(1.34,.54,z,.99,.09,.42,dark);
   rod([3.44,1.26,z*.78],[3.59,1.26,z*.78],.125,chalk);
   for(const x of [-2.32,2.92]){
    const axle=(a,b,r,c)=>rod([x,floor+.55,a*side],[x,floor+.55,b*side],r,c,"cyl12");
    axle(.64,1.03,.55,0x181619); axle(1.03,1.055,.33,steel); axle(1.055,1.09,.13,0x4e4541);
    if(fine) for(let i=0;i<6;i++){
     const a=i*Math.PI/3, u=x+.224*Math.cos(a), y=floor+.55+.224*Math.sin(a);
     rod([u,y,side*1.055],[u,y,side*1.066],.045,dark,"cyl5");
    }
    if(x<0) body(x,1.115,z,1.22,.085,.42,paint);
    else{
     const arch=a=>[x+.659*Math.cos(a),floor+.55+.659*Math.sin(a),z];
     for(let i=0;i<9;i++) rod(arch(i*.327),arch((i+1)*.327),.093,paint);
    }
   }
  }
  // 吸引ブロワー。エンジン、支持材、上昇管、傾いた分離槽、蛇腹ホース。
  body(-.59,1,0,1.53,.68,1.03,chalk);
  body(.3,1,0,.26,1.13,1.3,steel);
  body(.54,1,0,.25,.68,.63,dark);
  for(let j=0;j<5;j++) body(.3,1.2+.145*j,0,.28,.033,1.32,0x6a645a);
  body(-1.84,1,0,.15,1.49,.17,steel);
  body(-1.84,2.49,0,.21,.06,.22,rust);
  for(let i=0;i<6;i++) body(-1.21+i*.215,1.57,0,.13,.25,1.15,steel);
  const tube=(a,b,r,c)=>rod([a[0],floor+a[1],a[2]],[b[0],floor+b[1],b[2]],r,c,"cyl12");
  for(const z of [-.66,.66]){
   tube([-3.51,1,z],[-3.46,3.26,z],.071,pipe);
   tube([-2.16,1,z],[-4.68,3.46,z],.083,pipe);
   tube([-3.51,1,z],[-3.18,2.04,z],.037,steel);
  }
  tube([-1.16,1.36,0],[-1.89,1.46,0],.226,chalk);
  tube([-1.89,1.46,0],[-4.24,4.18,0],.222,pipe);
  tube([-4.24,4.18,0],[-4.64,4.48,0],.24,dark);
  tube([-5.33,3.07,0],[-5.02,3.75,0],.68,pipe);
  tube([-5.02,3.75,0],[-4.84,4.15,0],.68,chalk);
  tube([-4.84,4.15,0],[-4.57,4.74,0],.69,dark);
  tube([-5.33,3.07,0],[-5.42,2.87,0],.46,dark);
  tube([-5.17,3.61,.64],[-2.95,2.8,.67],.14,pipe);
  if(fine) for(let i=0;i<20;i++){
   const a=i/20, at=t=>[-5.17+2.22*t,3.61-.81*t,.64+.03*t];
   tube(at(a),at(a+.014),.15,steel);
  }
  if(!monument) tube([-2.95,2.8,.67],[-4.38,.19,.51],.135,dark);
 }
 const sites=[[2173,-21,.78,false],[2182.03,15,-.66,true],[2193,23,-.94,false]];
 return {place(sc,ctx){
  const {view,s0,s1}=ctx;
  for(const [km,off,angle,monument] of sites){
   const s=view.sOfKm(km);
   if(!(s>=s0&&s<s1)) continue;
   for(const d of [0,5,10]){
    const q=sc.at(view,s,off+Math.sign(off)*d), r=monument?6:10;
    if(q.blocked||!Number.isFinite(q.y)||sc.mainHit(view,q.x,q.z,r)||sc.surfHit(ctx,q.x,q.z,r)||!sc.bldFree(q.x,q.z,r,ctx.grp)) continue;
    ctx.opalLot={x:q.x,z:q.z,r:monument?9:10};
    site(ctx,q,angle-q.h,monument);
    break;
   }
  }
 }};
})();
