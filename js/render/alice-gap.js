"use strict";
/* ============ Alice Springs の南: 線路・トッド川・ヒービツリー・ギャップの岩山 ============
 データは js/data/alice-gap.js (tools/fetch_alice_gap.py)。裏通り (Scenery.cityStreets) と同じく、近い node の位置・向きに合わせて回して置く。
 町の地面は平らなので、岩山は地面の上に別の面で重ねる。等倍の所だけ (縮尺区間では道と形が合わない) */
const AliceGap={
 K0:1493.6, K1:1499.55, HILL:1498.55,
 frame(view,km){ const D=TOWN_STREETS.find(t=>t.name==="Alice Springs"), end=view.road.builtS-1, nk=Math.round((km-D.node[0][0])/.05), ok=q=>{ const s=q&&Route.real(q[0])?view.sOfKm(q[0]):-1; return s>12&&s<end-12; }; let nd=null;
  for(let j=0;j<12&&!nd;j++) for(const i of [nk-j,nk+j]) if(!nd&&ok(D.node[i])) nd=D.node[i]; if(!nd) return null;
  const s=view.sOfKm(nd[0]), p=view.roadPoint(s), a=view.roadPoint(s-10), b=view.roadPoint(s+10), h=Math.atan2(b.x-a.x,-(b.z-a.z))-nd[3], c=Math.cos(h), n=Math.sin(h);
  return {y:p.y,at:(e,no)=>{ const x=e-nd[1], y=no-nd[2]; return [p.x+x*c+y*n,p.z-(y*c-x*n)]; }}; },
 place(ctx){
  const {view,kmA,kmB}=ctx, m=(kmA+kmB)/2; if(P.mode!=="race"||P.event||typeof ALICE_GAP==="undefined"||kmB<this.K0||kmA>this.K1||!Route.real(m)) return;
  const F=this.frame(view,m); if(!F) return; this.rail(ctx,F); this.bed(ctx,F); if(kmA<=this.HILL&&kmB>this.HILL) this.hill(ctx,F); },
 ground(ctx,q,km,off){ const {view}=ctx; q.y=Scenery.at(view,clamp(view.sOfKm(km),0,view.road.builtS-1),off).y; return Scenery.capAt(ctx,q); },
 mesh(ctx,name,mat,p,col,uv,idx,shadow){ const g=new THREE.BufferGeometry(); Scenery.upWind(p,idx); g.setAttribute("position",new THREE.Float32BufferAttribute(p,3)); if(col) g.setAttribute("color",new THREE.Float32BufferAttribute(col,3)); if(uv) g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  g.setIndex(idx); g.computeVertexNormals(); const m=new THREE.Mesh(g,mat); m.receiveShadow=true; m.castShadow=!!shadow; m.matrixAutoUpdate=false; m.name=name; ctx.grp.add(m); return m; },
 railTex(){ const c=document.createElement("canvas"); c.width=128; c.height=128; const x=c.getContext("2d"); x.fillStyle="#8d8377"; x.fillRect(0,0,128,128);
  for(let i=0;i<1500;i++){ const v=95+Math.floor(hash2(i,3)*85); x.fillStyle=`rgb(${v+8},${v},${v-9})`; x.fillRect(hash2(i,1)*128,hash2(i,2)*128,3,3); }
  for(let k=0;k<4;k++){ x.fillStyle="#b9b4aa"; x.fillRect(18,k*32+10,92,11); x.fillStyle="rgba(40,34,28,.4)"; x.fillRect(18,k*32+21,92,2); }   // 枕木 (コンクリート) 4 本 = 2.7 m
  const t=new THREE.CanvasTexture(c); t.wrapT=THREE.RepeatWrapping; t.encoding=THREE.sRGBEncoding; t.anisotropy=4; return t; },
 /* 線路: 砕石の道床 (上の幅 3.2 m・高さ 0.45 m)、枕木、レール 2 本 (標準軌 1435 mm)。道を横切る所は路面の高さまで下げて踏切にする */
 rail(ctx,F){
  const {view,bs,kmA,kmB}=ctx, B=bs.get("solid"), low=GFX.key()==="low", MAX=low?200:460, p=[], uv=[], idx=[]; let run=0;
  for(const L of ALICE_GAP.rail){ const n=L.length/4, pt=i=>{ if(i<0||i>=n) return null; const [x,z]=F.at(L[i*4],L[i*4+1]); return {x,z}; };
   const Y=(q,i)=>{ const r=this.ground(ctx,{x:q.x,z:q.z},L[i*4+2],L[i*4+3]), c=Scenery.surfHit(ctx,q.x,q.z,3); return {...q,y:r.y+(c?.1:.45),c}; };
   for(let i=0;i+1<n;i++){ const mk=(L[i*4+2]+L[i*4+6])/2, mo=(L[i*4+3]+L[i*4+7])/2; if(mk<kmA||mk>=kmB||Math.abs(mo)>MAX||Math.abs(mo)<9) continue;
    const a=Y(pt(i),i), b=Y(pt(i+1),i+1), a0=pt(i-1)||a, b1=pt(i+2)||b, N=(u,v)=>{ const d=Math.hypot(v.x-u.x,v.z-u.z)||1; return [-(v.z-u.z)/d,(v.x-u.x)/d]; }, na=N(a0,b), nb=N(a,b1), d=Math.hypot(b.x-a.x,b.z-a.z); if(d<.2||d>40||!Number.isFinite(a.y+b.y)) continue;
    const j=p.length/3; for(const [q,m,v] of [[a,na,run],[b,nb,run+d]]) for(const [o,y,u] of [[-2.6,-.5,0],[-1.6,0,.08],[1.6,0,.92],[2.6,-.5,1]]){ p.push(q.x+m[0]*o,q.y+(q.c?Math.min(y,-.02):y),q.z+m[1]*o); uv.push(u,v/2.72); }
    for(let k=0;k<3;k++) idx.push(j+k,j+k+1,j+k+4,j+k+1,j+k+5,j+k+4); run+=d;
    const h=Math.atan2(b.x-a.x,b.z-a.z), dy=b.y-a.y; for(const o of [-.7525,.7525]) B.add(tpl("boxC"),M4((a.x+b.x)/2+(na[0]+nb[0])/2*o,(a.y+b.y)/2+.08,(a.z+b.z)/2+(na[1]+nb[1])/2*o,.07,.16,d+.05,h,-Math.atan2(dy,d),0),linCol(0x6b5a4c)); } }
  if(!p.length) return; if(!this._rm) this._rm=new THREE.MeshLambertMaterial({color:0xb9aea2,map:this.railTex()}); this.mesh(ctx,"railway",this._rm,p,null,uv,idx); },
 /* トッド川: ふだんは水の無い砂の川床と、縁に並ぶリバーレッドガム */
 bed(ctx,F){
  const {view,bs,kmA,kmB}=ctx, low=GFX.key()==="low", V=ALICE_GAP.bedV, T=ALICE_GAP.bedT, G=ALICE_GAP.gum, id=new Map(), p=[], col=[], idx=[], C=new THREE.Color(), D=new THREE.Color(0x9c8258).convertSRGBToLinear(), S1=new THREE.Color(0xc9b088).convertSRGBToLinear();
  const vid=i=>{ if(id.has(i)) return id.get(i); const [x,z]=F.at(V[i*4],V[i*4+1]), q=this.ground(ctx,{x,z},V[i*4+2],V[i*4+3]), k=p.length/3; p.push(x,q.y+.07,z); C.copy(D).lerp(S1,vnoise(V[i*4]*.03,V[i*4+1]*.03)); col.push(C.r,C.g,C.b); id.set(i,k); return k; };
  for(let t=0;t<T.length;t+=3){ const k=(V[T[t]*4+2]+V[T[t+1]*4+2]+V[T[t+2]*4+2])/3; if(k<kmA||k>=kmB) continue; idx.push(vid(T[t]),vid(T[t+1]),vid(T[t+2])); }
  if(idx.length){ if(!this._bm) this._bm=new THREE.MeshLambertMaterial({vertexColors:true,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-2}); this.mesh(ctx,"dryRiver",this._bm,p,col,null,idx); }
  for(let i=0;i<G.length;i+=4){ if(G[i+2]<kmA||G[i+2]>=kmB||low&&(i/4)%3) continue; const [x,z]=F.at(G[i],G[i+1]); if(Scenery.surfHit(ctx,x,z,3)) continue; const q=this.ground(ctx,{x,z},G[i+2],G[i+3]), r=hash2(i,5); if(Number.isFinite(q.y)) PR.tree(bs,x,q.y,z,"redgum",.8+.5*r,low||Math.abs(G[i+3])>110?1:0); } },
 /* 岩肌: 層の縞・割れ目・草の点を世界座標のノイズで付ける。遠景の山並み (Horizon: 半径は描画距離の 74%) に稜線を隠されないよう、奥行きを描画距離の 70% で止める */
 rockMat(scale=1){ const m=new THREE.MeshPhongMaterial({vertexColors:true,shininess:4,specular:0x0a0a0a});
  m.onBeforeCompile=s=>{ s.vertexShader="varying vec3 vRk;\n"+s.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\n vRk=position*"+scale.toFixed(2)+";").replace("#include <fog_vertex>","#include <fog_vertex>\n float rkQ=projectionMatrix[2][2], rkW=projectionMatrix[3][2], rkM=.7*rkW/(rkQ+1.); gl_Position.z=min(gl_Position.z,gl_Position.w*(rkW/rkM-rkQ));");
   s.fragmentShader=`varying vec3 vRk;
   float rkH(vec3 p){ p=fract(p*.3183+vec3(.1,.2,.3)); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
   float rkN(vec3 p){ vec3 i=floor(p),f=fract(p); f=f*f*(3.-2.*f); return mix(mix(mix(rkH(i),rkH(i+vec3(1,0,0)),f.x),mix(rkH(i+vec3(0,1,0)),rkH(i+vec3(1,1,0)),f.x),f.y),mix(mix(rkH(i+vec3(0,0,1)),rkH(i+vec3(1,0,1)),f.x),mix(rkH(i+vec3(0,1,1)),rkH(i+vec3(1,1,1)),f.x),f.y),f.z); }
   float rkF(vec3 p){ return rkN(p*vec3(.07,.16,.07))*.5+rkN(p*vec3(.21,.55,.21))*.3+rkN(p*vec3(.8,1.3,.8))*.2; }
   `+s.fragmentShader.replace("#include <color_fragment>",`#include <color_fragment>
   vec3 rkP=mod(vRk,4096.); float rk0=rkF(rkP), rkR=smoothstep(.0,.35,(diffuseColor.r-diffuseColor.g)/max(diffuseColor.r,.001)-.25);   // rkR: 岩の割合 (赤いほど岩)
   float rkB=rkN(vec3(rkP.x*.02,rkP.y*.42+rkP.x*.02,rkP.z*.02));
   diffuseColor.rgb*=mix(.82+.4*rk0,.38+1.05*rk0+.28*(rkB-.5),rkR);
   float rkG=smoothstep(.56,.70,rkN(rkP*vec3(.33,.2,.33)))*smoothstep(-.1,.5,1.-rkR*.75); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.075,.085,.032),rkG*.7);`)
   .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
   vec3 rkD=vec3(rkF(rkP+vec3(.8,0,0)),rkF(rkP+vec3(0,.8,0)),rkF(rkP+vec3(0,0,.8)))-rk0; normal=normalize(normal-(viewMatrix*vec4(rkD,0.)).xyz*mix(2.,6.,rkR));`); };
  m.customProgramCacheKey=()=>"rock"+scale; return m; },
 /* 岩山: 30 m のマスの高さを 15 m (低画質 30 m) に分け、細かい凹凸を足す。急な面は赤い岩肌、緩い面は枯れ草まじりの斜面 */
 hill(ctx,F){
  const H=ALICE_GAP.hill, low=GFX.key()==="low", K=low?1:2, st=H.d/K, nx=H.nx, ny=H.h.length/nx, W=(nx-1)*K+1, R=(ny-1)*K+1, id=new Int32Array(W*R).fill(-1), p=[], col=[], idx=[], hh=(i,j)=>H.h[clamp(j,0,ny-1)*nx+clamp(i,0,nx-1)];
  const h=(I,J)=>{ const u=I/K, v=J/K, i=Math.floor(u), j=Math.floor(v), a=u-i, b=v-j, y=(hh(i,j)*(1-a)+hh(i+1,j)*a)*(1-b)+(hh(i,j+1)*(1-a)+hh(i+1,j+1)*a)*b; return y<=0?0:y+Math.min(1,y/25)*((vnoise(I*st*.045,J*st*.045)-.5)*16+(vnoise(I*st*.13,J*st*.13)-.5)*8); };
  const Q=new Float32Array(W*R); for(let J=0;J<R;J++) for(let I=0;I<W;I++) Q[J*W+I]=h(I,J);
  const C=new THREE.Color(), rock=new THREE.Color(0x87492f).convertSRGBToLinear(), dark=new THREE.Color(0x523125).convertSRGBToLinear(), scrub=new THREE.Color(0x857250).convertSRGBToLinear();
  const vid=(I,J)=>{ const k=J*W+I; if(id[k]>=0) return id[k]; const y=Q[k], e=H.e0+I*st, n=H.n0+J*st, [x,z]=F.at(e,n), gx=(Q[J*W+Math.min(W-1,I+1)]-Q[J*W+Math.max(0,I-1)])/(2*st), gy=(Q[Math.min(R-1,J+1)*W+I]-Q[Math.max(0,J-1)*W+I])/(2*st), s=clamp((Math.hypot(gx,gy)-.28)/.4,0,1), v=vnoise(e*.05,n*.05);
   C.copy(scrub).lerp(rock,clamp(s+.35*(v-.4)+y/420,0,1)).lerp(dark,clamp((vnoise(e*.02+n*.004,y*.16)-.45)*1.5,0,.6)*s); p.push(x,F.y-1.6+y+(y>0?1.2:0),z); col.push(C.r,C.g,C.b); return id[k]=p.length/3-1; };
  for(let J=0;J+1<R;J++) for(let I=0;I+1<W;I++) if(Math.max(Q[J*W+I],Q[J*W+I+1],Q[(J+1)*W+I],Q[(J+1)*W+I+1])>0){ const a=vid(I,J), b=vid(I+1,J), c=vid(I,J+1), d=vid(I+1,J+1); if((I+J)&1) idx.push(a,b,c,b,d,c); else idx.push(a,b,d,a,d,c); }
  if(!this._hm) this._hm=this.rockMat(); this.mesh(ctx,"heavitreeGap",this._hm,p,col,null,idx,!low);
  // ふもとに当たり判定 (道から見える側の縁だけ)
  if(typeof Collide!=="undefined"&&Collide.owner!=null) for(let j=1;j<ny-1;j++) for(let i=1;i<nx-1;i++){ const y=hh(i,j); if(y<3||Math.min(hh(i-1,j),hh(i+1,j),hh(i,j-1),hh(i,j+1))>=3) continue; const [x,z]=F.at(H.e0+i*H.d,H.n0+j*H.d); Collide.circle(x,z,13); } },
};
