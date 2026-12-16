// Preserve the hard edges of metal and clothing. Only split edges with
// agreeing smooth normals. An edge has one split decision across both faces.
function normal(oct) {
  let x = (oct & 255) / 127.5 - 1,
    y = (oct >>> 8) / 127.5 - 1;
  const z = 1 - Math.abs(x) - Math.abs(y);
  if (z < 0) [x, y] = [(1 - Math.abs(y)) * Math.sign(x), (1 - Math.abs(x)) * Math.sign(y)];
  return [x, y, z];
}
const byte = (x) => Math.min(255, Math.max(0, Math.round(x)));
const unit = (v) => {
  const scale = Math.hypot(...v) || 1;
  return v.map((t) => t / scale);
};
const edgeKey = (i, j) => Math.min(i, j) * 65536 + Math.max(i, j);
export function surface(raw) {
  const sites = [],
    vertices = [],
    faces = [],
    byPosition = new Map(),
    byNormal = new Map(),
    edges = new Map();
  let scale = 0.1;
  const indices = [];
  for (let i = 0; i < raw.length; i += 9) {
    const pos = [raw[i], raw[i + 1], raw[i + 2]];
    const key = pos.map((x) => Math.round(x * 1e5)).join();
    if (!byPosition.has(key)) {
      scale = Math.max(scale, ...pos.map(Math.abs));
      byPosition.set(key, sites.length);
      sites.push({ pos, at: i });
    }
    const site = byPosition.get(key),
      blue = raw[i + 5],
      skin = raw[i + 8] === 26 || raw[i + 8] === 27;
    const oct = skin ? (blue < 0 ? (-blue - 1) & 65535 : -1) : raw[i + 7] < 0 ? -raw[i + 7] - 1 : -1;
    const corner = key + '/' + oct;
    if (!byNormal.has(corner)) {
      byNormal.set(corner, vertices.length);
      vertices.push({ site, normal: oct >= 0 ? unit(normal(oct)) : [0, 0, 0] });
    }
    indices.push(byNormal.get(corner));
    if (indices.length < 3) continue;
    const m = skin ? 255 : 255 * raw[i + 6];
    const color =
      (byte(raw[i + 3] * m) << 16) |
      (byte(raw[i + 4] * m) << 8) |
      byte(blue < 0 ? (-blue - 1) >>> 16 : blue * m);
    faces.push({ indices: indices.splice(0), color, material: raw[i + 8] });
  }
  scale = Math.ceil(scale * 1000) / 1000;
  if (scale > 8) throw Error('Scale exceeds the studio range.');
  for (const { indices: t } of faces)
    for (let k = 0; k < 3; k++) {
      const a = vertices[t[k]],
        b = vertices[t[(k + 1) % 3]],
        key = edgeKey(a.site, b.site);
      if (edges.has(key)) {
        const edge = edges.get(key);
        edge.cost++;
        if ((edge.a !== a && edge.a !== b) || (edge.b !== a && edge.b !== b)) edge.score = 0;
        continue;
      }
      const p = sites[a.site].pos,
        q = sites[b.site].pos,
        d = q.map((v, i) => v - p[i]);
      const na = a.normal,
        nb = b.normal;
      let dot = 0,
        turn = 0;
      for (let i = 0; i < 3; i++) {
        dot += na[i] * nb[i];
        turn += d[i] * (nb[i] - na[i]);
      }
      const score = dot > 0.08 && dot < 0.983 && turn > 0 ? turn : 0;
      edges.set(key, { a, b, cost: 1, score });
    }
  const split = new Map();
  let budget = Math.min(5200 - faces.length, Math.floor(faces.length * 0.68));
  for (const [key, e] of [...edges].sort((a, b) => b[1].score - a[1].score)) {
    if (!e.score || budget < e.cost) break;
    const { a, b } = e;
    const n = unit(a.normal.map((v, i) => v + b.normal[i]));
    const p = sites[a.site].pos,
      q = sites[b.site].pos;
    // The midpoint of a tangent-constrained cubic Hermite edge.
    const delta = Math.min(e.score / 8, Math.hypot(...q.map((v, i) => v - p[i])) * 0.115);
    const pos = p.map((v, i) => (v + q[i]) * 0.5 + delta * n[i]);
    if (pos.some((v) => Math.abs(v) > scale)) continue;
    split.set(key, vertices.length);
    vertices.push({ site: sites.length, normal: n });
    sites.push({ pos, between: [a.site, b.site] });
    budget -= e.cost;
  }
  const tris = [],
    surfaces = [];
  for (const { indices: t, color, material } of faces) {
    const mid = t.map((j, i) => split.get(edgeKey(vertices[j].site, vertices[t[(i + 1) % 3]].site)));
    const n = mid.filter((v) => v != null).length;
    for (let j = 0; j <= n; j++) surfaces.push(material);
    if (!n) {
      tris.push(...t, color);
      continue;
    }
    const i = n === 1 ? mid.findIndex((v) => v != null) : n === 2 ? (mid.indexOf(undefined) + 1) % 3 : 0;
    const a = t[i],
      b = t[(i + 1) % 3],
      c = t[(i + 2) % 3];
    const x = mid[i],
      y = mid[(i + 1) % 3],
      z = mid[(i + 2) % 3];
    if (n === 1) tris.push(a, x, c, color, x, b, c, color);
    if (n === 2) tris.push(x, b, y, color, a, x, y, color, a, y, c, color);
    if (n === 3) tris.push(a, x, z, color, x, b, y, color, z, y, c, color, x, y, z, color);
  }
  return { sites, vertices, scale, faces: tris, surfaces };
}
