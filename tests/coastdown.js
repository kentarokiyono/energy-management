"use strict";
const assert=require("node:assert/strict");
const {header,calibrate}=require("../analysis/coastdown");
const {P,Model}=require("./lib/load")().run("({P,Model})");
const options={mass:265,rot:10,holdout:"test",frontal:.82};
const target={Crr:.0033,CdA:.081};
// 既知の係数から細かい時間刻みで速度を作り、1 秒ごとの測定値だけを渡す。
function run(id,start,head,grade,params=target){
 const e={m:options.mass,grade,head,cross:2,rho:1.16,Ttyre:33};
 P.Crr=params.Crr; P.Cd=params.CdA/P.frontal;
 let v=start, out="";
 for(let t=0;t<=30;t++){
  out+=[id,t,v*3.6,grade,head,e.cross,e.rho,e.Ttyre,1].join(",")+"\n";
  for(let j=0;j<100;j++) v-=Model.resist(v,e).total/((e.m+options.rot)*100);
 }
 return out;
}
const train=header+"\n"+run("fast",30,3,.001)+run("slow",14,-1,-.001);
const csv=train+run("test",23,1,.002);
const result=calibrate(csv,options);
assert.ok(result.improved&&result.rmse_N.after<.01);
assert.equal(result.trainWindows,12); assert.equal(result.testWindows,6);
assert.ok(Math.abs(result.set.Crr-target.Crr)<1e-5);
assert.ok(Math.abs(result.set.Cd*options.frontal-target.CdA)<1e-4);
const other=calibrate(train+run("test",22,1,.001,result.baseline),options);
assert.deepEqual(other.fit,result.fit);
assert.ok(!other.improved&&!other.set);
assert.throws(()=>calibrate(train,options),/検証走行/);
assert.throws(()=>calibrate(csv.replace(",33,1",",33,0"),options),/惰行/);
assert.throws(()=>calibrate(csv.replace(",33,1",",,1"),options),/単位/);
assert.throws(()=>calibrate(csv.replace("fast,1,","fast,0,"),options),/時刻/);
assert.throws(()=>calibrate(csv,{...options,mass:NaN}),/総質量/);
const constant=csv.split("\n").map((line,i)=>{
 if(!i||!line) return line;
 const [id,t]=line.split(",");
 return [id,t,60,0,0,0,1.16,33,1].join(",");
}).join("\n");
assert.throws(()=>calibrate(constant,options),/分離/);
console.log("PASS 惰行の合成ログで抵抗係数を復元・独立走行で検証・欠測と識別不能を拒否");
