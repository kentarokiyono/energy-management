"use strict";
/* ============ デモ映像 (待機中に流しっぱなしにする): ドキュメンタリー風 ============
 メニューの「デモ映像」か URL に ?demo を付けて開く。画面に触れる・キーを押すとメニューへ戻る。
 ・予選 (Day 0) から Adelaide のゴール (Day 5) までを 1 本の旅として時系列に。場面の間に黒地の章タイトル (英語)
 ・1 場面 ≒ 40 秒。その中でカットを切り替える (望遠・手持ち・空撮・車載・路面すれすれ・対向車線・スロー・日の出の早回し)
 ・画面: シネスコの黒帯、フィルム調 (色を少し褪せさせ、粒子と周辺減光)、24 コマ/秒、実データのテロップと日本語の字幕
 ・音: ドラムだけのビート (DemoBeat) と走行の環境音 (カメラが遠いと小さく)
 ・走行の記録・ドライバー成績・分析画面には残さない */
const Demo={
 on:false, i:-1, t:0, LEN:40, MAX_PR:2,   // 画面の細かさ: 画質の設定の上限まで (スマホは 1.25 まで)
 /* 30 コマ/秒に抑える (GPU の負担を下げる) */
 skip(t){ if(window.__noskip) return false; const F=1000/30;   // __noskip: 調査用 (?debug の切り替え)
  if(this._nt==null||Math.abs(t-this._nt)>250) this._nt=t;
  if(t<this._nt-2) return true; this._nt+=F; if(this._nt<t) this._nt=t+F*0.5; return false; },
 rateNow:1, dust:false, windK:1, dofV:undefined, clk:0,
 rate(){ return this.rateNow; },   // スロー: 走り・粒の時間をこの倍率で進める
 /* 場面: day = 何日目、h = 時刻、park = 止めたまま (ts 倍で早回し)、camp = 17 時で野営に入り ts 倍で日没・夜へ
    shots = カットの順、beat = ビートの強さ (0〜3)、wind = 草木の揺れの倍率、sub = 字幕 */
 SCENES:[
  {card:"open", len:7},
  {hv:true, day:0, place:"HIDDEN VALLEY", len:34, beat:2, sub:"前日、ダーウィン郊外のサーキットで予選。1 周のタイムで、スタートの順番が決まる。"},
  {day:1, place:"DARWIN",            km:1.3,    h:8.62,   beat:1, shots:["hand","low","tele","cockpit"], sub:"8 時 30 分、スタート。アデレードまで 3,027 km、使えるのは太陽の光だけ。"},
  {day:1, place:"TOP END",           km:262,    h:11.6,   beat:2, wind:1.8, shots:["grass","tele","drone","grass2"], sub:"サバンナを貫く一本道。草の揺れる向きが、そのまま車への向かい風・横風になる。"},
  {day:1, place:"KATHERINE",         km:345,    h:13.4,   beat:2, shots:["oncoming","cockpitRT","wheel","oncoming"], sub:"対向車線をロードトレインが過ぎる。全長 50 m を超える車の風圧に、軽い車体が揺さぶられる。"},
  {day:1, place:"DALY WATERS",       km:588,    h:16.99,  camp:true, ts:300, len:38, beat:0, shots:["campPull","campWide","campDrone"], sub:"17 時、その日の走行はここまで。道の外に出て野営し、日没まで車体を太陽に向けて充電する。"},
  {day:2, place:"DALY WATERS",       km:596,    h:6.0,    park:true, ts:95, len:30, beat:0, shots:["sunrise","sunDrone","sunrise2"], sub:"午前 6 時。夜明けとともに、車体の太陽電池が光を受けはじめる。"},
  {day:2, place:"BARKLY TABLELAND",  km:820,    h:9.3,    beat:3, shots:["slowdust","low","droneTop","slowdust2"], sub:"乾いた高原。路肩の赤い土が、通り過ぎる車ごとに舞い上がる。"},
  {day:2, place:"KARLU KARLU",       km:1087.9, h:16.1,   beat:2, tag:"DEVILS MARBLES", shots:["droneOrbit","tele","hand","droneRise"], sub:"丸い花崗岩が積み重なる聖地。西に傾いた日差しで、岩が赤く染まる。"},
  {day:3, place:"MACDONNELL RANGES", km:1478,   h:10.2,   beat:2, shots:["tele","drone","wheel","hand"], sub:"アリス・スプリングスの手前で、ルートは初めて山並みを越える。"},
  {day:3, place:"KULGERA",           km:1765,   h:15.2,   beat:3, shots:["cockpit","oncoming","low","tele"], sub:"北部準州で最後の集落。この先で南オーストラリア州に入る。"},
  {day:4, place:"COOBER PEDY",       km:2150,   h:12.8,   beat:2, shots:["tele","droneTop","grass","hand"], sub:"採掘の残土の山が続くオパールの町。真昼の太陽が高く照りつける。"},
  {day:4, place:"GLENDAMBO",         km:2400,   h:16.55,  beat:1, shots:["sunTele","hand","sunDrone"], sub:"4 日目の夕方。低い太陽では発電が細る。残りの電池と相談しながら距離を延ばす。"},
  {day:5, place:"PORT AUGUSTA",      km:2690,   h:10.0,   beat:2, shots:["drone","low","cockpit","tele"], sub:"大陸の南の海に出る。アデレードまで、残り 300 km あまり。"},
  {day:5, place:"ADELAIDE",          km:3012,   h:14.6,   beat:3, shots:["hand","low","droneRise"], sub:"ゴールのヴィクトリア・パークまで、あと 15 km。"},
  {card:"end", len:9}],
 wanted(){ return new URLSearchParams(location.search).has("demo"); },
 el(){ let e=document.getElementById("demo"); if(e) return e;
  e=document.createElement("div"); e.id="demo";
  e.innerHTML=`   <div class="dm-bar dm-top"></div><div class="dm-bar dm-bot"></div>
   <div class="dm-mark"><img src="assets/img/logo.svg" alt="" width="46"><span>BWSC 3D RACING SIMULATOR</span></div>
   <div class="dm-tel"><div class="t1"></div><div class="t2"></div><div class="t3"></div></div>
   <div class="dm-subt"></div>
   <div class="dm-card"><div class="c1"></div><div class="c2"></div><div class="c3"></div></div>
   <div class="dm-hint">画面に触れるとメニューへ戻ります</div>`;
  document.body.appendChild(e);
  return e; },
 /* 始める: 設定を一時的に変え、最初の場面へ */
 start(){ if(this.on) return; this.on=true; this.keep={mode:P.mode,testKind:P.testKind,event:P.event,crewProc:P.crewProc,raceStorm:P.raceStorm,orders:P.orders,tts:P.tts,realWeather:P.realWeather,fcErr:P.fcErr,rearHud:P.rearHud,ts:document.getElementById("time-scale").value,chap:(document.getElementById("chapter")||{}).value,scn:(document.getElementById("scenario")||{}).value};
  Object.assign(P,{mode:"race",event:false,crewProc:false,raceStorm:false,orders:false,tts:"off",realWeather:true,fcErr:"off",rearHud:false});   // 運転席のカットにバックビューを重ねない
  document.getElementById("time-scale").value="1"; const sc=document.getElementById("scenario"); if(sc) sc.value="";
  document.body.classList.add("demo-on"); this.el().classList.add("on"); this.i=-1; this.S=null;
  setTimeout(()=>{ this.t0=performance.now(); },0);
  addEventListener("pointerdown",this._tap=(ev)=>{ if(ev&&ev.target&&ev.target.closest&&ev.target.closest("#fdbg")) return; if(performance.now()-(this.t0||0)>800) this.stop(); },true);   // 調査用の窓 (?debug) を押しても止めない
  addEventListener("keydown",this._key=(ev)=>{ if(performance.now()-(this.t0||0)>800){ ev.preventDefault(); ev.stopPropagation(); this.stop(); } },true);
  if(typeof Standby!=="undefined"&&Standby.wake) Standby.wake.call(Standby);
  if(typeof Snd!=="undefined"&&Snd.ctx&&Snd.ctx.state==="suspended") Snd.ctx.resume().catch(()=>{});
  DemoBeat.start();
  this.next(); if(typeof Perf!=="undefined") Perf.apply(); },
 fmtH(h){ return `${String(Math.floor(h)).padStart(2,"0")}:${String(Math.floor(h%1*60+1e-6)).padStart(2,"0")}`; },
 len(S){ return S&&S.len||this.LEN; },
 /* 次の場面: 黒地の章タイトルを出し、その裏で走りを作り直す */
 next(){ this.i=(this.i+1)%this.SCENES.length; const S=this.SCENES[this.i];
  clearTimeout(this._c1); clearTimeout(this._c2); this.t=-1e9;
  this.card(S); DemoBeat.boom();   // 音楽は止めない (章の頭に低い一打だけ)
  if(S.card){ this._c2=setTimeout(()=>{ if(this.on) this.next(); },S.len*1000); return; }   // 文字だけの場面 (始まり・終わり)
  this._c1=setTimeout(()=>{ if(!this.on) return; DemoBeat.prefill(4); this.go(S);   // 作り直しの間 (重い処理で数百 ms 止まる) も音が途切れないよう、先に 4 秒分を予約
   this._c2=setTimeout(()=>{ if(!this.on) return; this.cardOff(); this.caption(S); DemoBeat.level(S.beat); },1900); },700); },
 go(S){ this.S=S; this.fail=0; this.t=0; this.sh=null; this.si=-1; this.seq=S.hv? null : this.plan(S); this.roll=0; this.rateNow=1; this.dust=false; this.windK=S.wind||1; this.dofV=undefined; this.pull=null; this.placed=false;
  if(S.hv){ // ヒドゥンバレー: 予選コースを自動で 1 周 (記録は残さない)
   P.mode="test"; P.testKind="circuit"; startGame(); modalPause=false; show("test-result",false);
   if(typeof HVRec!=="undefined") HVRec.cur=null;
   Test.v=14; View.cam=4; this.hv={i:-1}; return; }
  P.mode="race";
  const o=Engine.applyChapter; Engine.applyChapter=function(n){ const c=RP_CS.find(q=>q.n===n), k0=c.km; c.km=S.km+2; try{ o.call(this,n); } finally{ c.km=k0; Engine.applyChapter=o; }
   const s=this.st; s.hour=S.h; s.passedCP=new Set(RP_CS.filter(q=>q.km<S.km+1).map(q=>q.km)); s.dcDone=true; s.soc=Math.max(s.soc,0.7); };
  document.getElementById("chapter").value="1";
  startGame(); modalPause=false; const es=Engine.st; es.gridStartH=0; es.hour=S.h;
  if(S.park){ es.v=0; es.throttleSet=0; } else { es.v=S.camp? 11 : S.km<5?13:20; es.throttleSet=0.5; }
  if(typeof DrvRec!=="undefined") DrvRec.done=true;   // ドライバー成績に残さない
  View.cam=4; View.rp={i:-1,t:1e9}; },
 card(S){ const c=this.el().querySelector(".dm-card"), set=(a,b,d)=>{ c.querySelector(".c1").textContent=a; c.querySelector(".c2").textContent=b; c.querySelector(".c3").textContent=d; };
  this.cardOn=true; c.classList.add("on"); c.classList.toggle("end",S.card==="end"); this.el().querySelector(".dm-subt").classList.remove("show");
  if(S.card==="open") set("WAKAYAMA UNIV. SOLAR CAR TEAM","3,027 km","DARWIN  →  ADELAIDE");
  else if(S.card==="end") set("3,027 km","太陽の光だけで、オーストラリア大陸を縦断する。","BWSC 3D RACING SIMULATOR  ―  Wakayama Univ. Solar Car Team");
  else set(`DAY ${S.day}`,S.place,S.hv? "QUALIFYING  ·  HOT LAP" : `${this.fmtH(S.h)}  ·  ${Math.round(S.km).toLocaleString()} km${S.tag?"  ·  "+S.tag:""}`); },
 cardOff(){ this.cardOn=false; this.el().querySelector(".dm-card").classList.remove("on"); },
 caption(S){ const s=this.el().querySelector(".dm-subt"); s.classList.remove("show"); void s.offsetWidth; s.textContent=S.sub||""; if(S.sub) s.classList.add("show"); },
 /* 毎フレーム (main.js の loop から): 自動で運転し、カットと場面を進める。dtR はスローを掛けた後、raw は実際の経過 */
 frame(dtR,raw){ try{ this._frame(dtR,raw); }catch(e){ console.error(e); } if(this.on&&Engine.st) Engine.st.signal=0; },   // ウインカーは一切出さない (点滅・リレーの音と同時に画面がちらつく GPU がある)
 _frame(dtR,raw){ if(!this.on) return; raw=raw==null? dtR : raw; if(!(raw>=0)) raw=0; if(!Number.isFinite(this.clk)) this.clk=0; this.clk+=raw; this._raw=raw;
  { const g=typeof Post!=="undefined"&&!Post.want(); if(g!==this._cg){ this._cg=g; document.body.classList.toggle("dm-grade",g); } }   // 後処理のない画質: 色は CSS で軽く締める
  const es=Engine.st, S=this.S; if(!es||!S) return; this.t+=raw;
  if(Test.active) this.driveHV(dtR);
  else if(S.park||(S.camp&&es.camp)){ es.signal=0; es.throttleSet=0; es.brakePhys=1; Input.steer=0; if(S.park&&!this.placed) this.place(); this.faceSun(raw); }
  else if(S.camp) this.pullOff(dtR,raw);
  else this.driveRoad(dtR);
  if(!Test.active){ this.shotTick(raw);
   if(es.finished||es.crashed||es.rolledOver||(!S.park&&!S.camp&&(es.stopTimer>0||es.camp))) this.t=Math.max(this.t,this.len(S)); }
  if(this.fail>3) this.t=Math.max(this.t,this.len(S));   // 道から外れ続けたら次の場面へ
  if(this.t>=this.len(S)&&!this.cardOn){ this.t=-1e9; this.next(); }
  this.tel(es,S); this.mix(); },
 /* 時間の倍率: 止めて早回しの場面・野営中は場面の ts */
 ts(ts,es){ const S=this.S; if(S&&S.ts&&(S.park||(S.camp&&es.camp))) return S.ts; return ts; },
 /* テロップ: 記録映像のように、その場の実際の値 (時刻・位置・気温・日射・速さ・電池) */
 tel(es,S){ if((this._tt=(this._tt||0)+1)%6) return; const e=this.el(), q=(s)=>e.querySelector(s);
  if(Test.active){ q(".t1").textContent="DAY 0  ·  QUALIFYING"; q(".t2").textContent="HIDDEN VALLEY RACEWAY"; q(".t3").textContent=`${(Test.v*3.6).toFixed(0)} km/h`; return; }
  const km=es.km||0, la=typeof Geo!=="undefined"&&Geo.ok? Geo.lat(km) : null, lo=la!=null? Geo.lon(km) : null;
  q(".t1").textContent=`DAY ${S.day}  ·  ${this.fmtH(es.hour)}`;
  q(".t2").textContent=(la!=null? `${Math.abs(la).toFixed(2)}°S  ${lo.toFixed(2)}°E  ·  ` : "")+`${Math.round(km).toLocaleString()} km`;
  q(".t3").textContent=`${(es.Tamb||30).toFixed(0)}°C  ·  ${Math.max(0,es.lastGeff||0).toFixed(0)} W/m²  ·  ${Math.max(0,es.v*3.6).toFixed(0)} km/h  ·  SOC ${(es.soc*100).toFixed(0)}%`; },
 /* 環境音: カメラが車から遠いほど小さく。章タイトルの間はほぼ無音、スローは控えめ */
 mix(){ if(typeof Snd==="undefined"||!Snd.started||!Snd.master||Snd.muted) return; const V=View; let k=1;
  if(this.cardOn) k=0.06;
  else if(Test.active) k=0.7;
  else if(V.camera&&V.car){ const near=this.sh&&/cockpit|wheel/.test(this.sh.kind); k=(near? 1 : clamp(1.15-V.camera.position.distanceTo(V.car.position)/70,0.22,1))*(this.rateNow<0.7?0.45:1); }
  if(Number.isFinite(k)) Snd.master.gain.setTargetAtTime(0.55*k,Snd.ctx.currentTime,0.25); },
 /* ---- カット ---- */
 /* カットの並び: 場面ごとの決めカット (shots) と、ほかの撮り方を交互に。同じ系統 (望遠・空撮…) は続けない。場面の長さ ÷ 6 秒 + 1 本 */
 POOL:["tele","teleLow","low","grass","hand","wheel","tireMacro","drone","droneOrbit","droneTop","droneRise","flyover","oncoming","cockpit","frontTrack","sideTrack","chaseLow","craneUp","panelGlide","dutch","topSpin"],
 PARK:["panelGlide","tireMacro","topSpin","dutch","droneRise","campWide"],   // 止まっている車
 FAM:{tele:"t",teleLow:"t",sunTele:"t",low:"l",grass:"l",grass2:"l",slowdust2:"l",craneUp:"l",hand:"h",dutch:"h",slowdust:"h",chaseLow:"c",frontTrack:"c",sideTrack:"c",wheel:"w",tireMacro:"w",
  drone:"d",droneOrbit:"d",droneTop:"d",droneRise:"d",flyover:"d",topSpin:"d",sunDrone:"d",campDrone:"d",oncoming:"o",cockpit:"k",cockpitRT:"k",panelGlide:"p",sunrise:"s",sunrise2:"s",campWide:"s",campPull:"t"},
 plan(S){ const need=Math.ceil(this.len(S)/6)+1, a=(S.shots||[]).slice();
  const b=(S.park||S.camp? this.PARK : this.POOL).filter(k=>!a.includes(k)).sort(()=>Math.random()-0.5), seq=[];
  while(seq.length<need&&(a.length||b.length)){ const src=(seq.length%2===0&&a.length)||!b.length? a : b;
   let j=src.findIndex(k=>!seq.length||this.FAM[k]!==this.FAM[seq[seq.length-1]]); if(j<0) j=0; seq.push(src.splice(j,1)[0]); }
  return seq; },
 shotTick(raw){ const S=this.S, V=View; if(!S||!this.seq||!this.seq.length||!V.road||V.cx===undefined) return;
  let sh=this.sh;
  if(sh){ sh.t+=raw;
   const passed=sh.s0!=null&&V.s>sh.s0+(sh.after||1.5)*Math.max(Engine.st.v,3);
   if(sh.t>=sh.dur||(sh.endPass&&passed)||(sh.kind==="oncoming"&&sh.cs<V.s-45)) sh=null; }
  if(!sh){ this.si=(this.si+1)%this.seq.length; sh=this.sh=this.shot(V,this.seq[this.si]); this.envCut=true; }   // 映り込みの空はカットの変わり目でだけ作り直す (途中で作り直すと明るさが段になる・一瞬暗くなる GPU がある)
  if(sh.slowAt!=null){ const near=sh.s0-V.s<sh.slowAt; this.rateNow+=((near? sh.rate : 1)-this.rateNow)*clamp(raw*4,0,1); }   // 近づいたらスローへ
  else if(sh.rate<1) this.rateNow+=(sh.rate-this.rateNow)*clamp(raw*3,0,1);
  else this.rateNow=1;
  if(sh.kind==="oncoming") sh.cs-=sh.cv*raw; },
 shot(V,kind){ const es=Engine.st, vv=Math.max(es.v,1), s=V.s, B=V.road.builtS-30;
  const sh={kind,t:0,dur:9,rate:1,cut:true,n:Math.random()*100};
  const rp=(ss)=>V.roadPoint(clamp(ss,0,B)), at=(ss,off,dy)=>{ const q=typeof Scenery!=="undefined"? Scenery.at(V,clamp(ss,0,B),off) : rp(ss); const p=rp(ss);
   if(q.y==null) return new THREE.Vector3(p.x+Math.cos(p.h)*off,p.y+dy,p.z+Math.sin(p.h)*off); return new THREE.Vector3(q.x,q.y+dy,q.z); };
  const left=(ss)=>-((rp(ss).L)||5);
  /* 道ばたの固定カメラ: 車が来る道すじ (少し手前〜目の前) との間に建物・柱・木があれば、前後にずらす・道へ寄せる */
  const los=(p,ss)=>{ const span=Math.min(Math.max(ss-s,90),420); let bad=0;   // 車が見え始める所から目の前までの視線のうち、遮られる本数
   for(let k=0;k>=-span;k-=15){ const q=rp(ss+k), tx=q.x+Math.cos(q.h)*-2.4, tz=q.z+Math.sin(q.h)*-2.4, d=Math.hypot(tx-p.x,tz-p.z), n=Math.ceil(d);
    for(let i=1;i<n-2;i++){ const t=i/n; if(!this.clearAt(p.x+(tx-p.x)*t,p.z+(tz-p.z)*t,0.6)){ bad+= k>-60? 3 : 1; break; } } }   // 目の前の区間ほど重く
   return bad; };
  let losBad=0; const put=(ss,off,dy)=>{ const L0=left(ss), o0=off-L0; let best=null, bs=1e9;   // o0: 道の端からの距離 (負 = 外)
   for(const o of [o0,o0*0.6,o0*0.35,-1.2]) for(const ds of [0,8,-8,16,-16,24,-24,34,-34]){ const q=at(ss+ds,left(ss+ds)+o,dy); if(!this.clearAt(q.x,q.z,0.8)) continue;
    const b=los(q,ss+ds); if(b<bs){ bs=b; best=q; } if(b===0) return q; }
   losBad=bs; return best||at(ss,off,dy); };
  this.dust=false; V.cam=4; if(V.rearMon) V.rearMon.visible=!/cockpit/.test(kind);   // 運転席のカット: バックビューの画面を消す (前が見えるように)
  const wh=(V.car.userData.wheels||[]); sh.sd=Math.random()<0.5?-1:1;
  switch(kind){
   case "tele": { const ss=Math.min(s+clamp(vv*13,180,420),B); sh.s0=ss; sh.p=put(ss,left(ss)-15,2.6); sh.dur=9; sh.endPass=true; sh.after=0.5; break; }
   case "low": { const ss=Math.min(s+clamp(vv*3,45,90),B); sh.s0=ss; sh.p=put(ss,left(ss)-0.6,0.22); sh.dur=7; sh.endPass=true; sh.after=1.2; break; }
   case "grass": case "grass2": { const ss=Math.min(s+clamp(vv*3.6,60,110),B); sh.s0=ss; sh.p=put(ss,left(ss)-(kind==="grass"?4.5:9),0.45); sh.dur=8; sh.endPass=true; sh.after=1.6; sh.pull=2.2; break; }
   case "hand": sh.dur=7; sh.back=8+Math.random()*4; sh.side=1.4+Math.random(); sh.up=1.6; sh.pull=0.6; break;
   case "wheel": sh.dur=5; break;
   case "drone": sh.dur=7; sh.a0=Math.random()*6.28; sh.R=30; sh.H=18; sh.w=0.08; break;
   case "droneOrbit": sh.dur=9; sh.a0=Math.random()*6.28; sh.R=46; sh.H=26; sh.w=0.12; break;
   case "droneTop": sh.dur=6; break;
   case "droneRise": sh.dur=9; break;
   case "oncoming": sh.dur=10; sh.cs=Math.min(s+clamp(vv*5,130,220),B); sh.cv=21; break;
   case "cockpit": case "cockpitRT": sh.dur=7; V.cam=2;
    if(kind==="cockpitRT"&&V.mkRoadTrain){ const t=V.mkRoadTrain(); V.scene.add(t); V.roadTrains.push({mesh:t,sVis:V.s+330,warned:true,ev:true}); }   // 対向のロードトレイン (風圧で揺れる)
    break;
   case "slowdust": sh.dur=9; sh.rate=0.33; this.dust=true; break;
   case "slowdust2": { const ss=Math.min(s+clamp(vv*3,50,90),B); sh.s0=ss; sh.p=put(ss,left(ss)-1.2,0.3); sh.dur=11; sh.endPass=true; sh.after=2.5; sh.rate=0.3; sh.slowAt=25; this.dust=true; break; }
   case "sunrise": case "sunrise2": sh.dur=10; break;
   case "sunTele": { const ss=Math.min(s+clamp(vv*11,160,360),B); sh.s0=ss; sh.p=put(ss,left(ss)-13,1.4); sh.dur=9; sh.endPass=true; sh.after=0.6; break; }
   case "sunDrone": sh.dur=9; sh.a0=0; break;
   case "campWide": sh.dur=10; break;
   case "campPull": sh.dur=13; break;   // 道の外の野営地から、寄ってきて止まる車を
   case "campDrone": sh.dur=11; break;
   case "teleLow": { const ss=Math.min(s+clamp(vv*10,160,330),B); sh.s0=ss; sh.p=put(ss,left(ss)-9,0.35); sh.dur=8; sh.endPass=true; sh.after=0.5; break; }   // 地面すれすれの望遠 (陽炎の向こうから)
   case "tireMacro": sh.dur=5; sh.wi=wh.length? Math.floor(Math.random()*wh.length) : -1; break;   // タイヤの寄り
   case "flyover": sh.dur=5; break;   // 正面から来て頭上を越える空撮
   case "frontTrack": sh.dur=7; sh.d=10+Math.random()*4; break;   // 前を走る撮影車から振り返る
   case "sideTrack": sh.dur=7; break;   // 対向車線を並走して真横から
   case "chaseLow": sh.dur=6; break;   // 低く後ろを追う小型ドローン
   case "craneUp": { const ss=Math.min(s+clamp(vv*2.6,45,80),B); sh.s0=ss; sh.p=put(ss,left(ss)-6,0); sh.dur=8; sh.endPass=true; sh.after=2.2; break; }   // 道ばたのクレーンが上がる
   case "panelGlide": { sh.dur=6; const bb=new THREE.Box3().setFromObject(V.car); sh.top=Number.isFinite(bb.max.y)? bb.max.y-V.car.position.y : 1.1; break; }   // 太陽電池の面すれすれ
   case "dutch": sh.dur=6; break;   // 傾けた低い位置から
   case "topSpin": sh.dur=7; break;   // 真上から回りながら上がる
  }
  if(losBad>=3&&/^(tele|sunTele|teleLow|grass2?)$/.test(kind)) return this.shot(V,kind==="grass"?"chaseLow":"frontTrack");   // 街路樹・柱の列越しになる望遠は撮らない
  return sh; },
 /* カメラの位置 (view.js の中継視点から呼ぶ)。null なら従来の中継カメラ */
 cam(V,dtR,vv,hCar){ try{ return this._cam(V,dtR,vv,hCar); }catch(e){ console.error(e); this.dofV=undefined; this.roll=0; return null; } },   // 失敗しても走りの描画は止めない
 _cam(V,dtR,vv,hCar){ const sh=this.sh, wh=V.car.userData.wheels||[]; this.roll=0; if(!sh||!this.S||!this.seq||V.cam!==4){ this.dofV=undefined; return null; }
  const car=V.car.position, f=new THREE.Vector3(Math.sin(hCar),0,-Math.cos(hCar)), r=new THREE.Vector3(Math.cos(hCar),0,Math.sin(hCar)); let look=car.clone(); look.y+=0.5;
  const T=sh.t, ease=(x)=>x*x*(3-2*x), sun=V.sun? V.sun.position.clone().sub(car) : new THREE.Vector3(1,0.2,0), sH=new THREE.Vector3(sun.x,0,sun.z).normalize();
  let pos, fov=40, dof=null;
  const fixedFov=(p,k)=>{ const d=p.distanceTo(car); fov=clamp(2*Math.atan(k/Math.max(d,2))*180/Math.PI,2.2,55); return d; };
  switch(sh.kind){
   case "tele": { pos=sh.p.clone(); const d=fixedFov(pos,3.2); dof={focus:d,k:0.35}; break; }
   case "low": { pos=sh.p.clone(); const d=fixedFov(pos,4.0); fov=Math.max(fov,14); dof={focus:d,k:0.6}; break; }
   case "grass": case "grass2": { pos=sh.p.clone(); const d=fixedFov(pos,4.5); fov=Math.max(fov,9); const k=clamp((T-sh.pull)/1.3,0,1); dof={focus:lerp(2.2,d,ease(k)),k:1.4}; break; }   // ピント送り: 手前の草 → 車
   case "slowdust2": { pos=sh.p.clone(); const d=fixedFov(pos,3.6); fov=Math.max(fov,16); dof={focus:d,k:0.7}; break; }
   case "hand": { pos=car.clone().addScaledVector(f,-sh.back).addScaledVector(r,sh.side); pos.y+=sh.up; fov=30; const d=pos.distanceTo(car), k=clamp((T-sh.pull)/1.2,0,1); dof={focus:lerp(1.4,d,ease(k)),k:1}; break; }
   case "wheel": { pos=car.clone().addScaledVector(r,sh.sd*1.25).addScaledVector(f,-2.6); pos.y+=0.32; look.copy(car).addScaledVector(f,6); look.y=car.y+0.35; fov=60; break; }
   case "slowdust": { pos=car.clone().addScaledVector(r,-1.9).addScaledVector(f,-3.6); pos.y+=0.3; look.copy(car).addScaledVector(f,1.2); look.y=car.y+0.35; fov=44; dof={focus:pos.distanceTo(car),k:0.8}; break; }
   case "drone": case "droneOrbit": { const a=sh.a0+T*sh.w; pos=car.clone().addScaledVector(f,-sh.R*Math.cos(a)).addScaledVector(r,sh.R*Math.sin(a)); pos.y+=sh.H+T*0.4; fov=34; break; }
   case "droneTop": { pos=car.clone().addScaledVector(f,-6); pos.y+=48+T*1.5; look.copy(car).addScaledVector(f,5); fov=36; break; }
   case "droneRise": { const k=ease(clamp(T/sh.dur,0,1)); pos=car.clone().addScaledVector(f,-(6+38*k)).addScaledVector(r,3+8*k); pos.y+=2.4+58*k; look.addScaledVector(f,30*k); fov=lerp(48,40,k); break; }
   case "oncoming": { const q=V.roadPoint(clamp(sh.cs,0,V.road.builtS-1)), qf=V.roadPoint(clamp(sh.cs-45,0,V.road.builtS-1)), lat=Math.min(2.2,(q.R||5)-1.3);
    pos=new THREE.Vector3(q.x+Math.cos(q.h)*lat,q.y+1.25,q.z+Math.sin(q.h)*lat); look=new THREE.Vector3(qf.x-Math.cos(qf.h)*1.2,qf.y+1.0,qf.z-Math.sin(qf.h)*1.2); fov=50; break; }   // 対向車線を走る車から前を撮る
   case "sunrise": { pos=car.clone().addScaledVector(sH,-20).addScaledVector(new THREE.Vector3(-sH.z,0,sH.x),5); pos.y+=1.3; look=car.clone().addScaledVector(sH,30); look.y+=1.8+T*0.12; fov=48; dof={focus:pos.distanceTo(car),k:0.5}; break; }   // 車ごしに日の出
   case "sunrise2": { pos=car.clone().addScaledVector(sH,-7).addScaledVector(new THREE.Vector3(-sH.z,0,sH.x),-2.5); pos.y+=0.5; look=car.clone(); look.y+=0.6; fov=36; dof={focus:pos.distanceTo(car),k:1}; break; }   // 朝日を受ける車体の寄り
   case "sunTele": { pos=sh.p.clone(); const d=fixedFov(pos,2.6); dof={focus:d,k:0.4}; break; }   // 夕方の低い望遠
   case "sunDrone": case "campDrone": { const a=T*0.06, R=sh.kind==="campDrone"?26:34; pos=car.clone().addScaledVector(sH,-R*Math.cos(a)).addScaledVector(new THREE.Vector3(-sH.z,0,sH.x),R*Math.sin(a)); pos.y+=(sh.kind==="campDrone"?12:8)+T*0.9; fov=40; break; }
   case "campPull": { if(!sh.p){ const P0=this.pull||{s:V.s+70,lat:-12}; let ds=16, dl=-7; for(const [a,b] of [[18,3.5],[22,3],[15,4],[26,3.5],[18,-7],[24,-6]]){ const [x,z]=this.xz(P0.s+a,P0.lat+b); if(this.clearAt(x,z,2.5)){ ds=a; dl=b; break; } }   // 目の前に木・柱が来ない場所
    const [x,z]=this.xz(P0.s+ds,P0.lat+dl), q=typeof Scenery!=="undefined"? Scenery.at(V,P0.s+ds,P0.lat+dl) : null; sh.p=new THREE.Vector3(x,(q&&q.y!=null? q.y : V.roadPoint(P0.s).y)+1.5,z); }
    pos=sh.p.clone(); const d=pos.distanceTo(car); fov=clamp(2*Math.atan(4.2/Math.max(d,2))*180/Math.PI,16,50); dof={focus:d,k:0.6}; break; }
   case "campWide": { if(!sh.p){ sh.p=car.clone().addScaledVector(r,-14).addScaledVector(f,12); sh.p.y+=3.2; } pos=sh.p.clone(); fov=44; break; }
   case "teleLow": { pos=sh.p.clone(); const d=fixedFov(pos,2.4); dof={focus:d,k:0.5}; break; }
   case "tireMacro": { const w=sh.wi>=0&&wh[sh.wi]; const wp=w? w.g.getWorldPosition(new THREE.Vector3()) : car.clone().addScaledVector(r,sh.sd*0.7).addScaledVector(f,-1.3);
    const sd=w? (Math.sign(w.g.position.x)||sh.sd) : sh.sd; pos=wp.clone().addScaledVector(r,sd*0.62).addScaledVector(f,0.95); pos.y=wp.y-0.02; look=wp.clone(); fov=50; dof={focus:pos.distanceTo(wp),k:1.8}; break; }
   case "flyover": { const k=T/sh.dur; pos=car.clone().addScaledVector(f,26-36*k).addScaledVector(r,-1.6); pos.y+=5.5-1.5*Math.sin(k*Math.PI); look.y=car.y+0.3; fov=58; break; }
   case "frontTrack": { pos=car.clone().addScaledVector(f,sh.d).addScaledVector(r,sh.sd*1.2); pos.y+=1.3; fov=30; dof={focus:pos.distanceTo(car),k:0.8}; break; }
   case "sideTrack": { pos=car.clone().addScaledVector(r,4.6).addScaledVector(f,0.4+Math.sin(T*0.35)*1.6); pos.y+=0.95; fov=34; dof={focus:pos.distanceTo(car),k:0.9}; break; }
   case "chaseLow": { pos=car.clone().addScaledVector(f,-4.8).addScaledVector(r,Math.sin(T*0.6)*0.8); pos.y+=0.55; look.copy(car).addScaledVector(f,8); look.y=car.y+0.4; fov=72; break; }
   case "craneUp": { pos=sh.p.clone(); pos.y+=1+11*ease(clamp(T/sh.dur,0,1)); const d=pos.distanceTo(car); fov=clamp(2*Math.atan(5/Math.max(d,2))*180/Math.PI,14,55); dof={focus:d,k:0.6}; break; }
   case "panelGlide": { const top=car.y+sh.top; pos=car.clone().addScaledVector(f,-2.4+T*0.6).addScaledVector(r,0.45); pos.y=top+0.2; look.copy(car).addScaledVector(f,0.8+T*0.6).addScaledVector(r,-0.3); look.y=top-0.05; fov=60; dof={focus:2.4,k:1.2}; break; }
   case "dutch": { pos=car.clone().addScaledVector(r,-3.0).addScaledVector(f,2.6+T*0.15); pos.y+=0.35; look.copy(car).addScaledVector(f,-0.5); look.y=car.y+0.55; fov=40; this.roll=0.16*sh.sd; dof={focus:pos.distanceTo(car),k:1}; break; }
   case "topSpin": { pos=car.clone().addScaledVector(f,-0.6); pos.y+=22+T*1.4; look.copy(car); fov=38; this.roll=T*0.09*sh.sd; break; }
   default: this.dofV=undefined; return null;
  }
  if(sh.cut){ sh.cut=false; V.camera.fov=fov; V.camera.updateProjectionMatrix(); }   // カットの切り替えは画角もすぐに
  this.dofV=dof; return {pos,look,fov}; },
 /* 揺れ: 手持ち (ゆっくり大きく)・車載 (細かく速く、速さで強く)・空撮 (ふわっと)。view.js でカメラの位置が決まった直後に呼ぶ */
 shake(pos,look,V){ try{ this._shake(pos,look,V); }catch(e){ console.error(e); } },
 _shake(pos,look,V){ const sh=this.sh; if(!sh||!pos||!look) return; const t=this.clk, n=sh.n, d=pos.distanceTo(look);
  const N=(a,b,c)=>Math.sin(t*a+n)*0.5+Math.sin(t*b+n*1.7)*0.3+Math.sin(t*c+n*2.3)*0.2;
  let pa=0, la=0, fa=1;
  switch(sh.kind){
   case "hand": case "slowdust": pa=0.04; la=0.009; fa=1; break;
   case "grass": case "grass2": case "low": case "slowdust2": pa=0.008; la=0.004; fa=0.8; break;
   case "tele": case "sunTele": case "campPull": pa=0; la=0.0012; fa=0.7; break;   // 望遠の三脚: わずかな揺らぎ
   case "cockpit": case "cockpitRT": { const v=Math.max(Engine.st.v,0); pa=0.004+0.012*clamp(v/25,0,1.3); la=0.004+0.006*clamp(v/25,0,1.3); fa=9; break; }
   case "oncoming": pa=0.012; la=0.004; fa=5; break;
   case "wheel": case "tireMacro": pa=0.006; la=0.003; fa=8; break;
   case "frontTrack": case "sideTrack": pa=0.01; la=0.003; fa=4; break;   // 撮影車の揺れ
   case "dutch": pa=0.03; la=0.007; fa=1.2; break;
   case "chaseLow": case "flyover": pa=0.05; la=0.003; fa=1.5; break;
   case "craneUp": pa=0.01; la=0.001; fa=0.6; break;
   case "panelGlide": pa=0.008; la=0.002; fa=1; break;
   case "drone": case "droneOrbit": case "droneTop": case "droneRise": case "sunDrone": case "campDrone": case "topSpin": pa=0.12; la=0.002; fa=0.25; break;
   default: return;
  }
  pos.x+=N(1.3*fa,2.9*fa,6.1*fa)*pa; pos.y+=N(1.7*fa,3.7*fa,7.3*fa)*pa*0.8; pos.z+=N(1.1*fa,2.3*fa,5.3*fa)*pa;
  look.x+=N(0.9*fa,2.1*fa,4.7*fa)*la*d; look.y+=N(1.2*fa,2.6*fa,5.9*fa)*la*d*0.7; look.z+=N(0.7*fa,1.9*fa,4.3*fa)*la*d; },
 /* 速さの制御: 目標の速さに近づける (アクセル・ブレーキ) */
 speed(es,v,want){ const e=want-v; if(e<-1.2){ es.throttleSet=0; es.brakePhys=clamp(-e/5,0.15,1); } else { es.brakePhys=0; es.throttleSet=clamp(0.25+e*0.18,0,1); } },
 /* 舵: 先の点を狙う (追従)。曲がる強さ = 2 sin(向きのずれ) / 先までの距離。それを出すのに要る舵を、その速さでの最大の曲がり方から逆に求める */
 steerTo(x,z,h,tx,tz,v,yawFull){ const dx=tx-x, dz=tz-z, L=Math.hypot(dx,dz)||1, a=Math.atan2(Math.sin(Math.atan2(dx,-dz)-h),Math.cos(Math.atan2(dx,-dz)-h));
  const yaw=v*2*Math.sin(a)/L; return clamp(yaw/Math.max(yawFull,1e-3),-1,1); },
 /* ---- 野営: 道の外に出て止まり、傾けた太陽電池 (車の右側へ傾く) を太陽へ向ける。夕方は西、朝は東なので車の向きは逆になる ---- */
 clearAt(x,z,r){ if(typeof Collide==="undefined") return true; const C=Collide, CS=C.CS;
  for(let i=Math.floor((x-r)/CS);i<=Math.floor((x+r)/CS);i++) for(let j=Math.floor((z-r)/CS);j<=Math.floor((z+r)/CS);j++){ const a=C.grid.get(C.key(i,j)); if(!a) continue;
   for(const it of a) if(it.w===C.world&&!it.soft&&C.contact(x,z,r,it)) return false; }
  return true; },
 offLat(ss){ return -((View.roadPoint(ss).L)||5)-7; },   // 止める位置: 道の左の端から 7 m 外
 xz(ss,lat){ const q=View.roadPoint(clamp(ss,0,View.road.builtS-1)); return [q.x+Math.cos(q.h)*lat,q.z+Math.sin(q.h)*lat]; },
 /* 止める場所を探す: 止める位置のまわり 4 m と、そこまで寄せる道すじに障害物 (木・柵・標識) がないこと */
 spot(s0,s1,from){ const V=View, B=V.road.builtS-40;
  for(let ss=s0;ss<=Math.min(s1,B);ss+=5){ const lt=this.offLat(ss), [x,z]=this.xz(ss,lt); if(!this.clearAt(x,z,4)) continue;
   let ok=true; if(from!=null) for(let q=ss-50;q<ss&&ok;q+=3){ const k=clamp((q-(ss-50))/38,0,1), l=lerp(from,lt,k*k*(3-2*k)), [a,b]=this.xz(q,l); if(Math.abs(l)>(V.roadPoint(q).L||5)-0.5&&!this.clearAt(a,b,1.8)) ok=false; }
   if(ok) return {s:ss,lat:lt}; }
  return null; },
 pullOff(dtR,raw){ const es=Engine.st, V=View; if(!V.road||V.cx===undefined) return;
  if(!this.pull){ this.pull=this.spot(V.s+65,V.s+260,V.lateral)||{s:V.s+70,lat:this.offLat(V.s+70)}; this.pull.t=0; }
  const P0=this.pull; P0.t+=raw; if(es.hour>16.998) es.hour=16.998;   // 寄せ終わるまで 17 時の野営を待つ
  const v=Math.max(es.v,1), look=clamp(v*1.6,7,18), sa=P0.s-50, ss=Math.min(V.s+look,P0.s+20), k=clamp((ss-sa)/38,0,1), lat=lerp(-2.4,P0.lat,k*k*(3-2*k)), [tx,tz]=this.xz(ss,lat);
  const yawFull=(typeof steerFullAccel==="function"? steerFullAccel(v) : v*clamp(6.5/Math.max(v,4),0.12,1))/v;
  Input.steer=this.steerTo(V.cx,V.cz,V.ch,tx,tz,v,yawFull);
  const d=P0.s-V.s; this.speed(es,es.v,d<0.5? 0 : Math.min(11,Math.sqrt(2*1.1*d),this.follow(dtR)));
  if(d<0.5) es.throttleSet=0;
  if((es.v<0.15&&d<4)||P0.t>18) es.hour=17;   // 止まったら野営へ (17 時)
 },
 /* 朝の場面: 前の晩の野営地 (道の外) に、太陽へ向けて置いておく */
 place(){ const V=View; if(!V.road||V.cx===undefined||!V.sun) return; this.placed=true;
  const sp=this.spot(V.s,V.s+120,null)||{s:V.s+10,lat:this.offLat(V.s+10)}, [x,z]=this.xz(sp.s,sp.lat);
  V.cx=x; V.cz=z; V.lateral=sp.lat; V.ch=this.sunH(); },
 sunH(){ const V=View, d=V.sun.position.clone().sub(V.car.position); return Math.atan2(d.z,d.x); },   // 車の右 (cos h, sin h) を太陽の方角へ
 faceSun(raw){ const V=View; if(!V.sun||!V.car||V.ch===undefined) return; const dh=Math.atan2(Math.sin(this.sunH()-V.ch),Math.cos(this.sunH()-V.ch));
  V.ch+= this.S&&this.S.park&&this.t<1.5? dh : clamp(dh,-0.3*raw,0.3*raw); },   // 朝はもう向けてある   // ゆっくり押して向きを変える
 /* 前の車について行く: 同じ車線で前にいる車両 (他チーム・誘導車・一般車・動物) との間をあけ、近づいたら合わせて減速 */
 follow(dtR){ const V=View, es=Engine.st; if(typeof V.dynColliders!=="function") return 99;
  const fx=Math.sin(V.ch), fz=-Math.cos(V.ch), rx=Math.cos(V.ch), rz=Math.sin(V.ch); let gap=1e9;
  for(const o of V.dynColliders(es)){ const dx=o.x-V.cx, dz=o.z-V.cz, d=dx*fx+dz*fz, l=dx*rx+dz*rz; if(d<=0||d>260||Math.abs(l)>2.6) continue;
   gap=Math.min(gap,d-(o.L||5)/2-2.4); }
  if(gap>=1e8){ this._gap=null; return 99; }
  const vr= this._gap!=null&&dtR>0? (this._gap-gap)/dtR : 0; this._gap=gap;   // 近づく速さ
  const vo=Math.max(0,es.v-clamp(vr,-15,40));   // 前の車の速さ (推定)
  return Math.max(0,Math.min(vo+0.45*(gap-20), vo+Math.sqrt(2*3*Math.max(0,gap-8)))); },
 driveRoad(dtR){ const es=Engine.st, V=View, v=Math.max(es.v,1); if(!V.road||V.cx===undefined) return;
  const look=clamp(v*1.1,7,30), p=V.roadPoint(Math.min(V.s+look,V.road.builtS-1)), lat=-2.4, tx=p.x+Math.cos(p.h)*lat, tz=p.z+Math.sin(p.h)*lat;
  const yawFull=(typeof steerFullAccel==="function"? steerFullAccel(v) : v*clamp(6.5/Math.max(v,4),0.12,1))/v;
  Input.steer=this.steerTo(V.cx,V.cz,V.ch,tx,tz,v,yawFull);
  // 先の曲がり具合を見て減速 (横 2.6 m/s² まで)。制限速度より少し下
  let kmax=0; const h0=V.roadPoint(V.s).h; for(let d=10;d<=Math.max(60,v*7);d+=10){ const q=V.roadPoint(Math.min(V.s+d,V.road.builtS-1)), dh=Math.abs(Math.atan2(Math.sin(q.h-h0),Math.cos(q.h-h0))); kmax=Math.max(kmax,dh/d); }
  const lim=typeof speedLimitAt==="function"? Math.min(speedLimitAt(es.km),speedLimitAt(es.km+0.3)) : 100;
  es.signal=0;   // ウインカーは出さない (リレーの音が続くため)
  this.speed(es,es.v,Math.min((Math.min(82,lim-4))/3.6, Math.sqrt(2.6/Math.max(kmax,1e-4)), this.follow(dtR)));
  if(Math.abs(V.lateral-lat)>4) this.fail+=dtR; else this.fail=Math.max(0,this.fail-dtR); },
 driveHV(dtR){ const T=HV.track(), es=Engine.st, t=Test, v=Math.max(t.v,1), n=T.n, i0=t.lastIdx;
  let j=i0, d=0; const look=clamp(v*0.9,8,26); while(d<look){ const a=T.pts[j], b=T.pts[(j+1)%n]; d+=Math.hypot(b.x-a.x,b.z-a.z); j=(j+1)%n; }
  const yawFull=steerFullAccel(v)/v;
  Input.steer=this.steerTo(t.x,t.z,t.heading,T.pts[j].x,T.pts[j].z,v,yawFull);
  let kmax=0; d=0; for(let k=i0;d<Math.max(50,v*6);k=(k+1)%n){ const a=T.pts[k], b=T.pts[(k+1)%n]; d+=Math.hypot(b.x-a.x,b.z-a.z); kmax=Math.max(kmax,Math.abs(T.curv[k])); }
  es.gear="D"; this.speed(es,t.v,Math.min(105/3.6,Math.sqrt(4.5/Math.max(kmax,1e-4)))); },
 /* ヒドゥンバレーの中継カメラ: コースの外側の固定カメラが車を追い、通り過ぎたら次へ。合間に空からの追走 */
 hvCam(t,dtR){ const T=HV.track(), n=T.n, R=this.hv||(this.hv={i:-1}), car=new THREE.Vector3(t.x,t.car.position.y,t.z); R.t=(R.t||0)+dtR;
  const ahead=(k)=>{ let j=t.lastIdx, d=0; while(d<k){ const a=T.pts[j], b=T.pts[(j+1)%n]; d+=Math.hypot(b.x-a.x,b.z-a.z); j=(j+1)%n; } return j; };
  const passed=R.j!=null&&((t.lastIdx-R.j+n)%n)<n/2&&((t.lastIdx-R.j+n)%n)>Math.max(8,t.v*1.2);
  if(R.i<0||passed||R.t>(R.kind==="heli"?7:13)){ R.i++; R.t=0; R.kind= R.i%3===2? "heli" : "side";
   if(R.kind==="side"){ R.j=ahead(clamp(t.v*4,40,110)); const p=T.pts[R.j], r=T.right[R.j], sd=(T.curv[R.j]>0?-1:1), off=(T.hw[R.j]||6)+8; R.p=new THREE.Vector3(p.x+r[0]*off*sd,p.y+(R.i%2?3.6:6.5),p.z+r[1]*off*sd);   /* コースの壁・フェンスより高く */ } else R.j=null; }
  const look=car.clone(); look.y+=0.45;
  if(R.kind==="side"){ const dd=R.p.distanceTo(car); return {pos:R.p.clone(),look,fov:clamp(2*Math.atan(4.2/Math.max(dd,3))*180/Math.PI,8,50),focus:dd,k:0.4}; }
  const f=new THREE.Vector3(Math.sin(t.heading),0,-Math.cos(t.heading)), rr=new THREE.Vector3(Math.cos(t.heading),0,Math.sin(t.heading)), a=R.t*0.15;
  const p=car.clone().addScaledVector(f,-24*Math.cos(a)).addScaledVector(rr,24*Math.sin(a)+5); p.y+=15; return {pos:p,look,fov:32,focus:p.distanceTo(car),k:1}; },
 stop(){ if(!this.on) return; this.on=false; removeEventListener("pointerdown",this._tap,true); removeEventListener("keydown",this._key,true);
  clearTimeout(this._c1); clearTimeout(this._c2); this.cardOff(); this.S=null; this.sh=null; this.rateNow=1; this.dust=false; this.windK=1; this.dofV=undefined; this._nt=null;
  DemoBeat.stop(); this.roll=0; if(View.rearMon) View.rearMon.visible=true; if(typeof Snd!=="undefined"&&Snd.started&&Snd.master) Snd.master.gain.setTargetAtTime(0.55,Snd.ctx.currentTime,0.2);
  document.body.classList.remove("demo-on","dm-grade"); this._cg=undefined; this.el().classList.remove("on");
  const k=this.keep||{}; Object.assign(P,{mode:k.mode,testKind:k.testKind,event:k.event,crewProc:k.crewProc,raceStorm:k.raceStorm,orders:k.orders,tts:k.tts,realWeather:k.realWeather,fcErr:k.fcErr,rearHud:k.rearHud});
  document.getElementById("time-scale").value=k.ts||"60"; if(k.chap!=null) document.getElementById("chapter").value=k.chap; const sc=document.getElementById("scenario"); if(sc&&k.scn!=null) sc.value=k.scn;
  if(typeof RunLog!=="undefined") RunLog.rows=[];   // 分析画面に「今回の走行」として出さない
  if(typeof Standby!=="undefined"&&Standby.lock){ Standby.lock.release().catch(()=>{}); Standby.lock=null; }
  quitToMenu(); if(typeof Entry!=="undefined") Entry.pick(Entry.ent,false); if(typeof Perf!=="undefined") Perf.apply();
  if(/[?&]demo\b/.test(location.search)) try{ history.replaceState(null,"",location.pathname+location.search.replace(/[?&]demo(=[^&]*)?/,"").replace(/^&/,"?")+location.hash); }catch(x){} },
};

/* ============ デモ映像のビート: ドラムだけ (キック・スネア・リム・ハイハット・シェイカー・タム)。旋律や和音は入れない ============
 音は Web Audio でその場で作る (録音の素材なし)。16 分の刻みで少し跳ねる。強さ 0〜3 は場面ごと、-1 は章タイトルの間 (鼓動だけ)。
 スローのカットでは半分の速さのノリに */
const DemoBeat={
 bpm:94, lv:-1, on:false,
 init(){ if(this.c) return true;
  try{ this.c=(typeof Snd!=="undefined"&&Snd.ctx)||new (window.AudioContext||window.webkitAudioContext)(); }catch(e){ return false; }
  const x=this.c; this.out=x.createGain(); this.out.gain.value=0;
  const comp=x.createDynamicsCompressor(); comp.threshold.value=-16; comp.ratio.value=4; comp.attack.value=0.004; comp.release.value=0.15; this.out.connect(comp); comp.connect(x.destination);
  this.bus=x.createGain(); this.bus.connect(this.out);
  this.sbus=x.createGain(); this.sbus.connect(this.out);   // ストリングス (響きを多めに)
  const rv=x.createConvolver(), n=Math.floor(x.sampleRate*1.2), ir=x.createBuffer(2,n,x.sampleRate);   // 小さな部屋の響き
  for(let ch=0;ch<2;ch++){ const d=ir.getChannelData(ch); for(let i=0;i<n;i++) d[i]=(Math.random()*2-1)*Math.pow(1-i/n,3.2); }
  rv.buffer=ir; const rg=x.createGain(); rg.gain.value=0.16; this.bus.connect(rv); rv.connect(rg); rg.connect(this.out);
  const sg=x.createGain(); sg.gain.value=2.2; this.sbus.connect(sg); sg.connect(rv);
  const b=x.createBuffer(1,x.sampleRate,x.sampleRate), d=b.getChannelData(0); for(let i=0;i<d.length;i++) d[i]=Math.random()*2-1; this.nz=b;
  return true; },
 start(){ if(!this.init()) return; const x=this.c; if(x.state==="suspended") x.resume().catch(()=>{});
  this.on=true; this.step=0; this.bar=0; this.lv=0; this.lvNext=null; this.ahead=0.15; this.nt=x.currentTime+0.15; this.out.gain.cancelScheduledValues(x.currentTime); this.out.gain.setTargetAtTime(0.5,x.currentTime,0.4);
  clearInterval(this.iv); this.iv=setInterval(()=>this.sched(),25); },
 stop(){ if(!this.c) return; this.on=false; clearInterval(this.iv); this.out.gain.setTargetAtTime(0,this.c.currentTime,0.2); },
 level(l){ this.lvNext=l; },   // 強さは次の小節の頭から (曲は止めずに続ける)
 prefill(sec){ if(!this.on) return; this.ahead=sec; this.sched(); this.ahead=0.15; },
 sched(){ if(!this.on) return; const x=this.c, sp=60/this.bpm/4;
  if(this.nt<x.currentTime-0.2) this.nt=x.currentTime+0.05;   // タブが裏にあった後など
  while(this.nt<x.currentTime+this.ahead){ const i=this.step%16;
   if(i===0){ if(this.lvNext!=null){ this.lv=this.lvNext; this.lvNext=null; } this.bar++; if(this.bar%2===1) this.strings(this.nt); }
   this.play(i,this.nt,this.bar); this.nt+=sp*(i%2? 0.9 : 1.1); this.step++; } },
 play(i,t,bar){ const L=this.lv, half=Demo.rateNow<0.7;
  if(half){ if(i===0) this.kick(t,1); if(i===8) this.snare(t,0.9,true); if(i%4===2) this.hat(t,0.22); if(i===14) this.hat(t,0.3,true); return; }
  if(L>=2&&bar%4===0&&i>=12){ this.tom(t,[210,170,135,105][i-12],0.75); if(i===12) this.kick(t,0.8); return; }   // 4 小節ごとのフィル
  const K=[[0,10],[0,7,10],[0,3,8,10],[0,3,6,8,10,13]][L];
  if(K.includes(i)) this.kick(t,i===0?1:(i===3||i===13)?0.55:0.85);
  if(L===0){ if(i%2===0) this.shaker(t,i%4===0?0.35:0.2); if(i===12&&bar%2===0) this.rim(t,0.45); return; }
  if(L===1){ if(i===4||i===12) this.rim(t,0.75); if(i%2===0) this.hat(t,i%4===0?0.32:0.2); else this.shaker(t,0.14); return; }
  if(i===4||i===12) this.snare(t,1);
  if(L===3&&(i===7||i===15)) this.snare(t,0.22);
  this.hat(t,i%4===0?0.38:i%2===0?0.26:0.14); if(i===14) this.hat(t,0.32,true); },
 env(g,t,a,d,v){ v=Math.max(v,0.002); g.gain.setValueAtTime(0.0001,t); g.gain.exponentialRampToValueAtTime(v,t+a); g.gain.exponentialRampToValueAtTime(0.0001,t+a+d); },
 osc(t,type,f0,f1,dt,a,d,v){ const x=this.c, o=x.createOscillator(), g=x.createGain(); o.type=type; o.frequency.setValueAtTime(f0,t); o.frequency.exponentialRampToValueAtTime(f1,t+dt); this.env(g,t,a,d,v); o.connect(g); g.connect(this.bus); o.start(t); o.stop(t+a+d+0.05); },
 noise(t,d,f,type,v,q,a){ const x=this.c, s=x.createBufferSource(); s.buffer=this.nz; const fl=x.createBiquadFilter(); fl.type=type; fl.frequency.value=f; if(q) fl.Q.value=q;
  const g=x.createGain(); this.env(g,t,a||0.001,d,v); s.connect(fl); fl.connect(g); g.connect(this.bus); s.start(t,Math.random()*0.8); s.stop(t+(a||0)+d+0.05); },
 kick(t,v){ this.osc(t,"sine",150,44,0.12,0.003,0.42,0.95*v); this.noise(t,0.015,3200,"bandpass",0.22*v,1); },
 snare(t,v,big){ this.noise(t,big?0.34:0.19,1900,"bandpass",0.5*v,0.7); this.noise(t,big?0.2:0.11,6500,"highpass",0.22*v); this.osc(t,"triangle",205,150,0.08,0.002,0.11,0.38*v); },
 rim(t,v){ this.noise(t,0.03,2700,"bandpass",0.7*v,7); },
 hat(t,v,open){ this.noise(t,open?0.26:0.04,8200,"highpass",0.2*v); },
 shaker(t,v){ this.noise(t,0.07,6400,"bandpass",0.16*v,1.2,0.022); },
 tom(t,f,v){ this.osc(t,"sine",f,f*0.62,0.25,0.003,0.36,0.75*v); },
 /* ストリングス: 2 小節ごとに和音 (Dm → B♭ → F → C)。のこぎり波 3 本を少しずつずらして重ね、ゆっくり立ち上げて次の和音へ重ねて消す。低音はチェロの音域 */
 CH:[[50,57,62,65],[46,53,58,62],[53,57,60,65],[48,55,60,64]],
 strings(t){ const ch=this.CH[((this.bar-1)/2|0)%4], v=[0.022,0.028,0.032,0.036][clamp(this.lv,0,3)], dur=60/this.bpm*8;
  for(const m of ch) this.pad(t,m,dur,v); this.pad(t,ch[0]-12,dur,v*1.1); },
 pad(t,m,dur,v){ const x=this.c, f=440*Math.pow(2,(m-69)/12), g=x.createGain(), lp=x.createBiquadFilter(), end=t+dur+1.8;
  lp.type="lowpass"; lp.Q.value=0.6; lp.frequency.setValueAtTime(700,t); lp.frequency.linearRampToValueAtTime(1700,t+dur*0.5); lp.frequency.linearRampToValueAtTime(900,t+dur);
  g.gain.setValueAtTime(0.0001,t); g.gain.linearRampToValueAtTime(v,t+1.4); g.gain.setValueAtTime(v,t+dur-0.3); g.gain.linearRampToValueAtTime(0.0001,end);
  const lfo=x.createOscillator(), lg=x.createGain(); lfo.frequency.value=4.8+Math.random()*0.8; lg.gain.value=f*0.003; lfo.connect(lg);   // ビブラート
  for(const d of [-9,0,8]){ const o=x.createOscillator(); o.type="sawtooth"; o.frequency.value=f; o.detune.value=d; lg.connect(o.frequency); o.connect(lp); o.start(t); o.stop(end); }
  lfo.start(t); lfo.stop(end); lp.connect(g); g.connect(this.sbus); },
 boom(){ if(!this.on||!this.c) return; const t=this.c.currentTime+0.02; this.osc(t,"sine",78,46,0.5,0.004,1.2,0.9); this.noise(t,0.7,320,"lowpass",0.22,0.7); },   // 章タイトルの頭: 大太鼓のような低い一打
};
