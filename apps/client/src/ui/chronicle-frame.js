import { Assets, Container, FillGradient, Graphics, Sprite } from 'pixi.js';
import { Label } from './controls/label.js';
import { CroppedText } from './controls/cropped-text.js';
import { ResizePic } from './controls/resize-pic.js';
import { CheckerTrans } from './controls/checker-trans.js';
import { lighthouseScene, themeFor } from './voyage.js';
import { profile } from '../managers/profile-manager.js';

// Only our standard chronicles use this skin. A shard override with a
// different background or size keeps its authored layout and appearance.
const volumes = new Map([
  [0x56455350,[520,434,74,'vesper-night']],
  [0x43495649,[542,438,74,'seven-ports']],
  [0x57415946,[590,456,49,'noticeboard']],
  [0x414d4252,[535,430,51,'vesper-dawn']],
  [0x4b494e53,[562,458,78,'mentor']],
]);
let shade;
export function decorateChronicle(gump,info) {
  const volume = volumes.get(info.gumpSerial);
  if (!volume || profile.get('ui.illustratedGumps') === false) return;
  const [w,h,header,art] = volume;
  const [back,checker] = gump.children;
  if (!(back instanceof ResizePic) || back.width !== w || back.height !== h ||
    back.x || back.y || back.gumpId !== 5054 || !(checker instanceof CheckerTrans)) return;
  const [ink,brass,accent,panel] = themeFor(profile.get('ui.theme'));
  const layer = new Container();
  layer.eventMode = 'none';
  gump.node.addChildAt(layer,gump.node.getChildIndex(checker.node)+1);
  const base = layer.addChild(new Graphics());
  base.roundRect(1,1,w-2,h-2,8).fill(0x04090c).stroke({color:brass,width:1.6});
  base.roundRect(5,5,w-10,h-10,6).fill(ink).stroke({color:brass,alpha:.4,width:1});
  base.roundRect(9,9,w-18,header-10,4).fill(panel);
  const artLayer = layer.addChild(new Container());
  const mask = layer.addChild(new Graphics().roundRect(9,9,w-18,header-10,4).fill(0xffffff));
  artLayer.mask = mask;
  const trim = layer.addChild(new Graphics());
  shade ??= new FillGradient({type:'linear',start:{x:0,y:0},end:{x:1,y:0},colorStops:[
    {offset:0,color:'#06101afa'},{offset:.43,color:'#05101ad9'},{offset:1,color:'#07182529'},
  ]});
  trim.roundRect(9,9,w-18,header-10,4).fill(shade);
  for (const y of [header, h-66]) {
    trim.moveTo(20,y).lineTo(w-20,y).stroke({color:brass,alpha:.54,width:1});
    trim.poly([w/2-5,y,w/2,y-3,w/2+5,y,w/2,y+3],true).fill(brass);
  }
  for (const child of gump.children) {
    const label = child instanceof CroppedText ? child._label : child instanceof Label ? child : null;
    if (!label) continue;
    if (child.y < 35) {
      label.setHue(0xffe6af);
      if (child.x === 24 && label.width < w*.69) label.setTypography(17,700);
    } else if (child.y < header) label.setHue(accent);
    else label.setHue(child.y >= h-60 ? 0xf2d6a5 : 0xe9edec);
  }
  const token = gump.captureAsyncGeneration();
  const id = lighthouseScene(info) ?? art;
  Assets.load('/custom/ui/' + id + '.webp').then(texture => {
    if (!texture || texture.destroyed || !gump.asyncGenerationValid(token) || artLayer.destroyed) return;
    const image = artLayer.addChild(new Sprite(texture));
    image.scale.set((w-18)/texture.width);
    image.x = 9;
    image.y = 9 - (image.height - header + 10) * (id.startsWith('vesper') ? .14 : .37);
  }).catch(()=>{ /* The underlying header remains readable while offline. */ });
}
