"use strict";
/* YATA 前輪。走行時の透過表示と設定のプレビューで共用。
   アームの支点とダンパーは Susp の座標。金具の形・太さ、操舵アームの長さは写真からの近似。
   x 右、y 上、z 後ろ。車輪の回転をブレーキの支持部やナックルには伝えない。 */
// x 右・y 上・z 後ろ。操舵アームは車軸の前、シャフトはそこから後ろの運転席へ。
// 車内・透過・単体表示とも同じ支点を使う。舵角は既存のタイヤモデルから受け取る。
class YataSteering {
 static lead=.20; // 車軸から前方への距離。ボックスの切り欠きと共用。
 constructor(){
  this.pivot=new THREE.Vector3(); this.tip=new THREE.Vector3(); this.column=new THREE.Vector3();
  this.axis=new THREE.Vector3(); this.right=new THREE.Vector3(); this.up=new THREE.Vector3();
  this.attachment=new THREE.Quaternion(); this.euler=new THREE.Euler();
  this.lead=YataSteering.lead; this.radius=.134;
 }
 solve(wheels,p,socket){
  let yaw=0,z=0,y=0,n=0;
  for(let i=0;i<wheels.length;i++){
   const w=wheels[i], g=p.wh[i]?.geo;
   if(!w.front||g?.kind!=="wishbone") continue;
   yaw+=w.g.rotation.y; z+=w.z0??w.g.position.z; y+=g.up.z+(w.dy||0)+.023; n++;
  }
  if(n!==2) return false;
  z/=n; y/=n;
  this.tip.set(0,y,z-this.lead);   // 直進時、左右のタイロッドが一直線になる位置
  // 単体表示では車軸をまたぐ部分まで。車内ではクイックリリースに直接つなぐ。
  if(socket) this.column.copy(socket);
  else this.column.set(0,y-this.radius+.12,z+.23);
  // シャフトに直交するアーム。タイロッド中央、支点、ハンドルの3点は支点で直角。
  const d=this.axis.subVectors(this.column,this.tip);
  this.right.set(d.z,0,-d.x).normalize();
  const tilt=Math.atan2(d.y,Math.hypot(d.x,d.z))+Math.asin(Math.min(1,this.radius/d.length()));
  this.up.set(this.right.z*Math.sin(tilt),Math.cos(tilt),-this.right.x*Math.sin(tilt));
  this.axis.crossVectors(this.right,this.up);
  this.pivot.copy(this.tip).addScaledVector(this.up,-this.radius);
  // 前引きなので、右操舵 (車輪の yaw は負) で両輪のアーム先端とタイロッドを右へ送る。
  const dx=clamp(-this.lead*Math.sin(yaw/n),-this.radius*.96,this.radius*.96);
  this.tip.copy(this.pivot).addScaledVector(this.right,dx)
   .addScaledVector(this.up,Math.sqrt(this.radius*this.radius-dx*dx));
  return true;
 }
 // 上側の球面継手から前に伸びるナックルアーム。ホイールの自転は除外。
 outer(out,upper,w,s,g){
  const r=w.g.rotation, dz=Math.tan(g.caster)*(s.U1.z-s.wc.z);
  this.attachment.setFromEuler(this.euler.set(0,r.y,r.z,"YZX"));
  return out.set(Math.sign(w.x0)*.023,.022,-this.lead-dz).applyQuaternion(this.attachment).add(upper);
 }
}

// 前後共通の金具。形状ごとにまとめ、表示時は変換行列だけを更新。
class YataParts {
 constructor(round=192,hex=96,boxes=90,balls=32){
  this.root=new THREE.Group();
  this.batches=[];
  this.vectors=[]; this.axis=new THREE.Vector3(0,1,0);
  this.q=new THREE.Quaternion(); this.hubQ=new THREE.Quaternion(); this.euler=new THREE.Euler();
  this.direction=new THREE.Vector3(); this.scale=new THREE.Vector3(); this.matrix=new THREE.Matrix4();
  this.color=new THREE.Color();
  this.round=this.batch(new THREE.CylinderGeometry(1,1,1,16),round,.54,.32);
  this.hex=this.batch(new THREE.CylinderGeometry(1,1,1,6),hex,.52,.31);
  this.box=this.batch(new THREE.BoxGeometry(),boxes,.42,.38);
  this.ball=this.batch(new THREE.SphereGeometry(1,10,7),balls,.62,.26);
 }
 batch(geo,n,metalness,roughness){
   const mat=new THREE.MeshStandardMaterial({metalness,roughness});
   const m=new THREE.InstancedMesh(geo,mat,n);
   // r128 の setColorAt は初回の count 分しか色を確保しない。組み立て前に最大数で用意。
   m.instanceColor=new THREE.InstancedBufferAttribute(new Float32Array(n*3),3);
   m.frustumCulled=false;
   m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
   this.root.add(m); this.batches.push(m);
   return m;
 }
 begin(){
  this.next=0;
  for(const m of this.batches) m.count=0;
 }
 finish(lock=true){
  if(!this.painted) for(const m of this.batches) m.instanceColor.needsUpdate=true;
  if(lock) this.painted=true;
  for(const m of this.batches) m.instanceMatrix.needsUpdate=true;
 }
 // 透過時の更新で部品ごとに Vector3 や Mesh を作り直さない。
 v(x=0,y=0,z=0){
  const i=this.next++;
  return (this.vectors[i]||(this.vectors[i]=new THREE.Vector3())).set(x,y,z);
 }
 put(m,p,q,x,y,z,col){
  const i=m.count++;
  m.setMatrixAt(i,this.matrix.compose(p,q,this.scale.set(x,y,z)));
  // 部品順と色は一定。
  if(!this.painted) m.setColorAt(i,this.color.setHex(col).convertSRGBToLinear());
 }
 bar(a,b,r,col,kind=this.round,depth=r){
  const dir=this.direction.subVectors(b,a), len=Math.max(.00001,dir.length());
  this.q.setFromUnitVectors(this.axis,dir.multiplyScalar(1/len));
  this.put(kind,this.v().lerpVectors(a,b,.5),this.q,r,len,depth,col);
 }
 // ロッドエンドの球面軸受と、抜け止めの上下カラー・六角ボルト
 joint(p){
  const at=y=>this.v(p.x,p.y+y,p.z);
  this.put(this.ball,p,this.q.identity(),.013,.012,.013,0x606164);
  this.bar(at(-.019),at(.019),.005,0x454548);
  for(const s of [-1,1]){
   this.bar(at(s*.007),at(s*.011),.014,0xbab8b0);
   this.bar(at(s*.011),at(s*.017),.009,0x525458,this.hex);
  }
 }
 tube(a,b){
  const t=x=>this.v().lerpVectors(a,b,x);
  this.bar(a,b,.006,0x55565a);
  this.bar(t(.09),t(.91),.0105,0xc6c3bd);
  for(const f of [.085,.915]) this.bar(t(f-.021),t(f+.021),.0115,0x787877,this.hex);
 }
}

class YataFront extends YataParts {
 constructor(){
  super();
  this.steering=new YataSteering();
  // ローターはタイヤと一緒に回転する。穴は表裏を貫通させる。
  const disc=new THREE.Shape();
  disc.absarc(0,0,.119,0,2*Math.PI,false);
  const bore=(x,y,r)=>{ const p=new THREE.Path(); p.absarc(x,y,r,0,2*Math.PI,true); disc.holes.push(p); };
  bore(0,0,.063);
  for(let i=0;i<28;i++){
   const a=i*Math.PI/14;
   bore(.106*Math.cos(a),.106*Math.sin(a),.0036);
   if(!(i%2)) bore(.081*Math.cos(a),.081*Math.sin(a),.009);
  }
  const rotor=new THREE.ExtrudeGeometry(disc,{depth:.005,bevelEnabled:false,curveSegments:5});
  rotor.translate(0,0,-.0025); rotor.rotateY(Math.PI/2);
  this.disc=this.batch(rotor,2,.65,.37);
 }
 // 上下のアーム。下側はダンパーの台座の下で前後の脚をつなぐ。
 wishbone(p,z,spread,end){
  const a=this.v(p.x,p.y,z-spread), b=this.v(p.x,p.y,z+spread);
  this.joint(a); this.joint(b); this.joint(end);
  for(const pin of [a,b]){
   this.put(this.box,this.v(pin.x,pin.y-.017,pin.z),this.q.identity(),.045,.006,.036,0x8a8986);
  }
  this.tube(a,end); this.tube(b,end);
 }
 damper(top,bottom){
  const len=Math.max(.001,top.distanceTo(bottom)), f=Math.min(1,len/.25);
  const along=d=>this.v().lerpVectors(top,bottom,d*f/len);
  const fromBase=d=>this.v().lerpVectors(bottom,top,d*f/len);
  // シリンダーと下端金具は定長。通常ストロークでは露出する青い軸の長さだけ変わる。
  this.bar(top,bottom,.010,0x585658);
  this.bar(along(.029),fromBase(.071),.0165,0x338cdf);
  this.bar(along(.017),along(.121),.024,0x55585c);
  for(const d of [.018,.028,.115]) this.bar(along(d),along(d+.006),.025,0x202326);
  const valve=along(.103);
  this.bar(valve,this.v(valve.x,valve.y+.008,valve.z+.038),.004,0x303237);
  this.bar(fromBase(.016),fromBase(.079),.017,0x9a9690,this.hex);
  this.bar(fromBase(.009),fromBase(.017),.013,0x444342,this.hex);
  for(const p of [top,bottom]){
   this.bar(this.v(p.x,p.y,p.z-.018),this.v(p.x,p.y,p.z+.018),.01,0x36393c);
   this.bar(this.v(p.x,p.y,p.z-.023),this.v(p.x,p.y,p.z+.023),.006,0xbdbab3,this.hex);
  }
 }
 brake(w,sg,L,U){
  const hub=w.g.position, r=w.g.rotation, q=this.hubQ.setFromEuler(this.euler.set(0,r.y,r.z,"YZX"));
  const at=(x,y=0,z=0)=>this.v(sg*x,y,z).applyQuaternion(q).add(hub);
  const plate=0x747679, alloy=0xbab9b3;
  // 曲がりのあるアップライトと軸受。両端は球面継手の中心を通る。
  const high=at(-.069,.069), low=at(-.069,-.064);
  const elbow=this.v().lerpVectors(U,high,.37); elbow.x=U.x;
  this.bar(U,elbow,.033,plate,this.box,.036);
  this.bar(elbow,high,.034,plate,this.box,.036);
  this.bar(low,high,.037,plate,this.box,.046);
  this.bar(low,L,.033,plate,this.box,.038);
  this.bar(at(-.094),at(.006),.029,alloy);
  this.bar(at(-.089),at(-.082),.019,0x424549,this.hex);
  this.bar(at(-.017),at(.008),.018,0x565962,this.hex);
  this.bar(at(-.045),at(-.024),.066,0x737781);
  this.put(this.disc,at(-.037),w.g.quaternion,1,1,1,0xc7c8c9);
  for(let j=0;j<6;j++){
   const a=j*Math.PI/3+r.x, y=.052*Math.cos(a), z=.052*Math.sin(a);
   this.bar(at(-.049,y,z),at(-.019,y,z),.005,0x282b31,this.hex);
  }
  // 左右各輪、前後に独立した2個のキャリパー
  for(const side of [-1,1]){
   this.bar(at(-.077,0,side*.015),at(-.077,0,side*.11),.018,plate,this.box,.038);
   // ディスクの両側をパッドで挟む。外周でキャリパーのブリッジを渡す。
   for(const off of [-.059,-.015]){
    this.put(this.box,at(off,0,side*.111),q,.025,.066,.033,0xc78925);
    this.put(this.box,at((off-.037)*.5,0,side*.105),q,.008,.053,.023,0x343235);
   }
   this.put(this.box,at(-.042,0,side*.13),q,.064,.042,.01,0xf1b449);
   for(const y of [-.02,.02]){
    this.bar(at(-.078,y,side*.11),at(-.051,y,side*.11),.013,0xe3a330);
    this.bar(at(-.023,y,side*.11),at(0,y,side*.11),.013,0xe3a330);
    this.bar(at(-.083,y,side*.11),at(-.077,y,side*.11),.006,0x464649,this.hex);
    this.bar(at(-.002,y,side*.11),at(.004,y,side*.11),.006,0x464649,this.hex);
   }
  }
 }
 update(wheels,p,stroke,rightOnly=false,socket=null){
  this.begin();
  const link=this.steering;
  if(!link.solve(wheels,p,socket)) return;
  const {pivot,tip,column}=link;
  this.bar(pivot,tip,.029,0xaba9a2,this.box,.017); this.joint(tip);
  this.bar(pivot,column,.014,0x90969c);
  this.bar(this.v().copy(pivot).addScaledVector(link.axis,-.012),
   this.v().copy(pivot).addScaledVector(link.axis,.018),.021,0x53585e);
  for(let i=0;i<wheels.length;i++){
   const w=wheels[i], sw=p.wh[i], g=sw?.geo;
   if(!w.front||g?.kind!=="wishbone"||(rightOnly&&w.x0<0)) continue;
   const sg=Math.sign(w.x0), z0=w.z0, s=Susp.geoAt(sw,stroke[i]||0);
   const pt=(a,d=0)=>this.v(w.x0+sg*a.y,a.z+(w.dy||0),z0+d);
   const dz=a=>Math.tan(g.caster)*(a.z-s.wc.z);
   const L=pt(s.L1,dz(s.L1)), U=pt(s.U1,dz(s.U1));
   this.wishbone(pt(g.li),z0,.156,L);
   this.wishbone(pt(g.ui),z0,.105,U);
   const top=pt(g.shock), bottom=pt(Susp.frontShock(g,s.L1));
   const base=this.v().lerpVectors(pt(g.li),L,g.shock.ratio);
   const span=.156*(1-g.shock.ratio);
   this.bar(this.v(base.x,base.y,base.z-span),this.v(base.x,base.y,base.z+span),.035,0x85827e,this.box,.022);
   this.bar(base,bottom,.02,0x85827e,this.box,.023);
   this.bar(top,this.v(top.x-sg*.038,top.y+.025,top.z),.018,0x82817e,this.box,.03);
   this.bar(this.v(top.x-sg*.038,top.y+.025,top.z),this.v(top.x-sg*.038,g.ui.z-.019+(w.dy||0),top.z),.022,0x82817e,this.box,.036);
   this.damper(top,bottom); this.brake(w,sg,L,U);
   const end=link.outer(this.v(),U,w,s,g);
   for(const d of [-.012,.012]){
    const start=this.v().copy(U); start.y+=d;
    const finish=this.v().copy(end); finish.y+=d;
    this.bar(start,finish,.021,0xacaaa4,this.box,.006);
   }
   this.joint(end); this.tube(tip,end);
  }
  this.finish(!rightOnly);
 }
}
