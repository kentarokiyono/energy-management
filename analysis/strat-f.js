#!/usr/bin/env node
"use strict";
/* 戦略 F: 完全予知 + 全区間の速度・CS での追加充電を動的計画法で決める (解析用。車両の潜在能力を見るためのもの。実戦では使えない)
 使い方: node analysis/strat-f.js --ctx ctx.json --pol res.json [--cis 12,40,...] [--pick B.json:E.json:40] [--block 10] [--k 30]
         [--speeds 35:105:10] [--extra 0,15,30] [--refine 1] [--seed-res B.json,E.json] [--floor 0] [--threads T] [--out FILE]
  ctx: eff-sens.js --dump-ctx の設定 (条件の並びは eff-sens.js の評価と同じ)。トラブル停車・運用のロスが入っていれば、その停車も分かっている前提
  pol: 速度以外の値 (暴風雨の前に止まる分など) を借りる方針 (eff-sens.js の結果の levels[0])
  --pick X.json:Y.json:n  X と Y の結果から条件を n 個選ぶ (X 完走・Y 失敗 / X 失敗・Y 完走 / 両方失敗で惜しい / 両方完走 を同じ数ずつ)
 しくみ
  状態: 区切り (block km ごと) に着いたときの {時刻, 電池, 走行中の細かい状態}。制御: 次の区切りまでの速度 (一定。制限速度で頭打ち) と、CS を含む区切りでは追加の充電時間
  1 本の走行の計算は既存の速い計算 (run) をそのまま使う (途中で止めて続きから走る: pl.untilKm・pl.start)。夜・朝夕の充電・CS・締め切り・突風・暴風雨・停車の規則は同じ
  枝刈り: 同じ区切りで「時刻が早く、電池が多い」状態に負ける状態を捨てる (優越)。残りが k 個を超えたら、時刻の並びで等間隔に k 個残す
  粗密二段階 (--refine 1): 1 回目の最良の速度配分のまわり (±2.5・±5 km/h) を足してもう一度
  既存の走り方の速度 (--seed-res の結果の方針で走った記録の区切りごとの平均速度) も制御の候補に入れる (初期の実行可能解の手がかり。同じにはならない)
  最後に、選んだ速度配分で始めから通しで走り直して確かめる (再走行)
  目的: 完走する中で、ゴール時刻が最も早いもの。完走が無ければ到達距離が最も長いもの
 限界: 区切りの中は一定速度、速度と追加充電は飛び飛び、状態は k 個に間引く → 本当の最適より悪いことがある (--block・--speeds・--k を変えて確かめる) */
const fs=require("fs"), os=require("os"), { Worker, isMainThread, parentPort, workerData }=require("worker_threads"), E=require("./engine");
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ A[a.slice(2)]=process.argv[i+1]; i++; } }
const rng=(s)=>{ const o=new Set(); for(const q of s.split(",")){ const [a,b,c]=q.split(":").map(Number); if(b==null) o.add(a); else for(let x=a;x<=b+1e-9;x+=c) o.add(+x.toFixed(3)); } return [...o].sort((x,y)=>x-y); };   /* "50:80:5,90,100" */
function solve(e,cd,base,o){
 const C=e.C, B=o.block, J=Math.ceil((C.total-1e-6)/B), SP={}, sp=(v)=>SP[v]||(SP[v]=new Array(J+2).fill(v)), t0=Date.now();
 const csIn=(j)=>C.cs.findIndex(c=>c.km>j*B+1e-9&&c.km<=(j+1)*B+1e-9);
 let nRun=0, best=null, far={km:0};
 const j0=o.j0||0;   /* o.start・o.j0: 途中の状態から先だけを解く (MPC: analysis/strat-mpc.js) */
 const pass=(ctrl)=>{ let labels=[{st:o.start||null,prev:null,v:0,x:0,minSoc:1}], fin=[];
  for(let j=j0;j<J;j++){ const uk=(j+1)*B>=C.total-1e-6? null : (j+1)*B, ci=csIn(j), xs=ci>=0? o.extra : [0], vs=ctrl(j), next=[];
   for(const L of labels) for(const v of vs) for(const x of xs){ const ex=ci>=0? Object.assign([],{[ci]:x}) : null;
    const r=e.run(cd,{...base,sp:sp(v),spStep:B,csExtraArr:ex||[],start:L.st,untilKm:uk},false); nRun++;
    const node={prev:L,v,x,ci};
    if(uk!=null){ if(!r.part){ if(r.km>far.km) far={km:r.km,why:r.why,node}; continue; } if(r.minSoc<o.floor) continue; node.st=r.state; next.push(node); }
    else if(r.ok&&r.minSoc>=o.floor){ node.fin=r.fin; node.soc=r.state? r.state.soc : null; fin.push(node); } else if(r.km>far.km) far={km:r.km,why:r.why,node}; }
   if(uk==null) break;
   next.sort((a,b)=>a.st.abs-b.st.abs||b.st.soc-a.st.soc); const front=[]; let bs=-1; for(const n of next) if(n.st.soc>bs+1e-6){ front.push(n); bs=n.st.soc; }
   labels= front.length<=o.k? front : [...Array(o.k)].map((_,q)=>front[Math.round(q*(front.length-1)/(o.k-1))]);
   if(!labels.length) break; }
  fin.sort((a,b)=>a.fin-b.fin); return fin[0]||null; };
 const pathOf=(n)=>{ const v=[], x={}; for(let p=n;p&&p.prev;p=p.prev){ v.unshift(p.v); if(p.ci>=0&&p.ci!=null) x[p.ci]=p.x; } return {v,x}; };
 const base1=(j)=>{ const s=new Set(o.speeds); for(const sd of o.seeds) if(sd[j]) s.add(Math.round(sd[j])); return [...s]; };
 best=pass(base1);
 if(o.refine){ const p=best? pathOf(best).v : (far.node? pathOf(far.node).v : null);
  if(p){ const b2=pass((j)=>{ const s=new Set(base1(j)), c=p[j]; if(c) for(const d of [-5,-2.5,2.5,5]) s.add(Math.max(15,c+d)); return [...s]; }); if(b2&&(!best||b2.fin<best.fin)) best=b2; } }
 const out={nRun,sec:(Date.now()-t0)/1000};
 if(best){ const p=pathOf(best), arr=[]; for(const k in p.x) arr[k]=p.x[k];
  const spF=[...Array(j0).fill(p.v[0]),...p.v,p.v[p.v.length-1]], v=e.run(cd,{...base,sp:spF,spStep:B,csExtraArr:arr,start:o.start||null},false);   /* 再走行 */
  Object.assign(out,{ok:true,fin:best.fin,sp:p.v,spFull:spF,extra:p.x,check:{ok:v.ok,fin:v.fin,km:v.km,why:v.why,minSoc:v.minSoc}}); }
 else { Object.assign(out,{ok:false,km:far.km,why:far.why});
  if(far.node){ const p=pathOf(far.node), J1=Math.ceil((C.total-1e-6)/B)+2, last=p.v[p.v.length-1];   /* 完走できないとき: 最も遠くまで行けた配分 (MPC が計画なしの代わりに使う) */
   out.farSp=[...Array(j0).fill(p.v[0]),...p.v]; while(out.farSp.length<J1) out.farSp.push(last); out.farExtra=p.x; } }
 return out; }
/* 既存の走り方の記録 → 区切りごとの平均速度 */
function seedOf(e,cd,pol,B){ const r=e.run(cd,pol,true), t=r.trace, s=[]; let j=0,d=0,h=0,last=0,la=t.length?t[0][1]:0;
 for(const p of t){ const bj=Math.floor((p[0]-1e-9)/B), dt=p[1]-la, dk=p[0]-last; if(bj!==j){ if(h>0) s[j]=d/h; j=bj; d=0; h=0; } if(dt>0&&dt<0.5){ d+=dk; h+=dt; } last=p[0]; la=p[1]; }
 if(h>0) s[j]=d/h; return {sp:s,ok:r.ok,fin:r.fin,km:r.km}; }
module.exports={solve,seedOf};
if(require.main!==module){} else if(!isMainThread){ const w=workerData, e=E.load({ctx:w.ctx}); const res=[];
 for(const ci of w.cis){ const cd=e.cond(ci), seeds=[], ref={};
  for(const [k,p] of Object.entries(w.seedPols)){ const s=seedOf(e,e.cond(ci),p.pol,w.o.block); seeds.push(s.sp); const P=p.per; ref[k]={ok:P.ok[ci]==="1",fin:P.race[ci],km:P.km[ci],why:P.why[ci]}; }
  const r=solve(e,cd,w.base,{...w.o,seeds}); res.push({ci,year:cd.year,ref,...r}); parentPort.postMessage({t:"one",ci}); }
 parentPort.postMessage({t:"done",res}); return; }
else (async()=>{
 const base={...JSON.parse(fs.readFileSync(A.pol,"utf8")).levels[0].pol,fxGustStop:A["gust-stop"]!=="0",fxGustSlow:A["gust-slow"]==="1"}   /* 突風の警告 (危険度 1.16 以上) で次の正時まで止まる規則は、既存の走り方と同じに守る (--gust-stop 0 で外す。--gust-slow 1 で、止まる代わりに減速する) */, o={block:+A.block||10,k:+A.k||30,speeds:rng(A.speeds||"35:105:10"),extra:(A.extra||"0,15,30").split(",").map(Number),refine:A.refine!=="0",floor:+A.floor||0};
 const seedPols={}; for(const f of (A["seed-res"]||"").split(",").filter(Boolean)) { const L=JSON.parse(fs.readFileSync(f,"utf8")).levels[0]; seedPols[f.split("/").pop().replace(/\.json$/,"")]={pol:L.pol,per:L.per}; }
 let cis=A.cis? A.cis.split(",").map(Number) : [];
 if(A.pick){ const [fx,fy,n]=A.pick.split(":"), X=JSON.parse(fs.readFileSync(fx)).levels[0].per, Y=JSON.parse(fs.readFileSync(fy)).levels[0].per, q=Math.ceil(+n/4), g={a:[],b:[],c:[],d:[]};
  for(let c=0;c<X.ok.length;c++){ const x=X.ok[c]==="1", y=Y.ok[c]==="1"; (x&&!y? g.a : !x&&y? g.b : !x&&!y? g.c : g.d).push(c); }
  g.c.sort((a,b)=>Math.min(X.miss[a]||1e9,Y.miss[a]||1e9)-Math.min(X.miss[b]||1e9,Y.miss[b]||1e9)); g.c=g.c.filter(c=>X.why[c]===5||X.why[c]===2||Y.why[c]===5||Y.why[c]===2);
  const take=(L,k)=>L.length<=k? L : [...Array(k)].map((_,i)=>L[Math.floor(i*L.length/k)]);
  cis=[...take(g.a,q),...take(g.b,q),...take(g.c,q),...take(g.d,q)]; }
 const T=Math.min(+A.threads||os.cpus().length,cis.length), parts=[...Array(T)].map((_,k)=>cis.filter((_,i)=>i%T===k)); let done=0;
 process.stderr.write(`戦略 F: 条件 ${cis.length}・区切り ${o.block} km・速度 ${o.speeds.join(",")}・追加充電 ${o.extra.join(",")} 分・状態 ${o.k}・二段階 ${o.refine?"あり":"なし"}・並列 ${T}\n`);
 const res=(await Promise.all(parts.map(p=>new Promise((ok,ng)=>{ const w=new Worker(__filename,{workerData:{ctx:A.ctx,cis:p,base,o,seedPols}}); w.on("message",m=>{ if(m.t==="one") process.stderr.write(`\r  ${++done}/${cis.length}`); else ok(m.res); }); w.on("error",ng); })))).flat();
 const fmt=(a)=>{ if(!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.round((h%1)*60)%60).padStart(2,"0")}`; };
 console.log("\n条件   年    F (DP)        再走行         "+Object.keys(seedPols).map(k=>k.padEnd(14)).join("")+"  計算");
 for(const r of res.sort((a,b)=>a.ci-b.ci)) console.log(`${String(r.ci).padStart(4)}  ${r.year}  ${(r.ok?"完走 "+fmt(r.fin):"失敗 "+r.km.toFixed(0)+"km").padEnd(13)} ${r.check? (r.check.ok?"完走 "+fmt(r.check.fin):"✗ "+r.check.why).padEnd(14) : "".padEnd(14)} ${Object.values(r.ref).map(x=>(x.ok?"完走 走行"+x.fin.toFixed(1)+"h":"失敗 "+x.km.toFixed(0)+"km").padEnd(14)).join("")}  ${r.nRun} 本 ${r.sec.toFixed(0)} 秒`);
 const n=res.length, f=res.filter(r=>r.ok&&r.check&&r.check.ok).length; console.log(`\nF 完走 ${f}/${n}・再走行の不一致 ${res.filter(r=>r.ok&&(!r.check.ok||Math.abs(r.check.fin-r.fin)>1e-6)).length}`+Object.keys(seedPols).map(k=>`・${k} 完走 ${res.filter(r=>r.ref[k].ok).length}/${n}`).join(""));
 if(A.out) fs.writeFileSync(A.out,JSON.stringify({o,base,ctx:A.ctx,res}));
})();
