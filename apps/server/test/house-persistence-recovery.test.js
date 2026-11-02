import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { importWorldJsonSync, loadHousesSync, snapshotWorld } from '../src/world/persistence.js';
import { World } from '../src/world/world.js';

const directories = [];
afterEach(() => {
  vi.restoreAllMocks();
  for (const directory of directories.splice(0)) fs.rmSync(directory, { recursive: true, force: true });
});

describe('legacy world JSON recovery', () => {
  it.each(['json.bak', 'json.gz.bak'])('recovers a %s backup after an unreadable gzip primary', (extension) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uo-json-recovery-'));
    directories.push(directory);
    const source = new World();
    const mobile = source.createMobile({ name: 'Alice', x: 10, y: 20, map: 1 });
    const payload = JSON.stringify(snapshotWorld(source));
    fs.writeFileSync(path.join(directory, 'world.json.gz'), 'broken gzip');
    fs.writeFileSync(path.join(directory, `world.${extension}`),
      extension.includes('.gz') ? zlib.gzipSync(payload) : payload);
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const restored = new World();
    expect(importWorldJsonSync(restored, directory)).toBe(true);
    expect(restored.mobiles.get(mobile.serial)?.name).toBe('Alice');
  });
});

describe('house save recovery', () => {
  it.each(['json.bak', 'json.gz.bak'])('recovers a %s backup after invalid primary JSON', (extension) => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uo-house-recovery-'));
    directories.push(directory);
    fs.writeFileSync(path.join(directory, 'houses.json'), '{truncated');
    const snapshot = JSON.stringify({ version: 1, nextHouseId: 8,
      houses: [{ id: 7, ownerSerial: 123, ownerName: 'Alice', coowners: [456], tiles: [{ x: 1 }] }] });
    fs.writeFileSync(path.join(directory, `houses.${extension}`),
      extension.includes('.gz') ? zlib.gzipSync(snapshot) : snapshot);
    const registry = { houses: new Map(), rebuildIndexes: vi.fn() };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(loadHousesSync(registry, directory)).toBe(1);
    expect(registry.houses.get(7)).toMatchObject({ ownerSerial: 123, ownerName: 'Alice' });
    expect(registry.houses.get(7).coowners.has(456)).toBe(true);
    expect(registry.nextHouseId).toBe(8);
    expect(registry.rebuildIndexes).toHaveBeenCalledOnce();
  });

  it('tries the backup after a syntactically valid primary with an invalid snapshot shape', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uo-house-recovery-'));
    directories.push(directory);
    fs.writeFileSync(path.join(directory, 'houses.json'), '{}');
    fs.writeFileSync(path.join(directory, 'houses.json.bak'), JSON.stringify({ version: 1, houses: [] }));
    const registry = { houses: new Map([[99, {}]]), rebuildIndexes: vi.fn() };
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(loadHousesSync(registry, directory)).toBe(0);
    expect(registry.houses.size).toBe(0);
    expect(registry.rebuildIndexes).toHaveBeenCalledOnce();
  });

  it('loads the freshest primary after switching between gzip and JSON saves', () => {
    const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'uo-house-recovery-'));
    directories.push(directory);
    const older = path.join(directory, 'houses.json.gz');
    fs.writeFileSync(older, zlib.gzipSync(JSON.stringify({ version: 1, houses: [{ id: 1 }] })));
    fs.utimesSync(older, new Date('2020-01-01'), new Date('2020-01-01'));
    fs.writeFileSync(path.join(directory, 'houses.json'), JSON.stringify({ version: 1, houses: [{ id: 2 }] }));
    const registry = { houses: new Map() };
    expect(loadHousesSync(registry, directory)).toBe(1);
    expect([...registry.houses.keys()]).toEqual([2]);
  });
});
