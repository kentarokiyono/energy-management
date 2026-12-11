"use strict";
/* ============ 衝突の見た目 (レースモード) ============
 当たり判定・停車・修理・リタイアの決まりは変えない (js/collide.js・Engine.collision)。ここは見た目だけ。
 ・沿道の物は軽くするため材質ごとに 1 つの形にまとめている (GeoBatch)。壊れる物 (標識・ガイドポスト) は
   タイルに分けない専用の束 ("solidB") に入れ、何番目の頂点かを覚えておく (Crash.part)。
   ぶつかったら、その頂点を束から抜き出して別の形にし (元の場所は潰して見えなくする)、倒す・飛ばす。
 ・標識: 接触 (< 8 km/h) は柱が少し曲がって傾くだけ。破損・大破は当たった向きへ倒れる (大破は飛ばされる)。倒れたら当たり判定を消す
 ・ガイドポスト: 樹脂の細い柱。止まらずに折れて飛ぶ (罰なし)
 ・破片・土煙・火花: 使い回しの粒 (数は画質で変える)。控えめ・実際の事故に近い量と動き */
const Crash={
scene:null, live:[], _dbg:false,
/* ---- 束の中の位置を覚える ---- */
part(bs,name,fn){ const bt=bs.get(name), a=bt.p.length/3; fn(name); return {bt,a,b:bt.p.length/3}; },
/* 抜き出す: 頂点を新しい形へ写し、元は 1 点に潰す。戻り値は世界座標のメッシュ (抜けなければ null) */
extract(parts){
 const P=[],N=[],C=[];
 for(const pr of parts){ const m=pr.bt._mesh; if(!m||pr.b<=pr.a) continue;
  const g=m.geometry, pa=g.attributes.position, na=g.attributes.normal, ca=g.attributes.color;
  for(let i=pr.a;i<pr.b;i++){ P.push(pa.getX(i),pa.getY(i),pa.getZ(i)); N.push(na.getX(i),na.getY(i),na.getZ(i)); C.push(ca.getX(i),ca.getY(i),ca.getZ(i)); }
  const x=pa.getX(pr.a),y=pa.getY(pr.a),z=pa.getZ(pr.a); for(let i=pr.a;i<pr.b;i++) pa.setXYZ(i,x,y,z);
  pa.needsUpdate=true; pr.b=pr.a; }
 if(!P.length) return null;
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(P,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3)); g.setAttribute("color",new THREE.Float32BufferAttribute(C,3));
 g.computeBoundingSphere();
 const m=new THREE.Mesh(g,parts[0].bt._mesh.material); m.castShadow=true; m.receiveShadow=true; return m;
},
/* ---- 標識 (Scenery._signPlate から) ---- */
regSign(grp,x,y,z,ry,h,meshes,parts,items){
 const rec={t:"sign",grp,x,y,z,ry,h,meshes,parts,items,state:0};
 for(const it of items) if(it) it.brk=rec;
 return rec;
},
/* ---- ガイドポスト ---- */
regPost(grp,x,y,z,parts,it){ if(it){ it.soft=true; it.brk={t:"post",grp,x,y,z,parts,state:0}; } },
/* ---- 当たり判定から ---- */
/* hit: Collide の結果 / car: {x,z,h,v (ぶつかる前の速さ m/s),y} */
onHit(hit,car){
 const it=hit.it, rec=it&&it.brk, fx=Math.sin(car.h), fz=-Math.cos(car.h), lv=hit.level;
 const y=rec? rec.y : (car.y||0), px=rec? rec.x : car.x+fx*1.5, pz=rec? rec.z : car.z+fz*1.5;
 const hard=it&&(it.kind==="wall"||it.kind==="vehicle"||it.kind==="team");
 const k= lv==="light"? 0.35 : lv==="damage"? 0.7 : 1;
 this.burst("dust",px,y+0.1,pz,fx,fz,car.v,Math.round(10*k));
 if(lv!=="light"){ this.burst("chips",px,y+0.5,pz,fx,fz,car.v,Math.round(14*k),[0x1b1d22,0x2a2d33,0xd8dde2,0x1a2b4a]); }   // カーボン・白い塗装・セルの欠片
 if(hard&&lv!=="light") this.burst("sparks",px,y+0.45,pz,fx,fz,car.v,Math.round(24*k));
 if(rec&&rec.t==="sign") this.hitSign(rec,lv,fx,fz,car.v);
},
onSoft(items,car){ const fx=Math.sin(car.h), fz=-Math.cos(car.h);
 for(const it of items){ const r=it.brk; if(!r||r.state) continue; r.state=1;
  const m=this.extract(r.parts); this.burst("chips",r.x,r.y+0.5,r.z,fx,fz,car.v*0.6,5,[0xf2f2ee,0xe6e6e0]);
  if(!m||!r.grp.parent) continue;
  const pv=new THREE.Group(); pv.position.set(r.x,r.y+0.5,r.z); r.grp.add(pv); pv.updateMatrixWorld(true); pv.attach(m);
  const sp=Math.max(2,car.v)*(0.55+0.2*Math.random()), side=(Math.random()-0.5)*0.6;
  this.live.push({t:"fly",o:pv,grp:r.grp,vx:(fx+fz*side)*sp,vy:1.5+Math.min(4,car.v*0.15),vz:(fz-fx*side)*sp,
   wx:(Math.random()-0.5)*14,wy:(Math.random()-0.5)*8,wz:(Math.random()-0.5)*14,gy:r.y+0.06,age:0}); }
},
hitSign(r,lv,fx,fz,v){
 if(r.state===2) return;
 const was=r.state;
 if(!r.pv){ if(!r.grp.parent) return; const pv=new THREE.Group(); pv.position.set(r.x,r.y,r.z); r.grp.add(pv); pv.updateMatrixWorld(true);
  const pm=this.extract(r.parts); if(pm) pv.attach(pm); for(const m of r.meshes) pv.attach(m); r.pv=pv;
  r.th=0; r.w=0; }
 if(!r.ax||r.state===0){ let dx=fx, dz=fz;   // 倒れる向き: 板は平らに倒れる (板の面の向きのうち、当たった向きに近い方)。軽い接触は当たった向きへ傾くだけ
  if(lv!=="light"){ const nx=Math.sin(r.ry), nz=Math.cos(r.ry), s=Math.sign(nx*fx+nz*fz)||1; dx=nx*s; dz=nz*s; }
  r.ax=new THREE.Vector3(dz,0,-dx); r.dx=dx; r.dz=dz; }
 if(lv==="light"){ r.state=1; r.thMax=Math.min(0.45,(r.thMax||0)+0.18+0.1*Math.random()); r.w=Math.max(r.w,1.2); r.fall=false; }
 else { r.state=2; r.fall=true; r.thMax=1.42+0.08*Math.random(); r.w=Math.max(r.w,0.8+v/(r.h+1)*0.5);
  for(const it of r.items) if(it) Collide.removeItem(it);   // 倒れた標識にはもう当たらない
  if(lv==="heavy"){ r.vx=fx*v*0.35; r.vz=fz*v*0.35; r.vy=Math.min(3,v*0.12); }
  this.burst("chips",r.x,r.y+0.3,r.z,fx,fz,v*0.5,6,[0x9a9fa2,0xb4b8bb]); }
 if(was===0||r.fall) this.live.push({t:"sign",r,age:0});
},
/* ---- 毎フレーム ---- */
update(view,dt){
 if(!view||!view.scene) return; this.init(view.scene);
 const q=new THREE.Quaternion();
 for(let i=this.live.length-1;i>=0;i--){ const L=this.live[i]; L.age+=dt; let done=false;
  if(L.t==="fly"){ const o=L.o; if(!L.grp.parent){ this.live.splice(i,1); continue; }
   L.vy-=9.8*dt; o.position.x+=L.vx*dt; o.position.y+=L.vy*dt; o.position.z+=L.vz*dt;
   q.setFromEuler(new THREE.Euler(L.wx*dt,L.wy*dt,L.wz*dt)); o.quaternion.multiply(q);
   if(o.position.y<L.gy){ o.position.y=L.gy; if(Math.abs(L.vy)>1.2){ L.vy*=-0.3; L.vx*=0.55; L.vz*=0.55; L.wx*=0.5; L.wy*=0.5; L.wz*=0.5; this.burst("dust",o.position.x,L.gy,o.position.z,0,0,0,2); }
    else { L.vy=0; L.vx*=Math.pow(0.02,dt); L.vz*=Math.pow(0.02,dt); L.wx*=Math.pow(0.01,dt); L.wy*=Math.pow(0.01,dt); L.wz*=Math.pow(0.01,dt);
     if(Math.hypot(L.vx,L.vz)<0.05){ // 寝かせる (長い向きを横に)
      const e=new THREE.Euler().setFromQuaternion(o.quaternion,"YXZ"); e.x=Math.PI/2*(Math.sign(e.x)||1); e.z=0; o.quaternion.slerp(new THREE.Quaternion().setFromEuler(e),Math.min(1,dt*4));
      if(L.age>6) done=true; } } }
   o.updateMatrix(); }
  else if(L.t==="sign"){ const r=L.r; if(!r.grp.parent){ this.live.splice(i,1); continue; }
   if(r.fall){ r.w+=(9.8/Math.max(1,r.h))*Math.sin(Math.max(0.05,r.th))*dt*1.4; }
   else { r.w+=(-(r.th-r.thMax)*30-r.w*5)*dt; }   // 曲がった柱: 傾きに落ち着く
   r.th+=r.w*dt;
   if(r.fall&&r.th>=r.thMax){ r.th=r.thMax; if(r.w>1.0){ r.w*=-0.22; this.burst("dust",r.pv.position.x+r.dx*r.h*0.8,r.y+0.05,r.pv.position.z+r.dz*r.h*0.8,0,0,0,6); } else { r.w=0; } }
   if(r.vx!=null){ const k=Math.pow(0.15,dt); r.pv.position.x+=r.vx*dt; r.pv.position.z+=r.vz*dt; r.vx*=k; r.vz*=k; }
   r.pv.quaternion.setFromAxisAngle(r.ax,r.th); r.pv.updateMatrix();
   if(L.age>(r.fall?5:2.5)&&Math.abs(r.w)<0.02) done=true; }
  if(done) this.live.splice(i,1);
 }
 if(this.P&&view.camera&&view.renderer){ const u=view.renderer.domElement.height/(2*Math.tan(view.camera.fov*Math.PI/360)); this.P.dust.material.uniforms.uScale.value=u; this.P.sparks.material.uniforms.uScale.value=u; }
 this.tickParts(dt);
},
/* ============ 粒: 破片 (箱)・土煙 (やわらかい点)・火花 (光る点) ============ */
init(scene){
 if(this.scene===scene&&this.P) return;
 this.dispose(); this.scene=scene;
 const lowQ=typeof GFX!=="undefined"&&GFX.key()==="low"; this.Q= lowQ? 0.4 : 1;
 // 破片
 const NC=220, cg=new THREE.BoxGeometry(1,1,1), cm=new THREE.MeshLambertMaterial({});
 const chips=new THREE.InstancedMesh(cg,cm,NC); chips.instanceMatrix.setUsage(THREE.DynamicDrawUsage); chips.count=0; chips.frustumCulled=false; chips.castShadow=false;
 chips.setColorAt(0,new THREE.Color(1,1,1)); scene.add(chips);
 // 土煙・火花 (点)
 const mkPts=(N,add)=>{ const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(N*3),3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("aCol",new THREE.BufferAttribute(new Float32Array(N*4),4).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("aSize",new THREE.BufferAttribute(new Float32Array(N),1).setUsage(THREE.DynamicDrawUsage));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,blending:add?THREE.AdditiveBlending:THREE.NormalBlending,
   uniforms:{uScale:{value:600}},
   vertexShader:`attribute vec4 aCol; attribute float aSize; uniform float uScale; varying vec4 vC;
    void main(){ vC=aCol; vec4 mv=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mv; gl_PointSize=aSize*uScale/max(0.5,-mv.z); }`,
   fragmentShader: add? `varying vec4 vC; void main(){ vec2 d=gl_PointCoord-0.5; float a=smoothstep(0.5,0.0,length(d)); gl_FragColor=vec4(vC.rgb*a*vC.a,1.0); }`
    : `varying vec4 vC; void main(){ vec2 d=gl_PointCoord-0.5; float r=length(d); float a=smoothstep(0.5,0.1,r); gl_FragColor=vec4(vC.rgb,vC.a*a); }`});
  const p=new THREE.Points(g,m); p.frustumCulled=false; p.renderOrder=2; g.setDrawRange(0,0); scene.add(p); return p; };
 const dust=mkPts(260,false), sparks=mkPts(200,true);
 this.P={chips,dust,sparks,C:[],D:[],S:[],NC,ND:260,NS:200};
},
dispose(){ if(this.P&&this.scene){ for(const k of ["chips","dust","sparks"]){ const o=this.P[k]; this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } } this.P=null; this.scene=null; this.live.length=0; },
clear(){ if(this.P){ this.P.C.length=this.P.D.length=this.P.S.length=0; } this.live.length=0; },
/* 粒を出す: 種類・場所・ぶつかった向き (fx,fz)・速さ v・数 */
burst(type,x,y,z,fx,fz,v,n,cols){
 const P=this.P; if(!P||!(n>0)) return; n=Math.max(1,Math.round(n*this.Q)); const R=Math.random;
 if(type==="chips"){ for(let i=0;i<n;i++){ if(P.C.length>=P.NC) P.C.shift();
  const sp=(0.25+0.5*R())*Math.min(v,20), a=(R()-0.5)*1.6, cx=fx*Math.cos(a)-fz*Math.sin(a), cz=fz*Math.cos(a)+fx*Math.sin(a);
  P.C.push({x,y,z,vx:cx*sp+(R()-0.5)*2,vy:1+R()*3+sp*0.2,vz:cz*sp+(R()-0.5)*2,s:0.02+0.06*R()*R(),f:0.15+0.5*R(),rx:R()*6,ry:R()*6,wr:(R()-0.5)*20,gy:y-0.45,age:0,life:5+4*R(),
   col:new THREE.Color(cols[Math.floor(R()*cols.length)]).convertSRGBToLinear()}); } }
 else if(type==="dust"){ for(let i=0;i<n;i++){ if(P.D.length>=P.ND) P.D.shift();
  const sp=0.3+R()*0.8+v*0.05; P.D.push({x:x+(R()-0.5)*0.6,y:y+R()*0.3,z:z+(R()-0.5)*0.6,vx:fx*v*0.08+(R()-0.5)*sp,vy:0.3+R()*0.6,vz:fz*v*0.08+(R()-0.5)*sp,age:0,life:2.5+2*R(),s0:0.5+R()*0.5,
   c:[0.42+0.08*R(),0.22+0.05*R(),0.12]}); } }
 else if(type==="sparks"){ for(let i=0;i<n;i++){ if(P.S.length>=P.NS) P.S.shift();
  const sp=2+R()*5+v*0.25, a=(R()-0.5)*2.2, cx=fx*Math.cos(a)-fz*Math.sin(a), cz=fz*Math.cos(a)+fx*Math.sin(a);
  P.S.push({x,y,z,vx:cx*sp,vy:1+R()*3,vz:cz*sp,age:0,life:0.25+0.45*R()}); } }
},
tickParts(dt){
 const P=this.P; if(!P) return;
 // 破片
 const M=new THREE.Matrix4(), Q=new THREE.Quaternion(), E=new THREE.Euler(), S=new THREE.Vector3(), T=new THREE.Vector3();
 let n=0;
 for(let i=P.C.length-1;i>=0;i--){ const c=P.C[i]; c.age+=dt; if(c.age>c.life){ P.C.splice(i,1); continue; } }
 for(const c of P.C){
  if(c.y>c.gy||c.vy>0){ c.vy-=9.8*dt; c.vx*=1-0.6*dt; c.vz*=1-0.6*dt; c.x+=c.vx*dt; c.y+=c.vy*dt; c.z+=c.vz*dt; c.rx+=c.wr*dt; c.ry+=c.wr*0.7*dt;
   if(c.y<c.gy){ c.y=c.gy; c.vy=Math.abs(c.vy)>1.5? -c.vy*0.25 : 0; c.vx*=0.4; c.vz*=0.4; c.wr*=0.3; } }
  const k=Math.min(1,(c.life-c.age)/0.8);
  T.set(c.x,c.y,c.z); E.set(c.rx,c.ry,0); Q.setFromEuler(E); S.set(c.s*k,c.s*c.f*k,c.s*0.8*k);
  M.compose(T,Q,S); P.chips.setMatrixAt(n,M); P.chips.setColorAt(n,c.col); n++; }
 P.chips.count=n; P.chips.instanceMatrix.needsUpdate=true; if(P.chips.instanceColor) P.chips.instanceColor.needsUpdate=true;
 // 土煙
 { const g=P.dust.geometry, pa=g.attributes.position.array, ca=g.attributes.aCol.array, sa=g.attributes.aSize.array; let m=0;
  for(let i=P.D.length-1;i>=0;i--){ const d=P.D[i]; d.age+=dt; if(d.age>d.life){ P.D.splice(i,1); continue; } }
  for(const d of P.D){ d.vx*=1-1.2*dt; d.vz*=1-1.2*dt; d.vy=d.vy*(1-1.5*dt)+0.15*dt; d.x+=d.vx*dt; d.y+=d.vy*dt; d.z+=d.vz*dt;
   const t=d.age/d.life; pa[m*3]=d.x; pa[m*3+1]=d.y; pa[m*3+2]=d.z;
   ca[m*4]=d.c[0]; ca[m*4+1]=d.c[1]; ca[m*4+2]=d.c[2]; ca[m*4+3]=0.32*Math.min(1,t*6)*(1-t)*(1-t); sa[m]=d.s0*(1+3*t); m++; }
  g.attributes.position.needsUpdate=g.attributes.aCol.needsUpdate=g.attributes.aSize.needsUpdate=true; g.setDrawRange(0,m); }
 // 火花
 { const g=P.sparks.geometry, pa=g.attributes.position.array, ca=g.attributes.aCol.array, sa=g.attributes.aSize.array; let m=0;
  for(let i=P.S.length-1;i>=0;i--){ const s=P.S[i]; s.age+=dt; if(s.age>s.life){ P.S.splice(i,1); continue; } }
  for(const s of P.S){ s.vy-=9.8*dt; s.x+=s.vx*dt; s.y+=s.vy*dt; s.z+=s.vz*dt; const t=s.age/s.life;
   pa[m*3]=s.x; pa[m*3+1]=s.y; pa[m*3+2]=s.z; ca[m*4]=1.0; ca[m*4+1]=0.62-0.3*t; ca[m*4+2]=0.22-0.15*t; ca[m*4+3]=(1-t)*1.6; sa[m]=0.05; m++; }
  g.attributes.position.needsUpdate=g.attributes.aCol.needsUpdate=g.attributes.aSize.needsUpdate=true; g.setDrawRange(0,m); }
},
};
