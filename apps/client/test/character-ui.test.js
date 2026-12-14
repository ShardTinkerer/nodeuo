import { describe, expect, it } from 'vitest';
import { assignContainerSlots } from '../src/ui/gumps/container-grid.js';
import { SkillList, skillPoints } from '../src/ui/gumps/skill-list.js';

describe('skill journal', () => {
  it('keeps selection across sort and refresh, including zero index', () => {
    const list = new SkillList();
    list.snapshot([{ id: 0, value: 100, base: 50 }, { id: 3, value: 220, base: 100 }]);
    list.refresh();
    expect(list.selectedId).toBe(0);
    list.sort = 'value';
    list.refresh();
    expect(list.rows.map(s => s.id)).toEqual([3, 0]);
    expect(list.selectedId).toBe(0);
    list.update({ id: 0, value: 120, base: 51 });
    list.refresh();
    expect(skillPoints(list.gain(list.skills.get(0)))).toBe('0.1');
    expect(skillPoints(list.total)).toBe('34.0');
    expect(skillPoints(list.base)).toBe('15.1');
  });
  it('filters by trained base, pin and query while keeping the full total', () => {
    const list = new SkillList();
    list.snapshot([{ id: 0, value: 45, base: 0 }, { id: 1, value: 300, base: 290 }]);
    list.filter = 'trained';
    list.refresh();
    expect(list.rows.map(r => r.id)).toEqual([1]);
    expect(list.selectedId).toBe(1);
    expect(list.total).toBe(345);
    list.filter = 'pinned';
    list.pins.add(0);
    list.query = '   ALChemy ';
    list.refresh();
    expect(list.selectedId).toBe(0);
    list.query = 'missing';
    list.refresh();
    expect(list.selectedId).toBe(null);
    expect(list.rows).toHaveLength(0);
  });
});

describe('inventory grid', () => {
  const layout = items => assignContainerSlots(items, 5, 32, 32);
  it('protects adjacent coordinates when items collide, independent of packet order', () => {
    const input = [{ serial: 2 }, { serial: 3, gridX: 32 }, { serial: 1 }, { serial: 4, gridY: 96 }];
    const slots = layout(input);
    expect(slots).toEqual(new Map([[1, 0], [3, 1], [4, 15], [2, 2]]));
    expect(layout([...input].reverse())).toEqual(slots);
    expect(input[0]).toEqual({ serial: 2 });
  });
  it('lays out a large pile without overlaps or gaps', () => {
    const slots = layout(Array.from({ length: 10_000 }, (_, i) => ({ serial: 10_000 - i })));
    expect(slots.size).toBe(10_000);
    expect(slots.get(1)).toBe(0);
    expect(slots.get(10_000)).toBe(9999);
  });
});
