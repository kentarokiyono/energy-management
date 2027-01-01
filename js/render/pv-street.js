"use strict";
/* ============ 画質「PV」の町の作り込み (家・店・倉庫) ============
 建物の位置・大きさ・当たり判定・乱数の進み方は元のまま。形は建物の座標から決まる値だけで選ぶ。
 ・店: 写真の店先に、アルミの枠・腰壁・看板の箱・扉の取っ手・看板の灯を立体で付ける。ひさしの前の帯と、歩道の置き看板・ベンチ・ごみ箱
 ・倉庫: 羽根のある巻き上げ戸・枠・車止め・看板・屋根の換気口・壁ぎわの荷物
 ・家: 玄関のひさし・ベランダ・屋根の太陽電池・冷風機・アンテナ・ガスボンベ・ごみ箱
 看板は業種だけ。実在の店名・商標は使わない */
const PVS={
 on(){ return typeof PV!=="undefined"&&PV.on()&&GFX.pvLevel()<2; },
 H(x,z,k){ const v=Math.sin(x*3.71+z*9.13+k*17.7)*43758.5453; return v-Math.floor(v); },
 SIGNS:[["TYRES & MECHANICAL","#f3c318","#15181c"],["AUTO ELECTRICAL","#1c3f73","#ffffff"],["RURAL SUPPLIES","#2d5a3c","#f4efdc"],["STEEL FABRICATION","#e9e7e0","#23272c"],["PLUMBING SUPPLIES","#1a6fa8","#ffffff"],["SELF STORAGE","#d9531e","#ffffff"],["FREIGHT DEPOT","#22262b","#f3c318"],["PANEL BEATERS","#8c1f1f","#ffffff"],
  ["HIRE CENTRE","#e06a1b","#14171a"],["TIMBER & HARDWARE","#6b4426","#f6ead2"],["TRUCK PARTS","#b01e23","#ffffff"],["REFRIGERATION","#e8eef2","#1a5c93"],["WINDSCREENS","#ffffff","#b01e23"],["IRRIGATION","#2a7b8c","#ffffff"],["MOWERS & CHAINSAWS","#1f5f3a","#f3c318"],["CARPETS & TILES","#efe9dc","#6b2f2a"],
  ["COLD STORE","#dfe9ee","#234a6b"],["ENGINEERING","#30353b","#f0f0ec"],["EARTHMOVING","#e5b324","#1b1b1b"],["WAREHOUSE  ·  TRADE ONLY","#f2f1ec","#33383d"],["OPEN 7 DAYS","#ffffff","#b01e23"],["COLD DRINKS & ICE","#1f5f9b","#ffffff"],["HOT FOOD  ·  COFFEE","#4a2f22","#f4e6c9"],["FISHING  ·  CAMPING","#2f5b46","#f4efdc"],
  ["FRESH BREAD DAILY","#b17b36","#fff8e6"],["ICE  ·  GAS  ·  BAIT","#e9f1f5","#1b5a8a"],["PARKING AT REAR","#f2f2ee","#2a2d31"],["EST. 1964","#3a3f44","#e8dfc4"],["SALE NOW ON","#c4201c","#ffffff"],["LUNCH SPECIALS","#24302b","#f3e9c8"],["NO PARKING","#ffffff","#c4201c"],["RECEPTION","#26425c","#ffffff"]],
 /* 看板の絵 1 枚 (2 列 × 16 行、横 8 : 縦 1) */
 atlas(){ if(this._at) return this._at; const cv=document.createElement("canvas"); cv.width=2048; cv.height=2048; const c=cv.getContext("2d"), G=(i)=>{ const v=Math.sin(i*91.7)*43758.5453; return v-Math.floor(v); };
  this.SIGNS.forEach(([t,bg,fg],i)=>{ const x=(i%2)*1024, y=Math.floor(i/2)*128; c.save(); c.beginPath(); c.rect(x,y,1024,128); c.clip(); c.fillStyle=bg; c.fillRect(x,y,1024,128); c.strokeStyle=fg; c.globalAlpha=.85; c.lineWidth=4; if(i%3!==1) c.strokeRect(x+10,y+10,1004,108); c.globalAlpha=1; c.fillStyle=fg; c.textAlign="center"; c.textBaseline="middle"; let f=76; const F=["bold %px 'Arial Narrow',Arial,sans-serif","bold %px Georgia,serif","900 %px Arial,Helvetica,sans-serif"][i%3]; do{ c.font=F.replace("%",f); f-=2; }while(c.measureText(t).width>900); c.fillText(t,x+512,y+67);
   for(let k=0;k<9;k++){ const a=x+G(i*9+k)*1024, g=c.createLinearGradient(0,y,0,y+128); g.addColorStop(0,`rgba(40,30,20,${.05+.13*G(k+i)})`); g.addColorStop(1,"rgba(40,30,20,0)"); c.fillStyle=g; c.fillRect(a,y,4+22*G(k*3+i),128); } c.fillStyle="rgba(255,255,255,.05)"; c.fillRect(x,y,1024,40); c.restore(); });   // 雨だれと日焼け
  const t=this._at=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=8; return t; },
 face(i){ this._fc=this._fc||[]; if(this._fc[i]) return this._fc[i]; const f=tpl("plane"), uv=f.uv.slice(), r=Math.floor(i/2); for(let k=0;k<uv.length;k+=2){ uv[k]=((i%2)+.003+.994*uv[k])/2; uv[k+1]=1-(r+1-(.02+.96*uv[k+1]))/16; } return this._fc[i]={p:f.p,n:f.n,uv}; },
 /* 看板: (x,z) の壁の面から −z (ry の向き) へ t だけ出た箱と、その表の絵 */
 sign(bs,L,ry,lx,lz,y,w,i,t=.10){ const h=w/8, S=bs.get("solid"), [a,b]=L(lx,lz-t/2), [p,q]=L(lx,lz-t-.006); S.add(tpl("box"),M4(a,y,b,w+.10,h+.10,t,ry),linCol(0x8d9398)); bs.get("pvsign").add(this.face(i),M4(p,y+.05+h/2,q,w,h,1,ry+Math.PI),linCol(0xffffff)); },
 /* 店先の立体 (retailFront の 0〜15 番)。写真の枠の位置: 左から .295 / .605 / .855、上の看板の帯は .735 から */
 front(bs,x,y,z,ry,w,h,i){ const co=Math.cos(ry), si=Math.sin(ry), S=bs.get("solid"), al=0xb9bec2, P=(u,d)=>{ const lx=(.5-u)*w; return [x+lx*co-d*si, z-lx*si-d*co]; }, B=(u,yy,d,sw,sh,sd,c)=>{ const [a,b]=P(u,d); S.add(tpl("box"),M4(a,y+yy,b,sw,sh,sd,ry),linCol(c)); }, k=this.H(x,z,i), top=h*.735;
  for(const u of [.006,.295,.605,.855,.994]) B(u,0,.045,.065,top,.09,al); B(.5,top-.05,.05,w,.09,.10,al); B(.302,0,.06,w*.60,.16,.12,[0x4a4f55,0x7a4a38,0x33505a,0x8a8578][Math.floor(k*4)]); B(.925,0,.06,w*.14,.16,.12,0x4a4f55);
  B(.73,top*.80,.05,w*.25,.06,.08,al); B(.73,0,.16,w*.22,.02,.34,0x2b2d30); { const [a,b]=P(.635,.13); S.add(tpl("cyl5"),M4(a,y+.80,b,.016,.55,.016,ry),linCol(0xdfe2e4)); }
  B(.5,top+.02,.09,w+.04,h-top,.02,0x55595e); B(.5,h-.03,.12,w+.10,.08,.24,0xd9d8d2); B(.5,top,.12,w+.06,.06,.22,0xd9d8d2);   // 看板の帯の縁
  if(w>4&&k<.7) for(const u of [.22,.5,.78]){ const [a,b]=P(u,.42); S.add(tpl("cyl8"),M4(a,y+h-.16,b,.09,.12,.09,ry),linCol(0x2b2d30)); const [e,f]=P(u,.25); S.add(tpl("box"),M4(e,y+h-.03,f,.03,.03,.36,ry),linCol(0x2b2d30)); } },
 /* 倉庫の巻き上げ戸 (L0: 建物の座標, 中心 lx, 面 lz) */
 roller(bs,L,ry,y,lx,lz,w,h,k){ const S=bs.get("solid"), B=(a,yy,d,sw,sh,sd,c,m="solid")=>{ const [p,q]=L(lx+a,lz-d); bs.get(m).add(tpl("box"),M4(p,y+yy,q,sw,sh,sd,ry),linCol(c)); }, c=[0x9aa0a5,0xc9c8c0,0x5f6a72,0x7a8a80][Math.floor(k*4)], n=Math.floor(h/.19), op=k>.72&&k<.86? .55 : 0, lo=Math.floor(n*op);
  B(0,0,-.02,w,h,.04,op?0x0d0e10:0x30343a); for(let i=lo;i<n;i++) B(0,i*h/n,.035+(i%2?.012:0),w-.10,h/n*.93,.05,c); if(op) B(0,lo*h/n-.05,.05,w-.10,.10,.09,0x30343a);
  for(const s of [-1,1]){ B(s*(w/2+.02),0,.05,.14,h+.05,.12,0x6b7076); const [p,q]=L(lx+s*(w/2+.35),lz-.55); S.add(tpl("cyl8"),M4(p,y,q,.085,1.05,.085,ry),linCol(0xe5b324)); S.add(tpl("cyl8"),M4(p,y+.72,q,.088,.14,.088,ry),linCol(0x1b1b1b)); }
  B(0,h,.16,w+.34,.42,.36,0x8d9398); B(w/2+.42,1.25,.05,.22,.34,.12,0xd9d8d2); B(0,h+.75,.22,.36,.10,.34,0x30343a); B(0,h+.73,.24,.30,.03,.28,0xfdf6df,"emis"); B(0,.005,1.0,w+.4,.02,2.0,0x9b968c); },
 shed(bs,L,ry,x,y,z,w,d,h,doors){ const S=bs.get("solid"), H=k=>this.H(x,z,k), fz=-d/2-.04, far=(u,r)=>doors.every(q=>Math.abs(q[0]-u)>r+q[1]/2);
  if(w>22) for(let i=0;i<Math.floor(w/14);i++){ const u=-w/2+7+i*(w-14)/Math.max(1,Math.floor(w/14)-1), W=3.6+H(i+70)*1.4, hh=Math.min(h-.9,3.4+H(i+80)); if(H(i+60)<.55&&far(u,W/2+1.6)&&Math.abs(Math.abs(u)-w*.42)>W/2+1.2){ this.roller(bs,L,ry,y,u,fz,W,hh,H(i+90)); doors.push([u,W]); } }
  if(H(100)<.78&&h>3.6){ const W=Math.min(w*.55,4+H(101)*5.5), yy=Math.max(2.9,h-.55-W/8), u=(H(102)-.5)*(w-W-1); let hi=0; for(const q of doors) if(Math.abs(q[0]-u)<(q[1]+W)/2) hi=Math.max(hi,q[2]||0); if(yy>hi+.45) this.sign(bs,L,ry,u,fz-.02,yy,W,Math.floor(H(103)*20)); }
  for(let i=0;i<Math.min(8,Math.floor(w/9));i++){ const [a,b]=L(-w/2+4.5+i*9,0), t=y+h-.3; S.add(tpl("cyl8"),M4(a,t,b,.24,.3+Math.min(1.8,d*.07)+.45,.24,ry),linCol(0xa9adae)); S.add(tpl("ico1"),M4(a,t+.3+Math.min(1.8,d*.07)+.62,b,.36,.30,.36,ry),linCol(0xc6caca)); }   // 屋根の換気口
  /* 壁ぎわの荷物 (戸の前は空ける) */
  for(let i=0;i<Math.min(6,Math.floor(w/7));i++){ const u=-w/2+2.2+(w-4.4)*H(i+110), k=H(i+120); if(!far(u,1.5)||Math.abs(Math.abs(u)-w*.42)<1.4||k>.72) continue; const B=(du,yy,o,sw,sh,sd,c,r=0)=>{ const [a,b]=L(u+du,-d/2-o); S.add(tpl("box"),M4(a,y+yy,b,sw,sh,sd,ry+r),linCol(c)); }, C=(du,yy,o,r,hh,c)=>{ const [a,b]=L(u+du,-d/2-o); S.add(tpl("cyl12"),M4(a,y+yy,b,r,hh,r,ry),linCol(c)); };
   if(k<.26){ const n=3+Math.floor(H(i+130)*7); for(let j=0;j<n;j++){ const r=(H(i+j+140)-.5)*.06; for(const q of [-.5,0,.5]) B(0,j*.145,.75+q*.9,1.16,.09,.10,0x8a7353,r); for(let v=0;v<5;v++) B(-.5+v*.25,j*.145+.09,.75,.14,.022,1.1,0xa58c67,r); } }
   else if(k<.46){ for(let j=0;j<2+Math.floor(H(i+130)*3);j++) C(-.6+j*.62,0,.55+.1*H(j+i),.29,.88,[0x2a5aa0,0x8c1f1f,0x33505a,0xc7a22a][Math.floor(H(i+j+150)*4)]); }
   else if(k<.60){ B(0,.12,1.0,2.3,1.25,1.5,0x3f6b52); B(0,1.37,1.0,2.36,.06,1.56,0x2f5540); for(const s of [-.9,.9]) C(s,0,.5,.09,.12,0x18191b); }
   else { for(let j=0;j<4;j++) C(0,j*.22,.55,.36,.20,0x17181a); C(.75,0,.55,.36,.20,0x17181a); } } },
 /* 通り沿いの店のひさしの前と歩道 */
 shop(bs,L,ry,x,y,z,w,d,h){ const S=bs.get("solid"), H=k=>this.H(x,z,k), n=Math.max(1,Math.round(w/9)), bw=w/n, fz=-d/2-2.98, B=(u,yy,lz,sw,sh,sd,c,r=0)=>{ const [a,b]=L(u,lz); S.add(tpl("box"),M4(a,y+yy,b,sw,sh,sd,ry+r),linCol(c)); }, col=[0x2f5d50,0x7a2e22,0xe4e0d6,0x33505a,0xb08a3a,0x3a3f44];
  for(let i=0;i<n;i++){ const u=-w/2+bw*(i+.5); B(u,2.86,fz,bw-.02,.38,.07,col[Math.floor(H(i)*6)]); if(H(i+10)<.62) this.sign(bs,L,ry,u,fz-.03,2.84,Math.min(3.0,bw*.5),20+Math.floor(H(i+20)*10),.03);
   if(H(i+30)<.55){ const q=u+(H(i+31)-.5)*bw*.6, r=(H(i+32)-.5)*.5; for(const s of [-1,1]){ const e=s*.19, [a,b]=L(q-e*Math.sin(-r),-d/2-2.35+e*Math.cos(r)); S.add(tpl("box"),M4(a,y+.02,b,.62,.98,.03,ry+r,-s*.18),linCol([0x23272b,0xf2f2ee,0x7a2e22][Math.floor(H(i+33)*3)])); } }   // 置き看板
   if(H(i+40)<.5){ const q=u-bw*.28; for(const v of [0,.13,.26]) B(q,.44,-d/2-.42-v,1.6,.035,.11,0x8a6a45); for(const v of [.12,.27]) B(q,.44+v,-d/2-.30,1.6,.11,.03,0x8a6a45); for(const s of [-.68,.68]) B(q+s,0,-d/2-.52,.05,.80,.44,0x2b2d30); }   // ベンチ
   if(H(i+50)<.35){ const [a,b]=L(u+bw*.42,-d/2-2.55); S.add(tpl("cyl12"),M4(a,y,b,.24,.86,.24,ry),linCol(0x3a4a42)); S.add(tpl("cyl12"),M4(a,y+.86,b,.26,.08,.26,ry),linCol(0x23272b)); } }
  for(let i=0;i<Math.ceil(w/14);i++){ const [a,b]=L((H(i+60)-.5)*w*.8,d*(H(i+61)-.3)*.4); S.add(tpl("box"),M4(a,y+h-.2,b,1.5,1.25,1.1,ry),linCol(0xc9ccc9)); }   // 屋上の室外機
  B(0,3.02,-d/2-1.5,w-.1,.05,.06,0x8d9398); },
 /* 家 (w: 正面の幅, d: 奥行き, h: 軒の高さ, ew/ed: 屋根の大きさ, o: 屋根の形など) */
 home(bs,L,ry,x,y,z,w,d,h,ew,ed,doorX){ const S=bs.get("solid"), H=k=>this.H(x,z,k), o=this.cur||{}, ov=(ed-d)/2, lift=o.lift||ov>1.1, B=(a,yy,b,sw,sh,sd,c,rx=0,m="solid")=>{ const [p,q]=L(a,b); bs.get(m).add(tpl("box"),M4(p,y+yy,q,sw,sh,sd,ry,rx),linCol(c)); }, C=(a,yy,b,r,hh,c)=>{ const [p,q]=L(a,b); S.add(tpl("cyl8"),M4(p,y+yy,q,r,hh,r,ry),linCol(c)); }, wood=[0xf0ede4,0xd9d2c0,0x6b4a32,0x3a3f44][Math.floor(H(200)*4)];
  if(!lift&&h>2.2&&h<4.5){ const k=H(201);
   if(k<.42){ const W=w*(H(202)<.5?.97:.62), u=W>w*.9?0:clamp(doorX,-(w-W)/2,(w-W)/2), dep=1.55, e=ed/2, a=Math.atan(.34/dep); B(u,h-.24,-e-dep/2,W+.2,.05,dep+.06,[0xc4c7c6,0xa9aba6,0x8d3b2a,0x55635a,0xd9d6c8][Math.floor(H(203)*5)],-a,"corr"); B(u,h-.56,-e-dep+.06,W+.1,.18,.07,wood);
    const n=Math.max(1,Math.round(W/2.9)), sl=e+dep-d/2; for(let i=0;i<=n;i++) B(u-W/2+.08+i*(W-.16)/n,0,-e-dep+.08,.10,h-.42,.10,wood); B(u,-.30,-d/2-sl/2,W+.1,.42,sl,0xa39c90);
    if(H(204)<.5) for(let i=0;i<n;i++){ const c=u-W/2+.08+(i+.5)*(W-.16)/n; if(Math.abs(c-doorX)<1.1) continue; B(c,.95,-e-dep+.08,(W-.16)/n,.06,.06,wood); for(let j=1;j<9;j++) B(u-W/2+.08+(i+j/9)*(W-.16)/n,.16,-e-dep+.08,.03,.80,.03,wood); }
    if(H(205)<.5) for(const s of [0,.75]) B(doorX+1.6+s,.12,-d/2-.55,.55,.42,.55,[0x7a5a3c,0xe8e4da,0x33505a][Math.floor(H(206)*3)]); }   // ベランダ
   else if(k<.80){ B(doorX,h-.32,-ed/2-.55,2.3,.06,1.25,0xb7b9b4,-.14,"corr"); for(const s of [-1,1]) B(doorX+s*1.05,0,-ed/2-1.08,.10,h-.42,.10,wood); B(doorX,-.30,-d/2-(ov+1.2)/2,2.5,.42,ov+1.2,0xa39c90); }   // 玄関のひさし
   else B(doorX,-.30,-d/2-.45,1.6,.42,.9,0xa39c90); }
  B(doorX,1.0,-d/2-.10,.03,.10,.05,0xc9a23a); B(doorX+.86,1.55,-d/2-.05,.12,.20,.10,0xfdf1cf,0,"emis");
  /* 屋根の上: 太陽電池・冷風機・アンテナ */
  if(!lift&&!o.tile&&(!o.rf||o.rf===2||o.rf===3)){ const half=ed/2, rise=Math.min(2.4,d*(o.reg==="dwn"?.12:.22)), pit=Math.atan(rise/half), RY=v=>h+rise*(1-Math.abs(v)/half), s=Math.cos(ry)<0?1:-1, hip=o.rf===2?0:half*.9;
   if(H(210)<.42){ const n=Math.min(8,Math.floor((ew-2*hip*.55-1)/1.03)); for(let i=0;i<n;i++) for(let j=0;j<(H(211)<.5?2:1);j++){ const v=s*(half*.36+j*1.45), u=(i-(n-1)/2)*1.03; if(Math.abs(v)>half-.9) continue; B(u,RY(v)+.05,v,1.0,.045,1.40,0x0b1220,s*pit); B(u,RY(v)+.047,v,1.03,.040,1.43,0x9aa0a5,s*pit); } }
   if(o.reg==="out"&&H(212)<.6){ const u=(H(213)-.5)*Math.max(1,ew-ed)*.7, v=-s*half*.30; B(u,RY(v)-.35,v,1.10,1.15,1.10,[0xc9bfa8,0xd9d6c8,0x8a8577][Math.floor(H(214)*3)]); for(let i=0;i<5;i++) B(u,RY(v)+.0+i*.13,v,1.14,.035,1.14,0x6b665a); B(u,RY(v)+.80,v,.95,.06,.95,0xb8b09a); }
   if(H(215)<.7){ const u=(H(216)-.5)*Math.max(1,ew-ed)*.9, [p,q]=L(u,0); C(u,h+rise-.1,0,.02,2.1,0x9aa0a5); for(let i=0;i<6;i++) S.add(tpl("box"),M4(p,y+h+rise+1.55+(i>3?.25:0),q,.55+i*.09,.015,.015,ry+.5*H(217)+.0),linCol(0xa9adb0)); S.add(tpl("box"),M4(p,y+h+rise+1.75,q,.02,.02,1.5,ry+.5*H(217)),linCol(0xa9adb0)); } }
  /* 横の壁ぎわ: ごみ箱・ガスボンベ・電気の箱 */
  { const s=H(220)<.5?-1:1; if(H(221)<.75) for(let i=0;i<2;i++){ const a=s*(w/2+.42), b=-d*.30+i*.72, c=[0x23272b,0x2f5540][i]; B(a,.08,b,.55,.86,.58,c); B(a,.94,b,.60,.06,.66,[0xa82a22,0xe0b52a][i]); } if(H(222)<.6) for(let i=0;i<2;i++) C(-s*(w/2+.26),0,-d*.12+i*.42,.18,1.25,0xe8e8e4); B(-s*(w/2+.06),1.25,-d*.34,.14,.60,.42,0xb9bdc0); } },
};
(function(){ if(typeof PR==="undefined") return;
 /* 店の写真は細かい絵で、看板の絵の材質を足す。塗り壁・れんがの色は、日に焼けた色へ寄せる */
 const g0=SceneMats.get; SceneMats.get=function(n){ if(n==="pvyard"){ if(!this._m.pvyard) this._m.pvyard={mat:PVG.yard(),cast:false}; return this._m.pvyard; } if(n==="pvsign"){ if(!this._m.pvsign) this._m.pvsign={mat:new THREE.MeshLambertMaterial({vertexColors:true,map:PVS.atlas()}),cast:false}; return this._m.pvsign; }
  const r=g0.call(this,n), m=r&&r.mat; if(m&&!m._pvs&&(n==="renderWall"||n==="storeBrick"||n==="board")&&typeof PV!=="undefined"&&PV.on()){ m._pvs=true; const p=m.onBeforeCompile, k=m.customProgramCacheKey.call(m); m.customProgramCacheKey=()=>k+"_sun"; m.onBeforeCompile=(sh,R)=>{ p.call(m,sh,R); sh.fragmentShader=sh.fragmentShader.replace("#include <color_fragment>","#include <color_fragment>\n{ float a=max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)), b=min(diffuseColor.r,min(diffuseColor.g,diffuseColor.b)), s=(a-b)/max(a,1e-3); diffuseColor.rgb=mix(diffuseColor.rgb,vec3(dot(diffuseColor.rgb,vec3(.3,.59,.11)))*vec3(1.06,1.,.93),.52*smoothstep(.35,.85,s)); }"); }; } return r; };
 const rf=retailFront; retailFront=function(bs,x,y,z,ry,w,h,i){ rf(bs,x,y,z,ry,w,h,i); if(i<16&&w>2.4&&h>2.4&&PVS.on()&&bs.get) PVS.front(bs,x,y,z,ry,w,h,i); };
 const hd=PVT.house; PVT.house=function(bs,L,ry,x,y,z,w,d,h,ew,ed){ hd.call(this,bs,L,ry,x,y,z,w,d,h,ew,ed); if(PVS.on()) PVS.home(bs,L,ry,x,y,z,w,d,h,ew,ed,PVS.doorX||0); };
 const dt=PR._detail; PR._detail=function(bs,L,ry,x,y,z,w,d,hh,ew,ed,opt){ PVS.doorX=opt&&opt.doorX||0; return dt.call(this,bs,L,ry,x,y,z,w,d,hh,ew,ed,opt); };
 /* ロードハウス: 敷地は歩道の敷石でなく、日に焼けた舗装と給油機の下のコンクリートの床。冷凍庫・ガスボンベの籠・車止め・屋上の機械・軒下の明かり */
 const rh=PR.roadhouse; PR.roadhouse=function(bs,x,y,z,ry,road){ if(typeof PV==="undefined"||!PV.on()||typeof PVG==="undefined"||!bs.get) return rh.call(this,bs,x,y,z,ry,road); const own=Object.prototype.hasOwnProperty.call(bs,"get"), g=bs.get, pc=linCol(0x8f8a82).clone();
  bs.get=n=>{ if(n!=="pavement") return g.call(bs,n); const b=g.call(bs,"pvyard"); return {add:(t,m,c,...a)=>b.add(t,m,pc,...a)}; }; try{ rh.call(this,bs,x,y,z,ry,road); } finally{ if(own) bs.get=g; else delete bs.get; }
  const c=Math.cos(ry), s=Math.sin(ry), L=(u,v)=>[x+u*c+v*s,z-u*s+v*c], S=bs.get("solid"), B=(u,h,v,w,hh,d,col,m="solid")=>{ const [a,b]=L(u,v); bs.get(m).add(tpl("box"),M4(a,y+h,b,w,hh,d,ry),linCol(col)); }, C=(u,h,v,r,hh,col)=>{ const [a,b]=L(u,v); S.add(tpl("cyl12"),M4(a,y+h,b,r,hh,r,ry),linCol(col)); }, H=k=>PVS.H(x,z,k), open=!(road&&road.closed);
  const sl=boxMetric(18.4,.03,10.6,3,3), [a0,b0]=L(0,-6); bs.get("pvyard").add(sl,M4(a0,y-.004,b0,1,1,1,ry),linCol(0xb9b4a8)); for(const u of [-6.1,-3.05,3.05,6.1]) B(u,.022,-6,.02,.008,10.6,0x6d6a62); for(const v of [-8.6,-3.4]) B(0,.022,v,18.4,.008,.02,0x6d6a62);   // 床の目地
  if(!open||!PVS.on()) return; for(const u of [-5.5,0,5.5]) for(const v of [-7.9,-4.1]){ C(u,0,v,.075,.95,0xe5b324); C(u,.62,v,.077,.12,0x1b1b1b); }   // 給油機の前の車止め
  for(const u of [-5.6,-1.9,1.9,5.6]) for(const v of [-8,-4]) B(u,4.56,v,.95,.03,.28,0xfff7e0,"emis");   // 軒下の明かり
  const q=H(1)<.5?-1:1; B(q*2.05,.02,1.75,1.75,1.72,.72,0xe9edf0); B(q*2.05,1.74,1.75,1.80,.20,.76,0x1f5f9b); for(const e of [-.43,.43]){ B(q*2.05+e,.22,1.37,.80,1.36,.03,0xf6f8f9); B(q*2.05+e*.18,.72,1.345,.04,.34,.04,0x8d9398); } { const [a,b]=L(q*2.05,1.365); bs.get("pvsign").add(PVS.face(21),M4(a,y+1.84,b,1.5,.19,1,ry+Math.PI),linCol(0xffffff)); }   // 氷の冷凍庫
  const k=-q; for(const u of [-.62,.62]) for(const v of [1.45,2.15]) B(k*9.0+u,0,v,.05,1.65,.05,0xb9bdc1); for(let i=0;i<6;i++) B(k*9.0,.10+i*.30,1.44,1.26,.02,.02,0xb9bdc1); B(k*9.0,1.63,1.8,1.34,.05,.80,0xb9bdc1); for(let i=0;i<3;i++) for(const h of [.08,.82]){ C(k*9.0-.40+i*.40,h,1.8,.155,.48,0xe8e8e4); C(k*9.0-.40+i*.40,h+.48,1.8,.07,.10,0x8d9398); }   // ガスボンベの籠
  for(const u of [-6.6,6.9]){ B(u,0,1.6,.52,.95,.52,0x2f4a3a); B(u,.95,1.6,.56,.10,.56,0x1f2a24); } for(let i=0;i<3;i++){ B(-6+i*5.2,5.02+H(i+4)*.2,6.0+H(i+7)*3,1.5,1.0,1.1,0xc9ccc9); }   // ごみ箱・屋上の機械
 };
 /* 道をまたぐ横断幕: 柱はトラスと土台 */
 if(typeof Scenery!=="undefined"){ const bn=Scenery.banner; Scenery.banner=function(ctx,s,lat,w,text,bg,fg,hgt=4.8){ if(typeof PV==="undefined"||!PV.on()||typeof PVH==="undefined") return bn.call(this,ctx,s,lat,w,text,bg,fg,hgt); const AL=0xa7adb2, h=hgt+1.2; PVH.swap(ctx.bs,{["0.35,"+h.toFixed(2)+",0.35"]:K=>{ PVH.truss(K,h+.15,.34,.34,AL,"y",.026); K.box(0,0,0,.95,.06,.95,0x6b7076); for(const a of [-1,1]) for(const b of [-1,1]) K.box(a*.33,.06,b*.33,.24,.16,.24,0x55595e); }},()=>bn.call(this,ctx,s,lat,w,text,bg,fg,hgt));
   const q=this.at(ctx.view,s,lat), M=new THREE.Matrix4().makeRotationY(-q.h); M.setPosition(q.x,q.y,q.z); const K=PVH.kit(ctx.bs,M); const T=new THREE.Matrix4().copy(M); T.setPosition(q.x,q.y+hgt+1.17,q.z); PVH.truss(PVH.kit(ctx.bs,T),w,.30,.30,AL,"x",.022); K.box(0,hgt-.20,0,w,.05,.05,AL); for(const a of [-1,1]) for(const t of [hgt-.14,hgt+1.12]) for(let i=0;i<9;i++) K.box(a*(w/2-.2)*(i/8),t,0,.03,.06,.03,0x2b2d30); }; }
 const fp=PR.footprint; PR.footprint=function(bs,x,y,z,ry,L,W,H,o){ if(!PVS.on()||!bs.get) return fp.call(this,bs,x,y,z,ry,L,W,H,o); PVS.cur={rf:o.roof||0,reg:o.reg,tile:false}; const c=Math.cos(ry), s=Math.sin(ry), Lf=(a,b)=>[x+a*c+b*s,z-a*s+b*c], big=o.kind==="big"&&o.det&&!o.heritage;
  if(!big||o.shop){ fp.call(this,bs,x,y,z,ry,L,W,H,o); if(big) PVS.shop(bs,Lf,ry,x,y,z,L,W,H); PVS.cur=null; return; }
  /* 倉庫の戸 (無地の板 1 枚) は、羽根のある巻き上げ戸に替える */
  const own=Object.prototype.hasOwnProperty.call(bs,"get"), g=bs.get, doors=[]; bs.get=n=>{ const b=g.call(bs,n); if(n!=="solid") return b; return {add:(t,m,col,...a)=>{ const e=m.elements; if(!doors.length&&t===tpl("box")&&Math.abs(Math.hypot(e[8],e[9],e[10])-.1)<.002&&Math.hypot(e[4],e[5],e[6])>2.4&&Math.hypot(e[0],e[1],e[2])>.8&&Math.abs(col.r-col.g)<.03&&col.r<.12){ const dx=e[12]-x, dz=e[14]-z; doors.push([dx*c-dz*s,Math.hypot(e[0],e[1],e[2]),Math.hypot(e[4],e[5],e[6])]); return; } return b.add(t,m,col,...a); }}; };
  try{ fp.call(this,bs,x,y,z,ry,L,W,H,o); } finally{ if(own) bs.get=g; else delete bs.get; }
  for(const q of doors.slice()) PVS.roller(bs,Lf,ry,y,q[0],-W/2-.04,q[1],q[2],PVS.H(x,z,300)); PVS.shed(bs,Lf,ry,x,y,z,L,W,H,doors); PVS.cur=null; };
})();
