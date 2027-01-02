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
  pv:   {pr:2,  shadow:4096, ahead:2400, fogNear:320, fogFar:2000, far:3000, density:1.7},   // PV: 映像と同じ植物・地面・光 (js/render/pv.js, pv-post.js)
  high:{pr:2,   shadow:2048, ahead:2400, fogNear:320, fogFar:2000, far:3000, density:1},
  mid: {pr:1.5, shadow:1024, ahead:1800, fogNear:280, fogFar:1600, far:2200, density:0.65},
  low: {pr:1,   shadow:0,    ahead:1200, fogNear:200, fogFar:1100, far:1400, density:0.35},
  vr:  {pr:1,   shadow:0,    ahead:1200, fogNear:200, fogFar:1100, far:1400, density:0.35}},   // VR の軽い画質 (js/vr.js): 影・新しく作る景色の量だけ「低」に。材質は選んだ画質のまま
 mobile(){ return P.uiMode==="mobile"||(typeof matchMedia==="function"&&matchMedia("(pointer:coarse)").matches); },
 down:0,   // 自動のとき、描画が重くて下げた段数 (0〜2)
 ultra(){ return P.gfx==="ultra"||P.gfx==="pv"; },
 /* PV 画質 (グラフィックボード付きの PC 向け)。WebGL2 が無いときは「最高」と同じ */
 pv(){ return P.gfx==="pv"&&!(typeof View!=="undefined"&&View.renderer&&!View.renderer.capabilities.isWebGL2); },
 /* PV の重さ: 0 そのまま (グラフィックボード) / 1 中 / 2 軽い (内蔵 GPU)。自動は GPU の名前から決め、走って重ければ 1 段ずつ下げる。?pvlv=0〜2 で固定
    nd, ns: 木・低木を立体で描く距離 [m]、cap, caps: その本数、grass: 近くの草の株数、ao: 接地の陰の細かさ、ms: 縁をなめらかにする回数、ppl: 人の細かさが切り替わる距離の倍率 */
 PVLV:[{pr:2,shadow:4096,density:1.7,nd:72,ns:38,cap:260,caps:900,grass:32000,ao:10,ms:4,ppl:1},{pr:1.25,shadow:2048,density:1.3,nd:52,ns:28,cap:150,caps:480,grass:20000,ao:7,ms:4,ppl:.75},{pr:1,shadow:2048,density:1,nd:27,ns:14,cap:42,caps:150,grass:12000,ao:5,ms:2,ppl:.5},
  {pr:1,shadow:1024,density:.85,nd:18,ns:9,cap:24,caps:80,grass:7000,ao:0,ms:2,ppl:.4}],   // 3 最軽: 「軽い」でも 26 fps に届かないとき
 pvDown:0, _hw:null,
 gpu(){ try{ const R=typeof View!=="undefined"&&View.renderer, gl=R? R.getContext() : document.createElement("canvas").getContext("webgl2"), d=gl&&gl.getExtension("WEBGL_debug_renderer_info"); return gl? String(gl.getParameter(d?d.UNMASKED_RENDERER_WEBGL:gl.RENDERER)) : ""; }catch(e){ return ""; } },
 pvHw(name){ const g=name; if(/SwiftShader|llvmpipe|Basic Render/i.test(g)) return 2;
  if(/Intel/i.test(g)) return /Arc/i.test(g)? (/\b[AB]\d{3}\b/.test(g)?0:1) : 2;
  if(/Radeon/i.test(g)) return /\b(RX|Pro|R9|VII)\b/i.test(g)? 0 : /\b[678][4-9]0M\b|\b8[0-9]{2}M\b/i.test(g)? 1 : 2;
  if(/GeForce (MX|GT |GTX (7|8|9[0-6]|105|165))|Quadro (M|P[1-6]\d0\b|T[1-5]\d0\b)/i.test(g)) return 1; if(/Apple/i.test(g)) return 1; if(/Adreno|Mali|PowerVR|Tegra/i.test(g)) return 2; return 0; },
 pvLevel(){ if(!this.pv()) return 0; const q=/[?&]pvlv=([0-3])/.exec(location.search); if(q) return +q[1]; if(/^[0-3]$/.test(P.pvLv)) return +P.pvLv; if(this._hw==null){ const g=this.gpu(); if(!g) return this.pvDown; this._hw=this.pvHw(g); } return Math.min(3,this._hw+this.pvDown); },
 pvAuto(){ return this.pv()&&!/[?&]pvlv=/.test(location.search)&&!/^[0-3]$/.test(P.pvLv); },
 pvw(){ return this.PVLV[this.pvLevel()]; },
 get lite(){ return this.pvLevel()>0; },
 /* 画質の段 (最高は「高」と同じ扱いで、追加の効果は ultra() で見る) */
 pbr(){ return this.key()!=="low"&&!/[?&]nopbr\b/.test(location.search); },   // 写真の質感・PBR の材質 (?nopbr: 切り分け用)
 key(){ const m=P.gfx||"auto"; let k= m==="auto"? (this.mobile()?"mid":"high") : m==="ultra"||m==="pv"? "high" : m;   
  if(m==="auto"&&this.down){ const L=["high","mid","low"]; k=L[Math.min(2,L.indexOf(k)+this.down)]; } return k; },
 cur(){ if(typeof VR!=="undefined"&&VR.light()) return this.PRESET.vr; return this.pv()? Object.assign(this.PRESET.pv,{pr:this.pvw().pr,shadow:this.pvw().shadow,density:this.pvw().density}) : this.ultra()? this.PRESET.ultra : this.PRESET[this.key()]||this.PRESET.high; },
 auto(){ return (P.gfx||"auto")==="auto"; },
 /* 景観の小物 (木・草・岩など) を間引くか。位置から決めるので、同じ場所は毎回同じ結果 */
 skip(x,z){ const d=this.cur().density; if(d>=1) return false; const h=Math.sin(x*12.9898+z*78.233)*43758.5453; return (h-Math.floor(h))>d; },
};
/* ============ ③ 品質監視 ============ */
/* 描画の重さに合わせて解像度を自動調整。下げるのは平均 fps が 28 未満が続いたとき、上げるのは 55 以上が続いたとき。
 解像度は端末の画素密度の範囲で 2.0 → 1.5 → 1.25 → 1.0 まで (1.0 未満には下げない)。影は 2 段階下げたら切る。
 解像度を下げる前に、空と雲 (js/render/atmos.js) の細かさ・しぶきの粒の数を 1 段ずつ下げる (見た目の変化が小さい順) */
const Perf={js:0,acc:0,fr:0,lv:0,good:0,bad:0,mAcc:0,mFr:0,fps:0,
  mob(){ return GFX.mobile(); },
  steps(){ const q=/[?&]pr=([\d.]+)/.exec(location.search), d=Math.min(devicePixelRatio||1,GFX.cur().pr,typeof Demo!=="undefined"&&Demo.on?(this.mob()?1.25:Demo.MAX_PR):9,q?Math.max(0.5,+q[1]):9); /* ?pr=1: 切り分け用に解像度の上限 */    return [d,1.5,1.25,1.0].filter((x,i,a)=>x<=d&&a.indexOf(x)===i); },
  apply(){ const r=View.renderer; if(!r) return; const st=this.steps(), pr=st[Math.min(this.lv,st.length-1)];
    DynRes.base=pr;   // 解像度は次に描く直前に変える (描いた後に変えると画面が 1 コマ消える)
    r.shadowMap.enabled= GFX.cur().shadow>0&&this.lv<2; },
  reset(){ this.acc=0; this.fr=0; this.lv=0; this.good=0; this.bad=0; this.pvT=0; GFX.down=0; GFX._hw=null; if(typeof Atmos!=="undefined") Atmos.cut=0; this.apply(); },
  /* fps の表示 (OPTIONS の「fps を表示」) */
  meter(){ const now=performance.now(); if(!this.mT) this.mT=now; this.mFr++; const el0=(now-this.mT)/1000; if(el0<0.5) return; this.fps=this.mFr/el0; this.mT=now; this.mFr=0;
    const el=document.getElementById("fps-meter"); if(!el) return; const sf=P.showFps||/[?&]fps\b/.test(location.search); el.style.display=sf?"block":"none"; if(!sf) return;
    const r=View.renderer; el.textContent=`${this.fps.toFixed(this.fps<10?1:0)} fps ・ 画質 ${GFX.pv()?"PV"+["","・中","・軽い","・最軽"][GFX.pvLevel()]:GFX.ultra()?"最高":({high:"高",mid:"標準",low:"低"})[GFX.key()]}${GFX.down?" (自動で下げた)":""}${typeof Atmos!=="undefined"&&Atmos.cut?` ・ 空と雲を${Atmos.cut}段軽く`:""} ・ 解像度 ${r?r.getPixelRatio().toFixed(2):"-"}${DynRes.sr()&&PVSR.k<.995?" (描く細かさ "+Math.round(PVSR.k*100)+"% + 輪郭補正)":""}${r&&r.shadowMap.enabled?"":" ・ 影なし"}`; },
  /* PV: 4 秒の平均が 26 fps 未満 (か、解像度を下げ切っても GPU が 24 ms 以上) が 2 回続いたら 1 段軽くする。走り始めの読み込み中は見ない */
  pvTick(dt){ if(document.hidden||dt>1){ this.acc=0; this.fr=0; return; } this.pvT=(this.pvT||0)+dt; if(this.pvT<10) return; this.acc+=dt; this.fr++; if(this.acc<4) return; const fps=this.fr/this.acc; this.acc=0; this.fr=0;
    const slow=fps<26||(DynRes.tq&&DynRes.s<=DynRes.min()&&DynRes.med>24); this.bad=slow? this.bad+1 : 0; if(this.bad>=2&&GFX.pvLevel()<3){ this.bad=0; this.pvT=4; GFX.pvDown++; this.pvApply(); toast("描画が重いため、画質「PV」を軽くしました","#f59e0b"); }
    else if(this.bad>=3&&!this.told){ this.told=true; toast("この端末では、画質「高」か「標準」のほうがなめらかに動きます","#f59e0b"); } },
  pvApply(){ this.apply(); DynRes.reset(); const L=View.sunLight, n=GFX.cur().shadow; if(L&&L.shadow.mapSize.x!==n){ L.shadow.mapSize.set(n,n); if(L.shadow.map){ L.shadow.map.dispose(); L.shadow.map=null; } if(typeof setNearShadowBias==="function") setNearShadowBias(L.shadow); } if(typeof PV!=="undefined") PV.dirty=true; if(typeof PVP!=="undefined") PVP.dirty=true; },
  tick(dt){ this.meter(); if(window._noDraw||typeof VR!=="undefined"&&VR.on()){ this.acc=0; this.fr=0; return; }   // VR: 軽い画質 (js/vr.js) で決め打ち。自動で下げると抜けた後も戻らない
    if(GFX.pvAuto()&&!DynRes.off()){ this.pvTick(dt); return; }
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
 sr(){ return typeof PVSR!=="undefined"&&PVSR.on(); },   // 画質「PV」: 画面の細かさは変えず、描く所だけ小さくして輪郭を補正しながら戻す (js/render/pv-sr.js)
 min(){ return typeof GFX!=="undefined"&&GFX.pvLevel()>1? (GFX.pvLevel()>2?.45:.5) : this.MIN; },
 off(){ return P.dynRes===false||/[?&]nodynres\b/.test(location.search); },
 /* 描く直前: 解像度をそろえ、GPU の時間を測り始める */
 pre(r){ const sr=this.sr(), fx=sr?PVSR.fix():null; if(sr&&this.srL!==GFX.pvLevel()){ this.srL=GFX.pvLevel(); this.s=Math.min(this.s,PVSR.start()); } const s=fx!=null? fx : this.off()?1:this.s, eff=Math.round(this.base*(sr?1:s)*100)/100; if(sr) PVSR.k=s; this.fx=fx!=null;
  if(Math.abs(r.getPixelRatio()-eff)>0.005) r.setPixelRatio(eff);
  if(this.gl!==r.getContext()){ this.gl=r.getContext(); this.tq=r.capabilities.isWebGL2? this.gl.getExtension("EXT_disjoint_timer_query_webgl2") : null; this.qs=[]; }
  if(this.tq&&!this.q){ try{ this.q=this.gl.createQuery(); this.gl.beginQuery(this.tq.TIME_ELAPSED_EXT,this.q); }catch(e){ this.q=null; } } },
 /* 描いた後: 測り終え、結果の出たものを集めて解像度を決める */
 post(){ const gl=this.gl, tq=this.tq; if(!tq){ this.noTimer(); return; }
  if(this.q){ try{ gl.endQuery(tq.TIME_ELAPSED_EXT); this.qs.push(this.q); }catch(e){} this.q=null; }
  const dis=gl.getParameter(tq.GPU_DISJOINT_EXT);
  while(this.qs.length&&gl.getQueryParameter(this.qs[0],gl.QUERY_RESULT_AVAILABLE)){ const q=this.qs.shift(), ns=gl.getQueryParameter(q,gl.QUERY_RESULT); gl.deleteQuery(q);
   if(!dis){ this.last=ns/1e6; this.samp.push(this.last); if(this.samp.length>30) this.samp.shift(); } }
  if(this.qs.length>20) for(const q of this.qs.splice(0,this.qs.length-20)) gl.deleteQuery(q);
  const now=performance.now(); if(now<this.tCheck||this.samp.length<8||this.off()||this.fx) return; this.tCheck=now+600;
  const a=this.samp.slice().sort((x,y)=>x-y), med=this.med=a[a.length>>1]; let s=this.s;
  if(med>this.HI) s=Math.max(this.min(),Math.floor(s*Math.sqrt(this.TGT/med)*20)/20);   // 画素の数 ∝ 時間 として一度に下げる
  else if(med<this.LO&&s<1) s=Math.min(1,Math.round((s+0.05)*20)/20);   // 戻すのはゆっくり
  if(s!==this.s){ this.s=s; this.samp=[]; this.tCheck=now+800; } },
 /* GPU の時間を測れない PC: コマの間隔と、計算にかかった時間から決める。計算が間に合っているのにコマが遅ければ GPU が重い */
 ft:[], tF:0, tUp:0, wait:6000, noTimer(){ const now=performance.now(), d=now-this.tF; this.tF=now; if(d>250){ this.ft.length=0; return; } this.ft.push(d); if(this.ft.length>40) this.ft.shift(); if(now<this.tCheck||this.ft.length<20||this.off()||this.fx) return; this.tCheck=now+900;
  const med=this.ft.slice().sort((a,b)=>a-b)[this.ft.length>>1], js=Perf.js; let s=this.s; if(med>20&&js<med*.6){ s=Math.max(this.min(),Math.floor(s*Math.sqrt(17/med)*20)/20); if(now-this.tUp<4000) this.wait=Math.min(120000,this.wait*2); } else if(med<17.8&&s<1&&now-this.tUp>this.wait){ s=Math.min(1,Math.round((s+.05)*20)/20); this.tUp=now; }
  if(s!==this.s){ this.s=s; this.ft.length=0; this.tCheck=now+1200; } },
 reset(){ this.s=this.sr()? PVSR.start() : 1; this.samp=[]; },
};
