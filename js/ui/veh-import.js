"use strict";
/* ============ 実車データの取り込み (車両・チームの設定 →「実車データ」) ============
 ・諸元 (vehicle-private.js): この端末に保存し、次に開いたときから使う (サーバーに置いたファイルがあればそちらが先)
 ・車体の外形 (STL): 裏のスレッド (js/pv-geometry-worker.js) で、走行中・傾けて充電の発電の倍率と前面投影面積を出す → 「使う」で設定へ
   STEP はコマンドで STL に直す: python3 analysis/import_private.py 車体.step (private/models/body.stl ができる)
 ・パネル: セルの枚数 × 1 枚の面積 → 発電の面積、セルの効率
 コマンドの解析 (analysis/eff-sens.js) へは、傾向タブの「コマンド用の設定を書き出す」で渡せる (ここで入れた値を含む) */
const VehImport={
 KEY:"bwsc_vehicle_private", GEO:"bwsc_vehgeo", busy:false, last:null, prog:"",
 stored(){ try{ return localStorage.getItem(this.KEY)||""; }catch(e){ return ""; } },
 geo(){ if(this.last) return this.last; try{ return this.last=JSON.parse(localStorage.getItem(this.GEO)||"null"); }catch(e){ return null; } },
 pick(accept,cb){ const f=document.createElement("input"); f.type="file"; f.accept=accept; f.onchange=()=>{ if(f.files&&f.files[0]) cb(f.files[0]); }; f.click(); },
 /* ---- 諸元 ---- */
 loadSpec(){ this.pick(".js,text/javascript",async(file)=>{ const t=await file.text();
  if(!/VEHICLE_PRIVATE/.test(t)){ toast("VEHICLE_PRIVATE がありません (vehicle-private.js を選んでください)","#ef4444"); return; }
  if(t.length>2e6){ toast("ファイルが大きすぎます","#ef4444"); return; }
  try{ localStorage.setItem(this.KEY,t); }catch(e){ toast("保存できません: "+escHtml(String(e.message||e)).slice(0,60),"#ef4444"); return; }
  toast("諸元を保存しました。開き直すと使います","#34d399"); Team.render("imp"); }); },
 clearSpec(){ try{ localStorage.removeItem(this.KEY); }catch(e){} toast("保存した諸元を消しました。開き直すと反映します","#9aa3b2"); Team.render("imp"); },
 /* ---- STL ---- */
 parseSTL(buf){ const dv=new DataView(buf); if(buf.byteLength>=84){ const n=dv.getUint32(80,true); if(84+n*50===buf.byteLength){ const T=new Float32Array(n*9); for(let t=0;t<n;t++) for(let k=0;k<9;k++) T[t*9+k]=dv.getFloat32(84+t*50+12+k*4,true); return T; } }
  const s=new TextDecoder().decode(buf); if(!/facet/.test(s)) throw new Error("STL として読めません"); const v=[]; const re=/vertex\s+(\S+)\s+(\S+)\s+(\S+)/g; let m; while((m=re.exec(s))) v.push(+m[1],+m[2],+m[3]); return Float32Array.from(v); },
 /* ルート上の走行の時刻 (Day1 8 時〜Day5 16 時を一定の割合で進む) と、その地点・時刻の過去の天気 (全部の年の平均) */
 async samples(){ await TrendLoad.load(); await Trend.loadHist(); const W=WEATHER_HIST, S={lat:[],lon:[],b:[],doy:[],h:[],dni:[],dhi:[]}, T=[]; for(let d=0;d<5;d++) for(let h=8.05;h<17;h+=0.1) T.push([d,h]);
  const L=W.loc.map(l=>l[0]), near=(km)=>{ let lo=0,hi=L.length-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(L[m]<=km) lo=m; else hi=m; } return km-L[lo]<L[hi]-km? lo : hi; };
  T.forEach(([d,h],n)=>{ const km=TOTAL_KM*n/T.length, p=profileAt(km), li=near(km), th=Math.floor((d+2)*24+h); let a=0,c=0,k=0;   // データは 8/22 0 時から、Day1 = 8/24
   for(const y in W.years){ const Y=W.years[y], x=Y.dni[li][th], z=Y.dhi[li][th]; if(x!=null&&z!=null){ a+=x; c+=z; k++; } }
   S.lat.push(p.lat); S.lon.push(p.lon); S.b.push(p.bearing); S.doy.push(PRO.dayOfYear+d); S.h.push(h); S.dni.push(k?a/k:0); S.dhi.push(k?c/k:0); });
  return S; },
 loadModel(){ this.pick(".stl,model/stl,application/sla,application/vnd.ms-pki.stl,.step,.stp",async(file)=>{
  if(/\.(step|stp)$/i.test(file.name)){ toast("STEP はコマンドで STL に直してください: python3 analysis/import_private.py 車体.step","#f59e0b"); return; }
  if(this.busy) return; this.busy=true; this.prog="読み込み中…"; Team.render("imp");
  try{ const tri=this.parseSTL(await file.arrayBuffer()); if(!tri.length) throw new Error("三角形がありません");
   this.prog="天気・ルートを準備中…"; Team.render("imp"); const samples=await this.samples();
   const fu=document.getElementById("vi-flipup"), fn=document.getElementById("vi-flipnose"), tl=document.getElementById("vi-tilt");
   const r=await new Promise((res,rej)=>{ const w=new Worker("js/pv-geometry-worker.js?v="+TrendLoad.ver());
    w.onmessage=(e)=>{ const m=e.data; if(m.t==="prog"){ this.prog=`${m.msg} ${(m.p*100).toFixed(0)} %`; const el=document.getElementById("vi-prog"); if(el) el.textContent=this.prog; } else { w.terminate(); m.t==="done"? res(m.r) : rej(new Error(m.msg)); } };
    w.onerror=(e)=>{ w.terminate(); rej(new Error(e.message||"計算でエラー")); };
    w.postMessage({t:"run",tri,samples,flipUp:!!(fu&&fu.checked),flipNose:!!(fn&&fn.checked),tilt:tl&&+tl.value||40},[tri.buffer]); });
   r.name=file.name.slice(0,80); r.ts=Date.now(); this.last=r; try{ localStorage.setItem(this.GEO,JSON.stringify(r)); }catch(e){}
   toast("外形から発電の倍率を出しました。「使う」で設定に入れます","#34d399"); }
  catch(e){ toast("外形を読めません: "+escHtml(String(e.message||e)).slice(0,80),"#ef4444"); }
  finally{ this.busy=false; this.prog=""; Team.render("imp"); } }); },
 /* 外形の結果・パネルの値を設定へ */
 apply(){ const r=this.geo(); if(!r) return; P.pvAltS=JSON.stringify(r.curve.map(x=>+x.toFixed(4))); P.pvTiltK=+r.tiltK.toFixed(4); P.frontal=+r.frontal.toFixed(4); if(typeof BODY_SHAPES!=="undefined"&&P.shape&&BODY_SHAPES[P.shape]) BODY_SHAPES[P.shape].frontal=P.frontal;
  toast("発電の倍率 (太陽の高さ別・傾けて) と前面投影面積を入れました","#34d399"); Team.saved(); },
 unapply(){ P.pvAltS=""; P.pvTiltK=1; toast("外形から出した発電の倍率を外しました","#9aa3b2"); Team.saved(); },
 applyPanel(){ const g=(id)=>{ const e=document.getElementById(id); return e? +e.value : NaN; }, n=g("vi-ncell"), a=g("vi-acell"), ef=g("vi-eff");
  if(!(n>0&&a>0)){ toast("セルの枚数と 1 枚の面積を入れてください","#ef4444"); return; }
  P.arrayArea=+(n*a/1e4).toFixed(4); if(ef>0&&ef<1) P.cellEff=ef; if(typeof refreshSliderLabel==="function"){ for(const id of ["arrayArea","cellEff"]){ const s=document.getElementById("sl-"+id); if(s){ s.value=P[id]; refreshSliderLabel(id); } } }
  toast(`発電の面積 ${P.arrayArea.toFixed(3)} m²${ef>0&&ef<1?`・セルの効率 ${(ef*100).toFixed(1)} %`:""}`,"#34d399"); Team.saved(); },
 /* ---- 画面 ---- */
 pane(){ const st=this.stored(), file=typeof VEH!=="undefined"&&VEH.active, from= window.__vehPrivStored? "この端末に保存した諸元" : file? "サーバーのファイル (js/data/vehicle-private.js)" : "なし (公開用の仮の値)";
  const r=this.geo(), f=(x,d=3)=>Number.isFinite(x)? x.toFixed(d) : "―", ic=(n)=>Team.ic(n), use=P.pvAltS&&r&&P.pvAltS===JSON.stringify(r.curve.map(x=>+x.toFixed(4)));
  return `<div class="team-sec">諸元 (vehicle-private.js)</div>
   ${Team.row("いま使っている諸元",from)}
   <div class="team-act"><button class="btn ana-sm" onclick="VehImport.loadSpec()">${ic("upload")}諸元を読み込む</button>${st?`<button class="btn ana-sm" onclick="VehImport.clearSpec()">${ic("x")}保存した諸元を消す</button>`:""}</div>
   <div class="dim team-note">この端末のブラウザに保存します (外へは送りません)。サーバーに js/data/vehicle-private.js があれば、そちらを使います。読み込んだら開き直してください。</div>
   <div class="team-sec">車体の外形 (STL)</div>
   <div class="team-row"><span class="lb">向き</span><span class="num"><label class="chk"><input type="checkbox" id="vi-flipup"> 上下を逆に</label> <label class="chk"><input type="checkbox" id="vi-flipnose"> 前後を逆に</label></span><span class="dim">長い向き = 前後、短い向き = 上下に自動でそろえる</span></div>
   <div class="team-row"><span class="lb">傾けて充電の角度</span><span class="num"><input type="number" class="team-num" id="vi-tilt" min="0" max="80" step="1" value="${r&&r.tilt||40}"> °</span><span class="dim">シェル (キャノピー込み) を長辺の軸で傾ける</span></div>
   <div class="team-act"><button class="btn ana-sm" ${this.busy?"disabled":""} onclick="VehImport.loadModel()">${ic("upload")}外形 (STL) を読み込む</button><span class="dim" id="vi-prog">${escHtml(this.prog)}</span></div>
   ${r? `${Team.row("ファイル",escHtml(r.name||"")+` (三角形 ${(r.tris||0).toLocaleString()})`,Team.when(r.ts))}
    ${Team.row("寸法 (長さ × 幅 × 高さ)",r.dims.map(x=>f(x,3)).join(" × ")+" m",r.warn?`<b class="bad">${escHtml(r.warn)}</b>`:"")}
    ${Team.row("前面投影面積",f(r.frontal,3)+" m²","横 "+f(r.side,2)+" m²・上 "+f(r.top,2)+" m²")}
    ${Team.row("セルを置ける上面",f(r.cellArea,2)+" m²","キャノピー "+f(r.canopyArea,2)+" m²")}
    ${Team.row("走行中 (平置き) の発電",f(r.drive,4)+" 倍","平らな板と比べて (影・面の向き・反射)")}
    ${Team.row("太陽の高さ別 (0〜80°)",r.curve.map(x=>f(x,3)).join(" "),"")}
    ${Team.row("傾けて充電",f(r.tiltK,4)+" 倍",`${r.tilt}°・高度 5〜25°`)}
    <div class="team-act"><button class="btn ana-sm" onclick="VehImport.apply()">${ic("check")}${use?"使っています (入れ直す)":"使う"}</button>${P.pvAltS?`<button class="btn ana-sm" onclick="VehImport.unapply()">${ic("x")}発電の倍率を外す</button>`:""}</div>` : ""}
   <div class="dim team-note">STEP はコマンドで: <code>python3 analysis/import_private.py 車体.step</code> (STL に直して同じ計算をします)。外形はこの端末から出しません。</div>
   <div class="team-sec">パネル</div>
   <div class="team-row"><span class="lb">セルの枚数 × 1 枚の面積</span><span class="num"><input type="number" class="team-num" id="vi-ncell" min="1" step="1" value="${Math.round(P.arrayArea/0.01533)}"> 枚 × <input type="number" class="team-num" id="vi-acell" min="1" step="0.1" value="153.3"> cm²</span><span class="dim">いま ${f(P.arrayArea,3)} m²</span></div>
   <div class="team-row"><span class="lb">セルの効率</span><span class="num"><input type="number" class="team-num" id="vi-eff" min="0.1" max="0.5" step="0.001" value="${P.cellEff}"></span><span class="dim">例: Maxeon Gen III 0.231〜0.243</span></div>
   <div class="team-act"><button class="btn ana-sm" onclick="VehImport.applyPanel()">${ic("check")}発電の面積・効率に入れる</button></div>`; },
};
