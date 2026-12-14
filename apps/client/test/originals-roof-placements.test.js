import assert from 'node:assert/strict';
import { test } from 'vitest';
import { leafRoofPlacement, parseLeafRoofPlacements } from '../src/assets/originals-roof-placements.js';

const northPitch = 0x2ba5, southPitch = 0x2ba6;
const reference = '/custom/nodeuo-originals/placements/leaf-roofs-01234567890123456789.json';
const art = name => ({ file: '/custom/nodeuo-originals/art/leaf-roofs/' + name + '.png', w: 48, h: 63, scale: 4 });
const payload = () => ({
  schemaVersion: 1, format: 'nodeuo.originals-leaf-roofs', facet: 5,
  art: { [northPitch]: { level: art('flat'), pitch: art('north') },
    [southPitch]: { level: art('flat'), pitch: art('south') } },
  placements: [
    { id: northPitch, x: 140, y: 23, z: 25, mode: 'pitch' },
    { id: northPitch, x: 140, y: 24, z: 22, mode: 'pitch' },
    { id: northPitch, x: 140, y: 24, z: 30, mode: 'level' },
    { id: southPitch, x: 180, y: 16, z: -2, mode: 'level' },
  ],
});
const manager = () => ({ graphicsVersion: 'originals', _originalArt: { leafRoofPlacements: { file: reference } } });
const ok = data => new Response(JSON.stringify(data), { headers: { 'Content-Type': 'application/json' } });

test('leaf roofs lazy-load one catalog and resolve exact facet, graphic, XY and elevation across blocks', async () => {
  const state = manager();
  let fetches = 0;
  const fetchIndex = (file, options) => {
    assert.equal(file, reference);
    assert.deepEqual(options, { cache: 'force-cache' });
    fetches++;
    return ok(payload());
  };
  const position = (id, x, y, z, facet = 5) => leafRoofPlacement(state, facet, id, x, y, z, fetchIndex);
  assert.equal(position(northPitch, 140, 23, 25, 4), null);
  assert.equal(position(0x2b95, 140, 23, 25), null);
  assert.equal(fetches, 0);
  const textures = await Promise.all([
    position(northPitch, 140, 23, 25), position(northPitch, 140, 24, 22),
    position(northPitch, 140, 24, 30), position(southPitch, 180, 16, -2),
    position(southPitch, 140, 24, 22), position(northPitch, 140, 24, 27),
    position(northPitch, 141, 24, 22),
  ]);
  assert.deepEqual(textures.map(t => t?.file ?? null), [
    art('north').file, art('north').file, art('flat').file, art('flat').file, null, null, null,
  ]);
  assert.deepEqual(textures[0], { file: art('north').file, width: 48, height: 63, scale: 4, gfxV2: true });
  assert.equal(fetches, 1);
});

test('other graphics modes, absent manifests and failed loads preserve ordinary art', async () => {
  const state = manager();
  let fetches = 0;
  const unavailable = () => {
    fetches++;
    return new Response('Temporary failure', { status: 503 });
  };
  for (const mode of ['classic', 'gfxv2']) {
    state.graphicsVersion = mode;
    assert.equal(leafRoofPlacement(state, 5, northPitch, 140, 23, 25, unavailable), null);
  }
  state.graphicsVersion = 'originals';
  state._originalArt.leafRoofPlacements = { file: 'https://example.invalid/placements.json' };
  assert.equal(leafRoofPlacement(state, 5, northPitch, 140, 23, 25, unavailable), null);
  assert.equal(fetches, 0);
  state._originalArt.leafRoofPlacements.file = reference;
  assert.equal(await leafRoofPlacement(state, 5, northPitch, 140, 23, 25, unavailable), null);
  assert.equal(await leafRoofPlacement(state, 5, northPitch, 140, 23, 25, unavailable), null);
  assert.equal(fetches, 1);
});

test('ill-shaped or ambiguous leaf placement documents cannot override ordinary art', () => {
  const edits = [
    p => { p.facet = 4; },
    p => { p.placements.push(p.placements[0]); },
    p => { p.placements[0] = null; },
    p => { p.placements[0].x = 1.7; },
    p => { p.placements[0].z = 130; },
    p => { p.placements[0].id = 1; },
    p => { p.placements[0].mode = 'custom'; },
    p => { p.art[northPitch].pitch.w = 49; },
    p => { p.art[northPitch].pitch.file = '/assets/base.png'; },
  ];
  for (const edit of edits) {
    const doc = payload();
    edit(doc);
    assert.equal(parseLeafRoofPlacements(doc), null);
  }
});
