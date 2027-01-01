"use strict";
/* ============ 画質「PV」の絵を GPU の圧縮形式 (BC7) で持つ ============
 BC7 は 4 × 4 画素を 16 バイトにまとめる形式で、GPU は圧縮したまま貼る。GPU のメモリは 1/4、絵の差は元との誤差 1〜2 / 255 ほど。
 .bc7 は tools/make_bc7.py が .webp から作る (容量が大きいので、パソコン用ソフトにだけ入れる)。無い所・使えない GPU では今までどおり .webp を読む。
 ?bc7=0 で使わない、?bc7=1 でブラウザでも使う (切り分け用) */
const PVZ={
 _on:null, kept:new Map(), n:0,
 on(){ if(this._on!==null) return this._on; const r=typeof View!=="undefined"&&View.renderer; if(!r) return false; const q=/[?&]bc7=([01])/.exec(location.search); this._on=(q?q[1]==="1":location.protocol==="app:")&&r.capabilities.isWebGL2&&!!r.extensions.get("EXT_texture_compression_bptc");
  r.domElement.addEventListener("webglcontextrestored",()=>{ for(const [t,u] of this.kept) this.fill(t,u).catch(()=>{}); }); return this._on; },
 async fill(t,url){ const r=await fetch(url); if(!r.ok) throw new Error(url+" "+r.status); const b=await r.arrayBuffer(), h=new Uint32Array(b,0,4); if(h[0]!==0x54374342) throw new Error(url+" の形式が違う");   // "BC7T", 幅, 高さ, 段数
  let w=h[1], e=h[2], o=16; const M=[]; for(let i=0;i<h[3];i++){ const n=Math.ceil(w/4)*Math.ceil(e/4)*16; M.push({data:new Uint8Array(b,o,n),width:w,height:e}); o+=n; w=Math.max(1,w>>1); e=Math.max(1,e>>1); }
  t.isCompressedTexture=true; t.mipmaps=M; t.image={width:h[1],height:h[2]}; t.format=THREE.RGBA_BPTC_Format; t.type=THREE.UnsignedByteType; t.flipY=false; t.generateMipmaps=false; t.minFilter=THREE.LinearMipmapLinearFilter; t.magFilter=THREE.LinearFilter;
  /* GPU へ送ったら手元の写しは捨てる。描き直しで捨てないよう印を付け (view.js の disposeScene)、描画が途切れたときは読み直す */
  t.pvKeep=true; this.kept.set(t,url); this.n++; t.onUpdate=()=>{ for(const m of M) m.data=null; t.mipmaps=[]; t.onUpdate=null; }; t.needsUpdate=true; return t; },
 /* .webp の代わりに .bc7 を読む。先に空の Texture を返し、読めたら ok(t)。だめなら .webp */
 load(path,q,ok,ng){ if(!this.on()) return new THREE.TextureLoader().load(path+".webp"+q,ok,undefined,ng);
  const t=new THREE.Texture(); this.fill(t,path+".bc7"+q).then(()=>{ if(ok) ok(t); },()=>{ new THREE.ImageLoader().load(path+".webp"+q,im=>{ t.image=im; t.needsUpdate=true; if(ok) ok(t); },undefined,ng); }); return t; }
};
