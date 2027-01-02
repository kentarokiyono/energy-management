"use strict";
/* ============ 映り込みの環境 と ポストプロセス ============
 ・EnvLight: 空 (上・地平線の色)・地面の色・太陽から小さな空の球を作り、PMREM で環境マップにして scene.environment に入れる。
   時刻・天気・土地に合わせて作り直すので、夕方は夕焼けが、曇りは灰色の空が車体に映る。
   画質「高」は 1 秒ごと、「標準」は 4 秒ごと。「低」は作り直さない (起動時の簡易な環境のまま)
 ・Post: 画質「高」のときだけ EffectComposer で描く。
   描画 (MSAA) → ブルーム (明るいところだけ少しにじむ) → 周辺減光 + 画面用の色 (sRGB) への変換 */
const EnvLight={
 t:0, rt:null, es:null, pm:null, renderer:null,
 build(renderer){
  if(this.renderer===renderer&&this.es) return;
  this.renderer=renderer; this.pm=new THREE.PMREMGenerator(renderer);
  const es=new THREE.Scene();
  // 空の球: 頂点ごとに色を付ける (上の空・地平線・地面、太陽の方向は明るく暖かく)。
  // 太陽そのもの (強い点) は入れない: 直射光の照り返しは DirectionalLight が出す。強い点を入れると全体が白く飛ぶ
  const g=new THREE.SphereGeometry(10,48,24); g.setAttribute("color",new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count*3),3));
  this.sky=new THREE.Mesh(g,new THREE.MeshBasicMaterial({vertexColors:true,side:THREE.BackSide,depthWrite:false,toneMapped:false})); es.add(this.sky);
  this.es=es; this.t=0;
 },
 /* top/hor: 空の色 (sRGB), gnd: 地面の色 (sRGB), sunDir: 太陽の向き, sunI: 太陽の強さ (0〜1) */
 update(renderer,scene,top,hor,gnd,sunDir,sunI,sunCol){
  const k=GFX.key(); if(k==="low"||!scene||window._noDraw) return;
  if(/[?&]noenv\b/.test(location.search)){ scene.environment=null; return; }   // 切り分け用: 映り込みなし
  this.build(renderer);
  const now=performance.now(), iv= GFX.ultra()? 350 : k==="high"? 1000 : 4000;
  if(typeof Demo!=="undefined"&&Demo.on&&this.rt){ const fast=Demo.S&&Demo.S.ts&&Demo.ts(1,Engine.st)>1;   // デモ映像: カットの変わり目だけ (早回しの朝夕は 3 秒ごと)
   if(!Demo.envCut&&!(fast&&now-this.t>3000)) return; Demo.envCut=false; }
  else if(this.rt&&now-this.t<iv) return;
  this.t=now;
  const T=new THREE.Color().copy(top).convertSRGBToLinear(), Hc=new THREE.Color().copy(hor).convertSRGBToLinear(), G=new THREE.Color().copy(gnd).convertSRGBToLinear().multiplyScalar(0.6);
  const ok=sunDir&&Number.isFinite(sunDir.x+sunDir.y+sunDir.z)&&sunDir.lengthSq()>1e-8, I=Number.isFinite(sunI)? clamp(sunI,0,1) : 0;   // 長さ 0・壊れた値は使わない
  const d=ok? sunDir.clone().normalize() : new THREE.Vector3(0,1,0), S=new THREE.Color().copy(sunCol||new THREE.Color(1,1,1)).convertSRGBToLinear();
  const pos=this.sky.geometry.attributes.position, col=this.sky.geometry.attributes.color, c=new THREE.Color(), v=new THREE.Vector3(), AS=typeof Atmos!=="undefined"&&Atmos.on, AC=new THREE.Color();   // AS: 物理の空 (js/render/atmos.js)
  for(let i=0;i<pos.count;i++){ v.fromBufferAttribute(pos,i).normalize(); const y=v.y;
   if(y>0){ c.copy(Hc).lerp(T,Math.pow(Math.min(1,y),0.55)); if(AS&&Atmos.envSky(v,AC)) c.lerp(AC,Atmos.dayA); } else c.copy(Hc).lerp(G,Math.min(1,-y/0.12));
   const k=I*Math.pow(Math.max(0,v.dot(d)),6)*0.7; c.r=Math.min(1,c.r+S.r*k); c.g=Math.min(1,c.g+S.g*k); c.b=Math.min(1,c.b+S.b*k);
   col.setXYZ(i,c.r,c.g,c.b); }
  col.needsUpdate=true;
  // 物理の空と雲 (js/render/atmos.js) を使うときは、同じ空と雲を映り込みにも入れる (地面より下は上の色の球のまま)
  if(typeof Atmos!=="undefined"&&this.atmSu!==(Atmos.on? Atmos.su : null)){ for(const m of this.atm||[]){ this.es.remove(m); m.geometry.dispose(); m.material.dispose(); }
   this.atm=Atmos.envMeshes(); for(const m of this.atm) this.es.add(m); this.atmSu=Atmos.on? Atmos.su : null; }
  const rt=this.pm.fromScene(this.es,0.02);
  if(this.rt) this.rt.dispose(); this.rt=rt; scene.environment=rt.texture;
 },
 reset(){ this.t=0; if(this.rt){ this.rt.dispose(); this.rt=null; } },
};
const Post={
 comp:null, renderer:null, w:0, h:0, pr:0,
 blur:0, dof:null,
 /* 被写界深度 (リプレイの視点だけ): ピントを車に合わせ、手前と奥をぼかす。望遠ほど強く。
   深度は別に描く (縮小した画面に、物の距離だけを描く)。ぼかしは周りを円く拾い、自分よりピントが合っている点の色は混ぜない (車のふちがにじまない) */
 DOF:{uniforms:{tDiffuse:{value:null},tDepth:{value:null},uNear:{value:0.1},uFar:{value:3000},uFocus:{value:20},uK:{value:1},uRes:{value:new THREE.Vector2(1,1)},uMax:{value:9}},
  vertexShader:"varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader:`#include <packing>
   uniform sampler2D tDiffuse; uniform sampler2D tDepth; uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uK; uniform vec2 uRes; uniform float uMax; varying vec2 vUv;
   float dist(vec2 uv){ float d=unpackRGBAToDepth(texture2D(tDepth,uv)); return d>0.9999? uFar : -perspectiveDepthToViewZ(d,uNear,uFar); }
   float coc(float z){ return clamp(abs(1.0-uFocus/max(z,0.01))*uK,0.0,1.0)*uMax; }
   void main(){ float c0=coc(dist(vUv)); vec4 col=texture2D(tDiffuse,vUv); if(c0<0.4){ gl_FragColor=col; return; }
    vec3 s=col.rgb; float w=1.0; const float GA=2.39996;
    for(int i=1;i<18;i++){ float fi=float(i), r=sqrt(fi/17.0)*c0, a=fi*GA; vec2 uv=vUv+vec2(cos(a),sin(a))*r/uRes;
     float ci=coc(dist(uv)); float k=smoothstep(r-1.5,r+0.5,ci+0.5); s+=texture2D(tDiffuse,uv).rgb*k; w+=k; }
    gl_FragColor=vec4(s/w,col.a); }`},
 /* 仕上げ: 周辺減光 + 画面用の色への変換。最高画質ではさらに、速度のぶれ (画面の中心から外へ流れる)・レンズの色のにじみ・フィルムの粒・色の締まり */
 VIG:{uniforms:{tDiffuse:{value:null},tBloom:{value:null},uBloom:{value:0.14},uVig:{value:0.32},uBlur:{value:0},uFx:{value:0},uTime:{value:0},uSun:{value:new THREE.Vector2(-9,-9)},uSunK:{value:0},uAsp:{value:1.78},uSunC:{value:new THREE.Vector3(1,0.9,0.75)},uRay:{value:0},uGrade:{value:0},uPv:{value:0},uGr:{value:0.022}},
  vertexShader:"varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0); }",
  fragmentShader:`uniform sampler2D tDiffuse; uniform sampler2D tBloom; uniform float uBloom; uniform float uVig; uniform float uBlur; uniform float uFx; uniform float uTime; varying vec2 vUv;
   uniform vec2 uSun; uniform float uSunK; uniform float uAsp; uniform vec3 uSunC; uniform float uRay; uniform float uGrade; uniform float uPv; uniform float uGr;
   float h21(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
   float bri(vec2 uv){ if(uv.x<0.0||uv.x>1.0||uv.y<0.0||uv.y>1.0) return 0.0; vec3 c=texture2D(tDiffuse,uv).rgb; return smoothstep(0.86,0.97,max(c.r,max(c.g,c.b))); }
   /* 太陽が見えている割合 (太陽のまわりを調べる: 木・車・雲に隠れると減る) */
   float sunVis(){ float v=0.0; for(int i=0;i<12;i++){ float a=float(i)*0.5236; v+=bri(uSun+vec2(cos(a)/uAsp,sin(a))*0.006*(1.0+float(i-i/2*2))); } return v/12.0; }
   void main(){ vec2 c0=vec2(0.5,0.54), d=vUv-c0; float r=length(d*vec2(1.25,1.0));
    vec3 col;
    // 路肩の光の流れ。中央の車体・計器と空は除外し、外側だけ多点合成。
    float verge=smoothstep(.17,.48,abs(d.x))*(1.-smoothstep(.42,.61,vUv.y));
    if(uBlur*verge>0.001){ float a=uBlur*.095*verge; float j=h21(vUv*917.0+uTime)-0.5; vec3 s=vec3(0.0);
     for(int i=0;i<6;i++){ float t=(float(i)+.5+j)/6.; s+=texture2D(tDiffuse,vUv-d*a*t).rgb; } col=s/6.; }
    else col=texture2D(tDiffuse,vUv).rgb;
    if(uFx>0.5){ float ca=0.0016*smoothstep(0.2,0.9,r), ck=0.6*(1.0-smoothstep(0.0,0.04,uBlur*verge));   /* 流れている所では色のにじみを足さない (赤と青だけ流れず、ふちが緑と紫になる) */
     col.r=mix(col.r,texture2D(tDiffuse,vUv+d*ca).r,ck); col.b=mix(col.b,texture2D(tDiffuse,vUv-d*ca).b,ck); }
    if(uSunK>0.001){ float k=uSunK*sunVis();   /* 逆光: 太陽のまわりのにじみ・光の筋 (6 本)・レンズの中の反射 (画面の中心をはさんだ反対側に並ぶ輪) */
     if(k>0.001){ vec2 dv=vUv-uSun; dv.x*=uAsp; float rr=length(dv), an=atan(dv.y,dv.x);
      col+=uSunC*k*(0.22*exp(-rr*6.0)+0.10*exp(-rr*1.8));
      float st=pow(abs(cos(an*3.0+0.3)),60.0)+0.5*pow(abs(cos(an*3.0+1.35)),90.0); col+=uSunC*k*st*0.5*exp(-rr*4.5);
      vec2 ax=vec2(0.5)-uSun;
      /* レンズフレア: 絞りの形 (六角形) の光の像が、太陽から画面の中心を通る線の上に並ぶ。縁は色が分かれる */
      for(int i=0;i<7;i++){ float fi=float(i), t= i==0? 0.55 : i==1? 0.8 : i==2? 1.15 : i==3? 1.45 : i==4? 1.75 : i==5? 2.1 : 2.6;
       float sz= i==0? 0.02 : i==1? 0.045 : i==2? 0.03 : i==3? 0.075 : i==4? 0.025 : i==5? 0.11 : 0.05;
       vec2 gd=vUv-(uSun+ax*t); gd.x*=uAsp; gd=mat2(0.966,-0.259,0.259,0.966)*gd;
       vec2 q=abs(gd); float hx=max(q.x*0.866+q.y*0.5,q.y);   /* 六角形までの距離 */
       float body=smoothstep(sz,sz*0.82,hx), rim=smoothstep(sz*0.75,sz*0.95,hx)*body;
       vec3 gc= i==1? vec3(0.45,0.85,0.6) : i==3? vec3(0.55,0.5,1.0) : i==5? vec3(0.4,0.65,1.0) : i==2? vec3(1.0,0.55,0.3) : vec3(1.0,0.8,0.5);
       float a= i==5? 0.12 : i==3? 0.16 : 0.24;
       col+=gc*k*a*(body*0.55+rim*0.9);
       col.r+=k*a*0.5*smoothstep(sz*1.06,sz*0.98,hx)*(1.0-body); col.b+=k*a*0.5*(smoothstep(sz*0.88,sz*0.8,hx)-smoothstep(sz*0.8,sz*0.7,hx)); }
      { vec2 hd=vUv-(uSun+ax*1.0); hd.x*=uAsp; float hr=length(hd), R0=0.32;   /* 大きな光の輪 (虹色) */
        float ring=exp(-pow((hr-R0)/0.012,2.0)); col+=k*0.05*ring*vec3(0.6+0.4*sin(hr*60.0),0.6+0.4*sin(hr*60.0+2.1),0.6+0.4*sin(hr*60.0+4.2)); }
      { vec2 g=vUv*vec2(uAsp,1.0)*7.0, c=floor(g), f=fract(g)-0.5; float h=h21(c), dd=length(f-vec2(h-0.5,fract(h*13.7)-0.5)*0.6);   /* レンズの汚れ (太陽の近くで光る) */
        float dirt=smoothstep(0.18+0.15*fract(h*7.3),0.0,dd)*step(0.55,h); col+=uSunC*k*0.06*dirt*exp(-rr*2.2); }
      col+=uSunC*k*0.06*exp(-abs(dv.y)*60.0)*exp(-abs(dv.x)*2.5); } }
    if(uRay>0.001){ vec2 dir=uSun-vUv; float j=h21(vUv*531.0+uTime), sh=0.0;   /* 光の筋 (夕方など低い太陽が木の間から差す): 明るい所を太陽の方へたどって足す */
     for(int i=0;i<16;i++){ float t=(float(i)+j)/16.0; sh+=bri(vUv+dir*t*0.85)*(1.0-t*0.5); }
     col+=uSunC*uRay*sh/16.0*0.35*smoothstep(1.3,0.0,length(dir*vec2(uAsp,1.0))); }
    col+=texture2D(tBloom,vUv).rgb*uBloom*(1.0-clamp(col,0.0,1.0));
    vec2 p=vUv-0.5; float v=1.0-uVig*smoothstep(0.25,0.85,length(p*vec2(1.25,1.0)));
    vec4 o=linearToOutputTexel(vec4(clamp(col*v,0.0,1.0),1.0));   // 1 を超えたまま下の色の計算に入ると、太陽の中心が黒くひっくり返る
    if(uFx>0.5){ float l=dot(o.rgb,vec3(0.299,0.587,0.114)); o.rgb=mix(vec3(l),o.rgb,1.08); o.rgb=mix(o.rgb,o.rgb*o.rgb*(3.0-2.0*o.rgb),0.22);   /* 少し鮮やかに・明暗を締める */
     o.rgb+=(h21(vUv*vec2(1387.0,911.0)+fract(uTime)*7.0)-0.5)*uGr; }
    if(uGrade>0.001){ vec3 g=o.rgb; float l=dot(g,vec3(0.2126,0.7152,0.0722));   /* デモ映像の色: 暗部は青緑、明部は暖色 (映画の色)。中間の明暗を締め、彩度を少し上げる */
     g+=uGrade*(vec3(-0.035,0.006,0.03)*(1.0-smoothstep(0.0,0.55,l))+vec3(0.035,0.012,-0.03)*smoothstep(0.45,1.0,l));
     g=mix(g,g*g*(3.0-2.0*g),0.28*uGrade); float l2=dot(g,vec3(0.2126,0.7152,0.0722)); g=mix(vec3(l2),g,1.0+0.1*uGrade);
     o.rgb=g; }
    if(uPv>0.5){ vec3 g=o.rgb; float l=dot(g,vec3(0.2126,0.7152,0.0722));   /* 画質「PV」: 映像の色。暗部を締め、日なたは暖かく、空は少し深く */
     g=mix(g,g*g*(3.0-2.0*g),0.42); g=max(vec3(0.0),(g-0.012)*1.012); g*=mix(vec3(0.95,0.985,1.05),vec3(1.045,1.0,0.945),smoothstep(0.08,0.62,l));
     float sk=smoothstep(0.02,0.25,g.b-g.r); g*=vec3(1.0,0.93,0.95)*(1.0-0.06*sk)*sk+vec3(1.0-sk); float l2=dot(g,vec3(0.2126,0.7152,0.0722)); g=mix(vec3(l2),g,1.08); o.rgb=g; }
    gl_FragColor=vec4(clamp(o.rgb,0.0,1.0),1.0); }`},
 /* 画面は RGBA8 なので 1 を超える輝度は残らない。白に近い光と色の濃い灯火を
    1/4 幅・1/4 高さで抽出し、にじみだけを仕上げで加える。深度・MSAA は不要。 */
 makeBloom(){
  const rt=()=>new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false});
  const bright=rt(), soft=rt();
  const pass=body=>new THREE.ShaderPass({
   uniforms:{tDiffuse:{value:null},stepUV:{value:new THREE.Vector2()}},
   vertexShader:this.VIG.vertexShader,
   fragmentShader:`uniform sampler2D tDiffuse; uniform vec2 stepUV; varying vec2 vUv;
    vec3 sampleAt(float x,float y){ return texture2D(tDiffuse,vUv+stepUV*vec2(x,y)).rgb; }
    ${body}`
  });
  // 2×2 の線形補間を 4 点。小さな反射が移動しても発光量が飛ばないよう、平均の前に抽出。
  const extract=pass(`
   vec3 light(vec3 c){
    float peak=max(c.r,max(c.g,c.b)), l=dot(c,vec3(0.2126,0.7152,0.0722));
    return c*smoothstep(0.74,0.98,0.75*peak+0.25*l);
   }
   void main(){
    vec3 s=light(sampleAt(-1.,-1.))+light(sampleAt(1.,-1.))+light(sampleAt(-1.,1.))+light(sampleAt(1.,1.));
    gl_FragColor=vec4(s*0.25,1.);
   }`);
  // 線形補間で 5×5 の二項フィルタ [1 4 6 4 1] を 9 点で求める。
  const spread=pass(`
   vec3 row(float y){ return (sampleAt(-1.2,y)+sampleAt(1.2,y))*5.+sampleAt(0.,y)*6.; }
   void main(){ gl_FragColor=vec4(((row(-1.2)+row(1.2))*5.+row(0.)*6.)/256.,1.); }`);
  return {
   enabled:true, needsSwap:false, output:soft,
   setSize(w,h){
    const x=Math.max(1,Math.ceil(w/4)), y=Math.max(1,Math.ceil(h/4));
    bright.setSize(x,y); soft.setSize(x,y);
    extract.uniforms.stepUV.value.set(1/Math.max(1,w),1/Math.max(1,h));
    spread.uniforms.stepUV.value.set(1/x,1/y);
   },
   render(r,write,read){ extract.render(r,bright,read); spread.render(r,soft,bright); },
   dispose(){ bright.dispose(); soft.dispose(); extract.material.dispose(); spread.material.dispose(); }
  };
 },
 want(){ return GFX.key()==="high"&&!/[?&]nopost\b/.test(location.search)&&typeof THREE.EffectComposer==="function"&&typeof THREE.ShaderPass==="function"; },
 build(r){
  const w=innerWidth, h=innerHeight, pr=r.getPixelRatio();
  let rt; const W=Math.floor(w*pr), H=Math.floor(h*pr);
  if(r.capabilities.isWebGL2&&THREE.WebGLMultisampleRenderTarget){ rt=new THREE.WebGLMultisampleRenderTarget(W,H,{format:THREE.RGBAFormat}); rt.samples=4; }
  else rt=new THREE.WebGLRenderTarget(W,H,{format:THREE.RGBAFormat});
  const c=new THREE.EffectComposer(r,rt);
  this.rp=new THREE.RenderPass(new THREE.Scene(),new THREE.PerspectiveCamera()); c.addPass(this.rp);
  this.dofP=new THREE.ShaderPass(this.DOF); this.dofP.enabled=false; c.addPass(this.dofP);
  this.bloom=this.makeBloom(); c.addPass(this.bloom);
  this.fin=new THREE.ShaderPass(this.VIG); this.fin.uniforms.tBloom.value=this.bloom.output.texture; this.fin.needsSwap=false; c.addPass(this.fin);   // 最後は画面へ描くので入れ替え不要: 2 枚目の描画先は被写界深度のときだけ使う
  this.comp=c; this.renderer=r; this.w=w; this.h=h; this.pr=pr;
 },
 /* 太陽の画面上の位置と、逆光の強さ (低い太陽ほど強く橙。曇り・かすみで弱く) */
 sunUni(u,cam,w,h){ u.uSunK.value=0; u.uRay.value=0; u.uAsp.value=w/Math.max(1,h);
  const V=typeof View!=="undefined"? View : null; if(!V||!V.sun) return;   // 太陽の球は描かない (空が描く)。位置だけ使う
  const p=(this._sp||(this._sp=new THREE.Vector3())).copy(V.sun.position), f=new THREE.Vector3(); cam.getWorldDirection(f);
  const to=p.clone().sub(cam.position).normalize(), fr=to.dot(f); if(fr<0.2) return;
  const alt=Math.asin(Math.max(-1,Math.min(1,to.y))); if(alt<-0.02) return;
  p.project(cam); const sx=p.x*0.5+0.5, sy=p.y*0.5+0.5; u.uSun.value.set(sx,sy);
  const off=Math.max(0,Math.max(Math.abs(p.x),Math.abs(p.y))-1), atm=typeof Atmos!=="undefined"&&Atmos.glareK? Atmos.glareK() : 1;
  const low=Math.max(0,1-alt/0.6), K=Math.max(0,1-off*4)*atm;
  u.uSunK.value=K*(0.55+0.45*low); u.uRay.value=K*Math.pow(low,1.5)*(GFX.ultra()?1:0.6);
  u.uSunC.value.set(1.0,0.86-0.18*low,0.68-0.35*low); },
 /* 深度を縮小した画面に描く (被写界深度のとき) */
 depth(r,scene,cam,w,h){ const W=Math.max(2,Math.floor(w*0.5)), H=Math.max(2,Math.floor(h*0.5));
  if(!this.dRT||this.dRT.width!==W||this.dRT.height!==H){ if(this.dRT) this.dRT.dispose(); this.dRT=new THREE.WebGLRenderTarget(W,H,{minFilter:THREE.NearestFilter,magFilter:THREE.NearestFilter}); }
  if(!this.dMat) this.dMat=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking});
  const ov=scene.overrideMaterial, bg=scene.background, fog=scene.fog, cc=r.getClearColor(new THREE.Color()), ca=r.getClearAlpha(), rt=r.getRenderTarget(), sm=r.shadowMap.autoUpdate;
  scene.overrideMaterial=this.dMat; scene.background=null; scene.fog=null; r.shadowMap.autoUpdate=false; r.setClearColor(0xffffff,1); r.setRenderTarget(this.dRT); r.clear(); r.render(scene,cam);
  r.setRenderTarget(rt); r.setClearColor(cc,ca); scene.overrideMaterial=ov; scene.background=bg; scene.fog=fog; r.shadowMap.autoUpdate=sm;
  const u=this.dofP.uniforms, fl=1/Math.tan(cam.fov*Math.PI/360);
  u.tDepth.value=this.dRT.texture; u.uNear.value=cam.near; u.uFar.value=cam.far; u.uFocus.value=this.dof.focus; u.uK.value=0.18*fl*(this.dof.k||1); u.uRes.value.set(w,h); u.uMax.value=Math.max(3,h/120); },
 dispose(){ if(!this.comp) return; this.comp.renderTarget1.dispose(); this.comp.renderTarget2.dispose(); this.bloom.dispose(); this.fin.material.dispose(); this.dofP.material.dispose(); this.comp=null; },
 /* 描画: 高 = ポストプロセス、それ以外 = そのまま */
 render(r,scene,cam){ DynRes.pre(r); try{ this._render(r,scene,cam); } finally{ DynRes.post(); } },   // 解像度の自動調整 (quality.js)
 /* ポストプロセスで描く画質では、ふちの滑らかさ (MSAA) は下の描画先が受け持つので、canvas 自身には付けない (1080p で約 60 MB)。走行の途中で「標準」「低」へ替えたときは、canvas と同じ色・同じ滑らかさの描画先に描いて写す */
 plain(r,scene,cam){ const pr=r.getPixelRatio(), W=Math.floor(innerWidth*pr), H=Math.floor(innerHeight*pr); if(!THREE.WebGLMultisampleRenderTarget||!THREE.ShaderPass||!THREE.CopyShader){ r.render(scene,cam); return; }
  if(this.comp) this.dispose(); if(!this.pRT||this.pRT.width!==W||this.pRT.height!==H){ if(this.pRT) this.pRT.dispose(); this.pRT=new THREE.WebGLMultisampleRenderTarget(W,H,{format:THREE.RGBAFormat}); this.pRT.samples=4; this.pRT.texture.encoding=r.outputEncoding; }
  if(!this.pQ){ this.pQ=new THREE.ShaderPass(THREE.CopyShader); this.pQ.renderToScreen=true; } r.setRenderTarget(this.pRT); r.render(scene,cam); r.setRenderTarget(null); this.pQ.render(r,null,this.pRT); },
 _render(r,scene,cam){
  if(!this.want()){ if(typeof View!=="undefined"&&r===View.renderer&&View.aa===false) this.plain(r,scene,cam); else r.render(scene,cam); return; }
  if(this.pRT){ this.pRT.dispose(); this.pRT=null; }
  if(!this.comp||this.renderer!==r){ this.dispose(); this.build(r); }
  const w=innerWidth, h=innerHeight, pr=r.getPixelRatio()*(this.srK||1);   // srK: 画質「PV」の超解像 (js/render/pv-sr.js) で小さく描く倍率
  if(w!==this.w||h!==this.h||pr!==this.pr){ this.comp.setPixelRatio(pr); this.comp.setSize(w,h); this.w=w; this.h=h; this.pr=pr; }
  this.rp.scene=scene; this.rp.camera=cam;
  { const on=!!(this.dof&&this.dof.focus>0); this.dofP.enabled=on; this._df=(this._df||0)+1; if(on&&(this._df%2===0||!this.dRT)) this.depth(r,scene,cam,w,h); }   /* 深度は 2 コマに 1 回 */
  { const U=GFX.ultra(), u=this.fin.uniforms; u.uBlur.value=(U?1:GFX.key()==="high"?.54:0)*(this.blur||0); const DM=typeof Demo!=="undefined"&&Demo.on; u.uFx.value= U&&!DM?1:0; u.uGrade.value= DM? 1 : 0; u.uTime.value=(performance.now()/1000)%100; u.uBloom.value= U?0.18:0.14; this.sunUni(u,cam,w,h); }
  this.comp.render();
 },
};
