"use strict";
const StopMenu={
active:false, mode:null,
open(manual){
const s=Engine.st;
if(!s||s.fire||s.stopTimer>0||s.camp||Test.active) return;
if(s.v*3.6>2){ toast("停車してから操作してください(2km/h以下)"); return; }
this.active=true; this.mode="menu";
document.getElementById("stopmenu-status").textContent=
`SOC ${(s.soc*100).toFixed(1)}% / ${s.burst?"⚠タイヤバースト中":"タイヤ正常"} / ${s.fault?"⚠電装系不具合の疑い":"機器正常"}`;
show("stopmenu-overlay",true);
},
close(){ this.active=false; this.mode=null; show("stopmenu-overlay",false); },
pick(kind){
const s=Engine.st;
show("stopmenu-overlay",false);
if(kind==="tire"){ s.stopTimer=5*60; s.stopKind="tire"; this.active=false; this.mode=null; }
else if(kind==="check"){ s.stopTimer=(s.fault?30:10)*60; s.stopKind="check"; this.active=false; this.mode=null; }
else if(kind==="charge"){
this.mode="charge";
if(typeof AutoDrive!=="undefined"&&AutoDrive.on) AutoDrive.charging=true;   // エネマネ欄の「再開」で走り出せるように
if(!Engine.chargingAllowed()) toast("⚠ 現時刻は静止充電許可時間外です(発電はしますが規則違反想定)","#f59e0b");
TiltDecide.open();
}
},
resume(){
if(this.mode==="charge"){ this.mode=null; this.active=false; Engine.st.tiltLocked=false; }
if(typeof AutoDrive!=="undefined"&&AutoDrive.on){ AutoDrive.resume(); if(typeof EneMan!=="undefined"&&EneMan.draw) EneMan.draw(); }   // 自動運転 (エネマネ班): 充電停車の指示も取り消す
},
};
/* iOS Safari は user-scalable=no を無視するので、ピンチでのページ拡大をここで止める (ダブルタップ拡大は CSS の touch-action:manipulation) (ゲーム内の地図などのピンチは touch イベントで別に扱う) */
addEventListener("gesturestart",e=>e.preventDefault(),{passive:false});
function toggleTMore(on){ const m=document.getElementById("t-more"), b=document.getElementById("t-more-btn"); if(!m) return; if(on==null) on=m.classList.contains("hidden"); m.classList.toggle("hidden",!on); if(b) b.classList.toggle("on",on); }
function show(id,on){ const e=document.getElementById(id); e.classList.toggle("hidden",!on); e.classList.toggle("flex",on); }
function onTilt(v){ Engine.st.tiltDeg=parseFloat(v); document.getElementById("tilt-val").textContent=v+"°"; }
let modalPause=false;
const TiltDecide={
open(){
const s=Engine.st; if(!s) return;
if(typeof Demo!=="undefined"&&Demo.on){ s.tiltLocked=true; return; }   // デモ映像: 角度の画面を出さずにそのまま (止まらない)
modalPause=true;
document.getElementById("td-slider").value=s.tiltDeg;
this.preview(s.tiltDeg);
show("tilt-decide",true);
},
preview(v){
const s=Engine.st;
s.tiltDeg=parseFloat(v);
document.getElementById("td-val").textContent=v+"°";
const prof=profileAt(s.km);
const sol=Engine.solarCalc(prof.lat,s.hour,true);
const w=YataPV.forecast(sol,prof.bearing,true,s.Tamb??30,s.windSpeed??2);
document.getElementById("td-watt").textContent=w.toFixed(0);
},
confirm(){
const s=Engine.st;
s.tiltLocked=true;
document.getElementById("tilt-slider").value=s.tiltDeg;
document.getElementById("tilt-val").textContent=s.tiltDeg+"°";
show("tilt-decide",false);
modalPause=false; lastT=performance.now();
if(P.event) EventGame.onTilt();
},
};
function boost(){const s=Engine.st;if(!s||P.mode!=="event"||s.boostCd>0)return;
s.boostT=3;s.boostCd=12;Snd.blip(700,0.2);toast("🚀 BOOST!","#fbbf24");}
const Ask={
q(kind){
const s=Engine.st; if(!s) return;
document.getElementById("ask-panel").classList.add("hidden");
const absH=(s.day-1)*24+s.hour;
if(kind==="cs"){
let next=null;
for(const c of ROUTE) if(c.cp&&!s.passedCP.has(c.km)&&c.km>s.km){ next=c; break; }
if(!next){ Radio.push(`次はゴールのVictoria Park、残り${(TOTAL_KM-s.km).toFixed(0)}kmです。`); return; }
const closeAbs=csCloseAbs(next.km);
const eta=s.v>3? (next.km-s.km)/(s.v*3.6):null;
Radio.push(`${next.name}まで残り${(next.km-s.km).toFixed(0)}km${eta?`、現ペースで約${fmtDur(eta)}`:""}。クローズは${fmtAbsH(closeAbs)}(残り${fmtDur(closeAbs-absH)})です。`);
} else if(kind==="pace"){
Radio.push(Strategy.text());
} else if(kind==="weather"){
if(RealWx.on()){ const pr=profileAt(s.km), out=[], fc=s.fc, di=clamp(s.dayOfYear-PRO.dayOfYear,0,6), sh=fc?fc.shift[di]:0, k=fc?fc.scale[di]:1;   // 予報 (ずれを含む)
 for(let h=1;h<=6;h++){ const hh=s.hour+h; if(hh>=18) break; const q=profileAt(Math.min(TOTAL_KM,s.km+70*h));
  out.push(`${String(Math.floor(hh)).padStart(2,"0")}時 雲 ${clamp((RealWx.at("cc",q.lat,q.lon,s.dayOfYear,hh+sh)||0)*(2-k),0,100).toFixed(0)}% 日射 ${((RealWx.at("ghi",q.lat,q.lon,s.dayOfYear,hh+0.5+sh)||0)*k).toFixed(0)}`); }
 const w=RealWx.wind(pr.lat,pr.lon,s.dayOfYear,s.hour)||{ws:0}; Radio.push(`(2025 年の天気をもとにした予報) 風 ${w.ws.toFixed(1)} m/s。この先: ${out.join(" / ")||"日没まで大きな変化なし"}`,"偵察車"); return; }
const nexts=((s.fc&&s.fc.plan)||s.weatherPlan||[]).filter(w=>w.start+w.dur>absH).slice(0,2);   // 予報 (実際とずれることがある)
let msg=s.weather?`現在は${s.weather.type==="squall"?"スコール":"曇天"}の中です。`:"現在は快晴。";
msg+= nexts.length? " 予報: "+nexts.map(w=>`${fmtAbsH(w.start)}頃から${w.type==="squall"?"⛈スコール":"☁曇天"}(約${w.dur.toFixed(1)}h)`).join(" / ") : " 予報: この先しばらく大きな崩れはありません。";
msg+=" なお南下するほど雲は増える傾向です。";
Radio.push(msg,"偵察車");
} else if(kind==="road"){
const g=View.upcomingGrade;
const trains=View.roadTrains.length;
const lms=LANDMARKS.filter(l=>l.km>s.km&&l.km<s.km+30).slice(0,2);
const names={signal:"信号",bridge:"橋",river:"川",camp:"キャンプ地",roadhouse:"ロードハウス",grid:"キャトルグリッド"};
let msg=`3km先: ${g>0?"登り区間あり":g<0?"下り区間あり":"平坦"}。`;
msg+= trains?`⚠ ロードトレイン${trains}台接近中。`:"対向ロードトレインなし。";
if(lms.length) msg+=" この先: "+lms.map(l=>`${l.km.toFixed(0)}km地点に${names[l.t]||l.t}(${l.n})`).join("、")+"。";
Radio.push(msg,"偵察車");
} else if(kind==="rank"){
const rank=1+s.teams.filter(tm=>tm.km>s.km).length;
const ahead=s.teams.filter(tm=>tm.km>s.km&&tm.status!=="dnf").sort((a,b)=>a.km-b.km)[0];
const behind=s.teams.filter(tm=>tm.km<s.km&&tm.status!=="dnf").sort((a,b)=>b.km-a.km)[0];
let msg=`現在P${rank}/${s.teams.length+1}。`;
if(ahead) msg+=`前方${(ahead.km-s.km).toFixed(1)}kmに${ahead.name}(SOC~${(ahead.soc*100).toFixed(0)}%)。`;
if(behind) msg+=`後方${(s.km-behind.km).toFixed(1)}kmに${behind.name}。`;
const lowTeams=s.teams.filter(tm=>tm.status==="run"&&tm.soc<0.2).length;
msg+=`リタイア${s.teams.filter(tm=>tm.status==="dnf").length}台。`;
if(lowTeams) msg+=`電欠寸前で失速中のチームが${lowTeams}台います。`;
Radio.push(msg,"後方追走車");
} else if(kind==="batt"){
const remWh=s.soc*P.batteryWh;
const drain=Math.max(s.lastNet,1);
Radio.push(`SOC ${(s.soc*100).toFixed(1)}% / ${VOC(s.soc).toFixed(1)}V / ${s.lastIbat.toFixed(1)}A。残${remWh.toFixed(0)}Wh、現在の収支だと${s.lastNet>0?`約${fmtDur(remWh/drain)}で空`:"充電傾向"}です。積算消費${s.ahUsed.toFixed(2)}Ah。`);
}
},
};
function toggleSignal(dir){
const s=Engine.st; if(!s||!running) return;
s.signal = s.signal===dir ? 0 : dir;
Snd.click();
}
let _winkPhase=null;
function updateWinkers(carGroup,es){
const hm=carGroup&&carGroup.userData.headMat;
if(hm){ const motor=typeof Crew==="undefined"||!Crew.st||Crew.st.motor, lit=motor&&!(es&&(es.camp||es.disconnected));   // 前照灯: モタコンが入っていると光る (明るすぎない)
 hm.emissive.setHex(lit?0xfff2dc:0xffffff); hm.emissiveIntensity=lit?0.55:0.03; carGroup.userData.headLit=lit; }
if(!carGroup||!carGroup.userData.winkL) return;
const on=(performance.now()%800)<400;
const L=es.signal===-1||es.signal===2, R=es.signal===1||es.signal===2;
const wk=(m,lit)=>{ if(m.userData.lens){ m.color.setHex(lit?0xff8a00:0x7d8792); m.emissive.setHex(lit?0xff7a00:0xffffff); m.emissiveIntensity=lit?0.7:0.03; } else m.color.setHex(lit?0xffb020:0x7a5512); };   // 前照灯と同じレンズ: 消えているときは前照灯と同じ色
carGroup.userData.winkL.forEach(m=>wk(m,L&&on));
carGroup.userData.winkR.forEach(m=>wk(m,R&&on));
if(es.signal!==0){
if(on!==_winkPhase){ _winkPhase=on; Snd.relay(on); }   // ウインカーのリレー (カチ・コチ)
} else _winkPhase=null;
const lc=(L&&on)?"#f5b51c":"#33373d", rc=(R&&on)?"#f5b51c":"#33373d";
const wl=document.getElementById("wl"), wr=document.getElementById("wr");
if(wl){ wl.style.color=lc; wr.style.color=rc; }
const wl2=document.getElementById("wl2"), wr2=document.getElementById("wr2");
if(wl2){ wl2.style.color=lc; wr2.style.color=rc; }
}
/* 後端の両角の透明レンズ: ウインカー/ハザード (点滅) が優先、次にブレーキ (赤)、消灯時は透明 (レース・予選共通) */
function updateRearCombo(carGroup,es){
if(!carGroup||!carGroup.userData.rearCombo) return;
const on=(performance.now()%800)<400, L=es.signal===-1||es.signal===2, R=es.signal===1||es.signal===2, brk=es.brakePhys>0.05;
for(const c of carGroup.userData.rearCombo){ const blink=(c.side<0?L:R);
 if(blink&&on){ c.m.color.setHex(0xffa012); c.m.opacity=1; }
 else if(brk){ c.m.color.setHex(0xff1a1a); c.m.opacity=1; }
 else { c.m.color.setHex(0xd8dde2); c.m.opacity=.55; } }
}
function applyTouchMode(){
const on=(P.uiMode==="mobile");
document.getElementById("touch-ui").classList.toggle("hidden",!on);
document.body.classList.toggle("touch-on",on);
}
function setUIMode(m){
P.uiMode=m; if(typeof Settings!=="undefined") Settings.save();
refreshUIModeBtns();
if(running) applyTouchMode();
}
function refreshUIModeBtns(){
const pc=document.getElementById("ui-pc"), mb=document.getElementById("ui-mobile");
if(!pc) return;
pc.classList.toggle("on",P.uiMode==="pc"); mb.classList.toggle("on",P.uiMode==="mobile");
}
/* 後退ギア (N キー): 停止中だけ D ⇄ R を切り替える。後退中は上限 8 km/h・電流を絞る・警告音 */
const REVERSE={maxV:8/3.6, maxA:8};
function toggleGear(){
const s=Engine.st; if(!s||!running||P.mode==="event") return;
if(typeof Crew!=="undefined"&&Crew.busy()) return;
if(s.v>0.3){ toast("⚠ 停止してからギアを切り替えてください","#f59e0b"); Snd.blip(300,0.1); return; }
s.gear= s.gear==="R"? "D" : "R"; s.throttleSet=0;
toast(s.gear==="R"?"⏪ R (後退) ― 上限 8 km/h":"⏩ D (前進)",s.gear==="R"?"#f87171":"#34d399");
Snd.blip(s.gear==="R"?600:900,0.12);
}
/* 進む向き: D = +1 / R = -1 */
function gearDir(){ return Engine.st&&Engine.st.gear==="R"? -1 : 1; }
/* 後退中の警告音 (0.8 秒ごと) */
let _revBeep=0;
function reverseBeep(es){ if(!es||es.gear!=="R"||es.v<0.2){ _revBeep=0; return; } const t=performance.now(); if(t-_revBeep>800){ _revBeep=t; Snd.blip(1100,0.18,"square",0.06); } }
function togglePower(){
const s=Engine.st; if(!s) return;
s.powerMode=!s.powerMode;
toast(s.powerMode?"⚡ POWERモード ― トルク減・最高速増":"🍃 ECOモード ― 効率重視","#f59e0b");
Snd.blip(s.powerMode?900:500,0.15);
}
function toggleBMS(){
const s=Engine.st; if(!s) return;
s.bmsOn=!s.bmsOn;
toast(s.bmsOn?"🛡 BMS保護 ON":"⚠ BMS保護 OFF ― 過放電にご注意!","#f59e0b");
Snd.blip(700,0.15);
}
/* 後ろのチームから目標の速さを聞かれる (前のチームを抜くときと同じ方式): 自車の目標の速さを答え、追い越すかは相手が決める。
 相手の目標が 5 km/h 以上速ければ対向車線 (右) を通って抜く (tm.passing、js/render/teams.js)。遅ければ後ろに付いたまま (tm.holdT の間は聞き直さない)。
 自車は寄らない・速さを変えない */
const OT={active:false,team:null,
ask(tm){
this.active=true; this.team=tm; Snd.radioBeep();
Radio.push(`What's your target speed? (${tm.name} →)`,tm.name);
setTimeout(()=>{ const es=Engine.st; if(!es||tm.status!=="run"){ this.active=false; this.team=null; return; }
 const our=Math.round(View.wantKmh(es)); Radio.push(`Our target speed is ${our} km/h.`,"我々");
 setTimeout(()=>{ this.active=false; this.team=null; if(tm.status!=="run") return;
  const tgt=Math.round(Math.min(tm.vSet??tm.spd,speedLimitAt(tm.km)));
  if(tgt>our+5){ tm.passing=true; tm.boost=true; tm.holdT=0; Radio.push(`Thanks. We'll overtake. (${tgt} km/h)`,tm.name); }
  else { tm.holdT=180; Radio.push(`OK, we'll stay behind. (${tgt} km/h)`,tm.name); } },1400); },1600);
},
};
/* 前のチームを追い越すか決める: 相手の目標の速さ (無線の返事) と自車の出したい速さを見て、プレイヤーが選ぶ。
 「追い越す」なら tm.otGo: 前方誘導車 → 自車 → 後方車の順に対向車線 (右) を通って相手の隊列ごと抜く (View.otTarget・AutoDrive) */
const OTP={active:false,team:null,timer:null,
ask(tm,tgt,want,clear){
if(this.active) this.answer(false);
this.active=true; this.team=tm;
document.getElementById("otp-text").innerHTML=
`【${tm.name}】 目標 ${tgt} km/h<br>こちらの希望 ${Math.round(want)} km/h (差 ${want-tgt>=0?"+":""}${Math.round(want-tgt)})<br><span class="text-cyan-300 text-xs">伴走車情報: ${clear?"対向車線 見通しよし":"⚠ 対向車・カーブ・町 ― 今は出られない (追い越すなら空くまで待つ)"}</span>`;
show("otp-pop",true); Snd.radioBeep();
this.timer=setTimeout(()=>this.answer(false),15000);
},
answer(go){
clearTimeout(this.timer); show("otp-pop",false);
const tm=this.team; this.active=false; this.team=null;
if(!tm) return;
if(go&&tm.status==="run"){ tm.otGo=true; tm.otT=0; tm.askCd=1e9;
Radio.push(`${tm.name} を追い越します。前方誘導車から対向車線へ出ます。`,"我々"); }
else { tm.askCd=180; Radio.push(`${tm.name} は追い越さず、後ろに付きます。`,"我々"); }
},
};
document.querySelectorAll("#touch-ui [data-tk]").forEach(b=>{
const k=b.dataset.tk;
const on=e=>{e.preventDefault();Input.keys[k]=true;};
const off=e=>{e.preventDefault();Input.keys[k]=false;};
b.addEventListener("pointerdown",on);
b.addEventListener("pointerup",off); b.addEventListener("pointerleave",off); b.addEventListener("pointercancel",off);
});
let toastTimer=null;
function escHtml(t){ return String(t).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
/* 旧配色 (ネオン) の色指定をテーマ色へ */
function themeColor(c){ c=String(c||"").toLowerCase();
 if(/#(34d399|10b981|22c55e|4ade80|6ee7b7)/.test(c)) return "#5cb85c";
 if(/#(f59e0b|fbbf24|fcd34d|eab308|facc15)/.test(c)) return "#f0812a";
 if(/#(ef4444|f87171|dc2626|fb7185|b91c1c)/.test(c)) return "#d23a2e";
 if(/#(fb923c|f97316|ea580c)/.test(c)) return "#f5b51c";
 return "#f5b51c"; }
/* 詳細パネル (TAB) の表示切替。状態はブラウザに保存 */
function toggleDetail(on){ const off=on==null?!document.body.classList.contains("detail-off"):!on; document.body.classList.toggle("detail-off",off); try{ localStorage.setItem("bwsc_detailOff2",off?"1":"0"); }catch(e){} }
{ let on=false; try{ on=localStorage.getItem("bwsc_detailOff2")==="0"; }catch(e){} if(!on) document.body.classList.add("detail-off"); }   /* 詳細パネルは既定で隠す (Tab で開く) */
function toast(msg,color="#22d3ee"){
const t=document.getElementById("toast");
t.innerHTML=msg; t.style.borderLeftColor=themeColor(color); t.style.opacity=1;
clearTimeout(toastTimer);
toastTimer=setTimeout(()=>t.style.opacity=0,3500);
}
const Input={ keys:{}, steer:0,
map: JSON.parse(localStorage.getItem("bwsc_wheelmap")||"null") ||
{ steer:{axis:0,inv:false}, accel:null, brake:null },
gamepadOK:false, gpSteer:0, gpThrottle:0, gpBrake:0, gpRegen:false,
};
/* 車体を透かす (T キー・スマホのボタン): カウルを半透明にして、足回り・車内の構造を見る */
function toggleXray(){ P.xray=!P.xray; Settings.save(); const b=document.getElementById("t-xray"); if(b) b.classList.toggle("on",!!P.xray);
 toast(P.xray?"車体を透かす: 足回り・車内が見えます (もう一度で戻す)":"車体を透かす: 切","#34d399"); }
/* キーの名前をそろえる: iPad などで日本語入力が有効だと、スペースや文字キーの e.key が "Process"・"Unidentified" になったり、
 古いブラウザでは "Spacebar" になる。そのときは物理的なキーの位置 (e.code) から決める */
function keyOf(e){
 const k=e.key||"", c=e.code||"";
 if(c==="Space"||k===" "||k==="Spacebar"||e.keyCode===32) return " ";
 if(k.length===1) return k.toLowerCase();
 if(/^(Process|Unidentified|Dead)$/.test(k)||e.isComposing){ if(/^Key[A-Z]$/.test(c)) return c.slice(3).toLowerCase(); if(/^Digit\d$/.test(c)) return c.slice(5); }
 return k.toLowerCase();
}
addEventListener("keydown",e=>{
const key=keyOf(e);
Input.keys[key]=true;
if(key===" "){ e.preventDefault(); const a=document.activeElement; if(a&&a!==document.body&&/^(BUTTON|A|SUMMARY)$/.test(a.tagName)) a.blur(); }   // 画面のボタンに触れたあとでも、スペースはブレーキ (ボタンを押さない)
if(e.key==="Escape"){ const ov=document.getElementById("map-ov"); if(ov&&ov.classList.contains("on")){ MapUI.toggle(false); return; } togglePause(); }
if(e.key==="Tab"&&running){ e.preventDefault(); toggleDetail(); }
if(key==="v") nextCam();
if(key==="g") cycleChart();
if(key==="m") StopMenu.open(true);
if(key==="p"&&Engine.st&&running) togglePower();
if(key==="z") toggleSignal(-1);
if(key==="c") toggleSignal(1);
if(key==="x") toggleSignal(2);
if(key==="q"&&running) document.getElementById("ask-panel").classList.toggle("hidden");
if(key==="b"&&running) boost();
if(key==="n"&&running) toggleGear();
if(key==="t"&&running) toggleXray();
if(e.key==="Backspace"&&Test.active){ e.preventDefault(); Test.retry(); }
});
addEventListener("keyup",e=>{ const key=keyOf(e); Input.keys[key]=false; if(key===" ") e.preventDefault(); });
addEventListener("blur",()=>{ for(const k in Input.keys) Input.keys[k]=false; });   // 他のアプリへ切り替えると keyup が来ないので、押しっぱなしにならないよう離す
function axisToPedal(gp,m){
if(!m||m.axis==null) return 0;
const raw=gp.axes[m.axis];
if(raw===undefined) return 0;
return clamp((raw-m.min)/((m.max-m.min)||1),0,1);
}
function pollGamepad(){
const gps=navigator.getGamepads?navigator.getGamepads():[];
let gp=typeof Pad!=="undefined"?Pad.device(gps):null;
if(!gp) for(const g of gps) if(g&&g.connected){ gp=g; break; }
const stat=document.getElementById("gamepad-status");
if(!gp){ Input.gamepadOK=false; if(stat) stat.textContent="未検出"; return; }
Input.gamepadOK=true;
if(stat) stat.textContent="✅ "+gp.id.slice(0,30);
const m=Input.map;
let st=gp.axes[m.steer.axis]||0; if(m.steer.inv) st=-st;
Input.gpSteer=clamp(st,-1,1);
Input.gpThrottle=m.accel?axisToPedal(gp,m.accel):0;
Input.gpBrake=m.brake?axisToPedal(gp,m.brake):0;
Input.gpRegen=gp.buttons[0]&&gp.buttons[0].pressed;
if(typeof Pad!=="undefined") Pad.read(gp);   // PS4 などのコントローラー: R2・L2 などをそのまま使う (js/pad.js)
if(Input.gpPad&&(gp.vr||Pad.preferPS&&Pad.isPS(gp))) return;   // ハンコン用の液晶・無線ボタンをパッドで二重発火させない
if(m.lcd!=null&&gp.buttons[m.lcd]){ const pr=gp.buttons[m.lcd].pressed; if(pr&&!Input._lcdPrev&&typeof Cockpit!=="undefined"&&typeof running!=="undefined"&&running) Cockpit.next(); Input._lcdPrev=pr; }   // 液晶のページ送り (押した瞬間だけ)
if(m.ptt!=null&&gp.buttons[m.ptt]&&typeof Voice!=="undefined"){ const pr=gp.buttons[m.ptt].pressed; if(pr!==!!Input._pttPrev){ if(pr&&typeof running!=="undefined"&&running&&typeof Tele!=="undefined"&&Tele.conns.length){ Voice.role="driver"; Voice.send=(x)=>Tele.all(x); Voice.press(); } else if(!pr) Voice.release(); } Input._pttPrev=pr; }   // 無線: 押している間だけ
}
function updateInput(dt){
pollGamepad();
const k=Input.keys, es=Engine.st;
if(Object.values(k).some(Boolean))window._lastAct=performance.now();
if(!es) return;
if(typeof Crew!=="undefined"&&Crew.busy()){ Input.steer=lerp(Input.steer,0,clamp(dt*6,0,1)); return; }   // 車外・乗降手順中は運転操作なし
const up=(k["w"]||k["arrowup"]||Input.gpPad&&Input.gpUp);
const dn=(k["s"]||k["arrowdown"]||Input.gpPad&&Input.gpDn);
if(up) es.throttleSet=clamp(es.throttleSet+0.35*dt,0,1);
if(dn) es.throttleSet=clamp(es.throttleSet-0.5*dt,0,1);
if(Input.gamepadOK&&Input.gpThrottle>0.03) es.throttleSet=Input.gpThrottle;
else if(Input.gpPad&&Input._gpThr) es.throttleSet=0;   // R2 を離したら惰行 (素早く離すと途中の値が残るため)
Input._gpThr=!!Input.gamepadOK&&Input.gpThrottle>0.03;
es.brakePhys=lerp(es.brakePhys,Math.max(k[" "]?1:0,Input.gpBrake||0),clamp(dt*10,0,1));
es.brakeRegen=lerp(es.brakeRegen,(k["r"]||Input.gpRegen)?1:0,clamp(dt*8,0,1));
const kbS=((k["a"]||k["arrowleft"])?-1:0)+((k["d"]||k["arrowright"])?1:0);
if(Input.gamepadOK&&Math.abs(Input.gpSteer)>0.02){
 // ハンコン (ペダルを割り当て済み) はそのまま。スティックは中央付近を細かく (小さく倒すと少しだけ切れる)
 /* ハンコン: 機器の回転角 (wheelDeg、G HUB などの設定) と実車のハンドルのロックからロックまで (carLockDeg) の比で、実車と同じ角度で切れる */
 const wd=Input.gpPad&&Input.gpWheel||P.wheelDeg, wk= (wd>0&&P.carLockDeg>0)? wd/P.carLockDeg : 1;
 const wheel=Input.gpPad? !!Input.gpWheel : !!Input.map.accel, g=Input.gpSteer, sIn= wheel? clamp(g*wk,-1,1) : Math.sign(g)*Math.pow(Math.abs(g),1.6);
 Input.steer=lerp(Input.steer,clamp(sIn,-1,1),clamp(dt*(wheel||VR.held?14:8),0,1)); Input.kbHold=0; Input.steerMode=wheel? "wheel" : "assist"; return; }
Input.steerMode="assist";   // ハンコン: 前輪の舵角はハンドルの角度に比例。キーボード・スティック: 速いほど切れ方を抑える (Tire.steerAngle)
/* キーボード: 人がハンドルを回す速さで切れていき、離すとタイヤの復元力で戻る。
 速いときは、押してすぐは車線変更くらいの切れ方 (横 G 約 0.3) まで。押し続けると限界まで切れる (緊急回避) */
const inTest=typeof Test!=="undefined"&&Test.active, v=Math.abs((inTest?Test.v:es.v)||0), aFull=steerFullAccel(v);
Input.kbHold= kbS!==0&&kbS===Input.kbDir? (Input.kbHold||0)+dt : 0; Input.kbDir=kbS;
const base=clamp(lerp(6.0,3.0,clamp((v-8)/12,0,1))/Math.max(aFull,0.01),0.12,1), auth=lerp(base,1,clamp((Input.kbHold-0.6)/1.2,0,1));
const tgt=kbS*auth, d=tgt-Input.steer, back=kbS===0||Math.sign(d)!==Math.sign(Input.steer)&&Input.steer!==0;
const rate= back? 2.2+clamp(v/12,0,2.2) : Math.max(0.5,auth*2.6);   // 戻りは速いほど強い (復元力)。切り込みは約 0.4 秒で狙いの角度
Input.steer=clamp(Input.steer+clamp(d,-rate*dt,rate*dt),-1,1);
}
/* ハンドルをいっぱいに切ったときの横加速度 [m/s²] (その速さでの限界) */
function steerFullAccel(v){ return typeof Tire!=="undefined"? Tire.fullAccel(Math.max(v,0.5)) : Math.max(v,0.5)*clamp(6.5/Math.max(v,4),0.12,1.0); }
let calibrating=null;
function openWheelConfig(){ show("wheel-config",true); { const g=document.getElementById("pad-guide"); if(g&&typeof Pad!=="undefined"&&Pad.on) g.open=true; } refreshWheelLabels(); }
function closeWheelConfig(){ show("wheel-config",false); }
function refreshWheelLabels(){
const m=Input.map, opt=document.getElementById("prefer-ps");
if(opt&&typeof Pad!=="undefined") opt.checked=Pad.preferPS;
document.getElementById("map-steer").textContent="軸"+m.steer.axis+(m.steer.inv?"(反転)":"");
document.getElementById("map-accel").textContent=m.accel?("軸"+m.accel.axis):"未設定";
document.getElementById("map-brake").textContent=m.brake?("軸"+m.brake.axis):"未設定";
{ const e=document.getElementById("map-lcd"); if(e) e.textContent=m.lcd!=null?("ボタン"+m.lcd):"未設定"; }
{ const e=document.getElementById("map-ptt"); if(e) e.textContent=m.ptt!=null?("ボタン"+m.ptt):"未設定"; }
}
function calibrate(kind){
const msg=document.getElementById("wheel-msg");
const gps=navigator.getGamepads?navigator.getGamepads():[];
let gp=null; for(const g of gps) if(g&&g.connected){gp=g;break;}
if(!gp){ msg.textContent="⚠ コントローラーが見つかりません。接続して一度ボタンを押してください。"; return; }
if(kind==="lcd"||kind==="ptt"){   // 液晶のページ送り / 無線 (押して話す) のボタン: 押されたボタンを覚える
 const nm=kind==="lcd"?"液晶のページ送り":"無線 (押して話す)";
 msg.textContent=`🕐 ${nm}に使うボタンを押してください`; const base=gp.buttons.map(b=>b.pressed), t0=performance.now();
 if(calibrating) clearInterval(calibrating);
 calibrating=setInterval(()=>{ const g=(navigator.getGamepads())[gp.index]; if(!g) return; const i=g.buttons.findIndex((b,k)=>b.pressed&&!base[k]);
  if(i>=0||performance.now()-t0>6000){ clearInterval(calibrating); calibrating=null;
   if(i<0){ msg.textContent="⚠ ボタンを検出できませんでした。"; return; }
   Input.map[kind]=i; localStorage.setItem("bwsc_wheelmap",JSON.stringify(Input.map)); msg.textContent=`✅ ボタン${i} を${nm}にしました`; refreshWheelLabels(); } },50);
 return; }
const base=[...gp.axes];
const label={steer:"ハンドルを左右いっぱいに回してください",accel:"アクセルペダルを一度奥まで踏んでください",brake:"ブレーキペダルを一度奥まで踏んでください"}[kind];
msg.textContent="🕐 "+label;
let maxDelta=0, foundAxis=-1, minV=1, maxV=-1;
const t0=performance.now();
if(calibrating) clearInterval(calibrating);
calibrating=setInterval(()=>{
const g=(navigator.getGamepads())[gp.index]; if(!g) return;
g.axes.forEach((v,i)=>{
const d=Math.abs(v-base[i]);
if(d>maxDelta&&d>0.35){ maxDelta=d; foundAxis=i; }
if(i===foundAxis){ minV=Math.min(minV,v); maxV=Math.max(maxV,v); }
});
if(performance.now()-t0>4000){
clearInterval(calibrating); calibrating=null;
if(foundAxis<0){ msg.textContent="⚠ 動きを検出できませんでした。"; return; }
if(kind==="steer") Input.map.steer={axis:foundAxis,inv:false};
else Input.map[kind]={axis:foundAxis,min:base[foundAxis],max:(Math.abs(maxV-base[foundAxis])>Math.abs(minV-base[foundAxis]))?maxV:minV};
localStorage.setItem("bwsc_wheelmap",JSON.stringify(Input.map));
msg.textContent=`✅ 軸${foundAxis} に割り当てました`;
refreshWheelLabels();
}
},50);
}
/* ============ ① モード設定 ============ */

/* 視点の切り替え (V キー・画面のカメラのボタン): 後ろから → 近くから → 運転席 → 後ろを見る → リプレイ */
function nextCam(){ if(VR.on()){ VR.recenter(); return; }   /* VR は運転席だけ: 頭の位置の合わせ直し */ View.cam=(View.cam+1)%5; if(View.rp) View.rp.i=-1; if(typeof toast==="function") toast("視点: "+["後ろから","近くから","運転席","後ろを見る","リプレイ (中継)"][View.cam],"#9aa3b2"); }
