import {
  POLICIES, PROJECTS, readTown, closesAt, pledge, residentOf, ballot, patrol, serveTown,
} from './_council.js';
import { portRestockRate } from './_port-news.js';

function chamber(api,state,history = 0) {
  const actor = state.mobile;
  if (!actor || state._closed) return;
  const city = api.systems?.maginciaPlants?.district?.(actor);
  if (!city) return state.sendSystemMessage('Visit a Trammel market in Britain, Vesper, Moonglow, Trinsic, Magincia, Yew or Minoc.');
  const now = Date.now();
  const town = readTown(api.world,city,now,true);
  const term = town.term;
  const member = residentOf(town,actor);
  const hour = Math.floor(api.dayNight?.hourOfDay?.(now) ?? 12);
  const layout = ['{ page 0 }','{ resizepic 0 0 5054 542 438 }','{ checkertrans 10 10 522 418 }'];
  const texts = [];
  const controls = new Map();
  function line(x,y,value,hue = 1153,width = 520-x) {
    layout.push('{ croppedtext '+x+' '+y+' '+width+' 22 '+hue+' '+texts.length+' }');
    texts.push(value);
  }
  function button(x,y,title,action,width) {
    const id = controls.size+1;
    controls.set(id,action);
    layout.push('{ button '+x+' '+y+' 4005 4007 1 0 '+id+' }');
    line(x+34,y,title,1153,width);
  }
  line(24,22, city + '  /  Chamber of the Seven Ports',53);
  line(24,48,'Shard hour ' + hour + '   |   Ballot closes ' + new Date(closesAt(now)).toISOString().slice(0,10) + ' UTC',70);
  const record = town.history[history-1];
  if (record) {
    line(24,88, 'Week ending ' + new Date((record.term+1)*7*86400000-3*86400000).toISOString().slice(0,10),53);
    line(24,124, 'Mandate   /   ' + (POLICIES[record.elected] ?? 'No majority'));
    PROJECTS.forEach((name,i) => line(24,160+26*i, name + '   ' + record.works[i] + ' duties   |   ' + record.votes[i] + ' votes'));
    line(24,254,'Roll of honour',70);
    record.champions.forEach((name,i) => line(24,278+i*24,name));
    if (history > 1) button(24,360,'Newer',() => history-1);
    if (history < town.history.length) button(164,360,'Older',() => history+1);
    button(24,393,'Council',() => 0);
  } else {
    const supplied = api.systems.maginciaPlants.regionalMarket?.(api.world, actor, now);
    const bonus = Math.round(100 * (portRestockRate(town, supplied, hour) - 1));
    line(24,82,'Mandate   /   ' + (POLICIES[town.policy] ?? 'Open assembly') + '   |   Restocking +' + bonus + '%',53);
    line(24,112,'Carry out one duty to vote. Each duty counts once per UTC day.');
    line(24,138,'Spend 100 gold in one purchase, craft or patrol from 21 to 05.');
    line(24,164,'Winning duty earns double loyalty next week. Ties give no bonus.');
    PROJECTS.forEach((name,i) => {
      const x = 24 + i*169;
      line(x,205,name + '  ·  ' + town.works[i],70,157);
      line(x,230,town.votes[i] + ' votes',1153,156);
      if (member?.contributed && member.vote < 0) {
        button(x,256,POLICIES[i],() => ballot(api,actor,city,term,i,Date.now()),132);
      } else line(x,256,POLICIES[i],member?.vote === i ? 53 : 1153,157);
    });
    if (member) {
      line(24,296,'Your household  ·  ' + member.renown + ' duties   |   Vote   ' + (POLICIES[member.vote] ?? 'Open'));
      button(24,335, member.patrol ? 'Check in' : 'Start patrol',() => patrol(api,actor,city,Date.now()));
    } else button(24,335,'Join the register',() => pledge(api,actor,city,Date.now()));
    if (town.history.length) button(235,335,'Town chronicles',() => 1);
    button(24,393,'Refresh',() => 0);
  }
  line(399,393,'Right-click exits');
  api.gumps.send(state, {
    definitionId:'server:commands-system-council:chamber', gumpId:0x43495649, layout:layout.join(' '), texts,
  },({buttonId})=>{
    if (state._closed || state.mobile !== actor || actor.client !== state || !controls.has(buttonId)) return;
    if (api.systems.maginciaPlants.district(actor) !== city) return state.sendSystemMessage('Return to '+city+' to continue.');
    const result = controls.get(buttonId)();
    if (typeof result === 'string') state.sendSystemMessage(result);
    chamber(api,state,Number.isInteger(result) ? result : 0);
  });
}

export default function register(api) {
  api.commands.register({ name:'council', aliases:['townhall'],access:'Player',
    help:'[council — join the local register, serve your town and elect a weekly mandate.',
    run:({state})=>chamber(api,state),
  });
  api.lifecycle?.event?.(api.events,'craft:completed',({player,result}) => {
    if (result?.ok) serveTown(api,player,1);
  });
  return () => api.commands.unregister('council');
}
