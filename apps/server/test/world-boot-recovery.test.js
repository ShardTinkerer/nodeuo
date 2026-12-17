import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { World } from '../src/world/world.js';
import { loadWorldSync, saveWorldSync } from '../src/world/persistence.js';
import { getSchemaValueSync, openWorldDatabase, worldDatabasePath } from '../src/world/sqlite-store.js';

let dir;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'nodeuo-world-boot-'));
});
afterEach(() => {
  vi.restoreAllMocks();
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 3 });
});

function legacy() {
  return JSON.stringify({
    version: 0,
    mobiles: [{ serial: 1, name: 'Isla', isPlayer: true }],
    items: [{ serial: 0x40000000, itemId: 0xe75, layer: 21, parent: 1 }],
    worldMeta: { createWorldDone: true },
  });
}
function prepareWorld() {
  const world = new World();
  world.createMobile({ name: 'Keeper' });
  saveWorldSync(world, dir);
}
function mutate(sql) {
  const db = openWorldDatabase(dir);
  try { db.exec(sql); } finally { db.close(); }
}

function startIsolatedShard() {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^UO_|^NODE_OPTIONS$/i.test(key)));
  const main = fileURLToPath(new URL('../src/main.js', import.meta.url));
  return spawnSync(process.execPath, [main], {
    cwd: dir, timeout: 15_000, encoding: 'utf8', windowsHide: true,
    env: { ...env, UO_HOST: '127.0.0.1', UO_PORT: '0', UO_ALLOW_EPHEMERAL_PORT: '1',
      UO_SAVE_DIR: dir, UO_DEV_AUTO_ACCEPT: '0' },
  });
}

describe('world bootstrap recovery', () => {
  it('initialises an absent save directory once and restores even a deliberately empty world', () => {
    const fresh = path.join(dir, 'fresh');
    expect(loadWorldSync(new World(), fresh)).toBe(false);
    expect(getSchemaValueSync(fresh, 'legacy_players_imported')).toBe('1');
    fs.writeFileSync(path.join(fresh, 'players.json'), legacy());
    const restored = new World();
    expect(loadWorldSync(restored, fresh)).toBe(true);
    expect(restored.mobiles.size).toBe(0);
  });

  it('recovers v0 player chains from a compressed backup, then gives SQLite priority on reboot', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    fs.writeFileSync(path.join(dir, 'players.json.gz'), 'truncated');
    fs.writeFileSync(path.join(dir, 'players.json.gz.bak'), gzipSync(legacy()));
    const world = new World();
    expect(loadWorldSync(world, dir)).toBe(true);
    expect(world.mobiles.get(1).name).toBe('Isla');
    expect(world.items.get(0x40000000).parent).toBe(1);
    expect(world._createWorldDone).not.toBe(true);
    expect(getSchemaValueSync(dir, 'legacy_players_imported')).toBe('1');
    world.mobiles.get(1).name = 'New name';
    saveWorldSync(world, dir);
    const copy = new World();
    expect(loadWorldSync(copy, dir)).toBe(true);
    expect(copy.mobiles.get(1).name).toBe('New name');
  });

  it('does not complete a failed migration, including syntactically valid but damaged rows', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const file = path.join(dir, 'players.json');
    fs.writeFileSync(file, '{');
    fs.writeFileSync(file + '.bak', JSON.stringify({ mobiles: [{}] }));
    expect(() => loadWorldSync(new World(), dir)).toThrow(/No readable legacy/);
    expect(fs.existsSync(worldDatabasePath(dir))).toBe(false);
    fs.writeFileSync(file, legacy());
    expect(loadWorldSync(new World(), dir)).toBe(true);
  });

  it('reads the committed WAL without seeing an unfinished write', () => {
    prepareWorld();
    const db = openWorldDatabase(dir);
    try {
      db.prepare('UPDATE entities SET payload = ? WHERE serial = 1').run(JSON.stringify({ serial: 1, name: 'Committed' }));
      db.exec("BEGIN IMMEDIATE; UPDATE entities SET payload = '{';");
      const copy = new World();
      expect(loadWorldSync(copy, dir)).toBe(true);
      expect(copy.mobiles.get(1).name).toBe('Committed');
    } finally { db.close(); }
  });

  it('refuses a newer player format without marking the import complete', () => {
    const file = path.join(dir, 'players.json');
    fs.writeFileSync(file, JSON.stringify({ ...JSON.parse(legacy()), version: 999 }));
    expect(() => loadWorldSync(new World(), dir)).toThrow(/unsupported save version/);
    expect(fs.existsSync(worldDatabasePath(dir))).toBe(false);
  });

  it.each(['', 'damaged file'])('preserves a truncated database (%j)', bytes => {
    const file = worldDatabasePath(dir);
    fs.writeFileSync(file, bytes);
    expect(() => loadWorldSync(new World(), dir)).toThrow();
    expect(fs.readFileSync(file, 'utf8')).toBe(bytes);
  });

  it.each([
    "UPDATE entities SET payload = '{}'",
    "UPDATE world_meta SET payload = '[]'",
    "UPDATE world_meta SET payload = '{'",
    "UPDATE schema_info SET value = '999' WHERE key='schema_version'",
    'DROP TABLE entities',
  ])('leaves SQLite untouched, even with an older legacy backup present, after %s', (sql) => {
    prepareWorld();
    mutate(sql);
    fs.writeFileSync(path.join(dir, 'players.json'), legacy());
    const file = worldDatabasePath(dir);
    const before = fs.readFileSync(file);
    expect(() => loadWorldSync(new World(), dir)).toThrow();
    expect(fs.readFileSync(file).equals(before)).toBe(true);
  });

  it('does not recreate a missing SQLite file when there is a WAL to recover', () => {
    const file = worldDatabasePath(dir);
    fs.writeFileSync(file + '-wal', 'retained');
    expect(() => loadWorldSync(new World(), dir)).toThrow(/WAL/);
    expect(fs.existsSync(file)).toBe(false);
    expect(fs.readFileSync(file + '-wal', 'utf8')).toBe('retained');
  });

  it('exits the real server before account bootstrap, network listeners and autosave on a corrupt entity', () => {
    prepareWorld();
    mutate("UPDATE entities SET payload = '{'");
    const file = worldDatabasePath(dir);
    const before = fs.readFileSync(file);
    const boot = startIsolatedShard();
    expect(boot.error).toBeUndefined();
    expect(boot.status).toBe(1);
    expect(boot.stderr).toContain('Startup aborted before autosave');
    expect(boot.stderr).toContain('corrupt entity row');
    expect(boot.stdout).not.toMatch(/account\(s\)|listening/i);
    expect(fs.readFileSync(file).equals(before)).toBe(true);
  }, 20_000);

  it('stops before first login and autosave when the account import fails, without logging its contents', () => {
    const file = path.join(dir, 'accounts.json');
    fs.writeFileSync(file, 'private-account-fixture');
    const boot = startIsolatedShard();
    expect(boot.error).toBeUndefined();
    expect(boot.status).toBe(1);
    expect(boot.stderr).toContain('account initialization failed');
    expect(boot.stdout + boot.stderr).not.toContain('private-account-fixture');
    expect(boot.stdout).not.toMatch(/account\(s\)|listening|final save written/i);
    expect(fs.readFileSync(file, 'utf8')).toBe('private-account-fixture');
    expect(getSchemaValueSync(dir, 'legacy_accounts_imported')).not.toBe('1');
  }, 20_000);
});
