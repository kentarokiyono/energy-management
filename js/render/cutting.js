"use strict";
/* ============ 切り通し (丘を切り開いた道の、両側の岩の壁) ============
 場所: 標高データ (js/data/route-relief.bin) で道のすぐ横が道より 7 m 以上高い所。高さと岩の色は 2025 年の車載映像に合わせた推定。
 縮尺区間では実際の長さ (0.3〜0.9 km) が数 m になるので、画面上で 130 m 以上の長さにする。見た目だけで、勾配・風の計算には使わない
 行: 中心 km / 長さ km / 左・右の壁の高さ m / 岩の色 / v: 縮尺区間での半分の長さ m */
const Cutting={
 ROWS:[
  {km:85.0,  len:.3, L:5,  R:0,  c:0x6b5546},
  {km:139.8, len:.3, L:6.5,R:5.5,c:0x65523f},
  {km:172.6, len:.9, L:7,  R:7.5,c:0x5f5044, v:85},   // 映像: 両側に灰茶色の岩、上に林
  {km:191.7, len:1.4, L:6.5,R:0,  c:0x65523f},  // Emerald Springs の左の丘。ドライバー交代の駐車帯の所は、壁を駐車帯の外側へ下げる
  {km:257.0, len:.4, L:6,  R:7,  c:0x6b5546},
  {km:981.8, len:.3, L:6,  R:5.5,c:0x84513a},
  {km:1489.4,len:.3, L:5.5,R:0,  c:0x9a6446},   // 映像: 左に赤茶の岩
  {km:1583.2,len:.8, L:6.5,R:6,  c:0x8a5438},
  {km:1613.9,len:.3, L:0,  R:5.5,c:0x8a5438},
 ],
 T0:4.5, T1:8.5,   // 路肩の端から壁の下・上まで m
 /* 画面上の範囲を求めて覚える。等倍区間・町の区間に掛からないよう縮める */
 spans(){
  if(this._z===Route.zones&&this._sp) return this._sp; this._z=Route.zones;
  const ed=Route.zones.concat((OsmRoute.towns||[]).map(t=>[t.km0,t.km1]));
  return this._sp=this.ROWS.map(r=>{ let v=Route.vis(r.km); const va=Route.vis(r.km-r.len/2), vb=Route.vis(r.km+r.len/2), rl=(vb-va)/2; let h=Math.max(rl,r.v||65); const inZ=ed.some(([a,b])=>r.km>=a&&r.km<=b);
   if(inZ){ h=rl; v=(va+vb)/2; } else for(const [a,b] of ed) h=Math.min(h,Math.max(0,(b<r.km? v-Route.vis(b) : Route.vis(a)-v)-6)); return {r,v,h}; }).filter(q=>q.h>12); },
 /* 休憩帯・ロードハウス・橋の前は壁を下げる。返り値: [左, 右] の倍率 */
 open(v){
  if(this._oz!==Route.zones){ this._oz=Route.zones; this._op=[]; const near=k=>this.ROWS.some(r=>Math.abs(r.km-k)<12), add=(km,sd,r)=>{ if(near(km)) this._op.push([Route.vis(km),sd,r]); };
   for(const e of RN_EVENTS){ if(e.k==="bay"&&Math.abs(e.km-RP_RULES.driverChange.km)>.6) add(e.km,e.v==="R"?1:-1,46); else if(e.k==="river"||e.k==="bridge") add(e.km,0,24); else if(e.k==="sideroad") add(e.km,e.v==="R"?1:-1,14); }
   if(typeof LANDMARKS!=="undefined") for(const l of LANDMARKS) if(l.t==="roadhouse") add(l.km,Scenery.stationSide(l),36); }
  const f=[1,1]; for(const [c,sd,r] of this._op){ const t=clamp((Math.abs(v-c)-r)/14,0,1); if(t<1) for(const i of [0,1]) if(!sd||(sd<0)===(i===0)) f[i]=Math.min(f[i],t*t*(3-2*t)); } return f; },
 /* km での壁 {L, R, c} (なければ null) */
 at(km){
  if(P.mode!=="race"||P.event) return null; let o=null; const S=this.spans(); let v=null;
  for(const q of S){ if(Math.abs(km-q.r.km)>12) continue; if(v===null) v=Route.vis(km); const d=Math.abs(v-q.v)/q.h; if(d>=1) continue; const e=clamp((1-d)/.45,0,1), k=e*e*(3-2*e); if(!o||k>o.k) o={k,L:q.r.L*k,R:q.r.R*k,c:q.r.c}; }
  if(!o||o.k<=.02) return null; const f=this.open(v); o.L*=f[0]; o.R*=f[1]; return o; },
 /* 壁を道から離す量 m (左だけ): ドライバー交代の駐車帯 (道の中心から W + 16 m) と人だかり、手前の小屋 (191.78 km、実際の建物) の外側へ。前後 60 m でなめらかに戻す */
 push(km,off){ if(off>0) return 0; const D=RP_RULES.driverChange, e=Math.max(D.km-.235-km,km-D.km-D.len-.045)*1000; if(e>60) return 0; const t=clamp(1-e/60,0,1); return (view_W()+20-View.SHOULDER-this.T0)*t*t*(3-2*t); },
 /* 高さのゆらぎ (岩の面と地面で同じ値を使う)。u: 画面上の道のり m */
 lump(u,sd){ return .78+.44*vnoise(u*.045,sd*3.1+7); },
 /* 地面の高さ (岩の面より少し内側)。壁の上は 40〜85 m かけて元の高さへ */
 ground(km,off){ let d=Math.abs(off)-View.SHOULDER; if(d<4||d>110) return -99; const c=this.at(km); if(!c) return -99; d-=this.push(km,off); if(d<4||d>85) return -99; const sd=off<0?-1:1, h=(sd<0?c.L:c.R)*this.lump(Route.vis(km),sd); return h<.2? -99 : h*clamp((d-7)/5,0,1)*clamp((85-d)/45,0,1)-.5; },
 blocks(km,off){ const d=Math.abs(off)-View.SHOULDER; if(d<3||d>40) return false; const c=this.at(km); if(!c||(off<0?c.L:c.R)<=.8) return false; const e=d-this.push(km,off); return e>-1&&e<12.5; },
 /* 岩の面 */
 place(ctx){
  const {view,s0,s1}=ctx, low=GFX.key()==="low", S=Scenery, ST=low?5:2.5, SH=view.SHOULDER; if(!this.at(view.kmOfS(s0))&&!this.at(view.kmOfS(s1))&&!this.at(view.kmOfS((s0+s1)/2))) return;
  const o0=view.visOrigin||0, D=low?[this.T0,6.5,this.T1,14]:[this.T0,5.3,6.1,6.9,7.7,this.T1,10.5,14], N=D.length, p=[], col=[], idx=[], C=new THREE.Color(), G=new THREE.Color(0x7c6a44).convertSRGBToLinear(), ss=[s0]; for(let i=Math.floor(s0/ST)+1;i*ST<s1-.05;i++) ss.push(i*ST); ss.push(s1);
  for(const sd of [-1,1]){ let prev=-1, pw=null; for(const s of ss){ const sc=clamp(s,0,view.road.builtS-1), km=view.kmOfS(sc), c=this.at(km), h0=c?(sd<0?c.L:c.R):0, q=view.roadPoint(sc);
    if(h0<.5||q.deck||q.wd||(q.bh||0)>.5||S.brNear(view,s,10,sd)||OsmRoute.townAt(km)){ prev=-1; pw=null; continue; }
    const u=s+o0, h=h0*this.lump(Route.vis(km),sd), k=p.length/3, pu=this.push(km,sd); C.setHex(c.c).convertSRGBToLinear(); const cr=C.r, cg=C.g, cb=C.b;
    for(let j=0;j<N;j++){ const d=D[j], f=clamp((d-this.T0)/(this.T1-this.T0),0,1), top=d>this.T1, y=top? h+(d>13? -.9-.25*h : .1) : h*Math.pow(f,.85)-(j?0:.4), r=j&&!top? (vnoise(u*.3,j*1.3+sd*9)-.5)*2+(vnoise(u*.8,j*2.9+sd*5)-.5)*1 : 0, off=sd*(SH+d+pu*(d>13?1.5:1)+r*(f<1?1:.6)), w=S.warpOff(q,off);
     p.push(q.x+Math.cos(q.h)*w,q.y+y+(j&&!top?(vnoise(u*.5,j*4.1+sd)-.5)*1:0),q.z+Math.sin(q.h)*w); const t=top?.9:j===0?.7:.12*vnoise(u*.2,j), b=.8+.4*vnoise(u*.12+j*.5,sd*2+j*.7); col.push((cr*(1-t)+G.r*t)*b,(cg*(1-t)+G.g*t)*b,(cb*(1-t)+G.b*t)*b); }
    if(prev>=0) for(let j=0;j+1<N;j++) idx.push(prev+j,prev+j+1,k+j,prev+j+1,k+j+1,k+j);
    const e=sd*(SH+this.T0+.8+pu), a=[q.x+Math.cos(q.h)*e,q.z+Math.sin(q.h)*e]; if(pw&&h0>1.5&&typeof Collide!=="undefined"&&Collide.owner!=null) Collide.seg(pw[0],pw[1],a[0],a[1],.3,"wall");
    prev=k; pw=a; } }
  if(!idx.length) return; if(!this._m) { this._m=AliceGap.rockMat(7); this._m.flatShading=true; this._m.side=THREE.DoubleSide; } AliceGap.mesh(ctx,"cutting",this._m,p,col,null,idx,!low); },
};
