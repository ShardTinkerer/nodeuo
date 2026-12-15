import { staticEntry, landEntry, isVisibleMultiTile, isNoDrawStatic } from '../shared/tiledata.js';

// Immutable local sample. Never ask the server to extend the viewport or
// obtain hidden entities. Resolution is limited to already decoded blocks.
export function sampleNeighbourhood(scene, world, assets, radius = 16) {
  const p = world.player;
  if (!p) throw Error('Enter the world first.');
  const ox = p.x | 0,
    oz = p.y | 0,
    map = world.mapId;
  const height = assets.landAt(ox, oz, map)?.z ?? p.z;
  const ground = [],
    objects = [],
    people = [],
    houses = [];
  const half = Math.max(6, Math.min(20, radius | 0));
  const near = (x, z) => Math.abs(x - ox) <= half && Math.abs(z - oz) <= half;
  const y = (h) => ((h ?? height) - height) / 7;
  for (let x = -half; x <= half + 1; x++)
    for (let z = -half; z <= half + 1; z++) {
      const t = assets.landAt(ox + x, oz + z, map);
      ground.push({
        x,
        z,
        y: y(t?.z),
        id: t?.id,
        name: t ? (landEntry(assets.tiledata, t.id)?.name ?? '') : '',
        known: !!t,
      });
    }
  const seen = new Set();
  function add(id, x, z, h, hue) {
    if (!near(x, z) || objects.length >= 4096 || isNoDrawStatic(assets.tiledata, id)) return;
    const row = staticEntry(assets.tiledata, id);
    const key = [x, z, h, id].join('/');
    if (!row || seen.has(key)) return;
    seen.add(key);
    objects.push({
      id,
      x: x - ox,
      z: z - oz,
      y: y(h),
      hue,
      name: row.name?.toLowerCase() ?? '',
      height: row.height ?? 0,
    });
  }
  for (let cx = (ox - half) >> 3; cx <= (ox + half) >> 3; cx++)
    for (let cz = (oz - half) >> 3; cz <= (oz + half) >> 3; cz++) {
      for (const a of assets.staticsAt(cx, cz) ?? []) add(a.id, cx * 8 + a.x, cz * 8 + a.y, a.z, a.hue);
    }
  for (const item of world.items.values()) {
    if (
      item.parent ||
      (item.map != null && item.map !== map) ||
      !Number.isFinite(item.x) ||
      !Number.isFinite(item.y)
    )
      continue;
    if (item.multiId == null) {
      const vis = scene._tiles?.items.get(item.serial);
      if (vis?.sprite && (!vis.sprite.visible || !vis.sprite.parent)) continue;
      add(item.itemId, item.x, item.y, item.z, item.hue);
    } else if (near(item.x, item.y) && houses.length < 32) {
      const tiles = (assets.multiTiles(item.multiId) ?? [])
        .slice(0, 4096)
        .filter((t, i) => isVisibleMultiTile(t, i) && !isNoDrawStatic(assets.tiledata, t.id));
      if (!tiles.length) continue;
      const floor = tiles.filter((t) => {
        const name = staticEntry(assets.tiledata, t.id)?.name;
        return /boards|paver|floor|plank|deck|wall/i.test(name);
      });
      const rows = floor.length ? floor : tiles;
      const xs = rows.map((t) => t.x),
        zs = rows.map((t) => t.y);
      const x0 = Math.min(...xs),
        x1 = Math.max(...xs),
        z0 = Math.min(...zs),
        z1 = Math.max(...zs);
      const w = x1 - x0 + 1,
        d = z1 - z0 + 1;
      if (w > 21 || d > 21 || w < 2 || d < 2) continue;
      const slate = tiles.some((t) => /shingle|slate/i.test(staticEntry(assets.tiledata, t.id)?.name));
      houses.push({
        x: item.x - ox + (x0 + x1) / 2,
        z: item.y - oz + (z0 + z1) / 2,
        y: y(item.z),
        w,
        d,
        slate,
        boat: item.multiId < 24,
        id: item.multiId,
        h: Math.max(...tiles.map((t) => t.z)) / 7,
      });
    }
  }
  const addMob = (m) =>
    people.push({
      x: m.x - ox,
      y: y(m.z),
      z: m.y - oz,
      self: m.serial === p.serial,
      body: m.body ?? m.bodyId,
      hue: m.hue,
    });
  addMob(p);
  for (const m of world.mobiles.values()) {
    if (m.serial === p.serial || people.length >= 80 || !near(m.x, m.y)) continue;
    const sprite = scene._mobiles?.sprites.get(m.serial)?.container;
    if (sprite?.visible && sprite.parent && (sprite.worldAlpha ?? sprite.alpha) > 0.1 && !m.hidden) addMob(m);
  }
  return { map, ox, oz, half, objects, people, ground, houses, night: world.lightLevel >= 12 };
}

const TAU = Math.PI * 2;
const seed = (x, z) => {
  let n = Math.imul(x + 7867, 1597334677) ^ Math.imul(z + 367, 3812015801);
  n = Math.imul(n ^ (n >>> 16), 2246822507);
  return ((n ^ (n >>> 13)) >>> 0) / 4294967296;
};
export function buildDiorama(model) {
  // Nine floats per vertex. A single immutable buffer and one draw call,
  // including materials, low poly silhouettes and baked lamp attenuation.
  const vertices = [],
    { ground, objects, people, houses, half } = model;
  const lights = objects
    .filter((o) => [0xb20, 0xb22, 0xb24, 0xf6c, 0x1fd4, 0x993].includes(o.id))
    .sort((a, b) => a.x * a.x + a.z * a.z - (b.x * b.x + b.z * b.z))
    .slice(0, 32);
  const shadeMap = new Map();
  function darken(x, z, w, d, amount) {
    for (let i = Math.floor(x - w); i <= x + w; i++)
      for (let j = Math.floor(z - d); j <= z + d; j++) {
        const strength = amount * Math.max(0, 1 - ((i - x) / w) ** 2 - ((j - z) / d) ** 2);
        const k = i * 128 + j;
        shadeMap.set(k, Math.max(shadeMap.get(k) ?? 0, strength));
      }
  }
  for (const o of objects) {
    if (/tree|palm|cypress/.test(o.name)) darken(o.x + 1, o.z + 0.4, 2.4, 1.8, 0.47);
    else if (/lamp|statue|hedge/.test(o.name)) darken(o.x + 0.3, o.z + 0.2, 1.2, 1, 0.36);
  }
  for (const h of houses) darken(h.x + 1.6, h.z + 1, h.w * 0.85, h.d * 0.78, 0.58);
  const illumination = new Map();
  const vertex = (p, c, s, m) => {
    const [x, y, z] = p;
    const key = (Math.round(x * 2) + 128) * 512 + Math.round(z * 2) + 128;
    let brightness = illumination.get(key);
    if (brightness == null) {
      brightness = 0;
      for (const l of lights) {
        const dist = (x - l.x) ** 2 + (z - l.z) ** 2;
        if (dist < 30) brightness = Math.max(brightness, (1 - Math.sqrt(dist / 30)) ** 2);
      }
      illumination.set(key, brightness);
    }
    vertices.push(
      x,
      y,
      z,
      ((c >> 16) & 255) / 255,
      ((c >> 8) & 255) / 255,
      (c & 255) / 255,
      s,
      brightness,
      m,
    );
  };
  function face(a, b, c, color, s = 1, m = 0) {
    if (vertices.length >= 2700000) return;
    const u = b[0] - a[0],
      v = b[1] - a[1],
      w = b[2] - a[2],
      i = c[0] - a[0],
      j = c[1] - a[1],
      k = c[2] - a[2];
    const nx = v * k - w * j,
      ny = w * i - u * k,
      nz = u * j - v * i;
    const value =
      s * (0.76 + (0.33 * (Math.abs(ny) - 0.65 * nx + 0.32 * nz)) / (Math.hypot(nx, ny, nz) || 1));
    vertex(a, color, value, m);
    vertex(b, color, value, m);
    vertex(c, color, value, m);
  }
  function quad(a, b, c, d, col, s = 1, m = 0) {
    face(a, b, c, col, s, m);
    face(c, d, a, col, s, m);
  }
  function box(x, y, z, w, h, d, c, s = 1, m = 0) {
    const u = w / 2,
      v = d / 2;
    const a = [x - u, y, z - v],
      b = [x + u, y, z - v],
      q = [x + u, y, z + v],
      e = [x - u, y, z + v];
    const f = [x - u, y + h, z - v],
      g = [x + u, y + h, z - v],
      r = [x + u, y + h, z + v],
      t = [x - u, y + h, z + v];
    quad(a, f, g, b, c, s, m);
    quad(b, g, r, q, c, s, m);
    quad(q, r, t, e, c, s, m);
    quad(e, t, f, a, c, s, m);
    quad(f, t, r, g, c, s, m);
  }
  function cone(x, y, z, r, top, h, c, n = 7, s = 1, m = 0) {
    let a, b, first;
    for (let i = 0; i <= n; i++) {
      const phi = ((i + 0.5) * TAU) / n,
        dx = Math.sin(phi),
        dz = Math.cos(phi);
      const q = [x + dx * r, y, z + dz * r],
        t = [x + dx * top, y + h, z + dz * top];
      if (i) {
        face(a, q, t, c, s, m);
        if (top) face(t, b, a, c, s, m);
        if (i > 1 && top) face(first, b, t, c, s, m);
      } else first = t;
      a = q;
      b = t;
    }
  }
  const side = half * 2 + 2;
  const at = (x, z) => ground[(x + half) * side + (z + half)];
  const below = Math.min(...ground.map((g) => g.y)) - 1.55;
  let missing = 0;
  for (let x = -half; x <= half; x++)
    for (let z = -half; z <= half; z++) {
      const t = at(x, z),
        a = x - 0.5,
        b = z - 0.5;
      const p = [a, t.y, b],
        q = [a + 1, at(x + 1, z).y, b],
        r = [a + 1, at(x + 1, z + 1).y, b + 1],
        u = [a, at(x, z + 1).y, b + 1];
      const n = seed(model.ox + x, model.oz + z);
      if (!t.known) missing++;
      const wet = /water|river|sea/i.test(t.name);
      const color = !t.known
        ? 0x37484e
        : wet
          ? 0x23768d
          : /snow/i.test(t.name)
            ? 0xd8e6e9
            : /sand/i.test(t.name)
              ? 0xe4c087
              : /rock|stone|road/i.test(t.name)
                ? 0x8b8778
                : /dirt|soil/i.test(t.name)
                  ? 0x997047
                  : /swamp/i.test(t.name)
                    ? 0x345f4a
                    : 0x67934d;
      const shadow = 1 - (shadeMap.get(x * 128 + z) ?? 0);
      quad(p, q, r, u, color, (0.84 + 0.19 * n) * shadow, wet ? 2 : 0);
      for (const [a, b] of [
        x === -half && [u, p],
        x === half && [q, r],
        z === -half && [p, q],
        z === half && [r, u],
      ].filter(Boolean)) {
        const down = (v, h) => [v[0], h, v[2]];
        quad(a, b, down(b, below + 0.48), down(a, below + 0.48), wet ? 0x16465b : 0x695141, 0.88 + n * 0.16);
        quad(down(a, below + 0.48), down(b, below + 0.48), down(b, below), down(a, below), 0x403943);
      }
      if (t.known && color === 0x67934d && n > 0.66) {
        for (let j = 0; j < 3; j++) {
          const dx = x + 0.22 * Math.sin(13 * n + j),
            dz = z + 0.23 * Math.cos(j + 12 * n);
          face(
            [dx - 0.05, t.y, dz],
            [dx + 0.07, t.y, dz + 0.05],
            [dx + 0.08, t.y + 0.1 + 0.15 * n, dz],
            0xb8c563,
            0.95 * shadow,
          );
        }
      }
    }
  const trunk = 0x684532,
    brass = 0xb68843,
    iron = 0x36424e;
  function tree(x, y, z, pink, pine, n) {
    const h = 2.2 + 1.3 * n;
    cone(x, y, z, 0.22, 0.115, h, trunk);
    if (pine) {
      for (let i = 0; i < 3; i++)
        cone(
          x,
          y + 0.9 + i * 0.83,
          z,
          1.35 - i * 0.26,
          0.025,
          2.45 - i * 0.12,
          [0x24584a, 0x307960, 0x4c9068][i],
          8,
        );
    } else {
      const colors = pink ? [0xc65b83, 0xed8ba0, 0xffb7bd] : [0x306849, 0x428258, 0x74a650];
      for (let i = 0; i < 5; i++) {
        const r = (i === 4 ? 1.26 : 1.04) * (0.9 + 0.28 * n),
          dx = i === 4 ? 0 : 0.8 * Math.sin(i * 1.57 + n),
          dz = i === 4 ? 0 : 0.82 * Math.cos(i * 1.57 + n);
        const cy = y + h + (i === 4 ? 0.76 : (i % 3) * 0.2);
        cone(x + dx, cy - r * 0.84, z + dz, 0.26 * r, r, 0.8 * r, colors[0], 7);
        cone(x + dx, cy - 0.04 * r, z + dz, r, r * 0.75, 0.58 * r, colors[1], 7);
        cone(x + dx, cy + 0.54 * r, z + dz, r * 0.75, 0.25 * r, 0.41 * r, colors[2], 7);
      }
    }
  }
  function lantern(x, y, z, lit) {
    cone(x, y, z, 0.28, 0.16, 0.35, iron);
    cone(x, y + 0.35, z, 0.085, 0.055, 1.86, iron);
    cone(x, y + 2.18, z, 0.12, 0.33, 0.2, brass);
    cone(x, y + 2.38, z, 0.235, 0.29, 0.49, lit ? 0xffdb78 : iron, 6, 1, lit ? 1 : 0);
    cone(x, y + 2.87, z, 0.405, 0.045, 0.36, iron, 6);
    cone(x, y + 3.23, z, 0.065, 0, 0.2, brass);
  }
  const unique = new Set();
  for (const o of objects) {
    const { x, y, z, id, name } = o,
      n = seed(x + model.ox, z + model.oz);
    const dark = 1 - (shadeMap.get(x * 128 + z) ?? 0);
    if (/tree|cypress|cedar|palm/.test(name) || id === 0x2476) {
      if (unique.has(x * 128 + z) || /leaf|leaves|needles/.test(name)) continue;
      unique.add(x * 128 + z);
      tree(x, y, z, id === 0x2476 || /cherry/.test(name), /cedar|pine/.test(name), n);
    } else if (/lamp post|lantern/.test(name)) lantern(x, y, z, ![0xb21, 0xb23, 0xb25].includes(id));
    else if (
      /paver|stone floor|flagstone|cobblestone|floor|tile|snow$|plank|boards|swamp|sandstone/.test(name) ||
      (id >= 0x4fc && id <= 0x52c)
    ) {
      const col = /snow/.test(name)
        ? 0xe4f0f2
        : /swamp/.test(name)
          ? 0x246553
          : (id >= 0x500 && id <= 0x503) || /sand/.test(name)
            ? 0xc7a065
            : id >= 0x515 && id <= 0x518
              ? 0x68636a
              : /wood|plank|board/.test(name)
                ? 0x9a7354
                : 0xb6aea1;
      box(x, y - 0.05, z, 0.985, 0.18, 0.985, col, (0.83 + 0.18 * n) * dark);
    } else if (/water/.test(name)) box(x, y, z, 1, 0.08, 1, 0x27758a, 1, 2);
    else if (/hedge|bush|fern|reed|flower|cactus|mushroom/.test(name)) {
      const flower = /flower/.test(name) || id < 0xc60;
      cone(x, y, z, 0.49, 0.33, flower ? 0.26 : 0.64, 0x527d3e);
      if (flower)
        for (let i = 0; i < 4; i++)
          cone(
            x + 0.26 * Math.cos(i * 2),
            y + 0.24,
            z + 0.25 * Math.sin(i * 2),
            0.08,
            0.12,
            0.14,
            i % 2 ? 0xffca72 : 0xf69981,
            5,
          );
    } else if (/gate/.test(name) || id === 0xf6c) {
      cone(x, y, z, 1.12, 1, 0.26, iron, 10);
      cone(x, y + 0.26, z, 0.92, 0.82, 0.1, 0x57ded8, 10, 1, 1);
      for (const a of [-1, 1]) {
        cone(x + a * 0.78, y + 0.3, z, 0.21, 0.18, 2, 0x646a76, 5);
        cone(x + a * 0.78, y + 2.3, z, 0.23, 0, 0.56, 0x73dddb, 5, 1, 1);
      }
      cone(x, y + 0.48, z, 0, 0.46, 0.88, 0x5ca8da, 6, 1, 1);
      cone(x, y + 1.36, z, 0.46, 0, 0.96, 0x9ff2eb, 6, 1, 1);
    } else if (/statue|pillar|column|obelisk/.test(name)) {
      box(x, y, z, 0.85, 0.36, 0.85, 0xa7a090);
      cone(x, y + 0.36, z, 0.4, 0.32, 1.65, 0xacb5b1, 6);
      box(x, y + 2, z, 0.79, 0.27, 0.79, 0xd4c59f);
    } else if (/wall|window|roof|shingle|door/.test(name)) {
      const roof = /roof|shingle/.test(name),
        door = /door/.test(name);
      const h = roof ? 0.22 : Math.max(0.4, Math.min(o.height / 7, 4));
      box(x, y, z, 1, h, roof ? 1 : 0.3, door ? trunk : roof ? 0x9f4f3a : 0xb0a99a);
      if (name.includes('window')) box(x, y + h * 0.45, z, 0.45, 0.6, 0.35, 0xfac775, 1, 1);
    } else if (/banner|sign|flag/.test(name)) {
      box(x, y, z, 0.08, 2.7, 0.08, trunk);
      box(x + 0.3, y + 1.35, z, 0.58, 1.16, 0.09, 0xb34148);
      box(x + 0.3, y + 1.52, z, 0.58, 0.1, 0.11, brass);
    } else if (/crate|barrel|chest|bench|table|stool|chair|forge|anvil/.test(name)) {
      box(x, y, z, 0.82, 0.74, 0.72, 0x89543a);
      box(x, y + 0.64, z, 0.86, 0.08, 0.76, brass);
    }
  }
  for (const o of houses) {
    const { x, y, z, w, d } = o;
    if (o.boat) {
      box(x, y, z, w * 0.76, 0.78, d * 0.9, trunk);
      box(x, y + 0.76, z, w * 0.8, 0.15, d * 0.95, 0xab7247);
      cone(x, y + 0.9, z, 0.14, 0.08, 5, trunk);
      box(x + 0.8, y + 2, z, 1.66, 3, 0.12, 0xffe6b1);
      continue;
    }
    const h = Math.max(2.9, Math.min(5, o.h * 0.69)),
      e = y + h + 0.55,
      peak = e + Math.min(2.45, w * 0.35);
    const c = o.slate ? 0x476173 : o.id % 4 ? 0x884234 : 0xa65137;
    const halfW = w / 2,
      halfD = d / 2;
    if (Math.abs(x) + halfW > half + 0.5 || Math.abs(z) + halfD + 1 > half + 0.5) {
      // Extend the edge of the cutaway under a house that straddles the last tile.
      box(x, below, z + 0.53, w + 0.28, y - below - 0.025, d + 1.29, 0x6a5650);
      box(x, y - 0.11, z + 0.53, w + 0.31, 0.11, d + 1.31, 0x716c5a);
    }
    box(x, y, z, w + 0.14, 0.6, d + 0.14, 0x72695e);
    box(x, y + 0.55, z, w, h, d, o.id % 3 ? 0xe1c48f : 0xb8afa0);
    for (const sign of [-1, 1]) {
      const edge = z + sign * halfD;
      face([x - halfW, e, edge], [x + halfW, e, edge], [x, peak, edge], 0xe1c48f);
      box(x, e - 0.09, edge, w + 0.14, 0.16, 0.19, trunk);
      box(x, e, edge, 0.18, peak - e, 0.16, trunk);
      for (const a of [-1, 1]) {
        box(x + a * halfW, y + 0.52, edge, 0.21, h, 0.23, trunk);
        const wx = x + a * w * 0.29;
        box(wx, y + 1.25, edge, 1.03, 1.5, 0.19, trunk);
        box(wx, y + 1.38, edge, 0.76, 1.15, 0.22, 0xffcd74, 1, 1);
        box(wx, y + 1.38, edge, 0.08, 1.15, 0.27, trunk);
        box(wx, y + 1.92, edge, 0.77, 0.08, 0.28, trunk);
      }
      for (let j = 0; j < 3; j++) {
        const wz = z + (j - 1) * d * 0.3;
        box(x + sign * halfW, y + 1.16, wz, 0.19, 1.45, 0.96, trunk);
        box(x + sign * halfW, y + 1.3, wz, 0.21, 1.1, 0.71, 0xffcd74, 1, 1);
        box(x + sign * halfW, y + 1.84, wz, 0.26, 0.08, 0.74, trunk);
      }
      for (let i = 0; i < 8; i++) {
        const u = i / 8,
          v = (i + 1) / 8;
        const edge = (t, a, off) => [
          x + sign * t * (halfW + 0.38),
          peak + (e - peak - 0.35) * t + off,
          z + a * (halfD + 0.42),
        ];
        quad(edge(u, -1, 0), edge(u, 1, 0), edge(v, 1, 0.05), edge(v, -1, 0.05), c, 0.92 + 0.09 * (i % 2));
        quad(edge(v, -1, 0.05), edge(v, 1, 0.05), edge(v, 1, -0.07), edge(v, -1, -0.07), c, 0.8);
      }
    }
    box(x, peak - 0.03, z, 0.24, 0.14, d + 1, 0x6a372c);
    box(x + halfW * 0.55, e - 0.5, z - halfD * 0.5, 0.74, peak - e + 0.95, 0.8, 0x755145);
    box(x + halfW * 0.55, peak + 0.36, z - halfD * 0.5, 0.9, 0.22, 0.93, 0x4e3e3a);
    box(x, y + 0.56, z + halfD, 1.34, 2.38, 0.22, trunk);
    box(x, y + 0.57, z + halfD + 0.1, 1.03, 2.12, 0.18, 0x46615c);
    box(x + 0.27, y + 1.52, z + halfD + 0.21, 0.13, 0.13, 0.15, brass);
    for (let i = 0; i < 3; i++) box(x, y, z + halfD + 0.21 + 0.31 * i, 1.72, 0.6 - 0.18 * i, 0.32, 0xa39e92);
  }
  for (const m of people) {
    const { x, z, self } = m,
      y = m.y + 0.13;
    const color = self
      ? 0x009d9b
      : [0xba414a, 0x684b88, 0x354f77, 0x8e4d32, 0xc57826][Math.abs((m.body | 0) + x + z) % 5];
    if (self) cone(x, y, z, 0.51, 0.5, 0.055, 0xffcf59, 12, 1, 1);
    if (!self && m.body < 0x190) {
      box(x, y + 0.32, z, 0.62, 0.48, 0.94, color);
      box(x, y + 0.61, z + 0.41, 0.48, 0.46, 0.39, trunk);
      for (const i of [-0.21, 0.21])
        for (const j of [-0.33, 0.33]) box(x + i, y, z + j, 0.11, 0.44, 0.11, trunk);
    } else {
      cone(x, y + 0.06, z, 0.31, 0.22, 0.88, color, 8);
      cone(x, y + 0.5, z, 0.28, 0.27, 0.12, brass);
      cone(x, y + 0.93, z, 0.21, 0.23, 0.38, 0xc78b65, 7);
      cone(x, y + 1.22, z, 0.27, 0.19, 0.19, 0x503839, 7);
      if (self) {
        cone(x, y + 1.33, z, 0.4, 0.35, 0.08, color, 8);
        cone(x, y + 1.39, z, 0.3, 0.04, 0.65, color, 8);
      }
    }
  }
  return {
    data: new Float32Array(vertices),
    missing,
    count: vertices.length / 27,
    lights: lights.length,
    limited: vertices.length >= 2700000 || objects.length === 4096,
  };
}
