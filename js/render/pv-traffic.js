"use strict";
/* ============ 画質「PV」の一般車 (road-vehicles.js に重ねる) ============
 丸みのある車体・曲がったガラス・切り抜いたホイールアーチ・車体に沿った灯火とグリルの立体に替える (assets/pv/cars.bin。実在の車の意匠は写していない)。
 寸法・追従・衝突判定・塗色の選び方は元のまま。近い車は細かい形、少し離れた車と駐車車両は軽い形、遠い車は元の形 */
const PVCars={
 st:"", M:null, B:null, _p:{},
 use(kind){ if(!PV.on()||kind==="carnival") return false; if(this.st!=="ok"){ this.load(); return false; } return !!this.M[kind==="caravan"?"suv":kind]; },
 load(){ if(this.st) return; this.st="load"; const G=n=>fetch("assets/pv/"+n+PV.V).then(r=>{ if(!r.ok) throw new Error(n+" "+r.status); return n.endsWith(".json")?r.json():r.arrayBuffer(); });
  Promise.all([G("cars.json"),G("cars.bin")]).then(([m,b])=>{ this.M=m; this.B=b; this.st="ok"; }).catch(e=>{ this.st="ng"; console.error("[pv] 車のデータが読めません",e); }); },
 /* 三角形ごとの並び (RoadVehicles と同じ形) に展げる */
 parts(kind,l){ const key=kind+l; if(this._p[key]) return this._p[key]; const tow=kind==="caravan", e=this.M[tow?"suv":kind], b={}, dz=tow? RoadVehicles.specs.suv.L/2-RoadVehicles.specs.caravan.L/2 : 0;
  for(const [k,[o,nv,ni]] of Object.entries(e.lod[l])){ const q=new Int16Array(this.B,o,nv*3), n=new Int8Array(this.B,o+nv*6,nv*3), c=new Uint8Array(this.B,o+nv*9,nv*3); let io=o+nv*12; io+=io&1; const ix=new Uint16Array(this.B,io,ni), P=new Float32Array(ni*3), N=new Float32Array(ni*3), C=new Float32Array(ni*3);
   for(let i=0;i<ni;i++){ const j=ix[i]*3; for(let a=0;a<3;a++){ P[i*3+a]=q[j+a]/4000+(a===2?dz:0); N[i*3+a]=n[j+a]/127; const v=c[j+a]/255; C[i*3+a]=v*v; } } b[k]={p:P,n:N,c:C,uv:null}; }
  if(tow){ const O=this.P0.call(RoadVehicles,"caravan",true).bs.b, z0=dz+RoadVehicles.specs.suv.L/2-.08;   // 後ろに引くキャラバンは元の形
   for(const k in O){ const s=O[k], p=[],n=[],c=[]; for(let i=0;i<s.p.length;i+=9) if(Math.min(s.p[i+2],s.p[i+5],s.p[i+8])>z0) for(let j=i;j<i+9;j++){ p.push(s.p[j]); n.push(s.n[j]); c.push(s.c[j]); }
    if(!p.length) continue; const t=b[k]||(b[k]={p:new Float32Array(0),n:new Float32Array(0),c:new Float32Array(0),uv:null}), cat=(x,y)=>{ const r=new Float32Array(x.length+y.length); r.set(x); r.set(y,x.length); return r; }; t.p=cat(t.p,p); t.n=cat(t.n,n); t.c=cat(t.c,c); } }
  return this._p[key]={bs:{b},hy:e.hy,ty:e.ty,lampX:e.lampX}; },
};
PVCars.P0=RoadVehicles.parts;
(function(){
 const R0=RoadVehicles.range;
 /* fine: "park" 駐車車両 / true 近い車 / false 遠い車 */
 RoadVehicles.parts=function(kind,fine){ return fine&&PVCars.use(kind)? PVCars.parts(kind,1) : PVCars.P0.call(this,kind,!!fine); };
 const geo=(kind,l)=>l<2? RoadVehicles.geometry.call({parts:()=>PVCars.parts(kind,l),specs:RoadVehicles.specs},kind,true) : RoadVehicles.geometry(kind,false);
 RoadVehicles.range=function(g,d){ const u=g.userData; if(!u.kind||!PVCars.use(u.kind)) return R0.call(this,g,d);
  const l=GFX.pvLevel()<2&&d<(u.pvl===0?30:24)? 0 : d<(u.pvl===2?80:95)? 1 : 2; if(l===u.pvl) return; if(g.children.some(m=>m.userData._dentOwn)) return; u.pvl=l; u.fine=l<2;
  const next=geo(u.kind,l); for(const m of g.children){ const k=m.userData.roadPart; if(!k||!next[k]) continue; m.geometry=next[k]; if(k==="glass"&&m.material.transparent!==(l<2)){ Object.assign(m.material,{transparent:l<2,opacity:l<2?.90:1,depthWrite:l===2}); m.material.needsUpdate=true; } } };
 /* 「PV」を選んでいる間に読んでおく (最初の町から新しい形で出る) */
 const t=setInterval(()=>{ if(PVCars.st) return clearInterval(t); if(PV.on()) PVCars.load(); },700);
})();
