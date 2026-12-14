import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { restoreWorld, snapshotWorld } from '../src/world/persistence.js';
import { createScriptGameApi } from '../src/script-game-api.js';
import { gumps } from '../src/net/handlers.js';
import register from '../../scripts/src/commands/system/mentor.js';
import { FAMILY, conversation, respond } from '../../scripts/src/commands/system/_families.js';

function setup() {
  const world = new World();
  const actor = world.createMobile({ map: 1, x: 643, y: 855, z: 0, name: 'Sana' });
  actor.accountName = 'sana';
  actor.isPlayer = true;
  world.createItem({ itemId: 0x0E75, parent: actor.serial, layer: 21 });
  const commands = new Map();
  const state = { mobile: actor, ctx: {}, send: vi.fn(), sendSystemMessage: vi.fn() };
  actor.client = state;
  const api = {
    world, game: createScriptGameApi({ world }), events: world.events,
    commands: { register: c => commands.set(c.name, c), unregister: c => commands.delete(c) },
    gumps: { send: (session, spec, callback) => {
      gumps.send(session, spec);
      state.spec = spec;
      state.click = id => callback({ buttonId: id });
    } },
    lifecycle: { event: (events, name, fn) => events.on(name, fn) },
  };
  const dispose = register(api);
  const at = id => Object.assign(actor, { x: FAMILY[id].x, y: FAMILY[id].y });
  const act = (id, action, serial) => respond(api, actor, { id, action, serial, revision: actor.harbourKin?.revision ?? 0 });
  const craft = id => {
    const item = api.game.mobile.giveItem(actor, {
      itemId: id === 36007 ? 0x1F19 : 0x1053, amount: 1,
      craftRecipeId: id, crafterSerial: actor.serial,
    });
    world.events.emit('craft:completed', { player: actor, recipe: { id }, result: { ok: true, item } });
    return item;
  };
  return { world, api, actor, state, commands, dispose, at, act, craft };
}

describe('the harbour families', () => {
  it('uses the named vendor away from a writing desk and validates a real craft receipt and proximity', () => {
    const { world, api, actor, at, act, craft } = setup();
    actor.x = 700;
    const vendor = world.createMobile({ x: actor.x + 1, y: actor.y, z: actor.z, map: 1 });
    vendor._regionalId = 'Yew Owyn';
    expect(conversation(api, actor).here).toEqual({ id: 0, channel: 'In person' });
    act(0, 'enrol');
    craft(36007);
    expect(actor.harbourKin.phase).toBe('lesson');
    at(1);
    craft(36001);
    expect(actor.harbourKin.phase).toBe('lesson');
    at(0);
    world.events.emit('craft:completed', { player: actor, recipe: { id: 36001 }, result: { ok: true, item: {} } });
    expect(actor.harbourKin.phase).toBe('lesson');
    craft(36001);
    expect(actor.harbourKin.phase).toBe('rival');
    act(1, 'share');
    expect(actor.harbourKin.phase).toBe('rival');
    at(1);
    act(1, 'share');
    at(2);
    act(2, 'peace');
    expect(actor.harbourKin).toMatchObject({ phase: 'settled', trust: [3, 3, 2], outcome: 'peace' });
    expect(world._harbourRumors.lines).toHaveLength(1);
    expect(JSON.stringify(world._harbourRumors)).not.toContain('pledge');
    expect(act(2, 'testify')).toContain('changed');
    expect(world._harbourRumors.lines).toHaveLength(1);
  });

  it('locks mediation until a trusted witness vouches for the apprentice and persists the ending', () => {
    const { world, api, actor, at, act, craft } = setup();
    at(1);
    act(1, 'enrol');
    craft(36007);
    at(0);
    act(0, 'protect');
    at(2);
    expect(conversation(api, actor).choices.map(c => c.action)).toEqual(['testify']);
    expect(act(2, 'peace')).toContain('changed');
    actor.vesperRenown = { marks: 1 };
    expect(conversation(api, actor).choices.map(c => c.action)).toContain('peace');
    act(2, 'peace');
    const copy = new World();
    restoreWorld(copy, JSON.parse(JSON.stringify(snapshotWorld(world))));
    expect(copy.mobiles.get(actor.serial).harbourKin).toEqual(actor.harbourKin);
    expect(copy._harbourRumors.lines).toEqual(world._harbourRumors.lines);
    expect(Object.keys(copy._harbourRumors.lines[0]).sort()).toEqual(['at', 'name', 'tale']);
  });

  it('asks before publication, rechecks location, denies the old master seal and certifies only a selected item', () => {
    const { world, api, actor, state, at, act, craft, commands, dispose } = setup();
    commands.get('mentor').run({ state });
    expect(state.spec.gumpId).toBe(0x4B494E53);
    expect(state.send.mock.calls[0][0][0]).toBe(0xb0);
    state.click(1);
    craft(36001);
    at(1);
    act(1, 'protect');
    at(2);
    commands.get('mentor').run({ state });
    state.click(1);
    expect(state.spec.texts).toContain('Your decision is permanent');
    expect(world._harbourRumors).toBeUndefined();
    const confirm = state.click;
    at(0);
    confirm(1);
    expect(world._harbourRumors).toBeUndefined();
    at(2);
    commands.get('mentor').run({ state });
    state.click(1);
    state.click(1);
    expect(actor.harbourKin.outcome).toBe('testify');
    expect(actor.harbourKin.trust[0]).toBeLessThan(0);
    at(0);
    expect(conversation(api, actor).choices).toHaveLength(0);
    at(1);
    const prism = craft(36007);
    expect(act(1, 'seal', prism.serial + 3)).toContain('moved');
    expect(prism._engravedName).toBeUndefined();
    act(1, 'seal', prism.serial);
    expect(prism._engravedName).toContain('Civic seal');
    expect(prism.craftRecipeId).toBe(36007);
    expect(conversation(api, actor).choices).toHaveLength(0);
    commands.get('rumors').run({ state });
    expect(state.spec.texts.some(t => t.includes('ledgers'))).toBe(true);
    dispose();
    expect(commands.size).toBe(0);
  });

  it('limits personal histories and prevents forged replies from changing the chosen mentor', () => {
    const { api, actor, at, act } = setup();
    for (let i = 0; i < 10; i++) {
      act(0, 'enrol');
      act(0, 'leave');
    }
    expect(actor.harbourKin.memory).toHaveLength(8);
    at(1);
    expect(respond(api, actor, { id: 1, action: 'enrol', revision: 0 })).toContain('changed');
    expect(actor.harbourKin.phase).toBe('open');
    actor.map = 0;
    expect(act(1, 'enrol')).toContain('changed');
    actor.map = 1;
    actor.client._closed = true;
    expect(act(1, 'enrol')).toContain('person');
  });
});
