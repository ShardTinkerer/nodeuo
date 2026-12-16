// Transform only the dead actor's submission, leaving world coordinates,
// collision, and the corpse item's lifetime under shard control. Living
// actors never pay for this path. UVs follow the falling surface.
import { packNormal } from './diorama-normal.js';
const spectral = new Set(['wraith', 'wisp', 'slime', 'elemental', 'blades']);
const upright = new Set([
  'humanoid',
  'lich',
  'skeleton',
  'zombie',
  'mummy',
  'orc',
  'golem',
  'goblin',
  'ratman',
  'troll',
  'ogre',
  'ettin',
  'minotaur',
  'ape',
  'lizardman',
]);
const airborne = new Set(['bird', 'bat', 'harpy', 'pterosaur', 'dragon']);
export function topple(g, m) {
  const sleeping = m.activity === 'sleeping' && m.fall == null;
  const t = sleeping ? 1 : Math.max(0, Math.min(1, m.fall));
  const spirit = spectral.has(m.species),
    winged = airborne.has(m.species);
  const human = m.humanoid || upright.has(m.species);
  const u = Math.min(1, t / 0.85);
  const tip = u * u * (3 - 2 * u);
  const bounce = Math.max(0, 1 - Math.abs(t - 0.91) * 16.667);
  const angle = spirit ? 0 : (human ? 1.531 : winged ? 0.964 : 1.324) * tip - 0.063 * bounce;
  const c = Math.cos(angle),
    s = Math.sin(angle);
  const yaw = Math.PI - ((m.dir ?? 0) * Math.PI) / 4 + (human ? Math.PI : Math.PI * 0.5);
  const dx = Math.sin(yaw),
    dz = Math.cos(yaw);
  const offset = sleeping ? -0.883 : human ? -0.372 * tip : -0.74 * tip;
  const lift = sleeping ? 0.55 : (human ? 0.191 : 0.254) * tip;
  const height = spirit ? 1 - 0.966 * tip : winged ? 1 - 0.609 * tip : human ? 1 : 1 - 0.487 * tip;
  const width = spirit ? 1 - 0.72 * tip : winged ? 1 - 0.392 * tip : 1;
  function normal(packed) {
    if (packed == null) return;
    let a = (packed & 255) / 127.5 - 1,
      b = (packed >> 8) / 127.5 - 1;
    const d = 1 - Math.abs(a) - Math.abs(b);
    if (d < 0) {
      const x = a;
      a = (1 - Math.abs(b)) * (a < 0 ? -1 : 1);
      b = (1 - Math.abs(x)) * (b < 0 ? -1 : 1);
    }
    const l = a * dx + d * dz,
      f = l * (c - 1) + s * b;
    return packNormal((a + dx * f) / width, (b * c - l * s) / height, (d + dz * f) / width);
  }
  function transform(p) {
    const x = p[0] - m.x,
      y = p[1] - m.y,
      z = p[2] - m.z;
    const l = x * dx + z * dz;
    const f = l * (c - 1) + s * y + offset;
    return [
      m.x + width * (x + f * dx),
      m.y + Math.max(0.009, height * (y * c - l * s) + lift),
      m.z + width * (z + f * dz),
      p[3],
      p[4],
      normal(p[5]),
    ];
  }
  return {
    get remaining() {
      return g.remaining;
    },
    face(a, b, c, color, shade, mat) {
      g.face(transform(a), transform(b), transform(c), color, shade, mat);
    },
    quad(a, b, c, d, color, shade, mat) {
      g.quad(transform(a), transform(b), transform(c), transform(d), color, shade, mat);
    },
  };
}
