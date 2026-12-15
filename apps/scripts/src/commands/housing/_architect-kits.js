import { itemBySerial } from '../../_entities.js';
import { createItem } from '../../_items.js';
import { consumeOne } from '../../items/scripts/_shared/consume.js';

const isDoor=form=>form==='lock'||form==='shelf';
export const kitOf=item=>item?.letter?.mode==='mechanism' && item.letter.kit?.version===1 ? item.letter.kit : null;
export const planOf=item=>item?.letter?.mode==='plan' && item.letter.signedAt ? item.letter.plan : null;

// Compile a kit with local socket indices only. Importing must not resurrect
// an old password, trial solution, memory image, friend list or source ID.
export function makeKit(home,slots) {
  if (!slots.length || slots.length>4 || slots.some(n=>!Number.isInteger(n) || n<1 || n>8)
    || new Set(slots).size!==slots.length) throw Error('Choose 1–4 different slots. Example: [architect kit 1 3');
  const indices=new Map(), sockets=[];
  const socket=(serial,kind,label)=>{
    if (!indices.has(serial)) {
      if (sockets.length>=12) throw Error('An installation can use at most twelve distinct fixtures.');
      indices.set(serial,sockets.length);
      sockets.push({kind,label});
    }
    return indices.get(serial);
  };
  const rules=slots.map((n,i)=>{
    const source=home.wards?.[n-1];
    if (!source?.enabled || source.trial || source.after) throw Error('Choose active mechanisms without personal trials or seals.');
    const {name,effect,form,hue,when,start,end,radius,trigger,targets,exhibits,camera,radiusTiles,passage}=source;
    const label='Part '+(i+1)+' · '+form+' · ';
    const rule={name,effect,form,hue,when,start,end,radius,
      targets:targets.map((id,k)=>socket(id,isDoor(form)?'door':'decoration',label+'target '+(k+1)))};
    if (trigger) rule.trigger={type:trigger.type,seconds:trigger.seconds,voices:trigger.voices,
      anchor:socket(trigger.anchor,'decoration',label+'sensor')};
    if (exhibits) rule.exhibits=exhibits.map((id,k)=>socket(id,'decoration',label+(id===camera?'centre':'exhibit '+(k+1))));
    if (camera) {rule.camera=indices.get(camera);rule.radiusTiles=radiusTiles;}
    if (passage) rule.passage=socket(passage,'decoration',label+'arrival marker');
    return rule;
  });
  return {version:1,rules,sockets};
}

function connectKit(kit,links,phrase) {
  return kit.rules.map(source=>{
    const rule={...source,enabled:true,guests:[],list:'owners',audience:source.effect==='veil'?'outsiders':'invited',
      targets:source.targets.map(i=>links[i])};
    if (rule.trigger) {
      const t=rule.trigger={...rule.trigger,anchor:links[rule.trigger.anchor]};
      if (t.type==='phrase') t.value=phrase;
      if (t.type==='melody') t.value='CEG';
    }
    if (rule.exhibits) rule.exhibits=rule.exhibits.map(i=>links[i]);
    if (rule.camera!=null) rule.camera=links[rule.camera];
    if (rule.passage!=null) rule.passage=links[rule.passage];
    return rule;
  });
}

export function blueprint(api,user,home,slots,ask,carried) {
  const kit=makeKit(home,slots), revision=home.wardRevision;
  const say=text=>user.client.sendSystemMessage(text);
  say('Copies names and forms. Resets guests, inscriptions, melodies and words.');
  ask('Select a blank scroll in your pack to sign this installation.',item=>{
    if (!carried(item) || item.definitionId!=='blank-scroll' || !(item.amount>0)) return say('Choose blank parchment in your pack.');
    if (home.ownerSerial!==user.serial || home.wardRevision!==revision || api.houses.houseAt(user.x,user.y,user.map)!==home) {
      return say('The house or its enchantments changed.');
    }
    const author=user.name || 'Anonymous';
    const book=createItem(api,api.world,{itemId:0xff2,hue:2101,name:'a clockwork folio',amount:1,script:'readable-book',
      title:'Clockwork folio',author,writable:false,map:user.map,parent:item.parent,gridX:item.gridX,gridY:item.gridY,
      pages:[['Clockwork folio',kit.rules.length+' enchantments',kit.sockets.length+' fixtures','Stand in your house.','[architect install','Add a phrase for','spoken mechanisms.'],
        kit.rules.map((r,i)=>(i+1)+'. '+r.form+' '+(r.trigger?.type??r.when))],
      letter:{mode:'mechanism',writer:user.serial,author,signedAt:Date.now(),kit}});
    if (!book) return say('Parchment binding failed.');
    consumeOne(api,api.world,item,user);
    user.client.send(api.protocol.containerContentUpdate(book,book.parent));
    say('Signed installation in your pack. Use [architect sell <price> or trade it directly.');
  });
}

export function install(api,user,home,phrase,ask,carried) {
  const say=text=>user.client.sendSystemMessage(text);
  const wards=api.ctx.wards;
  ask('Select a clockwork folio in your pack. Binding consumes the document and resets trial progress.',paper=>{
    const kit=kitOf(paper);
    if (!kit || !carried(paper)) return say('Choose a clockwork folio in your pack.');
    if (kit.rules.some(r=>r.trigger?.type==='phrase') && !phrase) return say('Supply new public words. Example: [architect install Open sesame');
    const revision=home.wardRevision??0;
    const links=[];
    const current=()=>user.client?.mobile===user && user.hp>0 && !user.dead && !user.client._closed
      && carried(paper) && kitOf(paper)===kit && home.ownerSerial===user.serial && !home.editing
      && (home.wardRevision??0)===revision && api.houses.houseAt(user.x,user.y,user.map)===home;
    const next=()=>{
      if (!current()) return say('The document, house or enchantments changed. Leave design mode and try again.');
      const pin=kit.sockets[links.length];
      if (pin) return ask((links.length+1)+'/'+kit.sockets.length+' · '+pin.label+' · choose a house '+pin.kind+'.',item=>{
        if (!current() || !item || itemBySerial(api,item.serial)!==item || links.includes(item.serial)) return say('Choose a different fixture in this house.');
        const book=wards.inspect(user,home.id);
        const pool=pin.kind==='door'?book.doors:book.decorations;
        if (!pool.some(it=>it.serial===item.serial)) return say('Choose one of your doors or locked decorations as indicated.');
        links.push(item.serial);
        next();
      });
      const rules=connectKit(kit,links,phrase);
      // One explicitly confirmed edit. The regular validator rechecks all
      // endpoints and publishes the full array atomically or rejects it.
      const state=user.client;
      api.gumps.send(state,{definitionId:'server:housing:install',x:60,y:70,lifetimeMs:30000,
        texts:['Bind '+rules.length+' enchantments?',rules.map(r=>r.form).join(' · '),
          'Consumes the folio and resets existing trial seals.','Owners only. Melodies start as CEG. Veils hide the','house from outsiders. Edit access in the Codex.','Install','Cancel'],
        layout:'{ resizepic 0 0 2620 465 233 }{ text 24 20 53 0 }{ croppedtext 24 49 415 23 1153 1 }'
          +'{ text 24 85 2419 2 }{ text 24 110 1153 3 }{ text 24 133 1153 4 }'
          +'{ button 24 185 4005 4006 1 0 1 }{ text 62 185 1153 5 }{ button 310 185 4017 4019 1 0 0 }{ text 350 185 1153 6 }'},
      reply=>{
        if (reply.buttonId!==1 || !current() || user.client!==state) return;
        try {
          wards.edit(user,{houseId:home.id,revision,rules:[...(home.wards??[]),...rules]});
        } catch (e) {return say(e.message);}
        consumeOne(api,api.world,paper,user);
        say('Bound to the house. Review the audience and scores in your Codex.');
      });
    };
    next();
  });
}
