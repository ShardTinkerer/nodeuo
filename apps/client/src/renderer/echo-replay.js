import { Container, Graphics } from 'pixi.js';
import { bus } from '../core/event-bus.js';
import { world } from '../world/world.js';
import { profile } from '../managers/profile-manager.js';
import { AnimatedCharacterFrame } from '../ui/controls/animated-character-frame.js';
import { Action } from './mobile-animation.js';
import { depthKey, LAYER_MOBILE, worldToScreenX, worldToScreenY } from './iso.js';

const marks = new Map([
  ['spell',[Action.Cast,0xa48bff]], ['strike',[Action.Attack,0xffb874]],
  ['injury',[Action.GetHit,0xff7c73]], ['victory',[Action.Cast,0xf6d894]],
  ['craft',[Action.Fidget,0xe6a66b]], ['practice',[Action.Attack,0x93d4fe]],
  ['music',[Action.Fidget,0x78edc9]],
]);
const range=(n,min,max)=>Number.isInteger(n) && n>=min && n<=max;
const tuple=(v,n)=>Array.isArray(v) && v.length===n;
export function validEcho(clip) {
  return clip && tuple(clip.origin,4) && range(clip.origin[0],0,255) &&
    range(clip.origin[1],0,65535) && range(clip.origin[2],0,65535) && range(clip.origin[3],-128,127)
    && [400,401,605,606,666,667].includes(clip.body) && range(clip.hue,0,16383)
    && tuple(clip.steps,25) && clip.steps.every(s=>tuple(s,2) && s.every(n=>range(n,-7,7)))
    && tuple(clip.poses,25) && clip.poses.every(s=>tuple(s,2) && range(s[0],-12,12) && range(s[1],0,7))
    && Array.isArray(clip.outfit) && clip.outfit.length<=23 && clip.outfit.every(e=>tuple(e,3)
      && range(e[0],1,24) && e[0]!==21 && range(e[1],1,65535) && range(e[2],0,16383))
    && Array.isArray(clip.events) && clip.events.length<=12 &&
      clip.events.every(e=>tuple(e,2) && range(e[0],0,24) && marks.has(e[1]));
}

export function sampleEcho(clip,ms) {
  const phase=Math.min(24,Math.max(0,ms/250));
  const i=Math.min(23,Math.floor(phase)), t=phase-i;
  const a=clip.steps[i], b=clip.steps[i+1];
  const p=clip.poses[i], q=clip.poses[i+1];
  const [,x,y,z]=clip.origin;
  const distance=Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]));
  let mark;
  for (const e of clip.events) if (e[0]<=phase && phase-e[0]<2) mark=e;
  return {x:x+a[0]+t*(b[0]-a[0]),y:y+a[1]+t*(b[1]-a[1]),z:z+p[0]+t*(q[0]-p[0]),
    dir:t<.5?p[1]:q[1],action:mark ? marks.get(mark[1])[0] : distance>1 ? Action.Run : distance ? Action.Walk : Action.Idle,
    color:mark ? marks.get(mark[1])[1] : 0x96edff, mark:mark?.[1], pulse:mark ? (phase-mark[0])/2 : 0};
}

function atSite(origin){
  const [map,x,y,z]=origin;
  const p=world.player;
  return p && (p.map ?? world.mapId)===map && Math.abs(z-p.z)<=12 &&
    Math.max(Math.abs(x-p.x),Math.abs(y-p.y))<=6;
}

// One non-interactive, locally rendered actor. The clip never enters world
// indexes, pathfinding, audio footsteps, combat, or a target cursor.
export class EchoReplay {
  constructor(parent) {
    this.parent=parent;
    this.off=bus.on('nodeuo:channel:nodeuo.silverglass',({payload})=>this.start(payload));
  }
  start(clip) {
    if (!validEcho(clip) || !atSite(clip.origin)) return;
    this.stop();
    this.clip=clip;
    this.startTime=performance.now();
    const equipment=clip.outfit.map(([layer,itemId,hue])=>({layer,itemId,hue}));
    this.node=this.parent.addChild(new Container({eventMode:'none',label:'Silverglass echo'}));
    this.ring=this.node.addChild(new Graphics());
    this.figure=new AnimatedCharacterFrame({
      width:0, height:24, drawFrame:false, showFallback:false, spectral:true,
      body:clip.body, hue:clip.hue, equipment, scale:1,
    });
    this.node.addChild(this.figure.node);
    this.figure.node.alpha=.82;
    this.reduced=profile.get('ui.reducedMotion') || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    this.next=0;
    this.tick(this.startTime);
  }
  tick(now) {
    if (!this.node || now<this.next) return;
    const time=now-this.startTime;
    if (time>=6430 || !atSite(this.clip.origin)) return this.stop();
    this.next=now+(this.reduced ? 250 : 30);
    const sample=sampleEcho(this.clip,time);
    const {x,y,z,color,mark,pulse}=sample;
    this.node.position.set(Math.round(worldToScreenX(x,y)),Math.round(worldToScreenY(x,y,z))-3);
    this.node.zIndex=depthKey(Math.round(x),Math.round(y),Math.round(z),LAYER_MOBILE)+.2;
    this.node.alpha=this.reduced?1:Math.max(0,Math.min(1,time/290,(6430-time)/510));
    this.figure.setPose(sample.dir,this.reduced ? Action.Idle : sample.action);
    const g=this.ring;
    g.clear();
    g.ellipse(0,0,18,8).fill({color,alpha:.14}).stroke({color,alpha:.68,width:1});
    for(let i=1;i<=3;i++) g.ellipse(0,-29,7+i*5,17+i*8).fill({color,alpha:.08});
    if (mark) {
      const r=this.reduced?26:18+24*pulse;
      g.ellipse(0,0,r,r*.49).stroke({color,alpha:1-pulse,width:1.75});
      if (mark==='spell' || mark==='victory') {
        for(let i=0;i<6;i++) {
          const t=i*Math.PI/3+pulse;
          g.moveTo(23*Math.cos(t),-41+23*Math.sin(t)).lineTo(23*Math.cos(t+2.094),-41+23*Math.sin(t+2.094));
        }
        g.stroke({color,alpha:.75,width:1});
      }
    }
    for (let i=0;i<10;i++) {
      const t=(i*.373+(this.reduced?0:time/1370))%1;
      const offset=mark && mark!=='music' ? 23 : 14;
      const x=Math.cos(i*8+t*4)*offset, y=-67*t;
      g.circle(x,y,mark ? 1.65 : 1.2).fill({color,alpha:Math.sin(t*Math.PI)});
      if (mark==='music') g.moveTo(x+1.5,y).lineTo(x+1.5,y-7).lineTo(x+5,y-6).stroke({color,width:1.3});
    }
  }
  stop(){
    this.figure?.dispose();
    this.node?.destroy({children:true});
    this.figure=this.node=this.ring=this.clip=null;
  }
  destroy(){this.off();this.stop();}
}
