// Optional data-driven appearance layer for local/browser gumps.
//
// The Ultima Online network protocol remains untouched: server-driven gumps
// continue to arrive as standard 0xB0/0xDD layouts. This catalogue only
// overrides local classes after their normal JavaScript constructors have
// built the functional control tree. A client hosted without NodeUO still
// receives /client-gumps.json from its own Vite/public bundle.

import { bus } from '../core/event-bus.js';
import { uiManagerInstance } from '../ui/ui-manager-singleton.js';

const DEFAULT_URL = '/client-gumps.json';
const MAX_DEFINITIONS = 2048;
const MAX_CONTROL_OVERRIDES = 512;
const BEHAVIOR_KEYS = ['canMove', 'canClose', 'canCloseWithEsc', 'canCloseWithRMB'];

function finite(value, fallback = null) {
  if (typeof value !== 'number' && (typeof value !== 'string' || !value.trim())) return fallback;
  const number = Number(value);
  return Number.isFinite(number) ? number : fallback;
}

function bounded(value, min, max, fallback = null) {
  const number = finite(value, fallback);
  return number == null ? fallback : Math.max(min, Math.min(max, number));
}

function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function normalizeDefinition(raw) {
  if (!isRecord(raw)) return null;
  if (raw.scope != null && raw.scope !== 'client') return null;
  const definitionId = String(raw.definitionId ?? '').trim();
  const className = String(raw.className ?? '').trim();
  const type = String(raw.type ?? '').trim();
  if (!definitionId || (!className && !type)) return null;
  // Resolve only the three editable sections. Never merge identity, scope
  // or other metadata from the editor into the original catalogue record.
  // A supplied section replaces the entire previous section, including [].
  const layer = raw.override;
  const changes = isRecord(layer) && layer.enabled === true && isRecord(layer.changes)
    ? layer.changes : null;
  const section = key => {
    const value = changes?.[key];
    if (isRecord(value) && (!Object.hasOwn(value, 'enabled') || typeof value.enabled === 'boolean')) return value;
    return isRecord(raw[key]) ? raw[key] : {};
  };
  const overrides = Array.isArray(changes?.controlOverrides)
    ? changes.controlOverrides.slice(0, MAX_CONTROL_OVERRIDES) : null;
  return {
    ...raw,
    definitionId,
    scope: 'client',
    className,
    type,
    frame: section('frame'),
    behavior: section('behavior'),
    controlOverrides: overrides?.every(isRecord) ? overrides
      : Array.isArray(raw.controlOverrides) ? raw.controlOverrides.slice(0, MAX_CONTROL_OVERRIDES) : [],
  };
}

function controlAtPath(root, path) {
  const parts = Array.isArray(path) ? path : String(path ?? '').split(/[./]/).filter(Boolean);
  if (!parts.length) return null;
  let control = root;
  for (const part of parts) {
    const index = finite(part);
    if (!Number.isInteger(index) || index < 0) return null;
    control = control?.children?.[index];
    if (!control) return null;
  }
  return control;
}

function controlsByClass(root, className) {
  const wanted = String(className ?? '').trim();
  if (!wanted) return [];
  const matches = [];
  const visit = (control) => {
    for (const child of control?.children ?? []) {
      if (child?.constructor?.name === wanted) matches.push(child);
      visit(child);
    }
  };
  visit(root);
  return matches;
}

function controlByLayoutId(root, layoutId) {
  const wanted = String(layoutId ?? '').trim();
  if (!wanted) return null;
  let match = null;
  const visit = (control) => {
    if (!control || match) return;
    if (control.layoutId === wanted) { match = control; return; }
    for (const child of control.children ?? []) visit(child);
  };
  visit(root);
  return match;
}

function targetForOverride(gump, override) {
  if (String(override.controlId ?? '').trim()) return controlByLayoutId(gump, override.controlId);
  if (override.path != null && String(override.path).trim() !== '') return controlAtPath(gump, override.path);
  const matches = controlsByClass(gump, override.className);
  return matches[Math.max(0, Number(override.classIndex) | 0)] ?? null;
}

// Keep only overridden fields, keyed by instance. Rebuilt rows can be GC'd
// with their controls. No form values or callback references are captured.
const defaults = new WeakMap();
function remember(control, key, value) {
  let fields = defaults.get(control);
  if (!fields) defaults.set(control, fields = {});
  if (!Object.hasOwn(fields, key)) fields[key] = value;
}

function applyAppearance(control, override, restoring = false) {
  const save = (key, value) => { if (!restoring) remember(control, key, value); };
  // Text and font setters remeasure labels immediately. Save the original
  // bounds before those setters run if the editor also specifies a size.
  const width = bounded(override.width, 1, 8192), height = bounded(override.height, 1, 8192);
  if (width != null) save('width', control.width);
  if (height != null) save('height', control.height);
  if (override.text != null && !control.acceptKeyboardInput) {
    const text = String(override.text).slice(0, 16384);
    if (typeof control.setLabel === 'function') {
      save('text', control._captionText);
      control.setLabel(text);
    } else if (typeof control.setText === 'function') {
      save('text', control._cachedText ?? control._rawText ?? control._label?._cachedText ?? control.text);
      control.setText(text);
    }
  }
  const fontSize = finite(override.fontSize), fontWeight = finite(override.fontWeight);
  if ((fontSize != null || fontWeight != null) && control.setTypography) {
    if (fontSize != null) save('fontSize', control._fontSize);
    if (fontWeight != null) save('fontWeight', control._fontWeight);
    control.setTypography(fontSize, fontWeight);
  }
  const x = bounded(override.x, -32768, 32767), y = bounded(override.y, -32768, 32767);
  if (x != null) save('x', control.x);
  if (y != null) save('y', control.y);
  if (x != null || y != null) control.setPosition?.(x ?? control.x, y ?? control.y);
  if (width != null || height != null) control.setSize?.(width ?? control.width, height ?? control.height);
  const visible = typeof override.visible === 'boolean';
  const page = bounded(override.page, 0, 65535);
  if (visible) { save('visible', control.visible); control.visible = override.visible; }
  if (page != null) { save('page', control.page); control.page = page | 0; }
  if (visible || page != null) control._applyPageVisibility?.();
  const alpha = bounded(override.opacity ?? override.alpha, 0, 1);
  if (alpha != null && control.node) {
    save('opacity', control.node.alpha);
    control.node.alpha = alpha;
  }
  const hue = finite(override.hue);
  if (restoring && override.hue === null) {
    control.setHue?.(null, { silent: true });
  } else if (hue != null && control.setHue) {
    save('hue', control.hue ?? control._hue);
    control.setHue(hue | 0, { silent: true });
  }
  const gumpId = bounded(override.gumpId ?? override.artId, 0, 65535);
  if (gumpId != null && control.setGumpId) {
    save('gumpId', control.gumpId);
    control.setGumpId(gumpId | 0);
  }
  const itemId = bounded(override.itemId, 0, 65535);
  if (itemId != null && control.setItemId) {
    save('itemId', control.itemId);
    control.setItemId(itemId | 0);
  }
  control._invalidateUiPickCache?.();
}

function applyControlOverride(gump, override) {
  if (!override || typeof override !== 'object' || override.enabled === false || gump.isServerLayout || gump.serverSerial) return false;
  const control = targetForOverride(gump, override);
  if (!control || control === gump) return false;
  applyAppearance(control, override);
  return true;
}

function applyFrame(gump, frame, behavior, restoring = false) {
  // Allowlist frame fields separately. An editor cannot call gump-level
  // setters for contents or bypass behavior checks via a crafted selector.
  const { x, y, width, height, opacity } = frame;
  applyAppearance(gump, { x, y, width, height, opacity }, restoring);
  if (finite(width) != null || finite(height) != null) {
    if ('_w' in gump) gump._w = gump.width;
    if ('_h' in gump) gump._h = gump.height;
    gump._bg?.setSize?.(gump.width, gump.height);
    gump._drawOriginalsHeading?.();
  }
  for (const key of BEHAVIOR_KEYS) {
    if (typeof behavior[key] !== 'boolean') continue;
    if (!restoring) remember(gump, key, gump[key]);
    gump[key] = behavior[key];
  }
}

function restoreDefaults(gump) {
  const visit = control => {
    // Applying a frame sizes its background before control overrides run.
    // Undo in reverse order so a temporary background size cannot survive.
    for (const child of control.children ?? []) visit(child);
    const saved = defaults.get(control);
    if (saved) {
      defaults.delete(control);
      if (control === gump) applyFrame(gump, saved, saved, true);
      else applyAppearance(control, saved, true);
    }
  };
  visit(gump);
  delete gump._clientGumpDefinition;
}

class ClientGumpDefinitions {
  constructor() {
    this.url = DEFAULT_URL;
    this.loaded = false;
    this.revision = 0;
    this.definitions = [];
    this.byClass = new Map();
    this.byType = new Map();
    this.lastError = null;
  }

  async load({ url = this.url, force = false } = {}) {
    if (this._loading && !force) return this._loading;
    this.url = url || DEFAULT_URL;
    const request = fetch(this.url, { cache: 'no-store', credentials: 'same-origin' })
      .then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        const payload = await response.json();
        if (!Array.isArray(payload)) throw new Error('client gump catalogue must be an array');
        const definitions = payload.slice(0, MAX_DEFINITIONS).map(normalizeDefinition).filter(Boolean);
        if (payload.length && !definitions.length) throw new Error('no valid client gump definitions');
        if (request !== this._loading) return { ok: false, error: 'Superseded reload' };
        const byClass = new Map();
        const byType = new Map();
        for (const definition of definitions) {
          if (definition.className && !byClass.has(definition.className)) byClass.set(definition.className, definition);
          if (definition.type && !byType.has(definition.type)) byType.set(definition.type, definition);
        }
        this.definitions = definitions;
        this.byClass = byClass;
        this.byType = byType;
        this.loaded = true;
        this.lastError = null;
        this.revision++;
        bus.emit('client-gumps:loaded', { count: definitions.length, revision: this.revision });
        return { ok: true, count: definitions.length, revision: this.revision };
      })
      .catch((error) => {
        if (request !== this._loading) return { ok: false, error: 'Superseded reload' };
        this.lastError = error;
        // The code-authored constructors are the hard fallback. A malformed
        // or unavailable optional JSON file must never block login/gameplay.
        console.warn('[client-gumps] optional catalogue unavailable:', error?.message ?? error);
        return { ok: false, count: this.definitions.length, error: error?.message ?? String(error) };
      })
      .finally(() => { if (this._loading === request) this._loading = null; });
    this._loading = request;
    return request;
  }

  find(gump) {
    if (!gump || gump.isServerLayout || gump.serverSerial) return null;
    const className = gump.constructor?.name ?? '';
    return this.byClass.get(className) ?? this.byType.get(String(gump.type ?? '')) ?? null;
  }

  // Keep the export deliberately geometry-only. Control text, form values,
  // serials, callbacks and game data never leave the running client.
  snapshot(gump) {
    const definition = this.find(gump);
    if (!definition || definition.abstract) return null;
    const geometry = control => ({
      x: control.x, y: control.y, width: control.width, height: control.height,
      opacity: control.node?.alpha ?? 1,
    });
    const controls = [];
    const indices = new Map();
    const visit = (parent, prefix = '') => {
      for (const [i, child] of (parent.children ?? []).entries()) {
        const path = prefix + i;
        const className = child.constructor.name;
        const classIndex = indices.get(className) ?? 0;
        indices.set(className, classIndex + 1);
        const entry = {
          path, className, classIndex, ...geometry(child),
          page: child.page ?? 0, visible: child.visible !== false,
        };
        if (child.layoutId) entry.controlId = child.layoutId;
        if (className === 'Label' && child._mode === 'pixi') {
          entry.hue = child._hue;
          entry.fontSize = child._fontSize;
          entry.fontWeight = child._fontWeight;
        }
        for (const key of ['gumpId', 'normalGumpId']) {
          if (Number.isInteger(child[key]) && child[key] > 0) entry[key] = child[key];
        }
        controls.push(entry);
        visit(child, path + '.');
      }
    };
    visit(gump);
    return {
      definitionId: definition.definitionId, scope: 'client', className: definition.className, type: definition.type,
      frame: geometry(gump),
      behavior: Object.fromEntries(BEHAVIOR_KEYS.map(key => [key, !!gump[key]])),
      controls,
    };
  }

  snapshots(gumps = uiManagerInstance.get()?.gumps ?? []) {
    return gumps.map(gump => this.snapshot(gump)).filter(Boolean);
  }

  async reload(gumps = uiManagerInstance.get()?.gumps ?? []) {
    const result = await this.load({ force: true });
    if (!result.ok) return result;
    let updated = 0, failed = 0;
    for (const gump of gumps) {
      if (gump.isServerLayout || gump.serverSerial) continue;
      try {
        const previous = gump._clientGumpDefinition;
        if (previous) restoreDefaults(gump);
        const definition = this.apply(gump);
        if (previous || definition) gump.fitContentBounds?.();
        if (!definition) continue;
        updated++;
      } catch (error) {
        failed++;
        console.warn('[client-gumps] window update failed:', error?.message);
      }
    }
    return { ...result, updated, failed };
  }

  apply(gump) {
    const definition = this.find(gump);
    if (!definition || definition.abstract) return null;
    // WindowGump.fitContentBounds expands to fit edited children. It cannot
    // shrink back on its own when a layer is disabled or removed.
    if (gump.fitContentBounds && definition.controlOverrides.length) {
      remember(gump, 'width', gump.width);
      remember(gump, 'height', gump.height);
    }
    if (definition.frame.enabled === true || definition.behavior.enabled === true) {
      applyFrame(gump, definition.frame.enabled === true ? definition.frame : {},
        definition.behavior.enabled === true ? definition.behavior : {});
    }
    const controlsApplied = this.applyControls(gump, definition);
    gump._clientGumpDefinition = { definitionId: definition.definitionId, revision: this.revision, controlsApplied };
    gump.onClientGumpDefinitionApplied?.(definition);
    return definition;
  }

  /** Reapply just the control layer after a dynamic gump rebuilt children.
   * This deliberately leaves frame position/size alone, so a dialogue update
   * cannot jump a window the player has already dragged elsewhere. */
  applyControls(gump, definition = this.find(gump)) {
    if (!definition || definition.abstract || gump.isServerLayout || gump.serverSerial) return 0;
    let controlsApplied = 0;
    for (const override of definition.controlOverrides ?? []) {
      if (applyControlOverride(gump, override)) controlsApplied++;
    }
    return controlsApplied;
  }
}

export const clientGumpDefinitions = new ClientGumpDefinitions();
export { normalizeDefinition, applyControlOverride, controlAtPath, controlByLayoutId };
