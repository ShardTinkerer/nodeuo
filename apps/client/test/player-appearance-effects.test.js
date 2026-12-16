// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buffAdd, buffRemove, mobileIncoming, mobileUpdate, mobileMoving, deathStatus } from '@uo/protocol';
import { world } from '../src/world/world.js';
import { bus } from '../src/core/event-bus.js';
import { registerHandlers } from '../src/net/handlers.js';
import { activeIcons } from '../src/managers/active-icons-manager.js';
import { systemCursor } from '../src/managers/system-cursor.js';
import { targetCursor } from '../src/managers/target-cursor.js';
import { CursorType } from '../src/managers/target-manager.js';
import { effectText, effectTime } from '../src/ui/gumps/buff-gump.js';

const net = { handlers: new Map(), send: vi.fn(), on(op, handler) { this.handlers.set(op, handler); } };
registerHandlers(net);
const receive = bytes => net.handlers.get(bytes[0])(bytes);
const base = { serial: 1, body: 400, x: 10, y: 10, z: 0, direction: 2 };

afterEach(() => {
  targetCursor.uninstall();
  net.send.mockClear();
  activeIcons.clear();
  world.reset();
  vi.restoreAllMocks();
});

describe('player appearance and visibility', () => {
  it('keeps the witnessed position through ghost movement and clears it on a new session', () => {
    world.player = world.ensureMobile(1);
    receive(mobileUpdate({ ...base, body: 0x192 }));
    expect(world.lastFall).toBeNull();
    receive(mobileUpdate(base));
    receive(deathStatus(0));
    receive(mobileUpdate({ ...base, body: 0x192, x: 14 }));
    receive(deathStatus(2));
    receive(mobileUpdate({ ...base, x: 15 }));
    expect(world.lastFall).toEqual({ x: 10, y: 10, map: world.mapId, serial: 1 });
    receive(deathStatus(0));
    expect(world.lastFall.x).toBe(15);
    world.reset();
    expect(world.lastFall).toBeNull();
  });

  it('requests a standard 24-tile window once at login and respects a smaller server reply', () => {
    world.player = world.ensureMobile(1);
    receive(Uint8Array.of(0x55));
    expect(net.send.mock.calls.map(([packet]) => [...packet])).toContainEqual([0xc8, 24]);
    receive(Uint8Array.of(0xc8, 19));
    expect(world.viewRange).toBe(19);
    world.reset();
    expect(world.viewRange).toBe(18);
  });

  it('uses the body rather than end-of-death animation to restore colour', () => {
    world.player = world.ensureMobile(1);
    world.lastMusicId = 8;
    const music = [];
    const stop = bus.on('atmosphere:music', ({ musicId }) => music.push(musicId));
    const changes = [];
    const off = bus.on('player:ghost', ({ dead }) => changes.push(dead));
    try {
      receive(deathStatus(0));
      receive(mobileIncoming({ ...base, body: 0x192 }));
      receive(deathStatus(2));
      receive(mobileMoving({ ...base, serial: 2 }));
      expect(world.playerGhost).toBe(true);
      receive(mobileUpdate(base));
      expect(world.playerGhost).toBe(false);
      expect(music).toEqual([42, 8]);
      receive(mobileUpdate({ ...base, body: 0x25f }));
      expect(changes).toEqual([true, false, true]);
    } finally { off(); stop(); }
  });

  it.each([1, 2])('preserves equipment across short appearance packets for serial %i', serial => {
    world.player = world.ensureMobile(1);
    const equipment = [{ serial: 0x40000002, itemId: 0x1515, layer: 20, hue: 0 }];
    receive(mobileIncoming({ ...base, serial, equipment }));
    const update = serial === 1 ? mobileUpdate : mobileMoving;
    receive(update({ ...base, serial, body: 0xc8 }));
    receive(update({ ...base, serial }));
    expect(world.mobiles.get(serial).equipment.get(20).itemId).toBe(0x1515);
  });
});

describe('effects and targeting', () => {
  it('shows native target hands for all types and never leaves duplicate prompt listeners', () => {
    const set = vi.spyOn(systemCursor, 'setOverride');
    targetCursor.install();
    targetCursor.uninstall();
    targetCursor.install();
    set.mockClear();
    for (const cursorType of [CursorType.Position, CursorType.Object, CursorType.Multi]) {
      bus.emit('target:active', { cursorType, flag: 1 });
      expect(systemCursor._autoNameFor(0, 0)).toBe('target-harmful');
      expect(document.querySelector('#uo-target-cursor svg')).toBeNull();
      bus.emit('target:cleared');
      expect(systemCursor._override).toBeNull();
    }
    expect(set).toHaveBeenCalledTimes(6);
  });

  it('handles refresh and removal, including Unicode effect titles and session changes', () => {
    world.player = world.ensureMobile(1);
    const effect = { serial: 1, icon: 0x40e, duration: 10, name: 'Łuna', kind: 'debuff' };
    receive(buffAdd({ ...effect, serial: 2 }));
    expect(activeIcons.count).toBe(0);
    receive(buffAdd(effect));
    const [first] = activeIcons.list();
    expect(effectText(first)).toMatchObject({ title: 'Łuna', harmful: true });
    const refresh = buffAdd({ ...effect, duration: 100 });
    refresh[10] = 2;
    receive(refresh);
    activeIcons.tick(first.expiresAt);
    expect(activeIcons.count).toBe(1);
    expect(activeIcons.list()[0].duration).toBe(100);
    receive(buffRemove(effect));
    expect(activeIcons.count).toBe(0);
    receive(buffAdd(effect));
    bus.emit('net:session-reset');
    expect(activeIcons.count).toBe(0);
  });

  it('decodes an older shard layout and expires it exactly at its deadline', () => {
    world.player = world.ensureMobile(1);
    const legacy = new Uint8Array(38);
    legacy.set([0xdf, 0, 38, 0, 0, 0, 1, 4, 24, 0, 1, 0, 0, 0, 70]);
    legacy.set([0, 2, 0, 65, 0, 66, 0, 0], 30);
    receive(legacy);
    const [icon] = activeIcons.list();
    expect(icon.title).toBe('AB');
    expect(effectTime(icon.duration)).toBe('1:10');
    activeIcons.tick(icon.expiresAt);
    expect(activeIcons.count).toBe(0);
  });
});
