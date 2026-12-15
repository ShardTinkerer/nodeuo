import { Assets, Container, Graphics, Sprite } from 'pixi.js';
import { bus } from '../core/event-bus.js';
import { Label } from './controls/label.js';
import { CroppedText } from './controls/cropped-text.js';
import { ResizePic } from './controls/resize-pic.js';
import { CheckerTrans } from './controls/checker-trans.js';
import { profile } from '../managers/profile-manager.js';
import { themeFor } from './voyage.js';
import { atmosphere } from '../renderer/atmosphere-settings.js';

const PLATE = 0x53474c53;
const sizes = new Map([
  [PLATE,[500,350,'Silverglass']],
  [PLATE+1,[484,303,'Silverglass studio']],
  [PLATE+2,[490,238,'Silverglass invitation']],
]);

function diamond(g,x,y,w,h,fill) {
  g.poly([x-w,y,x,y-h,x+w,y,x,y+h],true).fill(fill);
}

// Each dot is a visible UO label, sampled at a quarter-second interval.
// Render the same ordered points as a moving constellation. No world actors
// are created during playback, even when the subject is still on screen.
function trace(layer, points, brass, accent, animated) {
  const net = layer.addChild(new Graphics());
  for (let i=-6; i<=6; i+=3) {
    for (const sign of [-1,1]) {
      net.moveTo(365+6*(i-7),249+3*sign*(i+7)).lineTo(365+6*(i+7),249+3*sign*(i-7));
    }
  }
  net.stroke({color:brass,alpha:.14,width:1});
  if (points.length !== 25) {
    for (let i=0; i<10; i++) {
      const t = i*Math.PI/5;
      diamond(net,365+54*Math.cos(t),249+22*Math.sin(t),2,3,{color:brass,alpha:.65});
    }
    net.circle(365,249,15).stroke({color:brass,width:1.5});
    net.circle(365,249,12).stroke({color:brass,width:1,alpha:.46});
    diamond(net,365,249,5,9,accent);
    return;
  }
  for (let i=0; i<points.length; i++) {
    const {x,y}=points[i];
    if (i===0) net.moveTo(x,y);
    else net.lineTo(x,y);
  }
  net.stroke({color:accent,width:1.6,alpha:.7});
  for (const {x,y} of points) {
    net.circle(x,y,1.3).fill(brass);
  }
  const cursor = layer.addChild(new Graphics());
  for (const radius of [10,7,5]) cursor.circle(0,0,radius).fill({color:accent,alpha:.13});
  diamond(cursor,0,0,3.8,5,0xffefbf);
  const position = time => {
    const frame = (time%6600)/250;
    const i = Math.min(23,Math.floor(frame)), t = Math.min(1,frame-i);
    const a=points[i], b=points[i+1];
    cursor.position.set(a.x+t*(b.x-a.x),a.y+t*(b.y-a.y));
  };
  position(6000);
  return animated ? position : null;
}

function illuminate(gump, layer, info, brass, accent, steps) {
  const portrait = info.textLines[1] !== 'Landscape';
  const animated = atmosphere().id !== 'classic' && !profile.get('ui.reducedMotion');
  const back = layer.addChild(new Graphics());
  back.roundRect(16,16,230,318,5).fill(0x040608).stroke({color:brass,width:1.3});
  const art = layer.addChild(new Container());
  const mask = layer.addChild(new Graphics().roundRect(21,21,220,308,3).fill(0xffffff));
  art.mask = mask;
  const token = gump.captureAsyncGeneration();
  const id = portrait ? (steps.length ? 'astral-archive' : 'gallery-at-dusk') : 'valley-at-dawn';
  Assets.load('/custom/ui/'+id+'.webp').then(texture => {
    if (!texture || texture.destroyed || !gump.asyncGenerationValid(token) || art.destroyed) return;
    const image=art.addChild(new Sprite(texture));
    image.scale.set(Math.max(220/texture.width,308/texture.height));
    image.position.set(131-image.width/2,175-image.height/2);
    image.alpha = portrait ? .53 : .74;
  }).catch(()=>{ /* The plate is also readable over plain black. */ });

  const gold = layer.addChild(new Graphics());
  gold.roundRect(21,21,220,308,3).stroke({color:brass,width:1,alpha:.65});
  for (const x of [21,241]) for (const y of [21,329]) diamond(gold,x,y,4,4,brass);
  gold.moveTo(265,41).lineTo(468,41).moveTo(265,287).lineTo(468,287)
    .stroke({color:brass,width:1,alpha:.55});
  diamond(gold,365,41,7,4,brass);
  if (portrait) {
    gold.ellipse(132,293,75,10).fill({color:0x030409,alpha:.72}).stroke({color:brass,width:1,alpha:.68});
    gold.ellipse(132,293,69,9).stroke({color:brass,width:.8,alpha:.55});
  } else {
    gold.poly([131,68,241,178,131,288,21,178],true).fill({color:0x16465b,alpha:.85});
    gold.poly([131,60,244,174,131,288,18,174],true).stroke({color:brass,width:1.6});
  }
  const play = trace(layer,steps,brass,accent,animated);
  if (info.textLines[8]==='Replay on site') {
    gold.roundRect(17,301,357,25,4).fill({color:0x041116,alpha:.93}).stroke({color:brass,width:1,alpha:.6});
  }
  if (!animated) return;
  const sparks = [];
  for (let i=0;i<14;i++) {
    const spark = layer.addChild(new Graphics());
    diamond(spark,0,0,1.3,2,i%3 ? 0xffe6a8 : accent);
    sparks.push(spark);
  }
  const start = performance.now();
  let next = 0;
  const off = bus.on('frame:tick',now=>{
    if (now<next || !layer.visible || !gump.node.visible) return;
    next=now+40;
    const time = Math.max(0,now-start);
    play?.(time);
    for (let i=0;i<sparks.length;i++) {
      const spark = sparks[i], t = ((time*(i%3+2)*.000036+i*.311)%1);
      spark.position.set(40+(i*61)%181+7*Math.sin(t*7+i),306-t*268);
      spark.alpha = .8*Math.sin(t*Math.PI);
    }
  });
  layer.once('destroyed',off);
}

export function decorateSilverglass(gump,info) {
  const entry = sizes.get(info.gumpSerial);
  if (!entry || profile.get('ui.illustratedGumps')===false) return;
  const [w,h,title] = entry;
  const [back,checker] = gump.children;
  if (info.textLines?.[0]!==title || !(back instanceof ResizePic) || !(checker instanceof CheckerTrans)
    || back.x || back.y || back.gumpId!==5054 || back.width!==w || back.height!==h) return;
  const [ink,brass,accent,panel] = themeFor(profile.get('ui.theme'));
  const layer = new Container({label:'Silverglass',eventMode:'none'});
  gump.node.addChildAt(layer,gump.node.getChildIndex(checker.node)+1);
  const frame = layer.addChild(new Graphics());
  frame.roundRect(1,1,w-2,h-2,8).fill(ink).stroke({color:brass,width:1.5});
  frame.roundRect(6,6,w-12,h-12,5).fill(panel).stroke({color:brass,width:1,alpha:.4});
  const plate = info.gumpSerial===PLATE;
  const dots = [];
  for (const c of gump.children) {
    const label = c instanceof Label ? c : c instanceof CroppedText ? c._label : null;
    if (!label) continue;
    if (plate && c.y>=197 && c.y<=281 && c.x>=278 && c.x<=446 && label._cachedText==='·') {
      dots.push({x:c.x+3,y:c.y+10,control:c});
      continue;
    }
    if (label._cachedText===title) {
      label.setHue(0xffe3a9);
      label.setTypography(19,700);
    } else label.setHue(plate && c.y===146 ? accent : 0xf3ebdb);
  }
  if (dots.length===25) for (const {control} of dots) control.node.visible=false;
  if (plate) illuminate(gump,layer,info,brass,accent,dots);
  else frame.moveTo(24,44).lineTo(w-24,44).stroke({color:brass,width:1,alpha:.51});
}
