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
 populate(sc,ctx,urban){
  const {view,s0,s1,street}=ctx, dense=urban==="darwin_cbd"||!!street;
  const low=GFX.key()==="low", step=dense?19:46, jobs=[];
  // 当たり判定は生成時に確定。先読み中の区画にはまだ頂点を持たない。
  const enqueue=(name,q,yaw,a,b)=>{
   Collide.addPR(name,q.x,q.z,q.y,1);
   jobs.push([name,q.x,q.y,q.z,yaw,a,b]);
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
      enqueue("person",q,yaw,pick(colors,random(6+j)),random(8+j));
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
 update(group,camera){
  const data=group.streetLife;
  if(!data) return;
  const d2=(data.x-camera.position.x)**2+(data.z-camera.position.z)**2;
  if(data.jobs&&d2<(data.range+60)**2){
   const bs=new BatchSet();
   for(const [name,x,y,z,yaw,a,b] of data.jobs){
    if(name==="car") parkedCar(bs,x,y,z,yaw,a,b);
    else sidewalkPerson(bs,x,y,z,yaw,a,b);
   }
   bs.b.solid.noSplit=true; // 区画の中で再分割しない
   data.mesh=bs.toGroup(new THREE.Group());
   group.add(data.mesh);
   data.jobs=null;
  }
  if(data.mesh) data.mesh.visible=d2<data.range**2;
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
