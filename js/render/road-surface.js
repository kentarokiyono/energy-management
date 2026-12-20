"use strict";
// 同じ生成関数を Worker と同期フォールバックで共有。DOM・Three.js・景観の乱数に依存しない。
function roadPixels(kind,F){
 const W=256*F,H=512*F, hgt=new Float32Array(W*H), urban=kind==="urban";
 // urban と rural は同じ文字数。独立した種と 32 bit の積で粒の繰り返しを避ける。
 let seed=urban?51761:93911; const rnd=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 for(let i=0;i<(urban?14000:22000)*F*F;i++){ const x=Math.floor(rnd()*W), y=Math.floor(rnd()*H), r=rnd()<0.75?1:2, h=0.4+rnd()*0.6;
  for(let dy=-r;dy<=r;dy++) for(let dx=-r;dx<=r;dx++){ if(dx*dx+dy*dy>r*r) continue; const k=((y+dy+H)%H)*W+((x+dx+W)%W); hgt[k]=Math.max(hgt[k],h*(1-(dx*dx+dy*dy)/(r*r+1))); } }
 const ni=new Uint8ClampedArray(W*H*4), S=urban?1.15:1.65;
 const at=(x,y)=>hgt[((y+H)%H)*W+((x+W)%W)];
 // 轍の中央ほど磨かれて細かな凹凸が減る。横方向の変化は列ごとに一度だけ計算
 const tracks=new Float32Array(W), slope=new Float32Array(W);
 for(let x=0;x<W;x++){
  const u=x/W, d=Math.min(Math.abs(u-0.14),Math.abs(u-0.36),Math.abs(u-0.64),Math.abs(u-0.86));
  const t=Math.min(1,Math.max(0,(d-0.014)/0.046));
  tracks[x]=1-t*t*(3-2*t);
 }
 // 轍の両側は逆向きに傾く。解像度が変わっても同じ勾配を法線に焼き込む。
 for(let x=1;x<W-1;x++) slope[x]=(tracks[x-1]-tracks[x+1])*W*(urban?.0012:.002);
 for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const scale=S*(1-0.35*tracks[x]), dx=(at(x+1,y)-at(x-1,y))*scale+slope[x], dy=(at(x,y+1)-at(x,y-1))*scale, L=Math.sqrt(dx*dx+dy*dy+1), o=(y*W+x)*4;
  ni[o]=(-dx/L*0.5+0.5)*255; ni[o+1]=(dy/L*0.5+0.5)*255; ni[o+2]=(1/L*0.5+0.5)*255;
  const r=(urban?0.78:0.88)-tracks[x]*0.2-at(x,y)*0.08;
  ni[o+3]=Math.round(Math.max(0,Math.min(1,r))*255);  }
 return {W,H,ni};
}
if(typeof document==="undefined"){
 self.onmessage=({data:{kind,F}})=>{
  const pixels=roadPixels(kind,F);
  self.postMessage({kind,F,pixels},[pixels.ni.buffer]);
 };
}else{
 // メニューの間に現在の画質の 2 種類だけを準備。URL はオフラインキャッシュと同じ版。
 const src=document.currentScript.src;
 window.addEventListener("load",()=>{
  if(typeof Worker==="undefined"||GFX.key()==="low") return;
  const F=GFX.key()==="mid"?1:2;
  const kinds=["urban","rural"].filter(k=>!TEX[roadPixelKey(k,F)]);
  if(!kinds.length) return;
  let worker;
  try{
   worker=new Worker(src);
   let remaining=kinds.length;
   worker.onmessage=({data:{kind,F,pixels}})=>{
    if(!TEX[roadPixelKey(kind,F)]) preparedRoads.set(roadPixelKey(kind,F),pixels);
    if(!--remaining) worker.terminate();
   };
   worker.onerror=e=>{ e.preventDefault(); worker.terminate(); };
   for(const kind of kinds) worker.postMessage({kind,F});
  }catch(e){ if(worker) worker.terminate(); } // file: や Worker 非対応でも同期生成できる
 },{once:true});
}
const preparedRoads=new Map();
function roadPixelKey(kind,F){ return "roadN_"+kind+"_"+F; }
