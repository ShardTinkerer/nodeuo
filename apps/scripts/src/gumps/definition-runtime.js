// Canonical data-driven gump compiler.
//
// Content Studio writes config/gumps.json. This module converts those visual
// records into the unchanged Ultima Online layout/text-table protocol used by
// gumps.send(). Dynamic values use {{path.to.value}} placeholders.

const SUPPORTED = new Set([
  'panel', 'label', 'button', 'textentry', 'checkbox', 'radio', 'image', 'tilepic', 'html', 'page', 'alpha',
]);

function numericValue(value) {
  if (typeof value === 'number') return value;
  return typeof value === 'string' && value.trim() ? Number(value) : NaN;
}

function validControls(controls, sourceLinked) {
  if (!Array.isArray(controls) || controls.length > 512) return false;
  const entries = new Set();
  let visible = false;
  for (const control of controls) {
    if (!control || !SUPPORTED.has(control.type)) return false;
    if (!control.hidden && control.type !== 'page') visible = true;
    if (!Number.isFinite(numericValue(control.x ?? 0)) || !Number.isFinite(numericValue(control.y ?? 0))) return false;
    if (control.type === 'button') {
      const id = numericValue(control.buttonId);
      if (!Number.isInteger(id) || id < 0 || id > 0xffffffff) return false;
    }
    if (control.type === 'textentry') {
      const id = numericValue(control.entryId);
      if (!Number.isInteger(id) || id < 0 || id > 0xffff || entries.has(id)) return false;
      entries.add(id);
    }
  }
  // A blank draft must not intercept a working script or legacy layout.
  return !sourceLinked || visible;
}

const isFlag = value => typeof value === 'boolean';
const LAYOUT_FIELDS = new Map([
  ['controls', Array.isArray],
  ['x', Number.isFinite], ['y', Number.isFinite],
  ['width', value => Number.isFinite(value) && value >= 40 && value <= 1600],
  ['height', value => Number.isFinite(value) && value >= 40 && value <= 1200],
  ['noClose', isFlag], ['noMove', isFlag], ['noDispose', isFlag], ['noResize', isFlag],
]);

// Keep the stored record intact. An invalid edit falls back as a whole,
// never leaving e.g. new flags attached to an old set of buttons.
export function effectiveGumpDefinition(definition) {
  const layer = definition?.override;
  if (layer?.enabled !== true) return definition;
  const changes = layer.changes;
  if (!changes || typeof changes !== 'object' || Array.isArray(changes)) return definition;
  let result = definition;
  for (const [field, value] of Object.entries(changes)) {
    const validate = LAYOUT_FIELDS.get(field);
    if (!validate) continue;
    if (!validate(value)) return definition;
    if (result === definition) result = { ...definition };
    result[field] = value;
  }
  if (result === definition) return definition;
  return validControls(result.controls, definition.mode === 'source-linked') ? result : definition;
}

function number(value, fallback = 0) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? Math.trunc(parsed) : fallback;
}

function valueAt(values, path) {
  let value = values;
  for (const part of String(path).split('.')) value = value?.[part];
  return value;
}

export function interpolateGumpText(text, values = {}) {
  return String(text ?? '').replace(/\{\{\s*([\w.-]+)\s*\}\}/g, (_match, key) => {
    const value = valueAt(values, key);
    return value == null ? '' : String(value);
  });
}

/** Compile one Content Studio definition to a protocol-ready gump. */
export function compileGumpDefinition(definition, values = {}) {
  return compileLayout(effectiveGumpDefinition(definition), values);
}

function compileLayout(definition, values) {
  if (!definition || typeof definition !== 'object') throw new Error('gump definition must be an object');
  const controls = Array.isArray(definition.controls) ? definition.controls : [];
  const layout = [];
  const texts = [];
  if (definition.noClose) layout.push('{ noclose }');
  if (definition.noMove) layout.push('{ nomove }');
  if (definition.noDispose) layout.push('{ nodispose }');
  if (definition.noResize) layout.push('{ noresize }');
  const addText = (text) => {
    const index = texts.length;
    texts.push(interpolateGumpText(text, values));
    return index;
  };

  for (const control of controls) {
    if (!control || !SUPPORTED.has(control.type) || control.hidden) continue;
    const x = number(control.x), y = number(control.y);
    const width = Math.max(1, number(control.width ?? control.w, 100));
    const height = Math.max(1, number(control.height ?? control.h, 20));
    switch (control.type) {
      case 'panel':
        layout.push(`{ resizepic ${x} ${y} ${number(control.artId ?? control.gumpId, 5054)} ${width} ${height} }`);
        break;
      case 'label':
        layout.push(`{ text ${x} ${y} ${number(control.hue, 1149)} ${addText(control.text)} }`);
        break;
      case 'html':
        layout.push(`{ htmlgump ${x} ${y} ${width} ${height} ${addText(control.text)} ${control.background ? 1 : 0} ${control.scrollbar ? 1 : 0} }`);
        break;
      case 'button':
        layout.push(`{ button ${x} ${y} ${number(control.normalId, 4005)} ${number(control.pressedId, 4007)} ${number(control.quit ?? 1)} ${number(control.page)} ${number(control.buttonId)} }`);
        break;
      case 'textentry':
        layout.push(`{ textentry ${x} ${y} ${width} ${height} ${number(control.hue, 1152)} ${number(control.entryId)} ${addText(control.text ?? control.initialText)} }`);
        break;
      case 'checkbox':
        layout.push(`{ checkbox ${x} ${y} ${number(control.uncheckedId, 210)} ${number(control.checkedId, 211)} ${control.checked ? 1 : 0} ${number(control.switchId)} }`);
        break;
      case 'radio':
        layout.push(`{ radio ${x} ${y} ${number(control.uncheckedId, 208)} ${number(control.checkedId, 209)} ${control.checked ? 1 : 0} ${number(control.switchId)} }`);
        break;
      case 'image':
        layout.push(`{ gumppic ${x} ${y} ${number(control.artId ?? control.gumpId)}${control.hue ? ` hue=${number(control.hue)}` : ''} }`);
        break;
      case 'tilepic':
        layout.push(`{ tilepic${control.hue ? 'hue' : ''} ${x} ${y} ${number(control.artId ?? control.itemId)}${control.hue ? ` ${number(control.hue)}` : ''} }`);
        break;
      case 'page':
        layout.push(`{ page ${number(control.page)} }`);
        break;
      case 'alpha':
        layout.push(`{ checkertrans ${x} ${y} ${width} ${height} }`);
        break;
      default:
        break;
    }
  }

  return {
    x: number(definition.x, 100),
    y: number(definition.y, 100),
    gumpId: number(definition.gumpId),
    layout: layout.join(' '),
    texts,
  };
}

export function configuredGump(definitions, id, values, fallback) {
  const definition = definitions?.get?.(id)
    ?? (Array.isArray(definitions) ? definitions.find((entry) => (entry.definitionId ?? entry.id) === id) : null);
  return definition ? compileGumpDefinition(definition, values) : fallback;
}

/** Match script sends by their stable key, or by an unambiguous UO gump ID. */
export function createServerGumpRegistry(definitions, log) {
  const registry = new Map();
  const byGumpId = new Map();
  for (const definition of definitions) {
    const id = String(definition?.definitionId ?? definition?.id ?? '').trim();
    if (!id) { log?.('data: skipped a gump without definitionId'); continue; }
    registry.set(id, definition);
    if (definition.gumpId != null && Number.isFinite(Number(definition.gumpId))) {
      const gumpId = Number(definition.gumpId) >>> 0;
      // Keep ambiguous IDs marked even after three or more collisions.
      byGumpId.set(gumpId, byGumpId.has(gumpId) ? null : definition);
    }
  }

  function resolve(gump) {
    if (!gump || typeof gump !== 'object') return gump;
    const definitionId = String(gump.definitionId ?? '').trim();
    const original = (definitionId ? registry.get(definitionId) : null)
      ?? (gump.gumpId != null ? byGumpId.get(Number(gump.gumpId) >>> 0) : null);
    const definition = effectiveGumpDefinition(original);
    const activeLayer = definition !== original && definition.mode === 'source-linked';
    if (!(definition?.enabled || activeLayer) || !Array.isArray(definition.controls) || !definition.controls.length) return gump;
    const compiled = compileLayout(definition, {
      texts: Array.isArray(gump.texts) ? gump.texts : [],
      original: gump,
      ...(gump.values && typeof gump.values === 'object' ? gump.values : {}),
    });
    const resolved = { ...gump, ...compiled };
    if (gump.gumpId != null) resolved.gumpId = gump.gumpId;
    else if (definition.gumpId == null) delete resolved.gumpId;
    return resolved;
  }
  const stableIds = [...byGumpId.values()].filter(Boolean).length;
  log?.(`data: ${registry.size} visual/source-linked gump definitions (${stableIds} stable gumpId mappings)`);
  return { registry, resolve };
}
