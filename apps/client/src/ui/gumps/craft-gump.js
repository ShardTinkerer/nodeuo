// CraftGump — searchable, stable recipe browser for NodeUO's crafting
// bridge. Transport remains ordinary UO system text/commands; no standard
// packet or opcode is changed. A foreign client simply uses the server's
// normal command/gump path.

import { WindowGump } from './window-gump.js';
import { Graphics } from 'pixi.js';
import { Control } from '../control.js';
import { ScrollArea } from '../controls/scroll-area.js';
import { CroppedText } from '../controls/cropped-text.js';
import { ItemPic } from '../controls/item-pic.js';
import { BRASS, GOLD, IVORY, JADE, MUTED, caption, drawFolio,
  folio, FolioButton, FolioInput, rule, visible } from './folio-controls.js';
import { calculateVirtualWindow } from '../../shared/virtual-list.js';
import { bus } from '../../core/event-bus.js';
import { assets } from '../../assets/asset-manager.js';

const ROW_H = 32;
const LIST_W = 338;
const STORAGE_FAVORITES = 'uo.craft.favorites.v1';
const STORAGE_HISTORY = 'uo.craft.history.v1';

function readJson(key, fallback) {
  try {
    const value = JSON.parse(globalThis.localStorage?.getItem?.(key) ?? 'null');
    return Array.isArray(value) ? value : fallback;
  } catch { return fallback; }
}

function writeJson(key, value) {
  try { globalThis.localStorage?.setItem?.(key, JSON.stringify(value)); } catch { /* quota/private mode */ }
}

function safeNumber(value, fallback = 0) {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function ingredientName(input) {
  if (input.name) return input.name;
  const tile = assets.tiledata?.statics?.[input.itemId]?.name?.trim();
  return tile || '0x' + (input.itemId >>> 0).toString(16);
}

// Keep full rows selectable so players can inspect locked recipes, too.
// The pool is rebound when scrolling through large server catalogues.
class RecipeRow extends Control {
  constructor(owner) {
    super();
    this.owner = owner;
    this.width = owner._scroll.contentWidth;
    this.height = ROW_H;
    this.keyboardFocusable = this.activateOnLeftClick = true;
    this.face = new Graphics();
    this.node.addChild(this.face);
    this.star = this.add(new FolioButton('☆', 28, () => owner._toggleFavorite(this.recipe),
      { plain: true, height: 28, size: 16, hue: GOLD }));
    this.star.setPosition(3, 2);
    this.name = this.add(new CroppedText('', { width: this.width - 112, height: 25, fontSize: 13, hue: IVORY }));
    this.range = this.add(caption('', 12, JADE));
  }

  bind(recipe, index) {
    const selected = this.owner._selectedRecipe === recipe;
    const favorite = this.owner._favorites.has(recipe.id);
    const canCraft = this.owner._meetsFilter(recipe);
    this.setPosition(0, index * ROW_H);
    visible(this, true);
    if (this.recipe === recipe && this.index === index && this.selected === selected && this.favorite === favorite) return;
    if (recipe !== this.recipe) {
      this.name.setText(recipe.name);
      this.name.setPosition(36, Math.floor((ROW_H - this.name._label.height) / 2));
      this.range.setText(`${recipe.min}+`);
      this.range.setHue(canCraft ? JADE : this.owner._combined ? MUTED : 0xe7a18d);
      this.range.setPosition(this.width - 9 - this.range.width, Math.floor((ROW_H - this.range.height) / 2));
    }
    this.recipe = recipe;
    this.index = index;
    this.selected = selected;
    this.favorite = favorite;
    this.star.setLabel(favorite ? '★' : '☆');
    this.paint();
  }

  paint() {
    const color = this.selected ? 0x23443f : this.hovered ? 0x25383a : this.index % 2 ? 0x132428 : 0x0f1c21;
    const g = this.face.clear().rect(0, 0, this.width, ROW_H).fill(color);
    if (this.selected) g.rect(0, 0, 3, ROW_H).fill(GOLD);
  }

  onMouseEnter() { this.hovered = true; this.paint(); }
  onMouseLeave() { this.hovered = false; this.paint(); }
  onMouseDown() { this._pressedRecipe = this.recipe; }
  onClick(button, _x, _y, event) {
    if (button === 0 && (event?.key || this._pressedRecipe === this.recipe)) this.owner._select(this.recipe);
  }
}

function buttonState(button, enabled, active = false) {
  button.enabled = button.acceptMouseInput = !!enabled;
  button.node.alpha = enabled ? 1 : .6;
  button.setActive(enabled && active);
}

export class CraftGump extends WindowGump {
  /** @param {{ net?: any, skill?: string, skillVal?: number, recipes?: Array<{id,name,skillId,min,max}> }} opts */
  constructor(opts = {}) {
    const recipes = Array.isArray(opts.recipes) ? opts.recipes : [];
    const skill = String(opts.skill ?? 'all');
    const skillVal = safeNumber(opts.skillVal);
    super({ title: `Crafting — ${skill}`, width: 692, height: 556, x: 70, y: 54 });
    this._net = opts.net;
    this._skillVal = skillVal;
    // The all-professions feed sends zero for its aggregate skill. Only
    // individual success estimates are meaningful in that view.
    this._combined = skill.toLowerCase() === 'all' && skillVal === 0;
    this._allRecipes = recipes
      .filter((r) => r && Number.isFinite(Number(r.id)))
      .map((r) => ({
        ...r,
        id: Number(r.id) | 0,
        name: String(r.name || `Recipe ${Number(r.id) | 0}`),
        min: safeNumber(r.min),
        max: safeNumber(r.max, 100),
        category: String(r.category || 'Other'),
        outputItemId: safeNumber(r.outputItemId) | 0,
        outputCount: Math.max(1, safeNumber(r.outputCount, 1) | 0),
        inputs: Array.isArray(r.inputs) ? r.inputs.slice(0, 16) : [],
        toolKind: String(r.toolKind || ''),
        success: Math.max(0, Math.min(1, safeNumber(r.success))),
        exceptional: Math.max(0, Math.min(1, safeNumber(r.exceptional))),
        materials: Array.isArray(r.materials) ? r.materials : [],
      }));
    this._onlyCraftable = false;
    this._lastRecipe = null;
    this._selectedRecipe = null;
    this._favorites = new Set(readJson(STORAGE_FAVORITES, []).map(Number));
    this._history = readJson(STORAGE_HISTORY, []).map(Number).filter(Number.isFinite).slice(0, 20);
    this._quantity = 1;
    this._materialName = null;
    this._busy = false;
    this._rows = [];
    this._unsubs = [];

    const frame = folio(this, 'Workshop');
    drawFolio(frame, this.width, this.height, 51, 53);
    // A cut gemstone in the same brass setting as the skill journal.
    frame.poly([16, 27, 22, 20, 36, 20, 42, 27, 29, 42]).fill(0x2d6e65).stroke({ color: GOLD, width: 1 });
    frame.moveTo(16, 27).lineTo(42, 27).moveTo(29, 20).lineTo(23, 27).lineTo(29, 42)
      .lineTo(35, 27).lineTo(29, 20).stroke({ color: JADE, width: 1.4 });
    this.addContent(new CroppedText(skill === 'all' ? 'All professions' : skill, {
      width: 250, height: 25, fontSize: 16, hue: IVORY,
    }), 290, 19);
    this._skillLabel = this.addContent(caption(this._combined ? '' : 'Skill  ' + skillVal.toFixed(1),
      15, JADE, { fontWeight: 600 }), 558, 19);
    this._search = this.addContent(new FolioInput(304, 'Find recipe or category…').setLayoutId('search'), 18, 63);
    this._search.onChange = () => this._renderRecipes();
    this._makeButton('clear', '×', 328, 63, 28, () => this._search.setValue(''));
    this._filterButton = this._makeButton('skill-filter', this._combined ? 'Chance > 0' : 'Skill met', 18, 99, 99, () => {
      this._onlyCraftable = !this._onlyCraftable;
      this._filterButton.setActive(this._onlyCraftable);
      this._renderRecipes();
    });
    this._favoriteFilter = this._makeButton('favorites', '★ Favorites', 124, 99, 110, () => {
      this._favoritesOnly = !this._favoritesOnly;
      this._favoriteFilter.setActive(this._favoritesOnly);
      this._renderRecipes();
    });
    this._countLabel = this.addContent(caption('', 13, MUTED), 244, 104);
    this._scroll = this.addContent(new ScrollArea({
      width: LIST_W, height: ROW_H * 11, autoHideScrollbar: true, scrollbarBackground: false,
    }).setLayoutId('recipes'), 18, 137);
    this._scroll.onScroll = () => this._renderRows();
    this._empty = this.addContent(caption('No matching recipes.', 14, MUTED), 36, 151);
    this._buildDetails(frame);

    for (const [index, [label, command]] of [
      ['Repair', 'repair'], ['Smelt', 'smelt'], ['Enhance', 'enhance'], ['Imbue', 'imbueattrs gump'],
    ].entries()) {
      this._makeButton(label.toLowerCase(), label, 18 + index * 86, 512, 80, () => this._sendCmd(command));
    }
    this._lastButton = this._makeButton('again', 'Make last', 368, 512, 212, () => this._craft(this._lastRecipe));
    this._makeButton('close', 'Close', 588, 512, 86, () => this.close());
    this._unsubs.push(bus.on('ui:craft:progress', (event) => this._onProgress(event)));
    this._renderRecipes();
  }

  get type() { return 'craft'; }

  _makeButton(id, label, x, y, width, onClick) {
    const button = new FolioButton(label, width, () => { if (button.enabled) onClick(); }, { height: 28 });
    button.enabled = true;
    return this.addContent(button.setLayoutId(id), x, y);
  }

  _meetsFilter(recipe) {
    return this._combined ? recipe.success > 0 : this._skillVal >= recipe.min;
  }

  _material(recipe) {
    const options = recipe?.materials ?? [];
    return options.find(option => option.name === this._materialName) ?? options[0];
  }

  _canMake(recipe) {
    return !!recipe && (this._combined || this._skillVal >= Math.max(recipe.min, this._material(recipe)?.skillReq || 0));
  }

  _visibleRecipes() {
    const q = this._search?.value?.trim().toLocaleLowerCase() ?? '';
    return this._allRecipes
      .filter((recipe) => !q || recipe.name.toLocaleLowerCase().includes(q) || recipe.category.toLocaleLowerCase().includes(q))
      .filter((recipe) => !this._onlyCraftable || this._meetsFilter(recipe))
      .filter((recipe) => !this._favoritesOnly || this._favorites.has(recipe.id))
      .sort((a, b) => {
        const af = this._favorites.has(a.id) ? 0 : 1;
        const bf = this._favorites.has(b.id) ? 0 : 1;
        const ac = this._meetsFilter(a) ? 0 : 1;
        const bc = this._meetsFilter(b) ? 0 : 1;
        return af - bf || ac - bc || a.category.localeCompare(b.category) || a.name.localeCompare(b.name);
      });
  }

  _buildDetails(frame) {
    frame.roundRect(368, 63, 306, 428, 5).fill(0x0d191e).stroke({ color: BRASS, width: 1, alpha: .68 });
    frame.roundRect(382, 77, 54, 54, 4).fill(0x081215).stroke({ color: BRASS, width: 1 });
    rule(frame, 382, 143, 660);
    rule(frame, 382, 399, 660);
    this._preview = this.addContent(new ItemPic(0, {
      maxWidth: 48, maxHeight: 48,
    }).setLayoutId('preview'), 385, 80);
    this._preview.acceptMouseInput = false;
    const line = (x, y, width, fontSize, hue) => this.addContent(
      new CroppedText('', { width, height: 25, fontSize, hue }), x, y);
    this._detailName = line(448, 79, 212, 16, GOLD);
    this._category = line(448, 106, 212, 13, MUTED);
    this._rates = new Graphics();
    this.node.addChild(this._rates);
    this._success = line(382, 152, 126, 13, JADE);
    this._exceptional = line(513, 152, 147, 13, GOLD);
    this._detailScroll = this.addContent(new ScrollArea({
      width: 278, height: 112, autoHideScrollbar: true, scrollbarBackground: false,
    }).setLayoutId('ingredients'), 382, 194);
    this._detailMeta = this._detailScroll.add(caption('', 13, IVORY, {
      maxWidth: this._detailScroll.contentWidth - 4,
    }));
    this._materialButton = this._makeButton('material', 'Material', 382, 317, 278, () => this._cycleMaterial());
    this.addContent(caption('Quantity', 13, MUTED), 382, 360);
    this._minus = this._makeButton('less', '−', 462, 355, 26, () => this._setQuantity(this._quantity - 1));
    this._quantityInput = this.addContent(new FolioInput(38, '1', '1', 2).setLayoutId('quantity'), 492, 355);
    this._quantityInput.onChange = value => this._setQuantity(Number.parseInt(value, 10) || 1, value === '');
    this._plus = this._makeButton('more', '+', 534, 355, 26, () => this._setQuantity(this._quantity + 1));
    this._craftButton = this._makeButton('make', 'Make', 568, 355, 92, () => this._craft(this._selectedRecipe));
    this._progressFill = new Graphics();
    this.node.addChild(this._progressFill);
    frame.roundRect(382, 413, 278, 6, 3).fill(0x2d3b3e);
    this._progressLabel = line(382, 426, 278, 13, IVORY);
    this._progressLabel.setText('Ready');
    this._historyLabel = line(382, 455, 278, 12, MUTED);
    this._cancelButton = this._makeButton('cancel', 'Cancel queue', 382, 453, 278, () => this._sendCmd('craft cancel'));
    visible(this._cancelButton, false);
  }

  _setQuantity(value, editing = false) {
    this._quantity = Math.max(1, Math.min(50, value | 0));
    if (!editing) this._quantityInput.setValue(String(this._quantity), { silent: true });
    this._renderDetails();
  }

  _toggleFavorite(recipe) {
    if (!recipe) return;
    if (this._favorites.has(recipe.id)) this._favorites.delete(recipe.id);
    else this._favorites.add(recipe.id);
    writeJson(STORAGE_FAVORITES, [...this._favorites]);
    this._renderRecipes();
  }

  _cycleMaterial() {
    const options = this._selectedRecipe?.materials ?? [];
    if (!options.length || this._busy) return;
    const index = (options.indexOf(this._material(this._selectedRecipe)) + 1) % options.length;
    const material = options[index];
    if (!this._sendCmd(`craft material ${material.name}`)) return;
    this._materialName = material.name;
    this._renderDetails();
  }

  _select(recipe) {
    if (this._selectedRecipe !== recipe) this._detailScroll.scrollTo(0);
    this._selectedRecipe = recipe;
    this._renderRows();
    this._renderDetails();
  }

  _renderDetails() {
    const recipe = this._selectedRecipe;
    const quantity = this._quantity;
    const materials = recipe?.materials ?? [];
    const material = this._material(recipe);
    const enough = this._canMake(recipe);
    const skill = material?.skillReq ? '  ·  ' + material.skillReq + '+' : '';
    this._materialButton.setLabel(material ? 'Material  ·  ' + material.name + skill : 'Automatic material');
    buttonState(this._materialButton, materials.length > 1 && !this._busy);
    buttonState(this._minus, recipe && quantity > 1);
    buttonState(this._plus, recipe && quantity < 50);
    buttonState(this._craftButton, enough && !this._busy, true);
    buttonState(this._lastButton, this._canMake(this._lastRecipe) && !this._busy);
    this._craftButton.setLabel(recipe && !enough ? 'Skill too low' : quantity > 1 ? 'Make ×' + quantity : 'Make');
    visible(this._preview, recipe?.outputItemId > 0);
    this._detailName.setText(recipe?.name ?? 'Select a recipe');
    this._category.setText(recipe ? `${recipe.category}  ·  ×${recipe.outputCount * quantity}` : '');
    this._rates.clear();
    this._success.setText(recipe ? `Success ${Math.round(recipe.success * 100)}%` : '');
    this._exceptional.setText(recipe ? `Exceptional ${Math.round(recipe.exceptional * 100)}%` : '');
    const historyNames = this._history.slice(0, 3).map((id) => this._allRecipes.find((r) => r.id === id)?.name).filter(Boolean);
    this._historyLabel.setText(historyNames.length ? 'Recent  ·  ' + historyNames.join(', ') : 'No recent recipes');
    if (!recipe) {
      this._detailMeta.setText('');
      this._detailScroll.setContentHeight(0);
      return;
    }
    this._preview.setItemId(recipe.outputItemId);
    this._preview.setHue(material?.hue || 0);
    for (const [x, width, fraction, color] of [[382, 117, recipe.success, JADE], [513, 147, recipe.exceptional, GOLD]]) {
      this._rates.rect(x, 179, width, 3).fill(0x2d3b3e);
      if (fraction) this._rates.rect(x, 179, Math.round(width * fraction), 3).fill(color);
    }
    const inputs = recipe.inputs.length
      ? recipe.inputs.map(i => `${i.count * quantity} × ${ingredientName(i)}`).join('\n')
      : 'Server checks required resources';
    this._detailMeta.setText(
      `Skill  ${recipe.min.toFixed(1)}–${recipe.max.toFixed(1)}\nTool  ${recipe.toolKind || 'Recipe default'}\n` +
      `Resources\n${inputs}\nOutput  0x${(recipe.outputItemId >>> 0).toString(16)} ×${recipe.outputCount * quantity}`,
    );
    this._detailScroll.setContentHeight(this._detailMeta.height);
  }

  _renderRecipes() {
    this._filtered = this._visibleRecipes();
    this._countLabel.setText(`${this._filtered.length} / ${this._allRecipes.length}`);
    visible(this._empty, !this._filtered.length);
    this._scroll.setContentHeight(this._filtered.length * ROW_H);
    this._scroll.scrollTo(0);
    this._select(this._filtered.includes(this._selectedRecipe) ? this._selectedRecipe : this._filtered[0] ?? null);
  }

  _renderRows() {
    const area = this._scroll;
    const { start, end } = calculateVirtualWindow({ itemCount: this._filtered.length, itemSize: ROW_H,
      viewportSize: area.height, scrollY: area.scrollY, overscan: 1 });
    area.beginBulkUpdate();
    try {
      for (let i = start; i < end; i++) {
        const row = this._rows[i - start] ??= area.add(new RecipeRow(this));
        row.bind(this._filtered[i], i);
      }
      for (let i = end - start; i < this._rows.length; i++) visible(this._rows[i], false);
    } finally { area.endBulkUpdate(); }
  }

  _craft(recipe) {
    if (this._busy || !this._canMake(recipe)) return;
    const quantity = this._quantity;
    if (!this._sendCmd(quantity > 1 ? `craft batch ${recipe.id} ${quantity}` : `craft ${recipe.id}`)) return;
    this._lastRecipe = recipe;
    this._lastButton.setLabel('Again  ·  ' + (recipe.name.length > 20 ? recipe.name.slice(0, 19) + '…' : recipe.name));
    this._history = [recipe.id, ...this._history.filter((id) => id !== recipe.id)].slice(0, 20);
    writeJson(STORAGE_HISTORY, this._history);
    this._renderDetails();
  }

  _onProgress(event = {}) {
    // The server owns one queue per player. Selection can change, or a filter
    // can hide the running recipe, before a completion message arrives.
    const done = Math.max(0, event.done | 0);
    const total = Math.max(1, event.total | 0);
    this._busy = event.status === 'working';
    const ratio = Math.min(1, done / total);
    this._progressFill.clear();
    if (ratio) this._progressFill.roundRect(382, 413, Math.round(278 * ratio), 6, 3)
      .fill(event.status === 'failed' ? 0xe7a18d : JADE);
    const recipe = this._allRecipes.find(entry => entry.id === event.recipeId);
    const status = event.message || `${done}/${total} ${event.status || ''}`;
    this._progressLabel.setText(this._busy && recipe ? status + '  ·  ' + recipe.name : status);
    visible(this._cancelButton, this._busy);
    visible(this._historyLabel, !this._busy);
    this._renderDetails();
  }

  _sendCmd(cmd) {
    try {
      if (this._net?.sendCommand && this._net.sendCommand(cmd) !== false) return true;
    } catch { /* standard UO command transport unavailable */ }
    this._progressLabel.setText('Connection closed. Request not sent.');
    return false;
  }

  dispose() {
    for (const unsub of this._unsubs) unsub();
    super.dispose();
  }
}

export function parseCraftPayload(raw) {
  if (!raw || typeof raw !== 'string') return { skill: 'all', skillVal: 0, recipes: [] };
  const idx1 = raw.indexOf('|');
  const idx2 = raw.indexOf('|', idx1 + 1);
  if (idx1 <= 0 || idx2 <= idx1) return { skill: 'all', skillVal: 0, recipes: [] };
  const skill = raw.slice(0, idx1).trim() || 'all';
  const skillVal = safeNumber(raw.slice(idx1 + 1, idx2));
  const rest = raw.slice(idx2 + 1);
  const recipes = rest.split(';').filter(Boolean).slice(0, 1000).map((row) => {
    const [id, name, skillId, min, max, category, outputItemId, outputCount, toolKind, inputsRaw, success, exceptional, materialsRaw] = row.split('|');
    const inputs = String(inputsRaw || '').split(',').filter(Boolean).slice(0, 16).map((entry) => {
      const [itemId, count, encodedName] = entry.split(':');
      let inputName = '';
      try { inputName = decodeURIComponent(encodedName || ''); } catch { /* malformed optional metadata */ }
      return { itemId: safeNumber(itemId) | 0, count: Math.max(1, safeNumber(count, 1) | 0), name: inputName };
    });
    const decode = (value, fallback = '') => {
      try { return decodeURIComponent(value || fallback); } catch { return fallback; }
    };
    const materials = String(materialsRaw || '').split(',').filter(Boolean).slice(0, 16).map((entry) => {
      const [encodedName, hue, skillReq] = entry.split(':');
      return {
        name: decode(encodedName).slice(0, 40),
        hue: safeNumber(hue) | 0,
        skillReq: safeNumber(skillReq),
      };
    }).filter((material) => material.name);
    return {
      id: safeNumber(id) | 0,
      name: String(name || '').slice(0, 160),
      skillId: safeNumber(skillId) | 0,
      min: safeNumber(min),
      max: safeNumber(max, 100),
      category: decode(category, 'Other').slice(0, 80),
      outputItemId: safeNumber(outputItemId) | 0,
      outputCount: Math.max(1, safeNumber(outputCount, 1) | 0),
      toolKind: decode(toolKind).slice(0, 40),
      inputs,
      success: Math.max(0, Math.min(1, safeNumber(success))),
      exceptional: Math.max(0, Math.min(1, safeNumber(exceptional))),
      materials,
    };
  }).filter((recipe) => recipe.id > 0 && recipe.name);
  return { skill, skillVal, recipes };
}
