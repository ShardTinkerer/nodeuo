import { describe, it, expect } from 'vitest';
import { EventBus } from '../src/core/event-bus.js';
import { actorDirector } from '../src/renderer/diorama-director.js';
import { drawBestiary, dragonMouth } from '../src/renderer/diorama-bestiary.js';
import { wildMotion, mammalShapes, dragonShapes, shellShapes } from '../src/renderer/diorama-fauna.js';
import { createGeometry } from '../src/renderer/diorama-geometry.js';
import { family } from '../src/renderer/diorama-species.js';

const actor = (body, extra) => ({
  serial: 99,
  x: 0,
  y: 0,
  z: 0,
  body,
  dir: 4,
  species: family(body),
  ...extra,
});
function render(m, low = false) {
  const g = createGeometry(low ? 660 : 1470);
  drawBestiary(g, m, low);
  const out = g.finish();
  expect(out.limited, 'actor ' + m.body).toBe(false);
  expect(out.count).toBeGreaterThan(40);
  expect(out.data.every(Number.isFinite)).toBe(true);
  return Buffer.from(out.data.buffer, out.data.byteOffset, out.data.byteLength);
}
describe('Articulated wildlife', () => {
  it('keeps the authored skeletons inside both mesh budgets when inspecting and striking', () => {
    const ids = [...Object.keys(mammalShapes), ...Object.keys(dragonShapes), ...Object.keys(shellShapes)].map(
      Number,
    );
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBeGreaterThanOrEqual(70);
    for (const id of [...ids, 6, 13, 14, 15, 16, 24, 26, 40, 155]) {
      const idle = actor(id, { wildTick: 38 });
      const hit = { ...idle, action: 'attack', frame: 4, frames: 8, enrage: 2 };
      for (const low of [false, true]) {
        expect(render(idle, low).equals(render(hit, low)), 'actor ' + id).toBe(false);
      }
    }
  });
  it('preserves stable variation across views and does not inject idle gestures into an attack', () => {
    const m = actor(23, { hue: 41, color: 0x7f4e32, wildTick: 0 });
    expect(render(m).equals(render({ ...m }))).toBe(true);
    expect(render(m).equals(render({ ...m, serial: 101 }))).toBe(false);
    expect(render(m).equals(render({ ...m, wildTick: 57 }))).toBe(false);
    expect(wildMotion(m, 'wolf').stock).toBe(wildMotion({ ...m, x: 3, z: 5, wildTick: 90 }, 'wolf').stock);
    const attack = { ...m, action: 'attack', frame: 3, frames: 8 };
    expect(render(attack).equals(render({ ...attack, wildTick: 33 }))).toBe(true);
    expect(m.color).toBe(0x7f4e32);
    expect(dragonMouth(actor(46, { wildTick: 34 }))).not.toEqual(dragonMouth(actor(46, { wildTick: 51 })));
  });
  it('caps idle clocks, suppresses them for distant and moving actors and respects reduced motion', () => {
    const director = actorDirector({ mobiles: new Map() }, new EventBus());
    const model = { map: 0, half: 8, objects: [] };
    const cast = (count, reduced = false) => {
      const people = Array.from({ length: count }, (_, serial) =>
        actor(23, { serial, x: serial === 1 ? 10 : 0, stride: serial === 2 ? 0.2 : 0 }),
      );
      director.update(people, model, 830, reduced);
      return people.filter((m) => m.wildTick != null).map((m) => m.serial);
    };
    expect(cast(12)).toEqual([0, 3, 4, 5, 6]);
    expect(cast(12, true)).toEqual([]);
    expect(cast(29)).toEqual([]);
    director.dispose();
  });
});
