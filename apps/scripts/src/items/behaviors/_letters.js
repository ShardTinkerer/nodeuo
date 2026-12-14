import { createItem } from '../../_items.js';
import { itemBySerial, mobileBySerial } from '../../_entities.js';
import { consumeOne } from '../scripts/_shared/consume.js';

const HELP = '[letter write | sign | seal | secret | inspect | plan <template> | study <new name>';
const known = new Set(['write','sign','seal','secret','inspect','plan','study']);
const validName = name => /^[\p{L}\p{N} _.-]{1,40}$/u.test(name) && !Object.hasOwn(Object.prototype,name);

function nearbyHome(api, user) {
  const h = api.houses?.houseAt?.(user.x,user.y,user.map);
  return h?.ownerSerial===user.serial && h.customizable ? h : null;
}

function createLetter(api, user, source, plan) {
  const author = String(user.name || 'Anonymous');
  const item = createItem(api,api.world,{
    itemId:0x0ff2, hue:plan?1154:0, amount:1,
    name:plan?'an architect’s plan':'a private draft', script:'readable-book',
    parent:source.parent, map:user.map, gridX:source.gridX, gridY:source.gridY,
    title:plan?'Architect’s plan':'Correspondence', author, writable:!plan,
    pages:plan ? [[plan.name, `${plan.tiles.length} pieces`, '', 'Stand inside your house', 'and use the command', '[letter study <name>']]
      : [[''],['']],
    letter:{writer:user.serial,author,mode:plan?'plan':'draft',signedAt:plan?Date.now():0,plan},
  });
  if (!item) return null;
  consumeOne(api,api.world,source,user);
  user.client.send(api.protocol.containerContentUpdate(item,item.parent));
  return item;
}

export function registerLetters(api) {
  api.commands.register({
    name:'letter', access:'Player', help:HELP,
    run({state,sender:user,args}) {
      const say=text=>state.sendSystemMessage(text);
      const mode=String(args[0]??'').toLowerCase();
      const name=args.slice(1).join(' ').trim();
      if (!known.has(mode)) return say(HELP);
      if (['plan','study'].includes(mode)&&!validName(name)) return say('Use a design name of 1–40 letters, digits, spaces, dots, underscores or dashes.');
      if (!api.targeting?.request || !api.game?.inventory?.isInPack) return say('Writing is currently unavailable.');
      const valid=()=>!state._closed && user.client===state && state.mobile===user && user.hp>0 && !user.ghost;
      const carried=item=>valid() && item && itemBySerial(api,item.serial)===item && api.game.inventory.isInPack(item,user);
      const creating=mode==='write'||mode==='plan';
      say(creating?'Choose a blank scroll in your pack.':mode==='study'?'Choose an architect’s plan in your pack.':'Choose your letter in your pack.');
      api.targeting.request(state,target=>{
        if (!valid()||!target) return;
        const item=itemBySerial(api,target.serial);
        if (!carried(item)) return say('Carry the item in your own backpack.');
        if (creating) {
          if (item.definitionId!=='blank-scroll'||!(item.amount>0)) return say('A blank scroll is required.');
          let plan=null;
          if (mode==='plan') {
            const home=nearbyHome(api,user);
            const saved=home?.customTemplates?.[name];
            if (!saved?.tiles?.length) return say('Stand in your house and name an existing template.');
            if (saved.tiles.length>2048) return say('A travelling plan can hold at most 2048 pieces.');
            // Deliberately omit the house location, ACLs and live serials.
            plan={name,tiles:saved.tiles.map(({kind,g,x,y,z})=>({kind,g,x,y,z:z-home.z}))};
          }
          const created=createLetter(api,user,item,plan);
          if (!created) return say('Unable to bind the parchment.');
          return say(plan?'Signed plan in your pack. Its holder can use [letter study <new name>.'
            :'Double-click the draft. Save and close it before using [letter sign, [letter seal or [letter secret.');
        }
        const letter=item.letter;
        if (!letter||item.script!=='readable-book') return say('Choose an authored letter or plan.');
        if (mode==='inspect') {
          if (!letter.signedAt) return say('Unsigned draft.');
          return say(`Signed by ${letter.author} (#${letter.writer}) · ${letter.mode} · ${new Date(letter.signedAt).toISOString().slice(0,10)}`);
        }
        if (mode==='study') {
          const h=nearbyHome(api,user);
          if (!h||letter.mode!=='plan'||!letter.plan) return say('Stand in your own customizable house with a signed plan.');
          h.customTemplates??={};
          if (Object.hasOwn(h.customTemplates,name)||Object.keys(h.customTemplates).length>=20) {
            return say('Choose an unused template name. A house holds 20 designs.');
          }
          const pieces=letter.plan.tiles;
          if (!Array.isArray(pieces)||!pieces.length||pieces.length>2048) return say('This plan is damaged.');
          const tiles=pieces.map(({kind,g,x,y,z})=>({kind,g,x,y,z:z+h.z}));
          const check=api.houses.validateCustom({...h,editing:{tiles:tiles.map(t=>({...t,x:t.x+h.x1,y:t.y+h.y1}))}});
          if (!check.ok) return say('The plan does not fit this house. ' + check.errors[0]);
          h.customTemplates[name]={name,savedAt:Date.now(),tiles,author:letter.author};
          api.houses.markChanged();
          return say('Design added to your house. Refresh Check design in the workshop to see it.');
        }
        const draft=()=>carried(item)&&letter.writer===user.serial&&letter.mode==='draft'&&item.writable;
        if (!draft()) return say('Only the author may sign an unsigned draft.');
        const finish=recipient=>{
          if (!draft()) return;
          if (!item.pages?.some(page=>page.some(line=>line.trim()))) return say('Write and save a message first.');
          letter.mode=mode==='sign'?'public':mode==='seal'?'private':'secret';
          letter.recipient=recipient?.serial??0;
          letter.signedAt=Date.now();
          item.author=letter.author;
          item.writable=false;
          item.name=recipient?'a sealed letter':'a signed letter';
          item.hue=recipient?37:53;
          api.books.register(item.serial,{title:item.title,author:item.author,writable:false,pages:item.pages});
          api.world.mutationJournal?.queue(item.serial,undefined,'item');
          state.send(api.protocol.containerContentUpdate(item,item.parent));
          say(recipient?`Signed for ${recipient.name}. ${mode==='secret'?'Only the last page is hidden.':'Both pages are private.'}`
            :'Signed permanently. Anyone carrying this document can read it.');
        };
        if (mode==='sign') return finish(null);
        say('Choose the addressee within three tiles. Signing is permanent.');
        api.targeting.request(state,pick=>{
          if (!draft()||!pick) return;
          const other=mobileBySerial(api,pick.serial);
          if (!other?.client||other===user||other.map!==user.map
              ||Math.max(Math.abs(other.x-user.x),Math.abs(other.y-user.y))>3) return say('Choose a nearby player.');
          finish(other);
        },{kind:0});
      },{kind:0});
    },
  });
}
