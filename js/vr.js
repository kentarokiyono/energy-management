"use strict";
/* ============ VR (ヘッドセット。WebXR) ============
 パソコンの Chrome / Edge でヘッドセット (Quest Link・SteamVR など) をつないでいるとき、一時停止の画面の「VR で走る」から入る。
 ・コックピット (ドライバーの視点) に座る。頭の動きはそのまま。車の情報はハンドルの液晶とコックピットの中だけ
 ・操作: ハンコン・ゲームパッド・キーボードに加えて、ヘッドセットのコントローラー (Quest の Touch など) でも運転できる。最後に触った方を使う
    左スティック = ハンドル、右トリガー = アクセル、左トリガー = ブレーキ、A = 回生、B = 停車メニュー、X = 液晶のページ、Y = 頭の位置を合わせ直す、
    左右のグリップ = ウインカー、左スティック押し込み = ハザード、右スティック 上下 = アクセル開度を保ったまま増減・左 = 出力モード、右スティック押し込み = 一時停止
    XR の入力を標準配置のゲームパッドの形に直して Pad (js/pad.js) に渡すので、メニューの操作もゲームパッドと同じ
 ・画面のメニュー・お知らせ・乗降の手順は、目の前の板に描く (ヘッドセットの中では HTML が見えないため)
 ・描き方: ゲームの視点の位置と向きを「台」(rig) に移し、台の上の VR 用のカメラにヘッドセットの頭の動きを足す。ポストプロセスは使わない
 ・軽い画質 (P.vrLight): 影なし・解像度 0.8 倍・視界の端を粗く・新しく作る景色と草を少なく・雲を軽く。抜けると元に戻る
 ・毎コマの回し方: VR の間はヘッドセットの描画の周期 (renderer.setAnimationLoop) で main の loop を呼ぶ */
const VR={
 supported:false, session:null, rig:null, seat:null, cam:null, inFrame:false, drew:false, use:false, starting:false, want:0,
 head:{p:new THREE.Vector3(),q:new THREE.Quaternion(),sp:new THREE.Vector3(),sq:new THREE.Quaternion(),ok:false}, _pad:null, _real:null, _hands:0, keep:null,
 on(){ return !!this.session; },
 light(){ return !!this.session&&P.vrLight!==false; },
 async check(){ try{ if(navigator.xr&&navigator.xr.isSessionSupported) this.supported=await navigator.xr.isSessionSupported("immersive-vr"); }catch(e){} this.btn(); },
 btn(){ const b=document.getElementById("vr-btn"); if(!b) return; b.style.display=this.supported||this.session?"":"none"; b.textContent=I18N.t(this.session?"🥽 VR を終わる":"🥽 VR で走る (ヘッドセット)"); },
 toggle(){ if(this.session) this.session.end(); else this.start(); },
 async start(){
  if(this.session||this.starting) return; if(!navigator.xr){ toast("このブラウザは VR に対応していません","#f59e0b"); return; }
  if(!running||Test.active){ toast("VR は本戦の走行中に使えます","#f59e0b"); return; }
  this.starting=true; let s=null; const R=View.renderer;
  try{ s=await navigator.xr.requestSession("immersive-vr",{optionalFeatures:["local-floor"]});
   R.xr.setReferenceSpaceType("local"); R.xr.setFramebufferScaleFactor(P.vrLight!==false?0.8:1);
   R.setAnimationLoop((t)=>this.frame(t));   // 始まる前に登録する。始まった後に登録すると、three.js が画面用の周期でも同じ関数を回し、二重に計算して描いてしまう
   await R.xr.setSession(s);
  }catch(e){ this.starting=false; R.setAnimationLoop(null); if(s) s.end().catch(()=>{}); toast("VR を始められません: "+escHtml(String(e.message||e)).slice(0,60),"#f59e0b"); return; }
  this.starting=false; this.session=s; this.use=false; this._real=null; this._hands=0; this.head.ok=false; this._vis=false;
  if(!this.rig){ this.rig=new THREE.Group(); this.seat=new THREE.Group(); this.cam=new THREE.PerspectiveCamera(70,1,0.1,3000); this.seat.add(this.cam); this.rig.add(this.seat);
   this.dot=new THREE.Mesh(new THREE.RingGeometry(0.008,0.013,24),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.85,depthTest:false,depthWrite:false,fog:false,toneMapped:false})); this.dot.renderOrder=99998; this.dot.frustumCulled=false; this.seat.add(this.dot);   // dot: 乗降・車外の照準
   this.board.build(this.rig); }
  this.seat.position.set(0,0,0); this.seat.rotation.set(0,0,0); View.cam=2;
  s.addEventListener("end",()=>this.end());
  s.addEventListener("visibilitychange",()=>this.vis(s.visibilityState)); this.vis(s.visibilityState);
  this.setLight(true);
  if(paused) togglePause(); this.btn();
  this.want=performance.now()+1500;   // かぶり直す間をおいて、頭の位置を合わせる
  toast("VR: Y キーかコントローラーの Y で頭の位置を合わせ直せます","#34d399"); },
 end(){ if(!this.session) return; const R=View.renderer; this.setLight(false); this.session=null; this.use=false; R.setAnimationLoop(null); R.xr.enabled=false;
  if(this.rig&&this.rig.parent) this.rig.parent.remove(this.rig);
  if(Pad.on&&Pad.index==="vr") Pad.release();
  setTimeout(()=>{ if(!this.session) dispatchEvent(new Event("resize")); },0);   // VR の間に窓の大きさが変わっていたら合わせる
  this.btn();
  if(running){ if(!paused&&!modalPause&&!Test.active) togglePause(); lastT=performance.now(); requestAnimationFrame(loop); } },   // 抜けたら一時停止 (画面に向き直るまで走らせない)
 /* ヘッドセットのメニューを開いた・外した: 操作が届かないので一時停止 */
 vis(v){ if(v==="visible") this._vis=true; else if(this._vis){ this._vis=false; if(running&&!paused&&!modalPause) togglePause(); } },
 setLight(on){
  if(on&&P.vrLight!==false){ this.keep={cut:null}; if(typeof Atmos!=="undefined"&&Atmos.canCut()){ this.keep.cut=Atmos.cut; Atmos.setCut(2); }
   this.keep.sh=[View.sunLight,View.farSun].filter(l=>l&&l.castShadow); for(const l of this.keep.sh) l.castShadow=false;
   const L=this.session.renderState.baseLayer; if(L&&"fixedFoveation" in L){ try{ L.fixedFoveation=1; }catch(e){} } }
  else if(!on&&this.keep){ for(const l of this.keep.sh) l.castShadow=true; if(this.keep.cut!=null) Atmos.setCut(this.keep.cut); this.keep=null; }
  else return;
  if(typeof Grass!=="undefined") Grass._gfx=null; },   // 草を今の量で置き直す
 /* 1 コマ (ヘッドセットの周期) */
 frame(t){
  if(!this.session) return;
  if(!running||Test.active){ this.session.end(); return; }   // メニュー・結果・ヒドゥンバレーは画面で
  this.drew=false; this.inFrame=true;
  try{ this.poll(); Pad.tick(); this.board.tick(t); loop(t); if(!this.drew&&running&&!Test.active) this.draw(View.scene,View.camera); }   // 一時停止・打ち合わせの間も、頭の動きに合わせて描き続ける
  finally{ this.inFrame=false; } },
 draw(scene,cam){
  if(!this.session||!this.inFrame) return; this.drew=true; const R=View.renderer, C=this.cam;
  if(this.rig.parent!==scene) scene.add(this.rig);
  this.rig.position.copy(cam.position); this.rig.quaternion.copy(cam.quaternion); C.near=cam.near; C.far=cam.far;
  this.dot.visible=this.head.ok&&Pad.crew(); if(this.dot.visible){ const l=this.head.l||(this.head.l=new THREE.Vector3()); this.dot.position.copy(l.set(0,0,-1.2)).applyQuaternion(this.head.sq).add(this.head.sp); this.dot.quaternion.copy(this.head.sq); }
  C.position.set(0,0,0); C.quaternion.identity(); this.rig.updateMatrixWorld(true);
  R.xr.enabled=true; try{ R.render(scene,C); } finally{ R.xr.enabled=false; }   // ほかの描画 (後方カメラ・映り込み) に頭の視点を使わせない
  const E=R.xr.getCamera(C).cameras, H=this.head; if(!E||E.length<2) return;
  const a=this._a||(this._a=new THREE.Vector3()), s=this._s||(this._s=new THREE.Vector3()); E[0].matrixWorld.decompose(H.p,H.q,s); a.setFromMatrixPosition(E[1].matrixWorld); H.p.add(a).multiplyScalar(0.5); H.ok=true;
  H.sp.copy(H.p); this.seat.worldToLocal(H.sp); this.seat.getWorldQuaternion(H.sq).invert().multiply(H.q);   // 座席から見た頭 (照準に使う)
  if(this.want&&performance.now()>=this.want){ this.want=0; this.align(); } },
 /* 合わせ直し: 今の頭の位置と横の向きを、座席の基準 (ドライバーの頭) に合わせる */
 recenter(){ if(this.session) this.want=1; },
 align(){ const q=this.seat.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.head.q), p=this.seat.worldToLocal(this.head.p.clone());
  const f=new THREE.Vector3(0,0,-1).applyQuaternion(q), y=Math.hypot(f.x,f.z)>0.2? Math.atan2(-f.x,-f.z) : 0;
  this.seat.rotation.set(0,-y,0); this.seat.position.copy(p.applyAxisAngle(new THREE.Vector3(0,1,0),-y)).negate(); this.seat.updateMatrixWorld(true); },
 /* 乗降・車外: 顔を向けた所を狙う */
 aim(rc){ if(!this.session||!this.head.ok) return false; rc.set(this.head.p,new THREE.Vector3(0,0,-1).applyQuaternion(this.head.q)); return true; },
 /* ---------- コントローラー ---------- */
 pad(){ return this.session&&this.use? this._pad : null; },
 poll(){
  const h={}; for(const s of this.session.inputSources||[]) if(s.gamepad&&(s.handedness==="left"||s.handedness==="right")) h[s.handedness]=s.gamepad;
  const n=(h.left?1:0)+(h.right?1:0), B=(g,i)=>g&&g.buttons[i]||null, V=(g,i)=>{ const b=B(g,i); return b?(b.value||(b.pressed?1:0)):0; }, X=(g)=>g? (g.axes.length>=4? [g.axes[2]||0,g.axes[3]||0] : [g.axes[0]||0,g.axes[1]||0]) : [0,0];
  const l=X(h.left), r=X(h.right), v=new Array(17).fill(0);
  v[0]=V(h.right,4); v[1]=V(h.right,5); v[2]=V(h.left,4); v[3]=V(h.left,5); v[4]=V(h.left,1); v[5]=V(h.right,1); v[6]=V(h.left,0); v[7]=V(h.right,0); v[9]=V(h.right,3); v[10]=V(h.left,3);
  if(!Pad.menu()&&!Pad.crew()){ if(Math.abs(r[1])>0.55&&Math.abs(r[1])>Math.abs(r[0])) v[r[1]<0?12:13]=1; else if(r[0]<-0.8&&Math.abs(r[1])<0.4) v[14]=1; }
  const act=v.some(x=>x>0.3)||Math.max(...l.map(Math.abs),...r.map(Math.abs))>0.4;
  /* 最後に触った方を使う: ハンコン・ゲームパッドを動かしたら、そちらへ戻す */
  if(act) this.use=true;
  else if(this.use){ let k=null; for(const g of navigator.getGamepads?navigator.getGamepads():[]) if(g&&g.connected){ k=[g.index,...g.axes,...g.buttons.map(b=>b.value)]; const o=this._real; if(o&&o.length===k.length&&o[0]===k[0]&&k.some((x,i)=>i&&Math.abs(x-o[i])>0.25)){ this.use=false; this._real=null; Pad.release(); return; } break; } if(!this._real||!k||this._real.length!==k.length) this._real=k; }
  if(this.use&&n<this._hands&&running&&!paused&&!modalPause){ togglePause(); toast("⚠ コントローラーが見えなくなりました","#f59e0b"); }   // 片方でも切れたら (電池・眠った) 止める
  this._hands=n;
  this._pad={id:"VR controller",index:"vr",vr:true,connected:true,mapping:"standard",axes:[l[0],l[1],r[0],r[1]],buttons:v.map(x=>({value:x,pressed:x>0.5}))}; },
 /* ---------- 目の前の板 (メニュー・お知らせ) ---------- */
 board:{
  W:1024, H:768, menu:null, note:null, t:0, key:"", nkey:"", sel:null,
  build(rig){ const mk=(w,h,mw,y,z)=>{ const c=document.createElement("canvas"); c.width=w; c.height=h; const x=new THREE.CanvasTexture(c); x.encoding=THREE.sRGBEncoding; x.minFilter=THREE.LinearFilter; x.generateMipmaps=false;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(mw,mw*h/w),new THREE.MeshBasicMaterial({map:x,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false})); m.position.set(0,y,z); m.renderOrder=99999; m.frustumCulled=false; m.visible=false; rig.add(m); return {c,g:c.getContext("2d"),x,m}; };
   this.menu=mk(this.W,this.H,1.15,-0.03,-1.35); this.note=mk(1024,190,1.05,0.28,-1.3); },
  shown(){ return Pad.menu()||Pad.tut(); },
  tick(t){ if(!this.menu) return; const show=this.shown(); this.menu.m.visible=show; if(t-this.t<200&&Pad.sel===this.sel) return; this.t=t; this.sel=Pad.sel;
   if(show) this.drawMenu(); this.drawNote(show); },
  txt(e){ if(e.tagName==="SELECT"){ const o=e.options[e.selectedIndex]; return "◀ "+(o?o.textContent.trim():"")+" ▶"; }
   if(e.tagName==="INPUT") return e.type==="range"? "◀ "+((e.labels&&e.labels[0]&&e.labels[0].textContent.trim())||e.title||"")+" "+e.value+" ▶" : (e.placeholder||e.value||e.title||"");
   const c=e.querySelector&&e.querySelector("input[type=checkbox]"), s=(e.innerText||e.textContent||"").replace(/\s+/g," ").trim()||e.title||e.getAttribute("aria-label")||(e.matches(".x")?"✕":""); return (c?(c.checked?"☑ ":"☐ "):"")+s; },
  /* いま開いている画面の、ボタン以外の文 */
  body(root){ const out=[], w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); let last=null, n;
   while((n=w.nextNode())&&out.length<60){ const s=n.nodeValue.replace(/\s+/g," ").trim(), p=n.parentElement; if(!s||!p||p.closest("button,select,script,style,label.chk,option")||!p.offsetParent&&getComputedStyle(p).position!=="fixed") continue;
    let b=p; while(b!==root&&/^inline/.test(getComputedStyle(b).display)) b=b.parentElement; if(b===last&&out.length) out[out.length-1]+=" "+s; else out.push(s); last=b; }
   return out; },
  wrap(g,s,w,max){ const L=[]; let a=""; for(const ch of s){ if(g.measureText(a+ch).width>w){ L.push(a); a=ch.trim(); if(L.length>=max) return L; } else a+=ch; } if(a) L.push(a); return L.slice(0,max); },
  root(it){ const id=["wheel-config","otp-pop","tilt-decide","stopmenu-overlay","ask-panel","map-ov","pause-overlay","ev-tut"].find(i=>Pad.vis(i)&&(i!=="pause-overlay"||paused)&&(i!=="map-ov"||document.getElementById(i).classList.contains("on"))); if(id) return document.getElementById(id);
   const e=document.querySelector("dialog[open]")||(it[0]&&(it[0].e.closest(".panel,.card2,.modal,[role=dialog]")||it[0].e.parentElement)); return e||null; },
  drawMenu(){
   let it=Pad.items(); const root=this.root(it); if(root) it=it.filter(i=>root.contains(i.e)); it=it.map(i=>({e:i.e,s:this.txt(i.e)})).filter(i=>i.s);
   const txt=root? this.body(root) : [], k=JSON.stringify([txt,it.map(i=>i.s),it.findIndex(i=>i.e===Pad.sel)]); if(k===this.key) return; this.key=k;
   const {g,x}=this.menu, W=this.W, H=this.H, F="'Noto Sans JP','Yu Gothic UI','Hiragino Sans',sans-serif"; g.textBaseline="middle";
   /* 文の行を先に決めて、中身の高さの板にする (上下の中央に置く) */
   const RH=64, foot=56, rows=Math.min(it.length,txt.length>3?6:9), max=H-foot-rows*RH-24, T=[]; let th=0;
   if(txt[0]){ g.font="bold 40px "+F; T.push([this.wrap(g,txt[0],W-80,1)[0]||"",40,1]); th=60; }
   g.font="30px "+F; for(const q of txt.slice(1)) for(const l of this.wrap(g,q,W-80,4)) if(th+42<=max){ T.push([l,30,0]); th+=42; }
   const HH=Math.min(H,th+rows*RH+foot+28), top=(H-HH)>>1, y0=top+th+22; let y=top+18;
   g.clearRect(0,0,W,H); g.fillStyle="rgba(16,19,22,.95)"; g.fillRect(0,top,W,HH); g.fillStyle="#d8b24a"; g.fillRect(0,top,W,6);
   for(const [l,z,b] of T){ const h=b?60:42; g.font=(b?"bold ":"")+z+"px "+F; g.fillStyle=b?"#f2f2ee":"#c6cacb"; g.fillText(l,40,y+h/2); y+=h; }
   const si=it.findIndex(i=>i.e===Pad.sel), st=clamp(si-(rows>>1),0,Math.max(0,it.length-rows));
   for(let j=0;j<rows;j++){ const i=it[st+j], yy=y0+j*RH, on=st+j===si; g.fillStyle=on?"#d8b24a":"rgba(255,255,255,.08)"; g.fillRect(32,yy,W-64,RH-8); g.fillStyle=on?"#14171a":"#f2f2ee"; g.font=(on?"bold ":"")+"32px "+F; g.fillText(this.wrap(g,i.s,W-110,1)[0]||"",54,yy+(RH-8)/2); }
   g.font="26px "+F; g.fillStyle="#9aa0a3"; g.fillText(I18N.t("左スティック: 選ぶ　A: 決定　B: 戻る")+(it.length>rows?`　${Math.max(1,si+1)}/${it.length}`:""),40,top+HH-foot/2);
   x.needsUpdate=true; },
  drawNote(menu){ const t=document.getElementById("toast"), a=[], now=performance.now(), L0=Radio.log[0]||"";
   if(L0!==this.rk){ const first=this.rk===undefined; this.rk=L0; if(L0&&!first){ const d=document.createElement("div"); d.innerHTML=L0; this.rt={s:d.textContent.replace(/\s+/g," ").trim(),t:now+(/ warn"/.test(L0)?14000:8000)}; } }   // 無線: 画面の表示と同じ長さ
   if(t&&+t.style.opacity>0&&t.textContent.trim()) a.push(t.textContent.trim()); else if(!menu&&this.rt&&now<this.rt.t) a.push(this.rt.s);
   if(!menu&&Pad.crew()&&Crew.ui){ const p=Crew.ui.prompt.textContent.trim(), nx=Crew.ui.root.querySelector("[data-now]"), step=nx?nx.textContent.replace(/^[^\p{L}\p{N}]+/u,"").trim():"";
    if(p) a.unshift(p.replace(/^E\s*[::]\s*/,"A: ")); else if(!a.length) a.push((step?I18N.t("次")+": "+step+"　／　":"")+I18N.t(Crew.phase==="outside"?"左スティック: 歩く　顔を向けて A: 操作":"顔を向けて A: 操作")); }
   const s=a.join("　／　"), N=this.note; N.m.visible=!!s; N.m.position.y=menu?0.47:0.27; if(s===this.nkey) return; this.nkey=s; if(!s) return;
   const {g,x,c}=N; g.clearRect(0,0,c.width,c.height); g.fillStyle="rgba(16,19,22,.88)"; g.fillRect(0,0,c.width,c.height); g.fillStyle="#f2f2ee"; g.font="42px 'Noto Sans JP','Yu Gothic UI','Hiragino Sans',sans-serif"; g.textBaseline="middle"; g.textAlign="center";
   const L=this.wrap(g,s,c.width-60,3); L.forEach((l,i)=>g.fillText(l,c.width/2,c.height/2+(i-(L.length-1)/2)*54)); x.needsUpdate=true; },
 },
};
addEventListener("keydown",e=>{ if((e.key||"").toLowerCase()==="y"&&VR.session) VR.recenter(); });
if(navigator.xr&&navigator.xr.addEventListener) navigator.xr.addEventListener("devicechange",()=>VR.check());   // 後からヘッドセットをつないだとき
setTimeout(()=>VR.check(),1500);
