// TrickOrTreatGump — Halloween costume reward menu. ServUO `Misc/
// TrickOrTreat.cs` + reward catalogue. Phase F.3.11.
//
// Players who collected candies during the event window may turn them
// in for one of several costume rewards. The gump lists costumes with
// candy cost; the server-side `[trickortreat` command validates and
// dispenses.

import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';

const COSTUMES = [
  { key: 'witch-hat',       label: 'Witch Hat',       cost: 50 },
  { key: 'pumpkin-head',    label: 'Pumpkin Head',    cost: 75 },
  { key: 'skull-mask',      label: 'Skull Mask',      cost: 100 },
  { key: 'ghost-shroud',    label: 'Ghost Shroud',    cost: 150 },
  { key: 'vampiric-cloak',  label: 'Vampiric Cloak',  cost: 200 },
  { key: 'mummy-wraps',     label: 'Mummy Wraps',     cost: 250 },
];

export class TrickOrTreatGump extends WindowGump {
  constructor({ net, candyCount = 0, active = true, costumes = COSTUMES } = {}) {
    super({ title: 'Trick-or-Treat Bazaar', width: 364, height: 282, x: 220, y: 120 });
    this.addSpiritInset();
    this.addContent(new Label(`Candy bag     ${candyCount}${active ? '' : '    ·    Bazaar closed'}`,
      { fontSize: 13, hue: 0xffdfa1 }), 18, 34);
    let y = 64;
    for (const c of costumes.slice(0, 6)) {
      const can = active && candyCount >= c.cost && /^[a-z-]+$/.test(c.key);
      this.addContent(new Label(c.label, { fontSize: 12, hue: 0xebe4d5 }), 18, y + 4);
      this.addContent(new Label(c.cost + ' candies', { fontSize: 12, hue: can ? 0x90d6bb : 0xe9a9a0 }), 150, y + 4);
      const b = new Button({ width: 90, height: 24,
        label: can ? 'Exchange' : 'Locked', action: ButtonAction.Activate });
      b.enabled = can;
      b.onClick = () => {
        if (b.enabled && net?.sendCommand(`trickortreat ${c.key}`) !== false) {
          b.enabled = false;
          this.close();
        }
      };
      this.addContent(b, 255, y);
      y += 34;
    }
  }

  get type() { return 'trick-or-treat'; }
}
