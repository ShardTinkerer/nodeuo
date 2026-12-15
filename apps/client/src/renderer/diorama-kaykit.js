// CC0 KayKit Dungeon Remastered, Kay Lousberg. See props/README.md.
// Only used by the 3D view. No OBJ parser, textures or network in the game loop.
import packed from './props/kaykit.json' with { type: 'json' };
import { tint } from './diorama-craft.js';

const cache = new Map();
function read(name) {
  const b = Uint8Array.from(atob(packed[name]), (c) => c.charCodeAt(0));
  const src = new DataView(b.buffer),
    count = src.getUint16(0, true),
    n = src.getUint16(2, true);
  const xyz = new Float32Array(count * 3),
    colours = new Uint32Array(n);
  let p = 4;
  for (let i = 0; i < xyz.length; ++i, p += 2) xyz[i] = src.getInt16(p, true) / 4096;
  for (let i = 0; i < n; ++i, p += 4) colours[i] = src.getUint32(p, true);
  const faces = count <= 256 ? b.subarray(p) : new Uint16Array((b.length - p) / 2);
  if (count > 256) for (let i = 0; i < faces.length; i++, p += 2) faces[i] = src.getUint16(p, true);
  const model = { xyz, colours, faces };
  cache.set(name, model);
  return model;
}

// Transform each indexed position once and tint per palette entry. The final
// triangles use the ordinary worker, lighting, depth, contact and picking passes.
export function kit(g, name, point, wood, metal, glass) {
  const { xyz, colours, faces } = cache.get(name) ?? read(name);
  const pts = [];
  for (let j = 0; j < xyz.length; j += 3) pts.push(point(xyz[j], xyz[j + 1], xyz[j + 2]));
  const swatches = colours.map((v) => {
    const m = v >>> 24,
      c = v & 0xffffff;
    const hue = m === 3 ? wood : m === 16 ? metal : m === 31 ? glass : null;
    const lum = ((c >>> 16) + ((c >>> 8) & 255) + (c & 255)) / 3;
    if (hue != null) return tint(hue, Math.min(1.33, 0.47 + lum * 0.0047));
    return m === 3 ? tint(c, 0.87) : m === 16 ? tint(c, 0.88) : c;
  });
  for (let i = 0; i < faces.length; i += 4) {
    const j = faces[i + 3];
    g.face(pts[faces[i]], pts[faces[i + 1]], pts[faces[i + 2]], swatches[j], 1, colours[j] >>> 24);
  }
}
