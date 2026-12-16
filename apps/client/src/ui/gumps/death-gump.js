// Optional browser view of the ordinary UO ghost state. Asking a healer
// sends normal 0xAD speech; walking to/double-clicking a shrine remains the
// standard protocol path on every shard. Never offer remote resurrection.

import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Button, ButtonAction } from '../controls/button.js';
import { buildUnicodeSpeech } from '../../net/outgoing.js';

export class DeathGump extends WindowGump {
  /**
   * @param {{ net?: any, recap?: object, onHealer?:()=>void, onMap?:()=>void }} opts
   */
  constructor(opts = {}) {
    super({ title: 'You have died', width: 360, height: 270, x: 200, y: 130 });
    this.addSpiritInset();
    this._net = opts.net;
    this._onHealer = opts.onHealer ?? (() => this._net?.send?.(buildUnicodeSpeech('resurrect')));
    this._onMap = opts.onMap ?? (() => {});
    const recap = opts.recap ?? {};

    this.addContent(new Label('A great darkness embraces you...', { fontSize: 15, hue: 0xffe0a0 }), 16, 33);
    const lastHit = String(recap.killer ?? '').slice(0, 30);
    if (lastHit && lastHit !== 'Unknown') this.addContent(new Label(`Last blow: ${lastHit}`, {
      fontSize: 12, hue: 0xffbba6,
    }), 16, 57);
    const sources = Array.isArray(recap.topSources) ? recap.topSources.slice(0, 3) : [];
    if (!sources.length) {
      const seal = new Graphics();
      seal.eventMode = 'none';
      seal.position.set(180, lastHit && lastHit !== 'Unknown' ? 104 : 94);
      seal.moveTo(-142, 0).lineTo(-30, 0).moveTo(30, 0).lineTo(142, 0)
        .stroke({ color: 0x92bbc2, alpha: 0.4, width: 1 });
      seal.circle(0, 0, 20).stroke({ color: 0x84b2ba, width: 1 });
      seal.poly([0, -26, 5, -5, 24, 0, 5, 5, 0, 26, -5, 5, -24, 0, -5, -5])
        .fill({ color: 0x214052 }).stroke({ color: 0xebcc87, width: 1.5 });
      seal.circle(0, 0, 3).fill(0xffedb5);
      this.node.addChild(seal);
    }
    sources.forEach((row, i) => {
      const name = String(row?.name ?? 'Unknown').slice(0, 28);
      const damage = Math.max(0, Math.floor(Number(row?.damage) || 0));
      this.addContent(new Label(`${name}: ${damage} damage`, {
        fontSize: 12, hue: 0xffd9bc,
      }), 18, 80 + i * 17);
    });
    this.addContent(new Label('Seek a healer or walk to a shrine.', {
      fontSize: 13, hue: 0xb8e6e2,
    }), 16, 140);

    const btn = (label, x, y, cb) => {
      const b = new Button({
        normalGumpId: 0x0481, pressedGumpId: 0x0482,
        width: 240, height: 22,
        label, action: ButtonAction.Activate,
      });
      b.setPosition(x, y);
      b.onClick = () => { try { cb(); } finally { this.close(); } };
      this.add(b);
    };

    btn('Ask a nearby healer', 60, 172, () => this._onHealer());
    btn('Open world map', 60, 201, () => this._onMap());
    btn('Remain a ghost', 60, 230, () => {});
  }

  get type() { return 'death'; }
}
