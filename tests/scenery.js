"use strict";
// node tests/scenery.js — GPU なしで距離切替・衝突変形・カメラ切替を検証
const assert=require("node:assert/strict"), fs=require("node:fs"), vm=require("node:vm");
const THREE=require("../js/lib/three.min.js"), mat=new THREE.MeshStandardMaterial();
const ctx=vm.createContext({THREE, SceneMats:{get:()=>({mat,cast:true})},
 PHOTO:{use:()=>true}, GFX:{key:()=>"high"}, VR:{on:()=>false}});
for(const name of ["biome","geobatch","props","crash","grass"]){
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
