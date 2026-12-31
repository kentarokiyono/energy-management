"use strict";
/* ============ 画質「PV」の人 ============
 箱と多面体の人の代わりに、服を着た人の立体 (7 種類) を同じ場所・同じ向き・同じ服の色で置く。
 ・形は MakeHuman の基本の体 (CC0) から作ったもの (assets/pv/people.bin)。細かさは 3 段 (約 16 m / 48 m / その先)
 ・立つ・座る・歩く・押すの姿勢は 19 本の骨 (js/render/pv-rig.js) で作り、骨の行列を 1 人 1 行の絵 (float) で渡して頂点の計算で曲げる
 ・歩く人の道筋・速さ・当たり判定は street-life.js のまま */
const PVP={
 st:"", M:null, nodes:new Set(), dirty:false, _p:new THREE.Vector3(1e9,0,0), live:[],
 SKY:{}, FAR:420,
 load(){ if(this.st) return this._pr; this.st="load"; const G=n=>fetch("assets/pv/"+n+PV.V).then(r=>{ if(!r.ok) throw new Error(n+" "+r.status); return n.endsWith(".json")?r.json():r.arrayBuffer(); });
  return this._pr=Promise.all([G("people.json"),G("people.bin")]).then(([m,b])=>{ this.build(m,b); this.st="ok"; }).catch(e=>{ this.st="ng"; console.error("[pv] 人のデータが読めません",e); }); },
 build(m,b){ this.M=m; m.forEach((e,i)=>{ e.i=i; e.pc=new THREE.Color(...e.pants); e.geo=e.lod.map(L=>{ let o=L.off; const n=L.nv, g=new THREE.BufferGeometry(), I8=k=>new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(new Int8Array(b.slice(k,k+n*4)),4),3,0,true);
   g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(b,o,n*3),3)); o+=n*12; g.setAttribute("normal",I8(o)); o+=n*4; g.setAttribute("pvC",new THREE.BufferAttribute(new Uint8Array(b,o,n*4),4,true)); o+=n*4; g.setAttribute("pvI",new THREE.BufferAttribute(new Uint8Array(b,o,n*4),4)); o+=n*4; g.setAttribute("pvW",new THREE.BufferAttribute(new Uint8Array(b,o,n*4),4,true)); o+=n*4;
   g.setIndex(new THREE.BufferAttribute(new Uint16Array(b,o,L.ni),1)); g.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.9,0),1.6); return g; }); }); },
 V_:`attribute vec4 pvC; attribute vec4 pvI; attribute vec4 pvW; attribute vec2 iR; uniform highp sampler2D uPvB;
  void pvBend(inout vec3 p,inout vec3 n){ vec4 A=vec4(0.),B=vec4(0.),C=vec4(0.); int y=int(iR.x+.5); float t=0.;
   for(int k=0;k<3;k++){ float w=pvW[k]; if(w<=0.) continue; int x=int(pvI[k]+.5)*3; A+=w*texelFetch(uPvB,ivec2(x,y),0); B+=w*texelFetch(uPvB,ivec2(x+1,y),0); C+=w*texelFetch(uPvB,ivec2(x+2,y),0); t+=w; }
   vec4 q=vec4(p,1.); p=vec3(dot(A,q),dot(B,q),dot(C,q))/max(t,1e-3); n=normalize(vec3(dot(A.xyz,n),dot(B.xyz,n),dot(C.xyz,n))+vec3(0.,1e-6,0.)); if(pvC.a>.03&&pvC.a<.08&&mod(iR.y,2.)<.5) p=vec3(0.); if(pvC.a>.85&&pvC.a<.95&&iR.y<1.5) p=vec3(0.); }`,
 /* チームのポロシャツ (和歌山大学ソーラーカープロジェクト): 前立て・ボタン・胸ポケットの縫い目と、背中・胸・袖のプリント。もとの姿勢の座標で貼る。
    プリントの絵 (assets/pv/team-shirt-private.png) は公開しない。無いときは無地のオレンジ */
 SH_:`uniform sampler2D uPvS; uniform vec4 uPvT; varying vec4 vPvT;
  vec4 pvPr(vec2 c,vec2 q,float w,float h,vec4 r){ vec2 u=(q-c)/vec2(w,h)+.5; vec2 e=min(u,1.-u); if(min(e.x,e.y)<=0.) return vec4(0.); return texture2D(uPvS,r.xy+u*r.zw); }
  void pvShirt(inout vec3 col){ if(vPvT.z<.5) return; vec3 P=vec3(vPvO.x,vPvO.y-uPvT.x,vPvO.z)/uPvT.w; float w=max(fwidth(P.x)+fwidth(P.y),.0006), k=1.-smoothstep(.0035,.012,w); vec4 t=vec4(0.);
   if(vPvT.x<.42){ if(vPvT.w<-.02) t=pvPr(vec2(0.,-.185),vec2(-P.x,P.y),.296,0.4134,vec4(0.00391,0.01953,0.69922,0.97656));
     else if(vPvT.w>.02){ t=P.x<0.? pvPr(vec2(-.100,-.072),P.xy,.128,0.0455,vec4(0.71094,0.89551,0.28320,0.10059)) : pvPr(vec2(.100,-.068),P.xy,.128,0.0305,vec4(0.71094,0.81250,0.28320,0.06738));
      float a=abs(P.x), l=0.; if(P.y>-.150){ l=max(l,1.-smoothstep(.0008,.0014+w,abs(a-.0165))); } if(a<.0165) l=max(l,max(1.-smoothstep(.0008,.0014+w,abs(P.y+.150)),.6*(1.-smoothstep(.0006,.0012+w,abs(P.y+.138)))));
      vec2 q=vec2(P.x-.102,P.y+.168); float b=.062-.016*(1.-abs(q.x)/.041); float d=max(abs(q.x)-.041,max(q.y-.056,-q.y-.062+.016*abs(q.x)/.041)); l=max(l,1.-smoothstep(.0008,.0014+w,abs(d))); if(d<0.) l=max(l,.6*(1.-smoothstep(.0006,.0012+w,abs(q.y-.036))));
      col*=1.-.38*l*k; float bt=min(length(P.xy-vec2(0.,-.018)),length(P.xy-vec2(0.,-.075))); col=mix(col,vec3(.62,.58,.54)*vPvT.y,(1.-smoothstep(.0045,.0052+w*.5,bt))*k); } }
   else if(P.x<0.){ t=pvPr(vec2(uPvT.y,-.088),P.zy,.104,0.0330,vec4(0.71094,0.70312,0.28320,0.08984)); if(t.a<.02) t=pvPr(vec2(uPvT.y,-.134),P.zy,.050,0.0527,vec4(0.71094,0.48535,0.19531,0.20605)); }
   else t=pvPr(vec2(-uPvT.y,-.112),vec2(-P.z,P.y),.072,0.0480,vec4(0.71094,0.34668,0.19043,0.12695));
   col=mix(col,pow(t.rgb,vec3(2.2))*.86*vPvT.y,t.a); }`,
 shirtTex(){ if(this._sh) return this._sh; const b=new THREE.DataTexture(new Uint8Array(4),1,1,THREE.RGBAFormat); b.needsUpdate=true; const u=this._sh={value:b}; new THREE.TextureLoader().load("assets/pv/team-shirt-private.png"+PV.V,t=>{ t.anisotropy=8; t.generateMipmaps=true; t.minFilter=THREE.LinearMipmapLinearFilter; u.value=t; },undefined,()=>{}); return u; },
 /* 骨の行列の表: 1 行に 1 人 (19 本 × 3 マス) */
 bank(h){ const a=new Float32Array(57*4*h), t=new THREE.DataTexture(a,57,h,THREE.RGBAFormat,THREE.FloatType); t.minFilter=t.magFilter=THREE.NearestFilter; t.generateMipmaps=false; t.needsUpdate=true; return {a,h,n:0,u:{value:t},mats:{}}; },
 grow(B,h){ if(h<=B.h) return; let H=B.h; while(H<h) H*=2; const N=this.bank(H); B.u.value.dispose(); B.a=N.a; B.h=H; B.u.value=N.u.value; },
 mat(e,depth,B){ const k=e.i+(depth?"_d":"_c"); if(B.mats[k]) return B.mats[k]; const u={uPvB:B.u}, self=this, J=e.J; if(!depth){ u.uPvS=this.shirtTex(); const k=e.H/1.75; u.uPvT={value:new THREE.Vector4(J.shoulder[1],(J.shoulder[2]+(J.elbow[2]-J.shoulder[2])*.4)/k,0,k)}; }
  const m=depth? new THREE.MeshDepthMaterial({depthPacking:THREE.RGBADepthPacking,side:THREE.DoubleSide}) : new THREE.MeshPhongMaterial({color:0xffffff,specular:0x0b0b0b,shininess:18,side:THREE.DoubleSide});
  if(!depth) m.extensions={derivatives:true}; m.customProgramCacheKey=()=>"pvpeople"+(depth?"_d":"_c");
  m.onBeforeCompile=sh=>{ Object.assign(sh.uniforms,u);
   if(depth) sh.vertexShader=self.V_+"\n"+sh.vertexShader.replace("#include <begin_vertex>","vec3 transformed=position, pvN=vec3(0.,1.,0.); pvBend(transformed,pvN);");
   else { sh.vertexShader="attribute vec3 iS; attribute vec3 iT; attribute vec3 iH; varying vec3 vPvK; varying vec4 vPvO; varying vec4 vPvT;\n"+self.V_+"\n"+sh.vertexShader.replace("#include <beginnormal_vertex>","vec3 pvP=position; vec3 objectNormal=normal; pvBend(pvP,objectNormal);").replace("#include <begin_vertex>","vec3 transformed=pvP; vPvK=pvC.rgb*pvC.rgb*(pvC.a>.75? iS : pvC.a>.25? iT : pvC.a>.08? iH : vec3(1.)); vPvO=vec4(position,step(.25,pvC.a)); { float a=0.; for(int k=0;k<3;k++){ int b=int(pvI[k]+.5); if(b==6||b==10) a+=pvW[k]; } vPvT=vec4(a,pvC.r*pvC.r,iR.y>1.5&&pvC.a>.97?1.:0.,normal.z); }");
    sh.fragmentShader=`varying vec3 vPvK; varying vec4 vPvO;
     ${self.SH_}
     float pvh(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
     float pvn(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(pvh(i),pvh(i+vec3(1,0,0)),f.x),mix(pvh(i+vec3(0,1,0)),pvh(i+vec3(1,1,0)),f.x),f.y),mix(mix(pvh(i+vec3(0,0,1)),pvh(i+vec3(1,0,1)),f.x),mix(pvh(i+vec3(0,1,1)),pvh(i+vec3(1,1,1)),f.x),f.y),f.z); }\n`+sh.fragmentShader
     .replace("#include <map_fragment>","diffuseColor.rgb*=vPvK; pvShirt(diffuseColor.rgb);")
     .replace("#include <normal_fragment_maps>",`if(vPvO.w>.5){ float k=1.-smoothstep(9.,20.,length(vViewPosition)); if(k>0.){ vec3 q=vPvO.xyz; float a=pvn(q*vec3(15.,8.,15.)+pvn(q*6.)*1.6), a2=pvn(q*vec3(31.,14.,31.)+7.+a); float h=(a*.0085+a2*.0032+pvn(q*vec3(70.,50.,70.))*.0006)*k; diffuseColor.rgb*=1.-(1.-a*.6-a2*.4)*.20*k;
       vec3 dx=dFdx(-vViewPosition), dy=dFdy(-vViewPosition), R1=cross(dy,normal), R2=cross(normal,dx); float dt=dot(dx,R1); vec3 g=sign(dt)*(dFdx(h)*R1+dFdy(h)*R2); normal=normalize(abs(dt)*normal-clamp(g,-abs(dt)*.8,abs(dt)*.8)); } }`); } };
  return B.mats[k]=m; },
 /* 1 人分: 立ち姿は種 (seed) で選ぶ */
 one(x,y,z,ry,shirt,seed,o={}){ const r=k=>{ const v=Math.sin(seed*91.7+k*47.3+x*3.17+z*5.31)*43758.5453; return v-Math.floor(v); }, c=new THREE.Color(shirt).convertSRGBToLinear(), g=.80+.22*r(1);
  const p={x,y,z,ry,k:Math.floor(r(2)*7),s:o.s||(.97+.06*r(3)),S:[c.r*g+.012,c.g*g+.012,c.b*g+.012],T:null,w:o.w||null,ph:0,r,B:null};
  { const v=r(12); p.Hc=v<.34?p.S.map(k=>k*.8+.01):[[.022,.03,.06],[.62,.60,.55],[.36,.29,.19],[.03,.03,.032],[.30,.03,.03]][Math.floor((v-.34)/.66*4.99)]; }
  p.T=r(5)<.45?null:[[.045,.05,.075],[.20,.165,.115],[.03,.031,.035],[.10,.105,.115],[.27,.235,.185]][Math.floor(r(8)*5)];
  if(o.team){ p.team=true; p.k=[1,4,5,1,4,0][Math.floor(r(2)*5.99)]; const g=.94+.10*r(1); p.S=[.80*g,.128*g,.022*g]; p.T=[[.035,.038,.048],[.05,.055,.075],[.03,.031,.034]][Math.floor(r(8)*2.99)]; }   // チームの人は学生
  if(o.sit) p.sit=o.sit; else if(!o.w){ const u=r(9), K=o.crowd? [[.40,""],[.62,"clap"],[.72,"wave"],[.82,"phone"],[.92,"cross"],[1,"hips"]] : [[.50,""],[.62,"hips"],[.76,"cross"],[.86,"phone"],[.92,"behind"],[1,"talk"]]; p.kind=K.find(q=>u<q[0]||q[0]===1)[1]; }
  return p; },
 /* 姿勢 → 骨の行列 (動かない人は 1 度だけ) */
 pose(p){ const e=this.M[p.k], J=e.J; if(p.w||p.P||!p.B){ const P=p.P||(p.w? PVRig.walk(J,p.wph,p.wam) : p.sit? PVRig.sit(J,p.sit/p.s,p.r) : PVRig.stand(J,p.kind,p.r)); p.ph=P.phone||0; p.B=PVRig.write(PVRig.solve(J,P),p.B||new Float32Array(228)); } return p.B; },
 rec(bs,p){ (bs.pvh||(bs.pvh=[])).push(p); },
 attach(grp,list){ this.load(); const N={grp,list}; const m=N.mark=new THREE.Object3D(); m.name="pv-people"; m.userData.pvN=N; grp.add(m); this.nodes.add(N); this.dirty=true; },
 /* 1 組のまとまり (種類 × 細かさ) */
 set(par,e,l,max,old,B){ if(old) this.drop(old); const m=new THREE.InstancedMesh(e.geo[l].clone(),this.mat(e,false,B),0), im=new THREE.InstancedBufferAttribute(new Float32Array(max*16),16), at={im,iR:2,iS:3,iT:3,iH:3}; m.instanceMatrix=im; for(const k of ["iR","iS","iT","iH"]){ at[k]=new THREE.InstancedBufferAttribute(new Float32Array(max*at[k]),at[k]); m.geometry.setAttribute(k,at[k]); }
  for(const k in at) at[k].setUsage(THREE.DynamicDrawUsage); m.customDepthMaterial=this.mat(e,true,B); m.castShadow=m.receiveShadow=true; m.frustumCulled=false; m.raycast=()=>{}; par.add(m); return {m,at,max,n:0,B}; },
 drop(I){ if(I.m.parent) I.m.parent.remove(I.m); I.m.geometry.dispose(); if(I.B!==this.B0){ for(const k in I.B.mats) I.B.mats[k].dispose(); I.B.mats={}; I.B.u.value.dispose(); } },
 _m:new THREE.Matrix4(), _q:new THREE.Quaternion(), _e:new THREE.Euler(), _a:new THREE.Vector3(), _b:new THREE.Vector3(),
 put(I,i,p,e,M,row){ const m=this._m, s=p.s, B=I.B; this._q.setFromEuler(this._e.set(0,p.ry,0,"YXZ")); const f=p.sit?.11:0; m.compose(this._a.set(p.x+Math.sin(p.ry)*f,p.y-(p.sit||0),p.z+Math.cos(p.ry)*f),this._q,this._b.set(s,s,s)); if(M) m.premultiply(M); m.toArray(I.at.im.array,i*16);   // 座る人の y は座面の高さ
  B.a.set(this.pose(p),row*228); const a=I.at.iR.array; a[i*2]=row; a[i*2+1]=p.ph+(p.team?2:0); I.at.iS.array.set(p.S,i*3); I.at.iT.array.set(p.T||e.pants,i*3); I.at.iH.array.set(p.Hc,i*3); },
 flush(I,n){ I.m.count=n; I.m.visible=n>0; for(const k in I.at) I.at[k].needsUpdate=true; },
 update(view){
  if(!PV.on()){ if(this.grp) this.grp.visible=false; return; }
  if(!this.nodes.size||this.st!=="ok") return;
  if(!this.grp||this.scene!==view.scene){ this.scene=view.scene; this.grp=new THREE.Group(); this.grp.name="pv-people-all"; view.scene.add(this.grp); this.I={}; this.dirty=true; }
  this.grp.visible=true; const C=view.camera.getWorldPosition(this._c||(this._c=new THREE.Vector3())), zoom=Math.min(3,Math.max(1,view.camera.projectionMatrix.elements[5]/1.43)), Lp=GFX.pvw().ppl; let vis=0, live=false;
  for(const N of this.nodes){ let o=N.grp, v=true, root=null; while(o){ if(!o.visible) v=false; root=o; o=o.parent; } if(root!==view.scene){ N.off=(N.off||0)+1; if(N.off>600&&root===N.grp) this.nodes.delete(N); if(N.vis){ N.vis=false; this.dirty=true; } continue; } N.off=0; if(v!==N.vis){ N.vis=v; this.dirty=true; } if(v&&N.list.some(p=>p.w)) live=true; }
  if(!this.dirty&&!live&&C.distanceToSquared(this._p)<2.2&&Math.abs(zoom-this._z)<.08) return; this.dirty=false; this._p.copy(C); this._z=zoom;
  const by={}, w=this._a, B=this.B0||(this.B0=this.bank(64)); let cnt=0; for(const N of this.nodes){ if(!N.vis) continue; const M=N.grp.matrixWorld, id=M.elements[0]===1&&M.elements[12]===0&&M.elements[13]===0&&M.elements[14]===0;
   for(const p of N.list){ if(p.w) this.walk(p); w.set(p.x,p.y,p.z); if(!id) w.applyMatrix4(M); const d=Math.hypot(w.x-C.x,w.z-C.z)/zoom; if(d>this.FAR) continue; const k=p.k*3+(d<16*Lp?0:d<48*Lp?1:2); (by[k]||(by[k]=[])).push([p,id?null:M]); cnt++; } }
  this.grow(B,cnt); let row=0;
  for(let k=0;k<this.M.length*3;k++){ const l=by[k]; let I=this.I[k]; if(!l){ if(I&&I.m.visible) this.flush(I,0); continue; } const e=this.M[k/3|0]; if(!I||I.max<l.length) I=this.I[k]=this.set(this.grp,e,k%3,Math.max(8,Math.ceil(l.length*1.5)),I,B); l.forEach((r,i)=>this.put(I,i,r[0],e,r[1],row++)); this.flush(I,l.length); } if(row) B.u.value.needsUpdate=true; },
 /* 別の場面 (打ち合わせ) や単独の人: その場に置いて動かさない */
 direct(grp,list){ return (this.load()||Promise.resolve()).then(()=>{ if(this.st!=="ok") return null; const by={}, B=this.bank(Math.max(1,list.length)); let row=0; for(const p of list){ p.row=row++; (by[p.k]||(by[p.k]=[])).push(p); } return Object.keys(by).map(k=>{ const l=by[k], e=this.M[k], I=this.set(grp,e,0,l.length,null,B); l.forEach((p,i)=>this.put(I,i,p,e,null,p.row)); this.flush(I,l.length); I.l=l; I.e=e; return I; }); }); },
 still(sc){ if(!PV.on()) return; const root=o=>{ while(o.parent) o=o.parent; return o; }; for(const N of [...this.nodes]) if(root(N.grp)===sc){ this.nodes.delete(N); this.direct(N.grp,N.list); }
  const f=()=>{ if(!sc.children.length) return; if(PV.st!=="ok"){ if(PV.st!=="ng") setTimeout(f,300); return; } for(const N of [...PV.nodes]) if(!N.ok&&root(N.grp)===sc){ PV.fill(N); PV.nodes.delete(N); } }; f(); },
 /* 歩き: street-life.js の walkPose と同じ道筋・速さ。歩幅は体の大きさから決め、進んだ距離と足の運びを合わせる (足が滑らない) */
 walk(p){ const w=p.w, J=this.M[p.k].J, {path,dir,seed}=w, {lo,hi,fx,fz}=path, scale=.9+.17*seed; p.s=scale;
  const speed=1.03+.45*seed, len=hi-lo, turn=.84, duration=len/speed, legTime=duration+turn, t=(w.t+(dir>0?-lo:hi)/speed)%(2*legTime), back=t>=legTime, part=t%legTime, walk=Math.min(part,duration), s=walk*speed, fw=back?-dir:dir, d=fw>0?lo+s:hi-s;
  p.x=w.x+fx*d; p.z=w.z+fz*d; p.y=w.y+path.ends[d>0?1:0].slope*d; const u=(part-walk)/turn; p.ry=Math.atan2(-fx,-fz)+(fw>0?0:Math.PI)+Math.PI*u*u*(3-2*u)+Math.PI;
  p.wam=Math.max(Math.min(1,.25+s/.5,.25+(len-s)/.5)*(part<duration?1:0),.25*(part<duration?1:Math.sin(Math.PI*Math.min(1,Math.max(0,u))*.98+.03))); p.wph=(s/(PVRig.STRIDE*scale*J.hip[1]/.92)+u*.75+seed)%1; }
};
(function(){
 const nil={add(){}}, sink=bs=>({reflectors:bs.reflectors,get:n=>n==="aoblob"? bs.get(n) : nil}), ok=()=>PV.on()&&PVP.st!=="ng";
 /* street-life.js は人のまとまりに必ず solid の形があるとみなす。人をここで描くと空になるので、大きさ 0 の三角を 1 つ置く */
 const seed0=(bs,x,y,z)=>{ if(!bs.b||!bs.b.solid||bs.b.solid.empty) bs.get("solid").add(tpl("plane"),M4(x,y-2,z,1e-5,1e-5,1e-5,0),linCol(0)); };
 /* 立っている人 */
 const p0=PR.person; PR.person=function(bs,x,y,z,ry,shirt,o){ if(!ok()||!bs.get) return p0.call(this,bs,x,y,z,ry,shirt); p0.call(this,sink(bs),x,y,z,ry,shirt); const h=Math.sin(x*12.9898+z*78.233)*43758.5453; if(!(o&&o.sit)) contactPatch(bs,x,y,z,.5,.5,ry); PVP.rec(bs,PVP.one(x,o&&o.sit?o.sit:y,z,ry,shirt,h-Math.floor(h),{sit:o&&o.sit,crowd:o&&o.crowd,team:o&&o.team!==undefined? o.team : shirt===0xf97316&&!(o&&o.crowd)})); };
 const s0=sidewalkPerson; sidewalkPerson=function(bs,x,y,z,ry,shirt,seed){ if(!ok()) return s0(bs,x,y,z,ry,shirt,seed); s0(sink(bs),x,y,z,ry,shirt,seed); seed0(bs,x,y,z); contactPatch(bs,x,y,z,.54,.6,ry); PVP.rec(bs,PVP.one(x,y,z,ry+Math.PI,shirt,seed,{s:.93+.12*seed})); };
 /* 歩く人: 元の頂点は書かない (大きさ 0 の三角だけ置いて、元の更新の仕組みを生かす) */
 const w0=walkPose; walkPose=function(w,bs,body,shade){ if(bs){ w.pv=ok(); if(!w.pv) return w0(w,bs,body,shade); bs.get("solid").add(tpl("plane"),M4(w.x,w.y-2,w.z,1e-5,1e-5,1e-5,0),linCol(0)); PVP.rec(bs,PVP.one(w.x,w.y,w.z,0,w.shirt,w.seed,{w})); contactPatch(bs,w.x,w.y,w.z,.54,.73,0); return; }
  if(!w.pv) return w0(w,bs,body,shade); const q=PVP._t||(PVP._t={k:0}); if(PVP.st!=="ok") return; q.w=w; PVP.walk(q); if(w.path.hit){ w.path.hit.x=q.x; w.path.hit.z=q.z; w.path.hit.y=q.y; }
  if(w.shadow>=0&&shade){ const end=writePose(shade,w.shadow,tpl("aoblob"),M4(q.x,q.y+.024,q.z,.54,1,.73,q.ry)); poseRange(shade,w.shadow,end); } };
 const tg=BatchSet.prototype.toGroup; BatchSet.prototype.toGroup=function(grp){ const r=tg.call(this,grp); if(this.pvh){ PVP.attach(grp,this.pvh); this.pvh=null; } return r; };
 /* 押す 2 人 (pushcrew.js) */
 if(typeof PushCrew!=="undefined"){ const b0=PushCrew.build, u0=PushCrew.update, d0=PushCrew.dispose;
  PushCrew.build=function(scene){ const n=!(this.g&&this.scene===scene); b0.call(this,scene); if(n&&ok()&&PVP.load&&this.g){ const g=this.g; for(const m of this.men) m.p.visible=false; this.pv=null; const l=this.men.map((m,i)=>{ const p=PVP.one(m.p.position.x*1.15,0,0,Math.PI,0xf28c28,.3+i*.37,{team:true}); p.k=[1,4][i]; return p; }); PVP.direct(g,l).then(I=>{ if(!I){ for(const m of this.men) m.p.visible=true; return; } if(this.g===g) this.pv=I; }); } };
  /* 車体の後ろの縁 (車の座標): [縁の下面の高さ, 縁の前後位置, 下面の傾き]。上面はソーラーパネルなので、手は縁の下側に当てる */
  const edge=(car,x,L)=>{ const R=new THREE.Raycaster(), M=car.matrixWorld, o=new THREE.Vector3(), d=new THREE.Vector3(0,0,-1).transformDirection(M), l=[]; for(let y=.36;y<1.25;y+=.03){ R.set(o.set(x,y,L/2+2.5).applyMatrix4(M),d); R.far=4; const h=R.intersectObject(car,true).find(q=>q.object.visible); if(h) l.push([y,L/2+2.5-h.distance]); } if(!l.length) return [.7,L/2,0]; const z=Math.max(...l.map(q=>q[1])), up=new THREE.Vector3(0,1,0).transformDirection(M), bot=dz=>{ R.set(o.set(x,.05,z-dz).applyMatrix4(M),up); R.far=1.5; const h=R.intersectObject(car,true).find(q=>q.object.visible); return h? .05+h.distance : null; }, b0=bot(.02), b1=bot(.13); return b0==null? [l.filter(q=>q[1]>z-.05)[0][0],z,0] : [b0,z,b1==null?0:Math.max(-.1,Math.min(.6,Math.atan2(b0-b1,.11)))]; };
  const E=new THREE.Vector3(), mix=(a,b,t)=>{ for(let i=0;i<228;i++) b[i]=a[i]+(b[i]-a[i])*t; return b; };
  PushCrew.update=function(...a){ u0.apply(this,a); if(!this.pv||!this.g||!this.g.visible) return; const k=this.k, v=Math.abs(a[7]||0), L=a[8], dt=Math.min(.1,a[9]||0), car=typeof View!=="undefined"&&View.car; if(!car) return; car.updateMatrixWorld(true); this.g.updateMatrixWorld(true);
   if(this.edgeOf!==car){ this.edgeOf=car; this.edges=[-.42,.42].map(x=>edge(car,x,L)); } this.tt=(this.tt||0)+dt; const e=Math.max(0,Math.min(1,(k-.35)/.5)), ee=e*e*(3-2*e);
   for(const I of this.pv){ I.l.forEach((p,i)=>{ const n=p.row, J=I.e.J, x=n?.42:-.42, q=this.edges[n]; this.g.worldToLocal(car.localToWorld(E.set(x,q[0],q[1])));
     let f=(this.pp=this.pp||[0,.5])[n]; f+=v*dt/(PVRig.STRIDE*PVRig.PUSH*p.s*J.hip[1]/.92); if(v<.06){ const c=Math.round(f*2)/2; f+=(c-f)*Math.min(1,dt*2.5); } this.pp[n]=f; const ph=((f%1)+1)%1;
     const P=PVRig.push(J,{h:(E.y-.030)/p.s,w:.17,under:true,slope:q[2],ph,am:1,r:Math.sin(this.tt*4.6+n*1.9)*.8*ee}); p.x=x; p.ry=Math.PI; p.z=E.z+(P.reach+.035)*p.s+(1-ee)*.9; p.P=P; p.B=null; const b=PVP.pose(p); if(ee<1) mix(PVRig.write(PVRig.solve(J,PVRig.walk(J,ph,1)),new Float32Array(228)),b,ee); p.P=null; PVP.put(I,i,p,I.e,null,n); }); PVP.flush(I,I.l.length); I.B.u.value.needsUpdate=true; } };
  PushCrew.dispose=function(){ if(this.pv){ for(const I of this.pv) PVP.drop(I); this.pv=null; } this.edgeOf=null; d0.call(this); }; }
})();
