"use strict";
// 豪州の長いボンネットを持つ 6×4 トラクタと 3 連のセミトレーラ。前方は +Z、単位は m。
// 文字・金網・リベットなど輪郭に影響しない細部を 1 枚にまとめる。景観の乱数は使わない。
const TrainFinish={
 rects:{
  van:[4,4,1016,222], tip:[4,234,1016,152], door:[4,394,270,310],
  rim:[282,394,256,256], grille:[546,394,228,286], guard:[782,394,236,176],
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
    const g=c.createRadialGradient(128,128,8,128,128,128);
    ["#918f89","#eeefec","#52575b","#978f83","#e3e1d9","#808185"].forEach((s,i)=>g.addColorStop(i/5,s));
    fill(g,0,0,w,h);
    for(let i=0;i<10;i++){
     const a=i*Math.PI/5, u=Math.cos(a),v=Math.sin(a);
     disc("#eeeae6",128+92*u,130+92*v,16);disc("#282729",128+92*u,128+92*v,15);
     disc("#08090a",128+92*u,127+92*v,12);
     disc("#454447",128+54*u,128+54*v,9);disc("#eee",128+54*u,126+54*v,6);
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
    disc(gradient(0,h,["#f8feff","#7e8794","#fefdf7","#e2e4e2"]),56,56,44);
    disc("#ffffee",56,56,25);
    for(let i=2;i<w;i+=5) fill("#393b452e",i,0,1,h);
   }else if(name==="lamp"){
    fill("#171719",0,0,w,h);
    for(const a of [60,176]){
     fill(gradient(0,h,steel),a-54,4,108,h-8);
     disc("#6b7173",a,48,40);disc("#eaf1f7",a,48,35);disc("#fff",a,48,24);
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
 shell(mat,col,sections){
  const n=this.fine?4:1;
  let prev;
  for(const [y,width,back,front,r] of sections){
   const ring=[];
   for(let j=0;j<4;j++) for(let i=0;i<=n;i++){
    const a=(j+i/n)*Math.PI/2;
    ring.push([(j===0||j===3?1:-1)*(width*.5-r)+r*Math.cos(a),y,(j<2?front-r:back+r)+r*Math.sin(a)]);
   }
   if(prev) for(let j=0;j<ring.length;j++){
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
     else this.face(mat,col,p(x1,r1,i),p(x1,r1,i+1),p(x2,r2,i+1),r2?p(x2,r2,i):null);
    }
   };
   const inner=steer?.93:.62;
   if(fine){
    strip("rubber",0x121111,inner,0,inner,.52);
    if(!steer){
     strip("rubber",black,inner,.52,.902,.52);
     strip("rubber",0x100f0f,.902,.52,.954,.52);
    }
    strip("rubber",black,steer?inner:.954,.52,1.191,.52);
    strip("rubber",0x292626,1.191,.52,1.236,.489);
    strip("rubber",black,1.236,.489,1.246,.325);
    strip("chrome",steel,1.246,.325,1.229,.295);
    const batch=this.bs.get("skin"),[u,v,w,h]=TrainFinish.rects.rim;
    for(let j=0;j<n;j++) for(const i of [-1,j,j+1]){
     const a=i<0?0:Math.cos(i*2*Math.PI/n), b=i<0?0:Math.sin(i*2*Math.PI/n);
     batch.p.push(s*1.229,.52+b*.295,z-s*a*.295);
     batch.n.push(s,0,0);batch.c.push(1,1,1);
     batch.uv.push((u+(1+a)*w/2)/1024,1-(v+(1-b)*h/2)/1024);
    }
    const hub=steer?.087:.109;
    this.pipe("chrome",steel,[s*1.225,.52,z],[s*1.298,.52,z],hub,10);
    contactPatch(this.bs,s*1.04,0,z,.55,.83);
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
   [3.19,2.08,4.24,6.29,.16],[3.31,1.96,4.24,6.21,.17]]);
  this.shell("paint",white,[[1.26,2.35,2.9,4.59,.12],[3.27,2.35,2.9,4.59,.16],
   [3.71,2.22,2.94,4.37,.21],[3.92,1.95,3.05,4.16,.22],[3.98,1.6,3.19,4.01,.21]]);
  // 二分割フロントガラス、サンバイザーと上部の車幅灯
  dark(0,2.738,6.418,1.993,.814,.041,0,-.225);
  for(const s of [-1,1]){
   const glass=this.bs.get("glass");
   const start=glass.c.length;
   this.box("glass",blue,s*.482,2.743,6.453,.932,.731,.018,0,-.225);
   // バイザーの下の濃い帯と、路面が映る下辺の色差。
   for(let j=start;j<glass.c.length;j+=3){
    const k=.55+1.55*(glass.p[j+1]-2.37);
    for(let l=0;l<3;l++) glass.c[j+l]*=k;
   }
   if(fine){
    this.box("glass",0x0d1721,s*.482,3.048,6.398,.93,.098,.018,0,-.225);
    trim(s*.507,2.339,6.529,.964,.025,.027);
   }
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
   dark(s*1.081,2.73,5.418,.045,.846,1.415,0,0,s*.064);
   this.box("glass",blue,s*1.11,2.733,5.416,.015,.778,1.334,0,0,s*.064);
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
   this.pipe("rubber",black,[s*.098,2.41,6.538],[s*.82,2.46,6.521],.015);
   this.pipe("rubber",black,[s*.893,2.32,6.548],[s*.36,2.436,6.537],.013);
   for(const a of [3.53,4.009,4.932]){
    this.pipe("rubber",0x313334,[s*.904,.817,a-.013],[s*.904,.817,a+.079],.38,20);
    tank(a,a+.066,.389);
   }
   for(const z of [4.748,6.007]) dark(s*1.092,1.819,z,.012,.927,.012);
   dark(s*1.098,2.195,5.376,.011,.016,1.23);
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
  contactPatch(this.bs,0,0,5.01,1.73,6.236);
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
  contactPatch(this.bs,0,0,0,1.845,9.68);
 }
}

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
  // リムの UV のみを左右逆方向に回転。車輪ごとの Mesh や毎フレームの頂点転送を避ける。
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
   if(u.parts[name]) continue;
   const mapped=name==="skin", def=mapped?{mat:u.skin,cast:false}:SceneMats.get(name);
   if(name==="glass"&&!this.glass){
    this.glass=def.mat.clone();
    Object.assign(this.glass,{polygonOffset:true,polygonOffsetFactor:-.4,polygonOffsetUnits:-1});
   }
   const m=new THREE.Mesh(geo,name==="paint"?u.paint:name==="glass"?this.glass:def.mat);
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
   this.geometry(slot?type:"cab",slot,true);
   if(++slot<4) requestIdleCallback(next);
   else this.pending.delete(type);
  };
  requestIdleCallback(next);
 },
 dispose(t){
  const {paint,skin}=t.userData.units[0];
  paint.dispose();skin.dispose();
  t.traverse(m=>{ if(m.userData._dentOwn) m.geometry.dispose(); });
 },
 make(){
  const t=new THREE.Group(), units=t.userData.units=[], skin=this.skin();
  t.rotation.order="YXZ";
  const variant=Math.floor(Math.random()*12);
  const paint=SceneMats.get("paint").mat.clone();
  paint.color.copy(linCol([0x991e16,0x123e73,0xe8e4dd,0xbd7119,0x353538,0x164639][variant%6]));
  // 全長 52.96 m。車軸位置は poseRT と共通の全体座標、メッシュは各荷台の中心を基準にする。
  const type=variant<6?"tip":"van";
  for(let slot=0;slot<=3;slot++){
   const z=slot?-4.5-(slot-1)*16.1:0, g=new THREE.Group();
   const u={slot,z,g,type:slot?type:"cab",parts:{},paint,skin,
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
