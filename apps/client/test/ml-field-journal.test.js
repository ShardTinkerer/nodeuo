// @vitest-environment happy-dom
import { expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { bus } from '../src/core/event-bus.js';
import { MLQuestsGump } from '../src/ui/gumps/mlquests-gump.js';

it('claims only a server-confirmed ML row, refreshes the list and tears down its listener', () => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  const issue = vi.spyOn(net, 'sendCommand').mockReturnValue(true);
  const system = text => bus.emit('message:journal:system', { text: 'MLQ ' + text });
  const button = (parent, name) => parent.children.find(c => c._captionText === name);
  const journal = new MLQuestsGump();
  try {
    expect(issue).toHaveBeenLastCalledWith('[quest list-gump');
    button(journal, 'Field guide').onClick();
    expect(issue).toHaveBeenLastCalledWith('[mlquest guide');
    system('active the-ritual 0 The Ritual');
    system('obj the-ritual 0 4/4 altar-shard');
    bus.emit('message:journal', { text: 'MLQ claim the-ritual' });
    system('end');
    expect(button(journal._rows[0], 'Claim')).toBeUndefined();
    system('claim the-ritual');
    system('end');
    expect(journal._scroll.children).toHaveLength(1);
    button(journal._rows[0], 'Claim').onClick();
    expect(issue.mock.calls.slice(-2)).toEqual([['[mlquest turn the-ritual'], ['[quest list-gump']]);
    expect(journal._scroll.children).toHaveLength(0);
  } finally { journal.dispose(); vi.restoreAllMocks(); vi.unstubAllGlobals(); }
  system('active the-ritual 0 The Ritual');
  expect(journal._byChain.size).toBe(0);
});
