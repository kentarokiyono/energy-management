"use strict";
/* ============ 実車の外形 (非公開の形のデータ) で車体を作る ============
 js/data/vehicle-mesh-private.bin (コミットしない。tools/make_vehicle_mesh.py が STL から作る) があれば、
 自分の車 (YATA) の胴体・上面・キャノピーをその形にする。無ければ今まで通りコードで作った形 (js/render/yata.js)。
 部位: lower (下の胴体) / upperPaint (上の板の縁と裏) / deck (上面 = 太陽電池) / canopy。上の 3 つは充電のとき一緒に傾く */
const YataMesh={
 data:null, state:"", URL:"js/data/vehicle-mesh-private.bin",
 /* 起動時に 1 回読む (実車の値がある端末だけ)。読めたら、もう作ってある車を作り直す */
 load(){ if(this.state) return; this.state="loading";
  fetch(this.URL+"?t="+Date.now()).then(r=>{ if(!r.ok) throw new Error("no mesh"); return r.arrayBuffer(); }).then(buf=>{
   const u8=new Uint8Array(buf); if(String.fromCharCode(...u8.subarray(0,5))!=="YMSH1") throw new Error("bad mesh");
   const hl=new DataView(buf).getUint32(5,true), head=JSON.parse(new TextDecoder().decode(u8.subarray(9,9+hl))); let o=9+hl; const G={};
   for(const g of head.groups){ const take=(T,n)=>{ const a=new T(buf.slice(o,o+n*T.BYTES_PER_ELEMENT)); o+=n*T.BYTES_PER_ELEMENT; return a; };
    if(!g.nv){ G[g.name]=null; continue; } G[g.name]={pos:take(Float32Array,g.nv*3),nrm:take(Float32Array,g.nv*3),uv:take(Float32Array,g.nv*2),idx:take(Uint32Array,g.ni)}; }
   this.data={head,G}; this.state="ready";
   if(typeof View!=="undefined"&&View.car&&View.scene&&P.shape==="wadai"){ try{ View.buildCar(); }catch(e){ console.error(e); } }
   if(typeof Test!=="undefined"&&Test.active&&Test.car&&P.shape==="wadai") try{ Test.buildCar(); }catch(e){ console.error(e); }
  }).catch(()=>{ this.state="none"; }); },
 ready(){ return this.state==="ready"&&!!this.data; },
 /* この諸元の車を実車の外形で作るか: 手元に諸元があるとき。画質「PV」は、諸元が無くても外形と塗装の絵 (js/render/pv-car.js) があれば使う */
 own(bd){ return typeof VEH!=="undefined"&&VEH.active&&bd===VEH.spec.body||typeof PVCar!=="undefined"&&PVCar.use()&&typeof YATA_PUBLIC_BODY!=="undefined"&&bd===YATA_PUBLIC_BODY; },
 /* 形のデータの置き場所: 下端 (STL のタイヤの接地点、タイヤの無い形なら胴体の下端) を、車の座標の高さ 7 cm に置く (前後はそのまま)。
  目線・灯火・車内の骨組みの諸元の値は、この置き方に合わせてある。
  STL のタイヤの位置が分かるとき (wheels) は、ゲームの車輪をその位置に置き、車全体を 7 cm 下げて接地させる (wheelFit) */
 offs(){ if(this._off) return this._off; const {head,G}=this.data;
  const yMin= head.ground!=null? head.ground : G.lower.pos.reduce((m,v,i)=>i%3===1&&v<m? v : m,9); return this._off={y:0.07-yMin,z:0}; },
 /* ゲームの車輪 (諸元の [x, z, r, w]) ごとに、STL のタイヤの位置 {z, dy} (dy: 車輪の高さの上げ分)。無ければ null */
 wheelFit(SW){ const W=this.ready()&&this.data.head.wheels; if(!W||!W.length||!SW) return null;
  return SW.map(s=>{ let b=null; for(const w of W) if(!b||Math.hypot(s[0]-w[0],s[1]-w[1])<Math.hypot(s[0]-b[0],s[1]-b[1])) b=w; return b&&Math.abs(b[1]-s[1])<0.3? {z:b[1],dy:0.07} : {z:s[1],dy:0.07}; }); },
 /* 下の胴体の断面 (車体の座標: x 右・y 上・z 後ろ、地面 y = 0。build と同じ高さのずらし)。前後 2 cm × 高さ 2 cm の升目ごとの外側の半幅と、前後の位置ごとの上端・下端
  → {hw(z), top(z), bot(z), secX(z, y)}。車内の骨組み (chassis.js) を胴体の中に収めるのに使う */
 section(){ if(this._sec) return this._sec; if(!this.ready()||!this.data.G.lower) return null;
  const p=this.data.G.lower.pos, D=0.02;
  const OF=this.offs(); let z0=9, z1=-9; for(let i=2;i<p.length;i+=3){ const z=p[i]+OF.z; if(z<z0) z0=z; if(z>z1) z1=z; }
  const yOff=OF.y, NZ=Math.ceil((z1-z0)/D)+1, NY=Math.ceil(1.2/D), X=new Float32Array(NZ*NY), T=new Float32Array(NZ).fill(-9), B=new Float32Array(NZ).fill(9);
  const put=(x,y0,z)=>{ const y=y0+yOff, zi=Math.round((z+OF.z-z0)/D), yi=Math.round(y/D); if(yi<0||yi>=NY) return;
   const k=zi*NY+yi, ax=Math.abs(x); if(ax>X[k]) X[k]=ax; if(y>T[zi]) T[zi]=y; if(y<B[zi]) B[zi]=y; };
  // 平らな所は三角形が大きく頂点がまばらなので、面の上も 1 cm おきに測る
  const I=this.data.G.lower.idx; for(let t=0;t<I.length;t+=3){ const a=I[t]*3, b=I[t+1]*3, c=I[t+2]*3, len=(q,r)=>Math.hypot(p[q]-p[r],p[q+1]-p[r+1],p[q+2]-p[r+2]), n=Math.max(1,Math.ceil(Math.max(len(a,b),len(b,c),len(c,a))/.01));
   for(let i=0;i<=n;i++) for(let j=0;j<=n-i;j++){ const u=i/n, v=j/n, w=1-u-v; put(p[a]*u+p[b]*v+p[c]*w,p[a+1]*u+p[b+1]*v+p[c+1]*w,p[a+2]*u+p[b+2]*v+p[c+2]*w); } }
  for(let zi=0;zi<NZ;zi++) if(T[zi]<B[zi]){ let a=zi-1; while(a>=0&&T[a]<B[a]) a--; if(a>=0){ T[zi]=T[a]; B[zi]=B[a]; for(let yi=0;yi<NY;yi++) X[zi*NY+yi]=X[a*NY+yi]; } }
  // 頂点の無い升目: 同じ前後の位置の上下の升目のうち近い方の値 (胴体の上端・下端の間だけ)
  for(let zi=0;zi<NZ;zi++){ const r=zi*NY; let last=0; for(let yi=0;yi<NY;yi++){ if(X[r+yi]>0) last=X[r+yi]; else if(yi*D>B[zi]&&yi*D<T[zi]) X[r+yi]=-last; }
   last=0; for(let yi=NY-1;yi>=0;yi--){ const v=X[r+yi]; if(v>0) last=v; else if(v<0) X[r+yi]= last>0? Math.min(-v,last) : -v; } }
  const zIdx=z=>clamp(Math.round((z-z0)/D),0,NZ-1);
  const S={ top:z=>T[zIdx(z)], bot:z=>B[zIdx(z)], hw:z=>{ const r=zIdx(z)*NY; let m=0; for(let yi=0;yi<NY;yi++) if(X[r+yi]>m) m=X[r+yi]; return m; },
   secX:(z,y)=>{ const r=zIdx(z)*NY, yi=clamp(Math.round(y/D),0,NY-1); let m=X[r+yi]; for(const d of [-1,1]){ const j=yi+d; if(j>=0&&j<NY&&X[r+j]>0&&(m<=0||X[r+j]<m)) m=X[r+j]; } return Math.max(0,m); } };   // 上下の升目の狭い方 (余裕を持って内側)
  return this._sec=S; },
 /* カーボン (2x2 綾織) の材質: 黒に近い濃いグレーにクリアのつや */
 carbon(){ if(this._cb) return this._cb; const cv=document.createElement("canvas"); cv.width=cv.height=128; const c=cv.getContext("2d"); c.fillStyle="#0c0d10"; c.fillRect(0,0,128,128);
  for(let y=0;y<16;y++) for(let x=0;x<16;x++){ const on=((x+y)>>1)%2===0, g=c.createLinearGradient(x*8,y*8,x*8+(on?8:0),y*8+(on?0:8)); g.addColorStop(0,on?"#1b1e23":"#101215"); g.addColorStop(1,on?"#101215":"#1b1e23"); c.fillStyle=g; c.fillRect(x*8,y*8,8,8); }
  const t=new THREE.CanvasTexture(cv); t.wrapS=t.wrapT=THREE.RepeatWrapping; t.encoding=THREE.sRGBEncoding; t.anisotropy=8;
  return this._cb=new THREE.MeshPhysicalMaterial({color:0xffffff,map:t,roughness:.5,metalness:0,clearcoat:.45,clearcoatRoughness:.3,side:THREE.DoubleSide,envMapIntensity:.3}); },
 /* 塗り分けの絵 (横 = 鼻先から後端, 縦 = 下端から縁)。頂点の色では大きな三角形で境目が崩れるので、絵にして貼る */
 livTex(){ if(this._liv) return this._liv; const W=2048,H=512, cv=document.createElement("canvas"); cv.width=W; cv.height=H; const c=cv.getContext("2d"), im=c.createImageData(W,H), d=im.data;
  const col={O:[226,86,10],K:[16,18,22],W:[232,234,238]};
  for(let y=0;y<H;y++) for(let x=0;x<W;x++){ const k=col[yataLivery((x+0.5)/W,1-(y+0.5)/H)]||col.W, o=(y*W+x)*4; d[o]=k[0]; d[o+1]=k[1]; d[o+2]=k[2]; d[o+3]=255; }
  c.putImageData(im,0,0); const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=8; t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping; return this._liv=t; },
 geo(g,colorFn,yOff,zOff){ const b=new THREE.BufferGeometry(), pos=Float32Array.from(g.pos); if(yOff) for(let i=1;i<pos.length;i+=3) pos[i]+=yOff; if(zOff) for(let i=2;i<pos.length;i+=3) pos[i]+=zOff; b.setAttribute("position",new THREE.BufferAttribute(pos,3)); b.setAttribute("normal",new THREE.BufferAttribute(g.nrm,3)); b.setAttribute("uv",new THREE.BufferAttribute(g.uv,2)); b.setIndex(new THREE.BufferAttribute(g.idx,1));
  if(colorFn){ const n=g.pos.length/3, col=new Float32Array(n*3); for(let i=0;i<n;i++){ const c=colorFn(g.uv[i*2],g.uv[i*2+1]); col[i*3]=c.r; col[i*3+1]=c.g; col[i*3+2]=c.b; } b.setAttribute("color",new THREE.BufferAttribute(col,3)); }
  return b; },
 /* Y: コードで作った車 (開口・傾ける軸・影の板・プレート)。M: 各部位の材質と車輪の配置 */
 build(Y,M){ const {head,G}=this.data, grp=new THREE.Group(), tilt=Y.tilt;
  // 高さ: 車輪カバーの下端が路面から 7 cm (車輪がほぼ隠れる)。傾ける軸はパネルの縁
  const OF=this.offs(), yOff=OF.y, zOff=OF.z;
  const paint=M.paintSide?M.paintSide.clone():M.paint(0xffffff);
  if(!M.paintSide) paint.map=this.livTex();
  paint.side=THREE.FrontSide;
  const mk=(g,mat)=>{ const m=new THREE.Mesh(this.geo(g,null,yOff,zOff),mat); m.castShadow=true; return m; };
  if(G.lower){ // 鼻先の上を向いた面は、太陽電池のない上面と同じオレンジ (つやの塗装だと空を映して白っぽくなる)。uv.x は鼻先からの割合
   const g=G.lower, I=g.idx, N=g.nrm, U=g.uv, L=head.length||5, rest=[], tip=[];
   for(let t=0;t<I.length;t+=3){ const a=I[t],b=I[t+1],c=I[t+2], ny=(N[a*3+1]+N[b*3+1]+N[c*3+1])/3, zN=(U[a*2]+U[b*2]+U[c*2])/3*L;
    (M.tip&&typeof yataTipOrange==="function"&&ny>0.2&&yataTipOrange(zN)?tip:rest).push(a,b,c); }
   const lower=mk({...g,idx:Uint32Array.from(rest)},paint);
   if(M.paintSide){
    // 路面に向いた底面への回り込みを減らす。頂点色なので追加の描画やテクスチャは不要。
    const shade=new Uint8Array(g.nrm.length);
    for(let i=0;i<shade.length;i+=3){
     const v=Math.min(1,Math.max(0,(-g.nrm[i+1]-.22)/.65));
     shade.fill(Math.round(255*(1-.96*v*v)),i,i+3);
    }
    lower.geometry.setAttribute("color",new THREE.BufferAttribute(shade,3,true));
    paint.vertexColors=true;
   }
   grp.add(lower); if(tip.length) grp.add(mk({...g,idx:Uint32Array.from(tip)},M.tip)); }
  // アッパーカウル (上の板・上面・キャノピー): 傾ける軸の入れ物に入れる (中身は元の座標のまま)
  const pivot=new THREE.Group(), upper=new THREE.Group(), pv=new THREE.Vector3(tilt.position.x,head.rimWide+yOff,0); pivot.position.copy(pv); upper.position.copy(pv).multiplyScalar(-1); pivot.add(upper); grp.add(pivot);
  const paintU=M.paintSide?M.tip.clone():paint.clone(); paintU.side=THREE.DoubleSide;
  if(G.upperPaint){ // 上の板: 上向きの縁は塗装、裏 (下向きの面) はカーボン
   const g=G.upperPaint, I=g.idx, N=g.nrm, top=[], bot=[];
   for(let t=0;t<I.length;t+=3){ const ny=(N[I[t]*3+1]+N[I[t+1]*3+1]+N[I[t+2]*3+1])/3; (ny<-0.6?bot:top).push(I[t],I[t+1],I[t+2]); }
   if(top.length){ const m=mk({...g,idx:Uint32Array.from(top)},paintU); m.userData.upper=true; upper.add(m); }
   if(bot.length){ const uv=new Float32Array(g.uv.length); for(let i=0;i<g.pos.length/3;i++){ uv[i*2]=g.pos[i*3+2]*1.6; uv[i*2+1]=g.pos[i*3]*1.6; }   // カーボンの織り目は平面に貼る
    const m=mk({...g,uv,idx:Uint32Array.from(bot)},this.carbon()); m.userData.upper=true; upper.add(m); } }
  if(G.deck){ const dm=M.array.clone(); dm.side=THREE.FrontSide;   // 上の面だけ (裏から見ると、すぐ下のカーボンとちらつく)
   // 太陽電池を貼っていない所 (ノーズの上面・パネル前端の角) は黒い面に分ける。uv は (鼻先からの距離, 横の位置 + 0.9)
   const g=G.deck, I=g.idx, U=g.uv, cell=[], bare=[], tip=[];
   for(let t=0;t<I.length;t+=3){ const a=I[t],b=I[t+1],c=I[t+2], zN=(U[a*2]+U[b*2]+U[c*2])/3, ax=Math.abs((U[a*2+1]+U[b*2+1]+U[c*2+1])/3-0.9);
    (M.tip&&typeof yataTipOrange==="function"&&yataTipOrange(zN)?tip:M.bare&&typeof yataBare==="function"&&yataBare(zN,ax)?bare:cell).push(a,b,c); }   // 鼻先の上面はオレンジ
   const m=mk({...g,idx:Uint32Array.from(cell)},dm); m.userData.upper=true; m.receiveShadow=true; upper.add(m);
   if(tip.length){ const k=mk({...g,idx:Uint32Array.from(tip)},M.tip); k.userData.upper=true; k.receiveShadow=true; upper.add(k); }
   if(bare.length){ const bm=M.bare.clone(); bm.side=THREE.FrontSide; const k=mk({...g,idx:Uint32Array.from(bare)},bm); k.userData.upper=true; k.receiveShadow=true; upper.add(k); } }
  let canopy=null;
  if(G.canopy){ const g=this.geo(G.canopy,null,yOff,zOff); g.addGroup(0,G.canopy.idx.length,0); canopy=new THREE.Mesh(g,[M.glass]); canopy.castShadow=true; canopy.userData.upper=true; upper.add(canopy); }
  // 影: 細かい形の代わりに軽い形で作る (影を描く手間を減らす)。軽い形は画面に色も奥行きも書かない
  if(G.shadowLower){ for(const o of grp.children.concat(upper.children)) if(o.isMesh) o.castShadow=false;
   const sm=new THREE.MeshBasicMaterial({colorWrite:false,depthWrite:false}), sh=(g,parent)=>{ const m=new THREE.Mesh(this.geo(g,null,yOff,zOff),sm); m.castShadow=true; m.renderOrder=-5; parent.add(m); };
   sh(G.shadowLower,grp); if(G.shadowUpper) sh(G.shadowUpper,upper); }
  if(Y.plate&&G.lower&&head.length){
   // 後端ではデッキが低くなるので、最高点でなく後端の高さを使う。
   const end=head.length/2, pos=G.lower.pos;
   let y=-Infinity;
   for(let i=0;i<pos.length;i+=3) if(pos[i+2]>end-.02) y=Math.max(y,pos[i+1]);
   Y.plate.position.set(0,(Number.isFinite(y)?y:head.rimWide)+yOff-.05,end+.004);
   Y.plate.scale.set(.8,1,1);
   Y.plate.material.side=THREE.FrontSide;
   grp.add(Y.plate);
  }
  // 接地の影 (コードで作った車のものをもらう)
  // 車輪に合わせて車全体を下げる分だけ、影の板をあらかじめ持ち上げる。
  const wheelFit=M.wheels&&M.wheels.length?this.wheelFit(M.wheels):null;
  if(wheelFit) Y.shadow.position.y+=wheelFit[0].dy;
  grp.add(Y.shadow);
  return {group:grp,wheelFit,shadow:Y.shadow,marked:Y.marked,canopy,opening:Y.opening,tilt:pivot,mesh:true,hull:grp.children.filter(o=>o.isMesh&&o.material===paint)}; },
 /* 側面の灯火など (コードの車体の位置に置いてある小さな部品) を、この車体の表面に付け直す */
 snap(body,hull){ const rc=new THREE.Raycaster(); body.updateMatrixWorld(true);
  for(const o of body.children){ if(!o.isMesh||!o.geometry||o.geometry.type!=="BoxGeometry"||Math.abs(o.position.x)<0.25||o.userData.noSnap) continue; const sx=Math.sign(o.position.x);
   rc.set(new THREE.Vector3(sx*2,o.position.y,o.position.z),new THREE.Vector3(-sx,0,0)); const h=rc.intersectObjects(hull,false)[0];
   if(!h){ o.visible=false; continue; }
   // 車体の面に沿わせる (面の向きに灯火の厚みの向きを合わせ、少しだけ外へ)
   const n=h.face.normal.clone().transformDirection(h.object.matrixWorld), inv=new THREE.Matrix4().copy(body.matrixWorld).invert(), nl=n.transformDirection(inv).normalize();
   const p=body.worldToLocal(h.point.clone()).addScaledVector(nl,0.006); o.position.copy(p); o.quaternion.setFromUnitVectors(new THREE.Vector3(sx,0,0),nl); } },
};
