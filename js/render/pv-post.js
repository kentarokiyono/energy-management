"use strict";
/* ============ 画質「PV」の仕上げ (post.js に重ねる) ============
 場面を 16 bit の色 + 深度 (MSAA 4 倍) で描き、深度から接地の陰 (SSAO) を作って掛ける → 被写界深度 → にじみ → 色の仕上げ。
 陰は 2 つの大きさ: 25 cm〜1 m (草の根元・タイヤ・車体の下・段差) と 3 m (木の下・茂みの中) */
const PVPost={
 VS:"varying vec2 vUv; void main(){ vUv=uv; gl_Position=vec4(position.xy,0.,1.); }",
 COM:`uniform sampler2D tDepth; uniform vec2 uProj; uniform vec2 uNF; uniform vec2 uRes; uniform vec2 uD; varying vec2 vUv;
  float zAt(vec2 uv){ float d=texture2D(tDepth,uv).r; return uNF.x*uNF.y/(uNF.y-d*(uNF.y-uNF.x)); }
  vec3 pAt(vec2 uv){ uv=(floor(uv*uD)+.5)/uD; float z=zAt(uv);   // 深度の点の真ん中の位置で求める (ずれると、斜めに見る地面が自分で陰を作り、解像度が低いほど暗くなる)
   return vec3((uv*2.-1.)*uProj*z,-z); }`,
 AO:`uniform float uN;
  void main(){ vec2 px=1./uRes; vec3 p=pAt(vUv); float z=-p.z; if(z>320.){ gl_FragColor=vec4(1.); return; }
   vec3 l=p-pAt(vUv-vec2(px.x,0.)), r=pAt(vUv+vec2(px.x,0.))-p, b=p-pAt(vUv-vec2(0.,px.y)), t=pAt(vUv+vec2(0.,px.y))-p;
   vec3 dx=abs(l.z)<abs(r.z)?l:r, dy=abs(b.z)<abs(t.z)?b:t, n=normalize(cross(dx,dy));
   float j=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))), oc=0., ob=0.;
   for(int k=0;k<2;k++){ float R=k==0?min(1.2,.35+z*.02):3.2, rp=clamp(R/(uProj.y*z)*.5*uRes.y,2.5,k==0?46.:110.), s=0.;
    for(int i=0;i<10;i++){ if(float(i)>=uN) break; float fi=(float(i)+j)/uN, a=(float(i)+j)*2.39996+float(k)*1.3; vec2 q=vUv+vec2(cos(a),sin(a))*(fi*fi*.85+.15*fi+.02)*rp*px; vec3 v=pAt(q)-p; float d2=dot(v,v);
     s+=max(0.,dot(n,v)*inversesqrt(d2+1e-5)-.12-.0006*z)*max(0.,1.-d2/(R*R)); }
    if(k==0) oc=s/uN; else ob=s/uN; }
   float f=1.-smoothstep(140.,320.,z); gl_FragColor=vec4(1.-min(1.,(oc*2.5)*f),1.-min(1.,ob*2.*f),0.,1.); }`,
 BLUR:`uniform sampler2D tAo; uniform vec2 uDir;
  void main(){ float z=zAt(vUv), w=1.; vec2 s=texture2D(tAo,vUv).rg; for(int i=-3;i<=3;i++){ if(i==0) continue; vec2 q=vUv+uDir*float(i); float k=exp(-abs(zAt(q)-z)*(18./(z+2.)))*(1.-abs(float(i))*.22); if(k<0.) k=0.; s+=texture2D(tAo,q).rg*k; w+=k; } gl_FragColor=vec4(s/w,0.,1.); }`,
 MIX:`uniform sampler2D tCol; uniform sampler2D tAo; uniform float uK;
  void main(){ vec4 c=texture2D(tCol,vUv); vec2 a=texture2D(tAo,vUv).rg; float l=dot(c.rgb,vec3(.2126,.7152,.0722)); vec3 k=mix(vec3(1.),pow(vec3(a.x),vec3(1.,1.08,1.16)),uK)*mix(1.,a.y,.75*uK); c.rgb*=mix(k,vec3(1.),smoothstep(.75,1.,l)*.6); gl_FragColor=vec4(max(c.rgb,0.),1.); }`,
 mk(fs,u){ return new THREE.ShaderPass({uniforms:Object.assign({tDepth:{value:null},uProj:{value:new THREE.Vector2()},uNF:{value:new THREE.Vector2()},uRes:{value:new THREE.Vector2()},uD:{value:new THREE.Vector2(1,1)}},u),vertexShader:this.VS,fragmentShader:this.COM+fs}); },
 pass(W,H){
  const HF={type:THREE.HalfFloatType,format:THREE.RGBAFormat}, S=new THREE.WebGLMultisampleRenderTarget(W,H,HF); S.samples=GFX.pvw().ms; S.depthTexture=new THREE.DepthTexture(W,H); S.depthTexture.type=THREE.UnsignedIntType; S.depthTexture.format=THREE.DepthFormat; S.depthTexture.minFilter=S.depthTexture.magFilter=THREE.NearestFilter;
  const h=()=>new THREE.WebGLRenderTarget(1,1,{depthBuffer:false,stencilBuffer:false}), A=h(), B=h(), ao=this.mk(this.AO,{uN:{value:GFX.pvw().ao}}), bl=this.mk(this.BLUR,{tAo:{value:null},uDir:{value:new THREE.Vector2()}}), mx=this.mk(this.MIX,{tCol:{value:null},tAo:{value:null},uK:{value:1}}); const self=this;
  const set=(p,w,hh)=>{ const u=p.uniforms, c=pass.camera, P=c.projectionMatrix.elements; u.tDepth.value=S.depthTexture; u.uProj.value.set(1/P[0],1/P[5]); u.uNF.value.set(c.near,c.far); u.uRes.value.set(w,hh); u.uD.value.set(Math.floor(S.width),Math.floor(S.height)); };
  const pass={enabled:true,needsSwap:false,scene:null,camera:null,S,
   setSize(w,hh){ w=Math.max(2,Math.floor(w)); hh=Math.max(2,Math.floor(hh)); S.setSize(w,hh); A.setSize(Math.ceil(w/2),Math.ceil(hh/2)); B.setSize(Math.ceil(w/2),Math.ceil(hh/2)); },
   render(r,write,read){ r.setRenderTarget(S); r.clear(); r.render(this.scene,this.camera); const w=A.width, hh=A.height; if(self.noAO||!GFX.pvw().ao){ mx.uniforms.uK.value=0; } else mx.uniforms.uK.value=self.K;
    set(ao,w,hh); ao.render(r,A,S); set(bl,w,hh); bl.uniforms.tAo.value=A.texture; bl.uniforms.uDir.value.set(1/w,0); bl.render(r,B,A); bl.uniforms.tAo.value=B.texture; bl.uniforms.uDir.value.set(0,1/hh); bl.render(r,A,B);
    set(mx,S.width,S.height); mx.uniforms.tCol.value=S.texture; mx.uniforms.tAo.value=A.texture; mx.render(r,read,S); },
   dispose(){ S.depthTexture.dispose(); S.dispose(); A.dispose(); B.dispose(); for(const p of [ao,bl,mx]) p.material.dispose(); } };
  return pass; },
 K:1, noAO:/[?&]noao\b/.test(location.search),
};
(function(){
 const b0=Post.build, r0=Post._render, d0=Post.dispose, dp0=Post.depth;
 const DOF={uniforms:THREE.UniformsUtils.clone(Post.DOF.uniforms),vertexShader:Post.DOF.vertexShader,fragmentShader:Post.DOF.fragmentShader.replace("unpackRGBAToDepth(texture2D(tDepth,uv))","texture2D(tDepth,uv).r")};
 Post.build=function(r){ this.pvOn=PV.on()&&!!THREE.WebGLMultisampleRenderTarget; this.pvL=GFX.pvLevel(); if(!this.pvOn) return b0.call(this,r);
  const w=innerWidth, h=innerHeight, pr=r.getPixelRatio()*(this.srK||1), W=Math.floor(w*pr), H=Math.floor(h*pr), c=new THREE.EffectComposer(r,new THREE.WebGLRenderTarget(W,H,{type:THREE.HalfFloatType,format:THREE.RGBAFormat,depthBuffer:false}));
  c.setPixelRatio(pr); this.rp=PVPost.pass(W,H); c.addPass(this.rp); this.rp.setSize(W,H);
  this.dofP=new THREE.ShaderPass(DOF); this.dofP.enabled=false; c.addPass(this.dofP); this.bloom=this.makeBloom(); c.addPass(this.bloom); this.bloom.setSize(W,H);
  this.fin=new THREE.ShaderPass(this.VIG); this.fin.uniforms.tBloom.value=this.bloom.output.texture; this.fin.uniforms.uPv.value=1; this.fin.needsSwap=false; c.addPass(this.fin); this.srP=typeof PVSR!=="undefined"?PVSR.pass():null; if(this.srP) c.addPass(this.srP); c.renderTarget1.texture.encoding=c.renderTarget2.texture.encoding=r.outputEncoding;   // 仕上げを描画先へ描くときも、画面と同じ色に変換する
  c.setSize(w,h); this.comp=c; this.renderer=r; this.w=w; this.h=h; this.pr=pr; };
 Post.dispose=function(){ if(this.comp&&this.pvOn&&this.rp&&this.rp.dispose) this.rp.dispose(); if(this.srP){ this.srP.dispose(); this.srP=null; } d0.call(this); };
 Post._render=function(r,s,c){ if(this.comp&&(this.pvOn!==PV.on()||this.pvOn&&this.pvL!==GFX.pvLevel())) this.dispose();
  const k=this.srK=typeof PVSR!=="undefined"&&PVSR.on()?PVSR.k:1, on=k<.995; if(this.comp&&this.srP){ this.srP.enabled=on; this.fin.needsSwap=on; this.fin.uniforms.uGr.value=on?0:.022; }   // 超解像: 仕上げまで小さく描き、最後に画面の大きさへ
  r0.call(this,r,s,c); };
 /* 深度は場面と一緒に描いたものを使う (描き直さない) */
 Post.depth=function(r,scene,cam,w,h){ if(!this.pvOn) return dp0.call(this,r,scene,cam,w,h);
  const u=this.dofP.uniforms, fl=1/Math.tan(cam.fov*Math.PI/360); u.tDepth.value=this.rp.S.depthTexture; u.uNear.value=cam.near; u.uFar.value=cam.far; u.uFocus.value=this.dof.focus; u.uK.value=0.18*fl*(this.dof.k||1); u.uRes.value.set(w,h); u.uMax.value=Math.max(3,h/120); };
})();
