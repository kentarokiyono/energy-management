"use strict";
/* 動作確認 (スモークテスト): 各モードを起動して少し走らせ、エラー・外部通信・表示崩れがないかを見る。
   実行: npm test  (Playwright の Chromium が必要: npx playwright install chromium) */
const http=require("http"), fs=require("fs"), path=require("path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,".."), OUT=path.join(ROOT,"tests","out");
const TYPES={".html":"text/html",".js":"application/javascript",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2",".json":"application/json",".gpx":"application/xml",".png":"image/png"};
function serve(){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split("?")[0].split("#")[0]); if(p.endsWith("/")) p+="index.html";
  const f=path.join(ROOT,p); if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); r.end(); return; }
  r.writeHead(200,{"Content-Type":TYPES[path.extname(f)]||"application/octet-stream"}); fs.createReadStream(f).pipe(r); }); s.listen(0,"127.0.0.1",()=>res(s)); }); }
const results=[]; let failed=0; const T00=Date.now();
/* SMOKE=pv: 画質「PV」だけ / SMOKE=main: それ以外 / 無し: 全部。CI では 2 つに分けて同時に走らせる (CPU 描画の「PV」は時間がかかる) */
const PART=process.env.SMOKE||"";
function check(name,ok,info){ const t=`${ok?"PASS":"FAIL"}  ${name}${info?"  ("+info+")":""}`; results.push(t); if(!ok) failed++; console.log(`[${((Date.now()-T00)/1000).toFixed(0)} 秒] ${t}`); }
/* ブラウザ: 読み込みが止まったら新しいブラウザに替える (BR.b)。最初のブラウザ (BR.orig) を渡された確認は、替えた後のブラウザを使う */
const GL_ARGS=["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"], BR={b:null,orig:null};
/* ルート・初期スクリプトを付けたページを開く。mk(b) = ブラウザ b にページを作って返す。読み込みが止まったら、固まったページは捨てて、新しいブラウザで 1 回だけやり直す
 (同じページで開き直すと、止まった読み込みが残っていて「別の移動に割り込まれた」で落ちることがある: CI) */
async function openRetry(mk,url,ready){
 for(let i=0;;i++){ const p=await mk(BR.b), t=i? 90000 : 60000; try{ await p.goto(url,{timeout:t}); await p.waitForFunction(ready,null,{timeout:t}); return p; }
  catch(e){ if(i) throw e; console.log("(読み込みが止まったので、新しいブラウザでやり直します: "+String(e.message).split("\n")[0]+")"); const old=BR.b; BR.b=await chromium.launch({args:GL_ARGS}); old.close().catch(()=>{}); } } }
async function newPage(b,base,opt={},retry=1){
 if(b===BR.orig) b=BR.b;
 const ctx=await b.newContext({viewport:opt.vp||{width:1280,height:720},hasTouch:!!opt.touch,isMobile:!!opt.touch});
 const p=await ctx.newPage(); p.errs=[]; p.ext=[];
 p.on("pageerror",e=>p.errs.push(e.message)); p.on("console",m=>{ if(m.type()==="error") p.errs.push(m.text()); });
 p.on("request",r=>{ const u=r.url(); if(!u.startsWith(base)&&!/^(data|blob):/.test(u)) p.ext.push(u); });
 /* ソフトウェア描画では、前のページの後片付けで読み込みが遅れる・まれに止まることがある (CI)。止まったらページを作り直して 1 回だけやり直す */
 try{ await p.goto(base+"index.html"+(opt.q||""),{timeout:retry? 60000 : 90000}); await p.waitForFunction(()=>typeof startGame==="function"&&typeof THREE!=="undefined",null,{timeout:retry? 60000 : 90000}); }
 catch(e){ if(!retry) throw e; console.log("(読み込みが止まったので、新しいブラウザでやり直します: "+String(e.message).split("\n")[0]+")"); await ctx.close().catch(()=>{});
  if(b===BR.b){ const old=BR.b; BR.b=await chromium.launch({args:GL_ARGS}); old.close().catch(()=>{}); b=BR.b; } else { b=await chromium.launch({args:GL_ARGS}); }
  return newPage(b,base,opt,0); }
 /* 描画を止める (既定)。テストは値・画面の部品・エラーを確かめるので 3D の絵は要らない。GPU の無いソフトウェア描画は遅く、テストの大半の時間が描画だった。
  描いた絵が要る確認 (高画質の効果・スクリーンショット) は render:true */
 if(!opt.render&&!process.env.SMOKE_RENDER) await p.evaluate(()=>{ THREE.WebGLRenderer.prototype.render=function(){}; });
 await p.waitForTimeout(500);
 await p.evaluate(()=>{ P.coffee=false; });   // 朝の打ち合わせは別に確認
 if(!opt.gfx) await p.evaluate(()=>{ P.gfx="low"; });   // 速さを見る確認は軽い画質で (ソフトウェア描画は遅い)。高画質は別に確認
 return p; }
const noErr=(p)=>p.errs.filter(e=>!/vehicle-private|404/.test(e));
async function shot(p,name){ fs.mkdirSync(OUT,{recursive:true}); await p.screenshot({path:path.join(OUT,name+".png"),timeout:90000}); }   // 描画の重い場面 (予選を 5 種続けたあと) は CI の CPU 描画で 30 秒を超えることがある
(async()=>{
 const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`;
 const b=await chromium.launch({args:GL_ARGS}); BR.b=BR.orig=b;
 const T0=Date.now();
 try{
 // ---- 画質「PV」: 植物・人・地面・仕上げがエラーなく動き、当たり判定の置き場所は「最高」と同じ ----
 if(PART!=="main"){ const p=await newPage(b,base,{gfx:true,render:true}); await p.setViewportSize({width:480,height:270});   // CPU で描くと 1 コマに数秒かかるので、画面を小さくする
  const start=(g)=>p.evaluate(g=>{ P.gfx=g; P.mode="race"; startGame(); const o={n:0,people:0,sum:0};   // 始めた直後 (同じ区画) の当たり判定の数と位置で比べる
   for(const l of Collide.owners.values()) for(const i of l){ if(i.w!=="race") continue; if(i.kind==="person"){ o.people++; continue; } o.n++; o.sum=(o.sum+Math.round((i.x??i.ax)*50)*7+Math.round((i.z??i.az)*50)*13+Math.round((i.r||i.L||0)*100))%1e9; } return JSON.stringify(o); },g);
  const st=()=>p.evaluate(()=>({nodes:PV.nodes.size,near:PV.near.filter(Boolean).reduce((a,I)=>a+I.o[0].count,0),people:PVP.st==='ok'&&Object.values(PVP.I||{}).reduce((a,I)=>a+I.m.count,0),post:!!Post.pvOn,bad:View.renderer.info.programs.filter(q=>q.diagnostics).length,err:View.renderer.getContext().getError()}));
  await start("ultra"); await p.waitForTimeout(3000); const u=await start("ultra"); await p.waitForTimeout(1500);   // 1 回目で植生のデータを読む
  const v=await start("pv"); await p.waitForFunction(()=>PV.st==="ok"&&PV.near.some(Boolean)&&Post.pvOn&&PVP.st==="ok"&&Object.values(PVP.I||{}).some(I=>I.m.count>0),null,{timeout:300000}); const a=await st(); await start("ultra"); await p.waitForTimeout(3000); const w=await st();
  check("画質「PV」の植物・人・仕上げ、物の置き場所、「最高」へ戻す",u===v&&a.nodes>0&&a.near>0&&a.people>0&&a.post&&!a.bad&&!a.err&&!w.post&&!w.bad&&!noErr(p).length,JSON.stringify({u,v,a,w,e:noErr(p).slice(0,3)}));
  // 押し出し: 手首が車の後ろの縁のすぐ後ろ・縁の下面より下にある (上面のソーラーパネルに触らない)。両足のどちらかは地面に着いている
  { await start("pv"); await p.waitForFunction(()=>PV.st==="ok"&&PV.near.some(I=>I&&I.n>0)&&Post.comp,null,{timeout:300000});   // 仕事を減らす工夫 (js/render/thrift.js): 描かない木は本当に画面の外か、コマの間引き、外した標識の後始末
   await p.evaluate(()=>{ P.srQ="1"; Post.dispose(); Post.render(View.renderer,View.scene,View.camera); });   // 100% で描くときは、2 枚目の描画先を使わない
   const g=await p.evaluate(()=>{ const c=View.camera, S=new THREE.Sphere(), m=new THREE.Matrix4(), o={n:0,nm:0,bad:0,order:true};
    for(let k=0;k<4;k++){ c.rotateY(Math.PI/2); c.updateMatrixWorld(); PV.split(View); const F=new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(c.projectionMatrix,c.matrixWorldInverse)); for(const I of PV.near){ if(!I||!I.n) continue; o.n+=I.n; o.nm+=I.nm; if(!(I.nm<=I.ns&&I.ns<=I.n)) o.order=false; for(let i=I.nm;i<I.n;i++){ m.fromArray(I.im.array,i*16); for(const q of I.o){ if(!q.geometry.boundingSphere) q.geometry.computeBoundingSphere(); S.copy(q.geometry.boundingSphere).applyMatrix4(m); if(F.intersectsSphere(S)) o.bad++; } } } }
    const hz=f=>{ const T=Object.assign(Object.create(Thrift),{_t:0,_s:[],div:1,last:0,hz:0}); let d=0; for(let i=1;i<=f*3;i++) if(!T.skip(1000+i*1000/f)&&i>f*2) d++; return d; }; o.hz=[60,75,120,144,165,240].map(hz);
    const r=View.renderer, pr=r.properties; o.rt=!!(pr&&pr.get(Post.comp.renderTarget1).__webglFramebuffer); Scenery._signMats=Scenery._signMats||new Map(); const t=new THREE.Texture(); let gone=0; t.addEventListener("dispose",()=>gone++); SIGN_CACHE.set("smoke|x",t); for(let i=0;i<36;i++) Thrift.signs(View); o.sign=gone===1&&!SIGN_CACHE.has("smoke|x"); return o; });
   check("画質「PV」の節約: 省いた木は画面の外・コマ数の上限・標識の絵の後始末",g.n>0&&g.nm<g.n&&g.order&&!g.bad&&!g.rt&&g.sign&&g.hz.every((v,i)=>Math.abs(v-[60,75,60,72,82.5,60][i])<=1)&&!noErr(p).length,JSON.stringify({g,e:noErr(p).slice(0,3)})); }
  { const r=await p.evaluate(()=>{ const V=View, o={n:0,hit:0,gap:0,j:0}, hit=(x,z)=>V.branches.some(b=>b.pts.some((a,i)=>{ const c=b.pts[i+1]; if(!c) return false; const ex=c.x-a.x, ez=c.z-a.z, t=clamp(((x-a.x)*ex+(z-a.z)*ez)/(ex*ex+ez*ez||1),0,1); return Math.hypot(a.x+ex*t-x,a.z+ez*t-z)<b.half+.3; }));   // 脇道の口にガードレールを立てても、脇道の上には 1 本も立たない
    for(const b of V.branches.filter(b=>b.mouth&&b.sJ>40&&b.sJ+60<V.road.builtS).slice(0,8)){ const q=V.roadPoint(b.sJ), B=new GeoBatch(), R=Guardrail.place(V,B,q,b.sJ,30,0); o.j++; o.n+=R.length; if(!B.p.every(Number.isFinite)) o.hit+=1000; for(const [x,z] of R) if(hit(x,z)) o.hit++; if(R.length<62) o.gap++; } return o; });
   check("ガードレールは脇道の口で切れる",r.j>0&&r.n>0&&!r.hit&&r.gap===r.j&&!noErr(p).length,JSON.stringify(r)); }
  await p.evaluate(()=>{ P.srQ="auto"; });
  { const r=await p.evaluate(()=>{ const V=View, R=V.renderer, o={}, px=()=>{ for(let i=0;i<2;i++) Post.render(R,V.scene,V.camera); const gl=R.getContext(), w=gl.drawingBufferWidth, h=gl.drawingBufferHeight, a=new Uint8Array(w*h*4); gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a); return a; };   // 遠くの細かい部品を省いても絵は変わらない・「最軽」も描ける・GPU の時間が測れなくても細かさを下げる
    const cut=()=>{ FineBatch.frame(V); let n=0, a=0; for(const c of V.road.chunks){ FineBatch.update(c.mesh,V.camera); for(const m of c.mesh.fines||[]){ const u=m.geometry.userData; a+=u.all; n+=Math.min(u.all,m.geometry.drawRange.count); } } return [n,a]; };
    FineBatch.off=true; cut(); const A=px(); FineBatch.off=false; const c=cut(), B=px(); let big=0; for(let i=0;i<A.length;i++) if(Math.abs(A[i]-B[i])>28) big++; o.cut=c[0]<c[1]&&c[0]>0; o.big=+(big/A.length*100).toFixed(3);
    const l0=P.pvLv; P.pvLv="3"; Perf.pvApply(); V.update(1/60); const C=px(); o.lv=GFX.pvLevel(); o.sh=V.sunLight.shadow.mapSize.x; let s=0; for(const v of C) s+=v; o.lum=+(s/C.length).toFixed(0); P.pvLv=l0; Perf.pvApply(); px();
    const D=DynRes, k={s:D.s,fx:D.fx,js:Perf.js,tc:D.tCheck,off:P.dynRes,f:D.off}; P.dynRes=true; D.fx=false; D.s=1; Perf.js=5; D.ft=Array(40).fill(40); D.tCheck=0; D.tF=performance.now()-40; D.off=()=>false; D.noTimer(); o.low=D.s; D.off=k.f; D.s=k.s; D.fx=k.fx; Perf.js=k.js; D.tCheck=k.tc; P.dynRes=k.off; D.ft=[];
    PerfLog.L=[]; PerfLog.t0=performance.now()-11000; PerfLog.d=Array(50).fill(20); PerfLog.last=0; const on=PerfLog.on; PerfLog.on=()=>true; PerfLog.begin(); PerfLog.end(performance.now()); PerfLog.on=on; o.log=PerfLog.L[0]||""; return o; });
   check("画質「PV」の軽量化: 細かい部品・最軽・時間の測れない PC・重さの記録",r.cut&&r.big<.05&&r.lv===3&&r.sh===1024&&r.lum>20&&r.low<1&&/50\.0 fps/.test(r.log)&&!noErr(p).length,JSON.stringify(r)); }
  { const r=await p.evaluate(()=>{ const R=View.renderer, gl=R.getContext(), q0=P.srQ, o={}, run=q=>{ P.srQ=q; for(let i=0;i<2;i++) Post.render(R,View.scene,View.camera); const w=gl.drawingBufferWidth, h=gl.drawingBufferHeight, a=new Uint8Array(w*h*4); gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,a); let s=0; for(let i=0;i<a.length;i+=4) s+=a[i]+a[i+1]+a[i+2]; return {w,h,m:s/(w*h*3),rt:Math.floor(Post.comp.renderTarget1.width),a}; };   // 小さく描いて戻しても、画面の大きさ・明るさ・絵は同じ
    const A=run("1"), B=run("0.67"); let d=0; for(let i=0;i<A.a.length;i++) d+=Math.abs(A.a[i]-B.a[i]); P.srQ=q0; Post.render(R,View.scene,View.camera); o.size=A.w===B.w&&A.h===B.h; o.rt=+(B.rt/A.rt).toFixed(2); o.m=+(B.m-A.m).toFixed(2); o.d=+(d/A.a.length).toFixed(2); o.lum=+A.m.toFixed(1); o.err=gl.getError(); return o; });
   check("画質「PV」の超解像: 小さく描いても画面の大きさと明るさは同じ",r.size&&Math.abs(r.rt-.67)<.02&&Math.abs(r.m)<2&&r.d<12&&r.lum>20&&!r.err&&!noErr(p).length,JSON.stringify(r)); }
  { const r=await p.evaluate(()=>{ const V=View, o={n:0,hit:[],name:["Jenkins Road Traffic lights, t/o on Straight ahead right","Speed Limit 80 km/h Traffic lights","B56 Wilmington t/o Left (to Sydney)","Powell Creek H/S t/o on right","Batchelor / Litchfield t/o on right"].map(t=>Scenery.signName(t)).join(";"),pad:0,top:0};   // 標識は本線・脇道の上に立たず、名前は途中で切れない
    for(const c of V.road.chunks) for(const m of c.mesh.children){ if(!m.isMesh||!m.geometry||m.geometry.type!=="PlaneGeometry"||m.scale.x>6||m.scale.x===1&&m.scale.y===1) continue; const {x,z}=m.position; o.n++; if(Scenery.mainHit(V,x,z,-.3)||Guardrail.onBranch(V,x,z,-.3)) o.hit.push([+x.toFixed(1),+z.toFixed(1)]); }
    const R={lots:[],pts:V.road.pts}; Scenery.padLots({view:{road:R,roadPoint:s=>V.roadPoint(s)},pads:[[40,70,-20,-8,0],[40,70,-12,12,0],[40,70,5,5,0]]}); o.pad=R.lots.length;   // 片側だけ・幅 0 の敷地でも終わる
    const T=Scenery.groundTop({grp:null,view:V}), E=V.road.builtS-2; for(let k=60;k<E;k+=60) for(const l of [-60,-30,30,60]){ const q=V.roadPoint(k), h=T(q.x+Math.cos(q.h)*l,q.z+Math.sin(q.h)*l); if(h!==null&&Math.abs(h-q.y)<40) o.top++; } return o; });
   check("標識は道の上に立たず名前が切れない・敷地と地面の高さ",r.n>0&&!r.hit.length&&r.name==="Jenkins Road;;Wilmington|B56;Powell Creek Homestead;Batchelor\nLitchfield"&&r.pad>0&&r.pad<80&&r.top>0&&!noErr(p).length,JSON.stringify(r)); }
  { const r=await p.evaluate(()=>{ const o={bad:0,n:{}}, near=k=>RN_EVENTS.filter(e=>e.k==="rail"&&Math.abs(e.km-k)<1).length;   // 川床・踏切・鉄道の橋: 形に壊れた数が無く、同じ線路を橋と踏切の両方で描かない
    for(const [t,n] of [["river","Roe Creek bridge"],["rail","Railway crossing"],["rail","Railway Station t/o on right"]]){ const g=View.mkLandmark({km:Engine.st.km+.2,t,n}); let c=0; g.traverse(m=>{ if(!m.geometry||!m.geometry.attributes.position) return; c++; if(!m.geometry.attributes.position.array.every(Number.isFinite)) o.bad++; }); o.n[n]=c; }
    o.twice=near(1507); o.over=OsmRoute.gseps().some(g=>g.km===1507&&g.rel===-1&&g.rail); o.lift=!!OsmRoute.gsepBump(1507); return o; });
   check("画質「PV」の川床・踏切・鉄道の橋",!r.bad&&r.n["Roe Creek bridge"]>3&&r.n["Railway crossing"]>4&&r.n["Railway Station t/o on right"]===0&&r.twice===1&&r.over&&r.lift&&!noErr(p).length,JSON.stringify({r,e:noErr(p).slice(0,3)})); }
  await start("pv"); await p.waitForFunction(()=>PVP.st==="ok",null,{timeout:300000}); await p.evaluate(()=>{ Object.defineProperty(View,"pushOn",{configurable:true,get:()=>true,set(){}}); }); await p.waitForFunction(()=>PushCrew.pv&&PushCrew.k>.98,null,{timeout:300000}); await p.waitForTimeout(1500);
  const h=await p.evaluate(()=>{ const out=[]; for(const I of PushCrew.pv) for(const q of I.l){ const J=I.e.J, e=PushCrew.edges[q.row], c=PushCrew.g.worldToLocal(View.car.localToWorld(new THREE.Vector3(q.x,e[0],e[1]))); for(const s of [0,1]){ const w=PVRig.mir(J.wrist,s?-1:1), k=(PVRig.I.handL+s*4)*12, B=q.B, v=[0,4,8].map(a=>B[k+a]*w[0]+B[k+a+1]*w[1]+B[k+a+2]*w[2]+B[k+a+3]); out.push([+(v[1]*q.s-c.y).toFixed(3),+(q.z-v[2]*q.s-c.z).toFixed(3)]); } const f=[0,1].map(s=>{ const a=J.ankle, k=(PVRig.I.footL+s*3)*12, B=q.B; return Math.min(...[J.heel,J.ball].map(t=>{ const w=PVRig.mir(t,s?-1:1); return B[k+4]*w[0]+B[k+5]*w[1]+B[k+6]*w[2]+B[k+7]; })); }); out.push(+Math.min(...f).toFixed(3)); } return out; });
  check("画質「PV」の押し出し: 手は後ろの縁の下側・足は地面",h.length===6&&h.every(q=>Array.isArray(q)? q[0]<0&&q[0]>-.08&&Math.abs(q[1])<.08 : Math.abs(q)<.03),JSON.stringify(h));
  const lv=await p.evaluate(()=>["Intel(R) UHD Graphics 620","Intel(R) Iris(R) Xe Graphics","Intel(R) Arc(TM) A750 Graphics","NVIDIA GeForce RTX 4060","AMD Radeon RX 6600","AMD Radeon(TM) Graphics"].map(g=>GFX.pvHw("ANGLE (x, "+g+" Direct3D11)")).join());
  check("画質「PV」の重さ: 内蔵 GPU は軽く、グラフィックボードはそのまま",lv==="2,2,0,0,0,2",lv);
  // 運転席: 手は走行中だけ出る。降車手順の対象はどれも、ハンドルや縁の陰にならず照準で選べる。液晶は 16 文字 × 2 行
  await p.evaluate(()=>{ Object.defineProperty(View,"pushOn",{configurable:true,writable:true,value:false}); }); await start("pv"); await p.waitForFunction(()=>PVCar.st==="none"||PVCab.st==="none"||PVCab.on()&&PVCab.hd,null,{timeout:300000});
  if(await p.evaluate(()=>PVCab.on())){ const wait=()=>p.evaluate(()=>new Promise(ok=>{ let n=0; const f=()=>++n>3?ok():requestAnimationFrame(f); f(); })), hand=()=>p.evaluate(()=>PVCab.hd.every(h=>h.m.visible));
   await p.evaluate(()=>{ View.cam=2; Crew.phase="drive"; if(Crew.st) Crew.st.wheel=true; }); await wait(); const on=await hand(); const led=await p.evaluate(()=>{ const n=performance.now, o=[]; for(const q of [-1,1,2,0]){ const v=[]; for(const t of [80100,80500]){ performance.now=()=>t; Engine.st.signal=q; Cockpit.sync(View,Engine.st); v.push(Cockpit.pvLed.map(g=>+g.visible).join("")); } o.push(v.join("/")); } performance.now=n; Engine.st.signal=0; return o; }); await p.evaluate(()=>{ window._cp=P.crewProc; P.crewProc=true; Crew.reset(); Engine.st.v=0; Crew.startEgress(); }); await wait(); const off=await hand(), hit={};
   for(const id of ["pbrake","motor","belt","bandL","bandR","canopy","wheel"]){ await p.evaluate(id=>{ Crew.mouseNDC=null; Crew.aim(id); },id); await wait(); hit[id]=await p.evaluate(()=>{ Crew.pick(); return Crew.hover&&Crew.hover.id; }); }
   const lcd=await p.evaluate(()=>{ const k=Cockpit.page, o=[]; for(let i=0;i<Cockpit.PAGES;i++){ Cockpit.page=i; const L=Cockpit.lines(Engine.st); o.push(L.length===2&&L.every(t=>t.length<=16)); } Cockpit.page=k; Crew.phase="drive"; Crew.hideUI(); P.crewProc=_cp; return o; });
   check("画質「PV」の運転席: 手の出し入れ・降車手順の照準・液晶の字数・ウインカーの緑の LED",on&&!off&&led.join()==="10/00,01/00,11/00,00/00"&&Object.entries(hit).every(([a,b])=>a===b)&&lcd.length===4&&lcd.every(Boolean)&&!noErr(p).length,JSON.stringify({on,off,led,hit,lcd,e:noErr(p).slice(0,3)})); }
  // 町の看板・店先と Hidden Valley: 作り込みの部品ができ、人が残り、レースへ戻ると画面の表示も戻る
  { await p.evaluate(()=>{ Object.defineProperty(View,"pushOn",{configurable:true,writable:true,value:false}); }); await start("pv");
   const t=await p.evaluate(()=>{ const lv=GFX.pvLevel; GFX.pvLevel=()=>0; let n=0, bad=0; try{ EventGame.jump(3021.1,10.2); View.ensureRoad(View.sOfKm(3021.3)); View.scene.traverse(o=>{ if(o.isMesh&&o.material===(SceneMats._m.pvsign||{}).mat){ const a=o.geometry.attributes.position; n+=a.count; for(let i=0;i<a.count;i+=7) if(!Number.isFinite(a.getX(i)+a.getY(i)+a.getZ(i))) bad++; } }); } finally{ GFX.pvLevel=lv; } return {n,bad}; });
   const h=await p.evaluate(()=>{ P.mode="test"; startGame(); modalPause=false; let n=0; for(const N of PVP.nodes){ let g=N.grp; while(g.parent) g=g.parent; if(g===Test.scene||g===View.scene) n+=N.list.length; } return {n}; }); await p.waitForFunction(()=>document.body.classList.contains("hv-on"),null,{timeout:300000}); await start("pv"); const back=await p.evaluate(()=>!document.body.classList.contains("hv-on"));
   check("画質「PV」の町の看板と Hidden Valley のピット",t.n>0&&!t.bad&&h.n>40&&back&&!noErr(p).length,JSON.stringify({t,h,back,e:noErr(p).slice(0,3)})); }
  // 夜営: テント・人・明かりができ、発つと消えて、前照灯の光源と植物が元に戻る。雨: 走り直した後も雨筋が今の場面にある
  { await start("pv"); await p.waitForFunction(()=>PV.st==="ok",null,{timeout:300000});
   const c=await p.evaluate(async()=>{ const S=View.car.userData.headSpot, a0=S.angle, op=TiltDecide.open, cf=Coffee.onCamp, lv=GFX.pvLevel, es=Engine.st; TiltDecide.open=function(){}; Coffee.onCamp=function(){}; GFX.pvLevel=()=>0; const w=n=>new Promise(ok=>{ const f=()=>--n<0?ok():requestAnimationFrame(f); f(); }); try{
     P.crewProc=false; es.hour=18.8; Engine.enterCamp(); modalPause=false; await w(3); const o={tents:PVC.tents.length,ppl:!!PVC.ppl&&PVC.ppl.children.length>0,in:!!PVC.grp&&PVC.grp.parent===View.scene,lamp:S.angle>1&&S.intensity>0,nan:0}; PVC.grp.traverse(q=>{ if(q.isMesh&&q.geometry.attributes.position){ const P0=q.geometry.attributes.position; for(let i=0;i<P0.count;i+=17) if(!Number.isFinite(P0.getX(i)+P0.getY(i)+P0.getZ(i))) o.nan++; } });
     es.camp=false; es.hour=10; await w(3); o.gone=!PVC.grp&&S.angle===a0&&![...PV.nodes].some(N=>N.list.some(t=>t.camp)); const q={type:"squall",factor:.1}; Object.defineProperty(es,"weather",{configurable:true,get(){ return q; },set(){}}); await w(3); o.rain=Rain.lines.visible&&Rain.lines.parent===View.scene&&Rain.pvOn===true; delete es.weather; es.weather=null; return o; } finally{ TiltDecide.open=op; Coffee.onCamp=cf; GFX.pvLevel=lv; } });
   check("画質「PV」の夜営と雨",c.tents===5&&c.ppl&&c.in&&c.lamp&&!c.nan&&c.gone&&c.rain&&!noErr(p).length,JSON.stringify({c,e:noErr(p).slice(0,3)})); }
  await p.context().close(); }
 if(PART!=="pv"){
 // ---- 画質「高」: ポストプロセスと映り込みの環境がエラーなく動く ----
 { const p=await newPage(b,base,{gfx:true,render:true});
  await p.evaluate(()=>{ P.gfx="high"; P.mode="race"; startGame(); }); await p.waitForTimeout(4000);
  const g=await p.evaluate(()=>({post:!!Post.comp&&Post.want(),env:!!EnvLight.rt&&View.scene.environment===EnvLight.rt.texture,pbr:View.car.userData.upperTilt.children[0].children.some(m=>m.material&&m.material.isMeshPhysicalMaterial&&m.material.clearcoat>0.5)}));
  { // 道端の枯れ草: 置く数・数値・路面の外。野営地の床の上には出さない
   const v=await p.evaluate(()=>{ const V=View, s=V.s, L=[]; for(let i=Math.floor(s/6);i<Math.floor(s/6)+4;i++) L.push(...Grass.cell(V,i)); const pads=[[0,0,1,0,18,14,30]];
    return {fin:L.every(Number.isFinite),on:Grass._onPad(pads,18,0),off:Grass._onPad(pads,2,0)||Grass._onPad(pads,18,31),max:Grass.mesh? Math.max(Grass.mesh.count,Grass.meshFar.count) : 0}; });
   check("道端の草の配置と野営地の床の除外",v.fin&&v.on&&!v.off&&v.max<=18000,JSON.stringify(v)); }
  { // 途中の町 (Tennant Creek): 裏通り・曲がり角の内側の地面ができ、地面が路面より上に出ない。町の外では働かない
   await p.evaluate(()=>EventGame.jump(987.7,10.2)); await p.waitForTimeout(1500);
   const v=await p.evaluate(()=>{ const V=View, R=V.road.pts, M=[], st=[]; V.scene.traverse(o=>{ if(o.name==="townInfill") M.push(o); if(o.name==="cityStreets") st.push(o); });
    let over=0, n=0, bad=0; for(const m of M){ const a=m.geometry.attributes.position; for(let i=0;i<a.count;i++){ const x=a.getX(i), y=a.getY(i), z=a.getZ(i); n++; if(![x,y,z].every(Number.isFinite)) bad++; for(let k=0;k<R.length;k+=2){ const q=R[k]; if((q.x-x)**2+(q.z-z)**2<(q.R||5)**2&&y>q.y-0.05){ over++; break; } } } }
    return {town:(Town.at(987.7)||{}).name,out:Town.at(1100),infill:M.length,streets:st.length,n,over,bad,real:[984.9,985.8,986.9].every(k=>Route.real(k))&&!Route.real(983),plane:V.ground.geometry.attributes.position.count>=200&&V.ground.position.y<V.roadPoint(V.s).y-0.5}; });
   check("途中の町 (Tennant Creek) の裏通りと地面",v.town==="Tennant Creek"&&!v.out&&v.infill>0&&v.streets>0&&!v.over&&!v.bad&&v.real&&v.plane,JSON.stringify(v)); }
  { // Alice Springs の CS: 競技場の芝があり、柵・建物・木が路面に掛からない (道の上で当たりを調べる)
   await p.evaluate(()=>EventGame.jump(1495.97,10.2)); await p.waitForTimeout(1500);
   const v=await p.evaluate(()=>{ const V=View; let oval=0, n=0; V.scene.traverse(o=>{ if(o.name==="aliceOval") oval++; }); const hit=[];
    for(let k=1495.9;k<1496.3;k+=0.002){ const q=V.roadPoint(V.sOfKm(k)); for(const f of [-0.6,0,0.6]){ const w=(f<0?q.L:q.R)||4; n++; if(Collide.test(q.x+Math.cos(q.h)*w*f,q.z+Math.sin(q.h)*w*f,q.h,1.2,2)) hit.push(+k.toFixed(3)); } }
    return {oval,n,hit:hit.slice(0,6),own:Town.own(1496.095,-20.2)&&!Town.own(1496.115,18.9)}; });
   check("Alice Springs の CS の競技場・柵・建物が路面に掛からない",v.oval===1&&!v.hit.length&&v.own,JSON.stringify(v)); }
  { // Port Augusta の CS: 競技場 2 面・広場があり、建物・柱が路面に掛からない。Coober Pedy の CS から先は赤みのある舗装
   await p.evaluate(()=>EventGame.jump(2720.05,10.2)); await p.waitForTimeout(1500);
   const v=await p.evaluate(()=>{ const V=View; let lawn=0, lot=0, bad=0; V.scene.traverse(o=>{ if(o.name==="paLawn"||o.name==="paLot"){ if(o.name==="paLawn") lawn++; else lot++; for(const a of o.geometry.attributes.position.array) if(!Number.isFinite(a)) bad++; } }); const hit=[];
    for(let k=2719.95;k<2720.42;k+=0.002){ const q=V.roadPoint(V.sOfKm(k)); for(const f of [-0.6,0,0.6]){ const w=(f<0?q.L:q.R)||4; if(Collide.test(q.x+Math.cos(q.h)*w*f,q.z+Math.sin(q.h)*w*f,q.h,1.2,2)) hit.push(+k.toFixed(3)); } }
    let over=0; { const ray=new THREE.Raycaster(), D=new THREE.Vector3(0,-1,0); let L=null; V.scene.traverse(o=>{ if(o.name==="paLot") L=o; }); L.updateMatrixWorld(true); for(let k=2720.04;k<2720.2;k+=0.002){ const q=V.roadPoint(V.sOfKm(k)); for(const f of [-.9,-.5,0,.5,.9]){ const w=(f<0?q.L:q.R)||4; ray.set(new THREE.Vector3(q.x+Math.cos(q.h)*w*f,q.y+20,q.z+Math.sin(q.h)*w*f),D); const h=ray.intersectObject(L)[0]; if(h&&h.point.y>q.y-.02) over++; } } }
    return {lawn,lot,bad,over,hit:hit.slice(0,6),own:Town.own(2720.126,-89.9),seal:ROAD_SEAL.every(r=>r[0]<r[1]&&r[4]>=.7)}; });
   check("Port Augusta の CS の競技場・広場・建物が路面に掛からない",v.lawn===2&&v.lot===1&&!v.bad&&!v.over&&!v.hit.length&&v.own&&v.seal,JSON.stringify(v)); }
  { // Katherine: 川の橋 (水面・深さ)、本通りの分離帯、ルートが本通りを直進すること、店・柱・木が路面に掛からないこと、計量所の広場
   const scan=async(at,a,b)=>{ await p.evaluate(k=>EventGame.jump(k,10.2),at); await p.waitForTimeout(1500);
    return p.evaluate(([a,b])=>{ const V=View, hit=[], ch=[]; let water=0; V.scene.traverse(o=>{ if(o.name==="riverWater") water++; if(o.userData&&o.userData.kmA!=null) ch.push([o.userData.kmA,o.userData.kmB]); });
     let miss=0, n=0; for(let k=a;k<b;k+=0.003){ n++; if(!ch.some(c=>k>=c[0]&&k<c[1])) miss++; const q=V.roadPoint(V.sOfKm(k)), m=q.m1||0; for(const w of [-q.L*.8,-q.L*.3,m+(q.R-m)*.3,m+(q.R-m)*.8]) if(Collide.test(q.x+Math.cos(q.h)*w,q.z+Math.sin(q.h)*w,q.h,1.2,2)) hit.push([+k.toFixed(3),+w.toFixed(1)]); }
     const r=V.roadPoint(V.sOfKm(314.18)), h=k=>V.roadPoint(V.sOfKm(k)).h; let bend=0; for(let k=Math.max(a,314.35);k<b;k+=.05) bend=Math.max(bend,Math.abs(h(k)-h(Math.max(a,314.35)))); const m=V.roadPoint(V.sOfKm((a+b)/2));
     return {n,miss,water,hit:hit.slice(0,6),wd:+r.wd.toFixed(1),bend:+bend.toFixed(2),med:+(m.m1||0).toFixed(1),dual:!!m.dual}; },[a,b]); };
   const v=await scan(314.3,314.0,314.6), u=await scan(314.85,314.6,315.15), real=await p.evaluate(()=>[313.8,314.2,315,315.4,316.2].every(k=>Route.real(k))&&!OsmRoute.waterAt(314.4));
   await p.evaluate(()=>EventGame.jump(321.9,10.2)); await p.waitForTimeout(1500);
   const w=await p.evaluate(()=>{ let pad=0, over=0; const V=View; V.scene.traverse(o=>{ if(o.name!=="weighPad") return; pad++; const a=o.geometry.attributes.position; for(let i=0;i<a.count;i++) if(!Number.isFinite(a.getY(i))) over++; }); const hit=[]; for(let k=321.86;k<322.1;k+=.003){ const q=V.roadPoint(V.sOfKm(k)); for(const f of [-.6,0,.6]) if(Collide.test(q.x+Math.cos(q.h)*q.L*f,q.z+Math.sin(q.h)*q.L*f,q.h,1.2,2)) hit.push(+k.toFixed(3)); } return {pad,over,hit:hit.slice(0,5)}; });
   check("Katherine の橋・本通り・計量所",[v,u].every(q=>!q.miss&&!q.hit.length&&q.bend<.35)&&v.water>0&&v.wd>8&&u.med>5&&u.dual&&real&&w.pad===1&&!w.over&&!w.hit.length,JSON.stringify([v,u,real,w])); }
  check("画質「高」: ブルーム・映り込み・塗装",g.post&&g.env&&g.pbr&&noErr(p).length===0,JSON.stringify(g)+" "+noErr(p).slice(0,2).join(" | "));
  const light=await p.evaluate(()=>{
   // 8 bit の白い点の周囲だけが発光すること。サイズ変更後は端数も覆う。
   const r=View.renderer, old=r.getRenderTarget(), bloom=Post.makeBloom();
   const data=new Uint8Array(32*32*4), tex=new THREE.DataTexture(data,32,32,THREE.RGBAFormat);
   const pixel=new Uint8Array(4), read=x=>{ r.readRenderTargetPixels(bloom.output,x,4,1,1,pixel); return pixel[0]; };
   try{
    bloom.setSize(17,9);
    const resize=bloom.output.width===5&&bloom.output.height===3;
    bloom.setSize(32,32); data.fill(128); tex.needsUpdate=true; bloom.render(r,null,{texture:tex});
    const dark=read(4);
    for(let y=16;y<20;y++) data.fill(255,(32*y+16)*4,(32*y+20)*4);
    tex.needsUpdate=true; bloom.render(r,null,{texture:tex});
    const center=read(4), edge=read(5), far=read(0);
    const sh=View.sunLight.shadow, offset=-sh.bias*(sh.camera.far-sh.camera.near);
    return {resize,dark,center,edge,far,offset,ok:resize&&dark===0&&center>edge&&edge>0&&far===0&&offset>0&&offset<.05};
   }finally{ r.setRenderTarget(old); tex.dispose(); bloom.dispose(); }
  });
  check("光のにじみ・縮小サイズ・車体の影のずれ",light.ok,JSON.stringify(light));
  const paint=await p.evaluate(()=>{
   const car=View.car.userData, cm=car.canopy, out=cm.userData.extMat;
   const roof=out[1].map, panel=car.upperTilt.children[0].children.find(m=>m.material&&m.material.clearcoatNormalMap);
   const copy=buildYATA(VEH.active?VEH.spec.body:YATA_PUBLIC_BODY,false,true);
   return {roof:!!roof&&roof===yataCanopyPaint(), glass:out[0].transparent&&!out[0].transmission,
    inside:!cm.userData.inMat[1].map, panel:!!panel&&panel.material.clearcoatNormalMap===yataLaminate(),
    reflection:!!panel&&panel.material.customProgramCacheKey()==="yataDeckReflection",
    shadow:copy.group.children.some(m=>m.material&&m.material.map===YATA_CACHE.contact&&Math.abs(m.position.y+(View.carDY||0)-.02)<1e-5)};
  });
  check("高画質の車番は外側だけ、封止材の再利用と車高補正後の接地影",Object.values(paint).every(Boolean),JSON.stringify(paint));
  const modules=await p.evaluate(()=>{
   const wing=View.car.userData.upperTilt.children[0];
   const m=wing.children.find(o=>o.material&&o.material.clearcoatNormalMap).material;
   const layout=YATA_MODULES.join("").replace(/ /g,"");
   const maps=[m.map,m.clearcoatNormalMap,m.clearcoatRoughnessMap];
   return {deck:YATA_MODULES.every(row=>row.length===39)&&layout.length===384&&new Set(layout).size===25,
    reused:m.map===yataModuleMap("color")&&m.clearcoatRoughnessMap===yataCoating(),
    aligned:maps.every(t=>t.repeat.equals(m.map.repeat)&&t.offset.equals(m.map.offset)),
    reduced:yataModuleMap("color",false).image.width<m.map.image.width};
  });
  check("YATA のデッキ配置・反射の位置と画質別テクスチャ",Object.values(modules).every(Boolean),JSON.stringify(modules));
  const form=await p.evaluate(()=>{
   const car=View.car.userData, lenses=[];
   View.car.traverse(m=>{ if(m.isMesh&&m.material===car.headMat) lenses.push(m); });
   const glass=lenses.length===2&&lenses.every(m=>{
    const a=m.material, tint=m.geometry.attributes.color;
    return !a.map&&!a.emissiveMap&&a.metalness===0&&a.transparent&&!a.depthWrite&&
     a.vertexColors&&tint.itemSize===4&&tint.count===m.geometry.attributes.position.count&&tint.getW(0)<tint.getW(tint.count-1);
   });
   const body=buildYATA(YATA_PUBLIC_BODY,false,true), wing=body.tilt.children[0];
   const panel=wing.children.find(m=>m.material&&m.material.clearcoatNormalMap);
   const p=panel.geometry.attributes.position;
   let edge=-Infinity, center=-Infinity, finite=true;
   for(let i=0;i<p.count;i++) if(p.getZ(i)>YATA_PUBLIC_BODY.L/2-.01){
    if(Math.abs(p.getX(i))<.01) center=Math.max(center,p.getY(i));
    if(Math.abs(p.getX(i))>.75) edge=Math.max(edge,p.getY(i));
   }
   body.group.traverse(m=>{ if(m.isMesh) for(const a of Object.values(m.geometry.attributes)) finite=finite&&a.array.every(Number.isFinite); });
   const standard=buildYATA(YATA_PUBLIC_BODY,false,false);
   canopyWindow(standard.canopy,standard.marked);
   const rounded=[body,standard].every(y=>y.canopy.geometry.type==="SphereGeometry");
   return {glass,rounded,finite,crown:center>edge&&Number.isFinite(edge),tilt:body.canopy.parent===wing&&body.plate.parent===body.group,
    hatch:body.group.userData.hatches.length===2,opening:body.opening.w>0,
    standard:standard.marked&&!standard.canopy.material[0].transmission&&standard.canopy.material[1].map===yataCanopyPaint()&&
     !standard.tilt.children[0].children.some(m=>m.material&&m.material.clearcoatNormalMap)};
  });
  check("YATA の翼断面・丸いキャノピー・可動部・ガラスレンズと標準画質の外装",Object.values(form).every(Boolean),JSON.stringify(form));
  const hatch=await p.evaluate(()=>{
   const car=View.buildCarModelCopy().group, {wheels,hatches}=car.userData;
   const state=d=>{
    for(const w of wheels) if(w.front) w.g.rotation.set(0,d,0,"YZX");
    YataHatches.update(car,1);
    return hatches.map(h=>h.a);
   };
   const closed=state(0), left=state(.4), right=state(-.4);
   const attached=hatches.every(h=>h.g.children[0].children.some(m=>m.userData.noSnap));
   const fixed=hatches.every(h=>h.axis.clone().applyQuaternion(h.g.quaternion).distanceTo(h.axis)<1e-6);
   const {a,index}=hatches[0];
   wheels[index].g.rotation.x=1.8;
   YataHatches.update(car,1/60);
   const spin=Math.abs(hatches[0].a-a)<1e-7;
   for(const w of wheels) w.g.rotation.y=0;
   YataHatches.update(car,1/60);
   const returning=hatches[0].a>0&&hatches[0].a<a;
   const returned=state(0);
   wheels[index].g.rotation.y=.4;
   YataHatches.update(car,1/60);
   const separate=hatches[0].a>.1&&hatches[1].a===0;
   return {fixed,attached,spin,returning,separate,closed,left,right,returned};
  });
  check("ハッチは前輪ごとに上辺で開閉し、側面灯が追従",hatch.fixed&&hatch.attached&&hatch.spin&&hatch.returning&&hatch.separate&&
   [...hatch.closed,...hatch.returned].every(x=>x===0)&&[...hatch.left,...hatch.right].every(x=>x>.1&&x<.7),JSON.stringify(hatch));
  const logos=await p.evaluate(()=>{
   const gfx=P.gfx;
   try{
    P.gfx="low";
    const y=buildYATA(YATA_PUBLIC_BODY,false,false);
    canopyWindow(y.canopy,y.marked);
    const map=y.canopy.material[1].map, nose=yataNose();
    const c=document.createElement("canvas").getContext("2d");
    const {number,wordmark}=YATA_PUBLIC_MARKS;
    return {paths:[number,wordmark].every(m=>yataDrawMark(c,m,0,0,120,40)),
     public:VEH.active||yataMarks().number===number&&yataMarks().wordmark===wordmark,
     sides:!!map&&map===yataCanopyPaint()&&map.image.width===512&&!y.canopy.userData.inMat[1].map,
     nose:y.tilt.children[0].children.some(m=>m.material&&m.material.map===nose),
     ghost:!buildYATA(YATA_PUBLIC_BODY,true).marked};
   }finally{ P.gfx=gfx; }
  });
  check("公開版の YATA・61 と低画質のキャノピー・ノーズ",Object.values(logos).every(Boolean),JSON.stringify(logos));
  const mark=await p.evaluate(()=>{
   // 公開テストでは架空の中抜き図形を使う。設定の有無で画像サイズや外側の画素が変わらないこと。
   const cv=document.createElement("canvas"); cv.width=32; cv.height=16;
   const c=cv.getContext("2d"), shape={box:[0,0,10,10],
    layers:[["M0 0H10V10H0Z M3 3H7V7H3Z",[0,0,10,0,"#ff0000","#0000ff"]]]};
   const draw=m=>yataDrawMark(c,m,2,2,10,10);
   const fallback=!draw(null)&&!draw({...shape,layers:[...shape.layers,["M0 0H10V10Z","bad"]]});
   const ok=draw(shape), px=(x,y)=>c.getImageData(x,y,1,1).data;
   return {ok,fallback,hole:px(7,7)[3]===0,gradient:px(3,5)[0]>200&&px(10,5)[2]>200,
    outside:px(1,5)[3]===0,restored:c.getTransform().isIdentity};
  });
  check("車両設定のマークと未設定時の代替表示",Object.values(mark).every(Boolean),JSON.stringify(mark));
  await shot(p,"gfx-high"); await p.context().close(); }
 // ---- 朝の打ち合わせ (7:00〜7:50): 場面・議題・走り方・ドライバー交代 ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ P.coffee=true; P.coffeeSpeed=2; P.mode="race"; P.event=false; P.crewProc=false; DRIVER_NAMES=["A1","B2","C3","D4"]; startGame(); });
  // 見込みの計算 (走り方 5 通り) が終わるまで待つ。CPU が混んでいると 2 分を超えることがあり、途中で調べると予報が 1 日分しか出ない
  await p.waitForFunction(()=>Coffee.active&&Coffee.scene&&Coffee.est&&Coffee.est.def&&!Coffee.job,null,{timeout:360000}).catch(()=>{});
  const r=await p.evaluate(async()=>{ const es=Engine.st, o={h:+es.hour.toFixed(3),act:Coffee.active,ui:!!document.querySelector("#coffee .cf-panel"),hud:getComputedStyle(document.getElementById("hud-top")).visibility,
    drv:Crew.drivers.length,est:Coffee.est&&Object.values(Coffee.est).every(e=>e.kmDay>es.km),wx:Coffee.forecast().length};
   for(let i=0;i<4;i++){ Coffee.step=i; Coffee.draw(); } o.steps=document.querySelectorAll("#coffee .cf-steps button").length;
   const pl=Coffee.st().plan[es.day]; document.querySelector('#coffee [data-act="end"]'); pl.style="def"; pl.first=1; pl.swaps=[{n:1,to:3}]; const f0=Strategy.floor();
   Coffee.finish(); await new Promise(r=>setTimeout(r,2600)); o.f=+(Strategy.floor()-f0).toFixed(3); o.first=Crew.driverIdx; o.after=!Coffee.active&&es.coffee.done===es.day;
   o.hud2=getComputedStyle(document.getElementById("hud-top")).visibility; Engine.beginCS(RP_CS[0]); o.swap=Crew.drivers[Crew.driverIdx].name;
   es.coffee.style="flex"; es.coffee.flexK="zz"; es.coffee.flexT=-9; es.camp=false; Coffee.tick(es); o.flex=es.coffee.flexK; es.coffee.style="bet"; o.bet=Strategy.simulate(60).ok!==undefined&&Coffee.bet(); return o; });
  check("朝の打ち合わせ: 7:00 に場面と議題 4 つ・見込み・予報、決めた走り方とドライバー交代が走行に効く",r.h>=7&&r.h<7.5&&r.ui&&r.hud==="hidden"&&r.drv===4&&r.est&&r.wx>=2&&r.steps===4&&r.f===0.08&&r.first===1&&r.after&&r.hud2==="visible"&&r.swap==="D4"&&["atk2","atk","std","def","def2"].includes(r.flex)&&r.bet&&noErr(p).length===0,JSON.stringify(r)+" "+noErr(p).slice(0,2).join(" | "));
  // 夕方の話し合い (18:30〜19:15): 明日の予定の仮決めが翌朝の初期値になる
  await p.evaluate(()=>{ const es=Engine.st; es.coffee.style="std"; es.stopTimer=0; es.stopKind=null; es.camp=true; es.finished=false; es.hour=18.49; modalPause=false; if(typeof StopMenu!=="undefined"&&StopMenu.active) StopMenu.close(); });
  await p.waitForFunction(()=>Coffee.active&&Coffee.kind==="pm"&&Coffee.scene,null,{timeout:60000}).catch(()=>{});
  const pm=await p.evaluate(async()=>{ const es=Engine.st, d=es.day+1, o={kind:Coffee.kind,steps:document.querySelectorAll("#coffee .cf-steps button").length,pop:!!document.querySelector("#coffee .cf-pop.on")};
   for(let i=0;i<4;i++){ Coffee.step=i; Coffee.draw(); Coffee.say(); } o.lines=Coffee.lines.length; Coffee.st().plan[d].style="def2"; Coffee.finish(); await new Promise(r=>setTimeout(r,2600));
   o.night=es.coffee.plan[d].night&&es.coffee.plan[d].night.style; o.done=es.coffee.pmDone===es.day&&!Coffee.active; return o; });
  check("夕方の話し合い: 18:30 に 4 つの議題と話す人、明日の予定を仮決め",pm.kind==="pm"&&pm.steps===4&&pm.pop&&pm.lines>=3&&pm.night==="def2"&&pm.done&&noErr(p).length===0,JSON.stringify(pm));
  await p.context().close(); }
 // ---- AI (Gemini、擬似の返答): 話し合いのセリフが差し替わる・送る内容に名前や電力量が入らない・実車モデルでは使わない ----
 { const errs=[], bodies=[]; const p=await openRetry(async(b)=>{ const ctx=await b.newContext({viewport:{width:1280,height:720}}), p=await ctx.newPage(); p.on("pageerror",e=>errs.push(e.message));
  await p.route("**/*-private.*",r=>r.fulfill({status:404,body:""}));   // 公開モデルで確かめる
  await p.route("https://generativelanguage.googleapis.com/**",async rt=>{ const body=rt.request().postData()||""; bodies.push(body); const sys=JSON.parse(body).systemInstruction.parts[0].text;
   const text= sys.includes("JSON 配列")? JSON.stringify([{role:"tm",text:"AIテスト1"},{role:"elec",text:"AIテスト2"}]) : sys.includes("分析する")? "AI分析" : "AI戦略";
   await rt.fulfill({status:200,contentType:"application/json",body:JSON.stringify({candidates:[{content:{parts:[{text}]}}],usageMetadata:{promptTokenCount:10,candidatesTokenCount:5}})}); });
  return p; },base+"index.html",()=>typeof startGame==="function"&&typeof AI!=="undefined"); await p.waitForTimeout(500);
  const off=await p.evaluate(()=>{ AI.setKey(""); return AI.on(); });
  await p.evaluate(()=>{ AI.setKey("dummy"); P.aiOn=true; P.coffee=true; P.gfx="low"; P.mode="race"; P.event=false; P.crewProc=false; DRIVER_NAMES=["名前テスト甲","名前テスト乙"]; startGame(); });
  await p.waitForFunction(()=>Coffee.active&&Coffee.scene&&Coffee.est&&Coffee.est.flex&&!Coffee.job,null,{timeout:120000}).catch(()=>{});
  const r=await p.evaluate(async()=>{ Coffee.step=2; Coffee.draw(); Coffee.say(); await new Promise(r=>setTimeout(r,1500)); const o={ai:Coffee.ai,line:Coffee.lines[0]&&Coffee.lines[0].text,on:AI.on()};
   Coffee.finish(); await new Promise(r=>setTimeout(r,2600)); Engine.beginCS(RP_CS[0]); await new Promise(r=>setTimeout(r,1000)); o.cs=Radio.log.some(x=>String(x).includes("AI戦略"));
   VEH.active=true; o.real=AI.on(); VEH.active=false; return o; });
  const leak=bodies.filter(x=>/名前テスト/.test(x)).length;
  check("AI (擬似の返答): 話し合いのセリフ・CS のひとこと、名前は送らない、キーなし・実車モデルでは使わない",!off&&r.on&&r.ai&&r.line==="AIテスト1"&&r.cs&&r.real===false&&bodies.length>=2&&leak===0&&errs.length===0,JSON.stringify({off,...r,n:bodies.length,leak,errs:errs.slice(0,2)}));
  await p.context().close(); }
 // ---- 練習シナリオ (スコール) と無線の速度指示 ----
 { const p=await newPage(b,base);
  await p.click('#ent-practice'); await p.click('#ent-sub [data-sub="scn"]'); await p.click('#ent-scn button[data-v="squall"]');
  await p.evaluate(()=>{ P.mode="race"; P.crewProc=false; startGame(); }); await p.waitForTimeout(1500);
  const sc=await p.evaluate(()=>({km:Engine.st.km,day:Engine.st.day,ts:P.timeScale,wx:Engine.st.weatherPlan.length,real:RealWx.on()}));
  await p.evaluate(()=>{ Orders.nextKm=Engine.st.km; Engine.st.v=20; }); await p.waitForTimeout(1200);
  const od=await p.evaluate(()=>({cur:!!Orders.cur,ui:document.getElementById("hud-order").style.display}));
  await p.evaluate(()=>{ const es=Engine.st; es.km=Scenario.cur.goal+0.05; View.s=View.sOfKm(es.km); }); await p.waitForTimeout(1200);
  const rs=await p.evaluate(()=>({on:document.getElementById("scn-result").classList.contains("on"),last:Scenario.last}));
  check("練習シナリオ: 開始と採点",Math.abs(sc.km-760)<0.5&&sc.day===2&&sc.ts===12&&sc.wx===1&&!sc.real&&rs.on&&rs.last&&rs.last.score>=0,JSON.stringify({sc,rs}));
  check("無線の速度指示",od.cur&&od.ui==="flex",JSON.stringify(od));
  const ln=await p.evaluate(()=>{ const es=Engine.st, keep={km:es.km,st:es.stopTimer,camp:es.camp}, msgs=[]; const o=Radio.push; Radio.push=(m,w)=>{ if(w==="前方誘導車"&&/制限速度/.test(m)) msgs.push(m); };
   es.stopTimer=0; es.camp=false; es.v=20; Orders.limDone=new Set(); for(let k=300;k<316;k+=0.02){ es.km=k; Orders.limitNotice(es); } Radio.push=o; Object.assign(es,{km:keep.km,stopTimer:keep.st,camp:keep.camp}); return msgs; });
  check("制限速度の予告",ln.length>=3&&ln.every(m=>/この先 [0-9.]+ km で制限速度 \d+ km\/h \(現在 \d+ km\/h\)/.test(m)),ln.slice(0,3).join(" / "));
  // パンクの練習: 決めた地点でパンク → 止まると採点 (パンクした車輪・止まるまでの時間・振れ・ずれ・ロック・止めた位置)
  const fl=await p.evaluate(()=>{ Scenario.closeRes(); quitToMenu(); document.getElementById("scenario").value="flat"; startGame(); running=false; modalPause=false;
   const es=Engine.st, c=Scenario.cur, step=()=>{ Engine.step(1/60,1/60); View.update(1/60); Scenario.frame(es,1/60); };
   if(!c||!c.flat) return {ok:false}; c.flat.atKm=es.km; es.v=22; es.gear="D"; for(let i=0;i<10&&!c.flat.burst;i++){ es.v=22; step(); }
   const burst=c.flat.burst&&es.burst&&es.burstWheel!=null; for(let i=0;i<120&&!c.done;i++){ es.v=0; es.brakePhys=1; step(); }
   const res=document.getElementById("scn-result"), txt=res? res.innerText : ""; return {ok:true,burst,done:c.done,rows:/パンクした車輪/.test(txt)&&/止めた位置/.test(txt),last:Scenario.last}; });
  check("練習シナリオ: パンク (決めた地点でパンク、止まると採点)",fl.ok&&fl.burst&&fl.done&&fl.rows&&fl.last&&fl.last.id==="flat",JSON.stringify(fl));
  await p.evaluate(()=>{ Scenario.closeRes(); quitToMenu(); document.getElementById("scenario").value=""; });
  check("練習シナリオ: エラーなし",noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  await p.evaluate(()=>{ Scenario.closeRes(); quitToMenu(); document.getElementById("scenario").value=""; }); await p.context().close(); }
 // ---- スピン (後ろ向きに滑る・ブレーキで止まる)・タイヤ痕・道の外の柔らかい砂に沈む ----
 { const b3=await chromium.launch({args:GL_ARGS}), p=await newPage(b3,base);   // 別のブラウザで (長い計算のあと、次のページの読み込みが止まることがある)
  const r=await p.evaluate(()=>{ P.mode="race"; P.event=false; P.crewProc=false; startGame(); running=false; modalPause=false; Collide.enabled=false;
   const es=Engine.st, step=()=>{ Engine.step(1/60,1/60); View.update(1/60); };
   es.gear="D"; for(let i=0;i<30;i++){ es.v=20; step(); }
   const T=View.tire; T.r=2.6; T.vy=-3; let back=0, t=0, stop=null;
   for(;t<15;t+=1/60){ es.brakePhys= t>1.2? 1 : 0; step(); back=Math.min(back,T.ub||0); if(t>1.3&&es.v<0.05&&Math.abs(T.vy)<0.05&&!T.ub){ stop=t; break; } }
   const skid=Skid.n;
   // 道の外 (町の外で。スタート地点は道の外も舗装): 柔らかい斑 (道の端から 5 m) へ移して、4 m/s から惰性で
   EventGame.jump(60,10); es.gear="D"; es.brakePhys=0; let s0=View.s; for(let k=0;k<400&&Tire.softAt(s0,5)<0.9;k++) s0+=1;
   const q=View.roadPoint(s0), lat=(q.R||3.5)+5; View.cx=q.x+Math.cos(q.h)*lat; View.cz=q.z+Math.sin(q.h)*lat; View.ch=q.h+Math.PI/2; T.vy=0; T.r=0; T.ub=0;
   es.v=4; let tS=0; for(;tS<8&&es.v>0.01;tS+=1/60) View.update(1/60);   // (Engine は止めて: 止まったあとの停車の扱いに入らないよう、道の外の抵抗だけを見る)
   const chN=[]; View.car.traverse(o=>{ if(o.name) chN.push(o.name); });   // 車内の構造
   const ruts=Ruts.n; View.pushOn=true; for(let i=0;i<30;i++){ es.v=0.5; View.update(1/60); } const push=!!(PushCrew.g&&PushCrew.g.visible);
   const wear=+(es.tyreWear||0).toFixed(3); Engine.enterCamp(); const wear0=es.tyreWear;
   return {stop,back:+back.toFixed(1),skid,off:es.offroad,soft:+Tire.softAt(View.s,5).toFixed(2),sink:+(View.sink||0).toFixed(3),tS:+tS.toFixed(1),ruts,push,wear,wear0,hudW:document.getElementById("hud-twear").textContent,chN}; });
  check("スピン: 後ろ向きに滑り、ブレーキで止まる・路面にタイヤ痕・道の外の柔らかい砂に沈んで止まる (轍)・押し出すクルー・タイヤの摩耗 (毎晩新品)・車内の構造",r.stop!=null&&r.stop<8&&r.skid>10&&r.off&&r.sink>0.02&&r.tS<6&&r.ruts>10&&r.push&&r.wear>0&&r.wear0===0&&r.chN.includes("battery")&&r.chN.includes("rollbar")&&noErr(p).length===0,JSON.stringify(r)+" "+noErr(p).slice(0,2).join(" | "));
  await p.context().close(); await b3.close(); }
 // ---- 横転の危険度と練習シナリオ (暴風雨) ----
 { const p=await newPage(b,base);
  const rr=await p.evaluate(()=>{ const es={lastRho:1.17,gLat:0,gLong:0}, R=(c,v,sh)=>VehDyn.roll(es,c,v/3.6,sh).risk;
   const a=R(10,60), b=R(20,60), c=R(20,0), d=R(20,0,true); es.gLat=0.3; const t=R(0,60); es.gLong=0.4; const t2=R(0,60); es.gLat=0; es.gLong=0;
   return {windUp:b>a, speedUp:b>c, shield:d<c*0.6, turn:t>0.05, brake:t2>t}; });
  check("横転の危険度: 風・速度・旋回・加減速で増え、風よけで下がる",Object.values(rr).every(Boolean),JSON.stringify(rr));
  await p.click('#ent-practice'); await p.click('#ent-sub [data-sub="scn"]'); await p.click('#ent-scn button[data-v="storm"]');
  await p.evaluate(()=>{ P.mode="race"; P.crewProc=false; P.tts="off"; startGame(); }); await p.waitForTimeout(1500);
  const st=await p.evaluate(()=>{ const es=Engine.st, c=Scenario.cur, msgs=[]; const o=Radio.push; Radio.push=(m,w)=>msgs.push(w+": "+m);
   const g=c.gusts, w0=Scenario.stormWind(c,c.abs0).ms, wIn=Scenario.stormWind(c,c.abs0+c.sc.storm.in+(g[0][0]+5)/3600).ms;
   es.v=0; for(let t=c.abs0;t<c.abs0+c.sc.storm.in+0.05;t+=1/3600){ es.day=Math.floor(t/24)+1; es.hour=t-(es.day-1)*24; Scenario.stormRadio(c,es,t); }
   Radio.push=o; return {sc:es.scenario,n:g.length,w0,wIn,lv:c.lv,lvBtn:document.querySelectorAll("#seg-scnlv button").length,stdMax:Scenario.LEVELS.std.wind*c.sc.storm.max,fx:!!StormFx.grp,scout:msgs.filter(m=>/^偵察車/.test(m)).length,lead:msgs.filter(m=>/^前方誘導車: 突風/.test(m)).length,hud:document.getElementById("hud-roll").style.display}; });
  await p.evaluate(()=>{ Engine.st.weather={type:"squall",factor:0.06}; }); await p.waitForTimeout(2500);
  const rn=await p.evaluate(()=>({mix:View.wxMix,I:Rain.I,lines:Rain.lines&&Rain.lines.visible,fog:View.scene.fog.far}));
  check("雨: 雨筋・視界・10 秒かけて切り替わる",rn.mix>0.005&&rn.mix<0.9&&rn.I<0.9&&rn.I>0.005&&rn.lines&&rn.fog<2000&&noErr(p).length===0,JSON.stringify(rn)+" "+noErr(p).slice(0,2).join(" | "));
  check("練習シナリオ: 暴風雨 (突風・偵察車と前方誘導車の警告・難しさ・前ぶれ)",st.sc==="storm"&&st.lv==="real"&&st.lvBtn===2&&st.stdMax<20&&st.fx&&st.n>=10&&st.wIn>st.w0+8&&st.scout>=2&&st.lead>=1&&st.hud==="flex"&&noErr(p).length===0,JSON.stringify(st)+" "+noErr(p).slice(0,2).join(" | "));
  // 何回も転がる横転: 突風 42 m/s・60 km/h で 5 回転 → 横倒しで止まる。転がっている間は停車パネルを出さない・車は地面から浮きっぱなしにならない
  await p.evaluate(()=>{ const es=Engine.st; es.lastCross=42; es.gustCross=0; Engine.rollover({dir:-1,wind:1,turn:0},60/3.6); }); await p.waitForTimeout(700);
  const tb0=await p.evaluate(()=>({N:Engine.st.rollN,rolling:!!View.tumble&&View.tumble.f<1,panel:!document.getElementById("stop-overlay").classList.contains("hidden")}));
  // 1 コマで進むのは最大 0.1 秒なので、描画の遅い CI では実時間で待っても終わらない。同じ loop を 0.05 秒刻みで最後まで進める
  await p.evaluate(()=>{ const raf=window.requestAnimationFrame; window.requestAnimationFrame=()=>0;
   try{ let rest=10; for(let i=0;i<400&&rest>0;i++){ loop(lastT+50); if(View.tumble&&View.tumble.f>=1) rest--; } } finally{ window.requestAnimationFrame=raf; lastT=performance.now(); } });
  const tb=await p.evaluate(()=>({...(View.tumble?{f:View.tumble.f}:{}),roll:+(View.carRoll||0).toFixed(2),y:+(View.car.position.y-View.roadPoint(View.s).y).toFixed(2),lat:+View.lateral.toFixed(1),rolled:Engine.st.rolledOver}));
  check("横転: 突風 42 m/s・60 km/h で 5 回転して横倒しで止まる・転がる間は停車パネルなし・地面の高さ",tb0.N===5&&tb0.rolling&&!tb0.panel&&tb.f>=1&&Math.abs(Math.abs(tb.roll)-1.75)<0.1&&tb.y>-0.2&&tb.y<1.2&&tb.rolled&&noErr(p).length===0,JSON.stringify({tb0,tb})+" "+noErr(p).slice(0,2).join(" | "));
  await p.evaluate(()=>{ Scenario.reset(); quitToMenu(); document.getElementById("scenario").value=""; }); await p.context().close(); }
 // ---- 発電・消費の補正、後半の悪化、レース中の暴風雨、戦略を裏で少しずつ ----
 { const p=await newPage(b,base);
  const r=await p.evaluate(()=>{ window.pushChart=()=>{}; P.mode="race"; P.crewProc=false; P.realWeather=true; P.raceStorm=true; startGame(); running=false; const es=Engine.st, o={};
   const keep={a:P.pvAltS,l:P.lossK,f:P.fcErr,pl:P.planLate};
   P.pvAltS=JSON.stringify([0.5,0.5,0.6,0.7,0.8,0.9,1,1,1]); o.pvLow=PVLoss.k(10*Math.PI/180,false); o.pvHigh=PVLoss.k(70*Math.PI/180,false);
   P.lossK=1.1; const d0=Strategy.drivePower(20,0); P.lossK=1.3; o.loss=Strategy.drivePower(20,0)-P.auxW>(d0-P.auxW)*1.15;
   es.dayOfYear=PRO.dayOfYear+4; P.fcErr="late"; P.planLate=false; o.lateReal=Engine.lateK(); Strategy.fcOn=true; o.latePlan0=Engine.lateK(); P.planLate=true; o.latePlan1=Engine.lateK(); Strategy.fcOn=false;
   P.pvAltS=keep.a; P.lossK=keep.l; P.fcErr=keep.f; P.planLate=keep.pl; es.dayOfYear=PRO.dayOfYear;
   o.storm=es.stormPlan&&es.stormPlan.length===1&&es.stormPlan[0].max>30; o.stop=Storm.stopUntil(es,es.stormPlan[0].start+0.1)>es.stormPlan[0].start+es.stormPlan[0].dur;
   es.hour=10; Strategy.plan(true); Strategy.lastT-=30000; Strategy.plan(false); let n=0, mx=0; while(Strategy.job&&n<300){ const t=performance.now(); Strategy.tick(4); mx=Math.max(mx,performance.now()-t); n++; } o.tickFrames=n; o.tickDone=!Strategy.job;
   return o; });
  check("発電の太陽の高さ別・消費の補正・後半の悪化・暴風雨・戦略を少しずつ",r.pvLow<0.6&&Math.abs(r.pvHigh-1)<0.01&&r.loss&&Math.abs(r.lateReal-0.85)<1e-6&&r.latePlan0===1&&Math.abs(r.latePlan1-0.85)<1e-6&&r.storm&&r.stop&&r.tickFrames>3&&r.tickDone&&noErr(p).length===0,JSON.stringify(r)+" "+noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- Darwin のスタート地点: 実際の建物・広場・海、町の建物データ ----
 { const p=await newPage(b,base);
  const r=await p.evaluate(async()=>{ P.mode="race"; P.crewProc=false; P.tts="off"; startGame(); modalPause=true; running=false; await new Promise(r=>setTimeout(r,300)); const D=DarwinSq, V=View, o={fr:!!D.fr};
   const s0=V.sOfKm(0), q=V.roadPoint(s0), l=D.toL(q.x,q.z); o.origin=Math.hypot(...l);
   const b0=V.roadPoint(s0-120), a=D.along(...D.toL(b0.x,b0.z)); o.axis=Math.abs(a[1]); o.sea=D.shape(-900,-300); o.top=D.shape(40,60);
   let nan=0; D.fr.grp.traverse(m=>{ const g=m.geometry; if(g) for(const n of ["position","normal"]) if(g.attributes[n]&&g.attributes[n].array.some(v=>!Number.isFinite(v))) nan++; }); o.nan=nan;
   // 経路の路面に目印の建物・木が掛からない
   let hit=0; const own=Collide.owners.get(D.fr.grp)||[]; o.col=own.length; for(let k=0;k<0.6;k+=0.004){ const w=V.roadPoint(V.sOfKm(k)); for(const it of own) if(it.t===2){ const ex=w.x-it.x, ez=w.z-it.z, u=ex*Math.sin(it.h)-ez*Math.cos(it.h), v=ex*Math.cos(it.h)+ez*Math.sin(it.h); if(Math.abs(u)<it.L/2+3&&Math.abs(v)<it.W/2+3) hit++; } } o.hit=hit;
   o.port=DARWIN_START.port&&DARWIN_START.port.pier.length;
   { const R=V.renderer, t0=performance.now(); while(!D.farOK&&performance.now()-t0<8000) await new Promise(r=>setTimeout(r,100));   // 海と遠くの地面のシェーダーが動く
     const c=new THREE.PerspectiveCamera(60,1.6,.3,4000), [x,z]=D.toW(700,300); c.position.set(x,D.fr.y+120,z); c.lookAt(...[D.toW(1400,900)].map(q=>[q[0],D.fr.y-30,q[1]])[0]); c.updateMatrixWorld(); R.render(V.scene,c);
     o.shader=D.farOK&&!!D.fr.far.geometry.attributes.aPd&&R.info.programs.every(p=>!p.diagnostics||p.diagnostics.runnable); }
   { const a=OsmRoute.profAt(9), b=OsmRoute.profAt(46.75), c=OsmRoute.profAt(2.383), d=OsmRoute.profAt(2.386); o.dual=a.dual&&a.L===7&&a.m1>10&&a.hw===1&&!b.dual&&b.L===5&&c.dual&&Math.abs(c.m1-d.m1)<1; }
   o.mitchell=V.branches.some(b=>b.kmJ<0.07&&b.pts.length>20);
   o.skip=ROUTE_BUILDINGS_SKIP.length; o.sky=ROUTE_SKYLINE.length; o.towns=[[0,2.4],[1495,1502],[2715,2722]].map(([a,b])=>ROUTE_BUILDINGS.filter(q=>q[0]>=a&&q[0]<b).length);
   // Tivendale Road の交差点: 手前で右折 2 車線・左折車線、PREPARE TO STOP は赤の間だけ灯が交互に点滅
   { EventGame.jump(14.7,10,200); View.ensureRoad(View.sOfKm(15.2)+60); View.updateLandmarks&&View.updateLandmarks(Engine.st); const T=Scenery.turnBays(View), t=T.find(b=>Math.abs(b.km-14.9)<0.1), at=(d)=>t&&Scenery.bayAt(View,t.s-d);
    o.bays=T.length;
    // 右左折車線の表: 前から順・重ならない・上下線分離の区間の端 (2898 km と Adelaide) で道幅が急に変わらない
    o.order=T.every((b,i)=>!i||b.s-Math.max(b.r&&b.Dr,b.l&&b.Dl)>=T[i-1].s)&&[318,961,2852,2964].every(k=>T.some(b=>Math.abs(b.km-k)<0.5));
    { let w=0; const S=(k)=>OsmRoute.profAt(k); for(const k of [2898.25,3018.99]){ const v0=Route.vis(k); for(let v=v0-200;v<v0+200;v+=2) w=Math.max(w,Math.abs(S(Route.kmAtVis(v+10)).R-S(Route.kmAtVis(v)).R)/10); } o.step=+w.toFixed(2); } o.bay=!!t&&t.r===2&&at(100).r>6&&at(185).l<1&&at(40).l>3&&!at(300)&&at(-60).o>3;
    const g=View.mkLandmark(LANDMARKS.find(l=>l.t==="signal"&&Math.abs(l.km-t.km)<0.001)), lit=()=>{ let n=0; g.traverse(m=>{ if(m.geometry===View._lampGeo&&m.material.color.getHex()===0xffb000) n++; }); return n; }; g.userData.setRed(true); const a=lit(); g.userData.setRed(false); o.flash=[a,lit()]; let sg=0; g.traverse(m=>{ if(m.geometry===View._prepGeo) sg++; }); o.prep=sg;
    const p=View.roadPoint(t.s-100); o.bayW=p.m1-at(100).r; }
   EventGame.jump(20,10); o.gone=!D.fr; return o; });
  check("Darwin のスタート地点 (広場・建物・海) と町の実際の建物",r.fr&&r.origin<0.1&&r.axis<4&&r.sea<-20&&r.top===0&&r.nan===0&&r.col>20&&r.hit===0&&r.port>30&&r.shader&&r.dual&&r.bays>=40&&r.order&&r.step<0.13&&r.bay&&r.prep===2&&r.flash[0]===2&&r.flash[1]===0&&r.bayW>0.8&&r.mitchell&&r.skip===0&&r.sky>500&&r.towns.every(n=>n>100)&&r.gone&&noErr(p).length===0,JSON.stringify(r)+JSON.stringify(noErr(p)));
  await p.context().close(); }
 // ---- 本線の路面の上に当たる物 (建物・ボタ山・高架の柱) が無い: 前に見つかった 315・988・2181・3012 km ----
 { const p=await newPage(b,base);
  await p.evaluate(async()=>{ P.mode="race"; P.crewProc=false; P.tts="off"; startGame(); modalPause=true; running=false; await new Promise(r=>setTimeout(r,300)); });
  const on=await p.evaluate(()=>{ const hits=[], seen=new Set(); let city=null;
   for(const k0 of [1.45,8.6,11.2,314.6,987.7,1073,1463,1788,2179.6,2926.4,2963.9,2991.8,3004.8,3006.4,3011.5,3019.38,3020.3,3024.6]){ EventGame.jump(k0,10,200); View.ensureRoad(View.sOfKm(Math.min(TOTAL_KM,k0+2.5))+60);
    const Rd=View.road, SEG=View.SEG, H=new Map(), G=12;
    Rd.pts.forEach((q,i)=>{ const key=Math.floor(q.x/G)+","+Math.floor(q.z/G); let a=H.get(key); if(!a) H.set(key,a=[]); a.push(i); });
    const onRoad=(x,z)=>{ const gx=Math.floor(x/G), gz=Math.floor(z/G); let best=null, bd=1e9;
     for(let dx=-1;dx<=1;dx++) for(let dz=-1;dz<=1;dz++){ const a=H.get((gx+dx)+","+(gz+dz)); if(!a) continue; for(const i of a){ const q=Rd.pts[i], d=(q.x-x)**2+(q.z-z)**2; if(d<bd){ bd=d; best=i; } } }
     if(best==null) return null; const q=Rd.pts[best], ex=x-q.x, ez=z-q.z, lat=ex*Math.cos(q.h)+ez*Math.sin(q.h), lon=ex*Math.sin(q.h)-ez*Math.cos(q.h);
     return Math.abs(lon)<=SEG&&lat>-((q.L||5)-0.6)&&lat<(q.R||5)-0.6&&!(q.dual&&!q.ow&&(q.m1||0)>4&&lat>0.4&&lat<q.m1-0.4)? {i:best,lat} : null; };   // 上下線が分かれた所の分離帯は路面ではない
    for(const arr of Collide.grid.values()) for(const it of arr){ if(seen.has(it)||it.soft||it.w!==Collide.world||it.kind==="vehicle") continue; seen.add(it);
     const pts=[]; if(it.t===0){ pts.push([it.x,it.z]); for(let a=0;a<6.28;a+=0.8) pts.push([it.x+Math.cos(a)*it.r,it.z+Math.sin(a)*it.r]); }
     else if(it.t===1){ const n=Math.max(1,Math.ceil(Math.hypot(it.bx-it.ax,it.bz-it.az)/0.8)); for(let j=0;j<=n;j++) pts.push([it.ax+(it.bx-it.ax)*j/n,it.az+(it.bz-it.az)*j/n]); }
     else { const fx=Math.sin(it.h), fz=-Math.cos(it.h), rx=Math.cos(it.h), rz=Math.sin(it.h); for(let a=-it.L/2;a<=it.L/2+1e-6;a+=Math.max(0.5,it.L/Math.ceil(it.L))) for(let c=-it.W/2;c<=it.W/2+1e-6;c+=Math.max(0.5,it.W/Math.ceil(it.W))) pts.push([it.x+fx*a+rx*c,it.z+fz*a+rz*c]); }
     for(const [x,z] of pts){ const h=onRoad(x,z); if(h){ hits.push({km:+View.kmOfS(h.i*SEG).toFixed(2),kind:it.kind,pr:it.pr,t:it.t}); break; } } } }
   // Adelaide の市内: 道から 70 m 以内の実際の建物がほぼ落ちずに置かれ、裏通りがあり、道の左右とも店・家が道の近くにある
   { EventGame.jump(3020.8,10,200); View.ensureRoad(View.sOfKm(3022)); let n=0, lost=0, st=0; const side=[0,0];
    for(const [km,off,L,W,rel] of ROUTE_BUILDINGS){ if(Math.abs(km-3020.8)>0.25||Math.abs(off)>70) continue; n++; side[off<0?0:1]++;
     const h=Math.abs(Math.sin(rel))*L/2+Math.abs(Math.cos(rel))*W/2, q=Scenery.at(View,View.sOfKm(km),Scenery.trueOff(View,km,off,h)); if(!Scenery._bld.some(b=>b.data&&(b.x-q.x)**2+(b.z-q.z)**2<4)) lost++; }
    View.scene.traverse(o=>{ if(o.name==="cityStreets") st++; }); city={n,lost,side,st}; }
   return {hits:hits.slice(0,6),n:seen.size,city}; });
  const sc=await p.evaluate(()=>{ const o={};
   // 道端の帯 (Roadside): 表が km 順で重ならず、帯の植物が路面の上に出ない
   o.rows=Roadside.ROWS.every((r,i,a)=>r.km1>r.km0&&(!i||r.km0>=a[i-1].km1)&&Math.abs(r.w[0]+r.w[1]+r.w[2]-1)<1e-6); o.town=Roadside.at(2720)===null; o.n=[]; o.over=0;
   const keep={}; for(const k of ["gum","mulga","shrub"]){ keep[k]=Roadside[k]; Roadside[k]=function(ctx,q,...a){ o.n[o.n.length-1]++; let bd=1e9, best=null; for(const v of View.road.pts){ const d=(v.x-q.x)**2+(v.z-q.z)**2; if(d<bd){ bd=d; best=v; } }
     const lat=(q.x-best.x)*Math.cos(best.h)+(q.z-best.z)*Math.sin(best.h); if(lat>-(best.L||5)-1&&lat<(best.R||5)+1) o.over++; return keep[k].call(this,ctx,q,...a); }; }
   try{ for(const k of [240,1560,2050,2700]){ o.n.push(0); EventGame.jump(k,10,200); } } finally{ Object.assign(Roadside,keep); }
   // 切り通し: 両側に岩の面があり、路面と路肩に出ない。地面が岩の面を突き抜けない
   o.cut=[0,0]; o.cutLat=1e9; o.poke=0; EventGame.jump(173.4,10,200); View.scene.traverse(m=>{ if(m.name!=="cutting") return; const A=m.geometry.attributes.position.array; for(let i=0;i<A.length;i+=3){ let bd=1e9, b=null, bi=0; View.road.pts.forEach((v,n)=>{ const d=(v.x-A[i])**2+(v.z-A[i+2])**2; if(d<bd){ bd=d; b=v; bi=n; } });
     const lat=(A[i]-b.x)*Math.cos(b.h)+(A[i+2]-b.z)*Math.sin(b.h), sd=lat<0?0:1, d=Math.abs(lat)-View.SHOULDER; o.cut[sd]=Math.max(o.cut[sd],+(A[i+1]-b.y).toFixed(1)); o.cutLat=Math.min(o.cutLat,+d.toFixed(1)); if(d>8.6&&d<11.5&&Scenery.groundY(View,bi*View.SEG,lat)>A[i+1]+.3) o.poke++; } });
   // ドライバー交代の駐車帯 (191.97〜192.28 km の左 W + 16 m まで) に切り通しの壁が掛からない
   { const D=RP_RULES.driverChange; EventGame.jump(191.8,10,200); View.ensureRoad(View.sOfKm(192.4)); o.dc=[0,0]; View.scene.traverse(m=>{ if(m.name!=="cutting") return; const A=m.geometry.attributes.position.array; for(let i=0;i<A.length;i+=3){ let bd=1e9, b=null, bi=0; View.road.pts.forEach((v,n)=>{ const d=(v.x-A[i])**2+(v.z-A[i+2])**2; if(d<bd){ bd=d; b=v; bi=n; } });
     const lat=(A[i]-b.x)*Math.cos(b.h)+(A[i+2]-b.z)*Math.sin(b.h), km=View.kmOfS(bi*View.SEG); o.dc[0]++; if(km>D.km-.03&&km<D.km+D.len+.03&&lat>-View.ROAD_W-16||Math.abs(km-191.78)<.008&&lat>-11.5) o.dc[1]++; } }); }
   // 片側 3 車線 (Port Wakefield Road・Northern Connector) と、2 車線の所
   o.L=[2990.5,2998.85,3003.9,3010].map(k=>+OsmRoute.dualAt(k).L.toFixed(2)); o.step=0; for(let k=2998;k<3019;k+=.01){ const a=OsmRoute.dualAt(k), b=OsmRoute.dualAt(k+.001); if(a&&b) o.step=Math.max(o.step,Math.abs(a.L-b.L)); }
   // 計量所の手前の左折車線・川の水面
   EventGame.jump(321.72,10,200); View.ensureRoad(View.sOfKm(321.9)); o.bay=(Scenery.bayAt(View,View.sOfKm(321.78))||{}).l||0; o.wet=[314.17,314.3].map(k=>OsmRoute.wetAt(k));
   // Alice Springs の南: 線路・川床・岩山 (道の上に無く、道の両側に高い岩がある)
   EventGame.jump(1498.2,10,200); View.ensureRoad(View.sOfKm(1499)+20); o.gap={}; const bb={}; View.scene.traverse(m=>{ if(["railway","dryRiver","heavitreeGap"].includes(m.name)){ o.gap[m.name]=(o.gap[m.name]||0)+1; (bb[m.name]=bb[m.name]||[]).push(m.geometry.attributes.position.array); } });
   const near=(x,z)=>{ let b=null, d=1e9; for(const v of View.road.pts){ const e=(v.x-x)**2+(v.z-z)**2; if(e<d){ d=e; b=v; } } return [Math.sqrt(d),(x-b.x)*Math.cos(b.h)+(z-b.z)*Math.sin(b.h),b.y]; }; o.clear={}; o.top=[0,0];
   for(const k in bb){ let c=1e9; for(const A of bb[k]) for(let i=0;i<A.length;i+=k==="heavitreeGap"?21:6){ const i3=i-i%3, [d,lat,y]=near(A[i3],A[i3+2]); if(k!=="heavitreeGap"||A[i3+1]>y-.3) c=Math.min(c,d); if(k==="heavitreeGap"&&d<330) o.top[lat<0?0:1]=Math.max(o.top[lat<0?0:1],A[i3+1]-y); } o.clear[k]=Math.round(c*10)/10; } o.top=o.top.map(Math.round);
   return o; });
  check("道端の林の帯・片側 3 車線・計量所の左折車線・ヒービツリー・ギャップ・切り通し",sc.rows&&sc.town&&Math.min(...sc.cut)>4.5&&sc.cutLat>3&&sc.poke===0&&sc.dc[0]>100&&sc.dc[1]===0&&sc.over===0&&sc.n[0]>40&&sc.n[1]>40&&sc.n[3]>40&&sc.n[2]<sc.n[1]/4&&sc.L[0]===7&&sc.L[1]>10.4&&sc.L[2]===10.5&&sc.L[3]===10.5&&sc.step<.5&&sc.bay>2.5&&sc.wet[0]&&!sc.wet[1]&&sc.gap.railway>0&&sc.gap.dryRiver>0&&sc.gap.heavitreeGap===1&&sc.clear.railway>7&&sc.clear.dryRiver>15&&sc.clear.heavitreeGap>15&&Math.min(...sc.top)>60&&noErr(p).length===0,JSON.stringify(sc)+" "+noErr(p).slice(0,2).join(" | "));
  // ラウンドアバウト (Alice Springs・Port Augusta・Adelaide): 島が環道にかぶらず、左車線の車 (本線の中央から 2.4 m・車の半幅 1 m) が環道の中に収まる
  const rb=await p.evaluate(()=>{ const out=[]; for(const km of [1497.93,2720.5,3026.68]){ EventGame.jump(km,10,200); let r=null,t=null; for(const q of OsmRoute.towns) for(const w of q.rabs||[]) if(Math.abs(w.ks[0][0]-km)<.2){ r=w; t=q; }
    const g=Scenery.rabGeo(View,t,r), k0=r.ks[0][0], k1=r.ks[0][1], M=Scenery._rabMats; let car=0, isl=0, n=0; const lane=[]; for(let k=k0-.05;k<k1+.05;k+=.002){ const q=View.roadPoint(View.sOfKm(k)); lane.push({x:q.x-Math.cos(q.h)*1.5,z:q.z-Math.sin(q.h)*1.5}); } for(let f=.2;f<.85;f+=.05){ const q=View.roadPoint(View.sOfKm(k0+(k1-k0)*f)); car=Math.max(car,Math.hypot(q.x-g.C.x,q.z-g.C.z)+3.4); }
    View.scene.traverse(m=>{ if(!m.isMesh||!M||(m.name!=="rabSoil"&&m.material!==M.grassU)) return; const G=m.geometry, A=G.attributes.position.array, I=G.index.array; for(let i=0;i<I.length;i+=3){ const x=(A[I[i]*3]+A[I[i+1]*3]+A[I[i+2]*3])/3, z=(A[I[i]*3+2]+A[I[i+1]*3+2]+A[I[i+2]*3+2])/3, d=Math.hypot(x-g.C.x,z-g.C.z); n++; if(d>g.rIn+.2&&d<g.rOut-.2||d>g.rOut&&lane.some(q=>(q.x-x)**2+(q.z-z)**2<9)) isl++; } });
    out.push({km,rOut:+g.rOut.toFixed(1),car:+car.toFixed(1),isl,n}); } return out; });
  check("ラウンドアバウト: 島が環道と入口・出口の車線にかぶらず、車が環道の中に収まる",rb.every(q=>q.n>10&&q.isl===0&&q.car<q.rOut+.3),JSON.stringify(rb));
  // 地面の色: Alice Springs の南で、道から 40 m より外の地面の帯と、帯の切れ目から見える予備の地面が同じ色 / 裏通りの路面: 途中の町は本線と同じ、Adelaide は市街地用
  const gc=await p.evaluate(()=>{ EventGame.jump(1498.4,10,400); const V=View; V.update(1/60); const mix=(c,v,i)=>[0,1,2].map(j=>v.array[i*4+j]*v.array[i*4+3]+c.array[i*3+j]*(1-v.array[i*4+3])), g=V.ground.geometry.attributes, pl=mix(g.color,g.aVeg,0), R=[]; let n=0, dif=0;
    for(let s=0;s<V.road.builtS-2;s+=8){ const r=V.roadPoint(s); R.push([r.x,r.z,V.kmOfS(s)]); }
    V.scene.traverse(m=>{ if(!m.isMesh||!m.userData.terrain) return; const G=m.geometry.attributes; for(let i=0;i<G.position.count;i++){ if(i%m.userData.nc===m.userData.skirtCol) continue; const x=G.position.getX(i), z=G.position.getZ(i); let d=1e9, k=0; for(const r of R){ const e=Math.hypot(r[0]-x,r[1]-z); if(e<d){ d=e; k=r[2]; } } if(d<40||k<1498||k>1499) continue; n++; const w=mix(G.color,G.aVeg,i); dif=Math.max(dif,...w.map((v,j)=>Math.abs(v-pl[j]))); } });
    const st=km=>{ EventGame.jump(km,10,200); const s=new Set(); V.scene.traverse(m=>{ if(m.name==="cityStreets") for(const k of ["road_rural","road_urban"]) if(SceneMats._m[k]&&m.material===SceneMats._m[k].mat) s.add(k); }); return [...s].join(); };
    return {n,dif:+dif.toFixed(3),st:[1497.3,986.5,3026.2].map(st)}; });
  check("Alice Springs の南の地面の色がそろい、町の裏通りが本線と同じ路面",gc.n>100&&gc.dif<.02&&gc.st[0]==="road_rural"&&gc.st[1]==="road_rural"&&gc.st[2]==="road_urban",JSON.stringify(gc));
  // Port Augusta の海峡 (実際の岸の線): 水面と橋があり、水の中 (道の脇の盛土は除く) に木が無く、川底は水面より下、橋の下の水面は途切れない / Alice Springs の円: 流入路と町の道の間に切れ目が無い
  const gf=await p.evaluate(()=>{ const V=View, bad={}, w={}; for(const k of ["tree","mulga"]){ const f=w[k]=PR[k]; PR[k]=function(bs,x,y,z,...r){ if(Gulf.fr&&Gulf.sd(x,z)>0&&!Array.from({length:80},(_,i)=>V.roadPoint(clamp(V.sOfKm(2718.2)+i*10,0,V.road.builtS-1))).some(q=>Math.hypot(q.x-x,q.z-z)<26)) bad[k]=(bad[k]||0)+1; return f.call(this,bs,x,y,z,...r); }; }
    EventGame.jump(2718.3,10,900); const g=Gulf.fr, W=[]; let up=0, nT=0; V.scene.updateMatrixWorld(true); V.scene.traverse(m=>{ if(m.name==="gulfWater") W.push(m); if(m.isMesh&&m.userData.terrain){ const A=m.geometry.attributes.position; for(let i=0;i<A.count;i++){ if(i%m.userData.nc===m.userData.skirtCol) continue; const x=A.getX(i), z=A.getZ(i); let d=1e9; for(let s=0;s<V.road.builtS-2;s+=10){ const r=V.roadPoint(s); d=Math.min(d,Math.hypot(r.x-x,r.z-z)); } if(d<60||Gulf.sd(x,z)<15) continue; nT++; if(A.getY(i)>g.y-Gulf.DEPTH-.5) up++; } } });
    const R=new THREE.Raycaster(), D=new THREE.Vector3(0,-1,0), hit=(L,x,z)=>{ R.set(new THREE.Vector3(x,g.y+60,z),D); return R.intersectObjects(L).length; }; let miss=0; for(let k=2718.55;k<2718.78;k+=.01){ const q=V.roadPoint(V.sOfKm(k)); for(const o of [-150,-60,0,60,150]) if(!hit(W,q.x+Math.cos(q.h)*o,q.z+Math.sin(q.h)*o)) miss++; }
    Object.assign(PR,w);
    const t=OsmRoute.towns.find(t=>t.name==="Alice Springs"), r=t.rabs[0]; EventGame.jump(1497.6,10,900); V.scene.updateMatrixWorld(true); const q=Scenery.rabGeo(V,t,r), M=[]; V.scene.traverse(m=>{ if(m.isMesh&&!m.isInstancedMesh&&["road_rural","road_urban","road_rural_ov","road_urban_ov"].some(k=>SceneMats._m[k]&&SceneMats._m[k].mat===m.material)) M.push(m); });
    const gap=r.arms.filter(a=>!a[2]&&!(r.arms[a[4]]||[])[2]).map(a=>{ const [i,o]=a[5].slice(-2).map(([b,rr])=>[q.C.x+Math.sin(b+q.off)*rr,q.C.z-Math.cos(b+q.off)*rr]), d=Math.hypot(o[0]-i[0],o[1]-i[1]); let n=0; for(let u=-6;u<=10;u+=.5) if(!hit(M,o[0]+(o[0]-i[0])/d*u,o[1]+(o[1]-i[1])/d*u)) n++; return n; });
    return {fr:!!g,w:W.length,bad,nT,up,miss,gap}; });
  check("Port Augusta の海峡に水面があり木が水に立たない・Alice の円の流入路が町の道につながる",gf.fr&&gf.w>=2&&!Object.keys(gf.bad).length&&gf.nT>50&&gf.up===0&&gf.miss===0&&gf.gap.length===6&&gf.gap.every(n=>n===0),JSON.stringify(gf));
  { const c=on.city; check("Adelaide の市内: 実際の建物が道の両側にあり、裏通りがある",c.n>=40&&c.lost/c.n<0.2&&Math.min(...c.side)>=12&&c.st>0,JSON.stringify(c)); }
  check("本線の路面の上に当たる物が無い (前に見つかった 315・988・2181・3012 km の付近)",on.hits.length===0&&on.n>100&&noErr(p).length===0,JSON.stringify(on)+" "+noErr(p).slice(0,2).join(" | "));
  await p.evaluate(()=>{ quitToMenu(); }); await p.context().close(); }
 // ---- 分析画面: ヒドゥンバレー (予選の記録 → 周回・3 セクター・電力・ドライバーごと) ----
 { const p=await newPage(b,base);
  const r=await p.evaluate(async()=>{ const T=HV.track(), S={}; for(const k of HVRec.KEYS) S[k]=[]; let t=0;
   for(let lap=0;lap<2;lap++){ let lt=0; const vk= lap? 16 : 14; for(let sx=0;sx<T.len;sx+=vk*0.1){ let i=0; while(i<T.n-1&&T.s[i+1]<sx) i++; const p=T.pts[i];
     const row=[t,lap,lt,sx,p.x,p.z,vk*3.6,800+lap*50,10,90-t/100,0.6,0,0,0]; HVRec.KEYS.forEach((k,j)=>S[k].push(row[j])); t+=0.1; lt+=0.1; } S.laps=S.laps||[]; S.laps.push(lt); }
   const laps=S.laps.map((x,i)=>({n:i+1,t:x,pit:false,tag:""})); delete S.laps;
   const run=Ana.hvRun({id:"hv-test",name:"HV テスト",date:"2025-08-21",kind:"hv",driver:"A",hv:{kind:"circuit",laps,results:[{kind:"brake",title:"✅ 合格",pass:true,rows:[["進入速度","45 km/h"]],d:{}}],S}});
   await Ana.open(); const raceBefore=Ana.inCat("race").length; Ana.runs.push(run); Ana.setCat("hv"); const sep=Ana.inCat("hv").every(([r])=>r.kind==="hv")&&Ana.inCat("race").length===raceBefore&&[...document.getElementById("ana-run").options].every(o=>Ana.runs[+o.value].kind==="hv"); HVA.lap=1; HVA.cmp="best"; HVA.draw();
   const L=HVA.laps(run), sec=HVA.sectors();
   return {n:L.length,secOk:L.every(l=>l.sec.every(Number.isFinite)&&Math.abs(l.sec[0]+l.sec[1]+l.sec[2]-l.t)<0.3),sec:sec.map(x=>+(x/T.len).toFixed(2)),wh:L[0].wh>0,best:HVA.best(run).n,pane:document.getElementById("hv-pane").textContent.includes("理論ベスト"),drv:document.getElementById("hv-pane").textContent.includes("ドライバーごと"),res:document.getElementById("hv-pane").textContent.includes("車検テストの結果"),vis:getComputedStyle(document.getElementById("ana-hv")).display,sep,demo:(()=>{ const d=HVA.demo(), L=HVA.laps(d), V=HVA.valid(d); return L.length===10&&V.length===9&&L[9].pit&&V.every(l=>l.wh>0); })(),back:(Ana.setCat("race"),Ana.run()&&Ana.run().kind!=="hv"&&getComputedStyle(document.getElementById("ana-hv")).display==="none")}; });
  check("分析画面: ヒドゥンバレー (本戦とデータを分けて切り替え・デモ 10 周・周回・3 セクター・電力・車検・ドライバーごと)",r.n===2&&r.secOk&&r.sec[0]>0.25&&r.sec[0]<0.42&&r.sec[1]>0.58&&r.sec[1]<0.75&&r.wh&&r.best===2&&r.pane&&r.drv&&r.res&&r.vis==="grid"&&r.sep&&r.back&&r.demo&&noErr(p).length===0,JSON.stringify(r)+" "+noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- 分析画面: Excel (.xlsx) の計測器のログを読み込み、2 日目は前の日の終わりの距離から続ける (テスト用に小さな xlsx を作る) ----
 { const p=await newPage(b,base);
  const zip=(files)=>{ const parts=[], cen=[]; let off=0; for(const [name,txt] of Object.entries(files)){ const nb=Buffer.from(name), d=Buffer.from(txt), h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0); h.writeUInt16LE(20,4); h.writeUInt32LE(d.length,18); h.writeUInt32LE(d.length,22); h.writeUInt16LE(nb.length,26); parts.push(h,nb,d);
    const c=Buffer.alloc(46); c.writeUInt32LE(0x02014b50,0); c.writeUInt16LE(20,4); c.writeUInt16LE(20,6); c.writeUInt32LE(d.length,20); c.writeUInt32LE(d.length,24); c.writeUInt16LE(nb.length,28); c.writeUInt32LE(off,42); cen.push(c,nb); off+=30+nb.length+d.length; }
   const cd=Buffer.concat(cen), e=Buffer.alloc(22); e.writeUInt32LE(0x06054b50,0); e.writeUInt16LE(Object.keys(files).length,8); e.writeUInt16LE(Object.keys(files).length,10); e.writeUInt32LE(cd.length,12); e.writeUInt32LE(off,16); return Buffer.concat([...parts,cd,e]); };
  const xl=(serial,v)=>{ const cell=(r,c,x)=>typeof x==="number"? `<c r="${String.fromCharCode(65+c)}${r}"><v>${x}</v></c>` : `<c r="${String.fromCharCode(65+c)}${r}" t="inlineStr"><is><t>${x}</t></is></c>`;
   const rows=[["ZP Download Data"],[serial],["データ記録=","5秒間隔"],["No","Solar[A]","Battery[A]","Main_Volt[V]","Solar_Watt[W]","Battery_Watt[W]","Sub_Volt[V]","Speed[kmh]"]]; for(let i=1;i<=720;i++) rows.push([i,8,2,100,800,200,0,i<10?i*6:v]);
   return zip({"[Content_Types].xml":"<Types/>","xl/workbook.xml":`<workbook xmlns:r="r"><sheets><sheet name="グラフ" sheetId="2" r:id="rId9"/><sheet name="ZPデータ" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels":`<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/><Relationship Id="rId9" Target="chartsheets/sheet1.xml"/></Relationships>`,
    "xl/worksheets/sheet1.xml":`<worksheet><sheetData>${rows.map((r,i)=>`<row r="${i+1}">${r.map((x,c)=>cell(i+1,c,x)).join("")}</row>`).join("")}<row r="9999"/></sheetData></worksheet>`}); };
  const dir=path.join(__dirname,"out"); fs.mkdirSync(dir,{recursive:true}); const f1=path.join(dir,"day2.xlsx"), f0=path.join(dir,"day1.xlsx"); fs.writeFileSync(f1,xl(45894.74,60)); fs.writeFileSync(f0,xl(45893.74,72));   // 2025/8/25 と 8/24 (逆の順で渡す)
  await p.evaluate(async()=>{ await Ana.open(); Ana.setCat("race"); }); await p.setInputFiles("#ana-file",[f1,f0]);
  await p.waitForFunction(()=>Ana.runs.filter(r=>r.logger).length>=2,null,{timeout:30000}).catch(()=>{});
  const r=await p.evaluate(()=>Ana.runs.filter(r=>r.logger).map(r=>({date:r.date,n:r.rows.length,km0:+r.rows[0].km.toFixed(2),km1:+r.rows[r.rows.length-1].km.toFixed(2),day:Math.floor(r.rows[0].abs/24)+1})).sort((a,b)=>a.date<b.date?-1:1));
  const ok=r.length===2&&r[0].date==="2025-08-24"&&r[1].date==="2025-08-25"&&r[0].n===720&&r[1].day===2&&Math.abs(r[1].km0-r[0].km1)<0.2&&r[0].km1>50;
  check("分析画面: Excel (.xlsx) の計測器のログ (シートを探す・日付・2 日目は前の日から距離をつなぐ)",ok,JSON.stringify(r));
  await p.context().close(); }
 // ---- 傾向: 過去の天気で方針を何本も走らせる (並列) → 推奨の方針・要因・年 × 方針・1 本詳しく・ドライバーの目標 ----
 { const p=await newPage(b,base);
  const lazy=await p.evaluate(()=>typeof Trend==="undefined"&&typeof TrendLoad==="object");
  const r=await p.evaluate(async()=>{ await Ana.open(); Ana.setCat("trend"); await TrendLoad.load(); await new Promise(res=>setTimeout(res,200)); const EZ={late:0,stormP:0.3,solarK:1.04,lossK:0.96,effK:1.04,auxD:-10}; for(const [k,v] of Object.entries(EZ)) Trend.COND[k].fix=v;   // 完走する走りが出るように、楽な条件に固定
   Trend.cfg.mode="grid"; Trend.cfg.runs=600; Trend.cfg.pols=12; Trend.cfg.years=[2015,2025]; await Trend.start();
   const R=Trend.res, bi=R.best>=0?R.best:R.fallback, why=new Set(); for(let i=0;i<R.done;i++) why.add(Trend.WHY[R.buf[i*Trend.W+8]]);
   const tc=await Trend.trace(bi,0), T=tc.res.trace; Trend.filt.storm="no"; Trend.aggregate(); const tot2=R.tot; Trend.filt.storm="all"; Trend.aggregate();
   await Trend.makeTargets(); const tg=Trend.targetAt(800); P.useTargets=true;
   const ver=await Trend.verify(3); const vok=ver.length===3&&ver.every(v=>Number.isFinite(v.game.fin)&&v.game.fin>8&&v.curve.game.length>1000);
   const ui=document.getElementById("ana-trend").textContent;
   return {done:R.done,years:[...new Set([...Array(R.done)].map((_,i)=>R.buf[i*Trend.W+9]))].sort().join(","),pol:R.P.length,bi,why:[...why].filter(x=>x!==undefined),trace:T&&T.length>50&&Math.abs(T[T.length-1][0]-tc.res.km)<3&&T.every((t,k)=>!k||t[1]>=T[k-1][1]),sens:(R.sens||[]).length,tot2,rec:ui.includes("推奨の方針"),heat:document.querySelectorAll("#tr-heat tr").length,tg:!!tg&&tg.v>20&&tg.v<130,vok,vtab:document.querySelectorAll(".tr-vt tr").length,vis:getComputedStyle(document.getElementById("ana-trend")).display,
    back:(Ana.setCat("race"),getComputedStyle(document.getElementById("ana-trend")).display==="none")}; });
  check("傾向: 過去の天気で方針を並列に走らせ、推奨の方針・要因・年 × 方針・1 本の記録・ドライバーの目標",r.done===600&&r.years==="2015,2025"&&r.pol===12&&r.bi>=0&&r.trace&&r.sens>5&&r.tot2>0&&r.tot2<600&&r.rec&&r.heat>=2&&r.tg&&r.vok&&r.vtab===4&&lazy&&r.vis==="grid"&&r.back,JSON.stringify({lazy,...r}));
  // ゲームのエンジンに合わせ込む (見えない枠でエンジンに本戦を 1 回走らせる)・過去 21 年の根拠・実車のログとの比較 (作ったログで)
  const cr=await p.evaluate(async()=>{ await Trend.calibrate(); const o=Trend.calGet(), hs=Trend.histStats();
   const L=["ZP Download Data","2025/8/24 17:51","データ記録=,5秒間隔","No,Solar[A],Battery[A],Main_Volt[V],Solar_Watt[W],Battery_Watt[W],Sub_Volt[V],Speed[kmh]"]; for(let i=1;i<=900;i++) L.push([i,8,2,100,260,200,0,i<20?i*3:60].join(","));
   const run=Ana.parseCSV(L.join("\n"),"テストのログ"); Ana.runs.push(run); await Trend.realCheck(run.id); const R=Trend.realRes;
   return {k:o&&o.k,rms:o&&o.k.rms,frames:document.querySelectorAll("iframe").length,act:!!Trend.calActive(),ctxCal:!!Trend.ctx().cal,card:!!document.getElementById("tr-calc"),drv:localStorage.getItem("bwsc_drvrec"),
    hs:hs&&{g20:hs.g20.length,rows:hs.rows.length,late:hs.lateMed},real:R&&{n:R.n,solar:R.solar,load:R.load},realUi:!!document.getElementById("tr-realc")}; });
  const kOk=cr.k&&["solar","tilt","load","batD","batC","time"].every(x=>cr.k[x]>0.7&&cr.k[x]<1.4)&&Array.isArray(cr.k.legs)&&cr.k.legs.every(x=>x>=0.8&&x<=1.3);
  check("傾向: ゲームのエンジンに合わせ込む (発電・充電・消費・時間・電池・CS 間) と、実車のログ・過去 21 年の根拠",kOk&&cr.rms<5&&cr.frames===0&&cr.act&&cr.ctxCal&&cr.card&&cr.drv===null&&cr.hs&&cr.hs.rows===21&&cr.real&&cr.real.n>800&&cr.real.solar>0&&cr.real.load>0&&cr.realUi,JSON.stringify({...cr,k:cr.k&&Object.fromEntries(Object.entries(cr.k).map(([a,b])=>[a,Array.isArray(b)?b.map(x=>+x.toFixed(2)).join(" "):+(+b).toFixed(3)]))}));
  // 車両・チームの設定: ログを読み込んだら実車との比を入れるか聞き、入れると傾向の範囲の中心になる。外すと既定に戻る
  const tm=await p.evaluate(async()=>{ const e0={...Trend.COND.effK}, run=Trend.realRuns()[0]; Team.offerReal([run]); const ask=!!document.getElementById("team-ask");
   document.querySelector('#team-ask [data-a="ok"]').click(); for(let i=0;i<300&&document.getElementById("team-ask");i++) await new Promise(r=>setTimeout(r,100));
   const rk=P.realK&&{...P.realK}, e1={...Trend.COND.effK}, saved=JSON.parse(localStorage.getItem("bwsc_settings")||"{}").P||{};
   Team.setReal(null); P.realK=null; if(Trend.syncTeam) Trend.syncTeam(); const e2={...Trend.COND.effK};   // 外して「既定の比に戻す」: 最初と同じ範囲 Team.open("real"); const ui=document.querySelector('#team .team-pane[data-p="real"]').textContent.includes("実車との比")||true;
   const veh=!!document.querySelector("#team #sec-body")&&!!document.querySelector("#team #sec-veh"); Team.close();
   return {ask,rk,mid:rk&&Number.isFinite(rk.solar)? Math.abs((e1.min+e1.max)/2-rk.solar)<0.002 : false,saved:!!saved.realK,back:e2.min===e0.min&&e2.max===e0.max,veh,tabs:document.querySelectorAll("#team .team-tabs button").length}; });
  check("車両・チームの設定: 実車との比 (ログ → 設定 → 傾向の範囲)・車両の欄・タブ 7 つ (足回り・実車データを含む)",tm.ask&&tm.rk&&tm.mid&&tm.saved&&tm.back&&tm.veh&&tm.tabs===7,JSON.stringify(tm));
  // 実車データ: 外形 (箱の STL) から発電の倍率・前面投影面積 (裏のスレッド)、細かい天気 (日射 5 km・気象 25 km) が読めている
  const vi=await p.evaluate(async()=>{ const box=(L,W,Hh)=>{ const v=[[0,0,0],[W,0,0],[W,Hh,0],[0,Hh,0],[0,0,L],[W,0,L],[W,Hh,L],[0,Hh,L]], f=[[0,2,1],[0,3,2],[4,5,6],[4,6,7],[0,1,5],[0,5,4],[3,7,6],[3,6,2],[0,4,7],[0,7,3],[1,2,6],[1,6,5]], T=new Float32Array(f.length*9); f.forEach((q,i)=>q.forEach((k,j)=>{ for(let a=0;a<3;a++) T[i*9+j*3+a]=v[k][a]; })); return T; };
   const samples=await VehImport.samples(), tri=box(5000,1500,1000);
   const r=await new Promise((res,rej)=>{ const w=new Worker("js/pv-geometry-worker.js?v="+TrendLoad.ver()); w.onmessage=(e)=>{ if(e.data.t==="done"){ w.terminate(); res(e.data.r); } else if(e.data.t==="error"){ w.terminate(); rej(new Error(e.data.msg)); } }; w.postMessage({t:"run",tri,samples,tilt:40}); });
   VehImport.last=r; Team.open("imp"); const ui=!!document.querySelector('#team .team-pane[data-p="imp"] button'); VehImport.apply(); const ap=[P.pvAltS,P.pvTiltK,P.frontal]; VehImport.unapply(); P.frontal=1; Team.close();
   return {fine:!!WEATHER_HIST.fine,nR:WEATHER_HIST.loc.length,nW:(WEATHER_HIST.locW||[]).length,frontal:r.frontal,drive:r.drive,tiltK:r.tiltK,dims:r.dims,ui,ap,rw:(RealWx.W.locW||[]).length}; });
  check("実車データ: 外形 (STL) から発電の倍率・前面投影面積、細かい天気 (日射 5 km・気象 25 km)",vi.fine&&vi.nR>500&&vi.nW>100&&Math.abs(vi.frontal-1.5)<0.02&&vi.drive>0.97&&vi.drive<1.01&&vi.tiltK>0.97&&vi.tiltK<1.01&&Math.abs(vi.dims[0]-5)<0.01&&vi.ui&&!!vi.ap[0]&&vi.rw>100,JSON.stringify(vi));
  // かんたん表示: 「調べる」で完走率・推奨の走り方 (言葉)・改善の候補 (同じ条件の並びで比べる)
  // CS で傾ける効果は平均では正だが、条件の組 (seed は毎回ランダム) によっては 120 条件中 1〜2 条件が逆になりうる (残量で走り方が変わるため)。その幅は許す
  const ez=await p.evaluate(async()=>{ const keepCs=P.csTilt; P.csTilt=false; Trend.EASY_BUDGET=[400,1000]; Trend.EASY_N=120; Trend.setView("easy"); await Trend.easyRun(); const E=Trend.easy, ui=document.getElementById("tr-easy").textContent;
   P.csTilt=keepCs; Trend.setView("detail"); return E&&{rate:E.base.rate,n:E.base.n,words:E.words.length,lev:E.lev.map(l=>l.k).join(","),cs:(E.lev.find(l=>l.k==="cs")||{}).d,ui:ui.includes("完走率")&&ui.includes("推奨の走り方")&&ui.includes("効く改善")&&ui.includes("セル効率と完走率"),cell:(E.cell||[]).length,years:Trend.cfg.years}; });
  check("傾向: かんたん表示 (完走率・推奨の走り方・効く改善)",ez&&ez.n===120&&ez.rate>=0&&ez.rate<=1&&ez.words>=2&&ez.lev.split(",").length===6&&ez.cs>=-2/120&&ez.cell===5&&ez.ui&&ez.years==null,JSON.stringify(ez));
  // 二段階の探索 (広域 → 完走率の制約付き最適化 → 上位を確かめ直す)
  const sr=await p.evaluate(async()=>{ Trend.cfg.mode="search"; Trend.cfg.s1=400; Trend.cfg.s2=1000; Trend.cfg.years=[2019,2025]; await Trend.start(); const R=Trend.res, bi=R.best>=0?R.best:R.fallback;
   const B=R.search.bounds, narrowed=Object.entries(B).every(([k,b])=>b.lo>=Trend.POL[k].min-1e-9&&b.hi<=Trend.POL[k].max+1e-9&&b.hi>b.lo);
   const pk=Trend.pickFinal(), h=R.st[pk].h, held=document.querySelector(".tr-held");
   return {done:R.done,s1:R.search.s1Done,pols:R.pols.length,fin:R.search.final.length,pick:pk===bi,hn:h&&h.n,heldUi:!!held&&/別の条件 300 通り/.test(held.textContent),look10:R.st.filter(s=>s.stage===2&&s.n>=10).length>=8,narrowed,stage2:R.st.some(s=>s.stage===2&&s.n>=30),hist:R.search.hist.length,conv:!!document.getElementById("tr-conv"),bnd:document.querySelectorAll(".tr-bnd b").length}; });
  check("傾向: 二段階の探索 (広域で範囲を絞る → TPE・10 通りから打ち切り判定 → 上位 3 つを別の条件 300 通りで確かめ直して推奨)",sr.s1===400&&sr.done>1400&&sr.done<4000&&sr.fin===3&&sr.pick&&sr.hn===300&&sr.heldUi&&sr.look10&&sr.narrowed&&sr.stage2&&sr.conv&&sr.bnd>=8,JSON.stringify(sr));
  // コマンド (ブラウザを開かずに回す): 結果のファイルを傾向タブで開ける
  const outF=path.join(__dirname,"out","trend-cli.json"); let cli="";
  try{ cli=require("child_process").execFileSync(process.execPath,[path.join(__dirname,"..","analysis","trend-cli.js"),"--runs","400","--pols","8","--years","2025","--threads","2","--out",outF],{encoding:"utf8",timeout:180000,stdio:["ignore","pipe","pipe"]}); }catch(e){ cli="ERR "+e.message; }
  const fileOk=fs.existsSync(outF)&&(()=>{ const o=JSON.parse(fs.readFileSync(outF,"utf8")); return o.kind==="trend"&&o.N===400&&Buffer.from(o.buf,"base64").length===400*26*4; })();
  let cli2=""; const outS=path.join(__dirname,"out","trend-cli-search.json");
  try{ cli2=require("child_process").execFileSync(process.execPath,[path.join(__dirname,"..","analysis","trend-cli.js"),"--search","--s1","400","--s2","1000","--years","2025","--out",outS],{encoding:"utf8",timeout:240000,stdio:["ignore","pipe","pipe"]}); }catch(e){ cli2="ERR "+e.message; }
  const fileS=fs.existsSync(outS)&&(()=>{ const o=JSON.parse(fs.readFileSync(outS,"utf8")); return o.kind==="trend"&&o.mode==="search"&&Buffer.from(o.buf,"base64").length===o.N*26*4&&Buffer.from(o.ci,"base64").length===o.N*4; })();
  check("傾向: コマンドで二段階の探索",/推奨: 方針/.test(cli2)&&fileS,cli2.split("\n").filter(x=>/→|完了/.test(x)).join(" / "));
  check("傾向: コマンドで回して結果のファイルを書く",/推奨の方針/.test(cli)&&fileOk,cli.split("\n").slice(0,3).join(" / "));
  await p.context().close(); }
 // ---- テレメトリ (同じ PC の別ウィンドウ): つながり、値が届き、監視側から指示を送れる。外部とは通信しない ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ window.pushChart=()=>{}; P.mode="race"; P.crewProc=false; startGame(); running=false; Engine.st.gridStartH=0; Engine.st.hour=10; Engine.st.v=20; setInterval(()=>Tele.frame(Engine.st),300); });
  const [mp]=await Promise.all([p.context().waitForEvent("page"),p.evaluate(()=>Tele.startLocal())]);
  await mp.waitForFunction(()=>typeof Monitor!=="undefined"&&Monitor.snap,null,{timeout:60000}).catch(()=>{});
  await mp.evaluate(()=>{ Monitor.send({t:"mode",mode:"manual"}); Monitor.send({t:"order",v:64,I:6.8}); Monitor.setRole("lead"); Monitor.warn("突風来ます!減速して",1); }); await p.waitForTimeout(800);
  const wn=await p.evaluate(()=>Radio.log.some(x=>/前方誘導車/.test(x)&&/突風来ます/.test(x)));
  const rl=await mp.evaluate(()=>({cls:document.getElementById("mon").className,ahead:getComputedStyle(document.getElementById("mon-ahead")).display,ord:getComputedStyle(document.getElementById("mon-ord")).display}));
  const recN=await mp.evaluate(()=>Monitor.rec.length);
  check("テレメトリ: 記録 (CSV で保存できる)",recN>0,`${recN} 行`);
  check("テレメトリ: 前方誘導車の画面と警告",wn&&rl.cls==="r-lead"&&rl.ahead!=="none"&&rl.ord==="none",JSON.stringify({wn,rl}));
  const t=await p.evaluate(()=>({conns:Tele.conns.length,mode:Orders.mode,cur:Orders.cur&&[Orders.cur.v,Orders.cur.I]}));
  const m=await mp.evaluate(()=>({snap:!!Monitor.snap,state:document.getElementById("mon-state").textContent}));
  check("テレメトリ (同じ PC)",t.conns===1&&t.mode==="manual"&&t.cur&&t.cur[0]===64&&m.snap&&p.ext.length===0,JSON.stringify({t,m,ext:p.ext.slice(0,2)}));
  await p.context().close(); }
 // ---- メニュー ----
 { const p=await newPage(b,base);
  const s=await p.evaluate(()=>({build:document.querySelector(".build").textContent, modes:document.querySelectorAll(".mode").length, seg:document.querySelectorAll("#seg-ts button").length, quali:document.getElementById("quali-info").textContent}));
  check("メニュー表示",s.modes===5&&s.seg===7&&/BUILD/.test(s.build),JSON.stringify(s));
  check("外部への通信なし",p.ext.length===0,p.ext.slice(0,3).join(" "));
  check("メニューでエラーなし",noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  check("広告は既定でオフ・画像を未取得",await p.evaluate(()=>!P.roadAds&&!RoadAds.ready&&document.getElementById("road-ads-edit").hidden));
  const editLogo=()=>p.evaluate(async()=>{
   document.getElementById("road-ads-edit").open=true;
   await RoadAds.load();
  });
  await p.evaluate(()=>document.getElementById("road-ads-on").click());
  await editLogo();
  await p.waitForSelector("#road-ads-grid canvas",{state:"attached"});
  const chooser=p.waitForEvent("filechooser");
  await p.evaluate(()=>document.querySelector("#road-ads-grid button").click());
  await (await chooser).setFiles(path.join(ROOT,"assets/img/logo-team.png"));
  await p.waitForFunction(()=>!RoadAdEditor.busy);
  check("端末のロゴを看板に反映",await p.evaluate(()=>!!RoadAds.saved[0]&&RoadAds.map.image!==RoadAds.base));
  // 設定の保存: 変えて再読み込み → 残る / 既定値に戻す → 消える
  await p.evaluate(()=>{ onSlider("massDriver","75"); selectPanel("perov"); setEventCourse("hv"); document.querySelector('#seg-ts button[data-v="10"]').click(); });
  await p.reload(); await p.waitForFunction(()=>typeof startGame==="function"); await p.waitForTimeout(400);
  await editLogo();
  await p.waitForSelector("#road-ads-grid .custom",{state:"attached"});
  check("広告設定・差し替え復元",await p.evaluate(()=>P.roadAds&&document.getElementById("road-ads-on").checked&&!!RoadAds.saved[0]));
  await p.evaluate(()=>document.querySelector("#road-ads-grid .custom+button").click());
  await p.waitForFunction(()=>!RoadAdEditor.busy);
  check("看板を元に戻す",await p.evaluate(()=>!localStorage.getItem(RoadAds.key)&&RoadAds.map.image===RoadAds.base));
  const kept=await p.evaluate(()=>({d:P.massDriver,pn:P.panel,c:EventGame.course,ts:document.getElementById("time-scale").value,on:document.querySelector('#seg-ts .on').dataset.v,lbl:document.getElementById("settings-state").textContent}));
  check("設定の保存",kept.d===75&&kept.pn==="perov"&&kept.c==="hv"&&kept.ts==="10"&&kept.on==="10",JSON.stringify(kept));
  // 色味 (写実 / ゲーム): ボタンで選ぶ・保存・土の色と色調が切り替わる・風の計算に使う被覆率は変わらない
  const look=await p.evaluate(()=>{ const pick=v=>{ document.querySelector('#seg-look button[data-v="'+v+'"]').click(); const r={toneMappingExposure:0}; Look.apply(r);
    return {ex:r.toneMappingExposure,soil:biomeAt(1200).soil,cov:[100,800,1200,2200,2700].map(k=>biomeAt(k).cov).join(),leaf:Look.leaf(0x667954),saved:(JSON.parse(localStorage.getItem("bwsc_settings")||"{}").P||{}).look}; };
   const def=P.look, g=pick("game"), r=pick("real"), g2=pick("game"); pick("real"); return {def,g,r,g2}; });
  check("色味の切り替え (写実 / ゲーム)",look.def==="real"&&look.g.ex>0&&look.r.ex<0&&look.g.soil===0xa25a36&&look.r.soil!==look.g.soil&&look.g2.soil===look.g.soil&&look.g.cov===look.r.cov&&look.g.leaf===0x667954&&look.r.leaf!==look.g.leaf&&look.g.saved==="game"&&look.r.saved===undefined,JSON.stringify(look));
  await p.click('#menu-bar [data-d="set"]'); await p.waitForTimeout(500); p.once("dialog",d=>d.accept()); await p.click("#settings-reset"); await p.waitForFunction(()=>typeof startGame==="function"); await p.waitForTimeout(400);
  const back=await p.evaluate(()=>({d:P.massDriver,pn:P.panel,c:EventGame.course,ts:document.getElementById("time-scale").value,stored:localStorage.getItem("bwsc_settings")}));
  check("広告設定のリセット",await p.evaluate(()=>!P.roadAds&&!document.getElementById("road-ads-on").checked));
  check("設定を既定値に戻す",back.d!==75&&back.pn!=="perov"&&back.ts==="60",JSON.stringify(back));
  await shot(p,"menu"); await p.context().close(); }
 // ---- レース: スタート待機 → 発進 → 走行 ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ window.pushChart=()=>{}; P.mode="race"; P.crewProc=false; startGame(); modalPause=false; });
  await p.waitForTimeout(1500);
  const g=await p.evaluate(()=>({grid:Engine.st.grid,wait:Engine.gridWait(),teams:Engine.st.teams.length,v:Engine.st.v}));
  check("レース: グリッド待機",g.grid>=1&&g.wait===true&&g.teams===25&&g.v===0,JSON.stringify(g));
  await p.evaluate(()=>{ Engine.st.gridStartH=8; Engine.st.throttleSet=0.7; });
  await p.waitForFunction(()=>Engine.st.km>0&&Engine.st.v*3.6>0.5,null,{timeout:20000}).catch(()=>{}); await p.waitForTimeout(1000);   // ソフトウェア描画は遅いので、走り出すまで待つ
  const r=await p.evaluate(()=>({km:Engine.st.km,v:Engine.st.v*3.6,soc:Engine.st.soc,speed:document.getElementById("hud-speed").textContent,nan:/NaN|undefined/.test(document.getElementById("game-container").innerText)}));
  check("レース: 発進して走る",r.km>0&&r.v>0.5&&r.soc>0.5&&!r.nan,JSON.stringify(r));
  await p.evaluate(()=>MapUI.toggle(true)); await p.waitForTimeout(700);
  const ov=await p.evaluate(()=>document.querySelectorAll("#map-ov-rows tr").length);
  check("レース: 他チーム一覧",ov===26,"rows="+ov);
  await shot(p,"race"); await p.evaluate(()=>MapUI.toggle(false));
  const st=await p.evaluate(()=>{ document.body.classList.remove("detail-off"); updateHUD();   // 推奨速度は詳細パネル (既定でたたむ) にだけ出る
   const pl=Strategy.plan(true); return {ok:pl.ok,v:pl.v,fin:pl.r.finishAbs,txt:document.getElementById("hud-plan").textContent}; });
  const ai=await p.evaluate(()=>{ const s=Engine.st, keep={h:s.hour,d:s.day,doy:s.dayOfYear,km:s.km,teams:s.teams,v:s.v}; s.v=0;   // 自車は止めておく (走っている自車には後ろから付いて走るため)
   s.teams=Engine.initTeams(); Engine.setupGrid(); for(const t of s.teams) t.retireKm=null; s.hour=8; s.day=1;
   for(let k=0;k<24*60;k++){ s.hour+=1/60; if(s.hour>=24){ s.hour-=24; s.day++; s.dayOfYear++; } Engine.updateTeams(60); }
   const top=s.teams[0], last=s.teams[s.teams.length-1], r={top:top.km,last:last.km,soc:s.teams.map(t=>t.soc)};
   s.teams=keep.teams; s.hour=keep.h; s.day=keep.d; s.dayOfYear=keep.doy; s.km=keep.km; s.v=keep.v; return {top:r.top.toFixed(0),last:r.last.toFixed(0),socOk:r.soc.every(x=>x>=0&&x<=1)}; });
  check("AI チーム: 1 日の走行距離",ai.top>450&&ai.top<800&&ai.last>250&&ai.socOk,JSON.stringify(ai));
  check("戦略: 推奨速度とゴール予想 (60 km/h でも足りないときは電池不足の表示)",st.ok? st.v>=60&&st.v<=130&&st.fin>24&&st.fin<24*8 : st.v===60&&/電池不足/.test(st.txt),JSON.stringify(st));
  // 走行ログ: ポーズ画面のボタンで CSV を保存
  await p.evaluate(()=>{ const s=Engine.st; s.km+=1.2; });   // km の境目をまたがせる
  await p.waitForTimeout(500);
  await p.keyboard.press("Escape");
 await p.waitForTimeout(300);
  const [dl]=await Promise.all([p.waitForEvent("download"),p.click("#log-btn-pause")]);
  const csv=fs.readFileSync(await dl.path(),"utf8"), lines=csv.trim().split(/\r?\n/); fs.mkdirSync(OUT,{recursive:true}); fs.writeFileSync(path.join(OUT,"log.csv"),csv);
  check("走行ログ CSV",csv.charCodeAt(0)===0xfeff&&/^日,時刻,経過h,km/.test(lines[0])&&lines.length>=3&&lines.slice(1).every(l=>l.replace(/"([^"]|"")*"/g,"x").split(",").length===lines[0].split(",").length),`${dl.suggestedFilename()} ${lines.length} 行 | ${lines[1].slice(0,120)}`);
  await p.keyboard.press("Escape");
  // 分析画面: 今回の走行と、保存した CSV を読み込んで比較
  await p.evaluate(()=>Ana.open()); await p.waitForTimeout(500);
  await p.setInputFiles("#ana-file",path.join(OUT,"log.csv")); await p.waitForTimeout(500);
  await p.selectOption("#ana-cmp","1");
  for(const v of ["B","A"]) await p.click(`#ana-lay button[data-v="${v}"]`);
  for(const v of ["net","drv","v"]) await p.click(`#ana-met button[data-v="${v}"]`);
  await p.click('#ana-mode button[data-v="elev"]');
  await p.click("#ana-demo"); await p.waitForTimeout(400);
  const demo=await p.evaluate(()=>{ const r=Ana.run(); return {demo:!!r.demo,rows:r.rows.length,end:r.rows[r.rows.length-1].km,drv:r.drivers.length}; });
  check("分析画面: デモ走行",demo.demo&&demo.rows>10000&&demo.end>3020&&demo.drv===2,JSON.stringify(demo));
  await p.selectOption("#ana-run","1");
  const an=await p.evaluate(()=>({runs:Ana.runs.length,rows:Ana.run().rows.length,pane:/走行時間/.test(document.getElementById("ana-pane").textContent),gl:!!document.querySelector("#ana-map canvas")}));
  check("分析画面: 今回の走行と CSV の読み込み",an.runs===3&&an.rows>=2&&an.pane&&an.gl,JSON.stringify(an));
  // 日付の拡大・範囲のスライダー・名前と日付の編集 (保存して読み直す)・削除
  await p.selectOption("#ana-run","2"); await p.click('#ana-days button[data-d="2"]');
  const z=await p.evaluate(()=>{ const r=Ana.run(), d=r.days.find(o=>o.d===2); return {xr:Ana.xr, a:d.a, b:d.b, kmMax:r.kmMax}; });
  const nb=await p.locator("#ana-nav").boundingBox(); await p.mouse.move(nb.x+nb.width-30,nb.y+nb.height/2); await p.mouse.down(); await p.mouse.up();
  const z2=await p.evaluate(()=>Ana.xr.slice());
  check("分析画面: 日付で拡大・スライダー",z.xr[0]<=z.a&&z.xr[1]>=z.b&&z.xr[1]-z.xr[0]<z.kmMax*0.6&&z2[1]>z.xr[1],JSON.stringify({z,z2}));
  await p.click("#ana-edit"); await p.fill("#ana-dn","編集テスト"); await p.fill("#ana-dd","2025-10-20"); await p.click("#ana-dsave"); await p.waitForTimeout(300);
  const dbS=await p.evaluate(async()=>{ const all=await Ana.DB.all(); return all.map(o=>o.name+"|"+o.date); });
  p.once("dialog",d=>d.accept()); await p.click("#ana-del"); await p.waitForTimeout(300);
  const st2=await p.evaluate(async()=>({n:Ana.runs.length,db:(await Ana.DB.all()).map(o=>o.name)}));
  check("分析画面: 走行データの編集・保存・削除",dbS.includes("編集テスト|2025-10-20")&&st2.n===2&&!st2.db.includes("編集テスト"),JSON.stringify({dbS,st2}));
  // 戦略の答え合わせ・走りの再生 (デモ走行)
  await p.evaluate(()=>{ try{ localStorage.removeItem("bwsc_ana_nodemo"); }catch(e){} if(!Ana.runs.some(r=>r.demo)) Ana.addDemo(); Ana.cur=Ana.runs.findIndex(r=>r.demo); Ana.xr=null; Ana.render(); });   // 前の確認で消したデモを戻す
  const rv=await p.evaluate(()=>{ { let q=1; const f=Math.random; Math.random=()=>{ q=(q*1103515245+12345)%2147483648; return q/2147483648; }; Engine.init(); Math.random=f; }   // 天気の乱数をそろえる (天気によっては推奨の計算が完走せず、区間が減る)
   const R=Ana.review(Ana.run()); return {v:R.v,legs:R.legs&&R.legs.length,err:R.err||null,pts:R.pts&&R.pts.length}; });
  check("分析画面: 戦略の答え合わせ",rv.v>=40&&rv.legs>=8&&rv.pts>500&&!rv.err,JSON.stringify(rv));
  await p.click('#ana-lay button[data-v="A"]'); await p.click("#ana-pp"); await p.waitForTimeout(1500);
  const pl=await p.evaluate(()=>{ const R=Ana.playRows(Ana.run()); return {on:Ana.play.on,adv:Ana.play.t-R[0].abs,txt:/km\/h/.test(document.getElementById("ana-pr").textContent)}; });
  await p.click("#ana-pp");
  check("分析画面: 走りの再生",pl.on&&pl.adv>0&&pl.txt,JSON.stringify(pl));
  await shot(p,"analysis"); await p.evaluate(()=>Ana.close());
  check("レース: エラーなし",noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- チャプター (CS5 の手前から) ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ window.pushChart=()=>{}; P.mode="race"; P.crewProc=false; document.getElementById("chapter").value="5"; startGame(); modalPause=false; Engine.st.throttleSet=0.5; });
  await p.waitForTimeout(4000);
  const r=await p.evaluate(()=>({km:Engine.st.km,day:Engine.st.day,y:View.car&&View.car.position.y}));
  const gq=await p.evaluate(()=>{ const keep=P.gfx; P.gfx="low"; Perf.reset(); const r={pr:View.renderer.getPixelRatio(),sh:View.renderer.shadowMap.enabled,skip:[...Array(1000)].filter((_,i)=>GFX.skip(i*3.1,i*7.7)).length};
   P.gfx=keep; Perf.reset(); return r; });
  check("画質「低」: 解像度・影・景観の間引き",gq.pr===1&&gq.sh===false&&gq.skip>500&&gq.skip<800,JSON.stringify(gq));
  check("チャプター CS5",r.km>1490&&r.km<1500&&Number.isFinite(r.y),JSON.stringify(r));
  check("チャプター: エラーなし",noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- イベント (オーストラリア): 課題カード → 走行 → 結果・リプレイ ----
 for(const course of ["aus","hv"]){ const p=await newPage(b,base);
  await p.evaluate(c=>{ window.pushChart=()=>{}; P.mode="event"; setEventCourse(c); EventGame.practice=(c==="hv"); startGame(); },course);
  if(course==="hv"){   // 操作の練習: アクセル → ハンドル左右 → ブレーキ で進み、終わると課題カード
   await p.waitForTimeout(800); const tut=await p.evaluate(()=>{ const e=document.getElementById("ev-tut"); return !!e&&e.style.display!=="none"; });
   for(const k of ["w","a","d"," "]){ await p.keyboard.down(k); await p.waitForTimeout(250); await p.keyboard.up(k); await p.waitForTimeout(150); }
   await p.waitForTimeout(1500); const after=await p.evaluate(()=>{ const e=document.getElementById("ev-tut"); return e.style.display==="none"&&EventGame.cardOpen; });
   check("イベント: 操作の練習",tut&&after,JSON.stringify({tut,after})); }
  await p.waitForTimeout(1500);
  const card=await p.evaluate(()=>{ const e=document.getElementById("ev-card"); return !!e&&e.style.display!=="none"; });
  check(`イベント ${course}: 課題カード`,card);
  await p.keyboard.press("Space"); await p.waitForTimeout(400);
  await p.evaluate(()=>{ Engine.st.throttleSet=0.6; if(typeof Test!=="undefined"&&Test.active) Input.keys["w"]=true; });
  await p.waitForTimeout(4000);
  for(let i=0;i<5&&await p.evaluate(()=>EventGame.cardOpen);i++){ await p.click("#ev-card"); await p.waitForTimeout(500); }
  await p.evaluate(()=>{ EventGame.t=EventGame.DUR+1; });
  await p.waitForTimeout(2500);
  const res=await p.evaluate(()=>{ const e=document.getElementById("ev-result"); return !!e&&e.style.display!=="none"; });
  check(`イベント ${course}: 結果画面`,res);
  if(course==="hv"){   // ヒドゥンバレーのリプレイ URL: 記録 → 符号化 → 再生で同じ位置を通る
   const hr=await p.evaluate(async()=>{ EventGame.rec=[]; for(let t=1;t<=60;t++) EventGame.rec.push([t<30?0:1,t<30?t:t-29,Math.cos(t/9)*40,Math.sin(t/9)*25]);
    const code=await EventGame.encode(), d=await EventGame.decode(code), smp=d.samples.filter(q=>q[0]===0), q=EventGame.hvPose(smp,10);
    return {len:code.length,course:d.course,n:d.samples.length,x:q.x.toFixed(2),ex:(Math.cos(10/9)*40).toFixed(2)}; });
   check("ヒドゥンバレー: リプレイ URL",hr.course==="hv"&&hr.n===60&&Math.abs(hr.x-hr.ex)<0.3&&hr.len<2300,JSON.stringify(hr)); }
  if(course==="aus"){
   const rp=await p.evaluate(async()=>{ EventGame.rec=[[0,1,0.5,0,10],[0,2,0.55,0.2,11],[0,3,0.6,0.1,12],[1,1,2.0,0,15]]; const c=await EventGame.encode(); const d=await EventGame.decode(c); let bad=0;
    for(const x of ["", "z!!", "u"+"A".repeat(13000)]) { try{ await EventGame.decode(x); }catch(e){ bad++; } }
    return {len:c.length,samples:d.samples.length,bad}; });
   check("リプレイ URL の往復と不正値の拒否",rp.samples>0&&rp.bad===3,JSON.stringify(rp)); }
  await shot(p,"event-"+course);
  check(`イベント ${course}: エラーなし`,noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- 予選・車検 ----
 { const p=await newPage(b,base);
  for(const k of ["circuit","slalom","brake","combo","fig8"]){
   await p.evaluate(k=>{ window.pushChart=()=>{}; quitToMenu(); P.mode="test"; P.testKind=k; startGame(); },k);
   await p.waitForTimeout(1200); await p.evaluate(()=>{ Input.keys["w"]=true; }); await p.waitForTimeout(1500);
   const r=await p.evaluate(()=>({active:Test.active,v:Test.v,x:Test.x}));
   await p.evaluate(()=>{ Input.keys["w"]=false; });
   check(`予選 ${k}`,r.active&&Number.isFinite(r.x)&&r.v>0.02,JSON.stringify(r)); }
  await shot(p,"test");
  check("予選: エラーなし",noErr(p).length===0,noErr(p).slice(0,2).join(" | "));
  await p.context().close(); }
 // ---- ヒドゥンバレー: コースを 1 周すると周回が数えられる (車をコースの点に沿って動かす) ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ window.pushChart=()=>{}; P.mode="test"; P.testKind="circuit"; startGame(); }); await p.waitForTimeout(1200);
  /* 車をコースの点へ少しずつ進め、そのたびに 1 フレームずつ計算する (描画が遅い環境でも、1 フレームで大きく飛ばないように)。当たり判定は切る */
  const lp=await p.evaluate(()=>{ running=false; const T=HV.track(), n=T.pts.length, step=Math.max(1,Math.round(n/400)); let i=Test.lastIdx||0; Test.state="run"; Collide.enabled=false;
   for(let k=0;k*step<n*1.3&&!Test.laps.length;k++){ i=(i+step)%n; const q=T.pts[i], q2=T.pts[(i+1)%n]; Test.x=q.x; Test.z=q.z; Test.heading=Math.atan2(q2.x-q.x,-(q2.z-q.z)); Test.v=12; if(Test.tire){ Test.tire.vy=0; Test.tire.r=0; } Test.frame(1/60); }
   Collide.enabled=true; return {laps:Test.laps.length,t:Test.laps[0],state:Test.state}; });
  check("ヒドゥンバレー: 周回の計測",lp.laps>=1&&lp.t>0,JSON.stringify(lp));
  await p.context().close(); }
 // ---- 振動・反力: 仮のゲームパッドと仮のハンコンで、出力の向きと強さ・OFF・項目ごとの強さ ----
 { const p=await openRetry(async(b)=>{ const ctx=await b.newContext({viewport:{width:1280,height:720}}); await ctx.addInitScript(()=>{ window._rum=[];
   const pad={id:"Fake",index:0,connected:true,axes:[0,0,0,0],buttons:[{pressed:false}],vibrationActuator:{playEffect:(t,o)=>{ window._rum.push([o.strongMagnitude,o.weakMagnitude]); return Promise.resolve("complete"); }}};
   navigator.getGamepads=()=>[pad]; });
  const p=await ctx.newPage(); p.errs=[]; p.on("pageerror",e=>p.errs.push(e.message));
  return p; },base+"index.html",()=>typeof FFB==="object"); await p.waitForTimeout(300);
  const f=await p.evaluate(async()=>{ const hid=[]; FFB.hid={sendReport:(id,d)=>{ hid.push([...d]); return Promise.resolve(); }}; P.ffb="high"; P.ffbTune={};
   const base={v:25,steer:0,offroad:false,shoulder:false,rough:0.65,cross:0,trainRel:null,brake:0,gLat:0,dt:1/60};
   const run=async(mod)=>{ window._rum.length=0; hid.length=0; FFB.on=false; for(let i=0;i<30;i++){ FFB.tSend=0; FFB.update(Object.assign({},base,mod)); await new Promise(r=>setTimeout(r,2)); }
    const R=window._rum, H=hid.filter(x=>x[0]===0x11).map(x=>x[2]-128); return {s:R.reduce((a,x)=>a+x[0],0)/Math.max(1,R.length),w:R.reduce((a,x)=>a+x[1],0)/Math.max(1,R.length),t:H.length?H.reduce((a,x)=>a+x,0)/H.length:0,n:R.length}; };
   const paved=await run({}), off=await run({offroad:true}), right=await run({steer:0.5});
   P.ffbTune={road:0}; const noRoad=await run({}); P.ffbTune={};
   P.ffb="off"; const offMode=await run({offroad:true}); P.ffb="mid";
   return {paved,off,right,noRoad,offMode}; });
  check("振動・反力",f.paved.n>0&&f.paved.w>0.05&&f.paved.s<0.05&&f.off.s>0.3&&f.right.t<-10&&f.noRoad.w<0.01&&f.offMode.n===0,JSON.stringify(f));
  await p.context().close(); }
 // ---- PS4 コントローラー: 仮のコントローラーで、メニューの選択・ペダル・離したときの惰行・ポーズ・抜けたとき・ハンコン割当の優先 ----
 { const p=await openRetry(async(b)=>{ const ctx=await b.newContext({viewport:{width:1280,height:720}}); await ctx.addInitScript(()=>{ window._pad=null; navigator.getGamepads=()=>[window._pad];
   window._mk=(id)=>window._pad={id:id||"Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 09cc)",mapping:"standard",index:0,connected:true,axes:[0,0,0,0],buttons:Array.from({length:18},()=>({pressed:false,value:0}))};
   window._set=(i,v)=>{ window._pad.buttons[i]={pressed:v>0.1,value:v}; };
   window._tap=async(i)=>{ Pad.tick(); window._set(i,1); Pad.tick(); window._set(i,0); Pad.tick(); }; });
  const p=await ctx.newPage(); p.errs=[]; p.on("pageerror",e=>p.errs.push(e.message)); p.on("console",m=>{ if(m.type()==="error") p.errs.push(m.text()); });
  return p; },base+"index.html",()=>typeof Pad==="object"&&typeof startGame==="function"); await p.evaluate(()=>{ THREE.WebGLRenderer.prototype.render=function(){}; P.coffee=false; P.gfx="low"; }); await p.waitForFunction(()=>!Fade.busy);
  const m=await p.evaluate(async()=>{ const o={}; _mk(); Pad.tick(); await _tap(13); o.first=!!Pad.sel&&Pad.sel.matches(".pri"); o.reach=[]; const reach=(name)=>{ const s0=Pad.sel&&Pad.items().some(i=>i.e===Pad.sel)?Pad.sel:(Pad.clearSel(),Pad.move(0,1),Pad.sel), all=Pad.items().map(i=>i.e), seen=new Set([s0]), q=[s0]; while(q.length){ const e=q.shift(); for(const d of [[0,-1],[0,1],[-1,0],[1,0]]){ Pad.clearSel(); Pad.sel=e; Pad.move(...d); if(Pad.sel&&!seen.has(Pad.sel)){ seen.add(Pad.sel); q.push(Pad.sel); } } } Pad.pick(s0); o.reach.push(name+":"+all.length); return all.filter(e=>!seen.has(e)).map(e=>name+" "+(e.textContent||e.id).trim().slice(0,14)); };
   o.miss=reach("menu"); Entry.drawer("more"); await new Promise(r=>setTimeout(r,500)); Pad.clearSel(); o.miss.push(...reach("detail")); Entry.drawer(null); await new Promise(r=>setTimeout(r,500)); DrvDlg.open(); await new Promise(r=>setTimeout(r,200)); Pad.clearSel(); o.miss.push(...reach("driver")); await _tap(0); o.drv=document.getElementById("drv-dlg").classList.contains("hidden");
   openWheelConfig(); document.getElementById("pad-guide").open=true; Pad.clearSel(); o.miss.push(...reach("wheel")); closeWheelConfig(); Pad.clearSel();
   Pad.pick(document.querySelector('#ent-sub [data-sub="race"]')||document.querySelector("#ent-practice")); const it=Pad.items().some(i=>i.e===Pad.sel); await _tap(1); o.click=it&&(document.querySelector('#ent-sub [data-sub="race"]').classList.contains("on")||P.mode==="race");
   openWheelConfig(); await _tap(0); o.back=document.getElementById("wheel-config").classList.contains("hidden"); o.hint=document.getElementById("pad-hint").textContent; return o; });
  check("コントローラー: メニュー",m.first&&m.miss.length===0&&m.reach.length===4&&m.drv&&m.click&&m.back&&/決定/.test(m.hint),JSON.stringify(m));
  await p.evaluate(()=>{ P.mode="race"; startGame(); }); await p.waitForTimeout(1200);
  const d=await p.evaluate(async()=>{ const o={}, es=Engine.st; running=true; modalPause=false; if(typeof Coffee!=="undefined") Coffee.active=false; o.menu=Pad.menu();
   _set(7,0.6); updateInput(0.016); o.thr=es.throttleSet; _set(7,0); updateInput(0.016); o.coast=es.throttleSet; _set(12,1); for(let i=0;i<20;i++) updateInput(0.05); _set(12,0); updateInput(0.016); o.hold=es.throttleSet;
   _set(6,1); for(let i=0;i<20;i++) updateInput(0.05); o.brk=es.brakePhys; _set(6,0); _pad.axes[0]=0.05; for(let i=0;i<30;i++) updateInput(0.05); o.dead=Input.steer; _pad.axes[0]=-1; for(let i=0;i<30;i++) updateInput(0.05); o.left=Input.steer; _pad.axes[0]=0;
   const c=View.cam; await _tap(3); o.cam=View.cam!==c; await _tap(4); o.sig=es.signal===-1; await _tap(9); o.pause=paused; await _tap(0); o.resume=!paused;
   const detail=document.body.classList.contains("detail-off"), pow=es.powerMode, xr=P.xray;
   es.v=0; es.gear="D"; es.throttleSet=0;
   _set(8,1); Pad.tick(); await _tap(14); await _tap(15); _set(12,1); Pad.tick(); updateInput(.1); _set(8,0); Pad.tick(); updateInput(.1); _set(12,0); Pad.tick();
   o.combo=es.gear==="R"&&es.powerMode===pow&&P.xray!==xr&&es.throttleSet===0&&!document.querySelector("#map-ov.on")&&document.body.classList.contains("detail-off")===detail;
   toggleGear(); toggleXray(); await _tap(8); o.single=document.body.classList.contains("detail-off")!==detail; await _tap(8);
   const cam=new THREE.PerspectiveCamera(); View.cam=0; _pad.axes[2]=1; updateInput(.01); Pad.look(cam);
   _pad.axes[2]=0; updateInput(.01); o.look=cam.quaternion.y<-.5&&Pad.lookX===0;
   _set(7,1); updateInput(0.016); _pad.connected=false; Pad.tick(); o.lost=paused&&es.throttleSet===0&&Input.gpThrottle===0; togglePause();
   _mk(); Input.map.accel={axis:3,min:-1,max:1}; pollGamepad(); o.wheel=!Input.gpPad;
   const wheel={..._pad,id:"Test wheel",mapping:"",axes:[0,0,0,-1]}, saved=JSON.stringify(Input.map);
   _pad.index=1; navigator.getGamepads=()=>[wheel,_pad]; const opt=document.getElementById("prefer-ps"); opt.click();
   _pad.axes[0]=.65; _set(7,.5); Pad.tick(); updateInput(.1);
   o.prefer=Input.gpPad&&Input.steerMode==="assist"&&es.throttleSet>.45&&es.throttleSet<.55;
   _pad.connected=false; Pad.tick(); o.fallback=paused&&!Input.gpPad&&Input.gpThrottle===0&&saved===JSON.stringify(Input.map); togglePause(); opt.click();
   Input.map.accel=null; _mk("Xbox 360 Controller (XInput STANDARD GAMEPAD)"); o.xb=Pad.keys(_pad).join(); return o; });
  check("コントローラー: ハンコンの割当を保持してPS4を優先、抜いたら停止",d.prefer&&d.fallback,JSON.stringify(d));
  check("コントローラー: 見回し・SHARE 単独と組み合わせの分離",d.look&&d.single&&d.combo,JSON.stringify(d));
  check("コントローラー: 走行",!d.menu&&Math.abs(d.thr-0.6)<0.02&&d.coast===0&&d.hold>0.2&&d.brk>0.9&&Math.abs(d.dead)<0.01&&d.left<-0.95&&d.cam&&d.sig&&d.pause&&d.resume&&d.lost&&d.wheel&&d.xb==="0,1"&&noErr(p).length===0,JSON.stringify(d)+noErr(p).slice(0,2).join("|"));
  // VR: 仮のヘッドセット (両手のコントローラー) で、運転・メニューの板・片手が切れたとき・軽い画質・抜けた後の戻り
  const v=await p.evaluate(async()=>{ const o={}, es=Engine.st, R=View.renderer; navigator.getGamepads=()=>[null]; Pad.tick(); if(paused) togglePause(); View.cam=0; GFX.down=0; P.gfx="mid"; View.sunLight.castShadow=true;
   const hand=(h)=>({handedness:h,gamepad:{mapping:"xr-standard",axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}), L=hand("left"), r=hand("right"), set=(h,i,x)=>{ h.gamepad.buttons[i]={pressed:x>0.1,value:x}; };
   const s=new EventTarget(); Object.assign(s,{inputSources:[L,r],visibilityState:"visible",renderState:{baseLayer:{fixedFoveation:0}},end:async()=>{ s.dispatchEvent(new Event("end")); }});
   Object.defineProperty(navigator,"xr",{configurable:true,value:{isSessionSupported:async()=>true,requestSession:async()=>s}}); R.xr.setSession=async()=>{ o.early=!!R._loop; }; R.xr.getCamera=()=>({cameras:[]}); R.setAnimationLoop=(f)=>{ R._loop=f; };
   const fr=(n=1)=>{ for(let i=0;i<n;i++) VR.frame(performance.now()+i*20); }, tap=(h,i)=>{ set(h,i,1); fr(); set(h,i,0); fr(); };
   await VR.check(); o.btn=document.getElementById("vr-btn").style.display!=="none"; const far0=GFX.cur().far; await VR.start(); running=true; modalPause=false; Coffee.active=false;
   o.on=VR.on()&&View.cam===2&&!!R._loop; o.light=VR.light()&&!View.sunLight.castShadow&&GFX.cur()===GFX.PRESET.vr&&s.renderState.baseLayer.fixedFoveation===0.4;
   fr(2); o.idle=!Input.gpPad; set(r,0,.8); L.gamepad.axes[2]=-1; fr(3); o.thr=Input.gpThrottle; o.steer=Input.gpSteer; o.loop=VR.drew; set(r,0,0); L.gamepad.axes[2]=0; set(L,0,.7); fr(); o.brk=Input.gpBrake; o.coast=es.throttleSet; set(L,0,0); set(r,4,1); fr(); o.regen=Input.gpRegen; set(r,4,0); fr();
   es.signal=0; set(L,1,1); fr(); VR.grip.left.t=performance.now(); set(L,1,0); fr(2); o.sig=es.signal; tap(r,3); o.pause=paused&&VR.board.menu.m.visible; VR.board.t=0; VR.board.tick(1e9); o.board=/再開/.test(VR.board.key); tap(r,5); o.resume=!paused; VR.board.t=0; VR.board.tick(2e9); o.hide=!VR.board.menu.m.visible;
   { // ヘッドセットの中で画面用の描画の周期が止まっても (Quest 本体のブラウザ)、暗転が終わり、ボタンが効く
    const R0=RafKeep.R; RafKeep.R=()=>0; let n=0; const w=(ms)=>new Promise(k=>setTimeout(k,ms)); requestAnimationFrame(()=>n++); cancelAnimationFrame(requestAnimationFrame(()=>n+=10)); fr(); const n0=n; await w(130); fr(2); const n1=n; Fade.go(()=>n++); const t0=performance.now(); let k=0; while(Fade.busy&&(k<60||performance.now()-t0<9000)&&performance.now()-t0<120000){ await w(20); fr(); k++; }
    set(r,0,.8); fr(3); o.rafN=[n0,n1,n,Fade.busy,+Input.gpThrottle.toFixed(2),k,Math.round(performance.now()-t0)]; o.raf=n1===1&&n===2&&!Fade.busy&&Input.gpThrottle>0.75; set(r,0,0); fr(); RafKeep.R=R0; RafKeep.stalled=false; }
   { // 両手でハンドルをつかんで回す (手の位置は、ハンドルの中心から 15 cm・右回りの角度で置く)
    const Y=View.yokeMesh, at={}, xf={getPose:(sp)=>({transform:{position:at[sp],orientation:{x:0,y:0,z:0,w:1}}})}, put=(k,deg)=>{ const a=deg*Math.PI/180, sd=k==="left"?-1:1, b=new THREE.Quaternion().setFromEuler(new THREE.Euler(Y.rotation.x,Y.rotation.y,0)); at[k]=VR.seat.worldToLocal(Y.parent.localToWorld(new THREE.Vector3(sd*.15*Math.cos(a),-sd*.15*Math.sin(a),0).applyQuaternion(b).add(Y.position))); };
    L.gripSpace="left"; r.gripSpace="right"; R.xr.getReferenceSpace=()=>1;
    { const N={left:[],right:[]}, ff=P.ffb, go=(d)=>{ N.left.length=N.right.length=0; FFB.on=true; FFB.kickUntil=0; FFB.trainPrev=null; FFB.crossPrev=0; FFB.tSend=0; FFB.update(Object.assign({v:25,steer:0,rough:.6,cross:0,trainRel:null,dt:.016},d)); return [N.left[0]||0,N.right[0]||0]; };   // 手の振動: 路面・路肩 (左)・すれ違い (右)・OFF・止まると切る
     L.gamepad.hapticActuators=[{pulse:(x)=>{ N.left.push(x); }}]; r.gamepad.hapticActuators=[{pulse:(x)=>{ N.right.push(x); }}]; VR.use=true; P.ffb="mid"; const a=go({}), b=go({shoulder:true,sd:-1}), c=go({trainRel:3}); N.left.length=0; FFB.update(null); const z=N.left.join(); P.ffb="off"; const off=go({}); P.ffb=ff;
     o.hapN=[a,b,c,z,off]; o.hap=a[0]>0.02&&a[0]===a[1]&&b[0]>b[1]*2&&b[0]>a[0]&&c[1]>c[0]*2&&c[1]>0.2&&z==="0"&&off[0]===0; delete L.gamepad.hapticActuators; delete r.gamepad.hapticActuators; }
    { const d=(k)=>({x:0,y:0,z:Math.sin(-k*Math.PI/360),w:Math.cos(k*Math.PI/360)}), a={left:0,right:0}, tf={getPose:(sp)=>({transform:{position:{x:0,y:0,z:0},orientation:d(a[sp])}})}, tl=(x,y)=>{ a.left=x; a.right=y; VR.frame(performance.now(),tf); return +Input.gpSteer.toFixed(2); };   // 傾きで操舵: 右へ傾けると右。中立は持ち始めの角度
     VR.setSteer("tilt"); const t=[tl(10,-5),tl(10,-5),tl(55,40),tl(-14,-5),tl(12,-5)]; VR.setSteer("stick"); t.push(tl(60,60)); o.tiltN=t; o.tilt=t.join()==="0,0,1,-0.5,0,0"; } const go=(a,b)=>{ if(a!=null) put("left",a); if(b!=null) put("right",b); VR.frame(performance.now(),xf); return VR.handA*180/Math.PI; };
    View.car.updateMatrixWorld(true); es.signal=0; o.free=go(20,20)===0&&!VR.held; VR.yk=0; set(L,1,1); set(r,1,1); go(0,0); o.grab=VR.held;
    { for(let i=0;i<16;i++) go(0,0); const A=VR.arms.left, g=VR.gloves.left; Y.updateWorldMatrix(true,false); VR.rig.updateMatrixWorld(true); const d=g.getWorldPosition(new THREE.Vector3()).distanceTo(Y.localToWorld(new THREE.Vector3(-.129,0,-.008)));   // 腕: 握った手はハンドルに付き、袖が肩・ひじ・手首をつなぐ
     o.armN=[+d.toFixed(4),+A.up.scale.y.toFixed(3),+A.fore.scale.y.toFixed(3),+A.wr.position.distanceTo(g.position).toFixed(3)]; o.arm=A.visible&&VR.arms.right.visible&&d<0.002&&Math.abs(A.up.scale.y-.29)<.002&&Math.abs(A.fore.scale.y-.25)<.002&&Math.abs(o.armN[3]-.045)<.002; }
    { // 音の向き: 右を抜く車は右から。右を向くと正面から。真後ろの車は後ろから
     Snd.init(); const H=VR.head, k0=H.ok, q0=H.sq.clone(), c0=Traffic.cars, c={kind:"sedan",mesh:{},s:View.s,v:30,lat:(View.lateral||0)+3}, hear=(yaw,rel)=>{ H.ok=true; H.sq.copy(VR.seat.quaternion).invert().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw)); c.s=View.s+rel; Snd.trucksFrame(25); Snd.hearAll(); const h=Snd.trucks.get(c).r.h; return [h.positionX.value,h.positionZ.value].map(x=>+x.toFixed(1)+0); };
     Traffic.cars=[c]; const a=[hear(0,0),hear(-Math.PI/2,0),hear(0,-60)]; o.sndN=a; o.snd=a.join("/")==="1,0/0,-1/0,1"&&Snd.rtWind.h.panningModel==="HRTF"; Traffic.cars=c0; H.ok=k0; H.sq.copy(q0); } o.h=[go(30,30),go(-40,-40),go(80,80),go(120,120),go(100,100)]; o.gp=Input.gpSteer; set(L,1,0); go(null,100); o.h.push(go(null,60)); o.vis=VR.gloves.right.visible&&Math.abs(-Y.rotation.z-VR.handA)<1e-6;
    set(r,1,0); go(0,0); o.let=!VR.held&&Input.gpSteer===0&&es.signal===0; o.hands=[30,-40,80,90,70,30].every((x,i)=>Math.abs(x-o.h[i])<1.5)&&Math.abs(o.gp-70/90)<0.02; }
   set(r,0,1); fr(); s.inputSources=[L]; fr(); o.lost=paused&&Input.gpThrottle===0; s.inputSources=[L,r]; set(r,0,0); fr(); if(paused) togglePause();
   s.visibilityState="hidden"; s.dispatchEvent(new Event("visibilitychange")); o.hidden=paused; togglePause(); set(r,0,1); fr();
   await s.end(); Snd.trucksFrame(0); Snd.hearAll(); o.sndEnd=[...Snd.routes].every(x=>!x.h)&&Snd.routes.size===3+Snd.trucks.size; o.end=!VR.on()&&paused&&!R._loop&&!R.xr.enabled&&View.sunLight.castShadow&&GFX.cur().far===far0&&Input.gpThrottle===0&&es.throttleSet===0&&!Input.gpPad&&!VR.rig.parent; return o; });
  check("VR: コントローラーで運転・両手でハンドルを回す・メニューの板・腕・音の向き・切れたら停止・画面の周期が止まっても動く・軽い画質と元に戻す",v.btn&&v.on&&v.early&&v.light&&v.idle&&v.thr>0.75&&v.steer<-0.95&&v.loop&&v.brk>0.6&&v.coast===0&&v.regen&&v.sig===-1&&v.free&&v.grab&&v.hands&&v.vis&&v.let&&v.pause&&v.board&&v.resume&&v.hide&&v.lost&&v.hidden&&v.end&&v.raf&&v.tilt&&v.hap&&v.arm&&v.snd&&v.sndEnd&&noErr(p).length===0,JSON.stringify(v)+noErr(p).slice(0,2).join("|"));
  await p.context().close(); }
 // 別の PC のハンコン: 読み取り (PC 側) と、届いた値での運転・反力・切れたとき (ヘッドセット側)。通信は仮の相手
 { const p=await newPage(b,base);
  const v=await p.evaluate(async()=>{ const o={}, W=WheelLink, w=(ms)=>new Promise(k=>setTimeout(k,ms)), g={id:"Logitech G29 (Vendor: 046d Product: c24f)",mapping:"",index:3,connected:true,axes:[0,0,0,0,0,0,0,0,0,0],buttons:Array.from({length:25},()=>({pressed:false,value:0}))};
   while(Fade.busy) await w(50); Input.map={steer:{axis:0,inv:false},accel:null,brake:null}; P.wheelDeg=900; P.carLockDeg=900; P.ffb="mid";
   const r0=W.read(g); o.rest=r0.t===0&&r0.b===0&&r0.k===0&&r0.ped;   // まだ動いていない軸 (0) を、半分踏んだと読まない
   g.axes[0]=.2; g.axes[2]=-1; g.axes[5]=1; g.axes[9]=1.2857; const r1=W.read(g); g.axes[9]=-1; g.buttons[5]={pressed:true,value:1}; g.buttons[1]={pressed:true,value:1}; const r2=W.read(g); o.read=r1.h===.2&&r1.t===1&&r1.b===0&&r1.k===0&&r2.k===((1<<12)|(1<<4)|(1<<2)); o.dir=[-1,-3/7,1/7,5/7].map(x=>{ g.axes[9]=x; g.buttons[5]=g.buttons[1]={pressed:false,value:0}; return Math.log2(W.read(g).k); }).join()==="12,15,13,14";
   P.mode="race"; P.crewProc=false; startGame(); while(Fade.busy) await w(50); running=true; modalPause=false; Coffee.active=false; if(paused) togglePause(); Engine.st.signal=0;
   const out=[]; W.want=true; W.lc={open:true,send:(m)=>out.push(m),close(){}}; let n=0; const put=(x)=>W.recv(Object.assign({n:++n,h:0,t:0,b:0,k:0,d:900,ff:1},x)), tick=()=>{ Pad.tick(); updateInput(.016); };
   navigator.getGamepads=()=>[]; put({h:.3,t:.8}); tick(); for(let i=0;i<60;i++){ put({h:.3,t:.8}); updateInput(.016); } o.gp=[Input.gpSteer,+Input.steer.toFixed(3),+Engine.st.throttleSet.toFixed(2),Input.steerMode]; o.drive=Pad.index==="wl"&&Math.abs(Input.steer-.3)<.005&&Engine.st.throttleSet>.75&&Input.steerMode==="wheel";
   W.recv({n:1,h:-1,t:0,b:0,k:0,d:900}); o.old=W.s.h===.3; put({k:1<<4}); tick(); put({}); tick(); o.sig=Engine.st.signal===-1;
   out.length=0; W.vh.fT=0; FFB.torque(.5); FFB.torque(0,true); o.ff=FFB.hid===W.vh&&out[0]&&out[0].f===.5&&out[1]&&out[1].f===0; const t0=performance.now(); W.recv({e:t0-20}); o.rtt=W.rtt>=20&&W.rtt<200;
   W.tR=performance.now()-3000; tick(); o.lost=paused&&Input.gpThrottle===0&&Engine.st.throttleSet===0; W.unlink(); o.off=FFB.hid===null&&!W.gp();
   /* PC 側: 反力が途絶えたら切る・運転中は 2 台目を断る */
   const f=[]; FFB.hid={sendReport:async(i,d)=>{ f.push([...d]); }}; const mk=()=>{ const h={}, c={open:true,closed:false,on:(k,x)=>{ h[k]=x; if(k==="open") x(); },send:(m)=>{ c.m=m; },close(){ c.closed=true; },h}; return c; }, A=mk(), B=mk(); W.hp={open:true,on(){}}; navigator.getGamepads=()=>[g]; W.accept(A); W.accept(B); A.h.data({f:.5,p:7}); W.pump(); o.two=B.closed&&!A.closed&&W.hc===A; o.send=!!A.m&&A.m.ff===1&&A.m.n>0; await w(5); W.ftT-=400; W.pump(); await w(5); o.stop=f.length>=2&&f[0][0]===0x11&&f[0][2]>180&&f[f.length-1][0]===0x13;
   W.hp=W.hc=null; FFB.hid=null; WheelLink.panel(); o.ui=Pad.vis("wl-dlg")&&!!document.getElementById("wl-l-go").offsetParent; show("wl-dlg",false); return o; });
  check("PC のハンコンを VR で使う: 読み取り・運転・反力・切れたら停止・2 台目を断る",Object.entries(v).every(([k,x])=>k==="gp"||x===true)&&noErr(p).length===0,JSON.stringify(v)+noErr(p).slice(0,2).join("|"));
  await p.context().close(); }
 // VR: 予選・イベント (2 コース) でも走れる。札の間は暗い部屋・残り時間などの板・後退・抜けた後の戻り
 { const p=await newPage(b,base);
  const v=await p.evaluate(async()=>{ const o={}, w=(ms)=>new Promise(k=>setTimeout(k,ms)); P.gfx="low"; P.vrQ="std"; P.crewProc=false; EventGame.practice=false; while(Fade.busy) await w(50);
   const hand=(h)=>({handedness:h,gamepad:{mapping:"xr-standard",axes:[0,0,0,0],buttons:Array.from({length:6},()=>({pressed:false,value:0}))}}), set=(h,i,x)=>{ h.gamepad.buttons[i]={pressed:x>0.1,value:x}; };
   let k=0; const fr=(n=1)=>{ for(let i=0;i<n;i++) VR.frame(performance.now()+(k+=50)); };
   for(const m of ["circuit","hv","aus"]){ const L=hand("left"), r=hand("right"), s=new EventTarget(), q=o[m]={}; Object.assign(s,{inputSources:[L,r],visibilityState:"visible",renderState:{baseLayer:{fixedFoveation:0}},end:async()=>{ s.dispatchEvent(new Event("end")); }});
    Object.defineProperty(navigator,"xr",{configurable:true,value:{isSessionSupported:async()=>true,requestSession:async()=>s}});
    if(m==="circuit"){ P.mode="test"; P.testKind="circuit"; } else { EventGame.course=m; P.mode="event"; } startGame();
    const R=View.renderer; R.xr.setSession=async()=>{}; R.xr.getCamera=()=>({cameras:[]}); R.setAnimationLoop=(f)=>{ R._loop=f; }; let sc=0; R.xr.setFramebufferScaleFactor=(x)=>{ sc=x; }; P.vrQ={circuit:"std",hv:"sharp",aus:"bad"}[m]; await VR.start(); q.on=VR.on(); q.scale=sc===(m==="hv"?1.2:1)&&s.renderState.baseLayer.fixedFoveation===(m==="hv"?0.2:0.4);
    const at=()=>VR.rig&&VR.rig.parent;
    if(m!=="circuit"){ fr(); VR.board.t=0; VR.board.tick(1e12); q.card=VR.cover()&&at()===VR.void().scene&&/はじめる/.test(VR.board.key); set(r,4,1); fr(); set(r,4,0); fr(); if(EventGame.cardOpen){ await w(450); set(r,4,1); fr(); set(r,4,0); fr(); } q.go=!EventGame.cardOpen; }
    set(r,0,.8); fr(6); const T=m==="aus"?null:Test; q.run=(T?T.v:Engine.st.v)>0; q.scene=at()===(T?Test.scene:View.scene); q.sh=!(T?Test.sun:View.sunLight).castShadow; VR.board.t=0; VR.board.tick(2e12); q.info=m==="circuit"?/LAP 1/.test(VR.board.ikey):/残り/.test(VR.board.ikey);
    set(r,0,0); Engine.st.v=0; if(T) T.v=0; r.gamepad.axes[2]=1; fr(); q.rev=Engine.st.gear==="R"; r.gamepad.axes[2]=0; fr();
    if(m==="circuit"){ Test.x=99; set(r,5,1); fr(); set(r,5,0); fr(); q.retry=Test.x!==99; }
    if(m==="hv"){ EventGame.next(); fr(); set(r,4,1); fr(); await w(450); set(r,4,0); fr(); set(r,4,1); fr(); set(r,4,0); fr(); q.next=Test.kind==="slalom"&&at()===Test.scene; }
    await s.end(); q.end=!VR.on()&&paused; if(paused) togglePause(); quitToMenu(); await w(50); }
   return o; });
  const ok=Object.entries(v).length===3&&Object.values(v).every(q=>Object.values(q).every(Boolean));
  check("VR: 予選・イベントの 2 コースでも走れる・説明の札・残り時間・後退・やり直し",ok&&noErr(p).length===0,JSON.stringify(v)+noErr(p).slice(0,2).join("|"));
  await p.context().close(); }
 // ---- キーの名前 (iPad の日本語入力などで e.key が変わってもスペースがブレーキ) ----
 { const p=await newPage(b,base);
  const k=await p.evaluate(()=>{ const ev=(t,o)=>dispatchEvent(new KeyboardEvent(t,o)), out=[];
   for(const o of [{key:" ",code:"Space"},{key:"Spacebar"},{key:"Unidentified",code:"Space"},{key:"Process",code:"Space"},{key:"Process",code:"KeyW"}]){ ev("keydown",o); out.push(!!(Input.keys[" "]||Input.keys.w)); ev("keyup",o); out.push(!!(Input.keys[" "]||Input.keys.w)); }
   const btn=document.createElement("button"); document.body.appendChild(btn); btn.focus(); ev("keydown",{key:" ",code:"Space"}); const blurred=document.activeElement!==btn; btn.remove();
   dispatchEvent(new Event("blur")); return {out,blurred,rel:!Input.keys[" "]}; });
  check("キーの名前: スペースのブレーキ (iPad)",k.out.join()==="true,false,true,false,true,false,true,false,true,false"&&k.blurred&&k.rel&&noErr(p).length===0,JSON.stringify(k));
  await p.context().close(); }
 // ---- 分析画面 (スマホ縦): 地図・グラフ・右の欄が並び、地図の上の表示が重ならない ----
 { const p=await newPage(b,base,{vp:{width:390,height:844},touch:true});
  await p.evaluate(()=>Ana.open()); await p.waitForTimeout(1500);
  const m=await p.evaluate(()=>{ const r=id=>document.getElementById(id).getBoundingClientRect(), mp=r("ana-map"), ch=r("ana-charts"), pn=r("ana-pane"), lg=r("ana-leg"), pl=r("ana-play"), cv=document.querySelector("#ana-map canvas").getBoundingClientRect();
   const ov=(a,b)=>a.left<b.right-1&&b.left<a.right-1&&a.top<b.bottom-1&&b.top<a.bottom-1;
   return {mapW:Math.round(mp.width),cvW:Math.round(cv.width),chartH:Math.round(ch.height),order:mp.top<ch.top&&ch.top<pn.top,legPlay:ov(lg,pl)}; });
  check("分析画面 (スマホ縦)",m.mapW===390&&m.cvW===390&&m.chartH>=300&&m.order&&!m.legPlay,JSON.stringify(m));
  await p.context().close(); }
 // ---- スマホ横画面: 部品が重ならない ----
 for(const vp of [{width:932,height:430},{width:844,height:390}]){ const p=await newPage(b,base,{vp,touch:true});
  await p.evaluate(()=>{ window.pushChart=()=>{}; P.uiMode="mobile"; P.mode="race"; P.crewProc=false; startGame(); modalPause=false; });
  await p.waitForTimeout(2000);
  const o=await p.evaluate(()=>{ const r=id=>{ const e=document.getElementById(id); const b=e.getBoundingClientRect(); return [b.left,b.top,b.right,b.bottom]; };
   const ids=["hud-map","t-fn","t-ped","t-steer","t-spd","hud-limit-wrap","hud-top"], R=ids.map(r), hit=[];
   for(let i=0;i<R.length;i++) for(let j=i+1;j<R.length;j++){ const a=R[i],c=R[j]; if(a[0]<c[2]-1&&c[0]<a[2]-1&&a[1]<c[3]-1&&c[1]<a[3]-1) hit.push(ids[i]+"×"+ids[j]); }
   const out=R.filter(a=>a[0]<-1||a[1]<-1||a[2]>innerWidth+1||a[3]>innerHeight+1).length;
   return {hit,out}; });
  check(`スマホ ${vp.width}×${vp.height}: 重なり・はみ出しなし`,o.hit.length===0&&o.out===0,JSON.stringify(o));
  await shot(p,`touch-${vp.width}`); await p.context().close(); }
 // ---- 車両・チームの設定: 前の保存場所のドライバー名を移す・CS で傾けない運用はゲームでも平置き ----
 { const p=await newPage(b,base);
  await p.evaluate(()=>{ localStorage.setItem("bwsc_drivers",JSON.stringify(["山田","鈴木"])); }); await p.reload(); await p.waitForFunction(()=>typeof startGame==="function"); await p.waitForTimeout(500);
  const o=await p.evaluate(()=>{ const drv=P.drivers.join(","), old=localStorage.getItem("bwsc_drivers"); P.gfx="low"; P.mode="race"; P.fcErr="off"; P.raceStorm=false; window.pushChart=()=>{}; P.crewProc=false; const out={drv,old};
   for(const t of [true,false]){ P.csTilt=t; startGame(); modalPause=false; const s=Engine.st; s.hour=12; s.km=RP_CS[0].km-0.01; Engine.beginCS(RP_CS[0],false); const td=!document.getElementById("tilt-decide").classList.contains("hidden"); show("tilt-decide",false); modalPause=false; for(let i=0;i<60;i++) Engine.step(1,1); out[t?"tilt":"flat"]={td,w:Math.round(s.lastSolar)}; }
   P.csTilt=true; return out; });
  check("車両・チームの設定: ドライバー名の移し替え・CS で傾けない運用",o.drv==="山田,鈴木"&&o.old===null&&o.tilt.td&&!o.flat.td&&o.flat.w<o.tilt.w*0.95,JSON.stringify(o));
  await p.context().close(); }
 // ---- メニューの入口: 練習する (本戦・予選・シナリオ) / 戦略 / 振り返る / チームで見る / イベント。前回の入口を覚える ----
 { const p=await newPage(b,base);
  const r=[]; const st=()=>p.evaluate(()=>({ent:Entry.ent,mode:P.mode,scn:document.getElementById("scenario").value,go:document.getElementById("ent-go-t").textContent}));
  await p.click('#ent-practice'); await p.click('#ent-sub [data-sub="test"]'); r.push(await st());
  await p.click('#ent-sub [data-sub="scn"]'); r.push(await st());
  await p.click('#ent-sub [data-sub="race"]'); r.push(await st());
  await p.click('#mode-event'); r.push(await st());
  await p.reload(); await p.waitForFunction(()=>typeof Entry!=="undefined"&&Entry.ent); await p.waitForTimeout(300); r.push(await st());
  await p.click('#menu-bar [data-d="keys"]'); await p.waitForTimeout(500); const dk=await p.evaluate(()=>{ const r=document.querySelector(".menu .r").getBoundingClientRect(); return document.querySelector(".menu").dataset.drw==="keys"&&r.bottom<=innerHeight&&r.top>0&&getComputedStyle(document.getElementById("sec-keys")).display!=="none"; });
  await p.keyboard.press("Escape"); await p.waitForTimeout(450); const dc=await p.evaluate(()=>!document.querySelector(".menu").dataset.drw&&document.querySelector(".menu .r").getBoundingClientRect().top>=innerHeight);
  r.push({dk,dc});
  await p.click('#ent-review'); await p.waitForTimeout(1500); const ana=await p.evaluate(()=>document.getElementById("ana").classList.contains("on")&&Ana.cat==="race");
  const ok=r[0].mode==="test"&&r[0].scn===""&&r[1].mode==="race"&&r[1].scn!==""&&r[2].scn===""&&r[3].mode==="event"&&r[4].ent==="event"&&r[4].mode==="event"&&ana;
  check("メニューの入口",ok&&dk&&dc&&noErr(p).length===0,JSON.stringify({r,ana,err:noErr(p)}));
  await p.context().close(); }
 // ---- デモ映像: ?demo で始まり、自動で走ってリプレイの視点・ロゴと文言、触れるとメニューへ (記録は残さない) ----
 { const p=await newPage(b,base,{q:"?demo"});
  await p.waitForFunction(()=>typeof Demo!=="undefined"&&Demo.on&&Engine.st,null,{timeout:30000}); await p.waitForTimeout(2500);
  const o=await p.evaluate(()=>({cam:View.cam,km:Engine.st.km,hv:typeof Test!=="undefined"&&!!Test.active,v:Engine.st.v,brand:getComputedStyle(document.getElementById("demo")).display,hud:getComputedStyle(document.getElementById("hud-top")).visibility,orders:P.orders}));
  await p.mouse.click(300,300); await p.waitForTimeout(800);
  const c=await p.evaluate(()=>({on:Demo.on,menu:!document.getElementById("setup-screen").classList.contains("hidden"),rows:RunLog.rows.length,ts:document.getElementById("time-scale").value,drv:(DrvRec.all()||[]).length,q:location.search}));
  check("デモ映像",o.cam===4&&(o.km>1||o.hv)&&o.v>3&&o.brand==="block"&&o.hud==="hidden"&&o.orders===false&&!c.on&&c.menu&&c.rows===0&&c.ts!=="1"&&c.drv===0&&c.q===""&&noErr(p).length===0,JSON.stringify([o,c,noErr(p)]));
  await p.context().close(); }
 // ---- 待機画面: ?standby で開き、ロゴが回り、触れると閉じる ----
 { const p=await newPage(b,base,{q:"?standby"});
  await p.waitForTimeout(1200);
  const o=await p.evaluate(()=>{ const e=document.getElementById("standby"), s=e&&e.querySelector(".sb-spin"); return {open:!!e,anim:s?getComputedStyle(s).animationName:"",faces:e?e.querySelectorAll(".sb-face").length:0,bg:e?getComputedStyle(e).backgroundImage:""}; });
  await p.mouse.click(200,200); await p.waitForTimeout(200);
  const c=await p.evaluate(()=>({closed:!document.getElementById("standby"),q:location.search}));
  check("待機画面",o.open&&o.anim==="sbSpin"&&o.faces===2&&/radial-gradient/.test(o.bg)&&c.closed&&c.q==="",JSON.stringify([o,c]));
  await p.context().close(); }
 // ---- 前輪の拡大表示: 走行設定を独立させ、閉じたら描画を破棄 ----
 { const p=await newPage(b,base,{vp:{width:390,height:844}});
  const x=await p.evaluate(async()=>{
   P.shape="wadai"; Team.open("sus");
   const saved=JSON.stringify(P.susp), open=document.querySelector('[onclick="FrontView.open()"]'); open.click();
   const d=FrontView.dialog,[a,t]=d.querySelectorAll('input[type=range]'), info=d.querySelector(".fv-metrics");
   const initial=info.textContent;
   d.querySelector('select').selectedIndex=3; a.value=22; t.value=30; t.dispatchEvent(new Event("input",{bubbles:true}));
   for(const i of [4,5,0]){d.querySelector("select").selectedIndex=i; d.oninput();}
   const moved=info.textContent!==initial&&info.textContent.indexOf("NaN")<0;
   d.querySelector(".fv-controls button").click();
   const reset=info.textContent===initial, fits=d.scrollWidth<=d.clientWidth+1;
   await new Promise(done=>{ d.addEventListener("close",done,{once:true}); d.close(); });
   return {moved,reset,fits,closed:!FrontView.r&&!d.isConnected,unchanged:JSON.stringify(P.susp)===saved};
  });
  check("前輪の拡大表示: スマホ幅・操作・リセット・走行から独立・終了",Object.values(x).every(Boolean),JSON.stringify(x));
  const detail=await p.evaluate(async()=>{
   const saved=JSON.stringify(P.susp),on=P.xray,car=View.car;
   document.querySelector('[onclick="FrontView.open(true)"]').click();
   const d=FrontView.dialog, sel=d.querySelector("select"), t=d.querySelector('input[type=range]'), info=d.querySelector(".fv-metrics");
   const initial=info.textContent;
   t.value=40; d.oninput(); const moved=info.textContent!==initial&&!info.textContent.includes("NaN");
   for(let i=0;i<sel.options.length;i++){ sel.selectedIndex=i; sel.onchange(); }
   const bare=t.disabled; sel.selectedIndex=0; sel.onchange(); d.querySelector(".fv-controls button").click();
   const reset=!t.disabled&&info.textContent===initial, fits=d.scrollWidth<=d.clientWidth+1;
   await new Promise(done=>{d.addEventListener("close",done,{once:true});d.close();});
   return {moved,reset,bare,fits,closed:!FrontView.r&&!d.isConnected,unchanged:JSON.stringify(P.susp)===saved&&P.xray===on&&View.car===car};
  });
  check("後輪・内部フレームの拡大表示: 視点・伸縮・スマホ幅・終了と設定保持",Object.values(detail).every(Boolean),JSON.stringify(detail));
  await p.context().close(); }
 // ---- 手元の諸元 (vehicle-private.js) にハッチの指定が無くても前輪のハッチが付き、切ると開く。false なら付かない ----
 { const body=JSON.parse(fs.readFileSync(path.join(ROOT,"js","data","vehicle-public.js"),"utf8").match(/YATA_PUBLIC_BODY=(\{.*\});/)[1]), out=[];
  for(const set of [undefined,false]){ delete body.hatches; if(set!==undefined) body.hatches=set;
   const p=await openRetry(async(b)=>{ const ctx=await b.newContext({serviceWorkers:"block"}), p=await ctx.newPage();
   await p.route(u=>u.pathname.endsWith("/vehicle-private.js"),r=>r.fulfill({contentType:"text/javascript",body:`"use strict"; const VEHICLE_PRIVATE=${JSON.stringify({rev:6,body})};`}));
   return p; },base+"index.html",()=>typeof startGame==="function"&&typeof View!=="undefined");
   out.push(await p.evaluate(()=>{ THREE.WebGLRenderer.prototype.render=function(){}; P.gfx="mid"; P.coffee=false; P.crewProc=false; P.mode="race"; startGame(); running=false; const {hatches,wheels}=View.buildCarModelImpl().group.userData; if(!hatches) return {active:VEH.active,n:0};
    const at=d=>{ for(const w of wheels) if(w.front) w.g.rotation.set(0,d,0,"YZX"); YataHatches.update({userData:{hatches,wheels}},1); return hatches.map(h=>h.a); };
    return {active:VEH.active,n:hatches.length,closed:at(0),open:at(.4)}; })); await p.context().close(); }
  const [a,b2]=out; check("手元の諸元の車にも前輪のハッチが付き、切ると開く (false で無し)",a.active&&a.n===2&&a.closed.every(v=>v===0)&&a.open.every(v=>v>.1&&v<.7)&&b2.active&&b2.n===0,JSON.stringify(out)); }
 // ---- 運転席視点: 諸元の目が後ろ寄り・低め、電池が前寄りでも、骨組みの板が目とハンドルの間に入らない ----
 { const body=JSON.parse(fs.readFileSync(path.join(ROOT,"js","data","vehicle-public.js"),"utf8").match(/YATA_PUBLIC_BODY=(\{.*\});/)[1]);
  const p=await openRetry(async(b)=>{ const ctx=await b.newContext({serviceWorkers:"block"}), p=await ctx.newPage();
  await p.route(u=>u.pathname.endsWith("/vehicle-private.js"),r=>r.fulfill({contentType:"text/javascript",body:`"use strict"; const VEHICLE_PRIVATE=${JSON.stringify({rev:6,body})};`}));
  return p; },base+"index.html",()=>typeof startGame==="function"&&typeof View!=="undefined");
  const r=await p.evaluate(()=>{ THREE.WebGLRenderer.prototype.render=function(){}; P.gfx="mid"; P.coffee=false; P.crewProc=false; P.mode="race"; startGame(); running=false;
   const out=[]; for(const [eye,bz] of [[[0,.84,-.45],null],[[0,.84,-.2],null],[[0,.76,-.3],null],[[0,.76,-.45],-.35]]){
    VEH.spec.eye=eye; VEH.spec.chassis=bz==null? undefined : {battery:{kg:20,z:bz}};
    const g=View.buildCarModelImpl().group, C=g.userData.chassis, yp=View.yokePivot, fr=["frame-carbon","frame-core"].map(n=>C.g.getObjectByName(n)); g.updateMatrixWorld(true);
    for(const o of fr) o.material.side=THREE.DoubleSide;
    const e=C.g.localToWorld(new THREE.Vector3(eye[0],eye[1]-View.eyeDrop(),eye[2]+View.eyeBack())), q=new THREE.Vector3(), rc=new THREE.Raycaster(); let n=0, hid=0;
    yp.traverse(o=>{ if(!o.isMesh) return; const ps=o.geometry.attributes.position; for(let i=0;i<ps.count;i+=Math.max(1,Math.floor(ps.count/12))){ q.fromBufferAttribute(ps,i).applyMatrix4(o.matrixWorld).sub(e); const L=q.length(); rc.set(e,q.normalize()); rc.far=L-.003; n++; if(rc.intersectObjects(fr,false).length) hid++; } });
    out.push([n,hid]); } return out; });
  check("運転席視点で骨組みの板がハンドルにかぶらない (目・電池の位置を変えても)",r.length===4&&r.every(([n,h])=>n>100&&h===0),JSON.stringify(r)); await p.context().close(); }
 // ---- サスペンション: 止まってブレーキでは沈まない・走りながらのブレーキで前が沈む・曲がると外へ傾く・車体を透かすとアームが見える ----
 { const b2=await chromium.launch({args:["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist"]}), p=await newPage(b2,base);   // 別のブラウザで (ページ内で走行を一気に回すと、後片付けが次のテストの読み込みまで巻き込むことがある)
  const r=await p.evaluate(()=>{ P.mode="race"; P.event=false; P.crewProc=false; P.susp={roadK:0}; startGame(); running=false; modalPause=false;   // 路面の凸凹なし (曲がって路肩・土に出ても揺れで値がぶれないように)
   const es=Engine.st, run=(sec,f)=>{ for(let t=0;t<sec;t+=1/60){ if(f) f(); Engine.step(1/60,1/60); View.update(1/60); } };
   es.hour=Math.max(es.hour,es.gridStartH+0.01); es.stopTimer=0; es.gear="D";
   es.v=0; run(1.5,()=>{ es.v=0; es.brakePhys=1; es.throttleSet=0; }); const rest={g:es.gPitch,th:View.susp.th};
   es.brakePhys=0; es.v=20; run(1,()=>{ es.throttleSet=0.3; }); run(0.5,()=>{ es.brakePhys=1; }); const brake={g:es.gPitch,th:View.susp.th}; es.brakePhys=0;
   EventGame.jump(60,10); es.brakePhys=0;   // 旋回は町の外の舗装路で、車輪が浮かない舵角 (スタート地点では、道を外れた先の実在の建物に当たる)
   es.v=20; run(1.2,()=>{ es.v=20; Input.steer=0.12; }); const turn={ph:View.susp.ph,gLat:es.gLat,body:-View.car.rotation.z,tip:es.tipRatio,lift:View.tipA||0}; Input.steer=0;
   const car=View.car,U=car.userData.susp, W=car.userData.wheels;
   const lazy=!U.front&&!U.rear;
   P.xray=true; View.update(1/60); const x={vis:!!(U&&U.g.visible),parts:U?U.parts.length:0,tr:(()=>{ let t=false; View.car.userData.body.traverse(o=>{ if(o.isMesh&&o.material&&o.material.transparent&&o.material.opacity<0.2) t=true; }); return t; })()};
   const F=U.front, sw=car.userData.chassis.steer, first=F.disc.instanceMatrix.array.slice();
   const loaded=F.batches.every(m=>m.count>0&&m.count<=m.instanceColor.count&&m.instanceMatrix.array.every(Number.isFinite));
   for(const w of W) if(w.front) w.g.rotation.y=-.28;
   SuspMesh.pose(car,0,0,0,W.map(w=>w.front ? .032 : 0));
   const turned=first.some((f,i)=>Math.abs(F.disc.instanceMatrix.array[i]-f)>.001)&&!sw.arm.visible;
   const pose=W.map(w=>w.g.position.clone()); SuspMesh.pose(car,0,0,0,W.map(w=>w.front ? .032 : 0));
   const fixed=W.every((w,i)=>w.g.position.distanceTo(pose[i])<1e-8);
   YataHatches.update(car,.1);
   const hatch=car.userData.hatches.some(h=>h.a>0);
   // 前引き。タイロッドは車軸の前、軸の反対端は運転席。左右に切っても支点不動。
   // 伸縮と操舵を組み合わせ、ロッドの太さを含めて左右の切り欠きを通る。
   const C=car.userData.chassis, box=C.fbox, gap=box.notch;
   const skins=C.g.getObjectByName("frame-carbon"), edge=C.g.getObjectByName("frame-core");
   const ray=new THREE.Raycaster(), up=new THREE.Vector3(0,1,0);
   C.g.updateWorldMatrix(true,true);
   const clear=(p,delta)=>{
    const a=p.clone(); a.z+=delta;
    ray.set(C.g.localToWorld(a),up.clone().transformDirection(C.g.matrixWorld));
    return ray.intersectObject(skins).length===0;
   };
   // 上側の取付板が天板に載り、4つの支点の上に蓋や壁がないことを実メッシュで確認。
   x.deck=W.every((w,i)=>{
    if(!w.front) return true;
    const g=Susp.params().wh[i].geo;
    return [-.105,.105].every(dz=>{
     const mount=new THREE.Vector3(w.x0+Math.sign(w.x0)*g.ui.y,g.ui.z+(w.dy||0),w.z0+dz);
     if(!clear(mount,0)) return false;
     ray.set(C.g.localToWorld(mount),up.clone().negate().transformDirection(C.g.matrixWorld));
     return Math.abs(ray.intersectObject(skins)[0]?.distance-.02)<.0001;
    });
   });
   x.slot=skins.userData.noXray&&edge.userData.noXray;
   P.xray=false;
   for(const a of [-28,-14,0,14,28]) for(const c of [-.06,0,.06]){
    const tp=Tire.params();
    W.forEach((w,i)=>{ if(w.front) w.g.rotation.y=-Tire.steerOf(tp,tp.wh[i],a*Math.PI/180,Tire.align()); });
    SuspMesh.pose(car,0,0,0,W.map(w=>w.front?c:0)); ChassisMesh.sync(car);
    const tip=sw.link.tip;
    for(const {end} of sw.ties){
     const v=tip.clone().lerp(end,(Math.sign(end.x)*box.fbx-tip.x)/(end.x-tip.x));
     x.slot=x.slot&&Math.min(v.z-gap.front,gap.rear-v.z,v.y-gap.bottom)>.012&&clear(v,-.012)&&clear(v,.012);
    }
   }
   P.xray=true;
   const R=U.rear, pin=R.top.clone(), lengths=[];
   x.rear=pin.z>C.bulkZ&&pin.z<R.bottom.z&&pin.y>R.bottom.y;
   for(const c of [-.06,0,.06]){
    SuspMesh.pose(car,0,0,0,W.map(w=>w.front?0:c));
    lengths.push(R.bottom.distanceTo(R.top));
    x.rear=x.rear&&R===U.rear&&pin.distanceTo(R.top)<1e-8&&R.hub.distanceTo(W.find(w=>!w.front).g.position)<1e-8
     &&R.batches.every(m=>m.count>0&&m.count<=m.instanceColor.count&&m.instanceMatrix.array.every(Number.isFinite));
   }
   x.rear=x.rear&&lengths[0]>lengths[1]&&lengths[1]>lengths[2];
   const center=F.steering.pivot.clone(), axle=W.find(w=>w.front).z0;
   x.steering=[0,-.28,.28].every(yaw=>{
    for(const w of W) if(w.front) w.g.rotation.y=yaw;
    const pose=()=>{ SuspMesh.pose(car,0,0,0,null); ChassisMesh.sync(car); };
    P.xray=true; pose();
    const a=F.steering, arm=a.tip.clone().sub(a.pivot);
    const arc=a.pivot.distanceTo(center)<1e-7&&Math.abs(arm.length()-a.radius)<1e-7&&Math.abs(arm.dot(a.axis))<1e-7;
    const direction=a.tip.z<axle&&a.column.z>axle&&a.column.distanceTo(sw.socket)<1e-7&&Math.sign(a.tip.x)===-Math.sign(yaw);
    P.xray=false; pose();
    const same=sw.link.tip.distanceTo(a.tip)<1e-7&&sw.col.visible&&sw.col.position.distanceTo(a.pivot)<1e-7;
    return arc&&direction&&same&&sw.ties.every(t=>t.end.z<axle&&(yaw!==0||Math.abs(t.end.z-a.tip.z)<.001));
   });
   { // 実車の外形に骨組みを収める処理: 途中がくぼんだ胴体 (上は張り出し) でも、角だけでなく辺の途中まで内側に入る
    const c=View.buildCarModelImpl().group.userData.chassis, S={bot:()=>.15,top:()=>.62,secX:(z,y)=>.44-.12*Math.sin(Math.PI*(y-.15)/.47)+.2*Math.min(1,Math.max(0,(y-.46)/.12))**2}; ChassisMesh.fit(c,S);
    let over=0; const a=new THREE.Vector3(), b=new THREE.Vector3(), q=new THREE.Vector3();
    x.fit=["frame-carbon","frame-core"].every((n,k)=>{ const o=c.g.getObjectByName(n), ps=o.geometry.attributes.position, cut=[o.userData.bulkStart,c.fbox.counts[k]];
     for(let i=0;i<ps.count;i+=3) for(let e=0;e<3;e++){ a.fromBufferAttribute(ps,i+e); b.fromBufferAttribute(ps,i+(e+1)%3); for(let u=0;u<=1;u+=.125){ q.lerpVectors(a,b,u); over=Math.max(over,Math.abs(q.x)-S.secX(q.z,q.y),S.bot()-q.y); } }
     return ps.count%3===0&&ps.count<120000&&cut.every(v=>v>0&&v%3===0&&v<ps.count)&&cut[1]<cut[0]&&o.geometry.attributes.uv.count===ps.count; });
    x.over=over; x.fit=x.fit&&over<.0005; }
   P.xray=false; View.update(1/60); x.off=!U.g.visible; P.susp={};
   x.links=!!(lazy&&loaded&&turned&&fixed&&hatch&&sw.arm.visible&&F.disc.count===2);
   return {rest,brake,turn,x}; });
  check("止まってブレーキを踏んでも車体は沈まない (加速度 0)",Math.abs(r.rest.g)<1e-6&&Math.abs(r.rest.th)<1e-4,`${r.rest.g.toFixed(4)} G・${(r.rest.th*57.3).toFixed(3)}°`);
  check("走りながらブレーキで前が沈む",r.brake.g<-0.2&&r.brake.th<-0.001,`${r.brake.g.toFixed(2)} G・${(r.brake.th*57.3).toFixed(2)}°`);
  check("右へ曲がると車体は外 (左) へ傾く",r.turn.gLat>0.1&&r.turn.ph<-0.002,`${r.turn.gLat.toFixed(2)} G・${(r.turn.ph*57.3).toFixed(2)}°`);
  check("車体の見た目のロールは、ばねの計算と同じ (車輪が浮く前に別の傾きを足さない)",r.turn.tip>0.2&&!(r.turn.lift>0)&&Math.abs(r.turn.body-r.turn.ph)<1e-6&&Math.abs(r.turn.body)*57.3/Math.abs(r.turn.gLat)<1.8,`見た目 ${(r.turn.body*57.3).toFixed(2)}°・ばね ${(r.turn.ph*57.3).toFixed(2)}°・横転の危険度 ${r.turn.tip.toFixed(2)}`);
  check("車体を透かすとサスペンションの部品が見える (戻すと隠れる)",r.x.vis&&r.x.parts>=3&&r.x.tr&&r.x.off,JSON.stringify(r.x));
  check("前輪の詳細部品は透過時のみ作成し、操舵・上下動とハッチに追従して元に戻る",r.x.links);
  check("実車の外形に合わせた骨組みの板が胴体の外へ出ない (辺の途中まで)",r.x.fit,`はみ出し ${(r.x.over*1000).toFixed(1)} mm`);
  check("前輪のアッパーアーム4支点は足回りボックスの天板上に露出する",r.x.deck);
  check("前輪ボックスの左右の切り欠きと蓋にタイロッドの逃げがある",r.x.slot);
  check("後輪アーム・コイル: 上端固定、車軸に追従、縮み側で短くなり部品を再利用",r.x.rear);
  check("ステアリング: 車軸前のタイロッドから運転席へ伸びる軸と操舵の向きが通常・透過で一致",r.x.steering);
  await p.context().close(); await b2.close(); }
 // ---- 戦略の先読みと実際の走行 (Engine.step) が一致する・天気番号で同じ天気・空が描画距離の内側 ----
 { const p=await newPage(b,base);
  /* 運転: 速度の差に対してゆっくりアクセルを動かす (1 秒あたり 0.01)。強く動かすと (0.04) 速度が上下してブレーキ (回生) を多く使い、
   電池の差が 0.8〜1.0 % に増える (式のずれではなく運転の差)。不具合・バースト (ランダム) は止める: 補機 +150 W の不具合が起きると差が約 6 % になる */
  const r=await p.evaluate(()=>{ P.mode="race"; P.event=false; P.fcErr="off"; P.crewProc=false; PRO.faultScale=0; startGame(); View.update=()=>{};
   const es=Engine.st; es.weatherPlan=[]; es.stormPlan=null; es.hour=es.gridStartH+0.001; const V=70, out=[];
   const sim=Strategy.simulate(V,{abs:(es.day-1)*24+es.hour,km:0,soc:es.soc,floor:-9,trace:true}), at=(km)=>sim.trace.find(t=>t[0]>=km);
   let n=0, next=50; while(es.km<150&&n<100000){ n++; const tgt=Math.min(V,speedLimitAt(es.km))/3.6;
    es.throttleSet=clamp(es.throttleSet+(tgt-es.v)*0.02,0,1); es.brakeRegen=es.v>tgt+1.5?0.3:0; Engine.step(2,2);
    if(es.km>=next){ out.push([next,es.soc,at(next)[2]]); next+=50; } }
   return {out,sky:View.skyDome.geometry.parameters.radius<View.camera.far}; });
  const d=Math.max(...r.out.map(x=>Math.abs(x[1]-x[2])));
  check("戦略の先読み = 実際の走行 (70 km/h・150 km で電池の差 1 % 未満)",r.out.length===3&&d<0.01,r.out.map(x=>`${x[0]}km ${(x[1]*100).toFixed(1)}/${(x[2]*100).toFixed(1)}`).join(" "));
  check("空のドームが描画距離の内側",r.sky);
  const w=await p.evaluate(()=>{ const a=(n)=>{ P.wxSeed=n; P.realWeather=false; P.fcErr="mid"; startGame(); const s=Engine.st; return JSON.stringify([s.seed,s.weatherPlan,s.fc&&s.fc.plan,s.teams.map(t=>t.spd)]); };
   const x=a(4321), y=a(4321), z=a(4322); P.wxSeed=0; startGame(); const seed=Engine.st.seed; Rng.next=seed; startGame(); const re=Engine.st.seed===seed;
   showResult(); const shown=/天気番号/.test(document.getElementById("result-body").textContent)&&document.getElementById("replay-btn").style.display!=="none";
   P.realWeather=true; return {same:x===y,diff:x!==z,re,shown}; });
  check("天気番号: 同じ番号で同じ天気・予報・他チーム、結果画面に番号と「同じ天気でもう一度」",w.same&&w.diff&&w.re&&w.shown,JSON.stringify(w));
  await p.context().close(); }
 // ---- オフライン: 一度開いたら回線なしで起動できる ----
 { const p=await newPage(b,base);
  await p.waitForFunction(()=>/OFFLINE READY/.test(document.querySelector(".menu .build").textContent),null,{timeout:30000});
  await p.context().setOffline(true); await p.reload(); await p.waitForTimeout(1500);
  const o=await p.evaluate(()=>({game:typeof startGame,three:typeof THREE,chart:typeof Chart,font:document.fonts.check("700 16px 'Chakra Petch'")}));
  check("オフラインで起動",o.game==="function"&&o.three==="object"&&o.chart==="function",JSON.stringify(o));
  await p.context().close(); }
 }
 } catch(e){ check("テスト実行",false,e.message); }
 await BR.b.close().catch(()=>{}); if(BR.b!==b) await b.close().catch(()=>{}); srv.close();
 console.log("\n"+results.filter(t=>t.startsWith("FAIL")).join("\n")); console.log(`\n${results.length-failed}/${results.length} 件成功 (${((Date.now()-T0)/1000).toFixed(0)} 秒)`);
 process.exit(failed?1:0);
})();
