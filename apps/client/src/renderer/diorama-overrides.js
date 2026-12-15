import {
  MAX_FACES,
  MAX_MODEL_BYTES,
  MODEL_CREATURES,
  normalizeCatalogue,
} from '../shared/model-catalogue.js';
import { drawModel } from './diorama-model-kit.js';

export function indexModels(catalogue) {
  const { entries } = normalizeCatalogue(catalogue);
  if (!entries.length) return null;
  const tables = { art: new Map(), body: new Map(), multi: new Map() };
  for (const entry of entries) tables[entry.kind].set(entry.id, entry);
  return tables;
}

// Local to this web client. Do not derive a URL from a shard or a packet.
export function loadDioramaOverrides(invalidate) {
  let value = null,
    request,
    closed = false;
  async function reload() {
    if (closed || typeof window === 'undefined') return;
    request?.abort();
    const current = (request = new AbortController());
    const timer = setTimeout(() => current.abort(), 6000);
    let next = null;
    try {
      const response = await fetch('/client-models.json', {
        cache: 'no-cache',
        mode: 'same-origin',
        redirect: 'error',
        signal: current.signal,
      });
      if (
        response.ok &&
        !/^text\//i.test(response.headers.get('content-type')) &&
        Number(response.headers.get('content-length')) <= MAX_MODEL_BYTES
      ) {
        const reader = response.body.getReader(),
          decoder = new TextDecoder();
        let length = 0,
          json = '';
        for (;;) {
          const part = await reader.read();
          if (part.done) break;
          length += part.value.byteLength;
          if (length > MAX_MODEL_BYTES) {
            await reader.cancel();
            throw Error('Oversized catalogue');
          }
          json += decoder.decode(part.value, { stream: true });
        }
        next = indexModels(JSON.parse(json + decoder.decode()));
      }
    } catch {
      /* Missing, malformed or offline catalogues use the stock geometry. */
    } finally {
      clearTimeout(timer);
    }
    if (!closed && request === current && value !== next) {
      value = next;
      invalidate();
    }
  }
  void reload();
  return {
    get value() {
      return value;
    },
    reload,
    destroy() {
      closed = true;
      request?.abort();
      value = null;
    },
  };
}

// Do not clone the full mesh library on every terrain rebuild. A multi
// mapping takes precedence over its constituent tiles. Actors stay on the
// main thread, including all of their mesh data.
export function workerModels(model) {
  const tables = model.overrides;
  if (!tables) return model;
  const art = new Map(),
    multi = new Map();
  function collect(items) {
    for (const { id } of items) {
      if (tables.art.has(id)) art.set(id, tables.art.get(id));
    }
  }
  if (tables.art.size) collect(model.objects);
  for (const h of model.houses) {
    if (tables.multi.has(h.id)) multi.set(h.id, tables.multi.get(h.id));
    else if (tables.art.size) collect(h.tiles);
  }
  return { ...model, overrides: art.size || multi.size ? { art, multi } : null };
}

// Only substitute visuals. The unmodified world still drives doors, collision,
// targeting, shadows and lamp positions. If a volume contains many matching
// tiles, use the normal renderer outside the nearest override budget.
export function drawObjectOverrides(g, model) {
  const tables = model.overrides;
  if (!tables?.art.size && !tables?.multi.size) return model;
  const list = [];
  function collect(items, table) {
    if (!table.size) return;
    for (const o of items) {
      const entry = table.get(o.id);
      if (entry) list.push({ o, entry, distance: o.x ** 2 + o.z ** 2 });
    }
  }
  collect(model.houses, tables.multi);
  collect(model.objects, tables.art);
  for (const h of model.houses) {
    if (!tables.multi.has(h.id)) collect(h.tiles, tables.art);
  }
  if (!list.length) return model;
  const replaced = new Set();
  const limit = g.count + 24000;
  for (const { o, entry } of list.sort((a, b) => a.distance - b.distance)) {
    const cost = entry.mesh ? entry.mesh.faces.length / 4 : MODEL_CREATURES[entry.shape] ? MAX_FACES : 512;
    if (g.count + cost > limit) continue;
    const start = g.count;
    drawModel(g, entry, o);
    if (o.serial) g.mark(start, o.serial);
    replaced.add(o);
  }
  const keep = (o) => !replaced.has(o);
  const houses = model.houses
    .filter(keep)
    .map((h) => (h.tiles.some((t) => replaced.has(t)) ? { ...h, tiles: h.tiles.filter(keep) } : h));
  return { ...model, objects: model.objects.filter(keep), houses };
}

export function drawActorOverride(g, actor, distant, tables) {
  if (distant || actor.ghost || actor.mounted) return false;
  const entry = tables?.body?.get(actor.body);
  if (!entry) return false;
  drawModel(g, entry, actor);
  return true;
}
