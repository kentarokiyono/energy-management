"use strict";
/* ============ 一般車両 (乗用車・ピックアップ・4WD・キャンピングカー・後ろから来るロードトレイン) ============
 レースモードの道の上だけで動く見た目の車 (位置は道に沿った距離 s [m] と横の位置 lat [m, 左が負])。
 ・後ろから来て追い越す: 自車の隊列 (後方車・自車・前方誘導車) に追いつくと後ろに付き、
   対向のロードトレインが無く、道がまっすぐなときに右の車線へ出て抜く (片側 2 車線以上なら自分側の空いた車線)。
   後ろから来たロードトレインは、自車が左へ寄せる・速度を落とすと抜く (寄せないと長く後ろに付いたまま)。
 ・市街 (実寸の町) では前にも車が走り、赤信号では停止線の前の車の後ろに止まる。
 ・車の動きは「前の車との車間」で加減速する (IDM: 車間と速さの差から加速度を決める一般的な追従の式)。
 ・自車との当たり判定は他の車と同じ (View.dynColliders)。一般車両の方からはぶつけてこない。
 多さ: PRO.trafficK (0 = 出さない) */
const Traffic={
 cars:[], tB:0, tA:0, lastS:null, rtMsg:null,
 HOME:-2.4,
 KINDS:{
  sedan:{L:4.7, W:1.8, v:[0.92,1.0], a:1.6, b:3.0},
  ute:{L:5.3, W:1.9, v:[0.9,1.0], a:1.4, b:3.0},
  suv:{L:4.9, W:1.95, v:[0.9,1.0], a:1.4, b:3.0},
  van:{L:5.2, W:2.0, v:[0.85,0.95], a:1.1, b:2.6},
  caravan:{L:12.2, W:2.3, v:[0.72,0.8], a:0.8, b:2.0},
  rt:{L:53, W:2.6, v:[0.95,1.0], a:0.45, b:1.3},   // 上限 100 km/h (cap)
 },
 reset(V){ for(const c of this.cars) this.drop(V,c); this.cars=[]; this.tB=8+Math.random()*10; this.tA=0; this.lastS=null; this.rtMsg=null; },
 drop(V,c){ if(!c.mesh) return; V.scene.remove(c.mesh); c.mesh.traverse(o=>{ if(o.geometry) o.geometry.dispose(); if(o.material&&!o.userData.sharedMaterial) o.material.dispose(); }); c.mesh=null; },
 passing(){ return this.cars.some(c=>c.mode==="pass"); },
 /* ---------- 見た目 (前方 = -z、原点 = 車の中心。ロードトレインだけは View.mkRoadTrain を反転して使う) ---------- */
 COLORS:[0xe9eaec,0xd9dadc,0x1d1f22,0x9aa0a6,0x7a1d1d,0x23406e,0xc8c2b4,0x3a3f44,0xb7b9bb,0x2f5d3a,0xf1f1ef,0x8c2f1b],
 mkMesh(V,kind){
  if(kind==="rt"){ const t=V.mkRoadTrain(), g=new THREE.Group(); t.rotation.y=Math.PI; g.add(t); g.userData.zf=-9.4; g.userData.tail=null; g.userData.rt=t; return g; }
  const g=new THREE.Group(), bs=new BatchSet(), col=this.COLORS[Math.floor(Math.random()*this.COLORS.length)], body=linCol(col).clone(), dark=linCol(0x18191b).clone(), glass=linCol(0x1a242b).clone(), K=this.KINDS[kind];   // linCol は使い回しの 1 個を返すので複製する
  const P="paint", plas=linCol(0x222426).clone(), rimC=linCol(Math.random()<0.6?0xb8bcc0:0x3a3c3f).clone();
  const detailed=GFX.key()==="high", panel=tpl(detailed?"bodyPanel":"box");
  // 円柱の基部を左右とも車輪の内側に置き、リムとキャップを外へ向ける。車輪の x は、外の面 (x+0.175) が車体の横の面とそろう所
  const wheel=(x,z,r)=>{
   const sx=Math.sign(x)||1;
   const layer=(name,radius,inner,outer,color)=>{
    bs.get(name).add(tpl("cyl12"),M4(x+sx*inner,r,z,radius,outer-inner,radius,0,0,-sx*Math.PI/2),color);
   };
   layer("rubber",r,-.13,.13,dark);
   layer("rubber",r*.93,.13,.145,dark);
   layer("chrome",r*.62,.145,.153,rimC);
   if(detailed){
    layer("rubber",r*.52,.153,.156,plas);
    for(let i=0;i<3;i++) bs.get("chrome").add(tpl("boxC"),M4(x+sx*.162,r,z,.014,r*1.1,r*.09,0,i*Math.PI/3),rimC);
   }
   layer("rubber",r*.17,.153,.175,plas);
  };
  // 共通の小物: 前後のバンパー (樹脂)・グリル・ナンバー・サイドミラー
  const trim=(w,yb,zF,zR,mirY,mirZ)=>{
   bs.get("rubber").add(tpl("box"),M4(0,yb,zF+0.08,w+0.04,0.28,0.2),plas); bs.get("rubber").add(tpl("box"),M4(0,yb,zR-0.08,w+0.04,0.28,0.2),plas);
   bs.get("rubber").add(tpl("box"),M4(0,yb+0.3,zF+0.02,w*0.5,0.2,0.06),linCol(0x101112));
   bs.get("solid").add(tpl("box"),M4(0,yb+0.02,zF-0.03,0.52,0.13,0.03),linCol(0xf2f2ea)); bs.get("solid").add(tpl("box"),M4(0,yb+0.06,zR+0.03,0.52,0.13,0.03),linCol(0xf2f2ea));
   for(const sx of [-1,1]){ bs.get(P).add(tpl("box"),M4(sx*(w/2+0.1),mirY,mirZ,0.2,0.12,0.1),body); bs.get("rubber").add(tpl("box"),M4(sx*(w/2+0.04),mirY-0.02,mirZ+0.02,0.1,0.04,0.04),plas); } };
  let zf=-K.L/2, tailZ=K.L/2, tailY=0.85, tailX=0.72;
  if(kind==="sedan"){
   bs.get(P).add(panel,M4(0,0.32,0,1.8,0.6,4.7),body);
   if(detailed) autoCabin(bs,0,.904,.25,0,1.72,.47,2.91,body);
   else{
    bs.get(P).add(tpl("cabin"),M4(0,0.92,0.25,1.7,0.5,2.6),body);
    bs.get("glass").add(tpl("cabin"),M4(0,0.95,0.25,1.72,0.38,2.5),glass);
   }
   trim(1.8,0.42,-2.35,2.35,1.05,-0.75);
   for(const [x,z] of [[-0.75,1.45],[0.75,1.45],[-0.75,-1.45],[0.75,-1.45]]) wheel(x,z,0.33);
   tailY=0.78;
  } else if(kind==="ute"){
   bs.get(P).add(panel,M4(0,0.43,detailed?-.9:-1.55,1.86,0.7,detailed?3.5:2.2),body);            // ボンネット
   if(detailed) autoCabin(bs,0,1.09,-.2,0,1.8,.636,2.04,body);
   else{
    bs.get(P).add(tpl("cabin"),M4(0,0.97,-0.2,1.84,0.85,1.9),body);              // キャブ
    bs.get("glass").add(tpl("cabin"),M4(0,1.22,-0.2,1.87,0.55,1.8),glass);
   }
   trim(1.86,0.45,-2.6,2.65,1.55,-0.85);
   bs.get("solid").add(tpl("box"),M4(0,0.475,1.65,1.86,0.75,2.0),linCol(0x2b2d30)); // 荷台
   bs.get("chrome").add(tpl("box"),M4(0,0.2,-2.72,1.95,0.5,0.12),linCol(0x8a8e92)); // ブルバー
   for(const [x,z] of [[-0.78,1.75],[0.78,1.75],[-0.78,-1.6],[0.78,-1.6]]) wheel(x,z,0.4);
   tailY=0.95; tailX=0.8;
  } else if(kind==="suv"||kind==="caravan"){
   const zc= kind==="caravan"? -K.L/2+2.45 : 0;
   bs.get(P).add(panel,M4(0,0.325,zc,1.92,0.85,4.8),body);
   if(detailed) autoCabin(bs,0,1.148,zc+.4,0,1.86,.653,3.61,body);
   else{
    bs.get(P).add(tpl("cabin"),M4(0,1.15,zc+0.4,1.86,0.72,3.6),body);
    bs.get("glass").add(tpl("cabin"),M4(0,1.22,zc+0.4,1.89,0.5,3.45),glass);
   }
   trim(1.92,0.48,zc-2.4,zc+2.4,1.45,zc-0.75);
   bs.get("rubber").add(tpl("box"),M4(0,1.9,zc+0.6,1.5,0.05,2.4),plas);   // ルーフレール
   for(const [x,z] of [[-0.81,1.55],[0.81,1.55],[-0.81,-1.5],[0.81,-1.5]]) wheel(x,zc+z,0.38);
   if(kind==="caravan"){ // キャンピングトレーラー (白い箱・窓・1 軸)
    const zt=zc+2.4+0.9+3.0, cw=linCol(0xf2f1ec);
    bs.get("solid").add(tpl("box"),M4(0,0.44,zc+2.4+0.45,0.12,0.12,0.9),dark);
    bs.get("paint").add(tpl("box"),M4(0,0.425,zt,2.3,2.25,6.0),cw);
    bs.get("solid").add(tpl("box"),M4(0,0.96,zt,2.32,0.18,6.02),linCol(0x6b4a2b));
    bs.get("glass").add(tpl("box"),M4(0,1.55,zt-0.6,2.34,0.6,1.6),glass);
    for(const x of [-1.0,1.0]) wheel(x,zt+0.3,0.34);
   } else tailZ=2.4;
   tailY=1.0; tailX=0.82;
  } else { // van (箱型のバン)
   bs.get(P).add(tpl("box"),M4(0,0.3,0.2,1.98,1.9,4.8),body);
   bs.get(P).add(tpl("box"),M4(0,0.35,-2.25,1.9,0.8,0.7),body);
   for(const sx of [-1,1]) bs.get("glass").add(tpl("box"),M4(sx*0.995,1.45,-1.5,0.02,0.5,0.9),glass);   // 横の窓
   trim(1.98,0.45,-2.6,2.6,1.5,-1.95);
   bs.get("glass").add(tpl("box"),M4(0,1.45,-2.24,1.9,0.6,0.08,0,-0.35,0),glass);
   for(const [x,z] of [[-0.83,1.7],[0.83,1.7],[-0.83,-1.75],[0.83,-1.75]]) wheel(x,z,0.36);
   tailY=1.05; tailX=0.85;
  }
  // 影の解像度に依存しない車体直下の暗がり。路面を貫く長い板は使わない。
  if(kind!=="caravan") contactPatch(bs,0,0,0,1.53,this.KINDS[kind].L*.73);
  bs.toGroup(g);
  // 車体と接地影は街全体で共有。車が消えるたびに材質を破棄しない。
  for(const m of g.children) m.userData.sharedMaterial=true;
  const tail=new THREE.MeshBasicMaterial({color:0x5a0b0b});   // 尾灯 (ブレーキで明るく)
  // 左右の灯火を一括描画。ブレーキとグレアが参照する材質は従来どおり
  const lamps=(mat,x,y,z,w,h)=>{
   const pair=new GeoBatch(), white=new THREE.Color(0xffffff);
   for(const sx of [-x,x]) pair.add(tpl("boxC"),M4(sx,y,z,w,h,.05),white);
   g.add(pair.mesh(mat));
  };
  const hl=new THREE.MeshBasicMaterial({color:0xf3f1e6});
  lamps(tail,tailX,tailY,tailZ+.03,.22,.16);
  lamps(hl,.62,kind==="van"?.95:.78,zf-.02,.3,.12);
  if(typeof Glare!=="undefined") Glare.attach(g,[-tailX,tailX].map(x=>({p:[x,tailY,tailZ+0.07],f:[0,0,1],role:"tail",mat:tail})).concat([-0.62,0.62].map(x=>({p:[x,kind==="van"?0.95:0.78,zf-0.06],f:[0,0,-1],role:"head"}))));   // 灯火のグレア
  g.userData.zf=zf; g.userData.tail=tail;
  g.traverse(o=>{ if(o.isMesh&&!o.material.transparent) o.castShadow=true; });
  return g;
 },
 /* ---------- 出す・動かす ---------- */
 noSpawn:false, kMul:1,   // 入門コース: 出さない / 多くする
 level(){ return (typeof PRO!=="undefined"&&PRO.trafficK!=null? Math.max(0,PRO.trafficK) : 1)*this.kMul; },
 town(km){ return Route.inZone(km); },
 pickKind(town,rural){
  const r=Math.random();
  if(town) return r<0.45?"sedan":r<0.7?"ute":r<0.9?"suv":"van";
  if(rural&&r<0.12) return "rt";
  return r<0.3?"sedan":r<0.55?"ute":r<0.75?"suv":r<0.9?"caravan":"van";
 },
 /* 走りたい速さ: 制限速度 × その車の割合 (乗用車 0.9〜1.0、キャンピングカー 0.72〜0.8 …)。ただし上限 (乗用車 125・大型 100 km/h) */
 desired(c,km){ return Math.max(4,Math.min(speedLimitAt(clamp(km,0,TOTAL_KM))/3.6*c.f, c.cap)); },
 spawn(V,es,kind,sFront,v,lat){
  const K=this.KINDS[kind], mesh=this.mkMesh(V,kind); V.scene.add(mesh);
  const c={kind,L:K.L,W:K.W,a:K.a,b:K.b,mesh,s:sFront,v,lat,latT:lat,home:lat,mode:"lane",wait:0,id:Math.random(),
   f:K.v[0]+Math.random()*(K.v[1]-K.v[0]), cap:(kind==="rt"||kind==="caravan"? 100 : 125)/3.6*(0.95+Math.random()*0.05)};
  c.v0=this.desired(c,V.kmOfS(sFront));
  this.cars.push(c); return c;
 },
 lanes(rp){ const multi=rp.m1>0.3||rp.ow||rp.L>6; return multi? {multi:true, left:-(rp.L-1.75), right:-1.75} : {multi:false, left:this.HOME, right:2.4}; },
 /* 道の上の物 (前端・後端・横の位置・速さ): 自車・随伴車・他チーム・一般車両・赤信号の停止線 */
 obstacles(V,es){
  const out=[], [cL]=typeof carDims==="function"? carDims() : [4.6];
  out.push({f:V.s+cL/2,r:V.s-cL/2,lat:V.lateral,v:es.v*Math.max(0,es.progRate||1),me:true});
  if(V.escortChase&&V.escortChase.visible) out.push({f:V.s-32+2.4,r:V.s-32-2.4,lat:V.chaseLat,v:es.v,convoy:true});
  if(V.escortLead&&V.escortLead.visible&&V.leadS!=null) out.push({f:V.leadS+2.4,r:V.leadS-2.4,lat:V.leadLat,v:V.leadV||0,convoy:true});
  for(const sl of V.aiPool||[]) if(sl.team&&sl.mesh&&sl.mesh.visible&&sl._s!=null){
   const v=(sl.team.vNow||0)/3.6, lat=sl.team.latV||-2.4;
   out.push({f:sl._s+2.4,r:sl._s-2.4,lat,v,convoy:true});
   if(sl.lead&&sl.lead.visible&&sl._sL!=null) out.push({f:sl._sL+2.4,r:sl._sL-2.4,lat,v,convoy:true});
   if(sl.chase&&sl.chase.visible&&sl._sC!=null) out.push({f:sl._sC+2.4,r:sl._sC-2.4,lat,v,convoy:true});
  }
  for(const [,ent] of V.lmMap||[]) if(ent.lm.t==="signal"&&ent.red){ const sg=V.sOfKm(ent.lm.km)-3; out.push({f:sg,r:sg-0.1,lat:null,v:0,sig:true}); }
  for(const c of this.cars) out.push({f:c.s,r:c.s-c.L,lat:c.lat,lat2:c.latT,v:c.v,car:c});
  return out;
 },
 inLane(o,lat){ if(o.lat==null) return true; return Math.abs(o.lat-lat)<1.9||(o.lat2!=null&&Math.abs(o.lat2-lat)<1.9&&Math.abs(o.lat-o.lat2)>0.3); },
 /* 自分の前で同じ車線にいる、いちばん近い物 */
 leader(c,obs,lat,skipSig){
  let best=null;
  for(const o of obs){ if(o.car===c) continue; if(o.sig&&(skipSig||c.s>o.f+0.5)) continue; if(o.r<c.s-0.5) continue; if(!this.inLane(o,lat)) continue;
   if(o.sig&&c.s>o.f-1.5&&c.v>3) continue;   // 停止線を越えかけている (止まりきれない) → そのまま行く
   if(!best||o.r<best.r) best=o; }
  return best;
 },
 idm(c,ld,v0){
  const T=c.kind==="rt"?2.2:1.4, s0=c.kind==="rt"?6:3.5;
  let a=c.a*(1-Math.pow(Math.max(0,c.v)/Math.max(1,v0),4));
  if(ld){ const gap=Math.max(0.1,ld.r-c.s), dv=c.v-ld.v, ss=s0+Math.max(0,c.v*T+c.v*dv/(2*Math.sqrt(c.a*c.b)));
   a-=c.a*(ss/gap)*(ss/gap); }
  return clamp(a,-8,c.a);
 },
 update(V,es,dtR){
  const k=this.level(), on=P.mode==="race"&&!P.event&&!es.camp&&!es.fire&&(k>0||this.noSpawn)&&V.road;
  if(this.lastS!=null&&Math.abs(V.s-this.lastS)>400) this.reset(V);   // 場所が飛んだ (シナリオ・続きから)
  const initial=this.lastS==null;
  this.lastS=V.s;
  if(!on){ if(this.cars.length) this.reset(V); return; }
  const town=this.town(es.km), rural=!town;
  /* 後ろから来る車 */
  this.tB-=dtR;
  if(this.tB<=0&&es.stopTimer<=0&&!this.noSpawn&&k>0){
   this.tB=(town?18:55)*(0.6+0.8*Math.random())/k;
   const kind=this.pickKind(town,rural), sF=V.s-260;
   const clear=!this.cars.some(c=>Math.abs(c.s-sF)<70);
   if(clear&&sF>30){ const c=this.spawn(V,es,kind,sF,0,this.HOME); c.v=Math.min(c.v0,es.v+10);
    if(c.v0<es.v+2.5){ this.drop(V,c); this.cars.pop(); } }   // 自車より遅い車は追いつかないので出さない
  }
  // 町の途中から始めるときだけ、既に走っている車を前方にも置く。
  // 走行中の追加は遠方のみ。車列・停止線の直前は空けておく。
  if(town&&!this.noSpawn&&k>0){
   this.tA-=dtR;
   const limit=Math.min(6,Math.ceil(5*k));
   const ahead=this.cars.filter(c=>c.s>V.s+20&&c.s<V.s+700).length;
   if(this.tA<=0&&ahead<limit){
    this.tA=(4+Math.random()*4)/Math.min(1.5,k);
    const targets=initial&&!es.lesson&&k>=1?[125,265,520]:[480+Math.random()*180];
    const obs=this.obstacles(V,es);
    for(const gap of targets){
     const sF=V.s+gap;
     if(sF>=V.road.builtS-60||!this.town(V.kmOfS(sF))) continue;
     if(obs.some(o=>o.r<sF+60&&o.f>sF-60)) continue;
     const c=this.spawn(V,es,this.pickKind(true,false),sF,0,this.lanes(V.roadPoint(sF)).left);
     c.v=c.v0*.8; c.ahead=true;
    }
   }
  }
  const obs=this.obstacles(V,es);
  for(let i=this.cars.length-1;i>=0;i--){
   const c=this.cars[i], rp=V.roadPoint(clamp(c.s-c.L/2,0,V.road.builtS-V.SEG)), ln=this.lanes(rp);
   c.v0=this.desired(c,V.kmOfS(c.s));
   if(c.mode!=="pass") c.home= ln.multi? ln.left : this.HOME;
   const homeLd=this.leader(c,obs,c.home);
   let ld=homeLd, v0=c.v0;
   const near=(c.kind==="rt"?6:3.5)+c.v*(c.kind==="rt"?2.2:1.4)*1.3+15;   // 追従の車間 (+余裕)
   /* 追い越し: 遅い車列に付いている */
   if(c.mode==="lane"){
    const slow=homeLd&&!homeLd.sig&&homeLd.v<c.v0-1.5&&homeLd.r-c.s<near;
    c.wait= slow? c.wait+dtR : Math.max(0,c.wait-dtR);
    if(c.radioT>0) c.radioT-=dtR;
    if(slow&&c.wait>2.5){
     const passLat=ln.right, passLd=this.leader(c,obs,passLat,!town);
     const free=(!passLd||passLd.r-c.s>120)&&homeLd.v<c.v0-3.5   // 速さの差が小さい (13 km/h 未満) なら抜かずに付いていく
      &&!obs.some(o=>o.car!==c&&!o.sig&&this.inLane(o,passLat)&&o.f>c.s-c.L-15&&o.r<c.s+30);   // 出る車線の横・すぐ後ろに車がいない
     const [cp,cn]=V.maxCurv(c.s+200,200), straight=Math.max(cp,cn)<1/350;   // 先 400 m に半径 350 m より急なカーブがない (見通しがきく)
     const oncoming=!ln.multi&&(V.roadTrains||[]).some(rt=>rt.sVis>c.s-60&&rt.sVis<c.s+1300);
     const noTown=ln.multi||!town;
     const others=!ln.multi&&(this.cars.some(o=>o!==c&&o.mode==="pass")||V.oppBusy());   // ほかの車・自車の隊列が右の車線で追い越し中
     let ok=free&&noTown&&!others&&(ln.multi||(straight&&!oncoming));
     if(c.kind==="rt"&&!ln.multi&&!(homeLd.me||homeLd.convoy)) ok=false;   // ロードトレインどうしは抜かない
     if(ok&&c.kind==="rt"&&!ln.multi){   // ロードトレイン: 自車が左に寄せる・速度を落とすまで待つ (長く待ったら抜く)
      const yielded=V.lateral<-(Math.min(rp.L,4.4)-0.9)||es.v<c.v0*0.7||c.wait>60;
      if(!yielded) ok=false;
     }
     c.why=ok?"":!free?"free":!noTown?"town":others?"others":!straight?"curve":oncoming?"rt":"yield";   // 追い越さない理由 (確認用)
     // 自車の隊列の後ろのロードトレイン: 「譲れば抜ける」(町の外・見通しがよい・対向なし・ほかに追い越し中の車なし) ときだけ道を譲る無線を出す。
     // 無線のあと抜けない状態が 5 秒続いたら取り消す (町の中などで、抜かれないまま何 km も遅く走り続けない)
     if(c.kind==="rt"&&!ln.multi&&(homeLd.me||homeLd.convoy)){
      c.canPass=free&&noTown&&!others&&straight&&!oncoming;
      if(c.canPass){ c.noPassT=0; if(this.rtMsg!==c.id&&!(c.radioT>0)) this.rtRadio(c,es); }
      else if(this.rtMsg===c.id){ c.noPassT=(c.noPassT||0)+dtR; if(c.noPassT>5){ this.rtMsg=null; c.noPassT=0; c.radioT=20; Radio.push("まだ抜けません。車線に戻ってください。","後方追走車"); } }
     }
     if(ok){ c.mode="pass"; c.latT=passLat; c.passLat=passLat; c.wait=0; }
    }
   }
   if(c.mode==="pass"){
    v0=c.v0+(c.kind==="rt"?2:3);
    ld=this.leader(c,obs,c.passLat,!town);
    // 元の車線に戻れるか: 自分の後端の 12 m 後ろから、追従の車間の先まで空いている
    const back=!obs.some(o=>o.car!==c&&!o.sig&&this.inLane(o,c.home)&&o.f>c.s-c.L-12&&o.r<c.s+near+5);
    if(back){ c.mode="lane"; c.latT=c.home; if(c.kind==="rt"&&this.rtMsg===c.id){ this.rtMsg="done"; Radio.push("ロードトレイン通過。車線に戻ってください。","後方追走車"); } }
   } else c.latT=c.home;
   const a=this.idm(c,ld,v0);
   c.v=Math.max(0,c.v+a*dtR); c.s+=c.v*dtR;
   // 横へ動く速さ: 最大 1.2 m/s (大型 0.8)。遅いときはゆっくり (止まったまま横には動かない)
   const vl=Math.min(c.kind==="rt"?0.8:1.2,0.08*c.v+0.05), dl=clamp(c.latT-c.lat,-vl*dtR,vl*dtR); c.lat+=dl; c.vl=dtR>0? dl/dtR : 0;
   if(c.mesh.userData.tail) c.mesh.userData.tail.color.setHex(a<-0.8||c.v<0.3? 0xff2020 : 0x5a0b0b);
   // 消す: ずっと前 / ずっと後ろ / 道の端
   const rel=c.s-V.s;
   if(rel>950||rel<-520||c.s>V.road.builtS-30){ this.drop(V,c); this.cars.splice(i,1); continue; }
   const zf=c.mesh.userData.zf, so=c.s+zf, q=V.roadPoint(clamp(so,0,V.road.builtS-V.SEG)), nx=Math.cos(q.h), nz=Math.sin(q.h);
   c.mesh.position.set(q.x+nx*c.lat,q.y,q.z+nz*c.lat);
   const yaw=c.v>0.5? clamp(Math.atan2(c.vl,c.v),-0.12,0.12) : 0;
   c.mesh.rotation.y=-q.h-yaw;
   if(c.mesh.userData.rt) V.poseRT(c.mesh.userData.rt,z=>so+z,()=>c.lat);   // ロードトレイン: 連結した部品ごとに道に沿わせる
  }
 },
 rtRadio(c,es){ if(this.rtMsg===c.id) return; this.rtMsg=c.id;
  Radio.push("後ろからロードトレイン。左に寄せて速度を落とし、追い越させてください。","後方追走車",{speak:true}); },
 colliders(add){ for(const c of this.cars) if(c.mesh) add(c.mesh,c.L,c.W,c.v,"vehicle"); },
};
