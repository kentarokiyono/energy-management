"use strict";
/* ============ 監督が状況を起こす (テレメトリの監視画面の「監督」の役割から) ============
 監督の端末から {t:"ev",k,o} が届くと、ここで出来事を起こす。エネマネ班 (監視の他の役割) と無線には知らせない
 (計測の値やドライバーの報告から気づく練習)。走行ログにだけ残す。
 k: solar / accel / aux / telemetry (故障) / volt (電圧異常 o.dv [V]、+ = 上振れ) / fix (直す)
    leak (パンク: 30〜120 秒後に効く・音なし) / burst (バースト: すぐ)
    squall / cloud (o.in = 何分後、o.dur = 何分間) / gust (数秒の強い風 o.ms) / cross (横風 o.ms・o.side = 1 右から / -1 左から・o.min 分間)
    animal / rtFront / rtBack / slowCar */
const Director={
 abs(){ const s=Engine.st; return (s.day-1)*24+s.hour; },
 note(msg){ if(typeof RunLog!=="undefined") RunLog.note(`[監督] ${msg}`); },
 fire(k,o){
  const s=Engine.st, V=View; if(!s||P.mode!=="race") return; o=o||{};
  const num=(x,lo,hi,d)=>{ const v=+x; return Number.isFinite(v)? clamp(v,lo,hi) : d; };
  switch(k){
   case "solar": case "accel": case "aux": case "telemetry":
    s.fault={type:k}; Snd.alarm(); this.note(`故障 (${k})`); break;   // 今のランダム故障と同じ影響 (警報音だけ。文字は出さない)
   case "volt": { const dv=num(o.dv,-30,30,8); s.vFault={dv}; this.note(`電圧異常 ${dv>0?"+":""}${dv} V`); break; }
   case "fix": s.fault=null; s.faultAnnounced=false; s.vFault=null; this.note("故障を直した"); break;
   case "leak": { const w=Math.floor(Math.random()*(typeof Tire!=="undefined"? Tire.params().wh.length : 3)), t=30+Math.random()*90;
    clearTimeout(this._lk); this._lk=setTimeout(()=>{ const es=Engine.st; if(es&&!es.burst){ es.burst=true; es.burstWheel=w; } },t*1000); this.note(`パンク (${t.toFixed(0)} 秒後)`); break; }
   case "burst": if(!s.burst){ s.burst=true; s.burstWheel=Math.floor(Math.random()*(typeof Tire!=="undefined"? Tire.params().wh.length : 3)); Snd.bang(); } this.note("バースト"); break;
   case "squall": case "cloud": { const a=this.abs()+num(o.in,0,600,5)/60, d=num(o.dur,1,600,20)/60;
    (s.dirWx||(s.dirWx=[])).push({start:a,dur:d,type:k,factor:k==="squall"?0.08:0.3}); this.note(`${k==="squall"?"スコール":"曇り"} ${num(o.in,0,600,5)} 分後から ${num(o.dur,1,600,20)} 分`); break; }
   case "gust": { const a=this.abs(); s.dirWind={ms:num(o.ms,3,40,15),rel:Math.random()<0.5?1:-1,t0:a,until:a+5/3600,gust:true}; this.note("突風"); break; }
   case "cross": { const a=this.abs(), side=o.side===-1?-1:1; s.dirWind={ms:num(o.ms,1,30,12),rel:side,t0:a,until:a+num(o.min,1,180,10)/60}; this.note(`横風 ${s.dirWind.ms} m/s`); break; }
   case "animal": if(typeof Wildlife!=="undefined") Wildlife.spawn(V,s,Math.random()<0.75?"kangaroo":"emu",{s:V.s+60+Math.random()*40}); this.note("動物の飛び出し"); break;
   case "rtFront": { const t=V.mkRoadTrain(); V.scene.add(t); V.roadTrains.push({mesh:t,sVis:V.s+900,warned:true,ev:true}); this.note("対向のロードトレイン"); break; }
   case "rtBack": if(typeof Traffic!=="undefined"){ const t=Traffic.spawn(V,s,"rt",V.s-230,s.v+1,Traffic.HOME); if(t){ t.f=1; t.cap=96/3.6; } } this.note("後ろからロードトレイン"); break;
   case "slowCar": if(typeof Traffic!=="undefined"){ const t=Traffic.spawn(V,s,"sedan",V.s+150,50/3.6,Traffic.HOME); if(t) t.cap=50/3.6; } this.note("前に遅い車"); break;
   default: return;
  }
 },
};
