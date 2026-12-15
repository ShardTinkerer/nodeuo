import { rig } from './diorama-craft.js';

const iron = 0x32353a,
  hemp = 0xb88c54,
  tar = 0x503320;
const key = (x, z, y) => x + ',' + z + ',' + Math.round(y * 7);

// These four rope graphics are isometric slices of a longer rope. Join
// them only when their elevation and axis match. This avoids connecting
// adjacent jetties or stretching a rope across the open sea.
export function drawMoorings(g, objects) {
  const fittings = new Map();
  for (const t of objects) fittings.set(key(t.x, t.z, t.y), t);
  const rope = (o) => o && o.name === 'rope';
  const axis = (o) => o.id & 1;
  for (const t of fittings.values()) {
    const { x, y, z } = t;
    if (t.name === 'pier') {
      const { taper } = rig(g, x, y, z);
      taper(0, -1.12, 0, 0.183, 0.183, 0.154, 0.154, 2.127, tar, 3, 8);
      taper(0, 1.003, 0, 0.131, 0.131, 0.131, 0.131, 0.012, 0x92704c, 3, 8);
      for (const h of [0.22, 0.88]) taper(0, h, 0, 0.181, 0.181, 0.179, 0.179, 0.069, iron, 16, 8);
      for (let j = 0; j < 3; j++)
        taper(0, 0.625 + j * 0.056, 0, 0.196, 0.196, 0.193, 0.193, 0.049, hemp, 15, 9);
      continue;
    }
    const a = axis(t);
    const at = (i) => fittings.get(key(x + (a ? 0 : i), z + (a ? i : 0), y));
    const matches = (o) => rope(o) && axis(o) === a;
    if (matches(at(-1))) continue;
    let length = 1;
    while (matches(at(length))) length++;
    const start = at(-1)?.name === 'pier' ? -1 : -0.5;
    const end = at(length)?.name === 'pier' ? length : length - 0.5;
    const n = Math.max(length + 1, 4);
    const { link } = rig(g, x, y, z);
    const sag = Math.min(0.29, (end - start) * 0.043);
    const p = (f) => {
      const u = start + (end - start) * f;
      return [a ? 0 : u, 0.7 - 4 * f * (1 - f) * sag, a ? u : 0];
    };
    for (let i = 0; i < n; i++) link(p(i / n), p((i + 1) / n), 0.034, 0.034, hemp, 15, 6);
  }
}

// A laid-down anchor with a timber stock, iron shank and a curved fluke.
export function anchor(g, { x, y, z, id }) {
  const { block, link } = rig(g, x, y, z, id % 2 ? -0.49 : 1.04);
  const c = 0x414442;
  block(0, 0.033, 0, 0.092, 0.11, 0.92, c, 16);
  block(0, 0.021, -0.327, 0.754, 0.125, 0.11, tar, 3);
  for (const s of [-1, 1]) {
    block(s * 0.314, 0.01, -0.327, 0.053, 0.141, 0.129, iron, 16);
    link([0, 0.086, 0.457], [s * 0.263, 0.086, 0.365], 0.093, 0.061, c, 16);
    link([s * 0.263, 0.086, 0.365], [s * 0.402, 0.085, 0.149], 0.069, 0.026, c, 16);
    link([s * 0.34, 0.083, 0.237], [s * 0.396, 0.088, 0.083], 0.11, 0.001, c, 16);
  }
  const eye = (i) => [
    0.102 * Math.sin((i * Math.PI) / 4),
    0.088,
    -0.54 + 0.102 * Math.cos((i * Math.PI) / 4),
  ];
  for (let i = 0; i < 8; i++) link(eye(i), eye(i + 1), 0.027, 0.027, iron, 16, 4);
}
