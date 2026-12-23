"use strict";
/* 車両設定の前輪・内部フレーム・後輪ビュー。実走のオブジェクトや舵角を変更しない。
   開いた時だけ描画環境を作り、操作・サイズ変更のときだけ描画する。 */
const FrontView={
 open(rear=false){
  if(this.dialog?.open) return;
  const d=this.dialog=document.createElement("dialog");
  d.className="front-view";
  const t=Susp.params().travel*1000;
  const title=rear?"内部フレームと後輪":"前輪の動き";
  const views=rear?["後輪・斜め上","後輪・アーム側","後輪・モーター側","後輪・真上","フレーム全体","運転席と前部","後部の縦板","車体・真上（左が前方）","フレーム単体"]:["斜め上","正面","真上（画面上が前方）","右前輪の内側","ボックスとタイロッド","アッパーアーム・真上"];
  d.innerHTML=`<div class="hd"><strong>YATA 61　${title}</strong><button class="btn ana-sm" type="button" onclick="this.closest('dialog').close()">閉じる</button></div>
   <div class="dim">${rear?"実車写真とCAD画像から形状を推定。視点を変えるとフレーム全体も確認できます。":`左右のアームと操舵を確認できます。寸法は${Susp.frontCAD()?"CAD画像からの推定":"従来モデル"}が基準です。`}</div>
   <canvas aria-label="${title}の3D表示"></canvas>
   <div class="fv-controls"><select aria-label="視点">${views.map(v=>`<option>${v}</option>`).join("")}</select>
   <label><input type="checkbox" checked> タイヤを表示</label><button type="button" class="btn ana-sm">${rear?"静止に戻す":"直進・静止に戻す"}</button></div>
   ${rear?"":`<label>操舵角　<output></output><input type="range" min="-28" max="28" value="0"></label>`}
   <label>${rear?"後輪":"前輪"}のストローク　<output></output><input type="range" min="${-t}" max="${t}" value="0"></label>
   <div class="fv-metrics"></div><div class="dim">＋で縮み、−で伸びます。${rear?"":"キャリパーは各輪に2個。"}表示の操作は走行設定に影響しません。</div>`;
  document.body.appendChild(d);
  d.onclose=()=>{this.release(); d.remove();};
  d.showModal();
  try{ this.init(d,rear); }catch(e){
   console.warn(title,e);
   d.innerHTML='<p>3D表示を開けませんでした。</p><button type="button" class="btn" onclick="this.closest(\'dialog\').close()">閉じる</button>';
  }
 },
 release(){
  this.resize?.disconnect();
  if(this.r){this.r.dispose(); this.r.forceContextLoss(); this.r=null;}
  this.resize=null; this.dialog=null;
 },
 init(d,rear){
  const canvas=d.querySelector("canvas");
  const r=this.r=new THREE.WebGLRenderer({canvas,antialias:true,alpha:false});
  r.outputEncoding=THREE.sRGBEncoding;
  r.toneMapping=THREE.ACESFilmicToneMapping; r.toneMappingExposure=.82;
  r.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  const sc=new THREE.Scene(), camera=new THREE.OrthographicCamera(-1,1,1,-1,.01,10);
  sc.background=new THREE.Color(0x222e39);
  sc.add(new THREE.HemisphereLight(0xf3f9ff,0x969da7,1.05));
  for(const [x,y,z,color,k] of [[-2,4,-3,0xfff6e7,1.9],[2,3,1,0xe1efff,1.45],[1,.3,-3,0xe3f0ff,.62]]){
   const light=new THREE.DirectionalLight(color,k); light.position.set(x,y,z); sc.add(light);
  }
  if(rear) return this.rear(d,r,sc,camera);
  const p=Susp.params(), tp=Tire.params(), front=new YataFront(), align=Tire.align();
  sc.add(front.root);
  const wheels=p.wh.map((sw,i)=>{
   const g=new THREE.Group(), x0=tp.wh[i].x0;
   if(sw.front){
    const mesh=View.mkWheel(sw.R,.1,Math.sign(x0));
    // 表示用の照明に合わせる。ホイールの共有材質は書き換えない。
    const tire=mesh.children[0];
    tire.material=tire.material.clone(); tire.material.color.setScalar(.32);
    g.add(mesh); sc.add(g);
   }
   return {g,x0,z0:0,front:sw.front};
  });
  const fw=p.wh.find(w=>w.front);
  // 半透明の基準面。前輪だけの表示でも上下アームの固定側が分かるようにする。
  const layer=new THREE.MeshStandardMaterial({color:0x88a9aa,transparent:true,opacity:.22,depthWrite:false});
  const layers=[]; let box=null;
  for(const h of [fw.geo.li.z,fw.geo.ui.z]){
   const plate=new THREE.Mesh(new THREE.BoxGeometry(.45,.008,.41),layer);
   plate.position.y=h-.021; sc.add(plate); layers.push(plate);
  }
  const select=d.querySelector('select'), tire=d.querySelector('[type=checkbox]');
  const [steer,travel]=d.querySelectorAll('[type=range]'), [so,to]=d.querySelectorAll('output');
  const draw=()=>{
   if(!d.open||!canvas.clientWidth) return;
   const cw=canvas.clientWidth,ch=canvas.clientHeight;
   if(canvas.width!==Math.floor(cw*r.getPixelRatio())||canvas.height!==Math.floor(ch*r.getPixelRatio())) r.setSize(cw,ch,false);
   const mode=select.selectedIndex;
   if(mode>=4&&!box){
    // 同じ車体の前輪ボックス部分だけを表示する。走行中の車は触らない。
    const {chassis:C,wheels:W}=View.buildCarModelCopy().group.userData;
    box=new THREE.Group(); sc.add(box);
    for(const [i,name] of ["frame-carbon","frame-core"].entries()){
     const m=C.g.getObjectByName(name);
     m.geometry.setDrawRange(0,C.fbox.counts[i]); box.add(m);
    }
    box.position.z=-C.fbox.z; box.position.y=-(W.find(w=>w.front).dy||0);
    box.socket=C.steer.socket.clone(); box.socket.add(box.position);
   }
   if(box) box.visible=mode>=4;
   for(const layer of layers) layer.visible=mode<4;
   const [x,y,z,span]=[[1.48,1.45,2,.89],[0,.28,-2,.66],[0,2,.0001,.66],[-.27,.43,-.20,.65],[1.05,1.82,-.76,1.01],[0,2,-.03,.83]][mode];
   const half=Math.max(span,(mode===3 ? .6 : 1.1)*ch/cw)/2;
   camera.left=-half*cw/ch; camera.right=-camera.left; camera.top=half; camera.bottom=-half;
   camera.up.set(0,mode===5?0:1,mode===5?-1:0);
   camera.position.set(x,y,z); camera.lookAt(mode===3 ? .35 : 0,mode>=4 ? .34 : .27,mode>=4 ? -.03 : 0);
   camera.near=.01;
   camera.updateProjectionMatrix();
   const a=+steer.value, c=+travel.value/1000, stroke=[];
   so.value=a+"°"; to.value=(c>0?"+":"")+travel.value+" mm";
   for(let i=0;i<wheels.length;i++){
    const w=wheels[i]; if(!w.front) continue;
    const sw=p.wh[i],sg=Math.sign(w.x0), yaw=-Tire.steerOf(tp,tp.wh[i],a*Math.PI/180,align);
    const s=Susp.geoAt(sw,c), pose=Susp.frontPose(sw,s,sg,yaw,p.cam0);
    w.g.rotation.set(0,yaw,pose.roll,"YZX");
    w.g.position.set(w.x0+pose.x,sw.R+c,pose.z); w.g.visible=tire.checked&&(mode!==3||w.x0>0);
    stroke[i]=c;
   }
   front.update(wheels,p,stroke,mode===3,mode>=4?box.socket:null);
   const geo=fw.geo,s=Susp.geoAt(fw,c), delta=Susp.frontShock(geo,geo.lo).length-Susp.frontShock(geo,s.L1).length;
   d.querySelector('.fv-metrics').textContent="ダンパーの縮み "+(delta*1000).toFixed(1)+" mm　／　直進時のキャンバー "+((s.camber+p.cam0)*180/Math.PI).toFixed(2)+"°";
   r.render(sc,camera);
  };
  d.oninput=draw; select.onchange=draw;
  d.querySelector('.fv-controls button').onclick=()=>{steer.value=travel.value="0";draw();};
  this.resize=new ResizeObserver(draw); this.resize.observe(canvas); draw();
 },
 rear(d,r,sc,camera){
  // 走行中の車は使わず、同じモデルからフレームと足回りだけを切り出す。
  const car=View.buildCarModelCopy().group, {chassis:C,susp:U,wheels:W}=car.userData;
  const index=W.findIndex(w=>!w.front), wheel=W[index], p=Susp.params(), sw=p.wh[index];
  const select=d.querySelector("select"), tire=d.querySelector("[type=checkbox]");
  const travel=d.querySelector("[type=range]"), out=d.querySelector("output"), canvas=r.domElement;
  sc.add(C.g,U.g);
  for(const w of W){
   w.x0=w.g.position.x; w.z0=w.g.position.z;
   const mesh=w.g.children[0].children[0];
   mesh.material=mesh.material.clone(); mesh.material.color.setScalar(.32);
   sc.add(w.g);
  }
  const z=wheel.z0, side=sw.geo.side, y=sw.R+(wheel.dy||0);
  // カメラの方向、注視点、画面に収める高さと幅。
  const views=[
   [side*2,1.3,1.14,.05*side,y+.042,z-.085,.86,1.03],
   [side*2,0,0,0,y+.021,z-.09,.72,.86],
   [-side*2,.7,1.1,0,y+.042,z-.09,.80,.94],
   [0,2,0,.1*side,y,z-.09,.86,.52],
   [3,2.2,-2.2,0,.33,-.1,1.96,3.48],
   [2,1.88,-1.68,0,.44,-.94,1.48,2.38],
   [2.5,1.28,1.5,0,.33,.55,1.34,2.22],
   [0,2,0,0,.3,-.08,1.28,3.63],
   [3,2.32,-2.65,0,.39,-.37,1.93,3.11]
  ];
  const stroke=W.map(()=>0);
  const pose=c=>{
   const s=Susp.geoAt(sw,c);
   wheel.rearPose=s; wheel.g.position.set(wheel.x0,y+c,z-s.wc.y);
   stroke[index]=c; SuspMesh.update(car,stroke,true);
   return U.rear.top.distanceTo(U.rear.bottom);
  };
  const rest=pose(0);
  const panels=C.g.children.filter(m=>m.name.startsWith("frame-"));
  const hidden=new Set([C.steer.arm,C.steer.col,...C.steer.ties.map(t=>t.m)]);
  const accessories=C.g.children.filter(m=>!panels.includes(m)&&!hidden.has(m));
  for(const m of hidden) m.visible=false;
  const light=sc.children.find(m=>m.isDirectionalLight);
  light.position.set(1.8,3,-1.8); light.intensity=1.36;
  sc.children.find(m=>m.isHemisphereLight).intensity=.9;
  const rim=new THREE.DirectionalLight(0xf5f3ea,1.28);
  rim.position.set(-side*3,.6,1.8); sc.add(rim);
  light.castShadow=r.shadowMap.enabled=true;
  light.shadow.mapSize.set(1024,1024);
  Object.assign(light.shadow.camera,{left:-2,right:2,top:2,bottom:-2,near:.01,far:8});
  light.shadow.camera.updateProjectionMatrix();
  light.shadow.bias=-.0004; light.shadow.normalBias=.002;
  r.shadowMap.type=THREE.PCFSoftShadowMap;
  sc.traverse(m=>{if(m.isMesh) m.castShadow=m.receiveShadow=true;});
  const draw=()=>{
   if(!d.open||!canvas.clientWidth) return;
   const i=select.selectedIndex,cw=canvas.clientWidth,ch=canvas.clientHeight;
   if(canvas.width!==Math.floor(cw*r.getPixelRatio())||canvas.height!==Math.floor(ch*r.getPixelRatio())) r.setSize(cw,ch,false);
   const [dx,dy,dz,x,h,cz,height,width]=views[i], half=Math.max(height,width*ch/cw)/2;
   camera.left=-half*cw/ch; camera.right=-camera.left; camera.top=half; camera.bottom=-half;
   if(i===7) camera.up.set(1,0,0);
   else if(i===3) camera.up.set(0,0,-1);
   else camera.up.set(0,1,0);
   camera.position.set(x+dx,h+dy,cz+dz); camera.lookAt(x,h,cz); camera.updateProjectionMatrix();
   const c=+travel.value/1000, length=pose(c), bare=i===8;
   rim.intensity=i<4?1.28:.13;   // 水平なカーボン板を映すときは反射による白飛びを抑える。
   U.front.root.visible=i>=4;
   // 後輪拡大時もブラケットを受ける仕切り板を残す。
   for(const m of panels){
    const start=i<4?m.userData.bulkStart:0;
    m.geometry.setDrawRange(start,m.geometry.attributes.position.count-start);
   }
   U.g.visible=!bare;
   for(const w of W){
    w.g.visible=!bare&&(!w.front||i>=4);
    w.g.children[0].visible=tire.checked;
   }
   for(const m of accessories) m.visible=i>=4&&(!bare||m.name==="rollbar");
   tire.disabled=travel.disabled=bare;
   d.querySelector(".fv-controls button").disabled=bare;
   out.value=(c>0?"+":"")+travel.value+" mm";
   d.querySelector(".fv-metrics").textContent="後輪のダンパー変位 "+((rest-length)*1000).toFixed(1)+" mm　／　アームは車体"+(side>0?"右":"左")+"側";
   r.render(sc,camera);
  };
  d.oninput=draw; select.onchange=draw;
  d.querySelector(".fv-controls button").onclick=()=>{travel.value="0";draw();};
  this.resize=new ResizeObserver(draw); this.resize.observe(canvas); draw();
 }
};
