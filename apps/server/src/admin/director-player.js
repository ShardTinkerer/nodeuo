export function questTest(row) {
  if(!['chain','quest'].includes(row.kind) || typeof row.ready!=='boolean')throw Error('Choose an active quest with measurable objectives.');
  const sample=JSON.stringify({
    id:row.id,stage:row.stage,counters:row.counters,ready:row.ready,
    goals:row.goals.map(({kind,target,current,required,packed})=>({kind,target,current,required,packed})),
  });
  const setup=`// Run from the repository root with node --test <this file>.
// Contains public quest IDs and progress counts. No production player IDs or inventory.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const sample=JSON.parse(${JSON.stringify(sample)});
const load=path=>import(pathToFileURL(resolve(path)));
`;
  if(row.kind==='chain')return setup+`
const chain=await load('apps/scripts/src/quests/chain-loader.js');
test('Chain stage • '+sample.id,()=>{
  chain.loadChains();
  const definition=chain.getChain(sample.id);
  const stage=definition?.stages?.[sample.stage];
  assert.ok(stage,'The captured stage is missing');
  assert.equal(stage.objectives.length,sample.goals.length);
  const items=sample.goals.flatMap(g=>g.kind==='collect' && g.packed>0 ? [{definitionId:g.target,amount:g.packed}] : []);
  const state={stage:sample.stage,counters:sample.counters,completed:false};
  for(const [index,goal] of sample.goals.entries()){
    const current=chain.objectiveProgress(state,stage.objectives[index],items);
    assert.equal(current.required,goal.required);
    assert.equal(current.current,goal.current);
  }
  const actor={_chainQuests:{[sample.id]:state}};
  const attempt=chain.advanceStage(actor,sample.id,items,()=>false);
  assert.equal(attempt.reason,sample.ready?'reward-delivery':'objectives');
  assert.equal(state.stage,sample.stage);
  assert.equal(chain.advanceStage(actor,sample.id,items,()=>true).ok,sample.ready);
});
`;
  return setup+`
const engine=await load('apps/server/src/systems/quests/quests.js');
test('Registry completion gate • '+sample.id,()=>{
  const objectives=sample.goals.map(g=>({kind:g.kind,target:g.target,count:g.required}));
  engine.registerQuest({id:sample.id,objectives,reward:{gold:1}});
  const progress=Object.fromEntries(sample.goals.map((g,i)=>[i,g.current]));
  const actor={activeQuests:[{id:sample.id,progress}]};
  let calls=0;
  engine.completeQuest(actor,sample.id,()=>{calls++;return false;});
  assert.equal(calls,Number(sample.ready));
  assert.equal(actor.activeQuests.length,1);
  assert.equal(!!engine.completeQuest(actor,sample.id,()=>true),sample.ready);
  assert.equal(actor.activeQuests.length,sample.ready?0:1);
});
`;
}

const loc=p=>[p.map,p.x,p.y,p.z].join(' / ');
const time=t=>new Date(t).toLocaleTimeString();

export async function playerInspector({host,esc,call,handle,notify,signal,endWatch,download}){
  const $=sel=>host.querySelector(sel);
  host.innerHTML=`<div class="dir-box"><div class="dir-label">Observed quest progress</div>
    <div class="dir-row"><label>Player or serial<input type="search" data-find maxlength="80"></label><button data-search>Find</button>
    <label>Character<select data-player></select></label><button data-get>Inspect</button>
    <span class="dir-spacer"></span><button class="primary" data-watch>Watch for 5 min</button></div>
    <p data-status role="status"></p><div data-ticker></div>
    <p>Observation starts on demand. Up to 64 samples stay in this tab. The server captures the last 128 kill, crafting and practice events for five minutes. Sampling is suspended in hidden tabs.</p>
    </div>
    <div class="dir-columns"><div data-quests class="dir-box"></div><div class="dir-box"><div class="dir-label">Chain event log</div><div data-events></div></div></div>`;
  const player=$('[data-player]');
  let serial,watching=false,samples=[],timer=0,pending=false,request=0,selected=null;
  function paint(index) {
    const frame=samples[index];
    if(!frame)return;
    selected=index===samples.length-1 ? null : frame;
    const rows=frame.quests;
    const eventRows=frame.events??[];
    $('[data-ticker]').innerHTML=`<div class="dir-row"><button data-earlier ${index===0?'disabled':''}>←</button>
      <span>Sample ${index+1} / ${samples.length} · ${time(frame.at)}</span><button data-later ${index===samples.length-1?'disabled':''}>→</button>
      <button data-latest ${selected?'':'disabled'}>Latest</button>
      <span>Map / X / Y / Z · ${esc(loc(frame.location))}</span>
      <span>Pack · ${frame.hasPack==null?'unknown':frame.hasPack?'present':'missing'}</span>
      </div>`;
    $('[data-earlier]').onclick=()=>paint(index-1);
    $('[data-later]').onclick=()=>paint(index+1);
    $('[data-latest]').onclick=()=>paint(samples.length-1);
    const expanded=new Map(Array.from($('[data-quests]').querySelectorAll('details'),el=>[el.dataset.key,el.open]));
    $('[data-quests]').innerHTML=rows.map((row,i)=>`<details data-key="${esc(row.kind+'/'+row.id)}" ${(expanded.get(row.kind+'/'+row.id)??i===0)?'open':''}>
      <summary>${esc(row.kind)} / ${esc(row.name||row.id)} ${row.stageName?'· '+esc(row.stageName):''}</summary>
      <p class="${row.ready?'dir-ok':'dir-warning'}">${esc(row.reason)}</p>
      ${(row.goals??[]).map(g=>`<div class="dir-bar">
        <span>${esc(g.kind)} · ${esc(g.target)} ${g.packed!=null?' · '+esc(g.packed)+' in pack':''}
        ${g.minutes!=null?' · '+esc(g.minutes)+' minutes':''}</span>
        <b>${esc(g.current)} / ${esc(g.required)}</b>
        <progress value="${Number(g.current)}" max="${Math.max(1,g.required)}"></progress></div>`).join('')}
      ${typeof row.ready==='boolean' && row.kind!=='mondain' && !frame.truncated?
        `<button data-test="${i}">Export completion test</button>`:''}</details>`).join('') || '<p>No recorded quest entries.</p>';
    $('[data-events]').innerHTML=eventRows.slice().reverse().map(e=>
      `<div class="dir-event"><time>${time(e.at)}</time> · ${esc(e.name)}<br>
      ${esc(e.target)} · ${esc(loc(e.location))}
      ${e.excluded?`<div class="dir-warning">Excluded from chains · ${esc(e.excluded)}</div>`:''}</div>`).join('')||
      '<p>No captures before this sample. Compare recorded targets with the active objectives.</p>';
    $('[data-quests]').onclick=handle(e=>{
      const b=e.target.closest('button[data-test]');
      if(!b)return;
      download('nodeuo-quest.test.mjs',questTest(rows[+b.dataset.test]),'text/javascript');
    });
  }
  function stop(){
    if(watching && serial)endWatch(serial);
    watching=false;
    clearInterval(timer);
    $('[data-watch]').textContent='Watch for 5 min';
    player.disabled=$('[data-search]').disabled=false;
  }
  const address=()=>'/api/quests/player/'+encodeURIComponent(serial);
  async function snapshot(){
    if(pending || !player.value)return;
    const id=++request;
    pending=true;
    try {
      if(serial!==player.value){samples=[];selected=null;serial=player.value;}
      const frame=await call('GET',address());
      if(id!==request || serial!==player.value)return;
      if(watching && !frame.until)stop();
      if(samples.length>=64)samples.shift();
      samples.push(frame);
      paint(selected?Math.max(0,samples.indexOf(selected)):samples.length-1);
      const note=frame.truncated?' · partial inventory or quest sample':'';
      notify((watching?'Observing until '+time(frame.until):'Current objective counters · no reward is issued')+note,frame.truncated);
    } catch (error) {
      stop();
      if(!signal.aborted)notify(error.message,true);
    } finally {
      pending=false;
      if(!signal.aborted && id===request && serial!==player.value)snapshot();
    }
  }
  async function search(){
    if(watching)return;
    const id=++request;
    const results=await call('GET','/api/mobiles?players=1&limit=100&filter='+encodeURIComponent($('[data-find]').value.trim()));
    if(id!==request || watching)return;
    player.innerHTML=results.mobiles.map(p=>`<option value="${esc(p.serial)}">${esc(p.name)} · ${esc(p.serial)}</option>`).join('');
    serial=null;samples=[];selected=null;
    $('[data-ticker]').replaceChildren();$('[data-quests]').replaceChildren();$('[data-events]').replaceChildren();
    $('[data-get]').disabled=$('[data-watch]').disabled=!player.value;
    notify(results.count?`${results.mobiles.length} / ${results.count} players. Select a character to inspect.`:'No matching players.');
  }
  $('[data-watch]').onclick=handle(async()=>{
    if(watching){stop();notify('Stopped. Previous samples stay available in this tab.');return;}
    if(pending||!player.value)return;
    serial=player.value;
    samples=[];selected=null;
    player.disabled=$('[data-search]').disabled=$('[data-watch]').disabled=true;
    try{
      const data=await call('POST',address(),{watch:true});
      if(!data.ok)throw Error('Cannot observe this player.');
      watching=true;
      $('[data-watch]').textContent='Stop recording';
      timer=setInterval(()=>{if(Date.now()>=data.until)stop();else if(!document.hidden)snapshot();},5000);
      await snapshot();
    } finally {
      $('[data-watch]').disabled=false;
      if(!watching)stop();
    }
  });
  $('[data-search]').onclick=handle(search);
  $('[data-get]').onclick=snapshot;
  player.onchange=snapshot;
  $('[data-find]').onkeydown=e=>{if(e.key==='Enter'&&!pending&&!watching)$('[data-search]').click();};
  signal.addEventListener('abort',stop,{once:true});
  await search();
}
