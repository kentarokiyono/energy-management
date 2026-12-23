#!/usr/bin/env node
"use strict";
/* MPC (モデル予測制御): 走りながら、その時点の予報で残りの区間の速度配分と CS での追加充電を動的計画法で決め直し、
  次の決め直しの地点までだけ実際の天気で走る。これをゴールまでくり返す (解析用)
  戦略 F (analysis/strat-f.js: 完全予知) と同じ解き方を、予報の天気で使う。実戦で使える情報だけで決める
 使い方: node analysis/strat-mpc.js --ctx ctx.json --pol st.json --cis 12,40,... [--every 250] [--block 20] [--k 20]
         [--speeds 35:105:10] [--extra 0,15,30] [--floor 0.03] [--refine 0] [--known-stops 0] [--threads T] [--out FILE]
         [--step 25 --soc-dev 0.03 --t-dev 15] [--day 1] [--fc-k 0.95] [--fall far] [--late-step 10 --late-from 132] [--trace FILE] [--ckpt-dir DIR] [--soc-guard 0.02] [--save-dir DIR]
  計画に使う天気: その朝の予報 (条件の fcM[その日]: 傾向タブと同じ予報のずれ)。分からないもの (トラブル停車・運用のロス・暴風雨・後半の悪化) は計画では無し
   (風・突風は天気データのまま。予報のずれは日射だけ: 既存の走り方の先読みと同じ前提)
  計画が立たない (どの速度でも完走できない見込み) ときは、既存の走り方 (--pol) で次の地点まで走る
  --floor: 計画で守る電池の下限 (予報のずれへの余裕)
  決め直しのきっかけ: --every km ごと・--day 1 で毎朝 (その日の予報)・--step km ごとに計画の見込みと比べ、電池が --soc-dev (割合) 以上か時刻が --t-dev 分以上遅れたら
  --fall far: 計画が立たないとき、既存の走り方の代わりに、電池の下限 0 で解き直し、それでも無理なら最も遠くまで行ける配分で走る
  --late-step: --late-from 時 (経過 h。132 = Day6 12:00) 以降は、この km ごとに確かめる (締め切り間際のずれに早く気づく)
  --soc-guard: 計画どおりの速度で走る途中で電池がこの割合を切ったら、発電と釣り合う速度まで落とす (計画が予報より楽観だったときの電池切れを防ぐ)
  --gust-slow 1: 突風の警告で、次の正時まで止まる代わりに警告を下回る速度まで落とす (設定 gustSlow の既存の走り方と同じ規則。設定が gustSlow のときはこれを付けて比べる)
  --save-dir: 1 条件ずつ DIR/c-<条件>.json に保存。止めてもう一度同じコマンドを流すと、済んだ条件は飛ばす (割り振りは早く終わった並列から順に次の条件)
  --fc-k: 計画の日射を予報 × この倍率にする (予報のずれへの保守的な見込み)
  --known-stops 1: トラブル停車・運用のロスを計画でも知っている (上限の目安。実戦では分からない)
  --trace FILE: --cis の最初の 1 条件だけを解き、判断の記録 (決め直しごとの計画・見込み・理由、MPC・既存・F の走行、予報と実際の天気) を FILE へ (分析画面の MPC タブで読む)
   記録には解き直し用に計算の設定 (車両の値を含む ctx) と条件を入れる。公開しないこと (--trace-ctx 0 で入れない: 解き直しはできない) */
const fs=require("fs"), os=require("os"), { Worker, isMainThread, parentPort, workerData }=require("worker_threads"), E=require("./engine"), F=require("./strat-f");
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ A[a.slice(2)]=process.argv[i+1]; i++; } }
const rng=(s)=>{ const o=new Set(); for(const q of s.split(",")){ const [a,b,c]=q.split(":").map(Number); if(b==null) o.add(a); else for(let x=a;x<=b+1e-9;x+=c) o.add(+x.toFixed(3)); } return [...o].sort((x,y)=>x-y); };   /* "50:80:5,90,100" */
/* 計画用の条件: 実際の天気の倍率の代わりに、その朝 (iss 日目) の予報 */
function planCond(cd,iss,known,fk){ const f=cd.fcM[Math.min(6,iss)], dk=cd.dayK.map((k,d)=> d<iss? k : f[d]*(fk||1));
 return {...cd,dayK:dk,fcM:cd.fcM.map(()=>dk.slice()),fcDayK:dk.slice(),trb:known? cd.trb : null,storm:null,late:0,_c:undefined,_a:undefined}; }
/* 記録を間引く: [km, 時刻 (h), 電池 %, 速度] を 2 km か 15 分ごと (停車の前後は残す) */
function thin(tr){ const o=[]; let L=null; for(let i=0;i<(tr||[]).length;i++){ const p=tr[i], last=i===tr.length-1;
  if(!L||last||p[0]-L[0]>=2||p[1]-L[1]>=0.25||(p[3]===0)!==(L[3]===0)){ L=[p[0],p[1],p[2],p[3]]; o.push(L); } } return o; }
/* 決め直し: 定期 (--every km)・その日の朝の予報 (--day 1)・計画からのずれ (--soc-dev 電池の割合, --t-dev 分。--step km ごとに確かめる) */
function mpc(e,cd,base,pol,o,T){ const C=e.C, B=o.block, S0=o.step||o.every; let st=null, km=0, nPlan=0, nFall=0, nTrig=0, t0=Date.now(), last=null, plan=null, kmPlan=-1e9, trig=false, why="出発";
 const CK=o.ckpt;   /* 途中保存 (--ckpt-dir): 確かめの地点ごとに状態を書き、作業環境の再起動のあとは続きから解く */
 if(CK&&fs.existsSync(CK)){ const k=JSON.parse(fs.readFileSync(CK,"utf8")); ({st,km,nPlan,nFall,nTrig,kmPlan,trig,why}=k); plan=k.plan? {...k.plan,cp:planCond(cd,k.plan.iss,o.known,o.fk)} : null; t0-=k.sec*1000; }
 while(true){ const iss=st? Math.floor(st.abs/24) : 0;
  if(plan&&!trig) why= o.day&&plan.iss!==iss? "朝の予報" : km-kmPlan>=o.every-1e-6? "定期" : why;
  const due=!plan||trig||km-kmPlan>=o.every-1e-6||(o.day&&plan.iss!==iss);
  if(due){ const cp=planCond(cd,iss,o.known,o.fk), j0=Math.floor((km+1e-6)/B); let p=F.solve(e,cp,base,{...o,seeds:[],start:st,j0}); nPlan++; if(!p.ok) nFall++;
   if(!p.ok&&o.fall==="far"){ const p0=o.floor>0? F.solve(e,cp,base,{...o,floor:0,seeds:[],start:st,j0}) : p;   /* 下限 0 なら完走できるか */
    if(p0.ok) p=p0; else if(p0.farSp) p={ok:true,far:true,fin:null,spFull:p0.farSp,extra:p0.farExtra||{},sp:p0.farSp.slice(j0)}; }
   plan={p,cp,st0:st,iss}; kmPlan=km; trig=false;
   if(T){ const d={abs:st?st.abs:null,km,soc:st?st.soc:null,why,ok:!!p.ok,far:!!p.far,iss,fc:cp.dayK.map(x=>+x.toFixed(3)),st:st?{...st}:null};
    if(p.ok){ const ex=[]; for(const k in p.extra) ex[k]=p.extra[k]; const q=e.run(cp,{...base,sp:p.spFull,spStep:B,csExtraArr:ex,start:st},true);
     Object.assign(d,{fin:p.fin,j0,sp:p.spFull.slice(j0,Math.ceil(C.total/B)),extra:p.extra,pred:thin(q.trace)}); }
    T.dec.push(d); } }
  const S=o.lateStep&&st&&st.abs>=o.lateFrom? Math.min(S0,o.lateStep) : S0, kmNext=Math.floor((km+1e-6)/S+1)*S, uk=kmNext>=C.total-1e-6? null : kmNext, p=plan.p;
  let r; if(p.ok){ const ex=[]; for(const k in p.extra) ex[k]=p.extra[k]; r=e.run(cd,{...base,sp:p.spFull,spStep:B,csExtraArr:ex,start:st,untilKm:uk},!!T);
   if(r.part&&(o.socDev||o.tDev)){ const q=e.run(plan.cp,{...base,sp:p.spFull,spStep:B,csExtraArr:ex,start:plan.st0,untilKm:uk},false);
    if(!q.part|| (o.socDev&&Math.abs(r.state.soc-q.state.soc)>o.socDev) || (o.tDev&&(r.state.abs-q.state.abs)*60>o.tDev)){ trig=true; nTrig++;
     const dS=(r.state.soc-q.state.soc)*100, dT=(r.state.abs-q.state.abs)*60; why= !q.part? "見込みでは止まる" : o.socDev&&Math.abs(dS)>o.socDev*100? `電池のずれ ${dS>0?"+":""}${dS.toFixed(1)} %` : `遅れ ${dT.toFixed(0)} 分`; } } }
  else r=e.run(cd,{...pol,start:st,untilKm:uk},!!T);
  if(T&&r.trace) T.mpc.push(...r.trace);
  last=r; if(!r.part) break; st=r.state; km=st.km;
  if(CK){ fs.writeFileSync(CK+".tmp",JSON.stringify({st,km,nPlan,nFall,nTrig,kmPlan,trig,why,sec:(Date.now()-t0)/1000,plan:plan&&{p:plan.p,st0:plan.st0,iss:plan.iss}})); fs.renameSync(CK+".tmp",CK); } }
 return {ok:last.ok,fin:last.ok?last.fin:null,km:last.km,why:last.why||"",minSoc:last.minSoc,nPlan,nFall,nTrig,sec:(Date.now()-t0)/1000}; }
if(!isMainThread){ const w=workerData, e=E.load({ctx:w.ctx});   /* 1 条件ずつ受け取り、解いたら返して次をもらう (早く終わった worker が残りを引き取る) */
 parentPort.on("message",ci=>{ if(ci==null) return process.exit(0); const cd=e.cond(ci), b=e.run(e.cond(ci),w.pol,false), m=mpc(e,cd,w.base,w.pol,w.o.ckptDir? {...w.o,ckpt:`${w.o.ckptDir}/ck-${ci}.json`} : w.o);
  parentPort.postMessage({ci,year:cd.year,base:{ok:b.ok,fin:b.ok?b.fin:null,km:b.km,why:b.why},...m}); });
 parentPort.postMessage(null); return; }
function OPT(){ return {every:+A.every||250,block:+A.block||20,k:+A.k||20,speeds:rng(A.speeds||"35:105:10"),extra:(A.extra||"0,15,30").split(",").map(Number),floor:A.floor!=null?+A.floor:0.03,refine:A.refine==="1",known:A["known-stops"]==="1",step:+A.step||0,day:A.day==="1",socDev:+A["soc-dev"]||0,tDev:+A["t-dev"]||0,fk:+A["fc-k"]||1,fall:A.fall||"",lateStep:+A["late-step"]||0,lateFrom:A["late-from"]!=null? +A["late-from"] : 132,ckptDir:A["ckpt-dir"]||null}; }
/* 1 条件の判断の記録 (分析画面の MPC タブ用) */
function traceOne(pol,base,o){ const e=E.load({ctx:A.ctx}), ci=+A.cis.split(",")[0], cd=e.cond(ci), T={dec:[],mpc:[]};
 process.stderr.write(`判断の記録: 条件 ${ci}\n`);
 const m=mpc(e,cd,base,pol,o,T), b=e.run(e.cond(ci),pol,true);
 const fs0=F.solve(e,e.cond(ci),base,{...o,seeds:[],start:null,j0:0}); let f=null;
 if(fs0.ok){ const ex=[]; for(const k in fs0.extra) ex[k]=fs0.extra[k]; f=e.run(e.cond(ci),{...base,sp:fs0.spFull,spStep:o.block,csExtraArr:ex},true); }
 const t0=T.mpc.length? T.mpc[0][1] : 8; for(const d of T.dec){ if(d.abs==null) d.abs=t0; if(d.soc==null) d.soc=1; d.soc=+(d.soc*100).toFixed(1); }
 const res=r=>r? {ok:!!r.ok,fin:r.ok?r.fin:null,km:+r.km.toFixed(1),why:r.why||"",trace:thin(r.trace)} : null;
 const out={kind:"bwsc-mpc-trace",v:1,ci,year:cd.year,total:e.C.total,cs:e.C.cs.map(c=>+c.km.toFixed(1)),block:o.block,o,
  wx:{act:cd.dayK.map(x=>+x.toFixed(3)),fc:cd.fcM.map(r=>r.map(x=>+x.toFixed(3)))},
  cond:(({_c,_a,...c})=>c)(e.cond(ci)),base,ctx:A["trace-ctx"]==="0"? null : (({years,loc,locW,hours,gustCal,...c})=>c)(e.S.ctx),   /* 天気 (years・地点) は分析画面が足し直す */
  mpc:{ok:m.ok,fin:m.fin,km:+m.km.toFixed(1),why:m.why,nPlan:m.nPlan,nTrig:m.nTrig,trace:thin(T.mpc)},b0:res(b),f:res(f),dec:T.dec};
 fs.writeFileSync(A.trace,JSON.stringify(out)); process.stderr.write(`→ ${A.trace} (決め直し ${T.dec.length} 回・${m.ok?"完走":"未完走"})\n`); }
if(!A.ctx||!A.pol||!A.cis){ console.log(fs.readFileSync(__filename,"utf8").split("\n").slice(2,17).join("\n")); process.exit(1); }
(async()=>{
 const pol=JSON.parse(fs.readFileSync(A.pol,"utf8")).levels[0].pol, base={...pol,fxGustStop:true,fxGustSlow:A["gust-slow"]==="1",socGuard:+A["soc-guard"]||0};
 const o=OPT(); if(A.trace) return traceOne(pol,base,o);
 const cis=A.cis.split(",").map(Number), SD=A["save-dir"]||null, res=[];
 if(SD){ fs.mkdirSync(SD,{recursive:true}); for(const ci of cis){ const f=`${SD}/c-${ci}.json`; if(fs.existsSync(f)) res.push(JSON.parse(fs.readFileSync(f,"utf8"))); } }
 const have=new Set(res.map(r=>r.ci)), todo=cis.filter(ci=>!have.has(ci)), T=Math.max(1,Math.min(+A.threads||os.cpus().length,todo.length)); let done=res.length;
 process.stderr.write(`MPC: 条件 ${cis.length} (済み ${res.length})・決め直し ${o.every} km ごと・区切り ${o.block} km・状態 ${o.k}・電池の下限 ${o.floor}・確かめ ${o.step||o.every} km・朝 ${o.day?1:0}・ずれ SOC ${o.socDev}/${o.tDev} 分・予報 ×${o.fk}・並列 ${T}\n`);
 let qi=0; const t0=Date.now();
 await Promise.all(todo.length? [...Array(T)].map(()=>new Promise((ok,ng)=>{ const w=new Worker(__filename,{workerData:{ctx:A.ctx,base,pol,o}});
  w.on("message",r=>{ if(r){ res.push(r); done++; if(SD){ const f=`${SD}/c-${r.ci}.json`; fs.writeFileSync(f+".tmp",JSON.stringify(r)); fs.renameSync(f+".tmp",f); }
    const el=(Date.now()-t0)/3600e3, nNew=done-have.size; process.stderr.write(`\r  ${done}/${cis.length}  残り約 ${(el/nNew*(cis.length-done)).toFixed(1)} h   `); }
   if(qi<todo.length) w.postMessage(todo[qi++]); else { w.postMessage(null); ok(); } }); w.on("error",ng); })) : []);
 res.sort((a,b)=>a.ci-b.ci);
 const fmt=(a)=>{ if(a==null||!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.round((h%1)*60)%60).padStart(2,"0")}`; };
 console.log("\n条件   年    既存の走り方         MPC                   計画 (立たず) ずれ  秒");
 for(const r of res) console.log(`${String(r.ci).padStart(4)}  ${r.year}  ${(r.base.ok?"完走 "+fmt(r.base.fin):"失敗 "+r.base.km.toFixed(0)+"km").padEnd(20)} ${(r.ok?"完走 "+fmt(r.fin):"失敗 "+r.km.toFixed(0)+"km "+r.why).padEnd(22)} ${String(r.nPlan).padStart(3)} (${r.nFall}) ${r.nTrig}  ${r.sec.toFixed(0)}`);
 const n=res.length, a=res.filter(r=>r.base.ok).length, m=res.filter(r=>r.ok).length, mo=res.filter(r=>r.ok&&!r.base.ok).length, bo=res.filter(r=>!r.ok&&r.base.ok).length;
 console.log(`\n完走: 既存 ${a}/${n}・MPC ${m}/${n} (MPC だけ ${mo}・既存だけ ${bo})`);
 if(A.out) fs.writeFileSync(A.out,JSON.stringify({o,ctx:A.ctx,pol:A.pol,res}));
})();
