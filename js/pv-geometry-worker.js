"use strict";
/* ============ 車体の外形 (STL) から発電の倍率と面積を出す (裏のスレッド) ============
 analysis/pv_geometry.py と同じ計算。車両・チームの設定「実車データ」から使う
 入力 {t:"run", tri: Float32Array (三角形 × 9、STL の座標), flipUp, flipNose, tilt [°], samples: {lat,lon,b,doy,h,dni,dhi} (ルート上の走行の時刻・天気)}
 出力 {t:"done", r:{dims, frontal, side, top, cellArea, deckArea, canopyArea, drive, driveBeam, diffuse, curve[9], tiltK, tiltRows}} / {t:"error", msg} / {t:"prog", p, msg}
 ・平置き: 面の向き・入射角の反射 (IAM, ゲームと同じ式)・キャノピーなどの影・空の見える割合。上面のうちキャノピー以外の上向きの面 (傾き 53° まで) をセルとする
 ・傾けて充電: 上のシェル (キャノピー込み) を長辺の軸で tilt° 傾けて太陽に向けたとき、同じ面積の平らな板との比 (高度 5〜25° の平均) */
const D2R=Math.PI/180;
const iam=(c)=>c<=0? 0 : (1-Math.exp(-c/0.16))/(1-Math.exp(-1/0.16));
const prog=(p,msg)=>{ if(typeof self!=="undefined"&&self.postMessage) self.postMessage({t:"prog",p,msg}); };

/* 単位を m に、いちばん長い向きを前後 (z)、いちばん短い向きを上下 (y) にそろえる */
function orient(T,flipUp,flipNose){
 const n=T.length/3, mn=[Infinity,Infinity,Infinity], mx=[-Infinity,-Infinity,-Infinity];
 for(let i=0;i<n;i++) for(let k=0;k<3;k++){ const v=T[i*3+k]; if(v<mn[k]) mn[k]=v; if(v>mx[k]) mx[k]=v; }
 let ext=[0,1,2].map(k=>mx[k]-mn[k]); const sc= Math.max(...ext)<20? 1 : 0.001;   // m なら 20 より小さい → そのまま、mm なら m へ
 const o=[0,1,2].sort((a,b)=>ext[a]-ext[b]), map=[o[1],o[0],o[2]];   // x 横, y 上, z 前後
 const perm=[[0,1,2],[1,2,0],[2,0,1]].some(p=>p[0]===map[0]&&p[1]===map[1]&&p[2]===map[2]);   // 偶置換なら鏡写しにならない
 const V=new Float64Array(T.length);
 for(let i=0;i<n;i++){ let x=T[i*3+map[0]]*sc, y=T[i*3+map[1]]*sc, z=T[i*3+map[2]]*sc; if(!perm) x=-x; if(flipUp){ y=-y; x=-x; } if(flipNose){ z=-z; x=-x; } V[i*3]=x; V[i*3+1]=y; V[i*3+2]=z; }
 let x0=Infinity,x1=-Infinity; for(let i=0;i<n;i++){ const x=V[i*3]; if(x<x0) x0=x; if(x>x1) x1=x; } const xc=(x0+x1)/2; for(let i=0;i<n;i++) V[i*3]-=xc;
 return V; }
function bounds(V){ const mn=[Infinity,Infinity,Infinity], mx=[-Infinity,-Infinity,-Infinity]; for(let i=0;i<V.length;i+=3) for(let k=0;k<3;k++){ const v=V[i+k]; if(v<mn[k]) mn[k]=v; if(v>mx[k]) mx[k]=v; } return {mn,mx}; }
/* 上から見た z-buffer: 三角形 (V: 頂点 × 3 の並び, 9 つで 1 枚) を格子 G に。いちばん高い面の高さ・法線 (上向き)・印 */
function raster(V,G,flag){
 const {mn,mx}=bounds(V), x0=mn[0], z0=mn[2], nx=Math.floor((mx[0]-x0)/G)+2, nz=Math.floor((mx[2]-z0)/G)+2, N=nx*nz;
 const H=new Float64Array(N).fill(-Infinity), NX=new Float32Array(N), NY=new Float32Array(N), NZ=new Float32Array(N), F=new Uint8Array(N), nt=V.length/9;
 for(let t=0;t<nt;t++){ const o=t*9, ax=V[o],ay=V[o+1],az=V[o+2], bx=V[o+3],by=V[o+4],bz=V[o+5], cx=V[o+6],cy=V[o+7],cz=V[o+8];
  let ux=bx-ax,uy=by-ay,uz=bz-az, vx=cx-ax,vy=cy-ay,vz=cz-az, nX=uy*vz-uz*vy, nY=uz*vx-ux*vz, nZ=ux*vy-uy*vx; const L=Math.hypot(nX,nY,nZ); if(L<1e-14) continue; nX/=L; nY/=L; nZ/=L;
  if(Math.abs(nY)<1e-6) continue; if(nY<0){ nX=-nX; nY=-nY; nZ=-nZ; }
  const d=(bz-cz)*(ax-cx)+(cx-bx)*(az-cz); if(Math.abs(d)<1e-14) continue;
  const i0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-x0)/G-0.5)), i1=Math.min(nx-1,Math.ceil((Math.max(ax,bx,cx)-x0)/G-0.5)), j0=Math.max(0,Math.floor((Math.min(az,bz,cz)-z0)/G-0.5)), j1=Math.min(nz-1,Math.ceil((Math.max(az,bz,cz)-z0)/G-0.5));
  for(let j=j0;j<=j1;j++){ const Z=z0+(j+0.5)*G; for(let i=i0;i<=i1;i++){ const X=x0+(i+0.5)*G;
   const l1=((bz-cz)*(X-cx)+(cx-bx)*(Z-cz))/d, l2=((cz-az)*(X-cx)+(ax-cx)*(Z-cz))/d, l3=1-l1-l2; if(l1<-1e-9||l2<-1e-9||l3<-1e-9) continue;
   const h=l1*ay+l2*by+l3*cy, k=j*nx+i; if(h>H[k]){ H[k]=h; NX[k]=nX; NY[k]=nY; NZ[k]=nZ; F[k]=flag? flag[t] : 0; } } } }
 return {H,NX,NY,NZ,F,nx,nz,x0,z0,G}; }
/* 2 倍粗く (高さは最大、法線・印はその点のもの) */
function pool2(R){ const nx=Math.floor(R.nx/2), nz=Math.floor(R.nz/2), N=nx*nz, o={H:new Float64Array(N).fill(-Infinity),NX:new Float32Array(N),NY:new Float32Array(N),NZ:new Float32Array(N),F:new Uint8Array(N),nx,nz,x0:R.x0,z0:R.z0,G:R.G*2};
 for(let j=0;j<nz;j++) for(let i=0;i<nx;i++){ let best=-1, bh=-Infinity; for(const [dj,di] of [[0,0],[0,1],[1,0],[1,1]]){ const k=(j*2+dj)*R.nx+(i*2+di); if(R.H[k]>bh){ bh=R.H[k]; best=k; } }
  const k=j*nx+i; if(best>=0&&bh>-Infinity){ o.H[k]=bh; o.NX[k]=R.NX[best]; o.NY[k]=R.NY[best]; o.NZ[k]=R.NZ[best]; o.F[k]=R.F[best]; } }
 return o; }
/* 光が当たるか: 高さマップの上を太陽 (高度 alt, 方位 az: 0 = 鼻先 +z, 90° = +x) へ向かって進む */
function visible(R,cells,alt,az,hmax){ const n=cells.n, ok=new Uint8Array(n), sx=Math.sin(az)*Math.cos(alt), sz=Math.cos(az)*Math.cos(alt), hz=Math.hypot(sx,sz), ta=Math.tan(alt), G=R.G;
 if(hz<1e-9){ ok.fill(1); return ok; } const dx=sx/hz, dz=sz/hz;
 for(let c=0;c<n;c++){ const hc=cells.h[c], zi=cells.zi[c], xi=cells.xi[c], L=Math.min(8,(hmax-hc)/ta+G), steps=Math.floor(L/G); let vis=1;
  for(let k=1;k<=steps;k++){ const zz=Math.round(zi+k*dz), xx=Math.round(xi+k*dx); if(zz<0||zz>=R.nz||xx<0||xx>=R.nx) break; const h=R.H[zz*R.nx+xx]; if(h>hc+k*G*ta+0.003){ vis=0; break; } }
  ok[c]=vis; }
 return ok; }
function sunpos(lat,lon,doy,h){ const B=2*Math.PI*(doy-81)/364, eot=9.87*Math.sin(2*B)-7.53*Math.cos(B)-1.5*Math.sin(B), sh=h+(4*(lon-142.5)+eot)/60, g=2*Math.PI/365*(doy-1);
 const dl=0.006918-0.399912*Math.cos(g)+0.070257*Math.sin(g)-0.006758*Math.cos(2*g)+0.000907*Math.sin(2*g)-0.002697*Math.cos(3*g)+0.00148*Math.sin(3*g), la=lat*D2R, ha=(sh-12)*15*D2R;
 const alt=Math.asin(Math.max(-1,Math.min(1,Math.sin(la)*Math.sin(dl)+Math.cos(la)*Math.cos(dl)*Math.cos(ha)))), az=Math.atan2(-Math.sin(ha)*Math.cos(dl),Math.cos(la)*Math.sin(dl)-Math.sin(la)*Math.cos(dl)*Math.cos(ha));
 return [alt,((az%(2*Math.PI))+2*Math.PI)%(2*Math.PI)]; }
/* 投影の面積 (5 mm 格子): 軸 a (横) と b (縦) */
function silhouette(V,a,b,G){ let mn=[Infinity,Infinity], mx=[-Infinity,-Infinity]; for(let i=0;i<V.length;i+=3){ const p=V[i+a], q=V[i+b]; if(p<mn[0]) mn[0]=p; if(p>mx[0]) mx[0]=p; if(q<mn[1]) mn[1]=q; if(q>mx[1]) mx[1]=q; }
 const nx=Math.floor((mx[0]-mn[0])/G)+2, ny=Math.floor((mx[1]-mn[1])/G)+2, M=new Uint8Array(nx*ny), nt=V.length/9;
 for(let t=0;t<nt;t++){ const o=t*9, ax=V[o+a],ay=V[o+b], bx=V[o+3+a],by=V[o+3+b], cx=V[o+6+a],cy=V[o+6+b], d=(by-cy)*(ax-cx)+(cx-bx)*(ay-cy); if(Math.abs(d)<1e-14) continue;
  const i0=Math.max(0,Math.floor((Math.min(ax,bx,cx)-mn[0])/G)), i1=Math.min(nx-1,Math.ceil((Math.max(ax,bx,cx)-mn[0])/G)), j0=Math.max(0,Math.floor((Math.min(ay,by,cy)-mn[1])/G)), j1=Math.min(ny-1,Math.ceil((Math.max(ay,by,cy)-mn[1])/G));
  for(let i=i0;i<=i1;i++){ const X=mn[0]+(i+0.5)*G; for(let j=j0;j<=j1;j++){ const k=i*ny+j; if(M[k]) continue; const Y=mn[1]+(j+0.5)*G, l1=((by-cy)*(X-cx)+(cx-bx)*(Y-cy))/d, l2=((cy-ay)*(X-cx)+(ax-cx)*(Y-cy))/d; if(l1>=-1e-6&&l2>=-1e-6&&1-l1-l2>=-1e-6) M[k]=1; } } }
 let s=0; for(let k=0;k<M.length;k++) s+=M[k]; return s*G*G; }

function run(m){
 const V=orient(m.tri,m.flipUp,m.flipNose), nt=V.length/9, {mn,mx}=bounds(V), dims=[mx[2]-mn[2],mx[0]-mn[0],mx[1]-mn[1]];   // 長さ・幅・高さ [m]
 const warn= !(dims[0]>3&&dims[0]<7&&dims[1]>0.8&&dims[1]<2.5)? "寸法が車らしくありません (単位・向きを確かめてください)" : "";
 prog(0.05,"投影の面積"); const frontal=silhouette(V,0,1,0.005), side=silhouette(V,2,1,0.005);
 prog(0.15,"上から見た高さ"); const R1=raster(V,0.01); let top=0; for(let k=0;k<R1.H.length;k++) if(R1.H[k]>-Infinity) top++; top*=1e-4;
 const R=pool2(R1), N=R.H.length, G=R.G, fin=(k)=>R.H[k]>-Infinity;
 const flat=[]; for(let k=0;k<N;k++) if(fin(k)&&R.NY[k]>0.95) flat.push(R.H[k]); flat.sort((a,b)=>a-b); const deckTop=flat[Math.min(flat.length-1,Math.floor(0.97*(flat.length-1)))];
 let near=new Uint8Array(N); for(let k=0;k<N;k++) near[k]= fin(k)&&R.H[k]>deckTop+0.004? 1 : 0; let canopyArea=0; for(let k=0;k<N;k++) canopyArea+=near[k]; canopyArea*=G*G;
 for(let it=0;it<2;it++){ const o=near.slice(); for(let j=0;j<R.nz;j++) for(let i=0;i<R.nx;i++){ const k=j*R.nx+i; if(near[k]) continue; if((j>0&&near[k-R.nx])||(j<R.nz-1&&near[k+R.nx])||(i>0&&near[k-1])||(i<R.nx-1&&near[k+1])) o[k]=1; } near=o; }
 const zi=[],xi=[],hh=[],nxv=[],nyv=[],nzv=[],ar=[]; let hmax=-Infinity;
 for(let k=0;k<N;k++){ if(!fin(k)) continue; if(R.H[k]>hmax) hmax=R.H[k]; if(near[k]||R.NY[k]<=0.6) continue; zi.push(Math.floor(k/R.nx)); xi.push(k%R.nx); hh.push(R.H[k]); nxv.push(R.NX[k]); nyv.push(R.NY[k]); nzv.push(R.NZ[k]); ar.push(G*G/Math.max(R.NY[k],0.3)); }
 const cells={n:zi.length,zi,xi,h:hh}, At=ar.reduce((a,x)=>a+x,0);
 /* 平置き: 太陽の高度 × 車から見た方位 */
 const ALT=[], AZ=[]; for(let a=1;a<90;a+=2) ALT.push(a*D2R); for(let a=0;a<360;a+=10) AZ.push(a*D2R);
 const Bm=ALT.map(()=>new Float64Array(AZ.length)); let Ds=0, Dw=0;
 ALT.forEach((al,i)=>{ prog(0.2+0.6*i/ALT.length,"影と向き"); const sa=Math.sin(al), ia=iam(sa);
  AZ.forEach((az,j)=>{ const ok=visible(R,cells,al,az,hmax), sx=Math.sin(az)*Math.cos(al), sz=Math.cos(az)*Math.cos(al); let b=0, d=0;
   for(let c=0;c<cells.n;c++){ const q=Math.max(0,nxv[c]*sx+nyv[c]*sa+nzv[c]*sz); if(!ok[c]) continue; b+=ar[c]*q*iam(q); d+=ar[c]*q; }
   Bm[i][j]=b/At/(sa*ia); const w=Math.cos(al); Ds+=w*d/At; Dw+=w*sa; }); });
 const Dk=Ds/Dw;
 /* ルートの太陽の向きと天気で重み付け */
 const S=m.samples, bk=(alt,rel)=>{ const ii=Math.max(0,Math.min(ALT.length-1,(alt/D2R-1)/2)), i0=Math.floor(ii), i1=Math.min(i0+1,ALT.length-1), u=ii-i0, jj=rel/(2*Math.PI)*AZ.length, j0=Math.floor(jj)%AZ.length, j1=(j0+1)%AZ.length, w=jj-Math.floor(jj);
  return Bm[i0][j0]*(1-u)*(1-w)+Bm[i1][j0]*u*(1-w)+Bm[i0][j1]*(1-u)*w+Bm[i1][j1]*u*w; };
 let num=0, den=0, nb=0, db=0; const bins=[...Array(9)].map(()=>({n:0,d:0}));
 for(let s=0;s<S.lat.length;s++){ const [alt,az]=sunpos(S.lat[s],S.lon[s],S.doy[s],S.h[s]); if(alt<=0) continue; const rel=((az-S.b[s])%(2*Math.PI)+2*Math.PI)%(2*Math.PI), B=S.dni[s]*Math.sin(alt)*iam(Math.sin(alt)), Dd=S.dhi[s]*0.95, k=bk(alt,rel);
  num+=k*B+Dk*Dd; den+=B+Dd; nb+=k*B; db+=B; const ad=alt/D2R; for(let q=0;q<9;q++) if(Math.abs(ad-q*10)<=5){ bins[q].n+=k*B+Dk*Dd; bins[q].d+=B+Dd; } }
 const curve=bins.map((b,q)=>{ if(b.d>0) return b.n/b.d; const a=q*10, ii=Math.max(0,Math.min(ALT.length-1,(a-1)/2)), i0=Math.floor(ii), i1=Math.min(i0+1,ALT.length-1), mean=(i)=>Bm[i].reduce((x,y)=>x+y,0)/AZ.length; return (mean(i0)*(1-(ii-i0))+mean(i1)*(ii-i0))*0.85+Dk*0.15; });
 if(!(bins[0].d>0)) curve[0]=curve[1];
 /* 傾けて充電: 上のシェル (キャノピー込み) を長辺の軸で傾ける */
 prog(0.82,"傾けて充電"); const tr=(m.tilt||40)*D2R, c=Math.cos(tr), s=Math.sin(tr), up=[], fl=[];
 for(let t=0;t<nt;t++){ const o=t*9, cy=(V[o+1]+V[o+4]+V[o+7])/3; if(cy<=deckTop-0.22) continue;
  const ux=V[o+3]-V[o],uy=V[o+4]-V[o+1],uz=V[o+5]-V[o+2], vx=V[o+6]-V[o],vy=V[o+7]-V[o+1],vz=V[o+8]-V[o+2], nX=uy*vz-uz*vy, nY=uz*vx-ux*vz, nZ=ux*vy-uy*vx, L=Math.hypot(nX,nY,nZ)||1;
  for(let p=0;p<3;p++){ const x=V[o+p*3], y=V[o+p*3+1], z=V[o+p*3+2]; up.push(c*x+s*y,-s*x+c*y,z); }
  fl.push(cy<=deckTop+0.004&&Math.abs(nY/L)>0.6? 1 : 0); }
 const UT=Float64Array.from(up), RT=raster(UT,G,Uint8Array.from(fl)); let hmT=-Infinity; const tz=[],tx=[],th=[],tnx=[],tny=[],tnz=[];
 for(let k=0;k<RT.H.length;k++){ if(RT.H[k]===-Infinity) continue; if(RT.H[k]>hmT) hmT=RT.H[k]; if(!RT.F[k]) continue; tz.push(Math.floor(k/RT.nx)); tx.push(k%RT.nx); th.push(RT.H[k]); tnx.push(RT.NX[k]); tny.push(RT.NY[k]); tnz.push(RT.NZ[k]); }
 const tc={n:tz.length,zi:tz,xi:tx,h:th}, tiltRows=[]; let tw=0, tn=0;
 for(const altd of [5,10,15,20,25,30,45]){ const al=altd*D2R; let r=0;
  for(const dev of [-20,0,20]){ const az=(90+dev)*D2R, ok=visible(RT,tc,al,az,hmT), sx=Math.sin(az)*Math.cos(al), sy=Math.sin(al), sz=Math.cos(az)*Math.cos(al), qf=Math.max(0,s*sx+c*sy); let p=0, a=0;
   for(let q=0;q<tc.n;q++){ const A=1/Math.max(tny[q],0.3); a+=A; if(!ok[q]) continue; const cq=Math.max(0,tnx[q]*sx+tny[q]*sy+tnz[q]*sz); p+=A*cq*iam(cq); }   /* 面の実際の面積で重み付け */
   r+=p/a/(qf*iam(qf)); }
  r/=3; tiltRows.push([altd,r]); if(altd<=25){ tw+=r; tn++; } }
 prog(1,"完了");
 return {dims,warn,frontal,side,top,cellArea:At,deckArea:At,canopyArea,drive:num/den,driveBeam:nb/db,diffuse:Dk,curve,tiltK:tw/tn,tilt:m.tilt||40,tiltRows,tris:nt}; }

if(typeof self!=="undefined") self.onmessage=(e)=>{ const m=e.data; if(m.t!=="run") return; try{ self.postMessage({t:"done",r:run(m)}); }catch(err){ self.postMessage({t:"error",msg:String(err&&err.message||err)}); } };
if(typeof module!=="undefined") module.exports={run};
