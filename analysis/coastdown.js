"use strict";
// 乾燥舗装の直線惰行。抵抗の定数項も含めゲームの Model.resist を直接使う。
const fs=require("node:fs"), crypto=require("node:crypto");
const load=require("../tests/lib/load");
const header="run,time_s,speed_kmh,grade,head_ms,cross_ms,rho,tyre_c,coast";

function parse(csv){
 const [first,...lines]=csv.replace(/^\uFEFF/,"").trim().split(/\r?\n/);
 if(first!==header) throw Error("CSV の列を確認してください "+header);
 const runs=new Map();
 for(const [i,line] of lines.entries()){
  const [run,...cells]=line.split(",").map(s=>s.trim());
  const [t,speed,grade,head,cross,rho,Ttyre,coast]=cells.map(Number);
  if(!run||cells.length!==8||cells.some(s=>!s||!Number.isFinite(Number(s)))||coast!==1||
     speed<5||speed>200||Math.abs(grade)>.3||Math.abs(head)>50||Math.abs(cross)>50||
     rho<.6||rho>1.5||Ttyre< -40||Ttyre>120) throw Error((i+2)+" 行目の値・単位・惰行フラグを確認してください");
  if(!runs.has(run)) runs.set(run,[]);
  const rows=runs.get(run), prev=rows.at(-1);
  if(prev&&(!(t>prev.t)||t-prev.t>2)) throw Error((i+2)+" 行目で時刻の逆転・重複または 2 秒を超える欠測");
  rows.push({t,v:speed/3.6,grade,head,cross,rho,Ttyre});
 }
 return runs;
}

// 数値微分の代わりに約 5 秒ごとの力積を台形積分。走行をまたがず、末尾の短い端数は除く。
function windows(rows,m,rot,model){
 const {P,Model}=model, out=[];
 const baseCd=P.Cd, baseCrr=P.Crr;
 function terms(row){
  const e={...row,m};
  P.Crr=0; P.Cd=0;
  const fixed=Model.resist(row.v,e).total;
  P.Crr=1; P.Cd=1/P.frontal;
  const r=Model.resist(row.v,e);
  return [fixed,r.roll+r.slope+r.corner-fixed,r.drag];
 }
 try{
  let start=rows[0], last=terms(start), sums=[0,0,0];
  for(let i=1;i<rows.length;i++){
   const cur=rows[i], next=terms(cur), dt=cur.t-rows[i-1].t, span=cur.t-start.t;
   for(let j=0;j<3;j++) sums[j]+=(last[j]+next[j])*dt/2;
   last=next;
   if(span<5) continue;
   out.push({x:sums[1]/span,z:sums[2]/span,y:((m+rot)*(start.v-cur.v)-sums[0])/span});
   sums=[0,0,0]; start=cur;
  }
 }finally{ P.Cd=baseCd; P.Crr=baseCrr; }
 return out;
}

function solve(rows){
 let xx=0,xz=0,zz=0,xy=0,zy=0;
 for(const {x,z,y} of rows){ xx+=x*x; xz+=x*z; zz+=z*z; xy+=x*y; zy+=z*y; }
 const det=xx*zz-xz*xz;
 if(!(det>.02*xx*zz)) throw Error("転がり抵抗と空気抵抗を分離できません。速度域を広げてください");
 const Crr=(xy*zz-zy*xz)/det, CdA=(zy*xx-xy*xz)/det;
 if(!(Crr>0&&Crr<.05&&CdA>0&&CdA<2)) throw Error("推定値が範囲外です。勾配・風・制動の混入を確認してください");
 return {Crr,CdA};
}
function score(rows,{Crr,CdA}){
 return Math.sqrt(rows.reduce((s,{x,z,y})=>s+(y-x*Crr-z*CdA)**2,0)/rows.length);
}
function calibrate(csv,{mass,holdout,rot,frontal}){
 const runs=parse(csv);
 if(!runs.has(holdout)||runs.size<2) throw Error("独立した検証走行の run 名を指定してください");
 const model=load().run("({P,PRO,Model})"), {P,PRO}=model;
 rot=rot??PRO.mRot; frontal=frontal??P.frontal;
 if(!(mass>0&&mass<5000&&rot>=0&&rot<mass&&frontal>0&&frontal<10)) throw Error("総質量・回転等価質量・前面投影面積を確認してください");
 const train=[],test=[];
 for(const [id,rows] of runs){
  const w=windows(rows,mass,rot,model);
  if(!w.length) throw Error("5 秒未満の走行があります");
  (id===holdout?test:train).push(...w);
 }
 if(train.length<6||test.length<3) throw Error("推定用に 6 区間以上、検証用に 3 区間以上必要です");
 const fit=solve(train), baseline={Crr:P.Crr,CdA:P.Cd*frontal};
 const before=score(test,baseline), after=score(test,fit);
 const result={kind:"coastdown",sha256:crypto.createHash("sha256").update(csv).digest("hex"),
  mass_kg:mass,rot_kg:rot,frontal_m2:frontal,holdout,trainWindows:train.length,testWindows:test.length,
  fit,baseline,rmse_N:{train:score(train,fit),before,after},improved:after<before};
 // 既存の解析用 set と互換。検証で改善しない場合は反映可能な値を返さない。
 if(result.improved) result.set={Crr:fit.Crr,Cd:fit.CdA/frontal,frontal};
 return result;
}
module.exports={calibrate,header};
if(require.main===module){
 try{
  const [file,mass,holdout,area,rot,...rest]=process.argv.slice(2);
  if(!file||!holdout||rest.length) throw Error("node analysis/coastdown.js CSV 総質量kg 検証run [前面投影面積m2 [回転等価質量kg]]");
  const result=calibrate(fs.readFileSync(file,"utf8"),{mass:+mass,holdout,
   frontal:area===undefined?undefined:+area,rot:rot===undefined?undefined:+rot});
  console.log(JSON.stringify(result,null,2));
  if(!result.improved) process.exitCode=2;
 }catch(e){ console.error(e.message); process.exitCode=1; }
}
