"use strict";
/* Adelaide の街区。実際の建物と裏通りの間を補う。庭、店舗の用途、街路家具は推定。
   道路のチャンクと寿命を合わせ、細部にも走行や植生の乱数は使わない。 */
const AdelaideStreets=(()=>{
 const paint=[0xe9ece8,0x455161,0xd0d0ca,0x87372a,0xefece5,0x243340,0x627783];
 function shrub(bs,p,w,h,seed){
  const col=linCol([0x66703b,0x546c43,0x838342,0x415638][seed%4]);
  PR._leaf(bs,M4(p.x,p.y+h*.44,p.z,w,h,w,seed),col,true);
  contactPatch(bs,p.x,p.y,p.z,w*.86,w*.72);
 }
 // 剪定された街路樹。位置ごとに幹の傾き、枝の高さ、樹冠の密度を変える。
 function tree(bs,p,seed,scale=1){
  const size=(.86+.32*hash2(seed,3))*scale, h=4.2*size;
  const bark=0x837263, col=[0x54673f,0x4c674a,0x6c774a,0x667752][seed%4];
  bs.get("bark").add(tpl("trunk"),M4(p.x,p.y-.24,p.z,.19*size,h+.2,.19*size,seed,.048),linCol(bark));
  for(let j=0;j<4;j++){
   const a=seed+j*2.4, dx=Math.sin(a)*1.34*size, dz=Math.cos(a)*1.34*size;
   const y=h*(.49+j*.095), r=(1.7+hash2(seed,j)*.68)*size;
   addTwig(bs,p.x,p.y+y,p.z,dx,1.66*size,dz,.092*size,linCol(bark));
   PR._leaf(bs,M4(p.x+dx,p.y+y+1.93*size,p.z+dz,r,r*.92,r,a,.14),linCol(col).multiplyScalar(.72+j*.13),true);
  }
  PR._leaf(bs,M4(p.x,p.y+h+1.82*size,p.z,2.25*size,1.83*size,2*size,seed),linCol(col),true);
  contactPatch(bs,p.x,p.y,p.z,2.2*size,1.7*size);
 }
 // 郊外の既存の家。正面は -Z、車庫は +X。玄関と車庫の前は塀を切る。
 function garden(bs,x,y,z,ry,w,d,brick){
  const seed=Math.floor(hash2(x,z)*10000), k=landmarkKit({bs},{x,y,z},ry), edge=-d/2-11.4;
  const light=seed%3===0, trim=light?0xe8e2cc:0x4f5954;
  k.box(0,-.08,edge+5.71,1.25,.17,11.85,seed%2?0xc8b497:0xb6a59a);
  for(const side of [-1,1]){
   const len=w/2-.79, mid=side*(.79+len/2);
   const p=k.point(mid,-.18,edge);
   bs.get("brick").add(boxMetric(len,light ? .48 : .76,.25,2,2),M4(p.x,p.y,p.z,1,1,1,ry),linCol(brick));
   for(const u of [.84,w/2-.13]){
    k.box(side*u,-.15,edge,.34,1.14,.35,brick);
    k.box(side*u,.99,edge,.41,.075,.42,0xddd2b5);
   }
   k.box(mid,light ? .77 : .58,edge,len,.085,.29,trim);
   if(light) for(let j=1;j<9;j++){
    const v=k.point(side*(.79+len*j/9),.565,edge);
    bs.get("solidDS").add(tpl("plane"),M4(v.x,v.y,v.z,.082,.56,1,ry),linCol(trim));
   }
   for(let j=0;j<3;j++) shrub(bs,k.point(side*(1.65+j*1.36),.05,edge+1.02),1.02,.92+.18*((seed+j)%3),seed+j);
  }
  k.box(.84,.74,edge-.2,.32,.11,.09,0x303438);
  if(seed%3!==0)tree(bs,k.point(-w*.29,0,edge+3.1),seed,.8);
 }
 // Main North Road 沿いの店。 角地の横壁にも通りに面した窓、ファシアと庇を回す。
 function corner(ctx,p,ry,H,rel,seed,heading,delta){
  const end=Math.abs(Math.sin(rel))>.84;
  if(!end&&Math.abs(Math.cos(rel))<.84)return;
  const side=end?p.W:p.L, depth=end?p.L:p.W;
  if(depth<6||side<5||H<3.3)return;
  for(const sign of [-1,1]){
   const yaw=ry+(end?(sign===1?0:Math.PI):sign*Math.PI/2);
   if(-Math.cos(yaw+heading)*delta<=0)continue;
   const q={x:p.x+Math.sin(yaw)*(side/2+.08),y:p.y,z:p.z+Math.cos(yaw)*(side/2+.08)};
   const k=landmarkKit(ctx,q,yaw), n=Math.min(6,Math.ceil(depth/6)), bay=depth/n;
   for(let j=0;j<n;j++){
    const a=(j+.5)*bay-depth/2, u=k.point(a,0,0);
    retailFront(ctx.bs,u.x,u.y,u.z,yaw+Math.PI,bay-.35,2.88,(seed+j*3)%12);
    if(H>5.9)retailFront(ctx.bs,u.x,u.y+4,u.z,yaw+Math.PI,Math.min(2.6,bay-.5),1.4,16+j%3);
   }
   k.box(0,3.03,.42,depth,.11,1.04,0xd8d5ca);
   k.box(0,2.91,.93,depth,.34,.11,[0x235251,0x973e2f,0x334759,0x665344][seed%4]);
  }
 }
 // 歩道から建物までの地面を道路の断面に沿わせる。特に歩道端の 3.5 m で 33 cm 下がる。
 function strip(sc,ctx,s,sd,width,near,far,col){
  const {view,bs}=ctx;
  for(let a=near;a<far;){
   const b=Math.min(far,a<3.5?3.5:far), mid=(a+b)/2;
   const q=sc.at(view,s,sd*(view.SHOULDER+mid));
   const rise=sc.groundY(view,s,sd*(view.SHOULDER+b))-sc.groundY(view,s,sd*(view.SHOULDER+a));
   const yaw=-q.h+sd*Math.PI/2;
   bs.get("pavement").add(tpl("plane"),M4(q.x,q.y+.038,q.z,width,Math.hypot(b-a,rise),1,yaw,-Math.PI/2-Math.atan2(rise,b-a)),linCol(col),width/2.1);
   a=b;
  }
 }
 // 既存住宅の門と車庫をそれぞれ歩道につなぎ、出入口の上には植えない。
 function access(sc,ctx,s,off,{w,d}){
  const {view}=ctx, sd=Math.sign(off), gap=Math.abs(off)-view.SHOULDER-d/2-11.4;
  if(gap<.1||gap>9)return;
  for(const [u,width] of [[s,1.25],[s+sd*(w/2+1.8),3.2]]){
   if(u<0||u>=view.road.builtS||sc.brNear(view,u,width/2,sd))continue;
   const q=sc.at(view,u,sd*(view.SHOULDER+gap*.5));
   if(sc.surfHit(ctx,q.x,q.z,width*.5+.3))continue;
   strip(sc,ctx,u,sd,width,0,gap+.25,0xcbbfac);
   (ctx.access||(ctx.access=[])).push({u,sd,half:width*.5+1.25});
  }
 }
 function lot(sc,ctx,s,off,gap,width,shop,seed){
  const {view,bs}=ctx, sd=Math.sign(off), SH=view.SHOULDER;
  if(gap<1.5||gap>25||width<5||sc.waterSite(view,s,off))return;
  const half=Math.min(width*.46,shop?15:8);
  const at=(ds,d)=>sc.capAt(ctx,sc.at(view,s+ds,sd*(SH+d)));
  if(s-half<0||s+half>=view.road.builtS)return;
  for(const dx of [-half,0,half])for(const d of [1,gap*.5,gap]){
   const p=at(dx,d);
   if(!Number.isFinite(p.y)||sc.surfHit(ctx,p.x,p.z,.85)||sc.inRab(view,p.x,p.z)||sc.inStation(ctx.stations,p.x,p.z,1))return;
  }
  if(shop){
   strip(sc,ctx,s,sd,half*2,0,gap+.25,seed%2?0xc6bfb1:0xa19e97);
   const q=at(0,Math.min(3.8,gap*.56)), k=landmarkKit(ctx,q,-q.h+sd*Math.PI/2);
   (ctx.access||(ctx.access=[])).push({u:s,sd,half:half+1});
   if(k.fine&&gap>=4.2)for(const side of [-1,1]){
    const x=(half-.75)*side;
    k.box(x,-.14,0,1.18,.62,.91,0xb7ae9c);
    k.box(x,.47,0,1.03,.04,.8,0x503b2c);
    shrub(bs,k.point(x,.5,0),.82,.92,seed);
   }
   if(gap>=11&&half>4&&k.fine&&typeof Collide!=="undefined"){
    const n=Math.floor(half*2/2.8), p=at(0,gap-3.4);
    const bays=landmarkKit(ctx,p,-p.h+sd*Math.PI/2);
    for(let i=0;i<=n;i++)bays.box((i-n/2)*2.8,.045,0,.079,.015,4.95,0xeee8d2);
    for(let i=0;i<n;i++){
     const v=bays.point((i+.5-n/2)*2.8,.05,0);
     if(hash2(seed,i)>.55||sc.surfHit(ctx,v.x,v.z,2.7)||Collide.test(v.x,v.z,-p.face,5,2.15))continue;
     PR.car(bs,v.x,v.y,v.z,p.face,hash2(i,seed)<.18,paint[(seed+i*3)%paint.length]);
    }
    return true;
   }
  }else if(gap>5){
   strip(sc,ctx,s,sd,1.17,0,gap+.3,0xd6cabc);
   const q=at(0,2.3), k=landmarkKit(ctx,q,-q.h+sd*Math.PI/2);
   for(const side of [-1,1]){
    const w=half-.87;
    k.box(side*(.87+w*.5),-.17,0,w,.93,.24,seed%2?0xb28a69:0x928575);
    k.box(side*(.87+w*.5),.76,0,w,.07,.28,0xe5dcc3);
    if(k.fine) shrub(bs,k.point(side*w*.72,-.12,1.4),1.35,1.46,seed);
   }
  }
 }
 // 道端の空き部分。交差点の角や車道には置かず、既設の柱や車を避ける。
 function verge(sc,ctx){
  const {view,bs,s0,s1}=ctx;
  if(GFX.key()==="low"||!ctx.bOcc)return;
  const origin=view.visOrigin||0, step=23;
  for(let i=Math.floor((s0+origin)/step);i*step-origin<s1;i++)for(const sd of [-1,1]){
   const s=(i+.16+.67*hash2(i,sd*11))*step-origin;
   if(s<s0||s>=s1)continue;
   const km=view.kmOfS(s);
   if(km<2990||km>3024.7||sc.brNear(view,s,1,sd)||sc.pavedSite(view,s,sd*12)||sc.waterSite(view,s,sd*12))continue;
   if(ctx.access&&ctx.access.some(a=>a.sd===sd&&Math.abs(a.u-s)<a.half))continue;
   const seed=Math.floor(hash2(i,sd)*10000), off=sd*(view.SHOULDER+3.65);
   const p=sc.at(view,s,off);
   if(!Number.isFinite(p.y)||sc.surfHit(ctx,p.x,p.z,2.45)||sc.inRab(view,p.x,p.z)||
      sc.reservedLot(ctx,p.x,p.z)||occupied(ctx,p)||Collide.test(p.x,p.z,0,3.3,3.3))continue;
   const k=landmarkKit(ctx,p,-p.h+sd*Math.PI/2);
   const stop=km>=3014&&sd<0&&view.branches.some(b=>b.sJ-s>14&&b.sJ-s<=37);
   if(stop&&!sc.surfHit(ctx,p.x,p.z,4)&&!Collide.test(p.x,p.z,p.h,5.6,3)){
    // 歩道の外に防風板付きのバス停。支柱、時刻表、ベンチと縁取りのある屋根。
    strip(sc,ctx,s,sd,5.35,0,5.1,0xcbc5b8);
    k.box(0,2.52,0,4.9,.12,2.32,0xe1ded2);
    k.box(0,2.41,-1.13,4.9,.18,.09,0xaa342b);
    for(const x of [-2.17,0,2.17])k.box(x,-.2,.83,.1,2.75,.1,0x393f40);
    for(const x of [-1.08,1.08]){
     k.box(x,.51,.83,2.05,1.9,.042,0x719291);
     k.box(x,1.29,.79,2.07,.07,.045,0xe3e4dd);
     k.box(x,-.1,.22,.085,.61,.44,0x484e52);
    }
    k.box(0,.51,.22,3.15,.09,.47,0x999894);
    k.box(2.02,1.15,.72,.41,.82,.06,0xece9d8);
   }else{
    if(seed%5===0||km<3014&&seed%3===0)continue;
    k.box(0,-.2,0,2.25,.33,1.83,0xb1a48d);
    k.box(0,.13,0,2.03,.045,1.65,0x59483c);
    tree(bs,k.point(0,.15,0),seed,.86+.36*hash2(i,sd*35));
    for(const x of [-.72,.72])shrub(bs,k.point(x,.16,-.22),.62,.53,seed);
   }
  }
 }
 function occupied(ctx,p){
  const {cells,CS}=ctx.bOcc;
  return cells.has(Math.floor(p.x/CS)+","+Math.floor(p.z/CS));
 }
 // 実際の裏通りの線分。交差する別の道、角、短い切れ端には駐車させない。
 function sideStreets(sc,ctx,links){
  if(!links||GFX.key()==="low")return;
  const {bs,view}=ctx;
  for(const seg of links){
   const {a,b,w,line,seed}=seg;
   const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
   if(len<8.5||seg.edge)continue;
   const clear=(p,r)=>{
    if(sc.surfHit(ctx,p.x,p.z,r)||sc.inRab(view,p.x,p.z)||sc.reservedLot(ctx,p.x,p.z))return false;
    for(const t of links){
     if(t.line===line)continue;
     const u=t.b.x-t.a.x,v=t.b.z-t.a.z;
     const f=clamp(((p.x-t.a.x)*u+(p.z-t.a.z)*v)/(u*u+v*v),0,1);
     if((p.x-t.a.x-f*u)**2+(p.z-t.a.z-f*v)**2<(t.w+2+r)**2)return false;
    }
    return true;
   };
   const side=seed%2?1:-1;
   const pos=d=>({x:(a.x+b.x)/2-dz*d/len,y:(a.y+b.y)/2,z:(a.z+b.z)/2+dx*d/len});
   if(w===3.7&&seed%100<53){
    const p=pos((w-1.13)*side), yaw=Math.atan2(dx,dz)+(side>0?0:Math.PI);
    if(clear(p,3)&&!Collide.test(p.x,p.z,-yaw,5.4,2.15))
     PR.car(bs,p.x,p.y+.12,p.z,yaw,seed%6===0,paint[seed%paint.length]);
   }
   if(seed%3===0)continue;
   const p=pos(-(w+2.25)*side);
   if(clear(p,1.7)&&!occupied(ctx,p)&&!Collide.test(p.x,p.z,0,2.8,2.8))
    tree(bs,p,seed,.79+.29*hash2(seed,2));
  }
 }
 return {garden,corner,access,lot,verge,sideStreets};
})();
