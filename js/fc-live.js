"use strict";
/* ============ 本番の予報 (MPC の計画用): Open-Meteo から GFS・ECMWF の予報を取り、速い計算の天気データの形にする ============
 取るもの: ルート上 100 km ごとの地点の 1 時間ごとの 直達日射 (法線面)・散乱日射・気温・風速・風向 (10 m)・突風 (10 m)。時刻はダーウィンの時刻 (ACST)
  Open-Meteo の日射は「その前の 1 時間の平均」で、天気データ (js/data/weather-hist-fine.bin) と同じ
 まとめ方: 予報の平均 (取れた予報だけ。風向は向きの成分で平均)。BoM ACCESS-G は Open-Meteo から値が返らないことがある (そのときは使わない)
 かたよりの補正 (GFS だけ): 2021〜2025 年の大会期間の GFS とひまわりの実績の比 (analysis/fc_err_gfs.py --detail) を、地域・何日先かで割り戻す
  ln(予報/実際) の平均: 北 (〜1000 km) +0.037・+0.031・+0.032、中央 (〜2200 km) −0.018・−0.026・−0.030、南 −0.029・−0.057・−0.045 (当日・2 日先・5 日先)
  平均の補正は数 % で、誤差の大半は日ごとのばらつき (8〜23 %) のまま
 天気データの形: 1 日目の 2 日前の 0 時から 264 時間 (傾向の計算の dayOff = 2)。予報が無い時間は前後の日の同じ時刻で埋める
 保存: 取った予報はこの端末 (IndexedDB) に置き、通信が切れても最後の予報で計画できる。3 時間ごとに取り直す (計画に使っているとき) */
const FcLive={
 URL:"https://api.open-meteo.com/v1/forecast", MODELS:["gfs_seamless","ecmwf_ifs025","bom_access_global"],
 VARS:{dni:"direct_normal_irradiance",dhi:"diffuse_radiation",t:"temperature_2m",ws:"wind_speed_10m",wd:"wind_direction_10m",wg:"wind_gusts_10m"},
 STEP_KM:100, DAY_OFF:2, HOURS:264, REFRESH_H:3,
 BIAS:{lead:[0,2,5],N:[0.037,0.031,0.032],C:[-0.018,-0.026,-0.030],S:[-0.029,-0.057,-0.045]},
 raw:null, grid:null, gridOf:null, busy:false, err:null,
 /* 設定 (この端末に覚える): use = MPC の計画にこの予報を使う、day1 = 大会 1 日目 (YYYY-MM-DD) */
 cfg(){ if(!this._c){ try{ this._c=JSON.parse(localStorage.getItem("bwsc_fclive")||"null"); }catch(e){} if(!this._c) this._c={use:false,day1:""}; } return this._c; },
 set(k,v){ this.cfg()[k]=v; try{ localStorage.setItem("bwsc_fclive",JSON.stringify(this._c)); }catch(e){} this.ui(); if(typeof MpcLive!=="undefined") MpcLive.reset(); },
 on(){ const c=this.cfg(); return !!(c.use&&this.raw&&this.raw.day1===c.day1); },
 /* ダーウィンの今日 (YYYY-MM-DD) と日付の足し算 */
 today(){ return new Date(Date.now()+9.5*3600e3).toISOString().slice(0,10); },
 addDays(d,n){ const t=new Date(d+"T00:00:00Z"); t.setUTCDate(t.getUTCDate()+n); return t.toISOString().slice(0,10); },
 dayDiff(a,b){ return Math.round((Date.parse(b+"T00:00:00Z")-Date.parse(a+"T00:00:00Z"))/864e5); },
 doy(d){ return this.dayDiff(d.slice(0,4)+"-01-01",d)+1; },
 points(){ const o=[]; for(let k=0;k<TOTAL_KM;k+=this.STEP_KM){ const p=profileAt(k); o.push([k,+p.lat.toFixed(4),+p.lon.toFixed(4)]); } const p=profileAt(TOTAL_KM); o.push([TOTAL_KM,+p.lat.toFixed(4),+p.lon.toFixed(4)]); return o; },
 /* 予報を取る (1 回の問い合わせで全地点・全予報) */
 async fetch(){ const c=this.cfg(); if(!/^\d{4}-\d{2}-\d{2}$/.test(c.day1||"")) throw new Error("大会 1 日目の日付を入れてください");
  if(this.busy) return; this.busy=true; this.err=null; this.ui();
  try{ const pts=this.points(), g0=this.addDays(c.day1,-this.DAY_OFF), td=this.today(), end0=this.addDays(g0,Math.ceil(this.HOURS/24)-1), end=this.dayDiff(end0,this.addDays(td,15))<0? this.addDays(td,15) : end0;
   if(this.dayDiff(g0,end)<0) throw new Error("予報の範囲外です (16 日先まで)");
   const start=this.dayDiff(g0,this.addDays(td,-90))>0? this.addDays(td,-90) : g0;
   const q=new URLSearchParams({latitude:pts.map(p=>p[1]).join(","),longitude:pts.map(p=>p[2]).join(","),hourly:Object.values(this.VARS).join(","),models:this.MODELS.join(","),
    timezone:"Australia/Darwin",wind_speed_unit:"ms",start_date:start,end_date:end});
   const r=await fetch(this.URL+"?"+q); if(!r.ok) throw new Error(`予報を取れません (${r.status})`);
   let j=await r.json(); if(!Array.isArray(j)) j=[j]; if(j.length!==pts.length) throw new Error("予報の地点の数が合いません");
   const res=j.map(x=>{ const h=x.hourly||{}, o={time:h.time||[]}; for(const m of this.MODELS) for(const k in this.VARS){ const a=h[this.VARS[k]+"_"+m]; if(a&&a.some(v=>v!=null)) (o[m]||(o[m]={}))[k]=a; } return o; });
   const models=this.MODELS.filter(m=>res[0][m]&&res[0][m].dni); if(!models.length) throw new Error("予報の値がありません");
   this.raw={t:Date.now(),iss:td,day1:c.day1,g0,pts,models,res}; this.grid=null; await this.save();
  }catch(e){ this.err=e.message||String(e); throw e; }
  finally{ this.busy=false; this.ui(); } },
 /* かたよりの倍率 (GFS の日射): km の地域、何日先か */
 biasK(km,lead){ const B=this.BIAS, a=km<1000? B.N : km<2200? B.C : B.S, L=B.lead, x=clamp(lead,0,5); let i=0; while(i<L.length-2&&x>L[i+1]) i++;
  return Math.exp(-(a[i]+(a[i+1]-a[i])*(x-L[i])/(L[i+1]-L[i]))); },
 /* 速い計算の天気データ (1 年分と同じ形) を作る。H: 天気データ (地点の並び loc・locW) */
 build(H){ const R=this.raw; if(!R) return null; if(this.grid&&this.gridOf===R) return this.grid;
  const N=this.HOURS, P=R.pts.length, iss=this.dayDiff(R.g0,R.iss);   /* iss: 予報を出した日 (天気データの何日目) */
  const ser={}; for(const k in this.VARS) ser[k]=[...Array(P)].map(()=>new Float64Array(N).fill(NaN));
  for(let p=0;p<P;p++){ const x=R.res[p], idx=x.time.map(t=>this.dayDiff(R.g0,t.slice(0,10))*24+(+t.slice(11,13)));
   for(let n=0;n<idx.length;n++){ const k=idx[n]; if(k<0||k>=N) continue; const lead=Math.floor(k/24)-iss;
    let s={dni:0,dhi:0,t:0,ws:0,wg:0}, c={dni:0,dhi:0,t:0,ws:0,wg:0}, u=0, v=0, cw=0;
    for(const m of R.models){ const M=x[m]; if(!M) continue; const kb=m==="gfs_seamless"? this.biasK(R.pts[p][0],lead) : 1;
     for(const q of ["dni","dhi","t","ws","wg"]){ const a=M[q]&&M[q][n]; if(a!=null){ s[q]+=(q==="dni"||q==="dhi")? a*kb : a; c[q]++; } }
     const ws=M.ws&&M.ws[n], wd=M.wd&&M.wd[n]; if(ws!=null&&wd!=null){ u+=ws*Math.sin(wd*Math.PI/180); v+=ws*Math.cos(wd*Math.PI/180); cw++; } }
    for(const q of ["dni","dhi","t","ws","wg"]) if(c[q]) ser[q][p][k]=s[q]/c[q];
    if(cw) ser.wd[p][k]=(Math.atan2(u,v)*180/Math.PI+360)%360; } }
  /* 予報の無い時間: 前の日 (無ければ後の日) の同じ時刻 */
  for(const k in ser) for(const a of ser[k]){ for(let h=24;h<N;h++) if(isNaN(a[h])&&!isNaN(a[h-24])) a[h]=a[h-24]; for(let h=N-25;h>=0;h--) if(isNaN(a[h])&&!isNaN(a[h+24])) a[h]=a[h+24]; for(let h=0;h<N;h++) if(isNaN(a[h])) a[h]=0; }
  /* 地点 (100 km ごと) → 天気データの地点 (日射は loc、ほかは locW) へ km で直線補間 */
  const km=R.pts.map(p=>p[0]), to=(L,a)=>L.map(l=>{ const x=l[0]; let i=0; while(i<P-2&&km[i+1]<x) i++; const w=clamp((x-km[i])/((km[i+1]-km[i])||1),0,1), o=new Float32Array(N);
   for(let h=0;h<N;h++) o[h]=a[i][h]*(1-w)+a[i+1][h]*w; return o; });
  const toWd=(L)=>L.map(l=>{ const x=l[0]; let i=0; while(i<P-2&&km[i+1]<x) i++; const w=clamp((x-km[i])/((km[i+1]-km[i])||1),0,1), o=new Float32Array(N);
   for(let h=0;h<N;h++){ const A=ser.wd[i][h]*Math.PI/180, B=ser.wd[i+1][h]*Math.PI/180, sa=ser.ws[i][h]*(1-w), sb=ser.ws[i+1][h]*w; o[h]=(Math.atan2(sa*Math.sin(A)+sb*Math.sin(B),sa*Math.cos(A)+sb*Math.cos(B))*180/Math.PI+360)%360; } return o; });
  const LW=H.locW||H.loc;
  this.grid={dni:to(H.loc,ser.dni),dhi:to(H.loc,ser.dhi),t:to(LW,ser.t),ws:to(LW,ser.ws),wd:toWd(LW),wg:to(LW,ser.wg),cc:LW.map(()=>new Float32Array(N))};
  this.gridOf=R; return this.grid; },
 /* この端末に保存 (IndexedDB) */
 db(){ if(this._db) return this._db; return this._db=new Promise(res=>{ try{ const q=indexedDB.open("bwsc-fc",1); q.onupgradeneeded=()=>q.result.createObjectStore("kv"); q.onsuccess=()=>res(q.result); q.onerror=()=>res(null); }catch(e){ res(null); } }); },
 async save(){ const d=await this.db(); if(!d) return; try{ d.transaction("kv","readwrite").objectStore("kv").put(this.raw,"last"); }catch(e){} },
 async load(){ if(this.raw) return this.raw; const d=await this.db(); if(!d) return null;
  return new Promise(res=>{ try{ const q=d.transaction("kv").objectStore("kv").get("last"); q.onsuccess=()=>{ if(q.result&&!this.raw) this.raw=q.result; this.ui(); res(this.raw); }; q.onerror=()=>res(null); }catch(e){ res(null); } }); },
 /* 計画に使っているときは 3 時間ごとに取り直す (失敗したら前の予報のまま。30 分あけて再挑戦) */
 auto(){ const c=this.cfg(); if(!c.use||this.busy||!navigator.onLine) return; const R=this.raw, now=Date.now();
  if(R&&R.day1===c.day1&&now-R.t<this.REFRESH_H*3600e3) return; if(now-(this._try||0)<30*60e3) return; this._try=now;
  this.fetch().catch(()=>{}); },
 fmtT(t){ const d=new Date(t); return `${d.getMonth()+1}/${d.getDate()} ${String(d.getHours()).padStart(2,"0")}:${String(d.getMinutes()).padStart(2,"0")}`; },
 NAME:{gfs_seamless:"GFS",ecmwf_ifs025:"ECMWF",bom_access_global:"ACCESS-G"},
 ui(){ const el=document.getElementById("fc-st"); if(!el) return; const c=this.cfg(), R=this.raw, d=document.getElementById("fc-day1"), u=document.getElementById("fc-use");
  if(d&&document.activeElement!==d) d.value=c.day1||""; if(u) u.checked=!!c.use;
  el.textContent= this.busy? "予報を取っています…" : this.err? "取れませんでした: "+this.err
   : R? `${this.fmtT(R.t)} に取得 (${R.models.map(m=>this.NAME[m]||m).join("・")}、1 日目 ${R.day1})${R.day1!==c.day1? "。1 日目が違うので取り直してください" : ""}` : "まだ取っていません"; },
 init(){ const d=document.getElementById("fc-day1"), u=document.getElementById("fc-use"), b=document.getElementById("fc-get");
  if(d) d.onchange=()=>this.set("day1",d.value); if(u) u.onchange=()=>this.set("use",u.checked);
  if(b) b.onclick=()=>this.fetch().then(()=>{ if(typeof MpcLive!=="undefined") MpcLive.reset(); }).catch(()=>{});
  this.load(); this.ui(); },
};
if(typeof document!=="undefined") FcLive.init();
