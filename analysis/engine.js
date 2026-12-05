"use strict";
/* 速い計算 (js/trend-worker.js) を、このプロセスの中で直接呼ぶための読み込み口 (解析用)
 使い方: const E=require("./engine").load({ctx:"ctx.json"});  E.cond(ci,lv) → 条件、E.run(cd,pol,true) → 走行の結果 (記録つき)
 条件の並びは analysis/eff-sens.js の評価と同じ (--seed が同じなら同じ ci で同じ条件) */
const fs=require("fs"), path=require("path"), vm=require("vm"), CFG=require("./lib/cfg");
const ROOT=path.dirname(__dirname);
function loadHist(){ const WxFine=require(path.join(ROOT,"js/wx-fine.js")), b=fs.readFileSync(path.join(ROOT,"js/data/weather-hist-fine.bin")); return WxFine.decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)); }
function load(o){
 const S0=o.S||JSON.parse(fs.readFileSync(o.ctx,"utf8")), S={...S0,ctx:{...S0.ctx}};   /* o.S: 読み込み済みの設定 (元は書き換えない) */ if(!o.S&&S.kind!=="trend-ctx") throw new Error("--ctx は trend-ctx のファイル (eff-sens.js --dump-ctx)");
 /* 設定の確かめ (analysis/lib/cfg.js): 監査前・校正が変わった・書き換えた設定ファイルは --legacy のときだけ */
 CFG.check(S,{legacy:o.legacy!=null? o.legacy : process.argv.includes("--legacy")},o.ctx?path.basename(o.ctx):"設定");
 const H=o.hist||loadHist(), ctx=S.ctx; ctx.loc=H.loc; ctx.locW=H.locW||null; ctx.gustCal=H.gustCal||1; ctx.hours=H.hours; ctx.years={};
 const years=Object.keys(H.years).map(Number);
 const box={self:{postMessage:()=>{}},console,Math,Float32Array,Int32Array,Uint8Array,Array,Map,Object,JSON,Number,isFinite,NaN,Infinity};
 vm.createContext(box); vm.runInContext(fs.readFileSync(o.worker||path.join(ROOT,"js/trend-worker.js"),"utf8"),box,{filename:"trend-worker.js"});
 box.self.onmessage({data:{t:"ctx",ctx}}); const yd={}; for(const y of years) yd[y]=H.years[y]; box.self.onmessage({data:{t:"years",years:yd}});
 const R0=JSON.parse(JSON.stringify(S.R)), seed=o.seed||20261202, SEED_C=(seed*31+3)>>>0;
 const Rlv=(lv)=>{ const R=JSON.parse(JSON.stringify(R0)); R.effK={min:lv,max:lv,fix:lv}; return R; };
 const ev=(s)=>vm.runInContext(s,box);
 return { box, ev, C:ev("C"), H, years, S, SEED_C,
  cond:(ci,lv=1,condSeed=SEED_C)=>{ box.__a=[ci,lv,condSeed,Rlv(lv),years]; return ev("sampleCond(rnd((__a[2]+__a[0]*7919)>>>0),__a[3],__a[4])"); },
  run:(cd,pl,trace)=>{ box.__b=[cd,pl,!!trace]; return ev("run(__b[0],__b[1],__b[2])"); } };
}
module.exports={load,loadHist,ROOT};
