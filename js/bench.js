"use strict";
/* ============ 重さの計測 ============
 設定画面の「重さを測る」: 決まった場面を自動運転で順に走らせ、1 コマの時間 (平均・遅いほう 1 %)、GPU の時間、使っている絵と形の数を表にする。
 解像度の自動調整とコマ数の上限は、計測の間だけ切る (終わったら元に戻す)。走行の記録・保存には残さない。
 デスクトップ版は、結果を exe と同じフォルダーの「計測結果.txt」にも書く (desktop/main.js) */
const Bench={
 on:false, rows:[], cur:null, SEC:6,
 SC:[["野外 (700 km)",700,10.5,0],["野外・運転席",1750,10.5,2],["川と並木 (895 km)",894.7,15,0],["Alice Springs",1495.6,10.5,0],["Adelaide 市街",3021.1,14.5,0],["Adelaide・運転席",3021.1,14.5,2],["夕方 (700 km)",700,18.1,0],["強い雨 (2432 km)",2432,11,0],["野外・細かさ 67%",700,10.5,0,"0.67"],["Adelaide 市街・細かさ 67%",3021.1,14.5,0,"0.67"]],   // 最後の 2 つ: 小さく描いて戻したとき (js/render/pv-sr.js)
 wait(ms){ return new Promise(r=>setTimeout(r,ms)); },
 panel(h){ let e=document.getElementById("bench-box"); if(!e){ e=document.createElement("div"); e.id="bench-box"; e.style.cssText="position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:9999;background:rgba(12,14,17,.92);color:#e7e5e4;border:1px solid #3a3f45;padding:12px 16px;font-size:13px;line-height:1.6;max-width:94vw;max-height:92vh;overflow:auto"; document.body.appendChild(e); } e.innerHTML=h; e.style.display=h?"block":"none"; return e; },
 /* 指定の km から自動運転で始める */
 go(km,hour){ running=false; const c=RP_CS[0], k0=c.km, ap=Engine.applyChapter; P.mode="race"; P.event=false; const ch=document.getElementById("chapter"), v0=ch.value; ch.value=String(c.n); if(ch.value!==String(c.n)) throw new Error("チャプターを選べない");
  Engine.applyChapter=function(n){ c.km=km+2; try{ ap.call(this,n); } finally{ c.km=k0; Engine.applyChapter=ap; } const s=this.st; s.hour=hour; s.passedCP=new Set(RP_CS.filter(q=>q.km<km+60).map(q=>q.km)); s.dcDone=true; s.soc=Math.max(s.soc,.9); };
  try{ startGame(); } finally{ Engine.applyChapter=ap; c.km=k0; ch.value=v0; } modalPause=false; show("test-result",false); Engine.st.gridStartH=0; DrvRec.done=true; RunLog.on=false; AutoDrive.enable(true); },
 ready(){ return !(typeof PV!=="undefined"&&PV.on())||(PV.st==="ok"||PV.st==="ng")&&PVCar.st!=="load"&&(PVCar.st!=="ok"||YataMesh.state!=="loading")&&PVP.st!=="load"; },
 /* 1 場面: 読み込みを待ち、3 秒慣らしてから SEC 秒測る */
 async one(n,km,hour,cam,sr){ P.srQ=sr||"1"; this.go(km,hour); View.cam=cam; const rainy=/雨/.test(n); if(rainy){ const q={type:"squall",factor:.08}; Object.defineProperty(Engine.st,"weather",{configurable:true,get(){ return q; },set(){}}); Rain.I=1; }
  for(let i=0;i<60&&!this.ready();i++) await this.wait(500); await this.wait(3000); if(rainy) Rain.I=1; View.cam=cam;
  const D=[], C=[], G=[], r=View.renderer; let last=0; const t0=performance.now(); DynRes.samp=[]; DynRes.last=0; let g0=0;
  await new Promise(done=>{ const tick=t=>{ if(last) D.push(t-last); last=t; if(DynRes.last!==g0){ g0=DynRes.last; if(g0>0) G.push(g0); } if(performance.now()-t0>this.SEC*1000||!this.on) done(); else requestAnimationFrame(tick); }; requestAnimationFrame(tick); });
  const so=a=>a.slice().sort((x,y)=>x-y), d=so(D), g=so(G), avg=D.reduce((a,b)=>a+b,0)/Math.max(1,D.length), hz=d.length>20? 1000/d[d.length>>3] : 0, p99=d.length?d[Math.min(d.length-1,Math.floor(d.length*.99))]:0, inf=r.info, pr=r.getPixelRatio(), cv=r.domElement;
  this.hz=Math.max(this.hz||0,hz); return {n,fps:1000/avg,low:p99?1000/p99:0,cpu:this.cpu.length?so(this.cpu)[this.cpu.length>>1]:0,gpu:g.length?g[g.length>>1]:null,w:cv.width,h:cv.height,calls:this.calls,tri:this.tri,tex:inf.memory.textures,geo:inf.memory.geometries,heap:performance.memory?performance.memory.usedJSHeapSize/1048576:0,pv:GFX.pv()?["そのまま","中","軽い","最軽"][GFX.pvLevel()]:""}; },
 async run(){ if(this.on) return; if(!document.getElementById("setup-screen")||running){ toast("計測は設定画面から始めてください","#f59e0b"); return; }
  this.on=true; this.rows=[]; const keep={}; for(const k of ["mode","event","dynRes","fpsCap","coffee","crewProc","tts","realWeather","raceStorm","timeScale","orders","srQ"]) keep[k]=P[k]; Object.assign(P,{dynRes:false,fpsCap:false,coffee:false,crewProc:false,tts:"off",realWeather:false,raceStorm:false,orders:false});
  // 1 コマの中の計算の時間と、描いた数を拾う
  this.cpu=[]; this.err=null; const U0=View.update, B=this; let c0=0; View.update=function(...a){ c0=performance.now(); const r=this.renderer; r.info.autoReset=false; r.info.reset(); try{ return U0.apply(this,a); } finally{ B.cpu.push(performance.now()-c0); if(B.cpu.length>400) B.cpu.shift(); B.calls=r.info.render.calls; B.tri=r.info.render.triangles; r.info.autoReset=true; } };
  try{ for(let i=0;i<this.SC.length&&this.on;i++){ const s=this.SC[i]; this.panel(`<b>重さを測っています ${i+1} / ${this.SC.length}</b>　${s[0]}<br><span style="color:#a8a29e">触らずに待つ (全部で約 3 分)</span> <button type="button" class="btn" style="padding:3px 10px;font-size:12px" onclick="Bench.on=false">やめる</button>`); this.cpu.length=0; const r=await this.one(...s); if(this.on) this.rows.push(r); } }
  catch(e){ console.error(e); this.err=String(e&&e.message||e); }
  finally{ View.update=U0; Object.assign(P,keep); DrvRec.done=true; if(running) quitToMenu(); this.on=false; }
  this.text=this.report(); this.show(); this.save(); },
 gl(){ try{ const g=View.renderer.getContext(), e=g.getExtension("WEBGL_debug_renderer_info"); return e? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER); }catch(e){ return "?"; } },
 report(){ const f=(v,n=0)=>v==null||!isFinite(v)?"-":v.toFixed(n), o=[]; o.push("BWSC 3D Simulator 重さの計測  "+new Date().toLocaleString("ja-JP")); o.push("GPU: "+this.gl()); o.push("画面: "+screen.width+"×"+screen.height+" ×"+(devicePixelRatio||1)+"  更新 約 "+f(this.hz||0)+" Hz  CPU "+(navigator.hardwareConcurrency||"?")+" スレッド"); o.push("画質: "+(document.getElementById("gfx")||{}).value+"  PV の重さ: "+P.pvLv+"  版: "+((document.querySelector("script[src*='bench.js']")||{src:""}).src.split("v=")[1]||"")); if(this.err) o.push("エラー: "+this.err); o.push("");
  for(const r of this.rows) o.push(`${r.n}\n   平均 ${f(r.fps)} fps / 遅いほう 1% ${f(r.low)} fps / GPU ${f(r.gpu,1)} ms / 計算と描画の指示 ${f(r.cpu,1)} ms / ${r.w}×${r.h}${r.pv?" / PV "+r.pv:""} / 描画命令 ${r.calls}・三角形 ${f(r.tri/1e4)} 万 / 絵 ${r.tex}・形 ${r.geo} / JS ${f(r.heap)} MB`); return o.join("\n"); },
 show(){ const f=(v,n=0)=>v==null||!isFinite(v)?"-":v.toFixed(n), c=v=>v>=55?"#34d399":v>=30?"#fbbf24":"#f87171"; this.panel(`<b>重さの計測</b><br><span style="color:#a8a29e">${this.gl().replace(/[<>&]/g,"")}</span><table style="border-collapse:collapse;margin:8px 0">${["場面","平均 fps","遅いほう 1%","GPU ms","計算 ms"].map(t=>`<th style="text-align:left;padding:2px 10px 2px 0;font-weight:600">${t}</th>`).join("")}${this.rows.map(r=>`<tr><td style="padding:2px 10px 2px 0">${r.n}</td><td style="color:${c(r.fps)}">${f(r.fps)}</td><td>${f(r.low)}</td><td>${f(r.gpu,1)}</td><td>${f(r.cpu,1)}</td></tr>`).join("")}</table><span id="bench-note" style="color:#a8a29e"></span> <button type="button" class="btn" style="padding:4px 12px;font-size:12px" onclick="Bench.copy()">結果をコピー</button> <button type="button" class="btn" style="padding:4px 12px;font-size:12px" onclick="Bench.panel('')">閉じる</button>`); },
 copy(){ const ok=()=>toast("計測の結果をコピーしました","#34d399"); try{ navigator.clipboard.writeText(this.text).then(ok,()=>this.dl()); }catch(e){ this.dl(); } },
 dl(){ const a=document.createElement("a"); a.href=URL.createObjectURL(new Blob([this.text],{type:"text/plain"})); a.download="bench.txt"; a.click(); },
 /* デスクトップ版: exe と同じフォルダーへ */
 async save(){ if(location.protocol!=="app:") return; try{ const r=await fetch("/__bench",{method:"POST",body:this.text}), e=document.getElementById("bench-note"); if(e) e.textContent=r.ok? "「計測結果.txt」に保存しました。" : ""; }catch(e){} }
};
/* 走行中の重さの記録 (デスクトップ版だけ): 10 秒ごとに 1 行、exe と同じフォルダーの「重さの記録.txt」へ。この PC の中に残るだけで、どこにも送らない */
const PerfLog={ L:[], n:0, t0:0, tS:0, d:[], g:[], js:0, c0:0, last:0, gl:-1,
 on(){ return location.protocol==="app:"||/[?&]perflog\b/.test(location.search); },
 begin(){ this.c0=performance.now(); },
 end(t){ const now=performance.now(), j=now-this.c0; Perf.js+=(j-Perf.js)*.05; if(!this.on()||Bench.on) return; if(this.last&&t-this.last<2000) this.d.push(t-this.last); this.last=t; this.js+=j; if(DynRes.last!==this.gl){ this.gl=DynRes.last; if(this.gl>0) this.g.push(this.gl); }
  if(!this.t0){ this.t0=now; this.tS=now; } if(now-this.t0<10000||this.d.length<5) return; const so=a=>a.slice().sort((x,y)=>x-y), d=so(this.d), g=so(this.g), T=this.d.reduce((a,b)=>a+b,0), r=View.renderer, es=Engine.st||{}, f=(v,n=1)=>v==null||!isFinite(v)?"-":v.toFixed(n);
  this.L.push([new Date().toTimeString().slice(0,8),f(es.km,1)+" km","視点"+View.cam,f(1000*this.d.length/T)+" fps","遅い5% "+f(1000/d[Math.floor(d.length*.95)])+" fps","最長 "+f(d[d.length-1],0)+" ms","GPU "+f(g[g.length>>1])+" ms","計算 "+f(this.js/this.d.length)+" ms",r.domElement.width+"×"+r.domElement.height,GFX.pv()?"PV "+["そのまま","中","軽い","最軽"][GFX.pvLevel()]:GFX.key(),"細かさ "+Math.round((DynRes.sr()?PVSR.k:DynRes.s)*100)+"%","形 "+r.info.memory.geometries+"・絵 "+r.info.memory.textures].join(" | ")); if(this.L.length>720) this.L.shift();
  this.d=[]; this.g=[]; this.js=0; this.t0=now; if(now-this.tS>25000||this.L.length<3){ this.tS=now; this.save(); } },
 text(){ const v=(document.querySelector("script[src*='bench.js']")||{src:""}).src.split("v=")[1]||""; return ["BWSC 3D Simulator 走行中の重さ  "+new Date().toLocaleString("ja-JP"),"GPU: "+Bench.gl()+(DynRes.tq?"":" (GPU の時間は測れない)"),"画面: "+screen.width+"×"+screen.height+" ×"+(devicePixelRatio||1)+"  CPU "+(navigator.hardwareConcurrency||"?")+" スレッド  メモリ "+(navigator.deviceMemory||"?")+" GB  画質 "+P.gfx+"  PV の重さ "+P.pvLv+"  細かさ "+P.srQ+"  版 "+v,""].concat(this.L).join("\n"); },
 save(){ if(location.protocol!=="app:") return; fetch("/__perflog",{method:"POST",body:this.text()}).catch(()=>{}); },
};
