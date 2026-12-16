// Estimate diffuse occlusion in bind space. Each triangle contributes a
// disk with its area and orientation. Only nearby geometry can occlude, so
// a distant wing never paints a permanent shadow across an animal's face.
export function ambientAccess(sites, vertices, faces, bounds) {
  const size = Math.max(...bounds.hi.map((v, i) => v - bounds.lo[i]));
  const radius = size * 0.123,
    radius2 = radius * radius;
  const cell = (p) => Math.floor(p / radius);
  const bins = new Map(),
    samples = [];
  const point = (i) => sites[vertices[faces[i]].site].pos;
  for (let i = 0; i < faces.length; i += 4) {
    const a = point(i),
      b = point(i + 1),
      c = point(i + 2);
    const u = b.map((v, j) => v - a[j]),
      v = c.map((t, j) => t - a[j]);
    const nx = u[1] * v[2] - u[2] * v[1],
      ny = u[2] * v[0] - u[0] * v[2],
      nz = u[0] * v[1] - u[1] * v[0];
    const area2 = Math.hypot(nx, ny, nz);
    if (area2 < 1e-10) continue;
    const [x, y, z] = a.map((v, j) => (v + b[j] + c[j]) / 3);
    const key = cell(x) + 32 * cell(y) + 1024 * cell(z);
    if (!bins.has(key)) bins.set(key, []);
    bins
      .get(key)
      .push({ x, y, z, nx: nx / area2, ny: ny / area2, nz: nz / area2, area: area2 / (2 * Math.PI) });
  }
  for (const {
    pos: [x, y, z],
  } of sites) {
    const key = cell(x) + 32 * cell(y) + 1024 * cell(z),
      near = [];
    for (let i = -1; i <= 1; i++)
      for (let j = -1; j <= 1; j++)
        for (let k = -1; k <= 1; k++) {
          const group = bins.get(key + i + 32 * j + 1024 * k);
          if (!group) continue;
          for (const f of group) {
            const dx = f.x - x,
              dy = f.y - y,
              dz = f.z - z;
            const d2 = dx * dx + dy * dy + dz * dz;
            if (d2 >= radius2 || d2 < 1e-12) continue;
            const attenuation = ((1 - d2 / radius2) * f.area) / (d2 + f.area);
            const facing = Math.abs(dx * f.nx + dy * f.ny + dz * f.nz);
            const w = (facing / d2) * attenuation;
            if (w * radius > 0.002) near.push(dx * w, dy * w, dz * w);
          }
        }
    samples.push(near);
  }
  return vertices.map(({ site, normal: [x, y, z] }) => {
    const near = samples[site];
    let shadow = 0;
    for (let i = 0; i < near.length; i += 3)
      shadow += Math.max(0, near[i] * x + near[i + 1] * y + near[i + 2] * z);
    return Math.round(255 - (94 * shadow) / (0.94 + shadow));
  });
}
