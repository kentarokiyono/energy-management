"use strict";
/* ============ 路面に残る跡 ============
 Skid: タイヤ痕 (黒)。舗装の上で、滑っている (横に滑る・ロック・空転・グリップの使い切り) 車輪の接地点を前のフレームの点とつないで帯を描く。
  強さ: ロック・空転 1、横に滑る 0.7、使い切る手前 (97 % 以上) は薄く。
 Ruts: 土の轍 (茶)。道の外の土・砂の上を転がった車輪の跡。沈んだ深さで濃く・太く。
 どちらも決まった数 (MAX 枚) を使い回し、古い跡から消える。場面が変わる (コースの読み直し・ワープ) と消す */
// 束ねた細い筋、両肩のかすれ、接地面の溝。距離で繰り返すので速度やフレームレートで模様が伸びない。
function treadPrint(){
 const w=32,h=128,data=new Uint8Array(w*h*4);
 let seed=381;
 const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let x=0;x<w;x++){
  const u=(x+.5)/w,edge=Math.min(u,1-u),rib=.73+.27*rnd();
  for(let y=0;y<h;y++){
   const groove=Math.abs(edge-.31)<.033||((y+Math.min(x,31-x))%11<2&&edge<.23);
   const a=Math.min(1,edge*(5+5*rnd()))*rib*(.65+.35*rnd())*(groove?.31:1);
   data.set([255,255,255,Math.round(a*255)],(y*w+x)*4);
  }
 }
 const tex=new THREE.DataTexture(data,w,h,THREE.RGBAFormat);
 tex.wrapT=THREE.RepeatWrapping; tex.generateMipmaps=true; tex.magFilter=THREE.LinearFilter;
 tex.minFilter=THREE.LinearMipmapLinearFilter; tex.anisotropy=4; tex.needsUpdate=true;
 return tex;
}
// r128 は更新範囲を転送後にリセットする。複数輪・リング折り返し時は未転送分を含める。
function markRange(attr,i){
 const a=attr.updateRange, len=4*attr.itemSize, start=i*len;
 const end=a.count<0?start+len:Math.max(start+len,a.offset+a.count);
 a.offset=a.count<0?start:Math.min(start,a.offset); a.count=end-a.offset; attr.needsUpdate=true;
}
// 砂利を踏んだ車輪だけ土の轍に切り替える。lat は本線中心からのずれ（右が正）。
function looseVerge(km){
 const street=typeof highwayStreet==="function"&&highwayStreet(km);
 return !BIOMES[biomeIndex(km)].urban&&(!street||street==="opal");
}
function markDepth(road,lat,dx,dz){
 const offset=lat+Math.cos(road.h)*dx+Math.sin(road.h)*dz;
 return Math.max(0,offset-road.R,-road.L-offset);
}
function makeMarks(o){
 return {
  MAX:o.max||3000, W:o.w, rgb:o.rgb, alpha:o.alpha,
  mesh:null, scene:null, n:0, last:null,
  init(scene){
   if(this.mesh&&this.scene===scene) return;
   this.dispose(); this.scene=scene;
   const g=new THREE.BufferGeometry(), N=this.MAX;
   g.setAttribute("position",new THREE.BufferAttribute(new Float32Array(N*4*3),3).setUsage(THREE.DynamicDrawUsage));
   g.setAttribute("color",new THREE.BufferAttribute(new Float32Array(N*4*4),4).setUsage(THREE.DynamicDrawUsage));
   if(o.tread) g.setAttribute("uv",new THREE.BufferAttribute(new Float32Array(N*8),2).setUsage(THREE.DynamicDrawUsage));
   const idx=new Uint16Array(N*6); for(let i=0;i<N;i++){ const a=i*4; idx.set([a,a+2,a+1,a+2,a+3,a+1],i*6); } g.setIndex(new THREE.BufferAttribute(idx,1));
   g.setDrawRange(0,0);
   const m=new THREE.MeshBasicMaterial({map:o.tread?treadPrint():null,vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
   this.mesh=new THREE.Mesh(g,m); this.mesh.frustumCulled=false; this.mesh.renderOrder=1; scene.add(this.mesh); this.n=0; this.last=null;
  },
  clear(){ this.n=0; this.last=null; if(this.mesh) this.mesh.geometry.setDrawRange(0,0); },
  dispose(){ if(this.mesh){ if(this.scene) this.scene.remove(this.mesh); this.mesh.geometry.dispose(); this.mesh.material.map?.dispose(); this.mesh.material.dispose(); } this.mesh=null; this.scene=null; this.n=0; this.last=null; },
  /* 毎フレーム: 車の位置 (x, z)・向き h (前 = (sin h, −cos h)、右 = (cos h, sin h))・路面の高さ y、車輪ごとの {px, py} と強さ k(車輪) (0 で跡なし) */
  frame(scene,x,y,z,h,wheels,kOf,road,lat){
   if(!scene||typeof THREE==="undefined") return;
   if(this.scene&&this.scene!==scene) this.dispose();
   if(!wheels||!kOf){ this.last=null; return; }
   const sn=Math.sin(h), cs=Math.cos(h), last=this.last||(this.last=[]);
   wheels.forEach((w,i)=>{
    const k=w.Fz<=0?0:kOf(w)||0, px=x+sn*w.px+cs*w.py, pz=z-cs*w.px+sn*w.py, L=last[i], d=L? Math.hypot(px-L.x,pz-L.z) : 0;
    const depth=lat==null?0:markDepth(road,lat,px-x,pz-z);
    if(!k||lat!=null&&(depth>0)!==!!o.soil){ last[i]=null; return; }
    if(L&&d<=.05) return;
    // 車体中心の高さのままでは坂道で前輪の跡が潜る。
    const dy=road?road.g*((px-x)*Math.sin(road.h)-(pz-z)*Math.cos(road.h)):0;
    const b={x:px,y:y+dy-.05*Math.min(1,depth/1.2),z:pz,k,v:L&&d<3?L.v+d/.5:i*.37};
    if(L&&d<3){
     if(!this.mesh){ this.init(scene); this.last=last; }
     this.quad(L,b);
    }
    last[i]=b;
   });
  },
  quad(a,b){
   const g=this.mesh.geometry, P=g.attributes.position.array, C=g.attributes.color.array, i=this.n%this.MAX, o=i*12, c=i*16;
   const dx=b.x-a.x, dz=b.z-a.z, L=Math.hypot(dx,dz)||1, wa=this.W*(0.7+0.3*Math.min(1,a.k)), wb=this.W*(0.7+0.3*Math.min(1,b.k));
   const ux=-dz/L/2, uz=dx/L/2, y0=a.y+0.012, y1=b.y+0.012;   // 帯の幅の向き (進む向きに直角)
   P.set([a.x+ux*wa,y0,a.z+uz*wa, a.x-ux*wa,y0,a.z-uz*wa, b.x+ux*wb,y1,b.z+uz*wb, b.x-ux*wb,y1,b.z-uz*wb],o);
   const [r,gg,bb]=this.rgb, A=this.alpha, ka=Math.min(1,a.k)*A, kb=Math.min(1,b.k)*A;
   C.set([r,gg,bb,ka, r,gg,bb,ka, r,gg,bb,kb, r,gg,bb,kb],c);
   if(g.attributes.uv){
    const v=a.v%1,t=v+(b.v-a.v);
    g.attributes.uv.array.set([0,v,1,v,0,t,1,t],8*i);
    markRange(g.attributes.uv,i);
   }
   this.n++; markRange(g.attributes.position,i); markRange(g.attributes.color,i);
   g.setDrawRange(0,Math.min(this.n,this.MAX)*6);
  },
 };
}
const Skid=makeMarks({tread:true,w:0.105,rgb:[0.012,0.011,0.01],alpha:0.84});
const Scrape=makeMarks({w:0.16,rgb:[0.86,0.86,0.84],alpha:0.6,max:1500});   // 車体の底が路面を擦った跡 (白っぽい筋)
const Ruts=makeMarks({soil:true,tread:true,w:0.135,rgb:[0.092,0.045,0.023],alpha:0.78,max:4000});
/* 強さ: タイヤ痕 (滑り) と轍 (土の上を転がる、沈んだ深さ sink [m] で濃く) */
Skid.kOf=w=> w.lock? 1 : w.slide? 0.7 : (w.use||0)>0.97? 0.25 : 0;
Ruts.kOfSink=sink=>(w=>0.45+Math.min(0.55,(sink||0)*12));
