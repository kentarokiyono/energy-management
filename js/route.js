"use strict";
/* ============ ルート: 時間倍率ゾーン・視覚距離⇔km の対応・ノート由来の検索 ============
 視覚空間(3D の道路上の距離 m)と実距離 km の対応は、等倍ゾーン(右左折/信号/CS 等)では 1:1、
 それ以外では 1:timeScale。Vis(km) は単調増加の区分線形関数。 */
const Route={
zones:[], K:[], V:[], base:60,
build(base,noZones){
 this.base=Math.max(1,base||1);
 this.zones=noZones?[]:rpScaleZones();
 const K=[0], V=[0];
 let k=0, v=0;
 for(const [a,b] of this.zones){
  if(a>k){ v+=(a-k)*1000/this.base; k=a; K.push(k); V.push(v); }
  const bb=Math.min(b,TOTAL_KM+1);
  if(bb>k){ v+=(bb-k)*1000; k=bb; K.push(k); V.push(v); }
 }
 const end=TOTAL_KM+1;
 if(end>k){ v+=(end-k)*1000/this.base; K.push(end); V.push(v); }
 this.K=K; this.V=V;
},
inZone(km){ for(const [a,b] of this.zones){ if(km<a) return false; if(km<=b) return true; } return false; },
/* 実寸で描く区間: 等倍ゾーン、または ×1 設定時の OSM 町区間全体 */
osmTown1x(km){ return this.base<=1&&typeof P!=="undefined"&&P.mode==="race"&&typeof OsmRoute!=="undefined"&&OsmRoute.townAt(km); },
real(km){ return this.inZone(km)||!!this.osmTown1x(km); },
/* 実寸区間の境界からの視覚距離で 0(区間内)→1 へ滑らかに (地形の段差防止) */
zoneFade(km,R=220){
 if(this.real(km)) return 0;
 let d=Infinity; const v=this.vis(km);
 const edges=this.zones.slice(); if(this.base<=1&&typeof OsmRoute!=="undefined") for(const t of OsmRoute.towns||[]) edges.push([t.km0,t.km1]);
 for(const [a,b] of edges) d=Math.min(d,Math.abs(v-this.vis(a)),Math.abs(v-this.vis(b)));
 if(d>=R) return 1; const t=d/R; return t*t*(3-2*t);
},
scaleAt(km){ return this.inZone(km)? 1 : this.base; },
vis(km){
 const K=this.K, V=this.V; if(!K.length) return km*1000/this.base;
 if(km<=0) return km*1000/this.scaleAt(0);
 let lo=0, hi=K.length-1;
 if(km>=K[hi]) return V[hi]+(km-K[hi])*1000/this.base;
 while(hi-lo>1){ const m=(lo+hi)>>1; if(K[m]<=km) lo=m; else hi=m; }
 return V[lo]+(V[hi]-V[lo])*(km-K[lo])/(K[hi]-K[lo]);
},
kmAtVis(v){
 const K=this.K, V=this.V; if(!K.length) return v*this.base/1000;
 if(v<=0) return v*this.scaleAt(0)/1000;
 let lo=0, hi=V.length-1;
 if(v>=V[hi]) return K[hi]+(v-V[hi])*this.base/1000;
 while(hi-lo>1){ const m=(lo+hi)>>1; if(V[m]<=v) lo=m; else hi=m; }
 return K[lo]+(K[hi]-K[lo])*(v-V[lo])/(V[hi]-V[lo]);
},
/* 他チームの車までの画面上の距離 [m]: 自車のいる所の縮尺 k (画面 1 m あたりの実距離の倍率) で測る。
 道の縮尺 (vis) で測ると、等倍ゾーンにいる自車から見て早送りの区間を走る車がほぼ止まって見え、自車がその区間に入ったとたん急に走り出して見えるため */
relDist(kSelf,kOther,k){ return (kOther-kSelf)*1000/Math.max(1,k||this.scaleAt(kSelf)); },
/* ---- ノート由来 ---- */
_limits:null,
limits(){
 if(this._limits) return this._limits;
 const L=RN_EVENTS.filter(e=>e.k==="limit").map(e=>[e.km,e.v]);
 // CS 構内 25 km/h (進入〜出口)
 for(const c of RP_CS){ L.push([c.km-0.12,RP_RULES.csEntryLimit]); }
 L.sort((a,b)=>a[0]-b[0]);
 // CS 出口後は直前の本線制限に戻す
 const out=[];
 for(let i=0;i<L.length;i++){
  out.push(L[i]);
  if(L[i][1]===RP_RULES.csEntryLimit){ let prev=60; for(let j=i-1;j>=0;j--) if(L[j][1]!==RP_RULES.csEntryLimit){ prev=L[j][1]; break; } out.push([L[i][0]+0.32,prev]); }
 }
 out.sort((a,b)=>a[0]-b[0]);
 return (this._limits=out);
},
limitAt(km){
 let lim=60; for(const [k,v] of this.limits()){ if(km>=k) lim=v; else break; }
 return lim;
},
maneuversIn(a,b){ return RP_MANEUVERS.filter(m=>m.km>=a&&m.km<b); },
eventsIn(a,b,kind){ return RN_EVENTS.filter(e=>e.km>=a&&e.km<b&&(!kind||e.k===kind)); },
nextManeuver(km){ for(const m of RP_MANEUVERS) if(m.km>km) return m; return null; },
csByN(n){ return RP_CS.find(c=>c.n===n); },
absHour(t){ return (t[0]-1)*24+t[1]+t[2]/60; },
};
/* ============ OSM の町区間 (js/data/route-osm.js) ============
 町ごとに曲率プログラム prog=[長さ,曲率,...] を持つ。H(km) は区間始点からの方位変化 (rad, 右 +)。
 読み込み時に区間内の動作・CS・ノートの事象の km を OSM 由来の位置へ写像する (TOTAL_KM 確定前に実行)。 */
const OsmRoute={
towns:[],
init(){
 if(typeof OSM_TOWNS==="undefined"||!OSM_TOWNS.length) return;
 for(const t of OSM_TOWNS){
  if(typeof RP_FINISH_PARK!=="undefined"&&t.name===RP_FINISH_PARK.town&&!t._park) this.parkTail(t,RP_FINISH_PARK);
  const D=[0], H=[0], K=[];
  for(let i=0;i<t.prog.length;i+=2){ const L=t.prog[i], k=t.prog[i+1]; K.push(k); D.push(D[D.length-1]+L); H.push(H[H.length-1]+L*k); }
  t.D=D; t.H=H; t.K=K; t.km1=t.km0+t.len/1000;
  this.towns.push(t);
 }
 this.apply();
},
/* ゴールの公園へ入る最後の道: 左折地点で OSM の道を切り、左へ曲がって直線でゴールへ (その先 after m まで道を伸ばす)。
 左折地点より先の交差道路・信号・ラウンドアバウト・橋・車線構成は捨てる (公園の中は 2 車線の構内路) */
parkTail(t,F){
 const dT=(F.turnNote-t.km0)*1000, out=[]; let d=0;
 for(let i=0;i<t.prog.length;i+=2){ const L=t.prog[i], k=t.prog[i+1]; if(d>=dT) break; const l=Math.min(L,dT-d); if(l>0) out.push(+l.toFixed(3),k); d+=L; }
 let hT=0; for(let i=0;i<out.length;i+=2) hT+=out[i]*out[i+1];
 t.man=Object.assign({},t.man,{[String(F.turnNote)]:[F.turnNote,+hT.toFixed(4)]});   // 左折地点はノートの km のまま (ゴールの km 写像で引き伸ばされないように)
 const arc=F.R*F.deg*Math.PI/180;
 out.push(+arc.toFixed(3),-1/F.R, F.len,0, F.after,0);
 const kT=F.turnNote;
 t.prog=out; t.len=dT+arc+F.len+F.after; t.finish=+(kT+(arc+F.len)/1000).toFixed(4); t._park=true;
 const cut=kT-0.004;
 t.arms=(t.arms||[]).filter(a=>a[0]<cut); t.sig=(t.sig||[]).filter(k=>k<cut); t.ped=(t.ped||[]).filter(k=>k<cut); t.rab=(t.rab||[]).filter(k=>k<cut);
 t.rabs=(t.rabs||[]).filter(r=>r.ks[0][0]<cut); t.bridges=(t.bridges||[]).filter(b=>b[0]<cut);
 t.prof=(t.prof||[]).filter(g=>g[0]<cut).map(g=>[g[0],Math.min(g[1],cut),g[2],g[3]]);
},
townAt(km){ for(const t of this.towns) if(km>=t.km0&&km<=t.km1) return t; return null; },
/* 道路断面: L=左端(自車線側, 正の値) / m1=中央分離帯の右端 (分離帯は 0..m1) / R=右端 / ow=対向車線なし
 既定は片側1車線の 2 車線道路 (L=R=5)。区間の両端 40 m で既定値から滑らかに変化 */
DEF_PROF:{L:5,m1:0,R:5,ow:false,dual:false},
_profSegs(t){
 if(t._ps) return t._ps;
 const S=(t.prof||[]).map(([a,b,n,med])=>({a,b,n,med})).sort((x,y)=>x.a-y.a);
 for(let i=1;i<S.length;i++) if(S[i].a-S[i-1].b<0.05&&S[i].a>S[i-1].b){ const g=(S[i-1].b+S[i].a)/2; S[i-1].b=g; S[i].a=g; }   // 短い隙間は埋める
 return (t._ps=S);
},
profAt(km){
 const t=this.townAt(km); if(!t) return this.dualAt(km)||this.DEF_PROF; if(!t.prof||!t.prof.length) return this.DEF_PROF;
 // ルートが曲がる交差点の前後 (±12 m で既定断面, 42 m で元に戻る) は 2 車線道路にする: 上下線が角で一緒に曲がらないように
 let wT=1; for(const m of RP_MANEUVERS){ if(m.osm!==t||!/^(L|R|veerL|veerR|uturn|rab)$/.test(m.turn)) continue; const d=Math.abs(km-m.km); if(d>=0.042) continue; if(m._bend==null) m._bend= m.turn==="rab"||m.turn==="uturn"? 9 : Math.abs(this.H(t,m.km+0.05)-this.H(t,m.km-0.05));   // ほぼまっすぐ抜ける交差点 (25° 未満) では絞らない
  if(m._bend>0.44) wT=Math.min(wT,clamp((d-0.012)/0.03,0,1)); }
 if(wT<1){ const v=this._profRaw(t,km), D=this.DEF_PROF; if(wT<=0) return D; return {L:D.L+(v.L-D.L)*wT, m1:v.m1*wT, R:D.R+(v.R-D.R)*wT, ow:v.ow&&wT>0.5, dual:v.dual, hw:(v.hw||0)*wT}; }
 return this._profRaw(t,km);
},
/* 上下線が分かれた幹線 (js/data/route-dual.js: Darwin の Tiger Brennan Drive 〜 Stuart Highway の 46 km 付近、Port Wakefield の手前 2898 km 〜 Adelaide)。片側 2 車線・外側と分離帯側に舗装の路肩 (hw)。
 分離帯の幅は実際の車道の間隔から。時間を縮めた区間は数 m で幅が何倍にも変わるので、中くらいの幅でそろえる */
/* 片側 3 車線以上の区間 [[km, km, 車線数], ...] (js/data/route-osm-attrs.js の lanes。Port Wakefield Road 〜 Northern Connector 〜 Adelaide)。300 m 未満の切れ目と、車線数の記録が無いだけの切れ目 (2 車線の記録がない所) はつなぎ、合流・分岐だけの短い所 (400 m 未満) は 2 車線のまま */
wideSegs(){
 if(this._wide) return this._wide; const o=[]; if(typeof OSM_ATTRS!=="undefined"&&OSM_ATTRS.seg) for(const [a,b,t] of OSM_ATTRS.seg){ if(a<2990||a>3019||parseInt(t.lanes)<3) continue; const q=o[o.length-1]; if(q&&(a-q[1]<.3||!OSM_ATTRS.seg.some(s=>s[1]>q[1]+.01&&s[0]<a-.01&&parseInt(s[2].lanes)<3))) q[1]=Math.max(q[1],b); else o.push([a,b,3]); }
 return (this._wide=o.filter(q=>q[1]-q[0]>=.4)); },
wideAt(km){ let w=0; const v=Route.vis(km); for(const [a,b] of this.wideSegs()){ if(km<a-6||km>b+6) continue; w=Math.max(w,clamp(Math.min(v-Route.vis(a),Route.vis(b)-v)/60+.5,0,1)); } return w*w*(3-2*w); },
dualAt(km){
 const D=typeof ROUTE_DUAL!=="undefined"&&!P.event? ROUTE_DUAL.find(d=>km>=d[0][0]&&km<=d[d.length-1][0]+0.06) : null; if(!D||(km>D[D.length-1][0]&&!this.townAt(D[D.length-1][0]+0.06))) return null; km=Math.min(km,D[D.length-1][0]);   // 町の道幅が始まるまでのすき間 (50 m 未満) は最後の値
 let lo=0, hi=D.length-1; while(hi-lo>1){ const m=(lo+hi)>>1; if(D[m][0]<=km) lo=m; else hi=m; }
 const a=D[lo], b=D[hi], sep=a[1]+(b[1]-a[1])*(km-a[0])/((b[0]-a[0])||1), v=Route.vis(km), kE=D[D.length-1][0], town=(k)=>!!this.townAt(k),   // 端は 150 m で 2 車線道路に (町の道幅につながる端はそのまま)
  end=Math.min(town(kE+0.06)?1:clamp((Route.vis(kE)-v)/150,0,1), town(D[0][0])?1:clamp((v-Route.vis(D[0][0]))/150,0,1));
 let k=1; if(Route.base>1){ k=0; if(this._dzZ!==Route.zones){ this._dzZ=Route.zones; this._dz=[];
   for(const [x,y] of Route.zones){ const q=this._dz[this._dz.length-1]; if(q&&x<=q[1]+1e-6) q[1]=Math.max(q[1],y); else this._dz.push([x,y]); } }
  for(const [x,y] of this._dz) if(km>=x&&km<=y) k=clamp(Math.min(x<=0?1e9:v-Route.vis(x),Route.vis(y)-v)/120,0,1); }
 const W=7+3.5*this.wideAt(km), m=clamp(sep-W,5,28), tE=this.townAt(kE+0.06), g=tE&&tE.prof&&tE.prof[0], w=g?clamp((Route.vis(kE)-v)/150,0,1):1, u=w*w*(3-2*w);   // 町につながる端: 150 m かけて町の道幅へ
 let m1=(14+(m-14)*k)*end, L=5+(W-5)*end; if(g&&g[3]>=0){ m1=g[3]+(m1-g[3])*u; L=g[2]*3.5+(L-g[2]*3.5)*u; }
 const kerb=Math.min(clamp((km-314.3)/.03,0,1),clamp((317.95-km)/.05,0,1));
 return {L,m1,R:m1+L,ow:false,dual:true,taper:end<1&&!kerb,hw:end*u*(1-kerb)};   // Katherine の町の中は縁石のある道
},
_profRaw(t,km){
 { const d=t.km0===0? this.dualAt(km) : null; if(d) return d; }
 const S=this._profSegs(t), TP=0.04, D=this.DEF_PROF, D0=(t.km0>0&&this.dualAt(t.km0-0.05))||D;   // D0: 町に入る前の道幅
 const val=(g)=>{ const L=Math.max(4.6,g.n*3.5), ow=g.med<0, m1=ow?0:g.med; return {L,m1,R:ow?0.8:m1+L,ow}; };
 const mix=(a,b,w)=>({L:a.L+(b.L-a.L)*w, m1:a.m1+(b.m1-a.m1)*w, R:a.R+(b.R-a.R)*w, ow:(w<0.5?a.ow:b.ow), dual:true, hw:(a.hw||0)+((b.hw||0)-(a.hw||0))*w});
 for(let i=0;i<S.length;i++){
  const g=S[i]; if(km<g.a||km>g.b) continue;
  const prev=i>0&&Math.abs(S[i-1].b-g.a)<1e-6? val(S[i-1]) : i===0? D0 : D, next=i<S.length-1&&Math.abs(S[i+1].a-g.b)<1e-6? val(S[i+1]) : D, v=val(g);
  // 区間の始まり/終わりの TP で前後の断面からなめらかに変化 (隣接区間との境界は中点で 0.5)
  const TQ=Math.min(TP*2,(g.b-g.a)*0.45), da=(km-g.a)/TQ, db=(g.b-km)/TQ;   // 80 m かけて (短い区間はその半分まで)
  if(da<1) return mix(prev,v,prev===D? da : 0.5+0.5*da);
  if(db<1) return mix(next,v,next===D? db : 0.5+0.5*db);
  return mix(v,v,1);
 }
 return D;
},
H(t,km){
 const d=clamp((km-t.km0)*1000,0,t.len), D=t.D;
 let lo=0, hi=D.length-1;
 while(hi-lo>1){ const m=(lo+hi)>>1; if(D[m]<=d) lo=m; else hi=m; }
 return t.H[lo]+(d-D[lo])*(t.K[lo]||0);
},
/* 立体交差: 経路の橋で下を道路がくぐる所は路面を持ち上げる → {h:高さ m, deck:橋桁の上か}
 下の道路の幅 + 4 m を平らな橋桁、その前後 90 m をなめらかな坂 (約 6 %) にする */
CLEAR:5.6, RAMP:0.09,
bumpAt(km){
 const t=this.townAt(km); if(!t||!t.bridges||!t.bridges.length) return null;
 let h=0, deck=false;
 for(const [k0,k1,under,wr] of t.bridges){
  for(const [ku,,,uh,kind] of under||[]){
   if(kind==="water"||(Array.isArray(wr)&&ku>=wr[0]&&ku<=wr[1])) continue;   // 水面の上は持ち上げない (下の地面を下げる)
   const C= kind==="rail"? this.CLEAR_RAIL : this.CLEAR;
   const dS=((uh||3.5)+4)/1000, d=Math.abs(km-ku);
   if(d<=dS){ h=Math.max(h,C); deck=true; continue; }
   if(d<dS+this.RAMP){ const x=(d-dS)/this.RAMP; h=Math.max(h,C*0.5*(1+Math.cos(Math.PI*x))); }
  }
 }
 return h>0? {h,deck} : null;
},
CLEAR_RAIL:6.6,
/* 町の外の立体交差 (js/data/route-crossings.js: Overture の道路・鉄道とルートの交点と段の上下)。上下線・複線など並ぶ線は 1 か所にまとめ、
 lines に中心からの道沿いの距離 d (m, 実寸) を持つ。rel 1 = 上を高架が通る / -1 = ルートが橋で上を渡る。a: 交わる線の向き (道の進む向きから右へ +, ±90° が直交) */
gseps(){
 try{ if(P.event) return []; }catch(e){ return []; }   // イベントの演出は変えない
 if(this._gs) return this._gs; const out=[]; this._gs=out;
 if(typeof ROUTE_CROSSINGS==="undefined") return out;
 const norm=a=>{ a=((a%Math.PI)+Math.PI)%Math.PI; return a>Math.PI/2? a-Math.PI : a; };
 const R=ROUTE_CROSSINGS.filter(r=>r[3]!==0&&Math.abs(Math.sin(r[1]))>0.4&&!this.townAt(r[0])).sort((a,b)=>a[0]-b[0]);
 for(const r of R){ const a=norm(r[1]), g=out[out.length-1];
  if(g&&g.rel===r[3]&&r[0]-g.k1<=0.06&&Math.abs(norm(a-g.a))<0.3){ g.k1=r[0]; g.m.push(r); continue; }
  out.push({k0:r[0],k1:r[0],a,rel:r[3],m:[r]}); }
 // ノートにだけある鉄道の橋 (Railway Overpass・Bridge over train tracks など): 道が線路の上を渡る (幹線の立体交差はこの形)。交わる角度は地点ごとに決める
 for(const e of RN_EVENTS) if(e.k==="rail"&&!e.osm&&/overpass|bridge/i.test(e.t||"")&&!this.townAt(e.km)&&!(typeof Gulf!=="undefined"&&Gulf.on(e.km))&&!out.some(g=>e.km>g.k0-1&&e.km<g.k1+1)){ const u=Math.abs(Math.sin(e.km*12.9898)*43758.5453)%1; out.push({k0:e.km,k1:e.km,a:(u<.5?-1:1)*(1.02+.9*(u%.5)),rel:-1,m:[[e.km,0,"r",-1,0,1,""]]}); }
 for(const g of out){
  g.km=(g.k0+g.k1)/2; g.rail=g.m.every(r=>r[2]==="r"); g.name=(g.m.find(r=>r[6])||[])[6]||"";
  g.half= g.rail? 2.3 : g.m.some(r=>r[2]==="m")? 6.0 : 4.8;   // 1 本の線の半分の幅 (上下線は別の線): 線路 1 本 / 高速 3 車線+路肩 / 幹線 2 車線+路肩
  g.lines=g.m.map(r=>({d:(r[0]-g.km)*1000, rail:r[2]==="r"}));
  g.sin=Math.max(0.45,Math.abs(Math.sin(g.a)));
  g.Ld=(g.k1-g.k0)*500+(g.half+3)/g.sin;   // 橋桁 (ルートが上を渡る所) の道沿いの半分の長さ
 }
 return out;
},
/* 町の外の立体交差でルートが上を渡る所の持ち上げ (見た目の距離で: 時間を縮めた区間でも同じ形) → {h, deck} */
gsepBump(km){
 const G=this.gseps(); if(!G.length) return null; let h=0, deck=false, v=null;
 for(const g of G){ if(g.rel!==-1||Math.abs(km-g.km)>6) continue;
  if(v==null) v=Route.vis(km); const d=Math.abs(v-Route.vis(g.km)), C=g.rail? this.CLEAR_RAIL : this.CLEAR;
  if(d<=g.Ld){ h=Math.max(h,C); deck=true; continue; }
  if(d<g.Ld+90){ const x=(d-g.Ld)/90; h=Math.max(h,C*0.5*(1+Math.cos(Math.PI*x))); } }
 return h>0? {h,deck} : null;
},
gsepNear(km,w){ for(const g of this.gseps()) if(km>=g.k0-w&&km<=g.k1+w) return g; return null; },
/* 水面 (川・海) の上の橋の区間か → {depth: 水面下の深さ m, edge: 0..1 岸からの近さ, k0, k1} */
/* 町の外の、川を渡る長い橋 (位置は Overture Maps Foundation の transportation: © OpenStreetMap contributors, ODbL。深さは推定)。bank: 岸の斜面の長さ m, w: 水のある範囲 km, trees: 岸の林 */
RIVERS:[{k0:314.053,k1:314.304,depth:11,bank:60,w:[314.158,314.196],name:"Katherine River"}],
riverAt(km,pad=0){ if(P.event) return null; for(const r of this.RIVERS) if(km>=r.k0-pad&&km<=r.k1+pad) return r; return null; },
wetAt(km){ const r=this.riverAt(km); return !!r&&km>r.w[0]-.008&&km<r.w[1]+.008; },   // 川の水面の上 (木を置かない)
waterAt(km){
 const rv=this.riverAt(km); if(rv) return {depth:rv.depth,edge:clamp(Math.min(km-rv.k0,rv.k1-km)*1000/rv.bank,0,1),k0:rv.k0,k1:rv.k1,river:rv};
 const t=this.townAt(km); if(!t||!t.bridges) return null;
 for(const [k0,k1,under,wr] of t.bridges){
  if(!Array.isArray(wr)) continue;
  const a=wr[0]-0.008, b=wr[1]+0.008;          // 岸の斜面の分だけ広げる
  if(km>=a&&km<=b){ const e=Math.min(km-a,b-km)*1000; return {depth:4.5, edge:clamp(e/12,0,1), k0:a, k1:b}; }
 }
 return null;
},
/* ノート km → OSM km: 動作の対応点で区分線形 (両端は傾き 1 で外挿) */
mapper(t){
 const P=Object.entries(t.man).map(([k,v])=>[+k,v[0]]).sort((a,b)=>a[0]-b[0]);
 if(t.cs) for(const c of RP_CS) if(t.cs[c.n]!=null) P.push([c.km,t.cs[c.n]]);
 if(t.finish!=null) P.push([RP_FINISH.km,t.finish]);
 P.sort((a,b)=>a[0]-b[0]);
 const f=(k)=>{
  if(!P.length) return k;
  if(k<=P[0][0]) return P[0][1]+(k-P[0][0]);
  for(let i=1;i<P.length;i++) if(k<=P[i][0]){ const a=P[i-1], b=P[i]; return b[0]>a[0]? a[1]+(b[1]-a[1])*(k-a[0])/(b[0]-a[0]) : b[1]; }
  const z=P[P.length-1]; return z[1]+(k-z[0]);
 };
 const a=P.length? P[0][0]-(P[0][1]-t.km0) : t.km0, b=P.length? P[P.length-1][0]+(t.km1-P[P.length-1][1]) : t.km1;
 return {f,a,b};
},
apply(){
 const snap=(k,list,w)=>{ let best=k, bd=w; for(const s of list||[]){ const d=Math.abs(s-k); if(d<bd){ bd=d; best=s; } } return best; };
 for(const t of this.towns){
  const {f,a,b}=this.mapper(t), inT=(k)=>k>=a&&k<=b;
  for(const m of RP_MANEUVERS){
   if(!inT(m.km)) continue;
   const v=t.man[String(m.km)];
   m.noteKm=m.km; m.km= v? v[0] : f(m.km); m.osm=t; m.osmHin= v? v[1] : null;
   if(m.warnKm!=null) m.warnKm=f(m.warnKm);
  }
  for(const c of RP_CS) if(inT(c.km)) c.km= t.cs&&t.cs[c.n]!=null? t.cs[c.n] : f(c.km);
  if(inT(RP_FINISH.km)) RP_FINISH.km= t.finish!=null? t.finish : f(RP_FINISH.km);
  for(const tr of RP_TRAPS) if(inT(tr.km)) tr.km=f(tr.km);
  const r=RP_RULES; if(inT(r.driverChange.km)) r.driverChange.km=f(r.driverChange.km);
  if(inT(r.saturdayNoSouthOfPA.km)) r.saturdayNoSouthOfPA.km=f(r.saturdayNoSouthOfPA.km);
  for(const e of RN_EVENTS){
   if(!inT(e.km)) continue;
   let k=f(e.km);
   if(e.k==="signal") k=snap(k,t.sig,0.25);
   else if(e.k==="pedlight") k=snap(k,(t.ped||[]).concat(t.sig),0.25);
   else if(e.k==="roundabout") k=snap(k,t.rab,0.25);
   if(e.km2!=null) e.km2=f(e.km2);
   e.km=k; e.osm=true;
  }
  for(const row of RN_ROWS) if(inT(row[0])) row[0]=+f(row[0]).toFixed(3);
  // ノートに無い OSM の信号も置く (等倍ゾーンの交差点)
  for(const k of t.sig||[]){ if(!RN_EVENTS.some(e=>(e.k==="signal"||e.k==="pedlight")&&Math.abs(e.km-k)<0.06)) RN_EVENTS.push({km:k,k:"signal",t:"(OSM) Traffic lights",osm:true}); }
 }
 this.mergeAttrs();
 RP_MANEUVERS.sort((a,b)=>a.km-b.km); RN_EVENTS.sort((a,b)=>a.km-b.km);
},
/* 町の外: OSM の道路の属性 (js/data/route-osm-attrs.js。km はノートに合わせ済み) をノートの出来事に混ぜる。方針 (tools/osm_conflicts.py):
 信号・キャトルグリッド・踏切・橋は、ノートの物から 1 km 以内の同じ種類の OSM の物があればその位置へ。片方だけの物は両方残す。
 脇道は、ノートに無い大きい道 (trunk/primary/secondary/tertiary) を足す。速度はノートの値のまま (OSM の変わり目は足さない) */
mergeAttrs(){
 if(typeof OSM_ATTRS==="undefined"||!OSM_ATTRS.pts) return;
 const out=(k)=>!this.townAt(k), A=OSM_ATTRS;
 const osm={signal:[],grid:[],rail:[],bridge:[]};
 for(const [k,t] of A.pts) if(out(k)&&osm[t]) osm[t].push({km:k,t:""});
 let pb=false; for(const [a,,t] of A.seg){ const b=(t.bridge==="yes"||t.bridge==="viaduct")&&!/^motorway/.test(t.highway||"");   /* 高速は並行する別の道を拾った物 (ルートは高速を通らない) */ if(b&&!pb&&out(a)) osm.bridge.push({km:a,t:t.name||""}); pb=b; }
 const kindOf=(e)=>{   // ノートの出来事 → 比べる種類 (踏切ではない鉄道の橋・立体交差、上を道が通る橋は比べない)
  if(e.k==="signal"||e.k==="grid") return e.k;
  if(e.k==="rail") return /level crossing|rail(way)? crossing(?!.*overpass)/i.test(e.t||"")? "rail" : null;
  if(e.k==="bridge"||e.k==="river") return /overhead|overpass|over road|over train/i.test(e.t||"")? null : "bridge";
  return null; };
 const NAME={signal:"Traffic lights",grid:"Cattle grid",rail:"Railway level crossing",bridge:"Bridge"};
 for(const kind in osm){
  const O=osm[kind], used=new Set();
  const N=RN_EVENTS.filter(e=>!e.osm&&out(e.km)&&kindOf(e)===kind).sort((a,b)=>a.km-b.km);
  for(const e of N){ let bi=-1, bd=1.0;
   for(let i=0;i<O.length;i++){ if(used.has(i)) continue; const d=Math.abs(O[i].km-e.km); if(d<=bd){ bd=d; bi=i; } }
   if(bi>=0){ used.add(bi); e.noteKm=e.km; e.km=O[bi].km; e.osmAttr=true; } }
  const over=kind==="rail"? RN_EVENTS.filter(e=>!e.osm&&e.k==="rail"&&/overpass|bridge/i.test(e.t||"")).map(e=>e.km) : [];   // ノートが「立体交差」と書く所の近くの踏切は同じ線路。両方は描かない
  O.forEach((o,i)=>{ if(!used.has(i)&&!over.some(k=>Math.abs(k-o.km)<1)) RN_EVENTS.push({km:o.km,k:kind,t:`(OSM) ${NAME[kind]}${o.t?" "+o.t:""}`,osm:true,osmAttr:true}); });
 }
 const MAJOR=/^(trunk|primary|secondary|tertiary)$/, seen=new Set();
 const nside=RN_EVENTS.filter(e=>e.k==="sideroad").map(e=>e.km), sig=RN_EVENTS.filter(e=>e.k==="signal").map(e=>e.km);   // 信号の交差点は景色が交差道路を作る
 for(const [k,sd,name,hw] of A.side||[]){
  if(!MAJOR.test(hw)||!out(k)||nside.some(x=>Math.abs(x-k)<=0.3)||sig.some(x=>Math.abs(x-k)<=0.15)) continue;
  const key=sd+"|"+name+"|"+Math.round(k*10); if(seen.has(key)) continue; seen.add(key);
  RN_EVENTS.push({km:k,k:"sideroad",t:`(OSM) ${name}`,v:sd==="R"?"R":"L",osm:true,osmAttr:true});
 }
},
};
OsmRoute.init();
