"use strict";
/* 2025 Challenger の走行車。前が -Z、ドライバーから見て右が +X。
   形と寸法は写真からの近似。車両の計算、衝突寸法、チームの識別には使わない。
   出典と照合方法は docs/opponent-references.md。 */
const Opponents=(()=>{
 const white=0xf4f5f4, night=0x101728;
 // 番号・翼の平面形・翼幅・翼高・運転席中心(全長比)・長さ・全高・地色・帯色・縁色
 const cars={
  "BRUNEL SOLAR TEAM":        [3,"slab",1.94,.63,.46,1.35,1.12,white,0xf44810,white],
  "SOLAR TEAM TWENTE":        [21,"round",1.74,.57,.37,1.60,1.02,white,0xbc051b,0xb60920],
  "INNOPTUS SOLAR TEAM":      [8,"dart",1.84,.62,.51,1.36,1.08,white,0x092958,0x00c8bb],
  "TEAM SONNENWAGEN AACHEN":  [7,"dart",1.78,.61,.39,1.59,1.10,white,0xffaa00,0xffdc00],
  "TOKAI UNIVERSITY SOLAR CAR TEAM":[10,"blade",1.80,.63,.34,1.47,1.10,white,0x113d96,white],
  "WESTERN SYDNEY SOLAR TEAM":[15,"blade",1.82,.62,.43,1.46,1.13,0xc90926,white,0xd50928],
  "UNIVERSITY OF MICHIGAN SOLAR CAR TEAM":[2,"round",1.79,.61,.44,1.54,1.11,0xffca05,0x00274c,0xffcb05],
  "JU SOLAR TEAM":            [46,"dart",1.81,.62,.26,1.82,1.05,white,0x122334,0xffce15],
  "SOLIS UTCN":               [99,"blade",1.86,.65,.50,1.26,1.16,white,0x008dd1,0x052c63],
  "ECLIPSE ÉTS":              [92,"round",1.80,.59,.41,1.34,1.04,white,0xd72726,white],
  "JOHN VON NEUMANN UNIVERSITY":[48,"slab",1.94,.63,.51,1.56,1.10,0x202126,0xff4414,0xd0d4da],
  "αCENTAURI":                [85,"dart",1.83,.58,.46,1.61,1.04,night,0xed5f11,0x192440],
  "CHALMERS SOLAR TEAM":      [51,"dart",1.76,.64,.45,1.44,1.14,white,0x0051ae,0xfcca23],
  "KOGAKUIN UNIVERSITY SOLAR TEAM":[88,"arch",1.95,.67,.42,1.40,1.18,white,0x294e89,white],
  "OSAKA INSTITUTE OF TECHNOLOGY TEAM REGALIA":[78,"round",1.82,.59,.46,1.45,1.09,white,0x111522,0x0f5894],
  "TOP DUTCH SOLAR RACING":   [6,"arch",1.92,.62,.46,1.52,1.10,white,0x129638,0x13a646],
  "SEOUL NATIONAL UNIVERSITY":[82,"round",1.79,.65,.43,1.50,1.14,white,0xcc3820,white],
  "ANU SOLAR RACING":         [41,"slab",1.96,.63,.52,1.21,1.13,white,0xf9701b,white],
  "THE IRON LION SOLAR CAR TEAM":[38,"square",1.91,.65,.42,1.64,1.14,white,0x122653,0xc12428],
  "TUFAST ECO":               [32,"blade",1.82,.62,.39,1.67,1.09,white,0x07172a,0x28488b],
  "SNU SOLO":                 [57,"square",1.98,.67,.43,1.46,1.17,white,0xad1322,white],
  "ADELAIDE UNIVERSITY SOLAR RACING TEAM":[9,"square",1.96,.64,.42,1.52,1.11,white,0x392069,0x8682cf],
  "HALMSTAD UNIVERSITY SOLAR TEAM":[23,"blade",1.93,.67,.48,1.47,1.20,white,0x102136,0x0092b6],
  "AGNIRATH":                 [28,"round",1.86,.66,.43,1.42,1.14,white,0xff561a,0x1a778b],
  "SOUTH AUSTRALIAN SOLAR VEHICLE ASSOCIATION":[42,"round",1.89,.66,.43,1.24,1.22,white,0xe88c12,0x71767c]
 };
 // 片側に運転席と前後輪、反対側に短い独立フェアリング。角形は長い副胴。
 const offset={3:.59,6:-.58,9:-.59,38:.57,41:.58,48:-.60,57:-.60,88:.595};
 const outlines={ // 0, 10, ... 100% における半幅の比
  round:[.02,.49,.68,.79,.88,.96,1,.99,.95,.88,.76],
  dart:[.01,.35,.57,.76,.91,.99,1,.94,.84,.69,.53],
  blade:[.02,.43,.62,.75,.87,.94,.99,1,.98,.94,.87],
  slab:[.91,.97,.99,1,1,1,1,.99,.98,.96,.91],
  arch:[.74,.92,.98,1,1,1,.99,.97,.94,.91,.85],
  square:[.96,.99,1,1,1,1,1,1,1,.99,.98]
 };
 const mix=(a,b,t)=>a+(b-a)*t;
 // 端の傾きも含めて滑らかに補間
 function profile(a,t){
  const u=t*(a.length-1),i=Math.min(a.length-2,Math.floor(u)),f=u-i;
  const p=a[i],q=a[i+1],m=(q-(a[i-1]??p))*.5,n=((a[i+2]??q)-p)*.5;
  return mix(p,q,f*f*(3-2*f))+f*(1-f)*((1-f)*m-f*n);
 }
 const css=c=>"#"+c.toString(16).padStart(6,"0");
 function texture(w,h,paint){
  const cv=document.createElement("canvas"); cv.width=w; cv.height=h;
  paint(cv.getContext("2d"));
  const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=4;
  return t;
 }
 // キャノピー側面の番号は全車で1枚のシートを共有。UV(0,0)は無地。
 const raceNumbers=Object.values(cars).map(spec=>spec[0]);
 let numbers;
 function numberSheet(){
  if(!numbers) numbers=texture(512,512,c=>{
   c.fillStyle="#fff"; c.fillRect(0,0,512,512);
   c.textAlign="center"; c.textBaseline="middle"; c.font="900 44px Arial,sans-serif";
   raceNumbers.forEach((no,i)=>{
    c.fillStyle=no===21?"#bd1126":"#101c2c";
    c.fillText(String(no).padStart(2,"0"),64+(i%5)*96,64+Math.floor(i/5)*96);
   });
  });
  return numbers;
 }
 let cells;
 function panels(){
  if(!cells){
   cells=texture(256,256,c=>{
    c.fillStyle="#667180"; c.fillRect(0,0,256,256);
    for(let j=0;j<8;j++) for(let i=0;i<8;i++){
     const x=32*i,y=32*j,v=(i*7+j*11)%9;
     c.fillStyle="rgb("+(19+v)+","+(30+v)+","+(48+v)+")";
     c.fillRect(x+.4,y+.4,31.4,31.4);
     c.fillStyle="#334051";
     for(let s=4;s<32;s+=8) c.fillRect(x+s,y,1,32);
    }
    c.fillStyle="#929aa4"; c.fillRect(0,0,256,1); c.fillRect(0,0,1,256);
   });
   cells.wrapS=cells.wrapT=THREE.RepeatWrapping;
  }
  return cells;
 }
 // 同じ帯を左右の曲面に直接貼り、国旗と番号だけは各面で正立させる。
 function livery(tm,no,base,stripe,edge){
  const scale=GFX.key()==="high"?1:.5;
  return texture(1024*scale,256*scale,c=>{
   c.scale(scale,scale);
   for(const side of [-1,1]){
    c.save(); c.translate(0,side<0?0:128);
    c.fillStyle=css(base); c.fillRect(0,0,1024,128);
    const ribbon=(color,path)=>{ c.fillStyle=css(color); c.fill(new Path2D(path)); };
    const bow=[7,21,8,28,92].includes(no), aft=[10,15,32,38,78,82,99].includes(no);
    if(no===8){
     ribbon(stripe,"M0 0H1024V54H741L662 85H531L479 38H0Z");
     ribbon(edge,"M0 33H481L533 80H660L739 49H1024V56H742L664 89H528L477 40H0Z");
    }else if(no===88){
     ribbon(stripe,"M0 79Q210 -23 405 21T1024 57V72Q670 86 392 42T0 81Z");
     ribbon(0xe5c72c,"M0 111H1024V120H0Z");
    }else if(bow) ribbon(stripe,"M0 0H1024V12 Q390 2 298 48 T60 128H0Z");
    else if(aft) ribbon(stripe,"M538 128 Q735 105 795 0H1024V128Z");
    else if(no===9) ribbon(stripe,"M0 0H285L205 128H0ZM640 0H1024V128H560Z");
    else if(no===48||no===3){
     for(let i=0;i<13;i++){
      c.fillStyle=css(stripe); c.fillRect(0,42+i*7,1024,2+i*.16);
      if(no===3) for(let j=0;j<48;j++) c.fillRect((j*91+i*13)%1024,36+i*7-(i*j%35),4,6);
     }
    }else ribbon(stripe,"M0 0H125C291 0 322 101 635 100L1024 53V80C220 200 342 12 0 26Z");
    ribbon(edge,"M0 0H1024V6H0ZM0 127Q510 116 1024 81V88Q510 121 0 128Z");
    if(no===7||no===21) ribbon(stripe,"M0 127Q140 127 296 61T737 10Q443 20 300 70T205 127Z");
    c.fillStyle="#12151a"; c.fillRect(0,119,1024,9);
    c.translate(404,57); c.scale(-side,1);
    c.fillStyle="#fafafa"; c.fillRect(-57,-26,114,52);
    HV.flag(c,tm.cc,-51,-13,36,25);
    c.fillStyle="#111825"; c.font="900 42px Arial,sans-serif"; c.textAlign="center"; c.textBaseline="middle";
    c.fillText(String(no).padStart(2,"0"),19,2);
    c.restore();
   }
  });
 }
 // 同じ材質の曲面を結合。遠くでは同じ頂点の2行・2列おきの索引を使う。
 class Surface{
  constructor(){ this.p=[]; this.c=[]; this.uv=[]; this.near=[]; this.far=[]; }
  grid(rows,cols,at,reverse=false,detail=false){
   const base=this.p.length/3, color=new THREE.Color();
   for(let i=0;i<=rows;i++) for(let j=0;j<=cols;j++){
    const [x,y,z,col,u=0,v=0]=at(i/rows,j/cols);
    this.p.push(x,y,z); this.uv.push(u,v);
    color.setHex(col).convertSRGBToLinear(); this.c.push(color.r,color.g,color.b);
   }
   const link=(index,dr,dc)=>{
    for(let i=0;i<rows;i+=dr) for(let j=0;j<cols;j+=dc){
     const a=base+i*(cols+1)+j,b=a+dr*(cols+1),c=a+dc,d=b+dc;
     if(reverse) index.push(a,c,b,b,c,d); else index.push(a,b,c,b,d,c);
    }
   };
   link(this.near,1,1);
   if(!detail) link(this.far,rows%2?1:2,cols%2?1:2);
  }
  mesh(parent,mat,parts){
   const g=new THREE.BufferGeometry();
   for(const [name,data,n] of [["position",this.p,3],["color",this.c,3],["uv",this.uv,2]])
    g.setAttribute(name,new THREE.Float32BufferAttribute(data,n));
   g.setIndex(this.near); g.computeVertexNormals();
   g.setIndex(this.near.concat(this.far)); g.setDrawRange(0,this.near.length);
   const m=new THREE.Mesh(g,mat); m.castShadow=m.receiveShadow=true;
   parts.push({mesh:m,near:this.near.length,far:this.far.length}); parent.add(m);
   return m;
  }
 }
 function build(tm){
  const spec=tm&&cars[tm.team];
  if(!spec) return null;
  const [no,shape,W,H,center,len0,roof,base,stripe,edge]=spec, length=Math.max(1.7,Math.min(2.02,len0*1.22));
  const x0=offset[no]||0, square=shape==="square";
  const L=square?4.82:4.98, z=u=>(u-.5)*L;
  const wing=u=>{
   const curve=profile(outlines[shape],u);
   return W/2*(shape==="round"&&u<.1?mix(curve,.49*Math.sqrt(u/.1),1-u/.1):curve);
  };
  // 側面の反り。前縁の丸い車と、直線状の翼を持つ車でノーズの落差を変える。
  const nose=({3:.095,6:.103,7:.295,8:.205,10:.19,21:.18,46:.258,88:.159})[no]??(x0? .05:.228);
  const tail=({3:.106,7:.129,8:.103,10:.132,21:.027,88:.085})[no]?? .064;
  const deck=(u,x)=>H-nose*(1-u)**(shape==="dart"?4:6)-tail*u**4-.035*x*x+(no===88?x*.062:0);
  const group=new THREE.Group(), tilt=new THREE.Group(), top=new THREE.Group(), parts=[];
  // 充電時は片側の継ぎ目が支点。タイヤと下部車体は地面に残る。
  const hinge=x0?Math.sign(x0)*.78:.53;
  tilt.position.set(hinge,H-.08,0); top.position.copy(tilt.position).negate();
  group.add(tilt); tilt.add(top);
  Object.assign(group.userData,{top:tilt,tiltSign:hinge>0?-1:1,parts,number:no});
  const body=new Surface(), trim=new Surface(), panel=new Surface(), upper=new Surface(), glass=new Surface();
  const fine=GFX.key()==="high", rows=fine?40:24;
  // 側面・底面。主胴は後輪の後ろまで絞り、副胴は前輪の後ろで閉じる。
  function hull(mid,width,start,end,main){
   const keel=no===88&&main?[.45,.132,.058,.047,.058,.059,.054,.05,.06,.124,.45]:
    !main?[.41,.16,.052,.052,.055,.10,.17,.24,.36,.45,.5]:
    square?[.16,.09,.076,.065,.065,.065,.065,.068,.073,.16,.33]:
    x0?[.43,.16,.063,.055,.057,.059,.06,.057,.063,.16,.45]:
    shape==="dart"?[.29,.167,.062,.043,.051,.055,.063,.058,.066,.215,.44]:
    [.302,.132,.061,.047,.067,.079,.083,.062,.057,.18,.42];
   const beam=x0||!main?[.05,.74,.94,1,1,.97,.90,.77,.57,.35,.02]:[.01,.47,.81,.96,1,.98,.89,.74,.54,.32,.03];
   const point=(t,v,sd)=>{
    const u=mix(start,end,t);
    const bottom=Math.min(deck(u,mid)-.048,profile(keel,t));
    const w=Math.min(width*profile(beam,t),wing(u)-Math.abs(mid));
    const scale=profile(square?[0,.95,1,1,1,1,1,1,.99]:[0,.78,.92,.98,1,1,.99,.98,.95],v);
    const x=mid+sd*w*scale;
    return [x,mix(bottom,deck(u,x)-.036,v),z(u),white,t,(sd<0? .5:0)+.49*v+.005];
   };
   for(const sd of [-1,1]) body.grid(main?rows:16,8,(t,v)=>point(t,v,sd),sd>0);
   // 上面を閉じ、パネルを立てた時にも中が透けないようにする
   trim.grid(main?rows:16,1,(t,v)=>[...point(t,1,2*v-1).slice(0,3),0x24282f]);
  }
  const tri=no===23, widePod=square||no===88;
  hull(x0,x0? .323:tri? .34:.589,x0? .016:0,x0? .985:.986,true);
  const wheels=[];
  if(x0){
   const out=-Math.sign(x0)*.704;
   hull(out,widePod? .207:.155,.055,square? .953:.56,false);
   wheels.push([x0,.244],[out,.255],[x0,.76]);
  }else{
   if(tri) for(const sd of [-1,1]) hull(sd*.615,.133,.206,.59,false);
   const track=tri? .615:.39;
   wheels.push([-track,tri? .325:.275],[track,tri? .325:.275],[0,.77]);
  }
  // タイヤの接地部と丸い肩。側板より上に突き抜けないようにする。
  const shadow=new BatchSet();
  contactPatch(shadow,x0*.6,0,0,1.22,L*.73);
  for(const [x,t] of wheels){
   contactPatch(shadow,x,0,z(t),.34,.57);
   trim.grid(12,6,(a,b)=>{
    const r=profile([.001,.203,.218,.221,.218,.203,.001],b), angle=2*Math.PI*a;
    return [x+(b-.5)*.094,.221+r*Math.cos(angle),z(t)+r*Math.sin(angle),0x141516];
   });
  }
  for(const m of shadow.toGroup(new THREE.Group()).children.slice()){
   m.userData.sharedMaterial=true; group.add(m);
  }
  // 湾曲した発電面。セルは実寸座標で貼り、細くなるノーズでも伸縮させない。
  const cellStart=x0? .036:no===2||no===7? .185:.102;
  const cellEnd=x0? .966:.98;
  const pvWidth=u=>Math.max(.001,wing(u)-(x0? .055:.039));
  const tip=no===2?base:no===21||no===8?stripe:edge;
  const thick=u=>.038+(x0? .046:.078)*(1-u);
  // 発電面・外枠・側面・裏面を同じ縦断位置で接続し、遠景でも隙間を作らない。
  for(const [a,b,count,surface,color] of [[0,cellStart,6,upper,tip],[cellStart,cellEnd,rows,panel,white],[cellEnd,1,2,upper,edge]]){
   const at=t=>mix(a,b,t);
   surface.grid(count,10,(t,v)=>{
    const u=at(t),x=(2*v-1)*pvWidth(u);
    return surface===panel?[x,deck(u,x),z(u),color,x*.78,u*L*.78]:[x,deck(u,x),z(u),color];
   });
   for(const sd of [-1,1]){
    upper.grid(count,1,(t,v)=>{
     const u=at(t),x=sd*mix(pvWidth(u),wing(u),v);
     return [x,deck(u,x),z(u),a===0?tip:edge];
    },sd<0);
    upper.grid(count,4,(t,v)=>{
     const u=at(t),x=sd*wing(u);
     return [x*(1-.026*v*v),deck(u,x)-v*thick(u),z(u),v<.75?edge:night];
    },sd<0);
   }
   upper.grid(count,4,(t,v)=>{
    const u=at(t),x=(2*v-1)*wing(u);
    return [x*.974,deck(u,x)-thick(u),z(u),night];
   },true);
  }
  for(const u of [0,1]) upper.grid(1,10,(v,s)=>{
   const x=(2*s-1)*wing(u);
   return [x*(1-.026*v),deck(u,x)-v*thick(u),z(u),u?night:tip];
  },!u);
  // キャノピーは先端から屋根まで前傾、後縁は下に切り落とす。
  const bubble=[2,3,28,41,42,46,51,88].includes(no);
  const swept=[7,8,10,21,32].includes(no);
  // 幅 36 cm 前後・長さ 1.7〜2.0 m の細い涙形。最も高い所から後ろへなだらかに下げ、後端は幅を絞って上面へつなぐ。
  const capY=bubble?[0,.42,.70,.89,.98,1,.95,.82,.60,.32,0]:
   swept?[0,.34,.66,.86,.96,1,.97,.88,.73,.53,.25]:[0,.34,.66,.86,.96,1,.96,.86,.68,.45,.12];
  const width=no===46? .192:x0? .176:.182;
  const dome=(t,v,col)=>{
   const u=center+(t-.5)*length/L, angle=Math.PI*v;
   const x=x0-width*Math.cos(angle)*profile([.05,.70,.90,.98,1,.99,.95,.86,.70,.45,.05],t);
   const h=profile(capY,t)*Math.sin(angle)**.66;
   return [x,mix(deck(u,x)-.014,roof,h),z(u),col];
  };
  // 前窓を屋根側で丸く切り上げ、横窓は後端ほど細くする。境界の頂点は両面で揃える。
  const roofStart=bubble? .43:.38, rear=bubble? .60:.64;
  const capColor=no===85||no===48?night:white;
  const frontEdge=v=>roofStart-.038*Math.sin(v*Math.PI)**4;
  const backEdge=v=>rear-.066*Math.cos(v*2*Math.PI);
  const cols=16, n=fine?8:4;
  const tint=(t,v)=>t<.02||v<.035||v>.965?0x0e1820:0x486179;
  glass.grid(n,cols,(t,v)=>dome(t*frontEdge(v),v,tint(t,v)));
  for(const sd of [-1,1]){
   const side=(t,q)=>{
    const w=mix(.25,.183,t);
    return sd<0?q*w:1-q*w;
   };
   glass.grid(n,4,(t,q)=>{
    const v=side(t,q);
    return dome(mix(frontEdge(v),backEdge(v),t),v,q===1||t===1?night:tint(1,v));
   },sd>0);
   // 屋根と後部の塗装。番号は左右とも車外から正立するように曲面へ投影。
   const slot=raceNumbers.indexOf(no), numY=mix(deck(center,x0),roof,no===88? .26:.37);
   const unit=no===88? .18:bubble? .21:.26;
   const cap=(t,v)=>dome(mix(backEdge(v),1,t),v,capColor);
   upper.grid(n,8,(t,q)=>{
    const v=sd<0?q*.5:1-q*.5;
    const p=cap(t,v);
    if(capColor===white){
     const uNum=.5-sd*(p[2]-z(center)-(rear-.5)*length-.132)/unit;
     const vNum=.5+(p[1]-numY)/unit;
     const pad=x=>12+72*Math.min(1,Math.max(0,x));
     p.push((16+96*(slot%5)+pad(uNum))/512,(496-96*Math.floor(slot/5)-96+pad(vNum))/512);
    }
    return p;
   },sd>0);
   if(fine){
    // 窓越しに反対側の番号の裏面が見えないよう、塗装面の内側を覆う。
    upper.grid(4,6,(t,q)=>{
     const v=sd<0?q*.5:1-q*.5, [x,y,z0]=cap(t,v);
     return [mix(x,x0,.06+.5*t),y-.014-.05*t*q,z0-.015-.12*t,0x19212a];
    },sd<0,true);
    // 窓の下端のシール。キャノピーと一緒に傾く。
    upper.grid(12,1,(t,v)=>{
     const [x,y,z0]=dome(t*rear,sd<0?0:1,night);
     return [x+sd*.003,y+.011+v*.019,z0,night];
    },sd>0,true);
   }
  }
  upper.grid(n,8,(t,q)=>{
   const start=mix(.25,.183,t), v=mix(start,1-start,q);
   return dome(mix(frontEdge(v),backEdge(v),t),v,capColor);
  });
  // 高画質の近景だけ、下部車体にシートとヘルメットをまとめる。
  // 充電時は運転席部分の索引を外し、傾けたパネルに人が付いて回らないようにする。
  const cockpitStart=trim.near.length;
  if(fine){
   const headZ=z(center)+length*.02, headY=roof-.218;
   trim.grid(8,12,(t,v)=>{
    const a=2*Math.PI*v, r=Math.sin(t*Math.PI);
    const visor=t>=.375&&t<=.5&&Math.cos(a)<-.25;
    const color=visor?0x132434:t>.75?night:t===.625?stripe:0xd4d8dc;
    return [x0+.116*r*Math.sin(a),headY+.146*Math.cos(t*Math.PI),headZ+.146*r*Math.cos(a),color];
   },false,true);
   trim.grid(6,8,(t,v)=>{
    const a=v*Math.PI;
    const shoulder=Math.sin(a)*Math.sin(t*Math.PI);
    return [x0-.128*Math.cos(a),mix(H-.04,headY-.10,shoulder),headZ+(t-.5)*.47,night];
   },false,true);
  }
  // 横風用のフィン。Nuna は反対側にも装着した仕様、Apollo はコクピット後方の二枚。
  const fins=no===3?[x0,-x0]:no===8?[-.092,.092]:no===48?[x0]:[];
  for(const x of fins){
   const height=no===3?1.45:no===8?1.39:1.43;
   const root=z(center)+(x===-x0? .26:.52);
   for(const sd of [-1,1]) upper.grid(4,4,(t,v)=>{
    const chord=mix(.38,.244,v);
    return [x+sd*.017*Math.sin(Math.PI*t),mix(H-.08,height,v),
     root+t*chord+v*.257,no===48?night:white];
   },sd>0);
  }
  // 尾灯は上部車体の連続した頂点にまとめ、点灯の切り替え時だけ色を更新。
  const lamps=[], stop={color:new THREE.Color(0x680b0b).convertSRGBToLinear()};
  for(const sd of [-1,1]){
   const u=x0? .002:.088, x=sd*wing(u)*.76;
   const y=deck(u,x)-thick(u)*.43, zz=z(u)-.014;
   upper.grid(1,2,(t,v)=>[x+(v-.5)*.101,y+(t-.5)*.04,zz,0xe5eeff],false,true);
   lamps.push({p:[x,y,zz],f:[0,0,-1],role:"head",s:.72});
  }
  const lensStart=upper.c.length/3;
  for(const sd of [-1,1]){
   const x=sd*wing(1)*.76, zz=z(1)+.005;
   upper.grid(1,2,(t,v)=>{
    const px=x+(v-.5)*.134;
    return [px,deck(1,px)-.031+t*.025,zz,0x680b0b];
   },true);
   lamps.push({p:[x,deck(1,x)-.018,zz],f:[0,0,1],role:"tail",mat:stop,s:.78});
  }
  const material=(roughness,metalness,map=null)=>{
   const opt={side:THREE.DoubleSide,vertexColors:true,map};
   return GFX.key()==="low"?new THREE.MeshLambertMaterial(opt):
    new THREE.MeshStandardMaterial({...opt,roughness,metalness,envMapIntensity:1.15});
  };
  body.mesh(group,material(.32,.14,livery(tm,no,base,stripe,edge)),parts);
  const lower=trim.mesh(group,material(.72,.06),parts);
  const shell=upper.mesh(top,material(.29,.19,numberSheet()),parts);
  panel.mesh(top,material(.21,.32,panels()),parts);
  const windowMat=material(.115,.31);
  if(fine) Object.assign(windowMat,{transparent:true,opacity:.57,depthWrite:false,side:THREE.FrontSide});
  glass.mesh(top,windowMat,parts);
  const lens=shell.geometry.attributes.color;
  Object.assign(group.userData,{stop,lens,lensStart,lower,cockpitStart,windowMat});
  if(typeof Glare!=="undefined") Glare.attach(top,lamps);
  return group;
 }
 function range(g,dist){
  const u=g.userData;
  if(!u.parts) return;
  const far=dist>(u.far?75:90), open=Math.abs(u.top.rotation.z)>.02;
  if(far===u.far&&open===u.open) return;
  u.far=far; u.open=open;
  for(const p of u.parts){
   const near=open&&p.mesh===u.lower?u.cockpitStart:p.near;
   p.mesh.geometry.setDrawRange(far?p.near:0,far?p.far:near);
  }
  if(u.windowMat.transparent) u.windowMat.opacity=far||open?1:.57;
 }
 function brake(g,on){
  const u=g.userData;
  if(!u.stop||!!u.braking===on) return;
  u.braking=on;
  const c=u.stop.color;
  if(on) c.setRGB(2,.001,.002);
  else c.setHex(0x680b0b).convertSRGBToLinear();
  for(let i=u.lensStart;i<u.lens.count;i++) u.lens.setXYZ(i,c.r,c.g,c.b);
  u.lens.updateRange.offset=u.lensStart*3;
  u.lens.updateRange.count=(u.lens.count-u.lensStart)*3;
  u.lens.needsUpdate=true;
 }
 return {build,range,brake,spec:{cars,offset,outlines,profile,white,night}};   // spec: 画質「PV」の車体 (pv-opponents.js) も同じ寸法表を使う
})();
