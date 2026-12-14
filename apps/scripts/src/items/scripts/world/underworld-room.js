import { itemBySerial, mobileBySerial } from '../../../_entities.js';
import { findInPack, packItems } from '../../../_inventory.js';
import { available, choose, forgetItem, maze, travel } from './_encounter.js';

const EXIT = {map:5,x:1097,y:1176,z:-5};
const duration = 30 * 60_000;
const inside = p => p?.map === 5 && p.x >= 1088 && p.x <= 1106 && p.y >= 1161 && p.y <= 1173;

export const ROOM_ITEMS = [
  ['entry',1097,1175,0],['entry',1098,1175,0],['exit',1097,1173,1],['exit',1098,1173,1],
  ['west',1090,1171,11],['east',1104,1171,11],['north',1097,1163,11],
].map(([station,x,y,z]) => ({
  definitionId:'underworld-' + station + '-' + x, map:5,x,y,z, station,
  script:'puzzle-room-station', movable:false, itemId:['entry','exit'].includes(station)?0x1822:2472,
  name:'Puzzle Room ' + station, hue:station==='north'?0x8a5:0,
}));

function owned(api,user) {
  return findInPack(api,user,i => i.script === 'puzzle-room-key' && i.roomKey?.owner === user.serial);
}
function token(api,user,key,kind) {
  return findInPack(api,user,i => i.puzzleSession === key.serial && i.definitionId === kind);
}
function finish(api,user,key) {
  if (user) {
    for (const it of [...packItems(api,user)]) {
      if (it.puzzleSession === key.serial) forgetItem(api,it,user);
    }
    if (inside(user)) travel(api,user,EXIT);
  }
  forgetItem(api,key,user);
}
function live(api,user,key) {
  return !!key && key.roomKey.expires > Date.now() && owned(api,user) === key;
}

function source(api) {
  return { name:'puzzle-room-source',
    onUse(world,item,user) {
      if (!available(api,item,user,3)) return true;
      const previous = owned(api,user);
      if (previous && !live(api,user,previous)) finish(api,user,previous);
      if (live(api,user,previous)) {
        user.client.sendSystemMessage('Your key opens the passage at 1097, 1175. Use it within 30 minutes of receiving it.');
        return true;
      }
      choose(api,item,user,'Underworld | Puzzle Room',[
        {label:'Take a magic key for 30 minutes',accept:true},{label:'Leave the key'},
      ],row=>{
        if (!row.accept || owned(api,user)) return;
        const key = api.game.mobile.giveItem(user,{
          definitionId:'MagicKey',itemId:4114,name:'Puzzle Room key',script:'puzzle-room-key',
          movable:false, blessed:true, questItem:true, stackable:false,
          roomKey:{ owner:user.serial, expires:Date.now()+duration },
        },{randomGrid:true});
        user.client.sendSystemMessage(key ? 'Carry your key to 1097, 1175. Solve both side boxes, then the north box.'
          : 'Make room in your backpack.');
      },3);
      return true;
    },
  };
}

function personalKey(api) {
  return { name:'puzzle-room-key', hasTick:true,
    onUse(world,key,user) {
      if (live(api,user,key)) user.client?.sendSystemMessage('Puzzle Room at 1097, 1175. ' +
        Math.ceil((key.roomKey.expires-Date.now())/60_000) + ' minutes remaining.');
      return true;
    },
    onTick(world,key) {
      if (!key.roomKey || key.roomKey.expires > Date.now()) return;
      const owner = mobileBySerial(api,key.roomKey.owner);
      if (!owner) return; // resume cleanup when a disconnected owner is available
      finish(api,owner,key);
      owner.client?.sendSystemMessage('The magic key has expired.');
    },
  };
}

function solveCode(api,user,box,key,canPlay) {
  const state = user.client;
  const code = Array.from({length:3},()=>String(1+Math.floor(Math.random()*4)));
  const ask = (tries,feedback) => {
    let used = false;
    api.prompts.ask(state,{text:feedback + ' Enter 3 digits (1-4). Attempts: ' + tries},reply=>{
      if (used || state !== user.client || !canPlay() || !token(api,user,key,'GoldPuzzleKey')) return;
      used = true;
      if (reply.cancelled) return;
      const answer = String(reply.text ?? '').trim();
      if (!/^[1-4]{3}$/.test(answer)) return ask(tries,'Example: 321.');
      const remaining = [...code];
      const wrong = [];
      for (let i=0;i<3;i++) {
        if (answer[i]===code[i]) remaining[i]=null;
        else wrong.push(answer[i]);
      }
      if (!wrong.length) {
        const gem = api.game.mobile.giveItem(user,{
          definitionId:'ExperimentalGem', name:'Experimental gem', itemId:0x193f, questItem:true,
          blessed:true, gemOwner:user.serial,
        },{randomGrid:true});
        if (!gem) return state.sendSystemMessage('Make room and try again. Your keys are safe.');
        finish(api,user,key);
        return state.sendSystemMessage('You solved the north box. An experimental gem is in your backpack.');
      }
      let misplaced = 0;
      for (const digit of wrong) {
        const index = remaining.indexOf(digit);
        if (index >= 0) { misplaced++; remaining[index] = null; }
      }
      if (tries===1) return state.sendSystemMessage('The lock resets. Use the north box to try a new code.');
      const clue = answer + ' | Correct: ' + (3-wrong.length) + ' | Misplaced: ' + misplaced + '.';
      state.sendSystemMessage(clue);
      ask(tries-1,clue);
    });
  };
  ask(8,'Repeats allowed.');
}

function station(api) {
  function use(world,item,user) {
    if (!available(api,item,user,3)) return true;
    if (item.station === 'exit') { travel(api,user,EXIT); return true; }
    const key = owned(api,user);
    if (!live(api,user,key)) {
      if (key) finish(api,user,key);
      else if (inside(user)) travel(api,user,EXIT);
      user.client.sendSystemMessage('You need a magic key from 1109, 1150.');
      return true;
    }
    if (item.station === 'entry') {
      travel(api,user,{map:5,x:item.x,y:1173,z:1});
      return true;
    }
    const canPlay = () => inside(user) && available(api,item,user,3) &&
      itemBySerial(api,key.serial) === key && live(api,user,key);
    if (!canPlay()) return true;
    if (item.station==='north') {
      if (!token(api,user,key,'GoldPuzzleKey')) user.client.sendSystemMessage('First solve the west and east boxes.');
      else solveCode(api,user,item,key,canPlay);
      return true;
    }
    if (!['west','east'].includes(item.station)) return true;
    const west = item.station==='west';
    const reward = west?'CopperPuzzleKey':'GoldPuzzleKey';
    if (token(api,user,key,reward)) {
      user.client.sendSystemMessage('You already solved this box.');
      return true;
    }
    if (!west && !token(api,user,key,'CopperPuzzleKey')) {
      user.client.sendSystemMessage('Start with the west box.');
      return true;
    }
    maze(api,item,user,west?'West maze':'East maze',canPlay,()=>{
      if (token(api,user,key,reward)) return;
      const piece = api.game.mobile.giveItem(user,{
        itemId:west?4115:4114,definitionId:reward,hue:west?0x96d:0x8a5,name:west?'Copper puzzle key':'Gold puzzle key',
        puzzleSession:key.serial, questItem:true, blessed:true, movable:false, stackable:false,
      },{randomGrid:true});
      user.client.sendSystemMessage(piece ? (west?'Copper key obtained. Go east.':'Gold key obtained. Go north.')
        : 'Make room in your backpack and try again.');
    },()=>user.client.sendSystemMessage('The maze resets. Try the box again.'),3);
    return true;
  }
  return { name:'puzzle-room-station', onUse:use,
    onWalkOn(world,item,user) {
      // Landing at y=1173 must not immediately teleport a player back.
      if (item.station==='entry' && user?.y===item.y && user.x===item.x) return use(world,item,user);
    },
  };
}

export const ROOM_BUILDERS = [source, personalKey, station];
