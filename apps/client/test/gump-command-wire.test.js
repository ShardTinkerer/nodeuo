// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { net } from '../src/net/net-client.js';

it('loads panels silently and sends one framed Unicode speech command per action', async () => {
  const send = vi.spyOn(net, 'send').mockReturnValue(true);
  try {
    const { AdminGump } = await import('../src/ui/gumps/admin-gump.js');
    const { ImbuingGump } = await import('../src/ui/gumps/imbuing-gump.js');
    const { QuestLogGump } = await import('../src/ui/gumps/learning-gumps.js');
    const { MLQuestsGump } = await import('../src/ui/gumps/mlquests-gump.js');
    const { PetStableGump } = await import('../src/ui/gumps/pet-stable-gump.js');
    const { NewsBoardGump } = await import('../src/ui/gumps/news-board-gump.js');
    const { AchievementProgressGump } = await import('../src/ui/gumps/achievement-progress-gump.js');
    const { PlayerVendorGump } = await import('../src/ui/gumps/player-vendor-gump.js');
    const { RunebookGump } = await import('../src/ui/gumps/runebook-gump.js');
    const { HuntmasterGump } = await import('../src/ui/gumps/system-status-gumps.js');
    const { VendorRentalGump, VendorInventoryGump } = await import('../src/ui/gumps/vendor-rental-gump.js');
    expect(send).not.toHaveBeenCalled();

    function check(expected) {
      expect(send).toHaveBeenCalledOnce();
      const [bytes] = send.mock.lastCall;
      expect(bytes[0]).toBe(0xad);
      expect(bytes[1] * 256 + bytes[2]).toBe(bytes.length);
      expect(Array.from(bytes.slice(-2))).toEqual([0, 0]);
      expect(new TextDecoder('utf-16be').decode(bytes.slice(12, -2))).toBe(expected);
      send.mockClear();
    }
    const actions = [
      [ImbuingGump, '[imbueattrs gump'],
      [QuestLogGump, '[quest list'],
      [MLQuestsGump, '[quest list-gump'],
      [PetStableGump, '[stable list'],
      [NewsBoardGump, '[events recent'],
      [HuntmasterGump, '[hunt top'],
      [VendorRentalGump, '[pv place Łucja'],
      [VendorInventoryGump, '[pv reclaim'],
    ];
    for (const [Panel, line] of actions) {
      Panel.prototype._issue.call({}, line);
      check(line);
    }
    AchievementProgressGump.prototype._refresh.call({ _rows: [], _scroll: {} });
    check('[achievements progress');
    AdminGump.prototype._issue.call({ _tab: 'accounts' }, 'list');
    check('[admin accounts list');
    PlayerVendorGump.prototype._buy.call({ _vendor: { serial: 17 } }, { serial: 0x4000002a });
    check('[pv-buy 0x11 0x4000002a');
    const longName = 'Łąka '.repeat(30).trim();
    RunebookGump.prototype._cmd.call({}, 'rename ' + longName);
    check('[runebook rename ' + longName);
  } finally {
    send.mockRestore();
  }
}, 15000);
