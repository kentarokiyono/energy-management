"use strict";
/* ============ OSM の道路の属性 (js/data/route-osm-attrs.js。tools/fetch_osm_attrs.py で手元の PC で作る) ============
 km はルートノートに合わせ済み (tools/fit_km.py)。路面の種類 → 転がり抵抗の倍率 (Engine.surfCrrK)。
 信号・キャトルグリッド・踏切・橋・脇道は OsmRoute.mergeAttrs (js/route.js) でノートの出来事に混ぜる。車線・幅はまだ使わない (一方通行の区別が要る) */
const OsmAttrs={
 SURF:{asphalt:0.93,paved:1.0,concrete:0.93,chipseal:1,"chip_seal":1,sealed:1,compacted:1.4,fine_gravel:1.5,gravel:1.7,unpaved:1.8,dirt:1.9},   // 郊外のチップシール = 1 (車の転がり抵抗の基準)
 ok(){ return typeof OSM_ATTRS!=="undefined"&&Array.isArray(OSM_ATTRS.seg); },
 seg(km){ if(!this.ok()) return null; const S=OSM_ATTRS.seg; let lo=0, hi=S.length-1;
  while(lo<hi){ const m=(lo+hi+1)>>1; if(S[m][0]<=km) lo=m; else hi=m-1; } const s=S[lo]; return s&&km>=s[0]&&km<=s[1]+0.2? s[2] : null; },
 surface(km){ const t=this.seg(km); return t&&t.surface&&this.SURF[t.surface]!=null? this.SURF[t.surface] : null; },
};
