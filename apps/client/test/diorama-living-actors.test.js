import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { EventBus } from '../src/core/event-bus.js';
import { actorDirector } from '../src/renderer/diorama-director.js';
import { createDioramaEffects } from '../src/renderer/diorama-effects.js';
import { createGeometry, STRIDE } from '../src/renderer/diorama-geometry.js';
import { drawFigures } from '../src/renderer/diorama-figures.js';
import { drawGesture, gesturePalm } from '../src/renderer/diorama-gesture.js';
import { actorStream } from '../src/renderer/diorama-mesh.js';
import { packNormal } from '../src/renderer/diorama-normal.js';
import { planActors, speechBeat } from '../src/renderer/diorama-performance.js';
import {
  footHeight,
  footprint,
  shoePlane,
  soleGeometry,
  terrainElevation,
} from '../src/renderer/diorama-footing.js';
import { groundRig } from '../src/renderer/diorama-rig-motion.js';
import { prepareRig } from '../src/renderer/diorama-rig.js';
import { normalizeRigMesh } from '../src/shared/model-rig.js';

afterEach(() => vi.restoreAllMocks());

const origin = { map: 1, ox: 502, oz: 800, height: 0, half: 3 };
const actor = (serial = 1) => ({
  x: 0,
  y: 0,
  z: 0,
  serial,
  self: serial === 1,
  body: 400,
  humanoid: true,
  gear: {},
  dir: 4,
});
function hill() {
  const ground = [];
  for (let x = -3; x <= 4; x++)
    for (let z = -3; z <= 4; z++) {
      ground.push({ x, z, known: true, id: 3, name: 'grass', y: (2 * x - 1) / 7 });
    }
  return { ...origin, ground, objects: [] };
}
const rigData = (name) =>
  JSON.parse(readFileSync(new URL('../public/client-rigs/' + name + '.json', import.meta.url)));
const hero = () => ({ serial: 1, body: 400, x: 502, y: 800, z: 0 });
function session() {
  const bus = new EventBus();
  const player = hero(),
    guest = { ...hero(), x: 503, serial: 2 };
  const world = { player, mobiles: new Map([[2, guest]]), mapId: 1 };
  const fx = createDioramaEffects(world, bus);
  const event = (type, payload) => bus.emit(type, payload);
  return { fx, world, event, guest };
}

describe('Living figures on the UO terrain fan', () => {
  it('uses the crease chosen in integer Z and rounds an odd negative midpoint down', () => {
    for (const [u, v, y] of [
      [0, 0, -1],
      [1, 0, 1],
      [1, 1, 0],
      [0, 1, -1],
      [0.5, 0.5, -1],
      [0.5, 0.25, -0.5],
      [0.75, 0.5, -0.25],
      [0.25, 0.5, -1],
      [0.5, 0.75, -0.75],
    ])
      expect(terrainElevation(-1 / 7, 1 / 7, 0, -1 / 7, u, v) * 7).toBeCloseTo(y);
    expect(terrainElevation(0, 1 / 7, 3 / 7, 1 / 7, 0.75, 0.75) * 7).toBeCloseTo(2);
  });
  it('samples a slope in foot space and leaves bridge, house, water and hidden supports alone', () => {
    const terrain = hill(),
      m = actor();
    m.footing = footprint(terrain, m);
    expect(footHeight(m, 0.35, 0, 0)).toBeCloseTo(0.1);
    expect(footHeight(m, 0, -0.35, Math.PI / 2)).toBeCloseTo(-0.1);
    expect(footHeight(m, 4, 0, 0, 0.07)).toBe(0.07);
    expect(shoePlane(m, 0, 0, 0, 0, 1)[0]).toBeCloseTo(0.249);
    expect(shoePlane(m, 0, 0, 0, 0, 0)).toBeUndefined();
    for (const extra of [{ sitting: true }, { ghost: true }, { fall: 0 }, { y: 2 }, { activity: 'sleeping' }])
      expect(footprint(terrain, { ...m, ...extra })).toBeUndefined();
    expect(footprint({ ...terrain, houses: [{ x: 0, z: 0, w: 4, d: 8 }] }, m)).toBeUndefined();
    expect(footprint({ ...terrain, objects: [{ x: 0, y: 0, z: 0, name: 'bridge' }] }, m)).toBeUndefined();
    terrain.ground[27].name = 'water';
    expect(footprint(terrain, m)).toBeUndefined();
  });
  it('pitches a complete sole and its packed normals without mutating shared vertices', () => {
    const source = [1, 0, 0, 0, 0, packNormal(0, 1, 0)];
    let transformed;
    const g = soleGeometry(
      {
        face: (...v) => {
          transformed = v;
        },
      },
      0,
      0,
      0,
      0,
      [0.25, 0],
    );
    g.face(source, source, source);
    expect(transformed[0]).toBe(transformed[2]);
    expect(transformed[0][1] / transformed[0][0]).toBeCloseTo(0.25);
    expect(transformed[0][5]).not.toBe(source[5]);
    expect(source).toEqual([1, 0, 0, 0, 0, packNormal(0, 1, 0)]);
  });
  it('moves complete shoes and all four hooves to their own side of a hill', () => {
    const terrain = hill(),
      g = createGeometry(8400);
    for (const horse of [false, true])
      for (const dir of [2, 4]) {
        const m = {
          ...actor(2),
          dir,
          body: horse ? 200 : 400,
          species: horse ? 'horse' : undefined,
          humanoid: !horse,
          gear: { 3: { id: 123, name: 'boots' } },
          detailTier: 3,
          refine: true,
        };
        m.footing = footprint(terrain, m);
        g.reset();
        drawFigures(g, [m]);
        const { data, limited } = g.finish();
        expect(limited).toBe(false);
        let left = Infinity,
          right = Infinity;
        for (let j = 0; j < data.length; j += STRIDE) {
          if (data[j] < 0) left = Math.min(left, data[j + 1]);
          else right = Math.min(right, data[j + 1]);
        }
        expect(left).toBeLessThan(-0.01);
        expect(right).toBeGreaterThan(0.01);
        if (horse) expect(right).toBeCloseTo(((dir === 2 ? 0.503 : 0.196) * 2) / 7);
        expect(m.y).toBe(0);
      }
  });
  it('fits a native paw to its own sample while leaving the body on the authoritative Z', () => {
    const m = actor();
    m.footing = footprint(hill(), m);
    const rig = {
      bones: ['Root', 'Front paw L 1', 'Rear paw R 2', 'Rear leg R 3'],
      origins: [0, 0, 0, -3000, 0, 0, 3000, 0, 0, 3000, 5400, 0],
    };
    const palette = Float32Array.from(rig.bones.flatMap(() => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]));
    groundRig(rig, m, { nativeSkin: true, scale: 1 }, palette, 0);
    expect(palette[7]).toBe(0);
    expect(palette[19]).toBeCloseTo(-0.6 / 7);
    expect(palette[31]).toBeCloseTo(0.6 / 7);
    expect(palette[43]).toBe(0);
  });
});

describe('Actor scheduling and pose continuity', () => {
  it('keeps focus and visible actors ahead of a hidden self, within each quality budget', () => {
    const people = Array.from({ length: 18 }, (_, i) => ({ ...actor(i + 1), x: i / 7 }));
    for (const quality of ['high', 'ultra', 'cinematic']) {
      planActors(people, new Map(), { quality, focus: 18, hideSelf: true });
      expect(people[0].detailTier).toBe(0);
      expect(people[17].detailTier).toBe(3);
      expect(people.filter((p) => p.refine)).toHaveLength(3);
      expect(people.filter((p) => p.detailTier >= 2)).toHaveLength(9);
      expect(people.filter((p) => p.detailTier)).toHaveLength(16);
    }
    planActors(people, new Map(), { quality: 'low', focus: 12 });
    expect(people[11].detailTier).toBe(3);
    expect(people[17].focused).toBe(false);
    expect(people.filter((p) => p.refine)).toHaveLength(0);
    expect(people.filter((p) => p.detailTier)).toHaveLength(4);
  });
  it('limits speech to a numeric rhythm, handles a simultaneous hit and clears the pose on teleport', () => {
    vi.spyOn(performance, 'now').mockReturnValue(200);
    const bus = new EventBus(),
      director = actorDirector({}, bus);
    const sample = (now, still = false) => {
      const people = [actor(), { ...actor(2), x: 1, gear: { 20: { id: 5, name: 'cloak' } } }];
      director.update(people, origin, now, still);
      return people[1];
    };
    const phrase = 'Oma oma';
    expect(speechBeat(phrase, 200).beats).toEqual([2, 3, 1, 0, 2, 3, 1]);
    expect(speechBeat('a'.repeat(5000), 200).beats).toHaveLength(30);
    sample(100);
    bus.emit('message:overhead', { serial: 2, text: phrase });
    bus.emit('damage:apply', { serial: 2, amount: 31 });
    const speaking = sample(260);
    expect(speaking.round).toBeGreaterThan(0.6);
    expect(speaking.lips).toBeGreaterThan(0);
    expect(speaking.flinch).toBeGreaterThan(0);
    expect(speaking.eyelid).toBeGreaterThan(0);
    expect(Number.isFinite(speaking.drape)).toBe(true);
    expect(JSON.stringify(speaking)).not.toContain(phrase);
    expect(sample(380).press).toBeGreaterThan(0);
    bus.emit('player:teleported', {});
    expect(sample(390).flinch).toBeUndefined();
    expect(sample(400).lips).toBeUndefined();
    expect(sample(435, true).drape).toBeUndefined();
    director.dispose();
  });
  it('shares distant idle phases without sharing actor transforms, gait or hands', () => {
    const entry = rigData('stock').entries.find((row) => row.id === 50);
    const record = { ...entry, mesh: normalizeRigMesh(rigData(entry.asset)) };
    const poses = [];
    for (let i = 0; i < 20; i++)
      poses.push(
        prepareRig(record, { ...actor(i + 2), self: false, body: 50, x: i, rigTime: 660, detailTier: 0 }),
      );
    expect(new Set(poses.map((p) => p.phase)).size).toBeLessThanOrEqual(8);
    const a = poses[0],
      b = poses.find((p, i) => i > 0 && p.phase === a.phase);
    expect(b.palette).not.toBe(a.palette);
    expect(b.palette[3] - a.palette[3]).toBeCloseTo(b.x - a.x);
    const close = prepareRig(record, {
      ...actor(51),
      body: 50,
      rigTime: 660,
      detailTier: 2,
      previewClip: 0,
      previewU: 0.317,
    });
    expect(close.phase).toBe(0.317);
  });
  it('keeps the gait clock aligned through a camera rebase and lets cloth settle after a stop', () => {
    const director = actorDirector({}, new EventBus());
    const sample = (now, ox, moving) => {
      const people = [
        actor(),
        {
          ...actor(2),
          x: 502 - ox,
          mounted: true,
          gear: { 20: { id: 3, name: 'cloak' } },
          running: moving,
          stride: moving ? 0.18 : 0,
          lift: moving ? 0.08 : 0,
        },
      ];
      director.update(people, { ...origin, ox }, now, false);
      return people[1];
    };
    const first = sample(100, 502, true),
      next = sample(135, 503, false),
      rest = sample(640, 503, false);
    expect(first.trackX).toBe(next.trackX);
    expect(first.x).not.toBe(next.x);
    expect(first.seatBob).toBeGreaterThan(0);
    expect(next.drag).toBeGreaterThan(0);
    expect(rest.drag).toBeLessThan(next.drag);
    expect(rest.seatBob).toBeLessThan(next.seatBob);
    director.dispose();
  });
  it('does not drop the last pick span in a crowd of mounted travellers', () => {
    const stream = actorStream();
    for (const count of [16, 22, 80, 101]) {
      const people = Array.from({ length: count }, (_, i) => ({
        ...actor(i + 1),
        mounted: true,
        x: (i % 4) * 0.46,
        z: (i % 3) * 0.42,
        gear: {
          3: { id: 123, name: 'boots' },
          4: { id: 1, name: 'leather trousers' },
          11: { id: 0x203c, name: 'long hair' },
          13: { id: 4, name: 'plate' },
          20: { id: 3, name: 'cloak' },
          25: { id: 22, body: 200 },
        },
        pack: { id: 12 },
      }));
      planActors(people, new Map(), { quality: 'cinematic', focus: count });
      const mesh = stream(people, false, undefined, true);
      expect(mesh.limited).toBe(false);
      expect(new Set(mesh.ends.map((p) => p.serial)).size).toBe(count);
      expect(mesh.ends.every((row, i) => row.end > (mesh.ends[i - 1]?.end ?? 0))).toBe(true);
    }
  });
  it('eases the camera hands to the held socket and keeps all school gestures in the hand buffer', () => {
    const m = actor();
    const item = { id: 0xa22 };
    const target = [0.1, 0.15, 0.52];
    for (const u of [0, 1]) expect(gesturePalm(m, item, 1, u, target)).toEqual([0.391, -0.012, 0.689]);
    expect(gesturePalm(m, item, 1, 0.5, target)).toEqual(target);
    const g = createGeometry(2600);
    for (const school of ['magery', 'necromancy', 'chivalry', 'mysticism', 'spellweaving']) {
      for (const t of [0, 0.215, 0.44, 0.73, 1]) {
        g.reset();
        const mesh = drawGesture(g, m, { kind: 'cast', school, t });
        expect(mesh.limited).toBe(false);
        expect(mesh.data.every(Number.isFinite)).toBe(true);
      }
    }
  });
});

describe('Authoritative contact and spell releases', () => {
  it('distinguishes confirmed remote schools from a local pending cursor and drops retired identities', () => {
    vi.spyOn(performance, 'now').mockReturnValue(100);
    const { fx, event, world, guest } = session();
    event('diorama:spell', { id: 601 });
    event('target:active', {});
    event('fx:graphic', { type: 0, sourceSerial: 2, targetSerial: 1, graphic: 0x36d4, spellId: 101 });
    expect(fx.pose(2, 180)).toMatchObject({ kind: 'cast', school: 'necromancy', release: true });
    const frame = fx.frame(origin, 250);
    expect(frame.motion).toMatchObject({ school: 'spellweaving', hold: true });
    expect(frame.data[6]).toBeLessThan(0);
    world.mobiles.set(2, { ...guest });
    expect(fx.frame(origin, 295).data.length).toBe(0);
    expect(fx.pose(2, 295)).toBeNull();
    event('fx:graphic', { type: 0, sourceSerial: 1, targetSerial: 999, graphic: 0x36d4 });
    expect(fx.frame(origin, 301).data.length).toBe(0);
    fx.dispose();
  });
  it('keeps a custom bolt in flight, then uses its signature at the destination', () => {
    vi.spyOn(performance, 'now').mockReturnValue(50);
    const { fx, event, guest } = session();
    guest.x += 4;
    event('fx:graphic', {
      type: 0,
      sourceSerial: 1,
      targetSerial: 2,
      graphic: 0x373a,
      hue: 1154,
      renderMode: 3,
    });
    const fly = fx.frame(origin, 280);
    expect(fly.motion?.tint).toBe(0x66ceff);
    expect(fly.motion?.school).toBeUndefined();
    expect(fly.data[0]).toBeGreaterThan(0.7);
    expect(fly.data[0]).toBeLessThan(3);
    expect(fly.data[6]).toBeLessThan(0);
    expect(fly.data[3]).toBeCloseTo(0.4);
    const end = fx.frame(origin, 876);
    expect(end.data.length).toBeGreaterThan(250 * 8);
    expect(end.data.every(Number.isFinite)).toBe(true);
    expect(fx.frame(origin, 876, true).data).toHaveLength(8);
    guest.hidden = true;
    expect(fx.frame(origin, 890).data).toHaveLength(0);
    guest.hidden = false;
    expect(fx.frame(origin, 901).data).toHaveLength(0);
    fx.dispose();
  });
  it('keeps an older plasma core visible when a burst reaches the fixed point budget', () => {
    vi.spyOn(performance, 'now').mockReturnValue(0);
    const { fx, event } = session();
    event('fx:graphic', { type: 0, sourceSerial: 1, targetSerial: 2, graphic: 0x36d4 });
    for (let i = 0; i < 21; i++) event('fx:graphic', { type: 3, sourceSerial: 2, graphic: 0x373a, hue: 53 });
    const frame = fx.frame(origin, 216);
    expect(frame.data.length).toBeLessThanOrEqual(2200 * 8);
    expect(frame.data.some((v, i) => i % 8 === 6 && v < 0)).toBe(true);
    expect(frame.bursts.length).toBeLessThanOrEqual(4);
    fx.dispose();
  });
  it('merges repeated swing cues, distinguishes gestures and only reacts to a confirmed hit or guard', () => {
    vi.spyOn(performance, 'now').mockReturnValue(10);
    const traces = [];
    for (const action of ['attackUnarmed', 'attack2H', 'attack2HJab', 'attack2HWide']) {
      const { fx, event } = session();
      event('combat:swing', { attacker: 1, defender: 2 });
      event('anim:custom', { serial: 1, action });
      const result = fx.frame(origin, 290);
      expect(fx.pose(2, 290)).toBeNull();
      expect(result.data.length).toBeLessThanOrEqual(54 * 8);
      traces.push(result.data.slice(0, 3).join('/'));
      fx.dispose();
    }
    expect(new Set(traces).size).toBe(4);
    const { fx, event } = session();
    event('damage:apply', { serial: 1, amount: 0 });
    expect(fx.frame(origin, 40).motion).toBeNull();
    event('damage:apply', { serial: 1, amount: 24 });
    expect(fx.frame(origin, 100).motion?.kind).toBe('hit');
    event('anim:custom', { serial: 1, action: 'block' });
    expect(fx.frame(origin, 130).motion?.kind).toBe('block');
    expect(fx.frame(origin, 160, true).motion).toBeNull();
    fx.dispose();
  });
});
