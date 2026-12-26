"use strict";
/* Adelaide. ルートの位置合わせは tools/fix_adelaide_tail.py、建物の座標・高さは
   js/data/route-buildings.js の Overture Maps データを使用。立面・材質は近似。
   https://en.wikipedia.org/wiki/Adelaide_Botanic_Garden#Bicentennial_Conservatory
   https://en.wikipedia.org/wiki/National_Wine_Centre_of_Australia */
const Adelaide=(()=>{
 // 温室のレンズ形のガラス屋根。棟を少し偏らせ、両端へ向かってアーチを絞る。

 function conservatory(ctx,q,yaw,w,d){
  const {box,rod,fine}=landmarkKit(ctx,q,yaw), h=27;
  const nx=fine?18:8, nz=fine?12:8, positions=[], colors=[];
  const at=(i,j)=>{
   const x=2*i/nx-1, t=j/nz*Math.PI;
   const taper=Math.sqrt(1-.96*x*x);
   return [x*w*.5,1+(h-1)*Math.sin(t)*taper,
    d*.48*taper*(Math.cos(t)+.16*Math.sin(t))];
  };
  const tri=(a,b,c,col)=>{
   const rgb=linCol(col);
   for(const v of [a,b,c]){ positions.push(...v); colors.push(rgb.r,rgb.g,rgb.b); }
  };
  for(let i=0;i<=nx;i++){
   for(let j=0;j<nz;j++){
    const a=at(i,j), b=at(i,j+1);
    if(i<nx){
     const c=at(i+1,j), e=at(i+1,j+1);
     const col=[0x88b3ba,0x75a2aa,0x9fbfc6,0x95b7bd][(i*7+j*3)%4];
     tri(a,c,b,col);tri(c,e,b,col);
     if(j%2===0) rod(a,c,.105,0xbfc5c2,"cyl5");
    }
    rod(a,b,.18,0xf4f4e6,"cyl5");
    if(!i||i===nx){
     const center=[a[0],1,0], color=0x567b81;
     if(i)tri(center,b,a,color);else tri(center,a,b,color);
    }
   }
   for(const j of [0,nz]){
    const [x,y,z]=at(i,j);
    box(x,-.35,z,.48,y+.4,.48,0x9caaa7);
   }
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
  geo.setAttribute("color",new THREE.Float32BufferAttribute(colors,3));
  const roof=_tpl(geo);
  ctx.bs.get("glass").add(roof,M4(q.x,q.y,q.z,1,1,1,yaw),linCol(0xffffff));
  {
   // 両端の短い地際にも基礎を回す
   for(let i=0;i<nx;i++){
    const [x,,z]=at(i+.5,0);
    box(x,-.55,0,w/nx+.03,1.6,z*2,0x49615b);
   }
  }
 }
 // Hackney Road の入口。旧 Municipal Tramways Trust 本部 (Goodman Building) と
 // Tram Barn A (State Herbarium of South Australia)。正面は建物の短辺。
 function gate(ctx,q,yaw,w,d,barn){
  const k=landmarkKit(ctx,q,yaw), {box,part,fine}=k;
  const brick=0x994b37, trim=0xe8c59a, roof=0x544744, glass=0x33454e, z=d/2, h=barn?6:10;
  const wall=(x,y,Z,W,H,D,col)=>{
   const p=k.point(x,y,Z);
   ctx.bs.get("storeBrick").add(boxMetric(W,H,D,2,2),M4(p.x,p.y,p.z,1,1,1,yaw),linCol(col));
  };
  wall(0,-.55,-1,w,h+.55,d-2,brick);
  if(barn){
   const n=5,bay=w/n;
   for(let i=0;i<n;i++){
    const x=(i-2)*bay;
    part("gable",x,h,0,bay+.1,1.85,d,roof);
    box(x,0,z-1.96,bay-.6,h-.52,.16,glass);
    for(const j of [-1,1]) box(x+j*bay/2,-.15,z-1.85,.43,h+.63,.68,trim);
    for(const y of [1.1,4.9,5.65])box(x,y,z-1.76,bay,.13,.21,trim);
    if(fine)for(const j of [-1,0,1])box(x+j*bay/4,0,z-1.85,.11,h,.12,trim);
   }
   for(const s of [-1,1])for(let j=0;j<12;j++){
    const t=(j+.5)*d/12-z;
    box(s*w/2,.92,t,.19,3.9,d/12-.65,glass);
    box(s*w/2,4.7,t,.26,.24,d/12,trim);
   }
  }else{
   part("hiproof",0,h,-1,w+.6,3.8,d-1,roof);
   for(const s of [-1,1]){
    const x=s*w*.31;
    wall(x,0,z-4.1,w*.25,11.3,4.6,brick);
    part("gable",x,11.28,z-4.1,w*.26,3,5,brick);
    box(x,8.6,z-1.7,2.6,1.82,.12,trim);
    for(const j of [-1,1])box(x+j*.56,8.8,z-1.56,.89,1.43,.12,glass);
    for(const t of [-.29,.17])box(s*w*.36,h,t*d,1.08,4.3,1.3,brick);
   }
   for(const y of [.1,4.2,8.15]){
    box(0,y,z-1,w+.3,.31,2.6,trim);
    if(y>1)box(0,y+.31,z+.14,w,.34,.24,brick);
   }
   for(let i=0;i<=8;i++){
    const x=w*(i/8-.5);
    box(x,-.3,z,.46,8.65,.46,trim);
    if(i<8) for(const y of [.6,4.85])box(x+w/16,y,z-1.95,1.9,2.9,.22,glass);
   }
   for(const s of [-1,1])for(let i=0;i<9;i++){
    const t=(i+.5)*(d-2)/9-z;
    for(const y of [1,5.15])box(s*w/2,y,t,.14,2.3,1.78,glass);
    box(s*w/2,3.3,t,.35,.16,2.12,trim);
   }
   box(0,0,z+.16,3.6,3.4,.32,glass);
   box(0,3.25,z+.35,4.4,.4,.67,trim);
   part("gable",0,3.65,z+.35,4.5,.92,.74,brick);
  }
 }
 // National Wine Centre。湾曲した外壁、樽のたがを思わせるリブとガラスのエントランス。
 function wine(ctx,q,yaw,L,W){
  const k=landmarkKit(ctx,q,yaw), {box,rod,tilt}=k, w=L*.84,d=W*.72;
  const timber=0xac5528, frame=0x5b5148;
  box(0,-.65,0,w,5.4,d,0xab704a);
  box(0,4.7,0,w*.96,6.9,d*.93,0x28424d);
  for(const side of [-1,1]){
   const edge=t=>[side*(w/2+3.7*Math.sin(t*2.65)),t*16];
   for(let i=0;i<9;i++){
    const [x,y]=edge(i/9),[X,Y]=edge((i+1)/9);
    tilt((x+X)/2,(y+Y)/2,0,.28,Math.hypot(x-X,y-Y)+.05,d+2,side>0?timber:0xb18967,0,Math.atan2(x-X,Y-y));
    for(let j=-3;j<=3;j++)rod([x,y,j*d/6],[X,Y,j*d/6],.21,frame,"cyl5");
   }
  }
  box(0,11.59,0,w+3,.61,d+2,0xb4b3ae);
  for(let i=-6;i<=6;i++){
   box(i*w/13,4.7,d*.47,.23,7,.6,frame);
   box(i*w/13,11,-.4,.28,1.5,d+5,frame);
  }
  box(0,.1,d*.49,w*.38,10.7,2.5,timber);
  box(0,.1,d*.53,w*.31,10,1.65,0x3e5259);
  for(let i=-3;i<=3;i++)box(i*w*.05,0,d*.56,.19,10,.24,frame);
  box(0,4.6,d*.57,w*.45,.45,6,0xb6b7b2);
  for(const s of [-1,1])box(s*w*.2,0,d*.66,.32,4.65,.32,frame);
 }
 // 同じ地物の複数の矩形を一つの外観にまとめる。衝突と植生の除外は元の区画のまま。
 function special(ctx,row,q,ry){
  const [km,off,L,W]=row;
  if(km===3025.206&&off===203.3) conservatory(ctx,q,ry,L,W);
  else if(km===3025.514&&off===90.8) wine(ctx,q,ry+Math.PI,L,W);
  else if(km===3025.266&&off===111.3) gate(ctx,q,ry+Math.PI/2,W,L,true);
  else if(km===3025.309&&off===81.9) gate(ctx,q,ry+Math.PI/2,W,L,false);
  else return false;
  return true;
 }
 // 道と直角に長い店・住宅の、道路を向いた妻側。長辺の正面だけでは車道から無窓に見える。
 function frontage(ctx,p,ry,H,shop,rel){
  const yaw=ry+(Math.sin(rel)*Math.cos(rel)<0?Math.PI/2:-Math.PI/2);
  const x=p.x+Math.sin(yaw)*(p.L/2+.05), z=p.z+Math.cos(yaw)*(p.L/2+.05);
  const k=landmarkKit(ctx,{x,y:p.y,z},yaw), n=Math.max(1,Math.floor(p.W/(shop?6:4.5))), width=p.W/n;
  for(let j=0;j<n;j++){
   const a=(j+.5)*width-p.W/2, v=k.point(a,0,0);
   retailFront(ctx.bs,v.x,p.y+(shop?0:.85),v.z,yaw+Math.PI,shop?width-.15:2.1,shop?Math.min(3.45,H-.25):1.45,shop?(j+Math.floor(p.W))%12:16+j%3);
  }
  if(shop){
   k.box(0,3.2,.72,p.W,.18,1.6,0xebe2cf);
   k.box(0,3.16,1.52,p.W,.43,.12,[0x935036,0x2b5559,0x3b465a][Math.floor(p.L)%3]);
  }else if(k.fine){
   k.box(0,2.36,.33,p.W*.86,.13,.8,0xe4d9c4);
   for(const s of [-1,1])k.box(s*p.W*.41,-.2,.58,.1,2.62,.1,0x57493f);
  }
 }
 // 倍速区間では全棟を実寸で並べると重なる。道路沿いの区画ごとに元データから代表を選ぶ。
 // 交差点の等倍区間と公園は対象外。画質で変えるのは外観だけ。
 function suburbs(sc,ctx){
  const {view,bs,kmA,kmB,s0,s1}=ctx, B=ROUTE_BUILDINGS;
  if(Route.base<=1||kmB<2985||kmA>=3014) return;
  const lots=new Map();
  let lo=0,hi=B.length;
  while(lo<hi){const m=(lo+hi)>>1;if(B[m][0]<Math.max(2985,kmA))lo=m+1;else hi=m;}
  for(let i=lo;i<B.length&&B[i][0]<Math.min(3014,kmB);i++){
   const row=B[i], [km,off,L,W]=row;
   if(Math.abs(off)>540||Math.abs(off)<16||L*W<62||sc.realBld(km)) continue;
   const s=view.sOfKm(km), key=Math.floor(s/17)+":"+Math.floor(off/19);
   if(s<s0||s>=s1||lots.has(key)) continue;
   lots.set(key,row);
  }
  for(const [km,off,L,W,rel,height,cls] of lots.values()){
   const s=view.sOfKm(km), q=sc.at(view,s,off);
   const shed=cls===3||cls===4||L*W>480;
   const w=clamp(L,8,shed?29:15), d=clamp(W,6,shed?20:13), r=Math.hypot(w,d)*.5+.5;
   if(!Number.isFinite(q.y)||sc.pavedSite(view,s,off)||sc.waterSite(view,s,off)||
      sc.inStation(ctx.stations,q.x,q.z,r)||sc.surfHit(ctx,q.x,q.z,r)||sc.mainHit(view,q.x,q.z,r)||
      sc.realBld(view.kmOfS(s-r))||sc.realBld(view.kmOfS(s+r))||!sc.bldFree(q.x,q.z,r,ctx.grp))continue;
   const h=clamp(height>0?height*.8:shed?6:3,shed?4:2.8,shed?10:5.8);
   const yaw=Math.PI/2-q.h-rel, seed=Math.round(km*1000+Math.abs(off));
   bs.get(shed?"corr":"brick").add(boxMetric(w,h+.72,d,2,2),M4(q.x,q.y-.72,q.z,1,1,1,yaw),
    linCol(shed?0xc8c5bc:[0xaa7253,0xd1ac88,0xbe805e,0xdec3ab][seed%4]));
   bs.get(shed?"corr":"tile").add(tpl(shed?"gable":"hiproof"),M4(q.x,q.y+h,q.z,d+.5,shed?1.3:1.95,w+.5,yaw+Math.PI/2),
    linCol(shed?0xb4b4b0:[0x803f2c,0x6c655e,0x9c5636,0x534c4a,0xadaca5][seed%5]),4);
   if(Math.abs(off)<88){
    const side=Math.sign(off), end=Math.abs(Math.sin(rel))>.71;
    const angle=end?yaw+-Math.sign(Math.sin(rel)*side)*Math.PI/2:yaw+(Math.cos(rel)*side>0?Math.PI:0);
    const depth=end?w:d, width=end?d:w;
    const k=landmarkKit(ctx,q,angle);
    for(const f of [-.28,.28]){
     const v=k.point(f*width,0,depth/2+.04);
     retailFront(bs,v.x,q.y+(shed?.04:.88),v.z,angle+Math.PI,width*.34,shed?3.35:1.32,shed?seed%12:16+seed%3);
    }
   }
   if(typeof Collide!=="undefined"&&Collide.owner!=null) Collide.box(q.x,q.z,Math.PI/2-yaw,w,d);
   const occ=ctx.bOcc;
   for(let a=-w/2;a<w/2;a+=occ.CS)for(let b=-d/2;b<d/2;b+=occ.CS){
    const x=q.x+a*Math.cos(yaw)+b*Math.sin(yaw),z=q.z-a*Math.sin(yaw)+b*Math.cos(yaw);
    occ.cells.add(Math.floor(x/occ.CS)+","+Math.floor(z/occ.CS));
   }
  }
 }
 // 40 m 以上は北からも見える。ゴール区画だけに入れると遅れて出るので道路ごとに一度だけ作る。
 // 地形は標高差があるため基部を地面の中まで延ばし、屋上の高さは元データに合わせる。
 function skyline(view,kmB){
  const road=view.road;
  if(road.cbd||kmB<3023.7||typeof ROUTE_SKYLINE==="undefined"||!Geo.shape||road.builtS<130) return;
  const s=clamp(view.sOfKm(3025.5),60,road.builtS-60), km=view.kmOfS(s), base=view.roadPoint(s);
  const a=view.roadPoint(s-50), b=view.roadPoint(s+50), rot=Math.atan2(b.x-a.x,a.z-b.z)-Geo.sBearing(km,.05);
  const la0=Geo.f(Geo.SLA,Geo.ss,km), lo0=Geo.f(Geo.SLO,Geo.ss,km), kx=111320*Math.cos(la0*Math.PI/180);
  const cos=Math.cos(rot), sin=Math.sin(rot), bs=new BatchSet(), low=GFX.key()==="low";
  for(const [la,lo,w,d,ang,h] of ROUTE_SKYLINE){
   if(h<40||low&&h<70) continue;
   const east=(lo-lo0)*kx, north=(la-la0)*110950;
   const x=base.x+east*cos+north*sin,z=base.z+east*sin-north*cos,yaw=Math.PI/2-ang-rot;
   const seed=Math.round(Math.abs(lo*10000+la*10000)), resi=seed%3===0;
   const tint=[0xc3ccd3,0x8ba6b3,0xe6d9c8,0xd2dadd,0x9eadaf][seed%5];
   const shell=(y,H,L,D,c)=>bs.get(resi?"resi":"office").add(floorBox(L,H,D,resi),M4(x,base.y+y,z,1,1,1,yaw),linCol(c));
   const box=(y,H,L,D,c)=>bs.get("solid").add(tpl("box"),M4(x,base.y+y,z,L,H,D,yaw),linCol(c));
   if(h<75||low){ shell(-14,h+14,w,d,tint);continue; }
   const podium=9+seed%10, crown=3+seed%5;
   shell(-14,podium+14,w,d,0xcbb9a7);
   shell(podium,h-podium-crown,.93*w,.93*d,tint);
   box(h-crown-.5,.85,.96*w,.96*d,0xd8d6cd);
   box(h-crown,crown,w*(seed%2?.71:.53),d*.64,seed%2?0x556673:0xb6b8b4);
   for(const side of [-1,1]){
    const u=side*w*.44;
    bs.get("solid").add(tpl("box"),M4(x+u*Math.cos(yaw),base.y+podium,z-u*Math.sin(yaw),1.1,h-podium-crown+1,.95*d,yaw),linCol(0xe6ddd1));
   }
  }
  const group=bs.toGroup(new THREE.Group()); group.name="Adelaide CBD";
  for(const m of group.children) m.castShadow=m.receiveShadow=false;
  road.cbd=group;
  view.scene.add(group);
 }
 function release(view){
  const road=view.road;
  if(!road||!road.cbd)return;
  view.scene.remove(road.cbd);
  for(const m of road.cbd.children)m.geometry.dispose();
  road.cbd=null;
 }
 // Hackney Road 西側。公園の空地には家を置かず、植え込み、並木、歩道と低い柵を通す。
 function gardens(sc,ctx){
  const {view,s0,s1,bs,bOcc}=ctx, start=Math.max(s0,view.sOfKm(3024.8)), end=Math.min(s1,view.sOfKm(3025.78));
  if(start>=end||!bOcc)return;
  const free=(s,u,r)=>{
   const p=sc.capAt(ctx,sc.at(view,s,u));
   if(p.blocked||!Number.isFinite(p.y)||sc.surfHit(ctx,p.x,p.z,r)||sc.waterSite(view,s,u))return null;
   for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)
    if(bOcc.cells.has((Math.floor(p.x/bOcc.CS)+a)+","+(Math.floor(p.z/bOcc.CS)+b)))return null;
   return p;
  };
  const seed=_rngState,watered=PR.watered;
  try{
   PR.watered=true;
   for(let s=Math.ceil(start/16)*16;s<end;s+=16){
    srand(Math.round(view.kmOfS(s)*1000));
    for(const off of [24,49,128,180,238]){
     const p=free(s,off+rndr(-5,6),3);
     if(!p||rnd()<.24)continue;
     PR.tree(bs,p.x,p.y-.15,p.z,rnd()<.32?"redgum":"mango",rndr(.85,1.38),1);
    }
   }
  }finally{ _rngState=seed;PR.watered=watered; }
  for(let s=Math.ceil(start/5)*5;s<end;s+=5){
   const p=free(s,view.SHOULDER+6,3.2);
   if(!p||sc.brNear(view,s,4,1))continue;
   const k=landmarkKit(ctx,p,-p.h);
   k.box(0,-.2,0,2.45,.25,5.04,0xc4a586);
   k.box(1.55,-.22,0,.2,1.38,.2,0x544537);
   for(const y of [.46,1])k.box(1.55,y,0,.08,.065,5.04,0x554b40);
   if(k.fine)for(let j=0;j<3;j++) PR._leaf(bs,M4(p.x+p.nx*2.9+p.fx*(j-1)*1.6,p.y+.46,p.z+p.nz*2.9+p.fz*(j-1)*1.6,1.45,.86,1.45,j),linCol(0x66743b),true);
  }
 }
 // 最遠の低層棟。壁と屋根を同じ型の頂点色で分け、底面・雨樋・窓を作らない。
 const blocks=[];
 function distant(bs,x,y,z,ry,L,W,H){
  const seed=Math.floor((Math.abs(x)+Math.abs(z))*17)%5;
  if(!blocks[seed]){
   const t=tpl("box"),p=[],n=[],uv=[],c=[];
   const wall=linCol([0xaf8068,0xb0a99f,0xb49072,0xdbcfb6,0xc6bba7][seed]).clone();
   const roof=linCol([0x734335,0xb5b3ad,0x645656,0x777879,0x92756a][seed]);
   for(let i=0;i<t.p.length;i+=3){
    if(t.n[i+1]<-.5)continue;
    const col=t.n[i+1]>.5?roof:wall;
    p.push(t.p[i],t.p[i+1],t.p[i+2]);n.push(t.n[i],t.n[i+1],t.n[i+2]);uv.push(0,0);
    c.push(col.r,col.g,col.b);
   }
   blocks[seed]={p,n,uv,c};
  }
  bs.get("solid").add(blocks[seed],M4(x,y-.6,z,L,H+.96,W,ry),linCol(0xffffff));
 }
 // Main North Road の Sefton Plaza。列の中心を道路の距離で決めて区画の境界で重複させない。
 function arcade(ctx,p,yb,ry){
  const bs=ctx.bs;
  for(const angle of [ry+Math.PI/2,ry+Math.PI]){
   const end=angle===ry+Math.PI/2, w=end?p.W:p.L, d=end?p.L:p.W;
   const k=landmarkKit(ctx,{x:p.x,y:yb,z:p.z},angle);
   k.box(0,4.3,d/2+1.5,w,.38,3.25,0x40464e);
   k.box(0,4.5,d/2+3,w,.8,.22,0xcfc9b7);
   for(let j=0; j<8; j++){
    const v=k.point(w*((j+.5)/8-.5),0,d/2+.07);
    retailFront(bs,v.x,v.y,v.z,angle+Math.PI,w/8-.1,4.2,j);
    k.box(w*(j/8-.5),-.32,d/2+2.8,.22,4.7,.22,0x303640);
   }
  }
 }
 function plaza(sc,ctx){
  const {view,s0,s1,bs,bOcc}=ctx, s=view.sOfKm(3019.4);
  if(!bOcc||s1<=s-55||s0>=s+45)return;
  const cars=[0xe5e5e3,0xa5a7a9,0x3d4953,0xf4f0e8,0x5e2730,0x465566,0x264662];
  for(let j=-17;j<=14;j++){
   const u=s+3*j;
   if(u<s0||u>=s1||Math.abs(j)<2||j===-10||j===9) continue;
   for(const off of [-17,-30,-42]){
    const q=sc.at(view,u,off);
    if(q.blocked||!Number.isFinite(q.y)||sc.surfHit(ctx,q.x,q.z,3.6)||sc.mainHit(view,q.x,q.z,4))continue;
    let hit=false;
    for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)
     if(bOcc.cells.has((Math.floor(q.x/bOcc.CS)+a)+","+(Math.floor(q.z/bOcc.CS)+b)))hit=true;
    if(hit||typeof Collide!=="undefined"&&Collide.test(q.x,q.z,q.h,2.55,5.4))continue;
    const k=landmarkKit(ctx,q,-q.h), seed=Math.abs(j*29+off*13);
    k.box(0,.022,1.47,5.1,.023,.08,0xeae3d0);
    if(seed%7<2||!k.fine) continue;
    PR.car(bs,q.x,q.y,q.z,q.face+(seed%5===1?Math.PI:0),seed%4===2,cars[seed%cars.length]);
   }
  }
 }
 return {special,suburbs,skyline,release,frontage,gardens,distant,plaza,arcade};
})();
