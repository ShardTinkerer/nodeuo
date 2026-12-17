// 0xDF effects. The clock and contents live in ActiveIconsManager, so
// reopening a window cannot restart a countdown or lose the login burst.
import { Graphics } from 'pixi.js';
import { Gump } from '../gump.js';
import { Control } from '../control.js';
import { Label } from '../controls/label.js';
import { GumpPic } from '../controls/gump-pic.js';
import { originalsBuffGumpId } from './originals-buff-art.js';
import { assets } from '../../assets/asset-manager.js';
import { bus } from '../../core/event-bus.js';
import { activeIcons } from '../../managers/active-icons-manager.js';
import { profile } from '../../managers/profile-manager.js';
import { tooltips } from '../../managers/tooltip-manager.js';
import { uoDisplayText } from '../../shared/uo-markup.js';

const PAD = 7, HEADER = 29, ROW = 40, WIDTH = 224;
const HARMFUL = new Set([0x3e9, 0x3ea, 0x3ee, 0x3ef, 0x3f0, 0x3f7, 0x3f8, 0x3f9,
  0x3fa, 0x3fb, 0x3fe, 0x3ff, 0x403, 0x40d, 0x40e, 0x40f, 0x410, 0x411, 0x412,
  0x413, 0x414, 0x419, 0x41b, 0x41d, 0x423, 0x424, 0x427, 0x428]);

function translated(id, args = '') {
  const value = id && id !== 1042971 && assets.cliloc?.[id] ? assets.cl(id, args) : args;
  return uoDisplayText(value).trim();
}

export function effectText(buff) {
  const name = translated(buff.titleCliloc, buff.title || buff.name);
  const title = name.replace(/[-_]+/g, ' ').replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/(^|\s)[a-z]/g, c => c.toUpperCase()).replace(/\s+/g, ' ') || 'Effect #' + buff.icon;
  const kind = buff.secondary;
  const harmful = kind === 'debuff' || (kind !== 'buff' && HARMFUL.has(buff.icon));
  const detail = kind === 'buff' || kind === 'debuff' ? ''
    : translated(buff.secondaryCliloc, kind || (buff.secondaryCliloc ? buff.title : ''));
  return { title, harmful, detail };
}

export function effectTime(seconds) {
  if (seconds >= 3600) return Math.floor(seconds / 3600) + 'h ' + Math.floor(seconds % 3600 / 60) + 'm';
  if (seconds >= 60) return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
  return seconds + 's';
}

class EffectRow extends Control {
  constructor() {
    super();
    this.setSize(WIDTH, ROW);
    this.isDragHandle = true;
    this.frame = this.node.addChild(new Graphics());
    this.pic = null;
    this.name = this.add(new Label('', { fontSize: 13, fontWeight: 600, hue: 0xfff1d2 }));
    this.time = this.add(new Label('', { fontSize: 13, fontWeight: 600 }));
  }

  update(buff, showTimer) {
    this.buff = buff;
    this.showTimer = showTimer && !!buff.expiresAt;
    this.seconds = null;
    const { title, harmful, detail } = effectText(buff);
    this.accent = harmful ? 0xff927d : 0x80e0bf;
    this.harmful = harmful;
    this.tooltip = [title, detail].filter(Boolean).join('\n');
    // BuffIcon values are protocol IDs in BOTH art modes.
    const graphic = originalsBuffGumpId(buff);
    if (!this.pic) {
      this.pic = this.add(new GumpPic(graphic, { width: 28, height: 28 }));
      this.pic.setPosition(6, 6);
      this.pic.acceptMouseInput = false;
    } else this.pic.setGumpId(graphic);
    this.name.setText(title);
    this.name.setHue(harmful ? 0xffbaa8 : 0xfff1d2);
    const max = this.showTimer ? Math.max(75, 110 - (this.time._fontSize - 13) * 6) : 160;
    if (this.name.width > max) {
      let n = Math.min(title.length, Math.ceil(max * title.length / this.name.width));
      do { this.name.setText(title.slice(0, n--) + '…'); } while (n > 0 && this.name.width > max);
    }
    this.name.setPosition(53, (ROW - this.name.height) / 2);
    this.tick(performance.now());
  }

  tick(now) {
    const seconds = this.showTimer ? Math.max(0, Math.ceil((this.buff.expiresAt - now) / 1000)) : -1;
    if (seconds === this.seconds) return;
    this.seconds = seconds;
    this.time.setText(this.showTimer ? effectTime(seconds) : '');
    this.time.setHue(seconds >= 0 && seconds <= 5 ? 0xffbb75 : this.accent);
    this.time.setPosition(WIDTH - this.time.width - 7, (ROW - this.time.height) / 2);
    this.draw();
  }

  draw() {
    const g = this.frame.clear();
    g.roundRect(.5, 1.5, WIDTH - 1, ROW - 3, 4)
      .fill(this.hover ? 0x29413f : this.harmful ? 0x382324 : 0x16292b)
      .stroke({ color: this.accent, width: 1, alpha: this.hover ? .9 : .26 });
    g.rect(5, 5, 30, 30).fill(0x0a1013).stroke({ width: 1, color: this.accent, alpha: .7 });
    g.moveTo(40, 20).lineTo(48, 20);
    if (!this.harmful) g.moveTo(44, 16).lineTo(44, 24);
    g.stroke({ width: 2, color: this.accent });
    if (this.showTimer && this.buff.duration > 0) {
      const ratio = Math.min(1, this.seconds / this.buff.duration);
      g.rect(53, ROW - 7, WIDTH - 61, 2).fill(0x090f10);
      g.rect(53, ROW - 7, Math.round((WIDTH - 61) * ratio), 2).fill(this.accent);
    }
  }

  onMouseEnter(e) {
    this.hover = true;
    this.draw();
    tooltips.showText(e.clientX, e.clientY, this.tooltip);
  }
  onMouseLeave() { this.hover = false; this.draw(); tooltips.hide(); }
  dispose() {
    if (this.hover) tooltips.hide();
    super.dispose();
  }
}

export class BuffGump extends Gump {
  get type() { return 'buffs'; }

  constructor() {
    super();
    this._toggleKey = 'buffs';
    this._frame = this.node.addChild(new Graphics());
    this.isDragHandle = true;
    this._title = this.add(new Label('Effects', { fontSize: 14, fontWeight: 600, hue: 0xf3d69b }));
    this._title.setPosition(12, 5);
    this._title.acceptMouseInput = true;
    this._title.isDragHandle = true;
    this._icons = new Map();
    this.setPosition(8, 200);
    this.sync();
    this.restorePosition();
    this._off = bus.on('frame:tick', now => {
      for (const row of this._icons.values()) row.tick(now);
    });
  }

  sync() {
    const buffs = activeIcons.list();
    for (const [id, row] of this._icons) {
      if (activeIcons.has(id)) continue;
      this._icons.delete(id);
      this.remove(row);
      row.dispose();
    }
    const showTimer = profile.get('combat.buffBarTime') !== false;
    const maxCols = Math.max(1, Math.floor(((globalThis.innerWidth || 1024) - PAD) / (WIDTH + PAD)));
    const columns = Math.min(maxCols, Math.max(1, Math.ceil(buffs.length / 7)));
    const rows = Math.ceil(buffs.length / columns);
    buffs.forEach((buff, i) => {
      let row = this._icons.get(buff.icon);
      if (!row) {
        row = this.add(new EffectRow());
        this._icons.set(buff.icon, row);
      }
      if (row.buff !== buff || row.showTimer !== (showTimer && !!buff.expiresAt)) row.update(buff, showTimer);
      row.setPosition(PAD + Math.floor(i / rows) * (WIDTH + PAD), HEADER + i % rows * ROW);
    });
    this._title.setText('Effects  ·  ' + buffs.length);
    const w = PAD + columns * (WIDTH + PAD), h = HEADER + rows * ROW + PAD;
    this.setSize(w, h);
    const g = this._frame.clear();
    g.roundRect(.5, .5, w - 1, h - 1, 7).fill({ color: 0x091417, alpha: .96 }).stroke({ width: 1, color: 0xa68247 });
    g.moveTo(this._title.width + 22, 15).lineTo(w - 26, 15).stroke({ width: 1, color: 0x675538 });
    for (const y of [12, 17]) for (const x of [w - 17, w - 12]) g.circle(x, y, 1.2).fill(0xc8a362);
    this.setPosition(this.x, this.y);
  }

  dispose() {
    this._off();
    super.dispose();
  }
}
