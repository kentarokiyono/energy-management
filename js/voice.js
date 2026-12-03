"use strict";
/* ============ 声の無線 (押して話す) ============
 テレメトリのつなぎ (端末どうしのデータの通り道 / 同じ PC は BroadcastChannel) に声のかけらを流す。全員が 1 つのチャンネル。
 ・送る: 押している間、マイクの音を 16 kHz・16 bit に落とし、約 100 ms ごとに {t:"vox",role,seq,pcm,end} で送る
 ・ドライバーの PC が中継: 監視端末から来た声はドライバーが聞き、ほかの監視端末へ回す。ドライバーの声は全員へ
 ・受ける: 少し貯めてから続けて鳴らす。300〜3000 Hz に絞って少しひずませ、無線らしく。
   ドライバーからの送り始めだけ、先に「ピロリ」(F1 の無線のように)。ほかの役割は鳴らさない
 ・押すボタン: ドライバー = H キー / ハンコンのボタン (割当)。監視画面 = 「押して話す」ボタン / スペースキー (監督は聞くだけ) */
const Voice={
 RATE:16000, ctx:null, mic:null, node:null, on:false, seq:0, role:"driver", send:null, play0:{}, rx:0,
 audio(){ if(!this.ctx){ const C=window.AudioContext||window.webkitAudioContext; if(!C) return null; this.ctx=new C(); } if(this.ctx.state==="suspended") this.ctx.resume(); return this.ctx; },
 /* WebKit か: iPhone・iPad のブラウザすべて (Chrome = CriOS・Firefox・Edge も中身は Safari) と Mac の Safari */
 webkit(u=navigator.userAgent){ return /iPhone|iPad|iPod/.test(u)||(/Macintosh/.test(u)&&navigator.maxTouchPoints>1)||(/Safari/.test(u)&&!/Chrome|Chromium|Edg|Android|Firefox/.test(u)); },
 async micUp(){
  if(this.node) return true; let ctx=this.audio();
  if(!ctx||!navigator.mediaDevices||!ctx.audioWorklet){   // マイク・音の処理は https (または localhost) のページでしか使えない
   if(typeof toast==="function") toast(window.isSecureContext===false? "マイクは https のページでしか使えません (http で開いています)。公開のサイト、または localhost で開いてください" : "この端末・ブラウザではマイクを使えません","#f59e0b",6000);
   return false; }
  try{ const st=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
   // Safari・iPhone のブラウザ: 音の仕組みの速さ (sampleRate) がマイクと違うと、マイクの音が無音になる。マイクの速さで作り直す
   const sr=(st.getAudioTracks()[0]&&st.getAudioTracks()[0].getSettings&&st.getAudioTracks()[0].getSettings().sampleRate)||0, safari=this.webkit();
   if(safari&&sr&&ctx.sampleRate!==sr){ try{ ctx.close(); }catch(_){} const C=window.AudioContext||window.webkitAudioContext; this.ctx=new C({sampleRate:sr}); this._ws=null; this.play0={}; ctx=this.ctx; if(ctx.state==="suspended") ctx.resume(); }
   await ctx.audioWorklet.addModule("js/voice-worklet.js?v=2");   // 別ファイル (サイトの決まりで blob の読み込みは不可)
   const src=ctx.createMediaStreamSource(st), node=new AudioWorkletNode(ctx,"vox-tap"); src.connect(node);
   const mute=ctx.createGain(); mute.gain.value=0; node.connect(mute); mute.connect(ctx.destination);   // 処理を動かすため (音は出さない)
   node.port.onmessage=(e)=>{ if(this.on&&this.send){ this.send({t:"vox",role:this.role,seq:this.seq++,pcm:e.data}); this.meter("tx",this.role,e.data); } };
   this.mic=st; this.node=node; return true; }
  catch(e){ if(typeof toast==="function") toast("マイクを使えません: "+escHtml(String(e.message||e)).slice(0,60),"#f59e0b"); return false; } },
 /* 押した / 離した */
 async press(){ if(this.on||!this.send) return; this.on=true; this.seq=0; const first=!this.node; const ok=await this.micUp(); if(!ok){ this.on=false; return; }
  if(!this.on){ if(first&&typeof toast==="function") toast("マイクの準備ができました。押している間、話せます","#16a34a"); return; }   // 初めて押したときはマイクの許可を聞く間に指が離れることが多い
  this.node.port.postMessage(true); this.ui(true); },
 release(){ if(!this.on) return; this.on=false; if(this.node) this.node.port.postMessage(false); if(this.send) this.send({t:"vox",role:this.role,seq:this.seq++,end:1}); this.ui(false); },
 ui(on){ const b=document.getElementById("mon-ptt"); if(b) b.classList.toggle("on",on); },
 /* 受けた声のかけらを鳴らす */
 play(d){
  if(!d||d.t!=="vox") return; const ctx=this.audio(); if(!ctx) return; const who=d.role||"?";
  if(d.end){ this.play0[who]=null; this.label(null); return; }
  if(!(d.pcm instanceof ArrayBuffer)) return; const pcm=new Int16Array(d.pcm); if(!pcm.length) return;
  const now=ctx.currentTime; let st=this.play0[who];
  if(!st||st.t<now-0.3){ st=this.play0[who]={t:now+0.15}; if(who==="driver"&&d.seq===0) st.t=this.beep(now+0.02)+0.05; }   // 話し始め: 少し貯めてから (ドライバーなら先に「ピロリ」)
  const R=ctx.sampleRate, n=Math.max(1,Math.round(pcm.length*R/this.RATE)), b=ctx.createBuffer(1,n,R), f=b.getChannelData(0);   // 16 kHz → 端末の速さ (Safari は 16 kHz の音を作れない)
  for(let i=0;i<n;i++){ const x=i*this.RATE/R, k=Math.floor(x), t=x-k, a=pcm[Math.min(k,pcm.length-1)], c=pcm[Math.min(k+1,pcm.length-1)]; f[i]=(a+(c-a)*t)/32768; }
  this.meter("rx",who,d.pcm);
  const s=ctx.createBufferSource(); s.buffer=b; const hp=ctx.createBiquadFilter(); hp.type="highpass"; hp.frequency.value=300; const lp=ctx.createBiquadFilter(); lp.type="lowpass"; lp.frequency.value=3000;
  const ws=this._ws||(this._ws=(()=>{ const w=ctx.createWaveShaper(), n=1024, c=new Float32Array(n); for(let i=0;i<n;i++){ const x=i/(n-1)*2-1; c[i]=Math.tanh(2.2*x)/Math.tanh(2.2); } w.curve=c; w.connect(ctx.destination); return w; })());
  const g=ctx.createGain(); g.gain.value=1.4; s.connect(hp); hp.connect(lp); lp.connect(g); g.connect(ws);
  s.start(st.t); st.t+=b.duration; this.rx++; },
 /* 「ピロリ」: 短い 2 音。鳴り終わる時刻を返す */
 beep(t){ const ctx=this.ctx; for(const [f,dt] of [[1250,0],[1900,0.075]]){ const o=ctx.createOscillator(), g=ctx.createGain(); o.type="sine"; o.frequency.value=f; g.gain.setValueAtTime(0,t+dt); g.gain.linearRampToValueAtTime(0.25,t+dt+0.01); g.gain.linearRampToValueAtTime(0,t+dt+0.07); o.connect(g); g.connect(ctx.destination); o.start(t+dt); o.stop(t+dt+0.08); } return t+0.16; },
 /* 音量の表示 (送る声・受けた声): 監視画面は「押して話す」の上、ドライバーは画面の下の小さな表示。どこで無音になっているか分かるように */
 meter(dir,who,buf){ let s=0; const a=new Int16Array(buf); for(let i=0;i<a.length;i+=4) s+=a[i]*a[i]; const rms=Math.sqrt(s/Math.max(1,a.length/4))/32768, db=20*Math.log10(Math.max(rms,1e-5)), lv=clamp(Math.round((db+60)/10),0,5);
  const N={driver:"ドライバー",base:"戦略",lead:"前方誘導車",chase:"後方追走車"}, txt=`🎙 ${dir==="tx"?"送信":"受信 "+(N[who]||who)} ${"▮".repeat(lv)}${"▯".repeat(5-lv)}`;
  let el=document.getElementById("mon-vox");
  if(!el){ el=document.getElementById("vox-hud"); if(!el){ el=document.createElement("div"); el.id="vox-hud"; el.style.cssText="position:fixed;left:50%;bottom:90px;transform:translateX(-50%);z-index:70;padding:4px 10px;border-radius:6px;background:rgba(0,0,0,.6);color:#fff;font:13px sans-serif;pointer-events:none"; document.body.appendChild(el); } }
  el.textContent=txt; el.style.visibility="visible"; clearTimeout(this._lt); this._lt=setTimeout(()=>{ el.style.visibility="hidden"; },600); },
 label(who){ const el=document.getElementById("mon-vox"); if(!el) return; const N={driver:"ドライバー",base:"戦略",lead:"前方誘導車",chase:"後方追走車"};
  clearTimeout(this._lt); if(who){ el.textContent="🎙 "+(N[who]||who); el.style.visibility="visible"; this._lt=setTimeout(()=>{ el.style.visibility="hidden"; },600); } else el.style.visibility="hidden"; },
};
/* ドライバー: H キーを押している間 (R は回生・F は降車) (ゲームを走っているとき・テレメトリがつながっているとき) */
addEventListener("keydown",e=>{ if(e.repeat||(e.key||"").toLowerCase()!=="h") return; if(typeof Monitor!=="undefined"&&Monitor.wanted&&Monitor.wanted()) return; if(typeof running!=="undefined"&&running&&typeof Tele!=="undefined"&&Tele.conns.length){ Voice.role="driver"; Voice.send=(m)=>Tele.all(m); Voice.press(); } });
addEventListener("keyup",e=>{ if((e.key||"").toLowerCase()==="h") Voice.release(); });
