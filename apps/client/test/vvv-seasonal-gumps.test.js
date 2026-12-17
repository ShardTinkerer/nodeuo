// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { buildUnicodeSpeech } from '../src/net/outgoing.js';
import { installEventPanels } from '../src/scenes/event-panels.js';
import { VvVBattleGump } from '../src/ui/gumps/vvv-battle-gump.js';
import { VvVBattleStandardGump, VvVMissionBoardGump, VvVRewardStoreGump } from '../src/ui/gumps/vvv-extra-gumps.js';
import { TrickOrTreatGump } from '../src/ui/gumps/trick-or-treat-gump.js';

const button = (g, text) => g.children.find(c => c._captionText === text);
const windows = [];
let send;
function open(Panel, data) {
  const panel = new Panel({ net, ...data });
  windows.push(panel);
  return panel;
}
beforeEach(() => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  send = vi.spyOn(net, 'send').mockReturnValue(true);
});
afterEach(() => {
  for (const w of windows.splice(0)) w.dispose();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function bindPanels() {
  const handlers = new Map();
  const scene = {
    _net: net,
    _sub: (topic, fn) => handlers.set(topic, fn),
    _ui: {
      findGump: predicate => windows.find(predicate),
      addGump: vi.fn(g => windows.push(g)),
      removeGump(g) {
        windows.splice(windows.indexOf(g), 1);
        g.dispose();
      },
    },
  };
  installEventPanels(scene);
  return { scene, vvv: handlers.get('ui:vvv:open'), treats: handlers.get('ui:trick-or-treat:open') };
}

it('refreshes legacy and extended VvV replies in place and preserves pipes in JSON fields', async () => {
  const { vvv } = bindPanels();
  await vvv({ payload: 'battle|vice|100|britain' });
  expect(windows[0]).toBeInstanceOf(VvVBattleGump);
  windows[0].setPosition(85, 42);
  await vvv({ payload: 'battle|vice|100|britain|{"status":{"city":"A|B","pending":20,"rewardAvailable":true}}' });
  expect(windows).toHaveLength(1);
  expect(windows[0]).toMatchObject({ x: 85, y: 42 });
  button(windows[0], 'Claim 20 points').onClick();
  expect(send).toHaveBeenCalledWith(buildUnicodeSpeech('[vvv claim'));
});

it('mounts only the latest reply per event, ignoring late imports after disconnect', async () => {
  const { scene, vvv, treats } = bindPanels();
  const ui = scene._ui;
  await Promise.all([
    vvv({ payload: 'battle|vice|10|britain' }),
    treats({ payload: '{"active":false}' }),
    vvv({ payload: 'rewards|vice|10|britain' }),
  ]);
  expect(ui.addGump).toHaveBeenCalledTimes(2);
  expect(windows).toEqual(expect.arrayContaining([
    expect.any(VvVRewardStoreGump), expect.any(TrickOrTreatGump),
  ]));
  const late = treats();
  scene._ui = null;
  await late;
  expect(ui.addGump).toHaveBeenCalledTimes(2);
});

it('sends only available VvV actions, using the mission ID rather than the display name', () => {
  const dashboard = open(VvVBattleGump, { side: 'vice', status: { rewardAvailable: true, pending: 100 } });
  expect(button(dashboard, 'Join Virtue')).toBeUndefined();
  button(dashboard, 'Claim 100 points').onClick();
  const standard = open(VvVBattleStandardGump, { side: 'vice', sigil: { city: 'britain', contestedBy: 'virtue' } });
  button(standard, 'Begin capture').onClick();
  button(standard, 'Contest').onClick();
  const board = open(VvVMissionBoardGump, { missions: [
    { id: 'slay-3-enemy-guards', active: true, title: 'Break the enemy line' },
    { id: 'defend-the-banner', active: false, title: 'Defend' },
  ] });
  button(board, 'Accept').onClick();
  button(board, 'Accept').onClick();
  expect(send.mock.calls).toEqual([
    [buildUnicodeSpeech('[vvv claim')],
    [buildUnicodeSpeech('[vvv contest')],
    [buildUnicodeSpeech('[vvv mission accept slay-3-enemy-guards')],
  ]);
});

it('uses the server price and season state and prevents repeat submissions before refresh', () => {
  const rewards = [{ tag: 'vvv-banner-vice', name: 'Standard', cost: 180 }];
  const store = open(VvVRewardStoreGump, { side: 'vice', points: 180, rewards });
  button(store, 'Buy').onClick();
  button(store, 'Buy').onClick();
  const costumes = [{ key: 'witch-hat', label: 'Autumn witch', cost: 25 }];
  const closed = open(TrickOrTreatGump, { candyCount: 50, active: false, costumes });
  button(closed, 'Locked').onClick();
  const bazaar = open(TrickOrTreatGump, { candyCount: 25, active: true, costumes });
  button(bazaar, 'Exchange').onClick();
  expect(send.mock.calls).toEqual([
    [buildUnicodeSpeech('[vvv buy vvv-banner-vice')],
    [buildUnicodeSpeech('[trickortreat witch-hat')],
  ]);
});
