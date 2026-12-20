"use strict";
// 豪州の長いボンネットを持つ 6×4 トラクタと 3 連のセミトレーラ。前方は +Z、単位は m。
// 文字・金網・リベットなど輪郭に影響しない細部を 1 枚にまとめる。景観の乱数は使わない。
const TrainFinish={
 rects:{
  van:[4,4,1016,222], tip:[4,234,1016,152], door:[4,394,270,310],
  rim:[282,394,256,256], tread:[282,658,256,48], grille:[546,394,228,286], guard:[782,394,236,176],
  lamp:[782,578,236,96], warning:[4,714,608,112], plate:[620,714,232,96], spot:[870,714,112,112],
  stripe:[4,836,1016,100], vent:[4,944,504,72], step:[516,944,504,72]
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
   if(name==="van"||name==="tip"||name==="door"){
    const tip=name==="tip";
    fill(gradient(0,h,tip?["#545658","#b6b9be","#8e9190","#555250"]:["#9a9d9c","#eaece8","#f8f8f2","#e6e3dc","#b8b0a3"]),0,0,w,h);
    if(name==="van") for(let j=4;j<h;j+=5){
     fill("#00000029",0,j,w,1); fill("#ffffff88",0,j+1,w,1);
    }
    // リブは遠くで立体の稜線が細くなっても陰影を残す。
    if(tip) for(let i=0;i<11;i++){
     const k=50+i*91.8;
     fill("#19151355",k-4,0,12,h);fill("#eee9e282",k-2,0,5,h);
    }
    for(let k=0;k<w;k+=tip?112:68){
     fill("#00000030",k,0,1,h); fill("#ffffff90",k+1,0,1,h);
     for(let j=6;j<h;j+=9) disc("#30353770",k+3,j,.86);
    }
    for(let j=0;j<950;j++){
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
    contactPatch(this.bs,s*(steer?1.07:.93),0,z,steer?.49:.66,.88);
    contactPatch(this.bs,s*(steer?1.07:.93),0,z,steer?.32:.52,.37);
   }else{
    strip("rubber",black,inner,.52,1.23,.52);
    strip("rubber",black,1.23,.52,1.23,.31);
    strip("solid",0xa5a4a1,1.23,.31,1.23,0);
   }
  }
 }
 tractor(){
  const white=0xffffff, chrome=0xe0e4e5, black=0x17191e, blue=0x233849, fine=this.fine;
  const trim=(...args)=>this.box("chrome",chrome,...args);
  const tube=(a,b,r=.035)=>this.pipe("chrome",chrome,a,b,r,10);
  const dark=(...args)=>this.box("rubber",black,...args);
  dark(0,.915,4.85,1.02,.34,8.78);
  dark(0,1.157,1.9,1.12,.155,1.06);
  for(const z of [1.2,2.6,8.1]) this.axle(z,z>7);
  // ボンネット、キャブ、ハイルーフの寝台
  this.shell("paint",white,[[1.02,1.53,6.12,8.8,.12],[1.94,1.46,6.12,8.8,.135],
   [2.075,1.34,6.13,8.76,.18],[2.125,1.13,6.13,8.69,.15]]);
  this.shell("paint",white,[[1.21,2.15,4.24,6.5,.14],[2.27,2.2,4.24,6.5,.13],
   [3.19,2.08,4.24,6.29,.16],[3.31,1.96,4.24,6.21,.17]],true);
  this.shell("paint",white,[[1.26,2.35,2.9,4.59,.12],[3.27,2.35,2.9,4.59,.16],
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
   // フェンダーはタイヤの円弧に沿って前端へ巻き込む。
   const z=8.1;
   const f=(a,r,x)=>[s*x,.52+r*Math.sin(a),z+r*Math.cos(a)];
   const n=fine?16:6;
   for(let j=0;j<n;j++){
    const a=Math.PI*j/n,b=Math.PI*(j+1)/n;
    const sideFace=(mat,col,p,q,r,t)=>s>0?this.face(mat,col,p,q,r,t):this.face(mat,col,t,r,q,p);
    sideFace("paint",white,f(a,.584,1.282),f(b,.584,1.282),f(b,.759,1.282),f(a,.759,1.282));
    sideFace("paint",white,f(a,.759,1.282),f(b,.759,1.282),f(b,.759,.65),f(a,.759,.65));
    sideFace("rubber",black,f(a,.584,.65),f(b,.584,.65),f(b,.584,1.282),f(a,.584,1.282));
   }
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
  trim(0,1.435,8.819,1.356,1.369,.088);

  this.panel("grille",0,1.45,8.905,1.204,1.197);
  if(fine){
   for(let k=-6;k<=6;k++) trim(.095*k,1.449,8.951,.018,1.201,.044);
   trim(0,2.093,8.978,.109,.172,.031);
   this.box("solid",0xa71f18,0,2.094,9.004,.092,.146,.017);
   trim(0,2.143,7.49,.032,.026,2.324);
  }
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
 trailer(tip,first,last){
  const fine=this.fine, steel=0xb4b7b6, black=0x202127, bottom=1.348, height=tip?2.01:2.825;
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
  this.box("solid",tip?0x787675:0xc3c5c4,0,mid,0,2.42,height,13.42);
  for(const s of [-1,1]){
   const side=s*Math.PI/2;
   this.panel(tip?"tip":"van",s*1.217,mid,0,13.42,height,side);
   rail(s*1.227,top,0,.084,.109,13.49);
   rail(s*1.238,bottom,0,.087,.126,13.49);
   for(const a of [-6.676,6.676]) rail(s*1.229,mid,a,.095,height,.113);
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
   if(tip){
    for(let j=0;j<11;j++) rail(s*1.25,mid,-6.06+j*1.212,.106,height,.093);
    for(const z of [-5.823,-2.734,1.15,5.699]) frame(s*1.263,1.432,z,.115,.22,.189);
   }else{
    for(let j=0;j<6;j++) rail(s*1.248,1.924,5.817+j*.106,.043,.976,.025);
   }
  }
  // 尾門と実際の最後尾だけに付ける警告板
  this.panel("door",0,mid,-6.724,2.41,height,Math.PI);
  frame(0,.927,-6.641,2.48,.304,.194);
  rail(0,.471,-6.682,2.401,.103,.135);
  for(const s of [-1,1]){
   frame(s*.66,.692,-6.609,.107,.59,.124);
   if(!fine) for(let j=0;j<3;j++) this.box("emis",j===2?0xf58017:0xbe1013,s*(.821+j*.149),.946,-6.767,.123,.124,.052);
   this.box("emis",0xbc1713,s*1.133,top-.068,-6.745,.131,.059,.047);
   if(fine){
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
    bool tire=rim<.126 || (all(greaterThan(vUv,treadRect.xy)) && all(lessThan(vUv,treadRect.zw)));
    if(tire){
     dirtUV=vUv*6.0;
     height=.78;
     if(rim>.080){roughnessFactor=.87;metalnessFactor=.0;}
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
   if(skin) sh.fragmentShader="uniform vec2 rimCenter; uniform vec4 treadRect;\n"+sh.fragmentShader;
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

const RoadTrain={
 cache:new Map(),
 geometry(type,slot,fine){
  const key=type+slot+(fine?"near":"far")+(PHOTO.use()?"ao":"");
  if(!this.cache.has(key)){
   const builder=new TrainBuilder(fine);
   if(!slot) builder.tractor();
   else builder.trailer(type==="tip",slot===1,slot===3);
   const meshes={};
   for(const [name,b] of Object.entries(builder.bs.b)){
    if(!b.empty) meshes[name]=b.mesh(null).geometry;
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
   const def=name==="skin"?{mat:u.skin,cast:fine}:SceneMats.get(name);
   if(name==="glass"&&!this.glass){
    this.glass=def.mat.clone();
    Object.assign(this.glass,{polygonOffset:true,polygonOffsetFactor:-.4,polygonOffsetUnits:-1});
   }
   let mat=name==="paint"?u.paint:name==="glass"?this.glass:def.mat;
   if(fine&&["paint","chrome","glass","skin","rubber"].includes(name)){
    const finishes=u.finishes;
    if(!finishes[name]) finishes[name]=TrainSurface.material(name,mat,u.wear);
    mat=finishes[name];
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
   if(m.visible) m.geometry=shapes[name];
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
 prepare(type){
  if(typeof requestIdleCallback==="undefined"||GFX.key()==="low") return;
  if(!this.pending) this.pending=new Set();
  if(this.pending.has(type)) return;
  this.pending.add(type);
  let slot=0;
  const next=()=>{
   if(GFX.key()==="low"){ this.pending.delete(type); return; }
   if(slot===0) TrainSurface.mask();
   this.geometry(slot?type:"cab",slot,true);
   if(++slot<4) requestIdleCallback(next);
   else this.pending.delete(type);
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
  const draw=Math.random()*12,variant=Math.floor(draw),wear=.48+.64*(draw-variant),finishes={};
  const paint=SceneMats.get("paint").mat.clone();
  paint.color.copy(linCol([0x991e16,0x123e73,0xe8e4dd,0xbd7119,0x353538,0x164639][variant%6]));
  // 全長 52.96 m。車軸位置は poseRT と共通の全体座標、メッシュは各荷台の中心を基準にする。
  const type=variant<6?"tip":"van";
  for(let slot=0;slot<=3;slot++){
   const z=slot?-4.5-(slot-1)*16.1:0, g=new THREE.Group();
   const u={slot,z,g,type:slot?type:"cab",parts:{},paint,skin,finishes,wear,
    zF:slot===0?8.1:slot===1?1.9:z+5.7,zR:slot===0?1.9:z-4.31};
   units.push(u); t.add(g); g.matrixAutoUpdate=false;
   this.detail(u,false);
  }
  this.prepare(type);
  if(typeof Glare!=="undefined"){
   Glare.attach(units[0].g,[-.98,.98].map(x=>({p:[x,1.17,9.03],f:[0,0,1],role:"head",s:1.3})));
   Glare.attach(units[3].g,[-.97,.97].map(x=>({p:[x,.946,units[3].z-6.83],f:[0,0,-1],role:"tail"})));
  }
  return t;
 }
};
