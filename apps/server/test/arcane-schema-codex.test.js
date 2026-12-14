import { afterEach, describe, expect, it, vi } from 'vitest';
import * as protocol from '@uo/protocol';
import { buildHandlers, gumps } from '../src/net/handlers.js';
import { Stage } from '../src/net/net-state.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import * as spells from '../src/systems/spells/index.js';
import * as los from '../src/world/los.js';
import { registerItemScript, unregisterItemScript } from '../src/world/item-scripts.js';
import { setItemParent } from '../src/world/items.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { World } from '../src/world/world.js';
import {
  buildCustomSpellScrollScript, buildSpellSchemaCodexScript,
} from '../../scripts/src/items/scripts/functional/spell-schema.js';

const id = 19021;
afterEach(() => {
  spells.unregisterSpell(id);
  unregisterItemScript('spell-schema-codex');
  vi.restoreAllMocks();
});

function fixture({ targeted = false } = {}) {
  const world = new World();
  const game = createScriptGameApi({ world, protocol });
  const user = world.createMobile({ name: 'Student', x: 100, y: 200, z: 0, map: 1 });
  user.accountName = 'Student';
  user.skills = { 26: 120 };
  user.hp = user.mana = user.manaMax = 100;
  const state = {
    stage: Stage.InWorld, mobile: user, account: { username: 'Student', accessLevel: 'Player' },
    ctx: { world, game, protocol }, send: vi.fn(), sendSystemMessage: vi.fn(), openContainers: new Set(),
  };
  user.client = state;
  const pack = world.createItem({ itemId: 0x0e75, parent: user.serial, layer: 21, gumpId: 0x3c });
  const book = world.createItem({ itemId: 0xff0, parent: pack.serial, script: 'spell-schema-codex' });
  const scroll = () => world.createItem({
    itemId: 0x1f2d, script: 'custom-spell-scroll', definitionId: 'custom-spell-scroll',
    customSpellId: id, parent: pack.serial,
  });
  const draft = { id: 'flash', spellId: id, name: 'Arc flash', requiredRank: 2,
    mana: 15, ownerAccount: 'author', cooldownMs: 2000, published: true };
  const profile = { level: 2, admin: false };
  const spell = {
    id, customDraftId: draft.id, name: draft.name, skillId: 26, school: 'custom', minSkill: 10,
    requiresTarget: targeted, targetKind: 'mobile', range: 6, mana: draft.mana, delayMs: 0, effect: vi.fn(),
  };
  spells.registerSpell(spell);
  const api = {
    world, game, protocol, gumps, systems: { spells },
    targeting: { request: vi.fn() },
    spellComposer: { open: () => false, getPublished: key => draft.published && key === id ? draft : null,
      profile: () => profile, scribeDraft: vi.fn(() => ({ ok: true })) },
  };
  const codex = buildSpellSchemaCodexScript(api);
  registerItemScript(codex);
  const net = buildHandlers();
  const drop = item => {
    setItemParent(world, item, user.serial);
    state.heldItem = item;
    const packet = Buffer.alloc(15);
    packet[0] = 0x08;
    packet.writeUInt32BE(item.serial, 1);
    packet.writeUInt32BE(book.serial, 11);
    net[0x08](state, packet);
    expect(state.heldItem).toBeNull();
  };
  const cast = () => codex.castLearned(world, book, user, id);
  const pick = target => api.targeting.request.mock.calls.at(-1)[1]({ serial: target.serial });
  return { world, game, user, state, book, pack, scroll, codex, draft, profile, spell, drop, api, cast, pick };
}

describe('physical Arcane Schema Codex', () => {
  it('records an acquired scroll exactly once via UO drop, returns duplicates and persists on the book', () => {
    const { world, user, book, pack, scroll, drop, draft } = fixture();
    book.title='Codex of the Moon';
    book.hue=1150;
    const first = scroll(), second = scroll();
    drop(first);
    expect(book).toMatchObject({ schemaSpells: [id], accountBound: true, boundAccount: 'student' });
    expect(world.items.has(first.serial)).toBe(false);
    drop(second);
    expect(book.schemaSpells).toEqual([id]);
    expect(world.items.get(second.serial).parent).toBe(pack.serial);
    expect(world._childrenByParent.get(pack.serial).has(second.serial)).toBe(true);
    draft.published = false;
    const stale = scroll();
    drop(stale);
    expect(stale.parent).toBe(pack.serial);
    const copy = new World();
    restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
    expect(copy.items.get(book.serial)).toMatchObject({ schemaSpells: [id], boundAccount: 'student',
      title:'Codex of the Moon', hue:1150 });
    expect(copy.items.get(second.serial)).toMatchObject({ parent: pack.serial, customSpellId: id });
    expect(copy.mobiles.get(user.serial)).not.toHaveProperty('schemaSpells');
  });

  it('uses the normal dispatcher for skill, mana, targeting, LOS and cooldown without consuming the learned spell', () => {
    const { world, user, book, profile, spell, cast, pick } = fixture({ targeted: true });
    const target = world.createMobile({ name: 'Target', x: 102, y: 200, z: 0, map: 1 });
    expect(cast().ok).toBe(false);
    book.schemaSpells = [id];
    profile.level = 1;
    expect(cast().ok).toBe(false);
    profile.level = 2;
    const attempt = () => { expect(cast()).toMatchObject({ ok: true, targeting: true }); pick(target); };
    user.skills[26] = 0;
    attempt();
    user.skills[26] = 120;
    user.mana = 1;
    attempt();
    user.mana = 100;
    target.x = 110;
    attempt();
    target.x = 102;
    const sight = vi.spyOn(los, 'lineOfSight').mockReturnValue(false);
    attempt();
    expect(sight).toHaveBeenCalled();
    expect(spell.effect).not.toHaveBeenCalled();
    expect(user.mana).toBe(100);
    sight.mockReturnValue(true);
    attempt();
    expect(spell.effect).toHaveBeenCalledOnce();
    expect(spell.effect).toHaveBeenCalledWith(expect.objectContaining({ caster: user, target, scroll: false, instant: false }));
    expect(user.mana).toBe(85);
    expect(cast().ok).toBe(false);
    expect(book.schemaSpells).toEqual([id]);
  });

  it('reserves the 128-page limit per physical book and returns the scroll on overflow', () => {
    const { state, book, pack, scroll, drop } = fixture();
    book.schemaSpells = Array.from({ length: 128 }, (_, i) => 11000 + i);
    const offered = scroll();
    drop(offered);
    expect(book.schemaSpells).toHaveLength(128);
    expect(offered.parent).toBe(pack.serial);
    expect(state.sendSystemMessage).toHaveBeenCalledWith(expect.stringMatching(/128.*another Codex/));
    book.schemaSpells.pop();
    drop(offered);
    expect(book.schemaSpells).toHaveLength(128);
    expect(book.schemaSpells.at(-1)).toBe(id);
  });

  it('rechecks the source and user when a targeted scroll or book changes hands', () => {
    const { world, user, api, book, scroll, spell, cast, pick } = fixture({ targeted: true });
    const other = world.createMobile({ name: 'Other', x: 101, y: 200, z: 0, map: 1 });
    const otherPack = world.createItem({ itemId: 0x0e75, parent: other.serial, layer: 21 });
    const offered = scroll();
    buildCustomSpellScrollScript(api).onUse(world, offered, user);
    setItemParent(world, offered, otherPack.serial);
    pick(other);
    expect(world.items.has(offered.serial)).toBe(true);
    book.schemaSpells = [id];
    expect(cast().ok).toBe(true);
    setItemParent(world, book, otherPack.serial);
    pick(other);
    expect(spell.effect).not.toHaveBeenCalled();
    expect(user.mana).toBe(100);
  });

  it('only transforms the caster’s locked decorations and rechecks authorization at effect time', () => {
    const { world, api, user, book, draft, cast, pick, spell } = fixture({ targeted: true });
    const lamp = world.createItem({ itemId: 0xb20, x: 102, y: 200, z: 0, map: 1 });
    const house = { ownerSerial: user.serial + 1, lockdowns: new Set([lamp.serial]), secures: new Set() };
    api.houses = { houseAt: () => house };
    draft.graph = { nodes: [{ type: 'transform' }] };
    book.schemaSpells = [id];
    cast();
    pick(lamp);
    expect(spell.effect).not.toHaveBeenCalled();
    house.ownerSerial = user.serial;
    cast();
    pick(lamp);
    expect(spell.effect).toHaveBeenCalledOnce();
    const { deps } = spell.effect.mock.calls[0][0];
    expect(deps.canTransform(user, lamp)).toBe(true);
    house.lockdowns.delete(lamp.serial);
    expect(deps.canTransform(user, lamp)).toBe(false);
  });

  it('opens a standard UO spell list, casts its advertised button and excludes copying acquired spells', () => {
    const { state, user, api, book, spell } = fixture();
    book.schemaSpells = [id];
    const open = Buffer.alloc(5);
    open[0] = 0x06;
    open.writeUInt32BE(book.serial, 1);
    buildHandlers()[0x06](state, open);
    const packet = state.send.mock.calls.at(-1)[0];
    expect([0xb0, 0xdd]).toContain(packet[0]);
    const [gumpId, opened] = [...state.activeGumps.entries()][0];
    expect(opened.buttons.has(100)).toBe(true);
    expect(opened.buttons.has(200)).toBe(false);
    const reply = Buffer.alloc(23);
    reply[0] = 0xb1;
    reply.writeUInt16BE(reply.length, 1);
    reply.writeUInt32BE(user.serial, 3);
    reply.writeUInt32BE(gumpId, 7);
    reply.writeUInt32BE(100, 11);
    buildHandlers()[0xb1](state, reply);
    expect(spell.effect).toHaveBeenCalledOnce();
    expect(api.spellComposer.scribeDraft).not.toHaveBeenCalled();
    expect(state.activeGumps.size).toBe(0);
  });

  it('refuses another account’s Codex before learning discoveries or accepting a scroll', () => {
    const { state, user, world, book, scroll, codex, api, drop, cast, pack } = fixture();
    book.boundAccount = 'someone-else';
    book.schemaDiscoveries = ['node:shield'];
    api.spellComposer.learn = vi.fn();
    const offered = scroll();
    drop(offered);
    expect(offered.parent).toBe(pack.serial);
    expect(book.schemaSpells ?? []).toEqual([]);
    book.schemaSpells = [id];
    expect(cast().ok).toBe(false);
    codex.onUse(world, book, user);
    expect(api.spellComposer.learn).not.toHaveBeenCalled();
    expect(state.activeGumps?.size ?? 0).toBe(0);
  });
});
