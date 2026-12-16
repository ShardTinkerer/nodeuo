import { describe, expect, it, vi } from 'vitest';
import { mobileIncoming, removeEntity, PacketWriter } from '@uo/protocol';
import { createWorldQueryApi } from '../src/world/query-api.js';
import { buildHandlers } from '../src/net/handlers.js';
import { World } from '../src/world/world.js';
import { createItem, destroyItem } from '../src/world/items.js';
import { CommandRegistry } from '../src/net/commands.js';
import { isValidCreatorHair, isValidCreatorBeard } from '../src/net/handlers/character-creation.js';
import registerSalon from '../../scripts/src/commands/economy/face.js';
import registerStylist from '../../scripts/src/npcs/vendors/hair-stylist.js';
import { groomingStyles, styleItem } from '../../scripts/src/_grooming.js';

function setup() {
  const world = new World();
  const sender = world.createMobile({ name: 'Alwen', body: 0x190, map: 1, x: 70, y: 80, z: 0 });
  const state = {
    mobile: sender,
    send: vi.fn(),
    sendSystemMessage: vi.fn(),
    account: { accessLevel: 'Player' },
  };
  state.ctx = { world };
  sender.client = state;
  const observer = world.createMobile({ name: 'Guildmate', body: 0x191, map: 1, x: 70, y: 81, z: 0 });
  observer.client = { mobile: observer, send: vi.fn(), _visibleMobiles: new Set([sender.serial]) };
  const hair = createItem(world, { itemId: 0x203c, parent: sender.serial, hue: 0x8000 | 1144, layer: 11 });
  const beard = createItem(world, { itemId: 0x204b, parent: sender.serial, hue: 1118, layer: 16 });
  const helm = createItem(world, { itemId: 0x140a, parent: sender.serial, hue: 1166, layer: 6 });
  const api = {
    world,
    commands: new CommandRegistry(),
    items: { createItem, destroyItem },
    query: createWorldQueryApi(world),
    protocol: { mobileIncoming: vi.fn(mobileIncoming), removeEntity },
    gumps: { send: vi.fn() },
    targeting: { request: vi.fn() },
  };
  registerSalon(api);
  const open = (line = 'face') => api.commands.dispatch(line, { state, sender, world });
  const latest = () => api.gumps.send.mock.lastCall[2];
  return { api, world, sender, observer, state, hair, beard, helm, open, latest };
}

describe('Salon appearance layers', () => {
  it('changes only the chosen dye and refreshes the complete outfit through 0x78', () => {
    const { api, state, hair, beard, helm, observer, open, latest } = setup();
    open();
    const dyeHair = latest();
    dyeHair({ buttonId: 316 });
    expect(hair.hue).toBe(0x8000 | 1110);
    expect(beard.hue).toBe(1118);
    dyeHair({ buttonId: 334 });
    expect(hair.hue).toBe(0x8000 | 1110);
    latest()({ buttonId: 501 });
    latest()({ buttonId: 441 });
    expect(hair.hue).toBe(0x8000 | 1110);
    expect(beard.hue).toBe(1135);
    expect(state.send).toHaveBeenCalledTimes(2);
    expect(state.send.mock.lastCall[0][0]).toBe(0x78);
    expect(observer.client.send).toHaveBeenLastCalledWith(state.send.mock.lastCall[0]);
    expect(api.protocol.mobileIncoming.mock.lastCall[0].equipment).toEqual(
      expect.arrayContaining([hair, beard, helm]),
    );
  });

  it('preserves dye through restyling and never publishes a hidden character to other players', () => {
    const { api, world, state, sender, observer, beard, open, latest } = setup();
    sender.hidden = true;
    open('face beard');
    latest()({ buttonId: 605 });
    expect(styleItem(api, sender, 16)).toMatchObject({ hue: 1118, itemId: 0x204c });
    expect(world.items.has(beard.serial)).toBe(false);
    expect(observer.client.send).not.toHaveBeenCalled();
    expect(state.send.mock.calls.map(([packet]) => packet[0])).toEqual([0x1d, 0x78]);
  });

  it('lets a bald and clean-shaven player try styles and return to the original state without loose items', () => {
    const { api, world, sender, hair, beard, state, open, latest } = setup();
    destroyItem(world, hair.serial);
    destroyItem(world, beard.serial);
    const before = [...world.items.keys()];
    open();
    for (const [layer, style] of [
      [11, 200],
      [16, 605],
    ]) {
      if (layer === 16) latest()({ buttonId: 501 });
      latest()({ buttonId: style });
      const piece = styleItem(api, sender, layer);
      expect(piece).toMatchObject({ movable: false, parent: sender.serial, layer });
      latest()({ buttonId: 700 });
      expect(state.send.mock.calls.at(-2)[0]).toEqual(removeEntity(piece.serial));
      expect(styleItem(api, sender, layer)).toBeUndefined();
      expect([...world.items.keys()]).toEqual(before);
    }
  });

  it('does not destroy or recolor a custom object occupying an appearance layer', () => {
    const { hair, world, open, latest } = setup();
    hair.itemId = 0x1234;
    for (const buttonId of [700, 200, 316]) {
      open();
      latest()({ buttonId });
      expect(world.items.get(hair.serial)).toBe(hair);
      expect(hair.hue).toBe(0x8000 | 1144);
    }
  });

  it('refreshes mounted riders and nearby observers only inside their phase and view distance', () => {
    const { sender, observer, world, state, open, latest } = setup();
    sender.mountedFrom = 991;
    sender.nodeUOWorldLayer = 'cellar';
    observer.nodeUOWorldLayer = 'cellar';
    const mount = createItem(world, { itemId: 0x3e9f, layer: 25, parent: sender.serial });
    open();
    latest()({ buttonId: 316 });
    expect(observer.client.send).toHaveBeenCalledOnce();
    expect(state.send.mock.lastCall[0]).toEqual(observer.client.send.mock.lastCall[0]);
    expect(world.items.get(mount.serial)).toBe(mount);
    observer.nodeUOWorldLayer = 'base';
    latest()({ buttonId: 317 });
    observer.nodeUOWorldLayer = 'cellar';
    observer.x = sender.x + 23;
    latest()({ buttonId: 318 });
    expect(observer.client.send).toHaveBeenCalledOnce();
    observer.client.updateRange = 24;
    latest()({ buttonId: 319 });
    expect(observer.client.send).toHaveBeenCalledTimes(2);
    observer.map = 0;
    latest()({ buttonId: 320 });
    expect(observer.client.send).toHaveBeenCalledTimes(2);
  });

  it('ignores stale requests after an equipment or user change and rejects IDs outside the active tab', () => {
    const { state, hair, beard, open, latest, world } = setup();
    open();
    latest()({ buttonId: 441 });
    expect(beard.hue).toBe(1118);
    open();
    destroyItem(world, hair.serial);
    latest()({ buttonId: 316 });
    expect(hair.hue).toBe(0x8000 | 1144);
    open('face beard');
    state.mobile = null;
    latest()({ buttonId: 441 });
    expect(beard.hue).toBe(1118);
    expect(state.send).not.toHaveBeenCalled();
  });

  it('never exposes NPC styling to players or lets the NPC target modify another player', () => {
    const { api, state, observer, open } = setup();
    open('face npc');
    expect(api.targeting.request).not.toHaveBeenCalled();
    state.account.accessLevel = 'GM';
    open('face npc');
    api.targeting.request.mock.lastCall[1]({ serial: observer.serial });
    expect(api.gumps.send).not.toHaveBeenCalled();
  });

  it('uses the same race and body restrictions as character creation', () => {
    for (const [race, base] of [0x190, 0x25d, 0x29a].entries()) {
      for (const female of [true, false]) {
        for (const [layer, valid] of [
          [11, isValidCreatorHair],
          [16, isValidCreatorBeard],
        ]) {
          const ids = groomingStyles(base + Number(female), layer).map(([id]) => id);
          expect(ids.every((id) => valid(race, female, id))).toBe(true);
          expect(ids.length).toBe(new Set(ids).size);
          if (layer === 11) expect(ids.length).toBeGreaterThan(1);
        }
      }
    }
  });

  it('only charges the stylist fee after changing the requested layer to a supported color', () => {
    const { api, world, sender, hair, beard } = setup();
    const pack = createItem(world, { itemId: 0xe75, layer: 21, parent: sender.serial });
    const gold = createItem(world, { itemId: 0xeed, parent: pack.serial, amount: 9000 });
    const npc = world.createMobile({ body: 0x191, map: 1, x: 70, y: 81 });
    api.ai = { registerBehavior: vi.fn() };
    registerStylist(api);
    const service = api.ai.registerBehavior.mock.lastCall[0];
    const session = service.initState();
    let now = 5000;
    const request = (text) => {
      npc._heardSpeech = [{ speaker: sender, text }];
      service.tick({ now: (now += 2000) }, npc, session);
    };
    request('dye beard 1135');
    expect(beard.hue).toBe(1135);
    expect(hair.hue).toBe(0x8000 | 1144);
    expect(gold.amount).toBe(6000);
    request('dye beard 1135');
    request('dye hair 9999');
    request('How much does beard dye cost?');
    request('dye hair -1144');
    expect(gold.amount).toBe(6000);
    request('dye hair 1107');
    expect(hair.hue).toBe(0x8000 | 1107);
    expect(beard.hue).toBe(1135);
    expect(gold.amount).toBe(3000);
    destroyItem(world, beard.serial);
    request('dye beard 1138');
    expect(gold.amount).toBe(3000);
  });

  it('applies independent 0xBF race appearance hues, respecting absent vs explicit empty styles', () => {
    const { api, world, state, sender, observer, hair, beard, helm } = setup();
    const handler = buildHandlers()[0xbf];
    function choose(appearance) {
      sender._pendingRaceChange = 1;
      const w = new PacketWriter(18);
      w.writeU8(0xbf);
      w.writeU16(appearance ? 18 : 8);
      w.writeU16(0x2b);
      w.writeU8(1);
      w.writeU8(0);
      w.writeU8(1);
      for (const field of appearance ?? []) w.writeU16(field);
      handler(state, w.bytes());
      expect(sender._pendingRaceChange).toBe(0);
    }
    choose();
    expect(world.items.get(hair.serial)).toBe(hair);
    expect(world.items.get(beard.serial)).toBe(beard);
    choose([1002, 0x203b, 1110, 0x204b, 1135]);
    expect(styleItem(api, sender, 11)).toMatchObject({ itemId: 0x203b, hue: 1110, movable: false });
    expect(beard.hue).toBe(1135);
    expect(state.send.mock.lastCall[0][0]).toBe(0x78);
    expect(observer.client.send).toHaveBeenLastCalledWith(state.send.mock.lastCall[0]);
    choose([1002, 0x203b, 0, 0, 0]);
    expect(styleItem(api, sender, 11).hue).toBe(0);
    expect(styleItem(api, sender, 16)).toBeUndefined();
    expect(styleItem(api, sender, 6)).toBe(helm);
  });
});
