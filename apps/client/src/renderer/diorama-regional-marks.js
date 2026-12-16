import { groundTrace } from '../world/ground-traces.js';
import { terrainElevation } from './diorama-footing.js';
import { createGeometry } from './diorama-geometry.js';
import { tint } from './diorama-craft.js';

const cache = new WeakMap();
function point(model, x, z, base) {
  const i = Math.floor(x + 0.5),
    j = Math.floor(z + 0.5);
  const { ground, half } = model;
  if (Math.abs(i) > half || Math.abs(j) > half) return;
  const width = half * 2 + 2,
    k = (i + half) * width + j + half;
  const p = ground[k],
    q = ground[k + width],
    r = ground[k + width + 1],
    s = ground[k + 1];
  if (!p?.known || !q?.known || !r?.known || !s?.known || p.flags & 128) return;
  const y = terrainElevation(p.y, q.y, r.y, s.y, x + 0.5 - i, z + 0.5 - j);
  if (Math.abs(base - y) > 0.84) return;
  return [x, y + 0.018, z];
}

export function regionalMarks(model, region) {
  if (!region?.scars?.length || !model?.ground?.length) return null;
  const marks = region.scars
    .filter(
      (m) =>
        m.map === model.map &&
        Math.abs(m.x - model.ox) <= model.half + 5 &&
        Math.abs(m.y - model.oz) <= model.half + 5,
    )
    .slice(0, 20);
  if (!marks.length) return null;
  const key = marks.map((m) => m.id + ':' + Math.ceil(m.intensity * 10)).join('|');
  const old = cache.get(model);
  if (old?.key === key) return old.result;
  const g = createGeometry(4000);
  for (const mark of marks) {
    groundTrace(mark, (dx, dz, w, h, a, color) => {
      const x = mark.x - model.ox + dx,
        z = mark.y - model.oz + dz,
        base = (mark.z - model.height) / 7;
      const c = Math.cos(a),
        s = Math.sin(a);
      const vertex = (u, v) => point(model, x + c * u - s * v, z + s * u + c * v, base);
      const l = vertex(-w, -h * 0.66),
        b = vertex(-w * 0.8, h * 0.95),
        r = vertex(w, h * 0.55),
        t = vertex(w * 0.85, -h);
      if (!l || !b || !r || !t) return;
      if (mark.kind === 'rubble') {
        const top = vertex(0, 0);
        if (!top) return;
        top[1] += h * 0.7;
        g.face(l, b, top, color);
        g.face(b, r, top, tint(color, 1.14));
        g.face(r, t, top, color);
        g.face(t, l, top, tint(color, 0.73));
      } else g.quad(l, b, r, t, color);
    });
  }
  const result = g.count ? g.finish() : null;
  cache.set(model, { key, result });
  return result;
}
