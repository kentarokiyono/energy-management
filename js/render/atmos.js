"use strict";
/* ============ 空と天気の見た目 ============
 ・空: 物理モデル (Hosek-Wilkie) の空。太陽の高さ・方角から色を毎コマ計算 (朝夕の赤・昼の青・地平線のかすみ)。夜は従来のドーム (星) に任せ、薄明で入れ替える
 ・雲: 高さ 1.5 km の雲の層 (地面に固定: 走ると雲の下を進む)。量は天気から (晴れ 0・曇り 約 8 割・スコールで全面)。光は太陽の向きと色から
 ・雲の影: 太陽と雲を結んで地面・路面・車・景色に落とす。曇り・スコールの間は車の上空を必ず覆う (発電の落ち方と見た目を合わせる。発電の計算は変えない)
 ・映り込み: 車体などに映る空 (EnvLight) も同じ空と雲から作る
 ・霧の色: 空の地平線の色に合わせる (雨の日の地平線の明るい帯をなくす)
 ・水しぶき・砂ぼこり: 自車・一般車両・ロードトレインのタイヤから。濡れた路面はしぶき、乾いた路肩では横風で流れる砂ぼこり。雨天の大型車の真後ろは見えにくくなる
 ・濡れた路面のタイヤの跡: 通った跡だけ水がよけられて暗く、数秒で戻る
 ・濡れた車体: 雨で光沢が増し、走る風と日差しで乾く
 ・遠くの雨柱: 雲が多い日は、地平線の先 (5〜25 km) に雨の降っている柱が見える (場所は地面に固定、風で流れる)
 ・光の筋: 太陽が雲に隠れると、雲の切れ間から放射状の光の筋が出る
 ・濡れた路面の映り込み: 空と雲・太陽のぎらつき・前の車 (路面に縦に伸びる像)。乾くときはまだらに、車輪の通り道から乾く。晴れ間の湯気
 ・重さ: 自動の画質では、重いとき解像度を下げる前に雲の細かさ・粒の数を下げる (Atmos.cut)
 画質: 「低」は空・雲・雲の影を使わない (従来の空)。粒の数・雲の細かさは画質で変える
 Preetham の空の式は three.js examples/js/objects/Sky.js (MIT License, (c) three.js authors) から */
// 空と太陽電池の鏡面反射で同じ雲の位置・風・模様を使う。
const ATM_CIRRUS=`
 uniform sampler2D uNoise;
 float atmCirrus(vec3 direction,float ct,out float threads){
   vec2 q=direction.xz/(ct+.08)*.18+atmB.xy*.008;
   vec2 warp=texture2D(uNoise,q*.61).rg-.5;
   vec2 wind=mat2(.8,.6,-.6,.8)*q;
   float veil=texture2D(uNoise,wind*vec2(.58,2.4)+warp*.53).r;
   threads=texture2D(uNoise,wind*vec2(.92,6.8)+warp*.93).r;
   return smoothstep(.52,.90,veil*.63+threads*.37+warp.y*.43);
 }
`;
const ATM_GLSL=`
uniform vec4 atmA; uniform vec4 atmB; uniform vec4 atmC;
float atmH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float atmN(vec2 p){ vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f); return mix(mix(atmH(i),atmH(i+vec2(1.0,0.0)),u.x),mix(atmH(i+vec2(0.0,1.0)),atmH(i+vec2(1.0,1.0)),u.x),u.y); }
float atmF(vec2 p,int o){ float v=0.0, a=0.5, t=0.0; for(int i=0;i<6;i++){ if(i>=o) break; v+=a*atmN(p); t+=a; p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v/max(t,0.01)*0.98; }
float atmBase(vec2 p,int o){ return atmF(p*0.35,o); }
float atmCov(float c,float cov){ float t0=0.75-0.5*cov; return smoothstep(t0-0.04,t0+0.12,c)*step(0.005,cov); }   /* cov: 雲量 (0〜1)。模様の値 c は平均 0.49 前後なので、cov 0.5 で約半分を覆う */
float atmCloud(vec2 p,int o,float cov){ float b=atmBase(p,o); return atmCov(b*0.77+atmF(p*1.3+b*1.5,o)*0.35-0.06,cov); }   /* 雲の層の形 (雲の模様の座標 p) */
/* rel: カメラから見た位置 [m]。雲の影 (1 = 日なた、0 に近いほど影) */
float atmShRel(vec3 rel){
 if(atmA.w<0.5) return 1.0;
 vec2 h=rel.xz+atmC.xy*(atmA.z-rel.y);
 vec2 p=h*0.0018+atmB.xy; int o=int(atmA.w); float b=atmBase(p,o);
 float c=atmCov(b*0.77+atmF(p*1.3+b*1.5,o)*0.35-0.06,atmA.x*0.97);   /* 雲の層と同じ形 */
 float f=atmB.w*(1.0-smoothstep(1500.0,5000.0,length(rel.xz)));
 return 1.0-atmA.y*max(c,f);
}
`;
/* 雲の影を、three.js の光の計算に入れる (平行光源 = 太陽の直射だけを弱める。空からの光はそのまま)。
 一様な値はマテリアルごとの複製でも同じ物を指すように、ふつうの {x,y,z,w} で持つ (値を変えると全部に効く) */
const ATM_U={atmA:{x:0,y:0,z:1500,w:0},atmB:{x:0,y:0,z:0,w:0},atmC:{x:0,y:0,z:0,w:0}};
(function(){
 const C=THREE.ShaderChunk;
 if(C.lights_pars_begin.indexOf("atmShRel")<0) C.lights_pars_begin=ATM_GLSL+C.lights_pars_begin;
 const dirRe=/getDirectionalDirectLightIrradiance\(\s*([^,]+),\s*geometry,\s*directLight\s*\);/g;
 if(C.lights_fragment_begin.indexOf("atmShadow")<0)
  C.lights_fragment_begin="vec3 atmVp=-vViewPosition; float atmShadow=atmShRel(vec3(dot(viewMatrix[0].xyz,atmVp),dot(viewMatrix[1].xyz,atmVp),dot(viewMatrix[2].xyz,atmVp)));\n"
   +C.lights_fragment_begin.replace(dirRe,(m)=>m+" directLight.color*=atmShadow;");
 if(C.lights_lambert_vertex.indexOf("atmShadow")<0)
  C.lights_lambert_vertex="float atmShadow=1.0;\n#if !defined(ATM_FRAG) && (defined(USE_ENVMAP)||defined(DISTANCE)||defined(USE_SHADOWMAP))\n atmShadow=atmShRel(worldPosition.xyz-cameraPosition);\n#endif\n"
   +C.lights_lambert_vertex.replace(dirRe,(m)=>m+" directLight.color*=atmShadow;");
 for(const k of ["lambert","phong","standard","physical","toon"]){ const s=THREE.ShaderLib[k]; if(s) for(const n in ATM_U) s.uniforms[n]={value:ATM_U[n]}; }
})();

/* 巻雲と積雲の細部を共用。周期の異なる格子を一度だけ重ねておく。
   画素ごとに何段もノイズを計算せず、地平線では縮小画像を使う。 */
function makeSkyNoise(){
 const n=256, data=new Uint8Array(n*n*4), sum=new Float32Array(n*n);
 let seed=814;
 for(let grid=4;grid<=128;grid*=2){
  const lattice=new Float32Array(grid*grid), mask=grid-1, weight=Math.pow(4/grid,.65);
  for(let i=0;i<lattice.length;i++) lattice[i]=((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296)-.5;
  for(let y=0;y<n;y++){
   const v=y*grid/n, j=Math.floor(v), t=v-j, fy=t*t*(3-2*t), a=j*grid, b=((j+1)&mask)*grid;
   for(let x=0;x<n;x++){
    const u=x*grid/n, i=Math.floor(u), k=(i+1)&mask, r=u-i, fx=r*r*(3-2*r);
    const lo=lattice[a+i]*(1-fx)+lattice[a+k]*fx, hi=lattice[b+i]*(1-fx)+lattice[b+k]*fx;
    const at=y*n+x;
    sum[at]+=weight*(lo+(hi-lo)*fy);
    if(grid===8) data[at*4+1]=Math.min(255,Math.max(0,128+sum[at]*166));
   }
  }
 }
 for(let i=0;i<sum.length;i++){
  data[i*4]=Math.min(255,Math.max(0,128+sum[i]*158));
  data[i*4+2]=data[i*4+3]=255;
 }
 const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
 tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.generateMipmaps=true;
 tex.minFilter=THREE.LinearMipmapLinearFilter; tex.magFilter=THREE.LinearFilter; tex.needsUpdate=true;
 return tex;
}

const Atmos={
 cirrusLight:{value:0},
 on:false, view:null, sky:null, clouds:null, kS:0, cover:0, ovc:0, rainI:0, q:{x:0,y:0}, last:null, ccT:0, cc:0,
 T:2.0, ALB:0.2, SKY_EXP:0.02,   // 空の濁度 (Hosek-Wilkie、1 澄んだ〜10 かすんだ)・地面の反射率・空の露出
 /* 画質の段: 0 = 使わない (低)、1 = 標準、2 = 高、3 = 最高 */
 lv(){ const L=this.base(); return L? Math.max(1,L-(this.cut||0)) : 0; },
 skyUniforms(){ return {uNoise:{value:this.noise||(this.noise=makeSkyNoise())},sunPosition:{value:new THREE.Vector3(0,1,0)},uHw:{value:Array.from({length:9},()=>new THREE.Vector3())},uHwR:{value:new THREE.Vector3(1,1,1)},uSunDisk:{value:new THREE.Vector3()},
  uSkyK:{value:0.02},uOvc:{value:0},uRain:{value:0},uAlpha:{value:1},uFog:{value:new THREE.Color(0.6,0.65,0.7)},
  uLook:typeof Look!=="undefined"?Look.u:{value:0},uRay:{value:0},uRayCol:{value:new THREE.Color()},atmA:{value:ATM_U.atmA},atmB:{value:ATM_U.atmB},atmC:{value:ATM_U.atmC}}; },
 /* 空の濁度 (場所・月で変わる。AERONET の気候値があれば使う) */
 turb(view,es){
  if(typeof AERONET_AOD==="undefined"||!es||typeof profileAt!=="function") return this.T;
  const kq=Math.round(es.km/5), d=es.dayOfYear|0;
  if(this._tq&&this._tq.k===kq&&this._tq.d===d) return this._tq.T;
  const pr=profileAt(es.km), m=new Date(Date.UTC(2025,0,Math.max(1,d))).getUTCMonth(); let sw=0, sa=0;
  for(const a of AERONET_AOD){ const v=a.aod[m]; if(v==null||a.n[m]<5) continue;
   const dl=a.lat-pr.lat, dn=(a.lon-pr.lon)*Math.cos(pr.lat*Math.PI/180), w=Math.sqrt(a.n[m])/(dl*dl+dn*dn+0.5); sw+=w; sa+=w*v; }
  const T=sw? Math.min(10,Math.max(1,1+sa/sw/0.0973)) : this.T;
  this._tq={k:kq,d,T}; return T; },
 /* Hosek-Wilkie の係数を作る (ArHosekSkyModel_CookConfiguration と同じ計算)。T: 濁度 1〜10、alb: 地面の反射率、el: 太陽高度 (rad, 0 以上)。
   結果は {C: 9 個 × [r,g,b], R: [r,g,b]}。値が同じなら前の結果を使う */
 hwCook(T,alb,el){
  T=Math.min(10,Math.max(1,T)); el=Math.min(Math.PI/2,Math.max(0,el)); const c=this._hw;
  if(c&&Math.abs(c.T-T)<0.005&&Math.abs(c.el-el)<0.0005&&c.alb===alb) return c;
  const it=Math.min(10,Math.floor(T)), tr=T-it, se=Math.pow(el/(Math.PI/2),1/3), u=1-se;
  const w=[Math.pow(u,5),5*Math.pow(u,4)*se,10*u*u*u*se*se,10*u*u*se*se*se,5*u*Math.pow(se,4),Math.pow(se,5)];
  const cook=(ds,n)=>{ const blk=n*6, o=new Array(n).fill(0), bz=(b,i)=>{ let v=0; for(let k=0;k<6;k++) v+=w[k]*ds[b+i+k*n]; return v; };
   for(let i=0;i<n;i++){ o[i]=(1-alb)*(1-tr)*bz(blk*(it-1),i)+alb*(1-tr)*bz(blk*10+blk*(it-1),i);
    if(it<10) o[i]+=(1-alb)*tr*bz(blk*it,i)+alb*tr*bz(blk*10+blk*it,i); } return o; };
  const H=HOSEK_RGB, cs=[0,1,2].map(ch=>cook(H.cfg[ch],9)), rs=[0,1,2].map(ch=>cook(H.rad[ch],1)[0]);
  this._hw={T,el,alb,C:Array.from({length:9},(_,i)=>[cs[0][i],cs[1][i],cs[2][i]]),R:rs}; return this._hw; },
 /* 空の明るさ (線形、Hosek-Wilkie の値そのまま。uSkyK を掛けると画面の値) */
 hwL(dir,sun,out){ const h=this._hw; if(!h) return out.setRGB(0,0,0);
  const ct=Math.max(0,dir.y), cg=Math.max(-1,Math.min(1,dir.x*sun.x+dir.y*sun.y+dir.z*sun.z)), g=Math.acos(cg), C=h.C, r=[0,0,0];
  for(let k=0;k<3;k++){ const c8=C[8][k], mie=(1+cg*cg)/Math.pow(1+c8*c8-2*c8*cg,1.5);
   r[k]=Math.max(0,(1+C[0][k]*Math.exp(C[1][k]/(ct+0.01)))*(C[2][k]+C[3][k]*Math.exp(C[4][k]*g)+C[5][k]*cg*cg+C[6][k]*mie+C[7][k]*Math.sqrt(ct))*h.R[k]); }
  return out.setRGB(r[0],r[1],r[2]); },
 SKY_V:`varying vec3 vDir; void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
 /* 空の明るさ: Hosek-Wilkie の解析モデル (実測に合わせた全天の明るさの分布。RGB の係数は js/data/hosek-rgb.js)。
   係数 (9 個 × RGB) と明るさの基準 uHwR は、太陽高度・濁度・地面の反射率から JS (hwCook) で作る */
 SKY_F:`varying vec3 vDir;
 uniform vec3 sunPosition; uniform vec3 uHw[9]; uniform vec3 uHwR; uniform vec3 uSunDisk;
 uniform float uSkyK; uniform float uLook; uniform float uOvc; uniform float uRain; uniform float uAlpha; uniform vec3 uFog; uniform float uRay; uniform vec3 uRayCol;
 ${ATM_CIRRUS}
 const float sunAngularDiameterCos=0.9999566769464484;
 void main(){ vec3 direction=normalize(vDir), vSunDirection=normalize(sunPosition);
  float cosTheta=dot(direction,vSunDirection), g=acos(clamp(cosTheta,-1.0,1.0)), ct=max(direction.y,0.0);
  vec3 mie=(1.0+cosTheta*cosTheta)/pow(1.0+uHw[8]*uHw[8]-2.0*uHw[8]*cosTheta,vec3(1.5));
  vec3 L=(1.0+uHw[0]*exp(uHw[1]/(ct+0.01)))*(uHw[2]+uHw[3]*exp(uHw[4]*g)+uHw[5]*cosTheta*cosTheta+uHw[6]*mie+uHw[7]*sqrt(ct))*uHwR;
  L+=uSunDisk*smoothstep(sunAngularDiameterCos,sunAngularDiameterCos+0.00002,cosTheta)*(1.0-uOvc)*step(0.0,direction.y);
  vec3 rc=max(L,vec3(0.0))*uSkyK;
  float lm=dot(rc,vec3(0.3,0.59,0.11));
  rc=mix(rc,vec3(lm)*vec3(0.95,1.0,1.05)*0.75,uOvc)*(1.0-0.55*uRain);
  /* 青空の上層と、低い太陽の周囲で暖色になる霞。雲の影・日射量は変えない。 */
  float clearAir=(1.0-uOvc)*(1.0-uRain), lowSun=1.0-smoothstep(0.0,.36,vSunDirection.y);
  float forwardL=max(0.0,cosTheta), glow=forwardL*forwardL;
  glow*=glow; glow*=glow;
  vec3 light=mix(vec3(1.0,.97,.90),vec3(1.0,.49,.21),lowSun);
  rc*=mix(vec3(1.0),vec3(.83,1.02,1.23),clearAir*smoothstep(.01,.29,ct));
  rc+=light*clearAir*(.034+.11*lowSun)*glow;
  if(uLook>.5){   /* 写実: 昼の空を明るく、地平線へ向かって白く (js/render/look.js) */
   float day=smoothstep(.05,.45,vSunDirection.y)*clearAir;
   rc*=1.0+(LOOK_SKY-1.0)*day;
   float sl=dot(rc,vec3(.3,.59,.11)), over=max(0.,sl-.56)*day;   // 太陽のまわりは白く飛ばしすぎない
   rc*=(sl-over+over/(1.+1.6*over))/max(sl,1e-3);
   rc=mix(rc,dot(rc,vec3(.3,.59,.11))*mix(vec3(.93,1.0,1.06),vec3(.40,1.17,1.62),smoothstep(-.02,.42,ct)*(1.-smoothstep(.5,1.1,sl))),.82*day);
  }
  /* 高い筋雲。視線を上空の平面に投影し、風向に沿って細い繊維を引き伸ばす。 */
  float highCloud=clearAir*(1.-smoothstep(.45,.72,atmA.x));
  if(ct>.008 && highCloud>.005){
   float threads;
   float cirrus=atmCirrus(direction,ct,threads);
   float fade=smoothstep(.012,.13,ct)*highCloud;
   vec3 ice=light*(.69+.25*threads+.24*glow)*mix(.52,1.0,smoothstep(-.03,.18,vSunDirection.y));
   rc+=max(vec3(0.),ice-rc)*cirrus*fade*.46;
  }
  float haze=(1.0-smoothstep(.0,.14,ct))*(.57+.43*max(uOvc,uRain));
  rc=mix(rc,uFog+light*(.08+.20*lowSun)*glow*clearAir,haze*(1.0-smoothstep(.999,.99994,cosTheta)));
  if(uRay>0.001){   /* 光の筋: 太陽の近くの雲の切れ間を通った光が放射状に伸びる。太陽から見た向きごとに、太陽のそばの雲の量を拾う (同じ向きは同じ値 = 放射状の筋) */
   float ct=dot(direction,vSunDirection);
   if(ct>0.6&&direction.y>-0.01){ vec3 sd=vSunDirection;
    vec2 ps=sd.xz/(max(sd.y,0.02)+0.03)*2.7+atmB.xy, pd=direction.xz/(max(direction.y,0.004)+0.03)*2.7+atmB.xy, r=pd-ps; vec2 u=r/max(length(r),1e-4);
    float cv=atmA.x*0.97, g=0.0;
    for(int i=1;i<=3;i++) g+=1.0-atmCloud(ps+u*(0.3*float(i)),3,cv);
    float hid=atmCloud(ps,3,cv), th=acos(min(ct,1.0));
    float gg=g/3.0; rc*=1.0-0.6*uRay*hid*exp(-th/0.3);   /* 太陽が雲に隠れると周りのまぶしさが減る (筋が見える) */
    rc+=uRayCol*(uRay*(0.35+0.65*hid)*gg*gg*exp(-th/0.22)*smoothstep(0.02,0.08,th)*(0.6+0.4*sin(atan(u.y,u.x)*23.0))); } }
  gl_FragColor=vec4(min(rc,vec3(6.0)),uAlpha*smoothstep(-0.03,0.0,direction.y)); }`,   /* 太陽の円盤は値が非常に大きい。映り込みの作成 (半精度) であふれて黒くならないよう上限を付ける */
 CLOUD_F:`uniform sampler2D uNoise; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uCover; uniform float uLook; uniform float uRain; uniform vec3 uFog; varying vec3 vD;
 void main(){ vec3 d=normalize(vD); if(d.y<0.004&&uCover<0.5) discard; d.y=max(d.y,0.004);
  vec2 p=d.xz/(d.y+0.03)*2.7+atmB.xy;   /* 2.7 = 高さ 1500 m × 0.0018 (雲の模様の 1 = 約 560 m) */
  float b=atmBase(p,OCT), dt=atmF(p*1.3+b*1.5,OCT);
  /* 日差しの向きによる陰影は大きな凹凸だけで決め、細部は共有の画像から取る。 */
  vec2 detail=texture2D(uNoise,p*.32).rg;
  float cv=uCover*.97, density=b*.77+dt*.35-.06+(detail.r-detail.g)*.19;
  float c=atmCov(density,cv);
  if(c<.01&&uCover<.5) discard;
  vec2 sd=uSun.xz*.26;
  #if SHS>1
  float ahead=mix(atmBase(p+sd,3),atmBase(p+sd*2.4,2),.35);
  #else
  float ahead=atmBase(p+sd,2);
  #endif
  float mu=max(dot(d,uSun),0.);
  float slope=clamp(.52+(b-ahead)*4.6+(detail.r-detail.g)*1.6,.0,1.);
  float thick=smoothstep(.68-.5*cv,1.08-.5*cv,density);
  float rim=pow(mu,8.)*(1.-thick);
  vec3 col=uAmb*vec3(.67,.72,.83)+uSunCol*(.25+.58*slope+.82*rim);
  col*=mix(1.0,.55,thick)*mix(1.0,.77,uCover*uCover);
  if(uLook>.5) col=mix(col,vec3(dot(col,vec3(.3,.59,.11))),.35)*mix(1.9,1.25,uRain);   /* 写実: 空の明るさに合わせて雲も明るく */
  float hz=smoothstep(.004,.10,d.y);
  col=mix(uFog,col*(1.-.48*uRain),smoothstep(.002,.155,d.y));
  float a=mix(c*hz,max(c,smoothstep(0.55,0.9,uCover)),smoothstep(0.5,0.9,uCover))*mix(0.95,1.0,uCover);
  gl_FragColor=vec4(col,a); }`,
 skyMat(u){ return new THREE.ShaderMaterial({uniforms:u,vertexShader:this.SKY_V,fragmentShader:"#define LOOK_SKY "+Look.SKY.toFixed(2)+"\n"+ATM_GLSL+this.SKY_F,side:THREE.BackSide,transparent:true,depthWrite:false,fog:false}); },
 cloudMat(u,oct,shs){ return new THREE.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:THREE.BackSide,fog:false,defines:{OCT:oct,SHS:shs},
  vertexShader:"varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader:ATM_GLSL+this.CLOUD_F}); },
 build(view){
  const keep=this.view===view&&this.sky; this.dispose(); const L=this.lv(); this.on=L>0; this.builtL=L;
  if(!keep){ this.view=view; this.kS=0; this.cover=0; this.ovc=0; this.rainI=0; this.q={x:Math.random()*50,y:Math.random()*50}; this.ccT=0; this.cc=0; this.cut=0; this.ft=0; }
  ATM_U.atmA.w=0; ATM_U.atmB.w=0;
  if(view.skyDome&&view.skyDome.material.uniforms.uPhys) view.skyDome.material.uniforms.uPhys.value=this.on?1:0;
  if(!this.on) return;
  const R=Math.min(GFX.cur().far,view.camera&&view.camera.far||1e9);   // カメラの描画距離の内側に (画質を自動で下げ戻したときに空の球が外に出ると、中央が円く欠ける)
  this.su=this.skyUniforms(); this.sky=new THREE.Mesh(new THREE.SphereGeometry(R*0.93,24,12),this.skyMat(this.su));
  this.sky.frustumCulled=false; this.sky.renderOrder=-3; view.scene.add(this.sky);
  this.cu={uNoise:this.su.uNoise,uSun:{value:new THREE.Vector3(0,1,0)},uSunCol:{value:new THREE.Color()},uAmb:{value:new THREE.Color()},uCover:{value:0},uLook:Look.u,uRain:{value:0},uFog:this.su.uFog,
   atmA:{value:ATM_U.atmA},atmB:{value:ATM_U.atmB},atmC:{value:ATM_U.atmC}};
  const oct=[0,3,4,5][L], shs=L>=2?2:1;
  this.clouds=new THREE.Mesh(new THREE.SphereGeometry(R*0.91,24,12),this.cloudMat(this.cu,oct,shs)); this.clouds.frustumCulled=false; this.clouds.renderOrder=-2; view.scene.add(this.clouds);
  Shafts.build(view,R*0.905);
 },
 /* 重いときに下げる段 (自動の画質のときだけ、quality.js の Perf から)。0〜2 */
 cut:0,
 canCut(){ return this.on&&this.lv()>1; },
 base(){ const k=GFX.key(); return k==="low"||(typeof location!=="undefined"&&/[?&]noatmos\b/.test(location.search))? 0 : GFX.ultra()? 3 : k==="high"? 2 : 1; },
 setCut(n){ n=Math.max(0,Math.min(2,n)); if(n===this.cut) return false; this.cut=n; if(this.view) this.build(this.view); Spray.reset(); Steam.dispose(); return true; },
 dispose(){ this.cirrusLight.value=0; Shafts.dispose(); for(const m of [this.sky,this.clouds]) if(m){ if(m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
  this.sky=this.clouds=null; this.on=false; ATM_U.atmA.w=0; ATM_U.atmB.w=0; },
 /* 映り込み (EnvLight) の空は envSky で頂点の色に入れる (空・雲のシェーダーを半精度の映り込みに描くと、値があふれて車体・路面が黒くなるため)。雲の量は灰色の度合いで入れる */
 envMeshes(){ return []; },
 /* 映り込み用の空の色 (線形)。曇り・雨で灰色に。昼でなければ null */
 envSky(v,out){ if(!this.on||!(this.dayA>0)||!this.sunDir) return null;
  this.skyRGB(v,this.sunDir,out); const k=this.su.uSkyK.value; out.setRGB(Math.min(6,Math.pow(out.r,2.2)*k),Math.min(6,Math.pow(out.g,2.2)*k),Math.min(6,Math.pow(out.b,2.2)*k));
  const lm=out.r*0.3+out.g*0.59+out.b*0.11, o=this.ovc, r=this.rainI; out.setRGB((out.r+(lm*0.71-out.r)*o)*(1-0.55*r),(out.g+(lm*0.75-out.g)*o)*(1-0.55*r),(out.b+(lm*0.79-out.b)*o)*(1-0.55*r));
  const c=this.cloudAt(v); if(c>0.01){ const cc=this.cloudCol(this._cc||(this._cc=new THREE.Color())); out.lerp(cc,c*Math.min(1,Math.max(0,(v.y-0.004)/0.1))*0.9); }   // 雲 (映り込みにも雲の形)
  return out; },
 /* 雲の色 (映り込み・濡れた路面用、線形)。雲の層の明るい面と暗い面の中間 */
 cloudCol(out){ const cu=this.cu; if(!cu) return out.setRGB(0.6,0.6,0.62); const a=cu.uAmb.value, s=cu.uSunCol.value, k=(1-0.45*this.rainI)*(1-0.25*this.ovc);
  return out.setRGB((a.r*0.6+s.r*0.75)*k,(a.g*0.6+s.g*0.75)*k,(a.b*0.6+s.b*0.75)*k); },
 /* 雲の量 (JS 版、方向 dir)。シェーダーと同じ式 (乱数の精度の違いで形は少し違う)。映り込みの頂点の色に使う */
 jh(x,y){ const s=Math.sin(x*127.1+y*311.7)*43758.5453; return s-Math.floor(s); },
 jn(x,y){ const ix=Math.floor(x), iy=Math.floor(y), fx=x-ix, fy=y-iy, ux=fx*fx*(3-2*fx), uy=fy*fy*(3-2*fy), a=this.jh(ix,iy), b=this.jh(ix+1,iy), c=this.jh(ix,iy+1), d=this.jh(ix+1,iy+1);
  return a+(b-a)*ux+(c-a)*uy+(a-b-c+d)*ux*uy; },
 jf(x,y,o){ let v=0, a=0.5, t=0; for(let i=0;i<o;i++){ v+=a*this.jn(x,y); t+=a; x=x*2.03+1.7; y=y*2.03+9.2; a*=0.5; } return v/Math.max(t,0.01)*0.98; },
 jcov(c,cov){ if(cov<0.005) return 0; const t0=0.75-0.5*cov, x=Math.min(1,Math.max(0,(c-t0+0.04)/0.16)); return x*x*(3-2*x); },
 cloudAt(dir){ const cv=this.kS||0; if(cv<0.01||!this.on) return 0; const y=Math.max(dir.y,0.004), k=2.7/(y+0.03), px=dir.x*k+ATM_U.atmB.x, py=dir.z*k+ATM_U.atmB.y;
  const b=this.jf(px*0.35,py*0.35,3), c=this.jcov(b*0.77+this.jf(px*1.3+b*1.5,py*1.3+b*1.5,3)*0.35-0.06,cv*0.97), f=Math.min(1,Math.max(0,(cv-0.55)/0.35));
  return Math.max(c,f*f*(3-2*f)); },
 /* 空の色 (JS 版): 値^2.2 × uSkyK が画面の線形の値になる形 (霧・遠景・空からの光の色・映り込みに使う) */
 skyRGB(dir,sun,out){ this.hwL(dir,sun,out); return out.setRGB(Math.pow(out.r,1/2.2),Math.pow(out.g,1/2.2),Math.pow(out.b,1/2.2)); },
 /* 毎コマ (光の計算の前): 太陽の向き・空の色。top/hor (sRGB) を物理の空の色に寄せる。dayA: 物理の空の濃さ (夜は 0) */
 frame(view,es,dtR,top,hor,alt){
  if(!this.on||!this.sky) return;
  const s=view.sun.position.clone().sub(view.car.position).normalize();
  const elevation=Number.isFinite(alt)?Math.sin(alt):s.y;   // テストコースでは固定の太陽方向を使う
  const dayA=Math.max(0,Math.min(1,(elevation+0.1)/0.14));
  this.sky.visible=dayA>0; this.dayA=dayA; this.sunDir=s;
  const su=this.su; su.sunPosition.value.copy(s).multiplyScalar(450000); su.uAlpha.value=dayA;
  { const h=this.hwCook(this.turb(view,es),this.ALB,Math.asin(Math.max(0,Math.min(1,s.y)))); for(let i=0;i<9;i++) su.uHw.value[i].set(h.C[i][0],h.C[i][1],h.C[i][2]); su.uHwR.value.set(h.R[0],h.R[1],h.R[2]);
   const lc=view.sunLight.color; su.uSunDisk.value.set(lc.r,lc.g,lc.b).multiplyScalar(3000); }
  su.uSkyK.value=this.SKY_EXP*(1+1.2*(1-Math.max(0,Math.min(1,(s.y-0.05)/0.6))));   // 露出: 太陽が低いと空は暗くなるので少し上げる (目の慣れ)
  this.sky.position.copy(view.camera.position); this.clouds.position.copy(view.camera.position);
  // 空の色 (天頂・地平線を 8 方向の平均) で top/hor を置き換え (sRGB の目安: 出力 ≒ 計算値 × k^(1/2.2))
  if(dayA>0){ const k=Math.pow(su.uSkyK.value,1/2.2), c=new THREE.Color(), d=new THREE.Vector3(), H=new THREE.Color(0,0,0);
   this.skyRGB(d.set(0,1,0),s,c); const T=c.clone().multiplyScalar(k);
   for(let i=0;i<8;i++){ const a=i*Math.PI/4; this.skyRGB(d.set(Math.cos(a),0.04,Math.sin(a)).normalize(),s,c); H.r+=c.r/8; H.g+=c.g/8; H.b+=c.b/8; }
   H.multiplyScalar(k); const cl=c=>{ c.r=Math.min(1,c.r); c.g=Math.min(1,c.g); c.b=Math.min(1,c.b); return c; }; const m=dayA*0.85; top.lerp(cl(T),m); hor.lerp(cl(H),m); { const d=Math.max(0,Math.min(1,(s.y-.05)/.4)); Look.sky(top,hor,d*d*(3-2*d)*dayA); } }
 },
 /* 雲の量の目安 (0〜1): ゲームの空の雲量 (天気・雨・嵐の前ぶれ) と、実際の天気の雲量 (使うとき) */
 coverRaw(view,es){
  const raw=view.skyDome? view.skyDome.material.uniforms.uCover.value : 0.22; let k=Math.min(1,Math.max(0,(raw-0.22)/0.5));
  if(typeof RealWx!=="undefined"&&RealWx.on&&RealWx.on()){ const now=performance.now(); if(now-this.ccT>1000){ this.ccT=now; const pr=profileAt(es.km); this.cc=RealWx.at("cc",pr.lat,pr.lon,es.dayOfYear,es.hour)||0; }
   k=Math.max(k,Math.min(0.85,Math.max(0,(this.cc-10)/90)*0.9)); }
  return k; },
 /* 毎コマ (雨の処理の後): 雲の量・雲の影・霧の色・雲の光 */
 post(view,es,dtR){
  if(this.view===view&&(this.base()?Math.max(1,this.base()-this.cut):0)!==(this.on?this.builtL:0)){ this.build(view); Spray.reset(); Steam.dispose(); }   // 画質が変わった (自動で下げた)
  if(!this.on||!this.sky){ this.roads(view,null); return; }
  const k=this.coverRaw(view,es); this.kS= this.kS+(k-this.kS)*Math.min(1,dtR/4);
  const rI=typeof Rain!=="undefined"? (Rain.I||0) : 0; this.rainI=rI; this.kS=Math.max(this.kS,.82*Math.min(1,rI*3.5));   // 雨が落ちている間は、頭上に必ず厚い雲
  this.cover=this.kS; this.ovc=Math.max(0,Math.min(1,(this.kS-0.5)/0.5));
  const su=this.su, cu=this.cu, s=this.sunDir||new THREE.Vector3(0,1,0);
  // atmCov が常に 0 の晴天では、積雲のパス全体を省く。薄い巻雲は空と一緒に描く。
  this.clouds.visible=this.kS*.97>=.005;
  this.cirrusLight.value=this.dayA*(1-this.ovc)*(1-rI);
  su.uOvc.value=this.ovc; su.uRain.value=rI; cu.uCover.value=this.kS; cu.uRain.value=rI; cu.uSun.value.copy(s);
  const lc=view.sunLight.color, I=Math.max(0.05,view.sunLight.intensity); cu.uSunCol.value.setRGB(lc.r*I,lc.g*I,lc.b*I); const nK=1-.78*(view.eyeN||0); cu.uSunCol.value.multiplyScalar(nK);   // 夜は雲を明るくしすぎない
  cu.uAmb.value.copy(view.hemiLight.color).multiplyScalar(view.hemiLight.intensity*0.9*nK);
  // 霧の色: 厚い雲の下は灰色に、雨は暗く (地平線だけ明るい帯にならないよう、空・雲の地平線もこの色に寄せる)
  if(view.scene.fog){ const f=view.scene.fog.color, lm=f.r*0.3+f.g*0.59+f.b*0.11; f.lerp(new THREE.Color(lm*0.8,lm*0.84,lm*0.88),this.ovc*0.6).multiplyScalar(1-0.35*rI); su.uFog.value.copy(f); }
  // 雲は風で流れる (地面に固定した模様を、カメラの位置に合わせてずらす)
  const cam=view.camera.position; this.q.x+=dtR*4*0.0018; this.q.y+=dtR*1.5*0.0018;
  ATM_U.atmB.x=cam.x*0.0018+this.q.x; ATM_U.atmB.y=cam.z*0.0018+this.q.y;
  // 雲の影: 太陽が低いほど薄く (夕方は雲の下からも光が回る)、夜はなし。曇り・スコールの間は車の上を覆う
  const sy=Math.max(0.08,s.y), day=Math.max(0,Math.min(1,(s.y-0.03)/0.15));
  ATM_U.atmA.x=this.kS; ATM_U.atmA.y=0.9*day; ATM_U.atmA.z=1500; ATM_U.atmA.w= day>0&&this.kS>0.01? [0,2,3,4][this.lv()] : 0;
  let cx=s.x/sy, cz=s.z/sy; const cl=Math.hypot(cx,cz); if(cl>6){ cx*=6/cl; cz*=6/cl; } ATM_U.atmC.x=cx; ATM_U.atmC.y=cz;
  ATM_U.atmB.w= es.weather? (view.wxMix||0) : 0;
  // 光の筋: 雲がまばら〜多め (全面の曇りでは出ない)、日中
  su.uRay.value=day*Math.min(1,Math.max(0,(this.kS-0.12)/0.25))*(1-Math.min(1,Math.max(0,(this.kS-0.65)/0.2)))*(1-rI)*(1-0.7*ATM_U.atmB.w);
  su.uRayCol.value.setRGB(lc.r*0.5,lc.g*0.47,lc.b*0.4);
  this.roads(view,s);
  Shafts.update(view,es,dtR); Steam.update(view,es,dtR); WetRefl.update(view,es,dtR);
 },
 /* 濡れた路面に映る空 (天頂・地平線の色)・雲の色、乾きかけ (まだら) */
 roads(view,s){ if(typeof SceneMats==="undefined") return; const sd=view.skyDome&&view.skyDome.material.uniforms, on=!!(s&&this.on), cc=on? this.cloudCol(new THREE.Color()).convertLinearToSRGB() : null;
  const dry=typeof Rain!=="undefined"&&Rain.I<0.03? 1 : 0;
  let sh=null; if(typeof biomeAt==="function"&&typeof Engine!=="undefined"&&Engine.st&&view.s!=null){ const c=(this._sc||(this._sc=new THREE.Color())).setHex(biomeAt(Engine.st.km).soil).convertSRGBToLinear(), l=c.r*.2126+c.g*.7152+c.b*.0722; if(l>0) sh=(this._sh||(this._sh=new THREE.Color())).setRGB(c.r/l,c.g/l,c.b/l).lerp(this._one||(this._one=new THREE.Color(1,1,1)),.3); }   // 道の縁にかかる土の色合い
  SceneMats.eachRoad(u=>{ if(sh&&u.uSoilH) u.uSoilH.value.copy(sh); if(!u.uAtm) return; u.uAtm.value=on?1:0; u.uDry.value+=(dry-u.uDry.value)*0.02; if(on&&sd){ u.uSkyTop.value.copy(sd.uTop.value); u.uSkyHor.value.copy(sd.uHor.value); u.uCldCol.value.copy(cc); } });
  const g=SceneMats.get("ground"); if(g&&g.mat.userData.uniforms.uGDry){ const u=g.mat.userData.uniforms.uGDry; u.value+=(dry-u.value)*0.02; } },
 /* 太陽のまぶしさ (レンズのにじみ) を雲で弱める係数 */
 glareK(){ return this.on? 1-0.9*Math.max(this.ovc,ATM_U.atmB.w) : 1; },
};

/* 乾いた路肩の粉塵。発生時だけ世界座標を書き、車が離れた後の拡散は全車共通の1描画で行う。
   空中の粒は横風に流され、地面近くの粒はすぐ落ちる。交通や天候の乱数列は使わない。 */
const RoadDust={
 seed:12451, count:0, time:0, phase:0,
 rand(){ return (this.seed=Math.imul(this.seed,1664525)+1013904223>>>0)/4294967296; },
 build(scene,level){
  this.max=[64,128,224,320][level];
  const g=new THREE.BufferGeometry();
  for(const [key,n] of [["position",3],["drift",3],["birth",4]])
   g.setAttribute(key,new THREE.BufferAttribute(new Float32Array(n*this.max),n).setUsage(THREE.DynamicDrawUsage));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,
   uniforms:{clock:{value:0},pixels:{value:0},soil:{value:new THREE.Color()}},
   vertexShader:`attribute vec3 drift;
    attribute vec4 birth;
    uniform float clock,pixels;
    varying float opacity;
    void main(){
     float t=clock-birth.x;
     float f=t/birth.y;
     if(f>=1.){ gl_Position=vec4(2.,2.,2.,1.); gl_PointSize=1.; opacity=0.; return; }
     vec3 p=position+drift*t;
     p.y+=birth.z*(.45*f-.55*f*f);
     vec4 mv=modelViewMatrix*vec4(p,1.);
     gl_Position=projectionMatrix*mv;
     gl_PointSize=clamp(birth.z*(.43+2.36*f)*pixels/max(.4,-mv.z),1.,148.);
     opacity=birth.w*smoothstep(0.,.09,f)*(1.-f)*(1.-f)*smoothstep(.55,2.4,-mv.z);
    }`,
   fragmentShader:`uniform vec3 soil;
    varying float opacity;
    void main(){
     vec2 q=2.*gl_PointCoord-1.;
     float k=max(0.,1.-dot(q,q));
     gl_FragColor=vec4(soil,k*k*opacity);
     #include <tonemapping_fragment>
     #include <encodings_fragment>
    }`});
  const p=this.pts=new THREE.Points(g,m);
  p.frustumCulled=false; p.renderOrder=5; scene.add(p);
 },
 reset(){
  if(this.pts){ this.pts.parent?.remove(this.pts); this.pts.geometry.dispose(); this.pts.material.dispose(); this.pts=null; }
  this.time=this.phase=this.count=0; this.road=null;
 },
 // 外側 40 cm は舗装と砂利の混在帯。中央の健全な舗装や橋の上では巻き上げない。
 amount(q,lat,v){
  if(q.deck||q.wd>0||v<=2) return 0;
  const depth=Math.max(lat-q.R,-q.L-lat);
  return clamp((depth+.4)/.85,0,1)*clamp((v-2)/17,0,1);
 },
 emit(view,x,y,z,k,level,big){
  if(!(k>.01)) return;
  if(!this.pts) this.build(view.scene,level);
  const a=this.pts.geometry.attributes, i=this.count++%this.max;
  const size=(big?1.75:1.22)*(.7+.6*this.rand());
  const spread=(this.rand()-.5)*size;
  a.position.setXYZ(i,x,y+.09,z);
  a.drift.setXYZ(i,this.wx+spread,.14+this.rand()*.38,this.wz+(this.rand()-.5)*size);
  a.birth.setXYZW(i,this.time,1.05+this.rand()*.83,size,k*(.36+.25*this.rand()));
  this.until=this.time+1.9;
 },
 sample(view,es,level){
  const q=view.roadPoint(view.s), cs=Math.cos(q.h),sn=Math.sin(q.h);
  const cross=-((es.lastCross||0)+(es.gustCross||0)),head=es.lastHead||0;
  this.wx=.32*(cs*cross-sn*head); this.wz=.32*(sn*cross+cs*head);
  const demo=typeof Demo!=="undefined"&&Demo.on&&Demo.dust;
  if(!demo&&!looseVerge(es.km)) return;
  const v=Math.abs(es.v||0);
  if(v>2&&!es.camp&&!view.lastSite&&!view.onBranch){
   const h=view.ch, c=Math.cos(h),s=Math.sin(h);
   for(const w of es.tireW||Tire.params().wh){
    if(w.Fz<=0) continue;
    const dx=s*w.px+c*w.py,dz=-c*w.px+s*w.py;
    const lat=view.lateral+cs*dx+sn*dz;
    const k=demo?Math.min(1,v/8):this.amount(q,lat,v);
    if(k<=.01) continue;
    // 直前に通った接地線に粒を散らす。車速が高いほど1回の発生間隔が長くなる。
    const n=level>0&&v>14?2:1;
    for(let i=0;i<n;i++){
     const back=es.v*(i+this.rand())/(n*(level?30:15));
     this.emit(view,view.cx+dx-back*s,q.y+q.g*(sn*dx-cs*dz-back),view.cz+dz+back*c,k,level,false);
    }
   }
  }
  if(!level) return;
  for(const c of Spray.cand){
   if(c.d>120*120) break;
   if(!c.obj.visible||!(c.speed>2)||!Number.isFinite(c.s)) continue;
   const rig=c.obj.userData.rt||c.obj;
   if(rig.userData.units){
    // 各荷台の後軸を使う。車線変更時も牽引車の真後ろに固定しない。
    for(const u of rig.userData.units){
     const p=u.motion;
     if(!p.ready) continue;
     const rp=view.roadPoint(c.s+c.dir*u.zR);
     for(const side of [-1,1]){
      const x=side*1.08,lat=p.rearLat+x,k=this.amount(rp,lat,c.speed);
      if(k>0) this.emit(view,p.x+x*Math.cos(rp.h),p.y,p.z+x*Math.sin(rp.h),k,level,true);
      else if(!rp.deck&&!rp.wd&&c.speed>15){
       // 大型車が路端ぎりぎりを通るときは、後流が路肩の粉を少量すくう。
       const edge=side>0?rp.R:-rp.L,gap=(edge-lat)*side;
       if(gap>0&&gap<1.7){
        const strength=.14*(1-gap/1.7)*Math.min(1,(c.speed-15)/10);
        this.emit(view,rp.x+edge*Math.cos(rp.h),rp.y,rp.z+edge*Math.sin(rp.h),strength,level,true);
       }
      }
     }
    }
   }else{
    const rp=view.roadPoint(c.s-.32*c.L);
    for(const side of [-1,1]){
     const lat=c.lat+side*c.W*.41,k=this.amount(rp,lat,c.speed);
     this.emit(view,rp.x+lat*Math.cos(rp.h),rp.y,rp.z+lat*Math.sin(rp.h),k,level,false);
    }
   }
  }
 },
 update(view,es,dt,px,level){
  if(this.road!==view.road||this.pts&&this.pts.parent!==view.scene) this.reset();
  this.road=view.road;
  this.time+=dt;
  const before=this.count;
  this.phase+=dt*(level?30:15);
  if(this.phase>=1-1e-8){
   this.phase=Math.max(0,this.phase-1)%1;
   this.sample(view,es,level);
  }
  const p=this.pts;
  if(!p) return;
  p.visible=this.time<this.until;
  if(!p.visible) return;
  const u=p.material.uniforms;
  u.clock.value=this.time; u.pixels.value=px;
  if(this.count!==before){
   u.soil.value.copy(Spray.col(view,true,es));
   for(const attr of Object.values(p.geometry.attributes)) attr.needsUpdate=true;
   p.geometry.setDrawRange(0,Math.min(this.max,this.count));
  }
 },
};

/* ============ 水しぶき ============
 車ごとの粒 (Points)。粒の動きは時刻と乱数から決める (状態を持たない) ので、描くだけの重さ。
 自車は車輪の位置から、ほかの車は大きさから出す位置を決める。粒は車の後ろ (進む向きの逆) へ流れる */
const Spray={
 list:[], own:null, wet:0,
 N(){ const L=Atmos.lv(); return [220,500,900,1200][L]; },
 V:`attribute vec4 seed; uniform float uT; uniform float uV; uniform float uI; uniform float uPx; uniform float uBig; varying float vA; varying float vM;
 #include <fog_pars_vertex>
 void main(){ float life=(0.55+0.5*seed.y); float age=fract(uT/life+seed.x); float t=age*life;
  float k=clamp(uV/25.0,0.0,1.4); float sideS=sign(position.x+1e-3);
  float mist=step(0.7,seed.w);
  vec3 vel=vec3(sideS*(0.2+0.7*seed.z)*k*uBig+(seed.w-0.5)*0.8*uBig, (0.4+1.1*seed.z)*k*(1.0-0.6*mist)*uBig, uV*(0.12+0.25*seed.y));
  vec3 p=position+vec3(sideS*0.06,-position.y*0.8,0.12)+vel*t+vec3(0.0,-4.9*t*t*(1.0-0.8*mist),0.0);
  p.y=max(p.y,0.03);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mvPosition;
  float sz=mix(0.018+0.04*t,(0.3+1.2*t),mist)*uBig;
  gl_PointSize=sz*uPx/max(0.3,-mvPosition.z);
  vA=uI*k*pow(1.0-age,1.3)*smoothstep(0.0,0.06,age)*mix(0.22,0.025,mist); vM=mist;
  #include <fog_vertex>
 }`,
 F:`uniform vec3 uCol; varying float vA; varying float vM;
 #include <fog_pars_fragment>
 void main(){ vec2 q=gl_PointCoord-0.5; float d=dot(q,q)*4.0; if(d>1.0) discard; gl_FragColor=vec4(uCol*mix(0.95,0.8,vM),vA*mix(1.0-d,(1.0-d)*(1.0-d),vM));
  #include <fog_fragment>
 }`,
 mk(emit,big){
  const n=this.N(), pos=new Float32Array(n*emit.length*3), sd=new Float32Array(n*emit.length*4); let o=0;
  for(const e of emit) for(let i=0;i<n;i++){ pos[o*3]=e.x; pos[o*3+1]=e.y; pos[o*3+2]=e.z; sd[o*4]=Math.random(); sd[o*4+1]=Math.random(); sd[o*4+2]=Math.random(); sd[o*4+3]=Math.random(); o++; }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(pos,3)); g.setAttribute("seed",new THREE.BufferAttribute(sd,4));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:true,vertexShader:this.V,fragmentShader:this.F,
   uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uT:{value:0},uV:{value:0},uI:{value:0},uCol:{value:new THREE.Color(0.6,0.62,0.65)},uPx:{value:500},uBig:{value:big||1}}])});
  const p=new THREE.Points(g,m); p.frustumCulled=false; p.renderOrder=5; return p; },
 reset(){ RoadDust.reset(); this.cand=[]; this.clearWater(); },
 clearWater(){ for(const e of this.list) this.drop(e); this.list=[]; if(this.own){ this.drop(this.own); this.own=null; } },
 drop(e){ if(e.pts.parent) e.pts.parent.remove(e.pts); e.pts.geometry.dispose(); e.pts.material.dispose(); },
 /* 自車: 車輪の位置 (車の向きの座標、前 = −z) */
 ensureOwn(view){
  if(this.own&&this.own.car===view.car) return;
  if(this.own) this.drop(this.own);
  const W=(view.car.userData.wheels||[]).map(w=>({x:w.g.position.x,y:w.r,z:w.g.position.z}));
  if(!W.length) W.push({x:-0.7,y:0.28,z:1.3},{x:0.7,y:0.28,z:1.3},{x:0,y:0.28,z:-1.3});
  const pts=this.mk(W,1); view.car.add(pts); this.own={pts,car:view.car}; },
 /* ほかの車: 大きさ (長さ L・幅 W) から後ろ側の車輪のあたりに出す。ロードトレインは全長にわたって */
 attach(obj,L,W){
  const emit=[], big=L>15? 1.8 : L>6? 1.3 : 1;
  if(L>15){ for(let z=-L/2+4;z<=L/2-1;z+=6.5) for(const x of [-W*0.42,W*0.42]) emit.push({x,y:0.5,z}); }
  else for(const x of [-W*0.4,W*0.4]) emit.push({x,y:0.35,z:L*0.32});
  const pts=this.mk(emit,big); Atmos.view.scene.add(pts);
  const e={obj,pts,prev:null,v:0,L,W}; this.list.push(e); return e; },
 col(view,dust,es){ const hl=view.hemiLight, sl=view.sunLight, c=new THREE.Color();
  if(dust){ const b=typeof biomeAt==="function"? biomeAt(es?es.km:0) : null; c.setHex(b&&b.soil||0xb06a3c).convertSRGBToLinear().lerp(new THREE.Color(0.75,0.68,0.6),0.35); }
  else c.setRGB(0.85,0.88,0.92);
  return c.multiplyScalar(0.35+0.225*hl.intensity+0.15*sl.intensity); },
 update(view,es,dtR){
  if(!view.scene||!view.car) return;
  { const g=SceneMats.get("ground"); if(g&&g.mat.userData.uniforms.uGWet) g.mat.userData.uniforms.uGWet.value=typeof Rain!=="undefined"? Rain.wet||0 : 0; }   // 濡れた土
  this.clk=(this.clk||0)+dtR;   // 粒の時間 (デモ映像のスローでゆっくりになる)
  const wet=typeof Rain!=="undefined"? (Rain.wet||0) : 0, t=this.clk, px=innerHeight*0.5/Math.tan(view.camera.fov*Math.PI/360);
  const level=Atmos.lv();
  // ほかの車 (一般車・ロードトレイン・他チーム・自チームの前後の車): 近い順に 4〜8 台 (画質による。「低」はなし)
  const cand=[];
  if(level){
   for(const r of view.roadTrains||[]) if(r.mesh&&r.mesh.parent) cand.push({obj:r.mesh,L:53,W:2.5,s:r.sVis,dir:-1,speed:TrainMotion.speed});
   if(typeof Traffic!=="undefined") for(const c of Traffic.cars) if(c.mesh&&c.mesh.parent) cand.push({obj:c.mesh,L:c.L||4.8,W:c.W||1.9,s:c.s+c.mesh.userData.zf,dir:1,speed:c.v,lat:c.lat});
   for(const sl of view.aiPool||[]){ if(sl.mesh&&sl.mesh.visible&&sl.mesh.parent) cand.push({obj:sl.mesh,L:4.6,W:1.8}); for(const m of [sl.lead,sl.chase]) if(m&&m.visible&&m.parent) cand.push({obj:m,L:5.2,W:2.0}); }   // 他チーム (ソーラーカーと前後の車)
   for(const m of [view.escortLead,view.escortChase]) if(m&&m.visible&&m.parent){
    const lead=m===view.escortLead;
    cand.push({obj:m,L:5.2,W:2.0,s:lead?view.leadS:view.s-32,lat:lead?view.leadLat:view.chaseLat,speed:lead?view.leadV:es.v});
   }   // 自チームの前後の車
  }
  this.cand=cand;
  const cp=view.car.position; cand.forEach(c=>c.d=c.obj.position.distanceToSquared(cp)); cand.sort((a,b)=>a.d-b.d);
  this.near=null;
  if(wet<.08){
   if(this.own||this.list.length) this.clearWater();
   RoadDust.update(view,es,dtR,px,level);
   return;
  }
  if(RoadDust.pts) RoadDust.reset();
  this.ensureOwn(view);
  const colW=this.col(view,false,es);
  const water=(pts,v)=>{
   const u=pts.material.uniforms;
   u.uT.value=t; u.uV.value=v; u.uPx.value=px;
   u.uI.value=Math.min(1,wet*1.2)*Math.min(1,v/6); u.uCol.value.copy(colW);
   pts.visible=u.uI.value>0;
   return u.uI.value;
  };
  water(this.own.pts,Math.abs(es.v||0));
  const keep=new Set(cand.slice(0,[0,4,6,8][level]).filter(c=>c.d<350*350).map(c=>c.obj));
  for(let i=this.list.length-1;i>=0;i--){ const e=this.list[i]; if(!keep.has(e.obj)){ this.drop(e); this.list.splice(i,1); } }
  for(const c of cand) if(keep.has(c.obj)&&!this.list.some(e=>e.obj===c.obj)) this.attach(c.obj,c.L,c.W);
  for(const e of this.list){ const p=new THREE.Vector3(); e.obj.getWorldPosition(p);
   if(e.prev&&dtR>0){ const dx=p.x-e.prev.x, dz=p.z-e.prev.z, v=Math.hypot(dx,dz)/dtR; e.v=e.v+(Math.min(v,45)-e.v)*Math.min(1,dtR*4); if(v>0.5) e.h=Math.atan2(-dx,-dz); }
   e.prev=p.clone(); e.pts.position.copy(p); if(e.h!=null) e.pts.rotation.y=e.h;
   const intensity=water(e.pts,e.v);
   // 大型車の真後ろ (同じ向きで 10〜90 m 後ろ): 巻き上げで見えにくい
   if(e.L>15&&e.h!=null&&intensity>0.05){ const bx=-Math.sin(e.h), bz=-Math.cos(e.h), rx=cp.x-p.x, rz=cp.z-p.z, back=-(rx*bx+rz*bz)-e.L/2, lat=Math.abs(rx*bz-rz*bx);
    if(back>0&&back<90&&lat<6){ const k=intensity*(1-back/90)*(1-lat/6); if(!this.near||k>this.near.k) this.near={k}; } }
  }
  // 見えにくさ: 霧を近くに
  if(this.near&&view.scene.fog){ const f=view.scene.fog, k=Math.min(1,this.near.k*1.3); f.far=Math.min(f.far,f.far+(140-f.far)*k); f.near=Math.min(f.near,f.near+(5-f.near)*k);
   f.color.lerp(colW.clone().multiplyScalar(1.3),0.5*k); }
 },
};

/* ============ 濡れた路面のタイヤの跡 ============
 車輪が通った所だけ水がよけられて暗く見える。数秒 (約 6 秒) で水が戻って消える。帯は決まった数を使い回す */
const WetTrk={
 MAX:900, W:0.09, mesh:null, scene:null, n:0, last:null, t0:0,
 init(scene){
  if(this.mesh&&this.scene===scene) return;
  this.dispose(); this.scene=scene; this.t0=performance.now()/1000;
  const g=new THREE.BufferGeometry(), N=this.MAX;
  g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(N*4*3),3).setUsage(THREE.DynamicDrawUsage));
  g.setAttribute("aT",new THREE.BufferAttribute(new Float32Array(N*4*2),2).setUsage(THREE.DynamicDrawUsage));
  const idx=new Uint16Array(N*6); for(let i=0;i<N;i++){ const a=i*4; idx.set([a,a+2,a+1,a+2,a+3,a+1],i*6); } g.setIndex(new THREE.BufferAttribute(idx,1)); g.setDrawRange(0,0);
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,fog:true,
   uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uT:{value:0},uWet:{value:0}}]),
   vertexShader:"attribute vec2 aT; uniform float uT; varying float vA;\n#include <fog_pars_vertex>\nvoid main(){ float age=uT-aT.x; vA=aT.y*(1.0-smoothstep(1.0,6.0,age)); vec4 mvPosition=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}",
   fragmentShader:"uniform float uWet; varying float vA;\n#include <fog_pars_fragment>\nvoid main(){ gl_FragColor=vec4(0.015,0.016,0.018,vA*0.42*uWet);\n#include <fog_fragment>\n}"});
  this.mesh=new THREE.Mesh(g,m); this.mesh.frustumCulled=false; this.mesh.renderOrder=1; scene.add(this.mesh); this.n=0; this.last=null; },
 clear(){ this.n=0; this.last=null; if(this.mesh) this.mesh.geometry.setDrawRange(0,0); },
 dispose(){ if(this.mesh){ if(this.scene) this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); } this.mesh=null; this.scene=null; this.n=0; this.last=null; },
 /* 車の位置 (x, z)・向き h・路面の高さ y・車輪 {px, py} (Skid と同じ)。wet: 路面の濡れ (0〜1) */
 frame(scene,x,y,z,h,wheels,wet,road,lat){
  if(!scene) return;
  if(wet<.08){ if(this.last||this.n) this.clear(); return; }
  this.init(scene);
  const t=performance.now()/1000-this.t0; this.mesh.material.uniforms.uT.value=t; this.mesh.material.uniforms.uWet.value=Math.min(1,wet*1.4);
  if(!wheels){ this.last=null; return; }
  const sn=Math.sin(h), cs=Math.cos(h), last=this.last||(this.last=[]);
  wheels.forEach((w,i)=>{ const px=x+sn*w.px+cs*w.py, pz=z-cs*w.px+sn*w.py, L=last[i], d=L? Math.hypot(px-L.x,pz-L.z) : 0;
   if(w.Fz<=0||lat!=null&&markDepth(road,lat,px-x,pz-z)>0){ last[i]=null; return; }
   if(L&&d<=.6) return;
   const dy=road?road.g*((px-x)*Math.sin(road.h)-(pz-z)*Math.cos(road.h)):0;
   const b={x:px,y:y+dy,z:pz,t};
   if(L&&d<6) this.quad(L,b);
   last[i]=b; });
 },
 quad(a,b){
  const g=this.mesh.geometry, P=g.attributes.position.array, T=g.attributes.aT.array, i=this.n%this.MAX, o=i*12, c=i*8;
  const dx=b.x-a.x, dz=b.z-a.z, L=Math.hypot(dx,dz)||1, w=this.W, ux=-dz/L/2*w, uz=dx/L/2*w, y0=a.y+0.012, y1=b.y+0.012;
  P.set([a.x+ux,y0,a.z+uz, a.x-ux,y0,a.z-uz, b.x+ux,y1,b.z+uz, b.x-ux,y1,b.z-uz],o);
  T.set([a.t,1, a.t,1, b.t,1, b.t,1],c);
  this.n++; markRange(g.attributes.position,i); markRange(g.attributes.aT,i); g.setDrawRange(0,Math.min(this.n,this.MAX)*6); },
};

/* ============ 濡れた車体 ============
 雨で濡れると光沢が増す (粗さを下げ、クリア層を足し、映り込みを強く)。止んだ後は走る風と日差しで乾く */
const CarWet={
 w:0, car:null, mats:[],
 scan(car){ this.car=car; this.mats=[]; const seen=new Set();
  car.traverse(o=>{ if(!o.isMesh||o.isPoints) return; for(const m of [].concat(o.material)){ if(!m||seen.has(m)||!m.isMeshStandardMaterial) continue; seen.add(m);
   this.mats.push({m,r:m.roughness,e:m.envMapIntensity,cc:m.isMeshPhysicalMaterial? m.clearcoat : null,ccr:m.isMeshPhysicalMaterial? m.clearcoatRoughness : null}); } }); },
 update(view,es,dtR){
  if(!view.car) return; if(this.car!==view.car) this.scan(view.car);
  const I=typeof Rain!=="undefined"? (Rain.I||0) : 0, ts=Math.max(1,P.timeScale||1), v=Math.abs(es.v||0), sun=view.sunLight? view.sunLight.intensity : 0;
  if(I>0.02) this.w=Math.min(1,this.w+dtR*I/8); else this.w=Math.max(0,this.w-dtR*ts*(0.002+v*0.0006+sun*0.004));
  const w=this.w; if(Math.abs(w-(this.lastW||0))<0.01&&!(w===0&&this.lastW)) return; this.lastW=w;
  for(const s of this.mats){ s.m.roughness=s.r*(1-0.6*w)+0.03*w; s.m.envMapIntensity=s.e*(1+0.7*w);
   if(s.cc!=null){ s.m.clearcoat=Math.max(s.cc,0.85*w); s.m.clearcoatRoughness=s.ccr*(1-w)+0.06*w; } }
 },
 reset(){ this.w=0; this.lastW=0; if(this.mats) for(const s of this.mats){ s.m.roughness=s.r; s.m.envMapIntensity=s.e; if(s.cc!=null){ s.m.clearcoat=s.cc; s.m.clearcoatRoughness=s.ccr; } } this.car=null; this.mats=[]; },
};

/* ============ 遠くの雨柱 ============
 雲の多い日に、地平線の先 (5〜25 km) で雨が降っている柱。場所は 7 km 四方ごとに乱数で決めて地面に固定 (風で流れる)。雲が多いほど本数が増える。
 実際の距離には置けない (描画距離の外) ので、空の球のすぐ内側に、見える角度 (高さ 1.5 km の雲底・幅 1.5〜4 km) を合わせて置く */
const Shafts={
 list:[], R:0, M:8,
 mat(){ return new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,side:THREE.DoubleSide,
  uniforms:{uA:{value:0},uT:{value:0},uSeed:{value:0},uCol:{value:new THREE.Color()},uHaze:{value:new THREE.Color()},uHz:{value:0}},
  vertexShader:"varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader:ATM_GLSL+`uniform float uA,uT,uSeed,uHz; uniform vec3 uCol,uHaze; varying vec2 vUv;
   void main(){ float x=vUv.x, y=vUv.y;
    float w=0.5+0.25*atmN(vec2(y*3.0+uSeed,uSeed*1.7));   /* 幅は高さで少し変わる (下ほど風で流れて広がる) */
    float sx=(x-0.5+0.12*(1.0-y)*sin(uSeed*3.0))/w;
    float body=1.0-smoothstep(0.35,1.0,abs(sx)*2.0);
    float st=atmN(vec2(x*28.0+uSeed*9.0,y*2.0-uT*0.25))*0.55+atmN(vec2(x*7.0+uSeed,y*0.8-uT*0.08))*0.45;
    float a=uA*body*(0.6+0.4*st)*smoothstep(1.0,0.7,y)*(0.75+0.25*(1.0-y))*smoothstep(0.0,0.04,y);
    if(a<0.004) discard;
    gl_FragColor=vec4(mix(uCol*(0.85+0.2*st),uHaze,uHz),min(1.0,a)*(1.0-0.45*uHz)); }`}); },
 build(view,R){ this.dispose(); this.R=R; this.scene=view.scene;
  for(let i=0;i<this.M;i++){ const g=new THREE.PlaneGeometry(1,1); g.translate(0,0.5,0); const m=new THREE.Mesh(g,this.mat()); m.visible=false; m.frustumCulled=false; m.renderOrder=-1; view.scene.add(m); this.list.push(m); } },
 dispose(){ for(const m of this.list){ if(m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } this.list=[]; },
 h(i,j,k){ const s=Math.sin(i*127.1+j*311.7+k*74.7)*43758.5453; return s-Math.floor(s); },
 update(view,es,dtR){
  if(!this.list.length) return;
  const A=Atmos, kS=A.kS||0, day=A.dayA||0, p=0.1+0.45*Math.min(1,Math.max(0,(kS-0.45)/0.45));   // 1 区画に雨柱がある確率
  const vis=day*Math.min(1,Math.max(0,(kS-0.4)/0.15));
  for(const m of this.list) m.visible=false;
  if(vis<0.01) return;
  const cam=view.camera.position, C=7000, wx=A.q.x/0.0018, wz=A.q.y/0.0018, gx=cam.x-wx, gz=cam.z-wz, ci=Math.floor(gx/C), cj=Math.floor(gz/C), out=[];
  for(let i=ci-4;i<=ci+4;i++) for(let j=cj-4;j<=cj+4;j++){ const h=this.h(i,j,1), a=Math.min(1,Math.max(0,(p-h)/0.06)); if(a<=0) continue;
   const x=(i+0.2+0.6*this.h(i,j,2))*C+wx, z=(j+0.2+0.6*this.h(i,j,3))*C+wz, dx=x-cam.x, dz=z-cam.z, D=Math.hypot(dx,dz);
   if(D<5000||D>26000) continue; out.push({dx,dz,D,a:a*Math.min(1,(D-5000)/2500)*Math.min(1,(26000-D)/4000),seed:this.h(i,j,4)*10,w:2500+4500*this.h(i,j,5)}); }
  out.sort((a,b)=>a.D-b.D);
  const fog=A.su.uFog.value, gy=view.car? view.car.position.y : cam.y, t=performance.now()/1000, base=new THREE.Color(0.15,0.17,0.2).multiplyScalar(0.6+0.5*(view.hemiLight.intensity||0.5));
  out.slice(0,this.M).forEach((o,i)=>{ const m=this.list[i], u=m.material.uniforms, R=this.R, el=Math.atan2(1500,o.D), ang=o.w/o.D;
   m.visible=true; m.position.set(cam.x+o.dx/o.D*R,gy-20,cam.z+o.dz/o.D*R); m.lookAt(cam.x,gy-20,cam.z);
   m.scale.set(R*ang,R*Math.tan(el)+20,1);
   u.uA.value=o.a*vis*1.15*(1-0.6*(A.rainI||0)); u.uT.value=t; u.uSeed.value=o.seed; u.uCol.value.copy(base); u.uHaze.value.copy(fog); u.uHz.value=0.55*(1-Math.exp(-o.D/16000)); });
 },
};

/* ============ 雨上がりの湯気 ============
 濡れた路面に日が差すと、路面から薄い湯気が立つ (雨が止んで、まだ濡れているうち)。粒は地面に固定 (車が進むと後ろへ流れる) */
const Steam={
 pts:null, scene:null, k:0, trav:0,
 build(scene){ this.dispose(); const n=[0,160,260,380][Atmos.lv()]; if(!n) return;
  const P3=new Float32Array(n*3); for(let i=0;i<n;i++) P3.set([Math.random(),Math.random(),Math.random()],i*3);
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(P3,3));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:true,
   uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uC:{value:new THREE.Vector3()},uF:{value:new THREE.Vector2(0,-1)},uTr:{value:0},uT:{value:0},uI:{value:0},uPx:{value:500},uCol:{value:new THREE.Color(0.9,0.9,0.9)}}]),
   vertexShader:`uniform vec3 uC; uniform vec2 uF; uniform float uTr,uT,uI,uPx; varying float vA;
    #include <fog_pars_vertex>
    void main(){ float s=mod(position.x*60.0-uTr,60.0)-8.0, l=(position.y-0.5)*9.0, ph=fract(uT/5.0+position.z);
     vec3 p=uC+vec3(uF.x*s-uF.y*l,0.05+ph*1.3,uF.y*s+uF.x*l);
     vec4 mvPosition=viewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mvPosition;
     gl_PointSize=(0.7+1.8*ph)*uPx/max(0.5,-mvPosition.z);
     vA=uI*sin(ph*3.14159)*smoothstep(-8.0,-4.0,s)*(1.0-smoothstep(40.0,52.0,s));
     #include <fog_vertex>
    }`,
   fragmentShader:`uniform vec3 uCol; varying float vA;
    #include <fog_pars_fragment>
    void main(){ vec2 q=gl_PointCoord-0.5; float d=dot(q,q)*4.0; if(d>1.0) discard; gl_FragColor=vec4(uCol,vA*0.045*(1.0-d)*(1.0-d));
    #include <fog_fragment>
    }`});
  this.pts=new THREE.Points(g,m); this.pts.frustumCulled=false; this.pts.renderOrder=4; scene.add(this.pts); this.scene=scene; },
 dispose(){ if(this.pts){ if(this.pts.parent) this.pts.parent.remove(this.pts); this.pts.geometry.dispose(); this.pts.material.dispose(); } this.pts=null; this.scene=null; },
 update(view,es,dtR){
  const R=typeof Rain!=="undefined"? Rain : {I:0,wet:0}, sun=view.sunLight? view.sunLight.intensity : 0;
  const tgt=R.I<0.03&&!es.offroad? Math.min(1,Math.max(0,(R.wet-0.08)*2.5))*Math.min(1,Math.max(0,(sun-0.35)*2))*(Atmos.dayA||0)*(1-ATM_U.atmB.w*0.8) : 0;
  this.k+=(tgt-this.k)*Math.min(1,dtR/3);
  if(this.k<0.01){ if(this.pts) this.pts.visible=false; return; }
  if(!this.pts||this.scene!==view.scene) this.build(view.scene); if(!this.pts) return;
  const h=view.ch, fx=Math.sin(h), fz=-Math.cos(h), v=(es.v||0)*(typeof gearDir==="function"? gearDir() : 1);
  this.trav=(this.trav+v*dtR)%6000;
  const u=this.pts.material.uniforms; this.pts.visible=true; u.uC.value.set(view.cx,view.car.position.y,view.cz); u.uF.value.set(fx,fz); u.uTr.value=this.trav; u.uT.value=performance.now()/1000; u.uI.value=this.k;
  u.uPx.value=innerHeight*0.5/Math.tan(view.camera.fov*Math.PI/360);
  const hl=view.hemiLight.intensity; u.uCol.value.setRGB(0.55+0.25*hl,0.56+0.25*hl,0.58+0.25*hl); },
};

/* ============ 濡れた路面に映る車 ============
 濡れた路面には、車の像がカメラ側へ縦に伸びて映る (さざ波で筋状に乱れる)。車ごとに路面に 1 枚の帯を置く。
 長さ = 鏡像の上端が路面と交わる所まで: d × H / (カメラの高さ + H)。色は車の色の平均 (下は暗く) */
const WetRefl={
 pool:[], scene:null, info:new WeakMap(),
 mat(){ return new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-3,fog:true,
  uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uA:{value:0},uLo:{value:new THREE.Color()},uHi:{value:new THREE.Color()},uT:{value:0}}]),
  vertexShader:`varying vec2 vUv; varying vec3 vW;
   #include <fog_pars_vertex>
   void main(){ vUv=uv; vec4 w=modelMatrix*vec4(position,1.0); vW=w.xyz; vec4 mvPosition=viewMatrix*w; gl_Position=projectionMatrix*mvPosition;
   #include <fog_vertex>
   }`,
  fragmentShader:GLSL_NOISE+`uniform float uA,uT; uniform vec3 uLo,uHi; varying vec2 vUv; varying vec3 vW;
   #include <fog_pars_fragment>
   void main(){ float x=abs(vUv.x-0.5)*2.0, y=vUv.y;   /* y: 0 = 車の足もと、1 = 映った車の上端 (カメラ側) */
    float pud=smoothstep(0.45,0.78,gVn(vW.xz*0.09));
    float rip=gVn(vec2(vUv.x*26.0,y*2.5+uT*1.6))*0.6+gVn(vW.xz*1.7+vec2(uT*0.6,0.0))*0.4;
    float a=uA*(1.0-smoothstep(0.5,1.0,x+0.3*(rip-0.5)))*smoothstep(0.0,0.05,y)*(1.0-smoothstep(0.55,1.0,y))*(0.5+0.5*pud)*(0.6+0.4*rip);
    if(a<0.004) discard; gl_FragColor=vec4(mix(uLo,uHi,smoothstep(0.0,0.7,y)),a);
    #include <fog_fragment>
   }`}); },
 get(i,scene){ if(this.scene!==scene){ this.dispose(); this.scene=scene; }
  while(this.pool.length<=i){ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute([-0.5,0,0, 0.5,0,0, -0.5,0,1, 0.5,0,1],3)); g.setAttribute("uv",new THREE.Float32BufferAttribute([0,0,1,0,0,1,1,1],2)); g.setIndex([0,2,1,1,2,3]);
   const m=new THREE.Mesh(g,this.mat()); m.frustumCulled=false; m.renderOrder=1; scene.add(m); this.pool.push(m); }
  return this.pool[i]; },
 dispose(){ for(const m of this.pool){ if(m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); } this.pool=[]; },
 /* 車の高さ・色の平均 (1 回だけ数える) */
 about(obj){ let r=this.info.get(obj); if(r) return r;
  const rot=obj.rotation.y; obj.rotation.y=0; obj.updateMatrixWorld(true); const b=new THREE.Box3().setFromObject(obj); obj.rotation.y=rot; obj.updateMatrixWorld(true);
  const c=new THREE.Color(0,0,0); let w=0;
  obj.traverse(o=>{ if(!o.isMesh||o.isPoints||!o.visible) return; const m=Array.isArray(o.material)? o.material[0] : o.material; if(!m||!m.color||m.transparent) return;
   if(!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); const s=o.geometry.boundingSphere.radius*Math.max(o.scale.x,o.scale.y,o.scale.z), k=s*s; c.r+=m.color.r*k; c.g+=m.color.g*k; c.b+=m.color.b*k; w+=k; });
  if(w>0) c.multiplyScalar(1/w); else c.setRGB(0.5,0.5,0.5);
  r={H:Math.max(0.6,Math.min(6,b.max.y-b.min.y)),col:c}; this.info.set(obj,r); return r; },
 update(view,es,dtR){
  const wet=typeof Rain!=="undefined"? Rain.wet||0 : 0, on=Atmos.lv()>0&&wet>0.05&&!es.offroad;
  let n=0;
  if(on){ const cam=view.camera.position, t=performance.now()/1000, hl=view.hemiLight.intensity, sl=view.sunLight.intensity, lt=0.35+0.4*hl+0.25*sl;
   const list=[{obj:view.car,L:4.6,W:1.8}].concat((Spray.cand||[]).filter(c=>c.d<300*300).slice(0,[0,4,6,8][Atmos.lv()]));
   for(const c of list){ const o=c.obj; if(!o||!o.parent||!o.visible) continue;
    const p=new THREE.Vector3(); o.getWorldPosition(p); const dx=cam.x-p.x, dz=cam.z-p.z, d=Math.hypot(dx,dz); if(d<5) continue;
    const ux=dx/d, uz=dz/d, hh=-(o.rotation.y||0), hx=Math.sin(-hh), hz=Math.cos(-hh), cs=Math.abs(ux*hx+uz*hz), sn=Math.sqrt(Math.max(0,1-cs*cs));
    const depth=c.L*cs+c.W*sn, wid=Math.min(c.W*cs+c.L*sn,c.L), ab=this.about(o), hc=Math.max(0.3,cam.y-p.y), d0=Math.max(1,d-depth/2);
    const len=Math.min(d0*0.9,60,d0*ab.H/(hc+ab.H)); if(len<0.3) continue;
    const graze=1-Math.min(1,Math.max(0,(hc/d0-0.08)/0.4));
    const m=this.get(n++,view.scene), u=m.material.uniforms;
    m.visible=true; m.position.set(p.x+ux*depth/2,p.y+0.02,p.z+uz*depth/2); m.rotation.set(0,Math.atan2(ux,uz),0); m.scale.set(wid,1,len);
    u.uA.value=Math.min(1,wet*1.3)*0.5*graze*(1-Math.min(1,Math.max(0,(d-200)/100))); u.uT.value=t;
    u.uHi.value.copy(ab.col).multiplyScalar(lt*0.75); u.uLo.value.copy(ab.col).multiplyScalar(lt*0.2); } }
  for(let i=n;i<this.pool.length;i++) this.pool[i].visible=false;
 },
};
