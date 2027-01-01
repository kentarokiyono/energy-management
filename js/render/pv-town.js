"use strict";
/* ============ 画質「PV」の町 (壁・屋根・窓・ヤシ・コーン) ============
 物の置き場所・大きさ・当たり判定・乱数の進み方は元のまま。
 ・れんが・塗り壁・板張り・波板・瓦の絵を、実物の寸法の細かい絵に替える (壁の色は元のまま)
 ・家の横と裏にも窓・窓台・裏口を付け、軒の樋と基礎を回す。倉庫・店には縦樋・通用口・基礎
 ・ヤシは羽状の葉 24 枚、コーンは丸い胴に白い帯と台座 */
const PVT={
 T:{}, tex(n,rep=1){ if(this.T[n]) return this.T[n]; const t=this.T[n]=PVZ.load("assets/pv/"+n,PV.V); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.encoding=THREE.sRGBEncoding; t.anisotropy=8; t.repeat.set(rep,rep); return t; },
 WALL:{brick:["w-brick",1,1.22],storeBrick:["w-brick",1,1.22],renderWall:["w-render",.5,1.02],corr:["w-corr",1,1.05],tile:["w-tile",1,1.35],board:["w-board",1,1.05]},
 SOLID:`#include <map_fragment>
  { float d=1./max(gl_FragCoord.w,1e-4); if(d<120.){ vec3 dx=dFdx(vPs), dy=dFdy(vPs), cr=cross(dx,dy), n=cr/max(length(cr),1e-12); vec2 q=abs(n.y)>.7? vPs.xz : vec2(dot(vPs.xz,normalize(vec2(-n.z,n.x)+vec2(1e-5,2e-5))),vPs.y);
    float a=pow(texture2D(uSg,q*.27).r,2.2)*.55+pow(texture2D(uSg,q*vec2(.071,.083)+.37).r,2.2)*.45; diffuseColor.rgb*=mix(1.,clamp(a/.83,.35,1.25),.62*(1.-smoothstep(50.,120.,d))); } }`,
 PAVE:`{ vec3 dx=dFdx(vPs), dy=dFdy(vPs), cr=cross(dx,dy), n=cr/max(length(cr),1e-12); vec2 ux=dFdx(vUv)*1.8, uy=dFdy(vUv)*1.8; float st=abs(ux.x*uy.y-ux.y*uy.x)/max(length(cr),1e-9); vec2 q=vUv; if(st<.5||st>2.) q=(abs(n.y)>.55? vPs.xz : vec2(dot(vPs.xz,normalize(vec2(-n.z,n.x)+vec2(1e-5,2e-5))),vPs.y))/1.8;
   vec4 texelColor=mapTexelToLinear(texture2D(map,q)); float g=pow(texture2D(uSg,vPs.xz*.053).r,2.2)*.6+pow(texture2D(uSg,vPs.zx*.19+.3).r,2.2)*.4; diffuseColor*=texelColor; diffuseColor.rgb*=mix(1.,clamp(g/.83,.4,1.2),.7); }`,
 /* 窓の付いた面。side: 0 前 1 右 2 裏 3 左 (ローカル -z +x +z -x)。u: 面の中の横の位置 */
 win(bs,L,ry,y,w,d,side,u,base,ww,hh,id,frame){ const sx=side===1?1:side===3?-1:0, sz=side===0?-1:side===2?1:0, yaw=ry+[0,-Math.PI/2,Math.PI,Math.PI/2][side], at=(o,uu)=>L(sx?sx*(w/2+o):uu, sz?sz*(d/2+o):uu), S=bs.get("solid"), c=linCol(frame);
  const [x,z]=at(.075,u); retailFront(bs,x,y+base,z,yaw,ww,hh,id);
  const bar=(du,dy,bw,bh,t)=>{ const [a,b]=at(.03+t/2,u+du); S.add(tpl("boxC"),M4(a,y+base+dy,b,sx?t:bw,bh,sx?bw:t,ry),c); };
  bar(0,-.06,ww+.22,.09,.17); bar(0,hh+.03,ww+.12,.07,.10); for(const k of [-1,1]) bar(k*(ww/2+.03),hh/2,.06,hh+.06,.10); },
 door(bs,L,ry,y,w,d,side,u,hex,ww=.92,hh=2.05){ const sx=side===1?1:side===3?-1:0, sz=side===0?-1:side===2?1:0, [x,z]=L(sx?sx*(w/2+.03):u,sz?sz*(d/2+.03):u), S=bs.get("solid"); S.add(tpl("box"),M4(x,y,z,sx?.1:ww+.14,hh+.07,sx?ww+.14:.1,ry),linCol(0xe6e2d8)); const [a,b]=L(sx?sx*(w/2+.05):u,sz?sz*(d/2+.05):u); S.add(tpl("box"),M4(a,y,b,sx?.1:ww,hh,sx?ww:.1,ry),linCol(hex)); const [e,f]=L(sx?sx*(w/2+.3):u,sz?sz*(d/2+.3):u); S.add(tpl("box"),M4(e,y-.3,f,sx?.6:1.3,.38,sx?1.3:.6,ry),linCol(0xa9a398)); },
 /* 家: 横と裏の窓・裏口・基礎・左右の樋・足元の陰 */
 house(bs,L,ry,x,y,z,w,d,h,ew,ed){ const H=k=>{ const v=Math.sin(x*3.71+z*9.13+k*17.7)*43758.5453; return v-Math.floor(v); }, fr=[0xf2f0ea,0xf2f0ea,0xd9d2c0,0x4a3b30,0x2f3438][Math.floor(H(1)*5)], S=bs.get("solid"), gc=linCol(0xd7d8d2);
  S.add(tpl("box"),M4(x,y-.5,z,w+.05,.72,d+.05,ry),linCol(0x9b948a));
  for(const s of [-1,1]){ const [a,b]=L(s*ew/2,0); S.add(tpl("box"),M4(a,y+h-.18,b,.12,.14,ed,ry),gc); const [p,q]=L(s*(w/2-.15),d/2+.08); S.add(tpl("cyl5"),M4(p,y,q,.045,h,.045,ry),gc); }
  if(h>2.2) for(const side of [1,2,3]){ const len=side===2?w:d, n=Math.max(1,Math.floor(len/3.5)), dk=side===2?Math.floor(H(2)*n):-1; for(let i=0;i<n;i++){ const k=side*10+i, u=-len/2+len*(i+.5)/n+(H(k)-.5)*.5; if(i===dk){ this.door(bs,L,ry,y,w,d,2,u,[0x6b4a32,0x3d4a52,0xe8e4da,0x55695a][Math.floor(H(3)*4)]); continue; } if(H(k+3)<.16) continue; const t=H(k+5), small=t<.24;
    this.win(bs,L,ry,y,w,d,side,u,small?1.45:.92,small?.75:t<.6?1.45:1.85,small?.62:1.22,16+Math.floor(H(k+7)*3),fr); } }
  contactPatch(bs,x,y+.03,z,w*.66,d*.68,ry); },
 /* 倉庫・店・学校: 縦樋・樋・基礎・通用口・裏の窓 */
 big(bs,L,ry,x,y,z,w,d,h,o){ const H=k=>{ const v=Math.sin(x*3.71+z*9.13+k*17.7)*43758.5453; return v-Math.floor(v); }, S=bs.get("solid"), gc=linCol(H(1)<.5?0xc9cbc6:0x7f868a);
  S.add(tpl("box"),M4(x,y-.5,z,w+.08,.5+.22+.25*H(2),d+.08,ry),linCol(0x99938a));
  const n=Math.max(1,Math.round(w/7)); for(const s of [-1,1]){ if(s<0&&o.shop) continue; for(let i=0;i<=n;i++){ const [a,b]=L(-w/2+.2+(w-.4)*i/n,s*(d/2+.09)); S.add(tpl("cyl5"),M4(a,y,b,.055,h,.055,ry),gc); } const [a,b]=L(0,s*(d/2+.12)); S.add(tpl("box"),M4(a,y+h-.2,b,w+.1,.16,.16,ry),gc); }
  if(!o.shop&&w>6) this.door(bs,L,ry,y,w,d,0,w*(H(3)<.5?-.42:.42),[0x3d5a72,0x55595c,0x7a2e22,0x3f6b52][Math.floor(H(4)*4)]);
  const m=Math.max(1,Math.floor(w/4.5)); if(h>2.6&&H(5)<.62) for(let i=0;i<m;i++) if(H(i+30)<.7) this.win(bs,L,ry,y,w,d,2,-w/2+w*(i+.5)/m,1.15,H(6)<.5?1.9:1.2,.95,16+Math.floor(H(i+40)*3),0xdad8d0);
  const e=Math.max(1,Math.floor(d/5)); if(H(7)<.5) for(const sd of [1,3]) for(let i=0;i<e;i++) if(H(i+50+sd)<.45) this.win(bs,L,ry,y,w,d,sd,-d/2+d*(i+.5)/e,1.2,1.5,1.0,16+Math.floor(H(i+60)*3),0xdad8d0); },
 /* ヤシの葉の型: 弓なりの帯を中央で折る。k: 0 若い葉 1 開いた葉 2 垂れた古い葉 */
 frond(k){ this._f=this._f||[]; if(this._f[k]) return this._f[k]; const N=8, p=[],n=[],uv=[], el=[.95,.30,-.45][k], g=[.55,.85,.75][k], fold=[.55,.42,.75][k], P=[]; let a=el, X=0, Y=0; for(let i=0;i<=N;i++){ P.push([X,Y,a]); X+=Math.cos(a)/N; Y+=Math.sin(a)/N; a-=g*(.35+1.3*i/N)/N*1.9; }
  const hw=.165; for(let i=0;i<N;i++) for(const s of [-1,1]){ const v=j=>{ const [q,r,t]=P[j], nx=-Math.sin(t), ny=Math.cos(t); return {c:[0,r,q],e:[s*hw*Math.cos(fold),r-ny*hw*Math.sin(fold),q-nx*hw*Math.sin(fold)],u:j/N,nn:[s*Math.sin(fold)*.7,.25+ny*.75,nx*.6]}; }, A=v(i), B=v(i+1), put=(q,U)=>{ p.push(...q[0]); n.push(...q[1]); uv.push(U,q[2]); }, C=.5, E=.5+s*.42; const a0=[A.c,A.nn,A.u], b0=[B.c,B.nn,B.u], a1=[A.e,A.nn,A.u], b1=[B.e,B.nn,B.u]; put(a0,C); put(a1,E); put(b1,E); put(a0,C); put(b1,E); put(b0,C); }
  return this._f[k]={p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(uv),c:null}; },
 /* 他チームの車 (実在の意匠は使わない): なめらかな船体・薄い翼の甲板・しずく形の窓。前は +z */
 surf(f,nu,nv,flip){ const p=[],n=[],uv=[], e=1e-3, G=[]; for(let i=0;i<=nu;i++) for(let j=0;j<=nv;j++){ const u=i/nu, v=j/nv, a=f(u,v), b=f(Math.min(1,u+e),v), b0=f(Math.max(0,u-e),v), c=f(u,(v+e)%1.0001), c0=f(u,v<e?1-e:v-e), du=[b[0]-b0[0],b[1]-b0[1],b[2]-b0[2]], dv=[c[0]-c0[0],c[1]-c0[1],c[2]-c0[2]], k=flip?-1:1; let m=[k*(du[1]*dv[2]-du[2]*dv[1]),k*(du[2]*dv[0]-du[0]*dv[2]),k*(du[0]*dv[1]-du[1]*dv[0])]; const l=Math.hypot(...m); m=l>1e-14?m.map(q=>q/l):[0,0,u<.5?-1:1]; G.push([a,m]); }
  const T=(...q)=>{ for(const k of q){ p.push(...G[k][0]); n.push(...G[k][1]); uv.push(0,0); } }, W=nv+1; for(let i=0;i<nu;i++) for(let j=0;j<nv;j++){ const a=i*W+j; if(flip){ T(a,a+1,a+W); T(a+1,a+W+1,a+W); } else { T(a,a+W,a+1); T(a+1,a+W,a+W+1); } } return {p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(uv),c:null}; },
 carT(kind){ this._c=this._c||{}; if(this._c[kind]) return this._c[kind]; const TAU=Math.PI*2, se=(c,e)=>Math.sign(c)*Math.pow(Math.abs(c),e), tear=(u,a=.62,b=.85)=>Math.pow(Math.max(0,Math.sin(Math.PI*Math.pow(1-u,a))),b), out=[];
  const pod=(w,h,y,len,z0=0,e=.85)=>this.surf((u,v)=>{ const k=tear(u), a=v*TAU; return [se(Math.cos(a),e)*w*k,y+se(Math.sin(a),e)*h*k*(Math.sin(a)<0?1:.9),z0+(u-.5)*len]; },26,18), dome=(w,h,y,len,z0)=>this.surf((u,v)=>{ const k=tear(u,.70,.62), a=v*Math.PI; return [Math.cos(a)*w*k,y+Math.sin(a)*h*k,z0+(u-.5)*len]; },18,12);
  const wing=(w,len,y,th,camber)=>{ const pl=u=>Math.pow(Math.max(0,1-Math.pow(Math.abs(2*u-1),7)),.5), Y=u=>y+camber*(1-Math.pow(2*u-1.1,2)), t=u=>th*(.25+.75*Math.sin(Math.PI*Math.pow(1-u,.6)));
   return {top:this.surf((u,v)=>[(v*2-1)*w*(.80+.20*pl(u))*.985,Y(u)+t(u)*.5*(1-Math.pow(Math.abs(2*v-1),6)*.6),(u-.5)*len*.985],20,10,true), rim:this.surf((u,v)=>{ const a=v*TAU, x=se(Math.cos(a),.35), s=Math.sin(a); return [x*w*(.80+.20*pl(u)),Y(u)-.006+se(s,.8)*t(u)*(s<0?.62:.40),(u-.5)*len]; },20,16), Y:u=>Y(u)+t(u)*.5}; };
  let W, st=[]; if(kind==="cat"){ W=wing(.86,4.75,.80,.10,.06); out.push(["paint",pod(.20,.33,.46,4.5),0,[-.62,0,0]],["paint",pod(.20,.33,.46,4.5),0,[.62,0,0]],["glass",dome(.25,.30,.86,1.55,.35),2,[-.62,0,0]]); st=[.86,4.75]; }
  else if(kind==="mono"){ W=wing(.80,4.6,.72,.13,.09); out.push(["paint",pod(.52,.30,.48,4.55,0,.8),0,[0,0,0]],["glass",dome(.27,.33,.80,1.6,.55),2,[0,0,0]]); st=[.80,4.6]; }
  else { W=wing(.80,3.9,1.08,.07,.07); out.push(["paint",pod(.88,.42,.56,4.7,0,.6),0,[0,0,0]],["glass",dome(.74,.42,.70,3.0,.18),2,[0,0,0]]); st=[.80,3.9]; }
  out.push(["paint",W.top,1,[0,.004,0]],["paint",W.rim,0,[0,0,0]]);
  { const p=[],n=[], q=(x0,x1,u0,u1)=>{ const L=st[1]*.985, a=[x0,W.Y(u0)+.007,(u0-.5)*L], b=[x1,W.Y(u0)+.007,(u0-.5)*L], c=[x1,W.Y(u1)+.007,(u1-.5)*L], d=[x0,W.Y(u1)+.007,(u1-.5)*L]; for(const k of [a,c,b,a,d,c]) p.push(...k), n.push(0,1,0); };   // 電池の並びの継ぎ目
   for(let i=1;i<6;i++) for(let k=0;k<12;k++) q(-st[0]*.78+st[0]*1.56*i/6-.004,-st[0]*.78+st[0]*1.56*i/6+.004,.06+.88*k/12,.06+.88*(k+1)/12); for(let k=0;k<=9;k++) q(-st[0]*.78,st[0]*.78,.06+.88*k/9,.06+.88*k/9+.0022); out.push(["solid",{p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(p.length/3*2),c:null},3,[0,0,0]]); }
  return this._c[kind]=out; },
 solar(bs,x,y,z,ry,kind,col){ const k=kind==="cat"||kind==="mono"?kind:"cruiser", c=Math.cos(ry), s=Math.sin(ry), C=[()=>linCol(col),()=>linCol(0x080d1c),()=>linCol(0x1a2228),()=>linCol(0x59647a)]; for(const [m,t,ci,[a,b,d]] of this.carT(k)) bs.get(m).add(t,M4(x+a*c+d*s,y+b,z-a*s+d*c,1,1,1,ry),C[ci]());
  for(const [a,d] of k==="mono"?[[-.46,1.35],[.46,1.35],[0,-1.5]]:k==="cat"?[[-.62,1.35],[.62,1.35],[-.62,-1.35],[.62,-1.35]]:[[-.70,1.4],[.70,1.4],[-.70,-1.4],[.70,-1.4]]) bs.get("solid").add(tpl("cyl12"),M4(x+a*c+d*s,y+.27,z-a*s+d*c,.27,.09,.27,ry,0,Math.PI/2),linCol(0x121213)); contactPatch(bs,x,y,z,1.15,2.7,ry); },
 /* ゴール (Victoria Park) の施設: ピット棟のシャッター・柱・2 階の窓、スタンドの 1 席ずつの背もたれ・通路・屋根の骨組み。元の箱に重ねるだけ (当たり判定・乱数は触らない) */
 finish(sc,ctx,sf){ const S=ctx.bs.get("solid"), G=ctx.bs.get("glass"), lite=GFX.pvLevel()>1, V=ctx.view, B=(b,s,lat,w,h,len,col,y0,rz=0)=>{ const q=sc.at(V,s,lat); b.add(tpl("box"),M4(q.x,q.y+y0,q.z,w,h,len,-q.h,0,rz),linCol(col)); };
  const pc=sf-105, PL=120, n=14, H=(a,b)=>{ const v=Math.sin(a*12.9898+b*78.233)*43758.5453; return v-Math.floor(v); };
  for(let k=0;k<=n;k++){ const s=pc-PL/2+k*8.5+.05; B(S,s,19.78,.5,7.15,.62,0xc9c8c1,0); B(S,s,19.66,.10,.9,.66,0x8c3b2e,0); }   // 柱と足元の当て板
  for(let k=0;k<n;k++){ const s=pc-PL/2+4.3+k*8.5, m=lite?9:22, op=H(k,3)<.22; for(let i=0;i<m;i++) B(S,s,19.86-(i%2?.018:0),.06,4.36/m*.94,7.1,op&&i<m*.55?0x23262a:i%2?0xa9aeb2:0x9aa0a5,.02+4.36*i/m);   // シャッターの羽根 (開いている所は暗い)
   B(S,s,19.80,.10,.10,7.3,0x5c6166,4.36); B(S,s,19.72,.05,.5,.5,0xf4f4f0,4.55);   // まぐさと番号の札
   B(G,s,19.90,.08,.78,7.5,0x22303a,4.58+.02); for(let i=1;i<5;i++) B(S,s-3.75+i*1.5,19.84,.06,.80,.06,0xd6d7d4,4.59); }
  B(S,pc,19.60,.9,.12,PL,0xb9b8b1,4.44); B(S,pc,19.2,.04,.05,PL,0x8f9497,5.35); for(let k=0;k<=60;k++) B(S,pc-PL/2+k*2,19.2,.04,.92,.04,0x8f9497,4.5);   // 2 階のひさしと手すり
  for(let k=0;k<9;k++) B(S,pc-52+k*13,25+3*H(k,1),1.8,1.0,1.5+1.2*H(k,2),0xb5b8b7,7.65);   // 屋上の室外機
  /* スタンド */
  const gc=sf-95, GL=90, col=[0x1d4f9e,0x2360b4,0x2a6cc2];
  for(let k=0;k<7;k++){ const lat=-(18.6+k*1.7), y=.7+k*.6+.12, st=lite?1.0:.5; for(let u=-GL/2+.3;u<GL/2-.2;u+=st){ const a=((u+GL/2)%15); if(a<1.3) continue; B(S,gc+u,lat-.40,.05,.40,st*.86,col[Math.floor(H(u,k)*3)],y+.10,.12); if(!lite) B(S,gc+u,lat-.05,.44,.05,st*.86,col[Math.floor(H(u,k)*3)],y); }
   for(let a=0;a<6;a++){ const s=gc-GL/2+a*15+.65; B(S,s,lat+.15,1.75,.14,1.2,0xc9c6bd,.7+k*.6); B(S,s,lat+.72,.42,.32,1.2,0xd4d1c8,.7+k*.6-.32); B(S,s-.62,lat,.05,.05,.05,0x8f9497,y); } }
  for(let k=0;k<=30;k++) B(S,gc-GL/2+k*3,-17.95,.05,1.05,.05,0x80868a,.0); for(const y of [.55,1.02]) B(S,gc,-17.95,.05,.05,GL,0x80868a,y);
  for(let k=0;k<6;k++){ const s=gc-GL/2+k*GL/5; B(S,s,-24.6,14.4,.34,.22,0x767b80,8.12); B(S,s,-24.6,14.4,.12,.12,0x767b80,7.35); for(let i=0;i<7;i++) B(S,s,-31+i*2.1,.09,.85,.09,0x767b80,7.35); }
  for(let i=0;i<8;i++) B(S,gc,-31.6+i*2,.10,.16,GL+1.6,0x8b9094,8.34); B(S,gc,-17.02,.12,.85,GL+2.2,0x1f4f9c,8.0); B(S,gc,-17.0,.16,.07,GL+2.2,0xf2f2ee,7.96);
  { const q=sc.at(V,gc,-16.92), m=new THREE.Mesh(new THREE.PlaneGeometry(26,.72),new THREE.MeshLambertMaterial({map:HV.textBoard("VICTORIA PARK  ·  ADELAIDE","#1f4f9c","#ffffff")})); m.position.set(q.x,q.y+8.43,q.z); m.rotation.y=-q.h+Math.PI/2; ctx.grp.add(m); } },
 /* 金網: 板 1 枚の灰色だった所を、ひし形の網の絵に替える (list: [x,y,z,向き] 2.5 m ごと) */
 net(ctx,list){ if(!list.length) return; const p=[],n=[],uv=[]; for(const [x,y,z,h] of list){ const fx=Math.sin(h)*1.25, fz=-Math.cos(h)*1.25, nx=Math.cos(h), nz=Math.sin(h), Q=[[-1,0],[1,0],[1,1],[-1,0],[1,1],[-1,1]]; for(const [a,b] of Q){ p.push(x+fx*a,y+b*2.55,z+fz*a); n.push(nx,0,nz); uv.push((a+1)*1.25,b*2.55); } }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(p,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(n,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); const m=new THREE.Mesh(g,this._nm||(this._nm=new THREE.MeshLambertMaterial({map:HV.fenceTex(),transparent:true,side:THREE.DoubleSide,alphaTest:.12,depthWrite:false}))); m.receiveShadow=false; m.name="pvNet"; ctx.grp.add(m); },
 /* Darwin のスタート地点の地面の絵: 舗装は砕石の写真と明るさをそろえ、芝は刈った芝の写真。車線の破線はメッシュで引く */
 darwin(D,grp,mat){ const p0=mat.onBeforeCompile, u=PVG.maps(); mat.customProgramCacheKey=()=>"pv_darwin"; mat.onBeforeCompile=(sh,r)=>{ p0.call(mat,sh,r); for(const k of ["uGOn","uRc","uGl","uGs"]) sh.uniforms[k]=u[k];
   sh.fragmentShader="uniform float uGOn; uniform sampler2D uRc; uniform sampler2D uGl; uniform sampler2D uGs;\n"+sh.fragmentShader.replace("#include <specularmap_fragment>",`if(uGOn>.5){ vec2 q=vDw.xz; vec3 c=diffuseColor.rgb; float l=dot(c,vec3(.3,.59,.11)), sat=(max(c.r,max(c.g,c.b))-min(c.r,min(c.g,c.b)))/max(l,1e-3);
     float cp=(dot(pow(texture2D(uRc,q/.62).rgb,vec3(2.2)),vec3(.2126,.7152,.0722))*.6+dot(pow(texture2D(uRc,mat2(.8,-.6,.6,.8)*q/1.9).rgb,vec3(2.2)),vec3(.2126,.7152,.0722))*.4)/.0564;
     float gy=1.-smoothstep(.16,.34,sat), rd=gy*(1.-smoothstep(.07,.115,l)), gn=smoothstep(1.02,1.12,c.g/max(c.r,1e-3))*(1.-gy), br=(1.-gy)*(1.-gn);
     vec3 lw=(pow(texture2D(uGl,q/1.35).rgb,vec3(2.2))*.6+pow(texture2D(uGl,q.yx/3.7).rgb,vec3(2.2))*.4)/.30; vec3 so=pow(texture2D(uGs,q/2.9).rgb,vec3(2.2)); float sl=dot(so,vec3(.2126,.7152,.0722))/.12;
     c*=mix(1.,cp,.75*rd+.28*(gy-rd))*mix(vec3(1.),mix(lw,vec3(1.),.35),gn)*mix(1.,clamp(sl,.4,1.8),br*.7); c*=1.+rd*.75; diffuseColor.rgb=c; }
    #include <specularmap_fragment>`); };
  const P=[], N=[]; for(const l of DARWIN_START.line){ if(l[0]!==0||l[1]<85) continue; let run=0; for(let i=2;i+3<l.length;i+=2){ const a=[l[i]/10,l[i+1]/10], b=[l[i+2]/10,l[i+3]/10], L=Math.hypot(b[0]-a[0],b[1]-a[1]); if(L<.05) continue; const ux=(b[0]-a[0])/L, uy=(b[1]-a[1])/L;
    for(let t=-(run%9);t<L;t+=9){ const t0=Math.max(0,t), t1=Math.min(L,t+3); if(t1-t0<.3) continue; const Q=[]; for(const [tt,w] of [[t0,-.06],[t0,.06],[t1,.06],[t1,-.06]]){ const e=a[0]+ux*tt-uy*w, n=a[1]+uy*tt+ux*w, [x,z]=D.toW(e,n); Q.push([x,D.fr.y+D.GAP+D.shape(e,n)+.035,z]); } const mx=(Q[0][0]+Q[2][0])/2, mz=(Q[0][2]+Q[2][2])/2, [me,mn]=D.toL(mx,mz); if(D.fr.path.some(q=>(q[0]-me)**2+(q[1]-mn)**2<150)) continue; const up=(Q[1][2]-Q[0][2])*(Q[2][0]-Q[0][0])-(Q[1][0]-Q[0][0])*(Q[2][2]-Q[0][2])>0; for(const k of up?[0,1,2,0,2,3]:[0,2,1,0,3,2]){ P.push(...Q[k]); N.push(0,1,0); } } run+=L; } }
  if(P.length){ const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(P,3)); g.setAttribute("normal",new THREE.Float32BufferAttribute(N,3)); const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({color:new THREE.Color(0xd9d7cb).convertSRGBToLinear(),polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-8})); m.receiveShadow=true; m.name="darwinLines"; grp.add(m); } },
 cone(bs,x,y,z){ if(!this._cn){ const p=[],n=[],c=[],R=[[.155,.03],[.150,.03],[.119,.25],[.119,.25],[.091,.42],[.091,.42],[.035,.72],[.0,.73]], col=[[1,.13,.01],[1,.13,.01],[1,.13,.01],[.95,.95,.92],[.95,.95,.92],[1,.13,.01],[1,.13,.01],[1,.13,.01]], M=14, tri=(a,b,d,na,cc)=>{ for(const q of [a,b,d]) p.push(...q); n.push(...na[0],...na[1],...na[2]); for(let i=0;i<3;i++) c.push(...cc); };
   for(let i=0;i<R.length-1;i++) for(let j=0;j<M;j++){ const q=(k,t)=>[R[k][0]*Math.cos(t),R[k][1],R[k][0]*Math.sin(t)], m=t=>[Math.cos(t)*.98,.2,Math.sin(t)*.98], a=j/M*6.2832, b=(j+1)/M*6.2832; if(R[i][1]===R[i+1][1]&&R[i][0]===R[i+1][0]) continue; tri(q(i,a),q(i+1,a),q(i+1,b),[m(a),m(a),m(b)],col[i+1]===col[i]?col[i]:col[i+1]); tri(q(i,a),q(i+1,b),q(i,b),[m(a),m(b),m(b)],col[i+1]===col[i]?col[i]:col[i+1]); }
   const t=tpl("box"); for(let i=0;i<t.p.length;i+=3){ p.push(t.p[i]*.38,t.p[i+1]*.035,t.p[i+2]*.38); n.push(t.n[i],t.n[i+1],t.n[i+2]); c.push(.05,.05,.052); }
   this._cn={p:new Float32Array(p),n:new Float32Array(n),uv:new Float32Array(p.length/3*2),c:new Float32Array(c)}; }
  bs.get("solid").add(this._cn,M4(x,y,z,1,1,1,x*7),linCol(0xffffff)); contactPatch(bs,x,y,z,.34,.34); },
};
(function(){
 const nil={add(){}}, sink=bs=>({reflectors:bs.reflectors,get:n=>n==="aoblob"? bs.get(n) : nil}), h=(x,z,k)=>{ const v=Math.sin(x*12.9898+z*78.233+k*37.719)*43758.5453; return v-Math.floor(v); };
 const mg=SceneMats.get; SceneMats.get=function(n){ const w=PVT.WALL[n]; if(!w||!PV.on()) return mg.call(this,n==="board"?"solid":n); const k=n+"_pv"; if(this._m[k]) return this._m[k];
  const b=mg.call(this,n==="board"?"brick":n), m=new THREE.MeshLambertMaterial({vertexColors:true,map:PVT.tex(w[0],w[1]),side:b.mat.side,polygonOffset:b.mat.polygonOffset,polygonOffsetFactor:b.mat.polygonOffsetFactor,polygonOffsetUnits:b.mat.polygonOffsetUnits}); m.color.setScalar(w[2]); if(n==="brick"||n==="storeBrick"||n==="tile"){ m.customProgramCacheKey=()=>"pv_brick"; m.onBeforeCompile=sh=>{ sh.fragmentShader=sh.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\n{ float l=dot(diffuseColor.rgb,vec3(.3,.59,.11)); diffuseColor.rgb=mix(vec3(l),diffuseColor.rgb,mix(.86,.60,smoothstep(1.9,4.5,diffuseColor.r/max(diffuseColor.g,1e-3)))); }"); }; }   // 写真の赤と塗りの赤が掛かって朱色になるのを防ぐ
  return this._m[k]={mat:m,cast:b.cast}; };
 /* 庭木・生け垣・植え込みの葉の板: PV の低木に替える (大きさと色は元の板から) */
 const lf=PR._leaf; PR._leaf=function(bs,m,col,pair){ if(!PV.on()||!bs.get||!PHOTO.use()) return lf.call(this,bs,m,col,pair); const e=m.elements, sx=Math.hypot(e[0],e[1],e[2]), sy=Math.hypot(e[4],e[5],e[6]), sz=Math.hypot(e[8],e[9],e[10]), H=1.62*sy, x=e[12], y=e[13], z=e[14], a=[col.r,col.g,col.b], b=[.162,.203,.081]; if(!(H>.05)) return;
  PV.rec(bs,h(x,z,1)<.5?"bush0":"bush1",x,y-.80*sy,z,H,Math.min(1.7,Math.max(.7,(sx+sz)*.98/H)),h(x,z,2)*6.283,a.map((v,i)=>.30*(.9+.2*h(x,z,3))+.70*Math.min(4,v/b[i]))); };
 /* 曲がり角の内側を埋める地面 (Town.infill) は、本来の地面と同じ高さで混ざって見えるので奥へずらす */
 if(typeof Town!=="undefined"){ const i0=Town.infill; Town.infill=function(ctx){ i0.call(this,ctx); if(!PV.on()) return; const M=ctx.grp.children[ctx.grp.children.length-1]; if(!M||M.name!=="townInfill") return; if(!PVT.gi||PVT.gi.b!==M.material){ const m=makeGroundMaterial(); m.polygonOffset=true; m.polygonOffsetFactor=3; m.polygonOffsetUnits=600; PVT.gi={b:M.material,m}; } M.material=PVT.gi.m; }; }
 /* 無地の面 (solid): 近くで、コンクリート・塗装の細かなむらと雨だれを薄く重ねる。歩道: 縦の面で絵が引き伸ばされる所は、面の向きに合わせて貼り直す */
 const sm=SceneMats.get; SceneMats.get=function(n){ const so=n==="solid"||n==="solidB"||n==="solidDS", pa=n==="pavement"; if(!so&&!pa||!PV.on()) return sm.call(this,n); const k=n+"_pv"; if(this._m[k]) return this._m[k]; const b=sm.call(this,n), m=new THREE.MeshLambertMaterial({vertexColors:true,map:pa?b.mat.map:null,side:b.mat.side}); m.extensions={derivatives:true}; m.customProgramCacheKey=()=>"pv_"+(pa?"pave":"solid"); const u={uSg:{value:PVT.tex("w-render",.5)}};
  m.onBeforeCompile=sh=>{ sh.uniforms.uSg=u.uSg; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPs;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPs=position; vPs.xz-=uPvO;"); sh.fragmentShader="uniform sampler2D uSg; varying vec3 vPs;\n"+sh.fragmentShader.replace("#include <map_fragment>",pa?PVT.PAVE:PVT.SOLID); }; return this._m[k]={mat:m,cast:b.cast}; };
 if(typeof Scenery!=="undefined"){ let k0=Scenery._kerbMat; Object.defineProperty(Scenery,"_kerbMat",{configurable:true,set(v){ k0=v; },get(){ if(!PV.on()) return k0; if(!PVT.km){ const m=PVT.km=new THREE.MeshLambertMaterial({color:new THREE.Color(0xb9b4a8).convertSRGBToLinear(),side:THREE.DoubleSide}), u={uSg:{value:PVT.tex("w-render",.5)}}; m.extensions={derivatives:true}; m.customProgramCacheKey=()=>"pv_kerb"; m.onBeforeCompile=sh=>{ sh.uniforms.uSg=u.uSg; sh.uniforms.uPvO=PV.u.uPvO; sh.vertexShader="uniform vec2 uPvO; varying vec3 vPs;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvPs=position; vPs.xz-=uPvO;"); sh.fragmentShader="uniform sampler2D uSg; varying vec3 vPs;\n"+sh.fragmentShader.replace("#include <map_fragment>",PVT.SOLID); }; } return PVT.km; }}); }
 const d0=PR._detail; PR._detail=function(bs,L,ry,x,y,z,w,d,hh,ew,ed,opt){ d0.call(this,bs,L,ry,x,y,z,w,d,hh,ew,ed,opt); if(PV.on()&&bs.get) PVT.house(bs,L,ry,x,y,z,w,d,hh,ew,ed); };
 const f0=PR.footprint; PR.footprint=function(bs,x,y,z,ry,L,W,H,o){ f0.call(this,bs,x,y,z,ry,L,W,H,o); if(PV.on()&&o.kind==="big"&&o.det&&!o.heritage){ const c=Math.cos(ry), s=Math.sin(ry); PVT.big(bs,(a,b)=>[x+a*c+b*s,z-a*s+b*c],ry,x,y,z,L,W,H,o); } };
 const so0=PR.solarCar; PR.solarCar=function(bs,x,y,z,ry,kind,col){ if(!PV.on()||!bs.get) return so0.call(this,bs,x,y,z,ry,kind,col); so0.call(this,sink(bs),x,y,z,ry,kind,col); PVT.solar(bs,x,y,z,ry,kind,col); };
 const p0=PR.palm; PR.palm=function(bs,x,y,z,sc=1){ if(!PV.on()||!bs.get) return p0.call(this,bs,x,y,z,sc);
  let T=null; const S=sink(bs), g=S.get; S.get=n=>n==="bark"?{add(t,m,c){ if(!T) T=[t,m.clone(),c]; }}:g(n); p0.call(this,S,x,y,z,sc); if(!T) return; bs.get("bark").add(T[0],T[1],linCol([0x8d8272,0x9a9082,0x7f7466][Math.floor(h(x,z,1)*3)]));
  const e=T[1].elements, tx=e[12]+e[4], ty=e[13]+e[5], tz=e[14]+e[6], n=24, len=sc*(3.3+.7*h(x,z,2)), B=bs.get("palm"), C=new THREE.Color();   // 幹の型は高さ 1: 行列の 2 列目が先端
  for(let i=0;i<n;i++){ const q=i/n, a=i*2.39996+h(x,z,i+5)*.4, k=q<.30?0:q<.76?1:2, r=h(x,z,i+40), old=k===2&&r<.55; C.setRGB(...(old?[1.55,.98,.55]:k===0?[.66,.74,.62]:[.50+.16*r,.60+.12*r,.56])); C.multiplyScalar(old?.72:1);
   B.add(PVT.frond(k),M4(tx,ty+.05*sc,tz,len*(k===2?.86:1),len*(.86+.25*r),len*(k===2?.86:1),a,-(r-.5)*.34,(h(x,z,i+80)-.5)*.5),C); }
  bs.get("solid").add(tpl("cyl8"),M4(tx,ty-.75*sc,tz,.16*sc,.85*sc,.16*sc),linCol(0x73804a)); for(let i=0;i<5;i++){ const a=i*1.257+h(x,z,3)*6; bs.get("solid").add(tpl("ico0"),M4(tx+Math.cos(a)*.26*sc,ty-.28*sc-.12*(i%2),tz+Math.sin(a)*.26*sc,.12*sc,.15*sc,.12*sc),linCol(i%2?0x7f7a3a:0x6b5a35)); } };
})();
