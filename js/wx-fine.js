"use strict";
/* ============ 細かい過去の天気 (js/data/weather-hist-fine.bin, tools/fetch_hist_weather_fine.py が作る) を読む ============
 日射 (dni・dhi) はルート上 5 km ごと (2015 年から衛星 Himawari、それより前は衛星で補正した BARRA-C2)、気温・風・突風・雲量は BARRA-C2 (気象局の再解析 4.4 km) を 10 km ごと。
 WEATHER_HIST と同じ形 {hours, loc, years:{年:{dni:[地点][時間], …}}} に直す。loc = 日射の地点、locW = 気象の地点 (項目で地点が違う)
 ブラウザ (傾向タブ) とコマンド (node) の両方で使う */
const WxFine={
 RAD:{dni:1,dhi:1},
 /* buf: ArrayBuffer → WEATHER_HIST の形 */
 decode(buf){
  const u8=new Uint8Array(buf); if(String.fromCharCode(u8[0],u8[1],u8[2],u8[3])!=="WXF1") throw new Error("細かい天気のファイルではありません");
  const hl=new DataView(buf).getUint32(4,true), head=JSON.parse(new TextDecoder().decode(u8.subarray(8,8+hl))), H=head.hours, nR=head.locR.length, nW=head.locW.length;
  let off=8+hl; const years={};
  for(const y of head.years){ const Y={};
   for(const [k,d] of Object.entries(head.vars)){ const n=(d.grid==="R"?nR:nW)*H, src= d.type==="i16"? new Int16Array(buf,off,n) : new Uint16Array(buf,off,n), f=new Float32Array(n), s=d.scale||1;
    for(let i=0;i<n;i++) f[i]=src[i]/s; off+=n*2;
    const rows=[]; for(let i=0;i<n/H;i++) rows.push(f.subarray(i*H,(i+1)*H)); Y[k]=rows; }
   years[y]=Y; }
  return {hours:H,loc:head.locR,locW:head.locW,years,fine:true,src:head.src,license:head.license,gustCal:head.gustCal||1}; },   /* gustCal: 突風を ERA5 の物差しにそろえる倍率 (横転の判定用) */
};
if(typeof module!=="undefined") module.exports=WxFine;
