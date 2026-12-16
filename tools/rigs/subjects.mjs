import { loadBestiary } from '../audit/diorama-registry.mjs';
import { drawFigures, sampleFigure } from '../../apps/client/src/renderer/diorama-figures.js';
import { createGeometry } from '../../apps/client/src/renderer/diorama-geometry.js';
import { anatomyKey } from '../../apps/client/src/shared/anatomy-key.js';
import { walkingPose } from '../../apps/client/src/renderer/diorama-skeleton.js';
import { readFileSync } from 'node:fs';

const world = { player: { serial: 0 } };
const origin = { ox: 0, oz: 0, height: 0 };
const g = createGeometry(10000);
export function baseActor(body, name, visualKey) {
  return sampleFigure(
    { body, name, visualKey, serial: 1, equipment: new Map(), x: 0, y: 0, z: 0, direction: 4 },
    world,
    {},
    origin,
  );
}
export function subjects() {
  const groups = new Map();
  function add(body, name, visualKey, category) {
    const actor = baseActor(body, name, visualKey);
    const key = anatomyKey(actor);
    if (!groups.has(key)) groups.set(key, { key, actor, category, aliases: [] });
    if (visualKey) groups.get(key).aliases.push(visualKey);
  }
  for (const { bodyId, name, definitionId } of loadBestiary()) add(bodyId, name, definitionId, 'registry');
  const audit = JSON.parse(readFileSync('artifacts/sculpt/coverage.json', 'utf8'));
  for (const { id } of audit.extraBodies) add(id, '', undefined, 'script');
  for (const [, body] of audit.forms) add(body, '', undefined, 'form');
  for (const id of new Set([...groups.values()].map(({ actor }) => actor.body)))
    add(id, '', undefined, 'anonymous');
  return [...groups.values()];
}
export function render(actor, pose = 'idle', u = 0) {
  const phase = u * 2 * Math.PI;
  const walk = pose === 'walk' || pose === 'run';
  const { stride, lift } = walkingPose({ moving: walk, x: 0, y: u * 2 }, 4, pose === 'run');
  const m = {
    ...actor,
    bindSkin: true,
    frame: u * 32,
    frames: 32,
    stride,
    lift,
    breath: Math.sin(phase),
    running: pose === 'run',
    action: walk || pose === 'idle' || pose === 'death' ? undefined : pose,
    fall: pose === 'death' ? u : undefined,
  };
  g.reset();
  drawFigures(g, [m]);
  const { limited, data } = g.finish();
  if (limited || !data.length) throw Error('Empty or clipped geometry ' + anatomyKey(actor));
  return data.slice();
}
