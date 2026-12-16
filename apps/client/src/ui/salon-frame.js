// The standard UO layout pairs a button with a neighboring hued gump.
// Only expand those targets in the stock, negotiated NodeUO salon.
import { Graphics } from 'pixi.js';
import { Button } from './controls/button.js';
import { CroppedText } from './controls/cropped-text.js';
import { GumpPic } from './controls/gump-pic.js';
import { assets } from '../assets/asset-manager.js';
import { swatch } from '../renderer/diorama-dye.js';
import { tooltips } from '../managers/tooltip-manager.js';

export function isSalon(children, info) {
  return (
    info.textLines?.[0]?.startsWith('Salon   /   ') &&
    children.some((c) => c instanceof Button && c.buttonId === 500 && c.x === 23 && c.y === 105) &&
    children.some((c) => c instanceof Button && c.buttonId === 100 && c.x === 89 && c.y === 70)
  );
}

export function decorateSalon(children, base, brass, accent, panel) {
  const at = new Map(children.map((c) => [c.x + ':' + c.y, c]));
  const chip = (piece, x, y, width, height, selected) => {
    const color = piece.hue ? swatch(assets, piece.hue) : 0x1d2325;
    if (color == null) return false;
    piece.node.visible = false;
    piece.acceptMouseInput = false;
    base
      .roundRect(x, y, width, height, 4)
      .fill(color)
      .stroke({ color: selected ? accent : brass, width: selected ? 2 : 1, alpha: selected ? 1 : 0.53 });
    base.roundRect(x + 2, y + 2, width - 4, height * 0.38, 2).fill({ color: 0xffffff, alpha: 0.09 });
    if (!piece.hue)
      base
        .moveTo(x + 5, y + height - 4)
        .lineTo(x + width - 5, y + 4)
        .stroke({ color: brass, width: 1.5 });
    if (selected) {
      const px = x + width / 2,
        py = y + height / 2;
      for (const [tint, size] of [
        [0x030907, 4],
        [0xfeecd0, 2],
      ])
        base
          .poly([px - 5, py, px - 2, py + 3, px + 5, py - 4], false)
          .stroke({ color: tint, width: size, join: 'round' });
    }
    return true;
  };
  const current = at.get('509:106');
  if (current instanceof GumpPic) chip(current, 488, 106, 41, 18, false);
  const skinLabel = at.get('23:49');
  if (skinLabel instanceof CroppedText) skinLabel.setPosition(23, 55);
  for (const c of children) {
    if (!(c instanceof Button) || !c.buttonId) continue;
    const picked = c.normalGumpId === 4008;
    const skin = c.buttonId >= 100 && c.buttonId < 114;
    const dye = c.buttonId >= 300 && c.buttonId < 500;
    let width;
    let hint = '';
    if (skin || dye) {
      const piece = at.get(skin ? c.x + 5 + ':48' : c.x + 30 + ':' + (c.y + 1));
      width = skin ? 26 : 49;
      if (!(piece instanceof GumpPic) || !chip(piece, c.x, skin ? 55 : c.y, width, 21, picked)) continue;
      if (skin) c.setPosition(c.x, 55);
      hint = piece.hue ? 'Hue ' + piece.hue : 'Undyed';
    } else {
      const tab = c.buttonId === 500 || c.buttonId === 501;
      const label = at.get(c.x + (tab || c.y === 403 ? 35 : 33) + ':' + c.y);
      if (!(label instanceof CroppedText)) continue;
      width = tab || c.y === 403 ? 139 : 98;
      base
        .roundRect(c.x, c.y, width, 22, 4)
        .fill({ color: picked ? accent : panel, alpha: picked ? 0.22 : 0.8 })
        .stroke({ color: picked ? accent : brass, width: 1, alpha: picked ? 0.94 : 0.38 });
      label._label.setHue(picked ? 0x9dffe5 : tab ? 0xffe6af : 0xe9edec);
      label.setPosition(c.x + Math.max(2, Math.floor((width - label._label.width) / 2)), c.y + 1);
      label.acceptMouseInput = false;
    }
    c._wrap.visible = false;
    c.hitTest = (x, y) => x >= 0 && x < width && y >= 0 && y < 22;
    const hover = c.node.addChild(
      new Graphics()
        .roundRect(0, 0, width, 22, 4)
        .fill({ color: accent, alpha: 0.12 })
        .stroke({ color: accent, width: 1.5 }),
    );
    hover.visible = false;
    hover.eventMode = 'none';
    c.onMouseEnter = (event) => {
      hover.visible = true;
      if (hint && event) tooltips.showText(event.clientX, event.clientY, hint);
    };
    c.onMouseLeave = () => {
      hover.visible = false;
      if (hint) tooltips.scheduleHide(80);
    };
  }
}
