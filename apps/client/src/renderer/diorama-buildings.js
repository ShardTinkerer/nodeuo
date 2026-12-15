// UO coordinates are ground tile centres. In a multi a north wall is
// drawn at the *south* edge of its tile, a west wall at its east edge.
// Keep that convention for map statics and live doors as well.
import { isNoDrawStatic, isVisibleMultiTile, staticEntry } from '../shared/tiledata.js';
import {
  FLAG_WALL,
  FLAG_WINDOW,
  FLAG_ROOF,
  FLAG_DOOR,
  FLAG_SURFACE,
  FLAG_BRIDGE,
} from '../shared/tiledata-flags.js';
import { OPEN_OFFSETS_BY_PIECE } from './door-tile-index.js';
import { buildShip, buildRoof } from './diorama-roofs.js';
import { drawLife } from './diorama-life.js';

const WOOD = 3,
  STONE = 4,
  PLASTER = 5,
  BRICK = 8,
  WINDOW = 9,
  METAL = 16;
const beam = 0x5e3a29,
  timber = 0x8c5937,
  iron = 0x394251,
  brass = 0xd6a44e;
const stairTables = new WeakMap();

// Reduce the loaded house catalogue to cloneable values. Worker rendering
// does not need a connection, a manager, or access to the full tiledata.
function stairTable(assets) {
  const data = assets.housedata;
  if (!data?.stairs) return;
  if (stairTables.has(data)) return stairTables.get(data);
  const stairs = new Map();
  for (const family of data.stairs)
    for (const style of family.styles ?? []) {
      (style.pieces ?? []).forEach((id, i) => {
        if (id > 0 && !stairs.has(id)) stairs.set(id, i);
      });
    }
  stairTables.set(data, stairs);
  return stairs;
}

export function buildingHints(id, assets) {
  const role = assets.houseRole?.(id);
  const closed = assets.doorPiece?.(id);
  const open = !closed && assets.doorPiece?.(id - 1);
  const info = closed || open;
  if (info) return { role: 'door', doorIndex: info.pieceIdx & 7, doorOpen: Boolean(open) };
  const symbol = assets.suppInfo?.(id)?.symbol;
  // See suppinfo.txt. 'o' is an end post. 'v' contains
  // both sides of the south-east corner.
  const axis =
    symbol === 'v'
      ? 'both'
      : symbol === 'o' || symbol === '.'
        ? 'post'
        : symbol?.includes('\\')
          ? 'x'
          : symbol?.includes('/')
            ? 'z'
            : undefined;
  const hints = {};
  if (role) hints.role = role;
  if (axis) hints.axis = axis;
  if (role === 'stair') hints.stair = stairTable(assets)?.get(id);
  return hints;
}

export function sampleBuilding(item, assets, { ox, oz, height }, custom) {
  const raw = assets.multiTiles?.(item.multiId) ?? [];
  const design =
    custom && !custom.editing && !custom.editingPayload && Array.isArray(custom.tiles) ? custom.tiles : [];
  const classicShip = item.multiId >= 0 && item.multiId < 24;
  const tiles = [],
    openings = [],
    keys = new Set(),
    hints = new Map();
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity,
    top = 0;
  const x = item.x - ox,
    z = item.y - oz,
    y = ((item.z ?? height) - height) / 7;
  function append(t, id, fixture = false) {
    if (!id || isNoDrawStatic(assets.tiledata, id)) return;
    const dx = t.x ?? 0,
      dz = t.y ?? 0,
      dy = t.z ?? 0;
    if (![dx, dz, dy].every(Number.isFinite) || Math.max(Math.abs(dx), Math.abs(dz)) > 64) return;
    const a = staticEntry(assets.tiledata, id);
    if (!a) return;
    if (!hints.has(id)) hints.set(id, buildingHints(id, assets));
    const hint = hints.get(id);
    if (fixture) {
      // The jambs and lintel belong to the wall even if the server hasn't
      // supplied a leaf. Never invent the state of a movable door.
      if (hint.role === 'door')
        openings.push({
          x: x + dx,
          z: z + dz,
          y: y + dy / 7,
          height: a.height || 20,
          name: String(a.name ?? '').toLowerCase(),
          ...hint,
          frameOnly: true,
        });
      return;
    }
    const key = dx + ',' + dz + ',' + dy + ',' + id;
    if (keys.has(key)) return;
    keys.add(key);
    const name = String(a.name ?? '').toLowerCase();
    tiles.push({
      id,
      x: x + dx,
      z: z + dz,
      y: y + dy / 7,
      hue: t.hue ?? 0,
      name,
      flags: a.flags ?? 0,
      height: a.height ?? 0,
      ...hint,
    });
    if (!(a.flags & FLAG_ROOF) && !/sign|stairs|shingle|roof/.test(name)) {
      x0 = Math.min(x0, dx);
      x1 = Math.max(x1, dx);
      z0 = Math.min(z0, dz);
      z1 = Math.max(z1, dz);
    }
    top = Math.max(top, dy + (a.height ?? 0));
  }
  // Hidden fixtures are server items (including moving door leaves). Never
  // bake those into the walls, even when a design revision has not arrived.
  for (let i = 0; i < Math.min(raw.length, 4096); i++) {
    if (isVisibleMultiTile(raw[i], i)) append(raw[i], raw[i].id);
    else if (!classicShip && raw[i]?.visible === false) append(raw[i], raw[i].id, true);
  }
  for (let i = 0; i < Math.min(design.length, 4096); i++) append(design[i], design[i].graphic);
  if (!tiles.length) return null;
  if (!Number.isFinite(x0)) x0 = x1 = z0 = z1 = 0;
  // A standalone straight staircase has three rising treads and a
  // landing. Some exports have no names and lack the stairs catalogue.
  // Infer the rise from the actual tread positions in that case.
  if (tiles.length === 9 && ((x0 === x1 && z1 - z0 === 3) || (z0 === z1 && x1 - x0 === 3))) {
    const steps = tiles.filter((t) => t.height === 5).sort((a, b) => a.y - b.y);
    if (
      steps.length === 3 &&
      tiles.every((t) => t.height === 5 || t.height === 10) &&
      Math.abs((steps[2].y - steps[0].y) * 7 - 10) < 0.01
    ) {
      const direction =
        steps[2].x > steps[0].x ? 1 : steps[2].x < steps[0].x ? 3 : steps[2].z > steps[0].z ? 2 : 0;
      for (const t of tiles) {
        if (t.height === 10) t.support = true;
        else {
          t.role = 'stair';
          t.stair = direction;
        }
      }
    }
  }
  return {
    id: item.multiId,
    serial: item.serial,
    x: x + (x0 + x1) / 2,
    y,
    z: z + (z0 + z1) / 2,
    w: x1 - x0 + 1,
    d: z1 - z0 + 1,
    h: top / 7,
    boat:
      classicShip ||
      (item.multiId >= 0x18 && item.multiId <= 0x53 && tiles.some((t) => /ship|deck|hull/.test(t.name))),
    tiles,
    openings,
  };
}
const key = (x, z) => x + ',' + z;
const level = (t) => Math.round(t.y * 7);
const pos = (t) => key(t.x, t.z) + ',' + level(t);

function style(t) {
  if (/log|wood|boards|timber|plank|hide|bamboo/.test(t.name)) return [timber, WOOD];
  if (/brick/.test(t.name)) return [0xb7694c, BRICK];
  if (/plaster|stucco/.test(t.name) || (t.id >= 0x1ff && t.id <= 0x20d)) return [0xe8cda1, PLASTER];
  if (/sandstone/.test(t.name)) return [0xd9b47a, STONE];
  if (/marble/.test(t.name)) return [0xd4d3c7, STONE];
  if (/metal|iron/.test(t.name)) return [0x656972, METAL];
  return [0x979089, STONE];
}

function kind(t, house, surface) {
  if (t.support) return 'support';
  if (t.role === 'stair' && t.stair >= 0 && t.stair < 4) return 'stairs';
  const f = t.flags | 0,
    n = t.name || '';
  // Props on the map may carry structural tile flags for collision.
  if (!house && /signpost|fence|hitching post|iron gate|statue|lantern|lamp post|banner|moongate/.test(n))
    return null;
  if (f & FLAG_ROOF || t.role === 'roof' || /roof|shingle/.test(n)) return 'roof';
  if (t.role === 'door' || f & FLAG_DOOR || /\bdoor\b/.test(n)) return 'door';
  if (/signpost/.test(n)) return 'post';
  if (f & FLAG_WINDOW || /window/.test(n)) return 'window';
  if (/arch\b|archway/.test(n)) return 'arch';
  if (/stairs|steps/.test(n) || (t.role === 'stair' && t.stair !== 12 && f & FLAG_BRIDGE)) return 'stairs';
  if (/banister|railing/.test(n)) return 'rail';
  if (f & FLAG_WALL || t.role === 'wall' || /wall|column|pillar|foundation/.test(n)) return 'wall';
  if (
    (house || t.y > surface + 0.12 || /wooden boards|planks/.test(n)) &&
    (t.role === 'floor' ||
      (f & FLAG_SURFACE && t.height <= 2) ||
      /paver|plank|wooden board|floor/.test(n) ||
      (house && f & FLAG_SURFACE && /^(stone|wood|sandstone)$/.test(n)))
  )
    return 'floor';
  return null;
}

// A moving door must supersede any baked copy at the closed threshold.
// Hinge offsets follow the actual eight graphics, not even/odd art IDs.
function threshold(t) {
  const offset = t.doorOpen ? OPEN_OFFSETS_BY_PIECE[t.doorIndex] : null;
  return offset ? { ...t, x: t.x - offset.dx, z: t.z - offset.dy } : t;
}

// Test reach against the live UO item, but aim at the opening. A swung
// door can be beside the camera when the player looks through its frame.
export function nearDoor(model, eye, yaw) {
  let best = null,
    score = Infinity;
  for (const o of model.objects) {
    if (o.role !== 'door' || !o.serial || Math.abs(o.y - eye.y + (eye.mounted ? 2.45 : 1.6)) > 1.5) continue;
    if (Math.max(Math.abs(o.x - Math.round(eye.x)), Math.abs(o.z - Math.round(eye.z))) > 2) continue;
    const tile = threshold(o);
    const dx = tile.x - eye.x,
      dz = tile.z - eye.z,
      dist = Math.hypot(dx, dz);
    const facing = dist > 0.3 ? (dx * Math.sin(yaw) - dz * Math.cos(yaw)) / dist : 1;
    if (facing < 0.32) continue;
    const d = dist + 0.42 * (1 - facing);
    if (d < score) {
      score = d;
      best = o;
    }
  }
  return best;
}
function orientation(t, walls) {
  if (t.axis) return t.axis;
  if (t.doorIndex != null) return t.doorIndex < 4 ? 'x' : 'z';
  if (/pillar|column|post/.test(t.name)) return 'post';
  const alongX = Number(walls.has(key(t.x - 1, t.z))) + Number(walls.has(key(t.x + 1, t.z)));
  const alongZ = Number(walls.has(key(t.x, t.z - 1))) + Number(walls.has(key(t.x, t.z + 1)));
  if (alongX === alongZ) return t.id & 1 ? 'z' : 'x';
  return alongX > alongZ ? 'x' : 'z';
}

function floor(g, t) {
  const [colour, material] = style(t);
  const { x, z, y } = t;
  const h = t.height > 0 ? (t.height / 7) * (t.flags & FLAG_BRIDGE ? 0.5 : 1) : 0;
  const base = h ? y : y - 0.115;
  const top = y + h;
  // No hidden vertical faces between adjacent zero-height pieces.
  if (h) g.box(x, base, z, 1, h, 1, colour, 0.9, material);
  else
    g.quad(
      [x - 0.5, top, z - 0.5],
      [x - 0.5, top, z + 0.5],
      [x + 0.5, top, z + 0.5],
      [x + 0.5, top, z - 0.5],
      colour,
      0.96,
      material,
    );
  g.quad(
    [x - 0.5, base, z - 0.5],
    [x + 0.5, base, z - 0.5],
    [x + 0.5, base, z + 0.5],
    [x - 0.5, base, z + 0.5],
    colour,
    0.68,
    material,
  );
}
function stair(g, t) {
  const [colour, material] = style(t);
  // The first four pieces in stairs.txt rise N/E/S/W. Examples in
  // multi.mul also contain flared stair ends on a south entrance.
  const side = t.stair >= 0 && t.stair < 4 ? t.stair : 0;
  const length = Math.max(2, t.height || 5) / 7;
  for (let i = 0; i < 3; i++) {
    const across = side & 1;
    const run = ((i - 1) / 3) * (side === 0 || side === 3 ? -1 : 1);
    const h = (length * (i + 1)) / 3;
    g.box(
      t.x + (across ? run : 0),
      t.y,
      t.z + (across ? 0 : run),
      across ? 0.34 : 1,
      h,
      across ? 1 : 0.34,
      colour,
      0.93,
      material,
    );
  }
}

function panel(g, t, axis, part, { roofHeight, neighbours, originPhase }) {
  const along = axis === 'x';
  const x = t.x + (along ? 0 : 0.5),
    z = t.z + (along ? 0.5 : 0),
    y = t.y;
  // Window and door graphics don't reliably identify their wall family.
  // Use only adjacent walls on this storey when filling the gable.
  const adjacent = (u) => neighbours.get(pos({ x: t.x + (along ? u : 0), y, z: t.z + (along ? 0 : u) }));
  const adjacentWall = (part === 'door' || part === 'window') && (adjacent(-1) ?? adjacent(1));
  const [colour, material] = style(adjacentWall || t);
  const h = (t.height === 19 ? 20 : t.height || 20) / 7;
  const point = (u, v, w) => [x + (along ? u : w), y + v, z + (along ? w : u)];
  const block = (u, v, w, width, height, depth, c, m, s = 1) => {
    if (height > 0) g.box(...point(u, v, w), along ? width : depth, height, along ? depth : width, c, s, m);
  };
  const plaster = material === PLASTER;
  const wood = plaster || material === WOOD;
  // Fill both gable ends under pitched roofs, including the back face
  // that the 2D isometric art can leave completely open.
  if (h >= 2) {
    const a = roofHeight(...point(-0.5, h, 0)),
      b = roofHeight(...point(0.5, h, 0));
    if (a != null && b != null && Math.max(a, b) > y + h + 0.01) {
      const left = Math.max(h, a - y),
        right = Math.max(h, b - y);
      g.quad(
        point(-0.5, h, 0),
        point(0.5, h, 0),
        point(0.5, right, 0),
        point(-0.5, left, 0),
        colour,
        0.95,
        material,
      );
      if (wood) block(0.47, h, 0, 0.1, right - h, 0.19, beam, WOOD);
    }
  }
  if (part === 'door') {
    const hinge = t.doorIndex & 1 ? 1 : -1;
    const swing = t.doorIndex & 2 ? 1 : -1;
    const cyan = /metal|iron/.test(t.name) ? 0x555962 : 0x476965;
    for (const s of [-1, 1]) block(s * 0.46, 0, 0, 0.09, h, 0.31, beam, WOOD);
    block(0, h - 0.23, 0, 1, 0.23, 0.31, beam, WOOD);
    block(0, h - 0.1, 0, 1.22, 0.13, 0.43, timber, WOOD);
    if (t.frameOnly) return;
    // A leaf and its hardware rotate together. The opening remains empty
    // when the server relocates a swung door to the neighbouring tile.
    const leaf = (u, v, w, width, height, depth, c, m) => {
      if (t.doorOpen) block(hinge * (0.405 + w), v, swing * (0.42 - hinge * u), depth, height, width, c, m);
      else block(u, v, w, width, height, depth, c, m);
    };
    leaf(0, 0.01, 0, 0.83, h - 0.24, 0.09, cyan, style(t)[1]);
    for (const b of [0.25, h - 0.65]) leaf(0, b, 0, 0.84, 0.105, 0.122, iron, METAL);
    for (const u of [-0.36, 0.36]) leaf(u, 0.11, 0, 0.055, h - 0.34, 0.104, beam, WOOD);
    leaf(-hinge * 0.25, h * 0.43, 0, 0.095, 0.16, 0.19, brass, METAL);
    return;
  }
  if (part === 'rail') {
    block(0, 0.72, 0, 1, 0.1, 0.13, beam, WOOD);
    for (const u of [-0.42, 0, 0.42]) block(u, 0, 0, 0.07, 0.72, 0.07, timber, WOOD);
    return;
  }
  if (part === 'arch') {
    block(0, h - 0.32, 0, 1, 0.32, 0.32, colour, material);
    return;
  }
  const framed = part === 'window' && h > 1.3;
  if (framed) {
    const sill = h * 0.33,
      glazing = h * 0.47;
    block(0, 0, 0, 1, sill, 0.2, colour, material);
    block(0, sill + glazing, 0, 1, h - sill - glazing, 0.2, colour, material);
    for (const u of [-0.44, 0.44]) block(u, sill, 0, 0.125, glazing, 0.22, beam, WOOD);
    block(0, sill, 0, 0.76, glazing, 0.06, 0xffce81, WINDOW);
    block(0, sill, 0, 0.055, glazing, 0.15, beam, WOOD);
    block(0, sill + glazing * 0.55, 0, 0.78, 0.067, 0.15, beam, WOOD);
    block(0, sill - 0.08, 0, 1, 0.1, 0.4, timber, WOOD);
    block(0, sill + glazing - 0.04, 0, 1, 0.12, 0.32, beam, WOOD);
  } else {
    const foundation = t.height === 5 && part === 'wall';
    block(0, 0, 0, 1, foundation ? 1 : h, foundation ? 0.34 : 0.2, colour, material);
    if (foundation) block(0, 0.8, 0, 1, 0.14, 0.4, 0xb4a28a, STONE);
  }
  if (h < 2) return;
  if (wood) {
    block(0, 0, 0, 1, 0.14, 0.27, beam, WOOD);
    block(0.47, 0, 0, 0.11, h, 0.25, beam, WOOD);
    if (plaster && !framed && ((t.x + t.z + originPhase) & 3) === 0) {
      for (const w of [-0.11, 0.11]) {
        g.quad(
          point(-0.47, h * 0.5, w),
          point(-0.47, h * 0.57, w),
          point(0.44, h - 0.1, w),
          point(0.44, h - 0.28, w),
          beam,
          1,
          WOOD,
        );
      }
    }
  }
  block(0, h - 0.14, 0, 1, 0.14, 0.31, wood ? beam : colour, wood ? WOOD : material, 0.82);
}

// A few scenery multis contribute just one visible component. These are
// part of the assembly and do not arrive in the live object stream.
function fixture(g, t) {
  const { name, x, y, z } = t;
  if (name === 'water') g.box(x, y - 0.05, z, 1, 0.05, 1, 0x307e96, 1, 2);
  else if (name === 'scaffold') {
    const h = t.height / 7;
    for (const i of [-0.42, 0.42])
      for (const j of [-0.42, 0.42]) g.box(x + i, y, z + j, 0.11, h, 0.11, timber, 1, WOOD);
    g.box(x, y + h - 0.12, z, 1, 0.12, 1, beam, 1, WOOD);
  } else if (name === 'treasure') {
    for (let i = 0; i < 6; i++)
      g.cone(
        x + Math.cos(i * 1.05) * 0.19,
        y,
        z + Math.sin(i * 1.05) * 0.19,
        0.11,
        0.11,
        0.06 + 0.06 * (i % 3),
        brass,
        7,
        1,
        METAL,
      );
    g.cone(x, y + 0.04, z, 0.14, 0.08, 0.23, 0xcb2843, 6, 1, METAL);
  } else if (/^(energy|glow|magical sparkles)$/.test(name)) {
    g.cone(x, y - 0.31, z, 0.01, 0.14, 0.31, 0x65b4ff, 5, 1, 18);
    g.cone(x, y, z, 0.14, 0.01, 0.31, 0xafe5ff, 5, 1, 18);
  } else return false;
  return true;
}

export function drawBuildings(g, model) {
  const handled = new Set(),
    walls = new Set(),
    neighbours = new Map(),
    doors = new Map(),
    parts = [],
    props = [],
    roofs = [];
  const levels = new Map(model.ground.map((t) => [key(t.x, t.z), t.y]));
  const sorted = new Set();
  function visit(t, house) {
    const part = kind(t, house, levels.get(key(t.x, t.z)) ?? 0);
    if (!part) {
      if (house && !fixture(g, t)) props.push(t);
      return;
    }
    if (!house) handled.add(t);
    const token = pos(t) + ',' + t.id;
    if (sorted.has(token)) return;
    sorted.add(token);
    if (part === 'roof') {
      roofs.push(t);
      return;
    }
    if (part === 'door') {
      const at = threshold(t),
        p = pos(at);
      if (!doors.has(p) || doors.get(p).frameOnly || t.serial || t.doorOpen) doors.set(p, at);
      return;
    }
    if (part === 'wall' || part === 'window' || part === 'arch') walls.add(key(t.x, t.z));
    if (part === 'wall') neighbours.set(pos(t), t);
    parts.push({ t, part, house });
  }
  for (const h of model.houses) {
    if (h.boat) buildShip(g, h);
    else {
      for (const t of h.openings ?? []) doors.set(pos(t), t);
      const start = roofs.length;
      for (const t of h.tiles) visit(t, h);
      // The six classic cottage designs omit one corner hidden by the
      // neighbouring isometric art. Finish the eave only on these roofs.
      if (h.id >= 0x64 && h.id <= 0x6f && roofs.length - start === 48 && h.w === 7 && h.d === 7) {
        const patches = roofs.slice(start);
        const corner = patches.find((t) => t.x === h.x + 4 && t.z === h.z + 3);
        if (corner && !patches.some((t) => t.x === h.x + 4 && t.z === h.z + 4)) {
          const cottage = { x: h.x, z: h.z };
          for (let i = start; i < roofs.length; i++) roofs[i] = { ...roofs[i], cottage };
          roofs.push({ ...corner, z: corner.z + 1, cottage });
        }
      }
    }
  }
  for (const t of model.objects) visit(t, false);
  const roofHeight = buildRoof(g, roofs);
  const context = { roofHeight, neighbours, originPhase: (model.ox ?? 0) + (model.oz ?? 0) };
  for (const t of doors.values()) panel(g, t, orientation(t, walls), 'door', context);
  for (const { t, part, house } of parts) {
    if (part === 'support') {
      const [color, material] = style(t);
      g.box(t.x, t.y, t.z, 1, t.height / 7, 1, color, 0.93, material);
      continue;
    }
    if (part === 'stairs') {
      stair(g, t);
      continue;
    }
    if (part === 'floor') {
      floor(g, t);
      continue;
    }
    if (part === 'post') {
      // Sign art is offset at the height of the raised foundation even
      // though its foot is outside the house on the surrounding terrain.
      const base = Math.min(t.y, levels.get(key(t.x, t.z)) ?? house.y);
      g.box(t.x, base, t.z, 0.1, t.y + 2.1 - base, 0.1, beam, 1, WOOD);
      g.box(t.x + 0.27, t.y + 1.9, t.z, 0.69, 0.08, 0.08, beam, 1, WOOD);
      continue;
    }
    // Old multi art stacks short gable segments. The continuous underside
    // of the sloped roof already provides a more exact closure here.
    if (t.height === 3 && roofHeight(t.x, t.y, t.z) != null) continue;
    const axis = orientation(t, walls);
    if (axis === 'post') {
      const [c, m] = style(t),
        width = /pillar|column/.test(t.name) ? 0.35 : 0.24;
      g.box(t.x + 0.5, t.y, t.z + 0.5, width, (t.height || 20) / 7, width, c, 1, m);
    } else if (axis === 'both') {
      panel(g, t, 'x', part, context);
      panel(g, t, 'z', part, context);
    } else panel(g, t, axis, part, context);
  }
  if (props.length) drawLife(g, { ...model, objects: props });
  return handled;
}
