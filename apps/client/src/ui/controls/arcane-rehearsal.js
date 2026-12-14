// This rehearsal owns no world entities and emits no gameplay events. All
// graphics are looked up in the same asset set used by the world renderer.
import { Graphics, Sprite, Texture } from 'pixi.js';
import { assets } from '../../assets/asset-manager.js';
import { applyHueTo } from '../../renderer/hue-filter.js';
import { Control } from '../control.js';
import { Button, ButtonAction } from './button.js';
import { Label } from './label.js';

const effects = { Flare:0x376a, Spark:0x36bd, Mist:0x3728, Vortex:0x373a, Embers:0x3709 };
const colors = { Natural:0, Amber:53, Jade:89, Frost:1154, Ember:37, Moon:1153 };
const lengths = { '0.4 s':8, '0.75 s':15, '1.2 s':24, '2 s':40 };
const choices = values => Object.fromEntries(values.map(v=>[v[0].toUpperCase()+v.slice(1),v]));

export class ArcaneRehearsal extends Control {
  constructor(design, config, onClose) {
    super();
    this.setSize(542,438);
    this.patterns = design.forms;
    this.value = { form:'aura', duration:15, blend:'natural', ...config };
    this.reduced = !!globalThis.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches;
    const field = new Graphics();
    field.roundRect(0,0,542,438,5).fill(0x0b1621).stroke({color:0x695e48,width:1});
    for (let i=10;i>0;i--) {
      field.ellipse(271,102,17*i,8*i).fill({color:0x28625c,alpha:0.065});
    }
    for (const radius of [54,89,96,134]) {
      field.ellipse(271,102,radius,radius/2).stroke({color:0xf9cd89,width:1,alpha:0.45});
    }
    for (let i=0;i<32;i++) {
      const a=i*Math.PI/16, x=Math.cos(a), y=Math.sin(a)/2;
      const length = i%4===0 ? 105 : 99;
      field.moveTo(271+89*x,102+89*y).lineTo(271+length*x,102+length*y)
        .stroke({color:0xffe3b1,width:1.2,alpha:0.55});
    }
    field.moveTo(175,102).lineTo(271,54).lineTo(367,102).lineTo(271,150)
      .closePath().stroke({color:0x9fe5ca,alpha:.6,width:1.3});
    this.node.addChild(field);
    this.markers = new Graphics();
    this.node.addChild(this.markers);
    this.points = Array.from({length:8},()=>{
      const sprite = new Sprite(Texture.EMPTY);
      sprite.anchor.set(.5);
      this.node.addChild(sprite);
      return sprite;
    });
    const label=(title,x,y,hue=0xe6ca8c)=>{
      const row=new Label(title,{fontSize:12,hue,stroke:true});
      row.setPosition(x,y);this.add(row);
      return row;
    };
    const button=(title,x,y,width,fn)=>{
      const b=new Button({label:title,flat:true,action:ButtonAction.Activate,width,height:24});
      b.setPosition(x,y);b.onClick=fn;this.add(b);return b;
    };
    label('Local rehearsal',14,12);
    this.status=label('',14,181,0xacebdd);
    this.pickers=[];
    const group=(key,title,values,y)=>{
      label(title,14,y+3);
      const entries=Object.entries(values);
      const width=Math.floor(438/entries.length);
      entries.forEach(([text,value],i)=>{
        const b=button(text,90+i*width,y,width-5,()=>{
          this.value[key]=value;
          this.refresh();
        });
        this.pickers.push({key,value,b});
      });
    };
    group('graphic','Effect',effects,207);
    group('hue','Hue',colors,240);
    group('form','Pattern',choices(['aura','cross','diamond','halo']),273);
    group('blend','Light',choices(['natural','glow','mist']),306);
    group('duration','Duration',lengths,339);
    label('No mana or cooldown',14,394,0xaec9ce);
    button('Cancel',287,389,93,()=>onClose(null));
    button('Use this effect',389,389,135,()=>onClose(this.value)).selected=true;
    this.refresh();
  }

  refresh() {
    this.beginAsyncGeneration();
    const { graphic, form, hue, duration, blend } = this.value;
    for (const {key,value,b} of this.pickers) b.selected=this.value[key]===value;
    const offsets=this.patterns?.[form] ?? [[0,0]];
    this.markers.clear();
    this.points.forEach((sprite,i)=>{
      sprite.visible=false;
      if (!offsets[i]) return;
      const [x,y]=offsets[i];
      sprite.position.set(271+(x-y)*34,102+(x+y)*17);
      this.markers.circle(sprite.x,sprite.y,4).fill(0xe4c38b);
      if (assets.huesTexture && assets.huesMeta) {
        applyHueTo(sprite,hue,hue?1:0,assets.huesTexture,assets.huesMeta.count);
      }
      sprite.blendMode=blend==='natural'?'normal':'screen';
      sprite.alpha=blend==='mist'?.45:1;
    });
    this.info=`Effect 0x${graphic.toString(16)}   ·   Hue ${hue}   ·   ${duration*50} ms   ·   ${offsets.length} lights`;
    this.status.setText(this.info);
    this.start=performance.now();
    this.lastGraphic=null;
    this.waiting=false;
    this.unavailable=false;
    this.nextFrame=0;
    this.tick();
  }

  tick() {
    const now=performance.now();
    if (this.waiting||this.unavailable||now<this.nextFrame) return;
    this.nextFrame=now+40;
    const {duration,graphic,form}=this.value;
    const elapsed=this.reduced?0:(now-this.start)%(duration*50+350);
    if (elapsed>=duration*50) {
      for (const sprite of this.points) sprite.visible=false;
      this.lastGraphic=null;
      return;
    }
    const frame=assets.currentAnimatedGraphic?.(graphic,elapsed)??graphic;
    if (frame===this.lastGraphic) return;
    this.lastGraphic=frame;
    const generation=this.captureAsyncGeneration();
    const display=texture=>{
      if (!this.asyncGenerationValid(generation)) return;
      this.waiting=false;
      if (!texture||texture===Texture.EMPTY) {
        this.status.setText('Art unavailable locally · showing light positions only.');
        this.unavailable=true;
        return;
      }
      const count=this.patterns[form]?.length??1;
      this.points.forEach((sprite,i)=>{
        if (i>=count) return;
        sprite.texture=texture;
        sprite.scale.set(Math.min(1.6,(count>1?84:132)/Math.max(texture.width,texture.height,1)));
        sprite.visible=true;
      });
    };
    const cached=assets.staticTextureSync?.(frame);
    if (cached) display(cached);
    else {
      this.waiting=true;
      assets.staticTexture(frame).then(display,()=>display(null));
    }
  }
}
