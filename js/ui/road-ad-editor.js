"use strict";
// 選択した画像は縮小して端末にだけ保存する。レース設定や走行ログに画像を含めない。
const RoadAdEditor={
 sync(){
  document.getElementById("road-ads-on").checked=P.roadAds;
  const edit=document.getElementById("road-ads-edit");
  edit.hidden=!P.roadAds;
  if(edit.hidden) edit.open=false;
 },
 status(text){ document.getElementById("road-ads-status").textContent=text; },
 async open(){
  this.status("ロゴを読み込んでいます…");
  try{ await RoadAds.load(); this.draw(); this.status(""); }
  catch(e){ this.status("ロゴを読み込めませんでした。通信を確認して開き直してください。"); }
 },
 draw(){
  const grid=document.getElementById("road-ads-grid");
  grid.replaceChildren();
  for(let i=0;i<RoadAds.count;i++){
   const slot=document.createElement("div"), button=document.createElement("button");
   button.type="button"; button.className="btn"+(RoadAds.saved[i]?" custom":"");
   button.setAttribute("aria-label","看板 "+(i+1)+" のロゴを変更");
   button.append(RoadAds.tile(RoadAds.map.image,i));
   button.onclick=()=>{
    if(this.busy) return;
    this.start=i;
    document.getElementById("road-ads-files").click();
   };
   slot.append(button);
   if(RoadAds.saved[i]){
    const reset=document.createElement("button");
    reset.type="button"; reset.textContent="元に戻す";
    reset.onclick=()=>{
     if(this.busy) return;
     const next={...RoadAds.saved};
     delete next[i];
     this.save(next,"元のロゴに戻しました");
    };
    slot.append(reset);
   }
   grid.append(slot);
  }
 },
 async resize(file){
  if(!["image/png","image/jpeg","image/webp"].includes(file.type)) throw Error();
  const url=URL.createObjectURL(file);
  try{
   const img=new Image(); img.src=url; await img.decode();
   const cv=RoadAds.tile(), c=cv.getContext("2d");
   c.fillStyle="#fff"; c.fillRect(0,0,cv.width,cv.height);
   const k=Math.min((cv.width-24)/img.width,(cv.height-12)/img.height);
   const w=img.width*k,h=img.height*k;
   c.drawImage(img,(cv.width-w)/2,(cv.height-h)/2,w,h);
   return cv.toDataURL("image/webp",.96);
  }finally{ URL.revokeObjectURL(url); }
 },
 async replace(input){
  const files=Array.from(input.files); input.value="";
  if(!files.length||this.busy) return;
  const start=this.start, limit=RoadAds.count-start;
  if(files.length>limit) return this.status("この枠からは最大"+limit+"枚まで選べます。");
  this.busy=true; this.status("画像を準備しています…");
  try{
   const next={...RoadAds.saved};
   for(let i=0;i<files.length;i++) next[start+i]=await this.resize(files[i]);
   await this.save(next,files.length+"枚のロゴを変更しました");
  }catch(e){ this.status("画像を読み込めませんでした。変更はありません。"); }
  finally{ this.busy=false; }
 },
 async save(next,message){
  this.busy=true;
  try{
   const atlas=await RoadAds.compose(next);
   if(Object.keys(next).length) localStorage.setItem(RoadAds.key,JSON.stringify(next));
   else localStorage.removeItem(RoadAds.key);
   RoadAds.apply(atlas,next); this.draw(); this.status(message);
  }catch(e){ this.status("保存できませんでした。ブラウザの空き容量や設定を確認してください。"); }
  finally{ this.busy=false; }
 }
};
