"use strict";
/* 街路の空きスペース。車道・信号・建物・標識を確定した後に一度だけ配置する。
   走行と景色の乱数を進めず、遠方では歩道の人と追加の駐車車両を区画ごと省く。 */
const StreetLife={
 site(sc,ctx,s,off,r){
  const {s0,s1,view}=ctx;
  if(s<s0+r||s>=s1-r) return null;
  const km=view.kmOfS(s), road=view.roadPoint(s);
  if(km<.12||road.deck||road.bh>0||sc.csZone(km,off)||sc.brNear(view,s,r,Math.sign(off))) return null;
  if(sc.pavedSite(view,s,off)||sc.waterSite(view,s,off)) return null;
  const q=sc.at(view,s,off);
  if(!Number.isFinite(q.y)||sc.surfHit(ctx,q.x,q.z,r)||sc.inRab(view,q.x,q.z)||sc.ovalHit(view,q.x,q.z)) return null;
  // 同じ縦横寸法を指定して、既存の衝突格子で半径 r の空きを確認。
  if(Collide.test(q.x,q.z,0,2*r,2*r)) return null;
  return q;
 },
 // 空いた歩道を片側ずつ検査。交差点や柱の手前で折り返せる長さを確保する。
 path(sc,ctx,t,off,q,step){
  const fx=Math.sin(q.h), fz=-Math.cos(q.h), ends=[];
  for(const dir of [-1,1]){
   let d=0, dy=0;
   for(let j=1;j<=12;j++){
    const u=j*.5*dir;
    if(Math.abs(t+u-(Math.floor(t/step)+.5)*step)>step/2-.85) break;
    const p=this.site(sc,ctx,t+u,off,.56);
    if(!p||Math.hypot(p.x-q.x-u*fx,p.z-q.z-u*fz)>.12||Math.abs(p.y-q.y)>.035*Math.abs(u)) break;
    d=u; dy=p.y-q.y;
   }
   ends.push({d,slope:d?dy/d:0});
  }
  const lo=ends[0].d, hi=ends[1].d;
  if(hi-lo<3) return null;
  const reach=Math.max(-lo,hi);
  return {lo,hi,fx,fz,ends,dx:Math.abs(fx)*reach,dz:Math.abs(fz)*reach};
 },
 populate(sc,ctx,urban){
  const {view,s0,s1,street}=ctx, dense=urban==="darwin_cbd"||!!street;
  const low=GFX.key()==="low", step=dense?19:urban==="adelaide"?28:46, jobs=ctx.parked||[];   // アデレードの幹線沿いは郊外の町より人が多い
  // 当たり判定は生成時に確定。先読み中の区画にはまだ頂点を持たない。
  const enqueue=(name,q,yaw,a,b,path=null)=>{
   const hit=Collide.addPR(name,q.x,q.z,q.y,1,path?path.dx:0,path?path.dz:0);
   if(path) path.hit=hit;
   jobs.push([name,q.x,q.y,q.z,yaw,a,b,path]);
  };
  const colors=[0xd89555,0x36536c,0xebe4cc,0x6e8e83,0xbb5439,0x353337,0xe0ded3,0x7899b8];
  const pick=(a,h)=>a[Math.floor(a.length*h)];
  for(const sd of [-1,1]){
   for(let i=Math.floor(s0/step);i*step<s1;i++){
    const random=n=>hash2(i*sd,sd*51+n);
    const s=(i+.15+.7*random(1))*step;
    if(random(2)<(low ? .33 : dense ? .70 : .51)){
     const pair=!low&&random(3)<.29;
     for(let j=0;j<=(pair?1:0);j++){
      const off=sd*(6.23+random(4)*.77+j*.76), t=s+j*.54;
      const q=this.site(sc,ctx,t,off,.44);
      if(!q) continue;
      // 沿道の町では歩道の外端が下がる。路面メッシュと同じ断面で高さを合わせる。
      if(!urban&&street!=="opal") q.y=view.roadPoint(t).y+.095-.145*(Math.abs(off)-5.6)/(view.SHOULDER-5.6);
      const yaw=-q.h+(random(5)<.5?0:Math.PI)+(j?-.55:0);
      // 連れは立ち話の姿勢。傾斜が別計算の町と低画質は静止させる。
      const path=urban&&!low&&!pair?this.path(sc,ctx,t,off,q,step):null;
      enqueue("person",q,yaw,pick(colors,random(6+j)),random(8+j),path);
     }
    }
    // 斜め駐車の白線の間だけを使う。郊外の草地には置かない。
    if(!dense||street==="opal"||random(10)>(low ? .23 : .68)) continue;
    const shift=(12.2-view.SHOULDER)*.46, bay=Math.round((s+shift)/3.15)*3.15-shift;
    for(let j=0;j<=(!low&&random(11)<.47?1:0);j++){
     const q=this.site(sc,ctx,bay+j*3.15,sd*12.2,2.5);
     if(!q) continue;
     const paint=pick([0xf2eee4,0x273d53,0x863936,0x303332,0xadada6,0xc4d0d7,0xffffff],random(12+j));
     enqueue("car",q,q.face-sd*Math.atan(.46)+(random(14+j)<.34?Math.PI:0),random(16+j)<.26,paint);
    }
   }
  }
  if(!jobs.length) return;
  const p=view.roadPoint((s0+s1)/2);
  ctx.grp.streetLife={x:p.x,z:p.z,range:low?225:280,jobs,mesh:null};
 },
 update(group,camera,dt=0){
  const data=group.streetLife;
  if(!data) return;
  const d2=(data.x-camera.position.x)**2+(data.z-camera.position.z)**2;
  if(data.jobs&&d2<(data.range+60)**2){
   const bs=new BatchSet();
   data.walkers=[];
   // 動く頂点をバッファ末尾に集め、転送範囲に車両を含めない。
   data.jobs.sort((a,b)=>Number(!!a[7])-Number(!!b[7]));
   for(const [name,x,y,z,yaw,a,b,path] of data.jobs){
    if(name==="car") parkedCar(bs,x,y,z,yaw,a,b);
    else if(path){
     const w={x,y,z,seed:b,shirt:a,path,t:0,dir:Math.cos(yaw+Math.atan2(path.fx,-path.fz))<0?-1:1,
      pos:bs.get("solid").p.length,shadow:PHOTO.use()?bs.get("aoblob").p.length:-1};
     data.walkers.push(w);
     walkPose(w,bs);
    }else sidewalkPerson(bs,x,y,z,yaw,a,b);
   }
   bs.b.solid.noSplit=true; // 区画の中で再分割しない
   data.mesh=bs.toGroup(new THREE.Group());
   if(data.walkers.length){
    data.body=bs.b.solid._mesh.geometry;
    data.shade=bs.b.aoblob?bs.b.aoblob._mesh.geometry:null;
    for(const geo of [data.body,data.shade]) if(geo) geo.boundingSphere.radius+=7;
   }
   group.add(data.mesh);
   data.jobs=null;
  }
  if(!data.mesh) return;
  data.mesh.visible=d2<data.range**2;
  if(!data.mesh.visible||!data.walkers.length||dt<=0||GFX.key()==="low") return;
  // 近くの人物だけを最大30Hzで更新。遠方では最後の姿勢を保持。
  data.elapsed=(data.elapsed||0)+dt;
  if(data.elapsed<1/30) return;
  const seconds=data.elapsed;
  data.elapsed=0;
  for(const w of data.walkers){
   if((w.x-camera.position.x)**2+(w.z-camera.position.z)**2>85*85) continue;
   w.t+=seconds;
   walkPose(w,null,data.body,data.shade);
  }
 }
};

// 歩道専用。腕と脚を逆向きに振り、靴底はどちらも歩道上に置く。
function sidewalkPerson(bs,x,y,z,ry,shirt,seed){
 const scale=.9+.17*seed, stride=.26*Math.sin(53*seed), sin=Math.sin(ry),cos=Math.cos(ry);
 const skin=[0xb67550,0x78432f,0xd89e77,0xe5b894][Math.floor(seed*17)%4];
 const pants=[0x354459,0x4a4641,0x2a2d32,0x95826b][Math.floor(seed*4)];
 const part=(shape,u,v,w,a,b,d,color,pitch=0)=>{
  bs.get("solid").add(shape,M4(x+(u*cos+w*sin)*scale,y+v*scale,z+(w*cos-u*sin)*scale,a*scale,b*scale,d*scale,ry,pitch),linCol(color));
 };
 const leg=tpl("limb"), bend=Math.asin(stride/.82);
 contactPatch(bs,x,y,z,.54,.73,ry);
 for(const side of [-1,1]){
  const u=side*.102, f=side*stride;
  part(tpl("ico0"),u,.061,f-.043,.081,.064,.147,0x272522);
  part(leg,u,.055,f,.092,.865,.106,pants,-side*bend);
  // 肩と手首をつなぎ、歩幅に応じて腕を逆向きに振る。
  part(leg,side*.21,.79,-f*.76,.054,.56,.061,skin,side*bend);
  part(leg,side*.20,1.14,-f*.33,.073,.25,.08,shirt,side*bend);
 }
 part(tpl("shirt"),0,.815,0,.244,.64,.148,shirt);
 part(tpl("ico0"),0,1.548,-.025,.108,.152,.121,skin);
 part(tpl("ico0"),0,1.623,.003,.119,.097,.132,seed<.67?0x392e28:0x735442);
}

// 既存の結合メッシュの該当範囲だけを書き換える。色・UV・描画回数は変えない。
const walkNormal=new THREE.Matrix3();
function writePose(geo,start,shape,m){
 const p=geo.attributes.position,n=geo.attributes.normal,src=shape.p,e=m.elements;
 const ne=walkNormal.getNormalMatrix(m).elements;
 for(let i=0;i<src.length;i+=3){
  const j=start+i, x=src[i],y=src[i+1],z=src[i+2];
  p.array[j]=e[0]*x+e[4]*y+e[8]*z+e[12];
  p.array[j+1]=e[1]*x+e[5]*y+e[9]*z+e[13];
  p.array[j+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
  const a=shape.n[i],b=shape.n[i+1],c=shape.n[i+2];
  const nx=ne[0]*a+ne[3]*b+ne[6]*c,ny=ne[1]*a+ne[4]*b+ne[7]*c,nz=ne[2]*a+ne[5]*b+ne[8]*c;
  const inv=1/(Math.sqrt(nx*nx+ny*ny+nz*nz)||1);
  n.array[j]=nx*inv; n.array[j+1]=ny*inv; n.array[j+2]=nz*inv;
 }
 return start+src.length;
}
// Three r128 は転送後に count=-1 に戻す。同じ区画の複数人の範囲は合併する。
function poseRange(geo,start,end){
 for(const attr of [geo.attributes.position,geo.attributes.normal]){
  const r=attr.updateRange;
  if(r.count<0){ r.offset=start; r.count=end-start; }
  else{
   const last=Math.max(r.offset+r.count,end);
   r.offset=Math.min(start,r.offset);
   r.count=last-r.offset;
  }
  attr.needsUpdate=true;
 }
}
function walkPose(w,bs,body,shade){
 const {path,dir,seed}=w, {lo,hi,fx,fz}=path;
 const scale=.9+.17*seed, speed=1.03+.45*seed, len=hi-lo, turn=.84;
 const duration=len/speed, legTime=duration+turn;
 const t=(w.t+(dir>0?-lo:hi)/speed)%(2*legTime), back=t>=legTime;
 const part=t%legTime, walk=Math.min(part,duration), s=walk*speed;
 const forward=back?-dir:dir, d=forward>0?lo+s:hi-s;
 const x=w.x+fx*d,z=w.z+fz*d,y=w.y+path.ends[d>0?1:0].slope*d;
 if(path.hit){ path.hit.x=x; path.hit.z=z; path.hit.y=y; }
 const u=(part-walk)/turn, yaw=Math.atan2(-fx,-fz)+(forward>0?0:Math.PI)+Math.PI*u*u*(3-2*u);
 const sin=Math.sin(yaw),cos=Math.cos(yaw), stride=1.34*scale;
 const phase=(s/stride+seed)%1, amount=Math.min(1,s/.32,(len-s)/.32);
 const hip=.917-(.035+.035*Math.cos(phase*4*Math.PI))*amount;
 let cursor=w.pos;
 const piece=(name,lx,ly,lz,a,b,c,col,pitch=0)=>{
  const m=M4(x+scale*(cos*lx+sin*lz),y+scale*ly,z+scale*(cos*lz-sin*lx),a*scale,b*scale,c*scale,yaw,pitch);
  if(bs) bs.get("solid").add(tpl(name),m,linCol(col));
  else cursor=writePose(body,cursor,tpl(name),m);
 };
 // 踵の接地中は足を地上に固定。遊脚期だけ前へ運び、膝は脚の2節から逆算する。
 const skin=[0xb67550,0x78432f,0xd89e77,0xe5b894][Math.floor(seed*17)%4];
 const pants=[0x354459,0x4a4641,0x2a2d32,0x95826b][Math.floor(seed*4)];
 const limb=(xx,ya,za,yb,zb,r,color)=>{
  const dy=yb-ya,dz=zb-za;
  piece("limb",xx,ya,za,r,Math.hypot(dy,dz)+.018,r*1.09,color,Math.atan2(dz,dy));
 };
 for(const side of [-1,1]){
  const f=(phase+(side<0 ? .5 : 0))%1, swing=Math.max(0,(f-.5)*2);
  const ankle=.07+.128*Math.sin(swing*Math.PI)*amount;
  const foot=amount*(f-.25-swing*swing*(3-2*swing))*stride/scale;
  const dy=hip-ankle, k=Math.sqrt(Math.max(0,.434**2/(dy*dy+foot*foot)-.25));
  const kneeY=(hip+ankle)/2-foot*k, kneeZ=foot/2-dy*k;
  piece("ico0",side*.106,ankle,foot-.05,.087,.07,.153,0x272522);
  limb(side*.106,ankle,foot,kneeY,kneeZ,.089,pants);
  limb(side*.106,kneeY,kneeZ,hip+.012,0,.102,pants);
  const arm=.15*amount*Math.cos(2*Math.PI*f), el=hip+.234+arm*arm*1.5;
  limb(side*.225,el,arm,hip+.5,0,.078,w.shirt);
  limb(side*.234,el-.24,arm*1.8-.11,el,arm,.056,skin);
  piece("ico0",side*.234,el-.26,arm*1.8-.116,.045,.074,.05,skin);
 }
 piece("ico0",0,hip-.004,0,.224,.129,.149,pants);
 piece("shirt",0,hip-.031,0,.244,.608,.157,w.shirt,-.05);
 piece("ico0",0,hip+.653,-.052,.11,.154,.128,skin);
 piece("ico0",0,hip+.732,-.029,.119,.108,.134,seed<.67?0x392e28:0x735442);
 if(bs) contactPatch(bs,x,y,z,.54,.73,yaw);
 else{
  poseRange(body,w.pos,cursor);
  if(w.shadow>=0){
   const end=writePose(shade,w.shadow,tpl("aoblob"),M4(x,y+.024,z,.54,1,.73,yaw));
   poseRange(shade,w.shadow,end);
  }
 }
}
