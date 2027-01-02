"use strict";
/* ============ 画質「PV」の自車の外板 ============
 映像と同じ塗り分け・モジュール・黒い封止材・デカールの絵を、実車の外形 (js/data/vehicle-mesh-private.bin) に位置で貼る。
 絵は非公開: js/data/vehicle-mesh-private.pv-*.webp (コミットしない。.gitignore 済み)。
 絵か外形のどちらかが無い端末では、ほかの画質と同じ車体のまま */
const PVCar={
 st:"", u:null, lm:{value:[0,1,2,3].map(()=>new THREE.Vector4())}, S:"js/data/vehicle-mesh-private.pv-",
 use(){ return this.st==="ok"&&PV.on(); },
 load(){ if(this.st) return; this.st="load"; const T=(n,srgb)=>new Promise((ok,ng)=>PVZ.load(this.S+n,PV.V,t=>{ if(srgb) t.encoding=THREE.sRGBEncoding; t.anisotropy=16; ok(t); },ng));
  Promise.all([T("side",1),T("top",1),T("seal"),T("tilt")]).then(([a,b,c,d])=>{ this.u={uYs:{value:a},uYt:{value:b},uYk:{value:c},uYn:{value:d}}; this.st="ok"; YataMesh.load();   /* 外形がまだなら読む (読めたら車を作り直す) */
   if(PV.on()&&YataMesh.ready()) this.rebuild(); }).catch(()=>{ this.st="none"; if(PVCab.on()) this.rebuild(); }); },   /* 実車の外形と塗装の絵が無い端末: 公開用の車体に運転席だけを付ける */
 /* 位置 → 絵の座標。絵の範囲は、外形の縦横に 5 mm ほどの余白を足して 1 cm 単位に切り上げたもの (tools で描いた範囲と同じ)。値は手元の外形から求め、ここには書かない */
 span(){ if(this._sp) return this._sp; const lo=[9,9,9], hi=[-9,-9,-9], G=YataMesh.data.G, up=v=>Math.ceil(v*100-1e-6)/100; for(const n of ["lower","upperPaint","deck"]){ const p=G[n]&&G[n].pos; if(p) for(let i=0;i<p.length;i+=3){ const x=Math.abs(p[i]), y=p[i+1], z=p[i+2]; if(x>hi[0]) hi[0]=x; if(n!=="deck"){ if(y<lo[1]) lo[1]=y; if(y>hi[1]) hi[1]=y; } if(z<lo[2]) lo[2]=z; if(z>hi[2]) hi[2]=z; } }
  const y0=-up(.005-lo[1]); return this._sp=new THREE.Vector4(up(hi[2]-lo[2]+.010),up(hi[0]+.005),y0,up(hi[1]+.005)-y0); },
 mat(yOff,zMin,side,cab){
  const m=new THREE.MeshPhysicalMaterial({color:0xffffff,roughness:.2,metalness:0,clearcoat:.6,clearcoatRoughness:.04,reflectivity:.5,envMapIntensity:1,side}); const u=this.u, o={value:new THREE.Vector2(yOff,zMin)};
  m.customProgramCacheKey=()=>"pvcar";
  m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,u,{uYo:o,uYe:{value:this.span()},uCb:{value:cab?cab.c:new THREE.Vector3()},uCr:{value:cab?cab.r:new THREE.Vector3()},uCk:PVCab.u.uCk,uCbOn:PVCab.u.uCbOn,uCe:PVCab.u.uCe,uLm:this.lm});
   sh.vertexShader="varying vec3 vYp; varying vec3 vYn;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvYp=position; vYn=normal;");
   sh.fragmentShader="uniform sampler2D uYs; uniform sampler2D uYt; uniform sampler2D uYk; uniform sampler2D uYn; uniform vec2 uYo; uniform vec4 uYe; uniform vec3 uCb; uniform vec3 uCr; uniform vec4 uCk; uniform float uCbOn; uniform vec3 uCe; uniform vec4 uLm[4]; uniform mat4 modelViewMatrix; uniform mat3 normalMatrix; varying vec3 vYp; varying vec3 vYn;\nfloat yUp, ySeal, yDust; vec2 yT;\n"+sh.fragmentShader
    .replace("#include <map_fragment>",`if(uCbOn>.5&&vYp.y>uCk.w-.05){ float t=(vYp.z-uCk.x)/uCk.y; if(t>0.&&t<.9&&abs(vYp.x)<uCk.z*(t<.45?sqrt(max(0.,1.-pow((.45-t)/.45,2.6))):1.-pow((t-.45)/.55,3.))) discard; }   /* 運転席から: キャノピーの下は開いている */
     float yL=(vYp.z-uYo.y+.005)/uYe.x; float un=normalize(vYn).y;
     yT=vec2(.5+vYp.x*.5/uYe.y,1.-yL); vec2 yS=vec2(yL,clamp((vYp.y-uYo.x-uYe.z)/uYe.w,.002,.998)*.5+(vYp.x<0.?.5:0.));
     yUp=smoothstep(.50,.60,un); vec2 gx=dFdx(yS), gy=dFdy(yS); if(abs(gx.y)>.2||abs(gy.y)>.2){ gx=vec2(0.); gy=vec2(0.); }
     vec4 yA=textureGrad(uYs,yS,gx,gy), yB=texture2D(uYt,yT); ySeal=texture2D(uYk,yT).r*yUp; vec3 yc=mix(pow(yA.rgb,vec3(2.2)),pow(yB.rgb,vec3(2.2)),yUp); yc=mix(yc,vec3(.0035),ySeal);
     { float hi=max(yc.r,max(yc.g,yc.b)), sat=(hi-min(yc.r,min(yc.g,yc.b)))/max(hi,1e-4), w=0.; for(int i=0;i<4;i++) if(uLm[i].w>0.) w=max(w,1.-smoothstep(uLm[i].w-.03,uLm[i].w,distance(vYp.xz,uLm[i].xz)));
      yc=mix(yc,vec3(.0035),w*yUp*smoothstep(.02,.06,hi)*(1.-smoothstep(.35,.60,sat))); }   /* 絵に写っている灯火 (白・灰) は消す。灯火はガラスの部品だけにする */
     yDust=smoothstep(.42,.10,vYp.y)*(1.-yUp)*.16*(.4+.6*fract(sin(dot(floor(vYp.zy*90.),vec2(12.9,78.2)))*43758.5)); yc=mix(yc,vec3(.30,.17,.09),yDust); yc*=1.-.93*smoothstep(-.25,-.9,un); { float bl=smoothstep(.0,.006,yc.b-yc.r)*yUp; yc=mix(yc,vec3(dot(yc,vec3(.3,.59,.11)))*vec3(.90,.96,1.14),bl*.88); }   /* 電池: 実物は黒に近い */
     if(uCbOn>.5&&vYp.z<uCk.x&&uCe.y+(vYp.y-uCe.y)*(uCk.x-uCe.z)/(vYp.z-uCe.z)<uCk.w+.002) yc=vec3(.0025);   /* 開口の下から見える鼻先の裏側 */ diffuseColor.rgb*=yc;`)
    .replace("#include <roughnessmap_fragment>","float roughnessFactor=mix(.20,.10,yUp)+yDust*.6+ySeal*.5;")
    .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
     { vec2 tl=texture2D(uYn,yT).rg-.5019608; normal=normalize(normal+normalMatrix*vec3(tl.x*.10,0.,-tl.y*.10)*yUp); }`)
    .replace("#include <clearcoat_normal_fragment_begin>","#include <clearcoat_normal_fragment_begin>\n#ifdef CLEARCOAT\n clearcoatNormal=mix(clearcoatNormal,normal,yUp);\n#endif")
    .replace("#include <lights_physical_fragment>",`#include <lights_physical_fragment>
     material.clearcoat*=1.-ySeal; material.specularColor*=mix(1.,.15,ySeal);`)
    .replace("#include <aomap_fragment>",`#include <aomap_fragment>
     reflectedLight.indirectSpecular=mix(reflectedLight.indirectSpecular,vec3(dot(reflectedLight.indirectSpecular,vec3(.3,.59,.11))),.40*yUp);   /* 空の映り込みの青を写真に合わせて控えめに */
     if(uCr.x>0.&&yUp>.5){ /* 上面に映るキャノピー: 反射の向きと、キャノピーの形に近い楕円体の交わり */
      vec3 rd=normalize(transpose(mat3(modelViewMatrix))*reflect(-normalize(vViewPosition),normal))/uCr, ro=(vYp-uCb)/uCr; float a=dot(rd,rd), b=dot(ro,rd), c=dot(ro,ro)-1., d=b*b-a*c;
      if(b<0.&&d>-.05) reflectedLight.indirectSpecular*=mix(1.,.16,smoothstep(-.02,.06,d/a)); }`);
  }; return m; },
 /* 絵や形が後から届いたとき、いま使っている車を作り直す (公道と Hidden Valley) */
 rebuild(){ if(P.shape!=="wadai") return; try{ if(typeof View!=="undefined"&&View.car&&View.scene) View.buildCar(); if(typeof Test!=="undefined"&&Test.active&&Test.car) Test.buildCar(); }catch(e){ console.error(e); } },
 /* 横のウインカーのレンズは、消えている間はデカールを隠さない */
 lens(car){ const u=car&&car.userData; if(PVCar.use()&&u&&u.yMesh) car.traverse(o=>{ const m=o.material; if(o.isMesh&&m&&!Array.isArray(m)&&!(m.userData&&m.userData.lens)&&(u.winkL.includes(m)||u.winkR.includes(m))){ m.transparent=true; m.opacity=0; o.onBeforeRender=()=>{ m.opacity=m.color.r>.6?1:0; }; } }); },
 /* 上面の灯火 (ガラスのレンズ) の位置を外板の座標で渡す。公道の車と Hidden Valley の車は同じ形なので共用 */
 lamps(car){ const u=car&&car.userData; if(!this.use()||!u) return; let hull=null; const L=[]; car.updateMatrixWorld(true); car.traverse(o=>{ const m=o.material; if(!o.isMesh||!m||Array.isArray(m)) return; if(!hull&&o.userData.upper&&m.customProgramCacheKey&&m.customProgramCacheKey()==="pvcar") hull=o; if(m===u.headMat||m.userData&&m.userData.lens) L.push(o); });
  this.lm.value.forEach((v,i)=>{ const o=L[i]; if(!hull||!o){ v.set(0,0,0,0); return; } o.geometry.computeBoundingBox(); const c=hull.worldToLocal(o.localToWorld(o.geometry.boundingBox.getCenter(new THREE.Vector3()))); v.set(c.x,c.y,c.z,.34); }); },
 fit(R){ if(!this.use()||!R||!R.group) return R;
  const D=YataMesh.data, of=YataMesh.offs(); let z0=9; for(const k of ["lower","upperPaint","deck"]) if(D.G[k]) for(let i=2,p=D.G[k].pos;i<p.length;i+=3) if(p[i]<z0) z0=p[i];
  let cab=null; if(R.canopy){ R.canopy.geometry.computeBoundingBox(); const b=R.canopy.geometry.boundingBox, q=b.getSize(new THREE.Vector3()), c=b.getCenter(new THREE.Vector3()); c.y=b.min.y; cab={c:c.add(R.canopy.position),r:new THREE.Vector3(q.x*.5,q.y,q.z*.5)}; }
  const F=this.mat(of.y,z0+of.z,THREE.FrontSide), B=this.mat(of.y,z0+of.z,THREE.DoubleSide,cab), hull=R.hull[0], cb=YataMesh.carbon(); F.clone=()=>this.mat(of.y,z0+of.z,THREE.DoubleSide);   /* 前輪のハッチ (yata-hatches.js) も同じ絵で作られる */
  R.hull[0].material=F; if(hull.geometry.attributes.color) hull.geometry.deleteAttribute("color");
  for(const o of R.group.children) if(o.isMesh&&o!==hull&&o.geometry.type==="BufferGeometry"&&o.material.colorWrite!==false&&o!==R.shadow) o.material=F;
  R.tilt.traverse(o=>{ if(o.isMesh&&o!==R.canopy&&o.userData.upper&&o.material!==cb&&!Array.isArray(o.material)&&o.material.colorWrite!==false) o.material=B; });
  return R; },
};
(function(){ const c=View.buildCar; View.buildCar=function(){ if(PV.on()) PVCar.load(); const r=c.call(this);
  PVCar.lens(this.car); PVCar.lamps(this.car);
  return r; };
 const b=YataMesh.build; YataMesh.build=function(Y,M){ return PVCar.fit(b.call(this,Y,M)); }; })();
