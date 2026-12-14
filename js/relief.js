"use strict";
/* ============ 道の両側の実際の起伏 (js/data/route-relief.bin。tools/fetch_relief.py が Copernicus DEM GLO-30 から作る) ============
 100 m ごと・道の横 ±38〜900 m の地面の高さ (道との差)。ページを開いたときに読む。
 道を作り直す (View.resetRoad) ときに読めていれば使う (途中から使うとチャンクの境で段ができるので、作り直すまで切り替えない)。
 時間を縮めた区間は、道 1 m で実際の何十 m も進むので、道の 2 km ごとに、その真ん中の実際の場所の地形を等倍で当てはめる
 (丘・谷が実際の大きさで見える。区間の境は前後 300 m で混ぜて段を作らない) */
const Relief={
 d:null, active:false, SM:25,
 load(){ if(this._p||typeof fetch==="undefined") return; const v=(typeof TrendLoad!=="undefined"&&TrendLoad.ver())||"";
  this._p=fetch("js/data/route-relief.bin?v="+v).then(r=>{ if(!r.ok) throw new Error(r.status); return r.arrayBuffer(); }).then(b=>{ this.d=this.decode(b); }).catch(()=>{}); },
 decode(buf){
  const u8=new Uint8Array(buf), dv=new DataView(buf);
  if(String.fromCharCode(u8[0],u8[1],u8[2],u8[3])!=="REL1") throw new Error("起伏のファイルではありません");
  const R=dv.getUint32(4,true), row=dv.getUint16(8,true), K=u8[10], offs=[]; for(let i=0;i<K;i++) offs.push(dv.getUint16(12+i*2,true));
  const raw=new Int8Array(buf,12+K*2,R*K*2), z=new Float32Array(R*K*2); for(let i=0;i<z.length;i++) z[i]=raw[i];
  // 前後 ±SM 行でならした形 (累積和)
  const W=K*2, cs=new Float64Array((R+1)*W), sm=new Float32Array(R*W);
  for(let r=0;r<R;r++) for(let j=0;j<W;j++) cs[(r+1)*W+j]=cs[r*W+j]+z[r*W+j];
  for(let r=0;r<R;r++){ const a=Math.max(0,r-this.SM), b=Math.min(R,r+this.SM+1); for(let j=0;j<W;j++) sm[r*W+j]=(cs[b*W+j]-cs[a*W+j])/(b-a); }
  return {R,row:row/1000,K,offs,z,sm};
 },
 G:2000, B:300,
 /* 時間を縮めた区間の高さ: km → 道の上の距離 v。2 km ごとの区間 i の真ん中の実際の場所から等倍で */
 atGame(km,off){
  if(!this.active||!this.d) return 0;
  const G=this.G, B=this.B, v=Route.vis(km), i=Math.floor(v/G), u=v-i*G;
  const seg=(k)=>{ const c=k*G+G/2; return this.at(Route.kmAtVis(c)+(v-c)/1000,off,false); };
  if(u<B){ const w=0.5+0.5*u/B; return seg(i)*w+seg(i-1)*(1-w); }
  if(u>G-B){ const w=0.5+0.5*(G-u)/B; return seg(i)*w+seg(i+1)*(1-w); }
  return seg(i); },
 /* 道を作り直すときに呼ぶ: 読めていれば、この道ではずっと使う */
 begin(){ this.active=!!this.d&&typeof P!=="undefined"&&P.mode==="race"&&!/[?&]norelief\b/.test(location.search); },
 /* km・横の距離 off (左が負) の地面の高さ (道との差 m)。smooth: ならした形 */
 at(km,off,smooth){
  const D=this.d; if(!this.active||!D) return 0;
  const a=Math.abs(off), O=D.offs, K=D.K, base=off<0?0:K, A=smooth?D.sm:D.z;
  const x=clamp(km/D.row,0,D.R-1.001), r=Math.floor(x), t=x-r;
  const v=(j)=>A[r*K*2+base+j]*(1-t)+A[(r+1)*K*2+base+j]*t;
  if(a<=O[0]) return v(0)*clamp((a-12)/(O[0]-12),0,1);   // 道の近く: 道の高さへつなぐ
  if(a>=O[K-1]) return v(K-1);
  let j=0; while(j<K-2&&O[j+1]<a) j++;
  const f=(a-O[j])/(O[j+1]-O[j]); return v(j)*(1-f)+v(j+1)*f;
 },
};
Relief.load();
