"use strict";
/* ============ 分析画面: MPC タブ (MPC の判断を見る) ============
 解析の MPC (analysis/strat-mpc.js --trace FILE) が書いた判断の記録を読み、1 条件を再生する。
 ・地図: 3D (立体地図) / 2D (平面)。帯の色 = その時点の計画の速度、白 = 走った所
 ・グラフ: 電池 (MPC の実際・各時点の計画の見込み・既存の走り方 B0・完全予知 F) と速度 (計画と実際)。横軸は距離 / 時刻
 ・右の欄: MPC の思考状況 (今の計画・見込みとのずれ・決め直しの理由・予報と実際の日射)、この時点から解き直す、判断の記録
 ・解き直す: 記録に入っている計算の設定 (ctx) と条件で、速い計算 (js/trend-worker.js) の動的計画法をこの端末で回す
 記録ファイルは車両の値を含むので、この端末の中だけで使う (外へは送らない。最後に読んだものを IndexedDB に残す) */
const MPCV={
 d:null, S:{ax:"km",pos:0.35,play:false,spd:3,d2:false,show:{mpc:1,plans:1,b0:1,f:1,alt:1},alt:null,sel:null,busy:false}, built:false,
 COL:{mpc:"#f5b51c",f:"#5ea8ff",b0:"#8b9097",alt:"#d77cf0"},
 /* ---------- 保存 (最後に読んだ記録) ---------- */
 db(){ if(this._db) return this._db; return this._db=new Promise(res=>{ try{ const q=indexedDB.open("bwsc-mpc",1); q.onupgradeneeded=()=>q.result.createObjectStore("kv"); q.onsuccess=()=>res(q.result); q.onerror=()=>res(null); }catch(e){ res(null); } }); },
 async put(v){ const db=await this.db(); if(!db) return; try{ db.transaction("kv","readwrite").objectStore("kv").put(v,"last"); }catch(e){} },
 async get(){ const db=await this.db(); if(!db) return null; return new Promise(res=>{ try{ const q=db.transaction("kv").objectStore("kv").get("last"); q.onsuccess=()=>res(q.result||null); q.onerror=()=>res(null); }catch(e){ res(null); } }); },
 /* ---------- 画面 ---------- */
 hide(){ const el=document.getElementById("ana-mpc"); if(el&&el.style.display!=="none"){ el.style.display="none"; document.getElementById("ana-body").style.display=""; } const t=document.getElementById("mv-top"); if(t) t.style.display="none"; this.S.play=false; },
 ensure(){
  if(this.built) return; this.built=true;
  document.querySelector("#ana .ana-x").insertAdjacentHTML("beforebegin",`<div class="mv-top" id="mv-top"><span class="lb">横軸</span><div class="seg" id="mv-ax"><button data-v="km">距離</button><button data-v="t">時刻</button></div>
   <span class="lb">地図</span><div class="seg" id="mv-dim"><button data-v="3">3D</button><button data-v="2">2D</button></div>
   <label class="btn ana-sm" title="analysis/strat-mpc.js --trace で書いた記録 (JSON)">${ic("upload")}記録を読み込む<input type="file" id="mv-file" accept=".json,application/json" hidden></label><span class="mv-name" id="mv-name"></span></div>`);
  const el=document.createElement("div"); el.id="ana-mpc"; document.getElementById("ana-body").after(el);
  el.innerHTML=`<div class="mv-map" id="mv-map"><div class="mv-2d" id="mv-2d"></div>
    <div class="mv-ov"><div class="mv-k m"><b id="mv-km">―</b><span>MPC</span></div><div class="mv-k b"><b id="mv-kb">―</b><span>B0 (既存の走り方)</span></div><div class="mv-k f"><b id="mv-kf">―</b><span>F (完全予知)</span></div></div>
    <div class="mv-lg2">今の計画の速度 (帯の色)<i></i><div class="num"><span>50</span><span>75</span><span>100 km/h</span></div></div>
    <div class="mv-hint">ドラッグで回転 ・ 右ドラッグ / Shift で移動 ・ ホイールで拡大</div></div>
   <div class="mv-ch"><div class="mv-pl"><button class="btn" id="mv-play">${ic("play")}再生</button><div class="seg" id="mv-spd"><button data-v="1">×1</button><button data-v="3">×3</button><button data-v="8">×8</button></div>
     <div class="mv-lg" id="mv-leg"></div><div class="mv-tr" id="mv-tr"><div class="rail"></div><div class="fill" id="mv-fill"></div><div id="mv-ticks"></div><div class="knob" id="mv-knob"></div></div><div class="mv-clk num" id="mv-clk"></div></div>
    <div class="mv-figs"><div class="mv-fig" id="mv-soc"></div><div class="mv-fig" id="mv-v"></div></div></div>
   <div class="mv-pane"><div class="mv-sec"><div class="ph">${ic("activity")}MPC の思考状況</div>
     <div class="mv-st"><i id="mv-dot"></i><span id="mv-stt">―</span></div>
     <dl class="mv-kv"><dt>今</dt><dd id="mv-now"></dd><dt>電池 実際 / 見込み</dt><dd id="mv-s"></dd><dt>時刻のずれ (見込みより)</dt><dd id="mv-dt"></dd><dt>次の 100 km の目標</dt><dd id="mv-vt"></dd><dt>次の CS の追加充電</dt><dd id="mv-ex"></dd><dt>ゴール見込み</dt><dd id="mv-fin"></dd><dt id="mv-nxl">次の確かめ</dt><dd id="mv-nx"></dd></dl>
     <div class="mv-why" id="mv-why"></div>
     <div class="lb" style="margin:8px 0 4px">日射: その朝の予報 / 実際 (晴天の日 = 1)</div><div class="mv-wx" id="mv-wx"></div></div>
    <div class="mv-sec mv-rs"><div class="ph">${ic("refresh")}この時点から解き直す</div><p class="mv-note" id="mv-at"></p>
     <label>電池の下限 <output id="mv-o0">3 %</output><input type="range" id="mv-r0" min="0" max="15" step="1" value="3"></label>
     <label>予報の倍率 (小さいほど慎重) <output id="mv-o1">1.00</output><input type="range" id="mv-r1" min="0.8" max="1.1" step="0.01" value="1"></label>
     <label>速度の下限 <output id="mv-o2">50 km/h</output><input type="range" id="mv-r2" min="35" max="70" step="5" value="50"></label>
     <button class="btn pri" id="mv-go">解き直す</button> <button class="btn" id="mv-clr">消す</button><div class="mv-prog"><i id="mv-prog"></i></div><p class="mv-note" id="mv-rso">結果は紫の破線で重ねます。</p></div>
    <div class="mv-sec"><div class="ph">${ic("flag")}判断の記録</div><table class="mv-tb"><thead><tr><th>時刻</th><th>km</th><th>きっかけ</th><th>電池</th><th>計画</th><th>ゴール見込み</th></tr></thead><tbody id="mv-log"></tbody></table></div></div>
   <div class="mv-empty" id="mv-empty"><div>${ic("upload")}<b>MPC の判断の記録を読み込んでください</b><br>解析の MPC を 1 条件だけ記録つきで回すと作れます:<br><code>node analysis/strat-mpc.js --ctx ctx.json --pol st.json --cis 188 --day 1 --step 25 --soc-dev 0.03 --t-dev 15 --trace mpc.json</code><br>記録には車両の値が入るので、公開しないでください。</div></div>`;
  const $=(id)=>document.getElementById(id), seg=(id,f)=>$(id).addEventListener("click",e=>{ const b=e.target.closest("button"); if(b) f(b.dataset.v); });
  seg("mv-ax",v=>{ this.S.ax=v; this.draw(true); }); seg("mv-dim",v=>{ this.S.d2=v==="2"; this.draw(true); }); seg("mv-spd",v=>{ this.S.spd=+v; this.ui(); });
  $("mv-file").onchange=async(e)=>{ const f=e.target.files&&e.target.files[0]; e.target.value=""; if(!f) return;
   try{ const j=JSON.parse(await f.text()); this.load(j,f.name); this.put({name:f.name,j}); }catch(err){ toast("読み込めません: "+escHtml(err.message),"#ef4444"); } };
  $("mv-play").onclick=()=>{ if(!this.d) return; if(this.S.pos>=1) this.S.pos=0; this.S.play=!this.S.play; this.S.sel=null; this.ui(); if(this.S.play) this.loop(); };
  const tr=$("mv-tr"), seek=(e)=>{ const r=tr.getBoundingClientRect(); this.S.pos=clamp((e.clientX-r.left)/r.width,0,1); this.S.sel=null; this.draw(); };
  tr.addEventListener("pointerdown",e=>{ tr.setPointerCapture(e.pointerId); seek(e); tr.onpointermove=seek; }); tr.addEventListener("pointerup",()=>{ tr.onpointermove=null; });
  $("mv-leg").addEventListener("click",e=>{ const b=e.target.closest("button"); if(!b) return; this.S.show[b.dataset.k]^=1; this.draw(true); });
  el.addEventListener("click",e=>{ const t=e.target.closest("[data-d]"); if(t) this.jump(+t.dataset.d); });
  for(const [i,f] of [[0,v=>v+" %"],[1,v=>(+v).toFixed(2)],[2,v=>v+" km/h"]]) $("mv-r"+i).oninput=e=>$("mv-o"+i).textContent=f(e.target.value);
  $("mv-go").onclick=()=>this.resolve(); $("mv-clr").onclick=()=>{ this.S.alt=null; $("mv-rso").textContent="結果は紫の破線で重ねます。"; this.draw(true); };
  new ResizeObserver(()=>this.draw(true)).observe(el);
 },
 async render(){
  this.ensure(); document.getElementById("ana-body").style.display="none"; document.getElementById("ana-mpc").style.display="grid"; document.getElementById("mv-top").style.display="flex";
  for(const id of ["ana-trend","ana-hv"]){ const h=document.getElementById(id); if(h) h.style.display="none"; }
  if(!this.d&&!this._tried){ this._tried=true; const v=await this.get(); if(v&&v.j) try{ this.load(v.j,v.name); return; }catch(e){} }
  this.ui(); this.draw(true);
 },
 /* ---------- 記録を読む ---------- */
 load(j,name){
  if(!j||j.kind!=="bwsc-mpc-trace"||!j.mpc||!Array.isArray(j.dec)) throw new Error("MPC の判断の記録ではありません");
  const d=j; d.name=name||""; d.t0=(d.mpc.trace[0]||[0,8])[1];
  d.tEnd=Math.max(...[d.mpc,d.b0,d.f].filter(Boolean).map(r=>{ const t=r.trace; return t&&t.length? t[t.length-1][1] : d.t0+1; }));
  d.csName=(km)=>{ let b=null, bd=1e9; for(const c of (typeof RP_CS!=="undefined"? RP_CS : [])){ const x=Math.abs(c.km-km); if(x<bd){ bd=x; b=c; } } return b&&bd<15? b.name : ""; };
  this.d=d; this.S.pos=0; this.S.alt=null; this.S.sel=null; this.S.play=false; this.mapDirty=true;
  const s=(o)=>o.ok? this.fmt(o.fin) : `${Math.round(o.km)} km で停止`;
  document.getElementById("mv-km").textContent=s(d.mpc); document.getElementById("mv-kb").textContent=d.b0? s(d.b0) : "―"; document.getElementById("mv-kf").textContent=d.f? s(d.f) : "―";
  document.getElementById("mv-name").textContent=`${name||""} ・ 条件 ${d.ci} (${d.year} 年の天気)`;
  const o=d.o||{}; document.getElementById("mv-nxl").textContent= o.step? `次の確かめ (±${Math.round((o.socDev||0)*100)} %・${o.tDev||0} 分)` : "次の決め直し";
  document.getElementById("mv-ticks").innerHTML=d.dec.map(x=>`<span class="tick" style="left:${this.tp(x.abs)*100}%;background:${this.colOf(x.why)}"></span>`).join("");
  document.getElementById("mv-log").innerHTML=d.dec.map((x,i)=>`<tr data-d="${i}"><td>${this.fmt(x.abs)}</td><td>${Math.round(x.km)}</td><td><span class="mv-tag" style="background:${this.colOf(x.why)}">${escHtml(x.why)}</span></td><td>${x.soc.toFixed(0)} %</td><td>${x.ok? Math.round(this.vAhead(x,x.km,100))+" km/h" : "立たず → 既存"}</td><td>${x.ok? this.fmt(x.fin) : "―"}</td></tr>`).join("");
  if(o.speeds){ document.getElementById("mv-r2").value=Math.min(...o.speeds); document.getElementById("mv-o2").textContent=Math.min(...o.speeds)+" km/h"; }
  if(o.floor!=null){ document.getElementById("mv-r0").value=Math.round(o.floor*100); document.getElementById("mv-o0").textContent=Math.round(o.floor*100)+" %"; }
  document.getElementById("mv-r1").value=o.fk||1; document.getElementById("mv-o1").textContent=(o.fk||1).toFixed(2);
  document.getElementById("mv-go").disabled=!d.ctx||!d.cond;
  this.ui(); this.draw(true);
 },
 /* ---------- 共通 ---------- */
 fmt(a){ if(a==null||!Number.isFinite(a)) return "―"; const d=Math.floor(a/24), h=a-d*24; return `D${d+1} ${String(Math.floor(h)).padStart(2,"0")}:${String(Math.floor((h%1)*60+1e-6)%60).padStart(2,"0")}`; },
 colOf(w){ return w==="出発"||w==="定期"? "#8b9097" : w==="朝の予報"? "#5ea8ff" : "#f5b51c"; },
 vcol(v){ return v==null? "#3a3e44" : `hsl(${clamp(220-(v-50)*4.4,0,220)} 70% 50%)`; },
 tp(abs){ const d=this.d; return clamp((abs-d.t0)/Math.max(1e-6,d.tEnd-d.t0),0,1); },
 tNow(){ const d=this.d; return d.t0+this.S.pos*(d.tEnd-d.t0); },
 /* 記録 (時刻の順) の、時刻 a の点 (間は直線でつなぐ) */
 atT(tr,a){ if(!tr||!tr.length) return null; let lo=0, hi=tr.length-1; if(a<=tr[0][1]) return tr[0]; if(a>=tr[hi][1]) return tr[hi];
  while(hi-lo>1){ const m=(lo+hi)>>1; if(tr[m][1]<=a) lo=m; else hi=m; } const p=tr[lo], q=tr[hi], u=(a-p[1])/Math.max(1e-9,q[1]-p[1]); return [p[0]+(q[0]-p[0])*u,a,p[2]+(q[2]-p[2])*u,p[3]]; },
 atK(tr,k){ if(!tr||!tr.length) return null; let i=tr.findIndex(p=>p[0]>=k-1e-6); return i<0? null : tr[i]; },
 curDec(){ if(this.S.sel!=null) return this.S.sel; const t=this.tNow(); let j=0; this.d.dec.forEach((x,i)=>{ if(x.abs<=t+1e-6) j=i; }); return j; },
 /* 計画 x の、km k から dist km の平均速度 (区切りごとの速度を時間で平均) */
 vAhead(x,k,dist){ if(!x.ok||!x.sp) return null; const B=this.d.block; let t=0, L=0;
  for(let a=k;a<Math.min(this.d.total,k+dist)-1e-6;){ const j=Math.floor((a+1e-6)/B), b=Math.min((j+1)*B,k+dist,this.d.total), v=x.sp[j-x.j0]||x.sp[x.sp.length-1]; t+=(b-a)/v; L+=b-a; a=b; } return t>0? L/t : null; },
 /* 記録を間引く (analysis/strat-mpc.js の thin と同じ: 2 km か 15 分ごと、停車の前後は残す) */
 thin(tr){ const o=[]; let L=null; for(let i=0;i<(tr||[]).length;i++){ const p=tr[i]; if(!L||i===tr.length-1||p[0]-L[0]>=2||p[1]-L[1]>=0.25||(p[3]===0)!==(L[3]===0)){ L=p; o.push(p); } } return o; },
 spAt(x,k){ if(!x||!x.ok||!x.sp) return null; const j=Math.floor((k+1e-6)/this.d.block)-x.j0; return j<0? null : x.sp[Math.min(x.sp.length-1,j)]; },
 jump(i){ const x=this.d.dec[i]; this.S.play=false; this.S.sel=null; this.S.pos=Math.min(1,this.tp(x.abs)+1e-5); this.ui(); this.draw(); },
 loop(){ let last=0; const f=(ts)=>{ if(!this.S.play||document.getElementById("ana-mpc").style.display==="none"){ this.S.play=false; this.ui(); return; }
   const dt=last? Math.min(0.1,(ts-last)/1000) : 0; last=ts; this.S.pos=Math.min(1,this.S.pos+dt*this.S.spd*0.012); if(this.S.pos>=1) this.S.play=false; this.draw(); requestAnimationFrame(f); };
  requestAnimationFrame(f); },
 ui(){ const S=this.S, $=(id)=>document.getElementById(id); if(!$("mv-ax")) return;
  const on=(id,v)=>document.querySelectorAll(`#${id} button`).forEach(b=>b.classList.toggle("on",b.dataset.v===String(v)));
  on("mv-ax",S.ax); on("mv-dim",S.d2?"2":"3"); on("mv-spd",S.spd);
  $("mv-play").innerHTML= S.play? `${ic("pause")}止める` : `${ic("play")}再生`;
  $("mv-empty").style.display= this.d? "none" : "flex";
  const L=[["mpc","MPC 実際",this.COL.mpc,1],["plans","過去の計画",this.COL.mpc,0.3],["b0","B0",this.COL.b0,1],["f","F",this.COL.f,1],["alt","解き直し",this.COL.alt,1]];
  $("mv-leg").innerHTML=L.map(([k,n,c,o])=>`<button data-k="${k}" class="${S.show[k]?"":"off"}"><i style="background:${c};opacity:${o}"></i>${n}</button>`).join(""); },
 /* ---------- 描く ---------- */
 draw(full){ const d=this.d; if(!d||document.getElementById("ana-mpc").style.display==="none") return;
  const S=this.S, t=this.tNow(), cur=this.atT(d.mpc.trace,t), j=this.curDec(), x=d.dec[j], $=(id)=>document.getElementById(id);
  if(full) this.ui();
  this.chartSoc(t,cur,j,x); this.chartV(t,cur,x);
  document.querySelector("#mv-map .mv-hint").style.display= S.d2? "none" : "";
  if(S.d2){ $("mv-2d").style.display="block"; if(this.m3) this.m3.r.domElement.style.display="none"; this.map2d(cur,x); }
  else { $("mv-2d").style.display="none"; this.map3d(cur,j,x); }
  $("mv-fill").style.width=S.pos*100+"%"; $("mv-knob").style.left=S.pos*100+"%";
  $("mv-clk").textContent=`${this.fmt(t)} ・ ${Math.round(cur[0])} km ・ 電池 ${cur[2].toFixed(0)} %`;
  /* 思考状況 */
  const pk=x.ok&&x.pred? this.atK(x.pred,cur[0]) : null;
  $("mv-dot").style.background= x.ok? "#5cb85c" : "#f0812a"; $("mv-stt").textContent= x.ok? "計画どおり (速度の指示あり)" : "指示保留 (既存の走り方で走る)";
  $("mv-now").textContent=`${this.fmt(t)} ・ ${Math.round(cur[0])} km`;
  $("mv-s").textContent= pk? `${cur[2].toFixed(1)} / ${pk[2].toFixed(1)} %` : `${cur[2].toFixed(1)} % / ―`;
  $("mv-dt").textContent= pk? `${Math.round((cur[1]-pk[1])*60)} 分` : "―";
  const va=x.ok? this.vAhead(x,cur[0],100) : null; $("mv-vt").textContent= va? `${Math.round(va)} km/h` : "既存の走り方";
  const nc=d.cs.findIndex(k=>k>cur[0]+0.1); $("mv-ex").textContent= nc<0? "―" : `${d.csName(d.cs[nc])||"CS"+(nc+1)} ${x.ok&&x.extra&&x.extra[nc]!=null? "+"+x.extra[nc]+" 分" : x.ok? "+0 分" : "―"}`;
  $("mv-fin").textContent= x.ok? this.fmt(x.fin) : "―";
  const o=d.o||{}, stp=o.step||o.every||250; $("mv-nx").textContent=`${Math.min(Math.round(d.total),Math.floor((cur[0]+1e-6)/stp+1)*stp)} km`;
  const why=`${this.fmt(x.abs)} ${Math.round(x.km)} km で決め直し: ${x.why}。`+(x.ok? `次の 100 km を ${Math.round(this.vAhead(x,x.km,100))} km/h、ゴール見込み ${this.fmt(x.fin)}。` : "下限を守って完走できる計画が無いので、既存の走り方に任せる。");
  const w=$("mv-why"); if(w.dataset.j!==String(j)){ w.dataset.j=j; w.style.borderColor=this.colOf(x.why); w.classList.remove("in"); void w.offsetWidth; w.classList.add("in"); w.textContent=why; }
  const iss=Math.floor(t/24); $("mv-wx").innerHTML=[0,1,2,3,4,5].map(k=>{ const p=x.fc? x.fc[k] : null, a=d.wx.act[k]; return `<span>Day${k+1}${k===iss?" ◀":""}</span><div class="mv-wxb"><i class="p" style="width:${clamp(p||0,0,1.2)/1.2*100}%"></i><i class="a" style="width:${k<=iss? clamp(a,0,1.2)/1.2*100 : 0}%"></i></div><span class="num">${p!=null?p.toFixed(2):"―"} / ${k<=iss? a.toFixed(2) : "?"}</span>`; }).join("");
  document.querySelectorAll("#mv-log tr").forEach(r=>r.classList.toggle("cur",+r.dataset.d===j));
  if(full||this._lj!==j){ this._lj=j; const r=document.querySelector(`#mv-log tr[data-d="${j}"]`); if(r&&this.S.play) r.scrollIntoView({block:"nearest"}); }
  $("mv-at").textContent=`選んだ判断: ${this.fmt(x.abs)} ・ ${Math.round(x.km)} km (${x.why})${d.ctx? "" : " ― この記録には計算の設定が無いので解き直せません"}`;
 },
 svg(el,f){ const W=el.clientWidth, H=el.clientHeight; if(W<20||H<20) return; el.innerHTML=`<svg viewBox="0 0 ${W} ${H}">${f(W,H)}</svg>`; },
 axes(W,H,m,ys,yl,lab,bottom){ const d=this.d, xr=this.S.ax==="km"? [0,d.total] : [d.t0,d.tEnd]; let s="";
  const X=(v)=>m.l+(v-xr[0])/(xr[1]-xr[0])*(W-m.l-m.r), Y=(v)=>m.t+(1-(v-ys[0])/(ys[1]-ys[0]))*(H-m.t-m.b);
  for(const y of yl) s+=`<line x1="${m.l}" x2="${W-m.r}" y1="${Y(y)}" y2="${Y(y)}" stroke="#1f2226"/><text x="${m.l-5}" y="${Y(y)+4}" text-anchor="end">${y}</text>`;
  if(this.S.ax==="km") for(const k of d.cs) s+=`<line x1="${X(k)}" x2="${X(k)}" y1="${m.t}" y2="${H-m.b}" stroke="#2a2d32" stroke-dasharray="2 3"/>`;
  else for(let a=Math.ceil(d.t0/24)*24;a<d.tEnd;a+=24) s+=`<line x1="${X(a)}" x2="${X(a)}" y1="${m.t}" y2="${H-m.b}" stroke="#2a2d32"/>`;
  if(bottom){ if(this.S.ax==="km") { const st=W<600?1000:500; for(let v=0;v<=d.total;v+=st) s+=`<text x="${X(v)}" y="${H-3}" text-anchor="${!v?"start":v+st>d.total?"end":"middle"}">${v}${v?"":" km"}</text>`; }
   else for(let a=Math.ceil(d.t0/24)*24+12;a<d.tEnd;a+=24) s+=`<text x="${X(a)}" y="${H-3}" text-anchor="middle">Day${Math.floor(a/24)+1}</text>`; }
  s+=`<text x="${m.l+6}" y="${m.t+11}" class="mv-ttl">${lab}</text>`; return {s,X,Y}; },
 path(tr,A,yi){ const ki=this.S.ax==="km"?0:1; let s=""; for(let i=0;i<tr.length;i++) s+=(i?"L":"M")+A.X(tr[i][ki]).toFixed(1)+" "+A.Y(tr[i][yi]).toFixed(1); return s; },
 chartSoc(t,cur,j,x){ const d=this.d, S=this.S, C=this.COL;
  this.svg(document.getElementById("mv-soc"),(W,H)=>{ const A=this.axes(W,H,{l:34,r:10,t:6,b:4},[0,100],[0,50,100],"電池 %"); let s=A.s;
   if(S.show.plans) d.dec.forEach((y,i)=>{ if(y.pred&&i!==j) s+=`<path d="${this.path(y.pred,A,2)}" fill="none" stroke="${C.mpc}" stroke-opacity=".13"/>`; });
   if(S.show.b0&&d.b0) s+=`<path d="${this.path(d.b0.trace,A,2)}" fill="none" stroke="${C.b0}" stroke-width="1.5"/>`;
   if(S.show.f&&d.f) s+=`<path d="${this.path(d.f.trace,A,2)}" fill="none" stroke="${C.f}" stroke-width="1.5"/>`;
   if(x.pred) s+=`<path d="${this.path(x.pred,A,2)}" fill="none" stroke="${C.mpc}" stroke-width="2" stroke-dasharray="6 4"/>`;
   if(S.alt&&S.show.alt) s+=`<path d="${this.path(S.alt.pred,A,2)}" fill="none" stroke="${C.alt}" stroke-width="2" stroke-dasharray="3 3"/>`;
   if(S.show.mpc){ const done=d.mpc.trace.filter(p=>p[1]<=t); done.push(cur); s+=`<path d="${this.path(d.mpc.trace,A,2)}" fill="none" stroke="${C.mpc}" stroke-opacity=".15" stroke-width="2"/><path d="${this.path(done,A,2)}" fill="none" stroke="${C.mpc}" stroke-width="2.5"/>`; }
   d.dec.forEach((y,i)=>{ s+=`<circle data-d="${i}" cx="${A.X(S.ax==="km"?y.km:y.abs)}" cy="${A.Y(y.soc)}" r="${i===j?6:4}" fill="${this.colOf(y.why)}" stroke="#111316" stroke-width="2" style="cursor:pointer"><title>${escHtml(this.fmt(y.abs)+" "+y.why)}</title></circle>`; });
   const xn=A.X(S.ax==="km"?cur[0]:t); return s+`<line x1="${xn}" x2="${xn}" y1="6" y2="${H-4}" stroke="#e6e6e3"/>`; }); },
 chartV(t,cur,x){ const d=this.d, S=this.S, C=this.COL;
  this.svg(document.getElementById("mv-v"),(W,H)=>{ const A=this.axes(W,H,{l:34,r:10,t:6,b:16},[30,110],[50,75,100],"速度 km/h (計画: 区切りごと / 実際)",true); let s=A.s;
   const pl=(y,col,dash)=>{ if(!y||!y.ok||!y.sp||!y.pred) return ""; let p="", px=-1e9; const B=d.block;
    for(let jj=y.j0;jj<y.j0+y.sp.length;jj++){ const k0=jj*B, k1=Math.min(d.total,(jj+1)*B), v=y.sp[jj-y.j0]; if(k0>=d.total) break;
     let x0, x1; if(S.ax==="km"){ x0=A.X(k0); x1=A.X(k1); } else { const a=this.atK(y.pred,k0), b=this.atK(y.pred,k1)||y.pred[y.pred.length-1]; if(!a) break; x0=A.X(a[1]); x1=A.X(b[1]); }
     p+=`${p&&Math.abs(x0-px)<1.5?"L":"M"}${x0.toFixed(1)} ${A.Y(Math.min(v,110)).toFixed(1)}H${x1.toFixed(1)}`; px=x1; }
    return `<path d="${p}" fill="none" stroke="${col}" stroke-width="2"${dash?` stroke-dasharray="${dash}"`:""}/>`; };
   if(S.alt&&S.show.alt) s+=pl(S.alt,C.alt,"3 3"); s+=pl(x,C.mpc);
   const done=d.mpc.trace.filter(p=>p[1]<=t&&p[3]>0); s+=`<path d="${this.path(done,A,3)}" fill="none" stroke="#e6e6e3" stroke-opacity=".7"/>`;
   const xn=A.X(S.ax==="km"?cur[0]:t); return s+`<line x1="${xn}" x2="${xn}" y1="6" y2="${H-16}" stroke="#e6e6e3"/>`; }); },
 /* 区切りごとの帯の色: 走った所 = 白、この先 = 計画の速度 */
 bandAt(k,cur,x){ return k<=cur[0]? null : this.spAt(x,k); },
 map2d(cur,x){ const el=document.getElementById("mv-2d"), W=el.clientWidth, H=el.clientHeight; if(W<20||H<20) return; const d=this.d;
  const lo0=128.5, lo1=141.8, la0=-35.8, la1=-11.2, C=Math.cos(24*Math.PI/180), sc=Math.min((W-40)/((lo1-lo0)*C),(H-30)/(la1-la0)), ox=(W-(lo1-lo0)*C*sc)/2, oy=(H-(la1-la0)*sc)/2;
  const P=(lon,lat)=>[ox+(lon-lo0)*C*sc,oy+(la1-lat)*sc];
  let s=""; for(const r of AUS_RINGS){ if(r.length<40) continue; let p=""; for(let i=0;i<r.length;i+=2){ const q=P(r[i],r[i+1]); p+=(i?"L":"M")+q[0].toFixed(1)+" "+q[1].toFixed(1); } s+=`<path d="${p}Z" fill="#17191c" stroke="#2a2d32"/>`; }
  const Q=(k)=>{ const q=profileAt(clamp(k,0,TOTAL_KM)); return P(q.lon,q.lat); };
  for(let k=0;k<d.total;k+=5){ const a=Q(k), b=Q(Math.min(d.total,k+5)), dn=k+2.5<=cur[0], v=dn? null : this.spAt(x,k+2.5);
   s+=`<line x1="${a[0].toFixed(1)}" y1="${a[1].toFixed(1)}" x2="${b[0].toFixed(1)}" y2="${b[1].toFixed(1)}" stroke="${dn?"#e6e6e3":this.vcol(v)}" stroke-width="${dn?3:5}" stroke-linecap="round"/>`; }
  d.cs.forEach(k=>{ const p=Q(k); s+=`<circle cx="${p[0]}" cy="${p[1]}" r="4" fill="#0d0e10" stroke="#e6e6e3" stroke-width="1.5"/><text x="${p[0]+9}" y="${p[1]+4}" class="mv-ttl">${escHtml(d.csName(k))}</text>`; });
  d.dec.forEach((y,i)=>{ const p=Q(y.km); s+=`<path data-d="${i}" d="M${p[0]-12} ${p[1]}l-9 -5v10z" fill="${this.colOf(y.why)}" style="cursor:pointer"/>`; });
  const p=Q(cur[0]); s+=`<circle cx="${p[0]}" cy="${p[1]}" r="8" fill="#f5b51c" stroke="#0d0e10" stroke-width="3"/>`;
  el.innerHTML=`<svg viewBox="0 0 ${W} ${H}">${s}<text x="${W-12}" y="${H-12}" text-anchor="end">白: 走った所 ・ 色: 今の計画の速度 ・ ▶: 決め直した地点</text></svg>`; },
 /* 立体地図 (分析画面の本戦の地図と同じ見た目。帯の高さ・色 = 計画の速度) */
 map3d(cur,j,x){ const host=document.getElementById("mv-map"); if(typeof THREE==="undefined") return;
  if(!this.m3) this.m3=this.make3d(host); const M=this.m3; M.r.domElement.style.display="block";
  const key=j+"|"+Math.round(cur[0]/5)+"|"+(this.S.alt?1:0); if(this.mapDirty||M.key!==key){ M.key=key; this.mapDirty=false; M.rebuild(cur,x); }
  M.pole.position.set(...M.at(cur[0],7)); M.resize(); M.draw(); },
 make3d(host){
  const r=new THREE.WebGLRenderer({antialias:true}); r.setPixelRatio(Math.min(devicePixelRatio,2)); host.insertBefore(r.domElement,host.firstChild); r.domElement.className="mv-gl";
  const sc=new THREE.Scene(); sc.background=new THREE.Color(0x0d0e10);
  const C=Math.cos(25*Math.PI/180), X=(lon)=>(lon-134)*C*11.1, Z=(lat)=>-(lat+23)*11.1;
  for(const ring of AUS_RINGS){ const sh=new THREE.Shape(); for(let i=0;i<ring.length;i+=2){ const x=X(ring[i]), z=Z(ring[i+1]); i?sh.lineTo(x,-z):sh.moveTo(x,-z); }
   const g=new THREE.ShapeGeometry(sh); g.rotateX(-Math.PI/2); sc.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({color:0x1c1f23})));
   const pts=[]; for(let i=0;i<ring.length;i+=2) pts.push(new THREE.Vector3(X(ring[i]),0.05,Z(ring[i+1]))); sc.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts),new THREE.LineBasicMaterial({color:0x4a4f56}))); }
  const grid=new THREE.GridHelper(800,40,0x1f2226,0x1f2226); grid.position.y=-0.05; sc.add(grid);
  const P=[]; for(let k=0;k<=Math.ceil(TOTAL_KM);k++){ const q=profileAt(Math.min(k,TOTAL_KM)); P.push([X(q.lon),Z(q.lat)]); }
  for(const c of RP_CS){ const q=profileAt(c.km), m=new THREE.Mesh(new THREE.BoxGeometry(1.4,1.4,1.4),new THREE.MeshBasicMaterial({color:0xf5b51c})); m.position.set(X(q.lon),0.7,Z(q.lat)); sc.add(m); }
  const grp=new THREE.Group(); sc.add(grp);
  const pole=new THREE.Mesh(new THREE.CylinderGeometry(0.3,0.3,14,8),new THREE.MeshBasicMaterial({color:0xffffff})); sc.add(pole);
  const cam=new THREE.PerspectiveCamera(38,1,1,4000), view={th:0.42,ph:0.98,d:330,tx:X(134.6),tz:Z(-24.6)}, self=this;
  const col=(v)=>{ if(v==null) return [0.9,0.9,0.89]; const c=new THREE.Color(); c.setHSL(clamp(220-(v-50)*4.4,0,220)/360,0.7,0.5); return [c.r,c.g,c.b]; };
  const M={r,sc,cam,grp,pole,w:1,h:1,key:null,
   at(k,h){ const i=clamp(Math.round(k),0,P.length-1); return [P[i][0],h,P[i][1]]; },
   rebuild(cur,x){ while(grp.children.length){ const o=grp.children.pop(); o.geometry.dispose(); o.material.dispose(); }
    const pos=[], cl=[], alt=self.S.alt&&self.S.show.alt? self.S.alt : null;
    for(let k=1;k<P.length;k++){ const km=k-0.5, done=km<=cur[0], v=done? null : self.spAt(alt||x,km), h=done? 1.2 : v==null? 0.6 : 1+clamp((v-40)/70,0,1)*26, c=col(done? null : v), dim=done? 0.75 : 1;
     const [ax,az]=P[k-1], [bx,bz]=P[k]; pos.push(ax,0.1,az, bx,0.1,bz, bx,h,bz, ax,0.1,az, bx,h,bz, ax,h,az); for(let q=0;q<6;q++) cl.push(c[0]*dim,c[1]*dim,c[2]*dim); }
    const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("color",new THREE.Float32BufferAttribute(cl,3));
    grp.add(new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.DoubleSide,transparent:true,opacity:0.92}))); },
   resize(){ const p=r.domElement.parentNode; if(!p) return; const w=Math.max(10,p.clientWidth), h=Math.max(10,p.clientHeight); if(w!==this.w||h!==this.h){ this.w=w; this.h=h; r.setSize(w,h); cam.aspect=w/h; cam.updateProjectionMatrix(); } },
   draw(){ cam.position.set(view.tx+view.d*Math.sin(view.ph)*Math.sin(view.th),view.d*Math.cos(view.ph),view.tz+view.d*Math.sin(view.ph)*Math.cos(view.th)); cam.lookAt(view.tx,0,view.tz); r.render(sc,cam); } };
  /* 回転・移動・拡大 */
  const cv=r.domElement; let dr=null; cv.addEventListener("contextmenu",e=>e.preventDefault());
  cv.addEventListener("pointerdown",e=>{ cv.setPointerCapture(e.pointerId); dr={x:e.clientX,y:e.clientY,pan:e.button===2||e.shiftKey}; });
  cv.addEventListener("pointermove",e=>{ if(!dr) return; const dx=e.clientX-dr.x, dy=e.clientY-dr.y; dr.x=e.clientX; dr.y=e.clientY;
   if(dr.pan){ const s=view.d/600; view.tx-=(dx*Math.cos(view.th)+dy*Math.sin(view.th))*s; view.tz-=(-dx*Math.sin(view.th)+dy*Math.cos(view.th))*s; } else { view.th-=dx*0.006; view.ph=clamp(view.ph-dy*0.005,0.15,1.45); } M.draw(); });
  cv.addEventListener("pointerup",()=>{ dr=null; });
  cv.addEventListener("wheel",e=>{ e.preventDefault(); view.d=clamp(view.d*Math.exp(e.deltaY*0.001),40,900); M.draw(); },{passive:false});
  return M; },
 /* ---------- この時点から解き直す (速い計算の動的計画法をこの端末で) ---------- */
 async resolve(){ const d=this.d, S=this.S, $=(id)=>document.getElementById(id); if(!d||!d.ctx||!d.cond||S.busy) return;
  const j=this.curDec(), x=d.dec[j], fl=+$("mv-r0").value/100, fk=+$("mv-r1").value, vmin=+$("mv-r2").value, o=d.o||{};
  const sp=new Set((o.speeds||[50,60,70,80,90,100]).filter(v=>v>=vmin)); for(let v=vmin;v<Math.min(...(o.speeds||[50]));v+=5) sp.add(v); sp.add(vmin);
  S.busy=true; $("mv-go").disabled=true; $("mv-prog").style.width="0"; $("mv-rso").textContent="天気のデータを読み込んでいます…";
  try{
   await TrendLoad.load(); await Trend.loadHist();
   const H=WEATHER_HIST, cd=d.cond, iss=x.iss, f=cd.fcM[Math.min(6,iss)], dk=cd.dayK.map((k,q)=> q<iss? k : f[q]*fk);
   const cp=Object.assign({},cd,{dayK:dk,fcM:cd.fcM.map(()=>dk.slice()),fcDayK:dk.slice(),trb:null,storm:null,late:0});
   if(!H.years[cd.year]) throw new Error(`${cd.year} 年の天気がありません`);
   const ctx=Object.assign({},d.ctx,{loc:H.loc,locW:H.locW||null,gustCal:H.gustCal||1,hours:H.hours,years:{}});
   const w=this._w||(this._w=new Worker("js/trend-worker.js?v="+TrendLoad.ver()));
   if(this._wCtx!==d){ await new Promise((res,rej)=>{ w.onmessage=(e)=>{ if(e.data.t==="ready") w.postMessage({t:"years",years:{[cd.year]:H.years[cd.year]}}); else if(e.data.t==="yearsOk") res(); }; w.onerror=(e)=>rej(new Error(e.message||"計算でエラー")); w.postMessage({t:"ctx",ctx}); }); this._wCtx=d; }
   $("mv-rso").textContent="解いています…"; const t0=performance.now(), id=Math.random(), j0=Math.floor((x.km+1e-6)/d.block);
   const r=await new Promise((res,rej)=>{ w.onmessage=(e)=>{ const m=e.data; if(m.id!==id) return; if(m.t==="dpProg") $("mv-prog").style.width=(m.j/m.J*100).toFixed(1)+"%"; else if(m.t==="dp") res(m); };
    w.onerror=(e)=>rej(new Error(e.message||"計算でエラー")); w.postMessage({t:"dp",id,cd:cp,base:d.base,o:{block:d.block,k:o.k||20,speeds:[...sp].sort((a,b)=>a-b),extra:o.extra||[0,15,30],floor:fl,j0},start:x.st}); });
   $("mv-prog").style.width="100%"; const sec=((performance.now()-t0)/1000).toFixed(0);
   if(r.ok){ S.alt={ok:true,sp:r.sp,j0,extra:r.extra,pred:this.thin(r.pred),fin:r.fin}; S.show.alt=1;
    $("mv-rso").textContent=`解き直した計画 (${sec} 秒): 次の 100 km ${Math.round(this.vAhead(S.alt,x.km,100))} km/h、ゴール見込み ${this.fmt(r.fin)} (元 ${x.ok? this.fmt(x.fin) : "計画なし"})。紫の破線。`; }
   else { S.alt=null; $("mv-rso").textContent=`この設定では、下限を守って完走できる計画がありません (見込み ${Math.round(r.km)} km まで)。`; }
   this.mapDirty=true; this.draw(true);
  }catch(e){ $("mv-rso").textContent="解き直せません: "+e.message; }
  S.busy=false; $("mv-go").disabled=false; },
};
