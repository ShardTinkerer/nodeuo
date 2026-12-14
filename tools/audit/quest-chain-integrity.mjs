// Fast offline cross-check. Dynamic scripts may provide additional encounters.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DUEL_OPPONENT } from '../../apps/scripts/src/quests/haochi.js';
import { QUEST_ENCOUNTERS } from '../../apps/scripts/src/spawns/quest-encounters.js';
import {
  loadChains, listChains, slayKinds, unavailableObjectives,
} from '../../apps/scripts/src/quests/chain-loader.js';

const read = file => JSON.parse(readFileSync(new URL('../../apps/scripts/src/data/' + file + '.json', import.meta.url), 'utf8'));
const monsters = new Set(read('config/monsters').map(row => row.definitionId));
const sources = new Set([DUEL_OPPONENT.definitionId]);
assert.ok(DUEL_OPPONENT.hp > 0 && DUEL_OPPONENT.bodyId > 0);
for (const source of QUEST_ENCOUNTERS) {
  assert.ok(monsters.has(source.kind), 'No template for ' + source.kind);
  assert.ok(!sources.has(source.kind), 'Duplicate source ' + source.kind);
  assert.ok([source.x,source.y,source.map,source.z].every(Number.isInteger) && source.count>0 && source.area, source.kind);
  sources.add(source.kind);
}
const usedSources = new Set();
const rewards = new Map(read('world/quest-reward-items').map(row => [row.tag, row]));
assert.ok(loadChains() > 0, 'Could not load quest chains');
const chains = listChains();
const blocked = {};
const required = new Set();
const checkSpawns = new Map();
let stages = 0;
for (const chain of chains) {
  const missing = unavailableObjectives(chain);
  if (missing.length) blocked[chain.id] = missing;
  assert.ok(chain.stages.length, chain.id);
  for (const stage of chain.stages) {
    stages++;
    const ref = chain.id + '#' + stage.id;
    assert.ok(stage.objectives?.length, ref);
    for (const objective of stage.objectives) {
      assert.ok((objective.count ?? objective.amount ?? 1) > 0, ref);
      if (objective.kind !== 'slay') continue;
      const key = objective.target;
      const candidates = slayKinds(key);
      const source = candidates.find(kind => sources.has(kind));
      if (source) usedSources.add(source);
      if (source || candidates.some(kind => monsters.has(kind))) continue;
      if (!checkSpawns.has(key)) checkSpawns.set(key, []);
      checkSpawns.get(key).push(ref);
    }
    for (const tag of stage.reward?.items ?? []) {
      required.add(tag);
      const row = rewards.get(tag);
      assert.ok(Number.isInteger(row?.itemId) && row.itemId > 0 && row.itemId <= 0xffff, ref + ' reward ' + tag);
    }
  }
}

console.log('[quest-chains] chains=' + chains.length + ' stages=' + stages + ' rewards=' + required.size
  + ' blocked=' + Object.keys(blocked).length + ' questSources=' + usedSources.size + ' unresolvedTargets=' + checkSpawns.size);
if (Object.keys(blocked).length) console.log('Missing objective support', blocked);
if (checkSpawns.size) console.log('Verify monster sources in scripts or shard content');
for (const [target, refs] of checkSpawns) console.log(target, refs.join(', '));
assert.deepEqual(usedSources,sources,'Encounter sources no longer referenced by any objective');
assert.deepEqual(blocked,{},'Quest chains with unsupported actions');
assert.equal(checkSpawns.size,0,'Missing combat targets');
