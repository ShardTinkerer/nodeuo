import { afterEach, describe, expect, it, vi } from 'vitest';
import { decodeCharacterList } from '../src/net/incoming.js';
import { confirmCharacterDeletion, installCharacterDeletion } from '../src/scenes/character-deletion.js';
import { LoginScene, LoginSteps } from '../src/scenes/login-scene.js';
import { net } from '../src/net/net-client.js';
import { NetClient } from '../src/net/net-client.js';
import { NodeUOJsonKind } from '@uo/nodeuo-protocol';
import { characterList, characterListUpdate } from '@uo/protocol';
import { availableCharacterSlot, visibleCharacterSlots } from '../src/scenes/character-roster.js';
import { assets } from '../src/assets/asset-manager.js';

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); net.nodeUOCharacterSlots = null; net.nodeUONegotiated = false; net.nodeUOJsonTransport = false; net.state = ''; });

function roster(flags = 0, update = false) {
  const bytes = new Uint8Array(4 + 5 * 60 + (update ? 0 : 5));
  bytes[0] = update ? 0x86 : 0xa9;
  const view = new DataView(bytes.buffer);
  view.setUint16(1, bytes.length);
  bytes[3] = 5;
  bytes.set(new TextEncoder().encode('Elena'), 4);
  if (!update) view.setUint32(bytes.length - 4, flags);
  return bytes;
}

describe('classic character roster', () => {
  it('sends the advertised shard number instead of its row position', () => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    const scene = { _servers: [{ index: 4 }, { index: 0x102 }], _serverIndex: 1,
      _step: LoginSteps.ServerSelection, _setStep: vi.fn() };
    LoginScene.prototype._doSelectServer.call(scene);
    expect(net.send).toHaveBeenCalledWith(Uint8Array.of(0xA0, 1, 2));
  });
  it('uses classic WebSockets and the selected endpoints for both bridge connections', async () => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    vi.spyOn(net, 'connect').mockResolvedValue();
    vi.spyOn(net, 'close').mockImplementation(() => {});
    const scene = { _setStep: vi.fn(), _clearReconnectTimers: vi.fn() };
    await LoginScene.prototype._doConnect.call(scene, {
      mode: 'bridge', bridgeUrl: 'ws://localhost:2595/bridge?target=old%3A1&relayKey=2',
      host: 'login.example', port: 2593, account: 'Test', password: 'Test',
    });
    expect(net.connect.mock.calls[0]).toEqual([
      'ws://localhost:2595/bridge?target=login.example%3A2593', { bridge: true },
    ]);
    expect(net.send.mock.calls.map(([packet]) => packet[0])).toEqual([0xEF, 0x80]);
    await LoginScene.prototype._relayReconnect.call(scene, { ip: '192.0.2.9', port: 2594, authKey: 123 });
    expect(net.connect.mock.calls[1]).toEqual([
      'ws://localhost:2595/bridge?target=192.0.2.9%3A2594&relayKey=123', { bridge: true },
    ]);
    expect([...net.send.mock.calls[2][0].slice(0, 9)]).toEqual([0, 0, 0, 123, 0x91, 0, 0, 0, 123]);
  });
  it.each([[0, 5], [0x1bc, 1], [0x40, 6], [0x1040, 7], [0x180, 5], [0x800, 5]])(
    'maps CharacterListFlags %i to %i slots without confusing expansion flags', (flags, count) => {
      expect(decodeCharacterList(roster(flags)).slotCount).toBe(count);
    },
  );
  it('decodes the names-only 0x86 update without reading missing cities or flags', () => {
    const info = decodeCharacterList(roster(0, true));
    expect(info.update).toBe(true);
    expect(info.characters[0].name).toBe('Elena');
    expect(info.cities).toBeUndefined();
    expect(info.slotCount).toBeUndefined();
  });
  it('keeps negotiated metadata and refreshes an already visible roster on 0x86', () => {
    const cities = [{ index: 1, name: 'Britain' }];
    const scene = { _cities: cities, _slotCount: 1, _step: LoginSteps.CharacterSelection,
      _renderCharacterSelection: vi.fn(), _setStep: vi.fn() };
    LoginScene.prototype._onCharList.call(scene, decodeCharacterList(roster(0, true)));
    expect(scene._cities).toBe(cities);
    expect(scene._slotCount).toBe(1);
    expect(scene._renderCharacterSelection).toHaveBeenCalledOnce();
  });
  it('does not offer a padded wire slot beyond the server limit for creation', () => {
    const scene = { _characters: [{ name: 'Elena' }, { name: '' }], _slotCount: 1, _setStep: vi.fn() };
    LoginScene.prototype._beginCreation.call(scene);
    expect(scene._setStep).not.toHaveBeenCalled();
  });
  it('honors an emulator roster shrinking after deletion while keeping its feature capacity for future updates', () => {
    const scene = { _slotCount: 7, _step: LoginSteps.CharacterSelection, _renderCharacterSelection: vi.fn() };
    LoginScene.prototype._onCharList.call(scene, decodeCharacterList(characterListUpdate([], 5)));
    expect(scene._slotCount).toBe(7);
    expect(visibleCharacterSlots(scene)).toHaveLength(5);
    LoginScene.prototype._onCharList.call(scene, decodeCharacterList(characterListUpdate([], 6)));
    expect(visibleCharacterSlots(scene)).toHaveLength(6);
  });
  it('decodes a legacy emulator city layout without shifting the feature flags', () => {
    const packet = characterList([{ name: 'Elena' }], [{ city: 'Britain', area: 'Sweet Dreams Inn' }], 0x180, 0, { modern: false, slots: 5 });
    expect(decodeCharacterList(packet)).toMatchObject({ flags: 0x180, slotCount: 5,
      cities: [{ index: 0, name: 'Britain', area: 'Sweet Dreams Inn' }] });
  });
  it('honors an emulator that advertises fewer than five actual wire slots', () => {
    const bytes = new Uint8Array(4 + 2 * 60 + 5);
    const view = new DataView(bytes.buffer);
    bytes[0] = 0xa9; view.setUint16(1, bytes.length); bytes[3] = 2;
    expect(decodeCharacterList(bytes).slotCount).toBe(2);
  });
  it('creates in the selected empty slot without compacting sparse indices', () => {
    vi.spyOn(assets, 'initCharacterCreation').mockResolvedValue();
    const scene = { _characters: [{ name: 'Elena' }, { name: '' }, { name: 'Avery' }, { name: '' }],
      _slotCount: 5, _chosenSlot: 3, _setStep: vi.fn() };
    LoginScene.prototype._beginCreation.call(scene);
    expect(scene._creation.slot).toBe(3);
    expect(scene._setStep).toHaveBeenCalledWith(LoginSteps.CharacterCreation);
  });
  it('sends the actual sparse selected slot instead of the visible row index', () => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    const scene = Object.assign(Object.create(LoginScene.prototype), {
      _characters: Array.from({ length: 7 }, () => ({ name: '' })), _chosenSlot: 6,
      _setStep: vi.fn(), _prepareWorld: vi.fn().mockResolvedValue(),
    });
    scene._characters[6] = { name: 'Elena' };
    LoginScene.prototype._doPlay.call(scene);
    const packet = net.send.mock.calls[0][0];
    expect(new DataView(packet.buffer, packet.byteOffset).getUint32(65)).toBe(6);
    expect(net.send.mock.invocationCallOrder[0]).toBeLessThan(scene._prepareWorld.mock.invocationCallOrder[0]);
  });
  it('does not warm up the world or retry creation after the socket has closed', () => {
    vi.spyOn(net, 'send').mockReturnValue(false);
    const scene = { _showPopup:vi.fn(), _prepareWorld:vi.fn().mockResolvedValue() };
    LoginScene.prototype._sendEntry.call(scene, Uint8Array.of(0xf8));
    expect(scene._showPopup).toHaveBeenCalledOnce();
    expect(scene._prepareWorld).not.toHaveBeenCalled();
    expect(net.send).toHaveBeenCalledOnce();
  });
  it('limits new characters while keeping existing high slots visible after the shard lowers its limit', () => {
    net.nodeUOJsonTransport = true; net.nodeUONegotiated = true; net.nodeUOCharacterSlots = 2;
    const scene = { _characters: Array.from({ length: 7 }, () => ({ name: '' })), _slotCount: 7 };
    scene._characters[6] = { name: 'Elena' };
    expect(visibleCharacterSlots(scene).map(({ slot }) => slot)).toEqual([0, 1, 6]);
    expect(availableCharacterSlot(scene)).toBe(0);
    scene._characters[0] = { name: 'Avery' };
    expect(availableCharacterSlot(scene)).toBe(-1);
    net.nodeUOJsonTransport = false;
    expect(availableCharacterSlot(scene)).toBe(1);
  });
});

describe('negotiated character limits', () => {
  function hello(slots, extra = {}) {
    return { kind: NodeUOJsonKind.Hello, feature: 'protocol.session',
      payload: { protocol: 2, features: [], phase: 'character-selection', offerId: 'offer-test',
        ...(slots === undefined ? {} : { limits: { characterSlots: slots } }), ...extra } };
  }
  it('accepts exact limits on the negotiated JSON transport and echoes the offer identity', () => {
    const client = new NetClient(); client.nodeUOJsonTransport = true;
    const send = vi.spyOn(client, 'sendNodeUOMessage').mockReturnValue(true);
    expect(client._onNodeUOJsonMessage(hello(3))).toBe(true);
    expect(send.mock.calls[0][0].payload).toMatchObject({ phase: 'character-selection', offerId: 'offer-test' });
    expect(client.nodeUOCharacterSlots).toBe(3);
    client._onNodeUOJsonMessage(hello(undefined, { phase: 'world', offerId: 'world-offer' }));
    expect(client.nodeUOCharacterSlots).toBe(3);
    client.close();
    expect(client.nodeUOCharacterSlots).toBeNull();
  });
  it.each([0, 8, 1.5, '3', null])('ignores invalid private character limit %s', (slots) => {
    const client = new NetClient(); client.nodeUOJsonTransport = true;
    vi.spyOn(client, 'sendNodeUOMessage').mockReturnValue(true);
    client._onNodeUOJsonMessage(hello(slots));
    expect(client.nodeUOCharacterSlots).toBeNull();
    client.close();
  });
  it('does not activate private limits or acknowledge a hello on a standard emulator connection', () => {
    const client = new NetClient();
    const send = vi.spyOn(client, 'sendNodeUOMessage').mockReturnValue(true);
    expect(client._onNodeUOJsonMessage(hello(2))).toBe(false);
    expect(send).not.toHaveBeenCalled();
    expect(client.nodeUOCharacterSlots).toBeNull();
    client.close();
  });
});

describe('server-authoritative character deletion', () => {
  function scene() {
    const subscriptions = new Map();
    const result = { _characters: [{ name: 'Elena' }], _password: 'password',
      _sub: (name, handler) => subscriptions.set(name, handler),
      _showPopup: vi.fn(), _setStep: vi.fn(), subscriptions };
    installCharacterDeletion(result, LoginSteps);
    return result;
  }
  it.each([0, 1, 2, 3, 4, 5])('preserves the roster after 0x85 result %i', (status) => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    const login = scene();
    confirmCharacterDeletion(login, 0, LoginSteps);
    expect(net.send).not.toHaveBeenCalled();
    login._showPopup.mock.calls[0][2]();
    expect(net.send).toHaveBeenCalledOnce();
    expect(login._characters[0].name).toBe('Elena');
    login.subscriptions.get('char:delete-ack')({ status });
    expect(login._characters[0].name).toBe('Elena');
    expect(login._deletingSlot).toBeNull();
    expect(login._showPopup).toHaveBeenCalledTimes(2);
  });
  it('reports send failure and preserves the character when disconnected', () => {
    vi.spyOn(net, 'send').mockReturnValue(false);
    const login = scene();
    confirmCharacterDeletion(login, 0, LoginSteps);
    login._showPopup.mock.calls[0][2]();
    expect(login._characters[0].name).toBe('Elena');
    expect(login._deletingSlot).toBeNull();
    expect(login._showPopup.mock.calls.at(-1)[0]).toMatch(/could not be sent/);
  });
  it('clears only the deleted slot on an authoritative refresh and retains the rest of the roster', () => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    const login = scene();
    login._characters = [{ name: 'Elena' }, { name: '' }, { name: 'Avery' }];
    login._slotCount = 5; login._step = LoginSteps.CharacterSelection;
    login._renderCharacterSelection = vi.fn();
    confirmCharacterDeletion(login, 0, LoginSteps);
    login._showPopup.mock.calls[0][2]();
    expect(login._characters[0].name).toBe('Elena');
    LoginScene.prototype._onCharList.call(login, decodeCharacterList(characterListUpdate([null, null, { name: 'Avery' }])));
    expect(login._deletingSlot).toBeNull();
    expect(login._characters[0].name).toBe('');
    expect(login._characters[2]).toMatchObject({ slot: 2, name: 'Avery' });
  });
  it('keeps the deletion error visible when a shard immediately refreshes the unchanged list', () => {
    vi.spyOn(net, 'send').mockReturnValue(true);
    const login = scene();
    confirmCharacterDeletion(login, 0, LoginSteps);
    login._showPopup.mock.calls[0][2]();
    login.subscriptions.get('char:delete-ack')({ status: 2 });
    login._step = LoginSteps.PopUpMessage;
    login._setStep.mockClear();
    LoginScene.prototype._onCharList.call(login, decodeCharacterList(roster(0, true)));
    expect(login._setStep).not.toHaveBeenCalled();
    login._showPopup.mock.calls.at(-1)[1]();
    expect(login._setStep).toHaveBeenCalledWith(LoginSteps.CharacterSelection);
  });
});

describe('character creation refusals', () => {
  it('keeps a recoverable creation error visible across a refreshed roster and returns to selection', () => {
    net.state = 'open';
    const scene = { _step: LoginSteps.CharacterCreationDone, _showPopup: vi.fn(), _setStep: vi.fn() };
    LoginScene.prototype._onRejected.call(scene, { reason: 2, source: 'connection-error' });
    expect(scene._showPopup.mock.calls[0][0]).toMatch(/creation limit/);
    scene._step = LoginSteps.PopUpMessage;
    LoginScene.prototype._onCharList.call(scene, decodeCharacterList(roster(0, true)));
    expect(scene._setStep).not.toHaveBeenCalled();
    scene._showPopup.mock.calls[0][1]();
    expect(scene._setStep).toHaveBeenCalledWith(LoginSteps.CharacterSelection);
  });
  it('distinguishes an account ban from a character error and does not return a closed session to selection', () => {
    const scene = { _step: LoginSteps.CharacterCreationDone, _showPopup: vi.fn(), _setStep: vi.fn() };
    LoginScene.prototype._onRejected.call(scene, { reason: 2 });
    expect(scene._showPopup.mock.calls[0][0]).toMatch(/blocked/);
    scene._showPopup.mock.calls[0][1]();
    expect(scene._setStep).toHaveBeenCalledWith(LoginSteps.Main);
    LoginScene.prototype._onRejected.call(scene, { reason: 5, source: 'connection-error' });
    expect(scene._showPopup.mock.calls.at(-1)[0]).toMatch(/already online/);
    scene._showPopup.mock.calls.at(-1)[1]();
    expect(scene._setStep).toHaveBeenLastCalledWith(LoginSteps.Main);
  });
});
