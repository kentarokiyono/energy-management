"use strict";
/* ============ 色味 (設定: 写実 / ゲーム) ============
 写実: 2025 年に走った時の車載映像の色に寄せる (くすんだ赤茶の土・麦わら色の草・明るい空・白い地平線・灰色の路面)。
 ゲーム: 鮮やかで明暗の強い、これまでの色。
 形 (木・草の生え方・路面のひび) はどちらも同じ。風・走行の計算には使わない (biome の cov・town は変えない) */
const Look={
 /* 写実の [土, 草の地面]。町の芝生・庭 (urban) は元の色のまま */
 REAL:{ topend:[0x7c5c46,0xa8946c], savanna:[0x86644e,0xb8a578], barkly:[0x957058,0xcdbb92], central:[0x966a52,0xbfad84], alice:[0x946650,0xb9a880],
  south_nt:[0x9a6a52,0xb4a47e], sa_north:[0x947060,0xaa9f84], gibber:[0x957364,0xa39a82], saltbush:[0x98786a,0x909582], pt_augusta:[0x967a64,0x8c9278], farm:[0x8a7050,0x93965c] },
 real(){ return P.look!=="game"; },
 game:null,
 apply(renderer){
  if(!this.game) this.game=new Map(BIOMES.map(b=>[b.id,[b.soil,b.veg]]));
  const real=this.real();
  for(const b of BIOMES) [b.soil,b.veg]=real&&this.REAL[b.id]||this.game.get(b.id);
  // 色調の切り替え: 全部の材質に届く露出の値の符号で伝える (負 = 写実)。js/render/materials.js の gradeCol
  if(renderer) renderer.toneMappingExposure=real? -1.0 : 0.92;
  this.u.value=real?1:0;
 },
 /* 葉・枯れ草の色。写実: ユーカリやソルトブッシュの粉をふいたような灰緑、白っぽい麦わら色 */
 _c:new THREE.Color(), _t:new THREE.Color(),
 _mix(hex,to,k){ return this.real()? this._c.setHex(hex).lerp(this._t.setHex(to),k).getHex() : hex; },
 leaf(hex){ return this._mix(hex,0xa9a68c,PHOTO.use()? .5 : .28); },
 bush(hex){ return this._mix(hex,0x7d785f,.55); },
 straw(hex){ return this._mix(hex,0xdccb9f,.55); },
 hill(hex){ return this._mix(hex,0x857a6c,.6); },
 rock(hex){ return this._mix(hex,0x8f7c6c,.5); },
 u:{value:1},          // 路面・空のシェーダー用
 /* 空の明るさの倍率 (線形)。写実は昼の空を明るくし、地平線を白く寄せる */
 SKY:3.1, HOR:[0.72,0.84,0.92],
 sky(top,hor,k){ if(!this.real()||!(k>0)) return;
  const g=Math.pow(1+(this.SKY-1)*k,1/2.2);
  top.r=Math.min(1,top.r*g); top.g=Math.min(1,top.g*g); top.b=Math.min(1,top.b*g);
  hor.r+=(this.HOR[0]-hor.r)*.8*k; hor.g+=(this.HOR[1]-hor.g)*.8*k; hor.b+=(this.HOR[2]-hor.b)*.8*k; },
};
