// Palette for the standard 0xD7 house editor. Only a negotiated NodeUO
// connection gets the additional history, clipboard and template shelves.
import { Graphics } from 'pixi.js';
import { WindowGump } from './window-gump.js';
import { ItemPic } from '../controls/item-pic.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { Control } from '../control.js';
import { HouseCustomState, houseCustomization as editor } from '../../managers/house-customization-manager.js';
import { assets } from '../../assets/asset-manager.js';
import { bus } from '../../core/event-bus.js';
import { net } from '../../net/net-client.js';
import { buildUnicodeSpeech } from '../../net/outgoing.js';
import { BRASS, GOLD, IVORY, JADE, MUTED, caption, drawFolio,
  FolioButton, FolioInput, rule, visible } from './folio-controls.js';
import { fitHud, fitHudLabel, watchHudLayout } from './hud-frame.js';

const TABS = [
  { key: 'walls',    kind: 'wall',  label: 'Walls' },
  { key: 'doors',    kind: 'door',  label: 'Doors' },
  { key: 'floors',   kind: 'floor', label: 'Floors' },
  { key: 'stairs',   kind: 'stair', label: 'Stairs' },
  { key: 'roofs',    kind: 'roof',  label: 'Roofs' },
  { key: 'misc',     kind: 'misc',  label: 'Details' },
  { key: 'teleprts', kind: 'teleport', label: 'Teleport' },
];
const STEP = 54;
const SIDE = STEP - 4;
const COLS = 5;
const RED = 0xffac92;

// Keep the user-selected font size for long strings. The full category
// heading is also shown above the grid when selected.
function line(label, text, width) {
  label.setText(text);
  if (label.width <= width) return;
  let left = 0, right = text.length;
  while (left + 1 < right) {
    const mid = (left + right) >> 1;
    label.setText(text.slice(0, mid) + '…');
    if (label.width > width) right = mid;
    else left = mid;
  }
  label.setText(text.slice(0, left) + '…');
}

class MaterialRow extends Control {
  constructor(width, select) {
    super();
    this.setSize(width, 26);
    this._select = select;
    this._frame = this.node.addChild(new Graphics());
    this._lbl = this.add(caption('', 13));
  }
  bind(category, active) {
    this.category = category;
    this.active = active;
    const material = category.comment?.replace(/ (?:Standard )?Walls$/i, '');
    line(this._lbl, material || `Category ${category.category}`, this.width - 16);
    this._lbl.setPosition(9, Math.round((this.height - this._lbl.height) / 2));
    this._draw();
  }
  _draw() {
    if (this._frame.destroyed) return;
    const g = this._frame.clear();
    if (this.active || this._hover) g.roundRect(0, 1, this.width, 24, 3).fill(this.active ? 0x22443f : 0x26373a);
    if (this.active) g.rect(1, 4, 3, 18).fill(JADE);
    this._lbl.setHue(this.active ? 0xaff3db : this._hover ? GOLD : IVORY);
  }
  onMouseEnter() { this._hover = true; this._draw(); }
  onMouseLeave() { this._hover = false; this._draw(); }
  onClick(button = 0) { if (button === 0) this._select(this.category); }
}

// The stairs table contains both single statics (AddItem) and multi IDs
// (AddStair). A multi ID is not a static art ID. Show its first actual step.
function pieceFor(id, kind) {
  if (kind !== 'stair') return { id, kind, art: id };
  if (id < 7600 || id > 7675) return { id, kind: 'item', art: id };
  const art = assets.multiTiles(id)?.find(tile => tile.id > 1)?.id;
  return { id, kind, art: art ?? id, direction: ['N', 'E', 'S', 'W'][id % 4] };
}

class PieceTile extends Control {
  constructor(piece) {
    super();
    this.setSize(SIDE, SIDE);
    this._frame = this.node.addChild(new Graphics());
    // Some original wall art is more than twice as high as its cell.
    this._pic = this.add(new ItemPic(piece.art, { maxWidth: SIDE - 8, maxHeight: SIDE - 8 }));
    this._pic.setPosition(4, 4);
    this._pic.acceptMouseInput = false;
    this._direction = this.add(caption('', 11, GOLD, { fontWeight: 700, stroke: true }));
    this._direction.setPosition(36, 1);
  }
  bind(piece, styleName) {
    this.piece = piece;
    this.styleName = styleName;
    this._pic.setItemId(piece.art);
    this._direction.setText(piece.direction ?? '');
    this.draw();
  }
  draw() {
    if (this._frame.destroyed) return;
    const active = editor.state === HouseCustomState.Editing && !editor.target
      && editor.brush === this.piece.id && editor.brushKind === this.piece.kind;
    const g = this._frame.clear().roundRect(.5, .5, SIDE - 1, SIDE - 1, 4)
      .fill(active ? 0x234a44 : this._hover ? 0x314246 : 0x1b2b30)
      .stroke({ width: 1, color: active ? JADE : this._hover ? GOLD : 0x405257 });
    rule(g, 6, 2, SIDE - 6, IVORY, .11);
    if (active) g.poly([2, 2, 12, 2, 2, 12]).fill(JADE);
  }
  onMouseEnter() { this._hover = true; this.draw(); }
  onMouseLeave() { this._hover = false; this.draw(); }
  onClick(button = 0) {
    if (button !== 0) return;
    const { id, kind, art } = this.piece;
    editor.setBrush(id, kind, art);
  }
}

export class HouseCustomizationGump extends WindowGump {
  constructor(houseSerial) {
    const enhanced = editor.enhanced;
    const height = enhanced ? 544 : 468;
    super({ title: 'House workshop', width: 510, height, x: 16, y: 62 });
    this.houseSerial = houseSerial >>> 0;
    this.enhanced = enhanced;
    this._catRows = [];
    this._styleLabels = [];
    this._pieceTiles = [];
    this._controls = new Map();
    editor.install();
    editor.beginEdit(this.houseSerial);

    this._drawFrame();
    this._tabs = TABS.map((tab, i) => this._button(tab.key, tab.label, 16 + i * 69, 57, 64,
      () => this._setTab(tab), { plain: true, height: 28, size: 13 }));
    this._search = this.addContent(new FolioInput(178, 'Filter materials', '', 36)
      .setLayoutId('material-search'), 16, 95);
    this._search.onChange = () => {
      this._resetConfirmation();
      this._renderCategories();
    };
    this._categoryLabel = this.addContent(caption('', 14, GOLD, { fontWeight: 600 })
      .setLayoutId('selected-category'), 208, 99);
    this._catScroll = this.addContent(new ScrollArea({ width: 178, height: 216 })
      .setLayoutId('materials'), 16, 131);
    this._styleScroll = this.addContent(new ScrollArea({ width: 284, height: 216, autoHideScrollbar: true })
      .setLayoutId('pieces'), 208, 131);

    this.addContent(caption('Floor', 13, GOLD).setLayoutId('floor-caption'), 18, 365);
    this._floorBtns = [1, 2, 3, 4].map(floor => this._button('floor-' + floor, String(floor),
      58 + (floor - 1) * 34, 360, 30, () => editor.goToFloor(floor), { size: 14 }));
    this._selection = this.addContent(caption('', 13, JADE, { fontWeight: 600 })
      .setLayoutId('selection'), 208, 365);
    this._solo = this._button('solo-floor', 'Solo floor', 290, 14, 81, () => editor.toggleSoloFloor());
    this._roofDown = this._button('roof-down', '−', 335, 360, 26,
      () => editor.setRoofOffset(editor.roofOffset - 3), { size: 16 });
    this._roofUp = this._button('roof-up', '+', 366, 360, 26,
      () => editor.setRoofOffset(editor.roofOffset + 3), { size: 16 });
    this._eraser = this._button('eraser', 'Eraser', 415, 360, 78, () => editor.toggleEraser(), { size: 13 });
    if (enhanced) this._buildTools();

    this._status = this.addContent(caption('', 13, MUTED).setLayoutId('status'), 18, height - 71);
    this._button('backup', 'Backup', 16, height - 43, 69, () => {
      if (editor.backup()) this._hint('Backup requested.');
    });
    this._button('restore', 'Restore', 90, height - 43, 69,
      () => this._confirm('restore', 'Restore your last backup?', () => editor.restore()));
    this._button('sync', 'Sync', 164, height - 43, 57, () => editor.sync());
    this._button('revert', 'Revert', 226, height - 43, 64,
      () => this._confirm('revert', 'Discard changes and restore the live design?', () => editor.revert()));
    this._button('clear', 'Clear', 295, height - 43, 58,
      () => this._confirm('clear', 'Clear every component in the draft?', () => editor.clear()), { hue: RED });
    this._button('exit', 'Exit', 358, height - 43, 50, () => this.close(), { plain: true });
    this._button('commit', 'Commit', 413, height - 43, 80, () => {
      if (!enhanced) editor.commit();
      else this._confirm('commit', 'Publish this design?', () => editor.commit());
    }, { hue: JADE, size: 14 });

    this._unsub = [
      watchHudLayout(this, () => fitHud(this)),
      bus.on('house:custom-state', () => {
        if (editor.targetSerial !== this.houseSerial) this.close();
        else this._refresh();
      }),
      bus.on('house:draft-changed', () => {
        this._resetConfirmation();
        this._updateCounts();
      }),
      bus.on('house:tool-hint', ({ message, ok }) => this._hint(message, ok)),
      bus.on('house:tools-result', state => {
        this._refresh();
        const error = state.validation?.errors?.[0];
        if (!this._confirmation && !editor.target && (error || state.message)) {
          this._hint(error || state.message, state.ok);
        }
      }),
    ];
    this._setTab(TABS[0]);
    this._refresh();
    if (enhanced) editor.validate();
  }

  get type() { return 'house-customization'; }
  get positionKey() { return 'house-customization'; }

  _drawFrame() {
    const g = new Graphics();
    this.node.addChildAt(g, 1);
    drawFolio(g, this.width, this.height, 49, 77);
    // Brass roof and jade door, drawn with the rest of the window chrome.
    g.moveTo(18, 29).lineTo(31, 17).lineTo(44, 29).moveTo(22, 28)
      .lineTo(22, 39).lineTo(40, 39).lineTo(40, 28).stroke({ width: 2, color: GOLD })
      .rect(28, 29, 6, 9).fill(JADE);
    rule(g, 16, 89, 494, BRASS, .4);
    rule(g, 16, 353, 494, BRASS, .4);
    if (this.enhanced) rule(g, 16, 391, 494, BRASS, .4);
    g.moveTo(200.5, 96).lineTo(200.5, 346).stroke({ width: 1, color: BRASS, alpha: .36 });
    this._title.setTypography(19, 600);
    this._title.setPosition(53, 14);
    this._counts = this.add(caption('', 13, IVORY, { fontWeight: 600 }).setLayoutId('counts'));
    if (this.enhanced) {
      this._button('review','Review',211,14,73,()=>{
        net.send(buildUnicodeSpeech('[house review'));
        this._hint('Invite a co-owner to type [house review while standing in this house.');
      },{hue:JADE});
    }
  }

  _button(id, text, x, y, width, onClick, options) {
    const b = new FolioButton(text, width, () => {
      if (!b.enabled || editor.commitPending) return;
      if (this._confirmation !== id) this._resetConfirmation();
      onClick();
    }, options).setLayoutId(id);
    b.enabled = true;
    b.defaultLabel = text;
    this._controls.set(id, b);
    return this.addContent(b, x, y);
  }

  _enable(id, value) {
    const btn = this._controls.get(id);
    if (!btn) return;
    btn.enabled = !!value;
    btn.node.alpha = btn.enabled ? 1 : .48;
  }

  _confirm(id, text, run) {
    if (this._confirmation === id) {
      this._resetConfirmation();
      if (run()) this._hint('Waiting for the server…');
      return;
    }
    this._confirmation = id;
    const btn = this._controls.get(id);
    btn.setLabel('Confirm');
    btn.setActive(true);
    this._hint(text + ' Press Confirm to continue.', false);
    this._confirmationTimer = setTimeout(() => {
      this._resetConfirmation();
      this._refresh();
    }, 7000);
  }

  _resetConfirmation() {
    if (!this._confirmation) return;
    const btn = this._controls.get(this._confirmation);
    btn.setLabel(btn.defaultLabel);
    btn.setActive(false);
    this._confirmation = null;
    clearTimeout(this._confirmationTimer);
  }

  _buildTools() {
    this._button('undo', 'Undo', 16, 399, 55, () => editor.undo());
    this._button('redo', 'Redo', 75, 399, 55, () => editor.redo());
    this._button('validate', 'Check design', 134, 399, 98, () => editor.validate(), { hue: GOLD });
    this._copy = this._button('copy', 'Copy area', 236, 399, 82, () => editor.toggleTarget('copy'));
    this._paste = this._button('paste', 'Paste area', 322, 399, 83, () => editor.toggleTarget('paste'));
    this._button('architect','Architect',409,399,84,async ()=>{
      try {
        const { openArchitect }=await import('../architect-table.js');
        if (editor.targetSerial===this.houseSerial&&!this._architect?.open) {
          this._architect=openArchitect(editor);
        }
      } catch { this._hint('Could not open the architect. Reconnect and try again.',false); }
    },{hue:JADE});
    this._name = this.addContent(new FolioInput(192, 'Design template name', '', 40)
      .setLayoutId('template-name'), 16, 432);
    this._name.onChange = () => {
      this._resetConfirmation();
      this._templateButtons();
    };
    this._button('prev-template', '‹', 213, 433, 25, () => this._cycleTemplate(-1), { size: 18 });
    this._button('next-template', '›', 243, 433, 25, () => this._cycleTemplate(1), { size: 18 });
    this._button('save-template', 'Save design', 277, 433, 106, () => {
      const name = this._name.value.trim();
      if (this._storedTemplate()) {
        this._confirm('save-template', 'Replace the saved template?', () => editor.saveTemplate(name));
      } else editor.saveTemplate(name);
    });
    this._apply = this._button('apply-template', 'Place design', 388, 433, 105,
      () => editor.toggleTarget('template', this._name.value.trim()));
  }

  _storedTemplate() {
    return editor.toolState.templates.find(entry => entry.name === this._name.value.trim());
  }

  _templateButtons() {
    const saved = editor.toolState.templates.length > 0;
    this._enable('prev-template', saved);
    this._enable('next-template', saved);
    this._enable('save-template', this._name.value.trim());
    this._enable('apply-template', this._storedTemplate());
  }

  _cycleTemplate(step) {
    const templates = editor.toolState.templates;
    const i = templates.indexOf(this._storedTemplate());
    const next = i < 0 && step === 1 ? 0 : (Math.max(0, i) + step + templates.length) % templates.length;
    this._name.setValue(templates[next].name);
    this._hint(`Saved design ${next + 1} of ${templates.length}  ·  ${templates[next].tileCount} pieces`);
  }

  _setTab(tab) {
    this.activeTab = tab;
    this._tabs.forEach((b, i) => b.setActive(TABS[i] === tab));
    this.activeCategory = null;
    this._search.setValue('', { silent: true });
    this._renderCategories();
    if (editor.brush || editor.target || editor.state === HouseCustomState.Erasing) editor.setBrush(0);
    else this._refresh();
  }

  _renderCategories() {
    const query = this._search.value.trim().toLowerCase();
    const list = (assets.housedata?.[this.activeTab.key] ?? []).filter(category =>
      !query || [category.comment, ...category.styles.map(s => s.comment)]
        .some(name => name?.toLowerCase().includes(query)));
    if (!list.includes(this.activeCategory)) {
      this.activeCategory = list[0];
      if (editor.brush) editor.setBrush(0);
    }
    const pane = this._catScroll;
    pane.beginBulkUpdate();
    list.forEach((category, i) => {
      const row = this._catRows[i] ??= pane.add(new MaterialRow(pane.contentWidth - 3, cat => {
        this._resetConfirmation();
        if (cat !== this.activeCategory) editor.setBrush(0);
        this.activeCategory = cat;
        for (const r of this._catRows) if (r.visible) r.bind(r.category, cat === r.category);
        this._renderStyles();
      }));
      row.bind(category, category === this.activeCategory);
      row.setPosition(0, i * 26);
      visible(row, true);
    });
    for (let i = list.length; i < this._catRows.length; i++) visible(this._catRows[i], false);
    pane.setContentHeight(list.length * 26);
    pane.endBulkUpdate();
    pane.scrollTo(0);
    this._renderStyles();
  }

  _renderStyles() {
    const cat = this.activeCategory;
    const empty = assets.housedata ? 'No matching materials' : 'House art catalogue unavailable';
    line(this._categoryLabel, cat ? cat.comment || `Category ${cat.category}` : empty, 283);
    const pane = this._styleScroll;
    let labels = 0, tiles = 0, y = 0;
    pane.beginBulkUpdate();
    for (const style of cat?.styles ?? []) {
      const ids = [...new Set(style.pieces.filter(id => id > 0))];
      if (!ids.length) continue;
      const name = style.comment || cat.comment || `Style ${style.style}`;
      if (name !== cat.comment) {
        const label = this._styleLabels[labels++] ??= pane.add(caption('', 12, GOLD));
        line(label, name, pane.contentWidth - 3);
        label.setPosition(0, y);
        visible(label, true);
        y += 21;
      }
      ids.forEach((id, i) => {
        const piece = pieceFor(id, this.activeTab.kind);
        const tile = this._pieceTiles[tiles++] ??= pane.add(new PieceTile(piece));
        tile.bind(piece, name);
        tile.setPosition(1 + i % COLS * STEP, 1 + y + Math.floor(i / COLS) * STEP);
        visible(tile, true);
      });
      y += Math.ceil(ids.length / COLS) * STEP + 3;
    }
    for (let i = labels; i < this._styleLabels.length; i++) visible(this._styleLabels[i], false);
    for (let i = tiles; i < this._pieceTiles.length; i++) visible(this._pieceTiles[i], false);
    pane.setContentHeight(y);
    pane.endBulkUpdate();
    pane.scrollTo(0);
  }

  _updateCounts() {
    const here = editor.draftTiles.reduce((count, tile) => count + (editor.onCurrentFloor(tile) ? 1 : 0), 0);
    this._counts.setText(`${here} / ${editor.draftTiles.length} pieces`);
    fitHudLabel(this._counts, 377, 15, 116, 24, 'right');
  }

  _hint(message, ok = true) {
    this._status.setHue(ok ? MUTED : RED);
    line(this._status, String(message).replace(/[\r\n]/g, ' '), 474);
  }

  _refresh() {
    this._updateCounts();
    const erasing = editor.state === HouseCustomState.Erasing;
    const roof = this.activeTab.key === 'roofs';
    const target = editor.target;
    this._solo.setActive(editor.soloFloor);
    this.canCloseWithEsc = this.canCloseWithRMB = !editor.commitPending;
    this._floorBtns.forEach((b, i) => {
      visible(b, i < editor.maxFloors);
      b.setActive(i + 1 === editor.currentFloor);
    });
    for (const tile of this._pieceTiles) if (tile.visible) tile.draw();
    this._eraser.setActive(erasing);
    visible(this._roofDown, roof);
    visible(this._roofUp, roof);
    this._enable('roof-down', editor.roofOffset > -3);
    this._enable('roof-up', editor.roofOffset < 12);
    if (this.enhanced) {
      this._enable('undo', editor.toolState.history?.canUndo);
      this._enable('redo', editor.toolState.history?.canRedo);
      this._enable('paste', editor.clipboardFloor);
      this._enable('architect', editor.toolState.architect);
      this._copy.setActive(target?.mode === 'copy');
      this._paste.setActive(target?.mode === 'paste');
      this._apply.setActive(target?.mode === 'template');
      this._templateButtons();
    }
    const selection = roof ? `Roof height   ${editor.roofOffset > 0 ? '+' : ''}${editor.roofOffset}`
      : erasing ? 'Erase piece' : target ? 'Select in world'
        : editor.brush ? `${this.activeTab.label}  ·  #${editor.brush}` : 'Choose a piece';
    line(this._selection, selection, roof ? 126 : 200);
    if (this._confirmation) return;
    if (editor.commitPending) this._hint('Waiting for the server…');
    else if (erasing) this._hint('Click a tile to erase the top piece on this floor.');
    else if (target?.mode === 'copy') this._hint(target.start
      ? `From ${target.start.x}, ${target.start.y}  ·  Click the opposite corner on this floor.`
      : 'Click the first corner to copy an area on this floor.');
    else if (target?.mode === 'paste') this._hint('Click the north-west corner to paste on this floor.');
    else if (target?.mode === 'template') this._hint(`Place “${target.name}” at its north-west corner.`);
    else if (editor.brush) {
      const tile = this._pieceTiles.find(t => t.visible && t.piece.id === editor.brush);
      const what = tile?.piece.direction ? `Full staircase ${tile.piece.direction}` : tile?.styleName ?? this.activeTab.label;
      this._hint(`${what}  ·  #${editor.brush}  ·  Click a tile to place.`);
    } else this._hint('Select a piece, then click a tile in the world.');
  }

  dispose() {
    this._architect?.close();
    for (const unsub of this._unsub) unsub();
    clearTimeout(this._confirmationTimer);
    if (editor.targetSerial === this.houseSerial) editor.exit();
    super.dispose();
  }
}
