import {
  MAX_FACES,
  MAX_MODEL_BYTES,
  MODEL_CREATURES,
  normalizeCatalogue,
  variantKey,
} from '../shared/model-catalogue.js';
import { drawModel } from './diorama-model-kit.js';
import { prepareRig, deathClip } from './diorama-rig.js';
import { MAX_RIG_BYTES, normalizeRigMesh, matchesRigReference } from '../shared/model-rig.js';

export function indexModels(catalogue, stock) {
  const { entries, disabledPacks = [] } = normalizeCatalogue(catalogue);
  const disabled = new Set(disabledPacks);
  const tables = { art: new Map(), body: new Map(), multi: new Map() };
  for (const entry of entries) {
    if (disabled.has(entry.pack)) continue;
    if (entry.variant === 'outfit') {
      (tables.outfit ??= new Map()).set(entry.id, entry);
      continue;
    }
    if (entry.variant === 'equipped') {
      (tables.equipment ??= new Map()).set(entry.id, entry);
      continue;
    }
    const table = tables[entry.kind];
    const prior = table.get(entry.id);
    if (!entry.variant && !prior) {
      table.set(entry.id, entry);
      continue;
    }
    const variants = prior instanceof Map ? prior : new Map();
    if (prior && prior !== variants) variants.set('base', prior);
    variants.set(variantKey(entry), entry);
    table.set(entry.id, variants);
  }
  if (stock) {
    const defaults = indexModels({ ...stock, disabledPacks });
    for (const [id, slot] of defaults?.body ?? []) {
      const prior = tables.body.get(id);
      if (!prior) tables.body.set(id, slot);
      else if (prior instanceof Map) prior.set('stock', slot);
    }
  }
  return tables.art.size ||
    tables.body.size ||
    tables.multi.size ||
    tables.equipment?.size ||
    tables.outfit?.size
    ? tables
    : null;
}

// Definition and species take precedence over a pose, hue and the base.
// The same deterministic lookup runs in the worker and the main thread.
export function resolveVariant(slot, target, map) {
  if (!(slot instanceof Map)) return slot;
  const action = target.action === 'attack' || target.action === 'hit' ? slot.get(target.action) : null;
  return (
    (target.visualKey && slot.get('definition/' + target.visualKey)) ||
    (target.species && slot.get('species/' + target.species)) ||
    (target.humanoid && slot.get('species/person')) ||
    (action ??
      (target.stride ? slot.get('walk') : null) ??
      slot.get('hue/' + (target.hue ?? 0)) ??
      (target.amount > 1 ? slot.get('stack') : null) ??
      slot.get('facet/' + map) ??
      slot.get('base') ??
      resolveVariant(slot.get('stock'), target, map))
  );
}

async function fetchJSON(url, limit, signal, hash) {
  const response = await fetch(url, {
    cache: hash ? 'force-cache' : 'no-cache',
    mode: 'same-origin',
    redirect: 'error',
    signal,
  });
  if (
    !response.ok ||
    /^text\//i.test(response.headers.get('content-type')) ||
    Number(response.headers.get('content-length')) > limit
  )
    throw Error('Missing local catalogue.');
  const reader = response.body.getReader(),
    chunks = [];
  let length = 0;
  for (;;) {
    const part = await reader.read();
    if (part.done) break;
    length += part.value.byteLength;
    if (length > limit) {
      await reader.cancel();
      throw Error('Oversized model data.');
    }
    chunks.push(part.value);
  }
  const bytes = new Uint8Array(length);
  let at = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, at);
    at += chunk.length;
  }
  if (hash) {
    const sum = await crypto.subtle.digest('SHA-256', bytes);
    if (Array.from(new Uint8Array(sum), (n) => n.toString(16).padStart(2, '0')).join('') !== hash)
      throw Error('Rig digest mismatch.');
  }
  return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
}

// Requests originate only from validated catalogue digests. Actor names
// and the shard's optional visualKey never participate in a request path.
function lazyRigs(tables, signal) {
  // Body-only loads do not affect the worker terrain or any scenery.
  Object.defineProperty(tables, 'rigRevision', { value: 0, writable: true });
  const mismatched = new WeakSet();
  const loads = new Map(),
    failed = new Set();
  let active = 0;
  function requestRig(entry) {
    if (signal.aborted || failed.has(entry.asset)) return;
    const now = performance.now();
    if (!loads.has(entry.asset)) {
      if (active >= 2) return;
      if (loads.size >= 12) {
        // Evict rigs after walking out of an area. Keep all visible
        // references pinned so a crowded stage cannot thrash the cache.
        let oldest;
        for (const candidate of loads.values()) {
          if (!candidate.ready || now - candidate.used < 2000) continue;
          if (!oldest || candidate.used < oldest.used) oldest = candidate;
        }
        if (!oldest) return;
        for (const ref of oldest.entries) delete ref.mesh;
        loads.delete(oldest.asset);
      }
      active++;
      const controller = new AbortController();
      const cancel = () => controller.abort();
      signal.addEventListener('abort', cancel, { once: true });
      const timer = setTimeout(cancel, 12000);
      const request = { asset: entry.asset, entries: new Set(), used: now, ready: false };
      request.job = fetchJSON(
        '/client-rigs/' + entry.asset + '.json',
        MAX_RIG_BYTES,
        controller.signal,
        entry.asset,
      )
        .then(normalizeRigMesh)
        .finally(() => {
          active--;
          clearTimeout(timer);
          signal.removeEventListener('abort', cancel);
        });
      loads.set(entry.asset, request);
    }
    const request = loads.get(entry.asset);
    request.used = now;
    if (request.entries.has(entry)) return;
    request.entries.add(entry);
    request.job.then(
      (mesh) => {
        if (signal.aborted) return;
        request.ready = true;
        try {
          matchesRigReference(entry, mesh);
        } catch {
          mismatched.add(entry);
          return;
        }
        entry.mesh = mesh;
        tables.rigRevision++;
      },
      () => {
        failed.add(entry.asset);
        loads.delete(entry.asset);
      },
    );
  }
  Object.defineProperty(tables, 'requestRig', { value: requestRig });
  Object.defineProperty(tables, 'unavailableRig', {
    value: (record) => mismatched.has(record) || failed.has(record.asset),
  });
}

export function loadDioramaOverrides(invalidate) {
  let value = null,
    request,
    closed = false;
  async function reload() {
    if (closed || typeof window === 'undefined') return;
    request?.abort();
    const current = (request = new AbortController()),
      timer = setTimeout(() => current.abort(), 6000);
    let next = null;
    try {
      const get = (url) =>
        fetchJSON(url, MAX_MODEL_BYTES, current.signal)
          .then(normalizeCatalogue)
          .catch(() => null);
      const [catalogue, stock] = await Promise.all([
        get('/client-models.json'),
        window.location?.origin ? get('/client-rigs/stock.json') : null,
      ]);
      next = indexModels(catalogue ?? { schema: 1, entries: [] }, stock);
      if (next) lazyRigs(next, current.signal);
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
  // The main thread owns live ships and their directional override meshes.
  if (model.houses.some((h) => h.boat && h.serial)) {
    model = { ...model, houses: model.houses.filter((h) => !h.boat || !h.serial) };
  }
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
    if (resolveVariant(tables.multi.get(h.id), h, model.map)) multi.set(h.id, tables.multi.get(h.id));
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
      const entry = resolveVariant(table.get(o.id), o, model.map);
      if (entry) list.push({ o, entry, distance: o.x ** 2 + o.z ** 2 });
    }
  }
  collect(model.houses, tables.multi);
  collect(model.objects, tables.art);
  for (const h of model.houses) {
    if (!resolveVariant(tables.multi.get(h.id), h, model.map)) collect(h.tiles, tables.art);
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

function actorEntry(actor, distant, tables) {
  if (distant || actor.ghost || actor.mounted) return;
  const entry = resolveVariant(tables?.body?.get(actor.body), actor);
  if (!entry || (actor.downgradeRig && (entry.asset || entry.mesh?.rig))) return;
  if (entry.asset) {
    tables.requestRig?.(entry);
    if (!entry.mesh) return;
  }
  return entry;
}
export function collectRig(actor, distant, tables, nowMs = actor.rigTime ?? 0) {
  const entry = actorEntry(actor, distant, tables);
  return entry?.mesh?.rig ? prepareRig(entry, actor, nowMs) : null;
}
export function hasRigDeath(actor, distant, tables) {
  const entry = actorEntry(actor, distant, tables);
  return !!entry?.mesh?.rig && deathClip(entry) != null;
}
export function drawActorOverride(g, actor, distant, tables) {
  const entry = actorEntry(actor, distant, tables);
  if (!entry) return false;
  drawModel(g, entry, actor);
  return true;
}
