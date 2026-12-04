#!/usr/bin/env node
"use strict";
/* 発電効率の感度: 発電効率 (effK = 発電の倍率) を段階的に変えたとき、完走確率がどう変わるか
 速い計算 (js/trend-worker.js) を CPU のコア数ぶん並列に回す。
 精度のための工夫:
  ・共通乱数: どの効率の段階でも、まったく同じ条件の組 (天気の年・揺らぎ・予報のずれ・暴風雨・車両のばらつき・順位…) で比べる → 段階の差のばらつきが小さい
  ・方針は段階ごとに選び直す (効率が下がれば走り方も変える): 広域 (ラテン超方格) → 上位を別の条件で選び直す → さらに別の条件 (評価用) で完走率を出す
    選んだ条件と評価の条件を分けるので、「たまたま良かった方針」で完走率が高めに出ない
  ・比較用に「基準 (effK=1) で選んだ方針のまま」走った完走率も出す (走り方を変えない場合)
  ・完走率の 95 % 区間 (Wilson)、基準との差の 95 % 区間 (同じ条件どうしの対の差)
 使い方:
  node analysis/eff-sens.js --ctx trend-ctx.json            (傾向タブの「コマンド用の設定を書き出す」: この端末の車両の値)
  node analysis/eff-sens.js                                  (ゲームの既定の車両の値 + あれば js/data/vehicle-private.js)
 オプション:
  --levels 0.80:1.20:0.02  効率の倍率の段階 (始め:終わり:刻み)   --pols 120  広域の方針の数
  --m1 400  広域の条件の数   --top 8  選び直す方針の数   --m1b 1500  選び直しの条件の数   --m2 4000  評価の条件の数
  --set '{"frontal":0.78,"pvAltS":"[...]","_gamma":0.0029}' または --set @file.json  ゲームの設定 (P、_gamma = パネルの温度係数、_startV = スタート電圧 V か _startSoc = 初期 SOC) を変えてから車両の値を取る (--ctx が無いとき)
              校正 (private/vehicle/pv-geometry.json → log-calibration.json) の上に重ねる。校正と違う値にするときは --allow-override キー,キー (古い値を写す事故を止める)
  --legacy-set  監査前の動き (--set の値だけ使い、校正のファイルを読まない。過去の結果の再現用)
  --legacy      --ctx に監査前の設定ファイル (meta なし)・校正が変わった・書き換えた設定ファイルを使う (過去の結果の再現用。物理も旧い版)
  --skip-preflight  計算の前の確かめ (analysis/lib/preflight.js) を飛ばす
              analysis/pv_geometry.py (車体の STL から発電の倍率・面積) が書き出す set ファイルをそのまま渡せる
 出力: 完走率、基準との差、完走した本のゴール時刻の中央値と走行時間 (8〜17 時だけ数える。夜をまたぐ時刻の平均は比べられないため)
  --seg 0.1  区間の長さ [km] (既定 0.1。ゲームの傾向タブは 0.25。2 → 0.5 km で走行時間 −20 分、0.5 → 0.25 km で −6 分)
  --coarse-weather  細かい天気 (weather-hist-fine.bin) があっても 100 km ごとの天気を使う (比べる用)
  --no-private  取り込んだ実車のデータ (private/vehicle/pv-geometry.json・log-calibration.json) を使わない
  --no-logcal   実車のログで合わせた値 (private/vehicle/log-calibration.json) だけ使わない
  --dump-ctx FILE  車両の値とルートの区間だけ書き出して終わる (analysis/pv_geometry.py が使う)
  --years 2010-2025 / 2015,2020,2025   --threads T   --seed S   --out FILE (既定 analysis/out/eff-sens-日時.json) */
const fs=require("fs"), path=require("path"), os=require("os"), vm=require("vm"), { Worker }=require("worker_threads"), CFG=require("./lib/cfg"), PF=require("./lib/preflight"), ENG=require("./engine");
const ROOT=path.dirname(__dirname);
const A={}; for(let i=2;i<process.argv.length;i++){ const a=process.argv[i]; if(a.startsWith("--")){ const k=a.slice(2), v=process.argv[i+1]; if(v==null||v.startsWith("--")) A[k]=true; else { A[k]=v; i++; } } }
if(A.help||A.h){ console.log(fs.readFileSync(__filename,"utf8").split("*/")[0].replace(/^[\s\S]*?\/\*/,"")); process.exit(0); }
const W=28, WHY=["","電池切れ","Day6 17 時までにゴールできない","突風で横転・コースアウト","Day1 の日没までに Katherine に着けない","CS の締め切りに遅れた","天気のデータなし"];
const I=(k,d)=>Math.max(1,Math.round(+A[k]||d));
const K=I("pols",120), M1=I("m1",400), TOP=I("top",8), M1B=I("m1b",1500), M2=I("m2",4000), nT=I("threads",Math.max(1,os.cpus().length));
const [lv0,lv1,lvS]=String(A.levels||"0.80:1.20:0.02").split(":").map(Number);
const LEVELS=[]; for(let x=lv0;x<=lv1+1e-9;x+=lvS) LEVELS.push(+x.toFixed(4)); if(!LEVELS.some(x=>Math.abs(x-1)<1e-9)) LEVELS.push(1); LEVELS.sort((a,b)=>a-b);
/* 走行時間 [h]: 経過時刻 (Day1 0 時 = 0) から、各日 8〜17 時の分だけ数える */
const raceH=(a)=>{ const d=Math.floor(a/24), h=a-d*24; return d*9+Math.min(9,Math.max(0,h-8)); };
const med=(a)=>{ if(!a.length) return NaN; const s=a.slice().sort((x,y)=>x-y), m=s.length>>1; return s.length%2? s[m] : (s[m-1]+s[m])/2; };
const fmtH=(a)=>{ if(!Number.isFinite(a)) return "―"; const d=Math.floor(a/24)+1, h=a-(d-1)*24; return `D${d} ${Math.floor(h)}:${String(Math.floor(h%1*60)).padStart(2,"0")}`; };
/* 95 % 区間 (Wilson) */
const wilson=(k,n)=>{ if(!n) return [NaN,NaN]; const z=1.96, p=k/n, d=1+z*z/n, c=(p+z*z/(2*n))/d, h=z*Math.sqrt(p*(1-p)/n+z*z/(4*n*n))/d; return [Math.max(0,c-h),Math.min(1,c+h)]; };

/* 過去の天気: 細かいもの (js/data/weather-hist-fine.bin) があればそれ、無ければ (または --coarse-weather) 100 km ごとの weather-hist.js */
function loadHist(){ const fb=path.join(ROOT,"js/data/weather-hist-fine.bin");
 if(!A["coarse-weather"]&&fs.existsSync(fb)){ const WxFine=require(path.join(ROOT,"js/wx-fine.js")), b=fs.readFileSync(fb); const H=WxFine.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)); process.stderr.write(`天気: 細かいデータ (日射 ${H.loc.length} 地点・気象 ${H.locW.length} 地点)\n`); return H; }
 const box={}; vm.runInNewContext(fs.readFileSync(path.join(ROOT,"js/data/weather-hist.js"),"utf8").replace("var WEATHER_HIST","this.WEATHER_HIST"),box); return box.WEATHER_HIST; }
function policies(POL,K,seed){ const keys=Object.keys(POL), perm={}; let x=seed||12345; const r=()=>((x=(x*16807)%2147483647)/2147483647);
 for(const k of keys){ const a=[...Array(K).keys()]; for(let i=K-1;i>0;i--){ const j=Math.floor(r()*(i+1)); [a[i],a[j]]=[a[j],a[i]]; } perm[k]=a; }
 return [...Array(K)].map((_,i)=>{ const o={}; for(const k of keys){ const d=POL[k], u=(perm[k][i]+r())/K; let v=d.fix!=null? d.fix : d.min+(d.max-d.min)*u; const st={replanH:1,stormLead:5,csExtra:5}[k]; if(st) v=Math.round(v/st)*st; o[k]=v;   /* 運用できる刻み (js/ui/trend.js の OP_STEP と同じ) */ } return o; }); }
/* 車両の値: --ctx か、ゲーム (trend-cli.js と同じ取り方) */
async function getCtx(){
 if(A.ctx){ const S=JSON.parse(fs.readFileSync(A.ctx,"utf8")); if(S.kind!=="trend-ctx") throw new Error("--ctx は傾向タブの「コマンド用の設定を書き出す」のファイルです"); CFG.check(S,A,path.basename(A.ctx)); S.src=path.basename(A.ctx); return S; }
 const src=fs.readFileSync(path.join(ROOT,"analysis/trend-cli.js"),"utf8"), box={require,process,console,Buffer,setTimeout,__filename:path.join(ROOT,"analysis/trend-cli.js"),__dirname:path.join(ROOT,"analysis")};
 vm.runInNewContext(src.slice(src.indexOf("\n")+1,src.lastIndexOf("(async()=>{"))+";this.ctxFromGame=ctxFromGame;this.openGame=openGame;",box);
 process.stderr.write("ゲームから車両の値を取得中…\n"); let over=A.set? JSON.parse(String(A.set).startsWith("@")? fs.readFileSync(String(A.set).slice(1),"utf8") : A.set) : null;
 if(over&&over.kind==="pv-geometry") over=over.set;   /* pv_geometry.py の出力: その中の set だけ使う */
 /* 車両の値の元は 1 か所 (analysis/lib/cfg.js): 外形 (pv-geometry.json) → 実車のログ (log-calibration.json) → --set の上書き (校正と違う値は --allow-override が要る) */
 const INFO=CFG.buildSet(A,over); let set=INFO.set; for(const s of INFO.sources) process.stderr.write(`校正: ${s.file} (${s.sha256.slice(0,8)})\n`); if(INFO.overrides.length) process.stderr.write(`上書き: ${INFO.overrides.join(", ")}${INFO.legacy?" (--legacy-set: 校正を読まない)":""}\n`);
 set={...(set||{})}; if(set._seg==null) set._seg=+A.seg||0.1; INFO.set=set;   /* 区間の長さ [km] (勾配・制限速度・天気を見る細かさ) */
 const g=await box.openGame(); try{ const S=await g.p.evaluate((set)=>{ const {_gamma,_seg,_soft,_startV,_startSoc,...ps}=set;
   if(_soft&&VEH.active){ const S=VEH.spec, so=S.solar||{}, ae=S.aero||{}; const has={pvAltS:so.altLoss,pvTiltK:so.tiltK,frontal:ae.frontal,arrayArea:so.area,cellEff:so.cellEff}; for(const k in has) if(has[k]!=null) delete ps[k]; }
   Object.assign(P,ps); if(_startSoc!=null) PRO.startSoc=_startSoc; if(_startV!=null) PRO.startSoc=socFromVoc(_startV); if(_gamma!=null) PANEL_TYPES[P.panel].gamma=_gamma; if(_seg) Trend.segKm=_seg; const c=Trend.ctx(); c.pTab=[...c.pTab]; c.roll=[...c.roll]; c.loc=null;
   const m=massTotal(), v=69/3.6, r=Model.resist(v,{m,grade:0,rho:1.17});   /* 確かめ用 (preflight): ゲーム側の値 */
   const derived={mass:m,Cd:P.Cd,frontal:P.frontal,Crr:P.Crr,arrayArea:P.arrayArea,cellEff:P.cellEff,mpptEff:P.mpptEff,solarScale:PRO.solarScale,pvTiltK:P.pvTiltK!=null?P.pvTiltK:null,auxW:P.auxW,batteryWh:P.batteryWh,csTilt:P.csTilt!==false,rInternal:PRO.rInternal,resist69:r,vehActive:!!(typeof VEH!=="undefined"&&VEH.active)};
   return {ctx:c,R:Trend.ranges(),POL:Trend.POL,derived}; },set); S.src="game+"+JSON.stringify(set); INFO.derived=S.derived; delete S.derived; CFG.stamp(S.ctx,INFO); return S; } finally{ await g.close(); } }

(async()=>{
 const t0=Date.now(), H=loadHist(), S=await getCtx(), ctx=S.ctx;
 { const mid={}; for(const k of Object.keys(S.POL)){ const d={...S.POL[k],...((S.R||{})[k]||{})}; mid[k]=d.fix!=null? d.fix : (d.min+d.max)/2; }   /* 計算の前の確かめ (中ほどの方針で) */
  PF.runOrDie(ENG.load({S,hist:H,legacy:!!A.legacy}),mid,A); }
 if(A["dump-ctx"]){ fs.writeFileSync(A["dump-ctx"],JSON.stringify({kind:"trend-ctx",ctx:{...ctx,loc:null,years:{}},R:S.R,POL:S.POL})); console.log("書き出し: "+A["dump-ctx"]); return; } ctx.loc=H.loc; ctx.locW=H.locW||null; ctx.gustCal=H.gustCal||1; ctx.hours=H.hours; ctx.years={};
 const all=Object.keys(H.years).map(Number); let years=all;
 if(A.years){ const y=String(A.years); years= /^\d{4}-\d{4}$/.test(y)? all.filter(x=>x>=+y.slice(0,4)&&x<=+y.slice(5)) : y.split(",").map(Number).filter(x=>all.includes(x)); }
 if(!years.length) throw new Error("--years に当てはまる年がありません");
 const yearsData={}; for(const y of years) yearsData[y]=H.years[y];
 const R0=JSON.parse(JSON.stringify(S.R)), POL={}; for(const k of Object.keys(S.POL)) POL[k]={...S.POL[k],...(R0[k]||{})};
 const Rlv=(lv)=>{ const R=JSON.parse(JSON.stringify(R0)); R.effK={min:lv,max:lv,fix:lv}; return R; };
 const seed=Math.round(+A.seed||20261202), pols=policies(POL,K,seed);
 const SEED_A=(seed*7+1)>>>0, SEED_B=(seed*13+2)>>>0, SEED_C=(seed*31+3)>>>0;   // 広域・選び直し・評価で別々の条件の組 (どの段階でも同じ)
 process.stderr.write(`段階 ${LEVELS.length} (${LEVELS[0]}〜${LEVELS[LEVELS.length-1]})・方針 ${K} × 条件 ${M1} → 上位 ${TOP} × ${M1B} → 評価 ${M2}・年 ${years[0]}〜${years[years.length-1]}・並列 ${nT}・車両: ${S.src}\n`);

 /* 並列の実行: タスク {pols, R, condSeed, i0, n} → 行 (Float32Array) */
 const src=fs.readFileSync(path.join(ROOT,"js/trend-worker.js"),"utf8");
 const boot=`const {parentPort,workerData}=require("worker_threads"); globalThis.self={postMessage:(m,t)=>parentPort.postMessage(m,t)}; require("vm").runInThisContext(workerData.src,{filename:"trend-worker.js"}); parentPort.on("message",d=>self.onmessage({data:d}));`;
 const pool=[]; await Promise.all([...Array(nT)].map(()=>new Promise((res,rej)=>{ const w=new Worker(boot,{eval:true,workerData:{src}}); w.on("error",rej);
  w.once("message",(m)=>{ if(m.t!=="ready") return rej(new Error("worker")); w.postMessage({t:"years",years:yearsData}); w.once("message",()=>{ pool.push(w); res(); }); }); w.postMessage({t:"ctx",ctx}); })));
 let doneRuns=0, lastLog=0; const t1=Date.now();
 /* 方針の組 × 条件 M 本: 行の配列。条件の番号 ci (0..M-1) ごとに方針が並ぶ */
 function batch(ps,R,condSeed,M){ const N=ps.length*M, out=new Float32Array(N*W), CH=Math.max(ps.length,Math.ceil(N/nT/6/ps.length)*ps.length); let next=0, outN=0, fin=null;
  const give=(w)=>{ if(next>=N){ if(outN===0&&fin){ const f=fin; fin=null; f(out); } return; } const n=Math.min(CH,N-next), i0=next; next+=n; outN++;
   w.once("message",(m)=>{ out.set(m.buf,m.i0*W); doneRuns+=m.n; outN--; const now=Date.now(); if(now-lastLog>3000){ lastLog=now; process.stderr.write(`\r  ${doneRuns.toLocaleString()} 本  ${(doneRuns/((now-t1)/1000)).toFixed(0)} 本/秒   `); } give(w); });
   w.postMessage({t:"job",i0,n,pols:ps,R,years,condSeed,width:W}); };
  return new Promise((res)=>{ fin=res; pool.forEach(give); }); }
 const stat=(buf,np,M,pi)=>{ let ok=0, km=0; const why={}, fins=[], rh=[], miss=[], at={}; for(let c=0;c<M;c++){ const o=(c*np+pi)*W; km+=buf[o+4]; if(buf[o+1]){ ok++; fins.push(buf[o+2]); rh.push(raceH(buf[o+2])); } else { const w=WHY[buf[o+8]]||"?"; why[w]=(why[w]||0)+1; if(buf[o+27]>-2){ miss.push(buf[o+26]); const a=buf[o+27]<0?"ゴール":"CS"+(buf[o+27]+1); at[a]=(at[a]||0)+1; } } }
  const q=(p)=>{ const s=[...miss].sort((a,b)=>a-b); return s.length? s[Math.min(s.length-1,Math.floor(p*s.length))] : NaN; }, le=(x)=>miss.filter(m=>m<=x).length/M;
  return {n:M,ok,rate:ok/M,km:km/M,finMed:med(fins),race:rh.length? rh.reduce((a,x)=>a+x,0)/rh.length : NaN,raceMed:med(rh),why,
   miss:{n:miss.length,q25:q(0.25),q50:q(0.5),q75:q(0.75),le10:le(10),le30:le(30),le60:le(60),le120:le(120),at}}; };   /* 惜しさ: 締め切り・ゴールに遅れた分 [分] (遅れで失敗した本だけ)。le10 = 10 分以内の遅れの本の割合 (全体に対して) */
 /* 完走率が高い方。同じなら、走行時間が短い (完走が無ければ平均の到達距離が長い) 方 */
 const better=(a,b)=> a.rate!==b.rate? a.rate>b.rate : (a.ok||b.ok)? (Number.isFinite(a.race)?a.race:1e9)<(Number.isFinite(b.race)?b.race:1e9) : a.km>b.km;
 /* 段階ごとに方針を選ぶ */
 async function choose(lv){ const R=Rlv(lv), b1=await batch(pols,R,SEED_A,M1);
  const s1=pols.map((_,i)=>({i,...stat(b1,K,M1,i)})).sort((a,b)=>better(a,b)?-1:1), cand=s1.slice(0,TOP).map(x=>x.i);
  const b2=await batch(cand.map(i=>pols[i]),R,SEED_B,M1B); const s2=cand.map((i,j)=>({i,...stat(b2,cand.length,M1B,j)})).sort((a,b)=>better(a,b)?-1:1);
  return {pi:s2[0].i,sel:s2[0],wide:s1[0]}; }
 const base=await choose(1), basePol=pols[base.pi];
 const levels=[];
 for(const lv of LEVELS){ const ch= lv===1? base : await choose(lv), R=Rlv(lv);
  const b=await batch([pols[ch.pi],basePol],R,SEED_C,M2), sa=stat(b,2,M2,0), sb=stat(b,2,M2,1);
  /* 条件ごとの結果 (基準との対の差・年ごと・発電量) */
  const okA=new Uint8Array(M2), okB=new Uint8Array(M2), rA=new Float32Array(M2), yr={}, eSun=[]; for(let c=0;c<M2;c++){ const o=c*2*W, o2=(c*2+1)*W; okA[c]=b[o+1]; okB[c]=b[o2+1]; rA[c]=b[o+1]? raceH(b[o+2]) : NaN; const y=Math.round(b[o+9]); (yr[y]||(yr[y]={n:0,ok:0})).n++; yr[y].ok+=b[o+1]; if(b[o+1]) eSun.push(b[o+7]); }
  /* 評価の条件ごとの結果 (同じ --seed なら別の実行とも同じ条件の並び → 対応のある比較に使える): 完走 0/1・走行時間 [h]・失敗の理由の番号・遅れ [分]・どこで・到達 km */
  const per={ok:Array.from(okA).join(""),race:Array.from(rA,x=>Number.isFinite(x)?+x.toFixed(3):null),why:[],miss:[],at:[],km:[]}; for(let c=0;c<M2;c++){ const o=c*2*W; per.why.push(b[o+8]); per.miss.push(+b[o+26].toFixed(1)); per.at.push(b[o+27]); per.km.push(+b[o+4].toFixed(1)); }
  levels.push({lv,pi:ch.pi,pol:pols[ch.pi],sel:ch.sel,opt:{...sa,ci:wilson(sa.ok,M2)},fixed:{...sb,ci:wilson(sb.ok,M2)},okA,okB,rA,per,yr,eSun:eSun.length?eSun.reduce((a,x)=>a+x,0)/eSun.length:NaN});
  process.stderr.write(`\r  効率 ×${lv.toFixed(2)}: 完走率 ${(sa.rate*100).toFixed(1)} % (方針を変えない: ${(sb.rate*100).toFixed(1)} %)                    \n`); }
 pool.forEach(w=>w.terminate());
 /* 基準 (×1.00) との対の差: 同じ条件どうし */
 const L1=levels.find(x=>x.lv===1);
 for(const L of levels){ for(const [k,ok0] of [["opt",L1.okA],["fixed",L1.okB]]){ const ok=k==="opt"?L.okA:L.okB; let s=0,s2=0; for(let c=0;c<M2;c++){ const d=ok[c]-ok0[c]; s+=d; s2+=d*d; } const m=s/M2, sd=Math.sqrt(Math.max(0,s2/M2-m*m)/(M2-1)); L[k].d=m; L[k].dci=[m-1.96*sd,m+1.96*sd]; }
  /* 走行時間の差: 基準と両方で完走した条件どうし */
  let s=0,s2=0,n=0; for(let c=0;c<M2;c++){ if(!(L.rA[c]>=0&&L1.rA[c]>=0)) continue; const d=L.rA[c]-L1.rA[c]; s+=d; s2+=d*d; n++; }
  const m=n? s/n : NaN, sd=n>1? Math.sqrt(Math.max(0,s2/n-m*m)/(n-1)) : NaN; L.opt.dRace=m; L.opt.dRaceCi=[m-1.96*sd,m+1.96*sd]; L.opt.nPair=n; }
 const ce=ctx.cellEff||0.24, time=(Date.now()-t0)/1000;
 console.log(`\n発電効率の感度 (${doneRuns.toLocaleString()} 本・${(time/60).toFixed(1)} 分・車両: ${S.src}・セル効率 ${(ce*100).toFixed(1)} %・評価の条件 ${M2} 通り)`);
 console.log("セル効率 (倍率)       完走率 [95%区間]          基準との差 [95%区間]     方針を変えない  ゴール中央値  走行時間 (基準との差 [95%区間])  主な失敗");
 for(const L of levels){ const o=L.opt, f=L.fixed, top=Object.entries(o.why).sort((a,b)=>b[1]-a[1]).slice(0,2).map(([w,c])=>`${w} ${(c/M2*100).toFixed(0)}%`).join("・");
  const sg=(x,d=1)=>(x>=0?"+":"")+x.toFixed(d);
  console.log(`${(L.lv*ce*100).toFixed(2)} % (×${L.lv.toFixed(3)})  ${(o.rate*100).toFixed(1).padStart(5)} % [${(o.ci[0]*100).toFixed(1)}, ${(o.ci[1]*100).toFixed(1)}]  ${sg(o.d*100).padStart(6)} pt [${(o.dci[0]*100).toFixed(1)}, ${(o.dci[1]*100).toFixed(1)}]  ${(f.rate*100).toFixed(1).padStart(5)} %        ${fmtH(o.finMed).padEnd(11)}   ${o.race.toFixed(2)} h (${Number.isFinite(o.dRace)?`${sg(o.dRace*60,0)} 分 [${sg(o.dRaceCi[0]*60,0)}, ${sg(o.dRaceCi[1]*60,0)}]`:"―"})  ${top}`); }
 console.log("\n惜しさ (締め切り・ゴールに遅れて失敗した本の遅れ [分]、評価の条件。「〜分以内」は、その分だけ早ければ「その締め切りを通過できた」本の割合 (全体に対して。その後の区間で失敗することはある・電池は考えない))");
 for(const L of levels){ const m=L.opt.miss; if(!m) continue; const at=Object.entries(m.at).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([k,c])=>`${k} ${(c/M2*100).toFixed(0)}%`).join("・");
  console.log(`×${L.lv.toFixed(3)}  遅れの中央値 ${m.q50.toFixed(0)} 分 (25〜75 %: ${m.q25.toFixed(0)}〜${m.q75.toFixed(0)})  10 分以内 ${(m.le10*100).toFixed(1)} %・30 分以内 ${(m.le30*100).toFixed(1)} %・60 分以内 ${(m.le60*100).toFixed(1)} %・120 分以内 ${(m.le120*100).toFixed(1)} %  どこで: ${at}`); }
 const out=A.out||path.join(ROOT,"analysis","out",`eff-sens-${new Date().toISOString().replace(/[:.]/g,"-").slice(0,19)}.json`); fs.mkdirSync(path.dirname(out),{recursive:true});
 fs.writeFileSync(out,JSON.stringify({kind:"eff-sens",ts:Date.now(),src:S.src,cfgRec:CFG.record(S,{seed,argv:process.argv.slice(2)}),cellEff:ce,pvA:ctx.pvA,Wh:ctx.Wh,years,cfg:{K,M1,TOP,M1B,M2,seed,levels:LEVELS},R:R0,POL,basePol,time,runs:doneRuns,
  levels:levels.map(({okA,okB,rA,...L})=>L)},null,1));
 console.log(`\n結果のファイル: ${out}`);
})().catch(e=>{ console.error("\nエラー: "+(e.stack||e.message)); process.exit(1); });
