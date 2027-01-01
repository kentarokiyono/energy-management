"use strict";
/* ============ 同じ絵のまま、GPU の仕事を減らす ============
 ・描く順: 手前をふさぐ物 (建物・木・車) を先に、画面を広く覆い計算の重い地面・道・空を後に描く。隠れる所の色の計算を省く
 ・近い影: 影が画面に届かない物 (後ろの木や建物) は影の絵に描かない。画面に入る範囲と、物から太陽の反対へ伸ばした影の通り道が重なるかで決める
 ・後ろのモニター: 影の絵は、直前に描いたものを使う (同じコマで 2 回作らない)
 ・コマの数: 60 コマ/秒を超える画面では、割り切れる数 (144 Hz なら 72) に間引く。設定「コマ数の上限」で外せる
 ?nothrift で全部止める (切り分け用) */
const Thrift={
 off:/[?&]nothrift\b/.test(location.search), cam:null, F:new THREE.Frustum(), R:new THREE.Frustum(), _m:new THREE.Matrix4(), _c:new THREE.Vector3(), _d:new THREE.Vector3(), _e:new THREE.Vector3(), rear:false,
 /* ---------- 描く順 ---------- */
 rank:new WeakMap(),
 rk(m){ let k=this.rank.get(m); if(k===undefined){ k=m.userData&&m.userData.late||0; this.rank.set(m,k); } return k; },
 sort(a,b){ if(a.groupOrder!==b.groupOrder) return a.groupOrder-b.groupOrder; if(a.renderOrder!==b.renderOrder) return a.renderOrder-b.renderOrder; const p=Thrift.rk(a.material), q=Thrift.rk(b.material); if(p!==q) return p-q;
  if(a.program!==b.program) return a.program.id-b.program.id; if(a.material.id!==b.material.id) return a.material.id-b.material.id; return a.z!==b.z? a.z-b.z : a.id-b.id; },
 late(m,k){ if(m){ m.userData.late=k; this.rank.set(m,k); } return m; },
 /* ---------- 影 ---------- */
 /* 場面を描き始めるとき (影を作る前) に呼ばれる: 今のカメラを覚える */
 begin(r,s,c){ this.cam=c; },
 frus(F,c){ return F.setFromProjectionMatrix(this._m.multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)); },
 /* 中心 c・半径 r の物の影が、F の範囲に届くか。D: 光の進む向き × 影の長さ */
 reach(F,c,D,r){ const P=F.planes; for(let i=0;i<6;i++){ const d=P[i].distanceToPoint(c); if(d<-r&&d+P[i].normal.dot(D)<-r) return false; } return true; },
 len(y,cy,sy){ return Math.min(420,Math.max(4,y-cy+28)/Math.max(.06,sy)); },
 casts(o){ const g=o.geometry; if(!g||o.frustumCulled===false) return true; if(!g.boundingSphere) g.computeBoundingSphere(); const s=g.boundingSphere, c=this._c.copy(s.center).applyMatrix4(o.matrixWorld), r=s.radius*o.matrixWorld.getMaxScaleOnAxis()+1.5; if(!(r<1e4)) return true;
  const D=this._e.copy(this._d).multiplyScalar(this.len(c.y+r,this.cam.matrixWorld.elements[13],-this._d.y)); return this.reach(this.F,c,D,r)||this.rear&&this.reach(this.R,c,D,r+4); },
 shadow(view){ const L=view.sunLight, sh=L&&L.shadow; if(!sh||sh._thrift||this.off) return; const g0=sh.getFrustum; sh._thrift=true;
  sh.getFrustum=function(){ const f=g0.call(this), T=Thrift; if(T.off||!T.cam||T.cam!==view.camera){ PV.count("all"); return f; }
   T._d.copy(L.target.position).sub(L.position).normalize(); T.frus(T.F,T.cam); T.rear=!!(view.rearRT&&view.cam===2&&view.rearCam); if(T.rear){ view.rearCam.updateMatrixWorld(); T.frus(T.R,view.rearCam); } PV.count("shadow");
   return {intersectsObject:o=>f.intersectsObject(o)&&T.casts(o)}; };
  const fs=view.farSun&&view.farSun.shadow; if(fs&&!fs._thrift){ fs._thrift=true; const g1=fs.getFrustum; fs.getFrustum=function(){ PV.count("all"); return g1.call(this); }; } },
 /* ---------- 使わなくなった物を GPU から消す ---------- */
 /* いま場面にある形・材質・絵を集める */
 live(scene){ const S=new Set(), tx=t=>{ if(t&&t.isTexture) S.add(t); }; scene.traverse(o=>{ if(o.geometry) S.add(o.geometry); for(const m of [].concat(o.material||[],o.customDepthMaterial||[])) if(!S.has(m)){ S.add(m); for(const k in m) tx(m[k]); if(m.uniforms) for(const k in m.uniforms) tx(m.uniforms[k]&&m.uniforms[k].value); } }); return S; },
 /* 外した物 (作り直す前の車) のうち、場面で使っていない形と絵を消す。次に使われれば three.js が上げ直す */
 drop(old,scene){ const S=this.live(scene), go=x=>{ if(x&&x.dispose&&!x.pvKeep&&!S.has(x)){ S.add(x); x.dispose(); } }; old.traverse(o=>{ if(o.isSprite) return; go(o.geometry); if(o.isInstancedMesh) o.dispose(); for(const m of [].concat(o.material||[])){ if(!m||S.has(m)) continue; for(const k in m) if(m[k]&&m[k].isTexture) go(m[k]); go(m); } }); },
 /* 案内標識の絵: 走るほど増えるので、場面から消えた標識の分を捨てる (1 枚 3〜7 MB)。作りかけの区画が使うことがあるので、2 回続けて使われていない物だけ */
 _rm:0, signs(view){ if(++this._rm%12) return; const S=this.live(view.scene), M=Scenery._signMats, idle=this._idle||(this._idle=new WeakMap()), gone=x=>{ if(S.has(x)){ idle.delete(x); return false; } const n=(idle.get(x)||0)+1; idle.set(x,n); return n>1; };
  if(M) for(const [k,m] of [...M]) if(!S.has(m)&&gone(m)){ M.delete(k); m.dispose(); }
  for(const [k,t] of [...SIGN_CACHE]) if(gone(t)&&!(M&&[...M.values()].some(m=>m.map===t))){ SIGN_CACHE.delete(k); t.dispose(); } },
 /* ---------- コマの数 ---------- */
 hz:0, n:0, _t:0, _s:[], div:1, last:0,
 /* 画面の更新の間隔 (中央値) を測り、上限を超えない割り切れる間引きを決める。このコマを飛ばすなら true */
 skip(t){ const d=t-this._t; this._t=t; if(this.off||P.fpsCap===false||typeof VR!=="undefined"&&VR.on()||typeof Demo!=="undefined"&&Demo.on) return false;
  if(d>2&&d<60){ this._s.push(d); if(this._s.length>=90){ const a=this._s.sort((x,y)=>x-y), q=a[a.length>>3]; this._s=[]; this.hz=1000/q; this.div=Math.max(1,Math.floor(this.hz/59)); } }   // 速い側の間隔 = 画面の更新の周期 (描画が重くて遅れたコマは入れない)
  if(this.div<2) return false; if(t-this.last<(this.div-.5)*1000/this.hz) return true; this.last=t; return false; },
 init(view){ if(this.off||!view.renderer) return; const r=view.renderer; if(!r._thrift){ r._thrift=true; r.setOpaqueSort(this.sort); } view.scene.onBeforeRender=(R,s,c)=>this.begin(R,s,c); this.shadow(view); }
};
