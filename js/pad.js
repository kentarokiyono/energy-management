"use strict";
/* ============ PS4 などのコントローラー (標準配置のゲームパッド) ============
 つなぐだけで使える。ブラウザが "standard" 配置として認識するもの (DualShock 4・DualSense・Xbox など) が対象。
 ハンコン割当でアクセルかブレーキを割り当てたときは、通常はそちら (Input.map) を優先。PS 優先を明示した場合だけ切り替える。
  走行: 左スティック = ハンドル、R2 = アクセル、L2 = ブレーキ、× = 回生、十字 上下 = アクセル開度を保ったまま増減、
        L1 / R1 = ウインカー、L3 = ハザード、R3 = 無線で質問、△ = 視点、□ = 液晶のページ、○ = 停車メニュー (体験モードはブースト)、
        十字 右 = 地図、十字 左 = 出力モード、SHARE = 表示の切り替え、OPTIONS = ポーズ
  右スティック = 見回す。SHARE と十字の組み合わせは drive() 参照
  メニュー: 十字・左スティック = 選ぶ、○ = 決定、× = 戻る (Xbox は A = 決定、B = 戻る)、右スティック = 送る
  車外: 左スティック = 歩く、右スティック = 見回す、○ = 操作する、□ = 降りる・乗る
 振動は FFB (js/ffb.js) がそのまま使う */
const Pad={
 lookX:0, lookY:0, share:false, chord:false,
 DEAD:0.09, on:false, ps:true, used:false, prev:[], sel:null, rep:{dir:null,t:0}, crewStick:false,
 preferPS:localStorage.getItem("bwsc_prefer_ps")==="1",
 standard(gp){ return !!gp&&gp.mapping==="standard"&&gp.axes.length>=2&&gp.buttons.length>=16; },
 is(gp){ if(gp&&(gp.vr||gp.remote)) return true; const m=Input.map; return this.standard(gp)&&((!m.accel&&!m.brake)||(this.preferPS&&this.isPS(gp))); },
 device(gps){
  const v=typeof VR!=="undefined"&&VR.pad(); if(v) return v;   // VR のコントローラーを触っている間はそれ
  const w=typeof WheelLink!=="undefined"&&WheelLink.gp(); if(w) return w;   // 別の PC から届くハンコン
  let first=null;
  for(const g of gps) if(g&&g.connected){
   if(!first) first=g;
   if(!this.preferPS) break;
   if(this.standard(g)&&this.isPS(g)) return g;
  }
  return first;
 },
 isPS(gp){ const s=gp.id||""; return !/xbox|xinput|045e/i.test(s)&&/054c|dualshock|dualsense|playstation|sony|^wireless controller/i.test(s); },
 val(gp,i){ const b=gp.buttons[i]; return b? (b.value||(b.pressed?1:0)) : 0; },
 down(gp,i){ const b=gp.buttons[i]; return !!b&&(b.pressed||b.value>0.5); },
 /* スティック: 中央の遊びを除いて 0 から滑らかに */
 ax(v){ v=v||0; const a=Math.abs(v); return a<this.DEAD? 0 : Math.sign(v)*Math.min(1,(a-this.DEAD)/(1-this.DEAD-0.03)); },
 trig(v){ return v<0.04? 0 : Math.min(1,(v-0.04)/0.93); },
 vis(id){ const e=document.getElementById(id); return !!e&&!e.classList.contains("hidden")&&getComputedStyle(e).display!=="none"; },
 nick(){ return !!document.getElementById("ev-nickpad")&&this.vis("ev-result")&&!(typeof EventGame!=="undefined"&&EventGame._registered); },
 tut(){ return this.vis("ev-tut"); },
 fading(){ return typeof Fade!=="undefined"&&Fade.busy; },
 /* 走りながら開ける画面 (質問・地図): ハンドルとペダルは生かす */
 live(){ const mo=document.getElementById("map-ov"); return running&&!paused&&!modalPause&&(this.vis("ask-panel")||this.vis("otp-pop")||!!mo&&mo.classList.contains("on")); },
 crew(){ return typeof Crew!=="undefined"&&running&&!paused&&!modalPause&&Crew.busy(); },
 /* 選ぶ操作が要る画面か (走行中は false) */
 menu(){ if(!running||paused) return true; if(this.tut()) return false; if(modalPause) return true;
  if(typeof Coffee!=="undefined"&&Coffee.active) return true;
  const mo=document.getElementById("map-ov"); if(mo&&mo.classList.contains("on")) return true;
  return ["stopmenu-overlay","otp-pop","tilt-decide","test-result","result-screen","wheel-config","ask-panel"].some(i=>this.vis(i)); },
 /* pollGamepad から毎回: ハンドルとペダルの値を決める */
 read(gp){
  const ok=this.is(gp); this.lookX=this.lookY=0; Input.gpPad=ok; Input.gpWheel=ok&&gp.deg||0; if(!ok) return;
  const b=i=>this.down(gp,i), [OK,NO]=this.keys(gp);
  // SHARE を先に離しても、十字を離すまで開度の増減に戻さない。
  this.chord=(b(8)||this.chord)&&(b(12)||b(13));
  Input.gpSteer=(!gp.vr&&!(this.preferPS&&this.isPS(gp))&&Input.map.steer.inv?-1:1)*this.ax(gp.axes[0]); if(gp.hand!=null) Input.gpSteer=gp.hand; Input.gpThrottle=this.trig(this.val(gp,7)); Input.gpBrake=this.trig(this.val(gp,6)); Input.gpRegen=b(0); Input.gpUp=!this.chord&&b(12); Input.gpDn=!this.chord&&b(13);
  if(this.nick()){   // 名前の入力 (EventGame.nickPad): 十字でも選べる。○ = 入れる、× = 消す、OPTIONS = 登録
   if(b(14)) Input.gpSteer=-0.7; if(b(15)) Input.gpSteer=0.7; if(b(OK)) Input.gpThrottle=1; if(b(NO)) Input.gpBrake=1; Input.gpRegen=b(9); return; }
  if(this.menu()){ Input.gpRegen=false; Input.gpUp=Input.gpDn=false; if(running&&!paused&&!modalPause&&!this.live()) Input.gpThrottle=0; }
  else if(!this.crew()&&!modalPause&&!this.fading()){
   this.lookX=this.ax(gp.axes[2]); this.lookY=this.ax(gp.axes[3]);
  }
 },
 // カメラが毎フレーム作る正面に対する角度。車体の進行方向は変えない。
 look(camera){
  if(!this.on||(!this.lookX&&!this.lookY)||View.cam===4||VR.on()||Demo.on) return;
  camera.rotateY(-this.lookX*1.35); camera.rotateX(-this.lookY*.53);
 },
 keys(gp){ return this.isPS(gp)? [1,0] : [0,1]; },   // 決定・戻る (日本の PS4 は ○ が決定)
 /* 踏んだままの値を残さずに手放す */
 release(){ if(!this.on) return; this.on=false; this.chord=this.share=false; this.lookX=this.lookY=0; this.prev=[]; this.clearSel(); this.hint(); if(this.crewStick){ Crew.stick=null; this.crewStick=false; }
  Input.gpPad=false; Input.gpSteer=Input.gpThrottle=Input.gpBrake=0; Input.gpRegen=Input.gpUp=Input.gpDn=false; Input._gpThr=false;
  if(running&&Engine.st) Engine.st.throttleSet=0; },
 /* 抜けたとき: 手放して、走行中ならポーズ */
 lost(){ if(!this.on) return; this.release();
  if(running&&!paused&&!modalPause) togglePause();
  toast("⚠ コントローラーの接続が切れました","#f59e0b"); },
 key(k){ dispatchEvent(new KeyboardEvent("keydown",{key:k,bubbles:true,cancelable:true})); dispatchEvent(new KeyboardEvent("keyup",{key:k,bubbles:true})); },
 tick(){
  const gps=navigator.getGamepads? navigator.getGamepads() : [], gp=this.device(gps);
  if(!gp||!this.is(gp)){ const was=this.on; if(was&&(!gp||this.preferPS&&this.ps&&!gps[this.index]?.connected)) this.lost(); else if(was){ this.chord=this.share=false; this.on=false; this.clearSel(); this.hint(); } Input.gpPad=false; if(gp||was) pollGamepad(); return; }
  if(!this.on||this.index!==gp.index){ this.on=true; this.index=gp.index; this.ps=this.isPS(gp); this.prev=gp.vr?[]:gp.buttons.map((_,i)=>this.down(gp,i));   // VR: 最初に押したボタンから効かせる
   if(!gp.remote) toast(gp.vr?"🎮 VR のコントローラーで操作します ― 右トリガー アクセル・左トリガー ブレーキ・左スティックか両手のグリップ ハンドル":this.ps?"🎮 コントローラーを接続しました ― R2 アクセル・L2 ブレーキ・左スティック ハンドル":"🎮 コントローラーを接続しました ― RT アクセル・LT ブレーキ・左スティック ハンドル","#34d399"); }
  pollGamepad();
  const now=gp.buttons.map((_,i)=>this.down(gp,i)), old=this.prev, edge=i=>now[i]&&!old[i], any=now.some((v,i)=>v&&!old[i]);
  const act=now.some(Boolean)||gp.axes.slice(0,4).some(v=>Math.abs(v)>0.3);
  if(act){ window._lastAct=performance.now(); this.used=true; }
  const [OK,NO]=this.keys(gp);
  this.prev=now;
  const menu=this.menu();
  if(menu||this.crew()||this.fading()||this.tut()||edge(9)) this.share=false;
  if(this.fading()){ this.clearSel(); return; }   // 画面の切り替え中は受け付けない
  // 待機画面・デモ映像: どのボタンでも閉じる
  if((typeof Demo!=="undefined"&&Demo.on)||(typeof Standby!=="undefined"&&this.vis("standby"))){ if(any) this.key("Escape"); this.clearSel(); this.hint(); return; }
  if(this.tut()){ if(edge(9)) this.key("Enter"); if(edge(4)) toggleSignal(-1); if(edge(5)) toggleSignal(1); this.clearSel(); this.hint(); return; }
  if(this.nick()){ this.clearSel(); this.hint(); return; }
  if(edge(9)&&running&&!modalPause&&!this.vis("wheel-config")&&!this.vis("ana")){ togglePause(); this.clearSel(); this.hint(); return; }
  if(menu){ this.nav(gp,edge,OK,NO); this.hint(); return; }
  this.clearSel(); this.hint();
  if(this.crew()){ this.walk(gp,edge,OK); return; }
  if(this.crewStick){ Crew.stick=null; this.crewStick=false; }
  this.drive(edge,now,old);
 },
 drive(edge,now,old){
  // SHARE 単独は離した瞬間。組み合わせで元の十字操作や詳細表示を発火させない。
  if(edge(8)) this.share=true;
  if(now[8]){
   if(edge(14)){ this.share=false; toggleGear(); }
   if(edge(15)){ this.share=false; toggleXray(); }
   if(edge(12)){ this.share=false; cycleChart(); }
   if(edge(13)){ this.share=false; Crew.toggleF(); }
   if(edge(3)&&Test.active){ this.share=false; Test.retry(); }
   return;
  }
  if(old[8]&&this.share){ this.share=false; toggleDetail(); }
  if(edge(4)) toggleSignal(-1); if(edge(5)) toggleSignal(1); if(edge(10)) toggleSignal(2);
  if(edge(3)) nextCam(); if(edge(2)&&typeof Cockpit!=="undefined") Cockpit.next();
  if(edge(14)&&Engine.st) togglePower();
  if(edge(15)&&!Test.active) MapUI.toggle();
  if(edge(11)&&!Test.active) document.getElementById("ask-panel").classList.toggle("hidden");
  if(edge(1)){ if(StopMenu.mode==="charge") StopMenu.resume(); else if(P.mode==="event") boost(); else if(!Test.active) StopMenu.open(true); }
 },
 walk(gp,edge,OK){
  const x=this.ax(gp.axes[0]), y=this.ax(gp.axes[1]);
  if(x||y){ Crew.stick={x,y}; this.crewStick=true; } else if(this.crewStick){ Crew.stick=null; this.crewStick=false; }
  const L=Crew.phase==="outside"&&Crew.walker? Crew.walker : Crew.look, rx=this.ax(gp.axes[2]), ry=this.ax(gp.axes[3]);
  if(L&&(rx||ry)){ L.yaw-=rx*0.045; L.pitch=clamp(L.pitch-ry*0.03,-1.3,1.1); if(Crew.phase!=="outside") L.yaw=clamp(L.yaw,-2.2,2.2); }
  if(edge(OK)) this.key("e"); if(edge(2)) this.key("f"); if(edge(3)) nextCam();
 },
 /* ---------- メニュー: 画面に見えていて押せるものだけを、向きの近い順に選ぶ ---------- */
 SEL:"button,select,input,textarea,summary,a[href],label.chk,.ent,[onclick]",
 scroller(e){ for(let p=e.parentElement;p&&p!==document.body;p=p.parentElement){ const o=getComputedStyle(p).overflowY; if((o==="auto"||o==="scroll")&&p.scrollHeight>p.clientHeight+2) return p; } return null; },
 items(){
  const W=innerWidth, H=innerHeight, on=[], off=[], sc=new Set();
  const root=document.querySelector("dialog[open]")||(this.live()&&this.vis("otp-pop")&&document.getElementById("otp-pop"))||document;
  for(const e of root.querySelectorAll(this.SEL)){
   if(e.disabled||e.type==="hidden"||e.type==="file"||e.closest("#touch-ui,#m-bar,#pad-hint")) continue;
   if(e.tagName==="INPUT"&&e.type==="checkbox"&&e.closest("label.chk")) continue;
   const dt=e.closest("details:not([open])"); if(dt&&!(e.tagName==="SUMMARY"&&e.parentElement===dt)) continue;   // 閉じた折りたたみの中
   const r=e.getBoundingClientRect(); if(r.width<6||r.height<6||r.width*r.height>W*H*0.6) continue;
   if(getComputedStyle(e).visibility==="hidden") continue;
   const x=r.left+r.width/2, y=r.top+Math.min(r.height/2,24), S=this.scroller(e), it={e,r,x:r.left+r.width/2,y:r.top+r.height/2};
   if(x>=0&&x<W&&y>=0&&y<H){ const h=document.elementFromPoint(x,y); if(h&&(e===h||e.contains(h))){ on.push(it); if(S) sc.add(S); continue; } }
   if(S) off.push([it,S]);   // 送れば見えるもの
  }
  for(const [it,S] of off) if(sc.has(S)){ const b=S.getBoundingClientRect(); if(it.r.top>=b.bottom-26||it.r.bottom<=b.top+26||it.r.top>=H-26||it.r.bottom<=26) on.push(it); }
  return on; },
 clearSel(){ if(this.sel){ this.sel.classList.remove("pad-sel"); this.sel=null; } },
 pick(e){ if(this.sel!==e){ this.clearSel(); this.sel=e; if(e) e.classList.add("pad-sel"); } if(e) e.scrollIntoView({block:"nearest",inline:"nearest"}); },
 move(dx,dy){
  const L=this.items(); if(!L.length){ this.clearSel(); return; }
  const c=this.sel&&L.find(i=>i.e===this.sel);
  if(!c){ const pr=L.filter(i=>i.e.matches(".pri")&&i.x>0&&i.x<innerWidth&&i.y>0&&i.y<innerHeight); this.pick((pr[0]||L[0]).e); return; }
  let best=null, bs=1e9;
  for(const i of L){ if(i===c||c.e.contains(i.e)&&i.e.tagName!=="BUTTON"&&i.e.tagName!=="SELECT"&&i.e.tagName!=="INPUT") continue;
   /* 進む向きの距離 (端から端) と、横へのずれ (重なりがあれば 0) */
   const f=dx? (dx>0? i.r.left-c.r.right : c.r.left-i.r.right) : (dy>0? i.r.top-c.r.bottom : c.r.top-i.r.bottom);
   const m=dx? (i.x-c.x)*dx : (i.y-c.y)*dy; if(m<=2) continue; const inside=c.e.contains(i.e)||i.e.contains(c.e); if(f<-6&&!inside) continue;
   const s=dx? Math.max(0,Math.max(i.r.top,c.r.top)-Math.min(i.r.bottom,c.r.bottom)) : Math.max(0,Math.max(i.r.left,c.r.left)-Math.min(i.r.right,c.r.right));
   const v=Math.max(0,f)+s*2.6+Math.abs(dx? i.y-c.y : i.x-c.x)*0.12; if(v<bs){ bs=v; best=i; } }
  if(best){ this.pick(best.e); Snd.blip&&Snd.blip(620,0.03); } },
 fire(e,t){ e.dispatchEvent(new Event(t,{bubbles:true})); },
 /* つまみ・選択欄は左右で変える。変えたら true */
 adjust(d){ const e=this.sel; if(!e||!e.isConnected) return false;
  if(e.tagName==="SELECT"){ let i=e.selectedIndex; do i+=d; while(e.options[i]&&e.options[i].disabled); if(e.options[i]){ e.selectedIndex=i; this.fire(e,"input"); this.fire(e,"change"); } return true; }
  if(e.tagName==="INPUT"&&e.type==="range"){ const a=e.value, st=+e.step||1, span=(+e.max-+e.min)||100; e.value=String(+e.value+d*Math.max(st,Math.round(span/40/st)*st)); if(e.value!==a){ this.fire(e,"input"); this.fire(e,"change"); } return true; }
  return false; },
 nav(gp,edge,OK,NO){
  if(this.sel&&!this.sel.isConnected) this.clearSel();
  const ask=this.live(), sx=ask?0:gp.axes[0]||0, sy=ask?0:gp.axes[1]||0, t=performance.now();   // 走行中の質問欄・地図: スティックはハンドルのまま、十字だけで選ぶ
  let d=this.down(gp,12)?"u":this.down(gp,13)?"d":this.down(gp,14)?"l":this.down(gp,15)?"r":null;
  if(!d&&Math.max(Math.abs(sx),Math.abs(sy))>0.6) d=Math.abs(sx)>Math.abs(sy)? (sx>0?"r":"l") : (sy>0?"d":"u");
  if(d!==this.rep.dir){ this.rep={dir:d,t:t+380}; if(d) this.go(d); } else if(d&&t>this.rep.t){ this.rep.t=t+110; this.go(d); }
  const ry=this.ax(gp.axes[3]); if(ry){ const S=this.sel? this.scroller(this.sel) : [...document.querySelectorAll(".scrollable,#ana,.card2,.panel")].find(e=>e.offsetParent!==null&&e.scrollHeight>e.clientHeight+2); if(S) S.scrollTop+=ry*16; }
  if(edge(OK)) this.ok(); else if(edge(NO)) this.back(); else if(ask&&edge(11)&&this.vis("ask-panel")) document.getElementById("ask-panel").classList.add("hidden"); },
 go(d){ if(d==="l"&&this.adjust(-1)||d==="r"&&this.adjust(1)) return; this.move(d==="l"?-1:d==="r"?1:0,d==="u"?-1:d==="d"?1:0); },
 ok(){
  const card=document.getElementById("ev-card"); if(card&&typeof EventGame!=="undefined"&&EventGame.cardOpen&&this.vis("ev-card")){ card.click(); return; }   // 課題カード
  const e=this.sel, L=e&&this.items().some(i=>i.e===e);
  if(!L){ this.clearSel(); this.move(0,1); return; }
  if(e.tagName==="SELECT"){ const n=e.options.length; if(n){ let i=e.selectedIndex; for(let k=0;k<n;k++){ i=(i+1)%n; if(!e.options[i].disabled) break; } e.selectedIndex=i; this.fire(e,"input"); this.fire(e,"change"); } return; }
  if(/^(INPUT|TEXTAREA)$/.test(e.tagName)&&!/^(checkbox|radio|button|submit|range)$/.test(e.type||"")){ e.focus(); return; }
  e.click(); },
 back(){
  const dlg=document.querySelector("dialog[open]");
  if(dlg){ dlg.close(); this.clearSel(); return; }
  if(this.vis("otp-pop")&&!paused&&!modalPause){ OTP.answer(false); this.clearSel(); return; }
  if(this.vis("wheel-config")){ closeWheelConfig(); return; }
  const mo=document.getElementById("map-ov"); if(mo&&mo.classList.contains("on")){ MapUI.toggle(false); return; }
  const x=this.items().filter(i=>i.e.tagName==="BUTTON"&&(i.e.matches(".x")||/^\s*(✕|×|閉じる|戻る|キャンセル|走行続行|Close|Back|Cancel)/i.test((i.e.textContent||"").replace(/^[▶\s]+/,"")||i.e.title||i.e.getAttribute("aria-label")||""))); if(x.length){ x[0].e.click(); this.clearSel(); return; }
  if(this.vis("ask-panel")&&running&&!paused){ document.getElementById("ask-panel").classList.add("hidden"); return; }
  if(this.vis("stopmenu-overlay")){ StopMenu.close(); return; }
  if(running&&paused){ togglePause(); this.clearSel(); } },
 /* 画面の下の操作案内 (コントローラーで操作しているときだけ) */
 hint(){
  let h=document.getElementById("pad-hint"), k="";
  if(this.on&&this.used){ const o=this.ps?"○":"A", x=this.ps?"×":"B", opt=this.ps?"OPTIONS":"MENU";
   if((typeof Demo!=="undefined"&&Demo.on)||this.vis("standby")) k="";
   else if(this.nick()) k=`<b>◀▶</b>文字 <b>${o}</b>入れる <b>${x}</b>消す <b>${opt}</b>登録`;
   else if(this.tut()) k=`<b>${opt}</b>とばす`;
   else if(this.prev[8]&&!this.menu()&&!this.crew()) k=`<b>←</b>D/R <b>→</b>透過 <b>↑</b>グラフ <b>↓</b>乗降`;
   else if(this.menu()) k=`<b>十字</b>選ぶ <b>${o}</b>決定 <b>${x}</b>戻る`;
   else if(this.crew()) k=`<b>L</b>歩く <b>R</b>見回す <b>${o}</b>操作 <b>${this.ps?"□":"X"}</b>乗る・降りる`; }
  if(!h){ if(!k) return; h=document.createElement("div"); h.id="pad-hint"; document.body.appendChild(h); }
  if(h._k!==k){ h._k=k; h.innerHTML=k.replace(/<\/b>([^<]+)/g,(m,s)=>`</b><span>${s.trim()}</span>`); h.style.display=k?"flex":"none"; } },
 /* ハンコンの割り当てを消して、コントローラーの標準操作に戻す */
 reset(){ Input.map={steer:{axis:0,inv:false},accel:null,brake:null}; localStorage.removeItem("bwsc_wheelmap"); refreshWheelLabels(); toast("コントローラーの標準操作に戻しました","#34d399"); },
 init(){
  const off=()=>{ if(this.used){ this.used=false; this.clearSel(); this.hint(); } };   // マウス・タッチ・キーボードに持ち替えたら、選択の枠と案内を消す
  addEventListener("pointerdown",e=>{ if(e.isTrusted) off(); },true); addEventListener("keydown",e=>{ if(e.isTrusted) off(); },true);
  let t0=0; const f=(t)=>{ requestAnimationFrame(f); if(VR.on()) return; if(!this.on&&t-t0<400) return; t0=t; try{ this.tick(); }catch(e){ if(!this._err){ this._err=1; console.error(e); } } }; requestAnimationFrame(f); },
};
