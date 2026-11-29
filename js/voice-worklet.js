"use strict";
/* 声の無線: マイクの音を 16 kHz・16 bit に落とし、約 100 ms (1600 標本) ごとに送り元へ渡す (js/voice.js の Voice.micUp が読み込む) */
class VoxTap extends AudioWorkletProcessor{ constructor(){ super(); this.buf=new Int16Array(1600); this.n=0; this.acc=0; this.sum=0; this.cnt=0; this.on=false; this.port.onmessage=(e)=>{ this.on=e.data; if(!this.on) this.n=0; }; }
  process(inp){ const ch=inp[0]&&inp[0][0]; if(!ch||!this.on) return true; const step=sampleRate/16000;
   for(let i=0;i<ch.length;i++){ this.sum+=ch[i]; this.cnt++; this.acc+=1; if(this.acc>=step){ this.acc-=step; const v=Math.max(-1,Math.min(1,this.sum/this.cnt)); this.sum=0; this.cnt=0;
     this.buf[this.n++]=v*32767; if(this.n>=1600){ this.port.postMessage(this.buf.slice(0).buffer,[]); this.n=0; } } } return true; } }
registerProcessor("vox-tap",VoxTap);
