// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { bus } from '../src/core/event-bus.js';
import { net } from '../src/net/net-client.js';
import { buildPartyMessage, buildUnicodeSpeech } from '../src/net/outgoing.js';
import { createGameChat } from '../src/scenes/game-chat.js';
import { mountDioramaChat } from '../src/ui/diorama-chat.js';

let root, input, wrap, chat, log, prepare, send;
function key(key, init = {}) {
  document.activeElement.dispatchEvent(new KeyboardEvent('keydown', {
    key, bubbles: true, cancelable: true, ...init,
  }));
}
function type(text) {
  input.value = text;
  input.dispatchEvent(new Event('input'));
}
beforeEach(() => {
  bus.emit('journal:clear');
  send = vi.spyOn(net, 'send').mockImplementation(() => {});
  prepare = vi.fn();
  root = document.createElement('section');
  root.tabIndex = -1;
  root.innerHTML = '<button data-chat>Chat</button><footer></footer>';
  ({ wrap, input } = createGameChat(() => [{ name: 'go' }, { name: 'gmland' }]));
  document.body.append(wrap, root);
  chat = mountDioramaChat(root, { _chatInput: input }, prepare);
  log = root.querySelector('.d-chat-log');
});
afterEach(() => {
  chat?.dispose();
  document.body.replaceChildren();
  vi.restoreAllMocks();
});

describe('the shared 3D chat dock', () => {
  it('uses the game channel and history, restoring the same form in the same position', () => {
    chat.open();
    const mode = wrap.querySelector('select');
    mode.value = 'party';
    mode.dispatchEvent(new Event('change'));
    type('Hello');
    key('Enter');
    expect(send).toHaveBeenCalledWith(buildPartyMessage('Hello'));
    expect(document.activeElement).toBe(root);
    chat.open('[');
    expect(input.value).toBe('[');
    type('[g');
    key('Tab');
    expect(input.value).toBe('[go ');
    key('Tab');
    expect(input.value).toBe('[gmland ');
    type('[gmland market');
    key('Enter');
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[gmland market'));
    expect(send).toHaveBeenCalledTimes(2);
    expect(prepare).toHaveBeenCalledTimes(2);
    chat.dispose();
    chat = null;
    expect(document.body.firstElementChild).toBe(wrap);
    expect(wrap.nextElementSibling).toBe(root);
    expect(mode.value).toBe('party');
    expect(wrap.querySelector('button')).toBeNull();
    input.focus();
    type('Unsent');
    key('ArrowUp');
    expect(input.value).toBe('[gmland market');
    key('ArrowDown');
    expect(input.value).toBe('Unsent');
    bus.emit('message:journal', { text: 'after disposal' });
    expect(log.children).toHaveLength(0);
  });

  it('keeps composition, Tab and Escape inside the editor without triggering game actions', () => {
    root.querySelector('[data-chat]').click();
    expect(chat.owns(document.activeElement)).toBe(true);
    type('waf3');
    key('Enter', { isComposing: true });
    key('Enter', { repeat: true });
    expect(chat.active).toBe(true);
    key('Tab');
    expect(document.activeElement.type).toBe('submit');
    key('Tab', { shiftKey: true });
    expect(document.activeElement).toBe(input);
    key('Escape');
    expect(chat.active).toBe(false);
    expect(input.value).toBe('');
    expect(send).not.toHaveBeenCalled();
  });

  it('routes local commands and form submission without sending twice', () => {
    chat.open('/');
    type('/help');
    key('Enter');
    expect(log.textContent).toContain('/where');
    expect(log.textContent).not.toMatch(/\/(?:darken|lighten)/);
    bus.emit('journal:clear');
    chat.open('/');
    type('/where');
    key('Enter');
    expect(log.textContent).not.toBe('');
    expect(send).not.toHaveBeenCalled();
    chat.open();
    type('Hello from the gate');
    wrap.querySelector('button').click();
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(buildUnicodeSpeech('Hello from the gate'));
    expect(chat.active).toBe(false);
  });

  it('bounds the log, hides protocol markers and treats character names and messages as text', () => {
    for (let i = 0; i < 80; i++) bus.emit('message:journal', { text: String(i) });
    bus.emit('message:journal', { name: '<img>', text: '<a>safe</a>' });
    bus.emit('message:journal', { text: '@@OPEN_ADMIN_GUMP@@data' });
    bus.emit('message:journal', { text: '@@CRAFT_PROGRESS@@payload' });
    bus.emit('message:journal', { text: 'a lamp', textType: 8 });
    expect(log.childElementCount).toBe(64);
    expect(log.lastElementChild.textContent).toBe('<img> <a>safe</a>');
    expect(log.querySelector('a,img')).toBeNull();
    bus.emit('journal:clear');
    expect(log.childElementCount).toBe(0);
  });
});
