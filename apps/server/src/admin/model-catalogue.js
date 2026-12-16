import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { gunzipSync } from 'node:zlib';
import { anatomyRecords } from '../../../client/src/shared/anatomy-pack.js';
import { MAX_MODEL_BYTES, normalizeCatalogue } from '../../../client/src/shared/model-catalogue.js';
import {
  MAX_RIG_BYTES,
  SHA256,
  matchesRigReference,
  normalizeRigMesh,
} from '../../../client/src/shared/model-rig.js';
import { syncClientCatalogueBuild } from './client-gump-catalog.js';

const FILE = 'client-models.json';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
function checkpoints(saveDir) {
  const dir = path.join(saveDir, 'client-model-backups');
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory()) return [];
  return fs
    .readdirSync(dir, { withFileTypes: true })
    .filter((row) => row.isFile() && /^client-models\.json\.\d{13}-[a-f0-9-]{36}$/.test(row.name))
    .map((row) => row.name.slice(FILE.length + 1))
    .sort()
    .reverse()
    .slice(0, 5)
    .map((id) => ({ id, time: Number(id.slice(0, 13)) }));
}
function readSource(file) {
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat) return { revision: 'new', data: { schema: 1, entries: [] } };
  if (!stat.isFile() || stat.size > MAX_MODEL_BYTES)
    throw Error('The model catalogue must be a regular JSON file up to 1 MiB.');
  const bytes = fs.readFileSync(file);
  return { revision: digest(bytes), data: normalizeCatalogue(JSON.parse(bytes.toString('utf8'))) };
}
function backup(file, saveDir) {
  const dir = path.join(saveDir, 'client-model-backups');
  fs.mkdirSync(dir, { recursive: true });
  const name = FILE + '.' + Date.now() + '-' + randomUUID();
  fs.copyFileSync(file, path.join(dir, name), fs.constants.COPYFILE_EXCL);
  try {
    const files = fs
      .readdirSync(dir)
      .filter((p) => p.startsWith(FILE + '.'))
      .sort()
      .reverse();
    for (const old of files.slice(5)) if (old !== name) fs.unlinkSync(path.join(dir, old));
  } catch {
    /* A stale checkpoint need not block the new edit. */
  }
}
function rigPath(dir, asset) {
  if (typeof asset !== 'string' || !SHA256.test(asset)) throw Error('Invalid 3D asset ID.');
  if (!fs.lstatSync(dir, { throwIfNoEntry: false })?.isDirectory())
    throw Error('Missing local rig directory.');
  return path.join(dir, asset + '.json');
}
function readAnatomy(dir) {
  const folder = path.join(dir, 'anatomy');
  if (!fs.lstatSync(folder, { throwIfNoEntry: false })?.isDirectory()) return;
  const file = path.join(folder, 'index.json');
  const stat = fs.lstatSync(file, { throwIfNoEntry: false });
  if (!stat?.isFile() || stat.size > MAX_MODEL_BYTES) return;
  const index = JSON.parse(fs.readFileSync(file, 'utf8'));
  anatomyRecords(index);
  return index;
}
function readRig(dir, asset) {
  let file = rigPath(dir, asset);
  let stat = fs.lstatSync(file, { throwIfNoEntry: false });
  const compressed = !stat;
  if (compressed && fs.lstatSync(path.join(dir, 'anatomy'), { throwIfNoEntry: false })?.isDirectory()) {
    file = path.join(dir, 'anatomy', asset + '.rig');
    stat = fs.lstatSync(file, { throwIfNoEntry: false });
  }
  if (!stat?.isFile() || stat.size > MAX_RIG_BYTES) throw Error('Missing or oversized local rig.');
  const raw = fs.readFileSync(file);
  const bytes = compressed ? gunzipSync(raw, { maxOutputLength: MAX_RIG_BYTES }) : raw;
  if (digest(bytes) !== asset) throw Error('The local rig digest does not match.');
  return normalizeRigMesh(JSON.parse(bytes.toString('utf8')));
}
function writeRig(dir, asset, bytes) {
  fs.mkdirSync(dir, { recursive: true });
  const file = rigPath(dir, asset);
  if (fs.existsSync(file)) {
    readRig(dir, asset);
    return;
  }
  const temp = file + '.tmp-' + randomUUID();
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx' });
    fs.renameSync(temp, file);
  } finally {
    fs.rmSync(temp, { force: true });
  }
}
// Store immutable animation streams separately. A rollback only changes the
// small manifest. Existing clients can finish using the previous version.
function stageRigs(data, dir, before) {
  const pending = new Map(),
    assets = new Set();
  for (const entry of data.entries) {
    if (!entry.mesh?.rig && !entry.asset) continue;
    if (!entry.license) throw Error('Choose a license before publishing a rig.');
    if ((entry.license.startsWith('CC-BY') || entry.license === 'Other') && !entry.credit)
      throw Error('Add the required attribution and license details.');
    if (entry.mesh?.rig) {
      const bytes = Buffer.from(JSON.stringify(entry.mesh));
      if (bytes.length > MAX_RIG_BYTES) throw Error('The packed rig exceeds 3 MiB.');
      entry.asset = digest(bytes);
      entry.faceCount = entry.mesh.faces.length / 4;
      pending.set(entry.asset, bytes);
      delete entry.mesh;
    } else if (
      !before.entries.some((e) => e.asset === entry.asset && JSON.stringify(e) === JSON.stringify(entry))
    ) {
      matchesRigReference(entry, readRig(dir, entry.asset));
    }
    assets.add(entry.asset);
  }
  return { pending, assets };
}
function syncBuild(file, dir, assets) {
  const dist = path.resolve(dir, '../../dist');
  if (
    assets.size &&
    fs.lstatSync(dist, { throwIfNoEntry: false })?.isDirectory() &&
    fs.lstatSync(path.join(dist, '.nodeuo-public-assets.json'), { throwIfNoEntry: false })?.isFile() &&
    fs.lstatSync(path.join(dist, FILE), { throwIfNoEntry: false })?.isFile()
  ) {
    try {
      const { schema, files } = JSON.parse(
        fs.readFileSync(path.join(dist, '.nodeuo-public-assets.json'), 'utf8'),
      );
      if (schema !== 1 || typeof files?.[FILE] !== 'string')
        return { updated: false, reason: 'unmanaged-build' };
      const out = path.join(dist, 'client-rigs');
      for (const asset of assets) {
        if (
          fs.lstatSync(out, { throwIfNoEntry: false })?.isDirectory() &&
          fs.lstatSync(rigPath(out, asset), { throwIfNoEntry: false })?.isFile()
        )
          continue;
        readRig(dir, asset);
        writeRig(out, asset, fs.readFileSync(rigPath(dir, asset)));
      }
    } catch (error) {
      return { updated: false, reason: 'build-update-failed', error: error.message };
    }
  }
  return syncClientCatalogueBuild(file, FILE);
}
export function modelRoutes({ clientRoot, saveDir, sharedCtx }) {
  const file = path.join(clientRoot, 'public', FILE);
  const rigs = path.join(clientRoot, 'public', 'client-rigs');
  const api = '/api/studio/client-models';
  const readOnly = process.env.UO_LAB_CHILD === '1';
  return [
    {
      method: 'GET',
      path: api,
      run({ query } = {}) {
        try {
          if (query?.has('asset')) return { mesh: readRig(rigs, query.get('asset')) };
          if (query?.get('bestiary') === '1') {
            const rows = [];
            for (const type of ['monsters', 'npcs']) {
              for (const { definitionId, bodyId, name } of sharedCtx?.[type]?.templates?.values?.() ?? []) {
                rows.push({ definitionId, bodyId, name, role: type === 'monsters' ? 'monster' : 'npc' });
              }
            }
            return { rows };
          }
          let stock, anatomy;
          if (fs.lstatSync(rigs, { throwIfNoEntry: false })?.isDirectory()) {
            try {
              stock = readSource(path.join(rigs, 'stock.json')).data;
            } catch {
              /* Optional packs cannot block edits. */
            }
            try {
              anatomy = readAnatomy(rigs);
            } catch {
              /* Keep the editable catalogue available during a damaged pack install. */
            }
          }
          // The 2D pickers only need a badge per ID. Avoid sending the
          // imported meshes, attribution and checkpoints to every picker.
          if (query?.get('summary') === '1') {
            const { data } = readSource(file);
            const enabled = (entry) => !data.disabledPacks?.includes(entry.pack);
            const starters = (stock?.entries ?? [])
              .filter(enabled)
              .map(({ kind, id }) => ({ kind, id, starter: true }));
            if (anatomy && enabled({ pack: 'anatomy' })) {
              const ids = new Set(starters.map((row) => row.id));
              for (const { key } of anatomy.entries) {
                const [id] = JSON.parse(key);
                if (!ids.has(id)) starters.push({ kind: 'body', id, starter: true });
                ids.add(id);
              }
            }
            return {
              readOnly,
              entries: [
                ...data.entries.filter(enabled).map(({ kind, id, variant }) => ({ kind, id, variant })),
                ...starters,
              ],
            };
          }
          const history = checkpoints(saveDir);
          const checkpoint = query?.get('checkpoint');
          if (checkpoint != null) {
            const selected = history.find((record) => record.id === checkpoint);
            if (!selected) return { error: 'This checkpoint is no longer available. Reload the studio.' };
            const source = readSource(path.join(saveDir, 'client-model-backups', FILE + '.' + selected.id));
            if (source.revision === 'new') return { error: 'The checkpoint has expired.' };
            // Return drafts only. Publishing must still compare the active
            // catalogue revision and preserve unrelated assignments.
            return { data: source.data, time: selected.time, readOnly: true };
          }
          return { ...readSource(file), stock, anatomy, readOnly, history };
        } catch (e) {
          return { error: e.message };
        }
      },
    },
    {
      method: 'PUT',
      path: api,
      run({ body }) {
        if (readOnly) return { error: 'Shared client assets are read only in GM Land.' };
        const temp = file + '.tmp-' + randomUUID();
        let staged = false;
        try {
          const data = normalizeCatalogue(body?.data);
          const before = readSource(file);
          if (before.revision !== body.revision)
            return {
              error: 'Another editor changed this catalogue. Reload before publishing.',
              conflict: true,
            };
          const { pending, assets } = stageRigs(data, rigs, before.data);
          const bytes = Buffer.from(JSON.stringify(data) + '\n');
          if (bytes.length > MAX_MODEL_BYTES) return { error: 'The model catalogue exceeds 1 MiB.' };
          const revision = digest(bytes);
          if (revision !== before.revision) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            for (const [asset, packed] of pending) writeRig(rigs, asset, packed);
            fs.writeFileSync(temp, bytes, { flag: 'wx' });
            staged = true;
            if (before.revision !== 'new') backup(file, saveDir);
            fs.renameSync(temp, file);
            staged = false;
          }
          const dist = syncBuild(file, rigs, assets);
          return {
            ok: true,
            revision,
            ...(pending.size ? { data } : {}),
            dist,
            history: checkpoints(saveDir),
            before: before.data.entries.length,
            after: data.entries.length,
          };
        } catch (e) {
          return { error: e.message };
        } finally {
          if (staged) fs.rmSync(temp, { force: true });
        }
      },
    },
  ];
}
