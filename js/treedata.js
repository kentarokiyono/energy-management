"use strict";
/* ============ 道沿いの実際の木 (js/data/trees/t000.bin〜。tools/fetch_trees.py が Meta/WRI の 1 m 樹冠高から作る, CC BY 4.0) ============
 100 km ごとのファイルを、その近くを走るときだけ読む。道から 150 m 以内の木 1 本ずつ (km・横の距離・高さ・樹冠の半径)
 無い区間は今までどおり決まり (biome・土地の種類) で置く。読み込み中に作ったチャンクには、読めてから木を足す */
const TreeData={
 FILE_KM:100, BLK:0.1, NEAR:150,
 files:new Map(),   // 番号 → {st:"load"|"ok"|"none", d}
 on(){ return typeof P!=="undefined"&&P.mode==="race"&&!/[?&]notrees\b/.test(location.search); },
 decode(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf);
  if(String.fromCharCode(u8[0],u8[1],u8[2],u8[3])!=="TRE1") throw new Error("木のファイルではありません");
  const km0=dv.getUint32(4,true), B=dv.getUint16(8,true); let o=10;
  const start=new Uint32Array(B+1), cov=new Uint8Array(B*4); let n=0;
  for(let b=0;b<B;b++){ start[b]=n; n+=dv.getUint16(o,true); for(let k=0;k<4;k++) cov[b*4+k]=u8[o+2+k]; o+=6; }
  start[B]=n;
  const km=new Float64Array(n), off=new Float32Array(n), h=new Float32Array(n), r=new Float32Array(n);
  for(let b=0,i=0;b<B;b++) for(;i<start[b+1];i++){ km[i]=km0+(b+u8[o]/256)*this.BLK; off[i]=dv.getInt16(o+1,true)/10; h[i]=u8[o+3]/4; r[i]=u8[o+4]/10; o+=5; }
  return {km0,B,start,cov,km,off,h,r};
 },
 load(fi){
  if(fi<0||this.files.has(fi)) return; const e={st:"load",d:null}; this.files.set(fi,e);
  const v=(typeof TrendLoad!=="undefined"&&TrendLoad.ver())||"";
  fetch("js/data/trees/t"+String(fi).padStart(3,"0")+".bin?v="+v).then(r=>{ if(!r.ok) throw new Error(r.status); return r.arrayBuffer(); })
   .then(buf=>{ e.d=this.decode(buf); e.st="ok"; this.arrived(); })
   .catch(()=>{ e.st="none"; this.arrived(); });
 },
 /* km の近くのファイルを読み始める */
 need(km){ if(!this.on()) return; const fi=Math.floor(km/this.FILE_KM); this.load(fi); if(km-fi*this.FILE_KM>this.FILE_KM-40) this.load(fi+1); },
 /* [kmA, kmB) の状態: "ok" 全部読めた / "load" 読み込み中 / "none" 無い (決まりで置く) */
 state(kmA,kmB){ if(!this.on()) return "none"; let st="ok";
  for(let fi=Math.floor(kmA/this.FILE_KM);fi<=Math.floor((kmB-1e-9)/this.FILE_KM);fi++){ const e=this.files.get(fi); if(!e||e.st==="none") return "none"; if(e.st==="load") st="load"; } return st; },
 /* [kmA, kmB) の木ごとに fn(km, off, h, r) */
 each(kmA,kmB,fn){
  for(let fi=Math.floor(kmA/this.FILE_KM);fi<=Math.floor((kmB-1e-9)/this.FILE_KM);fi++){ const e=this.files.get(fi); if(!e||e.st!=="ok") continue; const d=e.d;
   const b0=Math.max(0,Math.floor((kmA-d.km0)/this.BLK)), b1=Math.min(d.B,Math.ceil((kmB-d.km0)/this.BLK));
   for(let i=d.start[b0];i<d.start[b1];i++){ const k=d.km[i]; if(k>=kmA&&k<kmB) fn(k,d.off[i],d.h[i],d.r[i]); } } },
 /* 読めたとき: 木なしで作ったチャンクに木を足す */
 arrived(){ if(typeof View==="undefined"||!View.road||typeof Scenery==="undefined") return;
  for(const c of View.road.chunks){ const u=c.mesh&&c.mesh.userData; if(u&&u.treeMiss&&this.state(u.kmA,u.kmB)!=="load") Scenery.treeOverlay(View,c); } },   /* 無かったときは決まりで足す */
};
