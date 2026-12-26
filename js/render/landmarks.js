"use strict";
// 建物も記念碑もローカル +Z が正面。看板以外は既存のチャンクの材質別バッチへ入れる。
function landmarkKit(ctx,q,yaw){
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
  function face(x,y,z,w,h,material){
   const m=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);
   m.position.copy(point(x,y+h/2,z)); m.rotation.y=yaw; ctx.signs.push(m);
  }
  function tilt(x,y,z,w,h,d,color,rx,rz){
   const p=point(x,y,z);
   solid.add(tpl("boxC"),M4(p.x,p.y,p.z,w,h,d,yaw,rx,rz),linCol(color));
  }
  return {point,part,box,rod,post,face,fine,tilt};
}

// 位置と左右は BWSC 2025 Route Notes。各記念碑の寸法・文字・塗装は目視による近似。
// Wikimedia Commons: Tropic of Capricorn Marker, Stuart Highway, Northern Territory, Oct 2025 02.jpg
// Border to Northern Territory - panoramio.jpg （南行きでは反対面。案内所に両州名を表示）
const RouteLandmarks=(()=>{
 const steel=0xb4b2aa, iron=0x45312a, red=0x973e34, stone=0xbd885b, white=0xf1e7cf;
 const labels=new Map();
 function sign(k,text,x,y,z,w,h,bg,fg="#fff8e7"){
  if(!labels.has(text)){
   const c=document.createElement("canvas"); c.width=1024;c.height=Math.round(1024*h/w);
   const g=c.getContext("2d"); g.fillStyle=bg;g.fillRect(0,0,c.width,c.height);
   g.strokeStyle=fg;g.lineWidth=6;g.strokeRect(12,12,c.width-24,c.height-24);
   g.textAlign="center";g.textBaseline="middle";g.fillStyle=fg;
   const lines=text.split("\n"),dy=(c.height-40)/lines.length;
   lines.forEach((t,i)=>{g.font="bold "+Math.round(dy*(i===0&&lines.length>1?.62:.85))+"px sans-serif";g.fillText(t,512,22+dy*(i+.5),944);});
   const map=new THREE.CanvasTexture(c);map.encoding=THREE.sRGBEncoding;
   labels.set(text,new THREE.MeshLambertMaterial({map}));
  }
  k.box(x,y,z,w,h,.11,iron);
  k.face(x,y,z+.105,w,h,labels.get(text));
 }
 function bonney(k){
  // 井戸を挟んで風車と円形水槽。18 枚の羽根を持つ多翼型。
  const {rod,part,box,post,fine}=k, H=8.9;
  const foot=(a,h)=>{const w=1.06-h*.10;return [Math.sign(Math.cos(a))*w,h,Math.sign(Math.sin(a))*w];};
  for(let i=0;i<4;i++){
   const a=(i+.5)*Math.PI/2,b=a+Math.PI/2;
   rod(foot(a,-.4),foot(a,H),.061,steel,"cyl5");
   for(let h=0;h<8;h+=2){
    rod(foot(a,h),foot(b,h+2),.028,iron,"cyl5");
    rod(foot(a,h+2),foot(b,h+2),.04,steel,"cyl5");
   }
  }
  rod([0,-.1,0],[0,H,0],.06,iron);
  rod([0,H,-.5],[0,H,.94],.28,red);
  rod([0,H,0],[3.2,H,-1.5],.07,steel);
  box(3.35,H-.48,-1.55,1.42,1.04,.075,red,.42);
  const polar=(a,r,z)=>[r*Math.sin(a),H+r*Math.cos(a),z];
  for(let i=0;i<18;i++){
   const a=i*Math.PI/9;
   if(i%3===0) rod([0,H,.76],polar(a,2.03,.76),.034,steel,"cyl5");
   if(fine) rod(polar(a,1.97,.76),polar(a+Math.PI/9,1.97,.76),.026,iron,"cyl5");
   const [x,y,z]=polar(a,1.48,.8);
   k.tilt(x,y,z,.36,1.11,.055,i%4===1?0xb9b2a4:0xdad5c5,.17,-a);
  }
  part("cyl12",-3.95,-.35,-.4,1.84,1.72,1.84,steel);
  part("cyl12",-3.95,1.37,-.4,1.74,.015,1.74,0x545858);
  for(const h of [.14,.7,1.32])part("cyl12",-3.95,h,-.4,1.87,.05,1.87,iron);
  for(const x of [1.7,4.6])post(x,2,1.67,.06,steel);
  sign(k,"BONNEY WELL",3.15,1,2,3.45,.86,"#71402c");
 }
 function tropic(k){
  const {part,box,rod,fine}=k;
  box(0,-.36,0,3.7,.48,3.7,0x776756);
  for(let i=0;i<6;i++){const w=3.25-.27*i;box(0,.12+i*.18,0,w,.19,w,red,Math.PI/4);}
  for(const x of [-.34,0,.34])rod([x,1.06,0],[x,4.64,0],.084,iron);
  rod([-.39,3.98,0],[.39,3.98,0],.065,iron);
  const R=1.45,Y=6,n=fine?20:12;
  function ring(at,r,c){
   for(let j=0;j<n;j++) rod(at(j*2*Math.PI/n),at((j+1)*2*Math.PI/n),r,c,"cyl5");
  }
  const capricorn=-Math.sin(23.44*Math.PI/180);
  for(const u of [-.8,capricorn,-.2,0,.2,-capricorn,.8]){
   const d=R*Math.sqrt(1-u*u);
   ring(a=>[d*Math.cos(a),Y+R*u,d*Math.sin(a)],u===capricorn ? .064 : .036,u===capricorn ? 0xd39649:steel);
  }
  for(let i=0;i<(fine?6:4);i++){
   const t=i*Math.PI/(fine?6:4);
   ring(a=>[R*Math.cos(a)*Math.cos(t),Y+R*Math.sin(a),R*Math.cos(a)*Math.sin(t)],.038,steel);
  }
  rod([0,4.46,0],[0,8.18,0],.095,iron);
  part("cyl8",0,7.43,0,.16,.22,.16,red);
  sign(k,"TROPIC OF CAPRICORN",0,1.22,1.02,3.35,.53,"#802f23");
 }
 function border(k){
  const {box,part,post}=k;
  box(0,-.44,0,9.1,.61,1.95,stone);
  box(0,.17,0,8.65,1.82,1.32,0xab673e);
  for(let j=0;j<8;j++) box(1.35,.16+j*.49,0,.5+.21*j,.5,1.52,iron);
  part("ico1",1.35,3.32,.77,.49,.49,.09,0xec9223);
  part("ico1",1.35,3.23,.86,.31,.23,.055,red);
  sign(k,"NORTHERN TERRITORY",-1.65,1.16,.68,4.74,.61,"#874326");
  sign(k,"SOUTH AUSTRALIA",-1.65,.44,.68,4.74,.61,"#874326");
  for(const x of [-5,-3,-1,1,3,5])post(x,2.2,.72,.105,0x774e36);
 }
 function panel(text,colour,width=5.5){
  return k=>{
   for(const x of [-width*.36,width*.36]) k.post(x,0,3.42,.084,steel);
   sign(k,text,0,1.24,.13,width,2.3,colour);
  };
 }
 const sites=[
  [1074,17,6,bonney],[1464,14,3,tropic],
  [1474,-11,3,panel("STUART HIGHWAY\nHIGHEST POINT","#6a402b",4.8)],
  [1489,-13,4,panel("Welcome to\nALICE SPRINGS","#913c26",6.6)],
  [1789,17,5.6,border],[1794,-13,4,panel("Welcome to\nSOUTH AUSTRALIA","#1f5085",6.4)],
  [2994,-14,4,panel("Welcome to\nADELAIDE","#204865",6.6)],
  [3019.4,-23,3,k=>{
   k.post(0,0,8,.26,steel);sign(k,"SEFTON\nPLAZA",0,5,.3,4.2,3.1,"#243d52");
   sign(k,"P   ←",0,3.86,.3,4.2,1.06,"#27588b");
  }]
 ];
 return {place(sc,ctx){
  const {view,s0,s1,kmA,kmB}=ctx;
  for(const [km,off,r,build] of sites){
   if(km<kmA||km>kmB) continue;
   const s=view.sOfKm(km);if(s<s0||s>=s1) continue;
   for(const d of [0,5,10,16]){
    const q=sc.at(view,s,off+Math.sign(off)*d);
    if(q.blocked||!Number.isFinite(q.y)||sc.mainHit(view,q.x,q.z,r)||sc.surfHit(ctx,q.x,q.z,r)||sc.inStation(ctx.stations,q.x,q.z,r)||!sc.bldFree(q.x,q.z,r,ctx.grp)) continue;
    const yaw=-q.h-Math.sign(off)*.57, k=landmarkKit(ctx,q,yaw);
    build(k);
    (ctx.clearLots||(ctx.clearLots=[])).push({x:q.x,z:q.z,r:r+1});
    if(typeof Collide!=="undefined"&&Collide.owner!=null){
     if(km===1464||km===1074) Collide.circle(q.x,q.z,1.4,"solid");
     if(km===1789) Collide.box(q.x,q.z,Math.PI/2-yaw,8.65,1.4);
    }
    break;
   }
  }
 }};
})();
