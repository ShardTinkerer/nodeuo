import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { MAX_MODEL_BYTES, normalizeCatalogue } from '../../../client/src/shared/model-catalogue.js';
import { syncClientCatalogueBuild } from './client-gump-catalog.js';

const FILE = 'client-models.json';
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');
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
export function modelRoutes({ clientRoot, saveDir }) {
  const file = path.join(clientRoot, 'public', FILE);
  const api = '/api/studio/client-models';
  const readOnly = process.env.UO_LAB_CHILD === '1';
  return [
    {
      method: 'GET',
      path: api,
      run() {
        try {
          return { ...readSource(file), readOnly };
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
          const bytes = Buffer.from(JSON.stringify(data) + '\n');
          if (bytes.length > MAX_MODEL_BYTES) return { error: 'The model catalogue exceeds 1 MiB.' };
          const before = readSource(file);
          if (before.revision !== body.revision)
            return {
              error: 'Another editor changed this catalogue. Reload before publishing.',
              conflict: true,
            };
          const revision = digest(bytes);
          if (revision !== before.revision) {
            fs.mkdirSync(path.dirname(file), { recursive: true });
            fs.writeFileSync(temp, bytes, { flag: 'wx' });
            staged = true;
            if (before.revision !== 'new') backup(file, saveDir);
            fs.renameSync(temp, file);
            staged = false;
          }
          const dist = syncClientCatalogueBuild(file, FILE);
          return { ok: true, revision, dist, before: before.data.entries.length, after: data.entries.length };
        } catch (e) {
          return { error: e.message };
        } finally {
          if (staged) fs.rmSync(temp, { force: true });
        }
      },
    },
  ];
}
