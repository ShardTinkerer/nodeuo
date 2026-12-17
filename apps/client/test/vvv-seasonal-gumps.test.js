// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { buildUnicodeSpeech } from '../src/net/outgoing.js';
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
