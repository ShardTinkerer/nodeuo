import { describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import * as items from '../src/world/items.js';
import { rehearsalProfile } from '../src/admin/gm-land-routes.js';
import { createCourse } from '../src/lab/runtime.js';
import { LabSupervisor } from '../src/lab/supervisor.js';
import { zoneFor } from '../src/lab/green-acres.js';
import { batch } from '../src/lab/rehearsal.js';

describe('GM Land', () => {
  it('exports combat attributes and plain worn artwork, without cross-world identities', () => {
    const world = new World();
    const m = world.createMobile({ str: 101, int: 95, dex: 75, name: 'Private' });
    Object.assign(m, { isPlayer: true, accountName: 'Private', skills: { 3: 85 } });
    const pack = world.createItem({ itemId: 0xe75, layer: 21, parent: m.serial });
    world.createItem({ itemId: 0xeed, amount: 600, parent: pack.serial });
    world.createItem({ itemId: 0xe7c, layer: 29, parent: m.serial });
    world.createItem({
      itemId: 0x1515,
      layer: 20,
      parent: m.serial,
      hue: 33,
      name: 'Rare',
      script: 'custom',
    });
    const profile = rehearsalProfile({ world, items }, m.serial);
    expect(profile.items).toEqual([{ itemId: 0x1515, hue: 33 }]);
    expect(profile.str).toBe(101);
    expect(profile.skills[3]).toBe(85);
    profile.skills[3] = 0;
    expect(m.skills[3]).toBe(85);
    expect(JSON.stringify(profile)).not.toMatch(/Private|Rare|serial|password|script|custom/);
  });
  it('times accepted movement, reports net stamina and discards shortcuts', () => {
    const course = createCourse();
    const track = zoneFor('run');
    const m = {
      x: track.x - 30,
      y: track.y,
      map: 1,
      stam: 50,
      name: 'Runner',
      client: { sendSystemMessage: vi.fn() },
    };
    course.start(m);
    for (let n = 0; n < 60; n++) {
      const before = { x: m.x, y: m.y };
      m.x++;
      if (n % 10 === 0) m.stam--;
      course.step(m, before, n >= 20, 1000 + n * 200);
    }
    expect(course.results).toEqual(['Runner · 11.80 s · 40/60 running · stamina 50 → 44']);
    course.start(m);
    course.step(m, { x: m.x - 1, y: m.y }, true, 19000);
    expect(course.results).toHaveLength(1);
    expect(m.client.sendSystemMessage).toHaveBeenLastCalledWith(expect.stringContaining('Off the track'));
  });
  it('does not rotate worlds or launch additional children during disposal', async () => {
    const lab = new LabSupervisor({ scriptsDir: 'src', saveDir: 'save' });
    lab.stop = vi.fn().mockResolvedValue(undefined);
    expect(lab.dispose()).toBe(lab.dispose());
    await lab.dispose();
    expect(lab.stop).toHaveBeenCalledTimes(1);
    expect(() => lab.run('start')).toThrow('busy');
  });
  it('keeps test batches reproducible, without mutating templates or using ambient randomness', () => {
    const team = [0, 1].map((side) => ({
      side,
      x: side ? 6 : -6,
      str: 70,
      dex: 50,
      stam: 50,
      hpMax: 70,
      attackInterval: 1800,
    }));
    const input = { team, samples: 30, seed: 1234 };
    const first = batch(input);
    expect(first.trace.length).toBeGreaterThan(0);
    expect(batch(input)).toEqual(first);
    expect(batch({ ...input, seed: 1 }).trace).not.toEqual(first.trace);
    expect(team[0]).not.toHaveProperty('hp');
  });
});
