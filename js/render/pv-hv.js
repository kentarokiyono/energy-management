"use strict";
/* ============ 画質「PV」の Hidden Valley (ピット・パドック) ============
 置き場所・大きさ・当たり判定・乱数の進み方は元のまま。HV が置く「ただの箱」を、大きさで見分けて作り込んだ物に差し替える。
 ・工具箱・作業台・タイヤ棚・馬・台車・机・有孔ボード・チームの幕 ・スタートの門と計時塔はトラス ・トレーラー・キャンピングカー
 ・ピット棟の正面に縦樋・外灯・消火器・屋上の機械・手すり ・金網は 6 cm の目 ・舗装に砕石の粒 */
const PVH={
 on(){ return typeof PV!=="undefined"&&PV.on(); },
 h(m,k){ const e=m.elements, v=Math.sin(e[12]*12.9898+e[14]*78.233+k*37.719)*43758.5453; return v-Math.floor(v); },
 /* 箱の行列 m の位置と向きだけを取り出し、その中の座標 (m) で物を足す道具を返す */
 kit(bs,m,turn){ const e=m.elements, v=(i)=>new THREE.Vector3(e[i],e[i+1],e[i+2]).normalize(), B=new THREE.Matrix4().makeBasis(v(0),v(4),v(8)); if(turn) B.multiply(new THREE.Matrix4().makeRotationY(Math.PI/2)); B.setPosition(e[12],e[13],e[14]); const T=new THREE.Matrix4();
  const add=(tp,x,y,z,sx,sy,sz,col,mat="solid",ry=0,rx=0,rz=0)=>{ T.multiplyMatrices(B,M4(x,y,z,sx,sy,sz,ry,rx,rz)); bs.get(mat).add(tpl(tp),T,linCol(col)); };
  return {box:(...a)=>add("box",...a), boxC:(...a)=>add("boxC",...a), cyl:(...a)=>add("cyl12",...a), rod:(...a)=>add("cyl5",...a),
   /* 2 点を結ぶ棒 */
   bar(a,b,r,col,mat="solid"){ const dx=b[0]-a[0], dy=b[1]-a[1], dz=b[2]-a[2], l=Math.hypot(dx,dy,dz), hz=Math.hypot(dx,dz); add("cyl5",a[0],a[1],a[2],r,l,r,col,mat,Math.atan2(dx,dz),Math.atan2(hz,dy),0); }}; },
 /* トラス: x 方向に len、断面 w (z) × h (y)。原点は下面の中央 */
 truss(K,len,w,h,col,axis="x",r=.045){ const n=Math.max(2,Math.round(len/1.05)), P=(t,a,b)=>axis==="x"?[t,b*h,(a-.5)*w]:[(a-.5)*w,t,(b-.5)*h], t0=axis==="x"?-len/2:0;
  for(const a of [0,1]) for(const b of [0,1]) K.bar(P(t0,a,b),P(t0+len,a,b),r,col);
  for(let i=0;i<=n;i++){ const t=t0+len*i/n, u=t0+len*(i+1)/n; for(const [p,q] of [[[0,0],[1,0]],[[1,0],[1,1]],[[1,1],[0,1]],[[0,1],[0,0]]]){ if(i%2===0) K.bar(P(t,...p),P(t,...q),r*.6,col); if(i<n) K.bar(P(t,...(i%2?p:q)),P(u,...(i%2?q:p)),r*.55,col); } } },
 /* 大きさ (幅,高さ,奥行き) → 作り込んだ物。x+ がコース側 */
 RULES(){ if(this._r) return this._r; const W=HV.GARAGE_W, R=this._r={};
  /* 工具箱: 引き出し 2 列、キャスター、天板の上の道具 */
  R["1.00,1.00,1.60"]=(K,c,h)=>{ const hx=c.getHex(); K.box(0,.12,0,.62,.84,1.52,hx); for(const x of [-.24,.24]) for(const z of [-.66,.66]){ K.cyl(x,.07,z,.065,.04,.065,0x18191b,"solid",0,0,Math.PI/2); }
   const hs=[.12,.12,.12,.17,.22]; for(const z of [-.38,.38]){ let y=.17; for(const q of hs.slice().reverse()){ K.box(.315,y,z,.02,q-.015,.70,hx); K.box(.332,y+q-.045,z,.022,.018,.60,0xb9bdc1); y+=q; } }
   K.box(0,.96,0,.66,.035,1.56,0x1b1c1e); K.box(-.10,.995,-.45,.26,.20,.34,0xe5b324); K.box(-.10,1.195,-.45,.05,.05,.20,0x1b1c1e); K.box(.02,.995,.10,.30,.11,.22,0x2b2e32); K.cyl(.08,.995,.42,.045,.22,.045,0xd23b2b); K.cyl(-.04,.995,.55,.045,.20,.045,0x2f6fb0); };
  /* 作業台: 合板の天板・鋼の脚・下の棚・万力・部品箱 */
  R["2.40,0.90,0.70"]=(K,c,h)=>{ K.box(0,.86,0,2.4,.05,.72,0xb99a6b); K.box(0,.80,0,2.34,.06,.66,0x3b4046); for(const x of [-1.12,1.12]) for(const z of [-.30,.30]) K.box(x,0,z,.06,.82,.06,0x3b4046); K.box(0,.22,0,2.28,.03,.62,0x596069);
   for(let i=0;i<4;i++) K.box(-.85+i*.56,.25,.02,.42,.26,.46,[0x2a5aa0,0xc0392b,0x4a4f55,0xe5b324][Math.floor(h(i)*4)]); K.box(.85,.91,-.05,.16,.14,.12,0x2f5d8a); K.box(.85,1.01,-.05,.22,.05,.08,0x2f5d8a); K.bar([.85,1.0,-.16],[.85,1.0,.10],.012,0x9a9da0);
   K.box(-.55,.91,.02,.34,.018,.24,0x2a2d31); K.box(-.55,.93,-.10,.34,.21,.015,0x2a2d31); K.box(0,.91,.12,.24,.07,.16,0xdedbd2); K.box(.32,.91,.08,.11,.17,.11,0xe07a1f); for(let i=0;i<4;i++) K.box(-.15+i*.11,.912,-.18,.02,.012,.17,0xa8adb1); };
  /* タイヤ棚: 骨組みと立てた車輪、上は箱 */
  R["1.00,1.90,2.60"]=(K,c,h)=>{ for(const x of [-.46,.46]) for(const z of [-1.27,0,1.27]) K.box(x,0,z,.05,2.0,.05,0x2f5d8a); for(const y of [.10,.86,1.62]) { for(const x of [-.30,.30]) K.box(x,y,0,.05,.05,2.56,0xd9722a); if(y>1.5) K.box(0,y+.05,0,.94,.02,2.54,0x9aa0a6); }
   for(const y of [.15,.91]) for(let i=0;i<9;i++){ const z=-1.10+i*.275; if(h(i+y*9)<.14) continue; K.cyl(0,y+.29,z-.045,.285,.09,.285,0x141416,"solid",0,Math.PI/2); K.cyl(0,y+.29,z-.050,.205,.10,.205,h(i)<.5?0xc9ccd0:0x2a2c30,"solid",0,Math.PI/2); K.cyl(0,y+.29,z-.055,.05,.11,.05,0x55595e,"solid",0,Math.PI/2); }
   for(let i=0;i<4;i++) K.box(0,1.69,-.96+i*.64,.70,.24+.14*h(i+20),.54,[0xe8e5dc,0x3d6fa5,0x4a4f55,0xc9b48a][Math.floor(h(i+30)*4)]); };
  /* 車体を載せる馬 */
  R["0.50,0.55,0.50"]=(K)=>{ for(const s of [-1,1]) for(const t of [-1,1]) K.bar([s*.22,0,t*.22],[s*.05,.47,t*.16],.018,0xe5b324); for(const s of [-1,1]) K.bar([s*.17,.16,-.20],[s*.17,.16,.20],.012,0xe5b324); K.box(0,.46,0,.14,.05,.50,0xe5b324); K.box(0,.51,0,.15,.04,.50,0x1c1d1f); };
  /* 電池の台車 */
  R["0.90,0.80,0.70"]=(K)=>{ for(const y of [.16,.70]){ K.box(0,y,0,.86,.03,.60,0x8d9398); for(const z of [-.30,.30]) K.box(0,y,z,.88,.06,.02,0x3b4046); } for(const x of [-.42,.42]) for(const z of [-.29,.29]){ K.box(x,.10,z,.03,.88,.03,0x3b4046); K.cyl(x,.055,z,.055,.03,.055,0x18191b,"solid",0,Math.PI/2); } K.bar([-.42,.97,-.29],[-.42,.97,.29],.014,0x3b4046);
   K.box(.02,.19,0,.62,.28,.42,0x2f3338); K.box(.02,.47,0,.62,.02,.42,0xe07a1f); };
  R["0.50,0.25,0.40"]=(K)=>{ K.box(0,-.07,0,.46,.24,.36,0x25282c); K.box(.235,-.02,0,.01,.12,.20,0x6fd08c,"emis"); K.bar([.1,.17,.1],[.30,-.05,.33],.012,0xd23b2b); K.bar([.1,.17,-.1],[.30,-.05,-.33],.012,0x18191b); };
  /* 折りたたみ机 */
  R["1.60,0.75,0.70"]=(K)=>{ K.box(0,.71,0,1.6,.04,.70,0xe9e8e3); for(const s of [-1,1]){ for(const z of [-.28,.28]) K.bar([s*.70,0,z],[s*.55,.71,z],.014,0x6b7076); K.bar([s*.68,.10,-.28],[s*.68,.10,.28],.010,0x6b7076); } K.box(.45,.75,.12,.30,.02,.21,0xf6f6f2); K.cyl(.20,.75,-.18,.035,.10,.035,0x2a5aa0); };
  /* 有孔ボード: 掛けた工具 */
  R["0.04,1.40,"+(W*.5).toFixed(2)]=(K,c,h)=>{ K.box(0,0,0,.04,1.4,W*.5,0xb7bbbd); for(let i=0;i<22;i++){ const z=-W*.23+i*W*.46/21, t=h(i), y=i%2?.80:.20; if(t<.45){ K.box(.03,y,z,.015,.26+.2*t,.028,0x7d8287); K.box(.03,y+.24+.2*t,z,.018,.05,.055,0x7d8287); } else if(t<.75){ K.box(.03,y+.14,z,.018,.22,.022,0x9a9da0); K.box(.035,y,z,.035,.15,.04,[0xd23b2b,0xe5b324,0x2a5aa0][i%3]); } else K.box(.05,y,z,.06,.30,.16,[0x30343a,0xe07a1f,0x2f6b4a][i%3]); } };
  /* 奥の幕: チームの色と白い帯 */
  R["0.08,2.60,"+(W-1.4).toFixed(2)]=(K,c)=>{ const hx=c.getHex(); K.box(0,0,0,.08,2.6,W-1.4,hx); K.box(.01,2.02,0,.08,.05,W-1.4,0xf4f4f0); K.box(.01,.10,0,.08,.05,W-1.4,0xf4f4f0); for(const s of [-1,1]) K.bar([.05,2.66,s*(W/2-.75)],[.05,2.66,s*.02],.018,0x9a9da0); };
  /* 梁の下面: 白い天井と鋼の小梁 */
  R["10.00,1.50,"+(W-.4).toFixed(2)]=(K,c)=>{ K.box(0,0,0,10,1.5,W-.4,c.getHex()); K.box(-.1,-.03,0,9.7,.03,W-1.0,0xffffff); for(let i=0;i<5;i++) K.box(-4+i*2,-.17,0,.09,.15,W-1.0,0xc3c7c9); };
  /* 箱型トレーラー: 縁の枠・後ろの観音扉・横の扉・換気口・泥よけ・反射板 */
  R["6.40,2.40,2.40"]=(K,c,h)=>{ const hx=c.getHex(), al=0xb4b9bd; K.box(0,.02,0,2.4,2.36,6.4,hx); for(const x of [-1.2,1.2]){ for(const y of [0,2.36]) K.box(x,y,0,.05,.06,6.44,al); for(const z of [-3.2,3.2]) K.box(x,0,z,.06,2.42,.06,al); K.box(x,-.02,0,.03,.32,6.3,0x8d9398); for(let i=0;i<5;i++) K.box(x*1.004,.34,-2.6+i*1.3,.012,1.98,.018,0xc9c8c2);
     K.box(x*1.006,1.55,0,.012,.34,6.2,h(3)<.5?0x1f5f9b:0xd9722a); K.box(x,-.10,0,.10,.05,2.1,0x30343a); for(const z of [-2.9,2.9]) K.box(x*1.01,.12,z,.02,.06,.12,0xe07a1f); }
   K.box(0,2.40,0,2.36,.04,6.36,0xd5d7d6); K.box(.1,2.44,.9,.62,.14,.62,0xe8e8e4); for(const s of [-1,1]){ K.box(s*.59,.08,3.215,1.13,2.22,.03,hx); K.bar([s*.10,.10,3.25],[s*.10,2.28,3.25],.016,al); K.box(s*.10,.95,3.26,.05,.22,.03,0x55595e); K.box(s*1.06,.20,3.24,.12,.22,.03,0xb01c1c); }
   K.box(1.21,.10,-2.2,.03,1.95,.80,hx); K.box(1.225,1.0,-1.88,.03,.10,.05,0x55595e); };
  /* キャンピングカー: 窓・扉・日よけ・車輪 */
  R["7.00,2.80,2.40"]=(K,c,h)=>{ K.box(0,0,.25,2.36,2.72,6.5,0xf1efe8); K.box(0,0,-3.25,2.2,1.30,.60,0xf1efe8); K.box(0,1.30,-3.10,2.1,.85,.12,0x1c2329,"glass"); K.box(0,2.72,.25,2.2,.10,6.3,0xdedcd4); K.box(.2,2.82,1.2,.80,.20,.80,0xe8e8e4); K.box(0,-.28,0,2.2,.30,6.6,0x3b4046);
   for(const x of [-1.18,1.18]){ for(const [z,w,y,hh] of [[-1.6,1.1,1.25,.62],[.6,.9,1.35,.52],[2.3,1.0,1.25,.62]]){ K.box(x,y-.05,z,.05,hh+.10,w+.10,0x3b4046); K.box(x*1.01,y,z,.05,hh,w,0x20303a,"glass"); } for(const z of [-2.4,2.0]){ K.cyl(x*1.0+(x>0?-.22:0),-.14,z,.36,.22,.36,0x161616,"solid",0,0,-Math.PI/2); K.cyl(x*1.0+(x>0?-.21:-.01),-.14,z,.20,.24,.20,0xb9bdc1,"solid",0,0,-Math.PI/2); } }
   K.box(1.19,.02,-.55,.05,1.95,.72,0xe4e1d8); K.box(1.22,.98,-.82,.03,.06,.10,0x55595e); K.cyl(1.28,2.55,-1.2,.07,3.2,.07,0xd9d6cc,"solid",0,Math.PI/2); };
  return R; },
 /* スタートの門 (W+3)*2+.6 × 1.2 × .8 と柱、信号の箱、計時塔 */
 gate(bs){ const AL=0xa7adb2; return {"0.60,7.50,0.60":K=>{ PVH.truss(K,7.6,.62,.62,AL,"y"); K.box(0,0,0,1.1,.10,1.1,0x6b7076); }, "0.90,1.40,0.50":K=>{ K.boxC(0,0,0,.84,1.30,.16,0x17181a); K.boxC(0,.70,0,.90,.05,.30,0x17181a); for(const s of [-1,1]) for(const y of [.33,-.30]) for(const x of [-.20,.20]){ K.cyl(x,y,s*.08,.135,.03,.135,0x3f0c0c,"solid",0,s*Math.PI/2); K.box(x,y+.12,s*.15,.26,.02,.14,0x17181a); } K.bar([-.3,.68,0],[-.3,1.05,0],.02,AL); K.bar([.3,.68,0],[.3,1.05,0],.02,AL); },
  "1.20,14.00,1.20":K=>{ PVH.truss(K,14,1.1,1.1,AL,"y",.06); K.box(0,0,0,1.9,.35,1.9,0x9b968c); }, "2.20,7.00,1.00":K=>{ K.boxC(0,0,0,2.2,7,.62,0x111214); for(const s of [-1,1]){ K.boxC(s*1.1,0,0,.07,7.1,.70,0x6b7076); K.boxC(0,s*3.5,0,2.27,.07,.70,0x6b7076); } } }; },
 /* f() の間だけ、bs へ足される箱のうち決まった大きさの物を差し替える (人や車の記録は bs に付くので、bs 自体は替えない) */
 swap(bs,R,f){ const own=Object.prototype.hasOwnProperty.call(bs,"get"), g=bs.get, raw={get:n=>g.call(bs,n)};
  bs.get=n=>{ const b=g.call(bs,n); if(n!=="solid") return b; return {add:(t,m,c,...a)=>{ if(t===tpl("box")||t===tpl("boxC")){ const e=m.elements, l=i=>Math.hypot(e[i],e[i+1],e[i+2]).toFixed(2); let q=R[l(0)+","+l(4)+","+l(8)]; if(!q&&R.beam&&l(4)==="1.20"&&l(8)==="0.80") q=R.beam;
     if(q){ const M=m.clone(), C=c.clone().convertLinearToSRGB(); q(PVH.kit(raw,M,l(8)==="2.40"&&+l(0)>6),C,k=>PVH.h(M,k),+l(0)); return; } } return b.add(t,m,c,...a); }}; };
  try{ f(); } finally{ if(own) bs.get=g; else delete bs.get; } },
 /* ピット棟の正面と屋上 */
 front(grp,bs){ const T=HV.track(), ry=-Math.atan2(T.sd[0],-T.sd[1])+Math.PI, F=24, D=16, BW=HV.GARAGE_W, H=6.2, A0=HV.GARAGE_AL0, N=HV.GARAGES, tw=15;
  const at=(al,lt,y,sx,sy,sz,col,mat="solid",tp="box",rx=0,rz=0)=>{ const [x,z]=HV.SW(al,lt); bs.get(mat).add(tpl(tp),M4(x,y,z,sx,sy,sz,ry,rx,rz),linCol(col)); }, H1=k=>{ const v=Math.sin(k*127.1)*43758.5453; return v-Math.floor(v); };
  for(let k=0;k<N;k++){ const al=A0+k*BW; if(k===tw) continue; const e=al+BW/2;
   if(k+1!==tw){ at(e,F-.50,0,.11,H,.11,0xd3d1c8); at(e,F-.52,H-.35,.22,.30,.26,0xd3d1c8); for(const y of [1.2,3.2,5.2]) at(e,F-.50,y,.14,.04,.16,0x9a9da0); }   // 縦樋とます
   at(al-4.95,F-.52,3.05,.10,.22,.34,0x30343a); at(al-4.95,F-.58,3.02,.04,.05,.28,0xfdf6df,"emis"); at(al+4.95,F-.52,3.05,.10,.22,.34,0x30343a); at(al+4.95,F-.58,3.02,.04,.05,.28,0xfdf6df,"emis");   // 通用口の外灯
   if(k%2){ at(al+4.9,F-.52,.55,.10,.62,.30,0xc4201c); at(al+4.9,F-.62,.62,.13,.44,.13,0xd23b2b,"solid","cyl12"); at(al+4.9,F-.50,1.30,.02,.28,.28,0xd23b2b); } else { at(al+4.9,F-.50,1.05,.16,.62,.46,0x8d9398); at(al+4.9,F-.59,1.62,.012,.10,.10,0xe5b324); at(al+4.9,F-.50,0,.05,1.05,.05,0x8d9398); }   // 消火器・分電盤
   at(al,F-.46,3.34,.16,.10,6.0,0x6b7076); for(const s of [-1,1]) at(al+s*2.96,F-.44,0,.10,3.4,.09,0x6b7076);   // シャッターの枠
   if(H1(k)<.6){ at(al+BW*(H1(k+50)-.5)*.6,F+9+4*H1(k+9),H+4.15,1.5,.95,1.2,0xc9ccc9); at(al+BW*(H1(k+50)-.5)*.6,F+9+4*H1(k+9),H+5.10,.42,.05,.42,0x30343a,"solid","cyl12"); }
   if(HV.TEAMS[k]){ const m=new THREE.Mesh(new THREE.PlaneGeometry(5.4,1.35),new THREE.MeshLambertMaterial({map:HV.teamSign(HV.TEAMS[k])})), [x,z]=HV.SW(al,F+9.80); m.position.set(x,3.42,z); m.rotation.y=ry+Math.PI/2; grp.add(m); } }
  const a=A0-BW/2, L=N*BW; for(let i=0;i<=Math.floor(L/2.25);i++) at(a+i*2.25,F+.12,H+.35,.05,1.12,.05,0xb4b9bd); at(a+L/2,F+.12,H+1.45,.07,.05,L,0xb4b9bd); at(a+L/2,F+.02,H+.02,.10,.30,L,0xbab5a8);   // 2 階の手すり
  at(a+L/2,F-1.62,H+3.74,.16,.30,L+2,0xc7c9c4); for(let i=0;i<=N;i++) at(a+i*BW,F-.3,H+3.55,2.6,.18,.12,0x8d9398); },
 /* 金網 (4×2 m の絵): 目は 6 cm */
 fence(){ if(this._f) return this._f; const cv=document.createElement("canvas"); cv.width=2048; cv.height=1024; const c=cv.getContext("2d"), S=32; c.clearRect(0,0,2048,1024); c.lineWidth=2.6; c.strokeStyle="rgba(150,155,160,1)"; c.beginPath(); for(let k=-1024;k<4096;k+=S){ c.moveTo(k,0); c.lineTo(k+1024,1024); c.moveTo(k,1024); c.lineTo(k+1024,0); } c.stroke();
  const t=this._f=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.encoding=THREE.sRGBEncoding; return t; },
 /* 舗装に砕石の粒を重ね、青みを抜く */
 stone(mat,k=1,warm=[1.03,1.0,.93]){ if(!mat||mat._pvh||!PV.on()) return; mat._pvh=true; const p=mat.onBeforeCompile, key=mat.customProgramCacheKey.call(mat), u=PVG.maps(); mat.customProgramCacheKey=()=>key+"_pvh"+k+warm; mat.onBeforeCompile=(sh,r)=>{ p.call(mat,sh,r); sh.uniforms.uGOn=u.uGOn; sh.uniforms.uRc=u.uRc;
   sh.vertexShader="varying vec3 vHw;\n"+sh.vertexShader.replace("#include <project_vertex>","#include <project_vertex>\nvHw=position;"); sh.fragmentShader="varying vec3 vHw; uniform float uGOn; uniform sampler2D uRc;\n"+sh.fragmentShader.replace("#include <map_fragment>",`#include <map_fragment>
   if(uGOn>.5){ vec2 q=abs(vHw.z)<1e-4?vHw.xy:vHw.xz; const vec3 L=vec3(.2126,.7152,.0722); float a=dot(pow(texture2D(uRc,q/.62).rgb,vec3(2.2)),L)*.6+dot(pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*q/1.9).rgb,vec3(2.2)),L)*.4, b=dot(pow(texture2D(uRc,q.yx/7.3).rgb,vec3(2.2)),L);
    float l=dot(diffuseColor.rgb,L); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(l),.55)*vec3(${warm.map(v=>v.toFixed(3)).join(",")}); diffuseColor.rgb*=mix(1.,clamp(a/.0564,.25,2.4),${k.toFixed(2)})*mix(1.,clamp(b/.0564,.5,1.6),.35); }`); }; mat.needsUpdate=true; },
};
(function(){ if(typeof HV==="undefined") return;
 const wrap=(n,f)=>{ const o=HV[n]; HV[n]=function(...a){ return PVH.on()? f.call(this,o,...a) : o.apply(this,a); }; };
 wrap("build",function(o){ const k=this._fenceTex; this._fenceTex=PVH.fence(); try{ return o.call(this); } finally{ this._fenceTex=k; } });
 wrap("buildStartFinish",function(o,grp,bs){ const R=PVH.gate(bs); R.beam=(K,c,h,len)=>PVH.truss({bar:(a,b,r,col)=>K.bar([a[0],a[1]-.6,a[2]],[b[0],b[1]-.6,b[2]],r,col)},len,.8,1.2,0xa7adb2); PVH.swap(bs,R,()=>o.call(this,grp,bs)); });
 wrap("buildGarages",function(o,grp,bs){ PVH.swap(bs,Object.assign({},PVH.RULES(),PVH.gate(bs)),()=>o.call(this,grp,bs)); PVH.front(grp,bs); });
 wrap("buildPitMarkings",function(o,grp,bs,P){ const n=grp.children.length; o.call(this,grp,bs,P); for(const m of grp.children.slice(n)) if(m.isMesh&&m.material.vertexColors&&!m.material.map&&!m.material.transparent) PVH.stone(m.material,.32,[.97,.98,.98]); });
 wrap("buildPaddock",function(o,grp,bs){ const n=grp.children.length; PVH.swap(bs,PVH.RULES(),()=>o.call(this,grp,bs)); const im=this.padTex().image; for(const m of grp.children.slice(n)) if(m.isMesh&&m.material.map&&m.material.map.image===im) PVH.stone(m.material,.85); });
 /* 光: 白い物が黄ばまないよう、日差しと地面の照り返しの色を弱める */
 if(typeof Test!=="undefined"){ const s=Test.start; Test.start=function(...a){ const r=s.apply(this,a); if(PVH.on()&&this.sun&&this.hemi){ this.sun.color.setHex(0xfff6ea); this.hemi.groundColor.setHex(0x86776a).convertSRGBToLinear(); } return r; }; }
})();
