import { mobileBySerial } from '../_entities.js';
import { destroyItemBySerial } from '../_items.js';
import { packItems } from '../_inventory.js';
import { openStandardList } from '../commands/_standard-list-gump.js';

const exchanges = new Map([
  ['honest-beggar', {chain:'honest-beggar', stage:0, kind:'give', target:'honest-beggar', label:'Give 50 gold to the beggar'}],
  ['well-keeper', {chain:'battered-bucket', stage:0, kind:'deliver', target:'bucket', label:'Hand over a bucket'}],
]);

function reachable(api, player, npc) {
  return !!player.client && player.client.mobile === player && !player.ghost && player.hp > 0
    && !npc.isPlayer && !npc.client && !npc.hidden && npc.hp > 0
    && mobileBySerial(api,npc.serial) === npc && npc.map === player.map
    && (npc.nodeUOWorldLayer || 'base') === (player.nodeUOWorldLayer || 'base')
    && Math.max(Math.abs(player.x-npc.x),Math.abs(player.y-npc.y)) <= 2;
}

// The keeper presents the three stones in a normal UO choice window.
// Only the keeper knows the solution and how many correct picks were made.
function trialOfMind(api, player, npc) {
  const chains = api.systems?.questChains;
  const progress = chains?.status?.(player, 'sacred-quest');
  const state = player.client;
  const active = () => progress && !progress.completed && progress.stage === 1
    && !progress.counters['use:trinity-stone-puzzle']
    && chains.status(player,'sacred-quest') === progress
    && player.client === state && reachable(api,player,npc);
  if (!api.gumps?.send || !active()) return false;
  const stones = ['Body','Mind','Spirit'];
  const remaining = [...stones];
  const take = () => remaining.splice(Math.floor(Math.random()*remaining.length),1)[0];
  const order = [take(),take(),take()];
  const hint = order[0] + ' before ' + order[1] + '. ' + order[2] + ' last.';
  function show(step) {
    let handled = false;
    openStandardList(api,state,{
      title: 'Trial of Mind (' + (step+1) + '/3)  ' + hint,
      gumpId: 0x43484e54,
      rows: stones.map(label => ({label})),
      onSelect({label}) {
        if (handled) return;
        handled = true;
        if (!active()) return;
        if (order[step] !== label) {
          state.sendSystemMessage('The stones fall silent. Speak to the keeper to start again.');
          return;
        }
        if (step < 2) return show(step+1);
        chains.recordAction(player,'use','trinity-stone-puzzle');
        state.sendSystemMessage('The stones resonate. Claim the Trial of Mind reward in [chain list.');
      },
    });
  }
  show(0);
  return true;
}

export function offerExchange(api, player, npc, name) {
  if (name === 'trinity-keeper') return trialOfMind(api, player, npc);
  const request = exchanges.get(name);
  if (!request || !reachable(api,player,npc)) return false;
  const chains = api.systems?.questChains;
  const progress = chains?.status?.(player, request.chain);
  const key = request.kind + ':' + request.target;
  const cost = request.kind === 'give' ? 50 : 1;
  const active = () => progress && !progress.completed && progress.stage === request.stage
    && !progress.counters[key] && chains.status(player,request.chain) === progress;
  if (!active() || !api.gumps?.send) return false;
  const state = player.client;
  let handled = false;
  openStandardList(api,state,{
    title: npc.name, rows:[{label:request.label,accept:true},{label:'Cancel'}], gumpId:0x43484e58,
    onSelect(row) {
      if (handled) return;
      handled = true;
      if (!row.accept || player.client !== state || !active() || !reachable(api, player, npc)) return;
      const candidates = [...packItems(api,player)].filter(item => {
        if (item.container || item.locked || item.blessed || item.accountBound || item.insured || item.movable === false) return false;
        if (request.kind === 'give') return item.itemId === 0xeed;
        return ['bucket','q-battered-bucket'].includes(String(item.definitionId).toLowerCase());
      });
      if (candidates.reduce((n,item)=>n + Math.max(0, item.amount ?? 1),0) < cost) {
        state.sendSystemMessage(request.kind==='give'?'You need 50 gold in your backpack.':'Bring an empty bucket in your backpack.');
        return;
      }
      let remaining=cost;
      const packets=[];
      for (const item of candidates) {
        const take=Math.min(remaining,item.amount??1);
        if (take<=0) continue;
        if (take === (item.amount??1)) {
          if (!destroyItemBySerial(api,item.serial)) return;
          packets.push(api.protocol?.removeEntity?.(item.serial));
        } else {
          item.amount -= take;
          packets.push(api.protocol?.containerContentUpdate?.(item,item.parent));
        }
        remaining-=take;
        if (!remaining) break;
      }
      chains.recordAction(player,request.kind,request.target,cost);
      for (const packet of packets) if (packet) state.send(packet);
      state.sendSystemMessage('Delivery accepted. Use [chain advance '+request.chain+'.');
    },
  });
  return true;
}
