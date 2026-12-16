import { stepDirection, stepRise } from './diorama-steps.js';
import { facade, panelFinish, recessedBay, finishCode } from './diorama-facade.js';
import { joinery } from './diorama-joinery.js';
import { localStone, plinth } from './diorama-weathering.js';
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
  FLAG_IMPASSABLE,
  FLAG_NOSHOOT,
} from '../shared/tiledata-flags.js';
import { drawArches, masonryAxis, merlon, openingTrim } from './diorama-masonry.js';
import { drawFloors, districtPiece, districtMaterial, drawCorner } from './diorama-floors.js';
import { doorHints, threshold, doorStyle } from './diorama-door-catalogue.js';
import { drawDoor } from './diorama-doors.js';
import { drawAttachment } from './diorama-attachments.js';
import { collectFountain, drawFountains, drawWell } from './diorama-fountains.js';
import { exterior, drawExterior } from './diorama-outdoors.js';
import { crossing, drawCrossings } from './diorama-crossings.js';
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
  const door = doorHints(id, assets);
  if (door) return door;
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
  const ink = id <= 0x3ed && assets.radarcol?.statics?.[id];
  if (ink) hints.radarTone = ink;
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
          id,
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
    // The multi origin can sit half a tile away from the hull's centre.
    originX: x,
    originZ: z,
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
  const district = districtMaterial(t);
  if (district) return district;
  const stock = facade(t);
  if (stock) return stock;
  if (/dungeon/.test(t.name)) return [0x716d65, STONE];
  if (/paver|cobblestone|flagstone/.test(t.name)) return [/dark/.test(t.name) ? 0x786f65 : 0xaba18f, 11];
  if (/log|wood|boards|timber|plank|hide|bamboo|^deck$/.test(t.name)) return [timber, WOOD];
  if (/brick/.test(t.name)) return [0xb7694c, BRICK];
  if (/plaster|stucco/.test(t.name) || (t.id >= 0x1ff && t.id <= 0x20d)) return [0xe8cda1, PLASTER];
  if (/sandstone/.test(t.name)) return [0xd9b47a, STONE];
  if (/marble/.test(t.name)) return [0xd4d3c7, STONE];
  if (/metal|iron/.test(t.name)) return [0x656972, METAL];
  return [0x979089, STONE];
}

function kind(t, house, surface) {
  if (t.support) return 'support';
  const f = t.flags | 0,
    n = t.name || '';
  if (t.role === 'door' || f & FLAG_DOOR || /\bdoor\b|^portcullis$/.test(n)) return 'door';
  // Named interactives have their own geometry and serials in drawCurio.
  if (!house && (n === 'serpent pillar' || n.startsWith('wall_safe_'))) return null;
  if (n === 'fountain') return 'fountain';
  if (n === 'chimney' || n === 'smokestack') return 'chimney';
  if (/^(?:well$|wishing[_ ]well|well_)/.test(n)) return 'well';
  if (exterior(n, t.id)) return 'outdoor';
  // Several classic planks have both the Wall and Surface bits. They
  // must be laid horizontally, even when they are one Z unit thick.
  if (/^(?:wooden (?:bridge|planks?|logs)|deck|gang plank)$/.test(n) && t.height <= 3) return 'floor';
  if (crossing(t)) return 'crossing';
  const piece = districtPiece(t);
  if (piece) return piece;
  // The number of corners differs between staircase families. The
  // final solid block is not always the thirteenth piece in stairs.txt.
  if (
    f & FLAG_BRIDGE &&
    f & FLAG_SURFACE &&
    t.height === 10 &&
    (t.role === 'stair' || /^(stone|wood|marble|sandstone)$/.test(n))
  )
    return 'support';
  if (t.role === 'stair' && t.stair >= 0 && t.stair < 4) return 'stairs';
  // Props on the map may carry structural tile flags for collision.
  if (
    /torch|carpet|floor cracks|wall painting|wall sconce|wall hanging|portrait|wall candle|wall shelf|wall mounted|wall lamp|tapestry|wall shield|bookshelf|bookcase/.test(
      n,
    )
  )
    return null;
  if (!house && /signpost|fence|hitching post|iron gate|statue|lantern|lamp post|banner|moongate/.test(n))
    return null;
  if (f & FLAG_ROOF || t.role === 'roof' || /roof|shingle/.test(n)) return 'roof';
  if (/signpost/.test(n)) return 'post';
  if (f & FLAG_WINDOW || /window/.test(n)) return 'window';
  // 0x88/89 are named "stone wall" but are passable lintels between
  // arch ends. They must never block the passage under a castle bridge.
  if (
    /\barch(?:way)?\b/.test(n) ||
    (f & FLAG_WALL &&
      !(f & (FLAG_IMPASSABLE | FLAG_NOSHOOT)) &&
      (t.id === 0x88 || t.id === 0x89 || t.id === 0x171 || t.id === 0x172) &&
      /wall/.test(n))
  )
    return 'arch';
  if (/stairs|steps/.test(n) || (t.role === 'stair' && t.stair !== 12 && f & FLAG_BRIDGE)) return 'stairs';
  if (/banister|railing/.test(n)) return 'rail';
  if (
    t.height === 0 &&
    (t.role === 'floor' || f & FLAG_SURFACE) &&
    /floor|paver|plank|boards/.test(n) &&
    f & FLAG_WALL
  )
    return 'floor';
  if (f & FLAG_WALL || t.role === 'wall' || /wall|column|pillar|foundation|buttress|battlement/.test(n))
    return 'wall';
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

// Test reach against the live UO item, but aim at the opening. A swung
// door can be beside the camera when the player looks through its frame.
export function nearDoor(model, eye, yaw) {
  let best = null,
    score = Infinity;
  for (const o of model.objects) {
    if (o.role !== 'door' || !o.serial) continue;
    const level = o.y - eye.y + (eye.mounted ? 2.45 : 1.6);
    const raised = o.doorLift && Math.abs(level - 20 / 7) < 1;
    if (!raised && Math.abs(level) > 1.5) continue;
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
      best = raised ? { ...o, doorOpen: true } : o;
    }
  }
  return best;
}
function orientation(t, walls) {
  const axis = masonryAxis(t);
  if (axis) return axis;
  if (t.axis) return t.axis;
  if (t.doorIndex != null) return t.doorIndex < 4 ? 'x' : 'z';
  if (/pillar|column|post|buttress/.test(t.name)) return 'post';
  const has = (x, z) => Number(walls.has(pos({ x, y: t.y, z })));
  const alongX = has(t.x - 1, t.z) + has(t.x + 1, t.z);
  const alongZ = has(t.x, t.z - 1) + has(t.x, t.z + 1);
  if (alongX === alongZ) return t.id & 1 ? 'z' : 'x';
  return alongX > alongZ ? 'x' : 'z';
}

function stair(g, t) {
  const [colour, material] = style(t);
  const side = stepDirection(t);
  const length = stepRise(t);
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

function panel(
  g,
  t,
  axis,
  part,
  { roofHeight, neighbours, originPhase, stone, walls, doors, doorLeaves, windows },
) {
  const along = axis === 'x';
  const x = t.x + (along ? 0 : 0.5),
    z = t.z + (along ? 0.5 : 0),
    y = t.y;
  // Window and door graphics don't reliably identify their wall family.
  // Use only adjacent walls on this storey when filling the gable.
  const adjacent = (u) => neighbours.get(pos({ x: t.x + (along ? u : 0), y, z: t.z + (along ? 0 : u) }));
  const adjacentWall = (part === 'door' || part === 'window') && (adjacent(-1) ?? adjacent(1));
  const [base, material, pattern, glass = 0] = style(adjacentWall || t);
  const skin = stone(t, base, along);
  const finish = finishCode(pattern);
  const colour = (adjacentWall || t).color ?? (material === STONE || material === BRICK ? skin.tone : base);
  const h = (t.height === 19 ? 20 : t.height || 20) / 7;
  const point = (u, v, w) => [x + (along ? u : w), y + v, z + (along ? w : u)];
  const block = (u, v, w, width, height, depth, c, m, s = 1, runoff = 0) => {
    if (height > 0)
      g.box(
        ...point(u, v, w),
        along ? width : depth,
        height,
        along ? depth : width,
        c,
        s,
        m,
        m === material && c === colour ? finish : 1,
        runoff,
      );
  };
  const plaster = material === PLASTER;
  const wood = plaster || material === WOOD;
  const brick = material === BRICK;
  const trim = brick
    ? 0xc1aa87
    : pattern === 'sandstone' || pattern === 'lime'
      ? 0xc79762
      : pattern === 'marble'
        ? 0xdbd6c6
        : 0x9e9789;
  const detailed = t.x * t.x + t.z * t.z < 529;
  const close = t.x * t.x + t.z * t.z < 144 && g.remaining > 56000;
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
      if (close) {
        // Return each verge to the gable. The slope comes from the same
        // samples used to close the roof to avoid daylight at pitched ends.
        for (const side of [-1, 1]) {
          g.quad(
            point(-0.5, left, 0),
            point(0.5, right, 0),
            point(0.5, right - 0.082, side * 0.138),
            point(-0.5, left - 0.082, side * 0.138),
            wood ? beam : colour,
            0.72,
            wood ? WOOD : material,
          );
          g.quad(
            point(-0.5, left - 0.082, side * 0.138),
            point(0.5, right - 0.082, side * 0.138),
            point(0.5, right - 0.141, 0),
            point(-0.5, left - 0.141, 0),
            beam,
            0.63,
            WOOD,
          );
        }
      }
    }
  }
  if (part === 'door') {
    drawDoor(g, { ...t, x, y, z, h, along, colour, material, style: doorStyle(t) }, block, doorLeaves);
    return;
  }
  if (part === 'rail') {
    const height = Math.max(0.74, Math.min(1.34, h));
    const railColour = wood ? beam : colour;
    block(0, height, 0, 1, 0.1, 0.15, railColour, material);
    block(0, 0.041, 0, 1, 0.098, 0.134, railColour, material);
    for (const u of [-0.375, -0.125, 0.125, 0.375]) {
      block(u, 0.138, 0, 0.063, height - 0.138, 0.073, railColour, material);
      if (detailed) block(u, 0.23, 0, 0.095, 0.152, 0.094, railColour, material);
    }
    return;
  }
  if (/arrow loop/.test(t.name)) {
    block(0, 0, 0, 1, h * 0.36, 0.42, colour, material);
    block(0, h * 0.74, 0, 1, h * 0.26, 0.42, colour, material);
    for (const i of [-1, 1]) block(i * 0.286, h * 0.36, 0, 0.428, h * 0.38, 0.42, colour, material);
    return;
  }
  const framed = part === 'window' && h > 1.3;
  if (framed) {
    const sill = h * 0.33,
      glazing = h * 0.47;
    windows?.push({ x, y: y + sill + glazing * 0.5, z, along, glass, glazing });
    block(0, 0, 0, 1, sill, wood ? 0.2 : 0.295, colour, material, 1, detailed && skin.outside ? 1 : 0);
    block(0, sill + glazing, 0, 1, h - sill - glazing, wood ? 0.2 : 0.295, colour, material);
    for (const u of [-0.44, 0.44]) block(u, sill, 0, 0.125, glazing, 0.22, beam, WOOD);
    block(0, sill, 0, 0.76, glazing, 0.06, 0xffce81, WINDOW);
    block(0, sill, 0, 0.055, glazing, 0.15, beam, WOOD);
    block(0, sill + glazing * 0.55, 0, 0.78, 0.067, 0.15, beam, WOOD);
    block(0, sill - 0.08, 0, 1.075, 0.1, 0.46, wood ? timber : trim, wood ? WOOD : PLASTER);
    block(0, sill + glazing - 0.04, 0, 1.075, 0.12, 0.39, wood ? beam : trim, wood ? WOOD : PLASTER);
    if (close) {
      // Splayed jambs and sloped drip edges join the recessed pane to
      // the frame. Both sides are visible in a walk-through interior.
      const top = sill + glazing - 0.038;
      for (const side of [-1, 1]) {
        for (const sign of [-1, 1])
          g.quad(
            point(0.338 * sign, sill + 0.021, 0.032 * side),
            point(0.381 * sign, sill + 0.021, 0.113 * side),
            point(0.381 * sign, top, 0.113 * side),
            point(0.338 * sign, top, 0.032 * side),
            wood ? timber : trim,
            sign === side ? 0.87 : 0.73,
            wood ? WOOD : PLASTER,
          );
        g.quad(
          point(-0.489, sill + 0.05, 0.076 * side),
          point(0.489, sill + 0.05, 0.076 * side),
          point(0.489, sill + 0.021, 0.229 * side),
          point(-0.489, sill + 0.021, 0.229 * side),
          wood ? timber : trim,
          1.14,
          wood ? WOOD : PLASTER,
        );
        g.quad(
          point(-0.49, top - 0.029, 0.065 * side),
          point(0.49, top - 0.029, 0.065 * side),
          point(0.49, top, 0.194 * side),
          point(-0.49, top, 0.194 * side),
          beam,
          0.66,
          WOOD,
        );
      }
    }
    if (!wood && detailed) {
      for (const u of [-0.46, 0.46]) block(u, sill, 0, 0.117, glazing, 0.338, trim, PLASTER, 0.96);
      block(0, sill + glazing + 0.08, 0, 0.183, 0.105, 0.412, trim, PLASTER, 1.08);
      block(0, 0, 0, 1, 0.24, 0.373, colour, material, 0.69);
    }
  } else {
    const foundation = t.height === 5 && part === 'wall';
    const masonry = !wood && (material === STONE || material === BRICK);
    const depth = foundation ? 0.34 : masonry ? 0.295 : 0.2;
    const finished = close && !foundation && part === 'wall' && h > 2.1 && skin.outside;
    if (
      finished &&
      skin.seed > 0.79 &&
      (pattern === 'sandstone' || pattern === 'lime' || pattern === 'marble')
    )
      recessedBay(block, skin.outside, h, depth, colour, material, trim);
    else block(0, 0, 0, 1, h, depth, colour, material, 1, detailed && skin.outside && h >= 2 ? 2 : 0);
    if (finished) panelFinish(g, point, pattern, skin.outside, h, colour, trim, skin.seed);
    if (foundation)
      block(0, h - 0.09, 0, 1, 0.09, 0.433, brick ? trim : colour, brick ? PLASTER : material, 1.12);
    if (masonry && part === 'wall' && (foundation || h >= 2) && !/dungeon/.test(t.name))
      plinth(g, t, point, skin, material, foundation);
    if (masonry && h >= 2) {
      block(0, 0, 0, 1, 0.24, 0.373, colour, material, 0.69);
      if (part === 'wall' && detailed && !/dungeon/.test(t.name)) {
        const k = (i, v = 0) => pos({ x: t.x + (along ? i : 0), y: y + v, z: t.z + (along ? 0 : i) });
        if (!walls.has(k(1))) {
          // A bank or keep can have a plain opening without door
          // graphics. Add a reveal only under an actual upper wall and
          // leave the entire floor passage free, including live doors.
          for (let gap = 1; gap <= 3; gap++) {
            if (doors.has(k(gap)) || !walls.has(k(gap, h))) break;
            if (!walls.has(k(gap + 1))) continue;
            if (adjacent(gap + 1)) openingTrim(gap, h, block, point, g, trim);
            break;
          }
        }
        if (t.axis === 'both') {
          // Bond every other quoin into the perpendicular wall. Each
          // half stops at the near edge of the continuous corner core.
          for (let i = 0; i < 8; i++) {
            const w = (i % 2 === 0) === along ? 0.443 : 0.248;
            block(
              0.5 - w / 2 + 0.134,
              (h * i) / 8,
              0,
              w,
              h / 8 - 0.014,
              0.349,
              trim,
              PLASTER,
              i % 2 ? 0.87 : 1,
            );
          }
        }
      }
    }
  }
  if (h < 2) return;
  joinery(g, t, skin, block, point, h, wood, framed);
  if (wood) {
    block(0, 0, 0, 1, 0.14, 0.27, beam, WOOD);
    block(0.47, 0, 0, 0.11, h, 0.25, beam, WOOD);
    if (
      plaster &&
      !framed &&
      pattern !== 'halfTimber' &&
      pattern !== 'lime' &&
      ((t.x + t.z + originPhase) & 3) === 0
    ) {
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
  block(
    0,
    h - 0.14,
    0,
    1,
    0.14,
    wood ? 0.31 : 0.359,
    wood ? beam : brick ? trim : colour,
    wood ? WOOD : brick ? PLASTER : material,
    0.82,
  );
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

export function drawBuildings(g, model, doorLeaves, windows) {
  const handled = new Set(),
    walls = new Set(),
    neighbours = new Map(),
    doors = new Map(),
    fountains = new Map(),
    outside = [],
    crossings = [],
    parts = [],
    props = [],
    arches = [],
    floors = [],
    roofs = [];
  const levels = new Map(model.ground.map((t) => [key(t.x, t.z), t.y]));
  const sorted = new Set();
  function visit(t, house) {
    // Exports mark some wall decorations as masonry. They must be thin
    // and independently pickable even when a wall shares the same tile.
    if (!house && drawAttachment(g, t)) {
      handled.add(t);
      return;
    }
    const part = kind(t, house, levels.get(key(t.x, t.z)) ?? 0);
    if (!part) {
      if (house && !fixture(g, t)) props.push(t);
      return;
    }
    if (!house) handled.add(t);
    if (part === 'crossing') {
      crossings.push(t);
      return;
    }
    if (part === 'outdoor') {
      const family = exterior(t.name, t.id);
      if (family === 'ruin') walls.add(pos(t));
      outside.push({ t, part: family });
      return;
    }
    if (part === 'fountain') {
      collectFountain(fountains, t);
      return;
    }
    if (part === 'door') {
      const at = threshold(t),
        p = pos(at),
        old = doors.get(p);
      if (!old || old.frameOnly || t.serial || (!old.serial && t.doorOpen)) doors.set(p, at);
      return;
    }
    const token = pos(t) + ',' + t.id;
    if (sorted.has(token)) return;
    sorted.add(token);
    if (part === 'roof') {
      roofs.push(t);
      return;
    }
    if (part === 'wall' || part === 'window' || part === 'arch' || part === 'rail') walls.add(pos(t));
    if (part === 'arch') {
      arches.push(t);
      return;
    }
    if (part === 'floor') {
      floors.push(t);
      return;
    }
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
  if (crossings.length) {
    // Grass and flowers share some of Trammel's ramp tiles. They sit
    // below the ramp in the original sprite order, not through its face.
    const ramps = new Set();
    for (const t of crossings) if (t.name === 'wooden ramp') ramps.add(pos(t));
    if (ramps.size)
      for (const t of model.objects)
        if (!t.serial && !t.height && /flower|grass|fern/.test(t.name) && ramps.has(pos(t))) handled.add(t);
  }
  // Portcullises use the same graphic at Z and Z + 20. A live raised
  // grate must displace its baked copy, not leave a second closed gate.
  for (const t of doors.values()) {
    if (!t.doorLift || !t.serial) continue;
    const below = pos({ ...t, y: t.y - 20 / 7 });
    const baked = doors.get(below);
    if (baked?.doorLift && baked.id === t.id && !baked.serial) doors.delete(below);
  }
  if (model.underground) {
    // Close the vertical gap between the spring line and the vault.
    // Use the ceiling material so the overhead cutaway also hides it.
    for (const t of model.objects) {
      if (t.height !== 22 || !/^dungeon (wall|arch)/.test(t.name)) continue;
      const axis = orientation(t, walls),
        h = t.y + t.height / 7;
      const w = axis === 'x' || axis === 'both',
        d = axis === 'z' || axis === 'both';
      if (w || axis === 'post')
        g.box(t.x + (w ? 0 : 0.5), h, t.z + 0.5, w ? 1 : 0.27, 1.19, 0.28, 0x766c62, 0.83, 25);
      if (d) g.box(t.x + 0.5, h, t.z, 0.28, 1.19, 1, 0x766c62, 0.83, 25);
    }
  }
  drawArches(g, arches, (t) => orientation(t, walls), style);
  if (floors.length) drawFloors(g, floors, style, levels, model);
  const roofHeight = buildRoof(g, roofs);
  const context = {
    roofHeight,
    neighbours,
    walls,
    doors,
    doorLeaves,
    originPhase: (model.ox ?? 0) + (model.oz ?? 0),
    stone: localStone(model),
    windows,
  };
  for (const t of doors.values()) panel(g, t, orientation(t, walls), 'door', context);
  for (const { t, part, house } of parts) {
    if (part === 'corner') {
      drawCorner(g, t, style(t));
      continue;
    }
    if (part === 'support') {
      const [color, material] = style(t);
      g.box(t.x, t.y, t.z, 1, t.height / (t.flags & FLAG_BRIDGE ? 14 : 7) - 0.003, 1, color, 0.93, material);
      continue;
    }
    if (part === 'well') {
      const start = g.count;
      drawWell(g, t, t.x * t.x + t.z * t.z < 196);
      if (t.serial) g.mark(start, t.serial);
      continue;
    }
    if (part === 'chimney') {
      // These short stacks often also have the Wall or Roof bit. Their
      // square flue shares its centre and elevation with the smoke plume.
      const { x, y, z } = t,
        start = g.count;
      const h = Math.max(0.39, (t.height || 6) / 7);
      g.box(x, y, z, 0.59, h - 0.09, 0.56, t.color ?? 0x8c5c42, 0.91, BRICK);
      g.box(x, y + h - 0.111, z, 0.741, 0.111, 0.692, 0x78685b, 1, STONE);
      g.box(x, y + h, z, 0.41, 0.009, 0.423, 0x26211f, 1, 0);
      if (x * x + z * z < 144 && g.remaining > 40000) {
        for (const offset of [-0.216, 0.216]) {
          g.box(x + offset, y + h, z, 0.059, 0.074, 0.48, 0x765540, 1, 8);
          g.box(x, y + h, z + offset, 0.377, 0.074, 0.053, 0x815e47, 1, 8);
        }
      }
      if (x * x + z * z < 144) g.box(x, y + h - 0.293, z, 0.665, 0.067, 0.629, 0x705443, 1, STONE);
      if (t.serial) g.mark(start, t.serial);
      continue;
    }
    if (part === 'stairs') {
      stair(g, t);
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
    if (t.id >= 0x2ce && t.id <= 0x2d9 && t.name === 'stone wall') {
      const [color, material] = style(t);
      merlon(g, t, axis, color, material);
    } else if (axis === 'post') {
      const [c, m] = style(t),
        width = /pillar|column|buttress/.test(t.name) ? 0.47 : 0.285;
      const h = (t.height || 20) / 7;
      g.box(t.x + 0.5, t.y, t.z + 0.5, width, h, width, c, 1, m);
      if (h >= 2)
        for (const v of [0, h - 0.19])
          g.box(t.x + 0.5, t.y + v, t.z + 0.5, width + 0.19, 0.19, width + 0.19, c, 0.87, m);
    } else if (axis === 'both') {
      panel(g, t, 'x', part, context);
      panel(g, t, 'z', part, context);
    } else panel(g, t, axis, part, context);
  }
  if (fountains.size) drawFountains(g, fountains);
  if (crossings.length) drawCrossings(g, crossings, levels, model.underground);
  if (outside.length) drawExterior(g, outside, model, (t) => orientation(t, walls));
  if (props.length) drawLife(g, { ...model, objects: props });
  return handled;
}
