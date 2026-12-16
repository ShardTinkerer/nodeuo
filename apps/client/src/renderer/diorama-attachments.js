import { rig } from './diorama-craft.js';
import { drawDisplayFigure } from './diorama-displays.js';

const brass = 0xc39c52,
  dark = 0x5b412e,
  marble = 0x958877;
function plaque({ block, link, oval }, n, o, near) {
  const carved = n === 'wall carving',
    chart = n.startsWith('wall_sea_chart'),
    mirror = n === 'gargoyle wallmirror';
  const w = mirror ? 0.427 : chart || carved ? 0.975 : 0.68;
  const h = mirror ? 1.174 : chart ? 0.688 : carved ? 0.968 : 0.457;
  const wood = carved ? marble : dark,
    trim = carved ? 0xb5ab98 : brass;
  // A decoration may be in the same tile as the supporting wall.
  const z = 0.641;
  block(0, 0, z, w, h, 0.071, wood, carved ? 4 : 3);
  block(
    0,
    0.033,
    z + 0.036,
    w - 0.09,
    h - 0.066,
    0.024,
    mirror ? 0x9fb7be : chart ? 0xd4b782 : carved ? 0x776a5d : 0x423322,
    mirror ? 16 : chart ? 15 : carved ? 4 : 3,
  );
  for (const s of [-1, 1]) {
    block(s * (w / 2 - 0.028), 0, z + 0.04, 0.038, h, 0.048, trim, carved ? 4 : 16);
    block(0, s === 1 ? h - 0.047 : 0, z + 0.04, w, 0.047, 0.048, trim, carved ? 4 : 16);
  }
  if (!near) return;
  if (chart) {
    for (let i = 0; i < 6; i++)
      oval(
        0.302 * Math.sin(i + o.id),
        0.326 + 0.168 * Math.cos(i * 2),
        z + 0.046,
        0.088 + (i % 3) * 0.041,
        0.103,
        0.014,
        0x897348,
        15,
        5,
      );
    for (let i = 0; i < 4; i++)
      link(
        [-0.33 + i * 0.153, 0.152 + i * 0.081, z + 0.068],
        [-0.22 + i * 0.153, 0.217 + i * 0.081, z + 0.068],
        0.014,
        0.01,
        0x8c3323,
        15,
        4,
      );
  } else if (carved) {
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3;
      link(
        [0, h / 2, z + 0.058],
        [0.337 * Math.sin(a), h / 2 + 0.337 * Math.cos(a), z + 0.058],
        0.108,
        0.027,
        trim,
        4,
        5,
      );
    }
    oval(0, h / 2, z + 0.096, 0.12, 0.12, 0.068, marble, 4);
  } else {
    for (const s of [-1, 1]) link([(s * w) / 2, h, z], [0, h + 0.143, z], 0.043, 0.025, trim, 16, 5);
    oval(0, h + 0.091, z + 0.016, 0.061, 0.079, 0.054, trim, 16);
    if (mirror)
      for (let i = 0; i < 2; i++)
        link(
          [-0.139, 0.61 + i * 0.113, z + 0.054],
          [0.138, 0.812 + i * 0.113, z + 0.054],
          0.013,
          0.013,
          0xdbe2de,
          16,
          4,
        );
  }
}

function fern({ taper, tri }, near) {
  taper(0, 0, 0.79, 0.132, 0.121, 0.203, 0.192, 0.241, 0x994937, 11);
  for (let i = 0; i < (near ? 12 : 5); i++) {
    const a = 2.4 * i,
      d = 0.242 + (i % 3) * 0.058;
    const x = d * Math.sin(a),
      z = 0.82 + d * Math.cos(a),
      h = 0.51 - 0.067 * (i % 4);
    const c = i % 2 ? 0x63912f : 0x496d29;
    const left = [x * 0.71 - 0.058 * Math.cos(a), h, z],
      right = [x * 0.71 + 0.058 * Math.cos(a), h, z + 0.036];
    tri([0, 0.201, 0.79], left, right, c, 10);
    tri(left, [x * 1.07, h - 0.261, z], right, c, 10);
  }
}

export function drawAttachment(g, o) {
  const n = o.name,
    id = o.id;
  const paving =
    n?.startsWith('paverstones ') && ((id >= 0x47dc && id <= 0x47e5) || (id >= 0x48dc && id <= 0x48df));
  const stone = n === 'wall carving' && !o.height;
  const leaf = n === 'wall fern south' || n === 'wall fern east';
  const ornament =
    n === 'wall sign south' ||
    n === 'wall sign east' ||
    n === 'gargoyle wallmirror' ||
    n === 'wall_sea_chart_map_s' ||
    n === 'wall_sea_chart_map_e';
  // This expansion graphic is a stone gargoyle despite the reused label.
  const gargoyle = n === 'elven stove' && id === 0x42c3;
  if (!paving && !stone && !leaf && !ornament && !gargoyle) return false;
  const start = g.count;
  const east =
    n.endsWith('east') || n.endsWith('_e') || n.endsWith(' ea') || id === 0x4045 || (stone && id % 2 === 0);
  const r = rig(g, o.x, o.y, o.z, east ? Math.PI / 2 : 0);
  const near = o.x * o.x + o.z * o.z <= 121;
  if (gargoyle) drawDisplayFigure(g, { ...o, name: 'gargoyle sculpture (' });
  else if (paving) {
    const hex = n.includes('hex');
    for (let i = 0; i < 2; i++)
      r.taper(
        0,
        0.003,
        i ? 0.237 : -0.237,
        0.23,
        0.222,
        0.203,
        0.207,
        0.072,
        o.color ?? marble,
        4,
        hex ? 6 : 8,
      );
  } else if (leaf) fern(r, near);
  else plaque(r, n, o, near);
  if (o.serial) g.mark(start, o.serial);
  return true;
}
