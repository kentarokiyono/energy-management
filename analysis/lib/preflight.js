"use strict";
/* 大きな計算の前の確かめ (2026-12 の監査で追加)。analysis/engine.js の load() の戻り値 E と方針 pol を受け取り、[{name, ok, info}] を返す
 1. 設定: 校正の値 (meta.set) がゲームの値 (meta.derived) と ctx に正しく入っているか (傾けの倍率・発電の係数・CdA・電池・補機・CS で傾けるか)
 2. 走行電力: 69 km/h 平坦の表の値が手計算 (転がり + 空気) の 1.00〜1.15 倍 (モーター・駆動の損失)
 3. 発電: 夜は 0・傾けたときの倍率 = tiltK (それ以外の式は同じ)
 4. 風: 向かい風で消費が増え、追い風で減る。大きさが式どおり
 5. 突風: 横転の危険度が速度・突風に対して増える (減速の判断の前提)
 6. エネルギー収支: 何本か走らせ、電池の変化 = 入った正味 − あふれ (残差が丸めの誤差だけ)・損失とあふれが 0 以上・SOC が 0〜1 */
function preflight(E,pol,o){ const R=[], ok=(name,c,info)=>R.push({name,ok:!!c,info}); const C=E.C, m=C.meta||null, d=m&&m.derived, set=m&&m.set||{};
 const near=(a,b,t)=>Math.abs(a-b)<=t*Math.max(1,Math.abs(b));
 // 1. 設定
 if(d){
  if(set.pvTiltK!=null) ok("設定: 傾けの倍率 = 校正の値",near(C.tiltK,set.pvTiltK,1e-9)&&near(d.pvTiltK,set.pvTiltK,1e-9),`ctx ${C.tiltK} / ゲーム ${d.pvTiltK} / 校正 ${set.pvTiltK}`);
  ok("設定: 発電の係数 = 面積 × セル効率 × MPPT × 倍率",near(C.pvA,d.arrayArea*d.cellEff*d.mpptEff*d.solarScale,1e-9),`${C.pvA} / ${d.arrayArea}×${d.cellEff}×${d.mpptEff}×${d.solarScale}`);
  for(const k of ["cellEff","arrayArea","frontal","Crr","massDry","massDriver"]) if(set[k]!=null){ const v= k==="massDry"||k==="massDriver"? null : d[k]; if(v!=null) ok(`設定: ${k} = 校正の値`,near(v,set[k],1e-9),`ゲーム ${v} / 校正 ${set[k]}`); }
  ok("設定: CdA = Cd × 前面投影面積",near(C.CdA,d.Cd*d.frontal,1e-9),`${C.CdA}`);
  ok("設定: 電池・補機",C.Wh===d.batteryWh&&C.auxW===d.auxW,`${C.Wh} Wh・${C.auxW} W`);
  if(set.csTilt!=null) ok("設定: CS で傾けるか = 設定どおり",C.csFlat===(set.csTilt===false),`csFlat ${C.csFlat} / csTilt ${set.csTilt}`);
  ok("設定: 諸元ファイル (vehicle-private.js) が校正を上書きしていない",!d.vehActive||!set._soft,d.vehActive?"諸元が有効 (_soft: 諸元の値が先)":"諸元なし"); }
 else ok("設定: meta (校正の記録) がある",false,"監査前の設定ファイル");
 ok("設定: 物理の版",(C.phys||1)===2,`phys ${C.phys||1}`);
 if((C.phys||1)>=2) ok("設定: 電池の内部抵抗・開放電圧の表",C.rInt>0&&C.vocTab&&C.vocTab.length>2&&C.vocTab[C.vocTab.length-1]>C.vocTab[0],`${C.rInt} Ω・${C.vocTab&&C.vocTab[0].toFixed(1)}〜${C.vocTab&&C.vocTab[C.vocTab.length-1].toFixed(1)} V`);
 // 2. 走行電力
 if(d){ const v=69/3.6, p69=E.ev("pDrive(69,0)")-C.auxW, mass=d.mass, crr=d.Crr, F=crr*mass*9.81+0.5*1.17*C.CdA*v*v, r=p69/(F*v);
  ok("走行電力: 69 km/h 平坦 = 手計算 × 1.00〜1.15",r>=1.0&&r<=1.15,`表 ${p69.toFixed(0)} W / 手計算 ${(F*v).toFixed(0)} W = ${r.toFixed(3)}`);
  const up=E.ev("pDrive(69,0.02)")-E.ev("pDrive(69,0)"), upHand=mass*9.81*0.02*v; ok("走行電力: 登り 2 % の増分 = 位置エネルギー × 1.00〜1.10",up/upHand>=1.0&&up/upHand<=1.10,`${up.toFixed(0)} / ${upHand.toFixed(0)} W`); }
 // 3. 発電
 { const cd=E.cond(0), W=E.C.years[cd.year]; E.box.__p=[cd,W];
  const night=E.ev("solar(__p[0],__p[1],1500,2*24+2,false,false)+solar(__p[0],__p[1],1500,2*24+2,true,false)"); ok("発電: 夜は 0",night===0,`${night}`);
  const k0=C.tiltK, g0=C.gamma; E.ev("C.gamma=0"); const t1=E.ev("solar(__p[0],__p[1],1500,2*24+12,true,false)"); E.ev("C.tiltK=1"); const t0=E.ev("solar(__p[0],__p[1],1500,2*24+12,true,false)"); E.ev(`C.tiltK=${k0};C.gamma=${g0}`);
  ok("発電: 傾けの倍率がそのまま掛かる (温度の損失を除いて)",t0>0&&near(t1/t0,k0,1e-9),`${t1.toFixed(1)} / ${t0.toFixed(1)} W = ${(t1/t0).toFixed(4)} (倍率 ${k0})`); }
 // 4. 風 (天気の値を一時的に置き換えて: 北向きの道・風速 10 m/s・25 °C・標高 0)
 { const v=69, vm=v/3.6, ws=10*0.6*(C.windScale||1), rho=101325/(287.05*298.15);
  const f=(wd)=>E.ev(`(()=>{ const o=wx; wx=(W,k)=>k==="ws"?10:k==="wd"?${wd}:k==="t"?25:0; try{ return airExtra({windK:1,tOff:0,cdaK:1},{},0,0,{b:0,elev:0},${v}); } finally{ wx=o; } })()`);
  const head=f(0), tail=f(180), hand=(0.5*rho*C.CdA*(vm+ws)**2-0.5*1.17*C.CdA*vm*vm)*vm*1.05;
  ok("風: 向かい風で増え・追い風で減る",head>0&&tail<head,`向かい ${head.toFixed(0)} W・追い ${tail.toFixed(0)} W`);
  ok("風: 向かい風 6 m/s (10 m/s × 0.6) の上乗せ = 式どおり",near(head,hand,0.01),`${head.toFixed(1)} / ${hand.toFixed(1)} W`); }
 // 5. 突風
 { let mono=true; for(let c=0;c<C.rollC-1;c++) for(let v=0;v<C.rollV-1;v++){ const a=C.roll[c*C.rollV+v]; if(C.roll[c*C.rollV+v+1]<a-1e-9||C.roll[(c+1)*C.rollV+v]<a-1e-9) mono=false; }
  ok("突風: 横転の危険度が速度・突風で増える (減らない)",mono,`${C.rollC}×${C.rollV} の表`); }
 // 6. エネルギー収支
 { const n=(o&&o.n)||24; let worst=0, neg=0, bad=0, loss=0, spill=0, gen=0;
  for(let ci=0;ci<n;ci++){ const r=E.run(E.cond(ci),pol,false), e=r.E; if(!e){ bad++; continue; } worst=Math.max(worst,Math.abs(e.resid)/e.Wh); if(e.loss<-1e-9||e.spill<-1e-9||e.gen<0) neg++; if(e.socEnd>1+1e-12||r.minSoc<-1e-9&&r.why!=="電池切れ") bad++; loss+=e.loss; spill+=e.spill; gen+=e.gen; }
  ok(`エネルギー収支: ${n} 本で 電池の変化 = 入った正味 − あふれ`,bad===0&&worst<1e-9,`最大の残差 ${(worst*100).toExponential(1)} % of 電池`);
  ok("エネルギー収支: 損失・あふれ・発電が 0 以上",neg===0,`発電 ${(gen/n/1000).toFixed(1)} kWh/本・電池の損失 ${(loss/n).toFixed(0)} Wh/本・あふれ ${(spill/n).toFixed(0)} Wh/本`);
  if((C.phys||1)>=2) ok("エネルギー収支: phys 2 で電池の損失がある (0.5〜4 %)",loss>0&&loss/gen>0.005&&loss/gen<0.04,`損失 / 発電 ${(loss/gen*100).toFixed(2)} %`); }
 return R; }
/* 結果を表示し、失敗があれば Error */
function runOrDie(E,pol,A,o){ if(A&&A["skip-preflight"]){ process.stderr.write("⚠ 計算の前の確かめを飛ばしました (--skip-preflight)\n"); return []; }
 const t0=Date.now(), R=preflight(E,pol,o), bad=R.filter(r=>!r.ok);
 for(const r of R) if(!r.ok||(A&&A.verbose)) process.stderr.write(`${r.ok?"PASS":"FAIL"}  ${r.name}  (${r.info})\n`);
 process.stderr.write(`計算の前の確かめ: ${R.length-bad.length}/${R.length} 合格 (${((Date.now()-t0)/1000).toFixed(1)} 秒)\n`);
 if(bad.length&&!(A&&A.legacy)) throw new Error("計算の前の確かめに不合格があるので止めました (詳しくは上。旧い設定の再現は --legacy)");
 return R; }
module.exports={preflight,runOrDie};
