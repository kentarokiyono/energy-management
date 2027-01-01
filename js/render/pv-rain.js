"use strict";
/* ============ 画質「PV」の雨 (rain.js に重ねる) ============
 雨筋を 1 ピクセルの線でなく、太さ 1〜2 mm の帯にする (遠くは 1 ピクセルより細くならない分だけ薄く)。手前 19 m までと、奥 45 m までの 2 層。
 路面のはね、窓のフィルムの水滴 (pv-cockpit.js の窓の材質に渡す) */
const PVRain={
 uW:{value:new THREE.Vector2(0,0)},   // 窓の水滴: 強さ, 時刻
 on(){ return typeof PV!=="undefined"&&PV.on(); },
 streaks(N,box,near,far,al,S){ const g=new THREE.InstancedBufferGeometry(), P=new Float32Array(N*4); for(let i=0;i<P.length;i++) P[i]=Math.random();
  g.setAttribute("position",new THREE.BufferAttribute(new Float32Array([-1,0,0,1,0,0,1,1,0,-1,1,0]),3)); g.setIndex([0,1,2,0,2,3]); g.setAttribute("aP",new THREE.InstancedBufferAttribute(P,4)); g.instanceCount=N;
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,side:THREE.DoubleSide,uniforms:Object.assign({uBox:{value:box},uNF:{value:new THREE.Vector3(near,far,al)}},S),
   vertexShader:`attribute vec4 aP; uniform vec3 uCam,uOff,uBox,uStreak,uNF; uniform float uI,uH; varying float vA; varying vec2 vQ;
    void main(){ vec3 p=mod(aP.xyz*uBox+uOff,uBox)-uBox*.5; p.y+=uBox.y*.18; float d=length(p), k=.65+.7*fract(aP.w*7.31); vec3 a=uCam+p, s=uStreak*k, v=normalize(p+s*.5), w=normalize(cross(s,v));
     float px=d/(projectionMatrix[1][1]*uH*.5), r=.0011*(.7+.6*fract(aP.w*13.7)), R=max(r,px*.62); vQ=vec2(position.x,position.y);
     vA=step(aP.w,uI)*smoothstep(uNF.x,uNF.x*2.2+1.,d)*(1.-smoothstep(uNF.y*.72,uNF.y,d))*uNF.z*min(1.,pow(r/R,.55)*1.15);
     gl_Position=vA<.004?vec4(2.,2.,2.,1.):projectionMatrix*viewMatrix*vec4(a+s*position.y+w*position.x*R,1.); }`,
   fragmentShader:`uniform vec3 uCol; varying float vA; varying vec2 vQ; void main(){ float a=vA*(1.-vQ.x*vQ.x)*smoothstep(0.,.25,vQ.y)*(1.-smoothstep(.55,1.,vQ.y)); if(a<.004) discard; gl_FragColor=vec4(uCol,a); }`});
  const o=new THREE.Mesh(g,m); o.frustumCulled=false; o.renderOrder=5; o.raycast=()=>{}; return o; },
 /* 路面のはね: 落ちた所に小さな王冠形のしぶきと輪 */
 splash(M,S){ const P=new Float32Array(M*3); for(let i=0;i<P.length;i++) P[i]=Math.random(); const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.BufferAttribute(P,3));
  const m=new THREE.ShaderMaterial({transparent:true,depthWrite:false,fog:false,uniforms:S,
   vertexShader:`uniform vec3 uC; uniform vec2 uG; uniform float uT,uI,uH; varying float vT,vV; float h(float n){ return fract(sin(n)*43758.5453); }
    void main(){ float ph=uT*3.6+position.z*9., cyc=floor(ph); vT=fract(ph); vec2 b=fract(position.xy+vec2(h(cyc+position.z*13.1),h(cyc*1.7+position.x*7.3))+uG/24.)*24.-12.; float l=length(b);
     vec4 mv=viewMatrix*vec4(uC.x+b.x,uC.y+.022,uC.z+b.y,1.); vV=step(position.z,uI)*(1.-smoothstep(8.,12.,l)); gl_PointSize=clamp((.035+.035*vT)*projectionMatrix[1][1]*uH*.5/max(.6,-mv.z),1.5,22.); gl_Position=projectionMatrix*mv; }`,
   fragmentShader:`uniform vec3 uCol; varying float vT,vV; void main(){ vec2 q=gl_PointCoord*2.-1.; q.y=-q.y; float r=length(q*vec2(1.,2.6)+vec2(0.,1.5)), ring=smoothstep(.55,.8,r)*(1.-smoothstep(.85,1.,r))*.5, x=abs(q.x)/(.25+.6*vT), jet=exp(-x*x*3.)*smoothstep(-.75,-.6,q.y)*(1.-smoothstep(-.3,.7*(1.-vT)+.05,q.y));
     float a=(ring+jet*.8)*(1.-vT)*vV*.55; if(a<.01) discard; gl_FragColor=vec4(uCol*1.05,a); }`});
  const o=new THREE.Points(g,m); o.frustumCulled=false; o.renderOrder=5; o.raycast=()=>{}; return o; },
 wrap(){ const R=Rain, b0=R.build, d0=R.dispose, u0=R.update;
  R.build=function(scene){ b0.call(this,scene); this.pvOn=PVRain.on(); if(!this.pvOn) return; for(const o of [this.lines,this.splash]){ scene.remove(o); o.geometry.dispose(); o.material.dispose(); } const lv=GFX.pvLevel(), n=[13000,8000,4500][lv]||4000;
   const S={uCam:{value:new THREE.Vector3()},uOff:{value:this.off},uStreak:{value:new THREE.Vector3()},uI:{value:0},uH:{value:720},uCol:{value:new THREE.Color(.7,.75,.8)}}; this.lines=PVRain.streaks(n,this.BOX,1.3,19,.95,S); this.far=PVRain.streaks(n,this.BOX.clone().multiplyScalar(2),13,40,.80,S); this.far.renderOrder=4; this.lines.add(this.far);
   this.splash=PVRain.splash([3200,2200,1200][lv]||1200,{uC:{value:new THREE.Vector3()},uG:{value:this.goff},uT:{value:0},uI:{value:0},uPx:{value:300},uH:S.uH,uCol:S.uCol}); for(const o of [this.lines,this.splash]){ o.visible=false; scene.add(o); } };
  R.dispose=function(scene){ if(this.far){ this.far.geometry.dispose(); this.far.material.dispose(); this.far=null; } d0.call(this,scene); };
  R.update=function(view,es,dtR){ if(this.lines&&!!this.pvOn!==PVRain.on()){ this.dispose(view.scene); } u0.call(this,view,es,dtR); const w=PVRain.uW.value, t=CarWet.w||0; w.x+=(Math.max(this.I>.02?Math.min(1,t*1.1):0,t*.5)-w.x)*Math.min(1,dtR*1.5); w.y=(performance.now()/1000)%4000; if(!this.pvOn||!this.lines.visible) return;
   const u=this.lines.material.uniforms, s=u.uStreak.value, c=u.uCol.value, f=view.scene.fog; s.multiplyScalar(.72); u.uH.value=view.renderer.domElement.height/Math.max(1,view.renderer.getPixelRatio?1:1); if(f) c.copy(f.color).multiplyScalar(1.5).addScalar(.09); const q=this.splash.material.uniforms.uC.value; q.x=view.camera.position.x+(q.x-view.camera.position.x)*.35; q.z=view.camera.position.z+(q.z-view.camera.position.z)*.35; }; }
};
if(typeof Rain!=="undefined") PVRain.wrap();
