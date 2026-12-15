import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { gumpOverrideCandidate } from './gump-override.js';

const FILE = 'client-gumps.json';
export const CLIENT_GUMPS_KEY = '@client/' + FILE;

const isObject = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const trimmed = value => typeof value === 'string' ? value.trim() : '';

function controlPath(value) {
  const parts = Array.isArray(value) ? value : typeof value === 'string' ? value.trim().split(/[./]/) : [value];
  if (!parts.length || parts.some(part => !(
    (typeof part === 'number' || typeof part === 'string') && /^\d+$/.test(part) && Number.isSafeInteger(Number(part))
  ))) return null;
  return parts.map(Number).join('.');
}

// Both the draft check and publication use these rules. An omitted or null
// property inherits the JS constructor's value (e.g. fullscreen NPC dialogs).
export function validateClientGumps(data) {
  const errors = [];
  const ids = new Set();
  const classes = new Set();
  const types = new Set();
  function numeric(record, label, key, low, high, integer = false) {
    const value = record[key];
    if (value == null) return;
    if (!Number.isFinite(value) || value < low || value > high || (integer && !Number.isInteger(value))) {
      errors.push(`${label}.${key} must be ${integer ? 'an integer ' : ''}between ${low} and ${high}.`);
    }
  }
  function flags(record, label, keys) {
    for (const key of keys) {
      if (record[key] != null && typeof record[key] !== 'boolean') errors.push(`${label}.${key} must be boolean.`);
    }
  }
  function bounds(record, label) {
    for (const key of ['x', 'y']) numeric(record, label, key, -32768, 32767);
    for (const key of ['width', 'height']) numeric(record, label, key, 1, 8192);
    numeric(record, label, 'opacity', 0, 1);
  }
  function unique(set, value, label) {
    if (!value) return;
    if (set.has(value)) errors.push(`${label}: duplicate '${value}'.`);
    set.add(value);
  }
  function validateOne(record, i) {
    const base = `Gump ${i + 1}`;
    if (!isObject(record)) { errors.push(`${base}: expected an object.`); return; }
    const id = trimmed(record.definitionId);
    if (!id) { errors.push(`${base}: definitionId is required.`); return; }
    unique(ids, id, `${base}.definitionId`);
    if (record.scope !== 'client') errors.push(`${id}: scope must be 'client'.`);
    const className = trimmed(record.className);
    const type = trimmed(record.type);
    if (!className && !type) errors.push(`${id}: className or type is required.`);
    unique(classes, className, `${id}.className`);
    if (!className) unique(types, type, `${id}.type`);
    flags(record, id, ['abstract']);
    validateLayout(record, id);
    const candidate = gumpOverrideCandidate(record, 'client', id, errors);
    if (candidate) validateLayout(candidate, id + '.override.changes');
  }
  function validateLayout(record, id) {
    if (record.frame != null) {
      if (!isObject(record.frame)) errors.push(`${id}: frame must be an object.`);
      else {
        flags(record.frame, `${id}.frame`, ['enabled']);
        bounds(record.frame, `${id}.frame`);
      }
    }
    if (record.behavior != null) {
      if (!isObject(record.behavior)) errors.push(`${id}: behavior must be an object.`);
      else flags(record.behavior, `${id}.behavior`, ['enabled', 'canMove', 'canClose', 'canCloseWithEsc', 'canCloseWithRMB']);
    }
    const overrides = record.controlOverrides ?? [];
    if (!Array.isArray(overrides)) { errors.push(`${id}: controlOverrides must be an array.`); return; }
    if (overrides.length > 512) { errors.push(`${id}: at most 512 control overrides are allowed.`); return; }
    const targets = new Set();
    for (const [index, control] of overrides.entries()) {
      if (errors.length >= 100) break;
      const label = `${id}.controlOverrides[${index}]`;
      if (!isObject(control)) { errors.push(`${label}: expected an object.`); continue; }
      const key = trimmed(control.controlId);
      const childClass = trimmed(control.className);
      if (key) unique(targets, 'id:' + key, label);
      else if (control.path != null && !(typeof control.path === 'string' && !control.path.trim())) {
        const childPath = controlPath(control.path);
        if (childPath === null) errors.push(`${label}.path must use numeric child indices.`);
        else unique(targets, 'path:' + childPath, label);
      } else if (childClass) unique(targets, `class:${childClass}[${Number.isInteger(control.classIndex) ? control.classIndex : 0}]`, label);
      else errors.push(`${label}: controlId, path or className is required.`);
      flags(control, label, ['enabled', 'visible']);
      bounds(control, label);
      numeric(control, label, 'alpha', 0, 1);
      numeric(control, label, 'classIndex', 0, 0x7fffffff, true);
      for (const field of ['page', 'gumpId', 'artId', 'itemId']) numeric(control, label, field, 0, 0xffff, true);
      // Some local text controls use RGB while art controls use UO hue indices.
      numeric(control, label, 'hue', 0, 0xffffff, true);
      numeric(control, label, 'fontSize', 8, 48);
      if (control.fontWeight != null && ![400, 500, 600, 700].includes(control.fontWeight)) {
        errors.push(`${label}.fontWeight must be 400, 500, 600 or 700.`);
      }
      if (control.text != null && (typeof control.text !== 'string' || control.text.length > 16384)) {
        errors.push(`${label}.text must be a string of at most 16384 characters.`);
      }
    }
  }
  if (!Array.isArray(data)) errors.push('Client gump definitions must be an array.');
  else if (data.length > 2048) errors.push('Client gump definition limit is 2048.');
  else for (const [index, record] of data.entries()) {
    if (errors.length >= 100) break;
    validateOne(record, index);
  }
  return { ok: !errors.length, errors, warnings: [], records: Array.isArray(data) ? data.length : 0, domain: 'gumps' };
}

function stage(file, bytes) {
  const temp = `${file}.tmp-${randomUUID()}`;
  try {
    fs.writeFileSync(temp, bytes, { flag: 'wx' });
    return temp;
  } catch (error) {
    if (error.code !== 'EEXIST') fs.rmSync(temp, { force: true });
    throw error;
  }
}

function restore(file, bytes) {
  const temp = stage(file, bytes);
  try { fs.renameSync(temp, file); }
  finally { fs.rmSync(temp, { force: true }); }
}

// Only refresh a local, physical Vite build that already owns this public
// file. Publish all encodings together, without touching unrelated bundles
// or the incremental build manifest. The next build can simply recopy it.
export function syncClientGumpBuild(source) {
  return syncClientCatalogueBuild(source, FILE);
}
export function syncClientCatalogueBuild(source, name) {
  if (name !== FILE && name !== 'client-models.json') throw Error('Unsupported client catalogue.');
  const dist = path.resolve(path.dirname(source), '../dist');
  const target = path.join(dist, name);
  const manifest = path.join(dist, '.nodeuo-public-assets.json');
  const staged = new Map();
  const replaced = new Map();
  try {
    if (!fs.lstatSync(dist, { throwIfNoEntry: false })?.isDirectory()
        || !fs.lstatSync(manifest, { throwIfNoEntry: false })?.isFile()
        || !fs.lstatSync(target, { throwIfNoEntry: false })?.isFile()) {
      return { updated: false, reason: 'no-local-build' };
    }
    const { schema, files } = JSON.parse(fs.readFileSync(manifest, 'utf8'));
    if (schema !== 1 || typeof files?.[name] !== 'string') return { updated: false, reason: 'unmanaged-build' };
    const bytes = fs.readFileSync(source);
    staged.set(target, stage(target, bytes));
    for (const ext of ['.br', '.gz']) {
      const file = target + ext;
      const stat = fs.lstatSync(file, { throwIfNoEntry: false });
      if (!stat) continue;
      if (!stat.isFile()) return { updated: false, reason: 'unmanaged-encoding' };
      const encoded = ext === '.gz' ? zlib.gzipSync(bytes)
        : zlib.brotliCompressSync(bytes, { params: { [zlib.constants.BROTLI_PARAM_QUALITY]: 4 } });
      staged.set(file, stage(file, encoded));
    }
    for (const [file, temp] of staged) {
      const previous = fs.readFileSync(file);
      fs.renameSync(temp, file);
      replaced.set(file, previous);
    }
    return { updated: true };
  } catch (error) {
    // A locked sidecar must not leave the server answering with different
    // catalogues depending on the browser's Accept-Encoding.
    try {
      for (const [file, previous] of replaced) restore(file, previous);
    } catch (rollback) {
      return { updated: false, reason: 'build-rollback-failed', error: rollback.message };
    }
    return { updated: false, reason: 'build-update-failed', error: error.message };
  } finally {
    for (const temp of staged.values()) try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
  }
}

export function publishClientGumps({ source, saveDir, profiles, actor, body }) {
  const validation = validateClientGumps(body?.data);
  if (!validation.ok) return { error: validation.errors[0], errors: validation.errors, phase: 'validate' };
  const expected = body.expectedMtime == null ? null : Number(body.expectedMtime);
  if (expected !== null && !Number.isFinite(expected)) return { error: 'expectedMtime must be numeric' };
  let temp;
  try {
    const before = fs.lstatSync(source, { throwIfNoEntry: false });
    if (before && !before.isFile()) return { error: 'client gump catalogue must be a regular file' };
    const actual = before ? Math.trunc(before.mtimeMs) : null;
    if (expected !== null && actual !== Math.trunc(expected)) {
      return { error: 'client gump catalogue changed on disk since it was opened', conflict: true,
        expectedMtime: Math.trunc(expected), actualMtime: actual };
    }
    profiles.ensureWritableProfile({ actor });
    fs.mkdirSync(path.dirname(source), { recursive: true });
    let backup = null;
    const backupsDir = path.join(saveDir, 'client-gump-backups');
    if (before) {
      fs.mkdirSync(backupsDir, { recursive: true });
      backup = `${FILE}.bak.${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`;
      fs.copyFileSync(source, path.join(backupsDir, backup), fs.constants.COPYFILE_EXCL);
    }
    temp = stage(source, JSON.stringify(body.data, null, 2) + '\n');
    // Keep distinct concurrency tokens even on same-millisecond saves.
    if (before && Math.trunc(fs.statSync(temp).mtimeMs) === actual) {
      fs.utimesSync(temp, new Date(), new Date(actual + 2));
    }
    fs.renameSync(temp, source);
    temp = null;
    const stat = fs.statSync(source);
    let profile;
    try {
      profile = profiles.recordFile(CLIENT_GUMPS_KEY, { actor, message: 'Published client gump definitions' });
    } catch (error) {
      if (backup) {
        restore(source, fs.readFileSync(path.join(backupsDir, backup)));
        fs.utimesSync(source, before.atime, before.mtime);
      } else fs.unlinkSync(source);
      return { error: `profile update failed: ${error.message}`, rolledBack: true };
    }
    if (backup) {
      try {
        const files = fs.readdirSync(backupsDir).filter(name => name.startsWith(FILE + '.bak.')).sort().reverse();
        for (const stale of files.slice(5)) fs.unlinkSync(path.join(backupsDir, stale));
      } catch { /* retention must not prevent a successful publish */ }
    }
    const dist = syncClientGumpBuild(source);
    return { ok: true, path: CLIENT_GUMPS_KEY, size: stat.size, mtime: Math.trunc(stat.mtimeMs), backup, profile, dist,
      reloaded: { ok: true, scope: 'client-json', detail: 'Refresh the local browser client to load the updated catalogue.' } };
  } catch (error) {
    return { error: `write failed: ${error.message}` };
  } finally {
    if (temp) try { fs.rmSync(temp, { force: true }); } catch { /* best effort */ }
  }
}
