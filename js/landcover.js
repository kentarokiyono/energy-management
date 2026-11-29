"use strict";
/* ============ 道の両側の土地の種類 (js/data/route-landcover.js。ESA WorldCover 10 m から tools/fetch_landcover.py で作成) ============
 500 m ごと・左右・近く (道から 150 m まで) / 遠く (150〜800 m) で、木・低木・草・裸地・建物・水 の割合 (0〜1)。
 景色の物の数は今までどおり土地の決まり (biome) で決め、その周り 25 km の平均と比べて、この場所・この側がどれだけ多いか (倍率) を掛ける。
 → 平均の量は変えずに、実際に木が多い側・少ない側、草地・低木・裸地の場所が衛星画像どおりになる */
const LandCover={
 CLS:{tree:0,shrub:1,grass:2,bare:3,built:4,water:5},
 ok(){ return typeof ROUTE_LANDCOVER!=="undefined"; },
 /* side: -1 左 / 1 右、band: 0 近く / 1 遠く */
 frac(i,side,band,c){ const D=ROUTE_LANDCOVER, j=clamp(i,0,D.n-1); return (D.d.charCodeAt(j*24+((side<0?0:2)+band)*6+c)-48)/9; },
 _avg:new Map(),
 avg(i,c){ const k=(i>>3)*8+"_"+c; if(this._avg.has(k)) return this._avg.get(k); const D=ROUTE_LANDCOVER, a=Math.max(0,i-50), b=Math.min(D.n-1,i+50); let s=0, n=0;
  for(let j=a;j<=b;j+=2) for(const sd of [-1,1]) for(const bd of [0,1]){ s+=this.frac(j,sd,bd,c); n++; } const v=s/Math.max(1,n); this._avg.set(k,v); return v; },
 /* 倍率 (0.15〜3): この場所・この側・この帯の割合 ÷ 周り 25 km の平均 */
 k(km,side,off,cls){ if(!this.ok()) return 1; const D=ROUTE_LANDCOVER, i=Math.round(km/D.step), c=this.CLS[cls], band=Math.abs(off)>150?1:0;
  const f=this.frac(i,side,band,c), a=this.avg(i,c); return clamp((f+0.04)/(a+0.04),0.15,3); },
 /* 景色の物の種類 → 土地の種類 */
 OF:{woodland:"tree",ghost:"tree",redgum:"tree",mango:"tree",desertoak:"tree",palm:"tree",pandanus:"tree",mulga:"shrub",saltbush:"shrub",spinifex:"grass",grass:"grass",rock:"bare",termite:"grass"},
};
