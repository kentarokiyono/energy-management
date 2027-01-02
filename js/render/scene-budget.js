"use strict";
// 自動画質のみ。解像度と別に草とアリ塚の精細範囲・遠影の更新間隔を調整。
// EXT がない場合は従来の Perf に任せる。判定値は物理時間や衝突用の景観生成には使わない。
const SceneBudget={
 tiers:[
  {grass:70,mound:180,shadow:15},
  {grass:50,mound:145,shadow:22},
  {grass:34,mound:110,shadow:30}
 ],
 level:0, samples:[], fast:0, median:0, frames:0, gl:null, ext:null, pending:null,
 current(){
  if(GFX.pvLevel()) return this.tiers[Math.min(2,GFX.pvLevel())];
  if(!GFX.auto()||(typeof VR!=="undefined"&&VR.on())) return this.tiers[0];
  return this.tiers[this.level];
 },
 clear(){
  if(this.pending) this.gl.deleteQuery(this.pending);
  this.pending=null; this.gl=null; this.ext=null; this.frames=0;
  this.level=0; this.samples.length=0; this.fast=0; this.median=0;
 },
 sample(ms){
  if(!(ms>0&&Number.isFinite(ms))) return;
  this.samples.push(ms);
  if(this.samples.length<9) return;
  this.median=this.samples.sort((a,b)=>a-b)[4];
  this.samples.length=0;
  // 60 fps のフレーム予算。重いときは 1 窓、回復には連続 3 窓を要求
  if(this.median>18) this.level=Math.min(this.level+1,this.tiers.length-1);
  this.fast=this.median<12? this.fast+1 : 0;
  if(this.fast>=3){ this.level=Math.max(0,this.level-1); this.fast=0; }
 },
 begin(renderer){
  if(!GFX.auto()||(typeof VR!=="undefined"&&VR.on())){
   if(this.gl||this.frames) this.clear();
   return false;
  }
  if(++this.frames%8) return false;
  // 動的解像度の計測がある版では二重に TIME_ELAPSED を開始しない
  if(typeof DynRes!=="undefined"){
   if(!DynRes.off()&&DynRes.tq) this.sample(DynRes.med);
   return false;
  }
  if(!renderer.capabilities.isWebGL2) return false;
  const gl=renderer.getContext();
  if(gl.isContextLost()){ this.clear(); return false; }
  if(this.gl!==gl){
   this.clear(); this.gl=gl;
   this.ext=gl.getExtension("EXT_disjoint_timer_query_webgl2");
  }
  const ext=this.ext;
  if(!ext) return false;
  if(gl.getParameter(ext.GPU_DISJOINT_EXT)){
   if(this.pending) gl.deleteQuery(this.pending);
   this.pending=null; this.samples.length=0; this.fast=0;
   return false;
  }
  if(this.pending){
   // GPU を待たない。未完了なら今回の計測を見送る
   if(!gl.getQueryParameter(this.pending,gl.QUERY_RESULT_AVAILABLE)) return false;
   this.sample(gl.getQueryParameter(this.pending,gl.QUERY_RESULT)/1e6);
   gl.deleteQuery(this.pending); this.pending=null;
  }
  if(gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY)) return false;
  const q=gl.createQuery();
  if(!q) return false;
  gl.beginQuery(ext.TIME_ELAPSED_EXT,q); this.pending=q;
  return true;
 },
 end(){ this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); }
};
