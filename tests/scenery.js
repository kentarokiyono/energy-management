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
