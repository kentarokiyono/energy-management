"use strict";
/* 車両設定の前輪ビュー。実走のオブジェクトや舵角を変更しない。
   開いた時だけ描画環境を作り、操作・サイズ変更のときだけ描画する。 */
const FrontView={
 open(){
  if(this.dialog?.open) return;
  const d=this.dialog=document.createElement("dialog");
  d.className="front-view";
  const t=Susp.params().travel*1000;
  d.innerHTML=`<div class="hd"><strong>YATA 61　前輪の動き</strong><button class="btn ana-sm" type="button" onclick="this.closest('dialog').close()">閉じる</button></div>
   <div class="dim">左右のアームと操舵を確認できます。寸法は${Susp.frontCAD()?"CAD画像からの推定":"従来モデル"}が基準です。</div>
   <canvas aria-label="前輪サスペンションの3D表示"></canvas>
   <div class="fv-controls"><select aria-label="視点"><option>斜め上</option><option>正面</option><option>真上（画面上が前方）</option><option>右前輪の内側</option></select>
   <label><input type="checkbox" checked> タイヤを表示</label><button type="button" class="btn ana-sm">直進・静止に戻す</button></div>
   <label>操舵角　<output></output><input type="range" min="-28" max="28" value="0"></label>
   <label>前輪のストローク　<output></output><input type="range" min="${-t}" max="${t}" value="0"></label>
   <div class="fv-metrics"></div><div class="dim">＋で縮み、−で伸びます。キャリパーは各輪に2個。表示の操作は走行設定に影響しません。</div>`;
  document.body.appendChild(d);
  d.onclose=()=>{this.release(); d.remove();};
  d.showModal();
  try{ this.init(d); }catch(e){
   console.warn("前輪ビュー",e);
   d.innerHTML='<p>前輪の3D表示を開けませんでした。</p><button type="button" class="btn" onclick="this.closest(\'dialog\').close()">閉じる</button>';
  }
 },
 release(){
  this.resize?.disconnect();
  if(this.r){this.r.dispose(); this.r.forceContextLoss(); this.r=null;}
  this.resize=null; this.dialog=null;
 },
 init(d){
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
  for(const h of [fw.geo.li.z,fw.geo.ui.z]){
   const plate=new THREE.Mesh(new THREE.BoxGeometry(.45,.008,.41),layer);
   plate.position.y=h-.021; sc.add(plate);
  }
  const select=d.querySelector('select'), tire=d.querySelector('[type=checkbox]');
  const [steer,travel]=d.querySelectorAll('[type=range]'), [so,to]=d.querySelectorAll('output');
  const draw=()=>{
   if(!d.open||!canvas.clientWidth) return;
   const cw=canvas.clientWidth,ch=canvas.clientHeight;
   if(canvas.width!==Math.floor(cw*r.getPixelRatio())||canvas.height!==Math.floor(ch*r.getPixelRatio())) r.setSize(cw,ch,false);
   const mode=select.selectedIndex;
   const [x,y,z,span]=[[1.48,1.45,2,.89],[0,.28,-2,.66],[0,2,.0001,.66],[-.27,.43,-.20,.65]][mode];
   const half=Math.max(span,(mode===3 ? .6 : 1.1)*ch/cw)/2;
   camera.left=-half*cw/ch; camera.right=-camera.left; camera.top=half; camera.bottom=-half;
   camera.position.set(x,y,z); camera.lookAt(mode===3 ? .35 : 0,.27,0);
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
   front.update(wheels,p,stroke,mode===3);
   const geo=fw.geo,s=Susp.geoAt(fw,c), delta=Susp.frontShock(geo,geo.lo).length-Susp.frontShock(geo,s.L1).length;
   d.querySelector('.fv-metrics').textContent="ダンパーの縮み "+(delta*1000).toFixed(1)+" mm　／　直進時のキャンバー "+((s.camber+p.cam0)*180/Math.PI).toFixed(2)+"°";
   r.render(sc,camera);
  };
  d.oninput=draw; select.onchange=draw;
  d.querySelector('.fv-controls button').onclick=()=>{steer.value=travel.value="0";draw();};
  this.resize=new ResizeObserver(draw); this.resize.observe(canvas); draw();
 }
};
