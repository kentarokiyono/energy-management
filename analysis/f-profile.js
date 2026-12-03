#!/usr/bin/env node
"use strict";
/* 戦略 F の速度配分と既存の走り方の違い (解析用)
 使い方: node analysis/f-profile.js --f f.json --x ctxX.json:resX.json [--name B]
  F が完走した条件で、F と X を走り直して比べる: 日ごとの平均速度・時間帯ごとの速度・突風の警告で止まった時間・日末の電池・CS の追加充電 */
const fs=require("fs"), E=require("./engine");
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ A[a.slice(2)]=process.argv[i+1]; i++; } }
const F=JSON.parse(fs.readFileSync(A.f)), [cx,rx]=A.x.split(":"), nm=A.name||"X", H=E.loadHist();
const ef=E.load({ctx:F.ctx,hist:H}), ex=E.load({ctx:cx,hist:H}), LX=JSON.parse(fs.readFileSync(rx)).levels[0];
const agg={F:{}, X:{}}, add=(o,k,v)=>{ (o[k]=o[k]||[]).push(v); };
let n=0, ext=[];
for(const r of F.res){ if(!(r.ok&&r.check&&r.check.ok)) continue; n++;
 const arr=[]; for(const k in r.extra) arr[k]=r.extra[k]; ext.push(Object.values(r.extra).reduce((a,b)=>a+b,0));
 const rf=ef.run(ef.cond(r.ci),{...F.base,sp:[...r.sp,r.sp[r.sp.length-1]],spStep:F.o.block,csExtraArr:arr},true), rx_=ex.run(ex.cond(r.ci),LX.pol,true);
 for(const [k,rr] of [["F",rf],["X",rx_]]){ const t=rr.trace, o=agg[k]; add(o,"stop",rr.stormStop);
  for(let d=1;d<=6;d++){ const x=t.filter(p=>Math.floor(p[1]/24)+1===d); let km=0,h=0; for(let i=1;i<x.length;i++){ const dt=x[i][1]-x[i-1][1]; if(dt<0.5){ km+=x[i][0]-x[i-1][0]; h+=dt; } } if(h>0) add(o,"v"+d,km/h); if(x.length) add(o,"soc"+d,x[x.length-1][2]); }
  for(let i=1;i<t.length;i++){ const dt=t[i][1]-t[i-1][1]; if(dt>0&&dt<0.5){ const hh=Math.floor(t[i][1]%24); add(o,"h"+hh,t[i][3]); } } } }
const m=(a)=>a&&a.length? a.reduce((p,v)=>p+v,0)/a.length : NaN;
console.log(`F が完走した ${n} 条件で F と ${nm} を比べる (${nm} は自分の結果のまま。完走・失敗を問わない)`);
console.log("日ごとの走行中の平均速度 [km/h]:   "+[1,2,3,4,5,6].map(d=>`D${d} F ${m(agg.F["v"+d]).toFixed(1)}/${nm} ${m(agg.X["v"+d]).toFixed(1)}`).join("  "));
console.log("日末の電池 [%]:                      "+[1,2,3,4,5].map(d=>`D${d} F ${m(agg.F["soc"+d]).toFixed(0)}/${nm} ${m(agg.X["soc"+d]).toFixed(0)}`).join("  "));
console.log("時間帯ごとの速度 [km/h]:             "+[8,9,10,11,12,13,14,15,16].map(h=>`${h}時 F ${m(agg.F["h"+h]).toFixed(0)}/${nm} ${m(agg.X["h"+h]).toFixed(0)}`).join("  "));
console.log(`突風の警告・暴風雨で止まった時間の平均: F ${m(agg.F.stop).toFixed(2)} h / ${nm} ${m(agg.X.stop).toFixed(2)} h`);
console.log(`CS の追加充電 (F、全 CS の合計の平均): ${m(ext).toFixed(0)} 分`);
