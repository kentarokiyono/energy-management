"use strict";
/* ============ VR (ヘッドセット。WebXR) ============
 パソコンの Chrome / Edge でヘッドセット (Quest Link・SteamVR など) をつないでいるとき、一時停止の画面の「VR で走る」から入る。
 ・コックピット (ドライバーの視点) に座る。頭の動きはそのまま。見える情報はハンドルの液晶とコックピットの中だけ
 ・ハンコン・キーボードは今までどおり。Y キー: 頭の位置を合わせ直す (今の頭の位置をドライバーの頭の位置に)
 ・描き方: ゲームの視点 (View.camera) の位置と向きを「台」(rig) に移し、その上でヘッドセットの頭の動きを足す。ポストプロセスは使わない
 ・毎コマの回し方: VR の間はヘッドセットの描画の周期 (renderer.setAnimationLoop) で main の loop を呼ぶ */
const VR={
 supported:false, session:null, rig:null, seat:null, _pos:new THREE.Vector3(), _q:new THREE.Quaternion(),
 async check(){ try{ if(navigator.xr&&navigator.xr.isSessionSupported) this.supported=await navigator.xr.isSessionSupported("immersive-vr"); }catch(e){} const b=document.getElementById("vr-btn"); if(b) b.style.display=this.supported?"":"none"; },
 async start(){
  if(this.session) return; if(!navigator.xr){ toast("このブラウザは VR に対応していません","#f59e0b"); return; }
  let s; try{ s=await navigator.xr.requestSession("immersive-vr",{optionalFeatures:["local-floor"]}); }catch(e){ toast("VR を始められません: "+escHtml(String(e.message||e)).slice(0,60),"#f59e0b"); return; }
  const R=View.renderer; R.xr.enabled=true; R.xr.setReferenceSpaceType("local"); await R.xr.setSession(s); this.session=s;
  if(!this.rig){ this.rig=new THREE.Group(); this.seat=new THREE.Group(); this.rig.add(this.seat); }
  View.scene.add(this.rig); this.seat.add(View.camera); View.cam=2; this.seat.position.set(0,0,0); this.seat.rotation.set(0,0,0);
  s.addEventListener("end",()=>this.end());
  if(typeof paused!=="undefined"&&paused) togglePause();
  R.setAnimationLoop((t)=>loop(t)); toast("VR: Y キーで頭の位置を合わせ直せます","#34d399"); setTimeout(()=>this.recenter(),1500); },
 end(){ const R=View.renderer; if(!this.session) return; this.session=null; R.setAnimationLoop(null); R.xr.enabled=false;
  if(View.camera.parent!==View.scene) View.scene.add(View.camera); if(this.rig&&this.rig.parent) this.rig.parent.remove(this.rig);
  if(typeof running!=="undefined"&&running){ lastT=performance.now(); requestAnimationFrame(loop); } },
 on(){ return !!this.session; },
 /* 描く直前: ゲームの視点 (世界の位置・向き) を台に移し、カメラは台の上の原点へ (頭の動きはヘッドセットが足す) */
 pre(cam){ if(!this.session) return; this._pos.copy(cam.position); this._q.copy(cam.quaternion); this.rig.position.copy(this._pos); this.rig.quaternion.copy(this._q); cam.position.set(0,0,0); cam.quaternion.identity(); this.rig.updateMatrixWorld(true); },
 /* 描いた直後: カメラを世界の位置へ戻す (ほかの処理はカメラの位置を世界の座標として読む) */
 post(cam){ if(!this.session) return; this.rig.position.set(0,0,0); this.rig.quaternion.identity(); this.rig.updateMatrixWorld(true); cam.position.copy(this._pos); cam.quaternion.copy(this._q); },
 /* 合わせ直し: 今の頭の位置と横の向きを、座席の基準 (ドライバーの頭) に合わせる */
 recenter(){ if(!this.session) return; const xc=View.renderer.xr.getCamera(View.camera), m=new THREE.Matrix4().copy(this.seat.matrixWorld).invert().multiply(xc.matrixWorld), p=new THREE.Vector3(), q=new THREE.Quaternion(), sc=new THREE.Vector3();
  m.decompose(p,q,sc); const e=new THREE.Euler().setFromQuaternion(q,"YXZ");
  this.seat.rotation.y-=e.y; this.seat.updateMatrixWorld(true); p.applyAxisAngle(new THREE.Vector3(0,1,0),-e.y); this.seat.position.sub(p); },
};
addEventListener("keydown",e=>{ if((e.key||"").toLowerCase()==="y"&&VR.session) VR.recenter(); });
setTimeout(()=>VR.check(),1500);
