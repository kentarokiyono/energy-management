#!/usr/bin/env node
"use strict";
/* 2 つの走り方 (X・Y) で結果が分かれた条件を、走行の記録で比べる (解析用)
 使い方: node analysis/pair-trace.js --x ctxX.json:resX.json --y ctxY.json:resY.json [--n 4000] [--out FILE] [--names B,E]
  ctx: eff-sens.js --dump-ctx の設定、res: eff-sens.js の結果 (同じ --seed。1 段目 = levels[0] の方針と条件ごとの結果を使う)
 出すもの (X 完走・Y 失敗 と X 失敗・Y 完走 のそれぞれ):
  ・最初に速度が分かれた地点 (km・日・時刻): 3 km/h 以上の差が 2 km 続いた最初の点
  ・CS ごとの到着時刻と電池 (X と Y)、日ごとの距離・発電量・消費量
  ・原因の分類 (下の CAUSE)、天気の年ごとの件数 (全体の件数との比) */
const fs=require("fs"), path=require("path"), E=require("./engine");
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ A[a.slice(2)]=process.argv[i+1]; i++; } }
const [nx,ny]=(A.names||"X,Y").split(","), N=+A.n||4000;
const H=E.loadHist(), sp=(s)=>s.split(":"), [cx,rx]=sp(A.x), [cy,ry]=sp(A.y);
const ex=E.load({ctx:cx,hist:H}), ey=E.load({ctx:cy,hist:H}), LX=JSON.parse(fs.readFileSync(rx)).levels[0], LY=JSON.parse(fs.readFileSync(ry)).levels[0];
const C=ex.C, CS=C.cs.map(c=>c.km), fmt=(a)=>{ if(!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.round((h%1)*60)%60).padStart(2,"0")}`; };
/* 記録 [km, abs, soc%, v, 発電 W, 消費 W] から: CS ごとの到着、日ごとの量 */
function summary(r){ const t=r.trace, cs=CS.map(k=>{ const i=t.findIndex(p=>p[0]>=k-1e-6); return i<0? null : {abs:t[i][1],soc:t[i][2]}; });
 const day={}; for(let i=1;i<t.length;i++){ const d=Math.floor(t[i][1]/24)+1, dt=t[i][1]-t[i-1][1]; if(dt>0.5) continue; const q=day[d]||(day[d]={km:0,sun:0,use:0,h:0}); q.km+=t[i][0]-t[i-1][0]; q.sun+=t[i][4]*dt; q.use+=t[i][5]*dt; q.h+=dt; }
 return {cs,day}; }
function diverge(a,b){ const ta=a.trace, tb=b.trace, n=Math.min(ta.length,tb.length); let run=0;
 for(let i=0;i<n;i++){ if(Math.abs(ta[i][3]-tb[i][3])>=3){ if(++run>=20) return {i:i-19,km:ta[i-19][0],absX:ta[i-19][1],absY:tb[i-19][1],vX:ta[i-19][3],vY:tb[i-19][3]}; } else run=0; } return null; }
/* 原因の分類 (失敗した側 F と完走した側 S。どちらも同じ条件)
  過剰な増速 (見積もりの近似誤差): F は電池切れ。電池切れの前 300 km の平均速度が S より 1 km/h 以上速い
  増速の遅れ・過度な温存: F は締め切り・ゴールに遅れ。遅れた地点までの平均速度が S より遅く、その時点の電池が 15 % 以上残っている
  充電機会の損失: F の発電量の合計が S より 2 % 以上少ない (止まった場所・時刻の違い)
  その他: 上のどれでもない (突風・同じ速度での僅差など) */
function cause(F,S,rF,rS){ const tf=rF.trace, ts=rS.trace, at=(t,km)=>{ let i=t.findIndex(p=>p[0]>=km); return i<0? t.length-1 : i; };
 const kmF=rF.km, mean=(t,k0,k1)=>{ const a=at(t,k0), b=at(t,k1); let d=0,h=0; for(let i=a+1;i<=b;i++){ const dt=t[i][1]-t[i-1][1]; if(dt>0.5) continue; d+=t[i][0]-t[i-1][0]; h+=dt; } return h>0? d/h : NaN; };
 const out=[];
 if(rF.why==="電池切れ"&&mean(tf,kmF-300,kmF)>mean(ts,kmF-300,kmF)+1) out.push("過剰な増速");
 if(/締め切り|ゴール|Katherine/.test(rF.why)){ const vF=mean(tf,0,kmF), vS=mean(ts,0,kmF), soc=tf.length? tf[tf.length-1][2] : 100; if(vF<vS&&soc>=15) out.push("増速の遅れ・過度な温存"); else if(vF<vS) out.push("増速の遅れ"); }
 if(rF.eSun<rS.eSun*0.98) out.push("充電機会の損失");
 if(rF.why==="突風で横転・コースアウト") out.push("突風");
 return out.length? out : ["その他"]; }
const groups={[`${nx}完走・${ny}失敗`]:[], [`${nx}失敗・${ny}完走`]:[]}, yrAll={};
for(let ci=0;ci<N;ci++){ const ox=LX.per.ok[ci]==="1", oy=LY.per.ok[ci]==="1"; if(ox===oy) continue;
 const cdX=ex.cond(ci), cdY=ey.cond(ci); const a=ex.run(cdX,LX.pol,true), b=ey.run(cdY,LY.pol,true);
 if(a.ok!==ox||b.ok!==oy) { console.error(`条件 ${ci}: 結果ファイルと再走行が合わない`); continue; }
 const g=ox? `${nx}完走・${ny}失敗` : `${nx}失敗・${ny}完走`, [rF,rS]=ox? [b,a] : [a,b];
 groups[g].push({ci,year:cdX.year,why:rF.why,km:rF.km,div:diverge(a,b),sx:summary(a),sy:summary(b),eSun:[a.eSun,b.eSun],eUse:[a.eUse,b.eUse],cause:cause(null,null,rF,rS),fin:ox?a.fin:b.fin}); }
for(let ci=0;ci<N;ci++){ const y=ex.cond(ci).year; yrAll[y]=(yrAll[y]||0)+1; }
const out={nx,ny,ctx:[cx,cy],res:[rx,ry],pol:{[nx]:LX.pol,[ny]:LY.pol},groups:{}};
console.log(`方針 ${nx}: ${JSON.stringify(LX.pol)}\n方針 ${ny}: ${JSON.stringify(LY.pol)}`);
for(const [g,L] of Object.entries(groups)){ const n=L.length; if(!n) continue; const cnt=(f)=>{ const m={}; for(const x of L) for(const k of [].concat(f(x))) m[k]=(m[k]||0)+1; return Object.entries(m).sort((a,b)=>b[1]-a[1]); };
 console.log(`\n== ${g}: ${n} 条件`);
 console.log("  失敗の理由: "+cnt(x=>x.why).map(([k,c])=>`${k} ${c}`).join("・"));
 console.log("  原因の分類 (重なりあり): "+cnt(x=>x.cause).map(([k,c])=>`${k} ${c}`).join("・"));
 const dv=L.filter(x=>x.div); const dk=dv.map(x=>x.div.km).sort((a,b)=>a-b), q=(p)=>dk[Math.floor(p*(dk.length-1))];
 console.log(`  最初に速度が分かれた地点: 中央値 ${q(0.5).toFixed(0)} km (25〜75 %: ${q(0.25).toFixed(0)}〜${q(0.75).toFixed(0)} km)、日 `+cnt(x=>x.div? "D"+(Math.floor(x.div.absX/24)+1) : "分かれない").map(([k,c])=>`${k} ${c}`).join("・"));
 console.log(`  分かれた地点で速い方: ${nx} ${dv.filter(x=>x.div.vX>x.div.vY).length}・${ny} ${dv.filter(x=>x.div.vY>x.div.vX).length}`);
 const csd=CS.map((_,j)=>{ const d=L.map(x=>x.sx.cs[j]&&x.sy.cs[j]? (x.sy.cs[j].abs-x.sx.cs[j].abs)*60 : null).filter(v=>v!=null); const s=L.map(x=>x.sx.cs[j]&&x.sy.cs[j]? x.sy.cs[j].soc-x.sx.cs[j].soc : null).filter(v=>v!=null); const m=(a)=>a.length? a.reduce((p,v)=>p+v,0)/a.length : NaN; return `CS${j+1} ${m(d)>=0?"+":""}${m(d).toFixed(0)}分/${m(s)>=0?"+":""}${m(s).toFixed(0)}%`; });
 console.log(`  CS の到着 (${ny} − ${nx}、到着時刻 [分] / 電池 [%] の平均): `+csd.join("  "));
 const dsum=(k)=>[1,2,3,4,5,6].map(d=>{ const v=L.map(x=>((x.sy.day[d]||{})[k]||0)-((x.sx.day[d]||{})[k]||0)); return (v.reduce((a,b)=>a+b,0)/n); });
 console.log("  日ごとの差 (" + ny + " − " + nx + "): 距離 km "+dsum("km").map(v=>v.toFixed(0)).join(" / ")+"   発電 Wh "+dsum("sun").map(v=>v.toFixed(0)).join(" / ")+"   消費 Wh "+dsum("use").map(v=>v.toFixed(0)).join(" / "));
 const yc=cnt(x=>x.year).sort((a,b)=>a[0]-b[0]); console.log("  天気の年 (件数・全体に対する比): "+yc.map(([y,c])=>`${y} ${c} (${(c/n/(yrAll[y]/N)).toFixed(1)}倍)`).join("  "));
 out.groups[g]=L.map(({sx,sy,...x})=>({...x,csX:sx.cs,csY:sy.cs,dayX:sx.day,dayY:sy.day})); }
if(A.out){ fs.writeFileSync(A.out,JSON.stringify(out)); console.log("\n書き出し: "+A.out); }
