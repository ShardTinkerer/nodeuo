// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Container, Texture } from 'pixi.js';
import { assets } from '../src/assets/asset-manager.js';
import { world } from '../src/world/world.js';
import { LAYER_HELM } from '../src/shared/layers.js';
import { UIManager } from '../src/ui/ui-manager.js';
import { GuildGump } from '../src/ui/gumps/guild-gump.js';
import { TopBarGump } from '../src/ui/gumps/top-bar-gump.js';
import { PaperdollGump } from '../src/ui/gumps/paperdoll-gump.js';
import { clientGumpDefinitions, controlByLayoutId } from '../src/managers/client-gump-definitions.js';

let ui;
beforeEach(async () => {
  vi.stubGlobal('CanvasRenderingContext2D', class {});
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    measureText(text) {
      return { width: text.length * 7, actualBoundingBoxAscent: 10, actualBoundingBoxDescent: 3,
        actualBoundingBoxLeft: 0, actualBoundingBoxRight: text.length * 7 };
    },
  });
  vi.spyOn(assets, 'staticTexture').mockResolvedValue(Texture.WHITE);
  vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
  const defs = [
    { type:'paperdoll', definitionId:'client:paperdoll-gump', controlOverrides:[
      { controlId:'window-title', x:104 }, {controlId:'action-help', x:201},
      { controlId:'vitals-health-value', y:4 },
    ] },
    { type:'topbar', definitionId:'client:top-bar-gump', controlOverrides:[
      { controlId:'action-journal', x:155 },
    ] },
  ];
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok:true, json:async () => defs })));
  await clientGumpDefinitions.load();
  ui = new UIManager(new Container());
});

afterEach(() => {
  ui.destroy();
  if (world.player) world.mobiles.delete(world.player.serial);
  world.player = null;
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('stable Gump Studio selectors', () => {
  it('keeps player controls when a wearable changes the order of the children', () => {
    const player = world.player = Object.assign(world.ensureMobile(0x1234), { body:400, name:'Test' });
    const doll = ui.addGump(new PaperdollGump(player.serial, {classicView:false}));
    const title = controlByLayoutId(doll, 'window-title');
    const before = doll.children.indexOf(title);
    expect(title.x).toBe(104);
    player.equipment.set(LAYER_HELM,{ serial:0x40000001, itemId:0x140a, paperdollGumpId:50477, layer:LAYER_HELM });
    doll._refresh();
    expect(doll.children.indexOf(title)).toBeGreaterThan(before);
    expect(controlByLayoutId(doll,'window-title')).toBe(title);
    expect(title.x).toBe(104);
    expect(controlByLayoutId(doll,'action-help').x).toBe(201);
    expect(controlByLayoutId(doll,'vitals-health-value').y).toBe(4);
    const ids = clientGumpDefinitions.snapshot(doll).controls.map(c => c.controlId);
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    player.equipment.clear();
    doll._refresh();
    expect(doll.children.indexOf(title)).toBe(before);
    expect(title.x).toBe(104);
  });

  it('keeps toolbar overrides when restoring the expanded layout', () => {
    const bar = ui.addGump(new TopBarGump());
    const journal = controlByLayoutId(bar, 'action-journal');
    expect(journal.x).toBe(155);
    controlByLayoutId(bar, 'collapse-toggle').onClick();
    expect(journal.visible).toBe(false);
    controlByLayoutId(bar, 'collapse-toggle').onClick();
    expect(journal.x).toBe(155);
    expect(controlByLayoutId(bar, 'label-journal').parent).toBe(journal);
  });

  it('changes guild tabs through UIManager and preserves position and button actions', () => {
    const net = { sendCommand:vi.fn() };
    const guild = ui.addGump(new GuildGump({net}));
    guild._toggleKey = 'guild';
    guild.setPosition(20,40);
    controlByLayoutId(guild, 'tab-charter').onClick();
    expect(ui.gumps).toHaveLength(1);
    const next = ui.gumps[0];
    expect(next).toMatchObject({ _toggleKey:'guild', _mode:'charter', x:20, y:40 });
    controlByLayoutId(next, 'action-set-charter').onClick();
    expect(net.sendCommand).toHaveBeenCalledWith('guild-charter');
  });
});
