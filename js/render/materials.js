"use strict";
/* ============ 手続き生成テクスチャ & 共有マテリアル ============ */
function _cv(w,h){ const c=document.createElement("canvas"); c.width=w; c.height=h; return [c,c.getContext("2d")]; }
function _tex(cv,srgb=true,aniso=8){
const t=new THREE.CanvasTexture(cv);
t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=aniso;
if(srgb) t.encoding=THREE.sRGBEncoding;
return t;
}
const TEX={};
/* 写真の地面・路面 (Poly Haven, CC0。assets/tex)。画質「標準」以上。読み込み終わるまでは手続きの模様だけ (on=0)
 使い方: 写真の色 ÷ 写真全体の平均色 を元の色に掛ける (場所ごとの土の色は今まで通り、細かい粒・石・ひびだけ写真から) */
const PHOTO={sun:{value:new THREE.Vector3(0,1,0)}, _sets:[],   // sun: 太陽の向き (View が毎フレーム更新)
 use(){ return typeof GFX==="undefined"||GFX.pbr(); },
 tex(name){ const k="ph_"+name; if(TEX[k]) return TEX[k];
  const t=new THREE.TextureLoader().load("assets/tex/"+name+".jpg?v=2",()=>{ t._ok=true; PHOTO._chk(); });
  t.wrapS=t.wrapT=THREE.RepeatWrapping; t.anisotropy=8; return TEX[k]=t; },
 /* 一緒に使う写真の組。全部読めたら on=1 (シェーダーはそれまで写真を使わない) */
 set(names){ const key="set_"+names.join(","); if(TEX[key]) return TEX[key]; const s={on:{value:0},t:names.map(n=>this.tex(n))}; this._sets.push(s); this._chk(); return TEX[key]=s; },
 _chk(){ for(const s of this._sets) if(!s.on.value&&s.t.every(t=>t._ok)) s.on.value=1; },
 ready(){ return this._sets.every(s=>s.on.value>0); }};
/* 色調 (全画質): ACES の後に、暗い所を少し青く・明るい所を少し暖かく、明暗をわずかに締めて、鮮やかさを少し上げる (乾いた強い日差しの感じ) */
THREE.ShaderChunk.tonemapping_pars_fragment=THREE.ShaderChunk.tonemapping_pars_fragment
 .replace(/vec3 ACESFilmicToneMapping\( vec3 color \) \{/,`vec3 gradeCol(vec3 c){
 if(toneMappingExposure<0.0){   /* 写実 (js/render/look.js): 映像の素の色。わずかに締めるだけ */
  float g=dot(c,vec3(0.2126,0.7152,0.0722)); c=mix(vec3(g),c,1.04); return clamp(mix(c,c*c*(3.0-2.0*c),0.10),0.0,1.0); }
 float l=dot(c,vec3(0.2126,0.7152,0.0722));
 c*=mix(vec3(0.86,0.96,1.16),vec3(1.1,1.0,0.86),smoothstep(0.03,0.55,l));
 c=mix(vec3(l),c,1.18);
 c=mix(c,c*c*(3.0-2.0*c),0.32);
 return clamp(c,0.0,1.0); }
vec3 ACESFilmicToneMapping( vec3 color ) {`)
 .replace("color *= toneMappingExposure / 0.6;","color *= abs(toneMappingExposure) / 0.6;")
 .replace(/color = ACESOutputMat \* color;\s*return saturate\( color \);/,"color = ACESOutputMat * color;\n\treturn gradeCol( saturate( color ) );");
/* 影の 2 段: 平行光源の影が 2 枚のとき (View.farSun)、近くの細かい影 [0] の範囲内はそれを、外は遠くの粗い影 [1] を使う (境目はなめらかに) */
THREE.ShaderChunk.shadowmask_pars_fragment=THREE.ShaderChunk.shadowmask_pars_fragment.replace("#if NUM_DIR_LIGHT_SHADOWS > 0\n\tDirectionalLightShadow directionalLight;",
`#if NUM_DIR_LIGHT_SHADOWS == 2
 if(receiveShadow){
  float s0=getShadow(directionalShadowMap[0],directionalLightShadows[0].shadowMapSize,directionalLightShadows[0].shadowBias,directionalLightShadows[0].shadowRadius,vDirectionalShadowCoord[0]);
  float s1=getShadow(directionalShadowMap[1],directionalLightShadows[1].shadowMapSize,directionalLightShadows[1].shadowBias,directionalLightShadows[1].shadowRadius,vDirectionalShadowCoord[1]);
  vec3 p0=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w; vec2 e0=min(p0.xy,1.0-p0.xy);
  shadow*=mix(s1,s0,smoothstep(0.0,0.1,min(e0.x,e0.y)));
 }
 #elif NUM_DIR_LIGHT_SHADOWS > 0
\tDirectionalLightShadow directionalLight;`);
/* 空気遠近 (three.js の霧の計算を差し替え): 近くから少しずつ青白くかすむ指数の霞 + 遠くの端で景色を消す霧。
 カメラより高い所 (丘の上・木の上) は空気が薄いのでかすみにくい。霞の強さは霧の距離 (fogFar) から決めるので、雨で霧を近くしたときもそのまま濃くなる */
THREE.ShaderChunk.fog_pars_vertex="#ifdef USE_FOG\n varying float fogDepth; varying float vFogDY;\n#endif";
THREE.ShaderChunk.fog_vertex="#ifdef USE_FOG\n fogDepth=-mvPosition.z; vFogDY=(vec4(mvPosition.xyz,0.0)*viewMatrix).y;\n#endif";
THREE.ShaderChunk.fog_pars_fragment="#ifdef USE_FOG\n uniform vec3 fogColor; varying float fogDepth; varying float vFogDY;\n #ifdef FOG_EXP2\n uniform float fogDensity;\n #else\n uniform float fogNear; uniform float fogFar;\n #endif\n#endif";
THREE.ShaderChunk.fog_fragment=`#ifdef USE_FOG
 #ifdef FOG_EXP2
  float fogFactor=1.0-exp(-fogDensity*fogDensity*fogDepth*fogDepth);
 #else
  float fh=max(vFogDY,0.0)/60.0, fk= fh>0.001? (1.0-exp(-fh))/fh : 1.0;
  float haze=(1.0-exp(-fogDepth*(1.5/fogFar)*fk))*0.8;
  float fogFactor=max(haze,pow(smoothstep(fogNear,fogFar,fogDepth),1.4));
 #endif
 gl_FragColor.rgb=mix(gl_FragColor.rgb,fogColor,fogFactor);
#endif`;
/* 道路: 横方向=全幅(2*ROAD_W) / 縦方向=12m (白線3m+間隔9m) */
function roadTex(kind){
const gk=typeof GFX!=="undefined"? GFX.key() : "high", F= gk==="low"||(typeof GFX!=="undefined"&&!GFX.pbr())? 1 : gk==="mid"? 2 : 4;   // 画質で解像度 (高: 1024×2048 = 全幅で約 1 cm/画素)
const key="road_"+kind+"_"+F; if(TEX[key]) return TEX[key];
const W=256*F,H=512*F, [cv,c]=_cv(W,H);
const urban=kind==="urban";
c.fillStyle=urban?"#3b3c3f":"#66625c"; c.fillRect(0,0,W,H);
// 骨材(チップシール)の粒
for(let i=0;i<(urban?9000:16000)*F*F;i++){
 const l=urban? 40+Math.random()*50 : 60+Math.random()*80;
 c.fillStyle=`rgba(${l+8},${l+4},${l},${0.25+Math.random()*0.4})`;
 const s=(Math.random()<0.8?1:2)*(F>1?F*0.6:1); c.fillRect(Math.random()*W,Math.random()*H,s,s);
}
// 轍(わだち): 黒く滑らかに磨かれた帯
for(const u of [0.14,0.36,0.64,0.86]){
 const g=c.createLinearGradient((u-0.06)*W,0,(u+0.06)*W,0);
 g.addColorStop(0,"rgba(20,20,22,0)"); g.addColorStop(0.5,urban?"rgba(15,15,18,0.11)":"rgba(28,26,24,0.075)"); g.addColorStop(1,"rgba(20,20,22,0)");
 c.fillStyle=g; c.fillRect((u-0.06)*W,0,0.12*W,H);
}
// 標準以上では区画ごとに異なる補修マスクを使うので、12 m 周期の跡は薄くする。
c.globalAlpha=F===1?1:.14;
for(let i=0;i<(urban?3:4);i++){
 c.fillStyle=urban?`rgba(20,20,22,${0.08+Math.random()*0.1})`:`rgba(40,38,36,${0.08+Math.random()*0.1})`;
 const px=Math.random()*W*0.8, py=Math.random()*H; c.fillRect(px,py,20+Math.random()*60,30+Math.random()*120);
}
c.strokeStyle="rgba(15,14,13,0.5)"; c.lineWidth=F;
for(let i=0;i<14;i++){ c.beginPath(); let x=Math.random()*W, y=Math.random()*H; c.moveTo(x,y);
 for(let k=0;k<6*F;k++){ x+=(Math.random()-0.5)*18; y+=Math.random()*14; c.lineTo(x,y);} c.stroke(); }
c.globalAlpha=1;
// 路肩側の赤土の吹き溜まり(郊外)
if(!urban){
 for(const [a,b] of [[0,0.07],[0.93,1]]){
  const g=c.createLinearGradient(a*W,0,b*W,0);
  if(a===0){ g.addColorStop(0,"rgba(150,80,40,0.55)"); g.addColorStop(1,"rgba(150,80,40,0)"); }
  else { g.addColorStop(0,"rgba(150,80,40,0)"); g.addColorStop(1,"rgba(150,80,40,0.55)"); }
  c.fillStyle=g; c.fillRect(a*W,0,(b-a)*W,H);
 }
}
// 区画線 (豪州: 白の外側線 + 白破線センターライン)
const line=(u0,u1,v0,v1,a=0.92)=>{ c.fillStyle=`rgba(236,234,224,${a})`; c.fillRect(u0*W,v0*H,(u1-u0)*W,(v1-v0)*H);
 for(let i=0;i<60*F*F;i++){ c.fillStyle="rgba(80,78,72,0.25)"; c.fillRect(u0*W+Math.random()*(u1-u0)*W,v0*H+Math.random()*(v1-v0)*H,F,F);} };
line(0.018,0.036,0,1); line(0.964,0.982,0,1);
line(0.493,0.507,0,0.25);
TEX[key]=_tex(cv,true,16);
return TEX[key];
}
/* 地表ディテール(輝度, linear) 4mタイル */
function detailTex(){
if(TEX.detail) return TEX.detail;
const N=256,[cv,c]=_cv(N,N);
c.fillStyle="#808080"; c.fillRect(0,0,N,N);
for(let i=0;i<120;i++){ const l=Math.random()<0.5?100:160; c.fillStyle=`rgba(${l},${l},${l},0.12)`;
 c.beginPath(); c.ellipse(Math.random()*N,Math.random()*N,6+Math.random()*30,4+Math.random()*12,Math.random()*3,0,7); c.fill(); }
for(let i=0;i<9000;i++){ const l=Math.random()<0.5?50+Math.random()*40:170+Math.random()*60;
 c.fillStyle=`rgba(${l},${l},${l},0.45)`; const s=Math.random()<0.8?1:2; c.fillRect(Math.random()*N,Math.random()*N,s,s); }
TEX.detail=_tex(cv,false,8);
return TEX.detail;
}
// 写真は読み込み時に一度だけ合成。通信失敗時は元の模様のまま、低画質は写真を要求しない。
function cityMap(name,base){
 if(!PHOTO.use()) return base;
 if(TEX[name]) return TEX[name];
 const N=512,[cv,c]=_cv(N,N), map=TEX[name]=_tex(cv);
 if(base) c.drawImage(base.image,0,0,N,N);
 else { c.fillStyle="white"; c.fillRect(0,0,N,N); }
 const img=new Image();
 img.onload=()=>{
  c.save();
  // 建物ごとの塗装色や歩道の頂点色を残す。
  c.fillStyle="white"; c.fillRect(0,0,N,N);
  c.filter="grayscale(85%) brightness(177%) contrast(120%)";
  c.globalAlpha=name==="concrete_panels" ? .36:.72;
  c.drawImage(img,0,0,N,N); c.restore(); map.needsUpdate=true;
 };
 img.src="assets/tex/"+name+".jpg?v=1";
 return map;
}
function brickTex(){
if(TEX.brick) return TEX.brick;
const N=256,[cv,c]=_cv(N,N); // 2m×2m
c.fillStyle="#e8e4dc"; c.fillRect(0,0,N,N);
const rows=23, bh=N/rows, bw=bh*2.7;
for(let r=0;r<rows;r++) for(let x=-(r%2)*bw/2;x<N;x+=bw){
 const l=175+Math.random()*60; c.fillStyle=`rgb(${l},${l*0.97},${l*0.95})`;
 c.fillRect(x+1,r*bh+1,bw-2,bh-2);
}
TEX.brick=_tex(cv); return TEX.brick;
}
function corrTex(){
if(TEX.corr) return TEX.corr;
const W=64,H=64,[cv,c]=_cv(W,H); // 1m: 13山
for(let x=0;x<W;x++){ const l=180+60*Math.sin(x/W*13*2*Math.PI); c.fillStyle=`rgb(${l},${l},${l})`; c.fillRect(x,0,1,H); }
for(let i=0;i<40;i++){ c.fillStyle=`rgba(120,90,60,${Math.random()*0.15})`; c.fillRect(Math.random()*W,Math.random()*H,2,6); }
TEX.corr=_tex(cv); return TEX.corr;
}
function tileTex(){
if(TEX.tile) return TEX.tile;
const N=128,[cv,c]=_cv(N,N); // 1m: 4段×4列 テラコッタ瓦
c.fillStyle="#d8d2cc"; c.fillRect(0,0,N,N);
for(let r=0;r<4;r++) for(let k=0;k<4;k++){
 const l=170+Math.random()*70; const g=c.createLinearGradient(0,r*32,0,r*32+32);
 g.addColorStop(0,`rgb(${l*0.75},${l*0.75},${l*0.75})`); g.addColorStop(1,`rgb(${l},${l},${l})`);
 c.fillStyle=g; c.fillRect(k*32+((r%2)*16),r*32,31,31); c.fillRect(k*32+((r%2)*16)-N,r*32,31,31);
}
TEX.tile=_tex(cv); return TEX.tile;
}
/* オフィス: 6m(2スパン)×7m(2層) */
function officeTex(){
if(TEX.office) return TEX.office;
const N=256,[cv,c]=_cv(N,N);
c.fillStyle="#d9dcdf"; c.fillRect(0,0,N,N);
for(let fl=0;fl<2;fl++) for(let b=0;b<2;b++){
 const x=b*128+8, y=fl*128+30, w=112, h=90;
 const g=c.createLinearGradient(x,y,x+w*0.6,y+h); g.addColorStop(0,"#9fc0d8"); g.addColorStop(0.5,"#4a6c86"); g.addColorStop(1,"#2c4558");
 c.fillStyle=g; c.fillRect(x,y,w,h);
 c.fillStyle="rgba(255,255,255,0.18)"; c.beginPath(); c.moveTo(x,y+h*0.7); c.lineTo(x+w*0.5,y); c.lineTo(x+w*0.65,y); c.lineTo(x,y+h); c.fill();
 // 窓の奥のブラインド、外枠の陰と水切り。繰り返しの単位と描画回数はそのまま
 for(let pane=0;pane<3;pane++){
  const slats=(fl*7+b*3+pane*5)%11;
  c.fillStyle="rgba(221,214,192,.32)";
  for(let k=0;k<slats;k++) c.fillRect(x+pane*w/3,y+k*5,w/3,3);
 }
 c.fillStyle="rgba(11,25,34,.38)"; c.fillRect(x,y,w,5); c.fillRect(x,y,4,h);
 c.fillStyle="#6c7479"; c.fillRect(x-2,y+h,w+4,4);
 c.fillStyle="#f1efea"; c.fillRect(x-2,y+h,w+4,1);
 c.fillStyle="#c8ccd0"; for(let m=1;m<3;m++) c.fillRect(x+w*m/3-2,y,4,h);
}
TEX.office=_tex(cv); return TEX.office;
}
/* 集合住宅(ダーウィンの白いバルコニー付き高層): 6m×6.4m(2層) */
function resiTex(){
if(TEX.resi) return TEX.resi;
const N=256,[cv,c]=_cv(N,N);
c.fillStyle="#efede6"; c.fillRect(0,0,N,N);
for(let fl=0;fl<2;fl++){
 const y=fl*128;
 c.fillStyle="#30404c"; c.fillRect(14,y+22,228,84);
 c.fillStyle="rgba(170,200,220,0.35)"; c.fillRect(14,y+22,228,30);
 for(let j=0;j<6;j++){
  const x=16+j*37;
  c.fillStyle=j===1+fl*3?"#8f887b":"#394d58"; c.fillRect(x,y+30,26,52);
  c.fillStyle="#161e23"; c.fillRect(x,y+21,3,79);
 }
 c.fillStyle="rgba(20,25,26,.45)";c.fillRect(14,y+22,228,16);
 c.fillStyle="#f8f7f2"; c.fillRect(0,y+100,N,14);
 c.fillStyle="rgba(240,240,236,0.85)"; for(let x=10;x<N;x+=9) c.fillRect(x,y+70,2,30);
 c.fillRect(0,y+68,N,4);
 c.fillStyle="#d8d5cc"; c.fillRect(124,y+20,8,88);
}
TEX.resi=_tex(cv); return TEX.resi;
}
// 高層階は 1 枚を左右に分けて使う。ロード中・オフライン時は従来の 2 階分の模様を維持。
function floorMap(residential){
 if(!PHOTO.use()) return residential?resiTex():officeTex();
 if(!TEX.offices){
  // 2 面とも一度に焼き込み、デコードした原画像への参照は残さない。
  const surfaces=[officeTex(),resiTex()].map(base=>{
   const [cv,c]=_cv(512,512);
   c.drawImage(base.image,0,0,512,512);
   return _tex(cv);
  });
  [TEX.offices,TEX.apartments]=surfaces;
  const img=new Image();
  img.onload=()=>{
   const w=img.width/2;
   surfaces.forEach((map,i)=>{
    map.image.getContext("2d").drawImage(img,i*w,0,w,img.height,0,0,512,512);
    map.repeat.set(.5,.5);  // 読み込み後は 4 階分。実際の階高を変えない。
    map.needsUpdate=true;
   });
  };
  img.src="assets/tex/floors.jpg?v=1";
 }
 return residential?TEX.apartments:TEX.offices;
}

// 窓の反射。反射ベクトルを頂点で求め、画素ごとに視線の角度と空・道路の境目を補間する。
// 近景だけ既存の壁面を向かい側のビルに見立てて参照する。反射用カメラや別の描画パスは使わない。
function facadeMaterial(kind,map){
 const mat=new THREE.MeshLambertMaterial({vertexColors:true,map});
 if(!PHOTO.use()) return mat;
 const shop=kind==="retail";
 mat.customProgramCacheKey=()=>"facade_"+kind;
 mat.onBeforeCompile=sh=>{
  sh.vertexShader="varying vec4 vFacade;\n"+sh.vertexShader.replace("#include <project_vertex>",`#include <project_vertex>
   vec3 fn=normalize(transformedNormal);
   vFacade=vec4((vec4(reflect(mvPosition.xyz,fn),0.)*viewMatrix).xyz,-dot(mvPosition.xyz,fn));`);
  sh.fragmentShader="varying vec4 vFacade;\n"+sh.fragmentShader.replace("#include <envmap_fragment>",`
   float fd=max(.01,length(vFacade.xyz));
   vec3 ray=vFacade.xyz/fd;
   float edge=1.-clamp(vFacade.w/fd,0.,1.);
   float pane=1.-smoothstep(.21,.59,dot(diffuseColor.rgb,vec3(.25,.65,.1)));
   vec3 skyTint=mix(vec3(.13,.105,.08),vec3(.54,.69,.82),smoothstep(-.085,.22,ray.y));
   ${shop?`
    // 枠、腰板、看板を除く。ガラスにはひさしの暗い下面も映る。
    vec2 cell=fract(vUv*4.);
    // 右端の列はサッシ 3 種と給油機。窓の上まで反射させ、給油機は除外。
    float top=mix(.735,.95,step(.875,vUv.x));
    pane*=smoothstep(.035,.08,cell.y)*(1.-smoothstep(top-.035,top,cell.y));
    pane*=1.-step(.875,vUv.x)*(1.-step(.25,vUv.y));
    skyTint*=1.-.78*smoothstep(.04,.31,ray.y+.25*cell.y);
    outgoingLight*=1.+pane*.65;
   `:`
    // 引いた画面で同じ色の窓が整列しないよう部屋ごとに明るさを変える。
    vec2 room=floor(vUv*vec2(6.,4.));
    // 同じ階でも列ごとにブラインドの開き具合を変える。
    float blind=fract(52.982*fract(dot(room,vec2(.06711,.005837))+vColor.g*.21));
    float closed=smoothstep(.80,.95,blind)*smoothstep(.34,.44,fract(vUv.y*4.));
    outgoingLight+=vec3(.043,.035,.024)*closed*pane*(1.-smoothstep(80.,210.,fd));
    outgoingLight*=1.+pane*(blind-.42)*.47;
    if(fd<155.){
     vec2 reflected=vec2(dot(ray.xz,vec2(.78,-.63)),ray.y)*1.35;
     vec3 opposite=mapTexelToLinear(texture2D(map,reflected)).rgb;
     skyTint=mix(skyTint,opposite,.45*(1.-smoothstep(65.,155.,fd))*(1.-smoothstep(.12,.52,ray.y)));
    }
   `}
   float fresnel=.13+.5*edge*edge*edge;
   vec3 ambient=vIndirectFront*.46;
   outgoingLight=mix(outgoingLight,skyTint*ambient,pane*fresnel);
   #include <envmap_fragment>`);
 };
 return mat;
}
// 店舗の画像の右 128 px。窓枠の陰、通りの映り込み、ブラインドは読み込み時に一度だけ描く。
function retailDetails(c){
 for(let i=0;i<3;i++){
  c.save(); c.translate(896,i*128);
  c.fillStyle="#c8c2b3"; c.fillRect(0,0,128,128);
  c.fillStyle="#373831"; c.fillRect(6,6,116,116);
  const g=c.createLinearGradient(0,9,15,119);
  for(const [t,col] of [[0,"#23313b"],[.37,"#63859b"],[.54,"#8b9a9c"],[.55,"#4b544f"],[1,"#242923"]]) g.addColorStop(t,col);
  c.fillStyle=g; c.fillRect(9,9,110,110);
  for(let j=0;j<2;j++){
   const x=9+j*56, h=[[46,27],[85,85],[10,59]][i][j];
   c.fillStyle="rgba(213,202,174,.63)"; c.fillRect(x,10,54,h);
   c.fillStyle="rgba(42,47,46,.56)";
   for(let k=11;k<h+10;k+=4) c.fillRect(x,k,54,1.6);
   c.fillStyle="rgba(188,216,229,.16)"; c.fillRect(x+3,11,12,107);
  }
  c.fillStyle="rgba(21,19,17,.42)"; c.fillRect(7,7,114,9); c.fillRect(7,16,5,104);
  c.fillStyle="#363830";c.fillRect(60,6,7,116); c.fillRect(7,36,114,5);
  c.fillStyle="#dbd8c9";c.fillRect(61,6,3,116); c.fillRect(6,36,116,2); c.fillRect(2,120,124,4);
  c.restore();
 }
 c.save(); c.translate(896,384);
 c.fillStyle="#ecebe3"; c.fillRect(0,0,128,128);
 c.fillStyle="#1f282b"; c.fillRect(5,5,118,92);
 c.fillStyle="#b6c3b1"; c.fillRect(30,13,68,31);
 c.fillStyle="#35433f"; c.font="bold 13px monospace"; c.fillText("0.00",60,26); c.fillText("0.00",60,40);
 for(let i=0;i<3;i++){
  c.fillStyle=["#5c9953","#d8ad39","#2e6486"][i]; c.fillRect(11+i*37,69,32,22);
  c.fillStyle="#151e21";c.fillRect(20+i*37,72,15,17);
  c.fillStyle="#c2c5bf"; c.fillRect(20+i*37,53,15,6);
 }
 c.fillStyle="#a33223";c.fillRect(0,103,128,25);
 c.restore();
}
/* 通りに面した店の窓と看板。1 枚にまとめ、地域ごとに違う列を使う。
   店名や実在の広告を複製せず、業種だけを表示。 */
function retailTex(){
 const scale=GFX.pv()?2:GFX.key()==="high"?1:.5, key="retail"+GFX.key()+(GFX.pv()?"pv":"");   // 画質「PV」は写真の元の細かさで
 if(TEX[key]) return TEX[key];
 const [cv,c]=_cv(1024*scale,512*scale);
 c.scale(scale,scale);
 retailDetails(c);
 c.scale(.875,1); // 16 店舗を各 224 × 128 に収め、テクスチャの総面積を維持
 const names=["CAFE","MARKET","PHARMACY","BAKERY","COFFEE","OUTDOORS","GROCER","HARDWARE",
  "MOTEL","TYRES","GENERAL STORE","TAKE AWAY","OPALS","GALLERY","MOTEL","GEMS"];
 const colors=["#264644","#944d36","#355d70","#b17b36","#424938","#824737","#306257","#806343",
  "#863d30","#3d556a","#74452d","#913f38","#456371","#865033","#865637","#30534d"];
 for(let i=0;i<16;i++){
  c.save(); c.translate(i%4*256,Math.floor(i/4)*128);
  c.fillStyle="#d8ccad"; c.fillRect(0,0,256,128);
  const g=c.createLinearGradient(0,35,0,119);
  g.addColorStop(0,"#12242b"); g.addColorStop(.46,"#445661"); g.addColorStop(.54,"#212c2b"); g.addColorStop(1,"#483b30");
  c.fillStyle=g; c.fillRect(5,32,246,88);
  const door=1+(i%4);
  for(let j=0;j<6;j++){
   const x=j*41+6;
   c.fillStyle="#202526"; c.fillRect(x,31,3,89);
   c.fillStyle="#abafa6"; c.fillRect(x+2,32,1,88);
   if(j===door){
    c.fillStyle="#142027"; c.fillRect(x+4,53,35,75);
    c.fillStyle="#4e5c5c"; c.fillRect(x+6,56,31,58);
    c.fillStyle="#c6bfa8"; c.fillRect(x+8,83,2,15);
   }else{
    c.fillStyle="rgba(197,214,216,.16)"; c.fillRect(x+4,37,36,20+i%7);
    for(let k=0;k<3;k++){
     c.fillStyle="#242529"; c.fillRect(x+4,93+k*9,36,2);
     for(let b=0;b<6;b++){
      c.fillStyle=["#88654a","#9f8667","#8a6649","#645742","#495454","#4f3b32"][(i+j*3+b*7+k)%6];
      c.fillRect(x+4+b*6,88+k*9,4,5);
     }
    }
    if((i+j)%4===0){ c.fillStyle="#d9c399"; c.fillRect(x+9,66,18,23);
     c.fillStyle=colors[i]; c.fillRect(x+10,68,16,6); c.fillRect(x+10,76,12,2); }
   }
  }
  // 日よけ下のガラスに空と歩道が映る。窓ごとに棚、ブラインド、ポスターを変える。
  for(let j=0;j<6;j++){
   if(j===door) continue;
   const x=j*41+10;
   if((j+i*3)%5===0){
    c.fillStyle="#867d6e";c.fillRect(x,52,36,64);
    for(let y=53;y<116;y+=4){ c.fillStyle="#5e574a";c.fillRect(x,y,36,1); }
   }
   const r=c.createLinearGradient(x,36,x+14,108);
   r.addColorStop(0,"rgba(151,189,209,.42)");r.addColorStop(.55,"rgba(175,203,220,.26)");
   r.addColorStop(.56,"rgba(170,132,90,.09)");r.addColorStop(1,"rgba(205,167,123,.20)");
   c.fillStyle=r;c.fillRect(x,36,36,81);
  }
  c.fillStyle="#262a26";c.fillRect(5,50,246,3);
  c.fillStyle=colors[i];c.fillRect(0,0,256,32);
  c.fillStyle="#f5ebd1";c.fillRect(0,29,256,2);
  c.font=["bold 19px serif","bold 19px sans-serif","bold italic 20px sans-serif","17px sans-serif"][i%4];
  c.textAlign="center"; c.fillText(names[i],128,19,214);
  c.fillStyle="rgba(0,0,0,.38)"; c.fillRect(0,32,256,7);
  c.restore();
 }
 const map=TEX[key]=_tex(cv,true,4);
 if(PHOTO.use()){
  // 看板の下だけを差し替える。16 店分を同じマップに焼き、元画像は GPU に送らない。
  const img=new Image();
  img.onload=()=>{
   const w=img.width/4,h=img.height/4;
   c.imageSmoothingQuality="high";
   for(let i=0;i<16;i++){
    const col=i%4,row=Math.floor(i/4);
    c.drawImage(img,col*w+2,row*h+3,w-4,h-6,col*256+4,row*128+32,248,94);
    const g=c.createLinearGradient(0,row*128+32,0,row*128+126);
    g.addColorStop(0,"rgba(10,14,17,.54)"); g.addColorStop(.28,"rgba(9,17,22,.07)");
    g.addColorStop(.83,"rgba(4,11,18,0)"); g.addColorStop(1,"rgba(22,14,9,.25)");
    c.fillStyle=g; c.fillRect(col*256+4,row*128+32,248,94);
   }
   map.needsUpdate=true;
  };
  img.src="assets/tex/retail.jpg?v=1";
 }
 return map;
}
/* 商店ファサード: 8m×4m (下2.7mがガラス、上は看板帯) */
/* ---- 標識(キャンバス文字) ---- */
const SIGN_CACHE=new Map(), SIGN_META=new Map();
function _signWH(kind){ let W=512,H=256; if(kind==="speed"){W=256;H=320;} if(kind==="banner"){W=512;H=160;} if(kind==="warn"){W=256;H=256;} if(kind==="giveway"){W=256;H=230;} return [W,H]; }
function _rr(c,x,y,w,h,r){ c.beginPath(); c.moveTo(x+r,y); c.arcTo(x+w,y,x+w,y+h,r); c.arcTo(x+w,y+h,x,y+h,r); c.arcTo(x,y+h,x,y,r); c.arcTo(x,y,x+w,y,r); c.closePath(); }
/* 標識板の外形 (表・裏の切り抜き用) */
function _signShape(c,kind,W,H){
 if(kind==="warn"){ c.save(); c.translate(W/2,H/2); c.rotate(Math.PI/4); _rr(c,-86,-86,172,172,14); c.restore(); }
 else if(kind==="giveway"){ c.beginPath(); c.moveTo(8,14); c.lineTo(W-8,14); c.lineTo(W/2,H-8); c.closePath(); }
 else if(kind==="banner"){ c.beginPath(); c.rect(0,0,W,H); }
 else _rr(c,0,0,W,H,kind==="speed"?18:26);
}
/* 汚れ・日焼け (板の上だけ): 下ほど赤土のほこり、細かい点、雨だれの筋、ときどき弾痕 (奥地の標識によくある) */
function _signWear(c,W,H,key,back){
 let sd=7; for(let i=0;i<key.length;i++) sd=(sd*31+key.charCodeAt(i))>>>0;
 const R=()=>{ sd=(sd*1664525+1013904223)>>>0; return sd/4294967296; };
 c.save(); c.globalCompositeOperation="source-atop";
 c.fillStyle=`rgba(255,246,228,${0.05+0.07*R()})`; c.fillRect(0,0,W,H);
 const g=c.createLinearGradient(0,H*0.45,0,H); g.addColorStop(0,"rgba(160,80,40,0)"); g.addColorStop(1,`rgba(150,72,34,${(back?0.1:0.2)+0.12*R()})`); c.fillStyle=g; c.fillRect(0,0,W,H);
 for(let i=0;i<14;i++){ const x=R()*W, w=1+R()*3, l=H*(0.15+0.5*R()); const gs=c.createLinearGradient(0,0,0,l); gs.addColorStop(0,"rgba(110,80,55,0.10)"); gs.addColorStop(1,"rgba(110,80,55,0)"); c.fillStyle=gs; c.fillRect(x,0,w,l); }
 for(let i=0;i<900;i++){ const x=R()*W, y=Math.pow(R(),0.7)*H, r=0.4+R()*1.1; c.fillStyle=R()<0.75?`rgba(120,62,30,${0.08+0.22*R()})`:`rgba(255,255,255,${0.06+0.1*R()})`; c.fillRect(x,y,r,r); }
 for(let i=0;i<5;i++){ const x=R()*W, y=R()*H, a=R()*6.28, l=8+R()*30; c.strokeStyle=`rgba(255,255,255,${0.08+0.1*R()})`; c.lineWidth=0.8; c.beginPath(); c.moveTo(x,y); c.lineTo(x+Math.cos(a)*l,y+Math.sin(a)*l); c.stroke(); }
 if(!back&&/^warn\|/.test(key)&&R()<0.4){ const n=1+Math.floor(R()*4);
  for(let i=0;i<n;i++){ const x=W*(0.3+0.4*R()), y=H*(0.3+0.4*R());
   c.fillStyle="rgba(190,192,195,0.95)"; c.beginPath(); c.arc(x,y,4.2+R()*1.5,0,7); c.fill();
   c.fillStyle="#1a1a1a"; c.beginPath(); c.arc(x,y,2.2,0,7); c.fill(); } }
 c.restore();
}
/* 標識の裏 (灰色のアルミ板・外形は表と同じ) */
function signBackTex(kind,aspect){
 const A=(kind==="green"||kind==="blue"||kind==="brown")&&aspect? Math.round(Math.min(5,Math.max(1,aspect))*4)/4 : 0;
 const key="back|"+kind+(A?"|"+A:""); if(SIGN_CACHE.has(key)) return SIGN_CACHE.get(key);
 let [W,H]=_signWH(kind); if(A) W=Math.round(H*A); const [cv,c]=_cv(W,H);
 _signShape(c,kind,W,H); c.fillStyle="#b4b8bb"; c.fill();
 c.save(); c.globalCompositeOperation="source-atop"; for(let y=0;y<H;y+=2){ c.fillStyle=`rgba(${y%6?255:0},${y%6?255:0},${y%6?255:0},0.04)`; c.fillRect(0,y,W,1); } c.restore();
 _signWear(c,W,H,key,true);
 const t=_tex(cv,true,8); SIGN_CACHE.set(key,t); return t;
}
/* 道路標識の字: Overpass (Highway Gothic 系。豪州 AS 1744 の字に近い)。読み込めたら、それまでに描いた標識を描き直す */
const SIGN_FONT=(()=>{ if(typeof FontFace==="undefined"||typeof document==="undefined") return null;
 const f=new FontFace("SignAU","url(assets/fonts/overpass-latin-700-normal.woff2)",{weight:"700"});
 f.load().then(ff=>{ document.fonts.add(ff);
  for(const [k,m] of [...SIGN_META]){ const t=SIGN_CACHE.get(k); if(!t) continue;
   SIGN_CACHE.delete(k); const n=signTex(m[0],m[1],true,m[2]); SIGN_CACHE.set(k,t); t.image=n.image; t.needsUpdate=true; n.dispose(); } }).catch(()=>{});
 return f; })();
/* 信号の予告 (豪州の PREPARE TO STOP): 黄色の板・信号機の絵のひし形・赤い板の字。上の両角の灯は別の物 (view.js) */
function prepareTex(){
 if(TEX.prepare) return TEX.prepare;
 const [cv,c]=_cv(256,440), Y="#f7b500", B="#161616"; c.fillStyle=Y; _rr(c,0,0,256,440,24); c.fill(); c.strokeStyle=B; c.lineWidth=6; _rr(c,8,8,240,424,18); c.stroke();
 c.save(); c.translate(128,158); c.rotate(Math.PI/4); _rr(c,-73,-73,146,146,10); c.stroke(); c.restore();
 c.fillStyle=B; _rr(c,107,86,42,136,8); c.fill(); for(const y of [108,154,200]) for(const s of [-1,1]){ c.beginPath(); c.moveTo(128+s*20,y-17); c.lineTo(128+s*41,y-17); c.lineTo(128+s*20,y+10); c.fill(); }
 c.fillRect(121,222,14,18); c.fillRect(121,72,14,16); c.fillStyle=Y; for(const y of [108,154,200]){ c.beginPath(); c.arc(128,y,15,0,7); c.fill(); }
 c.fillStyle="#a3161f"; _rr(c,40,300,176,110,10); c.fill(); c.strokeStyle="#161616"; c.lineWidth=3; c.stroke(); c.fillStyle="#fff"; c.textAlign="center"; c.textBaseline="middle"; c.font="bold 36px 'SignAU',Arial,Helvetica,sans-serif"; c.fillText("PREPARE",128,334,160); c.fillText("TO STOP",128,378,160);
 const t=new THREE.CanvasTexture(cv); t.encoding=THREE.sRGBEncoding; t.anisotropy=8; return (TEX.prepare=t); }
function signTex(kind,text,wear,aspect){
const guide=kind==="green"||kind==="blue"||kind==="brown", A=wear&&guide&&aspect? Math.round(Math.min(5,Math.max(1,aspect))*20)/20 : 0;
const key=kind+"|"+text+(wear?"|w":"")+(A?"|"+A:""); if(SIGN_CACHE.has(key)) return SIGN_CACHE.get(key);
if(wear) SIGN_META.set(key,[kind,text,aspect]);
let [W,H]=_signWH(kind); if(A) W=Math.round(H*A);   // 案内板は板の縦横比どおりに描く (字が伸びない)
const K=wear&&!(typeof GFX!=="undefined"&&(GFX.mobile()||GFX.key()==="low"))?2:1;   // スマホ・低画質は半分の解像度 (案内板 1 枚で 6.6 MB → 1.7 MB。GPU のメモリ不足で描画が途切れるのを防ぐ)
const [cv,c]=_cv(W*K,H*K); c.scale(K,K);
const rr=(x,y,w,h,r)=>_rr(c,x,y,w,h,r);
const FF=wear? "'SignAU',Arial,Helvetica,sans-serif" : "Arial,Helvetica,sans-serif";
c.textAlign="center"; c.textBaseline="middle";
if(kind==="green"||kind==="blue"||kind==="brown"){
 c.fillStyle={green:"#0d6b3c",blue:"#1f4f9c",brown:"#6b3b1f"}[kind]; rr(0,0,W,H,26); c.fill();
 c.strokeStyle="#fff"; c.lineWidth=10; rr(12,12,W-24,H-24,18); c.stroke();
 const lines=text.split("\n"); c.fillStyle="#fff";
 lines.forEach((ln,i)=>{ const parts=ln.split("|");
  const post=A===1&&lines.length===2; let fs=post? 92 : A&&lines.length===1? 96 : 58; c.font="bold "+fs+"px "+FF;
  { const need=parts.length===2? c.measureText(parts[0]).width+c.measureText(parts[1]).width+50 : c.measureText(ln).width, room=W-88;   // 入らなければ字を小さく
   if(need>room){ fs=Math.floor(fs*room/need); c.font="bold "+fs+"px "+FF; } }
  const y=H/2+(i-(lines.length-1)/2)*(post?90:72)+(wear?fs*0.06:0);
  if(parts.length===2){ c.textAlign="left"; c.fillText(parts[0],44,y); c.textAlign="right"; c.fillText(parts[1],W-44,y); c.textAlign="center"; }
  else c.fillText(ln,W/2,y); });
} else if(kind==="banner"){
 c.fillStyle="#f6c400"; c.fillRect(0,0,W,H); c.strokeStyle="#111"; c.lineWidth=8; c.strokeRect(8,8,W-16,H-16);
 c.fillStyle="#111"; c.font="bold 50px "+FF;
 text.split("\n").forEach((l,i,a)=>c.fillText(l,W/2,H/2+(i-(a.length-1)/2)*56));
} else if(kind==="speed"){
 c.fillStyle="#fff"; rr(0,0,W,H,18); c.fill(); c.strokeStyle="#111"; c.lineWidth=8; rr(8,8,W-16,H-16,12); c.stroke();
 c.fillStyle="#d71920"; c.beginPath(); c.arc(W/2,H/2,108,0,7); c.fill();
 c.fillStyle="#fff"; c.beginPath(); c.arc(W/2,H/2,82,0,7); c.fill();
 c.fillStyle="#111"; c.font=`bold ${text.length>2?78:100}px ${FF}`; c.fillText(text,W/2,H/2+6);
} else if(kind==="giveway"){   // 逆三角 (赤枠・白地) GIVE WAY
 c.fillStyle="#d71920"; c.beginPath(); c.moveTo(8,14); c.lineTo(W-8,14); c.lineTo(W/2,H-8); c.closePath(); c.fill();
 c.fillStyle="#fff"; c.beginPath(); c.moveTo(56,40); c.lineTo(W-56,40); c.lineTo(W/2,H-58); c.closePath(); c.fill();
 c.fillStyle="#111"; c.font="bold 30px "+FF; c.fillText("GIVE",W/2,76); c.fillText("WAY",W/2,112);
} else if(kind==="warn"&&text==="rab"){   // ラウンドアバウト予告 (黄ひし形・3 本の回る矢印)
 c.save(); c.translate(W/2,H/2); c.rotate(Math.PI/4);
 c.fillStyle="#f6c400"; rr(-86,-86,172,172,14); c.fill(); c.strokeStyle="#111"; c.lineWidth=7; rr(-78,-78,156,156,10); c.stroke(); c.restore();
 c.save(); c.translate(W/2,H/2); c.strokeStyle="#111"; c.fillStyle="#111"; c.lineWidth=11;
 for(let k=0;k<3;k++){ const a0=k*2*Math.PI/3-Math.PI/2+0.35, a1=a0+1.45;
  c.beginPath(); c.arc(0,0,44,a0,a1); c.stroke();
  const hx=Math.cos(a1)*44, hy=Math.sin(a1)*44, tx=-Math.sin(a1), ty=Math.cos(a1);
  c.beginPath(); c.moveTo(hx+tx*20,hy+ty*20); c.lineTo(hx-ty*16-tx*4,hy+tx*16-ty*4); c.lineTo(hx+ty*16-tx*4,hy-tx*16-ty*4); c.closePath(); c.fill(); }
 c.restore();
} else if(kind==="warn"){
 c.save(); c.translate(W/2,H/2); c.rotate(Math.PI/4);
 c.fillStyle="#f6c400"; rr(-86,-86,172,172,14); c.fill(); c.strokeStyle="#111"; c.lineWidth=7; rr(-78,-78,156,156,10); c.stroke(); c.restore();
 c.fillStyle="#111";
 if(text==="kangaroo"){ // カンガルーのシルエット
  c.save(); c.translate(W/2,H/2+4);
  if(wear){   // 跳ねるカンガルー (右向き): 前かがみの胴・太い尾・大きな後ろ脚・小さな頭と耳
   c.beginPath(); c.ellipse(-2,2,34,21,-0.62,0,7); c.fill();
   c.beginPath(); c.ellipse(18,-22,13,11,-0.9,0,7); c.fill();
   c.beginPath(); c.ellipse(31,-36,12,7.5,0.35,0,7); c.fill();
   c.beginPath(); c.moveTo(24,-40); c.lineTo(19,-58); c.lineTo(29,-43); c.fill();
   c.beginPath(); c.moveTo(28,-41); c.lineTo(26,-59); c.lineTo(33,-42); c.fill();
   c.beginPath(); c.moveTo(-26,14); c.quadraticCurveTo(-52,26,-78,52); c.quadraticCurveTo(-70,54,-64,50); c.quadraticCurveTo(-42,36,-16,24); c.closePath(); c.fill();
   c.beginPath(); c.ellipse(-8,20,22,14,0.55,0,7); c.fill();
   c.beginPath(); c.moveTo(-6,30); c.lineTo(36,50); c.quadraticCurveTo(40,54,34,56); c.lineTo(-12,40); c.closePath(); c.fill();
   c.lineWidth=5; c.lineCap="round"; c.strokeStyle="#111"; c.beginPath(); c.moveTo(24,-12); c.lineTo(36,0); c.stroke();
  } else { c.translate(-6,2); c.scale(1.1,1.1);
  c.beginPath(); c.ellipse(0,8,30,20,-0.5,0,7); c.fill();
  c.beginPath(); c.ellipse(24,-22,9,12,0.3,0,7); c.fill();
  c.beginPath(); c.moveTo(26,-34); c.lineTo(22,-50); c.lineTo(30,-36); c.fill();
  c.beginPath(); c.moveTo(-24,16); c.quadraticCurveTo(-60,30,-70,50); c.lineTo(-62,52); c.quadraticCurveTo(-48,34,-18,26); c.fill();
  c.fillRect(-6,22,30,7); c.fillRect(14,24,30,6); }
  c.restore();
 } else if(text==="cow"){
  c.save(); c.translate(W/2,H/2+8);
  c.fillRect(-38,-14,62,30); c.fillRect(-34,14,8,22); c.fillRect(12,14,8,22); c.fillRect(24,-24,22,20); c.restore();
 } else {
  if(wear){ c.save(); c.translate(W/2,0); c.scale(0.84,1); c.font="bold 40px "+FF;   // 豪州の警告標識は幅の狭い字 (AS 1744 の C・D 系)
   text.split("\n").forEach((l,i,a)=>c.fillText(l,0,H/2+3+(i-(a.length-1)/2)*40)); c.restore(); }
  else { c.font="bold 34px "+FF; text.split("\n").forEach((l,i,a)=>c.fillText(l,W/2,H/2+(i-(a.length-1)/2)*38)); }
 }
}
if(wear) _signWear(c,W,H,key,false);
const t=_tex(cv,true,8); SIGN_CACHE.set(key,t); return t;
}
/* ---- 地表マテリアル (頂点カラー=土 / aVeg=植生色+被覆率 / aMisc=野焼き,礫,農地) ---- */
const GLSL_NOISE=`
float gHash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float gVn(vec2 p){vec2 i=floor(p);vec2 f=fract(p);vec2 u=f*f*(3.0-2.0*f);
return mix(mix(gHash(i),gHash(i+vec2(1.,0.)),u.x),mix(gHash(i+vec2(0.,1.)),gHash(i+vec2(1.,1.)),u.x),u.y);}
float gFbm(vec2 p){float v=0.0;float a=0.5;for(int i=0;i<4;i++){v+=a*gVn(p);p=p*2.03+vec2(1.7,9.2);a*=0.5;}return v;}
`;
/* 砂利の位置・明暗・乾いた土の割れ目をタイルに焼く。毎画素の近傍 9 セル探索を省く。
   G と B は石の傾き、A は粘土の割れ目。道路の砂利と地形で同じ画像を使う。 */
function gravelTex(){
 if(TEX.gravel) return TEX.gravel;
 const n=256, data=new Uint8Array(n*n*4);
 let seed=2956;
 const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
 const grid=Array.from({length:64},()=>[rand(),rand()]);
 for(let y=0;y<n;y++) for(let x=0;x<n;x++){
  const u=x/32,v=y/32, i=Math.floor(u),j=Math.floor(v), k=(y*n+x)*4;
  let a=10,b=10;
  for(let dy=-1;dy<=1;dy++) for(let dx=-1;dx<=1;dx++){
   const p=grid[((j+dy)&7)*8+((i+dx)&7)];
   const d=(i+dx+p[0]-u)**2+(j+dy+p[1]-v)**2;
   if(d<a){b=a;a=d;} else if(d<b) b=d;
  }
  data[k+1]=data[k+2]=128;
  data[k+3]=255*Math.max(0,1-24*(Math.sqrt(b)-Math.sqrt(a)));
 }
 for(let i=0;i<3500;i++){
  const x=rand()*n,y=rand()*n,r=1+rand()**3*4, w=.44+rand()*.64, tone=96+158*rand();
  for(let j=-5;j<=5;j++) for(let l=-5;l<=5;l++){
   const dx=(Math.floor(x)+l-x)/r,dy=(Math.floor(y)+j-y)/(r*w);
   if(dx*dx+dy*dy+.41*dx*dy>1) continue;
   const k=(((Math.floor(y)+j)&255)*n+((Math.floor(x)+l)&255))*4;
   data[k]=tone; data[k+1]=128+dx*108; data[k+2]=128+dy*108;
  }
 }
 const tex=new THREE.DataTexture(data,n,n,THREE.RGBAFormat);
 tex.wrapS=tex.wrapT=THREE.RepeatWrapping; tex.generateMipmaps=true;
 tex.minFilter=THREE.LinearMipmapLinearFilter; tex.magFilter=THREE.LinearFilter; tex.needsUpdate=true;
 return TEX.gravel=tex;
}
function makeGroundMaterial(){
const mat=new THREE.MeshLambertMaterial({vertexColors:true}); mat.userData.late=1;   // 画面を広く覆い計算も重いので、手前の物の後に描く (js/render/thrift.js)
mat.userData.uniforms={uDetail:{value:detailTex()},uGWet:{value:0},uGDry:{value:0}};
const PH=PHOTO.use()? 1 : 0;
if(PH){ const S=PHOTO.set(["ground-laterite","ground-dry","ground-laterite-n","ground-dry-n"]);
 Object.assign(mat.userData.uniforms,{uGravel:{value:gravelTex()},uPhOn:S.on,uPhA:{value:S.t[0]},uPhB:{value:S.t[1]},uPhAN:{value:S.t[2]},uPhBN:{value:S.t[3]},uPhSun:PHOTO.sun}); }
mat.onBeforeCompile=(sh)=>{
 Object.assign(sh.uniforms,mat.userData.uniforms);
 sh.vertexShader="#define ATM_FRAG\nattribute vec4 aVeg;\nattribute vec4 aMisc;\nvarying vec4 vVeg;\nvarying vec4 vMisc;\nvarying vec2 vLot;\nvarying vec3 vWPos;\nvarying float vCamD;\n"+sh.vertexShader
  .replace("#include <begin_vertex>","#include <begin_vertex>\nvVeg=aVeg; vMisc=aMisc; vLot=uv; vWPos=(modelMatrix*vec4(transformed,1.0)).xyz; vCamD=length((modelViewMatrix*vec4(transformed,1.0)).xyz);");
 sh.fragmentShader=(PH? "#define GPHOTO\nuniform float uPhOn;\nuniform sampler2D uPhA;\nuniform sampler2D uPhB;\nuniform sampler2D uGravel;\nuniform sampler2D uPhAN;\nuniform sampler2D uPhBN;\nuniform vec3 uPhSun;\n" : "")+"uniform sampler2D uDetail;\nuniform float uGWet;\nuniform float uGDry;\nvarying vec4 vVeg;\nvarying vec4 vMisc;\nvarying vec2 vLot;\nvarying vec3 vWPos;\nvarying float vCamD;\n"+GLSL_NOISE+sh.fragmentShader
  .replace("#include <color_fragment>",`#include <color_fragment>
{
 vec2 q=vWPos.xz;
 float n1=gFbm(q*0.011), n2=gVn(q*0.13), n3=gVn(q*0.7);
 float cov=vVeg.a;
 float th=1.0-cov;
 float n4=gVn(q*1.9);
 float vm=smoothstep(th-0.22,th+0.22,n1*0.45+n2*0.3+n3*0.15+n4*0.1);
 // 枯れ草の下の細かな陰と乾いた土の混ざり。遠くは平均色へ戻す。
 float litter=(n3*.6+n4*.4-.5)*(1.-smoothstep(35.,145.,vCamD));
 vec3 c=mix(diffuseColor.rgb,vVeg.rgb*(.80+.18*n2+.46*litter),vm*.88);
 float bn=0.;
 if(vMisc.x>0.) bn=smoothstep(.54,.70,gFbm(q*.0045+vec2(13.,7.)))*vMisc.x;
 c=mix(c,vec3(0.025,0.022,0.02)+0.02*n3,bn*0.85);
 vec2 sq=q*3.0, sc=floor(sq); vec2 so=vec2(gHash(sc+3.1),gHash(sc+7.7))*0.5+0.25;
 float stn=step(1.0-0.45*vMisc.y,gHash(sc))*(1.0-smoothstep(0.12,0.2,length(fract(sq)-so)))*vMisc.y;
 c=mix(c,vec3(0.17,0.10,0.07),stn*0.8);   /* 礫 (ギバー): 赤茶の石。黒くしすぎない */
 c=mix(c,c*vec3(1.12,1.05,0.95),vMisc.y*0.35*n1);
 if(vMisc.z>0.01){
  vec2 cell=floor((q+vec2(37.,11.))/vec2(160.,110.)); float h=gHash(cell);
  vec3 fc= h<0.42?vec3(0.10,0.20,0.03): h<0.68?vec3(0.18,0.27,0.05): h<0.80?vec3(0.62,0.52,0.02): vec3(0.20,0.12,0.06);
  vec2 lq=fract((q+vec2(37.,11.))/vec2(160.,110.));
  float edge=step(0.985,max(lq.x,lq.y));
  fc*=0.9+0.12*sin((h<0.5?q.x:q.y)*2.6)+0.15*(gVn(q*0.05)-0.5);
  c=mix(c,mix(fc,diffuseColor.rgb,edge),vMisc.z);
 }
 // aMisc.w は通常 1、砂利の路肩で 2、舗装された店先で 0。3 成分の旧地形には WebGL が 1 を補う。
 float apron=clamp(1.-vMisc.w,0.,1.), shoulder=max(0.,vMisc.w-1.);
  #ifdef GPHOTO
 if(uPhOn>.5&&vCamD<230.&&apron<.99){   /* 写真: 2 つの大きさ・向きで重ねて繰り返しを目立たなくする。赤い礫の土と乾いた土を数十 m のむらで混ぜる */
  vec2 r1=q/3.1, r2=mat2(0.8,-0.6,0.6,0.8)*q/7.7+vec2(0.37,0.11);
  vec3 a=pow(texture2D(uPhA,r1).rgb,vec3(2.2))*0.6+pow(texture2D(uPhA,r2).rgb,vec3(2.2))*0.4;
  vec3 b=pow(texture2D(uPhB,r1*1.07+0.5).rgb,vec3(2.2))*0.6+pow(texture2D(uPhB,r2+0.3).rgb,vec3(2.2))*0.4;
  float wb=smoothstep(0.35,0.65,gFbm(q*0.021+vec2(5.,9.)));
  vec3 rr=mix(a/vec3(0.1302,0.0451,0.0235),b/vec3(0.3077,0.1765,0.0754),wb);
  rr=mix(vec3(dot(rr,vec3(0.3,0.59,0.11))),rr,0.5);
  c*=mix(clamp(rr,.25,2.6),vec3(1.),smoothstep(95.,230.,vCamD));
  /* 凹凸: 写真の法線で日の当たり方を変える (平らな地面との比)。石の上は明るく、くぼみ・石の陰は暗い。遠くは平均で 1 に近づく */
  if(vCamD<160.&&uPhSun.y>0.){
  vec3 nt=normalize(mix(texture2D(uPhAN,r1).xyz*2.0-1.0,texture2D(uPhBN,r1*1.07+0.5).xyz*2.0-1.0,wb)*vec3(1.6,1.6,1.0));
  vec3 L=normalize(uPhSun), nw=normalize(vec3(nt.x,nt.z,nt.y));   // 写真の u = 世界の x, v = 世界の z
  float sh2=clamp(max(dot(nw,L),0.0)/max(L.y,0.25),0.45,1.7);
  c*=mix(1.0,sh2,0.75*smoothstep(0.0,0.12,L.y)*(1.0-smoothstep(40.0,160.0,vCamD))); }
 } else
 #endif
 { float det=texture2D(uDetail,q*0.25).r; c*=0.78+0.44*det; }
 /* 広い色のムラ: 赤〜橙〜くすんだ茶 (数百 m の大きさ) */
 { float m=gFbm(q*0.0032+vec2(41.,17.)); c*=mix(vec3(1.07,0.97,0.9),vec3(0.9,0.93,0.98),smoothstep(0.3,0.7,m)); }
 #ifdef GPHOTO
 if(vCamD<80.&&apron<.99){
  float nearK=1.-smoothstep(20.,80.,vCamD);
  vec4 stone=texture2D(uGravel,q*.36);
  vec4 fines=texture2D(uGravel,mat2(.8,-.6,.6,.8)*q*.83);
  float wash=smoothstep(.21,.57,n3+.28*(n2-.5));
  float pebbles=clamp(.12+vMisc.y*.72+shoulder*(.53+.52*wash),0.,1.);
  // 路肩には粒の細かい砂利と大きな石が混ざる。石の表面は日差しの向きで明暗が変わる。
  float sun=dot(stone.gb-.502,uPhSun.xz);
  vec3 gravel=mix(c*.72,vec3(.45,.30,.18),stone.r);
  gravel*=.83+sun*1.28+fines.r*.69;
  // 粒の陰と、車道側の踏み固められた細かい砕石。道路側と同じ座標の砂利を使う。
  if(shoulder>0.&&vCamD<32.){
   vec4 chip=texture2D(uGravel,q*.78);
   float ridges=dot(chip.gb-.502,uPhSun.xz);
   float packed=smoothstep(.32,.96,shoulder)*(1.-smoothstep(12.,32.,vCamD));
   vec3 dust=mix(c*.67,vec3(.36,.205,.109),chip.r);
   dust*=.87+1.23*ridges+.42*fines.r;
   gravel=mix(gravel,dust,packed*.77);
  }
  c=mix(c,gravel,nearK*pebbles);
  // 表土を削った筋と、縁に残った明るい砂。草地では弱める。
  float rill=abs(n2+.13*(n3-.5)+.06*(fines.r-.2)-.45);
  float cut=(1.-smoothstep(.0,.033,rill))-.43*(1.-smoothstep(.035,.061,rill));
  float clay=smoothstep(.44,.62,n1)*(1.-shoulder);
  float crack=texture2D(uGravel,q*.092+vec2(n3,n4)*.014).a;
  c*=1.-nearK*(1.-vm)*(.38*crack*clay+.40*cut+.06*shoulder);
 }
 #endif
 if(apron>0.){
  // 店先の舗装と駐車枠。車道・歩道・分岐の面は塗らない。
  vec3 lot=vec3(.145,.137,.123)*(.74+.21*n3+.19*n4+.19*n2);
  #ifdef GPHOTO
  if(vCamD<80.){
   // 古い舗装の細かい粒、継ぎ目、車の下に残る油染み。
   float chips=texture2D(uGravel,q*.8).r;
   float seams=abs(fract(vLot.y/7.5+.003*n4)-.5);
   float drip=1.-smoothstep(.06,.28,length(vec2(fract((vLot.y+.46*vLot.x)/3.15)-.5,(vLot.x-4.)*.28)));
   float wear=.87+.57*chips-.28*(1.-smoothstep(.001,.005,seams))-.36*drip*smoothstep(.36,.7,n3);
   lot*=mix(wear,1.,smoothstep(20.,80.,vCamD));
  }
  #endif
  float bay=abs(fract((vLot.y+vLot.x*.46)/3.15)-.5);
  float stripe=(1.-smoothstep(.006,.025,bay))*step(1.,vLot.x)*step(vLot.x,6.);
  lot+=stripe*.26*smoothstep(.12,.5,n2)*(1.-smoothstep(20.,78.,vCamD));
  c=mix(c,lot,apron);
 }
 c=mix(vec3(dot(c,vec3(0.3,0.59,0.11))),c,0.80);   /* 赤土の鮮やかさを少し抑える (乾いた土は彩度が低い) */
 if(uGWet>.001){ float gn=gVn(vWPos.xz*0.035)*0.7+gVn(vWPos.xz*0.27)*0.3, gw=smoothstep(gn*0.6*uGDry,gn*0.6*uGDry+0.35,uGWet);   /* 乾きかけはまだら */
  c*=1.0-0.38*gw; c=mix(vec3(dot(c,vec3(0.3,0.59,0.11))),c,1.0+0.22*gw); }   /* 濡れた土: 暗く、色が濃く */
 diffuseColor.rgb=c;
}`).replace("* getShadowMask();","* getShadowMask() * atmShRel(vWPos-cameraPosition);");
};
return mat;
}
/* ---- 道路マテリアル (逃げ水=蜃気楼つき) ---- */
/* 路面の凹凸 (骨材の粒) の法線マップと、粗さのマップ (轍は磨かれて少しつるつる)。roadTex と同じ大きさ・同じ並びで繰り返す */
function roadDetail(kind){
 const F=typeof GFX!=="undefined"&&GFX.key()==="mid"? 1 : 2;   // 高: 512×1024
 const key=roadPixelKey(kind,F); if(TEX[key]) return TEX[key];
 const {W,H,ni}=preparedRoads.get(key)||roadPixels(kind,F);
 preparedRoads.delete(key);
 // RGB に法線、A に粗さを格納。Canvas の乗算済みアルファ変換を通さない。
 const normal=new THREE.DataTexture(new Uint8Array(ni.buffer),W,H,THREE.RGBAFormat);
 normal.flipY=true; normal.wrapS=normal.wrapT=THREE.RepeatWrapping;
 normal.generateMipmaps=true; normal.minFilter=THREE.LinearMipmapLinearFilter;
 normal.magFilter=THREE.LinearFilter; normal.anisotropy=8; normal.needsUpdate=true;
 return TEX[key]={normal,rough:null};  // 粗さは法線の A 成分。別の roughnessMap は使わない。
}
// 2×2 区画に異なる補修跡を焼き込む。R=亀裂、G=継ぎ当て、B=目地のシール材。
// 画質「標準」以上で市街地・郊外に1枚を共有。配置・天候の乱数は進めない。
function repairMask(){
 if(TEX.repairs) return TEX.repairs;
 const [cv,c]=_cv(512,512);
 let seed=723;
 const rnd=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
 c.fillStyle="#000"; c.fillRect(0,0,512,512);
 c.lineJoin=c.lineCap="round";
 for(let i=0;i<4;i++){
  c.save(); c.translate((i%2)*256,(i>>1)*256);
  c.beginPath(); c.rect(6,6,244,244); c.clip();
  const crack=(x,y,angle,n,width,branch)=>{
   let a=angle;
   c.beginPath(); c.moveTo(x,y);
   const forks=[];
   for(let j=0;j<n;j++){
    a+=.35*(angle-a)+(rnd()-.5)*1.53;
    x+=Math.sin(a)*(1+5*rnd()); y+=Math.cos(a)*(1+3*rnd());
    c.lineTo(x,y);
    if(branch&&rnd()<.135) forks.push([x,y,a+(rnd()<.5?-1:1)*(.7+rnd()),5+Math.floor(rnd()*14)]);
   }
   c.strokeStyle="#560034"; c.lineWidth=width*2.6; c.stroke();
   c.strokeStyle="#ff0000"; c.lineWidth=width; c.stroke();
   for(const f of forks) crack(...f,width*.57,false);
  };
  if(i===1||i===3){
   // 切り直した舗装。縁は骨材が欠け、シール材が少し外へにじむ。
   const x=i===1?46:136, y=i===1?59:85, w=i===1?98:65, h=i===1?114:54;
   c.beginPath();
   for(const [u,v,dx,dy] of [[x,y,w,0],[x+w,y,0,h],[x+w,y+h,-w,0],[x,y+h,0,-h]]){
    for(let j=0;j<28;j++) c.lineTo(u+dx*j/28+rnd()*3,v+dy*j/28+rnd()*1.8);
   }
   c.closePath(); c.fillStyle="#00ec00"; c.fill();
   c.strokeStyle="#2e00ca"; c.lineWidth=2.6; c.stroke();
   crack(x+w,y+h,.56,22,1.1,true);
  }else{
   crack(56+94*rnd(),21,i===0 ? .23:-.19,85,1.45,true);
   if(i===2) for(let j=0;j<4;j++) crack(40+rnd()*48,70+j*24,1.5,28,1.03,true);
  }
  c.restore();
 }
 return TEX.repairs=_tex(cv,false,4);
}
function makeRoadMaterial(kind){
// 画質「標準」以上は物理ベース (凹凸と粗さで光が散らばる)。「低」は軽い材質
const pbr=typeof GFX!=="undefined"&&GFX.pbr(), D=pbr? roadDetail(kind) : null;
const mat= pbr? new THREE.MeshStandardMaterial({map:roadTex(kind),vertexColors:true,normalMap:D.normal,normalScale:new THREE.Vector2(0.35,0.35),roughnessMap:D.rough,roughness:1,metalness:0,envMapIntensity:0.5})
 : new THREE.MeshLambertMaterial({map:roadTex(kind),vertexColors:true});
mat.userData.gfx=pbr?"pbr":"low";
const RPH=pbr&&PHOTO.use()? 1 : 0;   // 写真の路面 (骨材の粒・小さなひび)
mat.userData.uniforms={uMirage:{value:0},uSkyCol:{value:new THREE.Color(0.7,0.8,0.9)},uTime:{value:0},uWet:{value:0},uSunDir:{value:new THREE.Vector3(0,1,0)},uSunCol:{value:new THREE.Color(0,0,0)},
 uLook:Look.u,uAtm:{value:0},uSkyTop:{value:new THREE.Color(0.4,0.6,0.9)},uSkyHor:{value:new THREE.Color(0.7,0.8,0.9)},uCldCol:{value:new THREE.Color(0.7,0.7,0.72)},uDry:{value:0},uSoilH:{value:new THREE.Color(1.45,.92,.62)}};   // uAtm 以下: 物理の空のとき、濡れた路面に空・雲を映す (js/render/atmos.js)
if(pbr&&kind==="rural") mat.userData.uniforms.uChips={value:gravelTex()};
if(pbr) mat.userData.uniforms.uRepairs={value:repairMask()};
if(RPH){ const S=PHOTO.set(["asphalt"]); Object.assign(mat.userData.uniforms,{uPhOn:S.on,uPhR:{value:S.t[0]}}); }
const RURAL=kind==="rural"? 1 : 0, PBR=pbr? 1 : 0;   // 「低」(Lambert) は cameraPosition が来ないので、距離を使う粒と照り返しは入れない
mat.extensions={derivatives:true};   // 二重線の縁をぼかす (fwidth)
mat.customProgramCacheKey=()=>"road_"+kind+"_"+PBR+"_"+RPH;
mat.onBeforeCompile=(sh)=>{
 Object.assign(sh.uniforms,mat.userData.uniforms);
 sh.vertexShader="varying vec3 vWPos;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvWPos=(modelMatrix*vec4(transformed,1.0)).xyz;");
 sh.fragmentShader=(pbr&&RURAL?"#define ROAD_CHIPS\nuniform sampler2D uChips;\n":"")+(pbr?"uniform sampler2D uRepairs;\n":"")+(RPH? "#define RPHOTO\nuniform float uPhOn;\nuniform sampler2D uPhR;\n" : "")+"uniform float uLook;uniform float uMirage;uniform vec3 uSkyCol;uniform float uTime;uniform float uWet;uniform vec3 uSunDir;uniform vec3 uSunCol;uniform float uAtm;uniform vec3 uSkyTop;uniform vec3 uSkyHor;uniform vec3 uCldCol;uniform float uDry;uniform vec3 uSoilH;varying vec3 vWPos;\n"+GLSL_NOISE+sh.fragmentShader
  .replace("#include <map_fragment>",`#include <map_fragment>
float roadTar=0., roadPaint=0., roadWear=0., roadStone=0., roadCrack=0., roadJn=0.;
#ifdef USE_MAP
vec2 rUv=vUv;
{ // 路面の変化 (繰り返しの模様の上に、場所ごとに違うものを重ねる)。vUv.x = 車線の横の位置、vUv.y * 12 = 道に沿った距離 m
 // 交差点の面 (u = 4 + 舗装の端からの距離/20): 線も轍も無い。模様は世界の座標で決める (引き伸ばさない)。u = 6: 交差点の白線
 float jnEdge=9.; if(vUv.x>3.){ roadJn=1.; jnEdge=(vUv.x-4.)*20.; vec2 jq=vWPos.xz; rUv=vec2(.19+.12*abs(fract(jq.x*.42+jq.y*.13)*2.-1.),jq.y/12.);
  diffuseColor.rgb=diffuse*mapTexelToLinear(texture2D(map,rUv)).rgb; if(vUv.x>5.5) diffuseColor.rgb=vec3(.80,.79,.72); }
 float vv=vUv.y*12.0, uu=rUv.x;
 // u に 2 を足した区間 (町の中・見通しの悪い曲がり) は、中央の破線を消して白の二重線にする
 if(vUv.x>1.5&&roadJn<.5){ uu-=2.; float cd=abs(uu-.5);
  if(cd<.03){ diffuseColor.rgb=diffuse*mapTexelToLinear(texture2D(map,vUv+vec2(.045,0.))).rgb;
   float aw=max(fwidth(vUv.x),.0008), ln=clamp((.0058-abs(cd-.0135))/aw+.5,0.,1.)*min(1.,.0116/aw);
   diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.80,.79,.72),ln*.92); } }
 float roadDist=length(vWPos-cameraPosition);
 // 区画線の実画素を使う。破線の空白、ミップマップ、上下反転にも追従する。
 roadPaint=smoothstep(.30,.62,diffuseColor.g);
 float roadGrain=1.;
 #ifdef RPHOTO
 if(uPhOn>0.5&&roadDist<180.){ vec2 rq=vWPos.xz/2.7; float pl=dot(pow(texture2D(uPhR,rq).rgb,vec3(2.2)),vec3(0.3,0.59,0.11))*0.6+dot(pow(texture2D(uPhR,mat2(0.8,-0.6,0.6,0.8)*rq*0.41+0.2).rgb,vec3(2.2)),vec3(0.3,0.59,0.11))*0.4;
  // チップシールは近距離で粒を残し、白線では骨材の影響を弱くする。
  roadGrain=mix(1.,clamp(pl/.0576,.28,2.3),(1.-smoothstep(45.,180.,roadDist))*(${RURAL}==1?.42:.87));
  diffuseColor.rgb*=mix(roadGrain,1.,.62*roadPaint); }
 #endif
 // 舗装の打ち替えの区間: 数十〜数百 m ごとに色が少し違う
 float sec=floor(vv/95.0+gVn(vec2(vv*0.003,7.0))*1.6), hs=fract(sin(sec*91.7+3.1)*4375.85);
 diffuseColor.rgb*=0.9+0.2*hs;
 if(roadJn>.5){ vv=dot(vWPos.xz,vec2(.8,.6)); if(jnEdge<.9) uu=max(0.,jnEdge)/9.; }
 // 区画ごとに柄と向きを選び、轍のひびと打ち替えを近距離だけ強調する。
 #ifdef USE_NORMALMAP
 if(roadDist<70.){
  vec2 lane=vec2(uu*2.,vv/8.);
  vec2 cell=mod(floor(lane),991.);
  float key=gHash(cell+vec2(15.,37.));
  vec2 st=fract(lane);
  float edge=min(min(st.x,1.-st.x),min(st.y,1.-st.y));
  vec2 tile=floor(2.*fract(key*vec2(19.,63.)));
  vec2 flip=step(vec2(.5),fract(key*vec2(41.,103.)));
  // 同じ補修跡が続いても、大きさと車線内の位置をずらす。
  vec2 local=(st-.5)*(.82+.37*fract(key*47.))+.5+(fract(key*vec2(31.,87.))-.5)*.18;
  vec3 mask=texture2D(uRepairs,.5*(tile+clamp(mix(local,1.-local,flip),.01,.99))).rgb;
  float intensity=(${RURAL}==1?.55:1.)*smoothstep(.05,.105,edge)*(1.-smoothstep(26.,70.,roadDist));
  mask*=(1.-roadJn)*intensity*smoothstep(${RURAL}==1?.86:.34,${RURAL}==1?.97:.69,key)*(1.-smoothstep(.22,.48,diffuseColor.g));
  // 切削面は新しい骨材の色を残し、縁のシールだけを濃くする。
  diffuseColor.rgb*=1.-dot(mask,vec3(.69,.26+.19*fract(key*9.),.63));
  roadTar=mask.b+.55*mask.g;
  roadCrack=mask.r;
  // ひびの周りに露出した骨材と、目地を塞いだタールのわずかな盛り上がり。
  diffuseColor.rgb+=vec3(.035,.03,.022)*mask.r*(1.-mask.r);
 }
 #else
 // 補修の跡: 片側の車線の中の四角い継ぎ当て (色が濃い)。車線の線にはかからない
 float pc=floor(vv/27.0), ph=fract(sin(pc*12.989+1.7)*43758.5);
 if(ph<0.24){ float pv=fract(vv/27.0), side=step(0.5,fract(ph*17.3)), w=0.08+fract(ph*91.1)*0.16, u0=side*0.5+0.06+fract(ph*37.7)*(0.36-w), l=0.1+fract(ph*53.3)*0.45;
  float inP=step(u0,uu)*step(uu,u0+w)*step(0.25,pv)*step(pv,0.25+l), e=0.004;
  float edge=inP*(1.0-step(u0+e,uu)*step(uu,u0+w-e)*step(0.25+e*3.0,pv)*step(pv,0.25+l-e*3.0));
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.66,0.66,0.68),inP*0.9); diffuseColor.rgb*=1.0-edge*0.35; }
 #endif
 // タイヤの通り道: ゴムの黒い筋 (道に沿って長く伸びる)
 float wp=max(max(1.0-smoothstep(0.012,0.048,abs(uu-0.14)),1.0-smoothstep(0.012,0.048,abs(uu-0.36))),max(1.0-smoothstep(0.012,0.048,abs(uu-0.64)),1.0-smoothstep(0.012,0.048,abs(uu-0.86))));
 wp*=1.-roadJn; float st=roadJn>.5? gVn(vWPos.xz*.9)*.6+gVn(vWPos.xz*2.7)*.4 : gVn(vec2(uu*70.0,vv*0.12))*0.7+gVn(vec2(uu*150.0,vv*0.5))*0.3;
 diffuseColor.rgb*=1.0-(${RURAL}==1?.06:.12)*wp*smoothstep(0.35,0.8,st);
 // 車線の真ん中の油の染み
 float lc=max(1.0-smoothstep(0.02,0.07,abs(uu-0.25)),1.0-smoothstep(0.02,0.07,abs(uu-0.75)));
 diffuseColor.rgb*=1.0-0.07*lc*(1.-roadJn)*smoothstep(0.55,0.85,gVn(vec2(uu*20.0,vv*0.3)));
 const vec3 SEAL=vec3(0.022,0.021,0.02);
 // 丸い穴埋めの補修 (縁がでこぼこ)
 float pc2=floor(vv/18.0), ph2=fract(sin(pc2*17.17+0.3)*24634.6);
 if(roadJn<.5&&ph2<(${RURAL}==1?0.07:0.4)){ vec2 dd=vec2((uu-(0.08+0.84*fract(ph2*71.3)))*9.0, vv-(pc2*18.0+2.0+14.0*fract(ph2*13.7))); float rr=0.3+0.45*fract(ph2*5.1);
  float m=1.0-smoothstep(rr-0.04,rr+0.02,length(dd*vec2(1.0,0.75))+(gVn(vec2(uu*70.0,vv*7.0))-0.5)*rr*0.5);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(0.55,0.55,0.58),m); }
 // ひびを埋めた黒い線: 中央付近の縦の継ぎ目 (うねる) と、所々の横のひび
 float cs=floor(vv/40.0), ch=fract(sin(cs*45.3+2.1)*2375.85), cf=fract(vv/40.0);
 if(roadJn<.5&&ch<(${RURAL}==1?0.12:0.55)){ float lu=0.47+0.06*fract(ch*13.1)+.030*(gVn(vec2(vv*.33,ch*91.))-.5)+.010*(gVn(vec2(vv*2.1,ch*37.))-.5);
  float m=(1.0-smoothstep(0.0018,0.0036,abs(uu-lu)))*step(0.1,cf)*step(cf,0.15+0.8*fract(ch*7.7));
  diffuseColor.rgb=mix(diffuseColor.rgb,SEAL,m*0.85); }
 float ts=floor(vv/9.0), th=fract(sin(ts*78.2+5.5)*4375.8);
 if(roadJn<.5&&th<(${RURAL}==1?0.05:0.25)){ float y=ts*9.0+1.5+6.0*fract(th*9.3)+.42*(gVn(vec2(uu*6.,th*917.))-.5)+.15*(gVn(vec2(uu*29.,th*613.))-.5)+.05*(gVn(vec2(uu*120.,th*311.))-.5),   // 波ではなく、不規則に折れる割れ
    u0=fract(th*31.7)*0.6, u1=u0+0.12+0.35*fract(th*57.1);
  float m=(1.0-smoothstep(.012,.034,abs(vv-y)-.016*(gVn(vec2(uu*210.,th*77.))-.35)))*(.45+.55*gVn(vec2(uu*46.,th*199.)))*smoothstep(u0,u0+0.01,uu)*(1.0-smoothstep(u1-0.01,u1,uu));
  diffuseColor.rgb=mix(diffuseColor.rgb,SEAL,m*0.8); }
 // 白線のかすれ: 線の所だけ、細かい斑と長い区間のむらで下のアスファルトが出る
 if(roadPaint>0.){
  float wr=gVn(vec2(uu*500.,vv*9.))*.55+gVn(vec2(uu*90.,vv*1.1))*.45;
  float wear=smoothstep(.38,.73,wr+.13*(1.-roadGrain))*(.34+.66*gVn(vec2(vv*.015,uu*3.+2.)));
  vec3 asphalt=${RURAL}==1?vec3(.132,.122,.108):vec3(.044,.045,.049);
  roadPaint*=1.-wear;
  diffuseColor.rgb=mix(diffuseColor.rgb,asphalt*roadGrain,wear*smoothstep(.24,.54,diffuseColor.g));
 }
 // 轍: 車輪の通り道はわずかに沈んで暗く、その間の盛り上がりは少し明るい
 float rut=max(max(1.0-smoothstep(0.02,0.06,abs(uu-0.14)),1.0-smoothstep(0.02,0.06,abs(uu-0.36))),max(1.0-smoothstep(0.02,0.06,abs(uu-0.64)),1.0-smoothstep(0.02,0.06,abs(uu-0.86))));
 // 左右に長く続く一様な縞を避け、すり減りと骨材のばらつきを同じ場所で変える。
 float polish=0.3+0.7*st;
 #ifdef USE_NORMALMAP
 if(roadDist<65.){
  // 轍の中で左右に蛇行する磨耗。光沢と骨材の露出を同じ位置で変える。
  float drift=gVn(vec2(floor(uu*2.)+4.,vv*.063))-.5;
  float dx=abs(abs(fract(uu*2.)-.5+drift*.045)-.22);
  float worn=1.-smoothstep(.012,.076,dx);
  roadWear=(1.-roadJn)*worn*polish*(1.-roadPaint)*(1.-smoothstep(22.,65.,roadDist));
  diffuseColor.rgb*=1.-roadWear*(${RURAL}==1?.18:1.)*(.32-.12*clamp(roadGrain,.45,1.55));
 }
 #endif
 rut*=1.-roadJn; diffuseColor.rgb*=1.0+0.025*(1.0-rut)-0.04*rut*polish;
 // 舗装の色は中央と縁で少し違う。細かい凹凸は後段の法線と同じ粒を使う。
 diffuseColor.rgb*=mix(vec3(.96,.96,.965),vec3(1.06,1.04,1.),smoothstep(.28,.49,abs(uu-.5))*(1.-roadJn));
 // 舗装の端の崩れ (郊外): 端がでこぼこに欠けて路肩の砂利・赤土が入り込む
 if(${RURAL}==1&&min(uu,1.-uu)<.10){ float ed=min(uu,1.0-uu), rag=0.004+0.012*gVn(vec2(vv*0.9,uu>0.5?3.0:9.0))+0.004*gVn(vec2(vv*6.0,uu>0.5?1.0:5.0));
  float gm=1.0-smoothstep(rag,rag+0.003,ed);
  vec3 grav=mix(vec3(.30,.159,.076),vec3(.27,.175,.12),uLook)*(.65+.7*gVn(vWPos.xz*25.0));
  diffuseColor.rgb=mix(diffuseColor.rgb,grav,gm);
  diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(1.1,0.92,0.8),(1.0-smoothstep(rag,rag+0.035,ed))*(1.0-gm)*0.6);
  float em=ed*9.0, sd2=uu>0.5? 1.0 : 0.0;   // em: 端からの距離 [m] (道幅 約 9 m として)
  // 大きな欠け: 所々で端が 10〜40 cm 削れて砂利が入り、縁が黒ずむ
  float bc=mod(floor(vv/7.0+sd2*0.5),1009.0), bh=gHash(vec2(bc,sd2*7.0+3.0));
  if(bh<0.4){ float x=(fract(vv/7.0+sd2*0.5)-0.15)/(0.3+0.5*fract(bh*31.7));
   if(x>0.0&&x<1.0){ float dp=(0.15+0.4*fract(bh*17.3))*sin(3.1416*x)*(0.75+0.5*gVn(vec2(vv*3.0,sd2*5.0+uu*40.0)));
    float bm=1.0-smoothstep(dp,dp+0.03,em); diffuseColor.rgb=mix(diffuseColor.rgb,grav,bm);
    diffuseColor.rgb*=1.0-0.3*(1.0-bm)*(1.0-smoothstep(dp+0.02,dp+0.12,em)); } }
  // 端に沿ったひび (舗装の縁が沈んで割れた筋。途切れ途切れ)
  float cl=0.32+0.14*gVn(vec2(vv*0.07,sd2*3.0)), cm=(1.0-smoothstep(0.004,0.016,abs(em-cl)))*step(0.45,gVn(vec2(vv*0.045,sd2*11.0)));
  diffuseColor.rgb=mix(diffuseColor.rgb,SEAL*3.0,cm*0.85);
  // 吹き寄せた赤土の粉: 端から 0.3〜0.8 m がまだらに赤い
  float dw=(1.0-smoothstep(0.05,0.35+0.45*gVn(vec2(vv*0.15,sd2*2.0)),em))*smoothstep(0.35,0.75,gVn(vWPos.xz*2.2));
  diffuseColor.rgb=mix(diffuseColor.rgb,mix(vec3(0.30,0.15,0.08),vec3(.27,.17,.115),uLook),dw*0.45*(1.-.75*roadPaint));
  #ifdef ROAD_CHIPS
  if(roadDist<32.){
   // 侵食された舗装の端まで路肩と同じ砕石を延ばし、散らばった粒だけを白線側に残す。
   vec4 chip=texture2D(uChips,vWPos.xz*.78);
   float drift=smoothstep(.42,.78,gVn(vec2(vv*.23,sd2*7.)));
   float pile=1.-smoothstep(.01,.19+.33*dw+.21*drift,em+.18*(.5-chip.r));
   float loose=smoothstep(.24,.78,chip.r);
   roadStone=max(gm,pile*loose)*(1.-smoothstep(12.,32.,roadDist));
   float lit=dot(chip.gb-.502,uSunDir.xz);
   vec3 stone=mix(vec3(.139,.078,.046),vec3(.365,.22,.141),chip.r);
   diffuseColor.rgb=mix(diffuseColor.rgb,stone*(.87+1.23*lit+.17*st),roadStone);
   roadPaint*=1.-roadStone;
  }
  #endif
 }
 if(${RURAL}==1&&min(uu,1.-uu)<.10){ float ed=min(uu,1.-uu), l=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)), sat=clamp((diffuseColor.r/max(diffuseColor.b,1e-3)-1.5)/1.1,0.,1.);   // 縁にかかる土は、その土地の土の色に (どこでも同じ赤にしない)
  diffuseColor.rgb=mix(diffuseColor.rgb,uSoilH*l*.78,sat*.9*(1.-smoothstep(.075,.10,ed))); }
 // 写実: 赤い砕石の混じった灰〜赤紫の舗装。数 km ごとに色が違い、白線は白い (js/render/look.js)
 if(${RURAL}==1&&uLook>.5){ float rd=smoothstep(.3,.7,gVn(vec2(vv*.0011,3.7)));
  diffuseColor.rgb*=mix(mix(vec3(1.0,.975,.99),vec3(1.065,.955,.94),rd),vec3(1.08,1.09,1.13),roadPaint);
  if(${PBR}==0) diffuseColor.rgb*=vec3(.92,.82,.74); }   // 画質「低」は空の光で青く見えるので、その分を戻す
 // ブレーキの跡: 所々に 2 本の黒い筋 (8〜33 m。急に止まった車の跡)
 { float kc=mod(floor(vv/160.0),997.0), kh=gHash(vec2(kc,11.0));
  if(roadJn<.5&&kh<(${RURAL}==1?0.12:0.3)){ float k0=floor(vv/160.0)*160.0+20.0+80.0*fract(kh*7.7), kl=8.0+25.0*fract(kh*13.1), t=(vv-k0)/kl;
   if(t>0.0&&t<1.0){ float uc=step(0.5,fract(kh*23.3))*0.5+0.25+(fract(kh*41.0)-0.5)*0.08+t*(fract(kh*5.3)-0.5)*0.04, hw=0.82/9.0;
    float m=max(1.0-smoothstep(0.005,0.015,abs(uu-uc+hw)),1.0-smoothstep(0.005,0.015,abs(uu-uc-hw)));
    m*=smoothstep(0.0,0.12,t)*(1.0-smoothstep(0.6,1.0,t))*(0.55+0.45*gVn(vec2(vv*2.0,uu*90.0)));
    diffuseColor.rgb*=1.0-0.42*m; } } }
}
#endif`)
  .replace("#include <normal_fragment_maps>",THREE.ShaderChunk.normal_fragment_maps.replaceAll("texture2D( normalMap, vUv )","roadSample"))
  .replace("#include <normalmap_pars_fragment>",THREE.ShaderChunk.normalmap_pars_fragment.replace("dFdx( vUv.st )","dFdx( vUv.x>3.6? vWPos.xz*.1 : vUv.st )").replace("dFdy( vUv.st )","dFdy( vUv.x>3.6? vWPos.xz*.1 : vUv.st )"))   // 交差点・脇道の面は絵の座標が一定なので、凹凸の向きは世界の座標から (一定のままだと縦じまが出る)
  .replace("#include <color_fragment>",`#include <color_fragment>
#ifdef USE_COLOR
 diffuseColor.rgb*=mix(vec3(1.),1./max(vColor.rgb,vec3(.6)),roadPaint*step(.55,vColor.b));   // 白線には舗装の色みを掛けない
#endif`)
  .replace("#include <roughnessmap_fragment>",`#include <roughnessmap_fragment>
#ifdef USE_NORMALMAP
 vec4 roadSample=texture2D(normalMap,rUv);
 roughnessFactor*=roadSample.a;
 // 骨材の頂点、へこんだ隙間、磨かれた轍で光の返りを変える。縮小時は自然に平均化される。
 float grit=length(roadSample.xy-.5);
 float closeUp=1.-smoothstep(5.,32.,length(vWPos-cameraPosition));
 diffuseColor.rgb*=1.+closeUp*(.064-.56*grit);
 roadSample.xy=mix(vec2(.5),roadSample.xy,.54+.46*closeUp);
 // 乾いた轍で光沢が強い帯がどこまでも伸びるのを抑える。雨では元の磨耗の差を残す。
 roughnessFactor=mix(roughnessFactor,${RURAL}==1?0.87:0.79,0.63*(1.0-uWet));
 roughnessFactor=mix(roughnessFactor,.54,.67*roadWear);
 roadSample.xy=mix(roadSample.xy,vec2(.5),.55*roadWear);
 roughnessFactor=mix(roughnessFactor,.94,roadStone);
 // アスファルトより滑らかな補修材。雨による変化はこの上に適用。
 roughnessFactor=mix(roughnessFactor,.46,roadTar);
 roughnessFactor=mix(roughnessFactor,.97,roadCrack);
 float relief=.038*roadTar-.09*roadCrack;
 roadSample.xy+=clamp(vec2(dFdx(relief),dFdy(relief)),vec2(-.04),vec2(.04))*closeUp;
 // 残った塗膜の反射と摩耗して露出した骨材を分ける。
 roughnessFactor=mix(roughnessFactor,.63,roadPaint);
 roadSample.xy=mix(roadSample.xy,vec2(.5),.48*roadTar+.32*roadPaint);
 // 近くの濡れた骨材は反射が鋭くなる。遠景でハイライトが点滅しないよう滑らかに戻す
 roughnessFactor=mix(roughnessFactor,max(0.32,roughnessFactor*0.64),
  uWet*(1.0-smoothstep(20.0,85.0,length(vWPos-cameraPosition))));
#endif`)
  .replace("#include <fog_fragment>",`{ // 照り返し: 太陽の方を向いて見ると路面が白っぽく光る (逆光・浅い角度で強い)。粗い路面なので広くぼやける
 vec3 roadN=vec3(0.0,1.0,0.0);
 #if ${PBR}==1
 roadN=inverseTransformDirection(geometryNormal,viewMatrix);
 #endif
 vec3 V=normalize(cameraPosition-vWPos), Rf=reflect(-V,roadN);
 float sp=pow(max(dot(Rf,uSunDir),0.0),10.0), fr=pow(1.0-clamp(dot(V,roadN),0.0,1.0),5.0);   // 広がり・強さは控えめ (5 乗・0.55 では朝夕に道全体が白く飛んだ)
 if(${PBR}==1) gl_FragColor.rgb+=uSunCol*sp*(0.03+0.28*fr)*(1.0-0.6*uWet);
}
#include <fog_fragment>
{
 float d=max(0.01,length(vWPos.xz-cameraPosition.xz));
 float hgt=max(cameraPosition.y-vWPos.y,0.5);
 float graz=1.0-smoothstep(0.005,0.03,hgt/d);
 float patchy=smoothstep(0.35,0.75,gVn(vWPos.xz*0.012+vec2(0.,uTime*0.05)));
 float m=graz*smoothstep(90.,260.,d)*(1.0-smoothstep(900.,1400.,d))*patchy*uMirage;
 float sh=.5+.5*sin(vWPos.x*.21+vWPos.z*.17+uTime*3.1);
 if(m>.001){
  // 遠方の薄い空の像。高さ方向の揺らぎを路面の座標で固定し、手前や車体には広げない。
  float column=gVn(vWPos.xz*.14+vec2(.4,-.62)*uTime);
  sh=.5+.5*sin(520.*hgt/d+11.*column+uTime*4.);
  m*=smoothstep(.13,.59,column+.18*sh);
 }
 gl_FragColor.rgb=mix(gl_FragColor.rgb,uSkyCol,clamp(m*(0.6+0.3*sh),0.0,0.85));
 if(uWet>0.001){   // 濡れた路面: 暗くなり、浅い角度で空が映る。水たまりはまだら
  // 乾きかけはまだら: 場所ごとに乾く順が違い、雨が止んだ後は車輪の通り道 (轍の外の盛り上がりより先) から乾く
  float rw=0.0;
  #ifdef USE_MAP
  float rx=vUv.x-(vUv.x>1.5?2.:0.); rw=(1.-roadJn)*max(max(1.0-smoothstep(0.02,0.07,abs(rx-0.14)),1.0-smoothstep(0.02,0.07,abs(rx-0.36))),max(1.0-smoothstep(0.02,0.07,abs(rx-0.64)),1.0-smoothstep(0.02,0.07,abs(rx-0.86))));
  #endif
  float dn=gVn(vWPos.xz*0.05)*0.7+gVn(vWPos.xz*0.31)*0.3+0.3*rw*uDry;
  float wl=smoothstep(dn*0.6,dn*0.6+0.35,uWet);
  // 浅い轍と補修のくぼみは雨上がりも水を残す。水膜が薄くなると石と塗膜が先に出る。
  float basin=gVn(vWPos.xz*.09)+.19*rw+.14*roadCrack-.12*roadPaint-.24*roadStone;
  float pool=smoothstep(.68,.88,basin)*smoothstep(.025,.32,uWet);
  wl=max(wl,pool*.86);
  float pud=max(pool,smoothstep(.53,.78,basin)*smoothstep(.2,.9,wl));
  float fres=pow(1.0-clamp(hgt/d*6.0,0.0,1.0),3.0), near=1.0-smoothstep(160.0,700.0,d);
  vec3 base=gl_FragColor.rgb*(1.0-0.38*wl-0.15*pud);
  float k=clamp((0.12+0.6*fres)*wl*(0.55+0.45*pud)+pud*0.25,0.0,0.75)*near;
  float rip=1.-(1.-uDry)*.15+(1.-uDry)*.15*sin(vWPos.x*3.1+uTime*9.0)*sin(vWPos.z*2.7-uTime*7.0);
  vec3 skyR=uSkyCol*0.8;
  #if ${PBR}==1
  if(uAtm>0.5){   // 映る空: 反射の向きの空の色と雲 (雲の層と同じ形)。太陽は路面に縦に伸びるぎらつき
   vec3 Vw=normalize(cameraPosition-vWPos), Rr=reflect(-Vw,inverseTransformDirection(geometryNormal,viewMatrix)); float ry=max(Rr.y,0.0);
   skyR=mix(uSkyHor,uSkyTop,pow(ry,0.5));
   if(atmA.x>0.01){ vec2 cp=Rr.xz/(ry+0.03)*2.7+atmB.xy; float cc=max(atmCloud(cp,3,atmA.x*0.97),smoothstep(0.55,0.9,atmA.x)); skyR=mix(skyR,uCldCol,cc*smoothstep(0.004,0.08,ry)); }
   skyR*=0.8;
   vec3 sd=normalize(uSunDir); vec2 rh=normalize(Rr.xz+1e-5), shh=normalize(sd.xz+1e-5);
   float dh=1.0-dot(rh,shh), dv=Rr.y-sd.y;
   float gl=exp(-dh/0.0025-dv*dv/0.02)*step(0.0,sd.y)*(0.4+0.6*pud)*wl*atmShadow;   // 横に狭く縦に長い
   skyR+=uSunCol*gl*1.6;   // 下の合成で消えないよう反射側へ加える
  }
  #endif
  gl_FragColor.rgb=mix(base,skyR*rip,k);
 }
}`);
};
return mat;
}
/* ---- 岩 (写真の岩肌を 3 方向から投影: 角ばった岩 = 割れ目の多い岩肌 / 丸い岩 = 花崗岩) ----
 色は頂点色 (日焼け・黒い筋・場所の色) のまま、写真の明暗と細かな凹凸 (法線) を重ねる。画質「低」は従来の材質 */
function makeRockMaterial(kind){
 if(!PHOTO.use()) return new THREE.MeshLambertMaterial({vertexColors:true});
 const gran=kind==="boulder", mnd=kind==="mound", S=PHOTO.set(mnd? ["ground-laterite","ground-laterite-n"] : gran? ["rock-gran","rock-gran-n"] : ["rock-frac","rock-frac-n"]);
 const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:gran?0.9:mnd?0.97:0.92,metalness:0,envMapIntensity:mnd?0.55:0.3});   // 空の青い映り込みを弱く (赤い岩が紫に見えない)
 mat.userData.uniforms={uROn:S.on,uRA:{value:S.t[0]},uRN:{value:S.t[1]},uRPv:{get value(){ return typeof PV!=="undefined"&&PV.on()? 1 : 0; }}};
 const SC=mnd? "1.1" : gran? "1.3" : "1.7", AVG=mnd? "vec3(0.1302,0.0451,0.0235)" : gran? "vec3(0.4138,0.2917,0.1677)" : "vec3(0.1428,0.0959,0.0511)", NK=mnd? "0.9" : gran? "0.75" : "0.95";   // mound: アリ塚 (赤土を固めた肌)
 mat.customProgramCacheKey=()=>"rock_"+kind;   // 種類ごとに別の計算 (同じ鍵だと、先に作った岩の色の補正が花崗岩やアリ塚にも使われる)
 mat.onBeforeCompile=(sh)=>{ Object.assign(sh.uniforms,mat.userData.uniforms);
  sh.vertexShader="varying vec3 vRW;\nvarying vec3 vRN;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvRW=(modelMatrix*vec4(transformed,1.0)).xyz; vRN=normalize(mat3(modelMatrix)*objectNormal);");
  sh.fragmentShader="uniform float uRPv;\nuniform float uROn;\nuniform sampler2D uRA;\nuniform sampler2D uRN;\nvarying vec3 vRW;\nvarying vec3 vRN;\n"+(gran?GLSL_NOISE:"")+sh.fragmentShader
   .replace("#include <color_fragment>",`#include <color_fragment>
if(uROn>0.5){ vec3 nW=normalize(vRN), w=pow(abs(nW),vec3(4.0)); w/=w.x+w.y+w.z; vec3 p=vRW/${SC};
 vec3 a=pow(texture2D(uRA,p.zy).rgb,vec3(2.2))*w.x+pow(texture2D(uRA,p.xz).rgb,vec3(2.2))*w.y+pow(texture2D(uRA,p.xy).rgb,vec3(2.2))*w.z;
 vec3 r=a/${AVG}; r=mix(vec3(dot(r,vec3(0.3,0.59,0.11))),r,${gran?"0.3":mnd?"0.25":"0.12"});
 ${mnd?`if(uRPv>.5){ float l0=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722)); diffuseColor.rgb=mix(vec3(l0)*vec3(1.18,1.,.80),diffuseColor.rgb,.50)*.88; }   /* アリ塚: 乾いた赤茶の土 */`:""}
 ${gran?`if(uRPv>.5){   /* 画質「PV」: 花崗岩。鮮やかすぎる赤を抑え、日に焼けた暗い皮・皮がはがれた明るい肌・雨が流れた黒い筋を大きく重ねる。小さな黒い点は弱く */
  vec3 L3=vec3(.2126,.7152,.0722); float l0=dot(diffuseColor.rgb,L3); vec3 b0=mix(vec3(l0),diffuseColor.rgb,.80);
  vec2 q=vec2(vRW.x+vRW.z*.55,vRW.y*.8+vRW.z*.35); float n1=gFbm(q*.42), n2=gFbm(q.yx*1.7+9.), st=gFbm(vec2((vRW.x-vRW.z*.8)*2.1,vRW.y*.16+3.));
  float skin=smoothstep(.36,.60,n1*.7+n2*.3), steep=1.-abs(nW.y);
  b0*=mix(vec3(.66,.62,.60),vec3(1.10,1.11,1.10),skin); b0=mix(b0,vec3(dot(b0,L3))*vec3(1.42,1.22,1.02),.5*smoothstep(.56,.70,n2));
  b0*=1.-.55*smoothstep(.52,.68,st)*smoothstep(.25,.7,steep);
  b0*=.80+.20*smoothstep(-.35,.25,nW.y);
  diffuseColor.rgb=b0; r=mix(vec3(1.),clamp(r,.45,1.9),.72); }`:""}
 diffuseColor.rgb*=clamp(r,0.15,2.6); }`)
   .replace("#include <normal_fragment_maps>",`#include <normal_fragment_maps>
if(uROn>0.5){ vec3 nW=normalize(vRN), w=pow(abs(nW),vec3(4.0)); w/=w.x+w.y+w.z; vec3 p=vRW/${SC};
 vec3 tx=texture2D(uRN,p.zy).xyz*2.0-1.0, ty=texture2D(uRN,p.xz).xyz*2.0-1.0, tz=texture2D(uRN,p.xy).xyz*2.0-1.0;
 tx=vec3(tx.xy+nW.zy,abs(tx.z)*nW.x); ty=vec3(ty.xy+nW.xz,abs(ty.z)*nW.y); tz=vec3(tz.xy+nW.xy,abs(tz.z)*nW.z);   /* 3 方向の法線を混ぜる (whiteout) */
 vec3 nn=normalize(mix(nW,normalize(tx.zyx*w.x+ty.xzy*w.y+tz.xyz*w.z),${NK}));
 normal=normalize((viewMatrix*vec4(nn,0.0)).xyz); }`); };
 return mat;
}
/* ---- 接地の陰 (根元のまわりの地面を丸くぼかして暗く: 岩・木・塚の足元)。遠くは消す ---- */
function aoBlobTex(){
 if(TEX.aoblob) return TEX.aoblob;
 const N=128,[cv,c]=_cv(N,N), g=c.createRadialGradient(N/2,N/2,0,N/2,N/2,N/2);
 g.addColorStop(0,"rgba(0,0,0,0.75)"); g.addColorStop(0.35,"rgba(0,0,0,0.5)"); g.addColorStop(0.7,"rgba(0,0,0,0.16)"); g.addColorStop(1,"rgba(0,0,0,0)");
 c.fillStyle=g; c.fillRect(0,0,N,N); return TEX.aoblob=_tex(cv,false,1);
}
function makeAoBlobMaterial(){
 const m=new THREE.MeshBasicMaterial({map:aoBlobTex(),color:0x1a0c06,transparent:true,depthWrite:false,fog:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-4});
 m.onBeforeCompile=(sh)=>{ sh.vertexShader="varying float vBD;\n"+sh.vertexShader.replace("#include <project_vertex>","#include <project_vertex>\nvBD=-mvPosition.z;");
  sh.fragmentShader="varying float vBD;\n"+sh.fragmentShader.replace("#include <map_fragment>","#include <map_fragment>\ndiffuseColor.a*=0.85*(1.0-smoothstep(70.0,220.0,vBD));"); };
 return m;
}
// 切り抜いた葉の透明部分は RGB が黒い。縮小時に黒い縁が混ざらないよう、
// 透明な画素に葉の中間色を持たせてからミップマップを作る。α はそのまま。
function foliageTexture(canvas,tint,anisotropy){
 const {width:w,height:h}=canvas;
 const {data}=canvas.getContext("2d").getImageData(0,0,w,h);
 for(let i=0;i<data.length;i+=4) if(!data[i+3]){
  data[i]=tint[0]; data[i+1]=tint[1]; data[i+2]=tint[2];
 }
 const t=new THREE.DataTexture(new Uint8Array(data.buffer),w,h,THREE.RGBAFormat);
 t.flipY=true; t.encoding=THREE.sRGBEncoding; t.generateMipmaps=true;
 t.magFilter=THREE.LinearFilter; t.minFilter=THREE.LinearMipmapLinearFilter;
 t.anisotropy=anisotropy; t.needsUpdate=true;
 return t;
}
/* ---- 木の葉 (ユーカリの細長い葉を枝ごとに描いた切り抜き。房 1 つ = 交差した 3 枚の板) ---- */
function leafTex(kind="euc"){
 const key="leaf_"+kind; if(TEX[key]) return TEX[key];
 const N=512,[cv,c]=_cv(N,N), bush=kind==="bush"; let sd=bush?913:777; const R=()=>{ sd=(sd*1664525+1013904223)>>>0; return sd/4294967296; };
 c.clearRect(0,0,N,N); c.lineCap="round";
 // 小枝の向きを房ごとにまとめて隙間を残す。葉先を切り落とさない余白を確保する。
 // ユーカリは弓なりの枝に細く垂れる葉、低木は株元から扇状に伸びる銀葉。
 // 枝の途中から複数の小枝が分かれ、空が抜ける部分と濃い葉陰を作る。
 const branch=(x,y,mx,my,tx,ty,w)=>{
  c.strokeStyle=bush?"#a0957f":"#887769"; c.lineWidth=w;
  c.beginPath(); c.moveTo(x,y); c.quadraticCurveTo(mx,my,tx,ty); c.stroke();
 };
 const nb=bush?15:12;
 for(let b=0;b<nb;b++){
  const a=b*2.4+R()*.58, side=b%2?1:-1;
  const x0=N*(.45+.1*R()),y0=N*(bush?.91:.55);
  const dx=N*(bush?side*(.04+.34*R()):Math.cos(a)*(.21+.14*R()));
  const dy=N*(bush?-(.46+.32*R()-.57*Math.abs(dx)/N):Math.sin(a)*.26-.09);
  const lift=N*(.05+.095*R());
  branch(x0,y0,x0+dx*.42,y0+dy*.5-lift,x0+dx,y0+dy,bush?3.3:3.9);
  for(let j=0;j<5;j++){
   const f=.24+.19*j, x=x0+dx*f*(.84+.16*f), y=y0+dy*f-2*lift*f*(1-f);
   const tilt=j%2?1:-1, sx=(bush?.29:.32)*dx+tilt*N*(.04+R()*.055);
   const sy=bush?-(22+R()*49):dy*.22+R()*76;
   const tx=clamp(x+sx,42,N-42),ty=clamp(y+sy,34,N-72);
   branch(x,y,(x+tx)*.5,(y+ty)*.5-16,tx,ty,1.65);
   const value=176+56*R()+(N*.55-ty)*.12;
   const nl=bush?12:19;   // ユーカリの葉は 10〜20 cm。細かく多く
   for(let i=0;i<nl;i++){
    const t=(i+R()*.8)/nl, d=i%2?1:-1;
    const px=x+(tx-x)*t,py=y+(ty-y)*t-32*t*(1-t);
    const la=bush?-1.57+d*(.43+R()*.75):1.57+d*(.21+R()*.91)-.005*sx;
    const ll=bush?15+R()*16:15+R()*21, lw=ll*(bush?.33+R()*.28:.15+R()*.13);
    const l=value*(.77+.33*R()),bend=(R()-.5)*lw;
    c.save(); c.translate(px,py); c.rotate(la);
    c.fillStyle=`rgb(${l*.96},${l},${l*(bush?.92:.83)})`;
    c.beginPath(); c.moveTo(0,0); c.quadraticCurveTo(ll*.45,bend-lw,ll,bend);
    c.quadraticCurveTo(ll*.45,bend+lw*.82,0,0); c.fill();
    // 葉の折れに沿うハイライト。輪郭を太らせず色の差だけを付ける。
    c.fillStyle="rgba(255,244,188,.28)"; c.beginPath(); c.moveTo(0,0);
    c.quadraticCurveTo(ll*.45,bend-lw,ll,bend); c.quadraticCurveTo(ll*.45,bend,0,0); c.fill();
    c.restore();
   }
  }
 }
 return TEX[key]=foliageTexture(cv,[176,186,161],4);
}
/* 再帰反射 (標識の板・ガイドポストの反射板): 前照灯の光が光源の方へ戻る。カメラは車のすぐ後ろなので、照らされた所が光って見える。
 uHK = 前照灯の強さ × 暗さ (毎フレーム View が入れる), uHP = 前照灯の位置, uHD = 前照灯の向き */
const RetroU={uHK:{value:0},uHP:{value:new THREE.Vector3()},uHD:{value:new THREE.Vector3(0,0,-1)}};
function addRetro(mat,K){ const prev=mat.onBeforeCompile;
 mat.onBeforeCompile=(sh,r)=>{ if(prev) prev.call(mat,sh,r); Object.assign(sh.uniforms,RetroU);
  sh.vertexShader="varying vec3 vRtW;\nvarying vec3 vRtN;\n"+sh.vertexShader.replace("#include <begin_vertex>","#include <begin_vertex>\nvRtW=(modelMatrix*vec4(transformed,1.0)).xyz; vRtN=normalize(mat3(modelMatrix)*objectNormal);");
  sh.fragmentShader="uniform float uHK;\nuniform vec3 uHP;\nuniform vec3 uHD;\nvarying vec3 vRtW;\nvarying vec3 vRtN;\n"+sh.fragmentShader.replace("#include <emissivemap_fragment>",`#include <emissivemap_fragment>
  if(uHK>0.001){ vec3 d=uHP-vRtW; float dist=length(d); vec3 L=d/max(dist,0.01); float face=abs(dot(normalize(vRtN),L));
   float cone=smoothstep(0.86,0.985,dot(-L,uHD)), fall=1.0/(1.0+dist*dist/2500.0);   /* 光の当たる範囲 (前方 ±30°)・遠いほど暗い */
   totalEmissiveRadiance+=diffuseColor.rgb*uHK*face*face*cone*fall*${K.toFixed(2)}; }`); };
 mat.customProgramCacheKey=()=>"retro"+K; mat.needsUpdate=true; return mat; }
/* 風 (草・葉のそよぎ): 毎フレーム Grass.update が天気の風から入れる。uWind = 風の吹いて行く向き × 強さ (世界の xz) */
const WindU={uTime:{value:0},uWind:{value:new THREE.Vector2(0.3,0)}};
/* ヤシの小葉。曲がった 1 枚の葉に左右の切れ込みを抜く。走行用の乱数は進めない。 */
function palmTex(){
 if(TEX.palm) return TEX.palm;
 const [cv,c]=_cv(128,512);
 for(const side of [-1,1]){
  for(let i=0;i<42;i++){
   const phase=i*73+side, t=i/42, y=476-407*t+3*Math.sin(phase);
   const len=(.83+.15*Math.cos(phase*2))*(1-.55*t*t)*(i%13===4 ? .65 : 1);
   const x=64+side*62*len, bend=28+12*Math.sin(phase*.3);
   const v=195+Math.round(45*Math.sin(phase*1.3));
   c.fillStyle=`rgb(${v},${v+10},${v-28})`;
   c.beginPath(); c.moveTo(64,y);
   c.quadraticCurveTo(64+side*35,y-bend,x,y-bend*1.45);
   c.quadraticCurveTo(64+side*28,y-bend+18,64,y+12); c.fill();
  }
 }
 c.fillStyle="#f9edba"; c.beginPath(); c.moveTo(59,512); c.lineTo(64,12); c.lineTo(69,512); c.fill();
 return TEX.palm=foliageTexture(cv,[193,203,165],4);
}
function makeLeafMaterial(kind){
 const m=new THREE.MeshLambertMaterial({vertexColors:true,map:kind==="palm"?palmTex():leafTex(kind),alphaTest:kind==="bush" ? .31 : .36,side:THREE.DoubleSide,color:new THREE.Color(1,1,1).multiplyScalar(kind==="bush"?1.75:kind==="palm"?1.95:1.45)});   // 葉の間の隙間と房の内側の陰の分、明るく
 m.customProgramCacheKey=()=>"leaf_"+kind;
 m.onBeforeCompile=(sh)=>{ Object.assign(sh.uniforms,WindU); const amp=kind==="palm"? "uv.y" : kind==="bush"? "(uv.y*.48)" : "1.0";
  sh.vertexShader="uniform float uTime;\nuniform vec2 uWind;\n"+sh.vertexShader.replace("#include <begin_vertex>",`#include <begin_vertex>
  { vec3 wp=(modelMatrix*vec4(transformed,1.0)).xyz; float ph=dot(wp.xz,vec2(0.11,0.07));   /* 房ごとにゆっくり揺れ、葉先は細かく震える */
    float sw=sin(uTime*1.3+ph)*0.55+sin(uTime*2.3+ph*1.7)*0.25+0.35, fl=sin(uTime*7.0+dot(wp,vec3(3.1,2.3,2.7)))*0.35;
    float g=length(uWind); transformed.xz+=uWind*(sw*0.09+fl*0.035)*${amp}; transformed.y+=fl*0.02*g*${amp}; }`).replace("#include <lights_lambert_vertex>","#include <lights_lambert_vertex>\n#ifdef DOUBLE_SIDED\nvLightBack=vLightFront*0.85;\nvIndirectBack=vIndirectFront;\n#endif"); };   // 葉の裏も明るく (透ける感じ)
 return m;
}
/* ---- 共有マテリアル登録 ---- */
const SceneMats={
_m:{},
get(name){
 if(this._m[name]&&name.startsWith("road_")&&typeof GFX!=="undefined"&&this._m[name].mat.userData.gfx!==(GFX.pbr()?"pbr":"low")) delete this._m[name];   // 画質を変えたら作り直す
 if(this._m[name]) return this._m[name];
 // 写真あり・なしの両方を保持し、画質切替のたびに材質を作り直さない。
 let key=name;
 if(name==="retail"){ key+="_"+GFX.key()+(GFX.pv()?"pv":""); if(this._m[key]) return this._m[key]; }
 if(["brick","office","resi","pavement","renderWall","storeBrick"].includes(name)){
  key+=PHOTO.use()?"_photo":"_plain";
  if(this._m[key]) return this._m[key];
 }
 const L=(o)=>new THREE.MeshLambertMaterial(Object.assign({vertexColors:true},o));
 const DS=THREE.DoubleSide;
 let def;
 switch(name){
 case "veg": def={mat:L({side:DS}),cast:true}; break;
 case "rock": def={mat:makeRockMaterial("rock"),cast:true}; break;
 case "boulder": def={mat:makeRockMaterial("boulder"),cast:true}; break;
 case "mound": def={mat:makeRockMaterial("mound"),cast:true}; break;
 case "aoblob": def={mat:makeAoBlobMaterial(),cast:false}; break;
 case "palm": def={mat:makeLeafMaterial("palm"),cast:true}; break;
 case "leafc": def={mat:makeLeafMaterial("euc"),cast:true}; break;
 case "bushc": def={mat:makeLeafMaterial("bush"),cast:true}; break;
 case "bark": def={mat:L(),cast:true}; break;
 case "solid": case "solidB": def={mat:L(),cast:true}; break;
 case "retro": case "retroB": def={mat:addRetro(L(),9.0),cast:true}; break;   // ガイドポストの反射板 (retroB: 壊れる物)   // solidB: 壊れる物 (標識の柱・ガイドポスト)。タイルに分けない
 case "solidDS": def={mat:L({side:DS}),cast:true}; break;
 case "pavement": def={mat:L({map:cityMap("concrete_pavement",null)}),cast:false}; break;
 case "brick": def={mat:L({map:cityMap("brick_wall_001",brickTex())}),cast:true}; break;
 case "corr": def={mat:L({map:corrTex(),side:DS}),cast:true}; break;
 case "tile": def={mat:L({map:tileTex(),side:DS}),cast:true}; break;
 // 16 bit 深度でもガラスや看板の背後の壁が手前に出ないよう、店舗の躯体だけ奥へずらす。
 case "renderWall": case "storeBrick": {
  const map=name==="storeBrick"?cityMap("brick_wall_001",brickTex()):cityMap("concrete_panels",null);
  def={mat:L({map,polygonOffset:true,polygonOffsetFactor:.5,polygonOffsetUnits:2}),cast:true};
  break;
 }
 case "office": case "resi": def={mat:facadeMaterial(name,floorMap(name==="resi")),cast:true}; break;
 case "retail": def={mat:facadeMaterial(name,retailTex()),cast:false}; break;
 case "glass": def={mat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.12,metalness:0.6,envMapIntensity:1.0}),cast:false}; break;
 case "paint": def={mat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.3,metalness:0.45,envMapIntensity:1.1}),cast:true}; break;   // 車の塗装 (空が映る)
 case "chrome": def={mat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.18,metalness:1.0,envMapIntensity:1.2}),cast:true}; break;   // めっき・アルミホイール
 case "rubber": def={mat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.92,metalness:0,envMapIntensity:0.3}),cast:true}; break;   // タイヤ・樹脂バンパー
 case "water": def={mat:new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.08,metalness:0.2,envMapIntensity:1.2}),cast:false}; break;
 case "emis": def={mat:new THREE.MeshBasicMaterial({vertexColors:true}),cast:false}; break;
 case "ground": def={mat:makeGroundMaterial(),cast:false}; break;
 case "road_rural": def={mat:makeRoadMaterial("rural"),cast:false}; break;
 case "road_urban": def={mat:makeRoadMaterial("urban"),cast:false}; break;
 case "road_rural_ov": case "road_urban_ov": { const m=makeRoadMaterial(name==="road_rural_ov"?"rural":"urban"); m.side=THREE.DoubleSide; m.polygonOffset=true; m.polygonOffsetFactor=-1; m.polygonOffsetUnits=-2; def={mat:m,cast:false}; break; }   // 本線の上に重ねる舗装 (脇道・交差点の面)
 default: def={mat:L(),cast:true};
 }
 this._m[key]=def; return def;
},
eachRoad(fn){ for(const k of ["road_rural","road_urban","road_rural_ov","road_urban_ov"]) if(this._m[k]) fn(this._m[k].mat.userData.uniforms); },
};
