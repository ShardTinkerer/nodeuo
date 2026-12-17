// @vitest-environment happy-dom
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { net } from '../src/net/net-client.js';
import { bus } from '../src/core/event-bus.js';
import { buildUnicodeSpeech } from '../src/net/outgoing.js';
import { MasteryLearningGump } from '../src/ui/gumps/learning-gumps.js';
import { PetStableGump } from '../src/ui/gumps/pet-stable-gump.js';
import { ResurrectGump } from '../src/ui/gumps/resurrect-gump.js';

const system = text => bus.emit('message:journal:system', { text });
const button = (parent, title) => parent.children.find(child => child._captionText === title);
beforeEach(() => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
});
afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); });

it('lists a school, ignores stale replies and replaces Learn with Cast after server confirmation', () => {
  const send = vi.spyOn(net, 'send').mockReturnValue(true);
  const panel = new MasteryLearningGump();
  try {
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[mastery list bard'));
    system('Mastery (bard) #721 Inspire | 40 mana | Quest | Find the Bard Master');
    expect(button(panel._rows.get('721'), 'Quest').enabled).toBe(false);
    panel._tabs.get('caster').onClick();
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[mastery list caster'));
    system('Mastery (bard) #721 Inspire | 40 mana | Known | 90 Musicianship');
    expect(panel._rows.size).toBe(0);
    system('Mastery (caster) #702 Mana Shield | 20 mana | Learn | 90 Magery');
    button(panel._rows.get('702'), 'Learn').onClick();
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[mastery learn 702'));
    system('Mastery (caster) #702 Mana Shield | 20 mana | Known | 90 Magery');
    expect(panel._scroll.children).toHaveLength(1);
    button(panel._rows.get('702'), 'Cast').onClick();
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[mastery use 702'));
  } finally { panel.dispose(); }
});

it('keeps companion treatment separate from the ghost’s two player choices', () => {
  const send = vi.spyOn(net, 'send').mockReturnValue(true);
  const panel = new PetStableGump();
  const offer = new ResurrectGump({ net, caster: 'Healer' });
  try {
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[stable slots'));
    system('STABLE 0 empty');
    expect(panel._rows).toHaveLength(1);
    button(panel, 'Revive pet').onClick();
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[petres'));
    button(panel, 'Healer · 100 gp').onClick();
    expect(send).toHaveBeenLastCalledWith(buildUnicodeSpeech('[petres healer'));
    expect(offer.children.filter(c => c._captionText).map(c => c._captionText))
      .toEqual(['Accept resurrection', 'Decline — remain a ghost']);
  } finally { panel.dispose(); offer.dispose(); }
});
