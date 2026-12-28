"use strict";
/* ============ ⑤ 品質ヘルパ ============ */
const _envCache=new WeakMap();
function setupRenderQuality(renderer,scene){
  renderer.outputEncoding=THREE.sRGBEncoding;
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=0.92;
  if(!_envCache.has(renderer)){
    const es=new THREE.Scene();
    es.add(new THREE.Mesh(new THREE.SphereGeometry(50,16,12), new THREE.MeshBasicMaterial({color:0x9ec8ef,side:THREE.BackSide})));
    const gd=new THREE.Mesh(new THREE.CircleGeometry(50,24), new THREE.MeshBasicMaterial({color:0xb4713d})); gd.rotation.x=-Math.PI/2; gd.position.y=-2; es.add(gd);
    const sn=new THREE.Mesh(new THREE.SphereGeometry(6,12,10), new THREE.MeshBasicMaterial({color:0xfff2c0})); sn.position.set(20,30,-10); es.add(sn);
    const pm=new THREE.PMREMGenerator(renderer);
    _envCache.set(renderer,pm.fromScene(es,0.04).texture); pm.dispose();
  }
  scene.environment=_envCache.get(renderer);
  const g=GFX.cur(); scene.fog=new THREE.Fog(0x87b6e8,g.fogNear,g.fogFar);
}
/* ============ 画質の設定 (メニューで選ぶ) ============
 自動: PC は「高」、スマホ・タブレットは「標準」から始め、描画が重いと解像度と影を自動で下げる。
 高 / 標準 / 低: 固定 (自動調整しない)。表示距離・景観の数は次の走行から反映 */
const GFX={
 PRESET:{
  ultra:{pr:2,  shadow:4096, ahead:2400, fogNear:320, fogFar:2000, far:3000, density:1},   // 最高: グラフィックボード付きの PC 向け (影を細かく広く・速度のぶれ・フィルムの質感)
  high:{pr:2,   shadow:2048, ahead:2400, fogNear:320, fogFar:2000, far:3000, density:1},
  mid: {pr:1.5, shadow:1024, ahead:1800, fogNear:280, fogFar:1600, far:2200, density:0.65},
  low: {pr:1,   shadow:0,    ahead:1200, fogNear:200, fogFar:1100, far:1400, density:0.35},
  vr:  {pr:1,   shadow:0,    ahead:1200, fogNear:200, fogFar:1100, far:1400, density:0.35}},   // VR の軽い画質 (js/vr.js): 影・新しく作る景色の量だけ「低」に。材質は選んだ画質のまま
 mobile(){ return P.uiMode==="mobile"||(typeof matchMedia==="function"&&matchMedia("(pointer:coarse)").matches); },
 down:0,   // 自動のとき、描画が重くて下げた段数 (0〜2)
 ultra(){ return P.gfx==="ultra"; },
 /* 画質の段 (最高は「高」と同じ扱いで、追加の効果は ultra() で見る) */
 pbr(){ return this.key()!=="low"&&!/[?&]nopbr\b/.test(location.search); },   // 写真の質感・PBR の材質 (?nopbr: 切り分け用)
 key(){ const m=P.gfx||"auto"; let k= m==="auto"? (this.mobile()?"mid":"high") : m==="ultra"? "high" : m;   
  if(m==="auto"&&this.down){ const L=["high","mid","low"]; k=L[Math.min(2,L.indexOf(k)+this.down)]; } return k; },
 cur(){ if(typeof VR!=="undefined"&&VR.light()) return this.PRESET.vr; return this.ultra()? this.PRESET.ultra : this.PRESET[this.key()]||this.PRESET.high; },
 auto(){ return (P.gfx||"auto")==="auto"; },
 /* 景観の小物 (木・草・岩など) を間引くか。位置から決めるので、同じ場所は毎回同じ結果 */
 skip(x,z){ const d=this.cur().density; if(d>=1) return false; const h=Math.sin(x*12.9898+z*78.233)*43758.5453; return (h-Math.floor(h))>d; },
};
/* ============ ③ 品質監視 ============ */
/* 描画の重さに合わせて解像度を自動調整。下げるのは平均 fps が 28 未満が続いたとき、上げるのは 55 以上が続いたとき。
 解像度は端末の画素密度の範囲で 2.0 → 1.5 → 1.25 → 1.0 まで (1.0 未満には下げない)。影は 2 段階下げたら切る。
 解像度を下げる前に、空と雲 (js/render/atmos.js) の細かさ・しぶきの粒の数を 1 段ずつ下げる (見た目の変化が小さい順) */
const Perf={acc:0,fr:0,lv:0,good:0,bad:0,mAcc:0,mFr:0,fps:0,
  mob(){ return GFX.mobile(); },
  steps(){ const q=/[?&]pr=([\d.]+)/.exec(location.search), d=Math.min(devicePixelRatio||1,GFX.cur().pr,typeof Demo!=="undefined"&&Demo.on?(this.mob()?1.25:Demo.MAX_PR):9,q?Math.max(0.5,+q[1]):9); /* ?pr=1: 切り分け用に解像度の上限 */    return [d,1.5,1.25,1.0].filter((x,i,a)=>x<=d&&a.indexOf(x)===i); },
  apply(){ const r=View.renderer; if(!r) return; const st=this.steps(), pr=st[Math.min(this.lv,st.length-1)];
    DynRes.base=pr;   // 解像度は次に描く直前に変える (描いた後に変えると画面が 1 コマ消える)
    r.shadowMap.enabled= GFX.cur().shadow>0&&this.lv<2; },
  reset(){ this.acc=0; this.fr=0; this.lv=0; this.good=0; this.bad=0; GFX.down=0; if(typeof Atmos!=="undefined") Atmos.cut=0; this.apply(); },
  /* fps の表示 (OPTIONS の「fps を表示」) */
  meter(){ const now=performance.now(); if(!this.mT) this.mT=now; this.mFr++; const el0=(now-this.mT)/1000; if(el0<0.5) return; this.fps=this.mFr/el0; this.mT=now; this.mFr=0;
    const el=document.getElementById("fps-meter"); if(!el) return; const sf=P.showFps||/[?&]fps\b/.test(location.search); el.style.display=sf?"block":"none"; if(!sf) return;
    const r=View.renderer; el.textContent=`${this.fps.toFixed(this.fps<10?1:0)} fps ・ 画質 ${GFX.ultra()?"最高":({high:"高",mid:"標準",low:"低"})[GFX.key()]}${GFX.down?" (自動で下げた)":""}${typeof Atmos!=="undefined"&&Atmos.cut?` ・ 空と雲を${Atmos.cut}段軽く`:""} ・ 解像度 ${r?r.getPixelRatio().toFixed(2):"-"}${r&&r.shadowMap.enabled?"":" ・ 影なし"}`; },
  tick(dt){ this.meter(); if(typeof VR!=="undefined"&&VR.on()){ this.acc=0; this.fr=0; return; }   // VR: 軽い画質 (js/vr.js) で決め打ち。自動で下げると抜けた後も戻らない
    if(!GFX.auto()&&!GFX.mobile()) return;   // スマホは画質を選んでいても、重いときは解像度・雲の細かさ・影だけ下げる (画質の段は変えない) this.acc+=dt; this.fr++;
    if(this.acc<3) return; const fps=this.fr/this.acc; this.acc=0; this.fr=0;
    const n=this.steps().length;
    // 解像度と影を下げ切っても重いとき: 画質を 1 段ずつ下げる (高 → 標準: ポストプロセスなし / 標準 → 低: 材質を軽く)
    if(GFX.auto()&&fps<24&&this.lv>=n-1&&GFX.down<2&&GFX.key()!=="low"){ if(++this.bad>=2){ this.bad=0; GFX.down++; if(GFX.key()==="low") View.lighten(); toast("描画が重いため画質を自動で下げました","#f59e0b"); } return; }
    this.bad=0;
    const A=typeof Atmos!=="undefined"? Atmos : null;
    if(fps<28&&A&&A.canCut()&&this.lv===0){ A.setCut(A.cut+1); this.good=0; return; }   // 解像度より先に、雲の細かさ・粒の数を下げる
    if(fps<28&&this.lv<n-1){ this.lv++; this.good=0; this.apply(); }
    else if(fps>55&&this.lv>0){ if(++this.good>=2){ this.lv--; this.good=0; this.apply(); } }
    else if(fps>55&&A&&A.cut>0){ if(++this.good>=3){ A.setCut(A.cut-1); this.good=0; } }   // 解像度が戻った後で、雲などを戻す
    else this.good=0; }};

/* ============ 解像度の自動調整 (GPU の時間を測って) ============
 車に寄ったカットなど、画面いっぱいに重い材質が映ると GPU が 1 コマ 20〜30 ms かかる (内蔵 GPU)。
 GPU が詰まると一部の計算が抜けて画面が一瞬暗くなる GPU もある (Intel + Direct3D11 で確認)。
 GPU の実時間 (EXT_disjoint_timer_query) を毎コマ測り、重ければ描く解像度を下げ (最低 0.6 倍)、軽くなれば戻す。
 画面の大きさは変わらない (少し粗い絵を引き伸ばす)。測れないブラウザでは何もしない。?nodynres で止める */
const DynRes={
 base:1, s:1, MIN:0.6, TGT:13, HI:16, LO:9, samp:[], qs:[], tq:null, gl:null, last:0, med:0, tCheck:0, q:null,
 off(){ return P.dynRes===false||/[?&]nodynres\b/.test(location.search); },
 /* 描く直前: 解像度をそろえ、GPU の時間を測り始める */
 pre(r){ const eff=Math.round(this.base*(this.off()?1:this.s)*100)/100;
  if(Math.abs(r.getPixelRatio()-eff)>0.005) r.setPixelRatio(eff);
  if(this.gl!==r.getContext()){ this.gl=r.getContext(); this.tq=r.capabilities.isWebGL2? this.gl.getExtension("EXT_disjoint_timer_query_webgl2") : null; this.qs=[]; }
  if(this.tq&&!this.q){ try{ this.q=this.gl.createQuery(); this.gl.beginQuery(this.tq.TIME_ELAPSED_EXT,this.q); }catch(e){ this.q=null; } } },
 /* 描いた後: 測り終え、結果の出たものを集めて解像度を決める */
 post(){ const gl=this.gl, tq=this.tq; if(!tq) return;
  if(this.q){ try{ gl.endQuery(tq.TIME_ELAPSED_EXT); this.qs.push(this.q); }catch(e){} this.q=null; }
  const dis=gl.getParameter(tq.GPU_DISJOINT_EXT);
  while(this.qs.length&&gl.getQueryParameter(this.qs[0],gl.QUERY_RESULT_AVAILABLE)){ const q=this.qs.shift(), ns=gl.getQueryParameter(q,gl.QUERY_RESULT); gl.deleteQuery(q);
   if(!dis){ this.last=ns/1e6; this.samp.push(this.last); if(this.samp.length>30) this.samp.shift(); } }
  if(this.qs.length>20) for(const q of this.qs.splice(0,this.qs.length-20)) gl.deleteQuery(q);
  const now=performance.now(); if(now<this.tCheck||this.samp.length<8||this.off()) return; this.tCheck=now+600;
  const a=this.samp.slice().sort((x,y)=>x-y), med=this.med=a[a.length>>1]; let s=this.s;
  if(med>this.HI) s=Math.max(this.MIN,Math.floor(s*Math.sqrt(this.TGT/med)*20)/20);   // 画素の数 ∝ 時間 として一度に下げる
  else if(med<this.LO&&s<1) s=Math.min(1,Math.round((s+0.05)*20)/20);   // 戻すのはゆっくり
  if(s!==this.s){ this.s=s; this.samp=[]; this.tCheck=now+800; } },
 reset(){ this.s=1; this.samp=[]; },
};
