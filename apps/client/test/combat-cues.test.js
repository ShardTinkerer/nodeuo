import { describe, it, expect, vi } from 'vitest';
import { acceptCombatCues, activeCombatCues } from '../src/world/combat-cues.js';
import { CombatSigils, directionTo } from '../src/renderer/combat-sigils.js';

vi.mock('pixi.js', () => ({
  Graphics: class {
    paths = [];
    position = {
      set: (x, y) => {
        this.x = x;
        this.y = y;
      },
    };
    clear() {
      this.paths.length = 0;
      this.draws = (this.draws ?? 0) + 1;
      return this;
    }
    moveTo(...p) {
      this.paths.push(p);
      return this;
    }
    lineTo(...p) {
      this.paths.push(p);
      return this;
    }
    circle(...p) {
      this.paths.push(p);
      return this;
    }
    poly(p) {
      this.tip = p;
      return this;
    }
    stroke() {
      return this;
    }
    fill() {
      return this;
    }
    destroy() {
      this.destroyed = true;
    }
  },
}));
function setup() {
  const mobiles = new Map();
  for (let id = 1; id <= 32; id++)
    mobiles.set(id, { serial: id, x: 100 + (id % 7), y: 100 + (id % 5), z: 0, map: 1, hp: 30, body: 400 });
  const w = { player: mobiles.get(1), mapId: 1, mobiles };
  const focus = {
    cursor: 2,
    shape: 'focus',
    map: 1,
    sourceSerial: 2,
    targetSerial: 1,
    startsAt: 1000,
    expiresAt: 2700,
  };
  const send = (rows, now = 1000, offset = 0) => acceptCombatCues(w, { telegraphs: rows }, offset, now);
  const active = (at = 1100) => activeCombatCues(w, at);
  return { w, focus, send, active };
}
describe('Combat cue timeline shared by the cameras', () => {
  it('merges opponents, ignores stale cursors and accepts only our own focus notifications', () => {
    const { w, focus, send, active } = setup();
    send([focus]);
    send([
      { ...focus, cursor: 4, sourceSerial: 3 },
      { ...focus, cursor: 5, sourceSerial: 4, targetSerial: 2 },
    ]);
    send([
      { ...focus, cursor: 1 },
      { ...focus, expiresAt: 4000 },
    ]);
    expect(active().map((c) => c.cursor)).toEqual([2, 4]);
    expect(active()[0].expiresAt).toBe(2700);
    send([{ ...focus, cursor: 8, startsAt: 1200, expiresAt: 2900 }], 1200);
    expect(active(1201).map((c) => c.cursor)).toEqual([4, 8]);
    w.mobiles.delete(3);
    expect(active(1500)).toHaveLength(1);
    w.player = null;
    expect(active(1520)).toHaveLength(0);
  });
  it('converts shard time once, limits future skew and clears at the local deadline', () => {
    const { focus, send, active } = setup();
    send([{ ...focus, startsAt: 6000, expiresAt: 7700 }], 1090, 5000);
    expect(active()[0]).toMatchObject({ startsAt: 1000, expiresAt: 2700 });
    expect(active(2699)).toHaveLength(1);
    expect(active(2700)).toHaveLength(0);
    send([focus], 2700);
    expect(active(2700)).toHaveLength(0);
    send([{ ...focus, startsAt: 2000, expiresAt: 2400 }]);
    expect(active()).toHaveLength(0);
    send([{ ...focus, cursor: 10, expiresAt: 20000 }]);
    expect(active(3999)).toHaveLength(1);
    expect(active(4000)).toHaveLength(0);
  });
  it('rejects invalid input and bounds the history even when 30 opponents arrive at once', () => {
    const { focus, send, active } = setup();
    for (const entry of [
      { shape: 'anything' },
      { map: 3 },
      { cursor: -1 },
      { sourceSerial: 801 },
      { targetSerial: 0 },
      { expiresAt: NaN },
      { startsAt: 1020, expiresAt: 990 },
    ]) {
      send([{ ...focus, ...entry }]);
      expect(active()).toHaveLength(0);
    }
    send(Array.from({ length: 30 }, (_, i) => ({ ...focus, cursor: i + 1, sourceSerial: i + 2 })));
    expect(active()).toHaveLength(24);
  });
  it('forgets hidden, dead, distant and off-map actors, including a ghost player', () => {
    for (const id of [1, 2])
      for (const change of [
        { hidden: true },
        { ghost: true },
        { hp: 0 },
        { flags: 0x80 },
        { visible: false },
        { map: 0 },
        { x: 500 },
      ]) {
        const { w, focus, send, active } = setup();
        send([focus]);
        expect(active()).toHaveLength(1);
        Object.assign(w.mobiles.get(id), change);
        expect(active()).toHaveLength(0);
        send([{ ...focus, cursor: 5 }]);
        expect(active()).toHaveLength(0);
      }
  });
});

function scene() {
  const f = setup();
  const events = new Map();
  const parent = { addChild: (g) => g };
  const actor = { x: 123, y: 400, zIndex: 50, parent, visible: true, alpha: 1 };
  const sprites = new Map([[2, { container: actor }]]);
  const s = new CombatSigils(parent, { sprites }, f.w, {
    on(name, cb) {
      events.set(name, cb);
      return () => events.delete(name);
    },
  });
  return { ...f, s, events, actor };
}
describe('2D combat sigils', () => {
  it('follows an existing visible sprite, below its feet, without animating steady geometry', () => {
    const { s, actor, w, focus, send, events } = scene();
    send([focus]);
    s.tick(true, true, 1400);
    const mark = s.pool[0];
    expect(s.used).toBe(1);
    expect(mark).toMatchObject({ x: 123, y: 402, visible: true, eventMode: 'none', draws: 1 });
    expect(mark.zIndex).toBeLessThan(actor.zIndex);
    expect(mark.angleTo).toBeCloseTo(directionTo(w.mobiles.get(2), w.player));
    expect(mark.tip.every(Number.isFinite)).toBe(true);
    actor.x += 4;
    s.tick(true, true, 1500);
    expect(mark.draws).toBe(1);
    expect(mark.x).toBe(127);
    actor.visible = false;
    s.tick(false, true, 1600);
    expect(mark.visible).toBe(false);
    actor.visible = true;
    s.tick(false, false, 1700);
    expect(s.used).toBe(0);
    s.tick(false, true, 1890);
    expect(s.pool[0]).toBe(mark);
    expect(mark.visible).toBe(true);
    s.tick(false, true, 2700);
    expect(mark.visible).toBe(false);
    s.destroy();
    expect(mark.destroyed).toBe(true);
    expect(events.size).toBe(0);
  });
  it('handles local classic swings and casting without duplicating a shared focus marker', () => {
    const { s, focus, send, events } = scene();
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1200);
    try {
      events.get('combat:swing')({ attacker: 2, defender: 4 });
      events.get('anim:custom')({ serial: 2, action: 16, staticFrame: 0 });
      s.tick(false, true, 1200);
      expect(s.used).toBe(0);
      events.get('combat:swing')({ attacker: 2, defender: 1 });
      s.tick(false, true, 1230);
      expect(s.used).toBe(1);
      s.tick(false, true, 1630);
      expect(s.used).toBe(0);
      events.get('anim:custom')({ serial: 2, action: 16 });
      s.tick(false, true, 1250);
      expect(s.used).toBe(1);
      events.get('player:teleported')();
      s.tick(false, true, 1290);
      expect(s.used).toBe(0);
      send([focus]);
      events.get('anim:custom')({ serial: 2, action: 17 });
      s.tick(false, true, 1330);
      expect(s.used).toBe(1);
      expect(s.pool).toHaveLength(1);
      events.get('facet:changed')();
      expect(s.local.size).toBe(0);
    } finally {
      clock.mockRestore();
      s.destroy();
    }
  });
});
