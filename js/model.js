"use strict";
/* ============ 車の物理モデル (日射・気温・風・走行抵抗・駆動電力・発電・電池) ============
 走行 (Engine.step) と戦略の先読み (Strategy.simulate) が同じ式を使う。
 値は引数と車両の諸元 (P・PRO・VEH) だけで決まる (Engine.st や画面には頼らない)。tests/model.js が Node で直接確かめる */
const Model={
 GUST_SD:0.35,   // 突風の揺らぎ (風速に対する比の標準偏差。Engine の OU 過程の定常分布)
 DIR_SD:0.30,    // 風向の揺らぎ [rad]

 /* 気温 [°C]: 2025 年の天気を使うときはその値、無ければ気候値 */
 ambient(lat,lon,doy,hour){
  const t=RealWx.on()? RealWx.at("t",lat,lon,doy,hour) : null;
  return t!=null? t+PRO.tempOffset : ambientTemp(lat,hour);
 },

 /* 平均の風 (車高 ~1 m)。ms 風速 [m/s]・toward 吹いていく方位 [rad]・gK 突風の効き (風速の揺らぎ = ms·gK·GUST_SD)・dK 風向の揺らぎの効き */
 wind(lat,lon,doy,hour){
  const rw=RealWx.on()&&RealWx.wind(lat,lon,doy,hour);
  if(rw) return {ms:Math.max(0,rw.ws*0.6),toward:rw.toward,gK:0.5,dK:0.3};
  const wc=Phys.windClim(lat,hour);
  return {ms:PRO.windBase*wc.f*0.6,toward:wc.toward,gK:1,dK:1};   // 10 m → 車高へ対数則で換算 (×0.6)
 },

 /* 進む向き (bearing) に対する風。head 向かい風 + / cross 右へ吹く + [m/s]。
  w.sd を付けると揺らぎの期待値: head は平均、h2 = 向かい風の 2 乗の期待値の増分 (空気抵抗は (v+head)² の期待値で効く) */
 relWind(w,bearing){
  const phi=w.toward-bearing+Math.PI;
  if(!w.gK) return {head:w.ms*Math.cos(phi),cross:w.ms*Math.sin(phi),varH:0};
  const sd=this.DIR_SD*w.dK, ec=Math.exp(-sd*sd/2), gs=this.GUST_SD*w.gK;
  const head=w.ms*Math.cos(phi)*ec, cross=w.ms*Math.sin(phi)*ec;
  const ws2=w.ms*w.ms*(1+gs*gs), c2=(1+Math.cos(2*phi)*Math.exp(-2*sd*sd))/2;
  return {head,cross,varH:Math.max(0,ws2*c2-head*head)};
 },

 /* 日射 [W/m²]。o = {lat, lon, elev, doy, hour, tilted, tiltDeg, cloud (雲: 日射の倍率 0〜1, 無ければ晴れ), real (2025 年の天気: {shift 時刻のずれ [h], scale 強さの倍率}), k (全体の倍率)}
  → {G パネル面, alt, az, ghi, dni} */
 irradiance(o){
  const sp=Phys.sunPos(o.lat,o.lon,o.doy,o.hour), alt=sp.alt, az=sp.az;
  if(alt<=0) return {G:0,alt:0,az,ghi:0,dni:0};
  let {dni,dhi}=Phys.clearSky(alt,o.elev,o.doy);
  if(o.real){ const hh=o.hour+(o.real.shift||0), k=o.real.scale==null?1:o.real.scale;
   const d=RealWx.at("dni",o.lat,o.lon,o.doy,hh+0.5), f=RealWx.at("dhi",o.lat,o.lon,o.doy,hh+0.5);
   if(d!=null&&f!=null){ dni=d*k; dhi=f*(0.5+0.5*k); } }
  else if(o.cloud!=null){ const wf=o.cloud; dni*=wf; dhi*=(2-wf)*(0.5+0.5*wf); }
  const cz=Math.sin(alt), ghi=dni*cz+dhi;
  let G;
  if(o.tilted){   // 傾けて充電: パネルを太陽の方位へ向ける
   const tiltR=(o.tiltDeg==null?40:o.tiltDeg)*Math.PI/180;
   const cosInc=Math.max(0,o.azOffset?cz*Math.cos(tiltR)+Math.cos(alt)*Math.sin(tiltR)*Math.cos(o.azOffset):Math.cos(Math.PI/2-alt-tiltR));
   G=dni*cosInc*Phys.iam(cosInc)+dhi*(1+Math.cos(tiltR))/2*0.95+PRO.albedo*ghi*(1-Math.cos(tiltR))/2*0.9;
  } else G=dni*cz*Phys.iam(cz)+dhi*0.95;
  const k=o.k==null?1:o.k;
  return {G:Math.max(0,G)*k,alt,az,ghi:ghi*k,dni:dni*k,tilt: o.tilted?(o.tiltDeg??40)*Math.PI/180:0,offset:o.azOffset||0};
 },

 /* 発電 [W] (MPPT 出力)。Tcell: セル温度 [°C] (高いほど効率が落ちる) */
 pv(G,alt,tilted,Tcell){
  const gamma=PANEL_TYPES[P.panel].gamma, tempLoss=clamp(1-gamma*Math.max(0,Tcell-25),0.6,1);
  return P.arrayArea*P.cellEff*tempLoss*P.mpptEff*G*PVLoss.k(alt,tilted)*PRO.solarScale;
 },
 /* 定常のセル温度で発電 [W]。airV: パネルの上を流れる風 [m/s] (走行中 = 車速 + 向かい風) */
 pvSteady(G,alt,tilted,Tamb,airV){ return this.pv(G,alt,tilted,cellTempSS(Tamb,G,airV,tilted)); },

 /* 走行抵抗 [N]。e = {m, grade (tan), head, varH, cross, rho, gLat, crrK (パンクなど), aeroK (破損など)}
  → {roll (鉄損・前輪のトーとキャンバーの抵抗を含む), drag, slope, corner, total, yaw [rad]} */
 resist(v,e){
  const m=e.m, th=Math.atan(e.grade||0), rho=e.rho||1.17;
  const T=typeof Tire!=="undefined"? Tire : null, tt=Number.isFinite(e.Ttyre)? e.Ttyre : this.tyreTempSS(Number.isFinite(e.Tamb)? e.Tamb : 30,v);
  const roll=(e.crrK||1)*(T? T.crrK() : 1)*this.tyreK(tt)*Phys.crr(v)*m*GRAV*Math.cos(th)+motorIronW(v)/Math.max(v,0.5)+(T? T.alignDrag(m) : 0);   // 空気圧の倍率、+ トー・キャンバーの抵抗
  const cross=e.cross||0, yaw=Math.atan2(Math.abs(cross),Math.max(v,1));
  const va=Math.max(0,v+(e.head||0)), va2=va*va+(e.varH||0);
  const drag=0.5*rho*P.Cd*cdYawFactor(yaw)*(e.aeroK||1)*P.frontal*va2;
  const slope=m*GRAV*Math.sin(th), corner=cornerDrag(m,e.gLat||0);
  return {roll,drag,slope,corner,total:roll+drag+slope+corner,yaw};
 },

 /* 一定速度 v で駆動力 F [N] を出し続けるのに要る電池側の電力 [W] (= 電池電圧 × 電流、motorModel と同じ式)。
  ok: 電流・相電流・電圧の範囲に収まる */
 motorSteady(F,v,soc,power){
  const mp=motorParams(power), Vb=Number.isFinite(soc)? VOC(soc) : soc.Vb, ke=(PRO.motorVnom||96)/(mp.rpm/60*2*Math.PI*PRO.tireR);
  // 相電流 Iph = F/kt。電池の電流 I は相側の電力 (逆起電力 + 銅損) とコントローラ損失から。電力は走行と同じく 力×速度 + 銅損 + 損失
  const Iph=F/mp.kt, Pcu=Iph*Iph*mp.R, I=(ke*v*Iph+Pcu+PRO.ctrlW)/(0.99*Math.max(1,Vb));
  const phaseMax=PRO.phaseMaxA>0? PRO.phaseMaxA : 2*motorMaxA(power);
  return {P:F*v+Pcu+PRO.ctrlW+0.01*Vb*I,I,ok:Iph<=phaseMax&&ke*v+Iph*mp.R<=Vb&&I<=motorMaxA(power)};
 },
 /* 下りで速度を保つ回生 (ブレーキ力 B [N]) → 電池へ戻る電力 [W] (regenModel と同じ式) */
 regenSteady(B,v,soc,power){
  if(!(P.regenStrength>0)||B<=0) return 0;
  const mp=motorParams(power), ke=(PRO.motorVnom||96)/(mp.rpm/60*2*Math.PI*PRO.tireR), E=ke*Math.max(0,v);   // (soc は使わない: 回生は逆起電力で決まる)
  const Ir=Math.min(B/mp.kt,P.regenStrength*motorMaxA(power),Math.max(0,E/mp.R*0.5));
  return Math.max(0,(E-Ir*mp.R)*Ir*PRO.regenEff-(Ir>0.5?PRO.ctrlW:0));
 },

 /* 一定速度で走るモーターの電力 [W] (+ 消費 / − 回生)。補機は含まない。消費の補正 LossK を掛ける。
  ECO で出せなければ POWER モード */
 cruisePower(v,e){
  const F=this.resist(v,e).total, soc= e.Vb? {Vb:e.Vb} : e.soc==null?0.6:e.soc;   // e.Vb: 電池電圧が分かっていれば (先読みで同じ区間を何度も計算するとき)
  if(F<=0) return -this.regenSteady(-F,v,soc,false);
  let r=this.motorSteady(F,v,soc,false); if(!r.ok){ const p=this.motorSteady(F,v,soc,true); if(p.ok||p.P<r.P) r=p; }
  return r.P*LossK.k();
 },

 /* タイヤの温度と転がり抵抗: 冷えたタイヤはゴムが硬く、転がり抵抗が大きい。43 °C (暑い日の巡航くらい) で 1、1 °C 低いと +0.8 % (0.9〜1.3 倍) */
 TYRE_TREF:43,
 tyreK(T){ return clamp(1+0.008*(this.TYRE_TREF-(Number.isFinite(T)? T : this.TYRE_TREF)),0.9,1.3); },
 /* 走り続けたときのタイヤの温度 [°C]: 気温 + 走行の発熱 (速いほど高い) */
 tyreTempSS(Tamb,v){ return Tamb+0.6*Math.max(0,v); },
 /* モーターの巻線の温度による抵抗の倍率 (銅: 1 °C で 0.39 %、25 °C で 1) */
 motorRk(T){ return 1+0.0039*((Number.isFinite(T)? T : 25)-25); },
 /* 電池: 端子電力 Pnet [W] (+ 放電) を dtS 秒 → {soc, I [A], R [Ω]}。内部抵抗の損失・開放電圧の変化を含む */
 battStep(soc,Tbat,Pnet,dtS){
  const Voc=VOC(soc), R=Phys.rInt(Tbat,soc), I=Phys.battCurrent(Voc,R,Pnet);
  return {soc:soc-I*(I<0?0.995:1)*dtS/(CAP_AH()*3600),I,R,Voc};
 },
 /* 電池温度の定常値 [°C] (ジュール熱と走行風の放熱がつり合う) */
 battTempSS(Tamb,I,R,v){ return Tamb+I*I*R/(PRO.battUA*(1+0.04*Math.max(0,v))); },
};

/* 充電中の写真から読み取った配置案。図の左が後端、右がノーズ、下がヒンジ側。
   1文字が1セル、同じ文字が一枚のモジュール。空白は外周とキャノピーの逃げ。
   手書きの番号・色は印刷しない。面積は設定値を維持。配線は別に指定する。 */
const YATA_MODULES=[
 " AABBBBBBBCCCCCCCDDDEEEFFFFFFGGG       ",
 " AABBBBBBBCCCCCCCDDDEEEFFFFFFHHHHHHH   ",
 "AAABBBBBBBCCCCCCCDDDEEEIIIIIIHHHHHHHJJJ",
 "AAAKKKKKKKLLLLLLLDDDEEEIII   HHHHHHHJJJ",
 "AAAKKKKKKKLLLLLLLDDDEEE             JJJ",
 "AAAKKKKKKKLLLLLLLMMMMM              JJJ",
 "NNNNNNOOOOOOPPPPPMMMMM              JJJ",
 "NNNNNNOOOOOOPPPPPMMMMM              JJJ",
 "NNNNNNOOOOOOPPPPPQQQRRRSSSSSSTTTTTTTJJJ",
 "UUUUVVVVVVWWWWWWWQQQRRRXXXXXXTTTTTTT   ",
 "UUUUVVVVVVWWWWWWWQQQRRRXXXXXXTTTTTTT   ",
 " UUUVVVVVVWWWWWWWQQQRRRXXXXXXYYY       "
];
// 公開車の翼に合わせた仮のピッチ。実寸のUVは (ノーズからの距離, 横位置+.9)。
const YATA_GRID={length:5.76,pitch:.125,margin:.034,noseHalf:.38};
// 実車の結線は未確認。各文字をバイパス可能な一区画、各列を独立したMPPTと仮定。
// Zは屋根の2セル。面積はセル数の比で配分し、描画寸法から発電面積を作らない。
const YataPV={
 enabled(){ return P.modulePV===true&&P.shape==="wadai"&&P.mode==="race"&&!P.event; },
 offset(){ return this.enabled()?clamp(Number(P.pvOffset)||0,-90,90)*Math.PI/180:0; },
 example:"ABC DEF GHIJ KLM NOP QRST UVW XYZ",
 parse(spec){
  if(typeof spec!=="string"||!/^[A-Z ]+$/i.test(spec)) return null;
  const groups=spec.trim().toUpperCase().split(/\s+/);
  if(groups.join("").split("").sort().join("")!=="ABCDEFGHIJKLMNOPQRSTUVWXYZ") return null;
  return groups.map(g=>Array.from(g,c=>c.charCodeAt(0)-65));
 },
 init(){
  if(this.samples) return;
  const {length,pitch,margin,noseHalf}=YATA_GRID;
  this.samples=[]; this.count=new Uint16Array(26); this.count[25]=2;
  for(let j=0;j<YATA_MODULES.length;j++) for(let i=0;i<YATA_MODULES[j].length;i++){
   const id=YATA_MODULES[j][i], k=id.charCodeAt(0)-65;
   if(id===" ") continue;
   this.count[k]++;
   for(const dx of [.25,.75]) for(const dz of [.25,.75]){
    const x=id==="J"?(j+dx-5.5)*2*noseHalf/7:(j+dx-6)*pitch;
    // 公開車のキャノピーを半楕円体で近似。x は右、z は前。
    const z=2.12-(length-margin-(i+dz)*pitch);
    const px=x/.18,pz=z/.86,r2=px*px+pz*pz;
    if(r2>=1) this.samples.push(px,pz,k,r2-1);
   }
  }
  this.total=this.count.reduce((a,b)=>a+b,0);
  this.cache=new Map();
 },
 // 直達光だけを遮る。局所座標の太陽方向を3度ずつキャッシュして補間。
 shade(a,h){
  a=(a+120)%120;
  const key=h*120+a;
  if(this.cache.has(key)) return this.cache.get(key);
  const rad=Math.PI/60, ca=Math.cos(h*rad);
  const x=ca*Math.sin(a*rad)/.18,z=ca*Math.cos(a*rad)/.86,y=Math.sin(h*rad)/.48;
  const inv=1/(x*x+y*y+z*z), arr=new Float32Array(26);
  const samples=this.samples;
  for(let i=0;i<samples.length;i+=4){
   const dot=samples[i]*x+samples[i+1]*z;
   if(dot<0&&dot*dot*inv>samples[i+3]) arr[samples[i+2]]++;
  }
  for(let i=0;i<26;i++) arr[i]/=4*this.count[i];
  this.cache.set(key,arr); return arr;
 },
 // 同一日射の戦略計算では車速が変わっても影を再計算しない。
 light(sol,bearing){
  this.init();
  if(sol._pv&&sol._pv.bearing===bearing) return sol._pv;
  const alt=sol.alt, c=Math.cos(alt), s=Math.sin(alt), tilt=sol.tilt||0, off=sol.offset||0;
  const x=tilt?c*Math.cos(off)*Math.cos(tilt)-s*Math.sin(tilt):c*Math.sin(sol.az-bearing);
  const z=tilt?c*Math.sin(off):c*Math.cos(sol.az-bearing);
  const y=clamp(s*Math.cos(tilt)+c*Math.cos(off)*Math.sin(tilt),0,1);
  const beam=Math.min(sol.G,sol.dni*y*Phys.iam(y));
  const a=Math.atan2(x,z)*60/Math.PI,h=Math.asin(y)*60/Math.PI;
  const i=Math.floor(a),j=Math.min(29,Math.floor(h)),u=a-i,v=h-j;
  const A=this.shade(i,j),B=this.shade(i+1,j),C=this.shade(i,j+1),D=this.shade(i+1,j+1);
  const flux=new Float64Array(26);
  let loss=0;
  for(let k=0;k<26;k++){
   const shade=(A[k]*(1-u)+B[k]*u)*(1-v)+(C[k]*(1-u)+D[k]*u)*v;
   flux[k]=sol.G-beam*shade;
   loss+=beam*shade*this.count[k];
  }
  return sol._pv={flux,bearing,loss:loss/this.total};
 },
 // 矩形のI-V近似。候補電流ごとに、その電流を出せる直列区画の電圧を加算。
 power(sol,bearing,Tamb,air,tilted,state=null,dt=0){
  if(!state&&sol.G===0) return 0;
  const {flux,loss}=this.light(sol,bearing);
  const config=P.pvStrings||this.example;
  if(config!==this.config){ this.groups=this.parse(config)||this.parse(this.example); this.config=config; }
  const gamma=PANEL_TYPES[P.panel].gamma, scale=P.arrayArea*P.cellEff*P.mpptEff*PRO.solarScale/this.total;
  const volts=this.volts||(this.volts=new Float64Array(26));
  const temps=state&&(state.pvTemps||(state.pvTemps=[])), alpha=1-Math.exp(-dt/240);
  // 放熱係数は同じ車体上で共通。温度は区画ごとの日射と前の温度から計算する。
  const heat=cellTempSS(0,1,air,tilted);
  let sum=0,ideal=0,actual=0,lo=Infinity,hi=-Infinity;
  for(let i=0;i<26;i++){
   const ss=Tamb+heat*flux[i];
   const t=temps&&Number.isFinite(temps[i])?temps[i]+alpha*(ss-temps[i]):ss;
   if(temps) temps[i]=t;
   sum+=t*this.count[i]; lo=Math.min(lo,t); hi=Math.max(hi,t);
   volts[i]=this.count[i]*clamp(1-gamma*Math.max(0,t-25),.6,1);
   ideal+=volts[i]*flux[i];
  }
  for(const group of this.groups){
   let best=0;
   for(const k of group){
    let v=0;
    for(const i of group) if(flux[i]>=flux[k]) v+=volts[i];
    best=Math.max(best,v*flux[k]);
   }
   actual+=best;
  }
  if(state){
   state.TcellDyn=sum/this.total;
   state.pvMin=lo; state.pvMax=hi; state.pvMismatch=Math.max(0,ideal-actual)*scale;
   state.pvShade=sol.G>0?loss/sol.G:0;
  }
  return actual*scale;
 },
 forecast(sol,bearing,tilted,Tamb,air,cross=0){
  if(!this.enabled()) return Model.pvSteady(sol.G,sol.alt,tilted,Tamb,Math.max(0,air));
  return this.power(sol,bearing,Tamb,Math.hypot(air,cross),tilted);
 }
};
