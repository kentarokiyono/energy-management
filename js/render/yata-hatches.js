"use strict";
/* 前輪のサービスハッチ。実車メッシュと公開車体で共通の塗装座標を使う。
   黒線の上辺が固定、下端はカウルの縁まで開く。 */
const YataHatches={
 outline(body){
  const front=body.wheels.find(w=>w[1]<0);
  if(!front||!body.hatches) return null;
  // 実車の外形があるときは、その形のタイヤの前後位置に合わせる
  const own=typeof YataMesh!=="undefined"&&typeof VEH!=="undefined"&&VEH.active&&body===VEH.spec.body&&YataMesh.wheelFit([front]);
  const x=2048*(.5+(own?own[0].z:front[1])/body.L), half=2048*front[2]*1.3/body.L;
  return {left:x-half,right:x+half,top:60,radius:14};
 },
 // 上の丸角は 1/4 円を 4 分割。輪郭の内側・外側で交点と塗装、法線を共有する。
 split(mesh,line){
  const {left,right,top,radius:r}=line;
  const edges=[[1,0,-left],[-1,0,right],[0,1,-top]];
  for(const sd of [-1,1]) for(let j=0;j<4;j++){
   const a=(j+.5)*Math.PI/8, x=sd*Math.cos(a), y=Math.sin(a);
   const cx=sd>0?left+r:right-r;
   edges.push([x,y,r*Math.cos(Math.PI/16)-x*cx-y*(top+r)]);
  }
  const g=mesh.geometry, index=g.index.array, attrs=Object.entries(g.attributes);
  const {position:pos,uv,normal}=g.attributes, extra=[], fixed=[], panels=[[],[]];
  const u=i=>i<uv.count?uv.getX(i):extra[i-uv.count].uv[0];
  const v=i=>i<uv.count?uv.getY(i):extra[i-uv.count].uv[1];
  function value(name,a,i,k){ return i<a.count?a.array[i*a.itemSize+k]:extra[i-a.count][name][k]; }
  function intersect(i,j,t){
   const vertex={};
   for(const [name,a] of attrs){
    const f=vertex[name]=[];
    for(let k=0;k<a.itemSize;k++) f.push((1-t)*value(name,a,i,k)+t*value(name,a,j,k));
   }
   return uv.count+extra.push(vertex)-1;
  }
  function emit(target,poly){
   for(let k=2;k<poly.length;k++) target.push(poly[0],poly[k-1],poly[k]);
  }
  const folded=i=>v(i)===.5&&normal.getY(i)>.7;
  for(let t=0;t<index.length;t+=3){
   const a=index[t],b=index[t+1],c=index[t+2];
   // 底面や車内側は残す。大半の面は切断せず元の索引のまま。
   const x=pos.getX(a)+pos.getX(b)+pos.getX(c);
   if(Math.abs(x)<.9||Math.max(v(a),v(b),v(c))<=0||Math.min(v(a),v(b),v(c))>1-top/256||
      Math.max(u(a),u(b),u(c))<left/2048||Math.min(u(a),u(b),u(c))>right/2048){
    fixed.push(a,b,c); continue;
   }
   // CAD では上下の折り返しも同じ UV に塗られている。側壁とその裏板だけを動かす。
   if(Math.abs(normal.getX(a)+normal.getX(b)+normal.getX(c))<1.65||
      folded(a)||folded(b)||folded(c)){
    fixed.push(a,b,c); continue;
   }
   let poly=[a,b,c];
   for(const [dx,dy,d] of edges){
    const distance=i=>dx*2048*u(i)+dy*256*(1-v(i))+d;
    const inside=[], outside=[];
    let i=poly[poly.length-1], di=distance(i);
    for(const j of poly){
     const dj=distance(j);
     if(di*dj<0){
      const cut=intersect(i,j,di/(di-dj));
      inside.push(cut); outside.push(cut);
     }
     if(dj>=0) inside.push(j);
     if(dj<=0) outside.push(j);
     i=j; di=dj;
    }
    emit(fixed,outside);
    poly=inside;
    if(poly.length<3) break;
   }
   emit(panels[x<0?0:1],poly);
  }
  // 動く板には必要な頂点だけを持たせる。元の CAD バッファは書き換えない。
  function geometry(indices){
   const ids=[...new Set(indices)], lookup=new Map(ids.map((id,i)=>[id,i]));
   const out=new THREE.BufferGeometry();
   for(const [name,a] of attrs){
    const data=new a.array.constructor(ids.length*a.itemSize);
    let p=0;
    for(const id of ids) for(let k=0;k<a.itemSize;k++) data[p++]=value(name,a,id,k);
    out.setAttribute(name,new THREE.BufferAttribute(data,a.itemSize,a.normalized));
   }
   out.setIndex(indices.map(i=>lookup.get(i)));
   return out;
  }
  mesh.geometry=geometry(fixed);
  return panels.map(ids=>ids.length?geometry(ids):null);
 },
 build(group,mesh,body){
  const line=this.outline(body);
  if(!line||!mesh) return;
  const hatches=group.userData.hatches=[];
  this.split(mesh,line).forEach((geometry,i)=>{
   if(!geometry) return;
   const sd=i?1:-1, {position:p,uv}=geometry.attributes;
   // 上辺の両端を結ぶ。車体に合わせて前後方向の傾きもつける。
   const front=new THREE.Vector3(0,0,Infinity), rear=new THREE.Vector3(0,0,-Infinity);

   for(let k=0;k<p.count;k++){
    const y=256*(1-uv.getY(k));
    if(y<line.top+.01&&geometry.attributes.normal.getX(k)*sd>.55){
     if(p.getZ(k)<front.z) front.fromBufferAttribute(p,k);
     if(p.getZ(k)>rear.z) rear.fromBufferAttribute(p,k);
    }
   }
   geometry.computeBoundingBox();
   const box=geometry.boundingBox, center=box.getCenter(new THREE.Vector3());
   if(!(rear.z>front.z)){
    front.set(center.x,box.max.y,box.min.z);
    rear.set(center.x,box.max.y,box.max.z);
   }
   const hinge=new THREE.Group(), axis=rear.clone().sub(front).normalize();
   hinge.position.lerpVectors(front,rear,.5);
   const panel=new THREE.Mesh(geometry,mesh.material.clone());
   panel.userData.hatch=true;
   panel.material.side=THREE.DoubleSide;
   panel.castShadow=true;
   panel.position.copy(hinge.position).negate();
   hinge.add(panel); group.add(hinge);
   hatches.push({g:hinge,sd,axis,a:0});
   // 開いた穴から反対側が透けないよう、タイヤの奥に暗い内張りを置く。
   const size=box.getSize(new THREE.Vector3()), depth=.32;
   const well=new THREE.Mesh(new THREE.BoxGeometry(depth,size.y-.045,size.z),
    new THREE.MeshLambertMaterial({color:0x101216,side:THREE.BackSide}));
   well.position.copy(center); well.position.y+=.0225; well.position.x-=sd*(size.x+depth)*.5;
   group.add(well);
  });
 },
 // 生成時に外面の三角形を約 2 cm 間隔で標本化。タイヤの外周より遠い点は使わない。
 fit(car){
  const {hatches,wheels}=car.userData;
  if(!hatches) return;
  for(const h of hatches){
   h.index=wheels.findIndex(w=>w.front&&w.g.position.x*h.sd>0);
   const w=wheels[h.index];
   if(!w) continue;
   const g=h.g.children[0].geometry, p=g.attributes.position, n=g.attributes.normal, ids=g.index.array;
   const a=new THREE.Vector3(), b=a.clone(), c=a.clone(), q=a.clone(), taken=new Set(), samples=[];
   for(let i=0;i<ids.length;i+=3){
    if(h.sd*(n.getX(ids[i])+n.getX(ids[i+1])+n.getX(ids[i+2]))<1.5) continue;
    a.fromBufferAttribute(p,ids[i]); b.fromBufferAttribute(p,ids[i+1]); c.fromBufferAttribute(p,ids[i+2]);
    const steps=Math.ceil(Math.max(a.distanceTo(b),b.distanceTo(c),c.distanceTo(a))/.022);
    if(!steps) continue;
    b.sub(a); c.sub(a);
    for(let j=0;j<=steps;j++) for(let k=0;k<=steps-j;k++){
     q.copy(a).addScaledVector(b,j/steps).addScaledVector(c,k/steps);
     if(Math.abs(q.z-w.g.position.z)>w.r+.025||q.y>h.g.position.y-.01) continue;
     const id=Math.round(q.y*60)*1024+Math.round(q.z*60);
     if(taken.has(id)) continue;
     taken.add(id);
     q.sub(h.g.position);
     samples.push(q.x,q.y,q.z);
    }
   }
   h.samples=new Float32Array(samples);
   // 直進でも車輪が側面に少し触れる形では、その分を閉じた位置とみなす。
   h.rest=this.need(h,w);
  }
 },
 // 車輪を板の座標系へ戻し、旋回したタイヤの外側面にめり込む点があるかを調べる。
 // 車輪の自転は軸方向を変えない。mkWheel と同じ超楕円断面を使う。
 axle:new THREE.Vector3(), center:new THREE.Vector3(), axis:new THREE.Vector3(), origin:new THREE.Vector3(),
 intersects(h,w,a,pad){
  const axis=this.axis.copy(this.axle).applyAxisAngle(h.axis,-h.sd*a);
  const o=this.origin.copy(this.center).applyAxisAngle(h.axis,-h.sd*a);
  const points=h.samples, {rc,a:height,b,n}=w.profile, r2=(w.r+pad)**2;
  for(let i=0;i<points.length;i+=3){
   const x=points[i]-o.x,y=points[i+1]-o.y,z=points[i+2]-o.z;
   const lateral=x*axis.x+y*axis.y+z*axis.z;
   if(lateral>=b+pad) continue;
   const radial=x*x+y*y+z*z-lateral*lateral;
   if(radial>=r2) continue;
   if(radial<=rc*rc||lateral<=0||
      ((Math.sqrt(radial)-rc)/(height+pad))**n+(lateral/(b+pad))**n<1) return true;
  }
  return false;
 },
 // 今の車輪の向きで、板が車輪に当たらない最小の角度
 need(h,w){
  this.axle.set(h.sd,0,0).applyQuaternion(w.g.quaternion);
  this.center.subVectors(w.g.position,h.g.position);
  // 標本間の隙間と板厚の余裕は切れ角に合わせて連続的に増やす。
  const pad=.006*Math.min(1,Math.abs(this.axle.z)*5);
  if(!this.intersects(h,w,0,pad)) return 0;
  let lo=0, hi=.85;
  for(let k=0;k<10;k++){
   const a=(lo+hi)*.5;
   if(this.intersects(h,w,a,pad)) lo=a; else hi=a;
  }
  return hi;
 },
 update(car,dt){
  const {hatches,wheels}=car.userData;
  if(!hatches||!wheels) return;
  for(const h of hatches){
   const w=wheels[h.index];
   if(!w) continue;
   const need=this.need(h,w), rest=Math.min(h.rest||0,.2);
   // 切るほど基準のずれを減らし、大きく切ったときは車輪に当たらない角度まで開く。
   const want=need<=rest?0:Math.min(need,(need-rest)*2);
   // タイヤを突き抜けないよう押される側は即応。離れた時だけ短く減衰させる。
   h.a=want>=h.a?want:want+(h.a-want)*Math.exp(-18*dt);
   if(Math.abs(h.a-want)<.0005) h.a=want;
   h.g.quaternion.setFromAxisAngle(h.axis,h.sd*h.a);
  }
 }
};
