import { canRenderWearables, isDeadBody } from '../shared/bodies.js';
import { staticEntry } from '../shared/tiledata.js';
import { mobilePosition } from './diorama-walk.js';
import { rig, tint } from './diorama-craft.js';

const iron = 0x626461,
  brass = 0xb68f52,
  leather = 0x523725;
const colours = [0x475358, 0x726049, 0x793f38, 0x374039, 0x54454c, 0x614332];
// The paperdoll uses a texture lookup. For opaque geometry use the local
// hues.mul range, which is also present when the WebGL preview opens offline.
export function swatch(assets, hue) {
  const i = (hue & 0x3fff) - 1;
  if (i < 0) return;
  const table = assets?.huesMeta?.hues?.[i];
  if (!table?.tableEnd) return;
  const channel = (shift) => {
    const low = ((table.tableStart ?? 0) >> shift) & 31,
      high = (table.tableEnd >> shift) & 31;
    return Math.round(((low * 0.2 + high * 0.8) * 255) / 31);
  };
  return (channel(10) << 16) | (channel(5) << 8) | channel(0);
}

// UO animation groups are body-specific. Only use these for humanoids.
export function gestureKind(action) {
  if ([16, 17, 'cast'].includes(action)) return 'cast';
  return [9, 10, 11, 12, 13, 14, 18, 19, 26, 27, 28, 'attack', 'attackBow'].includes(action)
    ? 'attack'
    : null;
}

export function sampleFigure(m, world, assets, origin, anim) {
  const p = mobilePosition(m);
  const body = m.body || m.bodyId || 0;
  const ghost = !!m.dead || isDeadBody(body);
  const humanoid = ghost || canRenderWearables(body);
  const gear = {};
  // Transformed characters retain their real inventory on the server.
  // Do not sample clothing, hair or a mount while showing a creature body.
  if (humanoid && !ghost) {
    for (const [layer, item] of m.equipment ?? []) {
      if (!item || layer < 1 || layer > 25 || layer === 21) continue;
      const id = item.itemId ?? item.artId;
      const meta = staticEntry(assets?.tiledata, id);
      gear[layer] = { id, color: swatch(assets, item.hue), name: meta?.name?.toLowerCase() ?? '' };
    }
  }
  const action = humanoid && !ghost ? gestureKind(anim?.action) : null;
  const dir = (m.direction ?? m.dir ?? 0) & 7;
  // Match the projected travel rather than advancing an independent clock.
  const distance =
    (dir % 2 ? Math.SQRT1_2 : 1) *
    (dir % 4 === 0 ? p.y : dir % 4 === 2 ? p.x : dir % 4 === 1 ? p.x - p.y : p.x + p.y);
  return {
    x: p.x - origin.ox,
    y: (p.z - origin.height) / 7,
    z: p.y - origin.oz,
    self: m.serial === world.player?.serial,
    serial: m.serial,
    dir,
    body,
    hue: m.hue ?? 0,
    color: swatch(assets, m.hue),
    humanoid,
    ghost,
    mounted: !!gear[25],
    gear,
    action,
    frame: action ? anim.frame | 0 : 0,
    warMode: humanoid && !ghost && !!m.warMode,
    stride: p.moving ? Math.sin(distance * Math.PI) * (m.moveRunning ? 0.31 : 0.21) : 0,
  };
}
function humanoid(g, m, stone = false) {
  const r = rig(
    g,
    m.x,
    m.y + (m.mounted ? 0.85 : 0),
    m.z,
    Math.PI - ((m.dir ?? 0) * Math.PI) / 4,
    stone ? 1.09 : (m.size ?? 1),
  );
  const { taper, link, oval, block, quad, tri } = r;
  const eq = m.gear ?? {},
    statue = 0x9da7a2;
  const n = m.serial >>> 0,
    step = m.stride ?? 0;
  const hat = eq[6],
    hair = eq[11],
    beard = eq[16];
  const robe = eq[22],
    chest = robe ?? eq[13] ?? eq[17] ?? eq[5],
    apron = eq[19];
  const wizard = hat?.id === 0x1718 || hat?.name?.includes('wizard');
  const metal = /plate|chain|ringmail|metal/.test(chest?.name);
  const skin = stone
    ? statue
    : m.ghost
      ? 0x739595
      : (m.color ?? [0xde9b6b, 0xb87454, 0xbd8660, 0x875338][n % 4]);
  const base = stone
    ? 0x838f89
    : m.ghost
      ? 0xb7d2d7
      : (chest?.color ?? (metal ? iron : m.self ? 0x39544e : colours[n % colours.length]));
  const edge = stone ? statue : m.ghost ? 0xa9d6d7 : brass;
  const hide = stone ? 0x727d7b : m.ghost ? 0x71898e : leather;
  const pants = stone ? 0x626e70 : (eq[4]?.color ?? 0x403443);
  const boots = stone ? hide : (eq[3]?.color ?? 0x412b28);
  const hairColor = stone ? 0x798986 : (hair?.color ?? [0x4c291e, 0x342118, 0x97683c, 0x7d4923][n % 4]);
  const hood = m.ghost || (!hat && robe?.name?.includes('shroud'));
  const skirt = robe || eq[23] || m.ghost || stone;
  const cloth = stone ? 4 : metal ? 16 : 15;
  const feminine = [401, 606, 667].includes(m.body);
  const shoulder = feminine ? 0.187 : 0.212;
  const near = m.x * m.x + m.z * m.z < 81;
  const orc = orcs.has(m.body);

  if (!m.ghost) {
    for (const side of [-1, 1]) {
      const hip = [side * 0.098, 0.89, -0.016],
        ride = m.mounted;
      const knee = [
        side * (ride ? 0.335 : 0.104),
        ride ? 0.63 : 0.51,
        ride ? 0.215 : 0.035 + step * 0.52 * side,
      ];
      const ankle = [
        side * (ride ? 0.35 : 0.119),
        ride ? 0.305 : 0.115 + Math.max(0, step * side * 0.38),
        ride ? 0.01 : step * side,
      ];
      if (!skirt || ride) {
        link(hip, knee, 0.105, 0.081, pants, cloth, 6);
        link(knee, ankle, 0.083, 0.062, boots, stone ? 4 : 3, 6);
        link(knee, [knee[0], knee[1] - 0.084, knee[2]], 0.094, 0.09, hide, stone ? 4 : 3, 6);
      }
      taper(
        ankle[0],
        ankle[1] - 0.115,
        ankle[2] + 0.051,
        0.095,
        0.164,
        0.081,
        0.12,
        0.143,
        boots,
        stone ? 4 : 3,
        6,
      );
    }
  }
  if (skirt && !m.mounted) {
    const c = eq[23]?.color ?? base;
    taper(0, 0.15, 0, 0.353, 0.294, 0.2, 0.151, 0.748, c, cloth, 9);
    taper(0, 0.148, 0, 0.36, 0.298, 0.352, 0.29, 0.051, edge, stone ? 4 : 16, 9);
    tri([-0.158, 0.196, 0.262], [0.158, 0.196, 0.262], [0, 0.91, 0.162], tint(c, 0.76), cloth);
  }
  taper(0, 0.76, 0, 0.216, 0.164, 0.16, 0.137, 0.187, tint(base, 0.92), cloth, 8);
  taper(0, 0.9, 0, 0.162, 0.131, shoulder, 0.153, 0.388, base, cloth, 8);
  taper(0, 1.288, 0, shoulder, 0.153, 0.123, 0.105, 0.118, base, cloth, 8);
  if (apron) {
    quad(
      [-0.137, 1.313, 0.154],
      [0.137, 1.313, 0.154],
      [0.212, 0.58, 0.21],
      [-0.212, 0.58, 0.21],
      apron.color ?? hide,
      cloth,
    );
    block(0, 0.784, 0.219, 0.248, 0.108, 0.021, hide, cloth);
  }
  if (eq[20] || stone) {
    const cape = eq[20]?.color ?? tint(base, 0.82);
    quad(
      [-0.21, 1.325, -0.12],
      [0.21, 1.325, -0.12],
      [0.368, 0.276, -0.327],
      [-0.368, 0.276, -0.327],
      cape,
      cloth,
    );
    tri([-0.36, 0.28, -0.33], [0, 0.2, -0.44], [0, 1.312, -0.157], tint(cape, 0.9), cloth);
  }
  taper(0, 0.884, 0, 0.203, 0.158, 0.191, 0.157, 0.069, hide, cloth, 8);
  block(0, 0.895, 0.151, 0.071, 0.047, 0.029, edge, stone ? 4 : 16);
  if (!stone && !m.ghost && !m.mounted) block(0.171, 0.781, 0.08, 0.093, 0.15, 0.12, hide, 3);
  // A diagonal strap follows the upper body, with a folded collar and
  // weathered seams. Keep the arms and bracers on the same joint chain.
  if (!m.ghost && !stone) {
    for (const s of [-1, 1]) {
      const l = [-0.122, 1.301, s * 0.148],
        r = [-0.078, 1.334, s * 0.153];
      const b = [0.023, 1.102, s * 0.151],
        d = [0.061, 1.122, s * 0.146];
      quad([-0.193, 1.394, s * 0.078], [-0.148, 1.417, s * 0.102], r, l, hide, 3);
      quad(l, r, d, b, hide, 3);
      quad(b, d, [0.171, 0.925, s * 0.129], [0.113, 0.913, s * 0.145], hide, 3);
    }
    block(-0.018, 1.164, 0.158, 0.044, 0.042, 0.014, edge, 16);
    block(-0.018, 1.17, 0.166, 0.031, 0.029, 0.008, hide, 3);
  }
  taper(0, 1.363, 0, 0.172, 0.137, 0.098, 0.094, 0.084, tint(base, 0.68), cloth, 8);
  const staff = [eq[1], eq[2]].find((t) => /staff|crook|wand/.test(t?.name));
  const spell = m.action === 'cast';
  const attack = m.action === 'attack';
  const reach = attack ? 0.23 * Math.sin((m.frame ?? 0) * 0.62) : 0;
  for (const side of [-1, 1]) {
    const arm = side * shoulder;
    const raised = spell || attack || m.warMode || m.mounted || stone || (side === 1 && staff);
    const elbow = [
      arm * 1.28,
      spell ? 1.285 : attack ? 1.198 : 1.074,
      raised ? 0.149 : 0.004 - side * step * 0.57,
    ];
    const wrist = raised
      ? [
          arm * (m.mounted ? 0.79 : 1.16),
          spell ? 1.504 : attack ? 1.32 + reach : 1.065,
          spell ? 0.379 : attack ? 0.436 - reach * 0.45 : 0.376,
        ]
      : [arm * 1.316, 0.828, 0.102 - side * step];
    const shoulderColor = metal ? iron : tint(base, 1.095);
    link([arm, 1.339, 0], elbow, 0.092, 0.069, base, cloth, 6);
    link(elbow, wrist, 0.069, 0.046, tint(base, 0.91), cloth, 6);
    taper(arm, 1.265, 0.004, 0.119, 0.132, 0.093, 0.092, 0.113, shoulderColor, cloth, 7, 0, -0.013);
    taper(arm, 1.378, -0.009, 0.093, 0.092, 0, 0, 0.039, shoulderColor, cloth, 7, -0.04 * side);
    if (near)
      taper(arm, 1.264, 0.005, 0.12, 0.134, 0.119, 0.133, 0.019, metal ? edge : hide, cloth, 7, 0, 0, 0);
    const gauntlet = eq[7]?.color ?? (eq[7] ? hide : skin);
    const palm = [wrist[0], wrist[1] - (raised ? 0.011 : 0.096), wrist[2] + (raised ? 0.062 : 0.016)];
    link(wrist, palm, 0.049, 0.043, gauntlet, stone ? 4 : 17, 5);
    link(
      palm,
      [palm[0] - 0.031 * side, palm[1] - 0.039, palm[2] + 0.025],
      0.043,
      0.019,
      gauntlet,
      stone ? 4 : 17,
      5,
    );
    const band = elbow.map((a, i) => a * 0.47 + wrist[i] * 0.53);
    link(band, wrist, 0.072, 0.054, hide, stone ? 4 : 3, 6);
    if (side === 1 && staff) {
      const p = [palm[0], palm[1], palm[2] + 0.011],
        q = [p[0] + 0.046, p[1] + 0.741, p[2] + 0.131];
      link([p[0] - 0.062, p[1] - 1.013, p[2] - 0.175], q, 0.022, 0.031, staff.color ?? hide, 3);
      oval(q[0], q[1] + 0.052, q[2], 0.044, 0.089, 0.047, 0x569b93, 18, 5);
    }
  }
  // Scale a jaw, cheekbones and cranial vault separately. The camera height
  // passes through the eyes. Brows and hair locks cast real silhouette shadows.
  const flesh = stone ? 4 : 17;
  taper(0, 1.35, 0, 0.074, 0.071, 0.062, 0.063, 0.17, skin, flesh, 7, 0, 0.012, 0);
  taper(0, 1.475, 0.045, 0.054, 0.065, 0.096, 0.108, 0.082, skin, flesh, 8, 0, -0.029, 2);
  taper(0, 1.557, 0.016, 0.096, 0.108, 0.094, 0.113, 0.104, skin, flesh, 8, 0, -0.01, 0);
  taper(0, 1.661, 0.006, 0.094, 0.113, 0.057, 0.082, 0.062, skin, flesh, 8, 0, -0.009);
  const lip = stone ? hide : tint(skin, 0.54);
  const eye = m.ghost ? 0xb7e1d3 : stone ? 0x49534c : 0x241d19;
  const elf = m.body === 605 || m.body === 606;
  for (const s of [-1, 1]) {
    const a = [s * 0.017, 1.598, 0.119],
      b = [s * 0.054, 1.602, 0.107];
    tri(a, b, [s * 0.037, 1.584, 0.116], tint(skin, 0.78), flesh);
    tri(a, b, [s * 0.036, 1.605, 0.12], eye, m.ghost ? 1 : 0);
    if (near) {
      tri(a, b, [s * 0.036, 1.595, 0.121], eye, m.ghost ? 1 : 0);
      tri([s * 0.039, 1.603, 0.122], [s * 0.049, 1.603, 0.12], [s * 0.041, 1.598, 0.123], 0xdfdcca);
      tri([s * 0.012, 1.607, 0.121], [s * 0.064, 1.617, 0.107], [s * 0.036, 1.617, 0.124], hairColor);
      tri(
        [s * 0.038, 1.617, 0.124],
        [s * 0.077, 1.613, 0.105],
        [s * 0.063, 1.616, 0.117],
        tint(hairColor, 1.14),
      );
      link(
        [s * 0.086, 1.562, 0.005],
        [s * (elf ? 0.158 : 0.106), elf ? 1.665 : 1.602, -0.018],
        0.022,
        0.008,
        skin,
        flesh,
        4,
      );
      tri([s * 0.032, 1.524, 0.115], [0, 1.519, 0.119], [0, 1.53, 0.121], lip);
    }
    tri(
      [0, 1.612, 0.121],
      [0, 1.555, 0.144],
      [s * 0.019, 1.552, 0.117],
      tint(skin, s > 0 ? 0.89 : 1.08),
      flesh,
    );
    tri([s * 0.019, 1.552, 0.117], [0, 1.555, 0.144], [0, 1.546, 0.12], tint(skin, 0.65), flesh);
    if (orc) link([s * 0.043, 1.5, 0.098], [s * 0.037, 1.551, 0.145], 0.014, 0, 0xbaa98c, 0, 4);
    if (beard || stone) {
      const c = beard?.color ?? hairColor;
      tri([0, 1.544, 0.121], [s * 0.058, 1.51, 0.118], [s * 0.013, 1.527, 0.129], c);
      link([s * 0.078, 1.561, 0.052], [s * 0.046, 1.472, 0.104], 0.019, 0.032, c, 0, 4);
      const long = /long/.test(beard?.name) || stone;
      link(
        [s * 0.042, 1.503, 0.09],
        [s * 0.008, long ? 1.359 : 1.447, 0.122],
        0.047,
        0.015,
        tint(c, s > 0 ? 0.84 : 1),
        0,
        5,
      );
    }
  }
  if (hood) {
    taper(0, 1.303, -0.111, 0.213, 0.129, 0.117, 0.155, 0.396, base, cloth, 7, 0, 0, 0);
    oval(0, 1.707, -0.024, 0.151, 0.093, 0.19, base, cloth, 6);
    for (const s of [-1, 1]) {
      link([0.146 * s, 1.347, 0.045], [0.104 * s, 1.724, 0.08], 0.086, 0.053, base, cloth, 5);
      tri([0.116 * s, 1.757, 0.108], [0, 1.712, 0.188], [0.101 * s, 1.628, 0.154], base, cloth);
    }
  } else if (hat || stone) {
    const c = stone ? hide : (hat.color ?? base);
    if (wizard || hat?.name?.includes('hat')) {
      taper(0, 1.643, 0, 0.272, 0.256, 0.153, 0.177, 0.058, c, cloth, 10, 0, 0, 3);
      taper(
        0,
        1.701,
        0,
        0.153,
        0.177,
        wizard ? 0.069 : 0.113,
        wizard ? 0.071 : 0.114,
        wizard ? 0.224 : 0.093,
        c,
        cloth,
        8,
        wizard ? -0.052 : 0,
        -0.012,
      );
      if (wizard) taper(-0.052, 1.925, -0.012, 0.069, 0.071, 0, 0, 0.188, c, cloth, 8, -0.138, -0.057);
      taper(0, 1.696, 0, 0.158, 0.185, 0.151, 0.168, 0.034, hide, 3, 8, -0.008, 0, 0);
      block(0.031, 1.704, 0.159, 0.039, 0.023, 0.013, edge, 16);
    } else {
      taper(0, 1.616, 0, 0.131, 0.148, 0.115, 0.137, 0.107, c, 16, 8);
      taper(0, 1.723, 0, 0.115, 0.137, 0, 0, 0.081, c, 16, 8);
      taper(0, 1.616, 0, 0.137, 0.153, 0.138, 0.152, 0.017, edge, 16, 8);
      for (const s of [-1, 1])
        tri([s * 0.094, 1.632, 0.109], [s * 0.111, 1.626, -0.084], [s * 0.104, 1.463, 0.066], c, 16);
      tri([-0.013, 1.623, 0.148], [0.013, 1.623, 0.148], [0, 1.535, 0.151], c, 16);
    }
  } else if (hair) {
    const long = /long|ponytail|braid/.test(hair.name);
    taper(0, 1.629, -0.013, 0.111, 0.145, 0.085, 0.097, 0.097, hairColor, 0, 9);
    taper(0, 1.726, -0.013, 0.085, 0.097, 0, 0, 0.028, hairColor, 0, 9, -0.031);
    taper(0, long ? 1.28 : 1.503, -0.093, 0.082, 0.041, 0.107, 0.068, long ? 0.389 : 0.166, hairColor, 0, 7);
    for (const s of [-1, 1]) {
      const mid = [s * 0.098, 1.602, 0.038],
        p = [s * 0.062, 1.699, 0.015];
      link(p, mid, 0.049, 0.027, hairColor, 0, 6);
      link(mid, [s * 0.077, long ? 1.402 : 1.55, long ? 0.086 : 0.052], 0.028, 0.002, hairColor, 0, 5);
      if (near) {
        for (let j = 0; j < 3; j++) {
          const a = [s * (0.011 + 0.028 * j), 1.706, 0.09 - 0.012 * j];
          const q = [s * (0.009 + 0.031 * j), 1.66, 0.136 - j * 0.015];
          const b = [s * (0.046 + 0.027 * j), 1.636, 0.124 - j * 0.019];
          const d = [s * (0.051 + 0.024 * j), 1.616 - j * 0.022, 0.121 - j * 0.022];
          tri(a, q, b, tint(hairColor, 1.21 - j * 0.069));
          tri(q, b, d, tint(hairColor, 1.09 - j * 0.113));
          if (long) {
            const u = [s * (0.069 + 0.021 * j), 1.551, 0.063 - 0.056 * j];
            const v = [s * (0.095 + 0.022 * j), 1.392, 0.103 - 0.057 * j];
            link(u, v, 0.021, 0.011, tint(hairColor, 1.19 - j * 0.078), 0, 4);
            link(v, [v[0] - 0.031 * s, 1.29 + j * 0.046, v[2] + 0.025], 0.013, 0, hairColor, 0, 4);
          }
        }
      }
    }
  }
}

// Near-camera horse is rendered in camera space. World yaw is independent
// of look direction, so the neck cannot intersect the camera on a turn.
export function drawHorseView(g, tick = 0, hue) {
  const phase = tick * 0.011;
  const rise = Math.sin(phase) * 0.021,
    sway = Math.sin(phase * 0.5) * 0.021;
  const r = rig(g, sway, -2.548 + rise, -0.314, Math.PI, 1.08);
  const c = hue ?? 0x795039;
  horseHead(r, c, true, true);
  // Taper the mane toward the saddle in the near field of view.
  for (let i = 0; i < 18; i++) {
    const u = i / 18;
    const px = Math.sin(i * 1.67) * 0.051;
    r.tri(
      [px, 1.75 + u * 0.16, 0.684],
      [px + 0.062, 1.812 + u * 0.193, 0.741],
      [px + 0.053 * Math.cos(i), 1.807 + u * 0.161, 0.584],
      tint(c, 0.358 + 0.126 * Math.sin(i * 3.788)),
    );
  }
  for (let i = 0; i < 12; i++) {
    const u = i / 12;
    const a = [0.011, 1.315 + u * 0.415, 0.063 + u * 0.436];
    r.link(
      a,
      [0.079 * Math.sin(i * 7.7), a[1] - 0.027, a[2] - 0.176],
      0.069 - u * 0.029,
      0.008,
      tint(c, 0.309 + 0.12 * Math.sin(i * 13.4)),
      0,
      5,
    );
  }
}

function horseHead({ link, oval, quad, tri, taper }, coat, ride, close) {
  const mane = tint(coat, 0.365),
    muzzle = tint(coat, 0.577);
  link([0, 1.129, 0.416], [0, 1.734, 0.799], 0.271, 0.133, coat, 0, 8);
  link([0, 1.134, 0.236], [0, 1.76, 0.683], 0.129, 0.085, mane, 0, 6);
  oval(0, 1.736, 0.842, 0.151, 0.193, 0.191, coat, 0, 8);
  link([0, 1.771, 0.908], [0, 1.462, 1.186], 0.147, 0.096, coat, 0, 8);
  oval(0, 1.46, 1.181, 0.112, 0.103, 0.119, muzzle, 0, 6);
  tri([-0.041, 1.868, 1.009], [0.041, 1.868, 1.009], [0, 1.499, 1.264], tint(coat, 1.41));
  for (const s of [-1, 1]) {
    const ear = [s * 0.082, 1.841, 0.768];
    const end = [s * 0.135, 2.067 + s * 0.017, 0.827];
    const middle = [s * 0.119, 1.981, 0.788];
    link(ear, middle, 0.054, 0.039, tint(coat, 0.93), 0, 5);
    link(middle, end, 0.039, 0.006, tint(coat, 0.84), 0, 5);
    tri([s * 0.041, 1.88, 0.848], [s * 0.139, 1.903, 0.843], [s * 0.132, 2.051, 0.845], muzzle);
    tri([s * 0.07, 1.884, 0.714], [s * 0.137, 1.915, 0.735], end, tint(coat, 0.814));
    if (!close) {
      taper(s * 0.136, 1.738, 0.968, 0.019, 0.027, 0, 0, 0.03, 0x211c19, 0, 5, 0, 0, 2);
      tri([s * 0.048, 1.478, 1.286], [s * 0.079, 1.48, 1.271], [s * 0.068, 1.518, 1.248], mane);
    }
    if (ride) {
      link([s * 0.138, 1.789, 0.766], [s * 0.095, 1.435, 1.204], 0.017, 0.015, leather, 3, 4);
      link([s * 0.124, 1.482, 1.139], [s * 0.096, 1.591, 1.17], 0.015, 0.014, leather, 3, 4);
      link([0, 1.799, 0.651], [s * 0.148, 1.793, 0.776], 0.017, 0.017, leather, 3, 4);
      link([s * 0.117, 1.457, 1.178], [s * 0.241, 1.438, 0.658], 0.014, 0.011, leather, 3, 4);
      link([s * 0.241, 1.438, 0.658], [s * 0.157, 1.895, 0.347], 0.011, 0.012, leather, 3, 4);
      taper(s * 0.141, 1.773, 0.788, 0.023, 0.023, 0.029, 0.026, 0.032, brass, 16, 5);
      if (!close) taper(s * 0.112, 1.434, 1.176, 0.023, 0.023, 0.023, 0.023, 0.029, brass, 16, 5);
    }
    for (let i = 0; i < 9; i++) {
      const u = i / 9;
      const p = [s * 0.013, 1.271 + u * 0.64, 0.202 + u * 0.534];
      const q = [s * 0.091, p[1] - 0.096, p[2] + 0.025];
      const tip = [s * (0.167 - u * 0.071), p[1] - 0.18 - 0.047 * Math.sin(i), p[2] - 0.024];
      quad(p, q, tip, [p[0], p[1] - 0.122, p[2] - 0.098], tint(mane, 0.83 + 0.27 * Math.sin(i * 2)), 0);
    }
  }
  for (let i = 0; i < 5; i++) {
    const u = i * 0.024 - 0.051;
    link([u, 1.871, 0.799], [u + 0.04, 1.797 + 0.025 * Math.sin(i), 1.004], 0.039, 0.005, mane, 0, 4);
  }
}

function equine(r, m, coat, ride) {
  const { link, oval, taper, quad } = r;
  const hoof = 0x342c28,
    stocking = tint(coat, 0.65);
  const step = m.stride ?? 0;
  // The barrel narrows behind the forelegs; the croup slopes over
  // the hocks. Two diagonal pairs share each phase of the trot.
  oval(0, 0.944, 0, 0.341, 0.387, 0.784, coat, 0, 8);
  oval(0, 1.021, -0.507, 0.327, 0.357, 0.351, coat, 0, 7);
  for (const s of [-1, 1])
    for (const end of [-1, 1]) {
      const offset = s * end * step,
        rear = end < 0;
      const hip = [s * 0.152, 1.017, 0.49 * end];
      const thigh = [s * 0.181, 0.699, 0.36 * end + offset * 0.36 + (rear ? 0 : 0.062)];
      const joint = [s * 0.188, 0.416, 0.506 * end + offset * 0.59];
      const heel = [s * 0.196, 0.117 + Math.max(0, offset * 0.377), 0.503 * end + offset];
      link(hip, thigh, 0.172, 0.107, coat, 0, 5);
      link(thigh, joint, 0.106, 0.064, coat, 0, 5);
      link(joint, heel, 0.063, 0.048, stocking, 0, 5);
      taper(
        heel[0],
        heel[1] - 0.118,
        heel[2] + 0.023,
        0.074,
        0.097,
        0.063,
        0.074,
        0.126,
        hoof,
        0,
        6,
        0,
        -0.021,
      );
    }
  if (ride) {
    taper(0, 1.175, 0, 0.389, 0.39, 0.291, 0.331, 0.174, leather, 3, 7);
    for (const s of [-1, 1]) {
      quad(
        [s * 0.281, 1.288, 0.314],
        [s * 0.415, 0.779, 0.295],
        [s * 0.407, 0.876, -0.386],
        [s * 0.257, 1.295, -0.351],
        0x592e26,
        15,
      );
      link([s * 0.309, 1.278, 0.036], [s * 0.391, 0.981, -0.061], 0.024, 0.024, leather, 3, 4);
    }
  }
  horseHead(r, coat, ride, false);
  if (m.body === 122) link([0, 1.861, 0.947], [0, 2.31, 1.221], 0.058, 0, brass, 16, 6);
  for (let i = 0; i < 4; i++) {
    const p = [(i - 1.5) * 0.042, 1.198, -0.726],
      q = [p[0] + step * 0.18, 0.75, -0.964];
    const c = tint(coat, 0.315 + 0.041 * i);
    link(p, q, 0.064, 0.076, c, 0, 4);
    link(
      q,
      [q[0] + 0.1 * Math.sin(i) + step * 0.4, 0.216 + Math.sin(i) * 0.068, -1.067],
      0.079,
      0.009,
      c,
      0,
      4,
    );
  }
}

const horses = new Set([200, 204, 226, 228, 220, 218, 219, 210, 116, 122, 0x317, 0x78, 0x84]);
const flying = new Set([12, 59, 46, 60, 61, 62, 103, 104, 89, 106, 180, 197, 0x2cc]);
function beast(g, m, ride = false) {
  const id = m.body,
    horse = ride || horses.has(id),
    sheep = id === 207 || id === 223;
  const cow = [216, 232, 233].includes(id),
    deer = [234, 237].includes(id);
  const canine = [217, 23, 25, 34, 98, 99, 225, 250].includes(id);
  const bear = [167, 211, 212, 213].includes(id);
  const dragon = !ride && flying.has(id),
    rabbit = id === 205,
    bird = id === 208 || id === 6 || id === 5;
  const scale = horse
    ? 1
    : cow
      ? 0.93
      : deer
        ? 0.78
        : sheep
          ? 0.63
          : dragon
            ? 1.67
            : rabbit
              ? 0.28
              : bird
                ? 0.32
                : bear
                  ? 0.84
                  : 0.54;
  const r = rig(g, m.x, m.y, m.z, Math.PI - ((m.dir ?? 0) * Math.PI) / 4, scale);
  const { taper, oval, link, tri } = r;
  const pelt =
    (ride ? m.gear?.[25]?.color : m.color) ??
    (sheep || id === 122
      ? 0xc0ad8e
      : cow
        ? 0xae977a
        : dragon
          ? 0x455b4a
          : horse
            ? 0x795039
            : canine
              ? 0x94816e
              : 0x86614a);
  if (horse) return equine(r, m, pelt, ride);
  const skin = tint(pelt, 0.78),
    dark = tint(pelt, 0.39),
    step = m.stride ?? 0;
  if (bird) {
    oval(0, 0.82, 0, 0.49, 0.5, 0.75, pelt);
    oval(0, 1.42, 0.51, 0.29, 0.29, 0.29, pelt);
    link([0, 1.4, 0.74], [0, 1.39, 1.15], 0.12, 0, brass);
    for (const s of [-1, 1]) link([0.19 * s, 0.67, 0], [0.19 * s, 0, 0], 0.07, 0.05, brass);
    return;
  }
  const foot = cow || deer ? 0x39251f : dark;
  for (const i of [-1, 1])
    for (const j of [-1, 1]) {
      const h = [i * 0.219, 0.895, j * 0.48];
      const k = [i * 0.235, 0.465, j * 0.454 + step * i * j * 0.53];
      const f = [i * 0.233, 0.135, j * 0.51 + step * i * j];
      link(h, k, 0.144, 0.084, pelt, 0, 6);
      link(k, f, 0.083, 0.051, skin, 0, 6);
      taper(f[0], 0, f[2] + 0.025, 0.105, 0.129, 0.072, 0.088, 0.155, foot, 0, 6);
    }
  oval(0, 0.911, 0, cow ? 0.44 : 0.37, sheep ? 0.49 : 0.363, 0.799, pelt, 0, 9);
  const height = deer || dragon ? 1.69 : 1.324;
  link([0, 1.032, 0.446], [0, height, 0.812], 0.322, 0.179, skin, 0, 7);
  oval(0, height, 0.826, 0.216, 0.224, 0.254, pelt);
  const muzzleY = height - 0.108,
    muzzleZ = 1.12;
  link([0, height, 0.9], [0, muzzleY, muzzleZ], 0.198, 0.149, pelt, 0, 7);
  oval(0, muzzleY, muzzleZ, 0.158, 0.138, 0.139, dark);
  for (const i of [-1, 1]) {
    link(
      [i * 0.102, height + 0.11, 0.792],
      [i * (cow ? 0.448 : 0.207), height + (rabbit ? 0.81 : cow ? 0.186 : 0.391), 0.646],
      0.109,
      0,
      skin,
    );
    oval(i * 0.156, height + 0.055, 0.978, 0.041, 0.039, 0.037, 0x211c1c, 0, 4);
    if (cow || dragon || deer)
      link([i * 0.148, height + 0.129, 0.784], [i * 0.349, height + 0.458, 0.592], 0.072, 0, 0xffdb91);
    if (deer) link([i * 0.276, height + 0.315, 0.665], [i * 0.562, height + 0.632, 0.718], 0.05, 0, 0xfcdcac);
    if (cow) oval(i * 0.316, 1.027, i * 0.193, 0.11, 0.226, 0.312, 0x553f38);
    if (dragon) {
      const wing = [i * 1.35, 1.97, -0.21];
      link([i * 0.29, 1.17, 0.23], wing, 0.092, 0.043, dark);
      for (let j = 0; j < 4; j++) {
        const u = j / 4,
          v = u + 0.25;
        const edge = (k) => [i * (0.25 + 1.52 * k), 1.04 + 0.48 * k, -1.16 + 0.38 * k];
        tri(wing, edge(u), edge(v), j % 2 ? pelt : skin);
        link(wing, edge(u), 0.04, 0.014, dark);
      }
    }
  }
  const end = dragon ? [0.24, 0.31, -2.16] : canine ? [0.13, 1.491, -1.218] : [0.06, 0.61, -1.038];
  link([0, 1.065, -0.596], [0, 0.94, -0.893], 0.119, 0.09, dark);
  link([0, 0.94, -0.893], end, 0.097, 0.032, dark);
  if (sheep)
    for (let i = 0; i < 8; i++)
      oval(0.27 * Math.cos(i), 1.16, 0.524 * Math.sin(i), 0.21, 0.221, 0.24, pelt, 0, 5);
}

export function drawStatue(g, o) {
  g.box(o.x, o.y, o.z, 0.88, 0.204, 0.88, 0x727d7b, 1, 4);
  g.box(o.x, o.y + 0.204, o.z, 0.727, 0.384, 0.727, 0x909a91, 1, 4);
  g.box(o.x, o.y + 0.588, o.z, 0.85, 0.138, 0.85, 0xb6b8a8, 1, 4);
  humanoid(g, { x: o.x, y: o.y + 0.715, z: o.z, dir: o.id % 2 ? 3 : 5 }, true);
}
// Crowds can contain up to 80 actors. Reserve the intricate face, tack,
// straps and individual fingers for the closest humans, keeping every
// other rider visible within the same triangle stream.
function distantPerson(g, m) {
  const eq = m.gear ?? {},
    step = m.stride ?? 0;
  const r = rig(g, m.x, m.y, m.z, Math.PI - ((m.dir ?? 0) * Math.PI) / 4);
  const { taper, link, oval } = r;
  const ride = m.mounted;
  const robe = eq[22] || eq[23] || m.ghost;
  const fabric = m.ghost
    ? 0x99a9ad
    : ((eq[22] ?? eq[13] ?? eq[17] ?? eq[5])?.color ?? colours[(m.serial >>> 0) % colours.length]);
  const h = ride ? 0.85 : 0;
  if (ride) {
    const coat = eq[25]?.color ?? 0x795039;
    oval(0, 0.962, 0, 0.359, 0.393, 0.794, coat, 0, 6);
    link([0, 1.1, 0.397], [0, 1.76, 0.842], 0.256, 0.146, coat, 0, 6);
    link([0, 1.764, 0.84], [0, 1.439, 1.231], 0.167, 0.088, coat, 0, 6);
    link([0, 1.121, -0.631], [0, 0.209, -1.03], 0.132, 0.047, tint(coat, 0.462), 0, 5);
    for (const s of [-1, 1]) {
      link([0.087 * s, 1.721, 0.841], [s * 0.131, 2.079, 0.801], 0.066, 0, coat, 0, 4);
      for (const j of [-1, 1]) {
        const foot = [s * 0.194, 0.047 + 0.21 * Math.max(0, step * s * j), j * 0.479 + s * j * step];
        link([s * 0.126, 1.026, j * 0.454], foot, 0.166, 0.057, coat, 0, 5);
      }
    }
  }
  if (!ride && robe) taper(0, 0.113, 0, 0.338, 0.263, 0.176, 0.144, 0.827, fabric, 15, 7);
  taper(0, h + 0.767, 0, 0.176, 0.147, 0.219, 0.143, 0.599, fabric, 15, 7);
  taper(0, h + 0.885, 0, 0.194, 0.157, 0.194, 0.157, 0.073, leather, 3, 7, 0, 0, 0);
  const hood = eq[6] ?? eq[11];
  oval(0, h + 1.559, 0, 0.112, 0.166, 0.112, m.ghost ? 0x6a8180 : (m.color ?? 0xbb8861), 17, 6);
  if (hood || m.ghost)
    taper(
      0,
      h + 1.636,
      0,
      0.139,
      0.147,
      0.03,
      0.046,
      hood?.id === 0x1718 ? 0.375 : 0.126,
      hood?.color ?? 0x4d3023,
      15,
      6,
    );
  for (const s of [-1, 1]) {
    const raised = ride || m.action || m.warMode;
    link(
      [s * 0.198, h + 1.347, 0],
      [s * 0.255, h + (raised ? 1.158 : 0.787), raised ? 0.382 : 0.061 - step * s],
      0.105,
      0.046,
      fabric,
      15,
      6,
    );
    if (ride || !robe) {
      const knee = [s * (ride ? 0.335 : 0.105), h + 0.562, ride ? 0.195 : step * s * 0.46];
      link([s * 0.117, h + 0.854, 0], knee, 0.111, 0.084, eq[4]?.color ?? 0x443832, 15);
      link(
        knee,
        [s * (ride ? 0.32 : 0.126), h + (ride ? 0.22 : 0.009), ride ? 0.029 : step * s],
        0.086,
        0.072,
        eq[3]?.color ?? 0x352a21,
        3,
      );
    }
  }
}
const range2 = (m) => m.x * m.x + m.z * m.z;
function drawFigure(g, m, distant) {
  if (m.humanoid ?? (canRenderWearables(m.body) || isDeadBody(m.body))) {
    if (distant) distantPerson(g, m);
    else {
      if (m.mounted) beast(g, m, true);
      humanoid(g, m);
    }
  } else if (!creature(g, m)) beast(g, m);
}
export function drawFigures(g, people, ends, section) {
  const crowded = people.length > 34;
  const order = crowded ? [...people].sort((a, b) => range2(a) - range2(b)) : people;
  const fullCount = crowded ? Math.max(8, Math.floor(70 - people.length * 0.775)) : people.length;
  for (let i = 0; i < order.length; i++) {
    const m = order[i];
    if (g.full) break;
    const distant = i >= fullCount && !m.self;
    if (section) section(m, distant, () => drawFigure(g, m, distant));
    else drawFigure(g, m, distant);
    ends?.push({ serial: m.serial, end: g.count });
  }
}

const orcs = new Set([7, 17, 18, 53, 55, 138, 140, 181, 182, 189]);
const undead = new Set([3, 24, 26, 50, 57, 79, 146, 147, 148, 153, 154, 155]);
const giants = new Set([1, 2, 29, 75, 76, 83, 135, 193]);
const elementals = new Set([13, 14, 15, 16, 107, 108, 109, 111, 112, 113, 158, 161, 162, 163, 164, 166]);
function creature(g, m) {
  const { body: id, x, y, z } = m;
  const orc = orcs.has(id),
    giant = giants.has(id),
    ghost = undead.has(id);
  if (orc || giant || ghost) {
    humanoid(g, {
      ...m,
      gear: {},
      size: giant ? 1.45 : orc ? 1.08 : 1,
      color: m.color ?? (orc ? 0x809058 : giant ? 0xbc956d : 0x9cae84),
      ghost,
    });
    return true;
  }
  if (id === 58 || id === 165) {
    const { oval } = rig(g, x, y, z);
    oval(0, 1.21, 0, 0.19, 0.25, 0.19, m.color ?? 0x89e2f1, 18);
    for (let i = 0; i < 6; i++)
      oval(0.29 * Math.cos(i), 0.91 + i * 0.096, 0.29 * Math.sin(i), 0.038, 0.052, 0.038, 0xdfffff, 1, 4);
    return true;
  }
  if (elementals.has(id)) {
    const { oval } = rig(g, x, y, z);
    const c =
      m.color ??
      { 13: 0xbad2e9, 14: 0x967043, 15: 0xfa823a, 16: 0x468abb, 161: 0x8dd3f2, 162: 0x46aa64, 163: 0xc2d6e8 }[
        id
      ] ??
      0x9c937b;
    for (let i = 0; i < 9; i++) {
      const r = 0.14 + 0.032 * i;
      oval(
        0.083 * Math.cos(2 * i),
        0.198 + i * 0.189,
        0.094 * Math.sin(2 * i),
        r,
        r * 0.81,
        r,
        tint(c, 0.87 + 0.04 * i),
        id === 15 ? 18 : 4,
        6,
      );
    }
    oval(0, 2.14, 0, 0.246, 0.263, 0.236, c, 4);
    for (const s of [-1, 1]) {
      oval(s * 0.094, 2.165, 0.212, 0.049, 0.034, 0.035, 0xffbb60, 1, 4);
      oval(s * 0.552, 1.603, 0, 0.271, 0.245, 0.209, c, 4, 6);
      oval(s * 0.677, 1.132, 0.125, 0.192, 0.248, 0.18, c, 4, 6);
    }
    return true;
  }
  if (id === 20 || id === 28 || id === 48) {
    const { oval, link } = rig(g, x, y, z, Math.PI - ((m.dir ?? 0) * Math.PI) / 4);
    const color = m.color ?? (id === 20 ? 0x9ba9b6 : 0x613530);
    oval(0, 0.381, -0.195, 0.372, 0.352, 0.456, color);
    oval(0, 0.292, 0.37, 0.242, 0.232, 0.298, color);
    for (const i of [-1, 1]) {
      oval(i * 0.083, 0.351, 0.648, 0.051, 0.041, 0.045, 0xff713b, 1, 4);
      for (let j = 0; j < 4; j++) {
        const joint = [i * 0.674, 0.567, j * 0.34 - 0.53];
        link([i * 0.098, 0.34, 0], joint, 0.057, 0.044, color);
        link(joint, [i * 0.962, 0, j * 0.461 - 0.712], 0.044, 0, color);
      }
    }
    return true;
  }
  return false;
}
