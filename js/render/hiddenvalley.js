"use strict";
/* ============ Hidden Valley Raceway (ダーウィン) 会場生成 ============
 座標: x=東, y=標高, z=-北 [m] / 原点 = S/F (メインストレート中央)
 中心線 = OSM, 標高・ピットレーン・走行ライン = Assetto Corsa AIライン由来 (js/data/hidden-valley.js)
 周回 = 反時計回り。メインストレートは南西→北東、ピットは南側、ドラッグストリップは北側(コース内側)に並行 */
const HV={
HALF_W:5.0,              // 既定のコース半幅 (実幅は HV_DATA.half_width: ストレート約16m・他約9.7m)
STRIP_OFF:-21,           // ドラッグストリップ中心の横オフセット (負=北/左, kn5の路面から: コース北端に接する)
GARAGES:30,              // ピットガレージ数 (施錠できるガレージ 30 棟)
GARAGE_W:13.5,           // 1区画の間口 [m]
GARAGE_AL0:-195.75,      // 最初の区画中心 (ストレート座標, 30 区画を S/F 中心にそろえる)
STRIP_HALF:6.9,          // ドラッグストリップ半幅 (約14m)
SLALOM_FROM_NE:110,      // ドラッグストリップ北東端からスラローム開始線まで [m]
BRAKE_X:386,             // スラローム開始線→制動開始線 [m]
_cache:null,
/* 中心線・法線・曲率 */
track(){
 if(this._cache) return this._cache;
 const C=HV_DATA.centre, n=C.length;
 const pts=C.map(p=>new THREE.Vector3(p[0],p[1],p[2]));
 const fwd=[], right=[], curv=new Array(n), s=new Array(n);
 for(let i=0;i<n;i++){
  const a=pts[(i-1+n)%n], b=pts[(i+1)%n];
  const fx=b.x-a.x, fz=b.z-a.z, L=Math.hypot(fx,fz)||1;
  fwd.push([fx/L,fz/L]); right.push([-fz/L,fx/L]);
 }
 let acc=0;
 for(let i=0;i<n;i++){
  s[i]=acc; const b=pts[(i+1)%n]; acc+=Math.hypot(b.x-pts[i].x,b.z-pts[i].z);
  const a=pts[(i-2+n)%n], c=pts[(i+2)%n];
  const h1=Math.atan2(pts[i].x-a.x,-(pts[i].z-a.z)), h2=Math.atan2(c.x-pts[i].x,-(c.z-pts[i].z));
  let dh=h2-h1; if(dh>Math.PI)dh-=2*Math.PI; if(dh<-Math.PI)dh+=2*Math.PI;
  curv[i]=dh/(Math.hypot(c.x-pts[i].x,c.z-pts[i].z)+Math.hypot(pts[i].x-a.x,pts[i].z-a.z)||1)*2; // +=右旋回
 }
 // メインストレートの向き (S/F 前後 ±150m の主成分)
 let sx=0,sz=0; for(let k=-50;k<=50;k++){ const f=fwd[(k+n)%n]; sx+=f[0]; sz+=f[1]; }
 const L=Math.hypot(sx,sz); const sd=[sx/L,sz/L], sr=[-sd[1],sd[0]];
 const hw=HV_DATA.half_width? HV_DATA.half_width.slice() : new Array(n).fill(this.HALF_W);
 this._cache={pts,fwd,right,curv,s,n,len:acc,sd,sr,hw};
 return this._cache;
},
/* ストレート座標系 (along=北東+, lat=南+) → ワールド */
/* 人が車体に重ならないよう、車の中心 c から r 以内なら横へよける */
aside(v,c,r=1.4){ return Math.abs(v-c)<r? c+(v<c?-r:r) : v; },
SW(along,lat){ const T=this.track(); return [T.sd[0]*along+T.sr[0]*lat, T.sd[1]*along+T.sr[1]*lat]; },
/* ドラッグストリップの範囲 (along) */
stripRange(){ return [-430,470]; },
/* 試験用ローカル座標系: 原点と +x 方向 (ワールド) */
frames(){
 const T=this.track(), [a0,a1]=this.stripRange();
 const neAlong=a1, slAlong=neAlong-this.SLALOM_FROM_NE;
 const [ox,oz]=this.SW(slAlong,this.STRIP_OFF);
 const dir=[-T.sd[0],-T.sd[1]];              // 南西向き
 const [fx,fz]=this.SW(55,205);              // PIT PADDOCK 駐車場 (ピット/パドックの更に南)
 return { strip:{x:ox,z:oz,y:0.06,dir}, fig8:{x:fx,z:fz,y:0.06,dir:[T.sd[0],T.sd[1]]} };
},
frameMatrix(fr){
 const th=Math.atan2(-fr.dir[1],fr.dir[0]);  // ローカル+x → dir
 return new THREE.Matrix4().makeRotationY(th).setPosition(fr.x,fr.y,fr.z);
},
/* ---------- 地形 ---------- */
flatAreas(){ // [along0,along1,lat0,lat1] (ストレート座標) — 舗装・整地エリア
 const [a0,a1]=this.stripRange();
 return [
  [a0,a1,this.STRIP_OFF-this.STRIP_HALF-4,this.STRIP_OFF+this.STRIP_HALF+4],   // ドラッグストリップ
  [-520,330,3,48],      // ピットレーン(入口〜出口)/ガレージ
  [-260,300,48,140],    // パドック
  [-120,260,140,270],   // PIT PADDOCK 駐車場
  [-300,-200,-120,-50], // 観客駐車場(コース内)
 ];
},
onStrip(x,z,m=0){ const T=this.track(), [a0,a1]=this.stripRange(), al=x*T.sd[0]+z*T.sd[1], lt=x*T.sr[0]+z*T.sr[1];
 return al>a0-m&&al<a1+m&&Math.abs(lt-this.STRIP_OFF)<this.STRIP_HALF+m; },
inFlat(x,z,m=0){
 const T=this.track();
 const al=x*T.sd[0]+z*T.sd[1], lt=x*T.sr[0]+z*T.sr[1];
 for(const r of this.flatAreas()) if(al>r[0]-m&&al<r[1]+m&&lt>r[2]-m&&lt<r[3]+m) return true;
 return false;
},
nearestTrack(x,z){
 const T=this.track(); let bd=1e18, bi=0;
 for(let i=0;i<T.n;i+=2){ const p=T.pts[i], d=(p.x-x)**2+(p.z-z)**2; if(d<bd){bd=d;bi=i;} }
 for(let i=Math.max(0,bi-3);i<=bi+3;i++){ const k=(i+T.n)%T.n, p=T.pts[k], d=(p.x-x)**2+(p.z-z)**2; if(d<bd){bd=d;bi=k;} }
 return {i:bi,d:Math.sqrt(bd)};
},
/* ピットレーンの幅 [内端, 外端] (ピット中心から、+ = ガレージ側)。出口側はコース端から広く取り、ピットウォールの終わり (al 200) から合流点まで斜めに絞る (実写: 出口は 2 車線幅のまま本線へ) */
laneW(al,sep){
 let w0=-3.0, w1=lerp(3.0,9.0,clamp((sep-3)/8,0,1));
 if(al>60){ const T=this.track(), A=HV_DATA.pit, q=A[A.length-1], E=q[0]*T.sd[0]+q[2]*T.sd[1], W=al<200? 12 : 12*clamp((E-al)/(E-200),0,1);
  w0=Math.max(-3.0,-sep); w1=Math.max(w1,-sep+W,w0); }
 return [w0,w1];
},
pitDist(x,z){ // ピットレーン中心線(AC)までの距離
 this.track(); const A=HV_DATA.pit; let bd=1e18;
 for(let i=0;i<A.length-1;i++){ const ax=A[i][0],az=A[i][2],bx=A[i+1][0],bz=A[i+1][2];
  const dx=bx-ax,dz=bz-az,L2=dx*dx+dz*dz||1, t=clamp(((x-ax)*dx+(z-az)*dz)/L2,0,1);
  const d=(ax+dx*t-x)**2+(az+dz*t-z)**2; if(d<bd) bd=d; }
 return Math.sqrt(bd);
},
insideLoop(x,z){ // 中心線ポリゴン内判定
 const P=this.track().pts; let c=false;
 for(let i=0,j=P.length-1;i<P.length;j=i++){
  if(((P[i].z>z)!==(P[j].z>z)) && (x<(P[j].x-P[i].x)*(z-P[i].z)/(P[j].z-P[i].z)+P[i].x)) c=!c;
 }
 return c;
},
buildTerrain(grp){
 const T=this.track();
 const X0=-1150,X1=1000,Z0=-650,Z1=620,CS=8;
 const nx=Math.round((X1-X0)/CS)+1, nz=Math.round((Z1-Z0)/CS)+1;
 const samp=T.pts.filter((_,i)=>i%3===0);
 const H=new Float32Array(nx*nz);
 const pos=[],col=[],veg=[],misc=[],idx=[];
 const cs=new THREE.Color(), cv=new THREE.Color();
 for(let j=0;j<nz;j++) for(let i=0;i<nx;i++){
  const x=X0+i*CS, z=Z0+j*CS;
  let ws=0,hs=0;
  for(const p of samp){ const d2=(p.x-x)**2+(p.z-z)**2; const w=1/(d2+900); ws+=w; hs+=w*p.y; }
  let h=hs/ws;
  const nt=this.nearestTrack(x,z);
  const tp=T.pts[nt.i];
  const flat=this.inFlat(x,z,6);
  const hwN=T.hw[nt.i];
  const near=clamp((nt.d-hwN-3)/25,0,1);
  h=lerp(tp.y-0.12,h,near);
  const far=clamp((nt.d-45)/250,0,1);
  if(!flat) h+=far*(2.5*vnoise(x*0.006,z*0.006)+1.0*vnoise(x*0.02+3,z*0.02))*1.6 + (x>200&&z>60? far*6*vnoise(x*0.004,z*0.004):0);
  if(flat) h=-0.08;
  H[j*nx+i]=h;
  pos.push(x,h,z);
  // 色: コース脇=刈り込んだ乾いた芝 / 外周=乾季サバンナ
  const runoff=nt.d<hwN+30;
  const inner=runoff&&this.insideLoop(x,z);
  if(flat||runoff){ cs.setHex(0x7b6a45); cv.setHex(inner?0x7f8a46:0x8a8a4a); }
  else { cs.setHex(0x6e4a32); cv.setHex(0x9c824f); }
  cs.convertSRGBToLinear(); cv.convertSRGBToLinear();
  col.push(cs.r,cs.g,cs.b);
  veg.push(cv.r,cv.g,cv.b, (runoff||flat)?0.85:0.66);
  misc.push(flat||runoff?0:0.35, flat?0:0.05, 0);
 }
 // 舗装面 (コース・ピットレーン・ドラッグストリップ) の下では地面を必ず路面より下げる:
 // 舗装上の点を含むセルの 4 頂点を「路面高さ − 0.15 m」以下にする (格子の補間で地面が路面の上に出ないように)
 const clampAt=(x,z,ys)=>{ const fi=Math.floor((x-X0)/CS), fj=Math.floor((z-Z0)/CS);
  for(const [di,dj] of [[0,0],[1,0],[0,1],[1,1]]){ const i=fi+di, j=fj+dj; if(i<0||j<0||i>=nx||j>=nz) continue; const k=j*nx+i; if(H[k]>ys-0.15){ H[k]=ys-0.15; pos[k*3+1]=H[k]; } } };
 for(let i=0;i<T.n;i++){ const p=T.pts[i], q=T.pts[(i+1)%T.n], r=T.right[i];
  for(let t=0;t<1;t+=0.34){ const x0=p.x+(q.x-p.x)*t, z0=p.z+(q.z-p.z)*t, y0=p.y+(q.y-p.y)*t;
   for(let o=-T.hw[i]-1.6;o<=T.hw[i]+1.6;o+=1.5) clampAt(x0+r[0]*o,z0+r[1]*o,y0); } }
 for(const [ca,cb,side,mx] of this.corners()){ if(mx<1/45) continue;   // 急コーナー外側の砂利帯 (路面 −0.04 m) も埋めない
  const a2=(ca-6+T.n)%T.n, cnt=((cb+10-a2)%T.n+T.n)%T.n;
  for(let k=0;k<=cnt;k++){ const i=(a2+k)%T.n, p=T.pts[i], r=T.right[i]; for(let o=T.hw[i]+2;o<=T.hw[i]+26.5;o+=1.5) clampAt(p.x-r[0]*side*o,p.z-r[1]*side*o,p.y-0.04); } }
 { const A=HV_DATA.pit; for(let k=0;k<A.length-1;k++){ const a=A[k], c=A[k+1], fx=c[0]-a[0], fz=c[2]-a[2], L=Math.hypot(fx,fz)||1, rx=-fz/L, rz=fx/L;
   for(let t=0;t<1;t+=0.34) for(let o=-3.5;o<=13.5;o+=1.5) clampAt(a[0]+fx*t+rx*o,a[2]+fz*t+rz*o,0.015); } }
 { const [a0,a1]=this.stripRange(); for(let al=a0-2;al<=a1+2;al+=2) for(let lt=-this.STRIP_HALF-1;lt<=this.STRIP_HALF+1;lt+=1.5){ const [x,z]=this.SW(al,this.STRIP_OFF+lt); clampAt(x,z,0.03); } }
 for(let j=0;j<nz-1;j++) for(let i=0;i<nx-1;i++){ const a=j*nx+i,b=a+1,c=a+nx,d=c+1; idx.push(a,c,b, b,c,d); }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));
 g.setAttribute("aVeg",new THREE.Float32BufferAttribute(veg,4));
 g.setAttribute("aMisc",new THREE.Float32BufferAttribute(misc,3));
 g.setIndex(idx); g.computeVertexNormals();
 const n=g.attributes.normal; for(let i=0;i<n.count;i++) if(n.getY(i)<0) n.setXYZ(i,-n.getX(i),-n.getY(i),-n.getZ(i));
 const m=new THREE.Mesh(g,SceneMats.get("ground").mat); m.receiveShadow=true; grp.add(m);
 this.heightAt=(x,z)=>{
  const fi=clamp((x-X0)/CS,0,nx-1.001), fj=clamp((z-Z0)/CS,0,nz-1.001);
  const i=Math.floor(fi), j=Math.floor(fj), u=fi-i, v=fj-j;
  const h00=H[j*nx+i],h10=H[j*nx+i+1],h01=H[(j+1)*nx+i],h11=H[(j+1)*nx+i+1];
  return lerp(lerp(h00,h10,u),lerp(h01,h11,u),v);
 };
 // 遠景の地面
 const far=new THREE.Mesh(new THREE.PlaneGeometry(9000,9000),new THREE.MeshLambertMaterial({color:new THREE.Color(0x7d6a48).convertSRGBToLinear()}));
 far.rotation.x=-Math.PI/2; far.position.y=-3; grp.add(far);
},
/* ---------- コース帯メッシュ ---------- */
// offA/offB: 右方向オフセット(関数 or 数値) / 内側は旋回半径でクランプ
band(i0,i1,offA,offB,yOff,mat,{uvW=1,uvL=4,colFn=null,clampInner=true}={}){
 const T=this.track(), n=T.n;
 const cnt=((i1-i0)%n+n)%n || n;
 const pos=[],uv=[],col=[],idx=[];
 for(let k=0;k<=cnt;k++){
  const i=(i0+k)%n, p=T.pts[i], r=T.right[i], c=T.curv[i];
  let a=typeof offA==="function"?offA(i):offA, b=typeof offB==="function"?offB(i):offB;
  if(clampInner && Math.abs(c)>1e-4){ const lim=0.92/Math.abs(c);
   if(c>0){ a=Math.min(a,lim); b=Math.min(b,lim); } else { a=Math.max(a,-lim); b=Math.max(b,-lim); } }
  const y=p.y+yOff;
  if(a>b){ const t=a; a=b; b=t; }
  pos.push(p.x+r[0]*a,y,p.z+r[1]*a, p.x+r[0]*b,y,p.z+r[1]*b);
  const sv=(T.s[i]+(k>0&&i===0?T.len:0))/uvL;
  uv.push(0,sv, uvW,sv);
  if(colFn){ const c1=colFn(i,k); col.push(c1.r,c1.g,c1.b,c1.r,c1.g,c1.b); }
  if(k>0){ const q=(k-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); }
 }
 if(colFn){ // 縁石: 区間ごとに単色 (頂点を区間単位で複製)
  const p2=[],c2=[],u2=[];
  for(let t=0;t<idx.length;t+=6){ const k=t/6, cc=colFn((i0+k)%n,k);
   for(let m=0;m<6;m++){ const v=idx[t+m]; p2.push(pos[v*3],pos[v*3+1],pos[v*3+2]); u2.push(uv[v*2],uv[v*2+1]); c2.push(cc.r,cc.g,cc.b); } }
  pos.length=0; pos.push(...p2); uv.length=0; uv.push(...u2); col.length=0; col.push(...c2); idx.length=0;
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 if(col.length) g.setAttribute("color",new THREE.Float32BufferAttribute(col,3));
 if(idx.length) g.setIndex(idx); g.computeVertexNormals();
 const nn=g.attributes.normal; for(let i=0;i<nn.count;i++) if(nn.getY(i)<0) nn.setXYZ(i,-nn.getX(i),-nn.getY(i),-nn.getZ(i));
 const m=new THREE.Mesh(g,mat); m.receiveShadow=true; return m;
},
raceTex(){
 if(this._raceTex) return this._raceTex;
 const W=256,H=512, cv=document.createElement("canvas"); cv.width=W; cv.height=H; const c=cv.getContext("2d");
 c.fillStyle="#46474a"; c.fillRect(0,0,W,H);
 for(let i=0;i<14000;i++){ const l=40+Math.random()*60; c.fillStyle=`rgba(${l},${l},${l+3},${0.3+Math.random()*0.4})`; c.fillRect(Math.random()*W,Math.random()*H,1,1); }
 for(let i=0;i<5;i++){ c.fillStyle=`rgba(30,30,32,${0.06+Math.random()*0.06})`; c.fillRect(0,Math.random()*H,W,20+Math.random()*80); } // 舗装の継ぎ目
 // 白線(コース端 0.3m)
 c.fillStyle="rgba(238,236,228,0.95)"; c.fillRect(0,0,W*0.024,H); c.fillRect(W*0.976,0,W*0.024,H);
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=16; t.encoding=THREE.sRGBEncoding;
 this._raceTex=t; return t;
},
/* コース・ピットレーンの舗装: 画質「標準」以上は骨材の凹凸 (法線) と粗さ (走行ラインは磨かれる) を入れた物理ベース */
asphMat(o={}){
 const pbr=typeof GFX!=="undefined"&&GFX.pbr()&&typeof roadDetail==="function";
 if(!pbr) return new THREE.MeshLambertMaterial(Object.assign({map:this.raceTex()},o));
 const D=roadDetail("rural");   // 粗さのマップ (轍の筋) はレーシングラインと合わないので使わない
 return new THREE.MeshStandardMaterial(Object.assign({map:this.raceTex(),normalMap:D.normal,normalScale:new THREE.Vector2(0.3,0.3),roughness:0.93,metalness:0,envMapIntensity:0.25},o));
},
/* 舗装パッド (パドック・駐車場): アスファルトの粒 + 油じみ + タイヤ痕 (円弧・直線) */
padTex(){
 if(this._padTex) return this._padTex;
 const N=512, cv=document.createElement("canvas"); cv.width=cv.height=N; const c=cv.getContext("2d");
 let sd=771; const R=()=>((sd=(sd*1664525+1013904223)>>>0)/4294967296);
 c.fillStyle="#5b5c5f"; c.fillRect(0,0,N,N);
 for(let i=0;i<26000;i++){ const l=60+R()*70|0; c.fillStyle=`rgba(${l},${l},${l+2},${0.25+R()*0.35})`; c.fillRect(R()*N,R()*N,1+R()*1.5,1+R()*1.5); }
 for(let i=0;i<5;i++){ c.fillStyle=`rgba(40,40,42,${0.05+R()*0.06})`; c.fillRect(0,R()*N,N,8+R()*40); }          // 舗装の継ぎ目
 for(let i=0;i<14;i++){ const x=R()*N, y=R()*N, r=6+R()*26, g=c.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,"rgba(18,18,20,0.45)"); g.addColorStop(1,"rgba(18,18,20,0)"); c.fillStyle=g; c.beginPath(); c.ellipse(x,y,r,r*(0.5+R()*0.5),R()*3,0,7); c.fill(); }   // 油じみ
 c.lineCap="round";
 for(let i=0;i<10;i++){ const x=R()*N, y=R()*N, r=60+R()*260, a0=R()*6.28, a1=a0+0.4+R()*1.6, w=5+R()*4;   // タイヤ痕 (2 本並びの円弧)
  c.strokeStyle=`rgba(20,20,22,${0.05+R()*0.08})`; c.lineWidth=w; for(const dr of [0,w*2.6]){ c.beginPath(); c.arc(x,y,r+dr,a0,a1); c.stroke(); } }
 for(let i=0;i<5;i++){ const x=R()*N, y=R()*N, a=R()*6.28, L=80+R()*200; c.strokeStyle=`rgba(20,20,22,${0.05+R()*0.07})`; c.lineWidth=5;
  for(const d of [-7,7]){ c.beginPath(); c.moveTo(x+Math.sin(a)*d,y-Math.cos(a)*d); c.lineTo(x+Math.cos(a)*L+Math.sin(a)*d,y+Math.sin(a)*L-Math.cos(a)*d); c.stroke(); } }
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.encoding=THREE.sRGBEncoding;
 this._padTex=t; return t;
},
/* 8の字の走路 (輪): 円周方向のタイヤ痕が何重にも付いた舗装 (RingGeometry の UV は外径の正方形に対応) */
fig8Tex(){
 if(this._f8Tex) return this._f8Tex;
 const N=512, cv=document.createElement("canvas"); cv.width=cv.height=N; const c=cv.getContext("2d"), C=N/2, K=N/22;   // 外径 11 m → 半幅 256 px
 let sd=4242; const R=()=>((sd=(sd*1664525+1013904223)>>>0)/4294967296);
 c.fillStyle="#6c6e71"; c.fillRect(0,0,N,N);
 for(let i=0;i<22000;i++){ const l=70+R()*70|0; c.fillStyle=`rgba(${l},${l},${l+2},${0.3+R()*0.3})`; c.fillRect(R()*N,R()*N,1.3,1.3); }
 for(let i=0;i<60;i++){ const r=(7.2+R()*3.0)*K, a0=R()*6.28; c.strokeStyle=`rgba(16,16,18,${0.06+R()*0.12})`; c.lineWidth=(0.12+R()*0.1)*K; c.beginPath(); c.arc(C,C,r,a0,a0+1+R()*5); c.stroke(); }
 for(let i=0;i<5;i++){ const x=C+(R()-0.5)*N*0.8, y=C+(R()-0.5)*N*0.8, r=8+R()*18, g=c.createRadialGradient(x,y,0,x,y,r); g.addColorStop(0,"rgba(18,18,20,0.4)"); g.addColorStop(1,"rgba(18,18,20,0)"); c.fillStyle=g; c.fillRect(x-r,y-r,r*2,r*2); }
 const t=new THREE.CanvasTexture(cv); t.anisotropy=8; t.encoding=THREE.sRGBEncoding;
 this._f8Tex=t; return t;
},
fenceTex(){
 if(this._fenceTex) return this._fenceTex;
 const N=128, cv=document.createElement("canvas"); cv.width=cv.height=N; const c=cv.getContext("2d");
 c.clearRect(0,0,N,N); c.strokeStyle="rgba(170,175,180,0.9)"; c.lineWidth=1.2;
 for(let k=-N;k<N*2;k+=12){ c.beginPath(); c.moveTo(k,0); c.lineTo(k+N,N); c.stroke(); c.beginPath(); c.moveTo(k,N); c.lineTo(k+N,0); c.stroke(); }
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.encoding=THREE.sRGBEncoding;
 this._fenceTex=t; return t;
},
/* 垂直の壁/フェンス帯 (コース沿い) */
wall(i0,i1,off,h,mat,yBase=0,step=2){
 const T=this.track(), n=T.n, cnt=((i1-i0)%n+n)%n||n;
 const pos=[],uv=[],idx=[]; let k2=0;
 for(let k=0;k<=cnt;k+=step){
  const i=(i0+k)%n, p=T.pts[i], r=T.right[i], c=T.curv[i];
  let o=typeof off==="function"?off(i):off; if(Math.abs(c)>1e-4){ const lim=0.92/Math.abs(c); if(c>0&&o>0) o=Math.min(o,lim); if(c<0&&o<0) o=Math.max(o,-lim); }
  const x=p.x+r[0]*o, z=p.z+r[1]*o, y=p.y+yBase;
  pos.push(x,y,z, x,y+h,z); uv.push(T.s[i]/4,0, T.s[i]/4,h/2);
  if(k2>0){ const q=(k2-1)*2; idx.push(q,q+2,q+1, q+1,q+2,q+3); } k2++;
 }
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
 g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
 g.setIndex(idx); g.computeVertexNormals();
 const m=new THREE.Mesh(g,mat); m.castShadow=!mat.transparent; m.receiveShadow=true; return m;
},
/* 任意の折れ線に沿った垂直の壁 (pts: [{x,y,z}]) */
wallLine(pts,h,mat,yBase=0){
 const pos=[],uv=[],idx=[]; let acc=0;
 for(let k=0;k<pts.length;k++){ const q=pts[k]; if(k>0) acc+=Math.hypot(q.x-pts[k-1].x,q.z-pts[k-1].z);
  const y=this.heightAt? Math.max(this.heightAt(q.x,q.z),q.y-0.6) : q.y;   // 地面の高さに立てる (地形に埋まらない・浮かない)
  pos.push(q.x,y+yBase,q.z, q.x,y+yBase+h,q.z); uv.push(acc/4,0, acc/4,h/2);
  if(k>0){ const r=(k-1)*2; idx.push(r,r+2,r+1, r+1,r+2,r+3); } }
 if(typeof Collide!=="undefined"&&Collide.owner==="hv"&&yBase<0.5) Collide.polyline(pts,0.2,"wall");   // 壁の上のフェンスは下の壁と同じなので登録しない
 const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals();
 const m=new THREE.Mesh(g,mat); m.castShadow=!mat.transparent; m.receiveShadow=true; return m;
},
/* 当たり判定の登録 (ストレート座標): 円 / 箱 (長さ=ストレート方向) */
colC(al,lt,r,kind="solid"){ if(typeof Collide==="undefined"||Collide.owner!=="hv") return; const [x,z]=this.SW(al,lt); Collide.circle(x,z,r,kind); },
colB(al,lt,lenAl,widLt,kind="solid"){ if(typeof Collide==="undefined"||Collide.owner!=="hv") return; const T=this.track(), [x,z]=this.SW(al,lt); Collide.box(x,z,Math.atan2(T.sd[0],-T.sd[1]),lenAl,widLt,kind); },
colS(al0,lt0,al1,lt1){ if(typeof Collide==="undefined"||Collide.owner!=="hv") return; const [ax,az]=this.SW(al0,lt0), [bx,bz]=this.SW(al1,lt1); Collide.seg(ax,az,bx,bz,0.2,"wall"); },
/* コース両側の連続バリア・ピットウォール・ピットレーン外側の壁 */
buildBarriers(grp,bs,cs,steel,conc,fence){
 const T=this.track(), n=T.n, HW=T.hw;
 const A=HV_DATA.pit.map(p=>new THREE.Vector3(p[0],p[1],p[2]));
 const [sa0,sa1]=this.stripRange();
 const alOf=(x,z)=>x*T.sd[0]+z*T.sd[1], ltOf=(x,z)=>x*T.sr[0]+z*T.sr[1];
 // 路端からバリアまでの距離 d[sd][i]: 既定 12 m / 急コーナーの外側 29 m (砂利・タイヤの外) / 内側 6 m
 const D={1:new Float32Array(n).fill(12),[-1]:new Float32Array(n).fill(12)};
 for(const [a,b,side,mx] of cs){ const a2=(a-10+n)%n, cnt=((b+14-a2)%n+n)%n;
  for(let k=0;k<=cnt;k++){ const i=(a2+k)%n; D[-side][i]=Math.max(D[-side][i], mx>=1/45?29:16); D[side][i]=Math.min(D[side][i],6); } }
 // 北側 (左) のドラッグストリップ横はストリップとの仕切り壁 (路端 +0.5 m)
 const nearStrip=new Uint8Array(n), nearPit=new Uint8Array(n);
 for(let i=0;i<n;i++){ const p=T.pts[i], al=alOf(p.x,p.z), lt=ltOf(p.x,p.z);
  if(al>sa0-10&&al<sa1+10&&Math.abs(lt-ltOf(T.pts[0].x,T.pts[0].z))<30) nearStrip[i]=1;
  // 南側 (右) にピットレーンが並ぶ区間 (ピットウォールに任せる)
  let bd=1e9; for(const q of A){ const dx=q.x-p.x, dz=q.z-p.z; const d=dx*dx+dz*dz; if(d<bd) bd=d; }
  if(Math.sqrt(bd)<HW[i]+16) nearPit[i]=1; }
 for(let i=0;i<n;i++) if(nearStrip[i]) D[-1][i]=0.5;
 // 平滑化 (急に出入りしない): 移動最大 → 移動平均
 for(const sd of [1,-1]){ const d=D[sd], mxw=new Float32Array(n);
  for(let i=0;i<n;i++){ let m=0; for(let k=-8;k<=8;k++) m=Math.max(m,d[(i+k+n)%n]); mxw[i]=nearStrip[i]&&sd<0?0.5:m; }
  for(let it=0;it<4;it++) for(let i=0;i<n;i++) d[i]=nearStrip[i]&&sd<0?0.5:(mxw[(i-1+n)%n]+mxw[i]+mxw[(i+1)%n])/3, mxw.set(d); }
 // 他の区間のコース・ピットレーンに入り込まないよう縮める
 const clear=(x,z,i)=>{ for(let j=0;j<n;j+=2){ const dj=Math.min((j-i+n)%n,(i-j+n)%n); if(dj<45) continue; const q=T.pts[j]; if((q.x-x)**2+(q.z-z)**2<(HW[j]+5)**2) return false; } return true; };
 const pitClear=(x,z)=>this.pitDist(x,z)>10.5;
 const ptsOf=(sd,i0,i1)=>{ const out=[], cnt=((i1-i0)%n+n)%n; for(let k=0;k<=cnt;k++){ const i=(i0+k)%n, p=T.pts[i], r=T.right[i]; let o=HW[i]+D[sd][i];
   const c=T.curv[i]; if(Math.abs(c)>1e-4&&Math.sign(c)===sd) o=Math.min(o,0.92/Math.abs(c));
   while(o>HW[i]+1.5){ const x=p.x+r[0]*o*sd, z=p.z+r[1]*o*sd; if(clear(x,z,i)&&(sd<0||pitClear(x,z))) break; o-=1; }
   const o0=HW[i]+D[sd][i]; out.push(sd>0&&o<o0-2&&!(Math.abs(c)>1e-4&&Math.sign(c)===sd)? null : {x:p.x+r[0]*o*sd,y:p.y,z:p.z+r[1]*o*sd}); } return out; };   // 右: ピット出口で押し込まれた所 (斜めに飛び出す) は作らない
 // 区間ごとに壁を作る (右はピット区間を除いた 1 本, 左は全周)
 const runs=(mask)=>{ const out=[]; let st=-1; const first=mask.indexOf(0); if(first<0) return [[0,n-1]];
  for(let k=0;k<=n;k++){ const i=(first+k)%n, on=k<n&&!mask[i]; if(on&&st<0) st=i; if(!on&&st>=0){ out.push([st,(i-1+n)%n]); st=-1; } } return out; };
 for(const [i0,i1] of runs(nearPit)){ let run=[], lead=!!nearPit[(i0-1+n)%n]; const P1=ptsOf(1,i0,i1);
  for(let k=0;k<P1.length;k++){ if(lead&&D[1][(i0+k)%n]<28){ P1[k]=null; continue; } lead=false; }   // ピット出口の直後から T1 外側の砂利まで斜めに出るアームコは作らない
  for(const q of P1.concat([null])){ if(q) run.push(q); else { if(run.length>1) grp.add(this.wallLine(run,0.75,steel,0.1)); run=[]; } } }
 { const ring=ptsOf(-1,0,n-1); ring.push(ring[0]);
   // 北側: ストリップ横はコンクリ壁+フェンス、それ以外はアームコ
   const seg=[]; let cur=null, kind=null;
   // ストリップの端からコーナーへ斜めに出ていくアームコ (ストリップとコースの間を横切る部分) は作らない
   const cut=(q)=>{ const al=alOf(q.x,q.z), lt=ltOf(q.x,q.z); return al>sa0-40&&al<sa1+260&&lt>this.STRIP_OFF-this.STRIP_HALF-3&&lt<60; };
   for(let i=0;i<=n;i++){ const k=i%n, kd=nearStrip[k]?"c":cut(ring[i])?"x":"s"; if(kd!==kind){ if(cur) seg.push([kind,cur]); cur=(cur&&kd!=="x"&&kind!=="x")?[cur[cur.length-1]]:[]; kind=kd; } cur.push(ring[i]); }
   if(cur) seg.push([kind,cur]);
   for(const [kd,pts] of seg){ if(pts.length<2) continue;
    if(kd==="c"){ grp.add(this.wallLine(pts,1.1,conc)); grp.add(this.wallLine(pts,3.0,fence,1.1)); } else if(kd==="s") grp.add(this.wallLine(pts,0.75,steel,0.1)); } }
 // ピットウォール (実写準拠): コース側 = 厚いアームコ壁 (面 0.1–1.0 m, 厚さ 0.45 m, 天端コンクリ) + 支柱付きの高い金網 (〜4.2 m, 上端はコース側へ折り返し)
 //   ピット側 = 短い支柱の低いアームコ + ピットレーン端の黄線 / 間は暗い舗装の通路。間が狭い所はコース側の 1 本だけ
 const edgeS=(q)=>{ const nt=this.nearestTrack(q.x,q.z); const tp=T.pts[nt.i], r=T.right[nt.i]; return {sep:(q.x-tp.x)*r[0]+(q.z-tp.z)*r[1]-HW[nt.i], r}; };
 const P=(q,rx,rz,d)=>({x:q.x+rx*d,y:q.y,z:q.z+rz*d}), C=(hex)=>new THREE.Color(hex).convertSRGBToLinear();
 const armco=new THREE.MeshLambertMaterial({map:this.armcoTex(),side:THREE.DoubleSide});
 const tw=[],tb=[],tf=[],tc=[],ins=[],walkA=[],walkB=[],ylA=[],ylB=[],apA=[],apB=[],outer=[], meta=[];
 let kS=-1,kE=-1;
 for(let k=0;k<A.length;k++){ const q=A[k], {sep}=edgeS(q);
  const a=A[Math.max(0,k-1)], b=A[Math.min(A.length-1,k+1)], fx=b.x-a.x, fz=b.z-a.z, L=Math.hypot(fx,fz)||1, rx=-fz/L, rz=fx/L;   // ピットレーンの右 = 外側 (ガレージ側)
  const gap=sep-3.0;                                   // コース端とピットレーン内側の間の幅
  meta.push({q,rx,rz,sep,gap,fx:fx/L,fz:fz/L});
  if(gap>0.9||(kS>=0&&sep>0.15&&alOf(q.x,q.z)>0)){ if(kS<0) kS=k; kE=k;   // 出口側はピットレーンがコースに寄って合流するところ (コース端と重なる手前) まで
   const two=gap>2.6, dT=two? sep-0.6 : gap>0.9? 3.0+gap/2+0.22 : sep-0.3;   // コース側の面の位置 (ピット中心からコース側へ)
   tw.push(P(q,rx,rz,-dT)); tb.push(P(q,rx,rz,-(dT-0.45))); tf.push(P(q,rx,rz,-(dT-0.25))); tc.push(P(q,rx,rz,-(dT-0.25+0.8)));
   ins.push(two? P(q,rx,rz,-3.35) : null);
   const ye=Math.min(3.0,dT-0.45);
   walkA.push(dT-0.45>3.05? P(q,rx,rz,-(dT-0.45)) : null); walkB.push(dT-0.45>3.05? P(q,rx,rz,two? -3.35 : -3.0) : null);
   apA.push(P(q,rx,rz,-dT)); apB.push(P(q,rx,rz,-sep));
   ylA.push(P(q,rx,rz,-ye)); ylB.push(P(q,rx,rz,-(ye-0.15))); }
  const al=alOf(q.x,q.z), w1=this.laneW(al,sep)[1];
  outer.push(al<-218? {x:q.x+rx*(w1+0.8),y:q.y,z:q.z+rz*(w1+0.8)} : null); }
 const runsOf=(arr,f)=>{ let r=[]; for(const p of arr){ if(p) r.push(p); else { if(r.length>1) f(r); r=[]; } } if(r.length>1) f(r); };
 const pair=(A2,B2,f)=>{ let a=[],b=[]; for(let i=0;i<A2.length;i++){ if(A2[i]&&B2[i]){ a.push(A2[i]); b.push(B2[i]); } else { if(a.length>1) f(a,b); a=[]; b=[]; } } if(a.length>1) f(a,b); };
 const hasCol=typeof Collide!=="undefined"&&Collide.owner==="hv";
 if(tw.length>2){
  const capM=conc, postC=0x8c9094; this.pwEnds=[tw[0],tw[tw.length-1]];
  grp.add(this.strip(tw,0,tw,0.1,conc,false));                  // 足元のコンクリ
  grp.add(this.strip(tw,0.1,tw,1.0,armco,true));                // コース側のアームコ面
  grp.add(this.strip(tb,0,tb,1.0,armco,true));                  // 裏面 (通路側)
  grp.add(this.strip(tw,1.0,tb,1.0,capM,false));                // 天端
  grp.add(this.strip(tf,1.0,tf,4.2,fence,false));               // 金網
  grp.add(this.strip(tf,4.2,tc,4.9,fence,false));               // 上端の折り返し (コース側へ)
  grp.add(this.strip(tc,4.86,tc,4.92,steel,false));             // 上端のワイヤー
  grp.add(this.strip(tf,4.17,tf,4.23,steel,false)); grp.add(this.strip(tf,2.58,tf,2.62,steel,false));
  if(hasCol) Collide.polyline(tw,0.2,"wall");
  // 支柱 (3 m ごと) + 折り返しのアーム
  let acc=1.5;
  for(let k=1;k<tf.length;k++){ const p0=tf[k-1], p1=tf[k], L=Math.hypot(p1.x-p0.x,p1.z-p0.z); acc+=L; if(acc<3) continue; acc=0;
   const y=Math.max(this.heightAt(p1.x,p1.z),p1.y-0.6), dx=tc[k].x-p1.x, dz=tc[k].z-p1.z, ry=Math.atan2(dx,dz);
   bs.get("solid").add(tpl("box"),M4(p1.x,y+1.0,p1.z,0.09,3.95,0.09,ry),linCol(postC));
   bs.get("solid").add(tpl("boxC"),M4((p1.x+tc[k].x)/2,y+4.55,(p1.z+tc[k].z)/2,0.07,0.07,1.07,ry,-Math.atan2(0.7,0.8)),linCol(postC));
   bs.get("solid").add(tpl("boxC"),M4(tb[k].x,y+0.55,tb[k].z,0.14,1.1,0.14,ry),linCol(0x6e7175)); }
  // ピット側の低いアームコ (短い支柱)
  runsOf(ins,(run)=>{ grp.add(this.strip(run,0.3,run,0.72,armco,true)); if(hasCol) Collide.polyline(run,0.2,"wall");
   let a2=0; for(let k=1;k<run.length;k++){ const p0=run[k-1], p1=run[k]; a2+=Math.hypot(p1.x-p0.x,p1.z-p0.z); if(a2<2.5) continue; a2=0;
    const y=Math.max(this.heightAt(p1.x,p1.z),p1.y-0.6); bs.get("solid").add(tpl("box"),M4(p1.x,y,p1.z,0.12,0.7,0.12,Math.atan2(p1.x-p0.x,p1.z-p0.z)),linCol(0x55585c)); } });
  // 通路 (暗い舗装) / ピットレーン端の黄線
  const walkM=new THREE.MeshLambertMaterial({color:C(0x3a3b3d),map:detailTex(),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
  pair(walkA,walkB,(a,b)=>grp.add(this.strip(a,0.03,b,0.03,walkM,false,true)));
  const apM=new THREE.MeshLambertMaterial({color:C(0x9d9a93),map:detailTex(),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2});
  pair(apA,apB,(a,b)=>grp.add(this.strip(a,0.03,b,0.03,apM,false,true)));   // 壁の足元〜コース端のコンクリ
  const yel=new THREE.MeshLambertMaterial({color:C(0xf2c200),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3});
  grp.add(this.strip(ylA,0.045,ylB,0.045,yel,false,true));
  // 分岐/合流の先端: 青白の積みタイヤでアームコの先端を包む
  for(const [kk,sgn] of [[kS,-1],[kE,1]]){ const m=meta[kk], e=sgn<0?0:tw.length-1, cx=(tw[e].x+tb[e].x)/2, cz=(tw[e].z+tb[e].z)/2;
   const ux=m.fx*sgn, uz=m.fz*sgn, vx=m.rx, vz=m.rz, y0=this.heightAt(cx,cz);
   const ring=[]; for(let t=-2;t<=2;t++){ const a=t*Math.PI/5; ring.push([Math.cos(a)*0.75,Math.sin(a)*0.75]); }
   for(const s of [1,-1]) for(let b=1;b<=3;b++) ring.push([-b*0.62,s*0.62]);
   ring.forEach(([u,v],j)=>{ const x=cx+ux*u+vx*v, z=cz+uz*u+vz*v;
    for(let l=0;l<4;l++) bs.get("solid").add(tpl("cyl12"),M4(x,y0+l*0.25,z,0.31,0.24,0.31),linCol(j%2? 0xf2f2ee : 0x1f56b3)); });
   if(hasCol) Collide.circle(cx+ux*0.4,cz+uz*0.4,1.0,"wall"); }
  // 入口: 分岐の手前 45 m にゼブラ (シェブロン) 
  { let d=0; for(let k=kS-1;k>0&&d<45;k--){ const m=meta[k]; d+=Math.hypot(A[k+1].x-A[k].x,A[k+1].z-A[k].z);
    if(m.gap<0.5||(kS-k)%2) continue; const w=Math.min(m.gap,6), dm=3.0+m.gap/2, x=m.q.x-m.rx*dm, z=m.q.z-m.rz*dm, ry=Math.atan2(m.fx,m.fz);
    for(const s of [1,-1]) bs.get("solid").add(tpl("box"),M4(x-m.rx*s*w/4+m.fx*w*0.18,0.025,z-m.rz*s*w/4+m.fz*w*0.18,0.35,0.012,Math.max(0.6,w*0.62),ry+s*0.85),linCol(0xf0eee6)); } }
  // 出口: ピット出口の信号 (通路の支柱からレーンの上へアーム)
  { const kk=Math.max(kS,kE-6), m=meta[kk], i=kk-kS, px=(tw[i].x+tb[i].x)/2, pz=(tw[i].z+tb[i].z)/2, y=this.heightAt(px,pz);
   const dT=Math.hypot(px-m.q.x,pz-m.q.z), ry=Math.atan2(m.rx,m.rz);
   bs.get("solid").add(tpl("cyl8"),M4(px,y,pz,0.11,5.4,0.11),linCol(0x8c9094));
   bs.get("solid").add(tpl("boxC"),M4(px+m.rx*dT/2,y+5.2,pz+m.rz*dT/2,0.12,0.12,dT+0.2,ry),linCol(0x8c9094));
   const lx=m.q.x, lz=m.q.z; bs.get("solid").add(tpl("boxC"),M4(lx,y+4.75,lz,0.32,0.95,0.5,ry),linCol(0x16171a));
   for(const [h,c,lit] of [[0.22,0xff2a1a,false],[-0.22,0x20e060,true]]) bs.get(lit?"emis":"solid").add(tpl("boxC"),M4(lx-m.fx*0.19,y+4.75+h,lz-m.fz*0.19,0.04,0.3,0.3,ry),linCol(lit?c:0x3a1512));
   if(hasCol) Collide.circle(px,pz,0.2,"solid"); }
 }
 // ピットレーンの外側 (ガレージ前以外) の低いコンクリ壁
 let run=[]; const flush=()=>{ if(run.length>1) grp.add(this.wallLine(run,0.9,conc)); run=[]; };
 for(const q of outer){ if(q) run.push(q); else flush(); } flush();
},
/* 2 本の折れ線の間の帯 (ya/yb: 地面からの高さ, vFull: v を 0-1 に / lane: ピットレーン面の高さ基準) */
strip(A,ya,B,yb,mat,vFull=false,lane=false){
 const pos=[],uv=[],idx=[]; let acc=0;
 const gy=(q)=>lane? Math.max(0,this.heightAt(q.x,q.z)) : (this.heightAt? Math.max(this.heightAt(q.x,q.z),q.y-0.6) : q.y);
 for(let k=0;k<A.length;k++){ const a=A[k], b=B[k]; if(k>0) acc+=Math.hypot(a.x-A[k-1].x,a.z-A[k-1].z);
  const v1=vFull?1:(Math.abs(yb-ya)+Math.hypot(b.x-a.x,b.z-a.z))/2;
  pos.push(a.x,gy(a)+ya,a.z, b.x,gy(b)+yb,b.z); uv.push(acc/4,0, acc/4,v1);
  if(k>0){ const r=(k-1)*2; idx.push(r,r+2,r+1, r+1,r+2,r+3); } }
 const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals();
 const nn=g.attributes.normal; for(let i=0;i<nn.count;i++) if(nn.getY(i)<-0.5) nn.setXYZ(i,-nn.getX(i),-nn.getY(i),-nn.getZ(i));
 const m=new THREE.Mesh(g,mat); m.castShadow=!mat.transparent&&!lane; m.receiveShadow=true; return m;
},
armcoTex(){
 if(this._armcoTex) return this._armcoTex;
 const W=128,H=64, cv=document.createElement("canvas"); cv.width=W; cv.height=H; const c=cv.getContext("2d");
 c.fillStyle="#8d9195"; c.fillRect(0,0,W,H);
 const band=(y0,h)=>{ const g=c.createLinearGradient(0,y0,0,y0+h); g.addColorStop(0,"#d6dade"); g.addColorStop(0.3,"#aeb3b7"); g.addColorStop(0.5,"#e6e9eb"); g.addColorStop(0.7,"#a5aaae"); g.addColorStop(1,"#c9cdd0"); c.fillStyle=g; c.fillRect(0,y0,W,h); };
 band(H*0.08,H*0.36); band(H*0.52,H*0.36);
 for(let i=0;i<900;i++){ c.fillStyle=`rgba(${90+Math.random()*60|0},${80+Math.random()*50|0},70,${Math.random()*0.18})`; c.fillRect(Math.random()*W,Math.random()*H,1+Math.random()*2,1); }
 c.fillStyle="#3c3f42"; for(const y of [0.26,0.7]) for(const x of [2,6]) c.fillRect(x,H*y-2,3,4);
 const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; t.encoding=THREE.sRGBEncoding;
 this._armcoTex=t; return t;
},
/* 曲率から コーナー区間 [i0,i1,side,maxCurv] */
corners(){
 const T=this.track(), n=T.n, out=[]; let st=-1;
 for(let i=0;i<=n;i++){
  const c=Math.abs(T.curv[i%n])>1/180;
  if(c&&st<0) st=i;
  if((!c||i===n)&&st>=0){ if(i-st>4){ let sum=0,mx=0; for(let k=st;k<i;k++){ sum+=T.curv[k%n]; mx=Math.max(mx,Math.abs(T.curv[k%n])); } out.push([st%n,(i-1)%n,Math.sign(sum)||1,mx]); } st=-1; }
 }
 return out;
},
/* ---------- 全体 ---------- */
build(){
 const grp=new THREE.Group();
 const T=this.track(), n=T.n, HW=T.hw, W=(k)=>(i)=>HW[i]+k;
 srand(20251022);
 if(typeof Collide!=="undefined"){ Scenery.guardPR(); Collide.world="hv"; Collide.owner="hv"; }   // 会場の障害物を当たり判定に登録
 this.buildTerrain(grp);
 const L=(c)=>new THREE.MeshLambertMaterial({color:new THREE.Color(c).convertSRGBToLinear()});
 const vc=(o)=>new THREE.MeshLambertMaterial(Object.assign({vertexColors:true},o));
 const C=(hex)=>new THREE.Color(hex).convertSRGBToLinear();
 // 路面
 const asph=this.asphMat({polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 grp.add(this.band(0,0,i=>-HW[i],i=>HW[i],0.0,asph,{uvL:8}));
 // ラバー(走行ライン): ACのラインを中心線へ投影してオフセット化
 const rub=new THREE.MeshBasicMaterial({color:0x000000,transparent:true,opacity:0.22,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2});
 const RL=HV_DATA.racing, roff=new Float32Array(n).fill(NaN);
 for(const q of RL){ const nt=this.nearestTrack(q[0],q[1]); const p=T.pts[nt.i], r=T.right[nt.i]; roff[nt.i]=clamp((q[0]-p.x)*r[0]+(q[1]-p.z)*r[1],-HW[nt.i]+1,HW[nt.i]-1); }
 let last=0; for(let k=0;k<n*2;k++){ const i=k%n; if(!isNaN(roff[i])) last=roff[i]; else roff[i]=last; }
 for(let it=0;it<3;it++) for(let i=0;i<n;i++) roff[i]=(roff[(i-1+n)%n]+roff[i]+roff[(i+1)%n])/3;
 grp.add(this.band(0,0,i=>roff[i]-0.9,i=>roff[i]+0.9,0.012,rub,{clampInner:false}));
 // 縁石: 内側(エイペックス)=赤白 / 出口外側=赤白の幅広
 const kerbMat=vc({});
 const red=C(0xb3242b), white=C(0xe9e6de);
 const kc=(i,k)=> (k%2)? red : white;
 const cs=this.corners();
 for(const [a,b,side,mx] of cs){
  const a2=(a-3+n)%n, b2=(b+6)%n;
  grp.add(this.band(a2,b,i=>side*(HW[i]-0.2),i=>side*(HW[i]+1.0),0.03,kerbMat,{colFn:kc}));
  grp.add(this.band((a+((b-a+n)%n)>>1)%n,b2,i=>-side*(HW[i]-0.2),i=>-side*(HW[i]+1.3),0.025,kerbMat,{colFn:kc}));
 }
 // ランオフ: 急コーナー外側に砂利、それ以外は芝(地形)
 const gravel=new THREE.MeshLambertMaterial({map:detailTex(),color:C(0xc9ad84)});
 const tyreMat=L(0x18181a), beltR=L(0xc8202a), beltW=L(0xeeeeee);
 const bs=new BatchSet();
 for(const [a,b,side,mx] of cs){
  if(mx<1/45) continue;
  const a2=(a-6+n)%n, b2=(b+10)%n;
  grp.add(this.band(a2,b2,i=>-side*(HW[i]+2.2),i=>-side*(HW[i]+26),-0.04,gravel,{uvL:4}));
  // タイヤバリア(赤白ベルトカバー)
  const cnt=((b2-a2)%n+n)%n;
  // 隙間なく並べる: 中心線の点の間を 1.4 m ごとに補間 (タイヤ直径 1.5 m)
  let acc=0, cnt2=0;
  for(let k=0;k<cnt;k++){ const i=(a2+k)%n, j=(i+1)%n, p=T.pts[i], q=T.pts[j], r=T.right[i], r2=T.right[j];
   const oi=-side*(HW[i]+27.5), oj=-side*(HW[j]+27.5), xi=p.x+r[0]*oi, zi=p.z+r[1]*oi, xj=q.x+r2[0]*oj, zj=q.z+r2[1]*oj, L=Math.hypot(xj-xi,zj-zi);
   while(acc<L){ const t=acc/L, x=xi+(xj-xi)*t, z=zi+(zj-zi)*t, y=this.heightAt(x,z);
    bs.get("solid").add(tpl("cyl8"),M4(x,y,z,0.75,1.1,0.75),linCol(0x18181a)); if(typeof Collide!=="undefined"&&Collide.owner==="hv") Collide.circle(x,z,0.75,"wall");
    bs.get("solid").add(tpl("box"),M4(x-r[0]*side*0.8,y+0.05,z-r[1]*side*0.8,0.05,1.05,1.45,-Math.atan2(xj-xi,-(zj-zi))),linCol(Math.floor(cnt2/2)%2?0xc8202a:0xeeeeee));
    acc+=1.4; cnt2++; }
   acc-=L;
  }
 }
 // ガードレール(アームコ): コースの両側を全周連続。急コーナーの外側は砂利・タイヤバリアの外、ホームストレートは
 // 南=ピットウォール (ピットレーン入口〜出口) / 北=ドラッグストリップとの仕切り壁 (コンクリ+デブリフェンス)
 const steel=L(0xb8bcc0), conc=L(0xd6d3cb); steel.side=conc.side=THREE.DoubleSide;
 const fence=new THREE.MeshLambertMaterial({map:this.fenceTex(),transparent:true,side:THREE.DoubleSide,alphaTest:0.25});
 this.buildBarriers(grp,bs,cs,steel,conc,fence);
 this.buildStartFinish(grp,bs);
 this.buildPits(grp,bs);
 this.buildDragStrip(grp,bs);
 this.buildPaddock(grp,bs);
 this.buildSurroundings(grp,bs);
 this.buildBrakeBoards(grp,bs);
 bs.toGroup(grp);
 if(typeof Collide!=="undefined"){ Collide.owner=null; Collide.world="race"; }
 grp.traverse(o=>{ if(o.isMesh&&o.geometry&&!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); });
 return grp;
},
buildStartFinish(grp,bs){
 const T=this.track(), W=T.hw[0], p=T.pts[0], r=T.right[0], f=T.fwd[0];
 const ry=-Math.atan2(f[0],-f[1]);
 // チェッカーライン
 const cv=document.createElement("canvas"); cv.width=256; cv.height=32; const c=cv.getContext("2d");
 for(let i=0;i<32;i++) for(let j=0;j<4;j++){ c.fillStyle=(i+j)%2?"#111":"#f4f4f4"; c.fillRect(i*8,j*8,8,8); }
 const tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding; tx.anisotropy=8;
 const line=new THREE.Mesh(new THREE.PlaneGeometry(W*2,1.0),new THREE.MeshLambertMaterial({map:tx}));
 line.rotation.order="YXZ"; line.rotation.set(-Math.PI/2,ry,0); line.position.set(p.x,p.y+0.02,p.z); grp.add(line);
 // グリッド枠 (S/F の後方, 千鳥配置)
 for(let k=1;k<=12;k++){ const back=8+k*8, side=(k%2?-1:1)*2.8;
  const q=[p.x-f[0]*back+r[0]*side, p.z-f[1]*back+r[1]*side];
  bs.get("solid").add(tpl("box"),M4(q[0],p.y+0.012,q[1],2.6,0.01,0.15,ry),linCol(0xeeeeea));
  bs.get("solid").add(tpl("box"),M4(q[0]-r[0]*1.3,p.y+0.012,q[1]-r[1]*1.3,0.15,0.01,1.6,ry),linCol(0xeeeeea));
 }
 // スタートガントリー (信号灯付き)
 for(const sd of [-1,1]){ const o=sd*(W+3); bs.get("solid").add(tpl("box"),M4(p.x+r[0]*o,p.y,p.z+r[1]*o,0.6,7.5,0.6,ry),linCol(0x30343a)); if(typeof Collide!=="undefined"&&Collide.owner==="hv") Collide.circle(p.x+r[0]*o,p.z+r[1]*o,0.45,"solid"); }
 bs.get("solid").add(tpl("boxC"),M4(p.x,p.y+7.2,p.z,(W+3)*2+0.6,1.2,0.8,ry+Math.PI/2*0),linCol(0x30343a));
 for(let k=-2;k<=2;k++) bs.get("solid").add(tpl("boxC"),M4(p.x+r[0]*k*1.6,p.y+6.0,p.z+r[1]*k*1.6,0.9,1.4,0.5,ry),linCol(0x111111));
},
/* ピットレーン + ガレージ */
buildPits(grp,bs){
 const T=this.track();
 const latOf=(p)=>p[0]*T.sr[0]+p[2]*T.sr[1];
 const P=HV_DATA.pit.filter(p=>latOf(p)>6.5).map(p=>new THREE.Vector3(p[0],p[1],p[2]));
 // ピットレーン全区間 (入口=T14立ち上がりのストレート上 → 出口=T1手前で合流)。合流部は1車線幅に絞る
 const A=HV_DATA.pit.map(p=>new THREE.Vector3(p[0],p[1],p[2]));
 const alOf=(p)=>p.x*T.sd[0]+p.z*T.sd[1];
 const edgeS=(p)=>{ const nt=this.nearestTrack(p.x,p.z); const tp=T.pts[nt.i], r=T.right[nt.i]; return (p.x-tp.x)*r[0]+(p.z-tp.z)*r[1]-T.hw[nt.i]; };
 const pos=[],uv=[],idx=[]; let vsum=0;
 const yA=[],yB=[];
 for(let i=0;i<A.length;i++){
  const a=A[Math.max(0,i-1)], b=A[Math.min(A.length-1,i+1)];
  const fx=b.x-a.x, fz=b.z-a.z, L=Math.hypot(fx,fz)||1, rx=-fz/L, rz=fx/L;
  const sep=edgeS(A[i]);                         // コース南端からの離れ [m]
  const [w0,w1]=this.laneW(alOf(A[i]),sep);
  const y=sep<1.5? 0.02 : 0.015;
  pos.push(A[i].x+rx*w0,y,A[i].z+rz*w0, A[i].x+rx*w1,y,A[i].z+rz*w1);
  if(alOf(A[i])>195&&w1-w0>0.6){ yA.push({x:A[i].x+rx*(w0+0.1),y:0,z:A[i].z+rz*(w0+0.1)}); yB.push({x:A[i].x+rx*(w0+0.25),y:0,z:A[i].z+rz*(w0+0.25)}); }   // 出口: 内端の黄線 (本線との境) を合流まで
  if(i>0) vsum+=A[i].distanceTo(A[i-1]);
  uv.push(0,vsum/8, 1,vsum/8);
  if(i>0){ const q=(i-1)*2; idx.push(q,q+1,q+2, q+1,q+3,q+2); }
 }
 const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2)); g.setIndex(idx); g.computeVertexNormals();
 const m=new THREE.Mesh(g,this.asphMat({polygonOffset:true,polygonOffsetFactor:-1})); m.receiveShadow=true; grp.add(m);
 if(yA.length>1) grp.add(this.strip(yA,0.04,yB,0.04,new THREE.MeshLambertMaterial({color:new THREE.Color(0xf2c200).convertSRGBToLinear(),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3}),false,true));
 this.pitPts=A;
 this.buildGarages(grp,bs);
 this.buildPitMarkings(grp,bs,P);
},
/* ガレージ棟: 1階=ガレージ22区画(一部シャッター開放・内部あり) / 2階=ホスピタリティ / S/F付近にコントロールタワー */
buildGarages(grp,bs){
 const T=this.track();
 const ry=-Math.atan2(T.sd[0],-T.sd[1])+Math.PI;   // ローカル+x=北(コース側), ローカルz=ストレート方向
 const ours=k=>!!(this.TEAMS[k]&&this.TEAMS[k].no==="61");   // 和歌山大のガレージの人だけチームのポロシャツ (画質「PV」)
 const teams=[0xf97316,0x1f5f9b,0xc0392b,0xe5b324,0x2e7d4f,0xf0f0f0,0x6b2d8f,0x1d1d1d,0x0aa4b8,0xd8d8d8];
 const FRONT=24, DEPTH=16, BW=this.GARAGE_W, H1=6.2, AL0=this.GARAGE_AL0, NG=this.GARAGES;
 const at=(al,lat,y,sx,sy,sz,tp="box",mat="solid",col=0xdedbd2,uvs=1)=>{ const [x,z]=this.SW(al,lat); const named=typeof tp==="string";
  bs.get(mat).add(named?tpl(tp):tp,named?M4(x,y,z,sx,sy,sz,ry):M4(x,y,z,1,1,1,ry),linCol(col),uvs); };
 const towerK=15;  // S/F 付近
 for(let k=0;k<NG;k++){
  const al=AL0+k*BW, team=teams[k%teams.length];
  if(k===towerK) continue;
  const open=!!this.TEAMS[k];   // 参加チームのガレージは開放、空きは閉める
  if(!open){
   at(al,FRONT+DEPTH/2,0,DEPTH,H1,BW-0.4); this.colS(al-BW/2,FRONT,al+BW/2,FRONT);
   at(al,FRONT-0.05,0,0.08,4.6,BW-3.5,boxMetric(0.08,4.6,BW-3.5,1,1),"corr",0xc9ccce);
  } else {
   const ID=10; // 室内奥行
   at(al,FRONT+ID+(DEPTH-ID)/2,0,DEPTH-ID,H1,BW-0.4);                       // 奥の壁ブロック
   this.colS(al-BW/2,FRONT+ID,al+BW/2,FRONT+ID); for(const sd of [-1,1]) this.colS(al+sd*(BW/2-0.35),FRONT,al+sd*(BW/2-0.35),FRONT+ID);
   at(al,FRONT+ID/2,4.7,ID,H1-4.7,BW-0.4);                                     // シャッター上の梁
   for(const sd of [-1,1]) at(al+sd*(BW/2-0.35),FRONT+ID/2,0,ID,4.7,0.5);     // 隔壁
   at(al,FRONT+ID/2,0.005,ID,0.02,BW-1.2,"box","solid",0x8b9096);             // エポキシ床
   at(al,FRONT-0.05,3.4,0.6,0.5,5.8,"box","solid",0xe8e2cf);                      // 巻き上げたシャッター (クリーム色)
   at(al,FRONT+ID-0.05,1.0,0.08,2.6,BW-1.4,"box","solid",team);               // 奥のチームバナー
   for(const dz of [-BW*0.3,0,BW*0.3]) at(al+dz,FRONT+ID/2,4.55,0.3,0.06,4,"boxC","emis",0xfdfdf2); // 天井照明
   for(const sd of [-1,1]){
    at(al+sd*(BW/2-1.2),FRONT+ID-1.2,0,1.0,1.0,1.6,"box","solid",rndPick([0xb3202a,0x1d1d1d,0x2a5aa0])); // 工具箱
    at(al+sd*(BW/2-1.0),FRONT+3.5,0,2.4,0.9,0.7,"box","solid",0x6b6f75);       // 作業台
   }
   // タイヤラック (2 段)・タイヤの山
   at(al-BW/2+1.6,FRONT+6.5,0,1.0,1.9,2.6,"box","solid",0x5d6166);
   for(let t=0;t<3;t++) for(const hy of [0.25,1.15]){ const [tx,tz]=this.SW(al-BW/2+1.2+t*0.0,FRONT+5.6+t*0.9); bs.get("solid").add(tpl("cyl12"),M4(tx,hy,tz,0.3,0.12,0.3),linCol(0x161616)); }
   for(let t=0;t<4;t++){ const [tx,tz]=this.SW(al+BW/2-2.4,FRONT+7.6); bs.get("solid").add(tpl("cyl12"),M4(tx,t*0.13,tz,0.3,0.12,0.3),linCol(0x161616)); }
   // 車体スタンド・充電台車 (バッテリー)・ノートPC の机・扇風機・ピットボード
   for(const d of [-1.3,1.3]) at(al+d,FRONT+5,0,0.5,0.55,0.5,"box","solid",0xe5b324);
   at(al+BW/2-2.2,FRONT+5.2,0,0.9,0.8,0.7,"box","solid",0x2a5aa0); at(al+BW/2-2.2,FRONT+5.2,0.8,0.5,0.25,0.4,"box","solid",0x1d1d1d);
   at(al-BW/2+3.2,FRONT+8.6,0,1.6,0.75,0.7,"box","solid",0xdcdcd8); at(al-BW/2+3.0,FRONT+8.6,0.75,0.35,0.02,0.45,"box","solid",0x222428); at(al-BW/2+3.0,FRONT+8.75,0.77,0.02,0.25,0.42,"box","emis",0x7fb3e6);
   { const [fx,fz]=this.SW(al+BW/2-1.0,FRONT+2.0); bs.get("solid").add(tpl("cyl5"),M4(fx,0,fz,0.04,1.4,0.04),linCol(0x555555)); bs.get("solid").add(tpl("cyl12"),M4(fx,1.4,fz,0.32,0.08,0.32,0,Math.PI/2),linCol(0x30343a)); }
   at(al-BW/2+0.9,FRONT+1.2,0,0.05,1.8,0.9,"box","solid",0x1d1d1d);   // ピットボード (立てかけ)
   // 奥の壁: 工具ボード (有孔ボード) とホース・コードのリール
   at(al,FRONT+ID-0.12,1.2,0.04,1.4,BW*0.5,"box","solid",0x9aa0a6);
   for(const d of [-3,3]){ const [rx,rz]=this.SW(al+d,FRONT+ID-0.25); bs.get("solid").add(tpl("cyl8"),M4(rx,2.6,rz,0.28,0.12,0.28,0,Math.PI/2),linCol(0xd23b2b)); }
   let ca=null; if(rnd()<0.7){ const [cx,cz]=this.SW(ca=al+rndr(-1,1),FRONT+5); PR.solarCar(bs,cx,0.02,cz,ry+Math.PI/2,rndPick(["cat","mono","cruiser"]),rndPick([0xffffff,team,0xe8e8e8]),this.TEAMS[k]&&this.TEAMS[k].team); }
   const nP=2+Math.floor(rnd()*3);
   for(let q=0;q<nP;q++){ let pa=al+rndr(-BW*0.35,BW*0.35); const pl=rndr(1.5,8.5); if(ca!==null&&Math.abs(pl-5)<3.1) pa=this.aside(pa,ca); const [px,pz]=this.SW(pa,FRONT+pl); PR.person(bs,px,0.02,pz,rnd()*6.28,team===0xf0f0f0?0xdedede:team,{team:ours(k)}); }
  }
  this.garageFront(grp,bs,at,al,k,open);
 }
 // 2階ホスピタリティ (セットバック+バルコニー) と屋根
 const span=[AL0-BW/2,AL0+(NG-0.5)*BW], mid=(span[0]+span[1])/2, len=span[1]-span[0];
 at(mid,FRONT+DEPTH/2,H1,DEPTH,0.35,len,"box","solid",0xcfccc4);                // 2階床スラブ(=1階屋根)
 at(mid,FRONT+2+(DEPTH-2)/2,H1+0.35,DEPTH-2,3.4,len,boxMetric(DEPTH-2,3.4,len,6,7),"office",0xffffff);
 at(mid,FRONT+0.15,H1+0.35,0.06,1.05,len,"box","glass",0x9fb6c4);               // ガラス手すり
 at(mid,FRONT+DEPTH/2-0.5,H1+3.75,DEPTH+2,0.4,len+2,"box","corr",0xd9d6c8);     // 屋根(庇)
 // コントロールタワー (S/F 付近, 4層+ガラスの計時室)
 const tal=AL0+towerK*BW;
 at(tal,FRONT+DEPTH/2,0,DEPTH,H1+3.8,BW-0.4,"box","solid",0xe9e7e1); this.colB(tal,FRONT+DEPTH/2,BW,DEPTH);
 at(tal,FRONT+DEPTH/2,H1+3.8,DEPTH-2,4.2,BW-4,boxMetric(DEPTH-2,4.2,BW-4,6,7),"office",0xffffff);
 at(tal,FRONT+DEPTH/2-1,H1+8.0,DEPTH+1,4.0,BW-2,boxMetric(DEPTH+1,4.0,BW-2,6,7),"office",0xdfe8f0);
 at(tal,FRONT+DEPTH/2-1,H1+12.0,DEPTH+2.5,0.5,BW,"box","solid",0x30343a);
 // 屋上の大型サイン
 const sign=new THREE.Mesh(new THREE.PlaneGeometry(36,3.2),new THREE.MeshLambertMaterial({map:this.textBoard("HIDDEN VALLEY RACEWAY","#163a6b","#ffffff")}));
 const [sx,sz]=this.SW(tal-60,FRONT+1); sign.position.set(sx,H1+5.9,sz); sign.rotation.y=ry+Math.PI/2; grp.add(sign);
 const sign2=new THREE.Mesh(new THREE.PlaneGeometry(26,2.6),new THREE.MeshLambertMaterial({map:this.textBoard("BRIDGESTONE WORLD SOLAR CHALLENGE","#ffffff","#c8102e")}));
 const [s2x,s2z]=this.SW(tal+75,FRONT+1); sign2.position.set(s2x,H1+5.7,s2z); sign2.rotation.y=ry+Math.PI/2; grp.add(sign2);
 // 計時スコアボード塔 (S/F の北側, ドラッグストリップとの間)
 const [px,pz]=this.SW(8,-14.6);
 bs.get("solid").add(tpl("box"),M4(px,0,pz,1.2,14,1.2,ry),linCol(0x30343a)); this.colC(8,-14.6,0.9);
 bs.get("solid").add(tpl("boxC"),M4(px,14,pz,2.2,7,1.0,ry),linCol(0x111111));
 for(let r=0;r<6;r++) bs.get("emis").add(tpl("boxC"),M4(px+(T.sr[0])*0.52*(-1),11.3+r*1.05,pz+(T.sr[1])*0.52*(-1),1.6,0.6,0.02,ry),linCol(r%2?0xffb000:0xf6f6f6));
 // ガレージ前の看板 (チーム番号) ・ガレージ前に出したソーラーカーと押すクルー・オフィシャル (蛍光ベスト)
 for(let k=0;k<NG;k++){ if(k===towerK) continue; const al=AL0+k*BW, team=teams[k%teams.length];
  if(k%4===1&&this.TEAMS[k]){ const ca=al+rndr(-1,1), [cx,cz]=this.SW(ca,FRONT-5.5); PR.solarCar(bs,cx,0.02,cz,ry+Math.PI/2,rndPick(["cat","mono","cruiser"]),rndPick([0xffffff,team]),this.TEAMS[k].team);
   for(let q=0;q<4;q++){ const [px,pz]=this.SW(this.aside(al+rndr(-2.5,2.5),ca),FRONT-5.5+(q<2?-2.2:2.2)); PR.person(bs,px,0.02,pz,ry+(q<2?Math.PI:0),team===0xf0f0f0?0xdedede:team,{team:ours(k)}); } } }
 for(let k=0;k<10;k++){ const al=AL0+k*BW*3+6; const [px,pz]=this.SW(al,FRONT-11); PR.person(bs,px,0.02,pz,rnd()*6.28,0xff7a00); }
 // ピットウォールのチームスタンド + スタッフ
 for(let k=0;k<12;k++){ const al=-160+k*32;
  at(al,5.2,0,1.2,1.0,2.6,"box","solid",0xe8e6e0); this.colB(al,5.2,2.6,1.2);
  at(al,5.2,2.4,1.6,0.08,3.0,"box","solid",teams[k%teams.length]);
  for(const d of [-1,1]) at(al+d*1.2,5.2,1.0,0.06,1.4,0.06,"box","solid",0x6b6f75);
  if(rnd()<0.8){ const [qx,qz]=this.SW(al,6.3); PR.person(bs,qx,0.02,qz,ry,teams[k%teams.length],{team:false}); }
 }
},
/* ガレージの表 (実物の写真に合わせる): 濃緑のブロック壁・中央の巻き上げシャッター・両脇の白い通用口・壁のガレージ番号・
 コンクリの梁とケーブルラック・蛍光灯、シャッター上のチーム看板 (ゼッケン・国旗・チーム名・車名)、2 階手すりの国旗/横断幕、ゴミ箱 */
TEAMS:[ // ガレージ番号順 (null = 空き)。2025 年大会 Challenger クラス 26 チーム (順位順、9 番 SOLIS・10 番 和歌山大は写真より)。番号は確認できたもののみ
 {no:"",cc:"NLD",team:"BRUNEL SOLAR TEAM",car:"Nuna 13"},
 {no:"",cc:"NLD",team:"SOLAR TEAM TWENTE",car:"RED Discover"},
 {no:"8",cc:"BEL",team:"INNOPTUS SOLAR TEAM",car:"Infinite Apollo"},
 {no:"7",cc:"DEU",team:"TEAM SONNENWAGEN AACHEN",car:"Convestro Æthon"},
 {no:"",cc:"JPN",team:"TOKAI UNIVERSITY SOLAR CAR TEAM",car:"Tokai Challenger"},
 {no:"",cc:"AUS",team:"WESTERN SYDNEY SOLAR TEAM",car:"Unlimited 6.0"},
 {no:"2",cc:"USA",team:"UNIVERSITY OF MICHIGAN SOLAR CAR TEAM",car:"Millennium"},
 {no:"46",cc:"SWE",team:"JU SOLAR TEAM",car:"Nova Lumina"},
 {no:"99",cc:"ROU",team:"SOLIS UTCN",car:"Hyperion"},
 {no:"61",cc:"JPN",team:"WAKAYAMA UNIVERSITY SOLAR CAR TEAM",car:"YATA"},
 {no:"",cc:"CAN",team:"ECLIPSE ÉTS",car:"Éclipse 12"},
 {no:"48",cc:"HUN",team:"JOHN VON NEUMANN UNIVERSITY",car:"NMS-1"},
 {no:"85",cc:"CHE",team:"αCENTAURI",car:"Silvretta"},
 {no:"",cc:"SWE",team:"CHALMERS SOLAR TEAM",car:"Arvaker"},
 {no:"88",cc:"JPN",team:"KOGAKUIN UNIVERSITY SOLAR TEAM",car:"Cygnus"},
 {no:"",cc:"JPN",team:"OSAKA INSTITUTE OF TECHNOLOGY TEAM REGALIA",car:"Screwera"},
 {no:"",cc:"NLD",team:"TOP DUTCH SOLAR RACING",car:"Green IV"},
 {no:"",cc:"KOR",team:"SEOUL NATIONAL UNIVERSITY",car:"SNUONE"},
 {no:"",cc:"AUS",team:"ANU SOLAR RACING",car:"Monty"},
 {no:"",cc:"USA",team:"THE IRON LION SOLAR CAR TEAM",car:"Aurora"},
 {no:"",cc:"DEU",team:"TUFAST ECO",car:"LUX025"},
 {no:"",cc:"KOR",team:"SNU SOLO",car:"Pado"},
 {no:"",cc:"AUS",team:"ADELAIDE UNIVERSITY SOLAR RACING TEAM",car:"Lumen III"},
 {no:"",cc:"SWE",team:"HALMSTAD UNIVERSITY SOLAR TEAM",car:"H6"},
 {no:"",cc:"IND",team:"AGNIRATH",car:"Aagneya"},
 {no:"",cc:"AUS",team:"SOUTH AUSTRALIAN SOLAR VEHICLE ASSOCIATION",car:"Sun Sprite"},
 null,null,null,null],
flag(c,cc,x,y,w,h){ const v=(cols)=>cols.forEach((k,i)=>{ c.fillStyle=k; c.fillRect(x+i*w/cols.length,y,w/cols.length+0.5,h); }), hz=(cols)=>cols.forEach((k,i)=>{ c.fillStyle=k; c.fillRect(x,y+i*h/cols.length,w,h/cols.length+0.5); });
 switch(cc){
  case "JPN": c.fillStyle="#fff"; c.fillRect(x,y,w,h); c.fillStyle="#bc002d"; c.beginPath(); c.arc(x+w/2,y+h/2,h*0.3,0,7); c.fill(); break;
  case "ROU": v(["#002b7f","#fcd116","#ce1126"]); break; case "BEL": v(["#000","#fdda24","#ef3340"]); break; case "ITA": v(["#009246","#fff","#ce2b37"]); break; case "FRA": v(["#0055a4","#fff","#ef4135"]); break;
  case "NLD": hz(["#ae1c28","#fff","#21468b"]); break; case "HUN": hz(["#ce2939","#fff","#477050"]); break;
  case "IND": hz(["#ff9933","#fff","#138808"]); c.strokeStyle="#000080"; c.lineWidth=2; c.beginPath(); c.arc(x+w/2,y+h/2,h*0.12,0,7); c.stroke(); break;
  case "CAN": v(["#d52b1e","#fff","#fff","#d52b1e"]); c.fillStyle="#d52b1e"; c.beginPath(); c.moveTo(x+w/2,y+h*0.22); c.lineTo(x+w*0.6,y+h*0.62); c.lineTo(x+w*0.4,y+h*0.62); c.closePath(); c.fill(); c.fillRect(x+w/2-w*0.015,y+h*0.6,w*0.03,h*0.18); break;
  case "KOR": c.fillStyle="#fff"; c.fillRect(x,y,w,h); c.fillStyle="#cd2e3a"; c.beginPath(); c.arc(x+w/2,y+h/2,h*0.25,Math.PI,0); c.fill(); c.fillStyle="#0047a0"; c.beginPath(); c.arc(x+w/2,y+h/2,h*0.25,0,Math.PI); c.fill();
   c.fillStyle="#000"; for(const [px,py] of [[0.18,0.22],[0.82,0.22],[0.18,0.78],[0.82,0.78]]) c.fillRect(x+w*px-w*0.06,y+h*py-h*0.08,w*0.12,h*0.16); break; case "DEU": hz(["#000","#dd0000","#ffce00"]); break;
  case "SWE": c.fillStyle="#006aa7"; c.fillRect(x,y,w,h); c.fillStyle="#fecc00"; c.fillRect(x+w*0.31,y,w*0.16,h); c.fillRect(x,y+h*0.4,w,h*0.2); break;
  case "CHE": c.fillStyle="#da291c"; c.fillRect(x,y,w,h); c.fillStyle="#fff"; c.fillRect(x+w/2-h*0.1,y+h*0.2,h*0.2,h*0.6); c.fillRect(x+w/2-h*0.3,y+h*0.4,h*0.6,h*0.2); break;
  case "CHN": c.fillStyle="#de2910"; c.fillRect(x,y,w,h); c.fillStyle="#ffde00"; c.beginPath(); c.arc(x+w*0.18,y+h*0.28,h*0.14,0,7); c.fill(); break;
  case "USA": hz(["#b22234","#fff","#b22234","#fff","#b22234","#fff","#b22234"]); c.fillStyle="#3c3b6e"; c.fillRect(x,y,w*0.42,h*0.55); break;
  case "GBR": case "AUS": c.fillStyle="#012169"; c.fillRect(x,y,w,h); { const ux=cc==="AUS"?w*0.5:w, uy=cc==="AUS"?h*0.5:h; c.fillStyle="#fff"; c.fillRect(x,y+uy*0.38,ux,uy*0.24); c.fillRect(x+ux*0.42,y,ux*0.16,uy); c.fillStyle="#c8102e"; c.fillRect(x,y+uy*0.44,ux,uy*0.12); c.fillRect(x+ux*0.46,y,ux*0.08,uy); }
   if(cc==="AUS"){ c.fillStyle="#fff"; for(const [px,py] of [[0.25,0.75],[0.75,0.3],[0.62,0.55],[0.85,0.5],[0.75,0.8]]){ c.beginPath(); c.arc(x+w*px,y+h*py,h*0.05,0,7); c.fill(); } } break;
  default: c.fillStyle="#888"; c.fillRect(x,y,w,h);
 }
 c.strokeStyle="rgba(0,0,0,0.25)"; c.lineWidth=2; c.strokeRect(x,y,w,h);
},
teamSign(t){ // 1024×256 の看板テクスチャ
 const key="sign"+t.no+t.cc+t.team; this._tb=this._tb||{}; if(this._tb[key]) return this._tb[key];
 const cv=document.createElement("canvas"); cv.width=1024; cv.height=256; const c=cv.getContext("2d");
 c.fillStyle="#f7f7f4"; c.fillRect(0,0,1024,256);
 c.fillStyle="#f5a23c"; c.fillRect(0,214,720,42);                                  // 下のオレンジ帯
 c.fillStyle="#1d1d1d"; c.font="bold 22px Arial,Helvetica,sans-serif"; c.textBaseline="middle"; c.textAlign="left"; c.fillText("Challenger Class",40,236);
 c.fillStyle="#22357a"; c.textAlign="center"; c.font="bold 112px Arial Narrow,Arial,Helvetica,sans-serif"; if(t.no) c.fillText(t.no,105,92);
 this.flag(c,t.cc,32,152,54,36); c.font="bold 38px Arial,Helvetica,sans-serif"; c.textAlign="left"; c.fillText(t.cc,96,172);
 c.fillStyle="#c9c9c9"; c.fillRect(200,24,3,170);
 const name=t.team||("TEAM "+t.no), car=t.car||"";
 c.fillStyle="#22357a"; const MW=520; let fs=52; c.font=`bold ${fs}px Arial Narrow,Arial,Helvetica,sans-serif`;
 const words=name.split(" "); let l1=name, l2="";
 const wrap=()=>{ l1=name; l2=""; if(c.measureText(name).width>MW){ let a=""; for(const w of words){ if(c.measureText((a+" "+w).trim()).width<MW) a=(a+" "+w).trim(); else break; } l1=a; l2=name.slice(a.length).trim(); } };
 wrap(); while(fs>26&&(c.measureText(l1).width>MW||c.measureText(l2).width>MW)){ fs-=2; c.font=`bold ${fs}px Arial Narrow,Arial,Helvetica,sans-serif`; wrap(); }   // 2 行に収まるまで縮める
 c.fillText(l1,232,58); if(l2) c.fillText(l2,232,106);
 c.font="bold 44px Arial,Helvetica,sans-serif"; c.fillText(car,232,l2?166:150);
 // オーストラリアの地図 (オレンジ) とレースのルート
 c.fillStyle="#f5a23c"; c.beginPath();
 const AU=[[0.10,0.45],[0.30,0.30],[0.45,0.10],[0.55,0.25],[0.62,0.12],[0.70,0.05],[0.80,0.35],[0.95,0.55],[0.88,0.80],[0.70,0.90],[0.58,0.78],[0.45,0.72],[0.30,0.80],[0.12,0.80]];
 AU.forEach(([u,v],i)=>{ const X=790+u*200, Y=18+v*150; i?c.lineTo(X,Y):c.moveTo(X,Y); }); c.closePath(); c.fill();
 c.beginPath(); c.arc(790+0.78*200,18+1.0*150,8,0,7); c.fill();   // タスマニア
 c.strokeStyle="#5b6fa8"; c.lineWidth=3; c.setLineDash([4,5]); c.beginPath(); c.moveTo(790+0.62*200,18+0.14*150); c.lineTo(790+0.64*200,18+0.5*150); c.lineTo(790+0.66*200,18+0.82*150); c.stroke(); c.setLineDash([]);
 c.fillStyle="#22357a"; c.font="bold 22px Arial,Helvetica,sans-serif"; c.textAlign="center"; c.fillText("WORLD SOLAR CHALLENGE",890,214);
 const tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding; tx.anisotropy=8; this._tb[key]=tx; return tx;
},
garageFront(grp,bs,at,al,k,open){
 const T=this.track(), ry=-Math.atan2(T.sd[0],-T.sd[1])+Math.PI, FRONT=24, BW=this.GARAGE_W, H1=6.2, DW=5.8, DH=3.4, GREEN=0x2f4f43;
 const t=this.TEAMS[k]||null, pw=(BW-DW)/2;
 for(const sd of [-1,1]){ const ac=al+sd*(DW/2+pw/2);
  at(ac,FRONT-0.2,0,0.4,3.7,pw-0.1,"box","solid",GREEN); this.colS(ac-pw/2,FRONT-0.2,ac+pw/2,FRONT-0.2);   // 濃緑のブロック壁
  for(let r=1;r<9;r++) at(ac,FRONT-0.405,r*0.41,0.01,0.02,pw-0.15,"box","solid",0x27443a);   // 目地
  at(ac+sd*0.2,FRONT-0.42,0,0.04,2.1,0.95,"box","solid",0xf2f2ee);                        // 白い通用口
  at(ac+sd*0.2-sd*0.35,FRONT-0.45,1.0,0.03,0.05,0.12,"box","solid",0x9a9da0); }           // ドアノブ
 at(al,FRONT-0.25,3.7,0.5,H1-3.7,BW-0.05,"box","solid",0xb7b2a6);                        // コンクリの梁 (壁上部)
 at(al,FRONT-0.22,DH,0.45,3.7-DH,DW,"box","solid",GREEN);                                // 開口上の壁
 at(al,FRONT-0.75,4.75,0.5,0.06,BW-0.2,"box","solid",0x8f969c);                          // ケーブルラック
 at(al,FRONT-0.65,4.95,0.28,0.14,1.3,"box","emis",0xf4f4ea);                             // 蛍光灯
 if(!open){ at(al,FRONT-0.08,0,0.06,DH,DW,"box","corr",0xe8e2cf); this.colS(al-DW/2,FRONT-0.1,al+DW/2,FRONT-0.1); }   // 閉じたシャッター
 // ガレージ番号 (壁に白で)
 { const key="gno"+(k+1); this._tb=this._tb||{}; let tx=this._tb[key];
  if(!tx){ const cv=document.createElement("canvas"); cv.width=128; cv.height=128; const c=cv.getContext("2d"); c.fillStyle="#f4f4f0"; c.font="bold 96px Georgia,serif"; c.textAlign="center"; c.textBaseline="middle"; c.fillText(String(k+1),64,70);
   tx=new THREE.CanvasTexture(cv); tx.encoding=THREE.sRGBEncoding; this._tb[key]=tx; }
  const m=new THREE.Mesh(new THREE.PlaneGeometry(0.9,0.9),new THREE.MeshLambertMaterial({map:tx,transparent:true,depthWrite:false}));
  const [x,z]=this.SW(al-DW/2-0.7,FRONT-0.42); m.position.set(x,2.6,z); m.rotation.y=ry+Math.PI/2; grp.add(m); }
 // チーム看板 (シャッターの真上)
 if(t){ const m=new THREE.Mesh(new THREE.PlaneGeometry(4.2,1.05),new THREE.MeshLambertMaterial({map:this.teamSign(t)}));
  const [x,z]=this.SW(al,FRONT-0.56); m.position.set(x,DH+0.12+0.52,z); m.rotation.y=ry+Math.PI/2; grp.add(m); }
 // ゴミ箱 (ウィリービン) とコーン
 at(al-DW/2-1.9,FRONT-0.9,0,0.65,1.05,0.6,"box","solid",0x1f3a2c); this.colC(al-DW/2-1.9,FRONT-0.9,0.4); at(al-DW/2-1.9,FRONT-0.9,1.05,0.72,0.05,0.66,"box","solid",0x173024);
 if(open&&k%2===0){ const [cx,cz]=this.SW(al,FRONT-1.2); if(typeof PVT!=="undefined"&&PV.on()) PVT.cone(bs,cx,0,cz); else bs.get("solid").add(tpl("cone7"),M4(cx,0,cz,0.22,0.75,0.22),linCol(0xff5a00)); }
},
textBoard(text,bg,fg){
 const key=text+bg+fg; this._tb=this._tb||{}; if(this._tb[key]) return this._tb[key];
 const cv=document.createElement("canvas"); cv.width=1024; cv.height=96; const c=cv.getContext("2d");
 c.fillStyle=bg; c.fillRect(0,0,1024,96); c.fillStyle=fg; let fs=64; c.font=`bold ${fs}px Arial,Helvetica,sans-serif`; while(fs>24&&c.measureText(text).width>980){ fs-=2; c.font=`bold ${fs}px Arial,Helvetica,sans-serif`; } c.textAlign="center"; c.textBaseline="middle"; c.fillText(text,512,52);   // 入りきらなければ文字を小さく
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=8; this._tb[key]=t; return t;
},
/* ピットレーン路面: 速度制限線・ファスト/ワーキングレーン区分線・ピットボックス */
buildPitMarkings(grp,bs,P){
 const T=this.track(), ry=-Math.atan2(T.sd[0],-T.sd[1])+Math.PI;
 const at=(al,lat,sx,sz,col=0xf2f0e6)=>{ const [x,z]=this.SW(al,lat); bs.get("solid").add(tpl("box"),M4(x,0.03,z,sx,0.01,sz,ry),linCol(col)); };
 const latOf=(p)=>p.x*T.sr[0]+p.z*T.sr[1], alOf=(p)=>p.x*T.sd[0]+p.z*T.sd[1];
 const al0=alOf(P[0]), al1=alOf(P[P.length-1]);
 // 速度制限区間の始点/終点ライン + "60"
 for(const al of [al0+25,al1-25]){
  const lat=latOf(P.reduce((b,p)=>Math.abs(alOf(p)-al)<Math.abs(alOf(b)-al)?p:b));
  at(al,lat+3.5,11,0.5);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(4,2),new THREE.MeshLambertMaterial({map:this.textBoard("PIT 60","rgba(0,0,0,0)","#f2f0e6"),transparent:true,depthWrite:false}));
  const [x,z]=this.SW(al+(al<0?6:-6),lat+3.5); m.rotation.order="YXZ"; m.rotation.set(-Math.PI/2,ry+(al<0?-Math.PI/2:Math.PI/2),0); m.position.set(x,0.03,z); grp.add(m);
 }
 // ガレージ前のコンクリ舗装: ピットレーンの外端からガレージの前面まで (ピットボックスはこの上)
 { const A=HV_DATA.pit.map(p=>new THREE.Vector3(p[0],p[1],p[2])), FR=24, gA=this.GARAGE_AL0-this.GARAGE_W/2-8, gB=this.GARAGE_AL0+(this.GARAGES-0.5)*this.GARAGE_W+8;
  const pos=[],idx=[],col=[]; let n2=0; const cc=new THREE.Color(0xb9b4a8).convertSRGBToLinear();
  for(let k=0;k<A.length;k++){ const q=A[k], al=alOf(q); if(al<gA||al>gB) continue;
   const a=A[Math.max(0,k-1)], b=A[Math.min(A.length-1,k+1)], fx=b.x-a.x, fz=b.z-a.z, L=Math.hypot(fx,fz)||1, rx=-fz/L, rz=fx/L;
   const ix=q.x+rx*2.6, iz=q.z+rz*2.6;                    // ファストレーンの外側 (ピット中心 +2.6 m) から
   const [ox,oz]=this.SW(al,FR);
   pos.push(ix,0.022,iz, ox,0.022,oz); col.push(cc.r,cc.g,cc.b, cc.r,cc.g,cc.b);
   if(n2>0){ const v=(n2-1)*2; idx.push(v,v+1,v+2, v+1,v+3,v+2); } n2++;
   // ファスト/ワーキングレーンの区分線 (破線)
   if(k%2===0) bs.get("solid").add(tpl("box"),M4(ix,0.03,iz,0.18,0.01,3.0,-Math.atan2(fx,-fz)),linCol(0xf2f0e6)); }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3)); g.setAttribute("color",new THREE.Float32BufferAttribute(col,3)); g.setIndex(idx); g.computeVertexNormals();
  const n=g.attributes.normal; for(let i=0;i<n.count;i++) if(n.getY(i)<0) n.setXYZ(i,-n.getX(i),-n.getY(i),-n.getZ(i));
  const m=new THREE.Mesh(g,new THREE.MeshLambertMaterial({vertexColors:true,map:detailTex(),side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-2})); m.receiveShadow=true; grp.add(m); }
 // ピットボックス (各ガレージ前)
 for(let k=0;k<this.GARAGES;k++){ const al=this.GARAGE_AL0+k*this.GARAGE_W;
  at(al-4,18.2,5.4,0.15); at(al+4,18.2,5.4,0.15); at(al,15.5,0.15,8); at(al,20.9,0.15,8);
  at(al,18.2,0.9,0.9,0xe5b324);
 }

},
/* ドラッグストリップ + 試験マーキング */
buildDragStrip(grp,bs){
 const T=this.track(), [a0,a1]=this.stripRange(), O=this.STRIP_OFF, Hw=this.STRIP_HALF;
 const len=a1-a0, [cx,cz]=this.SW((a0+a1)/2,O);
 const ry=-Math.atan2(T.sd[0],-T.sd[1]);
 const tex=roadTex("urban").clone(); tex.needsUpdate=true; tex.repeat.set(1,len/12);
 const strip=new THREE.Mesh(new THREE.PlaneGeometry(Hw*2,len),new THREE.MeshLambertMaterial({map:tex}));
 strip.rotation.order="YXZ"; strip.rotation.set(-Math.PI/2,ry,0); strip.position.set(cx,0.03,cz); strip.receiveShadow=true; grp.add(strip);
 // 発進側(南西端)のコンクリパッド・クリスマスツリー・計時ボード
 const [px,pz]=this.SW(a0+60,O); bs.get("solid").add(tpl("box"),M4(px,0.02,pz,Hw*2-0.4,0.03,120,ry),linCol(0xb9b4a8));
 const [tx,tz]=this.SW(a0+125,O); bs.get("solid").add(tpl("box"),M4(tx,0,tz,0.35,2.6,0.35,ry),linCol(0x222222));
 for(let k=0;k<6;k++) bs.get("solid").add(tpl("boxC"),M4(tx,2.6+k*0.3,tz,0.55,0.22,0.3,ry),linCol(k<3?0xffb000:k<5?0x20c050:0xd02020));
 // センターライン
 for(let al=a0+5;al<a1-5;al+=6){ const [x,z]=this.SW(al,O); bs.get("solid").add(tpl("box"),M4(x,0.045,z,0.15,0.01,3,ry),linCol(0xf0eee6)); }
 // 試験マーキング (北東端から南西へ走行)
 const fr=this.frames().strip;
 const g=new THREE.Group(); g.matrixAutoUpdate=false; g.matrix.copy(this.frameMatrix(fr)); grp.add(g);
 this.stripMarks=g;
 const lineL=(x,color,w=0.5)=>{ const l=new THREE.Mesh(new THREE.BoxGeometry(w,0.02,Hw*2-1),new THREE.MeshBasicMaterial({color})); l.position.set(x,0.01,0); g.add(l); };
 lineL(0,0xffffff,0.6); lineL(126,0xf97316,0.8);
 this.cones=[];
 for(let i=0;i<7;i++){ const c=new THREE.Mesh(new THREE.ConeGeometry(0.28,0.75,12),new THREE.MeshLambertMaterial({color:0xff4d00}));
  c.position.set(9+i*18,0.38,0); c.castShadow=true; g.add(c); this.cones.push(c); c.userData.hit=false; }
 const B=this.BRAKE_X; lineL(B,0xffffff,0.6); lineL(B+14,0xdd2222,0.6); for(const d of [5,10]) lineL(B+d,0x888888,0.25);
 // 走路の縁のパイロン(ゲート)
 for(const x of [-60,0,126,B-60,B,B+14,B+60]) for(const sd of [-1,1]){
  const c=new THREE.Mesh(new THREE.ConeGeometry(0.22,0.6,10),new THREE.MeshLambertMaterial({color:0xff7a00})); c.position.set(x,0.3,sd*(Hw-0.6)); g.add(c); }
},
/* パドック (BWSC チームテント・車検テント) + PIT PADDOCK 駐車場の8の字 */
buildPaddock(grp,bs){
 const T=this.track(), ry=-Math.atan2(T.sd[0],-T.sd[1]);
 const pad=(al0,al1,lt0,lt1,color)=>{ const [x,z]=this.SW((al0+al1)/2,(lt0+lt1)/2);
  bs.get("solid").add(tpl("box"),M4(x,-0.05,z,lt1-lt0,0.1,al1-al0,ry),linCol(color));
  const tx=this.padTex().clone(); tx.needsUpdate=true; tx.repeat.set((lt1-lt0)/40,(al1-al0)/40);
  const top=new THREE.Mesh(new THREE.PlaneGeometry(lt1-lt0,al1-al0),new THREE.MeshLambertMaterial({map:tx,color:new THREE.Color(color).lerp(new THREE.Color(0xffffff),0.8),polygonOffset:true,polygonOffsetFactor:-1}));
  top.rotation.order="YXZ"; top.rotation.set(-Math.PI/2,ry,0); top.position.set(x,0.052,z); top.receiveShadow=true; grp.add(top); };
 pad(-260,300,48,140,0x5a5b5e);
 pad(-120,260,140,270,0x55565a);
 const at=(al,lt,y,sx,sy,sz,col,mat="solid",tp="box",rot=0)=>{ const [x,z]=this.SW(al,lt); bs.get(mat).add(tpl(tp),M4(x,y,z,sx,sy,sz,ry+rot),linCol(col)); };
 // 車検用大型テント (側面開放): 柱 + 切妻屋根、中に計量台 (4 輪の秤)・検査レーン・照明 / 前に待機列
 { const AL=-60, LT=70;
  for(const u of [-1,1]) for(let v=-20;v<=20;v+=5){ at(AL+v,LT+u*10,0,0.18,3.2,0.18,0xd8d8d8); this.colC(AL+v,LT+u*10,0.15); }
  { const [mx,mz]=this.SW(AL,LT); bs.get("solidDS").add(tpl("gable"),M4(mx,3.2,mz,20.4,3.0,40.4,ry),linCol(0xf8f8f6)); }
  at(AL,LT,0.005,19.6,0.02,39.6,0x8b9096);                                       // 床シート
  for(const v of [-12,0,12]){                                                    // 検査レーン 3 本
   for(const u of [-1.3,1.3]) at(AL+v,LT+u,0.012,0.12,0.01,14,0xf2c200);
   for(const [du,dv] of [[-0.8,-1.6],[0.8,-1.6],[-0.8,1.6],[0.8,1.6]]) at(AL+v+dv,LT+du,0,0.7,0.06,0.7,0x30343a);   // 秤
   at(AL+v,LT-3.5,0,1.2,0.8,0.6,0xdcdcd8); at(AL+v,LT-3.5,0.8,0.4,0.25,0.3,0x1d1d1d); }  // 計測卓
  for(let v=-15;v<=15;v+=7.5) at(AL+v,LT,2.95,0.25,0.06,3.2,0xfdfdf2,"emis");     // 照明
  { const [cx,cz]=this.SW(AL,LT); PR.solarCar(bs,cx,0.06,cz,ry,"cat",0xffffff); }
  for(let q=0;q<3;q++){ const [cx,cz]=this.SW(AL-30-q*8,LT); PR.solarCar(bs,cx,0.02,cz,ry,rndPick(["cat","mono","cruiser"]),rndPick([0xffffff,0xe8e8e8,0x1f5f9b])); }   // 待機列
  for(let q=0;q<10;q++){ const [px,pz]=this.SW(AL+rndr(-15,15),LT+rndr(-6,6)); PR.person(bs,px,0.02,pz,rnd()*6.28,q<4?0xf6c400:0x2a5aa0); }
  const sg=new THREE.Mesh(new THREE.PlaneGeometry(12,1.6),new THREE.MeshLambertMaterial({map:this.textBoard("SCRUTINEERING","#163a6b","#ffffff"),side:THREE.DoubleSide}));
  const [sx,sz]=this.SW(AL-20.6,LT); sg.position.set(sx,4.4,sz); sg.rotation.y=ry; grp.add(sg); }
 // チームテント (ゲイジボ 6×6 m を区画線にそろえて 3 列): 中にソーラーカー・作業台・クーラーボックス・椅子・のぼり旗
 // 後ろに随伴車 (ユーティリティ/バン、気象観測マスト付きも) と運搬用の箱型トレーラー、一部キャンピングカー
 const canopies=[0xf97316,0xffffff,0x1f5f9b,0xc0392b,0xe5b324,0x2e7d4f,0x0aa4b8,0x6b2d8f,0xd8d8d8,0x1d1d1d];
 let k=0;
 for(let al=-230;al<280;al+=17) for(const lt of [62,96,124]){
  if(al>-90&&al<-30&&lt<100) continue;
  const col=canopies[k++%canopies.length], [x,z]=this.SW(al,lt);
  for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){ const [px,pz]=this.SW(al+u*2.9,lt+v*2.9); bs.get("solid").add(tpl("cyl5"),M4(px,0,pz,0.04,2.6,0.04),linCol(0x8a8d90)); this.colC(al+u*2.9,lt+v*2.9,0.1); }
  bs.get("solidDS").add(tpl("hiproof"),M4(x,2.6,z,6,0.9,6,ry),linCol(col));
  this.colB(al+2.2,lt+2.0,0.7,1.8); this.colC(al-3.3,lt-3.3,0.1);
  at(al,lt-2.9,2.35,0.02,0.3,5.9,col);                                            // 前幕 (チーム色)
  const inn=rnd()<0.8; if(inn) PR.solarCar(bs,x,0.02,z,ry,rndPick(["cat","cat","mono","cruiser"]),rndPick([0xffffff,col,0xe8e8e8]));
  at(al+2.2,lt+2.0,0,1.8,0.8,0.7,0x6b6f75); at(al+2.2,lt+2.0,0.8,0.5,0.02,0.35,0x222428);          // 作業台 + PC
  at(al-2.3,lt+2.2,0,0.6,0.45,0.4,rndPick([0xf2f2f2,0x2a5aa0,0xc0392b]));                          // クーラーボックス
  for(let c=0;c<3;c++){ at(al-2.4+c*0.7,lt-1.8,0,0.45,0.45,0.45,0x1d1d1d); at(al-2.4+c*0.7,lt-1.6,0.45,0.05,0.45,0.45,0x1d1d1d); }   // 椅子
  { const [fx,fz]=this.SW(al-3.3,lt-3.3); bs.get("solid").add(tpl("cyl5"),M4(fx,0,fz,0.03,4.2,0.03),linCol(0x8a8d90)); at(al-3.3,lt-3.65,2.3,0.02,1.9,0.7,col); }   // のぼり旗
  for(let q=0,nq=1+Math.floor(rnd()*3);q<nq;q++){ const pa=al+rndr(-3,3); let pl=lt+rndr(-3,3); if(inn&&Math.abs(pa-al)<3.1) pl=this.aside(pl,lt); const [px,pz]=this.SW(pa,pl); PR.person(bs,px,0.02,pz,rnd()*6.28,col===0xffffff?0x2a5aa0:col); }
  // 随伴車・トレーラー
  const bk=lt+8.5;
  { const [cx,cz]=this.SW(al-3,bk); PR.car(bs,cx,0,cz,ry+Math.PI/2,rnd()<0.5);
   if(rnd()<0.35){ const [mx,mz]=this.SW(al-3,bk); bs.get("solid").add(tpl("cyl5"),M4(mx,1.6,mz,0.03,2.6,0.03),linCol(0xbfc3c7));      // 気象観測マスト
    bs.get("solid").add(tpl("boxC"),M4(mx,4.2,mz,0.5,0.03,0.03,ry),linCol(0x30343a)); bs.get("solid").add(tpl("boxC"),M4(mx,3.6,mz,0.25,0.25,0.15,ry),linCol(0xf2f2f2)); } }
  if(rnd()<0.6){ at(al+3.2,bk,0.45,6.4,2.4,2.4,rndPick([0xf2f2f2,0xdcdcd8,col])); this.colB(al+3.2,bk,2.4,6.4,"vehicle");                                    // 箱型トレーラー
   for(const v of [-0.6,0.6]) for(const u of [-1.25,1.25]){ const [wx,wz]=this.SW(al+3.2+u,bk+v); bs.get("solid").add(tpl("cyl12"),M4(wx,0.36,wz,0.36,0.25,0.36,ry,0,Math.PI/2),linCol(0x161616)); }
   at(al+3.2,bk-3.9,0.45,1.4,0.1,0.1,0x30343a); }
  else if(rnd()<0.3){ this.colB(al+3.2,bk,2.4,7.0,"vehicle"); at(al+3.2,bk,0.5,7.0,2.8,2.4,0xf4f2ec); at(al+3.2,bk,2.0,7.02,0.4,2.42,col); }                 // キャンピングカー
 }
 // 照明塔 (舗装エリアの夜間照明)
 for(const [al,lt] of [[-250,52],[-250,138],[-60,52],[-60,138],[130,52],[130,138],[290,52],[290,138],[-110,268],[250,268]]){
  const [x,z]=this.SW(al,lt); bs.get("solid").add(tpl("cyl8"),M4(x,0,z,0.22,18,0.22),linCol(0x9a9da0)); this.colC(al,lt,0.35);
  at(al,lt,18,0.6,1.0,3.4,0x30343a); at(al,lt-0.32,18.1,0.02,0.8,3.2,0xfdfdf2,"emis"); }
 // トイレ棟・医療センター・売店
 const bld=(al,lt,w,d,h,col,label,bg,fg)=>{ at(al,lt,0,d,h,w,col); this.colB(al,lt,w,d); at(al,lt,h,d+0.6,0.25,w+0.6,0x9aa0a6);
  if(label){ const m=new THREE.Mesh(new THREE.PlaneGeometry(Math.min(w-0.6,label.length*0.55+1),0.9),new THREE.MeshLambertMaterial({map:this.textBoard(label,bg,fg)}));
   const [x,z]=this.SW(al,lt-d/2-0.03); m.position.set(x,h-0.7,z); m.rotation.y=ry+Math.PI; grp.add(m); } };
 bld(-150,145,8,4,3.0,0xe9e7e1,"TOILETS","#1f4f9c","#ffffff");
 for(let q=0;q<4;q++) at(-153+q*2,142.98,0,0.05,2.1,0.9,0x1f4f9c);
 bld(200,145,8,4,3.0,0xe9e7e1,"TOILETS","#1f4f9c","#ffffff");
 bld(-200,140,14,8,3.6,0xf4f4f2,"MEDICAL","#ffffff","#c8102e");
 // 外周の金網フェンス (パドック南端・東西端)
 { const fm=new THREE.MeshLambertMaterial({map:this.fenceTex(),transparent:true,side:THREE.DoubleSide,alphaTest:0.25});
  const line=(pts)=>{ grp.add(this.wallLine(pts.map(([a,l])=>{ const [x,z]=this.SW(a,l); return {x,y:0,z}; }),2.2,fm)); for(const [a,l] of pts){} };
  const ring=[]; for(let a=-262;a<=302;a+=8) ring.push([a,142]); line([[-262,48],[-262,142]]); line([[302,48],[302,142]]);
  const r2=[]; for(let a=-122;a<=262;a+=8) r2.push([a,272]); line(r2); line([[-122,142],[-122,272]]); line([[262,142],[262,272]]); }
 // 案内標識
 for(const [al,lt,txt] of [[-95,50,"SCRUTINEERING →"],[0,50,"TEAM PADDOCK"],[-205,132,"MEDICAL"],[40,140,"PIT PADDOCK P"]]){
  const [x,z]=this.SW(al,lt); bs.get("solid").add(tpl("box"),M4(x,0,z,0.1,2.2,0.1,ry),linCol(0x9a9da0)); this.colC(al,lt,0.12);
  const m=new THREE.Mesh(new THREE.PlaneGeometry(txt.length*0.32+0.6,0.6),new THREE.MeshLambertMaterial({map:this.textBoard(txt,"#0d6b3c","#ffffff"),side:THREE.DoubleSide}));
  m.position.set(x,2.5,z); m.rotation.y=ry+Math.PI/2; grp.add(m); }
 // 区画線 (テント列の間の通路)
 for(let al=-236;al<285;al+=3) for(const lt of [79,110]) at(al,lt,0.005,0.12,0.01,1.6,0xeeeeea);
 // PIT PADDOCK 駐車場: 区画線 + 8の字コース(内円半径6m・幅5m)
 for(let al=-110;al<250;al+=3) for(const lt of [150,262]){ if(al>20&&al<100) continue; const [x,z]=this.SW(al,lt); bs.get("solid").add(tpl("box"),M4(x,0.005,z,5,0.01,0.12,ry+Math.PI/2),linCol(0xeeeeea)); }
 const fr=this.frames().fig8;
 const g=new THREE.Group(); g.matrixAutoUpdate=false; g.matrix.copy(this.frameMatrix(fr)); grp.add(g);
 for(const cx of [-8.5,8.5]){
  const ring=new THREE.Mesh(new THREE.RingGeometry(6,11,72),new THREE.MeshLambertMaterial({map:this.fig8Tex(),polygonOffset:true,polygonOffsetFactor:-3,polygonOffsetUnits:-6})); ring.rotation.x=-Math.PI/2; ring.position.set(cx,0.02,0);   // 駐車場の床 (0.052・polygonOffset -1) に斜めから見ても沈まないように g.add(ring);
  for(const r of [6,11]){ const ln=new THREE.Mesh(new THREE.RingGeometry(r-0.08,r+0.08,96),new THREE.MeshBasicMaterial({color:0xffffff,polygonOffset:true,polygonOffsetFactor:-5,polygonOffsetUnits:-10})); ln.rotation.x=-Math.PI/2; ln.position.set(cx,0.03,0); g.add(ln); }
  for(let a=0;a<12;a++){ const t=a/12*Math.PI*2; const c=new THREE.Mesh(new THREE.ConeGeometry(0.2,0.5,10),new THREE.MeshLambertMaterial({color:0xff6a00})); c.position.set(cx+Math.cos(t)*5.6,0.25,Math.sin(t)*5.6); g.add(c); }
 }
 const sl=new THREE.Mesh(new THREE.BoxGeometry(0.4,0.02,5),new THREE.MeshBasicMaterial({color:0xffffff})); sl.position.set(0,0.04,0); g.add(sl);
},
buildBrakeBoards(grp,bs){ // 急コーナー手前の制動目安ボード (300/200/100)
 const T=this.track(), n=T.n;
 for(const [a,b,side,mx] of this.corners()){
  if(mx<1/45) continue;
  for(const [d,txt] of [[300,"300"],[200,"200"],[100,"100"]]){
   const i=(a-Math.round(d/3)+n)%n, p=T.pts[i], r=T.right[i], o=-side*(T.hw[i]+4);
   const x=p.x+r[0]*o, z=p.z+r[1]*o, ry=-Math.atan2(T.fwd[i][0],-T.fwd[i][1]);
   if(this.pitDist(x,z)<6) continue;   // ピットレーン・ピットウォールの上には立てない
   const m=new THREE.Mesh(new THREE.PlaneGeometry(1.2,1.2),new THREE.MeshLambertMaterial({map:signTex("speed",txt)}));
   m.position.set(x,p.y+1.5,z); m.rotation.y=ry; grp.add(m);
   bs.get("solid").add(tpl("box"),M4(x,p.y,z-0.02,0.08,0.9,0.08),linCol(0x9a9da0)); if(typeof Collide!=="undefined"&&Collide.owner==="hv") Collide.circle(x,z,0.12,"solid");
  }
 }
},
/* 周辺: ダーウィン郊外の乾季サバンナ (ユーカリ疎林・蟻塚・枯れ草) */
buildSurroundings(grp,bs){
 const T=this.track(), ry=-Math.atan2(T.sd[0],-T.sd[1]);
 // 樹木・蟻塚・草 (コース/舗装/流路から離して)
 let placed=0, tries=0;
 while(placed<1500 && tries<9000){ tries++;
  const x=rndr(-1100,950), z=rndr(-620,600);
  const nt=this.nearestTrack(x,z);
  if(nt.d<38 || this.inFlat(x,z,15)) continue;
  const inner=this.insideLoop(x,z);
  const dens= inner? 0.25 : (x>150&&z>0? 1.0 : 0.6);  // 南東側は濃い林
  if(rnd()>dens) continue;
  if(vnoise(x*0.01+3,z*0.01-7)<0.3) continue;
  const y=this.heightAt(x,z)-0.05;
  PR.tree(bs,x,y,z,rnd()<0.85?"woodland":"ghost",rndr(0.85,1.15),nt.d>260?1:0); placed++;
 }
 for(let i=0;i<220;i++){ const x=rndr(-1000,900), z=rndr(-560,560); const nt=this.nearestTrack(x,z);
  if(nt.d<30||this.inFlat(x,z,10)) continue; PR.termite(bs,x,this.heightAt(x,z),z,rndr(0.8,1.3)); }
 for(let i=0;i<2600;i++){ const x=rndr(-700,700), z=rndr(-450,450); const nt=this.nearestTrack(x,z);
  if(nt.d<T.hw[nt.i]+30||this.inFlat(x,z,8)) continue; PR.grass(bs,x,this.heightAt(x,z),z,1); }
 // 送電線 (北側の敷地外): 格子の鉄塔 + 電線 (たるみ付き)
 { const LT=-560, H=30, sr=T.sr, sd=T.sd, ry=Math.atan2(-sr[1],sr[0]), co=Math.cos(ry), si=Math.sin(ry), stl=0x8d9196, tw=[];
  const L=(x,z,lx,lz)=>[x+co*lx+si*lz, z-si*lx+co*lz];
  for(let al=-1100;al<=960;al+=290){ const [x,z]=this.SW(al,LT), y=this.heightAt(x,z)-0.2; tw.push({x,y,z});
   const hw=(h)=>3.2-2.4*h/H;
   for(const [a,b] of [[1,1],[1,-1],[-1,1],[-1,-1]]){ const [px,pz]=L(x,z,a*3.2,b*3.2); bs.get("solid").add(tpl("box"),M4(px,y,pz,0.28,H+0.2,0.28,ry,-b*0.08,a*0.08),linCol(stl)); }
   for(const h of [6,12,18,24,29]){ const w=hw(h); for(const [a,b,lx,lz] of [[1,0,2*w,0.12],[-1,0,2*w,0.12],[0,1,0.12,2*w],[0,-1,0.12,2*w]]){ const [px,pz]=L(x,z,a*w,b*w); bs.get("solid").add(tpl("boxC"),M4(px,y+h,pz,lz>1?0.12:lx,0.14,lz>1?lz:0.12,ry),linCol(stl)); } }
   for(const h of [3,9,15,21]){ const w=hw(h+3); for(const b of [1,-1]){ const [px,pz]=L(x,z,0,b*w); bs.get("solid").add(tpl("boxC"),M4(px,y+h+3,pz,2*w*1.4,0.1,0.1,ry,0,b*0.7),linCol(stl)); } }   // 筋交い
   for(const [h,len] of [[22,15],[27,11]]) bs.get("solid").add(tpl("boxC"),M4(x,y+h,z,len,0.35,0.5,ry),linCol(stl));
   bs.get("solid").add(tpl("cone5"),M4(x,y+H,z,0.9,3.2,0.9,ry),linCol(stl)); }
  const pos=[];
  for(let i=0;i+1<tw.length;i++){ const a=tw[i], b=tw[i+1];
   for(const [h,o] of [[22,7.2],[22,-7.2],[27,5.2],[27,-5.2],[33.2,0]]){ const N=14, sag=h>33?4:6;
    for(let k=0;k<N;k++){ const t0=k/N, t1=(k+1)/N, P=(t)=>{ const [x,z]=[a.x+(b.x-a.x)*t,a.z+(b.z-a.z)*t]; return [x+co*o,a.y+(b.y-a.y)*t+h-0.3-sag*4*t*(1-t),z-si*o]; };
     pos.push(...P(t0),...P(t1)); } } }
  const g=new THREE.BufferGeometry(); g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  grp.add(new THREE.LineSegments(g,new THREE.LineBasicMaterial({color:0x2b2d30}))); }
 // コース内側の施設 (T6-T7 付近の倉庫群)
 for(const [x,z] of [[-310,-250],[-260,-275],[-205,-255]]) PR.shed(bs,x,this.heightAt(x,z),z,ry);
 // 照明柱・マーシャルポスト
 for(const [a,b,side,mx] of this.corners()){
  const i=(a+((b-a+T.n)%T.n>>1))%T.n, p=T.pts[i], r=T.right[i], o=-side*(T.hw[i]+(mx<1/45?33:18));
  const x=p.x+r[0]*o, z=p.z+r[1]*o;
  if(this.onStrip(x,z,6)||this.pitDist(x,z)<16||this.inFlat(x,z,4)) continue;   // ドラッグストリップ・ピット・舗装の上には置かない
  bs.get("solid").add(tpl("box"),M4(x,this.heightAt(x,z),z,2.2,2.4,2.2,ry),linCol(0xf97316));
  bs.get("solid").add(tpl("box"),M4(x,this.heightAt(x,z)+2.4,z,2.6,0.2,2.6,ry),linCol(0xe8e6e0));
 }
},
};
