// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { net } from '../src/net/net-client.js';
import { buildUnicodeSpeech } from '../src/net/outgoing.js';
import { BodRewardsGump } from '../src/ui/gumps/bod-rewards-gump.js';

it('parses the order key and sends a standard Unicode claim then refreshes the list', () => {
  const panel = Object.create(BodRewardsGump.prototype);
  panel._appendRow = vi.fn();
  panel._consume('REWARD 4000001a ×50 :: iron ingots');
  const [entry] = panel._appendRow.mock.lastCall;
  expect(entry).toMatchObject({ name: 'iron ingots', key: '4000001a', amount: 50 });
  const dispose = vi.fn();
  panel._rows = [{ dispose }];
  panel._scroll = { setContentHeight: vi.fn() };
  const send = vi.spyOn(net, 'send').mockReturnValue(true);
  try {
    panel._issue(`[bod claim ${entry.key}`);
    expect(send.mock.calls).toEqual([
      [buildUnicodeSpeech('[bod claim 4000001a')],
      [buildUnicodeSpeech('[bod rewards')],
    ]);
    expect(dispose).toHaveBeenCalledOnce();
    expect(panel._rows).toHaveLength(0);
  } finally {
    send.mockRestore();
  }
});
