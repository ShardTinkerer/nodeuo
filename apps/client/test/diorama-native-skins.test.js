import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { anatomyRecords } from '../src/shared/anatomy-pack.js';
import { MAX_RIG_BYTES } from '../src/shared/model-rig.js';
import { makeRigPacket, unpackRig } from '../src/renderer/diorama-rig-packet.js';
import { prepareRig } from '../src/renderer/diorama-rig.js';
import { indexModels, loadDioramaOverrides, resolveVariant } from '../src/renderer/diorama-overrides.js';

const bytes = (file) => readFileSync(new URL('../public/client-rigs/' + file, import.meta.url));
const native = JSON.parse(bytes('anatomy/index.json'));
const stock = JSON.parse(bytes('stock.json'));
const empty = { schema: 3, entries: [] };
const tables = indexModels(empty, stock, native);
const pick = (body, species, actor = {}, catalog = tables) =>
  resolveVariant(catalog.body.get(body), { body, species, ...actor });
const skeleton = stock.entries.find((r) => r.id === 50);

describe('built-in anatomy collection', () => {
  it('resolves every definition with distinct defaults per profile', () => {
    const rows = native.entries.filter((e) => e.category === 'registry');
    const chosen = new Set();
    expect(rows.length).toBeGreaterThanOrEqual(621);
    for (const { key, aliases, asset } of rows) {
      const [id, species, trait, mark, variant, corvid] = JSON.parse(key);
      const actor = { visualKey: aliases[0], trait, mark, variant, corvid, humanoid: species === 'person' };
      const kind = actor.humanoid ? undefined : species;
      chosen.add(pick(id, kind, actor).asset);
      expect(pick(id, kind, { ...actor, previewSource: 'native' }).asset).toBe(asset);
    }
    expect(chosen.size).toBe(rows.length);
    expect(stock.entries.every((e) => chosen.has(e.asset))).toBe(true);
    expect(pick(7, 'orc', { visualKey: 'orc-mage' }).asset).not.toBe(
      pick(7, 'orc', { visualKey: 'orc-captain' }).asset,
    );
  });
  it('distinguishes smaller species even on the same legacy body', () => {
    for (const [id, species, alias] of [
      [52, 'serpent', 'parasitic-eel'],
      [51, 'slime', 'acid-slug'],
      [51, 'slime', 'nature-fury'],
      [787, 'beetle', 'rock-mite'],
    ]) {
      expect(pick(id, species, { visualKey: alias }).asset).not.toBe(pick(id, species).asset);
    }
  });
  it('preserves local overrides, pack switches and procedural previews', () => {
    const overlay = indexModels(
      { ...empty, entries: [{ ...skeleton, pack: undefined, color: '#88aabb' }] },
      stock,
      native,
    );
    expect(pick(50, 'skeleton', {}, overlay).color).toBe('#88aabb');
    expect(pick(50, 'skeleton').asset).toBe(skeleton.asset);
    const local = indexModels({ ...empty, disabledPacks: ['starter'] }, stock, native);
    expect(pick(50, 'skeleton', {}, local).nativeSkin).toBe(true);
    expect(pick(50, 'skeleton', { previewSource: 'procedural' })).toBeUndefined();
    expect(indexModels({ ...empty, disabledPacks: ['starter', 'anatomy'] }, stock, native)).toBeNull();
  });
  it('keeps equipped people, ghosts, mounts and gesturing NPCs dynamic', () => {
    for (const state of [
      { self: true },
      { ghost: true },
      { mounted: true },
      { hue: 11 },
      { gear: { 5: { id: 123 } } },
    ])
      expect(pick(400, undefined, { humanoid: true, ...state })).toBeUndefined();
    const [id] = JSON.parse(native.entries.find((e) => JSON.parse(e.key)[1] === 'humanoid').key);
    expect(pick(id, 'humanoid')).toBeDefined();
    for (const state of [{ sitting: true }, { activity: 'read' }, { talking: true }, { equip: 1 }])
      expect(pick(id, 'humanoid', state)).toBeUndefined();
  });
  it('rejects duplicate profiles, invalid digests and malformed names', () => {
    const row = native.entries[0];
    for (const bad of [row, { ...row, asset: '../rig' }, { ...row, aliases: ['bad/name'] }])
      expect(() => anatomyRecords({ schema: 1, entries: bad === row ? [row, row] : [bad] })).toThrow();
  });
  it('decodes an actual skin and synchronizes a running stride across diagonal tiles', async () => {
    const record = { ...pick(50, 'skeleton', { previewSource: 'native' }) };
    const raw = bytes('anatomy/' + record.asset + '.rig');
    const { mesh } = unpackRig((await makeRigPacket(raw, record.asset)).packet);
    record.mesh = mesh;
    expect(mesh.rig.clips).toHaveLength(9);
    for (const dir of [3, 4]) {
      const phase = (t) =>
        prepareRig(
          record,
          { x: dir === 3 ? t : 0, y: 0, z: t, dir, stride: 0.1, running: true, serial: dir },
          100 * t,
        ).phase;
      expect([phase(0), phase(1), phase(2)]).toEqual([0, 0.5, 0]);
    }
    await expect(makeRigPacket(raw, '0'.repeat(64))).rejects.toThrow(/digest/);
    const oversized = gzipSync(new Uint8Array(MAX_RIG_BYTES + 1));
    await expect(makeRigPacket(oversized, record.asset)).rejects.toThrow(/Oversized/);
  });
});

describe('partial pack availability', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });
  it('still streams a starter rig after a different index times out', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('window', { location: { origin: 'http://localhost' } });
    const fetcher = vi.fn((url, { signal }) => {
      if (url.includes('anatomy/'))
        return new Promise((_, reject) => signal.addEventListener('abort', () => reject(Error('timeout'))));
      if (url.includes(skeleton.asset)) return Promise.resolve(new Response(bytes(skeleton.asset + '.json')));
      return Promise.resolve(Response.json(url.endsWith('stock.json') ? stock : empty));
    });
    vi.stubGlobal('fetch', fetcher);
    const src = loadDioramaOverrides(() => {});
    try {
      await vi.advanceTimersByTimeAsync(6100);
      const rec = pick(50, 'skeleton', {}, src.value);
      src.value.requestRig(rec);
      expect(fetcher.mock.calls.at(-1)[0]).toContain(skeleton.asset);
      await vi.waitFor(() => expect(src.value.rigRevision).toBe(1));
    } finally {
      src.destroy();
    }
  });
});
