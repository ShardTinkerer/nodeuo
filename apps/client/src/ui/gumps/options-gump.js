// Settings use one searchable catalogue for normal and compact layouts.
// Profile writes remain live for all per-character consumers.
import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { Checkbox } from '../controls/checkbox.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { Control } from '../control.js';
import { profile } from '../../managers/profile-manager.js';
import { VIEW_HOTKEYS } from '../../shared/hotkey-combo.js';
import { clientPerformanceGovernor } from '../../shared/runtime-governor.js';
import { recommendGraphicsSettings } from '../../shared/performance-advisor.js';
import { BRASS, GOLD, IVORY, JADE, MUTED, SERIF, caption, diamond, drawFolio,
  folio, FolioButton, FolioInput, rule, visible } from './folio-controls.js';

const CONTENT_X = 188;
const FOOTER = 45;
const HEADER = 57;

// Line emblems use a 16 × 16 grid. The selected category stays identifiable
// by shape and position as well as tint.
const EMBLEMS = {
  audio: [[3,12,3,5,13,2,13,10],[3,7,13,4],[3,11,0,12,0,14,3,14,3,11],[13,9,10,10,10,12,13,12,13,9]],
  gameplay: [[8,1,13,6,8,15,3,6,8,1],[3,6,13,6],[8,1,8,15]],
  graphics: [[1,2,15,2,15,12,1,12,1,2],[1,11,6,6,10,10,12,8,15,11],[11,5,12,5]],
  input: [[5,1,11,1,13,4,13,12,10,15,6,15,3,12,3,4,5,1],[8,1,8,7],[3,7,13,7]],
  combat: [[2,2,5,3,13,12],[14,2,11,3,3,12],[8,12,12,8],[4,8,8,12],[2,13,1,14],[14,13,15,14]],
  chat: [[1,2,15,2,15,11,9,11,5,15,5,11,1,11,1,2],[4,5,12,5],[4,8,9,8]],
  tooltips: [[1,3,8,1,15,3,15,13,8,11,1,13,1,3],[8,1,8,11]],
  cont: [[2,6,5,3,11,3,14,6,14,14,2,14,2,6],[2,8,14,8],[6,3,6,1,10,1,10,3],[7,7,9,7,9,10,7,10,7,7]],
  counters: [[1,2,15,2,15,14,1,14,1,2],[1,8,15,8],[8,2,8,14]],
  world: [[1,4,6,1,10,4,15,1,15,12,10,15,6,12,1,15,1,4],[6,1,6,12],[10,4,10,15]],
  voice: [[1,6,1,10],[5,3,5,13],[9,1,9,15],[13,5,13,11]],
  exp: [[6,1,10,1],[7,1,7,6,1,15,15,15,9,6,9,1],[5,10,11,10]],
};

function emblem(g, type, x, y, color) {
  for (const [a,b,...p] of EMBLEMS[type]) {
    g.moveTo(x + a, y + b);
    for (let i = 0; i < p.length; i += 2) g.lineTo(x + p[i], y + p[i + 1]);
  }
  g.stroke({ width: 1.4, color, join: 'round', cap: 'round' });
}

class Category extends Control {
  constructor(tab, height, choose) {
    super();
    this._tab = tab;
    this.width = CONTENT_X - 27;
    this.height = height;
    this.keyboardFocusable = true;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._lbl = this.add(caption(tab.label, 14, IVORY));
    this._lbl.setPosition(37, (height - this._lbl.height) / 2);
    this.onClick = (button = 0) => { if (!button) choose(); };
    this.setActive(false);
  }
  setActive(v) { this._active = v; this._paint(); }
  onMouseEnter() { this._hover = true; this._paint(); }
  onMouseLeave() { this._hover = false; this._paint(); }
  _paint() {
    if (this._gfx.destroyed) return;
    const g = this._gfx.clear(), mid = Math.floor(this.height / 2);
    if (this._active || this._hover) {
      g.roundRect(0, 0, this.width, this.height, 3).fill(this._active ? 0x204441 : 0x1e2e32);
    }
    if (this._active) {
      g.rect(0, 4, 2, this.height - 8).fill(JADE);
      diamond(g, this.width - 11, mid, 3, JADE);
    }
    emblem(g, this._tab.id, 10, mid - 8, this._active ? JADE : this._hover ? GOLD : BRASS);
    this._lbl.setHue(this._active ? 0xe7fff5 : this._hover ? GOLD : 0xcacbc3);
  }
}

// Adding the control to a page reapplies each child's visibility. Keep
// the unchecked/checked UO sprites in sync with their Control flags too.
class SettingCheckbox extends Checkbox {
  _draw() {
    super._draw();
    visible(this._checkedPic, this.checked);
    visible(this._uncheckedPic, !this.checked);
  }
}

class Slider extends Control {
  constructor(width, value, onChange) {
    super();
    this.width = width;
    this.height = 24;
    this._gfx = new Graphics();
    this.node.addChild(this._gfx);
    this._onChange = onChange;
    this.setValue(value, { silent: true });
  }
  get value() { return this._value; }
  setValue(value, { silent = false } = {}) {
    this._value = Math.max(0, Math.min(1, value));
    const x = Math.round(6 + this._value * (this.width - 12));
    this._gfx.clear().roundRect(4, 9, this.width - 8, 6, 3).fill(0x080f12)
      .stroke({ width: 1, color: 0x3f5150 });
    this._gfx.roundRect(5, 10, Math.max(1, x - 5), 4, 2).fill(0x519b8c);
    this._gfx.circle(x, 12, 6).fill(GOLD).stroke({ width: 1, color: 0x603e1b });
    this._gfx.circle(x, 12, 3).fill(0x925f31);
    if (!silent) this._onChange(this._value);
  }
  onMouseDown(btn, lx, _ly, event) {
    if (btn !== 0) return;
    this._stop?.();
    const update = x => this.setValue((x - 6) / (this.width - 12));
    const start = event?.clientX;
    const scale = this.node.getGlobalTransform?.().a || 1;
    update(lx);
    if (start == null) return;
    const move = e => update(lx + (e.clientX - start) / scale);
    const stop = () => {
      window.removeEventListener('mousemove', move);
      window.removeEventListener('mouseup', stop);
      window.removeEventListener('blur', stop);
      this._stop = null;
    };
    this._stop = stop;
    window.addEventListener('mousemove', move);
    window.addEventListener('mouseup', stop);
    window.addEventListener('blur', stop);
  }
  dispose() { this._stop?.(); super.dispose(); }
}

function valueText(value, range) {
  if (range.format) return String(range.format(value));
  if (range.integer || range.step >= 1) return String(Math.round(value));
  if ((range.min ?? 0) === 0 && (range.max ?? 1) === 1) return Math.round(value * 100) + '%';
  return Number(value).toFixed(range.step > 0 && range.step < 0.1 ? 2 : 1);
}

export class OptionsGump extends WindowGump {
  constructor() {
    const scale = Math.max(.75, Number(profile.get('ui.scale')) || 1);
    const screenWidth = (globalThis.innerWidth || 1280) / scale;
    const screenHeight = (globalThis.innerHeight || 800) / scale;
    const width = Math.max(500, Math.min(900, Math.floor(screenWidth - 24)));
    const height = Math.max(430, Math.min(620, Math.floor(screenHeight - 24)));
    super({ title: 'Settings', width, height,
      x: Math.max(0, Math.round((screenWidth - width) / 2)),
      y: Math.max(0, Math.round((screenHeight - height) / 2)) });
    this._tabs = optionsCatalog();
    this._tabContent = [];
    this._tabButtons = [];
    this._chrome = folio(this, 'Settings');
    const g = this._chrome;
    drawFolio(g, width, height, HEADER, FOOTER);
    for (let i = 0; i < 8; i++) {
      const angle = Math.PI * i / 4;
      g.moveTo(31 + 8 * Math.cos(angle), 31 + 8 * Math.sin(angle))
        .lineTo(31 + 11 * Math.cos(angle), 31 + 11 * Math.sin(angle));
    }
    g.stroke({ color: GOLD, width: 3 }).circle(31, 31, 8).stroke({ color: GOLD, width: 2 });
    g.circle(31, 31, 3).fill(GOLD);
    g.rect(8, HEADER + 1, CONTENT_X - 9, height - HEADER - FOOTER - 1).fill({ color: 0x091315, alpha: .58 });
    g.moveTo(CONTENT_X, HEADER + 2).lineTo(CONTENT_X, height - FOOTER).stroke({ color: BRASS, alpha: .55 });
    const searchW = Math.min(280, width - CONTENT_X - 70);
    const x = width - searchW - 48;
    g.circle(x - 20, 29, 6).stroke({ color: GOLD, width: 1.6 });
    g.moveTo(x - 16, 33).lineTo(x - 11, 38).stroke({ color: GOLD, width: 2 });
    this._search = this.addContent(new FolioInput(searchW, 'Find a setting…'), x, 17);
    this._clear = this.addContent(new FolioButton('×', 25, () => this._search.setValue(''), { plain: true, size: 18 }), width - 44, 18);
    this._search.onChange = value => this._render(value.trim());
    this._sectionTitle = this.addContent(caption('', 20, IVORY, { font: SERIF }), CONTENT_X + 18, HEADER + 10);
    this._sectionDescription = this.addContent(caption('', 12, MUTED, { maxWidth: width - CONTENT_X - 40 }), CONTENT_X + 18, HEADER + 37);
    const slots = Math.floor((height - HEADER - FOOTER - 16) / this._tabs.length);
    let ty = HEADER + 9;
    for (const tab of this._tabs) {
      const ctrl = new Category(tab, slots - 2, () => this._showTab(tab.id));
      this.addContent(ctrl, 16, ty);
      this._tabButtons.push({ id: tab.id, ctrl });
      ty += slots;
    }
    this._contentScroll = new ScrollArea({ width: width - CONTENT_X - 14, height: 100,
      autoHideScrollbar: true });
    this.add(this._contentScroll);
    this._status = this.addContent(caption('Changes save automatically', 12, MUTED), 23, height - 33);
    this._undo = this.addContent(new FolioButton('Undo', 70, () => this._undoLast(), { hue: JADE }), width - 179, height - 38);
    visible(this._undo, false);
    this.addContent(new FolioButton('Done', 79, () => this.close(), { hue: GOLD }), width - 101, height - 38);
    this._showTab('audio');
  }

  get type() { return 'options'; }
  dispose() { this._renderId++; super.dispose(); }

  _showTab(id) {
    this._activeTabId = id;
    this._search.setValue('', { silent: true });
    this._render('');
  }

  _addControl(ctrl, x, y) {
    ctrl.setPosition(x, y);
    this._contentScroll.add(ctrl);
    this._tabContent.push(ctrl);
    return ctrl;
  }

  _render(query, keepScroll = false) {
    this._renderId = (this._renderId || 0) + 1;
    const active = this._tabs.find(tab => tab.id === this._activeTabId) ?? this._tabs[0];
    const scroll = this._contentScroll;
    const pos = keepScroll ? scroll.scrollY : 0;
    const terms = query.toLowerCase().split(/\s+/);
    const matches = [];
    if (query) {
      for (const tab of this._tabs) for (const row of tab.rows) {
        const words = [row.label, row.path, tab.label, ...(row.options ?? []).map(o => o.label ?? o)].join(' ').toLowerCase();
        if (terms.every(term => words.includes(term))) matches.push({ tab, row });
      }
    }
    visible(this._clear, !!this._search.value);
    this._sectionTitle.setText(query ? 'Search results' : active.label);
    this._sectionDescription.setText(query ? (matches.length ? matches.length + ' matching settings' : 'No matches. Try a shorter name or clear the search.') : active.description);
    for (const { id, ctrl } of this._tabButtons) ctrl.setActive(!query && active.id === id);
    const top = this._sectionDescription.y + this._sectionDescription.height + 8;
    scroll.setPosition(CONTENT_X + 5, top);
    scroll.setSize(this.width - CONTENT_X - 18, this.height - FOOTER - top - 7);
    this._contentDecor?.destroy();
    const g = this._contentDecor = new Graphics();
    scroll.content.addChildAt(g, 0);
    scroll.beginBulkUpdate();
    for (const c of this._tabContent) c.dispose();
    this._tabContent = [];
    const w = scroll.contentWidth;
    const compact = w < 640;
    let bottom = 0;
    if (query) {
      const lane = Math.min(150, w - 325);
      for (const { tab, row } of matches) {
        if (lane >= 100) {
          this._addControl(new FolioButton(tab.label + '  ›', lane - 12, () => this._showTab(tab.id), { plain: true, hue: GOLD }), 2, bottom + 6);
          bottom += this._row(row, lane + 8, bottom, w - lane - 20);
        } else bottom += this._row(row, 10, bottom, w - 22);
      }
    } else {
      const col = compact ? w : Math.floor(w / 2);
      for (let i = 0; i < 2; i++) {
        const rows = active.rows.filter(row => row.group === i);
        const x = 12 + (compact ? 0 : i * col);
        let y = compact && i ? bottom + 12 : 0;
        if (!rows.length && !(i && active.id === 'voice')) continue;
        const heading = this._addControl(caption(active.columns[i], 16, GOLD, { font: SERIF }), x, y + 7);
        rule(g, x, y + 33, x + col - 24);
        diamond(g, x + col - 26, y + 33, 2);
        y += Math.max(39, heading.height + 17);
        for (const row of rows) y += this._row(row, x, y, col - 24);
        if (active.id === 'graphics' && i === 1) y += this._advisor(x, y, col - 24);
        if (active.id === 'voice' && i === 1) {
          this._voice(x, y, col - 24);
          y += 180;
        }
        bottom = Math.max(bottom, y);
      }
      if (!compact) g.moveTo(col, 5).lineTo(col, bottom).stroke({ color: BRASS, alpha: .23, width: 1 });
      if (active.note) {
        const note = this._addControl(caption(active.note, 12, MUTED, { maxWidth: w - 30 }), 12, bottom + 14);
        bottom += note.height + 24;
      }
    }
    scroll.endBulkUpdate();
    scroll.setContentHeight(bottom + 5);
    scroll.scrollTo(pos);
  }

  _row(row, x, y, width) {
    const { label, path, kind } = row;
    const toggle = kind === 'toggle';
    const picker = kind === 'picker';
    const raw = profile.get(path);
    const lane = Math.min(156, Math.floor(width * .51));
    const name = caption(label, 13, 0xe1e0d4, { maxWidth: width - (toggle ? 32 : lane + 8) });
    const height = Math.max(39, name.height + 12);
    this._addControl(name, x, y + (height - name.height) / 2);
    rule(this._contentDecor, x, y + height - 1, x + width, 0x96a890, .14);
    if (toggle) {
      const cb = this._addControl(new SettingCheckbox({ checked: !!raw, size: 18 }), x + width - 21, y + (height - 18) / 2);
      cb.onToggle = value => this._save(row, value);
      name.acceptMouseInput = true;
      name.onClick = () => cb.onClick();
    } else if (picker) {
      const values = row.options.map(o => typeof o === 'object' ? o : { value: o, label: String(o) });
      let idx = Math.max(0, values.findIndex(o => o.value === raw));
      const button = new FolioButton(values[idx].label + '  ›', lane, () => {
        idx = (idx + 1) % values.length;
        this._save(row, values[idx].value);
        button.setLabel(values[idx].label + '  ›');
      }, { hue: GOLD });
      this._addControl(button, x + width - lane, y + (height - 26) / 2);
    } else {
      const range = row.range;
      const { min = 0, max = 1, step = 0 } = range;
      const value = Number(raw ?? range.default ?? min);
      const readout = caption(valueText(value, range), 12, JADE, { fontWeight: 600 });
      const slide = new Slider(lane - 52, (value - min) / (max - min), v => {
        let next = min + v * (max - min);
        if (step > 0) next = Math.round(next / step) * step;
        next = Math.max(min, Math.min(max, Number(next.toFixed(range.integer ? 0 : 4))));
        this._save(row, next);
        readout.setText(valueText(next, range));
        readout.setPosition(x + width - readout.width, readout.y);
      });
      this._addControl(slide, x + width - lane, y + (height - slide.height) / 2);
      this._addControl(readout, x + width - readout.width, y + (height - readout.height) / 2);
    }
    return height;
  }

  _save(row, value) {
    if (profile.get(row.path) === value) return;
    if (this._lastChange?.path !== row.path) this._lastChange = { path: row.path, value: profile.get(row.path) };
    profile.set(row.path, value);
    this._status.setText('Saved  ·  ' + row.label);
    if (this._status.width > this.width - 210) this._status.setText('Change saved');
    visible(this._undo, true);
  }

  _undoLast() {
    if (!this._lastChange) return;
    const { path, value } = this._lastChange;
    this._lastChange = null;
    profile.set(path, value);
    visible(this._undo, false);
    this._status.setText('Previous value restored');
    this._render(this._search.value.trim(), true);
  }

  _advisor(x, y, width) {
    let recommendation;
    const result = caption('Uses recent gameplay frames.', 12, MUTED, { maxWidth: width });
    const measure = new FolioButton('Measure', 100, () => {
      const keys = ['graphics.effectsQuality', 'graphics.dynamicResolution', 'graphics.dynamicResolutionMin',
        'graphics.weatherDensity', 'experimental.enableShadows', 'experimental.shadowsStatics'];
      recommendation = recommendGraphicsSettings(clientPerformanceGovernor.snapshot(),
        Object.fromEntries(keys.map(key => [key, profile.get(key)])));
      result.setText(recommendation.ready
        ? recommendation.preset + ' · p95 ' + recommendation.p95Ms.toFixed(1) + ' ms · ' + recommendation.changes.length + ' changes'
        : recommendation.reason);
    });
    this._addControl(measure, x, y + 12);
    this._addControl(new FolioButton('Apply recommendation', width - 109, () => {
      if (!recommendation?.ready) { result.setText('Measure frame times first.'); return; }
      for (const { key, value } of recommendation.changes) profile.set(key, value);
      this._status.setText(recommendation.preset + ' applied');
      this._lastChange = null;
      visible(this._undo, false);
      this._render('', true);
    }, { hue: JADE }), x + 109, y + 12);
    this._addControl(result, x, y + 46);
    return 102;
  }

  async _voice(x, y, width) {
    const generation = this._renderId;
    const info = this._addControl(caption('Loading voices…', 13, MUTED, { maxWidth: width }), x, y + 7);
    try {
      const [{ Combobox }, { voiceChat }] = await Promise.all([import('../controls/combobox.js'), import('../../managers/voice-chat.js')]);
      if (generation !== this._renderId) return;
      const names = voiceChat.voiceNames?.() ?? [];
      if (!names.length) { info.setText('No speech voices available.'); return; }
      info.setText('Voice');
      this._addControl(new Combobox({ values: names, width, height: 26, value: profile.get('voice.ttsVoice') ?? names[0],
        onChange: value => this._save({ label: 'Voice', path: 'voice.ttsVoice' }, value) }), x, y + 34);
    } catch { if (generation === this._renderId) info.setText('No speech voices available.'); }
  }
}

// Data for both the category view and global search. Each setting belongs
// to one of the two named groups, regardless of available screen width.
export function optionsCatalog() {
  const tabs = [];
  let tab;
  function category(id, label, description, columns) {
    tab = { id, label, description, columns, rows: [] };
    tabs.push(tab);
  }
  function toggle(label, path, group = 0) { tab.rows.push({ kind: 'toggle', label, path, group }); }
  function slider(label, path, group = 0, range = {}) { tab.rows.push({ kind: 'slider', label, path, group, range }); }
  function picker(label, path, options, group = 0) { tab.rows.push({ kind: 'picker', label, path, options, group }); }

  category('audio', 'Audio', 'Volume, music and positional sound.', ['Volume & playback', 'Sound behaviour']);
  slider('Master volume', 'audio.master');
  slider('SFX volume', 'audio.sfx');
  slider('Music volume', 'audio.music');
  // Audit #41 deferred (client P2 #18) — ambient layer (forest/water
  // loops, weather rain) was a profile default with no slider; users
  // couldn't tune it.
  slider('Ambient volume', 'audio.ambient');
  slider('Footsteps', 'audio.footsteps');
  toggle('Combat music', 'audio.combatMusic');
  toggle('Login music', 'audio.loginMusic');
  toggle('Login music — repeat', 'audio.loginMusicLoop');
  toggle('Read NPC speech aloud (TTS)', 'tts.speech');

  toggle('Play sound in the background', 'audio.reproduceSoundsInBackground', 1);
  toggle('Footstep sounds enabled', 'audio.footstepSfx', 1);
  toggle('3D positional SFX', 'audio.enableSfx3d', 1);
  toggle('Environmental sound', 'audio.environment', 1);
  toggle('Adaptive score accents', 'audio.adaptiveScore', 1);
  toggle('Music volume follows master', 'audio.musicVolumeFollowsMaster', 1);
  slider('UI effects volume', 'audio.ui', 1);
  toggle('Mute when window loses focus', 'audio.muteOnBlur', 1);

  category('gameplay', 'Gameplay', 'Movement, feedback and world interaction.', ['Movement & feedback', 'World interaction']);
  toggle('Always run', 'gameplay.alwaysRun');
  toggle('Show health bar above mobs','gameplay.showHealthOverhead');
  toggle('Show damage numbers', 'gameplay.showDamageNumbers');
  toggle('Auto-loot adjacent corpses','gameplay.autoLoot');
  toggle('Smooth movement', 'gameplay.smoothMovement');
  toggle('Click-to-walk', 'gameplay.clickToWalk');
  toggle('Confirm criminal action', 'gameplay.queryCriminalAction');
  toggle('Auto-stack picked items', 'gameplay.autoStack');
  toggle('Show party overhead text', 'gameplay.partyOverhead');

  toggle('Hold Shift to split a stack', 'experimental.holdShiftToSplitStack', 1);
  toggle('Hold Tab to toggle war-mode', 'experimental.holdDownKeyTab', 1);
  toggle('Sallos easy-grab (single click)','experimental.sallosEasyGrab', 1);
  toggle('Show house interior content', 'gameplay.showHouseContent', 1);
  toggle('Enable cave borders', 'ui.enableCaveBorder', 1);
  toggle('Convert trees to stumps', 'ui.treeToStumps', 1);
  toggle('Smooth door swing', 'ui.smoothDoors', 1);
  toggle('Auto-open doors on bump', 'gameplay.autoOpenDoors', 1);
  toggle('Hide vegetation', 'ui.hideVegetation', 1);

  category('graphics', 'Graphics', 'Rendering quality, lighting and interface scale.', ['Display & effects', 'Lighting & advanced']);
  picker('Atmosphere', 'graphics.atmosphereProfile', [
    { label: 'Automatic', value: 'auto' }, { label: 'Classic', value: 'classic' },
    { label: 'Enhanced', value: 'enhanced' }, { label: 'Cinematic', value: 'cinematic' },
  ]);
  toggle('Environmental details', 'graphics.localAtmosphere');
  toggle('Enhanced 2D (Alt+Shift+2)', 'video.enhanced2D');
  slider('Light intensity', 'graphics.lightOverlay');
  slider('Default zoom', 'graphics.defaultZoom', 0, { min: 0.5, max: 3, step: 0.05 });
  // Audit #40 client P1 #6 — tooltip-manager reads `tooltips.delayMs`
  // not `graphics.tooltipDelay`; unify so the Graphics-tab slider
  // is no longer dead.
  slider('Tooltip delay', 'tooltips.delayMs', 0, { min: 0, max: 2000, step: 50, integer: true });
  toggle('Show FPS', 'ui.showFps');
  toggle('Pixelated scaling', 'graphics.nearestSampling');
  toggle('Foliage transparency', 'graphics.foliageTrans');
  toggle('Circle of transparency', 'graphics.circleTrans');
  toggle('Hide statics under roof', 'graphics.hideUnderRoof');
  toggle('Animated water', 'graphics.animatedWater');
  toggle('Weather (rain/snow)', 'graphics.weatherFx');
  slider('Water intensity', 'graphics.waterIntensity', 0, { min: 0, max: 2, step: 0.1 });
  slider('Weather density', 'graphics.weatherDensity', 0, { min: 0, max: 2, step: 0.1 });
  toggle('No-flicker effects', 'graphics.noFlicker');
  slider('Interface scale', 'ui.scale', 0, { min: 0.75, max: 2, step: 0.05 });
  toggle('Compact side panels', 'ui.compactSidePanels');
  toggle('Hide empty side panels', 'ui.autoHideEmptyPanels');
  slider('Gump snap threshold', 'ui.gumpSnapThreshold', 0, { min: 0, max: 64, step: 1, integer: true });
  toggle('Lock key gumps', 'ui.lockKeyGumps');

  toggle('Enable shadows', 'experimental.enableShadows', 1);
  toggle('Statics cast shadows', 'experimental.shadowsStatics', 1);
  toggle('Black & white when dead', 'graphics.blackWhiteOnDeath', 1);
  toggle('Show death banner', 'graphics.enableDeathScreen', 1);
  toggle('Highlight game objects', 'experimental.highlightGameObjects', 1);
  toggle('Custom light override', 'light.custom', 1);
  slider('Light override level', 'light.level', 1, { min: 0, max: 30, step: 1, integer: true });
  picker('Light override mode', 'light.type',
    [{ label: 'Absolute', value: 0 }, { label: 'Minimum', value: 1 }], 1);
  toggle('Day / night cycle', 'light.dayNightCycle', 1);
  toggle('Dark dungeons', 'light.useDarkNights', 1);
  toggle('Alternative light palette', 'graphics.useAlternativeLights', 1);
  picker('Circle of transparency', 'ui.circleOfTransparencyType',
    [{ label: 'Off', value: 0 }, { label: 'Hard', value: 1 }, { label: 'Soft', value: 2 }], 1);
  slider('CoT radius', 'ui.circleOfTransparencyRadius', 1, { min: 2, max: 20, step: 1, integer: true });
  toggle('No color out-of-range', 'graphics.noColorObjectsOutOfRange', 1);
  picker('Field graphics', 'ui.fieldsType',
    [{ label: 'Classic', value: 'classic' }, { label: 'Static', value: 'static' }, { label: 'Animated', value: 'animated' }], 1);
  picker('Effects quality', 'graphics.effectsQuality',
    [{ label: 'Automatic', value: 'auto' }, { label: 'Low GPU', value: 'low' }, { label: 'High', value: 'high' }], 1);
  toggle('Dynamic render resolution', 'graphics.dynamicResolution', 1);
  slider('Minimum render scale', 'graphics.dynamicResolutionMin', 1, { min: 0.5, max: 1, step: 0.05 });
  picker('Renderer (restart required)', 'graphics.renderer',
    [{ label: 'WebGL2 (compatible)', value: 'webgl' }, { label: 'WebGPU (experimental)', value: 'webgpu' }], 1);

  category('input', 'Input', 'Mouse, keyboard and drag-selection behaviour.', ['Mouse & keyboard', 'Drag & selection']);
  tab.note = 'Your macros take priority over the 2D / 3D shortcut.';
  picker('Switch 2D / 3D view', 'input.viewHotkey', VIEW_HOTKEYS);
  toggle('Use mouse-wheel zoom', 'input.mouseWheelZoom');
  toggle('Right-click moves', 'input.rightClickMoves');
  toggle('Drag with left + alt', 'input.dragWithAlt');
  toggle('Auto-walk to clicked tile', 'input.autoWalk');
  slider('Drag pixel threshold', 'input.dragThreshold', 0, { min: 1, max: 20, step: 1, integer: true });
  // Audit #46 P2 — KeyRepeat + MouseSensitivity + Shift-context.
  slider('Key repeat delay (ms)', 'input.keyRepeatDelayMs', 0, { min: 100, max: 1000, step: 25, integer: true });
  slider('Key repeat interval (ms)', 'input.keyRepeatIntervalMs', 0, { min: 20, max: 250, step: 5, integer: true });
  slider('Mouse sensitivity', 'input.mouseSensitivity', 0, { min: 0.25, max: 3, step: 0.05 });
  toggle('Hold Shift for context', 'input.holdShiftForContext', 1);
  toggle('Alt closes anchored', 'input.holdDownKeyAltToCloseAnchored', 1);
  // Audit #46 P2 — DragSelect controls (binds to dragSelect.* block).
  toggle('Enable drag-select', 'dragSelect.enabled', 1);
  picker('Drag-select modifier', 'dragSelect.modifierKey',
    [{ label: 'Ctrl', value: 'ctrl' }, { label: 'Shift', value: 'shift' }, { label: 'Alt', value: 'alt' }], 1);
  toggle('Humanoids only', 'dragSelect.humanoidsOnly', 1);
  toggle('Hostile only', 'dragSelect.hostileOnly', 1);
  toggle('Open as healthbar anchor', 'dragSelect.asAnchor', 1);

  category('combat', 'Combat', 'Targeting, health feedback and combat presentation.', ['Combat feedback', 'Targeting & health bars']);
  toggle('Auto-target last attacker', 'combat.autoTarget');
  toggle('Queue spells (chain cast)', 'combat.queueSpells');
  toggle('Auto re-target on miss', 'combat.autoRetarget');
  toggle('Show spell hue on cursor', 'combat.spellHueCursor');
  toggle('Confirm friendly fire', 'combat.friendlyFire');
  toggle('Open corpse on dbl-click', 'corpse.autoOpen');
  toggle('Highlight current target', 'combat.highlightTarget');
  toggle('Show buff icons', 'combat.buffIcons');
  slider('Auto-target range (tiles)', 'combat.autoTargetRange', 0, { min: 1, max: 18, step: 1, integer: true });
  toggle('Show buff timers', 'combat.buffBarTime');
  toggle('Show DPS meter', 'combat.showDps');
  toggle('Old bandage self macro', 'combat.bandageSelfOld');

  picker('Mob HP display', 'ui.mobileHPType',
    [{ label: 'None', value: 'none' }, { label: '%', value: 'percent' },
     { label: 'Line', value: 'line' }, { label: 'Both', value: 'both' }], 1);
  picker('Show HP when', 'ui.mobileHPShowWhen',
    [{ label: 'Always', value: 'always' }, { label: 'Damaged', value: 'damaged' }, { label: 'Low', value: 'low' }], 1);
  slider('Auto-open corpse range', 'corpse.autoOpenRange', 1, { min: 1, max: 5, step: 1, integer: true });
  toggle('Skip empty corpses', 'corpse.skipEmpty', 1);
  toggle('Skip innocent loot', 'corpse.skipInnocent', 1);
  toggle('Use grid-loot for corpses', 'corpse.gridLoot', 1);
  toggle('Highlight poisoned mobs', 'ui.highlightPoisoned', 1);
  toggle('Highlight paralyzed mobs', 'ui.highlightParalyzed', 1);
  toggle('Highlight invulnerable mobs','ui.highlightInvulnerable', 1);
  // Audit rev.9 P2 #3 — CUO `Profile.cs::PartyAuraColor` + `SpellFormat`.
  picker('Party aura color', 'combat.partyAuraColor',
    [{ label: 'Cyan', value: 0x0058 }, { label: 'Green', value: 0x0044 },
     { label: 'Magenta', value: 0x0057 }, { label: 'Gold', value: 0x0035 }], 1);
  picker('Spell-cast text format', 'combat.spellFormat',
    [{ label: '"<name>"',     value: 'name' },
     { label: '"In Vas Ort"',  value: 'powerwords' },
     { label: '"<name> (<pw>)"', value: 'both' }], 1);
  toggle('Show invulnerable tag', 'combat.invulnerableTag', 1);
  toggle('Confirm beneficial criminal','gameplay.queryBeneficialCriminalAction', 1);

  category('chat', 'Chat & journal', 'Messages, overhead speech and journal display.', ['Chat display', 'Journal & overhead']);
  toggle('Use unicode speech', 'chat.unicode');
  toggle('Activate chat on Enter', 'chat.activateChatAfterEnter');
  toggle('Show whisper/yell buttons', 'chat.chatAdditionalButtons');
  toggle('Mute global chat', 'chat.muteGlobal');
  toggle('Auto-scroll journal', 'chat.autoScrollJournal');
  toggle('Scale message display time', 'chat.scaleSpeechDelay');
  slider('Chat background opacity', 'chat.chatBackgroundOpacity');
  slider('Speech display time (ms)', 'chat.speechDelayMs', 0, { min: 1000, max: 12000, step: 250, integer: true });
  picker('Chat font', 'chat.chatFont',
    [0, 1, 2, 3, 4, 5, 6, 7].map((n) => ({ label: `Font ${n}`, value: n })));

  const huePalette = [
    { label: 'Speech (default)', value: 0x03B2 },
    { label: 'Whisper grey',     value: 0x0033 },
    { label: 'Emote yellow',     value: 0x0040 },
    { label: 'Yell red',         value: 0x0026 },
    { label: 'Party green',      value: 0x0044 },
    { label: 'Alliance magenta', value: 0x0057 },
    { label: 'Guild gold',       value: 0x0044 },
  ];
  picker('Speech hue', 'chat.speechHue',   huePalette, 1);
  picker('Whisper hue', 'chat.whisperHue',  huePalette, 1);
  picker('Emote hue', 'chat.emoteHue',    huePalette, 1);
  picker('Yell hue', 'chat.yellHue',     huePalette, 1);
  picker('Party hue', 'chat.partyHue',    huePalette, 1);
  picker('Alliance hue', 'chat.allianceHue', huePalette, 1);
  picker('Guild hue', 'chat.guildHue',    huePalette, 1);
  picker('System hue', 'chat.systemHue',   huePalette, 1);
  // Audit rev.4 P2 — notoriety hues. CUO `Profile.cs` ships ~12
  // colour fields keyed to NotorietyFlag values; we expose them in
  // the chat tab so the user can tune the name-overhead + healthbar
  // tinting without diving into options JSON. Tied to the
  // `notoriety.*` defaults block.
  const notoPalette = [
    { label: 'Cream',       value: 0x0059 },
    { label: 'Green',       value: 0x003F },
    { label: 'Grey',        value: 0x03B2 },
    { label: 'Orange',      value: 0x0026 },
    { label: 'Red',         value: 0x0021 },
    { label: 'Yellow gold', value: 0x0035 },
    { label: 'Tan',         value: 0x0033 },
    { label: 'Lime',        value: 0x0044 },
    { label: 'Magenta',     value: 0x0057 },
    { label: 'Ice blue',    value: 0x0142 },
  ];
  picker('Innocent hue', 'notoriety.innocentHue',  notoPalette, 1);
  picker('Friend hue', 'notoriety.friendHue',    notoPalette, 1);
  picker('Gray hue', 'notoriety.grayHue',      notoPalette, 1);
  picker('Enemy hue', 'notoriety.enemyHue',     notoPalette, 1);
  picker('Murderer hue', 'notoriety.murdererHue',  notoPalette, 1);
  picker('Invul hue', 'notoriety.invulHue',     notoPalette, 1);
  picker('Poison hue', 'notoriety.poisonHue',    notoPalette, 1);
  picker('Paralyzed hue', 'notoriety.paralyzedHue', notoPalette, 1);
  // Audit rev.9 P2 #3 — beneficial / harmful action hues + canAttack tint.
  picker('Beneficial hue', 'notoriety.beneficialHue', notoPalette, 1);
  picker('Harmful hue', 'notoriety.harmfulHue',   notoPalette, 1);
  picker('Can-attack hue', 'notoriety.canAttackHue', notoPalette, 1);

  category('tooltips', 'Tooltips', 'Object information, comparison and login helpers.', ['Tooltip presentation', 'Journal & login']);
  toggle('Enable tooltips', 'tooltips.enabled');
  toggle('Tooltips on items', 'tooltips.items');
  toggle('Tooltips on mobs', 'tooltips.mobs');
  toggle('Tooltips on corpses', 'tooltips.corpses');
  toggle('Show OPL in chat', 'tooltips.echoToChat');
  slider('Tooltip delay (ms)', 'tooltips.delayMs', 0, { min: 0, max: 2000, step: 50, integer: true });
  slider('Max width (px)', 'tooltips.width', 0, { min: 120, max: 520, step: 10, integer: true });
  slider('Font size (px)', 'tooltips.fontSize', 0, { min: 8, max: 24, step: 1, integer: true });
  toggle('Color resists by element', 'tooltips.colorResists');
  toggle('Highlight artifacts in gold','tooltips.colorArtifact');
  toggle('Hold Alt to show tooltips', 'tooltips.holdAltToShow');
  toggle('Compare with equipped item', 'tooltips.compareEquipped');

  slider('Background opacity', 'tooltips.backgroundOpacity', 1);
  picker('Text hue', 'tooltips.textHue',
    [{ label: 'White',   value: 0xFFFF },
     { label: 'Cream',   value: 0x0481 },
     { label: 'Yellow',  value: 0x0099 },
     { label: 'Cyan',    value: 0x0058 }], 1);
  // Audit #46 P2 — journal + login prefs (small misc block).
  toggle('Journal: save to file', 'journalPrefs.saveToFile', 1);
  toggle('Journal: dark mode', 'journalPrefs.darkMode', 1);
  toggle('Journal: hide timestamps', 'journalPrefs.hideTimestamps', 1);
  toggle('AutoLogin enabled', 'login.autoLogin', 1);
  toggle('Auto-reconnect on disconnect','login.autoReconnect', 1);
  slider('Reconnect interval (ms)', 'login.reconnectIntervalMs', 1, { min: 1000, max: 30000, step: 500, integer: true });
  slider('Reconnect max tries', 'login.reconnectMaxTries', 1, { min: 1, max: 60, step: 1, integer: true });

  category('cont', 'Containers', 'Backpack layout, item handling and limits.', ['Container behaviour', 'Layout & limits']);
  // Audit #40 client P1 #6 — `container-gump.js` reads `ui.containerScale`
  // (the canonical CUO key). Was: slider wrote to `containers.scale`
  // → user dragged the slider and nothing happened.
  slider('Container scale', 'ui.containerScale', 0, { min: 0.5, max: 2, step: 0.05 });
  toggle('Double-click to loot to pack', 'ui.doubleClickToLootInsideContainers');
  toggle('Auto-stack on drop', 'containers.autoStack');
  picker('Grid-loot mode', 'containers.gridLoot',
    [{ label: 'Off', value: 'none' }, { label: 'Grid', value: 'grid' }, { label: 'Both', value: 'both' }]);
  toggle('Always pin backpack', 'containers.pinBackpack');
  toggle('Show item counts', 'containers.showCounts');
  toggle('Open last container at slot','containers.restorePos');
  toggle('Confirm dropping gold', 'containers.confirmGoldDrop');
  toggle('Hide empty containers', 'containers.hideEmpty');
  slider('Drop snap radius (px)', 'containers.dropRadius', 0, { min: 0, max: 64, step: 1, integer: true });

  picker('Container layout', 'containers.layoutMode',
    [{ label: 'Classic', value: 'classic' }, { label: 'Grid', value: 'grid' }], 1);
  picker('Backpack style', 'ui.backpackStyle',
    [{ label: 'Classic', value: 'classic' }, { label: 'Flat', value: 'flat' }, { label: 'Small', value: 'small' }], 1);
  toggle('Large container gumps', 'ui.useLargeContainerGumps', 1);
  toggle('Scale items inside', 'ui.scaleItemsInsideContainers', 1);
  toggle('Per-container open position','ui.overrideContainerLocation', 1);
  toggle('Drop preserves slot offset', 'ui.relativeDragAndDropItems', 1);
  slider('Gold confirm threshold', 'containers.confirmGoldThreshold', 1, { min: 0, max: 100000, step: 1000, integer: true });
  // Audit rev.9 P2 #3 — CUO `Profile.cs::HideZoomGump` /
  // `RestrictMaxContainerOpened`.
  toggle('Hide container zoom button', 'ui.hideZoomGump', 1);
  slider('Max open containers', 'ui.restrictMaxContainerOpened', 1, { min: 1, max: 30, step: 1, integer: true });
  picker('Open position mode', 'ui.overrideContainerLocationSetting',
    [{ label: 'Default', value: 'default' }, { label: 'Backpack', value: 'nearBackpack' },
     { label: 'Cascade', value: 'cascade' }, { label: 'Remember', value: 'remember' }], 1);
  picker('Container hue', 'ui.hueContainerGumps',
    [{ label: 'None', value: 0 }, { label: 'Green', value: 0x0044 },
     { label: 'Gold', value: 0x0035 }, { label: 'Blue', value: 0x0142 },
     { label: 'Red', value: 0x0021 }], 1);

  category('counters', 'Counter bar', 'Tracked items, grid size and refresh behaviour.', ['Counter display', 'Grid behaviour']);
  toggle('Show counter bar', 'counters.enabled');
  toggle('Auto-count from backpack', 'counters.autoCount');
  toggle('Show item icon', 'counters.icon');
  toggle('Show numeric count', 'counters.count');
  slider('Highlight threshold', 'counters.highlightAmount', 0, { min: 0, max: 100, step: 1, integer: true });
  slider('Bar opacity', 'counters.opacity');
  slider('Cell size (px)', 'counters.cellSize', 0, { min: 20, max: 80, step: 1, integer: true });
  slider('Refresh interval (ms)', 'counters.refreshMs', 0, { min: 100, max: 5000, step: 100, integer: true });
  // Audit rev.9 P2 #3 — counter rows / cols + sound-on-use.
  slider('Counter rows', 'counters.rows', 1, { min: 1, max: 6, step: 1, integer: true });
  slider('Counter cols', 'counters.cols', 1, { min: 1, max: 12, step: 1, integer: true });
  toggle('Beep when slot drained', 'counters.highlightOnUse', 1);
  toggle('Hide slot when empty', 'counters.hideEmpty', 1);
  tab.note = 'Drag items into the bar to track. Right-click a slot to clear.';

  category('world', 'World map', 'Map markers, party information and overlays.', ['Map behaviour', 'Markers & overlays']);
  toggle('Show worldmap on login', 'worldmap.showOnLogin');
  toggle('Show coordinates', 'worldmap.showCoordinates');
  toggle('Show party blips', 'worldmap.showParty');
  toggle('Show guild blips', 'worldmap.showGuild');
  toggle('Fog of war', 'worldmap.fogOfWar');
  toggle('Show user markers', 'worldmap.userMarkers');
  toggle('Auto-pan to player', 'worldmap.autoPan');
  slider('Default zoom', 'worldmap.zoom', 0, { min: 0.5, max: 4, step: 0.05 });
  slider('Marker size (px)', 'worldmap.markerSize', 0, { min: 4, max: 24, step: 1, integer: true });

  toggle('Show mobiles on map', 'ui.worldMapShowMobiles', 1);
  toggle('Positional target on map', 'ui.worldMapAllowPositionalTarget', 1);
  // Audit rev.9 P2 #3 — CUO `Profile.cs::WorldMapShowGroupBar` +
  // `WorldMapShowGridIfZoomed` + `WorldMapShowPartyMembers`.
  toggle('Show floating group bar', 'worldmap.showGroupBar', 1);
  toggle('Show grid when zoomed', 'worldmap.showGridIfZoomed', 1);
  toggle('Show party member names', 'worldmap.showPartyNames', 1);
  toggle('Show sextant coords', 'ui.worldMapShowSextant', 1);
  toggle('Show mouse coords', 'ui.worldMapShowMouseCoordinates', 1);
  toggle('Show multis / houses', 'ui.worldMapShowMultis', 1);
  toggle('Show hidden markers', 'ui.worldMapShowHiddenMarkers', 1);
  toggle('Show zone overlays', 'ui.worldMapShowZones', 1);
  tab.note = 'External markers URL — set via console:\nprofile.set("worldmap.extMarkersUrl", "https://…")';

  category('voice', 'Accessibility', 'Text-to-speech and browser voice configuration.', ['Text to speech', 'Voice engine']);
  toggle('Enable voice chat (TTS)', 'voice.ttsEnabled');
  toggle('Speak NPC dialogue', 'voice.ttsNpc');
  toggle('Speak system messages', 'voice.ttsSystem');
  toggle('Speak party chat', 'voice.ttsParty');
  slider('Speech rate (slow → fast)', 'voice.ttsRate', 0, { min: 0.5, max: 2, step: 0.05 });
  slider('Speech pitch (low → high)', 'voice.ttsPitch', 0, { min: 0.5, max: 2, step: 0.05 });
  slider('Volume', 'voice.ttsVolume');
  tab.note = 'Voices depend on your browser and operating system.';

  category('exp', 'Advanced', 'Diagnostics and experimental client features.', ['Diagnostics', 'Experimental behaviour']);
  toggle('Network stats overlay', 'debug.networkStats');
  toggle('FPS overlay', 'debug.fps');
  toggle('Render-list debug', 'debug.renderLists');
  toggle('Packet logger', 'debug.packetLog');
  toggle('Hue picker on click', 'debug.huePickerClick');
  toggle('Skip animdata animation', 'debug.skipAnimData');
  toggle('Skip lighting overlay', 'debug.skipLighting');
  toggle('Use lite atlas (low VRAM)', 'debug.liteAtlas');
  toggle('CoT radius overlay', 'debug.cotOverlay');
  toggle('Roof group overlay', 'debug.roofOverlay');
  toggle('Gump bounds overlay', 'debug.gumpBounds');
  toggle('Chunk state overlay', 'debug.chunkOverlay');
  toggle('Chunk cost heatmap', 'debug.chunkHeatmap');
  toggle('Selected tile z-depth', 'debug.zDepthOverlay');

  toggle('Cast spells by single-click', 'gameplay.castSpellsByOneClick', 1);
  toggle('Fast spells hotbar assign', 'gameplay.fastSpellsAssign', 1);
  toggle('Disable default hotkeys', 'experimental.disableDefaultHotkeys', 1);
  toggle('Disable arrow walk', 'experimental.disableArrowBtn', 1);
  toggle('Save 4:3 aspect ratio', 'experimental.saveAspectRatio', 1);
  toggle('Reduce FPS when inactive', 'ui.reduceFPSWhenInactive', 1);
  toggle('Use standard skills gump', 'experimental.useStandardSkillsGump', 1);
  toggle('Worker pathfinding', 'experimental.workerPathfinding', 1);
  toggle('Force Unicode journal', 'experimental.forceUnicodeJournal', 1);
  toggle('Ignore alliance messages', 'experimental.ignoreAllianceMessages', 1);
  toggle('Ignore guild messages', 'experimental.ignoreGuildMessages', 1);
  toggle('Reduced UI motion', 'ui.reducedMotion', 1);
  toggle('High contrast focus', 'ui.highContrast', 1);
  toggle('Gamepad UI navigation', 'ui.gamepadNavigation', 1);
  slider('Minimum UI text (px)', 'ui.minTextPx', 1, { min: 8, max: 18, step: 1, integer: true });
  tab.note = 'Experimental — refresh page after toggling. Contact the shard for support.';

  return tabs;
}
