// Read-only standard UO 0x8B DisplaySignGump. ServUO uses its regular
// gump-art id and two short ASCII strings; no NodeUO capability is needed.
import { WindowGump } from './window-gump.js';
import { GumpPic } from '../controls/gump-pic.js';
import { Label } from '../controls/label.js';

function captionLines(value) {
  const words = String(value ?? '').trim().split(/\s+/).filter(Boolean);
  const lines = [''];
  for (const word of words) {
    const index = lines.length - 1;
    const next = lines[index] ? `${lines[index]} ${word}` : word;
    if (next.length <= 36) lines[index] = next;
    else if (lines.length < 2) lines.push(word.slice(0, 36));
    else { lines[1] = `${lines[1].slice(0, 33)}...`; break; }
  }
  return lines;
}

export class SignGump extends WindowGump {
  constructor({ serial = 0, gumpId = 0, name = '', caption = '' } = {}) {
    super({ title: name || 'Sign', width: 350, height: 132, x: 200, y: 130 });
    this.serial = serial >>> 0;
    if (gumpId > 0) this.addContent(new GumpPic(gumpId, {
      width: 64, height: 64, showFallback: false,
    }), 16, 38);
    const textX = gumpId > 0 ? 88 : 16;
    this.addContent(new Label((name || 'Sign').slice(0, 30), {
      fontSize: 13, hue: 0xffe4a6,
    }), textX, 43);
    captionLines(caption).forEach((line, i) => this.addContent(new Label(line, {
      fontSize: 11, hue: 0xffffff,
    }), textX, 70 + i * 17));
  }

  get type() { return 'sign'; }
}
