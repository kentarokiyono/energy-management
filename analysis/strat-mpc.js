#!/usr/bin/env node
"use strict";
/* MPC (モデル予測制御): 走りながら、その時点の予報で残りの区間の速度配分と CS での追加充電を動的計画法で決め直し、
  次の決め直しの地点までだけ実際の天気で走る。これをゴールまでくり返す (解析用)
  戦略 F (analysis/strat-f.js: 完全予知) と同じ解き方を、予報の天気で使う。実戦で使える情報だけで決める
 使い方: node analysis/strat-mpc.js --ctx ctx.json --pol st.json --cis 12,40,... [--every 250] [--block 20] [--k 20]
         [--speeds 35:105:10] [--extra 0,15,30] [--floor 0.03] [--refine 0] [--known-stops 0] [--threads T] [--out FILE]
         [--step 25 --soc-dev 0.03 --t-dev 15] [--day 1] [--fc-k 0.95]
  計画に使う天気: その朝の予報 (条件の fcM[その日]: 傾向タブと同じ予報のずれ)。分からないもの (トラブル停車・運用のロス・暴風雨・後半の悪化) は計画では無し
   (風・突風は天気データのまま。予報のずれは日射だけ: 既存の走り方の先読みと同じ前提)
  計画が立たない (どの速度でも完走できない見込み) ときは、既存の走り方 (--pol) で次の地点まで走る
  --floor: 計画で守る電池の下限 (予報のずれへの余裕)
  決め直しのきっかけ: --every km ごと・--day 1 で毎朝 (その日の予報)・--step km ごとに計画の見込みと比べ、電池が --soc-dev (割合) 以上か時刻が --t-dev 分以上遅れたら
  --fc-k: 計画の日射を予報 × この倍率にする (予報のずれへの保守的な見込み)
  --known-stops 1: トラブル停車・運用のロスを計画でも知っている (上限の目安。実戦では分からない) */
const fs=require("fs"), os=require("os"), { Worker, isMainThread, parentPort, workerData }=require("worker_threads"), E=require("./engine"), F=require("./strat-f");
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ A[a.slice(2)]=process.argv[i+1]; i++; } }
const rng=(s)=>{ const o=new Set(); for(const q of s.split(",")){ const [a,b,c]=q.split(":").map(Number); if(b==null) o.add(a); else for(let x=a;x<=b+1e-9;x+=c) o.add(+x.toFixed(3)); } return [...o].sort((x,y)=>x-y); };   /* "50:80:5,90,100" */
/* 計画用の条件: 実際の天気の倍率の代わりに、その朝 (iss 日目) の予報 */
function planCond(cd,iss,known,fk){ const f=cd.fcM[Math.min(6,iss)], dk=cd.dayK.map((k,d)=> d<iss? k : f[d]*(fk||1));
 return {...cd,dayK:dk,fcM:cd.fcM.map(()=>dk.slice()),fcDayK:dk.slice(),trb:known? cd.trb : null,storm:null,late:0,_c:undefined,_a:undefined}; }
/* 決め直し: 定期 (--every km)・その日の朝の予報 (--day 1)・計画からのずれ (--soc-dev 電池の割合, --t-dev 分。--step km ごとに確かめる) */
function mpc(e,cd,base,pol,o){ const C=e.C, B=o.block, S=o.step||o.every; let st=null, km=0, nPlan=0, nFall=0, nTrig=0, t0=Date.now(), last=null, plan=null, kmPlan=-1e9, trig=false;
 while(true){ const iss=st? Math.floor(st.abs/24) : 0;
  const due=!plan||trig||km-kmPlan>=o.every-1e-6||(o.day&&plan.iss!==iss);
  if(due){ const cp=planCond(cd,iss,o.known,o.fk), p=F.solve(e,cp,base,{...o,seeds:[],start:st,j0:Math.floor((km+1e-6)/B)}); nPlan++; if(!p.ok) nFall++;
   plan={p,cp,st0:st,iss}; kmPlan=km; trig=false; }
  const kmNext=Math.floor((km+1e-6)/S+1)*S, uk=kmNext>=C.total-1e-6? null : kmNext, p=plan.p;
  let r; if(p.ok){ const ex=[]; for(const k in p.extra) ex[k]=p.extra[k]; r=e.run(cd,{...base,sp:p.spFull,spStep:B,csExtraArr:ex,start:st,untilKm:uk},false);
   if(r.part&&(o.socDev||o.tDev)){ const q=e.run(plan.cp,{...base,sp:p.spFull,spStep:B,csExtraArr:ex,start:plan.st0,untilKm:uk},false);
    if(!q.part|| (o.socDev&&Math.abs(r.state.soc-q.state.soc)>o.socDev) || (o.tDev&&(r.state.abs-q.state.abs)*60>o.tDev)){ trig=true; nTrig++; } } }
  else r=e.run(cd,{...pol,start:st,untilKm:uk},false);
  last=r; if(!r.part) break; st=r.state; km=st.km; }
 return {ok:last.ok,fin:last.ok?last.fin:null,km:last.km,why:last.why||"",minSoc:last.minSoc,nPlan,nFall,nTrig,sec:(Date.now()-t0)/1000}; }
if(!isMainThread){ const w=workerData, e=E.load({ctx:w.ctx}), res=[];
 for(const ci of w.cis){ const cd=e.cond(ci), b=e.run(e.cond(ci),w.pol,false), m=mpc(e,cd,w.base,w.pol,w.o);
  res.push({ci,year:cd.year,base:{ok:b.ok,fin:b.ok?b.fin:null,km:b.km,why:b.why},...m}); parentPort.postMessage({t:"one"}); }
 parentPort.postMessage({t:"done",res}); return; }
if(!A.ctx||!A.pol||!A.cis){ console.log(fs.readFileSync(__filename,"utf8").split("\n").slice(2,15).join("\n")); process.exit(1); }
(async()=>{
 const pol=JSON.parse(fs.readFileSync(A.pol,"utf8")).levels[0].pol, base={...pol,fxGustStop:true};
 const o={every:+A.every||250,block:+A.block||20,k:+A.k||20,speeds:rng(A.speeds||"35:105:10"),extra:(A.extra||"0,15,30").split(",").map(Number),floor:A.floor!=null?+A.floor:0.03,refine:A.refine==="1",known:A["known-stops"]==="1",step:+A.step||0,day:A.day==="1",socDev:+A["soc-dev"]||0,tDev:+A["t-dev"]||0,fk:+A["fc-k"]||1};
 const cis=A.cis.split(",").map(Number), T=Math.min(+A.threads||os.cpus().length,cis.length), parts=[...Array(T)].map((_,k)=>cis.filter((_,i)=>i%T===k)); let done=0;
 process.stderr.write(`MPC: 条件 ${cis.length}・決め直し ${o.every} km ごと・区切り ${o.block} km・状態 ${o.k}・電池の下限 ${o.floor}・確かめ ${o.step||o.every} km・朝 ${o.day?1:0}・ずれ SOC ${o.socDev}/${o.tDev} 分・予報 ×${o.fk}・並列 ${T}\n`);
 const res=(await Promise.all(parts.map(p=>new Promise((ok,ng)=>{ const w=new Worker(__filename,{workerData:{ctx:A.ctx,cis:p,base,pol,o}}); w.on("message",m=>{ if(m.t==="one") process.stderr.write(`\r  ${++done}/${cis.length}`); else ok(m.res); }); w.on("error",ng); })))).flat().sort((a,b)=>a.ci-b.ci);
 const fmt=(a)=>{ if(a==null||!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.round((h%1)*60)%60).padStart(2,"0")}`; };
 console.log("\n条件   年    既存の走り方         MPC                   計画 (立たず) ずれ  秒");
 for(const r of res) console.log(`${String(r.ci).padStart(4)}  ${r.year}  ${(r.base.ok?"完走 "+fmt(r.base.fin):"失敗 "+r.base.km.toFixed(0)+"km").padEnd(20)} ${(r.ok?"完走 "+fmt(r.fin):"失敗 "+r.km.toFixed(0)+"km "+r.why).padEnd(22)} ${String(r.nPlan).padStart(3)} (${r.nFall}) ${r.nTrig}  ${r.sec.toFixed(0)}`);
 const n=res.length, a=res.filter(r=>r.base.ok).length, m=res.filter(r=>r.ok).length, mo=res.filter(r=>r.ok&&!r.base.ok).length, bo=res.filter(r=>!r.ok&&r.base.ok).length;
 console.log(`\n完走: 既存 ${a}/${n}・MPC ${m}/${n} (MPC だけ ${mo}・既存だけ ${bo})`);
 if(A.out) fs.writeFileSync(A.out,JSON.stringify({o,ctx:A.ctx,pol:A.pol,res}));
})();
