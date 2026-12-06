"use strict";
/* ============ 空と天気の見た目 ============
 ・空: 物理モデル (Preetham) の空。太陽の高さ・方角から色を毎コマ計算 (朝夕の赤・昼の青・地平線のかすみ)。夜は従来のドーム (星) に任せ、薄明で入れ替える
 ・雲: 高さ 1.5 km の雲の層 (地面に固定: 走ると雲の下を進む)。量は天気から (晴れ 0・曇り 約 8 割・スコールで全面)。光は太陽の向きと色から
 ・雲の影: 太陽と雲を結んで地面・路面・車・景色に落とす。曇り・スコールの間は車の上空を必ず覆う (発電の落ち方と見た目を合わせる。発電の計算は変えない)
 ・映り込み: 車体などに映る空 (EnvLight) も同じ空と雲から作る
 ・霧の色: 空の地平線の色に合わせる (雨の日の地平線の明るい帯をなくす)
 ・水しぶき・砂ぼこり: 自車・一般車両・ロードトレインのタイヤから。濡れた路面はしぶき、乾いた道の外・大型車は砂ぼこり。大型車の真後ろは見えにくくなる
 ・濡れた路面のタイヤの跡: 通った跡だけ水がよけられて暗く、数秒で戻る
 ・濡れた車体: 雨で光沢が増し、走る風と日差しで乾く
 画質: 「低」は空・雲・雲の影を使わない (従来の空)。粒の数・雲の細かさは画質で変える
 Preetham の空の式は three.js examples/js/objects/Sky.js (MIT License, (c) three.js authors) から */
const ATM_GLSL=`
uniform vec4 atmA; uniform vec4 atmB; uniform vec4 atmC;
float atmH(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float atmN(vec2 p){ vec2 i=floor(p), f=fract(p), u=f*f*(3.0-2.0*f); return mix(mix(atmH(i),atmH(i+vec2(1.0,0.0)),u.x),mix(atmH(i+vec2(0.0,1.0)),atmH(i+vec2(1.0,1.0)),u.x),u.y); }
float atmF(vec2 p,int o){ float v=0.0, a=0.5, t=0.0; for(int i=0;i<6;i++){ if(i>=o) break; v+=a*atmN(p); t+=a; p=p*2.03+vec2(1.7,9.2); a*=0.5; } return v/max(t,0.01)*0.98; }
float atmBase(vec2 p,int o){ return atmF(p*0.35,o); }
float atmCov(float c,float cov){ float t0=0.75-0.5*cov; return smoothstep(t0-0.04,t0+0.12,c)*step(0.005,cov); }   /* cov: 雲量 (0〜1)。模様の値 c は平均 0.49 前後なので、cov 0.5 で約半分を覆う */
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

const Atmos={
 on:false, view:null, sky:null, clouds:null, kS:0, cover:0, ovc:0, rainI:0, q:{x:0,y:0}, last:null, ccT:0, cc:0,
 SKYK:{turbidity:2.0,rayleigh:1.6,mie:0.004,mieG:0.82},
 /* 画質の段: 0 = 使わない (低)、1 = 標準、2 = 高、3 = 最高 */
 lv(){ const k=GFX.key(); return k==="low"? 0 : GFX.ultra()? 3 : k==="high"? 2 : 1; },
 skyUniforms(){ return {sunPosition:{value:new THREE.Vector3(0,1,0)},up:{value:new THREE.Vector3(0,1,0)},turbidity:{value:this.SKYK.turbidity},rayleigh:{value:this.SKYK.rayleigh},
  mieCoefficient:{value:this.SKYK.mie},mieDirectionalG:{value:this.SKYK.mieG},uSkyK:{value:0.7},uOvc:{value:0},uRain:{value:0},uAlpha:{value:1},uFog:{value:new THREE.Color(0.6,0.65,0.7)}}; },
 SKY_V:`uniform vec3 sunPosition; uniform float rayleigh; uniform float turbidity; uniform float mieCoefficient; uniform vec3 up;
 varying vec3 vDir; varying vec3 vSunDirection; varying float vSunfade; varying vec3 vBetaR; varying vec3 vBetaM; varying float vSunE;
 const float e=2.718281828459045; const float pi=3.141592653589793;
 const vec3 totalRayleigh=vec3(5.804542996261093E-6,1.3562911419845635E-5,3.0265902468824876E-5);
 const vec3 MieConst=vec3(1.8399918514433978E14,2.7798023919660528E14,4.0790479543861094E14);
 const float cutoffAngle=1.6110731556870734; const float steepness=1.5; const float EE=1000.0;
 float sunIntensity(float c){ c=clamp(c,-1.0,1.0); return EE*max(0.0,1.0-pow(e,-((cutoffAngle-acos(c))/steepness))); }
 vec3 totalMie(float T){ float c=(0.2*T)*10E-18; return 0.434*c*MieConst; }
 void main(){ vDir=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);
  vSunDirection=normalize(sunPosition); vSunE=sunIntensity(dot(vSunDirection,up));
  vSunfade=1.0-clamp(1.0-exp(sunPosition.y/450000.0),0.0,1.0);
  vBetaR=totalRayleigh*(rayleigh-(1.0-vSunfade)); vBetaM=totalMie(turbidity)*mieCoefficient; }`,
 SKY_F:`varying vec3 vDir; varying vec3 vSunDirection; varying float vSunfade; varying vec3 vBetaR; varying vec3 vBetaM; varying float vSunE;
 uniform float mieDirectionalG; uniform vec3 up; uniform float uSkyK; uniform float uOvc; uniform float uRain; uniform float uAlpha; uniform vec3 uFog;
 const float pi=3.141592653589793; const float rayleighZenithLength=8.4E3; const float mieZenithLength=1.25E3;
 const float sunAngularDiameterCos=0.9999566769464484; const float THREE_OVER_SIXTEENPI=0.05968310365946075; const float ONE_OVER_FOURPI=0.07957747154594767;
 float rayleighPhase(float c){ return THREE_OVER_SIXTEENPI*(1.0+c*c); }
 float hgPhase(float c,float g){ float g2=g*g; return ONE_OVER_FOURPI*((1.0-g2)/pow(1.0-2.0*g*c+g2,1.5)); }
 void main(){ vec3 direction=normalize(vDir);
  float zenithAngle=acos(max(0.0,dot(up,direction)));
  float inv=1.0/(cos(zenithAngle)+0.15*pow(93.885-((zenithAngle*180.0)/pi),-1.253));
  vec3 Fex=exp(-(vBetaR*rayleighZenithLength*inv+vBetaM*mieZenithLength*inv));
  float cosTheta=dot(direction,vSunDirection);
  vec3 betaRTheta=vBetaR*rayleighPhase(cosTheta*0.5+0.5); vec3 betaMTheta=vBetaM*hgPhase(cosTheta,mieDirectionalG);
  vec3 Lin=pow(vSunE*((betaRTheta+betaMTheta)/(vBetaR+vBetaM))*(1.0-Fex),vec3(1.5));
  Lin*=mix(vec3(1.0),pow(vSunE*((betaRTheta+betaMTheta)/(vBetaR+vBetaM))*Fex,vec3(0.5)),clamp(pow(1.0-dot(up,vSunDirection),5.0),0.0,1.0));
  vec3 L0=vec3(0.1)*Fex+(vSunE*19000.0*Fex)*smoothstep(sunAngularDiameterCos,sunAngularDiameterCos+0.00002,cosTheta)*(1.0-uOvc);
  vec3 tex=(Lin+L0)*0.04+vec3(0.0,0.0003,0.00075);
  vec3 rc=pow(pow(tex,vec3(1.0/(1.2+1.2*vSunfade))),vec3(2.2))*uSkyK;
  float lm=dot(rc,vec3(0.3,0.59,0.11));
  rc=mix(rc,vec3(lm)*vec3(0.95,1.0,1.05)*0.75,uOvc)*(1.0-0.55*uRain);
  rc=mix(rc,uFog,(1.0-smoothstep(0.0,0.16,direction.y))*max(uOvc*0.8,uRain));
  gl_FragColor=vec4(min(rc,vec3(6.0)),uAlpha*smoothstep(-0.03,0.0,direction.y)); }`,   /* 太陽の円盤は値が非常に大きい。映り込みの作成 (半精度) であふれて黒くならないよう上限を付ける */
 CLOUD_F:`uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uAmb; uniform float uCover; uniform float uRain; uniform vec3 uFog; varying vec3 vD;
 void main(){ vec3 d=normalize(vD); if(d.y<0.004&&uCover<0.5) discard; d.y=max(d.y,0.004);
  vec2 p=d.xz/(d.y+0.03)*2.7+atmB.xy;   /* 2.7 = 高さ 1500 m × 0.0018 (雲の模様の 1 = 約 560 m) */
  float b=atmBase(p,OCT), dt=atmF(p*1.3+b*1.5,OCT);
  float cv=uCover*0.97, c=atmCov(b*0.77+dt*0.35-0.06,cv);
  if(c<0.01&&uCover<0.5) discard;
  vec2 sd=normalize(uSun.xz+1e-4)*0.18;
  float c1=atmCov(atmBase(p+sd,OCT)*0.77+dt*0.35-0.06,cv);
  #if SHS>1
  float c2=atmCov(atmBase(p+sd*2.0,OCT)*0.77+dt*0.35-0.06,cv); float lit=0.3+0.7*exp(-(c1+c2)*1.3);
  #else
  float lit=0.3+0.7*exp(-c1*2.2);
  #endif
  float mu=max(dot(d,normalize(uSun)),0.0);
  vec3 col=uAmb*0.75*(0.6+0.4*c)+uSunCol*(lit*1.1+pow(mu,6.0)*0.6*(1.0-c)+0.12);
  col*=mix(1.0,0.72,c*c)*mix(1.0,0.75,uCover*uCover);
  float hz=smoothstep(0.004,0.10,d.y); col=mix(uAmb*0.8,col,mix(hz,1.0,0.3));
  col*=1.0-0.45*uRain; col=mix(col,uFog*0.85,(1.0-smoothstep(0.0,0.18,d.y))*max(uRain,uCover*uCover*0.6)*0.5);
  float a=mix(c*hz,max(c,smoothstep(0.55,0.9,uCover)),smoothstep(0.5,0.9,uCover))*mix(0.95,1.0,uCover);
  gl_FragColor=vec4(col,a); }`,
 skyMat(u){ return new THREE.ShaderMaterial({uniforms:u,vertexShader:this.SKY_V,fragmentShader:this.SKY_F,side:THREE.BackSide,transparent:true,depthWrite:false,fog:false}); },
 cloudMat(u,oct,shs){ return new THREE.ShaderMaterial({uniforms:u,transparent:true,depthWrite:false,side:THREE.BackSide,fog:false,defines:{OCT:oct,SHS:shs},
  vertexShader:"varying vec3 vD; void main(){ vD=position; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader:ATM_GLSL+this.CLOUD_F}); },
 build(view){
  this.dispose(); this.view=view; const L=this.lv(); this.on=L>0; this.kS=0; this.cover=0; this.ovc=0; this.rainI=0; this.q={x:Math.random()*50,y:Math.random()*50}; this.ccT=0; this.cc=0;
  ATM_U.atmA.w=0; ATM_U.atmB.w=0;
  if(view.skyDome&&view.skyDome.material.uniforms.uPhys) view.skyDome.material.uniforms.uPhys.value=this.on?1:0;
  if(!this.on) return;
  const R=GFX.cur().far;
  this.su=this.skyUniforms(); this.sky=new THREE.Mesh(new THREE.SphereGeometry(R*0.93,48,24),this.skyMat(this.su));
  this.sky.frustumCulled=false; this.sky.renderOrder=-3; view.scene.add(this.sky);
  this.cu={uSun:{value:new THREE.Vector3(0,1,0)},uSunCol:{value:new THREE.Color()},uAmb:{value:new THREE.Color()},uCover:{value:0},uRain:{value:0},uFog:this.su.uFog,
   atmA:{value:ATM_U.atmA},atmB:{value:ATM_U.atmB},atmC:{value:ATM_U.atmC}};
  const oct=[0,4,5,6][L], shs=L>=2?2:1;
  this.clouds=new THREE.Mesh(new THREE.SphereGeometry(R*0.91,48,24),this.cloudMat(this.cu,oct,shs)); this.clouds.frustumCulled=false; this.clouds.renderOrder=-2; view.scene.add(this.clouds);
 },
 dispose(){ for(const m of [this.sky,this.clouds]) if(m){ if(m.parent) m.parent.remove(m); m.geometry.dispose(); m.material.dispose(); }
  this.sky=this.clouds=null; this.on=false; ATM_U.atmA.w=0; ATM_U.atmB.w=0; },
 /* 映り込み (EnvLight) の空は envSky で頂点の色に入れる (空・雲のシェーダーを半精度の映り込みに描くと、値があふれて車体・路面が黒くなるため)。雲の量は灰色の度合いで入れる */
 envMeshes(){ return []; },
 /* 映り込み用の空の色 (線形)。曇り・雨で灰色に。昼でなければ null */
 envSky(v,out){ if(!this.on||!(this.dayA>0)||!this.sunDir) return null;
  this.skyRGB(v,this.sunDir,out); const k=this.su.uSkyK.value; out.setRGB(Math.min(6,Math.pow(out.r,2.2)*k),Math.min(6,Math.pow(out.g,2.2)*k),Math.min(6,Math.pow(out.b,2.2)*k));
  const lm=out.r*0.3+out.g*0.59+out.b*0.11, o=this.ovc, r=this.rainI; out.setRGB((out.r+(lm*0.71-out.r)*o)*(1-0.55*r),(out.g+(lm*0.75-out.g)*o)*(1-0.55*r),(out.b+(lm*0.79-out.b)*o)*(1-0.55*r));
  return out; },
 /* Preetham の空の色 (JS 版、sRGB に近い値)。霧・遠景・空からの光の色に使う */
 skyRGB(dir,sun,out){
  const S=this.SKYK, up=1, e=Math.E, pi=Math.PI, sy=sun.y, ex=Math.exp;
  const sunE=1000*Math.max(0,1-Math.pow(e,-((1.6110731556870734-Math.acos(Math.max(-1,Math.min(1,sy))))/1.5)));
  const fade=1; const rC=S.rayleigh-(1-fade), TR=[5.804542996261093e-6,1.3562911419845635e-5,3.0265902468824876e-5], MC=[1.8399918514433978e14,2.7798023919660528e14,4.0790479543861094e14];
  const mieT=0.434*(0.2*S.turbidity)*10e-18;
  const za=Math.acos(Math.max(0,dir.y)), inv=1/(Math.cos(za)+0.15*Math.pow(93.885-za*180/pi,-1.253));
  const ct=dir.x*sun.x+dir.y*sun.y+dir.z*sun.z, rP=0.05968310365946075*(1+Math.pow(ct*0.5+0.5,2)), g=S.mieG, g2=g*g, hP=0.07957747154594767*((1-g2)/Math.pow(1-2*g*ct+g2,1.5));
  const w=Math.max(0,Math.min(1,Math.pow(1-sy,5))), r=[0,0,0];
  for(let i=0;i<3;i++){ const bR=TR[i]*rC, bM=mieT*MC[i]*S.mie, Fex=ex(-(bR*8400*inv+bM*1250*inv)), q=(bR*rP+bM*hP)/(bR+bM);
   let Lin=Math.pow(sunE*q*(1-Fex),1.5); Lin*=1+(Math.pow(sunE*q*Fex,0.5)-1)*w;
   const tex=(Lin+0.1*Fex)*0.04+[0,0.0003,0.00075][i]; r[i]=Math.pow(tex,1/2.4); }
  return out.setRGB(r[0],r[1],r[2]); },
 /* 毎コマ (光の計算の前): 太陽の向き・空の色。top/hor (sRGB) を物理の空の色に寄せる。dayA: 物理の空の濃さ (夜は 0) */
 frame(view,es,dtR,top,hor){
  if(!this.on||!this.sky) return;
  const s=view.sun.position.clone().sub(view.car.position).normalize();
  const dayA=Math.max(0,Math.min(1,(s.y+0.1)/0.14)); this.dayA=dayA; this.sunDir=s;
  const su=this.su; su.sunPosition.value.copy(s).multiplyScalar(450000); su.uAlpha.value=dayA;
  su.uSkyK.value=0.7-0.32*Math.max(0,Math.min(1,(s.y-0.15)/0.5));
  this.sky.position.copy(view.camera.position); this.clouds.position.copy(view.camera.position);
  // 空の色 (天頂・地平線を 8 方向の平均) で top/hor を置き換え (sRGB の目安: 出力 ≒ 計算値 × k^(1/2.2))
  if(dayA>0){ const k=Math.pow(su.uSkyK.value,1/2.2), c=new THREE.Color(), d=new THREE.Vector3(), H=new THREE.Color(0,0,0);
   this.skyRGB(d.set(0,1,0),s,c); const T=c.clone().multiplyScalar(k);
   for(let i=0;i<8;i++){ const a=i*Math.PI/4; this.skyRGB(d.set(Math.cos(a),0.04,Math.sin(a)).normalize(),s,c); H.r+=c.r/8; H.g+=c.g/8; H.b+=c.b/8; }
   H.multiplyScalar(k); const cl=c=>{ c.r=Math.min(1,c.r); c.g=Math.min(1,c.g); c.b=Math.min(1,c.b); return c; }; const m=dayA*0.85; top.lerp(cl(T),m); hor.lerp(cl(H),m); }
 },
 /* 雲の量の目安 (0〜1): ゲームの空の雲量 (天気・雨・嵐の前ぶれ) と、実際の天気の雲量 (使うとき) */
 coverRaw(view,es){
  const raw=view.skyDome? view.skyDome.material.uniforms.uCover.value : 0.22; let k=Math.min(1,Math.max(0,(raw-0.22)/0.5));
  if(typeof RealWx!=="undefined"&&RealWx.on&&RealWx.on()){ const now=performance.now(); if(now-this.ccT>1000){ this.ccT=now; const pr=profileAt(es.km); this.cc=RealWx.at("cc",pr.lat,pr.lon,es.dayOfYear,es.hour)||0; }
   k=Math.max(k,Math.min(0.85,Math.max(0,(this.cc-10)/90)*0.9)); }
  return k; },
 /* 毎コマ (雨の処理の後): 雲の量・雲の影・霧の色・雲の光 */
 post(view,es,dtR){
  if(!this.on||!this.sky) return;
  const k=this.coverRaw(view,es); this.kS= this.kS+(k-this.kS)*Math.min(1,dtR/4);
  const rI=typeof Rain!=="undefined"? (Rain.I||0) : 0; this.rainI=rI; this.cover=this.kS; this.ovc=Math.max(0,Math.min(1,(this.kS-0.5)/0.5));
  const su=this.su, cu=this.cu, s=this.sunDir||new THREE.Vector3(0,1,0);
  su.uOvc.value=this.ovc; su.uRain.value=rI; cu.uCover.value=this.kS; cu.uRain.value=rI; cu.uSun.value.copy(s);
  const lc=view.sunLight.color, I=Math.max(0.05,view.sunLight.intensity); cu.uSunCol.value.setRGB(lc.r*I,lc.g*I,lc.b*I);
  cu.uAmb.value.copy(view.hemiLight.color).multiplyScalar(view.hemiLight.intensity*0.9);
  // 霧の色: 厚い雲の下は灰色に、雨は暗く (地平線だけ明るい帯にならないよう、空・雲の地平線もこの色に寄せる)
  if(view.scene.fog){ const f=view.scene.fog.color, lm=f.r*0.3+f.g*0.59+f.b*0.11; f.lerp(new THREE.Color(lm*0.8,lm*0.84,lm*0.88),this.ovc*0.6).multiplyScalar(1-0.35*rI); su.uFog.value.copy(f); }
  if(view.farRidge){ const hz=view.farRidge.material.uniforms.uHaze; if(hz) hz.value.lerp(su.uFog.value.clone().convertLinearToSRGB(),Math.max(this.ovc,rI)); }   // 遠くの山並みのかすみも同じ色に
  // 雲は風で流れる (地面に固定した模様を、カメラの位置に合わせてずらす)
  const cam=view.camera.position; this.q.x+=dtR*4*0.0018; this.q.y+=dtR*1.5*0.0018;
  ATM_U.atmB.x=cam.x*0.0018+this.q.x; ATM_U.atmB.y=cam.z*0.0018+this.q.y;
  // 雲の影: 太陽が低いほど薄く (夕方は雲の下からも光が回る)、夜はなし。曇り・スコールの間は車の上を覆う
  const sy=Math.max(0.08,s.y), day=Math.max(0,Math.min(1,(s.y-0.03)/0.15));
  ATM_U.atmA.x=this.kS; ATM_U.atmA.y=0.9*day; ATM_U.atmA.z=1500; ATM_U.atmA.w= day>0&&this.kS>0.01? [0,2,3,4][this.lv()] : 0;
  let cx=s.x/sy, cz=s.z/sy; const cl=Math.hypot(cx,cz); if(cl>6){ cx*=6/cl; cz*=6/cl; } ATM_U.atmC.x=cx; ATM_U.atmC.y=cz;
  ATM_U.atmB.w= es.weather? (view.wxMix||0) : 0;
 },
 /* 太陽のまぶしさ (レンズのにじみ) を雲で弱める係数 */
 glareK(){ return this.on? 1-0.9*Math.max(this.ovc,ATM_U.atmB.w) : 1; },
};

/* ============ 水しぶき・砂ぼこり ============
 車ごとの粒 (Points)。粒の動きは時刻と乱数から決める (状態を持たない) ので、描くだけの重さ。
 自車は車輪の位置から、ほかの車は大きさから出す位置を決める。粒は車の後ろ (進む向きの逆) へ流れる */
const Spray={
 list:[], own:null, wet:0,
 N(){ const L=Atmos.lv(); return [220,500,900,1200][L]; },
 V:`attribute vec4 seed; uniform float uT; uniform float uV; uniform float uI; uniform float uPx; uniform float uDust; uniform float uBig; varying float vA; varying float vM;
 #include <fog_pars_vertex>
 void main(){ float life=(0.55+0.5*seed.y)*mix(1.0,2.6,uDust); float age=fract(uT/life+seed.x); float t=age*life;
  float k=clamp(uV/25.0,0.0,1.4); float sideS=sign(position.x+1e-3);
  float mist=step(mix(0.7,0.15,uDust),seed.w);
  vec3 vel=vec3(sideS*(0.2+0.7*seed.z)*k*uBig+(seed.w-0.5)*0.8*uBig, (0.4+1.1*seed.z)*k*(1.0-0.6*mist)*mix(1.0,0.5,uDust)*uBig, uV*(0.12+0.25*seed.y)*mix(1.0,0.6,uDust));
  vec3 p=position+vec3(sideS*0.06,-position.y*0.8,0.12)+vel*t+vec3(0.0,-4.9*t*t*(1.0-0.8*mist)*(1.0-0.9*uDust)+uDust*0.6*t,0.0);
  p.y=max(p.y,0.03);
  vec4 mvPosition=modelViewMatrix*vec4(p,1.0); gl_Position=projectionMatrix*mvPosition;
  float sz=mix(0.018+0.04*t,(0.3+1.2*t)*mix(1.0,1.8,uDust),mist)*uBig;
  gl_PointSize=sz*uPx/max(0.3,-mvPosition.z);
  vA=uI*max(k,uDust*0.4)*pow(1.0-age,1.3)*smoothstep(0.0,0.06,age)*mix(0.22,mix(0.025,0.05,uDust),mist); vM=mist;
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
   uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uT:{value:0},uV:{value:0},uI:{value:0},uCol:{value:new THREE.Color(0.6,0.62,0.65)},uPx:{value:500},uDust:{value:0},uBig:{value:big||1}}])});
  const p=new THREE.Points(g,m); p.frustumCulled=false; p.renderOrder=5; return p; },
 reset(){ for(const e of this.list) this.drop(e); this.list=[]; if(this.own){ this.drop(this.own); this.own=null; } },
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
  const wet=typeof Rain!=="undefined"? (Rain.wet||0) : 0, t=performance.now()/1000, px=innerHeight*0.5/Math.tan(view.camera.fov*Math.PI/360);
  const dry=wet<0.08, colW=this.col(view,false,es), colD=this.col(view,true,es);
  this.ensureOwn(view);
  { const u=this.own.pts.material.uniforms, v=Math.abs(es.v||0), off=!!es.offroad;
   u.uT.value=t; u.uV.value=v; u.uPx.value=px;
   if(!dry){ u.uDust.value=0; u.uI.value=Math.min(1,wet*1.2)*Math.min(1,v/6); u.uCol.value.copy(colW); }
   else { u.uDust.value=1; u.uI.value= off? Math.min(1,v/8)*0.9 : 0; u.uCol.value.copy(colD); } }
  // ほかの車: 近い順に 4 台まで (画質「低」はなし)
  const cand=[];
  if(Atmos.lv()>0){
   for(const r of view.roadTrains||[]) if(r.mesh&&r.mesh.parent) cand.push({obj:r.mesh,L:53,W:2.5});
   if(typeof Traffic!=="undefined") for(const c of Traffic.cars) if(c.mesh&&c.mesh.parent) cand.push({obj:c.mesh,L:c.L||4.8,W:c.W||1.9});
  }
  const cp=view.car.position; cand.forEach(c=>c.d=c.obj.position.distanceToSquared(cp)); cand.sort((a,b)=>a.d-b.d);
  const keep=new Set(cand.slice(0,4).filter(c=>c.d<350*350).map(c=>c.obj));
  for(let i=this.list.length-1;i>=0;i--){ const e=this.list[i]; if(!keep.has(e.obj)){ this.drop(e); this.list.splice(i,1); } }
  for(const c of cand) if(keep.has(c.obj)&&!this.list.some(e=>e.obj===c.obj)) this.attach(c.obj,c.L,c.W);
  this.near=null;
  for(const e of this.list){ const p=new THREE.Vector3(); e.obj.getWorldPosition(p);
   if(e.prev&&dtR>0){ const dx=p.x-e.prev.x, dz=p.z-e.prev.z, v=Math.hypot(dx,dz)/dtR; e.v=e.v+(Math.min(v,45)-e.v)*Math.min(1,dtR*4); if(v>0.5) e.h=Math.atan2(-dx,-dz); }
   e.prev=p.clone(); e.pts.position.copy(p); if(e.h!=null) e.pts.rotation.y=e.h;
   const u=e.pts.material.uniforms; u.uT.value=t; u.uV.value=e.v; u.uPx.value=px;
   if(!dry){ u.uDust.value=0; u.uI.value=Math.min(1,wet*1.2)*Math.min(1,e.v/6); u.uCol.value.copy(colW); }
   else { u.uDust.value=1; u.uI.value= e.L>15? Math.min(1,e.v/20)*0.35 : 0; u.uCol.value.copy(colD); }
   // 大型車の真後ろ (同じ向きで 10〜90 m 後ろ): 巻き上げで見えにくい
   if(e.L>15&&e.h!=null&&u.uI.value>0.05){ const bx=-Math.sin(e.h), bz=-Math.cos(e.h), rx=cp.x-p.x, rz=cp.z-p.z, back=-(rx*bx+rz*bz)-e.L/2, lat=Math.abs(rx*bz-rz*bx);
    if(back>0&&back<90&&lat<6){ const k=u.uI.value*(1-back/90)*(1-lat/6); if(!this.near||k>this.near.k) this.near={k,dust:dry}; } }
  }
  // 見えにくさ: 霧を近くに
  if(this.near&&view.scene.fog){ const f=view.scene.fog, k=Math.min(1,this.near.k*1.3); f.far=Math.min(f.far,f.far+(140-f.far)*k); f.near=Math.min(f.near,f.near+(5-f.near)*k);
   f.color.lerp(this.near.dust? colD.clone().multiplyScalar(1.4) : colW.clone().multiplyScalar(1.3),0.5*k); }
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
  const idx=new Uint32Array(N*6); for(let i=0;i<N;i++){ const a=i*4; idx.set([a,a+1,a+2,a+2,a+1,a+3],i*6); } g.setIndex(new THREE.BufferAttribute(idx,1)); g.setDrawRange(0,0);
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2,fog:true,
   uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{uT:{value:0},uWet:{value:0}}]),
   vertexShader:"attribute vec2 aT; uniform float uT; varying float vA;\n#include <fog_pars_vertex>\nvoid main(){ float age=uT-aT.x; vA=aT.y*(1.0-smoothstep(1.0,6.0,age)); vec4 mvPosition=modelViewMatrix*vec4(position,1.0); gl_Position=projectionMatrix*mvPosition;\n#include <fog_vertex>\n}",
   fragmentShader:"uniform float uWet; varying float vA;\n#include <fog_pars_fragment>\nvoid main(){ gl_FragColor=vec4(0.015,0.016,0.018,vA*0.42*uWet);\n#include <fog_fragment>\n}"});
  this.mesh=new THREE.Mesh(g,m); this.mesh.frustumCulled=false; this.mesh.renderOrder=1; scene.add(this.mesh); this.n=0; this.last=null; },
 clear(){ this.n=0; this.last=null; if(this.mesh) this.mesh.geometry.setDrawRange(0,0); },
 dispose(){ if(this.mesh){ if(this.scene) this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.dispose(); } this.mesh=null; this.scene=null; this.n=0; this.last=null; },
 /* 車の位置 (x, z)・向き h・路面の高さ y・車輪 {px, py} (Skid と同じ)。wet: 路面の濡れ (0〜1) */
 frame(scene,x,y,z,h,wheels,wet){
  if(!scene) return; this.init(scene);
  const t=performance.now()/1000-this.t0; this.mesh.material.uniforms.uT.value=t; this.mesh.material.uniforms.uWet.value=Math.min(1,wet*1.4);
  if(!wheels||wet<0.08){ this.last=null; return; }
  const sn=Math.sin(h), cs=Math.cos(h), last=this.last||(this.last=[]);
  wheels.forEach((w,i)=>{ const px=x+sn*w.px+cs*w.py, pz=z-cs*w.px+sn*w.py, L=last[i], d=L? Math.hypot(px-L.x,pz-L.z) : 0;
   if(L&&d>0.6&&d<6) { this.quad(L,{x:px,y,z:pz,t}); last[i]={x:px,y,z:pz,t}; }
   else if(!L||d>=6) last[i]={x:px,y,z:pz,t}; });
 },
 quad(a,b){
  const g=this.mesh.geometry, P=g.attributes.position.array, T=g.attributes.aT.array, i=this.n%this.MAX, o=i*12, c=i*8;
  const dx=b.x-a.x, dz=b.z-a.z, L=Math.hypot(dx,dz)||1, w=this.W, ux=-dz/L/2*w, uz=dx/L/2*w, y0=a.y+0.012, y1=b.y+0.012;
  P.set([a.x+ux,y0,a.z+uz, a.x-ux,y0,a.z-uz, b.x+ux,y1,b.z+uz, b.x-ux,y1,b.z-uz],o);
  T.set([a.t,1, a.t,1, b.t,1, b.t,1],c);
  this.n++; g.attributes.position.needsUpdate=true; g.attributes.aT.needsUpdate=true; g.setDrawRange(0,Math.min(this.n,this.MAX)*6); },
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
