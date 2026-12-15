// Offline audit of the native 2D mobile atlas. Optional --verify reads every
// published PNG and KTX2 byte. No browser, asset server or world is required.
import { createHash } from 'node:crypto';
import { closeSync, fstatSync, openSync, readFileSync, readSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { assets } from '../../apps/client/src/assets/asset-manager.js';
import { equipmentPaperdollGump } from '../../apps/client/src/assets/equipment-art.js';
import { staticArtEntry } from '../../apps/client/src/shared/tiledata.js';
import { FLAG_ANIMATION, FLAG_DOOR, FLAG_WEARABLE } from '../../apps/client/src/shared/tiledata-flags.js';
import { Action, MobileAnimation, resolveGroup, resolveRenderableGroup } from '../../apps/client/src/renderer/mobile-animation.js';
import { MonsterRegistry } from '../../apps/server/src/world/monsters.js';
import { NpcRegistry } from '../../apps/server/src/world/npcs.js';
import registerCatalog from '../../apps/scripts/src/npcs/00-servuo-mobile-catalog.js';
import registerMobiles from '../../apps/scripts/src/npcs/servuo-p1-mobiles.js';
import registerSeaNpcs from '../../apps/scripts/src/items/definitions/boats-extra.js';
import registerQuestContent from '../../apps/scripts/src/quests/_quest-content.js';
import { DUEL_OPPONENT } from '../../apps/scripts/src/quests/haochi.js';
import { validateAnimationManifest, validateAnimationShardIndex } from '../../packages/extractor/anim.js';

const { values } = parseArgs({
  options: {
    assets: { type: 'string' },
    verify: { type: 'boolean' },
    items: { type: 'boolean' },
    json: { type: 'boolean' },
    help: { type: 'boolean', short: 'h' },
  },
});
if (values.help) {
  console.log('node tools/audit/mobile-appearance.mjs [--assets <directory>] [--verify] [--items] [--json]');
  process.exit(0);
}

const root = resolve(import.meta.dirname, '../..');
const assetsDir = resolve(values.assets ?? join(root, 'apps/client/public/assets'));
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

function checkPage(row, index, compressed = false) {
  const path = join(assetsDir, row.file);
  const fd = openSync(path, 'r');
  try {
    const header = Buffer.alloc(28);
    if (fstatSync(fd).size !== row.bytes || readSync(fd, header) !== header.length) {
      throw new Error(`Invalid file size for ${row.file}`);
    }
    const signature = compressed ? 'ab4b5458203230bb0d0a1a0a' : '89504e470d0a1a0a0000000d49484452';
    const width = compressed ? header.readUInt32LE(20) : header.readUInt32BE(16);
    const height = compressed ? header.readUInt32LE(24) : header.readUInt32BE(20);
    if (!header.toString('hex').startsWith(signature) || width !== index.atlasW || height !== index.atlasH) {
      throw new Error(`Invalid page header or dimensions for ${row.file} (${width} × ${height})`);
    }
  } finally {
    closeSync(fd);
  }
  if (values.verify && sha256(readFileSync(path)) !== row.sha256) {
    throw new Error(`Page SHA-256 mismatch for ${row.file}`);
  }
}

function loadAtlas() {
  const { revision, ...index } = readJson(join(assetsDir, 'mobiles-atlas-index.json'));
  if (sha256(JSON.stringify(index)) !== revision) throw new Error('Mobile atlas index revision mismatch');
  const { shards } = validateAnimationShardIndex(index);
  const bodies = {};
  for (const [group, row] of Object.entries(index.shards)) {
    const data = readFileSync(join(assetsDir, row.file));
    if (data.length !== row.bytes || sha256(data) !== row.sha256) {
      throw new Error(`Shard integrity mismatch for ${row.file}`);
    }
    const shard = JSON.parse(data);
    const ids = Object.keys(shard.bodies).map(Number);
    if (shard.schemaVersion !== 1 || shard.group !== Number(group) || shard.shardSize !== index.shardSize
        || ids.length !== row.bodyCount || ids[0] !== row.firstBody || ids.at(-1) !== row.lastBody
        || ids.some((id, i) => id !== row.bodyIds[i] || Math.floor(id / index.shardSize) !== shard.group)) {
      throw new Error(`Unexpected body list or schema in ${row.file}`);
    }
    Object.assign(bodies, shard.bodies);
  }
  // The extractor's validator checks conversion targets and every packed
  // rectangle, including unreferenced equipment and non-locomotion actions.
  const stats = validateAnimationManifest({ ...index, bodies });
  let compressedPages = 0;
  for (let page = 0; page < stats.pages; page++) {
    const row = index.pages?.[page];
    if (!row) throw new Error(`Missing metadata for mobile atlas page ${page}`);
    checkPage(row, index);
    if (row.ktx2) {
      checkPage(row.ktx2, index, true);
      compressedPages++;
    }
  }
  // All shards have already been loaded. Use the complete manifest path to
  // prevent synchronous frame probes from scheduling requests in Node.
  delete index.shards;
  return { atlas: { ...index, bodies }, stats: { revision, shards, ...stats, compressedPages, pageHashesVerified: !!values.verify } };
}

function templates() {
  // Use isolated server registries so aliases, overrides and the lower-priority
  // compatibility catalog are resolved as they are at startup.
  const api = { monsters: new MonsterRegistry(), npcs: new NpcRegistry(), log: () => {} };
  const readData = name => readJson(join(root, 'apps/scripts/src/data', `${name}.json`));
  for (const type of ['monsters', 'npcs']) {
    for (const record of readData(`config/${type}`)) api[type].register(record);
  }
  const disposers = [];
  try {
    for (const register of [registerSeaNpcs, registerCatalog, registerMobiles, registerQuestContent]) {
      disposers.push(register(api));
    }
    if (!api.monsters.get(DUEL_OPPONENT.definitionId)) api.monsters.register(DUEL_OPPONENT);
    const sources = {
      monsters: [...api.monsters.templates.values()],
      npcs: [...api.npcs.templates.values()],
      regional: readData('world/regional-npcs'),
      quest: Object.entries(api.questNamed).map(([id, record]) => ({ id, ...record })),
    };
    const counts = {};
    const byBody = new Map();
    for (const [source, records] of Object.entries(sources)) {
      counts[source] = records.length;
      for (const record of records) {
        const body = record.bodyId ?? record.body;
        const name = `${source}/${record.definitionId ?? record.id}`;
        if (!Number.isInteger(body)) throw new Error(`Invalid body for ${name}`);
        if (!byBody.has(body)) byBody.set(body, []);
        byBody.get(body).push(name);
      }
    }
    return { counts, byBody };
  } finally {
    for (const dispose of disposers.reverse()) dispose?.();
  }
}

// Resolve the eight network directions through the client's own mirror rules.
// Skip texture prefetch since only frame metadata is needed here.
function facings() {
  const animation = new MobileAnimation();
  animation.prefetch = () => {};
  return ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'].map((name, i) => {
    animation.setDirection(i);
    return { name, direction: animation.direction };
  });
}

function probeCycle(body, nativeBody, direction, expected, selected) {
  // Inspect the entire selected cycle. A valid first frame can hide
  // a blank or substituted frame later in the same gait.
  let length = 1;
  let result = { status: 'direct' };
  const exact = selected === expected && assets.mobileActionExists(body, expected, direction);
  for (let frame = 0; frame < length; frame++) {
    const info = assets._mobileFrameMeta(body, selected, direction, frame);
    const details = { frame, body: info?.realBody, group: info?.action, direction: info?.direction };
    if (!info || (info.meta.w <= 2 && info.meta.h <= 2)) return { ...details, status: 'missing' };
    if (frame === 0) length = info.frameCount;
    if (info.direction !== direction) result = { ...details, status: 'otherFacing' };
    else if (info.realBody !== nativeBody && result.status !== 'otherFacing') {
      result = { ...details, status: 'substituteBody' };
    } else if (result.status === 'direct') {
      if (!exact) result = { ...details, status: 'alternateAction' };
      else if (nativeBody !== body || info.action !== expected) result = { status: 'alias' };
    }
  }
  return result;
}

function auditItems() {
  assets.tiledata = readJson(join(assetsDir, 'tiledata.json'));
  assets.gumpAtlas = readJson(join(assetsDir, 'gump-atlas.json'));
  assets.animdata = readJson(join(assetsDir, 'animdata.json'));
  const statics = readJson(join(assetsDir, 'static-atlas.json'));
  const result = { doors: 0, signs: 0, animated: 0, cycles: 0, wearables: 0, missingStatic: [], missingPlate: [] };
  const wearers = [400, 401, 605, 606, 666, 667];
  for (const [key, tile] of Object.entries(assets.tiledata.statics)) {
    if (!tile) continue;
    const id = Number(key);
    const sign = /\bsign(post)?\b/i.test(tile.name);
    if (tile.flags & FLAG_DOOR) result.doors++;
    if (sign) result.signs++;
    if (tile.flags & FLAG_ANIMATION) result.animated++;
    if (sign || (tile.flags & (FLAG_ANIMATION | FLAG_DOOR))) {
      const cycle = (tile.flags & FLAG_ANIMATION) && assets.animdata.entries[id];
      const ids = new Set([id]);
      if (cycle?.count) {
        result.cycles++;
        const delay = Math.max(1, cycle.interval | 0) * 100;
        for (let frame = 0; frame < cycle.count; frame++) ids.add(assets.currentAnimatedGraphic(id, frame * delay));
      }
      for (const graphic of ids) {
        if (!staticArtEntry(statics, graphic)) result.missingStatic.push({ id, name: tile.name, graphic });
      }
    }
    // Exclude unnamed placeholder records, non-worn layers and mount
    // tokens. Jewelry and backpacks can be visible on the paperdoll only.
    if (tile.name && (tile.flags & FLAG_WEARABLE) && tile.layer > 0 && tile.layer < 25 && tile.animId > 0) {
      result.wearables++;
      if (!wearers.some(body => equipmentPaperdollGump(assets, body, id))) {
        result.missingPlate.push({ id, name: tile.name, animation: tile.animId });
      }
    }
  }
  return result;
}

function audit() {
  const { atlas, stats } = loadAtlas();
  const { counts, byBody } = templates();
  assets.configureMobileAtlas(atlas);
  const directions = facings();
  const totals = { direct: 0, alias: 0, alternateAction: 0, substituteBody: 0, otherFacing: 0, missing: 0 };
  const flagged = [];
  for (const [body, names] of [...byBody].sort(([a], [b]) => a - b)) {
    const nativeBody = assets.mobileRenderBody(body);
    const issues = [];
    for (const action of [Action.Idle, Action.Walk, Action.Run]) {
      const expected = resolveGroup(body, action);
      for (const { name, direction } of directions) {
        const selected = resolveRenderableGroup(body, action, null, direction);
        const result = probeCycle(body, nativeBody, direction, expected, selected);
        totals[result.status]++;
        if (result.status !== 'direct' && result.status !== 'alias') {
          issues.push({ action, facing: name, expected, ...result });
        }
      }
    }
    if (issues.length) flagged.push({ body, names, issues });
  }
  return { stats, counts, uniqueBodies: byBody.size, totals, flagged, items: values.items ? auditItems() : undefined };
}

function printReport({ stats, counts, uniqueBodies, totals, flagged, items }) {
  console.log(`Native mobile atlas ${stats.revision.slice(0, 12)} · ${stats.shards} shards · ${stats.bodies} bodies · ${stats.frames} frames`);
  console.log(`${stats.pages} PNG and ${stats.compressedPages} KTX2 pages passed header and size checks${stats.pageHashesVerified ? ' and SHA-256 verification' : ''}.`);
  console.log(`${counts.monsters} monsters, ${counts.npcs} NPCs, ${counts.regional} regional and ${counts.quest} quest NPCs use ${uniqueBodies} bodies.`);
  const checks = Object.values(totals).reduce((total, count) => total + count, 0);
  console.log(`${checks} checks covering idle, walk and run across eight facings`);
  console.log(`  Direct ${totals.direct} · Native aliases ${totals.alias}`);
  const labels = {
    alternateAction: 'Alternate action',
    substituteBody: 'Substitute body',
    otherFacing: 'Different facing',
    missing: 'Missing or blank',
  };
  for (const [status, description] of Object.entries(labels)) {
    const ids = flagged.filter(row => row.issues.some(issue => issue.status === status)).map(row => row.body);
    const bodyCount = ids.length === 1 ? '1 body' : `${ids.length} bodies`;
    const list = ids.length ? ` [${ids.join(', ')}]` : '';
    console.log(`  ${description} ${totals[status]} · ${bodyCount}${list}`);
  }
  if (flagged.length) console.log('Use --json for affected template names, facings and resolved artwork.');
  if (items) {
    console.log(`${items.doors} door entries, ${items.signs} signs/posts, ${items.animated} animated tiles, ${items.cycles} cycles · ${items.missingStatic.length} missing graphics`);
    console.log(`${items.wearables} named wearable entries · ${items.missingPlate.length} without a plate on any wearer`);
  }
}

try {
  const report = audit();
  if (values.json) console.log(JSON.stringify(report, null, 2));
  else printReport(report);
  // A working substitute is valid. Only an unusable pose fails coverage.
  if (report.totals.missing || report.items?.missingStatic.length || report.items?.missingPlate.length) process.exitCode = 1;
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
