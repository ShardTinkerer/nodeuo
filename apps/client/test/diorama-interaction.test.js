// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { dragDrop } from '../src/managers/drag-drop.js';
import { targetManager } from '../src/managers/target-manager.js';
import { routeAdventureKey, worldControls } from '../src/ui/diorama-interaction.js';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
  delete document.pointerLockElement;
  dragDrop.held = null;
});

const pointer = { clientX: 100, clientY: 100 };
function setup(locked = false) {
  const canvas = { getBoundingClientRect: () => ({ top: 0, left: 0, width: 200, height: 200 }) };
  if (locked) Object.defineProperty(document, 'pointerLockElement', { value: canvas, configurable: true });
  const state = { target: { kind: 'mobile', serial: 33, name: 'Carlo' }, war: false };
  const perform = vi.fn(() => {
    state.prompt = null;
  });
  vi.spyOn(targetManager, 'selectEntity').mockImplementation(() => {});
  const inspect = vi.fn();
  const controls = worldControls({
    canvas,
    inspect,
    deck: { api: { aim: () => state, perform }, tell: vi.fn() },
    world: {},
    scene: {},
    housing: { editing: false },
    camera: () => ({ first: true, eye: { x: 0, y: 1.6, z: 0 }, yaw: 0, pitch: 0, zoom: 1 }),
  });
  const click = () => controls.click(pointer);
  const double = () => controls.click(pointer, true);
  const altClick = () => controls.click({ ...pointer, altKey: true });
  return { state, perform, click, double, skip: controls.skipClick, altClick, inspect };
}

describe.each([false, true])('3D world clicks, pointer lock %s', (locked) => {
  it('inspects the clicked mobile without overriding a prompt or arming double-click', () => {
    const { state, perform, altClick, double, inspect } = setup(locked);
    state.war = true;
    state.prompt = 'object';
    altClick();
    expect(inspect).not.toHaveBeenCalled();
    altClick();
    double();
    expect(inspect.mock.calls).toEqual([[33]]);
    expect(perform.mock.calls).toEqual([['pick']]);
    expect(targetManager.selectEntity).not.toHaveBeenCalled();
  });

  it.each([false, true])('never uses or attacks after a targeting click in war mode %s', (war) => {
    const { state, perform, click, double } = setup(locked);
    state.war = war;
    state.prompt = 'object';
    click();
    click();
    double();
    expect(perform.mock.calls).toEqual([['pick']]);
    click();
    click();
    double();
    expect(perform.mock.calls[1]).toEqual([war ? 'attack' : 'use']);
  });

  it('does not use a drop recipient or an object under a dismissed menu', () => {
    const { perform, click, double, skip } = setup(locked);
    dragDrop.held = { serial: 42 };
    vi.spyOn(dragDrop, 'canDrop').mockReturnValue(true);
    const drop = vi.spyOn(dragDrop, 'dropToContainer').mockImplementation(() => {
      dragDrop.held = null;
    });
    click();
    click();
    double();
    expect(drop).toHaveBeenCalledOnce();
    skip();
    click();
    double();
    expect(perform).not.toHaveBeenCalled();
  });

  it('does not act on a different mobile or replay a cursor that arrived on the second click', () => {
    const { state, perform, click, double } = setup(locked);
    click();
    state.target.serial++;
    click();
    double();
    expect(perform).not.toHaveBeenCalled();
    click();
    state.prompt = 'position';
    click();
    double();
    expect(perform.mock.calls).toEqual([['pick']]);
  });
});

it('advances Adventure focus once per Tab, skipping hidden and disabled buttons in both directions', () => {
  const panel = document.body.appendChild(document.createElement('aside'));
  panel.className = 'd-kit';
  panel.innerHTML =
    '<button>One</button><button disabled>Two</button><button hidden>Three</button><input><select></select>';
  for (const el of panel.children) Object.defineProperty(el, 'offsetWidth', { value: el.hidden ? 0 : 20 });
  panel.firstChild.focus();
  const tab = (shiftKey) => {
    for (const type of ['keydown', 'keyup']) {
      expect(
        routeAdventureKey({
          target: document.activeElement,
          key: 'Tab',
          shiftKey,
          type,
          preventDefault: vi.fn(),
        }),
      ).toBe(true);
    }
  };
  tab(false);
  expect(document.activeElement).toBe(panel.querySelector('input'));
  tab(true);
  expect(document.activeElement).toBe(panel.firstChild);
  tab(true);
  expect(document.activeElement).toBe(panel.lastChild);
  expect(routeAdventureKey({ target: document.activeElement, key: 'Escape' })).toBe(false);
});
