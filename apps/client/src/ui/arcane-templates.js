// Editable examples, never published spells. Each copy is loaded into the
// normal graph editor and follows the shard's usual discovery and cost checks.
const block = (id, type, x, y, config = {}) => ({ id, type, x, y, config });
const wire = (from, to, fromPort='flow') => ({ from, fromPort, to, toPort: 'flow' });

export function templateForShard(index,catalog) {
  const pattern=arcaneTemplates[index];
  if (pattern?.name!=='Field aid'||catalog?.nodeTypes?.some(t=>t.id==='health-gate'&&t.outputs?.includes('no'))) return pattern;
  // Early NodeUO shards supported only single-output tests.
  const legacy=structuredClone(pattern);
  legacy.graph.nodes[1].y=78;
  legacy.graph.nodes.push(block('healthy','health-gate',200,204,{scope:'target',comparison:'at-least',threshold:50}));
  legacy.graph.edges=[wire('start','wounded'),wire('wounded','mend'),wire('start','healthy'),wire('healthy','refresh')];
  return legacy;
}

function template(name, requiredRank, hint, target, mana, nodes, edges) {
  return {
    name, requiredRank, hint, school: 'custom', target, mana, range: target === 'self' ? 0 : 8,
    castTimeMs: 750, cooldownMs: 2000, area: { shape: 'single', radius: 0, angle: 0 },
    graph: { version: 1, nodes, edges },
  };
}

export const arcaneTemplates = [
  template('Signal flare', 1, 'Flash and ring a chime at your position.', 'self', 3, [
    block('start', 'start', 52, 141),
    block('flare', 'visual', 304, 78, { scope: 'caster', graphic: 0x376a, hue: 0x4f2 }),
    block('chime', 'sound', 304, 204, { scope: 'caster', sound: 0x0207 }),
  ], [wire('start', 'flare'), wire('start', 'chime')]),

  template('Arc spark', 1, 'Mark a target with a spark and deal 10 physical damage.', 'mobile', 10, [
    block('start', 'start', 16, 141),
    block('spark', 'visual', 200, 141, { scope: 'target', graphic: 0x36bd, hue: 0 }),
    block('hit', 'damage', 382, 141, { scope: 'target', amount: 10, element: 'physical' }),
  ], [wire('start', 'spark'), wire('spark', 'hit')]),

  template('Field aid', 4, 'Heal 15 HP below half health. Otherwise restore 15 stamina.', 'mobile', 15, [
    block('start', 'start', 16, 141),
    block('wounded', 'health-gate', 200, 141, { scope: 'target', comparison: 'below', threshold: 50 }),
    block('mend', 'heal', 382, 78, { scope: 'target', amount: 15 }),
    block('refresh', 'stamina', 382, 204, { scope: 'target', amount: 15 }),
  ], [wire('start', 'wounded'), wire('wounded', 'mend'), wire('wounded', 'refresh', 'no')]),

  template('Guild well', 4, 'Restore 12 mana to a guildmate below half mana.', 'mobile', 14, [
    block('start', 'start', 4, 141),
    block('ally', 'relation-gate', 136, 141, { relation: 'guild', invert: false }),
    block('low', 'mana-gate', 268, 141, { scope: 'target', comparison: 'below', threshold: 50 }),
    block('gift', 'mana', 400, 141, { scope: 'target', amount: 12 }),
  ], [wire('start', 'ally'), wire('ally', 'low'), wire('low', 'gift')]),
];
