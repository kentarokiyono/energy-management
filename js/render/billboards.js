"use strict";
/* 沿道広告。提供された展示用ロゴを横8×縦6にまとめ、走行中は1枚を共有する。 */
const RoadAds={
 count:45, cols:8, width:256, height:85, key:"bwsc_road_logos",
 tile(src,i){
  const cv=document.createElement("canvas");
  cv.width=this.width; cv.height=this.height;
  if(src) cv.getContext("2d").drawImage(src,i%this.cols*cv.width,Math.floor(i/this.cols)*cv.height,
   cv.width,cv.height,0,0,cv.width,cv.height);
  return cv;
 },
 async compose(saved){
  if(!Object.keys(saved).length) return this.base;
  const cv=document.createElement("canvas");
  cv.width=this.base.width; cv.height=this.base.height;
  const c=cv.getContext("2d");
  c.drawImage(this.base,0,0);
  for(const [key,data] of Object.entries(saved)){
   const i=Number(key);
   if(!Number.isInteger(i)||i<0||i>=this.count||!/^data:image\/(webp|png);base64,/.test(data)) continue;
   const img=new Image(); img.src=data; await img.decode();
   c.drawImage(img,i%this.cols*this.width,Math.floor(i/this.cols)*this.height,this.width,this.height);
  }
  return cv;
 },
 apply(atlas,saved){
  this.saved=saved;
  if(!this.map){
   this.map=new THREE.Texture();
   this.map.encoding=THREE.sRGBEncoding; this.map.anisotropy=4;
  }
  this.map.image=atlas; this.map.needsUpdate=true;
 },
 load(){
  if(!this.ready) this.ready=this.init().catch(e=>{this.ready=null; throw e;});
  return this.ready;
 },
 async init(){
  const base=new Image();
  base.src="assets/tex/road-ads.webp?v=1"; await base.decode();
  this.base=base;
  try{
   const saved=JSON.parse(localStorage.getItem(this.key)||"{}");
   this.apply(await this.compose(saved),saved);
  }catch(e){ this.apply(base,{}); }
 },
 material(){
  if(!this.mat){
   this.mat=new THREE.MeshLambertMaterial({visible:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
   this.load().then(()=>{
    this.mat.map=this.map; this.mat.visible=true; this.mat.needsUpdate=true;
   }).catch(()=>{ this.mat=null; });
  }
  return this.mat;
 },
 place(sc,ctx,town){
  // チャンクや走行開始位置をまたいでも同じ候補になるよう、起点からの描画距離で区切る。
  const {view,s0,s1}=ctx, step=800;
  for(let i=Math.max(0,Math.floor((view.visOrigin+s0)/step));i*step<view.visOrigin+s1;i++){
   if(!town&&i%3!==1) continue;
   const s=(i+.35+.3*hash2(i,310))*step-view.visOrigin;
   if(s<s0||s>=s1) continue;
   const sd=hash2(i,311)<.5?-1:1, index=(town?i:Math.floor(i/3)+1)%this.count;
   // 1候補につき最大1枚。交差点や混雑した区画では無理に置かない。
   for(const d of [0,11,-11,24,-24,42,-42]){
    if(s+d<s0||s+d>=s1) continue;
    if(this.trySite(sc,ctx,town,index,s+d,sd)||this.trySite(sc,ctx,town,index,s+d,-sd)) break;
   }
  }
 },
 trySite(sc,ctx,town,index,s,sd){
  const {view,signs}=ctx, km=view.kmOfS(s), off=sd*(town?8.4:17), w=town?5.4:7.8;
  if(km<.25||km>TOTAL_KM-.25||sc.csZone(km,off)||sc.brNear(view,s,12,sd)) return false;
  const road=view.roadPoint(s);
  if(road.bh>0||road.deck||sc.pavedSite(view,s,off)||sc.waterSite(view,s,off)||sc.salt(km,off)) return false;
  const q=sc.at(view,s,off), {x,z}=q, r=w/2+.3;
  if(q.blocked||sc.surfHit(ctx,x,z,r)||sc.ovalHit(view,x,z)||!sc.roadClear(view,x,z,s)) return false;
  if(signs.some(m=>(m.position.x-x)**2+(m.position.z-z)**2<22**2)) return false;
  // 同じ長さと幅を渡すと、既存の衝突格子を半径 r の円で調べられる。
  if(typeof Collide!=="undefined"){
   if(Collide.test(x,z,0,2*r,2*r)) return false;
   // 約25 m手前からロゴを隠す街路樹や街灯を避ける。
   const eye=view.roadPoint(Math.max(0,s-25));
   for(const t of [.16,.32,.48]){
    const d=w*(1-t);
    if(Collide.test(x+(eye.x-x)*t,z+(eye.z-z)*t,0,d,d)) return false;
   }
  }
  this.build(ctx,q,-q.h-sd*.32,w,town?2.9:2.2,index,s,town);
  return true;
 },
 build(ctx,q,ry,w,base,index,s,town){
  const h=w/3, cx=Math.cos(ry), sx=Math.sin(ry), solid=ctx.bs.get("solid");
  const box=(u,y,d,a,b,c,color)=>solid.add(tpl("box"),
   M4(q.x+cx*u+sx*d,q.y+y,q.z-sx*u+cx*d,a,b,c,ry),linCol(color));
  // 支柱・台座・裏板・押縁は既存の不透明バッチへ。表だけを標識と同様に描画する。
  for(const u of town?[0]:[-w*.31,w*.31]){
   const t=town ? .28 : .16;
   box(u,-.45,-.24,.58,.68,.58,0x94928b);
   box(u,.18,-.24,t,base+h-.34,.18,0x69747b);
   if(typeof Collide!=="undefined"&&Collide.owner) Collide.circle(q.x+cx*u-sx*.24,q.z-sx*u-cx*.24,.26);
  }
  box(0,base-.06,-.09,w+.12,h+.12,.14,0x454e53);
  for(const y of [base-.06,base+h]) box(0,y,-.035,w+.12,.06,.13,0x9ea4a5);
  const geo=new THREE.PlaneGeometry(w,h), uv=geo.attributes.uv;
  // アトラスの各区画から2px内側を読む。上下を含め、ロゴの縦横比は実寸で合わせてある。
  const x=index%this.cols*this.width, y=Math.floor(index/this.cols)*this.height;
  for(let i=0;i<uv.count;i++) uv.setXY(i,
   (x+2+(this.width-4)*uv.getX(i))/2048,1-(y+2+(this.height-4)*(1-uv.getY(i)))/512);
  const face=new THREE.Mesh(geo,this.material());
  face.rotation.y=ry; face.position.set(q.x,q.y+base+h/2,q.z);
  face.receiveShadow=true; face.userData.roadAd={s,index,town};
  ctx.signs.push(face);
 }
};
