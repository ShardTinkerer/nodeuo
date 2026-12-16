import { houseCustomization as editor, HouseCustomState } from '../managers/house-customization-manager.js';
import { targetManager } from '../managers/target-manager.js';
import { createGeometry } from './diorama-geometry.js';
import { drawBuildings, sampleBuilding } from './diorama-buildings.js';
import { bus } from '../core/event-bus.js';
import { FLAG_WALL, FLAG_IMPASSABLE, FLAG_WET } from '../shared/tiledata-flags.js';

// This only colours a preview. The shard has the final say on slope,
// zoning, maritime placement, ownership and other shard-specific rules.
export function conflicts(model, h) {
  if (!h || h.boat) return false;
  const inside = (x, z) => Math.abs(x - h.x) <= (h.w - 1) / 2 && Math.abs(z - h.z) <= (h.d - 1) / 2;
  for (const o of model.objects) {
    if (
      inside(o.x, o.z) &&
      o.y <= h.y + 2 &&
      o.y + (o.height ?? 0) / 7 >= h.y &&
      o.flags & (FLAG_WALL | FLAG_IMPASSABLE)
    )
      return true;
  }
  for (const t of model.ground) {
    if (inside(t.x, t.z) && t.flags & FLAG_WET && t.y >= h.y - 0.1) return true;
  }
  return model.houses.some(
    (o) => Math.abs(o.x - h.x) < (o.w + h.w) / 2 && Math.abs(o.z - h.z) < (o.d + h.d) / 2,
  );
}

export function floorPick(model, ray, level) {
  if (!ray) return null;
  const { eye, yaw, pitch } = ray;
  if (Math.abs(Math.sin(pitch)) < 0.0001) return null;
  const t = ((level - model.height) / 7 - eye.y) / Math.sin(pitch);
  if (!(t > 0) || t > 120) return null;
  const x = Math.round(eye.x + t * Math.sin(yaw) * Math.cos(pitch));
  const z = Math.round(eye.z - t * Math.cos(yaw) * Math.cos(pitch));
  return Math.max(Math.abs(x), Math.abs(z)) <= model.half
    ? { x: model.ox + x, y: model.oz + z, z: level }
    : null;
}

function bounds(assets, f) {
  let left = 0,
    right = 0,
    top = 0,
    bottom = 0;
  const tiles = assets.multiTiles?.(f.multiId) ?? [];
  for (const tile of tiles) {
    left = Math.min(left, tile.x);
    right = Math.max(right, tile.x);
    top = Math.min(top, tile.y);
    bottom = Math.max(bottom, tile.y);
  }
  if (!tiles.length || right - left > 64 || bottom - top > 64) return null;
  return { left: left + f.x, right: right + f.x, top: top + f.y, bottom: bottom + f.y };
}

export function createHousingPreview(assets, tell) {
  let key = '',
    revision = 0,
    baseKey = '',
    base,
    cutawayY;
  const grid = createGeometry(60000);
  const off = bus.on('house:draft-changed', () => revision++);
  const hint = bus.on('house:tool-hint', (e) => tell(e.message));
  function brush(model, ray, click) {
    const point = floorPick(model, ray, editor.planeZ);
    const f = editor.foundation;
    if (!point || !f) {
      editor.clearPreviewTile();
      return;
    }
    const b = bounds(assets, f);
    const { x, y } = point;
    const valid = !b || (x >= b.left && x <= b.right && y >= b.top && y <= b.bottom);
    if (valid) editor.setPreviewTile(x, y);
    else editor.clearPreviewTile();
    if (click) {
      if (!valid) tell('Outside this foundation.');
      else if (editor.state === HouseCustomState.Erasing) editor.erase(0, x, y, point.z);
      else editor.place(x, y);
    }
    return { point, valid, b };
  }
  function frame(model, gpu, ray, ground) {
    const multi = targetManager.active && targetManager.multi;
    const f = editor.state && editor.foundation;
    if (!f && (!multi || !ground)) {
      if (!key) return false;
      cutawayY = base = undefined;
      baseKey = key = '';
      gpu.setPreview(null);
      return true;
    }
    const result = f ? brush(model, ray, false) : null;
    const tile = f ? result?.point : ground;
    const stamp = [
      model.map,
      model.ox,
      model.oz,
      model.height,
      f?.serial,
      editor.currentFloor,
      editor.soloFloor,
      revision,
      editor.draftTiles.length,
    ].join('/');
    const signature = [
      stamp,
      tile?.x,
      tile?.y,
      tile?.z,
      multi?.multiId,
      multi?.offsetX,
      multi?.offsetY,
      multi?.offsetZ,
      editor.brush,
      editor.brushKind,
      editor.state,
      editor.target?.mode,
    ].join('/');
    if (signature === key) return false;
    key = signature;
    const y = ((f ? editor.floorZ : tile.z) - model.height) / 7;
    cutawayY = f ? y + 2.81 : undefined;
    grid.reset();
    let blocked = false;
    if (f) {
      if (baseKey !== stamp) {
        const tiles = editor.draftTiles
          .filter((t) => !editor.soloFloor || editor.onCurrentFloor(t))
          .map((t) => ({ ...t, x: t.x - f.x, y: t.y - f.y, z: t.z - f.z }));
        const h = sampleBuilding(f, assets, model, { tiles });
        if (h) drawBuildings(grid, { ...model, houses: [h], objects: [] }, []);
        const b = bounds(assets, f);
        if (b) {
          const w = b.right - b.left + 1,
            d = b.bottom - b.top + 1;
          const x = b.left - model.ox - 0.5,
            z = b.top - model.oz - 0.5;
          for (let i = 0; i <= w; i++) grid.box(x + i, y + 0.03, z + d / 2, 0.024, 0.02, d, 0x82c4b8);
          for (let i = 0; i <= d; i++) grid.box(x + w / 2, y + 0.03, z + i, w, 0.02, 0.024, 0x82c4b8);
        }
        const mesh = grid.finish();
        base = { ...mesh, data: mesh.data.slice() };
        baseKey = stamp;
      } else if (base) grid.append(base);
    } else {
      const h = sampleBuilding(
        {
          multiId: multi.multiId,
          x: tile.x - (multi.offsetX | 0),
          y: tile.y - (multi.offsetY | 0),
          z: tile.z - (multi.offsetZ | 0),
        },
        assets,
        model,
      );
      blocked = conflicts(model, h);
      if (h) {
        const c = blocked ? 0xf35149 : 0x68ebc1;
        for (const s of [-1, 1]) {
          grid.box(h.x + (s * h.w) / 2, h.y + 0.07, h.z, 0.07, 0.09, h.d, c);
          grid.box(h.x, h.y + 0.07, h.z + (s * h.d) / 2, h.w, 0.09, 0.07, c);
        }
      }
      if (h) drawBuildings(grid, { ...model, houses: [h], objects: [] }, []);
    }
    if (tile) {
      const x = tile.x - model.ox,
        z = tile.y - model.oz;
      const color =
        blocked || (f && !result.valid) || editor.state === HouseCustomState.Erasing ? 0xf35149 : 0x68ebc1;
      grid.box(x, y + 0.055, z, 0.94, 0.05, 0.94, color);
      if (f && result.valid && editor.brush && !editor.target && editor.state === HouseCustomState.Editing) {
        const stair = editor.brushKind === 'stair';
        const h = sampleBuilding({ ...tile, multiId: stair ? editor.brush : -1 }, assets, model, {
          tiles: stair ? [] : [{ x: 0, y: 0, z: 0, graphic: editor.brush }],
        });
        if (h) drawBuildings(grid, { ...model, houses: [h], objects: [] }, []);
      }
    }
    gpu.setPreview(grid.finish());
    return true;
  }
  return {
    plot(model, ui, width) {
      const f = editor.foundation;
      if (!editor.state || !f || !width) return null;
      const window = ui.findGump((g) => g.type === 'house-customization');
      const w = window ? window.width * (window.contentScale || 1) * ui.scale : 0;
      const side = window && window.x * ui.scale + w / 2 > width / 2 ? -1 : 1;
      const offset = side * Math.min(0.52, w / width);
      return { x: f.x - model.ox, y: (editor.floorZ - model.height) / 7, z: f.y - model.oz, offset };
    },
    get editing() {
      return !!editor.state;
    },
    get active() {
      return !!(editor.state || targetManager.multi);
    },
    get cutawayY() {
      return cutawayY;
    },
    place: (model, ray) => brush(model, ray, true),
    frame,
    dispose() {
      off();
      hint();
      editor.clearPreviewTile();
    },
  };
}
