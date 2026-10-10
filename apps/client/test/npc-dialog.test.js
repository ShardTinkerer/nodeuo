// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { net } from '../src/net/net-client.js';
import { world } from '../src/world/world.js';
import { renderPaperdollPortrait } from '../src/ui/npc-paperdoll-portrait.js';
import { NpcDialogGump } from '../src/ui/gumps/npc-dialog-gump.js';
import { conversationArtwork } from '../src/ui/npc-dialog-art.js';

vi.mock('../src/ui/npc-paperdoll-portrait.js', () => ({
  renderPaperdollPortrait: vi.fn(async () => document.createElement('canvas')),
}));
const message = { requestId: 7, payload: { npcSerial: 123, name: 'Isaac', title: 'Banker',
  portrait: { body: 0x190, hue: 0x83EA, equipment: [] }, dialogue: { text: 'Welcome to Trinsic.' },
  history: [{ speaker: 'Isaac', text: 'An earlier line.' }], actions: [
    { id: 'talk', label: 'Tell me about the town', enabled: true },
    { id: 'locked', label: 'A secret', enabled: false, reason: 'Not yet trusted' },
  ] } };
let gump;
beforeEach(() => {
  document.body.innerHTML = '<div id="dom-ui"></div>';
  world.player = null;
  vi.spyOn(net, 'supportsNodeUO').mockReturnValue(false);
  vi.spyOn(net, 'sendNodeUOMessage').mockImplementation(() => {});
  renderPaperdollPortrait.mockClear();
  gump = new NpcDialogGump(message, { renderer: {} });
  gump._uiManager = { scale: 1.5, removeGump: () => gump.dispose() };
});
afterEach(() => { if (!gump.node.destroyed) gump.dispose(); vi.restoreAllMocks(); });

describe('visual novel conversation', () => {
  it('selects local artwork by service and ignores arbitrary server URLs', async () => {
    expect(conversationArtwork(message.payload)).toBe('bank');
    expect(conversationArtwork({ actions: [{ label: 'Open bank box' }] })).toBe('bank');
    expect(conversationArtwork({ title: 'Banker', dialogue: { scene: 'town' } })).toBe('town');
    expect(conversationArtwork({ dialogue: { scene: 'https://untrusted.example/image.png' } })).toBe('town');
    const image = gump._root.querySelector('.uo-vn-artwork');
    expect(image.getAttribute('src')).toBe('/custom/npc-dialog/bank-candlelight-v1.webp');
    await image.onload();
    expect(gump._root.dataset.artwork).toBe('bank');
    gump.applyMessage({ payload: { ...message.payload, dialogue: { scene: 'town' } } });
    expect(image.getAttribute('src')).toBe('/custom/npc-dialog/town-blue-hour-v1.webp');
    expect(gump._root.dataset.artwork).toBeUndefined();
    image.onerror();
    expect(gump._artworkFailed).toBe(true);
    gump.closeFromServer();
    expect(image.onload).toBeNull();
    expect(image.onerror).toBeNull();
  });
  it('renders server content as text, preserves disabled choices and prevents duplicate sends', () => {
    gump.applyMessage({ ...message, payload: { ...message.payload, dialogue: { text: '<img src=x onerror=alert(1)>' } } });
    expect(gump._text.textContent).toContain('<img');
    expect(gump._text.querySelector('img')).toBeNull();
    gump._actionControls[1].click();
    expect(net.sendNodeUOMessage).not.toHaveBeenCalled();
    gump._actionControls[0].click();
    gump._actionControls[0].click();
    expect(net.sendNodeUOMessage).toHaveBeenCalledTimes(1);
    expect(net.sendNodeUOMessage.mock.calls[0][0].payload).toMatchObject({
      operation: 'select', requestId: 7, data: { actionId: 'talk' },
    });
    gump.applyMessage(message);
    expect(gump._actionControls[0].disabled).toBe(false);
  });
  it('shows history, hides/restores dialogue and reuses unchanged portraits', async () => {
    await Promise.resolve();
    expect(gump._root.querySelectorAll('canvas')).toHaveLength(2);
    gump.applyMessage(message);
    expect(renderPaperdollPortrait).toHaveBeenCalledTimes(2);
    gump._history.click();
    expect(gump._text.textContent).toContain('An earlier line.');
    gump._hideUi(true);
    expect(gump._root.classList.contains('uo-vn--hidden')).toBe(true);
    gump._hideUi(false);
    expect(gump._root.classList.contains('uo-vn--hidden')).toBe(false);
  });
  it('handles shortcuts as a modal and sends one close, while server close sends none', () => {
    const key = new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true });
    window.dispatchEvent(key);
    expect(key.__uoUiHandled).toBe(true);
    expect(net.sendNodeUOMessage).toHaveBeenCalledTimes(1);
    gump.close();
    expect(net.sendNodeUOMessage.mock.calls.at(-1)[0].payload.operation).toBe('close');
    expect(document.querySelector('[data-npc-dialog]')).toBeNull();
  });
  it('disposes on server close and cancels pending portrait work', async () => {
    let finish;
    renderPaperdollPortrait.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    gump.applyMessage({ ...message, payload: { ...message.payload, portrait: { body: 0x191 } } });
    gump.closeFromServer();
    finish(document.createElement('canvas'));
    await Promise.resolve();
    expect(net.sendNodeUOMessage).not.toHaveBeenCalled();
    expect(document.querySelector('[data-npc-dialog]')).toBeNull();
  });
  it('restores hidden background gumps and releases the modal DOM state', () => {
    const node = new gump.node.constructor();
    gump._uiManager.gumps = [{ node }, gump];
    gump._fitViewport();
    expect(node.visible).toBe(false);
    expect(document.body.classList.contains('uo-vn-open')).toBe(true);
    gump.closeFromServer();
    expect(node.visible).toBe(true);
    expect(document.body.classList.contains('uo-vn-open')).toBe(false);
    node.destroy();
  });
  it('ignores an old generated answer after the conversation advances', async () => {
    net.supportsNodeUO.mockReturnValue(true);
    let finish;
    vi.spyOn(net, 'sendNodeUORequest').mockImplementation(() => new Promise((resolve) => { finish = resolve; }));
    gump._askInput.value = 'An old question';
    const request = gump._askGenerated();
    expect(gump._askButton.disabled).toBe(true);
    gump.applyMessage({ ...message, requestId: 8 });
    finish({ ok: false, error: 'A stale error' });
    await request;
    expect(gump._status.textContent).toBe('');
    expect(gump._askButton.disabled).toBe(false);
    expect(gump._askPending).toBe(false);
  });
});
