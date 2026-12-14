"use strict";
/* ============ 画面のちらつきの調査 (?debug のときだけ) ============
 1 コマごとに: 画面の明るさ (描いた直後の絵を縮小して読む)・CPU / GPU の時間・描画の数・視点・カット、
 そのコマに起きたこと (解像度の変更・映り込みの作り直し・材質の作り直し・ウインカーのリレー・道の追加 など) を記録する。
 明るさが急に落ちたコマは前後の縮小画像も残す。右上の「ログを保存」で JSON を書き出す。
 画面左下のコマ番号は、録画とログを突き合わせるため (録画で暗いのにログの明るさが普通なら、描いた絵ではなく画面への表示の問題) */
const FlickDbg={
 on:/[?&]debug\b/.test(location.search), MAX:6000, rows:[], marks:[], thumbs:{}, ev:[], n:0, recent:[],
 push(s){ if(this.on) this.ev.push(s); },
 /* いま描いている場面の太陽 (いちばん強い平行光源) と空の光 */
 lights(){ const S=this.scene; if(!S) return {}; if(this._ls!==S){ this._ls=S; this._lc={}; S.traverse(o=>{ if(o.isDirectionalLight&&(!this._lc.sun||o.intensity>this._lc.sun.intensity)) this._lc.sun=o; if(o.isHemisphereLight&&!this._lc.hemi) this._lc.hemi=o; }); } return this._lc; },
 init(){
  if(!this.on||this._init) return; this._init=true;
  const el=document.createElement("div"); el.id="fdbg";
  el.style.cssText="position:fixed;right:6px;top:6px;z-index:100000;font:11px/1.35 monospace;color:#e8e8e8;background:rgba(0,0,0,.72);padding:6px 8px;border:1px solid #555;border-radius:4px;min-width:210px;pointer-events:auto";
  el.innerHTML='<div class="fd-t">debug</div><div class="fd-b" style="margin-top:4px;display:flex;flex-wrap:wrap;gap:3px"></div>';
  document.body.appendChild(el); this.el=el; this.txt=el.querySelector(".fd-t");
  /* その場で切り替えて、ちらつき (右の「明暗のゆれ」) が消えるか見る。押した時刻はログにも残る */
  const B=el.querySelector(".fd-b"), btn=(lab,fn)=>{ const b=document.createElement("button"); b.type="button"; b.textContent=lab; b.style.cssText="font:inherit;padding:2px 6px;cursor:pointer";
   b.addEventListener("click",e=>{ e.stopPropagation(); const s=fn(); if(s!=null){ b.textContent=lab+": "+s; this.push("TOGGLE "+lab+" "+s); } }); B.appendChild(b); return b; };
  btn("ログを保存",()=>{ this.save(); return null; });
  const mats=()=>this.scene&&this.scene.traverse(o=>{ if(o.material) [].concat(o.material).forEach(m=>m.needsUpdate=true); });
  btn("太陽光",()=>{ const L=this.lights().sun; if(!L) return "なし"; L.visible=!L.visible; mats(); return L.visible?"on":"off"; });
  btn("空の光",()=>{ const L=this.lights().hemi; if(!L) return "なし"; L.visible=!L.visible; mats(); return L.visible?"on":"off"; });
  btn("影",()=>{ const r=View.renderer; this.forceSM= this.forceSM==null? !r.shadowMap.enabled : !this.forceSM; r.shadowMap.enabled=this.forceSM; r.shadowMap.needsUpdate=true; mats(); return this.forceSM?"on":"off"; });
  btn("霧",()=>{ this.fogOff=!this.fogOff; return this.fogOff?"off":"on"; });   // 描く間だけ遠くへ (ほかの処理は霧があるものとして動く)
  btn("30コマ制限",()=>{ window.__noskip=!window.__noskip; return window.__noskip?"off":"on"; });
  btn("解像度自動",()=>{ P.dynRes= P.dynRes===false; return P.dynRes===false?"off":"on"; });
  btn("縮小画像",()=>{ this.noThumb=!this.noThumb; return this.noThumb?"off":"on"; });
  const fc=document.createElement("div"); fc.id="fdbg-n"; fc.style.cssText="position:fixed;left:6px;bottom:6px;z-index:100000;font:bold 22px monospace;color:#ff0;text-shadow:0 0 3px #000;pointer-events:none";
  document.body.appendChild(fc); this.fc=fc;
  this.cv=document.createElement("canvas"); this.cv.width=32; this.cv.height=18; this.cx=this.cv.getContext("2d",{willReadFrequently:true});
  this.tc=document.createElement("canvas"); this.tc.width=160; this.tc.height=90; this.tx=this.tc.getContext("2d");
  addEventListener("visibilitychange",()=>this.push("visibility "+document.visibilityState));
  addEventListener("resize",()=>this.push("window-resize "+innerWidth+"x"+innerHeight));
  this.info0={ua:navigator.userAgent,dpr:devicePixelRatio,screen:screen.width+"x"+screen.height,win:innerWidth+"x"+innerHeight,gfx:P.gfx,q:location.search,build:(document.body.innerHTML.match(/BUILD [\w-]+/)||[""])[0]};
  this.hook(); },
 wrap(obj,name,fn){ if(!obj||typeof obj[name]!=="function") return; const o=obj[name]; obj[name]=function(...a){ return fn.call(this,o,a); }; },
 hook(){ const F=this;
  const tryHook=()=>{ const R=typeof View!=="undefined"&&View.renderer; if(!R){ setTimeout(tryHook,300); return; }
   if(F._R===R) return; F._R=R;
   const gl=R.getContext(); F.gl=gl; F.tq=gl.getExtension&&gl.getExtension("EXT_disjoint_timer_query_webgl2"); F.qs=[];
   try{ const d=gl.getExtension("WEBGL_debug_renderer_info"); F.info0.gpu=d? gl.getParameter(d.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER); F.info0.webgl2=!!R.capabilities.isWebGL2; F.info0.timer=!!F.tq; }catch(e){}
   R.domElement.addEventListener("webglcontextlost",()=>F.push("CONTEXT-LOST"),false);
   R.domElement.addEventListener("webglcontextrestored",()=>F.push("context-restored"),false);
   F.wrap(R,"setSize",function(o,a){ F.push("setSize "+a[0]+"x"+a[1]); return o.apply(this,a); });
   F.wrap(R,"setPixelRatio",function(o,a){ F.push("setPixelRatio "+a[0]); return o.apply(this,a); }); };
  tryHook();
  if(typeof Post!=="undefined") this.wrap(Post,"render",function(o,a){ F.scene=a[1]; return F.frame(()=>o.apply(this,a),a[2]); });   // 描くところ (本線・予選のコース共通)
  this.wrap(View,"buildRoadChunk",function(o,a){ F.push("chunk "+Math.round(a[0])); return o.apply(this,a); });
  this.wrap(View,"lighten",function(o,a){ F.push("lighten"); return o.apply(this,a); });
  if(typeof EnvLight!=="undefined") this.wrap(EnvLight,"update",function(o,a){ const t0=this.t, r=o.apply(this,a); if(this.t!==t0) F.push("env-rebuild"); return r; });
  if(typeof Perf!=="undefined") this.wrap(Perf,"apply",function(o,a){ F.push("perf lv"+this.lv); return o.apply(this,a); });
  if(typeof Atmos!=="undefined"){ this.wrap(Atmos,"build",function(o,a){ F.push("atmos-build"); return o.apply(this,a); }); this.wrap(Atmos,"setCut",function(o,a){ F.push("atmos-cut "+a[0]); return o.apply(this,a); }); }
  if(typeof Post!=="undefined"){ this.wrap(Post,"build",function(o,a){ F.push("post-build"); return o.apply(this,a); }); this.wrap(Post,"depth",function(o,a){ F.push("dof-depth"); return o.apply(this,a); }); }
  if(typeof Snd!=="undefined") this.wrap(Snd,"relay",function(o,a){ F.push("relay "+(a[0]?"on":"off")); return o.apply(this,a); });
  if(typeof Demo!=="undefined"){ this.wrap(Demo,"shot",function(o,a){ const r=o.apply(this,a); F.push("shot "+(r&&r.kind)); return r; }); this.wrap(Demo,"go",function(o,a){ F.push("scene "+(a[0]&&(a[0].place||a[0].card))); return o.apply(this,a); }); }
 },
 /* 1 コマ: 描く処理 (Post.render) を包む */
 frame(fn,cam){
  const gl=this.gl, R=this._R, tq=this.tq; let q=null;
  if(tq&&typeof DynRes==="undefined"&&R&&R.capabilities.isWebGL2){   /* GPU の時間は解像度の自動調整 (DynRes) が測る (二重に測れない) */ try{ q=gl.createQuery(); gl.beginQuery(tq.TIME_ELAPSED_EXT,q); }catch(e){ q=null; } }
  if(R){ R.info.autoReset=false; R.info.reset(); }
  const fg=this.fogOff&&this.scene&&this.scene.fog, f0=fg? [fg.near,fg.far] : null; if(fg){ fg.near=1e6; fg.far=1e6+1; }   // 後処理の何回もの描画をまとめて数える
  const c0=performance.now(); let r;
  try{ r=fn(); } finally{ if(q){ try{ gl.endQuery(tq.TIME_ELAPSED_EXT); }catch(e){} } if(fg){ fg.near=f0[0]; fg.far=f0[1]; } }
  const c1=performance.now();
  try{ this.record(c0,c1,q,cam||View.camera); }catch(e){ console.error(e); }
  return r; },
 record(c0,c1,q,cam){
  const R=this._R; if(!R) return; const i=this.n++, V=View, es=typeof Engine!=="undefined"&&Engine.st, gl=this.gl;
  if(q) this.qs.push([q,i]);
  // GPU の時間 (数コマ遅れて分かる)
  if(this.tq) for(let k=this.qs.length-1;k>=0;k--){ const [qq,ii]=this.qs[k];
   if(gl.getQueryParameter(qq,gl.QUERY_RESULT_AVAILABLE)){ const ok=!gl.getParameter(this.tq.GPU_DISJOINT_EXT); const ns=gl.getQueryParameter(qq,gl.QUERY_RESULT); gl.deleteQuery(qq); this.qs.splice(k,1);
    const row=this.rows.find(x=>x[0]===ii); if(row) row[4]= ok? +(ns/1e6).toFixed(2) : -1; } }
  if(this.qs.length>60){ for(const [qq] of this.qs.splice(0,this.qs.length-60)) gl.deleteQuery(qq); }
  // 描いた直後の絵 (同じ処理の中なので読める) を 32×18 に縮めて明るさ
  let lum=-1, lmin=-1;
  try{ this.cx.drawImage(R.domElement,0,0,32,18); const d=this.cx.getImageData(0,0,32,18).data; let s=0, mn=255;
   for(let k=0;k<d.length;k+=4){ const y=0.2126*d[k]+0.7152*d[k+1]+0.0722*d[k+2]; s+=y; if(y<mn) mn=y; } lum=+(s/(d.length/4)).toFixed(1); lmin=Math.round(mn); }catch(e){}
  const now=performance.now(), dt=this._last? +(now-this._last).toFixed(1) : 0; this._last=now;
  if(this.forceSM!=null) R.shadowMap.enabled=this.forceSM;
  const inf=R.info, prog=inf.programs? inf.programs.length : 0;
  const LL=this.lights(), SL=LL.sun, HL=LL.hemi, sd=SL? SL.position.clone().sub(SL.target.position).normalize() : null;
  const light=[SL?+SL.intensity.toFixed(3):0,HL?+HL.intensity.toFixed(3):0,sd?+sd.x.toFixed(3):0,sd?+sd.y.toFixed(3):0,sd?+sd.z.toFixed(3):0,R.shadowMap.enabled?1:0,SL&&SL.castShadow?1:0,+R.toneMappingExposure.toFixed(3),typeof ATM_U!=="undefined"?ATM_U.atmA.w:-1,this.scene&&this.scene.fog?Math.round(this.scene.fog.far):0];
  // 状態の変化を拾う
  const st={pr:R.getPixelRatio(),w:R.domElement.width,h:R.domElement.height,sm:R.shadowMap.enabled,prog,tex:inf.memory.textures,geo:inf.memory.geometries,gk:GFX.key(),down:GFX.down,far:Math.round(cam.far),near:+cam.near.toFixed(2),
   env:this.scene&&this.scene.environment? (this.scene.environment.uuid||"").slice(0,6) : "-",dof:!!(Post.dofP&&Post.dofP.enabled),post:Post.want(),sig:es?es.signal:0,cam:V.cam,res:typeof DynRes!=="undefined"?DynRes.s:1};
  const p=this._st||{}; for(const k of Object.keys(st)){ if(p[k]!==st[k]&&this._st) this.ev.push(k+" "+p[k]+"→"+st[k]); } this._st=st;
  let gv=0; const gl0=V.car&&V.car.userData.glare; if(gl0) for(const g of gl0) if(g.sp.visible) gv++;
  const sh=typeof Demo!=="undefined"&&Demo.on&&Demo.sh? Demo.sh.kind : "";
  const row=[i,Math.round(now),dt,+(c1-c0).toFixed(1),typeof DynRes!=="undefined"&&DynRes.tq? +DynRes.last.toFixed(2) : null,lum,lmin,inf.render.calls,inf.render.triangles,V.cam,sh,+cam.fov.toFixed(1),gv,es?+(es.v*3.6).toFixed(0):0,this.ev.length? this.ev.join(" | ") : "",light];
  this.ev=[];
  this.rows.push(row); if(this.rows.length>this.MAX) this.rows.splice(0,this.rows.length-this.MAX);
  // 急に暗くなったコマ: 直前 10 コマの中央値の 6 割を切ったら印。前後の縮小画像を残す
  const rc=this.recent; const med=rc.length? rc.slice().sort((a,b)=>a-b)[rc.length>>1] : lum;
  if(lum>=0){ rc.push(lum); if(rc.length>10) rc.shift(); }
  const dark= lum>=0&&med>20&&lum<med*0.6;
  if(dark){ this.marks.push(i); this.keepUntil=i+2; }
  this._prevThumb=this._curThumb; this._curThumb=null;
  if(!this.noThumb&&(dark||(this.keepUntil!=null&&i<=this.keepUntil)||i%150===0)){ try{ this.tx.drawImage(R.domElement,0,0,160,90); const u=this.tc.toDataURL("image/jpeg",0.6); this.thumbs[i]=u; if(dark&&this._prevU) this.thumbs[i-1]=this._prevU; }catch(e){} }
  if(!this.noThumb&&!dark&&!(this.keepUntil!=null&&i<=this.keepUntil)){ if(i%2===0){ try{ this.tx.drawImage(R.domElement,0,0,160,90); this._prevU=this.tc.toDataURL("image/jpeg",0.5); }catch(e){} } }
  const ks=Object.keys(this.thumbs); if(ks.length>400) for(const k of ks.slice(0,ks.length-400)) delete this.thumbs[k];
  if(this.fc) this.fc.textContent="F"+i;
  if(this.txt&&i%6===0){ const g=this.rows.slice(-30).map(r=>r[4]).filter(x=>x>0), ga=g.length? (g.reduce((a,b)=>a+b,0)/g.length).toFixed(1) : (this.tq?"…":"n/a");
   const L=this.rows.slice(-30).map(r=>r[5]).filter(x=>x>=0); let jd=0; for(let k=1;k<L.length;k++) jd+=Math.abs(L[k]-L[k-1]); const jit=L.length>2? (jd/(L.length-1))/Math.max(1,L.reduce((a,b)=>a+b,0)/L.length)*100 : 0;
   this.txt.innerHTML=`明暗のゆれ <b style="color:${jit>8?"#f66":"#6f6"}">${jit.toFixed(1)} %</b> (直近 30 コマ)<br>F${i}  ${dt.toFixed(0)}ms/コマ<br>CPU ${(c1-c0).toFixed(1)} ms ・ GPU ${ga} ms<br>明るさ ${lum} (最小 ${lmin})<br>暗いコマ ${this.marks.length}<br>${st.gk}${st.down?" (自動で下げた)":""} pr${st.pr} ${st.w}×${st.h}<br>描画 ${inf.render.calls} 回 ・ 材質 ${prog}`; }
 },
 save(){
  const out={info:this.info0,cols:["frame","t","dt_ms","cpu_ms","gpu_ms","lum","lum_min","calls","tris","cam","shot","fov","glare_on","kmh","events","light:[sunI,hemiI,dx,dy,dz,shadowMap,castShadow,exposure,atmW,fogFar]"],rows:this.rows,dark:this.marks,thumbs:this.thumbs};
  const b=new Blob([JSON.stringify(out)],{type:"application/json"}), a=document.createElement("a");
  a.href=URL.createObjectURL(b); a.download="flicker-log-"+new Date().toISOString().replace(/[:.]/g,"-").slice(0,19)+".json"; document.body.appendChild(a); a.click(); setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },1000); },
};
if(FlickDbg.on){ if(document.readyState==="loading") document.addEventListener("DOMContentLoaded",()=>FlickDbg.init()); else FlickDbg.init(); }
