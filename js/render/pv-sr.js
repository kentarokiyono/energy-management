"use strict";
/* ============ 画質「PV」の超解像 (小さく描いて、輪郭を補正しながら画面の大きさへ戻す) ============
 場面・陰・にじみ・色の仕上げを、画面より小さい描画先で済ませる (縦横 0.77 倍で画素は 4 割減)。
 その絵を、輪郭の向きを見て引き伸ばし (1)、細部を立てて (2) 画面に出す。文字や計器の HTML はもとの細かさのまま。
 (1) と (2) の計算は AMD FidelityFX Super Resolution 1.0 (EASU / RCAS) の方法を GLSL で書いたもの (MIT: assets/licenses/fsr1-LICENSE.md)。
 倍率は「描く細かさ」(P.srQ) で選ぶ。自動は GPU の時間を測って変える (quality.js の DynRes)。?nosr で前の方法 (そのまま引き伸ばす) */
const PVSR={
 k:1,   // 今の倍率 (1 = 画面と同じ)
 off:/[?&]nosr\b/.test(location.search),
 on(){ return !this.off&&GFX.pv()&&!!THREE.WebGLMultisampleRenderTarget&&!(typeof VR!=="undefined"&&VR.on()); },
 /* 選んだ倍率。自動のときは null */
 fix(){ const q=/[?&]sr=([\d.]+)/.exec(location.search), v=q?+q[1]:parseFloat(P.srQ); return v>0? Math.min(1,Math.max(.4,v)) : null; },
 /* 自動の始めの倍率: 内蔵 GPU は小さめから (重くなってから下げると、走り始めがつかえる) */
 start(){ return [1,.85,.7,.6][GFX.pvLevel()]; },
 VS:"varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }",
 EASU:`uniform sampler2D tDiffuse; uniform vec2 uIn; uniform vec2 uOut; varying vec2 vUv;
  void tap(inout vec3 aC,inout float aW,vec2 o,vec2 dir,vec2 len,float lob,float clp,vec3 c){ vec2 v=vec2(dot(o,dir),dot(o,vec2(-dir.y,dir.x)))*len; float d2=min(dot(v,v),clp), b=.4*d2-1., a=lob*d2-1.; b*=b; a*=a; b=1.5625*b-.5625; float w=b*a; aC+=c*w; aW+=w; }
  void edge(inout vec2 dir,inout float len,float w,float A,float B,float C,float D,float E){ float x=D-B, y=E-A; dir+=vec2(x,y)*w;
   float lx=clamp(abs(x)/max(max(abs(D-C),abs(C-B)),1e-5),0.,1.), ly=clamp(abs(y)/max(max(abs(E-C),abs(C-A)),1e-5),0.,1.); len+=(lx*lx+ly*ly)*w; }
  float L(vec3 c){ return c.b*.5+(c.r*.5+c.g); }
  void main(){ vec2 pp=vUv*uIn-.5, fp=floor(pp); pp-=fp; vec2 px=1./uIn, p0=(fp+.5)*px;
  #define T(x,y) texture2D(tDiffuse,p0+vec2(x,y)*px).rgb
   vec3 b=T(0.,-1.), c=T(1.,-1.), e=T(-1.,0.), f=T(0.,0.), g=T(1.,0.), h=T(2.,0.), i=T(-1.,1.), j=T(0.,1.), k=T(1.,1.), l=T(2.,1.), n=T(0.,2.), o=T(1.,2.);
   float bL=L(b), cL=L(c), eL=L(e), fL=L(f), gL=L(g), hL=L(h), iL=L(i), jL=L(j), kL=L(k), lL=L(l), nL=L(n), oL=L(o);
   vec2 dir=vec2(0.); float len=0.;
   edge(dir,len,(1.-pp.x)*(1.-pp.y),bL,eL,fL,gL,jL); edge(dir,len,pp.x*(1.-pp.y),cL,fL,gL,hL,kL); edge(dir,len,(1.-pp.x)*pp.y,fL,iL,jL,kL,nL); edge(dir,len,pp.x*pp.y,gL,jL,kL,lL,oL);
   float r2=dot(dir,dir); dir= r2<1./32768.? vec2(1.,0.) : dir*inversesqrt(r2); len*=.5; len*=len;
   float st=1./max(abs(dir.x),abs(dir.y)); vec2 len2=vec2(1.+(st-1.)*len,1.-.5*len); float lob=.5-.29*len, clp=1./lob;
   vec3 mn=min(min(f,g),min(j,k)), mx=max(max(f,g),max(j,k)), aC=vec3(0.); float aW=0.;
   tap(aC,aW,vec2(0.,-1.)-pp,dir,len2,lob,clp,b); tap(aC,aW,vec2(1.,-1.)-pp,dir,len2,lob,clp,c); tap(aC,aW,vec2(-1.,1.)-pp,dir,len2,lob,clp,i); tap(aC,aW,vec2(0.,1.)-pp,dir,len2,lob,clp,j);
   tap(aC,aW,-pp,dir,len2,lob,clp,f); tap(aC,aW,vec2(-1.,0.)-pp,dir,len2,lob,clp,e); tap(aC,aW,vec2(1.,1.)-pp,dir,len2,lob,clp,k); tap(aC,aW,vec2(2.,1.)-pp,dir,len2,lob,clp,l);
   tap(aC,aW,vec2(2.,0.)-pp,dir,len2,lob,clp,h); tap(aC,aW,vec2(1.,0.)-pp,dir,len2,lob,clp,g); tap(aC,aW,vec2(1.,2.)-pp,dir,len2,lob,clp,o); tap(aC,aW,vec2(0.,2.)-pp,dir,len2,lob,clp,n);
   gl_FragColor=vec4(clamp(aC/aW,mn,mx),1.); }`,
 RCAS:`uniform sampler2D tDiffuse; uniform vec2 uOut; uniform float uSharp; uniform float uGrain; uniform float uTime; varying vec2 vUv;
  float h21(vec2 p){ return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453); }
  void main(){ vec2 px=1./uOut; vec3 b=texture2D(tDiffuse,vUv-vec2(0.,px.y)).rgb, d=texture2D(tDiffuse,vUv-vec2(px.x,0.)).rgb, e=texture2D(tDiffuse,vUv).rgb, f=texture2D(tDiffuse,vUv+vec2(px.x,0.)).rgb, h=texture2D(tDiffuse,vUv+vec2(0.,px.y)).rgb;
   const vec3 W=vec3(.5,1.,.5); float bL=dot(b,W), dL=dot(d,W), eL=dot(e,W), fL=dot(f,W), hL=dot(h,W), lo=min(min(min(bL,dL),min(fL,hL)),eL), hi=max(max(max(bL,dL),max(fL,hL)),eL), nz=1.-.5*clamp(abs(.25*(bL+dL+fL+hL)-eL)/max(hi-lo,1e-5),0.,1.);
   vec3 mn=min(min(b,d),min(f,h)), mx=max(max(b,d),max(f,h)), a=min(mn,e)/max(4.*mx,1e-5), z=(1.-max(mx,e))/min(4.*mn-4.,-1e-5), q=max(-a,z); float lobe=max(-.1875,min(max(q.r,max(q.g,q.b)),0.))*uSharp*nz;
   vec3 o=(lobe*(b+d+f+h)+e)/(4.*lobe+1.); o+=(h21(vUv*vec2(1387.,911.)+fract(uTime)*7.)-.5)*uGrain; gl_FragColor=vec4(clamp(o,0.,1.),1.); }`,
 /* 合成の最後に置く描画。小さく描いているときだけ働く */
 pass(){
  const mk=(fs,u)=>new THREE.ShaderPass({uniforms:Object.assign({tDiffuse:{value:null},uIn:{value:new THREE.Vector2(1,1)},uOut:{value:new THREE.Vector2(1,1)}},u),vertexShader:this.VS,fragmentShader:fs});
  const up=mk(this.EASU,{}), sh=mk(this.RCAS,{uSharp:{value:.82},uGrain:{value:.022},uTime:{value:0}}), U=new THREE.WebGLRenderTarget(2,2,{depthBuffer:false,stencilBuffer:false}); sh.renderToScreen=true;
  return {enabled:false,needsSwap:false,renderToScreen:false,U,up,sh,setSize(){},
   render(r,write,read){ const c=r.domElement, w=c.width, h=c.height; if(U.width!==w||U.height!==h) U.setSize(w,h); up.uniforms.uIn.value.set(Math.floor(read.width),Math.floor(read.height)); up.uniforms.uOut.value.set(w,h); up.render(r,U,read);
    sh.uniforms.uOut.value.set(w,h); sh.uniforms.uTime.value=(performance.now()/1000)%100; sh.render(r,null,U); },
   dispose(){ U.dispose(); up.material.dispose(); sh.material.dispose(); } }; },
};
/* 小さく描くときは、色の絵 (葉・草・壁・看板・舗装) を画面の細かさに合わせて少しくわしい大きさで読む。そのままだと、縮めた分だけ絵がぼけて見える (FSR の手引きの mip bias)。
   シェーダーを作るときに texture2D の読み方だけを差し替える。影・映り込み・凹凸と、何枚も重ねて読む地面には掛けない (見た目が変わらず重くなるだけ) */
{ const W=typeof WebGL2RenderingContext!=="undefined"&&WebGL2RenderingContext.prototype, F=W&&W.shaderSource, H="precision highp float;", C=/\btexture2D(\(\s*(?:map|uRc|uImpC)\b)/g;
 if(F) W.shaderSource=function(sh,src){ if(!PVSR.off&&!/[?&]nobias\b/.test(location.search)&&typeof P!=="undefined"&&PVSR.on()&&src.includes("gl_FragColor")&&src.includes(H)){ const b=+(/[?&]mb=(-?[\d.]+)/.exec(location.search)||[])[1]||[0,-.25,-.5,-.6][GFX.pvLevel()], t=b?src.replace(C,"pvTx$1"):src;
   if(t!==src) src=t.replace(H,H+"\nvec4 pvTx(sampler2D s,vec2 u){ return texture(s,u,"+b.toFixed(2)+"); }\nvec4 pvTx(sampler2D s,vec2 u,float b){ return texture(s,u,b"+b.toFixed(2)+"); }\n"); } return F.call(this,sh,src); }; }
