"use strict";
/* 解析の設定の一元管理 (2026-12 の監査で追加)
 ・車両の値の元は 1 か所: private/vehicle/pv-geometry.json (外形) → private/vehicle/log-calibration.json (実車のログ) を重ねたもの (無ければゲームの既定)
 ・--set はその上に重ねる「上書き」。校正の値と違う値で上書きするときは --allow-override キー,… が要る (古い値を写して使う事故を止める)
 ・ctx ファイルには meta (元のファイルのハッシュ・最終の設定・物理の版・コミット・ctx のハッシュ) を入れる
 ・--ctx で読むとき: meta が無い (監査前の) ファイル・元のファイルが変わった・中身を手で書き換えたファイルは、--legacy を付けたときだけ使える */
const fs=require("fs"), path=require("path"), crypto=require("crypto"), {execFileSync}=require("child_process");
const ROOT=path.join(__dirname,"..","..");
const PHYS=2;   // js/trend-worker.js の物理の版 (C.phys)
const sha=(b)=>crypto.createHash("sha256").update(b).digest("hex");
const SRC=[["pv-geometry","private/vehicle/pv-geometry.json"],["log-calibration","private/vehicle/log-calibration.json"]];
/* 校正の元 (使うものだけ): [{name, file, sha256}] と重ねた set */
function calib(A){ const out=[], set={};
 if(A["no-private"]) return {sources:out,set};
 for(const [name,f] of SRC){ if(name==="log-calibration"&&A["no-logcal"]) continue; const p=path.join(ROOT,f); if(!fs.existsSync(p)) continue;
  const b=fs.readFileSync(p); out.push({name,file:f,sha256:sha(b)}); Object.assign(set,JSON.parse(b.toString("utf8")).set); }
 if(out.length) set._soft=1; return {sources:out,set}; }
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)||(typeof a==="string"&&typeof b==="string"&&a.replace(/\s/g,"")===b.replace(/\s/g,""));
/* 最終の set: 校正の上に --set を重ねる。違う値での上書きは許可が要る。--legacy-set は監査前の動き (--set だけ、校正を読まない) */
function buildSet(A,over){ const C=calib(A), allow=String(A["allow-override"]||"").split(",").filter(Boolean);
 if(A["legacy-set"]) return {set:{...(over||{})},sources:[],legacy:true,overrides:Object.keys(over||{})};
 const bad=[]; for(const k of Object.keys(over||{})) if(k in C.set&&!same(C.set[k],over[k])&&!allow.includes(k)) bad.push(`${k}: --set ${JSON.stringify(over[k])} / 校正 ${JSON.stringify(C.set[k])}`);
 if(bad.length) throw new Error("--set が校正の値と違います (意図した変更なら --allow-override "+bad.map(x=>x.split(":")[0]).join(",")+"):\n  "+bad.join("\n  "));
 return {set:{...C.set,...(over||{})},sources:C.sources,legacy:false,overrides:Object.keys(over||{}),allowed:allow}; }
function git(){ try{ const c=execFileSync("git",["rev-parse","HEAD"],{cwd:ROOT,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim(), d=execFileSync("git",["status","--porcelain","--untracked-files=no"],{cwd:ROOT,encoding:"utf8",stdio:["ignore","pipe","ignore"]}).trim(); return {commit:c,dirty:!!d}; }catch(e){ return {commit:null,dirty:null}; } }
/* ctx の中身のハッシュ (meta と、実行時に入れる天気を除く) */
function ctxHash(ctx){ const {meta,loc,locW,years,hours,gustCal,...rest}=ctx; return sha(JSON.stringify(rest)); }
function weatherHash(){ const p=path.join(ROOT,"js/data/weather-hist-fine.bin"); return fs.existsSync(p)? sha(fs.readFileSync(p)).slice(0,16) : null; }
function stamp(ctx,info){ ctx.meta={kind:"cfg",ver:1,phys:PHYS,created:new Date().toISOString(),git:git(),sources:info.sources,set:info.set,legacy:!!info.legacy,overrides:info.overrides||[],allowed:info.allowed||[],derived:info.derived||null};
 ctx.meta.ctxHash=ctxHash(ctx); return ctx; }
/* --ctx で読んだ設定を確かめる。問題があれば Error (legacy=true なら警告だけ) */
function check(S,A,where){ const c=S.ctx, m=c&&c.meta, legacy=!!(A&&A.legacy), errs=[];
 if(!m) errs.push("監査前の設定ファイル (meta なし: 元の校正・物理の版がわからない)");
 else { if(m.src==="browser"){ /* 傾向タブから書き出したもの: 端末の設定。元のファイルは確かめられない */ }
  else { for(const s of m.sources||[]){ const p=path.join(ROOT,s.file); if(!fs.existsSync(p)) errs.push(`校正のファイルがありません: ${s.file}`); else if(sha(fs.readFileSync(p))!==s.sha256) errs.push(`校正のファイルが作ったときと変わっています: ${s.file}`); }
   if(m.legacy) errs.push("--legacy-set で作った設定 (校正を読んでいない)"); }
  if(m.ctxHash&&ctxHash(c)!==m.ctxHash) errs.push("中身が作ったあとで書き換えられています (ctx のハッシュが違う)");
  if(m.phys!==PHYS) errs.push(`物理の版が違います (ファイル ${m.phys} / 今 ${PHYS})`); }
 if(errs.length){ const msg=`${where||"設定"}: `+errs.join("・");
  if(!legacy) throw new Error(msg+"\n  → eff-sens.js --dump-ctx で作り直すか、過去の結果を再現するときだけ --legacy を付けてください");
  process.stderr.write("⚠ "+msg+" (--legacy: 旧い設定として使う)\n"); }
 return {legacy:!!errs.length}; }
/* 結果に残す設定の記録 */
function record(S,extra){ const c=S.ctx, m=c.meta||null; return {meta:m?{...m,set:m.set}:null,ctxHash:ctxHash(c),phys:c.phys||1,git:git(),weather:weatherHash(),...(extra||{})}; }
module.exports={PHYS,calib,buildSet,stamp,check,record,ctxHash,git,weatherHash};
