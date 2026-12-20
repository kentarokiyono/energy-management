"use strict";
// 豪州の 6×4 トラクタと 3 連のセミトレーラ。前方は +Z、単位は m。
// 文字・金網・リベットなど輪郭に影響しない細部を 1 枚にまとめる。景観の乱数は使わない。
const TrainFinish={
 rects:{
  van:[4,4,504,106], tip:[4,118,504,88], container:[516,4,504,106], curtain:[516,118,504,88],
  stock:[4,216,724,168], gate:[736,216,168,168], placard:[912,216,108,168],
  door:[4,394,270,310],
  rim:[282,394,256,256], tread:[282,658,256,48], grille:[546,394,228,286], guard:[782,394,236,176],
  lamp:[782,578,236,96], warning:[4,714,608,112], plate:[620,714,232,96], spot:[870,714,112,112],
  stripe:[4,836,584,100], track:[596,836,424,100], vent:[4,944,504,72], step:[516,944,504,72]
 },
 texture(){
  const [canvas,c]=_cv(1024,1024);
  let seed=194;
  const rand=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const fill=(color,x,y,w,h)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const disc=(color,x,y,r)=>{c.fillStyle=color;c.beginPath();c.arc(x,y,r,0,Math.PI*2);c.fill();};
  const gradient=(w,h,colors)=>{
   const g=c.createLinearGradient(0,0,w,h);
   colors.forEach((v,i)=>g.addColorStop(i/(colors.length-1),v)); return g;
  };
  const steel=["#454749","#f7fcff","#acbcc5","#686970","#e4ded6","#6a6763"];
  const reflector=(x,y,r)=>{
   c.save();c.translate(x,y);
   disc(gradient(0,2*r,["#9ba5ac","#384145","#ced7e0"]),0,0,r);
   const bowl=c.createLinearGradient(0,-r,0,r);
   ["#eef8ff","#50596a","#262831","#fdf8db","#777474"].forEach((s,i)=>bowl.addColorStop(i/4,s));
   disc(bowl,0,0,r*.91);
   for(let i=0;i<24;i++){
    fill("#ffffff45",-1,r*.44,2,r*.4);c.rotate(Math.PI/12);
   }
   disc("#343333",0,0,r*.27);disc("#efebe0",0,-2,r*.18);disc("#ffffffbd",-r*.41,-r*.5,r*.13);
   c.restore();
  };
  const label=(str,size,x,y,w)=>{
   c.font="900 "+size+"px Arial,sans-serif";c.fillStyle="#151513";c.textAlign="center";c.textBaseline="middle";
   c.fillText(str,x,y,w);
  };
  for(const [name,[x,y,w,h]] of Object.entries(this.rects)){
   c.save(); c.translate(x,y); c.beginPath(); c.rect(0,0,w,h); c.clip();
   fill("#eae6dc",0,0,w,h);
   if(name==="stock"||name==="gate"){
    // 2 段の家畜車。柵越しの背・耳・鼻先は陰の中に焼き込み、牛の頭数で描画を増やさない。
    fill("#151719",0,0,w,h);
    for(const base of [0,h/2]){
     for(let j=-17;j<w;j+=44+rand()*25){
      const y=base+23+rand()*19;
      const coat=["#473125","#251d19","#563825","#201e20","#665448"][Math.floor(rand()*5)];
      const oval=(color,x,y,a,b,r=0)=>{
       c.fillStyle=color;c.beginPath();c.ellipse(x,y,a,b,r,0,2*Math.PI);c.fill();
      };
      oval(coat,j,base+50,38,24);
      oval(coat,j+13,y,12,17);
      for(const s of [-1,1]) oval(coat,j+13+s*13,y-8,7,3,s*-.54);
      oval("#261e1b",j+13,y+12,8,5);
      fill("#cca440",j+24,y-7,3,4);
     }
     for(let j=0;j<6;j++){
      const y=base+j*11;
      fill("#0f10129a",0,y,w,7);
      fill("#929494",0,y,w,4);fill("#eae6dd",0,y,w,1.2);
     }
     fill("#7b7873",0,base+65,w,19);
     fill("#c0beb6",0,base+66,w,2);
     fill("#33312c",0,base+81,w,3);
    }
    const bays=name==="gate"?4:24;
    for(let j=0;j<=bays;j++){
     const x=j*w/bays;
     fill("#2020218c",x-3,0,9,h);fill("#a4a4a0",x-2,0,4,h);fill("#e2e0d6",x-2,0,1,h);
     for(let k=6;k<h;k+=19) disc("#494747",x,k,1);
    }
    fill(gradient(0,h,["#543b271e","#a2805c00","#6a41278a"]),0,0,w,h);
   }else if(name==="placard"){
    fill("#edeae2",0,0,w,h);
    fill("#17191b",0,0,w,3);fill("#17191b",0,h-3,w,3);
    label("PETROL",17,w/2,15,w-6);
    label("1203",32,w/2,42,w-6);
    c.save();c.translate(w/2,106);c.rotate(Math.PI/4);
    fill("#c12b1e",-33,-33,66,66);c.restore();
    c.fillStyle="#fff";c.beginPath();c.moveTo(47,113);c.bezierCurveTo(35,99,53,93,47,80);
    c.bezierCurveTo(65,95,56,97,63,93);c.quadraticCurveTo(72,105,58,113);c.fill();
    c.font="bold 16px Arial";c.fillText("3",w/2,128);
   }else if(name==="container"||name==="curtain"){
    const cloth=name==="curtain",n=cloth?19:40;
    fill(gradient(0,h,["#c5c8cd","#fff","#e8e6e2","#aca9a6"]),0,0,w,h);
    for(let i=0;i<n;i++){
     const x=i*w/n,q=w/n;
     if(cloth){
      fill("#10152762",x,0,2,h);
      for(let j=1;j<q;j+=2) fill("rgba(0,0,0,"+(.05+.05*Math.sin(j*.53+i))+")",x+j,0,2,h);
      fill("#323233",x-1,h-23,4,23);fill("#eee",x-2,h-19,6,5);
     }else{
      fill("#160d1165",x,0,q*.36,h);fill("#fffbec88",x+q*.36,0,2,h);
     }
    }
    for(let i=0;i<420;i++) fill("#381b0e28",rand()*w,rand()*h,rand()*1.4,rand()*16);
   }else if(name==="van"||name==="tip"||name==="door"){
    const tip=name==="tip";
    fill(gradient(0,h,tip?["#545658","#b6b9be","#8e9190","#555250"]:["#9a9d9c","#eaece8","#f8f8f2","#e6e3dc","#b8b0a3"]),0,0,w,h);
    if(name==="van") for(let j=4;j<h;j+=5){
     fill("#00000029",0,j,w,1); fill("#ffffff88",0,j+1,w,1);
    }
    // リブは遠くで立体の稜線が細くなっても陰影を残す。
    if(tip) for(let i=0;i<11;i++){
     const k=(i+.5)*w/11;
     fill("#19151355",k-4,0,12,h);fill("#eee9e282",k-2,0,5,h);
    }
    for(let k=0;k<w;k+=tip?56:name==="van"?34:68){
     fill("#00000030",k,0,1,h); fill("#ffffff90",k+1,0,1,h);
     for(let j=6;j<h;j+=9) disc("#30353770",k+3,j,.86);
    }
    for(let j=0;j<(name==="door"?950:260);j++){
     const a=rand()*w,l=rand()**3*h*.58;
     fill("#7347290e",a,h-l,1+rand()*3,l); fill("#4d32200c",a,0,rand()*2,l*.56);
    }
    fill(gradient(0,h,["#b6937100","#ad774400","#78432466"]),0,0,w,h);
    if(name==="door"){
     fill("#262625",134,0,3,h);
     for(const k of [31,102,168,239]){
      fill("#191e2566",k,0,7,h);fill("#f6f7f3",k+1,0,2,h);
      for(const j of [15,87,189,279]) fill("#585755",k-2,j,10,7);
     }
    }
   }else if(name==="rim"){
    const tire=c.createRadialGradient(128,128,76,128,128,128);
    ["#171516","#302d2b","#3b3531","#34312f","#282525","#19181a"].forEach((v,i)=>tire.addColorStop(i/5,v));
    fill(tire,0,0,w,h);
    for(const r of [85,89,111,115,119]){
     c.strokeStyle="#171518";c.beginPath();c.arc(128,128,r,0,Math.PI*2);c.stroke();
     c.strokeStyle="#514940";c.beginPath();c.arc(128,128,r+1,0,Math.PI*2);c.stroke();
    }
    c.save();c.translate(128,128);
    for(let j=0;j<96;j++){
     fill("#151515",121,-1,7,2); c.rotate(Math.PI/48);
    }
    c.font="bold 14px sans-serif";c.textAlign="center";
    for(const text of ["11 R 22.5","RADIAL"]){
     c.save();c.rotate(-.05*(text.length-1));
     for(const ch of text){
      c.fillStyle="#181619";c.fillText(ch,0,-94);
      c.fillStyle="#665e54";c.fillText(ch,0,-95);c.rotate(.1);
     }
     c.restore();c.rotate(Math.PI);
    }
    c.restore();
    c.save();c.translate(128,128);c.scale(.638,.638);c.translate(-128,-128);
    c.beginPath();c.arc(128,128,128,0,2*Math.PI);c.clip();
    const g=c.createRadialGradient(128,128,8,128,128,128);
    ["#918f89","#eeefec","#52575b","#978f83","#e3e1d9","#808185"].forEach((s,i)=>g.addColorStop(i/5,s));
    fill(g,0,0,w,h);
    for(let i=0;i<10;i++){
     const a=i*Math.PI/5, u=Math.cos(a),v=Math.sin(a);
     disc("#eeeae6",128+92*u,130+92*v,16);disc("#282729",128+92*u,128+92*v,15);
     disc("#08090a",128+92*u,127+92*v,12);
     disc("#454447",128+54*u,128+54*v,9);disc("#eee",128+54*u,126+54*v,6);
    }
    c.restore();
   }else if(name==="tread"){
    fill("#353230",0,0,w,h);
    // U が進行方向、V がタイヤ幅。溝は円周を一周させる。
    for(let j=6;j<h;j+=9){
     fill("#151413",0,j,w,2.7);
     fill("#514b47",0,j+3,w,1);
    }
   }else if(name==="warning"||name==="plate"){
    const board=name==="warning";
    fill("#171516",0,0,w,h);fill(board?"#ffca16":"#eeeae0",4,4,w-8,h-8);
    label(board?"ROAD TRAIN":"NT  509",board?89:52,w/2,h*.55,w-32);
    for(const a of [13,w-13]) for(const b of [12,h-12]) disc("#696458",a,b,3);
   }else if(name==="spot"){
    fill("#232629",0,0,w,h);
    disc(gradient(0,h,steel),56,56,52);
    disc("#26252a",56,56,47);
    reflector(56,56,44);
    for(let i=2;i<w;i+=5) fill("#393b452e",i,0,1,h);
   }else if(name==="lamp"){
    fill("#171719",0,0,w,h);
    for(const a of [60,176]){
     fill(gradient(0,h,steel),a-54,4,108,h-8);
     disc("#6b7173",a,48,40);reflector(a,48,36);
    }
    for(let i=0;i<w;i+=6) fill("#1a1c2544",i,0,1,h);
   }else if(name==="track"){
    fill("#252324",0,0,w,h);
    for(let i=0;i<w;i+=14){
     for(const y of [0,87]){
      fill("#64574b",i,y,12,13);fill("#b49a80",i,y+1,11,2);fill("#362f29",i+8,y,3,13);
     }
    }
    for(let j=0;j<=7;j++){
     const x=45+j*47.7,y=j===0||j===7?50:65,r=y===50?36:19;
     disc("#191818",x,y,r+2);disc("#89725c",x,y,r);disc("#44382e",x,y,r-4);
     disc("#6d5c4b",x,y,r*.58);disc("#302e2d",x,y,r*.31);
     for(let k=0;k<10;k++) disc("#a0917e",x+r*.68*Math.cos(k*Math.PI/5),y+r*.68*Math.sin(k*Math.PI/5),1.5);
    }
    for(let i=0;i<1400;i++) fill(i%3?"#724c2d55":"#e4bd8b33",rand()*w,rand()*h,rand()*4,rand()*4);
   }else if(name==="stripe"){
    fill("#781510",0,0,w,h); fill("#e5ac43",0,4,w,5); fill("#fff9ea",0,14,w,41);
    fill("#233446",0,60,w,30);fill("#dba43e",0,94,w,4);
   }else{
    const guard=name==="guard"||name==="step",grille=name==="grille";
    fill(guard?gradient(0,h,steel):"#101216",0,0,w,h);
    if(guard){
     for(let j=0;j<h;j+=8) for(let i=(j%16?4:0);i<w;i+=8) disc("#242524",i,j,2.6);
    }else{
     for(let i=0;i<w;i+=5) fill("#454950",i,0,1,h);
     for(let j=0;j<h;j+=5) fill("#414042",0,j,w,1);
     if(grille) for(let i=2;i<w;i+=7){
      fill("#999997",i,0,2,h);fill("#ede6da",i,0,1,h);
     }
    }
   }
   c.restore();
  }
  // 跳ねた赤土と細かい傷。車輪を含めてアトラス 1 枚で済ませる。
  for(const name of ["van","tip","door","rim","warning","stripe"]){
   const [x,y,w,h]=this.rects[name];
   for(let i=0;i<w*2;i++){
    fill(i%3?"#47250e2b":"#fffded33",x+rand()*(w-2),y+h-2-rand()**3*(h-2),1+rand(),1+rand());
   }
  }
  return _tex(canvas,true,4);
 }
};

// 実寸形状を材質ごとに結合。板の頂点は表から見て左下、右下、右上、左上。
class TrainBuilder{
 constructor(fine){ this.fine=fine; this.bs=new BatchSet(); }
 add(mat,t,color,m){ this.bs.get(mat).add(t,m,linCol(color)); }
 box(mat,col,x,y,z,w,h,d,ry=0,rx=0,rz=0){
  this.add(mat,tpl("boxC"),col,M4(x,y,z,w,h,d,ry,rx,rz));
 }
 pipe(mat,col,a,b,r,n=8){
  const v=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3().fromArray(a));
  if(!this.fine) n=6;
  const len=v.length(), q=new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,1,0),v.normalize());
  const matrix=new THREE.Matrix4().compose(new THREE.Vector3().fromArray(a),q,new THREE.Vector3(r,len,r));
  this.add(mat,TrainBuilder.cylinder(n),col,matrix);
 }
 static cylinders=new Map();
 static cylinder(n){
  if(!this.cylinders.has(n)){
   const g=new THREE.CylinderGeometry(1,1,1,n,1);
   g.translate(0,.5,0);
   this.cylinders.set(n,_tpl(g,false));
  }
  return this.cylinders.get(n);
 }
 face(mat,col,a,b,c,d,region){
  const s=this.bs.get(mat), tint=linCol(col), p=[a,b,c,d];
  const v=new THREE.Vector3().fromArray(a), u=new THREE.Vector3().fromArray(b).sub(v);
  const normal=u.cross(new THREE.Vector3().fromArray(c).sub(v)).normalize();
  const uv=region?TrainFinish.rects[region]:null;
  for(const i of d?[0,1,2,0,2,3]:[0,1,2]){
   s.p.push(...p[i]);s.n.push(normal.x,normal.y,normal.z);s.c.push(tint.r,tint.g,tint.b);
   if(uv) s.uv.push((uv[0]+(i===1||i===2?uv[2]-1:1))/1024,1-(uv[1]+(i<2?uv[3]-1:1))/1024);
   else s.uv.push(0,0);
  }
 }
 panel(region,x,y,z,w,h,ry=0,col=0xffffff){
  const dx=w*.5*Math.cos(ry),dz=-w*.5*Math.sin(ry);
  this.face("skin",col,[x-dx,y-h/2,z-dz],[x+dx,y-h/2,z+dz],[x+dx,y+h/2,z+dz],[x-dx,y+h/2,z-dz],region);
 }
 // 複数の角丸断面を高さ方向に結び、ボンネットと寝台の肩を丸める。
 shell(mat,col,sections,cab=false){
  const n=this.fine?4:1;
  let prev;
  for(const [index,[y,width,back,front,r]] of sections.entries()){
   const ring=[];
   for(let j=0;j<4;j++) for(let i=0;i<=n;i++){
    const a=(j+i/n)*Math.PI/2;
    ring.push([(j===0||j===3?1:-1)*(width*.5-r)+r*Math.cos(a),y,(j<2?front-r:back+r)+r*Math.sin(a)]);
   }
   if(prev) for(let j=0;j<ring.length;j++){
    // キャブの肩の間だけ前面・左右の平面を抜く。四隅の丸い支柱は残す。
    if(cab&&this.fine&&index===2&&j%(n+1)===n&&Math.floor(j/(n+1))!==2) continue;
    const k=(j+1)%ring.length;
    this.face(mat,col,prev[j],ring[j],ring[k],prev[k]);
   }
   prev=ring;
  }
  for(let j=1;j<prev.length-1;j++) this.face(mat,col,prev[0],prev[j+1],prev[j]);
 }
 // 車輪の断面を車軸まわりに回す。接触面の内側に隠れる円筒の蓋は作らない。
 axle(z,steer=false){
  // 近景だけ車軸全体を独立させる。車体を揺らしても接地影と車輪は路面に残る。
  const body=this.bs;
  if(this.fine) this.bs=this.runningGear||(this.runningGear=new BatchSet());
  const fine=this.fine, black=0x201f1e, steel=0xced1d1, n=fine?(steer?24:16):8;
  this.box("rubber",0x29282a,0,.51,z,2.1,.18,.2);
  for(const s of [-1,1]){
   const p=(x,r,j)=>[s*x,.52+r*Math.sin(j*2*Math.PI/n),z-s*r*Math.cos(j*2*Math.PI/n)];
   const strip=(mat,col,x1,r1,x2,r2)=>{
    for(let i=0;i<n;i++){
     if(!r1) this.face(mat,col,p(x1,0,i),p(x2,r2,i+1),p(x2,r2,i));
     else this.face(mat,col,p(x1,r1,i),p(x1,r1,i+1),p(x2,r2,i+1),r2?p(x2,r2,i):null,mat==="skin"?"tread":null);
    }
   };
   const inner=steer?.93:.62;
   if(fine){
    strip("rubber",0x121111,inner,0,inner,.52);
    if(!steer){
     strip("skin",0xaaaaaa,inner,.52,.902,.52);
     strip("rubber",0x100f0f,.902,.52,.954,.52);
    }
    strip("skin",0xffffff,steer?inner:.954,.52,1.191,.52);
    strip("rubber",0x292626,1.191,.52,1.236,.489);
    strip("chrome",steel,1.246,.325,1.229,.295);
    // ゴム側面とホイールの中心を同じ UV に置き、左右それぞれタイヤと一緒に回す。
    const batch=this.bs.get("skin"),[u,v,w,h]=TrainFinish.rects.rim;
    const radial=(j,r,x,scale)=>{
     const a=Math.cos(j*2*Math.PI/n),b=Math.sin(j*2*Math.PI/n);
     batch.p.push(s*x,.52+b*r,z-s*a*r);
     batch.n.push(s,0,0);batch.c.push(1,1,1);
     batch.uv.push((u+(1+a*scale)*w/2)/1024,1-(v+(1-b*scale)*h/2)/1024);
    };
    for(let j=0;j<n;j++){
     radial(j,0,1.229,0);radial(j,.295,1.229,.63);radial(j+1,.295,1.229,.63);
     for(const k of [0,1,2,0,2,3]){
      const i=k===1||k===2?j+1:j;
      if(k<2) radial(i,.489,1.236,.985);
      else radial(i,.325,1.246,.65);
     }
    }
    const hub=steer?.087:.109;
    this.pipe("chrome",steel,[s*1.225,.52,z],[s*1.298,.52,z],hub,10);
    contactPatch(body,s*(steer?1.07:.93),0,z,steer?.49:.66,.88);
    contactPatch(body,s*(steer?1.07:.93),0,z,steer?.32:.52,.37);
   }else{
    strip("rubber",black,inner,.52,1.23,.52);
    strip("rubber",black,1.23,.52,1.23,.31);
    strip("solid",0xa5a4a1,1.23,.31,1.23,0);
   }
  }
  this.bs=body;
 }
 // 全車輪を1メッシュに集約。負の U は画像のないゴムとハブを表す。
 wheels(){
  const out=this.runningGear.get("skin");
  for(const name of ["rubber","chrome"]){
   const b=this.runningGear.get(name);
   for(let i=0;i<b.p.length;i+=3){
    out.p.push(b.p[i],b.p[i+1],b.p[i+2]);
    out.n.push(b.n[i],b.n[i+1],b.n[i+2]);
    out.c.push(b.c[i],b.c[i+1],b.c[i+2]);
    out.uv.push(name==="rubber"?-1:-2,0);
   }
  }
  return out.mesh(null).geometry;
 }
 fender(s){
   // フェンダーはタイヤの円弧に沿って前端へ巻き込む。
   const z=8.1,white=0xffffff,black=0x17191e;
   const f=(a,r,x)=>[s*x,.52+r*Math.sin(a),z+r*Math.cos(a)];
   const n=this.fine?16:6;
   for(let j=0;j<n;j++){
    const a=Math.PI*j/n,b=Math.PI*(j+1)/n;
    const sideFace=(mat,col,p,q,r,t)=>s>0?this.face(mat,col,p,q,r,t):this.face(mat,col,t,r,q,p);
    sideFace("paint",white,f(a,.584,1.282),f(b,.584,1.282),f(b,.759,1.282),f(a,.759,1.282));
    sideFace("paint",white,f(a,.759,1.282),f(b,.759,1.282),f(b,.759,.65),f(a,.759,.65));
    sideFace("rubber",black,f(a,.584,.65),f(b,.584,.65),f(b,.584,1.282),f(a,.584,1.282));
   }
 }
 // キャブオーバー。K200 風の直立した分割窓と FH 風の一枚窓を別の断面で作る。
 cabover(euro){
  const fine=this.fine, steel=0xc2c7c8, black=0x171b22;
  const trim=(...a)=>this.box("chrome",steel,...a);
  const dark=(...a)=>this.box("rubber",black,...a);
  const body=(...a)=>this.box("paint",0xffffff,...a);
  const stack=(x,y,z,h,r)=>this.pipe("chrome",steel,[x,y,z],[x,y+h,z],r,10);
  const inset=euro?.22:.1, rake=-Math.atan(inset/1.08), zFront=8.86-inset/2;
  this.shell("paint",0xffffff,[[1.12,2.42,5.64,8.76,.14],[1.43,2.49,5.64,8.86,.135],
   [2.32,2.48,5.64,8.86,.14]]);
  this.shell("paint",0xffffff,[[3.4,2.43,5.64,8.86-inset,.14],
   [3.61,2.45,5.64,8.89-inset,.16],[euro?4.08:3.86,2.28,5.66,euro?8.24:8.58,.22],
   [euro?4.17:3.94,2.07,5.77,euro?8.14:8.51,.22]]);
  body(0,2.86,6.34,2.43,1.09,1.4);
  dark(0,2.858,7.057,2.32,1.1,.086);
  dark(0,2.338,8.055,2.34,.12,1.59);
  dark(0,3.386,7.855,2.35,.093,1.71);
  if(!fine) dark(0,2.854,zFront-.062,2.29,1.06,.051,0,rake);
  else for(const s of [-1,1]){
   this.box("solid",0x55565a,s*.555,2.51,7.367,.52,.58,.181);
   this.box("solid",0x69635f,s*.555,2.874,7.362,.39,.25,.163);
  }
  this.box("glass",0x3c5466,0,2.866,zFront,2.25,1.02,.026,0,rake);
  if(!euro) trim(0,2.855,zFront+.03,.034,1.032,.029,0,rake);
  dark(0,3.402,zFront+.068,2.465,.161,.356,0,.112);
  const grilleW=euro?1.514:1.34;
  trim(0,1.542,8.882,grilleW+.103,1.341,.092);
  this.panel(euro?"vent":"grille",0,1.539,8.944,grilleW,1.231);
  if(fine){
   dark(0,2.339,8.865,2.286,.062,.061);
   trim(0,2.239,8.895,1.563,.052,.06);
   for(const s of [-1,1]){
    this.panel("vent",s*1.005,1.571,8.904,.358,.137);
    trim(s*1.008,1.417,8.902,.409,.047,.081);
    dark(s*1.009,1.941,8.874,.373,.016,.045);
   }
   if(euro){
    for(let i=0;i<6;i++) dark(0,1.032+.2*i,8.972,1.51,.071,.038);
    trim(0,2.01,9.009,1.54,.045,.033,0,0,.214);
   }else for(let i=-7;i<=7;i++) trim(i*.087,1.539,8.977,.016,1.206,.051);
   for(let i=-2;i<=2;i++) this.box("emis",0xffa036,i*.457,3.526,zFront-.025,.161,.058,.147);
  }
  for(const s of [-1,1]){
   const side=s*Math.PI/2;
   body(s*1.15,2.865,zFront-.052,.164,1.14,.171,0,rake);
   body(s*1.18,2.855,7.092,.107,1.13,.17);
   this.box("glass",0x1e3648,s*1.213,2.86,7.875,.024,1.004,1.51-inset);
   if(!fine) dark(s*1.172,2.86,7.85,.045,1.055,1.585);
   this.fender(s);
   body(s*1.026,.914,8.716,.471,.501,.332);
   dark(s*.993,.632,7.444,.512,.928,.043);
   dark(s*.94,.65,.58,.64,.96,.047);
   body(s*.943,1.149,1.906,.68,.117,2.823);
   const tank=(a,b,r)=>this.pipe("chrome",steel,[s*.916,.81,a],[s*.916,.81,b],r,14);
   tank(3.24,5.592,.352);
   if(euro) body(s*1.217,.839,4.42,.133,.769,2.38);
   else stack(s*1.076,1.064,5.347,3.222,.094);
   trim(s*1.012,1.146,8.899,.45,.437,.095);
   this.panel("lamp",s*1.012,1.16,8.959,.414,.218);
   this.box("emis",0xff950e,s*1.151,1.337,8.966,.144,.051,.048);
   dark(s*1.444,2.734,8.47,.225,.747,.18);
   trim(s*1.287,3.135,8.469,.395,.04,.064);
   trim(s*1.287,2.337,8.469,.395,.04,.064);
   if(!fine) continue;
   this.box("glass",0x334960,s*1.444,2.733,8.37,.197,.707,.025);
   dark(s*1.228,2.88,6.315,.041,.51,.794);
   this.box("glass",0x16293b,s*1.251,2.88,6.315,.02,.475,.747);
   // ドアのゴム縁、ステップ脇の吸気口、サイドマーカー。
   dark(s*1.239,2.348,7.883,.043,.061,1.508);
   dark(s*1.217,3.362,7.883,.045,.049,1.531);
   dark(s*1.227,2.862,7.157,.044,1.057,.062);
   dark(s*1.229,2.862,8.609-inset*.47,.056,1.057,.078,0,rake);
   trim(s*1.444,2.742,8.565,.218,.71,.041);
   this.panel("vent",s*1.252,1.511,6.222,.713,.233,side);
   this.box("emis",0xff9e22,s*1.264,1.427,8.603,.049,.065,.123);
   for(const y of [1.621,2.146]) trim(s*1.257,y,8.566,.029,.094,.067);
   for(const y of [1.271,3.555]) trim(s*1.246,y,6.353,.024,.031,1.352);
   for(const y of [.441,.724,1.021]){
    trim(s*1.033,y,6.907,.455,.049,.869);
    this.panel("step",s*1.269,y,6.907,.834,.042,side);
   }
   dark(s*1.066,.82,6.136,.376,.82,.663);
   this.panel("stripe",s*1.25,1.819,7.235,2.885,.232,side);
   dark(s*1.245,1.876,7.09,.02,.922,.018);
   trim(s*1.252,2.11,7.277,.045,.064,.18);
   dark(s*1.22,2.853,8.225,.021,1.022,.029);
   if(euro){
    this.panel("vent",s*1.293,.749,4.423,1.883,.181,side);
    trim(s*1.287,.509,4.424,.038,.041,2.351);
   }else for(const z of [3.471,4.133,5.237]) tank(z,z+.074,.371);
   if(!euro){
    stack(s*1.076,1.23,5.347,1.788,.137);
    for(const y of [1.245,2.171,2.946]) stack(s*1.076,y,5.347,.058,.151);
   }
   this.pipe("rubber",black,[s*.071,2.432,8.911],[s*.964,2.496,8.894],.017);
   this.pipe("rubber",black,[s*.991,2.353,8.917],[s*.356,2.444,8.916],.012);
  }
 }
 tractor(type){
  const titan=type==="titan",star=type==="star";
  const chrome=0xe0e4e5, black=0x17191e, fine=this.fine;
  const trim=(...args)=>this.box("chrome",chrome,...args);
  const tube=(a,b,r=.035)=>this.pipe("chrome",chrome,a,b,r,10);
  const dark=(...args)=>this.box("rubber",black,...args);
  dark(0,.915,4.85,1.02,.34,8.78);
  dark(0,1.157,1.9,1.12,.155,1.06);
  for(const z of [1.2,2.6,8.1]) this.axle(z,z>7);
  if(type==="k200"||type==="fh") this.cabover(type==="fh");
  else this.bonnet(titan,star);
  // 豪州のバンパーガード。中央の開口と左右のランプを塞がない。
  trim(0,.522,9.204,2.56,.361,.217);
  dark(0,.754,9.105,2.38,.148,.172);
  for(const s of [-1,1]){
   tube([s*.644,.503,9.322],[s*.644,1.856,9.173],.066);
   tube([s*.644,1.831,9.173],[s*1.251,1.474,9.108],.049);
   tube([s*1.251,1.474,9.108],[s*1.262,.5,9.247],.051);
   if(!fine) continue;
   trim(s*.941,.542,9.322,.49,.205,.024);
   this.panel("guard",s*.941,.542,9.341,.449,.169);
   const lamp=(color,r,z,len)=>this.pipe("chrome",color,[s*.358,1.104,z],[s*.358,1.104,z+len],r,20);
   lamp(chrome,.162,9.08,.198);
   const lens=this.bs.get("skin"), [x,y,w,h]=TrainFinish.rects.spot;
   for(let i=0;i<20;i++) for(const j of [-1,i,i+1]){
    const u=j<0?0:Math.cos(j*Math.PI/10), v=j<0?0:Math.sin(j*Math.PI/10);
    lens.p.push(s*.358+u*.158,1.104+v*.158,9.292);
    lens.n.push(0,0,1);lens.c.push(1,1,1);
    lens.uv.push((x+w*(1+u)/2)/1024,1-(y+h*(1-v)/2)/1024);
   }
   for(const y of [.404,.643]) for(const x of [.605,1.224]) this.box("solid",0x414141,s*x,y,9.325,.032,.032,.024);
   tube([s*1.23,1.39,9.103],[s*1.26,2.414,9.066],.011);
   this.box("emis",0xff9e1c,s*1.26,2.41,9.066,.036,.046,.037);
  }
  for(const [y,z] of [[.872,9.282],[1.437,9.221],[1.823,9.177]]) tube([-.65,y,z],[.65,y,z],.044);
  tube([-.665,.871,9.257],[-1.247,.871,9.21],.038);
  tube([.665,.871,9.257],[1.247,.871,9.21],.038);
  if(fine) RoadVehicles.smoothPaint(this.bs.get("paint"));
  this.panel("warning",0,.599,9.399,1.188,.224);
  this.panel("plate",0,.358,9.342,.398,.153);
  if(fine) for(const z of [2,5,7.95]) contactPatch(this.bs,0,0,z,1.91,3.19);
  else contactPatch(this.bs,0,0,5.01,1.73,6.236);
 }
 // C509 風のハイルーフ、Titan 風の高いボンネット、6900 風の低い寝台と格子。
 bonnet(titan,star){
  const white=0xffffff,chrome=0xe0e4e5,black=0x17191e,blue=0x233849,fine=this.fine;
  const trim=(...args)=>this.box("chrome",chrome,...args);
  const tube=(a,b,r=.035)=>this.pipe("chrome",chrome,a,b,r,10);
  const dark=(...args)=>this.box("rubber",black,...args);
  // ボンネット、キャブ、ハイルーフの寝台
  this.shell("paint",white,[[1.02,1.53,6.12,8.8,.12],[titan?2.063:1.94,titan?1.576:1.46,6.12,8.8,.135],
   [titan?2.213:2.075,titan?1.416:1.34,6.13,8.76,.18],[titan?2.266:2.125,1.13,6.13,8.69,.15]]);
  this.shell("paint",white,[[1.21,2.15,4.24,6.5,.14],[2.27,2.2,4.24,6.5,.13],
   [3.19,2.08,4.24,6.29,.16],[3.31,1.96,4.24,6.21,.17]],true);
  if(star||titan) this.shell("paint",white,[[1.26,2.35,2.9,4.59,.12],
   [3.069,2.35,2.9,4.59,.136],[3.278,2.19,3.02,4.48,.163],[3.318,2.021,3.121,4.34,.169]]);
  else this.shell("paint",white,[[1.26,2.35,2.9,4.59,.12],[3.27,2.35,2.9,4.59,.16],
   [3.71,2.22,2.94,4.37,.21],[3.92,1.95,3.05,4.16,.22],[3.98,1.6,3.19,4.01,.21]]);
  // 二分割フロントガラス、サンバイザーと上部の車幅灯
  if(fine){
   // 内張りとダッシュボード。薄い窓の向こうの奥行きは通常の不透明描画で作る。
   dark(0,3.157,5.39,2.07,.066,1.83);
   dark(0,2.694,4.607,2.08,1.006,.054);
   dark(0,2.239,5.39,2.11,.11,2.046);
   this.box("solid",0x343437,0,2.294,6.255,2.07,.171,.454,0,-.124);
   for(const s of [-1,1]){
    this.box("solid",0x6c6560,s*.525,2.364,5.063,.526,.666,.174,0,.14);
    this.box("solid",0x655d59,s*.525,2.727,5.018,.359,.248,.158);
    dark(s*1.018,2.71,4.79,.07,.911,.409);
    dark(s*.959,2.738,6.353,.098,.945,.142,0,-.225);
    dark(s*1.019,2.695,6.135,.089,.894,.125);
    dark(s*1.112,2.732,6.101,.04,.847,.061,0,0,s*.064);
    dark(s*1.112,2.732,4.728,.04,.847,.062,0,0,s*.064);
    dark(s*1.094,2.304,5.432,.081,.1,1.48);
    dark(s*1.024,3.107,5.383,.082,.087,1.398);
   }
   dark(0,2.735,6.442,.042,.854,.05,0,-.225);
   dark(0,3.066,6.372,1.898,.115,.053,0,-.225);
   dark(0,2.344,6.522,1.971,.075,.041,0,-.225);
   // 右ハンドル。車両の前が +Z なので右席は -X。
   const wheel=a=>[-.537+.221*Math.cos(a),2.356+.165*Math.sin(a),5.834+.147*Math.sin(a)];
   for(let i=0;i<12;i++) this.pipe("rubber",black,wheel(i*Math.PI/6),wheel((i+1)*Math.PI/6),.021,5);
   dark(-.537,2.359,5.865,.417,.042,.054);
  }else dark(0,2.738,6.418,1.993,.814,.041,0,-.225);
  for(const s of [-1,1]){
   this.box("glass",fine?0x425766:blue,s*.482,2.743,6.453,.932,.731,.018,0,-.225);
   if(fine) trim(s*.507,2.339,6.555,.964,.025,.027);
  }
  trim(0,3.196,6.46,2.17,.162,.456,0,.12);
  if(fine){
   for(let i=-5;i<=5;i++) dark(.191*i,3.15,6.694,.018,.018,.009);
   trim(0,3.346,5.442,1.079,.052,.424);
  }
  for(let i=-2;i<=2;i++){
   if(fine) trim(i*.441,3.296,6.335,.165,.065,.21);
   this.box("emis",0xffa431,i*.441,3.321,6.428,.124,.054,.061);
  }
  for(const s of [-1,1]){
   const side=s*Math.PI/2;
   // ドアの窓と寝台窓
   if(!fine) dark(s*1.081,2.73,5.418,.045,.846,1.415,0,0,s*.064);
   this.box("glass",blue,s*1.11,2.733,5.416,.015,.778,1.334,0,0,s*.064);
   if(fine) dark(s*1.184,2.82,3.643,.023,.477,.975);
   this.box("glass",0x152534,s*1.192,2.82,3.643,.025,.432,.926);
   // タンク、エアクリーナー、マフラー
   const tank=(a,b,r)=>this.pipe("chrome",chrome,[s*.904,.817,a],[s*.904,.817,b],r,fine?20:8);
   tank(3.26,5.16,.371);
   tube([s*1.203,1.16,4.627],[s*1.203,4.217,4.627],.075);
   tube([s*1.203,4.18,4.627],[s*1.203,4.353,4.499],.075);
   tube([s*.987,1.484,6.648],[s*.987,2.53,6.648],.198);
   this.fender(s);
   this.box("paint",white,s*.953,1.162,8.596,.628,.515,.526);
   this.box("paint",white,s*.935,1.209,7.084,.593,.411,1.184);
   if(fine){
    // ボンネット脇の段差をアーチにつなぐ。
    this.box("paint",white,s*.937,1.259,7.908,.536,.199,1.435);
    this.box("paint",white,s*1.245,1.222,8.534,.047,.215,.549,0,.25);
   }
   dark(s*.995,.565,7.27,.517,.81,.051);
   dark(s*.955,.661,.587,.626,.948,.061);
   this.box("paint",white,s*.942,1.154,1.896,.68,.123,2.825);
   // 灯火とミラー
   trim(s*.979,1.181,8.878,.579,.309,.065);
   if(!fine) this.box("emis",0xffefd2,s*.98,1.173,8.92,.496,.184,.044);
   this.box("emis",0xff980a,s*1.183,1.372,8.853,.151,.059,.09);
   trim(s*1.438,2.692,6.035,.214,.678,.094);
   tube([s*1.047,2.348,6.03],[s*1.444,2.39,6.03],.02);
   tube([s*1.047,3.027,6.03],[s*1.444,2.986,6.03],.02);
   if(!fine) continue;
   this.panel("lamp",s*.98,1.173,8.947,.49,.18);
   this.panel("vent",s*.746,1.828,7.26,1.114,.233,side);
   // 帯をパネルの継ぎ目ごとに分け、寝台からボンネットまで通す。
   this.panel("stripe",s*1.183,1.572,3.726,1.396,.215,side);
   this.panel("stripe",s*1.094,1.572,5.423,1.67,.215,side);
   this.panel("stripe",s*.758,1.572,7.693,1.912,.215,side);
   trim(s*1.11,2.043,4.888,.048,.063,.205);
   dark(s*1.113,2.704,5.857,.034,.805,.045,0,0,s*.064);
   for(const y of [1.821,2.093]) trim(s*1.1,y,6.09,.045,.078,.041);
   this.box("glass",0x384758,s*1.439,2.694,5.981,.187,.649,.024);
   tube([s*1.418,2.94,6.036],[s*1.378,4.082,5.846],.009);
   this.pipe("rubber",black,[s*.098,2.41,6.573],[s*.82,2.46,6.552],.015);
   this.pipe("rubber",black,[s*.893,2.32,6.59],[s*.36,2.436,6.568],.013);
   for(const a of [3.53,4.009,4.932]){
    this.pipe("rubber",0x313334,[s*.904,.817,a-.013],[s*.904,.817,a+.079],.38,20);
    tank(a,a+.066,.389);
   }
   for(const z of [4.748,6.007]) dark(s*1.092,1.819,z,.012,.927,.012);
   dark(s*1.111,2.195,5.376,.013,.014,1.23);
   for(const z of [3.177,4.17]) dark(s*1.179,1.82,z,.018,.784,.012);
   for(const y of [.42,.723,1.042]){
    trim(s*1.075,y,5.729,.408,.055,1.064);
    this.panel("step",s*1.285,y,5.729,1.028,.048,side);
   }
   dark(s*.92,.821,5.743,.29,.78,1.086);
   for(const y of [1.558,2.337,2.49]) tube([s*.987,y,6.648],[s*.987,y+.044,6.648],.213);
   tube([s*1.203,1.379,4.627],[s*1.203,3.062,4.627],.119);
   this.panel("guard",s*1.325,2.248,4.627,.176,1.46,side);
   for(const y of [1.39,1.938,2.877]) tube([s*1.203,y,4.627],[s*1.203,y+.05,4.627],.132);
   for(const y of [1.398,2.251,3.231]) trim(s*1.184,y,3.741,.019,.022,1.387);
   for(let k=0;k<7;k++) trim(s*1.106,1.341,4.822+k*.221,.021,.022,.022);
   this.box("emis",0xf59f34,s*1.218,1.127,2.886,.048,.065,.107);
  }
  // 奥まったラジエーターと縦桟
  trim(0,titan?1.509:1.435,8.819,1.356,titan?1.518:1.369,.088);

  this.panel(titan?"vent":"grille",0,titan?1.524:1.45,8.905,1.204,titan?1.345:1.197);
  if(fine){
   if(titan) for(let k=-4;k<=4;k++) trim(0,1.523+.144*k,8.959,1.236,.054,.041);
   else if(star){
    for(let k=-4;k<=4;k++) trim(.132*k,1.449,8.951,.037,1.201,.044);
    for(const y of [1.195,1.699]) trim(0,y,8.979,1.231,.063,.036);
   }else for(let k=-6;k<=6;k++) trim(.095*k,1.449,8.951,.018,1.201,.044);
   trim(0,titan?2.226:2.093,8.978,.109,.172,.031);
   this.box("solid",0xa71f18,0,titan?2.227:2.094,9.004,.092,.146,.017);
   trim(0,titan?2.28:2.143,7.49,.032,.026,2.324);
  }
 }
 tanker(){
  // 楕円胴と両端の鏡板を連続断面で作る。継ぎ目の法線をつなぎ、空の反射が流れるようにする。
  const fine=this.fine,n=fine?24:12,mat=fine?"chrome":"solid",steel=0xc4c8c8;
  const ring=(z,r,i)=>{
   const a=i*2*Math.PI/n;
   return [1.221*r*Math.cos(a),2.557+1.104*r*Math.sin(a),z];
  };
  const shell=(z1,r1,z2,r2,color)=>{
   for(let j=0;j<n;j++){
    const a=ring(z1,r1,j),b=ring(z1,r1,j+1),c=ring(z2,r2,j+1),d=ring(z2,r2,j);
    if(!r1) this.face(mat,color,a,c,d);
    else this.face(mat,color,a,b,c,r2?d:null);
   }
  };
  shell(-6.099,1,6.099,1,steel);
  for(const s of [-1,1]){
   const end=(z1,r1,z2,r2)=>s>0?shell(z1,r1,z2,r2,steel):shell(-z2,r2,-z1,r1,steel);
   if(fine){
    end(6.099,1,6.39,.926);end(6.39,.926,6.576,.62);end(6.576,.62,6.671,0);
   }else end(6.099,1,6.611,0);
  }
  if(fine) RoadVehicles.smoothPaint(this.bs.get(mat));
  const rail=(...a)=>this.box("solid",0x9a9e9d,...a);
  for(const s of [-1,1]){
   const side=s*Math.PI/2;
   // 反射帯と燃料表示
   this.box("solid",0xb53122,s*1.222,2.538,0,.034,.206,12.147);
   this.panel("placard",s*1.249,2.554,-4.746,.519,.793,side);
   if(!fine) continue;
   for(const y of [2.414,2.667]) rail(s*1.218,y,0,.019,.023,12.153);
   this.pipe("solid",0x605954,[s*.905,1.554,-6.203],[s*.905,1.554,6.203],.097,8);
   for(const z of [-5.813,-3.477,-1.107,1.323,3.693,5.842]){
    rail(s*.627,1.534,z,.197,.389,.211);
    rail(s*.41,3.792,z,.032,.404,.032);
   }
   rail(s*.41,3.984,0,.046,.047,11.738);
   for(const z of [-5.696,-.22,5.704]) rail(s*1.032,1.554,z,.219,.221,.112);
  }
  this.panel("placard",0,2.692,-6.699,.63,.981,Math.PI);
  if(!fine) return;
  for(const z of [-5.95,-3.212,-.34,2.655,5.78]) shell(z,1.008,z+.058,1.008,0x787776);
  rail(0,3.687,0,.74,.059,12.176);
  for(const z of [-4.62,-1.56,1.56,4.62]) this.pipe("solid",0x686864,[0,3.721,z],[0,3.822,z],.266,10);
  for(const x of [.55,.986]) rail(x,2.622,-6.757,.045,2.701,.038);
  for(let j=0;j<10;j++) rail(.768,1.539+j*.265,-6.759,.422,.03,.035);
  for(const y of [1.886,3.45]) rail(.77,y,-6.393,.045,.062,.73);
  rail(0,2.686,-6.68,.665,1.013,.034);
 }
 // 平床に積む履帯式の小型油圧ショベル。ブームとアームは輸送姿勢で折り畳む。
 plant(){
  const fine=this.fine;
  const metal=(...a)=>this.box("solid",0xe0a12a,...a);
  const black=(...a)=>this.box("solid",0x272b30,...a);
  for(const dir of [-1,1]){
   const z=v=>dir*(v-3.426),x=v=>dir*v;
   if(fine){
    for(const s of [-1,1]){
     black(s*.843,1.702,z(0),.425,.671,2.963);
     this.panel("track",s*1.067,1.702,z(0),2.968,.677,s*Math.PI/2);
     for(const d of [-1,1]) this.pipe("solid",0x65452b,[s*.777,1.986,z(1.066*d)],[s*1.204,1.369,z(1.979*d)],.025,5);
    }
    black(0,2.028,z(0),1.574,.201,2.227);
   }else black(0,1.764,z(0),2.073,.801,2.971);
   metal(0,2.386,z(-.208),2.027,.559,2.634);
   black(x(.543),3.193,z(-.228),.94,1.224,1.522);
   if(fine) metal(x(.543),3.838,z(-.228),1.011,.111,1.577);
   if(fine){
    this.box("solid",0x374e5c,x(.543),3.202,z(-.228),.963,1.061,1.408);
    for(const d of [-1,1]) black(x(.987),3.203,z(-.21+.574*d),.097,1.129,.069);
    this.panel("vent",x(-1.025),2.409,z(-.747),.833,.256,-dir*Math.PI/2);
    metal(x(-.531),2.781,z(-.851),.883,.273,1.229);
    this.panel("vent",x(1.028),2.459,z(-.957),.873,.203,dir*Math.PI/2);
    this.panel("vent",0,2.376,z(-1.542),1.502,.173,dir<0?0:Math.PI);
    black(x(.552),2.67,z(-.213),1.031,.064,1.571);
    black(x(.558),3.194,z(.542),.821,1.004,.031);
    this.box("solid",0x456072,x(.558),3.194,z(.562),.755,.92,.021);
    black(x(.986),3.164,z(.236),.105,1.131,.051);
    black(x(-.334),3.842,z(1.492),.432,.132,.184);
   }
   const boom=(a,b,r)=>{
    const [y1,z1]=a,[y2,z2]=b;
    metal(x(-.332),(y1+y2)*.5,z((z1+z2)*.5),.377,r,Math.hypot(z2-z1,y2-y1)+.103,0,-dir*Math.atan2(y2-y1,z2-z1));
   };
   boom([2.55,.292],[3.862,1.522],.43);
   boom([3.862,1.522],[3.371,3.121],.348);
   boom([3.371,3.121],[1.784,2.176],.317);
   if(fine) black(x(-.332),1.69,z(2.11),1.03,.585,.831,0,dir*.166);
   if(fine) for(const s of [-1,1]){
    const a=x(-.332+s*.221);
    this.pipe("solid",0x64625b,[a,2.565,z(1.048)],[a,3.575,z(1.55)],.067,6);
    this.pipe("solid",0x919293,[a,3.689,z(1.872)],[a,2.235,z(2.302)],.042,6);
   }
  }
 }
 trailer(type,slot){
  const first=slot===1,last=slot===3,tip=type==="tip",stock=type==="stock",tank=type==="tank",plant=type==="plant";
  const box=!plant&&!tank;
  const fine=this.fine, steel=0xb4b7b6, black=0x202127, bottom=1.348, height=tip?2.01:stock?3.122:tank?2.289:plant?.128:2.825;
  const top=bottom+height, mid=bottom+height/2;
  const frame=(...args)=>this.box("solid",black,...args);
  const strip=(mat,col,x,y,z,w,h,s)=>this.face(mat,col,[x,y-h/2,z+s*w/2],[x,y-h/2,z-s*w/2],
   [x,y+h/2,z-s*w/2],[x,y+h/2,z+s*w/2]);
  const rail=(...args)=>this.box("solid",steel,...args);
  frame(0,1.158,0,1.17,.323,13.45);
  frame(0,1.279,0,2.52,.16,13.5);
  // 第 1 車はトラクタに直接載せ、2 車目以降は 2 軸のドーリーに載せる。
  if(!first){
   for(const z of [5.04,6.36]) this.axle(z);
   frame(0,.958,5.934,1.31,.217,2.88);
   frame(0,.804,8.302,.19,.185,3.062);
   if(fine) for(const s of [-1,1]) this.pipe("solid",0x38343a,[s*.694,.908,6.67],[0,.81,9.62],.081);
  }
  for(const z of [-5.65,-4.31,-2.97]) this.axle(z);
  const color=type==="container"?[0,0x8d3926,0x24505b,0xa34229][slot]:type==="curtain"?0x324e86:0xffffff;
  if(tank) this.tanker();
  else if(plant) this.plant();
  else this.box("solid",color===0xffffff?(tip?0x787675:0xc3c5c4):color,0,mid,0,2.42,height,13.42);
  if(stock){
   this.panel("gate",0,mid,6.729,2.406,height);
   if(fine){
    for(const x of [-.891,0,.891]) rail(x,mid,6.758,.079,height,.065);
    for(const y of [bottom,mid,top]) rail(0,y,6.766,2.442,.091,.068);
   }
  }
  for(const s of [-1,1]){
   const side=s*Math.PI/2;
   if(box){
    this.panel(type,s*1.217,mid,0,13.42,height,side,color);
    rail(s*1.227,top,0,.084,.109,13.49);
    for(const a of [-6.676,6.676]) rail(s*1.229,mid,a,.095,height,.113);
   }
   rail(s*1.238,bottom,0,.087,.126,13.49);
   for(let k=0;k<7;k++){
    const z=-6.389+k*2.12;
    strip("emis",0xfeb142,s*1.286,1.296,z,.122,.059,s);
    if(fine){
     strip("solid",0xb72b1b,s*1.284,1.36,z+.246,.351,.042,s);
     strip("solid",0xf5eee2,s*1.284,1.36,z+.601,.351,.042,s);
    }
   }
   this.box("rubber",black,s*.948,.62,-6.279,.625,.962,.075);
   if(!fine) continue;
   for(const z of (first?[-4.31]:[-4.31,5.7])){
    rail(s*.952,1.11,z,.69,.069,z<0?4:2.65);
    frame(s*.963,.6,z+(z<0?2.01:-1.34),.59,.942,.057);
   }
   for(const z of [-1.64,2.72]){
    frame(s*.854,.873,z,.167,.671,.196);
    rail(s*.854,.533,z,.298,.059,.35);
   }
   for(const y of [.64,.919]) rail(s*1.104,y,.551,.112,.093,4.289);
   this.box("solid",0x4e5054,s*.848,.867,.5,.559,.567,2.2);
   if(stock){
    rail(s*1.246,mid,0,.072,.133,13.433);
    for(let j=1;j<12;j++) rail(s*1.25,mid,-6.71+j*13.42/12,.075,height,.069);
    for(const z of [-4.486,0,4.486]) for(const d of [-1,1])
     this.box("solid",0x697372,s*1.29,mid+d*.774,z,.032,.081,2.684,0,d*.604);
   }else if(type==="curtain"){
    for(let j=0;j<19;j++) rail(s*1.242,1.592,-6.71+j*13.42/19,.05,.148,.088);
   }else if(type==="container"){
    for(let j=0;j<20;j++) this.box("solid",color,s*1.229,mid,-6.548+j*.671,.053,height,.089);
   }else if(tip){
    for(let j=0;j<11;j++) rail(s*1.25,mid,-6.06+j*1.212,.106,height,.093);
    for(const z of [-5.823,-2.734,1.15,5.699]) frame(s*1.263,1.432,z,.115,.22,.189);
   }else if(box){
    for(let j=0;j<6;j++) rail(s*1.248,1.924,5.817+j*.106,.043,.976,.025);
   }
  }
  // 尾門と実際の最後尾だけに付ける警告板
  if(box) this.panel(stock?"gate":"door",0,mid,-6.724,2.41,height,Math.PI,type==="container"?color:0xffffff);
  frame(0,.927,-6.641,2.48,.304,.194);
  rail(0,.471,-6.682,2.401,.103,.135);
  for(const s of [-1,1]){
   frame(s*.66,.692,-6.609,.107,.59,.124);
   if(!fine) for(let j=0;j<3;j++) this.box("emis",j===2?0xf58017:0xbe1013,s*(.821+j*.149),.946,-6.767,.123,.124,.052);
   this.box("emis",0xbc1713,s*1.133,box?top-.068:1.284,-6.745,.131,.059,.047);
   if(fine&&box){
    for(const x of [.307,.953]) this.pipe("solid",steel,[s*x,bottom,-6.758],[s*x,top,-6.758],.024);
    for(const y of [bottom+.21,mid,top-.21]) rail(s*1.062,y,-6.76,.281,.058,.072);
    rail(s*.449,1.873,-6.799,.341,.042,.035);
    this.box("solid",0xd53414,s*1.136,mid,-6.783,.044,height-.095,.014);
   }
  }
  if(fine){
   for(const s of [-1,1]){
    this.box("rubber",0x282524,s*.984,.281,-6.32,.509,.108,.025);
    this.box("solid",0xb0a089,s*.972,.322,-6.344,.437,.023,.025);
    for(let i=0;i<3;i++){
     const x=s*(.821+i*.149);
     this.pipe("rubber",0x231e1d,[x,.946,-6.79],[x,.946,-6.804],.091,12);
     this.pipe("emis",i===2?0xf58017:0xb11211,[x,.946,-6.806],[x,.946,-6.825],.065,12);
    }
   }
  }
  if(last){
   this.box("solid",black,0,1.54,-6.8,1.689,.37,.098);
   this.panel("warning",0,1.54,-6.858,1.652,.331,Math.PI);
   this.panel("plate",0,.932,-6.773,.42,.16,Math.PI);
  }
  if(fine) for(const z of [-4.48,0,4.48]) contactPatch(this.bs,0,0,z,2.22,4.71);
  else contactPatch(this.bs,0,0,0,1.845,9.68);
 }
}

// 近景だけで使う繰り返し可能な汚れ。R は土の濃淡、G は縦筋、B は砂粒、A は飛沫。
// 色違いの編成でもテクスチャを共有し、走行中の乱数列には触れない。
const TrainSurface={
 mask(){
  if(this.texture) return this.texture;
  const size=256, data=new Uint8Array(size*size*4);
  let seed=571;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const mix=(a,b,k)=>a+(b-a)*k;
  const noise=(w,h)=>{
   const values=Float32Array.from({length:w*h},rand);
   const at=(x,y)=>values[(y%h)*w+x%w];
   return (x,y)=>{
    const u=x*w/size,v=y*h/size,i=Math.floor(u),j=Math.floor(v);
    return mix(mix(at(i,j),at(i+1,j),u-i),mix(at(i,j+1),at(i+1,j+1),u-i),v-j);
   };
  };
  const cloud=noise(6,5),grit=noise(39,42),drip=noise(112,4);
  for(let y=0;y<size;y++) for(let x=0;x<size;x++){
   const i=(y*size+x)*4;
   data[i]=160*cloud(x,y)+95*grit(x,y);
   data[i+1]=255*drip(x,y);
   data[i+2]=255*rand();
   data[i+3]=255*Math.pow(rand(),32);
  }
  const t=new THREE.DataTexture(data,size,size,THREE.RGBAFormat);
  t.wrapS=t.wrapT=THREE.RepeatWrapping;
  t.generateMipmaps=true;t.minFilter=THREE.LinearMipmapLinearFilter;t.magFilter=THREE.LinearFilter;
  t.needsUpdate=true;
  return this.texture=t;
 },
 // 遠景と一般車の共有材質を変更しない。1 編成に各 1 個、全ての荷台で再利用する。
 material(name,base,wear){
  const m=base.clone();
  if(name==="glass") Object.assign(m,{transparent:true,opacity:.53,depthWrite:false,
    metalness:.23,roughness:.08,envMapIntensity:2.35});
  if(name==="chrome") Object.assign(m,{roughness:.13,metalness:.94,envMapIntensity:1.45});
  if(name==="paint") Object.assign(m,{roughness:.215,metalness:.26,envMapIntensity:1.27});
  const skin=name==="skin";
  m.customProgramCacheKey=()=>"train-surface-"+name;
  m.onBeforeCompile=(sh,renderer)=>{
   if(skin){
    base.onBeforeCompile(sh,renderer);
    const [x,y,w,h]=TrainFinish.rects.tread;
    sh.uniforms.treadRect={value:new THREE.Vector4(x,1024-y-h,x+w,1024-y).divideScalar(1024)};
   }
   sh.uniforms.trainWear={value:wear};
   sh.uniforms.trainMask={value:this.mask()};
   // 車体のローカル座標で投影。側面と正面を継ぎ、編成ごとに模様をずらす。
   sh.vertexShader="varying vec3 vTrain;\n"+sh.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
    vTrain=vec3(position.x+position.z,position.y,position.z);
   `);
   sh.fragmentShader="varying vec3 vTrain; uniform sampler2D trainMask; uniform float trainWear;\n"+sh.fragmentShader
   .replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
    float height=vTrain.y;
    vec2 dirtUV=vec2(vTrain.x*.49,height*.58)+trainWear;
    ${skin?`
    float rim=distance(vUv,rimCenter);
    bool tire=vUv.x<0. || rim<.126 || (all(greaterThan(vUv,treadRect.xy)) && all(lessThan(vUv,treadRect.zw)));
    if(tire){
     if(vUv.x>=0.) dirtUV=vUv*6.0;
     height=.78;
     if(vUv.x< -1.5){roughnessFactor=.16;metalnessFactor=.94;}
     else if(rim>.080){roughnessFactor=.87;metalnessFactor=.0;}
     else {roughnessFactor=.3;metalnessFactor=.53;}
    }`:""}
    vec4 grit=texture2D(trainMask,dirtUV);
    float splash=1.-smoothstep(.25,1.98,height);
    float soil=clamp((grit.r-.25)*1.3+.28*grit.g+.28*grit.b+grit.a*1.85,0.,1.6);
    float dirt=trainWear*(.045+.55*splash)*soil;
    ${name==="paint"?`
     diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.46,.375,.293),.065*trainWear*smoothstep(2.,4.,height));
     roughnessFactor+=.075*(grit.b-.45);
    `:""}
    ${skin?`
     if(!tire && height>1.35) dirt+=trainWear*.16*grit.g*(.4+grit.r);
     if(tire && rim>.080) dirt*=.26;
    `:""}
    ${name==="glass"?`
     dirt*=.38;
     if(vTrain.z<4.3 || abs(vTrain.x-vTrain.z)>1.3) diffuseColor.a=.94;
     else {
      float tint=smoothstep(2.86,3.10,height);
      diffuseColor.a+=.18*tint;
      diffuseColor.rgb*=1.-.7*tint;
     }
    `:""}
    ${name==="chrome"?"dirt*=.52;":""}
    dirt=min(.68,dirt);
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.236,.109,.049),dirt);
    metalnessFactor*=1.-dirt;
    roughnessFactor=mix(roughnessFactor,.94,dirt);
   `);
   if(skin) sh.fragmentShader="uniform vec2 rimCenter; uniform vec4 treadRect;\n"+sh.fragmentShader
    .replace("#include <map_fragment>","if(vUv.x>=0.){\n#include <map_fragment>\n}");
   if(name==="chrome"||name==="glass"){
    // 天球の環境光に地平線際の陰と道路の暗さを足す。毎フレームの反射用カメラは不要。
    sh.fragmentShader=sh.fragmentShader.replace("#include <aomap_fragment>",`#include <aomap_fragment>
     vec3 ray=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix);
     float band=1.-smoothstep(.025,.125,abs(ray.y-.022));
     float road=1.-smoothstep(-.38,-.07,ray.y);
     reflectedLight.indirectSpecular*=1.-.68*band-.38*road;
     ${name==="glass"?`
      // 窓越しの車内が暗いときも、空を映す角度でフロントガラスの反射を残す。
      if(vTrain.z>6.25) reflectedLight.indirectSpecular*=mix(1.15,3.3,smoothstep(.12,.64,ray.y));
     `:""}
    `);
   }
  };
  return m;
 }
};

// 実車を参考にしたシルエット。車軸・連結位置は共通。配列の重複で出現頻度を調整する。
const RoadTrain={
 fleet:[
  ["k200","stock"],["fh","tank"],["cab","tip"],["titan","container"],["star","plant"],
  ["fh","curtain"],["star","stock"],["cab","van"],["k200","tank"],["titan","tip"]
 ],
 cache:new Map(),
 chassis:new Map(),
 geometry(type,slot,fine){
  const key=type+slot+(fine?"near":"far")+(PHOTO.use()?"ao":"");
  if(!this.cache.has(key)){
   const builder=new TrainBuilder(fine);
   if(!slot) builder.tractor(type);
   else builder.trailer(type,slot);
   const meshes={};
   if(fine){
    const wheelKey=slot===0?"tractor":slot===1?"single":"dolly";
    if(!this.chassis.has(wheelKey)) this.chassis.set(wheelKey,builder.wheels());
    meshes.wheels=this.chassis.get(wheelKey);
   }
   for(const [name,b] of Object.entries(builder.bs.b)){
    if(b.empty) continue;
    // 泥除け・接地影も車軸配置が同じ荷台で共有する。
    if(slot&&(name==="rubber"||name==="aoblob")){
     const axleKey=name+(slot===1?"3":"5")+(fine?"near":"far");
     if(!this.chassis.has(axleKey)) this.chassis.set(axleKey,b.mesh(null).geometry);
     meshes[name]=this.chassis.get(axleKey);
    }else meshes[name]=b.mesh(null).geometry;
   }
   this.cache.set(key,meshes);
  }
  return this.cache.get(key);
 },
 skin(){
  if(!this.atlas) this.atlas=TrainFinish.texture();
  const mat=new THREE.MeshStandardMaterial({map:this.atlas,vertexColors:true,roughness:.51,metalness:.24,
   polygonOffset:true,polygonOffsetFactor:-.5,polygonOffsetUnits:-1});
  // リムとタイヤ側面の UV のみを左右逆方向に回転。車輪ごとの Mesh や毎フレームの頂点転送を避ける。
  const phase={value:new THREE.Vector2(1,0)};
  const [x,y,w,h]=TrainFinish.rects.rim;
  const center=new THREE.Vector2((x+w/2)/1024,1-(y+h/2)/1024);
  mat.userData.phase=phase;
  mat.onBeforeCompile=shader=>{
   shader.uniforms.trainRoll=phase;
   shader.uniforms.rimCenter={value:center};
   shader.vertexShader="uniform vec2 trainRoll, rimCenter;\n"+shader.vertexShader.replace("#include <uv_vertex>",`#include <uv_vertex>
    vec2 spoke=vUv-rimCenter;
    if(dot(spoke,spoke)<0.0157){
     float c=trainRoll.x, s=trainRoll.y*sign(position.x);
     vUv=rimCenter+mat2(c,-s,s,c)*spoke;
    }`);
  };
  return mat;
 },
 // 一度作った形状を同じ形式の車両で共有。事故で個別に変形した車体は維持する。
 detail(u,fine){
  if(fine===u.fine||u.g.children.some(m=>m.userData._dentOwn)) return;
  const shapes=this.geometry(u.type,u.slot,fine);
  for(const [name,geo] of Object.entries(shapes)){
   const finish=name==="wheels"?"skin":name;
   const def=finish==="skin"?{mat:u.skin,cast:fine}:SceneMats.get(name);
   if(name==="glass"&&!this.glass){
    this.glass=def.mat.clone();
    Object.assign(this.glass,{polygonOffset:true,polygonOffsetFactor:-.4,polygonOffsetUnits:-1});
   }
   let mat=name==="paint"?u.paint:name==="glass"?this.glass:def.mat;
   if(fine&&["paint","chrome","glass","skin","rubber"].includes(finish)){
    const finishes=u.finishes;
    if(!finishes[finish]) finishes[finish]=TrainSurface.material(finish,mat,u.wear);
    mat=finishes[finish];
   }
   if(u.parts[name]){
    u.parts[name].material=mat;
    u.parts[name].castShadow=def.cast;
    continue;
   }
   const m=new THREE.Mesh(geo,mat);
   m.castShadow=def.cast; m.receiveShadow=true;
   m.position.z=u.z; m.updateMatrix(); m.matrixAutoUpdate=false;
   m.userData.roadPart=name;
   u.parts[name]=m; u.g.add(m);
  }
  for(const [name,m] of Object.entries(u.parts)){
   m.visible=!!shapes[name];
   if(m.visible){
    m.geometry=shapes[name];
    m.matrix.makeTranslation(0,0,u.z);
    m.matrixWorldNeedsUpdate=true;
   }
  }
  u.fine=fine;
 },
 range(t,rel,travel=0){
  const level=GFX.key();
  const phase=t.userData.units[0].skin.userData.phase.value;
  const angle=travel/.52;
  phase.set(Math.cos(angle),Math.sin(angle));
  for(const u of t.userData.units){
   const d=Math.abs(rel-u.z);
   // 自動画質が走行中に落ちたときも粗い形状に戻す。
   const threshold=level==="high"?(u.fine?132:108):level==="mid"?(u.fine?56:40):0;
   this.detail(u,d<threshold);
  }
 },
 // 最初のすれ違いで 4 つの詳細形状を一度に生成しないよう、接近中の空き時間に用意。
 prepare(type,cab){
  if(typeof requestIdleCallback==="undefined"||GFX.key()==="low") return;
  if(!this.pending) this.pending=new Set();
  const key=cab+"/"+type;
  if(this.pending.has(key)) return;
  this.pending.add(key);
  let slot=0;
  const next=()=>{
   if(GFX.key()==="low"){ this.pending.delete(key); return; }
   if(slot===0) TrainSurface.mask();
   this.geometry(slot?type:cab,slot,true);
   if(++slot<4) requestIdleCallback(next);
   else this.pending.delete(key);
  };
  requestIdleCallback(next);
 },
 dispose(t){
  const {paint,skin,finishes}=t.userData.units[0];
  for(const mat of Object.values(finishes)) mat.dispose();
  paint.dispose();skin.dispose();
  t.traverse(m=>{ if(m.userData._dentOwn) m.geometry.dispose(); });
 },
 make(){
  const t=new THREE.Group(), units=t.userData.units=[], skin=this.skin();
  t.rotation.order="YXZ";
  // 元の抽選の小数部分を使い、以降の交通の乱数列を変えない。
  const draw=Math.random()*this.fleet.length*6,variant=Math.floor(draw),wear=.48+.64*(draw-variant),finishes={};
  const [cab,type]=this.fleet[Math.floor(variant/6)];
  const paint=SceneMats.get("paint").mat.clone();
  paint.color.copy(linCol([0x991e16,0x123e73,0xe8e4dd,0xbd7119,0x353538,0x164639][variant%6]));
  // 全長 52.96 m。車軸位置は poseRT と共通の全体座標、メッシュは各荷台の中心を基準にする。
  for(let slot=0;slot<=3;slot++){
   const z=slot?-4.5-(slot-1)*16.1:0, g=new THREE.Group();
   const u={slot,z,g,type:slot?type:cab,motion:TrainMotion.state(),parts:{},paint,skin,finishes,wear,
    zF:slot===0?8.1:slot===1?1.9:z+5.7,zR:slot===0?1.9:z-4.31};
   units.push(u); t.add(g); g.matrixAutoUpdate=false;
   this.detail(u,false);
  }
  this.prepare(type,cab);
  if(typeof Glare!=="undefined"){
   Glare.attach(units[0].g,[-.98,.98].map(x=>({p:[x,1.17,9.03],f:[0,0,1],role:"head",s:1.3})));
   Glare.attach(units[3].g,[-.97,.97].map(x=>({p:[x,.946,units[3].z-6.83],f:[0,0,-1],role:"tail"})));
  }
  return t;
 }
};

// 連結点・車軸はワールド座標、車体のばね変位は各車両のローカル座標。
// 周波数、減衰、荷姿による差、空力係数は実測前の推定。走行距離は描画用の実寸 m。
const TrainMotion={
 nose:9.4, tail:-43.56, speed:27,
 oncoming(q){ return q.ow?60:(q.m1||0)+(q.dual?Math.max(2.6,(q.L||3.5)-1.75):2.6); },
 state(){
  return {x:0,z:0,yaw:0,speed:0,frontLat:0,rearLat:0,
   bounce:{x:0,v:0},pitch:{x:0,v:0},roll:{x:0,v:0}};
 },
 // 減衰振動の解析解。フレーム内は目標変位を一定とする。
 spring(p,target,w,dt){
  const a=.56*w,b=Math.sqrt(w*w-a*a),e=Math.exp(-a*dt),c=e*Math.cos(b*dt),s=e*Math.sin(b*dt)/b;
  const y=p.x-target;
  p.x=target+(c+a*s)*y+s*p.v;
  p.v=(c-a*s)*p.v-s*w*w*y;
  return p.x;
 },
 suspension(u,dt,sF,sR,accel,side,roadK){
  const p=u.motion;
  if(!u.fine){ p.active=false; return; }
  if(!p.active){
   for(const d of [p.bounce,p.pitch,p.roll]) d.x=d.v=0;
   p.active=true;
  }
  // YATA と同じ舗装を左右の車輪でサンプルする。荷台は後軸群の中心で近似。
  // 同方向の車両ではローカルの +X が道路の左になる。
  const f=p.frontLat,r=p.rearLat,dx=sF<sR?.99:-.99;
  const fl=Susp.roughAt(sF,f-dx,1,roadK),fr=Susp.roughAt(sF,f+dx,1,roadK);
  const rl=Susp.roughAt(sR,r-dx,1,roadK),rr=Susp.roughAt(sR,r+dx,1,roadK);
  const w=u.slot?8.7:11.4,span=u.zF-u.zR;
  const heave=this.spring(p.bounce,(fl+fr+rl+rr)*.25,w,dt);
  const pitch=this.spring(p.pitch,clamp(((rl+rr-fl-fr)*.5-.022*accel)/span,-.012,.012),w,dt);
  const k=u.type==="stock"?.009:u.slot?.006:.005;
  const roll=this.spring(p.roll,clamp((fr+rr-fl-rl)*.25+k*side,-.036,.036),w*.92,dt);
  // 支点は車軸間の中央、高さ 0.8 m。タイヤと接地影を除いた既存メッシュだけに適用。
  const z=(u.zF+u.zR)*.5;
  this.angles.set(pitch,0,roll,"YXZ");
  this.body.makeRotationFromEuler(this.angles).setPosition(0,.8+heave,z);
  this.body.multiply(this.shift.makeTranslation(0,-.8,u.z-z));
  for(const part of u.g.children){
   const name=part.userData.roadPart;
   if(!name||!part.visible||name==="wheels"||name==="aoblob") continue;
   part.matrix.copy(this.body);
   part.matrixWorldNeedsUpdate=true;
  }
 },
 // 先頭から順に前車のヒッチと直前の後軸を結ぶ。車線変更では後ろの荷台ほど遅れて向きが変わる。
 // 道路を作り直した場合やワープ時は過去の座標を使わない。
 inv:new THREE.Matrix4(),world:new THREE.Matrix4(),shift:new THREE.Matrix4(),body:new THREE.Matrix4(),
 angles:new THREE.Euler(0,0,0,"YXZ"),
 pose(view,mesh,sOf,latOf,dt=0,speed=0){
  const units=mesh.userData.units;
  if(!units) return;
  mesh.updateWorldMatrix(true,false);
  this.inv.copy(mesh.matrixWorld).invert();
  const end=view.road.builtS-view.SEG;
  let prev=null,roadK;
  for(const u of units){
   const sF=clamp(sOf(u.zF),0,end),sR=clamp(sOf(u.zR),0,end);
   const a=view.roadPoint(sF),b=view.roadPoint(sR),la=latOf(a),lb=latOf(b);
   const ca=Math.cos(a.h),sa=Math.sin(a.h),cb=Math.cos(b.h),sb=Math.sin(b.h);
   let x=a.x+ca*la,z=a.z+sa*la;
   const bx=b.x+cb*lb,bz=b.z+sb*lb;
   const length=Math.hypot(x-bx,z-bz);
   const p=u.motion,span=u.zF-u.zR;
   if(!Number.isFinite(length+a.y+b.y)||length<1e-3||length>span*2){
    p.ready=false; prev=null; continue;
   }
   let y=a.y,grade=Math.atan2(b.y-y,length);
   const pin=u.slot>1?u.z+9.62:u.zF;
   if(prev){
    x=prev.x+Math.sin(prev.yaw)*prev.scale*(pin-prev.rear);
    z=prev.z+Math.cos(prev.yaw)*prev.scale*(pin-prev.rear);
    // 前車の後軸からヒッチまでの張り出しを含め、高さも連続させる。
    const pinY=prev.y-prev.slope*(pin-prev.rear);
    grade=Math.asin(clamp((b.y-pinY)/(pin-u.zR),-.3,.3));
    y=pinY+Math.sin(grade)*(pin-u.zF);
   }
   const scale=Math.cos(grade);
   const track=Math.atan2(x-bx,z-bz);
   const follow=p.ready&&dt>=0&&dt<=.25&&Math.hypot(p.x-bx,p.z-bz)<12;
   let yaw=track;
   if(follow){
    const turn=Math.atan2(x-p.x,z-p.z)-track;
    // 急な道路幅の変化でもヒッチを伸ばさず、折れ角の過大な増幅を抑える。
    yaw+=clamp(Math.atan2(Math.sin(turn),Math.cos(turn)),-.105,.105);
   }
   const dx=scale*Math.sin(yaw),dz=scale*Math.cos(yaw);
   x-=dx*(pin-u.zF); z-=dz*(pin-u.zF);
   this.angles.set(grade,yaw,0,"YXZ");
   this.world.makeRotationFromEuler(this.angles).setPosition(x,y,z);
   this.world.multiply(this.shift.makeTranslation(0,0,-u.zF));
   u.g.matrix.multiplyMatrices(this.inv,this.world);
   u.g.matrixWorldNeedsUpdate=true;
   const accel=follow&&dt>0?(speed-p.speed)/dt:0;
   const side=follow&&dt>0?speed*Math.sin(yaw-p.yaw)/dt:0;
   p.slope=Math.sin(grade);p.y=y+p.slope*span;
   p.x=x-dx*span;p.z=z-dz*span;p.yaw=yaw;p.speed=speed;p.rear=u.zR;p.scale=scale;
   p.frontLat=(x-a.x)*ca+(z-a.z)*sa;
   p.rearLat=(p.x-b.x)*cb+(p.z-b.z)*sb;
   p.ready=true;
   if(!follow){
    p.active=false;
    if(u.fine) for(const part of u.g.children){
     if(part.userData.roadPart) part.matrix.makeTranslation(0,0,u.z);
    }
   }
   if(dt>0&&dt<=.25&&typeof Susp!=="undefined"){
    // 近景の全車軸で設定を共有し、遠景では取得しない。
    if(u.fine&&roadK===undefined) roadK=Susp.params().roadK;
    this.suspension(u,dt,sF,sR,accel,side,roadK);
   }
   prev=p;
  }
 },
 // 先頭からの距離にある車体の横位置。追い越しの復帰中も最後尾の位置で風よけを判定する。
 lateral(t,d,fallback){
  const us=t?.userData?.units;
  if(!us) return fallback;
  const z=this.nose-d;
  const u=z>=1.9?us[0]:z>=us[2].z+9.62?us[1]:z>=us[3].z+9.62?us[2]:us[3];
  const p=u.motion;
  return p.ready?p.rearLat+(p.frontLat-p.rearLat)*(z-u.zR)/(u.zF-u.zR):fallback;
 },
 // 風圧の推定。d は車両の鼻先から後方へ測った位置 [m]、gap は右を正とする中心間隔。
 // 旧モデルの対向時の係数 0.104 に合わせた有効面積 0.18 m²。風洞試験の実測値ではない。
 exposure(t){
  const cargo=t?.userData?.units?.[1]?.type;
  return cargo==="plant"?.56:cargo==="stock"?.78:cargo==="tank"?.84:cargo==="tip"?.88:1;
 },
 pulse(x,width){ return Math.exp(-(x*x)/(width*width)); },
 wake(t,d,lat,playerLat,playerV,trainV,rho){
  if(d< -18||d>82) return 0;
  const gap=this.lateral(t,clamp(d,0,this.nose-this.tail),lat)-playerLat;
  const dist=Math.abs(gap);
  if(dist>=14||dist<.01) return 0;
  const rel=trainV-playerV;
  // 並走時もトラック自体の対気速度で空気を押す。後方の風よけは draft() で別に扱う。
  const v2=rel*rel+(trainV>0?.55*trainV*trainV:0);
  const atten=Math.min(1,dist/2)*Math.min(1,(14-dist)/6)*(5/Math.max(3,dist))**2;
  const k=.5*rho*.18*v2*atten;
  // 先頭の押し出し、運転席の後ろの吸引、3 両の側面と連結部、最後尾の後流。
  let side=0;
  for(let j=0;j<3;j++){
   const center=13.9+16.1*j;
   side+=.23*this.pulse(d-center,5.8)-.1*this.pulse(d-center+6.9,2.4);
  }
  const tail=d-(this.nose-this.tail);
  const f=-this.pulse(d+1.8,4.9)+.36*this.pulse(d-6.5,4.5)
   +this.exposure(t)*(side-.26*this.pulse(tail,3.1)+.31*this.pulse(tail-6,6.2));
  return Math.sign(gap)*k*f;
 },
 // 旋回中も荷台ごとの向きで衝突判定。速度の符号は道路の進行方向を正とする。
 colliders(out,t,root,v){
  const us=t.userData.units;
  if(!us||!us.every(u=>u.motion.ready)) return false;
  for(const u of us){
   const p=u.motion;
   const front=u.slot===0?this.nose:u.slot===1?1.9:u.z+9.62;
   const back=u.slot===3?this.tail:u.slot===0?1.9:us[u.slot+1].z+9.62;
   const offset=((front+back)*.5-u.zR)*p.scale;
   out.push({t:2,x:p.x+Math.sin(p.yaw)*offset,z:p.z+Math.cos(p.yaw)*offset,
    h:(v<0?0:Math.PI)-p.yaw,L:front-back,W:2.6,v,kind:"vehicle",m:root});
  }
  return true;
 }
};
