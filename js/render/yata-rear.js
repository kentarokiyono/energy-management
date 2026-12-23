"use strict";
/* YATA の片持ち後輪。支点は走行モデルの平面四節リンク、左右の張り出し・
   金具の形や色は側面図と組み立て写真からの近似。車体 +Z が後ろ。 */
class YataRear extends YataParts {
 constructor(){
  super(64,120,32,10);
  const path=[];
  for(let i=0;i<=144;i++){
   const t=i/144, a=t*16*Math.PI;
   path.push(new THREE.Vector3(.021*Math.cos(a),.15*t,.021*Math.sin(a)));
  }
  const spring=new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path),144,.0036,7,false);
  spring.scale(1,1/.15,1); spring.translate(0,-.5,0);
  this.spring=this.batch(spring,1,.32,.26);
  this.flange=this.batch(new THREE.CylinderGeometry(1,1,1,64),12,.48,.32);
  // ディスクの放熱穴。外周のボルトと同じ回転角を使う。
  const disc=new THREE.Shape();
  for(let i=0;i<72;i++){
   const a=i*Math.PI/36;
   if(i===0) disc.moveTo(.164,0); else disc.lineTo(.164*Math.cos(a),.164*Math.sin(a));
  }
  disc.closePath();
  const hole=(x,y,r)=>{const path=new THREE.Path(); path.absarc(x,y,r,0,Math.PI*2,true); disc.holes.push(path);};
  hole(0,0,.077);
  for(let i=0;i<36;i++){
   const a=i*Math.PI/18;
   hole(.15*Math.cos(a),.15*Math.sin(a),.0034);
   if(i%3===0) hole(.113*Math.cos(a),.113*Math.sin(a),.018);
  }
  const geo=new THREE.ExtrudeGeometry(disc,{depth:.004,curveSegments:4,bevelEnabled:false});
  geo.translate(0,0,-.002); geo.rotateY(Math.PI/2);
  this.disc=this.batch(geo,1,.66,.32);
  this.top=new THREE.Vector3(); this.bottom=new THREE.Vector3();
  this.hub=new THREE.Vector3();
 }
 // 通常時にもホイール内から見える部分。回転する外殻とハブだけを先に作る。
 static motor(w,R,side){
  const add=(r,d,x,c)=>{
   const m=new THREE.Mesh(new THREE.CylinderGeometry(r,r,d,48),
    new THREE.MeshStandardMaterial({color:new THREE.Color(c).convertSRGBToLinear(),roughness:.35,metalness:.45}));
   m.rotation.z=Math.PI/2; m.position.x=side*x; w.g.add(m);
  };
  add(R*.58,.084,0,0x942f38);
  add(.047,.111,0,0x793264);
 }
 // 仕切り板の両耳とボルト。取付点の前後位置を個別に変えた場合も板までつなぐ。
 mount(p,wall){
  const at=(x,y,z)=>this.v(p.x+x,p.y+y,z);
  const block=(y,z,w,h,d)=>this.put(this.box,at(0,y,z),this.q.identity(),w,h,d,0xa6a8ab);
  block(0,wall+.002,.049,.055,.005);
  const dz=p.z-wall;
  for(const sign of [-1,1]){
   block(sign*.013,wall+dz/2+.005,.033,.004,Math.abs(dz)+.019);
   this.bar(at(0,sign*.021,wall),at(0,sign*.021,wall+.009),.006,0x525253,this.hex);
  }
  this.joint(p);
 }
 shock(a,b){
  this.bottom.copy(a); this.top.copy(b);
  const t=f=>this.v().lerpVectors(a,b,f);
  const bolt=(v,d)=>this.v(v.x+d,v.y,v.z);
  for(const end of [a,b]){
   this.bar(bolt(end,-.012),bolt(end,.012),.013,0x8f2226);
   this.bar(bolt(end,-.018),bolt(end,.018),.006,0x414248,this.hex);
  }
  this.bar(a,b,.007,0xc0c3c5);
  this.bar(t(.075),t(.68),.014,0xb52b2f);
  this.bar(t(.14),t(.36),.016,0x992329);
  this.bar(t(.34),t(.39),.021,0x4a1b1a);
  for(const f of [.39,.88]) this.bar(t(f-.016),t(f+.016),.026,0x9f2829);
  this.bar(t(.4),t(.87),1,0x17191f,this.spring);
 }
 // ばね・アームとキャリパーは車輪の自転から独立。外周ボルトだけがローターと回る。
 drive(w,side,R,axle,U,L){
  const wheel=w.g, center=wheel.position, rot=wheel.rotation;
  const q=this.hubQ.setFromEuler(this.euler.set(0,rot.y,rot.z,"YZX"));
  const at=(x,y=0,z=0)=>this.v(side*x,y,z).applyQuaternion(q).add(center);
  const disk=(x,d,r,c)=>this.bar(at(x-d/2),at(x+d/2),r,c,this.flange);
  const radius=R*.58;
  disk(0,.039,radius+.001,0x59564f);
  disk(.044,.006,radius*.98,0x9b2734);
  disk(.05,.008,.067,0x79212d);
  disk(.057,.009,.047,0x82366c);
  this.put(this.disc,at(.068),wheel.quaternion,1,R/.26,R/.26,0xa5a39e);
  disk(.065,.004,.087,0x504e51);
  disk(-.043,.005,radius*.96,0x962332);
  disk(-.049,.007,.061,0x982131);
  disk(-.057,.012,.042,0x7c3566);
  disk(-.065,.004,.026,0x2d2832);
  disk(-.068,.005,.017,0x595052);
  for(let i=0;i<24;i++){
   const a=i*Math.PI/12+rot.x, y=Math.cos(a), z=Math.sin(a);
   this.bar(at(.045,y*radius*.93,z*radius*.93),at(.049,y*radius*.93,z*radius*.93),.0033,0xc6c2b9,this.hex);
   this.bar(at(-.044,y*radius*.92,z*radius*.92),at(-.049,y*radius*.92,z*radius*.92),.0036,0xa09c93,this.hex);
   if(i%3===0) this.bar(at(-.051,y*.052,z*.052),at(-.057,y*.052,z*.052),.0045,0xc7bbc2,this.hex);
   if(i%3===0) this.bar(at(.051,y*.055,z*.055),at(.059,y*.055,z*.055),.0045,0x48484a,this.hex);
  }
  this.hub.copy(center);
  this.bar(at(.069),axle,.024,0x595855);
  this.bar(L,U,.053,0xa6a6a1,this.box,.044);
  const pin=d=>this.v(axle.x+side*d,axle.y,axle.z);
  this.bar(pin(-.03),pin(.033),.045,0x646363);
  this.bar(pin(.033),pin(.037),.04,0xc3c0b8);
  for(let i=0;i<6;i++){
   const a=i*Math.PI/3, y=.031*Math.cos(a),z=.031*Math.sin(a);
   this.bar(this.v(axle.x+side*.036,axle.y+y,axle.z+z),this.v(axle.x+side*.042,axle.y+y,axle.z+z),.0045,0x404044,this.hex);
  }
  // 後ろ上側のブレーキ。ディスクを両側のパッドで挟む。
  const pad=(x,y,z)=>at(x,R*y,R*z);
  this.bar(this.v().lerpVectors(L,U,.72),pad(.103,.45,.30),.023,0x949394,this.box,.037);
  for(const x of [.055,.085]){
   this.bar(pad(x,.56,.21),pad(x,.37,.48),.015,0xc58929,this.box,.036);
   this.bar(pad(x-.009,.48,.35),pad(x+.009,.48,.35),.021,0xe4a437);
  }
  for(const [y,z] of [[.54,.245],[.375,.47]]){
   this.bar(pad(.048,y,z),pad(.097,y,z),.013,0xc2811c);
   this.bar(pad(.097,y,z),pad(.102,y,z),.007,0x474648,this.hex);
  }
  this.bar(pad(.047,.545,.405),pad(.094,.545,.405),.014,0xba7921,this.box,.035);
  this.bar(pad(.091,.48,.35),pad(.103,.48,.35),.017,0xd79626);
 }
 update(w,sw,s,mr,C){
  this.begin();
  const G=sw.geo, side=G.side, dy=w.dy||0, z=w.z0, x=w.x0;
  const space=Math.max(.09,(C?.rearHalf||.28)-Math.abs(x)-.022);
  const off=Math.min(.13,space*.53), spread=Math.min(G.vw,space-off);
  const point=(a,d=0)=>this.v(x+side*(off+d),a.z+dy,z-a.y);
  const wall=C?.bulkZ??(z-G.li.y-.026);
  const A=point(G.li), B=point(G.li,spread), D=point(G.ui), E=point(G.ui,spread);
  const L=point(s.L1), U=point(s.U1), H=point(s.wc);
  // 表の端を越える大ストロークでも車軸とナックルの中心を合わせる。
  const lift=w.g.position.y-H.y;
  L.y+=lift; U.y+=lift; H.y+=lift;
  for(const pin of [A,B,D,E]) this.mount(pin,wall);
  for(const end of [L,U]) this.joint(end);
  this.tube(A,L); this.tube(B,L); this.tube(D,U); this.tube(E,U);
  const mix=(a,b,f)=>this.v().lerpVectors(a,b,f);
  // 上側の斜めの脚から横に張り出した耳とアップライト上端を結ぶ調整リンク。
  const outer=mix(E,U,.38), start=this.v(outer.x+side*.026,outer.y,outer.z);
  const end=this.v(start.x,U.y,U.z+.017);
  this.bar(outer,start,.012,0xa6a8aa,this.box,.028);
  this.bar(U,end,.016,0x999a9a,this.box,.027);
  this.joint(start); this.joint(end);
  this.bar(start,end,.005,0x434344);
  this.bar(mix(start,end,.13),mix(start,end,.87),.0075,0xd2cfc8,this.hex);
  // 下側の横桟から立ち上がるブラケットと、上の内側の取付金具。
  const foot=mix(A,L,mr), brace=mix(B,L,mr);
  this.bar(foot,brace,.029,0x969692,this.box,.042);
  const low=this.v(foot.x,foot.y+.041,foot.z-.012);
  const high=this.v(D.x,D.y-.047,D.z+.025);
  for(const dir of [-1,1]){
   const ear=p=>this.v(p.x+dir*.014,p.y,p.z);
   this.bar(ear(foot),ear(low),.005,0xb0aeaa,this.box,.032);
   this.bar(ear(D),ear(high),.005,0xb0aeaa,this.box,.032);
  }
  this.shock(low,high);
  this.drive(w,side,sw.R,H,U,L);
  // モーター配線は回らない車軸側から上のアームに沿わせ、隔壁へ戻す。
  const guide=(p,dx,dy,dz)=>this.v(p.x+side*dx,p.y+dy,p.z+dz);
  const cable=[guide(H,-.027,0,.008),guide(H,-.027,.026,.035),
   guide(U,-.023,-.062,.026),guide(U,-.018,-.025,-.018),guide(D,-.019,-.02,.049),
   this.v(D.x-side*.04,D.y-.019,wall)];
  for(let i=1;i<cable.length;i++) this.bar(cable[i-1],cable[i],.005,0x222327);
  for(const f of [.2,.83]) this.bar(mix(cable[3],cable[4],f),mix(D,U,1-f),.005,0x767274);
  this.finish();
 }
}
