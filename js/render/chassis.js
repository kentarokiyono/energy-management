"use strict";
/* ============ 車内の構造 (和大型モノハル): チームの写真と聞き取りから ============
 ・前: 前輪ごとのカーボンの箱 (内側の壁・前後の壁・上の板)、中央操舵アームとタイロッド (舵角に合わせて動く)、ステアリングシャフト
 ・運転席の左右: 側壁・上板の X 字の肉抜き。板はカーボン面と芯材の断面を分ける。
 ・後部: 縦に立てた細長い板 2 枚を前後に通し、後ろのサス受けの所にロアカウルの断面に沿った仕切り板 1 枚。
   運転席のすぐ後ろ、2 枚の板の間に 20 kg のバッテリー (位置は Tire の重心の計算と同じ値)
 ・ロールバー: 運転席の後ろの黒い覆い (キャノピーと一体になる)
 寸法はおおよそ (写真からの見積もり)。車体の座標: x 右・y 上・z 後ろ、地面 y = 0。
 車体を透かす表示 (T キー) でも透けない (userData.noXray)。運転席からは開口越しに見える */
const ChassisMesh={
 /* 形の値 (車体の諸元の profiles): u (0 先端〜1 後端) の折れ線 */
 lin(P,u,d){ if(!P||!P.length) return d; if(u<=P[0][0]) return P[0][1]; for(let i=1;i<P.length;i++) if(u<=P[i][0]){ const [a,va]=P[i-1], [b,vb]=P[i]; return va+(vb-va)*(u-a)/(b-a||1); } return P[P.length-1][1]; },
 build(V,body,SB,E0,carbon,wheels){
  /* 形の値: 諸元 (実車の非公開のデータ) に profiles が無いとき (実車の外形の STL で車体を作るとき) は、公開用の形 (実車の外形から 2 cm 単位に丸めた値) で寸法を決める。
   車輪・キャノピーの位置は諸元の値 */
  const PB= SB&&SB.profiles? SB : (typeof YATA_PUBLIC_BODY!=="undefined"? YATA_PUBLIC_BODY : null);
  if(typeof THREE==="undefined"||!PB||!PB.profiles) return null;
  if(SB!==PB) SB=Object.assign({},PB,SB,{profiles:PB.profiles,L:PB.L,sectionBottom:PB.sectionBottom,wheels:(SB&&SB.wheels)||PB.wheels,canopy:(SB&&SB.canopy)||PB.canopy});
  const L=SB.L||5.76, HL=L/2, PF=SB.profiles, uOf=z=>clamp((z+HL)/L,0,1);
  const hw=z=>this.lin(PF.hullW,uOf(z),.5), top=z=>this.lin(PF.zHull,uOf(z),.62), bot=z=>this.lin(PF.zBell,uOf(z),.16);
  /* 胴体の断面の半幅 (高さ y の所): yata.js と同じ形 (諸元の sectionBottom があれば台形、無ければ丸い形) */
  const BF=SB.sectionBottom, secX=(z,y)=>{ const t=clamp((y-bot(z))/Math.max(.01,top(z)-bot(z)),0,1); return hw(z)*(BF!=null? BF+(1-BF)*t : Math.pow(Math.sin(t*Math.PI/2),.85)); };
  const g=new THREE.Group(); g.name="chassis";
  const M=(c,o)=>new THREE.MeshStandardMaterial(Object.assign({color:c,roughness:.5,metalness:.1},o||{}));
  const alu=M(0xb9bec4,{metalness:.8,roughness:.3}), blk=M(0x111316,{roughness:.6}), orange=M(0xf28c28,{roughness:.5}), cable=M(0xb3261e,{roughness:.6});
  const add=(m)=>{ m.userData.noXray=true; g.add(m); return m; };
  const box=(w,h,d,m,x,y,z)=>{ const b=add(new THREE.Mesh(new THREE.BoxGeometry(w,h,d),m)); b.position.set(x,y,z); return b; };
  const W=(SB.wheels||[]).map(([x,z,r,w])=>({x,z,r,w:w||.1})), FW=W.filter(w=>w.z<0), RW=W.filter(w=>w.z>=0);
  const O=V.cockOpening||{w:.22,z0:E0[2]-1.1,z1:E0[2]+.45};
  // 切り口に芯材が見えるサンドイッチ板。面と断面を各々まとめて描画する。
  const skins=[],edges=[], uv=[[],[]];
  const panel=(axis,offset,outline,holes=[])=>{
   const sh=new THREE.Shape(outline.map(([x,y])=>new THREE.Vector2(x,y)));
   for(const h of holes){
    const path=new THREE.Path();
    // 頂点から両側へ少し戻り、工具の丸みを付ける。
    h.forEach(([x,y],i)=>{
     const toward=j=>{const [u,v]=h[(i+j+h.length)%h.length];
      const k=Math.min(.22,.018/Math.hypot(u-x,v-y));
      return [x+(u-x)*k,y+(v-y)*k];};
     if(i===0) path.moveTo(...toward(-1)); else path.lineTo(...toward(-1));
     path.quadraticCurveTo(x,y,...toward(1));
    });
    path.closePath(); sh.holes.push(path);
   }
   const geo=new THREE.ExtrudeGeometry(sh,{depth:.012,bevelEnabled:false,curveSegments:3});
   if(axis==="x") geo.rotateY(-Math.PI/2);
   if(axis==="y") geo.rotateX(Math.PI/2);
   geo.translate(axis==="x"?offset+.006:0,axis==="y"?offset:0,axis==="z"?offset-.006:0);
   const a=geo.attributes;
   for(const {start,count,materialIndex:k} of geo.groups){
    const pos=k?edges:skins;
    for(let i=start;i<start+count;i++){
     pos.push(a.position.getX(i),a.position.getY(i),a.position.getZ(i));
     uv[k].push(a.uv.getX(i),a.uv.getY(i));
    }
   }
   geo.dispose();
  };
  const vplate=(x,out,holes)=>panel("x",x,out,holes);
  const rect=(a,b,c,d)=>[[a,c],[b,c],[b,d],[a,d]];
  const cross=(a,b,c,d)=>{
   const x=(a+b)/2,y=(c+d)/2, w=(b-a)*.15,h=(d-c)*.14;
   return [[[a+w,c],[b-w,c],[x,y-h]],[[b,c+h],[b,d-h],[x+w,y]],
    [[a+w,d],[b-w,d],[x,y+h]],[[a,c+h],[a,d-h],[x-w,y]]];
  };
  // ---- 前: 足回りボックス (足を入れる箱。前の足回りの取り付け、中にブレーキペダル)。前が低く後ろが 1 段高い (中は前の端まで抜けて足を伸ばす)。
  //  アッパーアームは箱の天板の上。ロアアームは床に固定し、側壁下の切り欠きを通す。
  const SP=typeof Susp!=="undefined"? Susp.params() : null, fg=SP&&SP.wh.find(q=>q.geo.kind==="wishbone");
  let fbx=.24, liY=.16, uiY=.32, yHi=.3, pedal=null, fbox=null;
  if(FW.length===2){ if(fg){ liY=fg.geo.li.z; uiY=fg.geo.ui.z; } fbx=Math.max(.16,Math.abs(FW[0].x)-.18);
   const frontWheel=wheels?.find(w=>w.front), dy=frontWheel?.dy||0;
   liY+=dy; uiY+=dy;
   const zw=frontWheel?.g.position.z??FW[0].z, zf=zw-.42, zm=zw+.15, zr=Math.max(zm+.085,Math.min(zw+.36,V.yokePivot? V.yokePivot.position.z-.12 : 9)),   // 後ろの段はハンドルの手前まで (運転席が前寄りの車でハンドルが天板の下に埋まらない)
    yb=Math.max(bot(zf),bot(zw),bot(zr))+.014, deck=uiY-.02;
   yHi=top(zw)-.055;
   // タイロッドを横から通すため、上辺は天板を含めて開放する。
   // 直進位置から操舵時に少し後退する分と、伸び側の上下動を見込む。
   const axisZ=zw-YataSteering.lead, tieY=(fg?.geo.up.z??.47)+dy+.023;
   const notch={front:axisZ-.027,rear:axisZ+.05,bottom:tieY-.023-Math.max(.055,SP?.travel||.06)};
   const yLo=Math.min(yHi-.012,Math.max(deck+.075,tieY+.036));
   // アーム取付板の接地面は内側支点の 20 mm 下。外へ下がる脚に合わせて天板の左右を一段下げる。
   const yCut=Math.max(yb+.033,liY+.065), shoulder=deck-.036;
   const land=clamp(Math.abs(FW[0].x)+(fg?.geo.ui.y??-.36)+.032,.074,fbx-.036);
   const leading=notch.rear+.022;
   for(const sg of [-1,1]){
    const ol=[[zf,yb],[zw-.123,yb],[zw-.123,yCut],[zw+.114,yCut],[zw+.114,yb],[zr,yb],
     [zr,yHi],[zm,yHi],[zm,shoulder],[leading,shoulder],[leading,yLo],[notch.rear,yLo],[notch.rear,notch.bottom+.006],
     [notch.rear-.006,notch.bottom],[notch.front+.006,notch.bottom],[notch.front,notch.bottom+.006],[notch.front,yLo],[zf,yLo]];
    const hl=[],a=zf+.037,b=notch.front-.027,c=yb+.038,d=yLo-.041;
    if(d-c>.10) hl.push([[a,c],[b-.04,c],[a,d-.04]],[[b,d],[a+.036,d],[b,c+.043]]);
    if(shoulder-yCut>.101) hl.push(rect(zw-.087,zw+.096,yCut+.042,shoulder-.029));
    const e=zm+.025,f=zr-.028;
    if(f-e>.09){
     hl.push([[e,c+.095],[e,d],[f-.012,d]],[[f,c+.066],[f,d-.055],[e,c+.066]]);
     hl.push(rect(e,f,c-.008,c+.04));
    }
    vplate(sg*fbx,ol,hl);
   }
   // 前後に分割した蓋と、後ろ側のコの字の切り欠き。中央は操舵軸の通り道。
   const lid=(a,b,h,slot)=>{
    const w=fbx+.004, out=rect(-w,w,a,b);
    if(slot) out.splice(3,0,[.094,b],[.094,b-slot],[.072,b-slot-.018],[-.072,b-slot-.018],[-.094,b-slot],[-.094,b]);
    panel("y",h,out);
   };
   lid(zf,notch.front,yLo,0); lid(notch.rear,leading,yLo,0);
   lid(zm,zr,yHi,(zr-zm)*.47);
   panel("z",zf,rect(-fbx,fbx,yb,yLo),[rect(-fbx+.051,fbx-.051,yb+.057,yLo-.055)]);
   const floorY=Math.max(bot(zw-.18)+.014,bot(zw+.18)+.014,liY-.02);
   for(const sg of [-1,1]){
    const x=sg*fbx;
    // 天板は上から露出。中央の溝をシャフトが通り、両端の凹部はダンパー上端を逃がす。
    const step=sg*land, edge=sg*(fbx-.006), inner=sg*.023;
    panel("y",deck,rect(inner,step,leading,zm));
    vplate(step,rect(leading,zm,shoulder,deck));
    const inset=sg*Math.max(land+.003,fbx-.054);
    panel("y",shoulder,[[step,leading],[edge,leading],[edge,zw-.033],[inset,zw-.033],
     [inset,zw+.033],[edge,zw+.033],[edge,zm],[step,zm]]);
    // ダンパーの上端金具を段の低い部分から支える。
    if(fg){
     const pad=sg*(Math.abs(FW[0].x)+fg.geo.shock.y-.038);
     vplate(pad,rect(zw-.017,zw+.017,shoulder,deck));
    }
    panel("z",leading-.006,rect(inner,x,shoulder,yLo-.012));
    panel("z",zm+.006,rect(inner,x,shoulder,yHi-.012));
    // ロアアームの下をくぐるように床を一段下げる。
    panel("y",floorY,rect(sg*.009,x,zw-.18,zw+.18));
   }
   panel("y",yb,rect(-fbx,fbx,zf,zw-.18));
   panel("y",yb,rect(-fbx,fbx,zw+.18,zr));
   if(yb>floorY+.01) for(const z of [zw-.18,zw+.18]) panel("z",z,rect(-fbx,fbx,floorY,yb));
   // ブレーキペダル (床から立つ腕と踏む板) とマスターシリンダー (前へ)
   pedal=new THREE.Group(); pedal.position.set(0,yb+.02,zf+.16); add(pedal);
   const arm=new THREE.Mesh(new THREE.BoxGeometry(.025,.16,.02),alu); arm.position.set(0,.08,0); pedal.add(arm); arm.userData.noXray=true;
   const pad=new THREE.Mesh(new THREE.BoxGeometry(.08,.05,.012),blk); pad.position.set(0,.155,.008); pedal.add(pad); pad.userData.noXray=true;
   box(.057,.072,.028,blk,0,yb+.09,zf+.03); box(.024,.069,.022,alu,0,yb+.034,zf+.03);
   const mc=add(new THREE.Mesh(new THREE.CylinderGeometry(.014,.014,.12,10),alu)); mc.rotation.x=Math.PI/2; mc.position.set(0,yb+.09,zf+.08);
   fbox={fbx,yTop:deck,z:zw,notch,counts:[skins.length/3,edges.length/3]}; }
  // ---- 操舵アーム・タイロッド・シャフト。透過時は同じ取付位置で金具も描く ----
  let steer=null;
  if(FW.length===2){
   const rod=r=>{ const gg=new THREE.CylinderGeometry(r,r,1,10); gg.translate(0,.5,0); return add(new THREE.Mesh(gg,alu)); };
   const socket=V.yokePivot?.position.clone();
   if(socket) socket.z-=.04;  // cockpit.js のクイックリリース中心
   steer={socket,link:new YataSteering(),arm:rod(.012),col:rod(.011),
    ties:FW.map(()=>({m:rod(.007),upper:new THREE.Vector3(),end:new THREE.Vector3()}))};
   // 最初の姿勢更新前の展示車でも未配置の棒を出さない。
   for(const m of [steer.arm,steer.col,...steer.ties.map(t=>t.m)]) m.scale.y=0;
  }
  // ---- 運転席の左右 (左右対称): 箱 (内側の壁・前の壁) と、ドライバーの横だけ X 字の穴の天板 ----
  const zMid=O.z1+.02, yP=Math.min(top(O.z0),top(zMid))-.012;
  // 側板を足元の箱の後端へつなぎ、上板の前縁は前輪を避ける。
  const sz0=FW.length===2? fbox.z+FW[0].r+.07 : O.z0, sz1=zMid-.2;
  const xi=Math.max(fbx,O.w+.018), ySide=bot((sz0+sz1)/2)+.024;
  for(const sg of [-1,1]){
   const xs=z=>sg*(hw(z)-.029), x=sg*xi, out=[[x,sz0]];
   for(let i=0;i<=10;i++){ const z=sz0+(sz1-sz0)*i/10; out.push([xs(z),z]); }
   out.push([x,sz1]);
   const limit=Math.min(hw(sz0),hw(sz1))-.068;
   if(limit-xi>.11&&sz1-sz0>.24){
    panel("y",yP,out,cross(x+sg*.034,sg*limit,sz0+.058,sz1-.058));
    vplate(x,rect(sz0,sz1,ySide,yP-.012),cross(sz0+.049,sz1-.049,ySide+.053,yP-.061));
    // 前後の端板と外周の折り返し。
    for(const z of [sz0,sz1]){
     const edge=sg*(secX(z,ySide)-.03);
     panel("z",z,[[x,ySide],[edge,ySide],[xs(z),yP-.012],[x,yP-.012]]);
    }
    const lip=out.slice(1,-1).map(([u,z])=>[u-sg*.009,z]).reverse();
    panel("y",yP-.012,[...out.slice(1,-1),...lip]);
   }
  }
  // 後部の縦板: バッテリーの両脇からサス受けまで。前端は頭の後ろで高く、後ろへ低くなる。
  // 頭の後ろの隔壁は必ず目より 20 cm 以上後ろ (諸元の目が後ろ寄り・バッテリーが前寄りでも、運転者とハンドルの間に入らない)
  const bat=Object.assign({},Tire.battery()), bw=.40, bh=.22, bd=.30, bx=.012;
  const zr0=wheels?.find(w=>!w.front)?.g.position.z??RW[0]?.z??1.34;
  const zs=zr0-(SP? Susp.val("swingL") : .33)-.026;
  const pz1=zs-.012, pz0=Math.min(Math.max(Math.min(bat.z-bd/2-.02,sz1),E0[2]+.2),pz1-.2);
  bat.z=Math.max(bat.z,pz0+bd/2+.02);
  const ry0=Math.max(bot(pz0),bot(pz1))+.025;
  const rail=z=>Math.min(top(z)-.022,.482+.112*Math.pow((pz1-z)/(pz1-pz0),2));
  for(const sg of [-1,1]){
   const x=sg*(bw/2+bx/2+.005), out=[[pz0,ry0],[pz1,ry0]];
   for(let i=10;i>=0;i--){ const z=pz0+(pz1-pz0)*i/10; out.push([z,rail(z)]); }
   const holes=[], a=Math.max(pz0,bat.z+bd/2)+.036, b=pz1-.047;
   const n=Math.max(1,Math.round((b-a)/.41));
   if(b-a>.17&&rail(b)-ry0>.14) for(let i=0;i<n;i++){
    const l=a+(b-a)*i/n+.014, r=a+(b-a)*(i+1)/n-.014, f=ry0+.039, h=rail(r)-.038;
    if(i%2===0) holes.push([[l,f],[r-.06,f],[l,h-.041]],[[l+.06,h],[r,h],[r,f+.041]]);
    else holes.push([[l,h],[r-.06,h],[l,f+.041]],[[l+.06,f],[r,f],[r,h-.041]]);
   }
   vplate(x,out,holes);
  }
  const back=rail(pz0), crown=top(pz0)-.004;
  panel("z",pz0,[[-xi,ry0],[xi,ry0],[xi,back],[.145,back],[.12,crown],[-.12,crown],[-.145,back],[-xi,back]]);
  panel("y",crown,rect(-.118,.118,pz0,E0[2]+.21));
  const yb=bot(zs)+.006, yt=top(zs)-.012, R=[], Lf=[];
  for(let i=0;i<=8;i++){ const y=yb+(yt-yb)*i/8, x=secX(zs,y)-.02; R.push([x,y]); Lf.unshift([-x,y]); }
  const rearHalf=secX(zs,bot(zs)+.03)-.03;
  const bulkStart=[skins.length/3,edges.length/3];
  panel("z",zs-.006,[...R,...Lf]);
  // 同じ板材を 2 回の描画に集約。実車メッシュでの外形へのフィットにも対応。
  for(const [i,pos] of [skins,edges].entries()){
   const geo=new THREE.BufferGeometry();
   geo.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
   geo.setAttribute("uv",new THREE.Float32BufferAttribute(uv[i],2)); geo.computeVertexNormals();
   const m=add(new THREE.Mesh(geo,i?M(new THREE.Color(0xb18d67).convertSRGBToLinear(),{roughness:.75}):carbon));
   m.name=i?"frame-core":"frame-carbon";
   m.userData.bulkStart=bulkStart[i];
  }
  // ---- バッテリー (20 kg): 運転席のすぐ後ろ、2 枚の板の間 ----
  { const yb=bot(bat.z)+.03, b=box(bw,bh,bd,blk,0,yb+bh/2,bat.z); b.name="battery";
   box(bw+.004,.02,bd+.004,orange,0,yb+bh-.02,bat.z);   // 上の縁の色帯
   for(const sx of [-.1,.1]){ const c=add(new THREE.Mesh(new THREE.CylinderGeometry(.01,.01,.22,8),sx<0? cable : blk)); c.position.set(sx,yb+bh+.02,bat.z-.04); c.rotation.x=Math.PI/2.4; } }
  // ---- ロールバー (運転席の後ろの黒い覆い。車体側に付き、アッパーカウル側のキャノピーとつなぎ目なく続く) ----
  { const cz1= SB.canopy? SB.canopy.x+SB.canopy.len*.52-HL : E0[2]+.6;   // キャノピーの後端 (この中に収める)
   const z0=E0[2]+.14, z1=Math.max(z0+.2,cz1-.2), yb=top(z0)-.01, yt=Math.min(E0[1]+.03,(SB.canopy&&SB.canopy.top||1.08)-.17), w=Math.min(.3,(SB.canopy&&SB.canopy.w||.36)*.5);   // キャノピーの幅・高さの内側
   // 写真の頭部後方の曲面。前から見た上辺は丸く、後方に向けて低くする。
   const sh=new THREE.Shape(), r=w/2;
   sh.moveTo(-r,yb); sh.lineTo(r,yb); sh.lineTo(r,yt-r);
   sh.absarc(0,yt-r,r,0,Math.PI,false); sh.closePath();
   const geo=new THREE.ExtrudeGeometry(sh,{depth:z1-z0,bevelEnabled:true,bevelThickness:.006,bevelSize:.006,bevelSegments:2});
   const pos=geo.attributes.position;
   for(let i=0;i<pos.count;i++){
    const t=clamp(pos.getZ(i)/(z1-z0),0,1);
    pos.setY(i,yb+(pos.getY(i)-yb)*(1-.31*t*t));
   }
   geo.translate(0,0,z0); geo.computeVertexNormals();
   const m=add(new THREE.Mesh(geo,M(0x0b0c0e,{roughness:.35,metalness:.2}))); m.name="rollbar"; }
  body.add(g); return {g,steer,pedal,fbox,rearHalf,bulkZ:zs,top};
 },
 /* ロールバーをキャノピーと車体の中に収める: 頂点ごとに真上からキャノピーの面を探し、その面 (無ければ車体の上面 top) から m 下へ押し下げる。
  車体の形 (公開用・実車) によらず、実際のキャノピーの形に合わせる。直した頂点の数を返す */
 fitRollbar(C,canopy,top,m=.015){
  const rb=C&&C.g&&C.g.getObjectByName("rollbar"); if(!rb||!rb.geometry||!top) return 0;
  let root=rb; while(root.parent) root=root.parent; root.updateMatrixWorld(true); rb.updateMatrix();
  const rc=new THREE.Raycaster(), down=new THREE.Vector3(0,-1,0), o=new THREE.Vector3(), p=new THREE.Vector3(), w=new THREE.Vector3(), h=new THREE.Vector3();
  const inv=new THREE.Matrix4().copy(rb.matrix).invert(), ps=rb.geometry.attributes.position; let n=0;
  for(let i=0;i<ps.count;i++){
   p.fromBufferAttribute(ps,i).applyMatrix4(rb.matrix);   // 骨組みの座標 (車体の座標と同じ: x 右・y 上・z 後ろ)
   w.fromBufferAttribute(ps,i).applyMatrix4(rb.matrixWorld);
   let lim=top(p.z)-m;
   if(canopy){ rc.set(o.set(w.x,w.y+5,w.z),down); const hit=rc.intersectObject(canopy,true)[0];
    if(hit){ h.copy(hit.point); C.g.worldToLocal(h); lim=Math.max(lim,h.y-m); } }
   if(p.y>lim){ p.y=lim; p.applyMatrix4(inv); ps.setXYZ(i,p.x,p.y,p.z); n++; } }
  if(n){ ps.needsUpdate=true; rb.geometry.computeVertexNormals(); rb.geometry.computeBoundingSphere(); }
  return n; },
 /* 胴体の内側 (面から m) に収まらない三角形だけを、辺が 5 cm 以下になるまで長い辺で 2 つに分ける (胴体の曲面に沿って寄せられるように)。
  cut: 描く範囲の区切り (頂点の番号)。分けた後の番号を返す。分けなかったときは null */
 split(geo,S,m,cut){ const P=geo.attributes.position.array, U=geo.attributes.uv.array, op=[], ou=[], to=cut.map(()=>0); let any=false;
  const out=(x,y,z)=>y<S.bot(z)+m||y>S.top(z)-m||Math.abs(x)>S.secX(z,y)-m, len=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
  const mid=(a,b)=>a.map((q,k)=>(q+b[k])/2), over=(a,b,l)=>{ const k=Math.max(1,Math.ceil(l/.01)); for(let i=0;i<=k;i++){ const u=i/k; if(out(a[0]+(b[0]-a[0])*u,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u)) return true; } return false; };
  const put=(a,b,c)=>{ const l=[len(a,b),len(b,c),len(c,a)], M=Math.max(...l);
   if(M>.05&&(over(a,b,l[0])||over(b,c,l[1])||over(c,a,l[2]))){ any=true;
    if(M===l[0]){ const q=mid(a,b); put(a,q,c); put(q,b,c); } else if(M===l[1]){ const q=mid(b,c); put(a,b,q); put(a,q,c); } else { const q=mid(c,a); put(a,b,q); put(q,b,c); }
    return; }
   for(const q of [a,b,c]){ op.push(q[0],q[1],q[2]); ou.push(q[3],q[4]); } };
  const at=i=>[P[i*3],P[i*3+1],P[i*3+2],U[i*2],U[i*2+1]], n=P.length/3;
  for(let i=0;i<n;i+=3){ cut.forEach((c,k)=>{ if(c===i) to[k]=op.length/3; }); put(at(i),at(i+1),at(i+2)); }
  cut.forEach((c,k)=>{ if(c>=n) to[k]=op.length/3; });
  if(!any) return null;
  geo.setAttribute("position",new THREE.Float32BufferAttribute(op,3)); geo.setAttribute("uv",new THREE.Float32BufferAttribute(ou,2)); geo.computeVertexNormals(); geo.computeBoundingSphere();
  return to; },
 /* 実車の外形で車体を作ったとき: 骨組みの頂点のうち胴体の外に出るものを、胴体の内側 (面から m) へ寄せる。
  動く部品 (ステアリング・ペダル) とロールバー (キャノピーの中) は除く。直した部品の数を返す */
 fit(C,S,m=.012){ if(!C||!C.g||!S) return 0; let n=0; const v=new THREE.Vector3(), inv=new THREE.Matrix4();
  for(const [i,name] of ["frame-carbon","frame-core"].entries()){ const o=C.g.getObjectByName(name); if(!o) continue;
   o.material=o.material.clone(); Object.assign(o.material,{polygonOffset:true,polygonOffsetFactor:1,polygonOffsetUnits:0});   // 真横から見た板は奥行きの誤差が大きく、外板の手前に 1 画素の線で出る。傾きに応じて奥へずらす
   // 板: 角の間の辺もはみ出さないよう、外に出る三角形を先に分ける
   const cut=[o.userData.bulkStart,C.fbox?C.fbox.counts[i]:0], to=this.split(o.geometry,S,m,cut); if(!to) continue;
   o.userData.bulkStart=to[0]; if(C.fbox) C.fbox.counts[i]=to[1]; }
  const skip=new Set(); if(C.steer){ skip.add(C.steer.arm); skip.add(C.steer.col); for(const t of C.steer.ties) skip.add(t.m); }
  if(C.pedal) C.pedal.traverse(o=>skip.add(o));
  for(const o of C.g.children){ if(!o.isMesh||skip.has(o)||o.name==="rollbar"||!o.geometry||!o.geometry.attributes.position) continue;
   o.updateMatrix(); inv.copy(o.matrix).invert(); const ps=o.geometry.attributes.position; let ch=false;
   for(let i=0;i<ps.count;i++){ v.fromBufferAttribute(ps,i).applyMatrix4(o.matrix);
    const lo=S.bot(v.z)+m, hi=S.top(v.z)-m; let y=hi>lo? clamp(v.y,lo,hi) : v.y; const xm=Math.max(0,S.secX(v.z,y)-m), x=Math.abs(v.x)>xm? Math.sign(v.x)*xm : v.x;
    if(x!==v.x||y!==v.y){ v.x=x; v.y=y; v.applyMatrix4(inv); ps.setXYZ(i,v.x,v.y,v.z); ch=true; } }
   if(ch){ ps.needsUpdate=true; o.geometry.computeVertexNormals(); o.geometry.computeBoundingSphere(); n++; } }
  if(C.bulkZ!=null){ const zs=C.bulkZ; C.rearHalf=Math.min(C.rearHalf,S.secX(zs,S.bot(zs)+.03)-.03); }   // 後ろのアームを付けられる半幅も胴体の中に
  return n; },
 _v:null, _up:null,
 link(o,a,b){ const v=this._v||(this._v=new THREE.Vector3()), up=this._up||(this._up=new THREE.Vector3(0,1,0)); v.subVectors(b,a); const L=v.length()||1e-4;
  o.position.copy(a); o.quaternion.setFromUnitVectors(up,v.multiplyScalar(1/L)); o.scale.set(1,L,1); },
 /* サスペンションの姿勢が決まった後に中央アームとタイロッドを接続する。 */
 sync(car){ const C=car&&car.userData.chassis, S=C&&C.steer, W=car&&car.userData.wheels;
  if(C&&C.pedal){ const es=typeof Engine!=="undefined"&&Engine.st; C.pedal.rotation.x=-0.35*clamp(es? es.brakePhys||0 : 0,0,1); }
  if(!S||!W||!S.arm.visible) return;
  const p=Susp._p||Susp.params(), link=S.link;
  if(!link.solve(W,p,S.socket)) return;
  this.link(S.arm,link.pivot,link.tip);
  this.link(S.col,link.pivot,link.column);
  let j=0;
  for(let i=0;i<W.length;i++){
   const w=W[i], g=p.wh[i]?.geo, s=w.frontPose;
   if(!w.front||g?.kind!=="wishbone"||!s) continue;
   const t=S.ties[j++];
   t.upper.set(w.x0+Math.sign(w.x0)*s.U1.y,s.U1.z+(w.dy||0),w.z0+Math.tan(g.caster)*(s.U1.z-s.wc.z));
   link.outer(t.end,t.upper,w,s,g);
   this.link(t.m,link.tip,t.end);
  }
 },
};
