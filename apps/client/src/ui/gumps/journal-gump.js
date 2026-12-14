// The journal retains the server's original text while filtering and
// virtualizing wrapped rows. Only the visible range owns Pixi labels.
import { CanvasTextMetrics, Graphics, TextStyle } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { Control } from '../control.js';
import { bus } from '../../core/event-bus.js';
import { MessageType, TextType, messageManager } from '../../managers/message-manager.js';
import { profile } from '../../managers/profile-manager.js';
import { hueForTextType } from '../../managers/chat-manager.js';
import { journalManager } from '../../managers/journal-manager.js';
import { compileJournalFilter, makeJournalFilterId, normalizeJournalFilters } from '../../shared/journal-filter.js';
import { contrastRatio } from '../ui-quality.js';
import { paletteHueToRgb } from '../hue-color.js';
import { UI_FONT_FAMILY } from '../text-quality.js';
import { BRASS, GOLD, INK, IVORY, JADE, MUTED, SERIF, caption, drawFolio,
  drawQuill, folio, FolioButton, FolioInput, rule, visible } from './folio-controls.js';

const MAX_LINES = 512;
const HEADER = 54;
const FOOTER = 45;
const CUSTOM_ROW = 95;
const COMBAT_LINE_RE = /\b(damage|hits?|miss(?:ed|es)?|heal\w*|killed|dies|attacks?)\b/i;
const SPELL_LINE_RE = /\b(in mani|in vas|kal|por|ort|grav|vas flam|corp por|invocat\w*)\b/i;
const BASE_TABS = [
  { id: 'all',     label: 'All' },
  { id: 'system',  label: 'System' },
  { id: 'chat',    label: 'Chat' },
  { id: 'combat',  label: 'Combat' },
  { id: 'spells',  label: 'Spells' },
];


function scheduleFrame(fn) {
  if (typeof globalThis.requestAnimationFrame === 'function') {
    globalThis.requestAnimationFrame(fn);
  } else {
    setTimeout(fn, 0);
  }
}

function makeJournalLine({ name = '?', text = '', hue = 0, textType = TextType.Normal,
                           time = Date.now(), matchesVendorKeyword = false, type = null } = {}) {
  const safeName = name || '?';
  const safeText = text || '';
  return {
    name: safeName,
    text: safeText,
    hue: hue || 0,
    textType, type,
    time,
    matchesVendorKeyword: !!matchesVendorKeyword,
    lowerName: String(safeName).toLowerCase(),
    lowerText: String(safeText).toLowerCase(),
  };
}


const TYPE_TO_HUE = new Map([
  [TextType.System, MessageType.System], [TextType.Guild, MessageType.Guild],
  [TextType.Alliance, MessageType.Alliance], [TextType.Party, 15],
]);

function messageHue(line) {
  if (line.matchesVendorKeyword) return 0x85e8d1;
  const channel = TYPE_TO_HUE.get(line.textType) ?? line.type ?? MessageType.Regular;
  const hue = hueForTextType(channel, line.hue);
  // Keep the chosen chat hue, but soften highly saturated palette colours
  // against the dark journal paper.
  const raw = hue > 0xffff ? hue : paletteHueToRgb(hue);
  const rgb = (raw & 0xfefefe) / 2 + (IVORY & 0xfefefe) / 2;
  return contrastRatio(rgb, INK) >= 4.5 ? rgb : IVORY;
}

class ResizeGrip extends Control {
  constructor(owner) {
    super();
    this.setSize(17, 17);
    const g = new Graphics();
    for (const n of [4, 9, 14]) g.moveTo(16 - n, 16).lineTo(16, 16 - n);
    g.stroke({ width: 1.6, color: BRASS });
    this.node.addChild(g);
    this.owner = owner;
  }
  onMouseDown(btn, _x, _y, e) {
    if (btn !== 0 || !e) return;
    this._end?.();
    const { owner } = this;
    const w = owner.width, h = owner.height;
    const scale = this.node.getGlobalTransform?.().a || 1;
    const move = event => owner._resizeTo(w + (event.clientX - e.clientX) / scale,
      h + (event.clientY - e.clientY) / scale);
    const end = () => {
      this._end();
      owner._persistFilter();
    };
    this._end = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', end);
      window.removeEventListener('blur', end);
      this._end = null;
    };
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', end);
    window.addEventListener('blur', end);
  }
  dispose() { this._end?.(); super.dispose(); }
}

class JournalFilterEditorGump extends WindowGump {
  constructor({ filter, onSave, onDelete }) {
    const title = filter ? 'Edit filter' : 'New filter';
    super({ title, width: 388, height: 245, x: 180, y: 120 });
    const g = folio(this, title);
    drawFolio(g, this.width, this.height, HEADER, FOOTER);
    drawQuill(g, 19, 20);
    this.addContent(caption('Name', 13, GOLD), 22, 72);
    this._labelInput = this.addContent(new FolioInput(266, 'Filter name', filter?.label ?? '', 16), 100, 66);
    this.addContent(caption('Expression', 13, GOLD), 22, 113);
    this._exprInput = this.addContent(new FolioInput(266, 'Contains(bank) && type:chat', filter?.expr ?? '', 160), 100, 107);
    const hint = this.addContent(caption('Try  Contains(bank) && type:chat\nUse && for both conditions or || for either.', 12, MUTED), 22, 148);
    const save = () => {
      if (!this._exprInput.value.trim()) { hint.setText('Enter an expression to save this filter.'); return; }
      onSave({ id: filter?.id, label: this._labelInput.value, expr: this._exprInput.value });
      this.close();
    };
    this._exprInput.onSubmit = save;
    this.addContent(new FolioButton('Save', 76, save, { hue: JADE }), 292, 207);
    this.addContent(new FolioButton('Cancel', 76, () => this.close(), { plain: true }), 208, 207);
    if (filter) this.addContent(new FolioButton('Delete', 76, () => {
      onDelete();
      this.close();
    }, { hue: 0xf3ac94 }), 20, 207);
  }
  get type() { return 'journal-filter-editor'; }
}

export class JournalGump extends WindowGump {
  constructor() {
    const saved = profile.get('ui.journal') ?? {};
    super({ title: 'Journal', width: 570, height: 420, x: 60, y: 60 });
    this._lines = [];
    journalManager.forEachHistory?.(m => {
      if (m.text) this._lines.push(makeJournalLine({ ...m, time: m.ts ?? Date.now() }));
    });
    this._cap();
    this._customFilters = normalizeJournalFilters(saved.customFilters);
    this._customPredicates = new Map(this._customFilters.map(f => [f.id, compileJournalFilter(f.expr)]));
    this._activeTab = this._knownTab(saved.tab) ? saved.tab : 'all';
    this._searchQuery = String(saved.query ?? '').toLowerCase();
    this._scrollLocked = saved.lock ?? profile.get('chat.autoScrollJournal') === false;
    this._newMessages = 0;
    this._chrome = folio(this, 'Journal');
    this._search = this.add(new FolioInput(200, 'Find text or speaker…', this._searchQuery, 256));
    this._search.onChange = value => {
      this._searchQuery = value.trim().toLowerCase();
      this._changeView();
    };
    this._clear = this.add(new FolioButton('×', 25, () => this._search.setValue(''), { plain: true, size: 18 }));
    this._tabs = BASE_TABS.map(({ id, label }) => ({ id, btn: this.add(
      new FolioButton(label, 60, () => this._setTab(id), { plain: true, hue: MUTED, height: 28, size: 13 })) }));
    this._customTabControls = [];
    this._newFilterBtn = this.add(new FolioButton('+ Filter', 70, () => this._openFilterEditor(), { hue: GOLD }));
    this._lockBtn = this.add(new FolioButton('Pause', 78, () => {
      if (this._scrollLocked) this._jumpLatest();
      else {
        this._scrollLocked = true;
        this._persistFilter();
        this._redraw();
      }
    }));
    this._latest = this.add(new FolioButton('Latest ↓', 83, () => this._jumpLatest(), { hue: JADE }));
    this._counter = this.add(caption('', 12, MUTED));
    this._scroll = this.add(new ScrollArea({ autoHideScrollbar: true }));
    this._rowPool = [];
    this._separators = new Graphics();
    this._scroll.content.addChildAt(this._separators, 0);
    this._scroll.onScroll = () => this._scheduleRedraw();
    this._empty = this.add(caption('', 14, MUTED, { font: SERIF }));
    this._resizeHandle = this.add(new ResizeGrip(this));
    this._resizeTo(saved.size?.w || this.width, saved.size?.h || this.height);
    this._unsubs = [
      bus.on('message:journal', m => this._appendFromManager(m)),
      bus.on('journal:cleared', () => { this._lines.length = 0; this._newMessages = 0; this._scheduleRedraw(); }),
      bus.on('chat:ascii', m => this._appendRaw(m)),
      bus.on('chat:unicode', m => this._appendRaw(m)),
      bus.on('profile:changed', ({ path, value }) => {
        if (path === 'chat.autoScrollJournal') {
          this._scrollLocked = !value;
          this._persistFilter();
          if (value) this._jumpLatest();
          else this._scheduleRedraw();
        } else if (path.startsWith('journalPrefs.') || path.startsWith('chat.')) this._scheduleRedraw();
      }),
    ];
  }
  get type() { return 'journal'; }
  dispose() {
    this._destroyed = true;
    for (const u of this._unsubs) u();
    super.dispose();
  }

  _scheduleRedraw() {
    if (this._redrawQueued || this._destroyed) return;
    this._redrawQueued = true;
    scheduleFrame(() => {
      this._redrawQueued = false;
      if (!this._destroyed) this._redraw();
    });
  }


  _appendFromManager(m) {
    if (!m?.text || typeof m.text !== 'string') return;
    if (m.text.startsWith('@@OPEN_') && m.text.includes('_GUMP@@')) return;
    const line = makeJournalLine({ ...m, time: m.ts ?? Date.now() });
    this._lines.push(line);
    if ((this._scrollLocked || !this._atBottom()) && this._matches(line)) this._newMessages++;
    this._cap();
    this._scheduleRedraw();
  }
  _appendRaw(m) {
    // When installed, MessageManager already emitted the normalized line.
    // Replaying the packet here also bypassed its ignore and privacy filters.
    if (messageManager._installed || !m?.text || m.name === 'You see') return;
    const system = m.hue === 0xffff || m.name === 'SYSTEM';
    this._appendFromManager({ ...m, textType: system ? TextType.System : TextType.Normal });
  }
  _cap() { if (this._lines.length > MAX_LINES) this._lines.splice(0, this._lines.length - MAX_LINES); }

  _changeView() {
    this._newMessages = 0;
    this._persistFilter();
    this._scroll.scrollTo(0);
    this._follow = !this._scrollLocked;
    this._redraw();
  }
  _jumpLatest() {
    this._scrollLocked = false;
    this._follow = true;
    this._persistFilter();
    this._redraw();
  }
  _setTab(id) {
    this._activeTab = this._knownTab(id) ? id : 'all';
    this._syncTabStates();
    this._changeView();
  }
  _knownTab(id) {
    return BASE_TABS.some(t => t.id === id) || this._customFilters.some(f => f.id === id);
  }
  _syncTabStates() {
    for (const t of this._tabs) t.btn.setActive(t.id === this._activeTab);
    visible(this._newFilterBtn, this._customFilters.length < 8);
    if (this._edit) visible(this._edit, this._activeTab.startsWith('custom:'));
  }

  _rebuildCustomTabs(page = null) {
    for (const { btn } of this._customTabControls) btn.dispose();
    this._customTabControls = [];
    this._tabs = this._tabs.slice(0, BASE_TABS.length);
    this._edit?.dispose();
    this._edit = null;
    const count = this._customFilters.length;
    if (count) {
      const capacity = Math.max(1, Math.floor((this.width - 144) / 117));
      const pages = Math.ceil(count / capacity);
      const active = this._customFilters.findIndex(f => f.id === this._activeTab);
      const current = page ?? Math.max(0, Math.floor(active / capacity));
      const add = (btn, x, id) => {
        this.addContent(btn, x, CUSTOM_ROW);
        this._customTabControls.push({ btn, id });
        if (id) this._tabs.push({ id, btn });
      };
      let x = 16;
      for (const f of this._customFilters.slice(current * capacity, (current + 1) * capacity)) {
        const button = new FolioButton(f.label, 113, () => this._setTab(f.id));
        button.onDoubleClick = () => this._openFilterEditor(f.id);
        add(button, x, f.id);
        x += 117;
      }
      if (pages > 1) add(new FolioButton((current + 1) + '/' + pages + '  ›', 55,
        () => this._rebuildCustomTabs((current + 1) % pages), { plain: true, hue: GOLD }), this.width - 127);
      this._edit = this.addContent(new FolioButton('Edit', 50, () => this._openFilterEditor(this._activeTab)), this.width - 67, CUSTOM_ROW);
    }
    this._syncTabStates();
  }

  _openFilterEditor(id = null) {
    const filter = this._customFilters.find((f) => f.id === id) ?? null;
    bus.emit('gump:open', {
      gump: new JournalFilterEditorGump({
        filter,
        onSave: (next) => this._saveCustomFilter(next),
        onDelete: filter ? () => this._deleteCustomFilter(filter.id) : null,
      }),
    });
  }

  _saveCustomFilter(next) {
    if (this._destroyed || (!next?.id && this._customFilters.length >= 8)) return;
    const expr = String(next?.expr ?? '').trim();
    if (!expr) return;
    const label = String(next?.label || 'Filter').trim().slice(0, 16) || 'Filter';
    const existingId = next?.id && String(next.id).startsWith('custom:') ? next.id : null;
    const id = existingId || makeJournalFilterId(label, this._customFilters);
    const row = { id, label, expr };
    const idx = this._customFilters.findIndex((f) => f.id === id);
    if (idx >= 0) this._customFilters.splice(idx, 1, row);
    else this._customFilters.push(row);
    this._customFilters = normalizeJournalFilters(this._customFilters);
    this._customPredicates = new Map(this._customFilters.map((f) => [f.id, compileJournalFilter(f.expr)]));
    this._activeTab = id;
    this._resizeTo(this.width, this.height);
    this._changeView();
  }

  _deleteCustomFilter(id) {
    if (this._destroyed) return;
    this._customFilters = this._customFilters.filter((f) => f.id !== id);
    this._customPredicates.delete(id);
    if (this._activeTab === id) this._activeTab = 'all';
    this._resizeTo(this.width, this.height);
    this._changeView();
  }

  _persistFilter() {
    profile.set('ui.journal', {
      tab: this._activeTab,
      query: this._searchQuery,
      lock: this._scrollLocked,
      customFilters: this._customFilters,
      size: { w: this._w, h: this._h },
    });
  }


  _resizeTo(width, height) {
    this._follow = !this._scrollLocked && this._atBottom();
    this._w = Math.min(1200, Math.max(360, Math.round(width) || 570));
    this._h = Math.min(900, Math.max(220, Math.round(height) || 420));
    this.setSize(this._w, this._h);
    this._bg.setSize(this._w, this._h);
    const w = this._w, h = this._h;
    const searchW = Math.min(262, w - 228);
    this._search.placeholder = searchW < 175 ? 'Find…' : 'Find text or speaker…';
    this._search.resize(searchW);
    this._search.setPosition(w - searchW - 46, 16);
    this._clear.setPosition(w - 43, 16);
    this._newFilterBtn.setPosition(17, h - 38);
    this._counter.setPosition(this._customFilters.length === 8 ? 18 : 97, h - 33);
    this._lockBtn.setPosition(w - 111, h - 38);
    this._latest.setPosition(w - 202, h - 38);
    this._resizeHandle.setPosition(w - 25, h - 25);
    for (const [i, tab] of this._tabs.slice(0, 5).entries()) {
      const span = (w - 30) / 5;
      tab.btn.setPosition(15 + span * i, 60);
      tab.btn.width = Math.floor(span) - 2;
      tab.btn.setLabel(BASE_TABS[i].label);
    }
    this._rebuildCustomTabs();
    const top = this._customFilters.length ? 128 : 96;
    this._scroll.setPosition(14, top);
    this._scroll.setSize(w - 28, h - top - FOOTER - 4);
    this._redraw();
  }

  _matchesTab(line) {
    if (this._activeTab === 'all') return true;
    if (this._activeTab === 'system') return line.textType === TextType.System;
    if (this._activeTab === 'chat') return [TextType.Normal, TextType.Party, TextType.Guild, TextType.Alliance].includes(line.textType);
    if (this._activeTab === 'combat') return line.textType === TextType.Damage || COMBAT_LINE_RE.test(line.lowerText);
    if (this._activeTab === 'spells') return line.type === MessageType.Spell || SPELL_LINE_RE.test(line.lowerText);
    return this._customPredicates.get(this._activeTab)?.(line) ?? true;
  }
  _matches(line) {
    const q = this._searchQuery;
    return this._matchesTab(line) && (!q || line.lowerText.includes(q) || line.lowerName.includes(q));
  }
  _atBottom() {
    return this._scroll.scrollY + this._scroll.height >= this._scroll.contentHeight - 2;
  }
  _redraw() {
    const scroll = this._scroll;
    const follow = this._follow || (!this._scrollLocked && this._atBottom());
    this._follow = false;
    const g = this._chrome;
    drawFolio(g, this.width, this.height, HEADER, FOOTER);
    drawQuill(g, 18, 19);
    const searchX = this._search.x;
    g.circle(searchX - 17, 28, 5).stroke({ color: GOLD, width: 1.5 });
    g.moveTo(searchX - 13, 32).lineTo(searchX - 9, 36).stroke({ color: GOLD, width: 2 });
    if (profile.get('journalPrefs.darkMode')) g.rect(12, scroll.y, this.width - 24, scroll.height).fill(0x080f13);
    rule(g, 18, scroll.y - 3, this.width - 18);
    const showTime = !profile.get('journalPrefs.hideTimestamps');
    const authorX = showTime ? 60 : 10;
    const authorW = Math.min(128, Math.max(74, Math.floor(scroll.contentWidth * .19)));
    const textX = authorX + authorW + 12;
    const textW = scroll.contentWidth - textX - 6;
    const size = Math.max(13, Number(profile.get('ui.minTextPx')) || 0);
    const lineHeight = size + 5;
    const layout = textW + '-' + size;
    if (layout !== this._layout) {
      this._layout = layout;
      this._measureStyle = new TextStyle({ fontFamily: UI_FONT_FAMILY, fontSize: size, fontWeight: 500,
        wordWrap: true, wordWrapWidth: textW, breakWords: true, lineHeight });
      for (const row of this._rowPool) for (const c of Object.values(row)) c.dispose();
      this._rowPool = [];
    }
    let bottom = 0;
    const matched = [];
    for (const line of this._lines) {
      if (!this._matches(line)) continue;
      if (line.layout !== layout) {
        const lines = CanvasTextMetrics.measureText(line.text, this._measureStyle).lines;
        line.height = Math.max(32, lines.length * lineHeight + 12);
        line.layout = layout;
      }
      matched.push({ line, y: bottom });
      bottom += line.height;
    }
    scroll.setContentHeight(bottom);
    if (follow) scroll.scrollTo(bottom);
    const atBottom = this._atBottom();
    if (atBottom && !this._scrollLocked) this._newMessages = 0;
    visible(this._clear, !!this._search.value);
    this._lockBtn.setLabel(this._scrollLocked ? 'Resume' : 'Pause');
    this._lockBtn.setActive(this._scrollLocked);
    visible(this._latest, !atBottom || this._newMessages);
    this._latest.setLabel(this._newMessages ? this._newMessages + ' new ↓' : 'Latest ↓');
    this._counter.setText(String(matched.length) + (this.width < 430 ? '' : matched.length === 1 ? ' entry' : ' entries'));
    visible(this._empty, !matched.length);
    if (!matched.length) {
      this._empty.setText(this._searchQuery ? 'No entries match this search.' : 'No entries in this view.');
      this._empty.setPosition((this.width - this._empty.width) / 2, scroll.y + (scroll.height - this._empty.height) / 2);
    }
    this._separators.clear();
    let used = 0;
    scroll.beginBulkUpdate();
    for (const { line, y } of matched) {
      if (y + line.height < scroll.scrollY - 64 || y > scroll.scrollY + scroll.height + 64) continue;
      let row = this._rowPool[used++];
      if (!row) {
        row = {
          time: scroll.add(caption('', 11, 0x97aaa9)),
          author: scroll.add(caption('', 13, GOLD, { fontWeight: 600 })),
          text: scroll.add(caption('', size, IVORY, { maxWidth: textW, lineHeight })),
        };
        this._rowPool.push(row);
      }
      for (const control of Object.values(row)) visible(control, true);
      const when = new Date(line.time);
      row.time.setText(when.toTimeString().slice(0, 5));
      row.time.setPosition(6, y + 8);
      visible(row.time, showTime);
      const system = line.textType === TextType.System;
      row.author.setText(line.name === '?' && system ? 'System' : line.name);
      row.author.setHue(system ? 0x9ec4d9 : line.textType === TextType.Damage ? 0xf0a18a : line.textType === TextType.Party ? JADE : GOLD);
      row.author.node.scale.x = Math.min(1, authorW / Math.max(1, row.author.width));
      row.author.setPosition(authorX, y + 7);
      row.text.setText(line.text);
      row.text.setHue(messageHue(line));
      row.text.setPosition(textX, y + 6);
      rule(this._separators, 5, y + line.height - 1, scroll.contentWidth - 3, 0x8c9b8c, .16);
    }
    for (let i = used; i < this._rowPool.length; i++) {
      for (const control of Object.values(this._rowPool[i])) visible(control, false);
    }
    scroll.endBulkUpdate();
  }
}
