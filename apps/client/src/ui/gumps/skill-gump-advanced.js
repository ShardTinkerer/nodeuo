// The standard folder view remains available under Options. This journal
// uses the same skill events and standard UO actions on every shard.
import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { Button } from '../controls/button.js';
import { Label } from '../controls/label.js';
import { TextInput } from '../controls/text-input.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { SkillRow, fitSkillText } from '../controls/skill-row.js';
import { SkillList, skillPoints } from './skill-list.js';
import { ORIGINALS_SERIF, ORIGINALS_INK } from '../originals-chrome.js';
import { bus } from '../../core/event-bus.js';
import { profile } from '../../managers/profile-manager.js';
import { net } from '../../net/net-client.js';
import { buildChangeSkillLock, buildStatusRequest, buildUseSkill } from '../../net/outgoing.js';
import { world } from '../../world/world.js';
import { calculateVirtualWindow } from '../../shared/virtual-list.js';
import { uiManagerInstance } from '../ui-manager-singleton.js';

const SORT = { alpha: 'A – Z', value: 'Value ↓', cap: 'Cap ↓' };
const FILTER = { all: 'All', trained: 'Trained', pinned: 'Pinned' };
const PACKED = 22;
const SPACIOUS = 29;
const INSET = 14;
const LIST_TOP = 116;
const FOOTER = 69;

class SkillSearch extends TextInput {
  constructor(panel, width) {
    super({ width, height: 25, maxLength: 40, placeholder: 'Find a skill…', fontSize: 13,
      placeholderHue: 0xb5ab96 });
    this.panel = panel;
    this.onChange = value => {
      panel.list.query = value;
      panel.refresh(true);
    };
  }
  onKeyDown(event) {
    this.panel.onKeyDown(event);
    if (!event.defaultPrevented) super.onKeyDown(event);
  }
}

export class SkillGumpAdvanced extends WindowGump {
  constructor() {
    const scale = uiManagerInstance.get()?.scale || 1;
    const vw = Math.floor((globalThis.innerWidth || 1024) / scale);
    const vh = Math.floor((globalThis.innerHeight || 768) / scale);
    const width = Math.min(470, Math.max(302, vw - 12));
    const height = Math.min(490, Math.max(260, vh - 12));
    super({ title: '', width, height, x: Math.max(0, Math.min(100, vw - width - 6)),
      y: Math.max(0, Math.min(90, vh - height - 6)), backgroundId: 0x0A28 });
    this.list = new SkillList();
    const saved = profile.loadGumpState(this.type);
    if (Array.isArray(saved?.pins)) this.list.pins = new Set(saved.pins.filter(Number.isInteger));
    this._rowHeight = saved?.compact ? PACKED : SPACIOUS;
    this._rowPool = [];
    this._insights = new Map();
    const inner = width - 2 * INSET;
    const y = height - FOOTER;
    const plate = new Graphics();
    plate.roundRect(6, 6, width - 12, height - 12, 4).fill({ color: 0x14191c, alpha: .96 })
      .stroke({ color: 0x907451, width: 1 });
    plate.rect(INSET, 97, inner, 19).fill(0x342e26);
    plate.moveTo(INSET, 97).lineTo(width - INSET, 97)
      .moveTo(INSET, y + 5).lineTo(width - INSET, y + 5)
      .stroke({ color: 0x93724b, width: 1 });
    // Faceted emerald and its gold setting.
    plate.poly([25,11,34,23,25,35,16,23]).fill(0x305450).stroke({ color: 0xd5ab68, width: 1 });
    plate.poly([25,15,30,23,25,31,20,23]).fill(0x60bba7);
    plate.poly([25,15,25,23,20,23]).fill(0xd0ffff);
    plate.poly([25,23,30,23,25,31]).fill(0x31776e);
    this.node.addChild(plate);
    const caption = (text, x, cy, size, hue, serif = false) => {
      const label = new Label(text, { fontSize: size, fontWeight: 600, hue,
        ...(serif ? { font: ORIGINALS_SERIF } : {}) });
      this.addContent(label, x, cy - Math.floor(label.height / 2));
      return label;
    };
    this._heading = caption('Skills', 42, 23, 18, ORIGINALS_INK, true);
    this._summary = caption('', 0, 23, 12, 0xd6c09a);
    const button = (label, x, y, w, run) => {
      const control = new Button({ width: w, height: 25, label, appearance: 'originals' });
      control.onClick = (btn = 0) => { if (!btn) run(); };
      return this.addContent(control, x, y);
    };
    this._search = this.addContent(new SkillSearch(this, inner - 162), INSET, 41);
    this._sortChip = button(SORT.alpha, width - INSET - 157, 41, 74, () => {
      const modes = Object.keys(SORT);
      this.list.sort = modes[(modes.indexOf(this.list.sort) + 1) % modes.length];
      this._sortChip.setLabel(SORT[this.list.sort]);
      this.refresh(true);
    });
    this._viewChip = button(this._rowHeight === PACKED ? 'Compact' : 'Comfort', width - INSET - 79, 41, 79, () => {
      const compact = this._rowHeight !== PACKED;
      const first = Math.floor(this._scroll.scrollY / this._rowHeight);
      this._rowHeight = compact ? PACKED : SPACIOUS;
      this._viewChip.setLabel(compact ? 'Compact' : 'Comfort');
      profile.saveGumpState(this.type, { compact });
      this.refresh();
      this._scroll.scrollTo(first * this._rowHeight);
    });
    this._filters = new Map();
    const third = Math.floor((inner - 8) / 3);
    for (const [mode, label] of Object.entries(FILTER)) {
      const x = INSET + this._filters.size * (third + 4);
      const tab = button(label, x, 69, mode === 'pinned' ? width - INSET - x : third, () => {
        this.list.filter = mode;
        this.refresh(true);
      });
      this._filters.set(mode, tab);
    }
    this._scroll = this.addContent(new ScrollArea({ width: inner, height: y - LIST_TOP,
      autoHideScrollbar: true }), INSET, LIST_TOP);
    this._scroll.onScroll = () => this._renderRows();
    const right = INSET + this._scroll.contentWidth;
    const header = (text, x) => caption(text, x, 106, 10, 0xe6c78d);
    header('SKILL', INSET + 43);
    if (this._scroll.contentWidth >= 365) header('PROGRESS', right - 201);
    header('VALUE', right - 119);
    header('CAP', right - 63);
    header('LOCK', right - 29);
    this._empty = caption('', INSET + 6, LIST_TOP + 20, 12, 0xd0c2aa);
    this._detail = caption('', 0, 0, 13, ORIGINALS_INK, true);
    this._hint = caption('', 0, 0, 12, 0xb9c9c4);
    this._unsubs = [
      bus.on('skills:list', ({ skills }) => { this.list.snapshot(skills); this._queueRefresh(); }),
      bus.on('skills:update', ({ skill }) => { this.list.update(skill); this._queueRefresh(); }),
      bus.on('nodeuo:skill-insight', ({ payload }) => {
        const id = payload?.skillId - 1;
        if (!this.list.skills.has(id) || !payload.lifecycle) return;
        this._insights.set(id, payload.lifecycle);
        this._updateDetail();
      }),
    ];
    this.refresh();
    if (world.player?.serial) net.send(buildStatusRequest(world.player.serial, 5));
  }

  get type() { return 'skills-advanced'; }

  dispose() {
    this._disposed = true;
    for (const off of this._unsubs) off();
    super.dispose();
  }

  _queueRefresh() {
    if (this._queued) return;
    this._queued = true;
    (globalThis.requestAnimationFrame ?? queueMicrotask)(() => {
      this._queued = false;
      if (!this._disposed) this.refresh();
    });
  }

  refresh(reset = false) {
    const list = this.list;
    list.refresh();
    if (reset) this._scroll.scrollTo(0);
    const h = list.rows.length * this._rowHeight;
    if (this._scroll.contentHeight !== h) this._scroll.setContentHeight(h);
    for (const [mode, tab] of this._filters) {
      if (tab.selected !== (mode === list.filter)) tab.selected = mode === list.filter;
    }
    const count = list.rows.length + ' / ' + list.skills.size;
    fitSkillText(this._summary, count + '    ·    Total ' + skillPoints(list.total),
      this._w - INSET - 4, 23, this._w - 122, true);
    this._empty.setText(list.rows.length ? '' : !list.skills.size ? 'Waiting for skills…'
      : list.query ? 'No matching skills.' : list.filter === 'pinned' ? 'Click a star to pin a skill.' : 'No trained skills.');
    this._renderRows();
    this._updateDetail();
  }

  _renderRows() {
    const { rows } = this.list;
    const area = this._scroll;
    const { start, end } = calculateVirtualWindow({ itemCount: rows.length, itemSize: this._rowHeight,
      viewportSize: area.height, scrollY: area.scrollY, overscan: 2 });
    area.beginBulkUpdate();
    try {
      for (let i = start; i < end; i++) {
        const row = this._rowPool[i - start] ??= area.add(new SkillRow(this, area.contentWidth));
        row.bind(rows[i], i, this._rowHeight);
      }
      for (let i = end - start; i < this._rowPool.length; i++) {
        const row = this._rowPool[i];
        row.visible = false;
        row._applyPageVisibility();
      }
    } finally { area.endBulkUpdate(); }
  }

  _updateDetail() {
    const s = this.list.skills.get(this.list.selectedId);
    const lock = ['Raising', 'Lowering', 'Locked'][s?.lock];
    const gain = s && this.list.gain(s);
    const change = gain ? '   (' + (gain > 0 ? '+' : '') + skillPoints(gain) + ')' : '';
    const detail = s ? s.name + '   ·   Base ' + skillPoints(s.base) + change + '   ·   ' + lock : '';
    const attempts = this._insights.get(s?.id)?.attempts;
    const hint = Number.isFinite(attempts) ? 'Shard attempts   ' + attempts
      : this._w < 365 ? 'Star to pin   ·   Right-click to lock'
      : 'Star to pin   ·   Click a diamond to use   ·   Right-click to change lock';
    fitSkillText(this._detail, detail, 18, this._h - 46, this._w - 36);
    fitSkillText(this._hint, hint, 18, this._h - 24, this._w - 36);
  }

  togglePin(id) {
    const { pins } = this.list;
    if (!pins.delete(id)) pins.add(id);
    profile.saveGumpState(this.type, { pins: [...pins] });
    this.refresh();
  }

  cycleLock(id) {
    const entry = this.list.skills.get(id);
    if (!entry) return;
    const next = (entry.lock + 1) % 3;
    if (net.send(buildChangeSkillLock(id, next)) === false) return;
    // Keep the visible row and the detail line in sync until the server replies.
    entry.lock = next;
    this.select(id);
  }

  select(id, invoke = false) {
    const entry = this.list.skills.get(id);
    if (!entry) return;
    this.list.selectedId = id;
    this._renderRows();
    this._updateDetail();
    if (invoke && entry.usable) net.send(buildUseSkill(id + 1));
  }

  onKeyDown(event) {
    const { rows, selectedId } = this.list;
    if (!rows.length) return;
    if (event.key === 'Enter') {
      event.preventDefault();
      if (!event.repeat) this.select(selectedId, true);
    } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const current = rows.findIndex(s => s.id === selectedId);
      const next = Math.max(0, Math.min(rows.length - 1, current + (event.key === 'ArrowDown' ? 1 : -1)));
      const top = next * this._rowHeight;
      const bottom = top + this._rowHeight;
      const area = this._scroll;
      if (top < area.scrollY) area.scrollTo(top);
      else if (bottom > area.scrollY + area.height) area.scrollTo(bottom - area.height);
      this.select(rows[next].id);
    }
  }
}
