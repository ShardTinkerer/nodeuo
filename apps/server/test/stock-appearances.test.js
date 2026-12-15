import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { restoreStockAppearance } from '../../scripts/src/npcs/ai/_stock-appearances.js';
import { family } from '../../client/src/renderer/diorama-species.js';

const stock = JSON.parse(readFileSync(new URL('../../scripts/src/data/config/monsters.json', import.meta.url), 'utf8'));
const templates = new Map(stock.map(cfg => [cfg.definitionId, cfg]));

// Definition, last release's saved body and hue, current body and hue, 3D family.
const corrections = [
  ['anlorvaglem', 264, 2071, 152, 2071, 'terathan'],
  ['anlorzen', 48, 2071, 11, 2071, 'spider'],
  ['anzuanord', 253, 2089, 74, 2071, 'demon'],
  ['ballem', 21, 2079, 304, 2071, 'ogre'],
  ['betballem', 25, 2087, 776, 2071, 'goblin'],
  ['bird', 6, 0, 6, 2305, 'bird'],
  ['bloodworm', 192, 68, 287, 68, 'serpent'],
  ['chiikkaha', 87, 1173, 143, 1173, 'ratman'],
  ['corrupted-treefellow', 205, 1149, 301, 1149, 'treant'],
  ['crocodile', 208, 0, 202, 0, 'reptile'],
  ['crow', 7, 0, 6, 2305, 'bird'],
  ['drake-whelp', 208, 1150, 60, 1150, 'dragon'],
  ['gnaw', 226, 68, 23, 304, 'wolf'],
  ['grobu', 7, 68, 211, 1109, 'bear'],
  ['guile', 78, 1150, 264, 63, 'humanoid'],
  ['irk', 74, 1150, 264, 1161, 'humanoid'],
  ['korpre', 45, 2099, 51, 2071, 'slime'],
  ['krampus', 9, 1149, 1484, 0, 'demon'],
  ['krampus-minion', 205, 68, 1485, 0, 'goblin'],
  ['lady-jennifyr', 401, 33770, 147, 1901, 'skeleton'],
  ['lady-marai', 14, 1175, 147, 33, 'skeleton'],
  ['lurg', 110, 1150, 267, 1109, 'troll'],
  ['malefic', 36, 1175, 11, 1109, 'spider'],
  ['paroxysmus-swamp-dragon', 51, 1150, 799, 1155, 'scaled'],
  ['parrot', 204, 0, 831, 0, 'bird'],
  ['pixie', 127, 1153, 128, 1153, 'wisp'],
  ['putrefier', 157, 71, 40, 63, 'demon'],
  ['pyre', 225, 68, 832, 1161, 'bird'],
  ['quagmire2', 205, 1150, 789, 1150, 'slime'],
  ['ratman-archer', 54, 1149, 142, 1149, 'ratman'],
  ['saliva', 21, 1149, 30, 286, 'harpy'],
  ['shadow-knight', 78, 1150, 311, 1150, 'wraith'],
  ['silk', 78, 1153, 157, 1150, 'spider'],
  ['sir-patrick', 400, 1149, 147, 1150, 'skeleton'],
  ['spite', 78, 68, 264, 33, 'humanoid'],
  ['szavetra', 157, 1150, 149, 1150, 'demon'],
  ['tangle', 205, 1173, 780, 33, 'treant'],
  ['usagralem-ballem', 276, 2110, 318, 2071, 'demon'],
];

function saved(cfg, body, hue) {
  return {
    serial: 1234, definitionId: cfg.definitionId, kind: cfg.definitionId, name: cfg.name,
    body, bodyId: body, hue, hp: 1, hpMax: cfg.hp, x: 1410, y: 1702, z: 2, map: 1,
  };
}

describe('stock monster appearances', () => {
  it.each(corrections)('restores %s exactly once without changing other state', (id, from, dye, body, hue, model) => {
    const cfg = templates.get(id);
    expect(cfg.bodyId).toBe(body);
    expect(cfg.hue ?? 0).toBe(hue);
    expect(family(body, cfg.name)).toBe(model);

    const mob = saved(cfg, from, dye);
    const expected = { ...mob, body, bodyId: body, hue };
    expect(restoreStockAppearance(mob, cfg)).toBe(true);
    expect(mob).toEqual(expected);
    expect(restoreStockAppearance(mob, cfg)).toBe(false);
    expect(mob).toEqual(expected);
  });

  it('accepts legacy saves without the redundant bodyId and default hue', () => {
    const cfg = templates.get('parrot');
    const mob = saved(cfg, 204, undefined);
    delete mob.bodyId;
    expect(restoreStockAppearance(mob, cfg)).toBe(true);
    expect(mob).toMatchObject({ body: 831, bodyId: 831, hue: 0 });
  });

  it.each([
    { name: 'Rook' }, { kind: 'bird' }, { definitionId: undefined }, { body: 6 },
    { bodyId: 6 }, { hue: 53 }, { hpMax: 900 }, { vendorKind: 'baker' },
    { controlled: true }, { controlMaster: 1 }, { stabled: true }, { bonded: true },
    { aiBehavior: 'pet' }, { petLevel: 1 }, { summoned: true }, { summonedBy: 1 },
    { polymorphed: true }, { bodyMod: 7 }, { hueMod: 33 }, { _origHue: 0 },
    { paragon: true }, { ghost: true }, { isPlayer: true }, { accountName: 'Player' },
  ])('preserves non-stock or protected mobiles %j', flags => {
    const cfg = templates.get('crow');
    const mob = { ...saved(cfg, 7, 0), ...flags };
    const before = { ...mob };
    expect(restoreStockAppearance(mob, cfg)).toBe(false);
    expect(mob).toEqual(before);
  });

  it.each([
    { definitionId: 'bird' }, { bodyId: 5 }, { body: 5 }, { name: 'Raven' }, { hue: 71 },
  ])('respects shard overrides %j', changes => {
    const cfg = templates.get('crow');
    const mob = saved(cfg, 7, 0);
    expect(restoreStockAppearance(mob, { ...cfg, ...changes })).toBe(false);
    expect(mob).toEqual(saved(cfg, 7, 0));
  });

  it('leaves other creatures with the same body unchanged', () => {
    for (const id of ['chicken', 'rabbit']) {
      const cfg = templates.get(id);
      const mob = saved(cfg, cfg.bodyId, cfg.hue);
      expect(restoreStockAppearance(mob, cfg)).toBe(false);
    }
  });

  it('distinguishes classic body variants already present in saved worlds', () => {
    expect(family(18, 'an ettin')).toBe('ettin');
    expect(family(18, 'bone mage')).toBe('skeleton');
    expect(family(86, 'Ophidian Knight')).toBe('lizardman');
    expect(family(86, 'a stone monster')).toBe('golem');
  });
});
