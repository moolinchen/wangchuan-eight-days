// 独立的逐笔演出，不写游戏状态。字形路径保持原样，按中线逐笔揭示。
export class PoemWriter {
  constructor(root, data, onDone) { this.root=root;this.data=data;this.onDone=onDone;this.frame=0;this.paused=false;this.elapsed=0;this.items=[]; }
  stop(){cancelAnimationFrame(this.frame);this.items=[];this.paused=false;}
  start(lines){
    this.stop();this.elapsed=0;this.root.replaceChildren();let clock=0, serial=0;
    const ns='http://www.w3.org/2000/svg';
    const node=(tag,attrs)=>{const n=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));return n};
    const long=lines.length>4;for(const line of lines){
      const column=document.createElement('div');column.className='poem-column';this.root.append(column);
      for(const char of line){
        const d=this.data[char],svg=node('svg',{viewBox:'0 0 1024 1024',class:'hanzi','aria-label':char});column.append(svg);
        const defs=node('defs',{}),g=node('g',{transform:'scale(1,-1) translate(0,-900)'});svg.append(defs,g);
        const lengths=d.medians.map(m=>m.slice(1).reduce((a,p,i)=>a+Math.hypot(p[0]-m[i][0],p[1]-m[i][1]),0));
        const total=lengths.reduce((a,b)=>a+b,0);
        for(let i=0;i<d.strokes.length;i++){
          const id='ink-'+(++serial),mask=node('mask',{id,maskUnits:'userSpaceOnUse',x:-100,y:-200,width:1300,height:1400});
          const median=d.medians[i],path=node('path',{d:median.map((p,j)=>(j?'L':'M')+p.join(' ')).join(' '),fill:'none',stroke:'white','stroke-width':170,'stroke-linecap':'round','stroke-linejoin':'round'});
          mask.append(path);defs.append(mask);g.append(node('path',{d:d.strokes[i],fill:'#243b30',mask:`url(#${id})`}));
          const length=path.getTotalLength()+1;path.style.strokeDasharray=`${length} ${length}`;path.style.strokeDashoffset=length;
          const duration=(long?.32:.52)*lengths[i]/total;this.items.push({path,length,start:clock,duration});clock+=duration;
        }
        clock+=long?.07:.1;
      }
      clock+=long?.2:.3;
    }
    this.duration=clock;this.last=performance.now();
    if(matchMedia('(prefers-reduced-motion:reduce)').matches){this.finish();return;}
    this.tick();
  }
  tick(){const now=performance.now();if(!this.paused)this.elapsed+=(now-this.last)/1000;this.last=now;this.paint();if(this.elapsed<this.duration)this.frame=requestAnimationFrame(()=>this.tick());else this.onDone?.();}
  paint(){for(const s of this.items){const p=Math.max(0,Math.min(1,(this.elapsed-s.start)/s.duration));s.path.style.strokeDashoffset=s.length*(1-p);}}
  toggle(){if(this.elapsed>=this.duration)return false;this.paused=!this.paused;this.last=performance.now();return this.paused;}
  finish(){cancelAnimationFrame(this.frame);this.paused=false;this.elapsed=this.duration;this.paint();this.onDone?.();}
}

// 原创短曲，固定随机种子拨弦物理合成；非古琴实录。
export class SceneSound {
  constructor(){this.on=false;this.ctx=null;this.sources=[];this.ambient=null;this.seed=8871;}
  async enable(){this.ctx ||= new (window.AudioContext||window.webkitAudioContext)();await this.ctx.resume();this.on=true;this.ambience();}
  mute(){this.on=false;this.stop();if(this.ctx)this.ctx.suspend();}
  stop(){for(const s of this.sources){try{s.stop()}catch{}}this.sources=[];}
  random(){this.seed=(this.seed*1664525+1013904223)>>>0;return this.seed/4294967296;}
  pluck(freq,at=0,amp=.14){
    if(!this.on)return;const c=this.ctx,sr=c.sampleRate,len=Math.floor(sr/freq),ring=Float32Array.from({length:len},()=>this.random()*2-1),buffer=c.createBuffer(1,sr*3,sr),out=buffer.getChannelData(0);
    for(let i=0;i<out.length;i++){const k=i%len;out[i]=ring[k]*amp;ring[k]=.497*(ring[k]+ring[(k+1)%len]);}
    const src=c.createBufferSource(),gain=c.createGain();src.buffer=buffer;src.connect(gain);gain.connect(c.destination);gain.gain.value=.6;src.start(c.currentTime+at);this.sources.push(src);src.onended=()=>this.sources=this.sources.filter(x=>x!==src);
  }
  phrase(offset=0,theme='P02'){if(!this.on)return;this.stop();
    // D 宫五声主题，两次呼吸；与约13秒的全文题写相伴。
    const bamboo=[[0,146.83],[.75,220],[1.6,293.66],[2.5,329.63],[3.4,440],[4.6,329.63],[5.4,293.66],[6.8,220],[7.6,293.66],[8.4,329.63],[9.4,293.66],[10.8,220],[11.8,146.83]];
    const river=[[0,110],[1,146.83],[2.2,220],[3.5,293.66],[4.7,329.63],[6,293.66],[7.4,220],[9,146.83],[10.5,220],[12,293.66],[13.4,220],[14.7,146.83],[16,110]];const score=theme==='P11'?river:bamboo;for(const [t,f]of score)if(t>=offset)this.pluck(f,t-offset,.16);
  }
  ambience(){if(this.ambient||!this.on)return;const c=this.ctx,b=c.createBuffer(1,c.sampleRate*4,c.sampleRate),a=b.getChannelData(0);let v=0;for(let i=0;i<a.length;i++){v=(v+this.random()*.04-.02)*.98;a[i]=v*.08;}const s=c.createBufferSource(),f=c.createBiquadFilter();s.buffer=b;s.loop=true;f.type='lowpass';f.frequency.value=500;s.connect(f);f.connect(c.destination);s.start();this.ambient=s;}
  async pause(){if(this.ctx&&this.on)await this.ctx.suspend();}
  async resume(){if(this.ctx&&this.on)await this.ctx.resume();}
}
