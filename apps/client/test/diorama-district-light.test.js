import { describe, it, expect } from 'vitest';
import { buildingHints, drawBuildings } from '../src/renderer/diorama-buildings.js';
import { facade, recessedBay, finishCode } from '../src/renderer/diorama-facade.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { airField, atmosphereKinds as K } from '../src/renderer/diorama-air-field.js';
import { skyConditions } from '../src/renderer/diorama-climate.js';
import { terrainField } from '../src/renderer/diorama-ground.js';
import { createTrails } from '../src/renderer/diorama-trails.js';
import { canopyTree, woodlandSeeds, woodlandFlight } from '../src/renderer/diorama-woodland.js';
import {
  contactMaterial,
  contactProfile,
  contactResponse,
  contactSide,
} from '../src/renderer/diorama-contact.js';
import { paintContact, paintSwing } from '../src/renderer/diorama-impact.js';
import { FLAG_WALL, FLAG_WINDOW, FLAG_ROOF } from '../src/shared/tiledata-flags.js';

function region(name = 'grass', half = 8) {
  const ground = [];
  for (let x = -half; x <= half + 1; x++)
    for (let z = -half; z <= half + 1; z++) ground.push({ known: true, name, id: 3, x, y: 0, z });
  return { ground, half, objects: [], houses: [], ox: 1459, oz: 1662, height: 0, map: 0 };
}
const cell = (x, z) => 4 * ((z + 32) * 64 + x + 32);
const effects = (rows, id) => Array.from(rows).filter((n, i) => i % 4 === 3 && (n & 63) === id);
const wall = (id, name, x = 0, z = 0) => ({ x, z, y: 0, id, name, flags: FLAG_WALL, axis: 'x', height: 20 });
const tree = (x, z) => ({ x, z, y: 0, name: 'oak tree', height: 22, id: 0xcca });

describe('Architectural finishes and light', () => {
  it('uses the actual local static palette with a deterministic fallback for both texture packs', () => {
    const item = wall(0x291, 'marble wall');
    const ink = buildingHints(item.id, { radarcol: { statics: { [item.id]: 0xb1a692 } } });
    const base = facade(item),
      local = facade({ ...item, ...ink });
    expect(local[0]).not.toBe(base[0]);
    expect(local.slice(1)).toEqual(base.slice(1));
    expect(local[2]).toBe('marble');
    expect(facade({ ...item, ...ink, color: 0x3720a6 })[0]).toBe(0x3720a6);
    expect(facade({ ...item, name: 'wooden wall' })).toBeUndefined();
    expect(facade(wall(0x57, 'sandstone wall'))).toBeUndefined();
    expect(facade(wall(0x57, 'stone wall'))[0]).not.toBe(facade(wall(0x1a, 'stone wall'))[0]);
  });
  it('encodes close marble, reed, stone and log treatments without changing the rigid vertex stride', () => {
    for (const [id, name] of [
      [0xf8, 'marble wall'],
      [0x1a5, 'rattan wall'],
      [0x158, 'sandstone wall'],
      [0x90, 'log wall'],
    ]) {
      const model = region(),
        g = createGeometry(210000);
      const t = wall(id, name);
      model.objects.push(t);
      drawBuildings(g, model);
      const { data, limited } = g.finish();
      const code = finishCode(facade(t)[2]);
      expect(code).toBeGreaterThan(1);
      expect(data.some((n, i) => i % STRIDE === 7 && n === code)).toBe(true);
      expect(data.every(Number.isFinite)).toBe(true);
      expect(limited).toBe(false);
    }
  });
  it('keeps a full-height continuous back plane behind recessed wall bays', () => {
    for (const side of [-1, 1]) {
      const boxes = [];
      recessedBay((...p) => boxes.push(p), side, 2.86, 0.295, 0xdeadbb, 4, 0x836441);
      const [x, y, z, w, h, d] = boxes[0];
      expect([x, y, w, h]).toEqual([0, 0, 1, 2.86]);
      expect(z * side - d / 2).toBeCloseTo(-0.295 / 2);
      expect(d).toBeGreaterThan(0.1);
      for (const row of boxes) expect(row.slice(3, 6).every((n) => n > 0)).toBe(true);
    }
  });
  it('packs window colour and dimensions independently of the two room probes', () => {
    const scene = region();
    scene.objects.push({ x: 0, z: 1, y: 3, name: 'tile roof', flags: FLAG_ROOF });
    const windows = [{ x: 0, y: 1.55, z: 0.5, along: true, glass: 2, glazing: 1.33 }];
    const patch = airField(scene, { field: terrainField(scene, true), windows });
    const token = effects(patch.instances, K.pane)[0] >>> 16;
    expect(token & 7).toBe(3);
    expect((token >> 3) & 3).toBe(2);
    expect(token >> 5).toBe(4);
    expect(effects(patch.instances, K.sunDust)).toHaveLength(6);
    expect(effects(patch.instances, K.shafts)[0] >>> 16).toBe(token);
    expect(effects(airField(region()).instances, K.shafts)).toHaveLength(0);
  });
  it('projects the lit panel at dawn, noon and dusk without inventing time on a clockless shard', () => {
    const arc = (hour) => skyConditions({ skyClock: { hour } }, 0, false, 9000).dayArc;
    expect([arc(6), arc(12), arc(18)]).toEqual([-1, 0, 1]);
    expect(skyConditions({}, 0, false).dayArc).toBe(0);
  });
  it('reports the true window centre from the structural mesh', () => {
    const m = region(),
      windows = [],
      g = createGeometry();
    m.objects.push(wall(0xf8, 'marble wall', -1), {
      ...wall(0xfc, 'window'),
      flags: FLAG_WALL | FLAG_WINDOW,
    });
    drawBuildings(g, m, [], windows);
    expect(windows).toHaveLength(1);
    expect(windows[0]).toMatchObject({ glass: 2, x: 0, z: 0.5, along: true });
    expect(windows[0].glazing).toBeCloseTo((20 * 0.47) / 7);
  });
});

describe('Soil contacts, water and woodland', () => {
  it('marks only compatible neighbours, resolving ground-level paving independently of upper storeys', () => {
    const m = region();
    const below = { x: 1, z: 0, y: 0, name: 'flagstone' },
      above = { ...below, y: 2 };
    m.objects.push(above);
    expect(terrainField(m, true)[cell(1, 0)]).toBe(12);
    m.objects.push(below);
    const patch = terrainField(m, true);
    expect(patch[cell(1, 0)]).toBe(11);
    expect(patch[cell(0, 0) + 1]).toBe(2);
    expect(patch[cell(2, 0) + 1]).toBe(1);
    expect(patch[cell(1, 0) + 1]).toBe(15);
    expect(patch[cell(-3, 1) + 1]).toBe(0);
  });
  it('deepens natural water toward the channel, preserving measured depth and deck cover', () => {
    const m = region('water');
    for (const t of m.ground) if (t.x < 0) t.name = 'sand';
    const field = terrainField(m, true);
    const depth = (x) => field[cell(x, 0) + 1];
    expect(depth(0)).toBeLessThan(depth(1));
    expect(depth(1)).toBeLessThan(depth(3));
    expect(depth(5)).toBe(205);
    m.objects.push({ x: 0, z: 0, y: 2, name: 'wooden plank' }, { x: -1, z: 0, y: 1.43, name: 'water' });
    const masked = terrainField(m, true);
    expect(masked[cell(0, 0) + 3]).toBe(255);
    expect(masked[cell(-1, 0) + 1]).toBe(204);
  });
  it('lets a wake outlast the first spray and stops it on decking', () => {
    const trails = createTrails(),
      out = new Float32Array(128),
      m = region('water');
    const field = terrainField(m, true),
      floor = airField(m, { field }).field;
    trails.rebase(m);
    for (const [time, x] of [
      [100, 0],
      [200, 1.24],
    ])
      trails.frame({ playerFigure: { serial: 1, x, y: 0, z: 0, humanoid: true }, time });
    expect(trails.puffs(out, 716, field, floor, 0, 0)).toBe(2);
    expect(out[3] & 63).toBe(K.wake);
    expect(out[3] >>> 16).toBe(0);
    for (let i = 3; i < field.length; i += 4) field[i] = 255;
    expect(trails.puffs(out, 716, field, floor, 0, 0)).toBe(0);
  });
  it('excludes named props and items from the canopy', () => {
    for (const name of ['oak tree', 'willow tree', 'tuscany pine', 'plum_tree_trunk'])
      expect(canopyTree(name)).toBe(true);
    for (const name of [
      'cloak',
      'oak table',
      'spine',
      'Yew Map',
      'bonsai tree',
      'tree stump',
      'potted tree',
      'pine bolete',
    ])
      expect(canopyTree(name)).toBe(false);
  });
  it('seeds ferns, mushrooms and litter on exposed level patches only with bounded instance counts', () => {
    const m = region('grass', 15);
    for (let i = -12; i <= 12; i += 2) for (let j = -12; j <= 12; j += 2) m.objects.push(tree(i, j));
    const field = terrainField(m, true);
    const data = [];
    woodlandSeeds(m, field, data);
    const motifs = data.filter((_, i) => i % 4 === 3);
    expect(new Set(motifs)).toEqual(new Set([4, 10, 11, 12]));
    expect(motifs.length).toBeLessThanOrEqual(136);
    const air = airField(m, { field });
    expect(effects(air.instances, K.sunbeam).length).toBeGreaterThan(0);
    expect(air.instances.length).toBeLessThanOrEqual(384 * 4);
    const underRoof = [];
    for (let i = 2; i < field.length; i += 4) field[i] = 160;
    woodlandSeeds(m, field, underRoof);
    expect(underRoof).toEqual([]);
  });
  it('launches at most three ambient birds on approach and never on teleport, rebase or reduced motion', () => {
    const m = region();
    m.objects.push(tree(0, 0));
    const field = terrainField(m, true),
      air = airField(m, { field }),
      out = new Float32Array(128);
    const flock = woodlandFlight();
    flock.rebase(m);
    const sample = (time, x, still = false, count = 0) =>
      flock.sample({ time, still, playerFigure: { x, z: 0, y: 0 } }, air.field, field, out, count, 32);
    expect(sample(0, 3)).toBe(0);
    expect(sample(140, 2)).toBe(1);
    expect(sample(399, 1)).toBe(3);
    expect(out[3] & 63).toBe(K.flock);
    expect(sample(400, 1, false, 31)).toBe(32);
    flock.rebase({ ...m, ox: m.ox + 4 });
    expect(sample(430, -3)).toBe(3);
    expect(out[0]).toBeCloseTo(-4);
    expect(sample(500, -3, true)).toBe(0);
    expect(sample(800, 8)).toBe(0);
    expect(sample(900, 1)).toBe(0);
  });
});

describe('Visible material contact', () => {
  it('separates shields, cloth, leather, stone and plate using visible equipment', () => {
    expect(contactMaterial({ gear: { 2: { id: 0x1b7a } } }, true)).toBe('wood');
    expect(contactMaterial({ gear: { 2: { id: 0x1b7b } } }, true)).toBe('metal');
    expect(contactMaterial({ gear: { 13: { name: 'studded tunic' } } })).toBe('leather');
    expect(contactMaterial({ gear: { 22: { name: 'silk robe' } } })).toBe('fabric');
    expect(contactMaterial({ gear: { 13: { surface: 38 } } })).toBe('metal');
    expect(contactMaterial({ gear: { 13: { surface: 37, name: 'chain armor' } } })).toBe('leather');
    expect(contactMaterial({ gear: { 13: { surface: 40, id: 0x1415 } } })).toBe('fabric');
    expect(contactMaterial({ gear: { 13: { id: 0x1415 } } })).toBe('metal');
    expect(contactMaterial({ gear: { 13: { id: 0x13ca } } })).toBe('leather');
    expect(contactMaterial({ gear: { 13: { id: 0x13ca, name: 'silk robe' } } })).toBe('fabric');
    expect(contactMaterial({ species: 'golem' })).toBe('stone');
    expect(contactMaterial({})).toBe('hide');
  });
  it('sends a short glint only for a hard metallic contact and respects the per-event particle cap', () => {
    for (const [item, metal] of [
      [{ id: 0x1b7a }, false],
      [{ id: 0x1b7b }, true],
      [{ surface: 40 }, false],
    ]) {
      const rows = [];
      const glow = paintContact(
        (...p) => rows.push(p),
        [0, 1, 0],
        0.09,
        1,
        { dir: 1, serial: 4, gear: { 2: item } },
        5,
        true,
      );
      expect(Boolean(glow)).toBe(metal);
      expect(rows.length).toBeLessThanOrEqual(46);
      expect(rows.flat(2).every(Number.isFinite)).toBe(true);
      expect(paintContact(() => {}, [0, 1, 0], 0.89, 1, { gear: { 2: item } }, 2, true)).toBeUndefined();
    }
  });
  it('confines compression and counter-motion to a confirmed impulse', () => {
    const hardness = contactProfile({ gear: { 13: { name: 'chain tunic' } } }).hardness;
    expect(contactResponse(0.14, 1, hardness)).toBeGreaterThan(0.2);
    expect(contactResponse(0.51, 1, hardness)).toBeLessThan(0);
    expect(contactResponse(1, 1, hardness)).toBe(0);
    expect(contactResponse(0.14, 0, hardness)).toBe(0);
    expect(contactSide(12, 9)).toBe(-contactSide(12, 10));
  });
  it('keeps swing arcs bounded and never trails distant opponents', () => {
    const points = [];
    paintSwing((...p) => points.push(p), [0, 0, 0], [1, 0, 0], 0.63, 1, 'jab');
    expect(points.length).toBeGreaterThan(0);
    expect(points.length).toBeLessThanOrEqual(54);
    const initial = points.length;
    paintSwing((...p) => points.push(p), [0, 0, 0], [6, 0, 0], 0.63, 1, 'jab');
    expect(points.length).toBe(initial);
  });
});
