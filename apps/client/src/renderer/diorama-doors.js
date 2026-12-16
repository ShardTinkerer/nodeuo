import { createGeometry, TRIANGLE_SIZE } from './diorama-geometry.js';
import { createFleet } from './diorama-boats.js';
import { tint } from './diorama-craft.js';
import { drawChestLid } from './diorama-props.js';
import { drawRelief } from './diorama-relief.js';
import { drawSwitch } from './diorama-puzzle.js';

const iron = 0x303536,
  steel = 0x5b6468,
  brass = 0xc39853,
  gold = 0xe5be73,
  beam = 0x533523;
const MAX_LEAVES = 80;
function finish(d) {
  switch (d.style) {
    case 'bars':
    case 'lift':
    case 'grille':
    case 'iron':
      return [d.color ?? steel, 16];
    case 'moon':
      return [d.color ?? 0x325263, 16];
    case 'wicker':
      return [d.color ?? 0xaa8146, 3];
    default:
      return [
        d.color ??
          (d.doorCategory === 3 || d.doorCategory === 10
            ? 0x72412a
            : d.doorCategory === 5 || d.doorCategory === 8
              ? 0xb78247
              : 0x95623c),
        3,
      ];
  }
}

// The static worker owns frames. Only actual, nearby server items need
// moving geometry. Scenery and offline previews use the very same pose.
export function drawDoor(g, d, block, leaves) {
  const [col, m] = finish(d);
  const h = d.h;
  const gate = d.style === 'fence' || d.style === 'grille';
  const near = d.x * d.x + d.z * d.z < 144;
  const casing = m === 16 ? iron : beam;
  if (d.style !== 'secret' && d.style !== 'lift') {
    for (const s of [-1, 1]) {
      const u = s * 0.46;
      block(u, 0, 0, 0.09, h, 0.264, casing, m);
      if (near) {
        block(u, 0.006, 0, 0.132, 0.179, 0.314, m === 16 ? steel : 0x6c5a48, m === 16 ? 16 : 4);
        block(u, h - 0.189, 0, 0.122, 0.089, 0.323, gate ? col : brass, gate ? m : 16);
      }
    }
    if (!gate) {
      block(0, h - 0.23, 0, 1, 0.23, 0.313, casing, m);
      block(0, h - 0.112, 0, 1.128, 0.128, 0.401, col, m);
      if (near) {
        block(0, h - 0.184, 0, 1.029, 0.026, 0.338, brass, 16);
        block(0, h - 0.205, 0, 0.14, 0.212, 0.426, brass, 16);
      }
    }
  }
  if (d.frameOnly) return;
  if (d.serial && leaves && leaves.length < MAX_LEAVES && d.x * d.x + d.z * d.z < 24 * 24) {
    d.base = d.id - Number(!!d.doorOpen && !d.doorLift);
    leaves.push(d);
    return;
  }
  leaf(g, d, d.doorLift ? 0 : Number(!!d.doorOpen));
}

// All detail is expressed in leaf coordinates, so hinges, inset panels,
// grille gaps, braces and hardware rotate as one physical assembly.
function leaf(g, d, f) {
  const { along, style } = d;
  const lift = style === 'lift',
    slide = style === 'slide',
    secret = style === 'secret';
  const gate = style === 'grille' || style === 'fence';
  const hinge = (d.doorIndex & 1 ? 1 : -1) * (along ? 1 : -1);
  const swing = (d.doorIndex & 2 ? 1 : -1) * (along ? 1 : -1);
  const pivot = hinge * (secret ? 0.49 : 0.405);
  const a = lift || slide ? 0 : f * Math.PI * 0.5;
  const sin = Math.sin(a) * hinge * swing,
    cos = a === Math.PI / 2 ? 0 : Math.cos(a);
  const h = d.h - (lift || secret ? 0 : gate ? 0.09 : 0.24);
  const detail = d.x * d.x + d.z * d.z < 144;
  const p = (u, v, w) => {
    const l = pivot + (u - pivot) * cos + w * sin + (slide ? hinge * f * 0.925 : 0);
    const depth = w * cos - (u - pivot) * sin + (slide ? 0.128 * Math.sin(f * Math.PI) : 0);
    return [d.x + (along ? l : depth), d.y + v + (lift ? f : 0), d.z + (along ? depth : l)];
  };
  const block = (u, v, w, width, height, depth, col, m) => {
    if (height <= 0) return;
    if (!sin || !cos) {
      const straight = along === !sin;
      g.box(...p(u, v, w), straight ? width : depth, height, straight ? depth : width, col, 1, m);
      return;
    }
    const l = u - width * 0.5,
      r = l + width,
      b = w - depth * 0.5,
      e = b + depth,
      top = v + height;
    const ring = [p(l, v, b), p(l, v, e), p(r, v, e), p(r, v, b)];
    const cap = [p(l, top, b), p(l, top, e), p(r, top, e), p(r, top, b)];
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) & 3;
      g.quad(ring[i], ring[j], cap[j], cap[i], col, 1, m);
    }
    g.quad(...cap, col, 1, m);
  };
  const [col, m] = finish(d);
  if (secret) {
    block(0, 0, 0, 1, h, 0.295, d.colour, d.material);
    if (d.material === 4 || d.material === 8) block(0, 0, 0, 1, 0.24, 0.373, d.colour, d.material);
    block(0, h - 0.14, 0, 1, 0.14, 0.359, d.colour, d.material);
    // Hide the mechanism until this actual leaf starts to rotate. Its
    // exposed edge reveals an inlaid seal and the recessed bronze pins.
    if (detail && f > 0) {
      const u = -hinge * 0.501;
      for (const v of [0.19, 0.81])
        block(u, h * v, 0, 0.014, 0.087, 0.258, brass, 16);
      const a = h * 0.5;
      for (const side of [-1, 1]) {
        const w = 0.107 * side, k = 0.071 * side;
        g.quad(p(u,a+0.259,0),p(u,a,w),p(u,a,k),p(u,a+0.133,0),gold,1,16);
        g.quad(p(u,a-0.259,0),p(u,a,w),p(u,a,k),p(u,a-0.133,0),gold,1,16);
      }
    }
    return;
  }
  if (style === 'bars' || style === 'grille' || lift) {
    const r = lift ? 0.415 : 0.34;
    for (let i = -2; i <= 2; i++) {
      const u = (i * r) / 2;
      block(u, lift ? 0.134 : 0.014, 0, lift ? 0.079 : 0.042, h - (lift ? 0.134 : 0.034), 0.079, iron, 16);
      if (lift || style === 'grille') {
        const sign = lift ? -1 : 1,
          base = lift ? 0.175 : h - 0.036;
        for (const s of [-1, 1])
          g.face(
            p(u - 0.073, base, 0.051 * s),
            p(u + 0.073, base, 0.051 * s),
            p(u, base + 0.171 * sign, 0),
            steel,
            1,
            16,
          );
      }
      if (detail && !lift) block(u, h * 0.618, 0, 0.072, 0.077, 0.111, brass, 16);
    }
    for (const v of [0.129, 0.815]) block(0, h * v, 0, lift ? 1 : 0.834, 0.089, 0.123, col, 16);
    if (lift) {
      block(0, h * 0.477, 0, 1, 0.098, 0.127, col, 16);
      return;
    }
    if (!gate) block(0, h - 0.11, 0, 0.84, 0.098, 0.109, col, 16);
  } else if (style === 'fence') {
    for (const u of [-0.35, -0.175, 0, 0.175, 0.35]) block(u, 0.037, 0, 0.122, h - 0.04, 0.071, col, m);
    for (const v of [0.18, 0.75]) block(0, h * v, 0, 0.84, 0.098, 0.108, beam, 3);
    for (const s of [-1, 1])
      g.quad(
        p(-0.34, h * 0.233, 0.056 * s),
        p(-0.34, h * 0.346, 0.056 * s),
        p(0.34, h * 0.787, 0.056 * s),
        p(0.34, h * 0.674, 0.056 * s),
        col,
        1,
        3,
      );
  } else {
    // A verdigris backing is visible between the raised timber panels.
    block(0, 0.01, 0, 0.83, h, 0.09, style === 'oak' ? 0x476965 : tint(col, 0.72), m);
    if (slide) {
      block(0, 0.14, 0, 0.73, h - 0.24, 0.104, 0xe7d2ab, 9);
      for (let j = 1; j <= 6; j++) block(0, (h * j) / 7, 0, 0.79, 0.029, 0.125, beam, 3);
      for (const u of [-0.22, 0, 0.22]) block(u, 0.12, 0, 0.025, h - 0.21, 0.123, beam, 3);
    } else if (style === 'moon' || style === 'carved') {
      block(0, 0.13, 0, 0.704, h - 0.25, 0.105, col, m);
      for (const s of [-1, 1]) {
        const v = h * 0.602;
        for (let i = 0; i < 8; i++) {
          const ray = (j, r) =>
            p(Math.cos((j * Math.PI) / 4) * r, v + Math.sin((j * Math.PI) / 4) * r * 1.41, 0.066 * s);
          g.face(ray(i - 0.5, 0.102), ray(i, i % 2 ? 0.164 : 0.257), ray(i + 0.5, 0.102), brass, 1, 16);
          g.face(
            ray(i - 0.5, 0.102),
            ray(i + 0.5, 0.102),
            p(0, v, 0.075 * s),
            style === 'moon' ? 0x69c7dd : gold,
            1,
            style === 'moon' ? 18 : 16,
          );
        }
      }
    } else if (style === 'iron') {
      for (const v of [0.12, 0.555]) block(0, h * v, 0, 0.627, h * 0.331, 0.113, col, 16);
      for (const u of [-0.36, 0.36]) block(u, 0.026, 0, 0.088, h - 0.04, 0.132, iron, 16);
    } else if (style === 'wicker') {
      for (let i = 0; i < 9; i++)
        block((i - 4) * 0.091, 0.028, 0, 0.086, h - 0.032, 0.113, i % 2 ? col : tint(col, 1.16), 3);
      for (let j = 1; j <= 6; j++) block(0, (h * j) / 7, 0, 0.79, 0.022, 0.118, beam, 3);
    } else {
      const n = detail ? 5 : 3;
      for (let i = 0; i < n; i++)
        block(
          ((i - (n - 1) / 2) * 0.82) / n,
          0.017,
          0,
          0.82 / n - 0.008,
          h - 0.023,
          0.102,
          tint(col, 0.88 + 0.062 * ((i * 2) % 5)),
          3,
        );
    }
    if (detail && h > 1.8 && (style === 'oak' || style === 'iron')) {
      // Recessed inspection grille with small forged corner plates.
      // The opposite face is modelled too, including the pull ring.
      const v = h * 0.657;
      const under = style === 'iron' ? 0x1e2529 : 0x261d15;
      block(0, v - 0.141, 0, 0.406, 0.282, 0.137, under, 16);
      for (const sign of [-1, 1]) {
        block(sign * 0.208, v - 0.157, 0, 0.031, 0.316, 0.171, iron, 16);
        block(0, v + sign * 0.141 - 0.014, 0, 0.438, 0.028, 0.169, steel, 16);
        for (const y of [-0.141, 0.141])
          block(sign * 0.206, v + y - 0.019, 0, 0.038, 0.038, 0.195, brass, 16);
      }
      for (let j = -1; j <= 1; j++) block(j * 0.1, v - 0.132, 0, 0.021, 0.264, 0.147, steel, 16);
      for (const sign of [-1, 1]) {
        const plate = (u, y, r, s, c) => {
          const w = 0.08 * sign;
          g.quad(p(u - r, y, w), p(u, y + s, w), p(u + r, y, w), p(u, y - s, w), c, 1, 16);
        };
        for (const y of [0.137, 0.842]) {
          plate(hinge * 0.294, h * y, 0.091, 0.143, iron);
          plate(-hinge * 0.295, h * y, 0.064, 0.108, steel);
        }
        // Braced lower panel. Keep its silhouette inside the leaf when
        // the mechanism moves and the player looks through the frame.
        const start = hinge * 0.332;
        g.quad(
          p(start, h * 0.146, sign * 0.066),
          p(start, h * 0.188, sign * 0.066),
          p(-start, h * 0.394, sign * 0.066),
          p(-start, h * 0.352, sign * 0.066),
          style === 'iron' ? iron : beam,
          1,
          m,
        );
        plate(0, h * 0.27, 0.062, 0.091, iron);
      }
      block(0, h * 0.27 - 0.022, 0, 0.042, 0.044, 0.185, brass, 16);
    }
    for (const v of [0.119, 0.824]) {
      block(0, h * v, 0, 0.84, 0.092, 0.146, iron, 16);
      if (detail)
        for (const u of [-0.326, -0.134, 0.134, 0.326])
          block(u, h * v + 0.022, 0, 0.033, 0.04, 0.166, brass, 16);
    }
    for (const u of [-0.373, 0.373]) block(u, 0.018, 0, 0.048, h - 0.023, 0.123, m === 16 ? iron : beam, m);
  }
  for (const v of [0.12, 0.82]) block(hinge * 0.395, h * v - 0.02, 0, 0.067, 0.152, 0.135, iron, 16);
  const u = -hinge * 0.263,
    v = h * 0.48;
  block(u, v - 0.094, 0, 0.105, 0.209, 0.143, iron, 16);
  block(u, v + 0.029, 0, 0.056, 0.066, 0.213, gold, 16);
  if (detail)
    for (const s of [-1, 1]) {
      const ring = (i, r) =>
        p(u + r * Math.sin((i * Math.PI) / 4), v - 0.017 + r * Math.cos((i * Math.PI) / 4), s * 0.105);
      for (let i = 0; i < 8; i++)
        g.quad(ring(i, 0.051), ring(i, 0.076), ring(i + 1, 0.076), ring(i + 1, 0.051), brass, 1, 16);
    }
}

// Follow authoritative updates directly while the worker is preparing
// the next static patch. There is no client-side prediction on a locked,
// rejected or out-of-range use. Retain the current angle across rebases.
export function doorStream(assets) {
  let model,
    fleet,
    states = new Map(),
    dirty = false,
    g;
  let extras = [],
    extraEnds = [],
    extraSpan;
  function setScene(next, doors = [], reliefs = []) {
    const matched = new Map();
    for (const d of doors) {
      const prev = model?.map === next.map && states.get(d.serial);
      const keep = prev && prev.d.base === d.base;
      const start = d.doorLift ? 0 : Number(!!d.doorOpen);
      const delta = d.doorLift && keep ? prev.d.y - d.y + (model.height - next.height) / 7 : 0;
      matched.set(d.serial, {
        d,
        value: keep ? prev.value + delta : start,
        start: keep ? prev.start + delta : start,
        target: keep ? prev.target + delta : start,
        since: keep ? prev.since : 0,
        visible: false,
      });
    }
    const nextFleet = createFleet(next, assets);
    dirty = !!fleet || !!nextFleet || states.size > 0 || matched.size > 0 || extras.length > 0 || reliefs.length > 0;
    fleet = nextFleet;
    extras = reliefs;
    extraSpan = undefined;
    extraEnds = [];
    states = matched;
    model = next;
  }
  function frame(world, now, still = false, opened = 0, preview) {
    if (!model || world.mapId !== model.map) return;
    for (const [serial, state] of states) {
      const { d } = state;
      const item = world.items?.get(serial);
      const show =
        !!item &&
        !item.parent &&
        !item.hidden &&
        !(item.flags & 0x80) &&
        (item.map ?? model.map) === model.map &&
        (item.itemId === d.base || (!d.lid && !d.doorLift && item.itemId === d.base + 1)) &&
        Math.abs(item.x - model.ox - d.x) <= 1.51 &&
        Math.abs(item.y - model.oz - d.z) <= 1.51;
      if (show !== state.visible) {
        state.visible = show;
        state.span = null;
        dirty = true;
      }
      if (!show) continue;
      const contents = d.lid && serial === opened ? preview : undefined;
      if (contents !== state.contents) {
        state.contents = contents;
        state.span = null;
        dirty = true;
      }
      const target = d.lid
        ? Number(serial === opened)
        : d.doorLift
          ? ((item.z ?? 0) - model.height) / 7 - d.y
          : Number(item.itemId !== d.base);
      if (target !== state.target) {
        state.start = state.value;
        state.target = target;
        state.since = now;
        dirty = true;
      }
      if (state.value !== target) {
        const f = still ? 1 : Math.max(0, Math.min(1, (now - state.since) / (d.doorLift ? 535 : 316)));
        state.value = f === 1 ? target : state.start + (target - state.start) * f * f * (3 - 2 * f);
        dirty = true;
      }
    }
    const boatsChanged = fleet?.update(world, now) ?? false;
    if (!dirty && !boatsChanged) return;
    const onlyBoats = !dirty;
    dirty = false;
    g ??= createGeometry(59000);
    g.reset();
    // Cached browser textures cannot enter the terrain worker. Keep the
    // immutable prefix in the fixture buffer even while the doors move.
    if (extras.length)
      extraSpan = g.section(extraSpan, () => {
        for (const row of extras) {
          drawRelief(g, row);
          extraEnds.push({ end: g.count, object: row.o });
        }
      });
    const ends = extraEnds.slice();
    for (const [serial, state] of states) {
      if (!state.visible) continue;
      const item = world.items.get(serial);
      const old = state.span;
      const span = g.section(state.pose === state.value && old, () => {
        if (state.d.lid) drawChestLid(g, state.d, state.value, state.contents);
        else if (state.d.mechanism) drawSwitch(g, state.d, state.value);
        else leaf(g, state.d, state.value);
      });
      state.span = span;
      state.pose = state.value;
      ends.push({
        end: g.count,
        object: {
          serial,
          id: item.itemId,
          x: item.x - model.ox,
          z: item.y - model.oz,
          y: ((item.z ?? 0) - model.height) / 7,
          name: state.d.name,
        },
      });
    }
    const dirtyStart = onlyBoats ? g.count * TRIANGLE_SIZE : 0;
    fleet?.draw(g, ends);
    return { ...g.finish(), ends, boatsChanged, dirtyStart };
  }
  return { setScene, frame };
}
