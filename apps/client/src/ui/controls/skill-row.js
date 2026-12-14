import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { Label } from './label.js';
import { skillPoints } from '../gumps/skill-list.js';
import { beginSkillShortcutDrag } from '../gumps/spell-shortcut-drag.js';

const PIN_W = 25;
const LOCK_W = 30;
const LOCK_COLORS = [0x9ad5b2, 0xeea18a, 0xe7bd7c];

function star(g, x, y, pinned) {
  const vertices = [];
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5;
    const r = i % 2 ? 3.1 : 6.7;
    vertices.push(x + Math.sin(a) * r, y - Math.cos(a) * r);
  }
  g.poly(vertices).fill(pinned ? 0xf2bc59 : 0x262b2c)
    .stroke({ color: pinned ? 0xffe6aa : 0x938569, width: 1 });
}

function lock(g, x, y, state) {
  const color = LOCK_COLORS[state] ?? LOCK_COLORS[2];
  g.roundRect(x - 10, y - 9, 20, 18, 3).fill(0x161b1c)
    .stroke({ color, width: 1, alpha: .36 });
  if (state === 2) {
    g.moveTo(x - 3.2, y - 1).arc(x, y - 1, 3.2, Math.PI, 2 * Math.PI).stroke({ width: 1.6, color });
    g.roundRect(x - 4.5, y - 1, 9, 6, 1).fill(color);
    g.circle(x, y + 1.4, 1).fill(0x37291b);
  } else {
    const d = state === 0 ? 1 : -1;
    g.moveTo(x, y + 5*d).lineTo(x, y - 5*d)
      .moveTo(x - 4, y - d).lineTo(x, y - 5*d).lineTo(x + 4, y - d)
      .stroke({ color, width: 1.6 });
  }
}

export function fitSkillText(label, text, x, y, width, alignRight = false) {
  label.setText(text);
  const scale = Math.min(1, width / Math.max(label.width, 1), 19 / Math.max(label.height, 1));
  label.node.scale.set(scale);
  label.setPosition(Math.round(alignRight ? x - label.width * scale : x), Math.round(y - label.height * scale / 2));
}

// UIManager owns click/drag dispatch, including the drop on a shortcut bar.
// Reuse each row and its handlers through scrolling and live list changes.
export class SkillRow extends Control {
  constructor(panel, width) {
    super();
    this.panel = panel;
    this.width = width;
    this.contextMenuOnRightClick = true;
    this.keyboardFocusable = true;
    this.face = new Graphics();
    this.node.addChild(this.face);
    this.name = new Label('', { fontSize: 13, fontWeight: 500 });
    this.value = new Label('', { fontSize: 13, fontWeight: 600, hue: 0xf5dfb1 });
    this.cap = new Label('', { fontSize: 12, hue: 0xbeb39d });
    this.add(this.name);
    this.add(this.value);
    this.add(this.cap);
  }

  bind(skill, index, height) {
    this.skill = skill;
    this.index = index;
    this.height = height;
    this.setPosition(0, index * height);
    this.visible = true;
    this._applyPageVisibility();
    this.paint();
  }

  paint() {
    const s = this.skill;
    const selected = this.panel.list.selectedId === s.id;
    const pinned = this.panel.list.pins.has(s.id);
    const hover = this.hovered;
    const { width: w, height: h } = this;
    const y = Math.floor(h / 2);
    const key = [s.id, s.value, s.base, s.cap, s.lock, h, this.index % 2, selected, pinned, hover].join('|');
    if (key === this._key) return;
    this._key = key;
    const g = this.face.clear();
    const color = selected ? 0x233d40 : this.index % 2 ? 0x222729 : 0x1b2022;
    g.rect(0, 0, w, h).fill(hover ? 0x37423e : color);
    if (selected) g.rect(0, 0, 2, h).fill(0xe4b775);
    star(g, 13, y, pinned);
    if (s.usable) {
      g.poly([32,y-6,37,y,32,y+6,27,y]).fill(0x3da59e).stroke({ color: 0xadebdf, width: .9 });
      g.poly([32,y-5,32,y,28,y]).fill(0xd0ffff);
    }
    const barX = w - 209;
    const barW = 72;
    const narrow = w < 365;
    if (!narrow) {
      g.roundRect(barX, y - 3, barW, 6, 2).fill(0x0d1112).stroke({ color: 0x494237, width: 1 });
      const length = Math.min(barW - 2, Math.max(0, Math.round((barW - 2) * s.value / Math.max(1, s.cap))));
      if (length) {
        const capped = s.base >= s.cap && s.cap > 0;
        g.rect(barX + 1, y - 2, length, 4).fill(capped ? 0xe3aa55 : 0x488b86);
        g.rect(barX + 1, y - 2, length, 1).fill(capped ? 0xffe3a8 : 0x9edbc8);
      }
    }
    this.name.setHue(s.usable ? 0xade2da : 0xe6dcc8);
    fitSkillText(this.name, s.name, 43, y, (narrow ? w - 126 : barX) - 48);
    fitSkillText(this.value, skillPoints(s.value), w - 84, y, 44, true);
    fitSkillText(this.cap, skillPoints(s.cap), w - 36, y, 42, true);
    lock(g, w - 15, y, s.lock);
  }

  onMouseEnter() { this.hovered = true; this.paint(); }
  onMouseLeave() { this.hovered = false; this.paint(); }
  onMouseDown() { this._pressedId = this.skill.id; }
  onClick(button, x, _y, event) {
    const keyboard = event?.key != null;
    if (!keyboard && this._pressedId !== this.skill.id) return;
    const id = this.skill.id;
    if (button === 2 || (!keyboard && x >= this.width - LOCK_W)) this.panel.cycleLock(id);
    else if (button === 0 && !keyboard && x < PIN_W) this.panel.togglePin(id);
    else if (button === 0) this.panel.select(id, true);
  }
  onKeyDown(event) { this.panel.onKeyDown(event); }
  onDragStart(button, x) {
    if (button || x < PIN_W || x >= this.width - LOCK_W || this.skill.id !== this._pressedId || !this.skill.usable) return;
    beginSkillShortcutDrag({ id: this.skill.id + 1, name: this.skill.name });
  }
}
