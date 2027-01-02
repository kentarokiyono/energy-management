"use strict";
/* ============ 画質「PV」の地面と路面 (materials.js に重ねる) ============
 土・乾いた地面・枯れ草・砕石の写真 (Poly Haven, CC0) を細かい絵に替え、草の地面には枯れ草の写真を使う。
 土の色・路面の色・白線・補修跡・濡れ方は元のまま (写真は「平均色で割った濃淡」だけを使う) */
(function(){
 const U={}, tex=(n)=>{ if(U[n]) return U[n]; const u=U[n]={value:null}, ok=()=>{ PVG.n++; if(PVG.n>=PVG.need) PVG.on.value=1; }, t=n.endsWith("-n")? new THREE.TextureLoader().load("assets/pv/"+n+".webp"+PV.V,ok) : PVZ.load("assets/pv/"+n,PV.V,ok); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; u.value=t; return u; };
 const PVG=window.PVG={on:{value:0},n:0,need:8};
 const all=()=>({uGOn:PVG.on,uGs:tex("soil"),uGd:tex("dry"),uGw:tex("straw"),uGsn:tex("soil-n"),uGdn:tex("dry-n"),uRc:tex("chip"),uRcn:tex("chip-n"),uGl:tex("lawn")});
 PVG.maps=all;
 const rep=(s,a,b)=>{ if(s.indexOf(a)<0){ console.warn("[pv] 置き換える所が見つからない: "+a.slice(0,60)); return s; } return s.replace(a,()=>b); };
 const L="vec3(.2126,.7152,.0722)";
 /* 細かい模様はカメラ近くの原点からの座標 (vPl) で、広いむらは世界の座標で計算する */
 const local=(sh,ground)=>{ sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec2 vPl;\n"+rep(sh.vertexShader,"vWPos=(modelMatrix*vec4(transformed,1.0)).xyz;","vWPos=(modelMatrix*vec4(transformed,1.0)).xyz; vPl=vWPos.xz-uPvO;");
  let f=sh.fragmentShader; if(ground) f=rep(f,"vec2 q=vWPos.xz;","vec2 q=vPl, qa=vWPos.xz;").replace(/\(q\*0?\.0(11|045|032|21)\b/g,"(qa*.0$1").replace(/\(q\+vec2\(37\.,11\.\)\)/g,"(qa+vec2(37.,11.))");
  f=f.replace(/vWPos\.xz(?!\*0?\.0|;|,)/g,"vPl").replace(/vec2 q=vPl, qa=vPl/,"vec2 q=vPl, qa=vWPos.xz"); sh.fragmentShader="varying vec2 vPl;\n"+f; };
 /* 地面 */
 const g0=makeGroundMaterial; makeGroundMaterial=function(){ const m=g0(); if(!PV.on()||!PHOTO.use()) return m; const p=m.onBeforeCompile, u=all(); m.customProgramCacheKey=()=>"pv_ground";
  m.onBeforeCompile=(sh,r)=>{ p.call(m,sh,r); for(const k of ["uGOn","uGs","uGd","uGw","uGsn","uGdn","uGl","uRc"]) sh.uniforms[k]=u[k]; let f=sh.fragmentShader;
   f=rep(f,"vec2 q=vWPos.xz;","vec2 q=vWPos.xz; { vec3 gF=cross(dFdx(vWPos),dFdy(vWPos)); q+=vWPos.y*vec2(2.3,1.9)*smoothstep(.5,.85,1.-abs(gF.y)/max(length(gF),1e-9)); }");   // 切り立った面 (縁石の側面・段差): 上から貼った写真が縦に伸びて縞になるのを防ぐ
   f=rep(f,"c=mix(vec3(dot(c,vec3(0.3,0.59,0.11))),c,0.80);","c=mix(vec3(dot(c,vec3(.3,.59,.11)))*mix(vec3(1.),vec3(1.06,.99,.90),uGOn),c,uGOn>.5?mix(.80,.56,smoothstep(3.,8.,c.r/max(c.b,1e-3))):.80);");   // 赤土: 内陸の強い赤だけ、写真の彩度まで落とす
   f=rep(f,"if(uPhOn>.5&&vCamD<230.&&apron<.99){",`if(uGOn>.5&&vCamD<700.&&apron<.99){
  vec2 r1=q/2.9, r2=mat2(.8,-.6,.6,.8)*q/8.3+vec2(.37,.11), r3=mat2(.6,.8,-.8,.6)*q/47.;
  float n0=1.-smoothstep(90.,240.,vCamD);
  bool fu=uPvL<1.5; vec3 a=pow(texture2D(uGs,r1).rgb,vec3(2.2)), b=pow(texture2D(uGd,r1*1.07+.5).rgb,vec3(2.2)); if(fu){ a=a*.58+pow(texture2D(uGs,r2).rgb,vec3(2.2))*.42; b=b*.58+pow(texture2D(uGd,r2+.3).rgb,vec3(2.2))*.42; }   // 軽い設定では重ねる回数を減らす
  float wb=smoothstep(.35,.65,gFbm(q*.021+vec2(5.,9.)));
  vec3 rr=mix(a/vec3(.2279,.0966,.0377),b/vec3(.3216,.1873,.0838),wb); rr=mix(vec3(dot(rr,vec3(.3,.59,.11))),rr,.55);
  vec3 w=pow(texture2D(uGw,r1*.83).rgb,vec3(2.2)); if(fu) w=w*.55+pow(texture2D(uGw,r2*.9).rgb,vec3(2.2))*.45; w/=vec3(.4335,.3106,.205); w=pow(max(w,0.),vec3(1.35));
  float far=dot(pow(texture2D(uGw,r3).rgb,vec3(2.2)),${L})/.329; if(fu) far*=mix(1.,dot(pow(texture2D(uGd,r3*.37+.4).rgb,vec3(2.2)),${L})/.208,.6);
  float hd=(1.-smoothstep(0.,.03,vVeg.a))*(1.-smoothstep(.11,.15,vMisc.y+vMisc.x+vMisc.z));   // 縁石・溝・舗装 (草も礫も無い所): コンクリートの細かい粒だけ
  float gl=smoothstep(1.02,1.22,vVeg.g/max(vVeg.r,1e-3))*smoothstep(.25,.6,vm);   // 緑の芝: 刈った芝の写真
  vec3 lw=vec3(1.); if(gl>0.){ lw=pow(texture2D(uGl,q/1.35).rgb,vec3(2.2)); if(fu) lw=lw*.6+pow(texture2D(uGl,r2*2.6).rgb,vec3(2.2))*.4; lw/=vec3(.30); lw=mix(lw,vec3(1.),.42);
  float mw=gFbm(q*.19+3.)*.6+gVn(q*.9)*.4; lw*=mix(vec3(1.10,1.0,.80),vec3(.86,.98,1.0),smoothstep(.3,.7,mw)); }
  w=mix(w,lw,gl); rr=mix(rr,w,vm*.85);
  /* 草の地面: 株と株の間に土が見え、株の陰が落ちる。色は枯れた株・白く退色した株・まだ青い所のまだら。離れるほど大きいむらへ移す */
  { float gv=vm*(1.-gl)*(1.-hd); if(gv>.02){ vec2 fq=fwidth(q); float fw=max(fq.x,fq.y), k1=1.-smoothstep(.22,.75,fw), k2=1.-smoothstep(1.6,5.,fw);
    float p1=gVn(q*.115+31.), p2=gVn(q*.37+11.), bare=smoothstep(.50,.74,p1*.55+p2*.45)*k2*gv;                       // 数 m の土の見える所
    float t0=gVn(q*1.15)*.62+gVn(q*2.9+5.)*.38, t1=0.; if(fu&&k1>.01) t1=gVn((q+uPhSun.xz*.42)*1.15)*.62+gVn((q+uPhSun.xz*.42)*2.9+5.)*.38;   // 株の陰は、軽い設定では省く
   
    float cl=smoothstep(.47,.64,t0), sd=smoothstep(.47,.64,t1)*(1.-cl);
    float lm=dot(c,vec3(.3,.59,.11)); vec3 straw=lm*mix(vec3(1.34,1.0,.60),vec3(1.16,1.02,.80),smoothstep(.35,.7,gVn(q*.052+3.))); straw=mix(straw,lm*vec3(1.02,1.05,.62),.55*smoothstep(.62,.8,gVn(q*.021+17.)));
    vec3 g=mix(c,straw,.72); g*=mix(1.,mix(.80,1.20,cl)*(1.-.42*sd),k1*(.45+.55*smoothstep(14.,55.,vCamD)));
    g*=mix(1.,.80+.40*gVn(q*.19+7.),k2); vec3 soil=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11))),.12)*.94;
    c=mix(c,mix(g,soil,bare*.80),gv); } }
  if(hd>0.){ float cc=dot(pow(texture2D(uRc,q/.9).rgb,vec3(2.2)),vec3(.2126,.7152,.0722))/.0564; rr=mix(rr,vec3(1.+.30*(cc-1.))*(.86+.26*gFbm(q*.6)),hd); } far=mix(far,1.,max(hd,gl*.7)); if(hd>0.){ c=mix(c,diffuseColor.rgb,hd); }
  c*=mix(vec3(1.),clamp(rr,.18,2.4),n0)*mix(1.,clamp(far,.35,1.7),.35+.35*smoothstep(60.,240.,vCamD));
  if(vCamD<150.&&uPhSun.y>0.){
   vec3 nt=normalize(mix(texture2D(uGsn,r1).xyz*2.-1.,texture2D(uGdn,r1*1.07+.5).xyz*2.-1.,wb)*vec3(1.9,1.9,1.));
   vec3 L=normalize(uPhSun), nw=normalize(vec3(nt.x,nt.z,-nt.y)); float sh2=clamp(max(dot(nw,L),0.)/max(L.y,.25),.35,1.8);
   c*=mix(1.,sh2,(.85-.45*vm)*(1.-max(hd,gl*.8))*smoothstep(0.,.12,L.y)*(1.-smoothstep(40.,150.,vCamD))); }
 } else if(uPhOn>.5&&vCamD<230.&&apron<.99){`);
   sh.uniforms.uPvL=PV.u.uPvL; sh.fragmentShader="uniform float uPvL; uniform sampler2D uGl; uniform sampler2D uRc; uniform float uGOn; uniform sampler2D uGs; uniform sampler2D uGd; uniform sampler2D uGw; uniform sampler2D uGsn; uniform sampler2D uGdn;\n"+f; local(sh,true); }; return m; };
 /* 路面: チップシール (細かい砕石を敷き詰めた舗装) */
 const r0=makeRoadMaterial; makeRoadMaterial=function(kind){ const m=r0(kind); if(!PV.on()||!PHOTO.use()||m.userData.gfx!=="pbr") return m; const p=m.onBeforeCompile, u=all(), RU=kind==="rural"; m.customProgramCacheKey=()=>"pv_road_"+kind;
  m.onBeforeCompile=(sh,r)=>{ p.call(m,sh,r); for(const k of ["uGOn","uRc","uRcn"]) sh.uniforms[k]=u[k]; let f=sh.fragmentShader;
   f=rep(f,"roadGrain=mix(1.,clamp(pl/.0576,.28,2.3)",`if(uGOn>.5){ vec2 cq=vWPos.xz/${RU?"1.05":".62"}; float cp=dot(pow(texture2D(uRc,cq).rgb,vec3(2.2)),${L}); float cfd=1.; if(uPvL>1.5) cfd=1.-.75*smoothstep(9.,34.,roadDist); if(uPvL<1.5) cp=cp*.6+dot(pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*cq*.53+.3).rgb,vec3(2.2)),${L})*.4; pl=mix(.0576,pl,.45)*pow(mix(1.,cp/.0564,cfd),${RU?"1.25":".7"}); }
  roadGrain=mix(1.,clamp(pl/.0576,.28,2.3)`);
   f=rep(f," vec4 roadSample=texture2D(normalMap,rUv);",` vec4 roadSample=texture2D(normalMap,rUv);
 if(uGOn>.5){ float cd=1.-smoothstep(10.,55.,length(vWPos-cameraPosition)); vec2 dn=texture2D(uRcn,vWPos.xz/${RU?"1.05":".62"}).xy-.5; roadSample.xy=.5+(roadSample.xy-.5)*.35+dn*${RU?".95":".5"}*cd*(1.-.7*roadPaint); }`);
   if(!RU){ f=rep(f," // 舗装の打ち替えの区間"," if(uGOn>.5) diffuseColor.rgb=mix(diffuseColor.rgb*vec3(1.72,1.66,1.55)+vec3(.006,.0055,.005),diffuseColor.rgb,roadPaint);\n // 舗装の打ち替えの区間"); }
   f=rep(f,"*(.32-.12*clamp(roadGrain,.45,1.55));","*(.32-.12*clamp(roadGrain,.45,1.55))*(uGOn>.5?.38:1.);");
   f=rep(f,"roughnessFactor=mix(roughnessFactor,.46,roadTar);","roughnessFactor=mix(roughnessFactor,uGOn>.5?.74:.46,roadTar);");
   f=rep(f,"roughnessFactor=mix(roughnessFactor,.54,.67*roadWear);","roughnessFactor=mix(roughnessFactor,uGOn>.5?.80:.54,.67*roadWear);");
   sh.uniforms.uPvL=PV.u.uPvL; sh.fragmentShader="uniform float uPvL; uniform float uGOn; uniform sampler2D uRc; uniform sampler2D uRcn;\n"+f; local(sh,false); }; return m; };
 /* 休憩所などの砂利の敷地 (平らな 1 色の板だった所): 砕石の写真と、でこぼこに欠けた縁 */
 PVG.pad=(hex,hx,hz,lawn)=>{ const soft=lawn===3, m=new THREE.MeshLambertMaterial(soft?{color:hex,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}:{color:hex}), u=all(); m.customProgramCacheKey=()=>"pv_pad"+(lawn||0); const H={value:new THREE.Vector2(hx,hz)};
  m.onBeforeCompile=sh=>{ for(const k of ["uGOn","uGs","uRc","uGl","uGw"]) sh.uniforms[k]=u[k]; sh.uniforms.uPadH=H; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPd; varying vec3 vPw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPd=position; vPw=(modelMatrix*vec4(position,1.)).xyz; vPw.xz-=uPvO;");
   sh.fragmentShader="uniform float uGOn; uniform sampler2D uGs; uniform sampler2D uRc; uniform sampler2D uGl; uniform sampler2D uGw; uniform vec2 uPadH; varying vec3 vPd; varying vec3 vPw;\n"+GLSL_NOISE+sh.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
    { vec2 q=vPw.xz, e2=uPadH-abs(vPd.xz); float e=min(e2.x,e2.y); float eg=gFbm(q*.31)*${soft?"6.5":"3.4"}+gVn(q*2.3)*.5-.6; ${soft?"float ea=smoothstep(eg,eg+3.2,e+(gVn(q*5.1)-.5)*1.6); if(ea<.01) discard; diffuseColor.a*=ea;":"if(e<eg) discard;"}
      if(uGOn>.5){ vec3 a=pow(texture2D(uGs,q/2.7).rgb,vec3(2.2))/vec3(.2279,.0966,.0377)*.55+pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*q/1.7).rgb,vec3(2.2))/vec3(.081,.0515,.0325)*.45; a=mix(vec3(dot(a,vec3(.3,.59,.11))),a,.4); ${lawn===1?"a=mix(pow(texture2D(uGl,q/1.35).rgb,vec3(2.2))/.30,pow(texture2D(uGw,mat2(.8,-.6,.6,.8)*q/3.1).rgb,vec3(2.2))/vec3(.4335,.3106,.205)*vec3(1.25,1.02,.8),smoothstep(.42,.68,gFbm(q*.12+gVn(q*.6)*.2)));":lawn===2?"{ float cp=dot(pow(texture2D(uRc,q/.8).rgb,vec3(2.2)),vec3(.2126,.7152,.0722))/.0564; a=vec3(mix(1.,cp,.8)); }":""}
       diffuseColor.rgb*=clamp(a,.2,2.2)*(.78+.4*gFbm(q*.07)); } }`); }; return m; };
 /* 家の庭の芝 (props.js の "lawn" の束) */
 { const g=SceneMats.get; SceneMats.get=function(n){ if(n!=="lawn") return g.call(this,n); if(this._m.lawn) return this._m.lawn; const m=PVG.pad(0xffffff,1e6,1e6,1); m.vertexColors=true; return this._m.lawn={mat:m,cast:false}; }; }
 /* 川床の砂: 砂粒と浅い風紋・増水の跡の帯。頂点の色の 4 番目 = 砂の濃さ (縁は土と草へまだらに消える) */
 PVG.sand=()=>{ if(PVG._s) return PVG._s; const m=PVG._s=new THREE.MeshLambertMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4}), u=all(); m.customProgramCacheKey=()=>"pv_sand";
  m.onBeforeCompile=sh=>{ for(const k of ["uGOn","uGd","uRc"]) sh.uniforms[k]=u[k]; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPw=(modelMatrix*vec4(position,1.)).xyz; vPw.xz-=uPvO;");
   sh.fragmentShader="uniform float uGOn; uniform sampler2D uGd; uniform sampler2D uRc; varying vec3 vPw;\n"+GLSL_NOISE+sh.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
    { vec2 q=vPw.xz; float n=gFbm(q*.16), n2=gFbm(q*.9+5.); float a=smoothstep(.20,.60,diffuseColor.a+(gFbm(q*.42)-.47)*.85+(gVn(q*3.3)-.5)*.16); if(a<.01) discard; diffuseColor.a=a;
     if(uGOn>.5){ vec3 s=pow(texture2D(uGd,q/2.9).rgb,vec3(2.2))/vec3(.3216,.1873,.0838); s=vec3(dot(s,vec3(.3,.59,.11))); float cp=dot(pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*q/1.3).rgb,vec3(2.2)),${L})/.0564;
      diffuseColor.rgb*=mix(vec3(1.),clamp(s,.3,1.8),.45)*mix(1.,clamp(cp,.3,2.),.22*smoothstep(.45,.65,n2))*(.72+.55*n)*(1.-.16*smoothstep(.55,.72,n2)); } }`); }; return m; };
 /* 単色に粒の模様だけの舗装 (Hidden Valley のコース・ピット・通路など): 砕石の写真と大きな染みを、世界の座標で重ねる */
 PVG.grit=(m,tint)=>{ if(m.userData.grit) return m; m.userData.grit=true; const u=all(), p=m.onBeforeCompile; m.customProgramCacheKey=()=>"pv_grit"+(tint?1:0)+(p===THREE.Material.prototype.onBeforeCompile?0:1);
  m.onBeforeCompile=(sh,r)=>{ if(p) p.call(m,sh,r); sh.uniforms.uGOn=u.uGOn; sh.uniforms.uRc=u.uRc; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPw=(modelMatrix*vec4(position,1.)).xyz; vPw.xz-=uPvO;");
   sh.fragmentShader="uniform float uGOn; uniform sampler2D uRc; varying vec3 vPw;\n"+GLSL_NOISE+sh.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
    if(uGOn>.5){ vec2 q=vPw.xz; float cp=(dot(pow(texture2D(uRc,q/.7).rgb,vec3(2.2)),${L})*.6+dot(pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*q/1.7).rgb,vec3(2.2)),${L})*.4)/.0564; float n=gFbm(q*.08), n2=gFbm(q*.5+7.); diffuseColor.rgb*=mix(1.,cp,mix(.6,.24,smoothstep(.10,.28,diffuseColor.g)))*(.82+.34*n)*(1.-.20*smoothstep(.56,.74,n2))${tint?"*vec3(1.42,1.30,1.12)":""}; }`); }; m.needsUpdate=true; return m; };
 PVG.scene=sc=>{ const d=detailTex(); sc.traverse(o=>{ if(o.isMesh&&!Array.isArray(o.material)&&o.material.isMeshLambertMaterial&&o.material.map===d&&!o.material.userData.uniforms) PVG.grit(o.material); }); };
 if(typeof HV!=="undefined"){ const a0=HV.asphMat; HV.asphMat=function(o){ const m=a0.call(this,o); return PV.on()&&PHOTO.use()? PVG.grit(m,true) : m; }; }
 /* CS の敷地 (道に沿った 1 色の帯だった所): 色ごとに、アスファルトか締まった砂利の写真 */
 PVG.yard=()=>{ if(PVG._y) return PVG._y; const m=PVG._y=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1}), u=all(); m.customProgramCacheKey=()=>"pv_yard";
  m.onBeforeCompile=sh=>{ for(const k of ["uGOn","uGs","uGd","uRc"]) sh.uniforms[k]=u[k]; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPw;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPw=(modelMatrix*vec4(position,1.)).xyz; vPw.xz-=uPvO;");
   sh.fragmentShader="uniform float uGOn; uniform sampler2D uGs; uniform sampler2D uGd; uniform sampler2D uRc; varying vec3 vPw;\n"+GLSL_NOISE+sh.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
    if(uGOn>.5){ vec2 q=vPw.xz; vec3 c=diffuseColor.rgb; float red=smoothstep(1.2,1.5,c.r/max(c.g,1e-3)); c=mix(vec3(dot(c,vec3(.3,.59,.11))),c,mix(1.,.70,red)); mat2 R=mat2(.8,-.6,.6,.8);
     vec3 s1=pow(texture2D(uGs,q/2.7).rgb,vec3(2.2))/vec3(.2279,.0966,.0377)*.6+pow(texture2D(uGd,R*q/4.3).rgb,vec3(2.2))/vec3(.3216,.1873,.0838)*.4; s1=mix(vec3(dot(s1,vec3(.3,.59,.11))),s1,.45);
     float a1=(dot(pow(texture2D(uRc,q/.8).rgb,vec3(2.2)),${L})*.6+dot(pow(texture2D(uRc,R*q/1.9).rgb,vec3(2.2)),${L})*.4)/.0564;
     float n=gFbm(q*.06), n2=gFbm(q*.45+7.); vec3 as=c*.80*mix(1.,a1,.55)*(.80+.34*n)*(1.-.22*smoothstep(.56,.72,n2)); vec3 gr=c*clamp(s1,.2,2.2)*(.78+.42*n)*mix(1.,a1,.25);
     diffuseColor.rgb=mix(as,mix(gr,gr*vec3(1.10,1.05,.97),smoothstep(.45,.7,n2)),red); }`); }; return m; };
 const g1=SceneMats.get; SceneMats.get=function(n){ if(n.startsWith("road_")){ const d=this._m[n]; if(d&&!!d.mat.userData.pv!==PV.on()) delete this._m[n]; const r=g1.call(this,n); r.mat.userData.pv=PV.on(); return r; } return g1.call(this,n); };
})();
