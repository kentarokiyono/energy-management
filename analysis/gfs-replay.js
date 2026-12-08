#!/usr/bin/env node
"use strict";
/* 当時の GFS 予報での過去再現: 2021〜2025 年の実際の天気の上で、毎朝の予報を 3 通りにして同じ方針を走らせ、完走率を比べる
  perfect = 予報が当たる (ずれ 0) / model = 傾向タブの予報のずれ (正規分布・fcLv・リードで大きく) / gfs = その年・その朝の実際の GFS 予報 (analysis/out/gfs-table.json)
  どの方法でも日ごとの天気の上乗せ (dayK) は 1 (その年の天気そのもの)。ほかの条件 (風・突風・トラブル・CS の待ち ...) は同じ ci で同じ (対応のある比較)
 使い方: node analysis/gfs-replay.js --ctx ctx.json --pol st.json [--n 2000] [--threads T] [--seed S] [--table analysis/out/gfs-table.json] [--out res.json]
  表は python3 analysis/fc_err_gfs.py --table analysis/out/gfs-table.json で作る */
const fs=require("fs"), os=require("os"), { Worker, isMainThread, parentPort, workerData }=require("worker_threads");
const E=require("./engine");
const MODES=["perfect","model","gfs"];
const WRAP=`(function(){ const o=sampleCond, G=__G;
 sampleCond=function(r,R,ys){ const c=o(r,R,G.years), M=G.mode, d0=Math.round(C.doy0)-234;   /* レース 1 日目 = 8/22 から d0 日目 (2025: 8/24) */
  c.dayK=c.dayK.map(()=>1);
  const one=()=>c.dayK.map(()=>1), lk=(l)=>0.75+0.13*l;
  if(M==="perfect") c.fcM=c.dayK.map(one);
  else if(M==="model") c.fcM=c.dayK.map((_,i)=>c.dayK.map((k,d)=> d<i? 1 : Math.max(0.5,1+gauss(r)*c.fcLv*lk(d-i))));
  else { const T=G.table[String(c.year)]; c.fcM=c.dayK.map((_,i)=>c.dayK.map((k,d)=>{ if(d<i) return 1; const td=T&&T[String(d0+d)], L=Math.min(5,d-i), row=td&&td[String(L)];
    return row? Math.max(0.5,row[Math.min(d,row.length-1)]) : 1; })); }   /* 500 km 区間の d 番目 ≒ d 日目に走る所 */
  c.fcDayK=c.fcM[0]; return c; }; })()`;
if(!isMainThread){
 const e=E.load({ctx:workerData.ctx,seed:workerData.seed}); e.box.__G={years:workerData.years,table:workerData.table,mode:workerData.mode}; e.ev(WRAP);
 const out=[]; for(const ci of workerData.cis){ const cd=e.cond(ci), r=e.run(cd,workerData.pol,false); out.push([ci,r.ok?1:0,cd.year,r.ok?r.fin:null,r.why||""]); }
 parentPort.postMessage(out); return;
}
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ const v=process.argv[i+1]; if(v==null||v.startsWith("--")) A[a.slice(2)]=true; else { A[a.slice(2)]=v; i++; } } }
if(!A.ctx||!A.pol){ console.log(fs.readFileSync(__filename,"utf8").split("\n").slice(2,7).join("\n")); process.exit(1); }
const N=+A.n||2000, T=+A.threads||os.cpus().length, seed=+A.seed||0;
const table=JSON.parse(fs.readFileSync(A.table||"analysis/out/gfs-table.json","utf8")).ratio, years=Object.keys(table).map(Number).sort();
const pol=A.pol.trim().startsWith("{")? JSON.parse(A.pol) : JSON.parse(fs.readFileSync(A.pol,"utf8")).levels[0].pol;
(async()=>{
 const t0=Date.now(), R={};
 for(const mode of MODES){ const cis=[...Array(N).keys()], parts=[...Array(T)].map((_,k)=>cis.filter(c=>c%T===k));
  R[mode]=(await Promise.all(parts.map(p=>new Promise((ok,ng)=>{ const w=new Worker(__filename,{workerData:{ctx:A.ctx,pol,cis:p,seed,years,table,mode}}); w.on("message",ok); w.on("error",ng); })))).flat().sort((a,b)=>a[0]-b[0]);
  const ok=R[mode].filter(r=>r[1]).length; console.log(`${mode.padEnd(8)} 完走率 ${(ok/N*100).toFixed(1)} % (${ok}/${N})・${((Date.now()-t0)/1000).toFixed(0)} 秒`); }
 const rate=(m,f)=>{ const x=R[m].filter(f); return x.length? x.filter(r=>r[1]).length/x.length*100 : NaN; };
 console.log("\n年ごとの完走率 [%]   perfect   model    gfs    (n)");
 for(const y of years){ const f=r=>r[2]===y; console.log(`  ${y}            ${rate("perfect",f).toFixed(1).padStart(6)}  ${rate("model",f).toFixed(1).padStart(6)} ${rate("gfs",f).toFixed(1).padStart(6)}   ${R.gfs.filter(f).length}`); }
 const pair=(a,b)=>{ let n10=0,n01=0; for(let i=0;i<N;i++){ if(R[a][i][1]&&!R[b][i][1]) n10++; if(!R[a][i][1]&&R[b][i][1]) n01++; } return {d:(n10-n01)/N*100,n10,n01}; };
 console.log("\n対応のある差 (pt): 前者だけ完走 / 後者だけ完走");
 for(const [a,b] of [["perfect","gfs"],["perfect","model"],["model","gfs"]]){ const p=pair(a,b); console.log(`  ${a} − ${b}: ${p.d>=0?"+":""}${p.d.toFixed(2)}  (${p.n10} / ${p.n01})`); }
 if(A.out) fs.writeFileSync(A.out,JSON.stringify({kind:"gfs-replay",ctx:A.ctx,seed:seed||20261202,n:N,years,res:R}));
})();
