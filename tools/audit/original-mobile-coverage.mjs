import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { BODY_FALLBACK, resolvedMobileBody } from '../../apps/client/src/assets/mobile-atlas.js';
import { MonsterRegistry } from '../../apps/server/src/world/monsters.js';
import registerFallbackMonsters from '../../apps/scripts/src/npcs/00-servuo-mobile-catalog.js';
import registerDefaultSpawns from '../../apps/scripts/src/spawns/default.js';
import { applyXmlSpawners } from '../../apps/scripts/src/commands/admin/xmlload.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const publicRoot = resolve(root, 'apps/client/public');
const assetsRoot = resolve(publicRoot, 'assets');
const dataRoot = resolve(root, 'apps/scripts/src/data');
const read = path => JSON.parse(readFileSync(path, 'utf8'));
const data = path => read(resolve(dataRoot, path));

const { values } = parseArgs({
  options: {
    body: { type: 'string', multiple: true },
    match: { type: 'string' },
    limit: { type: 'string', default: '30' },
    json: { type: 'boolean' },
    all: { type: 'boolean' },
    'include-people': { type: 'boolean' },
  },
});
const query = values.match ? new RegExp(values.match, 'i') : null;
const bodyFilter = new Set((values.body ?? []).map(Number));
const limit = Number(values.limit);
if (!Number.isInteger(limit) || limit < 0 || [...bodyFilter].some(body => !Number.isInteger(body) || body < 0)) {
  throw new Error('Use nonnegative integer --body and --limit arguments. Limit 0 reports every match.');
}

const monsters = new MonsterRegistry();
for (const row of data('config/monsters.json')) monsters.register(row);
registerFallbackMonsters({ monsters });

const index = read(resolve(assetsRoot, 'gfxv2/ai4x/meta/mobiles-index.json'));
const bodies = {};
for (const shard of Object.values(index.shards)) {
  Object.assign(bodies, read(resolve(assetsRoot, shard.file)).bodies);
}
const atlas = { ...index, bodies };
const manifest = read(resolve(publicRoot, 'custom/nodeuo-originals/index.json'));
const published = new Set();
for (const [key, shard] of Object.entries(manifest.shards)) {
  if (!key.startsWith('mobiles/')) continue;
  const { replacements } = read(resolve(publicRoot, shard.file.replace(/^\//, '')));
  for (const path of Object.keys(replacements)) published.add(path);
}

function collection() {
  return { groups: new Set(), maps: new Set() };
}

function addOccurrence(record, group, map) {
  record.groups.add(group);
  if (Number.isInteger(map)) record.maps.add(map);
}

function compactOccurrence({ groups, maps }) {
  return { groups: groups.size, facets: [...maps].sort((a, b) => a - b) };
}

const initial = () => ({ defaults: collection(), xmlLoader: collection(), xmlConfigured: collection() });
const roleUse = new Map(monsters.kinds().map(kind => [kind, initial()]));
const sourceUse = new Map();
const rolesBySource = new Map();
const unresolved = new Map();
const configuredRawMisses = new Set();

function route(body) {
  const serverBody = Number(body);
  const canonical = resolvedMobileBody(atlas, serverBody);
  const fallback = BODY_FALLBACK[serverBody];
  if (bodies[canonical]) {
    return { serverBody, sourceBody: canonical, route: canonical === serverBody ? 'exact' : 'body-alias' };
  }
  if (fallback != null && bodies[fallback]) {
    return { serverBody, sourceBody: fallback, route: 'missing-body-fallback' };
  }
  return { serverBody, sourceBody: null, route: 'no-native-body' };
}

function addRole(template, serverBody = template.bodyId) {
  const assignment = route(serverBody);
  const roleKey = template.definitionId + '/' + assignment.serverBody;
  if (assignment.sourceBody == null) {
    unresolved.set(roleKey, { kind: template.definitionId, name: template.name ?? template.definitionId, ...assignment });
    return assignment;
  }
  const entries = rolesBySource.get(assignment.sourceBody) ?? new Map();
  if (!rolesBySource.has(assignment.sourceBody)) rolesBySource.set(assignment.sourceBody, entries);
  if (!entries.has(roleKey)) {
    const serverHue = template.hue ?? 0;
    const hue = assignment.route === 'body-alias' ? index.aliases?.[assignment.serverBody]?.hue ?? serverHue : serverHue;
    entries.set(roleKey, {
      kind: template.definitionId, name: template.name ?? template.definitionId,
      ...assignment, templateBody: template.bodyId, serverHue, effectiveHue: hue,
    });
  }
  return assignment;
}

function note(template, group, field, serverBody = template.bodyId) {
  addOccurrence(roleUse.get(template.definitionId)[field], group.id, group.map);
  const { sourceBody } = addRole(template, serverBody);
  if (sourceBody == null) return;
  if (!sourceUse.has(sourceBody)) sourceUse.set(sourceBody, initial());
  addOccurrence(sourceUse.get(sourceBody)[field], group.id, group.map);
}

for (const kind of monsters.kinds()) addRole(monsters.get(kind));

function captureGroup(group, field) {
  for (const entry of group.kinds) {
    const kind = Array.isArray(entry) ? entry[0] : entry?.kind ?? entry?.name ?? entry;
    const role = monsters.get(kind);
    if (!role) continue;
    const bodyOverride = Object.entries(entry?.props ?? {})
      .find(([key, value]) => /^(body|bodyvalue)$/i.test(key) && Number.isInteger(value))?.[1];
    note(role, group, field, bodyOverride);
  }
}

registerDefaultSpawns({ spawner: { add: group => captureGroup(group, 'defaults') } });
const xmlResult = applyXmlSpawners({
  world: { items: new Map(), createItem: () => ({}) },
  spawner: { add: group => captureGroup(group, 'xmlLoader') },
});

const normalize = text => String(text ?? '').toLowerCase().replace(/[^a-z0-9]/g, '');
const names = new Map();
for (const kind of monsters.kinds()) {
  const role = monsters.get(kind);
  for (const label of [kind, role.servuoClass, ...(role.servuoClasses ?? [])].filter(Boolean)) {
    const key = normalize(label);
    const matches = names.get(key) ?? new Set();
    matches.add(kind);
    names.set(key, matches);
  }
}
for (const [i, row] of data('world/xmlspawners.json').entries()) {
  if (!row.isRunning) continue;
  const group = { id: 'configured-xml-' + i, map: row.map };
  for (const entry of row.kinds) {
    const label = entry.name.split(/[,/]/, 1)[0].trim();
    if (!label) continue;
    const matches = names.get(normalize(label));
    const kind = matches?.size === 1 ? [...matches][0] : null;
    const template = monsters.get(label) ?? (kind && monsters.get(kind));
    if (template) note(template, group, 'xmlConfigured');
    else configuredRawMisses.add(label.toLowerCase());
  }
}

const pathsByBody = new Map();
const owners = new Map();
function dimensions(values) {
  values.sort((a, b) => a - b);
  const mid = Math.floor(values.length / 2);
  return {
    min: values[0],
    median: values.length % 2 ? values[mid] : (values[mid - 1] + values[mid]) / 2,
    max: values.at(-1),
  };
}
for (const [id, body] of Object.entries(bodies)) {
  const bodyId = Number(id);
  const paths = new Set();
  let nativeFrames = 0;
  const groups = {};
  const logicalBounds = {};
  for (const [group, action] of Object.entries(body.actions ?? {})) {
    const directions = {};
    const widths = [];
    const heights = [];
    for (const [dir, frames] of Object.entries(action.dirs ?? {})) {
      const native = frames.filter(frame => frame?.customFile);
      if (native.length === 0) continue;
      directions[dir] = native.length;
      nativeFrames += native.length;
      for (const { customFile, w, h } of native) {
        paths.add(customFile);
        if (Number.isFinite(w) && Number.isFinite(h)) {
          widths.push(w);
          heights.push(h);
        }
      }
    }
    if (Object.keys(directions).length) groups[group] = directions;
    if (widths.length) logicalBounds[group] = { w: dimensions(widths), h: dimensions(heights) };
  }
  pathsByBody.set(bodyId, { paths, nativeFrames, groups, logicalBounds });
  for (const path of paths) {
    const existing = owners.get(path);
    if (existing) existing.push(bodyId);
    else owners.set(path, [bodyId]);
  }
}

const compact = values => Object.fromEntries(Object.entries(values).map(([key, field]) => [key, compactOccurrence(field)]));
const candidates = [];
for (const [body, entries] of rolesBySource) {
  const type = index.mobTypes?.[body]?.type ?? 'UNKNOWN';
  if (!values['include-people'] && /^(HUMAN|EQUIPMENT)$/i.test(type)) continue;
  const { paths, nativeFrames, groups, logicalBounds } = pathsByBody.get(body);
  const exists = [...paths].filter(path => published.has(path)).length;
  const missing = paths.size - exists;
  if (!values.all && missing === 0) continue;
  const roles = [...entries.values()].map(role => ({ ...role, spawns: compact(roleUse.get(role.kind)) }));
  roles.sort((a, b) => b.spawns.defaults.groups - a.spawns.defaults.groups
    || b.spawns.xmlLoader.groups - a.spawns.xmlLoader.groups
    || b.spawns.xmlConfigured.groups - a.spawns.xmlConfigured.groups
    || a.kind.localeCompare(b.kind));
  if (bodyFilter.size && !bodyFilter.has(body) && !roles.some(role => bodyFilter.has(role.serverBody))) continue;
  if (query && !roles.some(role => query.test(role.kind) || query.test(role.name))) continue;
  const sharing = new Set();
  for (const path of paths) {
    for (const owner of owners.get(path)) if (owner !== body) sharing.add(owner);
  }
  candidates.push({
    body, type, sourceBodyConv: index.bodyConv?.[body] ?? null, sourceAlias: index.aliases?.[body] ?? null,
    nativeFrames, nativeSourceKeys: paths.size, publishedSourceKeys: exists, missingSourceKeys: missing,
    groups, logicalBounds, spawns: compact(sourceUse.get(body) ?? initial()),
    sharedSourceKeyBodies: [...sharing].sort((a, b) => a - b), roles,
  });
}

candidates.sort((a, b) => b.spawns.defaults.groups - a.spawns.defaults.groups
  || b.spawns.xmlLoader.groups - a.spawns.xmlLoader.groups
  || b.spawns.xmlConfigured.groups - a.spawns.xmlConfigured.groups
  || b.missingSourceKeys - a.missingSourceKeys || a.body - b.body);

const report = {
  xmlMonsterDryRun: xmlResult,
  unrecognizedConfiguredXmlNames: configuredRawMisses.size,
  matchingBodies: candidates.length,
  unresolvedNativeRoles: [...unresolved.values()].filter(role =>
    (!bodyFilter.size || bodyFilter.has(role.serverBody)) && (!query || query.test(role.kind) || query.test(role.name))),
  bodies: limit === 0 ? candidates : candidates.slice(0, limit),
};
if (values.json) {
  console.log(JSON.stringify(report, null, 2));
} else {
  console.log(`XML loader accepts ${xmlResult.added} monster groups and drops ${xmlResult.dropped} groups in the dry run.`);
  console.table(report.bodies.map(({ body, type, missingSourceKeys, nativeSourceKeys, spawns, roles }) => ({
    body, type, missing: `${missingSourceKeys}/${nativeSourceKeys}`,
    defaults: spawns.defaults.groups, xmlLoader: spawns.xmlLoader.groups, xmlConfigured: spawns.xmlConfigured.groups,
    roles: roles.slice(0, 5).map(role => role.kind + (role.serverBody === body ? '' : ` (${role.serverBody})`)).join(', ')
      + (roles.length > 5 ? ` and ${roles.length - 5} more` : ''),
  })));
  if (report.unresolvedNativeRoles.length) {
    console.log(`No native source route for ${report.unresolvedNativeRoles.length} matching roles. Use --json for details.`);
  }
}
