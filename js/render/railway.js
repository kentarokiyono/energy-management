"use strict";
/* ============ 踏切 ============
 地形に沿った線路 (砕石の道床・枕木・レール)、道を横切る所のコンクリートの板、豪州の踏切の標識 (X 形の板・2 灯の警報灯・STOP ON RED SIGNAL)。
 原点は道の中央、x = 右、z = 手前。鉄道の橋 (立体交差) は Scenery.gradeSeps が描く */
const Railway={
 _t:null, _m:null,
 /* 警報機の板: 上から X 形の RAILWAY CROSSING、赤い灯 2 つの黒い板、STOP ON RED SIGNAL */
 tex(){ if(this._t) return this._t; const W=512,H=768,c=document.createElement("canvas"); c.width=W; c.height=H; const x=c.getContext("2d"), F="'SignAU',Arial,Helvetica,sans-serif"; x.textAlign="center"; x.textBaseline="middle";
  const arm=(a,t)=>{ x.save(); x.translate(W/2,170); x.rotate(a); x.fillStyle="#f1f0ea"; x.fillRect(-240,-38,480,76); x.strokeStyle="#15171a"; x.lineWidth=5; x.strokeRect(-233,-31,466,62); x.fillStyle="#15171a"; x.font="bold 50px "+F; x.fillText(t,0,3,430); x.restore(); };
  arm(-.52,""); x.save(); x.translate(W/2,170); x.rotate(-.52); x.fillStyle="#15171a"; x.font="bold 46px "+F; x.fillText("CROS",-150,3,140); x.fillText("SING",150,3,140); x.restore(); arm(.52,"RAILWAY");
  for(const u of [128,384]){ x.fillStyle="#f1f0ea"; x.beginPath(); x.arc(u,430,118,0,6.3); x.fill(); x.fillStyle="#121314"; x.beginPath(); x.arc(u,430,106,0,6.3); x.fill(); const g=x.createRadialGradient(u-14,416,4,u,430,46); g.addColorStop(0,"#7d2018"); g.addColorStop(.6,"#4d0f0b"); g.addColorStop(1,"#260605"); x.fillStyle=g; x.beginPath(); x.arc(u,430,46,0,6.3); x.fill(); }
  x.fillStyle="#121314"; x.fillRect(200,404,112,52);
  x.fillStyle="#f1f0ea"; x.fillRect(106,580,300,160); x.strokeStyle="#15171a"; x.lineWidth=5; x.strokeRect(114,588,284,144); x.fillStyle="#15171a"; x.font="bold 42px "+F; x.fillText("STOP ON",256,632); x.fillText("RED SIGNAL",256,690,260);
  return this._t=_tex(c,true,8); },
 mat(){ return this._m||(this._m=new THREE.MeshLambertMaterial({map:this.tex(),alphaTest:.5})); },
 back(){ return this._b||(this._b=new THREE.MeshLambertMaterial({map:this.tex(),alphaTest:.5,color:0x000000,emissive:0x55595b,emissiveMap:null})); },
 bed(){ if(this._d) return this._d; const m=this._d=new THREE.MeshLambertMaterial({color:new THREE.Color(0x857c70).convertSRGBToLinear(),map:detailTex(),side:THREE.DoubleSide}); if(typeof PVG!=="undefined"&&PVG.grit) PVG.grit(m); return m; },
 /* g: 地点のまとまり, bs: 部品の束, Lw/Rw: 道の左右の幅, gy(x,z): 地面の高さ (道の中央を 0) */
 cross(g,bs,Lw,Rw,gy){
  const B=bs.get("solid"), X=170, low=GFX.key()==="low", e0=Math.max(Lw,Rw)+1.2, Y=x=>{ const a=Math.abs(x), t=clamp((a-e0)/9,0,1); return lerp(-.02,Math.max(-.02,(gy(x,-2)+gy(x,2))/2)+.40,t*t*(3-2*t)); };
  const p=[], uv=[], idx=[]; let n=0; for(let x=-X;x<=X;x+=6){ const y=Y(x), gl=Math.min(gy(x,-3),gy(x,3)); for(const [z,h] of [[-3.1,Math.min(gl,y)-.12],[-1.65,y],[1.65,y],[3.1,Math.min(gl,y)-.12]]){ p.push(x,h,z); uv.push(x*.25,z*.25); }
   if(n){ const j=(n-1)*4; for(let k=0;k<3;k++) idx.push(j+k,j+k+1,j+k+4, j+k+1,j+k+5,j+k+4); } n++; }
  const ge=new THREE.BufferGeometry(); ge.setAttribute("position",new THREE.Float32BufferAttribute(p,3)); ge.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); ge.setIndex(idx); ge.computeVertexNormals(); { const N=ge.attributes.normal.array; if(N[1+4*3*Math.floor(n/2)+3]<0) for(let i=0;i<N.length;i++) N[i]=-N[i]; }
  const bed=new THREE.Mesh(ge,this.bed()); bed.receiveShadow=true; g.add(bed);
  const [sl,rs,rt,pn,dk,gal]=[0xa39d92,0x5d4a3d,0xb9bec1,0x85817a,0x1d1c1b,0xa3a8ab].map(c=>linCol(c).clone());
  for(let x=-(low?50:110);x<=(low?50:110);x+=.685) if(Math.abs(x)>e0+.4) B.add(tpl("box"),M4(x,Y(x)-.08,0,.24,.13,2.5),sl);   // 枕木 (コンクリート)
  for(let x=-X;x<X;x+=6){ const a=Y(x), b=Y(x+6), r=Math.atan2(b-a,6); for(const z of [-.7525,.7525]){ B.add(tpl("boxC"),M4(x+3,(a+b)/2+.12,z,6.06,.15,.07,0,0,r),rs); B.add(tpl("boxC"),M4(x+3,(a+b)/2+.198,z,6.06,.012,.05,0,0,r),rt); } }
  // 道を横切る所: レールの内と外のコンクリートの板と、車輪の溝
  const c=(Rw-Lw)/2, w=Lw+Rw+1.6; for(const [z,d] of [[0,1.30],[-1.16,.62],[1.16,.62]]) B.add(tpl("box"),M4(c,-.14,z,w,.165,d),pn); for(const z of [-.685,.685]) B.add(tpl("box"),M4(c,-.14,z,w,.13,.075),dk);
  for(const z of [-.7525,.7525]) B.add(tpl("box"),M4(c,-.1,z,w+1,.145,.07),rt);
  // 停止線と警報機 (左側通行: 近づく車の左)
  B.add(tpl("box"),M4(-Lw/2,.004,6.2,Lw-.3,.012,.45),linCol(0xf2f0e6)); B.add(tpl("box"),M4(Rw/2,.004,-6.2,Rw-.3,.012,.45),linCol(0xf2f0e6));
  for(const s of [-1,1]){ const x=s<0?-(Lw+2.1):Rw+2.1, z=-s*4.6, y=gy(x,z); B.add(tpl("cyl8"),M4(x,y-.2,z,.055,4.35,.055),gal); B.add(tpl("box"),M4(x,y-.1,z,.5,.32,.5),linCol(0xb4afa5));
   const f=new THREE.Mesh(new THREE.PlaneGeometry(1.3,1.95),this.mat()); f.position.set(x,y+3.25,z-s*.075); f.rotation.y=s>0?Math.PI:0; f.castShadow=true; g.add(f); const b=new THREE.Mesh(f.geometry.clone(),this.back()); b.position.set(x,y+3.25,z-s*.07); b.rotation.y=s>0?0:Math.PI; g.add(b);
   for(const u of [-.325,.325]){ B.add(tpl("boxC"),M4(x+u,y+3.30,z-s*.19,.26,.02,.24),dk); for(const v of [-.13,.13]) B.add(tpl("boxC"),M4(x+u+v,y+3.23,z-s*.17,.02,.14,.18),dk); }   // 灯の上の庇
   B.add(tpl("box"),M4(x+s*1.5,y-.05,z+s*.3,.75,1.25,.55),linCol(0x9aa09c)); }   // 制御箱
 }
};
