"use strict";
/* 実車のプロポーションを参考にした道路車両。前方は -Z。一般車は追従・衝突判定の
   寸法を維持する。形状は車種・詳細度ごとに一度だけ作り、塗色と灯火は車ごとに持つ。 */
const RoadVehicles={
 // 全長、全幅、全高、窓下、前後車軸、タイヤ半径、窓下端と屋根の前後位置
 specs:{
  carnival:{model:"Kia Carnival KA4",L:5.155,W:1.995,H:1.775,belt:1.116,axles:[-1.61,1.48],r:.372,cab:[-1.47,2.46,-.62,2.24]},
  sedan:{model:"Toyota Camry",L:4.7,W:1.8,H:1.445,belt:.935,axles:[-1.41,1.37],r:.33,cab:[-1.14,1.89,-.27,1.08]},
  ute:{model:"Ford Ranger",L:5.3,W:1.9,H:1.87,belt:1.235,axles:[-1.72,1.55],r:.398,cab:[-1.43,.97,-.81,.85]},
  suv:{model:"Toyota LandCruiser 300",L:4.9,W:1.95,H:1.925,belt:1.194,axles:[-1.57,1.28],r:.396,cab:[-1.34,2.37,-.72,2.12]},
  van:{model:"Toyota HiAce",L:5.2,W:2,H:1.99,belt:1.182,axles:[-1.66,1.55],r:.36,cab:[-2.06,2.54,-1.44,2.44]},
  caravan:{model:"LandCruiser / Jayco Journey",L:12.2,W:2.3}
 },
 cache:new Map(),
 windowTop(spec){ return spec.H-.085; },
 // リアガラスの下辺と上辺から傾斜を求め、ワイパーの上に貼る。
 rearSticker(kind,map){
  const spec=this.specs[kind], {belt,cab:[,back,,roof]}=spec;
  const rise=this.windowTop(spec)-belt;
  const decal=new THREE.Mesh(new THREE.PlaneGeometry(.96,.30),
   new THREE.MeshLambertMaterial({map,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}));
  decal.rotation.x=Math.atan2(roof-back,rise);
  decal.position.set(0,belt+rise*.46,back+(roof-back)*.46+.003);
  return decal;
 },
 parts(kind,fine){
  const key=kind+(fine?1:0);
  if(this.cache.has(key)) return this.cache.get(key);
  const towing=kind==="caravan", car=towing?"suv":kind;
  const spec=this.specs[car], {L,W,H,belt,axles,r,cab}=spec;
  const kia=car==="carnival", ute=car==="ute", van=car==="van", sedan=car==="sedan";
  const width=W/2, end=L/2, offset=towing?end-this.specs.caravan.L/2:0;
  const bs=new BatchSet(), coat=bs.get("paint"), glass=bs.get("glass"), trim=bs.get("trim");
  const head=bs.get("head"), tail=bs.get("tail"), white=0xffffff, black=0x14171b, silver=0xb6bdc3;
  function box(b,c,x,y,z,w,h,d,rx=0,rz=0){
   // 遠景と駐車車両の薄いランプ・グリルは正面だけ残す。
   if(!fine&&d<.06&&Math.abs(z)>end){
    const face=Math.sign(z),t=z+face*d/2;
    quad(b,c,3*face,[x-w/2,y-h/2,t],[x+w/2,y-h/2,t],[x+w/2,y+h/2,t],[x-w/2,y+h/2,t]);
   }else b.add(tpl("boxC"),M4(x,y,z+offset,w,h,d,0,rx,rz),linCol(c));
  }
  // 指定した外向きに頂点をそろえる。左右とも片面描画で窓の裏面は隠す。
  const ab=new THREE.Vector3(), ac=ab.clone();
  function quad(batch,color,dir,a,b,c,d){
   const col=linCol(color);
   function tri(i,j,k){
    ab.set(j[0]-i[0],j[1]-i[1],j[2]-i[2]);
    ac.set(k[0]-i[0],k[1]-i[1],k[2]-i[2]);
    const normal=ab.cross(ac);
    if(normal.lengthSq()<1e-16) return;
    normal.normalize();
    if(normal.getComponent(Math.abs(dir)-1)*dir<0){ normal.negate(); [j,k]=[k,j]; }
    for(const p of [i,j,k]){
     batch.p.push(p[0],p[1],p[2]+offset);
     batch.n.push(normal.x,normal.y,normal.z);
     batch.c.push(col.r,col.g,col.b); batch.uv.push(0,0);
    }
   }
   tri(a,b,c); tri(a,c,d);
  }
  if(kia) return this.finish(key,fine,bs,buildCarnival(spec,bs,fine,quad,box));
  const [front,back,rf,rb]=cab, base=sedan?.184:ute||car==="suv"?.295:.231;
  const top=this.windowTop(spec), sill=width-.049, narrow=sill-(van?.052:sedan?.161:.104);
  const zinc=0x929ca4, glassCol=fine?0x293a47:0x1c2a34;
  // 側面の断面を車軸の前後で分割し、タイヤの上にアーチ状の開口を残す。
  const arch=r+.046, slices=[[-end,base+.072],[-end+.17,base]];
  for(const z of axles){
   const n=fine?12:4;
   slices.push([z-arch-.042,base]);
   for(let i=0;i<=n;i++) slices.push([z-arch*Math.cos(Math.PI*i/n),r+arch*Math.sin(Math.PI*i/n)]);
   slices.push([z+arch+.042,base]);
  }
  slices.push([Math.max(end-.17,back),base],[end,base+.072]);
  const line=z=>belt-(sedan?.135:.058)*Math.max(0,(front-z)/(front+end));
  const corner=Math.min(.17,end-back);
  const outer=z=>width-.098*Math.max(0,1-(end-Math.abs(z))/(z>0?corner:.17));
  // 前後端と側面で断面を共有し、バンパーの四隅も閉じる。
  function section(sd,z,bottom){
   const x=sd*outer(z), y=line(z);
   const lower=[x-sd*.033,bottom,z], shoulder=[x,y-.086,z], upper=[x-sd*.049,y,z];
   if(!fine) return [lower,shoulder,upper];
   const gap=y-bottom;
   return [lower,[x-sd*.007,bottom+.028,z],
    [x-sd*.022,bottom+gap*.32,z],[x-sd*.008,y-Math.min(.165,gap*.46),z],
    shoulder,[x-sd*.022,y-.022,z],upper];
  }
  for(const sd of [-1,1]){
   let prev;
   for(const [z,bottom] of slices){
    const strip=section(sd,z,bottom);
    if(prev){
     for(let j=0;j<strip.length-1;j++){
      const rocker=fine&&j===0;
      const shade=rocker?0x26292b:j===1&&fine?0xdcdde0:j===2?0xeeeef0:white;
      quad(rocker?trim:coat,shade,sd,prev[j],prev[j+1],strip[j+1],strip[j]);
     }
     if(fine){
      const a=prev[0],b=strip[0],x=sd*(width-.274);
      const innerA=[x,a[1],a[2]],innerB=[x,b[1],b[2]];
      quad(trim,black,-2,a,b,innerB,innerA);
      if(a[1]>=r||b[1]>=r) quad(trim,black,sd,innerA,innerB,[x,base,b[2]],[x,base,a[2]]);
     }
    }
    prev=strip;
   }
   const pt=(z,h)=>[sd*(sill-(sill-narrow)*h),belt+(top-belt)*h,z];
   const side=(batch,col,l,r,a,b)=>quad(batch,col,sd,pt(l,0),pt(r,0),pt(b,1),pt(a,1));
   const rearPost=sedan?.28:.14, rearGlass=van?.04:back-rearPost;
   side(coat,white,front,front+.095,rf,rf+.095);
   side(glass,glassCol,front+.095,rearGlass,rf+.095,van?.02:rb-rearPost);
   side(coat,white,rearGlass,back,van?.02:rb-rearPost,rb);
   if(!fine&&!ute&&!van){
    const p=(z,h)=>{ const v=pt(z,h); v[0]+=sd*.01; return v; };
    quad(trim,black,sd,p(.04,0),p(.16,0),p(.12,1),p(0,1));
   }
   if(fine){
    quad(trim,0x181c21,-sd,pt(front,0),pt(back,0),pt(rb,1),pt(rf,1));
    const post=(z,w,lean=0)=>{
     const p=(a,h)=>{ const v=pt(a,h); v[0]+=sd*.006; return v; };
     quad(trim,black,sd,p(z,0),p(z+w,0),p(z+w+lean,1),p(z+lean,1));
    };
    const door=van?-.7:ute?-.22:.04;
    post(door,.115,-.035);
    if(!ute&&!sedan&&!van) post(1.16,.092,-.08);
    if(van) post(-.06,.1);
    post(front+.095,.04,rf-front);
    post(rearGlass-.04,.04,(van?.02:rb-rearPost)-rearGlass);
    box(trim,silver,sd*(sill+.009),belt-.002,(front+back)/2,.018,.025,back-front);
    for(const z of [door,van?1.28:ute?.86:1.17]){
     const low=Math.abs(z-axles[1])<arch?2*r+.057:base+.08;
     box(trim,0x4d535a,sd*(width+.001),(low+belt-.08)*.5,z,.005,belt-.08-low,.009);
     box(trim,silver,sd*(width+.014),belt-.121,z-.148,.038,.037,.174);
    }
    box(trim,black,sd*(width+.047),belt+.045,front+.34,.2,.055,.074);
    box(coat,white,sd*(width+.125),belt+.113,front+.34,.207,.118,.147);
    box(trim,zinc,sd*(width+.125),belt+.113,front+.416,.167,.087,.009);
    if(!sedan&&!ute&&!van) box(trim,zinc,sd*(narrow-.1),H+.018,(rf+rb)*.5,.055,.044,rb-rf-.17);
   }
  }
  // フード、トランク、ガラス、ルーフ。前後端は車種ごとに傾斜を変える。
  for(const face of [-1,1]){
   const z=face*end, bot=face<0?front:back, roof=face<0?rf:rb, y=line(z);
   const span=outer(z)-.049;
   const edge=face*(end-.17), deck=face*Math.max(face*bot,end-.17);
   const band=(a,wa,b,wb)=>quad(coat,white,2,[-wa,line(a),a],[wa,line(a),a],[wb,line(b),b],[-wb,line(b),b]);
   band(z,span,deck,sill);
   if(deck===edge) band(edge,sill,bot,sill);
   quad(glass,glassCol,3*face,[-sill,belt,bot],[sill,belt,bot],[narrow,top,roof],[-narrow,top,roof]);
   quad(coat,white,3*face,[-narrow,top,roof],[narrow,top,roof],[narrow-.083,H,roof-face*.078],[-narrow+.083,H,roof-face*.078]);
   const left=section(-1,z,base+.072),right=section(1,z,base+.072);
   for(let j=1;j<left.length;j++) quad(coat,white,3*face,left[j-1],right[j-1],right[j],left[j]);
   if(fine){
    quad(trim,0x181c21,-3*face,[-sill,belt,bot],[sill,belt,bot],[narrow,top,roof],[-narrow,top,roof]);
    // ガラスの黒縁。窓と同じ傾斜で奥行きをわずかにずらす。
    for(const sd of [-1,1]){
     const lo=bot+face*.005,hi=roof+face*.005;
     quad(trim,black,face*3,[sd*sill,belt,lo],[sd*(sill-.066),belt,lo],
      [sd*(narrow-.074),top,hi],[sd*narrow,top,hi]);
    }
    box(trim,black,0,base+.145,z+face*.013,1.51,.127,.04);
    box(trim,silver,0,base+.081,z+face*.03,1.44,.025,.038);
    const py=face<0?base+.25:belt-.322;
    box(trim,black,0,py,z+face*.056,.445,.163,.034);
    box(trim,0xe1dfd4,0,py,z+face*.077,.412,.132,.013);
    // 簡略化した架空のプレート。
    for(let i=-3;i<=3;i++){
     const x=i*.048,t=z+face*.09;
     quad(trim,0x39393d,3*face,[x-.014,py-.035,t],[x+.014,py-.035,t],[x+.014,py+.035,t],[x-.014,py+.035,t]);
    }
   }
  }
  for(const sd of [-1,1]){
   const x=sd*narrow;
   quad(coat,white,sd,[x,top,rf],[x,top,rb],[x-sd*.083,H,rb-.078],[x-sd*.083,H,rf+.078]);
  }
  box(coat,white,0,H-.019,(rf+rb)*.5,2*narrow-.166,.038,rb-rf-.156);
  if(fine) box(trim,black,0,belt-.022,(front+back)*.5,sill*2,.04,back-front);
  box(trim,black,0,base+.073,0,width*1.41,.146,L-.28);
  if(fine){
   for(const z of [rf+.49,rb-.31]) for(const x of [-.4,.4]){
    box(trim,0x29282a,x,belt+.067,z,.46,.32,.14);
    box(trim,black,x,belt+.211,z,.117,.16,.062);
    box(trim,0x262427,x,top-.166,z,.24,.155,.143);
   }
   if(!sedan&&!ute) box(coat,white,0,top+.027,rb,2*narrow,.058,.23);
  }
  // 前後灯とグリル。
  const hy=line(-end)-.122, ty=belt-.095, lampX=width-.239;
  const grille=sedan?1.12:1.34, gh=sedan?.24:.355;
  box(trim,black,0,hy-gh*.39,-end-.016,grille,gh,.036);
  if(fine){
   const rows=3;
   for(let j=0;j<rows;j++){
    const y=hy-gh*.8+j*gh*.82/rows;
    box(trim,sedan?0x54575b:zinc,0,y,-end-.039,grille-.057,.015,.015);
   }
   box(trim,silver,0,hy+.051,-end-.038,grille+.03,.032,.016);
  }
  for(const sd of [-1,1]){
   const x=sd*lampX;
   box(trim,black,x,hy-.045,-end-.018,.199,.208,.054);
   box(head,white,x,hy+.013,-end-.053,.195,.06,.018);
   box(tail,white,x,ty,end+.039,.203,.091,.021);
   if(ute||van){
    box(trim,black,x,hy-.12,-end-.021,.184,.335,.046);
    box(head,white,x+sd*.073,hy-.099,-end-.054,.038,.265,.018);
    box(tail,white,x+sd*.048,ty-.11,end+.041,.061,.237,.017);
   }
   if(fine){
    box(trim,0xc01319,x,base+.16,end+.043,.177,.034,.024);
    box(head,white,sd*.585,hy+.014,-end-.052,.171,.033,.014);
    if(ute||car==="suv"){
     box(trim,zinc,sd*.54,base+.33,-end-.139,.064,.428,.062);
     box(trim,zinc,sd*.65,base+.15,-end-.121,.45,.081,.12);
    }
   }
  }
  if(ute){
   box(trim,black,0,belt+.008,(back+end)*.5,W-.15,.027,end-back);
   box(trim,zinc,0,belt+.142,back+.113,W-.41,.065,.066);
   for(const sd of [-1,1]) box(trim,zinc,sd*(width-.24),belt+.072,back+.235,.064,.064,.36,.54);
  }
  const wheels=(z,R,w)=>{
   for(const sd of [-1,1]){
    const t=wheelFace(fine?20:8);
    trim.add(t,M4(sd*(w-.247),R,z+offset,.23,R,R,sd<0?Math.PI:0),linCol(white));
    if(fine){
     const x=sd*(w-.008);
     const rim=(i,r)=>[x,R+R*r*Math.sin(i),z+R*r*Math.cos(i)];
     for(let j=0;j<10;j++){
      const a=j*Math.PI*.2;
      quad(trim,0x202327,sd,rim(a,.13),rim(a+.63,.13),rim(a+.63,.54),rim(a,.54));
      const spoke=(angle,r)=>{const p=rim(angle,r);p[0]+=sd*.004;return p;};
      quad(trim,silver,sd,spoke(a,.11),spoke(a+.41,.11),spoke(a+.33,.56),spoke(a+.12,.56));
     }
    }
   }
  };
  for(const z of axles) wheels(z,r,width);
  if(towing){
   const z=end+4.3;
   // 2 軸キャラバン。傾斜した前面と飛び石ガード、側面窓、日よけ。
   const panel=0xf1eee5,skirt=0x353b40;
   box(trim,black,0,.415,end+.65,.15,.148,1.43);
   const outline=[[-3,.49],[3,.49],[3,2.5],[2.8,2.68],[-2.4,2.68],[-3,1.58]];
   const pt=(sd,j)=>[sd*1.15,outline[j][1],z+outline[j][0]];
   for(let j=0;j<outline.length;j++){
    const k=(j+1)%outline.length;
    quad(trim,j===0?black:panel,[-2,3,2,2,2,-3][j],pt(-1,j),pt(1,j),pt(1,k),pt(-1,k));
   }
   box(trim,skirt,0,.675,z,2.31,.38,6.022);
   box(trim,0x505d6c,0,.92,z,2.31,.062,6.022);
   for(const sd of [-1,1]){
    quad(trim,panel,sd,pt(sd,0),pt(sd,1),pt(sd,2),pt(sd,3));
    quad(trim,panel,sd,pt(sd,0),pt(sd,3),pt(sd,4),pt(sd,5));
    for(const u of [-1.6,1.46]){
     box(trim,black,sd*1.154,1.747,z+u,.023,.684,1.455);
     box(glass,glassCol,sd*1.17,1.747,z+u,.015,.608,1.361);
     if(fine) box(trim,black,sd*1.18,1.747,z+u,.01,.61,.034);
    }
    box(tail,white,sd*.973,.802,z+3.025,.15,.209,.053);
    if(fine){
     box(trim,skirt,sd*1.16,.74,z,.04,.12,1.52);
     box(trim,zinc,sd*1.166,2.49,z+.17,.09,.106,5.28);
     for(const u of [-2.64,2.64]) box(trim,0xd3802a,sd*1.16,.777,z+u,.03,.073,.114);
    }
   }
   if(fine){
    box(trim,skirt,0,.68,z-3.34,1.56,.55,.56);
    box(trim,black,0,1.64,z+3.01,1.4,.512,.04);
    box(trim,glassCol,0,1.64,z+3.036,1.32,.433,.018);
   }
   box(trim,0xddd9cd,0,2.77,z-.31,1.24,.197,.88);
   wheels(z-.38,.338,1.15); wheels(z+.38,.338,1.15);
  }
  return this.finish(key,fine,bs,{hy,ty,lampX});
 },
 finish(key,fine,bs,lamps){
  const coat=bs.get("paint");
  if(fine) this.smoothPaint(coat);
  if(lamps.wheelStart!=null)this.smoothPaint(bs.get("glass"));
  // 駐車用の結合と走行用の BufferGeometry で頂点配列を共有。
  for(const b of Object.values(bs.b)){
   for(const k of ["p","n","c"]) b[k]=new Float32Array(b[k]);
   b.uv=null;
  }
  const result={bs,...lamps};
  this.cache.set(key,result);
  return result;
 },
 // 緩く曲がる塗装面だけ法線をつなぐ。ドアの縁など角度が大きい所は残す。
 smoothPaint({p,n}){
  const groups=new Map(), source=new Float32Array(n);
  for(let i=0;i<p.length;i+=3){
   const key=p[i]+","+p[i+1]+","+p[i+2];
   if(!groups.has(key)) groups.set(key,[]);
   groups.get(key).push(i);
  }
  const v=new THREE.Vector3(), ref=v.clone(), sum=v.clone();
  for(const indices of groups.values()) for(const i of indices){
   ref.fromArray(source,i);
   sum.set(0,0,0);
   for(const j of indices) if(ref.dot(v.fromArray(source,j))>.72) sum.add(v);
   sum.normalize().toArray(n,i);
  }
 },
 geometry(kind,fine){
  const parts=this.parts(kind,fine);
  if(!parts.geometry){
   parts.geometry={};
   for(const [key,b] of Object.entries(parts.bs.b)){
    const geom=new THREE.BufferGeometry();
    for(const [name,data] of [["position",b.p],["normal",b.n],["color",b.c]]){
     geom.setAttribute(name,new THREE.BufferAttribute(data,3));
    }
    if(key==="trim"&&parts.wheelStart!=null){
     // 車輪も同じ描画にまとめ、頂点ごとに回転中心だけ指定する。0 は固定部品。
     const axle=new Float32Array(b.p.length/3), axes=this.specs.carnival.axles;
     for(let i=parts.wheelStart;i<axle.length;i++)axle[i]=axes[b.p[i*3+2]<0?0:1];
     geom.setAttribute("wheelZ",new THREE.BufferAttribute(axle,1));
    }
    geom.computeBoundingSphere();
    parts.geometry[key]=geom;
   }
  }
  return parts.geometry;
 },
 make(kind,color,roughness=.26){
  const spec=this.specs[kind], g=new THREE.Group(), u=g.userData;
  const fine=GFX.key()==="high", kia=kind==="carnival";
  const {hy,ty,lampX}=this.parts(kind,fine);
  const lit=hex=>new THREE.MeshBasicMaterial({vertexColors:true,color:hex});
  const surface=(roughness,metalness,envMapIntensity,options={})=>GFX.key()==="low"?
   new THREE.MeshLambertMaterial({vertexColors:true,...options}):
   new THREE.MeshStandardMaterial({vertexColors:true,roughness,metalness,envMapIntensity,...options});
  const materials={
   paint:surface(roughness,.24,1.1,{color:new THREE.Color(color).convertSRGBToLinear()}),
   trim:surface(.54,.21,1),
   glass:surface(.13,.32,1.17,{transparent:fine,opacity:fine?.90:1,depthWrite:!fine}),
   head:lit(0xfff6e3),tail:lit(kia?0x6a0405:0x5a0b0b)
  };
  if(kia){
   if(GFX.key()!=="low"){
    Object.assign(materials.paint,{roughness:.21,metalness:.27,envMapIntensity:1.31});
    Object.assign(materials.glass,{roughness:.082,metalness:.27,envMapIntensity:1.58});
   }
   u.roll=new THREE.Vector2(1,0);
   materials.trim.onBeforeCompile=shader=>{
    shader.uniforms.wheelRoll={value:u.roll};
    shader.vertexShader="attribute float wheelZ; uniform vec2 wheelRoll;\n"+shader.vertexShader
     .replace("#include <beginnormal_vertex>",`#include <beginnormal_vertex>
       mat2 spin=mat2(wheelRoll.x,wheelRoll.y,-wheelRoll.y,wheelRoll.x);
       if(wheelZ!=0.0) objectNormal.yz=spin*objectNormal.yz;`)
     .replace("#include <begin_vertex>",`#include <begin_vertex>
       if(wheelZ!=0.0){
        vec2 centre=vec2(${spec.r},wheelZ);
        transformed.yz=centre+spin*(transformed.yz-centre);
       }`);
   };
   u.hazMat=materials.haz=lit(0x291b0c);
   u.beaconMat=materials.beacon=lit(0xffb000);
  }
  u.kind=kind; u.model=spec.model; u.zf=-spec.L/2; u.tail=materials.tail; u.fine=fine;
  for(const [key,geom] of Object.entries(this.geometry(kind,fine))){
   const m=new THREE.Mesh(geom,materials[key]);
   m.userData.roadPart=key;
   m.castShadow=key==="paint"||key==="trim"; m.receiveShadow=true;
   g.add(m);
  }
  const shadow=new BatchSet();
  const tractor=kind==="caravan"?this.specs.suv:spec;
  const z=(tractor.L-spec.L)/2;
  contactPatch(shadow,0,0,z,tractor.W*.81,tractor.L*.72);
  for(const pos of tractor.axles) for(const sd of [-1,1]) contactPatch(shadow,sd*(tractor.W/2-.13),0,z+pos,.39,.65);
  if(kind==="caravan") contactPatch(shadow,0,0,3.1,1.84,4.27);
  for(const m of shadow.toGroup(new THREE.Group()).children.slice()){
   m.userData.sharedMaterial=true; g.add(m);
  }
  if(typeof Glare!=="undefined"){
   const lamps=[];
   for(const sd of [-1,1]){
    lamps.push({p:[sd*lampX,hy,u.zf-.08],f:[0,0,-1],role:"head"},
     {p:[sd*(kind==="caravan"?.973:lampX),kind==="caravan"?.802:ty,-u.zf+.07],f:[0,0,1],role:"tail",mat:u.tail});
    if(kia) for(const face of [-1,1]) lamps.push({p:[sd*(face<0?.802:.682),face<0?.89:.995,face*(spec.L/2+.012)],f:[0,0,face],role:"haz",mat:u.hazMat,s:.8});
   }
   if(kia) for(const [x,f] of [[0,-1],[0,1],[-1,0],[1,0]]) lamps.push({p:[x*.11,spec.H+.148,.5+f*.11],f:[x,0,f],role:"haz",mat:u.beaconMat,s:.7});
   Glare.attach(g,lamps);
  }
  return g;
 },
 // 前後車を別々に駆動。停止時は角度を保持。走行、追従、衝突の状態は更新しない。
 escortPose(g,distance,speed,dt,camera){
  const u=g.userData;
  if(!u.roll)return;
  const angle=-distance/this.specs.carnival.r;
  u.roll.set(Math.cos(angle),Math.sin(angle));
  if(dt>0){
   const braking=speed<.3||speed<(u.lastSpeed??speed)-dt*.8;
   u.brakeTime=braking ? .2 : Math.max(0,(u.brakeTime||0)-dt);
   u.tail.color.setHex(u.brakeTime>0?0xff1e13:0x720309);
   u.lastSpeed=speed;
  }
  // リプレイの望遠レンズも画面内の大きさで判定。
  this.range(g,camera.position.distanceTo(g.position)*Math.tan(camera.fov*Math.PI/360)*1.5);
 },
 range(g,distance){
  const u=g.userData;
  if(!u.kind) return;
  const fine=GFX.key()==="high"&&distance<(u.fine?95:75);
  if(fine===u.fine) return;
  // 衝突後は個体別の変形を保持し、共有形状へ戻さない。
  if(g.children.some(m=>m.userData._dentOwn)) return;
  const next=this.geometry(u.kind,fine);
  for(const m of g.children){
   const part=m.userData.roadPart;
   if(!part) continue;
   m.geometry=next[part];
   if(part==="glass"){
    Object.assign(m.material,{transparent:fine,opacity:fine?.90:1,depthWrite:!fine});
    m.material.needsUpdate=true;
   }
  }
  u.fine=fine;
 }
};
