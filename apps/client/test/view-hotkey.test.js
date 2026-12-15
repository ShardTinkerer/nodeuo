// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { dragDrop } from '../src/managers/drag-drop.js';
import { hotkeys, MacroAction } from '../src/managers/hotkeys-manager.js';
import { macroManager } from '../src/managers/macro-manager.js';
import { profile } from '../src/managers/profile-manager.js';
import { targetManager } from '../src/managers/target-manager.js';
import { isViewHotkey, viewHotkeyLabel } from '../src/managers/view-hotkey.js';
import { GameScene } from '../src/scenes/game-scene.js';
import { openDiorama } from '../src/ui/diorama.js';
import { world } from '../src/world/world.js';

vi.mock('../src/ui/diorama.js', () => ({ openDiorama: vi.fn() }));
vi.mock('../src/renderer/light-points.js', () => ({ lightPoints: { destroy: vi.fn() } }));

let scene;
const key = (name = 'F8', options) => new KeyboardEvent('keydown', { key: name, cancelable: true, ...options });

beforeEach(() => {
  localStorage.clear();
  hotkeys.install();
  profile.bindCharacter('Trammel', 'Alice');
  macroManager.macros = [];
  world.reset();
  world.player = world.ensureMobile(12);
  scene = new GameScene({ world: { removeChildren() {} }, ui: { removeChildren() {} } });
  scene.gc.scene = scene;
  scene.loaded = true;
});

afterEach(() => {
  vi.restoreAllMocks();
  openDiorama.mockClear();
  targetManager.active = false;
  document.body.replaceChildren();
});

describe('shared 2D and 3D view shortcut', () => {
  it('enters first person once when both a key and the zoom gesture request it', async () => {
    expect(viewHotkeyLabel()).toBe('F8');
    const event = key();
    scene._onKey(event);
    expect(event.defaultPrevented).toBe(true);
    expect(scene._requestFirstPerson()).toBe(false);
    await vi.dynamicImportSettled();
    expect(openDiorama).toHaveBeenCalledExactlyOnceWith(scene, true);
    expect(scene._openingEyes).toBeNull();
  });

  it('honours the preference on both sides, including a focused 3D toolbar button', () => {
    profile.set('input.viewHotkey', 'Shift+F8');
    expect(isViewHotkey(key())).toBe(false);
    const panel = document.createElement('section');
    panel.className = 'uo-diorama';
    const button = panel.appendChild(document.createElement('button'));
    document.body.appendChild(panel);
    button.focus();
    expect(isViewHotkey(key('F8', { shiftKey: true }))).toBe(true);
    expect(scene._requestFirstPerson()).toBe(false);
    profile.set('input.viewHotkey', 'Off');
    expect(viewHotkeyLabel()).toBe('');
    expect(isViewHotkey(key('F8', { shiftKey: true }))).toBe(false);
  });

  it('respects disabled defaults and accepts a custom combination', () => {
    profile.set('experimental.disableDefaultHotkeys', true);
    expect(isViewHotkey(key())).toBe(false);
    profile.set('input.viewHotkey', 'Ctrl+F8');
    expect(isViewHotkey(key('F8', { ctrlKey: true }))).toBe(true);
  });

  it.each([{ repeat: true }, { isComposing: true }, { shiftKey: true }, { ctrlKey: true },
    { metaKey: true }, { altKey: true }])('ignores mismatched or unsafe key events %j', flags => {
    expect(isViewHotkey(key('F8', flags))).toBe(false);
    const event = key();
    event.preventDefault();
    expect(isViewHotkey(event)).toBe(false);
  });

  it('honours direct bindings, both halves of a chord, and the active character', () => {
    hotkeys.bindCombo('F8', MacroAction.OpenJournal);
    expect(viewHotkeyLabel()).toBe('');
    profile.bindCharacter('Trammel', 'Bob');
    expect(viewHotkeyLabel()).toBe('F8');
    hotkeys.bindChord({ key: 'f9' }, { key: 'F8' }, MacroAction.OpenJournal);
    expect(isViewHotkey(key())).toBe(false);
    profile.set('input.viewHotkey', 'F9');
    expect(isViewHotkey(key('F9'))).toBe(false);
    profile.bindCharacter('Trammel', 'Alice');
    expect(viewHotkeyLabel()).toBe('');
    hotkeys.unbindCombo('f8');
    expect(viewHotkeyLabel()).toBe('F8');
  });

  it('gives existing macros priority and keeps 3D chat out of 2D capture listeners', () => {
    macroManager.macros = [{ key: 'f8', actions: [] }];
    const run = vi.spyOn(macroManager, 'runAsync').mockResolvedValue();
    expect(viewHotkeyLabel()).toBe('');
    const panel = document.createElement('section');
    panel.className = 'uo-diorama';
    document.body.appendChild(panel);
    macroManager._onKey(key());
    expect(run).not.toHaveBeenCalled();
    panel.remove();
    macroManager._onKey(key());
    expect(run).toHaveBeenCalledTimes(1);
  });

  it.each(['input', 'textarea', 'select', 'div'])('leaves %s editors alone', tag => {
    const el = document.createElement(tag);
    el.tabIndex = 0;
    if (tag === 'div') el.setAttribute('contenteditable', 'true');
    document.body.appendChild(el);
    el.focus();
    scene._onKey(key());
    expect(scene._openingEyes).toBeFalsy();
    expect(scene._requestFirstPerson()).toBe(false);
  });

  it('blocks the shortcut during targeting, drag, modal dialogs and focused gump editing', () => {
    targetManager.active = true;
    expect(scene._requestFirstPerson()).toBe(false);
    targetManager.active = false;
    vi.spyOn(dragDrop, 'isHolding').mockReturnValueOnce(true);
    expect(scene._requestFirstPerson()).toBe(false);
    scene._ui = { isModalOpen: () => true };
    expect(scene._requestFirstPerson()).toBe(false);
    scene._ui = { focused: { acceptKeyboardInput: true } };
    expect(scene._requestFirstPerson()).toBe(false);
    scene._ui = null;
    document.body.appendChild(document.createElement('dialog')).setAttribute('open', '');
    expect(scene._requestFirstPerson()).toBe(false);
  });

  it('rechecks scene ownership and targeting when the lazy renderer arrives', async () => {
    scene._onKey(key());
    targetManager.active = true;
    await vi.dynamicImportSettled();
    expect(openDiorama).not.toHaveBeenCalled();
    targetManager.active = false;
    scene._onKey(key());
    scene.unload();
    await vi.dynamicImportSettled();
    expect(openDiorama).not.toHaveBeenCalled();
    expect(scene._openingEyes).toBeNull();
  });

  it('drops held input and pending paths but keeps in-flight walk acknowledgements', () => {
    scene._heldDirs = new Set([2]);
    scene._mouseHeld = scene._dragSelectActive = scene._heldDirsRun = true;
    scene._autowalk = { dirs: [2], idx: 0 };
    scene._autowalkRequestId = 12;
    scene._touchState = { x: 25, y: 30 };
    scene._pendingMoves.set(1, {});
    scene.releaseWorldInput();
    expect(scene._heldDirs.size).toBe(0);
    expect(scene._autowalkRequestId).toBe(13);
    expect(scene._pendingMoves.has(1)).toBe(true);
    expect(scene).toMatchObject({
      _mouseHeld: false, _heldDirsRun: false, _dragSelectActive: false, _autowalk: null, _touchState: null,
    });
  });
});
