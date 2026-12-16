// Classic folder view. ScrollArea owns the hit tests for every header
// and skill so mouse handling respects UI scaling and the viewport.
import { WindowGump } from './window-gump.js';
import { Label } from '../controls/label.js';
import { Control } from '../control.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { bus } from '../../core/event-bus.js';
import { skillsGroupManager } from '../../managers/skills-group-manager.js';
import { net } from '../../net/net-client.js';
import { buildChangeSkillLock, buildStatusRequest, buildUseSkill } from '../../net/outgoing.js';
import { world } from '../../world/world.js';
import { skillClientIndexHasAction, skillNameFromClientIndex } from '../../shared/skill-ids.js';
import { placeSkillShortcut } from './spell-shortcut-drag.js';

const ROW_H = 18;
const HEADER_H = 20;
const LOCK_W = 26;
const LOCK_GLYPHS = ['↑', '↓', '🔒'];
const LOCK_COLORS = [0x9de7bc, 0xeea18a, 0xf2c375];

function fit(label, text, x, middle, width, align = 0) {
  label.setText(text);
  const scale = Math.min(1, width / Math.max(1, label.width), (ROW_H - 1) / Math.max(1, label.height));
  label.node.scale.set(scale);
  label.setPosition(Math.round(x - align * label.width * scale), Math.round(middle - label.height * scale / 2));
}

class StandardSkillRow extends Control {
  constructor(panel) {
    super();
    this.panel = panel;
    this.width = panel._scroll.contentWidth;
    this.height = ROW_H;
    // Only the skill row consumes RMB. The title, scrollbar and background
    // retain the normal right-click-to-close behaviour.
    this.contextMenuOnRightClick = true;
    this.name = this.add(new Label('', { fontSize: 12 }));
    this.points = this.add(new Label('', { fontSize: 12, hue: 0xe7d3ae }));
    this.lock = this.add(new Label('', { fontSize: 14, fontWeight: 600 }));
  }

  bind(id, skill, y) {
    this.skillId = id;
    this.setPosition(0, y);
    const usable = skillClientIndexHasAction(id);
    const lockX = this.width - LOCK_W;
    this.name.setHue(usable ? 0x88ddff : 0xc0b890);
    fit(this.name, (usable ? '◆ ' : '') + skillNameFromClientIndex(id), usable ? 3 : 16, ROW_H / 2, lockX - 115);
    fit(this.points, `${(skill.value / 10).toFixed(1)} / ${(skill.cap / 10).toFixed(1)}`,
      lockX - 5, ROW_H / 2, 91, 1);
    this.lock.setHue(LOCK_COLORS[skill.lock] ?? LOCK_COLORS[0]);
    fit(this.lock, LOCK_GLYPHS[skill.lock] ?? LOCK_GLYPHS[0], lockX + LOCK_W / 2, ROW_H / 2, LOCK_W, .5);
  }

  onMouseDown(button, x, _y, event) {
    if (button === 2 || (button === 0 && x >= this.width - LOCK_W)) {
      this.panel._cancelDrag?.();
      const state = this.panel._skills.get(this.skillId)?.lock ?? 0;
      this.panel._setLock(this.skillId, (state + 1) % 3);
    } else if (button === 0) {
      this.panel._startDrag(this, event);
    }
  }
}

export class SkillsGump extends WindowGump {
  constructor() {
    super({ title: 'Skills', width: 320, height: 360, x: 80, y: 80, backgroundId: 0x0A28, originalsChrome: true });
    this._scroll = this.addContent(new ScrollArea({ width: 300, height: 320 }), 10, 28);
    this._inner = this._scroll.add(new Control());
    this._skills = new Map();
    this._collapsed = new Set();
    this._headers = [];
    this._rows = [];
    this._total = this._inner.add(new Label('', { fontSize: 12, hue: 0xfff0c0 }));
    this._training = this._inner.add(new Label('', { fontSize: 12, hue: 0xfff0c0 }));
    this._unsubs = [
      bus.on('skills:list', ({ skills }) => {
        this._skills.clear();
        for (const skill of skills) this._skills.set(skill.id, skill);
        this._redraw();
      }),
      bus.on('skills:update', ({ skill }) => {
        const current = this._skills.get(skill.id) ?? { value: 0, base: 0, lock: 0, cap: 1000 };
        this._skills.set(skill.id, { ...current, ...skill });
        this._redraw();
      }),
      bus.on('nodeuo:skill-insight', ({ payload }) => {
        this._skillInsight = payload;
        this._redraw();
      }),
    ];
    try {
      const serial = world.player?.serial;
      if (serial) net.send(buildStatusRequest(serial, 5));
    } catch { /* disconnected */ }
    this._doRedraw();
  }

  get type() { return 'skills'; }

  dispose() {
    this._destroyed = true;
    this._cancelDrag?.();
    for (const off of this._unsubs) off();
    // The control tree owns the pools and disposes their Pixi nodes.
    super.dispose();
  }

  _redraw() {
    if (this._destroyed || this._redrawQueued) return;
    this._redrawQueued = true;
    const run = () => {
      this._redrawQueued = false;
      if (!this._destroyed) this._doRedraw();
    };
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(run);
    else setTimeout(run, 0);
  }

  _setLock(id, lock) {
    const skill = this._skills.get(id);
    if (!skill) return;
    try { net.send(buildChangeSkillLock(id, lock)); }
    catch { return; }
    this._skills.set(id, { ...skill, lock });
    this._redraw();
  }

  _startDrag(row, event) {
    this._cancelDrag?.();
    const id = row.skillId;
    const moved = e => (e.clientX - event.clientX) ** 2 + (e.clientY - event.clientY) ** 2 > 16;
    let ghost = null;
    const move = e => {
      if (!ghost && moved(e)) {
        ghost = document.createElement('div');
        ghost.style.cssText = 'position:fixed;pointer-events:none;background:#1c1208;color:#fff0c0;border:1px solid #b88040;padding:3px 6px;font:12px system-ui;border-radius:3px;z-index:99999;box-shadow:0 3px 8px #000a;';
        ghost.textContent = skillNameFromClientIndex(id);
        document.body.appendChild(ghost);
      }
      if (ghost) {
        ghost.style.left = `${e.clientX + 8}px`;
        ghost.style.top = `${e.clientY + 8}px`;
      }
    };
    const cancel = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('blur', cancel);
      ghost?.remove();
      this._cancelDrag = null;
    };
    const up = e => {
      if (e.button !== 0) return;
      const dragged = !!ghost || moved(e);
      cancel();
      if (this._destroyed || !this._skills.has(id)) return;
      const hit = this._uiManager?.pickAtScreen(e.clientX, e.clientY);
      if (dragged && hit?.gump?.type === 'actionbar' && skillClientIndexHasAction(id)) {
        placeSkillShortcut(hit.control.actionBarSlotIndex, { id: id + 1, name: skillNameFromClientIndex(id) });
        return;
      }
      if (hit?.gump !== this) return;
      if (dragged) {
        const folder = hit.control.skillGroup;
        if (folder != null) {
          skillsGroupManager.setGroupFor(id, folder);
          this._redraw();
        }
      } else if (hit.control === row && row.skillId === id && hit.lx < row.width - LOCK_W && skillClientIndexHasAction(id)) {
        // buildUseSkill accepts one-based ids. Lock requests use client indexes.
        try { net.send(buildUseSkill(id + 1)); } catch { /* disconnected */ }
      }
    };
    this._cancelDrag = cancel;
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('blur', cancel);
  }

  _headerClick(folder, index, list, event) {
    if (event.shiftKey) {
      const label = skillsGroupManager.labelFor(folder);
      const next = window.prompt?.(`Rename group "${label}":`, label)?.trim();
      if (next) skillsGroupManager.renameGroup(folder, next);
    } else if (event.ctrlKey) {
      const current = skillsGroupManager.getGroupLock(folder);
      const lock = current == null ? 0 : (current + 1) % 3;
      skillsGroupManager.lockAll(folder, lock);
      for (const id of list) this._setLock(id, lock);
    } else if (event.altKey) {
      skillsGroupManager.reorderGroup(index, Math.max(0, index - 1));
    } else if (!this._collapsed.delete(folder)) {
      this._collapsed.add(folder);
    }
    this._redraw();
  }

  _doRedraw() {
    const groups = new Map(skillsGroupManager.groups().map(name => [name, []]));
    for (const id of [...this._skills.keys()].sort((a, b) => a - b)) {
      const folder = skillsGroupManager.groupFor(id);
      if (!groups.has(folder)) groups.set(folder, []);
      groups.get(folder).push(id);
    }
    let y = 0, sum = 0, headerIndex = 0, rowIndex = 0, folderIndex = -1;
    const width = this._scroll.contentWidth;
    for (const [folder, list] of groups) {
      const index = ++folderIndex;
      if (!list.length) continue;
      const collapsed = this._collapsed.has(folder);
      const subtotal = list.reduce((n, id) => n + this._skills.get(id).value, 0);
      sum += subtotal;
      const label = skillsGroupManager.labelFor(folder);
      const lock = skillsGroupManager.getGroupLock(folder);
      const title = `${collapsed ? '▶' : '▼'} ${label} (${list.length})  ${(subtotal / 10).toFixed(1)}${lock == null ? '' : ' ' + LOCK_GLYPHS[lock]}`;
      const header = this._headers[headerIndex++] ??= this._inner.add(new Control());
      if (!header.title) header.title = header.add(new Label('', { fontSize: 12, hue: 0xfff0c0 }));
      header.skillGroup = folder;
      header.setSize(width, HEADER_H);
      header.setPosition(0, y);
      fit(header.title, title, 2, HEADER_H / 2, width - 4);
      header.onMouseDown = (button, _x, _y, event) => {
        if (button === 0) this._headerClick(folder, index, list, event);
      };
      y += HEADER_H;
      if (collapsed) continue;
      for (const id of list) {
        const row = this._rows[rowIndex++] ??= this._inner.add(new StandardSkillRow(this));
        row.bind(id, this._skills.get(id), y);
        y += ROW_H;
      }
      y += 4;
    }
    const show = (control, visible) => {
      control.visible = visible;
      control._applyPageVisibility();
    };
    this._headers.forEach((header, i) => show(header, i < headerIndex));
    this._rows.forEach((row, i) => show(row, i < rowIndex));
    fit(this._total, `Total: ${(sum / 10).toFixed(1)}`, 2, y + ROW_H / 2, width - 4);
    y += ROW_H;
    const insight = this._skillInsight;
    show(this._training, !!insight?.lifecycle);
    if (insight?.lifecycle) {
      const text = `Training #${insight.skillId}: ${Number(insight.base).toFixed(1)}/${Number(insight.cap).toFixed(1)} · uses ${insight.lifecycle.attempts}`;
      fit(this._training, text, 2, y + ROW_H / 2, width - 4);
      y += ROW_H;
    }
    this._inner.setSize(width, y);
    this._scroll.setContentHeight(y);
    this._invalidateUiPickCache();
  }
}
