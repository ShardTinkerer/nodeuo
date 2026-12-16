// This is an exhibit built from server-approved art ids. It has no
// connection to the sector cache, picking, serials, or remote terrain.
import { createGeometry, STRIDE } from './diorama-geometry.js';
import { staticEntry } from '../shared/tiledata.js';
import { drawProp } from './diorama-props.js';
import { drawEquipment } from './diorama-equipment.js';
import { swatch } from './diorama-figures.js';

export function miniature(cue, origin, assets) {
  const g = createGeometry(5600);
  const portal = cue.kind === 'portal';
  const radius = Math.max(1, ...cue.projection.map(([x, z]) => Math.max(Math.abs(x), Math.abs(z))));
  const scale = (portal ? 1.27 : 1.04) / (2 * radius + 1);
  const brass = cue.kind === 'memory' ? 0xeab973 : 0x86d7d2;
  const border = radius + 0.55;
  g.box(0, -0.17, 0, border * 2, 0.14, border * 2, 0x293440, 1, 16);
  for (const side of [-1, 1]) {
    g.box(0, -0.1, side * border, border * 2, 0.118, 0.074, brass, 1, 16);
    g.box(side * border, -0.1, 0, 0.074, 0.118, border * 2, brass, 1, 16);
  }
  for (const [x, z, id, hue, kind] of cue.projection) {
    const t = staticEntry(assets.tiledata, id);
    const name = t?.name?.trim().toLowerCase() ?? '';
    const color = swatch(assets, hue);
    if (kind === 0) {
      g.box(
        x,
        -0.04,
        z,
        0.972,
        0.064,
        0.972,
        color ?? (/wood|plank/.test(name) ? 0xa9835a : (x + z) % 2 ? 0x676978 : 0x737a86),
        1,
        /wood|plank/.test(name) ? 15 : 4,
      );
    } else if (kind === 1) {
      const back = z === -radius;
      g.box(x, 0.01, z, back ? 1 : 0.15, 1.26, back ? 0.15 : 1, color ?? 0x778387, 1, 4);
    } else {
      const o = {
        x,
        y: 0.04,
        z,
        id,
        hue,
        color,
        name,
        flags: t?.flags ?? 0,
        height: t?.height ?? 0,
        layer: t?.layer ?? 0,
        amount: 1,
      };
      if (!drawProp(g, o, []) && !drawEquipment(g, o, true)) {
        const h = Math.min(1.38, Math.max(0.32, o.height / 7));
        const c = color ?? brass;
        if (/flower|tree|plant|fern/.test(name)) {
          g.cone(x, 0.04, z, 0.13, 0.06, h * 0.69, 0x705038, 6);
          g.cone(x, 0.27 * h, z, 0.48, 0.06, h * 0.95, color ?? 0x668753, 8);
        } else {
          g.cone(x, 0.04, z, 0.3, 0.2, h * 0.75, c, 8, 1, 15);
          g.cone(x, h * 0.75, z, 0.25, 0.1, 0.23 * h, c, 8, 1.2, 16);
        }
      }
    }
  }
  const mesh = g.finish(),
    a = mesh.data;
  // Raise and tilt the little stage so a player at eye level can see in.
  for (let i = 0; i < a.length; i += STRIDE) {
    const x = a[i] * scale,
      y = a[i + 1] * scale,
      z = a[i + 2] * scale;
    a[i] = cue.x - origin.ox + (x - z) * 0.7071;
    a[i + 1] = (cue.z - origin.height) / 7 + (portal ? 1.46 : 1.79) + y * 0.94 - (x + z) * 0.24;
    a[i + 2] = cue.y - origin.oz + (x + z) * 0.665 + y * 0.34;
  }
  return mesh;
}
export function windowStream(stage, assets) {
  let last, prior, mesh;
  return (origin, now) => {
    if (!stage?.enabled || !stage.cues.size) {
      last = prior = mesh = undefined;
      return;
    }
    let current;
    for (const cue of stage.cues.values()) {
      if (
        !cue.projection ||
        now >= cue.until ||
        cue.map !== origin.map ||
        Math.max(Math.abs(cue.x - origin.ox), Math.abs(cue.y - origin.oz)) > origin.half
      )
        continue;
      if (!current || current.start < cue.start) current = cue;
    }
    if (current !== last || prior !== origin) {
      last = current;
      prior = origin;
      mesh = current && miniature(current, origin, assets);
    }
    return mesh;
  };
}
