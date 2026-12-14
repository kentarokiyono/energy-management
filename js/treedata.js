"use strict";
/* ============ 道沿いの実際の植生 (js/data/veg/v000.bin〜。tools/fetch_veg10.py が ESA WorldCover 10 m から作る, CC BY 4.0) ============
 道に沿って 10 m ごと・道の横 -150〜+150 m の 10 m マスごとに 0 裸地など / 1 木 / 2 低木 / 3 草。100 km ごとのファイルを、その近くを走るときだけ読む。
 無い区間は今までどおり決まり (biome・土地の種類) で置く。読み込み中に作ったチャンクには、読めてから足す */
const TreeData={
 FILE_KM:100, NEAR:150,
 files:new Map(),   // 番号 → {st:"load"|"ok"|"none", d}
 on(){ return typeof P!=="undefined"&&P.mode==="race"&&!/[?&]notrees\b/.test(location.search); },
 decode(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf);
  if(String.fromCharCode(u8[0],u8[1],u8[2],u8[3])!=="VEG1") throw new Error("植生のファイルではありません");
  const km0=dv.getUint32(4,true), R=dv.getUint32(8,true), C=u8[12], cell=u8[13], row=u8[14], lo=new Uint32Array(R), hi=new Uint32Array(R);
  for(let r=0;r<R;r++){ lo[r]=dv.getUint32(16+r*8,true); hi[r]=dv.getUint32(20+r*8,true); }
  return {km0,R,C,cell,row,lo,hi};
 },
 load(fi){
  if(fi<0||this.files.has(fi)) return; const e={st:"load",d:null}; this.files.set(fi,e);
  const v=(typeof TrendLoad!=="undefined"&&TrendLoad.ver())||"";
  fetch("js/data/veg/v"+String(fi).padStart(3,"0")+".bin?v="+v).then(r=>{ if(!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
   .then(buf=>{ e.d=this.decode(buf); e.st="ok"; this.arrived(); })
   .catch(()=>{ e.st="none"; this.arrived(); });
 },
 /* km の近くのファイルを読み始める */
 need(km){ if(!this.on()) return; const fi=Math.floor(km/this.FILE_KM); this.load(fi); if(km-fi*this.FILE_KM>this.FILE_KM-40) this.load(fi+1); },
 /* [kmA, kmB) の状態: "ok" 全部読めた / "load" 読み込み中 / "none" 無い (決まりで置く) */
 state(kmA,kmB){ if(!this.on()) return "none"; let st="ok";
  for(let fi=Math.floor(kmA/this.FILE_KM);fi<=Math.floor((kmB-1e-9)/this.FILE_KM);fi++){ const e=this.files.get(fi); if(!e||e.st==="none") return "none"; if(e.st==="load") st="load"; } return st; },
 /* [kmA, kmB) のマスごとに fn(km, off, 種類 1 木 / 2 低木 / 3 草, マスの幅 m)。km・off はマスの中心 */
 each(kmA,kmB,fn){
  for(let fi=Math.floor(kmA/this.FILE_KM);fi<=Math.floor((kmB-1e-9)/this.FILE_KM);fi++){ const e=this.files.get(fi); if(!e||e.st!=="ok") continue; const d=e.d, rk=d.row/1000;
   const r0=Math.max(0,Math.ceil((kmA-d.km0)/rk-1e-9)), r1=Math.min(d.R,Math.ceil((kmB-d.km0)/rk-1e-9)), half=(d.C-1)/2;
   for(let r=r0;r<r1;r++){ const lo=d.lo[r], hi=d.hi[r]; if(!lo&&!hi) continue; const km=d.km0+r*rk;
    for(let j=0;j<d.C;j++){ const v= j<16? (lo>>>(2*j))&3 : (hi>>>(2*(j-16)))&3; if(v) fn(km,(j-half)*d.cell,v,d.cell); } } } },
 /* km・横の距離 off の点のマスの種類 (0 裸地など / 1 木 / 2 低木 / 3 草)。読めていなければ -1 */
 cls(km,off){ const fi=Math.floor(km/this.FILE_KM), e=this.files.get(fi); if(!e||e.st!=="ok") return -1; const d=e.d;
  const r=Math.round((km-d.km0)*1000/d.row), j=Math.round(off/d.cell+(d.C-1)/2); if(r<0||r>=d.R||j<0||j>=d.C) return -1;
  return j<16? (d.lo[r]>>>(2*j))&3 : (d.hi[r]>>>(2*(j-16)))&3; },
 /* 読めたとき (または無かったとき): 読み込み中に作ったチャンクに足す */
 arrived(){ if(typeof View==="undefined"||!View.road||typeof Scenery==="undefined") return;
  for(const c of View.road.chunks){ const u=c.mesh&&c.mesh.userData; if(u&&u.treeMiss&&this.state(u.kmA,u.kmB)!=="load") Scenery.treeOverlay(View,c); }
  if(typeof Grass!=="undefined"&&Grass.reset) Grass.reset(); },   // 近くの草も作り直す
};
