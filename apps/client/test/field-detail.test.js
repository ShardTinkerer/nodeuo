// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Container, Graphics, Texture } from 'pixi.js';
import { NodeUOCooldownMessage } from '@uo/nodeuo-protocol';
import registry from '../../scripts/src/data/config/spells.json';
import { Camera } from '../src/renderer/camera.js';
import { FieldLabels, labelScale, LensZoom } from '../src/renderer/field-layout.js';
import { FieldTracks, markKind, walkedSurface } from '../src/renderer/field-tracks.js';
import { mistLevel, mistDistance } from '../src/renderer/field-veil.js';
import { FieldSpells, spellSchool, matchesRelease, schoolTrace } from '../src/renderer/field-spells.js';
import { panelStyle } from '../src/ui/field-panel.js';
import { ResizePic } from '../src/ui/controls/resize-pic.js';
import {
  windowPlace,
  windowRegion,
  relativePoint,
  restoredPoint,
  canArrange,
  FieldWindows,
} from '../src/ui/field-windows.js';
import { assets } from '../src/assets/asset-manager.js';
import { profile } from '../src/managers/profile-manager.js';
import { targetManager } from '../src/managers/target-manager.js';

afterEach(() => vi.restoreAllMocks());

describe('field lens', () => {
  it('pins the walking anchor even in an odd viewport and at fractional stops', () => {
    const c = new Camera(),
      root = new Container();
    Object.assign(c, { viewX: 6, viewY: 7, viewW: 813, viewH: 611, pixelMotion: true });
    for (const z of [0.5, 17 / 22, 1, 1.5, 2, 3, 4]) {
      c.zoom = z;
      for (let f = 0; f <= 24; f++) {
        c.followWithOffset(1406, 1626, 28, (f * 22) / 24, (f * 47) / 24);
        c.apply(root);
        expect(root.x + Math.round(c.cx * z)).toBe(413);
        expect(root.y + Math.round(c.cy * z)).toBe(313);
      }
    }
    root.destroy();
  });
  it('exits an easing interval at an exact 1x stop and keeps the normal upper limit', () => {
    const c = new Camera(),
      lens = new LensZoom(c);
    lens.step(1, true, 1);
    lens.setPixelMode(true);
    expect(c.zoom).toBe(1);
    for (const value of [2, 3, 4, 4]) {
      lens.step(1, true, 4);
      lens.tick(80, true);
      expect(c.zoom).toBe(value);
    }
    expect(c.atMaxZoom).toBe(true);
    for (let i = 0; i < 5; i++) lens.step(-1, true, 2);
    expect(c.zoom).toBe(1);
    lens.setPixelMode(false);
    lens.step(-1, false, 10);
    expect(c.zoom).toBe(17 / 22);
  });
  it('keeps captions readable at survey zoom and restores reused text nodes', () => {
    const labels = new FieldLabels();
    const text = {
      parent: {},
      visible: true,
      renderable: true,
      width: 66,
      height: 12,
      text: 'Mira',
      y: -21,
      style: { fontSize: 13 },
      scale: {
        x: 1,
        y: 1,
        set(x, y) {
          this.x = x;
          this.y = y;
        },
      },
    };
    const scene = {
      _mobiles: { sprites: new Map([[1, { container: { x: 0, y: 0, visible: true }, _label: text }]]) },
      _worldText: { entries: [] },
    };
    labels.layout(
      scene,
      { viewW: 660, viewH: 360, cx: 0, cy: 0, zoom: 0.5 },
      1,
      null,
      false,
      null,
      null,
      'adaptive',
    );
    expect(text.scale.x).toBe(2);
    labels.restore();
    expect(text.scale.x).toBe(1);
    expect(labelScale('large', 4, 13) * 52).toBeCloseTo(22);
    expect(labelScale('world', 4, 13)).toBe(1);
  });
});

describe('tracks and mist', () => {
  const slab = () => ({
    parent: new Container(),
    visuals: new Map([[0, { _active: true, floorTiles: new Map() }]]),
  });
  it('prefers visible water to the channel hidden behind a steep bank', () => {
    const row = { x: 5, y: 1, z: -15 };
    const player = { x: 3, y: 2, z: 28 };
    const visible = mistDistance(row, player, () => ({ z: -15 }));
    const occluded = mistDistance(row, player, (x, y) => ({ z: x === 7 && y === 3 ? 10 : -15 }));
    expect(visible).toBeLessThan(occluded);
  });
  it('does not stamp horseshoe marks for nearby wolves', () => {
    const tracks = new FieldTracks(slab(), { sprites: new Map() });
    tracks.track({ serial: 1, body: 0xe1 }, {}, 255, 0);
    tracks.track({ serial: 2, body: 0xc8 }, {}, 255, 0);
    expect([...tracks.walkers.keys()]).toEqual([2]);
    tracks.destroy();
  });
  it('chooses a walked deck over submerged terrain and reserves mist for the channel', () => {
    const tiles = slab();
    const data = {
      landAt: () => ({ id: 1, z: -15 }),
      tiledata: { land: { 1: { name: 'water' } }, statics: { 100: { name: 'boards' } } },
    };
    const floors = [{ id: 100, z: 26, height: 2 }];
    tiles.visuals.get(0).floorTiles.set(9, floors);
    const deck = walkedSurface(tiles, 1, 1, 28, data);
    expect(deck.name).toBe('boards');
    expect(markKind(deck, 255)).toBe('');
    expect(markKind(deck, 0)).toBe('splash');
    expect(walkedSurface(tiles, 1, 1, -15, data).name).toBe('water');
    expect(walkedSurface(tiles, 1, 1, 0, data)).toBeUndefined();
    expect(mistLevel(-15, 28, false, false, floors)).toBeGreaterThan(0.1);
    expect(mistLevel(0, 0, false, false, [])).toBe(0);
    expect(mistLevel(0, 0, true, true, [])).toBeGreaterThan(0.1);
    expect(mistLevel(-60, 28, true, true, [])).toBe(0);
  });
  it.each([
    ['gravel', 255, 'dust'],
    ['sand', 255, 'sand'],
    ['mud', 255, 'mud'],
    ['grass', 2, 'snow'],
    ['lava', 2, ''],
    ['snow', 0, 'snow'],
    ['water', 2, 'splash'],
  ])('uses %s at precipitation %s', (name, weather, kind) => {
    expect(markKind({ name }, weather)).toBe(kind);
  });
  it('gates marks on footfall, ignores teleports, bounds the pool and removes hidden tracks', () => {
    const saved = assets.tiledata;
    assets.tiledata = { land: { 3: { name: 'sand' } } };
    vi.spyOn(assets, 'landAt').mockReturnValue({ id: 3, z: 0 });
    const tiles = slab(),
      tracks = new FieldTracks(tiles, { sprites: new Map() });
    const pass = { tier: { id: 'enhanced', radius: 8 }, surfaces: new Map() };
    const p = { serial: 1, x: 1, y: 1, z: 0, body: 400 };
    try {
      tracks.tick(p, pass, 255, 1);
      Object.assign(p, { x: 2, offsetStartAt: 10, offsetEndAt: 110 });
      tracks.tick(p, pass, 255, 23);
      expect(tracks.marks.length).toBe(0);
      tracks.tick(p, pass, 255, 65);
      expect(tracks.marks.length).toBe(1);
      Object.assign(p, { x: 6, isMounted: true });
      tracks.tick(p, pass, 255, 130);
      expect(tracks.marks.length).toBe(1);
      for (let i = 0; i < 90; i++) {
        p.x = i % 2 ? 6 : 5;
        tracks.tick(p, pass, 255, 150 + i);
      }
      expect(tracks.marks.length).toBe(25);
      expect(tracks.marks.every((m) => m.mounted)).toBe(true);
      expect(tiles.parent.children.length).toBe(25);
      p.hidden = true;
      tracks.tick(p, pass, 255, 300);
      expect(tracks.marks.length).toBe(0);
    } finally {
      tracks.destroy();
      assets.tiledata = saved;
    }
    expect(tiles.parent.children.length).toBe(0);
  });
});

describe('spell cues', () => {
  it('accepts a new spell cooldown, ignores reconnects and clears stale graphics for unknown intents', () => {
    const listeners = new Map();
    const field = {
      enhanced: true,
      magicMode: 'full',
      scene: { _sub: (k, fn) => listeners.set(k, fn), _effects: {} },
    };
    const feedback = new FieldSpells(field, { player: { serial: 6 }, mobiles: new Map() });
    const cooldown = listeners.get('nodeuo:cooldown');
    const payload = { category: 'spell', id: 'spell:110' };
    for (const kind of [NodeUOCooldownMessage.Snapshot, NodeUOCooldownMessage.Remove])
      cooldown({ kind, payload });
    expect(feedback.cast).toBeUndefined();
    cooldown({ kind: NodeUOCooldownMessage.Start, payload });
    expect(feedback.cast.school).toBe('Necromancy');
    feedback.pool.push(new Graphics());
    listeners.get('diorama:spell')({ id: 0xffff });
    expect(feedback.cast).toBeNull();
    expect(feedback.pool[0].visible).toBe(false);
    feedback.destroy();
  });
  it('covers the shipped registry, including spells outside the abbreviated books', () => {
    const all = Object.values(registry);
    for (const spell of all) {
      const school = spell.school === 'bard-mastery' ? 'bard' : spell.school;
      expect(spellSchool(spell.id)?.toLowerCase(), spell.name).toBe(school);
    }
    expect(spellSchool(693)).toBe('Mysticism');
    expect(spellSchool(0)).toBeUndefined();
    expect(spellSchool(0xffff)).toBeUndefined();
    const g = new Graphics();
    for (const school of new Set(all.map((s) => spellSchool(s.id)))) {
      for (const dx of [0, 42]) {
        schoolTrace(g, school, 0.51, true, dx, 0);
        expect(g.width).toBeGreaterThan(5);
      }
    }
    g.destroy();
  });
  it('does not claim another player’s effect, an arrow, stale intent or a custom stage', () => {
    const cast = { id: 18, until: 500, pick: { serial: 20 } };
    const effect = { type: 0, graphic: 0x36d4, sourceSerial: 2, targetSerial: 20 };
    expect(matchesRelease(effect, 2, cast, 300)).toBe(true);
    expect(matchesRelease(effect, 3, cast, 300)).toBe(false);
    expect(matchesRelease(effect, 2, cast, 600)).toBe(false);
    for (const patch of [
      { stage: {} },
      { type: 4 },
      { graphic: 0xf3f },
      { targetSerial: 22 },
      { spellId: 19 },
    ])
      expect(matchesRelease({ ...effect, ...patch }, 2, cast, 300)).toBe(false);
    expect(matchesRelease({ ...effect, type: 2, sourceSerial: 20 }, 2, cast, 300)).toBe(true);
    expect(
      matchesRelease({ ...effect, type: 2, sourceSerial: 20 }, 2, { ...cast, cursor: true }, 300),
    ).toBe(false);
  });
  it('handles cancel and interruption separately and never modifies a server cursor', () => {
    const listeners = new Map();
    const field = {
      enhanced: true,
      magicMode: 'full',
      scene: { _sub: (k, fn) => listeners.set(k, fn), _effects: {} },
    };
    const feedback = new FieldSpells(field, { player: { serial: 6 }, mobiles: new Map() });
    const original = targetManager.active;
    listeners.get('diorama:spell')({ id: 18 });
    listeners.get('target:active')({ cursorType: 1, cursorId: 91 });
    listeners.get('target:cleared')(null);
    expect(feedback.cast.phase).toBe('cancel');
    listeners.get('diorama:spell')({ id: 110 });
    const journal = listeners.get('message:journal');
    journal({ serial: 123, type: 1, text: 'Your spell was disrupted.' });
    expect(feedback.cast.phase).toBeUndefined();
    journal({ serial: 0xffffffff, type: 1, text: 'Your spell was disrupted.' });
    expect(feedback.cast.phase).toBe('break');
    expect(targetManager.active).toBe(original);
    listeners.get('player:teleported')();
    expect(feedback.cast).toBeNull();
    feedback.destroy();
  });
});

describe('window arrangements', () => {
  const mock = (type, x = 0) => ({
    positionKey: type,
    type,
    width: 180,
    height: 240,
    x,
    y: 35,
    canMove: true,
    node: { visible: true },
    setPosition(x, y) {
      this.x = x;
      this.y = y;
    },
  });
  it('avoids the actor, toolbar and pinned windows in logical coordinates', () => {
    const g = mock('skills');
    const screen = { w: 800, h: 600, actor: { x: 330, y: 230, w: 140, h: 140 } };
    const box = windowPlace({ w: 180, h: 240 }, windowRegion(g, 'combat'), screen, [
      { x: 0, y: 0, w: 800, h: 47 },
      { x: 610, y: 53, w: 180, h: 230 },
    ]);
    expect(box.x).toBeGreaterThan(470);
    expect(box.y).toBeGreaterThanOrEqual(283);
    for (const patch of [
      { isServerLayout: true },
      { pinned: true },
      { locked: true },
      { type: 'topbar' },
      { isModal: true },
    ])
      expect(canArrange({ ...g, ...patch })).toBe(false);
    expect(canArrange(g, null, { _parent: new Map([[g, mock('status')]]) })).toBe(false);
  });
  it('scales and clamps saved layouts after contentScale or viewport changes', () => {
    const g = mock('container:123', 540),
      screen = { w: 720, h: 480 };
    const point = relativePoint(g, screen);
    expect(restoredPoint({ ...g, contentScale: 1.5 }, screen, point).x).toBe(450);
    expect(restoredPoint(g, { w: 120, h: 120 }, point)).toEqual({ x: 0, y: 0 });
    expect(restoredPoint(g, screen, { x: NaN, y: 0 })).toBeNull();
  });
  it('saves, restores and undoes open positions, skipping windows closed meanwhile', () => {
    const a = mock('skills', 55),
      b = mock('status', 112),
      server = { ...mock('test'), isServerLayout: true };
    const gumps = [a, b, server];
    const scene = { _sub: () => {}, _ui: { gumps, scale: 1.25 } };
    const desk = new FieldWindows({ scene, camera: { viewW: 680, viewH: 511, viewX: 5, viewY: 5 } });
    let saved = [];
    vi.spyOn(profile, 'get').mockImplementation((k) => (k === 'video.fieldDesks' ? saved : null));
    vi.spyOn(profile, 'set').mockImplementation((k, v) => {
      if (k === 'video.fieldDesks') saved = v;
    });
    expect(desk.save('Road')).toMatch(/Saved/);
    expect(saved[0].points).toHaveLength(2);
    a.x = 99;
    b.x = 234;
    gumps.splice(1, 1);
    expect(desk.restore(saved[0])).toBe(1);
    expect(a.x).toBe(55);
    expect(desk.undo()).toBe(1);
    expect(a.x).toBe(99);
    expect(b.x).toBe(234);
  });
  it('preserves server geometry and late-loaded art while a themed panel is active', async () => {
    vi.spyOn(assets, 'gumpTexture').mockResolvedValue(Texture.WHITE);
    const panel = new ResizePic(5054, 320, 215);
    const g = { width: 320, height: 215, isServerLayout: true };
    panel.setFieldPanel(panelStyle(g, panel, 'night'));
    await vi.waitFor(() => expect(panel._slices.every((s) => s && !s.renderable)).toBe(true));
    expect(panel._fieldPanel.width).toBeGreaterThan(300);
    expect(panelStyle({ ...g, width: 720 }, panel, 'night')).toBeNull();
    panel.setSize(300, 192);
    expect(panel._fieldPanel.width).toBeLessThan(310);
    panel.setFieldPanel(null);
    expect(panel._slices.every((s) => s.renderable)).toBe(true);
    expect(panel.width).toBe(300);
    panel.dispose();
  });
});
