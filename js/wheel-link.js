"use strict";
/* ============ ハンコンを別の PC から送る (PC → VR ヘッドセット) ============
 Quest はハンコン (G29 など) を直接つなげないので、PC につないだハンコンの入力を、無線の回線ごしに送って運転する。
 ・PC 側 (host): 番号を出して待つ。ハンドル・ペダル・ボタンを約 8 ms ごとに読み、変わったら (変わらなくても 0.1 秒ごとに) 送る。
   ヘッドセット側から来た反力を WebHID でハンコンへ出す。0.3 秒届かなければ力を切る
 ・ヘッドセット側 (link): 番号を入れてつなぐ。届いた入力を、標準配置のゲームパッドの形 (gp) にして Pad に渡す。
   0.8 秒届かなければ「抜けた」とみなして一時停止し (Pad.lost)、つなぎ直しを続ける
 通信はテレメトリと同じ (js/telemetry.js の TeleNet: WebRTC で端末どうしを直接つなぐ。相手探しだけ PeerJS のサーバー)。
 つなげるのは 1 台だけ。つながっている間は、ほかの端末からの接続を断る */
const WheelLink={
 PRE:"bwscwl-", KEY:"bwsc_wl_no", DEAD:800,
 /* ---------- 読み取り (PC 側) ----------
  G29 / G27 の並び (Windows の Chrome / Edge): 軸 0 ハンドル・2 アクセル・5 ブレーキ (離すと +1、踏むと -1)・9 十字。割り当て済みならそちらを使う
  ボタン → 標準配置: × □ ○ △・右 / 左パドル・R2・L2・SHARE・OPTIONS・R3・L3 */
 BTN:[0,2,1,3,5,4,null,null,8,9,11,10], ACC:{axis:2,min:1,max:-1}, BRK:{axis:5,min:1,max:-1}, seen:{},
 isG(g){ return /c24f|c29b|\bG2[79]\b/i.test(g.id||""); },
 pick(){ const L=[...(navigator.getGamepads?navigator.getGamepads():[])].filter(g=>g&&g.connected&&g.mapping!=="standard"); return L.find(g=>this.isG(g))||L.find(g=>/wheel|racing|driving|046d/i.test(g.id||""))||L[0]||null; },
 read(g){
  const m=Input.map, G=this.isG(g), S=this.seen[g.index]||(this.seen[g.index]=new Set());
  g.axes.forEach((v,i)=>{ if(v!==0) S.add(i); });   // 一度も動いていない軸は 0 と読める (ペダルなら半分踏んだ値)。動くまでは離しているとみなす
  const ped=(c)=>c&&S.has(c.axis)? clamp((g.axes[c.axis]-c.min)/((c.max-c.min)||1),0,1) : 0, a=m.accel||(G?this.ACC:null), b=m.brake||(G?this.BRK:null);
  let k=0; g.buttons.forEach((x,i)=>{ const to=this.BTN[i]; if(to!=null&&(x.pressed||x.value>0.5)) k|=1<<to; });
  if(m.lcd!=null&&g.buttons[m.lcd]&&g.buttons[m.lcd].pressed) k|=1<<2;
  if(S.has(9)&&g.axes[9]<=1.01){ const d=Math.round((g.axes[9]+1)*3.5)&7; if(d===7||d<=1) k|=1<<12; if(d>=1&&d<=3) k|=1<<15; if(d>=3&&d<=5) k|=1<<13; if(d>=5&&d<=7) k|=1<<14; }   // 十字: 上から右回りに 8 方向
  const r=(x)=>Math.round(x*1e4)/1e4;
  return {h:r(clamp((g.axes[m.steer.axis]||0)*(m.steer.inv?-1:1),-1,1)),t:r(ped(a)),b:r(ped(b)),k,d:P.wheelDeg>0?P.wheelDeg:900,ped:!!(a&&b)}; },
 /* ---------- PC 側 ---------- */
 hp:null, hc:null, no:"", seq:0, hseen:0, ftT:0, try0:0,
 async host(){
  if(this.hp) return; this.st("h","準備しています…"); this.hp={destroy(){}}; this.ui();
  try{ await TeleNet.load(); }catch(e){ this.hp=null; this.st("h","通信の部品を読み込めませんでした"); this.ui(); return; }
  if(!this.hp) return;
  let no=localStorage.getItem(this.KEY)||""; if(!/^\d{6}$/.test(no)||this.try0>4){ no=String(100000+crypto.getRandomValues(new Uint32Array(1))[0]%900000); this.try0=0; } this.no=no; localStorage.setItem(this.KEY,no);
  const p=new Peer(this.PRE+no,TeleNet.opts()); this.hp=p;
  p.on("open",()=>{ this.try0=0; this.st("h","ヘッドセットからの接続を待っています"); this.ui(); });
  p.on("connection",(c)=>this.accept(c));
  p.on("error",(e)=>{ const t=String(e&&e.type||e); if(this.hp!==p) return;
   if(t==="unavailable-id"){ this.try0++; this.hp=null; try{ p.destroy(); }catch(x){} this.tK=performance.now(); return; }   // 開き直した直後は前の番号がまだ残っている。続くなら新しい番号にする
   this.st("h","通信エラー: "+t.slice(0,40)); });
  this.hw=true; this.tK=performance.now(); clearInterval(this.hi); this.hi=setInterval(()=>this.pump(),8);
  try{ if(navigator.wakeLock) this.lock=await navigator.wakeLock.request("screen"); }catch(e){} },   // 画面が消えるとブラウザが止まる
 /* 相手探しのサーバーと切れているとき: 3 秒ごとにつなぎ直す。運転中の接続はそのまま残す */
 keep(now){ const p=this.hp; if(p&&(p.open||!p.on)){ this.tK=now; return; } if(now-(this.tK||0)<3000) return; this.tK=now;
  if(p&&this.hc&&this.hc.open&&now-this.hseen<2500){ try{ if(p.disconnected) p.reconnect(); }catch(e){} return; }
  this.hp=null; if(p) try{ p.destroy(); }catch(e){} this.host(); },
 accept(c){
  if(this.hc&&this.hc.open&&performance.now()-this.hseen<2500){ c.on("open",()=>c.close()); return; }
  if(this.hc) try{ this.hc.close(); }catch(e){}
  this.hc=c; this.hseen=performance.now(); this.last="";
  c.on("open",()=>{ this.hseen=performance.now(); this.st("h","つながりました。このタブを開いたままにしてください"); });
  c.on("data",(d)=>{ if(this.hc!==c||!d||typeof d!=="object") return; this.hseen=performance.now();
   if(Number.isFinite(d.p)) this.out(c,{e:d.p});
   if(Number.isFinite(d.f)){ this.ftT=performance.now(); FFB.torque(clamp(d.f,-1,1)); } });
  c.on("close",()=>{ if(this.hc===c){ this.hc=null; this.relax(); this.st("h","切れました。つなぎ直しを待っています"); } }); },
 out(c,m){ try{ if(c&&c.open) c.send(m); }catch(e){} },
 relax(){ if(this.ftT){ this.ftT=0; FFB.torque(0,true); } },
 pump(){ const now=performance.now(); window._lastAct=now;   // 待っている間に、放置のデモを始めない
  if(this.ftT&&now-this.ftT>300) this.relax();
  this.keep(now);
  const g=this.pick(), s=g?this.read(g):null; this.cur=s;
  if(now-(this.ut||0)>60){ this.ut=now; this.meter(g,s); }
  if(!s||!this.hc) return; const k=JSON.stringify(s); if(k===this.last&&now-(this.lt||0)<100) return; this.last=k; this.lt=now;
  this.out(this.hc,Object.assign({n:++this.seq,ff:FFB.hid&&!FFB.hid.remote?1:0},s)); },
 unhost(){ this.hw=false; clearInterval(this.hi); this.relax(); const c=this.hc, p=this.hp; this.hc=this.hp=null; if(c) try{ c.close(); }catch(e){} if(p) try{ p.destroy(); }catch(e){}   // 先に手放す (「切れた」の知らせで、つなぎ直さないように)
  if(this.lock) try{ this.lock.release(); }catch(e){} this.lock=null; this.st("h","停止中"); this.ui(); },
 /* ---------- ヘッドセット側 ---------- */
 want:false, lp:null, lc:null, s:null, n0:0, tR:0, tC:0, rtt:null, KEY2:"bwsc_wl_to",
 async link(no){ no=String(no||"").replace(/[^\d]/g,""); if(!/^\d{6}$/.test(no)){ this.st("l","6 桁の番号を入れてください"); return; }
  this.unlink(); this.want=true; this.to=no; localStorage.setItem(this.KEY2,no); this.st("l","つないでいます…"); this.ui();
  try{ await TeleNet.load(); }catch(e){ this.want=false; this.st("l","通信の部品を読み込めませんでした"); this.ui(); return; }
  this.dial(); clearInterval(this.li); this.li=setInterval(()=>this.beat(),500); },
 dial(){ if(!this.want) return; this.tD=performance.now();
  if(this.lp) try{ this.lp.destroy(); }catch(e){} const p=this.lp=new Peer(TeleNet.opts());   // 毎回新しく探す (古いサーバーに残ったままだと、相手が見つからない)
  p.on("error",(e)=>{ if(this.lp!==p||this.live()) return; const t=String(e&&e.type||e); this.st("l",t==="peer-unavailable"?"PC が見つかりません。番号と、PC の画面を確かめてください":"通信エラー: "+t.slice(0,40)); });
  const go=()=>{ if(!this.want||this.lp!==p) return; const c=this.lc=p.connect(this.PRE+this.to,{reliable:false,serialization:"json"}); this.n0=0;
   c.on("data",(d)=>{ if(this.lc===c) this.recv(d); }); };
  p.once("open",go); },
 beat(){ const now=performance.now(); if(this.lc&&this.lc.open) this.out(this.lc,{p:now});
  if(!this.live()&&now-this.tR>3000&&now-this.tD>6000){ this.st("l","つなぎ直しています…"); this.dial(); } },
 recv(d){ if(!d||typeof d!=="object") return; const now=performance.now();
  if(Number.isFinite(d.e)){ const r=now-d.e; this.rtt=this.rtt==null? r : this.rtt+(r-this.rtt)*0.2; this.st("l",`つながりました (往復の遅れ 約 ${Math.round(this.rtt)} ms)`); return; }
  if(!(d.n>this.n0)||![d.h,d.t,d.b,d.k].every(Number.isFinite)) return;   // 順番が前後して届いた古い値は捨てる
  const first=!this.live(); this.n0=d.n; this.tR=now; this.s={h:clamp(d.h,-1,1),t:clamp(d.t,0,1),b:clamp(d.b,0,1),k:d.k|0,d:clamp(+d.d||900,90,1080)};
  if(d.ff&&!FFB.hid) FFB.hid=this.vh; else if(!d.ff&&FFB.hid===this.vh) FFB.hid=null;
  if(first){ toast("🎮 PC のハンコンとつながりました","#34d399"); if(VR.on()) VR.use=false; } },
 /* 反力の出口: FFB.torque がハンコンの代わりにここへ渡す */
 vh:{remote:true,fT:0,f0:0,async close(){},torque(T,force){ const now=performance.now(), W=WheelLink; T=Math.round(T*200)/200; if(!force&&(now-this.fT<8||T===this.f0&&now-this.fT<100)) return; this.fT=now; this.f0=T; W.out(W.lc,{f:T}); }},
 live(){ return !!this.s&&this.want&&performance.now()-this.tR<this.DEAD; },
 /* Pad に渡すゲームパッド。場面の作り直しなどで処理が止まった直後は、届いた分を読み終えるまで切れたとみなさない */
 gp(){ if(!this.want||!this.s) return null; const now=performance.now(); if(now-this.tC>300) this.gr=now+500; this.tC=now;
  if(!this.live()&&(now>(this.gr||0)||now-this.tR>2500)) return null;
  const s=this.s, b=Array.from({length:17},(_,i)=>{ const v=i===7?s.t:i===6?s.b:(s.k>>i)&1; return {value:v,pressed:v>0.5}; }), D=(i)=>b[i].value, crew=Pad.crew();
  return {id:"PlayStation wheel (PC)",index:"wl",remote:true,connected:true,mapping:"standard",hand:s.h,deg:s.d,axes:[crew?D(15)-D(14):0,crew?D(13)-D(12):0,0,0],buttons:b}; },
 /* いまこのハンコンで運転しているか (VR のコントローラーを触っていない) */
 driving(){ return this.live()&&!(VR.on()&&VR.use); },
 unlink(){ this.want=false; clearInterval(this.li); if(FFB.hid===this.vh){ this.vh.torque(0,true); FFB.hid=null; } if(this.lc) try{ this.lc.close(); }catch(e){} if(this.lp) try{ this.lp.destroy(); }catch(e){} this.lc=this.lp=this.s=null; this.rtt=null; this.st("l","停止中"); this.ui(); },
 /* ---------- 画面 ---------- */
 st(k,s){ const e=document.getElementById("wl-"+k+"-st"); if(e){ const t=I18N.t(s); if(e.textContent!==t) e.textContent=t; } },
 ui(){ const on=(id,v)=>{ const e=document.getElementById(id); if(e) e.style.display=v?"":"none"; }; on("wl-h-go",!this.hp); on("wl-h-stop",!!this.hp); on("wl-h-live",!!this.hp); on("wl-l-go",!this.want); on("wl-l-stop",this.want);
  const n=document.getElementById("wl-no"); if(n) n.textContent=this.hp&&this.hp.open?this.no.replace(/(\d{3})/,"$1 "):"――"; },
 meter(g,s){ if(!Pad.vis("wl-dlg")) return; const w=(id,x)=>{ const e=document.getElementById(id); if(e) e.style.width=Math.round(x*100)+"%"; }, h=document.getElementById("wl-m-h");
  if(h) h.style.left=(s?50+s.h*50:50)+"%"; w("wl-m-t",s?s.t:0); w("wl-m-b",s?s.b:0);
  this.st("d",!g?"ハンコンが見つかりません。つないで、どれかのボタンを押してください":!s.ped?"ペダルが未設定です。「割り当て」で設定してください":document.hidden?"このタブを前に出してください":(g.id||"").slice(0,40));
  this.st("f",FFB.hid&&!FFB.hid.remote?"反力: 使えます":"反力: まだ有効にしていません"); },
 panel(){ const d=document.getElementById("wl-dlg"); if(d.parentElement!==document.body) document.body.appendChild(d);
  document.getElementById("wl-host").style.display=VR.headset()?"none":""; const i=document.getElementById("wl-in"); if(!i.value) i.value=localStorage.getItem(this.KEY2)||""; show("wl-dlg",true); this.ui(); },
};
