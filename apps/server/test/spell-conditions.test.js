import { describe, expect, it } from 'vitest';
import { arcaneTemplates } from '../../client/src/ui/arcane-templates.js';
import { GuildRegistry } from '../src/guild.js';
import {
  executeSpellGraph, getSpellcraftProfile, learnSpellcraft, schemaScribingRequirements,
  validateSpellDraft, validateSpellForPublication,
} from '../src/systems/spells/composer.js';

const node = (id, type, config = {}) => ({ id, type, config });
const check = (scope, comparison, threshold = 50) => ({ scope, comparison, threshold });
const effect = (id, type, scope = 'target') => node(id, type, { scope, amount: 10 });

function program(name, ...branches) {
  const nodes = [node('start', 'start')];
  const edges = [];
  for (const branch of branches) {
    let from = 'start';
    for (const block of branch) {
      nodes.push(block);
      edges.push({ from, to: block.id });
      from = block.id;
    }
  }
  return { name, target: 'mobile', mana: 35, cooldownMs: 2000, graph: { version: 1, nodes, edges } };
}

function cast(raw, ctx) {
  const result = validateSpellForPublication(raw);
  expect(result.errors).toBeUndefined();
  executeSpellGraph(result.draft, ctx);
}

function fixture() {
  const caster = { serial: 1, hp: 100, hpMax: 100, mana: 75, manaMax: 100, stam: 0, stamMax: 100 };
  const target = { serial: 2, hp: 49, hpMax: 100, mana: 20, manaMax: 100, stam: 10, stamMax: 100 };
  const world = { mobiles: new Map([[caster.serial, caster], [target.serial, target]]) };
  return { world, caster, target };
}

describe('Spell graph conditions', () => {
  it.each(arcaneTemplates)('validates the editable $name example with normal publication costs', template => {
    const result = validateSpellForPublication(template);
    expect(result.errors).toBeUndefined();
    expect(result.draft.graph).toEqual(template.graph);
    if (template.requiredRank === 1) {
      const beginner = getSpellcraftProfile({ skills: {} });
      expect(template.graph.nodes.every(block => beginner.nodeTypes.includes(block.type))).toBe(true);
      expect(template.range).toBeLessThanOrEqual(beginner.limits.maxRange);
    }
  });

  it('uses the Guild well example only when both the relation and mana tests pass', () => {
    const well = arcaneTemplates.find(template => template.name === 'Guild well');
    const ctx = fixture();
    cast(well, ctx);
    expect(ctx.target.mana).toBe(20);
    const guilds = new GuildRegistry(ctx.world);
    guilds.join(ctx.caster.serial, 'Artisans');
    guilds.join(ctx.target.serial, 'Artisans');
    cast(well, ctx);
    expect(ctx.target.mana).toBe(32);
    ctx.target.mana = 50;
    cast(well, ctx);
    expect(ctx.target.mana).toBe(50);
  });

  it('Field aid heals below half health and otherwise restores stamina, including exactly half', () => {
    // The second test is deliberately downstream of another block so that
    // the first branch can cross the threshold before it reaches the queue.
    const aid = program('Field aid',
      [node('wounded', 'health-gate', check('target', 'below')), effect('mend', 'heal')],
      [node('other', 'relation-gate', { relation: 'other' }),
        node('healthy', 'health-gate', check('target', 'at-least')), effect('refresh', 'stamina')]);
    const ctx = fixture();
    cast(aid, ctx);
    expect(ctx.target).toMatchObject({ hp: 59, stam: 10 });
    ctx.target.hp = 50;
    cast(aid, ctx);
    expect(ctx.target).toMatchObject({ hp: 50, stam: 20 });
    const materials = schemaScribingRequirements(validateSpellDraft(aid).draft);
    expect(materials).toContainEqual(expect.objectContaining({ definitionId: 'reagent-black-pearl', amount: 3 }));
  });

  it('Reserves gives mana to a target when the caster is above a quarter, otherwise refreshes the caster', () => {
    const reserves = program('Reserves',
      [node('high', 'mana-gate', check('caster', 'above', 25)), effect('share', 'mana')],
      [node('low', 'mana-gate', check('caster', 'at-most', 25)), effect('rest', 'stamina', 'caster')]);
    const ctx = fixture();
    ctx.caster.manaMax = 200;
    ctx.caster.mana = 50;
    cast(reserves, ctx);
    expect(ctx.target.mana).toBe(20);
    expect(ctx.caster.stam).toBe(10);
    ctx.caster.mana = 51;
    cast(reserves, ctx);
    expect(ctx.target.mana).toBe(30);
    expect(ctx.caster.stam).toBe(10);
    ctx.caster.manaMax = 0;
    cast(reserves, ctx);
    expect(ctx.target.mana).toBe(30);
    expect(ctx.caster.stam).toBe(10);
  });

  it('Guild blessing distinguishes guildmates from self, outsiders and targets without a mobile', () => {
    const blessing = program('Guild blessing',
      [node('member', 'relation-gate', { relation: 'guild' }), effect('gift', 'mana', 'caster')],
      [node('nonmember', 'relation-gate', { relation: 'guild', invert: true }), effect('rest', 'stamina', 'caster')]);
    const ctx = fixture();
    const registry = new GuildRegistry(ctx.world);
    cast(blessing, ctx);
    expect(ctx.caster).toMatchObject({ mana: 75, stam: 10 });
    registry.join(ctx.caster.serial, 'Artisans');
    registry.join(ctx.target.serial, 'Artisans');
    cast(blessing, { ...ctx, target: { serial: ctx.target.serial } });
    expect(ctx.caster).toMatchObject({ mana: 85, stam: 10 });
    cast(blessing, { ...ctx, target: ctx.caster });
    expect(ctx.caster).toMatchObject({ mana: 85, stam: 20 });
    registry.join(ctx.target.serial, 'Explorers');
    cast(blessing, ctx);
    expect(ctx.caster).toMatchObject({ mana: 85, stam: 30 });
    cast(blessing, { ...ctx, target: { serial: 800, _guild: ctx.caster._guild } });
    expect(ctx.caster).toMatchObject({ mana: 85, stam: 30 });
  });

  it('handles implicit self targets and never reopens an inactive parent condition', () => {
    const raw = program('Meditation', [
      node('self', 'relation-gate', { relation: 'self' }),
      node('spent', 'mana-gate', check('target', 'below', 100)), effect('meditate', 'mana', 'caster'),
    ]);
    const ctx = fixture();
    cast(raw, ctx);
    expect(ctx.caster.mana).toBe(75);
    cast({ ...raw, target: 'self' }, { ...ctx, target: undefined });
    expect(ctx.caster.mana).toBe(85);
  });

  it.each([
    ['health-gate', check('area', 'below')],
    ['health-gate', check('caster', 'unknown')],
    ['health-gate', check('target', 'below', -1)],
    ['mana-gate', check('caster', 'above', 101)],
    ['mana-gate', check('target', 'below', 19.5)],
    ['mana-gate', check('caster', 'at-most', '25')],
    ['relation-gate', { relation: 'party' }],
    ['relation-gate', { relation: 'guild', invert: 'false' }],
  ])('rejects invalid %s configuration %o', (type, config) => {
    const result = validateSpellDraft(program('Bad test', [node('condition', type, config), effect('aid', 'heal')]));
    expect(result.ok).toBe(false);
    expect(result.errors.join(' ')).toContain('condition');
  });

  it('retains the existing Fate discovery and rank requirement and drops extra fields', () => {
    const scholar = { skills: { 24: 750 } };
    const types = ['health-gate', 'mana-gate', 'relation-gate'];
    const known = () => getSpellcraftProfile(scholar).nodeTypes.filter(id => types.includes(id));
    learnSpellcraft(scholar, null, 450);
    expect(known()).toEqual([]);
    learnSpellcraft(scholar, 'node:chance-gate');
    expect(known()).toEqual(types);
    scholar.skills[24] = 500;
    expect(known()).toEqual([]);
    const cfg = check('caster', 'above');
    const raw = program('Sanitized', [node('condition', 'health-gate', { ...cfg, source: 'ignored' }), effect('aid', 'heal')]);
    expect(validateSpellDraft(raw).draft.graph.nodes[1].config).toEqual(cfg);
  });
});
