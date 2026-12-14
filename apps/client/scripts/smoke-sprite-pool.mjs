import assert from 'node:assert/strict';
import { Texture, TextureSource } from 'pixi.js';
import {
  acquireSprite, acquireUiSprite, LandMeshPool, releaseSprite,
  releaseUiSprite, SpritePool, spriteLeaseValid,
} from '../src/renderer/sprite-pool.js';

const worldSprite = acquireSprite(Texture.EMPTY);
releaseSprite(worldSprite);
const uiSprite = acquireUiSprite(Texture.EMPTY);
assert.notEqual(
  uiSprite,
  worldSprite,
  'UI and world pools must never exchange Pixi Sprite instances',
);
releaseUiSprite(uiSprite);

const pool = new SpritePool(2, 0);
const first = pool.acquire(Texture.EMPTY);
const generation = first._uoPoolGeneration;
assert.equal(spriteLeaseValid(first, generation), true, 'fresh sprite lease must be valid');
first.pivot.set(9, 7);
first.skew.set(0.2, -0.3);
first.eventMode = 'none';
first.cursor = 'pointer';
first.hitArea = { contains: () => true };
first.alpha = 0.2;
pool.release(first);
pool.release(first);
assert.equal(pool.stats().free, 1, 'double release must not put the same sprite into the pool twice');

assert.notEqual(first._uoPoolGeneration, generation, 'release invalidates pending animation callbacks');
assert.equal(spriteLeaseValid(first, generation), false, 'released sprite invalidates its old lease');

const reused = pool.acquire();
assert.equal(reused, first, 'pool should reuse the released sprite');
assert.equal(reused.texture, Texture.EMPTY, 'acquire without texture must not retain stale atlas art');
assert.deepEqual([reused.pivot.x, reused.pivot.y], [0, 0]);
assert.deepEqual([reused.skew.x, reused.skew.y], [0, 0]);
assert.equal(reused.eventMode, undefined);
assert.equal(reused.cursor, undefined);
assert.equal(reused.hitArea, null);
assert.equal(reused.alpha, 1);
assert.ok(reused._uoPoolGeneration > generation, 'reacquire gets a distinct ownership generation');
assert.equal(
  spriteLeaseValid(reused, generation),
  false,
  'an old animation registry must not own a sprite after pool reuse',
);
assert.equal(
  spriteLeaseValid(reused, reused._uoPoolGeneration),
  true,
  'the reacquired sprite exposes only its new lease',
);

pool.release(reused);
pool.destroyAll();

const sizePool = new SpritePool(1, 0);
const icon = new Texture({ source: new TextureSource({ width: 44, height: 33 }) });
const alternate = new Texture({ source: new TextureSource({ width: 28, height: 47 }) });
const oldPanel = sizePool.acquire(Texture.WHITE);
oldPanel.width = 462;
oldPanel.height = 352;
sizePool.release(oldPanel);
const newIcon = sizePool.acquire(icon);
assert.equal(newIcon, oldPanel);
assert.deepEqual([newIcon.width, newIcon.height], [44, 33], 'a new lease uses the icon’s natural dimensions');
newIcon.texture = alternate;
assert.deepEqual([newIcon.width, newIcon.height], [28, 47], 'a later texture swap cannot restore a previous lease’s size');
newIcon.width = 55;
newIcon.height = 75;
newIcon.texture = icon;
assert.deepEqual([newIcon.width, newIcon.height], [55, 75], 'intentional dimensions persist within the current lease');
sizePool.release(newIcon);
sizePool.destroyAll();
icon.destroy(true);
alternate.destroy(true);

let spriteNow = 500;
let spriteFrame = 10;
const delayedSprites = new SpritePool(3, 80, () => spriteNow, () => spriteFrame);
const staleSprite = delayedSprites.acquire(Texture.EMPTY);
delayedSprites.release(staleSprite);
const immediateSprite = delayedSprites.acquire(Texture.EMPTY);
assert.notEqual(immediateSprite, staleSprite, 'sprite must not be reused while its previous GPU draw may still be queued');
delayedSprites.release(immediateSprite);
spriteNow += 81;
const wallClockOnlySprite = delayedSprites.acquire(Texture.EMPTY);
assert.notEqual(wallClockOnlySprite, immediateSprite, 'elapsed wall time without rendered frames must not end GPU quarantine');
delayedSprites.release(wallClockOnlySprite);
spriteFrame += 2;
const reusableSprite = delayedSprites.acquire(Texture.EMPTY);
assert.equal(reusableSprite, immediateSprite, 'sprite becomes reusable after the frame quarantine');
delayedSprites.release(reusableSprite);
delayedSprites.destroyAll();

// Land meshes of the same vertex count may use a different triangulation.
// Their pooled index buffer must follow the new tile.
const meshPool = new LandMeshPool(1, 0);
const firstMesh = meshPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
  new Uint32Array([0, 1, 2]),
);
meshPool.release(firstMesh);
const nextIndices = new Uint32Array([0, 1, 3, 0, 3, 2]);
const reusedMesh = meshPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]),
  nextIndices,
);
assert.equal(reusedMesh, firstMesh, 'land mesh pool should reuse the released mesh');
assert.deepEqual(
  Array.from(reusedMesh.geometry.indexBuffer.data),
  Array.from(nextIndices),
  'reused land mesh must replace its stale index topology',
);
meshPool.release(reusedMesh);
meshPool.destroyAll();

// A clipped shoreline can exceed Pixi's automatic batching vertex limit.
// Its released instance must stay ineligible for a smaller, batched slope.
const topologyPool = new LandMeshPool(2, 0);
const shoreVertices = new Float32Array(202);
const slopeVertices = new Float32Array(50);
const shore = topologyPool.acquire(Texture.EMPTY, shoreVertices, shoreVertices.slice(), nextIndices);
assert.equal(shore.batched, false);
topologyPool.release(shore);
const slope = topologyPool.acquire(Texture.EMPTY, slopeVertices, slopeVertices.slice(), nextIndices);
assert.notEqual(slope, shore, 'a slope must not reuse an unbatched shoreline mesh');
assert.equal(slope.batched, true);
topologyPool.release(slope);
assert.equal(topologyPool.acquire(Texture.EMPTY, shoreVertices, shoreVertices.slice(), nextIndices), shore);
topologyPool.release(shore);
topologyPool.destroyAll();

// Production meshes are deliberately not recycled while Pixi may still have
// a render instruction for their old owner queued in the current frame.
let now = 1000;
let meshFrame = 20;
const quarantinedPool = new LandMeshPool(2, 120, () => now, () => meshFrame);
const oldMesh = quarantinedPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Uint32Array([0, 1, 2]),
);
quarantinedPool.release(oldMesh);
const freshMesh = quarantinedPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Uint32Array([0, 1, 2]),
);
assert.notEqual(freshMesh, oldMesh, 'land mesh must not be reused inside its GPU quarantine window');
quarantinedPool.release(freshMesh);
now += 121;
const wallClockOnlyMesh = quarantinedPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Uint32Array([0, 1, 2]),
);
assert.notEqual(wallClockOnlyMesh, freshMesh, 'elapsed wall time without rendered frames must not recycle a land mesh');
quarantinedPool.release(wallClockOnlyMesh);
meshFrame += 2;
const safeMesh = quarantinedPool.acquire(
  Texture.EMPTY,
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Float32Array([0, 0, 1, 0, 0, 1]),
  new Uint32Array([0, 1, 2]),
);
assert.equal(safeMesh, freshMesh, 'land mesh becomes reusable after the quarantine window');
quarantinedPool.release(safeMesh);
quarantinedPool.destroyAll();
console.log('[smoke:sprite-pool] ok');
