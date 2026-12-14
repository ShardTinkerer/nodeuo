import { actions,checks,normalize,simulateFlow } from './flow.js';

function describe(check,{actor,hour,inventory}) {
  const values = {
    hour:`${hour}h ∈ [${check.value}, ${check.end})`,
    health:`${actor.hp}% < ${check.value}%`,
    mana:`${actor.mana}% < ${check.value}%`,
    facet:`${actor.map} = ${check.value}`,
    guild:actor._guild?'Member':'No membership',
    carries:`Item ${check.value} · ${inventory.includes(check.value)?'in pack':'missing'}`,
    alive:actor.hp>0 && !actor.ghost?'Alive':'Dead',
  };
  return (check.invert?'Invert · ':'')+values[check.kind];
}

// The generated runtime short-circuits some/every. Skipped checks must not
// appear in the stepper merely because the overview calculated all values.
export function rehearse(raw, sample) {
  const flow=normalize(raw);
  const {actor,hour,inventory}=sample;
  const result=simulateFlow(flow,actor,hour,inventory);
  const branch=result.passed?'yes':'no';
  const frames=[];
  let stop=false;
  for(let i=0;i<flow.checks.length && !stop;i++){
    const check=flow.checks[i], ok=result.results[i];
    frames.push({group:'checks',index:i,ok,title:checks[check.kind],value:describe(check,sample)});
    stop=flow.mode==='any'?ok:!ok;
  }
  result.steps.forEach((action,index)=>frames.push({
    group:branch,index,title:actions[action.kind],
    value:String(action.value).replaceAll('{name}',actor.name),
  }));
  return {flow,branch,frames,result};
}

// A downloaded test only inspects the exact generated file. It never imports
// shard content. Simulating the on-disk rule catches future source changes.
export function regressionModule(raw,sample) {
  const {flow,result}=rehearse(raw,sample);
  const fixture=JSON.stringify({id:flow.id,sample,result},null,2);
  return `// Run with node --test <this file> from the NodeUO project root.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const {readFlow, simulateFlow} = await import(pathToFileURL(resolve('apps/server/src/admin/script-studio/flow.js')));
const fixture = ${fixture};
test('Rehearsal • ' + fixture.id, () => {
  const source = readFileSync(resolve('apps/scripts/src/authored/flows', fixture.id + '.js'), 'utf8');
  const rule = readFlow(source);
  assert.ok(rule, 'Expected a published Script Studio visual flow');
  const { actor, hour, inventory } = fixture.sample;
  assert.deepEqual(simulateFlow(rule, actor, hour, inventory), fixture.result);
});
`;
}
