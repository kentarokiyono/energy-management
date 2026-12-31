"use strict";
/* ============ 画質「PV」の人の骨組み (計算だけ。描画は pv-people.js) ============
 19 本の骨。もとの姿勢 (bind) は、腕を自然に下ろした立ち姿。体の座標: +x 本人の左、+y 上、+z 前。
 手・足は「置きたい場所」を決めて、肩〜ひじ〜手首、股〜ひざ〜足首の角度を逆算する (ひじ・ひざは決まった向きにしか曲がらない) */
const PVRig=(()=>{
 const B=["pelvis","spine","chest","neck","head","clavL","armL","foreL","handL","clavR","armR","foreR","handR","thighL","shinL","footL","thighR","shinR","footR"], NB=B.length, I={}; B.forEach((n,i)=>I[n]=i);
 const sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]], add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]], mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k], dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2], len=a=>Math.hypot(a[0],a[1],a[2]), nrm=a=>{ const l=len(a)||1; return [a[0]/l,a[1]/l,a[2]/l]; }, cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
 const mm=(a,b)=>{ const o=new Array(9); for(let i=0;i<3;i++) for(let j=0;j<3;j++) o[i*3+j]=a[i*3]*b[j]+a[i*3+1]*b[3+j]+a[i*3+2]*b[6+j]; return o; }, mv=(m,v)=>[m[0]*v[0]+m[1]*v[1]+m[2]*v[2],m[3]*v[0]+m[4]*v[1]+m[5]*v[2],m[6]*v[0]+m[7]*v[1]+m[8]*v[2]];
 const RX=a=>{ const c=Math.cos(a),s=Math.sin(a); return [1,0,0,0,c,-s,0,s,c]; }, RY=a=>{ const c=Math.cos(a),s=Math.sin(a); return [c,0,s,0,1,0,-s,0,c]; }, RZ=a=>{ const c=Math.cos(a),s=Math.sin(a); return [c,-s,0,s,c,0,0,0,1]; }, D=Math.PI/180;
 /* 向き (a: 主軸, b: 副軸) を (c,d) に重ねる回転 */
 const frame=(a,b)=>{ const x=nrm(a), z=nrm(cross(x,b)), y=cross(z,x); return [x[0],y[0],z[0],x[1],y[1],z[1],x[2],y[2],z[2]]; }, tr=m=>[m[0],m[3],m[6],m[1],m[4],m[7],m[2],m[5],m[8]], align=(a,b,c,d)=>mm(frame(c,d),tr(frame(a,b)));
 const mir=(v,s)=>s>0?v:[-v[0],v[1],v[2]];
 /* 骨 1 本: 回転 R と、関節 j (もとの位置) が行く先 p → x' = R x + t */
 const bone=(R,j,p)=>({R,t:sub(p,mv(R,j)),at(x){ return add(mv(R,x),this.t); }});
 /* 2 本の骨の逆算。S 付け根, T 先端の目標, pole 曲がる側 → [付け根→中の関節の向き, 中の関節の位置, 先端] */
 const ik=(S,T,l1,l2,pole)=>{ let d=sub(T,S), L=len(d); const M=(l1+l2)*.999; if(L>M){ d=mul(d,M/L); L=M; } L=Math.max(L,Math.abs(l1-l2)+.02); const u=nrm(d); let q=sub(pole,mul(u,dot(pole,u))); q=nrm(q); const a=(l1*l1+L*L-l2*l2)/(2*l1*L), h=Math.sqrt(Math.max(0,1-a*a)); const K=add(S,add(mul(u,a*l1),mul(q,h*l1))); return {K,T:add(S,mul(u,L)),q}; };
 /* J: もとの関節の位置 (左側だけ。右は左右反転)。P: 姿勢 */
 function solve(J,P){
  const o=new Array(NB), g=P, pel=g.pelvis||{}, pj=J.pelvis, pp=add(pj,[pel.x||0,pel.y||0,pel.z||0]), Rp=mm(RY((pel.yaw||0)*D),mm(RX((pel.tilt||0)*D),RZ((pel.roll||0)*D)));
  o[0]=bone(Rp,pj,pp); const sp=g.spine||{}, R3=(q,k)=>mm(RY((q.yaw||0)*D*k),mm(RX((q.bend||0)*D*k),RZ((q.side||0)*D*k)));
  const Rs=mm(Rp,R3(sp,.45)); o[1]=bone(Rs,J.spine,o[0].at(J.spine)); const Rc=mm(Rs,R3(sp,.55)); o[2]=bone(Rc,J.chest,o[1].at(J.chest));
  const hd=g.head||{}, Rn=mm(Rc,R3(hd,.4)); o[3]=bone(Rn,J.neck,o[2].at(J.neck)); const Rh=mm(Rn,R3(hd,.6)); o[4]=bone(Rh,J.head,o[3].at(J.head));
  for(const s of [1,-1]){ const k=s>0?0:1, a=(g.arm&&g.arm[k])||{}, m=v=>mir(v,s), c0=I.clavL+k*4, sh=m(J.shoulder), el=m(J.elbow), wr=m(J.wrist), cl=m(J.clav);
   const Rk=mm(Rc,mm(RZ(s*(a.shrug||0)*D),RY(-s*(a.fwd||0)*D))); o[c0]=bone(Rk,cl,o[2].at(cl)); const S=o[c0].at(sh), l1=len(sub(el,sh)), l2=len(sub(wr,el)), u0=nrm(sub(el,sh)), f0=nrm(sub(wr,el)), h0=nrm(cross(u0,f0));
   if(a.to){ const loc=a.space==="body"?v=>v:v=>o[2].at(v), T=a.space==="body"?a.to:loc(a.to), pole=mv(a.space==="body"?[1,0,0,0,1,0,0,0,1]:Rc,a.pole||[s*.55,-.6,-.6]), q=ik(S,T,l1,l2,pole), u=nrm(sub(q.K,S)), f=nrm(sub(q.T,q.K));
    let h=cross(u,f); if(len(h)<1e-3) h=cross(q.q,u); h=nrm(h);   // ひじの軸: 上腕と前腕の張る面に垂直
    const Ru=align(u0,h0,u,h); o[c0+1]=bone(Ru,sh,S); const Rf=align(f0,h0,f,h); o[c0+2]=bone(Rf,el,q.K); const hq=a.hand? align(m(J.fing),m(J.palm),mv(a.space==="body"?[1,0,0,0,1,0,0,0,1]:Rc,a.hand[0]),mv(a.space==="body"?[1,0,0,0,1,0,0,0,1]:Rc,a.hand[1])) : mm(Rf,RX(-(a.wrist||0)*D)); o[c0+3]=bone(hq,wr,q.T);
    /* 前腕は手首のねじれを半分だけ受ける */
    if(a.hand){ const w=mm(tr(Rf),hq), ax=f0, tw=2*Math.atan2((w[7]-w[5])*ax[0]+(w[2]-w[6])*ax[1]+(w[3]-w[1])*ax[2],1+w[0]+w[4]+w[8]), h2=Math.max(-1.2,Math.min(1.2,tw))*.5, c=Math.cos(h2), n=Math.sin(h2), C=1-c, [x,y,z]=ax, Q=[c+x*x*C,x*y*C-z*n,x*z*C+y*n,y*x*C+z*n,c+y*y*C,y*z*C-x*n,z*x*C-y*n,z*y*C+x*n,c+z*z*C]; o[c0+2]=bone(mm(Rf,Q),el,q.K); } }
   else { const Ru=mm(Rk,mm(RZ(s*(a.abd||0)*D),mm(RX(-(a.flex||0)*D),RY(-s*(a.twist||0)*D)))); o[c0+1]=bone(Ru,sh,S); const Rf=mm(Ru,RX(-(a.elbow||0)*D)); o[c0+2]=bone(Rf,el,o[c0+1].at(el)); o[c0+3]=bone(mm(Rf,mm(RX(-(a.wrist||0)*D),RY(-s*(a.pron||0)*D))),wr,o[c0+2].at(wr)); }
  }
  for(const s of [1,-1]){ const k=s>0?0:1, l=(g.leg&&g.leg[k])||{}, m=v=>mir(v,s), t0=I.thighL+k*3, hp=m(J.hip), kn=m(J.knee), an=m(J.ankle), H=o[0].at(hp), l1=len(sub(kn,hp)), l2=len(sub(an,kn)), f=l.foot||[0,0,0], pit=(l.pitch||0)*D, yaw=(l.yaw||0)*D, Rf=mm(RY(s*yaw),RX(-pit)), A=l.ankle||add(an,[s*f[0],f[1],f[2]]);
   const kd=[Math.sin(s*yaw)*.6+s*(l.out||0),0,1], q=ik(H,A,l1,l2,kd), u0=nrm(sub(kn,hp)), f0=nrm(sub(an,kn)), u=nrm(sub(q.K,H)), w=nrm(sub(q.T,q.K)), hx=nrm(cross(q.q,u));   // ひざの軸 (本人の左向き)
   const Rt=align(u0,[1,0,0],u,hx), Rn=align(f0,[1,0,0],w,hx); o[t0]=bone(Rt,hp,H); o[t0+1]=bone(Rn,kn,q.K); o[t0+2]=bone(Rf,an,q.T); }
  return o; }
 /* 行列を 1 人分の並び (骨ごとに 3 行 × 4) に書く */
 const write=(o,A,off=0)=>{ for(let i=0;i<NB;i++){ const {R,t}=o[i], k=off+i*12; A[k]=R[0];A[k+1]=R[1];A[k+2]=R[2];A[k+3]=t[0];A[k+4]=R[3];A[k+5]=R[4];A[k+6]=R[5];A[k+7]=t[1];A[k+8]=R[6];A[k+9]=R[7];A[k+10]=R[8];A[k+11]=t[2]; } return A; };
 const lerp=(a,b,t)=>a+(b-a)*t, sm=t=>{ t=Math.max(0,Math.min(1,t)); return t*t*(3-2*t); }, key=(K,x)=>{ let i=0; while(i<K.length-2&&K[i+1][0]<x) i++; const [a,p]=K[i],[b,q]=K[i+1]; return lerp(p,q,sm((x-a)/(b-a))); };
 /* ---------- 歩き ---------- ph: 0〜1 (左のかかとが着く所が 0)、am: 0 立つ 〜 1 歩く。返り値は姿勢。STRIDE: 2 歩の長さ (身長 1.75 m あたり) */
 const STRIDE=1.30, PUSH=.78, PITCH=[[0,17],[.09,0],[.38,0],[.50,-20],[.62,-52],[.72,-34],[.84,2],[.94,17],[1,17]];
 function walk(J,ph,am){ const k=J.hip[1]/.92, st=STRIDE*k, heel=J.heel, ball=J.ball, an=J.ankle, z0=.285*k-an[2]+heel[2]+.0;
  const foot=f=>{ const p=key(PITCH,f)*am, R=RX(-p*D), piv=f<.235?heel:ball, px=q=>add(q,mv(R,sub(an,q)));   // 着いている点 (かかと → 親指の付け根) を地面に固定
   if(f<=.62){ const a=px(piv); return {p,y:a[1]-an[1],z:(a[2]-an[2])+(an[2]+z0+an[2]-heel[2]-an[2]-st*f)*am}; }
   const a=foot(.62), t=(f-.62)/.38, e={y:px(heel)[1]-an[1],z:0}, z1=(an[2]+z0+an[2]-heel[2]-an[2])*am+((()=>{ const q=px(heel); return q[2]-an[2]; })()), u=t*t*(3-2*t); return {p,y:lerp(a.y,.012*am,sm(t*1.15))+.045*am*Math.sin(Math.PI*Math.min(1,t*1.05))*(1-.35*t),z:lerp(a.z,z1,u)}; };
  const L=foot(ph%1), Rr=foot((ph+.5)%1), c=Math.cos(2*Math.PI*ph), c2=Math.cos(4*Math.PI*(ph-.03)), sw=Math.sin(2*Math.PI*(ph+.02));
  return {pelvis:{y:-(.026+.019*c2)*k*am-.004,x:.016*sw*am,z:.02*am,yaw:-5*c*am,tilt:3*am,roll:-2.2*sw*am},spine:{yaw:9*c*am,bend:1.5*am,side:1.6*sw*am},head:{yaw:-4*c*am,bend:-3*am},
   arm:[{flex:-19*c*am+1,abd:1.5,elbow:4+(9-9*c)*am,pron:6},{flex:19*c*am+1,abd:1.5,elbow:4+(9+9*c)*am,pron:6}],
   leg:[{foot:[-.022*am,L.y,L.z],pitch:L.p,yaw:5},{foot:[-.022*am,Rr.y,Rr.z],pitch:Rr.p,yaw:5}]}; }
 /* ---------- 立ち姿・座り姿 ---------- r(k): 0〜1 の決まった値 */
 function stand(J,kind,r){ const j=(k,a)=>(r(k)-.5)*2*a, side=r(20)<.5?1:-1, w=.55+.45*r(21), k=J.hip[1]/.92, c=J.chest, q=(x,y,z)=>[c[0]+x*k,c[1]+y*k,c[2]+z*k];   // 片足に体重を乗せる
  const free=side>0?1:0, leg=[0,1].map(i=>i===free?{foot:[.035*w+.02*r(22),0,.05*w+.03*r(23)],yaw:12+10*r(24),out:.1}:{foot:[-.012,0,-.01],yaw:5+4*r(25)});
  const P={pelvis:{x:side*.030*w,y:-.010*w,roll:side*3.6*w,yaw:j(26,5)},spine:{side:-side*4.4*w,yaw:j(27,6),bend:1+j(28,2)},head:{yaw:j(29,24),bend:2+j(30,6),side:side*1.5*w+j(31,3)},leg,arm:[{flex:1+j(32,4),abd:1+2*r(33),elbow:3+9*r(34),pron:j(35,10)},{flex:1+j(36,4),abd:1+2*r(37),elbow:3+9*r(38),pron:j(39,10)}]};
  const A=(i,to,pole,hand,ex)=>{ const s=i?-1:1, m=v=>[s*v[0],v[1],v[2]]; P.arm[i]=Object.assign({to:q(...m(to)),pole:m(pole),hand:hand&&hand.map(m)},ex||{}); };
  if(kind==="hips"){ for(const i of [0,1]) A(i,[.205,-.235,-.005],[.9,.05,-.45],[[-.45,-.55,.55],[-.85,.35,-.2]],{shrug:1}); }
  else if(kind==="cross"){ A(0,[-.085,.055,.215],[.55,-.75,.15],[[-1,.12,.02],[0,-.25,-1]],{fwd:6}); A(1,[-.075,-.005,.245],[.55,-.75,.15],[[-1,.2,-.05],[0,-.2,-1]],{fwd:8}); }
  else if(kind==="phone"){ A(1,[.105,-.025,.30],[.35,-.9,-.1],[[-.42,.52,.72],[-.10,.72,-.62]]); P.head={yaw:-5,bend:20+6*r(41)}; P.phone=1; }
  else if(kind==="behind"){ A(0,[.03,-.255,-.165],[.75,-.1,-.6],[[-.75,-.6,.05],[0,0,-1]]); A(1,[.00,-.265,-.185],[.75,-.1,-.6],[[-.75,-.6,.05],[0,0,-1]]); P.spine.bend=-2; }
  else if(kind==="talk"){ const i=r(40)<.5?1:0; A(i,[.17,.02,.30],[.45,-.9,-.2],[[.12,.45,.88],[-.75,.55,.2]]); }
  else if(kind==="clap"){ A(0,[.028,.115,.31],[.6,-.8,-.05],[[-.12,.62,.78],[-1,.05,-.05]]); A(1,[.012,.105,.315],[.6,-.8,-.05],[[-.12,.62,.78],[-1,.05,-.05]]); }
  else if(kind==="wave"){ const i=r(40)<.5?1:0; A(i,[.30,.47,.13],[.8,-.4,-.35],[[.12,1,.02],[-.1,0,1]],{shrug:9}); }
  return P; }
 function sit(J,seat,r,table){ const j=(k,a)=>(r(k)-.5)*2*a, k=J.hip[1]/.92, th=J.hip[1]-J.knee[1], y=seat+.085*k-J.hip[1], c=J.chest, q=(x,h,z)=>[c[0]+x*k,c[1]+h*k,c[2]+z*k];   // seat: 座面の高さ。足の裏は床
  const fz=th*.90, P={pelvis:{y,z:0,tilt:-8},spine:{bend:13+j(1,4),yaw:j(2,6)},head:{yaw:j(3,20),bend:4+j(4,6)},leg:[{foot:[.03,0,fz+.03+j(5,.05)],yaw:7},{foot:[.03,0,fz-.02+j(6,.06)],yaw:8}],arm:[]};
  for(const i of [0,1]){ const s=i?-1:1, up=r(7+i)<.32; const m=v=>[s*v[0],v[1],v[2]]; P.arm[i]=up?{to:q(...m([.10,.05,.33])),pole:m([.6,-.8,-.2]),hand:[m([-.2,.45,.85]),m([-.7,.6,.1])]}:{to:q(...m([.13,-.165,.36+.05*r(9+i)])),pole:m([.7,-.55,-.4]),hand:[m([-.35,-.02,.93]),m([0,-1,0])]}; }
  return P; }
 /* 押す: 両手を車の後ろの縁 (地面から h) に当て、腕を伸ばし、足を後ろに引いて体重をかける。縁が低いほど深くかがむ。
    o: h 手首の高さ, w 手の間隔の半分, ph 歩み 0〜1, am 踏み出しの大きさ, r 力みの揺れ [-1..1], under 縁の下側を手のひらで受ける (上面はソーラーパネルなので触らない), slope 下面の傾き。返り値の reach は腰から手首までの前方の距離 */
 function push(J,o){ const k=J.hip[1]/.92, low=Math.max(0,Math.min(1,(1.12*k-o.h)/(.60*k))), T=lerp(26,63,low), am=o.am, W=walk(J,o.ph,1), r=o.r||0, y=-(.055+.165*low)*k;
  const P={pelvis:{y:y+W.pelvis.y*.5*am,z:0,tilt:T*.62+r*.8,yaw:W.pelvis.yaw*.5*am},spine:{bend:T*.38+r*1.2,yaw:-W.pelvis.yaw*.4*am},head:{bend:-T*.62-4,yaw:0},arm:[{},{}],leg:[0,1].map(i=>{ const l=W.leg[i]; return {foot:[.045,l.foot[1],l.foot[2]*PUSH-(.24+.12*(1-low))*k],pitch:l.pitch,yaw:9,out:.12}; })};
  if(o.reach==null){ const q=solve(J,{pelvis:{y,tilt:T*.62},spine:{bend:T*.38},arm:[{fwd:9},{fwd:9}]}), S=q[I.clavL].at(J.shoulder), L=(len(sub(J.elbow,J.shoulder))+len(sub(J.wrist,J.elbow)))*.955; P.reach=S[2]+Math.sqrt(Math.max(.01,L*L-(S[1]-o.h)**2-(S[0]-o.w)**2)); } else P.reach=o.reach;
  const g=o.under? [[s=>[s*-.10,-Math.sin(o.slope||0),Math.cos(o.slope||0)],s=>[s*-.10,Math.cos(o.slope||0),Math.sin(o.slope||0)]],[.55,-.55,-.62]] : [[s=>[s*-.12,.50,.86],()=>[0,-.86,.50]],[.9,.1,-.55]];   // 縁の下から: 手のひらは上、指は縁の下へ
  P.arm=[0,1].map(i=>{ const s=i?-1:1; return {space:"body",to:[s*o.w,o.h,P.reach],pole:[s*g[1][0],g[1][1],g[1][2]],hand:[g[0][0](s),g[0][1](s)],fwd:9}; });
  return P; }
 return {B,NB,I,solve,write,walk,stand,sit,push,STRIDE,PUSH,mir};
})();
if(typeof module!=="undefined") module.exports=PVRig;
