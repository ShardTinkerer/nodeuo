// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container } from 'pixi.js';
import { bus } from '../src/core/event-bus.js';
import { skillsGroupManager } from '../src/managers/skills-group-manager.js';
import { net } from '../src/net/net-client.js';
import { buildChangeSkillLock, buildStatusRequest, buildUseSkill } from '../src/net/outgoing.js';
import { SkillsGump } from '../src/ui/gumps/skills-gump.js';
import { UIManager } from '../src/ui/ui-manager.js';

// Keep real Pixi containers, clipping, UIManager picking and packet builders.
// Only text measurement needs a canvas that happy-dom cannot provide.
vi.mock('pixi.js', async importOriginal => {
  const pixi = await importOriginal();
  class MeasuredText extends pixi.Container {
    constructor({ text, style }) { super(); this.text = text; this.style = style; }
    get width() { return Array.from(this.text).length * 7; }
    get height() { return 14; }
  }
  return { ...pixi, Text: MeasuredText };
});
vi.mock('../src/assets/asset-manager.js', () => ({ assets: { gumpTexture: async () => null } }));
vi.mock('../src/managers/drag-drop.js', () => ({ dragDrop: { isHolding: () => false } }));
vi.mock('../src/managers/profile-manager.js', () => ({ profile: { get: () => undefined, set: vi.fn() } }));
vi.mock('../src/world/world.js', () => ({ world: { player: { serial: 123 } } }));
vi.mock('../src/net/net-client.js', () => ({ net: { send: vi.fn() } }));

let panel, ui;
const skill = id => ({ id, lock: 0, cap: 1000, value: 250, base: 250 });
function flush() { vi.advanceTimersByTime(20); }
function point(control, x = 10) {
  return {
    clientX: (panel.x + panel._scroll.x + control.x + x) * ui.scale,
    clientY: (panel.y + panel._scroll.y + control.y - panel._scroll.scrollY + 8) * ui.scale,
  };
}
function mouse(type, coords) {
  window.dispatchEvent(new MouseEvent(type, { bubbles: true, cancelable: true, ...coords }));
}
function click(coords) {
  mouse('mousedown', coords);
  mouse('mouseup', coords);
  flush();
}
function row(id) { return panel._rows.find(item => item.visible && item.skillId === id); }

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.setItem('uo.reduced-motion', '1');
  ui = new UIManager(new Container());
  ui.setScale(1.5);
  panel = ui.addGump(new SkillsGump());
  expect(net.send).toHaveBeenCalledWith(buildStatusRequest(123, 5));
  net.send.mockClear();
  bus.emit('skills:list', { skills: [0, 5, 16, 57].map(skill) });
  flush();
});
afterEach(() => {
  ui.destroy();
  localStorage.clear();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('standard skills window', () => {
  it('reserves RMB for row locks and still closes from the title', () => {
    click({ ...point(row(57)), button: 2 });
    expect(ui.gumps).toContain(panel);
    expect(net.send).toHaveBeenCalledExactlyOnceWith(buildChangeSkillLock(57, 1));
    click({ clientX: (panel.x + 14) * ui.scale, clientY: (panel.y + 8) * ui.scale, button: 2 });
    expect(ui.gumps).toHaveLength(0);
  });

  it('keeps lock glyphs separate from actions, including passive skills and incremental updates', () => {
    const active = row(16);
    bus.emit('skills:update', { skill: { id: 16, lock: 1 } });
    flush();
    click(point(active, active.lock.x + 2));
    click(point(active, active.width - 1));
    click(point(active));
    click(point(row(0)));
    click(point(row(57)));
    expect(net.send.mock.calls.map(([packet]) => packet)).toEqual([
      buildChangeSkillLock(16, 2), buildChangeSkillLock(16, 0), buildUseSkill(17), buildUseSkill(1),
    ]);
  });

  it('supports group rename, reorder, lock-all and collapse after reusing controls', () => {
    const combat = panel._headers[0];
    vi.stubGlobal('prompt', () => 'Practice');
    const rename = vi.spyOn(skillsGroupManager, 'renameGroup').mockImplementation(() => {});
    const reorder = vi.spyOn(skillsGroupManager, 'reorderGroup').mockImplementation(() => {});
    const lockAll = vi.spyOn(skillsGroupManager, 'lockAll').mockImplementation(() => {});
    click({ ...point(combat), shiftKey: true });
    click({ ...point(panel._headers[1]), altKey: true });
    click({ ...point(combat), ctrlKey: true });
    expect(rename).toHaveBeenCalledWith('Combat', 'Practice');
    expect(reorder).toHaveBeenCalledWith(2, 1);
    expect(lockAll).toHaveBeenCalledWith('Combat', 0);
    expect(net.send.mock.calls.map(([packet]) => packet)).toEqual([
      buildChangeSkillLock(5, 0), buildChangeSkillLock(57, 0),
    ]);
    click(point(combat));
    expect(row(57)).toBeUndefined();
    click(point(row(16)));
    expect(net.send).toHaveBeenLastCalledWith(buildUseSkill(17));
  });

  it('drops onto a visible header after zoom and scroll, rejecting out-of-bounds releases', () => {
    bus.emit('skills:list', { skills: Array.from({ length: 58 }, (_, id) => skill(id)) });
    flush();
    const setGroup = vi.spyOn(skillsGroupManager, 'setGroupFor').mockImplementation(() => {});
    panel._scroll.scrollTo(120);
    const from = point(row(16));
    const to = point(panel._headers.find(header => header.skillGroup === 'Combat'));
    mouse('mousedown', from);
    mouse('mousemove', to);
    mouse('mouseup', to);
    expect(setGroup).not.toHaveBeenCalled();
    const target = point(panel._headers.find(header => header.skillGroup === 'Magic'));
    mouse('mousedown', from);
    mouse('mousemove', target);
    mouse('mouseup', target);
    expect(setGroup).toHaveBeenCalledExactlyOnceWith(16, 'Magic');
    expect(net.send).not.toHaveBeenCalled();
  });

  it.each(['close', 'blur', 'pointercancel'])('cleans up a pending drag on %s', reason => {
    const add = vi.spyOn(window, 'addEventListener');
    const remove = vi.spyOn(window, 'removeEventListener');
    const at = point(row(16));
    mouse('mousedown', at);
    mouse('mousemove', { ...at, clientX: at.clientX + 30 });
    expect(document.body.textContent).toContain('Evaluating Intelligence');
    if (reason === 'close') panel.close();
    else window.dispatchEvent(new Event(reason));
    expect(document.body.textContent).not.toContain('Evaluating Intelligence');
    for (const [type, handler] of add.mock.calls) expect(remove).toHaveBeenCalledWith(type, handler);
    mouse('mouseup', at);
    expect(net.send).not.toHaveBeenCalled();
  });
});
