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
 if(it&&it.pr) this.hitPR(it,lv,fx,fz,car);
 else if(it&&it.kind==="wall"&&it.og&&hit.px!=null) this.bendRail(it,hit,lv,car);
 if(it&&it.m&&hit.px!=null){ if(it.kind==="vehicle") this.hitVehicle(it,hit,lv,car); else if(typeof Wildlife!=="undefined"&&Wildlife.knock) Wildlife.knock(it.m,fx,fz,car.v,lv); }
 this.shake=Math.max(this.shake||0, lv==="light"? 0.015 : lv==="damage"? 0.05 : 0.11);
 if(car.view&&lv!=="light"&&hit.px!=null) this.damageCar(car.view,hit,lv,car);
 if(car.view&&lv==="heavy"&&hit.nx!=null) this.startSlide(car.view,hit,car);
},
/* ============ 車体: へこみ・割れ ============
 当たった点 (hit.px,pz・高さは車体の中ほど) のまわりの外板の頂点を、当たった向きへ押し込む (端ほど浅く、少し波打つ)。
 形は車ごとに写してから変える (他の車・ゴーストと共有しない)。割れは表面に貼る絵 (キャノピーはガラスのひび、ほかは割れた板と剥げた塗装) */
damageCar(view,hit,lv,car){
 const g=view.car; if(!g) return; const shell=g.userData.shell||view.carBody; if(!shell) return;
 const heavy=lv==="heavy", f=Math.min(1,Math.max(0,(hit.vn-Collide.LIGHT)/(Collide.HEAVY-Collide.LIGHT)));
 const R= heavy? 0.55+0.25*Math.random() : 0.22+0.2*f, depth= heavy? 0.12+0.1*Math.random() : 0.025+0.05*f;
 g.updateMatrixWorld(true);
 const y=g.position.y+0.45, P=new THREE.Vector3(hit.px+g.position.x-car.x,y,hit.pz+g.position.z-car.z), D=new THREE.Vector3(hit.nx,0,hit.nz);   // D: 車の内側へ (n は障害物 → 車)。車の形は前のフレームの位置にあるので、そのずれを足す
 const sR= heavy? 0.32+0.2*Math.random() : (f>0.5? 0.08+0.08*f : 0);   // 砕けて外れる範囲 (大破は大きく、強めの破損は角が欠ける程度)
 // 割れ: 外から当たった点へ光線を飛ばし、当たった面に貼る (砕ける前の面で測る)
 let hits=[]; const O=P.clone().addScaledVector(D,-1.5), C=g.position.clone(); C.y+=0.35;
 for(const T of [P.clone().addScaledVector(D,1.5),P.clone().addScaledVector(D,1.5).setY(P.y-0.18),P.clone().addScaledVector(D,1.5).setY(P.y+0.15),P.clone().addScaledVector(D,1.5).setY(P.y-0.32),C]){   // 当たらなければ高さ・向きを変えて
  const dr=T.clone().sub(O).normalize(), rc=new THREE.Raycaster(O,dr,0,4); hits=rc.intersectObject(shell,true).filter(h=>!h.object.userData.crashDecal&&h.face); if(hits.length) break; }
 let crack=null;
 if(hits.length){ const h=hits[0], cp=g.userData.canopy, glass=!!(cp&&(h.object===cp||(cp.getObjectById&&cp.getObjectById(h.object.id))));
  if(this._dbg) console.error("[crash] decal on",h.object.name||h.object.type,"glass",glass,"mat",h.object.material&&(h.object.material.name||h.object.material.type));
  const nw=h.face.normal.clone().transformDirection(h.object.matrixWorld), sz=(heavy?1.6:1.1)*R*(glass?1.3:1);
  const o=new THREE.Object3D(); o.position.copy(h.point); o.lookAt(h.point.clone().add(nw)); o.rotateZ(Math.random()*6.28); o.updateMatrixWorld(true);
  crack={c:h.point.clone(),q:o.quaternion.clone(),sz,glass}; }
 if(sR>0) this.shatter(view,g,shell,P,sR,car,heavy);
 const moved=this.dent(shell,P,D,R,depth);
 if(crack){ const dm=this.patch(g,shell,crack.c,crack.q,crack.sz,this.crackMat(crack.glass));   // 割れの絵も車体の面に沿って貼る (はみ出さない)
  if(dm){ const gi=g.getWorldQuaternion(new THREE.Quaternion()).invert(); dm.userData.cL=crack.c.clone().applyMatrix4(new THREE.Matrix4().copy(g.matrixWorld).invert()); dm.userData.qL=gi.multiply(crack.q); dm.userData.sz=crack.sz; dm.userData.sR=sR;
   g.add(dm); (g.userData.decals||(g.userData.decals=[])).push(dm); } }
 if(heavy) this.burst("chips",hit.px,y,hit.pz,-hit.nx,-hit.nz,Math.max(3,car.v*0.3),4,[0x0d1b2e,0xf3f4f6,0xf97316]);   // 大きめの外板の欠片
 if(this._dbg) console.error("[crash] dent meshes",moved,"decal",hits.length,"patch",!!crack);
},
/* へこませる: root の下の形の、点 P (世界) から R 以内の頂点を向き D へ押す (端ほど浅く、少し波打つ)。形は初めに写す (共有しない)。戻り値: 変えた形の数 */
dent(root,P,D,R,depth){
 const loc=new THREE.Vector3(), dir=new THREE.Vector3(), inv=new THREE.Matrix4(), sc=new THREE.Vector3(), v=new THREE.Vector3(), n=new THREE.Vector3(); let moved=0;
 root.updateMatrixWorld(true);
 root.traverse(m=>{ if(!m.isMesh||!m.geometry||!m.geometry.attributes.position||m.userData.crashDecal||m.userData.hazard) return;
  const geo=m.geometry; if(geo.boundingSphere==null) geo.computeBoundingSphere();
  inv.copy(m.matrixWorld).invert(); loc.copy(P).applyMatrix4(inv); m.getWorldScale(sc); const s=(Math.abs(sc.x)+Math.abs(sc.y)+Math.abs(sc.z))/3||1, Rl=R/s, dl=depth/s;
  const bs=geo.boundingSphere; if(bs&&bs.center.distanceTo(loc)>bs.radius+Rl) return;
  dir.copy(D).transformDirection(inv);
  this.own(m);
  const pa=m.geometry.attributes.position, na=m.geometry.attributes.normal; let hitAny=false;
  for(let i=0;i<pa.count;i++){ v.fromBufferAttribute(pa,i); const d2=v.distanceToSquared(loc); if(d2>Rl*Rl) continue;
   const t=1-d2/(Rl*Rl), w=t*t, k=dl*w*(0.7+0.3*Math.sin(v.x*37+v.y*23+v.z*29));
   pa.setXYZ(i,v.x+dir.x*k,v.y+dir.y*k,v.z+dir.z*k); hitAny=true;
   if(na){ n.fromBufferAttribute(na,i); n.x+=Math.sin(v.y*61+v.z*17)*0.6*w; n.y+=Math.sin(v.x*53+v.z*11)*0.6*w; n.z+=Math.sin(v.x*41+v.y*19)*0.6*w; n.normalize(); na.setXYZ(i,n.x,n.y,n.z); } }
  if(hitAny){ pa.needsUpdate=true; if(na) na.needsUpdate=true; m.geometry.computeBoundingSphere(); moved++; } });
 return moved;
},
/* 形を自分用に写す (元の頂点も覚えておく: 修理で戻す) */
own(m){ if(m.userData._dentOwn) return; const g=m.geometry.clone(); m.geometry=g; m.userData._dentOwn=true;
 m.userData._orig={p:g.attributes.position.array.slice(),n:g.attributes.normal?g.attributes.normal.array.slice():null,i:g.index?g.index.array.slice():null}; },
crackMat(glass){ const k=glass?"g":"b"; this._cm=this._cm||{}; if(this._cm[k]) return this._cm[k];
 const N=256, cv=document.createElement("canvas"); cv.width=cv.height=N; const c=cv.getContext("2d"), R=Math.random, C=N/2;
 if(glass){   // ガラス (キャノピー): 中心から放射状のひびと、ぐるりと回るひび
  const col="rgba(235,245,255,0.9)";
  for(let i=0;i<14;i++){ let a=i/14*6.28+R()*0.4, x=C, y=C; c.strokeStyle=col; c.beginPath(); c.moveTo(x,y);
   for(let j=0;j<7;j++){ const l=8+R()*14; a+=(R()-0.5)*0.6; x+=Math.cos(a)*l; y+=Math.sin(a)*l; c.lineTo(x,y); } c.lineWidth=1.6; c.stroke(); }
  for(const r of [0.18,0.33,0.48]){ c.beginPath(); for(let a=0;a<6.3;a+=0.35){ const rr=C*r*(0.85+0.3*R()); a===0? c.moveTo(C+rr,C) : c.lineTo(C+Math.cos(a)*rr,C+Math.sin(a)*rr); } c.closePath(); c.lineWidth=1.2; c.strokeStyle=col; c.stroke(); } }
 else {   // 外板 (カーボン・塗装): 擦り傷、白く剥げた繊維の塊、ぎざぎざに枝分かれする割れ
  for(let i=0;i<26;i++){ const y=C+(R()-0.5)*N*0.5, x0=C+(R()-0.5)*N*0.5, l=20+R()*70; c.strokeStyle=`rgba(225,225,220,${0.12+0.25*R()})`; c.lineWidth=0.6+R()*1.6; c.beginPath(); c.moveTo(x0-l/2,y); c.lineTo(x0+l/2,y+(R()-0.5)*6); c.stroke(); }
  for(let i=0;i<7;i++){ const x=C+(R()-0.5)*N*0.28, y=C+(R()-0.5)*N*0.2, rx=8+R()*22, ry=5+R()*12; const g=c.createRadialGradient(x,y,1,x,y,rx);
   g.addColorStop(0,"rgba(238,236,228,0.85)"); g.addColorStop(0.6,"rgba(220,218,210,0.45)"); g.addColorStop(1,"rgba(220,218,210,0)"); c.fillStyle=g; c.beginPath(); c.ellipse(x,y,rx,ry,R()*3,0,7); c.fill(); }
  const crack=(x,y,a,w,d)=>{ c.strokeStyle="rgba(8,8,10,0.92)"; c.lineWidth=w; c.beginPath(); c.moveTo(x,y); const n=3+Math.floor(R()*4);
   for(let j=0;j<n;j++){ const l=5+R()*12; a+=(R()-0.5)*1.0; x+=Math.cos(a)*l; y+=Math.sin(a)*l; c.lineTo(x,y); if(d<3&&R()<0.35){ c.stroke(); crack(x,y,a+(R()-0.5)*1.6,w*0.6,d+1); c.beginPath(); c.moveTo(x,y); } } c.stroke(); };
  for(let i=0;i<6;i++) crack(C+(R()-0.5)*14,C+(R()-0.5)*10,R()*6.28,2.4,0); }
 if(glass){ c.fillStyle="rgba(255,255,255,0.55)"; c.beginPath(); c.arc(C,C,7,0,7); c.fill(); }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
 return this._cm[k]=new THREE.MeshLambertMaterial({map:t,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-4,polygonOffsetUnits:-4}); },   // 日の当たり方は車体と同じ
/* ============ 砕ける: 当たった所の外板を小さな破片に割って外し、飛ばす ============
 当たった点から sR 以内 (縁はでこぼこ) の三角形を外板から消し (中の骨組み・操縦席が見える)、
 18 cm 角ほどの升ごとにまとめて 1 枚の破片にする。破片は車の勢いの向きへ飛び、地面で跳ねて止まり、そのまま残る */
shatter(view,g,shell,P,sR,car,heavy){
 const fx=Math.sin(car.h), fz=-Math.cos(car.h), CELL= heavy? 0.17 : 0.09, cells=new Map(), cp=g.userData.canopy;
 const hsh=(a,b,c)=>{ const t=Math.sin(a*127.1+b*311.7+c*74.7)*43758.5453; return t-Math.floor(t); };
 const a=new THREE.Vector3(), b=new THREE.Vector3(), c=new THREE.Vector3(), ct=new THREE.Vector3(), na=new THREE.Vector3(), nb=new THREE.Vector3(), nc=new THREE.Vector3(), nmat=new THREE.Matrix3(), inv=new THREE.Matrix4(), loc=new THREE.Vector3();
 shell.traverse(m=>{ if(!m.isMesh||!m.geometry||!m.geometry.attributes.position||m.userData.crashDecal) return;
  let geo=m.geometry; if(geo.boundingSphere==null) geo.computeBoundingSphere();
  inv.copy(m.matrixWorld).invert(); loc.copy(P).applyMatrix4(inv); const sc=m.getWorldScale(new THREE.Vector3()), s=(Math.abs(sc.x)+Math.abs(sc.y)+Math.abs(sc.z))/3||1;
  if(geo.boundingSphere&&geo.boundingSphere.center.distanceTo(loc)>geo.boundingSphere.radius+sR*1.4/s) return;
  this.own(m); geo=m.geometry;
  const pa=geo.attributes.position, nrm=geo.attributes.normal, uv=geo.attributes.uv, col=geo.attributes.color, ix=geo.index, nT=(ix?ix.count:pa.count)/3;
  const glass= m===cp || (Array.isArray(m.material)? m.material.some(q=>q&&q.userData&&q.userData.canopyMask!=null) : !!(m.material&&m.material.userData&&m.material.userData.canopyMask!=null));
  const mats=Array.isArray(m.material)? m.material : null; nmat.getNormalMatrix(m.matrixWorld); let ch=false;
  for(let t=0;t<nT;t++){ const i0=ix?ix.getX(t*3):t*3, i1=ix?ix.getX(t*3+1):t*3+1, i2=ix?ix.getX(t*3+2):t*3+2; if(i0===i1&&i1===i2) continue;
   a.fromBufferAttribute(pa,i0); b.fromBufferAttribute(pa,i1); c.fromBufferAttribute(pa,i2); ct.copy(a).add(b).add(c).multiplyScalar(1/3).applyMatrix4(m.matrixWorld);
   const d=ct.distanceTo(P); if(d>sR*1.4) continue;
   const kx=Math.floor(ct.x/CELL), ky=Math.floor(ct.y/CELL), kz=Math.floor(ct.z/CELL);
   if(d>sR*(0.7+0.7*hsh(kx,ky,kz))) continue;   // 縁をでこぼこに (升ごとに届く距離を変える)
   let mi=0; if(mats&&geo.groups.length){ for(const gr of geo.groups) if(t*3>=gr.start&&t*3<gr.start+gr.count){ mi=gr.materialIndex; break; } }
   const key=kx+","+ky+","+kz+"|"+m.id+"|"+mi; let F=cells.get(key);
   if(!F){ F={p:[],n:[],uv:uv?[]:null,c:col?[]:null,mat:glass? this.glassMat() : (mats? mats[mi] : m.material)}; cells.set(key,F); }
   for(const [i,v] of [[i0,a],[i1,b],[i2,c]]){ const w=v.clone().applyMatrix4(m.matrixWorld); F.p.push(w.x,w.y,w.z);
    const nn=nrm? na.fromBufferAttribute(nrm,i).applyMatrix3(nmat).normalize() : na.set(0,1,0); F.n.push(nn.x,nn.y,nn.z);
    if(F.uv) F.uv.push(uv.getX(i),uv.getY(i)); if(F.c) F.c.push(col.getX(i),col.getY(i),col.getZ(i)); }
   if(ix){ ix.setX(t*3+1,i0); ix.setX(t*3+2,i0); } else { pa.setXYZ(i1,a.x,a.y,a.z); pa.setXYZ(i2,a.x,a.y,a.z); (m.userData._holes||(m.userData._holes=new Set())).add(t); }   // 外板から消す (潰す)
   ch=true; }
  if(ch){ if(ix) ix.needsUpdate=true; pa.needsUpdate=true; } });
 // 破片を作って飛ばす (多すぎるときは大きい順)
 const list=[...cells.values()].sort((p,q)=>q.p.length-p.p.length).slice(0,heavy?48:8), gy=g.position.y+0.03, v0=car.v||0;
 for(const F of list){ const n=F.p.length/3; let cx=0,cy=0,cz=0; for(let i=0;i<n;i++){ cx+=F.p[i*3]; cy+=F.p[i*3+1]; cz+=F.p[i*3+2]; } cx/=n; cy/=n; cz/=n;
  for(let i=0;i<n;i++){ F.p[i*3]-=cx; F.p[i*3+1]-=cy; F.p[i*3+2]-=cz; }
  const geo=new THREE.BufferGeometry(); geo.setAttribute("position",new THREE.Float32BufferAttribute(F.p,3)); geo.setAttribute("normal",new THREE.Float32BufferAttribute(F.n,3));
  if(F.uv) geo.setAttribute("uv",new THREE.Float32BufferAttribute(F.uv,2)); if(F.c) geo.setAttribute("color",new THREE.Float32BufferAttribute(F.c,3)); geo.computeBoundingSphere();
  const mesh=new THREE.Mesh(geo,this.dsMat(F.mat)); mesh.castShadow=true; mesh.position.set(cx,cy,cz); view.scene.add(mesh);
  let ox=cx-P.x, oz=cz-P.z; const ol=Math.hypot(ox,oz)||1; ox/=ol; oz/=ol; const R=Math.random, sp=v0*(heavy? 0.25+0.45*R() : 0.05+0.1*R());
  this.frags.push({o:mesh,vx:fx*sp+ox*(0.5+1.5*R()),vy:(heavy?1.2:0.3)+R()*(heavy?3:1),vz:fz*sp+oz*(0.5+1.5*R()),wx:(R()-0.5)*16,wy:(R()-0.5)*10,wz:(R()-0.5)*16,gy:gy+0.01+0.01*R(),rest:false,age:0}); }
 while(this.frags.length>160){ const o=this.frags.shift().o; if(o.parent) o.parent.remove(o); o.geometry.dispose(); }
 if(this._dbg) console.error("[crash] shatter tris->frags",cells.size,list.length);
},
frags:[],
dsMat(m){ if(!m||m.side===THREE.DoubleSide) return m; const M=this._ds||(this._ds=new Map()); let d=M.get(m); if(!d){ d=m.clone(); d.side=THREE.DoubleSide; M.set(m,d); } return d; },   // 破片は裏も描く (回って裏返っても消えない)
glassMat(){ return this._gm||(this._gm=new THREE.MeshPhongMaterial({color:0x0a1015,shininess:200,specular:0x99ccff,side:THREE.DoubleSide})); },
tickFrags(dt){ const q=new THREE.Quaternion(), e=new THREE.Euler();
 for(const F of this.frags){ if(F.rest) continue; F.age+=dt; const o=F.o;
  F.vy-=9.8*dt; o.position.x+=F.vx*dt; o.position.y+=F.vy*dt; o.position.z+=F.vz*dt;
  e.set(F.wx*dt,F.wy*dt,F.wz*dt); q.setFromEuler(e); o.quaternion.multiply(q);
  if(o.position.y<F.gy){ o.position.y=F.gy;
   if(Math.abs(F.vy)>1.0){ F.vy*=-0.25; F.vx*=0.5; F.vz*=0.5; F.wx*=0.5; F.wy*=0.5; F.wz*=0.5; }
   else { F.vy=0; const k=Math.pow(0.03,dt); F.vx*=k; F.vz*=k; F.wx*=k*k; F.wy*=k; F.wz*=k*k;
    if(Math.hypot(F.vx,F.vz)<0.03&&F.age>1.5) F.rest=true; } } }
},
/* 車の傷を消す (新しい車・やり直し) */
resetCar(view){ const g=view&&view.car; if(!g) return; for(const d of g.userData.decals||[]){ if(d.parent) d.parent.remove(d); d.geometry.dispose(); } g.userData.decals=[]; },
/* ============ 大破: 弾かれて回り、滑って止まる ============
 ぶつかる前の速度を、壁の向きの成分は残し (摩擦で減る)、壁に向かう成分は少し跳ね返す。当たった点のずれで回転が付く */
startSlide(view,hit,car){
 const fx=Math.sin(car.h), fz=-Math.cos(car.h), Vx=fx*car.v, Vz=fz*car.v, vn=Vx*hit.nx+Vz*hit.nz;
 if(vn>=0) return; const e=0.15, jx=-(1+e)*vn*hit.nx, jz=-(1+e)*vn*hit.nz;
 const rx=hit.px-car.x, rz=hit.pz-car.z, ty=rz*jx-rx*jz, wy=Math.max(-3,Math.min(3,ty/2.0*0.8));
 this.slide={vx:(Vx+jx)*0.6,vz:(Vz+jz)*0.6,dh:-wy,t:0};
},
slideStep(view,dt){ const S=this.slide; if(!S) return; S.t+=dt;
 view.cx+=S.vx*dt; view.cz+=S.vz*dt; view.ch+=S.dh*dt;
 const sp=Math.hypot(S.vx,S.vz), dec=Math.min(sp,6*dt); if(sp>1e-4){ S.vx-=S.vx/sp*dec; S.vz-=S.vz/sp*dec; }
 S.dh*=Math.pow(0.25,dt);
 if(sp>2&&Math.random()<dt*20&&view.car) this.burst("dust",view.cx,view.car.position.y,view.cz,0,0,0,1);
 if((sp<0.05&&Math.abs(S.dh)<0.03)||S.t>6) this.slide=null; },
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
/* ============ 沿道の木・アリ塚・岩 ============
 まとめた形 (タイル) から、その場所の三角形だけ抜き出して動かす (木) / その場で頂点を動かす (アリ塚)。当たり判定はそのまま */
TREES:{tree:3.2,ghost:3.2,redgum:4,mango:3.6,palm:3,pandanus:2,desertoak:1.6,mulga:2.3},
THIN:{desertoak:1,mulga:1,pandanus:1},
mats(names){ return names.map(n=>{ try{ return SceneMats.get(n).mat; }catch(e){ return null; } }).filter(Boolean); },
/* 抜き出す (場所で): grp の下で材質が mats の形から、水平に (x,z) から R 以内の三角形を新しい形へ写し、元は潰す */
grab(grp,x,z,R,mats){
 const out=new Map(), a=new THREE.Vector3(), inv=new THREE.Matrix4(), w=new THREE.Vector3();
 grp.traverse(m=>{ if(!m.isMesh||!mats.includes(m.material)||m.userData.crashPiece) return; const geo=m.geometry, ix=geo.index, pa=geo.attributes.position; if(!pa) return;
  if(geo.boundingSphere==null) geo.computeBoundingSphere(); const bs=geo.boundingSphere; w.copy(bs.center).applyMatrix4(m.matrixWorld);
  if(Math.hypot(w.x-x,w.z-z)>bs.radius+R) return;
  const names=Object.keys(geo.attributes), nT=(ix?ix.count:pa.count)/3; let F=null, ch=false;
  for(let t=0;t<nT;t++){ const i0=ix?ix.getX(t*3):t*3, i1=ix?ix.getX(t*3+1):t*3+1, i2=ix?ix.getX(t*3+2):t*3+2; if(i0===i1&&i1===i2) continue;
   a.set(0,0,0); for(const i of [i0,i1,i2]){ w.fromBufferAttribute(pa,i).applyMatrix4(m.matrixWorld); a.add(w); } a.multiplyScalar(1/3);
   if((a.x-x)*(a.x-x)+(a.z-z)*(a.z-z)>R*R) continue;
   if(!F){ F={}; for(const k of names) F[k]=[]; out.set(m,F); }
   for(const i of [i0,i1,i2]) for(const k of names){ const at=geo.attributes[k]; for(let c=0;c<at.itemSize;c++) F[k].push(at.array[i*at.itemSize+c]); }
   if(ix){ ix.setX(t*3+1,i0); ix.setX(t*3+2,i0); } else { const px=pa.getX(i0),py=pa.getY(i0),pz=pa.getZ(i0); pa.setXYZ(i1,px,py,pz); pa.setXYZ(i2,px,py,pz); }
   ch=true; }
  if(ch){ if(ix) ix.needsUpdate=true; else pa.needsUpdate=true; } });
 const res=[];
 for(const [m,F] of out){ const g=new THREE.BufferGeometry(); for(const k in F) g.setAttribute(k,new THREE.Float32BufferAttribute(F[k],m.geometry.attributes[k].itemSize)); g.computeBoundingSphere();
  const o=new THREE.Mesh(g,m.material); o.castShadow=m.castShadow; o.receiveShadow=m.receiveShadow; o.userData.crashPiece=true; o.matrixAutoUpdate=false; o.matrix.copy(m.matrixWorld); o.matrixWorldNeedsUpdate=true; res.push(o); }
 return res;
},
hitPR(it,lv,fx,fz,car){
 const k=it.pr, sc=it.sc||1, y=it.y!=null? it.y : (car.y||0), grp=it.og;
 if(this.TREES[k]){
  let T=it._tree;
  if(!T&&grp&&grp.parent){ const ms=this.grab(grp,it.x,it.z,this.TREES[k]*Math.max(0.6,sc),this.mats(["bark","veg","leafc","bushc"]));
   const pv=new THREE.Group(); pv.position.set(it.x,y,it.z); grp.add(pv); pv.updateMatrixWorld(true);
   for(const o of ms){ o.matrixAutoUpdate=true; o.matrix.decompose(o.position,o.quaternion,o.scale); pv.attach(o); }
   T=it._tree={pv,th:0,w:0,lean:0,ax:new THREE.Vector3(fz,0,-fx)}; }
  if(T){ const thin=!!this.THIN[k];
   T.ax.set(fz,0,-fx);   // 押された向きへ傾く (軸は進行方向と直角)
   const lean= lv==="heavy"? (thin? 0.5+0.2*Math.random() : 0.12+0.08*Math.random()) : lv==="damage"? (thin? 0.18+0.1*Math.random() : 0.03+0.03*Math.random()) : 0;
   T.lean=Math.min(thin?0.75:0.25,Math.max(T.lean,T.lean*0.5+lean)); T.w+=lv==="heavy"? 0.9 : lv==="damage"? 0.45 : 0.18; T.age=0;
   if(!this.live.includes(T)){ T.t="tree"; this.live.push(T); } }
  const H=Math.min(9,5*sc), nL= lv==="heavy"? 36 : lv==="damage"? 20 : 8;
  this._leafGy=y; this.burst("leaves",it.x,y+H*0.7,it.z,fx,fz,0,nL,[0x5f6d42,0x6f7a45,0x8a8a52,0x9a7b4a,0x4f5c38]);
  if(lv!=="light") this.burst("chips",it.x,y+0.6,it.z,-fx,-fz,car.v*0.3,5,[0x6b6156,0x8d867a,0xc9bfae]);   // 剥げた樹皮
 }
 else if(k==="termite"){
  const kk= lv==="heavy"? 0.5 : lv==="damage"? 0.75 : 0.95, col=[0xa2552d,0x8d4a28,0xb86a3c,0x7a3d22];
  if(kk<0.95&&grp&&!it._mound){ it._mound=true; this.crumble(grp,it.x,it.z,y,1.5*Math.max(0.6,sc),kk,fx,fz); }
  this.burst("chips",it.x,y+(lv==="heavy"?1.4:0.8),it.z,fx,fz,car.v*0.35,lv==="heavy"?26:lv==="damage"?14:5,col,2.2);   // 土の塊 (大きめ)
  this.burst("dust",it.x,y+0.4,it.z,fx,fz,car.v*0.5,lv==="heavy"?26:lv==="damage"?14:5);
 }
 else if(k==="rock"){
  this.burst("chips",it.x,y+0.3,it.z,fx,fz,car.v*0.3,lv==="light"?3:10,[0x8b4426,0x7a5a48,0x9a8a7a,0x5e4a3e],1.4);
  this.burst("dust",it.x,y+0.2,it.z,fx,fz,car.v*0.3,lv==="light"?3:8);
 }
},
/* アリ塚が崩れる: 上の方ほど低くし、進む向きへ少し倒す */
crumble(grp,x,z,y0,R,kk,fx,fz){
 const mats=this.mats(["mound"]), v=new THREE.Vector3(), inv=new THREE.Matrix4(), w=new THREE.Vector3();
 grp.traverse(m=>{ if(!m.isMesh||!mats.includes(m.material)) return; const geo=m.geometry, pa=geo.attributes.position;
  if(geo.boundingSphere==null) geo.computeBoundingSphere(); w.copy(geo.boundingSphere.center).applyMatrix4(m.matrixWorld); if(Math.hypot(w.x-x,w.z-z)>geo.boundingSphere.radius+R) return;
  inv.copy(m.matrixWorld).invert(); let ch=false;
  for(let i=0;i<pa.count;i++){ w.fromBufferAttribute(pa,i).applyMatrix4(m.matrixWorld); const d=Math.hypot(w.x-x,w.z-z); if(d>R) continue;
   const h=Math.max(0,w.y-y0), e=1-d/R, k=1-(1-kk)*Math.min(1,e*1.6), jit=Math.sin(w.x*13.1+w.z*7.7+w.y*5.3)*0.08*h*(1-k);
   w.y=y0+h*k+jit; w.x+=fx*h*(1-k)*0.35; w.z+=fz*h*(1-k)*0.35;
   v.copy(w).applyMatrix4(inv); pa.setXYZ(i,v.x,v.y,v.z); ch=true; }
  if(ch){ pa.needsUpdate=true; geo.computeBoundingSphere(); } });
},
/* 欄干 (橋の手すり): 当たった所を外へ曲げる (その場で頂点を動かす) */
bendRail(it,hit,lv,car){
 const grp=it.og; if(!grp||!grp.parent) return; const mats=this.mats(["solid"]), R= lv==="heavy"? 2.2 : lv==="damage"? 1.4 : 0.8, dp= lv==="heavy"? 0.28 : lv==="damage"? 0.1 : 0.03;
 const x=hit.px, z=hit.pz, w=new THREE.Vector3(), inv=new THREE.Matrix4(), v=new THREE.Vector3(), yc=car.y||0;
 grp.traverse(m=>{ if(!m.isMesh||!mats.includes(m.material)) return; const geo=m.geometry, pa=geo.attributes.position;
  if(geo.boundingSphere==null) geo.computeBoundingSphere(); w.copy(geo.boundingSphere.center).applyMatrix4(m.matrixWorld); if(Math.hypot(w.x-x,w.z-z)>geo.boundingSphere.radius+R) return;
  inv.copy(m.matrixWorld).invert(); let ch=false;
  for(let i=0;i<pa.count;i++){ w.fromBufferAttribute(pa,i).applyMatrix4(m.matrixWorld); if(w.y>yc+1.4||w.y<yc-0.3) continue; const d=Math.hypot(w.x-x,w.z-z); if(d>R) continue;
   const e=1-d/R, k=dp*e*e*(3-2*e)*(0.6+0.4*Math.min(1,(w.y-yc+0.3)/1.2));   // 上ほど大きく曲がる
   w.x-=hit.nx*k; w.z-=hit.nz*k; v.copy(w).applyMatrix4(inv); pa.setXYZ(i,v.x,v.y,v.z); ch=true; }
  if(ch){ pa.needsUpdate=true; geo.computeBoundingSphere(); } });
 if(lv!=="light") this.burst("chips",x,yc+0.6,z,-hit.nx,-hit.nz,2,6,[0xc8c6be,0xdedcd4,0x9a9890]);
},
/* ============ 一般車・伴走車: へこみとハザード ============ */
hitVehicle(it,hit,lv,car){
 const m=it.m; if(!m||!m.parent) return;
 const heavy=lv==="heavy", P=new THREE.Vector3(hit.px,m.position.y+0.6,hit.pz), D=new THREE.Vector3(-hit.nx,0,-hit.nz);   // D: 相手の内側へ
 if(lv!=="light") this.dent(m,P,D,heavy?0.6:0.35,heavy?0.15:0.06);
 if(m.userData.hz) { m.userData.hz.t=0; return; }
 const q=m.position.clone(), r=m.rotation.clone(); m.position.set(0,0,0); m.rotation.set(0,0,0); m.updateMatrixWorld(true);
 const b=new THREE.Box3().setFromObject(m); m.position.copy(q); m.rotation.copy(r); m.updateMatrixWorld(true);
 const mat=this._hzM||(this._hzM=new THREE.MeshBasicMaterial({color:0xffa230})), geo=this._hzG||(this._hzG=new THREE.SphereGeometry(0.07,8,6)), lamps=[];
 const y=b.min.y+(b.max.y-b.min.y)*0.42, sx=new THREE.Vector3(); m.getWorldScale(sx);
 for(const x of [b.min.x+0.12,b.max.x-0.12]) for(const z of [b.min.z+0.04,b.max.z-0.04]){ const o=new THREE.Mesh(geo,mat); o.userData.hazard=true; o.position.set(x/sx.x,y/sx.y,z/sx.z); o.scale.set(1/sx.x,1/sx.y,1/sx.z); m.add(o); lamps.push(o); }
 const H=m.userData.hz={m,lamps,t:0}; this.hz.push(H);
},
hz:[],
/* ============ 応急修理: へこみを半分戻し、割れの上に銀色のテープ ============ */
repair(view){ const g=view&&view.car; if(!g) return; const shell=g.userData.shell||view.carBody;
 if(shell) shell.traverse(m=>{ const o=m.userData&&m.userData._orig; if(!o||!m.geometry) return; const pa=m.geometry.attributes.position, na=m.geometry.attributes.normal, A=pa.array, H=m.userData._holes;
  for(let i=0;i<A.length;i++){ if(H&&H.has(Math.floor(i/9))) continue; A[i]=(A[i]+o.p[i])/2; }
  if(na&&o.n){ const N=na.array; for(let i=0;i<N.length;i++) N[i]=(N[i]+o.n[i])/2; na.needsUpdate=true; } pa.needsUpdate=true; m.geometry.computeBoundingSphere(); });
 g.updateMatrixWorld(true);
 for(const d of [...(g.userData.decals||[])]){ if(d.userData.taped||!d.userData.cL) continue; d.userData.taped=true; const F=this.decalFrame(g,d);
  const t=this.patch(g,shell,F.c,F.q,Math.max(d.userData.sz*0.65,(d.userData.sR||0)*2.8),this.tapeMat()); if(t){ t.userData.taped=true; g.add(t); g.userData.decals.push(t); } }
},
/* テープ: 割れの絵の場所の車体の三角形を写して貼る (曲面に沿う・はみ出さない)。砕けた穴は元の形の三角形でふさぐ */
patch(g,shell,c,q,S,mat){ if(!shell) return null; g.updateMatrixWorld(true);
 const tx=new THREE.Vector3(1,0,0).applyQuaternion(q), ty=new THREE.Vector3(0,1,0).applyQuaternion(q), nz=new THREE.Vector3(0,0,1).applyQuaternion(q);
 const R=S*0.75, P=[], UV=[], N=[], a=new THREE.Vector3(), b=new THREE.Vector3(), e=new THREE.Vector3(), tn=new THREE.Vector3(), w=new THREE.Vector3(), inv=new THREE.Matrix4().copy(g.matrixWorld).invert();
 shell.traverse(m=>{ if(!m.isMesh||!m.geometry||m.userData.crashDecal||m.userData.hazard) return; const geo=m.geometry, pa=geo.attributes.position, o=m.userData._orig, H=m.userData._holes;
  if(geo.boundingSphere==null) geo.computeBoundingSphere(); w.copy(geo.boundingSphere.center).applyMatrix4(m.matrixWorld); if(w.distanceTo(c)>geo.boundingSphere.radius*m.getWorldScale(e).length()+R) return;
  const ix= o&&o.i? o.i : geo.index&&geo.index.array, nT=(ix?ix.length:pa.count)/3;
  const V=(k,t,out)=>{ if(!ix&&H&&H.has(t)&&o) out.set(o.p[k*3],o.p[k*3+1],o.p[k*3+2]); else out.fromBufferAttribute(pa,k); return out.applyMatrix4(m.matrixWorld); };
  for(let t=0;t<nT;t++){ const k0=ix?ix[t*3]:t*3, k1=ix?ix[t*3+1]:t*3+1, k2=ix?ix[t*3+2]:t*3+2; if(k0===k1&&k1===k2) continue;
   const A=V(k0,t,new THREE.Vector3()), B=V(k1,t,new THREE.Vector3()), C=V(k2,t,new THREE.Vector3());
   if(A.distanceTo(c)>R&&B.distanceTo(c)>R&&C.distanceTo(c)>R) continue;
   tn.copy(B).sub(A).cross(e.copy(C).sub(A)); const l=tn.length(); if(l<1e-9) continue; tn.multiplyScalar(1/l); const f=tn.dot(nz); if(Math.abs(f)<0.35) continue; if(f<0) tn.negate();   // 絵の向きと同じ側の面だけ
   for(const X of (f<0? [A,C,B] : [A,B,C])){ const u=X.clone().sub(c); UV.push(u.dot(tx)/S+0.5,u.dot(ty)/S+0.5); X.addScaledVector(tn,0.003).applyMatrix4(inv); P.push(X.x,X.y,X.z); N.push(tn.x,tn.y,tn.z); } } });
 if(!P.length) return null;
 const geo=new THREE.BufferGeometry(); geo.setAttribute("position",new THREE.Float32BufferAttribute(P,3)); geo.setAttribute("uv",new THREE.Float32BufferAttribute(UV,2));
 const nl=new THREE.Matrix3().getNormalMatrix(inv), NN=new THREE.Vector3(); for(let i=0;i<N.length;i+=3){ NN.set(N[i],N[i+1],N[i+2]).applyMatrix3(nl).normalize(); N[i]=NN.x; N[i+1]=NN.y; N[i+2]=NN.z; }
 geo.setAttribute("normal",new THREE.Float32BufferAttribute(N,3)); geo.computeBoundingSphere();
 const t=new THREE.Mesh(geo,mat); t.userData.crashDecal=true; return t; },
/* 絵の中心・向き (車に対して) を世界へ */
decalFrame(g,d){ const c=d.userData.cL.clone().applyMatrix4(g.matrixWorld), q=g.getWorldQuaternion(new THREE.Quaternion()).multiply(d.userData.qL); return {c,q}; },
tapeMat(){ if(this._tm) return this._tm;
 const N=256, cv=document.createElement("canvas"); cv.width=cv.height=N; const c=cv.getContext("2d"), R=Math.random, C=N/2;
 for(let i=0;i<10;i++){ const cross=i>=8; c.save(); c.translate(C+(R()-0.5)*N*0.06,cross? C+(R()-0.5)*N*0.1 : C+(i-3.5)*N*0.085+(R()-0.5)*4); c.rotate(cross? 1.4+(R()-0.5)*0.5 : (R()-0.5)*0.18); const L=N*(cross? 0.62+0.12*R() : 0.68+0.14*R()), W=N*0.11;   // 重ねて貼った帯 + 押さえの帯
  const gr=c.createLinearGradient(0,-W/2,0,W/2); gr.addColorStop(0,"#b9bdc1"); gr.addColorStop(0.5,"#e4e7e9"); gr.addColorStop(1,"#bfc3c6");
  c.fillStyle=gr; c.beginPath(); c.moveTo(-L/2,-W/2); for(let x=-L/2;x<=L/2;x+=L/8) c.lineTo(x,-W/2+(R()-0.5)*1.5); c.lineTo(L/2+(R()-0.5)*4,0); c.lineTo(L/2,W/2); for(let x=L/2;x>=-L/2;x-=L/8) c.lineTo(x,W/2+(R()-0.5)*1.5); c.lineTo(-L/2+(R()-0.5)*4,0); c.closePath(); c.fill();   // 端は手で切ったぎざぎざ
  c.strokeStyle="rgba(60,62,66,0.35)"; c.lineWidth=0.7; for(let k=0;k<6;k++){ const yy=-W/2+W*(k+0.5)/6; c.beginPath(); c.moveTo(-L/2,yy); c.lineTo(L/2,yy+(R()-0.5)); c.stroke(); }   // 布目
  c.strokeStyle="rgba(255,255,255,0.5)"; c.beginPath(); c.moveTo(-L/2,-W/2+1); c.lineTo(L/2,-W/2+1); c.stroke(); c.restore(); }
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;
 return this._tm=new THREE.MeshPhongMaterial({map:t,transparent:true,alphaTest:0.3,depthWrite:false,shininess:60,specular:0x666666,polygonOffset:true,polygonOffsetFactor:-6,polygonOffsetUnits:-6}); },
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
  else if(L.t==="tree"){ if(!L.pv.parent){ this.live.splice(i,1); continue; }   // 揺れて、傾きに落ち着く
   L.w+=(-(L.th-L.lean)*20-L.w*1.4)*dt; L.th+=L.w*dt; L.pv.quaternion.setFromAxisAngle(L.ax,L.th); L.pv.updateMatrix();
   if(L.age>4&&Math.abs(L.w)<0.004&&Math.abs(L.th-L.lean)<0.003) done=true; }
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
 for(let i=this.hz.length-1;i>=0;i--){ const H=this.hz[i]; H.t+=dt; const on=H.t<45&&!!H.m.parent;
  for(const o of H.lamps) o.visible=on&&(H.t*1.4)%1<0.5;   // 1.4 Hz で点滅、45 秒で消す
  if(!on){ for(const o of H.lamps) H.m.remove(o); H.m.userData.hz=null; this.hz.splice(i,1); } }
 const es=typeof Engine!=="undefined"&&Engine.st; if(es){ if(this._rp&&es.stopKind!=="repair") this.repair(view); this._rp=es.stopKind==="repair"; }
 if(this.shake>0.001&&view.camera){ const a=this.shake; view.camera.position.x+=(Math.random()-0.5)*a; view.camera.position.y+=(Math.random()-0.5)*a; view.camera.position.z+=(Math.random()-0.5)*a; this.shake*=Math.pow(0.004,dt); } else this.shake=0;   // 画面の揺れ (少し)
 if(this.P&&view.camera&&view.renderer){ const u=view.renderer.domElement.height/(2*Math.tan(view.camera.fov*Math.PI/360)); this.P.dust.material.uniforms.uScale.value=u; this.P.sparks.material.uniforms.uScale.value=u; }
 this.tickParts(dt); this.tickFrags(dt);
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
clear(){ if(this.P){ this.P.C.length=this.P.D.length=this.P.S.length=0; } this.live.length=0; this.slide=null; this.shake=0; this._rp=false;
 for(const H of this.hz){ for(const o of H.lamps) H.m.remove(o); H.m.userData.hz=null; } this.hz=[];
 for(const F of this.frags){ if(F.o.parent) F.o.parent.remove(F.o); F.o.geometry.dispose(); } this.frags=[]; },
/* 粒を出す: 種類・場所・ぶつかった向き (fx,fz)・速さ v・数 */
burst(type,x,y,z,fx,fz,v,n,cols,big=1){
 const P=this.P; if(!P||!(n>0)) return; n=Math.max(1,Math.round(n*this.Q)); const R=Math.random;
 if(type==="chips"){ for(let i=0;i<n;i++){ if(P.C.length>=P.NC) P.C.shift();
  const sp=(0.25+0.5*R())*Math.min(v,20), a=(R()-0.5)*1.6, cx=fx*Math.cos(a)-fz*Math.sin(a), cz=fz*Math.cos(a)+fx*Math.sin(a);
  P.C.push({x,y,z,vx:cx*sp+(R()-0.5)*2,vy:1+R()*3+sp*0.2,vz:cz*sp+(R()-0.5)*2,s:(0.02+0.06*R()*R())*big,f:0.15+0.5*R(),rx:R()*6,ry:R()*6,wr:(R()-0.5)*20,gy:y-0.45,age:0,life:5+4*R(),
   col:new THREE.Color(cols[Math.floor(R()*cols.length)]).convertSRGBToLinear()}); } }
 else if(type==="leaves"){ for(let i=0;i<n;i++){ if(P.C.length>=P.NC) P.C.shift();   // 落ち葉: ひらひらとゆっくり落ちる
  const a=R()*6.28, r=R()*1.8; P.C.push({x:x+Math.cos(a)*r,y:y+(R()-0.5)*1.5,z:z+Math.sin(a)*r,vx:fx*0.6+(R()-0.5)*0.8,vy:-0.2-0.3*R(),vz:fz*0.6+(R()-0.5)*0.8,s:0.05+0.04*R(),f:0.06,rx:R()*6,ry:R()*6,wr:(R()-0.5)*6,
   gy:this._leafGy!=null? this._leafGy+0.02 : y-4,age:0,life:7+5*R(),lf:true,ph:R()*6,col:new THREE.Color(cols[Math.floor(R()*cols.length)]).convertSRGBToLinear()}); } }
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
  if(c.lf){ if(c.y>c.gy+0.01){ c.vx+=Math.sin(c.age*2.6+c.ph)*1.6*dt; c.vz+=Math.cos(c.age*2.1+c.ph)*1.6*dt; c.vx*=1-1.5*dt; c.vz*=1-1.5*dt; c.vy+=(-0.7-c.vy)*2*dt;
    c.x+=c.vx*dt; c.y+=c.vy*dt; c.z+=c.vz*dt; c.rx+=Math.sin(c.age*3+c.ph)*2*dt; c.ry+=c.wr*dt; if(c.y<c.gy){ c.y=c.gy+0.01; c.rx=0; } } }
  else if(c.y>c.gy||c.vy>0){ c.vy-=9.8*dt; c.vx*=1-0.6*dt; c.vz*=1-0.6*dt; c.x+=c.vx*dt; c.y+=c.vy*dt; c.z+=c.vz*dt; c.rx+=c.wr*dt; c.ry+=c.wr*0.7*dt;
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
