"use strict";
// 公開形状のみを独立したページで組み立てる。面積の計算は STL 取り込み用の格子投影と共通。
const path=require("node:path"), {chromium}=require("playwright");
async function measure(){
 const browser=await chromium.launch();
 try{
  const page=await browser.newPage();
  for(const name of ["lib/three.min","data/vehicle-public","render/yata","pv-geometry-worker"]){
   await page.addScriptTag({path:path.resolve(__dirname,"../js/"+name+".js")});
  }
  return await page.evaluate(()=>{
   window.clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
   const body=YATA_PUBLIC_BODY, car=buildYATA(body,true,true), points=[];
   // 公開諸元の車輪を円柱で近似する。光源・接地影・内装は投影しない。
   for(const [x,z,r,w] of body.wheels){
    const tyre=new THREE.Mesh(new THREE.CylinderGeometry(r,r,w,64));
    tyre.rotation.z=Math.PI/2; tyre.position.set(x,r,z); car.group.add(tyre);
   }
   car.group.updateMatrixWorld(true);
   const p=new THREE.Vector3();
   car.group.traverse(o=>{
    if(!o.isMesh||o.material.transparent) return;
    const g=o.geometry, pos=g.attributes.position, idx=g.index;
    for(let i=0;i<(idx||pos).count;i++){
     p.fromBufferAttribute(pos,idx?idx.getX(i):i).applyMatrix4(o.matrixWorld);
     points.push(p.x,p.y,p.z);
    }
   });
   return [5,2.5].map(grid_mm=>{
    const area=(a,b)=>silhouette(points,a,b,grid_mm/1000);
    return {grid_mm,frontal_m2:area(0,1),side_m2:area(2,1),top_m2:area(0,2)};
   });
  });
 }finally{ await browser.close(); }
}
module.exports=measure;
if(require.main===module) measure().then(rows=>console.log(JSON.stringify(rows,null,2)));
