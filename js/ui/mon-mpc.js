"use strict";
/* ============ 監視画面: 戦略の思考状況 (MPC) ============
 ドライバー側は、監視がつながっている間、解析の MPC と同じ解き方で計画を決め直す (js/mpc-live.js)。その計画には決め直しの番号と理由が付いてくる。
 MPC の計画が無いとき (計算の準備中・天気が実データでない・計画が立たない) は、ゲームの戦略 (js/strategy.js、20 秒ごとに作り直し) の見込みを受け、以下で決め直しを見分ける。
 監視画面は 30 秒ごとに届く見込み (推奨速度・ゴール見込み・電池の見込みの線) を受け、変わったところを「決め直し」として記録する。
 ・決め直しのきっかけ: 受信開始・朝の予報の出し直し・推奨速度の変化 (2 km/h 以上)・ゴール見込みの変化 (10 分以上)・
   計画が立つ / 立たない・前の見込みからのずれ (電池 3 % 以上、時刻 15 分以上の遅れ)
 ・表示: 今の状態、電池と時刻の見込みとのずれ、決め直しの理由、電池の実際と各時点の見込み、判断の記録
 エクストリーム (見込みが届かない) では隠す */
const MonMPC={
 dec:[], cur:null, SOC_DEV:3, T_DEV:15,
 html(){ return `<section class="card" id="mon-mpc"><div class="ch">${ic("activity")}戦略の思考状況<span class="dim" id="mm-n" style="margin-left:auto"></span></div>
  <div class="mm"><div class="mm-l"><div class="mm-st"><i id="mm-dot"></i><span id="mm-stt">見込みを待っています…</span></div>
   <dl class="mm-kv"><dt>電池 実際 / 見込み</dt><dd id="mm-s">―</dd><dt>時刻のずれ (見込みより)</dt><dd id="mm-dt">―</dd><dt>推奨 (平地)</dt><dd id="mm-v">―</dd><dt>ゴール見込み</dt><dd id="mm-fin">―</dd><dt>いちばん減る所</dt><dd id="mm-min">―</dd></dl>
   <div class="mm-why" id="mm-why">―</div></div>
   <div class="mm-r"><div class="mm-fig" id="mm-fig"></div><div class="mm-lg"><span><i style="background:#f5b51c"></i>電池 実際</span><span><i style="background:#22d3ee"></i>今の見込み</span><span><i style="background:#22d3ee;opacity:.3"></i>前の見込み</span><span><i class="d"></i>決め直し</span></div></div></div>
  <div class="mm-tbw"><table class="mm-tb"><thead><tr><th>時刻</th><th>km</th><th>きっかけ</th><th>電池</th><th>推奨</th><th>ゴール見込み</th></tr></thead><tbody id="mm-log"></tbody></table></div></section>`; },
 fmt(a){ if(a==null||!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.floor((h%1)*60+1e-6)%60).padStart(2,"0")}`; },
 /* 見込みの線の km k の点 [km, 電池 %, 速度, 時刻] */
 at(tr,k){ if(!tr||!tr.length||k<tr[0][0]-0.5) return null; let lo=0, hi=tr.length-1; if(k>=tr[hi][0]) return tr[hi];
  while(hi-lo>1){ const m=(lo+hi)>>1; if(tr[m][0]<=k) lo=m; else hi=m; } const p=tr[lo], q=tr[hi], u=(k-p[0])/Math.max(1e-9,q[0]-p[0]); return [k,p[1]+(q[1]-p[1])*u,p[2],p[3]!=null&&q[3]!=null? p[3]+(q[3]-p[3])*u : null]; },
 dev(s){ const L=this.dec[this.dec.length-1]; if(!L||!s) return null; const p=this.at(L.pred,s.km); if(!p) return null; const same=p[3]!=null&&Math.floor(s.abs/24)===Math.floor(p[3]/24);   // 夜をまたぐと時刻は比べられない (止まった地点が違う)
  return {dS:s.soc-p[1],dT:same? (s.abs-p[3])*60 : null,p}; },
 /* 見込みが届いた */
 onFc(d,s){ const p=d&&d.plan; if(!p||!s) return;
  const pred=Array.isArray(d.trace)? d.trace : null, e={abs:s.abs,km:s.km,soc:s.soc,v:p.v,ok:!!p.ok,fin:p.fin,minSoc:p.minSoc,minKm:p.minKm,iss:d.iss,pred,mpc:p.src==="mpc",n:p.n,far:!!p.far,none:!!p.none,reach:p.reach,sec:p.sec};
  const L=this.dec[this.dec.length-1], dv=this.dev(s), why=[];
  if(e.mpc){ if(!L||L.n!==e.n) why.push(p.why||"決め直し"); }   /* MPC (js/mpc-live.js): ドライバー側が解き直したときだけ。理由もドライバー側が決める */
  else if(!L) why.push("受信開始");
  else { if(e.iss!=null&&L.iss!=null&&e.iss!==L.iss) why.push("朝の予報");
   if(e.ok!==L.ok) why.push(e.ok? "計画が立った" : "完走できない見込み");
   if(Number.isFinite(e.v)&&Number.isFinite(L.v)&&Math.abs(e.v-L.v)>=2) why.push(`推奨 ${L.v}→${e.v} km/h`);
   if(Number.isFinite(e.fin)&&Number.isFinite(L.fin)&&Math.abs(e.fin-L.fin)*60>=10){ const m=Math.round((e.fin-L.fin)*60); why.push(`ゴール見込み ${m>0?"+":""}${m} 分`); }
   if(dv&&Math.abs(dv.dS)>=this.SOC_DEV) why.unshift(`電池のずれ ${dv.dS>0?"+":""}${dv.dS.toFixed(1)} %`);
   else if(dv&&dv.dT!=null&&dv.dT>=this.T_DEV) why.unshift(`遅れ ${Math.round(dv.dT)} 分`); }
  this.cur=e;
  if(why.length){ e.why=why.join("・"); this.dec.push(e); if(this.dec.length>300) this.dec.splice(1,1); }
  this.draw(s); },
 draw(s){ const el=document.getElementById("mon-mpc"); if(!el||!this.cur) return; const $=(id)=>document.getElementById(id), c=this.cur, L=this.dec[this.dec.length-1], f=(x,d)=>Number.isFinite(x)? x.toFixed(d) : "―";
  $("mm-dot").style.background= c.ok? "#5cb85c" : "#f0812a";
  $("mm-stt").textContent= !c.mpc? (c.ok? "計画どおり (推奨で完走の見込み)" : "電池が足りない見込み (最低速度でも)")
   : c.ok? "MPC: 完走の計画どおり" : c.far? `MPC: 完走の計画なし。いちばん遠くまで行く計画 (${f(c.reach,0)} km)` : "MPC: 計画が立たない (ゲームの戦略で表示)";
  const dv=this.dev(s);
  $("mm-s").textContent= dv? `${f(s.soc,1)} / ${f(dv.p[1],1)} %` : "―"; $("mm-s").className= dv&&Math.abs(dv.dS)>=this.SOC_DEV? "bad" : "";
  $("mm-dt").textContent= dv&&dv.dT!=null? `${Math.round(dv.dT)} 分` : "―"; $("mm-dt").className= dv&&dv.dT>=this.T_DEV? "bad" : "";
  $("mm-v").textContent=`${f(c.v,0)} km/h`; $("mm-fin").textContent=this.fmt(c.fin);
  $("mm-min").textContent= Number.isFinite(c.minSoc)? `${f(c.minKm,0)} km 付近 ${f(c.minSoc*100,0)} %` : "―";
  const w=$("mm-why"), t=`${this.fmt(L.abs)} ${f(L.km,0)} km で決め直し: ${L.why}。${L.ok? `推奨 ${L.v} km/h、ゴール見込み ${this.fmt(L.fin)}。` : L.far? `推奨 ${L.v} km/h、${f(L.reach,0)} km まで行ける見込み。` : L.mpc? "完走できる計画がない。" : "推奨の最低速度でも電池が足りない見込み。"}${L.mpc&&L.sec!=null? ` (解くのに ${L.sec} 秒)` : ""}`;
  if(w.textContent!==t){ w.textContent=t; w.classList.remove("in"); void w.offsetWidth; w.classList.add("in"); }
  $("mm-n").textContent=`決め直し ${this.dec.length} 回`;
  $("mm-log").innerHTML=this.dec.slice(-40).reverse().map(x=>`<tr><td>${this.fmt(x.abs)}</td><td>${f(x.km,0)}</td><td>${escHtml(x.why)}</td><td>${f(x.soc,0)} %</td><td>${x.ok||x.far? f(x.v,0) : "―"}</td><td>${this.fmt(x.fin)}</td></tr>`).join("");
  this.chart(s); },
 /* 電池: 実際 (監視画面が受けた点)・今の見込み・前の見込み・決め直しの点。横軸 km (全行程) */
 chart(s){ const el=document.getElementById("mm-fig"); if(!el) return; const W=el.clientWidth, H=el.clientHeight; if(W<40||H<40) return;
  const T=typeof TOTAL_KM!=="undefined"? TOTAL_KM : 3020, m={l:28,r:6,t:6,b:16}, X=(k)=>m.l+k/T*(W-m.l-m.r), Y=(v)=>m.t+(1-v/100)*(H-m.t-m.b);
  const pl=(tr,ki,yi)=>tr.map((p,i)=>(i?"L":"M")+X(p[ki]).toFixed(1)+" "+Y(clamp(p[yi],0,100)).toFixed(1)).join("");
  let g=""; for(const y of [0,50,100]) g+=`<line x1="${m.l}" x2="${W-m.r}" y1="${Y(y)}" y2="${Y(y)}" stroke="#1f2226"/><text x="${m.l-4}" y="${Y(y)+4}" text-anchor="end">${y}</text>`;
  for(let k=0;k<=T;k+=1000) g+=`<text x="${X(k)}" y="${H-3}" text-anchor="middle">${k} km</text>`;
  const past=this.dec.slice(-12,-1); for(const x of past) if(x.pred) g+=`<path d="${pl(x.pred,0,1)}" fill="none" stroke="#22d3ee" stroke-opacity=".18"/>`;
  if(this.cur.pred) g+=`<path d="${pl(this.cur.pred,0,1)}" fill="none" stroke="#22d3ee" stroke-width="1.5" stroke-dasharray="5 4"/>`;
  const P=(typeof Monitor!=="undefined"&&Monitor.pts)||[]; if(P.length>1) g+=`<path d="${pl(P,0,3)}" fill="none" stroke="#f5b51c" stroke-width="2"/>`;
  for(const x of this.dec) g+=`<circle cx="${X(x.km).toFixed(1)}" cy="${Y(x.soc).toFixed(1)}" r="3.5" fill="${/朝/.test(x.why)?"#5ea8ff":/ずれ|遅れ|できない/.test(x.why)?"#f0812a":"#e6e6e3"}" stroke="#111316" stroke-width="1.5"><title>${escHtml(this.fmt(x.abs)+" "+x.why)}</title></circle>`;
  if(s) g+=`<line x1="${X(s.km)}" x2="${X(s.km)}" y1="${m.t}" y2="${H-m.b}" stroke="#e6e6e3"/>`;
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}">${g}</svg>`; },
};
