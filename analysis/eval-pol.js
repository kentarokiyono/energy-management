#!/usr/bin/env node
"use strict";
/* 決めた方針 1 つを、評価の条件 (eff-sens.js と同じ並び) で走らせる (解析用。方針を選び直さない)
 使い方: node analysis/eval-pol.js --ctx ctx.json --pol res.json|'{"vcap":..}' [--n 4000] [--threads T] [--seed S (既定 20261202。別の値 = 独立した条件の組)] [--cexpr "JS" (感度分析用: 読み込み後に計算エンジンの中で実行。例 "C.roll=C.roll.map(x=>x/1.2)" = 横転・警告の閾値を 1.2 倍)] [--out FILE]
  --pol に eff-sens.js の結果を渡すと、その levels[0] の方針を使う
 出力: 完走率と、eff-sens.js と同じ形の条件ごとの結果 (per) → analysis/paired.py で対応のある比較ができる */
const fs=require("fs"), os=require("os"), path=require("path"), { Worker, isMainThread, parentPort, workerData }=require("worker_threads");
const E=require("./engine"), CFG=require("./lib/cfg"), PF=require("./lib/preflight");
if(!isMainThread){ const e=E.load({ctx:workerData.ctx,seed:workerData.seed,legacy:workerData.legacy}); if(workerData.cexpr) e.ev(workerData.cexpr); const out=[]; for(const ci of workerData.cis){ const r=e.run(e.cond(ci),workerData.pol,false); out.push([ci,r.ok?1:0,r.ok?r.fin:null,["","電池切れ","Day6 17 時までにゴールできない","突風で横転・コースアウト","Day1 の日没までに Katherine に着けない","CS の締め切りに遅れた","天気のデータなし"].indexOf(r.why),+(r.missMin||0).toFixed(1),r.missAt!=null?r.missAt:-2,+r.km.toFixed(1),r.E?Math.round(r.E.spill):null,r.E?r.E.spillD.map(Math.round):null,r.E?Math.round(r.E.spillMv):null,+(r.minSoc||0).toFixed(4),+(r.eUse||0).toFixed(3),+(r.eSun||0).toFixed(3),r.E?Math.round(r.E.loss):null,(r.dayKm||[]).map(x=>Math.round(x))]); } parentPort.postMessage(out); return; }
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ const v=process.argv[i+1]; if(v==null||v.startsWith("--")) A[a.slice(2)]=true; else { A[a.slice(2)]=v; i++; } } }
const N=+A.n||4000, T=+A.threads||os.cpus().length;
let pol=A.pol.trim().startsWith("{")? JSON.parse(A.pol) : JSON.parse(fs.readFileSync(A.pol,"utf8")).levels[0].pol;
const raceH=(a)=>{ const d=Math.floor(a/24), h=a-d*24; return d*9+Math.min(9,Math.max(0,h-8)); };
(async()=>{ { const e0=E.load({ctx:A.ctx,legacy:!!A.legacy}); if(A.cexpr) e0.ev(A.cexpr); PF.runOrDie(e0,pol,A); }   /* 設定の確かめと計算の前の確かめ (不合格なら止まる) */
 const t0=Date.now(), cis=[...Array(N).keys()], parts=[...Array(T)].map((_,k)=>cis.filter(c=>c%T===k));
 const res=(await Promise.all(parts.map(p=>new Promise((ok,ng)=>{ const w=new Worker(__filename,{workerData:{ctx:A.ctx,pol,cis:p,seed:+A.seed||0,cexpr:A.cexpr||"",legacy:!!A.legacy}}); w.on("message",ok); w.on("error",ng); })))).flat().sort((a,b)=>a[0]-b[0]);
 const per={ok:res.map(r=>r[1]).join(""),race:res.map(r=>r[2]!=null?+raceH(r[2]).toFixed(3):null),why:res.map(r=>r[3]),miss:res.map(r=>r[4]),at:res.map(r=>r[5]),km:res.map(r=>r[6]),spill:res.map(r=>r[7]),spillD:res.map(r=>r[8]),spillMv:res.map(r=>r[9]),minSoc:res.map(r=>r[10]),eUse:res.map(r=>r[11]),eSun:res.map(r=>r[12]),batLoss:res.map(r=>r[13]),dayKm:res.map(r=>r[14])};   /* spill = 満充電であふれた発電 [Wh] (spillD 日ごと・spillMv 走行中)、eUse・eSun [kWh] */
 const ok=res.filter(r=>r[1]).length; console.log(`完走率 ${(ok/N*100).toFixed(1)} % (${ok}/${N})・${((Date.now()-t0)/1000).toFixed(0)} 秒`);
 if(A.out) fs.writeFileSync(A.out,JSON.stringify({kind:"eval-pol",ctx:A.ctx,seed:+A.seed||20261202,cexpr:A.cexpr||null,cfgRec:CFG.record(JSON.parse(fs.readFileSync(A.ctx,"utf8")),{seed:+A.seed||20261202,cexpr:A.cexpr||null,argv:process.argv.slice(2),legacy:!!A.legacy}),levels:[{lv:1,pol,per,opt:{rate:ok/N}}]}));
})();
