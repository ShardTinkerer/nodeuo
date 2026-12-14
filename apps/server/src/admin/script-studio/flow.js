// A deliberately small rule language. Only the server renders source.
// The inspector can re-open an exact generated file, never hand-written JS.
export const triggers = { command:'Command', item:'Use item', enter:'Enter region', leave:'Leave region', login:'Player login' };
export const checks = {
  health:'Health below %', mana:'Mana below %', hour:'Hour on shard', facet:'Map number',
  carries:'Carries item ID', guild:'Has guild', alive:'Is alive',
};
export const actions = { message:'Private message', sound:'Private sound', effect:'Visible effect', log:'Server log' };
const mark='// @nodeuo-flow-v1 ';
const accessLevels=['Player','Counselor','Seer','GM','Admin'];
const text=(value,n)=>String(value??'').replace(/[\u0000-\u001f\u2028\u2029]/g,' ').trim().slice(0,n);
const int=(n,max,min=0)=>{
  if ((typeof n!=='number' && typeof n!=='string') || !String(n).trim() || !Number.isInteger(Number(n)) || Number(n)<min || Number(n)>max) {
    throw Error('Use an integer between '+min+' and '+max+'.');
  }
  return Number(n);
};

export function normalize(raw) {
  const clean=(list,isCheck)=>{
    if (!Array.isArray(list)||list.length>12) throw Error('Choose at most 12 blocks per section.');
    return list.map(row=>{
      const kind=row?.kind;
      if (!Object.hasOwn(isCheck?checks:actions,kind)) throw Error('Unknown block.');
      const node={kind};
      if (isCheck) node.invert=!!row.invert;
      switch (kind) {
        case 'message': case 'log':
          node.value=text(row.value,240);
          if (!node.value) throw Error('Write the message for each action.');
          break;
        case 'hour':
          node.value=int(row.value,23); node.end=int(row.end,23);
          if(node.value===node.end) throw Error('Choose two different hours.');
          break;
        case 'health': case 'mana': node.value=int(row.value,100); break;
        case 'facet': node.value=int(row.value,255); break;
        case 'guild': case 'alive': break;
        default: node.value=int(row.value,65535,1);
      }
      return node;
    });
  };
  if (!Object.hasOwn(triggers,raw?.trigger)) throw Error('Choose a trigger.');
  const id=text(raw.id,96).toLowerCase();
  if (!/^[a-z][a-z0-9]*(?:[-_.][a-z0-9]+)*$/.test(id)) throw Error('Use a lowercase script ID without spaces.');
  const flow={id,trigger:raw.trigger};
  if (flow.trigger==='command') {
    if (!accessLevels.includes(raw.access)) throw Error('Choose the command access level.');
    flow.access=raw.access;
  }
  if (['enter','leave'].includes(raw.trigger)) {
    flow.region=text(raw.region,100);
    if (!flow.region) throw Error('Choose a region name.');
  }
  flow.mode=raw.mode==='any'?'any':'all';
  flow.checks=clean(raw.checks,true);
  flow.yes=clean(raw.yes,false);
  flow.no=clean(raw.no,false);
  if (!flow.yes.length) throw Error('Add at least one action to the first branch.');
  if (!flow.checks.length && flow.no.length) throw Error('Add a condition or remove the unused alternative branch.');
  return flow;
}

// Also embedded verbatim in generated standalone ES modules. No UI state.
function matches(node, actor, hour, hasItem) {
  let pass = false;
  switch (node.kind) {
    case 'health': pass = actor.hpMax > 0 && actor.hp * 100 < actor.hpMax * node.value; break;
    case 'mana': pass = actor.manaMax > 0 && actor.mana * 100 < actor.manaMax * node.value; break;
    case 'facet': pass = actor.map === node.value; break;
    case 'guild': pass = !!actor._guild; break;
    case 'alive': pass = !actor.ghost && actor.hp > 0; break;
    case 'carries': pass = hasItem(node.value); break;
    case 'hour': pass = node.value < node.end
      ? hour >= node.value && hour < node.end : hour >= node.value || hour < node.end; break;
  }
  return node.invert ? !pass : pass;
}

export function simulateFlow(flow, actor, hour, inventory) {
  const results=flow.checks.map(node=>matches(node,actor,hour,id=>inventory.includes(id)));
  const passed=!results.length || (flow.mode==='any'?results.some(Boolean):results.every(Boolean));
  return {passed,results,steps:passed?flow.yes:flow.no};
}

function perform(api, actor, step) {
  const text = String(step.value).replaceAll('{name}', () => actor.name ?? 'traveller');
  switch (step.kind) {
    case 'message': actor.client.sendSystemMessage(text); break;
    case 'log': api.log(text); break;
    case 'sound': actor.client.send(api.protocol.playSound({
      soundId: step.value, x: actor.x, y: actor.y, z: actor.z,
    })); break;
    case 'effect': api.game.sendToClientsNear(actor, api.protocol.huedEffect({
      kind: api.protocol.EffectKind.FromSource, from: actor.serial, to: actor.serial,
      itemId: step.value, fromX: actor.x, fromY: actor.y, fromZ: actor.z,
      toX: actor.x, toY: actor.y, toZ: actor.z, speed: 10, duration: 12, hue: 0,
    })); break;
  }
}

function registerBody(api, flow) {
  const run = actor => {
    if (!actor?.client) return;
    const hour = api.dayNight.hourOfDay();
    const hasItem = id => !!api.game.inventory.findInPack(actor, item => item.itemId === id);
    const test = node => matches(node, actor, hour, hasItem);
    const passed = !flow.checks.length || (flow.mode === 'any' ? flow.checks.some(test) : flow.checks.every(test));
    for (const step of passed ? flow.yes : flow.no) perform(api, actor, step);
  };
  if (flow.trigger === 'command') {
    const registered = api.lifecycle.command({ name: flow.id, access: flow.access, help: '[' + flow.id, run: ctx => run(ctx.sender) });
    if (registered === null) throw Error('Command registration rejected: ' + flow.id);
  } else if (flow.trigger === 'item') {
    if (api.itemScripts.get?.(flow.id)) throw Error('Item behavior already registered: ' + flow.id);
    const onUse = api.lifecycle.guard('item:' + flow.id, (_world, _item, user) => { run(user); return true; });
    api.itemScripts.register({ name: flow.id, onUse });
    return () => api.itemScripts.unregister(flow.id);
  } else if (flow.trigger === 'login') {
    api.lifecycle.event('player:login', payload => run(payload.mobile ?? payload.player ?? payload.state?.mobile));
  } else {
    const hook = flow.trigger === 'enter' ? 'onEnterRegion' : 'onLeaveRegion';
    const callback = api.lifecycle.guard('region:' + flow.id, run);
    api.lifecycle.onDispose(api.systems.regionOnEnter[hook](flow.region, callback), 'region-hook');
  }
}

export function generateFlow(input) {
  try {
    const flow=normalize(input);
    const source=[mark+JSON.stringify(flow),'// Edit in Script Studio. Hand edits switch this file to source mode.',
      'const rule = '+JSON.stringify(flow,null,2)+';',matches.toString(),perform.toString(),registerBody.toString(),
      'export default function register(api) {\n  return registerBody(api, rule);\n}\n'].join('\n\n').replaceAll('\r\n','\n');
    return {ok:true,source,path:'authored/flows/'+flow.id+'.js',flow};
  } catch (error) { return {ok:false,errors:[error.message],source:''}; }
}

export function readFlow(source) {
  if (!source.startsWith(mark)) return null;
  try {
    const generated=generateFlow(JSON.parse(source.slice(mark.length,source.indexOf('\n'))));
    return generated.ok && source.replaceAll('\r\n','\n')===generated.source ? generated.flow : null;
  } catch { return null; }
}
