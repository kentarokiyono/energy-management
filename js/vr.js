"use strict";
/* ============ VR (ヘッドセット。WebXR) ============
 パソコンの Chrome / Edge でヘッドセット (Quest Link・SteamVR など) をつないでいるときは一時停止の画面の、Quest などの本体のブラウザでは走行画面の「VR で走る」から入る。
 本戦・入門・シナリオ・予選と車検 (ヒドゥンバレー)・イベントの 2 コースで使える
 ・コックピット (ドライバーの視点) に座る。頭の動きはそのまま。車の情報はハンドルの液晶とコックピットの中だけ
 ・操作: ハンコン・ゲームパッド・キーボードに加えて、ヘッドセットのコントローラー (Quest の Touch など) でも運転できる。最後に触った方を使う
    左スティック = ハンドル、右トリガー = アクセル、左トリガー = ブレーキ、A = 回生、B = 停車メニュー、X = 液晶のページ、Y = 頭の位置を合わせ直す、
    左右のグリップを短く押す = ウインカー、左右とも握り続ける = ハンドルをつかむ (両手を回した角度だけ切れる。片手だけ離しても、残りの手で回せる)、左スティック押し込み = ハザード、右スティック 上下 = アクセル開度を保ったまま増減・左 = 出力モード・右 = 前進 / 後退、右スティック押し込み = 一時停止
    P.vrSteer="tilt" なら、握らずにコントローラーを左右へ傾けても切れる (45° でいっぱい)
    XR の入力を標準配置のゲームパッドの形に直して Pad (js/pad.js) に渡すので、メニューの操作もゲームパッドと同じ
 ・画面のメニュー・お知らせ・乗降の手順は、目の前の板に描く (ヘッドセットの中では HTML が見えないため)
 ・描き方: ゲームの視点の位置と向きを「台」(rig) に移し、台の上の VR 用のカメラにヘッドセットの頭の動きを足す。ポストプロセスは使わない
 ・画質 (P.vrQ): 軽い = 解像度 0.8 倍・視界の端を粗く / 標準 = 1 倍 / くっきり = 1.2 倍。どれも影なし・新しく作る景色と草を少なく・雲を軽く。抜けると元に戻る
 ・毎コマの回し方: VR の間はヘッドセットの描画の周期 (renderer.setAnimationLoop) で main の loop を呼ぶ */
/* ヘッドセットの中では、ブラウザが画面用の描画の周期 (requestAnimationFrame) を止めることがある (Quest 本体のブラウザなど)。
 止まると、暗転 (Fade) などが終わらず、ボタンも受け付けないままになる。予約を控えておき、VR の間に止まっていたら VR のコマで進める */
const RafKeep={
 q:new Map(), n:0, stalled:false, R:window.requestAnimationFrame.bind(window), C:window.cancelAnimationFrame.bind(window),
 req(f){ const id=++this.n, e={f,t:performance.now(),r:0}; this.q.set(id,e); e.r=this.R(t=>{ this.stalled=false; if(this.q.delete(id)) f(t); }); return id; },
 cancel(id){ const e=this.q.get(id); if(e){ this.q.delete(id); this.C(e.r); } },
 /* VR のコマごと: 0.1 秒以上待たされている予約があれば、止まっているとみなして、いまある予約を 1 回ずつ実行する */
 run(t){ if(!this.q.size) return; if(!this.stalled){ const now=performance.now(); for(const e of this.q.values()) if(now-e.t>100){ this.stalled=true; break; } if(!this.stalled) return; }
  for(const [id,e] of [...this.q]) if(this.q.delete(id)){ this.C(e.r); try{ e.f(t); }catch(err){ console.error(err); } } },
};
window.requestAnimationFrame=(f)=>RafKeep.req(f); window.cancelAnimationFrame=(id)=>RafKeep.cancel(id);
const VR={
 supported:false, session:null, rig:null, seat:null, cam:null, inFrame:false, drew:false, use:false, starting:false, want:0,
 head:{p:new THREE.Vector3(),q:new THREE.Quaternion(),sp:new THREE.Vector3(),sq:new THREE.Quaternion(),ok:false}, _pad:null, _real:null, _hands:0, keep:null,
 HAND_MAX:Math.PI/2, held:false, handA:0, yk:0,   // 両手のハンドル: いっぱいまでの角度・つかんでいるか・いまの角度 (右 +)・画面のハンドルの角度
 on(){ return !!this.session; },
 light(){ return !!this.session&&this.q()!=="high"; },
 q(){ return this.SCALE[P.vrQ]? P.vrQ : "std"; },   // 画質: 軽い / 標準 / くっきり (解像度だけ上げる) / 高い (影・遠くの景色も)
 SCALE:{light:0.8,std:1,sharp:1.2,high:1}, FOV:{light:1,std:0.4,sharp:0.2,high:0},
 async check(){ try{ if(navigator.xr&&navigator.xr.isSessionSupported) this.supported=await navigator.xr.isSessionSupported("immersive-vr"); }catch(e){} this.btn(); },
 /* Quest などの本体のブラウザ: キーボードがなく一時停止の画面を開けないので、走行画面にも入口を出す */
 headset(){ return /OculusBrowser|Quest|Pico|Wolvic/i.test(navigator.userAgent); },
 hud(){ const h=document.getElementById("vr-hud"); if(h){ const s=this.supported&&!this.session&&this.headset()&&running&&!paused&&!Demo.on&&!Fade.busy?"":"none"; if(h.style.display!==s){ h.style.display=s; h.textContent=I18N.t("🥽 VR で走る"); } } },
 btn(){ this.hud(); this.steerBtn(); const b=document.getElementById("vr-btn"); if(!b) return; b.style.display=this.supported||this.session?"":"none"; b.textContent=I18N.t(this.session?"🥽 VR を終わる":"🥽 VR で走る (ヘッドセット)"); },
 toggle(){ if(this.session) this.session.end(); else this.start(); },
 async start(){
  if(this.session||this.starting) return; if(!navigator.xr){ toast("このブラウザは VR に対応していません","#f59e0b"); return; }
  if(!running||Demo.on){ toast("VR は走行中に使えます","#f59e0b"); return; }
  this.starting=true; let s=null; const R=View.renderer;
  try{ s=await navigator.xr.requestSession("immersive-vr",{optionalFeatures:["local-floor"]});
   R.xr.setReferenceSpaceType("local"); R.xr.setFramebufferScaleFactor(this.SCALE[this.q()]);
   R.setAnimationLoop((t,xf)=>this.frame(t,xf));   // 始まる前に登録する。始まった後に登録すると、three.js が画面用の周期でも同じ関数を回し、二重に計算して描いてしまう
   await R.xr.setSession(s);
  }catch(e){ this.starting=false; R.setAnimationLoop(null); if(s) s.end().catch(()=>{}); toast("VR を始められません: "+escHtml(String(e.message||e)).slice(0,60),"#f59e0b"); return; }
  this.starting=false; this.session=s; this.use=this.headset()&&!WheelLink.live(); this._real=null; this._hands=0; this.grip={}; this.held=false; this.handA=this.yk=0; this.head.ok=false; this._vis=false;
  if(!this.rig){ this.rig=new THREE.Group(); this.seat=new THREE.Group(); this.cam=new THREE.PerspectiveCamera(70,1,0.1,3000); this.seat.add(this.cam); this.rig.add(this.seat);
   this.dot=new THREE.Mesh(new THREE.RingGeometry(0.008,0.013,24),new THREE.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:0.85,depthTest:false,depthWrite:false,fog:false,toneMapped:false})); this.dot.renderOrder=99998; this.dot.frustumCulled=false; this.seat.add(this.dot);   // dot: 乗降・車外の照準
   this.gloves={left:this.glove(-1),right:this.glove(1)}; this.arms={left:this.arm(),right:this.arm()}; this.seat.add(this.gloves.left,this.gloves.right,this.arms.left,this.arms.right); this.board.build(this.rig); }
  this.seat.position.set(0,0,0); this.seat.rotation.set(0,0,0); View.cam=2;
  s.addEventListener("end",()=>this.end());
  s.addEventListener("visibilitychange",()=>this.vis(s.visibilityState)); this.vis(s.visibilityState);
  this.setLight(true);
  if(paused) togglePause(); this.btn();
  this.want=performance.now()+1500;   // かぶり直す間をおいて、頭の位置を合わせる
  toast(WheelLink.live()?"VR: PC のハンコンで運転します。△ で頭の位置を合わせ直せます":"VR: 左右のグリップを握るとハンドルをつかめます。Y で頭の位置を合わせ直せます","#34d399"); },
 end(){ if(!this.session) return; const R=View.renderer; this.setLight(false); this.session=null; this.use=this.held=false; this.handA=this.yk=0; R.setAnimationLoop(null); R.xr.enabled=false;
  if(this.rig&&this.rig.parent) this.rig.parent.remove(this.rig);
  if(Pad.on&&Pad.index==="vr") Pad.release();
  setTimeout(()=>{ if(!this.session) dispatchEvent(new Event("resize")); },0);   // VR の間に窓の大きさが変わっていたら合わせる
  this.btn();
  if(running){ if(!paused&&!modalPause) togglePause(); lastT=performance.now(); requestAnimationFrame(loop); } },   // 抜けたら一時停止 (画面に向き直るまで走らせない)
 /* ヘッドセットのメニューを開いた・外した: 操作が届かないので一時停止 */
 vis(v){ if(v==="visible") this._vis=true; else if(this._vis){ this._vis=false; if(running&&!paused&&!modalPause) togglePause(); } },
 setLight(on){
  if(on&&this.q()!=="high"){ this.keep={cut:null}; if(typeof Atmos!=="undefined"&&Atmos.canCut()){ this.keep.cut=Atmos.cut; Atmos.setCut(2); }
   this.keep.sh=[View.sunLight,View.farSun,Test.active&&Test.sun].filter(l=>l&&l.castShadow); for(const l of this.keep.sh) l.castShadow=false;
   const L=this.session.renderState.baseLayer; if(L&&"fixedFoveation" in L){ try{ L.fixedFoveation=this.FOV[this.q()]; }catch(e){} } }
  else if(!on&&this.keep){ for(const l of this.keep.sh) l.castShadow=true; if(Test.active&&Test.sun) Test.sun.castShadow=(GFX.PRESET[GFX.key()]||GFX.PRESET.high).shadow>0; if(this.keep.cut!=null) Atmos.setCut(this.keep.cut); this.keep=null; }
  else return;
  if(typeof Grass!=="undefined") Grass._gfx=null; },   // 草を今の量で置き直す
 /* 1 コマ (ヘッドセットの周期) */
 frame(t,xf){
  if(!this.session) return;
  if(!running){ this.session.end(); return; }   // メニュー・イベントの結果 (名前・QR) は画面で
  RafKeep.run(t); if(!this.session) return;
  this.drew=false; this.inFrame=true;
  try{ this.poll(xf); Pad.tick(); this.assist(t); this.board.tick(t); loop(t); if(!this.drew&&running) this.draw(...(Test.active? [Test.scene,Test.camera] : [View.scene,View.camera])); }   // 一時停止・打ち合わせの間も、頭の動きに合わせて描き続ける
  finally{ this.inFrame=false; } },
 /* 場面の切り替え中 (暗転・説明の札・操作の練習。札の裏で地点を移す) は、作っている途中の景色の代わりに、床の線だけの暗い部屋を見せる */
 cover(){ return typeof Fade!=="undefined"&&Fade.busy || !!P.event&&EventGame.cardOpen || typeof Lesson!=="undefined"&&Lesson.active&&!!Lesson.cardOpen; },
 void(){ if(this._void) return this._void; const s=new THREE.Scene(), c=new THREE.PerspectiveCamera(70,1,0.1,200); s.background=new THREE.Color(0x0b0d10).convertSRGBToLinear(); s.fog=new THREE.Fog(s.background.getHex(),4,30);
  const g=new THREE.GridHelper(80,80,0x3a3f46,0x23272c); s.add(g); s.add(new THREE.HemisphereLight(0xffffff,0x555555,1)); c.position.set(0,1.1,0); return this._void={scene:s,camera:c}; },
 /* 停車・夜営の枠 (画面の上) の早送りボタンは板に出ないので、A で押せるようにする */
 skip(){ const b=document.getElementById("stop-skip"); return !Pad.menu()&&!Pad.crew()&&!Pad.fading()&&Pad.vis("stop-overlay")&&!!b&&b.style.display!=="none"; },
 assist(t){ const W=!this.use&&WheelLink.driving()? WheelLink.gp() : null, use=this.use||!!W, D=W||this._pad, a=!!(use&&D&&D.buttons[0].pressed), e=a&&!this._a0&&!this._m0; this._a0=a; this._m0=Pad.menu()||Pad.crew()||Pad.fading();
  if(e&&this.skip()){ Engine.skipStop(); return; }
  const x=D?D.axes:[0,0,0,0], free=use&&!this._m0&&!paused, rv=free&&x[2]>0.8&&Math.abs(x[3])<0.4, b=free&&!!D&&D.buttons[1].pressed;
  if(rv&&!this._rv) toggleGear();   // 右スティックを右: 前進 / 後退 (停止中だけ)
  if(b&&!this._b0&&Test.active&&!P.event) Test.retry();   // 予選・車検の試験: B でやり直し
  this._rv=rv; this._b0=!!(D&&D.buttons[1].pressed);
  /* メニューでは、いつも 1 つ選んだ状態にする (板の中で、いまの位置と A で押すものが分かるように) */
  if(use&&Pad.on&&!Pad.sel&&Pad.menu()&&!Pad.fading()&&!Pad.vis("ev-card")&&t-(this._pk||0)>150){ this._pk=t; Pad.move(0,1); } },
 draw(scene,cam){
  if(!this.session||!this.inFrame) return; this.drew=true; const R=View.renderer, C=this.cam;
  if(this.cover()){ const V=this.void(); scene=V.scene; cam=V.camera; }
  if(this.keep&&this.keep.cut!=null&&Atmos.cut<2&&Atmos.canCut()) Atmos.setCut(2);   // 場面を作り直した後も、雲は軽いまま
  if(this.rig.parent!==scene) scene.add(this.rig);
  this.rig.position.copy(cam.position); this.rig.quaternion.copy(cam.quaternion); C.near=cam.near; C.far=cam.far;
  this.dot.visible=this.head.ok&&Pad.crew(); if(this.dot.visible){ const l=this.head.l||(this.head.l=new THREE.Vector3()); this.dot.position.copy(l.set(0,0,-1.2)).applyQuaternion(this.head.sq).add(this.head.sp); this.dot.quaternion.copy(this.head.sq); }
  C.position.set(0,0,0); C.quaternion.identity(); this.rig.updateMatrixWorld(true); this.hands();
  R.xr.enabled=true; try{ R.render(scene,C); } finally{ R.xr.enabled=false; }   // ほかの描画 (後方カメラ・映り込み) に頭の視点を使わせない
  const E=R.xr.getCamera(C).cameras, H=this.head; if(!E||E.length<2) return;
  const a=this._a||(this._a=new THREE.Vector3()), s=this._s||(this._s=new THREE.Vector3()); E[0].matrixWorld.decompose(H.p,H.q,s); a.setFromMatrixPosition(E[1].matrixWorld); H.p.add(a).multiplyScalar(0.5); H.ok=true;
  H.sp.copy(H.p); this.seat.worldToLocal(H.sp); this.seat.getWorldQuaternion(H.sq).invert().multiply(H.q);   // 座席から見た頭 (照準に使う)
  if(this.want&&performance.now()>=this.want){ this.want=0; this.align(); } },
 /* 合わせ直し: 今の頭の位置と横の向きを、座席の基準 (ドライバーの頭) に合わせる */
 recenter(){ if(this.session) this.want=1; },
 align(){ this.roll0={left:null,right:null}; const q=this.seat.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(this.head.q), p=this.seat.worldToLocal(this.head.p.clone());
  const f=new THREE.Vector3(0,0,-1).applyQuaternion(q), y=Math.hypot(f.x,f.z)>0.2? Math.atan2(-f.x,-f.z) : 0;
  this.seat.rotation.set(0,-y,0); this.seat.position.copy(p.applyAxisAngle(new THREE.Vector3(0,1,0),-y)).negate(); this.seat.updateMatrixWorld(true); },
 /* 乗降・車外: 顔を向けた所を狙う */
 aim(rc){ if(!this.session||!this.head.ok) return false; rc.set(this.head.p,new THREE.Vector3(0,0,-1).applyQuaternion(this.head.q)); return true; },
 /* ---------- コントローラー ---------- */
 /* 手の振動 (FFB から約 60 ms ごと)。side: 揺れの来る側の手を強く。片手に 1 つのモーターなので、強い揺れと細かい揺れをまとめる */
 rumble(strong,weak,ms,side){ const a=Math.min(1,Math.max(strong,weak*0.7)); if(!a&&!this._rum) return; this._rum=a;
  for(const s of this.session.inputSources||[]){ const g=s.gamepad, sd=s.handedness==="left"?-1:s.handedness==="right"?1:0; if(!g||!sd) continue; const p=side&&side!==sd? a*0.45 : a, h=g.hapticActuators&&g.hapticActuators[0];
   try{ if(h&&h.pulse) Promise.resolve(h.pulse(p,ms)).catch(()=>{}); else if(g.vibrationActuator&&g.vibrationActuator.playEffect) Promise.resolve(g.vibrationActuator.playEffect("dual-rumble",{startDelay:0,duration:ms,strongMagnitude:p,weakMagnitude:p})).catch(()=>{}); }catch(e){} } },
 pad(){ return this.session&&this.use? this._pad : null; },
 /* つかんだハンドル: 軸のまわりの手の角度の変わった分だけ回す。両手 = 左手から右手への向き、片手 = ハンドルの中心から見た手の向き */
 wheel(src,xf,V){
  const Y=View.yokeMesh, now=performance.now(), G=this.grip, on={}, P3={};
  const ok=running&&!paused&&(!modalPause||Pad.tut())&&!Pad.menu()&&!Pad.crew(), tap={left:0,right:0};
  for(const k of ["left","right"]){ const g=G[k]||(G[k]={t:0,on:false,drag:false}), d=V(src[k]&&src[k].gamepad,1)>0.5; on[k]=d;
   if(d&&!g.on){ g.t=now; g.drag=false; } else if(!d&&g.on&&!g.drag&&now-g.t<350) tap[k]=1;   // 短く押して離した = ウインカー
   g.on=d; }
  const R=View.renderer.xr, rs=xf&&R.getReferenceSpace? R.getReferenceSpace() : null;
  for(const k of ["left","right"]){ this.roll[k]=null; const s=src[k], sp=s&&(s.gripSpace||s.targetRaySpace), q=rs&&sp? xf.getPose(sp,rs) : null, m=this.gloves&&this.gloves[k]; if(m) m.visible=!!q&&(typeof Crew==="undefined"||!Pad.menu()); if(!q) continue;
   const a=q.transform.position, o=q.transform.orientation; if(m){ m.userData.p.set(a.x,a.y,a.z); m.userData.q.set(o.x,o.y,o.z,o.w); m.userData.on=on[k]; }
   P3[k]=new THREE.Vector3(a.x,a.y,a.z); const x=new THREE.Vector3(1,0,0).applyQuaternion(new THREE.Quaternion(o.x,o.y,o.z,o.w)); this.roll[k]=-Math.atan2(x.y,Math.hypot(x.x,x.z)); if(this.roll0[k]==null) this.roll0[k]=this.roll[k]; }
  if(!ok||!Y||!Y.parent||!on.left&&!on.right){ this.held=false; this._wm=null; return tap; }
  const start=!this.held&&on.left&&on.right&&P3.left&&P3.right&&P3.left.distanceTo(P3.right)>0.08;
  if(start){ this.held=true; this.handA=clamp(this.yk,-this.HAND_MAX,this.HAND_MAX); this._wm=null; for(const k of ["left","right"]){ const g=src[k].gamepad, ha=g.hapticActuators&&g.hapticActuators[0]; try{ if(ha&&ha.pulse) Promise.resolve(ha.pulse(0.4,40)).catch(()=>{}); }catch(e){} } }
  if(!this.held) return tap;
  for(const k of ["left","right"]) if(on[k]) G[k].drag=true;
  /* 手の位置をハンドルの面 (回す前の向き) の座標へ */
  const b=new THREE.Quaternion().setFromEuler(new THREE.Euler(Y.rotation.x,Y.rotation.y,0,Y.rotation.order)).invert(), cv=this.cover(), loc=(k)=>{ if(!on[k]||!P3[k]) return null; const p=this.seat.localToWorld(P3[k]); if(cv){ this.rig.worldToLocal(p); p.y+=0.35; return p; }   /* 練習中は車の外の部屋なので、体の前の同じ高さを中心に測る */ Y.parent.worldToLocal(p).sub(Y.position).applyQuaternion(b); return p; };
  const l=loc("left"), r=loc("right"); let mode=null, th=0;
  if(on.left&&on.right){ if(l&&r&&Math.hypot(r.x-l.x,r.y-l.y)>0.05){ mode="both"; th=Math.atan2(r.y-l.y,r.x-l.x); } }
  else { const p=l||r; if(p&&Math.hypot(p.x,p.y)>0.05){ mode=l?"left":"right"; th=Math.atan2(p.y,p.x); } }
  if(mode&&mode===this._wm){ let d=th-this._wt; d-=Math.PI*2*Math.round(d/(Math.PI*2)); this.handA=clamp(this.handA-d,-this.HAND_MAX,this.HAND_MAX); }
  this._wm=mode; this._wt=th;   // 手が見えない間は、そのままの角度を保つ
  return tap; },
 /* 傾きで操舵 (P.vrSteer="tilt"): コントローラーを左右へ傾けた角度 (見え始めと Y を押したときの持ち方が中立)。片手だけ傾けても、両手をそろえて傾けても同じだけ切れる */
 TILT_MAX:45, TILT_DEAD:3, roll:{left:null,right:null}, roll0:{left:null,right:null},
 tilt(){ if(P.vrSteer!=="tilt") return null; const v=["left","right"].filter(k=>this.roll[k]!=null).map(k=>(this.roll[k]-this.roll0[k])*180/Math.PI); if(!v.length) return null;
  const [a,b=0]=v, t=a*b<0? a+b : Math.abs(a)>Math.abs(b)? a : b, m=Math.max(0,Math.abs(t)-this.TILT_DEAD); return Math.sign(t)*Math.min(1,m/(this.TILT_MAX-this.TILT_DEAD)); },
 steerBtn(){ const b=document.getElementById("vr-steer-btn"); if(b){ b.style.display=this.session?"":"none"; { const w=document.getElementById("wl-btn"); if(w) w.style.display=this.session?"none":""; } b.textContent=I18N.t(P.vrSteer==="tilt"?"VR の操舵: コントローラーの傾き":"VR の操舵: スティック"); } const s=document.getElementById("vr-steer"); if(s) s.value=P.vrSteer==="tilt"?"tilt":"stick"; },
 setSteer(m){ P.vrSteer=m==="tilt"?"tilt":"stick"; this.roll0={left:null,right:null}; Settings.save(); this.steerBtn(); },
 /* 画面のハンドルの角度 [rad] (右 +)。つかんでいる間は手と同じ角度。離したら、ふだんの表示へ滑らかに戻す */
 yoke(z,dt){ if(!this.session) return z; if(WheelLink.driving()) return this.yk=WheelLink.s.h*WheelLink.s.d*Math.PI/360;   /* PC のハンコン: 実物と同じ角度 */ this.yk= this.held? this.handA : lerp(this.yk,z,clamp((dt||0.016)*8,0,1)); return this.yk; },
 /* 手袋 (握った形)。手の位置の目印 */
 glove(sd){ const g=new THREE.Group(), M=new THREE.MeshStandardMaterial({color:new THREE.Color(0x3d4349).convertSRGBToLinear(),roughness:0.85}), N=new THREE.MeshStandardMaterial({color:new THREE.Color(0xd8b24a).convertSRGBToLinear(),roughness:0.8}), S=new THREE.SphereGeometry(1,14,10), add=(m,x,y,z,a,b,c)=>{ const o=new THREE.Mesh(S,m); o.position.set(x,y,z); o.scale.set(a,b,c); g.add(o); };
  add(M,sd*0.012,0,0.004,0.028,0.036,0.048); for(let i=0;i<4;i++) add(M,-sd*0.014,-0.014,-0.032+i*0.021,0.021,0.026,0.0125); add(M,-sd*0.006,0.012,-0.04,0.015,0.026,0.015); add(N,sd*0.036,0.004,0.004,0.006,0.02,0.03); g.visible=false; g.userData={p:new THREE.Vector3(),q:new THREE.Quaternion(),on:false,k:0,sd}; return g; },
 /* 腕 (レーシングスーツの袖)。長さ 1 の筒を、肩・ひじ・手首の間に伸ばして置く */
 ARM:{up:0.29,fore:0.25,wrist:0.045,sh:[0.165,-0.23,0.03]},
 arm(){ const g=new THREE.Group(), mat=(c)=>new THREE.MeshStandardMaterial({color:new THREE.Color(c).convertSRGBToLinear(),roughness:0.9}), A=mat(0x24303f), B=mat(0x3d4349), W=mat(0xd9dcdf), S=new THREE.SphereGeometry(1,14,10), add=(k,geo,m)=>{ const o=g[k]=new THREE.Mesh(geo,m); o.frustumCulled=false; g.add(o); return o; };
  add("up",new THREE.CylinderGeometry(0.041,0.052,1,14,1,true),A); add("fore",new THREE.CylinderGeometry(0.031,0.041,1,14,1,true),A); add("cuff",new THREE.CylinderGeometry(0.034,0.036,0.022,14),W);
  add("sh",S,A).scale.setScalar(0.054); add("el",S,A).scale.setScalar(0.0412); add("wr",S,B).scale.setScalar(0.031); g.visible=false; return g; },
 /* 手袋と腕を置く (描く直前)。グリップでハンドルを握っている手は、ハンドルの握りに付けて一緒に回す。肩は頭の位置から決め、ひじは下・外へ曲げる */
 hands(){
  const now=performance.now(), dt=clamp((now-(this._ht||now))/1000,0,0.1), Y=View.yokeMesh, T=this._tmp||(this._tmp=Array.from({length:7},()=>new THREE.Vector3())), Q=this._tq||(this._tq=Array.from({length:4},()=>new THREE.Quaternion())), M=this.ARM; this._ht=now;
  const inCar=!this.cover()&&!Pad.crew()&&typeof Cockpit!=="undefined"&&Cockpit.half>0;   // 運転席は狭い: 肩とひじを壁の内側に収める
  const wl=inCar&&WheelLink.driving()&&!Pad.menu();   // PC のハンコンで運転中: コントローラーは手にないので、両手をハンドルに置いて見せる
  const snap=(this.held||wl)&&Y&&Y.parent&&!this.cover(); if(snap) Y.updateWorldMatrix(true,false);
  for(const k of ["left","right"]){ const m=this.gloves[k], u=m.userData, a=this.arms[k], [gp,s,w,e,d,n,hp]=T; if(WheelLink.driving()) m.visible=!!(wl&&snap); a.visible=m.visible; if(!m.visible){ u.k=0; continue; }
   u.k=wl? 1 : clamp(u.k+(snap&&u.on?1:-1)*Math.max(dt,0.008)*9,0,1); m.position.copy(u.p); m.quaternion.copy(u.q);
   if(u.k>0&&Y&&Y.parent&&!this.cover()){ const over=wl? Y.rotation.z-clamp(Y.rotation.z,-1.9,1.9) : 0;   // 約 110° より先は、手を残してハンドルだけ回す
    gp.set(u.sd*0.129,0,-0.008).applyAxisAngle(n.set(0,0,1),-over); this.seat.worldToLocal(Y.localToWorld(gp));
    this.seat.getWorldQuaternion(Q[0]).invert(); Y.getWorldQuaternion(Q[1]); Q[0].multiply(Q[1]).multiply(Q[2].setFromAxisAngle(n,-over)).multiply(Q[2].set(Math.SQRT1_2,0,0,Math.SQRT1_2)); const t=u.k*u.k*(3-2*u.k); m.position.lerp(gp,t); m.quaternion.slerp(Q[0],t); }   // 親指を上、手の甲を外へ
   /* 座席の回転を戻した向き (車の前後左右) で肩とひじを決める */
   Q[3].copy(this.seat.quaternion).invert(); hp.set(0,0,0); if(this.head.ok) hp.copy(this.head.sp); else hp.copy(this.seat.position).negate().applyQuaternion(Q[3]);
   s.set(u.sd*(inCar?Math.min(M.sh[0],Cockpit.half-0.075):M.sh[0]),M.sh[1],M.sh[2]).applyQuaternion(Q[3]).add(hp); w.copy(m.position); d.subVectors(w,s); let L=d.length(); if(L<0.05){ d.set(0,0,-0.05); L=0.05; } d.divideScalar(L);
   const F=M.fore+M.wrist, max=(M.up+F)*0.985; if(L>max){ s.copy(w).addScaledVector(d,-max); L=max; } L=Math.max(L,0.09);   // 遠くへ伸ばしたら、肩ごと付いていく
   const x=clamp((M.up*M.up-F*F+L*L)/(2*L),-M.up,M.up), h=Math.sqrt(Math.max(0,M.up*M.up-x*x)); n.set(inCar?0:u.sd*0.45,-1,0.25).applyQuaternion(Q[3]); n.addScaledVector(d,-n.dot(d)); if(n.lengthSq()<1e-6) n.set(u.sd,0,0); n.normalize();
   e.copy(s).addScaledVector(d,x).addScaledVector(n,h); d.subVectors(w,e).normalize(); w.addScaledVector(d,-M.wrist);
   const put=(o,p,q,len)=>{ gp.subVectors(q,p); const l=gp.length(); o.position.copy(p).add(q).multiplyScalar(0.5); o.quaternion.setFromUnitVectors(n.set(0,1,0),gp.divideScalar(l||1)); if(len) o.scale.y=l; };
   put(a.up,s,e,1); put(a.fore,e,w,1); a.cuff.position.copy(w).addScaledVector(d,-0.012); a.cuff.quaternion.copy(a.fore.quaternion); a.sh.position.copy(s); a.el.position.copy(e); a.wr.position.copy(w); } },
 poll(xf){
  const h={}, src={}; for(const s of this.session.inputSources||[]) if(s.gamepad&&(s.handedness==="left"||s.handedness==="right")){ h[s.handedness]=s.gamepad; src[s.handedness]=s; }
  const n=(h.left?1:0)+(h.right?1:0), B=(g,i)=>g&&g.buttons[i]||null, V=(g,i)=>{ const b=B(g,i); return b?(b.value||(b.pressed?1:0)):0; }, X=(g)=>g? (g.axes.length>=4? [g.axes[2]||0,g.axes[3]||0] : [g.axes[0]||0,g.axes[1]||0]) : [0,0];
  const l=X(h.left), r=X(h.right), v=new Array(17).fill(0);
  v[0]=V(h.right,4); v[1]=V(h.right,5); v[2]=V(h.left,4); v[3]=V(h.left,5); { const t=this.wheel(src,xf,V); v[4]=t.left; v[5]=t.right; } v[6]=V(h.left,0); v[7]=V(h.right,0); v[9]=V(h.right,3); v[10]=V(h.left,3);
  if(!Pad.menu()&&!Pad.crew()){ if(Math.abs(r[1])>0.55&&Math.abs(r[1])>Math.abs(r[0])) v[r[1]<0?12:13]=1; else if(r[0]<-0.8&&Math.abs(r[1])<0.4) v[14]=1; }
  const act=v.some(x=>x>0.3)||this.held||V(h.left,1)>0.5||V(h.right,1)>0.5||Math.max(...l.map(Math.abs),...r.map(Math.abs))>0.4;
  /* 最後に触った方を使う: ハンコン・ゲームパッドを動かしたら、そちらへ戻す */
  if(act) this.use=true;
  else if(this.use){ let k=null; for(const g of [WheelLink.gp(),...(navigator.getGamepads?navigator.getGamepads():[])]) if(g&&g.connected){ k=[g.index,(g.hand||0)*4,...g.axes,...g.buttons.map(b=>b.value)]; const o=this._real; if(o&&o.length===k.length&&o[0]===k[0]&&k.some((x,i)=>i&&Math.abs(x-o[i])>0.25)){ this.use=false; this._real=null; Pad.release(); return; } break; } if(!this._real||!k||this._real.length!==k.length) this._real=k; }
  if(this.use&&n<this._hands&&running&&!paused&&!modalPause){ togglePause(); toast("⚠ コントローラーが見えなくなりました","#f59e0b"); }   // 片方でも切れたら (電池・眠った) 止める
  this._hands=n;
  this._pad={id:"VR controller",index:"vr",vr:true,connected:true,mapping:"standard",axes:[l[0],l[1],r[0],r[1]],hand:this.held? this.handA/this.HAND_MAX : Math.abs(l[0])>0.2? null : this.tilt(),buttons:v.map(x=>({value:x,pressed:x>0.5}))}; },
 /* ---------- 目の前の板 (メニュー・お知らせ) ---------- */
 board:{
  W:1024, H:768, menu:null, note:null, info:null, t:0, ikey:"", key:"", nkey:"", sel:null,
  build(rig){ const mk=(w,h,mw,y,z)=>{ const c=document.createElement("canvas"); c.width=w; c.height=h; const x=new THREE.CanvasTexture(c); x.encoding=THREE.sRGBEncoding; x.minFilter=THREE.LinearFilter; x.generateMipmaps=false;
    const m=new THREE.Mesh(new THREE.PlaneGeometry(mw,mw*h/w),new THREE.MeshBasicMaterial({map:x,transparent:true,depthTest:false,depthWrite:false,fog:false,toneMapped:false})); m.position.set(0,y,z); m.renderOrder=99999; m.frustumCulled=false; m.visible=false; rig.add(m); return {c,g:c.getContext("2d"),x,m}; };
   this.menu=mk(this.W,this.H,1.15,-0.03,-1.35); this.note=mk(1024,190,1.05,0.28,-1.3); this.info=mk(1024,120,0.95,0.5,-1.4); },
  shown(){ return Pad.menu()||Pad.tut(); },
  tick(t){ if(!this.menu) return; const show=this.shown(); this.menu.m.visible=show; if(t-this.t<200&&Pad.sel===this.sel) return; this.t=t; this.sel=Pad.sel;
   if(show) this.drawMenu(); this.drawNote(show); this.drawInfo(show); },
  txt(e){ if(e.tagName==="SELECT"){ const o=e.options[e.selectedIndex]; return "◀ "+(o?o.textContent.trim():"")+" ▶"; }
   if(e.tagName==="INPUT") return e.type==="range"? "◀ "+((e.labels&&e.labels[0]&&e.labels[0].textContent.trim())||e.title||"")+" "+e.value+" ▶" : (e.placeholder||e.value||e.title||"");
   const c=e.querySelector&&e.querySelector("input[type=checkbox]"), s=(e.innerText||e.textContent||"").replace(/\s+/g," ").trim()||e.title||e.getAttribute("aria-label")||(e.matches(".x")?"✕":""); return (c?(c.checked?"☑ ":"☐ "):"")+s; },
  /* いま開いている画面の、ボタン以外の文 */
  body(root){ const out=[], w=document.createTreeWalker(root,NodeFilter.SHOW_TEXT); let last=null, n;
   while((n=w.nextNode())&&out.length<60){ const s=n.nodeValue.replace(/\s+/g," ").trim(), p=n.parentElement; if(!s||!p||p.closest("button,.btn,select,script,style,label.chk,option")||!p.offsetParent&&getComputedStyle(p).position!=="fixed") continue;
    let b=p; while(b!==root&&/^inline/.test(getComputedStyle(b).display)) b=b.parentElement; if(b===last&&out.length) out[out.length-1]+=" "+s; else out.push(s); last=b; }
   return out; },
  wrap(g,s,w,max){ const L=[]; let a=""; for(const ch of s){ if(g.measureText(a+ch).width>w){ L.push(a); a=ch.trim(); if(L.length>=max) return L; } else a+=ch; } if(a) L.push(a); return L.slice(0,max); },
  root(it){ const id=["wheel-config","otp-pop","tilt-decide","stopmenu-overlay","ask-panel","map-ov","pause-overlay","ev-tut","ev-card","ls-card","scn-result","test-result"].find(i=>Pad.vis(i)&&(i!=="pause-overlay"||paused)&&(i!=="map-ov"||document.getElementById(i).classList.contains("on"))); if(id) return document.getElementById(id);
   if(typeof Coffee!=="undefined"&&Coffee.active) return document.getElementById("coffee");   // 打ち合わせ
   const e=document.querySelector("dialog[open]")||(it[0]&&(it[0].e.closest(".panel,.card2,.modal,[role=dialog]")||it[0].e.parentElement)); return e||null; },
  drawMenu(){
   let it=Pad.items(); const root=this.root(it); if(root) it=it.filter(i=>root.contains(i.e)); it=it.map(i=>({e:i.e,s:this.txt(i.e)})).filter(i=>i.s); if(root&&root.id==="ev-card") it=[{e:Pad.sel,s:I18N.t("▶ はじめる")}];   // 課題カード: A か右トリガーで始まる
   const tut=!!root&&root.id==="ev-tut"; if(tut) it=[];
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
   g.font="26px "+F; g.fillStyle="#9aa0a3"; g.fillText(tut? I18N.t(WheelLink.driving()?"OPTIONS: とばす":"右スティック押し込み: とばす") : I18N.t(WheelLink.driving()?"十字: 選ぶ　○: 決定　×: 戻る":"左スティック: 選ぶ　A: 決定　B: 戻る")+(it.length>rows?`　${Math.max(1,si+1)}/${it.length}`:""),40,top+HH-foot/2);
   x.needsUpdate=true; },
  /* 残り時間・点数・計測・練習の進み (画面の上の欄と同じ内容) */
  drawInfo(menu){ const x=(i)=>{ const e=document.getElementById(i); return e? e.textContent.replace(/\s+/g," ").trim() : ""; }, L=[];
   if(!menu&&!Pad.fading()){
    if(P.event&&EventGame.active){ L.push(I18N.t("残り")+" "+x("event-timer")+"　"+x("event-score")+" "+I18N.t("点")+"　"+x("event-mission")); if(Test.active) L.push(x("test-timer")+"　"+x("test-sub")); }
    else if(Test.active) L.push(x("test-timer"),x("test-sub"));
    else for(const i of ["lesson-hud","scn-hud"]) if(Pad.vis(i)&&x(i)) L.push(x(i)); }
   const N=this.info, k=L.join("\n"); N.m.visible=!!k; if(k===this.ikey) return; this.ikey=k; if(!k) return;
   const {g,x:tx,c}=N; g.clearRect(0,0,c.width,c.height); g.fillStyle="rgba(16,19,22,.8)"; g.fillRect(0,0,c.width,c.height); g.textBaseline="middle"; g.textAlign="center";
   L.slice(0,2).forEach((s,i)=>{ g.font=(i?"30px":"bold 38px")+" 'Noto Sans JP','Yu Gothic UI','Hiragino Sans',sans-serif"; g.fillStyle=i?"#c6cacb":"#f2f2ee"; g.fillText(s,c.width/2,L.length>1?(i?88:36):60,c.width-40); }); tx.needsUpdate=true; },
  drawNote(menu){ const t=document.getElementById("toast"), a=[], now=performance.now(), L0=Radio.log[0]||"";
   if(L0!==this.rk){ const first=this.rk===undefined; this.rk=L0; if(L0&&!first){ const d=document.createElement("div"); d.innerHTML=L0; this.rt={s:d.textContent.replace(/\s+/g," ").trim(),t:now+(/ warn"/.test(L0)?14000:8000)}; } }   // 無線: 画面の表示と同じ長さ
   if(t&&+t.style.opacity>0&&t.textContent.trim()) a.push(t.textContent.trim()); else if(!menu&&this.rt&&now<this.rt.t) a.push(this.rt.s);
   if(!menu&&Pad.crew()&&Crew.ui){ const p=Crew.ui.prompt.textContent.trim(), nx=Crew.ui.root.querySelector("[data-now]"), step=nx?nx.textContent.replace(/^[^\p{L}\p{N}]+/u,"").trim():"";
    if(p) a.unshift(p.replace(/^E\s*[::]\s*/,WheelLink.driving()?"○: ":"A: ")); else if(!a.length) a.push((step?I18N.t("次")+": "+step+"　／　":"")+I18N.t(WheelLink.driving()? (Crew.phase==="outside"?"十字: 歩く　顔を向けて ○: 操作":"顔を向けて ○: 操作") : Crew.phase==="outside"?"左スティック: 歩く　顔を向けて A: 操作":"顔を向けて A: 操作")); }
   if(!menu&&!Pad.crew()&&!Pad.fading()&&Engine.st&&!Test.active){ const x=(i)=>document.getElementById(i).textContent.trim();   // 走り出せない間は、理由と残り時間
    if(Pad.vis("stop-overlay")) a.unshift(x("stop-title")+"　"+x("stop-timer")+(VR.skip()?"　"+I18N.t(WheelLink.driving()?"×: 早送り":"A: 早送り"):"")); else if(Engine.gridWait()) a.unshift(x("hud-csclose")); }
   const s=a.join("　／　"), N=this.note; N.m.visible=!!s; N.m.position.y=menu?0.47:0.27; if(s===this.nkey) return; this.nkey=s; if(!s) return;
   const {g,x,c}=N; g.clearRect(0,0,c.width,c.height); g.fillStyle="rgba(16,19,22,.88)"; g.fillRect(0,0,c.width,c.height); g.fillStyle="#f2f2ee"; g.font="42px 'Noto Sans JP','Yu Gothic UI','Hiragino Sans',sans-serif"; g.textBaseline="middle"; g.textAlign="center";
   const L=this.wrap(g,s,c.width-60,3); L.forEach((l,i)=>g.fillText(l,c.width/2,c.height/2+(i-(L.length-1)/2)*54)); x.needsUpdate=true; },
 },
};
addEventListener("keydown",e=>{ if((e.key||"").toLowerCase()==="y"&&VR.session) VR.recenter(); });
if(navigator.xr&&navigator.xr.addEventListener) navigator.xr.addEventListener("devicechange",()=>VR.check());   // 後からヘッドセットをつないだとき
setTimeout(()=>VR.check(),1500); setInterval(()=>VR.hud(),300);
