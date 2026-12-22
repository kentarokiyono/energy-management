"use strict";
/* YATA の外板専用。チャンク内の建物・樹木を方位×仰角に投影し、空の
   鏡面反射のうち遮られる割合を記録。別カメラ、シーンの再描画、GPU 読み戻しは不要。 */
class YataReflections {
 constructor(){
  const w=512, h=128;
  const tex=new THREE.DataTexture(new Uint8Array(w*h*4),w,h,THREE.RGBAFormat);
  tex.wrapS=THREE.RepeatWrapping;
  tex.magFilter=THREE.LinearFilter;
  tex.minFilter=THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps=true;
  this.map={value:tex};
  this.origin={value:new THREE.Vector3()};
  this.active={value:false};
  this.sin=new Float32Array(w);
  this.cos=new Float32Array(w);
  this.slope=new Float32Array(h);
  for(let i=0;i<w;i++){
   const a=((i+.5)/w-.5)*2*Math.PI;
   this.sin[i]=Math.sin(a); this.cos[i]=Math.cos(a);
  }
  for(let j=0;j<h;j++) this.slope[j]=Math.tan((j+.5)/h*Math.PI/2);
  this.near=[];
 }
 dispose(){
  this.road=null;
  this.active.value=false;
  this.map.value.dispose();
  this.map.value=null;
 }
 update(view,now=performance.now()){
  if(GFX.key()!=="high"){
   this.active.value=false;
   this.road=null;
   return;
  }
  const p=view.car.position, road=view.road, near=this.near;
  if(!road||!view.car.visible) return;
  // 通常は 80 ms、0.8 m ごと。テレポートや遅れて届いた街路樹は即座に反映。
  if(road===this.road){
   const movement=this.origin.value.distanceToSquared(p);
   if(movement<.64||(movement<64&&now-this.time<80)) return;
  }
  this.time=now; this.road=road;
  this.origin.value.copy(p);
  for(const c of road.chunks){
   if(c.startS>view.s+200||c.endS<view.s-200) continue;
   const list=c.mesh.userData.reflectors;
   if(!list) continue;
   for(const o of list){
    const d2=(o.x-p.x)**2+(o.z-p.z)**2;
    if(d2<1||d2>96*96) continue;
    o.distance=Math.sqrt(d2);
    near.push(o);
   }
  }
  this.active.value=near.length>0;
  if(!near.length) return;
  near.sort((a,b)=>a.distance-b.distance);
  const tex=this.map.value;
  tex.image.data.fill(0);
  for(let i=Math.min(near.length,64)-1;i>=0;i--) this.draw(near[i],p);
  near.length=0;
  tex.needsUpdate=true;
 }
 draw(o,p){
  const {data,width:w,height:h}=this.map.value.image;
  const dx=o.x-p.x, dz=o.z-p.z, base=o.y-p.y-.75, dist=o.distance;
  const scale=w/(2*Math.PI), center=(Math.atan2(dz,dx)+Math.PI)*scale;
  const radius=Math.hypot(o.w,o.d)*.5;
  const span=Math.asin(Math.min(1,radius/dist))*scale;
  const fade=Math.min(1,(96-dist)/36);
  const cs=Math.cos(o.ry), sn=Math.sin(o.ry);
  const cx=dx*cs-dz*sn, cz=dz*cs+dx*sn;
  for(let i=Math.floor(center-span);i<=center+span;i++){
   const col=(i+w)%w, rx=this.cos[col], rz=this.sin[col];
   let depth=dist, edge=0, shade=1;
   if(!o.d){
    // 幹と樹冠を別々に近似。ヤシの葉先は中心より下がる。
    edge=Math.abs(dx*rz-dz*rx)/radius;
    if(edge>1) continue;
   }else{
    // 方位ごとに建物の手前の壁と交差。角を回り込むと見える面と屋根の高さが変わる。
    const vx=rx*cs-rz*sn||1e-8, vz=rz*cs+rx*sn||1e-8;
    const tx=cx/vx, tz=cz/vz, sx=Math.abs(.5*o.w/vx), sz=Math.abs(.5*o.d/vz);
    depth=Math.max(tx-sx,tz-sz);
    if(depth<1||depth>Math.min(tx+sx,tz+sz)) continue;
    const side=tx-sx>tz-sz;
    const along=side?vz*depth-cz:vx*depth-cx;
    shade=side ? .84 : 1;
    if(Math.abs(along%2.7)<.24) shade*=.72;
   }
   const leaves=o.d?0:Math.cos(i*1.7+o.ry)*.12;
   const crown=o.palm?o.h-radius*(edge*edge*.64+leaves):o.h-radius*.65;
   const spread=radius*Math.sqrt(Math.max(0,1-edge*edge))*(o.palm ? .24 : .88+leaves);
   for(let j=0;j<h;j++){
    const y=this.slope[j]*depth-base;
    if(y<0) continue;
    if(y>o.h+(o.d?0:radius)) break;
    let amount;
    if(o.d){
     amount=shade*((o.h-y)%3.35<.85 ? .46 : .82);
    }else{
     if(Math.abs(y-crown)>spread && (edge>.065||y>o.h)) continue;
     // 樹冠の外縁は葉の隙間から空が映る。幹はそのまま残す。
     const d=Math.abs(y-crown);
     amount=d>spread?.86:(.88-.32*Math.max(edge,d/Math.max(spread,.01))**2)*(1-((i*31+j*17)&7)*.022);
    }
    const k=(j*w+col)*4, a=amount*fade;
    data[k]=a*252; data[k+1]=a*(o.d?237:230); data[k+2]=a*(o.d?221:254);
    data[k+3]=255;
   }
  }
 }
 shader(sh,ray){
  Object.assign(sh.uniforms,{streetMap:this.map,streetOrigin:this.origin,streetActive:this.active});
  sh.fragmentShader="uniform sampler2D streetMap; uniform vec3 streetOrigin; uniform bool streetActive;\n"+sh.fragmentShader;
  return `if(streetActive){
    vec3 streetRay=inverseTransformDirection(${ray},viewMatrix);
    // 近傍の代表距離を 30 m とし、車体の前後と更新間の移動分だけ視差を補う。
    vec3 offset=cameraPosition-streetOrigin-(vec4(vViewPosition,0.)*viewMatrix).xyz;
    streetRay=normalize(streetRay+offset*length(streetRay.xz)/30.);
    vec2 bearing=vec2(.5+atan(streetRay.z,streetRay.x+1e-6)*.15915494,asin(clamp(streetRay.y,0.,1.))*.63661977);
    vec3 blocked=texture2D(streetMap,bearing).rgb;
    reflectedLight.indirectSpecular*=1.-blocked*smoothstep(-.015,.035,streetRay.y);
   }`;
 }
}
