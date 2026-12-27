"use strict";
/* YATA 61 の伴走車。実走写真と KA4 前期型の外観を参考にした近似形状。
   参考 https://en.wikipedia.org/wiki/Kia_Carnival#Fourth_generation_(KA4;_2020)
   単位 m、前方 -Z。窓下と軸の位置は RoadVehicles.specs の遠近共通値を使う。 */
function buildCarnival(spec,bs,fine,quad,box){
 const {L,W,H,r,belt,axles,cab:[front,back,rf,rb]}=spec, end=L/2, top=RoadVehicles.windowTop(spec);
 const paint=bs.get("paint"), glass=bs.get("glass"), trim=bs.get("trim");
 const head=bs.get("head"), tail=bs.get("tail"), haz=bs.get("haz"), beacon=bs.get("beacon");
 const white=0xffffff, black=0x11151a, rubber=0x23272a, bright=0xc6cdd1, steel=0x868f96;
 const mix=(a,b,t)=>a+(b-a)*t, clamp=t=>Math.max(0,Math.min(t,1));
 const steps=n=>Array.from({length:n+1},(_,i)=>i/n);
 const bar=(c,...a)=>box(trim,c,...a);
 // 2 本の輪郭を張る。原点に向かって狭まる面でも同じ頂点を共有する。
 function band(b,c,dir,ts,at){
  let a=at(ts[0],0),d=at(ts[0],1);
  for(let i=1;i<ts.length;i++){
   const e=at(ts[i],0),f=at(ts[i],1);
   quad(b,c,dir,a,e,f,d);a=e;d=f;
  }
 }
 function sides(){
  const lip=r+.047, sill=.188;
  const cuts=[[-end,sill]];
  for(const z of axles){
   cuts.push([z-lip-.034,sill]);
   for(const t of steps(fine?16:4))cuts.push([z-lip*Math.cos(t*Math.PI),r+lip*Math.sin(t*Math.PI)]);
   cuts.push([z+lip+.034,sill]);
  }
  cuts.push([end,sill]);
  for(const sign of [-1,1])for(const a of fine?[.24,.48,.68,.83,.94,.99]:[.76])
   cuts.push([sign*(end-.38+.38*a),sill]);
  for(const z of fine?[front,-.86,-.55,.1,.73,back]:[front,back]){
   // フードの端は前輪の上。追加断面にも同じ円弧を使う。
   const d=Math.min(...axles.map(a=>Math.abs(a-z)));
   cuts.push([z,d<lip?r+Math.sqrt(lip*lip-d*d):sill]);
  }
  cuts.sort((a,b)=>a[0]-b[0]);
  // 下端、サイドシル、ドア下の逆反り、ショルダーとフード端。
  const levels=fine?[0,.096,.145,.191,.25,.32,.54,.82,.902,.96,1]:[0,.14,.86,1];
  for(const sd of [-1,1]){
   let prev;
   for(const [z,low] of cuts){
    const y0=low+(low===sill?.061*clamp((Math.abs(z)-2.17)/.41):0);
    const line=levels.map(t=>{
     const y=mix(y0,upper(z),t), flared=low>sill?.024*(1-t)**2:0;
     return [sd*(widthAt(z,y)+flared),y,z];
    });
    if(prev){
     for(let j=1;j<line.length;j++){
      const edge=j===1, shade=edge?rubber:fine&&j===2?0xc8c9ca:white;
      const start=paint.c.length;
      quad(edge?trim:paint,shade,sd,prev[j-1],line[j-1],line[j],prev[j]);
      // 下向きのプレス面の遮蔽。環境マップを省く端末でもドア下の逆反りを残す。
      if(fine&&!edge)for(let k=start;k<paint.c.length;k+=3){
       const y=paint.p[k+1], v=1-.2*Math.exp(-(((y-.413)/.115)**2))-.074*Math.exp(-(((y-.992)/.046)**2));
       paint.c[k]*=v;paint.c[k+1]*=v;paint.c[k+2]*=v;
      }
     }
     const a=prev[0],b=line[0], inset=p=>[sd*.681,p[1],p[2]], down=p=>[sd*.681,.2,p[2]];
     if(fine||Math.max(a[1],b[1])>=r)quad(trim,black,-2,a,b,inset(b),inset(a));
     if(Math.max(a[1],b[1])>=r)quad(trim,black,sd,inset(a),inset(b),down(b),down(a));
    }
    if(z===-end||z===end){
     const face=Math.sign(z), mid=p=>[0,p[1],p[2]];
     for(let j=1;j<line.length;j++)
      quad(j===1?trim:paint,j===1?rubber:white,3*face,line[j-1],line[j],mid(line[j]),mid(line[j-1]));
    }
    prev=line;
   }
  }
  bar(black,0,.244,0,1.43,.09,4.87);
  // フードの長手プレスとフェンダーの折り返し。
  for(const face of [-1,1]){
   const rows=cuts.filter(([z])=>face<0?z<=front:z>=back);
   const across=fine?[0,.46,.68,.73,.78,.91,1]:[0,.73,1];
   for(const sd of [-1,1])for(let i=1;i<rows.length;i++){
    band(paint,white,2,across,(x,j)=>{
     const z=rows[i+j-1][0], t=clamp((front-z)/(front+end)), y=upper(z);
     const press=x===.73?.027:x===.78?.019:0;
     return [sd*widthAt(z,y)*x,y+(face<0?Math.sin(Math.PI*t*.88)*(.029*(1-x*x)+press):0),z];
    });
   }
  }
 }
 const upper=z=>belt-.143*clamp((front-z)/(front+end));
 const widthAt=(z,y)=>{
  const t=clamp((y-.19)/(upper(z)-.19)), u=clamp((Math.abs(z)-(end-.38))/.38);
  const curve=.312*(1-Math.sqrt(Math.max(0,1-u*u)));
  const flare=Math.max(...axles.map(a=>clamp(1-Math.abs(a-z)/.67)));
  const w=W/2-.072*(1-t)**4-.017*Math.sin(t*Math.PI)**2-.053*t**15
    +.012*flare*Math.sin(Math.PI*t)-.018*Math.exp(-((t-.23)**2)/.005);
  return mix(w,.972,clamp((Math.abs(z)-2.05)/.145))-curve;

 };
 sides();
 const sill=widthAt(0,belt), crown=.837;
 // 側窓の下縁をボディと合わせ、黒い D ピラーをバックライトへ回り込ませる。
 function cabin(){
  const roofEdge=t=>mix(sill,crown,t)+.017*Math.sin(Math.PI*t);
  const uRows=fine?[0,.065,.38,.78,.952,1]:[0,1];
  const edge=(face,t)=>mix(face<0?front:back,face<0?rf:rb,t);
  for(const sd of [-1,1]){
   const pt=(z,t,raise=0)=>[sd*(roofEdge(t)+raise+clamp((z-2.03)/.43)*clamp(1-t*3)*(widthAt(z,belt)-sill)),mix(belt,top,t),z];
   function post(b,col,a,d,e,f,offset=0){
    band(b,col,sd,uRows,(t,j)=>pt(mix(j?d:a,j?f:e,t),t,offset));
   }
   post(paint,white,front,front+.079,rf,rf+.08);
   post(glass,0x27353e,front+.079,.016,rf+.08,-.035);
   post(trim,black,.016,.134,-.035,.092);
   post(glass,0x14222c,.134,1.208,.092,1.09);
   post(trim,black,1.208,1.304,1.09,1.195);
   post(glass,0x192832,1.304,back-.16,1.195,rb-.157);
   post(trim,black,back-.16,back,rb-.157,rb);
   // 銀色の C ピラー。後端で下に広がり、上のモールへつながる。
   const coords=[[0,1.225,1.69],[.033,1.226,1.53],[.1,1.22,1.442],[.24,1.206,1.398],[.88,1.13,1.292],[1,1.061,1.274]];
   band(trim,bright,sd,coords,([t,a,b],j)=>pt(j?b:a,t,.009));
   for(const [a,b,col] of [[0,.038,black],[.942,1,black],[.979,1,bright]]){
    const near=t=>edge(-1,t)+.075;
    quad(trim,col,sd,pt(near(a),a,.012),pt(edge(1,a),a,.012),pt(edge(1,b),b,.012),pt(near(b),b,.012));
   }
   if(!fine)continue;
   post(trim,black,front+.078,front+.111,rf+.075,rf+.108,.006);
   post(trim,black,-1.098,-1.074,-.48,-.456,.006);
   // 反対側のガラス越しの暗い内装。側面の内向き法線。
   quad(trim,0x222428,-sd,pt(front,0,-.05),pt(back,0,-.05),pt(rb,1,-.05),pt(rf,1,-.05));
   bar(steel,sd*.737,H+.001,.811,.046,.045,2.52);
   for(const z of [-.399,.779,2.018])bar(black,sd*.737,H-.027,z,.071,.063,.154);
  }
  // リア中央はステッカーのため平面。フロントはわずかに両端を寝かせる。
  for(const face of [-1,1]){
   const at=(x,t,lift=0)=>[x*(roofEdge(t)+(face>0?clamp(1-t*3)*(widthAt(edge(1,t),belt)-sill)*clamp((edge(1,t)-2.03)/.43):0)),mix(belt,top,t),edge(face,t)+face*lift-
      (face<0?.049*(1-x*x)*Math.sin(t*Math.PI):0)];
   for(const sd of [-1,1]){
    const cols=fine?[0,.33,.65,.91,1]:[0,.91,1];
    for(let i=1;i<cols.length;i++)band(i===cols.length-1?trim:glass,i===cols.length-1?black:face<0?0x364958:0x1e303b,face*3,uRows,
     (t,j)=>at(sd*cols[i-1+j],t));
    for(const [a,b] of [[0,.055],[.936,1]])
     band(trim,black,face*3,cols,(x,j)=>at(sd*x,j?b:a,.004));
    if(fine)quad(trim,0x191d21,-face*3,at(0,0,-.125),at(sd,0,-.125),at(sd,1,-.125),at(0,1,-.125));
   }
  }
  // ルーフの角に丸みをつける。前後端はウインドウ上端に合わせる。
  const roof=fine?[[0,0,0],[.018,.037,.016],[.055,.058,.055],[.125,.069,.095],[.27,.077,.13],[crown,H-top,.14]]
                  :[[0,0,0],[.088,.064,.09],[crown,H-top,.14]];
  for(const sd of [-1,1]){
   const point=([dx,y,dz],j)=>[sd*(crown-dx),top+y,j?rb-dz:rf+dz];
   band(paint,white,2,roof,point);
   for(const face of [-1,1])band(paint,white,3*face,roof,(v,j)=>{
    const p=point(v,face>0);
    return j?p:[p[0],top,edge(face,1)];
   });
  }
  // スポイラー、上部制動灯、ルーフ上の回転灯。
  bar(black,0,top-.005,rb+.066,1.66,.045,.171);
  box(paint,white,0,top+.03,rb+.049,1.68,.045,.195);
  box(tail,white,0,top+.004,rb+.156,.534,.018,.009);
  trim.add(tpl(fine?"cyl12":"cyl5"),M4(0,H-.008,.5,.114,.058,.114),linCol(black));
  beacon.add(tpl(fine?"cyl12":"cyl5"),M4(0,H+.05,.5,.081,.143,.081),linCol(white));
  if(fine){
   for(const y of [.063,.105,.148,.181])trim.add(tpl("cyl12"),M4(0,H+y,.5,.082,.006,.082),linCol(0xc45717));
   beacon.add(tpl("ico1"),M4(0,H+.186,.5,.081,.019,.081),linCol(0xffdfa3));
   bar(black,0,belt+.049,back-.009,.66,.019,.022);
   bar(black,.232,belt+.048,back-.005,.201,.038,.027);
   for(const sd of [-1,1]){
    bar(black,sd*.419,1.255,-.38,.474,.352,.148);
    bar(0x3a3e3f,sd*.419,1.506,-.386,.223,.195,.126);
   }
   bar(black,0,1.533,-.674,.256,.071,.074);
  }
 }
 cabin();
 // 前後の加飾をバンパー角に沿って回り込ませる。中央は平らな取付面を残す。
 function panel(face,b,col,points,depth){
  const at=([x,y])=>{
   const u=clamp((Math.abs(x)-.66)/.312);
   return [x,y,face*(end+depth-.38*(1-Math.sqrt(1-u*u)))];
  };
  const profile=[points[0]];
  for(let i=1;i<points.length;i++){
   const a=points[i-1],p=points[i], n=fine&&Math.abs(p[0])>.67?Math.ceil(Math.abs(p[0]-a[0])/.039):1;
   for(let j=1;j<=n;j++)profile.push(a.map((v,k)=>mix(v,p[k],j/n)));
  }
  band(b,col,face*3,profile,([x,y,h],j)=>at([x,j?h:y]));
 }
 function plate(face,y){
  const z=face*(end+.035);
  bar(black,0,y,z,.396,.153,.022);
  bar(0xd7dddc,0,y,z+face*.013,.37,.133,.008);
  if(!fine)return;
  bar(0x273d54,0,y+.053,z+face*.019,.36,.015,.004);
  // 架空の登録番号。字画は既存のトリムと同じバッチにまとめる。
  for(const [j,bits] of [109,62,55,125,6].entries()){
   const x=(j-2)*.059+(j>=3?.01:-.01);
   for(const [i,[a,h,w,d]] of [[0,1,4,1],[2,.5,1,4],[2,-.5,1,4],[0,-1,4,1],[-2,-.5,1,4],[-2,.5,1,4],[0,0,4,1]].entries()){
    if(!(bits&(1<<i)))continue;
    const u=face*(x+a*.009),v=y-.005+h*.035, z1=z+face*.021;
    quad(trim,0x25354b,3*face,[u-w*.005,v-d*.0045,z1],[u+w*.005,v-d*.0045,z1],
     [u+w*.005,v+d*.0045,z1],[u-w*.005,v+d*.0045,z1]);
   }
  }
 }
 function badge(face,y,metal){
  // 細い斜線でつないだエンブレム。
  const at=(x,h)=>[face*x,y+h,face*(end+.047)];
  for(const [x,a,u,b] of [[-.087,-.016,-.087,.017],[-.087,.017,-.035,-.015],[-.035,-.015,-.035,.017],
    [-.035,.017,.012,-.016],[.012,-.016,.012,.017],[.012,.017,.062,-.016],[.075,.017,.05,-.004]]){
   const len=Math.hypot(u-x,b-a),dx=.004*(b-a)/len,dy=.004*(x-u)/len;
   quad(trim,metal,3*face,at(x-dx,a-dy),at(x+dx,a+dy),at(u+dx,b+dy),at(u-dx,b-dy));
  }
 }
 const hy=.877,ty=1.031,lampX=.774;
 function fascia(){
  for(const sd of [-1,1]){
   const nose=(b,c,ps,d)=>panel(-1,b,c,ps.map(([x,y,h])=>[sd*x,y,h]),d);
   const rear=(b,c,ps,d)=>panel(1,b,c,ps.map(([x,y,h])=>[sd*x,y,h]),d);
   nose(trim,steel,[[0,.602,.966],[.16,.587,.97],[.476,.595,.967],[.536,.63,.968],[.677,.953,.969]],.009);
   nose(trim,black,[[0,.628,.945],[.16,.609,.949],[.47,.619,.948],[.52,.669,.949],[.645,.943,.949]],.015);
   nose(trim,black,[[.546,.763,.962],[.67,.774,.964],[.755,.795,.956],[.828,.83,.945],[.873,.883,.927]],.013);
   nose(head,0xd0e3ec,[[.512,.678,.715],[.572,.789,.807],[.674,.804,.821],[.76,.826,.845],[.854,.882,.895]],.024);
   nose(haz,white,[[.783,.858,.927],[.818,.863,.925],[.846,.895,.919]],.025);
   nose(trim,rubber,[[0,.246,.48],[.475,.246,.481],[.585,.251,.412],[.653,.252,.377],[.781,.27,.38],[.892,.289,.369]],.014);
   nose(trim,0x0c1016,[[0,.342,.471],[.485,.342,.463],[.578,.343,.365]],.019);
   nose(trim,bright,[[0,.254,.309],[.523,.254,.322],[.622,.3,.354],[.779,.337,.354]],.02);
   nose(trim,black,[[.628,.365,.4],[.652,.35,.535],[.733,.358,.541],[.799,.361,.535],[.851,.364,.387]],.018);
   // テールゲートの一文字灯、下側の反射器と銀色のアンダーガード。
   rear(trim,0x361419,[[0,.987,1.096],[.41,.976,1.096],[.535,.958,1.098],[.68,.96,1.096],[.8,.97,1.078],[.89,.997,1.051]],.011);
   rear(tail,white,[[.118,1.05,1.076],[.465,1.05,1.076],[.577,1.024,1.068],[.687,1.024,1.069],[.784,1.03,1.067],[.868,1.03,1.043]],.018);
   rear(haz,white,[[.577,.979,1.006],[.689,.981,1.01],[.766,.99,1.01]],.021);
   rear(trim,bright,[[0,1.103,1.119],[.52,1.104,1.12],[.7,1.104,1.12],[.826,1.086,1.101]],.01);
   rear(trim,rubber,[[0,.236,.448],[.49,.241,.439],[.631,.255,.487],[.752,.254,.503],[.86,.274,.477],[.929,.303,.408]],.008);
   rear(trim,steel,[[0,.262,.343],[.495,.265,.35],[.569,.269,.378],[.693,.335,.385],[.76,.366,.374]],.018);
   rear(trim,0xa91d21,[[.556,.427,.439],[.643,.416,.463],[.758,.417,.469],[.821,.439,.454]],.022);
   if(!fine){
    for(let i=0;i<6;i++){
     const x=.043+i*.077;
     nose(trim,steel,[[x,.646,.93],[x+.014,.646,.93]],.026);
    }
    continue;
   }
   for(let i=0;i<9;i++){
    const x=.026+i*.061, y=.632+.077*Math.max(0,i-6);
    nose(trim,0x465058,[[x-.011,y,.934],[x+.012,y-.011,.934]],.026);
    quad(trim,0x89939a,-3,[sd*(x-.009),y,-end-.028],[sd*(x+.002),y,-end-.028],
     [sd*(x+.027),.93,-end-.028],[sd*(x+.021),.93,-end-.028]);
   }
   for(let i=0;i<3;i++){
    const x=.627+i*.049;
    nose(trim,steel,[[x,.853,.924],[x+.042,.855,.925]],.029);
    nose(head,white,[[x+.005,.858,.912],[x+.037,.861,.916]],.032);
    const u=.554+i*.055;
    rear(trim,0xe52223,[[u,1.014,1.069],[u+.034,1.017,1.069]],.026);
   }
   for(const y of [.365,.403,.441])bar(0x384146,sd*.242,y,-end-.023,.48,.008,.008);
   nose(trim,bright,[[.693,.404,.421],[.782,.417,.432]],.025);
   rear(paint,0xd3d6d8,[[0,.589,.637],[.375,.584,.651],[.505,.591,.67],[.637,.609,.68],[.757,.636,.697]],.004);
   rear(paint,0xebebeb,[[0,.945,.975],[.287,.931,.971],[.371,.837,.965],[.44,.953,.957]],.006);
   rear(trim,0x44474d,[[.638,.507,.963],[.648,.526,.964]],.015);
   rear(trim,0x747980,[[0,.491,.5],[.553,.486,.496],[.641,.518,.526]],.014);
  }
  plate(-1,.524);plate(1,.84);
  if(fine){
   badge(1,1.035,bright);badge(-1,.933,bright);
   bar(0x48515a,0,.54,end+.019,.282,.026,.017);
   bar(bright,0,.522,end+.021,.252,.009,.016);
   for(let i=0;i<8;i++)bar(steel,-.499+i*.023,.566,end+.008,.015,.021,.008);
  }
  const y=.804,z=end+.017;
  for(const dy of [-.078,0,.078])bar(black,.441,y+dy,z,.082,.014,.008);
  bar(black,.406,y,z,.015,.16,.008);bar(black,.475,y-.041,z,.015,.078,.008);
  bar(black,.535,y,z,.015,.166,.008);bar(black,.521,y+.067,z,.027,.014,.008);
 }
 fascia();
 function details(sd){
  const side=(z,y,lift=.006)=>[sd*(widthAt(z,y)+lift),y,z];
  const line=(z0,z1,y,w,col)=>band(trim,col,sd,steps(5),(t,j)=>side(mix(z0,z1,t),y+w*j));
  line(.98,2.357,1.012,.021,black);
  if(!fine){
   bar(black,sd*1.055,1.181,-1.02,.231,.105,.14);
   return;
  }
  line(-1.18,2.35,1.089,.012,bright);
  line(-1.142,1.02,.301,.03,steel);
  line(1.968,2.475,.995,.077,0x601119);
  line(2.082,2.475,1.046,.011,0xc5282d);
  line(1.965,2.272,.388,.025,steel);
  for(const z of axles){
   const rim=(a,j)=>{ const R=r+.048+j*.027, t=a*Math.PI;
    const pos=z+R*Math.cos(t), y=r+R*Math.sin(t);
    return side(pos,y,j?.022:.031); };
   band(trim,0x353a40,sd,steps(fine?16:4),rim);
  }
  band(trim,0x555960,sd,steps(11),(u,j)=>{
   const z=mix(-2.408,-1.47,u);
   return side(z,upper(z)-.065+j*.008,.012);
  });
  for(const [a,b,lo] of [[-1.115,-1.06,.384],[.081,.033,.28],[1.007,1.173,.695]]){
   band(trim,0x555960,sd,steps(10),(t,j)=>side(mix(a,b,t)+.008*j,mix(lo,1.104,t),.009));
  }
  for(const z of [-.075,.255]){
   bar(rubber,sd*.994,.993,z,.017,.035,.18);
   box(paint,white,sd*1.014,1.008,z,.037,.038,.181);
   bar(bright,sd*1.035,1.017,z,.007,.014,.166);
  }
  // ツートーンのミラー。丸みのあるハウジングを上下に分ける。
  bar(black,sd*.992,1.126,-1.028,.222,.048,.079,0,sd*.41);
  const shell=(b,c,y,z,w,h,d)=>b.add(tpl("ico1"),M4(sd*1.111,y,z,w,h,d,sd*.26),linCol(c));
  shell(trim,black,1.195,-1.006,.151,.078,.099);
  shell(paint,white,1.22,-1.015,.15,.066,.1);
  shell(trim,steel,1.196,-.937,.113,.057,.021);
  bar(bright,sd*1.104,1.203,-1.109,.155,.014,.011);
 }
 for(const sd of [-1,1])details(sd);
 // タイヤ断面をリム外周まで回転。表裏で頂点の巻き順を反転する。
 const wheelStart=trim.p.length/3;
 for(const z of axles)for(const sd of [-1,1]){
  const pt=(a,t,x)=>[sd*x,r+t*Math.sin(a),z+t*Math.cos(a)];
  const rim=(a,b,c,d,col)=>band(trim,col,sd,steps(24),(u,j)=>pt(u*2*Math.PI,j?c:a,j?d:b));
  if(!fine){
   trim.add(wheelFace(12),M4(sd*.731,r,z,.219,r,r,sd<0?Math.PI:0),linCol(white));
   continue;
  }
  const rings=[[0,.731],[.326,.731],[r,.764],[r,.926],[.357,.951],[.308,.959],[.245,.95]];
  for(let i=1;i<rings.length;i++){
   const [a,b]=rings[i-1],[c,d]=rings[i];
   for(const t of steps(24).slice(1)){
    const u=2*Math.PI*t,v=u-2*Math.PI/24;
    const dir=i===1?-sd:i<=3?(Math.abs(Math.sin(u))>.707?2*Math.sign(Math.sin(u)):3*Math.sign(Math.cos(u))):sd;
    quad(trim,i===1?black:i<4?0x202023:0x29292b,dir,pt(u,a,b),pt(u,c,d),pt(v,c,d),pt(v,a,b));
   }
  }
  rim(.245,.951,.223,.96,bright);
  rim(.223,.945,0,.937,0x33363a);
  for(let i=0;i<5;i++){
   const a=i*2*Math.PI/5;
   for(const s of [-1,1]){
    const face=(u,t,x)=>pt(a+s*u,t,x);
    quad(trim,bright,sd,face(.01,.044,.973),face(.43,.044,.973),face(.33,.227,.96),face(.157,.227,.96));
    quad(trim,steel,sd,face(.43,.044,.973),face(.48,.044,.949),face(.38,.227,.946),face(.33,.227,.96));
   }
  }
  rim(.058,.974,0,.975,steel);
  rim(.035,.976,0,.977,rubber);
  for(let j=0;j<5;j++){
   const a=j*2*Math.PI/5;
   quad(trim,black,sd,pt(a-.159,.037,.977),pt(a+.159,.037,.977),pt(a+.159,.052,.977),pt(a-.159,.052,.977));
  }
 }
 return {hy,ty,lampX,wheelStart};
}
