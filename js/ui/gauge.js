"use strict";
/* ============ 下中央のメーター (GT 風): 上 = 速度・ギア・走行状態のパネルとウインカー、左 = 速度計と SOC、右 = スロットル (POWER)・ブレーキと回生 (REGEN) ============
 速度計: 外周の白い弧が速度 (0〜VMAX km/h)。制限速度に赤い目盛り、超えた分の弧は赤。内側の小さな弧が SOC (E〜F)。
 右: 左半分 = スロットル開度、右半分 = ブレーキ (回生と物理の大きい方)。どちらも下から上へ 64 目。
 パネル上端の帯: 速度 / 制限速度 (超えると赤)。
 updateHUD (js/hud.js) から毎回 Gauge.update(es) を呼ぶ */
const Gauge={
 C:110, A0:135, VMAX:140, R_SP:100, R_PED:100, P0:140, PED:138, NSEG:64, GAP:0.7,   // 角度は 12 時から時計回り [°]。速度は -135〜+135、ペダルは ±140 から上へ 138° を 64 目に
 SC:[110,152], R_SOC:30,   // SOC の小さな弧 (中心・半径)。-90〜+90
 CRUISE_S:5, CRUISE_KMH:3,   // 巡航: 前の 5 秒 (実時間) の速度が今と ±3 km/h 以内
 el:null, last:{}, hist:[],
 pt(a,r,c){ const t=a*Math.PI/180, [cx,cy]=c||[this.C,this.C]; return [cx+r*Math.sin(t),cy-r*Math.cos(t)]; },
 /* a0 → a1 の弧 (a1 > a0 なら時計回り) */
 arc(a0,a1,r,c){ if(Math.abs(a1-a0)<0.01) return ""; const [x0,y0]=this.pt(a0,r,c), [x1,y1]=this.pt(a1,r,c);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${Math.abs(a1-a0)>180?1:0} ${a1>a0?1:0} ${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 tick(a,r0,r1,c){ const [x0,y0]=this.pt(a,r0,c), [x1,y1]=this.pt(a,r1,c); return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 /* ペダルの目: 下 (±P0) から上へ i 番目 */
 seg(side,i){ const w=this.PED/this.NSEG, a=this.P0-w*i, b=a-w+this.GAP; return side<0? this.arc(-a,-b,this.R_PED) : this.arc(b,a,this.R_PED); },
 kmhA(v){ return -this.A0+2*this.A0*Math.max(0,Math.min(1,v/this.VMAX)); },
 txt(a,r,s,cls){ const [x,y]=this.pt(a,r); return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" class="${cls}">${s}</text>`; },
 svgSpeed(){
  let tk="", tj="", nums="";
  for(let v=0;v<=this.VMAX;v+=10){ const a=this.kmhA(v); if(v%20) tk+=this.tick(a,94,90); else { tj+=this.tick(a,95,86); nums+=this.txt(a,76,v,"g-n"); } }
  const S=this.SC, R=this.R_SOC;
  return `<svg viewBox="0 0 220 220" class="g-dial g-l" aria-label="速度">
<circle cx="110" cy="110" r="108" class="g-disc"/>
<path d="${this.arc(-this.A0,this.A0,this.R_SP)}" class="g-ring"/><path id="gg-sp" class="g-spf"/><path id="gg-spo" class="g-spo"/>
<path d="${tk}" class="g-tk"/><path d="${tj}" class="g-tj"/>${nums}<path id="gg-lim" class="g-lim"/>
<text x="110" y="62" class="g-u">km/h</text>
<path d="${this.arc(-90,90,R,S)}" class="g-socbg"/><path id="gg-soc" class="g-socf"/>
<path d="${this.tick(-90,R-5,R+5,S)+this.tick(90,R-5,R+5,S)}" class="g-tj"/>
<text x="${S[0]-R-10}" y="${S[1]+4}" class="g-ef">E</text><text x="${S[0]+R+10}" y="${S[1]+4}" class="g-ef">F</text>
<text id="gg-soct" x="110" y="${S[1]-2}" class="g-soct">100</text><text x="110" y="${S[1]+12}" class="g-u2">SOC %</text>
<text id="gg-limt" x="110" y="204" class="g-limt"></text>
</svg>`;
 },
 svgPedal(){
  const segs=(side)=>[...Array(this.NSEG)].map((_,i)=>`<path d="${this.seg(side,i)}"/>`).join("");
  let tk="", nums="";
  for(let k=0;k<=4;k++){ const a=this.P0-this.PED*k/4; tk+=this.tick(-a,92,86)+this.tick(a,92,86); if(k===0||k===2) nums+=this.txt(-a,76,25*k,"g-n")+this.txt(a,76,25*k,"g-n"); }
  nums+=this.txt(0,76,100,"g-n");
  return `<svg viewBox="0 0 220 220" class="g-dial g-r" aria-label="スロットルと回生">
<circle cx="110" cy="110" r="108" class="g-disc"/>
<g id="gg-pw" class="g-pw">${segs(-1)}</g><g id="gg-rg" class="g-rg">${segs(1)}</g>
<path d="${tk}" class="g-tj"/>${nums}
<text x="110" y="62" class="g-u">POWER · REGEN %</text>
<text id="gg-thr" x="84" y="150" class="g-pc">0</text><text id="gg-brk" x="136" y="150" class="g-pc">0</text>
<text x="84" y="164" class="g-u2">THR</text><text x="136" y="164" class="g-u2">BRK</text>
<path d="M110 132V170" class="g-div"/>
</svg>`;
 },
 arrow(dir){ return `<svg viewBox="0 0 24 24" class="g-wk" id="gg-w${dir<0?"l":"r"}"><path d="${dir<0?"M3 12L13 3V8H21V16H13V21Z":"M21 12L11 3V8H3V16H11V21Z"}"/></svg>`; },
 build(){
  const host=document.getElementById("hud-gauge"); if(!host) return null;
  host.innerHTML=`${this.svgSpeed()}${this.svgPedal()}
<div class="g-pan"><div class="g-bar"><i id="gg-bar"></i></div>
<div class="g-row"><div class="g-spd"><b id="gg-spd">0</b><span>km/h</span></div><div class="g-sep"></div>
<div class="g-gr"><b id="gg-gear">D</b><span id="gg-st" class="g-st">STOP</span></div></div></div>
${this.arrow(-1)}${this.arrow(1)}`;
  const $=(id)=>host.querySelector("#"+id);
  return {sp:$("gg-sp"),spo:$("gg-spo"),lim:$("gg-lim"),limt:$("gg-limt"),bar:$("gg-bar"),pw:[...$("gg-pw").children],rg:[...$("gg-rg").children],spd:$("gg-spd"),gear:$("gg-gear"),st:$("gg-st"),thr:$("gg-thr"),brk:$("gg-brk"),soc:$("gg-soc"),soct:$("gg-soct"),wl:$("gg-wl"),wr:$("gg-wr")};
 },
 /* 巡航か: 前の 5 秒 (実時間) の速度がどれも今と ±3 km/h 以内 (5 秒ぶんの記録があるときだけ) */
 cruising(kmh){
  const now=performance.now(), H=this.hist; H.push([now,kmh]);
  while(H.length>2&&now-H[1][0]>this.CRUISE_S*1000) H.shift();
  if(now-H[0][0]<this.CRUISE_S*1000*0.95) return false;
  for(const [,v] of H) if(Math.abs(v-kmh)>this.CRUISE_KMH) return false;
  return true;
 },
 /* 走行状態: 後退・停車 (充電中)・回生・ブレーキ・巡航・加減速中は ECO / POWER */
 state(es){
  const cr=this.cruising(es.v*3.6);
  if(es.gear==="R") return "REVERSE";
  if(es.v<0.3) return (es.stopTimer>0||es.camp)&&es.lastSolar>5? "CHARGE" : "STOP";
  if(es.brakeRegen>0.1) return "REGEN";
  if(es.brakePhys>0.1) return "BRAKE";
  if(cr) return "CRUISE";
  return es.powerMode? "POWER" : "ECO";
 },
 nlit(f){ return f>0.005? Math.max(1,Math.round(f*this.NSEG)) : 0; },
 lit(list,n){ list.forEach((p,i)=>p.classList.toggle("on",i<n)); },
 set(k,v,fn){ if(this.last[k]!==v){ this.last[k]=v; fn(v); } },
 update(es){
  if(!this.el){ this.el=this.build(); if(!this.el) return; }
  const E=this.el, soc=Math.max(0,Math.min(1,es.soc)), thr=Math.max(0,Math.min(1,es.throttleSet||0)), bk=Math.max(0,Math.min(1,Math.max(es.brakePhys||0,es.brakeRegen||0)));
  const kmh=Math.abs(es.v)*3.6, lim=typeof speedLimitAt==="function"? speedLimitAt(es.km) : null;
  this.set("lim",lim,v=>{ E.lim.setAttribute("d",v==null?"":this.tick(this.kmhA(v),this.R_SP-9,this.R_SP+6)); E.limt.textContent=v==null?"":"LIMIT "+v; });
  this.set("sp",Math.round(kmh*2)+"/"+lim,()=>{ const a=this.kmhA(kmh), al=lim==null? this.A0 : this.kmhA(lim);
   E.sp.setAttribute("d",this.arc(-this.A0,Math.min(a,al),this.R_SP)); E.spo.setAttribute("d",a>al? this.arc(al,a,this.R_SP) : "");
   const f=lim? kmh/lim : 0; E.bar.style.width=(Math.min(1,f)*100).toFixed(1)+"%"; E.bar.classList.toggle("ov",f>1.005); });
  this.set("pw",this.nlit(thr),n=>this.lit(E.pw,n));
  this.set("rg",this.nlit(bk),n=>this.lit(E.rg,n));
  this.set("thr",Math.round(thr*100),v=>{ E.thr.textContent=v; });
  this.set("brk",Math.round(bk*100),v=>{ E.brk.textContent=v; });
  this.set("spd",Math.round(kmh),v=>{ E.spd.textContent=v; });
  this.set("gear",es.gear==="R"?"R":"D",v=>{ E.gear.textContent=v; E.gear.classList.toggle("rev",v==="R"); });
  this.set("st",this.state(es),v=>{ E.st.textContent=v; E.st.className="g-st s-"+v.toLowerCase(); });
  this.set("soc",Math.round(soc*400),()=>{ E.soc.setAttribute("d",this.arc(-90,-90+180*soc,this.R_SOC,this.SC)); E.soc.classList.toggle("low",soc<0.15); });
  this.set("soct",P.infiniteBattery?"∞":String(Math.round(soc*100)),v=>{ E.soct.textContent=v; });
  /* ウインカー: 車体のランプと同じ周期 (js/controls.js updateWinkers) */
  const on=(performance.now()%800)<400, L=es.signal===-1||es.signal===2, R=es.signal===1||es.signal===2;
  this.set("wk",(L&&on?1:0)+(R&&on?2:0),v=>{ E.wl.classList.toggle("on",!!(v&1)); E.wr.classList.toggle("on",!!(v&2)); });
 },
};
