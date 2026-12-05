"use strict";
/* ============ 右下の円形メーター: 速度・スロットル (POWER)・ブレーキと回生 (REGEN)・走行状態・SOC ============
 外周の細い弧 = SOC (10 % ごとの目盛り)、内側の左の弧 = スロットル開度、右 = ブレーキ (回生と物理の大きい方)。どちらも下から上へ、64 に区切った目で伸びる。
 updateHUD (js/hud.js) から毎回 Gauge.update(es) を呼ぶ */
const Gauge={
 CX:130, CY:130, R_SOC:121, R_PED:106, A0:135, P0:140, PED:138, NSEG:64, GAP:0.7,   // 角度は 12 時から時計回り [°]。SOC は -135〜+135、ペダルは ±140 から上へ 138° を 64 目に
 CRUISE_S:5, CRUISE_KMH:3,   // 巡航: 前の 5 秒 (実時間) の速度が今と ±3 km/h 以内
 el:null, last:{}, hist:[],
 pt(a,r){ const t=a*Math.PI/180; return [this.CX+r*Math.sin(t),this.CY-r*Math.cos(t)]; },
 /* a0 → a1 の弧 (a1 > a0 なら時計回り) */
 arc(a0,a1,r){ if(Math.abs(a1-a0)<0.01) return ""; const [x0,y0]=this.pt(a0,r), [x1,y1]=this.pt(a1,r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)}A${r} ${r} 0 ${Math.abs(a1-a0)>180?1:0} ${a1>a0?1:0} ${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 tick(a,r0,r1){ const [x0,y0]=this.pt(a,r0), [x1,y1]=this.pt(a,r1); return `M${x0.toFixed(2)} ${y0.toFixed(2)}L${x1.toFixed(2)} ${y1.toFixed(2)}`; },
 /* ペダルの目: 下 (±P0) から上へ i 番目 */
 seg(side,i){ const w=this.PED/this.NSEG, a=this.P0-w*i, b=a-w+this.GAP; return side<0? this.arc(-a,-b,this.R_PED) : this.arc(b,a,this.R_PED); },
 build(){
  const host=document.getElementById("hud-gauge"); if(!host) return null;
  const A=this.A0, segs=(side)=>[...Array(this.NSEG)].map((_,i)=>`<path d="${this.seg(side,i)}"/>`).join("");
  let socT=""; for(let k=0;k<=10;k++){ const a=-A+2*A*k/10; socT+=this.tick(a,this.R_SOC+3,this.R_SOC+(k%5? 6 : 9)); }
  host.innerHTML=`<svg viewBox="0 0 260 262" aria-label="メーター">
<defs><linearGradient id="gg-socg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#355fa8"/><stop offset="1" stop-color="#5d4fb0"/></linearGradient></defs>
<circle cx="130" cy="130" r="129" class="g-disc"/><circle cx="130" cy="130" r="92" class="g-inner"/>
<path d="${socT}" class="g-soc-k"/><path d="${this.arc(-A,A,this.R_SOC)}" class="g-soc-bg"/><path id="gg-soc" class="g-soc"/>
<g id="gg-pw" class="g-pw">${segs(-1)}</g><g id="gg-rg" class="g-rg">${segs(1)}</g>
<path d="${this.tick(0,this.R_PED-8,this.R_PED+8)}" class="g-top"/>
<text x="62" y="130" class="g-side" transform="rotate(-90 62 130)">POWER</text>
<text x="198" y="130" class="g-side" transform="rotate(90 198 130)">REGEN</text>
<text id="gg-spd" x="130" y="98" class="g-spd">0</text><text x="130" y="116" class="g-u">KPH</text>
<text id="gg-gear" x="130" y="160" class="g-gear">D</text><text id="gg-st" x="130" y="182" class="g-st">STOP</text>
<text id="gg-soct" x="130" y="220" class="g-soct">100%</text><text x="130" y="238" class="g-u">SOC</text>
</svg>`;
  const $=(id)=>host.querySelector("#"+id);
  return {soc:$("gg-soc"),pw:[...$("gg-pw").children],rg:[...$("gg-rg").children],spd:$("gg-spd"),gear:$("gg-gear"),st:$("gg-st"),soct:$("gg-soct")};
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
  const E=this.el, A=this.A0, soc=Math.max(0,Math.min(1,es.soc)), thr=Math.max(0,Math.min(1,es.throttleSet||0)), bk=Math.max(0,Math.min(1,Math.max(es.brakePhys||0,es.brakeRegen||0)));
  this.set("soc",Math.round(soc*400),()=>{ E.soc.setAttribute("d",this.arc(-A,-A+2*A*soc,this.R_SOC)); E.soc.classList.toggle("low",soc<0.15); });
  this.set("pw",this.nlit(thr),n=>this.lit(E.pw,n));
  this.set("rg",this.nlit(bk),n=>this.lit(E.rg,n));
  this.set("spd",Math.round(es.v*3.6),v=>{ E.spd.textContent=v; });
  this.set("gear",es.gear==="R"?"R":"D",v=>{ E.gear.textContent=v; E.gear.classList.toggle("rev",v==="R"); });
  this.set("st",this.state(es),v=>{ E.st.textContent=v; E.st.setAttribute("class","g-st s-"+v.toLowerCase()); });
  this.set("soct",P.infiniteBattery?"∞":Math.round(soc*100)+"%",v=>{ E.soct.textContent=v; });
 },
};
