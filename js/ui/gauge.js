"use strict";
/* ============ 右下の円形メーター: 速度・スロットル (POWER)・ブレーキと回生 (REGEN)・走行状態・SOC ============
 外周の細い弧 = SOC、内側の左の太い弧 = スロットル開度、右 = ブレーキ (回生と物理の大きい方)。どちらも下から上へ伸びる。
 updateHUD (js/hud.js) から毎回 Gauge.update(es) を呼ぶ */
const Gauge={
 CX:130, CY:130, R_SOC:122, R_PED:103, A0:135, PED:138,   // 角度は 12 時から時計回り [°]。SOC は -135〜+135、ペダルは ±140 から上へ 138°
 el:null, last:{},
 pt(a,r){ const t=a*Math.PI/180; return [this.CX+r*Math.sin(t),this.CY-r*Math.cos(t)]; },
 /* a0 → a1 の弧 (a1 > a0 なら時計回り) */
 arc(a0,a1,r){ if(Math.abs(a1-a0)<0.01) return ""; const [x0,y0]=this.pt(a0,r), [x1,y1]=this.pt(a1,r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${Math.abs(a1-a0)>180?1:0} ${a1>a0?1:0} ${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 tick(a,r0,r1){ const [x0,y0]=this.pt(a,r0), [x1,y1]=this.pt(a,r1); return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 build(){
  const host=document.getElementById("hud-gauge"); if(!host) return null;
  const A=this.A0, P0=140, P1=140-this.PED, rp=this.R_PED, ws=22;
  const ticks=[1/3,2/3].map(f=>this.tick(-P0+this.PED*f,rp-ws/2,rp+ws/2)+this.tick(P0-this.PED*f,rp-ws/2,rp+ws/2)).join("");
  host.innerHTML=`<svg viewBox="0 0 260 262" aria-label="メーター">
<defs><linearGradient id="gg-socg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#4f86e8"/><stop offset="1" stop-color="#8b7cf0"/></linearGradient></defs>
<circle cx="130" cy="130" r="128" class="g-disc"/><path d="${this.arc(-A,A,this.R_SOC)}" class="g-soc-bg"/><path id="gg-soc" class="g-soc"/>
<path d="${this.arc(-P0,-P1,rp)}" class="g-pw-bg"/><path id="gg-pw" class="g-pw"/>
<path d="${this.arc(P1,P0,rp)}" class="g-rg-bg"/><path id="gg-rg" class="g-rg"/>
<path d="${ticks}" class="g-tick"/>
<text x="56" y="130" class="g-side" transform="rotate(-90 56 130)">POWER</text>
<text x="204" y="130" class="g-side" transform="rotate(90 204 130)">REGEN</text>
<text id="gg-spd" x="130" y="100" class="g-spd">0</text><text x="130" y="122" class="g-u">KPH</text>
<text id="gg-gear" x="130" y="168" class="g-gear">D</text><text id="gg-st" x="130" y="192" class="g-st">STOP</text>
<text id="gg-soct" x="130" y="230" class="g-soct">100%</text><text x="130" y="250" class="g-u">SOC</text>
</svg>`;
  const $=(id)=>host.querySelector("#"+id);
  return {soc:$("gg-soc"),pw:$("gg-pw"),rg:$("gg-rg"),spd:$("gg-spd"),gear:$("gg-gear"),st:$("gg-st"),soct:$("gg-soct")};
 },
 /* 走行状態: 後退・停車 (充電中)・回生・ブレーキ・巡航 (加減速が小さい)・加速中は ECO / POWER */
 state(es){
  if(es.gear==="R") return "REVERSE";
  if(es.v<0.3) return (es.stopTimer>0||es.camp)&&es.lastSolar>5? "CHARGE" : "STOP";
  if(es.brakeRegen>0.1) return "REGEN";
  if(es.brakePhys>0.1) return "BRAKE";
  if(Math.abs(es.gLong||0)<0.02) return "CRUISE";
  return es.powerMode? "POWER" : "ECO";
 },
 set(k,v,fn){ if(this.last[k]!==v){ this.last[k]=v; fn(v); } },
 update(es){
  if(!this.el){ this.el=this.build(); if(!this.el) return; }
  const E=this.el, A=this.A0, P0=140, rp=this.R_PED, soc=Math.max(0,Math.min(1,es.soc)), thr=Math.max(0,Math.min(1,es.throttleSet||0)), bk=Math.max(0,Math.min(1,Math.max(es.brakePhys||0,es.brakeRegen||0)));
  this.set("soc",Math.round(soc*400),()=>{ E.soc.setAttribute("d",this.arc(-A,-A+2*A*soc,this.R_SOC)); E.soc.classList.toggle("low",soc<0.15); });
  this.set("pw",Math.round(thr*200),()=>E.pw.setAttribute("d",this.arc(-P0,-P0+this.PED*thr,rp)));
  this.set("rg",Math.round(bk*200),()=>E.rg.setAttribute("d",this.arc(P0-this.PED*bk,P0,rp)));
  this.set("spd",Math.round(es.v*3.6),v=>{ E.spd.textContent=v; });
  this.set("gear",es.gear==="R"?"R":"D",v=>{ E.gear.textContent=v; E.gear.classList.toggle("rev",v==="R"); });
  this.set("st",this.state(es),v=>{ E.st.textContent=v; });
  this.set("soct",P.infiniteBattery?"∞":Math.round(soc*100)+"%",v=>{ E.soct.textContent=v; });
 },
};
