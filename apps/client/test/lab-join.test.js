import { afterEach, describe, expect, it, vi } from 'vitest';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { buildAccountLogin, buildGameLogin } from '../src/net/outgoing.js';
import { captureLabJoin } from '../src/scenes/lab-join.js';
import { LoginScene, LoginSteps } from '../src/scenes/login-scene.js';
import { world } from '../src/world/world.js';

const account = 'staff_0123456789abcdef0123';
const password = 'abcDEF-_0123456789abcDEF';
const fragment = `#gmJoin=${account}.${password}`;
const page = 'http://localhost:5173/?gmLand=16000&gmAdmin=16001';
const socket = 'ws://127.0.0.1:16000/game';

it('keeps GM Land map loading away from the main admin listener', async () => {
  const request = vi.fn(async () => ({ ok: false }));
  vi.stubGlobal('fetch', request);
  try {
    vi.stubGlobal('location', new URL(page + '&tester=1'));
    await assets.fetchLandOverlay(1);
    expect(request).not.toHaveBeenCalled();
    vi.stubGlobal('location', new URL('http://localhost:5173/'));
    await assets.fetchLandOverlay(1);
    expect(request).toHaveBeenCalledWith('http://localhost:2596/api/map/overlay?facet=1', { credentials: 'include' });
  } finally {
    vi.unstubAllGlobals();
  }
});

function openPage(href = page + fragment) {
  const location = new URL(href);
  const history = { state: { test: 1 }, replaceState: vi.fn((_, __, next) => { location.href = next; }) };
  return { location, history, join: captureLabJoin(location, history) };
}

function loginScene(url = socket) {
  const scene = new LoginScene({ setStatus: vi.fn() });
  scene._renderLoading = vi.fn();
  scene._renderMain = vi.fn();
  scene._setMainMsg = vi.fn();
  scene._renderCharacterSelection = vi.fn();
  scene._scheduleReconnect = vi.fn();
  scene._doPlay = vi.fn();
  vi.spyOn(net, 'connect').mockResolvedValue();
  vi.spyOn(net, 'send').mockReturnValue(true);
  vi.spyOn(net, 'close').mockImplementation(() => {});
  net.ws = { url };
  assets.graphicsVersion = 'classic';
  return scene;
}

const initialGraphics = assets.graphicsVersion;
const initialProbe = assets._loginGraphicsProbe;
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  net.ws = null;
  assets.graphicsVersion = initialGraphics;
  assets._loginGraphicsProbe = initialProbe;
});

describe('isolated GM Land sign-in', () => {
  it.each(['localhost', '127.0.0.1'])('strips the fragment on %s and permits one use', host => {
    const url = page.replace('localhost', host);
    const { join, history, location } = openPage(url + fragment);
    expect(location.href).toBe(url);
    expect(history.replaceState).toHaveBeenCalledExactlyOnceWith(history.state, '', url);
    expect(join.consume(socket)).toEqual({ account, password });
    expect(join.consume(socket)).toBeNull();
  });

  it.each([
    page.replace('localhost', 'example.com'), page.replace('5173', '5174'),
    page.replace('16000', '65536'), page.replace('16000', '1e4'), page.replace('16000', '16001'),
    page + '&gmLand=17000', page + '&gmAdmin=17000', page.split('&')[0], page.split('?')[0],
  ])('cleans up an invalid destination %s without connecting', url => {
    const { location, join } = openPage(url + fragment);
    expect(join).toBeNull();
    expect(location.hash).toBe('');
  });

  it('rejects malformed credentials, leaving ordinary visits untouched', () => {
    for (const hash of [fragment + 'z', fragment.replace('staff_', 'admin_'), fragment.slice(0, -1)]) {
      const { location, join } = openPage(page + hash);
      expect(join).toBeNull();
      expect(location.hash).toBe('');
    }
    for (const hash of ['', '#other']) {
      const { history, join } = openPage(page + hash);
      expect(join).toBeNull();
      expect(history.replaceState).not.toHaveBeenCalled();
    }
  });

  it('discards the code if the page changed or the initial load took too long', () => {
    vi.useFakeTimers();
    const changed = openPage();
    changed.location.searchParams.set('gmLand', '17000');
    expect(changed.join.consume(socket)).toBeNull();
    const { join } = openPage();
    vi.advanceTimersByTime(90_000);
    expect(join.consume(socket)).toBeNull();
  });

  it('sends the code only in 0x80, including when Originals become unavailable', async () => {
    const scene = loginScene();
    vi.stubGlobal('localStorage', { getItem: vi.fn(), setItem: vi.fn() });
    assets.graphicsVersion = 'originals';
    assets._loginGraphicsProbe = Promise.resolve(null);
    const { join } = openPage();
    await scene._joinLab(join);
    expect(net.connect).toHaveBeenCalledExactlyOnceWith(socket);
    expect(scene._step).toBe(LoginSteps.VerifyingAccount);
    expect(scene._renderMain).not.toHaveBeenCalled();
    expect(scene._password).toBe('');
    expect(net.send.mock.calls[0][0][0]).toBe(0xef);
    expect(net.send.mock.calls[1][0]).toEqual(buildAccountLogin(account, password));
    expect(join.consume(socket)).toBeNull();
    scene._onRelay({ authKey: 123 });
    expect(net.send).toHaveBeenLastCalledWith(buildGameLogin(123, account, ''));
    expect(localStorage.getItem).not.toHaveBeenCalled();
    expect(localStorage.setItem.mock.calls).toEqual([['uo.graphicsVersion', 'classic']]);
  });

  it.each(['ws://127.0.0.1:2593/game', 'ws://example.com:16000/game', socket + '?target=other'])(
    'sends no packet on a different WebSocket %s', async url => {
      const scene = loginScene(url);
      const { join } = openPage();
      await scene._joinLab(join);
      expect(net.send).not.toHaveBeenCalled();
      expect(scene._step).toBe(LoginSteps.Main);
      expect(scene._setMainMsg).toHaveBeenCalledWith(expect.stringContaining('tester'));
      expect(join.consume(socket)).toBeNull();
    });

  it.each([['', 'Elara Vale'], [account, 'Elara Vale'], ['Lady Elara', 'Lady Elara']])(
    'uses the character identity for GM Land entry (case %#)', async (initialName, expectedName) => {
      const scene = loginScene();
      await scene._joinLab(openPage().join);
      scene._enteringAs = 'Elara Vale';
      scene._prepareWorld = async () => ({ GameScene: class {
        constructor(gc, identity) { this.identity = identity; }
      } });
      scene._warmInitialTerrain = async () => {};
      scene.gc.setScene = vi.fn();
      vi.stubGlobal('requestAnimationFrame', callback => callback());
      const previous = world.player;
      try {
        world.player = { name: initialName };
        await scene._onLoginConfirm();
        expect(world.player.name).toBe(expectedName);
        expect(scene.gc.setScene.mock.calls[0][0].identity).toEqual({
          server: '127.0.0.1/16000/0', character: 'Elara Vale',
        });
      } finally {
        world.player = previous;
      }
    });

  it.each(['rejected', 'disconnected', 'offline'])('offers manual login when %s without replaying', async reason => {
    const scene = loginScene();
    if (reason === 'offline') net.connect.mockRejectedValue(new Error('offline'));
    const { join } = openPage();
    await scene._joinLab(join);
    if (reason === 'rejected') scene._onRejected({ reason: 3 });
    scene._onSocketClosed();
    expect(scene._step).toBe(LoginSteps.Main);
    expect(scene._account).toBe('');
    expect(scene._scheduleReconnect).not.toHaveBeenCalled();
    expect(join.consume(socket)).toBeNull();
    expect(net.connect).toHaveBeenCalledOnce();
  });

  it.each([0, 1, 2])('automatically enters only a single existing staff character (%i present)', count => {
    const scene = loginScene();
    scene._labSession = true;
    scene._step = LoginSteps.LoginInToServer;
    const characters = [null, { name: 'One' }, { name: 'Two' }].slice(0, count + 1);
    scene._onCharList({ characters, slotCount: 5 });
    expect(scene._doPlay).toHaveBeenCalledTimes(count === 1 ? 1 : 0);
    if (count === 1) expect(scene._chosenSlot).toBe(1);
  });
});
