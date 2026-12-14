// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { readChatAction } from '@uo/protocol';
import { bus } from '../src/core/event-bus.js';
import { chatManager } from '../src/managers/chat-manager.js';
import { net } from '../src/net/net-client.js';
import { ChatGump } from '../src/ui/gumps/chat-gump.js';

vi.mock('pixi.js', async importOriginal => {
  const pixi = await importOriginal();
  class MeasuredText extends pixi.Container {
    anchor = new pixi.Point();
    constructor({ text, style }) { super(); this.text = text; this.style = style; }
    get width() { return Array.from(this.text).length * 7; }
    get height() { return 14; }
  }
  return { ...pixi, Text: MeasuredText, CanvasTextMetrics: { measureText: text => ({ width: text.length * 7 }) } };
});
vi.mock('../src/assets/asset-manager.js', () => ({ assets: { gumpTexture: async () => null } }));
vi.mock('../src/managers/profile-manager.js', () => ({ profile: { get: () => undefined, set: vi.fn() } }));
vi.mock('../src/net/net-client.js', () => ({ net: { send: vi.fn() } }));

describe('classic conference form', () => {
  let panel;
  const action = () => readChatAction(net.send.mock.calls.at(-1)[0]);
  beforeEach(() => {
    panel = new ChatGump();
    bus.emit('chat:already-named', {});
    bus.emit('chat:conf-create', { name: 'General', protected: false });
    bus.emit('chat:conf-create', { name: 'Secret', protected: true });
    bus.emit('chat:joined-conf', { conf: 'General' });
    net.send.mockClear();
  });
  afterEach(() => {
    panel.dispose();
    bus.emit('net:close', {});
    vi.clearAllMocks();
  });
  it('masks and clears the password, switching only when B2 confirms the join', () => {
    panel._rows.find(row => row.channel === 'secret').button.onClick();
    panel._submit.onClick();
    expect(net.send).not.toHaveBeenCalled();
    panel._password.setValue('żółć');
    expect(panel._password._text.text).toBe('••••');
    expect(panel._password.serializeResponse().text).toBe('');
    panel._password.onKeyDown({ key: 'Enter', preventDefault() {} });
    expect(action()).toMatchObject({ command: 0x62, parameter: '"Secret" żółć' });
    expect(panel._password.value).toBe('');
    expect(chatManager.activeChannel).toBe('general');
    bus.emit('chat:joined-conf', { conf: 'Secret' });
    expect(chatManager.activeChannel).toBe('secret');
    expect(panel._input.value).toBe('');
    panel._rows.find(row => row.channel === 'general').button.onClick();
    expect(action().command).toBe(0x62);
    expect(action().parameter.trim()).toBe('"General"');
  });
  it('creates both public and password rooms and warns on a missing protection flag', () => {
    panel._input.setValue('Nowy');
    panel._submit.onClick();
    expect(action()).toMatchObject({ command: 0x63, parameter: 'Nowy' });
    panel._input.setValue('New Room');
    panel._password.setValue('pass');
    panel._submit.onClick();
    expect(action()).toMatchObject({ command: 0x63, parameter: 'New Room{pass}' });
    expect(panel._password.value).toBe('');
    bus.emit('chat:conf-create', { name: 'New Room', protected: false });
    bus.emit('chat:joined-conf', { conf: 'New Room' });
    expect(panel._hint._text.text).toContain('did not confirm');
  });
  it('never sends a password via speech or carries it between rooms', () => {
    panel._input.setValue('Secret');
    panel._password.setValue('pass');
    panel._input.setValue('Elsewhere');
    expect(panel._password.value).toBe('');
    bus.emit('net:close', {});
    panel._password.setValue('pass');
    panel._submit.onClick();
    expect(chatManager.join('Secret', 'pass')).toBe(false);
    expect(net.send).not.toHaveBeenCalled();
  });
});
