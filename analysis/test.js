#!/usr/bin/env node
"use strict";
/* 解析ツールの短いテスト (数分)。ゲームのテスト (tests/smoke.js、約 30 分) とは別に、解析だけ直したときに回す
 使い方: npm run test:analysis   (Python の numpy と、ゲームの値を取るための Playwright が要る)
 確かめること
  ・データ: 標高 (25 m ごと・勾配の範囲)、細かい天気 (地点・年・値の範囲)、2025 年の天気
  ・外形 → 発電の倍率: 箱の形で答えがわかる値 (前面投影面積・平らな面の倍率 1)、JavaScript (ゲーム) と Python (コマンド) が同じ値
  ・実車データの取り込み: STL を判別して置き、発電の倍率を自動で出す (一時フォルダで)
  ・効率の感度 (eff-sens.js) と傾向のコマンド (trend-cli.js) が少ない本数で最後まで動く */
const fs=require("fs"), path=require("path"), os=require("os"), vm=require("vm"), {execFileSync}=require("child_process");
const ROOT=path.dirname(__dirname), TMP=fs.mkdtempSync(path.join(os.tmpdir(),"ana-test-"));
let pass=0, fail=0; const t0=Date.now();
const check=(name,ok,info)=>{ ok? pass++ : fail++; console.log(`${ok?"PASS":"FAIL"}  ${name}${info!=null?`  (${info})`:""}`); };
const run=(cmd,args,env)=>execFileSync(cmd,args,{cwd:ROOT,encoding:"utf8",stdio:["ignore","pipe","pipe"],env:{...process.env,...(env||{})},maxBuffer:64<<20});
const load=(f,name)=>{ const b={}; vm.runInNewContext(fs.readFileSync(path.join(ROOT,f),"utf8").replace(new RegExp(`(?:const|var) ${name}`),`this.${name}`),b); return b[name]; };
/* 箱 (長さ L × 幅 W × 高さ H mm) の STL */
function boxSTL(file,L,W,H){ const v=[[0,0,0],[W,0,0],[W,H,0],[0,H,0],[0,0,L],[W,0,L],[W,H,L],[0,H,L]], f=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]];
 const b=Buffer.alloc(84+f.length*50); b.write("box",0); b.writeUInt32LE(f.length,80); f.forEach((q,i)=>q.forEach((k,j)=>{ for(let a=0;a<3;a++) b.writeFloatLE(v[k][a],84+i*50+12+j*12+a*4); })); fs.writeFileSync(file,b); return file; }

// ---- データ ----
{ const G=load("js/data/route-geo.js","ROUTE_GEO"); let e=0; const el=G.elev.map(x=>(e+=x)/10), s=G.stepElev*1000; let gmax=0; for(let i=2;i<el.length-2;i++) gmax=Math.max(gmax,Math.abs(el[i+2]-el[i-2])/(4*s));
  check("標高: 25 m ごと・全長・勾配 10 % 未満",G.stepElev===0.025&&(el.length-1)*G.stepElev>=3027.24&&(el.length-1)*G.stepElev<3028/* ゴール (Victoria Park の中 3027.237 km) の先まで */&&gmax<0.1,`${el.length} 点・最大 ${(gmax*100).toFixed(1)} %`); }
{ const fb=path.join(ROOT,"js/data/weather-hist-fine.bin");
  if(!fs.existsSync(fb)) check("細かい天気: ファイルがある",false,"js/data/weather-hist-fine.bin が無い");
  else { const b=fs.readFileSync(fb), H=require(path.join(ROOT,"js/wx-fine.js")).decode(b.buffer.slice(b.byteOffset,b.byteOffset+b.length)); const ys=Object.keys(H.years); let bad=0, mx=0;
   for(const y of ys) for(const k of ["dni","dhi","t","ws","wg"]) for(const r of H.years[y][k]) for(const x of r){ if(!Number.isFinite(x)) bad++; if(k==="dni"&&x>mx) mx=x; }
   check("細かい天気: 日射 5 km・気象 10 km・21 年・値の範囲",H.loc.length>500&&H.locW.length>100&&ys.length===21&&bad===0&&mx>700&&mx<1200,`日射 ${H.loc.length} 地点・気象 ${H.locW.length} 地点・直達の最大 ${mx.toFixed(0)}`); } }
{ const W=load("js/data/weather-2025.js","WEATHER_2025"); const ok=W.loc.length>500&&W.locW&&W.locW.length>100&&["ghi","dni","dhi"].every(k=>W[k].length===W.loc.length)&&["t","ws","wd","cc"].every(k=>W[k].length===W.locW.length);
  check("2025 年の天気: 日射と気象で地点が分かれている",ok,`${W.loc.length} / ${(W.locW||[]).length} 地点`); }

// ---- 外形 → 発電の倍率 (JavaScript) ----
const stl=boxSTL(path.join(TMP,"box.stl"),5000,1500,1000);
{ const {run:geo}=require(path.join(ROOT,"js/pv-geometry-worker.js")), b=fs.readFileSync(stl), n=b.readUInt32LE(80), tri=new Float32Array(n*9); for(let t=0;t<n;t++) for(let k=0;k<9;k++) tri[t*9+k]=b.readFloatLE(84+t*50+12+k*4);
  const S={lat:[],lon:[],b:[],doy:[],h:[],dni:[],dhi:[]}; for(let h=8;h<17;h+=0.25){ S.lat.push(-23.7); S.lon.push(133.9); S.b.push(Math.PI); S.doy.push(237); S.h.push(h); S.dni.push(800); S.dhi.push(120); }
  const r=geo({tri,samples:S,tilt:40});
  check("外形 (JavaScript): 箱の寸法・前面投影面積・平らな面の倍率 1",Math.abs(r.dims[0]-5)<0.01&&Math.abs(r.frontal-1.5)<0.01&&Math.abs(r.side-5)<0.02&&Math.abs(r.drive-1)<0.005&&Math.abs(r.tiltK-1)<0.005,`前面 ${r.frontal.toFixed(3)} m²・走行 ${r.drive.toFixed(4)}・傾け ${r.tiltK.toFixed(4)}`); }

// ---- 外形 → 発電の倍率 (Python) と、実車データの取り込み (一時フォルダ) ----
try{ const out=path.join(TMP,"pvg.json"); run("python3",[path.join("analysis","pv_geometry.py"),stl,"--out",out]); const r=JSON.parse(fs.readFileSync(out,"utf8"));
  check("外形 (Python): 箱の前面投影面積・平らな面の倍率 1",Math.abs(r.frontal-1.5)<0.01&&Math.abs(r.drive-1)<0.005&&Math.abs(r.tiltK-1)<0.005,`前面 ${r.frontal.toFixed(3)} m²・走行 ${r.drive.toFixed(4)}`);
  const priv=path.join(TMP,"private"); run("python3",[path.join("analysis","import_private.py"),stl,"--panel",'{"nCells":386,"cellCm2":153.3,"cellEff":0.24}'],{PRIVATE_DIR:priv});
  const g=JSON.parse(fs.readFileSync(path.join(priv,"vehicle","pv-geometry.json"),"utf8"));
  check("実車データの取り込み: STL を置いて発電の倍率・パネルの面積を出す",fs.existsSync(path.join(priv,"models","body.stl"))&&Math.abs(g.set.arrayArea-5.9174)<1e-3&&g.set.cellEff===0.24,`面積 ${g.set.arrayArea} m²`); }
catch(e){ check("外形 (Python)・実車データの取り込み",false,String(e.stderr||e.message).split("\n").slice(-3).join(" ")); }

try{
 const areas=JSON.parse(run("node",["analysis/public-area.js"]));
 check("公開車の投影面積が格子を細かくしても安定",["frontal_m2","side_m2","top_m2"].every((key,i)=>{
  const a=areas[0][key], b=areas[1][key];
  return a>[.6,2,6][i]&&a<[1.1,4,9][i]&&Math.abs(a-b)<.01;
 }));
 run("node",["tests/coastdown.js"]);
 check("惰行の係数推定と検証走行の独立性",true);
}catch(e){ check("投影面積・惰行校正",false,e.message); }

// ---- 効率の感度・傾向のコマンド (少ない本数) ----
try{ const out=path.join(TMP,"es.json"); run("node",[path.join("analysis","eff-sens.js"),"--levels","0.9:1.1:0.1","--pols","4","--m1","8","--top","2","--m1b","8","--m2","24","--threads","2","--no-private","--out",out]); const r=JSON.parse(fs.readFileSync(out,"utf8")), L=r.levels;
  check("効率の感度: 3 段階が最後まで・完走率は効率が上がると下がらない",L.length===3&&L.every(x=>x.opt.rate>=0&&x.opt.rate<=1)&&L[2].opt.rate>=L[0].opt.rate,L.map(x=>`×${x.lv} ${(x.opt.rate*100).toFixed(0)} %`).join("・")); }
catch(e){ check("効率の感度",false,String(e.stderr||e.message).split("\n").slice(-3).join(" ")); }
try{ const out=path.join(TMP,"tc.json"); run("node",[path.join("analysis","trend-cli.js"),"--runs","120","--pols","4","--threads","2","--years","2024,2025","--out",out]); const r=JSON.parse(fs.readFileSync(out,"utf8"));
  check("傾向のコマンド: 120 本・結果ファイル",r.kind==="trend"&&r.N===120&&r.pols.every(p=>p.stormLead%5===0&&p.csExtra%5===0),`方針 ${r.K}`); }
catch(e){ check("傾向のコマンド",false,String(e.stderr||e.message).split("\n").slice(-3).join(" ")); }

fs.rmSync(TMP,{recursive:true,force:true});
console.log(`\n${pass}/${pass+fail} 件成功 (${((Date.now()-t0)/1000).toFixed(0)} 秒)`); process.exit(fail?1:0);
