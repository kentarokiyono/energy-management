"use strict";
// node tests/scenery.js — GPU なしで距離切替・衝突変形・カメラ切替を検証
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm");
const THREE=require("../js/lib/three.min.js"), mat=new THREE.MeshStandardMaterial();
const ctx=vm.createContext({THREE, SceneMats:{get:()=>({mat,cast:true})},
 P:{look:"real"}, PHOTO:{use:()=>true}, GFX:{key:()=>"high"}, VR:{on:()=>false}});
for(const name of ["biome","look","geobatch","landmarks","adelaide","carnival","road-vehicles","road-train","props","crash","grass"]){
 vm.runInContext(fs.readFileSync(require.resolve("../js/render/"+name+".js"),"utf8"),ctx,{filename:name});
}
const {PR,BatchSet,MoundBatch,Crash,Grass,srand}=vm.runInContext("({PR,BatchSet,MoundBatch,Crash,Grass,srand})",ctx);
const group=new THREE.Group(), bs=new BatchSet(), camera=new THREE.PerspectiveCamera(70,16/9,0.1,3000);
srand(123);
PR.termite(bs,30,0,30);
bs.toGroup(group);
assert.equal(group.mounds.length,1);
const g=group.mounds[0].geometry, pos=g.attributes.position, near=g.drawRange.count;
for(const i of g.index.array) assert.ok(i<pos.count);
assert.equal(near/3,3*814+4*320);
const original=pos.array.slice();
Crash.crumble(group,30,30,0,2,0.4,1,0);
assert.notDeepEqual(pos.array,original);
const broken=pos.array.slice();
camera.position.set(0,0,900);
MoundBatch.update(group,camera);
assert.equal(g.drawRange.start,near);
assert.equal(g.drawRange.count/3,3*209);
camera.position.set(30,1,30);
MoundBatch.update(group,camera);
assert.equal(g.drawRange.start,0);
assert.equal(g.drawRange.count,near);
assert.deepEqual(pos.array,broken);

const view={camera,cam:0};
camera.position.set(0,0,0);
Grass._setView(view);
assert.equal(Grass._outside(0,0,-100),false);
assert.equal(Grass._outside(0,0,100),true);
Grass.dirty=false;
camera.rotateY(Math.PI);
Grass._setView(view);
assert.ok(Grass.dirty);
assert.equal(Grass._outside(0,0,100),false);
view.cam=2; view.rearRT={};
Grass._setView(view);
assert.equal(Grass._cull,false);
view.cam=0; ctx.VR.on=()=>true;
Grass._setView(view);
assert.equal(Grass._cull,false);
console.log("PASS アリ塚の距離切替・変形、草の視野判定・後方カメラ・VR");

// GPU 時間の外れ値・非同期読み取り・固定画質への復帰
vm.runInContext(fs.readFileSync(require.resolve("../js/render/scene-budget.js"),"utf8"),ctx);
const budget=vm.runInContext("SceneBudget",ctx);
for(const ms of [11,10,11,100,10,10,10,10,10]) budget.sample(ms);
assert.equal(budget.level,0);
for(let i=0;i<18;i++) budget.sample(23);
assert.equal(budget.level,2);
for(let i=0;i<26;i++) budget.sample(9);
assert.equal(budget.level,2);
budget.sample(9);
assert.equal(budget.level,1);
budget.clear();
let ready=false,disjoint=false,reads=0,active=false;
ctx.VR.on=()=>false;
ctx.GFX.auto=()=>true;
const gl={
 QUERY_RESULT_AVAILABLE:1,QUERY_RESULT:2,
 getExtension:()=>({TIME_ELAPSED_EXT:3,GPU_DISJOINT_EXT:4}),
 isContextLost:()=>false,getParameter:()=>disjoint,getQuery:()=>active,
 createQuery:()=>({}),deleteQuery(){},beginQuery(){active=true;},endQuery(){active=false;},
 getQueryParameter(q,k){ if(k===1) return ready; reads++; return 21000000; }
};
const frame=()=>{ if(budget.begin({getContext:()=>gl,capabilities:{isWebGL2:true}})) budget.end(); };
for(let i=0;i<24;i++) frame();
assert.equal(reads,0);
ready=true;
for(let i=0;i<72;i++) frame();
assert.equal(budget.level,1);
disjoint=true;
for(let i=0;i<8;i++) frame();
assert.equal(budget.pending,null);
ctx.GFX.auto=()=>false;
frame();
assert.equal(budget.level,0);
assert.equal(active,false);
console.log("PASS 自動画質の負荷判定・非同期計測・固定画質");

// 先読みを分割しても行列・色・索引・景観の乱数は同じ。近づいたら時間枠を待たず完成
ctx.performance={now:()=>0};
const StreamBatch=vm.runInContext("StreamBatch",ctx);
const streamed=new THREE.Group(), delayed=new StreamBatch();
srand(123);
PR.termite(delayed,30,0,30);
delayed.toGroup(streamed);
const road={chunks:[{mesh:streamed,startS:1500}]};
StreamBatch.advance(road,0,0);
assert.ok(streamed.buildSteps&&!streamed.mounds);
StreamBatch.advance(road,1000,0);
assert.ok(!streamed.buildSteps);
const expanded=streamed.mounds[0].geometry;
assert.deepEqual(expanded.attributes.position.array,original);
assert.deepEqual(expanded.index.array,g.index.array);
assert.deepEqual(expanded.attributes.color.array,g.attributes.color.array);
console.log("PASS 分割生成の位置・色・索引と近距離への移動");

// 旧実装と同じ向き・実寸の UV。±Y 面だけ縦方向が奥行きになる。
const {boxMetric,_tpl,tpl}=vm.runInContext("({boxMetric,_tpl,tpl})",ctx);
for(const [w,h,d,u,v] of [[6,7,3,6,7],[9.8,3.6,.06,8,4],[13.75,15.2,19,2,2]]){
 const ref=new THREE.BoxGeometry(w,h,d); ref.translate(0,h/2,0);
 const uv=ref.attributes.uv, dims=[[d,h],[d,h],[w,d],[w,d],[w,h],[w,h]];
 for(let i=0;i<uv.count;i++){
  const [dx,dy]=dims[Math.floor(i/4)];
  uv.setXY(i,uv.getX(i)*dx/u,uv.getY(i)*dy/v);
 }
 const got=boxMetric(w,h,d,u,v), want=_tpl(ref);
 for(const attr of ["p","n","uv"]){
  assert.equal(got[attr].length,want[attr].length);
  assert.ok(got[attr].every((x,i)=>Math.abs(x-want[attr][i])<1e-5));
 }
}
assert.equal(tpl("stripe").p.length,18);
assert.ok(tpl("stripe").p.every((x,i)=>i%3!==1||x===.5));
console.log("PASS 建物の頂点・法線・実寸 UV と白線の高さ");

{
 const Probe=vm.runInContext(fs.readFileSync(require.resolve("../js/render/yata-reflections.js"),"utf8")+"\nYataReflections",ctx);
 const probe=new Probe(), texture=probe.map.value, {data,width}=texture.image;
 const car=new THREE.Group(), mesh=new THREE.Group();
 const view={s:100,car,road:{chunks:[{mesh,startS:0,endS:200}]}};
 const wall={x:-20,y:0,z:0,w:8,d:10,h:9,ry:0};
 mesh.userData.reflectors=[wall];
 const rng=vm.runInContext("_rngState",ctx);
 probe.update(view,0);
 // 西側の壁が経度の継ぎ目をまたぎ、真上と反対側は空のまま。
 const at=(x,y)=>data[(y*width+x)*4];
 assert.ok(probe.active.value&&at(0,6)&&at(width-1,6));
 assert.equal(at(width/2,6),0);
 assert.equal(at(0,90),0);
 const version=texture.version;
 car.position.z=1;
 probe.update(view,25);
 assert.equal(texture.version,version);
 probe.update(view,90);
 assert.equal(texture.version,version+1);
 probe.update(view,200);
 assert.equal(texture.version,version+1);
 car.position.x=-40;
 probe.update(view,201);
 assert.ok(!at(0,6)&&at(width/2,6));
 const prev=ctx.GFX.key;
 ctx.GFX.key=()=>"mid";
 probe.update(view,280);
 assert.equal(probe.active.value,false);
 ctx.GFX.key=prev;
 probe.update(view,281);
 assert.equal(probe.active.value,true);
 // 同じ地点でも新しいコースの木だけを拾い、前の建物を残さない。
 mesh.userData.reflectors=[{x:-40,y:0,z:14,w:6,d:0,h:9,ry:0,palm:true}];
 view.road={chunks:view.road.chunks};
 probe.update(view,282);
 assert.ok(at(width*3/4,45)&&!at(width/2,6));
 view.road={chunks:[]};
 probe.update(view,283);
 assert.equal(probe.active.value,false);
 assert.equal(vm.runInContext("_rngState",ctx),rng);
 let disposed=false;
 texture.addEventListener("dispose",()=>{disposed=true;});
 probe.dispose();
 assert.ok(disposed&&!probe.map.value);
}
console.log("PASS 自車の映り込みの方位、更新間隔、コース移動、画質低下と解放");

vm.runInContext(fs.readFileSync(require.resolve("../js/render/darwin.js"),"utf8"),ctx);
vm.runInContext(fs.readFileSync(require.resolve("../js/render/scenery.js"),"utf8"),ctx);
const scenery=vm.runInContext("Scenery",ctx);
{
 // 1090 km が区画の境界に来ても、入口の奥の主岩群は片方だけに出る。
 const site=Object.create(scenery), v={SHOULDER:8,sOfKm:k=>(k-1090)*1000+95};
 site.kmOfS=()=>0; // 背景の散布を除いて主岩群だけを検査
 site.at=(_,s,x)=>({x,y:0,z:-s,h:0,nx:1,nz:0,fx:0,fz:-1});
 const make=level=>{
  ctx.GFX.key=()=>level;
  const group=new THREE.Group(), bs=new StreamBatch(), collisions=[];
  ctx.Collide={owner:group,circle:(x,z,r)=>{collisions.push([x,z,r]);return {};}};
  const part={view:v,bs,kmA:1089,kmB:1091};
  site.features({...part,s0:0,s1:100});
  assert.equal(bs.jobs.size,0);
  site.features({...part,s0:100,s1:200});
  delete ctx.Collide;
  assert.equal(collisions.length,7);
  for(const [x,z,r] of collisions) assert.ok(x+r<-v.SHOULDER);
  bs.toGroup(group);
  StreamBatch.advance({chunks:[{mesh:group,startS:100}]},0,0);
  assert.equal(group.mounds.length,1);
  const g=group.mounds[0].geometry, p=g.attributes.position;
  for(const i of g.index.array) assert.ok(i<p.count);
  for(let i=0;i<p.count;i++) assert.ok(p.getX(i)<-v.SHOULDER);
  g.computeBoundingBox();
  assert.ok(g.boundingBox.max.y>6&&g.boundingBox.max.y<7);
  const near=g.drawRange.count/3;
  camera.position.set(0,0,900); MoundBatch.update(group,camera);
  const far=g.drawRange.count/3;
  camera.position.set(0,0,-100); MoundBatch.update(group,camera);
  assert.equal(g.drawRange.count/3,near);
  return [near,far];
 };
 assert.deepEqual(make("low"),[9*224,9*48]);
 assert.deepEqual(make("high"),[4*528+3*360+2*224+18*48,4*120+3*80+2*48+18*8]);
 console.log("PASS カールー・カールーの区画境界・道路との間隔・岩の高さと距離別の面数");
}
const stripView={SEG:1,road:{builtS:5},roadPoint:s=>({x:0,y:0,z:-s,h:0}),maxCurv:()=>[0,0]};
const cols=[-5,-1,2,5].map((off,i)=>({off,breakBefore:i===2}));
const strip=scenery.ribbon(stripView,0,2,cols,mat,()=>({at:()=>({y:0,c:new THREE.Color()})})).geometry;
assert.equal(strip.index.count,24);
for(let i=0;i<strip.index.count;i+=3){
 const xs=[0,1,2].map(k=>strip.attributes.position.getX(strip.index.getX(i+k)));
 assert.ok(xs.every(x=>x<0)||xs.every(x=>x>0));
}
const block={grp:new THREE.Group(),surfaces:new Map()}, asphalt=new THREE.MeshLambertMaterial({vertexColors:true});
for(const x of [0,10]) scenery.branchSurface(block,asphalt,[x,0,0,x+1,0,0,x,0,-1],[0,1,2],[0,0,1,0,0,1]);
scenery.branchSurface(block,mat,[0,0,0,1,0,0,0,0,-1],[0,1,2]);
scenery.finishSurfaces(block);
assert.equal(block.grp.children.length,2);
const merged=block.grp.children[0].geometry;
assert.deepEqual([...merged.index.array],[0,1,2,3,4,5]);
assert.equal(merged.attributes.uv.count,6);
assert.equal(merged.attributes.color.count,6);
assert.ok(block.grp.children.every(m=>m.receiveShadow));
console.log("PASS 帯の間に面を張らず、分岐の頂点・材質・影を保持");

// ヤシを精細化しても後続の景観の位置と三角形数を変えない。傾いた幹の先に葉が付く。
{
 const palm=key=>{
  const b=new BatchSet(); ctx.GFX.key=()=>key; srand(612);
  PR.palm(b,11,2,-17);
  return {batch:b.b,rand:vm.runInContext("rnd()",ctx),vertices:Object.values(b.b).reduce((n,o)=>n+o.p.length,0)};
 };
 const low=palm("low"), high=palm("high");
 assert.equal(low.rand,high.rand);
 assert.equal(low.vertices,high.vertices);
 assert.ok(!low.batch.palm&&high.batch.palm);
 const trunk=low.batch.bark.p, leaves=high.batch.palm.p;
 const tip=leaves.slice(0,3).map((x,i)=>(x+leaves[3+i])/2);
 assert.ok(trunk.some((x,i)=>i%3===0&&Math.hypot(x-tip[0],trunk[i+1]-tip[1],trunk[i+2]-tip[2])<.001));
 console.log("PASS ヤシの葉の付け根・画質間の乱数と頂点数");
}

// 草は遠近で同じ根元を使う。風で揺らす高さと UV の縦座標が一致すること。
for(const near of [true,false]){
 const g=Grass.geo(near), {position:p,uv,normal,color}=g.attributes;
 assert.equal(g.index.count/3,near?16:4);
 for(const a of [uv,normal,color]){
  assert.equal(a.count,p.count);
  assert.ok(a.array.every(Number.isFinite));
 }
 for(const i of g.index.array) assert.ok(i<p.count);
 for(let i=0;i<p.count;i++){
  assert.equal(p.getY(i)===0,uv.getY(i)===0);
  assert.ok(uv.getX(i)>0&&uv.getX(i)<1);
 }
}
console.log("PASS 草の近景・遠景の面数と風で動かない根元");

// 同じシードで従来の木の後に続く乱数を保つ。主枝の根元は傾いた幹の軸上に置く。
for(const [kind,near,far] of [["woodland",1169337907,424962143],["redgum",844818271,1252591377]]){
 for(const lod of [0,1]){
  const b=new BatchSet(), matrices=[], bark=b.get("bark"), add=bark.add.bind(bark);
  bark.add=(t,m,c)=>{ if(t===tpl("trunk")||t===tpl("gumLimb")) matrices.push(m.clone()); add(t,m,c); };
  srand(12345); PR.tree(b,11,1,-17,kind,1,lod);
  assert.equal(vm.runInContext("_rngState",ctx),lod?far:near);
  const inv=matrices.shift().invert();
  if(!lod) assert.ok(matrices.length>=4);
  for(const m of matrices){
   const q=new THREE.Vector3().setFromMatrixPosition(m).applyMatrix4(inv);
   assert.ok(Math.hypot(q.x,q.z)<1e-5&&q.y>0&&q.y<1);
  }
  assert.ok(bark.p.every(Number.isFinite)&&bark.n.every(Number.isFinite));
 }
}
assert.equal(tpl("twig").p.length,27);
assert.equal(tpl("leafpair").p.buffer,tpl("leafcard").p.buffer);
console.log("PASS ユーカリの枝の接続・景観の乱数・葉の形の共有");

// 二重の稜線は 1 メッシュ。方角が変わっても位置バッファを送り直さない。
const horizon=vm.runInContext("Horizon",ctx);
for(const [key,far,max] of [["low",1400,768],["mid",2200,1280],["high",3000,2048]]){
 ctx.GFX.key=()=>key;
 const scene=new THREE.Scene(), cam=new THREE.PerspectiveCamera(70,1,.1,far);
 scene.fog=new THREE.Fog(0xabcdef,300,far);
 let heading=0;
 const view={scene,camera:cam,sun:new THREE.Object3D(),car:new THREE.Object3D(),sunOff:.15,
  sunLight:new THREE.DirectionalLight(),roadPoint:()=>({y:3,h:heading})};
 view.sun.position.set(3,5,1);
 horizon.build(scene);
 assert.equal(scene.children.length,1);
 const {geometry:g,material:m}=horizon.mesh, {position,slope}=g.attributes;
 assert.ok(g.index.count/3<=max&&m.transparent&&!m.depthWrite);
 for(const i of g.index.array) assert.ok(i<position.count);
 for(const km of [1,190,1480,1590,2150,2760]){
  horizon.update(view,{km});
  assert.ok(slope.array.every(Number.isFinite));
  for(let i=0;i<position.count;i++) assert.ok(new THREE.Vector3().fromBufferAttribute(position,i).length()*horizon.mesh.scale.x<far);
  const version=position.version, rot=horizon.mesh.rotation.y;
  heading+=.6;
  horizon.update(view,{km:km+.1});
  assert.equal(position.version,version);
  assert.equal(rot,horizon.mesh.rotation.y);
 }
 ctx.Rain={I:.9};
 horizon.update(view,{km:1480});
 assert.equal(horizon.mesh.visible,false);
 delete ctx.Rain;
 horizon.update(view,{km:1480});
 assert.equal(horizon.mesh.visible,true);
}
console.log("PASS 山並みの描画距離・画質別の面数・カーブでの方角と頂点の再利用");

vm.runInContext(fs.readFileSync(require.resolve("../js/render/atmos.js"),"utf8"),ctx);
const atmosphere=vm.runInContext("Atmos",ctx);
ctx.GFX.cur=()=>({far:3000}); ctx.GFX.ultra=()=>false;
const skyView={scene:new THREE.Scene(),camera,sun:new THREE.Object3D(),car:new THREE.Object3D(),
 sunLight:new THREE.DirectionalLight(),hemiLight:new THREE.HemisphereLight()};
skyView.sun.position.set(2,3,4);
atmosphere.build(skyView);
const noise=atmosphere.su.uNoise.value;
assert.equal(noise,atmosphere.cu.uNoise.value);
assert.ok(noise.generateMipmaps&&noise.image.data.byteLength<=256*256*4);
assert.ok(atmosphere.sky.geometry.index.count+atmosphere.clouds.geometry.index.count<=3*1100);
vm.runInContext(fs.readFileSync(require.resolve("../js/data/hosek-rgb.js"),"utf8"),ctx);
ctx.SceneMats.eachRoad=()=>{};
ctx.SceneMats.get=()=>null;
const skyFrame=alt=>atmosphere.frame(skyView,{},1/60,new THREE.Color(),new THREE.Color(),alt);
skyFrame();   // テストコースは固定の太陽方向
assert.equal(atmosphere.dayA,1);
atmosphere.post(skyView,{},0);
assert.ok(atmosphere.sky.visible&&!atmosphere.clouds.visible);
atmosphere.kS=.3;
atmosphere.post(skyView,{},0);
assert.ok(atmosphere.clouds.visible);
skyFrame(-.04);
assert.ok(atmosphere.dayA>0&&atmosphere.dayA<1);
skyFrame(-.25);
assert.equal(atmosphere.sky.visible,false);
console.log("PASS 晴天時の積雲省略・雲量変化・薄明と夜・テストコースの空");
atmosphere.setCut(1);
assert.equal(noise,atmosphere.su.uNoise.value);
atmosphere.dispose();
ctx.GFX.key=()=>"low";
atmosphere.build(skyView);
assert.equal(atmosphere.sky,null);
assert.equal(atmosphere.clouds,null);
console.log("PASS 空と雲の面数・画質切替時の画像共有・低画質での省略");

// 実際の町区間で商店街を選ぶ。アリススプリングスの郊外や別の町には広げない。
{
 const towns=vm.runInNewContext(fs.readFileSync(require.resolve("../js/data/route-osm.js"),"utf8")+"\nOSM_TOWNS");
 ctx.OsmRoute={townAt:km=>towns.find(t=>km>=t.km0&&km<=t.km0+t.len/1000)};
 const street=vm.runInContext("highwayStreet",ctx);
 const shop=(style)=>{
  srand(511);
  const b=new BatchSet();
  PR.shopStrip(b,0,0,0,0,3,style);
  const f=b.b.retail;
  // 右端の列は側窓・上階。店舗部分だけを抜き出して従来の面数と向きを確認。
  const shop=[];
  let panes=0;
  for(let i=0;i<f.uv.length;i+=12){
   const uv=f.uv.slice(i,i+12);
   if(uv[0]>.875){
    assert.ok(uv.every((v,k)=>k%2?v>.25:v>.875));
    panes++;
   }else{
    const j=i*1.5;
    assert.ok(f.n.slice(j,j+18).every((v,k)=>k%3!==2||v<-.99));
    assert.ok(uv.every((v,k)=>k%2||v<.875));
    shop.push(...uv);
   }
  }
  assert.ok(panes>=4);
  assert.equal(shop.length,3*12);
  assert.ok(f.uv.every(v=>v>0&&v<1));
  return shop;
 };
 for(const [km,style,row] of [[321,"tropical",2],[987.33,"veranda",1],[1494.38,"ochre",1],[2180.31,"opal",0]]){
  assert.equal(street(km),style);
  const uv=shop(style);
  assert.ok(uv.every((v,i)=>i%2===0||Math.floor(v*4)===row));
  assert.deepEqual(uv,shop(style));
 }
 for(const km of [1,320,323,990,1300,1505,2183,2433]) assert.equal(street(km),null);
 assert.ok(shop("city").every((v,i)=>i%2===0||Math.floor(v*4)===3));
}
console.log("PASS 町ごとの店舗・郊外の境界と看板の向き・1 店 2 三角形");
{
 const margins=[-1,0,.6,1];
 const geo=scenery.ribbon(stripView,0,2,cols,mat,s=>({at:c=>({
  y:0,c:new THREE.Color(),veg:[1,1,1,1],misc:[.1,.2,.3],margin:margins[cols.findIndex(v=>v.off===c.off0)],u:c.off0,v:s
 })})).geometry;
 const {aMisc,uv,position}=geo.attributes;
 assert.equal(aMisc.itemSize,4);
 assert.equal(aMisc.count,position.count);
 for(let i=0;i<position.count;i++){
  assert.ok(Math.abs(aMisc.getW(i)-1-margins[i%4])<1e-5);
  assert.equal(uv.getX(i),cols[i%4].off);
  assert.equal(uv.getY(i),Math.floor(i/4));
 }
}
console.log("PASS 既存の地面に店先・土・砂利を区別する属性と駐車枠の座標を保持");
{
 const pixels=vm.runInNewContext(fs.readFileSync(require.resolve("../js/render/road-surface.js"),"utf8")+"\nroadPixels",{self:{}});
 const city=pixels("urban",1), gravel=pixels("rural",1);
 assert.equal(city.ni.byteLength,city.W*city.H*4);
 assert.ok(!("ri" in city));
 assert.deepEqual(city.ni,pixels("urban",1).ni);
 assert.notDeepEqual(city.ni.slice(0,3*256),gravel.ni.slice(0,3*256));
 for(const road of [city,gravel]){
  const a=road.ni;
  let min=255,max=0;
  for(let i=0;i<a.length;i+=4){
   min=Math.min(min,a[i+3]);max=Math.max(max,a[i+3]);
   assert.ok(a[i+2]>=128);
  }
  assert.ok(min>=120&&max<255&&max-min>=50);
 }
}
console.log("PASS 道路の法線・粗さは 1 画素 4 バイトで再現可能");

// 立面の外寸と道路に対する向きを保ち、ビルの端で窓が途中で切れないことを確認。
{
 const {floorBox,wheelFace,streetPart}=vm.runInContext("({floorBox,wheelFace,streetPart})",ctx);
 for(const resi of [false,true]){
  const f=floorBox(19.7,51.4,15.8,resi);
  assert.deepEqual(f.p,boxMetric(19.7,51.4,15.8).p);
  for(let i=0;i<f.uv.length;i+=2){
   assert.ok(Number.isInteger(f.uv[i]*(resi?1:2)));
   assert.ok(Number.isInteger(f.uv[i+1]*2));
  }
 }
 // 左右の壁で窓と階段室が同じ面を奪い合わず、外寸の端まで連続している。
 const shell=vm.runInContext("buildingShell",ctx);
 for(const seed of [.28,.53,.74,.95]) for(const side of [-1,1]){
  const b=new BatchSet(), f=shell(b,(x,z)=>[x,z],0,0,16,18,20,seed,false,6,1);
  const spans=[];
  for(const p of [f.p.slice(0,36),b.b.solid.p]){
   for(let i=0;i<p.length;i+=18){
    if(p[i]*side<0) continue;
    const z=Array.from(p.slice(i,i+18)).filter((_,j)=>j%3===2);
    spans.push([Math.min(...z),Math.max(...z)]);
   }
  }
  spans.sort((a,b)=>a[0]-b[0]);
  let edge=-9;
  for(const [a,b] of spans){ assert.ok(Math.abs(edge-a)<1e-5&&b>a); edge=b; }
  assert.ok(Math.abs(edge-9)<1e-5);
 }
 for(const key of ["post","trim","panel"]){
  const a=streetPart(key);
  assert.equal(a,streetPart(key));
  assert.ok(a.p.length<tpl("box").p.length);
  assert.equal(a.p.length,a.n.length);
  assert.equal(a.p.length*2,a.uv.length*3);
 }
 const wheel=wheelFace();
 assert.equal(wheel,wheelFace());
 assert.equal(wheel.p.length,wheel.c.length);
 assert.equal(wheel.p.length/9,32);
 for(let i=0;i<wheel.p.length;i+=3){
  assert.ok(wheel.p[i]*wheel.n[i]+wheel.p[i+1]*wheel.n[i+1]+wheel.p[i+2]*wheel.n[i+2]>.85);
 }
}
console.log("PASS 高層階の実寸と窓割り・店舗部品の面削減・ホイールの法線と共有");
{
 const build=gfx=>{
  ctx.GFX.key=()=>gfx;
  ctx.PHOTO.use=()=>gfx!=="low";
  srand(615);
  const b=new BatchSet();
  for(const style of ["tropical","veranda","ochre","opal","city"]) PR.shopStrip(b,4,0,11,.3,3,style);
  PR.midrise(b,4,0,12,.3);
  PR.tower(b,14,0,43,.2,"resi");
  PR.car(b,5,0,1,.6,true);
  for(const a of Object.values(b.b)) for(const v of [a.p,a.c,a.uv,a.n]) assert.ok(v.every(Number.isFinite));
  return {b:b.b,next:vm.runInContext("rnd()",ctx)};
 };
 const high=build("high"), low=build("low"), mid=build("mid");
 assert.equal(high.next,low.next);
 assert.equal(high.next,mid.next);
 assert.ok(high.b.renderWall&&high.b.storeBrick&&!low.b.renderWall&&!low.b.storeBrick);
 assert.ok(high.b.solid.p.length>mid.b.solid.p.length);
 assert.deepEqual(high.b.retail.uv,low.b.retail.uv);
 const rng=vm.runInContext("_rngState",ctx);
 PR.car(new BatchSet(),0,0,0,1,false,0xffffff);
 assert.equal(vm.runInContext("_rngState",ctx),rng);
}
console.log("PASS 画質ごとの店先・材質の切替と配置用の乱数保持");

{
 // 旧版の実車設定を渡しても側面に社名を描かず、左右の塗装を共有する。
 vm.runInContext(fs.readFileSync(require.resolve("../js/render/yata.js"),"utf8"),ctx);
 ctx.document={createElement:()=>({getContext:()=>({
  createImageData:(w,h)=>({data:new Uint8ClampedArray(w*h*4)}),putImageData(){},fillRect(){}
 })})};
 const paint=vm.runInContext("yataSidePaint",ctx), body={L:5,wheels:[]};
 const tex=paint({...body,get sideLabels(){ throw Error("legacy labels must be ignored"); }});
 assert.equal(tex.image.height,256);
 assert.equal(paint(body),tex);
 delete ctx.document;
}
{
 vm.runInContext(fs.readFileSync(require.resolve("../js/render/billboards.js"),"utf8"),ctx);
 const ads=vm.runInContext("RoadAds",ctx);
 ctx.TOTAL_KM=3000;
 ads.mat=mat;
 const street={at:(_,s,x)=>({x,y:0,z:-s,h:0}),roadClear:()=>true,
  brNear:()=>false,pavedSite:()=>false,waterSite:()=>false,salt:()=>false,
  csZone:()=>false,surfHit:()=>false,ovalHit:()=>false};
 function signs(town,start=0,overrides={}){
  const out=[], view={visOrigin:start,kmOfS:s=>(start+s)/1000,roadPoint:()=>({})};
  for(let s0=-start;s0<45*800-start;s0+=200){
   const ctx={view,bs:new BatchSet(),signs:[],s0,s1:s0+200};
   ads.place({...street,...overrides},ctx,town);
   assert.ok(ctx.signs.length<=1);
   for(const m of ctx.signs){
    assert.equal(m.material,mat);
    const {s,index}=m.userData.roadAd;
    assert.ok(s>=s0&&s<s0+200);
    const uv=m.geometry.attributes.uv;
    for(let i=0;i<4;i++) assert.equal(Math.floor(uv.getX(i)*8)+8*Math.floor((1-uv.getY(i))*512/85),index);
    out.push([s+start,index]);
   }
  }
  return out;
 }
 const rng=vm.runInContext("_rngState",ctx);
 const town=signs(true);
 assert.equal(town.length,45);
 assert.deepEqual(signs(true,125),town);
 assert.deepEqual(signs(false),town.filter(([,i])=>i%3===1).map(([s],i)=>[s,i+1]));
 for(const hit of ["brNear","surfHit","csZone","waterSite"]) assert.equal(signs(true,0,{[hit]:()=>true}).length,0);
 // 手前の街路樹や隣の道路標識で読めない区画には置かない。
 const site={view:{kmOfS:()=>1,roadPoint:s=>({x:0,z:-s})},signs:[]};
 ctx.Collide={test:(x,z)=>z>-98};
 assert.equal(ads.trySite(street,site,true,0,100,1),false);
 delete ctx.Collide;
 site.signs.push({position:{x:8,z:-110}});
 assert.equal(ads.trySite(street,site,true,0,100,1),false);
 assert.equal(vm.runInContext("_rngState",ctx),rng);
}
console.log("PASS 旧設定でも側面は無地・広告45区画のUV・街と郊外の間隔・道路との干渉回避");

// 歩道と駐車枠だけに追加。既存の物体・交差点・水面に重ねず、遠景では区画ごと外す。
{
 vm.runInContext(fs.readFileSync(require.resolve("../js/render/street-life.js"),"utf8"),ctx);
 const life=vm.runInContext("StreetLife",ctx);
 ctx.SceneMats.get=()=>({mat,cast:true});
 ctx.PHOTO.use=()=>true;
 ctx.GFX.key=()=>"high";
 const obstacles=[];
 ctx.Collide={test:()=>null,addPR:(...args)=>{ obstacles.push(args); return {}; }};
 const view={SHOULDER:8.5,kmOfS:s=>1+s/1000,roadPoint:s=>({x:0,z:-s,y:0,h:0})};
 const road={at:(_,s,x)=>({x,y:0,z:-s,h:0,face:Math.sign(x)*Math.PI/2}),
  brNear:()=>false,pavedSite:()=>false,waterSite:()=>false,csZone:()=>false,
  surfHit:()=>false,inRab:()=>false,ovalHit:()=>false};
 const block={view,s0:0,s1:200,grp:new THREE.Group()};
 const rng=vm.runInContext("_rngState",ctx);
 life.populate(road,block,"darwin_cbd");
 assert.equal(vm.runInContext("_rngState",ctx),rng);
 const count=obstacles.length;
 assert.ok(obstacles.some(([k])=>k==="person")&&obstacles.some(([k])=>k==="car"));
 assert.equal(block.grp.children.length,0);
 const move=z=>life.update(block.grp,{position:{x:0,z}});
 move(500);
 assert.equal(block.grp.children.length,0);
 move(-100);
 const near=block.grp.children[0], mesh=near.children;
 assert.ok(mesh.length>0&&mesh.length<=4);
 for(const m of mesh){
  const pos=m.geometry.attributes.position;
  assert.ok(pos.array.every(Number.isFinite));
  for(let i=0;i<pos.count;i++) assert.ok(Math.abs(pos.getX(i))>5);
 }
 move(500);
 assert.equal(near.visible,false);
 move(-120);
 assert.equal(near.visible,true);
 assert.equal(block.grp.children.length,1);
 assert.equal(obstacles.length,count);
 assert.equal(vm.runInContext("_rngState",ctx),rng);
 for(const key of ["waterSite","brNear","surfHit","csZone","inRab"]){
  assert.equal(life.site({...road,[key]:()=>true},block,50,6,.44),null);
 }
 ctx.Collide.test=()=>true;
 assert.equal(life.site(road,block,50,12.2,2.5),null);
 delete ctx.Collide;
 const b=new BatchSet();
 PR.car(b,0,0,0,.2,false,0xffffff);
 assert.equal(b.b.aoblob.p.length/9,10); // 車体とタイヤ4輪
 console.log("PASS 歩道と駐車枠の配置・遠景での省略・接地影・乱数の保持");
}
{
 const env=vm.createContext({THREE,P:{mode:"race"},PRO:{trafficK:1},Route:{inZone:()=>true},
  TOTAL_KM:3027,clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),speedLimitAt:()=>60});
 const traffic=vm.runInContext(fs.readFileSync(require.resolve("../js/render/traffic.js"),"utf8")+"\nTraffic",env);
 traffic.mkMesh=()=>{ const g=new THREE.Group(); g.userData.zf=-2; return g; };
 const v={s:300,scene:new THREE.Scene(),road:{builtS:1600},SEG:2.5,lateral:-2.4,kmOfS:s=>s/1000,
  sOfKm:k=>k*1000,roadPoint:s=>({x:0,y:0,z:-s,h:0,L:5,m1:0})};
 const run=()=>{ traffic.reset(v); traffic.update(v,{km:1,v:0,stopTimer:0},.016); return traffic.cars; };
 assert.equal(run().length,3);
 v.lmMap=new Map([[1,{lm:{t:"signal",km:.428},red:true}]]);
 const cars=run();
 assert.equal(cars.length,2);
 assert.ok(cars.every(c=>Math.abs(c.s-425)>=60));
 traffic.noSpawn=true;
 assert.equal(run().length,0);
 traffic.noSpawn=false; env.PRO.trafficK=0;
 assert.equal(run().length,0);
 console.log("PASS 市街地の一般車は停止線と重ならず、一般車なしの設定・練習を尊重");
}

// 実際の衝突格子に登録し、折返し後も姿勢・影・接触位置が一致することを確認。
{
 const grid=vm.runInContext(fs.readFileSync(require.resolve("../js/collide.js"),"utf8")+"\nCollide",vm.createContext({})); ctx.Collide=grid;
 const life=vm.runInContext("StreetLife",ctx);
 const block={s0:0,s1:150,grp:new THREE.Group(),
  view:{SHOULDER:8.5,kmOfS:s=>1+s/1000,roadPoint:s=>({x:0,z:-s,y:0,h:0})}};
 const sc={at:(_,s,x)=>({x,y:0,z:-s,h:0,face:Math.sign(x)*Math.PI/2}),
  brNear:()=>false,pavedSite:()=>false,waterSite:()=>false,csZone:()=>false,
  surfHit:()=>false,inRab:()=>false,ovalHit:()=>false};
 const cam={position:{x:0,z:-75}};
 grid.owner=block.grp;
 grid.circle(6.5,-12,.25);
 const confined=life.path(sc,block,9,6.5,sc.at(null,9,6.5),19);
 assert.ok(confined.hi<=2&&confined.lo<0);
 life.populate(sc,block,"darwin_cbd");
 life.update(block.grp,cam);
 const {body,shade,walkers,mesh}=block.grp.streetLife;
 assert.ok(walkers.length);
 const count=grid.owners.get(block.grp).length;
 const w=walkers[0], hit=w.path.hit, a=body.attributes.position, shadow=shade.attributes.position;
 const original=a.array.slice(), start=hit.z;
 let min=Infinity,max=-Infinity;
 for(let i=0;i<500;i++){
  life.update(block.grp,cam,.05);
  min=Math.min(min,hit.z); max=Math.max(max,hit.z);
  assert.ok(hit.z>=w.z-w.path.hi-.001&&hit.z<=w.z-w.path.lo+.001);
  assert.equal(grid.test(hit.x,hit.z,0,.1,.1).it,hit);
  assert.ok(Math.abs(a.array[w.pos+2]-hit.z)<.7);
  assert.ok(Math.abs(shadow.array.slice(w.shadow,w.shadow+18).reduce((v,z,i)=>i%3===2?v+z:v,0)/6-hit.z)<.001);
  if(Math.abs(hit.z-start)>1) assert.notEqual(grid.test(w.x,w.z,0,.1,.1)?.it,hit);
 }
 assert.ok(max-min>2.9);
 assert.notDeepEqual(a.array,original);
 assert.ok(a.array.every(Number.isFinite)&&body.attributes.normal.array.every(Number.isFinite));
 assert.equal(grid.owners.get(block.grp).length,count);
 assert.equal(block.grp.children.length,1);
 assert.ok(mesh.children.length<=4);
 const t=w.t;
 life.update(block.grp,cam,0);
 life.update(block.grp,{position:{x:130,z:-75}},1);
 ctx.GFX.key=()=>"low";
 life.update(block.grp,cam,1);
 assert.equal(w.t,t);
 grid.removeOwner(block.grp);
 assert.equal(grid.grid.size,0);
 ctx.GFX.key=()=>"high";
}
console.log("PASS 歩行の折返し・影と接触位置の追従・障害物と遠景の回避・格子の解放");
{
 for(const key of ["bodyPanel","autoRoof","autoGlass","autoFrame"]){
  const shape=tpl(key);
  assert.equal(tpl(key),shape);
  assert.ok(shape.p.every(Number.isFinite));
  for(let j=0;j<shape.n.length;j+=3){
   assert.ok(Math.abs(Math.hypot(shape.n[j],shape.n[j+1],shape.n[j+2])-1)<1e-5);
   assert.ok(Math.abs(shape.p[j])<=.5&&Math.abs(shape.p[j+2])<=.5);
  }
 }
 // 客室の12辺×2段。窓4辺と柱8辺を足しても面が重複しない。
 const faces=new Set();
 for(const key of ["autoGlass","autoFrame"]){
  const pts=tpl(key).p;
  for(let i=0;i<pts.length;i+=9) faces.add(pts.slice(i,i+9).join(","));
 }
 assert.equal(faces.size,48);
 const b=new BatchSet();
 PR.car(b,0,0,0,0,false,0xffffff);
 assert.ok(b.b.paint.p.length&&b.b.glass.p.length);
 assert.ok(Math.min(...b.b.glass.p.filter((_,i)=>i%3===1))<.95);
}
console.log("PASS 高画質の一般車は曲面の形状を共有し、ガラスと塗装を分ける");
{
 const traffic=vm.runInContext(fs.readFileSync(require.resolve("../js/render/traffic.js"),"utf8")+"\nTraffic",ctx);
 for(const kind of ["sedan","ute","suv","caravan","van"]){
  const build=level=>{
   ctx.GFX.key=()=>level;
   ctx.PHOTO.use=()=>level!=="low";
   const obj=traffic.mkMesh({},kind);
   let n=0;
   obj.traverse(o=>{
    if(!o.isMesh) return;
    const {position,normal}=o.geometry.attributes;
    assert.ok(position.array.every(Number.isFinite)&&normal.array.every(Number.isFinite));
    n+=position.count;
   });
   return n;
  };
  assert.ok(build("high")>build("low"));
 }
}
console.log("PASS 走行車5種類の高・低画質で頂点と法線が有限");
{
 ctx.GFX.key=()=>"high";
 ctx.PHOTO.use=()=>true;
 const {RoadVehicles:cars,Traffic}=vm.runInContext("({RoadVehicles,Traffic})",ctx);
 const part=(g,key)=>g.children.find(m=>m.userData.roadPart===key);
 const lead=cars.make("carnival",0xf6f6f3), chase=cars.make("carnival",0x666b70);
 const paint=part(lead,"paint");
 assert.equal(paint.geometry,part(chase,"paint").geometry);
 assert.ok(paint.material.color.r>part(chase,"paint").material.color.r);
 for(const key of ["hazMat","beaconMat","tail"]){
  assert.ok(lead.userData[key]);
  assert.notEqual(lead.userData[key],chase.userData[key]);
 }
 const spec=cars.specs.carnival;
 assert.equal(spec.axles[1]-spec.axles[0],3.09);
 assert.equal(lead.userData.zf,-spec.L/2);
 for(const kind of Object.keys(cars.specs)){
  const {L,W}=cars.specs[kind];
  if(kind!=="carnival"){
   assert.equal(L,Traffic.KINDS[kind].L);
   assert.equal(W,Traffic.KINDS[kind].W);
  }
  const g=cars.make(kind,0xffffff);
  const triangles=()=>g.children.reduce((s,m)=>s+m.geometry.attributes.position.count/3,0);
  const near=triangles(), body=part(g,"paint"),original=body.geometry;
  for(const [distance,fine] of [[80,true],[100,false],[80,false],[70,true]]){
   cars.range(g,distance);
   assert.equal(g.userData.fine,fine);
   assert.equal(body.geometry===original,fine);
   if(!fine) assert.ok(triangles()<near/2);
   const wheels=part(g,"trim").geometry;
   wheels.computeBoundingBox();
   assert.ok(Math.abs(wheels.boundingBox.min.y)<1e-5);
  }
 }
 const scene=new THREE.Scene(), car=Traffic.mkMesh({},"sedan"), other=Traffic.mkMesh({},"sedan");
 scene.add(car,other);
 const shell=part(car,"paint"), shared=shell.geometry;
 assert.equal(part(other,"paint").geometry,shared);
 assert.notEqual(other.userData.tail,car.userData.tail);
 const p=new THREE.Vector3().fromBufferAttribute(shared.attributes.position,0);
 assert.ok(Crash.dent(car,p,new THREE.Vector3(1,0,0),.35,.06)>0);
 const damaged=shell.geometry;
 assert.notEqual(shared,damaged);
 assert.equal(part(other,"paint").geometry.attributes.position.getX(0),p.x);
 cars.range(car,160);
 assert.equal(shell.geometry,damaged);
 let disposed=0;
 shared.addEventListener("dispose",()=>assert.fail("別の車が使用中の形状を破棄"));
 damaged.addEventListener("dispose",()=>disposed++);
 Traffic.drop({scene},{mesh:car});
 Traffic.drop({scene},{mesh:other});
 assert.equal(disposed,1);
 assert.equal(scene.children.length,0);
}
console.log("PASS 伴走車の塗装・灯火の独立、車軸と接地、遠近切替、衝突後の個体別変形と解放");
{
 const view=vm.runInContext(fs.readFileSync(require.resolve("../js/render/view.js"),"utf8")+"\nView",ctx);
 view.scene=new THREE.Scene();
 const map=new THREE.Texture();
 ctx.signTex=(kind,text)=>{
  assert.equal(kind,"banner");
  assert.equal(text,"CAUTION\nSOLAR CAR AHEAD");
  return map;
 };
 const stickers=g=>g.children.filter(m=>m.material?.map===map);
 for(const level of ["high","mid","low"]){
  ctx.GFX.key=()=>level;
  view.buildEscorts();
  const {escortLead:lead,escortChase:chase}=view;
  assert.equal(stickers(lead).length,0);
  assert.equal(stickers(chase).length,1);
  view.scene.updateMatrixWorld(true);
  const [decal]=stickers(chase), glass=chase.children.find(m=>m.userData.roadPart==="glass");
  const corners=decal.geometry.attributes.position;
  for(let i=0;i<corners.count;i++){
   const p=new THREE.Vector3().fromBufferAttribute(corners,i).applyMatrix4(decal.matrixWorld);
   const [hit]=new THREE.Raycaster(p,new THREE.Vector3(0,0,-1)).intersectObject(glass);
   assert.ok(hit&&Math.abs(hit.distance-.003)<1e-5);
  }
  for(const car of [lead,chase]){
   assert.ok(car.userData.beaconMat);
   assert.ok(new THREE.Box3().setFromObject(car).max.y<2);
  }
 }
}
console.log("PASS 注意表示は後方車だけ。全画質で四隅がリアガラスに沿い、屋根の回転灯を保持");
{
 const cars=vm.runInContext("RoadVehicles",ctx), {r,axles}=cars.specs.carnival;
 const geometry=fine=>cars.geometry("carnival",fine);
 for(const fine of [true,false]){
  const geo=geometry(fine);
  let triangles=0;
  for(const part of Object.values(geo)){
   const {position,normal,color}=part.attributes;
   for(const v of [position,normal,color])assert.ok(v.array.every(Number.isFinite));
   triangles+=position.count/3;
  }
  assert.ok(triangles<=(fine?8500:1300));
  const {position:p,wheelZ:axis}=geo.trim.attributes;
  assert.equal(p.count,axis.count);
  const wheels=new Set();
  for(let i=0;i<p.count;i++){
   const z=axis.getX(i);
   if(!z)continue;
   const axle=axles.find(a=>Math.abs(z-a)<1e-5);
   assert.ok(axle!=null);
   assert.ok(Math.hypot(p.getY(i)-r,p.getZ(i)-axle)<=r+.00001);
   wheels.add(Math.sign(p.getX(i))+":"+axle);
  }
  assert.equal(wheels.size,4);
  // フード開始位置を輪郭に挿入しても外板がタイヤの円内に落ちない。
  const body=geo.paint.attributes.position;
  for(let i=0;i<body.count;i++)for(const z of axles)
   assert.ok(Math.hypot(body.getY(i)-r,body.getZ(i)-z)>r);
 }
 ctx.GFX.key=()=>"high";
 const a=cars.make("carnival",0xffffff), b=cars.make("carnival",0x666b70);
 const camera=new THREE.PerspectiveCamera(65,1,.1,300);
 const q=r*Math.PI/2;
 cars.escortPose(a,0,17,.1,camera);
 cars.escortPose(a,q,15,.1,camera);
 assert.ok(Math.abs(a.userData.roll.x)<1e-6&&a.userData.roll.y===-1);
 assert.equal(b.userData.roll.x,1);
 assert.ok(a.userData.tail.color.r>.8&&b.userData.tail.color.r<.8);
 camera.position.z=150;
 cars.escortPose(a,q,0,.1,camera);
 assert.equal(a.userData.roll.y,-1);
 assert.ok(!a.userData.fine&&b.userData.fine);
 camera.fov=18;
 cars.escortPose(a,2*q,15,.3,camera);
 assert.ok(a.userData.fine&&a.userData.tail.color.r<.8);
 const body=g=>g.children.find(m=>m.userData.roadPart==="paint").geometry;
 assert.equal(body(a),body(b));
 assert.equal(body(a),geometry(true).paint);
 assert.equal(cars.geometry("sedan",true).trim.attributes.wheelZ,undefined);
}
console.log("PASS KA4 の輪郭と前後輪の干渉、車軸・回転・制動灯の独立、望遠と遠景の面数");
{
 const {RoadTrain:train,View:view,Traffic}=vm.runInContext("({RoadTrain,View,Traffic})",ctx);
 train.atlas=new THREE.Texture(); // Canvas の生成と材質のコンパイルはブラウザで確認
 ctx.GFX.key=()=>"high";ctx.PHOTO.use=()=>true;
 ctx.clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const count=t=>{
  let triangles=0;
  t.traverse(m=>{
   if(!m.isMesh||!m.visible) return;
   const {position,normal,uv}=m.geometry.attributes;
   for(const a of [position,normal,uv]) assert.ok(a.array.every(Number.isFinite));
   assert.equal(position.count,uv.count);
   triangles+=position.count/3;
  });
  return triangles;
 };
 const rng=vm.runInContext("Math",ctx),random=rng.random;
 const seenCabs=new Set(),seenLoads=new Set();
 let wheelSet;
 for(const [i,[tractor,load]] of train.fleet.entries()){
  let draws=0;
  rng.random=()=>{ draws++;return (i+.48)/train.fleet.length; };
  const t=view.mkRoadTrain(), following=Traffic.mkMesh(view,"rt"),second=following.userData.rt;
  view.scene.add(t,following);
  const units=t.userData.units;
  assert.equal(units.length,4);
  assert.equal(draws,2); // 対向と同方向で各 1 回
  assert.equal(units[0].type,tractor);
  assert.ok(units.slice(1).every(u=>u.type===load));
  seenCabs.add(tractor);seenLoads.add(load);
  const far=count(t);
  const cab=units[0],remote=second.userData.units[0];
  const farGlass=cab.parts.glass.material;
  assert.equal(farGlass.transparent,false);
  assert.equal(Object.keys(cab.finishes).length,0);
  assert.ok(far<4000);
  train.range(t,20,.52*Math.PI/2);
  assert.ok(units.every(u=>u.fine));
  assert.ok(Math.abs(units[0].skin.userData.phase.value.y-1)<1e-6);
  assert.equal(second.userData.units[0].skin.userData.phase.value.y,0);
  const near=count(t);
  assert.ok(near>far*4&&near<22000);
  assert.ok(units.reduce((n,u)=>n+u.g.children.filter(m=>m.visible).length,0)<=(load==="tank"?30:27));
  if(!wheelSet) wheelSet=units[2].parts.wheels.geometry;
  assert.equal(units[2].parts.wheels.geometry,wheelSet);
  assert.equal(units[3].parts.wheels.geometry,wheelSet);
  assert.notEqual(units[1].parts.wheels.geometry,wheelSet);
  // タンクの胴が他の荷台の車輪キャッシュで置き換わっていないこと。
  const metal=units[1].parts.chrome;
  assert.equal(!!metal,load==="tank");
  if(metal){
   metal.geometry.computeBoundingBox();
   assert.ok(metal.geometry.boundingBox.max.y>3.5);
  }
  assert.equal(cab.parts.glass.material.transparent,true);
  assert.equal(cab.parts.glass.material.depthWrite,false);
  assert.equal(remote.parts.glass.material,farGlass);
  assert.ok(units.every(u=>u.parts.skin.material===cab.finishes.skin&&u.parts.skin.castShadow));
  assert.equal(cab.parts.aoblob.geometry.attributes.position.count,30*3);
  // three.js の実際のシェーダー片に挿入でき、回転の uniform が材質複製後も追従すること。
  const program=material=>{
   const sh={...THREE.ShaderLib.standard,uniforms:{}};
   material.onBeforeCompile(sh);
   assert.ok(sh.fragmentShader.includes("texture2D(trainMask,"));
   assert.ok(sh.vertexShader.includes("vTrain=vec3("));
   return sh;
  };
  const sh=program(cab.finishes.skin);
  assert.equal(sh.uniforms.trainRoll,cab.skin.userData.phase);
  assert.equal(sh.uniforms.trainWear.value,cab.wear);
  assert.equal(sh.uniforms.trainMask.value.image.data.length,256*256*4);
  assert.equal(program(cab.finishes.paint).uniforms.trainMask.value,sh.uniforms.trainMask.value);
  assert.ok(program(cab.finishes.chrome).fragmentShader.includes("indirectSpecular*="));
  const box=new THREE.Box3();
  t.traverse(m=>{ if(m.isMesh&&m.userData.roadPart!=="aoblob") box.expandByObject(m); });
  assert.ok(box.max.y<=4.6);
  assert.ok(Math.abs(box.min.y)<1e-5&&Math.abs(box.getSize(new THREE.Vector3()).z-Traffic.KINDS.rt.L)<.15);
  const road={road:{builtS:2000},SEG:2.5,roadPoint:s=>({x:0,h:0,y:s*.025,z:-s})};
  for(const [rig,sign] of [[t,-1],[second,1]]){
   view.poseRT.call(road,rig,z=>500+z*sign,()=>2.6);
   rig.updateMatrixWorld(true);
   for(const u of rig.userData.units){
    for(const z of [u.zF,u.zR]){
     const pos=u.g.localToWorld(new THREE.Vector3(0,0,z)),s=500+z*sign;
     // 道の s は水平距離。剛体の全長 53 m は 2.5% 坂で水平投影が最大 17 mm 短い。
     assert.ok(Math.abs(pos.z+s)<.018&&Math.abs(pos.x-2.6)<1e-5);
     assert.ok(Math.abs(pos.y+pos.z*.025)<.001);
    }
   }
  }
  train.range(second,40,-20);
  const nearGlass=remote.parts.glass.material;
  assert.notEqual(nearGlass,cab.parts.glass.material);
  assert.equal(program(nearGlass).uniforms.trainMask.value,sh.uniforms.trainMask.value);
  const paint=units[0].parts.paint;
  assert.equal(paint.geometry,second.userData.units[0].parts.paint.geometry);
  paint.geometry.addEventListener("dispose",()=>assert.fail("共有形状を破棄"));
  let releases=0;
  units[0].skin.addEventListener("dispose",()=>releases++);
  const disposed=new Set();
  for(const finish of Object.values(cab.finishes)) finish.addEventListener("dispose",()=>disposed.add(finish));
  view.scene.remove(t);train.dispose(t);
  assert.equal(releases,1);
  assert.equal(disposed.size,5);
  train.range(second,120);
  assert.ok(second.userData.units[0].fine&&!second.userData.units[3].fine);
  train.range(second,180);
  assert.equal(remote.parts.glass.material,farGlass);
  assert.equal(remote.parts.skin.castShadow,false);
  assert.equal(count(second),far);
  ctx.GFX.key=()=>"mid";
  train.range(second,60);
  assert.equal(count(second),far);
  train.range(second,15);
  assert.equal(remote.parts.glass.material,nearGlass);
  assert.ok(count(second)>far);
  ctx.GFX.key=()=>"low";
  train.range(second,10);
  assert.equal(count(second),far);
  Traffic.drop(view,{mesh:following});
  ctx.GFX.key=()=>"high";
 }
 assert.deepEqual([...seenCabs].sort(),["cab","fh","k200","star","titan"]);
 assert.deepEqual([...seenLoads].sort(),["container","curtain","plant","stock","tank","tip","van"]);
 rng.random=random;
}
console.log("PASS ロードトレインの全編成・前後方向の勾配追従・全長と接地・車輪回転・近景材質と汚れの共有・遠近切替・解放");
{
 const {TrainMotion:M,RoadTrain:train,View:V,Traffic}=vm.runInContext("({TrainMotion,RoadTrain,View,Traffic})",ctx);
 ctx.GFX.key=()=>"high";
 let reads=0;
 ctx.Susp={params:()=>{reads++;return {roadK:1};},roughAt:(s,x)=>.004*Math.sin(.45*s+x*.2)};
 const rig=train.make(),us=rig.userData.units;
 train.range(rig,0);
 const road={SEG:2.5,road:{builtS:5000},roadPoint:s=>({x:0,y:0,z:-s,h:0})};
 const pose=(s,lat,speed,dt)=>V.poseRT.call(road,rig,z=>s+z,()=>lat,dt,speed);
 const pin=(u,z)=>new THREE.Vector3(0,0,z).applyMatrix4(u.g.matrix);
 const checkCouplers=()=>{
  for(let i=1;i<4;i++){
   const z=i===1?1.9:us[i].z+9.62;
   assert.ok(pin(us[i-1],z).distanceTo(pin(us[i],z))<1e-6);
  }
 };
 // 26 m/s で 0.8 m/s の車線変更。後軸を遅らせ、フレームレートに依らず連結を保つ。
 const laneChange=hz=>{
  const s=hz*10;
  pose(s,-2.4,26,0);
  for(let i=1;i<=hz*3;i++) pose(s+26*i/hz,-2.4+.8*i/hz,26,1/hz);
  checkCouplers();
  assert.ok(us[0].motion.rearLat>us[1].motion.rearLat&&us[1].motion.rearLat>us[3].motion.rearLat);
  return M.lateral(rig,53,0);
 };
 const a=laneChange(30),b=laneChange(120);
 assert.equal(reads,3*(30+120));
 assert.ok(a<-.8&&a>-2.4&&Math.abs(a-b)<.03);
 // 半径 350 m のカーブと縦断勾配で最後尾の内輪差、ヒッチ、車体の傾き、接地を確認。
 road.roadPoint=s=>({x:350*(1-Math.cos(s/350)),z:-350*Math.sin(s/350),h:s/350,y:2*Math.sin(s/90)});
 for(let i=0;i<360;i++) pose(600+i*.4,0,24,1/60);
 checkCouplers();
 assert.ok(us[3].motion.rearLat>us[0].motion.rearLat&&us[3].motion.rearLat<2);
 assert.ok(Math.abs(us[0].motion.roll.x)>.002);
 for(const u of us){
  const ground=new THREE.Matrix4().makeTranslation(0,0,u.z);
  assert.ok(u.parts.wheels.matrix.equals(ground)&&u.parts.aoblob.matrix.equals(ground));
  assert.ok(!u.parts.solid.matrix.equals(ground));
 }
 const boxes=[];
 assert.ok(M.colliders(boxes,rig,rig,24));
 assert.equal(boxes.length,4);
 assert.ok(Math.abs(boxes.reduce((sum,c)=>sum+c.L,0)-52.96)<1e-6);
 assert.ok(Math.abs(boxes[0].h-boxes[3].h)>.04);
 // ワープ後は以前の向き・ロールを持ち越さない。減速で前が沈み、停止後は収束する。
 road.roadPoint=s=>({x:0,y:0,z:-s,h:0});
 ctx.Susp.roughAt=()=>0;
 pose(2000,0,3,1/60);
 assert.ok(Math.abs(us[3].motion.rearLat)<1e-6&&us[0].motion.roll.x===0);
 for(let i=1;i<=60;i++) pose(2000+3*i/60-1.5*(i/60)**2,0,3-i/20,1/60);
 assert.ok(us[0].motion.pitch.x>.005);
 for(let i=0;i<180;i++) pose(2001.5,0,0,1/60);
 assert.ok(Math.abs(us[0].motion.pitch.x)<1e-6);
 train.dispose(rig);
 // 鼻先で押し、各荷台に引かれ、最後尾で符号が変わる。左右反転・離隔・速度・空気密度。
 const force=(d,x=5,v=24,rho=1.17)=>M.wake(null,d,x,0,v,-27,rho);
 assert.ok(force(-2)<0&&[14,30,46,59].every(d=>force(d)>0)&&force(53)<0);
 assert.equal(force(-2,5),-force(-2,-5));
 assert.ok(force(-2,9)>force(-2)&&force(-2,5,10)>force(-2)&&force(-2,5,24,1)>force(-2));
 assert.ok(force(-20)===0&&force(85)===0&&force(10,60)===0);
 const v={...road,s:500,lateral:-2.4,roadTrains:[{sVis:511.4}]};
 assert.ok(V.trainWake.call(v,{},24)<0);
 v.roadPoint=()=>({ow:true});
 assert.equal(V.trainWake.call(v,{},24),0);
 v.roadTrains=[];
 const cars=Traffic.cars;
 const c={kind:"rt",mesh:new THREE.Group(),lat:2.6,s:498,L:53,v:27,mode:"pass"};
 Traffic.cars=[c];
 assert.ok(V.trainWake.call(v,{},16)<0);
 c.s=514;
 assert.ok(V.trainWake.call(v,{},16)>0);
 c.s=565;c.lat=-2.4;
 const draft=V.draft.call(v);
 c.lat=2.6;
 assert.ok(draft>0&&draft<=.45&&V.draft.call(v)<draft*.001);
 Traffic.cars=cars;
}
console.log("PASS ロードトレインの連結・内輪差・減速と接地・車線変更・横力と後流");

{
 const S=vm.runInContext(fs.readFileSync(require.resolve("../js/audio.js"),"utf8")+"\nSnd",ctx);
 for(const [speed,side] of [[-27,1],[27,-1]]){
  const pitch=x=>S.truckPitch(20,speed,side*x,5);
  assert.ok(pitch(30)>1&&pitch(-30)<1);
  assert.equal(pitch(0),1);
  assert.ok(pitch(.01)-pitch(-.01)<.001);
 }
 assert.equal(S.truckPitch(20,20,-50,3),1);
}
console.log("PASS 対向・追い越しの音程が接近から通過まで連続し、等速並走では一定");

// 表裏、接地、タイヤの溝の距離、古い跡への上書きを実際のジオメトリで検証。
vm.runInContext(fs.readFileSync(require.resolve("../js/render/skid.js"),"utf8"),ctx);
{
 const {Skid,Ruts,WetTrk}=vm.runInContext("({Skid,Ruts,WetTrk})",ctx);
 const scene=new THREE.Scene(), road={g:.04,h:0};
 const wheel=[{px:1,py:.4,lock:true,Fz:560}];
 for(const marks of [Skid,Ruts,WetTrk]){
  const strength=marks===Skid?Skid.kOf:marks===Ruts?Ruts.kOfSink(.02):.8;
  const trace=d=>marks.frame(scene,0,d*.04,-d,0,wheel,strength,road);
  trace(0);trace(.7);
  const g=marks.mesh.geometry;
  assert.equal(g.drawRange.count,6);
  const [a,b,c]=[...g.index.array.slice(0,3)].map(i=>new THREE.Vector3().fromBufferAttribute(g.attributes.position,i));
  assert.ok(b.sub(a).cross(c.sub(a)).y>0);
  assert.ok(Math.abs(a.y-.052)<1e-6);
  if(marks!==WetTrk){
   assert.ok(Math.abs(g.attributes.uv.getY(2)-1.4)<1e-5);
   assert.ok(marks.mesh.material.map.image.data.length<=16384);
  }
  wheel[0].Fz=0;trace(1.4);wheel[0].Fz=560;trace(2.1);
  assert.equal(marks.n,1);
  trace(28);
  assert.equal(marks.n,1);
  g.attributes.position.updateRange.count=-1;
  marks.n=marks.MAX-1;trace(29);
  assert.equal(g.attributes.position.updateRange.count,12);
  trace(30);
  assert.equal(g.drawRange.count,marks.MAX*6);
  assert.equal(g.attributes.position.updateRange.count,marks.MAX*12);
  marks.clear();assert.equal(g.drawRange.count,0);
  const pair=[{px:0,py:-.5,lock:true},{px:0,py:.5,lock:true}];
  for(const d of [0,1]) marks.frame(scene,-4.8,0,-d,0,pair,strength,{...road,L:5,R:5},-4.8);
  assert.equal(marks.n,1);
  const left=marks===Ruts;
  assert.equal(!!marks.last[0],left);
  assert.equal(!!marks.last[1],!left);
  assert.ok(Math.abs(marks.last[left?0:1].y-(left?-.0125:0))<1e-6);
  marks.dispose();assert.equal(scene.children.length,0);
 }
}
console.log("PASS ブレーキ痕・土の轍・濡れたタイヤ跡の表面、坂道、離地、ワープ、転送範囲と上限");
{
 const {RoadDust:D,Spray:S,Traffic}=vm.runInContext("({RoadDust,Spray,Traffic})",ctx);
 const v={...skyView,scene:new THREE.Scene(),car:new THREE.Group(),s:200,road:{},lateral:-2.4,cx:-2.4,cz:-200,ch:0};
 const q={L:5,R:5,g:0,h:0,x:0,y:0,z:-200};
 v.roadPoint=()=>q;
 const es={km:400,v:21,lastCross:-6,tireW:[{px:1,py:-.5,Fz:700},{px:1,py:.5,Fz:700}]};
 const old=Traffic.cars,oldGet=ctx.SceneMats.get,oldView=atmosphere.view;
 ctx.innerHeight=600;ctx.Rain={wet:0};ctx.SceneMats.get=()=>null;atmosphere.view=v;Traffic.cars=[];
 const frame=()=>S.update(v,es,1/30);
 frame();
 assert.ok(!D.pts&&!S.own);
 v.cx=v.lateral=-4.65;
 es.km=1; frame(); es.km=400;
 q.deck=true;frame();q.deck=false;
 es.tireW[0].Fz=0;frame();es.tireW[0].Fz=700;
 assert.ok(!D.pts);
 frame();
 const g=D.pts.geometry,a=g.attributes;
 assert.equal(D.count,2);
 assert.equal(v.scene.children.length,1);
 assert.ok(a.position.getX(0)<-5&&a.drift.getX(0)>0);
 es.lastCross=6;v.cz-=1;frame();
 assert.ok(a.drift.getX(2)<0&&a.position.getZ(0)>a.position.getZ(2));
 for(let i=0;i<230;i++) frame();
 assert.equal(g.drawRange.count,D.max);
 assert.equal(D.pts.geometry,g);
 es.v=0;for(let i=0;i<60;i++) frame();
 assert.ok(!D.pts.visible);
 // 追い越し車の最後尾が路肩へ出たときだけ発生。遠くの車は対象外。
 const obj=new THREE.Group();v.scene.add(obj);
 obj.userData.zf=-9.4;
 obj.userData.units=[{zR:-40,motion:{ready:true,x:4.8,y:0,z:-202,rearLat:4.8}}];
 Traffic.cars=[{mesh:obj,s:250,L:53,W:2.6,v:24,lat:2.6}];
 obj.position.set(0,0,-150);frame();assert.ok(!D.pts.visible);
 obj.position.set(0,0,-30);frame();assert.ok(D.pts.visible);
 Traffic.cars=[];
 ctx.Rain.wet=.7;es.v=20;frame();
 assert.ok(!D.pts&&S.own.pts.visible);
 ctx.Rain.wet=0;frame();
 assert.ok(!S.own&&D.pts);
 v.road={};es.v=0;frame();assert.ok(!D.pts);
 S.reset();v.scene.remove(obj);assert.equal(v.scene.children.length,0);
 Traffic.cars=old;atmosphere.view=oldView;ctx.SceneMats.get=oldGet;delete ctx.Rain;
}
console.log("PASS 砂埃は乾いた路肩と接地輪から発生、横風・車両距離・粒数上限・降雨・道路再生成に追従");

{
 // 下草を含め、遠くのユーカリは従来の2房 (各6面) に収める。
 assert.equal(tpl("gumLimb").p.length,tpl("trunk").p.length);
 for(let i=0;i<20;i++){
  const b=new BatchSet(); srand(271+i);
  PR.tree(b,i*3.7,0,-i,"woodland",1,1);
  const leaves=b.get("leafc");
  assert.ok([8,12].includes(leaves.p.length/9));
  assert.equal(leaves.p.length,leaves.n.length);
  assert.equal(leaves.uv.length*3,leaves.p.length*2);
  PR.mulga(b,2*i,0,i,1,i%2);
  PR.saltbush(b,-i,0,i);
  for(const part of Object.values(b.b)){
   assert.ok(part.p.every(Number.isFinite)&&part.n.every(Number.isFinite));
   assert.ok(part.c.every(Number.isFinite));
  }
 }
}
console.log("PASS 遠景のユーカリと下草の面数・曲がった枝と低木の頂点");
{
 const V=vm.runInContext("View",ctx);
 const car=new THREE.Group(),shade=new THREE.Mesh(new THREE.PlaneGeometry(2,5),new THREE.MeshBasicMaterial());
 car.add(shade); car.userData.contact=shade;
 const q={h:.4,g:.06}, h=.84;
 const normal=new THREE.Vector3(-Math.sin(q.h)*q.g,1,Math.cos(q.h)*q.g).normalize();
 for(const roll of [-.24,0,.2]){
  car.position.set(8,1.7+roll,-42);
  car.rotation.set(roll*.3,-h,roll,"YXZ");
  V.groundContact(car,q,1.7,h,0,false);
  const pos=shade.getWorldPosition(new THREE.Vector3());
  assert.ok(pos.distanceTo(new THREE.Vector3(8,1.708,-42))<1e-6);
  const up=new THREE.Vector3(0,0,1).transformDirection(shade.matrixWorld);
  assert.ok(up.distanceTo(normal)<1e-6);
  assert.ok(shade.visible&&shade.material.opacity===1);
 }
 V.groundContact(car,q,1.7,h,.3,false);
 assert.equal(shade.material.opacity,.5);
 V.groundContact(car,q,1.7,h,0,true);
 assert.ok(!shade.visible);
}
console.log("PASS YATAの接地影は坂道でサスペンションの上下・ピッチ・ロールに追従せず横転中は消える");
{
 // 実際のサスの山と横桟の中心が一致するか。テスト用の Susp は後で戻す。
 const previous=ctx.Susp;
 const susp=vm.runInNewContext(fs.readFileSync(require.resolve("../js/susp.js"),"utf8")+"\nSusp");
 susp.params=()=>({roadK:1});
 ctx.Susp=susp;
 const bar=vm.runInContext('tpl("gridBar")',ctx);
 for(const grade of [-.08,0,.08]){
  const batch=new BatchSet(),solid=batch.get("solid"),add=solid.add.bind(solid),centres=[];
  solid.add=(t,m,c)=>{
   if(t===bar){
    const {x,y,z}=new THREE.Vector3().setFromMatrixPosition(m);
    assert.equal(x,1); // 左 4 m / 右 6 m
    assert.ok(Math.abs(y+grade*z-.013)<1e-6);
    assert.ok(Math.abs(susp.gridAt(-z))<1e-12);
    assert.ok(susp.gridAt(-z+.065)<-.0024);
    centres.push(z);
   }
   add(t,m,c);
  };
  PR.cattleGrid(batch,4,6,grade);
  assert.equal(centres.length,23);
  centres.forEach((z,i)=>assert.ok(Math.abs(z-(i-11)*.13)<1e-6));
  assert.ok(solid.p.every(Number.isFinite)&&solid.n.every(Number.isFinite));
  assert.equal(batch.toGroup(new THREE.Group()).children.length,1);
 }
 ctx.lerp=(a,b,t)=>a+(b-a)*t;
 const v=Object.create(vm.runInContext("View",ctx)), lm={km:1,t:"grid"};
 v.road={builtS:100}; v.sOfKm=()=>50;
 v.roadPoint=s=>({x:s,y:s*.04,z:0,h:Math.PI/2,g:.04,L:4,R:6});
 v._gridWarning=new THREE.Mesh(new THREE.PlaneGeometry(),mat);
 v.scene=new THREE.Scene();
 const ground=scenery.groundY;
 scenery.groundY=(_,s,off)=>s*.04-.05;
 let mesh;
 try{ mesh=v.mkLandmark(lm); } finally{ scenery.groundY=ground; }
 v.scene.add(mesh);
 assert.equal(mesh.children.length,3);
 for(const m of mesh.children) assert.ok(m.geometry.attributes.position.array.every(Number.isFinite));
 const plate=mesh.children.find(m=>m.geometry===v._gridWarning.geometry);
 assert.ok(plate.position.distanceTo(new THREE.Vector3(-7,1.1,30))<1e-6);
 const disposed=[];
 for(const m of mesh.children) m.geometry.addEventListener("dispose",()=>disposed.push(m));
 v.removeLandmark({lm,mesh});
 assert.equal(v.scene.children.length,0);
 assert.equal(disposed.length,2);
 assert.ok(!disposed.includes(plate));
 console.log("PASS 注意標識は道路の向きと標高を反映して手前に配置、通過後は共有板を残して解放");
 ctx.Susp=previous;
 const grp=new THREE.Group();
 scenery.wires({grp},[[-9,1,0],[-6,2,0],null,[6,2,0],[9,1,0]],[1],.03,0x625447);
 assert.equal(grp.children.length,1);
 const wire=grp.children[0].geometry.attributes.position;
 for(let i=0;i<wire.count;i+=2) assert.ok(wire.getX(i)*wire.getX(i+1)>0);
 assert.equal(wire.getY(0),2);
 assert.equal(wire.getY(wire.count/2-1),3);
}
console.log("PASS 格子の間隔とサスの位相・勾配・左右非対称の幅、柵は地形に追従して車道を横切らない");
{
 for(const left of [true,false]){
  const bs=new BatchSet(),retro=bs.get("retroB");
  const part=Crash.part(bs,"solidB",name=>PR.guidePost(bs,0,0,0,0,left,name));
  const body=part.bt;
  assert.ok(Math.min(...body.p.filter((_,i)=>i%3===1))<0);
  assert.ok((body.p.length+retro.p.length)/9<=20);
  for(let i=0;i<retro.p.length;i+=3){
   const front=retro.p[i+2]>0;
   assert.equal(retro.n[i+2]>0,front);
   assert.equal(retro.c[i]>retro.c[i+1]*2,front===left);
  }
  bs.toGroup(new THREE.Group());
  const broken=Crash.extract([part,{bt:retro,a:0,b:retro.p.length/3}]);
  assert.equal(broken.children.length,2);
 }
 const bs=new BatchSet();
 PR.fencePost(bs,0,0,2,0);
 const steel=bs.get("solid");
 assert.equal(steel.p.length/9,24);
 assert.ok(steel.n.every(Number.isFinite));
}
console.log("PASS 反射板の表裏と左右・地中の根元・衝突時の分離、鋼製杭の面数");
{
 const side=scenery.stationSide;
 assert.equal(side({n:"NOONAMAH On left Fuel"}),-1);
 assert.equal(side({n:"Fuel Left hand side"}),-1);
 assert.equal(side({n:"On right CLOSED"}),1);
 assert.equal(side({n:"THREE WAYS Roadhouse"}),1);
 ctx.LANDMARKS=[{km:42,n:"On left",t:"roadhouse"},{km:60,n:"On right",t:"roadhouse"},{km:42,t:"camp"}];
 const v={road:{builtS:800},sOfKm:k=>k*10,roadPoint:s=>({x:s,z:0,L:5,R:8,h:Math.PI/2})};
 const lots=scenery.stationLots(v,400,470);
 assert.equal(lots.length,1);
 assert.equal(scenery.stationLots(v,400,470,420).length,2);   // 木を置くときは、先の給油所の敷地も見る
 assert.ok(scenery.inStation(lots,420,-27));
 assert.ok(scenery.inStation(lots,420,-7)); // 店の前の進入路
 assert.ok(!scenery.inStation(lots,420,0));
 assert.ok(!scenery.inStation(lots,420,27));
 assert.ok(!scenery.inStation(lots,438,-7));
 assert.ok(!scenery.inStation(lots,450,-27));
 assert.ok(scenery.inStation(scenery.stationLots(v,584,590),600,30));
 delete ctx.LANDMARKS;
}
console.log("PASS ロードハウスの左右と道幅・区画のまたぎ、前庭と進入路に植生を置かない");
{
 const station=(sd,level,closed)=>{
  ctx.GFX.key=()=>level;ctx.PHOTO.use=()=>level!=="low";srand(291);
  const bs=new BatchSet();
  PR.roadhouse(bs,sd*27,.045,0,sd*Math.PI/2,{closed});
  const tiles=bs.get("retail");
  let shops=0,pumps=0;
  for(let i=0;i<tiles.uv.length;i+=12){
   const j=i*1.5;
   if(tiles.uv[i]<.875){
    assert.ok(tiles.n[j]*sd<-.99); // 正面が道路を向く
    assert.ok(tiles.p[j]*sd>27);
    shops++;
   }else if(tiles.uv[i+1]<.25){
    assert.ok(tiles.p[j]*sd<27);
    pumps++;
   }
  }
  assert.equal(shops,closed?0:2);
  assert.equal(pumps,6);
  for(const a of Object.values(bs.b)) for(const v of [a.p,a.c,a.uv,a.n]) assert.ok(v.every(Number.isFinite));
  assert.ok(!bs.b.shop);
  return {next:vm.runInContext("rnd()",ctx),count:bs.b.solid.p.length/9};
 };
 for(const sd of [-1,1]){
  const high=station(sd,"high",false),mid=station(sd,"mid",false),low=station(sd,"low",false);
  assert.equal(high.next,mid.next);
  assert.equal(high.next,low.next);
  assert.ok(high.count>mid.count);
  assert.equal(station(sd,"high",true).next,high.next);
 }
 ctx.GFX.key=()=>"high";ctx.PHOTO.use=()=>true;
}
console.log("PASS 給油機と店の向き・閉店表示・画質別の詳細と乱数維持");

// 2025 年の対戦相手。実際のガレージと同じチーム名で造形を選び、距離と充電状態を切り替える。
{
 const canvas=new Proxy({},{get:()=>()=>{}});
 const env=vm.createContext({THREE,SceneMats:ctx.SceneMats,GFX:{},PHOTO:{use:()=>true},
  Path2D:class{},document:{createElement:()=>({getContext:()=>canvas})}});
 for(const k of ["geobatch","props","hiddenvalley","opponents"]){
  vm.runInContext(fs.readFileSync(require.resolve("../js/render/"+k+".js"),"utf8"),env,{filename:k});
 }
 const {HV,Opponents}=vm.runInContext("({HV,Opponents})",env);
 let sheet;
 assert.equal(Opponents.build(),null);
 const teams=HV.TEAMS.filter(t=>t&&t.no!=="61");
 for(const level of ["high","low"]){
  env.GFX.key=()=>level;
  const numbers=new Set();
  let cells;
  for(const tm of teams){
   const car=Opponents.build(tm), {number,top,parts,tiltSign}=car.userData;
   numbers.add(number);
   if(tm.no) assert.equal(number,+tm.no);
   const box=new THREE.Box3().setFromObject(top);
   assert.ok(box.min.z>=-2.51&&box.max.z<=2.51&&box.max.x<=1.01&&box.min.x>=-1.01);
   assert.ok(box.max.y>=1&&box.max.y<1.6);
   const [body,trim,shell,panel,glass]=parts.map(p=>p.mesh);
   if(sheet) assert.equal(sheet,shell.material.map);
   sheet=shell.material.map;
   const {lens,lensStart,stop}=car.userData;
   const off=lens.array.slice();
   Opponents.brake(car,true);
   assert.ok(stop.color.r>.8);
   for(let i=lensStart;i<lens.count;i++) assert.ok(lens.getX(i)>1);
   assert.deepEqual(lens.array.slice(0,lensStart*3),off.slice(0,lensStart*3));
   const updated=lens.version;
   Opponents.brake(car,true);
   assert.equal(lens.version,updated);
   Opponents.brake(car,false);
   assert.deepEqual(lens.array,off);
   assert.ok(stop.color.r<.8);
   assert.equal(glass.material.transparent,level==="high");
   const occupied=trim.geometry.drawRange.count;
   const cabin=new THREE.Box3().setFromObject(glass).getCenter(new THREE.Vector3());
   if([3,88].includes(number)) assert.ok(cabin.x>.5);
   if([2,7,8,10,21].includes(number)) assert.ok(Math.abs(cabin.x)<.01);
   if(number===8) assert.ok(box.max.y>1.3);
   assert.ok(Math.abs(new THREE.Box3().setFromObject(trim).min.y)<.001);
   if(cells) assert.equal(panel.material.map,cells);
   cells=panel.material.map;
   top.rotation.z=.6*tiltSign; car.updateMatrixWorld();
   assert.equal(body.matrixWorld.elements[1],0);
   assert.ok(Math.abs(panel.matrixWorld.elements[1])>.5);
   const vertex=new THREE.Vector3();
   top.traverse(m=>{
    if(!m.isMesh) return;
    const p=m.geometry.attributes.position;
    for(let i=0;i<p.count;i++) assert.ok(vertex.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).y>0,tm.team);
   });
   Opponents.range(car,10);
   assert.equal(trim.geometry.drawRange.count<occupied,level==="high");
   assert.equal(glass.material.opacity,1);
   top.rotation.z=0;
   Opponents.range(car,10);
   assert.equal(trim.geometry.drawRange.count,occupied);
   assert.equal(glass.material.opacity<1,level==="high");
   let close=0,distant=0;
   Opponents.range(car,200);
   for(const {mesh,near,far} of parts){
    const g=mesh.geometry;
    assert.equal(g.drawRange.count,far);
    assert.equal(g.drawRange.start,near);
    for(const i of g.index.array) assert.ok(i<g.attributes.position.count);
    assert.ok(g.attributes.normal.array.every(Number.isFinite));
    close+=near; distant+=far;
   }
   assert.ok(close/3<7000&&distant<close*.36);
   assert.equal(glass.material.opacity,1);
   Opponents.range(car,80); assert.ok(car.userData.far);
   Opponents.range(car,40); assert.equal(body.geometry.drawRange.start,0);
  }
  assert.equal(numbers.size,25);
 }
 console.log("PASS 対戦車25台の固有形状・接地・充電・窓・表示の共有・制動灯・距離切替");
 // 画質「PV」の車体 (pv-opponents.js): 同じ寸法・接地・充電・灯火の決まりを守る
 {
  const any=()=>{ const f=function(){}; return new Proxy(f,{get:(_,k)=>k===Symbol.toPrimitive?()=>0:k==="data"?new Uint8ClampedArray(128*128*4):any(),apply:()=>any(),set:()=>true}); };
  let lv=0, tmp=0;
  Object.assign(env,{PV:{on:()=>true},PVT:{solar(){ tmp++; }},document:{createElement:()=>({getContext:()=>any()})}});
  env.GFX.key=()=>"pv"; env.GFX.pvLevel=()=>lv;
  vm.runInContext(fs.readFileSync(require.resolve("../js/render/pv-opponents.js"),"utf8"),env,{filename:"pv-opponents"});
  const {PVOpp,PR,BatchSet}=vm.runInContext("({PVOpp,PR,BatchSet})",env), vertex=new THREE.Vector3();
  assert.equal(Opponents.build(),null);
  for(lv of [0,2]) for(const tm of teams){
   const car=Opponents.build(tm), u=car.userData, {top,parts,tiltSign}=u;
   assert.ok(u.pv);
   if(tm.no) assert.equal(u.number,+tm.no);
   car.updateMatrixWorld(true); const box=new THREE.Box3(); for(const q of parts) box.union(new THREE.Box3().setFromObject(q.mesh));   // 接地の影は除く
   assert.ok(box.min.z>=-2.52&&box.max.z<=2.53&&box.max.x<=1.01&&box.min.x>=-1.01,tm.team);
   assert.ok(box.max.y>=.99&&box.max.y<=1.6&&box.min.y>=-.001,tm.team);
   assert.ok(Math.abs(new THREE.Box3().setFromObject(u.lower).min.y)<.002,tm.team);
   const off=u.lens.array.slice(); Opponents.brake(car,true); assert.ok(u.stop.color.r>.8&&u.lens.getX(0)>1); Opponents.brake(car,false); assert.deepEqual(u.lens.array,off);
   let close=0,distant=0;
   for(const {mesh,near,far} of parts){ const g=mesh.geometry, n=g.attributes.position.count; close+=near; distant+=far; for(const k of ["position","normal","uv","color"]) assert.ok(g.attributes[k].array.every(Number.isFinite),tm.team+k); for(const i of g.index.array) assert.ok(i<n); }
   assert.ok(close/3<(lv?18000:36000)&&distant<close*.36,tm.team);
   const full=u.lower.geometry.drawRange.count;
   top.rotation.z=.6*tiltSign; car.updateMatrixWorld();
   top.traverse(m=>{ if(!m.isMesh) return; const p=m.geometry.attributes.position; for(let i=0;i<p.count;i++) assert.ok(vertex.fromBufferAttribute(p,i).applyMatrix4(m.matrixWorld).y>0,tm.team); });
   Opponents.range(car,10); assert.ok(u.lower.geometry.drawRange.count<full); top.rotation.z=0; Opponents.range(car,10); assert.equal(u.lower.geometry.drawRange.count,full);
   Opponents.range(car,200); for(const {mesh,near,far} of parts){ assert.equal(mesh.geometry.drawRange.start,near); assert.equal(mesh.geometry.drawRange.count,far); }
  }
  // 展示車: 形はチームごとに 1 回だけ作る。乱数を使わず、近景と遠景を持つ
  lv=0; const bs=new BatchSet(), grp=new THREE.Group(); for(let i=0;i<3;i++) PR.solarCar(bs,i*4,0,0,0,"cat",0xffffff,teams[0].team); bs.toGroup(grp);
  const still=grp.children.filter(o=>o.name==="pvStill"); assert.equal(still.length,3); assert.equal(still[0].levels.length,2); assert.equal(still[0].children[1].geometry,still[2].children[1].geometry); assert.equal(tmp,0);
  console.log("PASS 画質「PV」の対戦車25台: 寸法・接地・充電・灯火・距離切替・展示車の共有");
 }
}
{
 const env=vm.createContext({clamp:(x,a,b)=>Math.max(a,Math.min(b,x)),speedLimitAt:()=>110});
 const cars=vm.runInContext(fs.readFileSync(require.resolve("../js/render/teams.js"),"utf8")+"\nTeamCars",env);
 const view={s:0,road:{builtS:200},SEG:1,roadPoint:()=>({L:5}),kmOfS:()=>0};
 const a={mode:"lane",lat:-2.4,s:100,v:20}, tm={status:"run",vSet:72};
 const tick=(v,acc)=>{
  a.v=v;
  cars.idm=()=>acc;
  cars.step(view,{hour:12},tm,a,[],.01);
  return a.braking;
 };
 assert.equal(tick(20,-.55),false);
 assert.equal(tick(20,-1),true);
 assert.equal(tick(20,-.55),true);
 assert.equal(tick(20,-.25),false);
 assert.equal(tick(0,-1),false);
 console.log("PASS 対戦車の減速度による制動灯の点灯・消灯と境界のちらつき防止");
}
{
 const {yataRide,yataTyre}=vm.runInContext("({yataRide,yataTyre})",ctx);
 const car=new THREE.Group(),S={zd:.1,thd:.15};
 const state=yataRide(car,{trainFy:220,gLat:.02,gLong:.3},S,1/30,28);
 assert.ok(state.side>0&&state.lift>0&&state.fore>0);
 for(let i=0;i<120;i++) yataRide(car,{},S,1/30,0);
 assert.ok(Math.abs(state.side)+Math.abs(state.lift)+Math.abs(state.fore)<1e-6);
 const tyre=new THREE.Mesh(new THREE.BoxGeometry(),mat),spokes=[new THREE.Group()];
 const motion=yataTyre(car,tyre,{rOut:.08,rb:.20},.26,.02,spokes);
 const shader={uniforms:{},vertexShader:"#include <begin_vertex>"};
 tyre.material.onBeforeCompile(shader);
 motion(.005,25);
 assert.ok(!spokes[0].visible&&car.children[0].visible);
 assert.equal(shader.uniforms.tyreFlex.value.y,.005);
 motion(0,0);
 assert.ok(spokes[0].visible&&!car.children[0].visible);
 assert.equal(shader.uniforms.tyreFlex.value.y,0);
 const state0=vm.runInContext("_rngState",ctx);
 for(const kind of ["rubber","box","animal"]){
  const batch=new BatchSet();
  PR.vergeObject(batch,{x:0,y:0,z:0,h:.2},kind,.75);
  const p=batch.get("solid").p;
  assert.ok(p.length>0&&p.every(Number.isFinite));
 }
 assert.equal(state0,vm.runInContext("_rngState",ctx));
}
console.log("PASS 風圧・加減速への視点追従、接地荷重とスポークの切替、路肩の小物の乱数保持");

{ // 急カーブ (半径 8 m) の外側: 点ごとの帯のすき間でも路面と判定し、路面の外・内側の遠い点は判定しない。
 const pts=[], R0=8, SEG=2.5;
 for(let i=0;i<8;i++){ const h=-i*SEG/R0; pts.push({x:R0*Math.cos(h),z:R0*Math.sin(h),h,L:5,R:5}); }   // 左曲がり。右 (+) が外側
 const view={road:{pts},SEG}, at=(k,r)=>scenery.mainHit(view,r*Math.cos(-k*SEG/R0),r*Math.sin(-k*SEG/R0),.8);
 for(let k=0;k<=6;k+=.125){
  for(const lat of [-3,0,3.9,4.9]) assert.ok(at(k,R0+lat),`路面の上 k=${k} lat=${lat}`);
  assert.ok(!at(k,R0+6.2),`路面の外 k=${k}`);
 }
 assert.ok(!scenery.mainHit(view,0,0,.8));
}
console.log("PASS 急カーブの外側でも路面の判定にすき間がない");

{ // Coober Pedy。チャンク境界、左右、路面との競合、画質別の負荷と乱数を確認
 const canvas=new Proxy({},{get:()=>()=>{}});
 ctx.document={createElement:()=>({getContext:()=>canvas})};
 vm.runInContext(fs.readFileSync(require.resolve("../js/render/coober-pedy.js"),"utf8"),ctx);
 const opal=vm.runInContext("CooberPedy",ctx);
 function build(km,level,hit=false){
  ctx.GFX.key=()=>level;
  const site={view:{sOfKm:k=>k},bs:new BatchSet(),signs:[],grp:new THREE.Group()};
  let center;
  const sc={at:(v,s,x)=>(center={x,y:0,z:-s,h:0}),mainHit:()=>false,surfHit:()=>hit,bldFree:()=>true};
  const before=vm.runInContext("_rngState",ctx);
  opal.place(sc,{...site,s0:km-.1,s1:km});
  assert.equal(site.signs.length,0);
  opal.place(sc,{...site,s0:km,s1:km+.1});
  assert.equal(vm.runInContext("_rngState",ctx),before);
  assert.equal(site.signs.length,hit?0:1);
  if(!hit) assert.equal(Math.sign(site.signs[0].position.x),km===2173?-1:1);
  const pos=site.bs.get("solid").p;
  for(const name of ["solid","rock"]){
   const p=site.bs.get(name).p;
   for(let i=0;i<p.length;i+=3) assert.ok(Math.hypot(p[i]-center.x,p[i+1],p[i+2]-center.z)<20,"部品が敷地外まで延びていない");
  }
  return pos.length/9;
 }
 for(const km of [2173,2182.03,2193]){
  const low=build(km,"low"), high=build(km,"high");
  assert.ok(low>0&&low<high&&high<6000,km+" km triangles "+low+" / "+high);
  assert.equal(build(km,"high",true),0);
 }
 delete ctx.document;
}
console.log("PASS Coober Pedy の記念碑と採掘場、描画量・道路との重なり・乱数保持");

{ // Route Notes の記念碑と Adelaide。地物・画質・チャンク境界・ワープ後の破棄を検証。
 const env=vm.createContext({THREE,SceneMats:ctx.SceneMats,PHOTO:{use:()=>false},GFX:{key:()=>"high"},
  clamp:ctx.clamp,document:{createElement:()=>({getContext:()=>new Proxy({},{get:()=>()=>{}})})}});
 for(const name of ["biome","geobatch","props","landmarks","adelaide"]){
  vm.runInContext(fs.readFileSync(require.resolve("../js/render/"+name+".js"),"utf8"),env);
 }
 const {RouteLandmarks:icons,Adelaide:adl,BatchSet:B}=vm.runInContext("({RouteLandmarks,Adelaide,BatchSet})",env);
 const clean=bs=>{
  let n=0;
  for(const b of Object.values(bs.b)){
   for(const a of [b.p,b.c,b.n])assert.ok(a.every(Number.isFinite));
   n+=b.p.length/9;
  }
  return n;
 };
 const sc={at:(v,s,off)=>({x:off,y:0,z:-s,h:0}),surfHit:()=>false,mainHit:()=>false,
  pavedSite:()=>false,waterSite:()=>false,inStation:()=>false,realBld:()=>false,bldFree:()=>true};
 const world=km=>({view:{sOfKm:k=>(k-km)*1000,kmOfS:s=>km+s/1000},bs:new B(),grp:new THREE.Group(),
  signs:[],kmA:km,kmB:km+.1,s0:0,s1:100,bOcc:{cells:new Set(),CS:4}});
 const before=vm.runInContext("_rngState",env);
 for(const [km,side] of [[1074,1],[1464,1],[1474,-1],[1489,-1],[1789,1],[1794,-1],[2994,-1],[3019.4,-1]]){
  const c=world(km);
  icons.place(sc,{...c,s0:-100,s1:0,kmA:km-.1,kmB:km});
  icons.place({...sc,surfHit:()=>true},c);
  assert.equal(c.signs.length,0);
  icons.place(sc,c);
  assert.equal(c.clearLots.length,1);
  const lot=c.clearLots[0];
  assert.ok(scenery.reservedLot(c,lot.x,lot.z));
  assert.ok(!scenery.reservedLot(c,lot.x+lot.r+1,lot.z));
  assert.equal(Math.sign(c.signs[0].position.x),side);
  assert.ok(clean(c.bs)>0);
 }
 const distant=new B();
 adl.distant(distant,0,0,0,1,12,8,4);
 assert.equal(clean(distant),10);
 const row=[3000.04,35,14,11,1.5,4,1];
 env.ROUTE_BUILDINGS=[row,row.slice(),[3000.05,-40,10,8,0,5,3]];
 const c=world(3000);
 env.Route={base:1}; adl.suburbs(sc,c);assert.equal(clean(c.bs),0);
 env.Route.base=60;adl.suburbs({...sc,mainHit:()=>true},c);assert.equal(clean(c.bs),0);
 let built=0;adl.suburbs({...sc,bldFree:()=>++built},c);
 assert.equal(built,2);assert.ok(c.bOcc.cells.size>0&&clean(c.bs)>0);
 for(const b of [[3025.206,203.3,81.1,38.2],[3025.266,111.3,83.1,35],[3025.309,81.9,42.9,25.5],[3025.514,90.8,84.3,49.9]]){
  const m=world(b[0]);assert.ok(adl.special(m,b,{x:0,y:0,z:0},.31));assert.ok(clean(m.bs)>0);
  for(const bt of Object.values(m.bs.b))assert.ok(bt.p.every(t=>Math.abs(t)<55));
 }
 env.Geo={shape:true,f:()=>0,sBearing:()=>0};
 env.ROUTE_SKYLINE=[[0,0,54,26,0,138],[0,0,12,8,0,5]];
 const v={...c.view,road:{builtS:800},scene:new THREE.Scene(),roadPoint:s=>({x:0,y:0,z:-s})};
 adl.skyline(v,3023);assert.equal(v.scene.children.length,0);
 adl.skyline(v,3025);adl.skyline(v,3026);
 assert.equal(v.scene.children.length,1);assert.equal(new THREE.Box3().setFromObject(v.road.cbd).max.y,138);
 let disposed=0;const n=v.road.cbd.children.length;
 for(const m of v.road.cbd.children)m.geometry.addEventListener("dispose",()=>disposed++);
 adl.release(v);assert.equal(disposed,n);assert.equal(v.scene.children.length,0);
 assert.equal(vm.runInContext("_rngState",env),before);
}
console.log("PASS Stuart Highway の記念碑、Adelaide の区画・植物園・高層ビル・再生成");

{ // Adelaide の街区。交差点・車庫は空け、等倍区間の裏通りでのみ縦列駐車。
 let quality="high", blocked=false;
 const env=vm.createContext({THREE,SceneMats:ctx.SceneMats,PHOTO:{use:()=>true},GFX:{key:()=>quality},
  Collide:{test:()=>blocked},clamp:ctx.clamp});
 for(const name of ["biome","geobatch","props","landmarks","adelaide-streets"])
  vm.runInContext(fs.readFileSync(require.resolve("../js/render/"+name+".js"),"utf8"),env);
 const {AdelaideStreets:streets,PR:props,BatchSet:B}=vm.runInContext("({AdelaideStreets,PR,BatchSet})",env);
 const seed=vm.runInContext("_rngState",env), cars=[];
 props.car=(bs,x,y,z,ry)=>cars.push([x,y,z,ry]);
 const c={bs:new B(),view:{SHOULDER:8.5,road:{builtS:400},roadPoint:s=>({x:0,z:-s})},
  stations:[],bOcc:{CS:4,cells:new Set()}};
 const sc={at:(view,s,x)=>({x,y:0,z:-s,h:0,face:Math.sign(x)*Math.PI/2}),capAt:(_,q)=>q,
  groundY:()=>0,surfHit:()=>false,inStation:()=>false,waterSite:()=>false,inRab:()=>false,reservedLot:()=>false};
 const line={a:{x:30,y:0,z:-10},b:{x:30,y:0,z:-24},w:3.7,seed:7,line:1};
 const cross={a:{x:20,y:0,z:-16},b:{x:44,y:0,z:-16},w:3.7,seed:7,line:2};
 streets.sideStreets(sc,c,[line,cross]);
 streets.sideStreets(sc,c,[{...line,edge:true}]);
 streets.sideStreets(sc,c,[{...line,w:3.5}]);
 blocked=true; streets.sideStreets(sc,c,[line]); blocked=false;
 quality="low"; streets.sideStreets(sc,c,[line]); quality="high";
 assert.equal(cars.length,0);
 streets.sideStreets(sc,c,[line]);
 assert.equal(cars.length,1);
 assert.ok(Math.abs(cars[0][0]-32.57)<.001&&cars[0][1]===.12&&cars[0][2]===-17);
 const before=c.bs.b.pavement;
 streets.lot({...sc,surfHit:()=>true},c,120,30,13,15,true,1);
 assert.equal(c.bs.b.pavement,before);
 assert.equal(streets.lot(sc,c,120,30,13,15,true,1),true);
 assert.ok(c.bs.b.pavement.p.every((v,i)=>i%3!==0||v>=8.49));
 assert.ok(cars.length>1&&cars.slice(1).every(([x])=>x>15));
 streets.corner(c,{x:23,y:0,z:0,L:18,W:12},Math.PI/2,7,0,2,0,-20);
 assert.ok(c.bs.b.retail.p.length>0&&c.bs.b.retail.p.every((v,i)=>i%3!==2||v>9));
 const driveway={...c,access:[],bs:new B()};
 streets.access({...sc,brNear:()=>false},driveway,100,-29,{w:13,d:11});
 assert.deepEqual([...driveway.access].map(a=>a.u),[100,91.7]);
 assert.equal(driveway.access[1].sd,-1);
 const garden=new B();
 streets.garden(garden,0,0,0,0,13,11,0xbb9977);
 assert.ok(garden.b.brick.p.every((v,i)=>i%3!==0||Math.abs(v)>.76&&Math.abs(v)<=6.51));
 for(const bs of [garden,c.bs])for(const batch of Object.values(bs.b)){
  assert.ok(batch.p.every(Number.isFinite)&&batch.n.every(Number.isFinite));
  assert.equal(batch.p.length,batch.n.length);
 }
 assert.equal(seed,vm.runInContext("_rngState",env));
}
console.log("PASS Adelaide の庭と門・歩道・角店・裏通りの駐車位置・交差点の除外・乱数保持");
