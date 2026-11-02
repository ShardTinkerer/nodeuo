// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { contextMenu } from '../src/ui/controls/context-menu.js';

beforeEach(() => {
  vi.useFakeTimers();
  document.body.innerHTML = '<button id="previous">Previous</button>';
});
afterEach(() => { contextMenu.hide(); vi.useRealTimers(); vi.restoreAllMocks(); });

describe('context-menu lifecycle and accessibility', () => {
  it('cancels delayed binding when hidden before its next frame', () => {
    const add = vi.spyOn(document, 'addEventListener');
    contextMenu.show(10, 10, [{ label: 'Open' }]);
    contextMenu.hide();
    vi.runAllTimers();
    expect(add.mock.calls.filter(([type]) => type === 'keydown' || type === 'mousedown')).toHaveLength(0);
    expect(document.querySelector('[role=menu]')).toBeNull();
  });

  it('keeps only the latest menu active and restores keyboard focus', () => {
    const previous = document.querySelector('#previous'); previous.focus();
    contextMenu.show(10, 10, [{ label: 'Old' }]);
    contextMenu.show(10, 10, [{ label: 'New' }, { label: 'Unavailable', disabled: true }]);
    vi.runAllTimers();
    expect(document.querySelectorAll('[role=menu]')).toHaveLength(1);
    expect(document.activeElement.textContent).toBe('New');
    expect(document.querySelector('[aria-disabled=true]').tabIndex).toBe(-1);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    expect(document.activeElement).toBe(previous);
    expect(document.querySelector('[role=menu]')).toBeNull();
  });

  it('does not close a replacement opened by an action', () => {
    contextMenu.show(10, 10, [{ label: 'More', onClick: () => contextMenu.show(20, 20, [{ label: 'Child' }]) }]);
    vi.runAllTimers();
    document.querySelector('[role=menuitem]').click();
    vi.runAllTimers();
    expect(document.querySelector('[role=menuitem]').textContent).toBe('Child');
  });

  it('renders untrusted labels as text and keeps negative coordinates visible', () => {
    contextMenu.show(-100, -100, [{ label: '<img src=x onerror=alert(1)>' }]);
    vi.runAllTimers();
    const menu = document.querySelector('[role=menu]');
    expect(menu.querySelector('img')).toBeNull();
    expect(menu.style.left).toBe('4px');
    expect(menu.style.top).toBe('4px');
  });
});
