"use strict";
/* ============ 傾向: 速い計算 (裏のスレッド。ゲームの他のファイルに頼らない) ============
 1 本 = ある条件 (天気の年・揺らぎ・予報のずれ・車両・レース) で、ある方針 (走り方) が Darwin → Adelaide を走った結果。
 区間 (傾向タブは 0.25 km、analysis/eff-sens.js は既定 0.1 km) ごとに: その時刻・地点の実際の天気から発電、走行電力の表 (速度 × 勾配) と向かい風から消費、電池を進める。
 CS (30 分 + 待ち + 方針の追加充電、傾けて充電)、ドライバー交代 (5 分)、17 時に止まり日没まで・朝 6:15 から 8 時まで傾けて充電。
 失敗: 電池切れ・CS の締め切り・Katherine に Day1 の日没まで・Day6 17 時までにゴールできない (土曜は Port Augusta より南を走れない)・突風で横転・コースアウト。
 方針: 1〜3 時間ごと (と朝) に、予報 (ずれ入り) で「電池の下限を割らずにゴールまで走れる一番速い一定速度」を見積もる (締め切りに間に合うかは走った結果で判定)。
  区間の速度 = その速度 × 勾配の調整 × 曇りの減速 × 満充電の上げ。制限速度・モーターの上限で切る。暴風雨は前縁の何分前に止まるか */
let C=null;   // 事前計算 (ゲーム側から 1 回だけ受け取る)
const D2R=Math.PI/180;
/* その年の突風 (再解析 BARRA-C2 の 1 時間の最大) で横転・コースアウトとみなす危険度。2025 年の実車の走り (時刻つきのログ) で決めた:
 Day1〜5 は最大 0.92 (Day3 km 1565) で無事。Day6 (強風で公式に 45 分遅れの 8:45 出発、10 km ごとの時刻の記録) は km 2600 (10:34) 1.26・km 2754 (13:38) 1.38 を無事に通り、
 事故の地点 (km 2833.6・Crystal Brook の近く、14:45 ごろ) の手前 km 2825 (14:41) で 1.60 → 突風にあおられてコースアウト (約 10 km 前の他チームも横転)。
 無事の最大 1.38 と事故の 1.60 の間 → 1.45。
 局地的な暴風雨 (突風を直接与える) は 1 のまま */
const ROLL_HIST=1.45;
function sunPos(lat,lon,doy,clockH){ const B=2*Math.PI*(doy-81)/364, eot=9.87*Math.sin(2*B)-7.53*Math.cos(B)-1.5*Math.sin(B), solarH=clockH+(4*(lon-142.5)+eot)/60, g=2*Math.PI/365*(doy-1);
 const dl=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g), la=lat*D2R, ha=(solarH-12)*15*D2R;
 const s=Math.sin(la)*Math.sin(dl)+Math.cos(la)*Math.cos(dl)*Math.cos(ha); return Math.asin(Math.max(-1,Math.min(1,s))); }
function sunset(lat,lon,doy){ const B=2*Math.PI*(doy-81)/364, eot=9.87*Math.sin(2*B)-7.53*Math.cos(B)-1.5*Math.sin(B), g=2*Math.PI/365*(doy-1);
 const dl=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g), la=lat*D2R;
 const c=(Math.sin(-0.833*D2R)-Math.sin(la)*Math.sin(dl))/(Math.cos(la)*Math.cos(dl)); return 12+Math.acos(Math.max(-1,Math.min(1,c)))/D2R/15-(4*(lon-142.5)+eot)/60; }
/* 物理の版 (C.phys): 1 = 2026-12-04 までの計算 (旧い設定ファイルの再現用)、2 = 監査で直した計算
 2 で変わること: CS の補機は C.csAuxW (既定 2 W: モーターコントローラーを切り、パネルから電池へ充電するだけ。チームの運用) で傾け・平置きとも同じ・CS の最後の 5 分は平置き (規則 3.27.10-11)・ドライバー交代と暴風雨の待ちは平置き・朝は発進 5 分前に寝かせる・
 電池の内部抵抗の損失 (ゲームと同じ 0.18 Ω、25 °C) と充電の効率 0.995 */
const PH=()=>C.phys||1;
function vocAt(soc){ const T=C.vocTab; if(!T) return 100; const x=Math.max(0,Math.min(1,soc))*(T.length-1), i=Math.min(T.length-2,Math.floor(x)); return T[i]+(T[i+1]-T[i])*(x-i); }
/* 電池の出入り: 電池の外 (端子) の正味の電力量 netWh [Wh] を dtH [h] で → 電池の中の変化 [Wh] と損失 [Wh] */
function batFlow(netWh,dtH,soc){ if(PH()<2||!(dtH>0)||netWh===0) return [netWh,0];
 const P=Math.abs(netWh)/dtH, V=vocAt(soc), R=(C.rInt||0)*(1+1.5*Math.max(0,0.15-soc)), I=P/Math.max(1,V), lossJ=I*I*R*dtH;
 if(netWh<0) return [netWh-lossJ,lossJ];
 const inn=Math.max(0,netWh-lossJ); return [inn*0.995,netWh-inn*0.995]; }
const iam=(c)=>c<=0?0:(1-Math.exp(-c/0.16))/(1-Math.exp(-1/0.16));
function rnd(seed){ let x=(seed>>>0)||1; return ()=>((x=Math.imul(x^(x>>>15),2246822507)^Math.imul(x^(x>>>13),3266489909),(x^=x>>>16)>>>0)/4294967296); }
function gauss(r){ let u=0; while(u===0) u=r(); return Math.sqrt(-2*Math.log(u))*Math.cos(2*Math.PI*r()); }
/* 天気の値: 年 y・項目 k・km・天気の時刻 (データの 0 時からの時間) → 地点と時刻で直線補間 */
/* 項目で地点が違う (細かい天気: 日射は 5 km ごと、気温・風は 25 km ごと)。地点は二分探索 */
function wx(W,k,km,th){ const A=W[k], L=(C.locKmW&&k!=="dni"&&k!=="dhi")? C.locKmW : C.locKm, n=L.length; let lo=0,hi=n-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(L[m]<=km) lo=m; else hi=m; } const i=Math.min(lo,n-2), u=Math.max(0,Math.min(1,(km-L[i])/((L[i+1]-L[i])||1)));
 const H=C.hours, t0=Math.max(0,Math.min(H-1,Math.floor(th))), t1=Math.min(H-1,t0+1), v=th-t0;
 const a=(A[i][t0]??0)*(1-v)+(A[i][t1]??0)*v, b=(A[i+1][t0]??0)*(1-v)+(A[i+1][t1]??0)*v; return a*(1-u)+b*u; }
/* 走行電力 [W] (表: 速度 1 km/h ごと × 勾配 0.2 % ごと) */
function pDrive(vk,g){ const T=C.pTab, gi=Math.max(0,Math.min(C.gN-1,Math.round((g-C.g0)/C.gStep))), v0=Math.max(1,Math.min(C.vN-1,Math.floor(vk))), v1=Math.min(C.vN-1,v0+1), u=vk-v0;
 return T[gi*C.vN+v0]*(1-u)+T[gi*C.vN+v1]*u; }
function rollRisk(c,v){ const R=C.roll, ci=Math.max(0,Math.min(C.rollC-1,Math.round(c))), vi=Math.max(0,Math.min(C.rollV-1,Math.round(v))); return R[ci*C.rollV+vi]; }
function pvAlt(alt){ const c=C.pvCurve; if(!c) return 1; const d=Math.max(0,Math.min(8,alt/D2R/10)), i=Math.min(7,Math.floor(d)); return c[i]+(c[i+1]-c[i])*(d-i); }
/* 発電 [W]: 平置き (走行中) / 傾け (停車中)。天気は条件の倍率入り */
function solar(cd,W,km,abs,tilted,fc){
 const day=Math.floor(abs/24)+1, h=abs-(day-1)*24, th=abs+C.dayOff*24, s=C.segAt(km), lat=s.lat, lon=s.lon;
 const alt=sunPos(lat,lon,C.doy0+day-1,h); if(alt<=0) return 0;
 let k=cd.solarK*cd.dayK[Math.min(6,day-1)]; if(day>=4&&day<=6) k*=(1-cd.late);
 if(fc&&!C.oracle){ const dd=Math.min(6,day-1), is=Math.min(6,Math.max(0,cd.fcIss||0)); k=cd.solarK*(cd.fcM? cd.fcM[is][dd] : cd.fcDayK[dd]); }   // 予報 (後半の悪化は知らない)。fcM[その朝の予報の日][対象の日]: 先の日ほどずれが大きい
 const dni=wx(W,"dni",km,th+0.5)*k, dhi=wx(W,"dhi",km,th+0.5)*(0.5+0.5*k), cz=Math.sin(alt);   /* 日射は「その前の 1 時間の平均」なので半時間ずらす (ゲームと同じ) */
 let G;
 if(tilted){ const tr=C.tilt*D2R, ci=Math.max(0,Math.cos(Math.PI/2-alt-tr)); G=dni*ci*iam(ci)+dhi*(1+Math.cos(tr))/2*0.95+C.albedo*(dni*cz+dhi)*(1-Math.cos(tr))/2*0.9; G*=C.tiltK; }
 else { G=(dni*cz*iam(cz)+dhi*0.95)*pvAlt(alt); }
 const Ta=wx(W,"t",km,th)+cd.tOff, Tc=Ta+G*(0.92-C.cellEff)/(tilted?25:20+2*15);
 return Math.max(0,C.pvA*cd.effK*G*Math.max(0.6,1-C.gamma*Math.max(0,Tc-25)))*(C.cal? (tilted? C.cal.tilt : C.cal.solar) : 1); }   /* エンジンとの合わせ込み */
/* 空気抵抗の上乗せ [W]: 走行電力の表 (空気密度 1.17・無風) との差。ゲームのエンジンと同じく、空気密度 (標高・気温)、向かい風、横風による偏揺れ角の抵抗増を入れる */
function airExtra(cd,W,km,abs,s,vk){ const th=abs+C.dayOff*24, vm=vk/3.6, ws=wx(W,"ws",km,th)*0.6*(C.windScale||1)*cd.windK, to=(wx(W,"wd",km,th)+180)*D2R, ph=to-s.b+Math.PI, head=ws*Math.cos(ph), cross=ws*Math.sin(ph);
 const vApp=Math.max(0,vm+head), yaw=Math.atan2(Math.abs(cross),Math.max(vm,1)), yd=yaw/D2R, Y=C.yawTab, yi=Math.min(Y.length-2,Math.floor(yd/2)), yk=Y[yi]+(Y[yi+1]-Y[yi])*(yd/2-yi);
 const rho=C.rhoFix>0? C.rhoFix : 101325*Math.pow(1-2.25577e-5*Math.max(0,s.elev||0),5.25588)/(287.05*(wx(W,"t",km,th)+cd.tOff+273.15));
 return (0.5*rho*C.CdA*cd.cdaK*yk*vApp*vApp-0.5*1.17*C.CdA*vm*vm)*vm*1.05; }   /* 1.05: 力が増えた分のモーターの損失 */
/* エンジンとの合わせ込み (傾向タブの「エンジンで合わせ込む」): 消費の倍率、時間の倍率 (同じ距離にかかる時間)、電池の出入りの倍率 (放電・充電) */
const CAP=()=>C.cal&&C.cal.cap? C.cal.cap : 1,   /* 電池の電力量の倍率 */
 KL=(km)=>{ const c=C.cal; if(!c) return 1; const L=c.legs; if(L&&km!=null){ let j=0; while(j<C.cs.length&&km>=C.cs[j].km) j++; return c.load*(L[j]||1); } return c.load; },   /* 消費の倍率: 全体 × CS 間ごと */ KT=()=>C.cal&&C.cal.time? C.cal.time : 1, bat=(x)=>C.cal? x*(x<0? C.cal.batD : C.cal.batC) : x;
/* 予報の発電 (見積もり用に 20 km × 15 分で丸めて覚えておく) */
function fcSolar(cd,W,km,abs,tilted){ const kb=Math.round(km/20), hb=Math.round(abs*4), key=((kb*4000+hb)*2+(tilted?1:0))*8+Math.min(7,Math.max(0,cd.fcIss||0)); let v=cd._c.get(key); if(v===undefined){ v=solar(cd,W,Math.min(C.total,kb*20),hb/4,tilted,true); cd._c.set(key,v); } return v; }
/* 実際の発電 (2 km × 3 分で丸めて覚えておく。同じ条件の方針どうしで使い回す) */
function actSolar(cd,W,km,abs,tilted){ const kb=Math.round(km/2), hb=Math.round(abs*20), key=(kb*20000+hb)*2+(tilted?1:0); let v=cd._a.get(key); if(v===undefined){ v=solar(cd,W,Math.min(C.total,kb*2),hb/20,tilted,false); cd._a.set(key,v); } return v; }
/* 方針: 今から一定速度 v で走ったときに、電池が下限を割らずに Day6 17 時までにゴールできるか (予報で、1 時間刻み) */
function feasible(cd,pl,W,st,v){ const WhC=cd.Wh*CAP(); cd.fcIss=Math.floor(st.abs/24); feasible.sp=0; const cap=(a)=>{ if(e>WhC){ if(st.tS!=null&&a<st.tS) feasible.sp+=e-WhC; e=WhC; } };   /* feasible.sp: st.tS までに満充電で捨てる見込み [Wh] */   // 見積もりはその日の朝の予報で
 let abs=st.abs, km=st.km, e=st.soc*WhC, ci=st.csI||0, rem=0; const fl=pl.floor*WhC, late=(a)=>(Math.floor(a/24)+1>=4? 1-pl.lateBias : 1);
 for(let guard=0;guard<400&&km<C.total;guard++){ const day=Math.floor(abs/24), h=abs-day*24;
  if(abs>=8*24+17) return true;   // 電池の見積もりは締め切りを気にせず最後まで (間に合わないかは走った結果で判定)
  if(h>=17||h<8){
   if(h>=17){ const s=C.segAt(km), ss=sunset(s.lat,s.lon,C.doy0+day); for(let x=abs;x<day*24+ss;x+=0.5) e+=bat(fcSolar(cd,W,km,x+0.25,true)*pl.fcBias*late(x)*0.5); }
   const m0=(h>=17?(day+1)*24:day*24)+6.25; for(let x=Math.max(abs,m0);x<m0+1.75;x+=0.5) e+=bat(fcSolar(cd,W,km,x+0.25,true)*pl.fcBias*late(x)*0.5);
   cap(abs); abs=m0+1.75+rem; rem=0; continue; }
  const dt=Math.min(1,17-h), s=C.segAt(km), vk=Math.min(st.tA!=null&&abs<st.tA? st.vA : v,s.vlimAvg,C.vTop), sf=stopFrac(cd,abs,dt);   /* sf: この 1 時間のうち止まっている割合 (見込む・分かっているときだけ) */
  { const net=(fcSolar(cd,W,km,abs+dt/2,false)*pl.fcBias*late(abs)-(pDrive(vk,0)*cd.lossK+cd.auxD)*KL(km)*(1-sf))*dt; e+=bat(PH()<2? net : batFlow(net,dt,e/WhC)[0]); }
  if(e<fl) return false;
  km+=vk*dt*(1-sf)/KT(); abs+=dt; cap(abs);
  while(ci<C.cs.length&&km>=C.cs[ci].km){ const st2=0.5+(cd.csWait+pl.csExtra)/60+(C.csPre&&!C.csFlat? C.csPre : 0), dEnd=Math.floor(abs/24)*24+17;
   if(PH()<2){ e+=bat(fcSolar(cd,W,km,abs+st2/2,!C.csFlat)*pl.fcBias*late(abs)*st2); cap(abs); }
   else { const fl=Math.min(st2,5/60), su=C.csFlat? 0 : Math.min(st2-fl,C.csSetup||0), net=(fcSolar(cd,W,km,abs+st2/2,!C.csFlat)*(C.csFlat?1:C.csTiltK||1)*(st2-fl-su)+fcSolar(cd,W,km,abs+st2/2,false)*(fl+su))*pl.fcBias*late(abs)-(C.csAuxW!=null? C.csAuxW : 2)*st2; e+=bat(batFlow(net,st2,e/WhC)[0]); cap(abs); }
   if(abs+st2>dEnd){ rem=abs+st2-Math.max(abs,dEnd); abs=Math.max(abs,dEnd); } else abs+=st2; ci++; } }   /* 17 時をまたぐ CS は残りを翌朝に */
 return true; }
/* 先の停車を見込む: C.budget [分/日] (平均の停車を 8〜17 時に均す) / C.oracle (実際の停車が分かっている)。[t, t+dt) のうち止まっている割合 */
function stopFrac(cd,t,dt){ let s=0; if(C.budget) s+=C.budget/540*dt; if(C.oracle&&cd.trb) for(const x of cd.trb){ const a=Math.max(t,x.start), b=Math.min(t+dt,x.start+x.dur); if(b>a) s+=b-a; } return Math.min(0.9,s/dt); }
/* 締め切りに間に合う最低速度 (C.dlChase のときだけ使う): 次の CS (無ければゴール) の締め切りまでの走れる時間 (8〜17 時) で残りの距離を割る */
function vNeed(abs,km,ci,pl){ const c=ci<C.cs.length? C.cs[ci] : null, tk=c? c.km : C.total, tt=c? c.close : 5*24+((pl.endH&&pl.endH[6])||17);
 let h=0, t=abs; for(let g=0;g<12&&t<tt;g++){ const d=Math.floor(t/24), s=d*24+8, e=Math.min(d*24+17,tt); if(t<s) t=s; if(e>t) h+=(e-t)*(1-stopFrac(vNeed.cd,t,e-t)); t=(d+1)*24+8; }
 return h>0.05? (tk-km)/h : 999; }
/* 進捗の目標 (C.pace のときだけ使う): D6 の C.pace.end 時にゴールする一定ペースで、残りの距離を残りの走れる時間 (8〜17 時、残りの CS の停車と見込む停車を除く) で割る */
function vPace(cd,abs,km,ci,pl){ const tt=5*24+C.pace.end; let h=-(C.cs.length-ci)*(0.5+(cd.csWait+pl.csExtra)/60), t=abs;
 for(let g=0;g<12&&t<tt;g++){ const d=Math.floor(t/24), s=d*24+8, e=Math.min(d*24+17,tt); if(t<s) t=s; if(e>t) h+=(e-t)*(1-stopFrac(cd,t,e-t)); t=(d+1)*24+8; }
 return h>0.05? (C.total-km)/h : 999; }
function planSpeed(cd,pl,W,st,prev){ const top=Math.min(pl.vcap,C.vTop); let lo=25, hi=top, it=9;
 if(prev){ const a=Math.max(25,prev-10), b=Math.min(top,prev+10); if(feasible(cd,pl,W,st,a)){ lo=a; hi=b; it=6; if(b<top&&feasible(cd,pl,W,st,b)){ lo=b; hi=top; it=8; } } }   // 前の速度の近くから探す
 if(lo===25&&!feasible(cd,pl,W,st,lo)) return lo;
 for(let i=0;i<it;i++){ const m=(lo+hi)/2; if(feasible(cd,pl,W,st,m)) lo=m; else hi=m; } return lo; }
/* 1 本を走らせる (trace=true で区間ごとの記録も返す) */
function run(cd,pl,trace){
 const W=C.years[cd.year]; if(!W) return {ok:false,why:"天気のデータなし"}; if(!cd._c){ cd._c=new Map(); cd._a=new Map(); }
 const FX=pl.sp||null, NR=!!pl.noRules;   /* NR: 締め切りを見ないで最後まで (合わせ込み用) */   /* 決まった速度 (pl.spStep km ごと、既定 2 km。区間の長さとは別) でなぞる: エンジンとの合わせ込み用 */
 const Wh=cd.Wh*CAP(), ST=pl.start;   /* ST: 途中の状態 {abs, km, soc} から始める (実車のログの続きなど) */
 let abs=ST? ST.abs : 8+(cd.grid-1)/60, km=ST? ST.km : 0, soc=ST? ST.soc : (C.soc0!=null? C.soc0 : 1), minSoc=soc, why="", vPlan=60, nextPlan=0;
 const tr=trace?[]:null, dayKm=[0,0,0,0,0,0,0]; let gCap=0, gCapI=-1, csI=ST? (ST.csI!=null? ST.csI : C.cs.filter(c=>c.km<=km+1e-6).length) : 0, dcDone=ST? (ST.dcDone!=null? ST.dcDone : km>=C.dc) : false, moving=0, energyUse=0, energySun=0, stormStop=0, csRem=ST&&ST.csRem||0, tbDone=ST&&ST.tbDone||0, missMin=0, missAt=-2;
 const DE=trace?{}:null, de=(a)=>{ const d=Math.floor(a/24)+1; return DE[d]||(DE[d]={mv:0,load:0,tilt:0}); };   /* 日ごとの電力量 (記録付きのときだけ) */
 const LG={gen:0,load:0,loss:0,spill:0,batIn:0,soc0:soc,spillD:[0,0,0,0,0,0,0],spillMv:0};   /* エネルギーの帳簿 [Wh]: 発電・消費 (駆動+補機)・電池の損失・あふれ・電池に入った正味 */
 const put=(net,gen,load,dtH,t,mv)=>{ let d, loss=0; if(PH()<2) d=bat(net); else { const f=batFlow(net,dtH,soc); d=bat(f[0]); loss=f[1]; }
  const pre=soc+d/Wh; LG.gen+=gen; LG.load+=load; LG.loss+=loss; LG.batIn+=d; if(pre>1){ const sp=(pre-1)*Wh; LG.spill+=sp; if(t!=null) LG.spillD[Math.min(6,Math.max(0,Math.floor(t/24)-2))]+=sp; if(mv) LG.spillMv+=sp; soc=1; } else soc=pre; };
 const charge=(t0,t1,tilted,aux,k)=>{ const a= PH()<2||aux==null? (tilted?2:cd.auxW) : aux; for(let x=t0;x<t1-1e-6;x+=0.25){ const d=Math.min(0.25,t1-x), p=actSolar(cd,W,km,x+d/2,tilted)*(k||1); energySun+=p*d; if(DE&&tilted) de(x).tilt+=p*d; put((p-a)*d,p*d,a*d,d,x); } };
 /* CS の充電 (phys 2): 傾けられるなら最後の 5 分以外を傾け、補機は通常どおり */
 /* C.csPre [時間]: 規則 3.27.6 の計時前の段取り (到着ドライバー単独)。停車がその分延び、csSetup と同じ長さを平置きで充電。 */
 /* C.csSetup [時間]: CS で傾けるまでの段取り (その間は平置き)。C.csTiltK: CS で傾けたときの発電の倍率 (朝夕の傾けに対して。アッパーの分け方・角度の違い)。どちらも無ければ 0・1 */
 const csCharge=(t0,t1,last)=>{ if(PH()<2){ charge(t0,t1,!C.csFlat); return; } const fl=last? Math.min(t1-t0,5/60) : 0, a=C.csAuxW!=null? C.csAuxW : 2, su=C.csFlat? 0 : Math.min(Math.max(0,t1-fl-t0),C.csSetup||0), k=C.csTiltK||1;
  if(su>0) charge(t0,t0+su,false,a); if(t1-fl>t0+su) charge(t0+su,t1-fl,!C.csFlat,a,C.csFlat?1:k); if(fl>0) charge(t1-fl,t1,false,a); };
 const UK=pl.untilKm;   /* 途中で止める (戦略 F の区切り): この km に着いたら、続きに必要な状態を返す (ST に渡せば続きから走れる) */
 for(let i=ST? (ST.i!=null? ST.i : Math.min(C.segN-1,Math.max(0,C.seg.indexOf(C.segAt(km))))) : 0;i<C.segN&&km<C.total-1e-6;){
  if(UK!=null&&km>=UK-1e-6) return {part:true,ok:false,why:"",km,minSoc,state:{abs,km,soc,i,csI,dcDone,csRem,tbDone},eUse:energyUse/1000,eSun:energySun/1000,stormStop,trace:tr,dayKm};
  const day=Math.floor(abs/24), h=abs-day*24;
  if(day>=(NR?9:6)&&!(h<8)){ why="Day6 17 時までにゴールできない"; missMin=(C.total-km)/Math.max(40,moving>0?km/moving:60)*60; missAt=-1; break; }
  const hEnd=(pl.endH&&pl.endH[day+1])||17;   // その日の走行の終わり (例: 出発が遅れた日は後ろにずれる)
  if(h>=hEnd||h<8){   // 夜: 日没まで・朝 6:15 から 8:00 まで傾けて充電
   dayKm[Math.min(6,day)]=km; const s=C.segAt(km), ss=sunset(s.lat,s.lon,C.doy0+day);
   if(h>=hEnd){ if(h<ss) charge(abs,day*24+ss,true); abs=(day+1)*24+6.25; } else if(h<6.25) abs=day*24+6.25;
   if(PH()<2) charge(abs,Math.floor(abs/24)*24+8,true); else { const t8=Math.floor(abs/24)*24+8; charge(abs,Math.max(abs,t8-5/60),true,2); charge(Math.max(abs,t8-5/60),t8,false,2); }
   abs=Math.floor(abs/24)*24+8; nextPlan=0;
   if(csRem>0){ csCharge(abs,abs+csRem,true); abs+=csRem; csRem=0; }   /* 前の日に 17 時をまたいだ CS の残り */
   continue; }
  // 出発を待つ (例: 暴風の警報で全チームの出発が遅れた): その時刻まで傾けて充電
  // トラブルでの停車・運用のロス (選んだときだけ): その日の発生時刻を過ぎたら、平置きで充電しながら止まる
  if(cd.trb){ const t=cd.trb.find((t,j)=>!(tbDone&(1<<j))&&abs>=t.start&&Math.floor(t.start/24)===day); if(t){ tbDone|=1<<cd.trb.indexOf(t); charge(abs,abs+t.dur,false); stormStop+=t.dur; abs+=t.dur; nextPlan=0; continue; } }
  if(pl.holdUntil&&abs<pl.holdUntil&&pl.holdUntil-abs<12){ charge(abs,pl.holdUntil,true); abs=pl.holdUntil; nextPlan=0; continue; }
  // 暴風雨: 前縁の pl.stormLead 分前に止まる (0 = 止まらない)
  const sm=cd.storm;
  if(sm&&pl.stormLead>0&&abs>=sm.start-pl.stormLead/60&&abs<sm.start+sm.dur){ const t1=sm.start+sm.dur+0.08; if(PH()<2) charge(abs,t1,true); else charge(abs,t1,false,cd.auxW); stormStop+=t1-abs; abs=t1; nextPlan=0; continue; }
  if(!FX&&abs>=nextPlan){ vPlan=planSpeed(cd,pl,W,{abs,km,soc,csI},nextPlan>0?vPlan:0); nextPlan=abs+pl.replanH;
   if(C.pace&&soc>=C.pace.gate){ const vp=vPace(cd,abs,km,csI,pl)*(C.pace.k||1); if(vp>vPlan) vPlan=Math.min(pl.vcap,C.vTop,vp); }   /* 予定の進捗より遅れていて電池に余裕があれば、予定に追いつく速度まで上げる (選んだときだけ) */
   if(C.dlChase){ vNeed.cd=cd; const vm=vNeed(abs,km,csI,pl)*1.05; if(vm>vPlan) vPlan=Math.min(pl.vcap,C.vTop,vm); }
   if(C.spill&&!FX){ /* 満充電の予測 (選んだときだけ): 今の計画の速度で明日の朝 8 時までに満充電で捨てる見込み S を出し、
      今日 17 時までの消費の増え (≒ (P(vA) − P(v))×今日走る時間) が k×S 以下になる一番速い vA にする (予報が外れても足りなくなるのは k×S まで)。
      その後は今の計画の速度で最後まで電池の下限を割らないことも確かめる。上限は 巡航の上限 + C.spill.dv・vTop・制限速度 */
    const tA=Math.floor(abs/24)*24+17, tS=tA+15, base=vPlan, topS=Math.min(C.vTop,pl.vcap+(C.spill.dv||15)), hrs=Math.max(0,tA-abs)*(1-stopFrac(cd,abs,Math.max(0.01,tA-abs)));
    feasible(cd,pl,W,{abs,km,soc,csI,tS},base); const S=feasible.sp*(C.spill.k||0.85);
    if(S>20&&hrs>0.2&&topS>base){ const ok=(m)=>(pDrive(m,0)-pDrive(base,0))*cd.lossK*hrs<=S&&feasible(cd,pl,W,{abs,km,soc,csI,tA,vA:m},base);
     let lo=base, hi=topS; if(ok(hi)) lo=hi; else for(let k=0;k<7;k++){ const m=(lo+hi)/2; if(ok(m)) lo=m; else hi=m; } vPlan=lo; } } }   /* 締め切りに合わせる (選んだときだけ): 電池の見積もりより速くても、次の締め切りに間に合う速度まで上げる */
  const s=C.seg[i], g=s.g;
  let v= FX? FX[Math.min(FX.length-1,Math.floor((s.k0+s.len/2)/(pl.spStep||2)))] : Math.max(0.6*vPlan,Math.min(1.25*vPlan,vPlan-pl.gradeKmh*g*100));   // 登りは遅く・下りは速く (FX: 決まった速度でなぞる)
  cd.fcIss=Math.floor(abs/24); const pNow=actSolar(cd,W,km,abs,false), pFc=fcSolar(cd,W,km,abs,false);
  if(!FX&&pFc>200&&pNow<pFc*0.6) v-=pl.cloudKmh;   // 予報より暗い (雲): 減速
  if(!FX&&soc>0.97&&pNow>pDrive(v,g)) v+=pl.boostKmh;   // 満充電で発電が余る: 速く
  v=Math.max(15,Math.min(v,s.vlim,C.vTop));
  if(gCapI===i) v=Math.min(v,gCap);   /* 突風の警告で減速中 (選んだときだけ) */
  if(FX&&pl.socGuard&&soc<pl.socGuard){ const pw=(x)=>(pDrive(x,g)*cd.lossK+airExtra(cd,W,km,abs,s,x)+cd.auxD)*KL(km);   /* 決まった速度でなぞる途中で電池が下限を切った: 発電と釣り合う速度まで落とす (解析の MPC だけ。ゲームでは使わない) */
   if(pw(v)>pNow){ let lo=20,hi=v; if(pw(lo)>pNow) v=lo; else { for(let k=0;k<12;k++){ const m=(lo+hi)/2; if(pw(m)<=pNow) lo=m; else hi=m; } v=lo; } } }
  const dt=s.len/v, pAir=airExtra(cd,W,km,abs,s,v);
  const pD=(pDrive(v,g)*cd.lossK+pAir+cd.auxD)*KL(km);
  // 暴風雨の中を走っている: 横転の判定 (いちばん強い突風)
  if(sm&&abs+dt>sm.start&&abs<sm.start+sm.dur){ const gust= abs<sm.start+0.05? sm.max : sm.max*0.8; if(rollRisk(gust,v/3.6)>=1){ why="突風で横転・コースアウト"; km+=0; break; } }
  // その年の実際の突風 (再解析の最大瞬間風速 × 倍率) の、道に直角な成分: 方針が警告で止まるなら止まって待つ、走り続けて危険度が 1 を超えたら横転
  if(W.wg&&!NR&&!pl.noGust){ const th=abs+C.dayOff*24, gc=wx(W,"wg",km,th)*cd.gustK*(C.gustCal||1)*Math.abs(Math.sin(wx(W,"wd",km,th)*D2R-s.b)), rk=rollRisk(gc,v/3.6);
   if((FX? pl.fxGustSlow : C.gustSlow)&&pl.stormLead>0&&rk>=ROLL_HIST*0.8&&rollRisk(gc,25/3.6)<ROLL_HIST*0.8){ let lo=25,hi=v; for(let k=0;k<12;k++){ const m=(lo+hi)/2; if(rollRisk(gc,m/3.6)<ROLL_HIST*0.8) lo=m; else hi=m; } gCap=lo; gCapI=i; continue; }   /* 止まる代わりに警告を下回る速度まで落とす (選んだときだけ。決まった速度でなぞるときは pl.fxGustSlow) */
   if(pl.stormLead>0&&rk>=ROLL_HIST*0.8&&(!FX||pl.fxGustStop)){ const t1=Math.floor(abs)+1; charge(abs,t1,false); stormStop+=t1-abs; abs=t1; nextPlan=0; continue; }
   if(rk>=ROLL_HIST){ why="突風で横転・コースアウト"; break; } }
  const dtT=dt*KT();   /* 加減速・減速の手前などで実際にかかる時間 (エンジンとの合わせ込み)。その間も発電する */
  put(pNow*dtT-pD*dt,pNow*dtT,pD*dt,dtT,abs,1); energyUse+=pD*dt; energySun+=pNow*dtT; if(DE){ const q=de(abs); q.mv+=pNow*dtT; q.load+=pD*dt; }
  if(soc<minSoc) minSoc=soc;
  if(soc<=0){ why="電池切れ"; break; }
  abs+=dtT; km+=s.len; moving+=dtT; i++;
  if(trace) tr.push([+km.toFixed(1),+abs.toFixed(3),+(soc*100).toFixed(1),Math.round(v),Math.round(pNow),Math.round(pD)]);
  // ルール: Katherine に Day1 の日没まで、CS の締め切り
  if(!dcDone&&km>=C.dc){ dcDone=true; if(PH()<2) charge(abs,abs+C.dcMin/60,true); else charge(abs,abs+C.dcMin/60,false,cd.auxW); abs+=C.dcMin/60; }
  while(csI<C.cs.length&&km>=C.cs[csI].km){ const c=C.cs[csI]; if(!NR&&abs>c.close){ why="CS の締め切りに遅れた"; missMin=(abs-c.close)*60; missAt=csI; break; }
   if(!NR&&csI===0&&abs>sunset(s.lat,s.lon,C.doy0)){ why="Day1 の日没までに Katherine に着けない"; missMin=(abs-sunset(s.lat,s.lon,C.doy0))*60; missAt=0; break; }
   const stay=0.5+(cd.csWait+(pl.csExtraArr? (pl.csExtraArr[csI]||0) : pl.csExtra))/60+(C.csPre&&!C.csFlat? C.csPre : 0), dEnd=Math.floor(abs/24)*24+((pl.endH&&pl.endH[Math.floor(abs/24)+1])||17);   /* 17 時に CS の計時は止まり、残りは翌朝 8 時から */
   if(abs+stay>dEnd){ const pre=Math.max(0,dEnd-abs); if(pre>0) csCharge(abs,dEnd,false); abs=Math.max(abs,dEnd); csRem=stay-pre; } else { csCharge(abs,abs+stay,true); abs+=stay; } csI++; }   /* C.csFlat: CS では傾けられない (平置きのまま) */
  if(why) break; }
 const ok=!why&&km>=C.total-1e-6&&abs<=5*24+((pl.endH&&pl.endH[6])||17)+1e-6; if(!ok&&!why) why="Day6 17 時までにゴールできない";
 LG.socEnd=soc; LG.Wh=Wh; LG.resid=(soc-LG.soc0)*Wh-(LG.batIn-LG.spill);
 return {E:LG,ok,why,fin:ok?abs:NaN,km,minSoc,dayKm,avgV:moving>0?km/moving:0,eUse:energyUse/1000,eSun:energySun/1000,stormStop,missMin,missAt,trace:tr,dayE:DE}; }
/* 条件・方針の乱数 (傾向タブで決めた範囲から) */
function sampleCond(r,R,years){ const u=(k)=>{ const x=R[k]; return x.fix!=null? x.fix : x.min+(x.max-x.min)*r(); };
 const year=years[Math.floor(r()*years.length)], fcLv=u("fcErr"), daySd=u("daySd");
 const dayK=[...Array(7)].map(()=>Math.max(0.5,1+gauss(r)*daySd));
 /* 予報は毎朝出し直す。ずれの大きさは何日先かで変わる: 当日 0.75 倍、1 日先 0.88 倍、2 日先 1.01 倍、… 5 日先 1.4 倍 (fcLv は 2 日先の大きさ)。
  NOAA GFS の過去の予報 2021〜2025 年の 8/22〜9/1 (analysis/fc_err_gfs.py): 500 km 平均の日射のずれ 当日 7.7 %・2 日先 11.4 %・5 日先 13.4 % → 直線 0.080 + 0.014 L */
 const leadK=(l)=>0.75+0.13*l, fcM=[...Array(7)].map((_,c)=>dayK.map((k,d)=> d<c? k : Math.max(0.5,k*(1+gauss(r)*fcLv*leadK(d-c))))), fcDayK=fcM[0];
 const late=u("late"), stP=u("stormP"); let storm=null; if(r()<stP){ const d=3+Math.floor(r()*4); storm={start:(d-1)*24+12+r()*4.5,dur:0.4+r()*0.3,max:u("stormMax")}; }
 const Wh=C.Wh*u("batK"), gustK=R.gustK? u("gustK") : 1;
 /* トラブルでの停車 (C.trouble、選んだときだけ): 日ごとに確率 p で 1 回、走行中の 8:30〜16:30 のどこかで、mins から選んだ長さだけ止まる。
  条件ごとに乱数の種が別で、ここは最後に引くので、ほかの条件の値は入れる・入れないで変わらない (同じ条件の並びで比べられる) */
 let trb=[]; { const T=C.trouble||{p:0,mins:[0]}, q=r;   /* 入れないときも同じ数だけ引く: 運用のロスの値が、トラブルを入れる・入れないで変わらない */
  for(let d=0;d<6;d++) if(q()<T.p) { const t={start:d*24+8.5+q()*8,dur:T.mins[Math.floor(q()*T.mins.length)]/60}; if(C.trouble) trb.push(t); } }
 /* 運用のロス (C.opsLoss、選んだときだけ): 町の信号・交通・ドライバー交代などの停車・徐行。日ごとに mins から 1 つ選び、n 回に分けて 8:30〜16:30 のどこかで止まる */
 { const O=C.opsLoss||{mins:[0],n:1}, q=r; for(let d=0;d<6;d++){ const m=O.mins[Math.floor(q()*O.mins.length)]/60/O.n; for(let j=0;j<O.n;j++){ const t={start:d*24+8.5+q()*8,dur:m}; if(C.opsLoss&&m>0) trb.push(t); } } }
 trb.sort((x,y)=>x.start-y.start); if(!trb.length) trb=null;
 return {trb,year,daySd,fcLv,dayK,fcDayK,fcM,late,stormP:stP,storm,stormMax:storm?storm.max:0,solarK:u("solarK"),windK:u("windK"),tOff:u("tOff"),effK:u("effK"),lossK:u("lossK"),cdaK:u("cdaK"),batK:Wh/C.Wh,Wh,auxD:u("auxD"),auxW:C.auxW+u("auxD"),gustK,grid:Math.round(u("grid")),csWait:u("csWait")}; }
/* 結果の 1 行: [方針, 完走, ゴール, 電池の最低, km, 平均速度, 使った電力量, 発電量, 理由, ...条件] */
function row(out,o,pi,res,cd,w){ if(w>=28){ out[o+26]=res.missMin||0; out[o+27]=res.missAt!=null?res.missAt:-2; } out[o]=pi; out[o+1]=res.ok?1:0; out[o+2]=res.ok?res.fin:NaN; out[o+3]=res.minSoc; out[o+4]=res.km; out[o+5]=res.avgV; out[o+6]=res.eUse; out[o+7]=res.eSun; out[o+8]=WHY.indexOf(res.why);
 let q=9; for(const k of CKEYS) out[o+(q++)]= k==="year"? cd.year : k==="storm"? (cd.storm?1:0) : cd[k]; }
self.onmessage=(e)=>{ const m=e.data;
 if(m.t==="ctx"){ C=m.ctx; const S=C.seg; C.segAt=(km)=>{ let lo=0,hi=S.length-1; while(hi-lo>1){ const md=(lo+hi)>>1; if(S[md].k0<=km) lo=md; else hi=md; } return S[lo]; }; C.segN=S.length;
  C.locKm=C.loc.map(l=>l[0]); C.locKmW=C.locW? C.locW.map(l=>l[0]) : null; self.postMessage({t:"ready"}); return; }
 if(m.t==="years"){ for(const y in m.years) C.years[y]=m.years[y]; self.postMessage({t:"yearsOk"}); return; }
 if(m.t==="job"){   // 一括: 方針 m.pols[i] × 条件 (種 m.seed から)
  const out=new Float32Array(m.n*m.width); const r=rnd(m.seed);
  let lastCi=-1, cd=null;   // 同じ条件 (方針だけ違う) が続くので条件と発電の覚えを使い回す
  for(let j=0;j<m.n;j++){ const idx=m.i0+j, pi=idx%m.pols.length, ci=Math.floor(idx/m.pols.length), pl=m.pols[pi];
   if(ci!==lastCi){ cd=sampleCond(rnd((m.condSeed+ci*7919)>>>0),m.R,m.years); lastCi=ci; }
   const res=run(cd,pl,false), o=j*m.width;
   row(out,o,pi,res,cd,m.width); }
  self.postMessage({t:"done",i0:m.i0,n:m.n,buf:out},[out.buffer]); return; }
 if(m.t==="pairs"){   // 指定の (方針, 条件) の組だけ走らせる (二段階の探索)。条件の番号の順に並べてあると、条件と発電の覚えを使い回せる
  const P=m.pairs, n=P.length/2, out=new Float32Array(n*m.width); let lastCi=-1, cd=null;
  for(let j=0;j<n;j++){ const pi=P[j*2], ci=P[j*2+1], pl=m.pols[pi];
   if(ci!==lastCi){ cd=sampleCond(rnd((m.condSeed+ci*7919)>>>0),m.R,m.years); lastCi=ci; }
   const res=run(cd,pl,false), o=j*m.width;
   row(out,o,pi,res,cd,m.width); }
  self.postMessage({t:"done",id:m.id,n,buf:out},[out.buffer]); return; }
 if(m.t==="cal"){ C.cal=m.cal; self.postMessage({t:"cal",id:m.id}); return; }   // 合わせ込みの倍率だけ入れ替える
 if(m.t==="probe"){   // 合わせ込み用: ゲームのエンジンが走った点 [km, 経過時間, 速度 km/h, 傾け (1/0)] で、速い計算の発電・消費 [W] を求める
  const P=m.pts, n=P.length/4, out=new Float32Array(n*3), cd=m.cond, W=C.years[cd.year], cal0=C.cal; if(!m.useCal) C.cal=null; cd._c=new Map(); cd._a=new Map();   /* エンジンとの合わせ込みは補正なしの値で、実車との比較は補正入りで */
  for(let j=0;j<n;j++){ const km=P[j*4], abs=P[j*4+1], v=P[j*4+2], tl=P[j*4+3]>0.5, s=C.segAt(km);
   out[j*3]=solar(cd,W,km,abs,tl,false); { const th=abs+C.dayOff*24; out[j*3+2]= W.wg? rollRisk(wx(W,"wg",km,th)*(cd.gustK||1)*(C.gustCal||1)*Math.abs(Math.sin(wx(W,"wd",km,th)*D2R-s.b)),v/3.6) : 0; }   /* その年の突風での横転の危険度 */
   if(v>1){ out[j*3+1]=(pDrive(v,s.g)*cd.lossK+airExtra(cd,W,km,abs,s,v)+cd.auxD)*KL(km); } else out[j*3+1]=NaN; }
  C.cal=cal0; self.postMessage({t:"probe",id:m.id,buf:out},[out.buffer]); return; }
 if(m.t==="trace"){ const cr=rnd(m.condSeed), cd=m.cond||sampleCond(cr,m.R,m.years); const res=run(cd,m.pol,true); delete cd._c; delete cd._a; self.postMessage({t:"trace",id:m.id,res,cond:cd}); return; }
 if(m.t==="dp"){ self.postMessage(Object.assign({t:"dp",id:m.id},dpSolve(m.cd,m.base,m.o,m.start,(j,J)=>self.postMessage({t:"dpProg",id:m.id,j,J})))); return; }   // MPC の解き直し (分析画面の MPC タブ)
};
/* 動的計画法で、途中の状態 start (区切り j0) から先の速度配分と CS での追加充電を決める (analysis/strat-f.js の solve と同じ。種・二段階なし)
 o: {block, k, speeds, extra, floor, j0, far}。far: 完走できないとき、いちばん遠くまで行ける配分を返す (ok:false, far:true)。戻り値: 計画 (区切りごとの速度・追加充電・ゴール時刻) と、その計画で走った見込みの記録 */
function dpSolve(cd,base,o,start,prog){
 const B=o.block, J=Math.ceil((C.total-1e-6)/B), j0=o.j0||0, SP={}, sp=(v)=>SP[v]||(SP[v]=new Array(J+2).fill(v));
 const csIn=(j)=>C.cs.findIndex(c=>c.km>j*B+1e-9&&c.km<=(j+1)*B+1e-9);
 let labels=[{st:start||null,prev:null}], fin=[], far={km:0};
 for(let j=j0;j<J;j++){ const uk=(j+1)*B>=C.total-1e-6? null : (j+1)*B, ci=csIn(j), xs=ci>=0? o.extra : [0], next=[];
  for(const L of labels) for(const v of o.speeds) for(const x of xs){ const ex=ci>=0? Object.assign([],{[ci]:x}) : [];
   const r=run(cd,Object.assign({},base,{sp:sp(v),spStep:B,csExtraArr:ex,start:L.st,untilKm:uk}),false), node={prev:L,v,x,ci};
   if(uk!=null){ if(!r.part){ if(r.km>far.km) far={km:r.km,why:r.why,node}; continue; } if(r.minSoc<o.floor) continue; node.st=r.state; next.push(node); }
   else if(r.ok&&r.minSoc>=o.floor){ node.fin=r.fin; fin.push(node); } else if(r.km>far.km) far={km:r.km,why:r.why,node}; }
  if(prog) prog(j-j0+1,J-j0);
  if(uk==null) break;
  next.sort((a,b)=>a.st.abs-b.st.abs||b.st.soc-a.st.soc); const front=[]; let bs=-1; for(const n of next) if(n.st.soc>bs+1e-6){ front.push(n); bs=n.st.soc; }
  labels= front.length<=o.k? front : [...Array(o.k)].map((_,q)=>front[Math.round(q*(front.length-1)/(o.k-1))]);
  if(!labels.length) break; }
 fin.sort((a,b)=>a.fin-b.fin); const best=fin[0]||far.node; if(!best) return {ok:false,km:far.km,why:far.why};   /* 完走が無ければ、いちばん遠くまで行けた配分 (o.far のときだけ返す) */
 if(!fin[0]&&!o.far) return {ok:false,km:far.km,why:far.why};
 const v=[], x={}; for(let p=best;p&&p.prev;p=p.prev){ v.unshift(p.v); if(p.ci>=0) x[p.ci]=p.x; }
 while(j0+v.length<J) v.push(v[v.length-1]);
 const spF=[...Array(j0).fill(v[0]),...v,v[v.length-1]], arr=[]; for(const k in x) arr[k]=x[k];
 const r=run(cd,Object.assign({},base,{sp:spF,spStep:B,csExtraArr:arr,start:start||null}),true), pred=(r.trace||[]).map(p=>[p[0],p[1],p[2],p[3]]);
 return fin[0]? {ok:true,fin:best.fin,sp:v,extra:x,pred} : {ok:false,far:true,km:far.km,why:far.why,sp:v,extra:x,pred}; }
const WHY=["","電池切れ","Day6 17 時までにゴールできない","突風で横転・コースアウト","Day1 の日没までに Katherine に着けない","CS の締め切りに遅れた","天気のデータなし"];
const CKEYS=["year","solarK","daySd","late","fcLv","storm","stormMax","windK","tOff","effK","lossK","cdaK","batK","auxD","grid","csWait","gustK"];
