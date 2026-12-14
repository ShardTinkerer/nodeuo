import { findInPack } from '../../../_inventory.js';
import { available, choose, forgetItem, travel } from './_encounter.js';

const BADGES = 'black-order-badges';
const EVIDENCE = 'evidence';
const sects = [
  { type:'SerpentFang', name:'Serpent Fang', members:['serpentsfangassassin','serpentsfanghighexecutioner'], badge:572, hue:53 },
  { type:'TigerClaw', name:'Tiger Claw', members:['tigersclawthief','tigersclawmaster'], badge:573, hue:105 },
  { type:'DragonFlame', name:'Dragon Flame', members:['dragonsflamemage','dragonsflamegrandmage'], badge:574, hue:42 },
];

// XML groups mix ordinary members with their leaders. Resolve each original
// class before the generic wanderer / evil mage fallback can hide the key.
export function registerCitadelMonsters(api) {
  const registry = api.monsters;
  if (!registry?.register || !registry?.get) return () => {};
  const owned = [];
  for (const [servuoClass, title, hp, str, dex, int] of [
    ['SerpentsFangAssassin','Assassin',470,450,168,168],
    ['SerpentsFangHighExecutioner','High Executioner',800,552,168,168],
    ['TigersClawThief','Thief',807,350,408,208],
    ['TigersClawMaster','Master',862,450,408,208],
    ['DragonsFlameMage','Mage',607,350,208,408],
    ['DragonsFlameGrandMage','Grand Mage',800,350,208,508],
  ]) {
    const definitionId = servuoClass.replace(/([a-z])([A-Z])/g,'$1-$2').toLowerCase();
    if (registry.get(definitionId) || registry.get(servuoClass)) continue;
    const leader = sects.some(s=>s.members[1]===servuoClass.toLowerCase());
    const mage = servuoClass.endsWith('Mage');
    registry.register({definitionId, servuoClass, name:'Black Order '+title,
      bodyId:0x190, hue:0x83ea, hp, str, dex, int, notoriety:6,
      ai:mage?'mage':'aggressive', aggroRange:10, attackInterval:1800,
      ...(mage ? {mana:int,manaMax:int} : {}), dmgMin:leader?15:13, dmgMax:leader?20:15});
    owned.push(registry.get(definitionId));
  }
  return () => {
    for (const t of owned) if (t && registry.get(t.definitionId)===t) registry.unregister?.(t.definitionId);
  };
}
const collect = (itemType,count) => ({type:'collect',itemType,definitionId:itemType,count});
export const CITADEL_QUESTS = [
  {id:BADGES, title:'Black Order Badges', servuoClass:'BlackOrderBadgesQuest', giverKind:'sarakki', extracted:true,
    description:'Collect five badges from each of the three sects in the Citadel.',
    objectives:sects.map(s=>collect(s.type+'SectBadge',5)), rewards:[{type:'item',itemType:'TreasureBag'}]},
  {id:EVIDENCE, title:'Evidence', servuoClass:'EvidenceQuest', giverKind:'sarakki', extracted:true,
    description:'Take a key from each sect leader. Fight Travesty and recover the orders from Minax.',
    objectives:[collect('OrdersFromMinax',1)], rewards:[{type:'item',itemType:'RewardBox'}]},
];
export const CITADEL_ITEMS = [
  ['altar',106,1884,'Altar of the three sects',0x207e],
  ['leave',108,1884,'Return to Tokuno',0x1822],
  ['return',112,1955,'Return to the Citadel',0x1822],
].map(([station,x,y,name,itemId]) => ({map:3,x,y,z:0,name,itemId,definitionId:'citadel-'+station,
  movable:false,script:'citadel-station',station}));

const foyer = {map:3,x:107,y:1883,z:0};
const arena = {map:3,x:111,y:1955,z:0};
const exit = {map:4,x:1355,y:779,z:17};
const active = (m,id) => m?.mlQuests?.find(q => q.id===id && !q.turnedIn);
const entry = m => active(m,BADGES) || active(m,EVIDENCE);
const has = (api,user,id) => findInPack(api,user,i => i.definitionId === id && i.questItem && i.amount===1);
const say = (m,text) => m.client?.sendSystemMessage(text);

function removeEnemy(api,mob) {
  api.ai?.detach?.(mob);
  if (api.game.mobile.destroy(mob) && api.protocol?.removeEntity) {
    api.game.sendToClientsNear(mob, api.protocol.removeEntity(mob.serial));
  }
}

function clearMirrors(api,mob) {
  for (const serial of mob._mirrors ?? []) {
    const echo=api.game.mobileBySerial(serial);
    if (echo?.kind==='travesty-echo' && !echo.isPlayer && !echo.client) removeEnemy(api,echo);
  }
}

export function citadelLoot(api,{killer, victim}) {
  if (victim?.kind==='travesty' && victim._xmlData?.summoner) clearMirrors(api,victim);
  if (!killer?.client || !entry(killer) || !victim || victim.map!==3 || killer.map!==3 ||
    victim.isPlayer || victim.client || victim.controlMaster || victim.summoned ||
    (victim.nodeUOWorldLayer || 'base') !== (killer.nodeUOWorldLayer || 'base')) return;
  const give = data => {
    const item = api.game.mobile.giveItem(killer,{questItem:true,stackable:false,...data},{randomGrid:true});
    if (item) say(killer,'Recovered: ' + item.name);
  };
  if (victim.kind==='travesty' && victim._xmlData?.summoner===killer.serial && active(killer,EVIDENCE) && victim.x>=66 && victim.x<117 &&
    victim.y>=1936 && victim.y<1975 && !has(api,killer,'OrdersFromMinax')) {
    give({definitionId:'OrdersFromMinax',itemId:8825,name:'Orders from Minax'});
    return;
  }
  if (victim.x>300 || victim.y<1700 || victim.y>2100) return;
  const raw = typeof victim._xmlSpawnerEntry==='string' ? victim._xmlSpawnerEntry : victim.kind;
  const name = String(raw).split(/[,/]/)[0].replaceAll('-','').toLowerCase();
  const sect = sects.find(s=>s.members.includes(name));
  if (!sect) return;
  if (active(killer,BADGES)) give({definitionId:sect.type+'SectBadge',itemId:sect.badge,name:sect.name+' badge'});
  const key = sect.type+'Key';
  if (active(killer,EVIDENCE) && name===sect.members[1] && !has(api,killer,key)) {
    give({definitionId:key,itemId:8194,hue:sect.hue,name:sect.name+' key'});
  }
}

function crate(api) {
  return {name:'citadel-crate', onUse(world,item,user) {
    if (!available(api,item,user)) return true;
    const ml = api.mlQuests ?? api.systems?.mlQuests;
    const rows = CITADEL_QUESTS.filter(q=>!active(user,q.id)).map(q=>({label:'Accept: '+q.title,id:q.id}));
    if (entry(user)) rows.unshift({label:'Travel to the Citadel',enter:true});
    choose(api,item,user,'Sarakki | The Citadel',rows,row=>{
      if (row.enter) {
        if (entry(user)) travel(api,user,foyer);
        return;
      }
      const result = ml.offer(user,row.id);
      if (result.ok) say(user,result.def.description + ' Use the crate again to enter.');
    });
    return true;
  }};
}

function portal(api) {
  const inside = m => m?.map===3 && m.x>=66 && m.x<117 && m.y>=1936 && m.y<1975;
  const live = m => m?.kind==='travesty' && m.hp>0 && !m.ghost && m._xmlData?.summoner;
  function dismiss(mob) {
    clearMirrors(api,mob);
    removeEnemy(api,mob);
  }
  function current(item) {
    const serial = item._xmlData?.travesty;
    const mob = serial && api.game.mobileBySerial(serial);
    if (!live(mob)) {
      if (serial) item._xmlData.travesty=null;
      return null;
    }
    const owner=api.game.mobileBySerial(mob._xmlData.summoner);
    const now=Date.now();
    if (owner?.client && inside(owner)) mob._xmlData.lastSeen=now;
    if ((owner && !active(owner,EVIDENCE)) || !inside(mob) || now >= mob._xmlData.expires ||
        now - mob._xmlData.lastSeen >= 120_000) {
      dismiss(mob);
      item._xmlData.travesty=null;
      return null;
    }
    return mob;
  }
  return { name:'citadel-station',hasTick:true,
    onTick(world,item) {
      if (item.station==='altar' && item._xmlData?.travesty) current(item);
    },
    onUse(world,item,user) {
    if (!available(api,item,user)) return true;
    if (item.station==='leave') travel(api,user,exit);
    if (item.station==='return') travel(api,user,foyer);
    if (item.station!=='altar') return true;
    if (!active(user,EVIDENCE)) { say(user,'Accept Evidence at the shimmering crate in Tokuno.'); return true; }
    const existing = current(item);
    if (existing && existing._xmlData.summoner!==user.serial) {
      say(user,'Another challenger is already inside.');
      return true;
    }
    const progress = active(user,EVIDENCE);
    choose(api,item,user,'Citadel | The innermost chamber',[
      {label:existing?'Rejoin the battle':'Offer three sect keys to summon Travesty', accept:true},{label:'Cancel'},
    ],row=>{
      if (!row.accept || active(user,EVIDENCE)!==progress) return;
      const boss = current(item);
      if (existing && existing!==boss) {
        say(user,'The previous encounter has ended. Use the altar again.');
        return;
      }
      if (boss) {
        if (boss._xmlData?.summoner===user.serial) travel(api,user,arena);
        else say(user,'Another challenger is already inside.');
        return;
      }
      const keys = sects.map(s=>has(api,user,s.type+'Key'));
      if (keys.some(k=>!k)) { say(user,'Bring one key from each sect leader.'); return; }
      const mob = api.spawner.spawn('travesty',{map:3,x:86,y:1955,z:0});
      if (!mob || mob.kind!=='travesty' || !inside(mob) || mob.hp<=0 || api.game.mobileBySerial(mob.serial)!==mob) {
        say(user,'The altar fails to respond. You keep the keys.');
        return;
      }
      mob._xmlData = {...mob._xmlData,summoner:user.serial,lastSeen:Date.now(),expires:Date.now()+90*60_000};
      if (!travel(api,user,arena)) { dismiss(mob); return; }
      item._xmlData = {...item._xmlData,travesty:mob.serial};
      world.markEntityProperties?.(item,'item');
      api.systems?.peerlessBosses?.registerBossInstance?.(world,mob);
      for (const key of keys) forgetItem(api,key,user);
      api.ai?.wake?.(mob,user);
    });
    return true;
  }};
}

export const CITADEL_BUILDERS = [crate,portal];
