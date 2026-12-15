import { itemBySerial } from '../../_entities.js';
import { kitOf, planOf, blueprint, install } from './_architect-kits.js';

const isDesign=item=>item?.script==='readable-book' && (kitOf(item)||planOf(item));
const title=item=>planOf(item)?.name ?? kitOf(item)?.rules.map(r=>r.form).join(' + ') ?? 'Unknown';
const names=['Apprentice','Draughtsman','Architect','Master architect'];
const marks={floor:['·',1153],roof:['^',2419],wall:['#',1153],stair:['+',73],teleport:['*',88],door:['D',53]};
const floor=z=>Math.max(1,1+Math.floor((z-4)/20));

function career(world,author) {
  // Credit only the designer of the original folio. Secondary market
  // resales and repeated purchases by one character cannot inflate rank.
  const patrons=new Set();
  for (const lot of world._auctionHouse?.lots?.values()??[]) {
    if (lot.status==='sold' && lot.consignerSerial===author && lot.item.letter?.writer===author
      && lot.currentBidder!==author && isDesign(lot.item)) patrons.add(lot.currentBidder);
  }
  return names[patrons.size>=10?3:patrons.size>=3?2:patrons.size?1:0]+' · '+patrons.size+' patrons';
}

// One page on every UO client. Keep all prices, ids and callbacks on the
// server. A selection can inspect a lot but cannot buy without confirmation.
function page(api,user,heading) {
  const state=user.client, actions=[],texts=[], layout=['{ resizepic 0 0 2620 560 460 }'];
  const label=(x,y,line,hue=1153,width=514)=>{
    const i=texts.push(String(line).replace(/[<>\r\n]/g,'').slice(0,100))-1;
    layout.push('{ croppedtext '+[x,y,width,22,hue,i].join(' ')+' }');
  };
  const button=(x,y,text,callback,width=205)=>{
    const n=actions.push(callback);
    layout.push('{ button '+x+' '+y+' 4005 4006 1 0 '+n+' }');
    label(x+38,y,text,2313,width);
  };
  const show=()=>api.gumps.send(state,{definitionId:'server:housing:exchange',x:32,y:38,
    layout:layout.join(' '),texts,lifetimeMs:45000},reply=>{
    if (user.client!==state || state.mobile!==user || state._closed || user.hp<=0 || user.dead || !Number.isInteger(reply?.buttonId)) return;
    actions[reply.buttonId-1]?.();
  });
  label(25,19,heading,53);
  return {label,button,show};
}

function review(api,user,item,level,returnTo,buy=null,current=null) {
  if (current && !current()) return user.client.sendSystemMessage('The studio closed or the draft changed.');
  const {label,button,show}=page(api,user,title(item));
  const plan=planOf(item), kit=kitOf(item);
  label(25,48,item.letter.author+' · '+career(api.world,item.letter.writer),2313);
  if (kit) {
    label(25,85,'Clockwork folio · '+kit.rules.length+' parts · '+kit.sockets.length+' fixtures',53);
    kit.rules.forEach((r,i)=>{
      label(25,122+i*46,(i+1)+'   '+r.name,2313);
      label(48,143+i*46,r.form+'   /   '+r.when+'   /   '+(r.trigger?.type??'always')+'   /   '+r.targets.length+' targets');
    });
    label(25,320,'[architect install <new phrase> · Select local fixtures.');
    label(25,346,'One installation. Access resets to owners. Scores start as CEG.');
  } else {
    const tiles=plan.tiles;
    const levels=Math.max(...tiles.map(t=>floor(t.z)),1);
    const width=Math.max(...tiles.map(t=>t.x),0)+1;
    const height=Math.max(...tiles.map(t=>t.y),0)+1;
    const cells=new Map();
    for (const t of tiles.filter(t=>floor(t.z)===level)) {
      const x=Math.floor(t.x*16/Math.max(16,width)), y=Math.floor(t.y*16/Math.max(16,height));
      const key=x+y*16;
      const priority=k=>Object.keys(marks).indexOf(k);
      if (priority(t.kind)>priority(cells.get(key))) cells.set(key,t.kind);
    }
    label(25,82,'Storey '+level+'/'+levels+' · '+width+' × '+height+' · '+tiles.length+' pieces',53);
    for (const [k,kind] of cells) {
      const [glyph,hue]=marks[kind];
      label(29+(k%16)*16,112+Math.floor(k/16)*16,glyph,hue,16);
    }
    for (const [i,[kind,[symbol,hue]]] of Object.entries(marks).entries()) label(315,112+i*23,symbol+'    '+kind,hue,175);
    if (level>1) button(310,267,'Below',()=>review(api,user,item,level-1,returnTo,buy,current));
    if (level<levels) button(310,301,'Above',()=>review(api,user,item,level+1,returnTo,buy,current));
    label(25,369,current?'[architect studio wall|floor|room|roof <storey>':'[letter study <name> · Foundation size and tiles must fit.',2419);
  }
  button(25,409,'Back',returnTo);
  if (buy) button(262,409,'Buy for '+buy.price+' gp',buy.act,235);
  show();
}

function browse(api,user,index=0) {
  const A=api.systems.auctionHouse, world=api.world;
  const lots=A.listOpen(world).filter(lot=>lot.buyoutPrice && isDesign(lot.item)&&lot.expiresAt>Date.now());
  const pages=Math.max(1,Math.ceil(lots.length/6));
  index=Math.min(index,pages-1);
  const {label,button,show}=page(api,user,'Architects’ Exchange   ·   '+(index+1)+' / '+pages);
  label(25,47,career(world,user.serial)+'   ·   signed plans and installations',2313);
  const here=()=>browse(api,user,index);
  if (!lots.length) {
    label(25,92,'No fixed-price designs on offer yet. Sign your first plan.',53);
    label(25,130,'1   Save a named design at the architect’s table.');
    label(25,161,'2   Use [letter plan <name> on a blank scroll in your pack.');
    label(25,192,'3   Use [architect sell <price> on the signed plan.');
    label(25,234,'For mechanisms use [architect kit 1 3 in your own house.');
    label(25,265,'Each number selects one enchantment from your Codex.');
  }
  lots.slice(index*6,index*6+6).forEach((lot,i)=>{
    const {id,buyoutPrice:price,item}=lot;
    const act=()=>{
      const current=A.lotById(world,id);
      if (current!==lot || current.item!==item || current.buyoutPrice!==price) return here();
      const result=A.bid(world,user,id,price);
      user.client.sendSystemMessage(!result.ok?'Purchase failed · '+result.reason : result.itemDelivered?
        'Purchased '+title(item)+' for '+price+' gp.':'Purchase saved. Use [auction reclaim '+id+' with a backpack.');
    };
    const buy=lot.consignerSerial===user.serial?null:{price,act};
    button(25,84+i*45,title(item),()=>review(api,user,item,1,here,buy),305);
    label(383,84+i*45,price+' gp',53,153);
    label(63,104+i*45,(planOf(item)?'Plan':'Folio')+' by '+item.letter.author+'   ·   #'+id+'   ·   '+lot.consignerName,2419,450);
  });
  label(25,367,'[architect sell <gold>   ·   [architect kit <slots>   ·   [architect install');
  if (index>0) button(25,411,'Previous',()=>browse(api,user,index-1),90);
  button(195,411,'Refresh',here,90);
  if (index+1<pages) button(397,411,'Next',()=>browse(api,user,index+1),87);
  show();
}

function furnish(api,user,item,history=[]) {
  const {button,label,show}=page(api,user,'Interior studio   ·   move a locked decoration');
  const at=[item.x,item.y,item.z,item.map];
  const say=text=>user.client.sendSystemMessage(text);
  label(25,62,(item.name??'Decoration')+'   ·   '+at.slice(0,3).join(', '),2313);
  label(25,93,'Moves one tile at a time. Stay close to the decoration.');
  label(25,119,'Changes are live. Undo is available until you close this panel.');
  const shift=(dx,dy,undo=false)=>{
    if (itemBySerial(api,item.serial)!==item || [item.x,item.y,item.z,item.map].some((v,i)=>v!==at[i])) {
      return say('The decoration moved. Select it again.');
    }
    try {
      api.houses.arrange(user,item,dx,dy,api.game.item.move);
      if (undo) history.pop();
      else {
        history.push([-dx,-dy]);
        if (history.length>20) history.shift();
      }
    } catch (e) {say(e.message);}
    furnish(api,user,item,history);
  };
  button(220,175,'North',()=>shift(0,-1));
  button(94,235,'West',()=>shift(-1,0));
  button(340,235,'East',()=>shift(1,0));
  button(220,295,'South',()=>shift(0,1));
  if (history.length) button(220,361,'Undo · '+history.length,()=>shift(...history.at(-1),true));
  label(25,411,'[architect furnish   ·   select another decoration',2419);
  show();
}

function studio(api,user,home,tokens) {
  const {houses}=api, state=user.client, editing=home?.editing;
  const say=text=>state.sendSystemMessage(text);
  const role=home && houses.roleOf(home,user.serial);
  if (!editing?.shared || !['owner','coowner'].includes(role)) return say('Ask the owner to share the draft at the architect’s table.');
  const revision=editing.revision;
  const current=()=>user.client===state && state.mobile===user && !state._closed && !user.dead && user.hp>0
    && houses.houseAt(user.x,user.y,user.map)===home && houses.roleOf(home,user.serial)===role
    && home.editing===editing && editing.shared && editing.revision===revision;
  const mode=tokens[1];
  if (!mode) {
    const plan={name:'House studio   ·   draft '+revision,tiles:editing.tiles.map(t=>({...t,x:t.x-home.x1,y:t.y-home.y1,z:t.z-home.z}))};
    const item={letter:{mode:'plan',signedAt:1,plan,author:home.ownerName,writer:home.ownerSerial}};
    say('Propose a change with [architect studio wall|floor|room|roof <storey>. The owner must approve it.');
    return review(api,user,item,1,()=>browse(api,user),null,current);
  }
  const storey=Number(tokens[2]??1);
  if (role!=='coowner' || !['wall','room','floor','roof'].includes(mode) || !Number.isInteger(storey)
    || storey<1 || storey>houses.maxCustomFloors(home)) return say('Co-owners may propose [architect studio wall|floor|room|roof <storey>.');
  const corner=(first=null)=>{
    say(first?'Select the opposite corner.':'Select a corner on the foundation.');
    api.targeting.request(state,target=>{
      if (!current() || !target) return;
      const x=target.x-home.x1, y=target.y-home.y1;
      if (!first) return corner([x,y]);
      try {
        houses.suggest(home,user,revision,{mode,floor:storey,rect:[...first,x,y]});
        say('Sent to the owner for preview. Your next suggestion replaces this one.');
      } catch (e) {say(e.message);}
    },{kind:1});
  };
  corner();
}

export default function register(api) {
  if (!api.commands || !api.ctx?.wards || !api.systems?.auctionHouse || !api.gumps?.send) return ()=>{};
  const help='[architect market | view | sell <price> | kit <slots> | install <new words> | furnish | studio';
  api.commands.register({name:'architect',access:'Player',help,
    run({sender:user,state,args},tokens=args??[]) {
      const live=()=>user?.client===state && state.mobile===user && !state._closed && user.hp>0 && !user.dead && !user.ghost;
      if (!live()) return;
      const say=text=>state.sendSystemMessage(text);
      const carried=item=>live() && item && state.heldItem!==item && itemBySerial(api,item.serial)===item && api.game.inventory.isInPack(item,user);
      const ask=(prompt,answer)=>{
        say(prompt);
        api.targeting.request(state,target=>{if (live() && target) answer(itemBySerial(api,target.serial));},{kind:0});
      };
      const mode=(tokens[0]??'market').toLowerCase();
      if (mode==='market') return browse(api,user);
      if (mode==='view'||mode==='sell') {
        const price=Number(tokens[1]), A=api.systems.auctionHouse;
        if (mode==='sell' && (!Number.isInteger(price)||price<1||price>0x7fffffff)) return say(help);
        return ask(mode==='view'?'Select a signed design in your backpack.':
          'Select a design to sell for '+price+' gp. Listing fee · '+A.listingFee(price)+' gp.',item=>{
          if (!carried(item) || !isDesign(item)) return say('Choose a signed design or installation in your pack.');
          if (mode==='view') return review(api,user,item,1,()=>browse(api,user));
          const result=A.consign(api.world,user,item,{startingBid:price,buyoutPrice:price});
          say(result.ok?'Design listed as #'+result.lotId+'. Fee · '+result.fee+' gp.':'Cannot sell · '+result.reason);
        });
      }
      const home=api.houses.houseAt(user.x,user.y,user.map);
      if (mode==='studio') return studio(api,user,home,tokens);
      if (!home || home.ownerSerial!==user.serial) return say('Stand inside your own house.');
      if (mode==='furnish') return ask('Select a nearby locked decoration.',item=>{
        if (!item || !home.lockdowns.has(item.serial) || !state._visibleItems?.has(item.serial)) return say('Select a visible house decoration.');
        furnish(api,user,item);
      });
      if (mode==='kit') {
        try {return blueprint(api,user,home,tokens.slice(1).map(Number),ask,carried);}
        catch (e) {return say(e.message);}
      }
      if (mode==='install') return install(api,user,home,tokens.slice(1).join(' '),ask,carried);
      say(help);
    }});
  return ()=>api.commands.unregister('architect');
}
