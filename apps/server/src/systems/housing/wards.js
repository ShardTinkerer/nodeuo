// A house spell is a bounded visual rule evaluated for one observer.
// The source item, its collision, its ACL and its real serial never change.
import { mobileIncoming, playerAnimation, removeEntity, unicodeMessage, worldItemSA } from '@uo/protocol';
import { WardTrials, normalizeTrial } from './ward-trials.js';
import { alignedAnchors, offerPassage } from './ward-passage.js';

const forms = {
  awaken: { sentinel: 0x04, elemental: 0x0e, stag: 0xea },
  change: { tint: 0, lantern: 0xa15, crystal: 0xe2d, flowers: 0xc37, statue: 0x1224, candles: 0xb1a },
  veil: { ruins: 0x277, shrine: 0x1225, grove: 0xc9e },
};
const schedules = { day: [6,18], night: [18,6], dawn: [5,8], dusk: [17,20] };
const MAX_RULES = 8, MAX_TARGETS = 12, MAX_GUESTS = 24;
const valid = n => Number.isInteger(n) && n > 0 && n <= 0x7fffffff;
const clean = (s, n) => typeof s === 'string' ? s.replace(/[\u0000-\u001f<>]/g, '').trim().slice(0,n) : '';
const near = (a,b) => a.map === b.map ? Math.max(Math.abs(a.x-b.x), Math.abs(a.y-b.y)) : Infinity;

function decoration(world, houses, house, serial) {
  const item = world.items.get(serial);
  if (!house.lockdowns.has(serial) || !item || item.parent != null || item.visible === false ||
      item.multiId != null || item._multiAnchor || item.door || item._customHouseId || item.container || item.gumpId ||
      house.secures.has(serial) || houses.houseAt(item.x,item.y,item.map) !== house) return null;
  return item;
}

export function wardTime(rule, hour) {
  if (rule.when === 'always') return true;
  const [start,end] = schedules[rule.when] ?? [rule.start,rule.end];
  return start < end ? hour >= start && hour < end : hour >= start || hour < end;
}

function normalizeRule(raw, world, houses, house, restoring = false) {
  const fail = msg => { throw Error(msg); };
  if (!raw || typeof raw !== 'object' || !Object.hasOwn(forms,raw.effect)
      || !Object.hasOwn(forms[raw.effect],raw.form)) fail('Choose an available magic form.');
  const {effect,form,when,audience,list,hue} = raw;
  if (!['always','day','night','dawn','dusk','hours'].includes(when)) fail('Choose a time window.');
  if (!['everyone','invited','outsiders'].includes(audience) ||
      !['friends','guild','chosen','owners'].includes(list)) fail('Choose a valid audience.');
  if (effect === 'veil' && audience !== 'outsiders') fail('A veil may only cover the house for outsiders.');
  if (typeof raw.enabled !== 'boolean' || !Number.isInteger(hue) || hue < 0 || hue > 3000) fail('Invalid hue or switch.');
  const start = when === 'hours' ? raw.start : 0, end = when === 'hours' ? raw.end : 0;
  if (when === 'hours' && (![start,end].every(n=>Number.isInteger(n)&&n>=0&&n<24) || start === end)) fail('Set two different hours from 0 to 23.');
  const name = clean(raw.name,40);
  if (!name) fail('Name each enchantment.');
  const targets = effect === 'veil' ? [] : raw.targets;
  if (!Array.isArray(targets) || targets.length > MAX_TARGETS || (effect !== 'veil' && !targets.length)
      || targets.some(id => !valid(id) || (!restoring && raw.enabled && !decoration(world,houses,house,id)))) {
    fail('Choose 1–12 decorations locked down in this house.');
  }
  const guests = list === 'chosen' ? raw.guests : [];
  if (!Array.isArray(guests) || guests.length > MAX_GUESTS || guests.some(id => !valid(id)
      || (!restoring && raw.enabled && (!house.friends.has(id) || house.bans.has(id))))) fail('Choose up to 24 current house friends.');
  const radius = effect === 'awaken' ? raw.radius : 0;
  if (effect === 'awaken' && (!Number.isInteger(radius) || radius < 1 || radius > 18)) fail('Choose a radius of 1–18 tiles.');
  if (raw.trial != null && effect !== 'awaken') fail('Only an awakened guardian can offer a trial.');
  const after = raw.after ?? 0;
  if (!Number.isInteger(after) || after < 0 || after >= MAX_RULES || (after && effect === 'veil')) {
    fail('Only a decoration may follow a trial.');
  }
  const passage=raw.passage;
  if (passage != null) {
    if (!valid(passage) || !after || effect !== 'awaken' || raw.trial || targets.length!==1 || targets.includes(passage)) {
      fail('A passage requires one awakened guide, a previous seal and a separate anchor.');
    }
    if (!restoring && raw.enabled && !alignedAnchors(decoration(world,houses,house,targets[0]),
      decoration(world,houses,house,passage))) fail('Align two locked decorations 2–11 tiles apart on the same floor.');
  }
  return { name, enabled:raw.enabled, when,start,end,audience,list,effect,form,hue,radius,
    ...(raw.trial != null ? { trial:normalizeTrial(raw.trial) } : {}),
    ...(after ? { after } : {}),
    ...(passage ? { passage } : {}),
    targets:[...new Set(targets)], guests:[...new Set(guests)],
    greeting:effect === 'awaken' ? clean(raw.greeting,72) : '' };
}

// Load each rule independently so an invalid saved row cannot suppress the
// rest of a valid book. Live ownership and lockdowns are always rechecked.
export function restoreWards(raw) {
  if (!Array.isArray(raw)) return [];
  const rules = raw.slice(0,MAX_RULES).flatMap(rule => {
    try { return [normalizeRule(rule,null,null,null,true)]; } catch { return []; }
  });
  // Links use one-based slot numbers. If a damaged save lost a slot, do
  // not silently attach a dependent rule to a different guardian.
  rules.forEach((rule,index) => {
    if (rule.after && (rules.length !== raw.length || rule.after > index || !rules[rule.after-1]?.trial)) rule.enabled=false;
  });
  return rules;
}

export class HouseWards {
  constructor({world,houses,dayNight,guildRegistry}) {
    this.world=world; this.houses=houses; this.dayNight=dayNight; this.guilds=guildRegistry;
    this.active = new Set();
    this.views = new WeakMap();
    this.apparitions = new WeakMap();
    this.trials = new WardTrials(this);
    this.wasActive=false;
    for (const h of houses.houses.values()) if (h.wards?.some(rule=>rule.enabled)) this.active.add(h.id);
  }

  hour() { return Math.floor(this.dayNight.hourOfDay()); }

  inspect(viewer, selected) {
    const homes = this.houses.housesOf(viewer.serial).slice(0,64);
    const h = selected == null ? homes.find(home=>home===this.houses.houseAt(viewer.x,viewer.y,viewer.map)) ?? homes[0]
      : homes.find(home=>home.id === selected);
    const book = { version:1, trials:true, passages:true, hour:this.hour(), houses:homes.map(home=>({
      id:home.id, name:clean(home.sign?.title,50)||'House', x:home.x1, y:home.y1,
    })), decorations:[], friends:[], rules:[] };
    if (!h) return book;
    book.houseId=h.id; book.revision=h.wardRevision ?? 0;
    book.rules = structuredClone(h.wards ?? []);
    book.seals = h.wardSeals?.size ?? 0;
    const targets = new Set(book.rules.flatMap(r=>r.passage?[...r.targets,r.passage]:r.targets));
    for (const serial of new Set([...targets,...h.lockdowns])) {
      const item=decoration(this.world,this.houses,h,serial);
      if (!item) continue;
      if (book.decorations.length>=256) {book.truncated=true;break;}
      book.decorations.push({serial, art:item.itemId, x:item.x,y:item.y,z:item.z,
        name:clean(item.name ?? item.definitionId,48)||'Decoration'});
    }
    for (const serial of new Set([...book.rules.flatMap(r=>r.guests),...h.friends])) {
      if (!h.friends.has(serial)||h.bans.has(serial)) continue;
      book.friends.push({serial,name:clean(this.world.mobiles.get(serial)?.name,36)||'#'+serial});
      if (book.friends.length>=128) break;
    }
    return book;
  }

  edit(viewer, request) {
    const h=this.houses.get(request?.houseId);
    if (!h || h.id!==request.houseId || h.ownerSerial!==viewer.serial) throw Error('Only the current house owner may bind enchantments.');
    if (request.revision!==(h.wardRevision ?? 0)) throw Error('This book changed. Reload the house before binding.');
    if (!Array.isArray(request.rules)||request.rules.length>MAX_RULES) throw Error('A house can hold up to eight enchantments.');
    const rules=request.rules.map(raw=>normalizeRule(raw,this.world,this.houses,h));
    rules.forEach((rule,index) => {
      if (rule.after && (rule.after > index || !rules[rule.after-1]?.trial || (rule.enabled && !rules[rule.after-1].enabled))) {
        throw Error('A linked enchantment requires an earlier active trial.');
      }
    });
    // A rebind changes the meaning of slots and invalidates outstanding
    // dialogs. Unchanged books retain progress across retries.
    if (JSON.stringify(rules) !== JSON.stringify(h.wards ?? [])) h.wardSeals = new Map();
    h.wards=rules; h.wardRevision=(h.wardRevision??0)+1;
    this.houses.markChanged();
    if (rules.some(r=>r.enabled)) this.active.add(h.id);
    else this.active.delete(h.id);
    return this.inspect(viewer,h.id);
  }

  invited(h,mob,rule) {
    const role=this.houses.roleOf(h,mob.serial);
    if (role==='owner'||role==='coowner') return true;
    if (role==='banned') return false;
    if (rule.list==='guild') {
      const ownerGuild=this.guilds?.guildOf(h.ownerSerial);
      return !!ownerGuild && ownerGuild===this.guilds.guildOf(mob.serial);
    }
    return role==='friend' && (rule.list==='friends'||(rule.list==='chosen'&&rule.guests.includes(mob.serial)));
  }

  applies(h,mob,rule,hour) {
    if (rule.passage && !['owner','coowner','friend'].includes(this.houses.roleOf(h,mob.serial))) return false;
    if (rule.after || rule.trial) {
      const seals=h.wardSeals?.get(mob.serial) ?? 0;
      if (rule.after && !(seals & (1 << (rule.after-1)))) return false;
      if (rule.trial && (seals & (1 << h.wards.indexOf(rule)))) return false;
    }
    return rule.enabled && wardTime(rule,hour) && (rule.audience==='everyone'
      || (rule.audience==='invited')===this.invited(h,mob,rule));
  }

  concealed(h,mob,hour=this.hour()) {
    if (!mob || !h?.wards?.length) return false;
    return h.wards.find(rule=>rule.effect==='veil' && this.applies(h,mob,rule,hour)) || false;
  }

  match(item,mob,hour) {
    if (!this.active.size || !item || !mob || item.parent!=null || item.visible===false || item.map!==mob.map) return null;
    const h = this.houses.houseByMultiSerial(item.serial) ?? this.houses.get(item._customHouseId ?? item._houseId)
      ?? (item._multiInstance != null ? this.houses.houseByMultiInstance(item._multiInstance) : null)
      ?? this.houses.houseAt(item.x,item.y,item.map);
    if (!h?.wards?.length) return null;
    const id=item.serial;
    const veil=this.concealed(h,mob,hour);
    if (veil) {
      if (h.multiSerial===id || (!h.multiSerial && h.spawnedItems?.[0]===id)) return {h,rule:veil};
      if (item._customHouseId===h.id || item._houseId===h.id || h.lockdowns.has(id) || h.secures.has(id)
          || (h.multiInstance && item._multiInstance===h.multiInstance) || h.spawnedItems?.includes(id)) return {h,rule:veil,hidden:true};
    }
    if (!h.lockdowns.has(id)) return null;
    const rule=h.wards.find(r=>r.effect!=='veil' && r.targets.includes(id) && this.applies(h,mob,r,hour)
        && (r.effect!=='awaken'||near(mob,item)<=r.radius));
    return rule && decoration(this.world,this.houses,h,id) ? {h,rule} : null;
  }

  project(item,mob,match=this.active.size ? this.match(item,mob,this.hour()) : null) {
    if (!match) return item;
    const {rule,hidden}=match;
    if (hidden||rule.effect==='awaken') return null;
    const art=forms[rule.effect][rule.form] || item.itemId;
    return {serial:item.serial, itemId:art, artId:art, amount:1, hue:rule.hue, movable:false,
      x:item.x,y:item.y,z:item.z,map:item.map};
  }

  // The first streamed frame may precede the clock tick. Track even a
  // short-lived mask so a pause, sunrise or ownership change restores it.
  streamed(item,state) {
    if (!this.active.size) return item;
    const match=this.match(item,state.mobile,this.hour());
    if (!match) return item;
    this.wasActive=true;
    let view=this.views.get(state);
    if (!view) this.views.set(state,view=new Map());
    if (!view.has(item.serial)) view.set(item.serial,{extra:[]});
    return this.project(item,state.mobile,match);
  }

  // Reserve serials in the normal allocator. No mobile or item is inserted
  // into gameplay, saves, loot, pathfinding or targeting. Re-entry reuses them.
  illusion(state,item,match,now) {
    const {rule}=match;
    const ids=this.apparitions.get(item) ?? {};
    this.apparitions.set(item,ids);
    const extra=[];
    if (!match.hidden && rule.effect==='awaken') {
      const serial=ids.actor ??= this.world.serial.allocMobile();
      extra.push(serial);
      state.send(mobileIncoming({serial,body:forms.awaken[rule.form],hue:rule.hue,x:item.x,y:item.y,z:item.z,
        direction:3,notoriety:7,equipment:[]}));
      if (rule.greeting) state.send(unicodeMessage({serial,graphic:forms.awaken[rule.form],
        type:0,hue:0x481,name:'Stone guardian',text:rule.greeting}));
      if (rule.trial) state.sendSystemMessage?.('Double-click the guardian to hear its trial.');
      if (rule.passage) state.sendSystemMessage?.('Double-click the guide to request passage.');
    } else if (!match.hidden && rule.effect==='veil') {
      const pieces=rule.form==='ruins' ? [0x278,0x279,0x27a,0x277,0x278,0x27a]
        : rule.form==='shrine' ? [0xc37,0xc38,0x1224,0xc37] : [0xc9e,0xc38,0xc37,0xc9e];
      const offsets=[[-1,0],[0,-1],[-2,0],[0,-2],[-2,-1],[-1,-2]];
      pieces.forEach((art,i)=>{
        const x=item.x+offsets[i][0],y=item.y+offsets[i][1];
        if (x<0||y<0) return;
        const serial=ids[i] ??= this.world.serial.allocItem();
        extra.push(serial);
        state.send(worldItemSA({serial,itemId:art,hue:rule.hue,amount:1,x,y,z:item.z,flags:0}));
      });
    }
    return {extra, nextGesture:now, rule, hidden:match.hidden, x:item.x,y:item.y,z:item.z};
  }

  useGuardian(state, serial, gumps) {
    const views = this.views.get(state);
    if (!views) return false;
    for (const [source, view] of views) {
      if (view.extra[0] !== serial || !(view.rule?.trial || view.rule?.passage) || view.hidden) continue;
      const item = this.world.items.get(source);
      const match = this.match(item, state.mobile, this.hour());
      if (match?.rule === view.rule) {
        if (match.rule.passage) offerPassage(this,state,item,match.h,match.rule,gumps,decoration);
        else this.trials.open(state, item, match.h, match.rule, gumps);
      }
      return true;
    }
    return false;
  }

  updateViewer(mob, hour, now) {
    const state=mob.client;
    if (!state) return;
    const previous=this.views.get(state) ?? new Map();
    const next=new Map();
    this.views.set(state,next);
    const visible=state._visibleItems;
    const clear=view=>{for(const serial of view.extra)state.send(removeEntity(serial));};
    if (this.active.size) for (const serial of visible ?? []) {
      const item=this.world.items.get(serial);
      const match=this.match(item,mob,hour);
      if (!match) continue;
      const {rule}=match;
      let view=previous.get(serial);
      previous.delete(serial);
      if (view?.rule!==rule || view.hidden!==match.hidden || view.x!==item.x || view.y!==item.y || view.z!==item.z) {
        if (view) clear(view);
        state._houseRevisions?.delete(serial);
        state.send(removeEntity(serial));
        if (this.project(item,mob,match)) state.sendItem(item);
        view=this.illusion(state,item,match,now);
      }
      if (rule.effect==='awaken' && now>=view.nextGesture) {
        state.send(playerAnimation({serial:view.extra[0],action:rule.form==='stag'?3:1,frameCount:6,delay:1}));
        view.nextGesture=now+6000;
      }
      next.set(serial,view);
    }
    for (const [serial,view] of previous) {
      clear(view);
      const item=this.world.items.get(serial);
      if (!item || !visible?.has(serial) || item.parent!=null || item.map!==mob.map) continue;
      state._houseRevisions?.delete(serial);
      state.send(removeEntity(serial));
      state.sendItem(item);
    }
    if (next.size) this.views.set(state,next);
    else this.views.delete(state);
  }

  tick(now=Date.now()) {
    if (!this.active.size&&!this.wasActive) return;
    for (const id of this.active) if (!this.houses.get(id)?.wards?.some(rule=>rule.enabled)) this.active.delete(id);
    const hour=this.hour();
    for (const mob of this.world.onlineMobiles()) this.updateViewer(mob,hour,now);
    this.wasActive=!!this.active.size;
  }
}
