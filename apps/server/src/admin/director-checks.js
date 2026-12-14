import {sampleEvents} from './director-cast.js';

// Probe registration, event matching and payout retry with the real quest
// functions loaded into this browser. The receipts and actors are disposable.
export function probeQuest(engine,quest) {
  const {id,name}=quest;
  const trace=[],issues=[];
  function check(condition,step,detail='') {
    trace.push({step,ok:!!condition,detail});
    if(!condition) issues.push(step);
  }
  try {
    const actor={activeQuests:[]};
    if(!id || !Array.isArray(quest.objectives) || quest.objectives.length>128)throw Error('Missing ID or invalid objective list');
    engine.registerQuest(structuredClone(quest));
    check(engine.acceptQuest(actor,id),'Accept');
    check(!engine.acceptQuest(actor,id),'Reject duplicate');
    const events=sampleEvents(quest);
    check(events.length>0,'Has objectives');
    const wrong={kind:'__probe__',target:'unrelated',amount:1};
    check(engine.notifyEvent(actor,wrong).length===0,'Ignore unrelated event');
    for(const [index,event] of events.entries()) {
      if(!event.kind || !event.target || !Number.isSafeInteger(event.amount) || event.amount<1) {
        check(false,'Invalid objective '+(index+1),JSON.stringify(event));
        continue;
      }
      engine.notifyEvent(actor,event);
      const n=actor.activeQuests[0].progress[index]??0;
      check(n>=event.amount,'Credit objective '+(index+1),`${event.kind} · ${event.target} · ${n}/${event.amount}`);
    }
    let attempts=0,paid=0;
    engine.completeQuest(actor,id,()=>{attempts++;return false;});
    check(attempts===1 && actor.activeQuests.length===1,'Keep quest on failed delivery');
    const pay=reward=>{paid++;return !!reward;};
    engine.completeQuest(actor,id,pay);
    check(paid===1 && actor.activeQuests.length===0,'Retry delivery');
    engine.completeQuest(actor,id,pay);
    check(paid===1,'No repeated payout');
  } catch(error) {check(false,'Rehearsal error',error.message);}
  return {id,name,trace,issues};
}

export function ledgerSummary(receipts) {
  const groups=new Map();
  for(const receipt of receipts) {
    const group=groups.get(receipt.kind) ?? {kind:receipt.kind,volume:0,count:0};
    for (const p of receipt.postings)if(p.delta>0)group.volume+=p.delta;
    group.count++;
    groups.set(receipt.kind,group);
  }
  return [...groups.values()].sort((a,b)=>b.volume-a.volume);
}

// This function is also embedded in the Node test generated below. Keep all
// dependencies explicit so the test only needs the repository's chain loader.
export function exerciseChain(assert,engine,expected) {
  const {id,stages}=expected;
  const player={};
  const started=engine.startChain(player,id);
  assert.ok(started.ok,started.reason);
  assert.equal(engine.startChain(player,id).reason,'already-active');
  const def=started.def;
  assert.deepEqual(def.stages.map((s,i)=>s.id??i+1),stages,'Stage list changed');
  assert.ok(stages.length,'No stages');
  let credits=0;
  for(const [index,stage] of def.stages.entries()) {
    const state=player._chainQuests[id];
    assert.equal(state.stage,index);
    assert.ok(stage.objectives?.length,'Empty stage '+index);
    const credit=()=>{credits++;return true;};
    assert.equal(engine.advanceStage(player,id,[],credit).reason,'objectives','No progress yet, stage '+index);
    for(const goal of stage.objectives) {
      const target=goal.target??goal.resource??goal.npc??goal.region??goal.spell??
        (goal.kind==='escort'?goal.fromRegion+':'+goal.toRegion:'global');
      const need=goal.count??goal.amount??1;
      assert.ok(Number.isSafeInteger(need) && need>0,'Invalid count in '+stage.id);
      state.counters[goal.kind+':'+target]=need;
      assert.ok(engine.objectiveProgress(state,goal,[]).done,'Cannot satisfy '+goal.kind+' in '+stage.id);
    }
    assert.equal(engine.advanceStage(player,id,[],()=>false).reason,'reward-delivery');
    assert.equal(state.stage,index,'Failed payout advanced the stage');
    assert.equal(engine.advanceStage(player,id,[],credit).ok,true);
    assert.equal(credits,index+1);
    assert.equal(state.stage,index+1);
  }
  assert.equal(engine.advanceStage(player,id,[],()=>{credits++;return true;}).reason,'completed');
  assert.equal(credits,stages.length,'Repeated payout');
  return credits;
}

export function chainSuite(chains) {
  const expected=chains.map(c=>({id:c.id,stages:c.stages.map(s=>s.id)}));
  if(!expected.length)throw Error('No chain definitions available.');
  return `// Run node --test <this file> from the matching NodeUO project root.
// Each stage receives synthetic counters. Spawners and event producers need separate in-world checks.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const engine=await import(pathToFileURL(resolve('apps/scripts/src/quests/chain-loader.js')));
engine.loadChains();
const expected=JSON.parse(${JSON.stringify(JSON.stringify(expected))});
${exerciseChain.toString()}
for(const row of expected)test('Chain • '+row.id,()=>exerciseChain(assert,engine,row));
`;
}

// Cells are samples of a facet, so keep the viewport relative to the occupied
// bounds. Never invent zero-population entries outside the server's top 256.
function showDensity(root,world,esc) {
  const facets=['Felucca','Trammel','Ilshenar','Malas','Tokuno','Ter Mur'];
  const cells=(world?.heatmap??[]).filter(c=>facets[c.map] && Number.isInteger(c.map) &&
    [c.x,c.y,c.players,c.ai].every(n=>Number.isSafeInteger(n) && n>=0)).slice(0,256);
  if(!cells.length) {
    root.innerHTML=`<h2>Population</h2><p>${world?'No players or AI to map.':'World samples unavailable.'}</p>`;
    return;
  }
  const step=Math.max(1,world.cellSize|0);
  const maps=[...new Set(cells.map(c=>c.map))];
  root.innerHTML=`<div class="dir-row"><h2>Population</h2><span class="dir-spacer"></span>
    <select aria-label="Population map" data-map>${maps.map(map=>`<option value="${map}">${facets[map]}</option>`).join('')}</select>
    <select aria-label="Population filter" data-filter><option value="all">Everyone</option>
    <option value="players">Players</option><option value="ai">AI</option></select></div>
    <p>Up to 256 priority cells across all facets · ${step} × ${step} tiles · green includes players, ochre is AI only. Open a cell in the map editor.</p>
    <div data-density></div>`;
  const map=root.querySelector('[data-map]'),group=root.querySelector('[data-filter]');
  function draw(){
    const weight=c=>group.value==='all'?c.players+c.ai:c[group.value];
    const rows=cells.filter(c=>c.map===+map.value && weight(c)>0).sort((a,b)=>weight(b)-weight(a));
    const density=root.querySelector('[data-density]');
    if(!rows.length){density.textContent='No matching cells.';return;}
    const origin=axis=>Math.min(...rows.map(c=>c[axis]));
    const range=axis=>Math.max(...rows.map(c=>c[axis]))-origin(axis);
    const dx=range('x'),dy=range('y');
    const left=origin('x')+dx/2,top=origin('y')+dy/2;
    const scale=88/Math.max(step,dx,dy*2);
    const link=c=>`/editor?facet=${c.map}&amp;x=${c.x+(step>>1)}&amp;y=${c.y+(step>>1)}`;
    const title=c=>`${c.x}, ${c.y} · ${c.players} ${c.players===1?'player':'players'} · ${c.ai} AI`;
    density.innerHTML=`<div class="dir-density" role="group" aria-label="Occupied cells">
      ${rows.slice().reverse().map(c=>`<a href="${link(c)}" target="_blank" rel="noopener" tabindex="-1"
        aria-label="${esc(title(c))}" title="${esc(title(c))}" class="${c.players?'populated':''}"
        style="left:${50+scale*(c.x-left)}%;top:${50+2*scale*(c.y-top)}%;width:${8+14*Math.sqrt(weight(c)/weight(rows[0]))}px"></a>`).join('')}
      </div>
      <div class="dir-hotspots">${rows.map(c=>`<a href="${link(c)}" target="_blank" rel="noopener">${esc(title(c))} ↗</a>`).join('')}</div>`;
  }
  map.onchange=group.onchange=draw;
  draw();
}

export async function worldChecks({host,esc,call,signal,handle,notify,engine,download}) {
  host.innerHTML=`<div class="dir-box">
    <div class="dir-row"><div class="dir-label">Read-only rehearsal</div><span class="dir-spacer"></span>
      <button data-report disabled>Export report</button><button data-run class="primary">Run again</button></div>
    <p data-status role="status"></p><div data-counts class="dir-metrics"></div>
    <p>Each synthetic player exercises quest acceptance, objectives, failed delivery, retry and duplicate protection. This checks event handling. Confirm actual spawn locations separately in the map editor.</p>
    <div class="dir-row"><label>Find a quest<input type="search" data-query></label>
      <label><input type="checkbox" data-issues> Issues only</label></div>
    <div data-traces></div>
    <div class="dir-row"><button data-prev>Previous</button><span data-page></span><button data-next>Next</button></div>
    <div data-chain></div>
    </div>
    <div class="dir-columns"><div data-world class="dir-box"></div>
      <div class="dir-reports"><div data-scripts class="dir-box"></div>
      <div data-ledger class="dir-box"></div><div data-activity class="dir-box"></div></div></div>`;
  const $=sel=>host.querySelector(sel);
  let page=0,report;
  const pageSize=10;
  function show() {
    const q=$('[data-query]').value.trim().toLowerCase();
    const rows=(report?.quests??[]).filter(row=>(!$('[data-issues]').checked || row.issues.length)
      && `${row.id} ${row.name}`.toLowerCase().includes(q));
    const total=Math.max(1,Math.ceil(rows.length/pageSize));
    page=Math.min(total-1,Math.max(0,page));
    $('[data-prev]').disabled=page===0;
    $('[data-next]').disabled=page===total-1;
    $('[data-page]').textContent=`${page+1} / ${total} · ${rows.length} ${rows.length===1?'quest':'quests'}`;
    $('[data-traces]').innerHTML=rows.slice(page*pageSize,(page+1)*pageSize).map(row=>`
      <details><summary><span class="${row.issues.length?'dir-warning':'dir-ok'}">${row.issues.length?'! '+row.issues.length:'✓'}</span>
      ${esc(row.name??row.id)} · <small>${esc(row.id)}</small></summary>
      <ol>${row.trace.map(t=>`<li class="${t.ok?'':'dir-warning'}">${esc(t.step)} ${esc(t.detail)}</li>`).join('')}</ol></details>`).join('') || '<p>No matching quests.</p>';
  }
  $('[data-query]').oninput=$('[data-issues]').onchange=()=>{page=0;show();};
  $('[data-prev]').onclick=()=>{page--;show();};
  $('[data-next]').onclick=()=>{page++;show();};
  $('[data-report]').onclick=()=>download('nodeuo-rehearsal.json',report);
  const bar=(title,current,max,description)=>`<div class="dir-bar">
    <span>${esc(title)}</span><b>${esc(description)}</b><progress value="${Number(current)}" max="${Math.max(1,max)}"></progress></div>`;
  const run=handle(async()=>{
    $('[data-run]').disabled=true;
    $('[data-report]').disabled=true;
    try {
      notify('Reading quests, chain definitions and activity counters…');
      const [registered,chains,ledger,activity,insights]=await Promise.allSettled([
        call('GET','/api/quests'),call('GET','/api/quests/chains/diagnostics'),
        call('GET','/api/operations/economy-ledger?limit=250'),call('GET','/api/game-systems/telemetry'),
        call('GET','/api/operations/insights'),
      ]);
      signal.throwIfAborted();
      if(registered.status==='rejected')throw registered.reason;
      const quests=[];
      for(const [i,quest] of registered.value.quests.entries()){
        if(i>0 && i%64===0){
          await new Promise(resolve=>setTimeout(resolve,0));
          signal.throwIfAborted();
        }
        quests.push(probeQuest(engine,quest));
      }
      quests.sort((a,b)=>b.issues.length-a.issues.length);
      const failed=quests.filter(row=>row.issues.length).length;
      const metrics=[[quests.length,'Registry quests'],[failed,'With issues'],[chains.value?.chainCount??'—','Story chains'],
        [chains.value?.unsupported?.length??'—','Review objectives']];
      $('[data-counts]').innerHTML=metrics.map(([n,title])=>`<div><b>${esc(n)}</b>${title}</div>`).join('');
      $('[data-chain]').innerHTML=chains.value?`<h3>Chain stage checks</h3><p>${chains.value.chains.reduce((sum,c)=>sum+c.stages.length,0)} stages · ${chains.value.unsupported.length} objectives ${chains.value.runtimeChecked?'without a registered progress source':'to verify manually while the chain runtime is offline'}.</p>
        <button data-suite ${chains.value.chains.length?'':'disabled'}>Export chain tests</button>
        <p>Run <code>node --test &lt;file&gt;</code> from the matching repository root. Tests simulate objective counters and reward delivery for each stage.</p>
        ${chains.value.unsupported.slice(0,40).map(t=>`<p>${esc(t.chain)} / ${esc(t.stage)} · ${esc(t.kind)} ${esc(t.target)}</p>`).join('')}`:
        '<p>Chain diagnostics unavailable.</p>';
      if(chains.value)$('[data-suite]').onclick=handle(()=>download('nodeuo-chains.test.mjs',chainSuite(chains.value.chains),'text/javascript'));
      const receipts=ledger.value?.receipts??[];
      showDensity($('[data-world]'),insights.value?.world,esc);
      const slow=(insights.value?.scripts??[]).filter(s=>Number.isFinite(s.maxMs)).slice(0,8);
      $('[data-scripts]').innerHTML=`<h2>Script peaks</h2><p>${slow.length?
        'Largest recorded callback times · milliseconds':insights.value?'No timed callbacks yet.':'Script timings unavailable.'}</p>
        ${slow.map(row=>bar(row.file,row.maxMs,slow[0].maxMs,row.maxMs.toFixed(2)+' ms')).join('')}`;
      const volumes=ledgerSummary(receipts);
      $('[data-ledger]').innerHTML=`<h2>Transfer volume</h2><p>${ledger.value && !ledger.value.unavailable?
        `Last ${receipts.length} receipts · credits counted once per posting`:'Ledger unavailable'}</p>
        ${volumes.slice(0,10).map(row=>bar(row.kind,row.volume,volumes[0].volume,`${row.volume.toLocaleString()} · ${row.count} tx`)).join('')}`;
      const engagement=(activity.value?.rows??[]).filter(a=>a.started).sort((a,b)=>b.started-a.started)
        .map(({systemId,started,completed})=>({systemId,started,completed:completed??0}));
      $('[data-activity]').innerHTML=`<h2>Completed activities</h2><p>${activity.value?'Completions / starts · busiest first':'Activity telemetry unavailable'}</p>
        ${engagement.slice(0,10).map(row=>bar(row.systemId,row.completed,row.started,`${row.completed} / ${row.started}`)).join('')}`;
      report={schema:1,at:new Date().toISOString(),quests,chainChecks:chains.value?.unsupported??null,
        transfers:ledger.value && !ledger.value.unavailable?volumes:null,engagement:activity.value?engagement:null};
      page=0;show();
      $('[data-report]').disabled=false;
      notify(quests.length?`Checked ${quests.length} ${quests.length===1?'quest':'quests'}. Open a row for the event trace.`:'Quest registry empty. No playthroughs ran.',!quests.length);
    } finally { $('[data-run]').disabled=false; }
  });
  $('[data-run]').onclick=run;await run();
}
