"use strict";
/* ============ 画質「PV」(グラフィックボード付きの PC 向け) ============
 プロモーション映像 (Blender) と同じ植物・地面・光の質感で描く。物の置き場所・当たり判定・走行の計算はほかの画質と同じ。
 ・木・低木・草の株: 近く (約 70 m) は枝と葉の房の立体 (1 種類 = 幹 + 葉の 2 回の描画でまとめて描く)、
   その先は 8 方向から焼いた板絵 (色 + 法線)。区画ごとに 1 回の描画。境目はなめらかに入れ替える
 ・データは assets/pv (プロモーション映像の Blender の植物から焼いたもの)。読み終わるまで木は出ない (1 秒ほど)
 ・WebGL2 が無い端末では「最高」と同じ表示になる */
const PV={
 on(){ return typeof GFX!=="undefined"&&GFX.pv(); },
 V:"?v=5", st:"", meta:null, tex:{}, near:[],
 u:{uPvNd:{value:70},uPvNs:{value:36},uPvSun:{value:new THREE.Vector3(0,1,0)},uPvSunC:{value:new THREE.Color(1,1,1)},uPvImp:{value:1},uPvO:{value:new THREE.Vector2(0,0)},uPvL:{value:0}},
 /* 色の絵と抜きの絵 (別ファイル) を 1 枚の RGBA にまとめる。透明な所の色を失わず、縮小画像も GPU で作る */
 atlas(n,w,h,an=4){ this._at=this._at||{}; if(this._at[n]) return this._at[n].texture;
  if(PVZ.on()){ const t=new THREE.Texture(), q=this._at[n]={texture:t}; t.encoding=THREE.sRGBEncoding; t.anisotropy=an; q.ready=PVZ.fill(t,"assets/pv/"+n+".bc7"+this.V).catch(()=>this.atlasRT(n,w,h,an,t)); return t; }   // 圧縮した絵 (色と抜きは 1 枚にまとめてある)
  return this.atlasRT(n,w,h,an); },
 atlasRT(n,w,h,an,sub){
  const rt=new THREE.WebGLRenderTarget(w,h,{depthBuffer:false,stencilBuffer:false,generateMipmaps:true,minFilter:THREE.LinearMipmapLinearFilter,magFilter:THREE.LinearFilter,anisotropy:an}); if(sub){ rt.texture=sub; sub.image={width:w,height:h}; sub.generateMipmaps=true; sub.minFilter=THREE.LinearMipmapLinearFilter; } else this._at[n]=rt; rt.texture.encoding=THREE.sRGBEncoding;
  const L=s=>new Promise((ok,ng)=>new THREE.TextureLoader().load("assets/pv/"+n+s+this.V,t=>{ t.generateMipmaps=false; t.minFilter=t.magFilter=THREE.LinearFilter; ok(t); },undefined,ng));
  rt.ready=Promise.all([L("-c.webp"),L("-a.webp")]).then(([c,a])=>{ const r=View.renderer, sc=new THREE.Scene(), cam=new THREE.OrthographicCamera(-1,1,1,-1,0,1), o=r.getRenderTarget(), xr=r.xr.enabled;
   const m=new THREE.ShaderMaterial({uniforms:{c:{value:c},a:{value:a}},vertexShader:"varying vec2 v; void main(){ v=uv; gl_Position=vec4(position.xy,0.,1.); }",fragmentShader:"uniform sampler2D c; uniform sampler2D a; varying vec2 v; void main(){ gl_FragColor=vec4(texture2D(c,v).rgb,texture2D(a,v).r); }",blending:THREE.NoBlending,depthTest:false,depthWrite:false,toneMapped:false}), q=new THREE.Mesh(new THREE.PlaneGeometry(2,2),m); q.frustumCulled=false; sc.add(q);
   r.xr.enabled=false; r.setRenderTarget(rt); r.render(sc,cam); r.setRenderTarget(o); r.xr.enabled=xr; c.dispose(); a.dispose(); m.dispose(); q.geometry.dispose(); });
  return sub? rt.ready : rt.texture; },
 load(){
  if(this.st) return; this.st="load";
  const T=(n,srgb,an=8)=>new Promise((ok,ng)=>{ const f=t=>{ if(srgb) t.encoding=THREE.sRGBEncoding; t.anisotropy=an; this.tex[n.split(".")[0]]=t; ok(t); }; n.endsWith(".webp")? PVZ.load("assets/pv/"+n.slice(0,-5),this.V,f,ng) : new THREE.TextureLoader().load("assets/pv/"+n+this.V,f,undefined,ng); });
  const G=n=>fetch("assets/pv/"+n+this.V).then(r=>{ if(!r.ok) throw new Error(n+" "+r.status); return n.endsWith(".json")?r.json():r.arrayBuffer(); });
  Promise.all([G("flora.json"),G("flora.bin"),T("imp-n.webp",0,4),(this.tex.leaf=this.atlas("leaf",2048,2048,8),this._at.leaf.ready),(this.tex.imp=this.atlas("imp",4096,2816,4),this._at.imp.ready),...["smooth","white","rough","dark"].map(k=>T("bark-"+k+".jpg",1).then(t=>{ t.wrapS=t.wrapT=THREE.RepeatWrapping; t.needsUpdate=true; }))])
   .then(([m,b])=>{ this.build(m,b); this.st="ok"; }).catch(e=>{ this.st="ng"; console.error("[pv] 画質 PV のデータが読めません",e); });
 },
 /* ---------- 近景の立体 ----------  (cameraPosition は Lambert の材質には渡らないので、viewMatrix から求める) */
 build(meta,buf){
  this.meta=meta; meta.v.forEach((v,i)=>{ v.i=i; PV.ix[v.name]=i; if(!v.nv) return;
   const n=v.nv; let o=v.off; const pos=new Float32Array(buf,o,n*3); o+=n*12; const uv=new Float32Array(buf,o,n*2); o+=n*8;
   const nr=new Int8Array(buf,o,n*4); o+=n*4; const c4=new Uint8Array(buf,o,n*4); o+=n*4; const idx=new Uint16Array(buf,o,v.ni), col=new Uint8Array(n*3), nor=new Int8Array(n*3);
   for(let k=0;k<n;k++) for(let c=0;c<3;c++){ col[k*3+c]=c4[k*4+c]; nor[k*3+c]=nr[k*4+c]; }
   const A={position:new THREE.BufferAttribute(pos,3),uv:new THREE.BufferAttribute(uv,2),normal:new THREE.BufferAttribute(nor,3,true),color:new THREE.BufferAttribute(col,3,true)};
   const geo=(a,b)=>{ const g=new THREE.BufferGeometry(); for(const k in A) g.setAttribute(k,A[k]); g.setIndex(new THREE.BufferAttribute(idx.slice(a,b),1)); g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,v.H/2,0),v.H+v.R); return g; };
   v.bark_g=v.nb? geo(0,v.nb) : null; v.leaf_g=v.ni>v.nb? geo(v.nb,v.ni) : null; }); },
 ix:{},
 /* 葉・幹の材質。葉は光が透ける・縁は MSAA の被覆率でなめらかに抜く。uFade: 遠くで板絵と入れ替わる */
 WIND:`{ vec4 pvO=modelMatrix*pvI*vec4(0.,0.,0.,1.); float pvS=length(pvI[1].xyz), pvH=max(position.y,0.)*pvS;
   float ph=dot(pvO.xz,vec2(.11,.07)), sw=sin(uTime*1.3+ph)*.55+sin(uTime*2.3+ph*1.7)*.25+.35, g=length(uWind);
   vec3 pvW=(modelMatrix*pvI*vec4(transformed,1.)).xyz; float fl=sin(uTime*6.3+dot(pvW,vec3(2.1,1.7,1.9)))*PV_FL;
   vec2 d=uWind*(sw*.0016*pvH*pvH/(1.+.05*pvH)+fl*.05); vec3 dl=vec3(d.x,fl*.03*g,d.y); mat3 R=mat3(modelMatrix*pvI); transformed+=transpose(R)*dl/max(pvS*pvS,1e-4);
   vPvW=(modelMatrix*pvI*vec4(transformed,1.)).xyz; vPvC=-transpose(mat3(viewMatrix))*viewMatrix[3].xyz; float D=distance(vPvC.xz,pvO.xz), hT=pvS*PV_H, nd=hT>2.6?uPvNd*clamp(hT*.091,.62,1.5):uPvNs; vPvF=1.-smoothstep(nd-.8,nd+.8,D); }`,
 mat(kind,H,leaf){
  const k=(leaf?"leaf":"bark_"+kind)+"|"+(H>2.6?1:0); this._m=this._m||{}; if(this._m[k]) return this._m[k];
  const m=new THREE.MeshLambertMaterial({vertexColors:true,map:leaf?this.tex.leaf:this.tex["bark-"+kind],side:leaf?THREE.DoubleSide:THREE.FrontSide,color:new THREE.Color(1.1,1.1,1.1).multiplyScalar(leaf?this.LEAF:1.05)});
  m.alphaToCoverage=true; m.extensions={derivatives:true};
  m.customProgramCacheKey=()=>"pv_"+k; const self=this;
  m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,WindU,self.u);
   sh.vertexShader=`uniform float uTime; uniform vec2 uWind; uniform float uPvNd; uniform float uPvNs; varying vec3 vPvW; varying vec3 vPvC; varying float vPvF;\n#define PV_H ${H.toFixed(2)}\n#define PV_FL ${leaf?"1.":"0."}\n`+sh.vertexShader
    .replace("#include <begin_vertex>","#include <begin_vertex>\n#ifdef USE_INSTANCING\n mat4 pvI=instanceMatrix;\n#else\n mat4 pvI=mat4(1.);\n#endif\n"+self.WIND)
    .replace("#include <lights_lambert_vertex>","#include <lights_lambert_vertex>\n#ifdef DOUBLE_SIDED\n vLightBack=vLightFront; vIndirectBack=vIndirectFront;\n#endif");
   sh.fragmentShader=`uniform vec3 uPvSun; uniform vec3 uPvSunC; varying vec3 vPvW; varying vec3 vPvC; varying float vPvF;\n`+sh.fragmentShader
    .replace("#include <alphatest_fragment>",leaf?`{ float a=texelColor.a; vec2 tx=vUv*2048.; float ml=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx)))));
     a=mix(clamp((a-.42)/max(fwidth(a),.004)+.5,0.,1.),min(1.,a*(1.25+.12*ml)),min(1.,ml*.8))*vPvF; if(a<.03) discard; diffuseColor.a=a; }`:"{ if(vPvF<.03) discard; diffuseColor.a=vPvF; }")
    .replace("#include <emissivemap_fragment>",leaf?`#include <emissivemap_fragment>
     { float bk=max(dot(normalize(vPvW-vPvC),uPvSun),0.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.12,.55)*uPvSunC*(.05+.75*bk*bk*bk)*getShadowMask(); }`:"#include <emissivemap_fragment>"); };
  return this._m[k]=m; },
 LEAF:1.35,
 depthMat(){ return this._dm||(this._dm=new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,map:this.tex.leaf,alphaTest:.3,side:THREE.DoubleSide})); },
 /* ---------- 遠景の板絵 ---------- */
 IMP_V:`attribute vec4 iP; attribute vec4 iQ; attribute vec3 iC; uniform float uPvNd; uniform float uPvNs; uniform vec3 uPvSun; uniform float uTime; uniform vec2 uWind; uniform float uRows;
  varying vec2 vPu; varying vec3 vPt; varying vec3 vPr; varying vec3 vPh; varying vec3 vPc; varying float vPf;
  vec3 pvPlace(){ vec3 c=(modelMatrix*vec4(iP.xyz,1.)).xyz, to=cameraPosition-c;
   #ifdef PV_SHADOW
    to=uPvSun;
   #endif
   vec2 h=normalize(to.xz+vec2(1e-5,0.)); vPh=vec3(h.x,0.,h.y); vPr=vec3(h.y,0.,-h.x);
   vec3 o=transpose(mat3(modelMatrix))*vPh; float cs=cos(iQ.x), sn=sin(iQ.x); vec2 q=vec2(o.x*cs-o.z*sn,o.x*sn+o.z*cs);
   float fv=mod(atan(-q.x,q.y)/.78539816+8.,8.), i0=floor(fv); vPt=vec3(mod(iQ.y,2.)*8.+mod(i0,8.),mod(iQ.y,2.)*8.+mod(i0+1.,8.),smoothstep(.3,.7,fv-i0));
   vPu=vec2(position.x+.5,position.y); vPc=iC; float S=iP.w;
   #ifdef PV_SHADOW
    vPf=1.; vec3 up=mix(vec3(0.,1.,0.),normalize(vec3(0.,1.,0.)-uPvSun*uPvSun.y+vec3(0.,1e-3,0.)),smoothstep(.45,.9,uPvSun.y)); vec3 m=c+vec3(0.,S*iQ.w*.5,0.); return m+vPr*position.x*S*iQ.z+up*(position.y-.512)*S*iQ.w;
   #else
    float D=length(to.xz), hT=iQ.w*S, nd=hT>2.6?uPvNd*clamp(hT*.091,.62,1.5):uPvNs; if(iQ.y>19.5) nd=0.; vPf=smoothstep(nd-2.6,nd-1.,D); if(vPf<=0.) return c-vec3(0.,1e4,0.);
    float ph=dot(c.xz,vec2(.11,.07)), sw=sin(uTime*1.3+ph)*.55+sin(uTime*2.3+ph*1.7)*.25+.35, H=position.y*S*iQ.w; vec3 p=c+vPr*position.x*S*iQ.z+vec3(0.,(position.y-.012)*S*iQ.w,0.); p.xz+=uWind*sw*.0016*H*H/(1.+.05*H); return p;
   #endif
  }`,
 IMP_F:`uniform sampler2D uImpC; uniform sampler2D uImpN; uniform float uRows; varying vec2 vPu; varying vec3 vPt; varying vec3 vPr; varying vec3 vPh; varying vec3 vPc; varying float vPf; varying float vPrw;
  vec2 pvUv(float col){ return vec2((col+clamp(vPu.x,.008,.992))/16.,(uRows-1.-vPrw+clamp(vPu.y,.008,.992))/uRows); }`,
 impMat(shadow){
  const k=shadow?"_is":"_im"; if(this[k]) return this[k]; const self=this;
  const m=shadow? new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}) : new THREE.MeshPhongMaterial({color:new THREE.Color(1,1,1).multiplyScalar(this.LEAF*1.12),specular:0x000000,shininess:1,side:THREE.DoubleSide});
  if(!shadow){ m.alphaToCoverage=true; m.extensions={derivatives:true}; } m.customProgramCacheKey=()=>"pvimp"+k;
  m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,WindU,self.u,{uImpC:{value:self.tex.imp},uImpN:{value:self.tex["imp-n"]},uRows:{value:self.meta.rows}});
   sh.vertexShader=(shadow?"#define PV_SHADOW\n":"")+self.IMP_V+"\nvarying float vPrw;\n"+sh.vertexShader.replace("#include <begin_vertex>","vec3 pvWp=pvPlace(); vPrw=floor(iQ.y*.5+.01); vec3 transformed=transpose(mat3(modelMatrix))*(pvWp-modelMatrix[3].xyz);");
   if(shadow) sh.fragmentShader=self.IMP_F+"\n"+sh.fragmentShader.replace("#include <alphatest_fragment>","{ float a=mix(texture2D(uImpC,pvUv(vPt.x)).a,texture2D(uImpC,pvUv(vPt.y)).a,step(.5,vPt.z)); if(a<.4) discard; }");
   else sh.fragmentShader=self.IMP_F+"\n"+sh.fragmentShader
    .replace("#include <map_fragment>",`vec2 pu0=pvUv(vPt.x), pu1=pvUv(vPt.y); vec4 pn=mix(texture2D(uImpN,pu0),texture2D(uImpN,pu1),vPt.z); vec4 pA=texture2D(uImpC,pu0), pB=texture2D(uImpC,pu1), pc=mix(pA,pB,vPt.z);
     diffuseColor.rgb*=pow(pc.rgb,vec3(2.2))*vPc;`)
    .replace("#include <alphatest_fragment>",`{ float a=max(0.,pc.a-.05)*1.053*smoothstep(.3,.6,pc.a/max(max(pA.a,pB.a),.02));   /* 2 つの向きの絵を混ぜるとき、薄いほうの向きにしか無い枝先は消す (空に透けた影が残る) */ vec2 tx=pu0*4096.; float ml=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))))); float mg=exp2(ml)*.9/256.; a*=step(vPu.y,1.-mg)*step(mg,vPu.x)*step(vPu.x,1.-mg);   /* 縮めた絵は隣のこまの端を拾う: 木の上に浮いた点になるので、縁を切る */ a=mix(clamp((a-.42)/max(fwidth(a),.01)+.5,0.,1.),min(1.,a*(1.55+.12*ml)),min(1.,ml*.8))*vPf; if(a<.13) discard; diffuseColor.a=a; }`)
    .replace("#include <normal_fragment_begin>",`vec2 pxy=pn.rg*2.-1.; float pz=sqrt(max(0.,1.-dot(pxy,pxy))); vec3 normal=normalize((viewMatrix*vec4(vPr*pxy.x+vec3(0.,1.,0.)*pxy.y+vPh*pz,0.)).xyz); vec3 geometryNormal=normal;`)
    .replace("#include <emissivemap_fragment>",`{ vec3 vd=normalize((vec4(-vViewPosition,0.)*viewMatrix).xyz); float bk=max(dot(vd,uPvSun),0.); totalEmissiveRadiance+=diffuseColor.rgb*vec3(1.05,1.12,.55)*uPvSunC*(.03+.45*bk*bk*bk); }`);
   if(!shadow) sh.fragmentShader="uniform vec3 uPvSun; uniform vec3 uPvSunC;\n"+sh.fragmentShader; };
  return this[k]=m; },
 quad(){ return this._q||(this._q=(()=>{ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute([-.5,0,0,.5,0,0,.5,1,0,-.5,1,0],3)); g.setAttribute("normal",new THREE.Float32BufferAttribute([0,1,0,0,1,0,0,1,0,0,1,0],3)); g.setAttribute("uv",new THREE.Float32BufferAttribute([0,0,1,0,1,1,0,1],2)); g.setIndex([0,1,2,0,2,3]); return g; })()); },
 nodes:new Set(), dirty:false,
 /* 区画に置いた植物のまとまり (list: rec の並び) を板絵のメッシュとして区画へ付ける */
 attach(grp,list){ this.load(); const N={grp,list,mesh:null,c:new THREE.Vector3(),r:0}, n=list.length; let x0=1e9,x1=-1e9,z0=1e9,z1=-1e9,y0=1e9,y1=-1e9;
  for(const t of list){ x0=Math.min(x0,t.x); x1=Math.max(x1,t.x); z0=Math.min(z0,t.z); z1=Math.max(z1,t.z); y0=Math.min(y0,t.y); y1=Math.max(y1,t.y+t.H); }
  const g=new THREE.InstancedBufferGeometry(), q=this.quad(); for(const k of ["position","normal","uv"]) g.setAttribute(k,q.attributes[k].clone()); g.setIndex(q.index.clone()); g.instanceCount=0;
  g.boundingSphere=new THREE.Sphere(new THREE.Vector3((x0+x1)/2,(y0+y1)/2,(z0+z1)/2),Math.hypot(x1-x0,y1-y0,z1-z0)/2+22); g.computeBoundingSphere=()=>{};
  const m=new THREE.Mesh(g,this._ph||(this._ph=new THREE.MeshBasicMaterial({visible:false}))); m.userData.pvN=N; N.mesh=m; m.visible=false; m.raycast=()=>{}; grp.add(m); g.addEventListener("dispose",()=>{ this.nodes.delete(N); this.dirty=true; }); this.nodes.add(N); this.dirty=true; N.n=n; },
 fill(N){ const v=this.meta.v, n=N.list.length, p=new Float32Array(n*4), q=new Float32Array(n*4), c=new Float32Array(n*3); let i=0;
  for(const t of N.list){ const e=v[this.ix[t.sp]], s=t.H/e.H; t.s=s; if(t.cut) continue; p.set([t.x,t.y,t.z,e.S*s],i*4); q.set([t.ry,e.i,t.w,1],i*4); c.set(t.c,i*3); i++; }
  const g=N.mesh.geometry; g.setAttribute("iP",new THREE.InstancedBufferAttribute(p,4)); g.setAttribute("iQ",new THREE.InstancedBufferAttribute(q,4)); g.setAttribute("iC",new THREE.InstancedBufferAttribute(c,3)); g.instanceCount=i;
  if(!N.ok){ N.ok=true; const m=N.mesh; m.material=this.impMat(false); m.customDepthMaterial=this.impMat(true); m.castShadow=true; m.receiveShadow=false; m.visible=true; } },
 /* ---------- 毎フレーム ---------- */
 _p:new THREE.Vector3(1e9,0,0),
 /* 細かい絵を貼る座標の原点。スタートから遠く (数十 km) 離れると座標の桁が足りず、粒がつぶれる・黒い点が出るので、カメラの近くに取り直す */
 origin(cam){ const C=cam.getWorldPosition(this._oc||(this._oc=new THREE.Vector3())), O=this.u.uPvO.value; if(Math.abs(C.x-O.x)>1700||Math.abs(C.z-O.y)>1700) O.set(Math.round(C.x/1024)*1024,Math.round(C.z/1024)*1024); },
 update(view){
  if(!this.on()){ if(this.grp) this.grp.visible=false; return; }
  if(this.st!=="ok"){ this.load(); return; }
  this.origin(view.camera); this.u.uPvL.value=GFX.pvLevel();
  const S=view.sunLight, u=this.u; u.uPvSun.value.copy(PHOTO.sun.value); u.uPvSunC.value.copy(S.color).multiplyScalar(S.intensity*(PHOTO.sun.value.y>0?1:0));
  if(!this.grp||this.scene!==view.scene){ this.scene=view.scene; if(typeof PVG!=="undefined"&&view!==View) PVG.scene(view.scene); this.grp=new THREE.Group(); this.grp.name="pv-near"; view.scene.add(this.grp); this.near=[]; this.dirty=true; for(const N of this.nodes) if(N.ok&&!this.inScene(N.grp)) this.nodes.delete(N); }   // 前の場面の分は忘れる
  this.grp.visible=true;
  for(const N of this.nodes) if(!N.ok&&this.inScene(N.grp)){ N.grp.updateMatrixWorld(true); if(!N.set){ N.set=true; if(view.road&&view.road.chunks&&typeof Scenery!=="undefined"&&N.mesh.matrixWorld.elements[12]===0&&N.mesh.matrixWorld.elements[14]===0) Scenery.settle(view,N); } this.fill(N); this.dirty=true; }
  const cam=view.camera, C=cam.getWorldPosition(this._c||(this._c=new THREE.Vector3())), zoom=Math.min(3,Math.max(1,cam.projectionMatrix.elements[5]/1.43));
  if(!this.dirty&&C.distanceToSquared(this._p)<9&&Math.abs(zoom-this._z)<.08){ this.split(view); return; } this.dirty=false; this._p.copy(C); this._z=zoom;
  const big=[], small=[], W=GFX.pvw(), ND=W.nd*zoom, NS=W.ns*zoom, w=new THREE.Vector3();
  for(const N of this.nodes){ if(!N.ok||!N.mesh.visible) continue; if(!N.grp.parent) continue; const b=N.mesh.geometry.boundingSphere, M=N.mesh.matrixWorld; w.copy(b.center).applyMatrix4(M); if(Math.hypot(w.x-C.x,w.z-C.z)>b.radius+ND*1.5+8) continue;
   if(!this.inScene(N.grp)) continue; const id=M.elements[0]===1&&M.elements[12]===0&&M.elements[14]===0&&M.elements[13]===0, e=this.meta.v;
   for(const t of N.list){ if(t.cut||t.sp==="gr0"||t.sp==="sp0") continue; let x=t.x,z=t.z; if(!id){ w.set(t.x,t.y,t.z).applyMatrix4(M); x=w.x; z=w.z; } const d=Math.hypot(x-C.x,z-C.z), hT=e[this.ix[t.sp]].S*t.s, sm=hT<=2.6, f=sm?1:Math.min(1.5,Math.max(.62,hT*.091)); if(d<(sm?NS:ND*f)+4.5) (sm?small:big).push([d/f,t,M,id]);   // 背の高い木は、見た目の大きさに合わせて遠くまで立体で (切り替わりが小さく見える)
   } }
  const lim=(a,cap,nd)=>{ if(a.length>cap){ a.sort((p,q)=>p[0]-q[0]); a.length=cap; return Math.min(nd,a[cap-1][0]-5); } return nd; };
  u.uPvNd.value=lim(big,W.cap,ND); u.uPvNs.value=lim(small,W.caps,NS);
  const by=new Map(); for(const a of [big,small]) for(const r of a){ const k=r[1].sp; let l=by.get(k); if(!l) by.set(k,l=[]); l.push(r); }
  const m4=new THREE.Matrix4(), qn=new THREE.Quaternion(), Y=new THREE.Vector3(0,1,0), P=new THREE.Vector3(), Sc=new THREE.Vector3();
  for(const v of this.meta.v){ if(!v.nv) continue; const l=by.get(v.name)||[]; let I=this.near[v.i]; if(!I&&!l.length) continue; if(!I||I.max<l.length) I=this.near[v.i]=this.inst(v,Math.max(32,Math.ceil(l.length*1.5)),I);
   if(!I.A||I.A.length<l.length*16){ I.A=new Float32Array(I.max*16); I.K=new Float32Array(I.max*3); I.S=new Float32Array(I.max*5); I.ix=new Uint16Array(I.max); } const A=I.A, K=I.K, S4=I.S; I.n=l.length; l.forEach((r,i)=>{ const t=r[1]; m4.compose(P.set(t.x,t.y,t.z),qn.setFromAxisAngle(Y,t.ry),Sc.set(t.s*t.w,t.s,t.s*t.w)); if(!r[3]) m4.premultiply(r[2]); m4.toArray(A,i*16); K.set(t.c,i*3); P.copy(I.bs.center).applyMatrix4(m4); S4.set([P.x,P.y,P.z,I.bs.radius*m4.getMaxScaleOnAxis()+.6,r[0]],i*5); });
   for(const o of I.o) o.visible=l.length>0; } this._sp=null; this.split(view); },
 /* 近い木を、画面に入る物・影だけが画面に届く物・どちらでもない物の順に並べ直し、それぞれの数だけ描く (絵は同じ)。画面に入る物は手前から */
 _q0:new THREE.Quaternion(), _q1:new THREE.Quaternion(), _sp:null,
 split(view){ const T=typeof Thrift!=="undefined"&&!Thrift.off&&view===View&&view.sunLight? Thrift : null, c=view.camera; c.updateMatrixWorld(); c.getWorldQuaternion(this._q1); const C=this._c, sp=this._sp, rear=!!(T&&view.rearRT&&view.cam===2&&view.rearCam);
  if(sp&&sp.T===T&&sp.rear===rear&&sp.p.distanceToSquared(C)<.8&&this._q0.angleTo(this._q1)<.03&&Math.abs(sp.z-c.projectionMatrix.elements[5])<.01&&Math.abs(sp.a-c.projectionMatrix.elements[0])<.01&&sp.d.distanceToSquared(view.sunLight.position)<900) return;
  this._q0.copy(this._q1); this._sp={T,rear,p:C.clone(),z:c.projectionMatrix.elements[5],a:c.projectionMatrix.elements[0],d:view.sunLight?view.sunLight.position.clone():new THREE.Vector3()};
  let D=null; const p=this._sv||(this._sv=new THREE.Vector3()), E=this._se||(this._se=new THREE.Vector3()); if(T){ c.matrixWorldInverse.copy(c.matrixWorld).invert(); T.frus(T.F,c); D=T._d.copy(view.sunLight.target.position).sub(view.sunLight.position).normalize(); if(rear){ view.rearCam.updateMatrixWorld(); T.frus(T.R,view.rearCam); } }
  for(const I of this.near){ if(!I||!I.n) continue; const n=I.n, S=I.S, a=[], b=[], e=[];
   for(let i=0;i<n;i++){ if(!T){ a.push(i); continue; } const j=i*5, m=S[j+4]*.045+1.6, r=S[j+3]+m; p.set(S[j],S[j+1],S[j+2]); let k=0; const P=T.F.planes; for(;k<6;k++) if(P[k].distanceToPoint(p)<-r) break; if(k===6){ a.push(i); continue; }
    E.copy(D).multiplyScalar(T.len(p.y+r,C.y,-D.y)); (T.reach(T.F,p,E,r)||rear&&(T.reach(T.R,p,E,r+4))? b : e).push(i); }
   a.sort((x,y)=>S[x*5+4]-S[y*5+4]); I.nm=a.length; I.ns=a.length+b.length; const A=I.im.array, K=I.ic.array; let w=0; for(const l of [a,b,e]) for(const i of l){ A.set(I.A.subarray(i*16,i*16+16),w*16); K.set(I.K.subarray(i*3,i*3+3),w*3); w++; }
   I.im.updateRange.count=n*16; I.ic.updateRange.count=n*3; I.im.needsUpdate=I.ic.needsUpdate=true; } this.count("all"); },
 /* 次に描く数: 影の絵 (shadow) か、全部 (all)。画面に描くときだけ onBeforeRender で画面に入る数にする */
 count(k){ for(const I of this.near) if(I&&I.n!=null) for(const o of I.o) o.count= k==="shadow"? I.ns : I.n; },
 inst(v,max,old){ if(old) for(const o of old.o){ this.grp.remove(o); o.dispose(); } const im=new THREE.InstancedBufferAttribute(new Float32Array(max*16),16), ic=new THREE.InstancedBufferAttribute(new Float32Array(max*3),3), o=[]; im.setUsage(THREE.DynamicDrawUsage); ic.setUsage(THREE.DynamicDrawUsage);
  for(const lf of [false,true]){ const g=lf?v.leaf_g:v.bark_g; if(!g) continue; const m=new THREE.InstancedMesh(g,this.mat(v.bark,v.H,lf),0); m.instanceMatrix=im; if(lf){ m.instanceColor=ic; m.customDepthMaterial=this.depthMat(); } m.castShadow=m.receiveShadow=true; m.frustumCulled=false; m.raycast=()=>{}; this.grp.add(m); o.push(m); }
  const bs=new THREE.Sphere(); for(const m of o) if(!m.geometry.boundingSphere) m.geometry.computeBoundingSphere(); o.map(m=>m.geometry.boundingSphere).sort((a,b)=>b.radius-a.radius).forEach((q,i)=>{ if(!i) bs.copy(q); else bs.radius=Math.max(bs.radius,bs.center.distanceTo(q.center)+q.radius); });   // 幹と葉を包む球 (風で揺れる分は split で足す)
  const I={max,im,ic,o,bs,n:0,nm:0,ns:0}; for(const m of o){ m.onBeforeRender=(r,s,c)=>{ m.count= c===View.camera? I.nm : I.n; }; m.onAfterRender=()=>{ m.count=I.n; }; } return I; },
 inScene(o){ while(o){ if(o===this.scene) return true; o=o.parent; } return false; },
 /* 衝突で倒す木 (js/render/crash.js): 立体を 1 本分取り出し、まとまりから外す */
 take(x,z,R){ if(this.st!=="ok") return []; let best=null, bd=R; const w=new THREE.Vector3();
  for(const N of this.nodes){ if(!N.ok||!this.inScene(N.grp)) continue; for(const t of N.list){ if(t.cut) continue; w.set(t.x,t.y,t.z).applyMatrix4(N.mesh.matrixWorld); const d=Math.hypot(w.x-x,w.z-z); if(d<bd&&this.meta.v[this.ix[t.sp]].nv){ bd=d; best=[N,t]; } } }
  if(!best) return []; const [N,t]=best, v=this.meta.v[this.ix[t.sp]]; t.cut=true; this.fill(N); this.dirty=true; const out=[];
  for(const g of [v.bark_g,v.leaf_g]) if(g){ const lf=g===v.leaf_g, m=new THREE.Mesh(g.clone(),this.mat(v.bark,v.H,lf)); if(lf) m.customDepthMaterial=this.depthMat(); m.castShadow=m.receiveShadow=true; m.userData.crashPiece=true; m.matrixAutoUpdate=false; m.matrix.compose(new THREE.Vector3(t.x,t.y,t.z),new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),t.ry),new THREE.Vector3(t.s*t.w,t.s,t.s*t.w)).premultiply(N.mesh.matrixWorld); m.matrixWorldNeedsUpdate=true; out.push(m); }
  return out; },
 rec(bs,sp,x,y,z,H,w,ry,c){ if(/^(salt|bush)/.test(sp)) y-=.16*H; else if(H<2.6&&/^(mulga|round)/.test(sp)) y-=.1*H;   /* 茎の細い低木は、枝の下を土に沈める (遠くで宙に浮いて見えない) */
  (bs.pvl||(bs.pvl=[])).push({sp,x,y,z,H,w,ry,c}); },
};
/* ---------- 景色の部品 (props.js) の差し替え。元の関数も「描かない入れ物」で 1 度呼び、乱数の進み方 (= 後に置く物の場所) と車体の映り込みの登録を同じに保つ ---------- */
(function(){
 const nil={add(){}}, sink=bs=>({reflectors:bs.reflectors,get:n=>n==="aoblob"? bs.get(n) : nil});
 const h=(x,z,k)=>{ const v=Math.sin(x*12.9898+z*78.233+k*37.719)*43758.5453; return v-Math.floor(v); };
 const mix=(a,b,t)=>a+(b-a)*t, pick=(a,u)=>a[Math.min(a.length-1,Math.floor(u*a.length))];
 /* 群落ごとの乾き具合と 1 本ごとの色の差。写実の設定では少し粉をふいた色へ */
 const tint=(x,z,dry,k=1)=>{ const d=dry? Math.max(0,Math.min(1,(vnoise(x*.029,z*.029)-.40)*2.2)) : 0, v=.86+.30*h(x,z,5), w=h(x,z,6)-.5, r=typeof Look!=="undefined"&&Look.real()? 1 : 0; return [v*k*(1+.22*d+.05*w+.10*r),v*k*(1+.06*d+.05*r),v*k*(1-.12*d-.06*w+.16*r)]; };
 const KIND={woodland:{sp:["gum0","gum1","gum2","gum3","gum0","gum1","gum2"],h:[7.5,15],w:.86,dry:1},ghost:{sp:["ghost0","ghost1"],h:[6,11],w:.95,dry:1},redgum:{sp:["red0","red1"],h:[10,18],w:.92,dry:0},
  mango:{sp:["round0","round1"],h:[6,9],w:1.05,dry:0,k:.92},street:{sp:["round1","round0"],h:[5.5,9],w:.95,dry:0,k:1.25},windbreak:{sp:["gum1","gum2","oak1"],h:[9,15],w:.8,dry:0}};
 const wrap=(name,fn)=>{ const f=PR[name]; PR[name]=function(bs,x,y,z,...r){ if(!PV.on()||!bs.get) return f.call(this,bs,x,y,z,...r); f.call(this,sink(bs),x,y,z,...r); fn(bs,x,y,z,...r); }; };
 wrap("tree",(bs,x,y,z,kind,sc=1)=>{ const c=KIND[kind]; if(!c) return; let sp=pick(c.sp,h(x,z,1)); if(kind==="woodland"&&h(x,z,8)<.045) sp="dead0"; const u=h(x,z,2);
  PV.rec(bs,sp,x,y-.12,z,mix(c.h[0],c.h[1],Math.pow(u,1.25))*sc,c.w*mix(.85,1.15,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,c.dry&&!PR.watered,c.k||1)); });
 wrap("desertoak",(bs,x,y,z,sc=1)=>PV.rec(bs,pick(["oak0","oak1"],h(x,z,1)),x,y-.12,z,mix(6,11,h(x,z,2))*sc,mix(.8,1.05,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,0)));
 wrap("mulga",(bs,x,y,z,sc=1)=>PV.rec(bs,pick(["mulga0","mulga1","mulga2"],h(x,z,1)),x,y-.08,z,mix(2.4,5,h(x,z,2))*sc,mix(.95,1.3,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,1)));
 wrap("saltbush",(bs,x,y,z,sc=1)=>{ const g=h(x,z,7)<.3; PV.rec(bs,pick(g?["bush0","bush1"]:["salt0","salt1"],h(x,z,1)),x,y-.03,z,mix(.45,.95,h(x,z,2))*sc*(g?1.15:1),mix(1,1.35,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,1)); });
 wrap("spinifex",(bs,x,y,z,sc=1)=>PV.rec(bs,"sp0",x,y-.03,z,mix(.4,.8,h(x,z,2))*sc,mix(.95,1.3,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,0,1.05)));
 wrap("grass",(bs,x,y,z,sc=1)=>PV.rec(bs,"gr0",x,y-.03,z,mix(.6,1.35,h(x,z,2))*sc,mix(1,1.4,h(x,z,3)),h(x,z,4)*6.283,tint(x,z,0,1.05)));
 /* 道端の帯 (roadside.js): 表の葉の色を弱く効かせる */
 const T0=new THREE.Color(), leafT=(x,z,hex,dry)=>{ const t=tint(x,z,dry); T0.setHex(hex).convertSRGBToLinear(); const m=(T0.r+T0.g+T0.b)/3||1; return t.map((v,i)=>v*mix(1,[T0.r,T0.g,T0.b][i]/m/[1.02,1.20,.62][i],.45)); };
 const RS=Roadside, g0=RS.gum, m0=RS.mulga, s0=RS.shrub, nc=c=>({...c,bs:sink(c.bs)});
 RS.gum=function(ctx,q,z,a,b){ if(!PV.on()) return g0.call(this,ctx,q,z,a,b); g0.call(this,nc(ctx),q,z,a,b); const H=(6+5*a)*z; PV.rec(ctx.bs,b<.05?"dead0":a<.3&&b<.5?pick(["ghost0","ghost1"],b*2):pick(["gum0","gum1","gum2","gum3"],b),q.x,q.y-.12,q.z,H*1.05,mix(.8,1.05,h(q.x,q.z,3)),b*6.283,leafT(q.x,q.z,b<.18?0x93825a:0x72794a,1)); };
 RS.mulga=function(ctx,q,z,leaf,a,stem){ if(!PV.on()) return m0.call(this,ctx,q,z,leaf,a,stem); m0.call(this,nc(ctx),q,z,leaf,a,stem); PV.rec(ctx.bs,pick(["mulga0","mulga1","mulga2"],h(q.x,q.z,1)),q.x,q.y-.08,q.z,(2.9+1.9*a)*z*1.05,mix(1.0,1.35,h(q.x,q.z,3)),a*40,leafT(q.x,q.z,leaf,0)); };
 RS.shrub=function(ctx,q,z,leaf,a){ if(!PV.on()) return s0.call(this,ctx,q,z,leaf,a); s0.call(this,nc(ctx),q,z,leaf,a); const r=(1.3+.7*a)*z, k=h(q.x,q.z,1); PV.rec(ctx.bs,r<1.25?pick(["bush0","bush1"],k):pick(["mulga0","round0","mulga0","mulga1"],k),q.x,q.y-(r<1.25?.05:.25*r),q.z,r*(r<1.25?1.35:2.1),1.3,a*40,leafT(q.x,q.z,leaf,0).map(v=>v*1.1)); };
 /* 生け垣・街路樹など、板の房で作る残りの葉: 房の絵を PV の葉に替える */
 const lm=makeLeafMaterial; makeLeafMaterial=function(kind){ const m=lm(kind); if(!PV.on()) return m; const pm=kind==="palm", p=m.onBeforeCompile; m.map=pm?PV.atlas("palm",512,1024,8):PV.atlas("tuft",1024,1024); m.alphaTest=0; m.alphaToCoverage=true; m.extensions={derivatives:true}; m.color.setScalar(1.25); m.customProgramCacheKey=()=>"pvtuft_"+kind;
  m.onBeforeCompile=(sh,r)=>{ p.call(m,sh,r); if(!pm) sh.vertexShader=sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n{ vec2 k=step(.5,fract(sin(dot(floor(color.rg*97.),vec2(12.9,78.2)))*vec2(437.5,917.3))); vUv=(vUv+k)*.5; }"); sh.fragmentShader=sh.fragmentShader.replace("#include <alphatest_fragment>","{ float a=texelColor.a; vec2 tx=vUv*1024.; float ml=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))))); a=mix(clamp((a-.42)/max(fwidth(a),.004)+.5,0.,1.),min(1.,a*(1.25+.12*ml)),min(1.,ml*.8)); if(a<.03) discard; diffuseColor.a=a; }"); };
  return m; };
 /* 画質を変えたら、絵の違う材質だけ作り直す */
 const mg=SceneMats.get; SceneMats.get=function(n){ if(n==="leafc"||n==="bushc"||n==="palm"||n==="ground"){ const d=this._m[n]; if(d&&!!d.mat.userData.pv!==PV.on()) delete this._m[n]; const r=mg.call(this,n); r.mat.userData.pv=PV.on(); return r; } return mg.call(this,n); };
 const tg=BatchSet.prototype.toGroup; BatchSet.prototype.toGroup=function(grp){ const r=tg.call(this,grp); if(this.pvl){ PV.attach(grp,this.pvl); this.pvl=null; } return r; };
 if(typeof Crash!=="undefined"){ const g=Crash.grab; Crash.grab=function(grp,x,z,R,mats){ const o=g.call(this,grp,x,z,R,mats); return PV.on()&&mats.includes(SceneMats.get("bark").mat)? o.concat(PV.take(x,z,R)) : o; }; }
 /* 近くの草 (grass.js): 株の絵を PV の草に替え、縁をなめらかに抜く */
 const gb=Grass.build, MAX0=Grass.MAX; Grass.build=function(view){ this.MAX=PV.on()? GFX.pvw().grass : MAX0; gb.call(this,view); if(!PV.on()) return;
  const m=this.mat, p=m.onBeforeCompile; m.map=PV.atlas("grass",1024,1024); m.alphaTest=0; m.alphaToCoverage=true; m.extensions={derivatives:true}; m.color.setRGB(...PV.GRASS); m.customProgramCacheKey=()=>"pvgrass";
  m.onBeforeCompile=(sh,r)=>{ p.call(m,sh,r);
   /* 株ごとの違い: 金色・白く退色・赤茶・根元の青み、背丈、倒れる向き。置き場所と数は変えない */
   sh.vertexShader="float gH(vec2 p){ p=fract(p*vec2(.1031,.1030)); p+=dot(p,p.yx+33.33); return fract((p.x+p.y)*p.x*7.13); }\nfloat gN(vec2 p){ vec2 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(gH(i),gH(i+vec2(1,0)),f.x),mix(gH(i+vec2(0,1)),gH(i+vec2(1,1)),f.x),f.y); }\n"+sh.vertexShader.replace("float aT=uv.y;",`float aT=uv.y; vec2 gp=instanceMatrix[3].xz; float h1=gH(floor(gp*9.)), h2=gH(floor(gp*9.)+41.), n1=gN(gp*.055), n2=gN(gp*.31+7.);
     transformed.y*=mix(.62,1.42,n1*.45+n2*.35+h1*.2)*(h2>.94?1.45:1.); { float la=h2*6.283; transformed.xz+=vec2(cos(la),sin(la))*aT*aT*(.10+.34*h1*h1); }`)
    .replace("#include <color_vertex>",`#include <color_vertex>
   #ifdef USE_INSTANCING
   { vec2 gp=instanceMatrix[3].xz; float h1=gH(floor(gp*9.)), h2=gH(floor(gp*9.)+41.), n1=gN(gp*.055), n3=gN(gp*.021+19.), tl=step(.86*length(instanceMatrix[0].xyz),length(instanceMatrix[1].xyz));
     vec3 k=mix(vec3(1.02,.96,.88),vec3(.98,1.0,1.10),smoothstep(.34,.68,n1+.45*(h1-.5))); k=mix(k,vec3(.88,.72,.62),.85*step(.90,h2)); k=mix(k,vec3(.80,.95,.74),.75*smoothstep(.62,.80,n3)*step(h1,.7));
     k*=.70+.42*h1; k=mix(vec3(1.),k,.55+.45*tl); k*=mix(vec3(.60,.62,.50),vec3(1.08,1.05,1.),smoothstep(0.,.62,uv.y)); vColor.rgb*=k; }
   #endif`);
   sh.fragmentShader=sh.fragmentShader.replace("#include <alphatest_fragment>","{ float a=texelColor.a; vec2 tx=vUv*1024.; float ml=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))))); a=mix(clamp((a-.33)/max(fwidth(a),.004)+.5,0.,1.),min(1.,a*(1.3+.2*ml)),min(1.,ml*.8)); if(a<.03) discard; diffuseColor.a=a; }"); }; m.needsUpdate=true; };
})();
PV.GRASS=[1.32,1.20,1.08];
