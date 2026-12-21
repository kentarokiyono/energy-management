"use strict";
/* 重さとメモリの自動テスト (描画あり)。
 1) 連続走行: Darwin の市街地 (km 1) と郊外 (km 400) から自動運転で走らせ、1 フレームのゲームの計算時間を測る。
    物理・景色の生成・戦略・HUD など描画以外の全部。描画 (renderer.render) は省く: この環境の描画は GPU なしのソフトウェア描画で
    実機と比べられず、1 枚 1 秒近くかかるため。描画の重さは実機で画質設定ごとに測る。
 2) ルート全体: 同じページのまま 0〜3,000 km を 150 km おきに走り直し、各地点で数秒走らせてから
    JS のメモリ・GPU のジオメトリ/テクスチャ数・シーンの物体数を記録する。地点を進むほど増え続けるなら解放漏れ。
 3) npm run test:perf -- --scene (市街地は --scene --city、植生は --scene --flora) で、同じシード・画質「高」の本描画のみ比較 (影・ポスト処理を除く)。
 実行: npm run test:perf  (数分〜十数分) */
const http=require("http"), fs=require("fs"), path=require("path");
const {chromium}=require("playwright");
const ROOT=path.resolve(__dirname,"..");
const TYPES={".html":"text/html",".js":"application/javascript",".css":"text/css",".svg":"image/svg+xml",".woff2":"font/woff2",".json":"application/json",".gpx":"application/xml",".png":"image/png",".bin":"application/octet-stream",".wasm":"application/wasm"};
function serve(){ return new Promise(res=>{ const s=http.createServer((q,r)=>{ let p=decodeURIComponent(q.url.split("?")[0].split("#")[0]); if(p.endsWith("/")) p+="index.html";
  const f=path.join(ROOT,p); if(!f.startsWith(ROOT)||!fs.existsSync(f)||fs.statSync(f).isDirectory()){ r.writeHead(404); r.end(); return; }
  r.writeHead(200,{"Content-Type":TYPES[path.extname(f)]||"application/octet-stream"}); fs.createReadStream(f).pipe(r); }); s.listen(0,"127.0.0.1",()=>res(s)); }); }
let failed=0; const out=[];
function check(name,ok,info){ console.error(`${ok?"PASS":"FAIL"}  ${name}`); out.push(`${ok?"PASS":"FAIL"}  ${name}${info?"  ("+info+")":""}`); if(!ok) failed++; }
const ARG=process.argv.slice(2), arg=(k,d)=>{ const i=ARG.indexOf(k); return i>=0? ARG[i+1] : d; };
const DRIVE_S=+arg("--drive",60), STEP_KM=+arg("--step",150), HOLD_S=+arg("--hold",6);
const pct=(a,q)=>{ if(!a.length) return NaN; const b=[...a].sort((x,y)=>x-y); return b[Math.min(b.length-1,Math.floor(q*b.length))]; };
const MB=x=>(x/1048576).toFixed(0);

/* ページ内の道具: 計測の仕掛けと、任意の km から走り直す関数 */
function pageTools(){
 window.PF={frames:[],on:false,noRender:true};
 let rt=0;
 const wrapR=()=>{ const r=View.renderer; if(!r||r._pf) return; const r0=r.render.bind(r); r._pf=true; r.render=function(a,b){ if(PF.noRender) return; const t=performance.now(); r0(a,b); rt+=performance.now()-t; }; };   // PF.noRender: 描画を省く (ソフトウェア描画は 1 枚 1 秒近くかかるため)   // 描画の時間 (レンダラーは開始時に作られる)
 const L0=window.loop;   // main.js の loop (requestAnimationFrame(loop) は大域の名前で呼ぶので置き換えが効く)
 window.loop=function(t){ const t0=performance.now(); rt=0; L0(t); const d=performance.now()-t0; if(PF.on) PF.frames.push([d-rt,rt,t]); };
 window.PFgo=async function(km){   // km の 2 km 手前から昼の走行で始める (CS1 の章の仕組みを借りる)
  running=false; await new Promise(r=>setTimeout(r,50));   // 前のループを止めてから (ループが 2 本にならないように)
  P.mode="race"; P.realWeather=false; P.raceStorm=false; P.coffee=false; P.crewProc=false; P.tts="off"; P.event=false;
  const ap=Engine.applyChapter; Engine.applyChapter=function(n){ const c=RP_CS.find(q=>q.n===n), k0=c.km; c.km=km+2; try{ ap.call(this,n); } finally{ c.km=k0; Engine.applyChapter=ap; }
   const s=this.st; s.hour=10; s.passedCP=new Set(RP_CS.filter(q=>q.km<km+60).map(q=>q.km)); s.dcDone=true; s.soc=Math.max(s.soc,0.8); };
  document.getElementById("chapter").value="1"; startGame(); modalPause=false; show("test-result",false);
  const es=Engine.st; es.gridStartH=0; if(typeof DrvRec!=="undefined") DrvRec.done=true;
  AutoDrive.enable(true); wrapR(); running=true; lastT=PF.t=performance.now(); };
 /* フレームを直接回す: 画面の更新 (requestAnimationFrame) を待たず、60 fps 相当の時刻でゲームの 1 フレームを n 回実行する。
  ソフトウェア描画では画面の更新が数秒に 1 回しか来ないため。1 フレームの中身 (物理・景色の生成・戦略・HUD・描画) は実際と同じ */
 window.PFrun=function(n){ const raf=window.requestAnimationFrame; window.requestAnimationFrame=()=>0;
  try{ for(let i=0;i<n;i++){ PF.t=(PF.t||performance.now())+1000/60; window.loop(PF.t); } } finally{ window.requestAnimationFrame=raf; } };
 window.PFmem=function(){ PF.noRender=false; try{ View.renderer.render(View.scene,View.camera); }catch(e){} PF.noRender=true; if(window.gc) gc(); const m=performance.memory||{}, im=View.renderer.info.memory; let n=0; View.scene.traverse(()=>n++);
  return {heap:m.usedJSHeapSize||0,geo:im.geometries,tex:im.textures,obj:n,km:Engine.st?Engine.st.km:0,br:(View.branches||[]).length,chunks:(View.road&&View.road.chunks||[]).length}; };
}

(async()=>{
 const srv=await serve(), base=`http://127.0.0.1:${srv.address().port}/`, T0=Date.now();
 const b=await chromium.launch({args:["--use-gl=swiftshader","--enable-webgl","--ignore-gpu-blocklist","--enable-precise-memory-info","--js-flags=--expose-gc"]});
 try{
  const p=await b.newPage({viewport:{width:960,height:540}}); const errs=[]; p.on("pageerror",e=>errs.push(e.message));
  p.on("console",msg=>{ if(/THREE.WebGLProgram: Shader Error|VALIDATE_STATUS false|Shader failed to compile/i.test(msg.text())) errs.push(msg.text().slice(0,900)); });
  await p.goto(base+"index.html"); await p.waitForFunction(()=>typeof startGame==="function"&&typeof View!=="undefined"); await p.waitForTimeout(500);
  await p.evaluate(()=>{ P.gfx="high"; P.coffee=false; if(typeof Settings!=="undefined"&&Settings.apply) try{ Settings.apply(); }catch(e){} });
  await p.evaluate(pageTools);

  if(ARG.includes("--scene")){
   await p.waitForFunction(()=>preparedRoads.size===2,null,{timeout:10000});
   const identical=await p.evaluate(()=>[...preparedRoads].every(([key,pixels])=>{
    const [,kind,F]=key.split("_"), fallback=roadPixels(kind,+F);
    return pixels.ni.length===fallback.ni.length&&pixels.ni.every((v,i)=>fallback.ni[i]===v);
   }));
   check("路面 Worker と同期生成が全画素で一致",identical);
   if(ARG.includes("--city")){
    // 追加画像が読めない場合も、低・標準・高の各材質は空白にならない。
    const isolated=await b.newPage();
    try{
     for(const script of ["js/lib/three.min.js","js/render/materials.js"]) await isolated.addScriptTag({path:path.join(ROOT,script)});
     const fallback=await isolated.evaluate(()=>{
      let tier="low";
      window.GFX={key:()=>tier,pbr:()=>tier!=="low"};
      const requested=[];
      window.Image=class { set src(url){ requested.push(url); this.onerror?.(); } };
      const maps=()=>["retail","office","resi"].map(k=>SceneMats.get(k).mat.map);
      const low=maps();
      if(requested.length) return false;
      tier="mid"; const mid=maps();
      tier="high"; const high=maps();
      return requested.filter(u=>u.includes("floors.jpg")).length===1&&mid[0]!==low[0]&&mid[1]===high[1]&&
       [...low,...mid,...high].every(t=>t.repeat.x===1&&t.image.getContext("2d").getImageData(20,20,1,1).data[3]===255);
     });
     check("追加画像の通信失敗時も従来の壁面を保持・低画質では取得なし",fallback);
    }finally{ await isolated.close(); }
    const low=await p.evaluate(()=>{
     P.gfx="low";
     const ok=!SceneMats.get("pavement").mat.map&&SceneMats.get("office").mat.map===officeTex()&&
      SceneMats.get("brick").mat.map===brickTex()&&SceneMats.get("resi").mat.map===resiTex()&&
      SceneMats.get("retail").mat.map.image.width===512&&!TEX.offices&&!TEX.apartments;
     P.gfx="high";
     for(const k of ["pavement","office","brick","retail","resi","renderWall"]) SceneMats.get(k);
     return ok;
    });
    check("低画質は写真なしで表示",low);
    await p.waitForFunction(()=>["pavement","office","brick","retail","resi","renderWall"].every(k=>SceneMats.get(k).mat.map.version>=2),null,{timeout:10000});
    check("高画質で歩道・外壁・店舗・オフィス・住宅の画像を合成",true);
    const cached=await p.evaluate(()=>{
     const mat=k=>SceneMats.get(k).mat, high=mat("retail"), office=mat("office"), home=mat("resi");
     P.gfx="low";
     const low=mat("retail");
     P.gfx="high";
     return high===mat("retail")&&high!==low&&high.map.image.width===1024&&low.map.version===1&&
      office.map.repeat.x===.5&&home.map.repeat.y===.5&&office.map!==home.map&&
      high.customProgramCacheKey()!==office.customProgramCacheKey();
    });
    check("低画質と高画質の分離・4階分の合成・表示切替で再利用",cached);
   }
   const flora=ARG.includes("--flora");
   for(const km of flora?[80,400,1,1300]:ARG.includes("--city")?[1,2,4]:[1,400]){
    const stats=await p.evaluate(async k=>{
     window.requestAnimationFrame=()=>0;
     Rng.next=12345;
     await PFgo(k);
     PFrun(180);
     // 環境ごとのフレーム内の余り時間に依存せず、先読み完了後の同じ範囲を比較
     StreamBatch.advance(View.road,View.s,Infinity);
     for(const c of View.road.chunks) MoundBatch.update(c.mesh,View.camera);
     const r=View.renderer, buffers=new Set();
     View.scene.traverse(o=>{
      if(!o.geometry) return;
      for(const a of [...Object.values(o.geometry.attributes),o.geometry.index,o.instanceMatrix,o.instanceColor]){
       if(a) buffers.add((a.data||a).array.buffer);
      }
     });
     if(k===400) SceneMats.eachRoad(u=>{ u.uWet.value=.85; });
     PF.noRender=false;
     r.render(View.scene,View.camera);
     PF.noRender=true;
     const {calls,triangles}=r.info.render;
     const near=Grass.mesh, far=Grass.meshFar;
     const grass=near&&far?{near:near.count,far:far.count,
      shared:near.material.map===far.material.map&&!!Grass.shade&&Grass.shade.instanceMatrix===near.instanceMatrix,
      triangles:near.count*near.geometry.index.count/3+far.count*far.geometry.index.count/3}:null;
     return {calls,triangles,grass,bytes:[...buffers].reduce((n,b)=>n+b.byteLength,0),km:Engine.st.km};
    },km);
    if(flora){
     const g=stats.grass;
     check(km+" km: 草の遠近と共有データ",g&&g.shared&&(km===1?g.near+g.far===0:g.near>0&&g.far>0)&&
      g.triangles<=16*g.near+4*g.far,JSON.stringify(g));
    }
    check(km+" km: 描画できた",stats.calls>0&&stats.triangles>0&&Math.abs(stats.km-km)<1,
     stats.calls+" draws, "+stats.triangles+" triangles, 頂点・索引・インスタンス配列 "+(stats.bytes/1048576).toFixed(1)+" MiB");
   }
   if(ARG.includes("--city")){
    const repair=await p.evaluate(()=>{
     const mask=repairMask(), c=mask.image.getContext("2d");
     const a=c.getImageData(0,0,512,512).data;
     let cracks=0,patches=0,seals=0;
     for(let i=0;i<a.length;i+=4){
      if(a[i]>100) cracks++;
      if(a[i+1]>100) patches++;
      if(a[i+2]>100) seals++;
     }
     const road=k=>SceneMats.get("road_"+k).mat.userData.uniforms;
     return mask===road("urban").uRepairs.value&&mask===road("rural").uRepairs.value&&
      cracks>500&&patches>500&&seals>500;
    });
    check("補修材・亀裂のマスクを市街地と郊外で共有",repair);
   }
  }else{
  // 1) 連続走行
  for(const [km,tag] of [[1,"Darwin 市街地"],[400,"郊外 (400 km)"]]){
   await p.evaluate(k=>PFgo(k),km); for(let i=0;i<6;i++) await p.evaluate(()=>PFrun(30));   // 景色の作り始め (3 秒分) は数えない
   await p.evaluate(()=>{ PF.frames=[]; PF.on=true; });
   const k0=await p.evaluate(()=>Engine.st.km);
   for(let i=0;i<DRIVE_S;i++){ const t=Date.now(); await p.evaluate(()=>PFrun(60)); if(i===0) console.error(`  1 秒分 (60 フレーム) に ${((Date.now()-t)/1000).toFixed(1)} 秒`); }   // DRIVE_S 秒分 (60 fps 相当)
   const f=await p.evaluate(()=>{ PF.on=false; return {fr:PF.frames, km:Engine.st.km, v:Engine.st.v*3.6}; });
   const logic=f.fr.map(x=>x[0]), rend=f.fr.map(x=>x[1]), n=f.fr.length;
   const slow=logic.filter(x=>x>50).length;
   out.push(`      ${tag}: ${n} フレーム (ゲーム内 ${DRIVE_S} 秒)・${(f.km-k0).toFixed(2)} km 走行・計算 中央 ${pct(logic,0.5).toFixed(1)} / 95% ${pct(logic,0.95).toFixed(1)} / 最大 ${Math.max(...logic).toFixed(1)} ms`);
   check(`${tag}: 走れている`,n>50&&f.km-k0>0.05,`${n} フレーム・${(f.km-k0).toFixed(2)} km`);
   check(`${tag}: ゲームの計算 (描画を除く) が 1 フレーム 95% で 8 ms 以内`,pct(logic,0.95)<=8,`95% ${pct(logic,0.95).toFixed(1)} ms`);
   check(`${tag}: 50 ms を超える計算のフレームが 1% 未満`,slow<=Math.max(1,n*0.01),`${slow} / ${n} フレーム・最大 ${Math.max(...logic).toFixed(1)} ms`);
  }

  // 2) ルート全体のメモリ
  const pts=[]; for(let k=0;k<=3000;k+=STEP_KM) pts.push(Math.max(1,k));
  const M=[];
  for(const k of pts){ await p.evaluate(k=>PFgo(k),k); for(let i=0;i<HOLD_S;i++) await p.evaluate(()=>PFrun(60)); M.push(await p.evaluate(()=>PFmem())); console.error(`  ${k} km 済み`); }
  out.push("      km     JS メモリ  ジオメトリ  テクスチャ  物体  分岐  区画");
  for(const m of M) out.push(`      ${m.km.toFixed(0).padStart(5)}  ${MB(m.heap).padStart(6)} MB  ${String(m.geo).padStart(8)}  ${String(m.tex).padStart(9)}  ${String(m.obj).padStart(5)}  ${String(m.br).padStart(4)}  ${String(m.chunks).padStart(4)}`);
  const head=M.slice(1,5), tail=M.slice(-4), avg=(a,f)=>a.reduce((s,x)=>s+f(x),0)/a.length;
  const dHeap=avg(tail,x=>x.heap)-avg(head,x=>x.heap), dGeo=avg(tail,x=>x.geo)-avg(head,x=>x.geo), dTex=avg(tail,x=>x.tex)-avg(head,x=>x.tex);
  check("ルート全体: JS メモリが増え続けない (後半 − 前半 < 100 MB)",dHeap<100*1048576,`前半 ${MB(avg(head,x=>x.heap))} MB → 後半 ${MB(avg(tail,x=>x.heap))} MB・最大 ${MB(Math.max(...M.map(x=>x.heap)))} MB`);
  check("ルート全体: GPU のジオメトリが増え続けない (後半 − 前半 < 前半の 50%)",dGeo<0.5*avg(head,x=>x.geo),`前半 ${avg(head,x=>x.geo).toFixed(0)} → 後半 ${avg(tail,x=>x.geo).toFixed(0)}`);
  check("ルート全体: GPU のテクスチャが増え続けない (後半 − 前半 < 前半の 50%)",dTex<0.5*Math.max(1,avg(head,x=>x.tex)),`前半 ${avg(head,x=>x.tex).toFixed(0)} → 後半 ${avg(tail,x=>x.tex).toFixed(0)}`);
  }
  check("ページのエラーなし",errs.length===0,errs.slice(0,3).join(" | "));
  await p.close();
 } catch(e){ check("テスト実行",false,e.message); }
 await b.close(); srv.close();
 console.log(out.join("\n")); console.log(`\n${out.filter(x=>/^(PASS|FAIL)/.test(x)).length-failed}/${out.filter(x=>/^(PASS|FAIL)/.test(x)).length} 件成功 (${((Date.now()-T0)/1000).toFixed(0)} 秒)`);
 process.exit(failed?1:0);
})();
