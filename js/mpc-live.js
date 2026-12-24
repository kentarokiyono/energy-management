"use strict";
/* ============ テレメトリの戦略 (MPC): 解析の MPC (analysis/strat-mpc.js) と同じ解き方で、監視画面へ推奨速度と見込みを送る ============
 ドライバー側で、監視画面がつながっている間だけ動く。速い計算 (js/trend-worker.js) の動的計画法を裏のスレッドで解く (画面は止めない)。
 解き方 (解析の最終版と同じ設定): 10 km の区切り・速度 50〜80 km/h (5 km/h 刻み)・90・100・CS の追加充電 0 / 15 / 30 分・状態 30・電池の下限 3 %
  計画の天気: 実際の天気の年 (RealWx の 2025 年) × その朝の予報の倍率 (Engine の fc.scale)。予報の時刻のずれ (fc.shift) は入れない
   本番の予報 (js/fc-live.js) を使う設定のとき: Open-Meteo の GFS・ECMWF の予報そのもの (倍率なし)。太陽の位置は大会 1 日目の日付で。予報を取り直したら決め直す
  計画で知らないもの: トラブル停車・運用のロス・暴風雨
 決め直し: 最初・朝の予報・250 km ごと・25 km ごと (Day6 12:00 からは 10 km ごと) に見込みと比べ、電池 3 % 以上か 15 分以上の遅れ
 計画が立たないとき: 電池の下限 0 で解き直し、それでも無理なら一番遠くまで行ける計画。走りでは電池が 3 % を切ったら発電と釣り合う速度まで落とす (見込みにも入れる)
 CS で止まっている間は解かない (残りの停車時間を計画に入れられないため)。
 ゲームのドライバーへの指示 (Strategy・Orders・無線) は変えない。監視画面に出す推奨と見込みだけ */
const MpcLive={
 YEAR:2025,   /* RealWx (js/data の WEATHER_2025) の年 */
 O:{block:10,k:30,speeds:[50,55,60,65,70,75,80,90,100],extra:[0,15,30],floor:0.03},
 EVERY:250, STEP:25, LATE_STEP:10, LATE_FROM:5*24+12, SOC_DEV:0.03, T_DEV:15,
 BASE:{vcap:100,floor:0.03,fcBias:1,lateBias:0,gradeKmh:5,cloudKmh:4,boostKmh:8,replanH:2,stormLead:20,csExtra:0,fxGustStop:true,fxGustSlow:true,socGuard:0.03},   /* 速度は計画でなぞる。stormLead > 0: 突風の警告では、警告を下回る速度 (25 km/h 以上) まで落として走り、それでも危ないときだけ次の正時まで止まる (解析の --gust-slow 1 と同じ) */
 w:null, ctx:null, ready:null, err:null, job:null, pend:null, plan:null, kmPlan:-1e9, kmChk:0, seq:0, year:null, fcT:null, why0:null,
 fc(){ return typeof FcLive!=="undefined"&&FcLive.on(); },
 on(){ const s=typeof Engine!=="undefined"&&Engine.st; return !!(s&&!s.scenario&&typeof Tele!=="undefined"&&Tele.conns.length&&(RealWx.on()||this.fc())&&!XT()); },
 init(){ if(this.ready) return this.ready;
  return this.ready=(async()=>{ await TrendLoad.load(); await Trend.loadHist(); const H=WEATHER_HIST, fc=this.fc(), ctx=Trend.ctx();
   let Y=this.YEAR, W=H.years[Y];
   if(fc){ W=FcLive.build(H); Y="fc"; ctx.doy0=FcLive.doy(FcLive.raw.day1); this.fcT=FcLive.raw.t; } else this.fcT=null;   /* 本番の予報: 太陽の位置は大会 1 日目の日付で */
   if(!W) throw new Error(`${Y} 年の天気がありません`);
   const w=new Worker("js/trend-worker.js?v="+TrendLoad.ver());
   await new Promise((res,rej)=>{ w.onmessage=(e)=>{ if(e.data.t==="ready") w.postMessage({t:"years",years:{[Y]:W}}); else if(e.data.t==="yearsOk") res(); }; w.onerror=(e)=>rej(new Error(e.message||"計算でエラー")); w.postMessage({t:"ctx",ctx}); });
   w.onmessage=(e)=>this.msg(e.data); w.onerror=(e)=>{ this.err=e.message||"計算でエラー"; this.job=null; };
   this.ctx=ctx; this.w=w; this.year=Y; })().catch(e=>{ this.err=e.message; this.ready=null; throw e; }); },
 /* 計画の天気を変えたとき (本番の予報の取り直し・使う / 使わないの切り替え): 計算をやり直し、次の確かめで決め直す */
 reset(why){ if(this.w) try{ this.w.terminate(); }catch(e){} this.w=null; this.ready=null; this.err=null; this.job=null; this.pend=null; this.plan=null; this.why0=why||"天気の切り替え"; },
 abs(s){ return (s.day-1)*24+s.hour; },
 /* 速い計算の途中の状態 (CS は通った数、Katherine のドライバー交代は通ったか) */
 state(s){ return {abs:this.abs(s),km:s.km,soc:clamp(s.soc,0,1),csI:RP_CS.filter(c=>s.passedCP.has(c.km)).length,dcDone:s.km>=RP_RULES.driverChange.km}; },
 /* 計画用の条件: 車両・天気の揺らぎなし。日射の倍率は、過ぎた日は実際 (1)、今日から先はその朝の予報 */
 cond(s,abs){ const d0=Math.floor(abs/24), fc=s.fc, dk=[...Array(7)].map((_,d)=> d<d0||!fc? 1 : fc.scale[Math.min(6,d)]);
  if(this.year==="fc") dk.fill(1);   /* 本番の予報: 予報そのものが天気データ */
  return {trb:null,year:this.year,daySd:0,fcLv:0,dayK:dk,fcDayK:dk.slice(),fcM:dk.map(()=>dk.slice()),late:0,stormP:0,storm:null,stormMax:0,solarK:1,windK:1,tOff:0,effK:1,lossK:1,cdaK:1,batK:1,Wh:this.ctx.Wh,auxD:0,auxW:this.ctx.auxW,gustK:1,grid:1,csWait:0}; },
 solve(s,why){ if(this.job){ this.pend=why; return; }
  const st=this.state(s), J={id:++this.seq,why,st,cd:this.cond(s,st.abs),j0:Math.floor((st.km+1e-6)/this.O.block),fcIss:s.fc&&s.fc.issue!=null? s.fc.issue : null,stage:0,t0:performance.now()};
  this.job=J; this.post(J,this.O.floor); },
 post(J,floor){ this.w.postMessage({t:"dp",id:J.id,cd:J.cd,base:this.BASE,o:{...this.O,floor,j0:J.j0,far:floor===0},start:J.st}); },
 msg(m){ const J=this.job; if(m.t!=="dp"||!J||m.id!==J.id) return;
  if(!m.ok&&J.stage===0&&this.O.floor>0){ J.stage=1; J.id=++this.seq; this.post(J,0); return; }   /* 下限 0 なら完走できるか。無理ならいちばん遠くまで行ける計画 */
  this.job=null;
  if(m.sp){ const pr=m.pred||[], cs=RP_CS[J.st.csI];
   let mn={soc:101,km:J.st.km}; for(const p of pr) if(p[2]<mn.soc) mn={soc:p[2],km:p[0]};
   this.plan={n:J.id,why:J.why,ok:!!m.ok,far:!!m.far,floor0:J.stage===1&&!!m.ok,fin:m.ok? m.fin : null,km:m.ok? null : m.km,sp:m.sp,j0:J.j0,pred:pr,st0:J.st,fcIss:J.fcIss,
    minSoc:mn.soc/100,minKm:mn.km,socCS:cs? (this.at(pr,cs.km)||[])[2] : null,sec:(performance.now()-J.t0)/1000};
   this.kmPlan=J.st.km; }
  else this.plan={n:J.id,why:J.why,none:true,st0:J.st,fcIss:J.fcIss,km:m.km};
  this.kmChk=(Math.floor(J.st.km/this.STEP)+1)*this.STEP;
  if(this.pend){ const w=this.pend; this.pend=null; if(this.on()&&!Engine.st.stopTimer) this.solve(Engine.st,w); } },
 /* 見込みの線 [km, 時刻, 電池 %, 速度] の km k の点 */
 at(pr,k){ if(!pr||!pr.length||k<pr[0][0]-1) return null; let lo=0, hi=pr.length-1; if(k>=pr[hi][0]) return pr[hi];
  while(hi-lo>1){ const m=(lo+hi)>>1; if(pr[m][0]<=k) lo=m; else hi=m; } const p=pr[lo], q=pr[hi], u=(k-p[0])/Math.max(1e-9,q[0]-p[0]);
  return [k,p[1]+(q[1]-p[1])*u,p[2]+(q[2]-p[2])*u,q[3]]; },
 /* 1 秒ごと (Tele.frame): 決め直しのきっかけを確かめる */
 tick(s){ if(typeof FcLive!=="undefined"&&Tele.conns.length) FcLive.auto();
  if(this.fcT!=null&&this.fc()&&FcLive.raw.t!==this.fcT) this.reset("予報の更新");   /* 本番の予報を取り直した */
  else if(this.w&&(this.year==="fc")!==this.fc()) this.reset();
  if(!this.on()) return; if(!this.w){ if(!this.err&&!this.ready) this.init().catch(()=>{}); return; }
  if(this.job||s.stopTimer>0) return;
  const P=this.plan, abs=this.abs(s);
  if(!P){ const w=this.why0||"受信開始"; this.why0=null; return this.solve(s,w); }
  if(this.year!=="fc"&&s.fc&&s.fc.issue!=null&&s.fc.issue!==P.fcIss) return this.solve(s,"朝の予報");
  if(P.none) return s.km-P.st0.km>=this.STEP? this.solve(s,"計画なし") : undefined;
  if(s.km-this.kmPlan>=this.EVERY-1e-6) return this.solve(s,"定期");
  if(s.km<this.kmChk) return;
  const S=abs>=this.LATE_FROM? Math.min(this.STEP,this.LATE_STEP) : this.STEP; this.kmChk=(Math.floor(s.km/S)+1)*S;
  const p=this.at(P.pred,s.km); if(!p) return this.solve(s,"見込みでは止まる");
  const dS=s.soc*100-p[2], dT=Math.floor(abs/24)===Math.floor(p[1]/24)? (abs-p[1])*60 : 0;   /* 夜をまたぐと時刻は比べられない */
  if(Math.abs(dS)>=this.SOC_DEV*100) return this.solve(s,`電池のずれ ${dS>0?"+":""}${dS.toFixed(1)} %`);
  if(dT>=this.T_DEV) return this.solve(s,`遅れ ${Math.round(dT)} 分`); },
 /* 今の区切りの推奨速度 [km/h] (計画が無ければ null) */
 speed(km){ const P=this.plan; if(!P||!P.sp) return null; const j=Math.floor((km+1e-6)/this.O.block)-P.j0; return P.sp[clamp(j,0,P.sp.length-1)]; },
 /* 監視画面へ送る計画 (Tele.forecast の plan と同じ形 + MPC の印) */
 out(s){ const P=this.plan; if(!P||!this.on()) return null; const nx=RP_CS.find(c=>!s.passedCP.has(c.km)&&c.km>s.km-0.2);
  if(P.none) return {plan:{src:"mpc",n:P.n,why:P.why,ok:false,none:true,v:null,fin:null,minSoc:null,minKm:P.km,cs:nx?{n:nx.n,name:nx.name,km:nx.km}:null},trace:null};
  return {plan:{src:"mpc",n:P.n,why:P.why,ok:P.ok,far:P.far,floor0:P.floor0,v:this.speed(s.km),fin:P.fin,reach:P.km,minSoc:P.minSoc,minKm:P.minKm,socCS:P.socCS!=null? P.socCS/100 : null,cs:nx?{n:nx.n,name:nx.name,km:nx.km}:null,sec:+P.sec.toFixed(0)},
   trace:P.pred.filter((x,i)=>i%2===0||i===P.pred.length-1).map(x=>[x[0],x[2],x[3],+x[1].toFixed(3)])}; },   /* [km, 電池 %, 速度, 時刻 h] */
};
