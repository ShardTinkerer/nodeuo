import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { worldItemSA } from '@uo/protocol';
import register from '../../scripts/src/commands/housing/door.js';
import {
  buildSwitch,
  buildPortcullis,
  buildSlidingDoor,
} from '../../scripts/src/items/scripts/world/simple-items.js';
import { buildingHints } from '../../client/src/renderer/diorama-buildings.js';
import { threshold } from '../../client/src/renderer/diorama-door-catalogue.js';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup() {
  const packets = [],
    commands = new Map();
  const client = { send: (p) => packets.push(Buffer.from(p)), sendSystemMessage: vi.fn() };
  const sender = { serial: 1, x: 50, y: 60, z: -12, map: 1, client };
  const world = { items: new Map(), mobiles: new Map([[1, sender]]) };
  let use;
  const api = {
    world,
    protocol: { worldItemSA },
    templates: {
      addUseItemHook: (fn) => {
        use = fn;
      },
    },
    commands: { register: (cmd) => commands.set(cmd.name, cmd), unregister: (key) => commands.delete(key) },
    items: {
      createItem: (world, o) => {
        const item = { serial: 0x40000000 + world.items.size, ...o };
        world.items.set(item.serial, item);
        return item;
      },
    },
  };
  register(api);
  return {
    api,
    sender,
    world,
    packets,
    use: (item) => use(world, item, sender),
    spawn: (...args) => {
      commands.get('door').run({ sender, state: client, args });
      return [...world.items.values()].at(-1);
    },
  };
}

describe('door motion through standard item updates', () => {
  it('uses authentic closed art and one threshold for every command-facing combination without house data', () => {
    for (const [name, base] of Object.entries({
      wood: 0x6b5,
      darkwood: 0x6a5,
      iron: 0x675,
      metalshort: 0x6c5,
      bar: 0x1fed,
      stone: 0x324,
      strongwood: 0x6e5,
      gate: 0x824,
      lightgate: 0x839,
      rattan: 0x695,
      medstone: 0x354,
      elven: 0x2d69,
      elvensecret: 0x2fe4,
    })) {
      for (const facing of ['south', 'east', 'south2', 'east2']) {
        const { spawn, use, packets } = setup();
        const item = spawn(name, facing);
        const id = item.itemId;
        if (facing === 'south') expect(id).toBe(base);
        const hint = buildingHints(id, {});
        expect(hint.role).toBe('door');
        expect(hint.axis ?? (hint.doorIndex < 4 ? 'x' : 'z')).toBe(facing.startsWith('east') ? 'z' : 'x');
        expect(use(item)).toBe(true);
        const p = packets.at(-1);
        expect(p).toHaveLength(26);
        expect(p[0]).toBe(0xf3);
        expect(p.readUInt32BE(4)).toBe(item.serial);
        expect(p.readUInt16BE(8)).toBe(id + 1);
        const opened = buildingHints(id + 1, {});
        expect(opened.doorOpen).toBe(true);
        expect(threshold({ ...opened, x: p.readUInt16BE(15), z: p.readUInt16BE(17) })).toMatchObject({
          x: 50,
          z: 60,
        });
        use(item);
        expect(item).toMatchObject({ itemId: id, x: 50, y: 60, z: -12 });
      }
    }
  });
  it('restores a previously-open leaf and keeps mirrored doors in sync including timed closure', () => {
    const { spawn, use, sender } = setup();
    const opened = { itemId: 0x6a6, x: 49, y: 61, z: -12, map: 1, script: 'door' };
    use(opened);
    expect(opened).toMatchObject({ itemId: 0x6a5, x: 50, y: 60 });
    const left = spawn('wood', 'south');
    sender.x++;
    const right = spawn('wood', 'south2');
    use(left);
    expect(left.x).toBe(49);
    expect(right.x).toBe(52);
    vi.advanceTimersByTime(31000);
    expect(left.x).toBe(50);
    expect(right.x).toBe(51);
    right.door.keyId = 1;
    right.door.locked = true;
    use(left);
    expect(right.door.isOpen).toBe(false);
  });
  it('raises a portcullis by 20 signed Z units with no replacement graphic or auto-close', () => {
    const { spawn, use, packets } = setup();
    const item = spawn('portcullis', 'east');
    use(item);
    const p = packets.at(-1);
    expect(p.readUInt16BE(8)).toBe(0x6f6);
    expect(p.readInt8(19)).toBe(8);
    vi.advanceTimersByTime(31000);
    expect(item).toMatchObject({ x: 50, y: 60, z: 8 });
    use(item);
    expect(item).toMatchObject({ x: 50, y: 60, z: -12 });
  });
  it('restarts auto-close for both leaves when the other leaf reopens the pair', () => {
    const { spawn, use, sender } = setup();
    const left = spawn('iron', 'south');
    sender.x++;
    const right = spawn('iron', 'south2');
    use(left);
    vi.advanceTimersByTime(28000);
    use(right);
    use(right);
    vi.advanceTimersByTime(3000);
    expect(left).toMatchObject({ x: 49, y: 61, itemId: 0x676 });
    expect(right).toMatchObject({ x: 52, y: 61, itemId: 0x678 });
    vi.advanceTimersByTime(27000);
    expect(left).toMatchObject({ x: 50, y: 60, itemId: 0x675 });
    expect(right).toMatchObject({ x: 51, y: 60, itemId: 0x677 });
  });
  it('shares lift and slide motion between a switch, a pressure trigger and manual use', () => {
    const { api, world, sender } = setup();
    const make = (itemId) => api.items.createItem(world, { x: 50, y: 60, z: 0, itemId, map: 1 });
    const lift = make(0x6f5),
      lever = make(0x108c);
    buildPortcullis(api).onCreate(world, lift);
    lever._switchTargetSerial = lift.serial;
    buildSwitch(api).onUse(world, lever, sender);
    expect(lift.z).toBe(20);
    const slide = make(0x2a0f),
      trigger = buildSlidingDoor(api);
    trigger.onCreate(world, slide);
    trigger.onWalkOn(world, slide, sender);
    expect(slide).toMatchObject({ x: 49, y: 60, itemId: 0x2a10 });
    vi.advanceTimersByTime(5000);
    expect(slide).toMatchObject({ x: 50, y: 60, itemId: 0x2a0f });
  });
});
